import { anteprimaAccanto } from './accanto.js';
import { plural } from './avvio.js';
import { apriFoglioWord, riquadroFoglio } from './foglio-word.js';
import { OCR_QUALITY, makeOcrWorker } from './ocr-motore.js';
import { ocrDocument, ocrTodo } from './ocr-revisione.js';
/* «PDF in Word» prima di convertire: la pagina del PDF e, accanto, la stessa pagina nel documento Word. Non è un'imitazione:
   è il .docx di quella pagina (con le vicine), fatto dalla stessa conversione con le stesse scelte (ocrDocument) e disegnato da
   foglio-word.js. Le scansioni si leggono solo a richiesta, o da sole se la lettura anticipata le ha già lette. */
export function anteprimaWord({ doc, st, hasText, cache, sorgente }) {
  let motore = null;
  const spegni = () => {
    motore?.w.then(w => w.terminate()).catch(() => {});
    motore = null;
  };
  const motoreOcr = () => {
    const k = [...st.langs].sort().join() + st.quality;
    if (motore?.k !== k) {
      accanto.ferma();
      motore = { k, w: makeOcrWorker(st.langs, OCR_QUALITY[st.quality].dpi) };
      motore.w.catch(() => (motore = null));
    }
    return motore.w;
  };
  const daLeggere = async p => (await ocrTodo(doc, st, [p], hasText, true)).todo.length > 0;
  /* le pagine con il testo si convertono a tre a tre: intestazioni, piè di pagina, numeri e margini Word li ricava dalle
     pagine vicine. Una scansione da sola, per non leggerne altre */
  const vicine = async p => {
    const da = Math.max(1, Math.min(p, doc.numPages - 2)),
      altre = [];
    for (let i = da; i <= Math.min(doc.numPages, da + 2); i++) if (i === p || !(await daLeggere(i))) altre.push(i);
    return altre;
  };
  // il .docx della pagina p, con le scelte di adesso
  const converti = async (p, scansione, progress) => {
    const pages = scansione ? [p] : await vicine(p);
    const { docx } = await ocrDocument(scansione ? await sorgente() : doc, st, {
      wordMode: true,
      word: true,
      soloWord: true,
      checked: true,
      pages,
      hasText,
      cache,
      progress,
      getWorker: motoreOcr,
    });
    const f = await apriFoglioWord(docx),
      pagina = f.pagine[pages.indexOf(p)],
      n = q => pagina.querySelectorAll(q).length;
    return {
      riquadro: riquadroFoglio(pagina),
      chiudi: f.chiudi,
      alta: f.H,
      nota: [
        n('table') && plural(n('table'), 'tabella', 'tabelle'),
        n('img') && plural(n('img'), 'immagine', 'immagini'),
        scansione ? 'letta con l’OCR' : `carattere ${f.font}`,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  };
  const nome = (p, scansione) =>
    JSON.stringify([p, st.wordFont, st.wordImages, st.wordImages && st.overlap, scansione && [st.quality, st.fix, st.auto, st.improve, [...st.langs]]]);
  const accanto = anteprimaAccanto({
    doc,
    tipo: { icona: 'textedit', nome: 'Documento Word', dove: 'in Word', errore: 'Il documento Word si crea lo stesso.' },
    daLeggere,
    giaLetta: p => cache.letta(p, st),
    nome,
    converti,
    spegni,
  });
  return accanto;
}
