import { carica, toast } from './00-avvio.js';
import { Errors } from './errori.js';
import { IS_ARTIFACT, IS_IOS, IS_TOUCH, h, ic } from './fondamenta.js';
import { Drawer } from './home.js';
/* =====================================================================
   Installa file360 come app (computer e telefono).
   - In alto, un pulsante ben visibile «Installa l'app», solo dove si può davvero installare (Chrome, Edge, Android:
     l'evento beforeinstallprompt; iPhone/iPad e Safari su Mac: le istruzioni) e solo se su questo dispositivo
     file360 non è già installata.
   - Già installata: il pulsante non compare più; nel menu laterale «Installata su questo dispositivo il … alle …».
   Come si sa se è installata (dallo stesso dispositivo e browser, nessun dato esce):
   - l'app aperta come app (display-mode standalone o window-controls-overlay);
   - l'evento appinstalled (anche se si installa dal menu del browser): data e ora esatte;
   - getInstalledRelatedApps (Chrome/Edge): vale anche nella scheda del browser;
   - se il browser propone di nuovo l'installazione, l'app è stata tolta: la data si cancella.
   ===================================================================== */
export const Installa = (() => {
  const K = 'file360-installata';
  const leggi = () => {
    try {
      const v = JSON.parse(localStorage.getItem(K) || 'null');
      return v && v.t ? v : null;
    } catch {
      return null;
    }
  };
  const scrivi = v => {
    try {
      v ? localStorage.setItem(K, JSON.stringify(v)) : localStorage.removeItem(K);
    } catch {}
  };
  const comeApp = () =>
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: window-controls-overlay)').matches ||
    matchMedia('(display-mode: minimal-ui)').matches ||
    navigator.standalone === true;
  const SAFARI_MAC =
    !IS_IOS &&
    /Macintosh/.test(navigator.userAgent) &&
    /Version\/(1[7-9]|[2-9]\d)/.test(navigator.userAgent) &&
    !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  let bip = window.__bip || null,
    relativa = false,
    btn = null;
  const ascolta = [];

  function quando(v) {
    const d = new Date(v.t);
    return `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })} alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
  }
  // installata su questo dispositivo? (vero, falso, o null se non si può sapere: iPhone dal browser)
  function installata() {
    if (comeApp() || relativa) return true;
    if (bip) return false;
    return !!leggi();
  }
  // si può proporre l'installazione qui?
  function proponibile() {
    if (IS_ARTIFACT || !window.OFFICINA_PWA || !/^https:$|^http:$/.test(location.protocol)) return false;
    if (installata()) return false;
    if (bip) return true;
    return (IS_IOS && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)) || SAFARI_MAC;
  }
  function segna(come) {
    const v = leggi();
    if (!v || v.stima) scrivi({ t: Date.now(), come });
    bip = null;
    aggiorna();
  }
  function aggiorna() {
    if (btn) btn.hidden = !proponibile();
    ascolta.forEach(f => {
      try {
        f();
      } catch {}
    });
  }
  // le istruzioni (iPhone, iPad e Safari su Mac) e lo script del tasto destro di Windows (InstallaGuida, in installa-guida.js) arrivano quando si aprono
  const guida = () => carica('InstallaGuida').then(m => m.InstallaGuida);
  const istruzioni = () =>
    guida().then(
      G => G.istruzioni(),
      e => Errors.show(e),
    );
  const tastoDestro = () =>
    guida().then(
      G => G.tastoDestro(),
      e => Errors.show(e),
    );
  async function installa() {
    if (!bip) {
      istruzioni();
      return;
    }
    const e = bip;
    try {
      await e.prompt();
      const r = await e.userChoice;
      if (r?.outcome === 'accepted') {
        segna('pulsante');
        toast(
          IS_TOUCH ? 'file360 è installata: la trovi tra le tue app' : 'file360 è installata: la trovi nel menu Start (o nelle Applicazioni) e sul desktop',
        );
      }
    } catch (err) {
      console.warn(err);
      toast('Il browser non ha aperto la richiesta di installazione: riprova dal menu del browser («Installa file360»)', 'error');
    }
    if (bip === e) bip = null; // un evento si usa una volta sola
    aggiorna();
  }
  function init() {
    if (IS_ARTIFACT) return;
    // pulsante in alto, prima della ricerca
    const cerca = document.getElementById('search-btn');
    if (cerca && !btn) {
      btn = h(
        'button',
        {
          type: 'button',
          class: 'inst-btn',
          id: 'inst-btn',
          hidden: true,
          title: 'Installa file360 su questo dispositivo: si apre come un’app, apre i tuoi file con «Apri con» e funziona anche senza internet',
          onclick: () => installa(),
        },
        ic('download', 17),
        h('span', { class: 'inst-btn-l' }, 'Installa l’app'),
      );
      cerca.before(btn);
    }
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      bip = e;
      relativa = false;
      const v = leggi();
      if (v && !comeApp()) scrivi(null);
      aggiorna();
    });
    window.addEventListener('appinstalled', () => segna('browser'));
    if (bip) {
      const v = leggi();
      if (v && !comeApp()) scrivi(null);
    }
    // aperta come app ma senza data (installata prima di questa versione): da quando la si usa come app, detto come tale
    if (comeApp() && !leggi()) scrivi({ t: Date.now(), stima: true });
    navigator
      .getInstalledRelatedApps?.()
      .then(a => {
        if (a?.length) {
          relativa = true;
          if (!leggi()) scrivi({ t: Date.now(), stima: true });
          aggiorna();
        }
      })
      .catch(() => {});
    aggiorna();
  }
  // la riga per il menu laterale
  const WIN = /Windows NT/.test(navigator.userAgent) && !IS_TOUCH;
  function rigaTastoDestro() {
    if (!WIN || !installata()) return null;
    return h(
      'button',
      {
        type: 'button',
        class: 'dr-row',
        onclick: () => {
          Drawer.close?.();
          tastoDestro();
        },
      },
      h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('zip', 18)),
      h('span', { class: 'dr-tx' }, h('b', {}, 'Tasto destro sugli ZIP'), h('span', {}, 'Estrai qui, in una cartella, con le tue scelte: da Esplora file')),
    );
  }
  function riga() {
    if (IS_ARTIFACT || !window.OFFICINA_PWA) return null;
    const r = [rigaInst(), rigaTastoDestro()].filter(Boolean);
    return r.length ? r : null;
  }
  function rigaInst() {
    const v = leggi();
    if (installata() && v)
      return h(
        'div',
        { class: 'dr-inst ok' },
        h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('check', 18)),
        h('span', { class: 'dr-tx' }, h('b', {}, 'Installata su questo dispositivo'), h('span', {}, (v.stima ? 'In uso come app dal ' : 'Il ') + quando(v))),
      );
    if (installata())
      return h(
        'div',
        { class: 'dr-inst ok' },
        h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('check', 18)),
        h('span', { class: 'dr-tx' }, h('b', {}, 'Installata su questo dispositivo')),
      );
    if (!proponibile()) return null;
    return h(
      'button',
      {
        type: 'button',
        class: 'dr-row dr-inst-go',
        onclick: () => {
          Drawer.close?.();
          installa();
        },
      },
      h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('download', 18)),
      h('span', { class: 'dr-tx' }, h('b', {}, 'Installa l’app'), h('span', {}, 'Si apre come un programma, apre i tuoi file e funziona anche senza internet')),
    );
  }
  return { init, installa, installata, proponibile, riga, tastoDestro, quando, leggi, segna, onCambio: f => ascolta.push(f) };
})();
