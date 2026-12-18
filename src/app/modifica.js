import { FONT_LABEL, openPdf, sec, storiaModifiche, workspace } from './attrezzi-pdf.js';
import { checkbox, clamp, isImage, seg, toast } from './avvio.js';
import { campiInTesto, campiPieni } from './campi-compilati.js';
import { Flow } from './documento-attivo.js';
import { IMG_ACCEPT, IS_ARTIFACT, aggiungiStile, h, ic } from './fondamenta.js';
import { Incolla } from './incolla.js';
import { Busy, withBusy } from './lavori.js';
import { prendiIntento, sapFare } from './menu-pagina.js';
import { modificaBarra } from './modifica/barra.js';
import { DA_FILE_ACCEPT, modificaDaFile } from './modifica/da-file.js';
import { modificaDisegno } from './modifica/disegno.js';
import { modificaLettura } from './modifica/lettura.js';
import { modificaPannello } from './modifica/pannello.js';
import { modificaScansioni } from './modifica/scansioni.js';
import { modificaScrittura } from './modifica/scrittura.js';
import { modificaSelezione } from './modifica/selezione.js';
import { statoModifica } from './modifica/stato.js';
import { onLeave } from './navigazione.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-modifica.css';
aggiungiStile(STILE_DEL_MODULO, 'app-modifica');
/* =====================================================================
   Modifica PDF — editor come Word
   - il testo del PDF si riconosce a blocchi: paragrafi interi, celle di tabella, righe singole
   - ogni blocco si modifica come in Word: testo che va a capo da solo, stile parola per parola
     (carattere, dimensione, grassetto, corsivo, sottolineato, barrato, apice/pedice, colore, evidenziatore),
     allineamento, interlinea, rientri ed elenchi
   - al salvataggio le righe originali escono dal contenuto della pagina e il nuovo testo viene scritto
     nello stesso font del documento (o in uno standard per i caratteri che mancano)
   ===================================================================== */
export async function startEdit(stage, files) {
  // lo stato di questa apertura, condiviso con le parti della cartella modifica/ (stato.js e le fabbriche)
  const md = statoModifica();
  modificaLettura(md);
  modificaScansioni(md);
  modificaBarra(md);
  modificaDisegno(md);
  modificaSelezione(md);
  modificaScrittura(md);
  modificaDaFile(md);
  modificaPannello(md);

  let doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  // campi del modulo compilati (per esempio con Compila): il loro testo diventa testo della pagina, così si modifica
  if (await campiPieni(doc.pdfjs)) {
    let r = null;
    try {
      r = await campiInTesto(doc.bytes);
    } catch (e) {
      console.warn('campi del modulo', e);
    }
    if (r) {
      doc.pdfjs.destroy?.();
      doc = await withBusy('Apertura del documento…', () => openPdf(new File([r.bytes], doc.name, { type: 'application/pdf' })));
      if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
      toast(
        r.n === 1
          ? 'Il testo scritto nel campo del modulo ora è testo della pagina: si modifica come il resto.'
          : `Il testo scritto nei ${r.n} campi del modulo ora è testo della pagina: si modifica come il resto.`,
      );
    }
  }
  md.doc = doc;
  const N = doc.numPages;
  md.N = N;
  const items = Array.from({ length: N }, () => []);
  md.items = items;
  const imgStore = new Map();
  md.imgStore = imgStore;
  const pages = new Map(); // pi -> Promise<{ blocks, scan }>
  md.pages = pages;
  const pageData = new Map(); // pi -> { blocks, scan, ocr }
  md.pageData = pageData;
  md.uid = 0;
  md.mode = 'edittext';
  md.selId = null;
  md.editing = null;
  md.activeId = null;
  const colors = { text: '#111111', rect: '#E0453A', hl: '#FFD43B', pen: '#1D4ED8' };
  md.colors = colors;
  const st = { f: 'std:helv', sz: 12, b: false, i: false, u: false, s: false, stroke: 2, fill: false, realRemove: false, align: 'left' };
  md.st = st;
  const storia = storiaModifiche({ get: () => items, set: md.applica, cosa: 'documento', tasti: false });
  md.storia = storia;
  // livelli come la cronologia, per TUTTO: quello che hai toccato per ultimo (aggiunto, spostato, ridimensionato, riscritto,
  // ricolorato) sta sopra a ciò che c'era prima. Basta l'ordine nell'elenco della pagina: anteprima e PDF lo seguono.
  const FIRMA_K = [
    'x',
    'y',
    'w',
    'h',
    'x1',
    'y1',
    'x2',
    'y2',
    'points',
    'runs',
    'color',
    'fill',
    'stroke',
    'wrap',
    'align',
    'lh',
    'indent',
    'rot',
    'src',
    'op',
  ];
  md.FIRMA_K = FIRMA_K;
  md.firme = new Map();

  /* ---------- documento originale (pdf-lib), uso dei caratteri, font del computer ---------- */
  md.srcLibP = null;
  md.usageP = null;
  const LF = { list: null, state: 'queryLocalFonts' in window && !IS_ARTIFACT ? 'unknown' : 'unsupported' };
  md.LF = LF;
  const lfCache = new Map();
  md.lfCache = lfCache;
  md.initLocalFonts(false);
  const vtCache = new Map();
  md.vtCache = vtCache;

  /* ---------- caratteri: quelli del documento (pagina per pagina) e quelli standard ---------- */
  const FONTS = new Map();
  md.FONTS = FONTS;
  for (const [fam, label] of Object.entries(FONT_LABEL))
    FONTS.set('std:' + fam, { id: 'std:' + fam, kind: 'std', fam, bold: false, italic: false, label, name: '' });
  // carattere del documento dal nome sconosciuto: per le lettere che mancano nel sottoinsieme incorporato si sceglie lo
  // standard più simile a vista (le lettere che il documento usa, disegnate col suo carattere e con i tre standard)
  const KNOWN_FONT = /courier|mono|consol|times|serif|roman|garamond|georgia|cambria|book|minion|palatino|arial|helvetica|sans|verdana|tahoma|calibri|segoe/i;
  md.KNOWN_FONT = KNOWN_FONT;
  const STYLE_KEYS = ['f', 'b', 'i', 'u', 's', 'sz', 'c', 'oc', 'fill', 'hl', 'va', 'ls', 'ws']; // ls, ws: spazio in più tra le lettere e tra le parole (punti), misurati sulle scansioni
  md.STYLE_KEYS = STYLE_KEYS;

  const BULLET = /^([•·▪▫◦‣⁃∙○●■□–—-]|\(?\d{1,3}[.)]|\(?[a-z][.)]|[ivx]{1,4}[.)])$/i;
  md.BULLET = BULLET;
  const detectImgs = new Map();
  md.detectImgs = detectImgs;
  /* pagina scansionata: si legge con l'OCR, poi si modifica come le altre */
  // più motori di lettura (uno per processore libero; uno solo sul telefono): le pagine si leggono in parallelo
  const ocrPool = [];
  md.ocrPool = ocrPool;
  onLeave(() => {
    for (const p of ocrPool)
      p?.then(w => {
        try {
          w.terminate();
        } catch {}
      }).catch(() => {});
  });
  /* cancellazione pulita del testo di una scansione: un ritaglio della pagina con le lettere tolte e la carta ricostruita.
     Si prepara in anticipo (dopo il riconoscimento) e comunque al primo clic sul blocco; la pagina ad alta risoluzione
     resta in memoria solo per l'ultima pagina usata. */
  const patches = new Map();
  md.patches = patches;
  const patchJobs = new Map();
  md.patchJobs = patchJobs;
  md.hiPage = null;
  onLeave(() => {
    for (const p of patches.values())
      try {
        URL.revokeObjectURL(p.url);
      } catch {}
  });
  // riconoscimento: senza finestra che blocca (parte da solo quando si apre una pagina scansionata), oppure dal pulsante
  const ocrRun = new Map();
  md.ocrRun = ocrRun;
  md.ocrProg = null;
  const readAll = { running: false, total: 0, k: 0 }; // lettura di tutta la scansione all'apertura (vedi ocrAll)
  md.readAll = readAll;
  // ricordo della lettura per questa sessione (solo in memoria, mai salvato): stesso file riaperto = niente attesa
  const docSig = (() => {
    const b = doc.bytes,
      n = b.length;
    let h = 2166136261;
    for (let i = 0; i < n; i += Math.max(1, (n / 65536) | 0)) {
      h ^= b[i];
      h = Math.imul(h, 16777619);
    }
    return n + ':' + (h >>> 0).toString(36);
  })();
  md.docSig = docSig;

  // la casella successiva nasce come l'ultima: carattere, dimensione, stile e colore (ricordati anche alla prossima apertura)
  try {
    const m = JSON.parse(localStorage.getItem('file360.edit.textStyle') || 'null');
    if (m) {
      Object.assign(st, { f: m.f ?? st.f, sz: m.sz ?? st.sz, b: !!m.b, i: !!m.i, u: !!m.u, s: !!m.s });
      if (m.c) colors.text = m.c;
    }
  } catch {}
  // host nascosto per impaginare e misurare
  const host = h('div', { class: 'ed-measure', style: { position: 'absolute', left: '-30000px', top: '0', visibility: 'hidden', pointerEvents: 'none' } });
  md.host = host;
  document.body.append(host);
  onLeave(() => host.remove());

  const libs = new Map();
  md.libs = libs;
  const comps = new Map();
  md.comps = comps;
  const readFixed = new Set(); // pagine con la lettura corretta a mano (il salvataggio ne scrive il testo cercabile)
  md.readFixed = readFixed;
  // le parole originali come ritaglio trasparente (per spostare il blocco senza cambiarne l'aspetto, finché il testo è quello di prima)
  const sprites = new Map();
  md.sprites = sprites;
  // spostamento in corso: l'elemento trascinato (si ridisegna già spostato, anche se la pagina si ridisegna nel frattempo)
  md.dragXY = null;
  /* lettere che mancano nella pagina: si cercano nelle altre pagine lette dello stesso documento (le più vicine prima, alla
     stessa risoluzione) prima di ricostruirle col carattere. Solo per le lettere assenti dalla pagina: quelle presenti restano
     le sue. Una lettera presa altrove si usa solo se la sua riga somiglia a vista a quella da modificare (stessa regola delle
     lettere della pagina); altrimenti resta il carattere ricostruito. */
  const cross = new Map(); // pi -> { got: car → esemplari, ref: riga → (car → maschera), none: car cercati e non trovati, built }
  md.cross = cross;
  const MAX_OTHER_LIBS = 8;
  md.MAX_OTHER_LIBS = MAX_OTHER_LIBS;
  // ritagli degli oggetti della scansione (carta senza l'oggetto, oggetto da solo)
  const objCuts = new Map();
  md.objCuts = objCuts;

  /* ---------- anteprima del risultato vero ---------- */
  const previews = new Map();
  md.previews = previews;
  md.pvTimer = 0;
  md.pvGen = 0;

  /* ---------- barra degli strumenti come in Word ---------- */
  const rib = h('div', { class: 'ribbon' });
  md.rib = rib;
  const toolBtns = {};
  md.toolBtns = toolBtns;
  // carattere
  const fontSel = h('select', {
    class: 'rsel font',
    title: 'Carattere',
    'aria-label': 'Carattere',
    onchange: () => md.withSel(() => md.setRunProp({ f: fontSel.value }, true)),
  });
  md.fontSel = fontSel;
  const SIZES = [6, 7, 8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 60, 72];
  md.SIZES = SIZES;
  const sizeIn = h('input', {
    class: 'rsel size',
    title: 'Dimensione in punti',
    'aria-label': 'Dimensione del carattere in punti',
    list: 'ed-sizes',
    inputmode: 'decimal',
    onchange: () => {
      const v = clamp(parseFloat(String(sizeIn.value).replace(',', '.')) || 12, 3, 300);
      md.withSel(() => md.setRunProp({ sz: v }));
    },
  });
  md.sizeIn = sizeIn;
  const sizeList = h(
    'datalist',
    { id: 'ed-sizes' },
    SIZES.map(s => h('option', { value: String(s).replace('.', ',') })),
  );
  const tog = {};
  md.tog = tog;
  const colorBar = h('i', { class: 'cbar' }),
    hlBar = h('i', { class: 'cbar' });
  let lastColor = '#E0453A',
    lastHl = '#FFD43B';
  const colorBtn = h(
    'div',
    { class: 'rsplit' },
    h(
      'button',
      { class: 'rb', title: 'Colore del testo', onmousedown: md.keep, onclick: () => md.withSel(() => md.setRunProp({ c: lastColor, fill: null })) },
      ic('fcolor', 17),
      colorBar,
    ),
    h(
      'button',
      {
        class: 'rb dd',
        title: 'Altri colori',
        onmousedown: md.keep,
        onclick: e =>
          md.palette(
            e.currentTarget,
            ['#111111', '#444444', '#888888', '#FFFFFF', '#E0453A', '#C2185B', '#F2711C', '#E6A700', '#1E9A69', '#0E7490', '#1D4ED8', '#7C5CFC'],
            c => {
              lastColor = c;
              colorBar.style.background = c;
              md.withSel(() => md.setRunProp({ c, fill: null }));
            },
            'Automatico (originale)',
            () => md.withSel(() => md.mapRuns(r => ({ ...r, c: null }))),
          ),
      },
      '▾',
    ),
  );
  const hlBtn = h(
    'div',
    { class: 'rsplit' },
    h(
      'button',
      {
        class: 'rb',
        title: 'Evidenziatore',
        onmousedown: md.keep,
        onclick: () =>
          md.withSel(() => {
            const all = md.selRunsProps().every(p => p.hl === lastHl);
            md.setRunProp({ hl: all ? null : lastHl });
          }),
      },
      ic('highlight', 17),
      hlBar,
    ),
    h(
      'button',
      {
        class: 'rb dd',
        title: 'Colori evidenziatore',
        onmousedown: md.keep,
        onclick: e =>
          md.palette(
            e.currentTarget,
            ['#FFD43B', '#8CE99A', '#74C0FC', '#FFA8A8', '#E599F7', '#FFC078', '#D0D0D0'],
            c => {
              lastHl = c;
              hlBar.style.background = c;
              md.withSel(() => md.setRunProp({ hl: c }));
            },
            'Nessuno',
            () => md.withSel(() => md.setRunProp({ hl: null })),
          ),
      },
      '▾',
    ),
  );
  colorBar.style.background = lastColor;
  hlBar.style.background = lastHl;
  const caseBtn = md.rbtn('aacase', 'Maiuscole/minuscole', e =>
    md.menu(
      e.currentTarget,
      [
        ['MAIUSCOLO', s => s.toLocaleUpperCase('it')],
        ['minuscolo', s => s.toLocaleLowerCase('it')],
        ['Iniziali Maiuscole', s => s.toLocaleLowerCase('it').replace(/(^|[\s'’(“"-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('it'))],
        ['Prima lettera della frase', s => s.toLocaleLowerCase('it').replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('it'))],
      ].map(([l, fn]) => [l, () => md.withSel(() => md.transformText(fn))]),
    ),
  );
  const clearBtn = md.rbtn('clearfmt', 'Cancella formattazione', () =>
    md.withSel(() =>
      md.mapRuns(r => {
        const F = FONTS.get(r.f);
        return { ...r, b: F?.kind === 'doc' ? F.bold : false, i: F?.kind === 'doc' ? F.italic : false, u: false, s: false, hl: null, va: null, c: null };
      }),
    ),
  );
  md.clearBtn = clearBtn;
  /* copia formato (il pennello di Word): un clic copia lo stile del testo dove sei e lo dà al prossimo testo che selezioni
     o clicchi; doppio clic lo tiene attivo finché non premi Esc o lo richiudi. Ctrl+Maiusc+C e Ctrl+Maiusc+V da tastiera. */
  md.pennello = null;
  md.formatoCopiato = null;
  const brushBtn = md.rbtn(
    'brush',
    'Copia formato: copia lo stile del testo e dallo al prossimo testo che selezioni (doppio clic: resta attivo · Ctrl+Maiusc+C e Ctrl+Maiusc+V)',
    e => {
      if (e.detail >= 2) {
        if (md.pennello) {
          md.pennello.fisso = true;
          toast('Copia formato attivo: seleziona i testi a cui darlo. Esc per finire.');
        }
        return;
      }
      if (md.pennello) return md.fineFormato();
      md.pennello = { ...md.formatoQui(), fisso: false };
      brushBtn.classList.add('on');
      viewer.el.classList.add('pennello');
    },
  );
  md.brushBtn = brushBtn;
  // pointerup (non mouseup): la pagina blocca gli eventi del mouse mentre si sceglie un testo
  document.addEventListener('pointerup', md.suPennello, true);
  onLeave(() => document.removeEventListener('pointerup', md.suPennello, true));
  const STILI = [
    ['Normale', b => ({ sz: b, b: false, i: false, u: false, s: false, c: null, hl: null, va: null, ls: null }), 'Ctrl+Maiusc+N'],
    ['Titolo', b => ({ sz: md.r1(b * 1.9), b: true, i: false, c: null, va: null }), ''],
    ['Titolo 1', b => ({ sz: md.r1(b * 1.5), b: true, i: false, c: null, va: null }), 'Ctrl+Alt+1'],
    ['Titolo 2', b => ({ sz: md.r1(b * 1.25), b: true, i: false, c: null, va: null }), 'Ctrl+Alt+2'],
    ['Titolo 3', b => ({ sz: md.r1(b * 1.1), b: true, i: true, c: null, va: null }), 'Ctrl+Alt+3'],
    ['Sottotitolo', b => ({ sz: md.r1(b * 1.15), b: false, i: false, c: '#555555', va: null }), ''],
    ['Citazione', b => ({ sz: b, b: false, i: true, c: '#444444', va: null }), ''],
    ['Enfasi', b => ({ b: true, i: false, c: '#1D4ED8' }), ''],
    ['Nota', b => ({ sz: md.r1(b * 0.85), b: false, i: false, c: '#555555', va: null }), ''],
  ];
  md.STILI = STILI;
  const stiliBtn = h(
    'button',
    {
      class: 'rb lbl stili',
      title: 'Stili rapidi: Titolo, Sottotitolo, Citazione…',
      'aria-label': 'Stili rapidi',
      onmousedown: md.keep,
      onclick: e => {
        const b = md.corpoPagina();
        md.openPop(
          e.currentTarget,
          h(
            'div',
            { class: 'rmenu rstili' },
            STILI.map(([n, f, k]) => {
              const p = f(b);
              return h(
                'button',
                {
                  onmousedown: md.keep,
                  onclick: () => {
                    md.closePop();
                    md.stile(n);
                  },
                },
                h(
                  'span',
                  {
                    style: {
                      fontSize: Math.min(22, Math.max(12, (p.sz || b) * 1.15)) + 'px',
                      fontWeight: p.b ? '700' : '400',
                      fontStyle: p.i ? 'italic' : 'normal',
                      color: p.c || 'inherit',
                    },
                  },
                  n,
                ),
                k ? h('kbd', {}, k) : null,
              );
            }),
          ),
        );
      },
    },
    ic('type', 17),
    h('span', {}, 'Stili'),
  );
  const spazLettere = md.rbtn('az', 'Spaziatura tra i caratteri', e =>
    md.menu(
      e.currentTarget,
      [
        ['Ristretta', -0.4],
        ['Normale', 0],
        ['Espansa', 0.5],
        ['Molto espansa', 1.2],
      ].map(([l, v]) => [l, () => md.withSel(() => md.setRunProp({ ls: v ? v : null }))]),
    ),
  );
  // paragrafo
  const alBtn = {};
  md.alBtn = alBtn;
  const spacingBtn = md.rbtn('spacing', 'Interlinea', e =>
    md.menu(
      e.currentTarget,
      [1, 1.15, 1.5, 2, 2.5, 3].map(f => [
        String(f).replace('.', ','),
        () =>
          md.setPara(it => {
            it.lh = Math.round(f * 1.17 * md.maxSize(it.runs) * 100) / 100;
          }),
      ]),
    ),
  );
  // inserisci
  const imgInput = h('input', {
    type: 'file',
    accept: IMG_ACCEPT,
    hidden: true,
    onchange: async () => {
      const f = imgInput.files[0];
      imgInput.value = '';
      if (f) {
        try {
          await md.addImage(f);
        } catch (e) {
          Busy.hide();
          toast(e.message || 'Immagine non leggibile', 'error');
        }
      }
    },
  });
  // «Da un altro file»: una parte di un PDF, di un'immagine o di un documento di Office, come immagine o come testo
  const daFileInput = h('input', {
    type: 'file',
    class: 'md-dafile',
    accept: DA_FILE_ACCEPT,
    hidden: true,
    onchange: () => {
      const f = daFileInput.files[0];
      daFileInput.value = '';
      if (f) md.prendiDaFile(f);
    },
  });
  const SYMBOLS = [
    '€',
    '£',
    '$',
    '©',
    '®',
    '™',
    '§',
    '¶',
    '°',
    '±',
    '×',
    '÷',
    '≤',
    '≥',
    '≠',
    '≈',
    '½',
    '¼',
    '¾',
    '•',
    '–',
    '—',
    '…',
    '«',
    '»',
    '“',
    '”',
    '‘',
    '’',
    '✓',
    '✗',
    '☐',
    '☑',
    '→',
    '←',
    '↑',
    '↓',
    'Ω',
    'µ',
    'à',
    'è',
    'é',
    'ì',
    'ò',
    'ù',
    'À',
    'È',
    'É',
  ];
  md.SYMBOLS = SYMBOLS;
  md.rbText = () => {};
  const undoBtn = md.rbtn('undo', 'Annulla (Ctrl+Z)', md.undoNow);
  md.undoBtn = undoBtn;
  const resetAllBtn = md.rbtn('reset', 'Ripristina tutto: il documento com’era all’apertura', md.restoreAll);
  md.resetAllBtn = resetAllBtn;
  const redoBtn = md.rbtn('redo', 'Ripeti (Ctrl+Y)', () => (md.editing ? document.execCommand('redo') : md.redo()));
  md.redoBtn = redoBtn;
  rib.append(
    md.group(null, undoBtn, redoBtn, resetAllBtn),
    md.group(
      'Strumenti',
      md.modeBtn('edittext', 'textedit', 'Modifica testo', 'Modifica il testo del documento: clicca su un paragrafo, una cella o una riga (M)'),
      md.modeBtn('select', 'cursor', 'Seleziona', 'Seleziona, sposta e ridimensiona (V)'),
      md.modeBtn('text', 'type', 'Casella di testo', 'Aggiungi testo: clicca o trascina per una casella larga quanto vuoi (T)'),
      md.modeBtn('crop', 'crop', 'Ritaglia', 'Ritaglia la pagina: tieni solo la parte che scegli, il resto si elimina dal PDF (K)'),
    ),
    md.group(
      'Carattere',
      h(
        'div',
        { class: 'rcol' },
        h(
          'div',
          { class: 'rg-row' },
          brushBtn,
          stiliBtn,
          fontSel,
          h('span', { class: 'rsel-w' }, sizeIn, h('span', { class: 'rsel-u', 'aria-hidden': 'true' }, 'pt')),
          sizeList,
          md.rbtn('growfont', 'Aumenta dimensione', () => md.stepSize(1)),
          md.rbtn('shrinkfont', 'Riduci dimensione', () => md.stepSize(-1)),
        ),
        h(
          'div',
          { class: 'rg-row' },
          md.togBtn('bold', 'b', 'Grassetto (Ctrl+B)'),
          md.togBtn('italic', 'i', 'Corsivo (Ctrl+I)'),
          md.togBtn('underline', 'u', 'Sottolineato (Ctrl+U)'),
          md.togBtn('strike', 's', 'Barrato'),
          md.vaBtn('sup', 'sup', 'Apice'),
          md.vaBtn('sub', 'sub', 'Pedice'),
          colorBtn,
          hlBtn,
          caseBtn,
          spazLettere,
          clearBtn,
        ),
      ),
    ),
    md.group(
      'Paragrafo',
      h(
        'div',
        { class: 'rcol' },
        h(
          'div',
          { class: 'rg-row' },
          md.listBtn('bullets', 'bullet', 'Elenco puntato'),
          md.listBtn('numbers', 'number', 'Elenco numerato'),
          md.rbtn('indentout', 'Riduci rientro', () => md.indent(-1)),
          md.rbtn('indentin', 'Aumenta rientro', () => md.indent(1)),
          spacingBtn,
        ),
        h(
          'div',
          { class: 'rg-row' },
          md.alignBtn('aleft', 'left', 'Allinea a sinistra'),
          md.alignBtn('acenter', 'center', 'Centra'),
          md.alignBtn('aright', 'right', 'Allinea a destra'),
          md.alignBtn('ajust', 'justify', 'Giustifica'),
        ),
      ),
    ),
    md.group(
      'Inserisci',
      h(
        'div',
        { class: 'rcol' },
        h(
          'div',
          { class: 'rg-row' },
          md.rbtn('image', 'Immagine (logo, timbro…)', () => imgInput.click()),
          md.rbtn('extract', 'Da un altro file: una parte di un PDF, di un’immagine, di un Word o di un Excel, come immagine o come testo', () =>
            daFileInput.click(),
          ),
          md.rbtn('sign', 'Firma', md.signatureDialog),
          md.rbtn('table', 'Tabella', e => md.tableMenu(e.currentTarget)),
          md.rbtn('cal', 'Data di oggi', () => md.insertText(new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }))),
          md.rbtn('symbol', 'Simbolo', e => md.symbolMenu(e.currentTarget)),
          imgInput,
          daFileInput,
        ),
        h(
          'div',
          { class: 'rg-row' },
          md.modeBtn('rect', 'square', '', 'Rettangolo (R)'),
          md.modeBtn('ellipse', 'ellipse', '', 'Ellisse'),
          md.modeBtn('line', 'line', '', 'Linea'),
          md.modeBtn('arrow', 'arrowline', '', 'Freccia'),
          md.modeBtn('pen', 'pen', '', 'Penna a mano libera (P)'),
          md.modeBtn('hl', 'highlight', '', 'Evidenzia un’area (H)'),
          md.modeBtn('white', 'eraser', '', 'Bianchetto (E)'),
        ),
      ),
    ),
    md.group(
      'Trova',
      md.rbtn('replace', 'Trova e sostituisci (Ctrl+F)', () => md.findReplace()),
    ),
  );
  rib.querySelectorAll('.rb.lbl span:empty').forEach(s => s.remove());
  /* sul computer la barra è a schede (come in Word): una riga con annulla, strumenti e schede, una riga con i comandi
     della scheda scelta. Prima i gruppi andavano su due righe con le etichette e rubavano spazio al documento. */
  {
    const gs = [...rib.children],
      tabbed = gs.slice(2),
      names = ['Testo', 'Paragrafo', 'Inserisci', 'Trova'];
    let cur = 0;
    try {
      cur = Math.min(names.length - 1, +(localStorage.getItem('file360.ribbonTab') || 0) || 0);
    } catch {}
    const tabs = h(
      'div',
      { class: 'rbtabs', role: 'tablist', 'aria-label': 'Gruppi di comandi' },
      names.map((n, i) => h('button', { type: 'button', class: 'rbtab', role: 'tab', onmousedown: md.keep, onclick: () => pick(i) }, n)),
    );
    const pick = i => {
      cur = i;
      try {
        localStorage.setItem('file360.ribbonTab', String(i));
      } catch {}
      [...tabs.children].forEach((b, k) => {
        b.classList.toggle('on', k === i);
        b.setAttribute('aria-selected', String(k === i));
        b.tabIndex = k === i ? 0 : -1;
      });
      tabbed.forEach((g, k) => g.classList.toggle('on', k === i));
    };
    tabs.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      pick((cur + d + names.length) % names.length);
      tabs.children[cur].focus();
    });
    tabbed.forEach(g => {
      g.classList.add('rg-tab');
      g.setAttribute('role', 'tabpanel');
    });
    gs[1].after(tabs);
    rib.classList.add('tabbed');
    pick(cur);
    // con una casella di testo in mano servono i comandi del carattere: se la barra è su Inserisci o Trova, torna su Testo
    md.rbText = () => {
      if (cur > 1) pick(0);
    };
  }

  // popup di scelta (colori, menu, simboli, tabella)
  md.pop = null;

  /* ---------- comandi sul testo selezionato ---------- */
  md.savedSel = null;
  document.addEventListener('selectionchange', md.onSelChange);
  onLeave(() => document.removeEventListener('selectionchange', md.onSelChange));

  const viewer = new Viewer(doc, {
    tools: [rib],
    onOverlay: () => md.render(),
    beforeChange: () => md.finishEdit(),
    onChange: () => {
      const pi = viewer.page - 1;
      md.ensurePage(pi);
      md.render();
      if (items[pi].some(md.baked) && previews.get(pi)?.sig !== md.textSig(pi)) md.schedulePreview(pi);
      md.drawProps();
      try {
        md.syncX();
      } catch {}
    },
    fit: 'width',
    // mentre scrivi, sposti o ridimensioni un elemento la pagina torna l'originale e gli elementi sono tutti «vivi»: niente doppioni
    pageSource: n => {
      if (md.activeId) return null;
      const p = previews.get(n - 1);
      return p && p.sig === md.textSig(n - 1) ? { doc: p.doc, key: p.sig } : null;
    },
  });
  md.viewer = viewer;
  const ov = viewer.overlay;
  md.ov = ov;
  /* ---------- lettura di tutta la scansione all'apertura ----------
     Appena si apre il documento si leggono tutte le pagine scansionate (prima quella che si guarda), con un avviso ben
     visibile sopra la pagina: cosa sta succedendo, a che punto è e che il testo diventa modificabile appena finito. */
  const bannerT = h('span', { class: 'ed-read-t' });
  md.bannerT = bannerT;
  const bannerBar = h('i');
  md.bannerBar = bannerBar;
  const bannerH = h('b', {}, 'Sto leggendo la scansione…');
  md.bannerH = bannerH;
  const banner = h(
    'div',
    { class: 'ed-read', hidden: true, role: 'status', 'aria-live': 'polite' },
    h('span', { class: 'ed-read-spin', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'ed-read-b' },
      bannerH,
      bannerT,
      h('span', { class: 'ed-read-bar' }, bannerBar),
      h('small', {}, 'Attendi qualche secondo: poi clicca su una riga per modificarla. Le pagine già lette si possono modificare subito.'),
    ),
  );
  md.banner = banner;
  viewer.el.querySelector('.v-main')?.append(banner);
  window.__ed = { pageData, items, FONTS, computeLayout: md.computeLayout, convertBlock: md.convertBlock, cross, libs, comps };
  onLeave(() => {
    previews.forEach(p => {
      try {
        p.doc.destroy();
      } catch {}
    });
    md.closePop();
  });

  /* livelli come la cronologia: bianchetto e forme messi PRIMA di un testo che li tocca stanno sotto quel testo (nel PDF e
     nell'anteprima), quelli messi dopo restano sopra. Prima il testo riscritto finiva sempre sotto tutto. */
  const UNDER_T = new Set(['white', 'rect', 'ellipse', 'pen', 'line', 'arrow']);
  md.UNDER_T = UNDER_T;

  /* ---------- selezione multipla (come le cartelle sul desktop) ----------
     Rettangolo trascinato su uno spazio vuoto, oppure Ctrl/⌘/Maiusc+clic: righe e paragrafi della scansione, timbri e firme,
     caselle e forme aggiunte. Si spostano insieme (trascinandone uno qualsiasi o dalla maniglia del gruppo), con le frecce,
     e si tolgono con Canc. Ctrl+A prende tutto quello che c'è sulla pagina. */
  md.multi = { pi: -1, refs: [] }; // 'b:'+chiave del blocco · 'o:'+chiave dell'oggetto · 'i:'+id dell'elemento
  md.compT = 0;
  /* ---------- ritaglia la pagina ----------
     Un riquadro per pagina (un elemento «crop» della pagina, così annulla e ripeti valgono anche qui): si tiene solo
     quello che c'è dentro, il resto si elimina dal PDF salvato (PT.cropPage). Coordinate in punti della vista. */
  const MM = 25.4 / 72;
  md.MM = MM;
  const CROP_MIN = 12;
  md.CROP_MIN = CROP_MIN;
  ov.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (md.mode === 'crop') {
      md.closePop();
      md.cropDown(e);
      return;
    }
    // scrittura dal vivo: clic e trascinamento sulle lettere vere spostano il cursore e selezionano
    if (md.editing && md.live && !e.target.closest('.handle, .mv-grip')) {
      const p0 = viewer.toPt(e);
      if (md.editing.el.contains(e.target) || md.liveHit(p0)) {
        e.preventDefault();
        md.editing.el.focus();
        const k0 = md.liveOffsetAt(p0);
        if (k0 == null) return;
        if (e.shiftKey && md.savedSel) md.setOffsets(md.editing.el, Math.min(md.savedSel[0], k0), Math.max(md.savedSel[0], k0));
        else md.setOffsets(md.editing.el, k0, k0);
        md.savedSel = md.selOffsets(md.editing.el);
        md.liveCaret();
        md.dragLoop(
          e,
          q => {
            const k = md.liveOffsetAt(q);
            if (k == null || !md.editing) return;
            md.setOffsets(md.editing.el, Math.min(k0, k), Math.max(k0, k));
            md.savedSel = md.selOffsets(md.editing.el);
            md.liveCaret();
          },
          null,
          { fast: true },
        );
        return;
      }
    }
    if (md.editing) {
      if (md.editing.el.contains(e.target) && !e.target.closest('.handle')) return;
      md.finishEdit({ keep: !!e.target.closest('.mv-grip') });
    }
    md.closePop();
    const pi = viewer.page - 1,
      p = viewer.toPt(e);
    const itEl = e.target.closest('.it'),
      it = itEl ? md.find(itEl.dataset.id)?.it : null;
    const lnEl = e.target.closest('.ln') || e.target.closest('.ln-grip');
    if (md.mode === 'edittext' || md.mode === 'select') {
      const mod = e.ctrlKey || e.metaKey || e.shiftKey,
        ref = md.refOf(e.target);
      if (e.target.closest('.grp-grip')) {
        e.preventDefault();
        md.mDrag(e, p);
        return;
      }
      // Ctrl/⌘/Maiusc+clic: aggiunge o toglie dalla scelta
      if (mod && ref) {
        e.preventDefault();
        const cur = md.mRefs().length ? md.mRefs().slice() : md.selId && md.find(md.selId) ? ['i:' + md.selId] : [],
          k = cur.indexOf(ref);
        if (k >= 0) cur.splice(k, 1);
        else cur.push(ref);
        md.selId = null;
        if (cur.length === 1 && cur[0][0] === 'i') {
          md.selId = cur[0].slice(2);
          md.mSet([]);
        } else md.mSet(cur);
        md.render();
        md.drawProps();
        return;
      }
      // uno degli elementi scelti: si spostano tutti insieme (un clic senza spostare sceglie solo quello)
      if (ref && md.mRefs().length > 1 && md.mRefs().includes(ref)) {
        e.preventDefault();
        md.mDrag(e, p, () => {
          md.mSet([]);
          if (ref[0] === 'i') md.selId = ref.slice(2);
          else if (ref[0] === 'b') {
            const t = md.convertBlock(pi, ref.slice(2));
            if (t) md.selId = t.id;
          }
          md.render();
          md.drawProps();
        });
        return;
      }
      if (md.mRefs().length && !mod) {
        md.mSet([]);
        md.paintMulti();
      }
      // spazio vuoto: rettangolo di selezione
      const inGrid = items[pi].some(g => g.type === 'grid' && p.x > g.x && p.x < g.x + g.w && p.y > g.y && p.y < g.y + g.h);
      if (!ref && !lnEl && !inGrid && !e.target.closest('.mv-grip, .handle, .it')) {
        e.preventDefault();
        md.marquee(e, p, mod);
        return;
      }
    }
    // timbro, firma o logo della scansione: si prende subito e si trascina (un clic lo seleziona)
    const obEl = md.mode === 'edittext' && e.target.closest('.ob');
    if (obEl) {
      e.preventDefault();
      const o = (pageData.get(pi)?.objs || []).find(q => q.key === obEl.dataset.key);
      if (!o) return;
      const t = { id: md.nid(), type: 'scanobj', key: o.key, x: o.x, y: o.y, w: o.w, h: o.h, x0: o.x, y0: o.y };
      items[pi].push(t);
      md.selId = t.id;
      md.activeId = t.id;
      md.dragXY = { id: t.id, dx: 0, dy: 0 };
      md.objCut(pi, t);
      md.render();
      md.drawProps();
      let moved = false;
      md.dragLoop(
        e,
        (q, ev) => {
          if (!moved && Math.hypot(q.x - p.x, q.y - p.y) * viewer.cur < 4) return;
          moved = true;
          ov.classList.add('dragging');
          const d = md.snapMove(q.x - p.x, q.y - p.y, ev);
          md.dragXY.dx = d[0];
          md.dragXY.dy = d[1];
          const el = ov.querySelector(`.it[data-id="${t.id}"]`);
          if (el) el.style.transform = `translate(${d[0] * viewer.cur}px, ${d[1] * viewer.cur}px)`;
        },
        () => {
          ov.classList.remove('dragging');
          if (moved) {
            t.x += md.dragXY.dx;
            t.y += md.dragXY.dy;
          }
          md.dragXY = null;
          md.activeId = null;
          md.commit();
          md.render();
          md.drawProps();
        },
        { fast: true },
      );
      return;
    }
    const grip = e.target.closest('.mv-grip');
    if (grip) {
      const g = md.find(grip.dataset.id)?.it;
      if (g) {
        e.preventDefault();
        md.selId = g.id;
        md.render();
        md.drawProps();
        md.startMove(g, p, e);
        return;
      }
    }
    if (e.target.closest('.handle') && it) {
      e.preventDefault();
      md.selId = it.id;
      md.startResize(it, p, e);
      return;
    }
    // testo già modificato, col mouse: come in Word il clic mette il cursore fra le lettere e trascinando si seleziona
    // (si sposta dalla maniglia viola)
    if (it && it.type === 'text' && md.mode === 'edittext' && e.pointerType === 'mouse') {
      e.preventDefault();
      md.selId = it.id;
      md.scriviQui(it, e);
      return;
    }
    if (it && it.type === 'text' && !['select', 'pen', 'rect', 'ellipse', 'line', 'arrow', 'hl', 'white'].includes(md.mode)) {
      e.preventDefault();
      md.selId = it.id;
      md.render();
      md.drawProps();
      md.startMove(it, p, e, true);
      return;
    }
    // clic dentro una cella di una tabella inserita: casella di testo nella cella
    const grid =
      (md.mode === 'text' || md.mode === 'edittext') && items[pi].find(g => g.type === 'grid' && p.x > g.x && p.x < g.x + g.w && p.y > g.y && p.y < g.y + g.h);
    if (grid && !lnEl) {
      e.preventDefault();
      const xs = md.gridXs(grid),
        ys = md.gridYs(grid);
      let c = xs.findIndex((x, k) => k < xs.length - 1 && p.x >= x && p.x < xs[k + 1]),
        r = ys.findIndex((y, k) => k < ys.length - 1 && p.y >= y && p.y < ys[k + 1]);
      {
        const m = md.mergeAt(grid, r, c);
        if (m) {
          r = m.r0;
          c = m.c0;
        }
      }
      const ex = items[pi].find(t => t.type === 'text' && t.inGrid === grid.id && t.cell === `${r}:${c}`);
      if (ex) {
        md.selId = ex.id;
        md.startTextEdit(ex, e);
        return;
      }
      const d = md.defaultRun();
      const c1 = md.mergeAt(grid, r, c)?.c1 ?? c + 1;
      const t = {
        id: md.nid(),
        type: 'text',
        kind: 'box',
        inGrid: grid.id,
        cell: `${r}:${c}`,
        x: xs[c] + 3,
        y: ys[r] + 2,
        w: xs[c1] - xs[c] - 6,
        wrap: true,
        lh: Math.round(d.sz * 1.2 * 100) / 100,
        align: 'left',
        indent: 0,
        runs: [],
        def: md.propsOf(d),
        _fresh: true,
      };
      items[pi].push(t);
      md.selId = t.id;
      md.startTextEdit(t);
      return;
    }
    if (md.mode === 'edittext') {
      if (lnEl) {
        e.preventDefault();
        const key = lnEl.dataset.key,
          p0 = p,
          fromGrip = lnEl.classList.contains('ln-grip');
        // col mouse, come in Word: il clic mette subito il cursore fra le lettere cliccate e trascinando si selezionano
        // le parole; il paragrafo si sposta dalla maniglia viola (col dito resta: tocco = scrivi, trascina = sposta)
        if (!fromGrip && e.pointerType === 'mouse') {
          const t2 = md.convertBlock(pi, key);
          if (t2) {
            t2._fresh = true;
            md.selId = t2.id;
            md.scriviQui(t2, e);
          }
          return;
        }
        let moved = false,
          t = null,
          orig = null,
          d = [0, 0],
          els = [];
        // dalla maniglia: il blocco si prende subito (resta selezionato anche con un solo clic)
        const take = () => {
          t = md.convertBlock(pi, key);
          if (!t) return false;
          orig = { x: t.x, y: t.y };
          md.activeId = t.id;
          md.selId = t.id;
          md.dragXY = { id: t.id, dx: 0, dy: 0 };
          md.goLive();
          md.render();
          md.drawProps();
          return true;
        };
        if (fromGrip && !take()) return;
        md.dragLoop(
          e,
          (q, ev) => {
            if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) * viewer.cur < 4) return;
            if (!moved) {
              moved = true;
              if (!t && !take()) return;
              ov.classList.add('dragging');
            }
            if (!t) return;
            d = md.snapMove(q.x - p0.x, q.y - p0.y, ev, t, orig);
            md.dragXY.dx = d[0];
            md.dragXY.dy = d[1];
            els = md.dragEls(t.id).filter(el => !el.classList.contains('it-cover'));
            const z = viewer.cur;
            for (const el of els) el.style.transform = `translate(${d[0] * z}px, ${d[1] * z}px)`;
          },
          (pt, ev) => {
            ov.classList.remove('dragging');
            md.dragXY = null;
            md.guides(null, null);
            if (moved && t) {
              t.x = orig.x + d[0];
              t.y = orig.y + d[1];
              md.activeId = null;
              if (t.scan) md.ensureComp(pi, t);
              md.commit();
              md.drawProps();
              md.render();
              md.endLive();
              md.addGrip();
            } else if (fromGrip && t) {
              md.activeId = null;
              md.render();
              md.drawProps();
              md.endLive();
              md.addGrip();
            } else if (!moved && ev.type !== 'pointercancel' && !fromGrip && !md.editing) {
              const t2 = md.convertBlock(pi, key);
              if (t2) {
                md.selId = t2.id;
                t2._fresh = true;
                md.startTextEdit(t2, e);
              }
            }
          },
          { fast: true },
        );
        return;
      }
      if (it && it.type !== 'cover') {
        e.preventDefault();
        md.selId = it.id;
        md.render();
        md.drawProps();
        md.startMove(it, p, e);
        return;
      }
      md.selId = null;
      md.render();
      md.drawProps();
      return;
    }
    if (md.mode === 'select') {
      if (it && it.type !== 'cover') {
        e.preventDefault();
        md.selId = it.id;
        md.render();
        md.drawProps();
        md.startMove(it, p, e);
      } else {
        md.selId = null;
        md.render();
        md.drawProps();
      }
      return;
    }
    e.preventDefault();
    if (md.mode === 'text') {
      // clic: casella che si allarga mentre scrivi; trascinamento: casella della larghezza scelta (il testo va a capo)
      const d = md.defaultRun();
      const t = {
        id: md.nid(),
        type: 'text',
        kind: 'box',
        x: p.x,
        y: p.y - d.sz * 0.9,
        w: 0,
        wrap: false,
        lh: Math.round(d.sz * 1.2 * 100) / 100,
        align: st.align,
        indent: 0,
        runs: [],
        def: md.propsOf(d),
        _fresh: true,
      };
      items[pi].push(t);
      md.selId = t.id;
      let dragged = false;
      md.dragLoop(
        e,
        q => {
          if (Math.abs(q.x - p.x) * viewer.cur > 8) {
            dragged = true;
            t.x = Math.min(p.x, q.x);
            t.w = Math.abs(q.x - p.x);
            t.wrap = true;
          }
        },
        () => md.startTextEdit(t),
      );
      return;
    }
    if (md.mode === 'pen') {
      const it2 = { id: md.nid(), type: 'pen', points: [[p.x, p.y]], color: colors.pen, stroke: st.stroke };
      items[pi].push(it2);
      md.dragLoop(
        e,
        q => {
          const l = it2.points[it2.points.length - 1];
          if (Math.hypot(q.x - l[0], q.y - l[1]) > 0.7) it2.points.push([q.x, q.y]);
        },
        () => {
          if (it2.points.length < 2) it2.points.push([p.x + 0.3, p.y + 0.3]);
          md.commit();
        },
      );
      return;
    }
    if (md.mode === 'line' || md.mode === 'arrow') {
      const it2 = { id: md.nid(), type: md.mode, x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: colors.rect, stroke: st.stroke };
      items[pi].push(it2);
      md.dragLoop(
        e,
        (q, ev) => {
          let dx = q.x - p.x,
            dy = q.y - p.y;
          if (ev.shiftKey) {
            if (Math.abs(dx) > Math.abs(dy)) dy = 0;
            else dx = 0;
          }
          it2.x2 = p.x + dx;
          it2.y2 = p.y + dy;
        },
        () => {
          if (Math.hypot(it2.x2 - it2.x1, it2.y2 - it2.y1) < 3) items[pi] = items[pi].filter(x => x !== it2);
          else {
            md.selId = it2.id;
            md.commit();
            md.drawProps();
          }
        },
      );
      return;
    }
    const base = { id: md.nid(), type: md.mode, x: p.x, y: p.y, w: 0, h: 0 };
    if (md.mode === 'rect' || md.mode === 'ellipse') Object.assign(base, { color: colors.rect, stroke: st.stroke, fill: st.fill });
    if (md.mode === 'hl') Object.assign(base, { color: colors.hl });
    items[pi].push(base);
    md.dragLoop(
      e,
      q => {
        base.x = Math.min(p.x, q.x);
        base.y = Math.min(p.y, q.y);
        base.w = Math.abs(q.x - p.x);
        base.h = Math.abs(q.y - p.y);
      },
      () => {
        if (base.w < 3 || base.h < 3) {
          items[pi] = items[pi].filter(x => x !== base);
        } else {
          md.selId = base.id;
          md.commit();
          md.drawProps();
        }
      },
    );
  });
  // passando sopra una riga del documento compare la maniglia per spostarla (clic sulla riga: si scrive)
  // la maniglia resta mentre il puntatore va dalla riga alla maniglia (corridoio tra le due, più un attimo di tolleranza)
  // e sopravvive ai ridisegni della pagina (lettere pronte, anteprima aggiornata…)
  md.hoverKey = null;
  md.hoverTop = 0;
  let hoverOut = 0;
  ov.addEventListener('pointermove', e => {
    if (e.buttons || md.editing || md.mode !== 'edittext') return;
    if (e.target.closest('.ln-grip')) {
      clearTimeout(hoverOut);
      return;
    }
    const ln = e.target.closest('.ln');
    const key = ln?.dataset.key || null;
    if (!ln && md.nearGrip(e)) {
      clearTimeout(hoverOut);
      return;
    }
    if (!ln) {
      clearTimeout(hoverOut);
      hoverOut = setTimeout(() => {
        md.hoverKey = null;
        ov.querySelector('.ln-grip')?.remove();
      }, 260);
      return;
    }
    clearTimeout(hoverOut);
    // su un blocco di più righe la maniglia segue la riga sotto il puntatore
    const top = e.clientY - ov.getBoundingClientRect().top;
    if (key === md.hoverKey && Math.abs(top - md.hoverTop) < 14 && ov.querySelector('.ln-grip')) return;
    md.hoverKey = key;
    md.hoverTop = top;
    {
      const pi = viewer.page - 1,
        b = (pageData.get(pi)?.blocks || []).find(x => x.key === key);
      if (b?.scan)
        md.spriteGet(
          pi,
          b.key,
          b.lines.map(l => l.words),
        );
    }
    md.hoverGrip();
  });
  ov.addEventListener('pointerleave', () => {
    if (!ov.classList.contains('dragging')) {
      clearTimeout(hoverOut);
      hoverOut = setTimeout(() => {
        md.hoverKey = null;
        ov.querySelector('.ln-grip')?.remove();
      }, 260);
    }
  });
  // tasto destro (o pressione lunga) su una parola: la prende intera, un secondo tasto destro prende il paragrafo; menu
  ov.addEventListener('contextmenu', e => md.tastoDestro(e));
  ov.addEventListener('dblclick', e => {
    // doppio clic nel testo dal vivo: seleziona la parola
    if (md.editing && md.live) {
      const k = md.liveOffsetAt(viewer.toPt(e));
      if (k == null) return;
      const t = md.liveText(md.editing.el);
      let a = k,
        b = k;
      while (a > 0 && /\S/.test(t[a - 1])) a--;
      while (b < t.length && /\S/.test(t[b])) b++;
      md.setOffsets(md.editing.el, a, b);
      md.savedSel = [a, b];
      md.liveCaret();
      return;
    }
    const itEl = e.target.closest('.it-text');
    if (!itEl || md.editing) return;
    const r = md.find(itEl.dataset.id);
    if (r) md.startTextEdit(r.it, e);
  });

  /* ---------- scrittura dal vivo nel testo di una scansione ----------
     Mentre si scrive si vede già il risultato vero: la riga ricomposta con le lettere della scansione, a ogni tasto.
     Il testo da tastiera resta nell'elemento modificabile (invisibile); cursore e selezione si disegnano sulle lettere
     che si vedono, e il clic porta il cursore sulla lettera cliccata. Se si cambia lo stile (colore, grassetto, ...)
     si passa al testo normale. */
  md.live = null;
  document.addEventListener('selectionchange', () => {
    if (md.live) md.liveCaret();
  });
  // avviso nel pannello: tutto con le lettere della pagina, oppure quali lettere sono ricostruite (da controllare)
  md.statEl2 = null;

  /* ---------- pannello laterale ---------- */
  const propsEl = h('div', { class: 'sec' });
  md.propsEl = propsEl;
  const statEl = h('div', { class: 'muted small' });
  md.statEl = statEl;

  document.addEventListener('keydown', md.keyh);
  window.addEventListener('beforeunload', md.unload);
  // Ctrl+V: un elemento copiato qui; un'immagine copiata o trascinata dal computer va sulla pagina che stai guardando
  const suIncolla = ev => !ev.defaultPrevented && !Incolla.scrivendo(ev.target) && md.incollaElemento(ev);
  document.addEventListener('paste', suIncolla);
  onLeave(() => document.removeEventListener('paste', suIncolla));
  onLeave(
    Incolla.gestisci(async (files, ev) => {
      const img = files.find(isImage);
      if (!img) return false;
      try {
        await md.addImage(img, { punto: ev });
      } catch (e) {
        Busy.hide();
        toast(e.message || 'Immagine non leggibile', 'error');
      }
      return true;
    }),
  );
  onLeave(() => {
    document.removeEventListener('keydown', md.keyh);
    window.removeEventListener('beforeunload', md.unload);
    viewer.destroy();
    clearTimeout(md.pvTimer);
  });

  const nameIn = h('input', { class: 'input', value: doc.base + '-modificato.pdf' });
  md.nameIn = nameIn;
  // estrai pagine: pagina corrente, un elenco («1-3, 5») o le miniature scelte con Ctrl/⌘ o Maiusc
  const xsel = new Set();
  md.xsel = xsel;
  const xs = { remove: false };
  md.xs = xs;
  let xLast = null;
  const xIn = h('input', {
    class: 'input',
    'aria-label': 'Pagine da estrarre',
    placeholder: 'es. 1-3, 5 (vuoto: pagina corrente)',
    oninput: () => {
      xsel.clear();
      md.syncX();
    },
  });
  md.xIn = xIn;
  const xBtn = h('button', { class: 'btn', onclick: () => md.extractPages() }, ic('extract', 18), h('span', {}, 'Estrai la pagina'));
  md.xBtn = xBtn;
  viewer.thumbs.addEventListener(
    'click',
    e => {
      const b = e.target.closest('.v-th');
      if (!b || !(e.ctrlKey || e.metaKey || e.shiftKey)) return;
      e.preventDefault();
      e.stopPropagation();
      const p = viewer.thumbBtns.indexOf(b) + 1;
      if (e.shiftKey && xLast) {
        const [a, z] = [Math.min(xLast, p), Math.max(xLast, p)];
        for (let i = a; i <= z; i++) xsel.add(i);
      } else xsel.has(p) ? xsel.delete(p) : xsel.add(p);
      xLast = p;
      md.syncX();
    },
    true,
  );
  workspace(
    stage,
    h('div', { class: 'ws-main vw ed-main' }, viewer.el),
    [
      propsEl,
      sec('Modifiche', statEl),
      sec(
        'Testo che non si può togliere dal PDF',
        checkbox(
          'Rimuovi definitivamente il testo sottostante',
          st.realRemove,
          v => (st.realRemove = v),
          'Riguarda solo i rari blocchi coperti invece che riscritti (es. testo di una scansione): le pagine interessate vengono ricostruite, così il vecchio testo non resta sotto quello nuovo.',
        ),
      ),
      sec(
        'Estrai pagine',
        xIn,
        h('div', { class: 'muted small' }, 'Puoi anche scegliere le miniature tenendo premuto Ctrl (⌘ su Mac) o Maiusc.'),
        seg(
          [
            ['keep', 'Tienile anche nel documento'],
            ['remove', 'Toglile dal documento'],
          ],
          'keep',
          v => {
            xs.remove = v === 'remove';
          },
        ),
        xBtn,
        h('div', { class: 'muted small' }, 'Le pagine estratte, con le modifiche fatte, diventano un PDF in più da scaricare.'),
      ),
      sec('Nome del file', nameIn),
      h(
        'div',
        { class: 'muted small' },
        'Scorciatoie: ',
        h('span', { class: 'kbd' }, 'Ctrl+B/I/U'),
        ' stile · ',
        h('span', { class: 'kbd' }, 'Ctrl+F'),
        ' trova · ',
        h('span', { class: 'kbd' }, 'Ctrl+Z'),
        ' annulla · ',
        h('span', { class: 'kbd' }, 'M'),
        ' modifica testo · ',
        h('span', { class: 'kbd' }, 'T'),
        ' casella · ',
        h('span', { class: 'kbd' }, 'Canc'),
        ' elimina',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: md.run }, ic('check', 18), 'Applica le modifiche')],
  );
  md.setMode('edittext');
  md.syncX();
  // «Firma qui» dal tasto destro su una pagina: la finestra della firma appena la pagina è pronta (menu-pagina.js)
  const firma = prendiIntento('modifica') === 'firma';
  onLeave(sapFare('firma', () => md.signatureDialog()));
  requestAnimationFrame(() => viewer.render().then(() => firma && md.signatureDialog()));
  setTimeout(() => md.ocrAll(), 250);
  setTimeout(() => md.getUsage(), 800);
  Flow.trackTool(
    // senza effetti: la barra dello spazio di lavoro lo chiede a ogni clic e ogni secondo, e chiudere qui la scrittura
    // in corso la interrompeva subito dopo il doppio clic. Il testo che si sta scrivendo conta finché non è chiuso
    // (Applica chiude la scrittura da sé, in run)
    () => {
      const e = md.editing,
        s = md.snap();
      return e && e.el.innerHTML !== e.h0 ? s + '\u0001' + e.el.innerHTML : s;
    },
    {
      save: () => md.snap(),
      restore: s => {
        md.applica(JSON.parse(s));
        storia.registra();
      },
    },
  );
}
