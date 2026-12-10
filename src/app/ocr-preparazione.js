/* =====================================================================
   file360 — preparazione delle pagine per l'OCR (OCRPrep)
   Solo calcoli su immagini: gira nella pagina e, con lo stesso testo (makeOCRPrep.toString()), nei worker.
   Non importa nulla: altri moduli lo usano già mentre si caricano.
   ===================================================================== */
/* =====================================================================
   Pre-elaborazione delle scansioni per l'OCR
   illuminazione uniforme · contrasto · raddrizzamento · orientamento · binarizzazione adattiva
   ===================================================================== */
export function makeOCRPrep() {
  // nella pagina un <canvas>, in un worker un OffscreenCanvas (stessi pixel)
  const newCanvas = (w, hh) => {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = hh;
      return c;
    }
    return new OffscreenCanvas(w, hh);
  };
  /* affine 2D: [a b c d e f] → x' = a x + c y + e ; y' = b x + d y + f */
  const mul = (m, n) => [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
  const inv = m => {
    const d = m[0] * m[3] - m[1] * m[2] || 1e-12;
    return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
  };
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

  /* ---------- righe dello scanner (sensore sporco: righe sottili e dritte che attraversano tutta la pagina) ----------
     Rilevamento (continuità per strisce + Hough con pendenza fino a ±0,8°, isolamento) e rimozione stretta con ricostruzione
     dei tratti che attraversano; con inchiostro da un lato solo (una lettera tocca la riga) non si tocca nulla.
     Prima del raddrizzamento: una riga orizzontale falserebbe la stima dell'inclinazione. */
  const ScanLines = (() => {
    // righe verticali; le orizzontali si cercano sull'immagine trasposta
    function transpose(img) {
      const { w, h, g } = img,
        o = new Uint8ClampedArray(w * h);
      for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) o[x * h + y] = g[i];
      return { w: h, h: w, g: o };
    }
    function detectV(img, s, o = {}) {
      const { w: W, h: H, g } = img;
      const d = Math.max(4, Math.round(1.7 * s)),
        delta = o.delta ?? 16; // distanza dei vicini (oltre lo spessore della riga) e scarto minimo
      const SH = Math.max(24, Math.round(18 * s)),
        nS = Math.ceil(H / SH); // strisce di ~18 pt
      const C = new Float32Array(nS * W),
        D = new Float32Array(nS * W); // continuità (quota di righe più scure dei due vicini) e scarto medio
      for (let k = 0; k < nS; k++) {
        const y0 = k * SH,
          y1 = Math.min(H, y0 + SH),
          n = y1 - y0,
          c = new Uint16Array(W),
          dd = new Float32Array(W);
        for (let y = y0; y < y1; y++) {
          const o2 = y * W;
          for (let x = d; x < W - d; x++) {
            const v = g[o2 + x],
              m = Math.min(g[o2 + x - d], g[o2 + x + d]) - v;
            if (m > delta) {
              c[x]++;
              dd[x] += m;
            }
          }
        }
        for (let x = 0; x < W; x++) {
          C[k * W + x] = c[x] / n;
          D[k * W + x] = c[x] ? dd[x] / c[x] : 0;
        }
      }
      // voto di Hough su (posizione a metà pagina, pendenza): pendenze fino a ±0.8°
      const K = 11,
        kStep = 0.0013,
        acc = new Float32Array((2 * K + 1) * W),
        mid = H / 2;
      for (let k = 0; k < nS; k++) {
        const yc = k * SH + SH / 2;
        for (let x = 1; x < W - 1; x++) {
          const c = C[k * W + x];
          if (c < 0.5 || c < C[k * W + x - 1] || c < C[k * W + x + 1]) continue;
          for (let j = -K; j <= K; j++) {
            const xm = Math.round(x - j * kStep * (yc - mid));
            if (xm >= 0 && xm < W) acc[(j + K) * W + xm] += c;
          }
        }
      }
      const minVotes = Math.max(4, nS * (o.minCover ?? 0.2));
      const peaks = [];
      for (let j = 0; j <= 2 * K; j++)
        for (let x = 0; x < W; x++) {
          const v = acc[j * W + x] + (x > 0 ? acc[j * W + x - 1] : 0) * 0.5 + (x < W - 1 ? acc[j * W + x + 1] : 0) * 0.5;
          if (v >= minVotes) peaks.push({ x, j, v });
        }
      peaks.sort((a, b) => b.v - a.v);
      const out = [];
      for (const p of peaks) {
        if (out.some(q => Math.abs(q.xm - p.x) <= Math.max(6, 2 * s))) continue;
        // traccia fine striscia per striscia (±3 px attorno alla retta)
        const slope = (p.j - K) * kStep,
          xs = new Float32Array(nS),
          cs = new Float32Array(nS);
        let first = -1,
          last = -1,
          hit = 0,
          dark = [];
        for (let k = 0; k < nS; k++) {
          const pred = p.x + slope * (k * SH + SH / 2 - mid);
          let bx = Math.round(pred),
            bc = -1;
          for (let x = Math.round(pred) - 3; x <= Math.round(pred) + 3; x++)
            if (x > 0 && x < W && C[k * W + x] > bc) {
              bc = C[k * W + x];
              bx = x;
            }
          xs[k] = bx;
          cs[k] = bc;
          if (bc >= 0.5) {
            if (first < 0) first = k;
            last = k;
            hit++;
            dark.push(D[k * W + bx]);
          }
        }
        if (first < 0) continue;
        const ext = (last - first + 1) / nS,
          cover = hit / (last - first + 1);
        const full = first * SH <= H * 0.06 && (last + 1) * SH >= H * 0.94;
        // righe deboli o a tratti: valgono solo se parallele a una riga forte già trovata (stessa pendenza: lo stesso sensore)
        // una riga di scanner attraversa tutta la pagina (o almeno parte da un bordo): le righe di testo e i filetti stanno dentro i margini
        const edge = first * SH <= H * 0.06 || (last + 1) * SH >= H * 0.94;
        const strong = full ? cover >= 0.5 : edge && ext >= 0.55 && cover >= 0.75;
        const weak = !strong;
        // righe deboli o a tratti: valgono solo se parallele a una riga forte già trovata (stessa pendenza: lo stesso sensore)
        if (weak && !(out.some(q => !q.weak && Math.abs(q.slope - slope) <= kStep) && hit >= nS * 0.2 && ext >= 0.4)) continue;
        // posizioni interpolate: dove la striscia è debole si usa la retta
        for (let k = 0; k < nS; k++) if (cs[k] < 0.5) xs[k] = p.x + slope * (k * SH + SH / 2 - mid);
        dark.sort((a, b) => a - b);
        out.push({ xm: p.x, slope, first: first * SH, last: Math.min(H, (last + 1) * SH), xs, cs, SH, cover, ext, full, weak, dark: dark[dark.length >> 1] });
      }
      // centro e spessore fini: solo dalle righe di pixel in cui la riga è isolata (carta chiara ai due lati)
      for (const L of out) {
        const step = Math.max(8, Math.round(6 * s)),
          n = Math.ceil(H / step),
          xs = new Float32Array(n),
          ok = new Uint8Array(n);
        const pred = y => L.xm + L.slope * (y - mid),
          r = 4,
          wid = [];
        for (let k = 0; k < n; k++) {
          let sw = 0,
            sx = 0;
          for (let y = k * step; y < Math.min(H, (k + 1) * step); y++) {
            // centro grezzo dalla traccia a strisce (segue anche le piccole ondulazioni)
            const c = Math.round(centerAt(L, y));
            if (c - d - r < 0 || c + d + r >= W) continue;
            const o2 = y * W,
              bg = Math.min(g[o2 + c - d - r], g[o2 + c + d + r]);
            if (bg < 200) continue;
            let mn = 255,
              n2 = 0;
            for (let x = c - r; x <= c + r; x++) {
              const wv = Math.max(0, bg - 12 - g[o2 + x]);
              sw += wv;
              sx += wv * x;
              if (g[o2 + x] < mn) mn = g[o2 + x];
            }
            for (let x = c - r - 2; x <= c + r + 2; x++) if (g[o2 + x] < bg - 0.15 * (bg - mn)) n2++;
            if (bg - mn > 40) wid.push(n2);
          }
          if (sw > 0) {
            xs[k] = sx / sw;
            ok[k] = 1;
          }
        }
        // buchi: interpolazione dai vicini noti, poi mediana a 3
        let last = -1;
        for (let k = 0; k < n; k++)
          if (ok[k]) {
            if (last < 0) for (let q = 0; q < k; q++) xs[q] = xs[k];
            else for (let q = last + 1; q < k; q++) xs[q] = xs[last] + ((xs[k] - xs[last]) * (q - last)) / (k - last);
            last = k;
          }
        if (last < 0) for (let q = 0; q < n; q++) xs[q] = pred(q * step + step / 2);
        else for (let q = last + 1; q < n; q++) xs[q] = xs[last];
        const sm = Float32Array.from(xs, (v, k) => {
          const a = xs[Math.max(0, k - 1)],
            b = xs[Math.min(n - 1, k + 1)];
          return Math.max(Math.min(a, v), Math.min(Math.max(a, v), b));
        });
        L.xs = sm;
        L.SH = step;
        L.cs = null;
        wid.sort((a, b) => a - b);
        L.width = wid.length ? wid[wid.length >> 1] : 3;
        // isolamento: lungo la riga, quota di punti con carta chiara ai due lati (una riga di testo ha lettere attaccate sopra e sotto)
        let iso = 0,
          nIso = 0;
        const off = Math.ceil(L.width / 2) + Math.max(3, Math.round(0.8 * s));
        for (let y = L.first; y < L.last; y += 2) {
          const c = Math.round(centerAt(L, y));
          if (c - off - 3 < 0 || c + off + 3 >= W) continue;
          nIso++;
          const o2 = y * W;
          if (g[o2 + c - off] > 190 && g[o2 + c + off] > 190 && g[o2 + c - off - 3] > 190 && g[o2 + c + off + 3] > 190) iso++;
        }
        L.iso = nIso ? iso / nIso : 0;
      }
      return out;
    }
    function centerAt(L, y) {
      const f = (y - L.SH / 2) / L.SH,
        k0 = Math.max(0, Math.min(L.xs.length - 1, Math.floor(f))),
        k1 = Math.min(L.xs.length - 1, k0 + 1),
        t = Math.max(0, Math.min(1, f - k0));
      return L.xs[k0] * (1 - t) + L.xs[k1] * t;
    }
    /* righe vere (bordi di tabelle, cornici) hanno incroci perpendicolari alle estremità: quelle non si toccano */
    function junctionAtEnds(img, L, s) {
      const { w: W, h: H, g } = img,
        reach = Math.round(6 * s);
      const test = y => {
        const c = Math.round(centerAt(L, y));
        for (let dy = -Math.round(2 * s); dy <= Math.round(2 * s); dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= H) continue;
          let l = 0,
            r = 0;
          for (let t = 1; t <= reach; t++) {
            if (c - t >= 0 && g[yy * W + c - t] < 128) l++;
            if (c + t < W && g[yy * W + c + t] < 128) r++;
          }
          if (l > reach * 0.85 || r > reach * 0.85) return true;
        }
        return false;
      };
      // le estremità vere dell'inchiostro (first/last sono a strisce di ~18 pt): si cercano lungo il tracciato
      const dark = y => {
        const c = Math.round(centerAt(L, y));
        if (c < 1 || c >= W - 1) return false;
        const o = y * W;
        return Math.min(g[o + c - 1], g[o + c], g[o + c + 1]) < 128;
      };
      const run = Math.max(2, Math.round(s)),
        ok = y => {
          for (let k = 0; k < run; k++) if (y + k >= H || !dark(y + k)) return false;
          return true;
        };
      let a = Math.max(0, (L.first - L.SH * 1.5) | 0),
        b = Math.min(H - 1, (L.last + L.SH * 1.5) | 0);
      while (a < b && !ok(a)) a++;
      while (b > a && !ok(b - run + 1)) b--;
      if (b - a < 20 * s) return false;
      return test(a + 1) && test(b - 1);
    }
    function detect(img, s, o = {}) {
      // iso: le righe di testo e i bordi delle lettere hanno inchiostro attaccato; le righe di scanner quasi mai
      // anche le righe da bordo a bordo: con incroci perpendicolari a tutte e due le estremità sono filetti di una tabella
      const keep = (im, L) => L.iso >= (o.minIso ?? 0.75) && !junctionAtEnds(im, L, s);
      const v = detectV(img, s, o)
        .filter(L => keep(img, L))
        .map(L => ({ ...L, vert: true }));
      const t = transpose(img);
      // in orizzontale (parallele alle righe di testo) solo righe forti: quelle deboli si confondono con le righe di testo
      const hz = detectV(t, s, o)
        .filter(L => !L.weak && keep(t, L))
        .map(L => ({ ...L, vert: false }));
      return [...v, ...hz];
    }
    /* rimozione: i pixel della riga si rifanno interpolando tra i due lati, nella direzione (fino a ±2 px di pendenza)
       in cui i due lati si somigliano di più: un tratto di lettera che attraversa resta continuo, la carta torna bianca */
    function removeV(img, L, o = {}) {
      const { w: W, h: H, g } = img;
      const hw = Math.max(1, L.width / 2 + (o.pad ?? 0.5));
      let changed = 0;
      for (let y = Math.max(0, L.first); y < Math.min(H, L.last); y++) {
        const c = centerAt(L, y),
          a = Math.round(c - hw),
          b = Math.round(c + hw) - 1;
        if (a < 1 || b >= W - 1) continue;
        let bestD = 0,
          best = 1e9;
        for (let dir = -2; dir <= 2; dir++) {
          const ya = y - dir,
            yb = y + dir;
          if (ya < 0 || yb < 0 || ya >= H || yb >= H) continue;
          const diff = Math.abs(g[ya * W + a - 1] - g[yb * W + b + 1]) + Math.abs(dir) * 6;
          if (diff < best) {
            best = diff;
            bestD = dir;
          }
        }
        const ya = Math.min(H - 1, Math.max(0, y - bestD)),
          yb = Math.min(H - 1, Math.max(0, y + bestD));
        const Lv = g[ya * W + a - 1],
          Rv = g[yb * W + b + 1];
        // inchiostro da un lato solo: una lettera tocca la riga e forse continua sotto. Si lascia com'è (meglio un tratto in più che una lettera mozzata)
        if (o.oneSided !== 'fill' && Lv < 140 !== Rv < 140) continue;
        // qui la riga non c'è (tratto mancante di una riga a tratti): non si tocca nulla
        let mn = 255;
        for (let x = a; x <= b; x++) mn = Math.min(mn, g[y * W + x]);
        if (mn > Math.min(Lv, Rv) - 14) continue;
        for (let x = a; x <= b; x++) {
          const t = (x - a + 1) / (b - a + 2);
          g[y * W + x] = Lv * (1 - t) + Rv * t;
          changed++;
        }
      }
      return changed;
    }
    /* tutto insieme: rileva e pulisce (in place). Restituisce le righe trovate */
    function clean(img, s, o = {}) {
      const lines = detect(img, s, o);
      let t = null;
      for (const L of lines) {
        if (L.vert) removeV(img, L, o);
        else {
          t ||= transpose(img);
          removeV(t, L, o);
        }
      }
      if (t) {
        const back = transpose(t);
        img.g.set(back.g);
      }
      // tracciato della riga (punti x,y nell'immagine, ogni ~24 px) per chi deve ritrovarla dopo (Word, «|» spuri)
      const trace = L => {
        const pts = [];
        for (let y = L.first; y < L.last + 24; y += 24) {
          const yy = Math.min(L.last - 1, y),
            c = centerAt(L, yy);
          if (L.vert) pts.push(c, yy);
          else pts.push(yy, c);
          if (yy >= L.last - 1) break;
        }
        return pts;
      };
      return lines.map(L => ({
        vert: L.vert,
        x: L.xm,
        slope: L.slope,
        from: L.first,
        to: L.last,
        width: L.width,
        dark: Math.round(L.dark),
        cover: +L.cover.toFixed(2),
        full: L.full,
        iso: +L.iso.toFixed(2),
        weak: L.weak,
        pts: trace(L),
      }));
    }
    return { detect, clean, centerAt, transpose };
  })();
  function toGray(canvas) {
    const w = canvas.width,
      hgt = canvas.height;
    const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, hgt).data;
    const g = new Uint8ClampedArray(w * hgt);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return { w, h: hgt, g };
  }
  function toCanvas(img) {
    const c = newCanvas(img.w, img.h);
    const ctx = c.getContext('2d');
    const id = ctx.createImageData(img.w, img.h);
    const d = id.data;
    for (let i = 0, j = 0; j < img.g.length; i += 4, j++) {
      const v = img.g[j];
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }
  /* paper/background estimate (block percentiles → dilation → blur), then divide */
  function flattenBackground(img) {
    const { w, h, g } = img;
    const s = Math.max(8, Math.round(Math.min(w, h) / 150));
    const bw = Math.ceil(w / s),
      bh = Math.ceil(h / s);
    let bg = new Float32Array(bw * bh);
    const hist = new Uint32Array(64);
    for (let by = 0; by < bh; by++)
      for (let bx = 0; bx < bw; bx++) {
        hist.fill(0);
        let n = 0;
        const y1 = Math.min(h, (by + 1) * s),
          x1 = Math.min(w, (bx + 1) * s);
        for (let y = by * s; y < y1; y += 2)
          for (let x = bx * s; x < x1; x += 2) {
            hist[g[y * w + x] >> 2]++;
            n++;
          }
        let acc = 0,
          target = n * 0.9,
          v = 63;
        for (let k = 0; k < 64; k++) {
          acc += hist[k];
          if (acc >= target) {
            v = k;
            break;
          }
        }
        bg[by * bw + bx] = v * 4 + 2;
      }
    const filt = (src, r, op) => {
      const out = new Float32Array(src.length);
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          let m = op === 'max' ? 0 : 0,
            n = 0;
          for (let dy = -r; dy <= r; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= bh) continue;
            for (let dx = -r; dx <= r; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= bw) continue;
              const v = src[yy * bw + xx];
              if (op === 'max') {
                if (v > m) m = v;
              } else {
                m += v;
                n++;
              }
            }
          }
          out[y * bw + x] = op === 'max' ? m : m / n;
        }
      return out;
    };
    bg = filt(filt(bg, 1, 'max'), 1, 'mean');
    const out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(bh - 1.001, Math.max(0, y / s - 0.5)),
        y0 = Math.floor(fy),
        ty = fy - y0,
        y1 = Math.min(bh - 1, y0 + 1);
      for (let x = 0; x < w; x++) {
        const fx = Math.min(bw - 1.001, Math.max(0, x / s - 0.5)),
          x0 = Math.floor(fx),
          tx = fx - x0,
          x1 = Math.min(bw - 1, x0 + 1);
        const b = (bg[y0 * bw + x0] * (1 - tx) + bg[y0 * bw + x1] * tx) * (1 - ty) + (bg[y1 * bw + x0] * (1 - tx) + bg[y1 * bw + x1] * tx) * ty;
        out[y * w + x] = Math.min(255, (g[y * w + x] * 255) / Math.max(24, b));
      }
    }
    return { w, h, g: out };
  }
  function stretch(img) {
    const { g } = img;
    const hist = new Uint32Array(256);
    for (let i = 0; i < g.length; i += 3) hist[g[i]]++;
    const n = Math.ceil(g.length / 3);
    let lo = 0,
      hi = 255,
      acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= n * 0.005) {
        lo = v;
        break;
      }
    }
    acc = 0;
    for (let v = 255; v >= 0; v--) {
      acc += hist[v];
      if (acc >= n * 0.02) {
        hi = v;
        break;
      }
    }
    if (hi - lo < 30) return img;
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) lut[v] = Math.round(((v - lo) * 255) / (hi - lo));
    const out = new Uint8ClampedArray(g.length);
    for (let i = 0; i < g.length; i++) out[i] = lut[g[i]];
    return { ...img, g: out };
  }
  /* noise level on the paper (mean absolute difference between neighbours in light areas) */
  function noiseLevel(img) {
    const { w, h, g } = img;
    let sum = 0,
      n = 0;
    for (let y = 1; y < h - 1; y += 7)
      for (let x = 1; x < w - 1; x += 7) {
        const i = y * w + x;
        const v = g[i];
        if (v > 170) {
          sum += Math.abs(v - g[i + 1]) + Math.abs(v - g[i + w]);
          n += 2;
        }
      }
    return n ? sum / n : 0;
  }
  /* 3x3 median (removes paper grain and speckles while keeping strokes) */
  function median3(img) {
    const { w, h, g } = img;
    const out = new Uint8ClampedArray(g.length);
    const a = new Uint8Array(9);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (y === 0 || x === 0 || y === h - 1 || x === w - 1) {
          out[y * w + x] = g[y * w + x];
          continue;
        }
        let k = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const o = (y + dy) * w + x;
          a[k++] = g[o - 1];
          a[k++] = g[o];
          a[k++] = g[o + 1];
        }
        for (let i = 1; i < 9; i++) {
          const v = a[i];
          let j = i - 1;
          while (j >= 0 && a[j] > v) {
            a[j + 1] = a[j];
            j--;
          }
          a[j + 1] = v;
        }
        out[y * w + x] = a[4];
      }
    return { w, h, g: out };
  }
  /* puntini di sporco isolati (scansioni rumorose): un punto d'inchiostro piccolissimo senza altro inchiostro intorno.
     Le virgole dei decimali, i puntini delle «i», i due punti e gli accenti hanno sempre una lettera vicina: restano.
     Si interviene solo quando i puntini sono tanti (una pagina pulita non cambia). Conti con l'immagine integrale. */
  function despeckle(img, r1 = 2, r2 = 7, minimo = 1500) {
    const { w, h, g } = img,
      W = w + 1,
      I = new Uint32Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let run = 0;
      const o = y * w,
        a = (y + 1) * W,
        b = y * W;
      for (let x = 0; x < w; x++) {
        run += g[o + x] < 128 ? 1 : 0;
        I[a + x + 1] = I[b + x + 1] + run;
      }
    }
    const box = (x0, y0, x1, y1) => {
      x0 = Math.max(0, x0);
      y0 = Math.max(0, y0);
      x1 = Math.min(w, x1);
      y1 = Math.min(h, y1);
      return I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
    };
    const via = [];
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++)
        if (g[o + x] < 128) {
          const core = box(x - r1, y - r1, x + r1 + 1, y + r1 + 1);
          if (core <= (r1 + 1) * (r1 + 1) && box(x - r2, y - r2, x + r2 + 1, y + r2 + 1) === core) via.push(o + x);
        }
    }
    if (via.length < minimo) return img;
    const out = new Uint8ClampedArray(g);
    for (const i of via) {
      const x = i % w,
        y = (i / w) | 0;
      let t = 0,
        n = 0;
      for (const [dx, dy] of [
        [-r2, 0],
        [r2, 0],
        [0, -r2],
        [0, r2],
      ]) {
        const xx = x + dx,
          yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) {
          t += g[yy * w + xx];
          n++;
        }
      }
      out[i] = n ? t / n : 255;
    }
    return { w, h, g: out };
  }
  /* dark pixel sample on a reduced image, for skew / orientation analysis */
  function darkPoints(img, maxW = 1100) {
    const k = Math.max(1, Math.ceil(img.w / maxW));
    let sum = 0,
      n = 0;
    for (let i = 0; i < img.g.length; i += 97) {
      sum += img.g[i];
      n++;
    }
    const thr = Math.min(150, (sum / n) * 0.6);
    const pts = [];
    for (let y = 0; y < img.h; y += k) for (let x = 0; x < img.w; x += k) if (img.g[y * img.w + x] < thr) pts.push(x, y);
    const step = Math.max(1, Math.floor(pts.length / 2 / 70000)) * 2;
    if (step > 2) {
      const s = [];
      for (let i = 0; i < pts.length; i += step) s.push(pts[i], pts[i + 1]);
      return { pts: s, k };
    }
    return { pts, k };
  }
  function profileScore(pts, ang, bin) {
    const c = Math.cos(ang),
      s = Math.sin(ang);
    const m = new Map();
    for (let i = 0; i < pts.length; i += 2) {
      const r = Math.round((pts[i + 1] * c - pts[i] * s) / bin);
      m.set(r, (m.get(r) || 0) + 1);
    }
    let sc = 0;
    for (const v of m.values()) sc += v * v;
    return sc;
  }
  function estimateSkew(img) {
    const { pts, k } = darkPoints(img);
    if (pts.length < 400) return 0;
    const bin = Math.max(1, k * 1.5);
    let best = 0,
      bestS = -1;
    for (let a = -10; a <= 10.001; a += 0.5) {
      const s = profileScore(pts, (a * Math.PI) / 180, bin);
      if (s > bestS) {
        bestS = s;
        best = a;
      }
    }
    const c0 = best;
    for (let a = c0 - 0.5; a <= c0 + 0.5001; a += 0.05) {
      const s = profileScore(pts, (a * Math.PI) / 180, bin);
      if (s > bestS) {
        bestS = s;
        best = a;
      }
    }
    return best;
  }
  /* text lines run vertically (page turned 90°)? */
  function looksVertical(img) {
    const { pts, k } = darkPoints(img, 700);
    if (pts.length < 400) return false;
    const rows = profileScore(pts, 0, k * 1.5),
      cols = profileScore(pts, Math.PI / 2, k * 1.5);
    return cols > rows * 1.35;
  }
  /* rotate a canvas by deg (clockwise) around its centre; 90/270 swap dimensions. Returns { canvas, M } with M mapping source → result */
  function rotateCanvas(src, deg) {
    const rad = (deg * Math.PI) / 180;
    const quarter = Math.abs((((deg % 180) + 180) % 180) - 90) < 0.01;
    const w = quarter ? src.height : src.width,
      hh = quarter ? src.width : src.height;
    const c = newCanvas(w, hh);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, hh);
    ctx.translate(w / 2, hh / 2);
    ctx.rotate(rad);
    ctx.translate(-src.width / 2, -src.height / 2);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0);
    const cs = Math.cos(rad),
      sn = Math.sin(rad);
    let M = [1, 0, 0, 1, -src.width / 2, -src.height / 2];
    M = mul(M, [cs, sn, -sn, cs, 0, 0]);
    M = mul(M, [1, 0, 0, 1, w / 2, hh / 2]);
    return { canvas: c, M };
  }
  /* Sauvola adaptive threshold (local mean & deviation with running sums) */
  function sauvola(img, win, k = 0.2, R = 128) {
    const { w, h, g } = img;
    const r = Math.max(4, win >> 1);
    const sum = new Float64Array((w + 1) * (h + 1)),
      sq = new Float64Array((w + 1) * (h + 1));
    for (let y = 1; y <= h; y++) {
      let rs = 0,
        rq = 0;
      for (let x = 1; x <= w; x++) {
        const v = g[(y - 1) * w + x - 1];
        rs += v;
        rq += v * v;
        const i = y * (w + 1) + x;
        sum[i] = sum[i - w - 1] + rs;
        sq[i] = sq[i - w - 1] + rq;
      }
    }
    const out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r),
        y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r),
          x1 = Math.min(w, x + r + 1);
        const n = (x1 - x0) * (y1 - y0);
        const a = y1 * (w + 1) + x1,
          b = y0 * (w + 1) + x1,
          c = y1 * (w + 1) + x0,
          d = y0 * (w + 1) + x0;
        const m = (sum[a] - sum[b] - sum[c] + sum[d]) / n;
        const v = Math.max(0, (sq[a] - sq[b] - sq[c] + sq[d]) / n - m * m);
        const t = m * (1 + k * (Math.sqrt(v) / R - 1));
        out[y * w + x] = g[y * w + x] > t ? 255 : 0;
      }
    }
    return { w, h, g: out };
  }
  /* full pipeline. Returns { canvas (to OCR), clean (grey image for optional page replacement), M (render px → processed px), angle } */
  /* scale (pixel per punto): se indicato si tolgono le righe dello scanner (scanLines: tracciati nell'immagine finale) */
  function prepare(renderCanvas, { deskew = true, orient = 0, enhance = true, gray = null, scale = 0 } = {}) {
    let M = [1, 0, 0, 1, 0, 0],
      canvas = renderCanvas,
      angle = 0,
      scanLines = [];
    if (orient) {
      const r = rotateCanvas(canvas, orient);
      canvas = r.canvas;
      M = mul(M, r.M);
    }
    // la pagina in grigi già calcolata (stessa immagine) si riusa
    let img = !orient && gray ? gray : toGray(canvas);
    if (enhance) {
      img = stretch(flattenBackground(img));
      if (noiseLevel(img) > 5) img = stretch(median3(img));
      img = despeckle(img);
    }
    if (enhance && scale > 1.5) {
      try {
        if (img === gray) img = { w: img.w, h: img.h, g: new Uint8ClampedArray(img.g) };
        scanLines = ScanLines.clean(img, scale);
      } catch (e) {
        console.warn('righe dello scanner', e);
        scanLines = [];
      }
    }
    if (deskew) {
      angle = estimateSkew(img);
      if (Math.abs(angle) >= 0.3) {
        const r = rotateCanvas(toCanvas(img), -angle);
        M = mul(M, r.M);
        img = toGray(r.canvas);
        for (const L of scanLines)
          for (let i = 0; i < L.pts.length; i += 2) {
            const [x, y] = apply(r.M, L.pts[i], L.pts[i + 1]);
            L.pts[i] = x;
            L.pts[i + 1] = y;
          }
      } else angle = 0;
    }
    return lazyPrep({ img, M, angle, scanLines });
  }
  /* ---------- righe dritte: pagina inclinata, imbarcata, ondulata ----------
     Una foto di un foglio che non sta piatto (un contratto pinzato, un libro, un foglio tenuto in mano) ha le righe che
     salgono, scendono o fanno la pancia; raddrizzare il rettangolo del foglio non basta. Qui si guarda il testo:
       1) ogni riga di testo diventa una striscia (l'inchiostro unito in orizzontale) e se ne segue la linea di mezzo;
       2) da tutte le righe si ricava la pendenza in ogni punto della pagina: una superficie liscia (polinomio di 2° grado
          in x e in y, stimato in modo robusto: una firma o una riga letta male non la spostano);
       3) la pendenza, sommata da metà pagina verso i lati, dice di quanto ogni punto è salito o sceso: l'immagine si
          ricampiona in verticale di quella quantità e le righe tornano orizzontali.
     Restituisce il campo { dy(x, y) } (in pixel dell'immagine data) oppure null se le righe sono già dritte. */
  function lineField(img, o = {}) {
    const W0 = img.w,
      H0 = img.h,
      k = Math.min(1, 1000 / W0),
      w = Math.max(40, Math.round(W0 * k)),
      hh = Math.max(40, Math.round(H0 * k));
    // inchiostro alla scala di lavoro (media a blocchi, poi soglia sul fondo locale)
    const g = new Uint8Array(w * hh);
    {
      const sx = W0 / w,
        sy = H0 / hh;
      for (let y = 0; y < hh; y++) {
        const y0 = Math.floor(y * sy),
          y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
        for (let x = 0; x < w; x++) {
          const x0 = Math.floor(x * sx),
            x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
          let t = 0,
            n = 0;
          for (let yy = y0; yy < y1; yy++)
            for (let xx = x0; xx < x1; xx++) {
              t += img.g[yy * W0 + xx];
              n++;
            }
          g[y * w + x] = t / n;
        }
      }
    }
    const fl = stretch(flattenBackground({ w, h: hh, g: new Uint8ClampedArray(g) })).g;
    const ink = new Uint8Array(w * hh);
    let nInk = 0;
    for (let i = 0; i < w * hh; i++)
      if (fl[i] < 150) {
        ink[i] = 1;
        nInk++;
      }
    if (nInk < w * hh * 0.004) return null;
    // altezza tipica delle lettere: lunghezza mediana dei tratti verticali d'inchiostro
    const runs = [];
    for (let x = 3; x < w; x += 7) {
      let r = 0;
      for (let y = 0; y < hh; y++) {
        if (ink[y * w + x]) r++;
        else {
          if (r >= 2 && r < hh * 0.05) runs.push(r);
          r = 0;
        }
      }
    }
    if (runs.length < 40) return null;
    runs.sort((a, b) => a - b);
    const xh = Math.max(3, runs[Math.floor(runs.length * 0.6)]);
    // 1) strisce di riga: si chiudono i vuoti orizzontali più corti di ~2,5 lettere
    const G = Math.round(xh * 2.6),
      sm = new Uint8Array(w * hh);
    for (let y = 0; y < hh; y++) {
      const row = y * w;
      let last = -1e9;
      for (let x = 0; x < w; x++)
        if (ink[row + x]) {
          if (x - last <= G) for (let t = last + 1; t < x; t++) sm[row + t] = 1;
          sm[row + x] = 1;
          last = x;
        }
    }
    const lab = new Int32Array(w * hh),
      stack = new Int32Array(w * hh);
    let id = 0;
    const lines = [];
    for (let i0 = 0; i0 < w * hh; i0++) {
      if (!sm[i0] || lab[i0]) continue;
      id++;
      let sp = 0;
      stack[sp++] = i0;
      lab[i0] = id;
      let x0 = w,
        x1 = 0,
        y0 = hh,
        y1 = 0,
        n = 0;
      const mem = [];
      while (sp) {
        const q = stack[--sp];
        mem.push(q);
        n++;
        const x = q % w,
          y = (q - x) / w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= hh) continue;
            const t = yy * w + xx;
            if (sm[t] && !lab[t]) {
              lab[t] = id;
              stack[sp++] = t;
            }
          }
      }
      const bw = x1 - x0 + 1,
        bh = y1 - y0 + 1;
      // una riga: larga, bassa (anche se in salita), non un blocco (tabella piena, timbro, firma)
      if (bw < Math.max(8 * xh, w * 0.07) || bh > Math.max(5 * xh, bw * 0.28) || n < bw * xh * 0.25) continue;
      // linea di mezzo per colonne (media delle quote dell'inchiostro della striscia), ogni ~mezza lettera
      const col = new Map();
      for (const q of mem) {
        const x = q % w,
          y = (q - x) / w;
        let c = col.get(x);
        if (!c) col.set(x, (c = [0, 0]));
        c[0] += y;
        c[1]++;
      }
      const st = Math.max(2, Math.round(xh * 0.7)),
        pts = [];
      for (let x = x0; x <= x1; x += st) {
        let t = 0,
          m = 0;
        for (let xx = x; xx < Math.min(x1 + 1, x + st); xx++) {
          const c = col.get(xx);
          if (c) {
            t += c[0];
            m += c[1];
          }
        }
        if (m >= st * 0.8) pts.push([x + st / 2, t / m]);
      }
      if (pts.length < 6) continue;
      lines.push({ x0, x1, y: (y0 + y1) / 2, pts, bh });
    }
    if (lines.length < (o.minLines ?? 6)) return null;
    // 2) ogni riga: una curva liscia per la sua linea di mezzo (retta, o parabola se la riga è lunga), stimata in modo
    //    robusto: i su e giù delle singole lettere (ascendenti, discendenti, maiuscole) non contano. Le pendenze si
    //    leggono dalla curva, ogni ~4 lettere.
    const S = [];
    for (const L of lines) {
      const P = L.pts,
        n = P.length,
        xc = (L.x0 + L.x1) / 2,
        hw = Math.max(1, (L.x1 - L.x0) / 2),
        deg = L.x1 - L.x0 >= 28 * xh && n >= 12 ? 2 : 1;
      let c = [0, 0, 0],
        wts = P.map(() => 1),
        ok = true;
      for (let it = 0; it < 5 && ok; it++) {
        const m = deg + 1,
          A = Array.from({ length: m }, () => new Float64Array(m + 1));
        for (let i = 0; i < n; i++) {
          const t = (P[i][0] - xc) / hw,
            b = [1, t, t * t],
            ww = wts[i];
          if (!ww) continue;
          for (let r = 0; r < m; r++) {
            for (let q = 0; q < m; q++) A[r][q] += ww * b[r] * b[q];
            A[r][m] += ww * b[r] * P[i][1];
          }
        }
        for (let q = 0; q < m && ok; q++) {
          let pv = q;
          for (let r = q + 1; r < m; r++) if (Math.abs(A[r][q]) > Math.abs(A[pv][q])) pv = r;
          [A[q], A[pv]] = [A[pv], A[q]];
          if (Math.abs(A[q][q]) < 1e-9) {
            ok = false;
            break;
          }
          for (let r = 0; r < m; r++) {
            if (r === q) continue;
            const f = A[r][q] / A[q][q];
            for (let t2 = q; t2 <= m; t2++) A[r][t2] -= f * A[q][t2];
          }
        }
        if (!ok) break;
        c = [0, 0, 0];
        for (let r = 0; r < m; r++) c[r] = A[r][m] / A[r][r];
        const res = P.map(pt => {
            const t = (pt[0] - xc) / hw;
            return Math.abs(pt[1] - (c[0] + c[1] * t + c[2] * t * t));
          }),
          mad = res.slice().sort((a, b) => a - b)[n >> 1] || 0.3,
          cT = Math.max(0.6, 3.5 * mad);
        wts = res.map(r => (r >= cT ? 0 : (1 - (r / cT) ** 2) ** 2));
      }
      if (!ok || wts.filter(v => v > 0.1).length < Math.max(5, n * 0.5)) continue;
      const step = Math.max(4 * xh, (L.x1 - L.x0) / 12);
      for (let x = L.x0 + step / 2; x < L.x1; x += step) {
        const t = (x - xc) / hw,
          sl = (c[1] + 2 * c[2] * t) / hw;
        if (Math.abs(sl) < 0.35) S.push([x, c[0] + c[1] * t + c[2] * t * t, sl]);
      }
    }
    if (S.length < 24) return null;
    if (o.stats) {
      const a = S.map(p => Math.abs(p[2])).sort((x, y) => x - y);
      o.stats.n = S.length;
      o.stats.med = (Math.atan(a[a.length >> 1]) * 180) / Math.PI;
      o.stats.p90 = (Math.atan(a[Math.floor(a.length * 0.9)]) * 180) / Math.PI;
    }
    // superficie delle pendenze: in orizzontale polinomi di Čebyšëv fino al 6° grado (inclinazione, pancia, onde), in
    // verticale fino al 2° (righe che divergono, curva che cresce verso il fondo); minimi quadrati ripesati (Tukey) con
    // un freno sui gradi alti, e solo i gradi che i dati reggono (poche righe: inclinazione e curva semplice)
    const U = x => (2 * x) / w - 1,
      V = y => (2 * y) / hh - 1;
    const span = i2 => {
      let a2 = 1e9,
        b2 = -1e9;
      for (const p of S) {
        if (p[i2] < a2) a2 = p[i2];
        if (p[i2] > b2) b2 = p[i2];
      }
      return b2 - a2;
    };
    const ySpan = span(1) / hh,
      xSpan = span(0) / w;
    const NU = S.length >= 150 && xSpan > 0.6 ? 7 : S.length >= 60 && xSpan > 0.4 ? 4 : 2,
      NV = ySpan > 0.35 && S.length >= 80 ? 3 : ySpan > 0.2 ? 2 : 1,
      use = NU * NV;
    const cheb = (u, out) => {
      out[0] = 1;
      if (NU > 1) out[1] = u;
      for (let k2 = 2; k2 < NU; k2++) out[k2] = 2 * u * out[k2 - 1] - out[k2 - 2];
      return out;
    };
    // integrale da 0 a u di T_n: serve per passare dalla pendenza allo spostamento
    const chebInt = (u, out) => {
      const T = new Float64Array(NU + 2),
        T0 = new Float64Array(NU + 2);
      T[0] = 1;
      T[1] = u;
      T0[0] = 1;
      T0[1] = 0;
      for (let k2 = 2; k2 < NU + 2; k2++) {
        T[k2] = 2 * u * T[k2 - 1] - T[k2 - 2];
        T0[k2] = -T0[k2 - 2];
      }
      out[0] = u;
      if (NU > 1) out[1] = (u * u) / 2;
      for (let k2 = 2; k2 < NU; k2++) out[k2] = ((T[k2 + 1] - T0[k2 + 1]) / (k2 + 1) - (T[k2 - 1] - T0[k2 - 1]) / (k2 - 1)) / 2;
      return out;
    };
    const tu = new Float64Array(NU),
      bs = new Float64Array(use);
    const basis = (u, v) => {
      cheb(u, tu);
      let vp = 1;
      for (let j = 0; j < NV; j++) {
        for (let i = 0; i < NU; i++) bs[j * NU + i] = tu[i] * vp;
        vp *= v;
      }
      return bs;
    };
    let coef = new Float64Array(use),
      wt = S.map(() => 1);
    const solve = () => {
      const A = Array.from({ length: use }, () => new Float64Array(use + 1));
      let sw2 = 0;
      S.forEach((p, n2) => {
        const ww = wt[n2];
        if (!ww) return;
        const b2 = basis(U(p[0]), V(p[1]));
        sw2 += ww;
        for (let r = 0; r < use; r++) {
          const br = ww * b2[r];
          for (let c = r; c < use; c++) A[r][c] += br * b2[c];
          A[r][use] += br * p[2];
        }
      });
      for (let r = 0; r < use; r++) {
        for (let c = 0; c < r; c++) A[r][c] = A[c][r];
        const i = r % NU,
          j = (r - i) / NU;
        A[r][r] += sw2 * 2e-4 * (i * i + 2 * j * j) + 1e-9;
      }
      for (let c = 0; c < use; c++) {
        let pv = c;
        for (let r = c + 1; r < use; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r;
        [A[c], A[pv]] = [A[pv], A[c]];
        if (Math.abs(A[c][c]) < 1e-12) return false;
        for (let r = 0; r < use; r++) {
          if (r === c) continue;
          const f = A[r][c] / A[c][c];
          if (f) for (let t = c; t <= use; t++) A[r][t] -= f * A[c][t];
        }
      }
      for (let r = 0; r < use; r++) coef[r] = A[r][use] / A[r][r];
      return true;
    };
    const at = (u, v) => {
      const b2 = basis(u, v);
      let t = 0;
      for (let r = 0; r < use; r++) t += coef[r] * b2[r];
      return t;
    };
    for (let it = 0; it < 6; it++) {
      if (!solve()) return null;
      const res = S.map(p => Math.abs(p[2] - at(U(p[0]), V(p[1])))),
        mad = res.slice().sort((a2, b2) => a2 - b2)[res.length >> 1] || 1e-4,
        cT = Math.max(0.012, 4.5 * mad);
      wt = res.map(r => (r >= cT ? 0 : (1 - (r / cT) ** 2) ** 2));
    }
    // 3) spostamento verticale: integrale della pendenza da metà pagina (u = 0) verso i lati; in pixel dell'immagine data
    const ti = new Float64Array(NU);
    const dyAt = (x, y) => {
      const u = Math.max(-1, Math.min(1, U(x * k))),
        v = Math.max(-1, Math.min(1, V(y * k)));
      chebInt(u, ti);
      let t = 0,
        vp = 1;
      for (let j = 0; j < NV; j++) {
        for (let i = 0; i < NU; i++) t += coef[j * NU + i] * ti[i] * vp;
        vp *= v;
      }
      return (t * (w / 2)) / k;
    };
    // quanto si muove la pagina (in altezze di lettera): sotto una soglia le righe sono già dritte
    let mx = 0;
    for (let gy = 0; gy <= 8; gy++) for (let gx = 0; gx <= 8; gx++) mx = Math.max(mx, Math.abs(dyAt((gx / 8) * W0, (gy / 8) * H0)));
    const xh0 = xh / k,
      skew = (Math.atan(coef[0]) * 180) / Math.PI;
    if (mx < (o.minMove ?? 0.35) * xh0) return null;
    if (mx > H0 * 0.12) return null; // troppo: non è una pagina di righe, meglio non toccare
    return { dyAt, move: mx, xh: xh0, lines: lines.length, skew, terms: use };
  }
  // ricampiona un canale (o i 3 canali RGBA) in verticale secondo il campo: out(x, y) = in(x, y + dy(x, y))
  function applyField(src, w, hh, F, channels = 1, fill = 255) {
    const out = new Uint8ClampedArray(src.length),
      STEP = 16,
      gw = Math.ceil(w / STEP) + 1,
      gh = Math.ceil(hh / STEP) + 1,
      D = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) D[gy * gw + gx] = F.dyAt(Math.min(w, gx * STEP), Math.min(hh, gy * STEP));
    // il campo è definito sull'uscita: un passo di correzione perché la riga dritta in uscita corrisponde a quella storta in ingresso
    const cub = t => {
      const a = -0.5,
        u = Math.abs(t);
      return u <= 1 ? (a + 2) * u * u * u - (a + 3) * u * u + 1 : u < 2 ? a * u * u * u - 5 * a * u * u + 8 * a * u - 4 * a : 0;
    };
    for (let y = 0; y < hh; y++) {
      const gy = y / STEP,
        y0g = Math.min(gh - 2, Math.floor(gy)),
        ty = gy - y0g;
      for (let x = 0; x < w; x++) {
        const gx = x / STEP,
          x0g = Math.min(gw - 2, Math.floor(gx)),
          tx = gx - x0g,
          i = y0g * gw + x0g;
        const dy = (D[i] * (1 - tx) + D[i + 1] * tx) * (1 - ty) + (D[i + gw] * (1 - tx) + D[i + gw + 1] * tx) * ty;
        const sy = y + dy,
          ys = Math.floor(sy),
          f = sy - ys,
          o = (y * w + x) * channels;
        if (ys < 1 || ys >= hh - 2) {
          if (ys < 0 || ys >= hh - 1) {
            for (let c = 0; c < channels; c++) out[o + c] = c === 3 ? 255 : fill;
          } else {
            const a = (ys * w + x) * channels,
              b = a + w * channels;
            for (let c = 0; c < channels; c++) out[o + c] = c === 3 ? 255 : src[a + c] * (1 - f) + src[b + c] * f;
          }
          continue;
        }
        // cubica in verticale: le lettere restano nitide
        const k0 = cub(f + 1),
          k1 = cub(f),
          k2 = cub(1 - f),
          k3 = cub(2 - f),
          a = ((ys - 1) * w + x) * channels,
          st = w * channels;
        for (let c = 0; c < channels; c++)
          out[o + c] = c === 3 ? 255 : k0 * src[a + c] + k1 * src[a + st + c] + k2 * src[a + 2 * st + c] + k3 * src[a + 3 * st + c];
      }
    }
    return out;
  }
  // la pagina preparata come canvas si crea solo se qualcuno la usa (Word, pagine pulite, celle delle tabelle)
  function lazyPrep(o) {
    let c = null;
    Object.defineProperty(o, 'canvas', {
      configurable: true,
      get() {
        return c || (c = toCanvas(o.img));
      },
    });
    o.release = () => {
      if (c) c.width = c.height = 0;
      c = null;
    };
    return o;
  }
  return {
    prepare,
    lazyPrep,
    ScanLines,
    noiseLevel,
    median3,
    despeckle,
    sauvola,
    toCanvas,
    toGray,
    looksVertical,
    rotateCanvas,
    inv,
    apply,
    mul,
    estimateSkew,
    flattenBackground,
    stretch,
    lineField,
    applyField,
  };
}
export const OCRPrep = makeOCRPrep();
