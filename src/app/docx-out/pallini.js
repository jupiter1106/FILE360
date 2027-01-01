import { pdfjsLib } from '../librerie.js';
/* DocxOut: i segni di elenco disegnati
   I browser, e molti programmi di impaginazione, non scrivono il pallino di un elenco: lo disegnano, come un cerchietto, un quadratino o
   un'immagine minuscola. Nel testo della pagina non c'è, e l'elenco diventava una fila di capoversi. Qui il disegno torna un segno. */

// un tracciato → i suoi pezzi: [{ q: [x0, y0, x1, y1], tondo }] (un tracciato solo può portare tutti i pallini della pagina)
function pezzi([passi, n] = [], O) {
  if (!passi || passi.length > 400) return null;
  const QUANTI = { [O.moveTo]: 2, [O.lineTo]: 2, [O.curveTo]: 6, [O.curveTo2]: 4, [O.curveTo3]: 4, [O.rectangle]: 4 },
    out = [];
  let i = 0,
    p = null;
  for (const passo of passi) {
    const v = n.slice(i, (i += QUANTI[passo] || 0));
    if (passo === O.rectangle) {
      out.push({ q: [Math.min(v[0], v[0] + v[2]), Math.min(v[1], v[1] + v[3]), Math.max(v[0], v[0] + v[2]), Math.max(v[1], v[1] + v[3])], tondo: false });
      p = null;
      continue;
    }
    if (passo === O.moveTo || !p) out.push((p = { q: [Infinity, Infinity, -Infinity, -Infinity], tondo: false }));
    if (v.length > 2) p.tondo = true;
    for (let k = 0; k < v.length; k += 2) {
      p.q[0] = Math.min(p.q[0], v[k]);
      p.q[1] = Math.min(p.q[1], v[k + 1]);
      p.q[2] = Math.max(p.q[2], v[k]);
      p.q[3] = Math.max(p.q[3], v[k + 1]);
    }
  }
  return out;
}
// i disegni piccoli e quadrati della pagina: [{ t, x0, x1, y0, y1 }], in punti
function segniPiccoli(ops, vp) {
  const O = pdfjsLib.OPS,
    U = pdfjsLib.Util,
    IMG = new Set([O.paintImageXObject, O.paintJpegXObject, O.paintInlineImageXObject, O.paintImageMaskXObject].filter(v => v !== undefined)),
    PIENO = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]),
    VUOTO = new Set([O.stroke, O.closeStroke]),
    pila = [],
    out = [];
  let m = vp.transform,
    bianco = false,
    traccia = null;
  const metti = (q, t) => {
    const [x0, y0, x1, y1] = U.getAxialAlignedBoundingBox(q, m),
      w = x1 - x0,
      h = y1 - y0;
    if (w >= 1.4 && h >= 1.4 && w <= 12 && h <= 12 && w / h > 0.72 && w / h < 1.4) out.push({ t, x0, x1, y0, y1 });
  };
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === O.save) pila.push([m, bianco]);
    else if (fn === O.restore || fn === O.paintFormXObjectEnd) [m, bianco] = pila.pop() || [m, bianco];
    else if (fn === O.transform) m = U.transform(m, a);
    else if (fn === O.paintFormXObjectBegin) {
      pila.push([m, bianco]);
      if (a?.[0]) m = U.transform(m, a[0]);
    } else if (fn === O.setFillRGBColor) bianco = Math.min(a[0], a[1], a[2]) > 235;
    else if (IMG.has(fn)) metti([0, 0, 1, 1], '•');
    else if (fn === O.constructPath) {
      traccia = pezzi(a, O);
    } else if (traccia && (PIENO.has(fn) || VUOTO.has(fn))) {
      for (const { q, tondo } of traccia) {
        if (PIENO.has(fn)) bianco || metti(q, tondo ? '•' : '▪');
        else if (tondo) metti(q, '○'); // un quadratino vuoto è la casella di un modulo
      }
      traccia = null;
    }
  });
  return out;
}

/* mette i segni disegnati davanti alle parole che introducono. Ne servono almeno due uguali nella pagina: uno solo può essere un fregio */
export function pallini(lines, ops, vp) {
  const trovati = [];
  for (const s of segniPiccoli(ops, vp)) {
    const alto = s.y1 - s.y0,
      c = (s.y0 + s.y1) / 2;
    for (const l of lines) {
      if (alto > l.size * 0.62 || c < l.base - l.size * 0.72 || c > l.base + l.size * 0.02) continue;
      const k = l.words.findIndex(w => w.x0 >= s.x1 - 0.5);
      if (k < 0) continue;
      const via = l.words[k].x0 - s.x1,
        prima = l.words[k - 1];
      if (via < l.size * 0.12 || via > l.size * 2.6 || (prima && s.x0 - prima.x1 < l.size * 0.8)) continue;
      trovati.push({ s, l, w: l.words[k], alto });
      break;
    }
  }
  for (const { s, l, w, alto } of trovati) {
    if (!trovati.some(o => o.s !== s && o.s.t === s.t && Math.abs(o.alto - alto) < 0.4)) continue;
    const k = l.words.indexOf(w);
    if (/^[•▪○]$/.test(l.words[k - 1]?.t || '')) continue;
    l.words.splice(k, 0, { t: s.t, x0: s.x0, x1: s.x1, base: w.base, u: false, b: false, i: false, font: null, size: w.size, ...(!k && { bullet: true }) });
    l.x0 = Math.min(l.x0, s.x0);
  }
}
