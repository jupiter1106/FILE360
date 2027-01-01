import { OCR_QUALITY, makeOcrWorker } from '../app/ocr-motore.js';
import { ocrDocument } from '../app/ocr-revisione.js';
/* Evidenzia e raccogli · le pagine scansionate: la stessa lettura di «PDF in Word», una pagina alla volta, con un motore solo.
   La pagina che si guarda (guardata()) passa davanti a quelle preparate in anticipo o lette per la ricerca */
export function lettoreScansioni(doc, guardata) {
  let motore = null,
    occupato = false,
    chiuso = false;
  const coda = []; // { p, ok, no }
  const st = {
    langs: new Set(['ita']),
    quality: 'acc',
    fix: true,
    auto: true,
    improve: false, // la pagina migliorata avrebbe altre misure: i riquadri non cadrebbero sulle parole
    skipText: true,
    wordFont: 'auto',
    wordImages: true,
    overlap: 'behind',
  };
  const leggi = async p => {
    if (chiuso) return null;
    const r = await ocrDocument(doc, st, {
      wordMode: true,
      word: true,
      soloWord: true,
      soloPagine: true,
      checked: true,
      pages: [p],
      getWorker: () => {
        motore ||= makeOcrWorker(st.langs, OCR_QUALITY[st.quality].dpi);
        motore.catch(() => (motore = null));
        return motore;
      },
    });
    return r.pagine.get(p) || null;
  };
  async function avanti() {
    if (occupato) return;
    occupato = true;
    while (coda.length) {
      const k = coda.findIndex(x => x.p === guardata()),
        [x] = coda.splice(Math.max(0, k), 1);
      await leggi(x.p).then(x.ok, x.no);
    }
    occupato = false;
  }
  return {
    leggi: p =>
      new Promise((ok, no) => {
        coda.push({ p, ok, no });
        avanti();
      }),
    chiudi() {
      chiuso = true;
      motore?.then(w => w.terminate()).catch(() => {});
    },
  };
}
