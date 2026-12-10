/* Analisi della pagina per l'OCR: curvatura delle righe vicino alla rilegatura */
export function layoutDewarp() {
  const median = a => {
    if (!a.length) return 0;
    const t = Float64Array.from(a).sort();
    return t[t.length >> 1];
  };
  /* pendenze locali: una per catena orizzontale lunga abbastanza (≥4 lettere, ≥3 corpi di lunghezza) */
  function slopes(groups, s) {
    const out = [];
    // solo righe stampate regolari (linea di base netta, corpo vicino a quello della pagina): via scrittura a mano, timbri, firme
    const sizes = groups.filter(gp => !gp.vert && gp.f && gp.f.n >= 4).map(gp => gp.f.sizePt),
      ms = median(sizes) || 8;
    for (const gp of groups) {
      if (gp.vert || gp.ccs.length < 4) continue;
      if (gp.f && (gp.f.base < 0.7 || gp.f.sizePt > ms * 1.6 || gp.f.sizePt < ms * 0.6 || (gp.cls && gp.cls !== 'print'))) continue;
      const hs = gp.ccs.map(q => q.h),
        mh = median(hs);
      if (mh < 3 * s * 0.5 || mh > 30 * s) continue;
      const big = gp.ccs
        .filter(q => q.h > mh * 0.6 && q.h < mh * 1.6)
        .map(q => [(q.x0 + q.x1) / 2, q.y1])
        .sort((a, b) => a[0] - b[0]);
      if (big.length < 4 || big[big.length - 1][0] - big[0][0] < 3 * mh) continue;
      // pendenze locali lungo la riga (finestre di ~12 lettere, passo 6): una riga incurvata ha pendenze diverse lungo x
      const win = 12,
        step = 6;
      for (let a = 0; a < big.length; a += step) {
        const part = big.slice(a, Math.min(big.length, a + win));
        if (part.length < 4 || (a > 0 && part.length < win / 2)) continue;
        if (part[part.length - 1][0] - part[0][0] < 2 * mh) continue;
        const sl = [];
        for (let i = 0; i < part.length; i++)
          for (let j = i + 1; j < Math.min(part.length, i + 8); j++) {
            const dx = part[j][0] - part[i][0];
            if (dx > mh) sl.push((part[j][1] - part[i][1]) / dx);
          }
        if (sl.length < 3) continue;
        const m = median(sl);
        if (Math.abs(m) > 0.25) continue;
        out.push({ x: median(part.map(p => p[0])), y: median(part.map(p => p[1])), slope: m, w: part.length });
        if (a + win >= big.length) break;
      }
    }
    return out;
  }
  /* campo dy su una griglia GX×GY; restituisce anche la misura della curvatura (pt) per decidere se serve */
  function field(sl, W, H, s, o = {}) {
    const GX = o.gx ?? 24,
      GY = o.gy ?? 16,
      cw = W / GX,
      ch = H / GY;
    const cell = Array.from({ length: GX * GY }, () => []);
    for (const p of sl) {
      const i = Math.min(GY - 1, Math.floor(p.y / ch)) * GX + Math.min(GX - 1, Math.floor(p.x / cw));
      for (let k = 0; k < p.w; k++) cell[i].push(p.slope);
    }
    const S = new Float32Array(GX * GY),
      ok = new Uint8Array(GX * GY);
    for (let i = 0; i < GX * GY; i++)
      if (cell[i].length >= 4) {
        S[i] = median(cell[i]);
        ok[i] = 1;
      }
    const filled = ok.reduce((a, b) => a + b, 0);
    if (filled < GX * GY * 0.15) return null;
    // buchi: lungo le colonne (fra le righe di testo vicine), poi lungo le righe della griglia, poi 0
    for (let pass = 0; pass < 2; pass++)
      for (let x = 0; x < GX; x++)
        for (let y = 0; y < GY; y++) {
          const i = y * GX + x;
          if (ok[i]) continue;
          let a = -1,
            b = -1;
          for (let t = y - 1; t >= 0; t--)
            if (ok[t * GX + x]) {
              a = t;
              break;
            }
          for (let t = y + 1; t < GY; t++)
            if (ok[t * GX + x]) {
              b = t;
              break;
            }
          if (pass === 0 && a >= 0 && b >= 0) {
            S[i] = S[a * GX + x] + ((S[b * GX + x] - S[a * GX + x]) * (y - a)) / (b - a);
            ok[i] = 2;
          } else if (pass === 1) {
            let l = -1,
              r = -1;
            for (let t = x - 1; t >= 0; t--)
              if (ok[y * GX + t]) {
                l = t;
                break;
              }
            for (let t = x + 1; t < GX; t++)
              if (ok[y * GX + t]) {
                r = t;
                break;
              }
            S[i] =
              l >= 0 && r >= 0
                ? S[y * GX + l] + ((S[y * GX + r] - S[y * GX + l]) * (x - l)) / (r - l)
                : l >= 0
                  ? S[y * GX + l]
                  : r >= 0
                    ? S[y * GX + r]
                    : a >= 0
                      ? S[a * GX + x]
                      : b >= 0
                        ? S[b * GX + x]
                        : 0;
            ok[i] = 3;
          }
        }
    // liscio 3x3 (due volte)
    let F = S;
    for (let rep = 0; rep < 2; rep++) {
      const N = new Float32Array(GX * GY);
      for (let y = 0; y < GY; y++)
        for (let x = 0; x < GX; x++) {
          let t = 0,
            n = 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx,
                yy = y + dy;
              if (xx < 0 || yy < 0 || xx >= GX || yy >= GY) continue;
              t += F[yy * GX + xx];
              n++;
            }
          N[y * GX + x] = t / n;
        }
      F = N;
    }
    // si toglie la pendenza media di ogni riga della griglia? No: il raddrizzamento globale l'ha già tolta; il resto è curvatura.
    // integrale lungo x partendo dal lato più piatto (meno pendenza media): lì dy = 0
    const flatL =
      F.filter((_, i) => i % GX < GX / 2).reduce((a, v) => a + Math.abs(v), 0) <= F.filter((_, i) => i % GX >= GX / 2).reduce((a, v) => a + Math.abs(v), 0);
    const D = new Float32Array((GX + 1) * GY); // dy ai bordi delle celle
    for (let y = 0; y < GY; y++) {
      if (flatL) {
        D[y * (GX + 1)] = 0;
        for (let x = 0; x < GX; x++) D[y * (GX + 1) + x + 1] = D[y * (GX + 1) + x] + F[y * GX + x] * cw;
      } else {
        D[y * (GX + 1) + GX] = 0;
        for (let x = GX - 1; x >= 0; x--) D[y * (GX + 1) + x] = D[y * (GX + 1) + x + 1] - F[y * GX + x] * cw;
      }
    }
    // curvatura: per ogni riga della griglia, escursione di dy togliendo la parte lineare (che è solo inclinazione)
    let curl = 0;
    for (let y = 0; y < GY; y++) {
      const a = D[y * (GX + 1)],
        b = D[y * (GX + 1) + GX];
      for (let x = 0; x <= GX; x++) curl = Math.max(curl, Math.abs(D[y * (GX + 1) + x] - (a + ((b - a) * x) / GX)));
    }
    return { GX, GY, cw, ch, D, curl: curl / s, filled: filled / (GX * GY) };
  }
  /* ricampionamento: out(x,y) = in(x, y + dy(x,y)) con interpolazione bilineare (dy bilineare sulla griglia) */
  function apply(img, F) {
    const { w: W, h: H, g } = img,
      out = new Uint8ClampedArray(W * H),
      { GX, GY, cw, ch, D } = F;
    const dyAt = (x, y) => {
      const fx = Math.min(GX - 0.001, Math.max(0, x / cw)),
        gy = Math.min(GY - 1.001, Math.max(0, y / ch - 0.5));
      const x0 = Math.floor(fx),
        y0 = Math.floor(gy),
        tx = fx - x0,
        ty = gy - y0;
      const v = (r, c) => D[r * (GX + 1) + c];
      return (v(y0, x0) * (1 - tx) + v(y0, x0 + 1) * tx) * (1 - ty) + (v(y0 + 1, x0) * (1 - tx) + v(y0 + 1, x0 + 1) * tx) * ty;
    };
    // dy costante a blocchi di 8 righe (calcolato all'inizio del blocco); si scorre per righe (memoria contigua: veloce)
    const row = new Float32Array(W);
    for (let yb = 0; yb < H; yb += 8) {
      for (let x = 0; x < W; x++) row[x] = dyAt(x, yb);
      for (let y = yb; y < Math.min(H, yb + 8); y++) {
        const o = y * W;
        for (let x = 0; x < W; x++) {
          const sy = y + row[x],
            y0 = Math.floor(sy),
            t = sy - y0;
          out[o + x] = y0 < 0 || y0 >= H - 1 ? 255 : g[y0 * W + x] * (1 - t) + g[(y0 + 1) * W + x] * t;
        }
      }
    }
    return { w: W, h: H, g: out };
  }
  // nettezza delle righe: per 8 strisce verticali, somma dei quadrati dell'inchiostro per riga (come la stima dell'inclinazione)
  function sharp(img) {
    const { w: W, h: H, g } = img,
      K = 8,
      sw = Math.floor(W / K);
    let tot = 0;
    for (let k = 0; k < K; k++) {
      let sc = 0,
        sum = 0;
      for (let y = 0; y < H; y += 2) {
        let n = 0;
        const o = y * W + k * sw;
        for (let x = 0; x < sw; x += 2) if (g[o + x] < 140) n++;
        sc += n * n;
        sum += n;
      }
      tot += sum ? sc / sum : 0;
    }
    return tot;
  }
  /* tutto: decide da sé (curvatura ≥ minCurl punti e griglia abbastanza piena) */
  function dewarp(img, groups, s, o = {}) {
    const sl = slopes(groups, s),
      F = field(sl, img.w, img.h, s, o);
    if (!F) return { img, applied: false, why: 'poche righe', n: sl.length };
    if (F.curl < (o.minCurl ?? 3)) return { img, applied: false, why: 'righe dritte', curl: F.curl, n: sl.length };
    // controllo: le righe devono diventare più nette (profilo orizzontale per strisce verticali più «a picchi»), altrimenti niente
    const out = apply(img, F),
      a = sharp(img),
      b = sharp(out);
    if (b < a * (o.minGain ?? 1.03)) return { img, applied: false, why: 'nessun guadagno', curl: F.curl, gain: b / a, n: sl.length };
    return { img: out, applied: true, F, curl: F.curl, gain: b / a, n: sl.length, filled: F.filled };
  }
  return { slopes, field, apply, dewarp, sharp };
}
