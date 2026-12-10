import { download, modal, toast } from './00-avvio.js';
import { Drawer } from './01-motore-testo-pdf.js';
import { IS_ARTIFACT, IS_IOS, IS_TOUCH, h, ic } from './fondamenta.js';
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
  const leggi = () => { try { const v = JSON.parse(localStorage.getItem(K) || 'null'); return v && v.t ? v : null; } catch { return null; } };
  const scrivi = v => { try { v ? localStorage.setItem(K, JSON.stringify(v)) : localStorage.removeItem(K); } catch { } };
  const comeApp = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;
  const SAFARI_MAC = !IS_IOS && /Macintosh/.test(navigator.userAgent) && /Version\/(1[7-9]|[2-9]\d)/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  let bip = window.__bip || null, relativa = false, btn = null;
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
    bip = null; aggiorna();
  }
  function aggiorna() {
    if (btn) btn.hidden = !proponibile();
    ascolta.forEach(f => { try { f(); } catch { } });
  }
  // istruzioni dove il browser non ha un pulsante da chiamare (iPhone, iPad, Safari su Mac)
  function istruzioni() {
    const passi = IS_IOS
      ? [['share', 'Tocca Condividi', 'il quadrato con la freccia in su, in basso (su iPad in alto)'], ['plus', 'Scegli «Aggiungi alla schermata Home»', 'scorri l’elenco se non lo vedi subito'], ['check', 'Tocca «Aggiungi»', 'file360 compare tra le tue app']]
      : [['share', 'Apri il menu «File» di Safari', 'oppure il pulsante Condividi nella barra'], ['plus', 'Scegli «Aggiungi al Dock»', ''], ['check', 'Conferma con «Aggiungi»', 'file360 si apre dal Dock, come le altre app']];
    const m = modal([h('h3', {}, 'Installa file360'), h('p', { class: 'muted small' }, 'Tre passaggi, una volta sola. Poi file360 si apre come un’app, a tutto schermo, e funziona anche senza internet.'),
      h('ol', { class: 'inst-passi' }, passi.map(([i, t, s]) => h('li', {}, h('span', { class: 'inst-pi' }, ic(i, 18)), h('span', {}, h('b', {}, t), s ? h('span', { class: 'muted small' }, s) : null)))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: 'var(--s-2)', marginTop: 'var(--s-4)' } },
        h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Più tardi'),
        h('button', { class: 'btn primary', onclick: () => { m.close(); segna(IS_IOS ? 'ios' : 'safari'); toast('Fatto: da ora il pulsante «Installa» non compare più su questo dispositivo'); } }, 'L’ho aggiunta'))], { label: 'Installa file360', width: 460 });
  }
  async function installa() {
    if (!bip) { istruzioni(); return; }
    const e = bip;
    try {
      await e.prompt();
      const r = await e.userChoice;
      if (r?.outcome === 'accepted') { segna('pulsante'); toast(IS_TOUCH ? 'file360 è installata: la trovi tra le tue app' : 'file360 è installata: la trovi nel menu Start (o nelle Applicazioni) e sul desktop'); }
    } catch (err) { console.warn(err); toast('Il browser non ha aperto la richiesta di installazione: riprova dal menu del browser («Installa file360»)', 'error'); }
    if (bip === e) bip = null;   // un evento si usa una volta sola
    aggiorna();
  }
  function init() {
    if (IS_ARTIFACT) return;
    // pulsante in alto, prima della ricerca
    const cerca = document.getElementById('search-btn');
    if (cerca && !btn) {
      btn = h('button', { type: 'button', class: 'inst-btn', id: 'inst-btn', hidden: true, title: 'Installa file360 su questo dispositivo: si apre come un’app, apre i tuoi file con «Apri con» e funziona anche senza internet', onclick: () => installa() },
        ic('download', 17), h('span', { class: 'inst-btn-l' }, 'Installa l’app'));
      cerca.before(btn);
    }
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; relativa = false; const v = leggi(); if (v && !comeApp()) scrivi(null); aggiorna(); });
    window.addEventListener('appinstalled', () => segna('browser'));
    if (bip) { const v = leggi(); if (v && !comeApp()) scrivi(null); }
    // aperta come app ma senza data (installata prima di questa versione): da quando la si usa come app, detto come tale
    if (comeApp() && !leggi()) scrivi({ t: Date.now(), stima: true });
    navigator.getInstalledRelatedApps?.().then(a => { if (a?.length) { relativa = true; if (!leggi()) scrivi({ t: Date.now(), stima: true }); aggiorna(); } }).catch(() => { });
    aggiorna();
  }
  // la riga per il menu laterale
  // lo script riconosce file360 dall'indirizzo del sito: se questa pagina viene da un altro indirizzo (un dominio proprio)
  // lo si aggiunge, così sceglie proprio questa installazione e non un'altra file360 rimasta sul computer
  function scriptTastoDestro() {
    return fetch('/windows/file360-tasto-destro.cmd').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
      const o = location.origin + '/', riga = "$SITI = @('https://file360.vercel.app/')";
      if (/^https:\/\/[\x21-\x7e]+\/$/.test(o) && !t.includes("'" + o + "'") && t.includes(riga)) t = t.replace(riga, riga.slice(0, -1) + ", '" + o.replace(/'/g, '') + "')");
      return new Blob([t], { type: 'application/octet-stream' });
    });
  }
  // Windows: «file360 ›» nel menu del tasto destro sugli ZIP (Estrai qui, in una cartella, con le tue scelte, Visualizza).
  // Una pagina web non può scrivere nel menu di Esplora file: lo fa un piccolo script leggibile (windows/file360-tasto-destro.cmd)
  // che si avvia una volta, scrive solo nel registro dell'utente e si toglie avviandolo di nuovo
  const WIN = /Windows NT/.test(navigator.userAgent) && !IS_TOUCH;
  function tastoDestro() {
    const passi = [['download', 'Scarica «file360-tasto-destro.cmd»', 'un file di testo: puoi leggerlo con il Blocco note'],
      ['play', 'Aprilo con un doppio clic', 'se Windows dice «PC protetto»: «Ulteriori informazioni» › «Esegui comunque». Non servono permessi di amministratore'],
      ['zip', 'Clic destro su un file .zip › file360', 'Estrai qui, in una cartella con il nome dello ZIP, con le tue scelte, o Visualizza il contenuto. Su Windows 11 la voce è in «Mostra altre opzioni»']];
    const m = modal([h('h3', {}, 'file360 nel tasto destro sugli ZIP'),
      h('p', { class: 'muted small' }, 'Serve file360 installata e scelta almeno una volta in «Apri con» su un file .zip. Lo script scrive solo nel registro del tuo utente; per togliere la voce lo riavvii e scegli 2.'),
      h('ol', { class: 'inst-passi' }, passi.map(([i, t, x]) => h('li', {}, h('span', { class: 'inst-pi' }, ic(i, 18)), h('span', {}, h('b', {}, t), h('span', { class: 'muted small' }, x))))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: 'var(--s-2)', marginTop: 'var(--s-4)' } },
        h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Chiudi'),
        h('a', { class: 'btn primary', href: '/windows/file360-tasto-destro.cmd', download: 'file360-tasto-destro.cmd', onclick: e => { e.preventDefault(); scriptTastoDestro().then(b => download(b, 'file360-tasto-destro.cmd')).catch(() => { location.href = '/windows/file360-tasto-destro.cmd'; }); setTimeout(() => toast('Scaricato: aprilo dalla cartella Download con un doppio clic'), 300); } }, ic('download', 17), 'Scarica lo script'))],
      { label: 'file360 nel tasto destro sugli ZIP', width: 500 });
  }
  function rigaTastoDestro() {
    if (!WIN || !installata()) return null;
    return h('button', { type: 'button', class: 'dr-row', onclick: () => { Drawer.close?.(); tastoDestro(); } },
      h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('zip', 18)), h('span', { class: 'dr-tx' }, h('b', {}, 'Tasto destro sugli ZIP'), h('span', {}, 'Estrai qui, in una cartella, con le tue scelte: da Esplora file')));
  }
  function riga() {
    if (IS_ARTIFACT || !window.OFFICINA_PWA) return null;
    const r = [rigaInst(), rigaTastoDestro()].filter(Boolean);
    return r.length ? r : null;
  }
  function rigaInst() {
    const v = leggi();
    if (installata() && v) return h('div', { class: 'dr-inst ok' }, h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('check', 18)),
      h('span', { class: 'dr-tx' }, h('b', {}, 'Installata su questo dispositivo'), h('span', {}, (v.stima ? 'In uso come app dal ' : 'Il ') + quando(v))));
    if (installata()) return h('div', { class: 'dr-inst ok' }, h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('check', 18)), h('span', { class: 'dr-tx' }, h('b', {}, 'Installata su questo dispositivo')));
    if (!proponibile()) return null;
    return h('button', { type: 'button', class: 'dr-row dr-inst-go', onclick: () => { Drawer.close?.(); installa(); } },
      h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic('download', 18)), h('span', { class: 'dr-tx' }, h('b', {}, 'Installa l’app'), h('span', {}, 'Si apre come un programma, apre i tuoi file e funziona anche senza internet')));
  }
  return { init, installa, installata, proponibile, riga, tastoDestro, quando, leggi, onCambio: f => ascolta.push(f) };
})();
