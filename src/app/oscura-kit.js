import { guessFont, sec, tick, workspace } from './attrezzi-pdf.js';
import { carica, checkbox, pdfSafe, plural, renderPageCanvas, seg, showResult, toast } from './avvio.js';
import { h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, StandardFonts, pdfjsLib, rgb } from './librerie.js';
import { handoff } from './navigazione.js';
import { TESS_OUT, canvasToTess, ocrRecognizePage } from './ocr-motore.js';
import { OCRPrep } from './ocr-preparazione.js';
import { itemCharBox } from './ocr-strumento.js';
import { startRedact } from './oscura.js';
import { ricorda, rifacibile } from './scelte-ricordate.js';
/* Oscura: motore (RedactKit) e più file insieme */
/* =====================================================================
   Oscura PDF — aree disegnate a mano, ricerca di parole e riconoscimento
   automatico dei dati personali (PiiKit), anche nelle scansioni (OCR).
   Il colore di ogni area si adatta allo sfondo: barra nera sul chiaro,
   bianca sullo scuro (oppure come lo sfondo, o sempre nera/bianca); si può
   cambiare area per area. L'oscuramento è definitivo: le pagine toccate
   diventano immagini, il testo sotto le aree non esiste più.
   ===================================================================== */
export const RedactKit = (() => {
  /* testo confrontabile: stessa lunghezza dell'originale, senza accenti, apostrofi e trattini uniformati */
  function normChars(s) {
    let o = '';
    for (const c of s) {
      let d = c.normalize('NFD')[0] || c;
      if (/[‘’`´ʼ]/.test(d)) d = "'";
      else if (/[‐‑‒–—―−]/.test(d)) d = '-';
      else if (/[  -​]/.test(d)) d = ' ';
      o += d.length === 1 ? d : c;
    }
    return o;
  }
  /* indice del testo nativo di una pagina: testo (a capo dove cambia riga) e, per ogni carattere, il pezzo e la posizione */
  async function nativeIndex(pdfjs, p) {
    const page = await pdfjs.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    // righe di pezzi di testo
    const lines = [];
    let line = null,
      prev = null;
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      if (!it.str) {
        if (it.hasEOL) {
          line = null;
          prev = null;
        }
        continue;
      }
      const fh = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
      if (!line || !prev || Math.abs(prev.transform[5] - it.transform[5]) >= fh * 0.5) {
        line = [];
        lines.push(line);
      }
      it._fam = guessFont('', tc.styles[it.fontName]?.fontFamily || '');
      line.push(it);
      if (it.hasEOL) {
        line = null;
        prev = null;
      } else prev = it;
    }
    let text = '';
    const map = [];
    for (const ln of lines) {
      if (text) {
        text += '\n';
        map.push(null);
      }
      // testo spaziato (una lettera per pezzo): lo spazio fra le parole è solo quello più largo del passo delle lettere
      const singles = ln.filter(it => it.str.trim().length === 1).length;
      const gaps = [];
      for (let i = 1; i < ln.length; i++) gaps.push(ln[i].transform[4] - (ln[i - 1].transform[4] + ln[i - 1].width));
      const spaced = ln.length >= 4 && singles >= ln.length * 0.6;
      const lineSpaced = ln.some(it => /^(?:\S ){2,}\S$/.test(it.str));
      const med = spaced ? gaps.slice().sort((x, y) => x - y)[gaps.length >> 1] : 0;
      ln.forEach((it, i) => {
        const fh = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
        if (i) {
          const gap = gaps[i - 1];
          const space = spaced ? gap > med + fh * 0.18 : gap > fh * 0.15;
          if (space && !/\s$/.test(text) && !/^\s/.test(it.str)) {
            text += ' ';
            map.push(null);
          }
        }
        const run = { box: (k0, k1) => itemCharBox(it, k0, k1, vp) };
        // nei pezzi di una lettera sola, lo spazio dentro il pezzo non conta come separatore di parole
        // pezzo spaziato «L i b e r t à» (pdf.js mette uno spazio fra le lettere distanziate): si legge «Libertà»
        const inner = /^(?:\S ){2,}\S$/.test(it.str) || (lineSpaced && /^(?:\S ){1,}\S$/.test(it.str));
        for (let k = 0; k < it.str.length; k++) {
          if ((inner || (spaced && it.str.length <= 2)) && /\s/.test(it.str[k])) continue;
          text += it.str[k];
          map.push({ run, k });
        }
      });
    }
    return { text, norm: normChars(text), map, ocr: false };
  }
  /* indice di una pagina scansionata: le parole lette dall'OCR, riportate nelle coordinate della pagina */
  async function ocrIndex(worker, pdfjs, p, { skip = null } = {}) {
    const { PageText } = await carica('PageText');
    const { data, prep, r } = await ocrRecognizePage(worker, pdfjs, p, { dpi: 300, auto: true, fix: true, langs: new Set(['ita']), pixels: false });
    const Mi = OCRPrep.inv(prep.M);
    const toPt = (x, y) => OCRPrep.apply(Mi, x, y).map(v => v / r.scale);
    let text = '';
    const map = [];
    const lines = (data.lines || []).slice().sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
    for (const ln of lines) {
      let ws = (ln.words || []).filter(w => (w.text || '').trim() && (w.confidence ?? 0) >= 20).sort((a, b) => a.bbox.x0 - b.bbox.x0);
      // pagina mista: le parole già nel testo del PDF non si ripetono
      if (skip?.length)
        ws = ws.filter(w => {
          const a = toPt(w.bbox.x0, w.bbox.y0),
            b = toPt(w.bbox.x1, w.bbox.y1);
          return !PageText.covered(skip, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        });
      if (!ws.length) continue;
      if (text) {
        text += '\n';
        map.push(null);
      }
      // riga spaziata (una lettera per parola): lo spazio vero è solo quello più largo del passo delle lettere
      const lh = ln.bbox.y1 - ln.bbox.y0 || 20;
      const spaced = ws.length >= 4 && ws.filter(w => w.text.trim().length === 1).length >= ws.length * 0.6;
      const gaps = ws.slice(1).map((w, i) => w.bbox.x0 - ws[i].bbox.x1);
      const med = spaced ? gaps.slice().sort((x, y) => x - y)[gaps.length >> 1] : 0;
      ws.forEach((w, wi) => {
        if (wi && (!spaced || gaps[wi - 1] > med + lh * 0.3)) {
          text += ' ';
          map.push(null);
        }
        const t = w.text.trim(),
          b = w.bbox,
          L = t.length;
        const run = {
          conf: w.confidence ?? 100,
          L,
          box: (k0, k1) => {
            const xa = b.x0 + ((b.x1 - b.x0) * k0) / L,
              xb = b.x0 + ((b.x1 - b.x0) * k1) / L,
              pad = (b.y1 - b.y0) * 0.12;
            const pts = [
              [xa, b.y0 - pad],
              [xb, b.y0 - pad],
              [xa, b.y1 + pad],
              [xb, b.y1 + pad],
            ].map(([x, y]) => toPt(x, y));
            const xs = pts.map(q => q[0]),
              ys = pts.map(q => q[1]);
            return { x: Math.min(...xs) - 1, y: Math.min(...ys) - 1, w: Math.max(...xs) - Math.min(...xs) + 2, h: Math.max(...ys) - Math.min(...ys) + 2 };
          },
        };
        for (let k = 0; k < L; k++) {
          text += t[k];
          map.push({ run, k });
        }
      });
    }
    if (r.canvas) r.canvas.width = r.canvas.height = 0;
    prep.release?.();
    return { text, norm: normChars(text), map, ocr: true };
  }
  /* i rettangoli (in punti, dall'alto) di un intervallo di caratteri dell'indice */
  function boxesOf(idx, from, to) {
    const groups = [];
    for (let i = from; i < to; i++) {
      const m = idx.map[i];
      if (!m || /\s/.test(idx.text[i])) continue; // gli spazi (anche i pezzi «vuoti» larghi fra le colonne) non si coprono
      const g = groups[groups.length - 1];
      if (g && g.run === m.run && g.k1 === m.k) g.k1 = m.k + 1;
      else groups.push({ run: m.run, k0: m.k, k1: m.k + 1 });
    }
    // parola letta dall'OCR: le posizioni delle lettere sono stimate; se il dato ne copre buona parte si copre la parola intera
    // (altrimenti un pezzo, «1804,» o «35.», può restare leggibile ai bordi)
    return groups.map(g => (g.run.L && g.k1 - g.k0 >= g.run.L * 0.5 ? g.run.box(0, g.run.L) : g.run.box(g.k0, g.k1)));
  }
  /* la ricerca: senza accenti, con spazi elastici fra le lettere (testi spaziati o spezzati in pezzi) */
  function queryRegex(q, { regex = false, cs = false } = {}) {
    if (regex) return new RegExp(q, 'g' + (cs ? '' : 'i') + 'u');
    const n = normChars(q.trim());
    const parts = [];
    for (const ch of n) {
      if (/\s/.test(ch)) {
        if (parts[parts.length - 1] !== '\\s*') parts.push('\\s*');
        continue;
      }
      if (parts.length && parts[parts.length - 1] !== '\\s*') parts.push('[ \\u00AD]?');
      parts.push(ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    }
    return new RegExp(parts.join(''), 'g' + (cs ? '' : 'i') + 'u');
  }
  const lum = hex => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  };
  /* colore effettivo dell'area */
  function fillOf(b, mode) {
    const m = b.color && b.color !== 'auto' ? b.color : mode;
    if (m === '#000000' || m === '#FFFFFF') return m;
    const bg = b.bg || '#FFFFFF';
    if (m === 'match') return bg;
    return lum(bg) < 115 ? '#FFFFFF' : '#000000'; // automatico: barra a contrasto con lo sfondo
  }
  /* due indici in uno (testo del PDF + parole lette dalla scansione), riga per riga nella posizione vera sulla pagina:
     così l'etichetta stampata («nato/a a», «cognome e nome») e il valore scritto dopo stanno sulla stessa riga */
  function mergeIdx(a, b) {
    if (!b.text) return a;
    if (!a.text) return b;
    const words = idx => {
      const out = [],
        re = /\S+/g;
      let m;
      while ((m = re.exec(idx.text))) {
        const bx = boxesOf(idx, m.index, m.index + m[0].length);
        if (!bx.length) continue;
        const y0 = Math.min(...bx.map(q => q.y)),
          y1 = Math.max(...bx.map(q => q.y + q.h));
        out.push({
          t: m[0],
          map: idx.map.slice(m.index, m.index + m[0].length),
          x0: Math.min(...bx.map(q => q.x)),
          x1: Math.max(...bx.map(q => q.x + q.w)),
          cy: (y0 + y1) / 2,
          h: y1 - y0,
          ocr: idx.ocr,
        });
      }
      return out;
    };
    const all = [...words(a), ...words(b)].sort((p, q) => p.cy - q.cy || p.x0 - q.x0),
      lines = [];
    for (const w of all) {
      const L = lines.find(l => Math.abs(l.cy - w.cy) < Math.min(l.h, w.h) * 0.5);
      if (L) L.ws.push(w);
      else lines.push({ cy: w.cy, h: w.h, ws: [w] });
    }
    // frammenti di uno o due segni letti dalla scansione in mezzo al testo scritto (bordi delle caselle letti come «1», «|»): via
    for (const L of lines) {
      L.ws.sort((p, q) => p.x0 - q.x0);
      L.ws = L.ws.filter(
        (w, i, ws) =>
          !(
            w.ocr &&
            w.t.length <= 2 &&
            ws[i - 1] &&
            ws[i + 1] &&
            !ws[i - 1].ocr &&
            !ws[i + 1].ocr &&
            w.x0 - ws[i - 1].x1 < w.h * 1.5 &&
            ws[i + 1].x0 - w.x1 < w.h * 1.5
          ),
      );
    }
    let text = '';
    const map = [];
    for (const L of lines.sort((p, q) => p.cy - q.cy)) {
      if (text) {
        text += '\n';
        map.push(null);
      }
      L.ws.forEach((w, i) => {
        if (i) {
          text += ' ';
          map.push(null);
        }
        text += w.t;
        map.push(...w.map);
      });
    }
    return { text, norm: normChars(text), map, ocr: true };
  }
  /* il testo della pagina è tutto invisibile (lo strato di un OCR fatto altrove)? */
  async function invisibleText(pdfjs, p) {
    try {
      const page = await pdfjs.getPage(p),
        ops = await page.getOperatorList(),
        O = pdfjsLib.OPS;
      let tr = 0,
        vis = 0,
        inv = 0;
      ops.fnArray.forEach((fn, k) => {
        if (fn === O.setTextRenderingMode) tr = ops.argsArray[k]?.[0] & 3;
        else if (fn === O.showText || fn === O.showSpacedText || fn === O.nextLineShowText || fn === O.nextLineSetSpacingShowText) {
          if (tr === 3) inv++;
          else vis++;
        }
      });
      return inv > 0 && vis === 0;
    } catch {
      return false;
    }
  }
  /* le parole di un indice, con i loro riquadri (per sceglierle con un clic) */
  function wordsOf(idx) {
    const out = [],
      re = /[^\s]+/g;
    let m;
    while ((m = re.exec(idx.text))) {
      const bx = boxesOf(idx, m.index, m.index + m[0].length);
      if (bx.length)
        out.push({
          s: m.index,
          e: m.index + m[0].length,
          t: m[0],
          boxes: bx,
          conf: idx.map[m.index]?.run?.conf ?? 100,
          line: idx.text.slice(0, m.index).split('\n').length - 1,
        });
    }
    return out;
  }
  /* righe di caratteri in una foto (targhe, cartelli, didascalie): segni d'inchiostro di altezza simile, allineati e
     vicini, su uno sfondo uniforme. Il rumore e le forme di una foto non hanno né l'allineamento né lo sfondo uniforme.
     img: { w, h, a (RGBA), s (px per pt) } → zone in pt, le più probabili prima (al più 12) */
  function textZones(img) {
    const median = v => {
      if (!v.length) return 0;
      const s2 = v.slice().sort((p, q) => p - q);
      return s2[s2.length >> 1];
    };
    const { w: W, h: H, a } = img,
      n = W * H,
      g = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (a[j] * 77 + a[j + 1] * 150 + a[j + 2] * 29) >> 8;
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        row += g[y * W + x];
        I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row;
      }
    }
    const R = 12,
      mean = (x, y) => {
        const x0 = Math.max(0, x - R),
          y0 = Math.max(0, y - R),
          x1 = Math.min(W, x + R + 1),
          y1 = Math.min(H, y + R + 1);
        return (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      };
    const zones = [];
    for (const dark of [true, false]) {
      const m = new Uint8Array(n);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const v = g[y * W + x],
            mu = mean(x, y);
          if (dark ? v < mu - 18 : v > mu + 18) m[y * W + x] = 1;
        }
      // componenti connesse (4 vicini)
      const comps = [],
        stack = new Int32Array(n);
      for (let i0 = 0; i0 < n; i0++) {
        if (m[i0] !== 1) continue;
        let sp = 0,
          cnt = 0,
          x0 = W,
          x1 = -1,
          y0 = H,
          y1 = -1;
        stack[sp++] = i0;
        m[i0] = 2;
        while (sp) {
          const i = stack[--sp],
            x = i % W,
            y = (i - x) / W;
          cnt++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (x > 0 && m[i - 1] === 1) {
            m[i - 1] = 2;
            stack[sp++] = i - 1;
          }
          if (x < W - 1 && m[i + 1] === 1) {
            m[i + 1] = 2;
            stack[sp++] = i + 1;
          }
          if (y > 0 && m[i - W] === 1) {
            m[i - W] = 2;
            stack[sp++] = i - W;
          }
          if (y < H - 1 && m[i + W] === 1) {
            m[i + W] = 2;
            stack[sp++] = i + W;
          }
        }
        const cw = x1 - x0 + 1,
          ch = y1 - y0 + 1,
          fill = cnt / (cw * ch);
        if (ch >= 7 && ch <= 70 && cw <= ch * 1.6 && cnt >= 8 && fill >= 0.12 && fill <= 0.95) comps.push({ x0, x1, y0, y1, h: ch, cy: (y0 + y1) / 2 });
        if (comps.length > 60000) break;
      }
      comps.sort((p, q) => p.x0 - q.x0);
      const par = comps.map((_, i) => i),
        find = i => {
          while (par[i] !== i) i = par[i] = par[par[i]];
          return i;
        };
      for (let i = 0; i < comps.length; i++) {
        const A = comps[i];
        for (let j = i + 1; j < comps.length && comps[j].x0 <= A.x1 + A.h * 1.3; j++) {
          const B = comps[j],
            r = B.h / A.h;
          if (r < 0.6 || r > 1.6 || Math.abs(B.cy - A.cy) > Math.max(A.h, B.h) * 0.35 || B.x0 < A.x1 - A.h * 0.3) continue;
          par[find(j)] = find(i);
        }
      }
      const groups = new Map();
      comps.forEach((c, i) => {
        const r = find(i);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push(c);
      });
      for (const G of groups.values()) {
        if (G.length < 3) continue;
        const mh = median(G.map(c => c.h)),
          x0 = Math.min(...G.map(c => c.x0)),
          x1 = Math.max(...G.map(c => c.x1)),
          y0 = Math.min(...G.map(c => c.y0)),
          y1 = Math.max(...G.map(c => c.y1));
        if (x1 - x0 < mh * 2.5 || y1 - y0 > mh * 2.2) continue;
        // sfondo uniforme attorno ai segni (targa, cartello, didascalia)
        const e = Math.round(mh * 0.4),
          bx0 = Math.max(0, x0 - e),
          bx1 = Math.min(W - 1, x1 + e),
          by0 = Math.max(0, y0 - e),
          by1 = Math.min(H - 1, y1 + e),
          vals = [];
        for (let y = by0; y <= by1; y += 2) for (let x = bx0; x <= bx1; x += 2) if (!m[y * W + x]) vals.push(g[y * W + x]);
        if (vals.length < 20) continue;
        const md = median(vals),
          plain = vals.filter(v => Math.abs(v - md) < 28).length / vals.length;
        if (plain < 0.55) continue;
        zones.push({ x0: bx0 / img.s, y0: by0 / img.s, x1: (bx1 + 1) / img.s, y1: (by1 + 1) / img.s, score: G.length * plain });
      }
    }
    return zones.sort((p, q) => q.score - p.score).slice(0, 12);
  }
  /* le zone lette una per una, ad alta risoluzione, come righe di testo; le parole già lette (skip) non si ripetono */
  async function ocrZones(worker, pdfjs, p, zones, { skip = null } = {}) {
    const { PageText } = await carica('PageText');
    if (!zones.length) return { text: '', norm: '', map: [], ocr: true };
    const r = await renderPageCanvas(pdfjs, p, 300, { maxPixels: 40e6 }),
      k = r.scale;
    let text = '';
    const map = [];
    try {
      await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '7' }));
      for (const z of zones) {
        const X0 = Math.max(0, Math.floor(z.x0 * k)),
          Y0 = Math.max(0, Math.floor(z.y0 * k)),
          X1 = Math.min(r.canvas.width, Math.ceil(z.x1 * k)),
          Y1 = Math.min(r.canvas.height, Math.ceil(z.y1 * k));
        if (X1 - X0 < 8 || Y1 - Y0 < 8) continue;
        const c = document.createElement('canvas');
        c.width = X1 - X0;
        c.height = Y1 - Y0;
        c.getContext('2d').drawImage(r.canvas, X0, Y0, c.width, c.height, 0, 0, c.width, c.height);
        const { data } = await Busy.until(worker.recognize(canvasToTess(c), {}, TESS_OUT));
        c.width = c.height = 0;
        for (const ln of data.lines || []) {
          let ws = (ln.words || []).filter(w => (w.text || '').trim() && (w.confidence ?? 0) >= 45 && /[\p{L}\p{N}]/u.test(w.text));
          const toPt = (x, y) => [(X0 + x) / k, (Y0 + y) / k];
          if (skip?.length)
            ws = ws.filter(w => {
              const a2 = toPt(w.bbox.x0, w.bbox.y0),
                b2 = toPt(w.bbox.x1, w.bbox.y1);
              return !PageText.covered(skip, a2[0], a2[1], b2[0], b2[1]);
            });
          if (!ws.length) continue;
          if (text) {
            text += '\n';
            map.push(null);
          }
          ws.forEach((w, wi) => {
            if (wi) {
              text += ' ';
              map.push(null);
            }
            const t = w.text.trim(),
              b = w.bbox,
              L = t.length;
            const run = {
              box: (k0, k1) => {
                const xa = b.x0 + ((b.x1 - b.x0) * k0) / L,
                  xb = b.x0 + ((b.x1 - b.x0) * k1) / L,
                  pad = (b.y1 - b.y0) * 0.12;
                const [x0, y0] = toPt(xa, b.y0 - pad),
                  [x1, y1] = toPt(xb, b.y1 + pad);
                return { x: x0 - 1, y: y0 - 1, w: x1 - x0 + 2, h: y1 - y0 + 2 };
              },
            };
            for (let q = 0; q < L; q++) {
              text += t[q];
              map.push({ run, k: q });
            }
          });
        }
      }
    } finally {
      try {
        await Busy.until(worker.setParameters({ tessedit_pageseg_mode: '3' }));
      } catch {}
      r.canvas.width = r.canvas.height = 0;
    }
    return { text, norm: normChars(text), map, ocr: true };
  }
  // parole già lette di un indice, come riquadri (per non rileggerle)
  const boxesOfIdx = idx => {
    const out = [],
      re = /\S+/g;
    let m;
    while ((m = re.exec(idx.text))) for (const b of boxesOf(idx, m.index, m.index + m[0].length)) out.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h });
    return out;
  };
  /* —— parole coperte: dove compare una frase, che cosa sta sotto un'area —— */
  const sopra = (q, r) => Math.max(0, Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x)) * Math.max(0, Math.min(q.y + q.h, r.y + r.h) - Math.max(q.y, r.y));
  const coperto = (q, aree) => aree.some(r => sopra(q, r) > q.w * q.h * 0.6);
  const LETTERA = /[\p{L}\p{N}]/u;
  const pulita = t => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  // solo lettere e cifre: per dire se due scritte sono la stessa
  const keyOf = t =>
    normChars(String(t || ''))
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  // dove compare una frase nella pagina: un elenco di riquadri per ogni volta (parole intere)
  function dove(idx, frase) {
    const re = queryRegex(frase),
      out = [];
    let m;
    while ((m = re.exec(idx.norm))) {
      if (!m[0].length) re.lastIndex++;
      const fine = m.index + m[0].length;
      if ((LETTERA.test(m[0][0]) && LETTERA.test(idx.norm[m.index - 1] || '')) || (LETTERA.test(m[0].at(-1)) && LETTERA.test(idx.norm[fine] || ''))) continue;
      const l = boxesOf(idx, m.index, fine);
      if (l.length) out.push(l);
    }
    return out;
  }
  // le parole (wordsOf) che un'area copre, riga per riga
  function frasiSotto(parole, area) {
    const righe = [];
    let prec = -2;
    parole.forEach((w, i) => {
      if (!w.boxes.every(q => coperto(q, [area]))) return;
      if (prec === i - 1 && parole[prec].line === w.line) righe.at(-1).push(w.t);
      else righe.push([w.t]);
      prec = i;
    });
    return righe.map(l => l.join(' '));
  }
  // riquadri delle parole scelte: sulla stessa riga si uniscono in una barra sola (spazi compresi)
  function joinBoxes(list) {
    const out = [];
    for (const b of list.slice().sort((p, q) => p.y - q.y || p.x - q.x)) {
      const o = out.find(
        q => Math.min(q.y + q.h, b.y + b.h) - Math.max(q.y, b.y) > Math.min(q.h, b.h) * 0.5 && b.x - (q.x + q.w) < Math.max(q.h, b.h) * 1.6 && b.x >= q.x - 1,
      );
      if (o) {
        const x1 = Math.max(o.x + o.w, b.x + b.w),
          y0 = Math.min(o.y, b.y),
          y1 = Math.max(o.y + o.h, b.y + b.h);
        o.w = x1 - o.x;
        o.y = y0;
        o.h = y1 - y0;
        o.t = (o.t ? o.t + ' ' : '') + (b.t || '');
      } else out.push({ ...b });
    }
    return out;
  }
  return {
    keyOf,
    sopra,
    coperto,
    pulita,
    dove,
    frasiSotto,
    joinBoxes,
    normChars,
    nativeIndex,
    ocrIndex,
    mergeIdx,
    invisibleText,
    wordsOf,
    boxesOf,
    queryRegex,
    fillOf,
    lum,
    textZones,
    ocrZones,
    boxesOfIdx,
  };
})();

// modelli di Oscura: quali categorie si scelgono da sole dopo la ricerca (le altre restano nell'elenco, da spuntare)
export const REDACT_MODELS = (() => {
  const ID_CATS = ['nome', 'ente', 'cf', 'piva', 'iban', 'carta', 'email', 'tel', 'indirizzo', 'luogo', 'catasto', 'nascita', 'doc', 'targa', 'utenza', 'web'];
  return {
    gdpr: { label: 'Tutti i dati (GDPR)', cats: null },
    albo: { label: 'Pubblicazione (albo)', cats: [...ID_CATS, 'sanita', 'giudiziari', 'particolari', 'segno'] },
    sanita: { label: 'Sanità', cats: [...ID_CATS, 'sanita', 'particolari'] },
    id: { label: 'Solo identificativi', cats: ID_CATS },
  };
})();

/* —— Oscura su più file: stesso modello e stesse parole su ciascun file, ricerca e oscuramento automatici con la verifica
   completa del file singolo, poi un archivio con i file oscurati e un rapporto unico. Ogni file si può riaprire da solo
   per rivederlo a mano. —— */
export async function startRedactMany(stage, files) {
  const st = { model: 'gdpr', color: 'match', clean: true, meta: true, verify: true };
  ricorda('oscura', st, ['model', 'color'], { rimetti() {} }); // le stesse di un file solo
  const rows = files.map(f => ({ f, state: 'wait', res: null, err: null }));
  const list = h('div', { class: 'filelist rd-many' });
  const wordsIn = h('textarea', {
    class: 'input rd-words',
    rows: 4,
    placeholder: "Una per riga: es. il nome di un'azienda o di un progetto",
    'aria-label': 'Parole da oscurare in tutti i file',
  });
  const draw = () =>
    list.replaceChildren(
      ...rows.map((r, i) => {
        const R = r.res,
          tone = r.err ? 'danger' : R?.warn ? 'warn' : R && !R.none ? 'ok' : 'muted';
        const status = r.err
          ? `Non riuscito: ${r.err}`
          : r.state === 'run'
            ? 'in lavorazione…'
            : !R
              ? 'in attesa'
              : R.none
                ? R.note
                : `${plural(R.areas, 'area oscurata', 'aree oscurate')} su ${plural(R.pages, 'pagina', 'pagine')}${R.outside ? ` · ${plural(R.outside, 'dato', 'dati')} fuori dal testo tolti` : ''} · ${R.warn ? 'da controllare' : R.verified ? 'verificato' : 'non verificato'}`;
        return h(
          'div',
          { class: 'filerow rd-row', dataset: { state: r.err ? 'err' : R?.warn ? 'warn' : R?.none ? 'none' : R ? 'ok' : r.state } },
          h(
            'div',
            { class: 'fr-info' },
            h('div', { class: 'fr-name' }, `${i + 1}. ${r.f.name}`),
            h('div', { class: 'small', style: { color: `var(--${tone === 'muted' ? 'ink-2' : tone})`, fontWeight: tone === 'muted' ? 400 : 650 } }, status),
            R && R.warn ? h('div', { class: 'muted small' }, R.note) : null,
          ),
          h(
            'button',
            { class: 'btn sm', title: 'Apri questo file da solo in Oscura, per scegliere a mano che cosa coprire', onclick: () => handoff('oscura', [r.f]) },
            ic('eye', 16),
            'Rivedi da solo',
          ),
        );
      }),
    );
  draw();
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('redact', 18), `Oscura ${files.length} file`);
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar', style: { maxWidth: '820px', margin: '0 auto 16px' } },
        h('div', { class: 'tb-title' }, `Oscura ${files.length} file insieme`),
      ),
      list,
    ),
    [
      sec(
        'Che cosa oscurare',
        h(
          'label',
          { class: 'field' },
          'Modello',
          rifacibile(() =>
            h(
              'select',
              { class: 'input rd-model', onchange: e => (st.model = e.target.value) },
              ...Object.entries(REDACT_MODELS).map(([k, m]) => h('option', { value: k, selected: k === st.model }, m.label)),
            ),
          ),
        ),
        h(
          'div',
          { class: 'muted small' },
          'In ogni file si cercano da soli nomi, codici fiscali, IBAN, telefoni, e-mail, indirizzi e gli altri dati del modello, anche nelle scansioni.',
        ),
        h('label', { class: 'field', style: { marginTop: '8px' } }, 'Parole da oscurare sempre', wordsIn),
      ),
      sec(
        'Colore delle aree',
        rifacibile(() =>
          seg(
            [
              ['match', 'Sfondo'],
              ['auto', 'Auto'],
              ['#000000', 'Nero'],
              ['#FFFFFF', 'Bianco'],
            ],
            st.color,
            v => (st.color = v),
          ),
        ),
      ),
      sec(
        'Opzioni',
        checkbox('Togli commenti e note, e i collegamenti a e-mail, telefono o con dati oscurati', st.clean, v => (st.clean = v)),
        checkbox('Rimuovi i metadati del documento', st.meta, v => (st.meta = v), 'Autore, titolo, software e date di creazione.'),
        checkbox(
          'Verifica ogni file rileggendolo',
          st.verify,
          v => (st.verify = v),
          'Ogni file prodotto si rilegge per intero (anche con l’OCR): se un dato oscurato si legge ancora, te lo dico.',
        ),
      ),
      h(
        'div',
        { class: 'hint warn' },
        'Oscuramento definitivo e automatico: controlla l’elenco alla fine. Per scegliere a mano su un file, usa «Rivedi da solo».',
      ),
    ],
    [runBtn],
  );
  async function run() {
    const words = wordsIn.value
      .split(/\n+/)
      .map(x => x.trim())
      .filter(x => x.length >= 2);
    rows.forEach(r => {
      r.state = 'wait';
      r.res = null;
      r.err = null;
    });
    draw();
    await withBusy(
      'Oscuramento dei file…',
      async () => {
        for (const [i, r] of rows.entries()) {
          Busy.check();
          Busy.set(i / rows.length, `File ${i + 1} di ${rows.length}: ${r.f.name}`);
          r.state = 'run';
          draw();
          try {
            r.res = await startRedact(null, [r.f], null, { st: { ...st, report: true }, words });
          } catch (e) {
            if (e?.name === 'AbortError' || e?.cancel || /annull/i.test(e?.message || '')) throw e;
            console.warn('oscura', r.f.name, e);
            r.err = (e?.message || 'errore').slice(0, 120);
          }
          r.state = 'done';
          draw();
          await tick();
        }
        const done = rows.filter(r => r.res && r.res.outs.length),
          outs = [];
        for (const r of done) outs.push(r.res.outs[0]);
        if (!outs.length) {
          toast('Nessun file oscurato: in nessuno ho trovato dati da coprire. Usa «Rivedi da solo» per scegliere a mano.', 'error');
          return;
        }
        // rapporto unico: riepilogo di tutti i file, poi il rapporto di ciascuno
        const rep = await PDFDocument.create(),
          f = await rep.embedFont(StandardFonts.Helvetica),
          fb = await rep.embedFont(StandardFonts.HelveticaBold);
        let page = rep.addPage([595.28, 841.89]),
          y = 790;
        const line = (t, { size = 10.5, bold = false, gap = 6 } = {}) => {
          const ws = pdfSafe(f, String(t)).split(' ');
          let cur = '';
          const flush = () => {
            if (y < 60) {
              page = rep.addPage([595.28, 841.89]);
              y = 790;
            }
            page.drawText(cur, { x: 56, y, size, font: bold ? fb : f, color: rgb(0.1, 0.1, 0.15) });
            y -= size + 4;
            cur = '';
          };
          for (const w of ws) {
            if ((bold ? fb : f).widthOfTextAtSize((cur ? cur + ' ' : '') + w, size) > 483) flush();
            cur = (cur ? cur + ' ' : '') + w;
          }
          if (cur) flush();
          y -= gap;
        };
        const now = new Date();
        line(`Rapporto di oscuramento · ${rows.length} file`, { size: 18, bold: true, gap: 10 });
        line(
          `Data: ${now.toLocaleDateString('it-IT')} ore ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} ` +
            `· eseguito con file360 sul dispositivo (nessun caricamento online) · modello: ${REDACT_MODELS[st.model].label}${words.length ? ` · più ${plural(words.length, 'parola indicata', 'parole indicate')}` : ''}`,
          { size: 9.5, gap: 10 },
        );
        for (const [i, r] of rows.entries()) {
          line(`${i + 1}. ${r.f.name}`, { bold: true, gap: 2 });
          const R = r.res;
          line(
            r.err
              ? `Non riuscito: ${r.err}`
              : R.none
                ? 'Nessun dato da oscurare trovato: file non prodotto.'
                : `${plural(R.areas, 'area', 'aree')} su ${plural(R.pages, 'pagina', 'pagine')} · ${Object.entries(R.cats)
                    .map(([k, n]) => `${k} ${n}`)
                    .join(', ')} · ${R.warn ? 'DA CONTROLLARE' : R.verified ? 'verificato per rilettura' : 'non verificato'}`,
            { size: 9.5, gap: 8 },
          );
        }
        for (const r of done) {
          const rb = r.res.outs[1]?.bytes;
          if (!rb) continue;
          try {
            const d = await PDFDocument.load(rb);
            (await rep.copyPages(d, d.getPageIndices())).forEach(p => rep.addPage(p));
          } catch (e) {
            console.warn('rapporto', e);
          }
        }
        rep.setTitle('Rapporto di oscuramento');
        rep.setProducer('file360');
        rep.setCreator('file360');
        outs.push({
          name: `Rapporto di oscuramento (${done.length} file).pdf`,
          bytes: await rep.save(),
          info: 'riepilogo e, per ogni file, che cosa è stato tolto (senza i dati) e le impronte',
        });
        const warnN = done.filter(r => r.res.warn).length,
          errN = rows.filter(r => r.err).length,
          noneN = rows.filter(r => r.res?.none).length;
        const note = `${plural(done.length, 'file oscurato', 'file oscurati')}${warnN ? `, ${warnN} da controllare` : st.verify ? ', tutti verificati per rilettura' : ''}.${noneN ? ` In ${plural(noneN, 'file', 'file')} non ho trovato dati da coprire: ${noneN === 1 ? 'non è stato prodotto' : 'non sono stati prodotti'} (usa «Rivedi da solo»).` : ''}${errN ? ` ${plural(errN, 'file non riuscito', 'file non riusciti')}.` : ''}`;
        showResult(outs, { note, zipName: 'file oscurati.zip', ...(warnN || errN ? { warn: true } : {}) });
      },
      { cancellable: true },
    );
  }
}
