import { siApre } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { scelteIniziali } from '../scelte-ricordate.js';
import { rigaScelte } from './scelte.js';

/* ---------- «Opzioni» sul telefono ----------
   Sotto i 980 px il pannello delle opzioni sta sotto il documento: con 300 pagine, per scegliere la lingua dell'OCR si
   scorrevano 81 schermate. Accanto al pulsante principale c'è «Opzioni», che porta le stesse opzioni (.side-scroll, lo
   stesso elemento, non una copia) in un pannello che sale dal basso; il pulsante principale resta sempre sotto il dito.
   Il pulsante c'è solo dove serve: se le opzioni si vedono già senza scorrere, o se scorrono sotto l'anteprima ferma in
   alto (data-ferma, visore.js), no. */

export function opzioni(ws, id) {
  const side = ws.querySelector(':scope > .side'),
    foglio = side?.querySelector(':scope > .side-scroll'),
    piede = side?.querySelector(':scope > .side-foot'),
    main = ws.querySelector(':scope > .ws-main');
  if (!foglio || !piede?.children.length || !main) return;
  let velo = null;
  const aperto = () => ws.hasAttribute('data-opz-su');
  const b = h(
    'button',
    { type: 'button', class: 'sl-opz', hidden: true, 'aria-expanded': 'false', onclick: () => apri(!aperto()) },
    ic('opzioni', 20),
    h('span', {}, 'Opzioni'),
  );
  const testa = h(
    'div',
    { class: 'sl-opz-t', hidden: true },
    h('b', {}, 'Opzioni'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi le opzioni', onclick: () => apri(false) }, ic('x', 18)),
  );
  const giu = () => apri(false);
  function apri(on) {
    if (on === aperto()) return;
    if (on) {
      // il posto che le opzioni avevano nella pagina resta: chiudendo si è dove si era
      side.style.minHeight = side.offsetHeight + 'px';
      const p = piede.getBoundingClientRect();
      ws.style.setProperty('--opz-b', innerHeight - p.top + 'px');
      ws.style.setProperty('--opz-l', p.left + 'px');
      velo = h('div', { class: 'sl-opz-velo', 'aria-hidden': 'true', onclick: () => apri(false) });
      ws.append(velo);
      document.addEventListener('keydown', esc);
      siApre(giu, () => ws.isConnected && aperto());
    } else {
      velo?.remove();
      document.removeEventListener('keydown', esc);
      side.style.minHeight = '';
    }
    ws.toggleAttribute('data-opz-su', on);
    main.inert = on;
    testa.hidden = !on;
    b.setAttribute('aria-expanded', String(on));
    if (on) {
      foglio.scrollTop = 0;
      testa.lastChild.focus({ preventScroll: true });
    } else if (document.activeElement === document.body || side.contains(document.activeElement)) b.focus({ preventScroll: true });
  }
  // si applica: il pannello si toglie, così si vede il lavoro
  piede.addEventListener('click', e => !b.contains(e.target) && e.target.closest('.btn') && apri(false));
  // sul documento: una scelta può ridisegnare le opzioni e il fuoco non è più qui dentro
  const esc = e => {
    if (!ws.isConnected) document.removeEventListener('keydown', esc);
    else if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.scrim')) apri(false);
  };
  const guarda = () => {
    if (!ws.isConnected) return;
    const stretto = innerWidth <= 980,
      ferma = ws.dataset.ferma === '' && innerHeight >= 500; // (di traverso l'anteprima non è ferma: visore.js)
    // (Oscura: trovato qualcosa, la pagina resta ferma in alto e l'elenco le sta sotto)
    if (aperto()) return stretto && !ferma ? undefined : apri(false);
    const r = foglio.getBoundingClientRect(),
      sotto = r.top >= main.getBoundingClientRect().bottom - 1, // in qualche strumento le opzioni vengono prima
      cima = r.top + scrollY;
    const serve = stretto && !ferma && sotto && r.height > 40 && cima > innerHeight - piede.offsetHeight - 160;
    b.hidden = !serve;
    ws.toggleAttribute('data-opz', serve);
  };
  foglio.prepend(testa);
  scelteIniziali(foglio);
  piede.prepend(b);
  // dove le opzioni si vedono già non c'è un pannello da aprire: la riga porta lì
  rigaScelte(ws, id, foglio, piede, () => (b.hidden ? foglio.scrollIntoView({ behavior: 'smooth' }) : apri(!aperto())));
  const oss = new ResizeObserver(guarda);
  oss.observe(main);
  oss.observe(foglio);
}
