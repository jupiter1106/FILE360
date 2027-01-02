import { Stato, carica, iconBtn } from './avvio.js';
import { h, ic } from './fondamenta.js';
import { Favs, Recents } from './preferiti-comandi.js';
import { Activity } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
import { GIORNI_BOLLINO, VERSIONI } from 'file360:versioni';
/* ---------- Scoperta: far trovare tutto ciò che file360 sa fare ----------
   Niente tutorial e niente sezioni da andare a cercare. Tre segnali discreti, tutti calcolati su questo dispositivo:
   - i bollini «Nuovo» (strumento arrivato dopo la tua ultima visita, negli ultimi 30 giorni, mai aperto: sparisce al
     primo uso) e «Aggiornato» (strumento che hai già usato e che da allora è cambiato: sparisce quando leggi cosa è
     cambiato). Chi arriva per la prima volta non vede bollini: tutto è nuovo, e i bollini non direbbero nulla;
   - aprendo uno strumento aggiornato, una riga sotto il titolo dice cosa è cambiato e cosa puoi fare ora (una volta);
   - fuori dagli strumenti (home, Progetti, Attività…), a intervalli regolari e mai mentre lavori, «Lo sapevi?»: in un angolo, uno strumento che non hai mai
     usato, o che hai aperto senza arrivare al risultato, scelto in base a come lavori, con il pulsante per provarlo.
     Si chiude con ×, si spegne con «Non mostrarli più» (e si riaccende dal menu); ignorato tre volte, rallenta.
   I testi degli aggiornamenti sono i punti delle note di rilascio (VERSIONI): un punto con lo strumento indicato fa da
   solo il bollino e la riga (tranne nella versione in cui lo strumento è nato, che dà il bollino «Nuovo»).
   Si conta solo, in questo browser, quali strumenti apri, a quali dai un file e con quali arrivi a un risultato:
   nessun dato esce dal dispositivo. */
export const Scoperta = (() => {
  const KEY = 'file360.scoperta',
    GIORNO = 864e5;
  // date delle versioni: quando è arrivato ogni strumento e quando è cambiato (dalle note di rilascio)
  const V = VERSIONI;
  const quando = x => (x.data ? new Date(x.data + 'T12:00:00').getTime() : 0);
  const ARRIVO = {};
  for (const x of V.slice().reverse()) for (const id of x.strumenti || []) if (quando(x)) ARRIVO[id] = x;
  const recente = t => t && Date.now() - t < GIORNI_BOLLINO * GIORNO;
  // l'ultima versione vista prima di questa visita (letta subito, prima che le novità la aggiornino)
  const VISTA0 = (() => {
    try {
      return localStorage.getItem('file360.versioneVista');
    } catch {
      return null;
    }
  })();
  // conta solo ciò che è arrivato dopo la versione da cui parti: chi torna dopo una settimana non vede
  // bollini su cose che conosceva già, chi arriva ora non vede tutto «Nuovo»
  const dopoBase = x => {
    const b = memoria().base,
      i = b ? V.findIndex(y => y.v === b) : -1;
    return i < 0 || V.indexOf(x) < i;
  };
  // le versioni recenti che cambiano uno strumento (dalla più nuova): quelle con un punto che lo nomina, fino alla
  // versione in cui è nato (esclusa). L'indice dice solo quali strumenti cita ogni versione: i punti sono nelle note
  function cambi(id) {
    const L = [];
    for (const x of V) {
      if (!dopoBase(x)) break;
      if (!recente(quando(x))) continue;
      if ((x.strumenti || []).includes(id)) break;
      if (x.cita.includes(id)) L.push({ v: x.v, data: x.data });
    }
    return L;
  }

  /* stato, solo in questo browser: u = quante volte hai aperto ogni strumento, f = strumenti a cui hai dato un file,
     c = strumenti con cui sei arrivato a un risultato, r = strumenti che hanno un pulsante per avviare il lavoro
     (per gli altri, dare il file è già usarli), a = ultimo aggiornamento letto, s = quando è stato suggerito ognuno,
     t = ultimo suggerimento, ig = suggerimenti ignorati di fila, basta = suggerimenti spenti, base = versione di partenza */
  let st = null,
    primaVolta = false;
  const memoria = () => {
    if (st) return st;
    st = { u: {}, f: {}, c: {}, r: {}, a: {}, s: {}, t: 0, ig: 0, basta: false, base: null };
    try {
      const x = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (x && typeof x === 'object') {
        Object.assign(st, x);
        for (const k of ['u', 'f', 'c', 'r', 'a', 's']) if (!st[k] || typeof st[k] !== 'object') st[k] = {};
      }
      // la prima volta: chi usava già file360 parte dai suoi recenti e preferiti, e dal registro delle attività
      // (ogni risultato che hai già ottenuto conta), non da zero
      else {
        const usati = [...(typeof Recents !== 'undefined' ? Recents.get() : []), ...(typeof Favs !== 'undefined' ? Favs.list() : [])];
        for (const id of usati) st.u[id] = Math.max(st.u[id] || 0, 1);
        st.base = VISTA0 || (usati.length || !V.length ? null : V[0].v);
        salva();
        if (typeof Activity !== 'undefined')
          Activity.list()
            .then(rows => {
              for (const e of rows)
                if (e.tool && TOOLS[e.tool]) {
                  st.u[e.tool] = Math.max(st.u[e.tool] || 0, 1);
                  st.f[e.tool] = 1;
                  if (e.outcome === 'completato') st.c[e.tool] = 1;
                }
              salva();
            })
            .catch(() => {});
      }
    } catch {}
    return st;
  };
  const salva = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {}
  };

  function apri(id) {
    if (!TOOLS[id]) return;
    memoria();
    primaVolta = !st.u[id];
    st.u[id] = Math.min(1e6, (st.u[id] || 0) + 1);
    // la prima volta lo strumento si vede com'è oggi: i cambiamenti già usciti non sono «Aggiornato» per te
    if (primaVolta) {
      const c = cambi(id);
      if (c.length) st.a[id] = c[0].v;
    }
    salva();
    if (primaVolta) document.querySelectorAll(`.nuovo-b[data-id="${id}"]:not(.agg)`).forEach(b => b.remove());
  }
  const aperto = id => !!memoria().u[id];
  // hai dato un file allo strumento: se non ha un pulsante per avviare il lavoro (lettori, verifiche, analisi), è già usarlo
  function file(id) {
    if (!TOOLS[id]) return;
    memoria();
    st.f[id] = 1;
    salva();
    // lo strumento può metterci un po' a comparire (file grande, dispositivo lento): si guarda più volte, aspettando
    // finché c'è un lavoro in corso, e solo alla fine si conclude che il pulsante non c'è
    let n = 0,
      m = 0;
    const guarda = () => {
      if (Stato.strumento !== id) return;
      if (document.querySelector('#main .tool .btn-run')) {
        st.r[id] = 1;
        return salva();
      }
      if (document.querySelector('.scrim.busy') ? ++m < 60 : ++n < 4) return void setTimeout(guarda, 500);
      st.r[id] = 0;
      salva();
    };
    setTimeout(guarda, 1000);
  }
  // sei arrivato a un risultato (dal registro delle attività o da un file salvato)
  function fatto(id) {
    if (!TOOLS[id]) return;
    memoria();
    if (st.c[id] && st.f[id]) return;
    st.c[id] = 1;
    st.f[id] = 1;
    st.u[id] = Math.max(st.u[id] || 0, 1);
    salva();
  }
  // 'mai' (mai aperto), 'aperto' (aperto senza dargli un file), 'provato' (file dato, mai arrivato al risultato), 'usato'
  const stato = id => {
    memoria();
    return !st.u[id] ? 'mai' : st.c[id] || (st.f[id] && st.r[id] === 0) ? 'usato' : st.f[id] ? 'provato' : 'aperto';
  };
  const nuovo = id => !!ARRIVO[id] && recente(quando(ARRIVO[id])) && dopoBase(ARRIVO[id]) && !aperto(id);
  const aggiornato = id => {
    if (!aperto(id)) return false;
    const c = cambi(id);
    return !!c.length && memoria().a[id] !== c[0].v;
  };
  // il bollino (testo vero, letto anche dai lettori di schermo)
  function bollino(id, cls = '') {
    const n = nuovo(id),
      a = !n && aggiornato(id);
    if (!n && !a) return null;
    return h('span', { class: 'nuovo-b' + (a ? ' agg' : '') + (cls ? ' ' + cls : ''), dataset: { id } }, n ? 'Nuovo' : 'Aggiornato');
  }

  // la riga sotto il titolo di uno strumento aggiornato: cosa è cambiato e cosa puoi fare ora (una volta sola)
  function riga(id) {
    if (primaVolta || !aggiornato(id)) return null;
    const c = cambi(id),
      d = new Date(c[0].data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    memoria().a[id] = c[0].v;
    salva();
    document.querySelectorAll(`.nuovo-b.agg[data-id="${id}"]`).forEach(b => b.remove());
    const TIPO = { nuovo: 'Nuovo', meglio: 'Migliorato', corretto: 'Corretto' };
    let lista;
    const el = h(
      'div',
      { class: 'sc-agg', role: 'note', 'aria-label': `${TOOLS[id].title} è stato aggiornato` },
      h('span', { class: 'sc-agg-ic', 'aria-hidden': 'true' }, ic('spark', 16)),
      h('div', { class: 'sc-agg-t' }, h('b', {}, `Aggiornato il ${d}: ecco cosa puoi fare ora`), (lista = h('ul', {}))),
      iconBtn('x', 'Ho letto, chiudi', () => el.remove()),
    );
    // i testi dei punti arrivano con le note complete (NovitaCorpo, fuori dal nucleo): un attimo dopo il titolo
    carica('NovitaCorpo')
      .then(M => {
        const punti = M.NovitaCorpo.punti(
          id,
          c.map(x => x.v),
        );
        for (const [tipo, testo] of punti.slice(0, 3)) lista.append(h('li', {}, h('span', { class: 'sc-agg-k ' + tipo }, TIPO[tipo]), testo));
      })
      .catch(() => {});
    return el;
  }

  /* ---------- «Lo sapevi?» ----------
     A intervalli regolari (ogni 10 minuti di file360 aperto; ogni 30 se gli ultimi tre sono stati ignorati), in ogni
     sezione che non sia uno strumento (home, Progetti, Attività, Compiti, Ricette…) e a mani libere: uno strumento che non hai mai usato, o che hai aperto senza arrivare fino in fondo. */
  const INTERVALLO = 10 * 6e4,
    INTERVALLO_LENTO = 30 * 6e4;
  // si mostra? Fuori dagli strumenti, a mani libere (nessun file aperto, nessuna finestra, non mentre scrivi), passato
  // l'intervallo dall'ultimo, e solo a chi ha già aperto almeno uno strumento
  function puo() {
    memoria();
    if (st.basta || !Object.keys(st.u).length || document.visibilityState === 'hidden') return false;
    if (Date.now() - (st.t || 0) < (st.ig >= 3 ? INTERVALLO_LENTO : INTERVALLO)) return false;
    // le sezioni (Progetti, Attività…) usano lo stesso contenitore degli strumenti: conta quale strumento è aperto
    if (Stato.strumento || !document.querySelector('#main > *')) return false;
    if (document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]')) return false;
    return !document.querySelector('.orb-work .wb-doc, .orb-work .wb-head, .scrim, .drawer.open, .nv-pop, .sc-pop, #cmd-dialog, #main .av');
  }
  // il suggerimento si costruisce in scoperta-sapevi.js (frasi, scelta e riquadro), che arriva solo quando serve
  const mostra = k => carica('sapeviMostra').then(m => m.sapeviMostra({ memoria, salva, stato, nuovo }, k));
  // a ogni cambio di sezione: in uno strumento il suggerimento si chiude; altrove, dopo qualche secondo di calma (e poi
  // ogni mezzo minuto), se è il momento, arriva
  function pagina(id) {
    if (TOOLS[id] || id === 'apri') {
      const el = document.querySelector('.sc-pop');
      if (el && !el.classList.contains('via')) el._chiudi();
      clearTimeout(timer);
      return;
    }
    forse();
  }
  let timer = 0,
    giro = 0;
  function forse(ms = 6000) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (puo()) mostra();
    }, ms);
    if (!giro)
      giro = setInterval(() => {
        if (puo()) mostra();
      }, 30000);
  }
  // le novità contano come un suggerimento: il prossimo «Lo sapevi?» arriva un intervallo dopo
  const segnaNovita = () => {
    memoria();
    st.t = Date.now();
    salva();
  };

  const attivi = () => !memoria().basta,
    attiva = v => {
      memoria().basta = !v;
      if (v) st.ig = 0;
      salva();
    };
  return {
    pagina,
    attivi,
    attiva,
    apri,
    file,
    fatto,
    stato,
    aperto,
    nuovo,
    aggiornato,
    bollino,
    riga,
    cambi,
    forse,
    mostra,
    segnaNovita,
  };
})();
