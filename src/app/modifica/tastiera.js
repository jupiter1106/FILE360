import { ordineDiLettura, paragrafiConTasti } from '../paragrafi.js';
/* Modifica PDF: la pagina senza mouse. Le frecce scelgono il paragrafo (o la cella), Invio ci mette il cursore, Canc lo toglie;
   mentre si scrive Esc torna sul paragrafo, e da lì si riparte. */
export function modificaTastiera(md) {
  const idDi = it => (it.blockKey ? 'b' + it.blockKey : 't' + it.id);
  // i testi della pagina: quelli del documento ancora al loro posto e quelli già presi, mossi o aggiunti
  function leggi() {
    const pi = md.viewer.page - 1,
      pd = md.pageData.get(pi);
    if (md.mode !== 'edittext') return [];
    if (!pd) return null;
    const testi = md.items[pi].filter(x => x.type === 'text'),
      presi = new Set(testi.map(x => x.blockKey)),
      tabella = q => {
        const x = (q[0] + q[2]) / 2,
          y = (q[1] + q[3]) / 2,
          i = (pd.tables || []).findIndex(t => t.cells.some(c => x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1));
        return i < 0 ? null : i;
      };
    const lista = pd.blocks
      .filter(b => !presi.has(b.key))
      .map(b => {
        const q = [b.x, b.y, b.x + b.w, b.y + b.h];
        return { id: 'b' + b.key, q, t: b.text, nome: b.kind === 'cell' ? 'Cella' : 'Paragrafo', gruppo: b.kind === 'cell' ? tabella(q) : null, key: b.key };
      });
    for (const it of testi) {
      const t = md.textOf(it.runs).trim();
      if (!t) continue;
      if (!it.layout) md.relayout(it);
      const q = [it.x, it.y, it.x + (it.w || 0), it.y + (it.h || 0)],
        cella = it.kind === 'cell' || it.inGrid || it.in;
      lista.push({ id: idDi(it), q, t, nome: cella ? 'Cella' : 'Paragrafo', gruppo: it.inGrid || it.in || (cella ? tabella(q) : null), it });
    }
    return ordineDiLettura(lista, md.viewer.vw);
  }
  // l'elemento da modificare: il testo del documento si prende (come con un clic)
  function prendi(x) {
    const it = x.it || md.convertBlock(md.viewer.page - 1, x.key);
    if (!it) return null;
    if (!x.it) it._fresh = true;
    md.selId = it.id;
    return it;
  }
  function crea() {
    md.tasti = paragrafiConTasti(md.viewer, {
      leggi,
      fa: 'modifica',
      invio(x) {
        const it = prendi(x);
        if (!it) return;
        md.daTasti = true;
        md.entra(it, 'ArrowRight');
      },
      canc(x) {
        if (prendi(x)) md.deleteSelected();
      },
      // la scelta segue il fuoco: Canc, Ctrl+C e la barra dello stile valgono per il paragrafo dove sei
      su(x) {
        const id = x.it?.id || null;
        if (md.selId === id || md.editing) return;
        md.selId = id;
        md.render();
        md.drawProps();
      },
    });
    md.ov.addEventListener('pointerdown', () => (md.daTasti = false), true);
  }
  // finito di scrivere con Esc, chi lavora con la tastiera resta sul paragrafo
  function torna(it) {
    if (md.daTasti) md.tasti.vai(idDi(it));
  }
  Object.assign(md, { creaTasti: crea, tornaAlParagrafo: torna });
}
