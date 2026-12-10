import { carica } from './00-avvio.js';
import { Errors } from './errori.js';
import { PAGES } from './fondamenta.js';
/* ---------- Segnalazioni ricevute (pagina di chi sviluppa file360) ----------
   Non compare nei menu e nella barra: ci si arriva dal menu laterale solo dal browser che ha la chiave, oppure con
   l'indirizzo #segnalazioni. Il modulo vero (src/segnala.js) si carica qui, quando serve. */
Object.defineProperty(PAGES, 'segnalazioni', {
  enumerable: false,
  value: {
    title: 'Segnalazioni ricevute',
    short: 'Segnalazioni',
    icon: 'comment',
    hue: '#7C3AED',
    desc: 'Problemi, idee e file allegati da chi usa file360: cifrati, si leggono solo con la chiave di chi sviluppa.',
    render(body) {
      carica('Segnala').then(
        ({ Segnala }) => {
          if (body.isConnected) Segnala.casella(body);
        },
        e => Errors.show(e),
      );
    },
  },
});
