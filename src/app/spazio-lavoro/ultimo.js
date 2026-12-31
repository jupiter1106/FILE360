import { carica } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { daRifare } from '../scelte-ricordate.js';
import { TOOLS } from '../strumenti-elenco.js';

/* ---------- «Rifai: Word, in inglese», accanto al documento appena aperto ----------
   L'ultimo lavoro si rifà con un tocco, senza passare da «Scrivi cosa fare». Chi non ha ancora lavori non vede nulla, e
   nemmeno chi l'ha già rifatto su questo documento. Sul computer sta nella riga del titolo; sul telefono, dove quella riga
   non si vede, sotto la barra. Il nome completo e il lavoro arrivano con i comandi (comandi/ultimi.js): fino ad allora si
   legge solo lo strumento, nello stesso posto. */
export function ultimoLavoro(vista) {
  const l = daRifare();
  if (!l) return;
  const comandi = carica('Comandi').then(m => m.Comandi);
  const testo = h('span', {}, TOOLS[l.id].short || TOOLS[l.id].title);
  const b = h(
    'button',
    {
      type: 'button',
      class: 'btn sm sl-rifai',
      title: 'Rifà il tuo ultimo lavoro su questo documento, con le stesse scelte',
      onclick: () => comandi.then(C => C.rifaiLavoro(l)),
    },
    ic(TOOLS[l.id].icon, 16),
    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, h('b', {}, 'Rifai: '), testo),
  );
  comandi.then(C => (testo.textContent = C.nomeLavoro(l))).catch(() => {});
  const stretto = matchMedia('(max-width:640px)');
  const posto = () => {
    vista.querySelector(stretto.matches ? '.docbar-slot' : '.toolhead .th-text').after(b);
    b.style.margin = stretto.matches ? '6px 8px' : '';
  };
  stretto.onchange = () => (b.isConnected ? posto() : (stretto.onchange = null));
  posto();
}
