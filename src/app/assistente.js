import { openPdf, parallelSlots, tick } from './attrezzi-pdf.js';
import { canvasToBytes, carica, fmtSize, modal, plural, showResult, stripExt, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { aggiungiStile, h, ic, pigro } from './fondamenta.js';
import { Impose } from './impagina.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, degrees, pdfDocument } from './librerie.js';
import { nav } from './navigazione.js';
import { PageOrient, makeOcrWorker } from './ocr-motore.js';
import { ocrDocument } from './ocr-revisione.js';
import { PdfCrypt } from './pdfcrypt.js';
import { Ricette } from './ricette-cloud-attivita.js';
import { RicetteCorpo } from './ricette.js';
import { AutoName } from './risultato.js';
import { DocInsight } from './tipo-documento.js';
import STILE_DEL_MODULO from '../stile/moduli/app-assistente.css';
aggiungiStile(STILE_DEL_MODULO, 'app-assistente');
/* Prepara il file: l'assistente che sceglie i passaggi, e le ricette */
/* =====================================================================
   «Prepara il file»: dici a cosa ti serve il file (PEC, portale con limite di peso, stampa, archivio,
   invio riservato, scansione da rendere leggibile) e file360 guarda il documento e costruisce il piano:
   solo i passaggi che servono davvero a quel file, ognuno con il suo perché, poi li esegue da sola.
   Le combinazioni usate spesso diventano «ricette» (anche proposte da sole, guardando come lavori),
   da rilanciare su uno o tanti file.
   ===================================================================== */
export const Pipeline = pigro(() => {
  const { PDFName, PDFRawStream, PDFNumber, PDFDict, PDFRef, PDFArray, decodePDFRawStream } = PDFLib;
  /* —— immagini più leggere, testo intatto (a differenza della compressione che trasforma le pagine in foto) —— */
  async function shrinkImages(bytes, { maxSide = 1700, q = 0.75 } = {}, onProgress = () => {}) {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const ctx = pdf.context;
    const list = ctx.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype'))?.toString() === '/Image');
    let k = 0,
      changed = 0;
    // un'immagine sola: si ridisegna più piccola e prende il posto dell'originale (se conviene)
    const una = async ([ref, s]) => {
      const d = s.dict,
        num = n => {
          const v = d.lookup(PDFName.of(n));
          return v?.asNumber ? v.asNumber() : 0;
        };
      const w = num('Width'),
        hh = num('Height');
      if (w * hh < 160000 || d.has(PDFName.of('ImageMask')) || d.has(PDFName.of('Decode')) || d.has(PDFName.of('Mask'))) return;
      const f = d.lookup(PDFName.of('Filter')),
        filters = f instanceof PDFArray ? f.asArray().map(x => x.toString()) : f ? [f.toString()] : [];
      const csO = d.lookup(PDFName.of('ColorSpace')),
        cs = csO?.toString() || '';
      let bmp = null;
      try {
        if (filters[filters.length - 1] === '/DCTDecode' && filters.slice(0, -1).every(x => /ASCII85|ASCIIHex|Flate/.test(x))) {
          if (/CMYK/.test(cs) || (csO instanceof PDFArray && /ICCBased/.test(cs) && ctx.lookup(csO.get(1))?.dict?.lookup(PDFName.of('N'))?.asNumber?.() === 4))
            return;
          // JPEG avvolto in altri filtri (es. ASCII85): si tolgono solo quelli
          let jpgIn = s.contents;
          if (filters.length > 1) {
            const od = d.clone(ctx);
            od.set(PDFName.of('Filter'), ctx.obj(filters.slice(0, -1).map(x => PDFName.of(x.slice(1)))));
            od.delete(PDFName.of('DecodeParms'));
            jpgIn = decodePDFRawStream(PDFRawStream.of(od, s.contents)).decode();
          }
          bmp = await createImageBitmap(new Blob([jpgIn], { type: 'image/jpeg' }));
        } else if (filters.length === 1 && filters[0] === '/FlateDecode' && !d.has(PDFName.of('DecodeParms')) && num('BitsPerComponent') === 8) {
          const n = /DeviceRGB/.test(cs)
            ? 3
            : /DeviceGray/.test(cs)
              ? 1
              : csO instanceof PDFArray && /ICCBased/.test(cs)
                ? ctx.lookup(csO.get(1))?.dict?.lookup(PDFName.of('N'))?.asNumber?.() || 0
                : 0;
          if (n !== 1 && n !== 3) return;
          const raw = decodePDFRawStream(s).decode();
          if (raw.length < w * hh * n) return;
          const rgba = new Uint8ClampedArray(w * hh * 4);
          for (let i = 0; i < w * hh; i++) {
            if (n === 3) {
              rgba[i * 4] = raw[i * 3];
              rgba[i * 4 + 1] = raw[i * 3 + 1];
              rgba[i * 4 + 2] = raw[i * 3 + 2];
            } else rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = raw[i];
            rgba[i * 4 + 3] = 255;
          }
          bmp = await createImageBitmap(new ImageData(rgba, w, hh));
        } else return;
        const sc = Math.min(1, maxSide / Math.max(w, hh)),
          nw = Math.max(1, Math.round(w * sc)),
          nh = Math.max(1, Math.round(hh * sc));
        const c = h('canvas', { width: nw, height: nh }),
          cx = c.getContext('2d');
        cx.imageSmoothingQuality = 'high';
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, nw, nh);
        cx.drawImage(bmp, 0, 0, nw, nh);
        bmp.close();
        const jpg = await canvasToBytes(c, 'image/jpeg', q);
        c.width = c.height = 0;
        if (jpg.length > s.contents.length * 0.85) return;
        const nd = d.clone(ctx);
        nd.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
        nd.delete(PDFName.of('DecodeParms'));
        nd.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
        nd.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
        nd.set(PDFName.of('Width'), PDFNumber.of(nw));
        nd.set(PDFName.of('Height'), PDFNumber.of(nh));
        nd.set(PDFName.of('Length'), PDFNumber.of(jpg.length));
        ctx.assign(ref, PDFRawStream.of(nd, jpg));
        changed++;
      } catch (e) {
        console.warn('immagine non alleggerita', e);
        bmp?.close?.();
      }
    };
    // più immagini insieme: aprire e scrivere i JPEG è lavoro del browser, fuori dal processore della pagina
    const fila = async () => {
      while (k < list.length) {
        const voce = list[k];
        try {
          onProgress(k++ / list.length);
          await una(voce);
        } catch (e) {
          k = list.length; // annullato: si fermano anche le altre file
          throw e;
        }
        if (k % 10 === 0) await tick();
      }
    };
    await Promise.all(Array.from({ length: parallelSlots(list.length) }, fila));
    pdf.setProducer('file360');
    return { bytes: await pdf.save({ useObjectStreams: true, updateFieldAppearances: false }), changed };
  }
  const LEVELS = [
    { maxSide: 2400, q: 0.82 },
    { maxSide: 1800, q: 0.74 },
    { maxSide: 1400, q: 0.66 },
    { maxSide: 1050, q: 0.58 },
    { maxSide: 800, q: 0.5 },
  ];
  // il primo livello che sta sotto il peso voluto (il testo resta testo)
  async function compressTo(bytes, target, onProgress = () => {}) {
    let best = bytes;
    try {
      const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      const b = await d.save({ useObjectStreams: true });
      if (b.length < best.length) best = b;
    } catch {}
    if (best.length <= target) return { bytes: best, level: -1 };
    for (const [i, lv] of LEVELS.entries()) {
      const r = await shrinkImages(bytes, lv, f => onProgress((i + f) / LEVELS.length));
      if (r.bytes.length < best.length) best = r.bytes;
      if (best.length <= target) return { bytes: best, level: i };
      if (!r.changed) break;
    }
    return { bytes: best, level: LEVELS.length, over: true };
  }
  // via autore, titolo, programmi usati e metadati XMP
  async function clean(bytes) {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    try {
      pdf.setTitle('');
      pdf.setAuthor('');
      pdf.setSubject('');
      pdf.setKeywords([]);
      pdf.setCreator('');
      pdf.setProducer('');
    } catch {}
    pdf.catalog.delete(PDFName.of('Metadata'));
    const info = pdf.context.lookup(pdf.context.trailerInfo.Info);
    if (info instanceof PDFDict) for (const k of [...info.keys()]) info.delete(k);
    return pdf.save({ useObjectStreams: true });
  }
  async function flatten(bytes) {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    try {
      const f = pdf.getForm();
      if (f.getFields().length) f.flatten({ updateFieldAppearances: true });
    } catch (e) {
      console.warn(e);
    }
    return pdf.save({ useObjectStreams: true });
  }
  // pagine capovolte o di lato raddrizzate (testo: dalla direzione delle righe; scansioni: leggendole)
  async function orient(bytes, getWorker, onProgress = () => {}) {
    const d = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    try {
      const fixes = [];
      for (let p = 1; p <= d.numPages; p++) {
        onProgress((p - 1) / d.numPages);
        try {
          const r = await PageOrient.detect(d, p, getWorker);
          if (r?.sure && r.rot) fixes.push([p, r.rot]);
        } catch (e) {
          console.warn('verso', p, e);
        }
      }
      if (!fixes.length) return { bytes, n: 0 };
      const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      for (const [p, r] of fixes) {
        const pg = pdf.getPage(p - 1);
        pg.setRotation(degrees((pg.getRotation().angle + r) % 360));
      }
      return { bytes: await pdf.save({ useObjectStreams: true }), n: fixes.length, pages: fixes.map(x => x[0]) };
    } finally {
      d.destroy();
    }
  }
  async function a4(bytes) {
    const lib = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const sizes = lib.getPages().map(pg => {
      const cb = pg.getCropBox(),
        r = ((pg.getRotation().angle % 360) + 360) % 360;
      return r % 180 ? { w: cb.height, h: cb.width } : { w: cb.width, h: cb.height };
    });
    const sheets = Impose.plan(sizes, { mode: 'uniform', paper: 'a4', orient: 'auto', fit: 'fit', grow: true, keepSame: true, margin: 0 }, null);
    if (sheets.every(s => s.same)) return { bytes, n: 0 };
    return { bytes: await Impose.build(bytes, sheets), n: sheets.filter(s => !s.same).length };
  }
  async function ocr(bytes, name, getWorker, onProgress = () => {}) {
    const doc = await openPdf(new File([bytes], name, { type: 'application/pdf' }));
    try {
      const st = {
        langs: new Set(['ita']),
        quality: 'acc',
        skipText: true,
        auto: true,
        clean: false,
        word: false,
        wordImages: true,
        wordFont: 'auto',
        fix: true,
        overlap: 'behind',
        range: 'all',
        improve: false,
      }; // l'assistente rende ricercabile il PDF così com'è: le pagine non si cambiano
      const res = await ocrDocument(doc, st, { getWorker, parallel: 1, progress: f => onProgress(f || 0) });
      return res.nothing ? { bytes, n: 0 } : { bytes: res.bytes, n: res.todo.length };
    } finally {
      doc.pdfjs.destroy?.();
    }
  }
  async function pdfa(bytes, name, part = 1, onProgress = () => {}, opz = {}) {
    const { pdfaMake } = await carica('pdfaMake');
    const doc = await openPdf(new File([bytes], name, { type: 'application/pdf' }));
    try {
      const r = await pdfaMake(bytes, doc.pdfjs, {
        part,
        mode: 'auto',
        dpi: 200,
        quality: opz.dpi >= 300 ? 0.88 : 0.85,
        ...opz,
        check: () => Busy.check(),
        onProgress: f => onProgress(f),
      });
      return { bytes: r.bytes, rebuilt: r.report.rebuilt.length, already: !!r.already, valid: !!r.check?.valid };
    } finally {
      doc.pdfjs.destroy?.();
    }
  }
  return { shrinkImages, compressTo, clean, flatten, orient, a4, ocr, pdfa, LEVELS };
});

/* —— i passaggi possibili, con il loro perché —— */
const STEPS = {
  orient: { label: 'Raddrizza le pagine', icon: 'rotate' },
  a4: { label: 'Tutte le pagine in A4', icon: 'layout' },
  ocr: { label: 'Rendi ricercabile (OCR)', icon: 'ocr' },
  compress: { label: 'Alleggerisci', icon: 'compress' },
  flatten: { label: 'Blocca i campi compilati', icon: 'form' },
  pdfa: { label: 'Converti in PDF/A', icon: 'pdfa' },
  clean: { label: 'Togli i metadati', icon: 'eraser' },
  protect: { label: 'Proteggi con password', icon: 'key' },
  name: { label: 'Nome dal contenuto', icon: 'type' },
};

const GOALS = [
  {
    id: 'pec',
    title: 'Inviarlo via PEC o a una PA',
    sub: 'PDF/A, ricercabile, peso giusto',
    icon: 'pdfa',
    words: /\bpec\b|pubblica amministrazione|\bpa\b|comune|agenzia|tribunale|pct|deposit|protocoll|ente\b|regione|inps|inail|suap/,
  },
  {
    id: 'portale',
    title: 'Caricarlo su un portale',
    sub: 'Sotto il peso massimo accettato',
    icon: 'compress',
    words: /portal|caric|upload|limite|massim|\bmb\b|\bkb\b|peso|piattaforma|bando|concorso|domanda online/,
  },
  {
    id: 'mail',
    title: 'Mandarlo per email',
    sub: 'Leggero e leggibile',
    icon: 'share',
    words: /e-?mail|posta|allegat|inoltr|whatsapp|mandar|spedir|inviar(?!.*pec)/,
  },
  { id: 'stampa', title: 'Stamparlo', sub: 'Pagine dritte e tutte in A4', icon: 'layout', words: /stamp|printer|fotocop|carta/ },
  {
    id: 'archivio',
    title: 'Archiviarlo',
    sub: 'PDF/A ricercabile con un nome chiaro',
    icon: 'layers',
    words: /archiv|conserv|fascicol|tenere|salvare per|storico/,
  },
  {
    id: 'riservato',
    title: 'Inviarlo in modo riservato',
    sub: 'Password, niente metadati',
    icon: 'key',
    words: /riservat|password|sicur|privacy|protegg|confidenzial|sensibil/,
  },
  {
    id: 'leggibile',
    title: 'Leggere e cercare nel testo',
    sub: 'Scansione resa ricercabile',
    icon: 'ocr',
    words: /cercar|copiar|ricercabil|leggibil|ocr|testo|scansion/,
  },
];

// il piano per un file: passaggi utili a quell'obiettivo, guardando com'è fatto il file
function planFor(goal, f, opt = {}) {
  const steps = [],
    add = (id, why, on = true, p = {}) => steps.push({ id, why, on, ...p });
  const mb = f.size / 1048576;
  const scanned = f.sampled ? (f.scanned.length === f.sampled ? 'all' : f.scanned.length ? 'some' : 'none') : 'none';
  const rot = (f.upside?.length || 0) + (f.sideways?.length || 0);
  const formats = Object.keys(f.formats || {}).length;
  const warn = [];
  if (f.signed)
    warn.push(
      'Il file è firmato digitalmente: qualsiasi modifica rende la firma non più valida. Per inviarlo così com’è non serve fare nulla (al massimo rinominarlo).',
    );
  if (f.needsPassword) warn.push('Il file è protetto da password: ti verrà chiesta per aprirlo.');
  const orientWhy = rot
    ? `${plural(rot, 'pagina è storta', 'pagine sono storte')} (capovolte o di lato).`
    : scanned !== 'none'
      ? 'Le scansioni a volte sono capovolte: controllo pagina per pagina.'
      : null;
  const ocrWhy =
    scanned === 'all'
      ? 'È una scansione: senza testo non si può cercare né copiare.'
      : scanned === 'some'
        ? `${plural(f.scanned.length, 'pagina è una scansione', 'pagine sono scansioni')} senza testo.`
        : null;
  const target = (opt.mb || 5) * 1048576;
  switch (goal) {
    case 'pec':
      if (orientWhy) add('orient', orientWhy);
      if (ocrWhy) add('ocr', ocrWhy + ' Molti uffici chiedono documenti ricercabili.');
      if (f.fields) add('flatten', 'È un modulo: i valori diventano parte della pagina e non si possono più cambiare.');
      if (mb > 15)
        add('compress', `Pesa ${fmtSize(f.size)}: molte caselle PEC accettano al massimo 30 MB in tutto, meglio restare sotto i 15.`, true, {
          target: 15 * 1048576,
        });
      add(
        'pdfa',
        f.pdfa
          ? `È già PDF/A-${f.pdfa}: lo ricontrollo e, se serve, lo sistemo.`
          : 'Il formato chiesto da PA, processo telematico e conservazione (ISO 19005).',
        !f.pdfa,
      );
      add('name', 'Un nome chiaro (data, tipo, numero) per chi lo riceve.', false);
      break;
    case 'portale':
      if (orientWhy) add('orient', orientWhy);
      if (ocrWhy) add('ocr', ocrWhy, false);
      add(
        'compress',
        mb * 1048576 > target
          ? `Pesa ${fmtSize(f.size)}: il portale ne accetta ${fmtSize(target)}.`
          : `Pesa ${fmtSize(f.size)}: è già sotto ${fmtSize(target)}, provo solo a ottimizzarlo.`,
        true,
        { target },
      );
      add('name', 'Un nome chiaro, senza caratteri strani che i portali rifiutano.', false);
      break;
    case 'mail':
      if (orientWhy) add('orient', orientWhy);
      add('compress', mb > 3 ? `Pesa ${fmtSize(f.size)}: per l’email conviene stare sotto qualche MB.` : 'Lo ottimizzo senza toccare la qualità.', true, {
        target: 4 * 1048576,
      });
      add('name', 'Un nome chiaro per chi lo riceve.', false);
      break;
    case 'stampa':
      if (orientWhy) add('orient', orientWhy);
      if (formats > 1) add('a4', `Ha pagine di ${formats} formati diversi: tutte in A4 si stampano senza sorprese.`);
      if (f.fields) add('flatten', 'I valori dei campi compilati si stampano sempre, con qualsiasi programma.');
      break;
    case 'archivio':
      if (orientWhy) add('orient', orientWhy);
      if (ocrWhy) add('ocr', ocrWhy + ' In archivio lo ritrovi cercando una parola.');
      if (mb > 20) add('compress', `Pesa ${fmtSize(f.size)}: in archivio occupa meno spazio, il testo resta.`, true, { target: 20 * 1048576 });
      add('pdfa', 'Il formato per la conservazione a lungo termine (ISO 19005).', !f.pdfa);
      add('name', 'Nome con data, tipo e numero: si ordina e si ritrova da solo.');
      break;
    case 'riservato':
      if (f.fields) add('flatten', 'Chi lo riceve non può cambiare i valori compilati.');
      add('clean', 'Via autore, programmi usati e altri dati nascosti nel file.');
      if (mb > 10) add('compress', `Pesa ${fmtSize(f.size)}: lo alleggerisco per l’invio.`, true, { target: 10 * 1048576 });
      add('protect', 'Cifratura AES 256: senza password non si apre. La password mandala per un’altra strada (SMS, telefono).');
      break;
    case 'leggibile':
      if (orientWhy) add('orient', orientWhy);
      if (ocrWhy) add('ocr', ocrWhy);
      else add('ocr', 'Ha già il testo: controllo solo le pagine senza.', false);
      break;
  }
  // un file firmato: per non rompere la firma tutto è spento (si accende a mano)
  if (f.signed)
    steps.forEach(s => {
      if (s.id !== 'name') s.on = false;
    });
  return { steps, warn };
}

function parseGoal(text) {
  const t = text.toLowerCase();
  const g = GOALS.find(x => x.words.test(t));
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(mb|mega|kb)/);
  const mb = m ? parseFloat(m[1].replace(',', '.')) / (m[2] === 'kb' ? 1024 : 1) : null;
  return { goal: g ? (mb && g.id !== 'portale' && !/pec/.test(t) ? 'portale' : g.id) : mb ? 'portale' : null, mb };
}

/* ricette salvate e catene di strumenti usate spesso (imparate guardando il lavoro) */
const Recipes = (() => {
  const K = 'officina.ricette',
    KC = 'officina.catene';
  const load = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? d;
    } catch {
      return d;
    }
  };
  const store = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  };
  // le ricette stanno tutte nella pagina «Ricette»: qui si vedono quelle fatte solo di passaggi dell'assistente
  const list = () =>
    typeof Ricette === 'undefined'
      ? load(K, [])
      : RicetteCorpo.list()
          .filter(r => r.steps.length && r.steps.every(x => STEPS[x.id]))
          .map(r => ({ id: r.id, name: r.name, steps: r.steps.map(x => x.id), mb: r.steps.find(x => x.id === 'compress' && x.p?.mode === 'target')?.p.mb }));
  const save = r => {
    if (typeof Ricette === 'undefined') {
      const a = load(K, []).filter(x => x.name.toLowerCase() !== r.name.toLowerCase());
      a.unshift({ ...r, id: 'r' + Date.now().toString(36), at: Date.now() });
      store(K, a.slice(0, 20));
      return;
    }
    const old = RicetteCorpo.list().find(x => x.name.toLowerCase() === r.name.toLowerCase());
    RicetteCorpo.save({
      id: old?.id,
      name: r.name,
      steps: r.steps.map(id => ({
        id,
        p: id === 'compress' ? { mode: 'target', mb: r.mb || 5 } : id === 'name' ? { pattern: '{contenuto}' } : { ...(RicetteCorpo.STEPS[id]?.def || {}) },
      })),
    });
  };
  const remove = id =>
    typeof Ricette === 'undefined'
      ? store(
          K,
          load(K, []).filter(r => r.id !== id),
        )
      : RicetteCorpo.remove(id);
  // strumenti del documento attivo → passaggi automatici
  const MAP = { ruota: 'orient', ocr: 'ocr', pdfa: 'pdfa', comprimi: 'compress', impagina: 'a4' };
  let lastChain = '';
  function watch() {
    if (typeof Flow === 'undefined') return;
    Flow.onChange(() => {
      const s = Flow.state();
      if (!s || !s.tools) return;
      const chain = s.tools
        .filter(Boolean)
        .map(t => MAP[t])
        .filter(Boolean);
      const key = [...new Set(chain)].join('>');
      if (chain.length < 2 || key === lastChain || [...new Set(chain)].length < 2) return;
      lastChain = key;
      const c = load(KC, {});
      c[key] = (c[key] || 0) + 1;
      store(KC, c);
    });
  }
  // la catena più usata (almeno 2 volte) non ancora salvata come ricetta
  function suggestion() {
    const c = load(KC, {}),
      saved = new Set(list().map(r => r.steps.join('>')));
    const best = Object.entries(c)
      .filter(([k, n]) => n >= 2 && !saved.has(k))
      .sort((a, b) => b[1] - a[1])[0];
    return best ? { steps: best[0].split('>'), n: best[1] } : null;
  }
  const dismiss = key => {
    const c = load(KC, {});
    delete c[key];
    store(KC, c);
  };
  return { list, save, remove, watch, suggestion, dismiss };
})();

// una domanda con risposta breve, nella grafica di Officina
export function askText(title, value = '') {
  return new Promise(res => {
    let done = false;
    const inp = h('input', {
      class: 'input',
      value,
      onkeydown: e => {
        if (e.key === 'Enter') fin(inp.value.trim() || null);
      },
    });
    const fin = v => {
      if (done) return;
      done = true;
      m.close();
      res(v);
    };
    const m = modal(
      [
        h('h3', {}, title),
        inp,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px', gap: '8px' } },
          h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
          h('button', { class: 'btn primary ask-ok', onclick: () => fin(inp.value.trim() || null) }, 'Salva'),
        ),
      ],
      { width: 420, onClose: () => fin(null) },
    );
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 30);
  });
}

export async function startAssistente(stage, files) {
  const docs = [],
    errs = [];
  await withBusy('Lettura dei file…', async () => {
    // (come negli altri strumenti: file vuoto o rotto detto subito, password chiesta, PDF estratto dai .p7m)
    for (const [i, f] of files.entries()) {
      Busy.set(i / files.length, f.name);
      try {
        const d = await openPdf(f);
        docs.push({ name: d.name || f.name, base: stripExt(d.name || f.name), bytes: d.bytes });
        try {
          d.pdfjs?.destroy?.();
        } catch {}
      } catch (e) {
        if (e?.cancel) throw e;
        errs.push(e);
        toast(`${f.name}: ${Errors.explain(e, { file: f }).text}`, 'error');
      }
    }
  });
  if (!docs.length) throw errs.length === 1 ? errs[0] : new Error('Nessun file leggibile');
  const st = { goal: null, recipe: null, mb: 5, pw: '', pdfaPart: 1, steps: null, facts: new Array(docs.length).fill(null) };
  const box = h('div', { class: 'as' });
  const factLine = (d, f) =>
    h(
      'div',
      { class: 'as-file' },
      ic('file', 18),
      h('b', {}, d.name),
      h(
        'span',
        { class: 'muted small' },
        f
          ? [
              f.pages ? plural(f.pages, 'pagina', 'pagine') : null,
              fmtSize(d.bytes.length),
              DocInsight.summary(f) || null,
              f.signed ? 'firmato' : null,
              f.done ? null : 'analisi…',
            ]
              .filter(Boolean)
              .join(' · ')
          : 'analisi…',
      ),
    );
  function draw() {
    const f0 = st.facts[0];
    const ready = st.facts.every(f => f?.done);
    const sug = Recipes.suggestion();
    const goalCards = h(
      'div',
      { class: 'as-goals' },
      GOALS.map(g =>
        h(
          'button',
          {
            class: 'as-goal' + (st.goal === g.id && !st.recipe ? ' on' : ''),
            dataset: { goal: g.id },
            onclick: () => {
              st.goal = g.id;
              st.recipe = null;
              st.steps = null;
              draw();
            },
          },
          h('span', { class: 'as-gi' }, ic(g.icon, 20)),
          h('b', {}, g.title),
          h('span', { class: 'muted small' }, g.sub),
        ),
      ),
    );
    const ask = h('input', {
      class: 'input as-ask',
      placeholder: 'Oppure scrivilo: «lo devo caricare sul portale del concorso, massimo 2 MB»',
      onkeydown: e => {
        if (e.key === 'Enter') understand();
      },
    });
    function understand() {
      const r = parseGoal(ask.value);
      if (!r.goal) return toast('Non ho capito l’obiettivo: scegline uno qui sopra', 'error');
      st.goal = r.goal;
      st.recipe = null;
      if (r.mb) st.mb = r.mb;
      st.steps = null;
      draw();
    }
    const recipes = Recipes.list();
    const recBox =
      recipes.length || sug
        ? h(
            'div',
            { class: 'as-recipes' },
            h(
              'div',
              { class: 'sec-t' },
              'Le tue ricette',
              h(
                'button',
                { class: 'linkish small', style: { marginLeft: '10px', textTransform: 'none', letterSpacing: 0 }, onclick: () => nav('ricette') },
                'Tutte le ricette e l’editor',
              ),
            ),
            h(
              'div',
              { class: 'chips' },
              recipes.map(r =>
                h(
                  'span',
                  { class: 'chip as-rc' + (st.recipe?.id === r.id ? ' on' : '') },
                  h(
                    'button',
                    {
                      class: 'linkish',
                      onclick: () => {
                        st.recipe = r;
                        st.goal = null;
                        st.mb = r.mb || st.mb;
                        st.steps = r.steps.map(id => ({
                          id,
                          on: true,
                          why: 'Dalla tua ricetta «' + r.name + '».',
                          target: id === 'compress' ? (r.mb || 5) * 1048576 : undefined,
                        }));
                        draw();
                      },
                    },
                    r.name,
                  ),
                  h(
                    'button',
                    {
                      class: 'as-x',
                      title: 'Elimina la ricetta',
                      onclick: () => {
                        Recipes.remove(r.id);
                        draw();
                      },
                    },
                    '×',
                  ),
                ),
              ),
            ),
            sug
              ? h(
                  'div',
                  { class: 'hint as-sug' },
                  `Lo fai spesso: ${sug.steps.map(s => STEPS[s].label.toLowerCase()).join(' → ')} (${sug.n} volte). `,
                  h(
                    'button',
                    {
                      class: 'linkish',
                      onclick: async () => {
                        const name = await askText('Nome della ricetta', sug.steps.map(s => STEPS[s].label).join(' + '));
                        if (name) {
                          Recipes.save({ name, steps: sug.steps });
                          Recipes.dismiss(sug.steps.join('>'));
                          draw();
                        }
                      },
                    },
                    'Salvalo come ricetta',
                  ),
                  ' · ',
                  h(
                    'button',
                    {
                      class: 'linkish',
                      onclick: () => {
                        Recipes.dismiss(sug.steps.join('>'));
                        draw();
                      },
                    },
                    'No, grazie',
                  ),
                )
              : null,
          )
        : null;
    let planEl = null;
    if ((st.goal || st.recipe) && f0) {
      if (!st.steps && st.goal) {
        const p = planFor(st.goal, f0, { mb: st.mb });
        st.steps = p.steps;
        st.warn = p.warn;
      }
      if (st.recipe) st.warn = f0.signed ? ['Il file è firmato digitalmente: le modifiche rendono la firma non più valida.'] : [];
      const stepRows = st.steps.map((s, k) =>
        h(
          'label',
          { class: 'as-step' + (s.on ? ' on' : '') },
          h('input', {
            type: 'checkbox',
            checked: s.on,
            onchange: e => {
              s.on = e.target.checked;
              draw();
            },
          }),
          h('span', { class: 'as-n' }, k + 1),
          h('span', { class: 'as-si' }, ic(STEPS[s.id].icon, 17)),
          h(
            'span',
            { class: 'as-st' },
            h('b', {}, STEPS[s.id].label + (s.id === 'compress' && s.target ? ` (sotto ${fmtSize(s.target)})` : '')),
            h('span', { class: 'muted small' }, s.why),
          ),
        ),
      );
      const params = [];
      if (st.goal === 'portale' || st.steps.some(s => s.id === 'compress' && st.goal === 'portale'))
        params.push(
          h(
            'label',
            { class: 'field as-par' },
            'Peso massimo accettato dal portale (MB)',
            h('input', {
              class: 'input',
              type: 'number',
              min: 0.2,
              step: 0.5,
              value: st.mb,
              onchange: e => {
                st.mb = Math.max(0.2, +e.target.value || 5);
                st.steps = null;
                draw();
              },
            }),
          ),
        );
      if (st.steps.some(s => s.id === 'protect' && s.on))
        params.push(
          h(
            'label',
            { class: 'field as-par' },
            'Password per aprire il file',
            h(
              'div',
              { class: 'row' },
              h('input', {
                class: 'input as-pw',
                value: st.pw,
                placeholder: 'Scegli una password',
                oninput: e => {
                  st.pw = e.target.value;
                },
              }),
              h(
                'button',
                {
                  class: 'btn sm',
                  onclick: () => {
                    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
                    st.pw = Array.from(crypto.getRandomValues(new Uint32Array(14)), v => A[v % A.length]).join('');
                    draw();
                  },
                },
                ic('wand', 15),
                'Genera',
              ),
            ),
          ),
        );
      planEl = h(
        'div',
        { class: 'as-plan' },
        h('div', { class: 'sec-t' }, docs.length > 1 ? `Il piano (per «${docs[0].name}»; per gli altri file si adatta a com’è fatto ciascuno)` : 'Il piano'),
        ...(st.warn || []).map(w => h('div', { class: 'hint warn' }, w)),
        st.steps.length
          ? h('div', { class: 'as-steps' }, stepRows)
          : h('div', { class: 'hint ok' }, 'Il file è già a posto per questo uso: non serve fare nulla.'),
        ...params,
      );
    }
    box.replaceChildren(
      h(
        'div',
        { class: 'as-files' },
        docs.map((d, i) => factLine(d, st.facts[i])),
      ),
      h('h2', { class: 'as-q' }, 'A cosa ti serve?'),
      goalCards,
      h('div', { class: 'row as-askrow' }, ask, h('button', { class: 'btn', onclick: understand }, 'Ok')),
      recBox,
      planEl,
    );
    runBtn.disabled = !st.steps || !st.steps.some(s => s.on) || !ready;
    runBtn.lastChild.textContent = !ready
      ? 'Analisi dei file…'
      : st.steps?.some(s => s.on)
        ? `Fai ${plural(st.steps.filter(s => s.on).length, 'il passaggio', 'i passaggi')}`
        : 'Scegli cosa ti serve';
  }
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('wand', 18), h('span', {}, ''));
  stage.replaceChildren(h('div', { class: 'as-wrap' }, box, h('div', { class: 'as-foot' }, runBtn)));
  draw();

  async function run() {
    const chosen = st.steps.filter(s => s.on).map(s => s.id);
    if (chosen.includes('protect') && !st.pw) return toast('Scegli la password per proteggere il file', 'error');
    await withBusy(
      'Al lavoro…',
      async () => {
        const outs = [],
          notes = [];
        let worker = null;
        const getWorker = async () => (worker ||= await makeOcrWorker(new Set(['ita']), 300));
        try {
          for (const [i, d] of docs.entries()) {
            // il piano di ogni file (stesso obiettivo, fatti suoi); con una ricetta i passaggi sono fissi
            const f = st.facts[i];
            // gli altri file: lo stesso obiettivo sui fatti loro; i passaggi che hai spento restano spenti
            const off = new Set(st.steps.filter(s => !s.on).map(s => s.id));
            const steps =
              st.recipe || i === 0
                ? st.steps.filter(s => s.on)
                : planFor(st.goal, f, { mb: st.mb }).steps.filter(s => !off.has(s.id) && (chosen.includes(s.id) || s.on));
            let bytes = d.bytes,
              name = d.base;
            const did = [];
            for (const [k, s] of steps.entries()) {
              Busy.check();
              const lab = `${d.name} · ${STEPS[s.id].label}`,
                frac = x => Busy.set((i + (k + x) / steps.length) / docs.length, lab);
              frac(0);
              if (s.id === 'orient') {
                const r = await Pipeline.orient(bytes, getWorker, frac);
                bytes = r.bytes;
                if (r.n) did.push(`${plural(r.n, 'pagina raddrizzata', 'pagine raddrizzate')}`);
              } else if (s.id === 'a4') {
                const r = await Pipeline.a4(bytes);
                bytes = r.bytes;
                if (r.n) did.push(`${plural(r.n, 'pagina portata', 'pagine portate')} in A4`);
              } else if (s.id === 'ocr') {
                const r = await Pipeline.ocr(bytes, d.name, getWorker, frac);
                bytes = r.bytes;
                if (r.n) did.push(`OCR su ${plural(r.n, 'pagina', 'pagine')}`);
              } else if (s.id === 'compress') {
                const before = bytes.length,
                  r = await Pipeline.compressTo(bytes, s.target || st.mb * 1048576, frac);
                bytes = r.bytes;
                did.push(bytes.length < before ? `da ${fmtSize(before)} a ${fmtSize(bytes.length)}` : 'peso già minimo');
                if (r.over)
                  notes.push(
                    `${d.name}: non scende sotto ${fmtSize(s.target || st.mb * 1048576)} senza rovinare la leggibilità (${fmtSize(bytes.length)}); prova a dividerlo con «Dividi».`,
                  );
              } else if (s.id === 'flatten') {
                bytes = await Pipeline.flatten(bytes);
                did.push('campi bloccati');
              } else if (s.id === 'pdfa') {
                const r = await Pipeline.pdfa(bytes, d.name, st.pdfaPart, frac);
                bytes = r.bytes;
                did.push('PDF/A-1b');
              } else if (s.id === 'clean') {
                bytes = await Pipeline.clean(bytes);
                did.push('metadati tolti');
              } else if (s.id === 'protect') {
                bytes = await PdfCrypt.encrypt(bytes, { userPw: st.pw, ownerPw: st.pw });
                did.push('protetto con password');
              } else if (s.id === 'name') {
                const n = await AutoName.propose(bytes).catch(() => null);
                if (n) {
                  name = n;
                  did.push('rinominato');
                }
              }
            }
            const tag =
              { pec: 'PEC', portale: 'portale', mail: 'email', stampa: 'stampa', archivio: 'archivio', riservato: 'riservato', leggibile: 'ricercabile' }[
                st.goal
              ] || 'pronto';
            outs.push({
              name: AutoName.clean(name === d.base ? `${d.base} - ${tag}` : name) + '.pdf',
              bytes,
              info: did.join(' · ') || 'nessuna modifica necessaria',
            });
          }
        } finally {
          try {
            (await worker)?.terminate?.();
          } catch {}
        }
        // la combinazione appena usata: salvabile come ricetta
        const saveBox = st.recipe
          ? null
          : h(
              'div',
              { class: 'as-save' },
              h('span', { class: 'muted small' }, 'Ti capiterà di nuovo?'),
              h(
                'button',
                {
                  class: 'btn sm',
                  onclick: async e => {
                    const box2 = e.currentTarget.closest('.as-save');
                    const g = GOALS.find(x => x.id === st.goal);
                    const name = await askText('Nome della ricetta', g ? g.title : 'La mia ricetta');
                    if (!name) return;
                    Recipes.save({ name, steps: chosen, mb: st.mb });
                    box2.replaceChildren(h('span', { class: 'small' }, `Ricetta «${name}» salvata: la ritrovi in «Prepara il file».`));
                  },
                },
                ic('plus', 15),
                'Salva come ricetta',
              ),
            );
        showResult(outs, {
          title: outs.length > 1 ? 'File pronti' : 'File pronto',
          zipName: 'pronti.zip',
          note:
            [st.pw && chosen.includes('protect') ? `Password: ${st.pw} (inviala per un’altra strada).` : '', ...notes].filter(Boolean).join(' ') || undefined,
          extra: saveBox,
        });
      },
      { job: true },
    );
  }
  // i fatti di ogni file (scansione? storto? pesante? firmato?) arrivano mentre scegli, o ci sono già: per questo si chiedono a riquadro pronto
  docs.forEach((d, i) =>
    DocInsight.of(d.bytes, f => {
      st.facts[i] = f;
      if (f.done) draw();
    }),
  );
}

setTimeout(() => {
  try {
    Recipes.watch();
  } catch {}
}, 0);
