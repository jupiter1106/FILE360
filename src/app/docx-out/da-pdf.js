import { charOffsets, guessFont } from '../attrezzi-pdf.js';
import { clamp } from '../avvio.js';
import { classify, detectTables, fillTables, h_canvas, imageRegions, isVertLine, median } from '../docx-out.js';
import { cropImages } from './da-ocr.js';
import { pdfjsLib } from '../librerie.js';
import { OCRPrep } from '../ocr-preparazione.js';
import { TextStyle } from '../text-style.js';
/* DocxOut: il Word da pagine con testo (pdf.js), testo ruotato, righe saltate dall'OCR, parole lette due volte */
/* ---------- sorgente 2: pagina che contiene già testo (pdf.js) ---------- */
/* l'immagine della pagina senza le lettere: le aste di I, l, T e degli 1 incolonnati sembrano linee verticali di una tabella.
   Si copre il corpo della parola (dalla riga di base in su, le linee sotto il testo restano) col colore che ha intorno. */
function senzaLettere(img, righe, s) {
  const { w: W, h: H } = img,
    g = img.g.slice();
  for (const l of righe)
    for (const p of l.words) {
      const sz = (p.size || l.size) * s,
        x0 = Math.max(1, Math.round(p.x0)),
        x1 = Math.min(W - 2, Math.round(p.x1)),
        y0 = Math.max(0, Math.round(l.base - sz * 0.74)),
        y1 = Math.min(H - 1, Math.round(l.base));
      if (x1 <= x0 || y1 <= y0) continue;
      const bordo = [];
      for (let y = y0; y <= y1; y++) bordo.push(img.g[y * W + x0 - 1], img.g[y * W + x1 + 1]);
      const colore = median(bordo);
      for (let y = y0; y <= y1; y++) g.fill(colore, y * W + x0, y * W + x1 + 1);
    }
  return g;
}
/* riquadri colorati con del testo dentro: il testo è già nel documento Word, l'immagine dello sfondo non deve ripeterlo.
   Sotto una tabella scritta (righe di numeri) lo sfondo si toglie del tutto. I grafici con le loro etichette restano come sono. */
function sfondi(imgs, righe, rgba, W, H) {
  const NUM = /^[-+−(]?\d[\d.,]*%?\)?$/;
  return imgs.filter(im => {
    if (!im.crop) return true;
    const [x, y, w, h] = im.crop,
      dentro = righe.flatMap(l =>
        l.words.filter(q => (q.x0 + q.x1) / 2 > x && (q.x0 + q.x1) / 2 < x + w && l.base - 2 > y && l.base - 2 < y + h).map(q => ({ q, l })),
      );
    if (dentro.length < 5 || dentro.filter(d => d.l.words.length >= 5).length < dentro.length * 0.6) return true;
    if (dentro.filter(d => NUM.test(d.q.t)).length >= dentro.length * 0.4) return false;
    im.erase = dentro.map(({ q, l }) => {
      const x0 = Math.max(0, Math.floor(q.x0) - 2),
        x1 = Math.min(W - 1, Math.ceil(q.x1) + 2),
        y0 = Math.max(0, Math.floor(l.top) - 1),
        y1 = Math.min(H - 1, Math.ceil(l.bottom) + 1);
      const bordo = [0, 1, 2].map(k => {
        const v = [];
        for (let yy = y0; yy <= y1; yy += 2) v.push(rgba[(yy * W + x0) * 4 + k], rgba[(yy * W + x1) * 4 + k]);
        return median(v);
      });
      return [x0, y0, x1 - x0, y1 - y0, `rgb(${bordo.join()})`];
    });
    return true;
  });
}
const FONT_MAP = [
  [/times|tnr|liberationserif|nimbusrom|tinos/i, 'Times New Roman'],
  [/arial|helvetica|liberationsans|nimbussans|arimo/i, 'Arial'],
  [/courier|liberationmono|nimbusmono|cousine/i, 'Courier New'],
  [/calibri|carlito/i, 'Calibri'],
  [/cambria|caladea/i, 'Cambria'],
  [/garamond/i, 'Garamond'],
  [/georgia/i, 'Georgia'],
  [/verdana/i, 'Verdana'],
  [/tahoma/i, 'Tahoma'],
  [/trebuchet/i, 'Trebuchet MS'],
  [/bookantiqua|palatino/i, 'Book Antiqua'],
  [/centurygothic/i, 'Century Gothic'],
  [/segoeui/i, 'Segoe UI'],
  [/dejavusans(?!mono)/i, 'DejaVu Sans'],
  [/dejavuserif/i, 'DejaVu Serif'],
  [/opensans/i, 'Open Sans'],
  [/roboto/i, 'Roboto'],
  [/titillium/i, 'Titillium Web'],
  [/lato/i, 'Lato'],
  [/gill ?sans/i, 'Gill Sans MT'],
  [/frutiger/i, 'Frutiger'],
  [/futura/i, 'Futura'],
  [/symbol/i, 'Symbol'],
  [/wingdings/i, 'Wingdings'],
];

export function fontInfo(f) {
  const raw = (f?.name || f?.loadedName || '').replace(/^[A-Z]{6}\+/, '');
  const flat = raw.replace(/[-_,\s]/g, '');
  let fam = null;
  for (const [re, name] of FONT_MAP)
    if (re.test(flat)) {
      fam = name;
      break;
    }
  if (!fam) {
    const base = raw.split(/[-,]/)[0].replace(/(MT|PS|Std|Pro|LT)$/g, '');
    fam = base.replace(/([a-z])([A-Z])/g, '$1 $2').trim() || null;
  }
  const style = raw.slice(raw.search(/[-,]/) + 1);
  const b = /bold|black|heavy|semibold|demi/i.test(style) || /bold|black|heavy/i.test(raw) || f?.bold === true || f?.black === true;
  const i = /italic|oblique|kursiv|inclined/i.test(raw) || f?.italic === true;
  return { fam, b, i };
}

/* testo dei PDF digitali ruotato di 90°/270°: righe (stessa x della linea di base) e riquadri (righe vicine), in pt */
function pdfVertBoxes(vitems) {
  const rows = [];
  for (const t of [...vitems].sort((a, b) => a.x - b.x)) {
    const r = rows.find(o => o.up === t.up && Math.abs(o.x - t.x) < Math.min(o.size, t.size) * 0.35);
    if (r) r.items.push(t);
    else rows.push({ x: t.x, up: t.up, size: t.size, items: [t] });
  }
  for (const r of rows) {
    const its = r.items.sort((a, b) => (r.up ? b.y - a.y : a.y - b.y));
    let t = '',
      end = null;
    for (const it of its) {
      const st = it.y;
      if (end != null && (r.up ? end - st : st - end) > it.size * 0.15 && !/\s$/.test(t)) t += ' ';
      t += it.str;
      end = r.up ? it.y - it.len : it.y + it.len;
    }
    r.t = t.replace(/\s+/g, ' ').trim();
    r.start = r.up ? Math.max(...its.map(i => i.y)) : Math.min(...its.map(i => i.y));
    r.end = r.up ? Math.min(...its.map(i => i.y - i.len)) : Math.max(...its.map(i => i.y + i.len));
    r.size = median(its.map(i => i.size));
  }
  const groups = [];
  for (const r of rows.filter(r => r.t)) {
    const y0 = Math.min(r.start, r.end),
      y1 = Math.max(r.start, r.end);
    const g = groups.find(o => o.up === r.up && Math.abs(o.lastX - r.x) < r.size * 2.6 && Math.min(o.y1, y1) > Math.max(o.y0, y0));
    if (g) {
      g.rows.push(r);
      g.lastX = r.x;
      g.y0 = Math.min(g.y0, y0);
      g.y1 = Math.max(g.y1, y1);
    } else groups.push({ up: r.up, lastX: r.x, y0, y1, rows: [r] });
  }
  return groups.map(g => {
    const size = median(g.rows.map(r => r.size)),
      xs = g.rows.map(r => r.x);
    const rs = g.rows.sort((a, b) => (g.up ? a.x - b.x : b.x - a.x));
    const x0 = g.up ? Math.min(...xs) - size * 0.8 : Math.min(...xs) - size * 0.3,
      x1 = g.up ? Math.max(...xs) + size * 0.3 : Math.max(...xs) + size * 0.8;
    return {
      vert: g.up ? 'vert270' : 'vert',
      size,
      frame: false,
      x0,
      x1,
      y0: g.y0 - 1,
      y1: g.y1 + 1,
      lines: rs.map(r => ({ t: r.t, base: r.x, start: r.start, len: Math.abs(r.end - r.start) })),
    };
  });
}

export async function fromPdfPage(pdfjs, pageNo, { images = true } = {}) {
  const pg = await pdfjs.getPage(pageNo);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  let fontOf = () => ({});
  var scanned = false,
    plain = false;
  try {
    const ops = await pg.getOperatorList(),
      O = pdfjsLib.OPS;
    let nImg = 0,
      nPath = 0,
      invisible = false,
      other = 0;
    // disegni che solo l'immagine della pagina rivela: immagini, linee e riquadri, sfumature, colori del testo
    const DRAW = new Set(
      [
        O.paintInlineImageXObject,
        O.paintInlineImageXObjectGroup,
        O.paintImageMaskXObject,
        O.paintImageMaskXObjectGroup,
        O.paintImageXObjectRepeat,
        O.paintImageMaskXObjectRepeat,
        O.paintSolidColorImageMask,
        O.shadingFill,
        O.setFillColorN,
        O.setStrokeColorN,
      ].filter(v => v !== undefined),
    );
    const chroma = a => (a && a.length >= 3 ? Math.max(a[0], a[1], a[2]) - Math.min(a[0], a[1], a[2]) > 40 : false);
    ops.fnArray.forEach((fn, k) => {
      if (fn === O.paintImageXObject || fn === O.paintJpegXObject) nImg++;
      else if (fn === O.constructPath) nPath++;
      else if (fn === O.setTextRenderingMode && (ops.argsArray[k]?.[0] & 3) === 3) invisible = true;
      else if (DRAW.has(fn) || ((fn === O.setFillRGBColor || fn === O.setStrokeRGBColor) && chroma(ops.argsArray[k]))) other++;
    });
    scanned = nImg >= 1 && nImg <= 3 && nPath < 30 && invisible;
    plain = !nImg && !nPath && !other && !window.__noPlain; // (__noPlain: solo per il banco, confronto col disegno della pagina)
    const cache = new Map();
    fontOf = fn => {
      if (cache.has(fn)) return cache.get(fn);
      let r = {};
      try {
        r = fontInfo(pg.commonObjs.get(fn));
      } catch {}
      cache.set(fn, r);
      return r;
    };
  } catch {}
  const items = [],
    vitems = [];
  for (const it of tc.items) {
    if (typeof it.str !== 'string' || !it.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(vp.transform, it.transform);
    const size = Math.hypot(tx[2], tx[3]) || 10;
    if (Math.abs(tx[1]) > Math.abs(tx[0]) * 0.2) {
      // testo ruotato: a 90°/270° diventa una casella di testo verticale, inclinato si tralascia
      if (Math.abs(tx[0]) < Math.abs(tx[1]) * 0.2)
        vitems.push({ str: it.str, x: tx[4], y: tx[5], len: Math.abs(it.width * (vp.scale || 1)), size, up: tx[1] < 0 });
      else plain = false; // testo inclinato: resta come immagine, serve il disegno della pagina
      continue;
    }
    const x0 = tx[4],
      base = tx[5],
      wdt = it.width * (vp.scale || 1);
    const fi = scanned ? {} : fontOf(it.fontName);
    items.push({
      str: it.str,
      x0,
      x1: x0 + Math.abs(wdt),
      base,
      size,
      ang: Math.atan2(tx[1], tx[0]),
      fi,
      fam: guessFont('', tc.styles[it.fontName]?.fontFamily || ''),
      it,
    });
  }
  // testo storto (strato OCR di una scansione non raddrizzata): riporta le righe in orizzontale
  const ang = median(items.map(t => t.ang));
  if (Math.abs(ang) > 0.0008) {
    const c = Math.cos(ang),
      sn = Math.sin(ang);
    for (const t of items) {
      const w = t.x1 - t.x0,
        x = t.x0 * c + t.base * sn,
        y = -t.x0 * sn + t.base * c;
      t.x0 = x;
      t.x1 = x + w;
      t.base = y;
    }
  }
  items.sort((a, b) => a.base - b.base || a.x0 - b.x0);
  const rows = [];
  for (const t of items) {
    const r = rows.find(
      o =>
        Math.abs(o.base - t.base) < Math.min(o.size, t.size) * 0.45 &&
        !o.items.some(q => Math.min(q.x1, t.x1) - Math.max(q.x0, t.x0) > Math.min(q.x1 - q.x0, t.x1 - t.x0) * 0.5),
    );
    if (r) {
      r.items.push(t);
      r.x0 = Math.min(r.x0, t.x0);
      r.x1 = Math.max(r.x1, t.x1);
      r.size = Math.max(r.size, t.size);
    } else rows.push({ base: t.base, size: t.size, x0: t.x0, x1: t.x1, items: [t] });
  }
  let lines = rows
    .map(r => {
      const words = [];
      let lastStr = '';
      for (const t of r.items.sort((a, b) => a.x0 - b.x0)) {
        const offs = charOffsets(t.it, t.fam);
        const re = /\S+/g;
        let m;
        const prev = words[words.length - 1];
        while ((m = re.exec(t.str))) {
          const wx0 = t.x0 + (t.x1 - t.x0) * (offs[m.index] ?? 0),
            wx1 = t.x0 + (t.x1 - t.x0) * (offs[m.index + m[0].length] ?? 1);
          const st = { b: !!t.fi.b, i: !!t.fi.i, font: t.fi.fam || null, size: Math.round(t.size * 2) / 2 };
          // continua la parola dell'elemento precedente se attaccata (cambio di stile a metà parola)
          if (m.index === 0 && prev && prev === words[words.length - 1] && wx0 - prev.x1 < t.size * 0.12 && !/\s$/.test(lastStr)) {
            if (prev.b === st.b && prev.i === st.i) {
              prev.t += m[0];
              prev.x1 = wx1;
              continue;
            }
            prev.glue = true;
          }
          words.push({ t: m[0], x0: wx0, x1: wx1, u: false, ...st });
        }
        lastStr = t.str;
      }
      return { x0: r.x0, x1: r.x1, top: r.base - r.size * 0.85, bottom: r.base + r.size * 0.25, base: r.base, size: Math.round(r.size * 2) / 2, words };
    })
    .filter(l => l.words.length);
  // collegamenti del PDF: le parole sotto un collegamento lo portano nel documento Word
  const annots = await pg.getAnnotations().catch(() => []);
  // commenti, evidenziazioni, campi: si vedono solo nel disegno della pagina
  if (annots.some(a => a.subtype !== 'Link' && a.subtype !== 'Popup')) plain = false;
  try {
    const links = annots
      .filter(a => a.subtype === 'Link' && (a.url || a.unsafeUrl) && a.rect)
      .map(a => {
        const r = vp.convertToViewportRectangle(a.rect);
        return { url: String(a.url || a.unsafeUrl), x0: Math.min(r[0], r[2]), x1: Math.max(r[0], r[2]), y0: Math.min(r[1], r[3]), y1: Math.max(r[1], r[3]) };
      })
      .filter(q => /^(https?:|mailto:)/i.test(q.url));
    if (links.length)
      for (const l of lines)
        for (const w of l.words) {
          const cx = (w.x0 + w.x1) / 2,
            cy = (l.top + l.bottom) / 2,
            k = links.find(q => cx >= q.x0 && cx <= q.x1 && cy >= q.y0 - 2 && cy <= q.y1 + 2);
          if (k) w.link = k.url;
        }
  } catch {}
  let imgs = [],
    tables = [];
  const vboxes = pdfVertBoxes(vitems);
  // pagina scansionata con testo già riconosciuto (OCR): stile e immagini si ricavano dall'immagine
  const garbage = w => !/[\p{L}]{2,}|\p{N}{2,}/u.test(w.t) || (w.t.length <= 3 && !/^[\p{L}]+[.,;:]?$|^\p{N}+[.,;:)]?$/u.test(w.t));
  if (plain) {
    // solo testo nero o grigio, senza linee, immagini o commenti: niente tabelle disegnate, niente immagini, niente
    // sottolineature o evidenziazioni da cercare. Stesso risultato del disegno della pagina, senza disegnarla.
    for (const l of lines) {
      for (const w of l.words) Object.assign(w, { u: false, st: false, color: null, hl: null });
      l.x0 = Math.min(...l.words.map(w => w.x0));
      l.x1 = Math.max(...l.words.map(w => w.x1));
    }
  } else {
    // pagine enormi (tavole di metri): la risoluzione scende quanto serve per stare nei limiti di un'immagine del browser
    const dpi = scanned ? 250 : 200,
      s = Math.min(dpi / 72, Math.sqrt(36e6 / Math.max(1, vp.width * vp.height)), 16000 / Math.max(vp.width, vp.height));
    const v = pg.getViewport({ scale: s });
    const c = h_canvas(Math.round(v.width), Math.round(v.height));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: v }).promise;
    if (Math.abs(ang) > 0.0008) {
      // stessa rotazione applicata al testo
      const c2 = h_canvas(c.width, c.height),
        x2 = c2.getContext('2d');
      x2.fillStyle = '#fff';
      x2.fillRect(0, 0, c2.width, c2.height);
      x2.setTransform(Math.cos(ang), -Math.sin(ang), Math.sin(ang), Math.cos(ang), 0, 0);
      x2.drawImage(c, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(c2, 0, 0);
      c2.width = c2.height = 0;
    }
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data,
      g = new Uint8Array(c.width * c.height);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    let img = { w: c.width, h: c.height, g },
      thr = 200;
    if (scanned) {
      img = OCRPrep.stretch(OCRPrep.flattenBackground(img));
      thr = 150;
    }
    // righe in pixel per la misura dello stile
    const P = lines.map(l => ({
      top: l.top * s,
      bottom: l.bottom * s,
      base: l.base * s,
      baseM: l.base * s,
      size: l.size,
      words: l.words.map(w => ({ ...w, x0: w.x0 * s, x1: w.x1 * s, y0: l.top * s, y1: l.bottom * s, conf: 90 })),
    }));
    if (scanned) {
      TextStyle.analyze(img, rgba, s, P);
      P.forEach((l, k) => {
        const sz = l.sizeM ? clamp(l.sizeM, 5, 72) : lines[k].size;
        lines[k].size = sz;
        l.words.forEach((w, j) => Object.assign(lines[k].words[j], { b: w.b, i: w.i, u: w.u, st: w.st, color: w.color, hl: w.hl, font: w.font, size: sz }));
      });
    } else {
      for (const l of P) {
        const fam = l.words.find(w => w.font)?.font;
        const F = TextStyle.FAM[fam] || TextStyle.FAM['Times New Roman'];
        l.xh = F.xh * l.size * s;
      }
      for (const l of P) for (const w of l.words) TextStyle.measureWord(img, rgba, w, l, l.xh);
      P.forEach((l, k) => l.words.forEach((w, j) => Object.assign(lines[k].words[j], { u: w.u, st: w.st, color: w.color, hl: w.hl })));
    }
    // tabelle (dalle linee disegnate)
    const T = detectTables(scanned ? img.g : senzaLettere(img, P, s), img.w, img.h, s, thr);
    const Lpx = lines.map((l, k) => ({ ...P[k], words: P[k].words.map((w, j) => ({ ...lines[k].words[j], x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 })) }));
    const free = fillTables(T, Lpx, s, img, rgba, { marks: scanned });
    const pt = v => v / s;
    lines = free.map(l => ({
      x0: pt(Math.min(...l.words.map(w => w.x0))),
      x1: pt(Math.max(...l.words.map(w => w.x1))),
      top: pt(l.top),
      bottom: pt(l.bottom),
      base: pt(l.base),
      size: l.size,
      words: l.words.map(w => ({ ...w, x0: pt(w.x0), x1: pt(w.x1) })),
    }));
    tables = T.map(t => ({
      ...t,
      xs: t.xs.map(pt),
      ys: t.ys.map(pt),
      x0: pt(t.x0),
      x1: pt(t.x1),
      y0: pt(t.y0),
      y1: pt(t.y1),
      lines: undefined,
      cells: t.cells.map(c => ({
        ...c,
        x0: pt(c.x0),
        x1: pt(c.x1),
        y0: pt(c.y0),
        y1: pt(c.y1),
        words: undefined,
        rows: c.rows.map(r => ({ base: pt(r.base), words: r.words.map(w => ({ ...w, x0: pt(w.x0), x1: pt(w.x1) })) })),
      })),
    }));
    if (images) {
      const boxes = [
        ...Lpx.flatMap(l => l.words.filter(w => !scanned || !garbage(w)).map(w => ({ x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 }))),
        ...T.map(t => ({ x0: t.x0 - 4, y0: t.y0 - 4, x1: t.x1 + 4, y1: t.y1 + 4, exact: true })),
        ...vboxes.map(b => ({ x0: (b.x0 - 2) * s, y0: (b.y0 - 2) * s, x1: (b.x1 + 2) * s, y1: (b.y1 + 2) * s, exact: true })),
      ];
      const regions = imageRegions(img.g, c.width, c.height, s, boxes, scanned ? 150 : 235);
      if (scanned)
        for (const l of lines)
          l.words = l.words.filter(
            w => !garbage(w) || !regions.some(r => ((w.x0 + w.x1) / 2) * s > r.x0 && ((w.x0 + w.x1) / 2) * s < r.x1 && l.base * s > r.y0 && l.top * s < r.y1),
          );
      imgs = regions.map(r => ({
        x0: r.x0 / s,
        x1: r.x1 / s,
        top: r.y0 / s,
        bottom: r.y1 / s,
        crop: [r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0],
        kind: classify(r, s, pageNo - 1, img.g, c.width),
      }));
      if (!scanned) imgs = sfondi(imgs, Lpx, rgba, c.width, c.height);
      await cropImages(imgs, c, s);
    }
    c.width = c.height = 0;
  }
  pg.cleanup();
  for (const b of vboxes) imgs.push({ x0: b.x0, x1: b.x1, top: b.y0, bottom: b.y1, box: b, kind: 'Testo verticale' });
  return { w: vp.width, h: vp.height, lines: lines.filter(l => l.words.length), images: imgs, tables };
}

/* righe di testo che l'OCR ha saltato (es. vicino a timbri e firme): fasce con molto inchiostro non coperto da parole */
/* righe spezzate in più pezzi (tipico quando firme o timbri attraversano il testo) o lette con poca sicurezza:
     restituisce le fasce da rileggere come riga unica */
export function fragmentBands(data, W, H, colonna = () => null) {
  // il testo verticale non si rilegge come riga orizzontale (e non si mescola con le righe vicine)
  const lines = (data.lines || []).filter(l => (l.words || []).some(w => (w.text || '').trim()) && l.bbox && !isVertLine(l));
  const info = lines
    .map(l => {
      const ws = l.words.filter(w => (w.text || '').trim());
      const bots = ws.map(w => w.bbox.y1).sort((a, b) => a - b);
      const conf =
        ws.reduce((t, w) => t + (w.confidence ?? 0) * w.text.length, 0) /
        Math.max(
          1,
          ws.reduce((t, w) => t + w.text.length, 0),
        );
      return { l, col: colonna(l), base: bots[Math.floor(bots.length * 0.25)], h: l.bbox.y1 - l.bbox.y0, conf, n: ws.length };
    })
    .sort((a, b) => a.base - b.base);
  const groups = [];
  for (const it of info) {
    const g = groups.find(g => g.col === it.col && Math.abs(g.base - it.base) < Math.min(g.h, it.h) * 0.4);
    if (g) {
      g.items.push(it);
      g.h = Math.max(g.h, it.h);
    } else groups.push({ base: it.base, col: it.col, h: it.h, items: [it] });
  }
  const bands = [];
  const typH = median(info.filter(it => it.n >= 3).map(it => it.h)) || median(info.map(it => it.h));
  for (const g of groups) {
    const frag = g.items.length >= 2,
      weak = g.items.some(it => it.conf < 72 && it.n >= 2);
    if (!frag && !weak) continue;
    if (typH && Math.max(...g.items.map(it => it.l.bbox.y1)) - Math.min(...g.items.map(it => it.l.bbox.y0)) > typH * 2.5) continue; // fascia alta: non è una riga
    const x0 = Math.min(...g.items.map(it => it.l.bbox.x0)),
      x1 = Math.max(...g.items.map(it => it.l.bbox.x1));
    const y0 = Math.min(...g.items.map(it => it.l.bbox.y0)),
      y1 = Math.max(...g.items.map(it => it.l.bbox.y1));
    const pad = Math.round(g.h * 0.15);
    bands.push({
      rect: {
        left: Math.max(0, x0 - pad),
        top: Math.max(0, y0 - pad),
        width: Math.min(W, x1 + pad) - Math.max(0, x0 - pad),
        height: Math.min(H, y1 + pad) - Math.max(0, y0 - pad),
      },
      frag: g.items.length >= 2,
      old: g.items.map(it => it.l),
      conf: g.items.reduce((t, it) => t + it.conf * it.n, 0) / g.items.reduce((t, it) => t + it.n, 0),
      n: g.items.reduce((t, it) => t + it.n, 0),
    });
  }
  return bands;
}

/* parole lette due volte (riletture sovrapposte): resta la lettura più sicura */
export function dedupe(data) {
  const all = [];
  (data.lines || []).forEach((l, li) =>
    (l.words || []).forEach(w => {
      if ((w.text || '').trim() && w.bbox) all.push({ w, li });
    }),
  );
  const drop = new Set();
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i],
        b = all[j];
      if (a.li === b.li) continue;
      const A = a.w.bbox,
        B = b.w.bbox;
      const iw = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0),
        ih = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      if (iw <= 0 || ih <= 0) continue;
      // doppioni solo fra letture della stessa riga: i riquadri gonfiati di una rilettura non cancellano le parole della riga accanto
      const small = Math.min((A.x1 - A.x0) * (A.y1 - A.y0), (B.x1 - B.x0) * (B.y1 - B.y0));
      if (Math.abs(A.y0 + A.y1 - (B.y0 + B.y1)) / 2 > Math.min(A.y1 - A.y0, B.y1 - B.y0) * 0.4) {
        // righe diverse: si toglie solo una lettura molto incerta quasi tutta dentro una parola sicura (sporco letto due volte)
        const ca = a.w.confidence ?? 0,
          cb = b.w.confidence ?? 0,
          lo = ca < cb ? a.w : b.w,
          hiC = Math.max(ca, cb),
          loC = Math.min(ca, cb);
        const la = (lo.bbox.x1 - lo.bbox.x0) * (lo.bbox.y1 - lo.bbox.y0);
        if (loC < 40 && hiC >= 80 && iw * ih > la * 0.8) drop.add(lo);
        continue;
      }
      if (iw * ih > small * 0.45) drop.add((a.w.confidence ?? 0) >= (b.w.confidence ?? 0) ? b.w : a.w);
    }
  if (!drop.size) return;
  for (const l of data.lines) {
    l.words = (l.words || []).filter(w => !drop.has(w));
    l.text = l.words.map(w => w.text).join(' ');
  }
  data.lines = data.lines.filter(l => l.words.some(w => (w.text || '').trim()));
  data.words = data.lines.flatMap(l => l.words);
}
