import { Moduli, carica, isImage, loadLib, renderPageCanvas } from './00-avvio.js';
import { pageHasText } from './03-analisi-della-pagina-per.js';
import { inParallel, openPdf, pageTransform, parallelSlots, tick } from './attrezzi-pdf.js';
import { rgb } from './librerie.js';
import { OCRPrep } from './ocr-preparazione.js';

/* =====================================================================
   OCR · controllo delle pagine prima della lettura
   Una foto di un documento (il foglio sul tavolo, in prospettiva, con l'ombra del telefono) si legge male: lo sfondo
   diventa testo inventato, le righe in prospettiva si spezzano, l'ombra cancella le parole. «Migliora scansioni e foto»
   (ScanKit) ritaglia il foglio, lo raddrizza e toglie ombre e colore della carta.
   Qui si decide, pagina per pagina e su una miniatura (≤ 900 px, poche decine di ms), se conviene passare prima di lì:
   - «auto»: il guadagno è chiaro (foglio con i bordi trovati e sfondo diverso dalla carta attorno) → si migliora da sé;
   - «advise»: è probabile ma non sicuro (foto senza bordi certi, luce molto irregolare in una foto) → solo un consiglio;
   - niente: scansioni (il bordo è carta o il piano bianco dello scanner) e pagine con testo vero (PDF digitali).
   Le pagine migliorate prendono il posto delle originali in una copia del PDF (A4 se il foglio è un A4): l'OCR, il PDF
   ricercabile e il Word lavorano su quella.
   ===================================================================== */
export const OcrCheck = (() => {
  const THUMB = 640; // lato lungo della miniatura analizzata (i bordi del foglio si cercano comunque a ≤ 640 px)
  const MAXSIDE = 3300; // lato lungo della pagina da migliorare (foto da telefono: 3000–4000 px)
  const MAX_SCAN = 20; // pagine-immagine controllate di fila senza nessun segnale: poi è una scansione, basta così

  /* una fotocamera scrive nell'EXIF tempo di esposizione, diaframma, focale (uno scanner no) */
  function cameraExif(b, limit = 48e6) {
    const n = Math.min(b.length, limit);
    for (let i = b.indexOf(0x45, 4); i >= 0 && i + 14 < n; i = b.indexOf(0x45, i + 1)) {
      if (b[i + 1] !== 0x78 || b[i + 2] !== 0x69 || b[i + 3] !== 0x66 || b[i + 4] !== 0 || b[i + 5] !== 0 || b[i - 4] !== 0xff || b[i - 3] !== 0xe1) continue;
      try {
        if (tiffCamera(b, i + 6, n)) return true;
      } catch {}
    }
    return false;
  }
  function tiffCamera(b, t, n) {
    const le = b[t] === 0x49;
    if (!le && b[t] !== 0x4d) return false;
    const u16 = o => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]),
      u32 = o => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216 : b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
    const tags = off => {
      const o = t + off;
      if (o + 2 > n) return [];
      const k = Math.min(200, u16(o)),
        out = [];
      for (let j = 0; j < k && o + 2 + j * 12 + 12 <= n; j++) out.push([u16(o + 2 + j * 12), u32(o + 2 + j * 12 + 8)]);
      return out;
    };
    const ifd0 = tags(u32(t + 4)),
      ex = ifd0.find(x => x[0] === 0x8769);
    if (!ex) return false;
    const cam = new Set([0x829a, 0x829d, 0x920a, 0x8827, 0xa405]); // esposizione, diaframma, focale, ISO, focale 35 mm
    return tags(ex[1]).filter(x => cam.has(x[0])).length >= 2;
  }

  const pct = (arr, q) => {
    if (!arr.length) return 0;
    const s = Float32Array.from(arr).sort();
    return s[Math.min(s.length - 1, Math.floor(q * s.length))];
  };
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
  const areaN = q =>
    Math.abs(
      q.reduce((s, p, i) => {
        const n = q[(i + 1) % 4];
        return s + p[0] * n[1] - n[0] * p[1];
      }, 0),
    ) / 2;

  /* scansione di un libro: bande nere ai bordi (il bordo del libro, il coperchio aperto), la striscia della pagina accanto
     oltre la piega (testo tagliato, da non leggere), righe incurvate verso la rilegatura.
     Per ogni lato si guarda il 12% esterno, linea per linea (colonne per i lati sinistro e destro, righe per gli altri):
     - banda nera: una serie di linee molto scure (≥ 30% di pixel neri) che parte entro il 4% dal bordo;
     - piega (a sinistra o a destra): una linea (o una fascia d'ombra) più scura della carta per ≥ 70% della sua altezza, entro il 10% dal bordo,
       con inchiostro tra il bordo e la piega (la pagina accanto) e il testo della pagina dopo. Una riga di scanner
       (sottile, nera, dritta) non è una piega.
     Restituisce i lati da sbiancare (frazioni della pagina) e cosa si è trovato. */
  function bookScan(g, sat, w, hh, paper) {
    const out = { cut: [0, 0, 0, 0], bands: [], strip: [], fold: [] },
      SIDES = ['top', 'right', 'bottom', 'left'];
    for (let si = 0; si < 4; si++) {
      const s = SIDES[si],
        vert = s === 'left' || s === 'right',
        N = vert ? w : hh,
        M = vert ? hh : w;
      const idx = vert ? (k, j) => j * w + (s === 'left' ? k : w - 1 - k) : (k, j) => (s === 'top' ? k : hh - 1 - k) * w + j,
        at = (k, j) => g[idx(k, j)];
      const K = Math.round(N * 0.12),
        j0 = Math.round(M * 0.05),
        j1 = Math.round(M * 0.95),
        L = j1 - j0;
      const dark = new Float32Array(K),
        c18 = new Float32Array(K),
        c40 = new Float32Array(K),
        ink = new Float32Array(K);
      for (let k = 0; k < K; k++) {
        let nd = 0,
          n18 = 0,
          n40 = 0,
          ni = 0;
        for (let j = j0; j < j1; j++) {
          const v = at(k, j),
            mn = Math.min(v, k > 0 ? at(k - 1, j) : 255, at(k + 1, j));
          if (v < 90 && sat[idx(k, j)] < 45) nd++;
          if (v < paper - 60) ni++;
          if (mn < paper - 18) n18++;
          if (mn < paper - 40) n40++;
        }
        dark[k] = nd / L;
        c18[k] = n18 / L;
        c40[k] = n40 / L;
        ink[k] = ni / L;
      }
      let from = 0;
      // banda nera
      {
        let a = -1;
        for (let k = 0; k < Math.round(N * 0.04); k++)
          if (dark[k] >= 0.15) {
            a = k;
            break;
          }
        if (a >= 0) {
          let b = a,
            mx = 0;
          while (b + 1 < K && dark[b + 1] >= 0.02) {
            b++;
          }
          for (let k = a; k <= b; k++) mx = Math.max(mx, dark[k]);
          // un fondo nero stampato (una testata con il titolo in bianco) ha dei «buchi» chiari dentro il nero: non si tocca
          let holes = 0,
            span = 0;
          for (let k = a; k <= b; k++) {
            let f = -1,
              l = -1;
            for (let j = j0; j < j1; j++)
              if (at(k, j) < 90) {
                if (f < 0) f = j;
                l = j;
              }
            if (f < 0) continue;
            span += l - f + 1;
            for (let j = f; j <= l; j++) if (at(k, j) > paper - 50) holes++;
          }
          out.holes = +(holes / Math.max(1, span)).toFixed(3);
          if (mx >= 0.3 && b - a + 1 >= Math.max(2, N * 0.006) && b < N * 0.1 && holes / Math.max(1, span) <= 0.05) {
            from = b + 1;
            out.bands.push(s);
            out.cut[si] = (b + 1) / N + 0.004;
          }
        }
      }
      // piega con la pagina accanto (solo a sinistra e a destra: in orizzontale una riga lunga è quasi sempre il filetto di un'intestazione o delle note)
      if (vert) {
        let pk = -1,
          pv = 0;
        for (let k = from; k < Math.round(N * 0.1); k++)
          if (c18[k] > pv) {
            pv = c18[k];
            pk = k;
          }
        if (pk > 0 && pv >= 0.7) {
          let a = pk,
            b = pk;
          while (a - 1 >= from && c18[a - 1] >= 0.5) a--;
          while (b + 1 < K && c18[b + 1] >= 0.5) b++;
          const scanLine = b - a + 1 <= Math.max(2, N * 0.003) && c40[pk] >= 0.9;
          let strip = 0;
          for (let k = from; k < a; k++) strip = Math.max(strip, ink[k]);
          const shadow = c40[pk] >= 0.5 && b - a + 1 >= N * 0.008;
          if (!scanLine && (strip >= 0.02 || shadow)) {
            // il taglio: subito dopo la piega, mai sul testo della pagina
            let main = K;
            for (let k = b + 1; k < K; k++)
              if (ink[k] >= 0.01) {
                main = k;
                break;
              }
            const cutK = Math.min(b + 1 + Math.round(N * 0.004), main - 1);
            if (cutK > b) {
              out.cut[si] = Math.max(out.cut[si], cutK / N);
              out.fold.push(s);
              if (strip >= 0.02) out.strip.push(s);
            }
          }
        }
      }
    }
    out.any = out.cut.some(v => v > 0);
    return out;
  }
  /* righe incurvate: l'inclinazione del testo in 3 fasce verticali (sopra e sotto); se cambia da una fascia all'altra le
     righe sono curve (di solito verso la rilegatura). Qui solo misurata: la correzione (dewarp) la fa OCRLayout durante la lettura */
  function curvature(g, w, hh, cut) {
    const X0 = Math.round(w * (cut[3] + 0.04)),
      X1 = Math.round(w * (1 - cut[1] - 0.04)),
      Y0 = Math.round(hh * (cut[0] + 0.04)),
      Y1 = Math.round(hh * (1 - cut[2] - 0.04));
    let curve = 0;
    const ang = [];
    for (let r = 0; r < 2; r++) {
      const row = [];
      for (let c = 0; c < 3; c++) {
        const x0 = X0 + Math.round(((X1 - X0) * c) / 3),
          x1 = X0 + Math.round(((X1 - X0) * (c + 1)) / 3),
          y0 = Y0 + Math.round(((Y1 - Y0) * r) / 2),
          y1 = Y0 + Math.round(((Y1 - Y0) * (r + 1)) / 2);
        const cw = x1 - x0,
          ch = y1 - y0;
        if (cw < 40 || ch < 40) continue;
        const sub = new Uint8ClampedArray(cw * ch);
        let dk = 0;
        for (let y = 0; y < ch; y++)
          for (let x = 0; x < cw; x++) {
            const v = g[(y0 + y) * w + x0 + x];
            sub[y * cw + x] = v;
            if (v < 128) dk++;
          }
        if (dk < Math.max(300, cw * ch * 0.015)) continue; // poco testo: l'inclinazione non si può stimare
        try {
          row.push(OCRPrep.estimateSkew({ w: cw, h: ch, g: sub }));
        } catch {}
      }
      if (row.length >= 2) curve = Math.max(curve, Math.max(...row) - Math.min(...row));
      ang.push(row.map(v => +v.toFixed(2)));
    }
    return { curve: +curve.toFixed(2), ang };
  }

  /* le misure di una pagina (canvas della miniatura) */
  function measure(c, photoHint = false) {
    const { ScanKit } = Moduli; // già caricato da analyze
    const t0 = performance.now();
    const w = c.width,
      hh = c.height,
      n = w * hh;
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, hh).data;
    const g = new Uint8ClampedArray(n),
      sat = new Uint8ClampedArray(n),
      ca = new Int16Array(n),
      cb = new Int16Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const r = d[i],
        gg = d[i + 1],
        b = d[i + 2];
      g[j] = (r * 77 + gg * 150 + b * 29) >> 8;
      sat[j] = Math.max(r, gg, b) - Math.min(r, gg, b);
      ca[j] = r - gg;
      cb[j] = b - gg;
    }
    const m = { w, h: hh };
    const step = Math.max(2, Math.round(Math.max(w, hh) / 220));
    // 1) la cornice della foto (il 3% esterno): in una scansione è carta (o il piano bianco), in una foto il tavolo
    const all = [];
    for (let y = 1; y < hh - 1; y += step) for (let x = 1; x < w - 1; x += step) all.push(g[y * w + x]);
    // «carta»: chiara quasi quanto la carta e dello stesso colore (anche ingiallita o rosata)
    const paper0 = pct(all, 0.9),
      pa = [],
      pb = [];
    for (let y = 1; y < hh - 1; y += step)
      for (let x = 1; x < w - 1; x += step) {
        const i = y * w + x;
        if (g[i] >= paper0 * 0.92) {
          pa.push(ca[i]);
          pb.push(cb[i]);
        }
      }
    const pca = pct(pa, 0.5),
      pcb = pct(pb, 0.5),
      sameColor = i => Math.abs(ca[i] - pca) + Math.abs(cb[i] - pcb) <= 40;
    const paperLike0 = i => g[i] >= paper0 * 0.78 && sameColor(i);
    {
      const bw = Math.max(2, Math.round(Math.min(w, hh) * 0.03));
      let tot = 0,
        pl = 0,
        sum = 0,
        sum2 = 0;
      for (let y = 0; y < hh; y += step)
        for (let x = 0; x < w; x += step) {
          if (x >= bw && y >= bw && x < w - bw && y < hh - bw) continue;
          const i = y * w + x;
          tot++;
          if (paperLike0(i)) pl++;
          sum += g[i];
          sum2 += g[i] * g[i];
        }
      m.ringPaper = +(pl / Math.max(1, tot)).toFixed(3);
      m.ringStd = Math.round(Math.sqrt(Math.max(0, sum2 / tot - (sum / tot) ** 2)));
    }
    // 2) i bordi del foglio (gli stessi di «Migliora»), con la loro sicurezza. Solo se attorno non c'è carta: con la cornice
    //    di carta (scansione, foglio che riempie la foto) non c'è niente da ritagliare, e si risparmia il passo più lento
    const dbg = {};
    let quad = null;
    // …ma una foto fatta col telefono si guarda sempre: il foglio può riempire l'inquadratura su un tavolo chiaro quasi quanto la carta
    if (m.ringPaper < 0.7 || photoHint) {
      const tq = performance.now();
      try {
        quad = ScanKit.findQuad(c, { d, w, h: hh }, dbg);
      } catch (e) {
        console.warn('bordi del foglio', e);
      }
      m.msQuad = Math.round(performance.now() - tq);
    }
    m.qScore = +(dbg.score || 0).toFixed(3);
    m.qText = !!dbg.ink && !dbg.fallback;
    const sx = (x, y) => inQuad(quad, x / w, y / hh);
    const ins = [],
      outL = [],
      outI = [];
    if (quad) {
      m.quadArea = +areaN(quad).toFixed(3);
      // prospettiva: quanto gli angoli si allontanano dall'angolo retto e i lati dagli assi
      let persp = 0,
        tilt = 0;
      for (let i = 0; i < 4; i++) {
        const a = quad[(i + 3) % 4],
          b = quad[i],
          cc = quad[(i + 1) % 4];
        const v1 = [(a[0] - b[0]) * w, (a[1] - b[1]) * hh],
          v2 = [(cc[0] - b[0]) * w, (cc[1] - b[1]) * hh];
        const ang = (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1)))) * 180) / Math.PI;
        persp = Math.max(persp, Math.abs(ang - 90));
        let t = (Math.atan2(v2[1], v2[0]) * 180) / Math.PI;
        t = ((t % 90) + 90) % 90;
        tilt = Math.max(tilt, Math.min(t, 90 - t));
      }
      m.persp = +persp.toFixed(1);
      m.tilt = +tilt.toFixed(1);
      // dentro e fuori dal foglio (fuori: il tavolo, o la stessa carta se il «foglio» è un riquadro stampato)
      for (let y = 1; y < hh - 1; y += step)
        for (let x = 1; x < w - 1; x += step) {
          const i = y * w + x;
          if (sx(x, y)) ins.push(g[i]);
          else {
            outL.push(g[i]);
            outI.push(i);
          }
        }
    } else ins.push(...all);
    const paper = pct(ins, 0.9),
      ink = pct(ins, 0.03);
    m.paper = Math.round(paper);
    m.contrast = Math.round(paper - ink);
    const paperLike = i => g[i] >= paper * 0.78 && sameColor(i);
    if (quad) {
      m.bgFrac = +(outL.length / Math.max(1, outL.length + ins.length)).toFixed(3);
      let pl = 0;
      for (let k = 0; k < outL.length; k++) if (paperLike(outI[k])) pl++;
      m.outPaper = +(outL.length ? pl / outL.length : 1).toFixed(3);
      m.outLum = Math.round(pct(outL, 0.5));
    }
    // 3) la luce sul foglio: livello della carta (90° percentile) in blocchi; non uniformità = blocchi scuri contro chiari
    {
      const B = 14,
        bs = Math.max(w, hh) / B,
        nx = Math.max(1, Math.round(w / bs)),
        ny = Math.max(1, Math.round(hh / bs)),
        lv = [];
      for (let by = 0; by < ny; by++)
        for (let bx = 0; bx < nx; bx++) {
          const x0 = Math.floor((bx * w) / nx),
            x1 = Math.floor(((bx + 1) * w) / nx),
            y0 = Math.floor((by * hh) / ny),
            y1 = Math.floor(((by + 1) * hh) / ny),
            v = [];
          let tot = 0;
          const st2 = step;
          for (let y = y0; y < y1; y += st2)
            for (let x = x0; x < x1; x += st2) {
              tot++;
              if (!quad || sx(x, y)) v.push(g[y * w + x]);
            }
          if (v.length >= tot * 0.8 && v.length >= 12) lv.push(pct(v, 0.9));
        }
      const hi = pct(lv, 0.9),
        lo = pct(lv, 0.1);
      m.light = +(hi > 0 ? 1 - lo / hi : 0).toFixed(3);
      m.blocks = lv.length;
    }
    // 4) rumore e inclinazione del testo
    try {
      m.noise = +OCRPrep.noiseLevel({ w, h: hh, g }).toFixed(2);
    } catch {
      m.noise = 0;
    }
    // inclinazione su metà risoluzione (basta per sapere se il testo è storto)
    try {
      if (!quad) {
        const w2 = w >> 1,
          h2 = hh >> 1,
          g2 = new Uint8ClampedArray(w2 * h2);
        for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) g2[y * w2 + x] = g[2 * y * w + 2 * x];
        m.skew = +OCRPrep.estimateSkew({ w: w2, h: h2, g: g2 }).toFixed(2);
      } else m.skew = null;
    } catch {
      m.skew = null;
    }
    // 5) scansione di un libro (bande nere, pagina accanto, righe curve); per una foto vale il ritaglio del foglio
    {
      try {
        const tb = performance.now();
        m.book = bookScan(g, sat, w, hh, paper0);
        const cv = curvature(g, w, hh, m.book.cut);
        m.curve = cv.curve;
        m.curveAng = cv.ang;
        m.msBook = Math.round(performance.now() - tb);
      } catch (e) {
        console.warn('controllo libro', e);
      }
    }
    m.quad = quad;
    m.ms = Math.round(performance.now() - t0);
    return m;
  }

  /* la decisione per una pagina; m.camera / m.photoAspect = indizi del file (EXIF, proporzioni da telefono) */
  function verdict(m) {
    const why = [],
      photoHint = m.camera || m.photoAspect;
    // foglio con i bordi trovati, sfondo attorno che non è carta, foglio grande nella foto
    const sheet = m.quad && m.qScore >= 0.45 && m.quadArea >= 0.12 && m.quadArea <= 0.97 && m.outPaper <= 0.45 && m.bgFrac >= 0.03;
    if (sheet) {
      why.push('sfondo attorno al foglio');
      if (m.persp >= 2 || m.tilt >= 1.5) why.push('prospettiva');
      if (m.light >= 0.15) why.push('ombre e luce non uniforme');
      // sicuro: bordi netti e abbastanza sfondo (o prospettiva) da togliere
      if (m.qScore >= 0.5 && m.ringPaper <= 0.6 && (m.bgFrac >= 0.06 || m.persp >= 2.5)) return { level: 'auto', kind: 'photo', why };
      return { level: 'advise', why };
    }
    // foto fatta col telefono con il foglio riconosciuto dal suo testo: si ritaglia e si sistema la luce anche quando il
    // foglio riempie quasi tutta l'inquadratura e il piano è chiaro quanto la carta. Serve un segno che sia davvero uno
    // scatto (dati della fotocamera, oppure prospettiva, inclinazione o luce non uniforme): una schermata resta com'è.
    if (
      photoHint &&
      m.quad &&
      m.qText &&
      m.quadArea >= 0.12 &&
      (m.camera || m.persp >= 1 || m.tilt >= 0.7 || m.light >= 0.1) &&
      (m.quadArea <= 0.985 || m.light >= 0.1)
    ) {
      why.push(m.quadArea <= 0.985 ? 'foglio fotografato: ritaglio sui bordi' : 'foglio fotografato');
      if (m.persp >= 2 || m.tilt >= 1.5) why.push('prospettiva');
      if (m.light >= 0.1) why.push('ombre e luce non uniforme');
      return { level: 'auto', kind: 'photo', why };
    }
    // nessun bordo certo: una foto (cornice che non è carta) con luce molto irregolare; o una foto dichiarata con ombre forti
    const ringPhoto = m.ringPaper <= 0.35 && m.ringStd >= 12;
    if (ringPhoto && (m.light >= 0.25 || photoHint))
      return { level: 'advise', why: ['foto senza bordi del foglio trovati', ...(m.light >= 0.25 ? ['luce non uniforme'] : [])] };
    if ((photoHint || m.ringPaper <= 0.5) && m.light >= 0.3) return { level: 'advise', why: ['ombre e luce non uniforme'] };
    // scansione di un libro: si sbiancano le bande nere e la pagina accanto (il resto della pagina resta identico)
    const B = m.book;
    if (B?.any) {
      if (B.bands.length) why.push('bande nere ai bordi');
      if (B.strip.length) why.push('striscia della pagina accanto');
      else if (B.fold.length) why.push('ombra della rilegatura');
      if (m.curve >= 1.2) why.push('righe incurvate verso la rilegatura');
      return { level: 'auto', kind: 'trim', why };
    }
    if (m.curve >= 1.2) why.push('righe incurvate');
    return { level: '', why };
  }

  const photoAspect = (a, b) => {
    const r = Math.max(a, b) / Math.min(a, b);
    return [4 / 3, 16 / 9, 3 / 2].some(x => Math.abs(r - x) / x < 0.012);
  };

  /* le pagine di un documento (una volta sola per documento) */
  const memo = new WeakMap();
  function analyze(doc, { file = null, hasText = null } = {}) {
    if (memo.has(doc)) return memo.get(doc);
    const pr = (async () => {
      const t0 = performance.now();
      await carica('ScanKit'); // i bordi del foglio (measure)
      let camera = false;
      try {
        camera = cameraExif(doc.bytes) || (file && isImage(file) ? cameraExif(new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer())) : false);
      } catch {}
      const pages = [];
      let quiet = 0,
        cut = false;
      for (let p = 1; p <= doc.numPages; p++) {
        let txt = hasText?.[p - 1];
        if (txt == null) {
          try {
            txt = await pageHasText(doc.pdfjs, p);
          } catch {
            txt = false;
          }
        }
        if (txt) {
          pages.push({ p, level: '', text: true });
          continue;
        }
        if (quiet >= MAX_SCAN) {
          cut = true;
          break;
        }
        try {
          const v = (await doc.pdfjs.getPage(p)).getViewport({ scale: 1 });
          const r = await renderPageCanvas(doc.pdfjs, p, Math.min(150, (THUMB / Math.max(v.width, v.height)) * 72), { maxPixels: 1e6 });
          const pa = photoAspect(v.width, v.height),
            m = measure(r.canvas, camera || pa);
          r.canvas.width = r.canvas.height = 0;
          m.camera = camera;
          m.photoAspect = pa;
          const vd = verdict(m);
          pages.push({ p, ...vd, m });
          quiet = vd.level ? 0 : quiet + 1;
        } catch (e) {
          console.warn('controllo della pagina', p, e);
          pages.push({ p, level: '' });
        }
        await tick();
      }
      const lv = k => pages.filter(x => x.level === k).map(x => x.p);
      return { pages, auto: lv('auto'), advise: lv('advise'), camera, cut, ms: Math.round(performance.now() - t0) };
    })();
    memo.set(doc, pr);
    return pr;
  }

  /* le pagine scelte, al posto delle originali in una copia del PDF:
     - foto («photo»): migliorate come in «Migliora» (documento a colori: ritaglio e prospettiva, ombre e colore della
       carta tolti); il foglio quasi A4 diventa un A4 esatto;
     - scansioni di libri («trim»): bande nere e pagina accanto coperte di bianco, sul posto (la pagina resta identica,
       senza ricompressione, con le stesse misure: le posizioni non cambiano).
     plan: Map pagina → { kind, quad, cut } (da planOf) */
  async function improve(doc, list, { progress = () => {}, plan = null } = {}) {
    const { ScanWork } = await carica('ScanWork');
    list = [...new Set(list)].filter(p => p >= 1 && p <= doc.numPages).sort((a, b) => a - b);
    if (!list.length) return doc;
    const t0 = performance.now(),
      kindOf = p => plan?.get(p)?.kind || 'photo';
    const photos = list.filter(p => kindOf(p) === 'photo');
    let done = 0;
    const res = new Map(
      await inParallel(photos, Math.min(2, parallelSlots(photos.length)), async p => {
        const v = (await doc.pdfjs.getPage(p)).getViewport({ scale: 1 });
        const r = await renderPageCanvas(doc.pdfjs, p, Math.min(300, (MAXSIDE / Math.max(v.width, v.height)) * 72), { maxPixels: 14e6 });
        const opts = { mode: 'color', crop: 'auto', deskew: true, maxSide: 0 };
        let bmp = await createImageBitmap(r.canvas);
        let out = await ScanWork.run(bmp, opts, 'image/jpeg', 0.9);
        // i bordi trovati sulla miniatura e non alla risoluzione piena: si usano quelli (un filo più dentro)
        const q = plan?.get(p)?.quad;
        if (!out.quad && q) {
          const cx = q.reduce((s, a) => s + a[0], 0) / 4,
            cy = q.reduce((s, a) => s + a[1], 0) / 4;
          bmp = await createImageBitmap(r.canvas);
          out = await ScanWork.run(bmp, { ...opts, crop: q.map(([x, y]) => [x + (cx - x) * 0.008, y + (cy - y) * 0.008]) }, 'image/jpeg', 0.9);
        }
        r.canvas.width = r.canvas.height = 0;
        progress(++done / list.length, `pagina ${p} migliorata`);
        return [p, { ...out, size: [v.width, v.height] }];
      }),
    );
    const pdf = await loadLib(doc.bytes);
    for (const p of list) {
      if (kindOf(p) === 'trim') {
        const cut = plan.get(p).cut,
          page = pdf.getPage(p - 1),
          T = pageTransform(page),
          W = T.dw,
          H = T.dh;
        const rects = [
          [0, 0, W, cut[0] * H],
          [W * (1 - cut[1]), 0, W, H],
          [0, H * (1 - cut[2]), W, H],
          [0, 0, W * cut[3], H],
        ];
        for (const [x0, y0, x1, y1] of rects) {
          if (x1 - x0 <= 0 || y1 - y0 <= 0) continue;
          const a = T(x0, y0),
            b = T(x1, y1);
          page.drawRectangle({
            x: Math.min(a.x, b.x),
            y: Math.min(a.y, b.y),
            width: Math.abs(b.x - a.x),
            height: Math.abs(b.y - a.y),
            color: rgb(1, 1, 1),
            borderWidth: 0,
          });
        }
        progress(++done / list.length, `pagina ${p}: bordi ripuliti`);
        continue;
      }
      const r = res.get(p),
        long = Math.max(r.w, r.h),
        short = Math.min(r.w, r.h);
      // un foglio quasi A4 diventa un A4: le proporzioni stimate dalla prospettiva sbagliano di qualche punto (a volte ScanKit
      // le porta a quelle di una Letter, rara qui); gli altri fogli (scontrini, A5 di lato…) restano come sono, con il lato lungo di un A4
      const a4 = Math.abs(long / short / Math.SQRT2 - 1) <= 0.12,
        L = 841.89,
        S = a4 ? 595.28 : (L * short) / long;
      const [PW, PH] = r.quad ? (r.w >= r.h ? [L, S] : [S, L]) : r.size;
      const img = await pdf.embedJpg(r.bytes);
      pdf.removePage(p - 1);
      const page = pdf.insertPage(p - 1, [PW, PH]);
      page.drawImage(img, { x: 0, y: 0, width: PW, height: PH });
    }
    const bytes = await pdf.save({ useObjectStreams: true });
    const d = await openPdf(new File([bytes], doc.name, { type: 'application/pdf' }));
    return Object.assign(d, {
      base: doc.base,
      improvedFrom: doc,
      improved: list,
      photos: photos.filter(p => res.get(p)?.quad),
      trimmed: list.filter(p => kindOf(p) === 'trim'),
      ms: Math.round(performance.now() - t0),
    });
  }

  // il piano per improve(): per ogni pagina controllata, che cosa fare
  const planOf = a => new Map(a.pages.filter(x => x.m).map(x => [x.p, { kind: x.kind || 'photo', quad: x.m.quad, cut: x.m.book?.cut }]));

  /* per l'OCR senza interfaccia (più file insieme): il documento da leggere, migliorato dove il guadagno è chiaro */
  async function sourceFor(doc, { progress = () => {} } = {}) {
    if (doc.improvedFrom) return doc;
    let a = null;
    try {
      a = await analyze(doc);
    } catch (e) {
      console.warn(e);
    }
    if (!a || !a.auto.length) return doc;
    progress(
      null,
      a.pages.some(x => x.level === 'auto' && x.kind === 'photo')
        ? 'miglioramento della foto (ritaglio e luce)…'
        : 'pulizia dei bordi (bande nere, pagina accanto)…',
    );
    try {
      return await improve(doc, a.auto, { progress: (f, l) => progress(null, l), plan: planOf(a) });
    } catch (e) {
      console.warn('miglioramento delle pagine non riuscito', e);
      return doc;
    }
  }

  return { measure, verdict, analyze, improve, sourceFor, planOf, cameraExif };
})();
