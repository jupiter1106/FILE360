import { inParallel, openPdf, parallelSlots, pdfCifrato, sec, tick, workspace } from './attrezzi-pdf.js';
import { canvasToBytes, carica, checkbox, fmtSize, lazyThumb, loadLib, plural, renderPageCanvas, seg, showResult, stripExt } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, Jobs, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, pdfDocument } from './librerie.js';
import { onLeave } from './navigazione.js';
import { ricorda } from './scelte-ricordate.js';
import STILE_DEL_MODULO from '../stile/moduli/app-comprimi.css';
aggiungiStile(STILE_DEL_MODULO, 'app-comprimi');
/* =====================================================================
   Comprimi: prima di applicare si vede quanto peserà il file con ogni livello e come verrà la pagina.
   Il motore (comprimiPdf, comprimiSotto) è uno solo: lo usano lo strumento e la riga di comando («comprimi per PEC»).
   Le stime vengono da poche pagine campione compresse per davvero con lo stesso motore, nei momenti liberi: sui documenti
   corti il campione è tutto il documento e il peso è quello esatto (a meno di pochi KB).
   In due passate: subito quanto pesa il file con le sole immagini alleggerite (il browser le ridisegna in un attimo), poi
   il confronto con le pagine-foto, che chiede di disegnare le pagine e su immagini grandi costa secondi.
   ===================================================================== */
export const LIVELLI = [
  { id: 'lossless', name: 'Senza perdita', desc: 'Testo e immagini identici; riduzione modesta.' },
  { id: 'balanced', name: 'Consigliata', desc: 'Si legge e si stampa bene (150 dpi).', dpi: 150, q: 0.72, lato: 1750 },
  { id: 'strong', name: 'Forte', desc: 'Leggibile a schermo (110 dpi).', dpi: 110, q: 0.6, lato: 1300 },
  { id: 'extreme', name: 'Massima', desc: 'Il minimo per i portali stretti (72 dpi).', dpi: 72, q: 0.45, lato: 850 },
];
const MB = 1048576;
// di quanto cala, in percentuale intera (mai 100: qualcosa resta sempre)
const calo = (dopo, prima) => Math.min(99, Math.round((1 - dopo / prima) * 100));
// quanto deve pesare al massimo: gli stessi limiti di «Prepara il file» (molte PEC accettano 30 MB in tutto: meglio stare sotto i 15)
export const LIMITI = { pec: 15 * MB, email: 10 * MB, portale: 5 * MB };
const senzaPerdita = lv => lv.id === 'lossless';

/* ---------- il motore ---------- */
// sceglie fra le due strade: le sole immagini alleggerite (testo e grafica restano veri) oppure le pagine come foto.
// Si tiene il testo se pesa al massimo poco più delle pagine-foto
const tieneTesto = (conTesto, foto, prima) => conTesto <= foto * 1.15 && conTesto < prima;

// un PDF aperto (openPdf) a un livello → { bytes, testo: il testo è rimasto testo }
export async function comprimiPdf(d, lv, { gray = false, avanza = () => {} } = {}) {
  if (senzaPerdita(lv)) {
    const src = await loadLib(d.bytes);
    const out = await PDFDocument.create();
    (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
    const t = src.getTitle();
    if (t) out.setTitle(t);
    return { bytes: await out.save({ useObjectStreams: true }), testo: true };
  }
  // documento senza immagini (testo e grafica): trasformare le pagine in foto non lo alleggerisce mai e su documenti lunghi
  // costava minuti; si fa solo la compressione senza perdita (testo e grafica restano veri)
  if (!gray) {
    const { pageHasImage } = await carica('pageHasImage');
    let img = false;
    for (let p = 1; p <= d.numPages && !img; p++) {
      img = await pageHasImage(d.pdfjs, p).catch(() => true);
      if (p % 50 === 0) avanza(null, `${d.name} — analisi delle pagine (${p} di ${d.numPages})`);
    }
    if (!img) {
      // lo stesso documento, solo salvato in forma compatta: restano tutto (segnalibri, campi, allegati, tag per l'accessibilità)
      const src = await loadLib(d.bytes);
      return { bytes: await src.save({ useObjectStreams: true, updateFieldAppearances: false }), testo: true };
    }
  }
  const out = await PDFDocument.create();
  // più pagine insieme (disegno e compressione JPEG si sovrappongono); il PDF le riceve nell'ordine originale
  let done = 0;
  const pages = await inParallel(
    Array.from({ length: d.numPages }, (_, i) => i + 1),
    parallelSlots(),
    async p => {
      const r = await paginaFoto(d, p, lv, gray);
      done++;
      avanza(done / d.numPages, `${d.name} — ${done} di ${plural(d.numPages, 'pagina', 'pagine')}`);
      return r;
    },
  );
  for (const pg of pages) {
    const img = await out.embedJpg(pg.jpg);
    out.addPage([pg.w, pg.h]).drawImage(img, { x: 0, y: 0, width: pg.w, height: pg.h });
  }
  const foto = await out.save({ useObjectStreams: true });
  if (!gray) {
    try {
      const { Pipeline } = await carica('Pipeline');
      const conTesto = (await Pipeline.shrinkImages(d.bytes, { maxSide: lv.lato, q: lv.q })).bytes;
      if (tieneTesto(conTesto.length, foto.length, d.size)) return { bytes: conTesto, testo: true };
    } catch (e) {
      console.warn('alleggerimento delle immagini', e);
    }
  }
  return { bytes: foto, testo: false };
}
async function paginaFoto(d, p, lv, gray) {
  const r = await renderPageCanvas(d.pdfjs, p, lv.dpi, { gray });
  const jpg = await canvasToBytes(r.canvas, 'image/jpeg', lv.q);
  const res = { jpg, w: r.w, h: r.h };
  r.canvas.width = r.canvas.height = 0;
  return res;
}

// più documenti a un livello; con un limite (sul totale: sono gli allegati dello stesso messaggio) si passa da solo al
// livello dopo finché ci stanno. → { esiti: [{ d, bytes, testo, invariato }], lv, prima, dopo, oltre }
export async function comprimiSotto(docs, limite, { da = 0, gray = false, avanza = () => {} } = {}) {
  const prima = docs.reduce((s, d) => s + d.size, 0);
  let meglio = null;
  for (const lv of LIVELLI.slice(da)) {
    const esiti = [];
    for (const [i, d] of docs.entries()) {
      Busy.check();
      avanza(i / docs.length, d.name);
      const r = await comprimiPdf(d, lv, { gray, avanza: (f, m) => avanza(f == null ? null : (i + f) / docs.length, m) });
      esiti.push(r.bytes.length >= d.size ? { d, bytes: d.bytes, testo: true, invariato: true } : { d, ...r });
    }
    const dopo = esiti.reduce((s, r) => s + r.bytes.length, 0);
    if (!meglio || dopo < meglio.dopo) meglio = { esiti, lv, prima, dopo, oltre: !!limite && dopo > limite };
    if (!limite || dopo <= limite) break;
  }
  return meglio;
}

/* ---------- le stime ---------- */
const campioni = () => (IS_TOUCH ? 2 : 4);
// le immagini che il motore alleggerisce (shrinkImages): quanti byte occupano nel file
function pesoImmagini(pdf) {
  const { PDFName, PDFRawStream } = PDFLib;
  let n = 0;
  for (const [, o] of pdf.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream) || o.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    const num = k => o.dict.lookup(PDFName.of(k))?.asNumber?.() || 0;
    if (num('Width') * num('Height') >= 160000) n += o.contents.length;
  }
  return n;
}
// il PDF aperto per disegnarlo: con il documento già aperto arriva dopo che lo strumento è a schermo
const vista = async d => (d.pdfjs ||= await d.apre);
// il documento pesato una volta sola: pagine campione (sempre la prima, le altre distribuite), senza perdita, immagini
async function prepara(d) {
  const { pageHasImage } = await carica('pageHasImage'),
    N = d.numPages,
    K = Math.min(N, campioni()),
    idx = [...new Set(Array.from({ length: K }, (_, i) => Math.round((i * (N - 1)) / Math.max(1, K - 1))))];
  // file molto grandi: rileggerli tutti solo per stimare bloccherebbe la pagina; si va per proporzione dal campione
  const pdf = await loadLib(d.bytes);
  const c = {
    N,
    idx,
    tutto: idx.length === N,
    d,
    senza: d.size < 60 * MB ? (await pdf.save({ useObjectStreams: true, updateFieldAppearances: false })).length : d.size,
  };
  c.imm = pesoImmagini(pdf);
  // il lato più lungo delle pagine campione a 150 dpi: si legge da qui, senza aspettare che il PDF sia aperto per disegnarlo
  c.lato = 1750;
  for (const i of idx) {
    const { width, height } = pdf.getPage(i).getCropBox();
    c.lato = Math.max(c.lato, Math.ceil((Math.max(width, height) * 150) / 72));
  }
  c.bytes = d.bytes;
  c.immCamp = c.imm;
  c.senzaCamp = c.senza;
  if (!c.tutto) {
    const out = await PDFDocument.create();
    (await out.copyPages(pdf, idx)).forEach(p => out.addPage(p));
    c.bytes = await out.save({ useObjectStreams: true });
    c.senzaCamp = c.bytes.length;
    c.immCamp = pesoImmagini(out);
  }
  c.foto = c.imm > 0;
  if (!c.foto) {
    const v = await vista(d);
    for (const i of idx) c.foto ||= await pageHasImage(v, i + 1).catch(() => true);
  }
  return c;
}
/* le pagine campione con le immagini già portate a 150 dpi, quasi senza perdita: pdf.js decodifica le immagini da sé e una
   foto da 12 megapixel gli costava un secondo a pagina, qui la riduce il browser. null: non conviene, si usa l'originale */
async function leggero(c) {
  if (c.immCamp < 1.5 * MB) return null;
  try {
    const { Pipeline } = await carica('Pipeline');
    const r = await Pipeline.shrinkImages(c.bytes, { maxSide: c.lato, q: 0.93 });
    return r.changed ? await pdfDocument({ data: r.bytes, isEvalSupported: false }).promise : null;
  } catch (e) {
    console.warn('campione alleggerito', e);
    return null;
  }
}
// la pagina campione si disegna una volta sola (a 150 dpi); gli altri livelli la rimpiccioliscono
async function campione(c, i, lv, gray) {
  const k = i + '|' + gray;
  c.tele ||= new Map();
  if (!c.tele.has(k)) {
    const l = await (c.leggero ||= leggero(c));
    c.tele.set(k, (await renderPageCanvas(l || (await vista(c.d)), (l ? c.idx.indexOf(i) : i) + 1, 150, { gray })).canvas);
  }
  const t = c.tele.get(k);
  if (lv.dpi === 150) return canvasToBytes(t, 'image/jpeg', lv.q);
  const p = h('canvas', { width: Math.round((t.width * lv.dpi) / 150), height: Math.round((t.height * lv.dpi) / 150) }),
    x = p.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(t, 0, 0, p.width, p.height);
  const jpg = await canvasToBytes(p, 'image/jpeg', lv.q);
  p.width = p.height = 0;
  return jpg;
}
const libera = c => {
  c.tele?.forEach(t => (t.width = t.height = 0));
  c.tele = null;
  c.leggero?.then(l => l?.destroy());
  c.leggero = null;
};
// il campione con le sole immagini alleggerite (il testo resta testo): { peso, bytes, cambiate }
async function conTesto(c, lv) {
  c.testo ||= new Map();
  if (!c.testo.has(lv.id)) {
    const { Pipeline } = await carica('Pipeline');
    // da quelle già ridotte al livello «Consigliata», se ci sono: rileggere ogni volta gli originali costava secondi
    const { bytes, changed } = await Pipeline.shrinkImages(c.ridotte || c.bytes, { maxSide: lv.lato, q: lv.q });
    if (lv.dpi === 150) c.ridotte = bytes;
    const peso = c.tutto ? bytes.length : c.senza - (c.immCamp ? (c.imm * (c.senzaCamp - bytes.length)) / c.immCamp : 0);
    c.testo.set(lv.id, { peso, bytes, cambiate: changed });
  }
  return c.testo.get(lv.id);
}
/* la prima passata: vale solo se le immagini si alleggeriscono davvero (altrimenti decidono le pagine-foto) */
async function stimaSubito(c, lv) {
  if (!c.imm) return null;
  const { peso, bytes, cambiate } = await conTesto(c, lv);
  return cambiate && peso < c.d.size * 0.9 ? { peso, modo: 'testo', bytes } : null;
}
/* quanto peserà e come verrà la prima pagina: { peso, modo: 'uguale' | 'testo' | 'foto', bytes | jpg } */
async function stima(c, lv, gray, vivo) {
  const uguale = { peso: Math.min(c.senza, c.d.size), modo: 'uguale' };
  if (senzaPerdita(lv) || (!gray && !c.foto)) return uguale;
  let somma = 0,
    jpg = null;
  for (const i of c.idx) {
    const r = await campione(c, i, lv, gray);
    if (!vivo()) return null;
    jpg ||= r;
    somma += r.length + 420; // la pagina e l'immagine nella struttura del PDF
    await tick();
  }
  const foto = (somma / c.idx.length) * c.N + 900;
  const t = gray ? { peso: Infinity } : await conTesto(c, lv);
  if (!vivo()) return null;
  const r = tieneTesto(t.peso, foto, c.d.size) ? { peso: t.peso, modo: 'testo', bytes: t.bytes } : { peso: foto, modo: 'foto', jpg };
  return r.peso >= c.d.size ? { peso: c.d.size, modo: 'uguale', invariato: true } : r;
}

/* ---------- lo strumento ---------- */
export async function startCompress(stage, files) {
  const { beforeAfter, scrollToInk } = await carica('beforeAfter', 'scrollToInk'); // anteprima della qualità
  const docs = [];
  /* il documento aperto è già stato letto (le sue pagine sono contate): lo strumento è a schermo subito, i primi pesi si
     fanno dai byte del file e il PDF si riapre dietro. Prima si aspettava: mezzo secondo e più sui file grandi */
  const pagine = files._fromSession && files.length === 1 ? Flow.current()?.pages : 0;
  if (pagine) {
    const [f] = files,
      bytes = new Uint8Array(await f.arrayBuffer());
    if (!pdfCifrato(bytes)) {
      const apre = openPdf(f).then(d => d.pdfjs);
      apre.catch(() => {}); // chi la aspetta riceve l'errore
      docs.push({ name: f.name, base: stripExt(f.name), size: bytes.length, bytes, numPages: pagine, apre });
    }
  }
  if (!docs.length)
    await withBusy(
      'Apertura dei file…',
      async () => {
        for (const [i, f] of files.entries()) {
          Busy.set(i / files.length, f.name);
          try {
            docs.push(await openPdf(f));
          } catch (e) {
            Errors.show(e, { file: f, skipped: files.length > 1 });
          }
        }
      },
      { apre: true },
    );
  if (!docs.length) throw new Error('Nessun PDF valido');
  const cambio = Flow.daCambiare('comprimi');
  const st = { level: LIVELLI[1].id, gray: false, limite: 0 };
  // con un peso da rispettare il livello lo trova lo strumento, documento per documento: non è una scelta da ricordare
  ricorda('comprimi', st, ['level', 'gray', 'limite'], { salta: k => k === 'level' && st.limite > 0, fermo: !!cambio });
  if (cambio) Object.assign(st, { level: LIVELLI[cambio.da ?? 1].id, gray: !!cambio.gray, limite: cambio.limite || 0 });
  const total = docs.reduce((s, d) => s + d.size, 0);
  const livello = () => LIVELLI.find(l => l.id === st.level);
  const list = h(
    'div',
    { class: 'filelist' + (docs.length === 1 ? ' sl-ripete' : '') },
    docs.map(d =>
      h(
        'div',
        { class: 'filerow' },
        h('div', { class: 'fr-thumb' }, d.pdfjs ? lazyThumb(d.pdfjs, 1, h('canvas'), 40, 52) : null),
        h(
          'div',
          { class: 'fr-info' },
          h('div', { class: 'fr-name' }, d.name),
          h('div', { class: 'muted small' }, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`),
        ),
      ),
    ),
  );

  /* le stime: prima il livello scelto (serve all'anteprima), poi gli altri, una alla volta e fuori dai lavori in corso */
  let vivo = true,
    giro = 0;
  const preparati = new Map(),
    esiti = new Map(); // «livello|grigio» → { peso, prima: esito del primo documento }
  const chiave = lv => lv.id + '|' + (senzaPerdita(lv) ? false : st.gray);
  const esito = lv => esiti.get(chiave(lv));
  // solo le stime definitive (senza «bozza») scelgono il livello da sole
  const certo = lv => (esito(lv)?.bozza ? null : esito(lv));
  async function stimaTutto() {
    const g = ++giro,
      gray = st.gray,
      buono = () => vivo && g === giro;
    // tutti i documenti a un livello: la somma dei pesi, o null se per uno non si sa (o non serve più)
    const somma = async (lv, f) => {
      let peso = 0,
        prima = null;
      for (const d of docs) {
        while (buono() && Jobs.running) await new Promise(r => setTimeout(r, 500));
        if (!buono()) return null;
        if (!preparati.has(d)) preparati.set(d, prepara(d));
        const c = await preparati.get(d);
        await new Promise(r => (window.requestIdleCallback || (f => setTimeout(f, 1)))(() => r(), { timeout: 200 }));
        const r = buono() ? await f(c, lv) : null;
        if (!r || !buono()) return null;
        peso += r.peso;
        prima ||= r;
      }
      return { peso, prima };
    };
    const segna = (lv, r) => {
      const v = esito(lv);
      esiti.set(chiave(lv), r);
      if (st.limite) scegliDaSolo();
      drawLevels();
      // l'anteprima della prima passata va già bene, se è la stessa: non si ridisegna
      if (lv.id === st.level && (!v || v.prima.bytes !== r.prima.bytes || v.prima.modo !== r.prima.modo)) drawQ();
    };
    try {
      // «Senza perdita» si sa subito; poi quello scelto, che serve all'anteprima
      const ordine = [LIVELLI[0], livello(), ...LIVELLI.slice(1).filter(l => l.id !== st.level)];
      for (const lv of ordine) {
        if (esito(lv) || (gray && !senzaPerdita(lv))) continue;
        const r = await somma(lv, senzaPerdita(lv) ? (c, l) => stima(c, l, gray, buono) : stimaSubito);
        if (!buono()) return;
        if (r) segna(lv, { ...r, bozza: !senzaPerdita(lv) });
      }
      for (const lv of ordine) {
        if (certo(lv)) continue;
        const r = await somma(lv, (c, l) => stima(c, l, gray, buono));
        if (!r) return;
        segna(lv, r);
      }
      for (const p of preparati.values()) libera(await p);
    } catch (e) {
      if (!buono()) return;
      console.warn('stima del peso', e);
      stimaKo = true;
      drawLevels();
      drawQ();
    }
  }
  let stimaKo = false;

  const levelsEl = h('div', { class: 'levels' });
  const warn = h(
    'div',
    { class: 'hint warn' },
    'Con questo livello le pagine diventano immagini: il testo non sarà più selezionabile. Se ti serve, passa poi il file all’OCR.',
  );
  function pesoDi(l) {
    const r = esito(l);
    if (!r)
      return stimaKo
        ? null
        : h(
            'div',
            { class: 'lv-peso', 'aria-label': 'Peso in calcolo' },
            h('span', { class: 'sk', style: { display: 'block', width: '52px', height: '14px', margin: '3px 0' } }),
          );
    const meno = calo(r.peso, total);
    return h(
      'div',
      { class: 'lv-peso', dataset: r.bozza ? { bozza: '' } : {} },
      h('b', {}, '≈ ' + fmtSize(r.peso)),
      h('span', {}, meno > 0 ? `−${meno}%` : 'come ora'),
    );
  }
  const drawLevels = () => {
    levelsEl.replaceChildren(
      ...LIVELLI.map(l =>
        h(
          'button',
          {
            type: 'button',
            class: 'level' + (l.id === st.level ? ' on' : ''),
            'aria-pressed': String(l.id === st.level),
            // con un limite: i livelli che ci stanno hanno il risparmio in verde
            dataset: { level: l.id, ...(st.limite && certo(l)?.peso <= st.limite ? { sta: '' } : {}) },
            onclick: () => scegli(l.id),
          },
          h('span', { class: 'dot' }),
          h('div', {}, h('b', {}, l.name), h('span', {}, l.desc)),
          pesoDi(l),
        ),
      ),
    );
    const r = esito(livello());
    warn.hidden = r ? r.prima.modo !== 'foto' : st.level === 'lossless';
    grayEl.hidden = st.level === 'lossless';
    drawLimite();
  };
  function scegli(id) {
    st.level = id;
    drawLevels();
    drawQ();
    if (!certo(livello())) stimaTutto();
  }
  const grayEl = checkbox(
    'Converti in scala di grigi',
    st.gray,
    v => {
      st.gray = v;
      drawLevels();
      drawQ();
      stimaTutto();
    },
    'Riduce ulteriormente il peso dei documenti scansionati.',
  );

  /* deve stare sotto un peso: si sceglie da solo il livello migliore che ci sta */
  const limiteInfo = h('div', { class: 'muted small', role: 'status', style: { marginTop: '8px' } });
  const limiteOra = !st.limite ? 'no' : (Object.keys(LIMITI).find(k => LIMITI[k] === st.limite) ?? 'altro');
  const altroIn = h('input', {
    class: 'input',
    type: 'number',
    min: 0.1,
    step: 0.5,
    value: limiteOra === 'altro' ? Math.round((st.limite / MB) * 10) / 10 : 2,
    'aria-label': 'Peso massimo in MB',
    oninput: () => limita(Math.max(0, +altroIn.value || 0) * MB),
  });
  const altroBox = h('label', { class: 'field', hidden: limiteOra !== 'altro', style: { marginTop: '8px' } }, 'Al massimo (MB)', altroIn);
  const limiteSeg = seg(
    [
      ['no', 'Libero'],
      ['pec', 'PEC'],
      ['email', 'Email'],
      ['portale', 'Portale'],
      ['altro', 'Altro'],
    ],
    limiteOra,
    v => {
      altroBox.hidden = v !== 'altro';
      limita(v === 'no' ? 0 : v === 'altro' ? (+altroIn.value || 2) * MB : LIMITI[v]);
    },
  );
  function limita(n) {
    st.limite = n;
    if (n) scegliDaSolo();
    drawLevels();
    drawQ();
  }
  function scegliDaSolo() {
    // il primo che ci sta, dal migliore; finché manca la stima di uno migliore si aspetta
    for (const l of LIVELLI) {
      const r = certo(l);
      if (!r) return;
      if (r.peso <= st.limite || l === LIVELLI.at(-1)) {
        st.level = l.id;
        return;
      }
    }
  }
  function drawLimite() {
    if (!st.limite) return void (limiteInfo.textContent = 'Scegli dove va il file: trovo io il livello migliore che ci sta.');
    const L = fmtSize(st.limite),
      pronti = LIVELLI.filter(certo),
      sta = pronti.find(l => esito(l).peso <= st.limite);
    limiteInfo.textContent =
      total <= st.limite
        ? `Pesa già meno di ${L}: puoi inviarlo così, o alleggerirlo lo stesso.`
        : sta && st.level === sta.id
          ? `Sotto ${L} con «${sta.name}»: è il livello migliore che ci sta.`
          : pronti.length < LIVELLI.length && !stimaKo
            ? `Cerco il livello migliore sotto ${L}…`
            : sta
              ? `Per stare sotto ${L} basta «${sta.name}».`
              : `Anche con «Massima» resta sopra ${L}: dividi il documento o togli qualche pagina.`;
  }

  /* anteprima della qualità: la prima pagina com'è e come sarà davvero (dal campione compresso), con il cursore */
  const qBox = h('div', { class: 'qp-box' }),
    qEst = h('div', { class: 'qp-est' }),
    qZoom = { v: 'detail' };
  // le etichette del confronto stanno sotto l'immagine: sopra la pagina coprivano il titolo del documento
  const qCapR = h('span', {}),
    qCap = h('div', { class: 'qp-cap', 'aria-hidden': 'true' }, h('span', {}, ic('left', 13), 'Ora'), qCapR);
  const qCard = h(
    'div',
    { class: 'qp' },
    h(
      'div',
      { class: 'qp-head' },
      h('b', {}, 'Anteprima della qualità'),
      h('span', { class: 'muted small' }, `${docs[0].name}, pagina 1`),
      h('div', { style: { flex: 1 } }),
      seg(
        [
          ['fit', 'Pagina'],
          ['detail', 'Dettaglio'],
        ],
        qZoom.v,
        v => {
          qZoom.v = v;
          qBox.classList.toggle('zoom', v === 'detail');
          requestAnimationFrame(() => {
            if (v === 'detail' && qBefore) scrollToInk(qBox, qBefore, 1500);
            qCentre?.();
          });
        },
      ),
    ),
    qBox,
    qCap,
    qEst,
  );
  qBox.classList.add('zoom');
  let qGen = 0,
    qBefore = null,
    qCentre = null;
  const W = 1500;
  // le due metà del confronto sono due disegni distinti: lo stesso canvas starebbe solo in una e l'altra resterebbe bianca
  const copia = da => {
    const c = h('canvas', { width: da.width, height: da.height });
    c.getContext('2d').drawImage(da, 0, 0);
    return c;
  };
  // la prima pagina dopo la compressione, larga come «prima»
  async function paginaDopo(r) {
    if (r.modo === 'uguale') return copia(qBefore);
    if (r.modo === 'testo') {
      const d = await pdfDocument({ data: r.bytes.slice(), isEvalSupported: false }).promise;
      try {
        const v = (await d.getPage(1)).getViewport({ scale: 1 });
        return (await renderPageCanvas(d, 1, (W / v.width) * 72)).canvas;
      } finally {
        d.destroy();
      }
    }
    const im = await createImageBitmap(new Blob([r.jpg], { type: 'image/jpeg' })),
      c = h('canvas', { width: qBefore.width, height: qBefore.height }),
      cx = c.getContext('2d');
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(im, 0, 0, c.width, c.height);
    im.close();
    return c;
  }
  async function drawQ() {
    const g = ++qGen,
      lv = livello(),
      r = esito(lv);
    if (!r) {
      qEst.textContent = stimaKo ? 'Il peso si saprà dopo aver compresso il file.' : 'Calcolo quanto peserà…';
      if (!stimaKo) return;
    }
    try {
      if (!qBefore) {
        const v = (await (await vista(docs[0])).getPage(1)).getViewport({ scale: 1 }),
          c = (await renderPageCanvas(docs[0].pdfjs, 1, (W / v.width) * 72)).canvas;
        qBefore ||= c;
      }
      const after = r ? await paginaDopo(r.prima) : copia(qBefore);
      if (g !== qGen || !vivo) return;
      const ba = beforeAfter({ before: qBefore, after, labels: ['Ora', lv.name] });
      qCapR.replaceChildren(lv.name, ic('right', 13));
      const keep = [qBox.scrollLeft, qBox.scrollTop],
        first = !qBox.firstChild?.classList?.contains('qp-inner');
      qBox.replaceChildren(h('div', { class: 'qp-inner', style: { aspectRatio: `${qBefore.width} / ${qBefore.height}` } }, ba.el));
      const centre = ba.follow(qBox);
      qCentre = centre;
      requestAnimationFrame(() => {
        if (first) {
          if (qBox.classList.contains('zoom')) scrollToInk(qBox, qBefore, 1500);
        } else qBox.scrollTo(keep[0], keep[1]);
        centre();
      });
      if (!r) return;
      const meno = calo(r.peso, total);
      qEst.textContent =
        meno < 1
          ? 'Con questo livello il file non si alleggerisce: resterebbe com’è.'
          : `Da ${fmtSize(total)} a circa ${fmtSize(r.peso)} (−${meno}%)` +
            { uguale: ': qualità identica.', testo: ': il testo resta testo, si alleggeriscono solo le immagini.', foto: ': le pagine diventano immagini.' }[
              r.prima.modo
            ];
    } catch (e) {
      console.warn('anteprima qualità', e);
    }
  }
  const ws = workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        // nello spazio di lavoro il file è già nella barra in alto: con un solo file titolo e scheda non si ripetono
        { class: 'toolbar' + (docs.length === 1 ? ' sl-ripete' : ''), style: { maxWidth: '820px', margin: '0 auto 16px' } },
        h('div', { class: 'tb-title' }, `${plural(docs.length, 'file', 'file')} · ${fmtSize(total)} in totale`),
      ),
      list,
      qCard,
    ),
    [sec('Deve stare sotto un peso?', limiteSeg, altroBox, limiteInfo), sec('Livello di compressione', levelsEl), grayEl, warn],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('compress', 18), 'Comprimi PDF')],
  );
  ws.classList.add('cp-ws'); // telefono: prima i livelli, poi il confronto
  drawLevels();
  drawQ();
  // dopo il primo disegno: lo strumento è a schermo subito, i pesi arrivano
  requestAnimationFrame(() => setTimeout(stimaTutto, 60));
  onLeave(() => {
    vivo = false;
    preparati.forEach(p => p.then(libera, () => {}));
    qGen++;
    if (qBefore) qBefore.width = qBefore.height = 0;
  });

  async function run() {
    await withBusy(
      'Compressione in corso…',
      async () => {
        for (const d of docs) await vista(d);
        // con un limite, se il peso vero supera la stima si passa da solo al livello dopo
        const r = await comprimiSotto(docs, st.limite, { da: LIVELLI.indexOf(livello()), gray: st.gray, avanza: (f, m) => Busy.set(f, m) });
        const outs = risultati(r);
        outs[0].passo = { fai: 'comprimi', da: LIVELLI.indexOf(livello()), gray: st.gray, limite: st.limite };
        showResult(outs, { zipName: 'pdf-compressi.zip', note: notaPeso(r, st.limite) });
      },
      { cancellable: true },
    );
  }
}

/* ---------- il risultato a parole ---------- */
export const risultati = r =>
  r.esiti.map(({ d, bytes, testo, invariato }) => ({
    name: `${d.base}-compresso.pdf`,
    bytes,
    info: invariato
      ? 'già ottimizzato, lasciato invariato'
      : `${fmtSize(d.size)} → ${fmtSize(bytes.length)} (−${calo(bytes.length, d.size)}%)${testo && !senzaPerdita(r.lv) ? ' · testo conservato' : ''}`,
    from: invariato ? null : d.bytes,
  }));
export const notaPeso = (r, limite = 0) => {
  const pct = calo(r.dopo, r.prima);
  return (
    (pct > 0 ? `Peso ridotto del ${pct}%: da ${fmtSize(r.prima)} a ${fmtSize(r.dopo)}.` : 'Il file era già ben ottimizzato: prova un livello più forte.') +
    (r.oltre ? ` Resta sopra ${fmtSize(limite)}: dividi il documento o togli qualche pagina.` : '')
  );
};
export const Compressione = { LIVELLI, LIMITI, comprimiPdf, comprimiSotto, risultati, notaPeso };
