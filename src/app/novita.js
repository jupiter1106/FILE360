import { carica } from './avvio.js';
import { Errors } from './errori.js';
import { Scoperta } from './scoperta.js';
import { VERSIONI } from 'file360:versioni';
export const Novita = (() => {
  const KEY = 'file360.versioneVista';
  // si guarda all'avvio, prima che l'app salvi le sue preferenze: c'era già qualcosa di file360 su questo dispositivo?
  const GIA = (() => {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (k !== KEY && /^(file360|officina|passa-ruolo)/i.test(k)) return true;
      }
    } catch {}
    return false;
  })();
  // la scheda delle novità e la cronologia (NovitaCorpo, in novita-corpo.js) arrivano quando servono
  const corpo = () => carica('NovitaCorpo').then(m => m.NovitaCorpo);
  // le versioni uscite dopo l'ultima vista (dalla più recente); senza traccia, solo l'ultima
  const mostra = vista =>
    corpo().then(
      N => N.mostra(vista),
      e => console.warn(e),
    );
  const cronologia = () =>
    corpo().then(
      N => N.cronologia(),
      e => Errors.show(e),
    );
  // chi aveva già usato file360 (qualcosa di salvato) vede le novità una volta; chi arriva ora no
  function controlla() {
    try {
      const vista = localStorage.getItem(KEY),
        ultima = VERSIONI[0].v;
      if (vista === ultima) return;
      const giaUsato = !!vista || GIA;
      // con uno strumento aperto la scheda aspetta il ritorno alla home: non copre mai il lavoro in corso
      const inStrumento = () => !!document.querySelector('#main .tool, #main .av');
      const aspetta = () =>
        addEventListener('hashchange', function dopo() {
          setTimeout(() => {
            if (inStrumento()) return;
            removeEventListener('hashchange', dopo);
            controlla();
          }, 400);
        });
      if (!giaUsato) return void localStorage.setItem(KEY, ultima);
      if (inStrumento()) return aspetta();
      const qui = location.hash;
      corpo().then(
        N => {
          if (inStrumento() || location.hash !== qui) return aspetta(); // aperto un file mentre la scheda arrivava
          localStorage.setItem(KEY, ultima);
          N.mostra(vista);
          if (typeof Scoperta !== 'undefined') Scoperta.segnaNovita();
        },
        e => console.warn(e),
      );
    } catch {}
  }
  const etichetta = () => `Versione ${VERSIONI[0].v} · Novità`;
  return {
    controlla,
    mostra,
    cronologia,
    etichetta,
    get ultima() {
      return VERSIONI[0];
    },
  };
})();
