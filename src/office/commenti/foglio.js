import { siApre } from '../../app/avvio.js';
import { h, ic } from '../../app/fondamenta.js';
import { onLeave } from '../../app/navigazione.js';
/* Commenti sul telefono (fino a 980 px, dove l'elenco sta sotto il documento): il commento scelto sale dal basso, sopra il
   pulsante principale, e il suo punto sulla pagina resta in vista mentre si legge o si scrive. È la voce stessa dell'elenco, non
   una copia. Con la tastiera aperta il pannello le sta sopra. Le frecce passano al commento prima e a quello dopo. */
const LARGO = 980;
export const colFoglio = () => innerWidth <= LARGO;

// o: { viewer, chiudi(), ridisegna() }
export function foglio({ viewer, chiudi, ridisegna }) {
  const vv = window.visualViewport;
  let voce = null,
    dove = null, // { page, box: [x0, y0, x1, y1] in punti }
    chiave = '',
    era = colFoglio(),
    misura = '';
  const aperto = () => !!voce?.isConnected;
  const tastiera = () => (vv && vv.scale === 1 && innerHeight - vv.height > 120 ? innerHeight - vv.height - vv.offsetTop : 0);
  // il posto: sopra la tastiera, o sopra la barra col pulsante principale
  function metti() {
    if (!voce?.isConnected) return;
    const su = tastiera(),
      piede = voce.closest('.ws')?.querySelector('.side-foot')?.getBoundingClientRect(),
      libero = su ? vv.height : innerHeight;
    Object.assign(voce.style, {
      bottom: Math.max(0, su || (piede ? innerHeight - piede.top : 0)) + 'px',
      maxHeight: Math.round(Math.min(360, libero * (su ? 0.5 : 0.44))) + 'px',
    });
    // il campo dove si scrive, sotto la testata e sopra il bordo
    const campo = document.activeElement;
    if (campo.tagName !== 'TEXTAREA' || !voce.contains(campo)) return;
    const c = campo.getBoundingClientRect(),
      f = voce.getBoundingClientRect(),
      testa = voce.firstElementChild.offsetHeight;
    if (c.top < f.top + testa) voce.scrollTop -= f.top + testa - c.top;
    else if (c.bottom > f.bottom - 8) voce.scrollTop += Math.min(c.bottom - f.bottom + 8, c.top - f.top - testa);
  }
  // il punto del commento nella parte di schermo che resta libera sopra il pannello
  async function porta() {
    const { page, box } = dove,
      io = chiave;
    for (let i = 0; i < 80 && viewer.rendered !== page; i++) await new Promise(r => setTimeout(r, 40));
    if (io !== chiave || !voce?.isConnected || viewer.morto) return;
    const o = viewer.overlay.getBoundingClientRect(),
      k = viewer.cur,
      testa = document.querySelector('body > header, #top, header')?.getBoundingClientRect().bottom || 0,
      cima = Math.max(0, testa, vv?.offsetTop || 0) + 12,
      fondo = voce.getBoundingClientRect().top - 12,
      [x0, y0, x1, y1] = [o.left + box[0] * k, o.top + box[1] * k, o.left + box[2] * k, o.top + box[3] * k];
    // non ci sta tutto: conta dove comincia
    let giu = y0 >= cima && y1 <= fondo ? 0 : y1 - y0 > fondo - cima ? y0 - cima : (y0 + y1) / 2 - (cima + fondo) / 2;
    for (let e = viewer.scroll; e && Math.abs(giu) >= 1; e = e.parentElement) {
      if (e !== document.scrollingElement && !/auto|scroll/.test(getComputedStyle(e).overflowY)) continue;
      const da = e.scrollTop;
      e.scrollTo({ top: da + giu, behavior: 'instant' });
      giu -= e.scrollTop - da;
    }
    const s = viewer.scroll.getBoundingClientRect();
    if (x0 < s.left || x1 > s.right) viewer.scroll.scrollLeft += x0 - s.left - 16;
  }
  const sistema = () => {
    if (era !== colFoglio()) {
      era = colFoglio();
      return ridisegna();
    }
    // la barra del browser che si ritira mentre si scorre non riporta la pagina al punto: solo la tastiera o lo schermo girato
    const m = `${innerWidth}|${tastiera() > 0}`;
    if (m === misura) return metti();
    misura = m;
    assesta();
  };
  // aprendo la tastiera e scrivendo, il browser fa scorrere la pagina (piano piano) per mostrare il campo: finché non ha finito
  // si rimettono a posto pannello e punto. Se intanto si scorre col dito, decide il dito
  let fino = 0,
    giro = 0;
  const assesta = () => {
    fino = performance.now() + 700;
    if (giro) return;
    const passo = () => {
      metti();
      if (voce?.isConnected) porta();
      giro = voce?.isConnected && performance.now() < fino ? setTimeout(passo, 100) : 0;
    };
    passo();
  };
  const dito = () => (fino = 0);
  vv?.addEventListener('resize', sistema);
  viewer.scroll.addEventListener('touchmove', dito, { passive: true });
  onLeave(() => vv?.removeEventListener('resize', sistema));

  /* nuova: la voce scelta appena disegnata (null: nessuna); punto: dov'è; io: chi è e che cosa si scrive (se non cambia la pagina
     non si muove); i, n: quale di quanti; vai(±1) */
  return function mostra(nuova, { punto, io, i, n, vai, scrive } = {}) {
    if (!nuova || !colFoglio()) {
      voce = null;
      chiave = '';
      return;
    }
    const prima = voce;
    voce = nuova;
    dove = punto;
    // dall'elenco dentro «Opzioni»: quel pannello si chiude, qui si vede la pagina
    voce.closest('.ws')?.querySelector('.sl-opz[aria-expanded="true"]')?.click();
    const tasto = (icona, t, onclick, disabled = false) =>
      h('button', { type: 'button', class: 'icon-btn', title: t, 'aria-label': t, onclick, disabled, style: { width: '44px', height: '44px' } }, ic(icona, 18));
    voce.prepend(
      h(
        'div',
        {
          class: 'an-foglio-t',
          style: { paddingTop: '4px', position: 'sticky', top: 0, zIndex: 1, display: 'flex', alignItems: 'center', gap: '2px', background: 'var(--surface)' },
        },
        h('b', { style: { marginRight: 'auto' } }, `Commento ${i + 1} di ${n}`),
        n > 1 ? [tasto('left', 'Commento prima', () => vai(-1), !i), tasto('right', 'Commento dopo', () => vai(1), i === n - 1)] : null,
        tasto('x', 'Chiudi il commento', chiudi),
      ),
    );
    voce.tabIndex = -1;
    voce.addEventListener('focusin', e => e.target.tagName === 'TEXTAREA' && assesta());
    voce.addEventListener('input', assesta);
    voce.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      chiudi();
    });
    Object.assign(voce.style, {
      position: 'fixed',
      left: 0,
      right: 0,
      zIndex: 47,
      overflowY: 'auto',
      background: 'var(--surface)',
      outline: 'none',
      overscrollBehavior: 'contain',
      padding: '0 14px 14px',
      borderWidth: '1px 0 0',
      borderRadius: 'var(--r-lg) var(--r-lg) 0 0',
      boxShadow: 'var(--shadow-lg)',
      animation: prima || matchMedia('(prefers-reduced-motion: reduce)').matches ? '' : 'sl-opz-su var(--d-2) var(--e-out)',
    });
    metti();
    if (io === chiave) return;
    chiave = io;
    misura = `${innerWidth}|${tastiera() > 0}`;
    // «Indietro» del telefono chiude il pannello, non lo strumento
    siApre(chiudi, aperto);
    if (!scrive) voce.focus({ preventScroll: true });
    porta();
  };
}
