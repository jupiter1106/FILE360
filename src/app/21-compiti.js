import { carica } from './00-avvio.js';
import { Errors } from './errori.js';
import { PAGES } from './fondamenta.js';
/* ---------- Compiti: il lavoro da fare, tuo e dello studio ----------
   La pagina (in alto, accanto a Progetti, Ricette e Attività) con il numero delle cose da guardare: compiti in ritardo o
   di oggi, da accettare, da verificare. Il modulo vero (src/compiti.js) si carica quando serve: all'apertura della
   pagina, all'avvio se ci sono compiti salvati (per i promemoria) o quando un collega ne manda uno. */
PAGES.compiti = {
  title: 'Compiti',
  short: 'Compiti',
  icon: 'list',
  hue: '#C2410C',
  desc: 'Le cose da fare, tue e dello studio: scadenze, promemoria, compiti da assegnare ai colleghi con risposta, verifica e cronologia.',
  render(body) {
    carica('Compiti').then(
      ({ Compiti }) => {
        if (body.isConnected) Compiti.vista(body);
      },
      e => Errors.show(e),
    );
  },
};
// con compiti salvati su questo computer i promemoria e il numero sul pulsante partono da soli, senza aprire la pagina
setTimeout(() => {
  try {
    if (localStorage.getItem('file360-compiti') === '1')
      carica('Compiti').then(
        ({ Compiti }) => Compiti.avvia(),
        e => console.warn(e),
      );
  } catch (e) {
    console.warn(e);
  }
}, 3000);
