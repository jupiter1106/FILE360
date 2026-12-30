import { parallelSlots } from './attrezzi-pdf.js';
import { CancelError, carica, clamp, renderPageCanvas } from './avvio.js';
import { IS_ARTIFACT, IS_SITE, SITE_BASE, h } from './fondamenta.js';
import { ImgKit, makeImgKit } from './imgkit.js';
import { Busy } from './lavori.js';
import { Tesseract, disponibile, librerie, pdfjsLib } from './librerie.js';
import { colonnaRiga, ordinaColonne, rileggiMeta, separaColonne, trovaColonne } from './ocr-colonne.js';
import { altreLetture, unisciNumeri } from './ocr-dubbi.js';
import { OCRLayout, sorgenteOCRLayout } from './ocr-layout.js';
import { OCRPrep, makeOCRPrep } from './ocr-preparazione.js';
import { OCRFix, OCRRegions } from './ocr-regioni.js';
/* Motore OCR: Tesseract nei worker, lettura condivisa, verso delle pagine, celle delle tabelle */
/* ----------------------------- OCR --------------------------------- */
const TESS_PATHS = IS_SITE
  ? (() => {
      // sito: motore e modelli di lingua pubblicati accanto alle pagine (nessuna richiesta ad altri domini)
      const base = new URL('tess/', SITE_BASE).href;
      return { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang' };
    })()
  : IS_ARTIFACT
    ? (() => {
        // web edition: engine and language models are published next to the page.
        // Language models are stored as base64 JSON; a tiny wrapper turns them back into bytes for the engine.
        const base = new URL('tess/', SITE_BASE).href;
        const wrapper =
          `const _f=self.fetch.bind(self);self.fetch=async(u,o)=>{const s=String(u&&u.url||u);` +
          `if(/\\.traineddata(\\.gz)?$/.test(s)){const r=await _f(s.replace(/\\.traineddata(\\.gz)?$/,'.traineddata.json'));` +
          `if(!r.ok)return r;const b=atob(await r.json());const a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new Response(a)}return _f(u,o)};` +
          `importScripts(${JSON.stringify(base + 'worker.min.js')});`;
        return { workerPath: URL.createObjectURL(new Blob([wrapper], { type: 'application/javascript' })), corePath: base, langPath: base + 'lang' };
      })()
    : {
        workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
        corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      };

export const OCR_STATUS = {
  'loading tesseract core': 'Caricamento del motore OCR…',
  'initializing tesseract': 'Avvio del motore OCR…',
  'initialized tesseract': 'Motore pronto',
  'loading language traineddata': 'Download del modello di lingua (solo la prima volta)…',
  'loading language traineddata (from cache)': 'Caricamento del modello di lingua…',
  'loaded language traineddata': 'Modello di lingua pronto',
  'initializing api': 'Inizializzazione…',
  'initialized api': 'Pronto',
};

// la pagina contiene immagini? (una pagina senza testo e senza immagini è bianca: niente OCR)
export async function pageHasImage(pdfjs, p) {
  try {
    const O = pdfjsLib.OPS,
      ops = await (await pdfjs.getPage(p)).getOperatorList();
    const img = new Set(
      [
        O.paintImageXObject,
        O.paintInlineImageXObject,
        O.paintImageMaskXObject,
        O.paintJpegXObject,
        O.paintImageXObjectRepeat,
        O.paintInlineImageXObjectGroup,
      ].filter(x => x != null),
    );
    return ops.fnArray.some(f => img.has(f));
  } catch {
    return true;
  }
}

export async function pageHasText(pdfjs, p) {
  const page = await pdfjs.getPage(p);
  const tc = await page.getTextContent();
  return tc.items.reduce((s, it) => s + (it.str ? it.str.replace(/\s/g, '').length : 0), 0) > 20;
}

/* ---------- passaggio delle immagini al motore OCR ----------
   Il motore riceverebbe ogni immagine come PNG: comprimerla e poi decomprimerla costa più della lettura stessa
   per le pagine intere. Le immagini in scala di grigi passano invece come PGM (i pixel così come sono, stessa identica
   immagine); per le riletture di una fascia si passa solo quella fascia, non la pagina intera. */
export const TESS_OUT = { text: true, blocks: true, hocr: false, tsv: false };

function pgmBytes(w, hh, g) {
  const head = new TextEncoder().encode(`P5\n${w} ${hh}\n255\n`);
  const out = new Uint8Array(head.length + w * hh);
  out.set(head, 0);
  out.set(g.subarray(0, w * hh), head.length);
  return out;
}

// immagine in grigi {w,h,g} (eventualmente solo un rettangolo) → PGM
function grayToTess(img, rect = null) {
  if (!rect) return pgmBytes(img.w, img.h, img.g);
  const x0 = Math.max(0, Math.round(rect.left)),
    y0 = Math.max(0, Math.round(rect.top));
  const w = Math.max(1, Math.min(img.w - x0, Math.round(rect.width))),
    hh = Math.max(1, Math.min(img.h - y0, Math.round(rect.height)));
  const g = new Uint8Array(w * hh);
  for (let y = 0; y < hh; y++) g.set(img.g.subarray((y0 + y) * img.w + x0, (y0 + y) * img.w + x0 + w), y * w);
  return { bytes: pgmBytes(w, hh, g), dx: x0, dy: y0 };
}

// canvas: PGM se è in scala di grigi (R = G = B), altrimenti il canvas così com'è
export function canvasToTess(c) {
  const w = c.width,
    hh = c.height;
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, hh).data;
  const g = new Uint8Array(w * hh);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    const v = d[j];
    if (d[j + 1] !== v || d[j + 2] !== v || d[j + 3] !== 255) return c;
    g[i] = v;
  }
  return pgmBytes(w, hh, g);
}

// sposta le coordinate di una lettura fatta su un ritaglio (ogni riquadro una volta sola: le liste condividono gli oggetti)
function shiftTessData(data, dx, dy) {
  if (!dx && !dy) return data;
  const seen = new WeakSet();
  const mv = b => {
    if (!b || seen.has(b)) return;
    seen.add(b);
    if ('x0' in b) {
      b.x0 += dx;
      b.x1 += dx;
      b.y0 += dy;
      b.y1 += dy;
    }
  };
  const walk = o => {
    if (!o) return;
    mv(o.bbox);
    mv(o.baseline);
  };
  for (const b of data.blocks || []) {
    walk(b);
    for (const pa of b.paragraphs || []) {
      walk(pa);
      for (const l of pa.lines || []) {
        walk(l);
        for (const w of l.words || []) {
          walk(w);
          (w.symbols || []).forEach(walk);
        }
      }
    }
  }
  for (const k of ['paragraphs', 'lines', 'words', 'symbols'])
    for (const o of data[k] || []) {
      walk(o);
      for (const w of o.words || []) {
        walk(w);
        (w.symbols || []).forEach(walk);
      }
    }
  return data;
}

// lettura di un'immagine in grigi, intera o di un solo rettangolo (stesso risultato di «rectangle» sulla pagina intera)
export async function tessRead(worker, img, rect = null) {
  if (!rect) return (await Busy.until(worker.recognize(grayToTess(img), {}, TESS_OUT))).data;
  const { bytes, dx, dy } = grayToTess(img, rect);
  return shiftTessData((await Busy.until(worker.recognize(bytes, {}, TESS_OUT))).data, dx, dy);
}

/* ---------- preparazione delle pagine fuori dalla pagina web ----------
   Raddrizzamento, pulizia e analisi delle immagini (il lavoro più pesante dopo la lettura) girano in worker separati:
   la pagina resta libera e più pagine si preparano insieme, una per processore. Stesso codice (makeOCRPrep, makeImgKit),
   stessi risultati; se il browser non lo permette si lavora nella pagina come prima. */
const PageWork = (() => {
  // i moduli arrivano come parametri: il testo della funzione gira nel worker, dove i nomi del programma non esistono
  function workerMain(OCRPrep, ImgKit, OCRLayout) {
    const cache = new Map();
    const pack = img => {
      const g = new Uint8ClampedArray(img.g);
      return [{ w: img.w, h: img.h, g }, [g.buffer]];
    };
    self.onmessage = e => {
      const { id, op, a } = e.data;
      try {
        let res = true,
          tr = [];
        if (op === 'hello') res = !!new OffscreenCanvas(2, 2).getContext('2d');
        else if (op === 'prep') {
          const c = new OffscreenCanvas(a.bmp.width, a.bmp.height);
          c.getContext('2d').drawImage(a.bmp, 0, 0);
          a.bmp.close();
          const gray0 = OCRPrep.toGray(c);
          const orient = a.auto && OCRPrep.looksVertical(gray0) ? 90 : 0;
          const pr = OCRPrep.prepare(c, { deskew: a.auto, orient, enhance: true, gray: gray0, scale: a.scale || 0 });
          cache.set(a.key, { c, img: pr.img, orient, scale: a.scale || 0 });
          const [img, t] = pack(pr.img);
          res = { img, M: pr.M, angle: pr.angle, orient, scanLines: pr.scanLines };
          tr = t;
        } else if (op === 'flip' || op === 'alt') {
          // un altro verso della stessa pagina: capovolta (flip) o con l'orientamento indicato
          const k = cache.get(a.key);
          const o = op === 'flip' ? k.orient + 180 : a.orient;
          const pr = OCRPrep.prepare(k.c, { deskew: true, orient: o, enhance: true, scale: k.scale });
          k.alt = pr.img;
          k.altOrient = o;
          const [img, t] = pack(pr.img);
          res = { img, M: pr.M, angle: pr.angle, scanLines: pr.scanLines };
          tr = t;
        } else if (op === 'useAlt') {
          const k = cache.get(a.key);
          k.img = k.alt;
          k.alt = null;
          if (k.altOrient != null && Math.abs(k.altOrient - k.orient) !== 180) k.orient = k.altOrient;
        } else if (op === 'layout') {
          // analisi della pagina (OCRLayout): gruppi, riquadri ruotati, curvatura; le tabelle si trovano qui una volta sola
          const k = cache.get(a.key);
          const L = OCRLayout.pageLayout(k.img, a.s, { dewarp: a.dewarp !== false });
          if (L.warp) k.img = L.img;
          const tables = ImgKit.detectTables(k.img.g, k.img.w, k.img.h, a.s, 150);
          res = { groups: L.groups, rot: L.rot, dots: L.dots, warp: L.warp, ms: L.ms, curl: L.curl, gain: L.gain, tables };
          if (L.warp) {
            const [img, t] = pack(L.img);
            res.img = img;
            tr = t;
          }
        } else if (op === 'missed') {
          // le zone già classificate (scrittura a mano, testo ruotato) si sbiancano: non sono righe saltate
          const im0 = cache.get(a.key).img,
            tables = ImgKit.detectTables(im0.g, im0.w, im0.h, a.s, 150);
          const im = a.mask && a.mask.length ? OCRLayout.masked(im0, a.mask) : im0;
          if (im !== im0) ImgKit.seedTables(im.g, im.w, im.h, a.s, 150, tables);
          res = { bands: ImgKit.missedBands(im, a.data, a.s), tables };
        } else if (op === 'drop') {
          const k = cache.get(a.key);
          if (k) {
            k.c.width = k.c.height = 0;
            cache.delete(a.key);
          }
        }
        self.postMessage({ id, ok: true, res }, tr);
      } catch (err) {
        self.postMessage({ id, ok: false, err: String((err && err.stack) || err) });
      }
    };
  }
  let ready = null,
    url = null,
    seq = 0,
    idleT = null;
  const pool = [];
  const max = () => parallelSlots();
  function create() {
    const o = { w: new Worker(url), busy: 0, cb: new Map(), dead: false };
    o.w.onmessage = e => {
      const f = o.cb.get(e.data.id);
      o.cb.delete(e.data.id);
      f && f(e.data);
    };
    o.w.onerror = () => {
      o.dead = true;
      for (const f of o.cb.values()) f({ ok: false, err: 'worker non disponibile' });
      o.cb.clear();
    };
    return o;
  }
  const call = (o, op, a, tr = []) =>
    new Promise((res, rej) => {
      if (o.dead) return rej(new Error('worker non disponibile'));
      const id = ++seq;
      o.cb.set(id, m => (m.ok ? res(m.res) : rej(new Error(m.err))));
      o.w.postMessage({ id, op, a }, tr);
    });
  function init() {
    return (ready ||= (async () => {
      try {
        if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return false;
        url = URL.createObjectURL(
          new Blob(
            [
              `const OCRPrep = (${makeOCRPrep.toString()})();\nconst ImgKit = (${makeImgKit.toString()})();\n${sorgenteOCRLayout()}(${workerMain.toString()})(OCRPrep, ImgKit, OCRLayout);`,
            ],
            { type: 'text/javascript' },
          ),
        );
        const o = create();
        const ok = await Promise.race([call(o, 'hello', {}).catch(() => false), new Promise(r => setTimeout(() => r(false), 8000))]);
        if (!ok) {
          o.w.terminate();
          return false;
        }
        pool.push(o);
        return true;
      } catch (e) {
        console.warn('Preparazione delle pagine nella pagina web', e);
        return false;
      }
    })());
  }
  // i worker inattivi da un minuto si chiudono (memoria); si ricreano alla prossima pagina
  const idle = () => {
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      if (pool.every(o => !o.busy)) {
        pool.splice(0).forEach(o => o.w.terminate());
      }
    }, 60000);
  };
  // un worker per questa pagina (il meno occupato; se sono tutti al lavoro se ne apre un altro, fino a un processore libero)
  async function acquire() {
    if (!(await init())) return null;
    for (let i = pool.length - 1; i >= 0; i--) if (pool[i].dead) pool.splice(i, 1);
    let o = [...pool].sort((a, b) => a.busy - b.busy)[0];
    if ((!o || o.busy) && pool.length < max()) {
      o = create();
      pool.push(o);
    }
    if (!o) return null;
    o.busy++;
    clearTimeout(idleT);
    const key = 'p' + ++seq;
    let done = false;
    return {
      call: (op, a = {}, tr) => call(o, op, { key, ...a }, tr),
      release: () => {
        if (done) return;
        done = true;
        o.busy--;
        call(o, 'drop', { key }).catch(() => {});
        idle();
      },
    };
  }
  return { acquire, init };
})();

/* ---------- verso delle pagine (Ruota: pagine capovolte o di lato) ----------
   Con il testo nel PDF: la direzione delle righe sullo schermo (rotazione della pagina compresa).
   Nelle scansioni: si legge la fascia più fitta di testo nei quattro versi e vince quello con parole vere, lette con
   sicurezza, e con un distacco netto. Nel dubbio la pagina non viene toccata. */
export const PageOrient = (() => {
  const DPI = 150;
  async function fromText(page) {
    const vp = page.getViewport({ scale: 1 });
    const [va, vb, vc, vd] = vp.transform;
    const tc = await page.getTextContent();
    const bins = [0, 0, 0, 0];
    let tot = 0;
    for (const it of tc.items) {
      const n = (it.str || '').replace(/\s/g, '').length;
      if (!n) continue;
      const [a, b, c, d] = it.transform;
      if (a * d - b * c <= 0) continue; // testo specchiato: non dice nulla sul verso
      const dx = va * a + vc * b,
        dy = vb * a + vd * b;
      if (!dx && !dy) continue;
      const ang = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const k = Math.round(ang / 90) % 4,
        dev = Math.abs(((ang - k * 90 + 540) % 360) - 180);
      if (dev > 20) continue; // scritte in diagonale (filigrane, timbri)
      bins[k] += n;
      tot += n;
    }
    if (tot < 40) return null;
    const k = bins.indexOf(Math.max(...bins));
    if (bins[k] / tot < 0.8) return null; // pagina con testi in più versi: non si decide da qui
    return { rot: ((4 - k) % 4) * 90, sure: true, how: 'testo' };
  }
  // la fascia orizzontale più densa di inchiostro (30% dell'altezza)
  function band(img) {
    const rows = new Float32Array(img.h);
    for (let y = 0; y < img.h; y += 2) {
      let n = 0;
      const o = y * img.w;
      for (let x = 0; x < img.w; x += 3) if (img.g[o + x] < 128) n++;
      rows[y] = n;
    }
    const bandH = Math.max(40, Math.round(img.h * 0.3));
    let best = 0,
      bestY = 0,
      acc = 0;
    for (let y = 0; y < img.h; y++) {
      acc += rows[y];
      if (y >= bandH) acc -= rows[y - bandH];
      if (acc > best) {
        best = acc;
        bestY = y - bandH + 1;
      }
    }
    return { left: 0, top: Math.max(0, bestY), width: img.w, height: Math.min(bandH, img.h - Math.max(0, bestY)), ink: best };
  }
  // quanto è leggibile la pagina girata di «o» gradi: lettere di parole sicure (doppio peso se sono parole del dizionario)
  async function probe(worker, canvas, o, gray0) {
    const prep = OCRPrep.prepare(canvas, { deskew: true, orient: o, enhance: true, gray: o ? null : gray0 });
    const b = band(prep.img);
    if (b.ink < 30) return { o, score: 0, conf: 0 };
    const data = await tessRead(worker, prep.img, b);
    let score = 0;
    for (const w of data.words || []) {
      const c = (w.text || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if ((w.confidence ?? 0) < 75 || c.length < 3 || !/^\p{L}+$/u.test(c)) continue;
      score += c.length * (OCRFix.isWord(c.toLowerCase()) ? 2 : 1);
    }
    return { o, score, conf: data.confidence || 0 };
  }
  async function fromScan(pdfjs, p, getWorker) {
    await librerie('lexicon');
    const r = await renderPageCanvas(pdfjs, p, DPI, { maxPixels: 12e6 });
    try {
      const gray0 = OCRPrep.toGray(r.canvas);
      // pagina bianca (o quasi): non ha un verso
      let ink = 0;
      for (let i = 0; i < gray0.g.length; i += 7) if (gray0.g[i] < 140) ink++;
      if (ink / (gray0.g.length / 7) < 0.0015) return { rot: 0, sure: true, how: 'vuota' };
      const vertical = OCRPrep.looksVertical(gray0);
      const order = vertical ? [90, 270, 0, 180] : [0, 180, 90, 270];
      const worker = await getWorker();
      const res = [];
      // vince il verso con più parole sicure, solo se stacca nettamente il secondo
      const decide = minScore => {
        const [b1, b2] = [...res].sort((a, b) => b.score - a.score);
        return b1.score >= minScore && b1.conf >= 55 && b1.score >= 3 * (b2?.score || 0) + 8 ? { rot: b1.o % 360, sure: true, how: 'lettura' } : null;
      };
      res.push(await probe(worker, r.canvas, order[0], gray0));
      // diritta e letta benissimo: inutile provare gli altri versi
      if (order[0] === 0 && res[0].score >= 120 && res[0].conf >= 82) return { rot: 0, sure: true, how: 'lettura' };
      res.push(await probe(worker, r.canvas, order[1], gray0));
      const d2 = decide(60);
      if (d2) return d2;
      for (const o of order.slice(2)) res.push(await probe(worker, r.canvas, o, gray0));
      return decide(25) || { rot: 0, sure: false, how: 'lettura', score: Math.max(...res.map(x => x.score)) };
    } finally {
      r.canvas.width = r.canvas.height = 0;
    }
  }
  // verso di una pagina: {rot (gradi da aggiungere, in senso orario), sure, how}
  async function detect(pdfjs, p, getWorker) {
    const page = await pdfjs.getPage(p);
    const t = await fromText(page);
    if (t) return t;
    if (!disponibile('tesseract')) return { rot: 0, sure: false, how: 'nessuno' };
    return fromScan(pdfjs, p, getWorker);
  }
  return { detect, fromText, DPI };
})();

/* riconoscimento OCR completo di una pagina: orientamento, raddrizzamento, seconde letture, correzione del testo */
/* ---------- motore di lettura condiviso ----------
   La lettura OCR di una pagina (preparazione, lettura, riletture, testo ruotato, correzione: 5-15 s) si fa una volta
   sola per documento e impostazioni, e la usano tutti gli strumenti: Modifica, Oscura, OCR, Word, Excel, Compila, gli
   estrattori di dati… Due strumenti che chiedono insieme la stessa pagina fanno una lettura sola. Chi ha bisogno
   dell'immagine preparata la riottiene identica (stesso verso, raddrizzamento e curvatura) senza rileggere.
   Solo in memoria, nella scheda aperta: niente si salva e niente esce dal dispositivo (il centro privacy la svuota). */
export const SharedRead = (() => {
  const done = new Map(),
    flying = new Map(),
    ids = new WeakMap();
  let seq = 0;
  const MAXP = (navigator.deviceMemory || 4) >= 8 ? 600 : 250; // pagine tenute (solo testo e posizioni: poche decine di KB l'una)
  const stats = { hits: 0, waits: 0, reads: 0, msRead: 0, msSaved: 0 };
  // documento: impronta di pdf.js + lunghezza esatta del file (un PDF modificato che conserva lo stesso identificativo
  // interno non riusa mai la lettura vecchia); senza impronta, solo la stessa apertura
  const docId = pdfjs => {
    if (!ids.has(pdfjs))
      ids.set(
        pdfjs,
        (async () => {
          const f = pdfjs?.fingerprints?.[0] || pdfjs?.fingerprint;
          let len = 0;
          try {
            len = (await pdfjs.getDownloadInfo()).length;
          } catch {}
          return f && len ? f + ':' + len + ':' + pdfjs.numPages : 'd' + ++seq;
        })(),
      );
    return ids.get(pdfjs);
  };
  const key = async (pdfjs, p, o = {}) =>
    (await docId(pdfjs)) + '|' + p + '|' + JSON.stringify([o.dpi ?? 300, !!o.twoPass, o.auto !== false, o.fix !== false, [...(o.langs || ['ita'])].sort()]);
  const clone = v => {
    try {
      return structuredClone(v);
    } catch {
      return null;
    }
  };
  function put(k, rec, log, ms, dpi, auto) {
    const data = clone(rec.data);
    if (!data) return;
    done.delete(k);
    done.set(k, {
      data,
      M: rec.prep.M,
      angle: rec.prep.angle,
      scale: rec.r.scale,
      orient: rec.orient || 0,
      straightened: rec.straightened,
      log: log.map(x => ({ ...x })),
      ms,
      dpi,
      auto,
    });
    while (done.size > MAXP) done.delete(done.keys().next().value);
    stats.reads++;
    stats.msRead += ms;
  }
  // il risultato per chi lo chiede: testo e posizioni (copia), immagine preparata ricreata solo se serve
  async function view(e, pdfjs, p, { pixels = true } = {}) {
    const data = clone(e.data);
    let prep, r;
    if (pixels) {
      r = await renderPageCanvas(pdfjs, p, e.dpi, { maxPixels: 34e6 });
      prep = OCRPrep.prepare(r.canvas, { deskew: e.auto, orient: e.orient, enhance: true, scale: r.scale });
      if (e.data.warp) prep.img = OCRLayout.applyWarp(prep.img, e.data.warp);
      prep.M = e.M;
      prep.angle = e.angle;
    } else {
      prep = OCRPrep.lazyPrep({ img: null, M: e.M, angle: e.angle });
      r = { scale: e.scale, canvas: null, w: 0, h: 0 };
    }
    stats.hits++;
    stats.msSaved += e.ms;
    return { data, prep, r, straightened: e.straightened, orient: e.orient, shared: true };
  }
  return {
    key,
    put,
    view,
    stats,
    get: k => {
      const e = done.get(k);
      if (e) {
        done.delete(k);
        done.set(k, e);
      }
      return e || null;
    },
    flying: k => flying.get(k) || null,
    fly: (k, pr) => {
      flying.set(k, pr);
      pr.finally(() => flying.delete(k)).catch(() => {});
    },
    has: async (pdfjs, p, o) => done.has(await key(pdfjs, p, o)),
    // risultati in più legati alla stessa lettura (es. le celle delle tabelle rilette una per una)
    memoHas: (k, name) => !!(k && done.get(k)?.extra && name in done.get(k).extra),
    async memo(k, name, fn) {
      const e = k && done.get(k);
      if (e?.extra && name in e.extra) {
        stats.hits++;
        return clone(e.extra[name]);
      }
      const v = await fn();
      const e2 = k && done.get(k);
      if (e2) {
        const c = clone(v);
        if (c != null) (e2.extra ||= {})[name] = c;
      }
      return v;
    },
    size: () => done.size,
    clear: () => {
      done.clear();
      flying.clear();
      for (const k in stats) stats[k] = 0;
    },
  };
})();

export async function ocrRecognizePage(worker, pdfjs, p, opts = {}) {
  const k = opts.shared === false || (typeof window !== 'undefined' && window.__noSharedRead) ? null : await SharedRead.key(pdfjs, p, opts).catch(() => null);
  if (k) {
    let e = SharedRead.get(k);
    if (!e && SharedRead.flying(k)) {
      try {
        await SharedRead.flying(k);
      } catch {}
      e = SharedRead.get(k);
      if (e) SharedRead.stats.waits++;
    }
    if (e) {
      const v = await SharedRead.view(e, pdfjs, p, opts);
      if (Array.isArray(opts.fixLog)) opts.fixLog.push(...e.log.map(x => ({ ...x })));
      return v;
    }
  }
  const log = [],
    t0 = Date.now();
  const job = (async () => {
    const pw = await PageWork.acquire().catch(() => null);
    let lascia = null;
    try {
      return await ocrRecognizeCore(worker, pdfjs, p, { ...opts, fixLog: log, tieni: w => (lascia = w.tieni?.()) }, pw);
    } finally {
      lascia?.();
      pw?.release();
    }
  })();
  if (k) SharedRead.fly(k, job);
  const rec = await job;
  if (k)
    try {
      SharedRead.put(k, rec, log, Date.now() - t0, opts.dpi ?? 300, opts.auto !== false);
    } catch (e) {
      console.warn('lettura condivisa', e);
    }
  if (Array.isArray(opts.fixLog)) opts.fixLog.push(...log);
  return rec;
}

async function ocrRecognizeCore(
  worker,
  pdfjs,
  p,
  { dpi = 300, twoPass = false, auto = true, fix = true, seconda = true, langs = new Set(['ita']), fixLog = [], onPhase = () => {}, tieni = () => {} } = {},
  pw = null,
) {
  await librerie('lexicon');
  // in una rilettura restano solo le parole sulla stessa riga (via quelle della riga sopra o sotto entrate nella fascia)
  const coherent = ws => {
    const ok = ws.filter(w => (w.text || '').trim() && w.bbox);
    if (ok.length < 2) return ok;
    const cy = ok.map(w => (w.bbox.y0 + w.bbox.y1) / 2).sort((a, b) => a - b),
      mid = cy[cy.length >> 1];
    const hh = ok.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)[ok.length >> 1];
    return ok.filter(w => Math.abs((w.bbox.y0 + w.bbox.y1) / 2 - mid) < hh * 0.55);
  };
  const quickConf = async pr => {
    // the band of the page densest in text, at reduced resolution: enough to tell orientation
    const { img, canvas } = pr,
      rows = new Float32Array(img.h);
    for (let y = 0; y < img.h; y += 2) {
      let n = 0;
      const o = y * img.w;
      for (let x = 0; x < img.w; x += 3) if (img.g[o + x] < 128) n++;
      rows[y] = n;
    }
    const bandH = Math.round(img.h * 0.3);
    let best = 0,
      bestY = 0,
      acc = 0;
    for (let y = 0; y < img.h; y++) {
      acc += rows[y];
      if (y >= bandH) acc -= rows[y - bandH];
      if (acc > best) {
        best = acc;
        bestY = y - bandH + 1;
      }
    }
    const sc = 150 / dpi,
      c = h('canvas', { width: Math.round(canvas.width * sc), height: Math.round(bandH * sc) });
    c.getContext('2d').drawImage(canvas, 0, Math.max(0, bestY), canvas.width, bandH, 0, 0, c.width, c.height);
    onPhase('quick');
    const { data } = await Busy.until(worker.recognize(canvasToTess(c), {}, TESS_OUT));
    c.width = c.height = 0;
    // quota di parole «orizzontali» (più larghe che alte): il motore può riconoscere anche testo ruotato
    const ws = (data.words || []).filter(w => (w.text || '').trim().length >= 4 && w.bbox);
    quickConf.horiz = ws.length ? ws.filter(w => w.bbox.x1 - w.bbox.x0 > w.bbox.y1 - w.bbox.y0).length / ws.length : null;
    return data.confidence || 0;
  };
  const TM = { t0: Date.now() };
  const r = await renderPageCanvas(pdfjs, p, dpi, { maxPixels: 34e6 });
  TM.render = Date.now();
  let orient = 0,
    prep = null,
    flipped = false;
  // preparazione della pagina in un worker (la pagina web resta libera); altrimenti qui
  if (pw) {
    try {
      const bmp = await createImageBitmap(r.canvas);
      const res = await pw.call('prep', { bmp, auto, scale: r.scale }, [bmp]);
      orient = res.orient;
      prep = OCRPrep.lazyPrep({ img: res.img, M: res.M, angle: res.angle, scanLines: res.scanLines || [] });
    } catch (e) {
      console.warn('preparazione della pagina nel worker non riuscita', e);
      pw = null;
    }
  }
  if (!prep) {
    const gray0 = OCRPrep.toGray(r.canvas);
    if (auto && OCRPrep.looksVertical(gray0)) orient = 90;
    prep = OCRPrep.prepare(r.canvas, { deskew: auto, orient, enhance: true, gray: gray0, scale: r.scale });
  }
  TM.prep = Date.now();
  // il motore può essere ancora in avvio: intanto la pagina è stata disegnata e preparata
  worker = await Busy.until(worker);
  tieni(worker); // resta di questa pagina fino in fondo, anche se chi l'ha chiesta intanto lo restituisce
  TM.engine = Date.now();
  Busy.check();
  onPhase('main');
  // pagina «di lato»: il profilo dei punti scuri può ingannarsi su una tabella con colonne di numeri molto allineate
  // (un bilancio). Prima di leggerla ruotata si confrontano i due versi su una fascia ridotta.
  if (auto && orient === 90) {
    const c90 = await quickConf(prep),
      h90 = quickConf.horiz;
    const alt = pw
      ? OCRPrep.lazyPrep(await pw.call('alt', { orient: 0 }))
      : OCRPrep.prepare(r.canvas, { deskew: true, orient: 0, enhance: true, scale: r.scale });
    const c0 = await quickConf(alt),
      h0 = quickConf.horiz;
    // meglio dritta: parole orizzontali (il motore ha letto ruotando da sé) oppure lettura nettamente più sicura
    if ((h0 != null && h90 != null && h0 >= 0.8 && h90 <= 0.5 && c0 >= 50) || (c0 >= c90 + 10 && c0 >= 50)) {
      prep.release?.();
      prep = alt;
      orient = 0;
      if (pw) await pw.call('useAlt');
    } else alt.release?.();
    Busy.check();
  }
  // analisi della pagina (gruppi, riquadri ruotati, curvatura delle righe) prima della lettura principale
  const T = { t0: Date.now() };
  const { DocxOut } = await carica('DocxOut'); // tabelle e bande di testo della pagina
  const runLayout = async () => {
    const t = Date.now();
    try {
      const L = pw ? await pw.call('layout', { s: r.scale }) : OCRLayout.pageLayout(prep.img, r.scale);
      if (L.warp) {
        prep.release?.();
        prep.img = L.img;
        prep.warp = L.warp;
      } else if (prep.warp) prep.warp = null;
      if (L.tables) ImgKit.seedTables(prep.img.g, prep.img.w, prep.img.h, r.scale, 150, L.tables);
      L.img = null;
      L.msTot = Date.now() - t;
      return L;
    } catch (e) {
      if (e?.cancel) throw e;
      console.warn('analisi della pagina', e);
      return null;
    }
  };
  let lay = await runLayout();
  TM.layout = Date.now();
  Busy.check();
  let data = await tessRead(worker, prep.img);
  TM.read = Date.now();
  // pagina capovolta? Solo se la lettura è poco sicura si confrontano i due versi su una fascia ridotta
  // (una pagina diritta letta bene non paga più la prova del verso)
  if (auto && (data.confidence || 0) < 72) {
    const c0 = await quickConf(prep);
    if (c0 < 72) {
      const alt = pw
        ? OCRPrep.lazyPrep(await pw.call('flip'))
        : OCRPrep.prepare(r.canvas, { deskew: true, orient: orient + 180, enhance: true, scale: r.scale });
      const c1 = await quickConf(alt);
      if (c1 >= c0 + 15 && c1 >= 55) {
        prep.release?.();
        prep = alt;
        flipped = true;
        if (pw) await pw.call('useAlt');
        Busy.check();
        lay = await runLayout();
        onPhase('main');
        data = await tessRead(worker, prep.img);
      } else alt.release?.();
    }
  }
  if (twoPass && (data.confidence || 0) < 88) {
    // alternative readings of the same page; one is kept only if clearly more confident
    const variants = [() => OCRPrep.sauvola(prep.img, Math.round(dpi / 8)), () => OCRPrep.stretch(OCRPrep.median3(OCRPrep.median3(prep.img)))];
    // score = characters read with good confidence (rewards recovering more text, not skipping hard lines)
    const score = d => (d.words || []).reduce((t, w) => t + ((w.confidence || 0) >= 75 ? (w.text || '').trim().length : 0), 0);
    let best = score(data);
    for (const make of variants) {
      Busy.check();
      const d2 = await tessRead(worker, make());
      const sc = score(d2);
      if (sc > best * 1.05) {
        data = d2;
        best = sc;
      }
    }
  }
  const straightened = !!(orient || prep.angle);
  // testo su più colonne: le righe lette da una colonna all'altra si dividono, e le riletture non le riuniscono
  const zone = trovaColonne(data, prep.img, prep.scanLines);
  await rileggiMeta(data, zone, prep.img, rect => tessRead(worker, prep.img, rect));
  separaColonne(data, zone);
  Busy.check();
  // riquadri con il testo ruotato e scrittura a mano (anche firme e segni nelle celle): le loro parole escono dalla lettura
  // (mai nel Word come testo, mai nel livello di testo del PDF); per le riletture quelle zone si sbiancano
  const isWord = langs.has('ita') ? w => OCRFix.isWord(w) : w => OCRFix.isWord(w) || (w.length >= 3 && /^\p{L}+$/u.test(w) && /[aeiouyàèéìòù]/i.test(w));
  const W0 = prep.img.w,
    H0 = prep.img.h;
  let st = null;
  T.main = Date.now();
  // colore dell'inchiostro (penna blu/rossa sulla pagina a colori): dalla pagina originale, alle coordinate della lettura
  let ink = null;
  try {
    ink = OCRRegions.inkSampler(r.canvas, prep);
  } catch (e) {
    console.warn("colore dell'inchiostro", e);
  }
  try {
    st = OCRRegions.afterMain(data, lay, r.scale, W0, H0, { isWord, tables: lay ? DocxOut.detectTables(prep.img.g, W0, H0, r.scale, 150) : [], ink });
  } catch (e) {
    console.warn('zone speciali della pagina', e);
    st = null;
  }
  const rimg = st && st.mask.length ? OCRLayout.masked(prep.img, st.mask) : prep.img;
  if (rimg !== prep.img) ImgKit.seedTables(rimg.g, W0, H0, r.scale, 150, DocxOut.detectTables(prep.img.g, W0, H0, r.scale, 150));
  T.regions = Date.now();
  // seconda lettura delle righe saltate (tipico vicino a timbri, sigle e firme)
  try {
    let bands;
    if (pw) {
      const m = await pw.call('missed', {
        s: r.scale,
        mask: st ? st.mask : [],
        data: {
          words: (data.words || []).map(w => ({ bbox: w.bbox, confidence: w.confidence })),
          lines: (data.lines || []).map(l => ({ bbox: l.bbox, words: { length: (l.words || []).length } })),
        },
      });
      // le tabelle della pagina, già trovate nel worker: Word ed Excel non le ricalcolano
      ImgKit.seedTables(prep.img.g, prep.img.w, prep.img.h, r.scale, 150, m.tables);
      bands = m.bands.slice(0, 12);
    } else bands = DocxOut.missedBands(rimg, data, r.scale).slice(0, 12);
    if (bands.length) {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '7' }));
      for (const rect of bands) {
        Busy.check();
        const d2 = await tessRead(worker, rimg, rect);
        for (const ln of d2.lines || []) {
          const ws = (ln.words || []).filter(w => (w.confidence ?? 0) >= 60 && /[\p{L}\p{N}]{2,}/u.test(w.text || ''));
          // una parola sola (tipica di una cella di tabella: «Roma», «Bari») vale se letta con sicurezza e fatta di lettere o cifre
          const sola =
            ws.length === 1 && (ln.words || []).length === 1 && (ws[0].confidence ?? 0) >= 80 && /^[\p{L}\p{N}][\p{L}\p{N}.,'’-]{2,}$/u.test(ws[0].text || '');
          if (ws.length < 2 && !sola) continue;
          ln.words = coherent((ln.words || []).filter(w => (w.confidence ?? 0) >= 40));
          (data.lines ||= []).push(ln);
          (data.words ||= []).push(...ln.words);
          data.text = (data.text || '') + '\n' + ln.words.map(w => w.text).join(' ');
        }
      }
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
    }
  } catch (e) {
    if (e?.cancel) throw e;
    console.warn(e);
    try {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
    } catch {}
  }
  // parole saltate una per una (celle di tabella, campi dei moduli): si rilegge solo l'inchiostro non letto
  try {
    const rr = ImgKit.missedWords(rimg, data, r.scale);
    if (rr.length) {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '7' }));
      for (const rect of rr) {
        Busy.check();
        const d2 = await tessRead(worker, rimg, rect);
        for (const ln of d2.lines || []) {
          const ws = (ln.words || []).filter(w => (w.text || '').trim());
          const media = ws.reduce((t, w) => t + (w.confidence ?? 0), 0) / Math.max(1, ws.length);
          // solo letture sicure fatte di lettere e cifre (niente segni di timbri, firme o sporco)
          if (!ws.length || media < 78 || !ws.every(w => /[\p{L}\p{N}]{2,}/u.test(w.text) && (w.confidence ?? 0) >= 60)) continue;
          ln.words = coherent(ws);
          if (!ln.words.length) continue;
          // la lettura sicura prende il posto di quella incerta nello stesso punto («Verdi» letta al 27%)
          const sopra = (a, b) =>
            Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0) &&
            Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5 * Math.min(a.y1 - a.y0, b.y1 - b.y0);
          const via = new Set(
            (data.words || []).filter(o => o.bbox && ln.words.some(w => w.bbox && sopra(o.bbox, w.bbox) && (o.confidence ?? 0) < (w.confidence ?? 0) - 20)),
          );
          if (via.size) {
            data.words = data.words.filter(o => !via.has(o));
            for (const l of data.lines || []) if (l.words) l.words = l.words.filter(o => !via.has(o));
            data.lines = (data.lines || []).filter(l => !l.words || l.words.length);
          }
          (data.lines ||= []).push(ln);
          (data.words ||= []).push(...ln.words);
          data.text = (data.text || '') + '\n' + ln.words.map(w => w.text).join(' ');
        }
      }
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
    }
  } catch (e) {
    if (e?.cancel) throw e;
    console.warn('parole saltate', e);
    try {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
    } catch {}
  }
  // rilettura come riga unica delle righe spezzate o incerte (firme e timbri che attraversano il testo)
  try {
    const fr = DocxOut.fragmentBands(data, prep.img.w, prep.img.h, l => colonnaRiga(zone, l)).slice(0, 25);
    if (fr.length) {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '7' }));
      // quante lettere formano parole vere (dizionario) in una lettura
      const good = list =>
        list.reduce((t, w) => {
          const c = (w.text || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
          return t + (c && (/^\d+$/.test(c) || (langs.has('ita') && OCRFix.isWord(c))) ? c.length : 0);
        }, 0);
      let blurN = 0;
      for (const b of fr) {
        Busy.check();
        // la riga letta di nuovo (con la sfocatura leggera: timbri a matrice di punti, stampa a puntini)
        const reread = async blur => {
          let d2;
          if (blur) {
            const { img: bi, dx, dy } = OCRLayout.blurCrop(rimg, b.rect, 1.5);
            d2 = shiftTessData((await Busy.until(worker.recognize(grayToTess(bi), {}, TESS_OUT))).data, dx, dy);
          } else d2 = await tessRead(worker, rimg, b.rect);
          const ln = (d2.lines || []).filter(l => (l.words || []).some(w => (w.text || '').trim())).sort((a, c) => c.words.length - a.words.length)[0];
          if (!ln) return null;
          ln.words = coherent(ln.words);
          // riquadri delle parole dentro la fascia delle righe vecchie (l'inchiostro vicino li gonfia e poi toglierebbe parole buone della riga accanto)
          const oy0 = Math.min(...b.old.map(l => l.bbox.y0)),
            oy1 = Math.max(...b.old.map(l => l.bbox.y1));
          for (const w of ln.words)
            if (w.bbox && w.bbox.y1 - w.bbox.y0 > (oy1 - oy0) * 1.2) {
              w.bbox = { ...w.bbox, y0: Math.max(w.bbox.y0, oy0), y1: Math.min(w.bbox.y1, oy1) };
            }
          const ws = ln.words.filter(w => (w.text || '').trim());
          const conf =
            ws.reduce((t, w) => t + (w.confidence ?? 0) * w.text.length, 0) /
            Math.max(
              1,
              ws.reduce((t, w) => t + w.text.length, 0),
            );
          return { ln, ws, conf, g: good(ws) };
        };
        const gOld = good(b.old.flatMap(l => l.words || []));
        let got = await reread(false);
        // riga spezzata: basta una lettura unica quasi altrettanto sicura; riga incerta: deve migliorare
        let better = got && (b.frag ? (got.g >= gOld + 2 && got.conf >= b.conf - 25) || got.conf >= b.conf - 8 : got.conf >= b.conf + 3 || got.g >= gOld + 3);
        if (!better && !b.frag && b.conf < 70 && blurN < 4) {
          blurN++;
          const bl = await reread(true);
          // con la sfocatura: più lettere di parole vere, oppure tante quante e lettura nettamente più sicura
          if (bl && (bl.g > Math.max(gOld, got ? got.g : 0) || (bl.g >= gOld && bl.conf >= b.conf + 8))) {
            got = bl;
            better = true;
          }
        }
        if (better && got.ws.length >= b.n * 0.6) {
          data.lines = data.lines.filter(l => !b.old.includes(l));
          data.lines.push(got.ln);
        }
      }
      data.lines.sort((a, c) => a.bbox.y0 - c.bbox.y0);
      data.words = data.lines.flatMap(l => l.words || []);
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
    }
  } catch (e) {
    if (e?.cancel) throw e;
    console.warn(e);
    try {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
    } catch {}
  }

  try {
    DocxOut.dedupe(data);
  } catch (e) {
    console.warn(e);
  }
  T.reread = Date.now();
  // pulizia finale (parole rientrate nelle zone con le riletture, «|» sulle righe dello scanner, zeri letti «@»)
  // e lettura dei riquadri con il testo ruotato, girati nel verso giusto
  let fin = null;
  if (st) {
    try {
      fin = OCRRegions.finish(data, st, r.scale, { isWord, scanLines: prep.scanLines || [] });
    } catch (e) {
      console.warn(e);
    }
    if (st.rot.length) {
      try {
        await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '6' }));
        for (const reg of st.rot.slice(0, 6)) {
          Busy.check();
          await OCRRegions.readRotated(worker, prep.img, reg, r.scale, { isWord, fix: fix && langs.has('ita'), log: fixLog, page: p });
        }
      } catch (e) {
        if (e?.cancel) throw e;
        console.warn('testo ruotato', e);
      }
      try {
        await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
      } catch {}
    }
    data.regions = OCRRegions.regions(st, lay, data);
  } else data.regions = [];
  data.warp = prep.warp || null;
  data.scanLines = prep.scanLines || [];
  T.rot = Date.now();

  ordinaColonne(data, zone);
  TM.beforeFix = Date.now();
  // correzione del testo (lessico italiano, errori tipici dell'OCR, contesto)
  if (fix && langs.has('ita')) {
    try {
      Busy.set(null, `Pagina ${p} — correzione del testo`);
      OCRFix.correctLines(data.lines || [], { log: fixLog, page: p });
      data.text = OCRFix.pageText(data.lines || []);
    } catch (e) {
      console.warn(e);
    }
  } else if (st || zone.length) data.text = OCRFix.pageText(data.lines || []);
  // seconda lettura delle parole incerte con un altro motore (solo sul sito, alla precisione piena, provata sull'italiano)
  if (seconda && dpi >= 300 && langs.has('ita')) {
    try {
      const { secondaLettura } = await carica('secondaLettura');
      if (await secondaLettura(prep.img, data, { isWord: w => OCRFix.isWord(w), log: fixLog, page: p })) data.text = OCRFix.pageText(data.lines || []);
    } catch (e) {
      if (e?.cancel) throw e;
      console.warn('seconda lettura', e);
    }
  }
  // «2 346 47» torna «2.346,47»: dopo la seconda lettura, che dice quali pezzi non sono sicuri
  if (fix && langs.has('ita')) {
    const tolte = unisciNumeri(data.lines || [], { log: fixLog, page: p });
    if (tolte.size) {
      data.words = (data.words || []).filter(w => !tolte.has(w));
      data.text = OCRFix.pageText(data.lines);
    }
  }
  // il testo dei riquadri ruotati, in coda alla pagina (nell'ordine di lettura)
  const rotText = (data.regions || [])
    .filter(g => g.type === 'rotated' && g.lines)
    .map(g => g.lines.join('\n'))
    .join('\n\n');
  if (rotText) data.text = (data.text || '').replace(/\s+$/, '') + '\n\n' + rotText + '\n';
  TM.end = Date.now();
  data.layout = {
    ms: {
      tm: TM,
      layout: lay ? lay.msTot : 0,
      analyze: lay?.ms?.analyze || 0,
      dewarp: lay?.ms?.dewarp || 0,
      regions: (T.regions || 0) - (T.main || 0),
      rot: (T.rot || 0) - (T.reread || 0),
    },
    curl: lay ? lay.curl : 0,
    warped: !!prep.warp,
    scanLines: (prep.scanLines || []).length,
    rot: st ? st.rot.length : 0,
    hand: st ? st.hand.length : 0,
    dropped: st ? st.dropped : null,
    fin,
  };
  // diagnostica per le prove (solo se la pagina la chiede)
  if (typeof window !== 'undefined' && Array.isArray(window.__ocrLayoutDbg))
    window.__ocrLayoutDbg.push({
      p,
      layout: data.layout,
      regions: (data.regions || []).map(g => ({ ...g, words: undefined })),
      gone: st && st.gone,
      W: prep.img.w,
      H: prep.img.h,
      words: (data.words || []).map(w => [w.text, Math.round(w.confidence ?? 0), w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1]),
      ltext: (data.lines || []).map(l => (l.words || []).map(w => w.text).join(' ')),
    });
  // orient: il verso finale (per rifare la stessa preparazione senza rileggere)
  return { data, prep, r, straightened, orient: orient + (flipped ? 180 : 0) };
}

/* tabelle con la griglia in una scansione: ogni cella si legge da sola (testo tutto della cella, mai mescolato con le vicine).
   prep: immagine preparata da OCRPrep (raddrizzata); scale = pixel per punto. Restituisce le tabelle in pixel di prep,
   con per ogni cella le righe di testo lette, gli stili dei bordi e l'allineamento del testo. */
export async function ocrTableCells(worker, prep, scale, { langs = new Set(['ita']), fix = true, pageWords = [], onCell = null, only = null } = {}) {
  await librerie('lexicon');
  const { DocxOut } = await carica('DocxOut');
  const img = prep.img,
    W = img.w,
    H = img.h,
    g = img.g;
  const tables = DocxOut.detectTables(g, W, H, scale, 150);
  if (window.__tabcap) window.__tabcap.push({ png: prep.canvas.toDataURL(), W, H, scale, tables: tables.map(t => ({ ...t, lines: undefined })) });
  if (!tables.length) return tables;
  // altezza tipica del testo nelle tabelle (dalla lettura della pagina intera): se è piccola si ingrandisce la cella
  const inT = w =>
    tables.some(
      t => (w.bbox.x0 + w.bbox.x1) / 2 > t.x0 && (w.bbox.x0 + w.bbox.x1) / 2 < t.x1 && (w.bbox.y0 + w.bbox.y1) / 2 > t.y0 && (w.bbox.y0 + w.bbox.y1) / 2 < t.y1,
    );
  const hs = pageWords
    .filter(w => w.bbox && inT(w) && /[\p{L}\p{N}]/u.test(w.text || ''))
    .map(w => w.bbox.y1 - w.bbox.y0)
    .sort((a, b) => a - b);
  const th = hs.length ? hs[hs.length >> 1] : 30;
  const up = th < 34 ? 2 : 1;
  const total = tables.reduce((n, t) => n + t.cells.length, 0);
  let done = 0;
  // segni che non sono testo: pezzi delle linee della griglia, sbavature, timbri letti come lettere
  const JUNK = /^[|!¦\\/_—–=~‘’'"`«»:;,.\-()\[\]{}°*•·]+$/;
  const junk = w => {
    const t = (w.text || '').trim();
    const c = w.confidence ?? 0;
    return !t || JUNK.test(t) || (c < 45 && t.length <= 2 && !/^\d+$/.test(t)) || (c < 20 && t.length <= 3) || (c < 10 && !/[\p{L}\p{N}]{3,}/u.test(t));
  };
  await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '6' }));
  try {
    for (const t of tables) {
      // i pezzi delle linee della griglia (anche storte: ogni pezzo segue la linea)
      const segs = t.lines || [];
      for (const c of t.cells) {
        onCell?.(done++, total);
        c.lines = [];
        if (only && !only(c)) {
          c.skipped = true;
          continue;
        } // cella già letta bene dalla pagina: niente rilettura
        // la cella vera (i 4 angoli: le linee della scansione possono essere storte) e il rettangolo che la contiene
        const q = c.quad || [
          [c.x0, c.y0],
          [c.x1, c.y0],
          [c.x1, c.y1],
          [c.x0, c.y1],
        ];
        let x0 = Math.round(Math.min(q[0][0], q[3][0])) + 1,
          y0 = Math.round(Math.min(q[0][1], q[1][1])) + 1,
          x1 = Math.round(Math.max(q[1][0], q[2][0])) - 1,
          y1 = Math.round(Math.max(q[2][1], q[3][1])) - 1;
        x0 = clamp(x0, 0, W);
        x1 = clamp(x1, 0, W);
        y0 = clamp(y0, 0, H);
        y1 = clamp(y1, 0, H);
        if (x1 - x0 < 6 || y1 - y0 < 6) continue;
        // la cella con le linee della griglia cancellate (e fuori dalla cella tutto bianco)
        const cw = x1 - x0,
          chh = y1 - y0;
        const cv1 = h('canvas', { width: cw, height: chh });
        const c1 = cv1.getContext('2d', { willReadFrequently: true });
        c1.drawImage(prep.canvas, x0, y0, cw, chh, 0, 0, cw, chh);
        c1.fillStyle = '#fff';
        const grow = 1; // solo la linea: le lettere che la toccano non devono perdere pezzi
        for (const sg of segs) {
          if (sg.x1 < x0 || sg.x0 > x1 || sg.y1 < y0 || sg.y0 > y1) continue;
          c1.fillRect(sg.x0 - x0 - grow, sg.y0 - y0 - grow, sg.x1 - sg.x0 + 2 * grow, sg.y1 - sg.y0 + 2 * grow);
        }
        if (c.quad) {
          c1.beginPath();
          c1.rect(-2, -2, cw + 4, chh + 4);
          c1.moveTo(q[0][0] - x0, q[0][1] - y0);
          for (const k of [1, 2, 3]) c1.lineTo(q[k][0] - x0, q[k][1] - y0);
          c1.closePath();
          c1.fill('evenodd');
        }
        const d = c1.getImageData(0, 0, cw, chh).data;
        // ciò che resta delle linee (ombre della scansione) ai bordi: righe o colonne quasi tutte scure
        const lum = (x, y) => {
          const i = (y * cw + x) * 4;
          return (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        };
        const dark = (x, y) => lum(x, y) < 150;
        let ax0 = 0,
          ay0 = 0,
          ax1 = cw,
          ay1 = chh;
        // resti delle linee ai bordi (anche grigi, tipici della scansione): si salta la fascia di bordo finché è «linea»
        // una linea è inchiostro continuo per gran parte del lato (il testo ha sempre degli spazi bianchi in mezzo)
        const rowInk = y => {
          let best = 0,
            run = 0;
          for (let x = ax0; x < ax1; x++) {
            if (lum(x, y) < 205) {
              if (++run > best) best = run;
            } else run = 0;
          }
          return best / Math.max(1, ax1 - ax0);
        };
        const colInk = x => {
          let best = 0,
            run = 0;
          for (let y = ay0; y < ay1; y++) {
            if (lum(x, y) < 205) {
              if (++run > best) best = run;
            } else run = 0;
          }
          return best / Math.max(1, ay1 - ay0);
        };
        // una linea vicino al bordo (anche se la griglia trovata è spostata di qualche pixel): l'ultima colonna/riga «piena» entro la fascia
        const lim = Math.round(scale * 6);
        for (let pass = 0; pass < 2; pass++) {
          let k;
          for (k = Math.min(ay0 + lim, ay1 - 3); k >= ay0; k--)
            if (rowInk(k) > 0.4) {
              ay0 = k + 1;
              break;
            }
          for (k = Math.max(ay1 - 1 - lim, ay0 + 2); k < ay1; k++)
            if (rowInk(k) > 0.4) {
              ay1 = k;
              break;
            }
          for (k = Math.min(ax0 + lim, ax1 - 3); k >= ax0; k--)
            if (colInk(k) > 0.4) {
              ax0 = k + 1;
              break;
            }
          for (k = Math.max(ax1 - 1 - lim, ax0 + 2); k < ax1; k++)
            if (colInk(k) > 0.4) {
              ax1 = k;
              break;
            }
          for (let q = 0; q < 4 && ay0 < ay1 - 2 && rowInk(ay0) > 0.22; q++) ay0++;
          for (let q = 0; q < 4 && ay1 > ay0 + 2 && rowInk(ay1 - 1) > 0.22; q++) ay1--;
          for (let q = 0; q < 4 && ax0 < ax1 - 2 && colInk(ax0) > 0.22; q++) ax0++;
          for (let q = 0; q < 4 && ax1 > ax0 + 2 && colInk(ax1 - 1) > 0.22; q++) ax1--;
        }
        // e una riga/colonna di sicurezza in più, per non lasciare l'ombra del bordo attaccata alla prima lettera
        if (ax0 > 0) ax0 = Math.min(ax1 - 2, ax0 + 1);
        if (ax1 < cw) ax1 = Math.max(ax0 + 2, ax1 - 1);
        if (ay0 > 0) ay0 = Math.min(ay1 - 2, ay0 + 1);
        if (ay1 < chh) ay1 = Math.max(ay0 + 2, ay1 - 1);
        let bx0 = ax1,
          by0 = ay1,
          bx1 = ax0,
          by1 = ay0,
          ink = 0;
        for (let y = ay0; y < ay1; y++)
          for (let x = ax0; x < ax1; x++)
            if (dark(x, y)) {
              ink++;
              if (x < bx0) bx0 = x;
              if (x > bx1) bx1 = x;
              if (y < by0) by0 = y;
              if (y > by1) by1 = y;
            }
        if (ink < 12 || bx1 - bx0 < 3 || by1 - by0 < 4) {
          cv1.width = cv1.height = 0;
          continue;
        }
        c.ink = { x0: x0 + bx0, y0: y0 + by0, x1: x0 + bx1 + 1, y1: y0 + by1 + 1 };
        const m = Math.round(2 * scale);
        const cx0 = Math.max(ax0, bx0 - m),
          cy0 = Math.max(ay0, by0 - m),
          cx1 = Math.min(ax1, bx1 + m + 1),
          cy1 = Math.min(ay1, by1 + m + 1);
        // ingrandimento secondo l'altezza delle righe di testo della cella (Tesseract legge meglio lettere alte ~40 px)
        const runs = [];
        let rs = -1;
        for (let y = by0; y <= by1 + 1; y++) {
          let n = 0;
          if (y <= by1)
            for (let x = bx0; x <= bx1; x++)
              if (dark(x, y)) {
                n++;
                if (n > 1) break;
              }
          if (n > 1 && rs < 0) rs = y;
          else if (n <= 1 && rs >= 0) {
            runs.push(y - rs);
            rs = -1;
          }
        }
        const lh = runs.length ? runs.sort((a, b) => a - b)[runs.length >> 1] : 30;
        const upC = clamp(Math.ceil(36 / Math.max(6, lh)), up, 4);
        const pad = 14;
        const cv = h('canvas', { width: (cx1 - cx0) * upC + pad * 2, height: (cy1 - cy0) * upC + pad * 2 });
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, cv.width, cv.height);
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(cv1, cx0, cy0, cx1 - cx0, cy1 - cy0, pad, pad, (cx1 - cx0) * upC, (cy1 - cy0) * upC);
        cv1.width = cv1.height = 0;
        if (window.__cellDbg) window.__cellDbg.push({ r0: c.r0, c0: c.c0, url: cv.toDataURL() });
        Busy.check();
        const { data } = await Busy.until(worker.recognize(canvasToTess(cv), {}, TESS_OUT));
        cv.width = cv.height = 0;
        const back = b => ({
          x0: x0 + cx0 + (b.x0 - pad) / upC,
          y0: y0 + cy0 + (b.y0 - pad) / upC,
          x1: x0 + cx0 + (b.x1 - pad) / upC,
          y1: y0 + cy0 + (b.y1 - pad) / upC,
        });
        // segni a mano (crocette, spunte): mai letti come testo; restano come segno ✗ al loro posto e in c.marks (px) per chi li disegna
        const raw = (data.lines || []).flatMap(ln => (ln.words || []).filter(w => (w.text || '').trim() && w.bbox));
        const mk = ImgKit.cellMarks(
          g,
          W,
          H,
          scale,
          c,
          raw.map(w => ({ ...back(w.bbox), t: w.text, conf: w.confidence ?? 0 })),
        );
        const markOf = new Set([...mk.words].map(i => raw[i]));
        if (window.__tabcap) c._raw = raw.map(w => [w.text, Math.round(w.confidence), back(w.bbox)]);
        const lines = [];
        for (const ln of data.lines || []) {
          let ws = (ln.words || []).filter(w => (w.text || '').trim() && !markOf.has(w));
          // via i segni isolati (pezzi di linee, sbavature) e le parole quasi illeggibili
          // ma «/» «–» stampati fra due parole («MODESTO / ELEVATO») restano
          const sep = (w, k) =>
            /^[\/\-–—]$/.test((w.text || '').trim()) &&
            (w.confidence ?? 0) >= 85 &&
            k > 0 &&
            k < ws.length - 1 &&
            /[\p{L}\p{N}]/u.test(ws[k - 1].text || '') &&
            /[\p{L}\p{N}]/u.test(ws[k + 1].text || '');
          ws = ws.filter((w, k) => !junk(w) || sep(w, k));
          if (!ws.length) continue;
          // simboli attaccati alla parola: «|8.623,73» «‘08/04/2024» «DYLAN|»
          for (const w of ws)
            w.text = w.text
              .trim()
              .replace(/^[|¦‘’`_=~]+/, '')
              .replace(/[|¦‘’`_=~]+$/, '');
          ws = ws.filter(w => w.text);
          if (!ws.length) continue;
          lines.push({ ...ln, bbox: back(ln.bbox), text: ws.map(w => w.text).join(' '), words: ws.map(w => ({ ...w, bbox: back(w.bbox) })) });
        }
        if (fix && langs.has('ita')) {
          try {
            OCRFix.correctLines(lines, { log: [], page: 0 });
            unisciNumeri(lines);
          } catch (e) {
            console.warn(e);
          }
        }
        c.lines = lines
          .map(l => ({
            text: (l.words || [])
              .map(w => (w.text || '').trim())
              .filter(Boolean)
              .join(' '),
            bbox: l.bbox,
            words: l.words.map(w => ({ t: (w.text || '').trim(), conf: w.confidence ?? 0, ...w.bbox })),
          }))
          .filter(l => l.text);
        // la stessa cella letta nella pagina intera: se quella lettura è nettamente più sicura (la rilettura della cella
        // a volte sbaglia cifre: «7.322,73» → «1.322,13»), vince la lettura della pagina
        if (!mk.marks.length && pageWords.length) {
          const inC = w => {
            const cx = (w.bbox.x0 + w.bbox.x1) / 2,
              cy = (w.bbox.y0 + w.bbox.y1) / 2;
            return cx > x0 && cx < x1 && cy > y0 && cy < y1;
          };
          const pw = pageWords.filter(w => w.bbox && /[\p{L}\p{N}]/u.test(w.text || '') && inC(w)).sort((a, b) => a.bbox.x0 - b.bbox.x0);
          const cw = c.lines.flatMap(l => l.words || []),
            mean = a => a.reduce((t, x) => t + x, 0) / Math.max(1, a.length);
          const pc = mean(pw.map(w => w.confidence ?? 0)),
            cc = mean(cw.map(w => w.conf ?? 0));
          const oneLine =
            pw.length && Math.max(...pw.map(w => w.bbox.y1)) - Math.min(...pw.map(w => w.bbox.y0)) < 1.7 * Math.max(...pw.map(w => w.bbox.y1 - w.bbox.y0));
          if (pw.length && oneLine && c.lines.length <= 1 && pc >= (cc < 40 ? 75 : 85) && pc >= cc + 15) {
            const bb = {
              x0: Math.min(...pw.map(w => w.bbox.x0)),
              y0: Math.min(...pw.map(w => w.bbox.y0)),
              x1: Math.max(...pw.map(w => w.bbox.x1)),
              y1: Math.max(...pw.map(w => w.bbox.y1)),
            };
            c.lines = [
              { text: pw.map(w => w.text.trim()).join(' '), bbox: bb, words: pw.map(w => ({ t: w.text.trim(), conf: w.confidence ?? 0, ...w.bbox })) },
            ];
            c.fromPage = true;
          }
          altreLetture(c.lines, pw);
        }
        if (mk.marks.length) {
          c.marks = mk.marks;
          c.mark = mk.marks.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
          // il segno nella riga di testo che attraversa (o una riga sua), nel punto in cui sta
          for (const m of mk.marks) {
            const word = { t: '✗', conf: 100, mark: true, ...m },
              my = (m.y0 + m.y1) / 2;
            const l =
              c.lines.find(l => my >= l.bbox.y0 - 2 && my <= l.bbox.y1 + 2) ||
              c.lines.find(l => Math.min(l.bbox.y1, m.y1) - Math.max(l.bbox.y0, m.y0) > (l.bbox.y1 - l.bbox.y0) * 0.5);
            if (l) {
              const k = l.words.findIndex(w => w.x0 > m.x0);
              l.words.splice(k < 0 ? l.words.length : k, 0, word);
              l.text = l.words.map(w => w.t).join(' ');
              l.bbox = { x0: Math.min(l.bbox.x0, m.x0), y0: l.bbox.y0, x1: Math.max(l.bbox.x1, m.x1), y1: l.bbox.y1 };
            } else {
              c.lines.push({ text: '✗', bbox: { ...m }, words: [word], mark: true });
              c.lines.sort((a, b) => a.bbox.y0 - b.bbox.y0);
            }
          }
        }
      }
    }
  } finally {
    try {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' }));
    } catch {}
  }
  return tables;
}

/* motore OCR di un documento: strato di testo invisibile nel PDF, testo semplice e (se chiesto) documento Word.
   Lo usano sia il singolo file sia l'elaborazione di più file insieme (ognuno con il suo motore, in parallelo). */
export const OCR_QUALITY = { fast: { dpi: 200, label: 'Veloce' }, acc: { dpi: 300, label: 'Accurata' }, max: { dpi: 300, label: 'Massima', twoPass: true } };

const OCR_START_ERR = () =>
  new Error(
    IS_ARTIFACT
      ? 'Impossibile avviare l’OCR: controlla la connessione e riprova.'
      : 'Impossibile avviare l’OCR: al primo utilizzo serve internet per scaricare il motore e la lingua, e il file va aperto direttamente in Chrome, Edge o Firefox (non in un’anteprima).',
  );

// chiudere un motore due volte (annullamento + pulizia) o chiedergli qualcosa dopo la chiusura non deve dare errori
function safeWorker(w) {
  if (!w || w.__safe) return w;
  const term = w.terminate.bind(w);
  let closed = null;
  w.terminate = () =>
    (closed ||= Promise.resolve()
      .then(term)
      .catch(() => {}));
  w.__safe = true;
  return w;
}

/* motori OCR condivisi: chi esce da uno strumento non li spegne, li rimette a disposizione (con le impostazioni di base);
   lo strumento seguente li trova già avviati (si risparmia l'avvio, 1-2 s a motore). Spenti da soli dopo 3 minuti senza
   lavoro; al massimo 4 tenuti per tipo. Uno strumento alla volta per motore: chi lo restituisce mentre una pagina è a metà
   lo libera solo a pagina finita (tieni), poi quel motore non risponde più a lui. Prima veniva spento o passato ad altri
   durante la lettura: errore «postMessage» o una lettura che non finiva mai. */
export const OcrPool = (() => {
  const idle = new Map(),
    stats = { reused: 0, created: 0 };
  const take = key => {
    const l = idle.get(key);
    const e = l && l.pop();
    if (!e) return null;
    clearTimeout(e.t);
    stats.reused++;
    return e.w;
  };
  function park(w, key, dpi) {
    const l = idle.get(key) || [];
    idle.set(key, l);
    if (l.length >= 4) {
      try {
        w.terminate();
      } catch {}
      return;
    }
    const e = {
      w,
      t: setTimeout(() => {
        const i = l.indexOf(e);
        if (i >= 0) l.splice(i, 1);
        try {
          w.terminate();
        } catch {}
      }, 180000),
    };
    l.push(e);
  }
  function lease(w, key, dpi) {
    let back = false,
      tenute = 0, // pagine in lettura con questo motore
      libero = null;
    const incorso = new Set(); // richieste al motore non ancora finite
    const lasciato = () => back && !tenute && !incorso.size && libero?.();
    const chiama = (t, f, a) => {
      if (back && !tenute) return Promise.reject(new CancelError());
      const r = f.apply(t, a);
      if (typeof r?.then !== 'function') return r;
      incorso.add(r);
      const via = () => {
        incorso.delete(r);
        lasciato();
      };
      r.then(via, via);
      return r;
    };
    return new Proxy(w, {
      get(t, prop) {
        if (prop === 'tieni')
          return () => {
            if (back) throw new CancelError();
            tenute++;
            let mia = true;
            return () => {
              if (!mia) return;
              mia = false;
              tenute--;
              lasciato();
            };
          };
        if (prop === 'terminate')
          return async () => {
            if (back) return;
            back = true;
            if (tenute || incorso.size) await new Promise(ok => (libero = ok));
            try {
              if (t._box) t._box.log = null;
              await t.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1', user_defined_dpi: String(dpi), tessedit_char_whitelist: '' });
              park(t, key, dpi);
            } catch {
              try {
                await t.terminate();
              } catch {}
            }
          };
        const v = t[prop];
        return typeof v === 'function' ? (...a) => chiama(t, v, a) : v;
      },
    });
  }
  return {
    take,
    lease,
    stats,
    clear: () => {
      for (const l of idle.values())
        for (const e of l.splice(0)) {
          clearTimeout(e.t);
          try {
            e.w.terminate();
          } catch {}
        }
    },
  };
})();

export async function makeOcrWorker(langs, dpi) {
  if (typeof window !== 'undefined' && window.__noSharedRead) return makeOcrWorkerNew(langs, dpi); // (solo per il banco: come prima)
  const pkey = [...langs].sort().join('+') + '|' + dpi,
    again = OcrPool.take(pkey);
  if (again) return OcrPool.lease(again, pkey, dpi);
  OcrPool.stats.created++;
  return OcrPool.lease(await makeOcrWorkerNew(langs, dpi), pkey, dpi);
}

async function makeOcrWorkerNew(langs, dpi) {
  if (!disponibile('tesseract')) throw new Error('Motore OCR non disponibile in questo file.');
  await librerie('tesseract');
  let w;
  try {
    const box = { log: null };
    w = await Tesseract.createWorker([...langs].join('+'), 1, { ...TESS_PATHS, logger: m => box.log && box.log(m), errorHandler: e => console.warn(e) });
    w._box = box;
    await w.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1', user_defined_dpi: String(dpi) });
  } catch (e) {
    console.error(e);
    try {
      await w?.terminate();
    } catch {}
    throw OCR_START_ERR();
  }
  return safeWorker(w);
}
