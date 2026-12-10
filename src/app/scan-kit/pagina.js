/* Migliora scansioni: la pagina pulita (colore, grigi, bianco e nero) e il foglio centrato */
export function scanKitPagina(sk) {
  /* la pagina pulita. mode: color | gray | bw | orig */
  function enhance(rgba, w, hh, mode) {
    const n = w * hh;
    if (mode === 'orig') return rgba;
    if (mode === 'color') {
      // ogni canale diviso per il suo «colore della carta»: via ombre e dominanti di colore
      const ch = [0, 1, 2].map(c => {
        const g = new Uint8ClampedArray(n);
        for (let i = 0; i < n; i++) g[i] = rgba[i * 4 + c];
        return sk.OCRPrep.flattenBackground({ w, h: hh, g }).g;
      });
      const L = new Uint8ClampedArray(n);
      for (let i = 0; i < n; i++) L[i] = (ch[0][i] * 77 + ch[1][i] * 150 + ch[2][i] * 29) >> 8;
      const hist = new Uint32Array(256);
      for (let i = 0; i < n; i += 3) hist[L[i]]++;
      let lo = 0,
        acc = 0;
      const m = Math.ceil(n / 3);
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc >= m * 0.004) {
          lo = v;
          break;
        }
      }
      // la grana della foto (più forte nelle zone in ombra, schiarite): la carta deve tornare bianca pulita
      const noise = sk.OCRPrep.noiseLevel({ w, h: hh, g: L });
      const hi = Math.max(205, Math.min(245, 248 - noise * 3)),
        sc = 255 / Math.max(40, hi - lo);
      const out = new Uint8ClampedArray(n * 4);
      for (let i = 0; i < n; i++) {
        let r = (ch[0][i] - lo) * sc,
          g = (ch[1][i] - lo) * sc,
          b = (ch[2][i] - lo) * sc;
        // colori un po' più vivi (timbri, firme a penna blu), ma la carta quasi bianca diventa neutra
        const y = (r * 77 + g * 150 + b * 29) / 256,
          sat = y > 235 ? 0 : y > 215 ? ((235 - y) / 20) * 1.2 : 1.2;
        r = y + (r - y) * sat;
        g = y + (g - y) * sat;
        b = y + (b - y) * sat;
        out[i * 4] = r;
        out[i * 4 + 1] = g;
        out[i * 4 + 2] = b;
        out[i * 4 + 3] = 255;
      }
      return out;
    }
    let img = sk.OCRPrep.stretch(sk.OCRPrep.flattenBackground({ w, h: hh, g: sk.lum(rgba, n) }));
    if (sk.OCRPrep.noiseLevel(img) > 5) img = sk.OCRPrep.stretch(sk.OCRPrep.median3(img));
    let g = img.g;
    if (mode === 'bw') g = sk.despeckle(sk.OCRPrep.sauvola(img, Math.max(15, Math.round(Math.min(w, hh) / 40)), 0.18).g, w, hh);
    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = g[i];
      out[i * 4 + 3] = 255;
    }
    return out;
  }
  /* ---------- bordi puliti ----------
     Dopo il ritaglio, lungo i lati possono restare fili scuri: un pezzo di tavolo, l'ombra del bordo, lo spigolo di un altro
     foglio. Si tolgono i segni che toccano il bordo e restano dentro una fascia sottile; ciò che dal bordo entra nella
     pagina (una riga di testo o un timbro tagliati dalla foto) resta. */
  function cleanEdges(rgba, w, hh) {
    const band = Math.max(6, Math.round(Math.min(w, hh) * 0.035)),
      n = w * hh;
    const dark = i => (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8 < 218;
    const wide = Math.round(Math.min(w, hh) * 0.14),
      inRing = (x, y) => x < wide || y < wide || x >= w - wide || y >= hh - wide;
    const seen = new Uint8Array(n),
      stack = new Int32Array(Math.min(n, 2 * wide * (w + hh) + 16));
    let cleaned = 0;
    const start = i0 => {
      if (seen[i0] || !dark(i0)) return;
      let sp = 0,
        deep = false;
      const mem = [];
      stack[sp++] = i0;
      seen[i0] = 1;
      while (sp) {
        const q = stack[--sp];
        mem.push(q);
        const x = q % w,
          y = (q - x) / w;
        // arriva al limite interno della fascia: entra nella pagina, è contenuto
        if (Math.min(x, y, w - 1 - x, hh - 1 - y) >= band - 1) deep = true;
        for (let k = 0; k < 4; k++) {
          const xx = x + (k === 0 ? -1 : k === 1 ? 1 : 0),
            yy = y + (k === 2 ? -1 : k === 3 ? 1 : 0);
          if (xx < 0 || yy < 0 || xx >= w || yy >= hh || !inRing(xx, yy)) continue;
          const t = yy * w + xx;
          if (!seen[t] && dark(t) && sp < stack.length) {
            seen[t] = 1;
            stack[sp++] = t;
          }
        }
      }
      let gone = !deep;
      if (deep && mem.length >= 12 && mem.length < n * 0.01) {
        // entra nella pagina: si toglie solo se è un filo (spessore di un paio di punti)
        let mx = 0,
          my = 0;
        for (const q of mem) {
          const x = q % w;
          mx += x;
          my += (q - x) / w;
        }
        mx /= mem.length;
        my /= mem.length;
        let sxx = 0,
          sxy = 0,
          syy = 0,
          far = false;
        for (const q of mem) {
          const x = q % w,
            y = (q - x) / w,
            dx = x - mx,
            dy = y - my;
          sxx += dx * dx;
          sxy += dx * dy;
          syy += dy * dy;
          if (Math.min(x, y, w - 1 - x, hh - 1 - y) >= wide - 1) far = true;
        }
        const tr = sxx + syy,
          det = sxx * syy - sxy * sxy,
          l2 = (tr - Math.sqrt(Math.max(0, tr * tr - 4 * det))) / 2 / mem.length,
          l1 = (tr + Math.sqrt(Math.max(0, tr * tr - 4 * det))) / 2 / mem.length;
        if (!far && Math.sqrt(l2) <= Math.max(1.6, Math.min(w, hh) * 0.0024) && l1 > 60 * l2) gone = true;
      }
      if (gone) {
        for (const q of mem) {
          rgba[q * 4] = rgba[q * 4 + 1] = rgba[q * 4 + 2] = 255;
        }
        cleaned += mem.length;
      }
    };
    for (let x = 0; x < w; x++) {
      start(x);
      start((hh - 1) * w + x);
    }
    for (let y = 0; y < hh; y++) {
      start(y * w);
      start(y * w + w - 1);
    }
    return cleaned;
  }
  /* ---------- foglio centrato ----------
     Se la foto ha tagliato un lato del foglio (il testo arriva quasi al bordo), da quella parte si aggiunge carta bianca
     finché il margine è come quello del lato opposto: il testo torna al centro della pagina, come nell'originale. */
  function recentre(rgba, w, hh, cut) {
    if (!cut.some(Boolean)) return null;
    let x0 = w,
      x1 = -1,
      y0 = hh,
      y1 = -1;
    const st = 2;
    for (let y = 0; y < hh; y += st)
      for (let x = 0; x < w; x += st) {
        const i = (y * w + x) * 4;
        if (rgba[i] + rgba[i + 1] + rgba[i + 2] < 384) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    if (x1 < 0) return null;
    const m = [y0, w - 1 - x1, hh - 1 - y1, x0]; // margini: alto, destra, basso, sinistra
    const real = [0, 1, 2, 3].filter(k => !cut[k]).map(k => m[k]),
      ref = real.length ? real.slice().sort((a, b) => a - b)[real.length >> 1] : 0;
    const pad = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      if (!cut[k] || cut[(k + 2) % 4]) continue;
      const opp = (k + 2) % 4,
        target = m[opp];
      pad[k] = Math.max(0, Math.min(Math.round((k % 2 ? w : hh) * 0.15), Math.round(target - m[k])));
    }
    // in verticale il margine di sotto non è un riferimento (una pagina può finire a metà): al più quello laterale
    if (cut[0] && !cut[2]) pad[0] = Math.min(pad[0], Math.max(0, Math.round(ref - m[0])));
    if (!pad.some(v => v > 2)) return null;
    const ow = w + pad[1] + pad[3],
      oh = hh + pad[0] + pad[2],
      out = new Uint8ClampedArray(ow * oh * 4).fill(255);
    for (let y = 0; y < hh; y++) out.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), ((y + pad[0]) * ow + pad[3]) * 4);
    return { rgba: out, w: ow, h: oh, pad };
  }
  const toImg = (rgba, w, hh) => {
    const c = sk.newCanvas(w, hh);
    c.getContext('2d').putImageData(new ImageData(rgba, w, hh), 0, 0);
    return c;
  };
  /* la pipeline completa, uguale per l'anteprima e per il PDF.
     opts: mode, crop ('auto' | 'none' | [[x,y]×4] in 0..1), deskew, maxSide */
  function process(source, opts) {
    let w = source.width,
      hh = source.height;
    const k = opts.maxSide ? Math.min(1, opts.maxSide / Math.max(w, hh)) : 1;
    let c = sk.newCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hh * k)));
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingQuality = 'high';
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, c.width, c.height);
    cx.drawImage(source, 0, 0, c.width, c.height);
    w = c.width;
    hh = c.height;
    let rgba = cx.getImageData(0, 0, w, hh).data;
    let quad = Array.isArray(opts.crop) ? opts.crop : opts.crop === 'auto' ? sk.findQuad(c, { d: rgba, w, h: hh }) : null;
    let angle = 0;
    if (quad) {
      const qp = quad.map(([x, y]) => [x * w, y * hh]);
      let [ow, oh] = sk.quadSize(qp, w, hh);
      // non più grande del necessario (la foto ha i suoi pixel)
      let lim = Math.min(1, Math.sqrt((w * hh * 1.1) / (ow * oh)));
      // in bianco e nero una risoluzione più alta rende il testo liscio (la soglia lavora su più pixel)
      if (opts.mode === 'bw') lim = Math.max(lim, Math.min(2, (opts.minSide || 0) / Math.max(ow, oh)));
      ow = Math.max(8, Math.round(ow * lim));
      oh = Math.max(8, Math.round(oh * lim));
      // un filo di margine dentro il bordo: niente righe scure del piano lungo i lati (solo per il ritaglio automatico)
      let qw = qp;
      if (!Array.isArray(opts.crop)) {
        const Hq = sk.homography(
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
            qp,
          ),
          e = 0.004,
          at = (u, v) => {
            const z = Hq[6] * u + Hq[7] * v + 1;
            return [(Hq[0] * u + Hq[1] * v + Hq[2]) / z, (Hq[3] * u + Hq[4] * v + Hq[5]) / z];
          };
        qw = [at(e, e), at(1 - e, e), at(1 - e, 1 - e), at(e, 1 - e)];
      }
      rgba = sk.warp(rgba, w, hh, qw, ow, oh);
      w = ow;
      hh = oh;
    }
    // righe dritte: il foglio non era piatto (pinzato, tenuto in mano, imbarcato) o il ritaglio ha lasciato un filo d'inclinazione
    let lines = null;
    if (opts.straighten !== false && (quad || opts.deskew)) {
      try {
        // due passate: la prima toglie inclinazione e pancia, la seconda il poco che resta (onde più strette)
        for (let pass = 0; pass < 2; pass++) {
          const F = sk.OCRPrep.lineField({ w, h: hh, g: sk.lum(rgba, w * hh) }, pass ? { minMove: 0.25 } : {});
          if (!F) break;
          rgba = sk.OCRPrep.applyField(rgba, w, hh, F, 4, 255);
          lines = { move: Math.round(F.move) + (lines ? lines.move : 0), skew: lines ? lines.skew : +F.skew.toFixed(2), lines: F.lines, passes: pass + 1 };
        }
      } catch (e) {
        /* le righe restano com'erano */
      }
    }
    rgba = enhance(rgba, w, hh, opts.mode);
    let padded = null;
    if (quad && opts.mode !== 'orig' && opts.tidy !== false) {
      try {
        cleanEdges(rgba, w, hh);
        // lati del foglio che coincidono con il bordo della foto: lì il foglio è stato tagliato dall'inquadratura
        const onB = (a, b) =>
          (a[0] < 0.004 && b[0] < 0.004) || (a[0] > 0.996 && b[0] > 0.996) || (a[1] < 0.004 && b[1] < 0.004) || (a[1] > 0.996 && b[1] > 0.996);
        const cut = [0, 1, 2, 3].map(k => onB(quad[k], quad[(k + 1) % 4]));
        const r = recentre(rgba, w, hh, cut);
        if (r) {
          rgba = r.rgba;
          w = r.w;
          hh = r.h;
          padded = r.pad;
        }
      } catch (e) {
        /* resta com'è */
      }
    }
    let out = toImg(rgba, w, hh);
    if (opts.deskew && !quad && !lines) {
      angle = sk.OCRPrep.estimateSkew({ w, h: hh, g: sk.lum(rgba, w * hh) });
      if (Math.abs(angle) >= 0.3 && Math.abs(angle) < 9.9) {
        const r = sk.OCRPrep.rotateCanvas(out, -angle);
        out.width = out.height = 0;
        out = r.canvas;
      } else angle = 0;
    }
    c.width = c.height = 0;
    return { canvas: out, quad, angle, info: { lines, padded } };
  }

  Object.assign(sk, { enhance, process });
}
