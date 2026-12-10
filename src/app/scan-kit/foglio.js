/* Migliora scansioni: il foglio nella foto (lati, angoli) e la carta riconosciuta dal testo */
export function scanKitFoglio(sk) {
  /* il foglio nella foto: i quattro lati del documento.
     1) i bordi (gradiente su luminanza e colore, assottigliati) a ~640 px;
     2) i lati possibili: rette trovate con una trasformata di Hough che vota solo nella direzione del bordo, più i
        contorni delle zone chiare e i bordi della foto (se il foglio esce dall'inquadratura);
     3) ogni quadrilatero possibile si giudica da quanto bordo vero c'è lungo i suoi lati, con la direzione giusta e
        lo stesso verso (carta più chiara o più scura del piano) per tutto il lato;
     4) il migliore si rifinisce alla risoluzione piena: punti di bordo lungo ogni lato (escluse le estremità, dove
        ci sono angoli arrotondati, pieghe o dita), retta robusta, angoli = incroci delle rette.
     Restituisce gli angoli (alto-sx, alto-dx, basso-dx, basso-sx) in coordinate 0..1, oppure null */
  function findQuad(src, full, dbg) {
    const d1 = dbg || {},
      q = findQuad0(src, full, d1, true);
    // la via «dal testo» è sicura quando trova bordi veri; se si è appoggiata quasi solo ai bordi della foto (o non ha
    // trovato nulla) si prova anche la via classica, che vince solo con un foglio nitido (una tessera su un tavolo di legno)
    if (q && d1.score >= 0.45 && !(d1.nbBest >= 3)) return q;
    const d2 = {},
      q2 = findQuad0(src, full, d2, false);
    if (q2 && (!q || d2.score >= 0.7)) {
      if (dbg) {
        for (const k of Object.keys(dbg)) if (k !== 'full') delete dbg[k];
        Object.assign(dbg, d2, { fallback: 1 });
      }
      return q2;
    }
    return q;
  }
  function findQuad0(src, full, dbg, usePaper) {
    const W0 = src.width,
      H0 = src.height;
    const k = Math.min(1, 640 / Math.max(W0, H0)),
      sw = Math.max(16, Math.round(W0 * k)),
      sh = Math.max(16, Math.round(H0 * k));
    const c = sk.newCanvas(sw, sh),
      cx = c.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(src, 0, 0, sw, sh);
    const d = cx.getImageData(0, 0, sw, sh).data;
    c.width = c.height = 0;
    let paper = null;
    if (usePaper)
      try {
        paper = paperMap(d, sw, sh);
      } catch (e) {
        paper = null;
      }
    const E = sk.edgeMap(d, sw, sh, paper);
    const cands = [];
    if (paper && paper.M) {
      const q = sk.region(null, sw, sh, i => paper.M[i] === 1, null);
      if (q) cands.push(q);
    }
    // a) zone: la zona chiara più grande (Otsu) e la zona senza bordi attorno al centro
    const g = sk.boxBlur(sk.lum(d, sw * sh), sw, sh, 2);
    const t = sk.otsu(g);
    let border = 0,
      bn = 0;
    for (let x = 0; x < sw; x++) {
      border += (g[x] > t) + (g[(sh - 1) * sw + x] > t);
      bn += 2;
    }
    for (let y = 0; y < sh; y++) {
      border += (g[y * sw] > t) + (g[y * sw + sw - 1] > t);
      bn += 2;
    }
    if (border / bn < 0.85) {
      const q = sk.region(g, sw, sh, i => g[i] > t, null);
      if (q) cands.push(q);
    }
    {
      let seed = -1,
        sv = 1e9;
      for (let y = Math.floor(sh * 0.4); y < sh * 0.6; y++)
        for (let x = Math.floor(sw * 0.4); x < sw * 0.6; x++) {
          const i = y * sw + x;
          if (E.m[i] < sv) {
            sv = E.m[i];
            seed = i;
          }
        }
      if (seed >= 0) {
        const q = sk.region(g, sw, sh, i => E.m[i] < E.thr * 1.6, seed);
        if (q) cands.push(q);
      }
    }
    // b) rette: tutte le combinazioni di due coppie di lati opposti
    const lines = sk.houghLines(E, sw, sh);
    sk.quadsFromLines(lines, sw, sh, cands, !!(paper && paper.M));
    let best = null,
      bs = 0;
    const scored = [];
    for (const q of cands) {
      const s = sk.scoreQuad(q, E, sw, sh);
      if (s > 0.3) scored.push([s, q]);
      if (s > bs) {
        bs = s;
        best = q;
      }
    }
    if (best) {
      const bo = sk.orderQuad(best),
        cxb = (bo[0][0] + bo[2][0]) / 2,
        cyb = (bo[0][1] + bo[2][1]) / 2;
      let ba = sk.area(bo);
      const onB = q => q.filter(p => p[0] < 1.5 || p[1] < 1.5 || p[0] > sw - 2.5 || p[1] > sh - 2.5).length >= 2;
      for (const [s, q] of scored) {
        if (s < bs * (onB(q) ? 0.97 : 0.85)) continue;
        const o = sk.orderQuad(q),
          a2 = sk.area(o);
        if (a2 > ba * 1.35 && bo.every(p => sk.inQuad(o, p[0] * 0.98 + cxb * 0.02, p[1] * 0.98 + cyb * 0.02))) {
          ba = a2;
          best = q;
        }
      }
    }
    if (dbg) {
      dbg.lines = lines.length;
      dbg.cands = cands.length;
      dbg.score = bs;
      dbg.cover = paper ? paper.cover : null;
      dbg.ink = paper ? paper.ink.length : 0;
      if (dbg.full) {
        dbg.L = lines;
        dbg.M = paper && paper.M;
        dbg.inkPts = paper && paper.ink;
        dbg.sw = sw;
        dbg.sh = sh;
        dbg.top = scored
          .sort((x, y) => y[0] - x[0])
          .slice(0, 6)
          .map(([s2, q]) => [s2, sk.orderQuad(q).map(p => [p[0] / sw, p[1] / sh])]);
      }
    }
    // un foglio sopra altri fogli (una pila, una cartellina aperta): il contorno più grande è quello della pila. Tra i
    // candidati buoni che stanno dentro il migliore si prende il più piccolo che sia un foglio «chiuso»: quattro bordi
    // veri (un gradino di colore, non una riga stampata) che si fermano agli angoli e che contengono tutto il testo
    if (best && E.hull) {
      const bo = sk.orderQuad(best),
        ba = sk.area(bo),
        gx0 = (bo[0][0] + bo[1][0] + bo[2][0] + bo[3][0]) / 4,
        gy0 = (bo[0][1] + bo[1][1] + bo[2][1] + bo[3][1]) / 4;
      let pick = null,
        pa = ba * 0.93;
      for (const [s2, q] of scored) {
        if (s2 < Math.max(0.5, bs * 0.6)) continue;
        const o = sk.orderQuad(q),
          a2 = sk.area(o);
        if (a2 >= pa || a2 < ba * 0.3) continue;
        if (!o.every(pt => sk.inQuad(bo, pt[0] * 0.97 + gx0 * 0.03, pt[1] * 0.97 + gy0 * 0.03))) continue;
        if (!sk.closedSheet(o, E, sw, sh)) continue;
        pick = q;
        pa = a2;
      }
      if (pick) {
        best = pick;
        if (dbg) dbg.inner = 1;
      }
    }
    // con il testo come guida basta meno: i candidati che lo tagliano sono già esclusi
    if (!best || bs < (E.hull ? 0.26 : 0.45)) return null;
    if (dbg) {
      const bo = sk.orderQuad(best);
      dbg.nbBest = [0, 1, 2, 3].filter(i => {
        const a = bo[i],
          b = bo[(i + 1) % 4];
        return [a, b].every(p => p[0] < 2 || p[0] > sw - 3) || [a, b].every(p => p[1] < 2 || p[1] > sh - 3);
      }).length;
    }
    best = sk.extendQuad(best, E, sw, sh, lines, dbg);
    let quad = sk.orderQuad(best).map(([x, y]) => [x / sw, y / sh]);
    // rifinitura alla risoluzione piena
    if (!full) {
      const fc = sk.newCanvas(W0, H0),
        fx = fc.getContext('2d', { willReadFrequently: true });
      fx.drawImage(src, 0, 0);
      full = { d: fx.getImageData(0, 0, W0, H0).data, w: W0, h: H0 };
      fc.width = fc.height = 0;
    }
    const r = sk.refineQuad(quad, full);
    if (r) quad = r;
    if (E.hull) {
      // il testo sta tutto dentro, con un filo d'aria: un lato che lo sfiora si sposta in fuori
      const air = 0.006,
        P = quad.map(([x, y]) => [x * sw, y * sh]),
        gx = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4,
        gy = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4,
        L = [];
      for (let k = 0; k < 4; k++) {
        const a = P[k],
          b = P[(k + 1) % 4],
          len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        let nx = -(b[1] - a[1]) / len,
          ny = (b[0] - a[0]) / len;
        if (((a[0] + b[0]) / 2 - gx) * nx + ((a[1] + b[1]) / 2 - gy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        let rr = a[0] * nx + a[1] * ny,
          need = -1e9;
        for (const pt of E.hull) need = Math.max(need, pt[0] * nx + pt[1] * ny + air * Math.hypot(sw, sh));
        if (need > rr) rr = need;
        L.push({ c: nx, s: ny, r: rr });
      }
      const q2 = [0, 1, 2, 3].map(k => sk.intersect(L[(k + 3) % 4], L[k]));
      if (q2.every(Boolean)) quad = q2.map(([x, y]) => [Math.min(1, Math.max(0, x / sw)), Math.min(1, Math.max(0, y / sh))]);
    }
    return quad;
  }
  /* ---------- la carta, riconosciuta dal testo ----------
     Un documento ha il testo: dove c'è scritto, lì c'è il foglio. Dalla zona scritta si impara il colore della carta
     (la sua tinta, che resta la stessa anche dove la luce cambia) e da lì la carta si allarga finché la tinta è
     quella: è la sagoma del foglio anche quando il bordo è un'ombra sottile su un piano chiaro.
     Restituisce: M (1 = carta collegata al testo), ink (punti del testo che il foglio deve contenere), o null */
  function minMax(src, w, hh, r, isMax) {
    const t = new Uint8Array(src.length),
      o = new Uint8Array(src.length);
    for (let y = 0; y < hh; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let v = src[row + x];
        const a = Math.max(0, x - r),
          b = Math.min(w - 1, x + r);
        if (isMax) {
          for (let k = a; k <= b; k++) if (src[row + k] > v) v = src[row + k];
        } else for (let k = a; k <= b; k++) if (src[row + k] < v) v = src[row + k];
        t[row + x] = v;
      }
    }
    for (let x = 0; x < w; x++)
      for (let y = 0; y < hh; y++) {
        let v = t[y * w + x];
        const a = Math.max(0, y - r),
          b = Math.min(hh - 1, y + r);
        if (isMax) {
          for (let k = a; k <= b; k++) if (t[k * w + x] > v) v = t[k * w + x];
        } else for (let k = a; k <= b; k++) if (t[k * w + x] < v) v = t[k * w + x];
        o[y * w + x] = v;
      }
    return o;
  }
  function paperMap(d, w, hh) {
    const n = w * hh,
      md = Math.min(w, hh),
      r = Math.max(2, Math.round(md / 110));
    const ch = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      ch[0][j] = d[i];
      ch[1][j] = d[i + 1];
      ch[2][j] = d[i + 2];
    }
    // il fondo senza inchiostro: chiusura (massimo, poi minimo) di ogni canale
    const bg = ch.map(c => minMax(minMax(c, w, hh, r, true), w, hh, r, false));
    const L = sk.lum(d, n),
      bgL = new Uint8Array(n);
    for (let j = 0; j < n; j++) bgL[j] = (bg[0][j] * 77 + bg[1][j] * 150 + bg[2][j] * 29) >> 8;
    const ink = new Uint8Array(n);
    let nInk = 0;
    // l'inchiostro è molto più scuro della carta che ha intorno: la soglia si regola sui segni più netti della foto,
    // così le venature di un tavolo (poco contrasto) non passano per scrittura
    const hist = new Uint32Array(256);
    for (let j = 0; j < n; j++) {
      const v = bgL[j] - L[j];
      hist[v > 0 ? v : 0]++;
    }
    let acc = 0,
      p995 = 255;
    for (let v = 255; v >= 0; v--) {
      acc += hist[v];
      if (acc >= n * 0.005) {
        p995 = v;
        break;
      }
    }
    const tInk = Math.max(20, p995 * 0.42);
    for (let j = 0; j < n; j++)
      if (bgL[j] - L[j] > Math.max(tInk, bgL[j] * 0.13)) {
        ink[j] = 1;
        nInk++;
      }
    if (nInk < n * 0.004 || nInk > n * 0.45) return null;
    const ink0 = ink.slice();
    // solo ciò che ha la taglia di una scritta: le venature del legno, le fughe, i bordi degli oggetti sono segni lunghi
    {
      const lb = new Int32Array(n),
        stk = new Int32Array(n),
        maxH = Math.max(7, md * 0.04),
        maxW = md * 0.3;
      let k = 0;
      nInk = 0;
      for (let i0 = 0; i0 < n; i0++) {
        if (!ink[i0] || lb[i0]) continue;
        k++;
        let sp = 0,
          m0 = 0;
        stk[sp++] = i0;
        lb[i0] = k;
        let x0 = w,
          x1 = 0,
          y0 = hh,
          y1 = 0;
        const mem = [];
        while (sp) {
          const q = stk[--sp];
          mem.push(q);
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
              if (ink[t] && !lb[t]) {
                lb[t] = k;
                stk[sp++] = t;
              }
            }
        }
        let drop = y1 - y0 + 1 > maxH || x1 - x0 + 1 > maxW;
        // una scritta ha la stessa carta sopra e sotto, a destra e a sinistra; l'ombra sottile lungo il bordo di un foglio
        // ha la carta da una parte e il tavolo dall'altra: quella non è testo
        if (!drop) {
          const ya = Math.max(0, y0 - 3),
            yb = Math.min(hh - 1, y1 + 3),
            xa = Math.max(0, x0 - 3),
            xb = Math.min(w - 1, x1 + 3);
          let t = 0,
            b2 = 0,
            l2 = 0,
            r2 = 0,
            nx3 = 0,
            ny3 = 0;
          for (let x = x0; x <= x1; x++) {
            t += bgL[ya * w + x];
            b2 += bgL[yb * w + x];
            nx3++;
          }
          for (let y = y0; y <= y1; y++) {
            l2 += bgL[y * w + xa];
            r2 += bgL[y * w + xb];
            ny3++;
          }
          // si guarda attraverso il lato corto del segno (sopra/sotto per una parola): lungo il lato lungo la luce può cambiare da sé
          if (x1 - x0 >= y1 - y0 ? Math.abs(t - b2) / nx3 > 14 : Math.abs(l2 - r2) / ny3 > 14) drop = true;
        }
        if (drop) for (const q of mem) ink[q] = 0;
        else nInk += mem.length;
      }
      if (nInk < n * 0.003) return null;
    }
    // il blocco di testo principale: l'inchiostro allargato fino a fondere righe e paragrafi, poi la zona più scritta
    const R = Math.max(4, Math.round(md * 0.04)),
      blob = minMax(ink, w, hh, R, true);
    const lab = new Int32Array(n),
      stack = new Int32Array(n),
      cnt = [0];
    let id = 0;
    for (let i0 = 0; i0 < n; i0++) {
      if (!blob[i0] || lab[i0]) continue;
      id++;
      let sp = 0,
        c = 0;
      stack[sp++] = i0;
      lab[i0] = id;
      while (sp) {
        const q = stack[--sp];
        c += ink[q];
        const x = q % w,
          y = (q - x) / w;
        if (x > 0 && blob[q - 1] && !lab[q - 1]) {
          lab[q - 1] = id;
          stack[sp++] = q - 1;
        }
        if (x < w - 1 && blob[q + 1] && !lab[q + 1]) {
          lab[q + 1] = id;
          stack[sp++] = q + 1;
        }
        if (y > 0 && blob[q - w] && !lab[q - w]) {
          lab[q - w] = id;
          stack[sp++] = q - w;
        }
        if (y < hh - 1 && blob[q + w] && !lab[q + w]) {
          lab[q + w] = id;
          stack[sp++] = q + w;
        }
      }
      cnt.push(c);
    }
    let main = 1;
    for (let k = 2; k <= id; k++) if (cnt[k] > cnt[main]) main = k;
    if (cnt[main] < n * 0.003) return null;
    const keep = new Uint8Array(id + 1);
    for (let k = 1; k <= id; k++) keep[k] = cnt[k] >= cnt[main] * 0.3 ? 1 : 0;
    // il colore della carta: tinta (indipendente dalla luce) dei punti senza inchiostro dentro il blocco di testo
    const fa = j => (bg[0][j] - bg[1][j]) / (bgL[j] + 24),
      fb = j => ((bg[0][j] + bg[1][j]) / 2 - bg[2][j]) / (bgL[j] + 24);
    const sa = [],
      sb = [],
      sl = [],
      pts = [];
    const st = Math.max(1, Math.floor(Math.sqrt(n / 6000)));
    for (let y = 0; y < hh; y += st)
      for (let x = 0; x < w; x += st) {
        const j = y * w + x;
        if (!keep[lab[j]]) continue;
        if (ink[j]) {
          pts.push([x, y]);
          continue;
        }
        sa.push(fa(j));
        sb.push(fb(j));
        sl.push(bgL[j]);
      }
    if (sa.length < 40 || pts.length < 20) return null;
    const med = v => {
      const t = v.slice().sort((p, q) => p - q);
      return t[t.length >> 1];
    };
    const ma = med(sa),
      mb = med(sb),
      da = Math.max(0.012, 1.4826 * med(sa.map(v => Math.abs(v - ma)))),
      db = Math.max(0.012, 1.4826 * med(sb.map(v => Math.abs(v - mb))));
    const ml = med(sl),
      lo = Math.min(ml * 0.45, med(sl.map(v => v)) - 4 * Math.max(6, 1.4826 * med(sl.map(v => Math.abs(v - ml)))));
    const paper = new Uint8Array(n);
    for (let j = 0; j < n; j++) {
      const u = (fa(j) - ma) / da,
        v = (fb(j) - mb) / db;
      if (u * u + v * v < 12.25 && bgL[j] > lo) paper[j] = 1;
    }
    // un salto netto di luce è un confine anche quando la tinta è la stessa (foglio bianco su tavolo grigio chiaro);
    // la luce che cambia piano (ombre larghe, pieghe morbide) invece no
    {
      const gs = [];
      for (let y = 1; y < hh - 1; y += 3)
        for (let x = 1; x < w - 1; x += 3) {
          const j = y * w + x;
          gs.push(Math.abs(bgL[j + 1] - bgL[j - 1]) + Math.abs(bgL[j + w] - bgL[j - w]));
        }
      gs.sort((p2, q2) => p2 - q2);
      const gT = Math.max(9, gs[gs.length >> 1] * 4 + 5);
      for (let y = 1; y < hh - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const j = y * w + x;
          if (Math.abs(bgL[j + 1] - bgL[j - 1]) + Math.abs(bgL[j + w] - bgL[j - w]) > gT) paper[j] = 0;
        }
    }
    // la carta collegata al testo (i varchi più stretti di tre punti non si attraversano)
    {
      const er = minMax(paper, w, hh, 1, false);
      paper.set(er);
    }
    const M = new Uint8Array(n);
    let sp = 0,
      area2 = 0;
    {
      const near = minMax(ink, w, hh, 3, true);
      for (let j = 0; j < n; j++)
        if (keep[lab[j]] && near[j]) {
          M[j] = 1;
          stack[sp++] = j;
        }
    }
    while (sp) {
      const q = stack[--sp];
      area2++;
      const x = q % w,
        y = (q - x) / w;
      if (x > 0 && !M[q - 1] && paper[q - 1]) {
        M[q - 1] = 1;
        stack[sp++] = q - 1;
      }
      if (x < w - 1 && !M[q + 1] && paper[q + 1]) {
        M[q + 1] = 1;
        stack[sp++] = q + 1;
      }
      if (y > 0 && !M[q - w] && paper[q - w]) {
        M[q - w] = 1;
        stack[sp++] = q - w;
      }
      if (y < hh - 1 && !M[q + w] && paper[q + w]) {
        M[q + w] = 1;
        stack[sp++] = q + w;
      }
    }
    // piccoli buchi e frange: chiusura e apertura leggere
    const Mc = minMax(minMax(minMax(minMax(M, w, hh, 2, true), w, hh, 2, false), w, hh, 2, false), w, hh, 2, true);
    let cover = 0;
    for (let j = 0; j < n; j++) cover += Mc[j];
    // punti del testo (al più qualche centinaio) che il foglio deve contenere
    const step = Math.max(1, Math.floor(pts.length / 400)),
      inkPts = pts.filter((_, i) => i % step === 0);
    // firme, timbri e loghi (segni grandi, scartati prima) contano se stanno sulla carta: il foglio li deve contenere
    {
      const big = [];
      const s2 = Math.max(2, st);
      for (let y = 2; y < hh - 2; y += s2)
        for (let x = 2; x < w - 2; x += s2) {
          const j = y * w + x;
          if (ink0[j] && !ink[j] && Mc[j] && Mc[j - 2] && Mc[j + 2] && Mc[j - 2 * w] && Mc[j + 2 * w]) big.push([x, y]);
        }
      const st2 = Math.max(1, Math.floor(big.length / 120));
      for (let i = 0; i < big.length; i += st2) inkPts.push(big[i]);
    }
    // l'inviluppo del testo: per ogni riga e colonna il primo e l'ultimo segno «in compagnia» (attorno c'è altro inchiostro:
    // un trattino a inizio riga conta, un granello isolato o un frammento lontano no). È ciò che il foglio deve contenere per intero.
    let hl = null;
    {
      const I = new Int32Array((w + 1) * (hh + 1));
      for (let y = 0; y < hh; y++) {
        let run = 0;
        for (let x = 0; x < w; x++) {
          const j = y * w + x;
          run += ink[j] && keep[lab[j]] && Mc[j] ? 1 : 0;
          I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + run;
        }
      }
      const rad = Math.max(5, Math.round(md * 0.03)),
        K = 10;
      const solidAt = (x, y) => {
        const x0 = Math.max(0, x - rad),
          x1 = Math.min(w, x + rad + 1),
          y0 = Math.max(0, y - rad),
          y1 = Math.min(hh, y + rad + 1);
        return I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0] >= K;
      };
      const on = (x, y) => {
          const j = y * w + x;
          return ink[j] && keep[lab[j]] && Mc[j] && solidAt(x, y);
        },
        ex = []; // solo scrittura sulla carta: le venature del tavolo no
      for (let y = 0; y < hh; y++) {
        let a2 = -1,
          b2 = -1;
        for (let x = 0; x < w; x++)
          if (on(x, y)) {
            a2 = x;
            break;
          }
        if (a2 < 0) continue;
        for (let x = w - 1; x >= a2; x--)
          if (on(x, y)) {
            b2 = x;
            break;
          }
        ex.push([a2, y], [b2 + 1, y]);
      }
      for (let x = 0; x < w; x++) {
        let a2 = -1,
          b2 = -1;
        for (let y = 0; y < hh; y++)
          if (on(x, y)) {
            a2 = y;
            break;
          }
        if (a2 < 0) continue;
        for (let y = hh - 1; y >= a2; y--)
          if (on(x, y)) {
            b2 = y;
            break;
          }
        ex.push([x, a2], [x, b2 + 1]);
      }
      // firme e timbri sulla carta (segni grandi): anche loro dentro
      for (let i = inkPts.length - 1; i >= 0 && i >= inkPts.length - 130; i--) ex.push(inkPts[i].slice());
      if (ex.length >= 12) hl = sk.hull(ex);
    }
    const txt = minMax(ink, w, hh, 2, true);
    return { M: cover > n * 0.985 ? null : Mc, cover: cover / n, ink: inkPts, hull: hl, txt };
  }

  Object.assign(sk, { findQuad });
}
