import { anteprimaAccanto } from '../app/accanto.js';
import { plural } from '../app/avvio.js';
import { apriFoglioPowerPoint } from '../app/foglio-powerpoint.js';
import { pdfjsLib } from '../app/librerie.js';
import { makeOcrWorker } from '../app/ocr-motore.js';
import { PageText } from '../pro/testo-pagine.js';
/* «PDF in PowerPoint» prima di convertire: la pagina del PDF e, accanto, la sua diapositiva. È quella vera: il .pptx di quella
   pagina, fatto da PdfOut.pptx con le stesse scelte e disegnato da foglio-powerpoint.js. `comune` tiene ciò che serve anche alla
   conversione (il PDF senza testo, le scansioni già lette): vedi pdf-out.js. */
export function anteprimaPpt({ doc, st, comune, pptx }) {
  let motore = null;
  const spegni = () => {
    motore?.then(w => w.terminate()).catch(() => {});
    motore = null;
  };
  // una pagina bianca non ha niente da leggere: si riconosce perché non disegna nulla
  const disegna = async p => {
    const O = pdfjsLib.OPS,
      { fnArray } = await (await doc.pdfjs.getPage(p)).getOperatorList();
    return fnArray.some(f => f === O.constructPath || f === O.shadingFill || (f >= O.paintFormXObjectBegin && f !== O.paintFormXObjectEnd));
  };
  const daLeggere = async p => {
    if (st.mode !== 'edit') return false;
    const { kind, chars } = await PageText.kind(doc.pdfjs, p);
    return chars > 20 ? kind === 'mixed' : disegna(p);
  };
  const converti = async (p, scansione, progress) => {
    if (scansione) progress(0.2, 'riconoscimento del testo');
    const f = await apriFoglioPowerPoint(
        await pptx(doc, {
          pages: [p],
          scale: st.q,
          mode: st.mode,
          comune,
          getWorker: scansione ? () => (motore ||= makeOcrWorker(new Set(['ita']), 300)) : null,
        }),
      ),
      [d] = f.diapositive;
    return {
      riquadro: d.riquadro,
      chiudi: f.chiudi,
      alta: f.H,
      larga: d.larga,
      nota: [st.mode === 'edit' ? plural(d.caselle, 'casella di testo', 'caselle di testo') : 'un’immagine, testo nelle note', scansione && 'letta con l’OCR']
        .filter(Boolean)
        .join(' · '),
    };
  };
  return anteprimaAccanto({
    doc,
    tipo: { icona: 'layout', nome: 'Diapositiva', dove: 'in PowerPoint', errore: 'La presentazione si crea lo stesso.' },
    daLeggere,
    giaLetta: p => comune.letture.has(p),
    nome: p => JSON.stringify([p, st.mode, st.q]),
    converti,
    spegni,
  });
}
