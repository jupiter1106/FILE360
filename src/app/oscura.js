import {
  Busy,
  Jobs,
  canvasToBytes,
  carica,
  checkbox,
  clamp,
  loadLib,
  pdfSafe,
  plural,
  renderPageCanvas,
  seg,
  showResult,
  toast,
  toastActions,
  withBusy,
} from './00-avvio.js';
import { onLeave } from './01-motore-testo-pdf.js';
import { Flow } from './15-anteprima-documento-attivo-progetti.js';
import { inParallel, openPdf, parallelSlots, sec, storiaModifiche, tick, toHex, toolBtn, workspace } from './attrezzi-pdf.js';
import { IS_TOUCH, h, ic } from './fondamenta.js';
import {
  PDFDocument,
  PDFLib,
  StandardFonts,
  TextRenderingMode,
  beginText,
  disponibile,
  endText,
  librerie,
  pdfDocument,
  popGraphicsState,
  pronte,
  pushGraphicsState,
  rgb,
  rotateAndSkewTextDegreesAndTranslate,
  setCharacterSqueeze,
  setFontAndSize,
  setTextRenderingMode,
  showText,
} from './librerie.js';
import { OCR_STATUS, TESS_OUT, canvasToTess, makeOcrWorker, pageHasImage } from './ocr-motore.js';
import { pageMixed } from './ocr-revisione.js';
import { REDACT_MODELS, RedactKit, startRedactMany } from './oscura-kit.js';
import { PiiKit } from './pii.js';
import { Viewer } from './visore.js';
/* Oscura: lo strumento */
export async function startRedact(stage, files, _tool, auto = null) {
  // l'elenco dei Comuni (riconoscere città e province) c'è sempre prima di cercare i dati: il risultato non dipende da quando lo si apre
  await carica('COMUNI_IT').catch(() => {});
  // più file: stesso modello e stesse regole su ciascuno, in automatico (startRedactMany)
  if (!auto && files.length > 1) return startRedactMany(stage, files);
  const RK = RedactKit;
  // auto: il motore lavora senza interfaccia (per «più file») e restituisce il risultato invece di mostrarlo
  const busy = (t, fn, o) => (auto ? fn() : withBusy(t, fn, o));
  const doc = await busy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const origBytes = doc.bytes; // (l'impronta del rapporto è quella del file ricevuto)
  const boxes = Array.from({ length: N }, () => []);
  let bid = 0;
  const st = {
    color: 'match',
    dpi: 200,
    preview: false,
    meta: true,
    regex: false,
    cs: false,
    pan: false,
    pick: 'words',
    verify: true,
    model: 'gdpr',
    report: true,
    clean: true,
    ...(auto?.st || {}),
  };
  const keyOf = t =>
    RK.normChars(String(t || ''))
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  let quietAdd = false;
  /* —— fuori dal testo delle pagine: campi compilati, commenti, collegamenti, allegati, segnalibri, metadati ——
     I dati personali stanno spesso anche lì (una nota con l'IBAN, il codice fiscale in un campo, l'e-mail in un
     collegamento). I campi compilati diventano parte della pagina: si trovano e si oscurano come il resto del testo.
     Commenti e collegamenti con dati personali si tolgono dal file prodotto (opzione, attiva di base); allegati e
     segnalibri non vengono copiati; i metadati seguono la loro opzione. */
  const outside = await busy('Controllo di commenti, campi e allegati…', async () => {
    const o = { comments: [], links: [], fields: 0, attach: [], outline: [], meta: '', flattened: false, flatFail: false, hits: [] };
    for (let p = 1; p <= N; p++) {
      let anns = [];
      try {
        anns = await (await doc.pdfjs.getPage(p)).getAnnotations();
      } catch {}
      for (const a of anns) {
        if (a.subtype === 'Widget') {
          if (a.fieldType !== 'Sig' && a.fieldValue != null && String(a.fieldValue).trim() && String(a.fieldValue) !== 'Off') o.fields++;
          continue;
        }
        if (a.subtype === 'Link') {
          const u = a.url || a.unsafeUrl;
          if (u) o.links.push({ p, url: String(u) });
          continue;
        }
        if (a.subtype === 'Popup') continue;
        o.comments.push({ p, t: [a.titleObj?.str, a.contentsObj?.str, a.richText?.str].filter(Boolean).join(' '), sub: a.subtype });
      }
    }
    try {
      const at = await doc.pdfjs.getAttachments();
      if (at)
        for (const [k, v] of Object.entries(at))
          o.attach.push({
            name: v.filename || k,
            t: (() => {
              try {
                return new TextDecoder().decode(v.content).slice(0, 20000);
              } catch {
                return '';
              }
            })(),
          });
    } catch {}
    try {
      const walk = l =>
        (l || []).forEach(x => {
          o.outline.push(x.title || '');
          walk(x.items);
        });
      walk(await doc.pdfjs.getOutline());
    } catch {}
    try {
      const md = await doc.pdfjs.getMetadata();
      o.meta = [
        ...Object.values(md?.info || {}).filter(v => typeof v === 'string'),
        md?.metadata?.getAll ? Object.values(md.metadata.getAll()).flat().join(' ') : '',
      ].join(' ');
    } catch {}
    // i dati personali che si trovano lì (si cercano come nel testo; per mostrarli e per la verifica finale)
    const scan = (where, text) => {
      if (!text || !text.trim()) return;
      for (const f of PiiKit.detect(text, {})) if (!PiiKit.SOFT.has(f.cat)) o.hits.push({ where, cat: f.cat, text: f.text.replace(/\s+/g, ' ').trim() });
    };
    o.comments.forEach(c => scan('commento', c.t));
    // collegamenti: e-mail e telefono sono sempre dati personali; gli indirizzi web si tolgono solo se contengono un dato oscurato
    o.links
      .filter(l => /^(mailto|tel|sms):/i.test(l.url))
      .forEach(l => {
        let u = l.url.replace(/^(mailto|tel|sms):/i, '').replace(/[?#].*$/, '');
        try {
          u = decodeURIComponent(u);
        } catch {}
        o.hits.push({ where: 'collegamento', cat: /^mailto/i.test(l.url) ? 'email' : 'tel', text: u });
      });
    o.attach.forEach(a => scan('allegato', a.name + ' ' + a.t));
    scan('segnalibro', o.outline.join(' \n '));
    scan('metadati', o.meta);
    if (o.fields) {
      try {
        const L = await loadLib(doc.bytes),
          form = L.getForm();
        if (form.getFields().length) {
          form.flatten();
          const nb = await L.save({ useObjectStreams: false }),
            pj = await pdfDocument({ data: nb.slice(), isEvalSupported: false }).promise;
          if (pj.numPages === N) {
            try {
              doc.pdfjs.destroy();
            } catch {}
            doc.bytes = nb;
            doc.pdfjs = pj;
            o.flattened = true;
          } else {
            pj.destroy();
            o.flatFail = true;
          }
        }
      } catch (e) {
        console.warn('campi del modulo', e);
        o.flatFail = true;
      }
    }
    return o;
  });
  const outsideN = () => outside.comments.length + outside.links.length + outside.attach.length + outside.outline.length + outside.fields;
  // modelli: quali categorie si scelgono da sole dopo la ricerca (le altre restano nell'elenco, da spuntare)
  const MODELS = REDACT_MODELS;
  const pickOn = cat => {
    const m = MODELS[st.model]?.cats;
    return m ? m.includes(cat) : !PiiKit.SOFT.has(cat);
  };
  const idxCache = new Map();
  let results = [],
    pii = null; // risultati della ricerca e dei dati sensibili (da confermare)
  // annulla, ripeti e ripristina tutto: il meccanismo comune a tutti gli strumenti che modificano (Ctrl+Z, Ctrl+Y)
  const storia = storiaModifiche({
    get: () => boxes,
    set: v => {
      v.forEach((b, i) => {
        boxes[i] = b;
      });
      changed();
    },
    cosa: 'documento',
    tasti: !auto,
  });
  const save = () => storia.prima();
  // un motore OCR per gruppo di pagine scansionate (creati solo se servono)
  const workers = [];
  onLeave(() => {
    workers.forEach(w => w && w.then(x => x.terminate()).catch(() => {}));
  });
  const getWorker = k => {
    if (!workers[k]) {
      Busy.set(null, 'Pagina scansionata: avvio del riconoscimento del testo…');
      workers[k] = makeOcrWorker(new Set(['ita']), 300).then(w => {
        w._box.log = m => {
          if (OCR_STATUS[m.status]) Busy.set(null, OCR_STATUS[m.status]);
        };
        return w;
      });
      workers[k].catch(() => {
        workers[k] = null;
      });
    }
    return workers[k];
  };

  /* —— testo delle pagine (OCR per le scansioni) —— */
  function indexOf(p, label, slot = 0) {
    if (!idxCache.has(p)) {
      const job = (async () => {
        let idx = await RK.nativeIndex(doc.pdfjs, p);
        // si legge l'immagine anche quando c'è già del testo: pagina mista (scansione + testo scritto dopo) o
        // strato invisibile di un altro OCR (le sue posizioni sono approssimate: si rilegge per coprire le lettere vere)
        if (await pageHasImage(doc.pdfjs, p)) {
          const few = idx.text.replace(/\s/g, '').length < 20,
            inv = !few && (await RK.invisibleText(doc.pdfjs, p));
          const mixed = !few && !inv && (await pageMixed(doc, p).catch(() => false));
          if (few || inv || mixed) await librerie('tesseract').catch(() => {});
          // foto (non un foglio): una lettura rapida a 108 dpi dice se c'è testo in quantità; in ogni caso si cercano le scritte
          // piccole (targhe, cartelli, didascalie) e si leggono solo quelle, ad alta risoluzione
          const look = few && !inv && !mixed && pronte('tesseract') ? await photoCheck(p, slot).catch(() => null) : null;
          if (look && look.photo) {
            const w = await getWorker(slot);
            if (!look.words) {
              const z = RK.textZones(await pageImg(p));
              if (z.length) idx = RK.mergeIdx(idx, await RK.ocrZones(w, doc.pdfjs, p, z));
              idx.scan = true;
              idx.photo = true;
              return idx;
            }
            idx = await RK.ocrIndex(w, doc.pdfjs, p);
            const z = RK.textZones(await pageImg(p));
            if (z.length) idx = RK.mergeIdx(idx, await RK.ocrZones(w, doc.pdfjs, p, z, { skip: RK.boxesOfIdx(idx) }));
            idx.scan = true;
            return idx;
          }
          if ((few || inv || mixed) && pronte('tesseract')) {
            const w = { then: (res, rej) => getWorker(slot).then(res, rej) }; // avviato solo se la pagina non è già stata letta
            Busy.set(null, `${label || 'Pagina'} ${p} di ${N}: lettura della scansione (OCR)…`);
            if (mixed) {
              const { PageText } = await carica('PageText'),
                pg = await doc.pdfjs.getPage(p),
                had = PageText.boxes(await pg.getTextContent(), pg.getViewport({ scale: 1 }));
              idx = RK.mergeIdx(idx, await RK.ocrIndex(w, doc.pdfjs, p, { skip: had }));
            } else idx = await RK.ocrIndex(w, doc.pdfjs, p);
          }
        }
        idx.scan = await pageHasImage(doc.pdfjs, p).catch(() => false);
        return idx;
      })();
      idxCache.set(p, job);
      job.catch(() => idxCache.delete(p));
    }
    return idxCache.get(p);
  }
  /* pagina-immagine che non ha l'aspetto di un foglio (poca carta chiara): se a 108 dpi non si legge nemmeno una parola
     (tre lettere o cifre, sicurezza almeno 50) non c'è testo da cercare. Sulle scansioni di documenti, anche sbiadite o
     con il fondino, a 108 dpi si leggono decine di parole sicure: quelle si leggono sempre per intero. */
  async function photoCheck(p, slot) {
    const im = await pageImg(p),
      a = im.a;
    let bright = 0,
      n = 0;
    for (let i = 0; i < a.length; i += 28) {
      n++;
      if ((a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8 > 170) bright++;
    }
    if (bright / n > 0.5) return { photo: false };
    const w = await getWorker(slot),
      c = h('canvas', { width: im.w, height: im.h });
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(a), im.w, im.h), 0, 0);
    try {
      const { data } = await Busy.until(w.recognize(canvasToTess(c), {}, TESS_OUT));
      return { photo: true, words: (data.words || []).filter(x => /[\p{L}\p{N}]{3,}/u.test(x.text || '') && (x.confidence ?? 0) >= 50).length >= 3 };
    } finally {
      c.width = c.height = 0;
    }
  }
  // tutte le pagine, più d'una alla volta (le scansioni si leggono in parallelo)
  async function indexAll(label = 'Pagina') {
    let done = 0;
    return inParallel(
      Array.from({ length: N }, (_, i) => i + 1),
      parallelSlots(N),
      async (p, i, slot) => {
        const idx = await indexOf(p, label, slot);
        done++;
        Busy.set(done / N, `${done} di ${plural(N, 'pagina', 'pagine')} lette`);
        return idx;
      },
    );
  }
  /* —— sfondo sotto un'area (per il colore automatico) —— */
  const imgCache = new Map();
  async function pageImg(p) {
    if (imgCache.has(p)) return imgCache.get(p);
    const s = 1.5,
      page = await doc.pdfjs.getPage(p),
      v = page.getViewport({ scale: s });
    const c = h('canvas', { width: Math.ceil(v.width), height: Math.ceil(v.height) });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: v }).promise;
    const img = { s, w: c.width, h: c.height, a: ctx.getImageData(0, 0, c.width, c.height).data };
    c.width = c.height = 0;
    if (imgCache.size >= Math.max(5, parallelSlots() * 2)) imgCache.delete(imgCache.keys().next().value);
    imgCache.set(p, img);
    return img;
  }
  async function sampleBg(p, b) {
    try {
      const img = await pageImg(p),
        { s, w: W, h: H, a } = img;
      const X0 = clamp(Math.floor(b.x * s), 0, W - 1),
        Y0 = clamp(Math.floor(b.y * s), 0, H - 1),
        X1 = clamp(Math.ceil((b.x + b.w) * s), X0 + 1, W),
        Y1 = clamp(Math.ceil((b.y + b.h) * s), Y0 + 1, H);
      // il colore più frequente dell'area (lo sfondo: il testo occupa meno spazio), a gruppi di tinte simili
      const hist = new Map();
      const step = Math.max(1, Math.floor(Math.sqrt(((X1 - X0) * (Y1 - Y0)) / 1500)));
      for (let y = Y0; y < Y1; y += step)
        for (let x = X0; x < X1; x += step) {
          const i = (y * W + x) * 4;
          const k = ((a[i] >> 4) << 8) | ((a[i + 1] >> 4) << 4) | (a[i + 2] >> 4);
          const e = hist.get(k) || [0, 0, 0, 0];
          e[0]++;
          e[1] += a[i];
          e[2] += a[i + 1];
          e[3] += a[i + 2];
          hist.set(k, e);
        }
      let best = null;
      for (const e of hist.values()) if (!best || e[0] > best[0]) best = e;
      return toHex(best[1] / best[0], best[2] / best[0], best[3] / best[0]);
    } catch (e) {
      console.warn(e);
      return '#FFFFFF';
    }
  }
  // nelle scansioni il riquadro si allarga fino a coprire per intero le lettere che tocca (nessun pezzo di lettera
  // resta fuori: l'OCR dà riquadri approssimati); le righe lunghe (sottolineature, tabelle) non lo trascinano
  async function snapInk(p, b) {
    try {
      const { s, w: W, h: H, a } = await pageImg(p),
        bgv = (() => {
          const c = parseInt((b.bg || '#ffffff').slice(1), 16);
          return 0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
        })();
      const dark = (x, y) => {
        const i = (y * W + x) * 4;
        return 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2] < bgv - 70;
      };
      let X0 = Math.max(0, Math.floor(b.x * s)),
        Y0 = Math.max(0, Math.floor(b.y * s)),
        X1 = Math.min(W - 1, Math.ceil((b.x + b.w) * s)),
        Y1 = Math.min(H - 1, Math.ceil((b.y + b.h) * s));
      const hh = Y1 - Y0,
        mx = Math.round(hh * 0.6),
        my = Math.round(hh * 0.45);
      const col = x => {
          let n = 0;
          for (let y = Y0; y <= Y1; y++) if (dark(x, y)) n++;
          return n;
        },
        row = y => {
          let n = 0;
          for (let x = X0; x <= X1; x++) if (dark(x, y)) n++;
          return n;
        };
      const line = (n, len) => n > len * 0.6; // riga o colonna quasi tutta piena: una linea, non una lettera
      for (let k = 0; k < mx && X0 > 0; k++) {
        const n = col(X0);
        if (!n || line(n, Y1 - Y0 + 1)) break;
        X0--;
      }
      for (let k = 0; k < mx && X1 < W - 1; k++) {
        const n = col(X1);
        if (!n || line(n, Y1 - Y0 + 1)) break;
        X1++;
      }
      for (let k = 0; k < my && Y0 > 0; k++) {
        const n = row(Y0);
        if (!n || line(n, X1 - X0 + 1)) break;
        Y0--;
      }
      for (let k = 0; k < my && Y1 < H - 1; k++) {
        const n = row(Y1);
        if (!n || line(n, X1 - X0 + 1)) break;
        Y1++;
      }
      const pad = 1.2 / s;
      return { ...b, x: X0 / s - pad, y: Y0 / s - pad, w: (X1 - X0) / s + 2 * pad, h: (Y1 - Y0) / s + 2 * pad };
    } catch (e) {
      console.warn('bordi delle lettere', e);
      return b;
    }
  }
  async function addBoxes(p, list) {
    // list: [{x,y,w,h,cat?,t?}]
    const arr = boxes[p - 1];
    let n = 0;
    const scan = await pageHasImage(doc.pdfjs, p).catch(() => false);
    for (let b of list) {
      if (scan && !b.manual) b = await snapInk(p, { ...b, bg: await sampleBg(p, b) });
      if (arr.some(x => Math.abs(x.x - b.x) < 0.5 && Math.abs(x.y - b.y) < 0.5 && Math.abs(x.w - b.w) < 0.5)) continue;
      arr.push({ id: ++bid, color: 'auto', ...b, bg: b.bg || (await sampleBg(p, b)) });
      n++;
    }
    return n;
  }

  /* —— vista —— */
  const previewBtn = toolBtn('eye', 'Anteprima finale', 'Mostra come apparirà il documento', () => {
    st.preview = !st.preview;
    previewBtn.classList.toggle('on', st.preview);
    viewer.refresh();
  });
  // al telefono l'elenco dei dati trovati è sotto la pagina: in cima, il conto e la scorciatoia per arrivarci
  const piiJump = h('button', {
    class: 'btn sm pii-jump',
    hidden: true,
    onclick: () => {
      piiBox.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      const t = piiBox.querySelector('.pii-title');
      t?.focus({ preventScroll: true });
    },
  });
  const clearPageBtn = toolBtn('trash', 'Svuota pagina', 'Rimuovi le aree di questa pagina', () => {
    if (!boxes[viewer.page - 1].length) return;
    save();
    boxes[viewer.page - 1] = [];
    changed();
  });
  const panBtn = toolBtn('hand', 'Scorri', 'Tocca per scorrere la pagina invece di disegnare', () => {
    st.pan = !st.pan;
    panBtn.classList.toggle('on', st.pan);
    viewer.overlay.dataset.pan = st.pan ? '1' : '';
  });
  // scelta veloce: clic su una parola (o trascinando da una parola all'altra, doppio clic per la riga intera);
  // nello spazio vuoto si disegna un'area libera
  const pickSeg = seg(
    [
      ['words', 'Parole'],
      ['area', 'Area libera'],
    ],
    st.pick,
    v => {
      st.pick = v;
      viewer.refresh();
    },
  );
  pickSeg.classList.add('rpick');
  pickSeg.title = 'Parole: clic sulle parole da oscurare · Area libera: trascina un rettangolo';
  const viewer = auto
    ? { refresh() {}, go() {}, render() {}, destroy() {}, page: 1, cur: 1, overlay: h('div'), el: h('div'), thumbBtns: [], toPt: () => ({ x: 0, y: 0 }) }
    : new Viewer(doc, {
        tools: (() => {
          const [u, r, t] = storia.bottoni();
          return [pickSeg, IS_TOUCH ? panBtn : null, previewBtn, u, IS_TOUCH ? null : r, clearPageBtn, t].filter(Boolean);
        })(),
        onOverlay: draw,
        fit: IS_TOUCH ? 'page' : 'width',
      });
  const wordsBy = new Map(); // pagina -> { idx, words }
  function wordsFor(p) {
    if (wordsBy.has(p)) return wordsBy.get(p);
    wordsBy.set(p, null);
    indexOf(p)
      .then(idx => {
        wordsBy.set(p, { idx, words: RK.wordsOf(idx) });
        if (viewer.page === p) viewer.refresh();
      })
      .catch(e => {
        wordsBy.delete(p);
        console.warn('parole', e);
      });
    return null;
  }
  // riquadri delle parole scelte: sulla stessa riga si uniscono in una barra sola (spazi compresi)
  function joinBoxes(list) {
    const out = [];
    for (const b of list.slice().sort((p, q) => p.y - q.y || p.x - q.x)) {
      const o = out.find(
        q => Math.min(q.y + q.h, b.y + b.h) - Math.max(q.y, b.y) > Math.min(q.h, b.h) * 0.5 && b.x - (q.x + q.w) < Math.max(q.h, b.h) * 1.6 && b.x >= q.x - 1,
      );
      if (o) {
        const x1 = Math.max(o.x + o.w, b.x + b.w),
          y0 = Math.min(o.y, b.y),
          y1 = Math.max(o.y + o.h, b.y + b.h);
        o.w = x1 - o.x;
        o.y = y0;
        o.h = y1 - y0;
        o.t = (o.t ? o.t + ' ' : '') + (b.t || '');
      } else out.push({ ...b });
    }
    return out;
  }
  const COLOR_NEXT = { auto: '#000000', '#000000': '#FFFFFF', '#FFFFFF': 'auto' };
  const COLOR_LBL = { auto: 'automatico', '#000000': 'nero', '#FFFFFF': 'bianco' };
  function draw(pi, ov, z) {
    ov.dataset.tool = 'draw';
    // anteprima dei risultati da confermare (tratteggiati)
    const cand = [...(pii ? pii.items : []), ...results].filter(r => r.on && r.page === pi + 1).flatMap(r => r.boxes);
    const W = st.pick === 'words' && !st.pan && !st.preview ? wordsFor(pi + 1) : null;
    ov.classList.toggle('rwords', !!W);
    ov.replaceChildren(
      ...(W
        ? W.words.flatMap((w, wi) =>
            w.boxes.map(b =>
              h('div', {
                class: 'rword',
                dataset: { w: wi },
                style: { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px' },
              }),
            ),
          )
        : []),
      ...cand.map(b => h('div', { class: 'rcand', style: { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px' } })),
      ...boxes[pi].map(b => {
        const fill = RK.fillOf(b, st.color);
        return h(
          'div',
          {
            class: 'rbox' + (st.preview ? ' final' : '') + (fill === '#FFFFFF' ? ' light' : ''),
            dataset: { id: b.id },
            style: { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px', '--rc': fill },
          },
          h('button', { class: 'rx', title: 'Rimuovi', 'data-rm': b.id }, ic('x', 12, 3)),
          h('button', {
            class: 'rcol',
            title: `Colore: ${COLOR_LBL[b.color] || 'automatico'} (tocca per cambiare)`,
            'aria-label': 'Cambia il colore di quest’area',
            'data-col': b.id,
            style: { '--rc': fill },
          }),
        );
      }),
    );
  }
  const ov = viewer.overlay;
  ov.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const rm = e.target.closest('[data-rm]'),
      col = e.target.closest('[data-col]');
    if (st.pan && !rm && !col) return;
    if (rm) {
      e.preventDefault();
      save();
      const pi = viewer.page - 1;
      boxes[pi] = boxes[pi].filter(b => String(b.id) !== rm.dataset.rm);
      changed();
      return;
    }
    if (col) {
      e.preventDefault();
      save();
      const b = boxes[viewer.page - 1].find(x => String(x.id) === col.dataset.col);
      if (b) b.color = COLOR_NEXT[b.color || 'auto'];
      changed();
      return;
    }
    if (e.target.closest('.rbox')) return;
    const wEl = st.pick === 'words' && e.target.closest('.rword');
    if (wEl) {
      e.preventDefault();
      const W = wordsBy.get(viewer.page);
      if (!W) return;
      const a = +wEl.dataset.w;
      let b = a,
        moved = false;
      const paint = () => {
        const [i0, i1] = [Math.min(a, b), Math.max(a, b)];
        ov.querySelectorAll('.rword').forEach(el => el.classList.toggle('pick', +el.dataset.w >= i0 && +el.dataset.w <= i1));
      };
      paint();
      ov.setPointerCapture(e.pointerId);
      const mv = ev => {
        const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.rword');
        if (t && +t.dataset.w !== b) {
          b = +t.dataset.w;
          moved = true;
          paint();
        }
      };
      const up = async () => {
        ov.removeEventListener('pointermove', mv);
        ov.removeEventListener('pointerup', up);
        ov.removeEventListener('pointercancel', up);
        const [i0, i1] = [Math.min(a, b), Math.max(a, b)],
          pi = viewer.page - 1;
        // un clic su una parola già oscurata la toglie
        const hitOf = w =>
          boxes[pi].filter(r =>
            w.boxes.some(q => {
              const ix = Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x),
                iy = Math.min(q.y + q.h, r.y + r.h) - Math.max(q.y, r.y);
              return ix > 0 && iy > 0 && ix * iy > q.w * q.h * 0.6;
            }),
          );
        if (!moved && hitOf(W.words[a]).length) {
          save();
          const rm = new Set(hitOf(W.words[a]).map(r => r.id));
          boxes[pi] = boxes[pi].filter(r => !rm.has(r.id));
          changed();
          return;
        }
        save();
        await addBoxes(viewer.page, joinBoxes(W.words.slice(i0, i1 + 1).flatMap(w => w.boxes.map((q, j) => ({ ...q, t: j ? '' : w.t })))));
        changed();
        // la stessa parola (o frase) altrove nel documento: un clic per oscurarla ovunque
        const phrase = W.words
          .slice(i0, i1 + 1)
          .map(w => w.t)
          .join(' ')
          .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        if (phrase.length >= 3 && typeof toastActions === 'function')
          toastActions(`Oscurare «${phrase.length > 28 ? phrase.slice(0, 28) + '…' : phrase}» anche dove compare nel resto del documento?`, [
            [
              'Sì, ovunque',
              async () => {
                qIn.value = phrase;
                await search();
                if (results.some(r => r.on)) await addResults();
              },
            ],
          ]);
      };
      ov.addEventListener('pointermove', mv);
      ov.addEventListener('pointerup', up);
      ov.addEventListener('pointercancel', up);
      return;
    }
    const p0 = viewer.toPt(e);
    const draft = h('div', { class: 'draft' });
    ov.append(draft);
    ov.setPointerCapture(e.pointerId);
    let r = { x: p0.x, y: p0.y, w: 0, h: 0 };
    const mv = ev => {
      const p = viewer.toPt(ev);
      r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      Object.assign(draft.style, {
        left: r.x * viewer.cur + 'px',
        top: r.y * viewer.cur + 'px',
        width: r.w * viewer.cur + 'px',
        height: r.h * viewer.cur + 'px',
      });
    };
    const up = async () => {
      ov.removeEventListener('pointermove', mv);
      ov.removeEventListener('pointerup', up);
      ov.removeEventListener('pointercancel', up);
      draft.remove();
      if (r.w > 3 && r.h > 3) {
        save();
        await addBoxes(viewer.page, [{ ...r, manual: true }]);
        changed();
      }
    };
    ov.addEventListener('pointermove', mv);
    ov.addEventListener('pointerup', up);
    ov.addEventListener('pointercancel', up);
  });
  ov.addEventListener('dblclick', async e => {
    const wEl = st.pick === 'words' && e.target.closest('.rword, .rbox');
    if (!wEl) return;
    const W = wordsBy.get(viewer.page);
    if (!W) return;
    const p = viewer.toPt(e),
      w0 = W.words.find(w => w.boxes.some(q => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h));
    if (!w0) return;
    save();
    await addBoxes(viewer.page, joinBoxes(W.words.filter(w => w.line === w0.line).flatMap(w => w.boxes.map((q, j) => ({ ...q, t: j ? '' : w.t })))));
    changed();
  });
  // i passi che non avevano cambiato nulla si saltano: Ctrl+Z annulla sempre qualcosa di visibile
  if (!auto) onLeave(() => viewer.destroy());

  const countEl = h('div', { class: 'hint' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('redact', 18), 'Applica l’oscuramento');
  // il pulsante principale vale anche per i dati trovati e non ancora aggiunti: li oscura e salva in un passo
  const pendingN = () => (pii ? pii.items.filter(i => i.on).length : 0) + results.filter(r => r.on).length;
  function updRun(tot = boxes.reduce((s, b) => s + b.length, 0)) {
    const pend = pendingN();
    runBtn.disabled = false;
    // finché non c'è nulla da oscurare, il pulsante principale cerca i dati sensibili (sul telefono il pannello è sotto)
    const cleanOnly = !tot && !pend && pii && st.clean && outside.hits.length;
    runBtn.replaceChildren(
      ic(tot || pend || cleanOnly ? 'redact' : 'search', 18),
      pend
        ? `Oscura ${plural(pend, 'dato selezionato', 'dati selezionati')}${tot ? ' e le aree' : ''}`
        : tot
          ? 'Applica l’oscuramento'
          : cleanOnly
            ? 'Togli i dati da commenti e collegamenti'
            : 'Trova i dati sensibili',
    );
    // la stessa azione non compare due volte: finché il pulsante principale cerca, quello del pannello resta nascosto
    const fb = runBtn.closest('.ws')?.querySelector('.find-pii');
    if (fb) {
      fb.hidden = !(tot || pend) && !pii;
      fb.replaceChildren(ic('search', 16), pii ? 'Cerca di nuovo i dati sensibili' : 'Trova i dati sensibili');
    }
  }
  function changed() {
    viewer.refresh();
    const all = boxes.flat(),
      tot = all.length,
      pg = boxes.filter(b => b.length).length;
    const light = all.filter(b => RK.fillOf(b, st.color) !== '#000000').length;
    countEl.textContent = tot
      ? `${plural(tot, 'area da oscurare', 'aree da oscurare')} su ${plural(pg, 'pagina', 'pagine')}${light && light < tot ? ` (${light} in chiaro su fondo scuro)` : ''}.`
      : 'Nessuna area ancora: trova i dati sensibili, clicca le parole sulla pagina (trascina per sceglierne di più, doppio clic per la riga) o disegna un’area.';
    updRun(tot);
    viewer.thumbBtns.forEach((b, i) => (b.style.boxShadow = boxes[i].length ? 'inset 0 -3px 0 var(--accent)' : ''));
  }

  /* —— dati sensibili —— */
  const piiBox = h('div', { class: 'pii' });
  async function findPii() {
    const per = [];
    const ok = await busy('Ricerca dei dati sensibili…', async () => {
      const idxs = await indexAll();
      Busy.set(1, 'Riconoscimento dei dati…');
      const all = idxs.map(i => i.text).join('\n');
      const cfs = PiiKit.cfsOf(all);
      // primo giro: i nomi certi; secondo giro: gli stessi cognomi in tutto il documento
      const first = idxs.flatMap(i => PiiKit.detect(i.text, { cfs }));
      const names = PiiKit.surnamesOf(first);
      idxs.forEach((idx, k) => {
        for (const f of PiiKit.detect(idx.text, { cfs, names })) {
          const bx = RK.boxesOf(idx, f.start, f.end);
          if (bx.length)
            per.push({ page: k + 1, cat: f.cat, text: f.text.replace(/\s+/g, ' ').trim(), sure: f.sure, boxes: bx, on: pickOn(f.cat), at: [f.start, f.end] });
        }
      });
      // ogni dato trovato si cerca anche altrove nel documento: un'altra copia dello stesso dato, dove il contesto non c'era
      // (l'IBAN senza la parola «IBAN», il comune senza «in», il nome senza «Sig.»), si copre lo stesso
      {
        const seen = new Map();
        for (const it of per) {
          const v = it.text;
          if (v.replace(/[^\p{L}\p{N}]/gu, '').length >= 5 && !['importo', 'data', 'segno'].includes(it.cat) && !seen.has(v.toLowerCase()))
            seen.set(v.toLowerCase(), it);
        }
        const esc = v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
        for (const [, it] of seen) {
          const re = new RegExp('(?<![\\p{L}\\p{N}])' + esc(it.text) + '(?![\\p{L}\\p{N}])', 'giu');
          idxs.forEach((idx, k) => {
            let m;
            re.lastIndex = 0;
            while ((m = re.exec(idx.text))) {
              const s0 = m.index,
                e0 = s0 + m[0].length;
              if (per.some(q => q.page === k + 1 && q.at && q.at[0] < e0 && s0 < q.at[1])) continue;
              const bx = RK.boxesOf(idx, s0, e0);
              if (bx.length) per.push({ page: k + 1, cat: it.cat, text: it.text, sure: it.sure, boxes: bx, on: pickOn(it.cat), at: [s0, e0] });
            }
          });
        }
      }
      // firme e timbri (nelle scansioni) e codici QR o a barre (ovunque): si vedono, non sono testo
      Busy.set(1, 'Firme, timbri e codici…');
      const bd =
        typeof BarcodeDetector !== 'undefined'
          ? await BarcodeDetector.getSupportedFormats()
              .then(f => (f.length ? new BarcodeDetector({ formats: f.filter(x => /qr|data_matrix|pdf417|aztec/.test(x)) }) : null))
              .catch(() => null)
          : null;
      const signs = await inParallel(
        idxs.map((_, k) => k),
        parallelSlots(idxs.length),
        async k => {
          const per = [];
          const idx = idxs[k];
          if (!idx.scan && !bd) return per;
          try {
            const pim = await pageImg(k + 1);
            // (firme e timbri si cercano sui fogli scansionati, non nelle foto; un foglio con poche righe e le firme, quasi tutto
            // bianco, è un foglio anche se la lettura rapida l'ha preso per una foto)
            const paper = () => {
              let w = 0,
                n = 0;
              for (let j = 0; j < pim.a.length; j += 4 * 7) {
                n++;
                if (pim.a[j] > 200 && pim.a[j + 1] > 200 && pim.a[j + 2] > 200) w++;
              }
              return w / Math.max(1, n) > 0.85;
            };
            if (idx.scan && (!idx.photo || paper())) {
              const { ScanEdit } = await carica('ScanEdit');
              const g = new Uint8Array(pim.w * pim.h);
              for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (pim.a[j] * 77 + pim.a[j + 1] * 150 + pim.a[j + 2] * 29) >> 8;
              // le «parole» lette con poca sicurezza o senza senso (i tratti di una firma letti come lettere) non sono testo:
              // se restassero, la firma che coprono non si troverebbe
              const W0 = RK.wordsOf(idx),
                hs = W0.map(w => Math.max(...w.boxes.map(q => q.h))).sort((x, y) => x - y),
                mh = hs.length ? hs[hs.length >> 1] : 12;
              // (e quelle molto più alte del testo della pagina: la scrittura a mano)
              const real = w =>
                w.conf >= 72 &&
                /[\p{L}\p{N}]{2,}/u.test(w.t) &&
                !(w.t.length >= 4 && !/[aeiouàèéìòù0-9]/i.test(w.t)) &&
                Math.max(...w.boxes.map(q => q.h)) <= mh * 1.6;
              const wb = W0.filter(real)
                .flatMap(w => w.boxes)
                .map(q => ({ x0: q.x, x1: q.x + q.w, y0: q.y, y1: q.y + q.h }));
              for (const o of ScanEdit.objects({ w: pim.w, h: pim.h, rgba: pim.a, g }, pim.s, wb, [], { firme: true }).filter(
                o => Math.max(o.w, o.h) >= 40 && o.w * o.h >= 700,
              ))
                per.push({
                  page: k + 1,
                  cat: 'segno',
                  text: o.w / o.h > 1.8 ? 'Firma' : 'Timbro o firma',
                  sure: false,
                  boxes: [{ x: o.x - 2, y: o.y - 2, w: o.w + 4, h: o.h + 4 }],
                  on: pickOn('segno'),
                });
            }
            if (bd) {
              const id = new ImageData(new Uint8ClampedArray(pim.a), pim.w, pim.h);
              for (const c of await bd.detect(id)) {
                const r = c.boundingBox;
                per.push({
                  page: k + 1,
                  cat: 'segno',
                  text: 'Codice ' + (c.format === 'qr_code' ? 'QR' : c.format),
                  sure: true,
                  boxes: [{ x: r.x / pim.s - 3, y: r.y / pim.s - 3, w: r.width / pim.s + 6, h: r.height / pim.s + 6 }],
                  on: pickOn('segno'),
                });
              }
            }
          } catch (e) {
            console.warn('firme e codici', e);
          }
          return per;
        },
      );
      signs.forEach(x => per.push(...x));
      return true;
    });
    if (!ok) return;
    pii = { items: per, open: new Set() };
    drawPii();
    viewer.refresh();
    if (auto) return;
    if (!per.length) toast('Nessun dato sensibile riconosciuto: puoi cercare le parole o disegnare le aree', 'error');
    // si porta in vista il primo dato trovato (spesso è in fondo alla pagina o in un'altra pagina)
    else {
      const first = pii.items.filter(i => i.on).sort((x, y) => x.page - y.page || (x.boxes[0]?.y || 0) - (y.boxes[0]?.y || 0))[0];
      if (first) {
        if (viewer.page !== first.page && viewer.go) viewer.go(first.page);
        setTimeout(() => {
          const c = [...document.querySelectorAll('.tool .rcand')].sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top)[0];
          c?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }, 120);
      }
    }
  }
  function drawPii() {
    piiJump.hidden = !pii?.items.length;
    if (pii?.items.length) {
      const n = pii.items.filter(i => i.on).length;
      piiJump.replaceChildren(
        ic('list', 16),
        h('span', { class: 'grow' }, `${plural(pii.items.length, 'dato trovato', 'dati trovati')}${n < pii.items.length ? ` · ${n} da oscurare` : ''}`),
        h('span', { class: 'pj-go' }, 'Vedi l’elenco'),
        ic('chevron', 16),
      );
    }
    if (!pii) {
      piiBox.replaceChildren();
      return;
    }
    const by = new Map();
    for (const it of pii.items) {
      if (!by.has(it.cat)) by.set(it.cat, []);
      by.get(it.cat).push(it);
    }
    const on = pii.items.filter(i => i.on).length;
    piiBox.replaceChildren(
      pii.items.length
        ? h(
            'div',
            { class: 'row pii-head' },
            h(
              'div',
              { class: 'grow small pii-title', tabindex: -1, style: { fontWeight: 750 } },
              `${plural(pii.items.length, 'dato trovato', 'dati trovati')} in ${plural(by.size, 'categoria', 'categorie')}`,
            ),
            h(
              'button',
              {
                class: 'btn sm ghost',
                onclick: () => {
                  pii = null;
                  drawPii();
                  viewer.refresh();
                },
              },
              'Annulla',
            ),
          )
        : null,
      ...PiiKit.ORDER.filter(c => by.has(c)).map(cat => {
        const list = by.get(cat),
          n = list.filter(i => i.on).length;
        const cb = h('input', {
          type: 'checkbox',
          checked: n > 0,
          onchange: () => {
            list.forEach(i => (i.on = cb.checked));
            drawPii();
            viewer.refresh();
          },
        });
        cb.indeterminate = n > 0 && n < list.length;
        // stesse parole raggruppate, con le pagine
        const uniq = new Map();
        for (const it of list) {
          const k = it.text.toUpperCase();
          if (!uniq.has(k)) uniq.set(k, []);
          uniq.get(k).push(it);
        }
        const open = pii.open.has(cat);
        return h(
          'div',
          { class: 'pii-cat' + (open ? ' open' : '') },
          h(
            'div',
            { class: 'pii-ch' },
            cb,
            h(
              'button',
              {
                class: 'pii-ct',
                onclick: () => {
                  open ? pii.open.delete(cat) : pii.open.add(cat);
                  drawPii();
                },
              },
              h('b', {}, PiiKit.CATS[cat]),
              h('span', { class: 'pii-n' }, `${n}/${list.length}`),
              ic('right', 14),
            ),
          ),
          open
            ? h(
                'div',
                { class: 'pii-items' },
                [...uniq.values()].map(occ => {
                  const c2 = h('input', {
                    type: 'checkbox',
                    checked: occ.some(i => i.on),
                    onchange: () => {
                      occ.forEach(i => (i.on = c2.checked));
                      drawPii();
                      viewer.refresh();
                    },
                    onclick: e => e.stopPropagation(),
                  });
                  const pages = [...new Set(occ.map(i => i.page))];
                  return h(
                    'label',
                    { class: 'result', onclick: () => viewer.go(pages[0]) },
                    c2,
                    h(
                      'div',
                      {},
                      h('code', { title: occ[0].text }, occ[0].text.length > 42 ? occ[0].text.slice(0, 42) + '…' : occ[0].text),
                      !occ[0].sure ? h('span', { class: 'pii-q', title: 'Riconosciuto con meno sicurezza: controllalo' }, '?') : null,
                      h(
                        'div',
                        { class: 'muted small' },
                        `${occ.length > 1 ? occ.length + ' volte · ' : ''}p. ${pages.slice(0, 6).join(', ')}${pages.length > 6 ? '…' : ''}`,
                      ),
                    ),
                  );
                }),
              )
            : null,
        );
      }),
      pii.items.length
        ? h(
            'button',
            { class: 'btn add-pii', style: { width: '100%', marginTop: '6px' }, disabled: !on, onclick: addPii },
            ic('plus', 16),
            `Aggiungi alla pagina per controllarli (${on})`,
          )
        : null,
    );
    updRun();
  }
  async function addPii() {
    save();
    let n = 0;
    let k = 0;
    for (const it of pii.items)
      if (it.on) {
        k++;
        n += await addBoxes(
          it.page,
          it.boxes.map((b, j) => ({ ...b, cat: it.cat, t: j || it.cat === 'segno' ? undefined : it.text })),
        ); /* (firme e timbri: «Firma» è un'etichetta, non un dato da rileggere) */
      }
    pii = null;
    drawPii();
    changed();
    if (!quietAdd) toast(`${plural(k, 'dato aggiunto', 'dati aggiunti')} (${plural(n, 'riquadro', 'riquadri')}): controllali sulla pagina`);
    const first = boxes.findIndex(b => b.length);
    if (first >= 0 && !boxes[viewer.page - 1].length) viewer.go(first + 1);
  }

  /* —— ricerca di parole —— */
  const qIn = h('input', {
    class: 'input redact-q',
    placeholder: 'Parola, nome, numero…',
    onkeydown: e => {
      if (e.key === 'Enter') search();
    },
  });
  const resList = h('div', { class: 'results' });
  const resHead = h('div', { class: 'row', hidden: true });
  const regexChk = h('input', { type: 'checkbox', onchange: () => (st.regex = regexChk.checked) });
  const csChk = h('input', { type: 'checkbox', onchange: () => (st.cs = csChk.checked) });
  async function search() {
    const q = qIn.value;
    if (!q.trim()) return toast('Scrivi cosa cercare', 'error');
    let re;
    try {
      re = RK.queryRegex(q, st);
    } catch {
      return toast('Espressione regolare non valida', 'error');
    }
    const found = [];
    const ok = await busy('Ricerca nel documento…', async () => {
      const all = await indexAll();
      for (let p = 1; p <= N; p++) {
        const idx = all[p - 1];
        const hay = st.regex ? idx.text : idx.norm;
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(hay))) {
          if (!m[0].length) {
            re.lastIndex++;
            continue;
          }
          const bx = RK.boxesOf(idx, m.index, m.index + m[0].length);
          if (bx.length)
            found.push({
              page: p,
              text: idx.text
                .slice(m.index, m.index + m[0].length)
                .replace(/\s+/g, ' ')
                .trim(),
              boxes: bx,
              on: true,
            });
        }
      }
      return true;
    });
    if (!ok) return;
    results = found;
    drawResults();
    viewer.refresh();
  }
  function drawResults() {
    resHead.hidden = false;
    const on = results.filter(r => r.on).length;
    resHead.replaceChildren(
      h(
        'div',
        { class: 'grow small', style: { fontWeight: 700 } },
        results.length ? plural(results.length, 'occorrenza trovata', 'occorrenze trovate') : 'Nessuna occorrenza trovata',
      ),
      results.length ? h('button', { class: 'btn sm add-results', onclick: addResults, disabled: !on }, `Aggiungi (${on})`) : null,
    );
    updRun();
    resList.replaceChildren(
      ...results.map(r => {
        const cb = h('input', {
          type: 'checkbox',
          checked: r.on,
          onchange: () => {
            r.on = cb.checked;
            drawResults();
            viewer.refresh();
          },
          onclick: e => e.stopPropagation(),
        });
        return h(
          'label',
          { class: 'result', onclick: () => viewer.go(r.page) },
          cb,
          h('div', {}, h('span', { class: 'muted' }, `p. ${r.page}  `), h('code', {}, r.text.length > 40 ? r.text.slice(0, 40) + '…' : r.text)),
        );
      }),
    );
  }
  async function addResults() {
    save();
    let n = 0;
    for (const r of results)
      if (r.on)
        n += await addBoxes(
          r.page,
          r.boxes.map((b, j) => ({ ...b, t: j ? undefined : r.text })),
        );
    results = [];
    resList.replaceChildren();
    resHead.hidden = true;
    changed();
    if (!quietAdd) toast(`${plural(n, 'area aggiunta', 'aree aggiunte')}`);
    const first = boxes.findIndex(b => b.length);
    if (first >= 0 && !boxes[viewer.page - 1].length) viewer.go(first + 1);
  }

  const colorHint = h('div', { class: 'muted small', style: { marginTop: '6px' } });
  const drawHint = () =>
    (colorHint.textContent = {
      auto: 'Automatico: barra nera sul fondo chiaro e bianca sul fondo scuro, area per area.',
      match: 'Come lo sfondo: ogni area prende il colore che ha intorno (nelle scansioni anche la grana della carta), il testo sparisce senza lasciare segni.',
      '#000000': 'Tutte le aree in nero.',
      '#FFFFFF': 'Tutte le aree in bianco.',
    }[st.color]);
  drawHint();
  if (auto) return redactAuto();
  workspace(
    stage,
    h('div', { class: 'ws-main vw' }, piiJump, viewer.el),
    [
      sec(
        'Dati sensibili',
        h(
          'p',
          { class: 'muted small', style: { margin: '0 0 8px' } },
          'Nomi, codici fiscali, partite IVA, IBAN e carte, telefoni, email, indirizzi, nascita, documenti, targhe, utenze, IP, dati sanitari, giudiziari e particolari; importi e date da scegliere. Anche nelle scansioni e nelle pagine miste.',
        ),
        h(
          'label',
          { class: 'field' },
          'Modello',
          h(
            'select',
            {
              class: 'input rd-model',
              onchange: e => {
                st.model = e.target.value;
                if (pii) {
                  pii.items.forEach(i => (i.on = pickOn(i.cat)));
                  drawPii();
                  viewer.refresh();
                }
              },
            },
            ...Object.entries(MODELS).map(([k, m]) => h('option', { value: k, selected: k === st.model }, m.label)),
          ),
        ),
        h('button', { class: 'btn find-pii', style: { width: '100%' }, onclick: findPii }, ic('search', 16), 'Trova i dati sensibili'),
        piiBox,
      ),
      sec(
        'Cerca e oscura',
        h('div', { class: 'row' }, qIn, h('button', { class: 'btn', title: 'Cerca', onclick: () => search() }, ic('search', 16))),
        h('label', { class: 'check' }, csChk, 'Distingui maiuscole/minuscole'),
        h('label', { class: 'check' }, regexChk, 'Espressione regolare (avanzato)'),
        resHead,
        resList,
      ),
      sec('Aree', countEl),
      sec(
        'Colore delle aree',
        seg(
          [
            ['match', 'Sfondo'],
            ['auto', 'Auto'],
            ['#000000', 'Nero'],
            ['#FFFFFF', 'Bianco'],
          ],
          st.color,
          v => {
            st.color = v;
            drawHint();
            changed();
          },
        ),
        colorHint,
        h('div', { class: 'muted small', style: { marginTop: '4px' } }, 'Puoi cambiare il colore di una singola area con il pallino sull’area.'),
      ),
      outsideN()
        ? sec(
            'Fuori dal testo delle pagine',
            (() => {
              const o = outside,
                cats = where => [...new Set(o.hits.filter(x => x.where === where).map(x => PiiKit.CATS[x.cat] || x.cat))];
              const li = (t, c) => h('li', {}, t, c && c.length ? h('span', { class: 'rd-out-pii' }, ' · dati personali: ' + c.join(', ')) : null);
              const mail = o.links.filter(l => /^(mailto|tel|sms):/i.test(l.url)).length;
              return h(
                'ul',
                { class: 'rd-out' },
                o.fields
                  ? li(
                      o.flattened
                        ? `${plural(o.fields, 'campo compilato', 'campi compilati')}: ora ${o.fields === 1 ? 'fa' : 'fanno'} parte della pagina, quindi si trovano e si oscurano come il resto del testo.`
                        : `${plural(o.fields, 'campo compilato', 'campi compilati')}: non si possono rendere parte della pagina, quindi vengono tolti dal file oscurato.`,
                    )
                  : null,
                o.comments.length ? li(`${plural(o.comments.length, 'commento o nota', 'commenti o note')}`, cats('commento')) : null,
                o.links.length
                  ? li(`${plural(o.links.length, 'collegamento', 'collegamenti')}${mail ? ` (${mail} a e-mail o telefono)` : ''}`, cats('collegamento'))
                  : null,
                o.attach.length ? li(`${plural(o.attach.length, 'allegato', 'allegati')}: non vengono copiati nel file oscurato`, cats('allegato')) : null,
                o.outline.length ? li(`${plural(o.outline.length, 'segnalibro', 'segnalibri')}: non vengono copiati`, cats('segnalibro')) : null,
              );
            })(),
            checkbox(
              'Togli commenti e note, e i collegamenti a e-mail, telefono o con dati oscurati',
              st.clean,
              v => {
                st.clean = v;
                updRun();
              },
              'Restano i collegamenti tra le pagine e quelli ai siti senza dati personali.',
            ),
          )
        : null,
      sec(
        'Opzioni',
        h(
          'label',
          { class: 'field' },
          'Qualità delle pagine oscurate',
          seg(
            [
              [150, '150 dpi'],
              [200, '200 dpi'],
              [300, '300 dpi'],
            ],
            st.dpi,
            v => (st.dpi = v),
          ),
        ),
        checkbox('Rimuovi i metadati del documento', st.meta, v => (st.meta = v), 'Autore, titolo, software e date di creazione.'),
        checkbox(
          'Verifica il risultato rileggendolo',
          st.verify,
          v => (st.verify = v),
          'Le pagine oscurate si rileggono come farebbe chiunque: se un dato oscurato si legge ancora, te lo dico.',
        ),
        checkbox(
          'Rapporto di oscuramento',
          st.report,
          v => (st.report = v),
          'Un PDF a parte con che cosa è stato tolto (categorie e pagine, mai i dati), le impronte del file prima e dopo e l’esito della verifica: per dimostrarlo.',
        ),
      ),
      h(
        'div',
        { class: 'hint warn' },
        'Oscuramento definitivo: le pagine con aree oscurate diventano immagini, quindi ciò che sta sotto le aree sparisce davvero. Il resto del testo resta ricercabile.',
      ),
    ],
    [runBtn],
  );
  changed();
  Flow.trackTool(() => JSON.stringify(boxes.map(b => b.map(x => [x.x, x.y, x.w, x.h, x.color]))), {
    save: () => JSON.stringify(boxes),
    restore: s => {
      JSON.parse(s).forEach((arr, i) => {
        if (i < N) boxes[i] = arr;
      });
      bid = Math.max(bid, ...boxes.flat().map(b => b.id || 0));
      changed();
    },
  });
  requestAnimationFrame(() => viewer.render());
  // lettura anticipata delle pagine scansionate: «Trova i dati sensibili» e la ricerca le trovano già lette
  // (motori a parte, indici 100+, un processore lasciato libero, pausa durante gli altri lavori)
  let specAlive = true;
  onLeave(() => {
    specAlive = false;
  });
  if (disponibile('tesseract') && (!IS_TOUCH || (navigator.deviceMemory || 0) >= 6))
    setTimeout(async () => {
      const scans = [];
      for (let p = 1; p <= N && specAlive; p++) {
        try {
          if (await pageHasImage(doc.pdfjs, p)) scans.push(p);
          else {
            const idx = await RK.nativeIndex(doc.pdfjs, p);
            idx.scan = false;
            idxCache.set(p, Promise.resolve(idx));
          }
        } catch {}
      }
      let next = 0;
      const slot = async k => {
        for (;;) {
          while (specAlive && Jobs.running) await new Promise(r => setTimeout(r, 700));
          if (!specAlive) return;
          const i = next++;
          if (i >= scans.length) return;
          try {
            await indexOf(scans[i], 'Pagina', 100 + k);
          } catch (e) {
            console.warn('lettura anticipata', e);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(Math.max(1, parallelSlots() - 1), scans.length) }, (_, k) => slot(k)));
      for (let k = 100; k < workers.length; k++)
        if (workers[k]) {
          workers[k].then(x => x.terminate()).catch(() => {});
          workers[k] = null;
        }
    }, 900);

  // «come lo sfondo» su una scansione: la carta continua (la grana vera presa sopra e sotto l'area, specchiata), senza
  // portarsi dietro inchiostro; poi un controllo: nessun pixel scuro resta dentro l'area
  function paperFill(ctx, X0, Y0, X1, Y1, hex, W, H) {
    const w = X1 - X0,
      hh = Y1 - Y0;
    if (w <= 0 || hh <= 0) return;
    const c = parseInt(hex.slice(1), 16),
      bg = [(c >> 16) & 255, (c >> 8) & 255, c & 255],
      bgL = 0.3 * bg[0] + 0.59 * bg[1] + 0.11 * bg[2];
    const top = Math.max(0, Y0 - hh),
      bot = Math.min(H, Y1 + hh),
      D = ctx.getImageData(X0, top, w, bot - top),
      d = D.data,
      L = i => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    let seed = (X0 * 73856093) ^ (Y0 * 19349663);
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let y = Y0; y < Y1; y++) {
      const dy = y - Y0,
        up = dy < hh / 2;
      let sy = up ? Y0 - 1 - dy : Y1 + (Y1 - 1 - y);
      if (sy < top || sy >= bot) sy = -1;
      for (let x = 0; x < w; x++) {
        const o = ((y - top) * w + x) * 4;
        let ok = false;
        if (sy >= 0) {
          const si = ((sy - top) * w + x) * 4;
          if (Math.abs(L(si) - bgL) < 22) {
            d[o] = d[si];
            d[o + 1] = d[si + 1];
            d[o + 2] = d[si + 2];
            ok = true;
          }
        }
        if (!ok) {
          const n = (rnd() - 0.5) * 6;
          d[o] = bg[0] + n;
          d[o + 1] = bg[1] + n;
          d[o + 2] = bg[2] + n;
        }
        if (L(o) < bgL - 40) {
          d[o] = bg[0];
          d[o + 1] = bg[1];
          d[o + 2] = bg[2];
        } // (sicurezza: niente inchiostro dentro)
      }
    }
    ctx.putImageData(D, X0, top);
  }
  // rapporto di oscuramento: niente dati, solo che cosa (categorie, pagine, quante aree), le impronte SHA-256 del file prima e
  // dopo e l'esito della verifica. Per la responsabilità richiesta dal GDPR (dimostrare che cosa si è tolto, senza ripeterlo).
  async function redactReport(outBytes, { note, verified }) {
    const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
    const [h0, h1] = [await hex(origBytes), await hex(outBytes)];
    const byCat = new Map(),
      byPage = [];
    boxes.forEach((arr, i) => {
      if (arr.length) byPage.push(`${i + 1} (${arr.length})`);
      for (const b of arr) {
        const k = b.cat ? PiiKit.CATS[b.cat] || b.cat : 'Aree scelte a mano';
        byCat.set(k, (byCat.get(k) || 0) + 1);
      }
    });
    const pdf = await PDFDocument.create(),
      f = await pdf.embedFont(StandardFonts.Helvetica),
      fb = await pdf.embedFont(StandardFonts.HelveticaBold);
    let page = pdf.addPage([595.28, 841.89]),
      y = 790;
    const line = (t, { size = 10.5, bold = false, gap = 6 } = {}) => {
      const words = pdfSafe(f, String(t)).split(' ');
      let cur = '';
      const flush = () => {
        if (y < 60) {
          page = pdf.addPage([595.28, 841.89]);
          y = 790;
        }
        page.drawText(cur, { x: 56, y, size, font: bold ? fb : f, color: rgb(0.1, 0.1, 0.15) });
        y -= size + 4;
        cur = '';
      };
      for (const w of words) {
        if ((bold ? fb : f).widthOfTextAtSize((cur ? cur + ' ' : '') + w, size) > 483) flush();
        cur = (cur ? cur + ' ' : '') + w;
      }
      if (cur) flush();
      y -= gap;
    };
    const now = new Date();
    line('Rapporto di oscuramento', { size: 18, bold: true, gap: 10 });
    line(
      `Data: ${now.toLocaleDateString('it-IT')} ore ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} · eseguito con file360 sul dispositivo (nessun caricamento online)`,
      { size: 9.5 },
    );
    line('Documento', { size: 12, bold: true });
    line(`Originale: ${doc.name || doc.base + '.pdf'} · ${N} ${N === 1 ? 'pagina' : 'pagine'}`);
    line(`Impronta SHA-256 dell'originale: ${h0}`, { size: 8.5 });
    line(`Oscurato: ${doc.base}-oscurato.pdf`);
    line(`Impronta SHA-256 del file oscurato: ${h1}`, { size: 8.5, gap: 10 });
    line('Che cosa è stato oscurato (senza riportare i dati)', { size: 12, bold: true });
    for (const [k, n] of [...byCat].sort((a, b) => b[1] - a[1])) line(`• ${k}: ${n} ${n === 1 ? 'area' : 'aree'}`, { gap: 2 });
    y -= 6;
    line(`Pagine interessate (aree): ${byPage.join(', ')}`, { gap: 10 });
    line('Come', { size: 12, bold: true });
    line(
      `Le pagine con aree oscurate sono state ricostruite come immagine a ${st.dpi} dpi: il contenuto sotto le aree è stato eliminato, non coperto; il resto del loro testo è rimasto ricercabile. ${outside.flattened ? 'I campi compilati sono stati resi parte della pagina prima della ricerca. ' : ''}${st.clean ? 'Commenti, note e collegamenti a e-mail, telefono o con dati oscurati sono stati tolti. ' : ''}Allegati e segnalibri non sono stati copiati. ${st.meta ? 'Metadati del documento rimossi (autore, programmi, date).' : 'Metadati del documento conservati.'}`,
      { gap: 10 },
    );
    line('Verifica', { size: 12, bold: true });
    line(verified ? note : note || 'Verifica per rilettura non eseguita.');
    pdf.setTitle('Rapporto di oscuramento');
    pdf.setProducer('file360');
    pdf.setCreator('file360');
    return pdf.save();
  }
  async function run() {
    if (!pendingN() && !boxes.some(b => b.length) && !(pii && st.clean && outside.hits.length)) return findPii();
    if (pendingN()) {
      quietAdd = true;
      try {
        if (pii && pii.items.some(i => i.on)) await addPii();
        if (results.some(r => r.on)) await addResults();
      } finally {
        quietAdd = false;
      }
    }
    const tot = boxes.reduce((s, b) => s + b.length, 0);
    if (!tot && !(st.clean && outside.hits.length)) return toast('Nessuna area da oscurare', 'error');
    const checks = [];
    return busy(
      'Oscuramento in corso…',
      async () => {
        const src = await loadLib(doc.bytes);
        const out = await PDFDocument.create();
        const keep = [];
        for (let i = 0; i < N; i++) if (!boxes[i].length) keep.push(i);
        const copied = await out.copyPages(src, keep);
        // dati oscurati (testo delle aree e dati trovati fuori dal testo): per i collegamenti e per la verifica
        const hidden = [...new Set([...boxes.flat().map(b => b.t), ...outside.hits.map(x => x.text)].filter(Boolean))]
          .map(t => [t, keyOf(t)])
          .filter(([, kk]) => kk.length >= 4);
        const { PDFName } = PDFLib;
        // pagine copiate: niente campi (già parte della pagina) e, con la pulizia, niente commenti né collegamenti con dati personali
        const cleanAnnots = pg => {
          const arr = pg.node.lookup(PDFName.of('Annots'));
          if (!arr || typeof arr.size !== 'function') return;
          const keepRefs = [];
          for (let j = 0; j < arr.size(); j++) {
            const ref = arr.get(j),
              d = out.context.lookup(ref);
            if (!d || typeof d.get !== 'function') continue;
            const sub = String(d.get(PDFName.of('Subtype')) || '');
            if (sub === '/Widget') continue;
            if (sub === '/Link') {
              const A = d.lookup(PDFName.of('A')),
                U = A && typeof A.lookup === 'function' ? A.lookup(PDFName.of('URI')) : null;
              const u = U ? (U.decodeText ? U.decodeText() : String(U)) : '';
              if (u && st.clean && (/^(mailto|tel|sms):/i.test(u) || hidden.some(([, kk]) => keyOf(u).includes(kk)))) continue;
              keepRefs.push(ref);
              continue;
            }
            if (st.clean) continue; // commenti, note, evidenziazioni, timbri, allegati sulla pagina
            keepRefs.push(ref);
          }
          if (keepRefs.length) pg.node.set(PDFName.of('Annots'), out.context.obj(keepRefs));
          else pg.node.delete(PDFName.of('Annots'));
        };
        const helv = await out.embedFont(StandardFonts.Helvetica);
        let k = 0;
        for (let i = 0; i < N; i++) {
          Busy.check();
          if (!boxes[i].length) {
            const pg = copied[k++];
            cleanAnnots(pg);
            out.addPage(pg);
            continue;
          }
          Busy.set(i / N, `Pagina ${i + 1} di ${N}`);
          const r = await renderPageCanvas(doc.pdfjs, i + 1, st.dpi);
          const ctx = r.canvas.getContext('2d', { willReadFrequently: true });
          const scanPg = await pageHasImage(doc.pdfjs, i + 1).catch(() => false);
          for (const b of boxes[i]) {
            const X0 = Math.max(0, Math.floor(b.x * r.scale)),
              Y0 = Math.max(0, Math.floor(b.y * r.scale)),
              X1 = Math.min(r.canvas.width, Math.ceil((b.x + b.w) * r.scale) + 1),
              Y1 = Math.min(r.canvas.height, Math.ceil((b.y + b.h) * r.scale) + 1);
            const mode = b.color && b.color !== 'auto' ? b.color : st.color,
              fill = RK.fillOf(b, st.color);
            if (mode === 'match' && scanPg) paperFill(ctx, X0, Y0, X1, Y1, fill, r.canvas.width, r.canvas.height);
            else {
              ctx.fillStyle = fill;
              ctx.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
            }
          }
          if (st.verify && boxes[i].some(b => b.t))
            checks.push({ page: i + 1, texts: boxes[i].map(b => b.t).filter(Boolean), img: await canvasToBytes(r.canvas, 'image/png') });
          const img = await out.embedJpg(await canvasToBytes(r.canvas, 'image/jpeg', 0.9));
          const np = out.addPage([r.w, r.h]);
          np.drawImage(img, { x: 0, y: 0, width: r.w, height: r.h });
          r.canvas.width = r.canvas.height = 0;
          // la pagina oscurata resta ricercabile: il testo che non è sotto le aree torna, invisibile, al suo posto
          try {
            const idx = await indexOf(i + 1),
              hit = q => boxes[i].some(b => q.x < b.x + b.w + 0.5 && q.x + q.w > b.x - 0.5 && q.y < b.y + b.h + 0.5 && q.y + q.h > b.y - 0.5);
            const key = np.node.newFontDictionary(helv.name, helv.ref),
              ops = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
            // a tratti di riga: le parole consecutive non oscurate, con gli spazi veri fra loro (le posizioni delle singole
            // parole sono approssimate; un tratto intero ha inizio e fine giusti e chi lo legge trova gli spazi)
            const segs = [];
            let cur = null;
            for (const w of RK.wordsOf(idx)) {
              if (w.boxes.some(hit)) {
                cur = null;
                continue;
              }
              const x0 = Math.min(...w.boxes.map(q => q.x)),
                x1 = Math.max(...w.boxes.map(q => q.x + q.w)),
                y0 = Math.min(...w.boxes.map(q => q.y)),
                y1 = Math.max(...w.boxes.map(q => q.y + q.h));
              if (cur && cur.line === w.line && x0 >= cur.x1 - 1 && x0 - cur.x1 < (y1 - y0) * 3) {
                cur.t += ' ' + w.t;
                cur.x1 = Math.max(cur.x1, x1);
                cur.y0 = Math.min(cur.y0, y0);
                cur.y1 = Math.max(cur.y1, y1);
              } else segs.push((cur = { line: w.line, t: w.t, x0, x1, y0, y1 }));
            }
            for (const g of segs) {
              const txt = pdfSafe(helv, g.t);
              if (!txt.trim()) continue;
              const bh = g.y1 - g.y0;
              if (bh <= 0 || bh > 200) continue;
              const size = Math.max(1, bh * 0.82),
                nat = helv.widthOfTextAtSize(txt, size);
              if (nat <= 0) continue;
              ops.push(
                setFontAndSize(key, size),
                setCharacterSqueeze(clamp((100 * (g.x1 - g.x0)) / nat, 10, 500)),
                rotateAndSkewTextDegreesAndTranslate(0, 0, 0, g.x0, r.h - g.y1 + bh * 0.2),
                showText(helv.encodeText(txt)),
              );
            }
            ops.push(endText(), popGraphicsState());
            np.pushOperators(...ops);
          } catch (e) {
            console.warn('testo ricercabile della pagina oscurata', e);
          }
          await tick();
        }
        if (!st.meta) {
          const t = src.getTitle(),
            a = src.getAuthor(),
            s = src.getSubject();
          if (t) out.setTitle(t);
          if (a) out.setAuthor(a);
          if (s) out.setSubject(s);
          out.setProducer('file360');
        } else {
          out.setProducer('');
          out.setCreator('');
        }
        const bytes = await out.save({ useObjectStreams: true });
        const pg = boxes.filter(b => b.length).length;
        // verifica, in due parti:
        // 1. il file prodotto si rilegge per intero come lo leggerebbe un programma qualsiasi: testo di ogni pagina, commenti,
        //    campi, collegamenti, metadati, allegati. Nessun dato oscurato deve trovarsi in nessuna di queste parti;
        // 2. le pagine oscurate (immagini) si rileggono con l'OCR, come le leggerebbe una persona.
        let note = 'Controlla il risultato prima di inviarlo: i contenuti sotto le aree sono stati eliminati.',
          warn = false;
        const leaks = [],
          short = t => (t.length > 30 ? t.slice(0, 30) + '…' : t);
        let fileChecked = false;
        if (st.verify) {
          try {
            const vd = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
            const look = (where, txt) => {
              const ks = keyOf(txt);
              if (!ks) return;
              for (const [t, kk] of hidden) if (ks.includes(kk) && !leaks.some(l => l.t === t && l.where === where)) leaks.push({ t, where });
            };
            for (let p = 1; p <= vd.numPages; p++) {
              Busy.check();
              if (vd.numPages > 20) Busy.set(p / vd.numPages, `Verifica del file: pagina ${p}…`);
              const pgv = await vd.getPage(p);
              look(`testo di p. ${p}`, (await pgv.getTextContent()).items.map(x => x.str).join(''));
              for (const a of await pgv.getAnnotations())
                look(
                  a.subtype === 'Link' ? `collegamento a p. ${p}` : a.subtype === 'Widget' ? `campo a p. ${p}` : `commento a p. ${p}`,
                  [a.titleObj?.str, a.contentsObj?.str, a.fieldValue, a.url, a.unsafeUrl].filter(x => typeof x === 'string').join(' '),
                );
            }
            try {
              const md = await vd.getMetadata();
              look(
                'metadati',
                [
                  ...Object.values(md?.info || {}).filter(v => typeof v === 'string'),
                  md?.metadata?.getAll ? Object.values(md.metadata.getAll()).flat().join(' ') : '',
                ].join(' '),
              );
            } catch {}
            try {
              const at = await vd.getAttachments();
              if (at)
                look(
                  'allegati',
                  Object.values(at)
                    .map(v => (v.filename || '') + ' ' + new TextDecoder().decode(v.content))
                    .join(' '),
                );
            } catch {}
            try {
              const walk = l => (l || []).flatMap(x => [x.title || '', ...walk(x.items)]);
              look('segnalibri', walk(await vd.getOutline()).join(' '));
            } catch {}
            vd.destroy();
            fileChecked = true;
          } catch (e) {
            if (e?.name === 'AbortError' || /annull/i.test(e?.message || '')) throw e;
            console.warn('verifica del file', e);
          }
        }
        if (st.verify && checks.length) {
          try {
            await librerie('tesseract');
            const w = await getWorker(0);
            for (const [k, c] of checks.entries()) {
              Busy.check();
              Busy.set(k / checks.length, `Verifica: rilettura della pagina ${c.page}…`);
              const { data } = await w.recognize(new Blob([c.img], { type: 'image/png' })),
                got = keyOf(data.text || '');
              for (const t of new Set(c.texts)) {
                const kk = keyOf(t);
                if (kk.length >= 4 && got.includes(kk)) leaks.push({ t, where: `immagine di p. ${c.page}` });
              }
            }
          } catch (e) {
            if (e?.name === 'AbortError' || /annull/i.test(e?.message || '')) throw e;
            console.warn('verifica', e);
            fileChecked = false;
          }
        }
        if (leaks.length) {
          warn = true;
          const L = leaks.map(l => `«${short(l.t)}» (${l.where})`);
          note = `Attenzione: nel file prodotto si legge ancora ${L.slice(0, 4).join(', ')}${L.length > 4 ? ` e altri ${L.length - 4}` : ''}. Può essere un'altra copia dello stesso dato non coperta${!st.clean && leaks.some(l => /commento|collegamento/.test(l.where)) ? ', oppure un commento o un collegamento che hai scelto di tenere' : ''}: controlla prima di inviarlo.`;
        } else if (fileChecked) {
          note = `Verificato: il file prodotto è stato riletto per intero (testo, commenti, campi, collegamenti, metadati, allegati${checks.length ? `, e ${checks.length === 1 ? 'la pagina oscurata' : `le ${checks.length} pagine oscurate`} con l'OCR` : ''}) e nessun dato oscurato è più leggibile.`;
        }
        const verified = fileChecked && !leaks.length;
        const outs = [{ name: `${doc.base}-oscurato.pdf`, bytes, info: `oscuramento applicato su ${plural(pg, 'pagina', 'pagine')}` }];
        if (st.report)
          try {
            outs.push({
              name: `${doc.base} - rapporto di oscuramento.pdf`,
              bytes: await redactReport(bytes, { note, verified }),
              info: 'che cosa è stato tolto (senza i dati) e le impronte',
            });
          } catch (e) {
            console.warn('rapporto', e);
          }
        if (auto) {
          const cats = {};
          boxes.flat().forEach(b => {
            const k = b.cat ? PiiKit.CATS[b.cat] || b.cat : 'Parole scelte';
            cats[k] = (cats[k] || 0) + 1;
          });
          return { outs, note, warn, verified, areas: tot, pages: pg, cats, outside: outside.hits.length };
        }
        showResult(outs, { note, primary: 0, ...(warn ? { warn: true } : {}) });
      },
      { cancellable: true },
    );
  }
  /* senza interfaccia: dati sensibili secondo il modello, più le parole indicate, poi oscuramento e verifica come sempre */
  async function redactAuto() {
    try {
      await findPii();
      if (pii?.items.some(i => i.on)) {
        quietAdd = true;
        await addPii();
      }
      for (const w of auto.words || []) {
        qIn.value = w;
        await search();
        if (results.some(r => r.on)) {
          quietAdd = true;
          await addResults();
        }
      }
      quietAdd = false;
      const tot = boxes.reduce((s, b) => s + b.length, 0);
      if (!tot && !(st.clean && outside.hits.length))
        return { outs: [], none: true, note: 'Nessun dato da oscurare trovato in questo file.', areas: 0, pages: 0, cats: {}, outside: 0 };
      return await run();
    } finally {
      workers.forEach(w => w && w.then(x => x.terminate()).catch(() => {}));
      try {
        doc.pdfjs.destroy();
      } catch {}
    }
  }
}
