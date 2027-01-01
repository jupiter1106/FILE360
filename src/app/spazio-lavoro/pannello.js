import { h, ic } from '../fondamenta.js';

/* ---------- il pannello di destra si chiude (solo sul computer) ----------
   Su un portatile il menu a sinistra e il pannello a destra lasciavano al documento meno di un terzo dello schermo. Il
   pulsante sta nella riga del titolo, sopra il pannello: chiuso (data-solo su .ws) il documento prende tutto il posto e la
   pagina si adatta alla larghezza (visore.js, larga); «Applica» passa nella barra in alto. La scelta vale per lo strumento
   in cui la si fa: chi chiude il pannello in Modifica trova comunque quello di Filigrana, che senza non si usa. */
const CHIAVE_PANNELLO = 'file360-sl-pannello',
  VISTA = 'documento'; // Visualizza

function scelte() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_PANNELLO)) || {};
  } catch {
    return {};
  }
}

// guardando un documento su uno schermo piccolo il pannello parte chiuso: il documento viene prima
const chiusoDiSuo = id => id === VISTA && innerWidth < 1200;

/* chi usa la tastiera, dal titolo: un Tab mostra «Vai alle scelte» e Invio porta alla prima, senza passare per il menu, la barra
   del documento e i comandi della pagina. Il pannello chiuso si apre, e così le «Opzioni» in basso dei telefoni */
function salta(testa, ws) {
  testa.querySelector('.sl-salta')?.remove();
  const lato = ws.querySelector(':scope > .side');
  if (!lato) return;
  const prima = () =>
    [
      ...lato.querySelectorAll('.side-scroll :is(input,select,textarea,button,a[href],[tabindex="0"]):not(.help-btn,:disabled)'),
      ...lato.querySelectorAll('.btn-run'),
    ].find(e => e.tabIndex >= 0 && e.checkVisibility({ visibilityProperty: true }));
  const vai = () => {
    apriPannello();
    const opz = lato.querySelector('.sl-opz');
    if (opz?.getClientRects().length && !ws.hasAttribute('data-opz-su')) opz.click();
    requestAnimationFrame(() => prima()?.focus());
  };
  const b = h(
    'button',
    { type: 'button', class: 'btn sm sl-salta sr-only', title: 'Porta alla prima scelta di questo strumento', onclick: vai },
    'Vai alle scelte',
  );
  // si vede solo quando il fuoco è qui
  b.onfocus = b.onblur = e => b.classList.toggle('sr-only', e.type === 'blur');
  testa.querySelector('.th-text')?.after(b);
}

const chiudono = new WeakMap(); // .ws → apre e chiude il suo pannello
export function pannello(ws, id) {
  const testa = ws.closest('.tool[data-spazio]')?.querySelector(':scope > .toolhead');
  if (!testa) return;
  testa.querySelector('.th-lato')?.remove();
  salta(testa, ws);
  delete testa.dataset.lato;
  // solo dove accanto c'è il documento (dove il pannello è tutto lo strumento, come Proteggi, chiuderlo non serve)
  if (!ws.querySelector(':scope > .side') || !ws.querySelector('.viewer, .sl-pagine, .ord-selbar, .cf-view')) return;
  const chiudi = on => {
    ws.toggleAttribute('data-solo', on);
    const testo = !on ? 'Nascondi pannello' : id === VISTA ? 'Cosa ho notato' : 'Mostra pannello';
    b.setAttribute('aria-expanded', String(!on));
    b.title = on ? 'Mostra il pannello di destra' : 'Nascondi il pannello di destra: il documento si vede più grande';
    b.replaceChildren(ic(on ? 'left' : 'right', 16), h('span', { class: 'th-l' }, testo));
  };
  const b = h('button', {
    type: 'button',
    class: 'btn sm th-lato',
    onclick: () => {
      const on = !ws.hasAttribute('data-solo');
      delete ws.dataset.perOra;
      chiudi(on);
      try {
        localStorage.setItem(CHIAVE_PANNELLO, JSON.stringify({ ...scelte(), [id]: on ? 1 : 0 }));
      } catch {}
    },
  });
  chiudi(!!(scelte()[id] ?? chiusoDiSuo(id)));
  chiudono.set(ws, chiudi);
  testa.dataset.lato = ''; // (sul tablet la barra del documento gli lascia il posto)
  // «Altro file», in fondo alla riga, nello spazio di lavoro è nascosto da una regola che lo vuole ultimo
  const ultimo = testa.lastElementChild;
  if (ultimo?.matches('.btn.ghost')) ultimo.before(b);
  else testa.append(b);
}

// serve il pannello (c'è qualcosa da scegliere prima di applicare): si riapre
export const apriPannello = () => document.querySelector('#main .ws[data-solo]') && document.querySelector('#main .th-lato')?.click();

// chiuso per ora (due pagine affiancate, serve il posto): non è una scelta, finito quello torna com'era
export function pannelloPerOra(ws, chiuso) {
  if (innerWidth <= 980 || !chiudono.has(ws) || chiuso === (ws.hasAttribute('data-solo') || 'perOra' in ws.dataset)) return;
  if (!chiuso && !('perOra' in ws.dataset)) return;
  if (chiuso) ws.dataset.perOra = '';
  else delete ws.dataset.perOra;
  chiudono.get(ws)(chiuso);
}
