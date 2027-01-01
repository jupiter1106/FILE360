import { canvasToBytes, clamp } from '../avvio.js';
import {
  DOC_ID,
  cellAt,
  classify,
  detectTables,
  fillTables,
  fixDigits,
  h_canvas,
  imageRegions,
  isVertLine,
  median,
  pct,
  tableAt,
  unskew,
} from '../docx-out.js';
import { regionsOf, vertBoxOf, vertInk } from './scrittura.js';
import { OCRFix } from '../ocr-regioni.js';
import { TextStyle } from '../text-style.js';
/* DocxOut: il Word dal risultato dell'OCR e il ritaglio delle immagini */
/* ---------- sorgente 1: risultato OCR (Tesseract) ----------
     data: risultato di recognize (già corretto); img: immagine in grigio su cui è stato fatto l'OCR (raddrizzata);
     rgba: pixel a colori della stessa immagine; s: px per punto */
/* copie di documenti d'identità sulla pagina (px): partono dalle righe a lettura ottica («C<ITA…<<<<») e prendono le
     scritte piccole e l'inchiostro attorno (foto, codice a barre, bordo della tessera), mai le righe di testo normale */
function docCopies(data, g, W, H, s) {
  const lines = (data.lines || []).filter(l => l.bbox && (l.words || []).some(w => (w.text || '').trim()));
  const txt = l => (l.words || []).map(w => w.text || '').join('');
  const mrz = lines.filter(l => {
    const t = txt(l).replace(/\s+/g, '');
    return t.length >= 20 && (t.match(/</g) || []).length >= 5 && /^[A-Z0-9<«]+$/i.test(t.replace(/[^A-Za-z0-9<«]/g, '')) && /<{3,}|«{2,}/.test(t);
  });
  if (!mrz.length) return [];
  const conf = l => {
    const ws = (l.words || []).filter(w => (w.text || '').trim());
    return ws.reduce((t, w) => t + (w.confidence ?? 100), 0) / Math.max(1, ws.length);
  };
  // testo normale: righe lunghe, lette con sicurezza e di un corpo da lettura (le scritte delle tessere sono di 5-6 punti)
  const body = l => (l.words || []).filter(w => (w.text || '').trim()).length >= 6 && conf(l) >= 85 && (l.bbox.y1 - l.bbox.y0) / s >= 7;
  const bodies = lines.filter(body).map(l => l.bbox);
  const out = [];
  for (const seed of mrz) {
    if (out.some(b => seed.bbox.y0 >= b.y0 && seed.bbox.y1 <= b.y1)) continue;
    const b = { ...seed.bbox };
    const gap = 40 * s;
    const band = 6 * s,
      maxGrow = 60 * s;
    const inkIn = (x0, y0, x1, y1) => {
      x0 = Math.max(0, Math.round(x0));
      x1 = Math.min(W, Math.round(x1));
      y0 = Math.max(0, Math.round(y0));
      y1 = Math.min(H, Math.round(y1));
      if (x1 <= x0 || y1 <= y0) return false;
      let n = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) if (g[y * W + x] < 150) n++;
      return n > (((x1 - x0) * (y1 - y0)) / 4) * 0.004;
    };
    const hitsBody = (x0, y0, x1, y1) => bodies.some(q => q.x0 < x1 && q.x1 > x0 && q.y0 < y1 && q.y1 > y0);
    // righe vicine e inchiostro attorno, a turno, finché la copia non smette di crescere (il codice a barre fa da ponte
    // tra le righe «<<<» e le scritte sopra)
    for (let giro = 0; giro < 4; giro++) {
      const prima = b.x0 + b.y0 + b.x1 + b.y1;
      let grew = true;
      while (grew) {
        grew = false;
        for (const l of lines) {
          const q = l.bbox;
          if (q.x0 >= b.x0 && q.x1 <= b.x1 && q.y0 >= b.y0 && q.y1 <= b.y1) continue;
          if (body(l) && !mrz.includes(l)) continue;
          const vgap = Math.max(q.y0 - b.y1, b.y0 - q.y1),
            wB = b.x1 - b.x0;
          if (vgap > gap || Math.min(q.x1, b.x1 + wB * 0.15) - Math.max(q.x0, b.x0 - wB * 0.15) <= 0) continue;
          b.x0 = Math.min(b.x0, q.x0);
          b.x1 = Math.max(b.x1, q.x1);
          b.y0 = Math.min(b.y0, q.y0);
          b.y1 = Math.max(b.y1, q.y1);
          grew = true;
        }
      }
      // l'inchiostro vicino (codice a barre, foto, bordo): fasce di 6 pt finché ce n'è, al massimo 60 pt per lato
      const start = { ...b };
      for (let k = 0; k < 40; k++) {
        let moved = false;
        if (b.y0 - band >= 0 && start.y0 - b.y0 < maxGrow && !hitsBody(b.x0, b.y0 - band, b.x1, b.y0) && inkIn(b.x0, b.y0 - band, b.x1, b.y0)) {
          b.y0 -= band;
          moved = true;
        }
        if (b.y1 + band <= H && b.y1 - start.y1 < maxGrow && !hitsBody(b.x0, b.y1, b.x1, b.y1 + band) && inkIn(b.x0, b.y1, b.x1, b.y1 + band)) {
          b.y1 += band;
          moved = true;
        }
        if (b.x0 - band >= 0 && start.x0 - b.x0 < maxGrow && !hitsBody(b.x0 - band, b.y0, b.x0, b.y1) && inkIn(b.x0 - band, b.y0, b.x0, b.y1)) {
          b.x0 -= band;
          moved = true;
        }
        if (b.x1 + band <= W && b.x1 - start.x1 < maxGrow && !hitsBody(b.x1, b.y0, b.x1 + band, b.y1) && inkIn(b.x1, b.y0, b.x1 + band, b.y1)) {
          b.x1 += band;
          moved = true;
        }
        if (!moved) break;
      }
      if (b.x0 + b.y0 + b.x1 + b.y1 === prima) break;
    }
    const pad = 2 * s;
    out.push({ x0: Math.max(0, b.x0 - pad), y0: Math.max(0, b.y0 - pad), x1: Math.min(W, b.x1 + pad), y1: Math.min(H, b.y1 + pad) });
  }
  return out;
}

/* tabella con tante parole, di cui almeno un terzo lette senza sicurezza */
function illeggibile(t) {
  const ws = t.cells.flatMap(c => (c.rows || []).flatMap(r => r.words)).filter(w => /[\p{L}\p{N}]/u.test(w.t || ''));
  return ws.length >= 60 && ws.filter(w => (w.conf ?? 100) < 60).length >= ws.length * 0.33;
}

/* segno di elenco «•» letto come lettera («e di essere…») o non letto affatto: si riconosce dal disegno. Un tondo pieno, più piccolo
   delle lettere, a mezza altezza e staccato dal testo da uno spazio largo, da solo alla sinistra della riga. */
function puntoElenco(l, img, s, words) {
  const { g, w: W, h: H } = img,
    ws = [...l.words].sort((a, b) => a.x0 - b.x0),
    corte = ws[1] && /^[^\p{L}\p{N}]{1,2}$|^[eoaEOCc0*°]$/u.test(ws[0].t) ? ws[0] : null,
    testo = corte ? ws[1] : ws[0];
  if (!testo || !/[\p{L}\p{N}]/u.test(testo.t)) return;
  const hs = ws.filter(w => w !== corte && /\p{L}{2}/u.test(w.t)).map(w => w.y1 - w.y0),
    alto = median(hs);
  if (!alto || alto < 8 || hs.length < 2) return;
  const da = Math.max(0, Math.round(testo.x0 - alto * 3.2)),
    a = Math.round(testo.x0 - alto * 0.45),
    y0 = Math.max(0, Math.round(testo.y0 - alto * 0.3)),
    y1 = Math.min(H, Math.round(testo.y1 + alto * 0.3));
  // tutto l'inchiostro alla sinistra del testo deve essere quel tondo
  let bx0 = a,
    bx1 = -1,
    by0 = y1,
    by1 = -1,
    n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = da; x < a; x++)
      if (g[y * W + x] < 128) {
        n++;
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
  if (bx1 < 0) return;
  const w = bx1 - bx0 + 1,
    h = by1 - by0 + 1,
    cy = (by0 + by1) / 2,
    pieno = n / (w * h);
  if (w < alto * 0.18 || w > alto * 0.65 || h < alto * 0.18 || h > alto * 0.65 || w / h > 1.35 || h / w > 1.35) return;
  if (pieno < 0.68 || pieno > 0.93 || bx0 <= da + 1 || testo.x0 - bx1 < alto * 0.6) return;
  if (cy < testo.y0 + alto * 0.15 || cy > testo.y1 - alto * 0.2) return;
  if (corte && (corte.x1 < bx0 - 2 * s || corte.x0 > bx1 + 2 * s)) return;
  const o = { t: '•', x0: bx0, x1: bx1 + 1, y0: by0, y1: by1 + 1, conf: 95, glue: false, bullet: true };
  l.words = [o, ...ws.filter(w => w !== corte)];
  // è una parola come le altre: il suo inchiostro non diventa un'immagine
  if (corte) words.splice(words.indexOf(corte), 1);
  words.push(o);
  l.x0 = Math.min(l.x0, bx0);
}

/* una copertina: la pagina è quasi tutta foto o colore e ha solo un titolo. Ritagliarne i pezzi la distrugge (le ombre di una foto sembrano
   tabelle): entra intera, e le parole lette diventano la sua descrizione. null se la pagina non è così */
export function copertina(data, rgba, W, H, s) {
  const lette = (data.lines || []).flatMap(l => (l.words || []).filter(w => (w.confidence ?? 100) >= 60 && /\p{L}{2}/u.test(w.text || '')));
  if (lette.length > 60) return null;
  const passo = Math.max(2, Math.round(s * 3));
  let n = 0,
    piene = 0;
  for (let y = passo; y < H; y += passo)
    for (let x = passo; x < W; x += passo) {
      const i = (y * W + x) * 4,
        min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
      n++;
      piene += min < 150 || Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - min > 70;
    }
  if (piene < n * 0.55) return null;
  const figura = {
    x0: 0,
    x1: W / s,
    top: 0,
    bottom: H / s,
    crop: [0, 0, W, H],
    fisso: true,
    fondo: true,
    kind: 'Copertina',
    testo: lette.map(w => w.text.trim()).join(' '),
  };
  return { lines: [], tables: [], images: [figura], immaginiTabella: 0, classify() {} };
}

export function fromOcr(data, img, s, rgba, { images = true, cellText = null } = {}) {
  // la striscia della pagina accanto (tolta dalla lettura dall'analisi della pagina) non entra nel Word nemmeno come immagine
  const strips = Array.isArray(data.regions) ? data.regions.filter(r => r && r.type === 'strip' && r.bbox) : [];
  if (strips.length && img && img.g) {
    const g2 = Uint8Array.from(img.g);
    for (const { bbox: b } of strips)
      for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(img.h, Math.ceil(b.y1)); y++)
        g2.fill(255, y * img.w + Math.max(0, Math.floor(b.x0)), y * img.w + Math.min(img.w, Math.ceil(b.x1)));
    img = { ...img, g: g2 };
  }
  const g = img.g,
    W = img.w,
    H = img.h;
  const L = [];
  const words = [];
  // tabelle (prima delle righe: il testo verticale nelle celle resta alla tabella)
  let tables = detectTables(g, W, H, s, 150);
  const gridLines = [];
  // una «tabella» che contiene solo testo verticale è la cornice di un riquadro ruotato (segnatura di protocollo): non è una tabella
  tables = tables.filter(t => {
    let v = 0,
      a = 0;
    const B = t.bbox || t;
    for (const l of data.lines || [])
      for (const w of l.words || []) {
        if (!w.bbox || !(w.text || '').trim()) continue;
        const cx = (w.bbox.x0 + w.bbox.x1) / 2,
          cy = (w.bbox.y0 + w.bbox.y1) / 2;
        if (cx > B.x0 && cx < B.x1 && cy > B.y0 && cy < B.y1) {
          a++;
          if (isVertLine(l)) v++;
        }
      }
    return !(a && v >= a * 0.6);
  });
  // «tabella» attraversata dal testo corrente (righe dello scanner o filetti scambiati per una griglia): le parole stanno a cavallo
  // delle linee interne, quindi non è una tabella
  tables = tables.filter(t => {
    if (t.C < 2) return true;
    let cross = 0,
      n = 0;
    for (const l of data.lines || []) {
      if (isVertLine(l) || !l.bbox) continue;
      const ws = (l.words || [])
        .filter(w => w.bbox && (w.text || '').trim() && tableAt([t], (w.bbox.x0 + w.bbox.x1) / 2, (w.bbox.y0 + w.bbox.y1) / 2, 0))
        .sort((a, b) => a.bbox.x0 - b.bbox.x0);
      if (ws.length < 3) continue;
      n++;
      // una parola a cavallo di una linea interna della griglia: in una tabella vera non succede mai
      if (
        ws.some(w => {
          if ((w.text || '').trim().length < 3) return false;
          const cy = (w.bbox.y0 + w.bbox.y1) / 2,
            [a] = unskew(t, w.bbox.x0, cy),
            [b] = unskew(t, w.bbox.x1, cy);
          return t.xs.slice(1, -1).some(x => a + 3 < x && x < b - 3);
        })
      )
        cross++;
    }
    return !(cross >= 3 && cross >= n * 0.3);
  });
  // pezzi di griglia (tabella riconosciuta solo in parte): se accanto, alla stessa altezza, c'è molto più testo che dentro,
  // la «tabella» spezzerebbe il flusso della pagina; il suo testo resta testo normale al suo posto
  if (tables.length) {
    const ws = (data.lines || []).filter(l => !isVertLine(l)).flatMap(l => (l.words || []).filter(w => w.bbox && (w.text || '').trim()));
    const all = tables;
    tables = tables.filter(t => {
      let n = 0,
        side = 0;
      const B = t.bbox || t;
      for (const w of ws) {
        const cx = (w.bbox.x0 + w.bbox.x1) / 2,
          cy = (w.bbox.y0 + w.bbox.y1) / 2;
        if (cy <= B.y0 || cy >= B.y1) continue;
        if (cx > B.x0 && cx < B.x1) n++;
        else if (!tables.some(o => o !== t && tableAt([o], cx, cy, 0))) side++;
      }
      return side <= n * 2 + 5;
    });
    // le linee della griglia scartata non diventano immagini
    for (const t of all)
      if (!tables.includes(t))
        gridLines.push(
          ...t.xs.map(x => ({ x0: x - 3 * s, x1: x + 3 * s, y0: t.y0 - 3 * s, y1: t.y1 + 3 * s, exact: true })),
          ...t.ys.map(y => ({ x0: t.x0 - 3 * s, x1: t.x1 + 3 * s, y0: y - 3 * s, y1: y + 3 * s, exact: true })),
        );
  }
  const inTable = b => !!tableAt(tables, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0);
  const inside = (b, r) => {
    const cx = (b.x0 + b.x1) / 2,
      cy = (b.y0 + b.y1) / 2;
    return cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1;
  };
  // regioni speciali: testo ruotato (casella verticale o immagine), scrittura a mano e firme (sempre immagine)
  const special = regionsOf(data, s, inTable);
  // «tabella» senza una parola dentro e attraversata da una firma o da un timbro: è la riga della firma incrociata dai
  // tratti a mano, non una tabella (diventava una griglia vuota sotto la firma). Le sue linee restano nell'immagine.
  {
    const ov = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    const marks = special.filter(r => (r.type === 'hand' || r.type === 'signature') && r.bbox);
    tables = tables.filter(t => {
      const B = t.bbox || t;
      const words = (data.lines || []).some(l =>
        (l.words || []).some(
          w => w.bbox && (w.text || '').trim() && (w.confidence ?? 100) >= 40 && tableAt([t], (w.bbox.x0 + w.bbox.x1) / 2, (w.bbox.y0 + w.bbox.y1) / 2, 0),
        ),
      );
      if (words || !marks.length) return true;
      return marks.reduce((a, r) => a + ov(r.bbox, B), 0) < (B.x1 - B.x0) * (B.y1 - B.y0) * 0.3;
    });
  }
  // copia di un documento d'identità (carta d'identità, passaporto, permesso di soggiorno): resta un'immagine intera, come
  // nell'originale; le sue scritte minuscole e le righe «<<<» non diventano testo da modificare
  const docBoxes = images ? docCopies(data, g, W, H, s) : [];
  const rotated = special.filter(r => r.type === 'rotated');
  // righe dello scanner (filetti lunghi di Tesseract): i segni «|», «I», «l» che ci stanno sopra non sono testo
  const scanLines = (data.blocks || []).filter(b => b.blocktype === 'VERT_LINE' && b.bbox && b.bbox.y1 - b.bbox.y0 > H * 0.25).map(b => b.bbox);
  for (const line of data.lines || []) {
    if (isVertLine(line) && !inTable(line.bbox)) continue; // testo verticale: mai nel corpo orizzontale (casella o immagine a parte)
    const ws = (line.words || []).filter(w => {
      if (!(w.text || '').trim() || !w.bbox) return false;
      if (rotated.some(r => inside(w.bbox, r.bbox))) return false;
      if (docBoxes.some(r => inside(w.bbox, r))) return false;
      const tb = inTable(w.bbox);
      if (!tb && /^[|¦]+$/.test(w.text.trim())) return false;
      // puntino di sporco letto come trattino o punto: molto più piccolo di un segno vero alla stessa altezza di riga
      if (/^[-–—.,'·_~]$/.test(w.text.trim()) && line.bbox && Math.max(w.bbox.x1 - w.bbox.x0, w.bbox.y1 - w.bbox.y0) < (line.bbox.y1 - line.bbox.y0) * 0.06)
        return false;
      if (
        !tb &&
        /^[|¦Il!1\[\]]$/.test(w.text.trim()) &&
        w.bbox.x1 - w.bbox.x0 < 2.5 * s &&
        scanLines.some(q => (w.bbox.x0 + w.bbox.x1) / 2 > q.x0 - 3 * s && (w.bbox.x0 + w.bbox.x1) / 2 < q.x1 + 3 * s)
      )
        return false;
      return true;
    });
    if (!ws.length) continue;
    const lb = line.bbox,
      rh = line.rowAttributes?.row_height;
    const sizePx = rh && rh > 3 ? rh / 0.92 : (lb.y1 - lb.y0) / 1.0;
    const bl = line.baseline;
    const baseAt = x => (bl && bl.x1 !== bl.x0 ? bl.y0 + ((x - bl.x0) * (bl.y1 - bl.y0)) / (bl.x1 - bl.x0) : lb.y1 - (lb.y1 - lb.y0) * 0.2);
    const lw = ws.map((w, i) => {
      let t = fixDigits(w.text.trim(), ws[i - 1]?.text.trim());
      if (!inTable(w.bbox)) t = t.replace(/^[|¦]+|[|¦]+$/g, '') || t;
      const o = { t, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, conf: w.confidence ?? 100, glue: !!w.glue };
      words.push(o);
      return o;
    });
    const bottoms = lw.filter(w => /[\p{L}\p{N}]/u.test(w.t)).map(w => w.y1);
    // altezze delle singole lettere riconosciute (misura diretta di altezza x e maiuscole)
    const symX = [],
      symCap = [],
      syms = [];
    for (const w of ws)
      for (const sy of w.symbols || []) {
        if ((sy.confidence ?? 99) < 60 || !sy.bbox) continue;
        syms.push({ c: sy.text, conf: sy.confidence ?? 99, x0: sy.bbox.x0, y0: sy.bbox.y0, x1: sy.bbox.x1, y1: sy.bbox.y1 });
        const hh = sy.bbox.y1 - sy.bbox.y0 - 1;
        if (/^[mnruvwxz]$/.test(sy.text)) symX.push(hh);
        else if (/^[EFHIKLMNTXZ]$/.test(sy.text)) symCap.push(hh);
      }
    L.push({
      x0: lb.x0,
      x1: lb.x1,
      top: lb.y0,
      bottom: lb.y1,
      base: bottoms.length ? pct(bottoms, 0.25) : baseAt((lb.x0 + lb.x1) / 2),
      sizePx,
      words: lw,
      symX,
      symCap,
      syms,
    });
  }
  for (const l of L) if (!inTable({ x0: l.x0, x1: l.x1, y0: l.top, y1: l.bottom })) puntoElenco(l, img, s, words);
  // formattazione misurata sull'immagine
  TextStyle.analyze(img, rgba, s, L);
  let regions = [];
  // regioni speciali → caselle verticali (pt) o zone che sono immagini per forza; i segni a mano nelle tabelle vanno nella loro cella
  const forced = docBoxes.map(b => ({ ...b, force: true, kind: DOC_ID })),
    vboxes = [],
    cellMarks = [];
  // segno minuscolo attaccato a una riga di testo (un punto e virgola, una parentesi che l'analisi ha preso per un tratto a
  // mano): l'inchiostro è già nella parola letta, come immagine sarebbe un doppione che si stacca dal testo
  const nearText = b =>
    L.some(l => {
      const em = l.sizePx || l.bottom - l.top;
      if (Math.max(b.x1 - b.x0, b.y1 - b.y0) > em * 0.75) return false;
      const vo = Math.min(l.bottom, b.y1) - Math.max(l.top, b.y0);
      return vo > (b.y1 - b.y0) * 0.5 && l.words.some(w => w.conf >= 60 && b.x0 < w.x1 + em * 0.5 && b.x1 > w.x0 - em * 0.5);
    });
  for (const r of special) {
    const b = { x0: Math.max(0, r.bbox.x0), y0: Math.max(0, r.bbox.y0), x1: Math.min(W, r.bbox.x1), y1: Math.min(H, r.bbox.y1) };
    if (b.x1 - b.x0 < 2 || b.y1 - b.y0 < 2) continue;
    if (docBoxes.some(d => inside(b, d))) continue;
    if ((r.type === 'hand' || r.type === 'signature') && nearText(b)) continue;
    if (r.type === 'rotated') {
      const conf = r.conf == null ? 100 : r.conf <= 1 ? r.conf * 100 : r.conf;
      const ink = r.lines?.length && conf >= 60 ? vertInk({ ...r, bbox: b }, g, W, H, s) : null;
      const vb = ink && vertBoxOf(r, ink);
      if (vb) vboxes.push({ ...vb, px: b });
      else forced.push({ ...b, force: true, kind: 'Riquadro verticale' });
    } else if (r.type === 'hand' || r.type === 'signature')
      (inTable(b) && r.type === 'hand' ? cellMarks : forced).push({ ...b, force: true, kind: r.type === 'hand' ? 'Scrittura a mano' : 'Firma' });
    else if (r.type === 'figure') forced.push({ ...b, force: true, kind: 'Immagine' });
    else if (r.type === 'stamp' && !words.some(w => inside(w, b) && w.conf >= 60)) forced.push({ ...b, force: true, kind: 'Timbro' });
  }
  // letture spurie sopra parole sicure di un'altra riga (stampa del retro, sporco): via
  {
    const sure = L.flatMap(l => l.words.filter(w => w.conf >= 80).map(w => ({ w, l })));
    const ov = (o, w) => Math.max(0, Math.min(o.x1, w.x1) - Math.max(o.x0, w.x0)) * Math.max(0, Math.min(o.y1, w.y1) - Math.max(o.y0, w.y0)),
      area = w => (w.x1 - w.x0) * (w.y1 - w.y0);
    // incerta (<40) che tocca per un terzo una parola sicura, o poco sicura (<75) e quasi tutta dentro una parola sicura più sicura di lei
    for (const l of L)
      l.words = l.words.filter(
        w =>
          !sure.some(
            o =>
              o.l !== l && o.w !== w && ((w.conf < 40 && ov(o.w, w) > area(w) * 0.3) || (w.conf < 75 && o.w.conf >= w.conf + 15 && ov(o.w, w) > area(w) * 0.8)),
          ),
      );
  }
  // fuori dalle tabelle: crocetta o spunta isolata letta come lettera → immagine al suo posto
  for (const l of L)
    l.words = l.words.filter((w, k) => {
      if (inTable(w) || !/^[xX×✗✘✓✔]$/.test(w.t) || w.conf >= 92) return true;
      const hh = w.y1 - w.y0,
        a = l.words[k - 1],
        b = l.words[k + 1];
      if ((a && w.x0 - a.x1 < hh * 2.5) || (b && b.x0 - w.x1 < hh * 2.5)) return true;
      if (images) forced.push({ x0: w.x0 - s, y0: w.y0 - s, x1: w.x1 + s, y1: w.y1 + s, force: true, kind: 'Segno a mano' });
      return false;
    });
  for (const t of tables)
    for (const c of t.cells) for (const m of [c.mark, ...(c.marks || [])]) if (m?.bbox || m?.x1 != null) cellMarks.push({ ...(m.bbox || m) });
  // anche letta male (fine di una riga storta, fax): parola del dizionario o numero, dentro una riga di parole sicure,
  // alta come loro e accanto a loro. Non diventa un'immagine (prima finiva ritagliata come «Firma» e il testo spariva).
  const SHORT = /^(a|e|è|o|i|ò|à|di|da|in|il|la|lo|le|un|al|ai|ed|ad|ne|ci|si|mi|ti|vi|su|del|che|non|per|con|tra|fra|una|uno|gli|dei|nel|sul|dal)$/i;
  const lexical = w => {
    const c = (w.t || '').replace(/^[(«"'“]+|[.,;:!?)»"'”]+$/g, '');
    if (!c) return false;
    if (/^[€$]?\d[\d.,/:-]*\d%?$/.test(c) || /^\d$/.test(c)) return true;
    if (!/^\p{L}+$/u.test(c)) return false;
    return c.length <= 3 ? SHORT.test(c) : typeof OCRFix !== 'undefined' && OCRFix.isWord(c.toLowerCase());
  };
  const inLine = w => {
    const l = L.find(x => x.words.includes(w));
    if (!l) return false;
    const sure = l.words.filter(v => v !== w && v.conf >= 50);
    if (sure.length < 3) return false;
    const hs = median(sure.map(v => v.y1 - v.y0)),
      hw = w.y1 - w.y0,
      cy = (w.y0 + w.y1) / 2;
    if (!(hw > hs * 0.45 && hw < hs * 1.6)) return false;
    const near = sure.filter(v => Math.min(Math.abs(w.x0 - v.x1), Math.abs(v.x0 - w.x1)) < hs * 3);
    // continua la riga: subito dopo un'altra parola (lo sporco prima del margine o isolato non passa)
    const prev = l.words.filter(v => v !== w && v.x1 <= w.x0 + hs * 0.3).sort((p2, q) => q.x1 - p2.x1)[0];
    if (!prev || w.x0 - prev.x1 > hs * 1.5) return false;
    return near.some(v => Math.abs((v.y0 + v.y1) / 2 - cy) < hs * 0.6);
  };
  // prima parola di una riga di testo sicuro, letta male (una sigla tra parentesi, un nome proprio): allineata al margine
  // delle altre righe, alta come le parole della riga e attaccata alla seconda. È testo, non un ritaglio da spostare.
  const starts = L.filter(l => l.words.filter(v => v.conf >= 80).length >= 4).map(l => Math.min(...l.words.map(v => v.x0)));
  const lineStart = w => {
    if (w.conf < 30 || (w.t.match(/[\p{L}\p{N}]/gu) || []).length < 3) return false;
    const l = L.find(x => x.words.includes(w));
    if (!l || l.words[0] !== w) return false;
    const sure = l.words.filter(v => v !== w && v.conf >= 70);
    if (sure.length < 3) return false;
    const hs = median(sure.map(v => v.y1 - v.y0)),
      hw = w.y1 - w.y0;
    if (!(hw > hs * 0.6 && hw < hs * 1.5)) return false;
    const next = l.words[1];
    if (!next || next.x0 - w.x1 > hs * 1.2) return false;
    return starts.filter(x => Math.abs(x - w.x0) < hs * 1.5).length >= 2;
  };
  if (images) {
    // parola "vera" (anche se letta con poca sicurezza: codici fiscali, email…) o scarabocchio/logo?
    const textlike = w => w.conf >= 50 || (w.conf >= 25 && w.t.length >= 6 && /[\p{L}\p{N}]{4,}/u.test(w.t)) || (lexical(w) && inLine(w)) || lineStart(w);
    words.forEach(w => (w.ok = textlike(w)));
    const boxes = [
      ...words.filter(w => w.ok).map(w => ({ x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 })),
      ...tables.map(t => {
        const B = t.bbox || t;
        return { x0: B.x0 - 4, y0: B.y0 - 4, x1: B.x1 + 4, y1: B.y1 + 4, exact: true };
      }),
      ...vboxes.map(v => ({ x0: v.px.x0 - 3 * s, y0: v.px.y0 - 3 * s, x1: v.px.x1 + 3 * s, y1: v.px.y1 + 3 * s, exact: true })),
      ...gridLines,
    ];
    regions = [...imageRegions(g, W, H, s, boxes, 150), ...forced];
    // zone che attraversano molto testo (timbri o firme sopra le righe): ricalcola mascherando le righe intere
    const lineBoxes = L.filter(l => l.words.filter(w => w.ok).length >= Math.max(2, l.words.length * 0.6)).map(l => ({
      x0: Math.min(...l.words.filter(w => w.ok).map(w => w.x0)),
      x1: Math.max(...l.words.filter(w => w.ok).map(w => w.x1)),
      y0: l.top,
      y1: l.bottom,
    }));
    const covered = r => {
      let a = 0;
      for (const b of boxes) {
        const iw = Math.min(b.x1, r.x1) - Math.max(b.x0, r.x0),
          ih = Math.min(b.y1, r.y1) - Math.max(b.y0, r.y0);
        if (iw > 0 && ih > 0) a += iw * ih;
      }
      return a / Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0));
    };
    const wordsIn = r => boxes.filter(b => (b.x0 + b.x1) / 2 > r.x0 && (b.x0 + b.x1) / 2 < r.x1 && (b.y0 + b.y1) / 2 > r.y0 && (b.y0 + b.y1) / 2 < r.y1).length;
    const textual = r => !r.force && (covered(r) > 0.15 || (wordsIn(r) >= 4 && covered(r) > 0.04));
    if (regions.some(textual)) {
      const alt = imageRegions(g, W, H, s, [...boxes, ...lineBoxes], 150);
      regions = regions.flatMap(r => (textual(r) ? alt.filter(a => a.x0 >= r.x0 - 2 && a.x1 <= r.x1 + 2 && a.y0 >= r.y0 - 2 && a.y1 <= r.y1 + 2) : [r]));
    }
    // due zone separate da una riga di testo tenuto non si fondono (la riga dello scanner o un timbro non devono inghiottire il testo in mezzo)
    const okLines = L.filter(l => l.words.filter(w => w.ok).length >= 3);
    const sepByText = (a, b) => {
      const top = Math.min(a.y1, b.y1),
        bot = Math.max(a.y0, b.y0);
      return (
        bot - top > 2 * s && okLines.some(l => !l.gone && l.top >= top - 3 && l.bottom <= bot + 3 && l.x0 < Math.max(a.x1, b.x1) && l.x1 > Math.min(a.x0, b.x0))
      );
    };
    const mergeAll = () => {
      // fondi le zone sovrapposte o vicine sulla stessa fascia
      let merged = true;
      while (merged) {
        merged = false;
        outer: for (let i = 0; i < regions.length; i++)
          for (let j = i + 1; j < regions.length; j++) {
            const a = regions[i],
              b = regions[j];
            const vo = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0),
              hg = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1);
            const ho = -hg,
              minW = Math.min(a.x1 - a.x0, b.x1 - b.x0);
            // le zone date dall'analisi (mano, firme…) si uniscono solo ai pezzi d'inchiostro che le toccano
            const ok =
              a.force || b.force
                ? vo > 0 && hg < 0 && !(a.force && b.force && a.kind !== b.kind)
                : (vo > Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.3 && hg < 12 * s) ||
                  (vo > -4 * s && hg < 0) ||
                  (vo > -16 * s && ho > minW * 0.6 && !sepByText(a, b));
            if (ok) {
              regions[i] = {
                ...(a.force ? a : b.force ? b : {}),
                x0: Math.min(a.x0, b.x0),
                y0: Math.min(a.y0, b.y0),
                x1: Math.max(a.x1, b.x1),
                y1: Math.max(a.y1, b.y1),
              };
              regions.splice(j, 1);
              merged = true;
              break outer;
            }
          }
      }
    };
    const bodyPx = median(L.filter(l => l.words.length >= 4).map(l => l.sizePx)) || 40;
    // scritte brevi accanto ai loghi (stessa fascia, immagine più alta del testo) diventano parte dell'immagine
    for (let pass = 0; pass < 3; pass++) {
      mergeAll();
      let changed = false;
      for (const r of regions)
        for (const l of L) {
          if (l.gone) continue;
          const lh = l.bottom - l.top,
            vo = Math.min(l.bottom, r.y1) - Math.max(l.top, r.y0);
          const hNear = l.x0 < r.x1 + 40 * s && l.x1 > r.x0 - 40 * s;
          const conf = l.words.reduce((t, w) => t + w.conf, 0) / l.words.length;
          // solo didascalie piccole o scritte poco leggibili (non titoli o testo normale vicino a un timbro)
          if (vo > lh * 0.5 && hNear && l.words.length <= 8 && (conf < 72 || (l.sizePx < bodyPx * 0.85 && r.y1 - r.y0 >= lh * 1.8))) {
            l.gone = true;
            changed = true;
            r.x0 = Math.min(r.x0, l.x0 - 2);
            r.x1 = Math.max(r.x1, l.x1 + 2);
            r.y0 = Math.min(r.y0, l.top - 2);
            r.y1 = Math.max(r.y1, l.bottom + 2);
          }
        }
      if (!changed) break;
    }
    mergeAll();
    // parole poco affidabili dentro le immagini (firme, timbri) non sono testo; nella scrittura a mano e nelle firme nessuna parola
    for (const l of L)
      l.words = l.words.filter(w => !regions.some(r => inside(w, r) && (!w.ok || r.kind === 'Scrittura a mano' || r.kind === 'Firma' || r.kind === DOC_ID)));
  }
  // testo nelle tabelle
  const free = fillTables(
    tables,
    L.filter(l => !l.gone),
    s,
    img,
    rgba,
    { marks: true, cellText, skip: special.filter(r => r.type === 'hand' || r.type === 'signature').map(r => r.bbox) },
  );
  // tabella fitta e in gran parte illeggibile (cifre di 4 punti, celle attaccate): riscriverla vorrebbe dire riempire il Word di
  // lettere a caso. Resta l'immagine della tabella, al suo posto; il testo che si è riusciti a leggere è nel PDF ricercabile
  const illeggibili = images ? tables.filter(illeggibile) : [];
  if (illeggibili.length) {
    tables = tables.filter(t => !illeggibili.includes(t));
    for (const t of illeggibili) {
      const B = t.bbox || t,
        r = {
          x0: Math.max(0, B.x0 - 2 * s),
          y0: Math.max(0, B.y0 - 2 * s),
          x1: Math.min(W, B.x1 + 2 * s),
          y1: Math.min(H, B.y1 + 2 * s),
          force: true,
          kind: 'Tabella',
        };
      regions = regions.filter(o => !inside(o, r));
      regions.push(r);
    }
  }
  const inIlleggibile = w => illeggibili.some(t => inside(w, t.bbox || t));
  for (const t of tables) for (const c of t.cells) cellMarks.push(...(c.markBoxes || []));
  const pt = v => v / s;
  const wordPt = (w, l) => ({
    t: w.t,
    x0: pt(w.x0),
    x1: pt(w.x1),
    b: w.b,
    i: w.i,
    u: w.u,
    st: w.st,
    color: w.color,
    hl: w.hl,
    font: w.font,
    size: w.size ?? l.size,
    glue: w.glue,
    bullet: w.bullet,
    lm: w.lm,
  });
  const lines = free
    .map(l => {
      // scarta righe di sole parole illeggibili (sporco, macchie)
      const good = l.words.filter(
        (w, i) =>
          w.conf >= 40 ||
          w.bullet ||
          /[\p{L}\p{N}]{2,}/u.test(w.t) ||
          (lexical(w) && inLine(w)) ||
          (i === 0 && l.words[1] && w.t.length <= 2 && l.words[1].x0 - w.x1 > l.sizePx * 0.8),
      );
      if (!good.length) return null;
      const size = clamp(l.sizeM || l.sizePx / s, 5, 72);
      good.forEach(w => (w.size = size));
      return {
        x0: pt(Math.min(...good.map(w => w.x0))),
        x1: pt(Math.max(...good.map(w => w.x1))),
        top: pt(l.top),
        bottom: pt(l.bottom),
        base: pt(l.baseM ?? l.base),
        size,
        words: good.map(w => wordPt(w, { size })),
      };
    })
    .filter(Boolean);
  // scuro «vero» sull'immagine a colori originale (la preparazione rende scura anche la stampa trasparente del retro)
  const lum = i => (rgba ? (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8 : g[i]);
  // segni nelle celle: ritaglio stretto attorno all'inchiostro (senza i bordi della cella)
  const markImgs = [];
  for (const m of cellMarks) {
    const mx = (m.x0 + m.x1) / 2,
      my = (m.y0 + m.y1) / 2,
      t = tableAt(tables, mx, my, 0),
      c = t && cellAt(t, mx, my);
    if (!c) continue;
    const cb = c.quad
      ? {
          x0: Math.min(c.quad[0][0], c.quad[3][0]),
          x1: Math.max(c.quad[1][0], c.quad[2][0]),
          y0: Math.min(c.quad[0][1], c.quad[1][1]),
          y1: Math.max(c.quad[2][1], c.quad[3][1]),
        }
      : c;
    // segno alto quanto il testo della cella: è un pezzo di stampa che l'OCR non ha letto, non un segno a mano
    const th = median((c.words || []).filter(w => /[\p{L}\p{N}]{2,}/u.test(w.t || '')).map(w => w.y1 - w.y0));
    if (th && m.y1 - m.y0 < th * 1.3) continue;
    // per metà (o più) coperto da parole lette e non molto più alto del testo: è stampa
    const covW = (c.words || []).reduce(
      (a, w) => a + Math.max(0, Math.min(w.x1, m.x1) - Math.max(w.x0, m.x0)) * Math.max(0, Math.min(w.y1, m.y1) - Math.max(w.y0, m.y0)),
      0,
    );
    if (th && covW > (m.x1 - m.x0) * (m.y1 - m.y0) * 0.5 && m.y1 - m.y0 < th * 2.2) continue;
    // i segni trovati come componente d'inchiostro (ImgKit.cellMarks) si ritagliano come sono: niente stampa vicina nel ritaglio
    const ins = 2.5 * s,
      pad = m.exact ? 1.5 * s : 4 * s;
    const X0 = Math.round(Math.max(cb.x0 + ins, m.x0 - pad, 0)),
      X1 = Math.round(Math.min(cb.x1 - ins, m.x1 + pad, W)),
      Y0 = Math.round(Math.max(cb.y0 + ins, m.y0 - pad, 0)),
      Y1 = Math.round(Math.min(cb.y1 - ins, m.y1 + pad, H));
    let a = X1,
      b = Y1,
      e = X0 - 1,
      f = Y0 - 1,
      dk = 0;
    for (let y = Y0; y < Y1; y++)
      for (let x = X0; x < X1; x++) {
        const v = g[y * W + x];
        if (v < 150) {
          if (x < a) a = x;
          if (x > e) e = x;
          if (y < b) b = y;
          if (y > f) f = y;
        }
        if (v < 100 && lum(y * W + x) < 110) dk++;
      }
    // poco inchiostro scuro o grumo minuscolo: sporco o stampa del retro, non un segno (la lettura sbagliata resta comunque fuori dal testo)
    if (e < a || f < b || dk < 5 * s * s || e - a < 3.5 * s || f - b < 3.5 * s) continue;
    const q = Math.round((m.exact ? 1 : 3) * s),
      x0 = Math.max(X0, a - q),
      y0 = Math.max(Y0, b - q),
      x1 = Math.min(X1, e + 1 + q),
      y1 = Math.min(Y1, f + 1 + q);
    if (markImgs.some(o => o._c === c && o._px[0] < x1 && o._px[2] > x0 && o._px[1] < y1 && o._px[3] > y0)) continue;
    const im = {
      x0: x0 / s,
      x1: x1 / s,
      top: y0 / s,
      bottom: y1 / s,
      crop: [x0, y0, x1 - x0, y1 - y0],
      kind: 'Segno a mano',
      cell: true,
      _c: c,
      _px: [x0, y0, x1, y1],
    };
    (c.marks2 ||= []).push(im);
    markImgs.push(im);
  }
  const tablesPt = tables.map(t => ({
    ...t,
    xs: t.xs.map(pt),
    ys: t.ys.map(pt),
    x0: pt(t.x0),
    x1: pt(t.x1),
    y0: pt(t.y0),
    y1: pt(t.y1),
    lines: undefined,
    bbox: undefined,
    quad: undefined,
    skew: undefined,
    cells: t.cells.map(c => ({
      ...c,
      x0: pt(c.x0),
      x1: pt(c.x1),
      y0: pt(c.y0),
      y1: pt(c.y1),
      words: undefined,
      mark: undefined,
      marks: c.marks2 || [],
      marks2: undefined,
      markBoxes: undefined,
      quad: undefined,
      rows: c.rows.map(r => ({ base: pt(r.base), words: r.words.map(w => ({ ...wordPt(w, {}), size: clamp(w.size || (w.lsize ? w.lsize : 10), 5, 72) })) })),
    })),
  }));
  markImgs.forEach(im => {
    delete im._c;
    delete im._px;
  });
  // nelle immagini si cancella il testo che resta testo nel Word (così firme e timbri si possono spostare senza duplicati);
  // riquadri delle parole riportati alla fascia della loro riga (le riletture li gonfiano) e mai cancellature implausibili
  const kept = L.filter(l => !l.gone).flatMap(l => {
    const ws = l.words.filter(w => w.ok !== false && !inIlleggibile(w) && (w.conf >= 50 || /[\p{L}\p{N}]{3,}/u.test(w.t)));
    const c0 = median(l.words.map(w => w.y0)),
      c1 = median(l.words.map(w => w.y1)),
      hh = Math.max(1, c1 - c0);
    return ws
      .map(w => ({ x0: w.x0, x1: w.x1, y0: Math.max(w.y0, c0 - hh * 0.25), y1: Math.min(w.y1, c1 + hh * 0.25), n: w.t.length, hh }))
      .filter(w => w.x1 - w.x0 <= Math.max(2, w.n) * w.hh * 1.3);
  });
  const imgs = regions.map(r => {
    const pad = Math.round(2 * s);
    const x0 = Math.max(0, r.x0 - pad),
      y0 = Math.max(0, r.y0 - pad),
      x1 = Math.min(W, r.x1 + pad),
      y1 = Math.min(H, r.y1 + pad);
    const erase =
      r.kind === 'Riquadro verticale'
        ? []
        : kept.filter(w => w.x1 > x0 && w.x0 < x1 && w.y1 > y0 && w.y0 < y1).map(w => [w.x0 - 1, w.y0 - 1, w.x1 - w.x0 + 2, w.y1 - w.y0 + 2]);
    // righe dello scanner tolte dalla lettura: si tolgono anche dal ritaglio a colori (tracciati in px, solo se la pagina non è stata raddrizzata nelle curve)
    const strokes = data.warp
      ? []
      : (data.scanLines || [])
          .filter(L => {
            for (let i = 0; i < (L.pts || []).length; i += 2)
              if (L.pts[i] > x0 - 8 && L.pts[i] < x1 + 8 && L.pts[i + 1] > y0 - 8 && L.pts[i + 1] < y1 + 8) return true;
            return false;
          })
          .map(L => ({ pts: L.pts, w: (L.width || 3) + 2 }));
    return { x0: x0 / s, x1: x1 / s, top: y0 / s, bottom: y1 / s, crop: [x0, y0, x1 - x0, y1 - y0], erase, strokes, kind: null, _r: r };
  });
  // caselle di testo verticale: nessun ritaglio, il testo resta modificabile
  for (const v of vboxes) {
    const { px, ...box } = v;
    imgs.push({ x0: box.x0, x1: box.x1, top: box.y0, bottom: box.y1, box, kind: 'Testo verticale' });
  }
  imgs.push(...markImgs);
  // sulla pagina della copia di un documento, le altre zone grandi sono l'altra facciata (fronte con la foto)
  const docA = Math.max(0, ...docBoxes.map(b => (b.x1 - b.x0) * (b.y1 - b.y0)));
  return {
    lines,
    immaginiTabella: illeggibili.length,
    images: imgs,
    tables: tablesPt,
    classify: page =>
      imgs.forEach(im => {
        if (!im._r) return;
        im.kind = im._r.kind || (docA && (im._r.x1 - im._r.x0) * (im._r.y1 - im._r.y0) >= docA * 0.5 ? DOC_ID : classify(im._r, s, page, g, W));
        delete im._r;
      }),
  };
}

/* ritaglia le immagini (JPEG se a colori/foto, PNG trasparente se a tratto) a ~200 dpi */
/* esatte = ritagli di una pagina nata al computer: i colori restano quelli, anche i fondi chiari che su una scansione sarebbero carta sporca */
export async function cropImages(imgs, canvas, s, { esatte = false, pulita = null } = {}) {
  for (const im of imgs) {
    if (!im.crop) continue; // caselle di testo: niente da ritagliare
    const [x, y, w, h] = im.crop;
    const k = Math.min(1, 200 / 72 / s);
    const c = h_canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im.erase?.length && pulita ? pulita : canvas, x, y, w, h, 0, 0, c.width, c.height);
    if (im.erase?.length && !pulita) {
      for (const [ex, ey, ew, eh, colore] of im.erase) {
        ctx.fillStyle = colore || '#fff';
        ctx.fillRect((ex - x) * k, (ey - y) * k, ew * k, eh * k);
      }
    }
    for (const L of im.strokes || []) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = L.w * k;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < L.pts.length; i += 2) ctx[i ? 'lineTo' : 'moveTo']((L.pts[i] - x) * k, (L.pts[i + 1] - y) * k);
      ctx.stroke();
    }
    const id = ctx.getImageData(0, 0, c.width, c.height),
      d = id.data;
    let color = 0,
      mid = 0;
    for (let i = 0; i < d.length; i += 16) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]),
        mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx - mn > 40) color++;
      if (mn > 60 && mx < 200) mid++;
    }
    const photo = color + mid > (d.length / 16) * 0.15;
    if (!photo) {
      // tratto su sfondo trasparente: firme e timbri si sovrappongono al testo come sulla carta
      for (let i = 0; i < d.length; i += 4) {
        if (esatte) {
          // il bianco diventa trasparente e il resto quanto basta perché sulla carta si riveda lo stesso colore
          const a = 255 - Math.min(d[i], d[i + 1], d[i + 2]);
          if (a) for (let k = 0; k < 3; k++) d[i + k] = Math.round(((d[i + k] - 255 + a) * 255) / a);
          d[i + 3] = a;
          continue;
        }
        const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        d[i + 3] = l >= 235 ? 0 : l > 175 ? Math.round(((235 - l) / 60) * 255) : 255;
      }
      ctx.putImageData(id, 0, 0);
    }
    im.ext = photo ? 'jpeg' : 'png';
    im.bytes = await canvasToBytes(c, photo ? 'image/jpeg' : 'image/png', 0.88);
    c.width = c.height = 0;
    delete im.crop;
    delete im.erase;
    delete im.strokes;
  }
  return imgs;
}
