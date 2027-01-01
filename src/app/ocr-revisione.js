import { inParallel, pageTransform, parallelSlots, tick } from './attrezzi-pdf.js';
import { canvasToBytes, carica, clamp, loadLib, modal, pdfSafe, plural, renderPageCanvas, saveDoc } from './avvio.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, Jobs } from './lavori.js';
import { OcrCheck } from './lavoro-anticipato.js';
import {
  PDFLib,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rotateAndSkewTextDegreesAndTranslate,
  setCharacterSqueeze,
  setFontAndSize,
  setTextRenderingMode,
  showText,
} from './librerie.js';
import { ocrTableCells } from './ocr-celle.js';
import { controllaConti } from './ocr-conti.js';
import { numeriDubbi } from './ocr-dubbi.js';
import { OCRLayout } from './ocr-layout.js';
import { OCR_QUALITY, OCR_STATUS, makeOcrWorker, ocrRecognizePage, pageHasText } from './ocr-motore.js';
import { OCRPrep } from './ocr-preparazione.js';
import { OCRFix } from './ocr-regioni.js';
import { pezziRiga } from './ocr-seconda-scelta.js';
import { PiiKit } from './pii.js';
import STILE_DEL_MODULO from '../stile/moduli/app-ocr-revisione.css';
aggiungiStile(STILE_DEL_MODULO, 'app-ocr-revisione');
/* OCR: memoria delle letture, revisione rapida delle parole incerte e OCR di un documento */
/* ---------- lavoro anticipato ----------
   Appena il file è aperto, le pagine da leggere con l'OCR si cominciano a leggere con le impostazioni del momento,
   mentre si scelgono le opzioni: premendo «Avvia» le pagine già lette non si rileggono e quelle in lettura si aspettano.
   Se si cambiano lingua, precisione o correzioni, la lettura anticipata riparte con le nuove impostazioni (le letture
   fatte con le vecchie non si usano mai). Usa un processore in meno di quelli disponibili, per lasciare la pagina
   fluida; si ferma quando parte un altro lavoro e quando si esce dallo strumento.
   La memoria resta sotto controllo: delle pagine lette si tiene il testo con le posizioni; l'immagine preparata si
   tiene finché c'è spazio e altrimenti si ricrea identica (stesso verso, stesso raddrizzamento) solo se serve. */
const ocrRecKey = st => {
  const Q = OCR_QUALITY[st.quality];
  return JSON.stringify([Q.dpi, !!Q.twoPass, !!st.auto, !!st.fix, [...st.langs].sort()]);
};

export function createOcrCache(doc) {
  const mem = navigator.deviceMemory || 4;
  const BUDGET = (mem >= 8 ? 320 : mem >= 4 ? 160 : 60) * 1048576; // byte di immagini preparate da tenere
  const done = new Map(),
    flying = new Map(); // pagina|chiave → risultato / promessa
  let used = 0;
  const id = (p, key) => p + '|' + key;
  const store = (p, key, rec) => {
    const img = rec.prep.img,
      bytes = img ? img.g.length : 0;
    const keep = img && used + bytes <= BUDGET;
    if (keep) used += bytes;
    const data = typeof structuredClone === 'function' ? structuredClone(rec.data) : rec.data;
    done.set(id(p, key), {
      data,
      straightened: rec.straightened,
      orient: rec.orient,
      fixLog: rec.fixLog || [],
      scale: rec.r.scale,
      M: rec.prep.M,
      angle: rec.prep.angle,
      img: keep ? img : null,
    });
  };
  const view = e => {
    const data = typeof structuredClone === 'function' ? structuredClone(e.data) : e.data;
    return {
      data,
      straightened: e.straightened,
      orient: e.orient,
      fixLog: e.fixLog.map(x => ({ ...x })),
      prep: OCRPrep.lazyPrep({ img: e.img, M: e.M, angle: e.angle }),
      r: { scale: e.scale, canvas: null },
    };
  };
  return {
    has: (p, key) => done.has(id(p, key)) || flying.has(id(p, key)),
    isDone: (p, key) => done.has(id(p, key)),
    letta: (p, st) => done.has(id(p, ocrRecKey(st))),
    count: key => [...done.keys()].filter(k => k.endsWith('|' + key)).length,
    // risultato di una pagina letta (o in lettura) con le stesse impostazioni; null se non c'è
    async take(p, st) {
      const k = id(p, ocrRecKey(st));
      if (!done.has(k) && flying.has(k)) {
        try {
          await flying.get(k);
        } catch {}
      }
      const e = done.get(k);
      return e ? view(e) : null;
    },
    put(p, st, rec) {
      try {
        store(p, ocrRecKey(st), rec);
      } catch (e) {
        console.warn(e);
      }
    },
    _fly(p, key, pr) {
      const k = id(p, key);
      flying.set(k, pr);
      pr.finally(() => flying.delete(k)).catch(() => {});
    },
    _put: store,
    clear() {
      done.clear();
      flying.clear();
      used = 0;
    },
  };
}

// ricrea la pagina a colori e la sua preparazione esattamente come durante la lettura (per Word e pagine pulite)
async function ocrRedoImages(doc, p, dpi, auto, rec) {
  const r = await renderPageCanvas(doc.pdfjs, p, dpi, { maxPixels: 34e6 });
  const prep = rec.prep.img ? rec.prep : OCRPrep.prepare(r.canvas, { deskew: auto, orient: rec.orient || 0, enhance: true, scale: r.scale });
  // la stessa correzione della curvatura delle righe usata per la lettura
  if (!rec.prep.img && rec.data?.warp) prep.img = OCRLayout.applyWarp(prep.img, rec.data.warp);
  return { prep, r };
}

// la lettura anticipata di un documento (un «lettore» per strumento aperto)
export function createOcrSpec(doc, cache, { pages, onUpdate = () => {} }) {
  let key = null,
    st = null,
    run = 0,
    workers = [],
    alive = true,
    active = 0,
    target = 0;
  const slots = () => Math.max(1, parallelSlots() - 1);
  const stopWorkers = () => {
    const ws = workers;
    workers = [];
    ws.forEach(w => w && w.then(x => x.terminate()).catch(() => {}));
  };
  async function go(myRun) {
    let list;
    try {
      list = await pages(st);
    } catch {
      return;
    }
    if (myRun !== run || !alive) return;
    const todo = list.filter(p => !cache.has(p, key));
    target = list.length;
    onUpdate();
    if (!todo.length) return;
    let next = 0;
    const slot = async k => {
      for (;;) {
        // un altro lavoro in corso (anche l'OCR vero e proprio): non si ruba processore, si aspetta
        while (alive && myRun === run && typeof Jobs !== 'undefined' && Jobs.running) await new Promise(r => setTimeout(r, 700));
        if (!alive || myRun !== run) return;
        const i = next++;
        if (i >= todo.length) return;
        const p = todo[i];
        if (cache.has(p, key)) continue;
        if (!workers[k]) {
          workers[k] = makeOcrWorker(st.langs, OCR_QUALITY[st.quality].dpi);
          workers[k].catch(() => {});
        }
        const Q = OCR_QUALITY[st.quality],
          myKey = key,
          mySt = { ...st, langs: new Set(st.langs) };
        const log = [];
        const job = (async () => {
          const rec = await ocrRecognizePage(workers[k], doc.pdfjs, p, {
            dpi: Q.dpi,
            twoPass: Q.twoPass,
            auto: mySt.auto,
            fix: mySt.fix,
            langs: mySt.langs,
            fixLog: log,
          });
          if (rec.r.canvas) rec.r.canvas.width = rec.r.canvas.height = 0;
          cache._put(p, myKey, { ...rec, fixLog: log });
          rec.prep.release?.();
        })();
        cache._fly(p, myKey, job);
        active++;
        onUpdate();
        try {
          await job;
        } catch (e) {
          if (!e?.cancel) console.warn('lettura anticipata', p, e);
        }
        active--;
        onUpdate();
      }
    };
    await Promise.all(Array.from({ length: Math.min(slots(), todo.length) }, (_, k) => slot(k)));
    if (myRun === run) {
      stopWorkers();
      onUpdate();
    }
  }
  let timer = null;
  return {
    // (ri)parte con le impostazioni attuali; con impostazioni cambiate si ricomincia dopo una breve pausa
    update(state, { delay = 1200, force = false } = {}) {
      if (!alive) return;
      const k = ocrRecKey(state);
      if (k === key && !force) return;
      run++;
      stopWorkers();
      key = k;
      st = { ...state, langs: new Set(state.langs) };
      active = 0;
      onUpdate();
      clearTimeout(timer);
      const myRun = run;
      timer = setTimeout(() => go(myRun), delay);
    },
    stop() {
      alive = false;
      run++;
      clearTimeout(timer);
      stopWorkers();
    },
    status: () => ({ ready: key ? cache.count(key) : 0, target, active, key }),
  };
}

/* ---------- revisione rapida e correzioni imparate ----------
   Dopo l'OCR si possono rivedere solo le parole lette con poca sicurezza (o che non sono parole italiane), una
   accanto all'altra con il pezzo di pagina: la correzione entra nel PDF ricercabile, nel Word e nel testo.
   Le correzioni si possono ricordare: la volta dopo lo stesso errore di lettura si corregge da solo (solo se la
   lettura è incerta e la parola letta non esiste nel dizionario, per non toccare mai parole giuste). */
const ocrWordKey = (p, w) => {
  const b = w.bbox;
  return `${p}|${Math.round(b.x0)},${Math.round(b.y0)},${Math.round(b.x1)},${Math.round(b.y1)}`;
};

const OcrLearn = {
  KEY: 'officina.ocr.impara',
  load() {
    try {
      return JSON.parse(localStorage.getItem(this.KEY) || '{}') || {};
    } catch {
      return {};
    }
  },
  save(m) {
    try {
      localStorage.setItem(this.KEY, JSON.stringify(m));
    } catch {}
  },
  learn(pairs) {
    const m = this.load();
    for (const [from, to] of pairs) {
      if (!from || !to || from === to || from.length > 40 || /\d/.test(from)) continue; // un numero corretto vale solo lì
      m[from] = { to, n: (m[from]?.to === to ? m[from].n : 0) + 1 };
    }
    // al massimo 2000 correzioni ricordate (le più usate)
    const keys = Object.keys(m);
    if (keys.length > 2000)
      keys
        .sort((a, b) => m[a].n - m[b].n)
        .slice(0, keys.length - 2000)
        .forEach(k => delete m[k]);
    this.save(m);
  },
  count() {
    return Object.keys(this.load()).length;
  },
  forget() {
    try {
      localStorage.removeItem(this.KEY);
    } catch {}
  },
};

// applica le correzioni a mano (per posizione) e quelle imparate (per parola) a una pagina letta
function ocrApplyFixes(data, p, { fixes = null, learned = null, fixLog = null } = {}) {
  let changed = false;
  // parole eliminate nella revisione (correzione vuota): fuori dal testo estratto, dal PDF ricercabile e dal Word
  if (fixes && [...fixes.values()].some(v => v === '')) {
    const gone = new Set();
    for (const l of data.lines || []) {
      const keep = (l.words || []).filter(w => {
        if (w.bbox && fixes.get(ocrWordKey(p, w)) === '') {
          gone.add(w);
          fixLog?.push({ page: p, from: w.text, to: '', manual: true, removed: true });
          return false;
        }
        return true;
      });
      if (keep.length !== (l.words || []).length) {
        l.words = keep;
        l.text = keep.map(w => w.text).join(' ');
        changed = true;
      }
    }
    if (gone.size) {
      data.lines = (data.lines || []).filter(l => (l.words || []).length);
      if (Array.isArray(data.words)) data.words = data.words.filter(w => !gone.has(w));
    }
  }
  for (const l of data.lines || []) {
    let lc = false;
    for (const w of l.words || []) {
      if (!w.bbox) continue;
      const k = ocrWordKey(p, w);
      // una parola corretta a mano è certa: entra nel PDF anche se la lettura era illeggibile
      if (fixes && fixes.has(k)) {
        const to = fixes.get(k);
        if (to !== w.text) {
          fixLog?.push({ page: p, from: w.text, to, manual: true });
          w.text = to;
          w.confidence = 99;
          lc = true;
        }
        continue;
      }
      const L = learned && learned[w.text];
      if (L && (w.confidence ?? 100) < 85 && !(typeof OCRFix !== 'undefined' && OCRFix.isWord(w.text.replace(/[^\p{L}]/gu, '')))) {
        fixLog?.push({ page: p, from: w.text, to: L.to, learned: true });
        w.text = L.to;
        w.confidence = Math.max(w.confidence ?? 0, 80);
        lc = true;
      }
    }
    if (lc) {
      l.text = (l.words || []).map(w => w.text).join(' ');
      changed = true;
    }
  }
  if (changed && typeof OCRFix !== 'undefined') data.text = OCRFix.pageText(data.lines || []);
  return changed;
}

// perché un numero è fra quelli da rivedere, quando non basta l'altra lettura
function spiegaDubbio({ perche, proposta, conto }) {
  if (conto) return proposta ? `Così il conto torna: ${conto}` : `Il conto non torna: ${conto}`;
  return perche === 'controllo' ? 'La cifra di controllo non torna: c’è un carattere sbagliato.' : 'Sembra incompleto: confrontalo con la pagina.';
}

// i numeri da ricontrollare di una pagina letta, uno per riquadro della revisione (anche quando la lettura li ha spezzati in più pezzi)
export function numeriDaRivedere(righe, p) {
  const di = new Map(righe.flatMap(l => (l.words || []).map(w => [w, l])));
  const controlli = { piva: PiiKit.pivaValid, cf: PiiKit.cfValid };
  const dubbi = numeriDubbi(
    righe.flatMap(l => pezziRiga(l.words || [])),
    controlli,
  );
  const parole = righe.flatMap(l => (l.words || []).filter(w => w.bbox));
  return controllaConti(parole, dubbi).map(({ ws, proposta, perche, conto }) => {
    const l = di.get(ws[0]),
      b = ws.map(w => w.bbox);
    return {
      p,
      numero: true,
      proposta,
      perche,
      conto,
      key: ocrWordKey(p, ws[0]),
      altre: ws.slice(1).map(w => ocrWordKey(p, w)),
      text: ws.map(w => w.text.trim()).join(' '),
      conf: Math.round(Math.min(...ws.map(w => w.confidence ?? 100))),
      bbox: { x0: Math.min(...b.map(x => x.x0)), y0: Math.min(...b.map(x => x.y0)), x1: Math.max(...b.map(x => x.x1)), y1: Math.max(...b.map(x => x.y1)) },
      line: l.bbox,
      lineText: l.words.map(x => x.text).join(' '),
    };
  });
}

// le parole incerte delle pagine lette: poco sicure, o non parole del dizionario con sicurezza non piena; e i numeri dubbi
export async function ocrUncertain(cache, st, pages, { max = 400 } = {}) {
  const out = [];
  for (const p of pages) {
    const rec = await cache.take(p, st);
    if (!rec) continue;
    const numeri = st.langs.has('ita') ? numeriDaRivedere(rec.data.lines || [], p) : [],
      gia = new Set(numeri.flatMap(x => [x.key, ...x.altre]));
    out.push(...numeri);
    for (const l of rec.data.lines || [])
      for (const w of l.words || []) {
        if (w.bbox && gia.has(ocrWordKey(p, w))) continue;
        const t = (w.text || '').trim(),
          c = w.confidence ?? 100,
          core = t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        if (!w.bbox || core.length < 2 || !/\p{L}/u.test(core)) continue;
        const dict = typeof OCRFix !== 'undefined' && st.langs.has('ita') ? OCRFix.isWord(core) : true;
        if (c < 70 || (!dict && c < 90 && core.length >= 3 && !/^[A-Z0-9]{2,}$/.test(core)))
          out.push({ p, key: ocrWordKey(p, w), text: w.text, conf: Math.round(c), bbox: w.bbox, line: l.bbox, lineText: l.words.map(x => x.text).join(' ') });
      }
  }
  return out.sort((a, b) => a.p - b.p || a.line.y0 - b.line.y0 || a.bbox.x0 - b.bbox.x0).slice(0, max);
}

// «7 parole», «12 numeri», «7 parole e 12 numeri»
export const contaIncerte = L => {
  const n = L.filter(x => x.numero).length,
    w = L.length - n;
  return [w && plural(w, 'parola', 'parole'), n && plural(n, 'numero', 'numeri')].filter(Boolean).join(' e ');
};

// nel risultato: quante parole e numeri conviene ricontrollare, con il pulsante che apre la revisione
export const richiamoRevisione = (items, apri) =>
  h(
    'div',
    { class: 'rv-cta' },
    ic('eye', 18),
    h(
      'div',
      { class: 'grow' },
      h('b', {}, `${contaIncerte(items)} da controllare`),
      h('div', { class: 'muted small' }, 'Per ognuno vedi il pezzo di pagina accanto a ciò che è stato letto.'),
    ),
    h('button', { class: 'btn sm primary rv-open', onclick: apri }, 'Rivedi'),
  );

// la finestra di revisione: ritaglio della pagina, parola modificabile, Invio per passare alla successiva
export async function openOcrReview({ doc, st, cache, items, onApply }) {
  const Q = OCR_QUALITY[st.quality];
  const imgs = new Map();
  const imgOf = async p => {
    if (imgs.has(p)) return imgs.get(p);
    const rec = await cache.take(p, st);
    let img = rec.prep.img;
    if (!img) {
      const r2 = await ocrRedoImages(doc, p, Q.dpi, st.auto, rec);
      img = r2.prep.img;
      r2.r.canvas.width = 0;
    }
    imgs.set(p, img);
    return img;
  };
  const crop = async it => {
    const img = await imgOf(it.p);
    const lh = it.line.y1 - it.line.y0,
      pad = Math.round(lh * 0.35);
    const x0 = Math.max(0, Math.round(it.bbox.x0 - lh * 2.2)),
      x1 = Math.min(img.w, Math.round(it.bbox.x1 + lh * 2.2));
    const y0 = Math.max(0, Math.round(it.line.y0 - pad)),
      y1 = Math.min(img.h, Math.round(it.line.y1 + pad));
    const w = Math.max(1, x1 - x0),
      hh = Math.max(1, y1 - y0);
    const c = h('canvas', { width: w, height: hh, class: 'rv-crop' }),
      cx = c.getContext('2d'),
      id = cx.createImageData(w, hh);
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < w; x++) {
        const v = img.g[(y0 + y) * img.w + x0 + x],
          i = (y * w + x) * 4;
        id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
        id.data[i + 3] = 255;
      }
    cx.putImageData(id, 0, 0);
    // la parola da controllare, evidenziata
    cx.fillStyle = 'rgba(224,69,58,.16)';
    cx.strokeStyle = 'rgba(224,69,58,.9)';
    cx.lineWidth = Math.max(1.5, lh / 22);
    cx.fillRect(it.bbox.x0 - x0 - 2, it.bbox.y0 - y0 - 2, it.bbox.x1 - it.bbox.x0 + 4, it.bbox.y1 - it.bbox.y0 + 4);
    cx.strokeRect(it.bbox.x0 - x0 - 2, it.bbox.y0 - y0 - 2, it.bbox.x1 - it.bbox.x0 + 4, it.bbox.y1 - it.bbox.y0 + 4);
    return c;
  };
  const soliNumeri = items.every(x => x.numero); // i numeri corretti non si ricordano: valgono solo lì
  const state = items.map(it => ({ ...it, value: it.text, seen: false, removed: false }));
  const prog = h('span', { class: 'muted small' });
  const applyBtn = h('button', { class: 'btn primary', onclick: () => apply() });
  const learnCb = h('input', { type: 'checkbox', checked: true });
  const upd = () => {
    const ch = state.filter(x => !x.removed && x.value.trim() && x.value !== x.text).length,
      rm = state.filter(x => x.removed).length,
      seen = state.filter(x => x.seen || x.removed).length;
    prog.textContent = `${seen} di ${state.length} ${soliNumeri ? 'controllati' : 'controllate'} · ${plural(ch, 'correzione', 'correzioni')}${rm ? ' · ' + (soliNumeri ? plural(rm, 'eliminato', 'eliminati') : plural(rm, 'eliminata', 'eliminate')) : ''}`;
    applyBtn.textContent =
      ch || rm
        ? 'Applica' +
          (ch ? ' ' + plural(ch, 'correzione', 'correzioni') : '') +
          (ch && rm ? ' e' : '') +
          (rm ? ` ${rm === 1 ? 'l’eliminazione' : rm + ' eliminazioni'}` : '')
        : 'Fatto, nessuna correzione';
  };
  // una parola incerta si può togliere del tutto dal testo estratto (di nuovo: la si rimette)
  const setRemoved = (it, card, on) => {
    it.removed = on;
    card.classList.toggle('removed', on);
    const inp = card.querySelector('.rv-in'),
      b = card.querySelector('.rv-del');
    inp.disabled = on;
    b.replaceChildren(ic(on ? 'undo' : 'trash', 15), on ? 'Rimetti' : 'Elimina');
    b.title = on ? 'Rimetti la parola nel testo' : 'Togli questa parola dal testo estratto (non sarà né cercata né copiata)';
    upd();
  };
  const cards = state.map((it, i) => {
    const holder = h('div', { class: 'rv-img' }, h('span', { class: 'muted small' }, '…'));
    crop(it)
      .then(c => holder.replaceChildren(c))
      .catch(() => holder.replaceChildren(h('span', { class: 'muted small' }, it.lineText)));
    const inp = h('input', {
      class: 'input rv-in',
      value: it.text,
      style: it.text.length > 16 ? 'flex:1 0 100%;padding-inline:6px;letter-spacing:-.07em' : null, // un IBAN si vede intero: il campo prende tutta la riga
      spellcheck: !it.numero,
      lang: 'it',
      'aria-label': `${it.numero ? 'Numero' : 'Parola'} ${i + 1} di ${state.length}, pagina ${it.p}`,
      oninput: () => {
        it.value = inp.value;
        card.classList.toggle('changed', it.value !== it.text);
        upd();
      },
      onfocus: () => {
        it.seen = true;
        card.classList.add('seen');
        upd();
      },
      onkeydown: e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.shiftKey ? cards[i - 1] : cards[i + 1])?.querySelector('input').focus();
          if (!e.shiftKey && i === cards.length - 1) applyBtn.focus();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          inp.value = it.text;
          it.value = it.text;
          card.classList.remove('changed');
          upd();
        }
        // Ctrl/⌘+Canc: elimina la parola e passa alla successiva
        if (e.key === 'Delete' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          setRemoved(it, card, true);
          cards[i + 1]?.querySelector('input').focus();
        }
      },
    });
    const del = h('button', { class: 'btn sm ghost rv-del', type: 'button', onclick: () => setRemoved(it, card, !it.removed) });
    const card = h(
      'div',
      { class: 'rv-card' },
      holder,
      h(
        'div',
        { class: 'rv-row' },
        inp,
        del,
        h('span', { class: 'rv-meta muted small', title: 'Pagina e sicurezza della lettura' }, `p. ${it.p} · ${it.conf}%`),
      ),
      it.proposta
        ? h(
            'button',
            {
              class: 'btn sm rv-forse',
              type: 'button',
              style: it.proposta.length > 16 ? 'white-space:normal;height:auto' : null,
              title: 'Usa questa lettura',
              onclick: () => ((inp.value = it.proposta), inp.dispatchEvent(new Event('input')), inp.focus()),
            },
            `Forse: ${it.proposta}`,
          )
        : null,
      it.numero && (it.conto || !it.proposta) ? h('div', { class: 'muted small rv-conto' }, spiegaDubbio(it)) : null,
    );
    setTimeout(() => setRemoved(it, card, false));
    return card;
  });
  const m = modal(
    [
      h(
        'div',
        { class: 'rv-head' },
        h(
          'div',
          {},
          h('h3', {}, 'Revisione rapida'),
          h(
            'div',
            { class: 'muted small' },
            `Solo ${contaIncerte(state)} da controllare. Correggi dove serve e premi ` +
              (`Invio per passare ${soliNumeri ? 'al successivo' : 'alla successiva'}; Esc rimette la lettura. «Elimina» ` +
                `(o Ctrl+Canc) toglie ${soliNumeri ? 'un numero dal file' : 'una parola dal testo estratto'}.`),
          ),
        ),
        h(
          'div',
          { class: 'rv-tools' },
          prog,
          h(
            'button',
            {
              class: 'btn sm ghost rv-del-all',
              type: 'button',
              hidden: soliNumeri,
              onclick: () => {
                state.forEach((it, i) => {
                  // un numero dubbio può essere giusto: si toglie solo a mano
                  if (!it.numero && !it.removed && it.value === it.text) setRemoved(it, cards[i], true);
                });
              },
            },
            ic('trash', 15),
            state.some(x => x.numero) ? 'Elimina le parole non corrette' : 'Elimina quelle non corrette',
          ),
        ),
      ),
      h('div', { class: 'rv-list' }, cards),
      h(
        'div',
        { class: 'rv-foot' },
        soliNumeri
          ? h('span')
          : h(
              'label',
              { class: 'check' },
              learnCb,
              h(
                'span',
                {},
                'Ricorda le correzioni per le prossime volte',
                h(
                  'div',
                  { class: 'muted small' },
                  `Lo stesso errore di lettura si correggerà da solo${OcrLearn.count() ? ` (${OcrLearn.count()} già ricordate)` : ''}.`,
                ),
              ),
            ),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Chiudi'), applyBtn),
      ),
    ],
    { width: 980 },
  );
  upd();
  setTimeout(() => cards[0]?.querySelector('input').focus(), 60);
  function apply() {
    const fixes = new Map(),
      pairs = [];
    for (const it of state) {
      if (it.removed) {
        for (const k of [it.key, ...(it.altre || [])]) fixes.set(k, '');
        continue;
      } // eliminata: fuori dal testo (non si impara)
      if (it.value.trim() && it.value !== it.text) {
        fixes.set(it.key, it.value.trim());
        for (const k of it.altre || []) fixes.set(k, ''); // un numero spezzato: tutto nel primo pezzo
        pairs.push([it.text, it.value.trim()]);
      }
    }
    m.close();
    if (!fixes.size) return;
    if (learnCb.checked) OcrLearn.learn(pairs);
    onApply(fixes);
  }
}

// le pagine da leggere con l'OCR (quelle con testo si saltano; per il Word le scansioni con testo già riconosciuto si rileggono;
// le scansioni con del testo aggiunto dopo si leggono comunque, tenendo solo quello che il PDF non ha già).
// estesa: per Word ed Excel conta solo una scansione che riempie la pagina. Un documento con il suo testo e un logo o una
// figura con delle scritte si converte dal testo del PDF, che è esatto e immediato; la figura resta una figura
export const pageMixed = async (doc, p, { estesa = false } = {}) => {
  const { PageText } = await carica('PageText'),
    k = await PageText.kind(doc.pdfjs, p);
  return k.kind === 'mixed' && (!estesa || !!k.estesa);
};

export async function ocrTodo(doc, st, pages, hasText, wordMode) {
  const todo = [],
    reread = new Set(),
    { FormDetect } = await carica('FormDetect');
  for (const p of pages) {
    if (st.skipText) {
      if (hasText[p - 1] == null) hasText[p - 1] = await pageHasText(doc.pdfjs, p);
      if (hasText[p - 1] && (await pageMixed(doc, p, { estesa: wordMode }))) {
        todo.push(p);
        continue;
      }
      // per il Word, una scansione con testo già riconosciuto viene riletta: impaginazione, grassetti e firme escono molto meglio
      if (hasText[p - 1] && !(wordMode && (await FormDetect.pageIsImage(await doc.pdfjs.getPage(p))))) continue;
      if (hasText[p - 1]) reread.add(p);
    }
    todo.push(p);
  }
  return { todo, reread };
}

export async function ocrDocument(doc, st, opts) {
  // la sorgente delle pagine: le foto di documenti e le scansioni di libri passano prima dal pre-trattamento (OcrCheck),
  // se il guadagno è chiaro; chi ha già controllato e scelto (startOcr) passa il documento giusto con «checked».
  // Il documento migliorato creato qui si libera alla fine (memoria)
  if (!opts.checked && st.improve !== false && typeof OcrCheck !== 'undefined') {
    const src = await OcrCheck.sourceFor(doc, { progress: opts.progress || (() => {}) });
    if (src !== doc) {
      try {
        return await ocrDocumentOn(src, st, { ...opts, hasText: null });
      } finally {
        try {
          src.pdfjs?.destroy?.();
        } catch {}
      }
    }
  }
  return ocrDocumentOn(doc, st, opts);
}

// dai punti della pagina raddrizzata per la lettura a quelli della pagina com'è nel PDF
const suPagina = (prep, data, k) => {
  const Mi = OCRPrep.inv(prep.M);
  return (x, y) => OCRPrep.apply(Mi, ...(data.warp ? OCRLayout.unwarp(data.warp, x * k, y * k) : [x * k, y * k])).map(v => v / k);
};

async function ocrDocumentOn(
  doc,
  st,
  {
    wordMode = false,
    word = false,
    pages = null,
    hasText = null,
    getWorker,
    parallel = 1,
    progress = () => {},
    cache = null,
    fixes = null,
    soloWord = false,
    soloPagine = false,
  },
) {
  const { DocxOut, PageText, TagPdf } = await carica('DocxOut', 'PageText', 'TagPdf'); // Word, testo già presente, tag di accessibilità
  const learned = OcrLearn.load();
  const N = doc.numPages,
    Q = OCR_QUALITY[st.quality];
  pages = pages || Array.from({ length: N }, (_, i) => i + 1);
  hasText = hasText || new Array(N).fill(null);
  const fixLog = [];
  const { todo, reread } = await ocrTodo(doc, st, pages, hasText, wordMode);
  const wordPages = new Map();
  if (!todo.length) {
    if (!word || soloPagine) return { todo, nothing: true, pagine: wordPages };
    // solo conversione in Word: il PDF ha già il testo
    // più pagine insieme: lettura del PDF (nel motore in background) e impaginazione si sovrappongono
    let done = 0;
    await inParallel(pages, parallelSlots(pages.length), async p => {
      wordPages.set(p, await DocxOut.fromPdfPage(doc.pdfjs, p, { images: st.wordImages }));
      done++;
      progress(done / pages.length, `${done} di ${pages.length} pagine convertite in Word`);
    });
    progress(1, 'creazione del documento Word…');
    const docx = await DocxOut.build(
      pages.map(p => wordPages.get(p)),
      { font: st.wordFont, title: doc.base, overlap: st.overlap },
    );
    return { todo, docx, onlyWord: true, fixLog, words: 0, fixed: 0, text: '', improved: doc.improved || [] };
  }
  // più pagine insieme, ognuna con il suo motore (sui computer con più processori); il PDF resta nell'ordine originale
  const P = Math.max(1, Math.min(todo.length, parallel));
  const workers = [],
    frac = new Array(todo.length).fill(0),
    phase = new Array(todo.length).fill(''),
    texts = new Array(todo.length).fill('');
  let doneN = 0;
  const report = label => progress(frac.reduce((a, b) => a + b, 0) / todo.length, label);
  // soloWord (l'anteprima di «PDF in Word»): niente PDF ricercabile, solo il documento Word
  const pdf = soloWord ? null : await loadLib(doc.bytes);
  const font = await pdf?.embedFont(StandardFonts.Helvetica);
  let words = 0,
    fixed = 0,
    next = 0;
  const illeggibili = [];
  // PDF accessibile (taggato): quando tutte le pagine sono scansioni rilette e il file non aveva una sua struttura,
  // il testo riconosciuto diventa paragrafi taggati e l'immagine della pagina una decorazione
  let tagIt = !soloWord && todo.length === N && (!reread.size || st.clean) && !pdf.catalog.get(PDFLib.PDFName.of('StructTreeRoot'));
  const tagPages = [];
  const slot = async k => {
    for (;;) {
      Busy.check();
      const i = next++;
      if (i >= todo.length) return;
      const p = todo[i];
      const where = () => (P > 1 ? `${doneN} di ${todo.length} pagine pronte` : `${i + 1} di ${todo.length}`);
      let nWords = 0,
        worker = null;
      // pagina già letta in anticipo (o in lettura): si usa quella, senza rileggerla
      let rec = cache ? await cache.take(p, st) : null;
      if (rec) {
        report(`pagina ${p} già letta (${where()})`);
        fixLog.push(...rec.fixLog);
      } else {
        // il motore si avvia mentre la prima pagina viene disegnata
        if (!workers[k]) {
          workers[k] = getWorker(k);
          workers[k].catch(() => {});
        }
        worker = workers[k].then(w => {
          w._box.log = m => {
            if (m.status === 'recognizing text') {
              frac[i] = Math.max(frac[i], phase[i] === 'main' ? 0.15 + 0.8 * (m.progress || 0) : 0.1 * (m.progress || 0));
              report(`pagina ${p} — ${phase[i] === 'main' ? Math.round((m.progress || 0) * 100) + '%' : 'analisi orientamento'}  (${where()})`);
            } else if (OCR_STATUS[m.status]) progress(null, OCR_STATUS[m.status]);
          };
          return w;
        });
        report(`pagina ${p} (${where()}) — preparazione immagine`);
        await tick();
        const log = [];
        const got = await ocrRecognizePage(worker, doc.pdfjs, p, {
          dpi: Q.dpi,
          twoPass: Q.twoPass,
          auto: st.auto,
          fix: st.fix,
          langs: st.langs,
          fixLog: log,
          onPhase: ph => {
            phase[i] = ph;
          },
        });
        rec = { ...got, fixLog: log };
        fixLog.push(...log);
        cache?.put(p, st, rec);
      }
      const { data, straightened } = rec;
      // correzioni della revisione rapida e quelle imparate
      ocrApplyFixes(data, p, { fixes, learned, fixLog });
      // immagini della pagina: quelle appena usate, oppure ricreate identiche (stesso verso e raddrizzamento) se servono
      let { prep, r } = rec;
      if ((word || st.clean) && (!prep.img || !r.canvas || !r.canvas.width)) ({ prep, r } = await ocrRedoImages(doc, p, Q.dpi, st.auto, rec));
      if (straightened) fixed++;
      if (data.illeggibile) illeggibili.push(p);
      if (word) {
        progress(null, `pagina ${p} — impaginazione per Word`);
        // la pagina a colori con la stessa rotazione/raddrizzamento dell'OCR (colori del testo, sfondi, immagini)
        const cc = h('canvas', { width: prep.img.w, height: prep.img.h });
        const cx = cc.getContext('2d', { willReadFrequently: true });
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, cc.width, cc.height);
        cx.setTransform(...prep.M);
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(r.canvas, 0, 0);
        cx.setTransform(1, 0, 0, 1, 0, 0);
        let rgba = cx.getImageData(0, 0, cc.width, cc.height).data;
        // pagina con le righe incurvate raddrizzate per la lettura: la stessa correzione sulla pagina a colori (ritagli e colori al loro posto)
        if (data.warp) {
          const id = new ImageData(OCRLayout.warpRGBA(rgba, cc.width, cc.height, data.warp), cc.width, cc.height);
          cx.putImageData(id, 0, 0);
          rgba = id.data;
        }
        await tick();
        // tabelle con la griglia: ogni cella si rilegge da sola (come per Excel); il Word sceglie cella per cella la lettura migliore
        const coperta = st.wordImages ? DocxOut.copertina(data, rgba, cc.width, cc.height, r.scale) : null;
        let cellText = null;
        try {
          if (!coperta && DocxOut.detectTables(prep.img.g, prep.img.w, prep.img.h, r.scale, 150).length) {
            if (!workers[k]) {
              workers[k] = getWorker(k);
              workers[k].catch(() => {});
            }
            progress(null, `pagina ${p} — lettura delle celle delle tabelle`);
            cellText = await ocrTableCells(await workers[k], prep, r.scale, {
              langs: st.langs,
              fix: st.fix,
              pageWords: data.words || [],
              only: c => DocxOut.cellNeedsReread(c, data.words || []),
            });
          }
        } catch (e) {
          if (e?.cancel) throw e;
          console.warn('rilettura delle celle', e);
        }
        await tick(); // due passi corti invece di uno lungo: si legge in anticipo mentre la persona lavora
        const lay = coperta || DocxOut.fromOcr(data, prep.img, r.scale, rgba, { images: st.wordImages, cellText });
        lay.classify(p - 1);
        if (lay.images.length) await DocxOut.cropImages(lay.images, cc, r.scale);
        cc.width = cc.height = 0;
        wordPages.set(p, {
          w: prep.img.w / r.scale,
          h: prep.img.h / r.scale,
          lines: lay.lines,
          images: lay.images,
          tables: lay.tables,
          su: soloPagine && suPagina(prep, data, r.scale),
        });
      }
      if (soloWord) {
        if (r.canvas) r.canvas.width = r.canvas.height = 0;
        prep.release?.();
        continue;
      }
      texts[i] = (data.text || '').trim();
      // target page: original page, or a cleaned replacement
      let page = pdf.getPage(p - 1),
        toPage,
        disp = null,
        had = [];
      if (st.clean) {
        const pw = prep.img.w / r.scale,
          ph = prep.img.h / r.scale;
        const jpg = await pdf.embedJpg(await canvasToBytes(prep.canvas, 'image/jpeg', 0.82));
        pdf.removePage(p - 1);
        page = pdf.insertPage(p - 1, [pw, ph]);
        page.drawImage(jpg, { x: 0, y: 0, width: pw, height: ph });
        const T = pageTransform(page);
        toPage = (x, y) => T(x / r.scale, y / r.scale);
      } else {
        // dalle coordinate della lettura alla pagina originale (togliendo anche la correzione della curvatura delle righe)
        const T = pageTransform(page),
          Mi = OCRPrep.inv(prep.M),
          Wp = data.warp;
        disp = (x, y) => {
          if (Wp) [x, y] = OCRLayout.unwarp(Wp, x, y);
          const [ox, oy] = OCRPrep.apply(Mi, x, y);
          return [ox / r.scale, oy / r.scale];
        };
        toPage = (x, y) => T(...disp(x, y));
        // il testo che il PDF ha già (es. scritto sopra una scansione) non si ripete nello strato invisibile
        // (se si forza la rilettura delle pagine con testo, invece, l'OCR le riscrive: il loro testo può essere illeggibile)
        if (st.skipText)
          try {
            const pg = await doc.pdfjs.getPage(p);
            had = PageText.boxes(await pg.getTextContent(), pg.getViewport({ scale: 1 }));
          } catch {}
      }
      const key = page.node.newFontDictionary(font.name, font.ref);
      const ops = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
      // le parole si raccolgono per paragrafo (come li ha trovati la lettura): un paragrafo, un elemento P
      const paraOf = new Map();
      (data.paragraphs || []).forEach((pa, k) => (pa.lines || []).forEach(l => paraOf.set(l, k)));
      const groups = [];
      let gKey = null,
        gOps = ops;
      if (had.length) tagIt = false;
      for (const [li, line] of (data.lines || []).entries()) {
        const pk = paraOf.has(line) ? 'p' + paraOf.get(line) : 'l' + li;
        if (pk !== gKey) {
          gKey = pk;
          gOps = [];
          groups.push(gOps);
        }
        const rh = line.rowAttributes?.row_height;
        const size = clamp((rh && rh > 3 ? rh / 0.92 : (line.bbox.y1 - line.bbox.y0) / 1.18) / r.scale, 2, 200);
        const bl = line.baseline;
        // riga verticale (testo ruotato rimasto, es. in una tabella): la parola corre lungo y, nel verso della linea di base
        const vert = bl && Math.abs(bl.y1 - bl.y0) > 2 * Math.abs(bl.x1 - bl.x0),
          up = vert && bl.y1 < bl.y0;
        const baseAt = (x, w) =>
          bl && bl.x1 !== bl.x0 ? bl.y0 + ((x - bl.x0) * (bl.y1 - bl.y0)) / (bl.x1 - bl.x0) : w.bbox.y1 - (w.bbox.y1 - w.bbox.y0) * 0.18;
        const ends = w => {
          if (!vert) return [toPage(w.bbox.x0, baseAt(w.bbox.x0, w)), toPage(w.bbox.x1, baseAt(w.bbox.x1, w))];
          const bx = up ? w.bbox.x1 - (w.bbox.x1 - w.bbox.x0) * 0.18 : w.bbox.x0 + (w.bbox.x1 - w.bbox.x0) * 0.18;
          return up ? [toPage(bx, w.bbox.y1), toPage(bx, w.bbox.y0)] : [toPage(bx, w.bbox.y0), toPage(bx, w.bbox.y1)];
        };
        for (const w of line.words || []) {
          const txt = pdfSafe(font, (w.text || '').trim());
          if (!txt || (w.confidence ?? 100) < 15) continue;
          if (had.length) {
            const [ax, ay] = disp(w.bbox.x0, w.bbox.y0),
              [bx, by] = disp(w.bbox.x1, w.bbox.y1);
            if (PageText.covered(had, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))) continue;
          }
          const [u0, u1] = ends(w);
          const len = Math.hypot(u1.x - u0.x, u1.y - u0.y);
          const natural = font.widthOfTextAtSize(txt, size);
          if (natural <= 0 || len <= 0) continue;
          const ang = (Math.atan2(u1.y - u0.y, u1.x - u0.x) * 180) / Math.PI;
          gOps.push(
            setFontAndSize(key, size),
            setCharacterSqueeze(clamp((100 * len) / natural, 10, 500)),
            rotateAndSkewTextDegreesAndTranslate(ang, 0, 0, u0.x, u0.y),
            showText(font.encodeText(txt + ' ')),
          );
          nWords++;
        }
      }
      // testo dei riquadri ruotati: ruotato, al suo posto (riletto nel verso giusto); se la lettura non è sicura non si scrive
      for (const g of data.regions || []) {
        if (g.type !== 'rotated' || !g.lines || !g.words) continue;
        const rOps = [];
        groups.push(rOps);
        for (const w of g.words) {
          const txt = pdfSafe(font, (w.text || '').trim());
          if (!txt) continue;
          const u0 = toPage(w.p0[0], w.p0[1]),
            u1 = toPage(w.p1[0], w.p1[1]);
          const len = Math.hypot(u1.x - u0.x, u1.y - u0.y),
            size = clamp(w.size / r.scale, 2, 200),
            natural = font.widthOfTextAtSize(txt, size);
          if (natural <= 0 || len <= 0) continue;
          const ang = (Math.atan2(u1.y - u0.y, u1.x - u0.x) * 180) / Math.PI;
          rOps.push(
            setFontAndSize(key, size),
            setCharacterSqueeze(clamp((100 * len) / natural, 10, 500)),
            rotateAndSkewTextDegreesAndTranslate(ang, 0, 0, u0.x, u0.y),
            showText(font.encodeText(txt + ' ')),
          );
          nWords++;
        }
      }
      // con i tag lo strato si scrive alla fine (quando si sa che tutte le pagine si possono taggare)
      if (!reread.has(p) || st.clean) tagPages.push({ p, page, head: ops, groups, tail: [endText(), popGraphicsState()] }); // le pagine che avevano già il testo non ne ricevono un secondo strato
      if (r.canvas) r.canvas.width = r.canvas.height = 0;
      prep.release?.();
      words += nWords;
      if (worker) (await worker)._box.log = null;
      frac[i] = 1;
      doneN++;
      report(`${doneN} di ${todo.length} pagine pronte`);
      await tick();
    }
  };
  await Promise.all(Array.from({ length: P }, (_, k) => slot(k)));
  tagPages.sort((a, b) => a.p - b.p);
  if (tagIt && tagPages.length) {
    try {
      const root = TagPdf.node('Document'),
        tstate = TagPdf.state(),
        C = pdf.context,
        PO = PDFLib.PDFOperator,
        PN = PDFLib.PDFName;
      for (const tp of tagPages) {
        // il contenuto originale (la scansione) è una decorazione: il testo vero è quello riconosciuto
        tp.page.node.wrapContentStreams(C.register(C.contentStream([PO.of('BMC', [PN.of('Artifact')])])), C.register(C.contentStream([PO.of('EMC')])));
        const ops = [...tp.head];
        for (const g of tp.groups) {
          if (!g.length) continue;
          const n = TagPdf.node('P', root);
          ops.push(TagPdf.begin(pdf, tp.page, tstate, n), ...g, TagPdf.end());
        }
        ops.push(...tp.tail);
        tp.page.node.addContentStream(C.register(C.contentStream(ops)));
        tp.done = true;
      }
      const LANG = { ita: 'it-IT', eng: 'en', fra: 'fr', deu: 'de', spa: 'es' };
      TagPdf.finish(pdf, root, tstate, { lang: LANG[[...(st.langs || ['ita'])][0]] || 'it-IT', title: doc.base });
    } catch (e) {
      console.warn('tag OCR', e);
      tagIt = false;
    }
  }
  if (!tagIt) for (const tp of tagPages) if (!tp.done) tp.page.pushOperators(...tp.head, ...tp.groups.flat(), ...tp.tail);
  const fullText = todo.map((p, i) => `\n\n===== Pagina ${p} =====\n\n` + texts[i]).join('');
  if (P > 1) fixLog.sort((a, b) => (a.page || 0) - (b.page || 0));
  // soloPagine (raccogli/scansioni.js): le pagine lette, con righe e tabelle al loro posto, senza scrivere documenti
  if (soloPagine) return { todo, pagine: wordPages };
  let docx = null;
  if (word) {
    const rest = pages.filter(p => !wordPages.has(p));
    await inParallel(rest, parallelSlots(rest.length), async p => {
      progress(null, `pagina ${p} — conversione in Word`);
      wordPages.set(p, await DocxOut.fromPdfPage(doc.pdfjs, p, { images: st.wordImages }));
    });
    progress(1, 'creazione del documento Word…');
    docx = await DocxOut.build(
      pages.map(p => wordPages.get(p)),
      { font: st.wordFont, title: doc.base, overlap: st.overlap },
    );
  }
  if (soloWord) return { todo, docx };
  progress(1, 'salvataggio…');
  const bytes = await saveDoc(pdf);
  return { todo, bytes, docx, text: fullText.trim(), words, fixed, fixLog, improved: doc.improved || [], illeggibili: illeggibili.sort((a, b) => a - b) };
}
