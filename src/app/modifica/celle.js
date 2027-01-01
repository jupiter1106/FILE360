import { hexToRgb, pageTransform } from '../attrezzi-pdf.js';
import { toast } from '../avvio.js';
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

  /* il testo delle celle segue la sua tabella quando lei si sposta (scorre con il testo della pagina o la trascini):
     g.xc, g.yc = dove stava la tabella l'ultima volta che le celle erano al loro posto */
  function seguiGriglie() {
    for (const L of md.items) {
      for (const g of L) {
        if (g.type !== 'grid') continue;
        if (g.xc == null || g.yc == null) {
          g.xc = g.x;
          g.yc = g.y;
          continue;
        }
        const dx = g.x - g.xc,
          dy = g.y - g.yc;
        if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) continue;
        for (const t of L)
          if (t.type === 'text' && t.inGrid === g.id) {
            t.x += dx;
            t.y += dy;
          }
        g.xc = g.x;
        g.yc = g.y;
      }
    }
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
    if (fondo > Math.min(limite, (md.viewer.vh || Infinity) - 4) + 0.5 && fondo > fondoPrima) {
      if (!vivo) toast('La tabella non sta più nella pagina: accorcia il testo della cella o spostane una parte.', 'warn');
      return false;
    }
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

  Object.assign(md, { adattaRighe, spingiSotto, cellaCresce, seguiGriglie, fondiTabella, fondiDi, fondiSotto, spostaFondi });
}
