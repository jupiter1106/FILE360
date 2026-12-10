import { layoutDewarp } from './ocr-layout/curvatura.js';
import { layoutRK } from './ocr-layout/gruppi.js';
import { layoutHand, layoutRot } from './ocr-layout/ruotato-mano.js';
import { OCRPrep } from './ocr-preparazione.js';
/* =====================================================================
   Analisi della pagina per l'OCR: regioni speciali di una scansione
   testo stampato · testo ruotato di 90°/270° in riquadri · scrittura a mano, firme e segni nelle celle · timbri a matrice di punti
   · curvatura delle righe vicino alla rilegatura (dewarp).
   Solo calcoli su array { w, h, g }: gira nella pagina e nei worker della preparazione (sorgenteOCRLayout()).
   Uscita per il Word e il PDF ricercabile (contratto): data.regions = [{ type, bbox, angle?, lines?, conf? }] in pixel dell'immagine preparata.
   ===================================================================== */
export function makeOCRLayout(OCRPrep) {
  /* ---------- componenti, filetti, catene e caratteristiche dei gruppi ---------- */
  const RK = layoutRK();
  /* ---------- riquadri di testo ruotato: catene verticali vicine, cornice attorno ---------- */
  const Rot = layoutRot();
  /* ---------- scrittura a mano: decisione per gruppo e parole da togliere ---------- */
  const Hand = layoutHand();
  /* ---------- curvatura delle righe ---------- */
  const Dewarp = layoutDewarp();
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
// il motore come testo, per i worker (dove i nomi del programma non esistono): le fabbriche delle sezioni con i nomi con
// cui makeOCRLayout le chiama (dopo la build sono gli stessi: stanno nello stesso pezzo di codice, perché le importa solo
// questo modulo), poi la chiusura. OCRPrep deve già esistere nel worker
export const sorgenteOCRLayout = () =>
  [layoutRK, layoutRot, layoutHand, layoutDewarp].map(f => `const ${f.name} = ${f};\n`).join('') + `const OCRLayout = (${makeOCRLayout})(OCRPrep);\n`;

/* =====================================================================
   OCR · Oscura
   ===================================================================== */
