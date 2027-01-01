import { clamp } from './avvio.js';
import { copertina, cropImages, fromOcr } from './docx-out/da-ocr.js';
import { dedupe, fontInfo, fragmentBands, fromPdfPage } from './docx-out/da-pdf.js';
import { layoutPage, spezzata } from './docx-out/paragrafi.js';
import { build } from './docx-out/scrittura.js';
import { ImgKit } from './imgkit.js';
import { OCRFix } from './ocr-regioni.js';
import { TextStyle } from './text-style.js';
/* DocxOut: scrittura dei documenti Word */
/* =====================================================================
   Documento Word (.docx) dal testo riconosciuto (OCR) o dal testo del PDF:
   paragrafi, allineamento, rientri, elenchi, formattazione misurata parola per parola
   (carattere, dimensione, grassetto, corsivo, sottolineato, barrato, colore, evidenziazione),
   tabelle vere (anche con celle unite e sfondi), immagini separate (loghi, firme, timbri).
   Unità interne: punti tipografici, pagina "dritta" con origine in alto a sinistra.
   ===================================================================== */
export const esc = s =>
  String(s)
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
export const median = a => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
export const pct = (a, p) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
};
export const BULLET = /^[•·▪■□◦○●✓✔√➢❖\-–—*>»]$/;
export const h_canvas = (w, hh) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = hh;
  return c;
};
/* larghezza naturale di un testo nel carattere del Word (pt): per far stare le righe come nell'originale */
const FONT_STACK = f =>
  /times/i.test(f)
    ? '"Times New Roman", Times, "Liberation Serif", Tinos, serif'
    : /courier/i.test(f)
      ? '"Courier New", Courier, "Liberation Mono", Cousine, monospace'
      : /calibri/i.test(f)
        ? 'Calibri, Carlito, sans-serif'
        : /cambria/i.test(f)
          ? 'Cambria, Caladea, serif'
          : /arial|helvetica/i.test(f)
            ? 'Arial, Helvetica, "Liberation Sans", Arimo, sans-serif'
            : `"${f}", Arial, "Liberation Sans", sans-serif`;
let _mc = null;
// larghezza dell'inchiostro (senza gli spazi laterali delle lettere): si confronta con il riquadro delle parole scansionate
export const inkW = (t, font, size, b, i) => {
  _mc ||= h_canvas(8, 8).getContext('2d');
  _mc.font = `${i ? 'italic ' : ''}${b ? 'bold ' : ''}100px ${FONT_STACK(font || 'Arial')}`;
  const m = _mc.measureText(t);
  const w = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || 0);
  return ((w > 0 ? w : m.width) * size) / 100;
};
export const textW = (t, font, size, b, i) => {
  _mc ||= h_canvas(8, 8).getContext('2d');
  _mc.font = `${i ? 'italic ' : ''}${b ? 'bold ' : ''}100px ${FONT_STACK(font || 'Arial')}`;
  return (_mc.measureText(t).width * size) / 100;
};
export const capOf = f => (/times|georgia|garamond|book|cambria/i.test(f || '') ? 0.66 : /courier/i.test(f || '') ? 0.57 : 0.72);
// zero letto «@», «O» o «Ø» dentro un numero (protocolli, date, importi): solo nei pezzi fatti quasi tutti di cifre, mai negli indirizzi e-mail
// (la lettera di controllo di un IBAN può essere davvero una O: «IT97O02008…», «IT97 O020»; prima = la parola precedente)
export const fixDigits = (t, prima = '') =>
  /\p{L}@|@\p{L}|www\.|\.(it|com|eu|org)\b/iu.test(t) || /^IT\d{2}O\d{9,}/.test(t) || (/^O\d{3}$/.test(t) && /^IT\d{2}$/.test(prima))
    ? t
    : t
        .replace(/#+(?=\s*[€$£]|\s*\d)|(?<=[€$£])#+/g, '') // «Max #€.2.500,00»: il cancelletto accanto alla valuta o alle cifre è sporco
        .replace(/[0-9@OØ]{2,}/g, m => ((m.match(/\d/g) || []).length >= Math.max(2, m.length / 2) ? m.replace(/[@OØ]/g, '0') : m))
        .replace(/(?<=\d)o(?=\d)/g, '0');
/* righe di Tesseract con il testo verticale (la linea di base va in su o in giù) */
export const isVertLine = l => {
  const b = l.bbox,
    bl = l.baseline;
  if (!b) return false;
  return (
    !!(bl && Math.abs(bl.y1 - bl.y0) > 2 * Math.abs(bl.x1 - bl.x0) && b.y1 - b.y0 > 1.5 * (b.x1 - b.x0)) ||
    (l.block?.blocktype === 'VERTICAL_TEXT' && b.y1 - b.y0 > 2 * (b.x1 - b.x0))
  );
};

/* ---------- immagini: zone con inchiostro che non è testo ---------- */
export function imageRegions(gray, W, H, s, textBoxes, thr = 200) {
  const cell = Math.max(2, Math.round(3 * s)); // griglia di 3 pt
  const gw = Math.ceil(W / cell),
    gh = Math.ceil(H / cell);
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) mask[i] = gray[i] < thr ? 1 : 0;
  for (const b of textBoxes) {
    const m = b.exact ? 0 : 2 + Math.round((b.y1 - b.y0) * 0.08);
    const x0 = clamp(Math.floor(b.x0) - m, 0, W),
      x1 = clamp(Math.ceil(b.x1) + m, 0, W),
      y0 = clamp(Math.floor(b.y0) - m, 0, H),
      y1 = clamp(Math.ceil(b.y1) + m, 0, H);
    for (let y = y0; y < y1; y++) mask.fill(0, y * W + x0, y * W + x1);
  }
  const g = new Uint16Array(gw * gh);
  for (let y = 0; y < H; y++) {
    const gy = (y / cell) | 0,
      o = y * W;
    for (let x = 0; x < W; x++) if (mask[o + x]) g[gy * gw + ((x / cell) | 0)]++;
  }
  const on = new Uint8Array(gw * gh),
    minInk = Math.max(3, cell * cell * 0.05);
  for (let i = 0; i < gw * gh; i++) on[i] = g[i] >= minInk ? 1 : 0;
  // righe di testo non riconosciute (lunghe strisce basse): non sono immagini e non devono unire timbri e firme lontani
  for (let y = 0; y < gh; y++) {
    let x = 0;
    while (x < gw) {
      if (!on[y * gw + x]) {
        x++;
        continue;
      }
      let x1 = x,
        gap = 0,
        n = 0;
      while (x1 < gw && gap <= 2) {
        if (on[y * gw + x1]) {
          gap = 0;
          n++;
        } else gap++;
        x1++;
      }
      x1 -= gap;
      if ((x1 - x) * cell > W * 0.35 && n > (x1 - x) * 0.55) {
        const fill = yy => {
          if (yy < 0 || yy >= gh) return 0;
          let k = 0;
          for (let xx = x; xx < x1; xx++) k += on[yy * gw + xx];
          return k / (x1 - x);
        };
        let t = y;
        while (t > 0 && fill(t - 1) > 0.5) t--;
        let b = y;
        while (b < gh - 1 && fill(b + 1) > 0.5) b++;
        if ((b - t + 1) * cell <= 22 * s) for (let yy = t; yy <= b; yy++) on.fill(0, yy * gw + x, yy * gw + x1);
      }
      x = x1 + 1;
    }
  }
  // linee verticali sottili e lunghe (righe dello scanner, filetti): non sono immagini e non devono incollare timbri, scritte e indirizzi vicini.
  // Si tolgono solo le celle «strette» (inchiostro largo al più due celle): dove la linea attraversa un timbro, il timbro resta intero
  {
    const thin = new Uint8Array(gw * gh),
      minRun = Math.max(12, Math.round((90 * s) / cell));
    for (let y = 0; y < gh; y++)
      for (let x = 0, o = y * gw; x < gw; x++) {
        if (!on[o + x]) continue;
        let a = x,
          b = x;
        while (a > 0 && on[o + a - 1]) a--;
        while (b < gw - 1 && on[o + b + 1]) b++;
        if (b - a <= 1) thin[o + x] = 1;
      }
    const t = (x, y) => thin[y * gw + x] || (x > 0 && thin[y * gw + x - 1]) || (x < gw - 1 && thin[y * gw + x + 1]);
    for (let x = 0; x < gw; x++) {
      let y = 0;
      while (y < gh) {
        if (!t(x, y)) {
          y++;
          continue;
        }
        let y1 = y,
          gap = 0;
        while (y1 < gh && gap <= 1) {
          if (t(x, y1)) gap = 0;
          else gap++;
          y1++;
        }
        y1 -= gap;
        if (y1 - y >= minRun)
          for (let yy = y; yy < y1; yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++) if (thin[yy * gw + xx]) on[yy * gw + xx] = 0;
        y = y1 + 1;
      }
    }
  }
  const dil = new Uint8Array(gw * gh);
  const R = 2; // ~6 pt
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++)
      if (on[y * gw + x])
        for (let dy = -R; dy <= R; dy++)
          for (let dx = -R; dx <= R; dx++) {
            const yy = y + dy,
              xx = x + dx;
            if (yy >= 0 && xx >= 0 && yy < gh && xx < gw) dil[yy * gw + xx] = 1;
          }
  const lab = new Int32Array(gw * gh);
  const out = [];
  for (let i = 0; i < gw * gh; i++) {
    if (!dil[i] || lab[i]) continue;
    const st = [i];
    lab[i] = 1;
    let x0 = gw,
      y0 = gh,
      x1 = 0,
      y1 = 0,
      ink = 0;
    while (st.length) {
      const p = st.pop(),
        x = p % gw,
        y = (p - x) / gw;
      if (on[p]) {
        ink += g[p];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      for (const q of [p - 1, p + 1, p - gw, p + gw]) {
        if (q < 0 || q >= gw * gh) continue;
        if ((q % gw) - x > 1 || x - (q % gw) > 1) continue;
        if (dil[q] && !lab[q]) {
          lab[q] = 1;
          st.push(q);
        }
      }
    }
    if (x1 < x0) continue;
    const r = { x0: x0 * cell, y0: y0 * cell, x1: Math.min(W, (x1 + 1) * cell), y1: Math.min(H, (y1 + 1) * cell), ink };
    const wPt = (r.x1 - r.x0) / s,
      hPt = (r.y1 - r.y0) / s;
    // segni piccoli ma compatti (crocette, spunte): restano immagini; linee, puntini e sporco no
    const mark = wPt >= 6 && hPt >= 6 && wPt <= 40 && hPt <= 40 && wPt / hPt < 3 && hPt / wPt < 3 && ink >= 12 * s * s;
    if (!mark && (hPt < 9 || wPt < 14)) continue;
    if (!mark && wPt * hPt < 500) continue;
    if (ink < (r.x1 - r.x0) * (r.y1 - r.y0) * 0.004) continue;
    out.push(r);
  }
  return out;
}
/* che cos'è un'immagine ritagliata? (nome nel Word: aiuta a ritrovarla nel riquadro di selezione) */
export const DOC_ID = 'Copia del documento';
export function classify(r, s, page, gray, W) {
  const w = (r.x1 - r.x0) / s,
    h = (r.y1 - r.y0) / s,
    ar = w / h;
  if (r.kind === DOC_ID) return r.kind;
  // timbro: forma quasi rotonda con inchiostro sul bordo e centro più chiaro
  if (ar > 0.75 && ar < 1.35 && w > 40 && w < 170 && gray) {
    let edge = 0,
      centre = 0,
      ne = 0,
      nc = 0;
    const cx = (r.x0 + r.x1) / 2,
      cy = (r.y0 + r.y1) / 2,
      rx = (r.x1 - r.x0) / 2,
      ry = (r.y1 - r.y0) / 2;
    for (let y = r.y0; y < r.y1; y += 2)
      for (let x = r.x0; x < r.x1; x += 2) {
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry),
          ink = gray[y * W + x] < 150;
        if (d > 0.78 && d < 1.0) {
          ne++;
          edge += ink;
        } else if (d < 0.55) {
          nc++;
          centre += ink;
        }
      }
    if (ne && nc && edge / ne > 0.06 && edge / ne > (centre / nc) * 1.3) return 'Timbro';
  }
  if (r.y0 / s < 140 && page === 0 && w > 120) return 'Intestazione';
  if (r.kind) return r.kind;
  if (r.margin) return 'Sigla a margine';
  if (ar > 1.6 && h < 90) return 'Firma';
  return 'Immagine';
}

/* tabelle (griglie di linee) e righe saltate dall'OCR: in imgkit.js, eseguibili anche in un worker */
export const detectTables = (...x) => ImgKit.detectTables(...x),
  missedBands = (...x) => ImgKit.missedBands(...x);
/* assegna le parole (px) alle celle; restituisce le parole rimaste fuori dalle tabelle */
/* tabella che contiene il punto (rettangolo vero t.bbox, anche se la griglia è storta) e cella che lo contiene
     (punto riportato nel rettangolo di riferimento con l'inclinazione della tabella) */
export const tableAt = (tables, x, y, m = 2) =>
  tables.find(t => {
    const b = t.bbox || t;
    return x > b.x0 - m && x < b.x1 + m && y > b.y0 - m && y < b.y1 + m;
  });
export const unskew = (t, x, y) => {
  const k = t.skew;
  return k ? [x - k.v * (y - k.cy), y - k.h * (x - k.cx)] : [x, y];
};
export const cellAt = (t, x, y) => {
  const [ux, uy] = unskew(t, x, y);
  return t.cells.find(c => ux >= c.x0 && ux < c.x1 && uy >= c.y0 && uy < c.y1);
};
/* qualità di una lettura (per scegliere fra parole della pagina e rilettura della cella): lettere di parole vere o numeri, pesate
     con la sicurezza; le parole incerte che non sono nel lessico tolgono punti */
function readQuality(ws) {
  let q = 0;
  for (const w of ws) {
    const c = String(w.t || '').replace(/^[^\p{L}\p{N}€]+|[^\p{L}\p{N}%€]+$/gu, '');
    if (!c) {
      q -= 0.5;
      continue;
    }
    const num = /^[€]?\d[\d.,/%-]*$/.test(c),
      word = typeof OCRFix !== 'undefined' && OCRFix.isWord && /^\p{L}[\p{L}'’]*$/u.test(c) && OCRFix.isWord(c);
    const conf = w.conf ?? 80;
    if (num || word) q += c.length * clamp((conf + 20) / 100, 0.3, 1);
    else q -= c.length * (conf < 60 ? 1 : conf < 85 ? 0.4 : 0.1);
  }
  return q;
}
/* parole della rilettura di una cella (ocrTableCells: righe con le parole in px) con lo stile della parola della pagina più vicina */
function rereadWords(C, pageWords, s, tabSize) {
  const out = [];
  for (const l of C.lines || []) {
    if (l.mark) continue;
    const ws = (l.words || []).filter(w => !w.mark && String(w.t || '').trim());
    if (!ws.length) continue;
    const bots = ws.filter(w => /[\p{L}\p{N}]/u.test(w.t)).map(w => w.y1);
    const base = bots.length ? pct(bots, 0.25) : l.bbox.y1;
    for (const w of ws) {
      let best = null,
        bd = Infinity;
      for (const o of pageWords) {
        const d = Math.hypot((o.x0 + o.x1 - w.x0 - w.x1) / 2, (o.y0 + o.y1 - w.y0 - w.y1) / 2);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      const st = best && bd < (w.y1 - w.y0) * 3 ? best : {};
      out.push({
        t: fixDigits(String(w.t).trim(), ws[ws.indexOf(w) - 1]?.t),
        x0: w.x0,
        x1: w.x1,
        y0: w.y0,
        y1: w.y1,
        conf: w.conf ?? 80,
        base,
        b: st.b,
        i: st.i,
        u: st.u,
        st: st.st,
        color: st.color,
        hl: st.hl,
        font: st.font,
        lm: st.lm,
        lsize: st.lsize || tabSize || (l.bbox.y1 - l.bbox.y0) / s / 1.15,
        reread: true,
      });
    }
  }
  return out;
}
/* la cella va riletta da sola? Solo se la lettura della pagina lì è incerta: parole poco sicure o fuori lessico, segni strani,
     letture sovrapposte (le celle lette bene non costano niente) */
function cellNeedsReread(c, words) {
  const q = c.quad || [
    [c.x0, c.y0],
    [c.x1, c.y0],
    [c.x1, c.y1],
    [c.x0, c.y1],
  ];
  const X0 = Math.min(q[0][0], q[3][0]),
    X1 = Math.max(q[1][0], q[2][0]),
    Y0 = Math.min(q[0][1], q[1][1]),
    Y1 = Math.max(q[2][1], q[3][1]);
  const ws = words
    .filter(w => w.bbox && (w.text || '').trim())
    .filter(w => {
      const cx = (w.bbox.x0 + w.bbox.x1) / 2,
        cy = (w.bbox.y0 + w.bbox.y1) / 2;
      return cx > X0 && cx < X1 && cy > Y0 && cy < Y1;
    });
  for (const w of ws) {
    const t = w.text.trim(),
      c2 = t.replace(/^[^\p{L}\p{N}€]+|[^\p{L}\p{N}%€]+$/gu, '');
    if ((w.confidence ?? 0) < 85 || !c2 || /[#|¦_~^{}\[\]<>]/.test(t)) return true;
    if (/^\p{L}[\p{L}'’]*$/u.test(c2) && c2.length > 2 && typeof OCRFix !== 'undefined' && OCRFix.isWord && !OCRFix.isWord(c2)) return true;
  }
  for (let i = 0; i < ws.length; i++)
    for (let j = i + 1; j < ws.length; j++) {
      const A = ws[i].bbox,
        B = ws[j].bbox;
      if (Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) > 2 && Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) > 2) return true;
    }
  return false;
}
export function fillTables(tables, lines, s, img, rgba, { marks = false, cellText = null, skip = [] } = {}) {
  if (!tables.length) return lines;
  const tol = 3 * s;
  const out = [];
  for (const t of tables)
    for (const c of t.cells) {
      c.words = [];
      c.markBoxes = [];
      c.marks2 = null;
      c.reread = false;
    }
  for (const l of lines) {
    const keep = [];
    for (const w of l.words) {
      const cx = (w.x0 + w.x1) / 2,
        cy = (w.y0 + w.y1) / 2;
      const t = tableAt(tables, cx, cy);
      if (!t) {
        keep.push(w);
        continue;
      }
      const [ux, uy] = unskew(t, cx, cy);
      // sporco sulle linee della griglia: | I l [ ] _
      if (/^[|Il1\[\]_—–\-:;.,'"`]+$/.test(w.t) && (t.xs.some(x => Math.abs(x - ux) < tol + (w.x1 - w.x0) / 2) || t.ys.some(y => Math.abs(y - uy) < tol)))
        continue;
      const c = t.cells.find(c => ux >= c.x0 && ux < c.x1 && uy >= c.y0 && uy < c.y1);
      if (c) c.words.push({ ...w, base: l.baseM ?? l.base, lsize: l.sizeM ?? l.size ?? (l.sizePx ? l.sizePx / s : 10) });
    }
    if (keep.length) out.push({ ...l, words: keep, x0: Math.min(...keep.map(w => w.x0)), x1: Math.max(...keep.map(w => w.x1)) });
  }
  for (const t of tables) {
    // la stessa tabella riletta cella per cella (se c'è): stessa griglia, stesse celle
    const B = t.bbox || t,
      iou = (a, b) => {
        const iw = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0),
          ih = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        return iw > 0 && ih > 0 ? (iw * ih) / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - iw * ih) : 0;
      };
    const T = (cellText || []).find(o => o.R === t.R && o.C === t.C && iou(o.bbox || o, B) > 0.8);
    const tabSize = median(t.cells.flatMap(c => c.words.map(w => w.lsize).filter(Boolean)));
    for (const c of t.cells) {
      c.fill = img ? TextStyle.fillOf(img, rgba, c.x0 + tol, c.y0 + tol, c.x1 - tol, c.y1 - tol) : null;
      // rilettura della cella da sola contro parole della pagina: si tiene la lettura migliore (sicurezza + lessico)
      const Cc = T && T.cells.find(o => o.r0 === c.r0 && o.c0 === c.c0 && o.r1 === c.r1 && o.c1 === c.c1);
      if (Cc && Cc.lines && !Cc.skipped) {
        // (la rilettura non riporta la scrittura a mano che l'analisi della pagina ha già tolto)
        const rw = rereadWords(Cc, c.words, s, tabSize).filter(w => {
          const cx = (w.x0 + w.x1) / 2,
            cy = (w.y0 + w.y1) / 2;
          if (!skip.some(b => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1)) return true;
          // in una zona a mano resta solo ciò che anche la lettura della pagina (già ripulita dalla mano) ha letto lì
          const n = s2 =>
            String(s2 || '')
              .toLowerCase()
              .replace(/[^\p{L}\p{N}]/gu, '');
          return c.words.some(o => n(o.t) === n(w.t) && Math.min(o.x1, w.x1) > Math.max(o.x0, w.x0) && Math.min(o.y1, w.y1) > Math.max(o.y0, w.y0));
        });
        if (readQuality(rw) >= readQuality(c.words) - 0.5) {
          c.words = rw;
          c.reread = true;
          c.markBoxes.push(...(Cc.marks || []).map(m => ({ ...m, exact: true })));
        }
      }
      // primo «pezzo» corto della cella, senza minuscole né cifre, attaccato al bordo sinistro: è il filetto della cella letto come lettere
      if (marks && c.words.length >= 2) {
        const first = [...c.words].sort((a, b) => a.base - b.base || a.x0 - b.x0)[0],
          t0 = String(first.t || '').trim();
        if (/^[^\p{Ll}\d]{1,4}$/u.test(t0) && !/^[IVX]+[.)]?$/.test(t0) && (first.conf ?? 0) < 80 && first.x0 - c.x0 < (first.y1 - first.y0) * 1.2)
          c.words = c.words.filter(w => w !== first);
      }
      // segni a mano nella cella (crocette, spunte, sigle): mai testo; le loro posizioni diventano piccole immagini nella cella
      if (!c.reread && marks && img && ImgKit.cellMarks) {
        const mk = ImgKit.cellMarks(img.g, img.w, img.h, s, c, c.words);
        if (mk.words.size) c.words = c.words.filter((w, i) => !mk.words.has(i));
        c.markBoxes.push(...mk.marks.map(m => ({ ...m, exact: true })));
      }
      // righe di testo nella cella
      const ws = c.words.sort((a, b) => a.base - b.base || a.x0 - b.x0);
      const rows = [];
      for (const w of ws) {
        const r = rows.find(r => Math.abs(r.base - w.base) < (w.y1 - w.y0) * 0.5);
        if (r) r.words.push(w);
        else rows.push({ base: w.base, words: [w] });
      }
      rows.forEach(r => r.words.sort((a, b) => a.x0 - b.x0));
      c.rows = rows;
    }
  }
  return out;
}

export const DocxOut = {
  build,
  cellNeedsReread,
  copertina,
  fromOcr,
  fromPdfPage,
  cropImages,
  layoutPage,
  missedBands,
  fragmentBands,
  dedupe,
  detectTables,
  fontInfo,
  spezzata,
};
