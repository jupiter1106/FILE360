import { FONT_CSS, charOffsets, cloneRead, guessFont, tick, toHex } from '../attrezzi-pdf.js';
import { READ_CACHE, clamp, loadLib, toast } from '../avvio.js';
import { DocxOut } from '../docx-out.js';
import { ExcelKit } from '../excel.js';
import { IS_TOUCH, h } from '../fondamenta.js';
import { FormDetect } from '../form-detect.js';
import { Busy, withBusy } from '../lavori.js';
import { librerie, pdfjsLib, pronte } from '../librerie.js';
import { ocrTableCells } from '../ocr-celle.js';
import { OCR_STATUS, SharedRead, makeOcrWorker, ocrRecognizePage } from '../ocr-motore.js';
import { OCRPrep } from '../ocr-preparazione.js';
import { PT } from '../testo-pdf.js';
import { ScanEdit } from '../../pro/scan-edit.js';
import { PageText } from '../../pro/testo-pagine.js';
/* Modifica PDF: blocchi di testo delle pagine, caratteri, spaziature, parole → righe → celle e paragrafi, scansioni lette con l'OCR */
export function modificaLettura(md) {
  const nid = () => 'e' + ++md.uid;

  // annulla, ripeti e ripristina tutto: il meccanismo comune agli strumenti che modificano. Qui il passo si registra DOPO
  // la modifica (commit); i tasti li gestisce lo strumento (mentre scrivi in una casella valgono quelli del testo)
  const snap = () => JSON.stringify(md.items);
  const applica = arr => {
    // (una pagina aggiunta in fondo dopo quel passo resta vuota e si toglie; se il passo ha testo in una pagina tolta, torna)
    for (let i = 0; i < md.items.length; i++) md.items[i] = arr[i] || [];
    md.pagineMancanti?.(arr, applica);
    md.pagineVuote?.();
    md.firme = new Map(md.items.flatMap(L => (L || []).filter(x => x.type !== 'cover').map(x => [x.id, firmaDi(x)])));
    md.selId = null;
    md.syncUi();
    md.render();
    md.drawProps();
    md.schedulePreview(md.viewer.page - 1);
    md.aggiornaMiniature?.();
  };

  const firmaDi = it => JSON.stringify(md.FIRMA_K.map(k => it[k]));

  function inCima() {
    const nuove = new Map();
    for (let i = 0; i < md.N; i++) {
      const L = md.items[i];
      if (!L?.length) continue;
      const su = [];
      for (const it of L) {
        if (it.type === 'cover') continue;
        const f = firmaDi(it);
        nuove.set(it.id, f);
        const v = md.firme.get(it.id);
        if (v != null && v !== f) su.push(it.id);
      }
      if (!su.length) continue;
      // in cima, nell'ordine in cui erano; le coperture del testo originale restano dove sono (non devono coprire niente di nuovo)
      const s = new Set(su);
      md.items[i] = [...L.filter(x => !s.has(x.id)), ...L.filter(x => s.has(x.id))];
    }
    md.firme = nuove;
  }
  // conPrima: fa parte del passo appena registrato (il testo che passa alla pagina dopo, insieme a quello scritto)
  function commit(conPrima = false) {
    inCima();
    if (md.storia.registra(conPrima)) {
      md.syncUi();
      md.schedulePreview(md.viewer.page - 1);
      md.aggiornaMiniature?.();
    }
  }
  function undo() {
    md.finishEdit();
    md.storia.undo();
  }
  function redo() {
    md.finishEdit();
    md.storia.redo();
  }
  async function restoreAll() {
    md.finishEdit();
    await md.storia.tutto();
  }
  // mentre scrivi in una casella: Ctrl+Z annulla le lettere scritte; se nella casella non hai ancora cambiato nulla, annulla l'azione precedente
  const undoNow = () => {
    if (md.editing && md.editing.el.innerText !== md.editing.t0) return document.execCommand('undo');
    undo();
  };
  const find = id => {
    for (let i = 0; i < md.N; i++) {
      const it = md.items[i].find(x => x.id === id);
      if (it) return { it, pi: i };
    }
    return null;
  };
  const removeItem = id => {
    for (let i = 0; i < md.N; i++) md.items[i] = md.items[i].filter(x => x.id !== id && x.coverOf !== id);
  };

  const getSrcLib = () => md.srcLibP || (md.srcLibP = loadLib(md.doc.bytes));
  const getUsage = () =>
    md.usageP ||
    (md.usageP = getSrcLib()
      .then(l => PT.collectUsage(l))
      .catch(e => {
        console.warn(e);
        return new Map();
      }));

  const normFont = s =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  async function initLocalFonts(interactive) {
    if (md.LF.state === 'unsupported') return false;
    try {
      const ps = await navigator.permissions.query({ name: 'local-fonts' });
      md.LF.state = ps.state;
    } catch {}
    if (md.LF.state === 'granted' || interactive) {
      try {
        md.LF.list = await window.queryLocalFonts();
        md.LF.state = md.LF.list && md.LF.list.length ? 'granted' : 'denied';
      } catch (e) {
        console.warn(e);
        md.LF.state = 'denied';
      }
    }
    return md.LF.state === 'granted';
  }
  async function localFontBytes(name, fam, bold, italic) {
    if (!md.LF.list) return null;
    if (md.lfCache.has(name)) return md.lfCache.get(name);
    const n = normFont(name);
    let fd = md.LF.list.find(f => normFont(f.postscriptName) === n) || md.LF.list.find(f => normFont(f.fullName) === n);
    if (!fd) {
      const base = normFont(name.split(/[,-]/)[0]).replace(/(psmt|mt|ps)$/, '');
      const want = bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'regular';
      const cands = md.LF.list.filter(f => normFont(f.family) === base);
      fd =
        cands.find(f => normFont(f.style).replace('oblique', 'italic') === want) ||
        (want === 'regular' ? cands.find(f => normFont(f.style) === 'normal') : null);
    }
    let bytes = null;
    if (fd) {
      try {
        bytes = new Uint8Array(await (await fd.blob()).arrayBuffer());
      } catch (e) {
        console.warn(e);
      }
    }
    md.lfCache.set(name, bytes);
    return bytes;
  }

  async function enableLocalFonts() {
    const ok = await initLocalFonts(true);
    if (!ok) return toast('Accesso ai font del computer non concesso', 'error');
    for (const [, p] of md.previews) p.sig = '';
    md.schedulePreview(md.viewer.page - 1);
    toast('Font del computer attivati: i caratteri mancanti useranno lo stesso font del documento');
  }

  async function pageVT(pi) {
    if (!md.vtCache.has(pi)) {
      const p = await md.doc.pdfjs.getPage(pi + 1);
      md.vtCache.set(pi, p.getViewport({ scale: 1 }).transform);
    }
    return md.vtCache.get(pi);
  }

  const stemOf = n =>
    String(n || '')
      .replace(/^[A-Z]{6}\+/, '')
      .replace(/[-,_ ]?(Bold|Italic|Oblique|Black|Heavy|Semibold|SemiBold|Demi|Medium|Regular|Roman|Book|Light|It|MT|PS|PSMT)+$/gi, '')
      .replace(/[-,_ ]+$/, '')
      .toLowerCase();
  function docFontId(pdfName, css, fam, bold, italic) {
    const id = 'doc:' + pdfName;
    if (!md.FONTS.has(id))
      md.FONTS.set(id, { id, kind: 'doc', name: pdfName, css, fam, bold, italic, stem: stemOf(pdfName), label: pdfName.replace(/^[A-Z]{6}\+/, '') });
    return id;
  }

  function visualFam(F, txt) {
    try {
      if (!F.css || !document.fonts?.check?.(`40px "${F.css}"`)) return null;
      const chars = [...new Set([...txt].filter(c => /[a-zA-Z]/.test(c)))].slice(0, 10);
      if (chars.length < 3) return null;
      const c = document.createElement('canvas');
      c.width = c.height = 120;
      const x = c.getContext('2d', { willReadFrequently: true });
      const mask = (ch, fam) => {
        x.clearRect(0, 0, 120, 120);
        x.font = `${F.italic ? 'italic ' : ''}${F.bold ? 'bold ' : ''}80px ${fam}`;
        x.fillText(ch, 20, 95);
        const d = x.getImageData(0, 0, 120, 120).data;
        let x0 = 120,
          x1 = -1,
          y0 = 120,
          y1 = -1;
        for (let i = 0; i < 14400; i++)
          if (d[i * 4 + 3] > 128) {
            const X = i % 120,
              Y = (i - X) / 120;
            if (X < x0) x0 = X;
            if (X > x1) x1 = X;
            if (Y < y0) y0 = Y;
            if (Y > y1) y1 = Y;
          }
        if (x1 < 0) return null;
        const m = new Uint8Array(32 * 32);
        for (let Y = 0; Y < 32; Y++)
          for (let X = 0; X < 32; X++) {
            const sx = x0 + Math.floor((X * (x1 - x0 + 1)) / 32),
              sy = y0 + Math.floor((Y * (y1 - y0 + 1)) / 32);
            m[Y * 32 + X] = d[(sy * 120 + sx) * 4 + 3] > 128 ? 1 : 0;
          }
        return m;
      };
      let best = null;
      for (const fam of ['helv', 'times', 'cour']) {
        let t = 0,
          n = 0;
        for (const ch of chars) {
          const A = mask(ch, `"${F.css}"`),
            B = mask(ch, FONT_CSS[fam]);
          if (!A || !B) continue;
          let i2 = 0,
            u = 0;
          for (let k = 0; k < A.length; k++) {
            if (A[k] && B[k]) i2++;
            if (A[k] || B[k]) u++;
          }
          t += u ? i2 / u : 0;
          n++;
        }
        const v = n ? t / n : 0;
        if (!best || v > best.v) best = { fam, v };
      }
      return best && best.v > 0.4 ? best.fam : null;
    } catch {
      return null;
    }
  }
  const altDoc = (F, b, i) => [...md.FONTS.values()].find(G => G.kind === 'doc' && G.stem === F.stem && G.bold === !!b && G.italic === !!i) || null;
  function runCss(r, z) {
    const F = md.FONTS.get(r.f) || md.FONTS.get('std:helv');
    let family,
      weight = 400,
      style = 'normal';
    const G = F.kind === 'doc' ? (F.bold === !!r.b && F.italic === !!r.i ? F : altDoc(F, r.b, r.i)) : null;
    if (G) {
      family = `"${G.css}", ${FONT_CSS[G.fam]}`;
      // un carattere non incluso nel PDF (es. Helvetica-Bold) non ha una faccia propria e si disegna con quello di riserva:
      // serve il suo peso, sennò il grassetto esce normale e le parole si accavallano. Senza sintesi, una faccia del PDF
      // (sempre «normale» per il browser) resta com'è.
      weight = G.bold ? 700 : 400;
      style = G.italic ? 'italic' : 'normal';
    } else {
      family = FONT_CSS[F.fam] || FONT_CSS.helv;
      weight = r.b ? 700 : 400;
      style = r.i ? 'italic' : 'normal';
    }
    return {
      fontFamily: family,
      fontWeight: String(weight),
      fontStyle: style,
      fontSynthesis: G ? 'none' : 'auto',
      fontSize: r.sz * (r.va ? 0.66 : 1) * z + 'px',
      color: r.c || r.oc || '#111111',
      backgroundColor: r.hl || 'transparent',
      textDecorationLine: [r.u && 'underline', r.s && 'line-through'].filter(Boolean).join(' ') || 'none',
      verticalAlign: r.va === 'sup' ? 'super' : r.va === 'sub' ? 'sub' : 'baseline',
      letterSpacing: r.ls ? r.ls * z + 'px' : 'normal',
      wordSpacing: r.ws ? r.ws * z + 'px' : 'normal',
    };
  }

  const sameStyle = (a, b) => md.STYLE_KEYS.every(k => (a[k] ?? null) === (b[k] ?? null));
  const propsOf = r => {
    const o = {};
    for (const k of md.STYLE_KEYS) if (r[k] != null && r[k] !== false) o[k] = r[k];
    return o;
  };
  const textOf = runs => runs.map(r => r.t).join('');
  const maxSize = runs => Math.max(1, ...runs.filter(r => r.t.trim()).map(r => r.sz || 1));

  /* ---------- riconoscimento del testo della pagina: parole, righe, tabelle, paragrafi ---------- */
  const median = a => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1];
  };
  function parseFill(raw) {
    const s = String(raw ?? '').trim();
    let m;
    const hx = (r, g, b) => toHex(r * 255, g * 255, b * 255);
    if (!s) return '#000000';
    if ((m = /(-?[\d.]+)\s+g$/.exec(s))) return hx(+m[1], +m[1], +m[1]);
    if ((m = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+rg$/.exec(s))) return hx(+m[1], +m[2], +m[3]);
    if ((m = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+k$/.exec(s))) {
      const [c, mm, y, k] = m.slice(1).map(Number);
      return hx((1 - c) * (1 - k), (1 - mm) * (1 - k), (1 - y) * (1 - k));
    }
    if (/DeviceGray\s+cs/.test(s) && (m = /(-?[\d.]+)\s+scn?$/.exec(s))) return hx(+m[1], +m[1], +m[1]);
    if (/DeviceRGB\s+cs/.test(s) && (m = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+scn?$/.exec(s))) return hx(+m[1], +m[2], +m[3]);
    return null;
  }
  async function glyphFills(pi) {
    try {
      const lib = await getSrcLib(),
        page = lib.getPage(pi);
      const fonts = PT.pageFonts(page, null, true),
        bytes = PT.pageContent(page);
      const shows = PT.interpret(page, bytes, PT.parseContent(bytes), fonts);
      const vt = await pageVT(pi),
        out = [];
      for (const s of shows)
        for (const g of s.els) {
          if (g.code == null) continue;
          const [x0, y0] = PT.apply(vt, g.p0[0], g.p0[1]),
            [x1] = PT.apply(vt, g.p1[0], g.p1[1]);
          out.push({ x: (x0 + x1) / 2, base: y0, fill: s.gs.fill || '', inv: (s.gs.Tr & 3) === 3 });
        }
      return out;
    } catch (e) {
      console.warn('colori', e);
      return [];
    }
  }
  // colore del testo e dello sfondo in un'area della pagina disegnata (scala s)
  function sampleArea(img, s, x0, y0, x1, y1) {
    const W = img.w,
      H = img.h,
      a = img.rgba;
    const X0 = clamp(Math.floor(x0 * s), 0, W - 1),
      Y0 = clamp(Math.floor(y0 * s), 0, H - 1),
      X1 = clamp(Math.ceil(x1 * s), X0 + 1, W),
      Y1 = clamp(Math.ceil(y1 * s), Y0 + 1, H);
    const border = [];
    for (let x = X0; x < X1; x++) border.push(Y0 * W + x, (Y1 - 1) * W + x);
    for (let y = Y0; y < Y1; y++) border.push(y * W + X0, y * W + X1 - 1);
    const med = ch => {
      const v = border.map(i => a[i * 4 + ch]).sort((p, q) => p - q);
      return v[v.length >> 1];
    };
    const bg = [med(0), med(1), med(2)];
    const px = [];
    for (let y = Y0; y < Y1; y++)
      for (let x = X0; x < X1; x++) {
        const i = (y * W + x) * 4;
        const d = Math.abs(a[i] - bg[0]) + Math.abs(a[i + 1] - bg[1]) + Math.abs(a[i + 2] - bg[2]);
        if (d > 60) px.push([d, i]);
      }
    let fg = '#111111';
    if (px.length) {
      px.sort((p, q) => q[0] - p[0]);
      const lim = px[0][0] * 0.8;
      const top = px.filter(q => q[0] >= lim);
      fg = toHex(...[0, 1, 2].map(ch => top.reduce((t, [, i]) => t + a[i + ch], 0) / top.length));
    }
    return { bg: toHex(...bg), fg };
  }

  const isNum = t => typeof ExcelKit !== 'undefined' && (ExcelKit.isNumLike(t) || /^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(t));
  /* parole → righe → (tabelle) celle e paragrafi */
  function buildBlocks(pi, words, tables) {
    // (una parola sta in una cella solo se ci entra davvero: le righe di un modulo disegnano a volte «celle» strettissime
    // sotto il testo scritto, che altrimenti finirebbe in un riquadro largo pochi punti e andrebbe a capo a ogni lettera)
    const cellOf = w => {
      const cx = (w.x0 + w.x1) / 2,
        cy = w.base - w.size * 0.35,
        ww = w.x1 - w.x0;
      for (const t of tables)
        for (const c of t.cells)
          if (cx >= c.x0 && cx < c.x1 && cy >= c.y0 && cy < c.y1 && c.x1 - c.x0 > w.size * 0.8 && Math.min(w.x1, c.x1) - Math.max(w.x0, c.x0) >= ww * 0.75)
            return c;
      return null;
    };
    for (const w of words) if (w.cell === undefined) w.cell = cellOf(w);
    // (rb: linea di base nella pagina raddrizzata, per le scansioni storte; altrimenti quella della pagina)
    const rbOf = w => w.rb ?? w.base;
    words.sort((p, q) => rbOf(p) - rbOf(q) || p.x0 - q.x0);
    // righe: stessa linea di base, senza sovrapposizioni (parole lette dall'OCR: la stessa riga letta)
    const rows = [];
    for (const w of words) {
      const free = o => !o.words.some(q => Math.min(q.x1, w.x1) - Math.max(q.x0, w.x0) > Math.min(q.x1 - q.x0, w.x1 - w.x0) * 0.5);
      const r =
        w.lid != null
          ? rows.find(o => o.lid === w.lid && free(o))
          : rows.find(o => o.lid == null && Math.abs(o.base - w.base) < Math.min(o.size, w.size) * 0.4 && free(o));
      if (r) {
        r.words.push(w);
        r.size = Math.max(r.size, w.size);
      } else rows.push({ base: w.base, size: w.size, words: [w], lid: w.lid ?? null });
    }
    // l'OCR a volte divide una riga in due (corsivo e tondo, una parola staccata): stesse basi raddrizzate, senza sovrapporsi
    for (let i = 0; i < rows.length; i++)
      for (let j = rows.length - 1; j > i; j--) {
        const A = rows[i],
          B = rows[j];
        if (A.lid == null || B.lid == null || A.words[0].cell !== B.words[0].cell) continue;
        const ra = median(A.words.map(rbOf)),
          rbb = median(B.words.map(rbOf)),
          sz = Math.min(A.size, B.size);
        if (Math.abs(ra - rbb) > sz * 0.45 || Math.abs(A.size - B.size) > sz * 0.35) continue;
        if (A.words.some(q => B.words.some(w => Math.min(q.x1, w.x1) - Math.max(q.x0, w.x0) > sz * 0.3))) continue;
        A.words.push(...B.words);
        A.size = Math.max(A.size, B.size);
        rows.splice(j, 1);
      }
    // pezzi di riga: si divide dove c'è uno spazio largo, dove cambia la cella, tra colonne di numeri (non nel testo giustificato)
    const segs = [];
    for (const r of rows) {
      const ws = r.words.sort((p, q) => p.x0 - q.x0);
      const gaps = ws.slice(1).map((w, i) => w.x0 - ws[i].x1);
      // spazio normale tra le parole della riga (quelli più larghi sono possibili divisioni tra colonne)
      // (testo giustificato: tutti gli spazi si allargano insieme, quindi conta la mediana di tutti; una colonna spicca su di essa)
      const pos = gaps.filter(g => g > 0),
        prose = ws.filter(w => isNum(w.t)).length <= ws.length * 0.3,
        medAll = prose && pos.length >= 3 ? median(pos) : 0;
      const medGap = Math.max(median(gaps.filter(g => g > 0 && g < r.size * 0.55)) || r.size * 0.28, medAll);
      let cur = null;
      ws.forEach((w, k) => {
        if (cur) {
          const last = cur.words[cur.words.length - 1],
            gap = w.x0 - last.x1,
            em = Math.max(last.size, w.size);
          let split = (gap > em * 1.3 && (!medAll || gap > medGap * 2.2)) || gap > em * 3 || w.cell !== last.cell;
          if (!split && !w.cell) {
            const nb = isNum(w.t),
              pb = isNum(last.t);
            if ((gap > em * 0.42 && nb && pb) || (gap > em * 0.6 && nb !== pb && !/[.:,;]$/.test(last.t))) split = gap > medGap * 1.8;
          }
          if (!split) {
            cur.words.push(w);
            return;
          }
        }
        cur = { words: [w], cell: w.cell, row: r };
        segs.push(cur);
      });
    }
    for (const s of segs) {
      s.x0 = Math.min(...s.words.map(w => w.x0));
      s.x1 = Math.max(...s.words.map(w => w.x1));
      s.base = median(s.words.map(w => w.base));
      s.rb = median(s.words.map(rbOf));
      s.size = median(s.words.map(w => w.size));
      s.bold = s.words.filter(w => w.b).length / s.words.length;
      s.text = s.words.reduce((t, w, i) => t + (i && !w.glue ? ' ' : '') + w.t, '');
      s.rowSegs = segs.filter(o => o.row === s.row).length;
      const g = s.words
        .slice(1)
        .map((w, i) => w.x0 - s.words[i].x1)
        .filter(x => x > 0);
      s.gap = g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0;
    }
    // celle delle tabelle con la griglia
    const blocks = [];
    const byCell = new Map();
    for (const s of segs)
      if (s.cell) {
        if (!byCell.has(s.cell)) byCell.set(s.cell, []);
        byCell.get(s.cell).push(s);
      }
    for (const [c, list] of byCell) {
      list.sort((p, q) => p.base - q.base || p.x0 - q.x0);
      blocks.push({ kind: 'cell', lines: list, cell: c });
    }
    // paragraphs
    const free = segs.filter(s => !s.cell).sort((p, q) => p.rb - q.rb || p.x0 - q.x0);
    const paras = [];
    const lm = free.length ? Math.min(...free.map(q => q.x0)) : 0; // margine sinistro del testo della pagina
    for (const s of free) {
      let best = null;
      const scanS = s.words.every(w => w.scan);
      for (const P of paras) {
        const L = P.lines[P.lines.length - 1];
        const pitch = s.rb - L.rb;
        if (pitch < s.size * 0.95 || pitch > s.size * 2.1) continue;
        // (righe corte: dimensione stimata su poche lettere, più tolleranza)
        if (Math.abs(s.size - L.size) > L.size * (s.words.length <= 3 || L.words.length <= 3 ? 0.25 : 0.15)) continue;
        // il grassetto misurato su una scansione cambia da riga a riga (tratti spessi, carta a due colori): non divide il paragrafo
        if (Math.abs(s.bold - P.bold) > 0.5 && !(scanS && L.words.every(w => w.scan))) continue;
        if (s.rowSegs >= 3 || L.rowSegs >= 3) continue;
        const ov = Math.min(s.x1, P.right) - Math.max(s.x0, P.left);
        if (ov < Math.min(s.x1 - s.x0, P.right - P.left) * 0.5) continue;
        if (P.lines.length >= 2 && Math.abs(pitch - P.pitch) > P.pitch * 0.2) continue;
        const first = P.lines[0];
        const startsList = md.BULLET.test(s.words[0].t) && s.words.length > 1;
        if (startsList) continue;
        const leftOk =
          Math.abs(s.x0 - P.left) <= s.size * 0.6 ||
          (P.lines.length === 1 && s.x0 < first.x0 && first.x0 - s.x0 <= s.size * 5) ||
          (P.lines.length === 1 && md.BULLET.test(first.words[0].t) && first.words[1] && Math.abs(s.x0 - first.words[1].x0) <= s.size * 0.6) ||
          // punto di un elenco con il rientro sospeso, anche se il numero è letto senza il punto («1», «a», «iv»)
          (P.lines.length === 1 &&
            first.words[1] &&
            first.words[0].t.length <= 3 &&
            (first.words[0].t.length === 1 || /^[(\[]?[\dA-Za-z]{1,3}[.)\]]?$/.test(first.words[0].t)) &&
            Math.abs(s.x0 - first.words[1].x0) <= s.size * 0.6 &&
            s.x0 > first.x0);
        // centrato sotto la riga di prima: non vale se quella riga parte dal margine (un titolo dopo un paragrafo pieno)
        const centered =
          Math.abs((s.x0 + s.x1) / 2 - (L.x0 + L.x1) / 2) <= Math.max(1.5, s.size * 0.15) && Math.abs(s.x0 - L.x0) > s.size * 0.6 && L.x0 - lm > s.size * 1.5;
        if (!leftOk && !centered) continue;
        // la riga sopra deve arrivare quasi in fondo (altrimenti lì finiva il paragrafo)
        if (!centered && L.x1 < Math.max(P.right, s.x1) - Math.max(2.5 * s.size, (P.right - P.left) * 0.08)) continue;
        if (!best || pitch < best.pitch0) best = { P, pitch0: pitch };
      }
      if (best) {
        const P = best.P;
        P.pitch = P.lines.length === 1 ? best.pitch0 : P.pitch;
        // rientro sospeso (elenco numerato): il margine del paragrafo è quello delle righe dopo la prima
        P.left = P.lines.length === 1 && s.x0 > P.lines[0].x0 + s.size * 0.6 ? s.x0 : Math.min(P.left, s.x0);
        P.lines.push(s);
        P.right = Math.max(P.right, s.x1);
      } else paras.push({ lines: [s], left: s.x0, right: s.x1, bold: s.bold, pitch: 0 });
    }
    for (const P of paras) blocks.push({ kind: P.lines.length > 1 ? 'para' : 'line', lines: P.lines, pitch: P.pitch });
    // proprietà dei blocchi
    blocks.sort((p, q) => p.lines[0].base - q.lines[0].base || p.lines[0].x0 - q.lines[0].x0);
    blocks.forEach((b, n) => {
      const L = b.lines,
        first = L[0],
        last = L[L.length - 1];
      const size = median(L.map(l => l.size));
      b.key = `${pi}:${n}`;
      b.size = size;
      const rest = L.length > 1 ? L.slice(1) : L;
      const left = Math.min(...rest.map(l => l.x0)),
        right = Math.max(...L.map(l => l.x1));
      b.align = 'left';
      b.indent = 0;
      if (b.kind === 'para') {
        const xs0 = L.map(l => l.x0),
          xs1 = L.slice(0, -1).map(l => l.x1),
          cs = L.map(l => (l.x0 + l.x1) / 2);
        const spread = a => Math.max(...a) - Math.min(...a);
        const lastFull = right - last.x1 < size;
        if (spread(cs) <= Math.max(2, size * 0.2) && spread(xs0) > size * 0.6) b.align = 'center';
        else if (spread(L.map(l => l.x1)) <= Math.max(1.5, size * 0.15) && spread(xs0) > size * 0.6) b.align = 'right';
        else if (
          xs1.length &&
          spread(xs1) <= Math.max(1.5, size * 0.12) &&
          (L.slice(0, -1).reduce((t, l) => t + l.gap, 0) / Math.max(1, L.length - 1) > last.gap * 1.12 || !lastFull)
        )
          b.align = 'justify';
        if (b.align === 'left' || b.align === 'justify') b.indent = first.x0 - left;
        b.lh = b.pitch || size * 1.2;
      } else b.lh = size * 1.2;
      if (b.kind === 'cell') {
        const c = b.cell;
        b.box = { x: c.x0 + 3, w: c.x1 - c.x0 - 6 }; // margine interno: il testo non tocca le linee (spesse nelle scansioni)
        const al =
          L.every(l => Math.abs((l.x0 + l.x1) / 2 - (c.x0 + c.x1) / 2) < 2.5) && L.some(l => l.x0 - c.x0 > 6)
            ? 'center'
            : L.every(l => c.x1 - l.x1 < Math.max(6, l.x0 - c.x0 - 2)) && L.some(l => l.x0 - c.x0 > 10)
              ? 'right'
              : 'left';
        b.align = al;
        b.indent = 0;
        b.lh = L.length > 1 ? median(L.slice(1).map((l, i) => l.base - L[i].base)) || size * 1.2 : size * 1.2;
        b.wrap = true;
        if (al === 'left') b.box = { x: Math.max(c.x0 + 2, Math.min(...L.map(l => l.x0))), w: c.x1 - Math.max(c.x0 + 2, Math.min(...L.map(l => l.x0))) - 3 };
      } else if (b.kind === 'para') {
        b.box = { x: left, w: right - left + Math.max(1, size * 0.15) };
        b.wrap = true;
      } else {
        b.box = { x: first.x0, w: first.x1 - first.x0 };
        b.wrap = false;
      }
      b.x = Math.min(b.box.x, ...L.map(l => l.x0));
      b.w = Math.max(b.box.x + b.box.w, ...L.map(l => l.x1)) - b.x;
      b.y = first.base - first.size * 0.95;
      b.h = last.base + last.size * 0.3 - b.y;
      b.text = L.map(l => l.text).join(' ');
      b.srcs = L.map(l => ({ x: l.x0, w: l.x1 - l.x0, base: l.base, size: l.size, text: l.text }));
      b.runs = blockRuns(b);
    });
    return blocks;
  }
  function blockRuns(b) {
    // testo con i suoi stili: le righe di un paragrafo si uniscono (con il trattino di sillabazione tolto)
    const runs = [];
    // scansioni: nei titoli centrati (o a destra) ogni riga resta una riga, come sul foglio
    const L = b.lines,
      brk = (b.align === 'center' || b.align === 'right') && L.every(l => l.words.every(w => w.scan)) ? '\n' : ' ';
    L.forEach((l, li) => {
      l.words.forEach((w, wi) => {
        let sep = wi ? (w.glue ? '' : ' ') : li ? brk : '';
        if (li && !wi) {
          const prev = runs[runs.length - 1];
          if (prev && /\p{L}-$/u.test(prev.t) && /^\p{Ll}/u.test(w.t)) {
            prev.t = prev.t.slice(0, -1) + '­';
            sep = '';
          }
        }
        const p = {
          f: w.f,
          b: w.b,
          i: w.i,
          sz: Math.round(w.size * 100) / 100,
          oc: w.color,
          fill: w.fill,
          ...(w.ls ? { ls: w.ls } : {}),
          ...(w.ws ? { ws: w.ws } : {}),
        };
        const last = runs[runs.length - 1];
        if (last && sameStyle(last, p)) last.t += sep + w.t;
        else {
          if (sep && last) last.t += sep;
          runs.push({ ...p, t: w.t });
        }
      });
    });
    return runs;
  }
  async function renderForDetect(page, s) {
    const v = page.getViewport({ scale: s });
    const c = h('canvas', { width: Math.ceil(v.width), height: Math.ceil(v.height) });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: v, annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS }).promise;
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data,
      g = new Uint8Array(c.width * c.height);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    const img = { w: c.width, h: c.height, rgba, g };
    c.width = c.height = 0;
    return img;
  }
  function tablesOf(img, s) {
    try {
      return DocxOut.detectTables(img.g, img.w, img.h, s, 200).map(t => ({
        x0: t.x0 / s,
        x1: t.x1 / s,
        y0: t.y0 / s,
        y1: t.y1 / s,
        cells: t.cells.map(c => ({ x0: c.x0 / s, x1: c.x1 / s, y0: c.y0 / s, y1: c.y1 / s })),
      }));
    } catch (e) {
      console.warn(e);
      return [];
    }
  }

  function ensurePage(pi) {
    if (md.pages.has(pi)) return md.pages.get(pi);
    const prom = (async () => {
      const page = await md.doc.pdfjs.getPage(pi + 1);
      const vp = page.getViewport({ scale: 1 });
      md.vtCache.set(pi, vp.transform);
      const tc = await page.getTextContent();
      try {
        await page.getOperatorList();
      } catch {}
      const S = 2,
        img = await renderForDetect(page, S);
      const tables = tablesOf(img, S);
      const fills = await glyphFills(pi);
      const words = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const [a, b, c, d, e, f] = it.transform;
        const [x0, y0] = vp.convertToViewportPoint(e, f);
        const [x1, y1] = vp.convertToViewportPoint(e + a, f + b);
        if (Math.abs(y1 - y0) > 0.02 * Math.abs(x1 - x0) || x1 <= x0) continue;
        const size = Math.hypot(c, d) || it.height;
        if (!size) continue;
        let fname = '',
          bold = false,
          italic = false;
        try {
          if (page.commonObjs.has(it.fontName)) {
            const fo = page.commonObjs.get(it.fontName);
            fname = fo.name || '';
            bold = !!fo.bold || !!fo.black;
            italic = !!fo.italic;
          }
        } catch {}
        if (/bold|black|heavy|semibold|demi/i.test(fname)) bold = true;
        if (/italic|oblique/i.test(fname)) italic = true;
        const fam = guessFont(fname, tc.styles[it.fontName]?.fontFamily || '');
        const fid = fname ? docFontId(fname, it.fontName, fam, bold, italic) : 'std:' + fam;
        const iw = (it.width * (x1 - x0)) / Math.hypot(a, b);
        const offs = charOffsets(it, fam);
        const re = /\S+/g;
        let m;
        let prevEnd = null;
        while ((m = re.exec(it.str))) {
          const wx0 = x0 + iw * (offs[m.index] ?? 0),
            wx1 = x0 + iw * (offs[m.index + m[0].length] ?? 1);
          const w = { t: m[0], x0: wx0, x1: wx1, base: y0, size, f: fid, b: bold, i: italic };
          // la parola continua quella dell'elemento precedente (cambio di stile a metà parola)
          if (m.index === 0 && words.length) {
            const p = words[words.length - 1];
            if (Math.abs(p.base - y0) < size * 0.2 && wx0 - p.x1 < size * 0.12 && wx0 >= p.x1 - size * 0.3 && !/\s$/.test(p._str || '')) w.glue = true;
          }
          w._str = it.str;
          prevEnd = wx1;
          words.push(w);
        }
      }
      // colore di ogni parola: quello esatto del contenuto, se leggibile; altrimenti misurato sull'immagine
      for (const w of words) {
        const gl = fills.filter(g => g.x >= w.x0 - 0.5 && g.x <= w.x1 + 0.5 && Math.abs(g.base - w.base) < w.size * 0.35);
        if (gl.length && gl.every(g => g.inv)) w.scan = true; // testo invisibile (OCR di una scansione): sotto c'è l'immagine
        if (gl.length) {
          const cnt = new Map();
          for (const g of gl) cnt.set(g.fill, (cnt.get(g.fill) || 0) + 1);
          w.fill = [...cnt].sort((a, b) => b[1] - a[1])[0][0];
          w.color = parseFill(w.fill);
        }
        if (!w.color) {
          w.color = sampleArea(img, S, w.x0, w.base - w.size * 0.75, w.x1, w.base + w.size * 0.15).fg;
          if (!gl.length) w.fill = null;
        }
        delete w._str;
      }
      // testo invisibile (lo strato di un OCR fatto altrove): parola per parola, con larghezze forzate, linee di base e
      // dimensioni approssimate, spezzerebbe righe e paragrafi. Non si usa: la pagina si legge come scansione, con le
      // righe e i paragrafi veri; al salvataggio il vecchio strato sotto le parti modificate si toglie (vedi applyBlocks)
      const ocrLayer = words.some(w => w.scan);
      if (ocrLayer) for (let k = words.length - 1; k >= 0; k--) if (words[k].scan) words.splice(k, 1);
      {
        const samples = new Map();
        for (const w of words) if (w.f?.startsWith('doc:')) samples.set(w.f, (samples.get(w.f) || '') + w.t);
        for (const [fid, txt] of samples) {
          const F = md.FONTS.get(fid);
          if (!F || F.famChecked) continue;
          F.famChecked = true;
          if (md.KNOWN_FONT.test(F.name)) continue;
          const v = visualFam(F, txt);
          if (v) F.fam = v;
        }
      }
      const blocks = scanBlocks(pi, words, tables);
      for (const b of blocks)
        for (const s of b.srcs) {
          const r = { x: s.x - 1, y: s.base - s.size * 0.95 - 0.5, w: s.w + 2, h: s.size * 1.27 + 1 };
          s.cover = { ...r, color: sampleArea(img, S, r.x, r.y, r.x + r.w, r.y + r.h).bg };
        }
      // testo aggiunto sopra una scansione: si modifica già, la scansione sotto si può riconoscere a parte
      const mixed = !!words.length && (ocrLayer || (typeof PageText !== 'undefined' && (await PageText.sopraScansione(md.doc.pdfjs, pi + 1))));
      const scan = mixed || (!words.length && (ocrLayer || (await FormDetect.pageIsImage(page).catch(() => false))));
      const data = { blocks, scan, mixed, img: null, tables, layer: ocrLayer };
      // le immagini, le tabelle e i disegni fra i paragrafi: si spostano con il testo (oggetti.js)
      // (non nelle pagine aggiunte in fondo: lì le immagini sono la carta o l'intestazione copiate)
      data.ogg = scan || pi >= md.N - (md.aggiunte || 0) ? [] : await md.oggettiDelCorpo(pi, blocks, tables).catch(() => []);
      if (scan) md.detectImgs.set(pi, img); // la stessa immagine serve dopo la lettura: non si ridisegna
      md.pageData.set(pi, data);
      if (md.viewer.page - 1 === pi) {
        md.render();
        md.drawProps();
      }
      return data;
    })();
    md.pages.set(pi, prom);
    prom.catch(e => {
      console.warn('rilevamento testo', e);
      md.pages.delete(pi);
    });
    return prom;
  }

  const ocrSlots = () => (IS_TOUCH ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)));
  function ocrWorkerAt(k) {
    return (md.ocrPool[k] ||= (async () => {
      await librerie('tesseract');
      const w = await makeOcrWorker(new Set(['ita']), 300); // dal gruppo condiviso (già avviato se un altro strumento l'ha usato)
      w._holder = {
        set log(f) {
          w._box.log = f;
        },
      };
      return w;
    })().catch(e => {
      md.ocrPool[k] = null;
      throw e;
    }));
  }

  // le parole lette da una scansione, riga per riga (stessa linea di base)
  function lineGroups(ws) {
    const out = [];
    for (const w of [...ws].sort((a, b) => a.base - b.base || a.x0 - b.x0)) {
      const g =
        w.lid != null
          ? out.find(o => o[0].lid === w.lid && o[0].cell === w.cell)
          : out.find(
              o =>
                o[0].lid == null &&
                Math.abs(o[0].base - w.base) < Math.min(o[0].size, w.size) * 0.4 &&
                o[0].cell === w.cell &&
                !o.some(q => Math.min(q.x1, w.x1) > Math.max(q.x0, w.x0)) &&
                Math.min(...o.map(q => Math.abs(q.x0 - w.x1)), ...o.map(q => Math.abs(w.x0 - q.x1))) < w.size * 3,
            );
      if (g) g.push(w);
      else out.push([w]);
    }
    return out;
  }
  // blocchi con il carattere uguale in tutto il blocco (quello della maggior parte delle lettere); i blocchi della scansione si segnano
  function scanBlocks(pi, words, tables) {
    let blocks = buildBlocks(pi, words, tables);
    if (words.some(w => w.scan) && ScanEdit.unify(blocks.filter(b => b.lines.some(l => l.words.some(w => w.scan))))) blocks = buildBlocks(pi, words, tables);
    for (const b of blocks) b.scan = b.lines.every(l => l.words.every(w => w.scan));
    return blocks;
  }

  function ensurePatch(pi, b) {
    if (!b?.scan) return null;
    if (md.patchJobs.has(b.key)) return md.patchJobs.get(b.key);
    const job = (async () => {
      const hi = await md.hiFor(pi);
      const p = await ScanEdit.patch(
        hi,
        b.srcs.map(s => ({ x0: s.x, x1: s.x + s.w, y0: s.base - s.size * 0.86, y1: s.base + s.size * 0.3, size: s.size })),
      );
      if (p) {
        md.patches.set(b.key, p);
        // ridisegno solo se il blocco è già stato modificato (le copertine ci sono); mentre si scrive si aggiorna solo la copertina
        if (md.viewer.page - 1 === pi && md.items[pi].some(i => i.bk === b.key)) {
          if (md.editing)
            md.ov.querySelectorAll(`.it-cover[data-bk="${CSS.escape(b.key)}"]`).forEach(el => {
              if (el.dataset.first !== '1') {
                el.remove();
                return;
              }
              const z = md.viewer.cur;
              Object.assign(el.style, {
                left: p.x * z + 'px',
                top: p.y * z + 'px',
                width: p.w * z + 'px',
                height: p.h * z + 'px',
                background: `url("${p.url}") 0 0 / 100% 100% no-repeat`,
              });
            });
          else md.render();
          md.schedulePreview(pi);
        }
      }
      return p;
    })().catch(e => {
      console.warn('ritaglio', e);
      return null;
    });
    md.patchJobs.set(b.key, job);
    return job;
  }
  async function preparePatches(pi) {
    const idle = () => new Promise(r => (window.requestIdleCallback || (f => setTimeout(f, 30)))(r, { timeout: 500 }));
    await new Promise(r => setTimeout(r, 1200));
    for (const b of md.pageData.get(pi)?.blocks || []) {
      if (md.viewer.page - 1 !== pi) break;
      if (b.scan) {
        await idle();
        await ensurePatch(pi, b);
      }
    }
    if (md.hiPage?.pi === pi && md.viewer.page - 1 !== pi) ((md.hiPage = md.hiPrima), (md.hiPrima = null));
  }

  const readKey = pi => md.docSig + ':' + pi;
  function autoOcr(pi) {
    const pd = md.pageData.get(pi);
    if (!pd?.scan || pd.ocr || md.ocrRun.has(pi) || md.readAll.running) return;
    if (!pronte('tesseract')) {
      if (!autoOcr.loading) {
        autoOcr.loading = true;
        librerie('tesseract')
          .then(() => {
            if (md.viewer.page - 1 === pi) md.drawProps();
          })
          .catch(() => {});
      }
      return;
    }
    md.ocrRun.set(
      pi,
      ocrPage(pi, { quiet: true })
        .catch(e => {
          if (e?.cancel) return;
          console.warn('OCR', e);
          toast('Riconoscimento del testo non riuscito: riprova dal pulsante.', 'error');
        })
        .finally(() => {
          md.ocrRun.delete(pi);
          if (md.viewer.page - 1 === pi) md.drawProps();
        }),
    );
  }
  async function ocrPage(pi, { quiet = false, slot = 0 } = {}) {
    // già letta in questa sessione (stesso file riaperto): si riusa la lettura
    const ck = readKey(pi);
    if (ck && READ_CACHE.has(ck)) {
      md.pageData.set(pi, cloneRead(READ_CACHE.get(ck)));
      md.letta(pi);
      md.pages.set(pi, Promise.resolve(md.pageData.get(pi)));
      md.cross.clear();
      if (md.viewer.page - 1 === pi) {
        md.render();
        md.drawProps();
      }
      preparePatches(pi);
      return;
    }
    const say = (f, m) => {
      if (!quiet) return Busy.set(f, m);
      md.ocrProg = { pi, f, m };
      md.bannerProgress(pi, f, m);
      const el = document.querySelector('.ed-ocr-prog');
      if (el) {
        el.querySelector('span').textContent = m;
        el.querySelector('i').style.width = Math.round((f || 0) * 100) + '%';
      }
    };
    const work = async () => {
      // il motore si avvia solo se serve davvero (pagina non ancora letta da nessuno strumento)
      let wp = null;
      const ocrWorker = {
        then: (res, rej) =>
          (wp ||= ocrWorkerAt(slot).then(w => {
            w._holder.log = m => {
              if (OCR_STATUS[m.status]) say(null, OCR_STATUS[m.status]);
              else if (m.status === 'recognizing text') say(m.progress || 0, `Pagina ${pi + 1} — ${Math.round((m.progress || 0) * 100)}%`);
            };
            return w;
          })).then(res, rej),
      };
      say(0, `Pagina ${pi + 1} — lettura del testo…`);
      // (lettura condivisa: se un altro strumento ha già letto la pagina e le sue celle, non serve nemmeno l'immagine preparata)
      const PF = window.__edProf,
        pt0 = Date.now(),
        mark = n => PF && PF.push([pi, n, Date.now() - pt0]);
      const OPT = { dpi: 300, auto: true, fix: true, langs: new Set(['ita']) },
        rk = await SharedRead.key(md.doc.pdfjs, pi + 1, OPT).catch(() => null);
      const { data, prep, r } = await ocrRecognizePage(ocrWorker, md.doc.pdfjs, pi + 1, { ...OPT, pixels: !SharedRead.memoHas(rk, 'cells') });
      mark('lettura');
      const Mi = OCRPrep.inv(prep.M);
      const page = await md.doc.pdfjs.getPage(pi + 1);
      const S = 2,
        img = md.detectImgs.get(pi) || (await renderForDetect(page, S));
      md.detectImgs.delete(pi);
      mark('immagine');
      // tabelle con la griglia: ogni cella si rilegge da sola, così il suo testo è un blocco unico e non si mescola con le vicine
      let T = [];
      try {
        T = await SharedRead.memo(rk, 'cells', async () =>
          ocrTableCells(await ocrWorker, prep, r.scale, {
            pageWords: data.words || [],
            onCell: (k, n) => say(k / n, `Pagina ${pi + 1} — lettura delle celle della tabella (${k + 1} di ${n})`),
          }),
        );
        if (typeof ExcelKit !== 'undefined' && ExcelKit.splitMerged) T = T.map(t => ExcelKit.splitMerged(t));
      } catch (e) {
        if (e?.cancel) throw e; // strumento lasciato a metà: la pagina senza celle non si tiene
        console.warn('celle', e);
        T = [];
      }
      const toPt = (x0, y0, x1, y1) => {
        const pts = [
          [x0, y0],
          [x1, y0],
          [x0, y1],
          [x1, y1],
        ].map(([x, y]) => OCRPrep.apply(Mi, x, y).map(v => v / r.scale));
        return {
          x0: Math.min(...pts.map(p => p[0])),
          x1: Math.max(...pts.map(p => p[0])),
          y0: Math.min(...pts.map(p => p[1])),
          y1: Math.max(...pts.map(p => p[1])),
        };
      };
      const sizeOf = (lt, hpx) => {
        const desc = /[gjpqyQ,;()]/.test(lt),
          asc = /[A-Z0-9bdfhklt'"()ÀÈÉÌÒÙ]/.test(lt);
        return clamp(hpx / r.scale / (desc ? (asc ? 0.93 : 0.73) : asc ? 0.72 : 0.52), 4, 60);
      };
      const words = [];
      let lidN = 0;
      const cellTables = T.map(t => {
        const tb = toPt(t.x0, t.y0, t.x1, t.y1);
        return {
          ...tb,
          px: t,
          cells: t.cells.map(c => {
            const cb = toPt(c.x0, c.y0, c.x1, c.y1);
            for (const l of c.lines || []) {
              const ws = (l.words || []).filter(w => w.t);
              if (!ws.length) continue;
              const size = sizeOf(l.text, l.bbox ? l.bbox.y1 - l.bbox.y0 : Math.max(...ws.map(w => w.y1)) - Math.min(...ws.map(w => w.y0)));
              // una sola linea di base per tutta la riga di testo della cella (le parole non si rimescolano)
              const bs = ws.map(w => ({ w, b: toPt(w.x0, w.y0, w.x1, w.y1) }));
              const plain = bs.filter(q => !/[gjpqyQ,;()\/|]/.test(q.w.t));
              const base = plain.length ? median(plain.map(q => q.b.y1)) : median(bs.map(q => q.b.y1)) - size * 0.21;
              const lid = 'C' + lidN++;
              for (const { w, b } of bs) {
                words.push({
                  t: w.t,
                  x0: b.x0,
                  x1: b.x1,
                  y0: b.y0,
                  y1: b.y1,
                  base,
                  size,
                  f: 'std:helv',
                  b: false,
                  i: false,
                  fill: null,
                  cell: cb,
                  scan: true,
                  lid,
                  rb: base,
                });
              }
            }
            return cb;
          }),
        };
      });
      const inCellTable = (x0, y0, x1, y1) => {
        const cx = (x0 + x1) / 2,
          cy = (y0 + y1) / 2;
        return T.some(t => cx > t.x0 && cx < t.x1 && cy > t.y0 && cy < t.y1);
      };
      // pagina mista: il testo aggiunto resta com'è (blocchi del PDF), dall'OCR si prende solo la scansione
      const old = md.pageData.get(pi),
        mixed = !!old?.mixed;
      const had = mixed
        ? old.blocks
            .flatMap(b => b.lines.flatMap(l => l.words || []))
            .map(w => ({ x0: w.x0 - 1, x1: w.x1 + 1, y0: w.base - w.size * 0.9, y1: w.base + w.size * 0.25 }))
        : [];
      for (const ln of data.lines || []) {
        const lid = 'L' + lidN++;
        // dimensione del carattere dall'altezza delle lettere: dipende da quali lettere ci sono (maiuscole, cifre, discendenti)
        const lt = (ln.words || []).map(w => w.text || '').join(' ');
        const desc = /[gjpqyQ,;()]/.test(lt),
          asc = /[A-Z0-9bdfhklt'"()ÀÈÉÌÒÙ]/.test(lt);
        const lh = (ln.bbox.y1 - ln.bbox.y0) / r.scale;
        const size = clamp(lh / (desc ? (asc ? 0.93 : 0.73) : asc ? 0.72 : 0.52), 4, 60);
        for (const w of ln.words || []) {
          const t = (w.text || '').trim();
          if (!t || (w.confidence ?? 0) < 25) continue;
          if (T.length && inCellTable(w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1)) continue; // letto già cella per cella
          const pts = [
            [w.bbox.x0, w.bbox.y0],
            [w.bbox.x1, w.bbox.y0],
            [w.bbox.x0, w.bbox.y1],
            [w.bbox.x1, w.bbox.y1],
          ].map(([x, y]) => OCRPrep.apply(Mi, x, y).map(v => v / r.scale));
          const x0 = Math.min(...pts.map(p => p[0])),
            x1 = Math.max(...pts.map(p => p[0])),
            y0 = Math.min(...pts.map(p => p[1])),
            y1 = Math.max(...pts.map(p => p[1]));
          const base = y1 - (/[gjpqyQ,;()\/|]/.test(t) ? size * 0.21 : 0);
          // lid/rb: la riga letta e la sua linea di base nella pagina raddrizzata (nelle scansioni storte le parole di una
          // stessa riga hanno basi diverse nella pagina: si raggruppano per riga letta, non per altezza)
          words.push({
            t,
            x0,
            x1,
            y0,
            y1,
            base,
            size,
            f: 'std:helv',
            b: false,
            i: false,
            fill: null,
            scan: true,
            lid,
            rb: ln.bbox.y1 / r.scale - (desc ? size * 0.21 : 0),
          });
        }
      }
      // le altre tabelle (senza celle rilette) dalla pagina disegnata
      const tables = mixed ? old.tables : cellTables.length ? cellTables.map(({ px, ...t }) => t) : tablesOf(img, S);
      const mine = had.length ? words.filter(w => !PageText.covered(had, w.x0, w.base - w.size * 0.75, w.x1, w.base + w.size * 0.1)) : words;
      // colore dell'inchiostro, carattere e dimensione misurati sulla scansione, riga per riga
      say(1, `Pagina ${pi + 1} — misura dei caratteri…`);
      await tick();
      mark('celle e parole');
      ScanEdit.styleLines(img, S, lineGroups(mine));
      mark('caratteri');
      const blocks = scanBlocks(pi, mine, tables);
      mark('blocchi');
      for (const b of blocks)
        for (const s of b.srcs) {
          const rr = { x: s.x - 1.5, y: s.base - s.size * 1.0, w: s.w + 3, h: s.size * 1.35 };
          s.cover = { ...rr, color: sampleArea(img, S, rr.x, rr.y, rr.x + rr.w, rr.y + rr.h).bg };
        }
      if (mixed)
        blocks.forEach((b, n) => {
          b.key = `${pi}:o${n}`;
        });
      if (r.canvas) r.canvas.width = r.canvas.height = 0;
      prep.release?.();
      // timbri, firme, loghi: oggetti da spostare o togliere (tutto ciò che è inchiostro ma non testo né linee)
      let objs = [];
      try {
        const allW = [...words, ...(mixed ? old.blocks.flatMap(b => b.lines.flatMap(l => l.words || [])) : [])];
        objs = ScanEdit.objects(
          img,
          S,
          allW.map(w => ({ x0: w.x0, x1: w.x1, y0: w.y0 ?? w.base - w.size * 0.9, y1: w.y1 ?? w.base + w.size * 0.25 })),
          [...(tables || []), ...(old?.tables || [])],
        ).map((o, n) => ({ ...o, key: `${pi}:ob${n}` }));
      } catch (e) {
        console.warn('oggetti', e);
      }
      mark('oggetti');
      md.pageData.set(pi, { blocks: mixed ? [...old.blocks, ...blocks] : blocks, scan: true, ocr: true, mixed, tables, objs });
      if (readKey(pi)) {
        const c = cloneRead(md.pageData.get(pi));
        if (c) READ_CACHE.set(readKey(pi), c);
      }
      md.pages.set(pi, Promise.resolve(md.pageData.get(pi)));
      md.letta(pi);
      md.libs.delete(pi);
      md.cross.clear(); // (lettere nuove: le altre pagine possono trovarne qui)
    };
    if (quiet) await work();
    else await withBusy(`Riconoscimento del testo della pagina ${pi + 1}…`, work);
    md.ocrProg = null;
    if (md.viewer.page - 1 === pi) {
      md.render();
      md.drawProps();
      toast('Testo della scansione riconosciuto: clicca su una riga per modificarla');
    }
    preparePatches(pi);
  }

  Object.assign(md, {
    nid,
    snap,
    applica,
    commit,
    undo,
    redo,
    restoreAll,
    undoNow,
    find,
    removeItem,
    getSrcLib,
    getUsage,
    initLocalFonts,
    localFontBytes,
    enableLocalFonts,
    pageVT,
    runCss,
    sameStyle,
    propsOf,
    textOf,
    maxSize,
    parseFill,
    blockRuns,
    renderForDetect,
    ensurePage,
    ocrSlots,
    ensurePatch,
    readKey,
    autoOcr,
    ocrPage,
  });
}
