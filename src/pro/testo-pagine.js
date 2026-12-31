import { h } from '../app/fondamenta.js';
import { pdfjsLib } from '../app/librerie.js';
/* Testo delle pagine di un PDF (con OCR sulle scansioni), comune alle letture dei documenti */
/* Estrai i dati dai documenti (tabelle ed Excel), testo delle pagine, Dividi per documento */
/* ---------- pagine «miste»: una scansione con del testo aggiunto dopo (modulo compilato al computer, date, note, timbri digitali) ----------
   Il testo aggiunto si legge dal PDF, la scansione sotto resta un'immagine. Basta poco testo perché la pagina «abbia testo»
   e venga saltata dall'OCR: qui si guarda anche cosa resta fuori dal testo già leggibile. Se nell'immagine restano righe di
   lettere la pagina è mista: la scansione si legge con l'OCR e si tiene solo quello che il PDF non ha già (niente doppioni).
   Le coordinate sono quelle della pagina a scala 1, dall'alto (come la vista). */
export const PageText = (() => {
  const memo = new WeakMap();
  function boxes(tc, vp) {
    const M = vp.transform,
      out = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const [a, b, c, d, e, f] = it.transform,
        n1 = Math.hypot(a, b) || 1,
        n2 = Math.hypot(c, d) || 1,
        hh = n2 > 1e-3 ? n2 : it.height || 10,
        w = it.width || 0;
      const P = [
        [0, -0.25 * hh],
        [w, -0.25 * hh],
        [0, hh],
        [w, hh],
      ].map(([s, t]) => {
        const x = e + (a / n1) * s + (c / n2) * t,
          y = f + (b / n1) * s + (d / n2) * t;
        return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
      });
      out.push({ x0: Math.min(...P.map(q => q[0])), x1: Math.max(...P.map(q => q[0])), y0: Math.min(...P.map(q => q[1])), y1: Math.max(...P.map(q => q[1])) });
    }
    return out;
  }
  // la parola (x0,y0,x1,y1) è già scritta nel PDF? (metà della sua area dentro il testo esistente)
  function covered(bx, x0, y0, x1, y1, frac = 0.5) {
    const A = Math.max(1e-6, (x1 - x0) * (y1 - y0));
    let s = 0;
    for (const b of bx) {
      const w = Math.min(x1, b.x1) - Math.max(x0, b.x0),
        hh = Math.min(y1, b.y1) - Math.max(y0, b.y0);
      if (w > 0 && hh > 0) s += w * hh;
    }
    return s / A >= frac;
  }
  // dove stanno le immagini nella pagina: una griglia a celle di Z punti (1 = c'è un'immagine) e la parte di pagina che coprono.
  // Le lettere si cercano solo lì: puntini, fregi e tabelle disegnati dal PDF non sono una scansione
  const Z = 4;
  function imageZones(ops, vp) {
    const O = pdfjsLib.OPS,
      cols = Math.ceil(vp.width / Z),
      rows = Math.ceil(vp.height / Z),
      grid = new Uint8Array(cols * rows),
      mul = pdfjsLib.Util.transform,
      stack = [];
    let m = vp.transform,
      n = 0;
    ops.fnArray.forEach((fn, i) => {
      const a = ops.argsArray[i];
      if (fn === O.save) stack.push(m);
      else if (fn === O.restore || fn === O.paintFormXObjectEnd) m = stack.pop() || m;
      else if (fn === O.transform) m = mul(m, a);
      else if (fn === O.paintFormXObjectBegin) {
        stack.push(m);
        if (a?.[0]) m = mul(m, a[0]);
      } else if (fn === O.paintImageXObject || fn === O.paintJpegXObject || fn === O.paintInlineImageXObject || fn === O.paintImageMaskXObject) {
        n++;
        const [x0, y0, x1, y1] = pdfjsLib.Util.getAxialAlignedBoundingBox([0, 0, 1, 1], m);
        const ca = Math.max(0, Math.floor(x0 / Z)),
          cb = Math.min(cols, Math.ceil(x1 / Z));
        for (let r = Math.max(0, Math.floor(y0 / Z)); r < Math.min(rows, Math.ceil(y1 / Z)); r++) if (cb > ca) grid.fill(1, r * cols + ca, r * cols + cb);
      }
    });
    return { n, grid, cols, rows, area: grid.reduce((t, v) => t + v, 0) / Math.max(1, grid.length) };
  }
  // righe di lettere nell'immagine, fuori dal testo già leggibile (pixel della pagina disegnata, scala s)
  function letters(g, W, H, s, bx, zone = null) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < g.length; i++) hist[g[i]]++;
    let acc = 0,
      bg = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= g.length / 2) {
        bg = v;
        break;
      }
    }
    if (bg < 110) return 0;
    const thr = Math.min(150, bg - 55),
      m = new Uint8Array(W * H);
    for (let i = 0; i < m.length; i++) m[i] = g[i] < thr ? 1 : 0;
    if (zone)
      for (let y = 0, i = 0; y < H; y++) {
        const r = Math.min(zone.rows - 1, Math.floor(y / s / Z)) * zone.cols;
        for (let x = 0; x < W; x++, i++) if (m[i] && !zone.grid[r + Math.min(zone.cols - 1, Math.floor(x / s / Z))]) m[i] = 0;
      }
    for (const b of bx) {
      const pad = 1.5 + (b.y1 - b.y0) * 0.12;
      const xa = Math.max(0, Math.floor((b.x0 - pad) * s)),
        xb = Math.min(W, Math.ceil((b.x1 + pad) * s)),
        ya = Math.max(0, Math.floor((b.y0 - pad) * s)),
        yb = Math.min(H, Math.ceil((b.y1 + pad) * s));
      for (let y = ya; y < yb; y++) m.fill(0, y * W + xa, y * W + Math.max(xa, xb));
    }
    const C = [],
      st = [];
    for (let i0 = 0; i0 < m.length; i0++) {
      if (m[i0] !== 1) continue;
      let x0 = W,
        x1 = 0,
        y0 = H,
        y1 = 0,
        n = 0;
      m[i0] = 2;
      st.push(i0);
      while (st.length) {
        const i = st.pop(),
          x = i % W,
          y = (i - x) / W;
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
            const j = Y * W + X;
            if (m[j] === 1) {
              m[j] = 2;
              st.push(j);
            }
          }
      }
      const w = x1 - x0 + 1,
        hh = y1 - y0 + 1;
      if (hh >= 5 && hh <= 60 && w <= hh * 12 && n >= w * hh * 0.08 && n <= w * hh * 0.9) C.push({ x0, x1, h: hh, cy: (y0 + y1) / 2 });
    }
    // lettere in fila: un vicino della stessa altezza, sulla stessa riga, a breve distanza
    C.sort((a, b) => a.x0 - b.x0);
    let k = 0;
    for (let i = 0; i < C.length; i++) {
      const a = C[i];
      for (let j = i + 1; j < C.length && C[j].x0 <= a.x1 + 2 * a.h; j++) {
        const b = C[j];
        if (Math.abs(a.cy - b.cy) < 0.35 * Math.max(a.h, b.h) && b.h < a.h * 2 && a.h < b.h * 2 && b.x0 >= a.x1 - 0.2 * a.h) {
          a.ok = b.ok = true;
          break;
        }
      }
    }
    for (const a of C) if (a.ok) k++;
    return k;
  }
  // 'none' (nessun testo, o al massimo 20 caratteri: scansione o pagina vuota), 'text' (testo leggibile), 'mixed' (testo aggiunto sopra una scansione)
  async function kind(pdfjs, p) {
    let M = memo.get(pdfjs);
    if (!M) memo.set(pdfjs, (M = new Map()));
    if (!M.has(p))
      M.set(
        p,
        (async () => {
          const page = await pdfjs.getPage(p),
            vp = page.getViewport({ scale: 1 }),
            tc = await page.getTextContent();
          const chars = tc.items.reduce((s, it) => s + (it.str ? it.str.replace(/\s/g, '').length : 0), 0);
          const pochi = chars <= 20;
          if (!chars) return { kind: 'none', chars, boxes: boxes(tc, vp) };
          const bx = boxes(tc, vp);
          let zone = null;
          try {
            zone = imageZones(await page.getOperatorList(), vp);
          } catch {}
          if (!zone?.n) return { kind: pochi ? 'none' : 'text', chars, boxes: bx };
          const s = Math.min(1.5, Math.sqrt(1.6e6 / (vp.width * vp.height))),
            v = page.getViewport({ scale: s });
          const W = Math.round(v.width),
            H = Math.round(v.height),
            c = h('canvas', { width: W, height: H }),
            ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, W, H);
          await page.render({ canvasContext: ctx, viewport: v, annotationMode: pdfjsLib.AnnotationMode.DISABLE }).promise;
          const px = ctx.getImageData(0, 0, W, H).data,
            g = new Uint8Array(W * H);
          c.width = c.height = 0;
          for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
          const n = letters(g, W, H, s, bx, zone);
          // estesa: le immagini coprono buona parte della pagina (una scansione, non un logo o una figura)
          return { kind: pochi ? 'none' : n >= 30 ? 'mixed' : 'text', chars, boxes: bx, letters: n, estesa: zone.area >= 0.35 };
        })().catch(e => {
          console.warn('pagina mista?', e);
          return { kind: 'text', chars: 0, boxes: [] };
        }),
      );
    return M.get(p);
  }
  // sotto il testo c'è una scansione da leggere? Vale anche con pochi caratteri aggiunti (una data, un numero di protocollo)
  async function sopraScansione(pdfjs, p) {
    const k = await kind(pdfjs, p);
    return k.kind === 'mixed' || (k.kind === 'none' && k.chars > 0 && (k.letters >= 30 || !!k.estesa));
  }
  // che cosa resta da leggere con l'OCR: 'tutta' (nessun testo, ma la pagina disegna qualcosa), 'mista' (testo più una scansione)
  // o niente: pagina con il suo testo, anche di tre parole (la copertina di una presentazione), o pagina bianca
  async function daLeggere(pdfjs, p) {
    const k = await kind(pdfjs, p);
    if (k.kind !== 'none' || k.chars) return (await sopraScansione(pdfjs, p)) ? 'mista' : '';
    const O = pdfjsLib.OPS,
      { fnArray } = await (await pdfjs.getPage(p)).getOperatorList();
    return fnArray.some(f => f === O.constructPath || f === O.shadingFill || (f >= O.paintFormXObjectBegin && f !== O.paintFormXObjectEnd)) ? 'tutta' : '';
  }
  return { kind, boxes, covered, letters, sopraScansione, imageZones, daLeggere };
})();
