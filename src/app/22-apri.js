import { Moduli, Stato, carica, toastActions } from './00-avvio.js';
import { nav, route } from './01-motore-testo-pdf.js';
import { Installa } from './02b-installa.js';
import { SITE_BASE } from './fondamenta.js';
import { PATH_MODE } from './sito-pagine.js';
/* =====================================================================
   Apri con file360 — la facciata nel nucleo. Il visore vero (ApriVisore, in apri-visore.js) arriva solo quando si apre
   un file: qui restano l'arrivo del file dal sistema (che va riconosciuto subito, all'avvio) e le domande che la home
   e gli strumenti fanno al visore («c'è un file aperto?», «torna al file»), con la stessa risposta di prima.
   ===================================================================== */
export const Apri = (() => {
  const visore = () => carica('ApriVisore').then(m => m.ApriVisore);
  // l'app è stata aperta da un file: finché il file non arriva (pochi istanti) si mostra il visore vuoto, non la home
  let attesa = /[?&]apri(=|&|$)/.test(location.search) && ('launchQueue' in window || /[?&]consegna=/.test(location.search));
  // se il file non arriva, non si torna in silenzio alla home: si dice perché (Chrome o Edge hanno aperto file360 senza
  // consegnarle il file: permesso per quel tipo di file negato, o il tasto destro che punta a una vecchia installazione)
  if (attesa) {
    setTimeout(() => visore().catch(() => {}), 0); // il visore si prepara mentre il file arriva (dopo l'avvio del nucleo)
    setTimeout(() => {
      if (!attesa) return;
      attesa = false;
      try {
        history.replaceState(null, '', location.pathname);
      } catch {}
      route();
      toastActions(
        'file360 si è aperta per un file, ma il browser non gliel’ha consegnato. Prova: clic destro sul file › Apri con › file360, e consenti. Se usi il tasto destro sugli ZIP, scarica di nuovo lo script e scegli 1.',
        /Windows NT/.test(navigator.userAgent) && typeof Installa !== 'undefined' ? [['Tasto destro sugli ZIP', () => Installa.tastoDestro()]] : [],
        30000,
        'alert',
      );
    }, 4000);
  }
  const ha = () => attesa || !!Moduli.ApriVisore?.ha();
  return {
    mostra: (files, opts) => visore().then(v => v.mostra(files, opts)),
    // la pagina del visore: se il codice non c'è ancora arriva in un attimo (è già in arrivo da quando il file è stato scelto)
    pagina: () => {
      const v = Moduli.ApriVisore;
      if (v) v.pagina();
      else visore().then(x => x.pagina());
    },
    // il visore c'è da mostrare (anche mentre il file sta arrivando dal sistema)
    ha,
    inArrivo: () => attesa,
    annullaArrivo: () => {
      attesa = false;
    },
    _prendiArrivo: () => {
      const a = attesa;
      attesa = false;
      return a;
    },
    // da uno strumento si torna al file aperto: sul sito gli strumenti hanno un indirizzo proprio, il visore è #apri sulla home
    torna() {
      if (!ha()) return nav('');
      const url = (PATH_MODE ? new URL(SITE_BASE).pathname : location.pathname) + '#apri';
      history.pushState(null, '', url);
      if (Stato.navHandler) Stato.navHandler();
      else route();
    },
    // per le prove
    _stato: () => Moduli.ApriVisore?._stato() || { items: [], cur: 0 },
  };
})();
