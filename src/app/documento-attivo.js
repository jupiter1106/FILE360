import { Moduli, Stato, carica, isImage } from './avvio.js';
import {
  bar,
  downloadCurrent,
  pageAction,
  pageMenu,
  printCurrent,
  quickToast,
  reloader,
  resume,
  showHistory,
  takeWantPage,
  vediPagina,
} from './documento-attivo/barra.js';
import { continua, nextChips, resultNote } from './documento-attivo/continua.js';
import { compatibili, homeAddFn, homePanel, suggest } from './documento-attivo/home.js';
import {
  applyPending,
  beforeRoute,
  closeDoc,
  concludi,
  confirmReplace,
  countPages,
  cur,
  daCambiare,
  dirty,
  draft,
  end,
  exportSession,
  fatto,
  fileAperto,
  firma,
  go,
  importSession,
  loaded,
  markClean,
  mettiSu,
  nomeFile,
  numero,
  onChange,
  onOpen,
  onResult,
  pagineOra,
  pila,
  preloadFor,
  push,
  riapri,
  rinominaTutte,
  ripresa,
  sessionFiles,
  sessione,
  siCambia,
  statoOra,
  suAltro,
  trackTool,
  vicino,
} from './documento-attivo/versioni.js';
import { Errors } from './errori.js';
import { IS_SITE, h } from './fondamenta.js';
import { JSZip, librerie, tieniAperti } from './librerie.js';
import { TOOLS } from './strumenti-elenco.js';

/* Anteprima di un risultato prima di scaricarlo — la facciata: «si può vedere?» si sa subito dall'estensione,
   il visore (PreviewCorpo, in anteprima.js) arriva al primo clic su «Anteprima» */
export const Preview = (() => {
  const ext = n => (String(n).match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  const KIND = {
    pdf: 'pdf',
    png: 'img',
    jpg: 'img',
    jpeg: 'img',
    webp: 'img',
    gif: 'img',
    bmp: 'img',
    svg: 'img',
    docx: 'docx',
    pptx: 'pptx',
    xlsx: 'xlsx',
    csv: 'csv',
    txt: 'text',
    xml: 'text',
    json: 'text',
    html: 'text',
    htm: 'text',
    md: 'text',
    zip: 'zip',
  };
  const kindOf = name => KIND[ext(name)] || null;
  const can = o => !!(o && o.bytes && kindOf(o.name));
  const open = o =>
    carica('PreviewCorpo').then(
      m => m.PreviewCorpo.open(o),
      e => Errors.show(e),
    );
  return { open, can, kindOf, ext };
})();

/* =====================================================================
   Spazi pubblicitari e contatore pubblico (solo nel sito pubblicato)

   Spazi:  home        banner orizzontale dopo gli strumenti (728×90, telefono 320×100)
           tool-info   banner tra le domande frequenti e «Altri strumenti» delle pagine strumento
           tool-side   rettangolo 300×250 sotto l'animazione, accanto al riquadro (schermi ≥ 1200 px)
           result      scheda sponsor in fondo alla finestra «Il tuo file è pronto»
   Regole: mai durante il lavoro, mai tra il titolo e il riquadro di caricamento, sempre con l'etichetta,
           spazio riservato (la pagina non salta), niente che somigli a un pulsante «Scarica».
   Configurazione (window.OFFICINA_ADS, scritta da build_site.py leggendo site.config.json):
     mode: 'off' | 'sponsor' | 'adsense'  ·  sponsors: [{ where, tools, title, text, cta, url, logo }]
     adsense: { client: 'ca-pub-…', slots: { home, 'tool-info', 'tool-side' } }
   Con ?anteprima-pubblicita nell'indirizzo gli spazi si vedono vuoti, con le misure, per provarli.
   ===================================================================== */
export const Ads = (() => {
  const C = window.OFFICINA_ADS || { mode: 'off' };
  let preview = false;
  try {
    preview = /[?&]anteprima-pubblicita\b/.test(location.search) || sessionStorage.getItem('officina-ads-preview') === '1';
    if (preview) sessionStorage.setItem('officina-ads-preview', '1');
  } catch {}
  const mode = preview ? 'preview' : C.mode || 'off';
  const FORMAT = { home: 'lb', 'tool-info': 'lb', 'tool-side': 'rect', result: 'native' };
  const on = where => IS_SITE && mode !== 'off' && FORMAT[where] && !(where === 'tool-side' && innerWidth < 1200);
  // spenti (il caso normale) non costano nulla; accesi, il resto (AdsCorpo, in pubblicita.js) arriva subito in sottofondo
  const corpo = () => carica('AdsCorpo').then(m => m.AdsCorpo);
  if (IS_SITE && mode !== 'off') setTimeout(() => corpo().catch(() => {}), 0);
  function slot(where, tool = null) {
    if (!on(where)) return null;
    const A = Moduli.AdsCorpo;
    if (A) return A.slot(where, tool);
    // il corpo non è ancora arrivato: lo spazio si riserva e si riempie appena c'è
    const posto = h('div', { class: 'ad-attesa' });
    corpo().then(
      A => {
        const el = A.slot(where, tool);
        if (el) posto.replaceWith(el);
        else posto.remove();
      },
      () => posto.remove(),
    );
    return posto;
  }
  const consentLink = () =>
    mode === 'adsense'
      ? h(
          'a',
          {
            href: '#',
            onclick: e => {
              e.preventDefault();
              corpo().then(A => A.consenso());
            },
          },
          'Preferenze cookie',
        )
      : null;
  return { slot, consentLink, mode: () => mode, C, FORMAT, on };
})();

/* ---------- contatore pubblico: quanti documenti sono stati elaborati dal lancio ----------
   Il sito invia solo un numero (quanti file sono stati aperti), mai nomi o contenuti.
   Configurazione: window.OFFICINA_COUNTER = { url: '/api/contatore', min: 500 } */
export const Counter = (() => {
  const C = window.OFFICINA_COUNTER || null;
  const enabled = () => IS_SITE && C && C.url;
  let pending = 0,
    timer = null,
    cache = null,
    shownAt = 0;
  function add(n = 1) {
    if (!enabled() || !(n > 0)) return;
    pending += Math.min(50, n);
    clearTimeout(timer);
    timer = setTimeout(flush, 1500);
  }
  function flush() {
    if (!pending) return;
    const k = pending;
    pending = 0;
    const body = JSON.stringify({ k });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(C.url, new Blob([body], { type: 'application/json' }))) return;
    } catch {}
    fetch(C.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
  addEventListener('pagehide', flush);
  async function value() {
    if (cache && Date.now() - cache.t < 60000) return cache.n;
    const r = await fetch(C.url, { cache: 'no-store' });
    if (!r.ok) throw new Error('contatore');
    const j = await r.json();
    cache = { n: +j.n || 0, t: Date.now() };
    return cache.n;
  }
  // piccolo avviso in basso nella home: «12.345 documenti elaborati dal lancio»
  async function show() {
    if (!enabled()) return;
    const gen = Stato.gen;
    let n;
    try {
      n = await value();
    } catch {
      return;
    }
    if (gen !== Stato.gen || Stato.strumento || n < (C.min ?? 500) || document.querySelector('.counter-pop')) return;
    const num = h('b', {}, '0');
    const el = h(
      'div',
      { class: 'counter-pop', role: 'status', title: 'Conteggio anonimo: viene contato solo il numero di documenti aperti, mai il loro contenuto.' },
      h('i', { class: 'counter-dot' }),
      h('span', {}, num, ' documenti elaborati dal lancio'),
    );
    const fmt = v => Math.round(v).toLocaleString('it-IT');
    const hero = document.querySelector('.home .hero');
    if (!hero) return;
    hero.append(el);
    requestAnimationFrame(() => el.classList.add('in'));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      num.textContent = fmt(n);
      return;
    }
    const t0 = performance.now(),
      from = n * 0.985,
      D = 900;
    const stepFn = t => {
      const k = Math.min(1, (t - t0) / D),
        e = 1 - Math.pow(1 - k, 3);
      num.textContent = fmt(from + (n - from) * e);
      if (k < 1 && el.isConnected) requestAnimationFrame(stepFn);
    };
    setTimeout(() => requestAnimationFrame(stepFn), 350);
    shownAt = Date.now();
  }
  // ogni file conta una volta sola (anche se passa dalla home a uno strumento)
  function files(list) {
    let n = 0;
    for (const f of list || []) {
      if (f && typeof f === 'object' && !f._counted) {
        try {
          f._counted = true;
        } catch {}
        n++;
      }
    }
    add(n);
  }
  return { add, files, show, flush };
})();

/* =====================================================================
   Flow — il «documento attivo».
   Carichi un file (dalla home o da uno strumento) e resta aperto mentre passi da uno
   strumento all'altro, uno alla volta: modifichi il testo, poi ruoti una pagina, oscuri
   un dato, aggiungi una pagina bianca… Al cambio di strumento le modifiche fatte vengono
   applicate da sole e diventano una nuova versione (con cronologia per tornare indietro).
   ===================================================================== */
// strumenti che lavorano sul documento PDF attivo (nell'ordine della barra e della home)
export const BAR = [
  ['Modifica', ['modifica', 'moduli', 'oscura', 'numeri']],
  ['Pagine', ['ordina', 'ruota', 'unisci', 'dividi']],
  ['Converti', ['word', 'excel', 'ocr', 'pdfa', 'comprimi']],
];
const DOC_TOOLS = new Set(BAR.flatMap(g => g[1]).concat(['firme']));
// strumenti il cui PDF prodotto è il documento stesso, modificato (diventa una nuova versione)
export const EDITS = new Set([
  'modifica',
  'moduli',
  'oscura',
  'numeri',
  'filigrana',
  'ordina',
  'ruota',
  'unisci',
  'ocr',
  'pdfa',
  'comprimi',
  'immagini',
  'impagina',
  'migliora',
  'annota',
]);
// strumenti di ritocco: dopo l'applicazione basta un avviso (niente finestra che blocca)
export const QUICK = new Set(['modifica', 'moduli', 'oscura', 'numeri', 'ordina', 'ruota', 'annota']);
export const VLABEL = {
  modifica: 'Testo modificato',
  moduli: 'Modulo compilabile',
  oscura: 'Dati oscurati',
  numeri: 'Numerazione aggiunta',
  filigrana: 'Filigrana aggiunta',
  ordina: 'Pagine organizzate',
  ruota: 'Pagine ruotate',
  unisci: 'PDF uniti',
  ocr: 'Testo riconosciuto (OCR)',
  pdfa: 'Convertito in PDF/A',
  comprimi: 'Compresso',
  immagini: 'Creato da immagini',
  impagina: 'Impaginato',
  migliora: 'Pagine migliorate',
  annota: 'Commenti aggiunti',
};
export const MAX_VERSIONS = 30;
export const attivo = {
  affianco: null, // il documento affiancato in Pagine (come S)
  S: null, // { versions: [{ bytes, name, label, tool, at, pages }], cur }
  WB: [], // file caricati in home e non ancora aperti (più file, o file non PDF)
  track: null, // { sig, base } dello strumento aperto
  capture: null, // applicazione automatica in corso: { resolve }
  openGen: 0,
  fromSession: false,
  applying: null,
  going: false,
  wantPage: null, // pagina da mostrare alla riapertura (dopo un'azione rapida)
  skipGuard: false,
  // il primo risultato nella pagina di uno strumento si vede nella finestra di sempre (stampa, confronto, passi dopo);
  // i successivi, come dalla home, diventano versioni senza finestra
  finestra: false,
};

// lo stesso stato con un nome solo suo, per i moduli fuori dalla famiglia (il nome «attivo» c'è anche in rete.js)
export const docAttivo = attivo;
export const listeners = new Set();
export const changed = () => {
  const v = attivo.S?.versions[attivo.S.cur];
  tieniAperti(v ? [v.bytes, v.testo] : []);
  listeners.forEach(f => {
    try {
      f();
    } catch {}
  });
};

export const kindOf = f => {
  if (f._kind) return f._kind;
  const n = (f.name || '').toLowerCase();
  if (/^[a-z]{2}[a-z0-9]{8,28}_[a-z0-9]{1,5}\.xml(\.p7m)?$/.test(n) && !/_(mt|rc|ns|mc|ne|dt|at|ec|se)_\d+\.xml$/.test(n)) return 'fattura';
  if (/\.(xbrl|xml)(\.p7m)?$/.test(n)) return 'xbrl';
  if (/\.(rcc|rel)(\.p7m)?$/.test(n) || /\.(p12|pfx|ks)$/.test(n)) return 'rcc';
  if (/\.pdf$/.test(n) || f.type === 'application/pdf') return 'pdf';
  if (/\.(p7m|tsd|m7m)$/.test(n)) return 'p7m';
  if (isImage(f)) return 'img';
  if (/\.zip$/.test(n)) return 'zip';
  if (/\.(docx|xlsx|xlsm|pptx|md|markdown|csv|html?|txt)$/.test(n)) return 'office';
  return 'other';
};
/* fatture elettroniche: si riconoscono dal contenuto (XML, P7M, ZIP del cassetto fiscale) */
export async function sniff(f) {
  const n = (f.name || '').toLowerCase();
  try {
    if (/\.(xml|p7m)$/.test(n) && f.size < 60e6) {
      const head = new TextDecoder('latin1').decode(new Uint8Array(await f.slice(0, 1 << 20).arrayBuffer()));
      if (/FatturaElettronica(Semplificata)?[\s>]/.test(head)) f._kind = 'fattura';
      else if (/xbrl/i.test(head)) f._kind = 'xbrl';
    } else if (/\.zip$/.test(n) && f.size < 2e9) {
      // basta l'indice in fondo all'archivio (anche per ZIP di centinaia di MB); se non si legge, si apre tutto
      let names = await carica('zipNames')
        .then(m => m.zipNames(f))
        .catch(() => null);
      if (
        !names &&
        f.size < 300e6 &&
        (await librerie('jszip').then(
          () => true,
          () => false,
        ))
      )
        names = Object.keys((await JSZip.loadAsync(await f.arrayBuffer())).files);
      names ||= [];
      if (names.some(x => /(^|\/)[A-Za-z]{2}[A-Za-z0-9]{8,28}_[A-Za-z0-9]{1,5}\.xml(\.p7m)?$/i.test(x))) f._kind = 'fattura';
    }
  } catch (e) {
    /* si resta al nome */
  }
}
export const KIND_LABEL = {
  fattura: 'Fattura elettronica',
  pdf: 'PDF',
  img: 'Immagine',
  xbrl: 'Bilancio XBRL',
  rcc: 'Ricevuta Entratel',
  p7m: 'File firmato',
  zip: 'Archivio ZIP',
  other: 'File',
};
export const KIND_COLOR = {
  fattura: '#0B7285',
  pdf: '#E0453A',
  img: '#DB2777',
  xbrl: '#4F46E5',
  rcc: '#B45309',
  p7m: '#0F766E',
  zip: '#475467',
  other: '#6F727C',
};
export const takesPdf = id => TOOLS[id] && TOOLS[id].pdfIn !== false && !['xbrl', 'ricevute', 'fatture'].includes(id);

// la versione prima dell'ultima (per confrontare il risultato con il documento di partenza)
const prevBytes = () => cur()?.padre?.bytes || null;
function setWorkbench(files) {
  attivo.WB = [...files];
  changed();
}

export const Flow = {
  homeAdd: f => (homeAddFn ? homeAddFn(f) : null),
  setWorkbench,
  showHistory: () => attivo.S && showHistory(),
  resumeVersion: i => attivo.S && resume(i),
  pila,
  vicino,
  mettiSu,
  nomeFile,
  rinominaTutte,
  numero,
  countPages,
  riapri,
  ripresa,
  daCambiare,
  siCambia,
  statoOra,
  fatto,
  exportSession,
  importSession,
  draft,
  onChange,
  prevBytes,
  isCapturing: () => !!attivo.capture,
  homePanel,
  compatibili,
  onOpen,
  trackTool,
  dirty,
  firma,
  pagineOra,
  markClean,
  onResult,
  go,
  beforeRoute,
  preloadFor,
  loaded,
  bar,
  resultNote,
  nextChips,
  continua,
  quickToast,
  reloader,
  downloadCurrent,
  printCurrent,
  takesPdf,
  kindOf,
  suggest,
  confirmReplace,
  closeDoc,
  concludi,
  sessione,
  suAltro,
  pageAction,
  pageMenu,
  vediPagina,
  push,
  fileAperto,
  sessionFiles,
  current: () => cur(),
  takeWantPage,
  applyPending,
  close: () => {
    end();
    attivo.WB = [];
  },
  active: () => !!attivo.S,
  // il documento aperto si lavora sempre nello spazio di lavoro (menu degli strumenti a lato, spazio-lavoro.js)
  inSpazio: () => !!attivo.S,
  primaFinestra: () => {
    const f = attivo.finestra;
    attivo.finestra = false;
    return f;
  },
  state: () =>
    attivo.S && {
      n: attivo.S.versions.length,
      cur: attivo.S.cur,
      // dove portano «Annulla» e «Ripeti» (-1: da nessuna parte)
      prima: attivo.S.versions.indexOf(vicino(-1)),
      dopo: attivo.S.versions.indexOf(vicino(1)),
      labels: attivo.S.versions.map(v => v.label),
      tools: attivo.S.versions.map(v => v.tool),
      name: cur()?.name,
    },
};

/* =====================================================================
   Ricette: le tue sequenze di passaggi, salvate e rieseguibili con un clic.
   Esempio «Chiusura mensile»: comprimi le fatture, uniscile in un PDF, aggiungi la dicitura della marca da bollo. Si lanciano su file scelti o su una cartella (che si ricorda: il mese dopo basta un clic) e
   i risultati si scaricano, finiscono nella stessa cartella o sul cloud.
   ===================================================================== */
// «Conta parole» sul documento aperto: il codice del conteggio (servizi per professione) arriva quando serve
export function contaParole(d) {
  return carica('quickCount').then(
    ({ quickCount }) => quickCount(d.bytes, d.name),
    e => Errors.show(e),
  );
}
