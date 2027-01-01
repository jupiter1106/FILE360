import { pulsanteRifai } from '../pulsante-rifai.js';
import { daRifare, sulDocumento } from '../ultimi-lavori.js';

/* ---------- «Rifai», accanto al documento appena aperto ----------
   Chi non ha ancora lavori non vede nulla, e nemmeno chi l'ha già rifatto su questo documento. Sul computer sta nella riga
   del titolo; sul telefono, dove quella riga non si vede, sotto la barra. */
export function ultimoLavoro(vista) {
  if (!daRifare()) return;
  const b = pulsanteRifai({ primo: daRifare, adatto: sulDocumento });
  const stretto = matchMedia('(max-width:640px)');
  const posto = () => {
    vista.querySelector(stretto.matches ? '.docbar-slot' : '.toolhead .th-text').after(b);
    b.style.margin = stretto.matches ? '6px 8px' : '';
  };
  stretto.onchange = () => (b.isConnected ? posto() : (stretto.onchange = null));
  posto();
}
