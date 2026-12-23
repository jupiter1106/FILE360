import { toast, toastActions } from '../avvio.js';
/* ---------- Modifica PDF: il testo sotto scende (come in Word) ----------
   Quando un paragrafo diventa più alto (si scrive, si divide con Invio, si uniscono due paragrafi) i paragrafi della stessa
   colonna sotto di lui scendono quanto serve perché non si sovrappongano, tenendo gli spazi che c'erano tra loro. Ci si
   ferma al primo che ha già posto (gli altri sotto non si toccano). I blocchi del PDF ancora intatti diventano elementi
   modificabili solo se devono muoversi; celle di tabella, testi vuoti e coperture non si spostano mai.
   Quando invece il paragrafo si accorcia, quelli scesi per fargli posto risalgono, mai più in alto di dov'erano nel PDF
   (yDoc). Se sotto non c'è posto, l'avviso offre «Stringi per farlo stare»: interlinea più stretta (al massimo del 15%). */

export function modificaFlusso(md) {
  // tutti i testi della pagina che possono scendere: [{ top, bot, x0, x1, it | key }]
  function testiDellaPagina(pi, escludi) {
    const items = md.items[pi] || [],
      convertiti = new Set(items.filter(i => i.type === 'text' && i.blockKey).map(i => i.blockKey)),
      out = [];
    for (const i of items) {
      if (i.type !== 'text' || escludi.has(i.id) || i.kind === 'cell' || i.inGrid) continue;
      if (!md.textOf(i.runs).trim()) continue;
      if (!i.layout) md.relayout(i);
      out.push({ top: i.y, bot: i.y + i.h, x0: i.x, x1: i.x + i.w, it: i });
    }
    for (const b of md.pageData.get(pi)?.blocks || []) {
      if (convertiti.has(b.key) || b.kind === 'cell' || !b.srcs?.length) continue;
      out.push({ top: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)), x0: b.box.x, x1: b.box.x + b.box.w, key: b.key });
    }
    return out;
  }

  /* l'elemento `it` (con gli eventuali `insieme`, es. il pezzo nuovo dopo Invio) finiva a `fondoPrima`: ora finisce più giù */
  function faiScendere(it, fondoPrima, insieme = []) {
    const loc = md.find(it.id);
    // solo i paragrafi del documento (e i loro pezzi) spingono: una casella aggiunta sta libera sopra la pagina
    if (!loc || it.kind === 'cell' || it.inGrid || !(it.srcs?.length || it.flusso || it.scan)) return 0;
    const pi = loc.pi,
      gruppo = [it, ...insieme],
      x0 = Math.min(...gruppo.map(g => g.x)),
      x1 = Math.max(...gruppo.map(g => g.x + g.w)),
      fondoOra = Math.max(...gruppo.map(g => g.y + g.h)),
      cima = Math.min(...gruppo.map(g => g.y)),
      // il fondo calcolato e quello letto nel PDF differiscono di poco: conta anche chi comincia nell'ultima riga
      riga = (it.lh || 12) * 0.8;
    if (Math.abs(fondoOra - fondoPrima) <= 0.5) return 0;
    const colonna = testiDellaPagina(pi, new Set(gruppo.map(g => g.id)))
      .filter(t => t.x0 < x1 - 1 && t.x1 > x0 + 1 && t.top >= cima + 1 && t.top > fondoPrima - riga)
      .sort((a, b) => a.top - b.top);
    if (fondoOra < fondoPrima) return faiRisalire(colonna, fondoPrima - fondoOra);
    // fin dove si può scendere: il fondo della pagina o la prima tabella sotto, nella stessa colonna
    const tabelle = (md.pageData.get(pi)?.tables || []).filter(g => g.x0 < x1 - 1 && g.x1 > x0 + 1 && g.y0 > fondoPrima - riga),
      limite = Math.min((md.viewer.vh || Infinity) - 4, ...tabelle.map(g => g.y0 - 1));
    // prima si prova a tenere gli spazi fra i paragrafi; se sotto non c'è posto, si stringono fino a un filo
    const filo = (it.lh || 12) * 0.2,
      pianifica = stringi => {
        let primaVecchio = fondoPrima,
          primaNuovo = fondoOra;
        const piano = [];
        for (const t of colonna) {
          if (t.top >= limite) break;
          const spazio = Math.max(0, t.top - primaVecchio),
            serve = primaNuovo + (stringi ? Math.min(spazio, filo) : spazio) - t.top;
          if (serve <= 0.5) break;
          piano.push([t, serve]);
          primaVecchio = t.bot;
          primaNuovo = t.bot + serve;
        }
        return { piano, fondo: primaNuovo };
      };
    let { piano, fondo } = pianifica(false);
    if (fondo > limite) ({ piano, fondo } = pianifica(true));
    if (!piano.length) return 0;
    // o scendono tutti o nessuno: a metà si sovrapporrebbero comunque, e la pagina resta com'era
    if (fondo > limite) {
      nonCiSta(gruppo, fondoPrima, fondo - limite);
      return 0;
    }
    for (const [t, serve] of piano) {
      const x = t.it || md.convertBlock(pi, t.key);
      if (!x) continue;
      x.yDoc ??= x.y;
      x.y += serve;
    }
    return piano.length;
  }

  /* il paragrafo si è accorciato di `d`: chi era sceso risale, in ordine e mai più degli altri sopra (gli spazi restano) */
  function faiRisalire(colonna, d) {
    let su = d,
      n = 0;
    for (const t of colonna) {
      const x = t.it;
      su = Math.min(su, x?.yDoc != null ? x.y - x.yDoc : 0);
      if (su <= 0.5) break;
      x.y -= su;
      if (x.y <= x.yDoc + 0.5) delete x.yDoc;
      n++;
    }
    return n;
  }

  /* sotto manca `troppo`: se basta stringere un poco le righe del paragrafo, l'avviso offre di farlo */
  function nonCiSta(gruppo, fondoPrima, troppo) {
    const msg = 'Sotto non c’è spazio per far scendere il testo (fondo della pagina o una tabella)',
      // il pezzo più in basso è quello che sfora: si stringono le sue righe
      ultimo = gruppo.reduce((a, b) => (b.y + b.h > a.y + a.h ? b : a)),
      righe = Math.max(1, Math.round(ultimo.h / (ultimo.lh || ultimo.h))),
      k = righe > 1 ? troppo / ((righe - 1) * ultimo.lh) : Infinity;
    if (!(k <= 0.15)) return toast(msg + ': accorcia il paragrafo o spostane una parte.', 'warn');
    toastActions(
      msg + '.',
      [
        [
          'Stringi per farlo stare',
          () => {
            if (!md.find(ultimo.id)) return;
            ultimo.lh = Math.floor(ultimo.lh * (1 - k) * 100 - 1) / 100;
            md.relayout(ultimo);
            if (ultimo.scan) ultimo.scan = { ...ultimo.scan, reflow: true };
            faiScendere(gruppo[0], fondoPrima, gruppo.slice(1));
            md.commit();
            md.render();
            md.drawProps?.();
          },
        ],
      ],
      9000,
      'alert',
    );
  }

  Object.assign(md, { faiScendere });
}
