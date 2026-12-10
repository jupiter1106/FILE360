/* Migliora scansioni: bordi, rette di Hough, quanto un quadrilatero è un foglio, lati veri e righe interne */
export function scanKitBordi(sk) {
  // bordi: per ogni pixel il gradiente del canale (luminanza, colore o sagoma della carta) che cambia di più; il verso si legge sulla luminanza
  function edgeMap(d, w, hh, paper) {
    const n = w * hh,
      L = new Float32Array(n),
      A = new Float32Array(n),
      B = new Float32Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const r = d[i],
        g = d[i + 1],
        b = d[i + 2];
      L[j] = 0.299 * r + 0.587 * g + 0.114 * b;
      A[j] = (r - g) * 0.8;
      B[j] = ((r + g) / 2 - b) * 0.8;
    }
    const Ls = gauss5(L, w, hh),
      As = gauss5(A, w, hh),
      Bs = gauss5(B, w, hh);
    let Ps = null;
    if (paper && paper.M) {
      const P = new Float32Array(n);
      for (let j = 0; j < n; j++) P[j] = paper.M[j] * 44;
      Ps = gauss5(P, w, hh);
    }
    const gx = new Float32Array(n),
      gy = new Float32Array(n),
      m = new Float32Array(n),
      lx = new Float32Array(n),
      ly = new Float32Array(n);
    for (let y = 1; y < hh - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        let bx = 0,
          by = 0,
          bm = -1;
        for (let ch = 0; ch < (Ps ? 4 : 3); ch++) {
          const C = ch === 0 ? Ls : ch === 1 ? As : ch === 2 ? Bs : Ps;
          const sx = C[i - w + 1] + 2 * C[i + 1] + C[i + w + 1] - (C[i - w - 1] + 2 * C[i - 1] + C[i + w - 1]);
          const sy = C[i + w - 1] + 2 * C[i + w] + C[i + w + 1] - (C[i - w - 1] + 2 * C[i - w] + C[i - w + 1]);
          const mm = sx * sx + sy * sy;
          if (ch === 0) {
            lx[i] = sx / 8;
            ly[i] = sy / 8;
          }
          if (mm > bm) {
            bm = mm;
            bx = sx;
            by = sy;
          }
        }
        gx[i] = bx / 8;
        gy[i] = by / 8;
        m[i] = Math.sqrt(bm) / 8;
      }
    // soglia relativa ai bordi più netti della foto
    const smp = [];
    for (let i = 0; i < n; i += 7) smp.push(m[i]);
    smp.sort((a, b) => a - b);
    const p99 = smp[Math.floor(smp.length * 0.99)] || 1,
      med = smp[smp.length >> 1] || 0,
      thr = Math.max(1.0, p99 * 0.035, med * 2.2); // sopra il rumore delle zone piatte
    // bordi sottili (massimi lungo il gradiente)
    const nms = new Uint8Array(n);
    for (let y = 2; y < hh - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x,
          v = m[i];
        if (v < thr) continue;
        const ax = Math.abs(gx[i]),
          ay = Math.abs(gy[i]);
        let o;
        if (ay < ax * 0.4142) o = 1;
        else if (ax < ay * 0.4142) o = w;
        else o = gx[i] > 0 === gy[i] > 0 ? w + 1 : w - 1;
        if (v >= m[i - o] && v >= m[i + o]) nms[i] = 1;
      }
    if (paper && paper.txt)
      for (let i = 0; i < n; i++)
        if (paper.txt[i]) {
          nms[i] = 0;
          m[i] = 0;
        }
    return {
      gx,
      gy,
      m,
      lx,
      ly,
      nms,
      thr,
      p99,
      w,
      h: hh,
      Ls,
      As,
      Bs,
      Ps,
      M: paper ? paper.M : null,
      ink: paper ? paper.ink : null,
      hull: paper ? paper.hull : null,
    };
  }
  function gauss5(a, w, hh) {
    const t = new Float32Array(a.length),
      o = new Float32Array(a.length);
    for (let y = 0; y < hh; y++) {
      const r = y * w;
      for (let x = 0; x < w; x++) {
        const x0 = x > 1 ? x - 2 : 0,
          x1 = x > 0 ? x - 1 : 0,
          x3 = x < w - 1 ? x + 1 : w - 1,
          x4 = x < w - 2 ? x + 2 : w - 1;
        t[r + x] = (a[r + x0] + 4 * a[r + x1] + 6 * a[r + x] + 4 * a[r + x3] + a[r + x4]) / 16;
      }
    }
    for (let y = 0; y < hh; y++) {
      const y0 = (y > 1 ? y - 2 : 0) * w,
        y1 = (y > 0 ? y - 1 : 0) * w,
        y3 = (y < hh - 1 ? y + 1 : hh - 1) * w,
        y4 = (y < hh - 2 ? y + 2 : hh - 1) * w,
        r = y * w;
      for (let x = 0; x < w; x++) o[r + x] = (t[y0 + x] + 4 * t[y1 + x] + 6 * t[r + x] + 4 * t[y3 + x] + t[y4 + x]) / 16;
    }
    return o;
  }
  // rette dei bordi: Hough (θ ogni grado su tutto il giro, ρ ogni pixel). Il verso conta: la normale punta verso il
  // lato più chiaro, così il bordo di un foglio (sempre lo stesso verso) non si confonde con righe e quadretti
  // (versi alterni). Ogni pixel vota solo vicino alla direzione del suo gradiente.
  function houghLines(E, w, hh) {
    const T = 360,
      diag = Math.ceil(Math.hypot(w, hh)),
      R = 2 * diag + 1,
      acc = new Float32Array(T * R);
    const cs = new Float32Array(T),
      sn = new Float32Array(T);
    for (let t = 0; t < T; t++) {
      cs[t] = Math.cos((t * 2 * Math.PI) / T);
      sn[t] = Math.sin((t * 2 * Math.PI) / T);
    }
    for (let y = 2; y < hh - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        if (!E.nms[i]) continue;
        const gx = E.gx[i],
          gy = E.gy[i];
        let a = Math.atan2(gy, gx);
        if (a < 0) a += 2 * Math.PI;
        const t0 = Math.round((a / (2 * Math.PI)) * T);
        for (let dt = -3; dt <= 3; dt++) {
          const t = (((t0 + dt) % T) + T) % T;
          acc[t * R + Math.round(x * cs[t] + y * sn[t]) + diag] += 1 - Math.abs(dt) * 0.12;
        }
      }
    const minV = Math.max(10, Math.min(w, hh) * 0.05),
      peaks = [];
    for (let t = 0; t < T; t++)
      for (let r = 1; r < R - 1; r++) {
        const v = acc[t * R + r];
        if (v >= minV && v >= acc[t * R + r - 1] && v >= acc[t * R + r + 1]) peaks.push([v, t, r - diag]);
      }
    peaks.sort((a, b) => b[0] - a[0]);
    const out = [],
      rr = Math.max(5, diag * 0.012);
    const near = (a, b) => {
      let dt = Math.abs(a[1] - b[1]);
      if (dt > T / 2) dt = T - dt;
      return dt <= 4 && Math.abs(a[2] - b[2]) <= rr;
    };
    for (const p of peaks) {
      if (out.length >= 90) break;
      if (out.some(q => near(q, p))) continue;
      out.push(p);
    }
    // conta il tratto continuo più lungo con lo stesso verso: il bordo di un foglio è un tratto lungo, le righe di una
    // tovaglia o di una tabella sono tanti tratti corti
    const md = Math.min(w, hh);
    const ranked = out
      .map(([v, t, r]) => {
        const c = cs[t],
          s2 = sn[t],
          ux = -s2,
          uy = c,
          x0 = c * r,
          y0 = s2 * r;
        let best = 0,
          tot = 0,
          run = 0,
          gap = 0;
        for (let k = -diag; k <= diag; k++) {
          const px = x0 + ux * k,
            py = y0 + uy * k;
          if (px < 2 || py < 2 || px > w - 3 || py > hh - 3) {
            if (run) {
              best = Math.max(best, run);
              if (run > md * 0.08) tot += run;
            }
            run = 0;
            gap = 0;
            continue;
          }
          let ok = false;
          for (let o = -1; o <= 1 && !ok; o++) {
            const i = Math.round(py + o * s2) * w + Math.round(px + o * c),
              mm = E.m[i];
            if (mm < E.thr) continue;
            if (E.gx[i] * c + E.gy[i] * s2 > 0.9 * mm) ok = true;
          }
          if (ok) {
            run += 1 + gap;
            gap = 0;
          } else if (run && gap < 4) gap++;
          else {
            if (run) {
              best = Math.max(best, run);
              if (run > md * 0.08) tot += run;
            }
            run = 0;
            gap = 0;
          }
        }
        if (run) {
          best = Math.max(best, run);
          if (run > md * 0.08) tot += run;
        }
        return { c, s: s2, r, th: ((t * 2 * Math.PI) / T) % Math.PI, v, run: best, rank: best + 0.3 * tot };
      })
      .filter(l => l.run >= md * 0.07);
    ranked.sort((a, b) => b.rank - a.rank);
    return ranked.slice(0, 40);
  }
  function intersect(a, b) {
    const det = a.c * b.s - a.s * b.c;
    if (Math.abs(det) < 1e-9) return null;
    return [(a.r * b.s - a.s * b.r) / det, (a.c * b.r - a.r * b.c) / det];
  }
  function quadsFromLines(lines, w, hh, out, wide) {
    const L = lines.concat([
      { c: 1, s: 0, r: 0, th: 0, edge: 1 },
      { c: 1, s: 0, r: w - 1, th: 0, edge: 1 },
      { c: 0, s: 1, r: 0, th: Math.PI / 2, edge: 1 },
      { c: 0, s: 1, r: hh - 1, th: Math.PI / 2, edge: 1 },
    ]);
    const md = Math.min(w, hh),
      cxm = w / 2,
      cym = hh / 2,
      ang = (a, b) => {
        const d = Math.abs(a - b) % Math.PI;
        return Math.min(d, Math.PI - d);
      };
    const pairs = [];
    for (let i = 0; i < L.length; i++)
      for (let j = i + 1; j < L.length; j++) {
        const a = L[i],
          b = L[j];
        if (a.edge && b.edge && !(wide && a.c === b.c)) continue;
        if (ang(a.th, b.th) > 0.62) continue;
        const p = intersect(a, b);
        if (p && p[0] > -0.3 * w && p[0] < 1.3 * w && p[1] > -0.3 * hh && p[1] < 1.3 * hh) continue;
        // distanza tra le due rette, misurata dal punto della prima più vicino al centro
        const f = cxm * a.c + cym * a.s - a.r,
          px = cxm - f * a.c,
          py = cym - f * a.s;
        if (Math.abs(px * b.c + py * b.s - b.r) < md * 0.08) continue;
        let pol = 0;
        if (!a.edge && !b.edge) {
          const qx = px - (px * b.c + py * b.s - b.r) * b.c,
            qy = py - (px * b.c + py * b.s - b.r) * b.s; // punto di b davanti a quello di a
          const ta = Math.sign((qx - px) * a.c + (qy - py) * a.s),
            tb = Math.sign((px - qx) * b.c + (py - qy) * b.s);
          pol = ta === tb ? ta : 0;
        }
        let th = Math.atan2(a.s + (a.c * b.c + a.s * b.s >= 0 ? b.s : -b.s), a.c + (a.c * b.c + a.s * b.s >= 0 ? b.c : -b.c));
        if (th < 0) th += Math.PI;
        pairs.push({ a, b, th, pol, edges: (a.edge ? 1 : 0) + (b.edge ? 1 : 0) });
      }
    for (let i = 0; i < pairs.length; i++)
      for (let j = i + 1; j < pairs.length; j++) {
        const P = pairs[i],
          Q = pairs[j];
        if (P.edges + Q.edges > (wide ? 4 : 2)) continue;
        if (ang(P.th, Q.th) < 0.7) continue;
        if (P.pol && Q.pol && P.pol !== Q.pol) continue;
        if (P.a === Q.a || P.a === Q.b || P.b === Q.a || P.b === Q.b) continue;
        const q = [intersect(P.a, Q.a), intersect(P.a, Q.b), intersect(P.b, Q.b), intersect(P.b, Q.a)];
        if (q.some(p => !p)) continue;
        out.push(q);
      }
  }
  function inQuad(q, x, y) {
    let sg = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i],
        b = q[(i + 1) % 4],
        c = Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
      if (c && sg && c !== sg) return false;
      sg = sg || c;
    }
    return true;
  }
  function orderQuad(q) {
    const cxm = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4,
      cym = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cym, a[0] - cxm) - Math.atan2(b[1] - cym, b[0] - cxm));
    let k = 0;
    for (let i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[k][0] + s[k][1]) k = i;
    return [s[k], s[(k + 1) % 4], s[(k + 2) % 4], s[(k + 3) % 4]];
  }
  // quanto il quadrilatero è un foglio: bordo lungo i lati (direzione e verso coerenti), forma plausibile
  function scoreQuad(q0, E, w, hh, dbg) {
    const q = orderQuad(q0),
      A = sk.area(q),
      af = A / (w * hh);
    if (af < 0.03 || (af > 0.995 && !E.M)) return 0;
    for (const [x, y] of q) if (x < -0.25 * w || x > 1.25 * w || y < -0.25 * hh || y > 1.25 * hh) return 0;
    let sgn = 0,
      lens = [];
    for (let i = 0; i < 4; i++) {
      const a = q[(i + 3) % 4],
        b = q[i],
        c = q[(i + 1) % 4];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (sgn && Math.sign(cr) !== sgn) return 0;
      sgn = Math.sign(cr);
      const v1 = [a[0] - b[0], a[1] - b[1]],
        v2 = [c[0] - b[0], c[1] - b[1]],
        cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
      if (Math.abs(cos) > 0.62) return 0;
      lens.push(Math.hypot(c[0] - b[0], c[1] - b[1]));
    }
    if (Math.min(...lens) < Math.min(w, hh) * 0.08) return 0;
    if (Math.max(lens[0], lens[2]) / Math.min(lens[0], lens[2]) > 2.6 || Math.max(lens[1], lens[3]) / Math.min(lens[1], lens[3]) > 2.6) return 0;
    // il foglio contiene il suo testo: un «bordo» che taglia le righe è un'ombra o una piega, non un bordo
    let inkF = 1;
    if (E.ink && E.ink.length) {
      const gx0 = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4,
        gy0 = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
      let ins = 0;
      for (const pt of E.ink) if (inQuad(q, pt[0] * 0.985 + gx0 * 0.015, pt[1] * 0.985 + gy0 * 0.015)) ins++;
      inkF = ins / E.ink.length;
      if (inkF < 0.97) return 0;
      if (E.hull) for (const pt of E.hull) if (!inQuad(q, pt[0] * 0.99 + gx0 * 0.01, pt[1] * 0.99 + gy0 * 0.01)) return 0;
    }
    const cxm = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4,
      cym = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const sc = [],
      brighter = [],
      ends = [],
      edgeSide = [],
      bands = [];
    for (let s = 0; s < 4; s++) {
      const a = q[s],
        b = q[(s + 1) % 4];
      const onEdge =
        (Math.abs(a[0]) < 2 && Math.abs(b[0]) < 2) ||
        (Math.abs(a[0] - w + 1) < 2 && Math.abs(b[0] - w + 1) < 2) ||
        (Math.abs(a[1]) < 2 && Math.abs(b[1]) < 2) ||
        (Math.abs(a[1] - hh + 1) < 2 && Math.abs(b[1] - hh + 1) < 2);
      edgeSide.push(onEdge);
      if (onEdge) {
        sc.push(0);
        ends.push([0, 0]);
        continue;
      }
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let nx = -(b[1] - a[1]) / len,
        ny = (b[0] - a[0]) / len;
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2;
      if ((mx - cxm) * nx + (my - cym) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const N = Math.max(12, Math.min(60, Math.round(len / 3)));
      let hits = 0,
        sg = 0,
        cnt = 0,
        h0 = 0,
        n0 = 0,
        h1 = 0,
        n1 = 0;
      for (let j = 0; j < N; j++) {
        const t = 0.06 + (0.88 * j) / (N - 1),
          px = a[0] + (b[0] - a[0]) * t,
          py = a[1] + (b[1] - a[1]) * t;
        let best = 0,
          bsg = 0;
        for (let o = -2; o <= 2; o++) {
          const xx = Math.round(px + o * nx),
            yy = Math.round(py + o * ny);
          if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= hh - 1) continue;
          const i = yy * w + xx,
            mm = E.m[i];
          if (mm < E.thr || mm <= best) continue;
          if (Math.abs(E.gx[i] * nx + E.gy[i] * ny) < 0.8 * mm) continue;
          best = mm;
          bsg = Math.sign(E.gx[i] * nx + E.gy[i] * ny);
        }
        if (px < 1 || py < 1 || px > w - 2 || py > hh - 2) continue;
        cnt++;
        if (best > 0) {
          hits++;
          sg += bsg;
        }
      }
      // le estremità vere (fino all'angolo): servono a capire se il foglio arriva davvero al bordo della foto
      for (let j = 0; j < 20; j++) {
        const t = j < 10 ? 0.005 + j * 0.012 : 0.995 - (j - 10) * 0.012,
          px = a[0] + (b[0] - a[0]) * t,
          py = a[1] + (b[1] - a[1]) * t;
        if (px < 2 || py < 2 || px > w - 3 || py > hh - 3) continue;
        let ok = false;
        for (let o = -2; o <= 2 && !ok; o++) {
          const i = Math.round(py + o * ny) * w + Math.round(px + o * nx),
            mm = E.m[i];
          if (mm >= E.thr && Math.abs(E.gx[i] * nx + E.gy[i] * ny) >= 0.8 * mm) ok = true;
        }
        if (j < 10) {
          n0++;
          if (ok) h0++;
        } else {
          n1++;
          if (ok) h1++;
        }
      }
      // un lato quasi tutto fuori dalla foto non dice nulla
      const sup = cnt >= N * 0.35 ? hits / cnt : 0,
        cons = hits ? Math.abs(sg) / hits : 0;
      // le estremità: se escono dalla foto vale il resto del lato
      ends.push([n0 >= 3 ? h0 / n0 : sup, n1 >= 3 ? h1 / n1 : sup]);
      const off = Math.max(3, Math.min(w, hh) * 0.008),
        band = o => {
          const v = [[], [], [], []];
          for (let j = 0; j < 12; j++) {
            const t = 0.15 + (0.7 * j) / 11,
              xx = Math.round(a[0] + (b[0] - a[0]) * t + o * nx),
              yy = Math.round(a[1] + (b[1] - a[1]) * t + o * ny);
            if (xx < 0 || yy < 0 || xx >= w || yy >= hh) continue;
            const i = yy * w + xx;
            v[0].push(E.Ls[i]);
            v[1].push(E.As[i]);
            v[2].push(E.Bs[i]);
            v[3].push(E.Ps ? E.Ps[i] : 0);
          }
          return v[0].length ? v.map(z => z.sort((x, y) => x - y)[z.length >> 1]) : null;
        };
      bands.push([band(-off), band(off)]);

      // un bordo vero separa due superfici diverse; una riga stampata (riquadri, tabelle) ha la stessa carta ai due lati
      const bi = bands[bands.length - 1],
        step = bi[0] && bi[1] ? Math.hypot(bi[0][0] - bi[1][0], bi[0][1] - bi[1][1], bi[0][2] - bi[1][2], (bi[0][3] - bi[1][3]) * 0.5) : 20;
      // un lato vero ha il bordo fino a entrambi gli angoli (un lato allungato oltre il foglio no)
      const e = ends[ends.length - 1],
        endF = 0.55 + 0.45 * Math.min(1, Math.min(e[0], e[1]) / 0.6);
      sc.push(sup * (0.55 + 0.45 * cons) * Math.min(1, 0.25 + step / 16) * endF);
      brighter.push(sg < 0 ? 1 : 0);
    }
    // un lato sul bordo della foto vale se il foglio esce davvero dall'inquadratura: i lati vicini arrivano fin lì con il bordo
    for (let s = 0; s < 4; s++)
      if (edgeSide[s]) {
        const pv = (s + 3) % 4,
          nx2 = (s + 1) % 4;
        if (E.M) {
          // con la sagoma della carta: quanta parte di quel bordo della foto è carta
          const a = q[s],
            b = q[(s + 1) % 4];
          let on = 0,
            tot = 0;
          for (let j = 0; j < 40; j++) {
            const t = 0.04 + (0.92 * j) / 39,
              xx = Math.min(w - 3, Math.max(2, Math.round(a[0] + (b[0] - a[0]) * t))),
              yy = Math.min(hh - 3, Math.max(2, Math.round(a[1] + (b[1] - a[1]) * t)));
            tot++;
            on += E.M[yy * w + xx];
          }
          sc[s] = 0.45 * (on / tot) ** 2;
        } else sc[s] = edgeSide[pv] || edgeSide[nx2] ? 0 : 0.7 * Math.min(ends[pv][1], ends[nx2][0]);
      }
    const mean = sc.reduce((s, v) => s + v, 0) / 4,
      mn = Math.min(...sc);
    if (dbg) {
      dbg.sc = sc.slice();
      dbg.bands = bands;
    }
    let S = 0.5 * mean + 0.5 * mn;
    S *= 0.82 + 0.18 * Math.min(1, Math.sqrt(af / 0.5));
    if (brighter.length >= 3 && brighter.reduce((s, v) => s + v, 0) >= brighter.length - 0) S *= 1.04;
    // lungo tutti i lati, appena dentro c'è la stessa carta (e di solito appena fuori lo stesso piano)
    const spread = k => {
      const v = bands.map(b => b[k]).filter(Boolean);
      let m = 0;
      for (let i = 0; i < v.length; i++)
        for (let j = i + 1; j < v.length; j++) m = Math.max(m, Math.hypot(v[i][0] - v[j][0], v[i][1] - v[j][1], v[i][2] - v[j][2]));
      return m;
    };
    const inPaper = E.M && bands.every(bb => !bb[0] || bb[0][3] > 30);
    if (!inPaper) S /= 1 + Math.max(0, spread(0) - 40) / 120 + Math.max(0, spread(1) - 35) / 100;
    S *= 0.55 + 0.45 * Math.min(1, (inkF - 0.97) / 0.025);
    // lati sul bordo della foto: possibili (foglio tagliato), ma meno probabili di quattro bordi veri
    const nb = edgeSide.filter(Boolean).length;
    if (E.M) S *= 0.97 ** nb;
    else if (nb === 1) S *= 0.95;
    else if (nb >= 2) S *= 0.8;
    if (dbg) dbg.nb = nb;
    // il documento di solito è al centro della foto
    if (inQuad(q, w / 2, hh / 2)) S *= 1.06;
    return S;
  }
  /* ---------- un lato è davvero il bordo del foglio? ----------
     A un angolo vero i due bordi si fermano (una «L»). Se invece i due lati vicini proseguono dritti oltre l'angolo
     (una «T»), il lato in mezzo non è il bordo: è una riga dentro il foglio — una fascia scura d'intestazione, il
     margine di una foto, la linea di un'ombra. Allora il foglio si allunga fin dove i due bordi finiscono davvero. */
  // quanto prosegue il bordo oltre «p» nella direzione (dx, dy): px di bordo con la normale (nx, ny) e lo stesso verso
  function edgeRun(E, w, hh, p, dx, dy, nx, ny, pol, maxLen) {
    let last = 0,
      gap = 0,
      hits = 0;
    for (let k = 3; k <= maxLen; k++) {
      const px = p[0] + dx * k,
        py = p[1] + dy * k;
      if (px < 2 || py < 2 || px > w - 3 || py > hh - 3) return { len: last, hits, border: last >= k - 6, at: k };
      let ok = false;
      for (let o = -2; o <= 2 && !ok; o++) {
        const i = Math.round(py + o * ny) * w + Math.round(px + o * nx),
          mm = E.m[i];
        if (mm < E.thr) continue;
        const dp = E.gx[i] * nx + E.gy[i] * ny;
        if (Math.abs(dp) >= 0.8 * mm && (!pol || Math.sign(dp) === pol)) ok = true;
      }
      if (ok) {
        last = k;
        gap = 0;
        hits++;
      } else if (++gap > 5) break;
    }
    return { len: last, hits, border: false, at: last };
  }
  // quanta parte del segmento a→b ha un bordo sotto (direzione giusta) e con che verso prevalente
  function sideSupport(E, w, hh, a, b) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 4) return { sup: 0, pol: 0 };
    const nx = -(b[1] - a[1]) / len,
      ny = (b[0] - a[0]) / len,
      N = Math.max(10, Math.min(80, Math.round(len / 3)));
    let hits = 0,
      cnt = 0,
      sg = 0;
    for (let j = 0; j < N; j++) {
      const t = 0.05 + (0.9 * j) / (N - 1),
        px = a[0] + (b[0] - a[0]) * t,
        py = a[1] + (b[1] - a[1]) * t;
      if (px < 2 || py < 2 || px > w - 3 || py > hh - 3) continue;
      cnt++;
      let best = 0,
        bs = 0;
      for (let o = -2; o <= 2; o++) {
        const i = Math.round(py + o * ny) * w + Math.round(px + o * nx),
          mm = E.m[i];
        if (mm < E.thr || mm <= best) continue;
        const dp = E.gx[i] * nx + E.gy[i] * ny;
        if (Math.abs(dp) < 0.8 * mm) continue;
        best = mm;
        bs = Math.sign(dp);
      }
      if (best) {
        hits++;
        sg += bs;
      }
    }
    return { sup: cnt ? hits / cnt : 0, pol: Math.sign(sg), cons: hits ? Math.abs(sg) / hits : 0, seen: cnt / N, nx, ny };
  }
  // quattro bordi veri che si fermano agli angoli: ogni lato ha il bordo sotto, sempre con lo stesso verso (un gradino,
  // non una riga stampata, che ha due versi), e i lati vicini non proseguono oltre l'angolo
  function closedSheet(q, E, w, hh) {
    const md = Math.min(w, hh),
      minRun = Math.max(8, md * 0.03),
      diag = Math.hypot(w, hh),
      S = [];
    for (let s = 0; s < 4; s++) {
      const a = q[s],
        b = q[(s + 1) % 4];
      if ([a, b].every(p => p[0] < 2 || p[0] > w - 3) || [a, b].every(p => p[1] < 2 || p[1] > hh - 3)) return false;
      const ss = sideSupport(E, w, hh, a, b);
      if (ss.sup < 0.7 || ss.cons < 0.85) return false;
      S.push(ss);
    }
    for (let s = 0; s < 4; s++) {
      const a = q[s],
        b = q[(s + 1) % 4],
        p = q[(s + 3) % 4],
        n = q[(s + 2) % 4];
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]),
        lb = Math.hypot(b[0] - n[0], b[1] - n[1]);
      const ra = edgeRun(E, w, hh, a, (a[0] - p[0]) / la, (a[1] - p[1]) / la, S[(s + 3) % 4].nx, S[(s + 3) % 4].ny, 0, diag),
        rb = edgeRun(E, w, hh, b, (b[0] - n[0]) / lb, (b[1] - n[1]) / lb, S[(s + 1) % 4].nx, S[(s + 1) % 4].ny, 0, diag);
      if (ra.len >= minRun && rb.len >= minRun && ra.hits >= ra.len * 0.7 && rb.hits >= rb.len * 0.7) return false;
    }
    return true;
  }
  function extendQuad(q0, E, w, hh, lines, dbg) {
    let q = orderQuad(q0).map(p => p.slice());
    const md = Math.min(w, hh),
      minRun = Math.max(8, md * 0.03),
      diag = Math.hypot(w, hh);
    const borders = [
      { c: 1, s: 0, r: 0, edge: 1 },
      { c: 1, s: 0, r: w - 1, edge: 1 },
      { c: 0, s: 1, r: 0, edge: 1 },
      { c: 0, s: 1, r: hh - 1, edge: 1 },
    ];
    const convex = t => {
      let sg = 0;
      for (let i = 0; i < 4; i++) {
        const a = t[(i + 3) % 4],
          b = t[i],
          c = t[(i + 1) % 4],
          cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        if (sg && Math.sign(cr) !== sg) return false;
        sg = Math.sign(cr);
      }
      return true;
    };
    let ext = 0;
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (let s = 0; s < 4; s++) {
        const a = q[s],
          b = q[(s + 1) % 4],
          p = q[(s + 3) % 4],
          n = q[(s + 2) % 4];
        const la = Math.hypot(a[0] - p[0], a[1] - p[1]),
          lb = Math.hypot(b[0] - n[0], b[1] - n[1]);
        if (la < 4 || lb < 4) continue;
        const da = [(a[0] - p[0]) / la, (a[1] - p[1]) / la],
          db = [(b[0] - n[0]) / lb, (b[1] - n[1]) / lb];
        const sa = sideSupport(E, w, hh, p, a),
          sb = sideSupport(E, w, hh, n, b);
        if (sa.sup < 0.5 || sb.sup < 0.5) continue;
        // oltre l'angolo il verso può cambiare (una fascia scura su un piano chiaro): conta che il bordo prosegua dritto
        const ra = edgeRun(E, w, hh, a, da[0], da[1], sa.nx, sa.ny, 0, diag),
          rb = edgeRun(E, w, hh, b, db[0], db[1], sb.nx, sb.ny, 0, diag);
        if (ra.len < minRun || rb.len < minRun) continue;
        // il tratto in più dev'essere bordo vero, non due punti lontani
        if (ra.hits < ra.len * 0.7 || rb.hits < rb.len * 0.7) continue;
        const a2 = [a[0] + da[0] * ra.len, a[1] + da[1] * ra.len],
          b2 = [b[0] + db[0] * rb.len, b[1] + db[1] * rb.len];
        const sl = Math.hypot(b[0] - a[0], b[1] - a[1]),
          ux = (b[0] - a[0]) / sl,
          uy = (b[1] - a[1]) / sl;
        // il nuovo lato: la retta (tra quelle trovate, o un bordo della foto) più vicina ai due punti dove i bordi finiscono
        let L = null,
          bd = Math.max(6, md * 0.02);
        for (const c of lines.concat(borders)) {
          if (Math.abs(ux * c.c + uy * c.s) > 0.45) continue;
          if (c.edge && !(ra.border && rb.border)) continue;
          const d = Math.max(Math.abs(a2[0] * c.c + a2[1] * c.s - c.r), Math.abs(b2[0] * c.c + b2[1] * c.s - c.r));
          if (d < bd) {
            bd = d;
            L = c;
          }
        }
        if (!L) {
          const l2 = Math.hypot(b2[0] - a2[0], b2[1] - a2[1]);
          if (l2 < 4) continue;
          const c = -(b2[1] - a2[1]) / l2,
            s2 = (b2[0] - a2[0]) / l2;
          L = { c, s: s2, r: a2[0] * c + a2[1] * s2 };
        }
        const toL = (u, v) => {
          const l = Math.hypot(v[0] - u[0], v[1] - u[1]),
            c = -(v[1] - u[1]) / l,
            s2 = (v[0] - u[0]) / l;
          return { c, s: s2, r: u[0] * c + u[1] * s2 };
        };
        const na = intersect(toL(p, a), L),
          nb = intersect(toL(n, b), L);
        if (!na || !nb) continue;
        if (Math.hypot(na[0] - a[0], na[1] - a[1]) < minRun * 0.8 || Math.hypot(nb[0] - b[0], nb[1] - b[1]) < minRun * 0.8) continue;
        const t = q.map(x => x.slice());
        t[s] = na;
        t[(s + 1) % 4] = nb;
        if (!convex(t)) continue;
        if (!L.edge) {
          const ss = sideSupport(E, w, hh, na, nb);
          if (ss.sup < 0.4) continue;
        }
        q = t;
        changed = true;
        ext++;
      }
      if (!changed) break;
    }
    if (dbg) dbg.ext = ext;
    return q;
  }

  Object.assign(sk, { edgeMap, houghLines, intersect, quadsFromLines, inQuad, orderQuad, scoreQuad, edgeRun, sideSupport, closedSheet, extendQuad });
}
