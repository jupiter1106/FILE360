import { disegnaVista, suFileAperto } from './apri-visore/lavora.js';
import { G, aggiornaBarra, pagina, stampa } from './apri-visore/pagina.js';
import { Apri } from './apri.js';
import { Stato, carica, plural, stripExt } from './avvio.js';
import { Counter } from './documento-attivo.js';
import { SITE_BASE, aggiungiStile } from './fondamenta.js';
import { decodeImageFile, sniffImage } from './immagini.js';
import { JSZip, librerie } from './librerie.js';
import { nav, route, routeId } from './navigazione.js';
import { PATH_MODE } from './sito-pagine.js';
import STILE_DEL_MODULO from '../stile/moduli/app-apri-visore.css';
aggiungiStile(STILE_DEL_MODULO, 'app-apri-visore');
/* file360 · Apri con file360: il visore (arriva quando si apre un file; nel nucleo resta solo la facciata Apri in apri.js) */
/* =====================================================================
   Apri con file360: il visore dei file aperti dal sistema (app installata sul computer)
   Il file è la cosa principale: occupa la pagina, con una barra sottile in alto (che cos'è, pagine, zoom) e al
   massimo tre suggerimenti. «Lavora sul file» apre a lato tutte le funzioni che lo accettano; finché non lo chiedi
   non compare nient'altro. PDF e immagini si vedono come sono; bilanci XBRL, fatture elettroniche, XML, Word, Excel,
   PowerPoint e testo si vedono già convertiti in PDF; ZIP, audio e video con il loro visore; il resto con una scheda.
   Tutto si legge e si converte sul dispositivo: il file non esce mai.
   ===================================================================== */
export const TIPI = {
  pdf: ['PDF', '#E0453A'],
  img: ['Immagine', '#DB2777'],
  fattura: ['Fattura elettronica', '#0B7285'],
  xbrl: ['Bilancio XBRL', '#4F46E5'],
  xml: ['XML', '#5A2BFF'],
  json: ['JSON', '#5A2BFF'],
  office: ['Documento', '#2F6FE0'],
  testo: ['Testo', '#475467'],
  zip: ['Archivio ZIP', '#475467'],
  audio: ['Audio', '#9B30D9'],
  video: ['Video', '#9B30D9'],
  vecchio: ['Documento', '#2F6FE0'],
  altro: ['File', '#6F727C'],
};
const FIRMATO = /\.(p7m|tsd|m7m|p7s)$/i;
const MEDIA_A = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i,
  MEDIA_V = /\.(mp4|m4v|webm|mov|ogv|mkv)$/i;
const IMG_NATIVE = /^(jpg|png|gif|webp|avif|bmp)$/;
export const TESTO_MAX = 3e6; // oltre, il testo si mostra com'è (convertirlo in PDF richiederebbe migliaia di pagine)
export const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
export const visore = {
  cur: 0,
  zoom: 1,
  lato: false,
  gen: 0,
  tutti: false, // tutti: la galleria con le anteprime di ogni file
  V: null, // la vista disegnata ora: { root, box, it, ... }
  insOff: null,
};
export let items = [],
  seq = 0;

export const ext = f => (f.name.match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toLowerCase();
const latin = b => {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};
const pausa = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
export const fileDi = (bytes, name, type = 'application/pdf') => new File([bytes], name, { type });

/* ---------- che cos'è: dal contenuto (il nome può mentire), poi dall'estensione ---------- */
async function riconosci(f) {
  const n = f.name.toLowerCase(),
    e = ext(f);
  const b = new Uint8Array(await f.slice(0, 8192).arrayBuffer()),
    s = latin(b.subarray(0, 4096));
  // busta firmata (CAdES .p7m, .tsd, .m7m): prima del PDF, che può comparire già nei primi byte della busta
  if (FIRMATO.test(n) || (b[0] === 0x30 && (b[1] === 0x80 || b[1] === 0x82 || b[1] === 0x83)) || /^MIME-Version/i.test(s)) return 'firmato';
  if (s.slice(0, 1024).includes('%PDF-')) return 'pdf';
  const im = typeof sniffImage === 'function' ? sniffImage(b) : null;
  if ((im && im !== 'other') || e === 'svg') return 'img';
  if (b[0] === 0x50 && b[1] === 0x4b) {
    if (/^(docx|xlsx|xlsm|pptx)$/.test(e)) return 'office';
    if (/^(odt|ods|odp|pages|numbers|key)$/.test(e)) return 'vecchio';
    return 'zip';
  }
  if (/^(doc|xls|ppt|rtf)$/.test(e)) return 'vecchio';
  if (MEDIA_A.test(n) || /^audio\//.test(f.type)) return 'audio';
  if (MEDIA_V.test(n) || /^video\//.test(f.type)) return 'video';
  // testo: nessun byte nullo all'inizio
  if (!b.subarray(0, 4096).includes(0)) {
    const t = new TextDecoder('utf-8').decode(b.subarray(0, 4096)).replace(/^﻿/, '').trimStart();
    if (/^(html?)$/.test(e) || /^<!doctype html|^<html/i.test(t)) return 'office';
    if (t.startsWith('<'))
      return /FatturaElettronica(Semplificata)?[\s>:]/.test(t) || /FatturaElettronica/.test(latin(b))
        ? 'fattura'
        : /xbrl/i.test(latin(b)) || e === 'xbrl'
          ? 'xbrl'
          : 'xml';
    if (e === 'json' || (t.startsWith('{') && !/^(txt|md|log|csv|cfg|ini|conf)$/.test(e))) return 'json';
    if (/^(docx|xlsx|xlsm|pptx|md|markdown|csv|txt|text|log)$/.test(e)) return 'office';
    return 'testo';
  }
  return 'altro';
}

/* ---------- preparazione: ciò che si vede (il PDF convertito, le immagini, l'elenco dello ZIP) ---------- */
export function stato(it, s, msg = '') {
  it.stato = s;
  it.msg = msg;
  if (visore.V && visore.V.it === it) disegnaVista();
  if (G) G.carta(it);
  aggiornaBarra();
}
export async function prepara(it) {
  if (it.prep) return it.prep;
  return (it.prep = (async () => {
    try {
      await fai(it);
    } catch (e) {
      console.warn(e);
      it.err = e;
      stato(it, 'errore');
      return;
    }
    if (it.stato === 'lavoro' || it.stato === 'attesa') stato(it, 'pronto');
  })());
}
async function fai(it) {
  const f = it.dentro || it.file;
  if (!f.size && !it.dentro) {
    it.tipo = 'altro';
    it.vuoto = true;
    return;
  }
  const tipo = await riconosci(f);
  if (tipo === 'firmato' && !it.dentro) {
    stato(it, 'lavoro', 'Apro il file firmato…');
    await pausa();
    const { FirmaKit } = await carica('FirmaKit');
    let r = null;
    try {
      r = await FirmaKit.open(new Uint8Array(await f.arrayBuffer()), f.name);
    } catch (e) {
      if (FIRMATO.test(f.name))
        throw new Error(`«${f.name}» sembra un file firmato digitalmente, ma la busta non si legge: il file è danneggiato o incompleto.`);
    }
    if (r && r.signed) {
      const chi = (r.layers || [])
        .flatMap(l => l.sigs || [])
        .filter(x => x.who)
        .map(x => ({ nome: x.who.name, quando: x.signingTime ? FirmaKit.fmt(x.signingTime, false) : '' }));
      it.firma = { chi };
      it.dentro = fileDi(r.content, r.name, r.type?.ext === 'pdf' ? 'application/pdf' : '');
      return fai(it);
    }
    it.tipo = 'altro';
    return;
  }
  it.tipo = tipo === 'firmato' ? 'altro' : tipo;
  const nome = stripExt((it.dentro || it.file).name);
  if (tipo === 'pdf') {
    it.pdf = new Uint8Array(await f.arrayBuffer());
    if (it.dentro) it.conv = 'Estratto dal file firmato';
    return;
  }
  if (tipo === 'img') {
    await immagini(it, f);
    return;
  }
  if (tipo === 'fattura') {
    stato(it, 'lavoro', 'Preparo la fattura in PDF…');
    await pausa();
    const { FattureKit, FT, OfficePdf } = await carica('FattureKit', 'FT', 'OfficePdf');
    // dal file originale (anche .p7m): il motore delle fatture legge da sé la busta firmata
    let list = [];
    try {
      list = FattureKit.leggiBytes(new Uint8Array(await it.file.arrayBuffer()), it.file.name);
    } catch (e) {
      list = [];
    }
    if (list.length) {
      const parti = [];
      for (const [k, inv] of list.entries()) {
        if (list.length > 1) stato(it, 'lavoro', `Fattura ${k + 1} di ${list.length}…`);
        parti.push(await FattureKit.creaPdf(inv, FT.cfg.layout || 'cmp'));
      }
      it.pdf = parti.length > 1 ? await OfficePdf.merge(parti, nome) : new Uint8Array(parti[0]);
      it.conv = list.length > 1 ? `${list.length} fatture elettroniche in PDF` : 'Fattura elettronica in PDF';
      it.pdfNome = nome + '.pdf';
      return;
    }
    it.tipo = 'xml'; // XML dello SdI che non è una fattura (ricevute, metadati): si legge come XML
  }
  if (tipo === 'xbrl') {
    stato(it, 'lavoro', 'Impagino il bilancio…');
    await pausa();
    const { xbrlPrepare, xbrlConvert, xbrlOutName } = await carica('xbrlPrepare', 'xbrlConvert', 'xbrlOutName');
    try {
      const p = await xbrlPrepare(it.file);
      const out = await xbrlConvert(p.text, { signers: p.signers });
      it.pdf = out.bytes;
      it.conv = 'Bilancio XBRL in PDF';
      it.pdfNome = xbrlOutName(out.D);
      if (out.missing?.length) it.note = [`${plural(out.missing.length, 'dato del file non riportato', 'dati del file non riportati')} nel PDF`];
      return;
    } catch (e) {
      if (e && e.needTaxonomy !== undefined) {
        it.tassonomia = e;
        it.tipo = 'xbrl';
        stato(it, 'tassonomia');
        return;
      }
      throw e;
    }
  }
  if (it.tipo === 'xml' || tipo === 'json') {
    if (f.size > TESTO_MAX) {
      it.tipo = 'testo';
      it.testo = await testoDi(f);
      return;
    }
    stato(it, 'lavoro', 'Converto in PDF…');
    await pausa();
    const txt = await testoDi(f);
    // XML o JSON non validi: si impagina il testo com'è
    const lette = tipo === 'json' ? righeJson(txt) : righeXml(txt),
      righe = lette || { l: righeTesto(txt), tagliato: '' };
    const r = await codicePdf(righe.l, nome);
    it.pdf = r.bytes;
    it.conv = lette ? (tipo === 'json' ? 'JSON' : 'XML') + ' in PDF' : 'Testo in PDF';
    it.pdfNome = nome + '.pdf';
    if (righe.tagliato) it.note = [righe.tagliato];
    return;
  }
  if (tipo === 'office') {
    const k = OfficeKind(f.name);
    if (f.size > TESTO_MAX && /^(txt|md|csv)$/.test(k || '')) {
      it.tipo = 'testo';
      it.testo = await testoDi(f);
      return;
    }
    stato(it, 'lavoro', 'Converto in PDF…');
    await pausa();
    const { OfficePdf } = await carica('OfficePdf');
    const src = k ? f : fileDi(f, f.name + '.txt', 'text/plain');
    const r = await OfficePdf.convert(src, {}, m => stato(it, 'lavoro', 'Converto in PDF: ' + m + '…'));
    it.pdf = r.bytes;
    it.conv = 'Convertito da ' + (OfficePdf.LABEL[r.kind] || 'documento');
    it.pdfNome = nome + '.pdf';
    it.note = r.notes || [];
    return;
  }
  if (tipo === 'testo') {
    if (f.size > TESTO_MAX) {
      it.testo = await testoDi(f);
      return;
    }
    stato(it, 'lavoro', 'Converto in PDF…');
    await pausa();
    const r = await codicePdf(righeTesto(await testoDi(f)), nome);
    it.pdf = r.bytes;
    it.conv = 'Testo in PDF';
    it.pdfNome = nome + '.pdf';
    return;
  }
  if (tipo === 'zip') {
    await zip(it, f);
    return;
  }
  if (tipo === 'audio' || tipo === 'video') {
    it.url = URL.createObjectURL(f);
    return;
  }
  // vecchi formati di Office e file senza anteprima: una scheda con ciò che si può fare
}
const OfficeKind = n =>
  /\.docx$/i.test(n)
    ? 'docx'
    : /\.pptx$/i.test(n)
      ? 'pptx'
      : /\.(xlsx|xlsm)$/i.test(n)
        ? 'xlsx'
        : /\.(md|markdown)$/i.test(n)
          ? 'md'
          : /\.csv$/i.test(n)
            ? 'csv'
            : /\.html?$/i.test(n)
              ? 'html'
              : /\.(txt|text|log)$/i.test(n)
                ? 'txt'
                : null;
async function testoDi(f) {
  const b = new Uint8Array(await f.slice(0, TESTO_MAX * 2).arrayBuffer());
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}
async function immagini(it, f) {
  const e = ext(f),
    b = new Uint8Array(await f.slice(0, 64).arrayBuffer()),
    k = typeof sniffImage === 'function' ? sniffImage(b) : null;
  if (e === 'svg' || IMG_NATIVE.test(k || '') || (!k && IMG_NATIVE.test(e.replace('jpeg', 'jpg').replace('jfif', 'jpg')))) {
    it.foto = [{ url: URL.createObjectURL(f), propria: true }];
    return;
  }
  // HEIC, TIFF (anche a più pagine): decodificati come negli altri strumenti
  stato(it, 'lavoro', 'Leggo l’immagine…');
  const fr = await decodeImageFile(f);
  it.foto = fr.map(x => ({ url: x.url || URL.createObjectURL(x.blob), propria: !x.url }));
}
export async function zip(it, f) {
  stato(it, 'lavoro', 'Leggo l’archivio…');
  let voci = null;
  if (
    f.size < 3e8 &&
    (await librerie('jszip').then(
      () => true,
      () => false,
    ))
  ) {
    try {
      const z = await JSZip.loadAsync(f);
      it.jz = z;
      voci = Object.values(z.files)
        .filter(x => !x.dir)
        .map(x => ({ nome: x.name, size: x._data?.uncompressedSize ?? null }));
    } catch (e) {
      console.warn(e);
    }
  }
  if (!voci)
    voci = (
      (await carica('zipNames')
        .then(m => m.zipNames(f))
        .catch(() => null)) || []
    )
      .filter(n => !n.endsWith('/'))
      .map(nome => ({ nome, size: null }));
  it.voci = voci || [];
}

/* ---------- XML, JSON e testo in PDF: righe rientrate, carattere a spaziatura fissa, i nomi colorati ---------- */
const C_TAG = '#3B2A99',
  C_ATT = '#8A4B00',
  C_VAL = '#0B6B6B',
  C_NOTA = '#6F727C';
const MAX_RIGHE = 40000,
  MAX_VAL = 1500;
const corto = s => (s.length > MAX_VAL ? s.slice(0, 160) + ` … (${s.length.toLocaleString('it-IT')} caratteri)` : s);
function righeXml(text) {
  let d;
  try {
    d = new DOMParser().parseFromString(text, 'application/xml');
  } catch {
    return null;
  }
  if (!d || d.getElementsByTagName('parsererror').length || !d.documentElement) return null;
  const l = [];
  let tagliato = '';
  const testo = n => (n.nodeValue || '').replace(/\s+/g, ' ').trim();
  const apri = n => [
    { t: '<' + n.nodeName, color: C_TAG },
    ...[...n.attributes].flatMap(a => [
      { t: ' ' + a.name + '=', color: C_ATT },
      { t: '"' + corto(a.value) + '"', color: C_VAL },
    ]),
  ];
  const nota = (n, p) =>
    n.nodeType === 8 ? { d: p, r: [{ t: '<!' + '-- ' + corto(testo(n)) + ' --' + '>', color: C_NOTA, i: true }] } : { d: p, r: [{ t: corto(testo(n)) }] };
  const visita = (n, p) => {
    if (l.length >= MAX_RIGHE) {
      tagliato = `Il file è molto lungo: nel PDF ci sono le prime ${MAX_RIGHE.toLocaleString('it-IT')} righe.`;
      return;
    }
    const figli = [...n.childNodes].filter(c => c.nodeType === 1 || c.nodeType === 8 || ((c.nodeType === 3 || c.nodeType === 4) && testo(c)));
    if (!figli.length) {
      l.push({ d: p, r: [...apri(n), { t: '/>', color: C_TAG }] });
      return;
    }
    if (figli.length === 1 && figli[0].nodeType !== 1 && figli[0].nodeType !== 8) {
      l.push({ d: p, r: [...apri(n), { t: '>', color: C_TAG }, { t: corto(testo(figli[0])), b: true }, { t: '</' + n.nodeName + '>', color: C_TAG }] });
      return;
    }
    l.push({ d: p, r: [...apri(n), { t: '>', color: C_TAG }] });
    for (const c of figli) {
      if (c.nodeType === 1) visita(c, p + 1);
      else l.push(nota(c, p + 1));
    }
    l.push({ d: p, r: [{ t: '</' + n.nodeName + '>', color: C_TAG }] });
  };
  visita(d.documentElement, 0);
  return { l, tagliato };
}
function righeJson(text) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  const out = JSON.stringify(v, null, 2).split('\n');
  const l = out.slice(0, MAX_RIGHE).map(s => {
    const m = /^( *)(.*)$/.exec(s),
      r = [];
    const kv = /^("(?:[^"\\]|\\.)*")(: )(.*)$/.exec(m[2]);
    if (kv) r.push({ t: kv[1], color: C_ATT }, { t: kv[2] }, { t: corto(kv[3]), color: C_VAL });
    else r.push({ t: corto(m[2]) });
    return { d: m[1].length / 2, r };
  });
  return { l, tagliato: out.length > MAX_RIGHE ? `Il file è molto lungo: nel PDF ci sono le prime ${MAX_RIGHE.toLocaleString('it-IT')} righe.` : '' };
}
const righeTesto = t =>
  t
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .slice(0, MAX_RIGHE)
    .map(s => {
      const m = /^([ \t]*)(.*)$/.exec(s);
      return { d: m[1].replace(/\t/g, '    ').length / 4, r: [{ t: corto(m[2]) }] };
    });
async function codicePdf(righe, titolo) {
  const { FlowPdf } = await carica('FlowPdf');
  const M = (2 / 2.54) * 72,
    sz = 8.5;
  const blocks = righe.map(x => ({
    type: 'p',
    runs: x.r.map(r => ({ fam: 'mono', size: sz, ...r })),
    size: sz,
    fam: 'mono',
    left: Math.min(x.d, 24) * 9,
    hang: 0,
    after: 0,
    lh: 1.32,
  }));
  if (!blocks.length) blocks.push({ type: 'p', runs: [{ t: '(file vuoto)', color: C_NOTA }], size: sz, after: 0 });
  const r = await FlowPdf.make(
    {
      size: FlowPdf.SIZES.a4,
      margins: { t: M, r: M, b: M, l: M },
      blocks,
      title: titolo,
      lang: 'it-IT',
      footer: [{ type: 'p', runs: [{ t: titolo + ' · pagina {PAGE} di {PAGES}', size: 8, color: '#777777' }], size: 8, align: 'center', after: 0 }],
      footerY: 26,
    },
    {},
  );
  return r;
}

/* ---------- arrivo dei file ---------- */
function nuovo(f) {
  return { id: ++seq, file: f, stato: 'attesa', msg: '', tipo: null, pdf: null, conv: '', note: [], pagine: null, pos: null };
}
export function mostra(files, { aggiungi = false, galleria = false } = {}) {
  files = [...files].filter(Boolean);
  if (!files.length) return;
  if (!aggiungi) {
    chiudiTutti();
    visore.lato = false;
    visore.zoom = 1;
  }
  visore.tutti = galleria && items.length + files.length > 1;
  const nuovi = files.map(nuovo);
  items.push(...nuovi);
  visore.cur = items.indexOf(nuovi[0]);
  if (typeof Counter !== 'undefined')
    try {
      Counter.files(files);
    } catch {}
  nuovi.forEach((it, i) => {
    if (i === 0) prepara(it);
    else setTimeout(() => prepara(it), 300 * i);
  });
  const arrivo = Apri._prendiArrivo();
  const url = (PATH_MODE ? new URL(SITE_BASE).pathname : location.pathname) + '#apri';
  if (routeId() === 'apri' || arrivo) {
    try {
      history.replaceState(null, '', url);
    } catch {}
    route();
  } else {
    history.pushState(null, '', url);
    if (Stato.navHandler) Stato.navHandler();
    else route();
  }
}
function chiudiTutti() {
  for (const it of items) {
    (it.foto || []).forEach(x => {
      if (x.propria) URL.revokeObjectURL(x.url);
    });
    if (it.url) URL.revokeObjectURL(it.url);
  }
  items = [];
  visore.cur = 0;
}
export function togli(i) {
  const it = items[i];
  if (!it) return;
  (it.foto || []).forEach(x => {
    if (x.propria) URL.revokeObjectURL(x.url);
  });
  if (it.url) URL.revokeObjectURL(it.url);
  items.splice(i, 1);
  if (!items.length) {
    nav('');
    return;
  }
  visore.cur = Math.min(visore.cur, items.length - 1);
  pagina();
}

/* un file qualsiasi come PDF da aggiungere alle pagine di un documento (trascinato o incollato in uno strumento): la
   stessa conversione del visore (Word, Excel, testi, fatture elettroniche, XBRL, XML, file firmati). null se il file non
   diventa pagine (ZIP, audio, video, formati vecchi); le immagini restano immagini (le impagina chi le riceve) */
export async function comePdf(file) {
  const it = { file, stato: 'attesa' };
  await prepara(it);
  if (it.err) throw it.err;
  if (it.pdf) return fileDi(it.pdf, it.pdfNome || stripExt((it.dentro || file).name) + '.pdf');
  (it.foto || []).forEach(x => x.propria && URL.revokeObjectURL(x.url));
  return it.foto ? it.dentro || file : null;
}

export const ApriVisore = {
  _stampa: stampa,
  mostra,
  ha: () => items.length > 0,
  pagina,
  suFile: suFileAperto,
  // per le prove
  _stato: () => ({
    items: items.map(x => ({
      nome: x.file.name,
      tipo: x.tipo,
      stato: x.stato,
      pdf: !!x.pdf,
      conv: x.conv,
      pagine: x.pagine,
      firma: !!x.firma,
      voci: x.voci?.length ?? null,
    })),
    cur: visore.cur,
    lato: visore.lato,
    scala: visore.V?.scala || 0,
  }),
};
