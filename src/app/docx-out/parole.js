import { PAROLE_IT } from '../librerie.js';
/* DocxOut: le parole comuni (elenco scritto da build.py a partire dal lessico dell'OCR: 110.000 parole in 145 KB) */
// serve prima await librerie('parole'); costa un decimo del lessico intero, che su una rete lenta teneva fermo il Word 8 secondi
let PAROLE = null;
export const comune = w => {
  if (!PAROLE) {
    // di ogni parola: una maiuscola (quante lettere ha in comune con la precedente: A = 0, B = 1, …) e il resto
    const elenco = new Set();
    let prec = '';
    for (const [, k, resto] of PAROLE_IT.matchAll(/([A-Z])([^A-Z]*)/g)) elenco.add((prec = prec.slice(0, k.charCodeAt(0) - 65) + resto));
    PAROLE = elenco;
  }
  return PAROLE.has(w.toLowerCase());
};
