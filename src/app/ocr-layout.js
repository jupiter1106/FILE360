import { OCRPrep } from './ocr-preparazione.js';
/* =====================================================================
   Analisi della pagina per l'OCR: regioni speciali di una scansione
   testo stampato · testo ruotato di 90°/270° in riquadri · scrittura a mano, firme e segni nelle celle · timbri a matrice di punti
   · curvatura delle righe vicino alla rilegatura (dewarp).
   Solo calcoli su array { w, h, g }: gira nella pagina e nei worker della preparazione (makeOCRLayout.toString()).
   Uscita per il Word e il PDF ricercabile (contratto): data.regions = [{ type, bbox, angle?, lines?, conf? }] in pixel dell'immagine preparata.
   ===================================================================== */
export function makeOCRLayout(OCRPrep) {
  /* ---------- componenti, filetti, catene e caratteristiche dei gruppi ---------- */
  const RK = (() => {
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
          if (
            o.x0 > q.x0 &&
            gap > -0.25 * sz &&
            gap < 0.9 * sz &&
            ov > 0.45 * Math.min(q.h, o.h) &&
            Math.max(q.h, o.h) < 3.2 * Math.min(q.h, o.h) &&
            gap < dH
          ) {
            dH = gap;
            bH = o;
          }
          const szv = Math.max(q.w, o.w);
          const ovx = Math.min(q.x1, o.x1) - Math.max(q.x0, o.x0),
            gv = o.y0 - q.y1;
          if (
            o.y0 > q.y0 &&
            gv > -0.25 * szv &&
            gv < 0.9 * szv &&
            ovx > 0.45 * Math.min(q.w, o.w) &&
            Math.max(q.w, o.w) < 3.2 * Math.min(q.w, o.w) &&
            gv < dV
          ) {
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
  })();
  /* ---------- riquadri di testo ruotato: catene verticali vicine, cornice attorno ---------- */
  const Rot = (() => {
    /* groups: da RegionKit.analyze; rules: maschera dei filetti (Uint8Array W*H) */
    function blocks(groups, W, H, s, rules = null) {
      const vs = groups
        .filter(g => g.vert && g.f.n >= 4 && g.f.base >= 0.5)
        .map(g => ({ ...g.f.box, th: g.f.box.x1 - g.f.box.x0, n: g.f.n, size: g.f.sizePt }));
      // catene vicine e parallele (stessa colonna di righe ruotate) → un blocco
      const par = vs.map((_, i) => i),
        find = i => {
          while (par[i] !== i) i = par[i] = par[par[i]];
          return i;
        };
      for (let i = 0; i < vs.length; i++)
        for (let j = i + 1; j < vs.length; j++) {
          const a = vs[i],
            b = vs[j],
            sz = Math.max(a.th, b.th);
          const gx = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1),
            gy = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
          if (gx < 1.6 * sz && gy < 5 * sz) par[find(i)] = find(j);
        }
      const m = new Map();
      vs.forEach((v, i) => {
        const r = find(i);
        if (!m.has(r)) m.set(r, []);
        m.get(r).push(v);
      });
      const out = [];
      for (const list of m.values()) {
        const b = {
          x0: Math.min(...list.map(v => v.x0)),
          y0: Math.min(...list.map(v => v.y0)),
          x1: Math.max(...list.map(v => v.x1)),
          y1: Math.max(...list.map(v => v.y1)),
          n: list.reduce((t, v) => t + v.n, 0),
          chains: list.length,
        };
        if (b.n < 8 || b.y1 - b.y0 < 40 * s) continue; // almeno una parola lunga o due righe
        // dentro i blocchi verticali non devono esserci molte righe orizzontali lunghe (sarebbe una colonna di numeri/tabella)
        const hz = groups
          .filter(g => !g.vert && g.f.n >= 4 && g.f.box.x0 >= b.x0 - 2 && g.f.box.x1 <= b.x1 + 2 && g.f.box.y0 >= b.y0 - 2 && g.f.box.y1 <= b.y1 + 2)
          .reduce((t, g) => t + g.f.n, 0);
        if (hz > b.n * 0.5) continue;
        // cornice: filetti che chiudono il blocco entro 15 pt
        if (rules) {
          const reach = Math.round(15 * s);
          const colHit = (x, a, c) => {
            let k = 0;
            for (let y = a; y < c; y += 2) if (rules[y * W + x]) k++;
            return k / Math.max(1, (c - a) / 2);
          };
          const rowHit = (y, a, c) => {
            let k = 0;
            for (let x = a; x < c; x += 2) if (rules[y * W + x]) k++;
            return k / Math.max(1, (c - a) / 2);
          };
          let fx0 = null,
            fx1 = null,
            fy0 = null,
            fy1 = null;
          for (let x = b.x0 - 1; x >= Math.max(0, b.x0 - reach); x--)
            if (colHit(x, b.y0, b.y1) > 0.6) {
              fx0 = x;
              break;
            }
          for (let x = b.x1; x < Math.min(W, b.x1 + reach); x++)
            if (colHit(x, b.y0, b.y1) > 0.6) {
              fx1 = x;
              break;
            }
          if (fx0 != null && fx1 != null) {
            for (let y = b.y0 - 1; y >= Math.max(0, b.y0 - reach * 4); y--)
              if (rowHit(y, fx0, fx1) > 0.6) {
                fy0 = y;
                break;
              }
            for (let y = b.y1; y < Math.min(H, b.y1 + reach * 4); y++)
              if (rowHit(y, fx0, fx1) > 0.6) {
                fy1 = y;
                break;
              }
            b.frame = { x0: fx0, x1: fx1 + 1, y0: fy0 ?? b.y0, y1: (fy1 ?? b.y1 - 1) + 1 };
          }
        }
        out.push(b);
      }
      return out;
    }
    /* verso: punteggio di una lettura del ritaglio girato = 2 × lettere di parole del lessico o numeri + lettere lette con
       sicurezza ≥ 75 (la lettura nel verso sbagliato dà spazzatura: lo scarto è enorme) */
    const score = (ws, isWord) =>
      ws.reduce((t, w) => {
        const c = (w.text || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        if (c.length < 2) return t;
        const d = /^\d+([./]\d+)*$/.test(c) || isWord(c.toLowerCase());
        return t + (d ? 2 : 0) * c.length + ((w.conf ?? w.confidence ?? 0) >= 75 ? c.length : 0);
      }, 0);
    return { blocks, score };
  })();
  /* ---------- scrittura a mano: decisione per gruppo e parole da togliere ---------- */
  const Hand = (() => {
    const median = a => {
      if (!a.length) return 0;
      const t = [...a].sort((x, y) => x - y);
      return t[t.length >> 1];
    };
    /* groups: [{ f: {box,...}, cls: 'hand'|'print'|'other', p }]; words: [{ text, conf, bbox }] (px); isWord(minuscolo) → bool */
    function split(groups, words, s, isWord, o = {}) {
      const hand = groups.filter(g => g.cls === 'hand' && g.p >= (o.minP ?? 0.5)).map(g => ({ ...g.f.box, size: g.f.sizePt * s, strong: !!g.strong }));
      // zone: gruppi a mano vicini uniti (una firma spezzata, una data scritta a pezzi)
      const par = hand.map((_, i) => i),
        find = i => {
          while (par[i] !== i) i = par[i] = par[par[i]];
          return i;
        };
      for (let i = 0; i < hand.length; i++)
        for (let j = i + 1; j < hand.length; j++) {
          const a = hand[i],
            b = hand[j],
            d = 1.2 * Math.max(a.size, b.size);
          if (Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) < d && Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) < d) par[find(i)] = find(j);
        }
      const zm = new Map();
      hand.forEach((h, i) => {
        const r = find(i);
        const z = zm.get(r);
        if (!z) zm.set(r, { ...h });
        else {
          z.x0 = Math.min(z.x0, h.x0);
          z.y0 = Math.min(z.y0, h.y0);
          z.x1 = Math.max(z.x1, h.x1);
          z.y1 = Math.max(z.y1, h.y1);
          z.size = Math.max(z.size, h.size);
          z.strong = z.strong || h.strong;
        }
      });
      const zones = [...zm.values()].map(z => {
        const p = Math.round(2 * s);
        return { x0: z.x0 - p, y0: z.y0 - p, x1: z.x1 + p, y1: z.y1 + p, size: z.size, strong: !!z.strong };
      });
      // gruppi riconosciuti a mano dalla forma: le parole che ci stanno sopra escono comunque, anche se lette bene
      const strongB = hand.filter(h => h.strong),
        pad = s;
      // parole stampate dentro una zona a mano (una crocetta accanto, un segno sopra): coperte dai gruppi di stampa della riga
      const printB = groups
        .filter(g => g.cls === 'print' && g.f.n >= 2 && !g.vert && (g.f.nbjit >= 3 ? g.f.exact >= 0.6 : (g.pHand ?? 1) < 0.2))
        .map(g => g.f.box);
      const onPrint = b => {
        const a = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
        let c = 0;
        for (const h of printB)
          c += Math.max(0, Math.min(b.x1, h.x1 + pad) - Math.max(b.x0, h.x0 - pad)) * Math.max(0, Math.min(b.y1, h.y1 + pad) - Math.max(b.y0, h.y0 - pad));
        return c / a >= 0.6;
      };
      const onStrong = b => {
        const a = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
        let c = 0;
        for (const h of strongB)
          c += Math.max(0, Math.min(b.x1, h.x1 + pad) - Math.max(b.x0, h.x0 - pad)) * Math.max(0, Math.min(b.y1, h.y1 + pad) - Math.max(b.y0, h.y0 - pad));
        return c / a >= 0.5;
      };
      // righe stampate di riferimento: altezza tipica delle parole sicure fuori dalle zone
      const inZone = (w, z) => {
        const b = w.bbox,
          cx = (b.x0 + b.x1) / 2,
          cy = (b.y0 + b.y1) / 2;
        return cx > z.x0 && cx < z.x1 && cy > z.y0 && cy < z.y1;
      };
      const clean = t => (t || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const sure = words.filter(w => (w.conf ?? w.confidence ?? 0) >= 80 && clean(w.text).length >= 3 && !zones.some(z => inZone(w, z)));
      const hPrint = median(sure.map(w => w.bbox.y1 - w.bbox.y0)) || 12 * s;
      const drop = new Set(),
        keep = [];
      for (const w of words) {
        const z = zones.find(z => inZone(w, z));
        if (!z) continue;
        const t = clean(w.text),
          b = w.bbox,
          hh = b.y1 - b.y0;
        if (z.strong && onStrong(b)) {
          drop.add(w);
          continue;
        }
        if (!onStrong(b) && onPrint(b) && /[\p{L}\p{N}]/u.test(t) && (w.conf ?? w.confidence ?? 0) >= 60) {
          keep.push(w);
          continue;
        }
        // resta testo: parola vera letta con sicurezza, alta come il testo stampato e allineata con parole sicure della stessa riga fuori dalla zona
        const dictOk = t.length >= 3 && (isWord(t.toLowerCase()) || /^\d+([.,/:-]\d+)*$/.test(t));
        const aligned = sure.some(
          v => Math.abs(v.bbox.y1 - b.y1) < 0.3 * hh && Math.abs(v.bbox.y1 - v.bbox.y0 - hh) < 0.35 * hh && (v.bbox.x1 < z.x0 + 4 || v.bbox.x0 > z.x1 - 4),
        );
        const printLike =
          ((w.conf ?? w.confidence ?? 0) >= (o.keepConf ?? 85) && dictOk && hh <= hPrint * 1.4 && (aligned || (w.conf ?? w.confidence ?? 0) >= 93)) ||
          // anche parole corte o fuori lessico (intestazioni, «di», «e»), se lette molto bene e allineate alla riga stampata
          ((w.conf ?? w.confidence ?? 0) >= 90 && /[\p{L}\p{N}]/u.test(t) && hh <= hPrint * 1.25 && aligned) ||
          // parola vera (anche corta: «SI», «NO») sulla linea di base di una riga stampata e alta come la stampa, in una zona non riconosciuta dalla forma
          (!z.strong &&
            (w.conf ?? w.confidence ?? 0) >= 50 &&
            t.length >= 2 &&
            isWord(t.toLowerCase()) &&
            hh <= hPrint * 1.25 &&
            hh >= hPrint * 0.7 &&
            aligned);
        if (printLike) keep.push(w);
        else drop.add(w);
      }
      return { zones, drop, keep, hPrint };
    }
    /* decisione finale per un gruppo: modello geometrico (rkClassify) + regole.
       - veto dell'OCR: testo letto bene (≥60% lettere in parole vere, confidenza ≥55) non è mai scrittura a mano
       - strisce scure attaccate al bordo pagina (ombra del coperchio/scanner) sono «altro», mai mano */
    function decide(f, classify, W, H, o = {}) {
      const c = classify(f);
      let cls = c.cls;
      const pHand = c.probs[1];
      const b = f.box,
        edge = b.y0 <= 2 || b.x0 <= 2 || b.x1 >= W - 2 || b.y1 >= H - 2;
      if (edge && f.fill > 0.4 && !(f.oconf > 0)) cls = 'other';
      // macchia piena (fascia colorata con il testo in negativo, logo, bollino): l'inchiostro a mano è un tratto sottile, mai pieno
      else if (f.n <= 2 && f.fill >= 0.6 && f.sizePt >= 6) cls = cls === 'hand' ? 'other' : cls;
      else if (f.odict >= 0.6 && f.oconf >= (o.vetoConf ?? 75)) {
        if (cls === 'hand') cls = c.probs[0] >= c.probs[2] ? 'print' : 'other';
      }
      // seconda possibilità: forma un po' da mano e lettura senza parole vere
      else if (pHand >= (o.minP ?? 0.5) || (pHand >= (o.lowP ?? 0.25) && f.odict < 0.3 && f.n >= 2)) cls = 'hand';
      else if (cls === 'hand') cls = c.probs[0] >= c.probs[2] ? 'print' : 'other';
      return { cls, p: cls === 'hand' ? pHand : c.p, pHand };
    }
    /* righe scritte a mano riconosciute dalla FORMA, senza guardare la lettura dell'OCR (un corsivo regolare si legge con
       sicurezza alta e parole vere: la confidenza non distingue la mano dalla stampa).
       I gruppi orizzontali della stessa riga (sovrapposti in altezza, vicini, corpo simile) si mettono insieme e si contano:
       - coppie di lettere vicine dello stesso tipo (altezze simili) con cima e piede allineati al pixel: nella stampa quasi
         tutte (le lettere sono copie dello stesso disegno sulla stessa linea di base); a mano quasi nessuna
       - scarto medio di cima/piede fra quelle coppie (oltre il pixel) rispetto al corpo
       e serve almeno un secondo indizio: angolo delle aste diverso da lettera a lettera, altezze che non si ripetono,
       modello geometrico che vede un po' di mano. Restituisce le righe «sicuramente a mano» (gruppi e riquadro). */
    function lines(cl, s, o = {}) {
      const gs = cl.filter(g => !g.vert && g.f.n >= 2),
        N = gs.length;
      const par = gs.map((_, i) => i),
        find = i => {
          while (par[i] !== i) i = par[i] = par[par[i]];
          return i;
        };
      for (let i = 0; i < N; i++)
        for (let j = i + 1; j < N; j++) {
          const a = gs[i].f,
            b = gs[j].f,
            A = a.box,
            B = b.box;
          const ov = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0),
            gap = Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1);
          if (
            ov > 0.6 * Math.min(A.y1 - A.y0, B.y1 - B.y0) &&
            gap < 2.5 * Math.max(a.sizePt, b.sizePt) * s &&
            Math.max(a.sizePt, b.sizePt) < 1.3 * Math.min(a.sizePt, b.sizePt)
          )
            par[find(i)] = find(j);
        }
      const m = new Map();
      gs.forEach((g, i) => {
        const r = find(i);
        if (!m.has(r)) m.set(r, []);
        m.get(r).push(g);
      });
      // la stampa di questa pagina è netta? (quota di coppie allineate al pixel nelle righe migliori: 80° percentile, pesato con le coppie)
      // Su una scansione sfocata o rovinata anche la stampa perde la regolarità: lì serve un indizio molto più forte
      const ea = [];
      for (const g of gs) if (g.f.exact >= 0) for (let k = 0; k < g.f.nbjit; k++) ea.push(g.f.exact);
      ea.sort((a, b) => a - b);
      const crisp = !ea.length || ea[Math.floor(ea.length * 0.8)] >= (o.crisp ?? 0.9);
      const out = [];
      for (const list of m.values()) {
        let P = 0,
          ex = 0,
          dv = 0,
          J = 0,
          jt = 0,
          n = 0,
          nh = 0,
          hq = 0,
          ph = 0;
        for (const g of list) {
          const f = g.f;
          n += f.n;
          ph += (g.pHand ?? 0) * f.n;
          if (f.exact >= 0) {
            P += f.nbjit;
            ex += f.exact * f.nbjit;
            dv += f.dvm * f.nbjit;
          }
          if (f.jit2 >= 0) {
            J += f.njit2;
            jt += f.jit2 * f.njit2;
          }
          if (f.hq >= 0) {
            nh += f.n;
            hq += f.hq * f.n;
          }
        }
        if (P < (o.minPairs ?? 3)) continue;
        ex /= P;
        dv /= P;
        jt = J ? jt / J : -1;
        hq = nh ? hq / nh : -1;
        ph /= n;
        const second = jt >= 1.3 || (hq >= 0 && hq <= 0.8) || ph >= 0.25;
        if (crisp ? ex <= 0.25 && dv >= 0.045 && second : ex === 0 && dv >= 0.06 && jt >= 1.5 && ((hq >= 0 && hq <= 0.8) || ph >= 0.5)) {
          const box = {
            x0: Math.min(...list.map(g => g.f.box.x0)),
            y0: Math.min(...list.map(g => g.f.box.y0)),
            x1: Math.max(...list.map(g => g.f.box.x1)),
            y1: Math.max(...list.map(g => g.f.box.y1)),
          };
          out.push({ groups: list, box, size: median(list.map(g => g.f.sizePt)), ex, dv, jit: jt, hq, ph });
        }
      }
      return out;
    }
    return { split, decide, lines };
  })();
  /* ---------- curvatura delle righe ---------- */
  const Dewarp = (() => {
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
  })();
  /* ---------- classificatore dei gruppi (regressione logistica a 3 classi: stampa / mano / altro) ---------- */
  const RK_MODEL = {
    'feats': [
      'logn',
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
      'swcv',
      'hv',
      'ent',
      'diag',
      'perim',
      'aspect',
      'rsize',
      'rsw',
      'oconf',
      'odict',
      'ochars',
    ],
    'names': ['print', 'hand', 'other'],
    'mu': [
      1.87351, 0.10454, 0.63152, 0.50211, 0.32816, 0.18422, 0.16436, 0.8778, 1.15408, 1.01139, 0.32718, 0.22615, 0.49604, 0.39655, 2.59673, 0.13305, 2.37469,
      11.27408, -0.01929, -0.01178, 59.16136, 0.64464, 1.15434,
    ],
    'sd': [
      1.51034, 0.1075, 0.44654, 0.37401, 2.18431, 0.23429, 0.24179, 0.89453, 0.97611, 0.23108, 0.18716, 0.09634, 0.14171, 0.17161, 0.30402, 0.20671, 0.27865,
      14.56405, 0.48739, 0.32067, 44.10788, 0.46964, 1.10769,
    ],
    'W': [
      [
        2.19534, 0.86137, 0.72132, -0.35864, -0.45331, -1.74565, 0.20623, 0.97807, -1.50607, 0.02267, 1.33763, 0.18037, 0.97282, -0.79541, -0.53671, -1.02526,
        -0.13543, 1.72054, -0.20846, -0.22707, 0.9624, -0.02449, -0.10134,
      ],
      [
        -2.08507, 0.12572, 0.09628, -0.48294, 0.09702, 1.1397, -0.1217, -0.85115, 1.65586, 0.24486, -0.71346, -0.79449, -1.12242, 0.46674, 1.06037, 1.33697,
        0.02858, -1.43327, -0.50237, 0.88556, -0.1885, 0.00556, 0.2933,
      ],
      [
        -0.11027, -0.98709, -0.8176, 0.84158, 0.35628, 0.60595, -0.08453, -0.12693, -0.14979, -0.26753, -0.62417, 0.61412, 0.1496, 0.32866, -0.52365, -0.31171,
        0.10685, -0.28727, 0.71083, -0.65849, -0.7739, 0.01893, -0.19196,
      ],
    ],
    'b': [2.34978, -2.22595, -0.12383],
  };
  function rkClassify(f, M = RK_MODEL) {
    const z = M.W.map((w, c) => w.reduce((t, wi, i) => t + (wi * ((f[M.feats[i]] ?? 0) - M.mu[i])) / M.sd[i], M.b[c]));
    const mx = Math.max(...z),
      e = z.map(v => Math.exp(v - mx)),
      s = e.reduce((a, b) => a + b, 0),
      p = e.map(v => v / s),
      k = p.indexOf(Math.max(...p));
    return { cls: M.names[k], p: p[k], probs: p };
  }

  const median = a => {
    if (!a.length) return 0;
    const t = Float64Array.from(a).sort();
    return t[t.length >> 1];
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* ---------- analisi della pagina prima della lettura principale (nel worker della preparazione, se c'è) ----------
     componenti e catene → riquadri ruotati → curvatura (applicata solo se misurata e se le righe diventano più nette:
     in quel caso si rifà l'analisi sull'immagine corretta). Restituisce i gruppi «leggeri» (solo caratteristiche e
     riquadro: la classificazione finale si fa dopo la lettura, con le parole), i riquadri ruotati, le zone a punti e
     la mappa della curvatura (warp), se applicata. */
  function pageLayout(img, s, { dewarp = true } = {}) {
    const t0 = Date.now();
    let A = RK.analyze(img, s),
      out = img,
      warp = null,
      dw = null;
    let rot = Rot.blocks(A.groups, A.W, A.H, s, A.rules);
    const t1 = Date.now();
    if (dewarp) {
      try {
        // prima il campo delle righe (inclinazione che cambia lungo la pagina, pancia, onde, righe che divergono): fino a due
        // passate, tenute solo se le righe diventano più nette; poi, sul risultato, la correzione fine verso la rilegatura
        let base = img,
          acc = null;
        if (typeof OCRPrep !== 'undefined' && OCRPrep.lineField) {
          const GX = 48,
            GY = 32,
            cw = img.w / GX,
            ch = img.h / GY;
          for (let pass = 0; pass < 2; pass++) {
            const Lf = OCRPrep.lineField(base, { minMove: pass ? 0.25 : 0.3 });
            if (!Lf) break;
            const D = new Float32Array((GX + 1) * GY);
            for (let r = 0; r < GY; r++) for (let c = 0; c <= GX; c++) D[r * (GX + 1) + c] = Lf.dyAt(c * cw, (r + 0.5) * ch);
            const G = { GX, GY, cw, ch, D },
              nxt = Dewarp.apply(base, G);
            if (Dewarp.sharp(nxt) < Dewarp.sharp(base) * 1.004) break;
            // due correzioni in fila: lo spostamento totale di un punto è il secondo più il primo letto dove il secondo lo manda
            if (acc) {
              const D2 = new Float32Array(D.length);
              for (let r = 0; r < GY; r++)
                for (let c = 0; c <= GX; c++) {
                  const x = c * cw,
                    y = (r + 0.5) * ch,
                    d2 = D[r * (GX + 1) + c];
                  D2[r * (GX + 1) + c] = d2 + dyAt(acc, x, y + d2);
                }
              acc = { GX, GY, cw, ch, D: D2 };
            } else acc = G;
            base = nxt;
          }
        }
        if (acc) {
          let curl = 0;
          for (let i = 0; i < acc.D.length; i++) curl = Math.max(curl, Math.abs(acc.D[i]));
          warp = { ...acc, curl: curl / s };
          out = base;
          A = null;
          A = RK.analyze(out, s);
          rot = Rot.blocks(A.groups, A.W, A.H, s, A.rules);
        }
        dw = acc ? { applied: false, curl: warp.curl } : Dewarp.dewarp(img, A.groups, s);
        if (dw.applied) {
          const F = dw.F;
          warp = { GX: F.GX, GY: F.GY, cw: F.cw, ch: F.ch, D: F.D, curl: F.curl };
          out = dw.img;
          A = null;
          A = RK.analyze(out, s);
          rot = Rot.blocks(A.groups, A.W, A.H, s, A.rules);
        }
      } catch (e) {
        console.warn('curvatura delle righe', e);
      }
    }
    const groups = A.groups.map(g => ({ vert: g.vert, f: g.f }));
    return {
      img: out,
      warp,
      groups,
      rot,
      dots: A.dots,
      ms: { analyze: t1 - t0, dewarp: Date.now() - t1 },
      curl: dw ? +(dw.curl || 0).toFixed(2) : 0,
      gain: dw && dw.gain ? +dw.gain.toFixed(3) : 0,
    };
  }
  /* mappa della curvatura: il punto (x, y) dell'immagine corretta viene da (x, y + dy) dell'immagine prima della correzione */
  function dyAt(F, x, y) {
    const { GX, GY, cw, ch, D } = F;
    const fx = Math.min(GX - 0.001, Math.max(0, x / cw)),
      gy = Math.min(GY - 1.001, Math.max(0, y / ch - 0.5));
    const x0 = Math.floor(fx),
      y0 = Math.floor(gy),
      tx = fx - x0,
      ty = gy - y0,
      v = (r, c) => D[r * (GX + 1) + c];
    return (v(y0, x0) * (1 - tx) + v(y0, x0 + 1) * tx) * (1 - ty) + (v(y0 + 1, x0) * (1 - tx) + v(y0 + 1, x0 + 1) * tx) * ty;
  }
  const unwarp = (F, x, y) => (F ? [x, y + dyAt(F, x, y)] : [x, y]);
  // la stessa correzione su un'immagine in grigi (pagina ricreata) o sui pixel a colori RGBA (pagina per il Word)
  const applyWarp = (img, F) => (F ? Dewarp.apply(img, F) : img);
  function warpRGBA(rgba, W, H, F) {
    if (!F) return rgba;
    const src = new Uint8ClampedArray(rgba),
      row = new Float32Array(W);
    for (let yb = 0; yb < H; yb += 8) {
      for (let x = 0; x < W; x++) row[x] = dyAt(F, x, yb);
      for (let y = yb; y < Math.min(H, yb + 8); y++)
        for (let x = 0; x < W; x++) {
          const sy = y + row[x],
            y0 = Math.floor(sy),
            t = sy - y0,
            o = (y * W + x) * 4;
          if (y0 < 0 || y0 >= H - 1) {
            rgba[o] = rgba[o + 1] = rgba[o + 2] = rgba[o + 3] = 255;
            continue;
          }
          const a = (y0 * W + x) * 4,
            b = a + W * 4;
          for (let c = 0; c < 4; c++) rgba[o + c] = src[a + c] * (1 - t) + src[b + c] * t;
        }
    }
    return rgba;
  }
  /* copia dell'immagine con alcune zone sbiancate (scrittura a mano, riquadri ruotati) per le riletture delle righe:
     rects = [{ x0, y0, x1, y1, keep?: [riquadri di parole stampate da lasciare] }] */
  function masked(img, rects) {
    if (!rects || !rects.length) return img;
    const { w: W, h: H } = img,
      g = new Uint8ClampedArray(img.g);
    for (const r of rects) {
      const x0 = clamp(Math.floor(r.x0), 0, W),
        x1 = clamp(Math.ceil(r.x1), 0, W),
        y0 = clamp(Math.floor(r.y0), 0, H),
        y1 = clamp(Math.ceil(r.y1), 0, H);
      for (let y = y0; y < y1; y++) g.fill(255, y * W + x0, y * W + x1);
      for (const k of r.keep || []) {
        const a = clamp(Math.floor(k.x0), 0, W),
          b = clamp(Math.ceil(k.x1), 0, W),
          c = clamp(Math.floor(k.y0), 0, H),
          d = clamp(Math.ceil(k.y1), 0, H);
        for (let y = c; y < d; y++) g.set(img.g.subarray(y * W + a, y * W + b), y * W + a);
      }
    }
    return { w: W, h: H, g };
  }
  // ritaglio (con bordo bianco) girato di 90° in senso orario (cw) o antiorario: la lettura del testo ruotato
  function cropRot(img, b, cw, border = 12) {
    const x0 = clamp(Math.floor(b.x0), 0, img.w - 1),
      y0 = clamp(Math.floor(b.y0), 0, img.h - 1),
      x1 = clamp(Math.ceil(b.x1), x0 + 1, img.w),
      y1 = clamp(Math.ceil(b.y1), y0 + 1, img.h);
    const w0 = x1 - x0,
      h0 = y1 - y0,
      W = h0 + 2 * border,
      H = w0 + 2 * border,
      g = new Uint8ClampedArray(W * H).fill(255);
    for (let y = 0; y < h0; y++)
      for (let x = 0; x < w0; x++) {
        const v = img.g[(y0 + y) * img.w + x0 + x];
        const xr = cw ? h0 - 1 - y : y,
          yr = cw ? x : w0 - 1 - x;
        g[(yr + border) * W + xr + border] = v;
      }
    // dal ritaglio girato all'immagine: (xr, yr) → (x, y)
    const back = (xr, yr) => {
      xr -= border;
      yr -= border;
      return cw ? [x0 + yr, y0 + h0 - 1 - xr] : [x0 + w0 - 1 - yr, y0 + xr];
    };
    return { img: { w: W, h: H, g }, back };
  }
  // sfocatura gaussiana leggera di un ritaglio (timbri a matrice di punti: i punti si uniscono in tratti)
  function blurCrop(img, rect, sigma = 1.5) {
    const x0 = clamp(Math.floor(rect.left), 0, img.w - 1),
      y0 = clamp(Math.floor(rect.top), 0, img.h - 1);
    const w = clamp(Math.round(rect.width), 1, img.w - x0),
      h = clamp(Math.round(rect.height), 1, img.h - y0);
    const r = Math.ceil(sigma * 2.5),
      k = [];
    let ks = 0;
    for (let i = -r; i <= r; i++) {
      const v = Math.exp((-i * i) / (2 * sigma * sigma));
      k.push(v);
      ks += v;
    }
    const tmp = new Float32Array(w * h),
      g = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let t = 0;
        for (let i = -r; i <= r; i++) t += k[i + r] * img.g[(y0 + y) * img.w + clamp(x0 + x + i, 0, img.w - 1)];
        tmp[y * w + x] = t / ks;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let t = 0;
        for (let i = -r; i <= r; i++) t += k[i + r] * tmp[clamp(y + i, 0, h - 1) * w + x];
        g[y * w + x] = t / ks;
      }
    return { img: { w, h, g }, dx: x0, dy: y0 };
  }
  /* ---------- dopo la lettura: classificazione dei gruppi con le parole lette → zone a mano ---------- */
  function handZones(groups, words, s, W, H, isWord, avoid = [], ink = null) {
    const ws = words.filter(w => w.bbox && (w.text || '').trim());
    const gs = groups.filter(
      g =>
        !avoid.some(r => {
          const b = g.f.box,
            cx = (b.x0 + b.x1) / 2,
            cy = (b.y0 + b.y1) / 2;
          return cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1;
        }),
    );
    RK.ocrFeatures(gs, ws, isWord);
    const cl = gs.map(g => {
      const c = Hand.decide(g.f, rkClassify, W, H);
      return { f: g.f, vert: g.vert, cls: c.cls, p: c.p, pHand: c.pHand };
    });
    // colore dell'inchiostro rispetto al testo stampato della pagina (solo pagine a colori)
    let pc = 0;
    if (ink) {
      for (const g of gs) g.f.chroma = ink(g.f.box);
      const a = [];
      for (const g of gs) if (g.f.n >= 4 && g.f.chroma >= 0) for (let k = 0; k < Math.min(g.f.n, 40); k++) a.push(g.f.chroma);
      a.sort((x, y) => x - y);
      pc = a.length ? a[a.length >> 1] : 0;
    } else for (const g of gs) g.f.chroma = -1;
    // righe a mano dalla forma del tratto: valgono più della lettura (anche se letta bene, la scrittura a mano resta immagine)
    const hl = Hand.lines(cl, s);
    for (const L of hl)
      for (const g of L.groups) {
        g.cls = 'hand';
        g.p = Math.max(g.p, 0.9);
        g.strong = true;
      }
    // inchiostro colorato (penna blu, rossa) su una pagina stampata in nero, con un po' di forma da mano e senza la regolarità
    // della stampa: è scrittura a mano anche se l'OCR la legge bene
    for (const g of cl) {
      const f = g.f;
      if (g.strong || g.vert || !(f.chroma >= Math.max(45, pc + 35))) continue;
      if ((f.nbjit >= 3 && f.exact >= 0.6) || (f.n <= 2 && f.fill >= 0.6)) continue;
      if (g.cls === 'hand' || (g.pHand ?? 0) >= 0.3) {
        g.cls = 'hand';
        g.p = Math.max(g.p, 0.8);
        g.strong = f.n >= 2;
        g.ink = true;
      }
    }
    // pezzi della stessa riga senza misure proprie (lettere staccate, puntini, una parola corta): seguono la riga
    for (const g of cl) {
      if (g.strong || g.vert) continue;
      const f = g.f,
        b = f.box;
      if (f.nbjit >= 3 && f.exact >= 0.6) continue;
      const L =
        hl.find(L => {
          const ov = Math.min(b.y1, L.box.y1) - Math.max(b.y0, L.box.y0),
            gap = Math.max(b.x0, L.box.x0) - Math.min(b.x1, L.box.x1);
          return ov > 0.5 * (b.y1 - b.y0) && gap < 1.5 * L.size * s && (f.n < 2 || (f.sizePt > 0.7 * L.size && f.sizePt < 1.4 * L.size));
        }) ||
        // oppure subito sotto/sopra un blocco di righe a mano, stesso corpo, senza misure proprie (una firma col nome, «Paolo» in fondo)
        (f.n >= 2 && f.nbjit < 3 && hl.length >= 2
          ? hl.find(L => {
              const hL = L.box.y1 - L.box.y0,
                vg = Math.max(b.y0 - L.box.y1, L.box.y0 - b.y1);
              return (
                vg >= 0 &&
                vg < 1.2 * hL &&
                Math.min(b.x1, L.box.x1) - Math.max(b.x0, L.box.x0) > -L.size * s &&
                f.sizePt > 0.7 * L.size &&
                f.sizePt < 1.4 * L.size
              );
            })
          : null);
      if (L) {
        g.cls = 'hand';
        g.p = Math.max(g.p, 0.6);
        g.strong = f.n >= 2;
      }
    }
    if (typeof window !== 'undefined' && Array.isArray(window.__handDbg))
      window.__handDbg.push({
        W,
        H,
        s,
        lines: hl.map(L => ({ box: L.box, ex: L.ex, dv: L.dv, jit: L.jit, hq: L.hq, ph: L.ph })),
        pc,
        groups: cl.map(g => ({ ...g.f, cls: g.cls, p: g.p, strong: !!g.strong, ink: !!g.ink, vert: g.vert ? 1 : 0, probs: rkClassify(g.f).probs })),
      });
    const sp = Hand.split(cl, ws, s, isWord);
    sp.nHand = cl.filter(g => g.cls === 'hand').length;
    // zone piccole dentro una riga stampata (alte come il testo, con parole sicure accanto sulla stessa riga): sono pezzi di stampa
    const sure = ws.filter(w => (w.conf ?? w.confidence ?? 0) >= 80 && !sp.drop.has(w));
    const inRow = z =>
      sure.some(w => {
        const b = w.bbox,
          hh = b.y1 - b.y0;
        return (
          Math.abs((b.y0 + b.y1) / 2 - (z.y0 + z.y1) / 2) < 0.5 * hh && ((b.x1 < z.x0 + 2 && z.x0 - b.x1 < 3 * hh) || (b.x0 > z.x1 - 2 && b.x0 - z.x1 < 3 * hh))
        );
      });
    // zone allineate a sinistra con una riga stampata sicura subito sopra o sotto, alta uguale (timbri, righe di un blocco stampato)
    const inBlock = z => {
      const zh = z.y1 - z.y0 - 4 * s;
      return sure.some(w => {
        const b = w.bbox,
          hh = b.y1 - b.y0;
        return Math.abs(b.x0 - (z.x0 + 2 * s)) < 1.2 * hh && Math.max(z.y0 - b.y1, b.y0 - z.y1) < 1.2 * hh && zh < 1.6 * hh && zh > 0.6 * hh;
      });
    };
    // zone in colonna con la stampa: allineate a sinistra con almeno due parole stampate sicure di altre righe, alte uguale,
    // e con stampa sicura sulla stessa riga (una cella di tabella, «Roma» sotto «Bologna» e «Bari»)
    // (anche se la forma sembrava da mano: con almeno tre parole stampate in colonna e la stessa altezza della stampa)
    const inCol = z => {
      const zh = z.y1 - z.y0 - 4 * s,
        cy = (z.y0 + z.y1) / 2,
        [lo, hi, min] = z.strong ? [0.8, 1.3, 3] : [0.6, 1.6, 2];
      const col = sure.filter(w => {
        const b = w.bbox,
          hh = b.y1 - b.y0;
        return Math.abs(b.x0 - (z.x0 + 2 * s)) < 1.2 * hh && Math.abs((b.y0 + b.y1) / 2 - cy) > hh && zh < hi * hh && zh > lo * hh;
      });
      const riga = sure.some(w => {
        const b = w.bbox;
        return Math.abs((b.y0 + b.y1) / 2 - cy) < 0.5 * (b.y1 - b.y0) && (b.x1 < z.x0 || b.x0 > z.x1);
      });
      return col.length >= min && riga;
    };
    const small = sp.zones.filter(z => (!z.strong && ((z.y1 - z.y0 < 1.5 * sp.hPrint && inRow(z)) || inBlock(z))) || inCol(z));
    if (small.length) {
      const inZ = (w, z) => {
        const b = w.bbox,
          cx = (b.x0 + b.x1) / 2,
          cy = (b.y0 + b.y1) / 2;
        return cx > z.x0 && cx < z.x1 && cy > z.y0 && cy < z.y1;
      };
      sp.zones = sp.zones.filter(z => !small.includes(z));
      for (const w of [...sp.drop]) if (!sp.zones.some(z => inZ(w, z))) sp.drop.delete(w);
    }
    return sp;
  }
  return {
    pageLayout,
    handZones,
    dyAt,
    unwarp,
    applyWarp,
    warpRGBA,
    masked,
    cropRot,
    blurCrop,
    rotScore: Rot.score,
    classify: rkClassify,
    decide: Hand.decide,
    split: Hand.split,
    analyze: RK.analyze,
    ocrFeatures: RK.ocrFeatures,
    blocks: Rot.blocks,
    dewarp: Dewarp.dewarp,
  };
}
export const OCRLayout = makeOCRLayout(OCRPrep);

/* =====================================================================
   OCR · Oscura
   ===================================================================== */
