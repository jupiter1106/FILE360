import { hexToRgb, pageTransform } from '../attrezzi-pdf.js';
import { degrees } from '../librerie.js';
/* ---------- Modifica PDF: le righe delle tabelle crescono con il testo (come in Word) ----------
   Scrivendo in una cella di una tabella, quando il testo non ci sta più la sua riga si allunga (mentre scrivi), le righe
   sotto scendono e il testo della pagina sotto la tabella scende con lei; cancellando, la riga torna alta com'era (mai
   meno) e il testo sotto risale. Una tabella del PDF diventa per questo una tabella di file360 (disegno.js tabellaDaPdf:
   le sue linee si ridisegnano), anche se era già stata spostata nel testo (oggetti.js). Se sotto la tabella non c'è più
   posto, quando hai finito di scrivere le ultime righe passano alla pagina dopo, come per i paragrafi (flusso.js). */

export function modificaCelle(md) {
  const altezze = g => {
    const ys = md.gridYs(g);
    return ys.slice(1).map((y, k) => y - ys[k]);
  };
  const setRows = (g, A) => {
    g.rows = A.length;
    g.h = A.reduce((a, b) => a + b, 0);
    g.rh = A.map(v => v / g.h);
  };
  const rc = t => t.cell.split(':').map(Number);

  /* il testo delle celle segue la sua tabella quando lei si sposta (scorre con il testo della pagina o la trascini), anche
     in un'altra pagina: g.xc, g.yc = dove stava la tabella l'ultima volta che le celle erano al loro posto. Una cella del PDF
     che cambia pagina lascia al suo posto il suo vuoto (toglie il testo originale) e ne passa una copia (come oggetti.js) */
  function seguiGriglie() {
    const G = new Map();
    md.items.forEach((L, pi) => L.forEach(g => g.type === 'grid' && G.set(g.id, { g, pi })));
    if (!G.size) return;
    for (const { g } of G.values()) if (g.xc == null || g.yc == null) [g.xc, g.yc] = [g.x, g.y];
    const sposta = [];
    md.items.forEach((L, pi) => {
      for (const t of L) {
        const Q = t.type === 'text' && t.inGrid && G.get(t.inGrid);
        if (!Q) continue;
        const dx = Q.g.x - Q.g.xc,
          dy = Q.g.y - Q.g.yc;
        if (Q.pi !== pi || Math.abs(dx) >= 0.001 || Math.abs(dy) >= 0.001) sposta.push([t, pi, Q.pi, dx, dy]);
      }
    });
    for (const [t, pi, gp, dx, dy] of sposta) {
      if (gp === pi) {
        t.x += dx;
        t.y += dy;
        continue;
      }
      const L = md.items[pi];
      let d = t;
      if (t.srcs?.length) {
        d = { ...JSON.parse(JSON.stringify(t)), id: md.nid(), copiaDi: t.id };
        for (const k of ['srcs', 'blockKey', 'orig', 'o', 'layout', 'scan']) delete d[k];
        t.runs = [];
        t.vuotaDi = t.inGrid;
        delete t.inGrid;
        md.relayout(t);
      } else L.splice(L.indexOf(t), 1);
      d.x += dx;
      d.y += dy;
      // (una copia che torna nella pagina della cella da cui è nata: torna a essere lei)
      const casa = d.copiaDi && md.items[gp].find(q => q.id === d.copiaDi);
      if (casa) {
        Object.assign(casa, { runs: d.runs, inGrid: d.inGrid, cell: d.cell, x: d.x, y: d.y });
        delete casa.vuotaDi;
        md.items[gp].splice(md.items[gp].indexOf(casa), 1);
        d = casa;
      }
      md.items[gp].push(d);
      md.relayout(d);
    }
    for (const { g } of G.values()) [g.xc, g.yc] = [g.x, g.y];
  }

  /* ---------- una tabella che non sta più nella pagina continua nella pagina dopo (come in Word) ----------
     Le righe che non ci stanno passano in una tabella che la continua (segue: la tabella di prima), con in cima la riga dei
     titoli ripetuta se la prima riga lo sembra (colorata o in grassetto). Quando nella pagina di prima si fa posto, le righe
     tornano su (riunisciGriglia, da flusso-indietro.js). */
  const grassetto = t => {
    const rs = t.runs.filter(r => r.t.trim());
    return rs.length && rs.every(r => r.b || md.FONTS.get(r.f)?.bold);
  };
  function eTesta(g) {
    if (g.testa) return g.rows > 2;
    if (g.rows < 3) return false;
    if (Object.keys(g.fondi || {}).some(k => k.startsWith('0:'))) return true;
    const loc = md.find(g.id),
      prima = loc ? md.items[loc.pi].filter(t => t.type === 'text' && t.inGrid === g.id && rc(t)[0] === 0 && md.textOf(t.runs).trim()) : [];
    return prima.length > 0 && prima.every(grassetto);
  }
  // quante righe di g restano nella pagina se la tabella comincia a `top` e non può andare oltre `limite` (0 = passa tutta)
  function righeCheStanno(g, top, limite) {
    const ys = md.gridYs(g);
    let n = 0;
    for (let r = 1; r <= g.rows; r++) if (top + ys[r] - g.y <= limite + 0.5) n = r;
    // (mai a metà di una cella unita su più righe)
    while (n > 0 && (g.merge || []).some(m => m.r0 < n && m.r1 > n)) n--;
    return n < g.rows && n >= (eTesta(g) ? 2 : 1) ? n : 0;
  }
  const copiaCella = t => {
    const d = { ...JSON.parse(JSON.stringify(t)), id: md.nid() };
    for (const k of ['srcs', 'blockKey', 'orig', 'o', 'layout', 'scan', 'copiaDi']) delete d[k];
    return d;
  };
  // le righe da n in giù di g passano in una tabella nuova (che travasa mette nella pagina dopo)
  function dividiGriglia(g, n) {
    seguiGriglie();
    const loc = md.find(g.id);
    if (!loc || !(n > 0 && n < g.rows)) return null;
    const pi = loc.pi,
      A = altezze(g),
      ys = md.gridYs(g),
      testa = eTesta(g),
      off = testa ? 1 : 0,
      su = r => r - n + off;
    const g2 = {
      id: md.nid(),
      type: 'grid',
      x: g.x,
      y: ys[n] - (testa ? A[0] : 0),
      w: g.w,
      cols: g.cols,
      cw: [...g.cw],
      color: g.color,
      stroke: g.stroke,
      daPdf: true,
      flusso: true,
      nato: g.nato ?? pi,
      segue: g.id,
      ...(testa ? { testa: true } : {}),
    };
    setRows(g2, [...(testa ? [A[0]] : []), ...A.slice(n)]);
    const M = g.merge || [];
    g2.merge = [...(testa ? M.filter(m => m.r1 <= 1).map(m => ({ ...m })) : []), ...M.filter(m => m.r0 >= n).map(m => ({ ...m, r0: su(m.r0), r1: su(m.r1) }))];
    g.merge = M.filter(m => m.r1 <= n);
    if (g.fondi) {
      const f2 = {};
      for (const [k, v] of Object.entries(g.fondi)) {
        const [r, c] = k.split(':').map(Number);
        if (r >= n) {
          f2[`${su(r)}:${c}`] = v;
          delete g.fondi[k];
        } else if (testa && r === 0) f2[k] = v;
      }
      if (Object.keys(f2).length) g2.fondi = f2;
    }
    if (g.rmin?.length === g.rows) {
      g2.rmin = [...(testa ? [g.rmin[0]] : []), ...g.rmin.slice(n)];
      g.rmin = g.rmin.slice(0, n);
    }
    for (const t of md.items[pi].filter(t => t.type === 'text' && t.inGrid === g.id)) {
      const [r, c] = rc(t);
      if (r >= n) Object.assign(t, { inGrid: g2.id, cell: `${su(r)}:${c}` });
      else if (testa && r === 0) {
        // (la riga dei titoli, ripetuta in cima alla pagina dopo)
        const d = copiaCella(t);
        Object.assign(d, { inGrid: g2.id, y: t.y - ys[0] + g2.y });
        md.items[pi].push(d);
        md.relayout(d);
      }
    }
    setRows(g, A.slice(0, n));
    g.rfit = altezze(g);
    g2.rfit = altezze(g2);
    [g2.xc, g2.yc] = [g2.x, g2.y];
    return g2;
  }
  /* le righe di f (il seguito di g nella pagina dopo) tornano in fondo a g finché sotto c'è posto (fino a `limite`):
     'tutto', 'parte' o null */
  function riunisciGriglia(g, f, limite) {
    seguiGriglie();
    const lf = md.find(f.id);
    if (!lf) return null;
    const off = f.testa ? 1 : 0,
      A = altezze(f),
      fy = md.gridYs(f);
    let m = 0,
      fondo = g.y + g.h;
    for (let r = off; r < f.rows && fondo + A[r] <= limite + 0.5; r++) ((fondo += A[r]), m++);
    while (m > 0 && (f.merge || []).some(q => q.r0 < off + m && q.r1 > off + m)) m--;
    if (!m) return null;
    const tutte = off + m === f.rows,
      n0 = g.rows,
      giu = r => n0 + r - off,
      alto = A.slice(off, off + m).reduce((a, b) => a + b, 0),
      M = f.merge || [];
    g.merge = [...(g.merge || []), ...M.filter(q => q.r0 >= off && q.r1 <= off + m).map(q => ({ ...q, r0: giu(q.r0), r1: giu(q.r1) }))];
    f.merge = M.filter(q => q.r1 <= off || q.r0 >= off + m).map(q => (q.r0 >= off + m ? { ...q, r0: q.r0 - m, r1: q.r1 - m } : q));
    if (f.fondi) {
      const resta = {};
      for (const [k, v] of Object.entries(f.fondi)) {
        const [r, c] = k.split(':').map(Number);
        if (r >= off && r < off + m) (g.fondi ??= {})[`${giu(r)}:${c}`] = v;
        else resta[r >= off + m ? `${r - m}:${c}` : k] = v;
      }
      f.fondi = resta;
    }
    if (g.rmin?.length === n0 && f.rmin?.length === f.rows) {
      g.rmin = [...g.rmin, ...f.rmin.slice(off, off + m)];
      f.rmin = [...f.rmin.slice(0, off), ...f.rmin.slice(off + m)];
    }
    const fondoG = g.y + g.h;
    for (const t of md.items[lf.pi].filter(t => t.type === 'text' && t.inGrid === f.id)) {
      const [r, c] = rc(t);
      if (r < off) {
        if (tutte) md.items[lf.pi].splice(md.items[lf.pi].indexOf(t), 1);
      } else if (r < off + m) {
        // (in fondo a g: seguiGriglie le porta nella sua pagina)
        Object.assign(t, { inGrid: g.id, cell: `${giu(r)}:${c}`, x: t.x - f.x + g.x, y: t.y - fy[off] + fondoG });
      } else Object.assign(t, { cell: `${r - m}:${c}`, y: t.y - alto });
    }
    setRows(g, [...altezze(g), ...A.slice(off, off + m)]);
    g.rfit = altezze(g);
    if (tutte) md.items.forEach((L, i) => (md.items[i] = L.filter(j => j !== f)));
    else {
      setRows(f, [...A.slice(0, off), ...A.slice(off + m)]);
      f.rfit = altezze(f);
    }
    seguiGriglie();
    return tutte ? 'tutto' : 'parte';
  }

  /* ogni riga alta quanto il testo più alto delle sue celle, e mai meno di com'era (g.rmin; se qualcuno l'ha cambiata da
     fuori, ad esempio ingrandendo la tabella, conta l'altezza di adesso). true se qualcosa è cambiato */
  function adattaRighe(pi, g) {
    seguiGriglie();
    const celle = (md.items[pi] || []).filter(t => t.type === 'text' && t.inGrid === g.id);
    let hA = altezze(g);
    if (!g.rmin || g.rmin.length !== g.rows || !g.rfit || g.rfit.length !== g.rows || g.rfit.some((v, k) => Math.abs(v - hA[k]) > 0.5)) g.rmin = hA.slice();
    let cambiata = false;
    for (let r = 0; r < g.rows; r++) {
      const ys = md.gridYs(g);
      hA = altezze(g);
      // (il testo di una cella unita su più righe non allunga la prima)
      const serve = Math.max(
        g.rmin[r],
        ...celle
          .filter(t => rc(t)[0] === r && !((md.mergeAt(g, r, rc(t)[1])?.r1 ?? r + 1) - r > 1))
          .map(t => {
            if (!t.layout) md.relayout(t);
            return t.y + (t.h || 0) + (t.padCella ?? 2) - ys[r];
          }),
      );
      const d = serve - hA[r];
      if (Math.abs(d) <= 0.5) continue;
      hA[r] = serve;
      setRows(g, hA);
      for (const t of celle) if (rc(t)[0] > r) t.y += d;
      cambiata = true;
    }
    g.rfit = altezze(g);
    return cambiata;
  }

  /* la tabella `g` (del PDF) finiva a `fondoPrima`: il testo della pagina sotto di lei scende o sale quanto lei.
     `vivo`: mentre scrivi (niente passaggio alla pagina dopo: se non c'è posto, false e la pagina resta com'era) */
  function spingiSotto(g, fondoPrima, vivo = false) {
    const loc = md.find(g.id);
    if (!loc || !g.daPdf) return true;
    const F = md.flusso,
      fondo = g.y + g.h;
    if (Math.abs(fondo - fondoPrima) <= 0.5) return true;
    // (la tabella stessa non sta più nella pagina: non si può portare il testo sotto di lei nella pagina dopo)
    const { limite } = F.colonnaSotto(loc.pi, [g], fondoPrima, false);
    // (mentre scrivi resta com'è; quando hai finito le righe che non ci stanno passano alla pagina dopo: flusso.js travasa)
    if (vivo && fondo > Math.min(limite, (md.viewer.vh || Infinity) - 4) + 0.5 && fondo > fondoPrima) return false;
    let pieno = null;
    const prima = new Map(md.items[loc.pi].map(i => [i.id, i.y]));
    if (vivo) {
      F.vivo = true;
      try {
        md.faiScendere(g, fondoPrima, [], false, c => (pieno = c));
      } finally {
        F.vivo = false;
      }
    } else md.faiScendere(g, fondoPrima);
    // (i paragrafi spostati si disegnano sopra le coperture del testo di prima, come dopo una modifica)
    const L = md.items[loc.pi],
      mossi = new Set(L.filter(i => i.type === 'text' && !i.inGrid && prima.has(i.id) && prima.get(i.id) !== i.y).map(i => i.id));
    if (mossi.size) md.items[loc.pi] = [...L.filter(i => !mossi.has(i.id)), ...L.filter(i => mossi.has(i.id))];
    return !pieno;
  }

  /* il testo della cella che scrivi (E: md.editing) è cambiato: se non ci sta più, la riga si allunga. `vivo`: mentre scrivi
     (il testo si legge dalla pagina), altrimenti quando hai finito (it.runs già letto) */
  function cellaCresce(E, vivo) {
    const it = E?.it,
      loc = it && md.find(it.id);
    if (!loc || it.type !== 'text' || it.scan) return;
    const pi = loc.pi,
      runs = vivo ? md.readRuns(E.el, it.def) : it.runs;
    let g = it.inGrid ? md.find(it.inGrid)?.it : null;
    if (!g) {
      const P = md.cellaPdf(pi, it);
      if (!P) return;
      if (it.y + md.computeLayout({ ...it, runs }).h <= P.fondo + 1) return;
      // non ci sta più: la tabella diventa di file360. Sotto ogni testo resta lo spazio che aveva nella sua cella
      // (quello che scrivi, finché ci stava: la sua altezza di prima)
      g = md.tabellaDaPdf(pi, P.T, P.o);
      if (!g || it.inGrid !== g.id) return;
      const ys = md.gridYs(g);
      for (const t of md.items[pi].filter(t => t.type === 'text' && t.inGrid === g.id)) {
        if (!t.layout) md.relayout(t);
        const r = rc(t)[0],
          e = md.mergeAt(g, r, rc(t)[1])?.r1 ?? r + 1,
          spazio = ys[e] - (t.y + (t.h || 0));
        t.padCella = spazio < 0 ? 3 : Math.min(spazio, 6);
      }
    }
    if (g?.type !== 'grid') return;
    E.tab0 ??= g.y + g.h;
    if (vivo) {
      it.runs = runs;
      md.relayout(it);
    }
    adattaRighe(pi, g);
    const fondo = g.y + g.h;
    if (Math.abs(fondo - E.tab0) > 0.5 && spingiSotto(g, E.tab0, vivo)) E.tab0 = fondo;
    if (vivo) md.renderVivo();
  }

  /* ---------- gli sfondi colorati delle celle ----------
     Una tabella del PDF diventata di file360 prende con sé gli sfondi delle sue celle (g.fondi: «riga:colonna» → colore):
     si disegnano nella cella dove è adesso, così scendono con la loro riga quando una riga sopra cresce o si aggiunge.
     Al loro posto di prima si tolgono dal PDF (PT.removeLines con orig.fondi). */
  // il riquadro della cella r:c (una cella unita: tutta)
  function riquadroCella(g, r, c) {
    const xs = md.gridXs(g),
      ys = md.gridYs(g),
      m = md.mergeAt(g, r, c),
      r0 = m ? m.r0 : r,
      c0 = m ? m.c0 : c,
      r1 = m ? m.r1 : r + 1,
      c1 = m ? m.c1 : c + 1;
    return { x0: xs[c0], y0: ys[r0], x1: xs[c1], y1: ys[r1] };
  }
  /* gli sfondi della griglia g appena nata da una tabella del PDF, letti dai disegni della pagina pi (spostati di dx, dy se
     la tabella era già stata spostata). I riquadri presi, com'erano nella pagina */
  function fondiTabella(pi, g, dx = 0, dy = 0) {
    const D = md.disegniPronti?.(pi);
    if (!D) return [];
    const bianco = c => /^#(f[a-f0-9]){3}$/i.test(c),
      piene = D.out.filter(a => a.piena && !bianco(a.piena)).map(a => ({ a, x0: a.x0 + dx, y0: a.y0 + dy, x1: a.x1 + dx, y1: a.y1 + dy })),
      fondi = {},
      presi = new Set();
    for (let r = 0; r < g.rows; r++)
      for (let c = 0; c < g.cols; c++) {
        const m = md.mergeAt(g, r, c);
        if (m && (m.r0 !== r || m.c0 !== c)) continue;
        const q = riquadroCella(g, r, c),
          cx = (q.x0 + q.x1) / 2,
          cy = (q.y0 + q.y1) / 2,
          A = (q.x1 - q.x0) * (q.y1 - q.y0);
        // il riempimento più piccolo che contiene il centro della cella e la copre quasi tutta (e non esce dalla tabella)
        const f = piene
          .filter(
            b => cx >= b.x0 && cx <= b.x1 && cy >= b.y0 && cy <= b.y1 && b.x0 >= g.x - 2 && b.x1 <= g.x + g.w + 2 && b.y0 >= g.y - 2 && b.y1 <= g.y + g.h + 2,
          )
          .map(b => ({ b, ok: (Math.min(b.x1, q.x1) - Math.max(b.x0, q.x0)) * (Math.min(b.y1, q.y1) - Math.max(b.y0, q.y0)) }))
          .filter(v => v.ok >= A * 0.8)
          .sort((u, v) => (u.b.x1 - u.b.x0) * (u.b.y1 - u.b.y0) - (v.b.x1 - v.b.x0) * (v.b.y1 - v.b.y0))[0];
        if (!f) continue;
        fondi[`${r}:${c}`] = f.b.a.piena;
        presi.add(f.b.a);
      }
    if (Object.keys(fondi).length) g.fondi = fondi;
    return [...presi].map(a => ({ x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 }));
  }
  // i riquadri colorati delle celle di g: [{ x0, y0, x1, y1, color }]
  const fondiDi = g =>
    Object.entries(g.fondi || {}).flatMap(([k, color]) => {
      const [r, c] = k.split(':').map(Number);
      return r < g.rows && c < g.cols ? [{ ...riquadroCella(g, r, c), color }] : [];
    });
  // gli sfondi delle celle nella pagina ti di doc (anteprima e salvataggio), PRIMA del testo
  function fondiSotto(doc, ti, pi) {
    const G = (md.items[pi] || []).filter(g => g.type === 'grid' && g.fondi);
    if (!G.length) return;
    const page = doc.getPage(ti),
      T = pageTransform(page),
      rot = degrees(T.rot);
    for (const g of G)
      for (const f of fondiDi(g)) {
        const p = T(f.x0, f.y1);
        page.drawRectangle({ x: p.x, y: p.y, width: f.x1 - f.x0, height: f.y1 - f.y0, color: hexToRgb(f.color), rotate: rot });
      }
  }
  /* i colori seguono le loro celle quando righe o colonne si aggiungono o si tolgono: sposta(r, c) → [r, c] nuovi, o null
     (la cella è tolta); copia: [da, a] righe il cui colore va anche alla riga nuova (come in Word) */
  function spostaFondi(g, sposta, copia = null) {
    if (!g.fondi) return;
    const nuovi = {};
    for (const [k, v] of Object.entries(g.fondi)) {
      const [r, c] = k.split(':').map(Number),
        q = sposta(r, c);
      if (q) nuovi[`${q[0]}:${q[1]}`] = v;
    }
    if (copia)
      for (const [k, v] of Object.entries(nuovi)) {
        const [r, c] = k.split(':').map(Number);
        if (r === copia[0]) nuovi[`${copia[1]}:${c}`] ??= v;
      }
    g.fondi = nuovi;
  }

  Object.assign(md, {
    adattaRighe,
    spingiSotto,
    cellaCresce,
    seguiGriglie,
    righeCheStanno,
    dividiGriglia,
    riunisciGriglia,
    fondiTabella,
    fondiDi,
    fondiSotto,
    spostaFondi,
  });
}
