import { OCR_QUALITY, makeOcrWorker } from '../app/ocr-motore.js';
import { ocrDocument } from '../app/ocr-revisione.js';
/* Evidenzia e raccogli · le pagine scansionate: la stessa lettura di «PDF in Word», una pagina alla volta, con un motore solo */
export function lettoreScansioni(doc) {
  let motore = null,
    coda = Promise.resolve(),
    chiuso = false;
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
  return {
    leggi(p) {
      const x = coda.then(() => leggi(p));
      coda = x.catch(() => {});
      return x;
    },
    chiudi() {
      chiuso = true;
      motore?.then(w => w.terminate()).catch(() => {});
    },
  };
}
