import { carica, clamp } from './avvio.js';
import { h } from './fondamenta.js';
import { ImgKit } from './imgkit.js';
import { Busy } from './lavori.js';
import { librerie } from './librerie.js';
import { altreLetture, sistemaNumeri, virgoleNelleCelle } from './ocr-dubbi.js';
import { TESS_OUT, canvasToTess } from './ocr-motore.js';
import { OCRFix } from './ocr-regioni.js';
/* OCR: le celle delle tabelle di una scansione, rilette una per una */

/* tabelle con la griglia in una scansione: ogni cella si legge da sola (testo tutto della cella, mai mescolato con le vicine).
   prep: immagine preparata da OCRPrep (raddrizzata); scale = pixel per punto. Restituisce le tabelle in pixel di prep,
   con per ogni cella le righe di testo lette, gli stili dei bordi e l'allineamento del testo. */
export async function ocrTableCells(worker, prep, scale, { langs = new Set(['ita']), fix = true, pageWords = [], onCell = null, only = null } = {}) {
  await librerie('lexicon');
  const { DocxOut } = await carica('DocxOut');
  const img = prep.img,
    W = img.w,
    H = img.h,
    g = img.g;
  const tables = DocxOut.detectTables(g, W, H, scale, 150);
  if (window.__tabcap) window.__tabcap.push({ png: prep.canvas.toDataURL(), W, H, scale, tables: tables.map(t => ({ ...t, lines: undefined })) });
  if (!tables.length) return tables;
  // altezza tipica del testo nelle tabelle (dalla lettura della pagina intera): se è piccola si ingrandisce la cella
  const inT = w =>
    tables.some(
      t => (w.bbox.x0 + w.bbox.x1) / 2 > t.x0 && (w.bbox.x0 + w.bbox.x1) / 2 < t.x1 && (w.bbox.y0 + w.bbox.y1) / 2 > t.y0 && (w.bbox.y0 + w.bbox.y1) / 2 < t.y1,
    );
  const hs = pageWords
    .filter(w => w.bbox && inT(w) && /[\p{L}\p{N}]/u.test(w.text || ''))
    .map(w => w.bbox.y1 - w.bbox.y0)
    .sort((a, b) => a - b);
  const th = hs.length ? hs[hs.length >> 1] : 30;
  const up = th < 34 ? 2 : 1;
  const total = tables.reduce((n, t) => n + t.cells.length, 0);
  let done = 0;
  // segni che non sono testo: pezzi delle linee della griglia, sbavature, timbri letti come lettere
  const JUNK = /^[|!¦\\/_—–=~‘’'"`«»:;,.\-()\[\]{}°*•·]+$/;
  const junk = w => {
    const t = (w.text || '').trim();
    const c = w.confidence ?? 0;
    return !t || JUNK.test(t) || (c < 45 && t.length <= 2 && !/^\d+$/.test(t)) || (c < 20 && t.length <= 3) || (c < 10 && !/[\p{L}\p{N}]{3,}/u.test(t));
  };
  await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '6' }));
  try {
    for (const t of tables) {
      // i pezzi delle linee della griglia (anche storte: ogni pezzo segue la linea)
      const segs = t.lines || [];
      for (const c of t.cells) {
        onCell?.(done++, total);
        c.lines = [];
        if (only && !only(c)) {
          c.skipped = true;
          continue;
        } // cella già letta bene dalla pagina: niente rilettura
        // la cella vera (i 4 angoli: le linee della scansione possono essere storte) e il rettangolo che la contiene
        const q = c.quad || [
          [c.x0, c.y0],
          [c.x1, c.y0],
          [c.x1, c.y1],
          [c.x0, c.y1],
        ];
        let x0 = Math.round(Math.min(q[0][0], q[3][0])) + 1,
          y0 = Math.round(Math.min(q[0][1], q[1][1])) + 1,
          x1 = Math.round(Math.max(q[1][0], q[2][0])) - 1,
          y1 = Math.round(Math.max(q[2][1], q[3][1])) - 1;
        x0 = clamp(x0, 0, W);
        x1 = clamp(x1, 0, W);
        y0 = clamp(y0, 0, H);
        y1 = clamp(y1, 0, H);
        if (x1 - x0 < 6 || y1 - y0 < 6) continue;
        // la cella con le linee della griglia cancellate (e fuori dalla cella tutto bianco)
        const cw = x1 - x0,
          chh = y1 - y0;
        const cv1 = h('canvas', { width: cw, height: chh });
        const c1 = cv1.getContext('2d', { willReadFrequently: true });
        c1.drawImage(prep.canvas, x0, y0, cw, chh, 0, 0, cw, chh);
        c1.fillStyle = '#fff';
        const grow = 1; // solo la linea: le lettere che la toccano non devono perdere pezzi
        for (const sg of segs) {
          if (sg.x1 < x0 || sg.x0 > x1 || sg.y1 < y0 || sg.y0 > y1) continue;
          c1.fillRect(sg.x0 - x0 - grow, sg.y0 - y0 - grow, sg.x1 - sg.x0 + 2 * grow, sg.y1 - sg.y0 + 2 * grow);
        }
        if (c.quad) {
          c1.beginPath();
          c1.rect(-2, -2, cw + 4, chh + 4);
          c1.moveTo(q[0][0] - x0, q[0][1] - y0);
          for (const k of [1, 2, 3]) c1.lineTo(q[k][0] - x0, q[k][1] - y0);
          c1.closePath();
          c1.fill('evenodd');
        }
        const d = c1.getImageData(0, 0, cw, chh).data;
        // ciò che resta delle linee (ombre della scansione) ai bordi: righe o colonne quasi tutte scure
        const lum = (x, y) => {
          const i = (y * cw + x) * 4;
          return (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        };
        const dark = (x, y) => lum(x, y) < 150;
        let ax0 = 0,
          ay0 = 0,
          ax1 = cw,
          ay1 = chh;
        // resti delle linee ai bordi (anche grigi, tipici della scansione): si salta la fascia di bordo finché è «linea»
        // una linea è inchiostro continuo per gran parte del lato (il testo ha sempre degli spazi bianchi in mezzo)
        const rowInk = y => {
          let best = 0,
            run = 0;
          for (let x = ax0; x < ax1; x++) {
            if (lum(x, y) < 205) {
              if (++run > best) best = run;
            } else run = 0;
          }
          return best / Math.max(1, ax1 - ax0);
        };
        const colInk = x => {
          let best = 0,
            run = 0;
          for (let y = ay0; y < ay1; y++) {
            if (lum(x, y) < 205) {
              if (++run > best) best = run;
            } else run = 0;
          }
          return best / Math.max(1, ay1 - ay0);
        };
        // una linea vicino al bordo (anche se la griglia trovata è spostata di qualche pixel): l'ultima colonna/riga «piena» entro la fascia
        const lim = Math.round(scale * 6);
        for (let pass = 0; pass < 2; pass++) {
          let k;
          for (k = Math.min(ay0 + lim, ay1 - 3); k >= ay0; k--)
            if (rowInk(k) > 0.4) {
              ay0 = k + 1;
              break;
            }
          for (k = Math.max(ay1 - 1 - lim, ay0 + 2); k < ay1; k++)
            if (rowInk(k) > 0.4) {
              ay1 = k;
              break;
            }
          for (k = Math.min(ax0 + lim, ax1 - 3); k >= ax0; k--)
            if (colInk(k) > 0.4) {
              ax0 = k + 1;
              break;
            }
          for (k = Math.max(ax1 - 1 - lim, ax0 + 2); k < ax1; k++)
            if (colInk(k) > 0.4) {
              ax1 = k;
              break;
            }
          for (let q = 0; q < 4 && ay0 < ay1 - 2 && rowInk(ay0) > 0.22; q++) ay0++;
          for (let q = 0; q < 4 && ay1 > ay0 + 2 && rowInk(ay1 - 1) > 0.22; q++) ay1--;
          for (let q = 0; q < 4 && ax0 < ax1 - 2 && colInk(ax0) > 0.22; q++) ax0++;
          for (let q = 0; q < 4 && ax1 > ax0 + 2 && colInk(ax1 - 1) > 0.22; q++) ax1--;
        }
        // e una riga/colonna di sicurezza in più, per non lasciare l'ombra del bordo attaccata alla prima lettera
        if (ax0 > 0) ax0 = Math.min(ax1 - 2, ax0 + 1);
        if (ax1 < cw) ax1 = Math.max(ax0 + 2, ax1 - 1);
        if (ay0 > 0) ay0 = Math.min(ay1 - 2, ay0 + 1);
        if (ay1 < chh) ay1 = Math.max(ay0 + 2, ay1 - 1);
        let bx0 = ax1,
          by0 = ay1,
          bx1 = ax0,
          by1 = ay0,
          ink = 0;
        for (let y = ay0; y < ay1; y++)
          for (let x = ax0; x < ax1; x++)
            if (dark(x, y)) {
              ink++;
              if (x < bx0) bx0 = x;
              if (x > bx1) bx1 = x;
              if (y < by0) by0 = y;
              if (y > by1) by1 = y;
            }
        if (ink < 12 || bx1 - bx0 < 3 || by1 - by0 < 4) {
          cv1.width = cv1.height = 0;
          continue;
        }
        c.ink = { x0: x0 + bx0, y0: y0 + by0, x1: x0 + bx1 + 1, y1: y0 + by1 + 1 };
        const m = Math.round(2 * scale);
        const cx0 = Math.max(ax0, bx0 - m),
          cy0 = Math.max(ay0, by0 - m),
          cx1 = Math.min(ax1, bx1 + m + 1),
          cy1 = Math.min(ay1, by1 + m + 1);
        // ingrandimento secondo l'altezza delle righe di testo della cella (Tesseract legge meglio lettere alte ~40 px)
        const runs = [];
        let rs = -1;
        for (let y = by0; y <= by1 + 1; y++) {
          let n = 0;
          if (y <= by1)
            for (let x = bx0; x <= bx1; x++)
              if (dark(x, y)) {
                n++;
                if (n > 1) break;
              }
          if (n > 1 && rs < 0) rs = y;
          else if (n <= 1 && rs >= 0) {
            runs.push(y - rs);
            rs = -1;
          }
        }
        const lh = runs.length ? runs.sort((a, b) => a - b)[runs.length >> 1] : 30;
        const upC = clamp(Math.ceil(36 / Math.max(6, lh)), up, 4);
        const pad = 14;
        const cv = h('canvas', { width: (cx1 - cx0) * upC + pad * 2, height: (cy1 - cy0) * upC + pad * 2 });
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, cv.width, cv.height);
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(cv1, cx0, cy0, cx1 - cx0, cy1 - cy0, pad, pad, (cx1 - cx0) * upC, (cy1 - cy0) * upC);
        cv1.width = cv1.height = 0;
        if (window.__cellDbg) window.__cellDbg.push({ r0: c.r0, c0: c.c0, url: cv.toDataURL() });
        Busy.check();
        const { data } = await Busy.until(worker.recognize(canvasToTess(cv), {}, TESS_OUT));
        cv.width = cv.height = 0;
        const back = b => ({
          x0: x0 + cx0 + (b.x0 - pad) / upC,
          y0: y0 + cy0 + (b.y0 - pad) / upC,
          x1: x0 + cx0 + (b.x1 - pad) / upC,
          y1: y0 + cy0 + (b.y1 - pad) / upC,
        });
        // segni a mano (crocette, spunte): mai letti come testo; restano come segno ✗ al loro posto e in c.marks (px) per chi li disegna
        const raw = (data.lines || []).flatMap(ln => (ln.words || []).filter(w => (w.text || '').trim() && w.bbox));
        const mk = ImgKit.cellMarks(
          g,
          W,
          H,
          scale,
          c,
          raw.map(w => ({ ...back(w.bbox), t: w.text, conf: w.confidence ?? 0 })),
        );
        const markOf = new Set([...mk.words].map(i => raw[i]));
        if (window.__tabcap) c._raw = raw.map(w => [w.text, Math.round(w.confidence), back(w.bbox)]);
        const lines = [];
        for (const ln of data.lines || []) {
          let ws = (ln.words || []).filter(w => (w.text || '').trim() && !markOf.has(w));
          // via i segni isolati (pezzi di linee, sbavature) e le parole quasi illeggibili
          // ma «/» «–» stampati fra due parole («MODESTO / ELEVATO») restano
          const sep = (w, k) =>
            /^[\/\-–—]$/.test((w.text || '').trim()) &&
            (w.confidence ?? 0) >= 85 &&
            k > 0 &&
            k < ws.length - 1 &&
            /[\p{L}\p{N}]/u.test(ws[k - 1].text || '') &&
            /[\p{L}\p{N}]/u.test(ws[k + 1].text || '');
          ws = ws.filter((w, k) => !junk(w) || sep(w, k));
          if (!ws.length) continue;
          // simboli attaccati alla parola: «|8.623,73» «‘08/04/2024» «DYLAN|»
          for (const w of ws)
            w.text = w.text
              .trim()
              .replace(/^[|¦‘’`_=~]+/, '')
              .replace(/[|¦‘’`_=~]+$/, '');
          ws = ws.filter(w => w.text);
          if (!ws.length) continue;
          lines.push({ ...ln, bbox: back(ln.bbox), text: ws.map(w => w.text).join(' '), words: ws.map(w => ({ ...w, bbox: back(w.bbox) })) });
        }
        if (fix && langs.has('ita')) {
          try {
            OCRFix.correctLines(lines, { log: [], page: 0 });
            sistemaNumeri(lines, { virgole: false });
          } catch (e) {
            console.warn(e);
          }
        }
        c.lines = lines
          .map(l => ({
            text: (l.words || [])
              .map(w => (w.text || '').trim())
              .filter(Boolean)
              .join(' '),
            bbox: l.bbox,
            words: l.words.map(w => ({ t: (w.text || '').trim(), conf: w.confidence ?? 0, ...w.bbox })),
          }))
          .filter(l => l.text);
        // la stessa cella letta nella pagina intera: se quella lettura è nettamente più sicura (la rilettura della cella
        // a volte sbaglia cifre: «7.322,73» → «1.322,13»), vince la lettura della pagina
        if (!mk.marks.length && pageWords.length) {
          const inC = w => {
            const cx = (w.bbox.x0 + w.bbox.x1) / 2,
              cy = (w.bbox.y0 + w.bbox.y1) / 2;
            return cx > x0 && cx < x1 && cy > y0 && cy < y1;
          };
          const pw = pageWords.filter(w => w.bbox && /[\p{L}\p{N}]/u.test(w.text || '') && inC(w)).sort((a, b) => a.bbox.x0 - b.bbox.x0);
          const cw = c.lines.flatMap(l => l.words || []),
            mean = a => a.reduce((t, x) => t + x, 0) / Math.max(1, a.length);
          const pc = mean(pw.map(w => w.confidence ?? 0)),
            cc = mean(cw.map(w => w.conf ?? 0));
          const oneLine =
            pw.length && Math.max(...pw.map(w => w.bbox.y1)) - Math.min(...pw.map(w => w.bbox.y0)) < 1.7 * Math.max(...pw.map(w => w.bbox.y1 - w.bbox.y0));
          // importi, date e IBAN riletti in più modi (ocr-importi.js): valgono più della rilettura della cella, che resta fra le altre
          const riletta = pw.some(w => w.letture) && pw.every(w => w.letture || !/\d/.test(w.text));
          if (pw.length && oneLine && c.lines.length <= 1 && (riletta || (pc >= (cc < 40 ? 75 : 85) && pc >= cc + 15))) {
            const bb = {
              x0: Math.min(...pw.map(w => w.bbox.x0)),
              y0: Math.min(...pw.map(w => w.bbox.y0)),
              x1: Math.max(...pw.map(w => w.bbox.x1)),
              y1: Math.max(...pw.map(w => w.bbox.y1)),
            };
            c.lines = [
              {
                text: pw.map(w => w.text.trim()).join(' '),
                bbox: bb,
                words: pw.map(w => ({ t: w.text.trim(), conf: w.confidence ?? 0, altra: w.altra, letture: w.letture, dubbia: w.dubbia, ...w.bbox })),
              },
            ];
            c.fromPage = true;
          }
          altreLetture(c.lines, pw);
        }
        if (mk.marks.length) {
          c.marks = mk.marks;
          c.mark = mk.marks.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
          // il segno nella riga di testo che attraversa (o una riga sua), nel punto in cui sta
          for (const m of mk.marks) {
            const word = { t: '✗', conf: 100, mark: true, ...m },
              my = (m.y0 + m.y1) / 2;
            const l =
              c.lines.find(l => my >= l.bbox.y0 - 2 && my <= l.bbox.y1 + 2) ||
              c.lines.find(l => Math.min(l.bbox.y1, m.y1) - Math.max(l.bbox.y0, m.y0) > (l.bbox.y1 - l.bbox.y0) * 0.5);
            if (l) {
              const k = l.words.findIndex(w => w.x0 > m.x0);
              l.words.splice(k < 0 ? l.words.length : k, 0, word);
              l.text = l.words.map(w => w.t).join(' ');
              l.bbox = { x0: Math.min(l.bbox.x0, m.x0), y0: l.bbox.y0, x1: Math.max(l.bbox.x1, m.x1), y1: l.bbox.y1 };
            } else {
              c.lines.push({ text: '✗', bbox: { ...m }, words: [word], mark: true });
              c.lines.sort((a, b) => a.bbox.y0 - b.bbox.y0);
            }
          }
        }
      }
    }
  } finally {
    try {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' }));
    } catch {}
  }
  // «777.36» → «777,36»: si decide guardando gli altri importi della pagina, non una cella da sola
  if (fix && langs.has('ita')) virgoleNelleCelle(tables, pageWords);
  return tables;
}
