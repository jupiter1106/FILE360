import { inParallel, keepMoveFocus, makeSortable, openPdf, parallelSlots, pdfWithPages, say, sec, workspace } from './attrezzi-pdf.js';
import { checkbox, clamp, iconBtn, plural, renderPageCanvas, seg, showResult, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { Impose, MMPT, PAPER } from './impose.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument } from './librerie.js';
import { handoff, onLeave } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
import { pageCard } from './strumenti-pagine.js';
import { anteprimaFerma, anteprimaLarga } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-impagina.css';
aggiungiStile(STILE_DEL_MODULO, 'app-impagina');
/* =====================================================================
   Impaginazione: tutte le pagine nello stesso formato (A4…), più pagine per foglio, libretto da
   stampare fronte/retro, margini (per la rilegatura o rifilati), pagine doppie divise in due.
   Un solo «piano» (fogli con le pagine al loro posto) disegna l'anteprima e produce il PDF:
   quello che si vede è quello che si ottiene.
   ===================================================================== */
export async function startImpagina(stage, files, tool, opt = {}) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  // formati delle pagine come si vedono (rotazione e ritaglio compresi)
  const sizes = await withBusy('Lettura delle pagine…', async () => {
    const lib = await PDFDocument.load(doc.bytes, { ignoreEncryption: true, updateMetadata: false });
    return lib.getPages().map(pg => {
      const cb = pg.getCropBox(),
        r = ((pg.getRotation().angle % 360) + 360) % 360;
      return r % 180 ? { w: cb.height, h: cb.width } : { w: cb.width, h: cb.height };
    });
  });
  const mixed = new Set(sizes.map(s => Math.round(Math.min(s.w, s.h) / 6) + 'x' + Math.round(Math.max(s.w, s.h) / 6))).size > 1;
  const doubles = sizes.filter(s => s.w > s.h * 1.1).length;
  // il modo più probabile, dal documento: formati misti → uniforma; scansioni a doppia pagina → dividi
  const st = {
    mode: mixed ? 'uniform' : doubles > N / 2 && N > 1 ? 'split' : 'nup',
    paper: 'a4',
    orient: 'auto',
    fit: 'fit',
    grow: true,
    keepSame: true,
    margin: 0,
    n: 2,
    order: 'rows',
    border: false,
    sig: 0,
    gutter: 0,
    toFold: false,
    mType: 'add',
    bind: 15,
    duplex: false,
    pad: 5,
    cropSame: true,
    splitAll: false,
    splitDir: 'v',
    cut: 0.5,
    rtl: false,
    pscale: '100',
    pct: 100,
    overlap: 10,
    marks: true,
  };
  // tavole più grandi di un A3: si propone la stampa su più fogli
  if (opt.mode === 'poster' || sizes.some(s => Math.max(s.w, s.h) > 1191 * 1.05)) {
    st.mode = 'poster';
    st.margin = 6;
  }
  const MARGIN_DEF = { uniform: 0, nup: 5, booklet: 5, margins: 0, poster: 6 };
  st.margin = MARGIN_DEF[st.mode] ?? 0;
  let crops = null,
    cropsBusy = false;
  const MODES = [
    ['uniform', 'Stesso formato', 'Tutte le pagine in A4 (o in un altro formato), anche scansioni e ricevute di misure diverse.'],
    ['nup', 'Più pagine per foglio', '2, 4, 6 o 9 pagine in un foglio: per stampare risparmiando carta.'],
    ['booklet', 'Libretto', 'Le pagine in ordine per stampare fronte/retro, piegare a metà e pinzare.'],
    ['margins', 'Margini', 'Aggiungi spazio per la rilegatura, o togli i margini bianchi.'],
    ['split', 'Dividi le pagine doppie', 'Scansioni di libri o registri aperti: ogni foglio diventa due pagine.'],
    [
      'poster',
      'Tavola su più fogli',
      'Una tavola grande (A0, A1, A2) stampata in scala reale su fogli A4 o A3, da unire: parti sovrapposte, crocini e nome di ogni foglio.',
    ],
  ];
  const modesEl = h('div', { class: 'levels' });
  const drawModes = () =>
    modesEl.replaceChildren(
      ...MODES.map(([id, name, desc]) =>
        h(
          'button',
          {
            class: 'level' + (st.mode === id ? ' on' : ''),
            dataset: { mode: id },
            onclick: () => {
              if (st.mode === id) return;
              st.mode = id;
              st.margin = MARGIN_DEF[id] ?? 0;
              drawModes();
              drawOpts();
              refresh();
            },
          },
          h('span', { class: 'dot' }),
          h('div', {}, h('b', {}, name), st.mode === id ? h('span', {}, desc) : null),
        ),
      ),
    );
  const opts = h('div', { class: 'opt-stack' });
  const summary = h('div', { class: 'hint' });
  const numIn = (key, min, max, step = 1, unit = 'mm') =>
    h(
      'label',
      { class: 'field grow' },
      unit === 'mm'
        ? { margin: 'Margine (mm)', bind: 'Rilegatura (mm)', pad: 'Bordo lasciato (mm)', gutter: 'Spazio alla piega (mm)', overlap: 'Sovrapposizione (mm)' }[
            key
          ]
        : key === 'pct'
          ? 'Scala (%)'
          : key,
      h('input', {
        class: 'input',
        type: 'number',
        min,
        max,
        step,
        value: st[key],
        oninput: e => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v)) {
            st[key] = clamp(v, min, max);
            refresh();
          }
        },
      }),
    );
  const paperSeg = list =>
    seg(
      list.map(k => [k, k === 'common' ? 'Il più usato' : PAPER[k][2]]),
      st.paper,
      v => {
        st.paper = v;
        refresh();
      },
    );
  function drawOpts() {
    const o = [];
    if (st.mode === 'uniform') {
      o.push(
        sec('Formato', paperSeg(['a4', 'a3', 'a5', 'letter', 'common'])),
        sec(
          'Orientamento',
          seg(
            [
              ['auto', 'Come la pagina'],
              ['port', 'Verticale'],
              ['land', 'Orizzontale'],
            ],
            st.orient,
            v => {
              st.orient = v;
              refresh();
            },
          ),
        ),
        sec(
          'Adattamento',
          seg(
            [
              ['fit', 'Adatta intera'],
              ['fill', 'Riempi il foglio'],
            ],
            st.fit,
            v => {
              st.fit = v;
              drawOpts();
              refresh();
            },
          ),
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            st.fit === 'fit'
              ? 'La pagina entra tutta, centrata: nulla viene tagliato.'
              : 'La pagina copre tutto il foglio: i bordi in eccesso vengono tagliati.',
          ),
        ),
        sec(
          '',
          st.fit === 'fit'
            ? checkbox(
                'Ingrandisci le pagine più piccole',
                st.grow,
                v => {
                  st.grow = v;
                  refresh();
                },
                'Spento: ricevute e foglietti restano a grandezza reale, al centro del foglio.',
              )
            : null,
          checkbox('Lascia com’è chi ha già il formato giusto', st.keepSame, v => {
            st.keepSame = v;
            refresh();
          }),
        ),
        h('div', { class: 'row' }, numIn('margin', 0, 50)),
      );
    } else if (st.mode === 'nup') {
      o.push(
        sec(
          'Pagine per foglio',
          seg(
            [
              [2, '2'],
              [4, '4'],
              [6, '6'],
              [9, '9'],
            ],
            st.n,
            v => {
              st.n = +v;
              refresh();
            },
          ),
        ),
        sec('Foglio', paperSeg(['a4', 'a3', 'letter'])),
        sec(
          'Ordine',
          seg(
            [
              ['rows', 'Per righe'],
              ['cols', 'Per colonne'],
            ],
            st.order,
            v => {
              st.order = v;
              refresh();
            },
          ),
        ),
        sec(
          '',
          checkbox('Bordo intorno a ogni pagina', st.border, v => {
            st.border = v;
            refresh();
          }),
        ),
        h('div', { class: 'row' }, numIn('margin', 0, 30)),
      );
    } else if (st.mode === 'booklet') {
      o.push(
        sec(
          'Foglio di stampa',
          seg(
            [
              ['a4', 'A4 → libretto A5'],
              ['a3', 'A3 → libretto A4'],
            ],
            st.paper,
            v => {
              st.paper = v;
              refresh();
            },
          ),
        ),
        sec(
          'Rilegatura',
          seg(
            [
              [0, 'Libretto unico'],
              [5, 'Fascicoli da 5'],
              [10, 'Fascicoli da 10'],
            ],
            st.sig,
            v => {
              st.sig = +v;
              refresh();
            },
          ),
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            'Con molte pagine un libretto unico non si piega bene: meglio fascicoli da 5 o 10 fogli (20 o 40 pagine), da pinzare e unire uno dopo l’altro.',
          ),
        ),
        sec(
          '',
          checkbox('Pagine accostate alla piega', st.toFold, v => {
            st.toFold = v;
            refresh();
          }),
        ),
        h('div', { class: 'row' }, numIn('margin', 0, 30), numIn('gutter', 0, 30)),
        h('div', { class: 'hint' }, 'Stampa fronte/retro capovolgendo sul ', h('b', {}, 'lato corto'), ', piega a metà e pinza al centro.'),
      );
    } else if (st.mode === 'margins') {
      o.push(
        sec(
          'Cosa fare',
          seg(
            [
              ['add', 'Aggiungi per rilegare'],
              ['crop', 'Togli i margini bianchi'],
            ],
            st.mType,
            v => {
              st.mType = v;
              drawOpts();
              refresh();
            },
          ),
        ),
      );
      if (st.mType === 'add')
        o.push(
          h('div', { class: 'row' }, numIn('bind', 0, 60), numIn('margin', 0, 40)),
          sec(
            '',
            checkbox(
              'Stampa fronte/retro',
              st.duplex,
              v => {
                st.duplex = v;
                refresh();
              },
              'Lo spazio va a sinistra sulle pagine dispari e a destra sulle pari.',
            ),
          ),
          h(
            'div',
            { class: 'muted small' },
            'Il formato delle pagine non cambia: il contenuto si riduce quanto basta per lasciare lo spazio, senza tagliare nulla.',
          ),
        );
      else
        o.push(
          sec(
            'Taglio',
            seg(
              [
                [true, 'Uguale per tutte'],
                [false, 'Pagina per pagina'],
              ],
              st.cropSame,
              v => {
                st.cropSame = v;
                refresh();
              },
            ),
            h(
              'div',
              { class: 'muted small', style: { marginTop: '6px' } },
              st.cropSame ? 'Stesso taglio su tutte le pagine dello stesso formato: restano tutte uguali.' : 'Ogni pagina tagliata attorno al suo contenuto.',
            ),
          ),
          h('div', { class: 'row' }, numIn('pad', 0, 30)),
        );
    } else if (st.mode === 'poster') {
      o.push(
        sec(
          'Fogli della stampante',
          seg(
            [
              ['a4', 'A4'],
              ['a3', 'A3'],
            ],
            st.paper === 'a3' ? 'a3' : 'a4',
            v => {
              st.paper = v;
              refresh();
            },
          ),
        ),
        sec(
          'Scala',
          seg(
            [
              ['100', 'Reale (100%)'],
              ['custom', 'Altra scala'],
              ['fit1', 'Ridotta su un foglio'],
            ],
            st.pscale,
            v => {
              st.pscale = v;
              drawOpts();
              refresh();
            },
          ),
          st.pscale === 'custom' ? h('div', { class: 'row' }, numIn('pct', 5, 400, 1, '%')) : null,
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            st.pscale === '100'
              ? 'Le misure sulla carta sono quelle della tavola: un righello sul foglio stampato dà la scala del disegno. Stampa «a grandezza reale» (100%, senza «adatta alla pagina»).'
              : st.pscale === 'fit1'
                ? 'Tutta la tavola su un solo foglio, ridotta: comoda da leggere, ma non più in scala.'
                : 'Per esempio 50%: una tavola A0 diventa un A2, su meno fogli.',
          ),
        ),
        st.pscale !== 'fit1' ? h('div', { class: 'row' }, numIn('overlap', 0, 30), numIn('margin', 0, 20)) : null,
        st.pscale !== 'fit1'
          ? sec(
              '',
              checkbox(
                'Crocini, linee di unione e nome di ogni foglio',
                st.marks,
                v => {
                  st.marks = v;
                  refresh();
                },
                'Ogni foglio ha il suo nome (A1, A2, B1…): righe con le lettere, colonne con i numeri.',
              ),
            )
          : null,
      );
    } else if (st.mode === 'split') {
      const cutIn = h('input', {
          type: 'range',
          min: 35,
          max: 65,
          value: Math.round(st.cut * 100),
          oninput: () => {
            st.cut = cutIn.value / 100;
            cv.textContent = cutIn.value + '%';
            refresh();
          },
        }),
        cv = h('b', {}, Math.round(st.cut * 100) + '%');
      o.push(
        sec(
          'Pagine da dividere',
          seg(
            [
              [false, `Solo le doppie (${doubles})`],
              [true, 'Tutte'],
            ],
            st.splitAll,
            v => {
              st.splitAll = v;
              drawOpts();
              refresh();
            },
          ),
        ),
        st.splitAll
          ? sec(
              'Taglio',
              seg(
                [
                  ['v', 'Sinistra | destra'],
                  ['h', 'Sopra / sotto'],
                ],
                st.splitDir,
                v => {
                  st.splitDir = v;
                  refresh();
                },
              ),
            )
          : null,
        sec('Posizione del taglio', h('div', { class: 'row' }, cutIn, cv)),
        st.splitDir === 'v' || !st.splitAll
          ? sec(
              '',
              checkbox('Da destra a sinistra (prima la metà destra)', st.rtl, v => {
                st.rtl = v;
                refresh();
              }),
            )
          : null,
      );
    }
    opts.replaceChildren(...o);
  }

  /* ---------- anteprima: i fogli come verranno, con le miniature delle pagine ---------- */
  const mq = ['(max-width:980px) and (min-height:500px)', '(max-width:640px)'].map(q => matchMedia(q));
  const thumbs = new Map(); // pagina → { px, c }: la miniatura e il suo lato lungo
  const thumbOf = (p, px) => {
    let t = thumbs.get(p);
    if (!t || t.px < px) {
      const s = sizes[p];
      t = { px, c: renderPageCanvas(doc.pdfjs, p + 1, Math.min(px > 260 ? 300 : 150, (px / Math.max(s.w, s.h)) * 72)).then(r => r.canvas) };
      thumbs.delete(p);
      thumbs.set(p, t);
      // quelle grandi (telefono) pesano: si tengono solo le ultime
      if (px > 260 && thumbs.size > 8) thumbs.delete(thumbs.keys().next().value);
    }
    return t.c;
  };
  const grid = h('div', { class: 'imp-grid', tabindex: 0, role: 'region', 'aria-label': 'Anteprima del risultato' });
  const LIMIT = 24;
  let drawGen = 0,
    vista = null,
    current = [];
  async function drawSheets(sheets) {
    const gen = ++drawGen,
      larga = anteprimaLarga(), // sul telefono un foglio per volta, largo quanto lo schermo; sui tablet grandi
      grandi = larga || mq[0].matches;
    vista?.disconnect();
    grid.replaceChildren();
    const cards = sheets.slice(0, LIMIT).map((sh, i) => {
      const k = larga ? (innerWidth - 24) / sh.W : (grandi ? 360 : 190) / Math.max(sh.W, sh.H),
        dpr = Math.min(2, devicePixelRatio || 1);
      const c = h('canvas', {
        width: Math.round(sh.W * k * dpr),
        height: Math.round(sh.H * k * dpr),
        style: { width: Math.round(sh.W * k) + 'px', height: Math.round(sh.H * k) + 'px' },
      });
      const fmtName = (() => {
        for (const [, [a, b, n]] of Object.entries(PAPER))
          if ((Math.abs(sh.W - a) < 3 && Math.abs(sh.H - b) < 3) || (Math.abs(sh.W - b) < 3 && Math.abs(sh.H - a) < 3))
            return n + (sh.W > sh.H ? ' orizzontale' : '');
        return `${Math.round(sh.W / MMPT)}×${Math.round(sh.H / MMPT)} mm`;
      })();
      const label = sh.label || (sh.items.length > 1 ? `Foglio ${i + 1}` : `Pagina ${i + 1}`);
      const sub = sh.same
        ? 'invariata'
        : sh.fold
          ? (sh.items.length ? `pagine ${sh.items.map(x => x.p + 1).join(', ')}` : '') +
            (sh.blanks ? (sh.items.length ? ' + ' : '') + (sh.blanks > 1 ? `${sh.blanks} bianche` : 'bianca') : '')
          : sh.items.length > 1
            ? `pagine ${sh.items.map(x => x.p + 1).join(', ')}`
            : sh.half
              ? `pagina ${sh.items[0].p + 1}, ${sh.half === 1 ? 'prima' : 'seconda'} metà`
              : sh.items.length
                ? `da pagina ${sh.items[0].p + 1}`
                : 'bianca';
      grid.append(
        h(
          'figure',
          { class: 'imp-sheet' + (sh.same ? ' same' : '') },
          h('div', { class: 'imp-paper' }, c),
          h('figcaption', {}, h('b', {}, label), h('span', {}, `${fmtName} · ${sub}`)),
        ),
      );
      return [c, sh, k * dpr];
    });
    if (sheets.length > LIMIT) grid.append(h('div', { class: 'imp-more muted' }, `… e ${plural(sheets.length - LIMIT, 'altro foglio', 'altri fogli')}`));
    const disegna = async ([c, sh, k]) => {
      const cx = c.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, c.width, c.height);
      if (sh.fold) {
        cx.strokeStyle = '#c9ccd3';
        cx.setLineDash([4, 4]);
        cx.beginPath();
        cx.moveTo(c.width / 2, 0);
        cx.lineTo(c.width / 2, c.height);
        cx.stroke();
        cx.setLineDash([]);
      }
      for (const it of sh.items) {
        const s = sizes[it.p],
          t = await thumbOf(it.p, grandi ? clamp(Math.ceil((Math.max(s.w, s.h) * it.dst.w * k) / it.src.w), 260, 1600) : 260);
        if (gen !== drawGen) return false;
        const q = t.width / s.w;
        cx.save();
        cx.beginPath();
        cx.rect(it.dst.x * k, it.dst.y * k, it.dst.w * k, it.dst.h * k);
        cx.clip();
        cx.drawImage(t, it.src.x * q, it.src.y * q, it.src.w * q, it.src.h * q, it.dst.x * k, it.dst.y * k, it.dst.w * k, it.dst.h * k);
        cx.restore();
        if (sh.border) {
          cx.strokeStyle = '#999';
          cx.lineWidth = 1;
          cx.strokeRect(it.dst.x * k, it.dst.y * k, it.dst.w * k, it.dst.h * k);
        } else if (sh.items.length > 1 || !sh.same) {
          cx.strokeStyle = 'rgba(0,0,0,.08)';
          cx.lineWidth = 1;
          cx.strokeRect(it.dst.x * k + 0.5, it.dst.y * k + 0.5, it.dst.w * k - 1, it.dst.h * k - 1);
        }
      }
    };
    if (!grandi) {
      for (const f of cards) if ((await disegna(f)) === false) return;
      return;
    }
    // i fogli grandi si disegnano quando si arriva a vederli, uno dopo l'altro
    let coda = Promise.resolve();
    vista = new IntersectionObserver(
      es => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          vista.unobserve(e.target);
          coda = coda.then(() => gen === drawGen && disegna(cards.find(f => f[0] === e.target))).catch(e => console.warn('anteprima', e));
        }
      },
      { rootMargin: '300px 0px' },
    );
    cards.forEach(f => vista.observe(f[0]));
  }
  async function ensureCrops() {
    if (crops || cropsBusy) return;
    cropsBusy = true;
    summary.textContent = 'Ricerca dei margini bianchi…';
    const res = new Array(N);
    let done = 0;
    await inParallel(
      Array.from({ length: N }, (_, i) => i),
      parallelSlots(N),
      async i => {
        res[i] = await Impose.contentBox(doc.pdfjs, i + 1).catch(() => null);
        if (++done % 5 === 0) summary.textContent = `Ricerca dei margini bianchi… ${done} di ${N}`;
      },
    );
    crops = res;
    cropsBusy = false;
    refresh();
  }
  /* ---------- le pagine da impaginare: si scelgono, si tolgono e si riordinano qui (come in Organizza) ---------- */
  let seq = Array.from({ length: N }, (_, i) => i);
  const selP = new Set(),
    cardOf = new Map();
  const isIdentity = () => seq.length === N && seq.every((p, i) => p === i);
  const pgrid = h('div', { class: 'cards imp-pages' });
  const pinfo = h('span', { class: 'muted small imp-pinfo' });
  const delBtn = h('button', { class: 'btn sm', onclick: () => delSel() }, ic('trash', 15), 'Togli le selezionate');
  const allBtn = h(
    'button',
    {
      class: 'btn sm ghost',
      onclick: () => {
        if (selP.size === seq.length) selP.clear();
        else seq.forEach(p => selP.add(p));
        drawPages();
      },
    },
    'Seleziona tutte',
  );
  const resetBtn = h(
    'button',
    {
      class: 'btn sm ghost',
      onclick: () => {
        seq = Array.from({ length: N }, (_, i) => i);
        selP.clear();
        drawPages();
        refresh();
        say('Pagine ripristinate');
      },
    },
    ic('reset', 15),
    'Ripristina',
  );
  const pagesBox = h(
    'details',
    { class: 'imp-pbox', open: (N > 1 && N <= 40) || null },
    h('summary', {}, h('b', {}, 'Pagine da impaginare'), pinfo),
    h(
      'div',
      { class: 'imp-pbar' },
      h(
        'span',
        { class: 'muted small' },
        IS_TOUCH ? 'Tocca per selezionare, tieni premuto per spostare' : 'Clic per selezionare, trascina per cambiare l’ordine',
      ),
      h('span', { class: 'grow' }),
      allBtn,
      delBtn,
      resetBtn,
    ),
    pgrid,
    TOOLS.ordina
      ? h(
          'div',
          { class: 'muted small imp-more' },
          'Ti servono pagine bianche, duplicati o estrazioni? ',
          h(
            'button',
            {
              class: 'linkish',
              onclick: async () => {
                const f = await withBusy(
                  'Preparazione delle pagine…',
                  async () => new File([await pdfWithPages(doc.bytes, seq)], doc.base + '.pdf', { type: 'application/pdf' }),
                );
                if (f) handoff('ordina', f);
              },
            },
            'Apri queste pagine in Organizza',
          ),
        )
      : null,
  );
  function card(p) {
    if (cardOf.has(p)) return cardOf.get(p);
    const c = pageCard(doc, p + 1, { sortKey: 'p' + p, label: `Pagina ${p + 1}` });
    c.el.classList.add('selectable');
    c.el.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      selP.has(p) ? selP.delete(p) : selP.add(p);
      drawPages();
    });
    c.el.append(
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('left', 'Sposta indietro', () => move(p, -1)),
        iconBtn('trash', 'Togli questa pagina', () => {
          if (seq.length < 2) return toast('Resta almeno una pagina', 'error');
          seq = seq.filter(x => x !== p);
          selP.delete(p);
          drawPages();
          refresh();
          say(`Pagina ${p + 1} tolta`);
        }),
        iconBtn('right', 'Sposta avanti', () => move(p, 1)),
      ),
    );
    cardOf.set(p, c.el);
    return c.el;
  }
  function move(p, d) {
    const i = seq.indexOf(p),
      j = i + d;
    if (i < 0 || j < 0 || j >= seq.length) return;
    seq.splice(i, 1);
    seq.splice(j, 0, p);
    drawPages();
    refresh();
    keepMoveFocus(
      card(p),
      d < 0 ? 'Sposta indietro' : 'Sposta avanti',
      d < 0 ? 'Sposta avanti' : 'Sposta indietro',
      `Pagina ${p + 1}: posizione ${j + 1} di ${seq.length}`,
    );
  }
  function delSel() {
    if (!selP.size) return;
    if (selP.size >= seq.length) return toast('Resta almeno una pagina: deselezionane qualcuna', 'error');
    const n = selP.size;
    seq = seq.filter(p => !selP.has(p));
    selP.clear();
    drawPages();
    refresh();
    say(plural(n, 'pagina tolta', 'pagine tolte'));
  }
  function drawPages() {
    pgrid.replaceChildren(...seq.map(card));
    seq.forEach((p, i) => {
      const el = card(p);
      el.classList.toggle('sel', selP.has(p));
      const [l, , r] = el.querySelectorAll('.card-acts .icon-btn');
      if (l) l.disabled = i === 0;
      if (r) r.disabled = i === seq.length - 1;
    });
    const gone = N - seq.length;
    pinfo.textContent = ` · ${plural(seq.length, 'pagina', 'pagine')}${gone ? `, ${plural(gone, 'tolta', 'tolte')}` : ''}${!gone && !isIdentity() ? ', in un ordine nuovo' : ''}${selP.size ? ` · ${selP.size} selezionate` : ''}`;
    delBtn.disabled = !selP.size;
    resetBtn.disabled = isIdentity();
    allBtn.textContent = selP.size === seq.length ? 'Deseleziona' : 'Seleziona tutte';
  }
  makeSortable(pgrid, keys => {
    seq = keys.map(k => +k.slice(1));
    drawPages();
    refresh();
  });
  drawPages();

  function refresh() {
    if (st.mode === 'margins' && st.mType === 'crop' && !crops) {
      ensureCrops();
      grid.replaceChildren(h('div', { class: 'muted', style: { padding: '24px' } }, 'Ricerca dei margini bianchi…'));
      return;
    }
    // si impagina la sequenza scelta: indici della sequenza → pagine originali
    let sheets;
    try {
      sheets = Impose.plan(
        seq.map(i => sizes[i]),
        st,
        crops ? seq.map(i => crops[i]) : null,
      );
      sheets.forEach(sh =>
        sh.items.forEach(it => {
          it.p = seq[it.p];
        }),
      );
    } catch (e) {
      console.error(e);
      summary.textContent = e.message;
      return;
    }
    current = sheets;
    const changed = sheets.filter(s => !s.same).length;
    const blanks = sheets.reduce((t, s) => t + (s.blanks || 0), 0);
    const NS = seq.length;
    summary.textContent =
      st.mode === 'nup'
        ? `${plural(NS, 'pagina', 'pagine')} su ${plural(sheets.length, 'foglio', 'fogli')}.`
        : st.mode === 'booklet'
          ? `${plural(sheets.length / 2, 'foglio', 'fogli')} da stampare fronte/retro${blanks ? `, con ${plural(blanks, 'pagina bianca aggiunta', 'pagine bianche aggiunte')} in fondo` : ''}.`
          : st.mode === 'split'
            ? sheets.length === NS
              ? 'Nessuna pagina da dividere: scegli «Tutte» per dividerle comunque.'
              : `${plural(NS, 'pagina', 'pagine')} diventano ${sheets.length}.`
            : st.mode === 'poster'
              ? st.pscale === 'fit1'
                ? `${plural(NS, 'pagina', 'pagine')} ridott${NS === 1 ? 'a' : 'e'} su ${plural(sheets.length, 'foglio', 'fogli')} ${st.paper === 'a3' ? 'A3' : 'A4'}.`
                : (() => {
                    const P = sheets[0]?.poster;
                    return (
                      `${plural(sheets.length, 'foglio', 'fogli')} ${st.paper === 'a3' ? 'A3' : 'A4'} da stampare${P && NS === 1 ? ` (${P.cols} × ${P.rows})` : ''}, in scala ${st.pscale === '100' ? 'reale' : st.pct + '%'}: ` +
                      `unisci i fogli sovrapponendoli fino alle linee tratteggiate.`
                    );
                  })()
              : !changed
                ? isIdentity()
                  ? 'Le pagine sono già a posto: non cambia nulla.'
                  : 'Il formato resta lo stesso; cambiano le pagine scelte e il loro ordine.'
                : `${plural(changed, 'pagina cambia', 'pagine cambiano')} su ${NS}.`;
    drawSheets(sheets);
  }
  drawModes();
  drawOpts();
  const ws = workspace(
    stage,
    h(
      'div',
      { class: 'ws-main imp' },
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, `${doc.name} · ${plural(N, 'pagina', 'pagine')}`),
        h('div', { class: 'muted small' }, 'Anteprima del risultato'),
      ),
      pagesBox,
      grid,
    ),
    [sec('Cosa vuoi fare', modesEl), opts, summary],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('layout', 18), 'Impagina')],
  );
  // su telefono e tablet il risultato resta fermo in alto, con la sua spiegazione; le pagine da scegliere vanno con le opzioni
  onLeave(anteprimaFerma(ws));
  const posto = () => {
    const [barra, lato] = [ws.querySelector('.toolbar'), ws.querySelector('.side-scroll')];
    if (mq[0].matches) {
      barra.append(summary);
      lato.append(pagesBox);
    } else {
      lato.append(summary);
      barra.after(pagesBox);
    }
  };
  posto();
  if (mq[0].matches) pagesBox.open = false;
  const cambia = () => {
    posto();
    if (current.length) drawSheets(current);
  };
  mq.forEach(m => m.addEventListener('change', cambia));
  onLeave(() => {
    mq.forEach(m => m.removeEventListener('change', cambia));
    vista?.disconnect();
  });
  Flow.trackTool(() => JSON.stringify(isIdentity() ? st : { ...st, seq }), {
    restore: s => {
      const { seq: ordine, ...scelte } = JSON.parse(s);
      Object.assign(st, scelte);
      // le pagine tolte o spostate qui
      if (ordine?.length) seq = ordine.filter(p => p < N);
      drawPages();
      drawModes();
      drawOpts();
      refresh();
    },
  });
  refresh();

  async function run() {
    const sheets = current;
    if (!sheets.length) return toast('Niente da impaginare', 'error');
    if (sheets.every(s => s.same) && isIdentity()) return toast('Le pagine sono già a posto: non c’è nulla da cambiare.');
    await withBusy(
      'Impaginazione…',
      async () => {
        // pagine tolte o riordinate: prima un PDF con le pagine scelte, nell'ordine scelto (segnalibri e moduli restano)
        let src = doc.bytes,
          plan = sheets;
        if (!isIdentity()) {
          src = await pdfWithPages(doc.bytes, seq);
          const at = new Map(seq.map((p, i) => [p, i]));
          plan = sheets.map(sh => ({ ...sh, items: sh.items.map(it => ({ ...it, p: at.get(it.p) })) }));
        }
        const bytes = await Impose.build(src, plan, { onProgress: f => Busy.set(f, `${Math.round(f * 100)}%`) });
        const suffix = {
          uniform: st.paper === 'common' ? 'uniforme' : PAPER[st.paper][2].toLowerCase(),
          nup: `${st.n}-per-foglio`,
          booklet: 'libretto',
          margins: st.mType === 'add' ? 'margini' : 'rifilato',
          split: 'pagine-singole',
        }[st.mode];
        const note =
          st.mode === 'booklet'
            ? 'Stampa fronte/retro capovolgendo sul lato corto, in scala 100% (senza «adatta alla pagina»), poi piega a metà e pinza.'
            : st.mode === 'nup'
              ? 'Le note e i campi compilati sono stampati nelle pagine; i link non sono più cliccabili.'
              : undefined;
        showResult([{ name: `${doc.base}-${suffix}.pdf`, bytes }], { note });
      },
      { job: true },
    );
  }
}
