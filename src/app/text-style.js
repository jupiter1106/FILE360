import { clamp } from './avvio.js';
/* TextStyle: misura della formattazione del testo (carattere, dimensione, colore) */
/* =====================================================================
   Misura della formattazione del testo sull'immagine della pagina
   (scansioni e PDF): altezza x e dimensione del carattere, famiglia (graziato, senza grazie,
   a spaziatura fissa), grassetto (spessore dei tratti), corsivo (inclinazione), sottolineato,
   barrato, colore del testo ed evidenziazione.
   Coordinate in pixel dell'immagine; s = pixel per punto tipografico.
   ===================================================================== */
export const TextStyle = (() => {
  // proporzioni dei caratteri (frazioni dell'em): altezza x, altezza maiuscole, spessore aste normale/grassetto
  const FAM = {
    'Times New Roman': { xh: 0.448, cap: 0.662 },
    'Arial': { xh: 0.519, cap: 0.716 },
    'Calibri': { xh: 0.466, cap: 0.632 },
    'Courier New': { xh: 0.423, cap: 0.571 },
  };
  const T = 128;
  const median = a => {
    if (!a.length) return 0;
    const s = Float64Array.from(a).sort();
    return s[s.length >> 1];
  };
  // media senza gli estremi: più fine della mediana quando i valori sono pochi pixel interi
  const tmean = a => {
    if (!a.length) return 0;
    const s = Float64Array.from(a).sort();
    const k = Math.floor(s.length * 0.15);
    let t = 0,
      n = 0;
    for (let i = k; i < s.length - k; i++) {
      t += s[i];
      n++;
    }
    return n ? t / n : median(a);
  };
  const hex = (r, g, b) =>
    [r, g, b]
      .map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();

  /* ---------- riconoscimento del carattere: confronto delle lettere scansionate con i glifi dei font installati ---------- */
  const CANDIDATES = [
    'Times New Roman',
    'Arial',
    'Calibri',
    'Cambria',
    'Garamond',
    'Georgia',
    'Verdana',
    'Courier New',
    'Book Antiqua',
    'Palatino Linotype',
    'Century Gothic',
    'Tahoma',
    'Trebuchet MS',
    'Segoe UI',
    'Bookman Old Style',
    'Century Schoolbook',
  ];
  const S = 24;
  let FONTS = null;
  const tcv = document.createElement('canvas');
  tcv.width = 200;
  tcv.height = 200;
  const tctx = tcv.getContext('2d', { willReadFrequently: true });
  function glyphBox(font, ch, px, style = '') {
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.fillStyle = '#fff';
    tctx.fillRect(0, 0, 200, 200);
    tctx.fillStyle = '#000';
    tctx.font = `${style}${px}px "${font}"`;
    tctx.textBaseline = 'alphabetic';
    tctx.fillText(ch, 40, 150);
    const d = tctx.getImageData(0, 0, 200, 200).data;
    let x0 = 200,
      y0 = 200,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 200; x++)
        if (d[(y * 200 + x) * 4] < 128) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1, d };
  }
  /* i font davvero disponibili in questo browser, con le loro proporzioni misurate */
  function fonts() {
    if (FONTS) return FONTS;
    FONTS = [];
    const probe = 'mmmmmmmmmmlliWQ@#gyfar';
    const width = f => {
      tctx.font = `40px ${f}`;
      return tctx.measureText(probe).width;
    };
    const wm = width('monospace'),
      ws = width('serif');
    const seen = new Set();
    for (const f of CANDIDATES) {
      const a = width(`"${f}", monospace`),
        b = width(`"${f}", serif`);
      if (Math.abs(a - wm) < 0.01 && Math.abs(b - ws) < 0.01) continue; // non installato
      const sig = a.toFixed(2) + '|' + width(`"${f}", sans-serif`).toFixed(2);
      if (seen.has(sig)) continue;
      seen.add(sig); // stesso font con un altro nome
      const x = glyphBox(f, 'x', 100),
        H = glyphBox(f, 'H', 100);
      if (!x || !H) continue;
      FONTS.push({ name: f, xh: (x.y1 - x.y0) / 100, cap: (H.y1 - H.y0) / 100 });
    }
    if (!FONTS.length) FONTS.push({ name: 'Times New Roman', xh: 0.448, cap: 0.662 }, { name: 'Arial', xh: 0.519, cap: 0.716 });
    return FONTS;
  }
  /* vettore normalizzato S×S di una lettera (inchiostro = 1) a partire da una funzione «scuro(x, y)» */
  function vec(dark, x0, y0, w, h) {
    const v = new Float32Array(S * S);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const xa = x0 + (i * w) / S,
          xb = x0 + ((i + 1) * w) / S,
          ya = y0 + (j * h) / S,
          yb = y0 + ((j + 1) * h) / S;
        let t = 0,
          n = 0;
        for (let y = Math.floor(ya); y < Math.ceil(yb); y++)
          for (let x = Math.floor(xa); x < Math.ceil(xb); x++) {
            t += dark(x, y);
            n++;
          }
        v[j * S + i] = n ? t / n : 0;
      }
    // leggera sfocatura (rende confrontabili stampa nitida e scansione) e normalizzazione
    const b = new Float32Array(S * S);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        let t = 0,
          n = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const jj = j + dj,
              ii = i + di;
            if (jj >= 0 && ii >= 0 && jj < S && ii < S) {
              t += v[jj * S + ii];
              n++;
            }
          }
        b[j * S + i] = t / n;
      }
    let m = 0;
    for (const x of b) m += x;
    m /= b.length;
    let nn = 0;
    for (let k = 0; k < b.length; k++) {
      b[k] -= m;
      nn += b[k] * b[k];
    }
    nn = Math.sqrt(nn) || 1;
    for (let k = 0; k < b.length; k++) b[k] /= nn;
    return b;
  }
  const tcache = new Map();
  function template(font, ch, bold, italic) {
    const key = font + '|' + ch + '|' + (bold ? 1 : 0) + (italic ? 1 : 0);
    if (tcache.has(key)) return tcache.get(key);
    const g = glyphBox(font, ch, 96, (italic ? 'italic ' : '') + (bold ? 'bold ' : ''));
    let t = null;
    if (g) {
      const { d } = g;
      t = { v: vec((x, y) => (255 - d[(y * 200 + x) * 4]) / 255, g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0), ar: (g.x1 - g.x0) / (g.y1 - g.y0) };
    }
    tcache.set(key, t);
    return t;
  }
  const GOOD = /^[a-zA-Z]$/;
  /* punteggio di ogni font per una riga: somiglianza media delle lettere */
  function scoreLine(img, l, only = null) {
    const { g, w: W, h: H } = img;
    const syms = (l.syms || []).filter(s => GOOD.test(s.c) && s.conf >= 70 && s.y1 - s.y0 >= 9 && s.x1 - s.x0 >= 3).slice(0, 18);
    if (syms.length < 3) return null;
    const F = only ? fonts().filter(f => only.includes(f.name)) : fonts(),
      sc = new Float64Array(F.length);
    let n = 0;
    for (const sy of syms) {
      // riquadro dell'inchiostro dentro la casella della lettera
      let x0 = sy.x1,
        y0 = sy.y1,
        x1 = sy.x0,
        y1 = sy.y0;
      for (let y = Math.max(0, sy.y0); y < Math.min(H, sy.y1); y++)
        for (let x = Math.max(0, sy.x0); x < Math.min(W, sy.x1); x++)
          if (g[y * W + x] < T) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (x1 < x0 || y1 < y0) continue;
      x1++;
      y1++;
      const vs = vec((x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : (255 - g[y * W + x]) / 255), x0, y0, x1 - x0, y1 - y0),
        ar = (x1 - x0) / (y1 - y0);
      F.forEach((f, k) => {
        const t = template(f.name, sy.c, sy.b, sy.i);
        if (!t) return;
        let dot = 0;
        for (let q = 0; q < vs.length; q++) dot += vs[q] * t.v[q];
        sc[k] += dot - 0.35 * Math.abs(Math.log(ar / t.ar));
      });
      n++;
    }
    if (!n) return null;
    const out = {};
    F.forEach((f, k) => (out[f.name] = sc[k] / n));
    return { scores: out, n };
  }

  /* componenti connesse dell'inchiostro in un rettangolo */
  function ccs(g, W, x0, y0, x1, y1) {
    const w = x1 - x0,
      h = y1 - y0;
    if (w <= 0 || h <= 0) return [];
    const lab = new Int32Array(w * h),
      out = [],
      st = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (lab[i] || g[(y + y0) * W + x + x0] >= T) continue;
        const c = { x0: x, x1: x, y0: y, y1: y, n: 0 };
        lab[i] = 1;
        st.push(i);
        while (st.length) {
          const p = st.pop(),
            px = p % w,
            py = (p - px) / w;
          c.n++;
          if (px < c.x0) c.x0 = px;
          if (px > c.x1) c.x1 = px;
          if (py < c.y0) c.y0 = py;
          if (py > c.y1) c.y1 = py;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const nx = px + dx,
                ny = py + dy;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
              const q = ny * w + nx;
              if (!lab[q] && g[(ny + y0) * W + nx + x0] < T) {
                lab[q] = 1;
                st.push(q);
              }
            }
        }
        out.push({ x0: c.x0 + x0, x1: c.x1 + x0 + 1, y0: c.y0 + y0, y1: c.y1 + y0 + 1, n: c.n });
      }
    return out;
  }
  const mode = (vals, tol = 1) => {
    if (!vals.length) return null;
    const m = new Map();
    for (const v of vals) {
      const k = Math.round(v);
      m.set(k, (m.get(k) || 0) + 1);
    }
    let best = null,
      bn = -1;
    for (const k of m.keys()) {
      let n = 0;
      for (let d = -tol; d <= tol; d++) n += m.get(k + d) || 0;
      if (n > bn) {
        bn = n;
        best = k;
      }
    }
    // media pesata attorno alla moda
    let s = 0,
      c = 0;
    for (let d = -tol; d <= tol; d++) {
      const n = m.get(best + d) || 0;
      s += (best + d) * n;
      c += n;
    }
    return s / c;
  };

  /* Calibri contro Arial su una riga: differenza media di somiglianza delle lettere (positiva = Calibri). Solo se tutti e due
     i caratteri sono installati e diversi (su un computer senza Calibri resta Arial, come prima). */
  const CAL_MARGIN = 0.012;
  function sansScore(img, l) {
    const F = fonts();
    if (!F.some(f => f.name === 'Calibri') || !F.some(f => f.name === 'Arial')) return null;
    const q = scoreLine(img, l, ['Arial', 'Calibri']);
    if (!q || q.scores.Calibri == null || q.scores.Arial == null) return null;
    return { d: q.scores.Calibri - q.scores.Arial, n: q.n };
  }
  // decisione sul documento (o sulla pagina): abbastanza lettere e un vantaggio netto e costante di Calibri
  function calibriWins(ls) {
    const v = ls.filter(l => l.fam === 'Arial' && l.calN >= 3 && Number.isFinite(l.cal));
    const n = v.reduce((t, l) => t + l.calN, 0);
    if (n < 24 || v.length < 3) return false;
    const mean = v.reduce((t, l) => t + l.cal * l.calN, 0) / n,
      pos = v.filter(l => l.cal > 0).length;
    return mean >= CAL_MARGIN && pos >= v.length * 0.7;
  }
  // altezza dell'inchiostro di una lettera nella sua casella: il tratto continuo di righe con inchiostro più lungo
  function altezza(g, W, H, q) {
    let best = 0,
      n = 0;
    for (let y = Math.max(0, q.y0); y < Math.min(H, q.y1 + 1); y++) {
      let c = false;
      for (let x = Math.max(0, q.x0 + 1); x < Math.min(W, q.x1 - 1) && !c; x++) c = g[y * W + x] < T;
      n = c ? n + 1 : 0;
      if (n > best) best = n;
    }
    return best;
  }
  /* lines: [{ top, bottom, base, words: [{ t, x0, x1, y0, y1 }] }] in pixel. Aggiunge alle righe xh/cap/fam/size e alle parole b/i/u/st/color/hl */
  function analyze(img, rgba, s, lines) {
    const { g, w: W, h: H } = img;
    const wordsAll = [];
    for (const l of lines) {
      if (!l.words.length) continue;
      const x0 = Math.max(0, Math.floor(Math.min(...l.words.map(w => w.x0))) - 2),
        x1 = Math.min(W, Math.ceil(Math.max(...l.words.map(w => w.x1))) + 2);
      const lh = Math.max(4, l.bottom - l.top);
      const y0 = Math.max(0, Math.floor(l.top - lh * 0.15)),
        y1 = Math.min(H, Math.ceil(l.bottom + lh * 0.15));
      const cs = ccs(g, W, x0, y0, x1, y1).filter(c => c.n >= 3 && c.y1 - c.y0 >= lh * 0.18 && c.y1 - c.y0 <= lh * 1.3 && c.x1 - c.x0 < lh * 2.5);
      // linea di base = fondo più frequente; altezza x = cima più frequente delle lettere appoggiate alla base
      const base = mode(cs.map(c => c.y1)) ?? l.base;
      const onBase = cs.filter(c => Math.abs(c.y1 - base) <= Math.max(1.5, lh * 0.06));
      const tops = onBase.map(c => c.y0);
      const letters = l.words
        .map(w => w.t)
        .join('')
        .replace(/[^\p{L}]/gu, '');
      // righe di sole cifre (una data, un codice: spesso l'ultima riga di un paragrafo) hanno l'altezza delle maiuscole, non
      // l'altezza x: misurate come minuscole uscivano di un terzo più grandi del resto del paragrafo
      const upperShare =
        letters.length >= 2 ? (letters.match(/\p{Lu}/gu) || []).length / letters.length : /\p{N}/u.test(l.words.map(w => w.t).join('')) ? 1 : 0;
      let top = mode(tops, 1);
      l.baseM = base;
      // affinamento con il profilo orizzontale dell'inchiostro: la fascia dell'altezza x è la più densa
      if (top != null && upperShare <= 0.7) {
        const guess = base - top;
        const ya = Math.max(0, Math.floor(base - guess * 2.2)),
          yb = Math.min(H - 1, Math.ceil(base + guess * 0.6));
        const dens = new Float32Array(yb - ya + 1);
        for (const w of l.words) {
          const xa = Math.max(0, Math.floor(w.x0)),
            xb = Math.min(W, Math.ceil(w.x1));
          for (let y = ya; y <= yb; y++) {
            let n = 0;
            const o = y * W;
            for (let x = xa; x < xb; x++) if (g[o + x] < T) n++;
            dens[y - ya] += n;
          }
        }
        // le righe quasi piene sono linee (bordi di tabella, sottolineature lunghe), non lettere
        const wsum = l.words.reduce((t, w) => t + Math.max(0, Math.min(W, w.x1) - Math.max(0, w.x0)), 0);
        for (let k = 0; k < dens.length; k++) if (dens[k] > wsum * 0.8) dens[k] = 0;
        const at = y => dens[Math.round(y) - ya] || 0;
        const core = median(Array.from({ length: Math.max(1, Math.round(guess * 0.4)) }, (_, k) => at(base - guess * 0.7 + k)));
        if (core > 0) {
          const half = core * TextStyle.XH_FRAC;
          let yt = Math.round(base - guess * 0.5);
          while (yt > ya && at(yt - 1) >= half) yt--;
          const ft = at(yt - 1);
          const xline = yt - 1 + (half - ft) / Math.max(1e-6, at(yt) - ft); // bordo sub-pixel
          let ybs = Math.round(base - guess * 0.5);
          while (ybs < yb && at(ybs + 1) >= half) ybs++;
          const fb = at(ybs + 1);
          const bline = ybs + 1 - (half - fb) / Math.max(1e-6, at(ybs) - fb);
          const xh2 = bline - xline;
          if (xh2 > guess * 0.75 && xh2 < guess * 1.2) {
            l.xh = xh2;
            l.baseM = bline;
          }
          // grazie: le lettere si allargano ai piedi (e in testa) → righe di inchiostro più dense vicino alla base
          const band = (a, b) => {
            let t = 0,
              n = 0;
            for (let y = Math.round(bline - b * xh2); y <= Math.round(bline - a * xh2); y++) {
              t += at(y);
              n++;
            }
            return n ? t / n : 0;
          };
          const mid = band(0.4, 0.6);
          if (mid > 0) l.serif = band(0.06, 0.16) / mid;
        }
      }
      if (top != null && !l.xh) {
        if (upperShare > 0.7) l.cap = base - top;
        else l.xh = base - top;
      }
      // misura diretta dalle lettere riconosciute dall'OCR, quando ce ne sono abbastanza (più precisa)
      // (solo se concorda con la misura sul profilo: con immagini molto sfocate le caselle delle lettere non sono affidabili)
      const agree = (a, b) => a && b && a / b > 0.93 && a / b < 1.07;
      if (l.symX?.length >= 3 && upperShare <= 0.7 && (!l.xh || agree(median(l.symX), l.xh))) {
        l.xh = median(l.symX);
        l.cap = null;
        l.sure = true;
      } else if (l.symCap?.length >= 2 && upperShare > 0.7 && (!l.cap || agree(median(l.symCap), l.cap))) {
        l.cap = median(l.symCap);
        l.xh = null;
        l.sure = true;
      } else if (l.symX?.length >= 2 && upperShare <= 0.7) l.alt = median(l.symX); // misure in disaccordo: si decide sotto
      // riga di minuscole con molte maiuscole o cifre («Totale: 1.250,00», «presso la BANCA ROSSI»): il profilo può aver preso
      // l'altezza delle maiuscole (circa una volta e mezza). L'inchiostro delle lettere basse riconosciute dice quella vera.
      if (l.xh && !l.sure) {
        const basse = (l.syms || [])
          .filter(q => /^[acemnorsuvwxz]$/.test(q.c) && q.conf >= 70)
          .map(q => altezza(g, W, H, q))
          .filter(v => v >= 5)
          .sort((a, b) => a - b);
        // (le caselle delle lettere prendono a volte un pezzo della riga accanto: le misure false sono sempre più alte)
        const m = basse[Math.floor(basse.length * 0.35)],
          r = l.xh / m;
        if (basse.length >= 2 && r > 1.25 && r < 1.65 && basse.filter(v => Math.abs(v / m - 1) < 0.12).length >= basse.length * 0.5) l.xh = m;
      }
      // altezza x anche per le righe in maiuscolo: dalle lettere minuscole se ci sono, altrimenti da maiuscole
      l.ccs = cs;
      for (const w of l.words) {
        w._line = l;
        wordsAll.push(w);
      }
    }
    // righe con misure in disaccordo (es. una linea di tabella attaccata al testo): vale quella più vicina alle righe sicure
    const sureRef = median(lines.filter(l => l.sure && l.xh).map(l => l.xh));
    const nSure = lines.filter(l => l.sure).length,
      nAll = lines.filter(l => l.xh || l.cap).length;
    if (sureRef && nSure >= Math.max(3, nAll * 0.4))
      for (const l of lines)
        if (!l.sure && l.alt && l.xh && Math.abs(l.xh / sureRef - 1) > 0.15 && Math.abs(l.alt - sureRef) < Math.abs(l.xh - sureRef)) l.xh = l.alt;
    const xhRef = median(lines.filter(l => l.xh).map(l => l.xh)) || median(lines.filter(l => l.cap).map(l => l.cap * 0.68)) || 20;
    for (const w of wordsAll) measureWord(img, rgba, w, w._line, xhRef);
    // grazie: nelle lettere ad aste (l i n m h r) i piedi sono molto più larghi del fusto nei caratteri graziati
    for (const l of lines) {
      const vals = [];
      for (const sy of l.syms || []) {
        if (!/^[lInmhr]$/.test(sy.c) || sy.conf < 70 || sy.y1 - sy.y0 < 10) continue;
        const wAt = (fa, fb) => {
          let tot = 0,
            n = 0;
          const h = sy.y1 - sy.y0;
          for (let y = Math.round(sy.y0 + h * fa); y <= Math.round(sy.y0 + h * fb); y++) {
            if (y < 0 || y >= H) continue;
            let c = 0;
            for (let x = Math.max(0, sy.x0 - 1); x < Math.min(W, sy.x1 + 1); x++) if (g[y * W + x] < T) c++;
            tot += c;
            n++;
          }
          return n ? tot / n : 0;
        };
        const foot = wAt(0.88, 0.97),
          mid = wAt(0.45, 0.65);
        if (mid > 0) vals.push(foot / mid);
      }
      l.feet = vals.length ? median(vals) : null;
      l.nFeet = vals.length;
    }
    // famiglia per riga (contrasto dei tratti, spaziatura fissa), poi dimensione dall'altezza x
    for (const l of lines) {
      const ws = l.words.filter(w => w.t && w.t.replace(/[^\p{L}]/gu, '').length >= 3 && w.contrast > 0);
      const contrast = tmean(ws.map(w => w.contrast));
      l.nC = ws.length;
      const xh = l.xh || (l.cap ? l.cap * 0.68 : xhRef);
      const adv = ws.map(w => (w.x1 - w.x0) / (w.t.length * xh));
      const am = median(adv),
        cv = adv.length >= 3 ? Math.sqrt(adv.reduce((s, a) => s + (a - am) ** 2, 0) / adv.length) / am : 1;
      l.metrics = { contrast, am, cv };
      const lower = letters => (letters.match(/\p{Ll}/gu) || []).length / Math.max(1, (letters.match(/\p{L}/gu) || []).length);
      l.mono = adv.length >= 3 && cv < 0.075 && am > 1.1 && lower(l.words.map(w => w.t).join('')) > 0.5;
      l.contrast = contrast;
    }
    // graziato o senza grazie: i valori di contrasto delle righe si raccolgono in uno o due gruppi (un documento usa pochi caratteri)
    const pts = lines.filter(l => !l.mono && l.contrast > 0 && l.nC >= 3).map(l => l.contrast);
    let cut = TextStyle.SERIF_CONTRAST;
    if (pts.length >= 4) {
      const vs = pts.sort((a, b) => a - b);
      let best = null;
      for (let k = 1; k < vs.length; k++) {
        const A = vs.slice(0, k),
          B = vs.slice(k),
          ma = A.reduce((a, b) => a + b) / A.length,
          mb = B.reduce((a, b) => a + b) / B.length;
        const sse = A.reduce((t, v) => t + (v - ma) ** 2, 0) + B.reduce((t, v) => t + (v - mb) ** 2, 0);
        if (!best || sse < best.sse) best = { sse, ma, mb, na: A.length, nb: B.length };
      }
      if (best && best.mb - best.ma >= 0.14 && best.na >= 2 && best.nb >= 2 && best.ma < 0.72 && best.mb > 0.55) cut = (best.ma + best.mb) / 2;
      else cut = median(vs) < TextStyle.SERIF_CONTRAST ? 99 : -1; // un solo carattere in tutto il documento
    }
    for (const l of lines) l.fam = l.mono ? 'Courier New' : l.contrast > 0 ? (l.contrast < cut ? 'Times New Roman' : 'Arial') : null;
    // la famiglia più frequente vale per le righe incerte (poche parole)
    const famCount = {};
    for (const l of lines) if (l.fam && l.words.length >= 4) famCount[l.fam] = (famCount[l.fam] || 0) + l.words.length;
    let docFam = Object.entries(famCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Times New Roman';
    // senza grazie: Arial o Calibri (il carattere di Word dal 2007)? Stesse proporzioni, forme diverse: si confrontano le
    // lettere della scansione con i due caratteri installati
    for (const l of lines) {
      const q = l.fam === 'Arial' && !l.mono ? sansScore(img, l) : null;
      if (q) {
        l.cal = q.d;
        l.calN = q.n;
      }
    }
    if (docFam === 'Arial' && calibriWins(lines.map(l => ({ fam: l.fam, cal: l.cal, calN: l.calN })))) {
      docFam = 'Calibri';
      for (const l of lines) if (l.fam === 'Arial') l.fam = 'Calibri';
    }
    for (const l of lines) {
      if (!l.fam || l.words.length < 3) l.fam = docFam;
      const F = FAM[l.fam];
      const size = l.xh ? l.xh / F.xh / s : l.cap ? l.cap / F.cap / s : null;
      l.sizeM = size;
      // grassetto: aste spesse rispetto all'altezza x (soglia per famiglia) e rispetto al resto della pagina
      for (const w of l.words) {
        w.font = l.fam;
        const xh = l.xh || (l.cap ? (l.cap * F.xh) / F.cap : xhRef);
        w.boldScore = w.stem / xh;
      }
    }
    const stems = wordsAll.filter(w => w.boldScore > 0 && w.t.replace(/[^\p{L}]/gu, '').length >= 3).map(w => w.boldScore);
    const regular = median(stems.filter(v => v < median(stems) * 1.25)) || median(stems);
    for (const w of wordsAll) {
      const thr = TextStyle.BOLD[w.font] ?? 0.25;
      w.b = w.boldScore > 0 && w.t.replace(/[^\p{L}\p{N}]/gu, '').length >= 2 && w.boldScore > thr && w.boldScore > regular * TextStyle.BOLD_REL;
      delete w._line;
    }
    // parole al limite della soglia: seguono la riga. Una sola parola in grassetto per un soffio in una riga normale non lo è;
    // in una riga quasi tutta in grassetto lo è anche quella (o la cifra, che ha le aste più sottili) appena sotto la soglia
    for (const l of lines) {
      const mis = l.words.filter(w => w.boldScore > 0 && w.t.replace(/[^\p{L}\p{N}]/gu, '').length >= 2),
        lung = ws => ws.reduce((t, w) => t + w.t.length, 0),
        neri = mis.filter(w => w.b),
        quota = lung(neri) / Math.max(1, lung(mis));
      if (mis.length < 3) continue;
      const soglia = w => Math.max(TextStyle.BOLD[w.font] ?? 0.25, regular * TextStyle.BOLD_REL);
      if (quota >= 0.6) for (const w of mis) w.b ||= w.boldScore > soglia(w) * (/\p{L}/u.test(w.t) ? 0.88 : 0.7);
      else if (mis.length >= 5 && neri.length === 1 && /\p{L}{3}/u.test(neri[0].t) && neri[0].boldScore < soglia(neri[0]) * 1.12) neri[0].b = false;
    }
    // parole cortissime (e, a, IVA…): grassetto e corsivo come le parole vicine, se queste concordano
    for (const l of lines)
      l.words.forEach((w, k, a) => {
        const n = w.t.replace(/[^\p{L}\p{N}]/gu, '').length,
          p = a[k - 1],
          q = a[k + 1];
        if (n <= 1) w.b = !!(p && q && p.b && q.b);
        if (n <= 2 || (n <= 3 && w.t === w.t.toUpperCase())) w.i = !!(p && q ? p.i && q.i : (p || q)?.i && w.i);
      });
    for (const l of lines) {
      delete l.ccs;
      l.lm = {
        xh: l.xh ? l.xh / s : null,
        cap: l.cap ? l.cap / s : null,
        contrast: l.contrast || 0,
        mono: !!l.mono,
        nC: l.nC || 0,
        fam: l.fam,
        size: l.sizeM,
        feet: l.feet,
        nFeet: l.nFeet || 0,
        cal: l.cal,
        calN: l.calN || 0,
      };
      for (const w of l.words) w.lm = l.lm;
    }
    return { docFam };
  }

  function measureWord(img, rgba, w, l, xhRef) {
    const { g, w: W, h: H } = img;
    const base = l.baseM ?? l.base;
    const xh = l.xh || (l.cap ? l.cap * 0.68 : xhRef);
    const x0 = Math.max(0, Math.floor(w.x0)),
      x1 = Math.min(W, Math.ceil(w.x1));
    // spessore delle aste: tratti orizzontali di inchiostro nella fascia centrale dell'altezza x
    const runs = [];
    for (let y = Math.round(base - xh * 0.75); y <= Math.round(base - xh * 0.3); y++) {
      if (y < 0 || y >= H) continue;
      let r = 0;
      const o = y * W;
      for (let x = x0; x <= x1; x++) {
        if (x < x1 && g[o + x] < T) r++;
        else {
          if (r) runs.push(r);
          r = 0;
        }
      }
    }
    const short = runs.filter(r => r <= xh * 0.55);
    w.stem = tmean(short);
    // spessore dei tratti orizzontali (per il contrasto: graziato = filetti sottili)
    const vruns = [];
    for (let x = x0; x < x1; x++) {
      let r = 0;
      for (let y = Math.round(base - xh * 1.08); y <= Math.round(base + 1); y++) {
        if (y >= 0 && y < H && g[y * W + x] < T) r++;
        else {
          if (r) vruns.push(r);
          r = 0;
        }
      }
      if (r) vruns.push(r);
    }
    const thin = vruns.filter(r => r <= xh * 0.35);
    w.hstroke = tmean(thin);
    w.contrast = w.stem && w.hstroke ? w.hstroke / w.stem : 0;
    // corsivo: inclinazione che rende più nette le colonne d'inchiostro
    const yA = Math.round(base - xh * 1.5),
      yB = Math.round(base);
    const pts = [];
    for (let y = Math.max(0, yA); y <= Math.min(H - 1, yB); y++) {
      const o = y * W;
      for (let x = x0; x < x1; x++) if (g[o + x] < T) pts.push(x, base - y);
    }
    if (pts.length > 40) {
      const score = a => {
        const t = Math.tan((a * Math.PI) / 180);
        const m = new Map();
        for (let k = 0; k < pts.length; k += 2) {
          const c = Math.round(pts[k] - pts[k + 1] * t);
          m.set(c, (m.get(c) || 0) + 1);
        }
        let s = 0;
        for (const v of m.values()) s += v * v;
        return s;
      };
      let best = 0,
        bs = -1;
      const s0 = score(0);
      for (let a = -4; a <= 24; a += 2) {
        const v = score(a);
        if (v > bs) {
          bs = v;
          best = a;
        }
      }
      w.slant = best;
      w.slantGain = bs / s0;
      w.i = best >= TextStyle.ITALIC_DEG && bs > s0 * TextStyle.ITALIC_GAIN;
    } else {
      w.slant = 0;
      w.i = false;
    }
    // sottolineato e barrato: riga piena sotto la base (ma non un bordo che prosegue oltre il testo)
    const lineX0 = Math.min(...l.words.map(v => v.x0)),
      lineX1 = Math.max(...l.words.map(v => v.x1));
    const fullRow = (y, frac) => {
      if (y < 0 || y >= H || x1 - x0 < 3) return false;
      let n = 0;
      const o = y * W;
      for (let x = x0; x < x1; x++) if (g[o + x] < T) n++;
      return n >= (x1 - x0) * frac;
    };
    const extends_ = y => {
      const o = y * W;
      let n = 0;
      const a = Math.max(0, Math.round(lineX0 - xh * 2.5)),
        b = Math.max(0, Math.round(lineX0 - xh * 0.6));
      for (let x = a; x < b; x++) if (g[o + x] < T) n++;
      let m = 0;
      const c = Math.min(W, Math.round(lineX1 + xh * 0.6)),
        d = Math.min(W, Math.round(lineX1 + xh * 2.5));
      for (let x = c; x < d; x++) if (g[o + x] < T) m++;
      return n > (b - a) * 0.8 || m > (d - c) * 0.8;
    };
    w.u = false;
    w.st = false;
    // la base della parola stessa: su una scansione appena storta le parole a un capo della riga stanno uno o due pixel più in
    // basso della base della riga, e il piede delle lettere («La», «Lo») sembrava una sottolineatura
    let wb = Math.round(base);
    while (wb < Math.round(base + 2) && fullRow(wb + 1, 0.35)) wb++;
    for (let y = wb + 1; y <= Math.round(base + xh * 0.55); y++)
      if (fullRow(y, 0.9) && !extends_(y)) {
        w.u = true;
        break;
      }
    if ((w.t || '').replace(/[^\p{L}\p{N}]/gu, '').length >= 3)
      for (let y = Math.round(base - xh * 0.65); y <= Math.round(base - xh * 0.35); y++)
        if (fullRow(y, 0.97)) {
          w.st = true;
          break;
        }
    // colore: media dei pixel più scuri del tratto; evidenziazione: colore dello sfondo attorno alle lettere
    w.color = null;
    w.hl = null;
    if (rgba) {
      const ink = [],
        bg = [];
      const ya = Math.max(0, Math.round(base - xh * 1.4)),
        yb = Math.min(H - 1, Math.round(base + xh * 0.3));
      for (let y = ya; y <= yb; y++)
        for (let x = x0; x < x1; x++) {
          const i = y * W + x,
            j = i * 4;
          if (g[i] < 100) ink.push(j);
          else if (g[i] > 150) bg.push(j);
        }
      if (ink.length > 10) {
        // i pixel più scuri sono il cuore del tratto (meno sfocatura e meno carta)
        ink.sort((a, b) => rgba[a] + rgba[a + 1] + rgba[a + 2] - (rgba[b] + rgba[b + 1] + rgba[b + 2]));
        const k = Math.max(5, Math.round(ink.length * 0.4));
        let r = 0,
          gg = 0,
          b = 0;
        for (let n = 0; n < k; n++) {
          const j = ink[n];
          r += rgba[j];
          gg += rgba[j + 1];
          b += rgba[j + 2];
        }
        r /= k;
        gg /= k;
        b /= k;
        if (Math.max(r, gg, b) - Math.min(r, gg, b) > 45) w.color = hex(r, gg, b);
      }
      if (bg.length > 30) {
        let r = 0,
          gg = 0,
          b = 0;
        for (const j of bg) {
          r += rgba[j];
          gg += rgba[j + 1];
          b += rgba[j + 2];
        }
        r /= bg.length;
        gg /= bg.length;
        b /= bg.length;
        if (Math.max(r, gg, b) - Math.min(r, gg, b) > 35 && (r + gg + b) / 3 < 248) w.hl = hex(r, gg, b);
      }
    }
  }
  /* famiglie e dimensioni sull'intero documento (più righe = decisione più solida) */
  function decide(lms, grazie = null) {
    let fam = decide0(lms, grazie);
    if (fam === 'Arial' && calibriWins(lms)) {
      fam = 'Calibri';
      for (const l of lms)
        if (l.fam === 'Arial') {
          l.fam = 'Calibri';
          l.size = l.xh ? l.xh / FAM.Calibri.xh : l.cap ? l.cap / FAM.Calibri.cap : l.size;
        }
    }
    return fam;
  }
  /* fascicolo di documenti diversi (la determina, la relazione e gli allegati scansionati): ogni pagina che ha abbastanza lettere
     per dirlo da sola tiene il suo carattere. Conta solo se le pagine sono davvero in disaccordo; altrimenti si decide su tutto
     il documento, che è più solido. `pagine`: le misure delle righe, pagina per pagina */
  function decidePagine(pagine) {
    const gr = pagine.map(lms => {
      const v = lms.filter(l => !l.mono && l.nFeet >= 2),
        piedi = v.flatMap(l => Array(l.nFeet).fill(l.feet)),
        m = median(piedi),
        c = median(lms.filter(l => l.contrast > 0 && l.nC >= 3).map(l => l.contrast));
      if (piedi.length < 30 || m < 0.85) return null;
      return m >= 1.25 ? true : m <= 1.05 && c > TextStyle.SERIF_CONTRAST + 0.1 ? false : null;
    });
    if (!gr.includes(true) || !gr.includes(false)) return decide(pagine.flat());
    const incerte = pagine.filter((_, k) => gr[k] == null).flat();
    if (incerte.length) decide(incerte);
    pagine.forEach((lms, k) => gr[k] != null && decide(lms, gr[k]));
  }
  function decide0(lms, grazie = null) {
    // 1) piedi delle aste (misura diretta delle grazie), se ci sono abbastanza lettere e le misure sono credibili
    const withFeet = lms.filter(l => !l.mono && l.nFeet >= 2);
    const nF = withFeet.reduce((t, l) => t + l.nFeet, 0);
    const feetMed = median(withFeet.flatMap(l => Array(l.nFeet).fill(l.feet)));
    if (grazie != null || (nF >= 12 && feetMed >= 0.85)) {
      let wS = 0;
      for (const l of withFeet) if (l.feet >= TextStyle.FEET) wS += l.nFeet;
      const cMed = median(lms.filter(l => l.contrast > 0 && l.nC >= 3).map(l => l.contrast));
      // a 200 dpi o con un po' di sfocatura le grazie si vedono poco (piedi ~1,1 invece di > 1,3): vale Times solo
      // se anche il contrasto dei tratti lo dice (un carattere senza grazie ha piedi < 1 e contrasto ~0,8)
      const deboli = feetMed >= 1.0 && cMed && cMed < TextStyle.SERIF_CONTRAST + 0.06;
      const docFam = (grazie ?? (wS >= nF / 2 || deboli)) ? 'Times New Roman' : 'Arial';
      for (const l of lms) {
        let fam = l.mono ? 'Courier New' : docFam;
        // una riga cambia carattere solo se piedi delle aste e contrasto dei tratti lo dicono entrambi
        if (!l.mono && l.nFeet >= 4 && cMed) {
          if (docFam !== 'Arial' && l.feet < 1.05 && l.contrast > cMed + 0.12) fam = 'Arial';
          if (docFam === 'Arial' && l.feet > 1.6 && l.contrast < cMed - 0.12) fam = 'Times New Roman';
        }
        l.fam = fam;
        const M = FAM[fam];
        l.size = l.xh ? l.xh / M.xh : l.cap ? l.cap / M.cap : l.size;
      }
      return docFam;
    }
    // 2) altrimenti contrasto tra tratti spessi e sottili
    const pts = lms
      .filter(l => !l.mono && l.contrast > 0 && l.nC >= 3)
      .map(l => l.contrast)
      .sort((a, b) => a - b);
    let cut = TextStyle.SERIF_CONTRAST;
    if (pts.length >= 4) {
      let best = null;
      for (let k = 1; k < pts.length; k++) {
        const A = pts.slice(0, k),
          B = pts.slice(k),
          ma = A.reduce((a, b) => a + b) / A.length,
          mb = B.reduce((a, b) => a + b) / B.length;
        const sse = A.reduce((t, v) => t + (v - ma) ** 2, 0) + B.reduce((t, v) => t + (v - mb) ** 2, 0);
        if (!best || sse < best.sse) best = { sse, ma, mb, na: A.length, nb: B.length };
      }
      if (best && best.mb - best.ma >= 0.14 && best.na >= 2 && best.nb >= 2 && best.ma < 0.72 && best.mb > 0.55) cut = (best.ma + best.mb) / 2;
      else cut = median(pts) < TextStyle.SERIF_CONTRAST ? 99 : -1;
    }
    const cnt = {};
    for (const l of lms) {
      l.fam = l.mono ? 'Courier New' : l.contrast > 0 && l.nC >= 1 ? (l.contrast < cut ? 'Times New Roman' : 'Arial') : null;
      if (l.fam && l.nC >= 3) cnt[l.fam] = (cnt[l.fam] || 0) + l.nC;
    }
    const docFam = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Times New Roman';
    for (const l of lms) {
      if (!l.fam || l.nC < 2) l.fam = docFam;
      const F = FAM[l.fam];
      l.size = l.xh ? l.xh / F.xh : l.cap ? l.cap / F.cap : l.size;
    }
    return docFam;
  }
  /* colore medio di sfondo di un rettangolo (per le celle delle tabelle) */
  function fillOf(img, rgba, x0, y0, x1, y1) {
    if (!rgba) return null;
    const { g, w: W, h: H } = img;
    let r = 0,
      gg = 0,
      b = 0,
      n = 0;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, Math.round(y1)); y += 2)
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, Math.round(x1)); x += 2) {
        const i = y * W + x;
        if (g[i] < 150) continue;
        const j = i * 4;
        r += rgba[j];
        gg += rgba[j + 1];
        b += rgba[j + 2];
        n++;
      }
    if (n < 20) return null;
    r /= n;
    gg /= n;
    b /= n;
    return (r + gg + b) / 3 < 242 ? hex(r, gg, b) : null;
  }
  return {
    XH_FRAC: 0.8,
    FEET: 1.3,
    fonts,
    analyze,
    decide,
    decidePagine,
    measureWord,
    fillOf,
    FAM,
    SERIF_CONTRAST: 0.62,
    BOLD: { 'Times New Roman': 0.25, 'Arial': 0.235, 'Calibri': 0.22, 'Courier New': 0.2 },
    BOLD_REL: 1.22,
    ITALIC_DEG: 7,
    ITALIC_GAIN: 1.06,
  };
})();
