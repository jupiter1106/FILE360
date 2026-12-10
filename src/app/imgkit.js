/* ImgKit: calcoli sulle immagini delle pagine */
/* =====================================================================
   Calcoli sulle immagini delle pagine (linee, tabelle, righe saltate dall'OCR).
   Solo calcoli su array: girano nella pagina e, per non rallentarla, anche nei worker (makeImgKit().toString()).
   ===================================================================== */
export function makeImgKit() {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const median = a => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1];
  };
  const pct = (a, p) => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
  };
  /* straight thin runs of ink: horizontal (dir 0) or vertical (dir 1).
     slant > 0: also lines slightly tilted or bowed (scans of books, sheets not flat on the glass) up to that slope;
     each segment then carries its centre line: pts = [[along, across]…] sampled every `st` px, fitted line across = m + k·(along − am),
     and its thickness t (ink area / length). */
  function segments(ink, W, H, minLen, maxT, vertical, slant = 0) {
    const A = vertical ? H : W,
      B = vertical ? W : H; // run along A, stack along B
    const at = vertical ? (a, b) => ink[a * W + b] : (a, b) => ink[b * W + a];
    const out = [];
    let active = [];
    for (let b = 0; b < B; b++) {
      const next = [];
      let a = 0;
      while (a < A) {
        if (!at(a, b)) {
          a++;
          continue;
        }
        let a1 = a;
        while (a1 < A && at(a1, b)) a1++;
        if (a1 - a >= minLen) {
          let seg = null;
          // linea storta e sottile: nella colonna accanto il tratto prosegue spostato (si tocca con quello di prima, non si sovrappone)
          if (slant) {
            for (const s of active)
              if (!s.hit && a <= s.la1 + 2 && a1 >= s.la0 - 2) {
                seg = s;
                break;
              }
          } else
            for (const s of active)
              if (!s.hit && Math.min(s.a1, a1) - Math.max(s.a0, a) >= 0.6 * Math.min(s.a1 - s.a0, a1 - a)) {
                seg = s;
                break;
              }
          if (seg) {
            seg.a0 = Math.min(seg.a0, a);
            seg.a1 = Math.max(seg.a1, a1);
            seg.b1 = b;
            seg.hit = true;
          } else {
            seg = { a0: a, a1, b0: b, b1: b, hit: true };
            out.push(seg);
          }
          if (slant) {
            (seg.runs ||= []).push(b, a, a1);
            seg.la0 = a;
            seg.la1 = a1;
          }
          next.push(seg);
        }
        a = a1;
      }
      for (const s of active) if (!s.hit && s.b1 >= b - 1) next.push(s);
      for (const s of next) s.hit = false;
      active = next;
    }
    if (!slant)
      return out
        .filter(s => s.b1 - s.b0 + 1 <= maxT)
        .map(s => (vertical ? { x0: s.b0, x1: s.b1 + 1, y0: s.a0, y1: s.a1 } : { x0: s.a0, x1: s.a1, y0: s.b0, y1: s.b1 + 1 }));
    const res = [],
      st = Math.max(2, Math.round(minLen / 4));
    for (const s of out) {
      const L = s.a1 - s.a0,
        R = s.runs;
      let area = 0;
      for (let i = 0; i < R.length; i += 3) area += R[i + 2] - R[i + 1];
      const t = area / L;
      if (t > maxT) continue; // macchie, bande nere: non sono linee
      const n = Math.ceil(L / st),
        sb = new Float64Array(n),
        sn = new Float64Array(n);
      for (let i = 0; i < R.length; i += 3)
        for (let k = Math.ceil((R[i + 1] - s.a0) / st); k < n && s.a0 + k * st < R[i + 2]; k++) {
          sb[k] += R[i];
          sn[k]++;
        }
      const pts = [];
      for (let k = 0; k < n; k++) if (sn[k]) pts.push([s.a0 + k * st, sb[k] / sn[k] + 0.5]);
      let sa = 0,
        sbb = 0;
      for (const p of pts) {
        sa += p[0];
        sbb += p[1];
      }
      const am = sa / pts.length,
        bm = sbb / pts.length;
      let va = 0,
        cab = 0;
      for (const p of pts) {
        va += (p[0] - am) ** 2;
        cab += (p[0] - am) * (p[1] - bm);
      }
      const k = va > 0 && L > 3 * st ? cab / va : 0;
      if (Math.abs(k) > slant || s.b1 - s.b0 + 1 > maxT + Math.abs(k) * L + 2) continue;
      res.push(
        vertical
          ? { x0: s.b0, x1: s.b1 + 1, y0: s.a0, y1: s.a1, k, m: bm, am, t, st, pts }
          : { x0: s.a0, x1: s.a1, y0: s.b0, y1: s.b1 + 1, k, m: bm, am, t, st, pts },
      );
    }
    return res;
  }

  /* ---------- tabelle: griglie di linee ---------- */
  // le tabelle di un'immagine si cercano una volta sola: chi le chiede di nuovo (Word, Excel) riceve una copia
  const memo = new WeakMap();
  const copy = v => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  function seedTables(gray, W, H, s, thr, tables) {
    memo.set(gray, { k: `${W}|${H}|${s}|${thr}`, t: copy(tables) });
  }
  function detectTables(gray, W, H, s, thr) {
    const m = memo.get(gray),
      k = `${W}|${H}|${s}|${thr}`;
    if (m && m.k === k) return copy(m.t);
    const t = detectTablesRaw(gray, W, H, s, thr);
    memo.set(gray, { k, t: copy(t) });
    return t;
  }
  /* griglie di linee. Le linee di una scansione possono essere storte, un po' incurvate, interrotte, spesse o sottili:
     ogni linea si segue per pezzi; la griglia si costruisce in coordinate «raddrizzate» (u, v) con l'inclinazione tipica
     delle verticali (sV) e delle orizzontali (sH) della tabella, e torna nell'immagine con una retta per ogni linea.
     Ogni tabella: xs/ys (posizioni delle linee al centro della tabella), celle con r0..c1 (righe/colonne unite comprese),
     x0..y1 (rettangolo di riferimento), quad (i 4 angoli veri nell'immagine: [[x,y] alto-sx, alto-dx, basso-dx, basso-sx]),
     cut (celle unite: quanta linea c'è dove la griglia è interrotta, 0 = cella unita davvero), skew { v, h, cx, cy }
     (per riportare un punto dell'immagine nel rettangolo di riferimento: x − v·(y − cy), y − h·(x − cx)), lines (pezzi delle linee). */
  function detectTablesRaw(gray, W, H, s, thr) {
    const ink = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) ink[i] = gray[i] < thr ? 1 : 0;
    const maxT = Math.max(3, Math.round(3 * s)),
      SL = 0.06; // pendenza massima ~3,4°
    const hs = segments(ink, W, H, Math.round(14 * s), maxT, false, SL);
    const vs = segments(ink, W, H, Math.round(7 * s), maxT, true, SL);
    const tol = Math.max(3, 2.5 * s);
    const across = (g, a) => g.m + g.k * (a - g.am);
    const N = hs.length + vs.length,
      par = Array.from({ length: N }, (_, i) => i);
    const find = i => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
    for (let i = 0; i < hs.length; i++)
      for (let j = 0; j < vs.length; j++) {
        const h = hs[i],
          v = vs[j];
        if (v.x1 < h.x0 - tol - 2 || v.x0 > h.x1 + tol + 2 || h.y1 < v.y0 - tol - 2 || h.y0 > v.y1 + tol + 2) continue;
        // incrocio delle due rette
        let y = across(h, (v.x0 + v.x1) / 2),
          x = across(v, y);
        y = across(h, x);
        if (x >= h.x0 - tol && x <= h.x1 + tol && y >= v.y0 - tol && y <= v.y1 + tol) par[find(i)] = find(hs.length + j);
      }
    // pezzi della stessa linea (sovrapposti o con un breve vuoto: linea interrotta nella scansione)
    const gap = 6 * s,
      same = (p, q, x0p, x1p, x0q, x1q) => {
        if (Math.max(x0p, x0q) - Math.min(x1p, x1q) > gap) return false;
        const a = (Math.max(x0p, x0q) + Math.min(x1p, x1q)) / 2; // punto di giunzione (metà della sovrapposizione o del vuoto)
        return Math.abs(across(p, a) - across(q, a)) <= tol;
      };
    for (let i = 0; i < hs.length; i++)
      for (let j = i + 1; j < hs.length; j++) {
        const p = hs[i],
          q = hs[j];
        if (Math.abs(p.m - q.m) < 40 * s && same(p, q, p.x0, p.x1, q.x0, q.x1)) par[find(i)] = find(j);
      }
    const lv = vs.map((v, j) => j).filter(j => vs[j].y1 - vs[j].y0 >= 15 * s);
    for (let i = 0; i < lv.length; i++)
      for (let j = i + 1; j < lv.length; j++) {
        const p = vs[lv[i]],
          q = vs[lv[j]];
        if (Math.abs(p.m - q.m) < 40 * s && same(p, q, p.y0, p.y1, q.y0, q.y1)) par[find(hs.length + lv[i])] = find(hs.length + lv[j]);
      }
    const groups = new Map();
    for (let i = 0; i < N; i++) {
      const r = find(i);
      if (!groups.has(r)) groups.set(r, { h: [], v: [] });
      (i < hs.length ? groups.get(r).h : groups.get(r).v).push(i < hs.length ? hs[i] : vs[i - hs.length]);
    }
    // mediana pesata con la lunghezza
    const wmed = (list, minL) => {
      const L = list
        .filter(g => g.pts.length >= 2 && g.pts[g.pts.length - 1][0] - g.pts[0][0] >= minL)
        .map(g => [g.k, g.pts.length])
        .sort((a, b) => a[0] - b[0]);
      if (!L.length) return 0;
      const tot = L.reduce((t, x) => t + x[1], 0);
      let acc = 0;
      for (const [k, w] of L) {
        acc += w;
        if (acc >= tot / 2) return k;
      }
      return 0;
    };
    const tables = [];
    for (const { h, v } of groups.values()) {
      if (h.length < 2 || v.length < 2) continue;
      const gx0 = Math.min(...h.map(g => g.x0)),
        gx1 = Math.max(...h.map(g => g.x1)),
        gy0 = Math.min(...v.map(g => g.y0)),
        gy1 = Math.max(...v.map(g => g.y1));
      const cx = (gx0 + gx1) / 2,
        cy = (gy0 + gy1) / 2;
      const sV = wmed(v, 40 * s),
        sH = wmed(h, 60 * s);
      // pezzi di ~20 pt delle linee, in coordinate raddrizzate: pos = posizione trasversale, lo..hi = estensione lungo la linea
      const P = Math.max(8, Math.round(20 * s));
      const pieces = (list, vert) => {
        const out = [];
        for (const g of list) {
          const by = new Map();
          for (const p of g.pts) {
            const k = Math.floor((p[0] - g.pts[0][0]) / P);
            if (!by.has(k)) by.set(k, []);
            by.get(k).push(p);
          }
          for (const ps of by.values()) {
            const a0 = ps[0][0],
              a1 = Math.min(ps[ps.length - 1][0] + g.st, vert ? g.y1 : g.x1),
              bm = ps.reduce((t, p) => t + p[1], 0) / ps.length;
            const bl = Math.min(...ps.map(p => p[1])) - g.t / 2,
              bh = Math.max(...ps.map(p => p[1])) + g.t / 2;
            const x = vert ? bm : (a0 + a1) / 2,
              y = vert ? (a0 + a1) / 2 : bm;
            const pos = vert ? x - sV * (y - cy) : y - sH * (x - cx),
              sh = vert ? -sH * (x - cx) : -sV * (y - cy);
            out.push({
              pos,
              lo: a0 + sh,
              hi: a1 + sh,
              x,
              y,
              t: g.t,
              img: vert ? { x0: Math.floor(bl), x1: Math.ceil(bh), y0: a0, y1: a1 } : { x0: a0, x1: a1, y0: Math.floor(bl), y1: Math.ceil(bh) },
            });
          }
        }
        return out;
      };
      const hP = pieces(h, false),
        vP = pieces(v, true);
      // linee della griglia: pezzi con la stessa posizione (catena con scarti ≤ tol); valore = media pesata
      const lines = pcs => {
        const sorted = [...pcs].sort((a, b) => a.pos - b.pos),
          out = [];
        for (const p of sorted) {
          const l = out[out.length - 1],
            w = p.hi - p.lo;
          if (l && p.pos - l.max <= tol) {
            l.max = p.pos;
            l.s += p.pos * w;
            l.w += w;
            l.pcs.push(p);
          } else out.push({ max: p.pos, s: p.pos * w, w, pcs: [p] });
        }
        return out.map(l => ({ pos: l.w ? l.s / l.w : l.max, pcs: l.pcs }));
      };
      let Y = lines(hP),
        X = lines(vP);
      const hu0 = Math.min(...hP.map(p => p.lo)),
        hu1 = Math.max(...hP.map(p => p.hi)),
        vv0 = Math.min(...vP.map(p => p.lo)),
        vv1 = Math.max(...vP.map(p => p.hi));
      if (X[0].pos - hu0 > 4 * s) X.unshift({ pos: hu0, pcs: [] });
      if (hu1 - X[X.length - 1].pos > 4 * s) X.push({ pos: hu1, pcs: [] });
      if (Y[0].pos - vv0 > 4 * s) Y.unshift({ pos: vv0, pcs: [] });
      if (vv1 - Y[Y.length - 1].pos > 4 * s) Y.push({ pos: vv1, pcs: [] });
      const cov = (L, a, b) => {
        let c = 0;
        for (const p of L.pcs) c += Math.max(0, Math.min(p.hi, b) - Math.max(p.lo, a));
        return c / Math.max(1, b - a);
      };
      // via le «linee» che non dividono davvero nemmeno una cella: tratti verticali delle lettere (I, L, T in grassetto),
      // sottolineature, trattini, segni a mano. Una divisione vera copre quasi tutta l'altezza di almeno una riga (o la larghezza di una colonna).
      for (let pass = 0; pass < 3; pass++) {
        const X2 = X.filter((x, j) => j === 0 || j === X.length - 1 || Y.slice(0, -1).some((y, i) => cov(x, y.pos, Y[i + 1].pos) > 0.6));
        const Y2 = Y.filter((y, i) => i === 0 || i === Y.length - 1 || X2.slice(0, -1).some((x, j) => cov(y, x.pos, X2[j + 1].pos) > 0.6));
        if (X2.length === X.length && Y2.length === Y.length) break;
        X = X2;
        Y = Y2;
      }
      const R = Y.length - 1,
        C = X.length - 1;
      if (R < 1 || C < 1) continue;
      const w = (X[C].pos - X[0].pos) / s,
        hh = (Y[R].pos - Y[0].pos) / s;
      if (w < 40 || hh < 12) continue;
      if (R * C === 1 && (hh > 500 || w * hh > 595 * 842 * 0.35)) continue; // cornice della pagina
      const hC = Array.from({ length: R + 1 }, (_, i) => Array.from({ length: C }, (_, j) => cov(Y[i], X[j].pos, X[j + 1].pos)));
      const vC = Array.from({ length: R }, (_, i) => Array.from({ length: C + 1 }, (_, j) => cov(X[j], Y[i].pos, Y[i + 1].pos)));
      const hE = hC.map(r => r.map(c => c > 0.6)),
        vE = vC.map(r => r.map(c => c > 0.6));
      // celle unite dove manca la linea interna, purché il gruppo sia un rettangolo
      const id = (i, j) => i * C + j,
        pp = Array.from({ length: R * C }, (_, k) => k);
      const f2 = k => {
        while (pp[k] !== k) k = pp[k] = pp[pp[k]];
        return k;
      };
      for (let i = 0; i < R; i++)
        for (let j = 0; j < C; j++) {
          if (j + 1 < C && !vE[i][j + 1]) pp[f2(id(i, j))] = f2(id(i, j + 1));
          if (i + 1 < R && !hE[i + 1][j]) pp[f2(id(i, j))] = f2(id(i + 1, j));
        }
      const grp = new Map();
      for (let i = 0; i < R; i++)
        for (let j = 0; j < C; j++) {
          const k = f2(id(i, j));
          if (!grp.has(k)) grp.set(k, []);
          grp.get(k).push([i, j]);
        }
      // ogni linea nell'immagine: retta stimata dai suoi pezzi (verticali: x = a + b·(y − cy); orizzontali: y = a + b·(x − cx))
      const fit = (L, vert) => {
        const ps = L.pcs,
          dflt = vert ? sV : sH,
          c0 = vert ? cy : cx;
        if (!ps.length) return { a: L.pos, b: dflt };
        let sw = 0,
          sa = 0,
          sb = 0;
        for (const p of ps) {
          const wt = p.hi - p.lo;
          sw += wt;
          sa += wt * (vert ? p.y : p.x);
          sb += wt * (vert ? p.x : p.y);
        }
        const am = sa / sw,
          bm = sb / sw;
        let va = 0,
          cab = 0;
        for (const p of ps) {
          const wt = p.hi - p.lo,
            a = (vert ? p.y : p.x) - am,
            b = (vert ? p.x : p.y) - bm;
          va += wt * a * a;
          cab += wt * a * b;
        }
        const span = Math.max(...ps.map(p => (vert ? p.y : p.x))) - Math.min(...ps.map(p => (vert ? p.y : p.x)));
        const b = span > 30 * s && va > 0 ? Math.max(-SL, Math.min(SL, cab / va)) : dflt;
        return { a: bm + b * (c0 - am), b };
      };
      let FX = X.map(x => fit(x, true)),
        FY = Y.map(y => fit(y, false));
      const mono = F => F.every((f, i) => !i || f.a > F[i - 1].a + 2);
      if (!mono(FX)) FX = X.map(x => ({ a: x.pos, b: sV }));
      if (!mono(FY)) FY = Y.map(y => ({ a: y.pos, b: sH }));
      const corner = (i, j) => {
        const fv = FX[j],
          fh = FY[i];
        const x = (fv.a + fv.b * (fh.a - cy - fh.b * cx)) / (1 - fv.b * fh.b);
        return [x, fh.a + fh.b * (x - cx)];
      };
      const xs = FX.map(f => f.a),
        ys = FY.map(f => f.a);
      const cells = [];
      for (const list of grp.values()) {
        const r0 = Math.min(...list.map(c => c[0])),
          r1 = Math.max(...list.map(c => c[0])) + 1,
          c0 = Math.min(...list.map(c => c[1])),
          c1 = Math.max(...list.map(c => c[1])) + 1;
        if (list.length === (r1 - r0) * (c1 - c0)) {
          // quanta linea c'è dove la cella unita è attraversata dalla griglia (scansione interrotta) o niente (cella unita davvero)
          let cut = 0;
          for (let i = r0 + 1; i < r1; i++) for (let j = c0; j < c1; j++) cut = Math.max(cut, hC[i][j]);
          for (let i = r0; i < r1; i++) for (let j = c0 + 1; j < c1; j++) cut = Math.max(cut, vC[i][j]);
          cells.push({ r0, r1, c0, c1, cut: list.length > 1 ? Math.round(cut * 100) / 100 : undefined });
        } else for (const [i, j] of list) cells.push({ r0: i, r1: i + 1, c0: j, c1: j + 1 });
      }
      for (const c of cells) {
        c.x0 = xs[c.c0];
        c.x1 = xs[c.c1];
        c.y0 = ys[c.r0];
        c.y1 = ys[c.r1];
        c.quad = [corner(c.r0, c.c0), corner(c.r0, c.c1), corner(c.r1, c.c1), corner(c.r1, c.c0)];
        c.bt = hE[c.r0].slice(c.c0, c.c1).some(Boolean);
        c.bb = hE[c.r1].slice(c.c0, c.c1).some(Boolean);
        c.bl = vE.slice(c.r0, c.r1).some(r => r[c.c0]);
        c.br = vE.slice(c.r0, c.r1).some(r => r[c.c1]);
        c.words = [];
      }
      cells.sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
      const K = [corner(0, 0), corner(0, C), corner(R, C), corner(R, 0)];
      const bbox = {
        x0: Math.min(...K.map(p => p[0])),
        y0: Math.min(...K.map(p => p[1])),
        x1: Math.max(...K.map(p => p[0])),
        y1: Math.max(...K.map(p => p[1])),
      };
      const segsOut = [...X, ...Y].flatMap(L => L.pcs.map(p => p.img));
      const th = median([...X, ...Y].flatMap(L => L.pcs.map(p => p.t))) / s;
      tables.push({
        xs,
        ys,
        R,
        C,
        cells,
        x0: xs[0],
        x1: xs[C],
        y0: ys[0],
        y1: ys[R],
        bbox,
        skew: { v: sV, h: sH, cx, cy },
        border: clamp(Math.round(th * 8), 2, 24),
        lines: segsOut,
      });
    }
    return tables;
  }

  /* segni a mano dentro una cella di tabella (crocette, spunte, sigle): inchiostro che non è testo stampato.
     cell: { quad } o { x0, y0, x1, y1 } in px; words: parole lette nella cella [{ x0, y0, x1, y1, t, conf }] (px, anche quelle scartate).
     Una «parola» di 1–2 segni molto più alta del testo (o poco sicura e isolata) è un segno; lo è anche l'inchiostro grande che
     nessuna parola copre. Restituisce { marks: [{ x0, y0, x1, y1 }], words: Set(indici delle parole che sono segni) }. */
  const SHORT_IT = new Set([
    'a',
    'e',
    'i',
    'o',
    'è',
    'é',
    'ed',
    'di',
    'da',
    'in',
    'il',
    'lo',
    'la',
    'le',
    'un',
    'al',
    'ai',
    'se',
    'si',
    'sì',
    'no',
    'né',
    'ne',
    'ma',
    'gli',
    'mi',
    'ci',
    'vi',
    'tu',
    'su',
    'n.',
    'nr',
    'es',
    'ss',
    'pp',
    'cm',
    'mm',
    'kg',
    'ml',
    'km',
  ]);
  function cellMarks(gray, W, H, s, cell, words = [], thr = 150) {
    const q = cell.quad || [
      [cell.x0, cell.y0],
      [cell.x1, cell.y0],
      [cell.x1, cell.y1],
      [cell.x0, cell.y1],
    ];
    const ins = Math.max(3, Math.round(2.5 * s));
    const bx0 = clamp(Math.floor(Math.min(q[0][0], q[3][0])), 0, W),
      bx1 = clamp(Math.ceil(Math.max(q[1][0], q[2][0])), 0, W);
    const by0 = clamp(Math.floor(Math.min(q[0][1], q[1][1])), 0, H),
      by1 = clamp(Math.ceil(Math.max(q[2][1], q[3][1])), 0, H);
    const cw = bx1 - bx0,
      ch = by1 - by0,
      none = { marks: [], words: new Set() };
    if (cw < 4 * ins || ch < 3 * ins) return none;
    const lerp = (a, b, t) => a + (b - a) * t;
    const inside = (x, y) => {
      const ty = (y - q[0][1]) / (q[3][1] - q[0][1] || 1),
        tx = (x - q[0][0]) / (q[1][0] - q[0][0] || 1);
      return (
        x > lerp(q[0][0], q[3][0], ty) + ins &&
        x < lerp(q[1][0], q[2][0], ty) - ins &&
        y > lerp(q[0][1], q[1][1], tx) + ins &&
        y < lerp(q[3][1], q[2][1], tx) - ins
      );
    };
    const ws = words.map((w, i) => ({ ...w, i, t: String(w.t ?? w.text ?? '').trim(), conf: w.conf ?? w.confidence ?? 0, h: w.y1 - w.y0 }));
    const alnum = t => (t.match(/[\p{L}\p{N}]/gu) || []).length;
    // la parola prima sulla stessa riga (per sapere se il segno è isolato)
    const prevGap = w => {
      let g = Infinity;
      for (const o of ws)
        if (o !== w && o.x1 <= w.x0 + 2 && Math.min(o.y1, w.y1) - Math.max(o.y0, w.y0) > Math.min(o.h, w.h) * 0.3) g = Math.min(g, w.x0 - o.x1);
      return g;
    };
    // inchiostro della cella (lontano dai bordi) in componenti connesse
    const lab = new Int32Array(cw * ch).fill(-1),
      comps = [];
    const stack = [];
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const k = y * cw + x;
        if (lab[k] !== -1) continue;
        if (gray[(y + by0) * W + x + bx0] >= thr || !inside(x + bx0, y + by0)) {
          lab[k] = -2;
          continue;
        }
        const c = { x0: x, y0: y, x1: x, y1: y, n: 0, t: 0 };
        lab[k] = comps.length;
        stack.push(k);
        while (stack.length) {
          const p = stack.pop(),
            px = p % cw,
            py = (p - px) / cw;
          c.n++;
          if (px < c.x0) c.x0 = px;
          if (px > c.x1) c.x1 = px;
          if (py < c.y0) c.y0 = py;
          if (py > c.y1) c.y1 = py;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const nx = px + dx,
                ny = py + dy;
              if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
              const nk = ny * cw + nx;
              if (lab[nk] !== -1) continue;
              if (gray[(ny + by0) * W + nx + bx0] >= thr || !inside(nx + bx0, ny + by0)) {
                lab[nk] = -2;
                continue;
              }
              lab[nk] = comps.length;
              stack.push(nk);
            }
        }
        c.X0 = c.x0 + bx0;
        c.Y0 = c.y0 + by0;
        c.X1 = c.x1 + bx0 + 1;
        c.Y1 = c.y1 + by0 + 1;
        comps.push(c);
      }
    // altezza vera dell'inchiostro di una parola (il riquadro dato dall'OCR può essere più alto)
    const ov = (c, w) => Math.max(0, Math.min(c.X1, w.x1) - Math.max(c.X0, w.x0)) * Math.max(0, Math.min(c.Y1, w.y1) - Math.max(c.Y0, w.y0));
    // (componenti quasi tutte dentro la parola, o grandi che la attraversano: queste contano solo per la parte dentro)
    const inkH = w => {
      let a = Infinity,
        z = -Infinity;
      const wa = (w.x1 - w.x0) * (w.y1 - w.y0);
      for (const c of comps) {
        if (c.n <= 4) continue;
        const o = ov(c, w);
        if (o >= 0.5 * (c.X1 - c.X0) * (c.Y1 - c.Y0) || o >= 0.25 * wa) {
          a = Math.min(a, Math.max(c.Y0, w.y0));
          z = Math.max(z, Math.min(c.Y1, w.y1));
        }
      }
      return z > a ? z - a : w.h;
    };
    // altezza tipica del testo stampato della cella
    const body = ws.filter(w => alnum(w.t) >= 3 && w.conf >= 50).map(inkH);
    const ref = body.length ? median(body) : 9 * s;
    const isMark = w => {
      const t = w.t,
        n = alnum(t);
      if (!t || t.length > 3 || n > 2 || /^\d+[.,)°]?$/.test(t)) return false;
      if (/^[✗✘×✓✔]$/.test(t)) return true;
      const hh = inkH(w);
      if (SHORT_IT.has(t.toLowerCase()) && (hh < ref * 1.3 || (t === t.toLowerCase() && w.conf >= 80 && hh < ref * 1.6))) return false; // «e», «a», «di» stampati (anche se un segno li tocca)
      return hh >= ref * 1.3 || (w.conf < 55 && hh >= ref * 0.8 && prevGap(w) >= ref * 1.5);
    };
    // testo stampato sicuro (le letture incerte di 1–3 segni possono essere proprio il segno a mano)
    const markW = ws.filter(isMark),
      textW = ws.filter(w => !markW.includes(w) && (w.conf >= 60 || (alnum(w.t) >= 4 && w.conf >= 40)));
    const inText = (x, y) => textW.some(w => x >= w.x0 - 1 && x <= w.x1 + 1 && y >= w.y0 - 1 && y <= w.y1 + 1);
    // quanta parte di ogni componente sta dentro le parole stampate (campionata)
    for (const c of comps) {
      let a = 0,
        b = 0;
      for (let y = c.y0; y <= c.y1; y += 2)
        for (let x = c.x0; x <= c.x1; x += 2)
          if (lab[y * cw + x] >= 0 && comps[lab[y * cw + x]] === c) {
            a++;
            if (inText(x + bx0, y + by0)) b++;
          }
      c.t = a ? b / a : 0;
    }
    const boxes = [];
    for (const w of markW) {
      const b = { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 };
      for (const c of comps)
        if (c.t < 0.5 && c.X0 < w.x1 && c.X1 > w.x0 && c.Y0 < w.y1 && c.Y1 > w.y0) {
          b.x0 = Math.min(b.x0, c.X0);
          b.y0 = Math.min(b.y0, c.Y0);
          b.x1 = Math.max(b.x1, c.X1);
          b.y1 = Math.max(b.y1, c.Y1);
        }
      boxes.push(b);
    }
    for (const c of comps) {
      const w = c.X1 - c.X0,
        hh = c.Y1 - c.Y0;
      if (c.t > 0.3 || hh < ref * 0.9 || w < ref * 0.4 || w > ref * 6 || hh > ref * 5) continue;
      if (c.n / (w * hh) > 0.4) continue; // macchia piena (timbro, carattere in grassetto): non un tratto di penna
      // casella stampata vuota (☐): tutto l'inchiostro sul contorno, angoli compresi (un cerchio a mano non ha gli angoli)
      if (w < hh * 1.6 && hh < w * 1.6) {
        const bd = Math.max(2, Math.round(Math.min(w, hh) * 0.18)),
          kd = Math.max(2, Math.round(Math.min(w, hh) * 0.08));
        let e = 0,
          a = 0;
        const k4 = [0, 0, 0, 0];
        for (let y = c.y0; y <= c.y1; y++)
          for (let x = c.x0; x <= c.x1; x++)
            if (lab[y * cw + x] >= 0 && comps[lab[y * cw + x]] === c) {
              a++;
              const L = x - c.x0 < bd,
                R = c.x1 - x < bd,
                T = y - c.y0 < bd,
                B = c.y1 - y < bd;
              const l = x - c.x0 < kd,
                r = c.x1 - x < kd,
                t = y - c.y0 < kd,
                b = c.y1 - y < kd;
              if (L || R || T || B) e++;
              if (l && t) k4[0] = 1;
              if (r && t) k4[1] = 1;
              if (r && b) k4[2] = 1;
              if (l && b) k4[3] = 1;
            }
        if (e > a * 0.92 && k4.every(Boolean)) continue;
      }
      if (markW.some(m => c.X0 < m.x1 && c.X1 > m.x0 && c.Y0 < m.y1 && c.Y1 > m.y0)) continue;
      boxes.push({ x0: c.X0, y0: c.Y0, x1: c.X1, y1: c.Y1 });
    }
    // segni vicini: uno solo
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < boxes.length && !again; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i],
            b = boxes[j],
            g = ref * 0.5;
          if (a.x0 - g < b.x1 && b.x0 - g < a.x1 && a.y0 - g < b.y1 && b.y0 - g < a.y1) {
            boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
            boxes.splice(j, 1);
            again = true;
            break;
          }
        }
    }
    // anche le letture incerte sopra un segno sono il segno
    const gone = new Set(markW.map(w => w.i));
    for (const w of ws)
      if (
        !gone.has(w.i) &&
        !textW.includes(w) &&
        alnum(w.t) <= 2 &&
        boxes.some(
          b =>
            Math.max(0, Math.min(b.x1, w.x1) - Math.max(b.x0, w.x0)) * Math.max(0, Math.min(b.y1, w.y1) - Math.max(b.y0, w.y0)) >=
            0.5 * (w.x1 - w.x0) * (w.y1 - w.y0),
        )
      )
        gone.add(w.i);
    return { marks: boxes.map(b => ({ x0: Math.floor(b.x0), y0: Math.floor(b.y0), x1: Math.ceil(b.x1), y1: Math.ceil(b.y1) })), words: gone };
  }

  function missedBands(img, data, s) {
    const { w: W, h: H, g } = img;
    const cover = new Uint8Array(W * H);
    for (const wd of data.words || []) {
      if ((wd.confidence ?? 0) < 30) continue;
      const b = wd.bbox,
        m = 2 + Math.round((b.y1 - b.y0) * 0.1);
      const x0 = clamp(b.x0 - m, 0, W),
        x1 = clamp(b.x1 + m, 0, W),
        y0 = clamp(b.y0 - m, 0, H),
        y1 = clamp(b.y1 + m, 0, H);
      for (let y = y0; y < y1; y++) cover.fill(1, y * W + x0, y * W + x1);
    }
    // le linee delle tabelle non sono testo saltato
    for (const t of detectTables(g, W, H, s, 150))
      for (const sg of t.lines)
        for (let y = Math.max(0, sg.y0 - 2); y < Math.min(H, sg.y1 + 2); y++) cover.fill(1, y * W + Math.max(0, sg.x0 - 2), y * W + Math.min(W, sg.x1 + 2));
    const longL = (data.lines || []).filter(l => l.bbox && (l.words || []).length >= 6);
    const lineH = longL.length ? Math.round(median(longL.map(l => l.bbox.y1 - l.bbox.y0))) : 0;
    const colL = longL.length
        ? pct(
            longL.map(l => l.bbox.x0),
            0.2,
          )
        : null,
      colR = longL.length
        ? pct(
            longL.map(l => l.bbox.x1),
            0.8,
          )
        : null;
    const bin = Math.max(2, Math.round(4 * s)),
      nb = Math.ceil(W / bin);
    const span = new Float32Array(H),
      lo = new Int32Array(H),
      hi = new Int32Array(H);
    for (let y = 0; y < H; y++) {
      const seen = new Uint8Array(nb);
      let n = 0,
        a = W,
        z = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (g[i] < 128 && !cover[i]) {
          const k = (x / bin) | 0;
          if (!seen[k]) {
            seen[k] = 1;
            n++;
          }
          if (x < a) a = x;
          z = x;
        }
      }
      span[y] = n / nb;
      lo[y] = a;
      hi[y] = z;
    }
    const bands = [];
    let y = 0;
    while (y < H) {
      if (span[y] < 0.12) {
        y++;
        continue;
      }
      let y1 = y;
      while (y1 < H && span[y1] >= 0.06) y1++;
      let peak = 0,
        a = W,
        z = 0;
      for (let k = y; k < y1; k++) {
        peak = Math.max(peak, span[k]);
        a = Math.min(a, lo[k]);
        z = Math.max(z, hi[k]);
      }
      const hPt = (y1 - y) / s;
      if (peak >= 0.25 && hPt >= 5 && hPt <= 30) {
        // una sola riga di testo: la fascia si stringe attorno alla parte più densa
        if (lineH && y1 - y > lineH * 1.3) {
          let best = y,
            bs = -1;
          for (let k = y; k + lineH <= y1; k++) {
            let t = 0;
            for (let q = k; q < k + lineH; q++) t += span[q];
            if (t > bs) {
              bs = t;
              best = k;
            }
          }
          y = best;
          y1 = Math.round(best + lineH);
        }
        // si rilegge tutta la larghezza della colonna di testo: l'inizio o la fine della riga possono essere sotto un timbro
        const la = Math.min(a, colL ?? a),
          za = Math.max(z, colR ?? z);
        bands.push({
          left: Math.max(0, la - 4),
          top: Math.max(0, y - Math.round(2 * s)),
          width: Math.min(W, za + 4) - Math.max(0, la - 4),
          height: Math.min(H, y1 + Math.round(2 * s)) - Math.max(0, y - Math.round(2 * s)),
        });
      }
      y = y1 + 1;
    }
    return bands;
  }
  /* parole saltate una per una: inchiostro non letto alla stessa altezza delle righe lette (tipico delle tabelle e dei
     moduli, dove una cella con una parola sola, «Roma», resta fuori dalla lettura). Riquadri da rileggere come riga unica. */
  function missedWords(img, data, s) {
    const { w: W, h: H, g } = img;
    const words = (data.words || []).filter(w => w.bbox && (w.confidence ?? 0) >= 30 && w.bbox.y1 > w.bbox.y0);
    if (words.length < 6) return [];
    const cover = new Uint8Array(W * H);
    for (const wd of words) {
      const b = wd.bbox,
        m = 2 + Math.round((b.y1 - b.y0) * 0.1);
      const x0 = clamp(b.x0 - m, 0, W),
        x1 = clamp(b.x1 + m, 0, W),
        y0 = clamp(b.y0 - m, 0, H),
        y1 = clamp(b.y1 + m, 0, H);
      for (let y = y0; y < y1; y++) cover.fill(1, y * W + x0, y * W + x1);
    }
    for (const t of detectTables(g, W, H, s, 150))
      for (const sg of t.lines)
        for (let y = Math.max(0, sg.y0 - 2); y < Math.min(H, sg.y1 + 2); y++) cover.fill(1, y * W + Math.max(0, sg.x0 - 2), y * W + Math.min(W, sg.x1 + 2));
    // righe lette: parole alla stessa altezza
    const lh = median(words.map(w => w.bbox.y1 - w.bbox.y0)),
      strips = [];
    for (const w of [...words].sort((a, b) => a.bbox.y0 + a.bbox.y1 - (b.bbox.y0 + b.bbox.y1))) {
      const cy = (w.bbox.y0 + w.bbox.y1) / 2,
        st = strips.find(t => Math.abs(t.cy - cy) < lh * 0.4);
      if (st) {
        st.y0 = Math.min(st.y0, w.bbox.y0);
        st.y1 = Math.max(st.y1, w.bbox.y1);
      } else strips.push({ cy, y0: w.bbox.y0, y1: w.bbox.y1 });
    }
    const out = [];
    for (const st of strips) {
      if (st.y1 - st.y0 > lh * 2.2) continue;
      const y0 = clamp(Math.round(st.y0 - lh * 0.15), 0, H),
        y1 = clamp(Math.round(st.y1 + lh * 0.15), 0, H);
      const col = new Uint16Array(W);
      for (let y = y0; y < y1; y++) {
        const o = y * W;
        for (let x = 0; x < W; x++) if (g[o + x] < 128 && !cover[o + x]) col[x]++;
      }
      // gruppi d'inchiostro vicini (le lettere di una parola, le parole di una cella)
      const runs = [];
      let a = -1,
        last = -1e9;
      for (let x = 0; x <= W; x++) {
        const on = x < W && col[x] > 0;
        if (on) {
          if (a < 0 || x - last > lh * 0.6) {
            if (a >= 0) runs.push([a, last + 1]);
            a = x;
          }
          last = x;
        }
      }
      if (a >= 0) runs.push([a, last + 1]);
      for (const [x0, x1] of runs) {
        const wd = x1 - x0;
        if (wd < lh * 0.9 || wd > W * 0.5) continue;
        let ink = 0,
          top = H,
          bot = 0;
        for (let y = y0; y < y1; y++) {
          const o = y * W;
          for (let x = x0; x < x1; x++)
            if (g[o + x] < 128 && !cover[o + x]) {
              ink++;
              if (y < top) top = y;
              if (y > bot) bot = y;
            }
        }
        const hh = bot - top + 1;
        if (ink < wd * lh * 0.06 || hh < lh * 0.45 || hh > lh * 1.6) continue;
        const m = Math.round(lh * 0.3);
        out.push({
          left: Math.max(0, x0 - m),
          top: Math.max(0, top - m),
          width: Math.min(W, x1 + m) - Math.max(0, x0 - m),
          height: Math.min(H, bot + 1 + m) - Math.max(0, top - m),
        });
      }
    }
    return out.slice(0, 40);
  }
  return { segments, detectTables, missedBands, missedWords, seedTables, cellMarks };
}

export const ImgKit = makeImgKit();
