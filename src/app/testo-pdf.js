import { PDFLib } from './librerie.js';
import { applyBlocks } from './testo-pdf/blocchi.js';
import { MAC, STDENC, WIN, glyphUni, makeFont, parseContent, parseTT } from './testo-pdf/contenuto.js';
import { applyEdits, collectUsage, interpret, matchLine, pageContent, pageFonts } from './testo-pdf/righe.js';
import { cropPage, removeInside, removeLines, removeText } from './testo-pdf/tabelle-ritaglio.js';

/* file360 · motore del testo PDF (PT): arriva con gli strumenti */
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
  removeInside,
  removeText,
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
