/* ---------- Modifica PDF: i segni disegnati sul testo si spostano con lui (come in Word) ----------
   Un evidenziato, una sottolineatura (linea), un riquadro, un cerchio, una freccia o un tratto di penna disegnato sopra una
   riga di testo resta su quella riga: quando il paragrafo scende, sale (il testo sopra si allunga o si accorcia), viene
   trascinato altrove o passa alla pagina dopo, il segno va con lui. Il legame (it.su) si fa da solo al primo ridisegno dopo
   che il segno è stato disegnato: la riga del testo sotto il suo centro; se lo sposti tu, si rifà dove l'hai lasciato.
   Il bianchetto (white) resta sempre dov'è: copre il PDF, non il testo. */

export function modificaSegni(md) {
  const SEGNI = new Set(['hl', 'rect', 'ellipse', 'pen', 'line', 'arrow']);
  const angolo = m => {
    const b = md.boxOfItem(m);
    return b ? { x: b.x0, y: b.y0, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 } : null;
  };
  // le linee di base (in punti della pagina) e il lato sinistro di un testo: un elemento o un blocco del PDF ancora intatto
  function righeDi(T) {
    if (T.b) {
      const bs = [...new Set(T.b.srcs.map(s => Math.round(s.base * 100) / 100))].sort((a, b) => a - b);
      return { bs, x: T.b.box.x, lh: T.b.lh || 12 };
    }
    const it = T.it;
    if (!it.layout) md.relayout(it);
    const bs = [...new Set((it.layout?.pieces || []).filter(p => p.t?.trim?.() ?? true).map(p => Math.round(p.base * 100) / 100))]
      .sort((a, b) => a - b)
      .map(v => it.y + v);
    return { bs: md.textOf(it.runs).trim() ? bs : [], x: it.x, lh: it.lh || 12 };
  }
  const baseDi = (R, k) => (R.bs.length ? (k < R.bs.length ? R.bs[k] : R.bs.at(-1) + (k - R.bs.length + 1) * R.lh) : null);
  const xOrig = it => {
    try {
      return JSON.parse(it.orig || 'null')?.x ?? null;
    } catch {
      return null;
    }
  };

  // il testo della pagina pi sotto il punto (x, y): il più piccolo che lo contiene
  function testoSotto(pi, x, y) {
    const L = md.items[pi] || [],
      usati = new Set(L.filter(i => i.type === 'text' && i.blockKey).map(i => i.blockKey)),
      dentro = b => b && x >= b.x0 - 3 && x <= b.x1 + 3 && y >= b.y0 - 3 && y <= b.y1 + 3,
      c = [];
    for (const it of L) {
      if (it.type !== 'text' || it.numera || !md.textOf(it.runs).trim()) continue;
      const b = md.boxOfItem(it);
      if (dentro(b)) c.push({ it, a: (b.x1 - b.x0) * (b.y1 - b.y0) });
    }
    for (const b of md.pageData.get(pi)?.blocks || []) {
      if (usati.has(b.key) || !b.srcs?.length) continue;
      const q = { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
      if (dentro(q)) c.push({ b, a: b.w * b.h });
    }
    return c.sort((p, q) => p.a - q.a)[0] || null;
  }

  function lega(pi, m) {
    const A = angolo(m);
    if (!A || !md.pageData.has(pi)) return;
    const T = testoSotto(pi, A.cx, A.cy);
    if (!T) return void (m.su = { mx: A.x, my: A.y });
    const R = righeDi(T);
    // la riga: quella la cui linea di base è la prima sotto il centro del segno (o l'ultima)
    let k = R.bs.findIndex(v => v >= A.cy - 1);
    if (k < 0) k = R.bs.length - 1;
    // (rif: da dove si misura dx, il testo modificabile o il blocco del PDF; xo: dove stava il testo modificabile nel PDF)
    m.su = {
      id: T.it?.id ?? null,
      key: T.it?.blockKey ?? T.b?.key ?? null,
      rif: T.it ? 'it' : 'b',
      xo: T.it ? xOrig(T.it) : null,
      riga: k,
      dx: A.x - R.x,
      dy: A.y - R.bs[k],
      mx: A.x,
      my: A.y,
    };
  }

  // dov'è adesso il testo del segno: { T, pi } (anche passato alla pagina dopo, o tornato indietro)
  function dove(pi, su) {
    let loc = su.id ? md.find(su.id) : null;
    // il seguito è tornato nel paragrafo da cui era partito
    if (!loc && su.da) {
      loc = md.find(su.da);
      if (loc) Object.assign(su, { id: su.da, riga: su.rigaDa, da: null, rigaDa: null });
    }
    if (!loc && su.key != null) {
      // il blocco del PDF è diventato modificabile (o è tornato com'era): il segno resta dov'era rispetto a lui
      const it = (md.items[pi] || []).find(i => i.type === 'text' && i.blockKey === su.key);
      const b = md.pageData.get(pi)?.blocks.find(x => x.key === su.key);
      if (it) {
        const xo = xOrig(it);
        if (su.rif === 'b' && b && xo != null) su.dx += b.box.x - xo;
        Object.assign(su, { id: it.id, rif: 'it', xo });
        loc = { it, pi };
      } else if (b) {
        if (su.rif === 'it' && su.xo != null) su.dx += su.xo - b.box.x;
        Object.assign(su, { id: null, rif: 'b' });
        return { T: { b }, pi };
      }
    }
    if (!loc || loc.it.type !== 'text') return null;
    let T = { it: loc.it },
      p = loc.pi;
    // la riga del segno è passata alla pagina dopo (come in Word le ultime righe del paragrafo): il segno va con lei
    for (let n = 0; n < 20; n++) {
      const R = righeDi(T);
      if (su.riga < R.bs.length) break;
      let q = -1,
        seg = null;
      for (let j = p; j < md.items.length && !seg; j++) {
        seg = md.items[j].find(i => i.type === 'text' && i.segue === T.it.id && md.textOf(i.runs).trim());
        if (seg) q = j;
      }
      if (!seg) break;
      su.da ??= T.it.id;
      su.rigaDa ??= su.riga;
      su.riga -= R.bs.length;
      su.id = seg.id;
      T = { it: seg };
      p = q;
    }
    return { T, pi: p };
  }

  /* un evidenziato disegnato sopra testo modificabile diventa evidenziazione delle sue parole (come in Word): il colore resta
     sulle parole anche quando vanno a capo altrove o passano alla pagina dopo. Sul testo del PDF ancora intatto resta un segno
     che segue la sua riga, finché quel paragrafo non diventa modificabile (un clic, o il testo sopra che lo sposta). */
  const sopra = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  function coloraRuns(runs, tratti, c) {
    const out = [];
    let pos = 0;
    for (const r of runs) {
      const a0 = pos,
        n = r.t.length;
      pos += n;
      const tagli = new Set([0, n]);
      for (const [a, b] of tratti) for (const v of [a, b]) if (v > a0 && v < a0 + n) tagli.add(v - a0);
      const ts = [...tagli].sort((x, y) => x - y);
      for (let k = 0; k < ts.length - 1; k++) {
        const t = r.t.slice(ts[k], ts[k + 1]),
          dentro = tratti.some(([a, b]) => a0 + ts[k] >= a && a0 + ts[k] < b),
          q = dentro ? { ...r, t, hl: c } : { ...r, t },
          u = out.at(-1);
        // (pezzi vicini con lo stesso stile tornano uno solo)
        if (u && md.STYLE_KEYS.every(s => (u[s] ?? null) === (q[s] ?? null))) u.t += t;
        else out.push(q);
      }
    }
    return out;
  }
  function inParole(pi, m) {
    if (m.type !== 'hl' || !(m.w > 0 && m.h > 0)) return false;
    const L = md.items[pi] || [],
      X0 = m.x,
      X1 = m.x + m.w,
      Y0 = m.y,
      Y1 = m.y + m.h;
    // sopra un paragrafo del PDF ancora intatto: resta un segno (per ora)
    const usati = new Set(L.filter(i => i.type === 'text' && i.blockKey).map(i => i.blockKey));
    for (const b of md.pageData.get(pi)?.blocks || [])
      if (!usati.has(b.key) && b.srcs?.length && sopra(X0, X1, b.x, b.x + b.w) > 2 && sopra(Y0, Y1, b.y, b.y + b.h) > 2) return false;
    const presi = [];
    let bx0 = Infinity,
      by0 = Infinity,
      bx1 = -Infinity,
      by1 = -Infinity;
    for (const it of L) {
      if (it.type !== 'text' || it.numera || !md.textOf(it.runs).trim()) continue;
      if (!it.layout) md.relayout(it);
      const pz = it.layout?.pieces || [],
        sel = [];
      pz.forEach((p, k) => {
        if (!p.t?.trim()) return;
        const sz = p.p?.sz || 10,
          top = it.y + p.base - sz * 0.8,
          bot = it.y + p.base + sz * 0.22,
          l = it.x + p.x,
          r = l + p.w;
        if (sopra(Y0, Y1, top, bot) < (bot - top) * 0.5 || sopra(X0, X1, l, r) < p.w * 0.5) return;
        sel.push(k);
        [bx0, by0, bx1, by1] = [Math.min(bx0, l), Math.min(by0, top), Math.max(bx1, r), Math.max(by1, bot)];
      });
      if (!sel.length) continue;
      // (il paragrafo che stai scrivendo si colora quando hai finito)
      if (md.editing?.it === it) return false;
      presi.push({ it, pz, sel });
    }
    // solo se il segno sta davvero sul testo (non un evidenziato su un'immagine con due parole sotto un angolo)
    if (!presi.length || (bx1 - bx0) * (by1 - by0) < m.w * m.h * 0.55) return false;
    for (const { it, pz, sel } of presi) {
      // dove sta ogni parola nel testo (senza i trattini morbidi, che l'impaginazione toglie)
      const full = md.textOf(it.runs),
        idx = [];
      let piano = '';
      for (let k = 0; k < full.length; k++) if (full[k] !== '\u00ad') ((piano += full[k]), idx.push(k));
      let pos = 0,
        prec = null;
      const tratti = [];
      pz.forEach((p, k) => {
        if (!p.t?.trim()) return;
        let t = p.t,
          a = piano.indexOf(t, pos);
        if (a < 0 && /-$/.test(t)) ((t = t.slice(0, -1)), (a = piano.indexOf(t, pos)));
        if (a < 0) return;
        pos = a + t.length;
        if (sel.includes(k)) {
          // due parole prese una dopo l'altra sulla stessa riga: anche lo spazio fra loro
          const unisci = prec && prec.k === k - 1 && Math.abs(pz[prec.k].base - p.base) < 0.6;
          if (unisci) tratti.at(-1)[1] = pos;
          else tratti.push([a, pos]);
          prec = { k };
        } else prec = null;
      });
      if (!tratti.length) continue;
      it.runs = coloraRuns(
        it.runs,
        tratti.map(([a, b]) => [idx[a], idx[b - 1] + 1]),
        m.color,
      );
      md.relayout(it);
    }
    L.splice(L.indexOf(m), 1);
    if (md.selId === m.id) md.selId = null;
    return true;
  }

  function seguiSegni() {
    md.items.forEach((L, pi) => {
      for (const m of [...L]) {
        if (!SEGNI.has(m.type)) continue;
        if (m.type === 'hl' && inParole(pi, m)) continue;
        const A = angolo(m);
        if (!A) continue;
        // (mai legato, o spostato da te: si lega di nuovo dove sta)
        if (!m.su || Math.abs(A.x - m.su.mx) > 0.01 || Math.abs(A.y - m.su.my) > 0.01) {
          lega(pi, m);
          continue;
        }
        if (m.su.riga == null) continue;
        const D = dove(pi, m.su);
        if (!D) continue;
        const R = righeDi(D.T),
          base = baseDi(R, m.su.riga);
        if (base == null) continue;
        const x = R.x + m.su.dx,
          y = base + m.su.dy;
        if (Math.abs(x - A.x) <= 0.01 && Math.abs(y - A.y) <= 0.01 && D.pi === pi) continue;
        md.moveBy(m, x - A.x, y - A.y, JSON.parse(JSON.stringify(m)));
        if (D.pi !== pi) {
          L.splice(L.indexOf(m), 1);
          md.items[D.pi].push(m);
        }
        m.su.mx = x;
        m.su.my = y;
      }
    });
  }

  Object.assign(md, { seguiSegni, inParole });
}
