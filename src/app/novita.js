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
  const mostra = lista =>
    corpo().then(
      N => N.mostra(lista),
      e => console.warn(e),
    );
  const cronologia = () =>
    corpo().then(
      N => N.cronologia(),
      e => Errors.show(e),
    );
  // le versioni uscite dopo l'ultima vista (dalla più recente); senza traccia, solo l'ultima
  const perse = vista => {
    const i = vista ? VERSIONI.findIndex(x => x.v === vista) : -1;
    return i > 0 ? VERSIONI.slice(0, i) : [VERSIONI[0]];
  };
  // chi aveva già usato file360 (qualcosa di salvato) vede le novità una volta; chi arriva ora no
  function controlla() {
    try {
      const vista = localStorage.getItem(KEY),
        ultima = VERSIONI[0].v;
      if (vista === ultima) return;
      const giaUsato = !!vista || GIA;
      // con uno strumento aperto la scheda aspetta il ritorno alla home: non copre mai il lavoro in corso
      const inStrumento = () => !!document.querySelector('#main .tool, #main .av');
      if (giaUsato && inStrumento()) {
        addEventListener('hashchange', function dopo() {
          setTimeout(() => {
            if (inStrumento()) return;
            removeEventListener('hashchange', dopo);
            controlla();
          }, 400);
        });
        return;
      }
      localStorage.setItem(KEY, ultima);
      if (giaUsato) {
        mostra(perse(vista));
        if (typeof Scoperta !== 'undefined') Scoperta.segnaNovita();
      }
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
