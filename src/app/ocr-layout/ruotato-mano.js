/* Analisi della pagina per l'OCR: riquadri di testo ruotato e scrittura a mano */
export function layoutRot() {
  /* groups: da RegionKit.analyze; rules: maschera dei filetti (Uint8Array W*H) */
  function blocks(groups, W, H, s, rules = null) {
    const vs = groups.filter(g => g.vert && g.f.n >= 4 && g.f.base >= 0.5).map(g => ({ ...g.f.box, th: g.f.box.x1 - g.f.box.x0, n: g.f.n, size: g.f.sizePt }));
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
}

export function layoutHand() {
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
        (!z.strong && (w.conf ?? w.confidence ?? 0) >= 50 && t.length >= 2 && isWord(t.toLowerCase()) && hh <= hPrint * 1.25 && hh >= hPrint * 0.7 && aligned);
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
}
