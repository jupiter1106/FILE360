/* Analisi della pagina per l'OCR: componenti, filetti, catene e caratteristiche dei gruppi */
export function layoutRK() {
  const median = a => {
    if (!a.length) return 0;
    const t = Float64Array.from(a).sort();
    return t[t.length >> 1];
  };
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const cv = a => {
    if (a.length < 2) return 0;
    const m = mean(a);
    return m ? Math.sqrt(mean(a.map(v => (v - m) ** 2))) / m : 0;
  };

  /* ---------- filetti lunghi (righe, cornici, bordi): si tolgono prima delle componenti ---------- */
  function rules(ink, W, H, s) {
    const out = new Uint8Array(W * H),
      minL = Math.round(25 * s),
      maxT = Math.max(2, Math.round(2.2 * s));
    // orizzontali: corse lunghe; verticali: idem sulle colonne. Solo se lo spessore resta sottile.
    for (let y = 0; y < H; y++) {
      let x = 0;
      const o = y * W;
      while (x < W) {
        if (!ink[o + x]) {
          x++;
          continue;
        }
        let x1 = x;
        while (x1 < W && ink[o + x1]) x1++;
        if (x1 - x >= minL) {
          let thin = 0;
          for (let k = x; k < x1; k += 4) {
            let t = 0,
              yy = y;
            while (yy >= 0 && ink[yy * W + k]) {
              yy--;
              t++;
            }
            yy = y + 1;
            while (yy < H && ink[yy * W + k]) {
              yy++;
              t++;
            }
            if (t <= maxT) thin++;
          }
          if (thin >= ((x1 - x) / 4) * 0.7) out.fill(1, o + x, o + x1);
        }
        x = x1;
      }
    }
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H) {
        if (!ink[y * W + x]) {
          y++;
          continue;
        }
        let y1 = y;
        while (y1 < H && ink[y1 * W + x]) y1++;
        if (y1 - y >= minL) {
          let thin = 0;
          for (let k = y; k < y1; k += 4) {
            let t = 0,
              xx = x;
            while (xx >= 0 && ink[k * W + xx]) {
              xx--;
              t++;
            }
            xx = x + 1;
            while (xx < W && ink[k * W + xx]) {
              xx++;
              t++;
            }
            if (t <= maxT) thin++;
          }
          if (thin >= ((y1 - y) / 4) * 0.7) for (let k = y; k < y1; k++) out[k * W + x] = 1;
        }
        y = y1;
      }
    }
    // le righe hanno uno spessore: si allarga di un pixel dove l'inchiostro continua
    return out;
  }

  /* ---------- componenti connesse (8-vicini) con statistiche per la classificazione ---------- */
  function components(img, ink, s) {
    const { w: W, h: H, g } = img;
    const lab = new Int32Array(W * H).fill(-1);
    const par = [];
    const find = i => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
    let prev = [],
      cur = [];
    const runs = [];
    for (let y = 0; y < H; y++) {
      cur = [];
      let x = 0;
      const o = y * W;
      while (x < W) {
        if (!ink[o + x]) {
          x++;
          continue;
        }
        let x1 = x;
        while (x1 < W && ink[o + x1]) x1++;
        const id = par.length;
        par.push(id);
        cur.push([x, x1, id]);
        runs.push(y, x, x1, id);
        for (const [a, b, j] of prev)
          if (a <= x1 && b >= x) {
            const r1 = find(id),
              r2 = find(j);
            if (r1 !== r2) par[Math.max(r1, r2)] = Math.min(r1, r2);
          }
        x = x1;
      }
      prev = cur;
    }
    // etichette compatte
    const map = new Map();
    const ccs = [];
    for (let k = 0; k < runs.length; k += 4) {
      const y = runs[k],
        x0 = runs[k + 1],
        x1 = runs[k + 2],
        r = find(runs[k + 3]);
      let c = map.get(r);
      if (c === undefined) {
        c = ccs.length;
        map.set(r, c);
        ccs.push({
          id: c,
          x0: x0,
          x1: x1,
          y0: y,
          y1: y + 1,
          area: 0,
          hr: 0,
          dark: 0,
          sw: 0,
          sw2: 0,
          ori: new Float32Array(8),
          edge: 0,
          st: 0,
          stw: 0,
          stn: 0,
          s2: 0,
          s2w: 0,
          s2n: 0,
          sh: 0,
          shw: 0,
          shn: 0,
        });
      }
      const q = ccs[c];
      if (x0 < q.x0) q.x0 = x0;
      if (x1 > q.x1) q.x1 = x1;
      if (y + 1 > q.y1) q.y1 = y + 1;
      q.area += x1 - x0;
      q.hr++;
      const o = y * W;
      for (let x = x0; x < x1; x++) {
        lab[o + x] = c;
        q.dark += g[o + x];
      }
    }
    // spessore del tratto per pixel: min(corsa orizzontale, corsa verticale)
    const hrun = new Uint16Array(W * H),
      vrun = new Uint16Array(W * H);
    for (let y = 0; y < H; y++) {
      const o = y * W;
      let x = 0;
      while (x < W) {
        if (!ink[o + x]) {
          x++;
          continue;
        }
        let x1 = x;
        while (x1 < W && ink[o + x1]) x1++;
        hrun.fill(Math.min(65535, x1 - x), o + x, o + x1);
        x = x1;
      }
    }
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H) {
        if (!ink[y * W + x]) {
          y++;
          continue;
        }
        let y1 = y;
        while (y1 < H && ink[y1 * W + x]) y1++;
        for (let k = y; k < y1; k++) vrun[k * W + x] = Math.min(65535, y1 - y);
        y = y1;
      }
    }
    for (let y = 1; y < H - 1; y++) {
      const o = y * W;
      for (let x = 1; x < W - 1; x++) {
        const c = lab[o + x];
        if (c < 0) continue;
        const q = ccs[c],
          sw = Math.min(hrun[o + x], vrun[o + x]);
        q.sw += sw;
        q.sw2 += sw * sw;
        // bordo: orientamento del gradiente (Sobel sul grigio), pesato con la sua forza
        if (lab[o + x - 1] < 0 || lab[o + x + 1] < 0 || lab[o + x - W] < 0 || lab[o + x + W] < 0) {
          const gx = g[o + x + 1 - W] + 2 * g[o + x + 1] + g[o + x + 1 + W] - (g[o + x - 1 - W] + 2 * g[o + x - 1] + g[o + x - 1 + W]);
          const gy = g[o + x - 1 + W] + 2 * g[o + x + W] + g[o + x + 1 + W] - (g[o + x - 1 - W] + 2 * g[o + x - W] + g[o + x + 1 - W]);
          const m = Math.abs(gx) + Math.abs(gy);
          if (m < 40) continue;
          let a = Math.atan2(gy, gx);
          if (a < 0) a += Math.PI;
          const b = Math.min(7, Math.floor((a / Math.PI) * 8 + 0.5) % 8);
          q.ori[b] += m;
          q.edge++;
          // angolo fine dei bordi quasi verticali (aste) e quasi orizzontali: nella stampa è lo stesso per tutte le lettere della riga
          const ax = Math.abs(gx),
            ay = Math.abs(gy);
          if (ay < 0.45 * ax) {
            const t = Math.atan(gy / gx);
            q.st += m * t;
            q.stw += m;
            q.stn++;
            if (ay < 0.2 * ax) {
              q.s2 += m * t;
              q.s2w += m;
              q.s2n++;
            }
          } else if (ax < 0.45 * ay) {
            q.sh -= m * Math.atan(gx / gy);
            q.shw += m;
            q.shn++;
          }
        }
      }
    }
    for (const q of ccs) {
      q.w = q.x1 - q.x0;
      q.h = q.y1 - q.y0;
      q.swm = q.sw / q.area;
      q.swcv = Math.sqrt(Math.max(0, q.sw2 / q.area - q.swm * q.swm)) / Math.max(0.5, q.swm);
      q.dark /= q.area;
      q.fill = q.area / (q.w * q.h);
    }
    return { lab, ccs };
  }

  /* ---------- punti di una stampante a matrice: tanti puntini tondi a passo regolare ---------- */
  function dotCells(ccs, W, H, s) {
    const isDot = q => q.w <= 2.6 * s && q.h <= 2.6 * s && q.w >= 0.35 * s && q.h >= 0.35 * s && q.w / q.h > 0.5 && q.w / q.h < 2 && q.fill > 0.45;
    const cell = Math.round(14 * s),
      gw = Math.ceil(W / cell),
      gh = Math.ceil(H / cell);
    const grid = Array.from({ length: gw * gh }, () => []);
    for (const q of ccs)
      if (isDot(q)) {
        q.dot = true;
        grid[Math.floor((q.y0 + q.y1) / 2 / cell) * gw + Math.floor((q.x0 + q.x1) / 2 / cell)].push(q);
      }
    const on = new Uint8Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) {
      const d = grid[i];
      if (d.length < 25) continue;
      // distanza dal puntino più vicino: a passo regolare il coefficiente di variazione è basso
      const nn = d.map(a => {
        let m = 1e9;
        for (const b of d)
          if (b !== a) {
            const v = Math.hypot((a.x0 + a.x1 - b.x0 - b.x1) / 2, (a.y0 + a.y1 - b.y0 - b.y1) / 2);
            if (v < m) m = v;
          }
        return m;
      });
      const m = median(nn);
      if (m > 2.2 * s) continue;
      const ok = nn.filter(v => Math.abs(v - m) < m * 0.35).length / nn.length;
      if (ok > 0.6) on[i] = 1;
    }
    // zone: celle accese unite
    const out = [];
    const seen = new Uint8Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) {
      if (!on[i] || seen[i]) continue;
      const st = [i];
      seen[i] = 1;
      let x0 = 1e9,
        y0 = 1e9,
        x1 = 0,
        y1 = 0;
      while (st.length) {
        const p = st.pop(),
          x = p % gw,
          y = (p - x) / gw;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
            const q = yy * gw + xx;
            if (on[q] && !seen[q]) {
              seen[q] = 1;
              st.push(q);
            }
          }
      }
      out.push({ x0: x0 * cell, y0: y0 * cell, x1: Math.min(W, (x1 + 1) * cell), y1: Math.min(H, (y1 + 1) * cell) });
    }
    // allarga alla zona effettiva dei puntini
    for (const r of out) {
      let a = 1e9,
        b = 1e9,
        c = 0,
        d = 0;
      for (const q of ccs)
        if (q.dot && q.x0 >= r.x0 - cell && q.x1 <= r.x1 + cell && q.y0 >= r.y0 - cell && q.y1 <= r.y1 + cell) {
          a = Math.min(a, q.x0);
          b = Math.min(b, q.y0);
          c = Math.max(c, q.x1);
          d = Math.max(d, q.y1);
        }
      if (c) {
        r.x0 = a;
        r.y0 = b;
        r.x1 = c;
        r.y1 = d;
      }
    }
    return out;
  }

  /* ---------- catene di componenti: righe orizzontali e verticali ---------- */
  function chains(ccs, W, H, s) {
    const C = ccs.filter(q => !q.dot && !q.rule && q.h >= 2.2 * s && q.w >= 0.5 * s && q.h <= 90 * s && q.w <= 400 * s);
    const cell = Math.round(20 * s),
      gw = Math.ceil(W / cell),
      gh = Math.ceil(H / cell);
    const grid = new Map();
    const key = (x, y) => y * gw + x;
    for (const q of C)
      for (let y = Math.floor(q.y0 / cell); y <= Math.floor((q.y1 - 1) / cell); y++)
        for (let x = Math.floor(q.x0 / cell); x <= Math.floor((q.x1 - 1) / cell); x++) {
          const k = key(x, y);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(q);
        }
    const near = (q, rx, ry) => {
      const out = new Set();
      for (let y = Math.max(0, Math.floor((q.y0 - ry) / cell)); y <= Math.min(gh - 1, Math.floor((q.y1 + ry) / cell)); y++)
        for (let x = Math.max(0, Math.floor((q.x0 - rx) / cell)); x <= Math.min(gw - 1, Math.floor((q.x1 + rx) / cell)); x++)
          for (const o of grid.get(key(x, y)) || []) if (o !== q) out.add(o);
      return out;
    };
    const N = C.length,
      idx = new Map(C.map((q, i) => [q, i]));
    const pH = Array.from({ length: N }, (_, i) => i),
      pV = Array.from({ length: N }, (_, i) => i);
    const find = (p, i) => {
      while (p[i] !== i) i = p[i] = p[p[i]];
      return i;
    };
    const uni = (p, a, b) => {
      a = find(p, a);
      b = find(p, b);
      if (a !== b) p[Math.max(a, b)] = Math.min(a, b);
    };
    for (const q of C) {
      // vicino a destra (riga orizzontale) e sotto (riga verticale): il più vicino che si allinea
      let bH = null,
        dH = 1e9,
        bV = null,
        dV = 1e9;
      for (const o of near(q, 1.3 * Math.max(q.h, 8 * s), 1.3 * Math.max(q.w, 8 * s))) {
        const sz = Math.max(q.h, o.h);
        const ov = Math.min(q.y1, o.y1) - Math.max(q.y0, o.y0),
          gap = o.x0 - q.x1;
        if (o.x0 > q.x0 && gap > -0.25 * sz && gap < 0.9 * sz && ov > 0.45 * Math.min(q.h, o.h) && Math.max(q.h, o.h) < 3.2 * Math.min(q.h, o.h) && gap < dH) {
          dH = gap;
          bH = o;
        }
        const szv = Math.max(q.w, o.w);
        const ovx = Math.min(q.x1, o.x1) - Math.max(q.x0, o.x0),
          gv = o.y0 - q.y1;
        if (o.y0 > q.y0 && gv > -0.25 * szv && gv < 0.9 * szv && ovx > 0.45 * Math.min(q.w, o.w) && Math.max(q.w, o.w) < 3.2 * Math.min(q.w, o.w) && gv < dV) {
          dV = gv;
          bV = o;
        }
      }
      if (bH) uni(pH, idx.get(q), idx.get(bH));
      if (bV) uni(pV, idx.get(q), idx.get(bV));
    }
    const nH = new Map(),
      nV = new Map();
    for (let i = 0; i < N; i++) {
      const a = find(pH, i),
        b = find(pV, i);
      nH.set(a, (nH.get(a) || 0) + 1);
      nV.set(b, (nV.get(b) || 0) + 1);
    }
    // ogni componente sta nella catena più lunga (a parità, orizzontale)
    const groups = new Map();
    for (let i = 0; i < N; i++) {
      const a = find(pH, i),
        b = find(pV, i),
        h = nH.get(a),
        v = nV.get(b);
      const vert = v > h && v >= 4;
      const k = vert ? 'v' + b : 'h' + a;
      if (!groups.has(k)) groups.set(k, { vert, ccs: [] });
      groups.get(k).ccs.push(C[i]);
    }
    // le catene verticali tenute devono restare coerenti: i membri rimasti fuori tornano orizzontali da soli
    const out = [];
    for (const gp of groups.values()) {
      if (gp.vert && gp.ccs.length < 4) {
        for (const q of gp.ccs) out.push({ vert: false, ccs: [q] });
        continue;
      }
      out.push(gp);
    }
    return out;
  }

  /* ---------- caratteristiche di un gruppo (nel suo verso: per le catene verticali si scambiano gli assi) ---------- */
  function features(gp, s) {
    const cc = gp.ccs,
      v = gp.vert;
    const ext = q => (v ? q.w : q.h),
      len = q => (v ? q.h : q.w),
      lo = q => (v ? q.x0 : q.y0),
      hi = q => (v ? q.x1 : q.y1),
      a0 = q => (v ? q.y0 : q.x0),
      a1 = q => (v ? q.y1 : q.x1);
    const hs = cc.map(ext),
      mh = median(hs) || 1;
    // altezze: solo le componenti «lettera» (via punti e virgole)
    const big = cc.filter(q => ext(q) > mh * 0.45);
    const bh = big.map(ext);
    // linea di base e linea alta (nei due lati: il verso delle righe verticali non è noto): retta robusta con pendenza
    const fitSide = vals => {
      if (big.length < 3) return { ok: 0, slope: 0 };
      const xs = big.map(q => (a0(q) + a1(q)) / 2),
        ys = vals;
      const mx = mean(xs),
        my = mean(ys);
      let sxx = 0,
        sxy = 0;
      for (let i = 0; i < xs.length; i++) {
        sxx += (xs[i] - mx) ** 2;
        sxy += (xs[i] - mx) * (ys[i] - my);
      }
      let sl = sxx ? sxy / sxx : 0;
      // pendenza robusta: mediana delle pendenze tra coppie lontane
      const sls = [];
      for (let i = 0; i < xs.length; i++)
        for (let j = i + 1; j < Math.min(xs.length, i + 6); j++) if (Math.abs(xs[j] - xs[i]) > mh) sls.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
      if (sls.length) sl = median(sls);
      const res = ys.map((y, i) => y - sl * (xs[i] - mx));
      const mr = median(res);
      return { ok: res.filter(r => Math.abs(r - mr) < 0.1 * mh).length / res.length, slope: sl };
    };
    const bot = fitSide(big.map(hi)),
      top = fitSide(big.map(lo));
    const ordered = [...cc].sort((p, q) => a0(p) - a0(q));
    const gaps = [];
    for (let i = 1; i < ordered.length; i++) gaps.push((a0(ordered[i]) - a1(ordered[i - 1])) / mh);
    const area = cc.reduce((t, q) => t + q.area, 0);
    const sw = cc.reduce((t, q) => t + q.sw, 0) / area,
      sw2 = cc.reduce((t, q) => t + q.sw2, 0) / area;
    const ori = new Float32Array(8);
    let edge = 0;
    for (const q of cc) {
      for (let k = 0; k < 8; k++) ori[k] += q.ori[k];
      edge += q.edge;
    }
    const ot = ori.reduce((a, b) => a + b, 0) || 1;
    const hv = (ori[0] + ori[4]) / ot; // bordi orizzontali e verticali (nel riferimento della pagina: per 90° si scambiano, la somma no)
    let ent = 0;
    for (let k = 0; k < 8; k++) {
      const p = ori[k] / ot;
      if (p > 0) ent -= p * Math.log2(p);
    }
    // asimmetria delle diagonali: pendenza dominante (corsivo, scrittura inclinata)
    const diag = Math.abs(ori[1] + ori[2] - ori[5] - ori[6]) / ot;
    const x0 = Math.min(...cc.map(q => q.x0)),
      x1 = Math.max(...cc.map(q => q.x1)),
      y0 = Math.min(...cc.map(q => q.y0)),
      y1 = Math.max(...cc.map(q => q.y1));
    const L = v ? y1 - y0 : x1 - x0,
      T = v ? x1 - x0 : y1 - y0;
    // complessità del contorno: bordi per unità d'inchiostro, rispetto allo spessore del tratto
    const perim = (edge / Math.max(1, area)) * sw;
    // forma lettera per lettera: nella stampa le aste hanno tutte lo stesso angolo, le altezze si ripetono identiche
    // (corpo x, ascendenti, maiuscole) e le lettere dello stesso tipo poggiano sulla stessa linea; a mano ogni lettera è diversa.
    // Si confrontano le lettere vicine (la curvatura della pagina e l'inclinazione cambiano piano: non contano)
    const stA = q => (v ? q.sh / q.shw : q.st / q.stw),
      stN = q => (v ? q.shn : q.stn);
    const stq = ordered.filter(q => ext(q) > mh * 0.45 && stN(q) >= 0.8 * mh);
    const dj = [];
    for (let i = 1; i < stq.length; i++) dj.push((Math.abs(stA(stq[i]) - stA(stq[i - 1])) * 180) / Math.PI);
    const bq = ordered.filter(q => ext(q) > mh * 0.45);
    const db = [],
      dv = [];
    for (let i = 1; i < bq.length; i++) {
      const p = bq[i - 1],
        q = bq[i];
      if (Math.abs(ext(p) - ext(q)) < 0.15 * Math.max(ext(p), ext(q))) {
        db.push(Math.abs(hi(q) - hi(p)) / mh);
        dv.push(Math.max(0, Math.max(Math.abs(hi(q) - hi(p)), Math.abs(lo(q) - lo(p))) - 1) / mh);
      }
    }
    const sq2 = ordered.filter(q => !v && ext(q) > mh * 0.45 && q.s2n >= 0.6 * mh),
      dj2 = [];
    for (let i = 1; i < sq2.length; i++) dj2.push((Math.abs(sq2[i].s2 / sq2[i].s2w - sq2[i - 1].s2 / sq2[i - 1].s2w) * 180) / Math.PI);
    const hq = bh.length >= 3 ? bh.filter((h, i) => bh.some((k, j) => j !== i && Math.abs(k - h) <= Math.max(1, 0.04 * h))).length / bh.length : -1;
    return {
      n: cc.length,
      logn: Math.log(cc.length),
      sizePt: mh / s,
      hcv: cv(bh),
      base: Math.max(bot.ok, top.ok),
      base2: Math.min(bot.ok, top.ok),
      slope: (Math.abs(Math.atan(Math.abs(bot.ok >= top.ok ? bot.slope : top.slope))) * 180) / Math.PI,
      gapcv: cv(gaps.map(g => Math.max(0, g + 0.3))),
      gapm: median(gaps),
      wh: median(cc.map(q => len(q) / Math.max(1, ext(q)))),
      maxwh: Math.max(...cc.map(q => len(q) / Math.max(1, ext(q)))),
      density: cc.length / Math.max(1, L / mh),
      fill: area / Math.max(1, L * T),
      swRel: sw / mh,
      swPt: sw / s,
      swcv: Math.sqrt(Math.max(0, sw2 - sw * sw)) / Math.max(0.5, sw),
      dv: dv.length >= 2 ? median(dv) : -1,
      dvm: dv.length >= 2 ? mean(dv) : -1,
      exact: dv.length >= 2 ? dv.filter(x => x === 0).length / dv.length : -1,
      jit2: dj2.length >= 2 ? median(dj2) : -1,
      njit2: dj2.length,
      jit: dj.length >= 2 ? median(dj) : -1,
      njit: dj.length,
      bjit: db.length >= 2 ? median(db) : -1,
      nbjit: db.length,
      hq,
      hv,
      ent,
      diag,
      perim,
      dark: cc.reduce((t, q) => t + q.dark * q.area, 0) / area,
      darkcv: cv(cc.map(q => q.dark)),
      aspect: L / Math.max(1, T),
      vert: v ? 1 : 0,
      box: { x0, y0, x1, y1 },
    };
  }
  const FEATS = [
    'logn',
    'sizePt',
    'hcv',
    'base',
    'base2',
    'slope',
    'gapcv',
    'gapm',
    'wh',
    'maxwh',
    'density',
    'fill',
    'swRel',
    'swPt',
    'swcv',
    'hv',
    'ent',
    'diag',
    'perim',
    'dark',
    'darkcv',
    'aspect',
    'rdark',
    'rsize',
    'rsw',
  ];

  /* ---------- analisi completa ---------- */
  function analyze(img, s, o = {}) {
    const { w: W, h: H, g } = img,
      thr = o.thr ?? 160;
    const t0 = Date.now();
    const ink = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) ink[i] = g[i] < thr ? 1 : 0;
    const rl = rules(ink, W, H, s);
    for (let i = 0; i < W * H; i++) if (rl[i]) ink[i] = 0;
    const { lab, ccs } = components(img, ink, s);
    const t1 = Date.now();
    const dots = dotCells(ccs, W, H, s);
    // sporco: componenti minuscole fuori dalle zone a punti
    for (const q of ccs) if (q.area < (0.5 * s) ** 2 && !q.dot) q.noise = true;
    const gps = chains(
      ccs.filter(q => !q.noise && !(q.dot && dots.some(r => q.x0 >= r.x0 && q.x1 <= r.x1 && q.y0 >= r.y0 && q.y1 <= r.y1))),
      W,
      H,
      s,
    );
    const t2 = Date.now();
    const groups = gps.map(gp => ({ ...gp, f: features(gp, s) }));
    // misure relative alla pagina (il testo stampato è la maggioranza): scuro e corpo rispetto alla mediana pesata
    const wmed = key => {
      const a = [];
      for (const gp of groups) if (gp.f.n >= 3) for (let k = 0; k < Math.min(gp.f.n, 60); k++) a.push(gp.f[key]);
      return median(a);
    };
    const md = wmed('dark') || 60,
      ms = wmed('sizePt') || 8,
      mw = wmed('swPt') || 0.5;
    for (const gp of groups) {
      gp.f.rdark = gp.f.dark - md;
      gp.f.rsize = Math.log(gp.f.sizePt / ms);
      gp.f.rsw = Math.log(gp.f.swPt / mw);
    }
    // componenti molto grandi (immagini, firme lunghe, loghi): caratteristiche proprie
    return { W, H, ccs, lab, dots, groups, rules: rl, ms: { cc: t1 - t0, group: t2 - t1, feat: Date.now() - t2 } };
  }
  /* prova di lettura: le parole dell'OCR (pagina intera) che cadono nel gruppo. words: [{text, conf, bbox:{x0,y0,x1,y1}}] (px dell'immagine)
     oconf: confidenza media pesata sulle lettere; odict: quota di lettere in parole del dizionario (o numeri); ochars: lettere lette per corpo di lunghezza */
  function ocrFeatures(groups, words, isWord) {
    for (const gp of groups) {
      const b = gp.f.box;
      let n = 0,
        cs = 0,
        dict = 0;
      for (const w of words) {
        const bb = w.bbox,
          cx = (bb.x0 + bb.x1) / 2,
          cy = (bb.y0 + bb.y1) / 2;
        if (cx < b.x0 || cx > b.x1 || cy < b.y0 || cy > b.y1) continue;
        const t = (w.text || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        const k = Math.max(1, t.length);
        n += k;
        cs += (w.conf ?? w.confidence ?? 0) * k;
        if (t.length >= 2 && (/^\d+([.,/:-]\d+)*$/.test(t) || isWord(t.toLowerCase()))) dict += k;
      }
      const L = gp.vert ? b.y1 - b.y0 : b.x1 - b.x0,
        T = Math.max(1, gp.vert ? b.x1 - b.x0 : b.y1 - b.y0);
      gp.f.oconf = n ? cs / n : 0;
      gp.f.odict = n ? dict / n : 0;
      gp.f.ochars = n / Math.max(1, L / T);
    }
  }
  return { analyze, features, chains, dotCells, rules, ocrFeatures };
}
