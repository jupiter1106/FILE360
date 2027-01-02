import { charOffsets, guessFont } from '../attrezzi-pdf.js';
import { clamp } from '../avvio.js';
import { classify, detectTables, fillTables, h_canvas, imageRegions, isVertLine, median, tableAt } from '../docx-out.js';
import { corsieDi } from './colonne.js';
import { cropImages } from './da-ocr.js';
import { disegnaPagina } from './disegno.js';
import { coloraBordi, doveParole, giaDisegnato, tabelleColorate, trovaFondi } from './fondi.js';
import { lineeLibere, trovaLinee } from './linee.js';
import { capolettera, colonnina } from './margine.js';
import { eModulo, fondoSenzaScritte, scritteModulo } from './modulo.js';
import { pallini } from './pallini.js';
import { cambiFondo, filetti, tabelleLibere, tabelleRigate, tintaPiena, vestiCelle } from './tabelle-libere.js';
import { annotaColori, coloreScritto, coloreVero, senzaTinte, staccaZona, suScuro, trovaGrafici, trovaRiquadri, zoneFoto } from './zone.js';
import { pdfDocument, pdfjsLib } from '../librerie.js';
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
/* scritte su fasce scure o su una foto: coprirle parola per parola lascia pezzi di lettere che sembrano caselle, serve la pagina ridisegnata
   senza scritte */
const suFondo = (img, righe) =>
  righe.reduce((n, l) => {
    // il tono attorno alla parola: la riga di pixel appena sopra le lettere e quella appena sotto
    const alto = (l.bottom - l.top) * 0.9,
      Y = [l.base - alto, l.base + alto * 0.28].map(Math.round).filter(y => y >= 0 && y < img.h);
    return (
      n +
      l.words.filter(p => {
        const v = [];
        for (const y of Y) for (let x = Math.max(0, Math.round(p.x0)); x < Math.min(img.w, p.x1); x += 2) v.push(img.g[y * img.w + x]);
        return v.length && median(v) < 190;
      }).length
    );
  }, 0);
function grigio(c) {
  const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
    g = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
  return g;
}
/* riquadri colorati con del testo dentro: il testo è già nel documento Word, l'immagine dello sfondo non deve ripeterlo.
   Sotto una tabella scritta (righe di numeri) lo sfondo si toglie del tutto. I grafici non passano di qui. */
function sfondi(imgs, righe, rgba, W, H) {
  const NUM = /^[-+−(]?\d[\d.,]*%?\)?$/;
  return imgs.filter(im => {
    if (!im.crop) return true;
    const [x, y, w, h] = im.crop,
      dentro = righe.flatMap(l => l.words.filter(q => q.x1 > x && q.x0 < x + w && l.bottom + 2 > y && l.top < y + h).map(q => ({ q, l })));
    if (!dentro.length) return true;
    if (dentro.length >= 5 && dentro.filter(d => NUM.test(d.q.t)).length >= dentro.length * 0.4) return false;
    im.erase = dentro.map(({ q, l }) => {
      const x0 = Math.max(0, Math.floor(q.x0) - 2),
        x1 = Math.min(W - 1, Math.ceil(q.x1) + 2),
        y0 = Math.max(0, Math.floor(l.top) - 1),
        y1 = Math.min(H - 1, Math.ceil(l.bottom + (l.bottom - l.top) * 0.1) + 1);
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
/* una foto dai bordi chiari viene trovata solo in parte: il ritaglio prende tutto il rettangolo della foto, se anche lì è colorata */
function intera(imgs, z, rgba, W, H, s) {
  const area = q => Math.max(0, q.x1 - q.x0) * Math.max(0, q.bottom - q.top),
    Z = { x0: Math.max(0, z.x0), x1: Math.min(W / s, z.x1), top: Math.max(0, z.y0), bottom: Math.min(H / s, z.y1) },
    im = imgs.find(q => q.crop && q.x0 > Z.x0 - 4 && q.x1 < Z.x1 + 4 && q.top > Z.top - 4 && q.bottom < Z.bottom + 4 && area(q) > area(Z) * 0.6);
  if (!im || area(im) > area(Z) * 0.97) return;
  let n = 0,
    vuoti = 0;
  for (let y = Z.top + 2; y < Z.bottom - 2; y += 3)
    for (let x = Z.x0 + 2; x < Z.x1 - 2; x += 3) {
      if (x > im.x0 && x < im.x1 && y > im.top && y < im.bottom) continue;
      const i = (Math.floor(y * s) * W + Math.floor(x * s)) * 4;
      n++;
      vuoti += Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) > 248;
    }
  if (vuoti > n * 0.1) return;
  const [x, y] = [Z.x0 * s, Z.top * s].map(Math.round);
  Object.assign(im, Z, { crop: [x, y, Math.min(W, Math.round(Z.x1 * s)) - x, Math.min(H, Math.round(Z.bottom * s)) - y] });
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

/* carattere incorporato senza un nome che dica qualcosa («CIDFont+F1», «F3»): famiglia e stile stanno nel file del carattere,
   nella sua tabella dei nomi e nell'intestazione */
export function nomeNelFile(dati) {
  try {
    const v = new DataView(dati.buffer, dati.byteOffset, dati.byteLength),
      T = {};
    for (let i = 0, n = v.getUint16(4); i < n; i++) {
      const o = 12 + 16 * i;
      T[String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))] = v.getUint32(o + 8);
    }
    const stile = T.head ? v.getUint16(T.head + 44) : 0;
    let nome = '';
    if (T.name) {
      const inizio = T.name + v.getUint16(T.name + 4);
      for (let i = 0, n = v.getUint16(T.name + 2); i < n && !nome; i++) {
        const o = T.name + 6 + 12 * i;
        if (v.getUint16(o + 6) !== 1) continue; // 1 = famiglia
        const largo = v.getUint16(o) !== 1, // due byte per lettera, tranne nei nomi per Macintosh
          lungo = v.getUint16(o + 8),
          da = inizio + v.getUint16(o + 10);
        for (let k = largo ? 1 : 0; k < lungo; k += largo ? 2 : 1) nome += String.fromCharCode(v.getUint8(da + k));
      }
    }
    return { nome: nome.trim(), b: !!(stile & 1), i: !!(stile & 2) };
  } catch {
    return null;
  }
}
/* pdf.js butta il file del carattere appena l'ha caricato: per i caratteri senza nome la pagina si riapre una volta tenendolo */
const letti = new WeakMap(); // documento → nome nel PDF → { nome, b, i }
async function caratteriVeri(pdfjs, pageNo, nomi) {
  let M = letti.get(pdfjs);
  if (!M) letti.set(pdfjs, (M = new Map()));
  if (nomi.every(n => M.has(n))) return M;
  let doc = null;
  try {
    doc = await pdfDocument({ data: await pdfjs.getData(), fontExtraProperties: true }).promise;
    const pg = await doc.getPage(pageNo);
    await pg.getOperatorList();
    for (const id of new Set((await pg.getTextContent()).items.map(it => it.fontName))) {
      if (!pg.commonObjs.has(id)) continue;
      const f = pg.commonObjs.get(id);
      if (f?.data) M.set(f.name, nomeNelFile(f.data));
    }
  } catch (e) {
    console.warn('caratteri del PDF', e);
  }
  for (const n of nomi) if (!M.has(n)) M.set(n, null);
  doc?.destroy?.();
  return M;
}
const SENZA_NOME = /^(CIDFont\+)?[A-Z]{1,2}\d+(_\d+)?$|^CIDFont/;

export function fontInfo(f, veri) {
  let raw = (f?.name || f?.loadedName || '').replace(/^[A-Z]{6}\+/, '');
  const dentro = veri?.get(f?.name) || null;
  if (dentro?.nome && !SENZA_NOME.test(dentro.nome) && !/^g_d/.test(dentro.nome))
    raw = `${dentro.nome}${dentro.b || dentro.i ? '-' : ''}${dentro.b ? 'Bold' : ''}${dentro.i ? 'Italic' : ''}`;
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
  const b = /bold|black|heavy|semibold|demi/i.test(style) || /bold|black|heavy/i.test(raw) || f?.bold === true || f?.black === true || !!dentro?.b;
  const i = /italic|oblique|kursiv|inclined/i.test(raw) || f?.italic === true || !!dentro?.i;
  return { fam, b, i, segni: /wingdings ?2/i.test(raw) ? SEGNI_2 : /wingdings/i.test(raw) ? SEGNI_1 : null };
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
      stile: (({ b, i, fam }) => ({ b, i, font: fam || null }))(rs[0].items[0].fi || {}),
      frame: false,
      x0,
      x1,
      y0: g.y0 - 1,
      y1: g.y1 + 1,
      lines: rs.map(r => ({ t: r.t, base: r.x, start: r.start, len: Math.abs(r.end - r.start) })),
    };
  });
}

const disegnata = (t, righe, { g, w }) => {
  if (righe.some(l => l.words.some(q => tableAt([t], (q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2)))) return false;
  let neri = 0,
    n = 0;
  for (const c of t.cells)
    for (let y = Math.ceil(c.y0) + 5; y < c.y1 - 5; y += 2)
      for (let x = Math.ceil(c.x0) + 5; x < c.x1 - 5; x += 2) {
        n++;
        if (g[y * w + x] < 128) neri++;
      }
  return n > 0 && neri > n * 0.06;
};

/* i segni di elenco dei caratteri Symbol e Wingdings arrivano con un codice privato: senza il carattere non si leggono e non aprono un elenco */
const SEGNI = {
  '\uF0B7': '•',
  '\uF0A7': '▪',
  '\uF06E': '■',
  '\uF0A8': '□',
  '\uF06F': '□',
  '\uF0FC': '✓',
  '\uF0D8': '➢',
  '\uF076': '❖',
  '\uF0A1': '○',
  '\uF06C': '●',
  '\uF0E0': '→',
  '\uF02D': '-',
};
/* gli stessi segni quando il file li dà con la lettera della tastiera che li disegna («n» in Wingdings è ■) */
const daLettere = (a, b) => Object.fromEntries([...a].map((c, i) => [c, [...b][i]]));
const SEGNI_1 = daLettere('§nloq¨üØvàxþýŸwu¡', '▪■●□□□✓➢❖→☒☑☒•◆◆○');
const SEGNI_2 = daLettere('ò¡¢£RSPO\uF0F2\uF0A1\uF0A2\uF0A3\uF052\uF053\uF050\uF04F', '▪■■□☑☒✓✗▪■■□☑☒✓✗');
const PUNTO = /[▪■●➢❖→•◆○]/;
// che cosa può stare rialzato accanto a una parola: 12 · 3-5 · 8,9 · [4] · (1) · * · a · th · −1
const APICE = /^[([]?(?:\d{1,3}(?:\s?[-–,;]\s?\d{1,3})*|[*†‡§]{1,3}|[+−-]?\d?|[a-zªº]{1,2})[)\],;]?$/;
// testo: il contenuto già chiesto al PDF → una lettura veloce, senza aspettare immagini e disegni (niente grassetti, figure e tabelle)
export async function fromPdfPage(pdfjs, pageNo, { images = true, testo = null } = {}) {
  const pg = await pdfjs.getPage(pageNo);
  const vp = pg.getViewport({ scale: 1 });
  const tc = testo || (await pg.getTextContent());
  let fontOf = () => ({});
  var scanned = false,
    plain = false,
    foto = [],
    disegni = null;
  try {
    if (testo) throw null;
    const ops = (disegni = await pg.getOperatorList()),
      O = pdfjsLib.OPS;
    foto = zoneFoto(ops, vp);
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
    const cache = new Map(),
      nomi = [...new Set(tc.items.map(it => it.fontName))]
        .map(n => (pg.commonObjs.has(n) ? pg.commonObjs.get(n)?.name : null))
        .filter(n => n && SENZA_NOME.test(n.replace(/^[A-Z]{6}\+/, ''))),
      veri = nomi.length && !scanned ? await caratteriVeri(pdfjs, pageNo, nomi) : null;
    fontOf = fn => {
      if (cache.has(fn)) return cache.get(fn);
      let r = {};
      try {
        r = fontInfo(pg.commonObjs.get(fn), veri);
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
        vitems.push({
          str: it.str,
          x: tx[4],
          y: tx[5],
          len: Math.abs(it.width * (vp.scale || 1)),
          size,
          up: tx[1] < 0,
          fi: scanned ? {} : fontOf(it.fontName),
        });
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
  // un apice sta nella riga del testo che tocca, non in quella dell'altra colonna che ha per caso la sua altezza
  const lontano = (o, t) => t.size < o.size * 0.8 && !o.items.some(q => Math.max(q.x0 - t.x1, t.x0 - q.x1) < o.size * 2);
  for (const t of items) {
    const adatte = rows.filter(
      o =>
        Math.abs(o.base - t.base) < Math.min(o.size, t.size) * 0.45 &&
        !lontano(o, t) &&
        !o.items.some(q => Math.min(q.x1, t.x1) - Math.max(q.x0, t.x0) > Math.min(q.x1 - q.x0, t.x1 - t.x0) * 0.5),
    );
    // (con due colonne le righe possibili sono due: vale quella che tocca)
    const via = o => Math.min(...o.items.map(q => Math.max(q.x0 - t.x1, t.x0 - q.x1, 0)));
    const r = adatte.length > 1 ? adatte.reduce((a, b) => (via(b) < via(a) ? b : a)) : adatte[0];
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
      // numerini piccoli e rialzati dentro la riga (richiami di note e di bibliografia, esponenti): la riga sta dove sta il testo grande
      const corpo = r.items.reduce((a, b) => (b.size > a.size ? b : a)),
        rialzato = t => t.size < corpo.size * 0.8 && t.base < corpo.base - corpo.size * 0.12 && APICE.test(t.str.trim());
      if (r.items.some(rialzato)) r.base = corpo.base;
      for (const t of r.items.sort((a, b) => a.x0 - b.x0)) {
        const offs = charOffsets(t.it, t.fam);
        const re = /\S+/g;
        let m;
        const prev = words[words.length - 1];
        while ((m = re.exec(t.str))) {
          const wx0 = t.x0 + (t.x1 - t.x0) * (offs[m.index] ?? 0),
            wx1 = t.x0 + (t.x1 - t.x0) * (offs[m.index + m[0].length] ?? 1);
          const ap = rialzato(t),
            st = { b: !!t.fi.b, i: !!t.fi.i, font: t.fi.fam || null, size: Math.round((ap ? corpo : t).size * 2) / 2, ...(ap && { apice: true }) };
          // continua la parola dell'elemento precedente se attaccata (cambio di stile a metà parola)
          const attaccata = m.index === 0 && prev && prev === words[words.length - 1] && wx0 - prev.x1 < t.size * 0.12 && !/\s$/.test(lastStr);
          // (un capolettera sta accanto a righe che cominciano con altre parole)
          if (attaccata && !(prev.t.length === 1 && prev.size > t.size * 1.9)) {
            if (prev.b === st.b && prev.i === st.i && !prev.apice === !ap) {
              prev.t += m[0];
              prev.x1 = wx1;
              continue;
            }
            prev.glue = true;
          }
          const segno = t.fi.segni?.[m[0]] || SEGNI[m[0]];
          if (segno) st.font = null;
          words.push({
            t: segno || m[0],
            x0: wx0,
            x1: wx1,
            base: ap ? corpo.base : t.base,
            u: false,
            ...st,
            ...(!words.length && PUNTO.test(segno || '') && r.items.length > 1 && { bullet: true }),
          });
        }
        lastStr = t.str;
      }
      return { x0: r.x0, x1: r.x1, top: r.base - r.size * 0.85, bottom: r.base + r.size * 0.25, base: r.base, size: Math.round(r.size * 2) / 2, words };
    })
    .filter(l => l.words.length);
  if (disegni && !scanned && !plain) pallini(lines, disegni, vp);
  // collegamenti del PDF: le parole sotto un collegamento lo portano nel documento Word
  const annots = testo ? [] : await pg.getAnnotations().catch(() => []);
  // commenti, evidenziazioni, campi: si vedono solo nel disegno della pagina
  if (annots.some(a => a.subtype !== 'Link' && a.subtype !== 'Popup')) plain = false;
  if (testo) plain = true;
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
    tables = [],
    modulo = false,
    linee = [],
    fondi = [],
    margine = [];
  const aMargine = () => {
    margine = colonnina(lines);
    capolettera(lines);
  };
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
    const { visti: colori, prepara } = scanned ? { visti: null, prepara: () => {} } : annotaColori();
    await disegnaPagina(pg, ctx, v, prepara);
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
    if (!scanned) for (const b of vboxes) b.stile = { ...b.stile, color: coloreScritta(rgba, c.width, c.height, b, s) };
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
      for (const l of P)
        for (const w of l.words) {
          TextStyle.measureWord(img, rgba, w, l, l.xh);
          const scritto = coloreScritto(w, { base: (w.base ?? l.base / s) * s }, colori);
          suScuro(w, l, rgba, c.width, c.height, scritto);
          coloreVero(w, scritto);
        }
      P.forEach((l, k) =>
        l.words.forEach((w, j) => Object.assign(lines[k].words[j], { u: w.u, st: w.st, color: w.color, esatto: w.esatto, hl: w.hl, fondo: w.fondo })),
      );
    }
    const Lpx = lines.map((l, k) => ({ ...P[k], words: P[k].words.map((w, j) => ({ ...lines[k].words[j], x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 })) }));
    // tabelle (dalle linee disegnate)
    let senza = scanned ? null : senzaLettere(img, P, s);
    const scure = senza ? suFondo(img, P) : 0;
    let pulita = null; // la pagina senza scritte: le foto si ritagliano da lì, senza rettangoli al posto delle parole
    if (scure >= 3) {
      const f = await fondoSenzaScritte(pg, v, c, P);
      if (f) {
        senza = grigio(f);
        pulita = f;
      }
    }
    const piena = q => Lpx.some(l => l.base > q.y0 && l.base < q.y1 + 2 && l.words.some(w => (w.x0 + w.x1) / 2 > q.x0 && (w.x0 + w.x1) / 2 < q.x1));
    // le linee di una foto (una facciata, un muletto) non sono una griglia: dentro un'immagine vale solo se le celle hanno parole
    const inFoto = t =>
      foto.some(z => {
        const a = Math.min(z.x1 * s, t.x1) - Math.max(z.x0 * s, t.x0),
          b = Math.min(z.y1 * s, t.y1) - Math.max(z.y0 * s, t.y0);
        return a > 0 && b > 0 && a * b > (t.x1 - t.x0) * (t.y1 - t.y0) * 0.7;
      }) && t.cells.filter(piena).length < t.cells.length * 0.5;
    const T = detectTables(senza || img.g, img.w, img.h, s, thr).filter(t => scanned || !inFoto(t));
    // tabelle nascoste dai fondi colorati: valgono se hanno più celle di quelle già trovate nello stesso posto
    const nude = senza && senzaTinte(senza, img.w, img.h, s);
    if (nude)
      for (const t of detectTables(nude, img.w, img.h, s, thr)) {
        const sotto = T.filter(q => q.x0 < t.x1 && q.x1 > t.x0 && q.y0 < t.y1 && q.y1 > t.y0);
        // una foto con righe e colonne (una facciata, una scaffalatura) non è una tabella: le sue «celle» sono vuote
        const piene = t.cells.filter(piena);
        if (piene.length < t.cells.length * 0.5) continue;
        if (t.cells.length < 4 || sotto.reduce((n, q) => n + q.cells.length, 0) * 1.2 >= t.cells.length) continue;
        for (const q of sotto) T.splice(T.indexOf(q), 1);
        T.push(t);
      }
    // tabelle senza una linea, con le celle fatte di colori accostati (solo in Word: Excel ha le sue regole, excel-voci.js)
    const parole = senza && doveParole(P, img.w, img.h),
      colorati = senza && images ? trovaFondi(img.g, parole, rgba, img.w, img.h, s) : [];
    const tutte = senza && images ? trovaLinee(img.g, rgba, img.w, img.h, s) : [];
    T.push(...tabelleColorate(colorati, tutte, T, piena, s));
    // grafici: una sola immagine con le scritte dentro. Le loro parole escono dal testo, le griglie trovate fra le linee degli assi pure
    const zv = vboxes.map(b => ({ x0: b.x0 * s, x1: b.x1 * s, y0: b.y0 * s, y1: b.y1 * s, b })),
      grafici = senza && images ? trovaGrafici(img, senza, rgba, s, Lpx, T, zv) : [],
      sta = (z, q) => (q.x0 + q.x1) / 2 > z.x0 && (q.x0 + q.x1) / 2 < z.x1 && (q.y0 + q.y1) / 2 > z.y0 && (q.y0 + q.y1) / 2 < z.y1;
    for (const z of grafici) {
      staccaZona(Lpx, z);
      for (const t of T.filter(t => sta(z, t))) T.splice(T.indexOf(t), 1);
      for (const v of zv) if (sta(z, v) && vboxes.includes(v.b)) vboxes.splice(vboxes.indexOf(v.b), 1);
    }
    const riquadri =
      senza && images ? trovaRiquadri(img, senza, rgba, s, Lpx).filter(z => !T.some(t => t.x0 < z.x1 && t.x1 > z.x0 && t.y0 < z.y1 && t.y1 > z.y0)) : [];
    for (const z of riquadri) z.righe = staccaZona(Lpx, z);
    // una «griglia» senza parole e piena di segni (codici a barre, disegni) non è una tabella: resta un'immagine
    // (un riquadro vuoto, come la cornice di una testata, sono linee)
    if (!scanned) for (const t of T.filter(t => disegnata(t, Lpx, img) || (images && t.cells.length < 3 && !t.cells.some(piena)))) T.splice(T.indexOf(t), 1);
    const vive = Lpx.filter(l => l.words.length);
    const free = fillTables(T, vive, s, img, rgba, { marks: scanned });
    const pt = v => v / s,
      // il colore più presente (undefined: nessuno; null: bianco)
      colorePieno = q => {
        const col = tintaPiena(rgba, c.width, c.height, q.x0 + 2 * s, q.y0 + 2 * s, q.x1 - 2 * s, q.y1 - 2 * s),
          esa = col?.map(v => v.toString(16).padStart(2, '0')).join('');
        return col ? (Math.min(...col) < 246 ? esa.toUpperCase() : null) : undefined;
      };
    // pagina nata al computer: il fondo della cella è il suo colore più presente, anche quando è scuro
    if (!scanned)
      for (const q of T.flatMap(t => t.cells)) {
        const col = colorePieno(q);
        if (col !== undefined) q.fill = col;
      }
    // opuscolo: buona parte del testo sta su una foto o su un fondo pieno, e nel flusso di Word uscirebbe dal suo sfondo
    const opuscolo =
      scure >= 15 && scure > P.reduce((n, l) => n + l.words.length, 0) * 0.35 && !T.some(t => t.cells.filter(piena).length > t.cells.length * 0.5);
    // opuscolo o modulo fitto di caselle: la pagina com'è, con le scritte sopra
    if (!scanned && images && (opuscolo || eModulo(T))) {
      const fondo = await fondoSenzaScritte(pg, v, c, P);
      if (fondo) {
        const figura = {
          x0: 0,
          x1: vp.width,
          top: 0,
          bottom: vp.height,
          crop: [0, 0, c.width, c.height],
          fisso: true,
          fondo: true,
          kind: opuscolo ? 'Sfondo della pagina' : 'Caselle del modulo',
        };
        await cropImages([figura], fondo, s);
        imgs = [figura, ...scritteModulo(lines, { prosa: opuscolo })];
        for (const w of lines.flatMap(l => l.words)) w.hl = null;
        lines = [];
        fondo.width = fondo.height = 0;
        modulo = true;
      }
    }
    const inPunti = l => ({
      x0: pt(Math.min(...l.words.map(w => w.x0))),
      x1: pt(Math.max(...l.words.map(w => w.x1))),
      top: pt(l.top),
      bottom: pt(l.bottom),
      base: pt(l.base),
      size: l.size,
      words: l.words.map(w => ({ ...w, x0: pt(w.x0), x1: pt(w.x1) })),
    });
    if (!modulo) lines = free.map(inPunti);
    if (!modulo && !scanned && images) aMargine();
    tables = (modulo ? [] : T).map(t => ({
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
    // il colore della cella lo porta la cella: niente evidenziatore sulle sue parole
    for (const t of tables)
      for (const c of t.cells)
        if (c.fill)
          for (const w of c.rows.flatMap(r => r.words))
            if (w.hl && [0, 2, 4].every(k => Math.abs(parseInt(w.hl.slice(k, k + 2), 16) - parseInt(c.fill.slice(k, k + 2), 16)) < 24)) w.hl = null;
    if (images && !modulo) {
      // tabelle senza griglia: riconosciute qui, dove si vedono filetti e fondi, che così diventano bordi e colori delle celle
      if (senza) {
        const F = filetti(senza, c.width, c.height, s),
          pg = { lines, tables },
          nuove = [...tabelleRigate(pg, F, cambiFondo(rgba, c.width, c.height, s)), ...tabelleLibere(pg, corsieDi({ ...pg, images: [], w: vp.width }))];
        vestiCelle(nuove, F, senza, rgba, c.width, c.height, s);
        ({ lines, tables } = pg);
        for (const t of nuove) T.push({ x0: t.x0 * s, x1: t.x1 * s, y0: t.y0 * s, y1: t.y1 * s });
      }
      const boxes = [
        ...[...Lpx, ...riquadri.flatMap(z => z.righe)].flatMap(l =>
          l.words.filter(w => !scanned || !garbage(w)).map(w => ({ x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 })),
        ),
        ...T.map(t => ({ x0: t.x0 - 4, y0: t.y0 - 4, x1: t.x1 + 4, y1: t.y1 + 4, exact: true })),
        ...vboxes.map(b => ({ x0: (b.x0 - 2) * s, y0: (b.y0 - 2) * s, x1: (b.x1 + 2) * s, y1: (b.y1 + 2) * s, exact: true })),
        ...grafici.map(z => ({ ...z, exact: true })),
      ];
      // una scritta chiara nel suo quadratino (il numero del capitolo sul bordo): resta immagine, con la casella sopra
      const chiare = lines
        .filter(l => l.words.length && l.words.every(w => w.fondo))
        .map(l => ({ x: ((l.words[0].x0 + l.words.at(-1).x1) / 2) * s, y: ((l.top + l.bottom) / 2) * s }));
      const regions = imageRegions(img.g, c.width, c.height, s, boxes, scanned ? 150 : 235).filter(
        r => !giaDisegnato(r, colorati, tutte, { g: img.g, parole, chiare, W: c.width, s }),
      );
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
      if (!scanned) {
        for (const z of foto) intera(imgs, z, rgba, c.width, c.height, s);
        imgs = sfondi(imgs, [...Lpx, ...riquadri.flatMap(z => z.righe)], rgba, c.width, c.height);
        for (const z of grafici)
          imgs.push({ x0: pt(z.x0), x1: pt(z.x1), top: pt(z.y0), bottom: pt(z.y1), crop: [z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0], kind: 'Grafico' });
        for (const z of riquadri) {
          const rif = pt(z.y0);
          for (const im of imgs) if (im.crop && im.top < pt(z.y1) && im.bottom > rif) im.rif = Math.min(im.rif ?? rif, rif);
          // il fondo: se non c'è già dietro un'immagine che lo porta (un riquadro sfumato, con gli angoli tondi), lo porta la casella
          const dietro = imgs.some(im => im.crop && im.x0 < pt(z.x0) + 9 && im.x1 > pt(z.x1) - 9 && im.top < rif + 9 && im.bottom > pt(z.y1) - 9),
            fondo = dietro ? null : colorePieno(z);
          imgs.push({
            ...{ x0: pt(z.x0), x1: pt(z.x1), top: rif, bottom: pt(z.y1), rif },
            ...{ side: z.righe.map(inPunti), riquadro: true, tinta: fondo, kind: 'Riquadro' },
          });
        }
        // figure grandi: se accanto non c'è testo restano nel flusso
        for (const im of imgs)
          if (im.crop && im.rif == null && (im.kind === 'Grafico' || (im.x1 - im.x0 > 150 && im.bottom - im.top > 60)))
            im.libera = !imgs.some(q => q !== im && q.x0 < im.x1 && q.x1 > im.x0 && Math.min(q.bottom, im.bottom) - Math.max(q.top, im.top) > 2);
        // parole chiare: il fondo c'è se dietro resta un'immagine, altrimenti lo porta la parola (o la cella della tabella)
        const coperta = (x, y) => imgs.some(im => im.crop && x > im.x0 && x < im.x1 && y > im.top && y < im.bottom);
        for (const l of lines) for (const w of l.words) if (w.hl && coperta((w.x0 + w.x1) / 2, l.base - 2)) w.hl = null;
        for (const l of [...lines, ...tables.flatMap(t => t.cells.flatMap(q => (q.fill ? [] : q.rows)))])
          for (const w of l.words) if (w.fondo && !coperta((w.x0 + w.x1) / 2, l.base - 2)) w.hl = w.fondo;
        // una riga chiara tutta sopra un'immagine (l'etichetta con la data) si legge solo lì: casella ancorata al suo posto
        const chiara = (w, l) => !w.hl && (w.fondo || (w.color === 'FFFFFF' && coperta((w.x0 + w.x1) / 2, l.base - 2)));
        for (const l of [...lines]) {
          // nella riga ci può essere anche il testo della colonna accanto: si prende il gruppo di parole chiare, staccato dal resto
          const ws = [...l.words].sort((p, q) => p.x0 - q.x0),
            a = ws.findIndex(w => chiara(w, l)),
            z = ws.findLastIndex(w => chiara(w, l)),
            lontane = (p, q) => !p || !q || q.x0 - p.x1 > l.size;
          if (a < 0 || !ws.slice(a, z + 1).every(w => chiara(w, l)) || !lontane(ws[a - 1], ws[a]) || !lontane(ws[z], ws[z + 1])) continue;
          const words = ws.slice(a, z + 1),
            r = { ...l, words, x0: words[0].x0, x1: words.at(-1).x1 };
          l.words = l.words.filter(w => !words.includes(w));
          const basi = l.words.map(w => w.base).filter(v => v != null),
            giu = basi.length ? median(basi) - l.base : 0;
          if (l.words.length)
            Object.assign(l, {
              ...{ x0: Math.min(...l.words.map(w => w.x0)), x1: Math.max(...l.words.map(w => w.x1)) },
              ...{ size: median(l.words.map(w => w.size)) || l.size, base: l.base + giu, top: l.top + giu, bottom: l.bottom + giu },
            });
          else lines.splice(lines.indexOf(l), 1);
          const sotto = imgs.find(im => im.crop && r.x0 > im.x0 - 2 && r.x1 < im.x1 + 2 && r.base > im.top && r.base < im.bottom);
          imgs.push({ x0: r.x0, x1: r.x1, top: r.top, bottom: r.bottom, side: [r], kind: 'Testo su immagine', rif: sotto && (sotto.rif ?? sotto.top) });
        }
      }
      if (senza) {
        const occupate = [...tables, ...imgs.filter(im => im.crop || im.riquadro).map(im => ({ x0: im.x0, x1: im.x1, y0: im.top, y1: im.bottom }))];
        fondi = colorati
          .map(f => ({ x0: pt(f.x0), x1: pt(f.x1), y0: pt(f.y0), y1: pt(f.y1), tinta: f.tinta }))
          .filter(f => !occupate.some(z => Math.min(f.x1, z.x1) - Math.max(f.x0, z.x0) > 3 && Math.min(f.y1, z.y1) - Math.max(f.y0, z.y0) > 3));
        linee = lineeLibere(tutte, lines, [...occupate, ...fondi]);
        coloraBordi(tables, tutte);
      }
      await cropImages(imgs, c, s, { esatte: !scanned, pulita });
    }
    if (pulita) pulita.width = pulita.height = 0;
    c.width = c.height = 0;
  }
  pg.cleanup();
  if (plain && images) aMargine();
  if (margine.length) imgs.push(...scritteModulo(margine, { prosa: true }));
  for (const b of vboxes) imgs.push({ x0: b.x0, x1: b.x1, top: b.y0, bottom: b.y1, box: b, kind: 'Testo verticale' });
  return { w: vp.width, h: vp.height, lines: lines.filter(l => l.words.length), images: imgs, tables, linee, fondi, esatto: !scanned };
}

/* il colore delle lettere di un riquadro di testo verticale: quello più lontano dal fondo (null: nero) */
function coloreScritta(rgba, W, H, b, s) {
  const conti = new Map();
  for (let y = Math.max(0, Math.round(b.y0 * s)); y < Math.min(H, b.y1 * s); y++)
    for (let x = Math.max(0, Math.round(b.x0 * s)); x < Math.min(W, b.x1 * s); x++) {
      const i = (y * W + x) * 4,
        k = ((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3),
        c = conti.get(k) || [0, rgba[i], rgba[i + 1], rgba[i + 2]];
      c[0]++;
      conti.set(k, c);
    }
  const v = [...conti.values()].sort((p, q) => q[0] - p[0]),
    fondo = v[0],
    lontano = c => Math.hypot(c[1] - fondo[1], c[2] - fondo[2], c[3] - fondo[3]),
    lettere = v.filter(c => c[0] > v[0][0] * 0.01 && lontano(c) > 24).sort((p, q) => lontano(q) * Math.sqrt(q[0]) - lontano(p) * Math.sqrt(p[0]))[0];
  return lettere && Math.max(...lettere.slice(1)) > 70
    ? lettere
        .slice(1)
        .map(n => n.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    : null;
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
