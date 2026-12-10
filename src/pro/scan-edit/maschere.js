import { FONT_CSS } from '../../app/attrezzi-pdf.js';
import { FAMS } from '../scan-edit.js';
import { maskSim } from './lettere.js';
/* ScanEdit: maschere delle lettere (spessore, corsivo, grassetto, accenti composti, lettere disegnate col carattere) */
// ---- maschere: misure e trasformazioni (spessore del tratto, morbidezza, grassetto, corsivo) ----
export function strokeOf(M) {
  let A = 0,
    P = 0;
  for (let y = 0; y < M.h; y++)
    for (let x = 0; x < M.w; x++) {
      const i = y * M.w + x;
      if (M.a[i] <= 128) continue;
      A++;
      if (x === 0 || y === 0 || x === M.w - 1 || y === M.h - 1 || M.a[i - 1] <= 128 || M.a[i + 1] <= 128 || M.a[i - M.w] <= 128 || M.a[i + M.w] <= 128) P++;
    }
  return P ? (2 * A) / P : 0;
}

export function softOf(M) {
  let n = 0,
    m = 0;
  for (const v of M.a) {
    if (v > 30) {
      n++;
      if (v < 225) m++;
    }
  }
  return n ? m / n : 0;
}

// allarga (r > 0) o assottiglia (r < 0) il tratto di r pixel
export function morph(M, r) {
  if (!r) return M;
  const p = Math.max(0, r),
    w = M.w + 2 * p,
    h = M.h + 2 * p,
    a = new Uint8Array(w * h),
    R = Math.abs(r);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = r > 0 ? 0 : 255;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          if (dx * dx + dy * dy > R * R + 0.5) continue;
          const sx = x - p + dx,
            sy = y - p + dy;
          const s = sx >= 0 && sy >= 0 && sx < M.w && sy < M.h ? M.a[sy * M.w + sx] : 0;
          v = r > 0 ? Math.max(v, s) : Math.min(v, s);
        }
      a[y * w + x] = v;
    }
  return { ...M, x: M.x - p, y: M.y - p, w, h, a };
}

// corsivo: le righe in alto scivolano a destra (12°), il fondo resta fermo
export function shear(M, baseRow) {
  const t = Math.tan((12 * Math.PI) / 180),
    ext = Math.ceil(M.h * t),
    w = M.w + ext,
    a = new Uint8Array(w * M.h);
  for (let y = 0; y < M.h; y++) {
    const off = (baseRow - y) * t;
    for (let x = 0; x < w; x++) {
      const sx = x - off - ext * 0;
      const x0 = Math.floor(sx),
        f = sx - x0;
      const v0 = x0 >= 0 && x0 < M.w ? M.a[y * M.w + x0] : 0,
        v1 = x0 + 1 >= 0 && x0 + 1 < M.w ? M.a[y * M.w + x0 + 1] : 0;
      a[y * w + x] = Math.round(v0 * (1 - f) + v1 * f);
    }
  }
  return { ...M, w, a };
}

// sfumatura (come il bordo morbido di una scansione) con la tela del browser
function blurMask(M, r) {
  if (r <= 0.05) return M;
  const p = Math.ceil(r * 2) + 1,
    w = M.w + 2 * p,
    h = M.h + 2 * p;
  const c1 = document.createElement('canvas');
  c1.width = M.w;
  c1.height = M.h;
  const x1 = c1.getContext('2d');
  const id = x1.createImageData(M.w, M.h);
  for (let i = 0; i < M.a.length; i++) id.data[i * 4 + 3] = M.a[i];
  x1.putImageData(id, 0, 0);
  const c2 = document.createElement('canvas');
  c2.width = w;
  c2.height = h;
  const x2 = c2.getContext('2d', { willReadFrequently: true });
  x2.filter = `blur(${r}px)`;
  x2.drawImage(c1, p, p);
  const d = x2.getImageData(0, 0, w, h).data,
    a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return { ...M, x: M.x - p, y: M.y - p, w, h, a };
}

// lettera col carattere, resa come quelle della scansione: stesso spessore del tratto e stessa morbidezza dei bordi
export function lookAlike(ch, st, s, look) {
  const F = fontGlyph(ch, st, s, 0);
  let M = F.m;
  // prima la morbidezza dei bordi (come la scansione), poi lo spessore del tratto, con misura
  if (look?.soft != null) {
    let best = M,
      bd = Infinity;
    for (const r of [0, 0.35, 0.6, 0.9, 1.2, 1.6]) {
      const B = blurMask(M, (r * s) / 4.17),
        d = Math.abs(softOf(B) - look.soft);
      if (d < bd) {
        bd = d;
        best = B;
      }
    }
    M = best;
  }
  if (look?.sw) {
    const d = look.sw - strokeOf(M);
    if (Math.abs(d) >= 1.2) M = morph(M, d > 0 ? 1 : -1);
  }
  // solo l'inchiostro (i margini vuoti del disegno allargherebbero lo spazio tra le lettere)
  let x0 = M.w,
    x1 = -1,
    y0 = M.h,
    y1 = -1;
  for (let y = 0; y < M.h; y++)
    for (let x = 0; x < M.w; x++)
      if (M.a[y * M.w + x] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 >= 0) {
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1,
      a = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) a.set(M.a.subarray((y0 + y) * M.w + x0, (y0 + y) * M.w + x0 + w), y * w);
    M = { ...M, x: M.x + x0, y: M.y + y0, w, h, a };
  }
  return { m: M, top: F.top + (M.y - F.m.y), adv: F.adv };
}

// lettera accentata composta: la lettera vera senza accento + l'accento di un'altra lettera della pagina (o del carattere)
const runsOf = M => {
  const rows = [];
  for (let y = 0; y < M.h; y++) {
    let on = false;
    for (let x = 0; x < M.w; x++)
      if (M.a[y * M.w + x] > 100) {
        on = true;
        break;
      }
    rows.push(on);
  }
  const out = [];
  let y = 0;
  while (y < M.h) {
    if (!rows[y]) {
      y++;
      continue;
    }
    let e = y;
    while (e < M.h && rows[e]) e++;
    out.push([y, e]);
    y = e;
  }
  return out;
};

export function accentOf(L, mark, ch, st, s) {
  // dalla pagina: una lettera con lo stesso accento
  for (const [c2, list] of L.lib) {
    const d = c2.normalize('NFD');
    if (d.length === 2 && d[1] === mark) {
      const M = list[list.length >> 1].m,
        r = runsOf(M);
      if (r.length >= 2) {
        const [y0, y1] = r[0],
          g = r[1][0] - y1;
        return { m: { w: M.w, h: y1 - y0, a: M.a.slice(y0 * M.w, y1 * M.w), x: 0, y: 0 }, gap: g, size: list[list.length >> 1].size };
      }
    }
  }
  // dal carattere
  const F = fontGlyph(ch, st, s, 0),
    r = runsOf(F.m);
  if (r.length < 2) return null;
  const [y0, y1] = r[0];
  return { m: { w: F.m.w, h: y1 - y0, a: F.m.a.slice(y0 * F.m.w, y1 * F.m.w), x: 0, y: 0 }, gap: r[1][0] - y1, size: st.size, font: true };
}

export function compose(base, acc, scale) {
  // l'accento centrato sull'inchiostro della lettera, sopra di essa con la stessa distanza dell'originale
  const B = base.m,
    inkX = (() => {
      let t = 0,
        n = 0;
      for (let y = 0; y < B.h; y++)
        for (let x = 0; x < B.w; x++) {
          const v = B.a[y * B.w + x];
          if (v > 100) {
            t += x * v;
            n += v;
          }
        }
      return n ? t / n : B.w / 2;
    })();
  const k = scale || 1,
    Am = acc.m,
    aw = Math.round(Am.w * k),
    ah = Math.round(Am.h * k),
    gap = Math.round(acc.gap * k);
  let top = 0;
  {
    const r = runsOf(B);
    top = r.length ? r[0][0] : 0;
  }
  const ax = Math.round(inkX - aw / 2),
    ay = top - gap - ah,
    x0 = Math.min(0, ax),
    y0 = Math.min(0, ay),
    w = Math.max(B.w, ax + aw) - x0,
    h = B.h - y0,
    a = new Uint8Array(w * h);
  for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) a[(y - y0) * w + x - x0] = B.a[y * B.w + x];
  for (let y = 0; y < ah; y++)
    for (let x = 0; x < aw; x++) {
      const v = Am.a[Math.min(Am.h - 1, Math.floor(y / k)) * Am.w + Math.min(Am.w - 1, Math.floor(x / k))],
        i = (ay + y - y0) * w + ax + x - x0;
      if (v > a[i]) a[i] = v;
    }
  return { ...base, m: { ...B, x: B.x + x0, y: B.y + y0, w, h, a } };
}

// lettera disegnata col carattere più simile (quando nella pagina non c'è): maschera come quelle vere, un po' sfumata
function fontGlyph(ch, st, s, blur = null) {
  const px = st.size * s,
    c = document.createElement('canvas'),
    x = c.getContext('2d', { willReadFrequently: true });
  const font = `${st.i ? 'italic ' : ''}${st.b ? 'bold ' : ''}${px}px ${FONT_CSS[st.fam] || FONT_CSS.helv}`;
  x.font = font;
  const m = x.measureText(ch),
    L = Math.ceil(m.actualBoundingBoxLeft || 0) + 2,
    A = Math.ceil(m.actualBoundingBoxAscent || px) + 2,
    D = Math.ceil(m.actualBoundingBoxDescent || 0) + 2,
    Wd = Math.ceil(m.actualBoundingBoxRight || m.width) + L + 2;
  c.width = Math.max(1, Wd);
  c.height = A + D;
  x.font = font;
  x.filter = blur === 0 ? 'none' : `blur(${blur ?? Math.max(0.3, s * 0.12)}px)`;
  x.fillStyle = '#000';
  x.fillText(ch, L, A);
  const d = x.getImageData(0, 0, c.width, c.height).data,
    a = new Uint8Array(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return { m: { x: 0, y: 0, w: c.width, h: c.height, a, ox: L }, top: -A, adv: m.width };
}

// il carattere più simile alle lettere vere della riga (per quelle che nella pagina non ci sono)
export function fontLike(own, s, st) {
  if (!own) return st;
  let best = null;
  for (const fam of FAMS)
    for (const b of [false, true]) {
      let t = 0,
        n = 0;
      for (const [ch, A] of own.glyphs) {
        const F = fontGlyph(ch, { fam, b, i: false, size: 40 }, 1),
          M = trimMask(F.m);
        if (M) {
          t += maskSim(A, M);
          n++;
        }
        if (n >= 8) break;
      }
      const v = n ? t / n : 0;
      if (!best || v > best.v) best = { v, fam, b };
    }
  return best && best.v > 0.3 ? { ...st, fam: best.fam, b: best.b, i: false } : st;
}

function trimMask(m) {
  let x0 = m.w,
    x1 = -1,
    y0 = m.h,
    y1 = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.a[y * m.w + x] > 128) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const w = x1 - x0 + 3,
    h = y1 - y0 + 3,
    a = new Uint8Array(w * h);
  for (let y = 0; y < h - 2; y++) for (let x = 0; x < w - 2; x++) a[(y + 1) * w + x + 1] = m.a[(y0 + y) * m.w + x0 + x];
  return { w, h, a };
}

// trasparente dove non cambia nulla (lì si vede la scansione com'è, senza ricampionarla); le zone cambiate sono aree
// compatte (allargate di qualche pixel e chiuse) con il bordo sfumato: niente contorni frastagliati sulla grana della carta
export function opaqueWhereChanged(E, hi) {
  const W = E.W,
    H = E.H,
    ch = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4,
        j = ((E.Y0 + y) * hi.w + E.X0 + x) * 4;
      if (Math.max(Math.abs(E.px[i] - hi.rgba[j]), Math.abs(E.px[i + 1] - hi.rgba[j + 1]), Math.abs(E.px[i + 2] - hi.rgba[j + 2])) > 10) ch[y * W + x] = 1;
    }
  // via i punti isolati (grana), poi si allarga di 3 pixel
  const clean = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!ch[i]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += ch[i + dy * W + dx];
      if (n >= 3) clean[i] = 1;
    }
  const grow = (m, r) => {
    const t = new Uint8Array(W * H),
      o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      let last = -1e9;
      for (let x = 0; x < W; x++) {
        if (m[y * W + x]) last = x;
        if (x - last <= r) t[y * W + x] = 1;
      }
      last = 1e9;
      for (let x = W - 1; x >= 0; x--) {
        if (m[y * W + x]) last = x;
        if (last - x <= r) t[y * W + x] = 1;
      }
    }
    for (let x = 0; x < W; x++) {
      let last = -1e9;
      for (let y = 0; y < H; y++) {
        if (t[y * W + x]) last = y;
        if (y - last <= r) o[y * W + x] = 1;
      }
      last = 1e9;
      for (let y = H - 1; y >= 0; y--) {
        if (t[y * W + x]) last = y;
        if (last - y <= r) o[y * W + x] = 1;
      }
    }
    return o;
  };
  const m = grow(clean, 3);
  // bordo sfumato: media su una finestra 5x5 (due passate di somme)
  const tmp = new Float32Array(W * H),
    al = new Float32Array(W * H),
    R = 2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let t = 0,
        n = 0;
      for (let k = -R; k <= R; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < W) {
          t += m[y * W + xx];
          n++;
        }
      }
      tmp[y * W + x] = t / n;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let t = 0,
        n = 0;
      for (let k = -R; k <= R; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < H) {
          t += tmp[yy * W + x];
          n++;
        }
      }
      al[y * W + x] = t / n;
    }
  for (let i = 0; i < W * H; i++) {
    const a = clean[i] ? 1 : Math.min(1, al[i] * 1.6);
    E.px[i * 4 + 3] = Math.round(a * 255);
  }
}
