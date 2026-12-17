import { modal } from './avvio.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Drawer, PROFILES, Prefs, showHome } from './home.js';
import { routeId } from './navigazione.js';
import STILE_DEL_MODULO from '../stile/moduli/app-professione.css';
aggiungiStile(STILE_DEL_MODULO, 'app-professione');
/* Il tuo lavoro: scelta della professione (dal menu laterale) */
export const Onboard = (() => {
  // la scelta del lavoro: facoltativa, solo dal menu ☰ (nessuna domanda all'avvio). Le animazioni si scelgono nel menu.
  function show() {
    let m = null;
    const pick = id => {
      Prefs.set({ prof: id, asked: true });
      m?.close();
      if (!routeId()) showHome();
      if (typeof Drawer !== 'undefined') Drawer.refresh?.();
    };
    const cur = Prefs.prof;
    const box = h(
      'div',
      { class: 'ob' },
      h(
        'div',
        { class: 'ob-head' },
        h('h2', {}, 'Il tuo lavoro'),
        h('p', { class: 'muted' }, 'Facoltativo: metto in cima gli strumenti che ti servono di più. Tutti gli altri restano a portata di mano.'),
      ),
      h(
        'div',
        { class: 'ob-grid', role: 'radiogroup', 'aria-label': 'Lavoro' },
        PROFILES.map(([id, label, icn]) =>
          h(
            'button',
            { type: 'button', role: 'radio', 'aria-checked': String(cur === id), class: 'ob-p' + (cur === id ? ' on' : ''), onclick: () => pick(id) },
            ic(icn, 22),
            h('span', {}, label),
          ),
        ),
      ),
      h(
        'div',
        { class: 'ob-foot' },
        cur ? h('button', { class: 'btn ghost', onclick: () => pick(null) }, 'Nessuna preferenza') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
      ),
    );
    m = modal([box], { width: 760, cls: 'ob-modal', label: 'Il tuo lavoro' });
    box.querySelector('.ob-p.on, .ob-p')?.focus();
  }
  return { show };
})();
