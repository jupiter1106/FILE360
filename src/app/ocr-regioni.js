import { LEXICON_IT, pako } from './librerie.js';
import { OCRLayout } from './ocr-layout.js';
import { tessRead } from './ocr-motore.js';
import { OCRPrep } from './ocr-preparazione.js';
/* OCR: regioni della pagina (OCRRegions) e correzioni del testo letto (OCRFix) */
/* ---------- nella pagina: riquadri ruotati, zone a mano e pulizia della lettura (servono il motore OCR e il lessico) ---------- */
export const OCRRegions = (() => {
  const core = t => (t || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const mid = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const inside = (b, r, m = 0) => {
    const [x, y] = mid(b);
    return x > r.x0 - m && x < r.x1 + m && y > r.y0 - m && y < r.y1 + m;
  };
  const overlap = (a, b, m = 0) => Math.min(a.x1, b.x1) + m > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) + m > Math.max(a.y0, b.y0);
  const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
  const textOf = ws => ws.filter(w => (w.text || '').trim());
  const isNum = t => /^\d+([.,/:-]\d+)*$/.test(t);
  // riga letta da Tesseract come testo verticale: linea di base quasi verticale (o riquadro alto e stretto)
  function isVert(l) {
    const b = l.baseline,
      bb = l.bbox;
    if (!bb) return false;
    const w = bb.x1 - bb.x0,
      h = bb.y1 - bb.y0;
    if (
      h < 1.5 * w ||
      textOf(l.words || [])
        .map(x => core(x.text))
        .join('').length < 2
    )
      return false;
    if (b && (b.x0 !== b.x1 || b.y0 !== b.y1)) return Math.abs(b.y1 - b.y0) > 2 * Math.abs(b.x1 - b.x0);
    return h > 3 * w;
  }
  const upOf = l => {
    const b = l.baseline;
    return b && b.y0 !== b.y1 ? b.y1 < b.y0 : null;
  };
  // righe verticali vicine e con lo stesso verso → un riquadro
  function clusters(lines) {
    const out = [];
    for (const l of [...lines].sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
      const b = l.bbox,
        up = upOf(l),
        th = b.x1 - b.x0;
      const g = out.find(
        o =>
          (o.up == null || up == null || o.up === up) && b.x0 - o.bbox.x1 < Math.max(th, o.th) * 2.2 && Math.min(o.bbox.y1, b.y1) > Math.max(o.bbox.y0, b.y0),
      );
      if (g) {
        g.bbox = union(g.bbox, b);
        g.lines.push(l);
        g.th = Math.max(g.th, th);
        if (g.up == null) g.up = up;
      } else out.push({ bbox: { ...b }, th, up, lines: [l] });
    }
    return out;
  }
  /* riquadri candidati: blocchi geometrici (catene verticali, con cornice) ∪ righe verticali di Tesseract; mai dentro le tabelle */
  let isWordG = () => false;
  function candidates(data, lay, s, tables) {
    const vl = (data.lines || []).filter(isVert);
    const regs = (lay.rot || []).map(b => ({ bbox: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }, frame: b.frame || null, geo: true, n: b.n, tl: [], up: null }));
    for (const c of clusters(vl)) {
      const g = regs.find(r => overlap(r.frame || r.bbox, c.bbox, 3 * s));
      if (g) {
        g.tl.push(...c.lines);
        if (g.up == null) g.up = c.up;
        g.bbox = union(g.bbox, c.bbox);
        continue;
      }
      const ws = c.lines.flatMap(l => textOf(l.words || [])),
        chars = ws.map(w => core(w.text)).join('').length;
      if (chars >= 6) regs.push({ bbox: c.bbox, frame: null, geo: false, tl: c.lines, up: c.up });
    }
    const area = b => (b.x1 - b.x0) * (b.y1 - b.y0);
    // blocco solo geometrico dove la lettura orizzontale è buona (parole vere, sicure): sono righe vere fuse (stampa sfocata, interlinea stretta)
    const goodH = r => {
      let n = 0;
      for (const w of data.words || []) {
        if (!w.bbox || !inside(w.bbox, r.frame || r.bbox)) continue;
        const t = core(w.text),
          b = w.bbox;
        if (t.length >= 3 && (w.confidence ?? 0) >= 60 && b.x1 - b.x0 > b.y1 - b.y0 && (isWordG(t) || isNum(t))) n += t.length;
      }
      return n;
    };
    return regs.filter(r => !(tables || []).some(t => inside(r.bbox, t) && area(t) > 2 * area(r.frame || r.bbox)) && (r.tl.length || goodH(r) < 10));
  }
  /* lettura del ritaglio girato (PSM 6) nel verso suggerito dalla linea di base; se non è chiaramente buona anche
     nell'altro verso, e vince la lettura con più parole vere. Riempie reg.angle, reg.lines (solo se sicura), reg.words (geometria per il PDF) */
  async function readRotated(worker, img, reg, s, { isWord, fix = true, log = [], page = 0 } = {}) {
    const f = reg.frame,
      m = Math.round(0.8 * s);
    const box = f
      ? { x0: f.x0 + m, y0: f.y0 + m, x1: f.x1 - m, y1: f.y1 - m }
      : { x0: reg.bbox.x0 - s, y0: reg.bbox.y0 - s, x1: reg.bbox.x1 + s, y1: reg.bbox.y1 + s };
    if (box.x1 - box.x0 < 4 || box.y1 - box.y0 < 4) return reg;
    const read = async cw => {
      const { img: ri, back } = OCRLayout.cropRot(img, box, cw);
      const d = await tessRead(worker, ri);
      const ws = textOf(d.words || []);
      const n = ws.reduce((t, w) => t + core(w.text).length, 0);
      return { cw, d, back, sc: OCRLayout.rotScore(ws, isWord), conf: n ? ws.reduce((t, w) => t + (w.confidence ?? 0) * core(w.text).length, 0) / n : 0 };
    };
    const first = reg.up === false ? false : true;
    let best = await read(first),
      other = null;
    if (!(reg.up != null && best.sc >= 12 && best.conf >= 80)) {
      other = await read(!first);
      if (other.sc > best.sc) [best, other] = [other, best];
    }
    const sure = best.sc >= 12 && best.conf >= 50 && (other ? best.sc >= 2 * other.sc + 4 : best.conf >= 80);
    reg.angle = best.cw ? 270 : 90;
    reg.conf = Math.round(best.conf);
    reg.sure = sure;
    reg.score = [best.sc, other ? other.sc : null];
    if (!sure) return reg;
    const lines = (best.d.lines || []).filter(l => textOf(l.words || []).length);
    for (const l of lines)
      l.words = (l.words || []).filter(w => (w.text || '').trim() && ((w.confidence ?? 0) >= 35 || isWord(core(w.text).toLowerCase()) || isNum(core(w.text))));
    if (fix) {
      try {
        OCRFix.correctLines(lines, { log, page });
      } catch (e) {
        console.warn(e);
      }
    }
    reg.lines = [];
    reg.words = [];
    for (const l of lines) {
      if (!l.words.length) continue;
      reg.lines.push(
        l.words
          .map((w, k) => w.text + (k < l.words.length - 1 && !w.glue ? ' ' : ''))
          .join('')
          .trim(),
      );
      const rh = l.rowAttributes?.row_height,
        size = rh && rh > 3 ? rh / 0.92 : (l.bbox.y1 - l.bbox.y0) / 1.18,
        bl = l.baseline;
      const baseAt = (x, w) => (bl && bl.x1 !== bl.x0 ? bl.y0 + ((x - bl.x0) * (bl.y1 - bl.y0)) / (bl.x1 - bl.x0) : w.bbox.y1 - (w.bbox.y1 - w.bbox.y0) * 0.18);
      for (const w of l.words)
        reg.words.push({
          text: w.text,
          conf: w.confidence,
          size,
          p0: best.back(w.bbox.x0, baseAt(w.bbox.x0, w)),
          p1: best.back(w.bbox.x1, baseAt(w.bbox.x1, w)),
        });
    }
    if (!reg.lines.length) {
      delete reg.lines;
      delete reg.words;
      reg.sure = false;
    }
    return reg;
  }
  /* togliere parole dalla lettura (in tutte le sue viste: parole, righe, paragrafi, blocchi) */
  function removeWords(data, drop) {
    if (!drop || !drop.size) return 0;
    const symDrop = new Set();
    for (const w of drop) for (const sy of w.symbols || []) symDrop.add(sy);
    // la stessa parola può comparire come oggetti diversi nelle viste della lettura (righe / elenco delle parole): si riconosce anche da testo e riquadro
    const key = w => (w && w.bbox ? `${w.text}|${w.bbox.x0}|${w.bbox.y0}|${w.bbox.x1}|${w.bbox.y1}` : null),
      keys = new Set([...drop].map(key).filter(Boolean));
    const gone = w => drop.has(w) || keys.has(key(w));
    const fixLine = l => {
      const had = (l.words || []).length;
      l.words = (l.words || []).filter(w => !gone(w));
      if (l.words.length !== had) l.text = l.words.map(w => w.text).join(' ');
      return l.words.some(w => (w.text || '').trim()) || !had;
    };
    const seen = new Set();
    const keepLine = l => {
      if (!seen.has(l)) {
        seen.add(l);
        l._keep = fixLine(l);
      }
      return l._keep;
    };
    for (const b of data.blocks || []) {
      const hadB = (b.paragraphs || []).length;
      for (const pa of b.paragraphs || []) pa.lines = (pa.lines || []).filter(keepLine);
      b.paragraphs = (b.paragraphs || []).filter(pa => pa.lines.length);
      if (hadB && !b.paragraphs.length) b._gone = true;
    }
    if (data.blocks) data.blocks = data.blocks.filter(b => !b._gone);
    for (const pa of data.paragraphs || []) pa.lines = (pa.lines || []).filter(keepLine);
    if (data.paragraphs) data.paragraphs = data.paragraphs.filter(pa => (pa.lines || []).length);
    data.lines = (data.lines || []).filter(keepLine);
    for (const l of seen) delete l._keep;
    data.words = (data.words || []).filter(w => !gone(w));
    if (data.symbols) data.symbols = data.symbols.filter(sy => !symDrop.has(sy));
    return drop.size;
  }
  /* dopo la lettura principale: riquadri ruotati e zone a mano; le loro parole escono dalla lettura.
     Restituisce lo stato da usare per le riletture (maschera) e per la pulizia finale. */
  /* colore dell'inchiostro di un riquadro (pixel dell'immagine preparata): saturazione mediana dei punti scuri, letta sulla
     pagina originale a colori. null se la pagina non c'è o è in grigio */
  function inkSampler(canvas, prep) {
    if (!canvas || !canvas.width || !prep || !prep.M || !prep.img) return null;
    const CW = canvas.width,
      CH = canvas.height,
      px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, CW, CH).data;
    // pagina in grigio: nessun punto saturo su un campione regolare
    let sat = 0;
    for (let i = 0; i < CW * CH; i += 97) {
      const o = i * 4;
      if (Math.max(px[o], px[o + 1], px[o + 2]) - Math.min(px[o], px[o + 1], px[o + 2]) > 40) sat++;
    }
    if (sat < 20) return null;
    const Mi = OCRPrep.inv(prep.M),
      Wp = prep.warp,
      img = prep.img;
    return b => {
      const x0 = Math.max(0, Math.floor(b.x0)),
        x1 = Math.min(img.w, Math.ceil(b.x1)),
        y0 = Math.max(0, Math.floor(b.y0)),
        y1 = Math.min(img.h, Math.ceil(b.y1));
      const step = Math.max(1, Math.round(Math.sqrt(((x1 - x0) * (y1 - y0)) / 1500))),
        c = [];
      for (let y = y0; y < y1; y += step)
        for (let x = x0; x < x1; x += step) {
          if (img.g[y * img.w + x] >= 130) continue;
          let xx = x,
            yy = y;
          if (Wp) [xx, yy] = OCRLayout.unwarp(Wp, xx, yy);
          const [ox, oy] = OCRPrep.apply(Mi, xx, yy),
            X = Math.round(ox),
            Y = Math.round(oy);
          if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
          const o = (Y * CW + X) * 4;
          c.push(Math.max(px[o], px[o + 1], px[o + 2]) - Math.min(px[o], px[o + 1], px[o + 2]));
        }
      if (c.length < 8) return -1;
      c.sort((a, b) => a - b);
      return c[c.length >> 1];
    };
  }
  /* striscia della pagina accanto (scansione di un libro aperto) rimasta sul bordo sinistro o destro: una colonna di pezzi
     di parole tagliati, separata dal testo della pagina da un corridoio bianco. Si riconosce dalle parole: tante «parole»
     che non esistono (pezzi), su una buona parte dell'altezza. Le note a margine vere (parole intere) e la numerazione
     delle righe (solo cifre) restano. Restituisce i riquadri tolti */
  function edgeStrips(data, W, H, isWord, avoid = []) {
    const ws = (data.words || []).filter(w => w.bbox && core(w.text));
    if (ws.length < 30) return [];
    const out = [],
      drop = new Set(),
      lim = Math.round(W * 0.2);
    for (const left of [true, false]) {
      // copertura orizzontale delle parole nella fascia del bordo (0..lim dal bordo)
      // (qualche «parola» lunga e falsa, come un filetto letto come testo, può attraversare il corridoio: si tollera)
      const cov = new Uint16Array(lim + 1),
        X = x => (left ? x : W - x);
      for (const w of ws) {
        const a = Math.max(0, Math.min(X(w.bbox.x0), X(w.bbox.x1))),
          b = Math.min(lim, Math.max(X(w.bbox.x0), X(w.bbox.x1)));
        for (let x = Math.floor(a); x <= b && x <= lim; x++) cov[x]++;
      }
      const nl = (data.lines || []).length,
        few = Math.max(2, Math.round(nl * 0.06));
      for (let x = 0; x <= lim; x++) cov[x] = cov[x] > few ? 1 : 0;
      // corridoi bianchi: si sceglie il più largo con abbastanza parole dalla parte del bordo
      let best = null;
      for (let x = Math.round(W * 0.01); x < lim;) {
        if (cov[x]) {
          x++;
          continue;
        }
        let e = x;
        while (e + 1 < lim && !cov[e + 1]) e++;
        if (e - x + 1 >= W * 0.006) {
          const cand = ws.filter(w => Math.max(X(w.bbox.x0), X(w.bbox.x1)) < x);
          if (cand.length >= 6 && (!best || e - x > best.e - best.x)) best = { x, e, cand };
        }
        x = e + 1;
      }
      if (!best || best.e >= lim - 1) continue; // nessun testo dopo il corridoio: è il margine della pagina, non una striscia
      const c = best.cand,
        y0 = Math.min(...c.map(w => w.bbox.y0)),
        y1 = Math.max(...c.map(w => w.bbox.y1));
      if (y1 - y0 < H * 0.25) continue;
      if (c.filter(w => /^\d+$/.test(core(w.text))).length > c.length * 0.5) continue; // numerazione delle righe
      const toks = c.map(w => core(w.text)).filter(t => /\p{L}{3,}/u.test(t)),
        non = toks.filter(t => !isWord(t.toLowerCase())).length;
      // pezzi tagliati: o tante non-parole, o la colonna stretta che tocca il bordo dell'immagine (il taglio della pagina accanto)
      const reach = Math.max(...c.map(w => Math.max(X(w.bbox.x0), X(w.bbox.x1)))),
        atEdge = c.filter(w => Math.min(X(w.bbox.x0), X(w.bbox.x1)) <= W * 0.006).length;
      const cut = reach <= W * 0.12 && atEdge >= c.length * 0.4;
      if (!cut && (toks.length < 4 || non / toks.length < 0.34)) continue;
      const xa = left ? 0 : W - best.x,
        xb = left ? best.x : W;
      if (avoid.some(q => Math.min(q.x1, xb) > Math.max(q.x0, xa))) continue; // un riquadro ruotato sul bordo non è la pagina accanto
      c.forEach(w => drop.add(w));
      out.push({ x0: xa, y0: 0, x1: xb, y1: H }); // il corridoio vale per tutta l'altezza: tutta la colonna è della pagina accanto
    }
    // le righe che avevano anche pezzi della striscia si stringono sulle parole rimaste (altrimenti il Word le vede larghe fin sul bordo)
    const touched = new Set(),
      dk = new Set([...drop].map(w => `${w.text}|${w.bbox.x0}|${w.bbox.y0}`)),
      hit = l => (l.words || []).some(w => drop.has(w) || (w.bbox && dk.has(`${w.text}|${w.bbox.x0}|${w.bbox.y0}`)));
    for (const l of [
      ...(data.lines || []),
      ...(data.paragraphs || []).flatMap(pa => pa.lines || []),
      ...(data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(pa => pa.lines || [])),
    ])
      if (hit(l)) touched.add(l);
    removeWords(data, drop);
    for (const l of touched) {
      const bb = (l.words || []).filter(w => w.bbox && (w.text || '').trim()).map(w => w.bbox);
      if (bb.length && l.bbox)
        l.bbox = {
          x0: Math.min(...bb.map(b => b.x0)),
          y0: Math.min(...bb.map(b => b.y0)),
          x1: Math.max(...bb.map(b => b.x1)),
          y1: Math.max(...bb.map(b => b.y1)),
        };
    }
    return out;
  }
  /* «Alimentazione: 12 V c.c.» vicino a una foto presa per uno scarabocchio: le parole corte («12», «V», «a») non bastano da sole a
     dirsi stampate, ma se sono lette con sicurezza e poggiano sulla riga di quelle stampate, accanto a loro, restano */
  function salvaCorte(data, sp, hPrint) {
    const key = w => `${w.text}|${w.bbox.x0}|${w.bbox.y0}`,
      tenute = new Map(sp.keep.filter(w => w.bbox).map(w => [key(w), w])),
      via = new Map([...sp.drop].filter(w => w.bbox).map(w => [key(w), w]));
    for (const l of data.lines || []) {
      const ws = (l.words || []).filter(w => w.bbox && core(w.text));
      const stampate = ws.filter(w => !via.has(key(w)));
      if (stampate.length < 1 || stampate.reduce((t, w) => t + core(w.text).length, 0) < 6) continue;
      for (let giro = 0; giro < 4; giro++)
        for (const w of ws) {
          const d = via.get(key(w)),
            c = core(w.text);
          if (!d || (w.confidence ?? 0) < 80 || c.length > 4 || w.bbox.y1 - w.bbox.y0 > hPrint * 1.4) continue;
          const vicina = ws.find(
            v => !via.has(key(v)) && Math.abs(v.bbox.y1 - w.bbox.y1) < hPrint * 0.4 && Math.max(v.bbox.x0 - w.bbox.x1, w.bbox.x0 - v.bbox.x1) < hPrint * 1.6,
          );
          if (!vicina) continue;
          via.delete(key(w));
          sp.drop.delete(d);
          if (!tenute.has(key(w))) sp.keep.push(d);
        }
    }
  }
  function afterMain(data, lay, s, W, H, { isWord, tables = [], ink = null } = {}) {
    const st = { rot: [], hand: [], mask: [], strips: [], hPrint: 12 * s, dropped: { rot: 0, hand: 0 } };
    // striscia della pagina accanto: dopo i riquadri ruotati (il testo verticale letto in orizzontale sembra fatto di pezzi), mai sopra di essi
    const strips = () => {
      try {
        st.strips = edgeStrips(
          data,
          W,
          H,
          isWord,
          st.rot.map(r => (r.frame ? union(r.frame, r.bbox) : r.bbox)),
        );
        st.strips.forEach(b => st.mask.push({ ...b }));
      } catch (e) {
        console.warn('striscia della pagina accanto', e);
      }
    };
    if (!lay) {
      strips();
      return st;
    }
    // riquadri ruotati
    isWordG = t => isWord(t.toLowerCase());
    st.rot = candidates(data, lay, s, tables);
    const dropR = new Set();
    for (const r of st.rot) {
      const zone = r.frame ? union(r.frame, r.bbox) : r.bbox;
      for (const l of r.tl) for (const w of l.words || []) dropR.add(w);
      for (const l of data.lines || []) {
        const lb = l.bbox;
        if (!lb || !overlap(lb, zone)) continue;
        // riga del corpo che sfiora il riquadro: le sue parole sicure restano
        const outside = Math.max(0, zone.x0 - lb.x0) + Math.max(0, lb.x1 - zone.x1),
          body = !isVert(l) && outside > 0.5 * (lb.x1 - lb.x0);
        for (const w of l.words || []) if (w.bbox && inside(w.bbox, zone) && !(body && (w.confidence ?? 0) >= 70)) dropR.add(w);
      }
      st.mask.push({ ...zone });
    }
    st.gone = { rot: [...dropR].map(w => w.text), hand: [] };
    st.dropped.rot = removeWords(data, dropR);
    strips();
    // scrittura a mano (i riquadri ruotati sono esclusi)
    const avoid = st.rot.map(r => (r.frame ? union(r.frame, r.bbox) : r.bbox));
    const sp = OCRLayout.handZones(lay.groups, data.words || [], s, W, H, isWord, avoid, ink);
    st.hPrint = sp.hPrint || st.hPrint;
    salvaCorte(data, sp, st.hPrint);
    st.hand = sp.zones.map(z => {
      const kept = sp.keep.filter(w => inside(w.bbox, z));
      const hz = z.y1 - z.y0,
        wz = z.x1 - z.x0;
      // firma: tratto grande e largo, senza testo stampato dentro, nella metà bassa della pagina
      const sign = !kept.length && hz >= 1.8 * st.hPrint && wz >= 2.5 * hz && z.y0 > H * 0.45;
      return {
        type: sign ? 'signature' : 'hand',
        bbox: { x0: Math.max(0, z.x0), y0: Math.max(0, z.y0), x1: Math.min(W, z.x1), y1: Math.min(H, z.y1) },
        keep: kept.map(w => ({ ...w.bbox })),
      };
    });
    st.gone.hand = [...sp.drop].map(w => [w.text, Math.round(w.confidence ?? 0), Math.round(w.bbox.x0), Math.round(w.bbox.y0)]);
    st.dropped.hand = removeWords(data, sp.drop);
    for (const z of st.hand) st.mask.push({ ...z.bbox, keep: z.keep });
    return st;
  }
  // parola rimasta (o entrata con le riletture) in una zona a mano: resta solo se è chiaramente stampa
  const printLike = (w, st, isWord) => {
    const t = core(w.text),
      c = w.confidence ?? 0;
    return c >= 85 && t.length >= 3 && (isWord(t.toLowerCase()) || isNum(t)) && w.bbox.y1 - w.bbox.y0 <= st.hPrint * 1.4;
  };
  // distanza orizzontale (righe verticali) o verticale (orizzontali) del centro della parola da una riga di scanner
  function lineDist(L, x, y) {
    const p = L.pts;
    if (!p || p.length < 4) return 1e9;
    const along = L.vert ? y : x,
      across = L.vert ? x : y;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const a = L.vert ? p[i + 1] : p[i],
        b = L.vert ? p[i + 3] : p[i + 2];
      if (along >= Math.min(a, b) - 1 && along <= Math.max(a, b) + 1) {
        const t = b === a ? 0 : (along - a) / (b - a),
          c = L.vert ? p[i] + t * (p[i + 2] - p[i]) : p[i + 1] + t * (p[i + 3] - p[i + 1]);
        return Math.abs(across - c);
      }
    }
    return 1e9;
  }
  /* pulizia finale (dopo le riletture): parole nelle zone, «|» sulle righe dello scanner, zeri dei numeri letti «@» */
  function finish(data, st, s, { isWord, scanLines = [] } = {}) {
    const drop = new Set();
    let bars = 0,
      zeros = 0;
    for (const w of data.words || []) {
      if (!w.bbox || !(w.text || '').trim()) continue;
      if (st.rot.some(r => inside(w.bbox, r.frame ? union(r.frame, r.bbox) : r.bbox))) {
        drop.add(w);
        continue;
      }
      if ((st.strips || []).some(b => inside(w.bbox, b))) {
        drop.add(w);
        continue;
      }
      const z = st.hand.find(z => inside(w.bbox, z.bbox));
      if (z && !z.keep.some(k => overlap(k, w.bbox)) && !printLike(w, st, isWord)) {
        drop.add(w);
        continue;
      }
      // briciole accanto a una zona a mano (code di firme, segni): corte, incerte e senza senso
      const c0 = core(w.text);
      if (
        !z &&
        c0.length <= 2 &&
        (w.confidence ?? 0) < 60 &&
        !(c0.length === 2 && isWord(c0.toLowerCase())) &&
        !isNum(c0) &&
        st.hand.some(h => overlap(h.bbox, w.bbox, st.hPrint))
      ) {
        drop.add(w);
        continue;
      }
      const t = w.text.trim(),
        [cx, cy] = mid(w.bbox);
      // tratti della riga dello scanner letti come lettere
      if (
        scanLines.length &&
        w.bbox.x1 - w.bbox.x0 <= 2.5 * s &&
        /^[|¦!Il\[\]1]$/.test(t) &&
        ((w.confidence ?? 0) < 80 || /^[|¦!]$/.test(t)) &&
        scanLines.some(L => lineDist(L, cx, cy) <= 3 * s)
      ) {
        drop.add(w);
        bars++;
        continue;
      }
      if (scanLines.length && /^[|¦]|[|¦]$/.test(t) && t.length > 1) {
        const ok = scanLines.some(L => L.vert && (lineDist(L, w.bbox.x0, cy) <= 3 * s || lineDist(L, w.bbox.x1, cy) <= 3 * s));
        if (ok) {
          w.text = t.replace(/^[|¦]+|[|¦]+$/g, '');
          bars++;
          if (!w.text) drop.add(w);
        }
      }
      // numeri: lo zero barrato dei timbri letto «@» (o «Ø»), fra cifre
      if (/^[\d@ØøO.,/:-]+$/.test(t) && (t.match(/\d/g) || []).length >= 3 && /[@Øø]|\dO|O\d/.test(t)) {
        w.text = t.replace(/[@ØøO]/g, '0');
        zeros++;
      }
    }
    removeWords(data, drop);
    if (zeros || bars) for (const l of data.lines || []) l.text = (l.words || []).map(w => w.text).join(' ');
    return { dropped: drop.size, bars, zeros };
  }
  // le regioni del contratto (per il Word e il PDF ricercabile)
  function regions(st, lay, data) {
    const out = [];
    for (const r of st.rot) {
      const o = {
        type: 'rotated',
        bbox: { ...(r.frame || r.bbox) },
        angle: r.angle || (r.up === false ? 90 : 270),
        conf: r.conf ?? 0,
        frame: !!r.frame,
        sure: !!r.sure,
      };
      if (r.lines && r.sure) {
        o.lines = r.lines;
        o.words = r.words;
      }
      out.push(o);
    }
    for (const z of st.hand) if (!(st.strips || []).some(b => inside(z.bbox, b))) out.push({ type: z.type, bbox: z.bbox, keep: z.keep }); // nella striscia della pagina accanto non c'è nulla da tenere
    for (const b of st.strips || []) out.push({ type: 'strip', bbox: { ...b } });
    for (const d of (lay && lay.dots) || []) {
      const ws = (data.words || []).filter(w => w.bbox && inside(w.bbox, d));
      out.push({
        type: 'stamp',
        bbox: { x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1 },
        conf: ws.length ? Math.round(ws.reduce((t, w) => t + (w.confidence ?? 0), 0) / ws.length) : 0,
        dots: true,
      });
    }
    return out;
  }
  return { isVert, candidates, readRotated, removeWords, afterMain, finish, regions, inkSampler, edgeStrips };
})();

/* =====================================================================
   Correttore del testo riconosciuto (italiano)
   - lessico: frequenze d'uso (wordfreq) + dizionario Hunspell it_IT con le regole di flessione
   - modello degli errori OCR: lettere che si confondono (rn/m, cl/d, l/i/1, e/c…), accenti, apostrofi,
     lettere mancanti o in più, parole spezzate o attaccate (con la distanza reale tra le parole sulla pagina)
   - regole di contesto: elisioni (dell’Ufficio), sì/si, è/é, accenti scritti con l'apostrofo, punteggiatura
   ===================================================================== */
export const OCRFix = (() => {
  let LX = null;
  const ALPH = 'abcdefghijklmnopqrstuvwxyzàèéìòù';
  const ACC = { a: 'àá', e: 'èé', i: 'ìí', o: 'òó', u: 'ùú', à: 'aá', è: 'eé', é: 'eè', ì: 'ií', ò: 'oó', ù: 'uú', á: 'aà', í: 'iì', ó: 'oò', ú: 'uù' };
  // coppie che l'OCR scambia spesso (in entrambe le direzioni)
  const CONF = [
    ['l', 'i'],
    ['l', '1'],
    ['i', '1'],
    ['l', 't'],
    ['i', 'j'],
    ['i', 'l'],
    ['e', 'c'],
    ['e', 'o'],
    ['o', 'c'],
    ['a', 'o'],
    ['a', 'e'],
    ['n', 'u'],
    ['n', 'r'],
    ['h', 'b'],
    ['h', 'n'],
    ['f', 't'],
    ['f', 'l'],
    ['r', 't'],
    ['c', 'r'],
    ['v', 'y'],
    ['u', 'v'],
    ['s', '5'],
    ['o', '0'],
    ['g', 'q'],
    ['m', 'n'],
    ['b', 'o'],
    ['d', 'a'],
    ['g', 'y'],
    ['z', '2'],
    ['s', 'e'],
    ['rn', 'm'],
    ['cl', 'd'],
    ['li', 'h'],
    ['ii', 'u'],
    ['in', 'm'],
    ['ni', 'm'],
    ['iu', 'm'],
    ['vv', 'w'],
    ['fi', 'ti'],
    ['ri', 'n'],
    ['ln', 'h'],
    ['tl', 'd'],
    ['ll', 'il'],
    ['rr', 'n'],
    ['nn', 'm'],
    ['ci', 'a'],
    ['cl', 'a'],
    ['f', 'r'],
  ];
  const CONFMAP = new Map();
  for (const [a, b] of CONF) {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      if (!CONFMAP.has(x)) CONFMAP.set(x, new Set());
      CONFMAP.get(x).add(y);
    }
  }
  const SPURIOUS = '\'’`´.,-^~"¨';
  const ELISION = new Set([
    'l',
    'un',
    'dell',
    'dall',
    'nell',
    'sull',
    'all',
    'coll',
    'pell',
    'quest',
    'quell',
    'bell',
    'sant',
    'tutt',
    'c',
    'd',
    'm',
    's',
    't',
    'v',
    'n',
    'ch',
    'cos',
    'com',
    'dov',
    'nient',
    'senz',
    'anch',
    'quand',
    'buon',
    'grand',
    'mezz',
    'nessun',
    'qualcun',
    'ciascun',
    'alcun',
    'ogn',
    'quant',
    'tant',
    'cent',
    'mill',
  ]);
  const KEEP_ACCENTED = new Set([
    'là',
    'lì',
    'né',
    'sé',
    'già',
    'più',
    'può',
    'ciò',
    'così',
    'perché',
    'poiché',
    'giù',
    'è',
    'sì',
    'dà',
    'tè',
    'blu',
    'piè',
    'ché',
  ]);
  const APOS_OK = new Set(['po', 'di', 'fa', 'va', 'sta', 'da', 'mo', 'be', 'to']); // po', di' (imperativo)…
  const ROMAN = /^[IVXLCDM]+$/;

  function init() {
    if (LX) return LX;
    const unz = b64 => {
      const bin = atob(b64),
        u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(pako.inflate(u));
    };
    const freq = new Map();
    for (const ln of unz(LEXICON_IT.freq).split('\n')) {
      const sp = ln.indexOf(' ');
      const cb = +ln.slice(0, sp);
      for (const w of ln.slice(sp + 1).split(' ')) if (w && !freq.has(w)) freq.set(w, cb);
    }
    const [affTxt, dicTxt] = unz(LEXICON_IT.hun).split('\n%%\n');
    const dic = new Map();
    for (const ln of dicTxt.split('\n')) {
      const k = ln.indexOf('/');
      const w = k < 0 ? ln : ln.slice(0, k),
        fl = k < 0 ? '' : ln.slice(k + 1);
      dic.set(w, (dic.get(w) || '') + fl);
    }
    const sfx = new Map();
    let maxAdd = 0;
    const contFlags = new Set();
    for (const ln of affTxt.split('\n')) {
      const p = ln.split(/\s+/);
      if (p[0] !== 'SFX' || p.length < 5) continue;
      let add = p[3],
        cont = '';
      if (add.includes('/')) [add, cont] = add.split('/');
      if (add === '0') add = '';
      if (add.includes("'")) continue;
      const e = { flag: p[1], strip: p[2] === '0' ? '' : p[2], cond: p[4] === '.' ? null : new RegExp(p[4] + '$'), cont };
      if (!sfx.has(add)) sfx.set(add, []);
      sfx.get(add).push(e);
      maxAdd = Math.max(maxAdd, add.length);
      for (const c of cont) contFlags.add(c);
    }
    LX = { freq, dic, sfx, maxAdd, contFlags, cache: new Map() };
    return LX;
  }
  /* Hunspell: la parola è una forma valida (lemma + suffissi, anche a due livelli)? */
  function hun(w) {
    const { dic, sfx, maxAdd, contFlags } = LX;
    if (dic.has(w)) return true;
    const strip1 = (word, accept) => {
      for (let L = 0; L <= Math.min(word.length - 1, maxAdd); L++) {
        const list = sfx.get(L ? word.slice(-L) : '');
        if (!list) continue;
        const base = L ? word.slice(0, -L) : word;
        for (const e of list) {
          const stem = base + e.strip;
          if (e.cond && !e.cond.test(stem)) continue;
          if (accept(stem, e)) return true;
        }
      }
      return false;
    };
    return strip1(w, (stem, e) => {
      const fl = dic.get(stem);
      if (fl && fl.includes(e.flag)) return true;
      if (!contFlags.has(e.flag)) return false;
      return strip1(stem, (stem2, e2) => e2.cont.includes(e.flag) && (dic.get(stem2) || '').includes(e2.flag));
    });
  }
  /* frequenza in centibel (più basso = più comune); null se non è una parola */
  function cb(w) {
    const { freq, cache } = LX;
    if (cache.has(w)) return cache.get(w);
    let v = freq.get(w);
    if (v == null) v = hun(w) ? 730 : null;
    if (cache.size > 200000) cache.clear();
    cache.set(w, v);
    return v;
  }
  const isWord = w => cb(w) != null;

  /* varianti con il loro costo (≈ -log10 probabilità dell'errore) */
  function edits(s, cheapOnly) {
    const out = new Map();
    const put = (w, c) => {
      if (w && (!out.has(w) || out.get(w) > c)) out.set(w, c);
    };
    for (let i = 0; i <= s.length; i++) {
      const a = s.slice(0, i),
        b = s.slice(i);
      // lettere confuse (anche gruppi di 2)
      for (const L of [1, 2]) {
        const seg = b.slice(0, L);
        if (seg.length < L) continue;
        const alts = CONFMAP.get(seg);
        if (alts) for (const r of alts) put(a + r + b.slice(L), 1.0);
      }
      if (b) {
        const ch = b[0];
        if (ACC[ch]) for (const r of ACC[ch]) put(a + r + b.slice(1), 0.6);
        if (SPURIOUS.includes(ch)) put(a + b.slice(1), 0.6);
        if (!cheapOnly) {
          put(a + b.slice(1), 1.8); // carattere in più
          for (const r of ALPH) if (r !== ch) put(a + r + b.slice(1), 2.4); // sostituzione qualsiasi
          if (b.length > 1) put(a + b[1] + b[0] + b.slice(2), 2.0); // scambio
        }
      }
      if (!cheapOnly) for (const r of ALPH) put(a + r + b, 1.8); // lettera mancante
    }
    out.delete(s);
    return out;
  }
  function candidates(s, conf) {
    const best = new Map();
    const e1 = edits(s, false);
    for (const [w, c] of e1) if (isWord(w)) best.set(w, c);
    // seconde modifiche: solo errori tipici (confusioni, accenti), oppure tutte se la lettura è molto incerta
    const deep = conf < 60 && s.length >= 5;
    for (const [w1, c1] of e1) {
      if (c1 > 1.8) continue;
      for (const [w2, c2] of edits(w1, !deep || c1 > 1.0)) {
        const c = c1 + c2;
        if (c > 3.6) continue;
        if (best.has(w2) && best.get(w2) <= c) continue;
        if (deep ? LX.freq.has(w2) : isWord(w2)) best.set(w2, c);
      }
    }
    best.delete(s);
    return best;
  }
  const caseLike = (orig, w) => {
    if (orig.length > 1 && orig === orig.toUpperCase() && /\p{L}/u.test(orig)) return w.toUpperCase();
    if (/^\p{Lu}/u.test(orig)) return w[0].toUpperCase() + w.slice(1);
    return w;
  };

  /* corregge una parola isolata. Restituisce la nuova forma (stesso «involucro» di punteggiatura) o null */
  function fixWord(tok, conf, ctx) {
    const m = /^([^\p{L}\p{N}]*)([\p{L}\p{N}’'´`.\-]*?[\p{L}\p{N}](?:[’'´`])?)([^\p{L}\p{N}]*)$/u.exec(tok);
    if (!m) return null;
    let [, pre, core, post] = m;
    // «1'» / «|'» / «I'» al posto dell'articolo «l'»
    const el1 = /^[1|I](['’])(\p{L}*)$/u.exec(core);
    if (el1 && (!el1[2] || /^[aeiouhàèéìòùAEIOUH]/u.test(el1[2]))) return pre + (ctx.start ? 'L' : 'l') + el1[1] + el1[2] + post;
    if (/\d/.test(core)) {
      const letters = (core.match(/\p{L}/gu) || []).length,
        digits = (core.match(/\d/g) || []).length;
      if (!(letters >= 3 && digits <= 2 && /^[\p{L}015]+$/u.test(core))) return null; // codici, numeri, date
    }
    if (/[@/\\]|www\.|\.it$|\.com$/i.test(tok)) return null; // email, siti, percorsi
    if (core.length > 1 && ROMAN.test(core)) return null; // numeri romani
    if (/\p{L}\.\p{L}/u.test(core) || /\p{L}-\p{L}/u.test(core)) return null; // sigle puntate (C.F.), parole composte (e-mail)
    // elisione: dell'Ufficio → controlla solo la seconda parte
    const el = /^([\p{L}]+)(['’])(\p{L}.*)$/u.exec(core);
    if (el && ELISION.has(el[1].toLowerCase())) {
      const r = fixWord(el[3], conf, { ...ctx, start: false, elided: true });
      return r == null ? null : pre + el[1] + el[2] + r + post;
    }
    const low = core.toLowerCase();
    const upper = core.length > 1 && core === core.toUpperCase();
    // accento scritto con l'apostrofo: perche' → perché, citta' → città, E' → È
    const ap = /^(.+?)(['’´`])$/u.exec(low);
    if (ap) {
      const base = ap[1];
      if (/[àèéìòù]$/.test(base)) return pre + caseLike(core, base) + post; // ANNUALITÀ’ → ANNUALITÀ
      if (APOS_OK.has(base) || ELISION.has(base)) return null;
      const last = base.slice(-1);
      if (ACC[last]) {
        const opts = [...ACC[last]]
          .map(a => base.slice(0, -1) + a)
          .filter(isWord)
          .sort((x, y) => cb(x) - cb(y));
        if (base === 'e') opts.unshift('è');
        if (base === 'perche' || base === 'poiche' || base === 'affinche' || base === 'benche' || base === 'giacche') opts.unshift(base.slice(0, -1) + 'é');
        if (opts.length) return pre + caseLike(core, opts[0]) + post;
      }
      if (isWord(base)) return pre + caseLike(core, base) + post; // apostrofo spurio
    }
    if (low === 'é') return pre + caseLike(core, 'è') + post;
    // «Immediata» in mezzo alla frase: la I maiuscola è una i (o una l) letta male
    if (!ctx.start && !ctx.elided && conf < 80 && /^I\p{Ll}{3,}$/u.test(core) && isWord(low) && cb(low) <= 520 && !LX.dic.has(core)) return pre + low + post;
    if (isWord(low)) {
      // parola valida ma quasi certamente un errore OCR di una molto più comune (ll → il, dej → dei)
      if (upper || KEEP_ACCENTED.has(low) || low.length > 5) return null;
      const f0 = cb(low);
      let best = null,
        bs = Infinity;
      for (const [w, c] of edits(low, true)) {
        if (c > 1.0) continue;
        const f = cb(w);
        if (f == null) continue;
        if (f0 - f >= 300 && f + c * 100 < bs) {
          bs = f + c * 100;
          best = w;
        }
      }
      if (!best) return null;
      let out = caseLike(core, best);
      if (ctx.start && /^[l1|]/.test(core) && /^i/.test(best)) out = best[0].toUpperCase() + best.slice(1);
      return pre + out + post;
    }
    // non è una parola: cerca la correzione più probabile
    if (upper && core.replace(/[^\p{L}]/gu, '').length <= 6) return null; // sigle (CUP, QSFP, PNRR…)
    const capital = /^\p{Lu}/u.test(core) && !upper && !ctx.start; // probabile nome proprio o sigla
    const allowed = conf >= 92 ? 1.0 : conf >= 80 ? 1.8 : conf >= 60 ? 2.6 : 3.6;
    const cands = candidates(low, conf);
    let best = null,
      bs = -Infinity;
    for (const [w, c] of cands) {
      if (c > (capital && conf >= 50 ? Math.min(allowed, 1.0) : allowed)) continue;
      const f = cb(w);
      if (capital && f > (conf < 50 ? 540 : 450)) continue;
      const sc = -c - f / 100;
      if (sc > bs) {
        bs = sc;
        best = w;
      }
    }
    if (!best || bs < -9.5) return null;
    let out = caseLike(core, best);
    if (ctx.start && /^[l1|]/.test(core) && /^i/.test(best)) out = best[0].toUpperCase() + best.slice(1);
    return pre + out + post;
  }

  /* corregge le righe di una pagina (oggetti di Tesseract: parole con text, confidence, bbox) */
  function correctLines(lines, { log = [], page = 0 } = {}) {
    init();
    let prevEnd = true; // inizio frase
    for (const line of lines) {
      let ws = (line.words || []).filter(w => (w.text || '').trim());
      const gaps = [];
      for (let i = 1; i < ws.length; i++) gaps.push(ws[i].bbox.x0 - ws[i - 1].bbox.x1);
      const mg = gaps.length ? [...gaps].sort((a, b) => a - b)[gaps.length >> 1] : 0;
      const h = line.bbox ? line.bbox.y1 - line.bbox.y0 : 30;
      const typGap = Math.max(mg, h * 0.25);
      const out = [];
      for (let i = 0; i < ws.length; i++) {
        let w = ws[i],
          t = w.text.trim();
        const next = ws[i + 1];
        // 1. parola spezzata: «Delib era» → «Delibera»
        if (next) {
          const a = t.replace(/[^\p{L}]+$/u, ''),
            b = next.text.trim();
          const bm = /^(\p{L}+)([^\p{L}]*)$/u.exec(b);
          if (a && bm && /^[\p{L}]+$/u.test(a) && !/[.,;:]$/.test(t)) {
            const merged = (a + bm[1]).toLowerCase();
            const gap = next.bbox.x0 - w.bbox.x1;
            if (isWord(merged) && !ROMAN.test(a)) {
              const al = a.toLowerCase(),
                bl = bm[1].toLowerCase();
              const fa = cb(al),
                fb = cb(bl),
                fm = cb(merged);
              const weak = fa == null || fb == null || fa >= 600 || fb >= 600;
              const close = gap < typGap * 0.55;
              const plausible = fa != null && fb != null && fm != null && fm / 100 + 1.5 < (fa + fb) / 100; // l'unione è molto più probabile delle due parole
              if ((weak && gap < typGap * 0.9) || (close && plausible)) {
                const txt = caseLike(a, merged.slice(0, a.length)) + merged.slice(a.length) + bm[2];
                log.push({ page, from: `${t} ${b}`, to: txt });
                w = {
                  ...w,
                  text: txt,
                  confidence: Math.min(w.confidence, next.confidence),
                  bbox: { x0: w.bbox.x0, y0: Math.min(w.bbox.y0, next.bbox.y0), x1: next.bbox.x1, y1: Math.max(w.bbox.y1, next.bbox.y1) },
                };
                t = txt;
                i++;
              }
            }
          }
        }
        // 2. elisione staccata: «l’ Amministrazione» → niente spazio dopo l’apostrofo (anche «1’» letto male)
        if (/^[1|I]['’]$/.test(t) && ws[i + 1] && /^[aeiouhàèéìòù]/i.test(ws[i + 1].text)) {
          const to = (prevEnd ? 'L' : 'l') + t.slice(-1);
          log.push({ page, from: t, to });
          w = { ...w, text: to };
          t = to;
        }
        if (/^\p{L}{1,7}['’]$/u.test(t) && ELISION.has(t.slice(0, -1).toLowerCase()) && ws[i + 1]) w = { ...w, glue: true };
        // 3. punteggiatura staccata: niente spazio prima di , . ; : ) e dopo (
        if (/^[,.;:!?)\]»”]+$/.test(t) && out.length) out[out.length - 1] = { ...out[out.length - 1], glue: true };
        if (/^[(\[«“]+$/.test(t)) w = { ...w, glue: true };
        // 4. la parola
        const fixed = fixWord(t, w.confidence ?? 90, { start: prevEnd });
        if (fixed != null && fixed !== t) {
          log.push({ page, from: t, to: fixed });
          w = { ...w, text: fixed };
          t = fixed;
        }
        // 5. sì/si: «Sì evidenzia» → «Si evidenzia» (sì avverbio non regge un verbo)
        const nx = ws[i + 1]?.text?.trim() || '';
        if (/^(s)ì$/i.test(t) && /^\p{Ll}/u.test(nx) && !/^(che|da|come|e|o|ma)$/.test(nx)) {
          const to = t[0] + 'i';
          log.push({ page, from: t, to });
          w = { ...w, text: to };
          t = to;
        }
        out.push(w);
        prevEnd = /[.!?:]["»”)]*$/.test(t);
      }
      line.words = out;
      line.text = out.map((w, k) => w.text + (k < out.length - 1 && !w.glue ? ' ' : '')).join('');
    }
    return log;
  }
  /* testo della pagina dalle righe (con le unioni senza spazio) */
  function pageText(lines) {
    const hs = lines
      .map(l => (l.bbox ? l.bbox.y1 - l.bbox.y0 : 0))
      .filter(Boolean)
      .sort((a, b) => a - b);
    const mh = hs[hs.length >> 1] || 30;
    let out = '',
      prev = null;
    for (const l of lines) {
      const t = (l.words || []).map((w, k, a) => w.text + (k < a.length - 1 && !w.glue ? ' ' : '')).join('');
      if (!t.trim()) continue;
      // un altro pezzo della stessa riga stampata (le celle di una tabella)
      if (prev && l.accanto && Math.min(l.bbox.y1, prev.bbox.y1) > Math.max(l.bbox.y0, prev.bbox.y0)) {
        out = out.slice(0, -1) + ' ' + t + '\n';
        continue;
      }
      if (prev && l.bbox && prev.bbox && l.bbox.y0 - prev.bbox.y1 > mh * 0.9) out += '\n';
      out += t + '\n';
      prev = l;
    }
    return out;
  }
  return {
    init,
    correctLines,
    pageText,
    isWord: w => (init(), isWord(w.toLowerCase())),
    costo: w => (init(), cb(String(w).toLowerCase())),
    fixWord: (t, c = 80, start = false) => (init(), fixWord(t, c, { start })),
  };
})();
