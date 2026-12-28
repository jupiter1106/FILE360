import { lazyThumb } from '../avvio.js';
import { PDFDocument, pdfDocument } from '../librerie.js';
import { onLeave } from '../navigazione.js';
/* ---------- Modifica PDF: le miniature mostrano le pagine come sono con le modifiche ----------
   Le miniature si disegnano dal PDF di partenza: una pagina cambiata sembrava com'era e una pagina aggiunta per il testo
   che scorre era bianca. Ogni pagina con modifiche si riscrive da sola (come nel salvataggio: copia della pagina, testo,
   forme, immagini, ritaglio) in un PDF di una pagina, e la sua miniatura si disegna da lì. Si rifà a riposo, dopo ogni
   passo (mai mentre scrivi) e solo per le pagine che sono cambiate dall'ultima volta. */

export function modificaMiniature(md) {
  const firme = new Map(), // pagina → com'erano i suoi elementi quando se n'è disegnata la miniatura
    fatti = new Map(); // pagina → il PDF di una pagina da cui viene la miniatura (si chiude quando non serve più)
  let t = 0,
    giro = 0,
    via = false;
  const firmaDi = pi => {
    const L = md.items[pi];
    if (!L?.length) return '';
    try {
      return JSON.stringify(L, (k, v) => (k === 'layout' ? undefined : v));
    } catch {
      return String(++giro);
    }
  };
  const chiudi = pi => {
    const d = fatti.get(pi);
    fatti.delete(pi);
    // (la miniatura può essere ancora in coda per il disegno: si chiude dopo)
    if (d) setTimeout(() => d.destroy?.(), 4000);
  };
  // a riposo, dopo l'ultimo passo
  function aggiorna(attesa = 600) {
    if (via) return;
    if (md.viewer) md.viewer.dopoFascia = ridisegnate;
    clearTimeout(t);
    t = setTimeout(rifai, attesa);
  }
  async function rifai() {
    // mentre scrivi o mentre il testo scorre non si tocca niente: il passo che chiude ci richiama
    if (md.editing || md.flussoInCorso) return aggiorna(800);
    const g = ++giro,
      V = md.viewer;
    for (let pi = 0; pi < md.N; pi++) {
      const f = firmaDi(pi),
        c = V.thumbBtns[pi]?.querySelector('canvas');
      if ((firme.get(pi) ?? '') === f || !c) continue;
      let pd = null;
      if (f)
        try {
          pd = await pagina(pi);
        } catch (e) {
          console.warn('miniatura con le modifiche', e);
        }
      // superato da un altro giro, o strumento chiuso: ci pensa quello
      if (g !== giro || via) return pd?.destroy();
      chiudi(pi);
      if (pd) fatti.set(pi, pd);
      firme.set(pi, f);
      V.thumbBtns[pi].toggleAttribute('data-modificata', !!pd);
      lazyThumb(pd || md.doc.pdfjs, pd ? 1 : pi + 1, c, 96, 128);
    }
  }
  // la pagina pi com'è adesso, in un PDF tutto suo
  async function pagina(pi) {
    const lib = await md.getSrcLib(),
      tmp = await PDFDocument.create(),
      [cp] = await tmp.copyPages(lib, [pi]);
    tmp.addPage(cp);
    await md.paginaModificata(tmp, pi, 0);
    return pdfDocument({ data: await tmp.save(), isEvalSupported: false }).promise;
  }
  // il visore ha ridisegnato tutte le miniature dal PDF (pagine aggiunte o tolte in fondo): si rifanno quelle cambiate
  function ridisegnate() {
    if (!firme.size) return;
    for (const pi of [...fatti.keys()]) chiudi(pi);
    firme.clear();
    for (const b of md.viewer.thumbBtns) b.removeAttribute('data-modificata');
    aggiorna(200);
  }
  onLeave(() => {
    via = true;
    clearTimeout(t);
    for (const pi of [...fatti.keys()]) chiudi(pi);
  });
  md.aggiornaMiniature = aggiorna;
}
