import { pdfSafe } from '../../app/avvio.js';
import { PDFLib } from '../../app/librerie.js';
/* Commenti: l'aspetto di un'annotazione (/AP), così si vede uguale in ogni programma. Si disegna com'è la pagina a schermo
   (x a destra, y in giù, in punti): su una pagina girata lo raddrizza la matrice del modulo */
const n2 = v => +v.toFixed(2);
const rad = { 0: [1, 0, 0, 1], 90: [0, 1, -1, 0], 180: [-1, 0, 0, -1], 270: [0, -1, 1, 0] };

export const esadecimale = c => {
  const n = parseInt(String(c).replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
// colore di un'annotazione (1, 3 o 4 numeri da 0 a 1) in rosso, verde e blu; null se non c'è
export const inRgb = l =>
  !l?.length ? null : l.length === 1 ? [l[0], l[0], l[0]] : l.length === 4 ? l.slice(0, 3).map(v => (1 - v) * (1 - l[3])) : l.slice(0, 3);
export const inEsadecimale = l =>
  '#' +
  l
    .map(v =>
      Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

export function modulo(ctx, w, h, rot, ops, res = {}) {
  return ctx.register(
    ctx.stream(ops, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, n2(w), n2(h)],
      ...(rot ? { Matrix: [...rad[rot], 0, 0] } : {}),
      Resources: ctx.obj(res),
    }),
  );
}
export const NOTA = [
  '1 4 18 15 re B 0.25 0.2 0.1 rg 4 13 12 1.2 re f 4 10 12 1.2 re f 4 7 8 1.2 re f 5 4 m 5 0.5 l 9 4 l f',
  '0.25 0.2 0.1 RG 0.8 w',
];

// il testo a capo dentro il riquadro, misurato con Helvetica; chi va a capo da sé con Invio resta com'è
export function righe(measure, testo, largo, size) {
  const out = [];
  for (const pezzo of pdfSafe(measure, testo || '').split(/\r\n?|\n/)) {
    let cur = '';
    for (const wd of pezzo.split(/\s+/)) {
      const t = cur ? cur + ' ' + wd : wd;
      if (measure.widthOfTextAtSize(t, size) > largo && cur) {
        out.push(cur);
        cur = wd;
      } else cur = t;
    }
    out.push(cur);
  }
  while (out.length && !out.at(-1)) out.pop();
  return out;
}
export const alto = (n, size) => 8 + n * size * 1.227;

// un testo scritto sulla pagina: riquadro (fondo e bordo se ci sono) e righe
export function testoSuPagina(ctx, helv, { w, h, rot = 0, righe: l, size, colore, fondo, bordo, spesso = 1 }) {
  const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'),
    c = v => v.map(n2).join(' '),
    s = spesso / 2;
  const riquadro =
    (fondo ? `${c(fondo)} rg ` : '') +
    (bordo && spesso ? `${c(bordo)} RG ${n2(spesso)} w ` : '') +
    (fondo || (bordo && spesso) ? `${n2(s)} ${n2(s)} ${n2(w - spesso)} ${n2(h - spesso)} re ${fondo ? (bordo && spesso ? 'B' : 'f') : 'S'} ` : '');
  const txt = l.map((r, k) => `BT /Helv ${n2(size)} Tf ${c(colore)} rg 4 ${n2(h - 4 - size - k * size * 1.227)} Td (${esc(r)}) Tj ET`).join(' ');
  return modulo(ctx, w, h, rot, riquadro + txt, { Font: ctx.obj({ Helv: helv }) });
}
export const carattere = ctx => ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));

export const pdfDate = d => {
  const p = n => String(n).padStart(2, '0');
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
export const testoPdf = s => PDFLib.PDFHexString.fromText(s);
// un nome che resta suo anche fra due salvataggi: serve a ritrovare il commento
export const nomeNuovo = () => 'file360-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
