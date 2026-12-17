import { Stato } from './app/avvio.js';
import { h } from './app/fondamenta.js';
import { vistaRete } from './rete-vista.js';
/* Invia file: la chat dello studio. Telefoni e computer entrano una volta (col codice o, dal telefono, inquadrando il QR
   dello studio) e da lì si mandano i file a chiunque: diretti e cifrati sulla stessa rete, altrimenti cifrati dalla
   cassetta dello studio. */
export async function startPassa(stage) {
  const main = h('div', { class: 'pa-main' });
  stage.replaceChildren(h('div', { class: 'pa-wrap' }, main));
  const ingresso = Stato.passaIngresso || '';
  Stato.passaIngresso = '';
  // il codice dello studio arrivato dal QR dello studio («#studio=…»): si propone, si entra con «Entra»
  const codice = (/^#studio=([A-Za-z0-9-]{8,40})$/.exec(ingresso) || [])[1] || '';
  vistaRete(main, { codice });
}
