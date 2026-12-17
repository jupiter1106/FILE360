import { Flow } from './documento-attivo.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { dropOpens, starWrap } from './home.js';
import { PDFLib } from './librerie.js';
import { Favs } from './preferiti-comandi.js';
import { urlFor } from './sito-pagine.js';
import { FAM_OF, FISCAL_GROUP, GROUPS, SHORT_DESC, TOOLS } from './strumenti-elenco.js';
import { applyBlocks } from './testo-pdf/blocchi.js';
import { MAC, STDENC, WIN, glyphUni, makeFont, parseContent, parseTT } from './testo-pdf/contenuto.js';
import { applyEdits, collectUsage, interpret, matchLine, pageContent, pageFonts } from './testo-pdf/righe.js';
import { cropPage, removeLines } from './testo-pdf/tabelle-ritaglio.js';
import STILE_DEL_MODULO from '../stile/moduli/app-testo-pdf.css';
aggiungiStile(STILE_DEL_MODULO, 'app-testo-pdf');
/* file360 · motore del testo PDF (PT) e schede degli strumenti fuori dalla home: arrivano con gli strumenti */
/* =====================================================================
   Motore testo PDF
   - lettura degli stream di contenuto (tokenizer + interprete testo)
   - font della pagina: larghezze, codifiche, ToUnicode, programma TrueType
   - riscrittura nativa di righe di testo con lo stesso font e stato grafico
   ===================================================================== */
export const N = s => PDFLib.PDFName.of(s);

/* ---------- small helpers ---------- */
export const mul = (m, n) => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const inv = m => {
  const d = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
export const fmt = v => {
  if (!isFinite(v)) v = 0;
  const r = Math.round(v * 10000) / 10000;
  let s = String(r);
  if (/e/i.test(s)) s = r.toFixed(6).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};
export const mat = m => m.map(fmt).join(' ');
export const latin1 = (b, s = 0, e = b.length) => {
  let out = '';
  for (let i = s; i < e; i += 8192) out += String.fromCharCode.apply(null, b.subarray(i, Math.min(e, i + 8192)));
  return out;
};
export const asciiBytes = s => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
  return b;
};
export const hex2 = n => n.toString(16).padStart(2, '0').toUpperCase();
export const escName = s => s.replace(/[^!-~]|[()<>\[\]{}\/%#]/g, c => '#' + hex2(c.charCodeAt(0) & 255));
export const rgOp = hex => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || [0, '000000'];
  const n = parseInt(m[1], 16);
  return `${fmt(((n >> 16) & 255) / 255)} ${fmt(((n >> 8) & 255) / 255)} ${fmt((n & 255) / 255)} rg`;
};
export const nfkc = s => {
  try {
    return s.normalize('NFKC');
  } catch {
    return s;
  }
};

export function look(ctx, o) {
  return o instanceof PDFLib.PDFRef ? ctx.lookup(o) : o;
}
export function num(o) {
  return o instanceof PDFLib.PDFNumber ? o.asNumber() : o && typeof o.asNumber === 'function' ? o.asNumber() : undefined;
}
export function nm(o) {
  return o instanceof PDFLib.PDFName ? o.decodeText() : undefined;
}
export function arr(ctx, o) {
  o = look(ctx, o);
  return o instanceof PDFLib.PDFArray ? o.asArray().map(x => look(ctx, x)) : null;
}
export function streamBytes(s) {
  if (!s) return new Uint8Array(0);
  if (s instanceof PDFLib.PDFRawStream) return PDFLib.decodePDFRawStream(s).decode();
  if (typeof s.getUnencodedContents === 'function') return s.getUnencodedContents();
  return s.getContents();
}

export const PT = {
  cropPage,
  removeLines,
  glyphUni,
  ENCODINGS: { WinAnsiEncoding: WIN, MacRomanEncoding: MAC, StandardEncoding: STDENC },
  parseContent,
  pageContent,
  pageFonts,
  interpret,
  makeFont,
  parseTT,
  streamBytes,
  collectUsage,
  applyEdits,
  applyBlocks,
  matchLine,
  latin1,
  asciiBytes,
  look,
  num,
  nm,
  arr,
  mul,
  apply,
  inv,
  fmt,
};

const famHidden = id => FAM_OF[id] && FAM_OF[id].head !== id;

function toolCard(id) {
  const t = TOOLS[id];
  const card = h(
    'a',
    {
      class: 'tool-card',
      href: urlFor(id),
      draggable: 'false',
      style: { '--hue': t.hue },
      onclick: e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        Flow.go(id);
      },
    },
    h('span', { class: 'led', 'aria-hidden': 'true' }),
    h('div', { class: 't-ic' }, ic(t.icon, 24)),
    h('div', { class: 't-text' }, h('h3', {}, t.title), h('p', { title: t.desc }, SHORT_DESC[id] || t.desc)),
    h('span', { class: 't-go' }, ic('arrow', 18)),
    h('span', { class: 't-drop', 'aria-hidden': 'true' }, ic('upload', 26), h('b', {}, 'Rilascia qui'), h('span', {}, 'per aprirlo con ' + t.title)),
  );
  dropOpens(card, id);
  return card;
}

/* ---------- professione e animazioni: chiesti solo al primo avvio, si cambiano dal menu ☰ ----------
   La professione mette in cima gli strumenti di quel lavoro e riordina le categorie; nessuno strumento sparisce. */
const UNIVERSAL = ['comprimi', 'unisci', 'dividi', 'modifica', 'immagini', 'word', 'ocr', 'conta'];

/* le schede degli strumenti in home: prima i preferiti, poi gli altri gruppi (senza ripetere i preferiti) */
function homeTools() {
  const favs = typeof Favs !== 'undefined' ? Favs.list() : [];
  const grid = ids =>
    h(
      'div',
      { class: 'tools' + (ids.length === 6 ? ' c3' : '') + (ids.length === 1 ? ' solo' : '') },
      ids.map(id => starWrap(toolCard(id), id)),
    );
  const out = [h('div', { class: 'home-sub' }, h('span', {}, favs.length ? 'I tuoi strumenti' : 'Oppure parti da uno strumento'))];
  if (favs.length)
    out.push(
      h(
        'section',
        { class: 'tool-group favs' },
        h(
          'div',
          { class: 'group-t' },
          h('h2', { class: 'group-h' }, ic('star', 15), 'Preferiti'),
          h('span', { class: 'group-sub' }, 'Tocca la stellina per toglierli'),
        ),
        grid(favs),
      ),
    );
  else
    out.push(
      h(
        'p',
        { class: 'fav-hint' },
        ic('star-o', 15),
        h(
          'span',
          {},
          'Tocca la ',
          h('b', {}, 'stellina'),
          ' in alto su una scheda: quello strumento va tra i preferiti, sempre in cima qui, nella barra e nella ricerca.',
        ),
      ),
    );
  GROUPS.forEach(([label, ids, sub]) => {
    const rest = ids.filter(id => !favs.includes(id));
    if (!rest.length) return;
    out.push(
      h(
        'section',
        { class: 'tool-group' + (label === FISCAL_GROUP ? ' fiscal' : '') },
        h(
          'div',
          { class: 'group-t' },
          h('h2', { class: 'group-h' }, label === FISCAL_GROUP ? ic('seal', 15) : null, label),
          sub ? h('span', { class: 'group-sub' }, sub) : null,
        ),
        grid(rest),
      ),
    );
  });
  return out;
}
