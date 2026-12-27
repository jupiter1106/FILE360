import { FONT_CSS } from '../app/attrezzi-pdf.js';
import { aggiungiStile } from '../app/fondamenta.js';
import { pdfjsLib } from '../app/librerie.js';
import { library, wkey } from './scan-edit/lettere.js';
import { encode, erase, patch } from './scan-edit/pulizia.js';
import { rewrite } from './scan-edit/riscrivi.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-scan-edit.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-scan-edit');
/* ScanEdit: modifica del testo sulle scansioni */
/* ---------- testo di una scansione da modificare: com'è scritto e come toglierlo senza lasciare tracce ----------
   - colore dell'inchiostro e carattere (Helvetica, Times, Courier; grassetto, corsivo; dimensione) misurati sulla scansione:
     ogni riga si confronta con le alternative disegnate e vince quella che combacia meglio con le lettere vere;
   - la cancellazione toglie solo i pixel delle lettere (pezzo per pezzo) e ricostruisce la carta dai pixel vicini:
     cornici, righe, timbri e le righe di testo accanto restano come sono. Il risultato è un ritaglio della pagina.
   Coordinate: punti della pagina a scala 1 dall'alto; img = { w, h, g (grigi), rgba } disegnata a scala S. */
const lumAt = (img, i) => img.g[i];
function paper(img) {
  const hist = new Uint32Array(256),
    st = Math.max(1, (img.g.length / 200000) | 0);
  let n = 0;
  for (let i = 0; i < img.g.length; i += st) {
    hist[img.g[i]]++;
    n++;
  }
  let acc = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= n * 0.3) return v;
  }
  return 245;
}
const hex = (r, g, b) =>
  '#' +
  [r, g, b]
    .map(v =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
// colore dell'inchiostro: i pixel più scuri dell'area (non il bordo dell'area, che può cadere sulle lettere)
function ink(img, S, x0, y0, x1, y1, pap) {
  const X0 = Math.max(0, Math.floor(x0 * S)),
    X1 = Math.min(img.w, Math.ceil(x1 * S)),
    Y0 = Math.max(0, Math.floor(y0 * S)),
    Y1 = Math.min(img.h, Math.ceil(y1 * S));
  const px = [];
  for (let y = Y0; y < Y1; y++)
    for (let x = X0; x < X1; x++) {
      const i = y * img.w + x;
      if (img.g[i] < pap - 70) px.push(i);
    }
  if (px.length < 4) return '#1A1A1A';
  px.sort((a, b) => img.g[a] - img.g[b]);
  const top = px.slice(0, Math.max(3, Math.round(px.length * 0.35)));
  const a = img.rgba,
    m = [0, 1, 2].map(c => top.reduce((t, i) => t + a[i * 4 + c], 0) / top.length);
  return hex(...m);
}
export const FAMS = ['helv', 'times', 'cour'];
let cv = null,
  cx = null;
// le parole della riga disegnate con un carattere, ognuna larga quanto quella vera: maschera e quanto si è dovuto stirare
function drawLine(W, H, ox, oy, S, words, base, px, fam, b, it) {
  if (!cv) {
    cv = document.createElement('canvas');
    cx = cv.getContext('2d', { willReadFrequently: true });
  }
  if (cv.width < W || cv.height < H) {
    cv.width = Math.max(cv.width, W);
    cv.height = Math.max(cv.height, H);
  }
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.clearRect(0, 0, W, H);
  cx.fillStyle = '#000';
  cx.font = `${it ? 'italic ' : ''}${b ? 'bold ' : ''}${px}px ${FONT_CSS[fam]}`;
  let stretch = 0;
  for (const w of words) {
    const m = cx.measureText(w.t),
      L = m.actualBoundingBoxLeft || 0,
      R = m.actualBoundingBoxRight || m.width,
      iw = L + R;
    const tw = (w.x1 - w.x0) * S;
    if (iw <= 0 || tw <= 0) continue;
    const sx = tw / iw;
    stretch += Math.abs(Math.log(sx));
    cx.setTransform(sx, 0, 0, 1, w.x0 * S - ox + L * sx, base * S - oy);
    cx.fillText(w.t, 0, 0);
  }
  const d = cx.getImageData(0, 0, W, H).data,
    m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 110 ? 1 : 0;
  return { m, stretch: stretch / words.length };
}
const dil = (m, W, H) => {
  const o = new Uint8Array(m.length);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (m[y * W + x])
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X >= 0 && Y >= 0 && X < W && Y < H) o[Y * W + X] = 1;
          }
  return o;
};
function score(A, Ad, B, W, H) {
  const Bd = dil(B, W, H);
  let a = 0,
    b = 0,
    ab = 0,
    ba = 0;
  for (let i = 0; i < A.length; i++) {
    if (A[i]) {
      a++;
      if (Bd[i]) ab++;
    }
    if (B[i]) {
      b++;
      if (Ad[i]) ba++;
    }
  }
  if (!a || !b) return 0;
  const P = ba / b,
    R = ab / a;
  // più lo spessore del tratto: l'inchiostro disegnato deve occupare quanto quello della scansione (grassetto o no)
  return (P + R ? (2 * P * R) / (P + R) : 0) - 0.5 * Math.abs(Math.log(b / a));
}
// confronto esatto (senza allargare i contorni: qui contano le grazie), col disegno spostato al più di un pixel
function exact(A, B, W, H) {
  let best = 0,
    a = 0,
    b = 0;
  for (let i = 0; i < A.length; i++) {
    a += A[i];
    b += B[i];
  }
  if (!a || !b) return 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      let ab = 0;
      for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y++) {
        const o = y * W,
          o2 = (y + dy) * W + dx;
        for (let x = Math.max(0, -dx); x < Math.min(W, W - dx); x++) if (B[o + x] && A[o2 + x]) ab++;
      }
      const f = (2 * ab) / (a + b);
      if (f > best) best = f;
    }
  return best;
}
// il carattere della riga: { f: 'std:…', b, i, size } oppure null se la riga è troppo corta per dirlo
function fit(img, S, words, base, size, pap) {
  const letters = words
    .map(w => w.t)
    .join('')
    .replace(/[^\p{L}\p{N}]/gu, '').length;
  if (letters < 10 || typeof FONT_CSS === 'undefined') return null;
  const x0 = Math.min(...words.map(w => w.x0)) - size * 0.3,
    x1 = Math.max(...words.map(w => w.x1)) + size * 0.3,
    y0 = base - size * 1.05,
    y1 = base + size * 0.35;
  const ox = Math.max(0, Math.floor(x0 * S)),
    oy = Math.max(0, Math.floor(y0 * S)),
    W = Math.min(img.w, Math.ceil(x1 * S)) - ox,
    H = Math.min(img.h, Math.ceil(y1 * S)) - oy;
  if (W < 8 || H < 6 || W * H > 4e5) return null;
  let lo = 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) lo = Math.min(lo, img.g[(oy + y) * img.w + ox + x]);
  if (pap - lo < 50) return null;
  const thr = (pap + lo) / 2,
    A = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) A[y * W + x] = img.g[(oy + y) * img.w + ox + x] < thr ? 1 : 0;
  const Ad = dil(A, W, H);
  // dimensione: l'altezza vera delle lettere della riga (dall'alto della più alta al fondo della più bassa), per ogni carattere
  // misurata sui pixel di ogni parola (non sul riquadro dell'OCR, che può prendere un pezzo di cornice): dalla linea di base
  // in su e in giù finché c'è inchiostro, saltando le righe lunghe (cornici, sottolineature); poi la mediana delle parole
  const thrH = thr;
  const hs = words
    .filter(w => /[\p{L}\p{N}]{2}/u.test(w.t))
    .map(w => {
      const a = Math.max(0, Math.round(w.x0 * S)),
        z = Math.min(img.w, Math.round(w.x1 * S)),
        ww = z - a;
      if (ww < 3) return null;
      // riga di pixel: -1 se è una linea (un tratto unico lungo più di metà parola: cornice, sottolineatura)
      const row = y => {
        if (y < 0 || y >= img.h) return 0;
        let n = 0,
          run = 0,
          long = 0;
        for (let x = a; x < z; x++) {
          if (img.g[y * img.w + x] < thrH) {
            n++;
            run++;
            if (run > long) long = run;
          } else run = 0;
        }
        return long > ww * 0.55 && ww > size * S ? -1 : n;
      };
      const gap = Math.max(1, Math.round(size * S * 0.12)),
        lim = Math.round(size * S * 1.3);
      // non oltre il riquadro della parola letto dall'OCR (con un po' di margine): con l'interlinea stretta si finirebbe nella riga vicina
      const hb = w.y0 != null ? (w.y1 - w.y0) * S : 0,
        upTo = w.y0 != null ? Math.round(w.y0 * S - hb * 0.1 - 1) : -1e9,
        dnTo = w.y1 != null ? Math.round(w.y1 * S + hb * 0.1 + 1) : 1e9;
      const walk = (y, d) => {
        let last = y,
          miss = 0;
        for (let k = 1; k <= lim; k++) {
          const yy = y + d * k;
          if (yy < upTo || yy > dnTo) break;
          const n = row(yy);
          if (n < 0) break;
          if (n > 0) {
            last = yy;
            miss = 0;
          } else if (++miss > gap) break;
        }
        return last;
      };
      const b0 = Math.round(base * S) - 1,
        t = walk(b0, -1),
        bt = walk(b0, 1);
      return t < b0 ? { w, h: bt - t + 1, bot: (bt + 1) / S } : null;
    })
    .filter(Boolean);
  if (!hs.length) return null;
  // linea di base vera: il fondo delle parole senza lettere che scendono sotto la riga
  const flat = hs
    .filter(q => !/[gjpqyQ,;()çµ\/|]/.test(q.w.t))
    .map(q => q.bot)
    .sort((p, q) => p - q);
  const base2 = flat.length ? flat[flat.length >> 1] : null;
  const pxOf = (fam, b, it) => {
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.font = `${it ? 'italic ' : ''}${b ? 'bold ' : ''}100px ${FONT_CSS[fam]}`;
    const v = hs
      .map(q => {
        const m = cx.measureText(q.w.t),
          hh = (m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0);
        return hh > 5 ? (q.h / hh) * 100 : null;
      })
      .filter(Boolean)
      .sort((p, q) => p - q);
    const n = v.length,
      px = n ? (n % 2 ? v[n >> 1] : (v[n / 2 - 1] + v[n / 2]) / 2) : size * S;
    return Math.max(size * S * 0.6, Math.min(size * S * 1.7, px));
  };
  if (!cv) drawLine(1, 1, 0, 0, S, [], base, 10, 'helv', false, false);
  const tryOne = (fam, b, it, k, ex) => {
    const px = pxOf(fam, b, it) * k,
      r = drawLine(W, H, ox, oy, S, words, base, px, fam, b, it);
    return [score(A, Ad, r.m, W, H) - 0.35 * r.stretch + (ex ? exact(A, r.m, W, H) : 0), px];
  };
  const all = [];
  for (const fam of FAMS)
    for (const b of [false, true])
      for (const it of [false, true]) {
        const [v, px] = tryOne(fam, b, it, 1);
        all.push({ v, fam, b, it, px });
      }
  // i quattro migliori si rivedono anche col confronto esatto
  all.sort((p, q) => q.v - p.v);
  let best = null;
  for (const c of all.slice(0, 4)) {
    const [v, px] = tryOne(c.fam, c.b, c.it, 1, true);
    if (!best || v > best.v) best = { ...c, v, px };
  }
  // corsivo solo se combacia chiaramente meglio del dritto (le scansioni storte sembrano inclinate)
  if (best.it) {
    const [v, px] = tryOne(best.fam, best.b, false, 1, true);
    if (v > best.v - 0.06) best = { ...best, it: false, v, px };
  }
  if (best.v <= 0.4) return null;
  // spazio tra le lettere: quanto la scansione è più larga (o più stretta) del carattere scelto, lettera per lettera
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.font = `${best.it ? 'italic ' : ''}${best.b ? 'bold ' : ''}${best.px}px ${FONT_CSS[best.fam]}`;
  const per = words
    .filter(w => [...w.t].length >= 3)
    .map(w => {
      const m = cx.measureText(w.t),
        iw = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || m.width);
      return ((w.x1 - w.x0) * S - iw) / ([...w.t].length - 1) / S;
    })
    .sort((p, q) => p - q);
  const fs = best.px / S;
  let ls = per.length ? per[per.length >> 1] : 0;
  // nei titoli in maiuscolo oltre poco le lettere sembrano staccate; nel testo normale serve di più (caratteri larghi tipo Verdana)
  const caps = !/\p{Ll}/u.test(words.map(w => w.t).join(''));
  ls = Math.abs(ls) < fs * 0.02 ? 0 : Math.max(-fs * 0.06, Math.min(fs * (caps ? 0.06 : 0.13), ls));
  // spazio tra le parole: il più stretto della riga (nelle righe giustificate gli altri sono allargati) meno lo spazio del carattere
  const xs = [...words].sort((p, q) => p.x0 - q.x0),
    gaps = xs
      .slice(1)
      .map((w, k) => w.x0 - xs[k].x1)
      .filter(g => g > 0);
  const ws = gaps.length ? Math.max(-fs * 0.1, Math.min(fs * 0.6, Math.min(...gaps) - (cx.measureText(' ').width / S + ls))) : null;
  return {
    f: 'std:' + best.fam,
    b: best.b,
    i: best.it,
    size: Math.round(fs * 100) / 100,
    ls: Math.round(ls * 100) / 100,
    ws: ws == null ? null : Math.round(ws * 100) / 100,
    v: best.v,
    n: letters,
    base: base2 != null && Math.abs(base2 - base) < size * 0.25 ? base2 : null,
  };
}
// stile delle righe lette da una scansione (gruppi di parole con la stessa linea di base): colore, carattere, dimensione;
// poi in ogni blocco vince il carattere della maggior parte delle lettere (le righe corte prendono quello del blocco)
function styleLines(img, S, groups) {
  const pap = paper(img);
  for (const ws of groups) {
    if (!ws.length) continue;
    const base = ws[0].base,
      size = ws[0].size;
    const col = ink(img, S, Math.min(...ws.map(w => w.x0)), base - size * 0.8, Math.max(...ws.map(w => w.x1)), base + size * 0.2, pap);
    const f = fit(img, S, ws, base, size, pap);
    for (const w of ws) {
      w.color = col;
      if (f) {
        w.f = f.f;
        w.b = f.b;
        w.i = f.i;
        w.size = f.size;
        w.ls = f.ls;
        w.ws = f.ws;
        w.fitN = f.n;
        if (f.base != null) w.base = f.base;
      }
    }
  }
  // righe troppo corte per dirlo: il carattere della riga vicina con le lettere della stessa altezza
  const fitted = groups.filter(ws => ws[0]?.fitN);
  for (const ws of groups) {
    if (!ws.length || ws[0].fitN) continue;
    // voto tra le righe della pagina con la stessa altezza (pesato sulle lettere): una riga sola può sbagliare
    const like = fitted.filter(o => Math.abs(o[0].size / ws[0].size - 1) < 0.1),
      vote = new Map();
    for (const o of like) {
      const k = o[0].f + '|' + o[0].b + '|' + o[0].i;
      vote.set(k, (vote.get(k) || 0) + o[0].fitN / (1 + Math.abs(o[0].base - ws[0].base) / (ws[0].size * 4)));
    }
    if (!vote.size) continue;
    const win = [...vote].sort((a, b) => b[1] - a[1])[0][0],
      ref = like
        .filter(o => o[0].f + '|' + o[0].b + '|' + o[0].i === win)
        .sort((a, b) => Math.abs(a[0].base - ws[0].base) - Math.abs(b[0].base - ws[0].base))[0][0];
    for (const w of ws) {
      w.f = ref.f;
      w.b = ref.b;
      w.i = ref.i;
      w.ls = ref.ls;
    }
  }
  return pap;
}
function unify(blocks) {
  let changed = false;
  for (const b of blocks) {
    const ws = b.lines.flatMap(l => l.words || []),
      vote = new Map();
    for (const w of ws)
      if (w.fitN) {
        const k = w.f + '|' + w.b + '|' + w.i;
        vote.set(k, (vote.get(k) || 0) + w.fitN);
      }
    if (!vote.size) continue;
    const [f, bb, ii] = [...vote].sort((p, q) => q[1] - p[1])[0][0].split('|');
    for (const w of ws)
      if (w.f !== f || String(w.b) !== bb || String(w.i) !== ii) {
        w.f = f;
        w.b = bb === 'true';
        w.i = ii === 'true';
        changed = true;
      }
    // paragrafi e celle su più righe: stessa dimensione e stessa spaziatura (la mediana delle righe), se sono vicine
    if (b.lines.length > 1) {
      const med = a => {
        const v = a.filter(x => x != null).sort((p, q) => p - q),
          n = v.length;
        return n ? (n % 2 ? v[n >> 1] : (v[n / 2 - 1] + v[n / 2]) / 2) : null;
      };
      const sz = med(ws.filter(w => w.fitN).map(w => w.size)),
        ls = med(ws.filter(w => w.fitN).map(w => w.ls || 0));
      const gw = ws.filter(w => w.fitN && w.ws != null).map(w => w.ws),
        wsp = gw.length ? Math.min(...gw) : null;
      if (sz && ws.every(w => Math.abs(w.size - sz) < sz * 0.18))
        for (const w of ws) {
          if (w.size !== sz || (w.ls || 0) !== ls || w.ws !== wsp) changed = true;
          w.size = sz;
          w.ls = ls;
          w.ws = wsp;
        }
    }
  }
  return changed;
}

// pagina ad alta risoluzione (per i ritagli): quella della scansione, fino a ~300 dpi
async function hiRes(page) {
  const vp = page.getViewport({ scale: 1 });
  // alla risoluzione della scansione (un pixel del ritaglio = un pixel dell'immagine): niente ricampionamento, la grana resta
  // identica; se l'immagine è molto fitta si scende (fino a ~430 dpi), se è rada non si va sotto ~110 dpi
  let s = Math.min(300 / 72, Math.sqrt(1.2e7 / (vp.width * vp.height)));
  try {
    const ops = await page.getOperatorList(),
      O = pdfjsLib.OPS;
    let best = 0;
    ops.fnArray.forEach((fn, i) => {
      if (fn === O.paintImageXObject || fn === O.paintJpegXObject) {
        const w = ops.argsArray[i]?.[1];
        if (w > best) best = w;
      }
    });
    if (best) {
      const nat = best / vp.width;
      if (nat >= 1.5 && nat <= 6 && vp.width * vp.height * nat * nat <= 3e7) s = nat;
    }
  } catch {}
  const v = page.getViewport({ scale: s }),
    c = document.createElement('canvas');
  c.width = Math.ceil(v.width);
  c.height = Math.ceil(v.height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: v, annotationMode: pdfjsLib.AnnotationMode.DISABLE }).promise;
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data,
    out = { w: c.width, h: c.height, rgba, s };
  c.width = c.height = 0;
  return out;
}
// le parole del blocco come ritaglio trasparente (solo l'inchiostro), per spostarle restando identiche
async function sprite(hi, L, lines) {
  const ws = lines.flat(),
    ms = ws.map(w => L.seg.get(wkey(w))?.all).filter(Boolean);
  if (!ms.length) return null;
  const X0 = Math.min(...ms.map(m => m.x)),
    Y0 = Math.min(...ms.map(m => m.y)),
    X1 = Math.max(...ms.map(m => m.x + m.w)),
    Y1 = Math.max(...ms.map(m => m.y + m.h)),
    W = X1 - X0,
    H = Y1 - Y0;
  const px = new Uint8ClampedArray(W * H * 4),
    inkPx = [];
  for (const m of ms) for (let k = 0; k < m.a.length; k += 3) if (m.a[k] > 230) inkPx.push(((m.y + Math.floor(k / m.w)) * hi.w + m.x + (k % m.w)) * 4);
  const ink = inkPx.length ? [0, 1, 2].map(c => inkPx.reduce((t, i) => t + hi.rgba[i + c], 0) / inkPx.length) : [40, 40, 45];
  for (const m of ms)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        const a = m.a[y * m.w + x];
        if (!a) continue;
        const i = ((m.y - Y0 + y) * W + m.x - X0 + x) * 4;
        px[i] = ink[0];
        px[i + 1] = ink[1];
        px[i + 2] = ink[2];
        px[i + 3] = Math.max(px[i + 3], a);
      }
  return encode({ px, W, H, X0, Y0 }, hi.s);
}
// timbri, firme, loghi: macchie d'inchiostro grandi che non sono testo (parole lette) né linee (cornici, tabelle)
function objects(img, S, boxes, tables = [], opts = {}) {
  const W = img.w,
    H = img.h,
    g = img.g,
    pap = paper(img),
    m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) if (g[i] < pap - 60) m[i] = 1;
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor((b.x0 - 1) * S)),
      x1 = Math.min(W, Math.ceil((b.x1 + 1) * S)),
      y0 = Math.max(0, Math.floor((b.y0 - 1) * S)),
      y1 = Math.min(H, Math.ceil((b.y1 + 1) * S));
    for (let y = y0; y < y1; y++) m.fill(0, y * W + x0, y * W + x1);
  }
  const L = Math.round(40 * S);
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!m[y * W + x]) {
        x++;
        continue;
      }
      let e = x;
      while (e < W && m[y * W + e]) e++;
      if (e - x >= L) m.fill(0, y * W + x, y * W + e);
      x = e;
    }
  }
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (!m[y * W + x]) {
        y++;
        continue;
      }
      let e = y;
      while (e < H && m[e * W + x]) e++;
      if (e - y >= L) for (let k = y; k < e; k++) m[k * W + x] = 0;
      y = e;
    }
  }
  const comps = [],
    st = [];
  for (let i0 = 0; i0 < m.length; i0++) {
    if (m[i0] !== 1) continue;
    let x0 = W,
      x1 = 0,
      y0 = H,
      y1 = 0,
      n = 0;
    st.push(i0);
    m[i0] = 2;
    while (st.length) {
      const i = st.pop(),
        x = i % W,
        y = (i - x) / W;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const j = Y * W + X;
          if (m[j] === 1) {
            m[j] = 2;
            st.push(j);
          }
        }
    }
    if (n >= 6) comps.push({ x0: x0 / S, x1: (x1 + 1) / S, y0: y0 / S, y1: (y1 + 1) / S, n, list: null });
  }
  // altezza tipica del testo della pagina (dalle parole lette)
  const hs = boxes
      .map(b => b.y1 - b.y0)
      .filter(v => v > 2 && v < 60)
      .sort((a, b) => a - b),
    ts = hs.length ? hs[hs.length >> 1] : 9;
  // pezzi vicini (una firma è fatta di più tratti) uniti in gruppi
  const near = 7,
    groups = [];
  for (const c of comps.sort((a, b) => b.n - a.n)) {
    const gr = groups.find(q => c.x0 < q.x1 + near && c.x1 > q.x0 - near && c.y0 < q.y1 + near && c.y1 > q.y0 - near);
    if (gr) {
      gr.x0 = Math.min(gr.x0, c.x0);
      gr.x1 = Math.max(gr.x1, c.x1);
      gr.y0 = Math.min(gr.y0, c.y0);
      gr.y1 = Math.max(gr.y1, c.y1);
      gr.n += c.n;
      gr.parts.push(c);
    } else groups.push({ ...c, parts: [c] });
  }
  for (let it = 0; it < 3; it++)
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i],
          b = groups[j];
        if (b.x0 < a.x1 + near && b.x1 > a.x0 - near && b.y0 < a.y1 + near && b.y1 > a.y0 - near) {
          a.x0 = Math.min(a.x0, b.x0);
          a.x1 = Math.max(a.x1, b.x1);
          a.y0 = Math.min(a.y0, b.y0);
          a.y1 = Math.max(a.y1, b.y1);
          a.n += b.n;
          a.parts.push(...b.parts);
          groups.splice(j--, 1);
        }
      }
  // un oggetto vero ha almeno un tratto grande rispetto al testo (l'anello di un timbro, la linea di una firma, un logo),
  // non è fatto solo di linee sottili (una cornice, i bordi di una tabella) e non contiene parole lette
  if (opts.debug)
    opts.debug.push(
      ...groups.map(q => ({
        x: Math.round(q.x0),
        y: Math.round(q.y0),
        w: Math.round(q.x1 - q.x0),
        h: Math.round(q.y1 - q.y0),
        n: q.n,
        dens: +(q.n / Math.max(1, (q.x1 - q.x0) * (q.y1 - q.y0) * S * S)).toFixed(3),
        ts,
      })),
    ); // (per il banco)
  return groups
    .filter(q => {
      if (q.x1 - q.x0 < 18 || q.y1 - q.y0 < 9 || q.n < (120 * S * S) / 4) return false;
      const dims = q.parts.map(c => [c.x1 - c.x0, c.y1 - c.y0]);
      const line = ([w, h]) => Math.min(w, h) < ts * 0.35 || Math.max(w, h) / Math.max(0.1, Math.min(w, h)) > 10; // linea (anche doppia o spessa)
      const big = dims.some(d => !line(d) && (d[1] > ts * 2.2 || (d[0] > ts * 5 && d[1] > ts * 0.9)));
      const thin = dims.every(line);
      const inside = boxes.filter(b => b.x0 >= q.x0 - 2 && b.x1 <= q.x1 + 2 && b.y0 >= q.y0 - 2 && b.y1 <= q.y1 + 2).length;
      const cx = (q.x0 + q.x1) / 2,
        cy = (q.y0 + q.y1) / 2,
        inTable = tables.some(t => cx > t.x0 && cx < t.x1 && cy > t.y0 && cy < t.y1);
      // (solo per Oscura) una firma piccola: tratti di penna più alti del testo e più larghi che alti, radi (non una macchia)
      const W0 = q.x1 - q.x0,
        H0 = q.y1 - q.y0,
        dens = q.n / Math.max(1, W0 * H0 * S * S);
      const cursive = opts.firme && W0 > ts * 3 && H0 > ts * 1.45 && H0 < ts * 8 && dens < 0.22 && !thin;
      // (per Oscura le parole lette sono già tolte dall'inchiostro: una firma accanto alle etichette «Il locatore», «Il conduttore» resta valida)
      // un blocco di firme sulle righe «La parte locatrice ___» può racchiudere le etichette: per Oscura vale lo stesso
      // (le parole lette sono già tolte dall'inchiostro, il gruppo è fatto solo di tratti di penna e timbri)
      const blocco = opts.firme && big && dens < 0.15 && inside < 25;
      return (big || cursive) && !thin && (inside < 2 || (opts.firme && inside < 8) || blocco) && !inTable;
    })
    .map(q => ({ x: q.x0 - 1.5, y: q.y0 - 1.5, w: q.x1 - q.x0 + 3, h: q.y1 - q.y0 + 3 }));
}
// un oggetto della scansione: la carta senza di lui (ritaglio opaco) e lui solo (ritaglio trasparente, inchiostro vero)
async function cutout(hi, r) {
  const E = erase(
    hi,
    [{ x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, size: Math.max(r.w, r.h) }],
    { x: r.x - 4, y: r.y - 4, x1: r.x + r.w + 4, y1: r.y + r.h + 4 },
    { all: true },
  );
  if (!E || !E.n) return null;
  const sp = new Uint8ClampedArray(E.W * E.H * 4);
  let lo = 255;
  for (let y = 0; y < E.H; y++)
    for (let x = 0; x < E.W; x++) {
      const j = ((E.Y0 + y) * hi.w + E.X0 + x) * 4,
        v = (hi.rgba[j] * 77 + hi.rgba[j + 1] * 150 + hi.rgba[j + 2] * 29) >> 8;
      if (v < lo) lo = v;
    }
  for (let y = 0; y < E.H; y++)
    for (let x = 0; x < E.W; x++) {
      const i = (y * E.W + x) * 4,
        j = ((E.Y0 + y) * hi.w + E.X0 + x) * 4;
      if (Math.max(Math.abs(E.px[i] - hi.rgba[j]), Math.abs(E.px[i + 1] - hi.rgba[j + 1]), Math.abs(E.px[i + 2] - hi.rgba[j + 2])) <= 6) continue;
      const v = (hi.rgba[j] * 77 + hi.rgba[j + 1] * 150 + hi.rgba[j + 2] * 29) >> 8;
      const al = Math.max(0, Math.min(1, ((E.pap - v) / Math.max(1, E.pap - lo)) * 1.15));
      if (al < 0.02) continue;
      // il colore dell'inchiostro senza la carta (un timbro blu resta blu, anche nei bordi sfumati)
      for (let c = 0; c < 3; c++) sp[i + c] = Math.max(0, Math.min(255, Math.round((hi.rgba[j + c] - (1 - al) * E.pap) / al)));
      sp[i + 3] = Math.round(al * 255);
    }
  // la carta ripulita copre tutto il riquadro dell'oggetto (bordo esterno sfumato): nessun alone dell'inchiostro di prima
  {
    const F = 4;
    for (let y = 0; y < E.H; y++)
      for (let x = 0; x < E.W; x++) {
        const e2 = Math.min(x, y, E.W - 1 - x, E.H - 1 - y);
        E.px[(y * E.W + x) * 4 + 3] = e2 >= F ? 255 : Math.round((255 * (e2 + 1)) / (F + 1));
      }
  }
  const [er, spr] = await Promise.all([encode(E, hi.s), encode({ px: sp, W: E.W, H: E.H, X0: E.X0, Y0: E.Y0 }, hi.s)]);
  return { erase: er, sprite: spr };
}

/* le righe di testo di una scansione come sono, per portarle su un'altra pagina: solo l'inchiostro (la carta trasparente),
   con il suo colore; r = { x, y, w, h } in punti */
async function inchiostro(hi, r) {
  const s = hi.s,
    X0 = Math.max(0, Math.floor(r.x * s)),
    Y0 = Math.max(0, Math.floor(r.y * s)),
    W = Math.min(hi.w, Math.ceil((r.x + r.w) * s)) - X0,
    H = Math.min(hi.h, Math.ceil((r.y + r.h) * s)) - Y0;
  if (W < 2 || H < 2) return null;
  const g = new Uint8Array(W * H),
    conta = new Uint32Array(256);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const j = ((Y0 + y) * hi.w + X0 + x) * 4,
        v = (hi.rgba[j] * 77 + hi.rgba[j + 1] * 150 + hi.rgba[j + 2] * 29) >> 8;
      g[y * W + x] = v;
      conta[v]++;
    }
  // la carta: il chiaro più comune; l'inchiostro: il più scuro (oltre i pochi puntini più neri)
  const quantile = q => {
    let n = 0;
    for (let v = 0; v < 256; v++) if ((n += conta[v]) >= q * W * H) return v;
    return 255;
  };
  const pap = quantile(0.7),
    lo = Math.min(pap - 40, quantile(0.002)),
    px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const al = Math.max(0, Math.min(1, ((pap - g[i]) / Math.max(1, pap - lo)) * 1.15));
    if (al < 0.12) continue;
    const j = ((Y0 + Math.floor(i / W)) * hi.w + X0 + (i % W)) * 4;
    for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.max(0, Math.min(255, Math.round((hi.rgba[j + c] - (1 - al) * pap) / al)));
    px[i * 4 + 3] = Math.round(al * 255);
  }
  return { sprite: await encode({ px, W, H, X0, Y0 }, s) };
}

export const ScanEdit = { paper, ink, fit, styleLines, unify, patch, hiRes, library, rewrite, sprite, objects, cutout, inchiostro };
