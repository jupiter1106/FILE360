import { FONT_CSS } from '../../app/attrezzi-pdf.js';
import { grayOf } from './pulizia.js';
/* ScanEdit: le lettere della pagina (raccolta, controllo, forme dei caratteri, somiglianza, scelta) */
/* ---------- la scansione riscritta con le sue stesse lettere ----------
     Ogni parola si divide nelle sue lettere (i pixel veri). Quando si modifica: le parole uguali restano i pixel originali, al loro
     posto; quelle cambiate si ricompongono con le loro lettere (le parti uguali restano com'erano) e con quelle della stessa pagina
     (stesso carattere, stessa dimensione); solo le lettere che nella pagina non ci sono si disegnano col carattere più simile.
     Se una riga si allunga, scorrono solo le parole che seguono (sempre come pixel originali). */
// una parola: le sue lettere (gruppi di pezzi d'inchiostro) e la maschera di tutta la parola; lettere null se non tornano i conti
// centro in altezza dell'intero pezzo d'inchiostro che contiene un pixel (fuori da qualunque riquadro), entro una finestra di
// un paio di righe; null se il pezzo esce dalla finestra (una linea, una cornice: non si decide)
function fullCy(g, WW, HH, i0, thr, em) {
  const sx = i0 % WW,
    sy = (i0 - sx) / WW,
    rx = Math.ceil(em * 1.5),
    ry = Math.ceil(em * 1.6),
    seen = new Set([i0]),
    st = [i0];
  let n = 0,
    ty = 0;
  while (st.length) {
    const i = st.pop(),
      x = i % WW,
      y = (i - x) / WW;
    n++;
    ty += y;
    if (n > 40000) return null;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx,
          Y = y + dy;
        if (X < 0 || Y < 0 || X >= WW || Y >= HH) continue;
        const j = Y * WW + X;
        if (seen.has(j) || g[j] >= thr) continue;
        if (Math.abs(X - sx) > rx || Math.abs(Y - sy) > ry) return null;
        seen.add(j);
        st.push(j);
      }
  }
  return ty / n;
}

function segment(hi, w) {
  const s = hi.s,
    g = grayOf(hi),
    WW = hi.w,
    size = w.size;
  // in altezza: il riquadro della parola letto dall'OCR (con un po' di margine), non oltre: sopra e sotto ci sono cornici e altre righe
  const top = w.y0 != null ? Math.min(w.y0, w.base - size * 0.7) - size * 0.1 : w.base - size * 0.95,
    bot = w.y1 != null ? Math.max(w.y1, w.base + size * 0.05) + size * 0.12 : w.base + size * 0.3;
  const X0 = Math.max(0, Math.floor(w.x0 * s) - 2),
    X1 = Math.min(WW, Math.ceil(w.x1 * s) + 2),
    Y0 = Math.max(0, Math.floor(top * s) - 1),
    Y1 = Math.min(hi.h, Math.ceil(bot * s) + 1);
  const W = X1 - X0,
    H = Y1 - Y0;
  if (W < 3 || H < 3) return null;
  const hist = new Uint32Array(256);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) hist[g[y * WW + x]]++;
  let acc = 0,
    pap = 245,
    lo = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= W * H * 0.45) {
      pap = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= W * H * 0.02) {
      lo = v;
      break;
    }
  }
  if (pap - lo < 45) return null;
  const thr = pap - (pap - lo) * 0.45,
    lab = new Int32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[(Y0 + y) * WW + X0 + x] < thr) lab[y * W + x] = -1;
  const hl = Math.round(size * s * 1.6),
    vl = Math.round(size * s * 1.25);
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (lab[y * W + x] !== -1) {
        x++;
        continue;
      }
      let e = x;
      while (e < W && lab[y * W + e] === -1) e++;
      if (e - x >= hl) for (let k = x; k < e; k++) lab[y * W + k] = -2;
      x = e;
    }
  }
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (lab[y * W + x] !== -1) {
        y++;
        continue;
      }
      let e = y;
      while (e < H && lab[e * W + x] === -1) e++;
      if (e - y >= vl) for (let k = y; k < e; k++) lab[k * W + x] = -2;
      y = e;
    }
  }
  const comps = [],
    st = [],
    bandT = (w.base - size * 0.92) * s - Y0,
    bandB = (w.base + size * 0.28) * s - Y0,
    minN = Math.max(2, (size * s) ** 2 * 0.0015);
  for (let i0 = 0; i0 < lab.length; i0++) {
    if (lab[i0] !== -1) continue;
    const id = comps.length + 1,
      pix = [];
    st.push(i0);
    lab[i0] = id;
    let x0 = W,
      x1 = 0,
      y0 = H,
      y1 = 0,
      sy = 0;
    while (st.length) {
      const i = st.pop(),
        x = i % W,
        y = (i - x) / W;
      pix.push(i);
      sy += y;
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
          if (lab[j] === -1) {
            lab[j] = id;
            st.push(j);
          }
        }
    }
    const cy = sy / pix.length;
    // pezzi di linea (sottili e larghi) o che escono dall'area: non sono lettere
    const thin = y1 - y0 + 1 < size * s * 0.12 && x1 - x0 + 1 > size * s * 0.9,
      edge = (y0 === 0 || y1 === H - 1) && y1 - y0 + 1 < size * s * 0.25;
    let keep = !thin && !edge && pix.length >= minN && cy >= bandT && cy <= bandB && x1 >= w.x0 * s - X0 - 1 && x0 <= w.x1 * s - X0 + 1;
    // un pezzo tagliato dal bordo del riquadro: si segue l'inchiostro fuori dal riquadro fino alla lettera intera. Se è una
    // lettera della riga sopra (la gamba di una «p») o sotto (la cima di una «l»), non è di questa parola: spostando il testo
    // si porterebbe dietro pezzi delle righe vicine (l'alone intorno al testo spostato)
    if (keep && (y0 === 0 || y1 === H - 1)) {
      const fc = fullCy(g, WW, hi.h, ((Y0 + pix[0] / W) | 0) * WW + X0 + (pix[0] % W), thr, size * s);
      if (fc != null && (fc < bandT + Y0 || fc > bandB + Y0)) keep = false;
    }
    comps.push({ id, pix, x0, x1, y0, y1, keep });
  }
  const kept = comps.filter(c => c.keep).sort((a, b) => a.x0 - b.x0);
  if (!kept.length) return null;
  const inkLum = lo + (thr - lo) * 0.3;
  // maschera (0-255) di un gruppo di pezzi, con l'alone grigio intorno
  const maskOf = list => {
    let x0 = W,
      x1 = 0,
      y0 = H,
      y1 = 0;
    for (const c of list) {
      x0 = Math.min(x0, c.x0);
      x1 = Math.max(x1, c.x1);
      y0 = Math.min(y0, c.y0);
      y1 = Math.max(y1, c.y1);
    }
    x0 = Math.max(0, x0 - 1);
    y0 = Math.max(0, y0 - 1);
    x1 = Math.min(W - 1, x1 + 1);
    y1 = Math.min(H - 1, y1 + 1);
    const mw = x1 - x0 + 1,
      mh = y1 - y0 + 1,
      a = new Uint8Array(mw * mh),
      ids = new Set(list.map(c => c.id));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        let on = ids.has(lab[i]);
        if (!on && lab[i] === 0)
          for (let dy = -1; dy <= 1 && !on; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx,
                Y = y + dy;
              if (X >= 0 && Y >= 0 && X < W && Y < H && ids.has(lab[Y * W + X])) {
                on = true;
                break;
              }
            }
        if (on) {
          const v = g[(Y0 + y) * WW + X0 + x];
          a[(y - y0) * mw + x - x0] = Math.max(0, Math.min(255, Math.round(((pap - v) / Math.max(1, pap - inkLum)) * 255)));
        }
      }
    return { x: X0 + x0, y: Y0 + y0, w: mw, h: mh, a };
  };
  const all = maskOf(kept);
  // gruppi: i pezzi sovrapposti in orizzontale sono la stessa lettera (puntini, accenti, segni come %)
  let groups = [];
  for (const c of kept) {
    const gl = groups[groups.length - 1];
    if (gl && Math.min(gl.x1, c.x1) - Math.max(gl.x0, c.x0) > 0.4 * Math.min(gl.x1 - gl.x0 + 1, c.x1 - c.x0 + 1)) {
      gl.list.push(c);
      gl.x0 = Math.min(gl.x0, c.x0);
      gl.x1 = Math.max(gl.x1, c.x1);
    } else groups.push({ list: [c], x0: c.x0, x1: c.x1 });
  }
  const chars = [...w.t].filter(c => c.trim());
  // pezzi in più (una lettera spezzata dalla scansione): si uniscono i più vicini
  while (groups.length > chars.length) {
    let k = -1,
      best = Infinity;
    for (let i = 0; i + 1 < groups.length; i++) {
      const gp = groups[i + 1].x0 - groups[i].x1;
      if (gp < best) {
        best = gp;
        k = i;
      }
    }
    if (best > size * s * 0.12) break;
    // un pezzo di lettera è piccolo: due segni interi vicini (le cifre di «08») non si uniscono, la parola resta senza lettere
    const wd = gr => gr.x1 - gr.x0 + 1,
      ht = gr => Math.max(...gr.list.map(c => c.y1)) - Math.min(...gr.list.map(c => c.y0)) + 1;
    const small = gr => wd(gr) < size * s * 0.22 || ht(gr) < size * s * 0.4;
    if (!small(groups[k]) && !small(groups[k + 1])) break;
    const a = groups[k],
      b = groups.splice(k + 1, 1)[0];
    a.list.push(...b.list);
    a.x0 = Math.min(a.x0, b.x0);
    a.x1 = Math.max(a.x1, b.x1);
  }
  let glyphs = groups.length === chars.length ? groups.map((gr, k) => ({ ch: chars[k], m: maskOf(gr.list) })) : null;
  // lettere che si toccano (grassetti, scansioni a bassa risoluzione): si taglia dove il carattere riconosciuto mette i confini,
  // nella colonna con meno inchiostro lì vicino
  if (!glyphs && chars.length > 1 && chars.length <= 40 && typeof FONT_CSS !== 'undefined') {
    const fam = String(w.f || 'std:helv').replace('std:', ''),
      cx = document.createElement('canvas').getContext('2d');
    cx.font = `${w.i ? 'italic ' : ''}${w.b ? 'bold ' : ''}100px ${FONT_CSS[fam] || FONT_CSS.helv}`;
    const cum = chars.map((_, k) => cx.measureText(chars.slice(0, k + 1).join('')).width),
      tot = cum[cum.length - 1] || 1;
    const ids = new Set(kept.map(c => c.id)),
      col = new Uint32Array(W);
    for (let i = 0; i < lab.length; i++) if (ids.has(lab[i])) col[i % W]++;
    let a0 = 0;
    while (a0 < W && !col[a0]) a0++;
    let a1 = W - 1;
    while (a1 > a0 && !col[a1]) a1--;
    const span = a1 - a0 + 1,
      cw = span / chars.length,
      cuts = [a0];
    // inchiostro molto più largo o stretto di quanto occupa il testo letto: dentro c'è altro (o manca qualcosa), niente tagli
    const want = (tot * size * s) / 100;
    const fits = span <= want * 1.45 && span >= want * 0.65;
    for (let k = 0; fits && k < chars.length - 1; k++) {
      const e = a0 + (span * cum[k]) / tot,
        r = Math.max(1, Math.round(cw * 0.3));
      let best = Math.round(e),
        bv = Infinity;
      for (let x = Math.max(cuts[cuts.length - 1] + 1, Math.round(e - r)); x <= Math.min(a1 - 1, Math.round(e + r)); x++) {
        const v = col[x] + Math.abs(x - e) * 0.15;
        if (v < bv) {
          bv = v;
          best = x;
        }
      }
      cuts.push(best);
    }
    cuts.push(a1 + 1);
    const part = (c0, c1) => {
      const sub = { id: -9, x0: c0, x1: c1 - 1, y0: H, y1: 0 };
      const own = [];
      for (let y = 0; y < H; y++)
        for (let x = c0; x < c1; x++)
          if (ids.has(lab[y * W + x])) {
            own.push(y * W + x);
            sub.y0 = Math.min(sub.y0, y);
            sub.y1 = Math.max(sub.y1, y);
          }
      return own.length ? own : null;
    };
    const out = [];
    for (let k = 0; fits && k < chars.length; k++) {
      const own = part(cuts[k], cuts[k + 1]);
      if (!own) {
        out.length = 0;
        break;
      }
      // maschera della fetta: solo i suoi pixel (con l'alone), presi dalla stessa maschera della parola
      const xs = own.map(i => i % W),
        ys = own.map(i => (i - (i % W)) / W),
        x0 = Math.max(0, Math.min(...xs) - 1),
        x1 = Math.min(W - 1, Math.max(...xs) + 1),
        y0 = Math.max(0, Math.min(...ys) - 1),
        y1 = Math.min(H - 1, Math.max(...ys) + 1);
      const mw = x1 - x0 + 1,
        mh = y1 - y0 + 1,
        a = new Uint8Array(mw * mh);
      for (let y = y0; y <= y1; y++)
        for (let x = Math.max(x0, cuts[k] - (k ? 0 : 1)); x <= Math.min(x1, cuts[k + 1] - (k < chars.length - 1 ? 1 : 0)); x++) {
          const ax = X0 + x - all.x,
            ay = Y0 + y - all.y;
          if (ax >= 0 && ay >= 0 && ax < all.w && ay < all.h) a[(y - y0) * mw + x - x0] = all.a[ay * all.w + ax];
        }
      out.push({ ch: chars[k], m: { x: X0 + x0, y: Y0 + y0, w: mw, h: mh, a } });
    }
    if (fits && out.length === chars.length) glyphs = out;
  }
  // linea di base vera della parola: il fondo delle lettere che non scendono sotto la riga
  let base = w.base * s;
  if (glyphs) {
    const bs = glyphs
      .filter(gl => /[A-Za-z0-9]/.test(gl.ch) && !/[gjpqyQ]/.test(gl.ch))
      .map(gl => gl.m.y + gl.m.h - 2)
      .sort((a, b) => a - b);
    if (bs.length) base = bs[bs.length >> 1];
  }
  return { all, glyphs, base, size, pap, inkLum };
}

// le lettere di tutta la pagina, per carattere: { ch → [{ m, base, size, f, b }] }
export const wkey = w => `${w.t}|${w.x0.toFixed(2)}|${w.base.toFixed(2)}`;

export function library(hi, words) {
  const lib = new Map(),
    seg = new Map(),
    got = [];
  for (const w of words) {
    let r = null;
    try {
      r = segment(hi, w);
    } catch (e) {
      console.warn(e);
    }
    seg.set(wkey(w), r);
    if (r?.glyphs) for (const gl of r.glyphs) got.push({ gl, w, r });
  }
  try {
    vet(got, hi.s);
  } catch (e) {
    console.warn('controllo delle lettere', e);
  }
  for (const { gl, w, r } of got) {
    if (gl.bad) continue;
    if (!lib.has(gl.ch)) lib.set(gl.ch, []);
    lib.get(gl.ch).push({ m: gl.m, base: r.base, size: w.size, f: w.f, b: w.b, i: w.i, k: wkey(w), ln: w.ln });
  }
  return { lib, seg };
}

/* ---- controllo delle lettere raccolte: la forma deve essere quella del carattere letto ----
     L'OCR a volte sbaglia una cifra (un «9» letto «1») e il taglio di una parola può dare a un carattere due segni («08» per
     «0») o un pezzo di un altro: una lettera così, usata per scrivere, mette sulla pagina il carattere sbagliato. Ogni lettera
     di cifre e alfabeto latino si confronta con i caratteri tipografici più diffusi (forma su una griglia, proporzioni,
     posizione rispetto alla riga) e con le altre copie della stessa lettera nella pagina. Si scarta se somiglia chiaramente a
     un altro carattere, oppure a nessuno; i caratteri che a vista sono lo stesso segno (o/O/0, l/I) non contano come errori. */
const VG = 14,
  VW = Math.ceil((VG * VG) / 32);

const VET_SET = [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'];

const SAME = ['O0oQD', 'lI|1i!j', 'cC', 'sS5', 'vV', 'wW', 'xX', 'zZ2', 'uU', 'pP', 'kK', 'yY', '8B', '6bG', '9gq', 'nh', 'rt', 'fr', 'ae', 'ec', 'ce'];

const sameShape = (a, b) => SAME.some(g => g.includes(a) && g.includes(b));

const pop = v => {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

// griglia VG×VG dell'inchiostro (riquadro stretto, stirato), con proporzioni e righe occupate
function gridOf(M, th = 128) {
  let x0 = M.w,
    x1 = -1,
    y0 = M.h,
    y1 = -1;
  for (let y = 0; y < M.h; y++)
    for (let x = 0; x < M.w; x++)
      if (M.a[y * M.w + x] > th) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1,
    bits = new Uint32Array(VW);
  for (let gy = 0; gy < VG; gy++) {
    const ya = y0 + Math.floor((gy * h) / VG),
      yb = Math.max(ya + 1, y0 + Math.floor(((gy + 1) * h) / VG));
    for (let gx = 0; gx < VG; gx++) {
      const xa = x0 + Math.floor((gx * w) / VG),
        xb = Math.max(xa + 1, x0 + Math.floor(((gx + 1) * w) / VG));
      let on = 0,
        n = 0;
      for (let y = ya; y < yb; y++)
        for (let x = xa; x < xb; x++) {
          n++;
          if (M.a[y * M.w + x] > th) on++;
        }
      if (on >= n * 0.3) {
        const k = gy * VG + gx;
        bits[k >> 5] |= 1 << (k & 31);
      }
    }
  }
  return { bits, ar: w / h, y0, y1 };
}

function gsim(A, B) {
  const r = Math.abs(Math.log(A.ar / B.ar));
  if (r > 0.45) return 0;
  let i = 0,
    u = 0;
  for (let k = 0; k < VW; k++) {
    i += pop(A.bits[k] & B.bits[k]);
    u += pop(A.bits[k] | B.bits[k]);
  }
  return u ? (i / u) * (1 - (0.5 * r) / 0.45) : 0;
}

// le forme dei caratteri (6 famiglie diffuse, normale e grassetto), con la posizione rispetto alla riga in em
const tpls = new Map();

let tcx = null;

function tplOf(ch) {
  if (tpls.has(ch)) return tpls.get(ch);
  if (!tcx) {
    const c = document.createElement('canvas');
    c.width = 140;
    c.height = 120;
    tcx = c.getContext('2d', { willReadFrequently: true });
  }
  const fams = [FONT_CSS.helv, FONT_CSS.times, FONT_CSS.cour, 'Calibri, Carlito, sans-serif', 'Cambria, Caladea, serif', 'Verdana, "DejaVu Sans", sans-serif'],
    out = [];
  for (const f of fams)
    for (const b of ['', 'bold ']) {
      tcx.clearRect(0, 0, 140, 120);
      tcx.font = `${b}64px ${f}`;
      tcx.fillStyle = '#000';
      tcx.fillText(ch, 30, 88);
      const d = tcx.getImageData(0, 0, 140, 120).data,
        a = new Uint8Array(140 * 120);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
      const G = gridOf({ w: 140, h: 120, a });
      if (G) {
        G.top = (88 - G.y0) / 64;
        G.bot = (G.y1 + 1 - 88) / 64;
        out.push(G);
      }
    }
  tpls.set(ch, out);
  return out;
}

const medOf = a => {
  const v = a.filter(Number.isFinite).sort((p, q) => p - q);
  return v.length ? v[v.length >> 1] : null;
};

function vet(got, s) {
  const cand = got.filter(e => e.gl.ch.length === 1 && /[\p{L}\p{N}]/u.test(e.gl.ch) && /^[\p{Script=Latin}\p{N}]$/u.test(e.gl.ch));
  if (!cand.length || typeof FONT_CSS === 'undefined') return;
  const ALL = VET_SET.map(ch => [ch, tplOf(ch)]);
  for (const e of cand) {
    const G = gridOf(e.gl.m);
    e.G = G;
    if (!G) continue;
    const em = (e.w.size || 10) * s;
    G.top = (e.r.base - (e.gl.m.y + G.y0)) / em;
    G.bot = (e.gl.m.y + G.y1 + 1 - e.r.base) / em;
  }
  // la dimensione letta dall'OCR può sbagliare di un 10-20%: si tara riga per riga sull'altezza delle maiuscole e delle cifre
  const TALL = /[A-HJ-NP-Z0-9]/,
    kOf = list => medOf(list.filter(e => e.G && TALL.test(e.gl.ch)).map(e => e.G.top / medOf(tplOf(e.gl.ch).map(t => t.top))));
  const kPage = kOf(cand) || 1,
    byLn = new Map();
  for (const e of cand) {
    if (!byLn.has(e.w.ln)) byLn.set(e.w.ln, []);
    byLn.get(e.w.ln).push(e);
  }
  for (const list of byLn.values()) {
    const n = list.filter(e => e.G && TALL.test(e.gl.ch)).length,
      k = n >= 3 ? kOf(list) : kPage;
    for (const e of list)
      if (e.G) {
        e.G.top /= k || 1;
        e.G.bot /= k || 1;
      }
  }
  const fit = (G, T) => (Math.abs(G.top - T.top) <= 0.11 && Math.abs(G.bot - T.bot) <= 0.12 ? gsim(G, T) : 0);
  const best = (G, list) => {
    let v = 0;
    for (const T of list) {
      const x = fit(G, T);
      if (x > v) v = x;
    }
    return v;
  };
  for (const e of cand) {
    if (!e.G) {
      e.gl.bad = 'vuota';
      continue;
    }
    e.fc = best(e.G, tplOf(e.gl.ch));
    e.fo = 0;
    e.oc = '';
    for (const [c, list] of ALL) {
      if (c === e.gl.ch || sameShape(c, e.gl.ch)) continue;
      const v = best(e.G, list);
      if (v > e.fo) {
        e.fo = v;
        e.oc = c;
      }
    }
  }
  // le copie della stessa lettera nella pagina: quella più tipica (medoide) e quanto le somiglia ciascuna
  const byCh = new Map();
  for (const e of cand)
    if (e.G) {
      if (!byCh.has(e.gl.ch)) byCh.set(e.gl.ch, []);
      byCh.get(e.gl.ch).push(e);
    }
  for (const list of byCh.values()) {
    const n = list.length,
      medFc = medOf(list.map(e => e.fc));
    if (n >= 3) {
      const sm = list.length > 30 ? list.filter((_, i) => i % Math.ceil(list.length / 30) === 0) : list;
      let md = sm[0],
        mv = -1;
      for (const a of sm) {
        let t = 0;
        for (const b of sm) if (a !== b) t += gsim(a.G, b.G);
        if (t > mv) {
          mv = t;
          md = a;
        }
      }
      for (const e of list) e.cs = e === md ? 1 : gsim(e.G, md.G);
    }
    for (const e of list) {
      if (e.fo >= 0.45 && e.fo > e.fc + 0.1 && !(e.cs >= 0.6)) e.gl.bad = 'somiglia a ' + e.oc;
      else if (e.fc < 0.2 && (n < 3 || e.cs < 0.4)) e.gl.bad = 'forma diversa';
      else if (n >= 3 && e.cs < 0.3 && e.fc < medFc - 0.2) e.gl.bad = 'diversa dalle altre';
    }
  }
  if (typeof window !== 'undefined' && window.__vetLog)
    for (const e of cand)
      window.__vetLog.push({
        ch: e.gl.ch,
        fc: e.fc,
        fo: e.fo,
        oc: e.oc,
        cs: e.cs,
        bad: e.gl.bad || '',
        w: e.gl.m.w,
        h: e.gl.m.h,
        top: e.G?.top,
        bot: e.G?.bot,
        m: e.gl.bad ? e.gl.m : null,
      });
}

// quanto si somigliano due lettere (maschere): la seconda portata all'altezza della prima, centrate
export function maskSim(A, B) {
  const k = A.h / B.h,
    bw = Math.max(1, Math.round(B.w * k));
  if (Math.abs(bw / A.w - 1) > 0.45) return 0;
  const W = Math.max(A.w, bw),
    ox = (W - A.w) >> 1,
    oxb = (W - bw) >> 1;
  let i = 0,
    u = 0;
  for (let y = 0; y < A.h; y++)
    for (let x = 0; x < W; x++) {
      const ax = x - ox,
        bx = x - oxb,
        a = ax >= 0 && ax < A.w && A.a[y * A.w + ax] > 128,
        b = bx >= 0 && bx < bw && B.a[Math.min(B.h - 1, Math.floor(y / k)) * B.w + Math.min(B.w - 1, Math.floor(bx / k))] > 128;
      if (a && b) i++;
      if (a || b) u++;
    }
  return u ? i / u : 0;
}

// somiglianza tra la riga da modificare (le sue lettere) e un'altra riga della pagina: sulle lettere che hanno in comune
function lineSim(L, own, ln) {
  const key = own.id + '>' + ln;
  if (L.sim?.has(key)) return L.sim.get(key);
  L.sim ||= new Map();
  let t = 0,
    n = 0;
  for (const [ch, A] of own.glyphs) {
    const Bm = (L.lib.get(ch) || []).find(q => q.ln === ln)?.m || L.ref?.get(ln)?.get(ch);
    if (Bm && A.h > 4 && Bm.h > 4) {
      t += maskSim(A, Bm);
      n++;
      if (n >= 6) break;
    }
  }
  const v = n ? t / n : null;
  L.sim.set(key, v);
  return v;
}

// la lettera più adatta dalla pagina: dalla riga che più somiglia a quella da modificare (stesso carattere e spessore, a vista),
// con dimensione vicina; a parità, quella dichiarata dello stesso carattere e la stessa riga
export function pick(L, ch, want, sameLine, own, used) {
  const c = (L.lib.get(ch) || []).filter(q => Math.abs(q.size / want.size - 1) < 0.25);
  if (!c.length) return null;
  const sc = q => {
    const sim = sameLine.has(q.k) ? 1 : own ? lineSim(L, own, q.ln) : null;
    return (sim ?? (q.f === want.f && !!q.b === !!want.b && !!q.i === !!want.i ? 0.55 : 0.3)) - Math.abs(q.size / want.size - 1);
  };
  const scored = c.map(q => [sc(q), q]).sort((p, q) => q[0] - p[0]);
  if (scored[0][0] < 0.42) return null; // niente di abbastanza simile: meglio il carattere
  // tra quelle della riga migliore, la lettera di larghezza mediana (non una spezzata o unita alla vicina)
  const ln = scored[0][1].ln,
    top = scored
      .filter(([, q]) => q.ln === ln)
      .map(([, q]) => q)
      .slice(0, 9)
      .sort((p, q) => p.m.w - q.m.w);
  // lettere ripetute: esemplari diversi (come su una stampa vera due «a» non sono mai identiche), tra i più tipici
  const mid = top[top.length >> 1],
    near = top.filter(q => Math.abs(q.m.w - mid.m.w) <= Math.max(1, mid.m.w * 0.08)).slice(0, 3);
  if (!used) return mid;
  const k = used.get(ch) || 0;
  used.set(ch, k + 1);
  return near[k % near.length] || mid;
}
