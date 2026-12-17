import { advanced, confirmDlg, openPdf, sec, workspace } from '../app/attrezzi-pdf.js';
import { canvasToBytes, checkbox, isPdf, pdfSafe, plural, saveDoc, seg, showResult, stripExt, toast } from '../app/avvio.js';
import { FattureKit } from '../app/fatture-kit.js';
import { FT } from '../app/fatture-ui.js';
import { aggiungiStile, h, ic } from '../app/fondamenta.js';
import { Impose, MMPT } from '../app/impagina.js';
import { Busy, withBusy } from '../app/lavori.js';
import { PDFDocument, PDFLib, StandardFonts, librerie, pdfDocument } from '../app/librerie.js';
import { makeOcrWorker } from '../app/ocr-motore.js';
import { DocRead } from './letture.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-qr.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-qr');
/* QR e QR di pagamento SEPA */
/* ---------- codice QR (ISO/IEC 18004), modo byte; algoritmo classico con correzione d'errore Reed-Solomon ---------- */
export const QR = (() => {
  const ECL = { L: 0, M: 1, Q: 2, H: 3 },
    FORMAT = [1, 0, 3, 2];
  const ECC_PER_BLOCK = [
    [
      -1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
      30, 30,
    ],
    [
      -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
      28, 28, 28,
    ],
    [
      -1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
      30, 30, 30,
    ],
    [
      -1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
      30, 30, 30,
    ],
  ];
  const BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];
  const rawModules = v => {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) {
      const n = Math.floor(v / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (v >= 7) r -= 36;
    }
    return r;
  };
  const dataCodewords = (v, e) => Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[e][v] * BLOCKS[e][v];
  const gmul = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 255;
  };
  function rsDivisor(deg) {
    const r = new Array(deg).fill(0);
    r[deg - 1] = 1;
    let root = 1;
    for (let i = 0; i < deg; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gmul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = gmul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = new Array(div.length).fill(0);
    for (const b of data) {
      const f = b ^ r.shift();
      r.push(0);
      div.forEach((c, i) => {
        r[i] ^= gmul(c, f);
      });
    }
    return r;
  }
  function alignPos(v, size) {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2,
      step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2,
      out = [6];
    for (let p = size - 7; out.length < n; p -= step) out.splice(1, 0, p);
    return out;
  }
  // testo → matrice di moduli (true = scuro)
  function encode(text, { ecl = 'M', minVersion = 1 } = {}) {
    const bytes = [...new TextEncoder().encode(String(text))],
      e = ECL[ecl] ?? 1;
    let v = minVersion,
      cap;
    for (; v <= 40; v++) {
      cap = dataCodewords(v, e) * 8;
      if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap) break;
    }
    if (v > 40) throw new Error('Testo troppo lungo per un codice QR');
    const bits = [],
      put = (val, n) => {
        for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
      };
    put(4, 4);
    put(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    // blocchi con correzione d'errore, intercalati
    const nb = BLOCKS[e][v],
      el = ECC_PER_BLOCK[e][v],
      raw = Math.floor(rawModules(v) / 8),
      nShort = nb - (raw % nb),
      shortLen = Math.floor(raw / nb),
      div = rsDivisor(el),
      blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const cw = [];
    for (let i = 0; i < blocks[0].length; i++)
      blocks.forEach((b, j) => {
        if (i !== shortLen - el || j >= nShort) cw.push(b[i]);
      });
    // disegno
    const size = v * 4 + 17,
      M = Array.from({ length: size }, () => new Array(size).fill(false)),
      F = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, d) => {
      M[y][x] = d;
      F[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    const finder = (x, y) => {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy)),
            xx = x + dx,
            yy = y + dy;
          if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, d !== 2 && d !== 4);
        }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    const ap = alignPos(v, size),
      na = ap.length;
    for (let i = 0; i < na; i++)
      for (let j = 0; j < na; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    const formatBits = mask => {
      const d = (FORMAT[e] << 3) | mask;
      let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412,
        g = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, g(i));
      set(8, 7, g(6));
      set(8, 8, g(7));
      set(7, 8, g(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
      set(8, size - 8, true);
    };
    formatBits(0);
    if (v >= 7) {
      let r = v;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) {
        const bit = ((b >>> i) & 1) === 1,
          a = size - 11 + (i % 3),
          c = Math.floor(i / 3);
        set(a, c, bit);
        set(c, a, bit);
      }
    }
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++)
        for (let j = 0; j < 2; j++) {
          const x = right - j,
            up = ((right + 1) & 2) === 0,
            y = up ? size - 1 - vert : vert;
          if (!F[y][x] && i < cw.length * 8) {
            M[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
            i++;
          }
        }
    }
    const MASKS = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      x => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const apply = m => {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && MASKS[m](x, y)) M[y][x] = !M[y][x];
    };
    const penalty = () => {
      let p = 0,
        dark = 0;
      const line = get => {
        let run = 1,
          prev = get(0);
        for (let k = 1; k < size; k++) {
          const c = get(k);
          if (c === prev) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p++;
          } else {
            run = 1;
            prev = c;
          }
        }
        for (let k = 0; k + 10 < size; k++) {
          const s = Array.from({ length: 11 }, (_, q) => (get(k + q) ? 1 : 0)).join('');
          if (s === '10111010000' || s === '00001011101') p += 40;
        }
      };
      for (let y = 0; y < size; y++) line(k => M[y][k]);
      for (let x = 0; x < size; x++) line(k => M[k][x]);
      for (let y = 0; y < size - 1; y++)
        for (let x = 0; x < size - 1; x++) {
          const c = M[y][x];
          if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3;
        }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (M[y][x]) dark++;
      const tot = size * size;
      p += Math.ceil(Math.abs(dark * 20 - tot * 10) / tot - 1) * 10;
      return p;
    };
    let best = 0,
      bestP = Infinity;
    for (let m = 0; m < 8; m++) {
      apply(m);
      formatBits(m);
      const p = penalty();
      if (p < bestP) {
        bestP = p;
        best = m;
      }
      apply(m);
    }
    apply(best);
    formatBits(best);
    return { size, version: v, modules: M };
  }
  // SVG con margine bianco di 4 moduli (necessario per la lettura)
  function svg(q, { border = 4, dark = '#000000', light = '#FFFFFF', px = null } = {}) {
    const n = q.size + border * 2;
    let d = '';
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y][x]) d += `M${x + border} ${y + border}h1v1h-1z`;
    const wh = px ? ` width="${px}" height="${px}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"${wh} shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }
  function canvas(q, px = 600, { border = 4 } = {}) {
    const n = q.size + border * 2,
      s = Math.max(1, Math.floor(px / n)),
      c = document.createElement('canvas');
    c.width = c.height = n * s;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y][x]) g.fillRect((x + border) * s, (y + border) * s, s, s);
    return c;
  }
  // disegno vettoriale in una pagina PDF (pdf-lib), angolo in basso a sinistra in (x, y), lato «side» in punti
  function drawPdf(page, q, x, y, side, { border = 4 } = {}) {
    const n = q.size + border * 2,
      m = side / n;
    page.drawRectangle({ x, y, width: side, height: side, color: PDFLib.rgb(1, 1, 1) });
    for (let r = 0; r < q.size; r++) {
      let c = 0;
      while (c < q.size) {
        if (!q.modules[r][c]) {
          c++;
          continue;
        }
        let e = c;
        while (e < q.size && q.modules[r][e]) e++;
        page.drawRectangle({
          x: x + (c + border) * m,
          y: y + side - (r + border + 1) * m,
          width: (e - c) * m + 0.01,
          height: m + 0.01,
          color: PDFLib.rgb(0, 0, 0),
        });
        c = e;
      }
    }
  }
  return { encode, svg, canvas, drawPdf };
})();

/* ---------- bonifico SEPA in un QR (standard EPC069-12, «QR di pagamento» delle app bancarie) ---------- */
export const EpcQr = (() => {
  const clean = s =>
    String(s || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const ibanOf = s =>
    String(s || '')
      .replace(/\s+/g, '')
      .toUpperCase();
  function ibanValid(iban) {
    const s = ibanOf(iban);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
    if (s.startsWith('IT') && s.length !== 27) return false;
    const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
    let m = 0;
    for (const ch of r) m = (m * 10 + +ch) % 97;
    return m === 1;
  }
  const ibanFmt = s =>
    ibanOf(s)
      .replace(/(.{4})/g, '$1 ')
      .trim();
  // riferimento strutturato RF (ISO 11649): «RF» + 2 cifre di controllo + fino a 21 caratteri
  function rfValid(s) {
    const t = String(s || '')
      .replace(/\s+/g, '')
      .toUpperCase();
    if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(t)) return false;
    const r = (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
    let m = 0;
    for (const ch of r) m = (m * 10 + +ch) % 97;
    return m === 1;
  }
  // controlli: ritorna { ok, errors[], payload }
  function build({ name, iban, bic = '', amount = null, purpose = '', reference = '', text = '', info = '' }) {
    const errors = [];
    name = clean(name).slice(0, 70);
    const I = ibanOf(iban),
      B = clean(bic).replace(/\s/g, '').toUpperCase();
    if (!name) errors.push('Manca il beneficiario (chi riceve il pagamento).');
    if (!I) errors.push('Manca l’IBAN.');
    else if (!ibanValid(I)) errors.push('L’IBAN non è valido: controlla le cifre (le due cifre di controllo non tornano).');
    if (B && !/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(B)) errors.push('Il BIC non è valido (8 o 11 caratteri, es. BCITITMM).');
    if (amount != null && amount !== '') {
      const a = +amount;
      if (!(a >= 0.01 && a <= 999999999.99)) errors.push('L’importo deve essere tra 0,01 e 999.999.999,99 euro.');
    }
    const ref = clean(reference).replace(/\s/g, '').toUpperCase();
    if (ref && !rfValid(ref)) errors.push('Il riferimento strutturato non è valido (deve essere nel formato RF, es. RF18539007547034). Usa la causale libera.');
    const txt = clean(text).slice(0, 140);
    if (ref && txt) errors.push('Usa la causale oppure il riferimento RF, non entrambi.');
    const amt = amount != null && amount !== '' && +amount > 0 ? 'EUR' + (+amount).toFixed(2) : '';
    const lines = ['BCD', '002', '1', 'SCT', B, name, I, amt, clean(purpose).slice(0, 4).toUpperCase(), ref, ref ? '' : txt, clean(info).slice(0, 70)];
    while (lines.length > 8 && !lines[lines.length - 1]) lines.pop();
    const payload = lines.join('\n');
    if (new TextEncoder().encode(payload).length > 331) errors.push('Troppi caratteri: accorcia la causale.');
    return { ok: !errors.length, errors, payload };
  }
  return { build, ibanValid, ibanFmt, ibanOf, rfValid };
})();

/* ---------- QR di pagamento SEPA: dati dalla fattura (XML o PDF) o scritti a mano; PNG, SVG, o stampato sulla fattura ---------- */
export const QrPay = (() => {
  const E = v => (+v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
  // dati di pagamento da una fattura elettronica letta da Fatture
  function fromInvoice(inv) {
    const det = (inv.pagamenti || []).flatMap(p => p.dettagli || []).filter(d => d.iban);
    const d = det.find(x => EpcQr.ibanValid(x.iban)) || det[0] || {};
    const due = det.length > 1 ? det.reduce((t, x) => t + (+x.importo || 0), 0) : null;
    const amount = d.importo || due || inv.totale || null;
    const num = inv.numero ? `Fattura n. ${inv.numero}${inv.data ? ' del ' + DocRead.dateIt(inv.data) : ''}` : '';
    return {
      name: d.beneficiario || inv.cedente?.nome || '',
      iban: d.iban || '',
      bic: d.bic || '',
      amount,
      text: num,
      due: d.scadenza || '',
      label: [inv.numero ? 'n. ' + inv.numero : '', inv.cessionario?.nome || ''].filter(Boolean).join(' · '),
    };
  }
  // dati di pagamento da un PDF qualsiasi (testo o OCR): IBAN valido, importo da pagare, numero e data
  function fromText(text) {
    const iban = (text.match(/\b[A-Z]{2}\s?\d{2}(?:\s?[A-Z0-9]){11,30}\b/g) || []).map(s => s.replace(/\s/g, '')).find(s => EpcQr.ibanValid(s)) || '';
    const lab =
      /(?:netto a pagare|totale da pagare|importo da pagare|totale documento|totale fattura|totale a pagare|da pagare|totale)\s*(?:euro|eur|€)?\s*:?\s*(?:€\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/gi;
    let amount = null,
      m;
    while ((m = lab.exec(text))) amount = DocRead.amt(m[1]);
    const num = (/\b(?:fattura|parcella|ricevuta|nota)\b[^\n]{0,20}?\bn(?:\.|°|r\.?|umero)?\s*:?\s*([A-Z0-9][\w\/\-.]{0,18}[A-Z0-9])/i.exec(text) || [])[1];
    const d = (/\bdel\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/i.exec(text) || [])[1];
    const ben =
      (/(?:intestat[oa] a|intestatario|beneficiario|a favore di)\s*:?\s*([A-ZÀ-Ý][\wÀ-ÿ'&.\- ]{2,60}?)(?=\s*(?:\n|iban|-|,|$))/i.exec(text) || [])[1] || '';
    return { name: ben.trim(), iban, amount, text: num ? `Fattura n. ${num}${d ? ' del ' + d : ''}` : '', label: num ? 'n. ' + num : '' };
  }
  // il riquadro con il QR in una pagina PDF: dove c'è spazio in fondo, altrimenti una pagina in più
  async function stamp(bytes, data, { page = 'last', pos = 'auto', sizeMm = 32 } = {}) {
    const q = EpcQr.build(data);
    if (!q.ok) throw new Error(q.errors[0]);
    const code = QR.encode(q.payload, { ecl: 'M' });
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const font = await pdf.embedFont(StandardFonts.Helvetica),
      bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    let pages = pdf.getPages(),
      idx = page === 'first' ? 0 : pages.length - 1,
      pg = pages[idx];
    const side = sizeMm * MMPT,
      pad = 12 * MMPT,
      boxW = side + 70 * MMPT,
      boxH = side + 8 * MMPT;
    let { width: W, height: H } = pg.getSize();
    let x = W - pad - boxW,
      y = pad;
    if (pos === 'auto' || pos === 'new') {
      let free = pos === 'new' ? 0 : Infinity;
      if (pos === 'auto') {
        try {
          const doc = await pdfDocument({ data: bytes.slice(0) }).promise;
          const cb = await Impose.contentBox(doc, idx + 1);
          doc.destroy();
          free = cb ? H - (cb.y + cb.h) : H;
        } catch (e) {
          console.warn(e);
          free = 0;
        }
      }
      if (free < boxH + pad * 1.4) {
        pg = pdf.addPage([W, H]);
        y = H - pad - boxH;
      }
    } else if (pos === 'bl') x = pad;
    else if (pos === 'tr') y = H - pad - boxH;
    pg.drawRectangle({ x, y, width: boxW, height: boxH, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0.75, 0.75, 0.78), borderWidth: 0.6 });
    QR.drawPdf(pg, code, x + boxW - side - 4 * MMPT, y + 4 * MMPT, side);
    const tx = x + 4 * MMPT,
      safe = s => pdfSafe(font, s);
    let ty = y + boxH - 7 * MMPT;
    pg.drawText(safe('Paga con l’app della banca'), { x: tx, y: ty, size: 9.5, font: bold, color: PDFLib.rgb(0.08, 0.07, 0.18) });
    ty -= 12;
    for (const line of ['Inquadra il codice QR: beneficiario,', 'IBAN, importo e causale', 'si compilano da soli.']) {
      pg.drawText(safe(line), { x: tx, y: ty, size: 7.5, font, color: PDFLib.rgb(0.3, 0.3, 0.36) });
      ty -= 9.5;
    }
    ty -= 4;
    if (data.amount) {
      pg.drawText(safe('Importo: € ' + E(data.amount)), { x: tx, y: ty, size: 8.5, font: bold });
      ty -= 11;
    }
    pg.drawText(safe(EpcQr.ibanFmt(data.iban)), { x: tx, y: ty, size: 7, font, color: PDFLib.rgb(0.25, 0.25, 0.3) });
    return saveDoc(pdf);
  }
  return { fromInvoice, fromText, stamp, E };
})();

export async function startQrSepa(stage, files) {
  const items = [];
  if (files.length)
    await withBusy('Lettura delle fatture…', async () => {
      for (const [i, f] of files.entries()) {
        Busy.set(i / files.length, f.name);
        try {
          const b = new Uint8Array(await f.arrayBuffer());
          if (/\.zip$/i.test(f.name)) {
            for (const e of await FattureKit.zipRead(b)) {
              if (/\.(xml|p7m)$/i.test(e.name))
                FattureKit.leggiBytes(e.data, e.name).forEach(inv => items.push({ file: e.name.split('/').pop(), inv, d: QrPay.fromInvoice(inv) }));
            }
          } else if (/\.(xml|p7m)$/i.test(f.name))
            FattureKit.leggiBytes(b, f.name).forEach(inv => items.push({ file: f.name, inv, d: QrPay.fromInvoice(inv) }));
          else if (isPdf(f)) {
            let invs = [];
            try {
              invs = await FattureKit.leggiPdf(b, f.name);
            } catch {}
            if (invs.length === 1) items.push({ file: f.name, pdf: b, inv: invs[0], d: QrPay.fromInvoice(invs[0]) });
            else {
              const doc = await openPdf(new File([b], f.name, { type: 'application/pdf' }));
              let wq = null;
              const pg = await DocRead.pages(doc, {
                getWorker: async () => {
                  await librerie('tesseract');
                  return (wq ||= await makeOcrWorker(new Set(['ita']), 300));
                },
              }).finally(() => {
                try {
                  wq?.terminate();
                } catch {}
              });
              items.push({ file: f.name, pdf: b, d: QrPay.fromText(pg.map(x => x.text).join('\n')) });
            }
          }
        } catch (e) {
          toast(`${f.name}: ${e.message}`, 'error');
        }
      }
    });
  let mem = {};
  try {
    mem = JSON.parse(localStorage.getItem('file360.qr.last') || '{}');
  } catch {}
  if (!items.length) items.push({ file: '', d: { name: mem.name || '', iban: mem.iban || '', bic: mem.bic || '', amount: null, text: '' } });
  // il beneficiario di solito è sempre lo stesso: se manca, si ricorda l'ultimo usato
  items.forEach(it => {
    if (!it.d.name && mem.name) it.d.name = mem.name;
    if (!it.d.iban && mem.iban) it.d.iban = mem.iban;
  });
  const st = { png: true, svg: false, pdf: items.some(x => x.pdf || x.inv), pos: 'auto', page: 'last', size: 32 };
  let cur = 0;
  const preview = h('div', { class: 'qr-prev' }),
    list = h('div', { class: 'qr-list' }),
    err = h('div', { class: 'qr-err' });
  const F = (label, key, attrs = {}, help = '') => {
    const inp = h('input', {
      class: 'input',
      value: items[cur].d[key] ?? '',
      ...attrs,
      oninput: () => {
        items[cur].d[key] = key === 'amount' ? (DocRead.amt(inp.value) ?? (inp.value.trim() === '' ? null : NaN)) : inp.value;
        refresh();
      },
    });
    return h('label', { class: 'field' }, label, inp, help ? h('span', { class: 'muted small' }, help) : null);
  };
  const form = h('div', { class: 'stack' });
  function drawForm() {
    const d = items[cur].d;
    const ib = F('IBAN', 'iban', { placeholder: 'IT60 X054 2811 1010 0000 0123 456', autocomplete: 'off', spellcheck: 'false' });
    const am = F(
      'Importo (€)',
      'amount',
      { inputmode: 'decimal', placeholder: 'es. 1.220,00', value: d.amount != null && !isNaN(d.amount) ? QrPay.E(d.amount) : '' },
      'Lascialo vuoto per far scegliere l’importo a chi paga.',
    );
    const cz = F('Causale', 'text', { maxlength: 140, placeholder: 'es. Fattura n. 12/2026 del 05/03/2026' });
    form.replaceChildren(
      F('Beneficiario (chi riceve il pagamento)', 'name', { maxlength: 70, autocomplete: 'organization' }),
      ib,
      am,
      cz,
      advanced(
        'qr',
        () => (d.bic ? 'BIC ' + d.bic : ''),
        F('BIC (facoltativo)', 'bic', { placeholder: 'es. BCITITMM', maxlength: 11 }, 'Non serve per i bonifici in area SEPA.'),
      ),
    );
  }
  // il metodo di pagamento scritto nella fattura: il QR SEPA è un bonifico, quindi se la fattura dice altro lo si fa notare
  const metodo = it => (it.inv && it.inv.metodo && it.inv.metodo.codici.length ? it.inv.metodo : null);
  const nonBonifico = it => {
    const m = metodo(it);
    return !!m && !m.famiglie.includes('bonifico');
  };
  function refresh() {
    const it = items[cur],
      d = it.d,
      q = EpcQr.build({ ...d, amount: isNaN(d.amount) ? -1 : d.amount }),
      m = metodo(it);
    err.replaceChildren(
      ...[
        ...q.errors.map(e => h('div', { class: 'dr-check bad' }, ic('alert', 16), h('span', {}, e))),
        nonBonifico(it)
          ? h(
              'div',
              { class: 'dr-check warn' },
              ic('alert', 16),
              h(
                'span',
                {},
                `La fattura indica come pagamento «${m.nome}», non il bonifico: il codice QR serve a pagare con un bonifico. Crealo se accetti anche il bonifico.`,
              ),
            )
          : null,
      ].filter(Boolean),
    );
    if (q.ok) {
      const code = QR.encode(q.payload, { ecl: 'M' });
      preview.replaceChildren(
        h(
          'div',
          { class: 'qr-card' },
          h('div', { class: 'qr-img', html: QR.svg(code) }),
          h(
            'div',
            { class: 'qr-info' },
            h('b', {}, d.name),
            h('span', {}, EpcQr.ibanFmt(d.iban)),
            d.amount ? h('strong', {}, '€ ' + QrPay.E(d.amount)) : h('span', { class: 'muted' }, 'Importo libero'),
            d.text ? h('span', { class: 'muted small' }, d.text) : null,
            it.inv
              ? h(
                  'span',
                  { class: 'qr-pag' },
                  h('span', { class: 'muted small' }, 'Pagamento indicato in fattura'),
                  h('span', { html: FattureKit.pagChip(it.inv.metodo) }),
                )
              : null,
            h(
              'span',
              { class: 'muted small' },
              'Standard europeo EPC per i bonifici SEPA: lo leggono molte app bancarie. Se la tua non lo legge, i dati restano scritti accanto.',
            ),
          ),
        ),
      );
    } else
      preview.replaceChildren(
        h(
          'div',
          { class: 'qr-card empty' },
          h('div', { class: 'qr-img ph' }, ic('qr', 64, 1.2)),
          h(
            'div',
            { class: 'qr-info' },
            h('b', {}, 'Il codice compare qui'),
            h('span', { class: 'muted small' }, 'Compila beneficiario e IBAN: l’importo e la causale sono facoltativi.'),
          ),
        ),
      );
    drawList();
    runBtn.disabled = !items.some(x => EpcQr.build({ ...x.d, amount: isNaN(x.d.amount) ? -1 : x.d.amount }).ok);
  }
  function drawList() {
    if (items.length < 2) {
      list.replaceChildren();
      return;
    }
    list.replaceChildren(
      h('div', { class: 'sec-t' }, `${plural(items.length, 'fattura', 'fatture')}: tocca per vedere e correggere`),
      ...items.map((it, i) => {
        const ok = EpcQr.build({ ...it.d, amount: isNaN(it.d.amount) ? -1 : it.d.amount }).ok;
        return h(
          'button',
          {
            class: 'qr-item' + (i === cur ? ' on' : ''),
            onclick: () => {
              cur = i;
              drawForm();
              refresh();
            },
          },
          ic(ok ? 'check' : 'alert', 16),
          h('span', { class: 'qi-n' }, it.d.label || it.file || `Fattura ${i + 1}`),
          metodo(it) ? h('span', { html: FattureKit.pagChip(it.inv.metodo) }) : null,
          h('span', { class: 'qi-a' }, it.d.amount ? '€ ' + QrPay.E(it.d.amount) : ''),
        );
      }),
    );
  }
  const runBtn = h(
    'button',
    { class: 'btn primary big btn-run', onclick: run },
    ic('qr', 18),
    items.length > 1 ? `Crea ${items.length} codici QR` : 'Crea il codice QR',
  );
  const hasDoc = items.some(x => x.pdf || x.inv);
  workspace(
    stage,
    h('div', { class: 'ws-main qr-main' }, preview, err, list),
    [
      sec('Dati del pagamento', form),
      sec(
        'Cosa vuoi',
        checkbox(
          'Immagine PNG',
          st.png,
          v => {
            st.png = v;
          },
          'Da incollare in email, fatture fatte con altri programmi o sul sito.',
        ),
        checkbox('SVG (vettoriale, per la stampa)', st.svg, v => {
          st.svg = v;
        }),
        hasDoc
          ? checkbox(
              'La fattura in PDF con il QR stampato',
              st.pdf,
              v => {
                st.pdf = v;
              },
              'Nel riquadro in fondo alla pagina, con importo e IBAN scritti accanto.',
            )
          : null,
      ),
      hasDoc
        ? sec(
            'Posizione sulla fattura',
            seg(
              [
                ['auto', 'Dove c’è spazio'],
                ['br', 'In basso a destra'],
                ['bl', 'In basso a sinistra'],
                ['new', 'Pagina in più'],
              ],
              st.pos,
              v => {
                st.pos = v;
              },
            ),
            seg(
              [
                ['last', 'Ultima pagina'],
                ['first', 'Prima pagina'],
              ],
              st.page,
              v => {
                st.page = v;
              },
            ),
            seg(
              [
                [26, 'Piccolo'],
                [32, 'Medio'],
                [40, 'Grande'],
              ],
              st.size,
              v => {
                st.size = +v;
              },
            ),
          )
        : null,
    ],
    [runBtn],
  );
  drawForm();
  refresh();
  async function run() {
    if (!st.png && !st.svg && !st.pdf) return toast('Scegli almeno un formato', 'error');
    const ready = items.filter(it => EpcQr.build({ ...it.d, amount: isNaN(it.d.amount) ? -1 : it.d.amount }).ok);
    if (
      ready.length < items.length &&
      !(await confirmDlg(
        `${plural(items.length - ready.length, 'fattura ha', 'fatture hanno')} dati da completare e non avr${items.length - ready.length === 1 ? 'à' : 'anno'} il QR. Continuo con le altre?`,
      ))
    )
      return;
    try {
      const d = ready[0].d;
      localStorage.setItem('file360.qr.last', JSON.stringify({ name: d.name, iban: d.iban, bic: d.bic }));
    } catch {}
    await withBusy(
      'Creazione dei codici QR…',
      async () => {
        const outs = [];
        for (const [k, it] of ready.entries()) {
          Busy.set(k / ready.length, it.d.label || it.file || '');
          const q = EpcQr.build(it.d),
            code = QR.encode(q.payload, { ecl: 'M' });
          const base = (it.d.label ? 'QR pagamento ' + it.d.label : it.file ? 'QR pagamento ' + stripExt(it.file) : 'QR pagamento')
            .replace(/[\\/:*?"<>|]+/g, '-')
            .slice(0, 90);
          if (st.png) {
            const c = QR.canvas(code, 1200);
            outs.push({ name: base + '.png', bytes: await canvasToBytes(c, 'image/png'), type: 'image/png', info: '1200 × 1200 pixel' });
            c.width = 0;
          }
          if (st.svg) outs.push({ name: base + '.svg', bytes: new TextEncoder().encode(QR.svg(code)), type: 'image/svg+xml', info: 'Vettoriale' });
          if (st.pdf && (it.pdf || it.inv)) {
            const src = it.pdf || (await FattureKit.creaPdf(it.inv, FT.cfg.layout));
            outs.push({
              name: (it.file ? stripExt(it.file) : base) + ' con QR.pdf',
              bytes: await QrPay.stamp(src, it.d, { page: st.page, pos: st.pos, sizeMm: st.size }),
              info: 'Fattura con il QR di pagamento',
            });
          }
        }
        showResult(outs, {
          title: 'Codici QR pronti',
          zipName: 'QR di pagamento.zip',
          primary: outs.length === 1 ? 0 : null,
          note: 'Prova il codice con l’app della tua banca prima di inviarlo: inquadralo e controlla che compaiano beneficiario, IBAN e importo giusti.',
        });
      },
      { job: true },
    );
  }
}
