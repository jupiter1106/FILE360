import { IS_TOUCH } from './fondamenta.js';
/* file360 · Librerie esterne
   Le librerie (dipendenze npm in package.json: pdf-lib, pdf.js, JSZip, Tesseract, pako, fontkit, node-forge, UTIF, heic2any)
   e i dati grandi (lessico italiano dell'OCR, caratteri del marchio) non partono con la home: build.py li mette in blocchi
   che il browser non esegue (nel file unico compressi dentro la pagina, sul sito file a parte, scaricati nei momenti liberi).
   L'unica porta è await librerie('pdflib', …): scarica senza mai fermare la pagina, esegue una volta sola e da quel momento
   i nomi importati da qui (PDFLib, PDFDocument, rgb…, JSZip, Tesseract…) valgono. Prima sono segnaposto: se un percorso
   li usasse senza averli chiesti, il lavoro si ferma con un messaggio chiaro (e la libreria comincia ad arrivare) invece
   di rompersi in modo oscuro o di bloccare la pagina con una lettura sincrona. */
const NON_PRONTA = 'Un componente necessario non era ancora pronto: riprova tra un istante.';
const segnaposto = lib =>
  new Proxy(function () {}, {
    get(t, k) {
      if (k === 'then' || typeof k === 'symbol') return undefined;
      throw nonPronta(lib, k);
    },
    apply() {
      throw nonPronta(lib);
    },
    construct() {
      throw nonPronta(lib);
    },
  });
function nonPronta(lib, k) {
  librerie(lib).catch(() => {});
  const e = new Error(NON_PRONTA);
  e.libreria = lib;
  console.error(`file360: libreria «${lib}» usata prima di librerie('${lib}')` + (k ? ` (${String(k)})` : ''));
  return e;
}
// pdf-lib: i nomi che il programma usa senza il prefisso PDFLib
const NOMI_PDFLIB = [
  'PDFDocument',
  'StandardFonts',
  'rgb',
  'degrees',
  'BlendMode',
  'LineCapStyle',
  'pushGraphicsState',
  'popGraphicsState',
  'beginText',
  'endText',
  'setFontAndSize',
  'showText',
  'setTextRenderingMode',
  'TextRenderingMode',
  'rotateAndSkewTextDegreesAndTranslate',
  'setCharacterSqueeze',
];
export let PDFLib = segnaposto('pdflib'),
  PDFDocument = PDFLib,
  StandardFonts = PDFLib,
  rgb = PDFLib,
  degrees = PDFLib,
  BlendMode = PDFLib,
  LineCapStyle = PDFLib,
  pushGraphicsState = PDFLib,
  popGraphicsState = PDFLib,
  beginText = PDFLib,
  endText = PDFLib,
  setFontAndSize = PDFLib,
  showText = PDFLib,
  setTextRenderingMode = PDFLib,
  TextRenderingMode = PDFLib,
  rotateAndSkewTextDegreesAndTranslate = PDFLib,
  setCharacterSqueeze = PDFLib;
export let pdfjsLib = segnaposto('pdfjs'),
  JSZip = segnaposto('jszip'),
  Tesseract = segnaposto('tesseract'),
  pako = segnaposto('pako'),
  fontkit = segnaposto('fontkit'),
  forge = segnaposto('forge'),
  UTIF = segnaposto('utif'),
  heic2any = segnaposto('heic'),
  LEXICON_IT = segnaposto('lexicon'),
  PAROLE_IT = segnaposto('parole'),
  BRAND_TTF = segnaposto('brandttf');
/* pdf-lib si ferma ogni tanti oggetti per lasciar respirare la pagina, e ogni pausa costa almeno 4 ms: con i suoi valori (100
   in lettura, 50 in scrittura) su un documento di 300 pagine le pause durano più del lavoro. Così ne restano poche */
function menoPause(D) {
  const { load, create } = D;
  const svelto = d => Object.assign(d, { save: o => D.prototype.save.call(d, { objectsPerTick: 1000, ...o }) });
  D.load = async (b, o) => svelto(await load.call(D, b, { parseSpeed: 1500, ...o }));
  D.create = async o => svelto(await create.call(D, o));
}
// dove ogni libreria lascia i suoi nomi quando si esegue (i suoi script li mettono su window), e come diventano i nomi di qui
const PRENDI = {
  pdflib: () => {
    PDFLib = window.PDFLib;
    menoPause(PDFLib.PDFDocument);
    [
      PDFDocument,
      StandardFonts,
      rgb,
      degrees,
      BlendMode,
      LineCapStyle,
      pushGraphicsState,
      popGraphicsState,
      beginText,
      endText,
      setFontAndSize,
      showText,
      setTextRenderingMode,
      TextRenderingMode,
      rotateAndSkewTextDegreesAndTranslate,
      setCharacterSqueeze,
    ] = NOMI_PDFLIB.map(n => PDFLib[n]);
  },
  pdfjs: () => {
    pdfjsLib = window.pdfjsLib;
  },
  jszip: () => {
    JSZip = window.JSZip;
  },
  tesseract: () => {
    Tesseract = window.Tesseract;
  },
  pako: () => {
    pako = window.pako;
  },
  fontkit: () => {
    fontkit = window.fontkit;
  },
  forge: () => {
    forge = window.forge;
  },
  utif: () => {
    UTIF = window.UTIF;
  },
  heic: () => {
    heic2any = window.heic2any;
  },
  lexicon: () => {
    LEXICON_IT = window.LEXICON_IT;
  },
  parole: () => {
    PAROLE_IT = window.PAROLE_IT;
  },
  brandttf: () => {
    BRAND_TTF = window.BRAND_TTF;
  },
};
const GLOBALE = {
  pdflib: 'PDFLib',
  pdfjs: 'pdfjsLib',
  jszip: 'JSZip',
  tesseract: 'Tesseract',
  pako: 'pako',
  fontkit: 'fontkit',
  forge: 'forge',
  utif: 'UTIF',
  heic: 'heic2any',
  lexicon: 'LEXICON_IT',
  parole: 'PAROLE_IT',
  brandttf: 'BRAND_TTF',
};
// UTIF cerca pako mentre si carica
const PRIMA_DI = { utif: ['pako'], lexicon: ['pako'] };
// pronte prima che uno strumento parta (openTool): pdf-lib (scrivere PDF), JSZip (ZIP e Office), pako (flussi compressi)
export const LIBRERIE_DEGLI_STRUMENTI = ['pdflib', 'jszip', 'pako'];
const _pronte = {},
  _fatte = new Set();
// pako nel file unico parte con la pagina (serve al caricatore dei moduli dove manca DecompressionStream)
if (window.pako) {
  PRENDI.pako();
  _fatte.add('pako');
}
// risolve con la libreria (un nome) o con l'elenco delle librerie (più nomi): const JSZip = await librerie('jszip')
export function librerie(...nomi) {
  return Promise.all(nomi.map(prepara)).then(() => (nomi.length === 1 ? window[GLOBALE[nomi[0]]] : nomi.map(n => window[GLOBALE[n]])));
}
// già eseguita: i suoi nomi valgono subito
export const pronte = (...nomi) => nomi.every(n => _fatte.has(n));
// questa versione del programma la contiene (nel file unico e sul sito sì, sempre; serve a chi ha un ripiego senza)
export const disponibile = lib => _fatte.has(lib) || !!(Blocchi.el(lib) || inlineLib(lib) || window.OFFICINA_LIBS?.[lib] || window[GLOBALE[lib]]);
function prepara(lib) {
  if (!PRENDI[lib]) return Promise.reject(new Error(`librerie: «${lib}» sconosciuta`));
  return (_pronte[lib] ||= (async () => {
    for (const d of PRIMA_DI[lib] || []) await prepara(d);
    if (!window[GLOBALE[lib]]) await esegui(lib);
    if (!window[GLOBALE[lib]]) throw new Error('Impossibile preparare un componente necessario: ricarica la pagina e riprova.');
    PRENDI[lib]();
    _fatte.add(lib);
    if (lib === 'pdfjs') setupPdfJs();
  })().catch(e => {
    delete _pronte[lib];
    throw e;
  }));
}
// il codice di una libreria: blocco rimandato (testa della pagina), blocco compresso (corpo) o file del sito; poi si esegue
async function esegui(lib) {
  const el = Blocchi.el(lib);
  if (el) return Blocchi.esegui(el);
  if (inlineLib(lib)) {
    const code = await inlineText(lib);
    conHeic(lib, () => {
      const s = document.createElement('script');
      s.textContent = code;
      document.head.append(s);
      s.remove();
    });
    return;
  }
  const src = window.OFFICINA_LIBS?.[lib];
  if (src)
    await new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      let fine;
      s.onload = () => {
        fine();
        res();
      };
      s.onerror = () => {
        fine();
        s.remove();
        rej(new Error('Impossibile scaricare un componente necessario: controlla la connessione e riprova.'));
      };
      conHeic(
        lib,
        () =>
          new Promise(r => {
            fine = r;
            document.head.append(s);
          }),
      );
    });
}
// heic2any crea il suo worker mentre si carica: se ne conserva il codice per eseguirlo nella pagina se i worker sono bloccati
function conHeic(lib, fai) {
  if (lib !== 'heic') return fai();
  const C = URL.createObjectURL,
    W = window.Worker;
  URL.createObjectURL = function (b) {
    if (b instanceof Blob && /javascript/.test(b.type)) window.__heicWorkerBlob = b;
    return C.apply(URL, arguments);
  };
  window.Worker = function (u, o) {
    try {
      return new W(u, o);
    } catch (e) {
      return { __broken: true, postMessage() {}, addEventListener() {}, terminate() {} };
    }
  };
  const via = () => {
    URL.createObjectURL = C;
    window.Worker = W;
  };
  let r;
  try {
    r = fai();
  } catch (e) {
    via();
    throw e;
  }
  if (r && r.then) return r.finally(via);
  via();
  return r;
}

/* ---------- blocchi rimandati: <script type="text/x-officina-later" data-lib="…"> (librerie e mappa) ----------
   Il browser non li esegue da sé. Nel file unico sono compressi dentro la pagina e si eseguono dal loro testo; sul sito sono
   file a parte (data-src) e si eseguono come <script src>: la CSP non ha bisogno di un'impronta per ciascuno e il browser
   tiene in cache anche il codice già compilato, così dalla seconda visita la libreria è pronta prima. */
export const Blocchi = {
  el(lib) {
    const el = document.querySelector(`script[type="text/x-officina-later"][data-lib="${lib}"]`);
    return el && !el._fatto ? el : null;
  },
  // esegue un blocco una volta sola (anche se lo chiedono in tanti) senza mai fermare la pagina
  esegui(el) {
    if (!el || el._fatto) return Promise.resolve();
    return (el._p ||= (el.dataset.src ? this._daFile(el) : Promise.resolve().then(() => this._daTesto(el))).then(
      () => this.fatto(el),
      e => {
        el._p = null;
        throw e;
      },
    ));
  },
  // sito: il file del blocco, come script della stessa origine
  _daFile(el) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = el.dataset.src;
      s.async = true;
      s.onload = () => {
        s.remove();
        res();
      };
      s.onerror = () => {
        s.remove();
        rej(new Error('Impossibile scaricare un componente necessario: controlla la connessione e riprova.'));
      };
      document.head.append(s);
    });
  },
  // file unico: il testo del blocco (compresso, a volte in più pezzi)
  _daTesto(el) {
    let code = el.textContent;
    if (el.dataset.gz) {
      const bin = atob(testoAPezzi(el).trim()),
        u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      code = new TextDecoder().decode(pako.ungzip(u));
    }
    const s = document.createElement('script');
    s.textContent = code;
    document.head.append(s);
    s.remove();
  },
  /* un blocco eseguito si segna e si toglie dalla pagina più tardi, insieme agli altri: ogni rimozione faceva ricalcolare lo
     stile di tutta la home (le regole con :has() guardano i figli del corpo pagina). Così il ricalcolo è uno solo. */
  _via: [],
  _tv: 0,
  fatto(el) {
    el._fatto = true;
    this._via.push(el);
    if (el.dataset.parts) document.querySelectorAll(`script[type="text/x-officina-part"][data-of="${el.dataset.pname}"]`).forEach(x => this._via.push(x));
    clearTimeout(this._tv);
    this._tv = setTimeout(() => {
      const L = this._via;
      this._via = [];
      for (const x of L) x.remove();
    }, 1500);
  },
  // sito: a pagina caricata e senza fretta si scaricano le librerie nella cache del browser, senza eseguirle (non la mappa;
  // con «risparmio dati» acceso, solo quando servono). Poi lo <script src> le trova già lì: i file in /assets non scadono.
  prefetch() {
    if (navigator.connection?.saveData) return;
    for (const el of document.querySelectorAll('script[type="text/x-officina-later"][data-src]:not([data-lib="mappa"])'))
      if (!el._fatto && !el._p)
        fetch(el.dataset.src)
          .then(
            r => r.blob(),
            () => {},
          )
          .catch(() => {});
  },
};

/* ---------- librerie compresse dentro la pagina (file unico): si aprono al primo uso ----------
   Nel file sono blocchi gzip in base64 che il browser non esegue all'apertura: la pagina parte molto prima. */
const LAZY_INLINE = {};

// blocchi grandi in pezzi (build.py, a_pezzi): il testo intero è il primo pezzo più i successivi, nell'ordine
export function testoAPezzi(el) {
  return el.dataset.parts
    ? el.textContent + [...document.querySelectorAll(`script[type="text/x-officina-part"][data-of="${el.dataset.pname}"]`)].map(x => x.textContent).join('')
    : el.textContent;
}

function inlineLib(name) {
  return document.getElementById('lazy-' + name);
}

export function inlineText(name) {
  return (LAZY_INLINE[name] ||= (async () => {
    const el = inlineLib(name);
    // sito: i dati pesanti sono file a parte, scaricati la prima volta che servono (poi restano nella memoria del browser)
    if (!el) {
      const u = window.OFFICINA_DATA && window.OFFICINA_DATA[name];
      if (!u) return null;
      const r = await fetch(u);
      if (!r.ok) throw new Error('Impossibile scaricare un componente necessario: controlla la connessione e riprova.');
      return r.text();
    }
    const bin = atob(el.textContent.trim()),
      bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof DecompressionStream !== 'undefined') return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    await librerie('pako');
    return new TextDecoder().decode(pako.ungzip(bytes));
  })());
}

/* ---------- pdf.js ----------
   Il motore che legge e disegna i PDF (370 KB) non serve per mostrare la home: arriva con librerie('pdfjs') (aprire un PDF,
   una miniatura). Sui computer si prepara da solo in un momento libero dopo l'avvio; sui telefoni solo quando serve. */
let _motore = null;
export const PdfJs = {
  pronta: () => librerie('pdfjs'),
  // sta per aprirsi un PDF: insieme alla libreria si chiede il file del motore, che altrimenti partirebbe solo dopo averla eseguita
  // (sul telefono lento 6 secondi più tardi). Il worker poi lo trova nella cache; se manca la rete ci riprova lui
  prepara() {
    if (window.OFFICINA_PDFWORKER && !_fatte.has('pdfjs'))
      _motore ||= fetch(window.OFFICINA_PDFWORKER)
        .then(r => r.blob())
        .catch(() => (_motore = null));
    return PdfJs.pronta();
  },
};

/* The pdf.js engine runs in a background worker (fast); if the browser blocks workers it runs in this page instead. */
let PDFJS_MAIN = (() => {
  const w = window.pdfjsWorker;
  try {
    delete window.pdfjsWorker;
  } catch {
    window.pdfjsWorker = undefined;
  }
  return w;
})();

export let PDF_MAIN_THREAD = false,
  PDF_PORT_READY = null,
  PDF_SHARED_WORKER = null;

// apertura di un PDF con pdf.js, dopo che il suo motore in background è pronto (stessa forma di getDocument: { promise })
// il motore si prepara prima di leggere PDF_PORT_READY: alla prima apertura l'attesa del worker è compresa
export const pdfDocument = src => ({
  promise: PdfJs.prepara()
    .then(() => _motore) // (il worker creato prima che il suo file sia arrivato lo scaricherebbe una seconda volta)
    .then(() => PDF_PORT_READY)
    .then(() => pdfjsLib.getDocument(PDF_SHARED_WORKER && !src.worker ? { ...src, worker: PDF_SHARED_WORKER } : src).promise),
});

/* Il documento aperto si apre una volta sola: Visualizza, il conteggio delle pagine e ogni strumento ricevono lo stesso PDF
   già letto (stessi byte = stesso documento), invece di farlo rileggere da capo al motore, che è uno solo e intanto è
   occupato a disegnare. Ognuno ha la sua copia leggera e la chiude quando vuole; il PDF vero si chiude quando non è più la
   versione aperta (tieniAperti) e nessuno lo usa. Chi se ne dimentica non lo tiene aperto per sempre: vale anche la copia buttata. */
const condivisi = new Map(); // byte → { vero, usi }
let daTenere = new Set();
const lascia = c => {
  c.usi--;
  liberaPdf();
};
const dimenticati = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry(lascia);
function liberaPdf() {
  for (const [bytes, c] of condivisi)
    if (!c.usi && !daTenere.has(bytes)) {
      condivisi.delete(bytes);
      c.vero.then(d => d.destroy()).catch(() => {});
    }
}
export function tieniAperti(bytes) {
  daTenere = new Set(bytes);
  liberaPdf();
}
export async function pdfCondiviso(bytes) {
  let c = condivisi.get(bytes);
  if (!c) {
    condivisi.set(bytes, (c = { usi: 0, vero: pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise }));
    // le prime pagine si chiedono subito, prima dei disegni che occupano il motore: Pagine e gli altri le trovano già lette
    c.vero
      .then(d => {
        for (let i = 1; i <= Math.min(d.numPages, 60); i++) d.getPage(i).catch(() => {});
      })
      .catch(() => {});
  }
  c.usi++;
  let vero;
  try {
    vero = await c.vero;
  } catch (e) {
    if (condivisi.get(bytes) === c) condivisi.delete(bytes);
    throw e;
  }
  let aperto = true;
  const copia = Object.create(vero, {
    destroy: {
      value: async () => {
        if (!aperto) return;
        aperto = false;
        dimenticati?.unregister(copia);
        lascia(c);
      },
    },
  });
  dimenticati?.register(copia, c, copia);
  return copia;
}

function setupPdfJs() {
  // il motore, già pronto nel worker: un solo motore condiviso, passato a ogni documento (chiudere un documento non lo spegne per gli altri)
  const startPort = w => {
    let settled = false;
    return new Promise(res => {
      const done = ok => {
        if (settled) return;
        settled = true;
        if (ok) {
          try {
            PDF_SHARED_WORKER = pdfjsLib.PDFWorker.fromPort({ port: w });
          } catch (e) {
            console.warn(e);
            try {
              w.terminate();
            } catch {}
          }
        } else {
          try {
            w.terminate();
          } catch {}
        }
        res(ok);
      };
      w.addEventListener('message', e => {
        if (e.data && e.data.action === 'ready') done(true);
      });
      w.addEventListener('error', () => done(false));
      setTimeout(() => done(false), 10000);
    });
  };
  try {
    // sito pubblicato: il motore è un file a parte (in cache)
    if (window.OFFICINA_PDFWORKER) pdfjsLib.GlobalWorkerOptions.workerSrc = window.OFFICINA_PDFWORKER;
    else if (inlineLib('pdfworker')) {
      // file unico: il motore è compresso nella pagina; si apre subito, in parallelo al resto
      PDF_PORT_READY = (async () => {
        try {
          const code = await inlineText('pdfworker');
          pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
          await startPort(new Worker(pdfjsLib.GlobalWorkerOptions.workerSrc));
        } catch (e) {
          console.warn('Worker PDF non disponibile', e);
        }
        PDF_PORT_READY = null;
      })();
    } else {
      const code = document.getElementById('pdfjs-worker').textContent;
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      // aperta dal disco (file://) pdf.js considererebbe il motore di un'altra origine e lavorerebbe nella pagina
      if (location.protocol === 'file:' || location.origin === 'null') {
        PDF_PORT_READY = startPort(new Worker(pdfjsLib.GlobalWorkerOptions.workerSrc)).then(() => {
          PDF_PORT_READY = null;
        });
      }
    }
  } catch (e) {
    console.warn('Worker PDF non disponibile', e);
  }
  // ripiego: il motore nella pagina (preso dal blocco compresso solo se serve davvero)
  try {
    Object.defineProperty(pdfjsLib.PDFWorker, '_setupFakeWorkerGlobal', {
      configurable: true,
      get() {
        if (!PDF_MAIN_THREAD) {
          PDF_MAIN_THREAD = true;
          console.info('file360: worker bloccato, elaborazione nella pagina');
        }
        return (async () => {
          if (!PDFJS_MAIN && inlineLib('pdfworker')) {
            const s = document.createElement('script');
            s.textContent = await inlineText('pdfworker');
            document.head.append(s);
            s.remove();
            PDFJS_MAIN = window.pdfjsWorker;
          }
          if (!PDFJS_MAIN?.WorkerMessageHandler) throw new Error('Motore PDF non disponibile');
          return PDFJS_MAIN.WorkerMessageHandler;
        })();
      },
    });
  } catch (e) {
    console.warn(e);
  }
}

// quando il browser è libero si preparano le librerie più usate, così al primo uso sono già pronte
export function warmLibs(id, now = false) {
  // all'avvio (senza strumento) sul computer si prepara solo il motore PDF; il resto quando si apre lo strumento che lo usa
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
  if (!id) {
    if (!IS_TOUCH)
      idle(
        () =>
          librerie('pdfjs').then(
            () => idle(() => librerie('pdflib').catch(() => {}), { timeout: 4000 }),
            () => {},
          ),
        { timeout: 3000 },
      );
    return;
  }
  // prima le librerie di base, che ogni strumento aspetta prima di lavorare il file (vedi begin in openTool), poi le sue
  const want =
    { ocr: ['lexicon'], word: ['parole'], excel: ['lexicon'], estrai: ['lexicon'], confronta: ['lexicon'], modifica: ['fontkit'], moduli: ['fontkit'] }[id] ||
    [];
  const list = [...LIBRERIE_DEGLI_STRUMENTI.filter(n => !_pronte[n]), ...want.filter(n => inlineLib(n) && !_pronte[n])];
  const next = () => {
    const n = list.shift();
    if (!n) return;
    idle(
      () =>
        librerie(n)
          .catch(() => {})
          .finally(next),
      { timeout: 4000 },
    );
  };
  if (now) next();
  else setTimeout(next, 600);
}
