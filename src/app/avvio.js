import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { $, IMG_EXT_RE, IS_ARTIFACT, IS_SITE, IS_TOUCH, h, ic, mettiStili } from './fondamenta.js';
import { Jobs } from './lavori.js';
import { Blocchi, LIBRERIE_DEGLI_STRUMENTI, PDFDocument, librerie } from './librerie.js';
import { Activity } from './ricette-cloud-attivita.js';
import { Scoperta } from './scoperta.js';
/* ---------- un elemento facoltativo assente (null, undefined, false) non diventa mai la parola «null» nella pagina ----------
   append, replaceChildren e simili trasformano in testo tutto ciò che non è un nodo: in una lista di figli scritta con
   «condizione ? elemento : null» sarebbe comparso «null» sullo schermo. Qui quei valori si saltano, ovunque. */
for (const P of [Element.prototype, DocumentFragment.prototype, Document.prototype])
  for (const k of ['append', 'prepend', 'replaceChildren', 'before', 'after', 'replaceWith']) {
    const orig = P[k];
    if (typeof orig !== 'function') continue;
    Object.defineProperty(P, k, {
      configurable: true,
      writable: true,
      value: function (...a) {
        return orig.apply(this, a.some(x => x == null || x === false) ? a.filter(x => x != null && x !== false) : a);
      },
    });
  }

/* ---------- carica: l'unica porta verso il codice che non parte con la pagina ----------
   const { startEdit } = await carica('startEdit') prepara il modulo che definisce quel nome (sul sito lo scarica, nel file
   unico lo decomprime: la pagina non si ferma mai) e restituisce Moduli, i nomi a disposizione. Le librerie esterne
   arrivano invece con librerie(…) (src/app/librerie.js). carica.pronto(…) dice se si possono avere subito, carica.subito(…)
   li restituisce senza attese (solo se pronti). Moduli[nome] c'è se il suo modulo è già stato eseguito (per gli usi
   facoltativi: «se la rete dello studio è attiva…»), altrimenti undefined. La mappa nome → modulo («file360:moduli») la
   scrive la build (tools/build/bundle.js) a partire dagli export dei moduli rimandati; è un pezzo a parte, che non pesa
   sull'avvio: si chiede quando il nucleo è partito (registraNucleo) e arriva mentre si costruisce la home. */
export const Moduli = {};
// le esportazioni di un modulo eseguito entrano in Moduli (lette dal modulo a ogni accesso: sempre aggiornate)
function registra(ns) {
  for (const k of Object.keys(ns))
    // chi usa un nome di un modulo trova già nella pagina il suo stile (mettiStili: niente se non c'è nulla in attesa)
    if (k !== 'default' && !Object.prototype.hasOwnProperty.call(Moduli, k))
      Object.defineProperty(Moduli, k, {
        enumerable: true,
        get: () => {
          mettiStili();
          return ns[k];
        },
      });
}
const _moduli = new Map(),
  _pronti = new Set(),
  _inArrivo = new Set(); // ciò che qualcuno sta aspettando adesso (carica)
const nonArriva = e => {
  console.warn('modulo', e);
  throw new Error('Impossibile scaricare un componente necessario: controlla la connessione e riprova.');
};
let MAPPA = null, // { MODULI, CARICA, DIPENDE, SOTTOFONDO }, quando è arrivata
  _mappa = null;
const mappa = () =>
  (_mappa ??= import('file360:moduli').then(
    m => (MAPPA = m),
    e => {
      _mappa = null;
      nonArriva(e);
    },
  ));
// (solo a mappa arrivata)
function modulo(i) {
  const { CARICA, DIPENDE } = MAPPA;
  let p = _moduli.get(i);
  // con il modulo si sono eseguiti anche i rimandati che importa: entrano in Moduli insieme (import() già risolto, niente rete)
  if (!p)
    _moduli.set(
      i,
      (p = Promise.all([i, ...DIPENDE[i]].map(j => CARICA[j]())).then(
        nss =>
          nss.forEach((ns, k) => {
            _pronti.add(k ? DIPENDE[i][k - 1] : i);
            registra(ns);
          }),
        e => {
          _moduli.delete(i);
          nonArriva(e);
        },
      )),
    );
  return p;
}
export async function carica(...nomi) {
  const mancano = nomi.filter(n => !(n in Moduli));
  if (mancano.length) {
    const { MODULI } = await mappa();
    for (const n of mancano) if (!(n in MODULI)) throw new Error(`carica: nessun modulo definisce «${n}»`);
    const arrivo = Promise.all(mancano.map(n => modulo(MODULI[n])));
    _inArrivo.add(arrivo);
    await arrivo.finally(() => _inArrivo.delete(arrivo));
  }
  mettiStili();
  return Moduli;
}
carica.pronto = (...nomi) => nomi.every(n => n in Moduli);
carica.subito = (...nomi) => {
  for (const n of nomi) if (!(n in Moduli)) throw new Error(`carica.subito: «${n}» non è ancora pronto`);
  return Moduli;
};
// i moduli che si preparano da soli dopo l'avvio (strumenti PDF, servizi per professione, Office): prima di un lavoro lungo li si aspetta tutti
// (con le librerie di base che quasi ogni lavoro usa, le stesse che openTool aspetta)
carica.tutti = async () => {
  await Promise.all([mappa().then(m => Promise.all(m.SOTTOFONDO.map(modulo))), librerie(...LIBRERIE_DEGLI_STRUMENTI)]);
  mettiStili();
  return Moduli;
};
// «Cosa ho notato» su un PDF: DocInsight arriva con carica() (motori di lettura, fuori dal nucleo); l'iscrizione parte appena
// c'è e off() vale anche prima. paint riceve l'analisi e DocInsight (per advise/summary)
export function osservaDoc(bytes, paint) {
  let sub = null,
    spento = false;
  carica('DocInsight')
    .then(({ DocInsight }) => {
      if (!spento) sub = DocInsight.of(bytes, f => paint(f, DocInsight));
    })
    .catch(e => console.warn('analisi del documento', e));
  return {
    off() {
      spento = true;
      sub?.off?.();
    },
  };
}
// quanti moduli del sottofondo sono pronti (sottofondo: null finché la mappa non è arrivata)
carica.stato = () => ({
  sottofondo: MAPPA?.SOTTOFONDO.length ?? null,
  pronti: MAPPA?.SOTTOFONDO.filter(i => _pronti.has(i)).length || 0,
  moduli: _pronti.size,
});
/* dopo l'avvio, nei momenti liberi, un modulo alla volta: chi apre uno strumento lo trova già pronto. Sul sito i loro file si
   scaricano qualche passo prima di eseguirli (modulepreload); a pagina caricata e senza fretta anche le librerie e i moduli
   degli strumenti (con «risparmio dati» acceso, solo quando servono). La rete non ferma mai la pagina.
   I file si chiedono pochi alla volta: chiesti tutti insieme, alla visita di ritorno (già nella cache) il browser li
   compilava in un solo blocco lungo (140 ms sul telefono, con 86 moduli). */
function precarica(urls) {
  for (const u of urls || [])
    if (!document.querySelector(`link[rel="modulepreload"][href="${u}"]`))
      document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: u }));
}
// mentre si apre un file scelto la rete è sua (motore PDF, librerie, codice dello strumento): i moduli e le librerie che si
// preparano in sottofondo ripartono dopo. Su un telefono lento si dividevano la rete e il documento arrivava 4 secondi dopo
const _precede = new Set();
carica.precedenza = lavoro => {
  const p = Promise.race([Promise.resolve(lavoro).catch(() => {}), new Promise(r => setTimeout(r, 30000))]).finally(() => _precede.delete(p));
  _precede.add(p);
};
const inCoda = f => (_precede.size ? Promise.all(_precede).then(() => inCoda(f)) : f());
const strumentoInArrivo = () => document.querySelector('#main .tool:is([aria-busy],[data-arriva])');
carica.inSottofondo = () => {
  if (window.FILE360_SENZA_SOTTOFONDO) return; // le prove con SENZA_SOTTOFONDO=1: ogni strumento deve chiedere da sé tutto ciò che usa
  const M = window.OFFICINA_MODULI,
    libero = f => (window.requestIdleCallback || (g => setTimeout(g, 16)))(f, { timeout: 400 });
  // i file del sottofondo: sempre AVANTI passi davanti al modulo che si esegue; quelli degli strumenti a gruppi, nei momenti liberi
  const AVANTI = 8,
    L = M?.sottofondo || [];
  let k = 0,
    chiesti = 0,
    SOTTOFONDO = [];
  const avanti = () => {
    const fino = Math.min(L.length, Math.ceil(((k + 1) / Math.max(1, SOTTOFONDO.length || L.length)) * L.length) + AVANTI);
    if (fino > chiesti) precarica(L.slice(chiesti, (chiesti = fino)));
  };
  const aGruppi = urls => {
    const resto = [...(urls || [])];
    const giro = () => {
      if (!resto.length) return;
      precarica(resto.splice(0, AVANTI));
      libero(() => inCoda(giro));
    };
    inCoda(giro);
  };
  // con la pagina aperta su uno strumento che aspetta il suo codice: prima i suoi file, poi questi. Insieme si dividerebbero la
  // rete, e su un telefono lento lo strumento arriverebbe 300 ms dopo
  if (!strumentoInArrivo()) avanti();
  const poi = () => {
    if (!IS_SITE || navigator.connection?.saveData) return;
    const resto = () =>
      (window.requestIdleCallback || (f => setTimeout(f, 1500)))(
        () => {
          inCoda(() => Blocchi.prefetch());
          aGruppi(M?.strumenti);
        },
        { timeout: 5000 },
      );
    document.readyState === 'complete' ? resto() : addEventListener('load', resto, { once: true });
  };
  const passo = () => {
    if (k >= SOTTOFONDO.length) {
      mettiStili();
      return poi();
    }
    avanti();
    modulo(SOTTOFONDO[k]).then(
      () => {
        k++;
        libero(() => inCoda(passo));
      },
      () => setTimeout(passo, 5000),
    );
  };
  const via = () =>
    mappa().then(
      async m => {
        if (strumentoInArrivo()) await Promise.allSettled(_inArrivo);
        ({ SOTTOFONDO } = m);
        inCoda(() => {
          avanti();
          setTimeout(passo, 50);
        });
      },
      () => setTimeout(via, 5000),
    );
  via();
};
// la partenza (src/main.js): i nomi del nucleo sono subito in Moduli; window.file360 è la superficie per le prove automatiche
export function registraNucleo(nucleo) {
  nucleo.forEach(registra);
  window.file360 = Moduli;
  mappa().catch(() => {}); // (se non arriva, la richiede chi ne ha bisogno)
}

// fotocamera: un pulsante che apre direttamente la fotocamera posteriore (telefoni e tablet)
export function cameraButton(onFiles, { label = 'Scatta una foto', cls = '' } = {}) {
  if (!IS_TOUCH) return null;
  const inp = h('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    hidden: true,
    onchange: () => {
      const f = [...inp.files];
      inp.value = '';
      if (f.length) onFiles(f);
    },
  });
  return h(
    'button',
    {
      class: 'btn dz-cam ' + cls,
      onclick: e => {
        e.stopPropagation();
        inp.click();
      },
    },
    ic('camera', 18),
    label,
    inp,
  );
}
export const MAX_CANVAS_PX = 16e6; // under the iOS canvas limit (16.7 MP)

/* lavoro in corso con la scheda in secondo piano: avanzamento nel titolo della scheda, avviso a fine lavoro,
   niente chiusura accidentale e la scheda resta attiva (un «lock» impedisce al browser di sospenderla) */
export const BgWork = {
  on: false,
  base: null,
  t0: 0,
  release: null,
  start() {
    if (this.on) return;
    this.on = true;
    this.t0 = Date.now();
    if (this.base == null || !/^(\d+% · |✓ )/.test(document.title)) this.base = document.title;
    addEventListener('beforeunload', this.guard);
    try {
      navigator.locks
        ?.request(
          'officina-elaborazione',
          () =>
            new Promise(r => {
              this.release = r;
            }),
        )
        .catch(() => {});
    } catch {}
  },
  progress(frac) {
    if (this.on && frac != null) document.title = `${Math.round(clamp(frac, 0, 1) * 100)}% · ${this.base}`;
  },
  stop() {
    if (!this.on) return;
    this.on = false;
    removeEventListener('beforeunload', this.guard);
    try {
      this.release?.();
    } catch {}
    this.release = null;
    // finito mentre si lavorava su altro: lo dice il titolo della scheda finché non si torna qui
    if (document.hidden) {
      document.title = `✓ Pronto · ${this.base}`;
      const back = () => {
        if (!document.hidden) {
          if (!this.on) document.title = this.base;
          document.removeEventListener('visibilitychange', back);
        }
      };
      document.addEventListener('visibilitychange', back);
    } else document.title = this.base;
  },
  guard(e) {
    e.preventDefault();
    e.returnValue = '';
    return '';
  },
};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// cambia il testo di un elemento senza sostituirne il nodo: per i messaggi aggiornati di continuo (avanzamento),
// perché ogni nodo inserito fa ricontrollare le regole :has() e con migliaia di miniature costa il ricalcolo di tutta la pagina
export const setText = (el, t) => {
  if (!el) return;
  t = String(t);
  const n = el.firstChild;
  if (n && n.nodeType === 3 && !n.nextSibling) {
    if (n.data !== t) n.data = t;
  } else if (el.textContent !== t) el.textContent = t;
};
export const stripExt = n => n.replace(/\.[^.]+$/, '');
export const isImage = f => IMG_EXT_RE.test(f.name) || (/^image\//.test(f.type) && !/svg/.test(f.type));
export const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name) || /\.pdf(\.p7m)+$|\.(p7m|tsd|m7m)$/i.test(f.name);
export function fmtSize(b) {
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toLocaleString('it-IT', { maximumFractionDigits: 0 }) + ' KB';
  return (b / 1048576).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' MB';
}
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function canvasToBytes(canvas, type = 'image/jpeg', q = 0.85) {
  return new Promise((res, rej) =>
    canvas.toBlob(b => (b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error('Conversione immagine non riuscita'))), type, q),
  );
}

/* ---------- toast ---------- */
export function toast(msg, kind = '') {
  const t = h('div', { class: 'toast ' + kind, role: kind === 'error' ? 'alert' : 'status' }, ic(kind === 'error' ? 'x' : 'check', 16, 2.4), msg);
  $('#toasts').append(t);
  setTimeout(
    () => {
      t.style.transition = 'opacity .3s';
      t.style.opacity = 0;
      setTimeout(() => t.remove(), 300);
    },
    kind === 'error' ? 5200 : 3200,
  );
}
/* avviso con azioni (es. «Scarica», «Annulla»): resta qualche secondo in più e si può cliccare */
// «Segnala un problema o un'idea»: il modulo si carica la prima volta che serve
export function segnala(opz = {}) {
  return carica('Segnala').then(
    ({ Segnala }) => Segnala.apri(opz),
    e => Errors.show(e),
  );
}
export function toastActions(msg, actions, ms = 7000, icona = 'check') {
  const t = h(
    'div',
    { class: 'toast act', role: 'status' },
    ic(icona, 16, 2.4),
    h('span', { class: 'toast-m' }, msg),
    ...actions.map(([label, fn]) =>
      h(
        'button',
        {
          class: 'toast-b',
          onclick: () => {
            t.remove();
            fn();
          },
        },
        label,
      ),
    ),
  );
  $('#toasts').replaceChildren(t);
  setTimeout(() => {
    t.style.transition = 'opacity .3s';
    t.style.opacity = 0;
    setTimeout(() => t.remove(), 300);
  }, ms);
  return t;
}

/* ---------- busy overlay ---------- */
/* ---------- attese e coda dei lavori ----------
   Un lavoro (OCR, conversione, compressione…) parte con la finestra di attesa; con «Continua in secondo piano»
   (o cambiando strumento) passa nel pannello «Lavori» in basso e si può usare altro. Un lavoro chiesto mentre un
   altro è in corso va in coda: ogni lavoro usa già tutti i processori, quindi in fila si finisce prima che insieme.
   Le operazioni brevi (aprire un file) non entrano in coda. */
export class CancelError extends Error {
  constructor() {
    super('Operazione annullata');
    this.cancel = true;
  }
}
// errore con un codice (per spiegarlo meglio a chi lo vede)
// letture delle scansioni fatte in questa sessione (Modifica): solo in memoria, si perdono chiudendo la scheda
export const READ_CACHE = new Map();

/* paracadute: un errore sfuggito alla gestione dello strumento (un clic che «non fa niente») si spiega comunque, con il
   dettaglio tecnico a richiesta; resta anche nella console, così i test lo vedono. Uno ogni 8 secondi al massimo. */
(() => {
  let last = 0;
  const show = err => {
    // («Transport destroyed»: una lettura rimasta indietro su un documento già chiuso, non serve più a nessuno)
    if (!err || err.cancel || /Abort/.test(err.name || '') || typeof err !== 'object') return;
    if (/ResizeObserver|Script error|Load failed.*(favicon|cloud\.json)|^(Transport|Worker was) (destroyed|terminated)/i.test(String(err.message || '')))
      return;
    if (!document.querySelector('.tool') || Date.now() - last < 8000) return;
    last = Date.now();
    try {
      Errors.show(err);
    } catch {}
  };
  window.addEventListener('unhandledrejection', e => show(e.reason));
  window.addEventListener('error', e => {
    if (e.error) show(e.error);
  });
})();

/* ---------- «Indietro» sul telefono ----------
   Ciò che si apre sopra la pagina aggiunge un passo alla cronologia, con lo stesso indirizzo: «Indietro» torna su quel
   passo e chiude solo l'ultima cosa aperta. Se era già stata chiusa in altro modo, il passo avanzato si salta. */
let sopra = [],
  era = [];
const livello = () => history.state?.sopra || 0;
const adesso = () => [location.href, history.length, livello()];
export function siApre(chiudi, aperto) {
  sopra = sopra.filter(x => x[0] !== chiudi && x[1]());
  const n = sopra.push([chiudi, aperto]);
  if (livello() < n && matchMedia('(max-width:980px),(pointer:coarse)').matches) {
    history.scrollRestoration = 'manual'; // tornando su questo passo la pagina resta dov'è
    history.pushState({ sopra: n }, '');
    history.scrollRestoration = 'auto';
  }
  era = adesso();
}
era = adesso();
window.addEventListener('popstate', e => {
  const [url, lunga, n] = era;
  era = adesso();
  if (url !== era[0] || lunga !== era[1] || n <= era[2]) return;
  e.stopImmediatePropagation();
  sopra = sopra.filter(x => x[1]());
  if (!sopra.length) return history.back();
  do sopra.pop()[0]();
  while (sopra.length > livello());
  setTimeout(() => (history.scrollRestoration = 'auto'), 500);
});

/* ---------- modal ---------- */
export const OPEN_MODALS = new Set();
export const closeAllModals = () => [...OPEN_MODALS].forEach(c => c());
let MODAL_SEQ = 0;
export function modal(content, { onClose, width, cls = '', label = '' } = {}) {
  document.querySelectorAll('#toasts .toast').forEach(t => t.remove());
  const back = document.activeElement;
  const box = h(
    'div',
    {
      class: 'modal' + (cls ? ' ' + cls : ''),
      role: 'dialog',
      'aria-modal': 'true',
      tabindex: '-1',
      style: width ? { width: `min(${width}px, calc(100vw - 32px))` } : null,
    },
    content,
  );
  // il titolo della finestra (il primo h3) la presenta a chi usa un lettore di schermo
  const title = box.querySelector('h3');
  if (title) {
    if (!title.id) title.id = 'dlg-t' + ++MODAL_SEQ;
    title.setAttribute('aria-level', '2'); // sotto il titolo della pagina, senza saltare un livello
    box.setAttribute('aria-labelledby', title.id);
  } else if (label) box.setAttribute('aria-label', label);
  const scrim = h(
    'div',
    {
      class: 'scrim',
      onmousedown: e => {
        if (e.target === scrim) close();
      },
    },
    box,
  );
  const isTop = () => [...document.querySelectorAll('.scrim:not(.busy)')].pop() === scrim;
  const focusables = () =>
    [
      ...box.querySelectorAll(
        'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])',
      ),
    ].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  // Esc chiude solo la finestra in primo piano (l'anteprima sopra la finestra del risultato); Tab resta dentro
  const key = e => {
    if (!isTop()) return;
    if (e.key === 'Escape') {
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) {
      e.preventDefault();
      box.focus();
      return;
    }
    const first = f[0],
      last = f[f.length - 1],
      cur = document.activeElement;
    if (!box.contains(cur)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && (cur === first || cur === box)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && cur === last) {
      e.preventDefault();
      first.focus();
    }
  };
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    OPEN_MODALS.delete(close);
    scrim.remove();
    document.removeEventListener('keydown', key);
    behind.forEach(x => {
      x.inert = false;
      x.removeAttribute('aria-hidden');
    });
    onClose?.();
    // il fuoco torna dov'era (se quel punto esiste ancora e nessun'altra finestra l'ha preso)
    const free = () => !document.activeElement || document.activeElement === document.body;
    if (back && back.isConnected && typeof back.focus === 'function' && free()) {
      try {
        back.focus({ preventScroll: true });
      } catch {}
    }
    // lo strumento si riapre dopo la chiusura (nuova versione): si aspetta che ci sia e si torna sul suo pulsante principale
    // (per un secondo e mezzo: lo strumento può ridisegnarsi più volte mentre carica la versione nuova)
    {
      let n = 0;
      const tick = () => {
        if (OPEN_MODALS.size || ++n > 15) return;
        const ae = document.activeElement;
        if (!ae || ae === document.body || !ae.isConnected) {
          const t = [...document.querySelectorAll('.tool .btn-run')].filter(x => x.offsetParent).pop() || document.querySelector('#main h1');
          if (t) {
            if (t.tagName === 'H1') t.tabIndex = -1;
            try {
              t.focus({ preventScroll: true });
            } catch {}
          }
        }
        setTimeout(tick, 100);
      };
      setTimeout(tick, 60);
    }
  }
  OPEN_MODALS.add(close);
  siApre(close, () => !closed);
  document.addEventListener('keydown', key);
  const behind = [...document.querySelectorAll('.scrim.busy')];
  behind.forEach(x => {
    x.inert = true;
    x.setAttribute('aria-hidden', 'true');
  });
  document.body.append(scrim);
  // il fuoco entra nella finestra: sul campo o sul pulsante principale, altrimenti sulla finestra stessa
  requestAnimationFrame(() => {
    if (closed || box.contains(document.activeElement)) return;
    const t =
      box.querySelector('[data-autofocus]') ||
      box.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([disabled]),textarea:not([readonly])') ||
      box.querySelector('.btn.primary:not([disabled])') ||
      box;
    try {
      t.focus({ preventScroll: true });
    } catch {}
  });
  return { close, box };
}

/* ---------- download & results ---------- */
let _dl = null;
export async function download(data, name, type = 'application/pdf') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (Stato.strumento && typeof Scoperta !== 'undefined')
    try {
      Scoperta.fatto(Stato.strumento);
    } catch {} // un file salvato: strumento usato
  if (IS_ARTIFACT) {
    try {
      if (!_dl) _dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
      if (!_dl) return toast('Il salvataggio dei file non è disponibile in questa visualizzazione', 'error');
      await _dl.save({ filename: name, data: blob });
      toast('File salvato');
    } catch (e) {
      const c = e && e.code;
      if (c === 'declined') return;
      if (c === 'rate_limited') return toast('C’è già una richiesta di salvataggio aperta', 'error');
      toast('Salvataggio non riuscito' + (e && e.message ? ': ' + e.message : ''), 'error');
    }
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- «Stampa», accanto a ogni «Scarica» ----------
   Un file { bytes, name, type } va alla stampante senza scaricarlo (stampa.js arriva la prima volta che serve).
   stampabile dice come: 'pdf', 'img' oppure null (Word, Excel, ZIP… non hanno il pulsante) */
export function stampabile(o) {
  if (!o?.bytes?.length) return null;
  const n = o.name || '',
    t = o.type || '';
  if (/\.pdf$/i.test(n) || t === 'application/pdf') return 'pdf';
  if (/\.(png|jpe?g|webp|gif|svg)$/i.test(n) || /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(t)) return 'img';
  return null;
}
// anche più file insieme (un elenco): uno dietro l'altro, con un solo invio alla stampante
export const stampa = o =>
  carica('stampaFile').then(
    ({ stampaFile }) => stampaFile(o),
    e => Errors.show(e),
  );
export async function copyText(text, fallbackEl) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Testo copiato negli appunti');
  } catch {
    if (fallbackEl) {
      fallbackEl.focus();
      fallbackEl.select?.();
    }
    toast('Seleziona il testo e copialo dal menu', 'error');
  }
}
// lo stato del programma condiviso tra i file (un solo oggetto: ogni file legge e cambia gli stessi campi)
//   gen: cresce a ogni cambio di pagina, così il lavoro di uno strumento lasciato non scrive su quello nuovo
//   strumento, soggetto: lo strumento aperto e ciò su cui lavora; input: i suoi file (registro, errori, stime)
//   passaIngresso: l'indirizzo con cui si è arrivati a «Invia file» (QR dello studio, rete); navHandler: ciò che si fa quando cambia l'indirizzo (hashchange, popstate)
export const Stato = { gen: 0, strumento: null, soggetto: '', input: [], passaIngresso: '', navHandler: null, disegno: null };
// i file dati allo strumento che non si sono potuti aprire: il risultato li dice, anche se l'avviso è già passato
export const saltati = () => (Stato.input.saltati ||= []);
export function saltato(nome, ridato = false) {
  const s = saltati(),
    i = s.indexOf(nome);
  if (ridato ? i >= 0 : i < 0) ridato ? s.splice(i, 1) : s.push(nome);
}
export function showResult(outputs, opts = {}) {
  if (!opts._fromJob && typeof Activity !== 'undefined')
    try {
      Activity.result(outputs, opts);
    } catch (e) {
      console.warn(e);
    }
  // lavoro finito in secondo piano: il risultato aspetta nel pannello «Lavori» (salvo l'applicazione automatica del documento attivo)
  const J = Jobs.running;
  opts.saltati ??= (J || Stato.input).saltati;
  if (J && J.bg && !Jobs.light && !opts._fromJob && !(J.gen === Stato.gen && typeof Flow !== 'undefined' && Flow.isCapturing && Flow.isCapturing())) {
    J.result = { outputs, opts };
    return;
  }
  // la finestra del risultato (risultato.js) arriva con ogni strumento: qui c'è già; altrimenti si aspetta un attimo
  const R = Moduli.showResultNow;
  if (R) return R(outputs, opts);
  return carica('showResultNow').then(
    m => m.showResultNow(outputs, opts),
    e => Errors.show(e),
  );
}

export async function loadLib(bytes) {
  await librerie('pdflib');
  const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  return d;
}
export async function saveDoc(doc) {
  doc.setProducer('file360');
  doc.setModificationDate(new Date());
  return doc.save({ useObjectStreams: true });
}

const WINANSI_EXTRA = { '−': '-', '‐': '-', '‑': '-', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', '′': "'", '″': '"', 'ﬁ': 'fi', 'ﬂ': 'fl' };
const _fontChars = new WeakMap();
export function pdfSafe(font, s) {
  let cache = _fontChars.get(font);
  if (!cache) {
    cache = { ok: new Set(), bad: new Set() };
    _fontChars.set(font, cache);
  }
  const fk = font?.embedder?.font;
  const has = c => {
    if (fk && typeof fk.hasGlyphForCodePoint === 'function') {
      for (const ch of c) if (!fk.hasGlyphForCodePoint(ch.codePointAt(0))) return false;
      return true;
    }
    font.encodeText(c);
    return true;
  };
  let out = '';
  for (const ch of String(s).replace(/\t/g, '    ')) {
    let c = WINANSI_EXTRA[ch] ?? ch;
    if (c === ' ' || c === '\n') {
      out += c;
      continue;
    }
    if (cache.ok.has(c)) {
      out += c;
      continue;
    }
    if (cache.bad.has(c)) {
      out += '?';
      continue;
    }
    let good = false;
    try {
      good = has(c);
    } catch {
      good = false;
    }
    if (good) {
      cache.ok.add(c);
      out += c;
      continue;
    }
    const n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let g2 = false;
    try {
      g2 = n && has(n);
    } catch {}
    if (g2) out += n;
    else {
      cache.bad.add(c);
      out += '?';
    }
  }
  return out;
}

/* ---------- rendering ---------- */
const thumbQueue = [];
let thumbBusy = false;
async function pumpThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  while (thumbQueue.length) {
    const job = thumbQueue.shift();
    try {
      await job();
    } catch (e) {
      console.warn(e);
    }
  }
  thumbBusy = false;
}
export const DPR = () => Math.min(window.devicePixelRatio || 1, 2);
async function drawThumb(pdfjs, pageNo, canvas, maxW = 150, maxH = 180, extraRot = 0) {
  // documento già chiuso (si è passati a un altro strumento senza cambiare pagina): la miniatura non serve più
  if (pdfjs._transport?.destroyed) return;
  const page = await pdfjs.getPage(pageNo);
  const rot = (page.rotate + extraRot + 360) % 360;
  const v1 = page.getViewport({ scale: 1, rotation: rot });
  const s = Math.min(maxW / v1.width, maxH / v1.height);
  const vp = page.getViewport({ scale: s * DPR(), rotation: rot });
  const c = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  // cambiato strumento a metà: il disegno si ferma e il motore torna subito libero (il PDF resta aperto, è condiviso)
  const disegno = (Stato.disegno = page.render({ canvasContext: ctx, viewport: vp }));
  try {
    await disegno.promise;
  } catch (e) {
    if (e?.name === 'RenderingCancelledException') return;
    throw e;
  } finally {
    Stato.disegno = null;
  }
  canvas.width = c.width;
  canvas.height = c.height;
  canvas.style.width = vp.width / DPR() + 'px';
  canvas.style.height = vp.height / DPR() + 'px';
  canvas.getContext('2d').drawImage(c, 0, 0);
}
// le schede delle pagine fuori vista non si calcolano (content-visibility nello stile): al loro posto un segnaposto alto
// quanto una scheda vera, misurata sulla prima che si vede, così la barra di scorrimento non cambia mentre si scorre
const cardRO = new ResizeObserver(es => {
  for (const e of es) {
    const g = e.target.parentElement,
      hh = Math.round(e.borderBoxSize?.[0]?.blockSize || e.target.offsetHeight);
    if (g && hh > 40) g.style.setProperty('--card-h', hh + 'px');
  }
});
const thumbObs = new IntersectionObserver(
  entries => {
    for (const e of entries)
      if (e.isIntersecting) {
        thumbObs.unobserve(e.target);
        e.target.classList.remove('sk-via');
        const card = e.target.closest('.cards > .card');
        if (card && !card.parentElement._misura) {
          card.parentElement._misura = true;
          cardRO.observe(card);
        }
        e.target._job?.();
      }
  },
  { rootMargin: '400px' },
);
export function lazyThumb(pdfjs, pageNo, canvas, maxW, maxH, extraRot = 0) {
  const gen = Stato.gen;
  canvas._job = () => {
    thumbQueue.push(async () => {
      if (gen !== Stato.gen) return;
      await drawThumb(pdfjs, pageNo, canvas, maxW, maxH, extraRot);
    });
    pumpThumbs();
  };
  // lo scintillio d'attesa solo sulle miniature vicine allo schermo: centinaia di animazioni fuori vista costringono il
  // browser a ricalcolare lo stile di tutta la pagina a ogni fotogramma (Ruota/Organizza su 300 pagine: secondi di blocco)
  canvas.classList.add('sk-via');
  requestAnimationFrame(() => thumbObs.observe(canvas));
  return canvas;
}
/* Render a page to a canvas at a given DPI (rotation applied), capped in pixels */
export async function renderPageCanvas(pdfjs, pageNo, dpi, { maxPixels = MAX_CANVAS_PX, gray = false, big = false } = {}) {
  // «big»: esportazione ad alta risoluzione sul computer (il limite stretto resta per i telefoni)
  maxPixels = Math.min(maxPixels, big && !IS_TOUCH ? 80e6 : MAX_CANVAS_PX);
  const page = await pdfjs.getPage(pageNo);
  const v1 = page.getViewport({ scale: 1 });
  let scale = dpi / 72;
  const px = v1.width * v1.height * scale * scale;
  if (px > maxPixels) scale *= Math.sqrt(maxPixels / px);
  const vp = page.getViewport({ scale });
  const c = h('canvas', { width: Math.max(1, Math.round(vp.width)), height: Math.max(1, Math.round(vp.height)) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  if (gray) {
    const d = ctx.getImageData(0, 0, c.width, c.height),
      a = d.data;
    for (let i = 0; i < a.length; i += 4) {
      const y = a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114;
      a[i] = a[i + 1] = a[i + 2] = y;
    }
    ctx.putImageData(d, 0, 0);
  }
  page.cleanup();
  return { canvas: c, scale: c.width / v1.width, w: v1.width, h: v1.height };
}

export function iconBtn(icon, title, onclick, cls = 'icon-btn') {
  return h('button', { class: cls, title, 'aria-label': title, onclick }, ic(icon, 18));
}

export function seg(options, value, onChange) {
  const el = h('div', { class: 'seg' });
  const draw = () =>
    el.replaceChildren(
      ...options.map(([v, l]) =>
        h(
          'button',
          {
            class: v === value ? 'on' : '',
            onclick: () => {
              value = v;
              draw();
              onChange(v);
            },
          },
          l,
        ),
      ),
    );
  draw();
  return el;
}
export function checkbox(label, checked, onChange, sub) {
  const inp = h('input', { type: 'checkbox', checked: !!checked, onchange: () => onChange(inp.checked) });
  return h('label', { class: 'check' }, inp, h('span', {}, label, sub ? h('div', { class: 'muted small' }, sub) : null));
}
/* aiuti a richiesta: le spiegazioni sotto le opzioni (testo grigio) restano nella pagina ma si aprono con «?» accanto al
   titolo della sezione; i messaggi di stato (.hint: cosa è stato trovato, cosa manca) restano sempre visibili.
   Chi preferisce vederle sempre le lascia aperte: la scelta si ricorda su questo dispositivo. */
export const HelpOnDemand = (() => {
  const KEY = 'file360.help.open';
  let always = false;
  try {
    always = localStorage.getItem(KEY) === '1';
  } catch {}
  const nWords = e => (e.textContent || '').trim().split(/\s+/).filter(Boolean).length;
  let seq = 0;
  function enhance(root) {
    for (const sec of root.querySelectorAll('.sec:not([data-help])')) {
      const t = [...sec.querySelectorAll('.muted.small, .muted')].filter(
        e => !e.closest('button, .seg, .hint, .help-t') && !e.querySelector('input, select, button, textarea') && nWords(e) >= 6,
      );
      sec.dataset.help = t.length ? '1' : '0';
      if (!t.length) continue;
      t.forEach(e => {
        e.classList.add('help-t');
        if (!e.id) e.id = 'help-' + ++seq;
      });
      const title = sec.querySelector(':scope > .sec-t')?.textContent.trim();
      const btn = h(
        'button',
        {
          type: 'button',
          class: 'help-btn',
          'aria-expanded': String(always),
          'aria-controls': t.map(e => e.id).join(' '),
          title: 'Spiegazione',
          'aria-label': title ? `Spiegazione: ${title}` : 'Mostra la spiegazione',
        },
        '?',
      );
      btn.onclick = () => {
        const on = !sec.classList.contains('help-on');
        sec.classList.toggle('help-on', on);
        btn.setAttribute('aria-expanded', String(on));
        // aperte tre volte di seguito: si vede che servono, restano aperte da qui in avanti (si richiudono con un clic)
        if (on && ++opened >= 3 && !always) {
          always = true;
          try {
            localStorage.setItem(KEY, '1');
          } catch {}
        }
      };
      if (always) sec.classList.add('help-on');
      const head = sec.querySelector(':scope > .sec-t');
      if (head) head.append(btn);
      else sec.prepend(h('div', { class: 'sec-t sec-t-help' }, btn));
    }
  }
  let opened = 0;
  function watch(root) {
    enhance(root);
    let raf = 0;
    new MutationObserver(() => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (root.isConnected) enhance(root);
        });
    }).observe(root, { childList: true, subtree: true });
  }
  return { enhance, watch };
})();

/* file360 · la finestra del risultato (scarica, anteprima, nomi dal contenuto, manda al telefono o a un collega): arriva con ogni strumento */
export function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Immagine non leggibile'));
    i.src = src;
  });
}
