import { correggiOcrCodici } from './attrezzi-pdf.js';
import { pdfSafe } from './avvio.js';
import { PAG_FAM, PAG_FAM_NOME, SOGLIA_CONTANTI, T_DOC, T_DOC_BREVE, T_NATURA, T_PAG, dt, dtDash, dtFile, eur, nf, price, qty } from './fatture-kit/codici.js';
import { controparte, esplodi, nomeControparte, nomeFile, nomiUnivoci, pulisci, serialeData } from './fatture-kit/excel.js';
import { P_BRAND, renderMinisteriale, stile } from './fatture-kit/layout-ministeriale.js';
import { renderStandard } from './fatture-kit/layout-standard.js';
import { finalize, metodoBreve, metodoPagamento, metodoTitolo, pagChip, parseFatture } from './fatture-kit/parser.js';
import { estraiDocumento, leggiPdfLayout, pdfGruppi, pdfRighe, pdfVerifica } from './fatture-kit/pdf-lettura.js';
import { carveXml, estraiCms, zipCreate, zipRead } from './fatture-kit/zip-file.js';
import { aggiungiStile } from './fondamenta.js';
import { PDFLib, PDF_PORT_READY, PDF_SHARED_WORKER, PdfJs, librerie, pdfjsLib } from './librerie.js';
import { Brand } from './marchio.js';
import { makeOcrWorker, ocrRecognizePage } from './ocr-motore.js';
import { OCRPrep } from './ocr-preparazione.js';
import STILE_DEL_MODULO from '../stile/moduli/app-fatture-kit.css';
aggiungiStile(STILE_DEL_MODULO, 'app-fatture-kit');
/* =====================================================================
   FattureKit — il motore di «Fatture XML» v2.5 integrato in file360.
   File generato da tools/make_fatture_engine.py: non modificarlo a mano.
   Lettura (XML, P7M anche a lunghezza indefinita, ZIP, PDF nel layout del
   foglio di stile o con l'XML incorporato), tabelle dei codici, layout
   Standard (fedele al foglio di stile dell'Agenzia) ed Esteso, nomi dei file,
   esplosione in righe di prestazione. Il layout Esteso esce con il marchio di
   Officina (Manrope, colori, intestazione) grazie a BrandPDF.
   ===================================================================== */
/* =========================================================================
     1. MOTORE PDF — scrittura nativa, font base14, codifica WinAnsi
     ========================================================================= */
export const MM = 72 / 25.4;
const fmt = n => (Math.round(n * 100) / 100).toString();

const W_REG = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584,
  556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278,
  469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260,
  334, 584,
];
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584,
  611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333,
  584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280,
  389, 584,
];

const W_EXTRA = {
  128: 556,
  130: 222,
  131: 556,
  132: 333,
  133: 1000,
  134: 556,
  135: 556,
  136: 333,
  137: 1000,
  138: 667,
  139: 333,
  140: 1000,
  142: 611,
  145: 222,
  146: 222,
  147: 333,
  148: 333,
  149: 350,
  150: 556,
  151: 1000,
  152: 333,
  153: 1000,
  154: 500,
  155: 333,
  156: 889,
  158: 500,
  159: 667,
  160: 278,
  161: 333,
  162: 556,
  163: 556,
  164: 556,
  165: 556,
  166: 260,
  167: 556,
  168: 333,
  169: 737,
  170: 370,
  171: 556,
  172: 584,
  173: 333,
  174: 737,
  175: 333,
  176: 400,
  177: 584,
  178: 333,
  179: 333,
  180: 333,
  181: 556,
  182: 537,
  183: 278,
  184: 333,
  185: 333,
  186: 365,
  187: 556,
  188: 834,
  189: 834,
  190: 834,
  191: 611,
  198: 1000,
  199: 722,
  208: 722,
  209: 722,
  215: 584,
  216: 778,
  221: 667,
  222: 667,
  223: 611,
  230: 889,
  231: 500,
  240: 556,
  241: 556,
  247: 584,
  248: 556,
  253: 500,
  254: 556,
  255: 500,
};
for (let c = 192; c <= 197; c++) W_EXTRA[c] = 667;
for (let c = 200; c <= 203; c++) W_EXTRA[c] = 667;
for (let c = 204; c <= 207; c++) W_EXTRA[c] = 278;
for (let c = 210; c <= 214; c++) W_EXTRA[c] = 778;
for (let c = 217; c <= 220; c++) W_EXTRA[c] = 722;
for (let c = 224; c <= 229; c++) W_EXTRA[c] = 556;
for (let c = 232; c <= 235; c++) W_EXTRA[c] = 556;
for (let c = 236; c <= 239; c++) W_EXTRA[c] = 278;
for (let c = 242; c <= 246; c++) W_EXTRA[c] = 556;
for (let c = 249; c <= 252; c++) W_EXTRA[c] = 556;

const UNI2WIN = {
  0x20ac: 128,
  0x201a: 130,
  0x0192: 131,
  0x201e: 132,
  0x2026: 133,
  0x2020: 134,
  0x2021: 135,
  0x02c6: 136,
  0x2030: 137,
  0x0160: 138,
  0x2039: 139,
  0x0152: 140,
  0x017d: 142,
  0x2010: 45,
  0x2011: 45,
  0x2212: 45,
  0x2018: 145,
  0x2019: 146,
  0x201c: 147,
  0x201d: 148,
  0x2022: 149,
  0x2013: 150,
  0x2014: 151,
  0x02dc: 152,
  0x2122: 153,
  0x0161: 154,
  0x203a: 155,
  0x0153: 156,
  0x017e: 158,
  0x0178: 159,
};

function winByte(cp) {
  if (cp < 0x100) return cp;
  const m = UNI2WIN[cp];
  return m === undefined ? 63 : m;
}
export function toWin(s) {
  let o = '';
  for (const ch of String(s)) {
    const b = winByte(ch.codePointAt(0));
    o += String.fromCharCode(b === 10 || b === 13 || b === 9 ? 32 : b);
  }
  return o;
}
function charW(b, bold) {
  if (b >= 32 && b <= 126) return (bold ? W_BOLD : W_REG)[b - 32];
  const e = W_EXTRA[b];
  return e === undefined ? 556 : e;
}
/* larghezza in millimetri di una stringa già codificata */
function widthMM(win, size, bold) {
  let t = 0;
  for (let i = 0; i < win.length; i++) t += charW(win.charCodeAt(i), bold);
  return (t * size) / 1000 / MM;
}
function escPdf(s) {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export class PDF {
  constructor(opt) {
    opt = opt || {};
    this.W = 210;
    this.H = 297;
    this.top = opt.top || 11;
    this.bottom = opt.bottom || 14;
    this.left = opt.left || 10;
    this.right = opt.right || 10;
    this.pages = [];
    this.addPage();
  }
  get innerW() {
    return this.W - this.left - this.right;
  }
  addPage() {
    this.ops = [];
    this.pages.push(this.ops);
    this.y = this.top;
    return this.ops;
  }
  /* garantisce spazio verticale, altrimenti apre una pagina nuova */
  ensure(h) {
    if (this.y + h > this.H - this.bottom) {
      this.addPage();
      return true;
    }
    return false;
  }
  rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (((n >> 16) & 255) / 255).toFixed(3) + ' ' + (((n >> 8) & 255) / 255).toFixed(3) + ' ' + ((n & 255) / 255).toFixed(3);
  }
  rect(x, y, w, h, o) {
    o = o || {};
    const X = fmt(x * MM),
      Y = fmt((this.H - y - h) * MM),
      Wd = fmt(w * MM),
      Ht = fmt(h * MM);
    if (o.fill) this.ops.push(this.rgb(o.fill) + ' rg ' + X + ' ' + Y + ' ' + Wd + ' ' + Ht + ' re f');
    if (o.stroke) this.ops.push(this.rgb(o.stroke) + ' RG ' + fmt((o.lw || 0.2) * MM) + ' w ' + X + ' ' + Y + ' ' + Wd + ' ' + Ht + ' re S');
  }
  line(x1, y1, x2, y2, o) {
    o = o || {};
    this.ops.push(
      this.rgb(o.color || '#000000') +
        ' RG ' +
        fmt((o.lw || 0.2) * MM) +
        ' w ' +
        fmt(x1 * MM) +
        ' ' +
        fmt((this.H - y1) * MM) +
        ' m ' +
        fmt(x2 * MM) +
        ' ' +
        fmt((this.H - y2) * MM) +
        ' l S',
    );
  }
  /* y è il bordo superiore della riga di testo */
  text(x, y, s, o) {
    o = o || {};
    const size = o.size || 8,
      bold = !!o.bold;
    let win = toWin(s == null ? '' : s);
    if (!win) return 0;
    if (o.max) win = this.clip(win, o.max, size, bold);
    const w = widthMM(win, size, bold);
    let X = x;
    if (o.align === 'right') X = x - w;
    else if (o.align === 'center') X = x - w / 2;
    const base = y + (size * 0.79) / MM;
    this.ops.push(
      'BT ' +
        this.rgb(o.color || '#0E0E0E') +
        ' rg /F' +
        (bold ? 2 : 1) +
        ' ' +
        size +
        ' Tf ' +
        fmt(X * MM) +
        ' ' +
        fmt((this.H - base) * MM) +
        ' Td (' +
        escPdf(win) +
        ') Tj ET',
    );
    return w;
  }
  clip(win, maxMM, size, bold) {
    if (widthMM(win, size, bold) <= maxMM) return win;
    let out = win;
    while (out.length > 1 && widthMM(out + '\u2026', size, bold) > maxMM) out = out.slice(0, -1);
    return out + toWin('\u2026');
  }
  /* manda a capo su larghezza massima, rispettando le parole */
  wrap(s, maxMM, size, bold) {
    const win = toWin(s == null ? '' : s);
    if (!win) return [''];
    const words = win.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (let w of words) {
      while (widthMM(w, size, bold) > maxMM && w.length > 1) {
        let part = w;
        while (part.length > 1 && widthMM(part, size, bold) > maxMM) part = part.slice(0, -1);
        lines.push(part);
        w = w.slice(part.length);
      }
      const t = cur ? cur + ' ' + w : w;
      if (widthMM(t, size, bold) > maxMM && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  /* scrive più righe già codificate, restituisce l'altezza usata */
  textLines(x, y, lines, o) {
    o = o || {};
    const size = o.size || 8,
      lh = o.lh || (size * 1.22) / MM;
    lines.forEach((ln, i) => this.text(x, y + i * lh, ln, o));
    return lines.length * lh;
  }
  output() {
    const objs = [];
    const n = this.pages.length;
    const kids = [];
    for (let i = 0; i < n; i++) kids.push(5 + i * 2 + ' 0 R');
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = '<< /Type /Pages /Count ' + n + ' /Kids [' + kids.join(' ') + '] >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    for (let i = 0; i < n; i++) {
      const pid = 5 + i * 2,
        cid = 6 + i * 2;
      objs[pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + cid + ' 0 R >>';
      const c = this.pages[i].join('\n');
      objs[cid] = '<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream';
    }
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const off = [];
    for (let i = 1; i < objs.length; i++) {
      off[i] = out.length;
      out += i + ' 0 obj\n' + objs[i] + '\nendobj\n';
    }
    const xref = out.length;
    let x = 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
    for (let i = 1; i < objs.length; i++) x += String(off[i]).padStart(10, '0') + ' 00000 n \n';
    out += x + 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }
}

/* =========================================================================
     OFFICINA — BrandPDF: la stessa interfaccia della classe PDF (millimetri,
     y dall'alto) ma scritta con pdf-lib e il carattere del marchio (Manrope).
     Le misure del testo vengono dal carattere vero: a capo e tagli restano giusti.
     ========================================================================= */
const WIN2UNI = {};
for (const k of Object.keys(UNI2WIN)) {
  const b = UNI2WIN[k];
  if (b >= 128 && b < 160 && !(b in WIN2UNI)) WIN2UNI[b] = String.fromCharCode(+k);
}
const fromWin = s => String(s == null ? '' : s).replace(/[\u0080-\u009F]/g, c => WIN2UNI[c.charCodeAt(0)] || '');
class BrandPDF {
  constructor(opt, ctx) {
    opt = opt || {};
    this.doc = ctx.doc;
    this.F = ctx.F;
    this.W = 210;
    this.H = 297;
    this.top = opt.top || 11;
    this.bottom = opt.bottom || 14;
    this.left = opt.left || 10;
    this.right = opt.right || 10;
    this.pages = [];
    this.addPage();
  }
  get innerW() {
    return this.W - this.left - this.right;
  }
  get ops() {
    return this.cur;
  }
  set ops(p) {
    this.cur = p;
  }
  addPage() {
    const p = this.doc.addPage([595.28, 841.89]);
    this.pages.push(p);
    this.cur = p;
    this.y = this.top;
    return p;
  }
  ensure(h) {
    if (this.y + h > this.H - this.bottom) {
      this.addPage();
      return true;
    }
    return false;
  }
  font(bold) {
    return bold ? this.F.b : this.F.r;
  }
  col(hex) {
    const n = parseInt(String(hex || '#0E0E0E').slice(1), 16);
    return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }
  norm(s, bold) {
    return pdfSafe(this.font(bold), fromWin(s));
  }
  wmm(s, size, bold) {
    return this.font(bold).widthOfTextAtSize(s, size) / MM;
  }
  rect(x, y, w, h, o) {
    o = o || {};
    const r = { x: x * MM, y: (this.H - y - h) * MM, width: w * MM, height: h * MM };
    if (o.fill) this.cur.drawRectangle({ ...r, color: this.col(o.fill) });
    if (o.stroke) this.cur.drawRectangle({ ...r, borderColor: this.col(o.stroke), borderWidth: (o.lw || 0.2) * MM });
  }
  line(x1, y1, x2, y2, o) {
    o = o || {};
    this.cur.drawLine({
      start: { x: x1 * MM, y: (this.H - y1) * MM },
      end: { x: x2 * MM, y: (this.H - y2) * MM },
      thickness: (o.lw || 0.2) * MM,
      color: this.col(o.color || '#000000'),
    });
  }
  text(x, y, s, o) {
    o = o || {};
    const size = o.size || 8,
      bold = !!o.bold;
    let t = this.norm(s, bold);
    if (!t) return 0;
    if (o.max) t = this.clip(t, o.max, size, bold);
    const w = this.wmm(t, size, bold);
    let X = x;
    if (o.align === 'right') X = x - w;
    else if (o.align === 'center') X = x - w / 2;
    const base = y + (size * 0.79) / MM;
    this.cur.drawText(t, { x: X * MM, y: (this.H - base) * MM, size, font: this.font(bold), color: this.col(o.color || stile.P.ink) });
    return w;
  }
  clip(s, maxMM, size, bold) {
    let t = this.norm(s, bold);
    if (this.wmm(t, size, bold) <= maxMM) return t;
    while (t.length > 1 && this.wmm(t + '…', size, bold) > maxMM) t = t.slice(0, -1);
    return t + '…';
  }
  wrap(s, maxMM, size, bold) {
    const t = this.norm(s, bold);
    if (!t) return [''];
    const words = t.split(/\s+/).filter(Boolean),
      lines = [];
    let cur = '';
    for (let w of words) {
      while (this.wmm(w, size, bold) > maxMM && w.length > 1) {
        let part = w;
        while (part.length > 1 && this.wmm(part, size, bold) > maxMM) part = part.slice(0, -1);
        lines.push(part);
        w = w.slice(part.length);
      }
      const tt = cur ? cur + ' ' + w : w;
      if (this.wmm(tt, size, bold) > maxMM && cur) {
        lines.push(cur);
        cur = w;
      } else cur = tt;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  textLines(x, y, lines, o) {
    o = o || {};
    const size = o.size || 8,
      lh = o.lh || (size * 1.22) / MM;
    lines.forEach((ln, i) => this.text(x, y + i * lh, ln, o));
    return lines.length * lh;
  }
}
const etichettaDoc = inv =>
  'Rappresentazione grafica di ' + (inv.srcName || 'documento') + (inv.tot > 1 ? ' · documento ' + (inv.idx + 1) + ' di ' + inv.tot : '');
/* layout esteso con il marchio di Officina */
async function pdfEsteso(inv) {
  const doc = await PDFLib.PDFDocument.create();
  const F = await Brand.pdfFonts(doc);
  const prev = [stile.P, stile.BR, stile.mkPdf];
  stile.P = P_BRAND;
  stile.BR = true;
  stile.mkPdf = o => new BrandPDF(Object.assign({}, o, { top: 17, bottom: 17 }), { doc, F });
  try {
    renderMinisteriale(inv);
  } finally {
    [stile.P, stile.BR, stile.mkPdf] = prev;
  }
  Brand.decorate(doc, F, { label: etichettaDoc(inv), ml: 12 * MM, mr: 12 * MM, foot: 22 });
  doc.setTitle((inv.tipoLabel || 'Fattura') + ' n. ' + (inv.numero || '') + ' del ' + dt(inv.data));
  doc.setSubject('Fattura elettronica ' + (inv.srcName || ''));
  return doc.save();
}
/* il PDF di una fattura: l'originale se viene da un PDF, altrimenti nel layout scelto */
async function creaPdf(inv, layout) {
  if (inv.pdfBytes) return inv.pdfBytes;
  if (layout === 'min') return pdfEsteso(inv);
  return renderStandard(inv).output();
}
/* acquisizione di un file XML/P7M (ignora i metadati _MT_ dello SdI) */
function leggiBytes(bytes, name) {
  if (/_MT_\d+\.xml$/i.test(name)) return [];
  const xml = carveXml(bytes);
  if (!xml) throw new Error('nessuna fattura elettronica nel file');
  const list = parseFatture(xml, name);
  if (!list.length) throw new Error('il file non contiene corpi fattura');
  return list;
}
/* un PDF: se contiene l'XML della fattura si usa quello (dato esatto), altrimenti si legge il layout */
async function leggiPdf(bytes, nome) {
  let r;
  // il motore pronto prima di leggere (alla prima apertura il worker si sta ancora preparando)
  try {
    await PdfJs.pronta();
    if (PDF_PORT_READY) await PDF_PORT_READY;
    r = await estraiDocumento(pdfjsLib, bytes.slice(), PDF_SHARED_WORKER || null);
  } catch (e) {
    throw new Error(/password/i.test((e && e.name) || '') ? 'PDF protetto da password' : 'PDF danneggiato o non leggibile');
  }
  if (r.allegati) {
    const inc = [];
    for (const k of Object.keys(r.allegati)) {
      const a = r.allegati[k];
      if (!/\.(xml|p7m)$/i.test(a.filename || k)) continue;
      try {
        inc.push.apply(inc, leggiBytes(a.content, a.filename || k));
      } catch (e) {
        /* allegato non fattura */
      }
    }
    if (inc.length) {
      inc.forEach(inv => {
        inv.origine = 'pdfxml';
        inv.pdfBytes = bytes;
        inv.avvisi = [];
        inv.srcName = nome;
      });
      return inc;
    }
  }
  /* scansione (nessun testo nel PDF): la pagina si migliora e si legge con l'OCR del motore condiviso, poi le parole
       riconosciute, con la loro posizione, passano allo stesso lettore del layout. Il risultato resta «da verificare». */
  let daScansione = false;
  if (!r.pagine.some(p => p.items.length)) {
    const o = await pagineDaScansione(bytes, r.pagine);
    if (o) {
      r.pagine = o;
      daScansione = true;
    }
  }
  const list = leggiPdfLayout(r.pagine, nome);
  list.forEach(inv => {
    inv.avvisi = pdfVerifica(inv);
    if (daScansione) inv.avvisi.unshift('letta da una scansione con il riconoscimento del testo (OCR): verifica numeri e importi');
    finalize(inv);
    inv.origine = 'pdf';
    inv.daScansione = daScansione;
    inv.pdfBytes = bytes;
  });
  return list;
}
/* errori tipici dell'OCR sulle fatture stampate: i filetti letti come «|», la barra di «Cedente/prestatore» letta come
     «l», zeri letti come «O» nei codici ministeriali (TD01, RF01, MP05, N2.2) e negli importi, «1T» per «IT» */
function correggiOcr(t) {
  t = String(t || '')
    .trim()
    .replace(/^[|¦]+|[|¦]+$/g, '')
    .trim();
  if (!t || /^[|¦!]+$/.test(t)) return '';
  t = t.replace(/^(cedente|cessionario)[l1I|\\]+(prestatore|committente)/i, '$1/$2');
  const cod = /^(TD|RF|MP|TP|RT|TC)[O0]?([O0-9IlSsB]{2})$/i.exec(t);
  if (cod && /\d/.test(cod[2].replace(/[Oo]/g, '0')))
    return cod[1].toUpperCase() + cod[2].replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/[Ss]/g, '5').replace(/B/g, '8');
  if (/^[1lI]T\d{11}$/.test(t)) return 'IT' + t.slice(2);
  if (/^N[O0-9][.,]?[O0-9]?$/.test(t) && /\d/.test(t)) return t.replace(/(?<=.)[Oo]/g, '0').replace(',', '.');
  if (/\d/.test(t) && /^[\dOo.,%-]+$/.test(t)) return t.replace(/[Oo]/g, '0');
  return typeof correggiOcrCodici === 'function' ? correggiOcrCodici(t) : t;
}
/* filetti delle tabelle in una scansione: tratti scuri lunghi e sottili nell'immagine già raddrizzata (orizzontali almeno
     il 3% della larghezza, verticali almeno il 2,5% dell'altezza, spessi al più 7 pixel), riportati sulla pagina con P */
function filettiDaImmagine(img, P) {
  const hr = [],
    vr = [];
  if (!img || !img.g || !img.w) return { hr, vr };
  const W = img.w,
    H = img.h,
    g = img.g,
    SCURO = 205,
    LH = Math.max(30, Math.round(W * 0.03)),
    LV = Math.max(30, Math.round(H * 0.025));
  const scuro = i => g[i] < SCURO,
    BUCO = 4; // un filetto sottile e chiaro, nella scansione, ha buchi di qualche pixel
  const unisci = (segs, spessore) => {
    // tratti su righe (o colonne) vicine e allineate: un filetto solo
    segs.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const out = [];
    for (const s of segs) {
      const u = out.find(o => Math.abs(s[0] - (o.a + o.b) / 2) <= 2.5 && s[1] <= o.x1 + 12 && s[2] >= o.x0 - 12);
      if (u) {
        u.a = Math.min(u.a, s[0]);
        u.b = Math.max(u.b, s[0]);
        u.x0 = Math.min(u.x0, s[1]);
        u.x1 = Math.max(u.x1, s[2]);
      } else out.push({ a: s[0], b: s[0], x0: s[1], x1: s[2] });
    }
    return out.filter(o => o.b - o.a + 1 <= spessore);
  };
  const corsa = (scuroIn, n) => {
    const out = [];
    let i = 0;
    while (i < n) {
      if (!scuroIn(i)) {
        i++;
        continue;
      }
      let j = i,
        k = i;
      while (k + 1 < n && k - j <= BUCO) {
        k++;
        if (scuroIn(k)) j = k;
      }
      out.push([i, j]);
      i = j + 1;
    }
    return out;
  };
  const sh = [],
    sv = [],
    MIN = 18;
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (const [a, b] of corsa(x => scuro(r + x), W)) if (b - a >= MIN) sh.push([y, a, b]);
  }
  for (let x = 0; x < W; x++) for (const [a, b] of corsa(y => scuro(y * W + x), H)) if (b - a >= MIN) sv.push([x, a, b]);
  const lunghi = (L, lim) => L.filter(o => o.x1 - o.x0 >= lim);
  for (const o of lunghi(unisci(sh, 7), LH)) {
    const yc = (o.a + o.b) / 2,
      a = P(o.x0, yc),
      b = P(o.x1, yc);
    hr.push({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y: (a[1] + b[1]) / 2 });
  }
  for (const o of lunghi(unisci(sv, 7), LV)) {
    const xc = (o.a + o.b) / 2,
      a = P(xc, o.x0),
      b = P(xc, o.x1);
    vr.push({ y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), x: (a[0] + b[0]) / 2 });
  }
  return { hr, vr };
}
async function pagineDaScansione(bytes, pagine) {
  if (typeof makeOcrWorker !== 'function' || typeof ocrRecognizePage !== 'function' || typeof OCRPrep === 'undefined') return null;
  await librerie('tesseract', 'pdfjs');
  const doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  let worker = null;
  try {
    worker = await makeOcrWorker(new Set(['ita']), 300);
    const out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const rec = await ocrRecognizePage(worker, doc, p, { dpi: 300 });
      // coordinate della pagina già raddrizzata (in punti): le celle di una riga restano alla stessa altezza
      const sc = rec.r.scale,
        P = (x, y) => [x / sc, y / sc];
      const base = pagine[p - 1] || {},
        fil = filettiDaImmagine(rec.prep.img, P);
      // le parole vicine della stessa riga diventano il testo di una cella, senza scavalcare un filetto verticale
      const items = [];
      for (const line of rec.data.lines || []) {
        const ws = (line.words || [])
          .map(w => ({ t: correggiOcr(w.text), c: w.confidence == null ? 100 : w.confidence, b: w.bbox }))
          .filter(w => w.t && w.b && w.c >= 25)
          .map(w => {
            const a = P(w.b.x0, w.b.y0),
              b = P(w.b.x1, w.b.y1);
            return { s: w.t, x0: a[0], x1: b[0], y0: a[1], y: b[1] };
          })
          .sort((a, b) => a.x0 - b.x0);
        let cur = null;
        for (const w of ws) {
          const h = Math.max(4, w.y - w.y0),
            yc = (w.y0 + w.y) / 2;
          const taglio = cur && fil.vr.some(v => v.x > cur.x1 - 0.5 && v.x < w.x0 + 0.5 && v.y0 - 2 <= yc && yc <= v.y1 + 2);
          if (cur && !taglio && w.x0 - cur.x1 < 0.9 * h) {
            cur.s += ' ' + w.s;
            cur.x1 = w.x1;
            cur.y = Math.max(cur.y, w.y);
            cur.y0 = Math.min(cur.y0, w.y0);
          } else {
            if (cur) items.push(cur);
            cur = { s: w.s, x0: w.x0, x1: w.x1, y0: w.y0, y: w.y };
          }
        }
        if (cur) items.push(cur);
      }
      items.forEach(i => {
        i.h = Math.max(4, i.y - i.y0);
        i.f = 'ocr';
        delete i.y0;
      });
      out.push({ w: base.w, h: base.h, items, hr: (base.hr || []).concat(fil.hr), vr: (base.vr || []).concat(fil.vr) });
    }
    return out.some(x => x.items.length) ? out : null;
  } catch (e) {
    console.warn('fattura da scansione', e);
    return null;
  } finally {
    try {
      await worker?.terminate();
    } catch (e) {
      /* già chiuso */
    }
    try {
      await doc.destroy();
    } catch (e) {
      /* già chiuso */
    }
  }
}
/* allegati della fattura (di solito la copia di cortesia in PDF): nome, tipo, byte */
function allegati(inv) {
  return (inv.allegati || [])
    .filter(a => a.dati)
    .map(a => {
      let bytes = null;
      try {
        const bin = atob(a.dati.replace(/\s+/g, ''));
        bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      } catch (e) {
        bytes = null;
      }
      if (!bytes || !bytes.length) return null;
      let nome = pulisci(a.nome || 'allegato', true) || 'allegato';
      const fmt = (a.formato || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (fmt && !/\.[a-z0-9]{2,5}$/i.test(nome)) nome += '.' + fmt;
      if (a.algoritmo && /zip/i.test(a.algoritmo) && !/\.zip$/i.test(nome)) nome += '.zip';
      return { nome, desc: a.desc, formato: a.formato, compresso: !!a.algoritmo, bytes };
    })
    .filter(Boolean);
}

export const FattureKit = {
  leggiBytes,
  leggiPdf,
  zipRead,
  zipCreate,
  creaPdf,
  allegati,
  nomeFile,
  nomiUnivoci,
  esplodi,
  finalize,
  controparte,
  nomeControparte,
  serialeData,
  parseFatture,
  carveXml,
  estraiCms,
  fmt: { eur, qty, price, dt, dtFile, dtDash, nf },
  tabelle: { T_DOC, T_DOC_BREVE, T_NATURA, T_PAG, PAG_FAM, PAG_FAM_NOME },
  metodoPagamento,
  metodoBreve,
  metodoTitolo,
  pagChip,
  SOGLIA_CONTANTI,
  _render: { renderStandard, renderMinisteriale, pdfEsteso },
  _scansione: { pagineDaScansione, pdfRighe, pdfGruppi, correggiOcr, estraiDocumento },
};
