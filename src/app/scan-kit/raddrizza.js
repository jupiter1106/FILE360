/* Migliora scansioni: zone, rette robuste e foglio raddrizzato */
export function scanKitRaddrizza(sk) {
  // una zona (la più grande, o quella che contiene «seed») e il suo quadrilatero
  function region(g, sw, sh, inside, seedAt) {
    const lab = new Int32Array(sw * sh),
      stack = new Int32Array(sw * sh);
    let best = 0,
      bestN = 0,
      id = 0;
    const starts = seedAt == null ? null : [seedAt];
    for (let i0 = 0; i0 < sw * sh; i0++) {
      const i = starts ? starts[i0] : i0;
      if (i === undefined) break;
      if (lab[i] || !inside(i)) continue;
      id++;
      let n = 0,
        sp = 0;
      stack[sp++] = i;
      lab[i] = id;
      while (sp) {
        const p = stack[--sp];
        n++;
        const x = p % sw,
          y = (p - x) / sw;
        if (x > 0 && !lab[p - 1] && inside(p - 1)) {
          lab[p - 1] = id;
          stack[sp++] = p - 1;
        }
        if (x < sw - 1 && !lab[p + 1] && inside(p + 1)) {
          lab[p + 1] = id;
          stack[sp++] = p + 1;
        }
        if (y > 0 && !lab[p - sw] && inside(p - sw)) {
          lab[p - sw] = id;
          stack[sp++] = p - sw;
        }
        if (y < sh - 1 && !lab[p + sw] && inside(p + sw)) {
          lab[p + sw] = id;
          stack[sp++] = p + sw;
        }
      }
      if (n > bestN) {
        bestN = n;
        best = id;
      }
    }
    if (bestN < sw * sh * 0.03) return null;
    const pts = [];
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const p = y * sw + x;
        if (lab[p] !== best) continue;
        if (x === 0 || y === 0 || x === sw - 1 || y === sh - 1 || lab[p - 1] !== best || lab[p + 1] !== best || lab[p - sw] !== best || lab[p + sw] !== best)
          pts.push([x + 0.5, y + 0.5]);
      }
    const H = sk.hull(pts);
    if (H.length < 4) return null;
    // il quadrilatero più grande dentro l'inviluppo: si parte dagli estremi e si migliora un vertice alla volta
    const pick = f => H.reduce((a, b2) => (f(b2) > f(a) ? b2 : a));
    let q = [pick(p => -p[0] - p[1]), pick(p => p[0] - p[1]), pick(p => p[0] + p[1]), pick(p => -p[0] + p[1])];
    for (let it = 0; it < 3; it++)
      for (let k = 0; k < 4; k++) {
        let bA = sk.area(q),
          bp = q[k];
        for (const p of H) {
          const t = q.slice();
          t[k] = p;
          const a2 = sk.area(sk.orderQuad(t));
          if (a2 > bA) {
            bA = a2;
            bp = p;
          }
        }
        q[k] = bp;
        q = sk.orderQuad(q);
      }
    if (sk.area(H) / Math.max(1, sk.area(q)) > 1.15) return null;
    return q;
  }
  // rette precise alla risoluzione piena: punti di bordo lungo ogni lato, retta robusta, angoli = incroci
  function refineQuad(qn, F) {
    const { d, w, h: hh } = F,
      n = w * hh;
    const L = new Float32Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) L[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const at = (x, y) => {
      if (x < 0) x = 0;
      else if (x > w - 1.001) x = w - 1.001;
      if (y < 0) y = 0;
      else if (y > hh - 1.001) y = hh - 1.001;
      const x0 = x | 0,
        y0 = y | 0,
        fx = x - x0,
        fy = y - y0,
        i = y0 * w + x0;
      return (L[i] * (1 - fx) + L[i + 1] * fx) * (1 - fy) + (L[i + w] * (1 - fx) + L[i + w + 1] * fx) * fy;
    };
    const P = qn.map(([x, y]) => [x * w, y * hh]);
    const diag = Math.hypot(w, hh),
      R = Math.max(4, Math.round(diag * 0.01)),
      sm = Math.max(1, diag / 1400);
    const cxm = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4,
      cym = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4;
    const lines = [];
    for (let s = 0; s < 4; s++) {
      const a = P[s],
        b = P[(s + 1) % 4],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / len,
        uy = (b[1] - a[1]) / len;
      let nx = -uy,
        ny = ux;
      if (((a[0] + b[0]) / 2 - cxm) * nx + ((a[1] + b[1]) / 2 - cym) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const base = { px: a[0], py: a[1], ux, uy, nx, ny };
      // il lato coincide con il bordo della foto: resta com'è
      const onEdge = [a, b].every(p => p[0] < 2 || p[0] > w - 3) || [a, b].every(p => p[1] < 2 || p[1] > hh - 3);
      if (onEdge) {
        lines.push(base);
        continue;
      }
      const N = Math.max(16, Math.min(140, Math.round(len / (4 * sm)))),
        prof = [];
      for (let j = 0; j < N; j++) {
        const t = 0.08 + (0.84 * j) / (N - 1),
          px = a[0] + (b[0] - a[0]) * t,
          py = a[1] + (b[1] - a[1]) * t;
        if (px < R + 2 || py < R + 2 || px > w - R - 3 || py > hh - R - 3) continue;
        // derivata lungo la normale (positiva = più chiaro verso l'esterno), mediata su un piccolo tratto del lato
        const vals = [];
        for (let o = -R; o <= R; o += 0.5) {
          let v = 0;
          for (const e of [-sm, 0, sm]) {
            const qx = px + o * nx + e * ux,
              qy = py + o * ny + e * uy;
            v += at(qx + nx * sm, qy + ny * sm) - at(qx - nx * sm, qy - ny * sm);
          }
          vals.push(v / 3);
        }
        prof.push({ px, py, vals });
      }
      // il verso del bordo (carta più chiara o più scura) è quello dei picchi più forti
      let sp = 0,
        sn = 0;
      for (const p of prof) {
        let mx = 0,
          mn = 0;
        for (const v of p.vals) {
          if (v > mx) mx = v;
          if (v < mn) mn = v;
        }
        sp += mx;
        sn -= mn;
      }
      const sg = sp >= sn ? 1 : -1,
        pts = [],
        strengths = [];
      for (const p of prof) {
        let bi = -1,
          bv = 0;
        p.vals.forEach((v, i) => {
          if (v * sg > bv) {
            bv = v * sg;
            bi = i;
          }
        });
        if (bi < 0) continue;
        let off = bi;
        if (bi > 0 && bi < p.vals.length - 1) {
          const y0 = p.vals[bi - 1] * sg,
            y1 = bv,
            y2 = p.vals[bi + 1] * sg,
            den = y0 - 2 * y1 + y2;
          if (den < 0) off = bi + (0.5 * (y0 - y2)) / den;
        }
        const o = -R + off * 0.5;
        pts.push([p.px + o * nx, p.py + o * ny]);
        strengths.push(bv);
      }
      const ms = strengths.slice().sort((x, y) => x - y)[Math.floor(strengths.length / 2)] || 0;
      const good = pts.filter((_, i) => strengths[i] >= Math.max(3, ms * 0.35));
      const fit = fitLine(good, base);
      if (!fit) {
        lines.push(base);
        continue;
      }
      // non deve scappare: le estremità restano entro la finestra di ricerca
      const dist = p => (p[0] - fit.px) * fit.nx + (p[1] - fit.py) * fit.ny;
      if (Math.abs(dist(a)) > R * 1.3 || Math.abs(dist(b)) > R * 1.3) {
        lines.push(base);
        continue;
      }
      lines.push(fit);
    }
    const toL = l => ({ c: l.nx, s: l.ny, r: l.px * l.nx + l.py * l.ny });
    const out = [];
    for (let s = 0; s < 4; s++) {
      const p = sk.intersect(toL(lines[(s + 3) % 4]), toL(lines[s]));
      if (!p) return null;
      if (Math.hypot(p[0] - P[s][0], p[1] - P[s][1]) > R * 4) return null;
      out.push([p[0] / w, p[1] / hh]);
    }
    return out;
  }
  // retta robusta (minimi quadrati totali ripesati: i punti lontani, come dita o ombre, contano poco)
  function fitLine(pts, init) {
    if (pts.length < 8) return null;
    let { px, py, nx, ny } = init,
      ux = init.ux,
      uy = init.uy;
    let wts = pts.map(() => 1);
    for (let it = 0; it < 8; it++) {
      let sw = 0,
        mx = 0,
        my = 0;
      pts.forEach((p, i) => {
        sw += wts[i];
        mx += wts[i] * p[0];
        my += wts[i] * p[1];
      });
      if (sw < 1e-6) return null;
      mx /= sw;
      my /= sw;
      let sxx = 0,
        sxy = 0,
        syy = 0;
      pts.forEach((p, i) => {
        const dx = p[0] - mx,
          dy = p[1] - my;
        sxx += wts[i] * dx * dx;
        sxy += wts[i] * dx * dy;
        syy += wts[i] * dy * dy;
      });
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      ux = Math.cos(th);
      uy = Math.sin(th);
      if (ux * init.ux + uy * init.uy < 0) {
        ux = -ux;
        uy = -uy;
      }
      nx = -uy;
      ny = ux;
      if (nx * init.nx + ny * init.ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      px = mx;
      py = my;
      const res = pts.map(p => Math.abs((p[0] - px) * nx + (p[1] - py) * ny));
      const mad = res.slice().sort((a, b) => a - b)[Math.floor(res.length / 2)] || 0,
        cT = Math.max(1.2, 3 * mad);
      wts = res.map(r => (r >= cT ? 0 : (1 - (r / cT) ** 2) ** 2));
    }
    if (wts.filter(v => v > 0.1).length < Math.max(6, pts.length * 0.3)) return null;
    return { px, py, ux, uy, nx, ny };
  }
  // omografia che porta i 4 punti «a» nei 4 punti «b»
  function homography(a, b) {
    const A = [],
      B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = a[i],
        [u, v] = b[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
      B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
      B.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      [B[c], B[p]] = [B[p], B[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        B[r] -= f * B[c];
      }
    }
    return B.map((v, i) => v / A[i][i]).concat(1);
  }
  // dimensioni del foglio raddrizzato; se è quasi un A4 diventa un A4 esatto
  // proporzioni vere del foglio fotografato in prospettiva (Zhang e He, con il centro della foto come punto principale)
  function quadSize(q, w, hh) {
    const d = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]);
    let W = Math.max(d(q[0], q[1]), d(q[3], q[2])),
      H = Math.max(d(q[0], q[3]), d(q[1], q[2]));
    let ratio = W / H;
    if (w && hh) {
      const P = p => [p[0] - w / 2, p[1] - hh / 2, 1];
      const m1 = P(q[0]),
        m2 = P(q[1]),
        m3 = P(q[3]),
        m4 = P(q[2]);
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
        dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3),
        k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
      const n2 = m2.map((v, i) => k2 * v - m1[i]),
        n3 = m3.map((v, i) => k3 * v - m1[i]);
      // la focale stimata dalla foto; se non è plausibile (foto quasi frontale: la stima è instabile) quella tipica di un telefono
      const L = Math.max(w, hh);
      let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
      if (!(f2 > (0.3 * L) ** 2 && f2 < (4 * L) ** 2)) f2 = (0.85 * L) ** 2;
      let r = Math.sqrt((n2[0] ** 2 + n2[1] ** 2 + f2 * n2[2] ** 2) / (n3[0] ** 2 + n3[1] ** 2 + f2 * n3[2] ** 2));
      if (isFinite(r) && r > 0.2 && r < 5) ratio = r;
    }
    // quasi un A4 (verticale o orizzontale): A4 esatto
    // quasi un formato noto (A4, A5: √2; Letter: 11/8,5), in verticale o in orizzontale: le proporzioni esatte
    for (const R of [Math.SQRT2, 11 / 8.5]) {
      if (Math.abs(1 / ratio - R) / R < 0.06) {
        ratio = 1 / R;
        break;
      }
      if (Math.abs(ratio - R) / R < 0.06) {
        ratio = R;
        break;
      }
    }
    if (ratio < W / H) W = H * ratio;
    else H = W / ratio;
    return [Math.round(W), Math.round(H)];
  }
  /* il foglio raddrizzato: per ogni pixel d'uscita il punto della foto (omografia). Dove la foto è più fitta
     dell'uscita (lato vicino al telefono) si fa la media di più campioni, così il testo non si sgrana; dove è più rada
     (lato lontano, ingrandito) si interpola con una cubica, così le lettere restano nitide. Fuori dalla foto: carta. */
  function warp(rgba, w, hh, quadPx, ow, oh) {
    const Hm = homography(
      [
        [0, 0],
        [ow, 0],
        [ow, oh],
        [0, oh],
      ],
      quadPx,
    );
    const out = new Uint8ClampedArray(ow * oh * 4),
      px = [0, 0, 0];
    const bil = (sx, sy, k) => {
      if (sx < 0) sx = 0;
      else if (sx > w - 1.001) sx = w - 1.001;
      if (sy < 0) sy = 0;
      else if (sy > hh - 1.001) sy = hh - 1.001;
      const x0 = sx | 0,
        y0 = sy | 0,
        fx = sx - x0,
        fy = sy - y0,
        i00 = (y0 * w + x0) * 4,
        i10 = i00 + 4,
        i01 = i00 + w * 4,
        i11 = i01 + 4;
      for (let c = 0; c < 3; c++)
        px[c] += k * ((rgba[i00 + c] * (1 - fx) + rgba[i10 + c] * fx) * (1 - fy) + (rgba[i01 + c] * (1 - fx) + rgba[i11 + c] * fx) * fy);
    };
    const cw = t => {
      const a = -0.5,
        u = Math.abs(t);
      return u <= 1 ? (a + 2) * u * u * u - (a + 3) * u * u + 1 : u < 2 ? a * u * u * u - 5 * a * u * u + 8 * a * u - 4 * a : 0;
    };
    const wx = [0, 0, 0, 0],
      wy = [0, 0, 0, 0];
    const cub = (sx, sy) => {
      const x0 = Math.floor(sx),
        y0 = Math.floor(sy),
        fx = sx - x0,
        fy = sy - y0;
      for (let k = 0; k < 4; k++) {
        wx[k] = cw(fx - k + 1);
        wy[k] = cw(fy - k + 1);
      }
      for (let j = 0; j < 4; j++) {
        const yy = Math.min(hh - 1, Math.max(0, y0 - 1 + j));
        for (let k = 0; k < 4; k++) {
          const xx = Math.min(w - 1, Math.max(0, x0 - 1 + k)),
            i = (yy * w + xx) * 4,
            f = wx[k] * wy[j];
          px[0] += f * rgba[i];
          px[1] += f * rgba[i + 1];
          px[2] += f * rgba[i + 2];
        }
      }
    };
    for (let y = 0; y < oh; y++) {
      const yy = y + 0.5;
      for (let x = 0; x < ow; x++) {
        const xx = x + 0.5,
          z = Hm[6] * xx + Hm[7] * yy + 1,
          ux = (Hm[0] * xx + Hm[1] * yy + Hm[2]) / z,
          uy = (Hm[3] * xx + Hm[4] * yy + Hm[5]) / z;
        const sx = ux - 0.5,
          sy = uy - 0.5,
          o = (y * ow + x) * 4;
        if (sx < -1 || sy < -1 || sx > w || sy > hh) {
          out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255;
          continue;
        }
        // quanti pixel della foto copre questo pixel (derivate dell'omografia)
        const ax = (Hm[0] - ux * Hm[6]) / z,
          ay = (Hm[3] - uy * Hm[6]) / z,
          bx = (Hm[1] - ux * Hm[7]) / z,
          by = (Hm[4] - uy * Hm[7]) / z;
        const sc = Math.max(Math.hypot(ax, ay), Math.hypot(bx, by));
        px[0] = px[1] = px[2] = 0;
        if (sc > 1.3) {
          const n = Math.min(4, Math.ceil(sc)),
            k = 1 / (n * n);
          for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
              const dx = (i + 0.5) / n - 0.5,
                dy = (j + 0.5) / n - 0.5;
              bil(sx + ax * dx + bx * dy, sy + ay * dx + by * dy, k);
            }
        } else if (sc < 0.95) cub(sx, sy);
        else bil(sx, sy, 1);
        out[o] = px[0];
        out[o + 1] = px[1];
        out[o + 2] = px[2];
        out[o + 3] = 255;
      }
    }
    return out;
  }
  function despeckle(b, w, hh) {
    const o = b.slice();
    for (let y = 1; y < hh - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (b[i]) continue;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!b[i + dy * w + dx]) n++;
        if (n <= 2) o[i] = 255;
      }
    return o;
  }

  Object.assign(sk, { region, refineQuad, homography, quadSize, warp, despeckle });
}
