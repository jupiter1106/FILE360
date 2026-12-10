import {
  Busy,
  Errors,
  MAX_CANVAS_PX,
  canvasToBytes,
  carica,
  checkbox,
  clamp,
  fmtSize,
  iconBtn,
  isImage,
  lazyThumb,
  loadLib,
  modal,
  pdfSafe,
  plural,
  renderPageCanvas,
  saveDoc,
  seg,
  setText,
  showResult,
  stripExt,
  toast,
  toastActions,
  withBusy,
} from './00-avvio.js';
import { TOOLS, acceptFiles, handoff, onLeave } from './01-motore-testo-pdf.js';
import { Flow } from './15-anteprima-documento-attivo-progetti.js';
import {
  BASELINE,
  FONT_CSS,
  FONT_LABEL,
  ensurePdf,
  fontCache,
  hexToRgb,
  inParallel,
  keepMoveFocus,
  makeSortable,
  measureBaselines,
  openPdf,
  pageTransform,
  parallelSlots,
  parseRanges,
  posMap,
  rangesText,
  sec,
  showExtracted,
  storiaModifiche,
  tick,
  workspace,
} from './attrezzi-pdf.js';
import { DocStruct } from './docstruct.js';
import { IS_TOUCH, h, ic } from './fondamenta.js';
import { addFramePage, decodeImageFile, layoutImage } from './immagini.js';
import { PDFDocument, PDFLib, degrees } from './librerie.js';
import { Viewer } from './visore.js';
/* file360 · strumenti sulle pagine: Unisci, Dividi, Comprimi, Ruota, Numeri di pagina, Immagini in PDF, Ordina. Caricati con lo strumento (carica). */
/* ----------------------------- IMMAGINI IN PDF ---------------------- */
export async function startImages(stage, files, tool) {
  const items = [];
  let seq = 0;
  const urls = [];
  onLeave(() => urls.forEach(u => URL.revokeObjectURL(u)));
  const st = { size: 'a4', orient: 'auto', margin: 'small', quality: 'orig', output: 'one' };
  const grid = h('div', { class: 'cards' });
  const cardEls = new Map();
  const picker = h('input', {
    type: 'file',
    accept: tool.accept,
    multiple: true,
    hidden: true,
    onchange: async () => {
      const f = acceptFiles(tool, picker.files);
      picker.value = '';
      if (f.length) await addFiles(f);
    },
  });
  const addCard = h(
    'button',
    { class: 'card add-card', onclick: () => picker.click() },
    ic('plus', 30),
    'Aggiungi foto',
    h('span', { class: 'small muted' }, 'o trascinale qui'),
  );
  const nameIn = h('input', { class: 'input', value: 'immagini.pdf' });
  const summary = h('div', { class: 'muted small' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('image', 18), 'Converti in PDF');

  async function addFiles(list) {
    let bad = 0;
    Busy.show('Lettura delle immagini…');
    try {
      for (const [i, f] of list.entries()) {
        Busy.set(i / list.length, `${f.name}${/\.hei[cf]$/i.test(f.name) ? ' (conversione HEIC…)' : ''}`);
        await tick();
        try {
          const frames = await decodeImageFile(f);
          frames.forEach((fr, k) => {
            urls.push(fr.url);
            items.push({
              key: 'i' + ++seq,
              fr,
              rot: 0,
              name: frames.length > 1 ? `${f.name} · p. ${k + 1}` : f.name,
              size: f.size,
              fmt: (f.name.match(/\.([^.]+)$/)?.[1] || 'img').toUpperCase(),
            });
          });
        } catch (e) {
          bad++;
          Errors.show(e, { file: f, skipped: list.length > 1 });
        }
      }
    } finally {
      Busy.hide();
    }
    if (items.length && nameIn.value === 'immagini.pdf') nameIn.value = stripExt(items[0].name.split(' · ')[0]) + '.pdf';
    render();
    return bad;
  }
  function preview(it, el) {
    const box = el.querySelector('.thumb');
    const rot = it.rot % 360,
      vw = rot % 180 ? it.fr.h : it.fr.w,
      vh = rot % 180 ? it.fr.w : it.fr.h;
    const L = layoutImage(vw, vh, st);
    const k = Math.min(130 / L.pw, 170 / L.ph);
    const pg = box.querySelector('.ipage'),
      img = pg.querySelector('img');
    Object.assign(pg.style, { width: L.pw * k + 'px', height: L.ph * k + 'px' });
    const top = L.ph - L.by - L.dh;
    const cx = (L.bx + L.dw / 2) * k,
      cy = (top + L.dh / 2) * k;
    const w = (rot % 180 ? L.dh : L.dw) * k,
      hh = (rot % 180 ? L.dw : L.dh) * k;
    Object.assign(img.style, { left: cx - w / 2 + 'px', top: cy - hh / 2 + 'px', width: w + 'px', height: hh + 'px', transform: `rotate(${rot}deg)` });
  }
  function cardFor(it) {
    if (cardEls.has(it.key)) return cardEls.get(it.key);
    const turn = d => {
      it.rot = (it.rot + d + 360) % 360;
      preview(it, el);
    };
    const el = h(
      'div',
      { class: 'card', draggable: true, dataset: { sort: it.key } },
      h('span', { class: 'badge' }),
      h(
        'button',
        {
          class: 'icon-btn card-x',
          title: 'Rimuovi',
          onclick: e => {
            e.stopPropagation();
            items.splice(items.indexOf(it), 1);
            cardEls.delete(it.key);
            render();
          },
        },
        ic('x', 14, 2.4),
      ),
      h('div', { class: 'thumb' }, h('div', { class: 'ipage' }, h('img', { src: it.fr.url, alt: '', draggable: false }))),
      h(
        'div',
        { class: 'card-meta' },
        h('div', { class: 'card-name', title: it.name }, it.name),
        h('div', { class: 'muted small' }, `${it.fmt} · ${it.fr.w}×${it.fr.h} px`),
      ),
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('rotl', 'Ruota a sinistra', () => turn(-90)),
        iconBtn('rotate', 'Ruota a destra', () => turn(90)),
      ),
    );
    el._look = { urls: [it.fr.url], p: 1, label: it.name, rot: () => it.rot };
    el.querySelector('.thumb').append(lookBtn(el));
    cardEls.set(it.key, el);
    return el;
  }
  function render() {
    grid.replaceChildren(...items.map(cardFor), addCard);
    items.forEach((it, i) => {
      const el = cardFor(it);
      el.querySelector('.badge').textContent = i + 1;
      preview(it, el);
    });
    summary.textContent = items.length
      ? `${plural(items.length, 'immagine', 'immagini')} → ${st.output === 'one' ? `1 PDF di ${plural(items.length, 'pagina', 'pagine')}` : plural(items.length, 'PDF separato', 'PDF separati')}`
      : 'Nessuna immagine';
    runBtn.disabled = !items.length;
    orientSec.hidden = st.size === 'fit';
    nameSec.hidden = st.output !== 'one';
  }
  makeSortable(grid, keys => {
    items.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
    render();
  });
  const opt = (key, options) =>
    seg(options, st[key], v => {
      st[key] = v;
      render();
    });
  const orientSec = sec(
    'Orientamento',
    opt('orient', [
      ['auto', 'Automatico'],
      ['portrait', 'Verticale'],
      ['landscape', 'Orizzontale'],
    ]),
  );
  const nameSec = sec('Nome del file', nameIn);
  const main = h(
    'div',
    {
      class: 'ws-main',
      ondragover: e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      },
      ondrop: e => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          const f = acceptFiles(tool, e.dataTransfer.files);
          if (f.length) addFiles(f);
        }
      },
    },
    h(
      'div',
      { class: 'toolbar' },
      h(
        'div',
        { class: 'tb-title' },
        IS_TOUCH ? 'Anteprima delle pagine · tieni premuta una foto per spostarla' : 'Anteprima delle pagine · trascina per riordinare',
      ),
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            items.sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
            render();
          },
        },
        ic('az', 16),
        'Ordina A→Z',
      ),
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            items.reverse();
            render();
          },
        },
        ic('swap', 16),
        'Inverti',
      ),
    ),
    grid,
    picker,
  );
  workspace(
    stage,
    main,
    [
      sec('Riepilogo', summary),
      sec(
        'Formato pagina',
        opt('size', [
          ['a4', 'A4'],
          ['letter', 'Lettera'],
          ['a3', 'A3'],
          ['fit', 'Come la foto'],
        ]),
      ),
      orientSec,
      sec(
        'Margini',
        opt('margin', [
          ['none', 'Nessuno'],
          ['small', 'Piccoli'],
          ['large', 'Ampi'],
        ]),
      ),
      sec(
        'Qualità',
        opt('quality', [
          ['orig', 'Originale'],
          ['small', 'Compatta (email)'],
        ]),
        h('div', { class: 'muted small' }, 'Originale mantiene la piena risoluzione delle foto. Compatta riduce il peso, ideale per email e PEC.'),
      ),
      sec(
        'Risultato',
        opt('output', [
          ['one', 'Un unico PDF'],
          ['many', 'Un PDF per immagine'],
        ]),
      ),
      nameSec,
      h(
        'div',
        { class: 'hint' },
        'Formati supportati: JPG, PNG, HEIC/HEIF (iPhone), TIFF anche multipagina, WebP, GIF, BMP, AVIF. Le foto da telefono vengono raddrizzate automaticamente.',
      ),
    ],
    [runBtn],
  );
  const bad = await addFiles(files);
  if (!items.length) throw new Error(bad ? 'Nessuna immagine leggibile tra quelle scelte' : 'Nessuna immagine');

  async function run() {
    if (!items.length) return;
    const opts = { size: st.size, orient: st.orient, margin: st.margin, quality: st.quality };
    await withBusy(
      'Conversione in corso…',
      async () => {
        const outs = [];
        let one = st.output === 'one' ? await PDFDocument.create() : null;
        for (const [i, it] of items.entries()) {
          Busy.check();
          Busy.set(i / items.length, `Immagine ${i + 1} di ${items.length}`);
          const pdf = one || (await PDFDocument.create());
          await addFramePage(pdf, it.fr, { ...opts, rot: it.rot });
          if (!one) {
            const base = stripExt(it.name.replace(/ · p\. (\d+)$/, '')),
              page = it.name.match(/ · p\. (\d+)$/)?.[1];
            const clash = items.some(o => o !== it && stripExt(o.name.split(' · ')[0]) === base && o.fmt !== it.fmt);
            outs.push({ name: base + (clash ? '-' + it.fmt.toLowerCase() : '') + (page ? '-p' + page : '') + '.pdf', bytes: await saveDoc(pdf) });
          }
          await tick();
        }
        if (one) {
          Busy.set(1, 'Salvataggio…');
          outs.push({ name: ensurePdf(nameIn.value), bytes: await saveDoc(one), info: plural(items.length, 'pagina', 'pagine') });
        }
        showResult(outs, { zipName: 'immagini-pdf.zip' });
      },
      { cancellable: true },
    );
  }
}

/* ----------------------------- UNISCI ------------------------------ */
export async function startMerge(stage, files, tool) {
  const items = [];
  let seq = 0;
  const cardEls = new Map();
  const grid = h('div', { class: 'cards' });
  const picker = h('input', {
    type: 'file',
    accept: tool.accept,
    multiple: true,
    hidden: true,
    onchange: async () => {
      const f = acceptFiles(tool, picker.files);
      picker.value = '';
      if (f.length) await addFiles(f);
    },
  });
  const addCard = h(
    'button',
    { class: 'card add-card', onclick: () => picker.click() },
    ic('plus', 30),
    'Aggiungi file',
    h('span', { class: 'small muted' }, 'o trascinali qui'),
  );
  const nameIn = h('input', { class: 'input', value: 'documento-unito.pdf' });
  const summary = h('div', { class: 'muted small' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('merge', 18), 'Unisci PDF');

  async function makeItem(f) {
    if (isImage(f)) {
      const frames = await decodeImageFile(f);
      onLeave(() => frames.forEach(fr => URL.revokeObjectURL(fr.url)));
      return { key: 'k' + ++seq, kind: 'img', file: f, name: f.name, size: f.size, pages: frames.length, frames, url: frames[0].url };
    }
    const d = await openPdf(f);
    return { key: 'k' + ++seq, kind: 'pdf', file: f, name: f.name, size: f.size, pages: d.numPages, doc: d };
  }
  async function addFiles(list, first = false) {
    Busy.show('Lettura dei file…');
    const errs = [];
    try {
      for (const [i, f] of list.entries()) {
        Busy.set(i / list.length, f.name);
        try {
          items.push(await makeItem(f));
        } catch (e) {
          errs.push([e, f]);
        }
      }
    } finally {
      Busy.hide();
    }
    if (first && !items.length && errs.length) {
      const e = errs[0][0];
      e.file = errs[0][1];
      throw e;
    }
    errs.forEach(([e, f]) => Errors.show(e, { file: f, skipped: items.length > 0 }));
    if (items.length && nameIn.value === 'documento-unito.pdf') nameIn.value = stripExt(items[0].name) + '-unito.pdf';
    render();
  }
  function cardFor(it) {
    if (cardEls.has(it.key)) return cardEls.get(it.key);
    const thumb = h('div', { class: 'thumb' });
    if (it.kind === 'pdf') thumb.append(lazyThumb(it.doc.pdfjs, 1, h('canvas'), 130, 170));
    else thumb.append(h('img', { src: it.url, alt: '' }));
    const el = h(
      'div',
      { class: 'card', draggable: true, dataset: { sort: it.key } },
      h('span', { class: 'badge' }),
      h(
        'button',
        {
          class: 'icon-btn card-x',
          title: 'Rimuovi',
          onclick: e => {
            e.stopPropagation();
            const i = items.indexOf(it);
            if (i >= 0) items.splice(i, 1);
            cardEls.delete(it.key);
            render();
          },
        },
        ic('x', 14, 2.4),
      ),
      thumb,
      h(
        'div',
        { class: 'card-meta' },
        h('div', { class: 'card-name', title: it.name }, it.name),
        h(
          'div',
          { class: 'muted small' },
          (it.kind === 'img' ? (it.pages > 1 ? `Immagine · ${it.pages} pagine` : 'Immagine') : plural(it.pages, 'pagina', 'pagine')) + ' · ' + fmtSize(it.size),
        ),
      ),
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('left', 'Sposta prima', () => moveIt(it, -1)),
        iconBtn('right', 'Sposta dopo', () => moveIt(it, 1)),
      ),
    );
    // anteprima grande: tutte le pagine del file, con il suo nome
    el._look = {
      ...(it.kind === 'pdf' ? { pdfjs: it.doc.pdfjs } : { urls: it.frames.map(f => f.url) }),
      pages: Array.from({ length: it.pages }, (_, k) => k + 1),
      label: p => (it.pages > 1 ? `${it.name} · pagina ${p} di ${it.pages}` : it.name),
    };
    thumb.append(lookBtn(el));
    cardEls.set(it.key, el);
    return el;
  }
  function moveIt(it, d) {
    const i = items.indexOf(it),
      j = i + d;
    if (i < 0 || j < 0 || j >= items.length) return;
    items.splice(i, 1);
    items.splice(j, 0, it);
    render();
    keepMoveFocus(
      cardFor(it),
      d < 0 ? 'Sposta prima' : 'Sposta dopo',
      d < 0 ? 'Sposta dopo' : 'Sposta prima',
      `${it.name}: posizione ${j + 1} di ${items.length}`,
    );
  }
  function render() {
    grid.replaceChildren(...items.map(cardFor), addCard);
    items.forEach((it, i) => {
      const c = cardFor(it);
      c.querySelector('.badge').textContent = i + 1;
      const [l, r] = c.querySelectorAll('.card-acts .icon-btn');
      if (l) l.disabled = i === 0;
      if (r) r.disabled = i === items.length - 1;
    });
    const pages = items.reduce((s, it) => s + it.pages, 0);
    summary.textContent = items.length ? `${plural(items.length, 'file', 'file')} · ${plural(pages, 'pagina', 'pagine')} in totale` : 'Nessun file';
    runBtn.disabled = !items.length;
  }
  makeSortable(grid, keys => {
    items.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
    render();
  });
  const main = h(
    'div',
    {
      class: 'ws-main',
      ondragover: e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      },
      ondrop: e => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          const f = acceptFiles(tool, e.dataTransfer.files);
          if (f.length) addFiles(f);
        }
      },
    },
    h(
      'div',
      { class: 'toolbar' },
      h('div', { class: 'tb-title' }, IS_TOUCH ? 'Tieni premuta una scheda per spostarla' : 'Trascina le schede per cambiare l’ordine'),
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            items.sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
            render();
          },
        },
        ic('az', 16),
        'Ordina A→Z',
      ),
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            items.reverse();
            render();
          },
        },
        ic('swap', 16),
        'Inverti',
      ),
    ),
    grid,
    picker,
  );
  workspace(
    stage,
    main,
    [
      sec('Riepilogo', summary),
      sec('Nome del file finale', nameIn),
      h(
        'div',
        { class: 'hint' },
        'Le immagini vengono inserite come pagine A4 (verticali o orizzontali in base alla forma). Puoi mescolare PDF e immagini liberamente.',
      ),
    ],
    [runBtn],
  );
  await addFiles(files, true);

  async function run() {
    if (!items.length) return;
    if (items.length === 1 && items[0].kind === 'pdf') return toast('Aggiungi almeno un altro file da unire', 'error');
    await withBusy(
      'Unione in corso…',
      async () => {
        const out = await PDFDocument.create(),
          parts = [];
        for (const [i, it] of items.entries()) {
          Busy.set(i / items.length, it.name);
          const at = out.getPageCount();
          if (it.kind === 'pdf') {
            const src = await loadLib(it.doc.bytes);
            const pages = await out.copyPages(src, src.getPageIndices());
            pages.forEach(p => out.addPage(p));
            parts.push({ src, map: k => at + k, title: stripExt(it.name), first: at });
          } else {
            for (const fr of it.frames) await addFramePage(out, fr, { size: 'a4', orient: 'auto', margin: 24 });
            parts.push({ src: null, title: stripExt(it.name), first: at });
          }
          await tick();
        }
        // segnalibri: uno per file con il suo nome, e sotto i segnalibri che il file aveva; allegati di tutti i file
        {
          const items2 = parts.map(p => ({ title: p.title, page: p.first, top: null, kids: p.src ? DocStruct.remap(DocStruct.outline(p.src), p.map) : [] }));
          try {
            DocStruct.writeOutline(out, items2);
          } catch (e) {
            console.warn('segnalibri', e);
          }
          try {
            DocStruct.copyAttachments(
              out,
              parts.filter(p => p.src).map(p => ({ src: p.src, items: DocStruct.attachments(p.src) })),
            );
          } catch (e) {
            console.warn('allegati', e);
          }
          try {
            DocStruct.tags(
              out,
              parts.filter(p => p.src),
            );
          } catch (e) {
            console.warn('tag', e);
            out.catalog.delete(PDFLib.PDFName.of('StructTreeRoot'));
          }
        }
        Busy.set(1, 'Salvataggio…');
        const bytes = await saveDoc(out);
        showResult([{ name: ensurePdf(nameIn.value), bytes, info: plural(out.getPageCount(), 'pagina', 'pagine') }]);
      },
      { job: true },
    );
  }
}

/* ----------------------------- shared page grid --------------------------- */
export function pageCard(doc, pageNo, { extraRot = 0, sortKey = null, label = null } = {}) {
  const canvas = lazyThumb(doc.pdfjs, pageNo, h('canvas'), 130, 170);
  const thumb = h('div', { class: 'thumb' }, canvas);
  const el = h(
    'div',
    { class: 'card', draggable: sortKey ? true : null, dataset: sortKey ? { sort: sortKey } : null },
    thumb,
    h('div', { class: 'page-label' }, label ?? `Pagina ${pageNo}`),
  );
  // anteprima grande: le miniature sono piccole per capire che pagina è
  el._look = { pdfjs: doc.pdfjs, p: pageNo, label: label ?? `Pagina ${pageNo}`, rot: () => el._rot || 0 };
  thumb.append(lookBtn(el));
  return { el, canvas, thumb };
}

/* pulsante «Ingrandisci» su una miniatura: apre l'anteprima grande e scorre fra le schede della stessa griglia, nell'ordine in cui sono */
function lookBtn(card) {
  const L = card._look,
    name = typeof L.label === 'function' ? (L.pages ? L.label(1).split(' · ')[0] : L.label()) : L.label;
  return h(
    'button',
    {
      class: 'card-look',
      title: 'Ingrandisci (anteprima grande)',
      'aria-label':
        'Ingrandisci ' +
        (/^(Pagina|Originale)\b/.test(name)
          ? name
              .toLowerCase()
              .replace(/^originale/, 'la pagina originale')
              .replace(/^pagina/, 'la pagina')
          : name),
      onpointerdown: e => e.stopPropagation(),
      onmousedown: e => e.stopPropagation(),
      onclick: e => {
        e.stopPropagation();
        e.preventDefault();
        const grid = card.parentElement,
          cards = grid ? [...grid.children].filter(c => c._look) : [card];
        const list = cards.flatMap(c => (c._look.pages || [c._look.p]).map(p => ({ ...c._look, p, card: c })));
        const k = list.findIndex(x => x.card === card);
        PageLook.open(list, Math.max(0, k));
      },
    },
    ic('zoomin', 16),
  );
}

/* ----------------------------- DIVIDI ------------------------------ */
export async function startSplit(stage, files, tool, opt = {}) {
  const { SplitAuto } = await carica('SplitAuto'); // «per documento»: tagli e nomi trovati leggendo le pagine
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const st = {
    mode: opt.auto && N > 1 ? 'auto' : 'ranges',
    every: 1,
    ranges:
      N > 1
        ? [
            [1, Math.ceil(N / 2)],
            [Math.ceil(N / 2) + 1, N],
          ]
            .map(([a, b]) => (a === b ? String(a) : `${a}-${b}`))
            .join(', ')
        : '1',
    sel: new Set(),
    selMode: 'one',
    by: 'auto',
    byText: '',
    dropBlank: true,
    files: 2,
    counts: null,
  };
  if (N <= 1) st.mode = 'select';
  // «in N file»: quante pagine in ciascun file (parti uguali di base; l'ultimo prende il resto)
  const evenCounts = n => {
    n = clamp(n | 0, 1, N);
    const b = Math.floor(N / n),
      r = N % n;
    return Array.from({ length: n }, (_, k) => b + (k < r ? 1 : 0));
  };
  st.counts = evenCounts(st.files);
  // «per documento»: lettura delle pagine (una volta), tagli trovati da soli e corretti a mano, nomi dal contenuto
  const auto = { info: null, busy: false, prog: '', add: new Set(), del: new Set(), names: [] };
  async function readAuto() {
    if (auto.info || auto.busy) return;
    auto.busy = true;
    update();
    // il motore OCR arriva solo quando si leggono davvero le pagine (non all'apertura dello strumento)
    let makeOcrWorker;
    try {
      ({ makeOcrWorker } = await carica('makeOcrWorker'));
    } catch (e) {
      auto.busy = false;
      update();
      Errors.show(e);
      return;
    }
    let w = null;
    const getWorker = () => (w ||= makeOcrWorker(new Set(['ita']), 300));
    let alive = true;
    onLeave(() => {
      alive = false;
      w?.then(x => x.terminate()).catch(() => {});
    });
    try {
      auto.info = await SplitAuto.analyze(doc, {
        getWorker,
        alive: () => alive,
        onProg: (f, m) => {
          auto.prog = m;
          summary.textContent = m;
        },
      });
    } catch (e) {
      console.error(e);
      toast('Lettura delle pagine non riuscita: ' + e.message, 'error');
    } finally {
      auto.busy = false;
      w?.then(x => x.terminate()).catch(() => {});
      w = null;
    }
    if (alive) {
      drawOpts();
      update();
    }
  }
  function autoGroups() {
    const S = SplitAuto.starts(auto.info, { by: st.by, text: st.byText });
    for (let p = 2; p <= N; p++) {
      if (auto.add.has(p)) S[p - 1] = true;
      if (auto.del.has(p)) S[p - 1] = false;
    }
    const g = [];
    S.forEach((s, i) => {
      if (st.dropBlank && auto.info[i].blank) return;
      if (s || !g.length) g.push([]);
      g[g.length - 1].push(i + 1);
    });
    return g.filter(x => x.length);
  }
  const COLORS = ['#7C5CFC', '#1E88E5', '#0FA38F', '#F2711C', '#E5484D', '#A855F7', '#22A06B', '#D4A017', '#3E63DD', '#DB2777'];
  const cards = [];
  const grid = h('div', { class: 'cards' });
  for (let p = 1; p <= N; p++) {
    const c = pageCard(doc, p);
    c.tag = h('div', { class: 'group-tag' });
    c.el.append(c.tag);
    c.el.addEventListener('click', () => {
      if (st.mode === 'auto' && auto.info && p > 1) {
        const on = c.el.classList.contains('cut');
        if (on) {
          auto.add.delete(p);
          auto.del.add(p);
        } else {
          auto.del.delete(p);
          auto.add.add(p);
        }
        auto.names = [];
        update();
        drawNames();
        return;
      }
      if (st.mode !== 'select') return;
      st.sel.has(p) ? st.sel.delete(p) : st.sel.add(p);
      update();
    });
    cards.push(c);
    grid.append(c.el);
  }
  const err = h('div', { class: 'err-text' });
  const summary = h('div', { class: 'hint' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('split', 18), 'Dividi PDF');
  const opts = h('div', { class: 'sec' });

  function groups() {
    if (st.mode === 'auto') {
      if (!auto.info) throw new Error(auto.busy ? auto.prog || 'Lettura delle pagine…' : 'Lettura delle pagine…');
      return autoGroups();
    }
    if (st.mode === 'each') return Array.from({ length: N }, (_, i) => [i + 1]);
    if (st.mode === 'every') {
      const n = Math.max(1, st.every | 0),
        g = [];
      for (let i = 1; i <= N; i += n) g.push(Array.from({ length: Math.min(n, N - i + 1) }, (_, k) => i + k));
      return g;
    }
    if (st.mode === 'ranges') return parseRanges(st.ranges, N);
    if (st.mode === 'files') {
      if (st.counts.some(c => !(c >= 1))) throw new Error('Ogni file deve avere almeno una pagina');
      const tot = st.counts.reduce((a, b) => a + b, 0);
      if (tot !== N)
        throw new Error(
          tot < N
            ? `Mancano ${plural(N - tot, 'pagina', 'pagine')}: il documento ne ha ${N}, i file ne contengono ${tot}.`
            : `Ci sono ${plural(tot - N, 'pagina', 'pagine')} in più: il documento ne ha ${N}, i file ne contengono ${tot}.`,
        );
      let at = 1;
      return st.counts.map(c => {
        const g = Array.from({ length: c }, (_, k) => at + k);
        at += c;
        return g;
      });
    }
    const s = [...st.sel].sort((a, b) => a - b);
    if (!s.length) throw new Error('Clicca sulle pagine da estrarre');
    return st.selMode === 'one' ? [s] : s.map(p => [p]);
  }
  function drawOpts() {
    const kids = [
      seg(
        [
          ...(N > 1
            ? [
                ['auto', 'Per documento'],
                ['files', 'In N file'],
              ]
            : []),
          ['ranges', 'Intervalli'],
          ['every', 'Ogni N'],
          ['each', 'Singole'],
          ['select', 'Scegli'],
        ],
        st.mode,
        v => {
          st.mode = v;
          drawOpts();
          update();
          if (v === 'auto') readAuto();
        },
      ),
    ];
    kids[0].classList.add('seg-wrap'); // (sei modalità: su due righe)
    if (st.mode === 'auto') {
      const txt = h('input', {
        class: 'input',
        value: st.byText,
        placeholder: 'es. FATTURA, Spett.le, CEDOLINO',
        oninput: () => {
          st.byText = txt.value;
          auto.names = [];
          update();
          drawNames();
        },
      });
      kids.push(
        h(
          'div',
          { class: 'muted small' },
          'Un PDF con tante fatture, cedolini o documenti diventa un file per ciascuno. Clicca tra due pagine (sulla miniatura) per aggiungere o togliere un taglio.',
        ),
        h(
          'label',
          { class: 'field' },
          'Dove comincia ogni documento',
          seg(
            [
              ['auto', 'Da solo'],
              ['num', 'Cambia il numero'],
              ['cf', 'Cambia il codice fiscale'],
              ['blank', 'Dopo una pagina bianca'],
              ['text', 'Dove c’è un testo'],
            ],
            st.by,
            v => {
              st.by = v;
              auto.add.clear();
              auto.del.clear();
              auto.names = [];
              drawOpts();
              update();
            },
          ),
        ),
        st.by === 'auto'
          ? h(
              'div',
              { class: 'muted small' },
              'Uso «Pagina 1 di N», il numero del documento, il codice fiscale di chi lo riceve e le pagine bianche di separazione.',
            )
          : null,
        st.by === 'text' ? h('label', { class: 'field' }, 'Testo in cima alla prima pagina di ogni documento', txt) : null,
        checkbox('Togli le pagine bianche di separazione', st.dropBlank, v => {
          st.dropBlank = v;
          auto.names = [];
          update();
          drawNames();
        }),
        namesBox,
      );
    } else if (st.mode === 'ranges') {
      const inp = h('input', {
        class: 'input split-ranges',
        value: st.ranges,
        placeholder: 'es. 1-3, 4-8, 9',
        oninput: () => {
          st.ranges = inp.value;
          update();
        },
      });
      kids.push(
        h('label', { class: 'field' }, 'Un file per ogni intervallo', inp),
        h('div', { class: 'muted small' }, 'Separa con la virgola. “8-” significa dalla pagina 8 alla fine.'),
      );
    } else if (st.mode === 'files') {
      const nIn = h('input', {
        class: 'input split-nfiles',
        type: 'number',
        min: 2,
        max: N,
        value: st.files,
        'aria-label': 'Numero di file',
        oninput: () => {
          const v = clamp(+nIn.value || 2, 1, N);
          if (v === st.files) return;
          st.files = v;
          st.counts = evenCounts(v);
          drawRows();
          update();
        },
      });
      const step = d => {
        st.files = clamp(st.files + d, 1, N);
        nIn.value = st.files;
        st.counts = evenCounts(st.files);
        drawRows();
        update();
      };
      const rows = h('div', { class: 'split-files' }),
        tot = h('div', { class: 'muted small split-tot' });
      const drawTot = () => {
        const t = st.counts.reduce((a, b) => a + b, 0);
        tot.textContent =
          t === N
            ? `Totale: ${N} pagine su ${N} ✓`
            : t < N
              ? `Totale: ${t} su ${N} — mancano ${plural(N - t, 'pagina', 'pagine')}`
              : `Totale: ${t} su ${N} — ${plural(t - N, 'pagina', 'pagine')} in più`;
        tot.classList.toggle('bad', t !== N);
      };
      const drawRows = () => {
        let at = 1;
        rows.replaceChildren(
          ...st.counts.map((c, k) => {
            const from = at,
              to = at + c - 1;
            at += Math.max(0, c);
            const inp = h('input', {
              class: 'input split-count',
              type: 'number',
              min: 1,
              max: N,
              value: c,
              'aria-label': `Pagine del file ${k + 1}`,
              onchange: () => {
                st.counts[k] = Math.max(1, Math.round(+inp.value || 1));
                // l'ultimo file prende il resto (se il resto è almeno una pagina)
                if (k < st.counts.length - 1) {
                  const rest = N - st.counts.slice(0, -1).reduce((a, b) => a + b, 0);
                  if (rest >= 1) st.counts[st.counts.length - 1] = rest;
                }
                drawRows();
                update();
              },
            });
            return h(
              'label',
              { class: 'split-file' },
              h('span', { class: 'sn-tag', style: { background: COLORS[k % COLORS.length] } }),
              h('span', { class: 'sf-n' }, `File ${k + 1}`),
              inp,
              h('span', { class: 'muted small sf-r' }, c >= 1 && to <= N ? (c === 1 ? `p. ${from}` : `p. ${from}–${to}`) : '—'),
            );
          }),
        );
        drawTot();
      };
      drawRows();
      kids.push(
        h(
          'label',
          { class: 'field' },
          'Quanti file',
          h(
            'div',
            { class: 'row', style: { gap: '6px', alignItems: 'center' } },
            h('button', { class: 'btn sm', 'aria-label': 'Un file in meno', onclick: () => step(-1) }, '−'),
            nIn,
            h('button', { class: 'btn sm', 'aria-label': 'Un file in più', onclick: () => step(1) }, '+'),
          ),
        ),
        h('div', { class: 'muted small' }, 'Quante pagine in ciascun file, nell’ordine. Cambiando un file, l’ultimo prende le pagine che restano.'),
        rows,
        tot,
        h(
          'button',
          {
            class: 'btn sm ghost',
            onclick: () => {
              st.counts = evenCounts(st.files);
              drawRows();
              update();
            },
          },
          'Parti uguali',
        ),
      );
    } else if (st.mode === 'every') {
      const inp = h('input', {
        class: 'input',
        type: 'number',
        min: 1,
        max: N,
        value: st.every,
        oninput: () => {
          st.every = clamp(+inp.value || 1, 1, N);
          update();
        },
      });
      kids.push(h('label', { class: 'field' }, 'Numero di pagine per file', inp));
    } else if (st.mode === 'each') {
      kids.push(h('div', { class: 'muted small' }, `Verranno creati ${N} file, uno per pagina.`));
    } else {
      kids.push(
        h('div', { class: 'muted small' }, 'Clicca sulle miniature per scegliere le pagine.'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                for (let p = 1; p <= N; p++) st.sel.add(p);
                update();
              },
            },
            'Tutte',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                st.sel.clear();
                update();
              },
            },
            'Nessuna',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                for (let p = 1; p <= N; p++) st.sel.has(p) ? st.sel.delete(p) : st.sel.add(p);
                update();
              },
            },
            'Inverti',
          ),
        ),
        seg(
          [
            ['one', 'Un unico PDF'],
            ['many', 'Un PDF per pagina'],
          ],
          st.selMode,
          v => {
            st.selMode = v;
            update();
          },
        ),
      );
    }
    opts.replaceChildren(h('div', { class: 'sec-t' }, 'Modalità'), ...kids);
  }
  const namesBox = h('div', { class: 'split-names' });
  function drawNames() {
    if (st.mode !== 'auto' || !auto.info) {
      namesBox.replaceChildren();
      return;
    }
    let g;
    try {
      g = groups();
    } catch {
      return;
    }
    if (auto.names.length !== g.length) auto.names = g.map((grp, k) => SplitAuto.nameOf(auto.info, grp, doc.base, k));
    namesBox.replaceChildren(
      h('div', { class: 'sec-t' }, `Nomi dei file (${g.length})`),
      ...g.slice(0, 60).map((grp, k) =>
        h(
          'label',
          { class: 'split-name' },
          h('span', { class: 'sn-tag', style: { background: COLORS[k % COLORS.length] } }),
          h('span', { class: 'muted small sn-p' }, grp.length === 1 ? `p. ${grp[0]}` : `p. ${grp[0]}–${grp[grp.length - 1]}`),
          h('input', {
            class: 'input',
            value: auto.names[k],
            'aria-label': `Nome del file ${k + 1}`,
            oninput: e => {
              auto.names[k] = e.target.value;
            },
          }),
        ),
      ),
      g.length > 60 ? h('div', { class: 'muted small' }, `… e altri ${g.length - 60} file con il nome dal contenuto.`) : null,
    );
  }
  function update() {
    let g = null;
    try {
      g = groups();
      err.textContent = '';
    } catch (e) {
      err.textContent = e.message;
    }
    const owner = new Map();
    (g || []).forEach((grp, gi) => grp.forEach(p => owner.has(p) || owner.set(p, gi)));
    cards.forEach((c, i) => {
      const p = i + 1,
        gi = owner.get(p);
      c.el.classList.toggle('selectable', st.mode === 'select');
      c.el.classList.toggle('sel', st.mode === 'select' && st.sel.has(p));
      c.el.classList.toggle('dim', g != null && gi == null && st.mode !== 'select');
      c.tag.style.background = gi != null && st.mode !== 'select' ? COLORS[gi % COLORS.length] : 'transparent';
      c.tag.title = gi != null ? `File ${gi + 1}` : '';
      c.el.classList.toggle('cut', st.mode === 'auto' && !!g && i > 0 && gi != null && owner.get(p - 1) !== gi);
      c.el.classList.toggle('auto-pick', st.mode === 'auto' && !!auto.info && p > 1);
    });
    if (st.mode === 'auto' && auto.info && !namesBox.childElementCount) drawNames();
    runBtn.disabled = !g;
    summary.textContent = g
      ? g.length === 1
        ? `Verrà creato 1 file con ${plural(g[0].length, 'pagina', 'pagine')}.`
        : `Verranno creati ${g.length} file, scaricabili insieme in un archivio ZIP.`
      : 'Correggi le impostazioni per continuare.';
  }
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, `${doc.name} · ${plural(N, 'pagina', 'pagine')}`),
        h('span', { class: 'muted small' }, 'Il colore sotto ogni pagina indica il file in cui finirà'),
      ),
      grid,
    ),
    [opts, err, summary],
    [runBtn],
  );
  drawOpts();
  update();
  if (st.mode === 'auto') readAuto();

  async function run() {
    let g;
    try {
      g = groups();
    } catch (e) {
      return toast(e.message, 'error');
    }
    if (st.mode === 'auto') {
      const seen = new Map();
      auto.names = auto.names.map(n => {
        const k = n.toLowerCase();
        const c = seen.get(k) || 0;
        seen.set(k, c + 1);
        return c ? `${n} (${c + 1})` : n;
      });
    }
    await withBusy(
      'Divisione in corso…',
      async () => {
        const src = await loadLib(doc.bytes);
        const outs = [];
        for (const [i, grp] of g.entries()) {
          Busy.set(i / g.length, `File ${i + 1} di ${g.length}`);
          const out = await PDFDocument.create();
          (
            await out.copyPages(
              src,
              grp.map(p => p - 1),
            )
          ).forEach(p => out.addPage(p));
          DocStruct.carry(out, [
            {
              src,
              map: k => {
                const j = grp.indexOf(k + 1);
                return j >= 0 ? j : undefined;
              },
            },
          ]); // segnalibri delle sue pagine e allegati
          const label =
            grp.length === 1
              ? `pagina-${grp[0]}`
              : grp.every((p, k) => k === 0 || p === grp[k - 1] + 1)
                ? `pagine-${grp[0]}-${grp[grp.length - 1]}`
                : `pagine-estratte`;
          const nm = st.mode === 'auto' && auto.names[i] ? auto.names[i].replace(/[\\/:*?"<>|]+/g, '-').trim() : `${doc.base}-${label}`;
          outs.push({ name: `${nm || doc.base + '-' + (i + 1)}.pdf`, bytes: await saveDoc(out), info: plural(grp.length, 'pagina', 'pagine') });
          await tick();
        }
        showResult(outs, {
          zipName: `${doc.base}-diviso.zip`,
          ...(st.mode === 'auto' ? { note: `${plural(outs.length, 'documento separato', 'documenti separati')}, con il nome preso dal contenuto.` } : {}),
        });
      },
      { job: true },
    );
  }
}

/* ----------------------------- COMPRIMI ---------------------------- */
export async function startCompress(stage, files) {
  const { beforeAfter, scrollToInk } = await carica('beforeAfter', 'scrollToInk'); // anteprima della qualità
  const docs = [];
  await withBusy('Apertura dei file…', async () => {
    for (const [i, f] of files.entries()) {
      Busy.set(i / files.length, f.name);
      try {
        docs.push(await openPdf(f));
      } catch (e) {
        Errors.show(e, { file: f, skipped: files.length > 1 });
      }
    }
  });
  if (!docs.length) throw new Error('Nessun PDF valido');
  const LEVELS = [
    { id: 'lossless', name: 'Senza perdita', desc: 'Ottimizza la struttura interna. Testo e qualità restano identici; riduzione modesta.' },
    { id: 'balanced', name: 'Consigliata', desc: 'Buona qualità di lettura e stampa (150 dpi). Ottima per email e PEC.', dpi: 150, q: 0.72 },
    { id: 'strong', name: 'Forte', desc: 'Leggibile a schermo (110 dpi). File molto leggeri.', dpi: 110, q: 0.6 },
    { id: 'extreme', name: 'Massima', desc: 'Il minimo indispensabile (72 dpi). Per portali con limiti stretti.', dpi: 72, q: 0.45 },
  ];
  const st = { level: 'balanced', gray: false };
  const list = h(
    'div',
    { class: 'filelist' },
    docs.map(d =>
      h(
        'div',
        { class: 'filerow' },
        h('div', { class: 'fr-thumb' }, lazyThumb(d.pdfjs, 1, h('canvas'), 40, 52)),
        h(
          'div',
          { class: 'fr-info' },
          h('div', { class: 'fr-name' }, d.name),
          h('div', { class: 'muted small' }, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`),
        ),
      ),
    ),
  );
  const levelsEl = h('div', { class: 'levels' });
  const warn = h(
    'div',
    { class: 'hint warn' },
    'Nei livelli Consigliata, Forte e Massima le pagine diventano immagini: il testo non sarà più selezionabile. Se ti serve, passa poi il file all’OCR.',
  );
  const drawLevels = () => {
    levelsEl.replaceChildren(
      ...LEVELS.map(l =>
        h(
          'button',
          {
            class: 'level' + (l.id === st.level ? ' on' : ''),
            dataset: { level: l.id },
            onclick: () => {
              st.level = l.id;
              drawLevels();
              qPrev();
            },
          },
          h('span', { class: 'dot' }),
          h('div', {}, h('b', {}, l.name), h('span', {}, l.desc)),
        ),
      ),
    );
    warn.hidden = st.level === 'lossless';
    grayEl.hidden = st.level === 'lossless';
  };
  const grayEl = checkbox(
    'Converti in scala di grigi',
    st.gray,
    v => {
      st.gray = v;
      qPrev();
    },
    'Riduce ulteriormente il peso dei documenti scansionati.',
  );
  const total = docs.reduce((s, d) => s + d.size, 0);
  /* anteprima della qualità: la prima pagina com'è e come sarà, con il cursore; e il peso stimato */
  const totalPages = docs.reduce((t, d) => t + d.numPages, 0);
  const qBox = h('div', { class: 'qp-box' }),
    qEst = h('div', { class: 'qp-est' }),
    qZoom = { v: 'detail' };
  // le etichette del confronto stanno sotto l'immagine: sopra la pagina coprivano il titolo del documento
  const qCapR = h('span', {}),
    qCap = h('div', { class: 'qp-cap', 'aria-hidden': 'true' }, h('span', {}, ic('left', 13), 'Ora'), qCapR);
  const qCard = h(
    'div',
    { class: 'qp' },
    h(
      'div',
      { class: 'qp-head' },
      h('b', {}, 'Anteprima della qualità'),
      h('span', { class: 'muted small' }, `${docs[0].name}, pagina 1`),
      h('div', { style: { flex: 1 } }),
      seg(
        [
          ['fit', 'Pagina'],
          ['detail', 'Dettaglio'],
        ],
        qZoom.v,
        v => {
          qZoom.v = v;
          qBox.classList.toggle('zoom', v === 'detail');
          requestAnimationFrame(() => {
            if (v === 'detail' && qBefore) scrollToInk(qBox, qBefore, 1500);
            qCentre?.();
          });
        },
      ),
    ),
    qBox,
    qCap,
    qEst,
  );
  qBox.classList.add('zoom');
  let qGen = 0,
    qBefore = null,
    qT = null,
    qCentre = null;
  const qPrev = () => {
    clearTimeout(qT);
    qT = setTimeout(drawQ, 120);
  };
  async function drawQ() {
    const g = ++qGen,
      lv = LEVELS.find(l => l.id === st.level),
      d = docs[0];
    try {
      const W = 1500;
      if (!qBefore) {
        const v = (await d.pdfjs.getPage(1)).getViewport({ scale: 1 });
        qBefore = (await renderPageCanvas(d.pdfjs, 1, (W / v.width) * 72)).canvas;
      }
      let after = qBefore,
        jpgSize = null;
      if (lv.id !== 'lossless') {
        const r = await renderPageCanvas(d.pdfjs, 1, lv.dpi, { gray: st.gray });
        const jpg = await canvasToBytes(r.canvas, 'image/jpeg', lv.q);
        jpgSize = jpg.length;
        r.canvas.width = r.canvas.height = 0;
        const im = await createImageBitmap(new Blob([jpg], { type: 'image/jpeg' }));
        after = h('canvas', { width: qBefore.width, height: qBefore.height });
        const cx = after.getContext('2d');
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(im, 0, 0, after.width, after.height);
        im.close();
      }
      if (g !== qGen) return;
      const ba = beforeAfter({ before: qBefore, after, labels: ['Ora', lv.name] });
      qCapR.replaceChildren(lv.name, ic('right', 13));
      const keep = [qBox.scrollLeft, qBox.scrollTop],
        first = !qBox.firstChild?.classList?.contains('qp-inner');
      qBox.replaceChildren(h('div', { class: 'qp-inner', style: { aspectRatio: `${qBefore.width} / ${qBefore.height}` } }, ba.el));
      const centre = ba.follow(qBox);
      qCentre = centre;
      requestAnimationFrame(() => {
        if (first) {
          if (qBox.classList.contains('zoom')) scrollToInk(qBox, qBefore, 1500);
        } else qBox.scrollTo(keep[0], keep[1]);
        centre();
      });
      if (lv.id === 'lossless') qEst.textContent = 'Qualità identica: si alleggerisce solo la struttura del file.';
      else {
        const est = jpgSize * totalPages * 1.03 + 2000;
        qEst.textContent =
          est < total
            ? `Peso stimato: circa ${fmtSize(est)} invece di ${fmtSize(total)} (−${Math.round((1 - est / total) * 100)}%).`
            : `Con questo livello il file non si alleggerirebbe (circa ${fmtSize(est)}): prova un livello più forte o «Senza perdita».`;
      }
    } catch (e) {
      console.warn('anteprima qualità', e);
    }
  }
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar', style: { maxWidth: '820px', margin: '0 auto 16px' } },
        h('div', { class: 'tb-title' }, `${plural(docs.length, 'file', 'file')} · ${fmtSize(total)} in totale`),
      ),
      list,
      qCard,
    ),
    [sec('Livello di compressione', levelsEl), grayEl, warn],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('compress', 18), 'Comprimi PDF')],
  );
  drawLevels();
  qPrev();
  onLeave(() => {
    qGen++;
    if (qBefore) qBefore.width = qBefore.height = 0;
  });

  async function compressOne(d, lv, idx) {
    if (lv.id === 'lossless') {
      const src = await loadLib(d.bytes);
      const out = await PDFDocument.create();
      (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      const t = src.getTitle();
      if (t) out.setTitle(t);
      return out.save({ useObjectStreams: true });
    }
    // documento senza immagini (testo e grafica): trasformare le pagine in foto non lo alleggerisce mai e su documenti lunghi
    // costava minuti; si fa solo la compressione senza perdita (testo e grafica restano veri)
    if (!st.gray) {
      const { pageHasImage } = await carica('pageHasImage');
      let img = false;
      for (let p = 1; p <= d.numPages && !img; p++) {
        img = await pageHasImage(d.pdfjs, p).catch(() => true);
        if (p % 50 === 0) Busy.set(null, `${d.name} — analisi delle pagine (${p} di ${d.numPages})`);
      }
      if (!img) {
        // lo stesso documento, solo salvato in forma compatta: restano tutto (segnalibri, campi, allegati, tag per l'accessibilità)
        const src = await loadLib(d.bytes);
        const b = await src.save({ useObjectStreams: true, updateFieldAppearances: false });
        b.keptText = true;
        return b;
      }
    }
    const out = await PDFDocument.create();
    // più pagine insieme (disegno e compressione JPEG si sovrappongono); il PDF le riceve nell'ordine originale
    let done = 0;
    const pages = await inParallel(
      Array.from({ length: d.numPages }, (_, i) => i + 1),
      parallelSlots(),
      async p => {
        const r = await renderPageCanvas(d.pdfjs, p, lv.dpi, { gray: st.gray });
        const jpg = await canvasToBytes(r.canvas, 'image/jpeg', lv.q);
        const res = { jpg, w: r.w, h: r.h };
        r.canvas.width = r.canvas.height = 0;
        done++;
        Busy.set((idx + done / d.numPages) / docs.length, `${d.name} — ${done} di ${plural(d.numPages, 'pagina', 'pagine')}`);
        return res;
      },
    );
    for (const pg of pages) {
      const img = await out.embedJpg(pg.jpg);
      out.addPage([pg.w, pg.h]).drawImage(img, { x: 0, y: 0, width: pg.w, height: pg.h });
    }
    const raster = await out.save({ useObjectStreams: true });
    // in alternativa: solo le immagini alleggerite, testo e grafica restano veri (selezionabili, nitidi).
    // Si sceglie questa se pesa al massimo poco più delle pagine-foto.
    if (!st.gray) {
      try {
        const { Pipeline } = await carica('Pipeline');
        const side = { balanced: 1750, strong: 1300, extreme: 850 }[lv.id];
        const smart = (await Pipeline.shrinkImages(d.bytes, { maxSide: side, q: lv.q })).bytes;
        if (smart.length <= raster.length * 1.15 && smart.length < d.size) {
          smart.keptText = true;
          return smart;
        }
      } catch (e) {
        console.warn('alleggerimento delle immagini', e);
      }
    }
    return raster;
  }
  async function run() {
    const lv = LEVELS.find(l => l.id === st.level);
    await withBusy(
      'Compressione in corso…',
      async () => {
        const outs = [];
        let before = 0,
          after = 0;
        for (const [i, d] of docs.entries()) {
          Busy.set(i / docs.length, d.name);
          let bytes = await compressOne(d, lv, i);
          let info;
          if (bytes.length >= d.size) {
            bytes = d.bytes;
            info = 'già ottimizzato, lasciato invariato';
          } else
            info = `${fmtSize(d.size)} → ${fmtSize(bytes.length)} (−${Math.round((1 - bytes.length / d.size) * 100)}%)${bytes.keptText ? ' · testo conservato' : ''}`;
          before += d.size;
          after += bytes.length;
          outs.push({ name: `${d.base}-compresso.pdf`, bytes, info, from: bytes === d.bytes ? null : d.bytes });
        }
        const pct = Math.round((1 - after / before) * 100);
        showResult(outs, {
          zipName: 'pdf-compressi.zip',
          note:
            pct > 0 ? `Peso ridotto del ${pct}%: da ${fmtSize(before)} a ${fmtSize(after)}.` : 'Il file era già ben ottimizzato: prova un livello più forte.',
        });
      },
      { cancellable: true },
    );
  }
}

/* ----------------------------- RUOTA ------------------------------- */
export async function startRotate(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const rot = new Array(N).fill(0),
    sel = new Set();
  const cards = [];
  const grid = h('div', { class: 'cards' });
  const info = h('div', { class: 'muted small' });
  function applyCss(i) {
    const c = cards[i],
      d = rot[i];
    let k = 1;
    if (d % 180 && c.canvas.width) {
      const cw = parseFloat(c.canvas.style.width) || 1,
        ch = parseFloat(c.canvas.style.height) || 1;
      const bw = c.thumb.clientWidth - 16,
        bh = c.thumb.clientHeight - 16;
      k = Math.min(1, bw / ch, bh / cw) / Math.min(1, bw / cw, bh / ch);
    }
    c.canvas.style.transform = `rotate(${d}deg) scale(${k})`;
    c.badge.hidden = !(((d % 360) + 360) % 360);
    c.badge.textContent = (((d % 360) + 360) % 360) + '°';
  }
  const turn = (i, delta) => {
    rot[i] += delta;
    applyCss(i);
    refresh();
  };
  for (let i = 0; i < N; i++) {
    const c = pageCard(doc, i + 1);
    Object.defineProperty(c.el, '_rot', { get: () => rot[i] }); // l'anteprima grande la mostra girata come la miniatura
    c.badge = h('span', { class: 'badge', hidden: true });
    c.el.prepend(c.badge);
    c.el.classList.add('selectable');
    c.el.append(
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('rotl', 'Ruota a sinistra', e => {
          e.stopPropagation();
          turn(i, -90);
        }),
        iconBtn('rotate', 'Ruota a destra', e => {
          e.stopPropagation();
          turn(i, 90);
        }),
      ),
    );
    c.el.addEventListener('click', () => {
      sel.has(i) ? sel.delete(i) : sel.add(i);
      c.el.classList.toggle('sel', sel.has(i));
      refresh();
    });
    new MutationObserver(() => applyCss(i)).observe(c.canvas, { attributes: true, attributeFilter: ['width'] });
    cards.push(c);
    grid.append(c.el);
  }
  const targets = () => (sel.size ? [...sel] : rot.map((_, i) => i));
  function refresh() {
    const changed = rot.filter(r => ((r % 360) + 360) % 360).length;
    info.textContent =
      (sel.size ? `${plural(sel.size, 'pagina selezionata', 'pagine selezionate')}. ` : 'Nessuna selezione: i pulsanti agiscono su tutte le pagine. ') +
      (changed ? `${plural(changed, 'pagina ruotata', 'pagine ruotate')}.` : '');
    allL.lastChild.textContent = sel.size ? 'Selezionate a sinistra' : 'Tutte a sinistra';
    allR.lastChild.textContent = sel.size ? 'Selezionate a destra' : 'Tutte a destra';
  }
  /* verso automatico: pagine capovolte o di lato, trovate da sole e raddrizzate con un clic */
  const det = new Array(N).fill(null);
  const autoMsg = h('div', {}, 'Controllo del verso di ogni pagina…');
  const autoBar = h('i'),
    autoProg = h('div', { class: 'bar', style: { marginTop: '8px', height: '6px' } }, autoBar);
  const fixBtn = h(
    'button',
    { class: 'btn primary', hidden: true, style: { marginTop: '10px', width: '100%' }, onclick: () => fixAll() },
    ic('rotate', 18),
    h('span', {}, ''),
  );
  const autoBox = h('div', { class: 'hint auto-rot' }, autoMsg, autoProg, fixBtn);
  const found = () => det.map((d, i) => (d?.sure && d.rot ? i : -1)).filter(i => i >= 0);
  const kindOf = d => (d.rot === 180 ? 'capovolta' : 'di lato');
  function markCard(i) {
    const d = det[i],
      c = cards[i];
    c.flag?.remove();
    c.flag = null;
    if (d?.sure && d.rot) {
      c.flag = h('span', { class: 'rot-flag' }, ic('rotate', 12), kindOf(d));
      c.el.append(c.flag);
    }
  }
  function fixAll() {
    const f = found();
    if (!f.length) return;
    f.forEach(i => {
      rot[i] = det[i].rot;
      applyCss(i);
      if (cards[i].flag) {
        cards[i].flag.replaceChildren(ic('check', 12), 'raddrizzata');
        cards[i].flag.classList.add('done');
      }
    });
    refresh();
    run();
  }
  let alive = true;
  const orientWorkers = [];
  onLeave(() => {
    alive = false;
    orientWorkers.forEach(w => w.then(x => x.terminate()).catch(() => {}));
  });
  (async () => {
    // il riconoscimento del verso (motore OCR) arriva con il controllo, non con l'apertura dello strumento
    let PageOrient, makeOcrWorker, batchSlots;
    try {
      ({ PageOrient, makeOcrWorker, batchSlots } = await carica('PageOrient', 'makeOcrWorker', 'batchSlots'));
    } catch (e) {
      console.warn('verso delle pagine', e);
      autoBox.remove();
      return;
    }
    let next = 0,
      done = 0;
    const slot = async () => {
      let wp = null;
      const getW = () => {
        if (!wp) {
          wp = makeOcrWorker(new Set(['ita']), PageOrient.DPI);
          orientWorkers.push(wp);
        }
        return wp;
      };
      for (;;) {
        if (!alive) return;
        const i = next++;
        if (i >= N) return;
        try {
          det[i] = await PageOrient.detect(doc.pdfjs, i + 1, getW);
        } catch (e) {
          console.warn('verso pagina', i + 1, e);
          det[i] = { rot: 0, sure: false, how: 'errore' };
        }
        done++;
        if (!alive) return;
        autoBar.style.width = Math.round((done / N) * 100) + '%';
        setText(autoMsg, `Controllo del verso di ogni pagina… ${done} di ${N}`);
        markCard(i);
      }
    };
    await Promise.all(Array.from({ length: batchSlots(N) }, slot));
    for (const w of orientWorkers.splice(0)) w.then(x => x.terminate()).catch(() => {});
    if (!alive) return;
    autoProg.remove();
    const f = found(),
      unsure = det.map((d, i) => (d && !d.sure ? i + 1 : 0)).filter(Boolean);
    const list = (arr, max = 8) => arr.slice(0, max).join(', ') + (arr.length > max ? '…' : '');
    if (f.length) {
      const cap = f.filter(i => det[i].rot === 180),
        side = f.filter(i => det[i].rot !== 180);
      autoBox.classList.add('warn');
      autoMsg.replaceChildren(
        h(
          'b',
          {},
          [
            cap.length ? plural(cap.length, 'pagina capovolta', 'pagine capovolte') : '',
            side.length ? plural(side.length, 'pagina di lato', 'pagine di lato') : '',
          ]
            .filter(Boolean)
            .join(' e '),
        ),
        ` (${f.length === 1 ? 'pagina' : 'pagine'} ${list(f.map(i => i + 1))}).`,
      );
      fixBtn.lastChild.textContent = f.length === N ? 'Raddrizza tutte le pagine' : `Raddrizza ${f.length === 1 ? 'la pagina' : 'le ' + f.length + ' pagine'}`;
      fixBtn.hidden = false;
    } else {
      autoBox.classList.add('ok');
      autoMsg.textContent = N === 1 ? 'La pagina è già nel verso giusto.' : 'Tutte le pagine sono già nel verso giusto.';
    }
    const noEngine = unsure.length && unsure.every(n => /errore|nessuno/.test(det[n - 1].how));
    if (unsure.length)
      autoBox.append(
        h(
          'div',
          { class: 'muted small', style: { marginTop: '6px' } },
          `${unsure.length === 1 ? 'Pagina' : 'Pagine'} ${list(unsure)}: ${noEngine ? 'scansioni da leggere con il motore OCR, che non si è avviato (la prima volta serve internet)' : 'poco testo leggibile, verso non verificabile'}. ${unsure.length === 1 ? 'Controllala' : 'Controllale'} a occhio.`,
        ),
      );
    stage.dataset.orient = 'done';
  })();
  const allL = h(
    'button',
    {
      class: 'btn',
      onclick: () => {
        targets().forEach(i => {
          rot[i] -= 90;
          applyCss(i);
        });
        refresh();
      },
    },
    ic('rotl', 18),
    h('span', {}, ''),
  );
  const allR = h(
    'button',
    {
      class: 'btn',
      onclick: () => {
        targets().forEach(i => {
          rot[i] += 90;
          applyCss(i);
        });
        refresh();
      },
    },
    ic('rotate', 18),
    h('span', {}, ''),
  );
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h('div', { class: 'toolbar' }, h('div', { class: 'tb-title' }, 'Clicca le pagine per selezionarle, oppure usa le frecce su ciascuna')),
      grid,
    ),
    [
      sec('Raddrizza in automatico', autoBox),
      sec('Ruota', allL, allR, info),
      sec(
        'Selezione',
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                for (let i = 0; i < N; i++) sel.add(i);
                syncSel();
              },
            },
            'Tutte',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                for (let i = 0; i < N; i += 2) sel.add(i);
                syncSel();
              },
            },
            'Dispari',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                for (let i = 1; i < N; i += 2) sel.add(i);
                syncSel();
              },
            },
            'Pari',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                syncSel();
              },
            },
            'Nessuna',
          ),
        ),
      ),
      h(
        'button',
        {
          class: 'btn',
          onclick: () => {
            rot.fill(0);
            cards.forEach((_, i) => applyCss(i));
            refresh();
          },
        },
        ic('reset', 16),
        'Ripristina rotazioni',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('check', 18), 'Applica la rotazione')],
  );
  function syncSel() {
    cards.forEach((c, i) => c.el.classList.toggle('sel', sel.has(i)));
    refresh();
  }
  refresh();
  Flow.trackTool(() => rot.map(r => ((r % 360) + 360) % 360).join(','), {
    restore: s => {
      s.split(',').forEach((v, i) => {
        if (i < N) rot[i] = +v || 0;
      });
      cards.forEach((_, i) => applyCss(i));
      refresh();
    },
  });

  async function run() {
    if (!rot.some(r => r % 360)) return toast('Non hai ancora ruotato nessuna pagina', 'error');
    await withBusy(
      'Rotazione in corso…',
      async () => {
        const pdf = await loadLib(doc.bytes);
        pdf.getPages().forEach((p, i) => {
          if (rot[i] % 360) p.setRotation(degrees((((p.getRotation().angle + rot[i]) % 360) + 360) % 360));
        });
        showResult([{ name: `${doc.base}-ruotato.pdf`, bytes: await saveDoc(pdf) }]);
      },
      { job: true },
    );
  }
}

/* ----------------------------- ORDINA ------------------------------ */
export async function startOrder(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  let seq = 0;
  const initial = () => Array.from({ length: N }, (_, i) => ({ key: 'p' + ++seq, src: i }));
  let entries = initial();
  // annulla, ripeti, ripristina tutto: ogni spostamento, copia, pagina bianca o eliminazione
  const storia = storiaModifiche({
    get: () => entries,
    set: v => {
      entries = v;
      elFor.clear();
      render();
    },
    cosa: 'documento',
  });
  const elFor = new Map(),
    sel = new Set(); // sel: chiavi delle pagine selezionate
  const xs = { remove: false }; // estrai: tieni le pagine nel documento, oppure toglile
  const grid = h('div', { class: 'cards' });
  const info = h('div', { class: 'muted small' }),
    selInfo = h('div', { class: 'muted small' });
  const sizes = [];
  for (let i = 1; i <= N; i++) {
    const p = await doc.pdfjs.getPage(i);
    const v = p.getViewport({ scale: 1 });
    sizes.push([v.width, v.height]);
  }
  function cardFor(e) {
    if (elFor.has(e.key)) return elFor.get(e.key);
    let c;
    if (e.src === 'blank') {
      c = {
        el: h(
          'div',
          { class: 'card', draggable: true, dataset: { sort: e.key } },
          h('div', { class: 'thumb' }, h('div', { class: 'blank-page' })),
          h('div', { class: 'page-label' }, 'Pagina bianca'),
        ),
      };
    } else c = pageCard(doc, e.src + 1, { sortKey: e.key, label: `Originale ${e.src + 1}` });
    c.badge = h('span', { class: 'badge' });
    c.el.prepend(c.badge);
    // cerchietto di selezione: un tocco seleziona; tenendolo premuto e passando sulle altre pagine le seleziona tutte
    const chk = h(
      'span',
      {
        class: 'ord-chk',
        role: 'checkbox',
        'aria-checked': 'false',
        'aria-label': 'Seleziona la pagina',
        tabindex: '-1',
        draggable: 'false',
        onmousedown: e2 => e2.preventDefault(),
      },
      ic('check', 14, 3),
    );
    c.el.prepend(chk);
    c.el._chk = chk;
    c.el.dataset.key = e.key;
    c.el.classList.add('selectable');
    c.el.title = 'Clic per selezionare · Maiusc+clic: tutte fino a questa';
    c.el.addEventListener('click', ev => {
      if (ev.target.closest('button') || ev.target.closest('.ord-chk') || Date.now() - paintEnd < 250) return;
      if (ev.shiftKey && anchor && entries.some(x => x.key === anchor)) {
        selectRange(anchor, e.key, true);
        return;
      }
      toggle(e.key);
      anchor = e.key;
    });
    chk.addEventListener('pointerdown', ev => startPaint(ev, e.key));
    c.el.append(
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('left', 'Sposta indietro', () => move(e, -1)),
        iconBtn('copy', 'Duplica', () => {
          storia.prima();
          const i = entries.indexOf(e);
          entries.splice(i + 1, 0, { key: 'p' + ++seq, src: e.src, size: e.size });
          render();
        }),
        iconBtn('extract', 'Estrai questa pagina in un PDF a sé', () => extract([e])),
        // una pagina bianca subito dopo questa, dello stesso formato
        iconBtn('blank', 'Aggiungi una pagina bianca dopo questa', () => {
          storia.prima();
          const i = entries.indexOf(e),
            nb = { key: 'p' + ++seq, src: 'blank', size: e.src === 'blank' ? e.size : sizes[e.src] };
          entries.splice(i + 1, 0, nb);
          render();
          const el = elFor.get(nb.key);
          el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          el?.classList.add('just-added');
          setTimeout(() => el?.classList.remove('just-added'), 1200);
        }),
        iconBtn('trash', 'Elimina', () => {
          storia.prima();
          entries.splice(entries.indexOf(e), 1);
          sel.delete(e.key);
          render();
        }),
        iconBtn('right', 'Sposta avanti', () => move(e, 1)),
      ),
    );
    elFor.set(e.key, c.el);
    c.el._badge = c.badge;
    return c.el;
  }
  function move(e, d) {
    const i = entries.indexOf(e),
      j = clamp(i + d, 0, entries.length - 1);
    if (i === j) return;
    storia.prima();
    entries.splice(i, 1);
    entries.splice(j, 0, e);
    render();
    keepMoveFocus(
      elFor.get(e.key),
      d < 0 ? 'Sposta indietro' : 'Sposta avanti',
      d < 0 ? 'Sposta avanti' : 'Sposta indietro',
      `${e.src === 'blank' ? 'Pagina bianca' : 'Originale ' + (e.src + 1)}: posizione ${j + 1} di ${entries.length}`,
    );
  }
  let anchor = null,
    paintEnd = 0;
  function toggle(k, on = !sel.has(k)) {
    on ? sel.add(k) : sel.delete(k);
    updSel();
  }
  function selectRange(a, b, on) {
    const i = entries.findIndex(x => x.key === a),
      j = entries.findIndex(x => x.key === b);
    if (i < 0 || j < 0) return;
    for (let k = Math.min(i, j); k <= Math.max(i, j); k++) on ? sel.add(entries[k].key) : sel.delete(entries[k].key);
    anchor = b;
    updSel();
  }
  // selezione trascinando: dal cerchietto di una pagina (passando sulle altre) o con un rettangolo da uno spazio vuoto
  let painting = false;
  grid.addEventListener(
    'dragstart',
    ev => {
      if (painting || ev.target.closest?.('.ord-chk')) ev.preventDefault();
    },
    true,
  );
  function startPaint(ev, key) {
    ev.preventDefault();
    ev.stopPropagation();
    painting = true;
    const on = !sel.has(key),
      seen = new Set([key]);
    toggle(key, on);
    anchor = key;
    const mv = e2 => {
      const el = document.elementFromPoint(e2.clientX, e2.clientY)?.closest?.('.card[data-key]');
      if (el && !seen.has(el.dataset.key)) {
        seen.add(el.dataset.key);
        toggle(el.dataset.key, on);
      }
      autoScroll(e2);
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      paintEnd = Date.now();
      painting = false;
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  const autoScroll = e => {
    const sc = grid.closest('.ws-main') || document.scrollingElement;
    const r = sc.getBoundingClientRect ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    if (e.clientY > Math.min(r.bottom, innerHeight) - 40) sc.scrollBy(0, 18);
    else if (e.clientY < Math.max(r.top, 0) + 40) sc.scrollBy(0, -18);
  };
  grid.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || ev.target !== grid || ev.pointerType === 'touch') return; // solo dallo spazio vuoto fra le pagine
    ev.preventDefault();
    const add = ev.shiftKey || ev.ctrlKey || ev.metaKey,
      before = new Set(sel),
      x0 = ev.clientX,
      y0 = ev.clientY;
    const box = h('div', { class: 'ord-marq' });
    document.body.append(box);
    const cards = [...grid.querySelectorAll('.card[data-key]')];
    const mv = e2 => {
      const x = Math.min(x0, e2.clientX),
        y = Math.min(y0, e2.clientY),
        w = Math.abs(e2.clientX - x0),
        hh = Math.abs(e2.clientY - y0);
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
      sel.clear();
      if (add) before.forEach(k => sel.add(k));
      for (const c of cards) {
        const r = c.getBoundingClientRect();
        if (r.right > x && r.left < x + w && r.bottom > y && r.top < y + hh) sel.add(c.dataset.key);
      }
      updSel();
      autoScroll(e2);
    };
    const up = () => {
      box.remove();
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      paintEnd = Date.now();
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  function updSel() {
    for (const k of [...sel]) if (!entries.some(e => e.key === k)) sel.delete(k);
    for (const e of entries) {
      const el = elFor.get(e.key);
      if (!el) continue;
      const on = sel.has(e.key);
      el.classList.toggle('sel', on);
      el._chk?.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    const picked = entries.filter(e => sel.has(e.key));
    selInfo.textContent = picked.length
      ? `Selezionate: ${plural(picked.length, 'pagina', 'pagine')} (${rangesText(picked.map(e => entries.indexOf(e) + 1))}).`
      : 'Clic sulle miniature per selezionarle; Maiusc+clic seleziona tutte quelle in mezzo; dal cerchietto, trascinando, ne selezioni tante insieme.';
    exBtn.disabled = !picked.length;
    exBtn.lastChild.textContent =
      picked.length > 1 ? `Estrai le ${picked.length} pagine selezionate` : picked.length ? 'Estrai la pagina selezionata' : 'Estrai le pagine selezionate';
    selBar.classList.toggle('on', picked.length > 0);
    selCount.replaceChildren(
      ...(picked.length
        ? [`${picked.length} di ${entries.length}`, h('span', { class: 'l-d' }, ' selezionate')]
        : [plural(entries.length, 'pagina', 'pagine')]),
    );
    allBtn.hidden = picked.length === entries.length;
    noneBtn.hidden = !picked.length;
    [delSel, dupSel, exSel].forEach(b => {
      b.hidden = !picked.length;
    });
  }
  // barra di selezione sopra le pagine: sempre a portata, anche con tante pagine
  const selCount = h('span', { class: 'ord-count', 'aria-live': 'polite' });
  const allBtn = h(
    'button',
    {
      class: 'btn sm',
      'aria-label': 'Seleziona tutto',
      onclick: () => {
        entries.forEach(e => sel.add(e.key));
        updSel();
      },
    },
    ic('check', 15),
    h('span', { class: 'l-d' }, 'Seleziona tutto'),
    h('span', { class: 'l-m' }, 'Tutte'),
  );
  const noneBtn = h(
    'button',
    {
      class: 'btn sm ghost',
      onclick: () => {
        sel.clear();
        updSel();
      },
    },
    'Nessuna',
  );
  const invBtn = h(
    'button',
    {
      class: 'btn sm ghost l-d',
      onclick: () => {
        entries.forEach(e => (sel.has(e.key) ? sel.delete(e.key) : sel.add(e.key)));
        updSel();
      },
    },
    'Inverti',
  );
  const exSel = h('button', { class: 'btn sm', onclick: () => extract(entries.filter(e => sel.has(e.key))) }, ic('extract', 15), 'Estrai');
  const dupSel = h(
    'button',
    {
      class: 'btn sm',
      onclick: () => {
        storia.prima();
        const out = [];
        for (const e of entries) {
          out.push(e);
          if (sel.has(e.key)) out.push({ key: 'p' + ++seq, src: e.src, size: e.size });
        }
        entries = out;
        render();
      },
    },
    ic('copy', 15),
    'Duplica',
  );
  const delSel = h(
    'button',
    {
      class: 'btn sm danger',
      onclick: () => {
        const n = entries.filter(e => sel.has(e.key)).length;
        if (n >= entries.length) return toast('Il documento non può restare senza pagine', 'error');
        storia.prima();
        entries = entries.filter(e => !sel.has(e.key));
        sel.clear();
        render();
        toastActions(`${plural(n, 'pagina eliminata', 'pagine eliminate')}`, [['Annulla', () => storia.undo()]]);
      },
    },
    ic('trash', 15),
    'Elimina',
  );
  const selBar = h('div', { class: 'ord-selbar' }, selCount, allBtn, noneBtn, invBtn, h('span', { class: 'grow' }), exSel, dupSel, delSel);
  // tastiera: Ctrl+A tutte, Esc nessuna, Canc elimina le selezionate
  const onKey = ev => {
    if (!grid.isConnected || ev.target.closest?.('input,textarea,select,[contenteditable="true"]') || document.querySelector('.scrim')) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'a') {
      ev.preventDefault();
      entries.forEach(e => sel.add(e.key));
      updSel();
    } else if (ev.key === 'Escape' && sel.size) {
      sel.clear();
      updSel();
    } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel.size) {
      ev.preventDefault();
      delSel.click();
    }
  };
  document.addEventListener('keydown', onKey);
  onLeave(() => document.removeEventListener('keydown', onKey));
  function render() {
    grid.replaceChildren(...entries.map(cardFor));
    entries.forEach((e, i) => {
      const el = elFor.get(e.key);
      el._badge.textContent = i + 1;
      el.classList.toggle('sel', sel.has(e.key));
      const l = el.querySelector('[aria-label="Sposta indietro"]'),
        r = el.querySelector('[aria-label="Sposta avanti"]');
      if (l) l.disabled = i === 0;
      if (r) r.disabled = i === entries.length - 1;
    });
    const moved = entries.length !== N || entries.some((e, i) => e.src !== i);
    info.textContent = `${plural(entries.length, 'pagina', 'pagine')} nel documento finale${moved ? '' : ' · ordine originale'}.`;
    updSel();
  }
  const exBtn = h(
    'button',
    { class: 'btn', disabled: true, onclick: () => extract(entries.filter(e => sel.has(e.key))) },
    ic('extract', 18),
    h('span', {}, 'Estrai le pagine selezionate'),
  );
  // le pagine scelte, nell'ordine attuale, in un PDF a sé; se richiesto escono anche dal documento
  async function extract(list) {
    if (!list.length) return;
    if (xs.remove && list.length >= entries.length)
      return toast('Non puoi togliere tutte le pagine: il documento resterebbe vuoto. Scegli «Tienile anche nel documento».', 'error');
    const positions = list.map(e => entries.indexOf(e) + 1).sort((a, b) => a - b);
    const ordered = entries.filter(e => list.includes(e));
    const build = async arr => {
      const src = await loadLib(doc.bytes),
        out = await PDFDocument.create();
      const real = arr.filter(e => e.src !== 'blank').map(e => e.src),
        cp = await out.copyPages(src, real);
      let k = 0;
      for (const e of arr) {
        if (e.src === 'blank') out.addPage(e.size || [595.28, 841.89]);
        else out.addPage(cp[k++]);
      }
      DocStruct.carry(out, [{ src, map: posMap(arr) }]);
      return saveDoc(out);
    };
    let res = null;
    await withBusy(list.length === 1 ? 'Estrazione della pagina…' : 'Estrazione delle pagine…', async () => {
      const extracted = await build(ordered);
      let rest = null;
      if (xs.remove) {
        storia.prima();
        const keep = entries.filter(e => !list.includes(e));
        rest = await build(keep);
        entries = keep;
        for (const e of list) sel.delete(e.key);
        render();
      } else {
        sel.clear();
        render();
      }
      res = { base: doc.base, positions, extracted, rest };
    });
    if (res) showExtracted(res);
  }
  let dragKey = null;
  grid.addEventListener(
    'dragstart',
    ev => {
      dragKey = ev.target.closest?.('[data-sort]')?.dataset.sort || null;
    },
    true,
  );
  makeSortable(grid, keys => {
    storia.prima();
    if (dragKey && sel.has(dragKey) && sel.size > 1) {
      const group = entries.filter(e => sel.has(e.key)).map(e => e.key),
        rest = keys.filter(k => !sel.has(k) || k === dragKey);
      const at = rest.indexOf(dragKey);
      rest.splice(at, 1, ...group);
      keys = rest;
    }
    entries.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
    dragKey = null;
    render();
  });
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar' },
        h(
          'div',
          { class: 'tb-title' },
          IS_TOUCH
            ? 'Tieni premuta una pagina per spostarla, o usa le frecce'
            : 'Trascina le pagine nella posizione desiderata (anche più pagine selezionate insieme)',
        ),
      ),
      selBar,
      grid,
    ),
    [
      sec('Documento', info),
      sec(
        'Azioni rapide',
        h(
          'button',
          {
            class: 'btn',
            onclick: () => {
              entries.reverse();
              render();
            },
          },
          ic('swap', 18),
          'Inverti l’ordine',
        ),
        h(
          'button',
          {
            class: 'btn',
            onclick: () => {
              storia.prima();
              const last = entries[entries.length - 1];
              entries.push({ key: 'p' + ++seq, src: 'blank', size: last && last.src !== 'blank' ? sizes[last.src] : last?.size || [595.28, 841.89] });
              render();
              grid.lastChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            },
          },
          ic('blank', 18),
          'Aggiungi pagina bianca',
        ),
        h('button', { class: 'btn', onclick: () => storia.tutto() }, ic('reset', 18), 'Ripristina ordine originale'),
        ...storia.bottoni().slice(0, 2),
      ),
      sec(
        'Estrai pagine',
        selInfo,
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                entries.forEach(e => sel.add(e.key));
                render();
              },
            },
            'Tutte',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                render();
              },
            },
            'Nessuna',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                entries.forEach(e => (sel.has(e.key) ? sel.delete(e.key) : sel.add(e.key)));
                render();
              },
            },
            'Inverti',
          ),
        ),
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
        exBtn,
        h('div', { class: 'muted small' }, 'Le pagine estratte diventano un PDF in più da scaricare; il file di partenza non viene sostituito.'),
      ),
      // Organizza → Impagina: le pagine così come sono adesso (ordine, bianche, duplicate) passano a Impagina senza scaricare nulla
      TOOLS.impagina
        ? sec(
            'Più pagine per foglio',
            h('div', { class: 'muted small' }, 'Vuoi stamparle 2 o 4 per foglio, o a libretto? Passa a Impagina con le pagine in quest’ordine.'),
            h(
              'button',
              {
                class: 'btn',
                onclick: async () => {
                  const f = await withBusy('Preparazione delle pagine…', async () => {
                    const src = await loadLib(doc.bytes),
                      out = await PDFDocument.create();
                    const real = entries.filter(e => e.src !== 'blank').map(e => e.src),
                      cp = await out.copyPages(src, real);
                    let k = 0;
                    for (const e of entries) {
                      if (e.src === 'blank') out.addPage(e.size || [595.28, 841.89]);
                      else out.addPage(cp[k++]);
                    }
                    DocStruct.carry(out, [{ src, map: posMap(entries) }]);
                    return new File([await saveDoc(out)], doc.base + '.pdf', { type: 'application/pdf' });
                  });
                  if (f) handoff('impagina', f);
                },
              },
              ic(TOOLS.impagina.icon, 18),
              'Impagina queste pagine',
            ),
          )
        : null,
      h(
        'div',
        { class: 'hint' },
        'Usa le frecce sotto ogni miniatura per spostamenti di precisione, l’icona copia per duplicare, quella di estrazione per salvare la pagina in un PDF a sé e il cestino per eliminare.',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('check', 18), 'Applica le modifiche')],
  );
  render();
  Flow.trackTool(() => entries.map(e => (e.src === 'blank' ? 'b' : e.src)).join(','), {
    save: () => JSON.stringify(entries.map(e => [e.src, e.size || null])),
    restore: s => {
      entries = JSON.parse(s)
        .filter(([src]) => src === 'blank' || src < N)
        .map(([src, size]) => ({ key: 'p' + ++seq, src, ...(size ? { size } : {}) }));
      elFor.clear();
      render();
    },
  });

  async function run() {
    if (!entries.length) return toast('Il documento non può restare senza pagine', 'error');
    await withBusy(
      'Riordino in corso…',
      async () => {
        const src = await loadLib(doc.bytes);
        const out = await PDFDocument.create();
        const idx = entries.filter(e => e.src !== 'blank').map(e => e.src);
        const copied = await out.copyPages(src, idx);
        let k = 0;
        for (const e of entries) {
          if (e.src === 'blank') out.addPage(e.size || [595.28, 841.89]);
          else out.addPage(copied[k++]);
        }
        DocStruct.carry(out, [{ src, map: posMap(entries) }]); // segnalibri sulle pagine nella nuova posizione, allegati
        showResult([{ name: `${doc.base}-riordinato.pdf`, bytes: await saveDoc(out), info: plural(entries.length, 'pagina', 'pagine') }]);
      },
      { job: true },
    );
  }
}

/* ----------------------------- NUMERAZIONE ------------------------- */
export async function startNumbers(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const today = new Date().toLocaleDateString('it-IT');
  const st = {
    num: true,
    pos: 'bc',
    format: 'Pagina {n} di {N}',
    custom: '{n}',
    start: 1,
    header: false,
    hText: doc.base,
    hAlign: 'c',
    footer: false,
    fText: 'Documento riservato · {data}',
    fAlign: 'l',
    font: 'helv',
    size: 10,
    color: '#333333',
    bold: false,
    margin: 12,
    range: 'all',
    rangeText: `1-${N}`,
    skipFirst: false,
  };
  const FORMATS = [
    ['{n}', '1'],
    ['Pagina {n}', 'Pagina 1'],
    ['Pagina {n} di {N}', 'Pagina 1 di 12'],
    ['{n} / {N}', '1 / 12'],
    ['- {n} -', '- 1 -'],
    ['Pag. {n}', 'Pag. 1'],
    ['custom', 'Personalizzato…'],
  ];
  const err = h('div', { class: 'err-text' });
  const viewer = new Viewer(doc, { onOverlay: drawPreview });

  function pagesSet() {
    let list;
    if (st.range === 'all') list = Array.from({ length: N }, (_, i) => i + 1);
    else list = [...new Set(parseRanges(st.rangeText, N).flat())].sort((a, b) => a - b);
    if (st.skipFirst) list = list.filter(p => p !== 1);
    return list;
  }
  function slotsFor(pageNo, list) {
    const idx = list.indexOf(pageNo);
    if (idx < 0) return null;
    const n = st.start + idx,
      total = st.start + list.length - 1;
    const fill = s =>
      s
        .replace(/\{n\}/g, n)
        .replace(/\{N\}/g, total)
        .replace(/\{data\}/g, today)
        .replace(/\{file\}/g, doc.base);
    const slots = {};
    const add = (k, s) => {
      s = fill(s).trim();
      if (!s) return;
      slots[k] = slots[k] ? slots[k] + '    ' + s : s;
    };
    if (st.header) add('t' + st.hAlign, st.hText);
    if (st.num) add(st.pos, st.format === 'custom' ? st.custom : st.format);
    if (st.footer) add('b' + st.fAlign, st.fText);
    return slots;
  }
  const mm = v => (v * 72) / 25.4;
  function drawPreview(pi, ov, z) {
    ov.replaceChildren();
    let list;
    try {
      list = pagesSet();
      err.textContent = '';
    } catch (e) {
      err.textContent = e.message;
      return;
    }
    const slots = slotsFor(pi + 1, list);
    if (!slots) return;
    const W = viewer.vw,
      H = viewer.vh,
      m = mm(st.margin),
      S = st.size;
    measureBaselines();
    const kb = BASELINE[st.font + '1'] ?? 0.85;
    for (const [k, text] of Object.entries(slots)) {
      const baseline = k[0] === 't' ? m + S * 0.72 : H - m;
      const el = h(
        'div',
        {
          class: 'num-prev' + (k[1] === 'c' ? ' c' : ''),
          style: {
            top: (baseline - kb * S) * z + 'px',
            fontSize: S * z + 'px',
            fontFamily: FONT_CSS[st.font],
            fontWeight: st.bold ? 700 : 400,
            color: st.color,
          },
        },
        text,
      );
      if (k[1] === 'l') el.style.left = m * z + 'px';
      else if (k[1] === 'c') el.style.left = (W / 2) * z + 'px';
      else el.style.right = m * z + 'px';
      ov.append(el);
    }
  }
  const upd = () => {
    viewer.refresh();
  };
  const posGrid = () => {
    const g = h('div', { class: 'pos-grid' });
    const b = k =>
      h(
        'button',
        {
          class: st.pos === k ? 'on' : '',
          title: {
            tl: 'In alto a sinistra',
            tc: 'In alto al centro',
            tr: 'In alto a destra',
            bl: 'In basso a sinistra',
            bc: 'In basso al centro',
            br: 'In basso a destra',
          }[k],
          style: { justifyItems: k[1] === 'l' ? 'start' : k[1] === 'r' ? 'end' : 'center', padding: '0 8px' },
          onclick: () => {
            st.pos = k;
            g.replaceWith(posGrid());
            upd();
          },
        },
        h('i'),
      );
    g.append(b('tl'), b('tc'), b('tr'), h('div', { class: 'mid' }), b('bl'), b('bc'), b('br'));
    return g;
  };
  const alignSeg = key =>
    seg(
      [
        ['l', 'Sinistra'],
        ['c', 'Centro'],
        ['r', 'Destra'],
      ],
      st[key],
      v => {
        st[key] = v;
        upd();
      },
    );
  const customIn = h('input', {
    class: 'input',
    value: st.custom,
    hidden: true,
    placeholder: 'es. {n} di {N} – {file}',
    oninput: () => {
      st.custom = customIn.value;
      upd();
    },
  });
  const fmtSel = h(
    'select',
    {
      class: 'select',
      onchange: () => {
        st.format = fmtSel.value;
        customIn.hidden = st.format !== 'custom';
        upd();
      },
    },
    FORMATS.map(([v, l]) => h('option', { value: v }, l)),
  );
  fmtSel.value = st.format;
  const numBox = h(
    'div',
    { class: 'sec' },
    posGrid(),
    h('label', { class: 'field' }, 'Formato', fmtSel),
    customIn,
    h(
      'label',
      { class: 'field' },
      'Inizia a contare da',
      h('input', {
        class: 'input',
        type: 'number',
        value: st.start,
        min: 0,
        oninput: e => {
          st.start = parseInt(e.target.value) || 0;
          upd();
        },
      }),
    ),
  );
  const hBox = h(
    'div',
    { class: 'sec', hidden: !st.header },
    h('input', {
      class: 'input',
      value: st.hText,
      oninput: e => {
        st.hText = e.target.value;
        upd();
      },
    }),
    alignSeg('hAlign'),
  );
  const fBox = h(
    'div',
    { class: 'sec', hidden: !st.footer },
    h('input', {
      class: 'input',
      value: st.fText,
      oninput: e => {
        st.fText = e.target.value;
        upd();
      },
    }),
    alignSeg('fAlign'),
  );
  const rangeIn = h('input', {
    class: 'input',
    value: st.rangeText,
    hidden: true,
    oninput: () => {
      st.rangeText = rangeIn.value;
      upd();
    },
  });
  const fontSel = h(
    'select',
    {
      class: 'select',
      onchange: e => {
        st.font = e.target.value;
        upd();
      },
    },
    Object.entries(FONT_LABEL).map(([v, l]) => h('option', { value: v }, l)),
  );
  const colorIn = h('input', {
    type: 'color',
    value: st.color,
    oninput: e => {
      st.color = e.target.value;
      upd();
    },
  });

  workspace(
    stage,
    h('div', { class: 'ws-main vw' }, viewer.el),
    [
      sec(
        'Numeri di pagina',
        checkbox('Aggiungi la numerazione', st.num, v => {
          st.num = v;
          numBox.hidden = !v;
          upd();
        }),
        numBox,
      ),
      sec(
        'Intestazione',
        checkbox('Aggiungi un’intestazione in alto', st.header, v => {
          st.header = v;
          hBox.hidden = !v;
          upd();
        }),
        hBox,
      ),
      sec(
        'Piè di pagina',
        checkbox('Aggiungi un testo in calce', st.footer, v => {
          st.footer = v;
          fBox.hidden = !v;
          upd();
        }),
        fBox,
      ),
      h(
        'div',
        { class: 'muted small' },
        'Segnaposto: ',
        h('span', { class: 'kbd' }, '{n}'),
        ' pagina, ',
        h('span', { class: 'kbd' }, '{N}'),
        ' totale, ',
        h('span', { class: 'kbd' }, '{data}'),
        ' oggi, ',
        h('span', { class: 'kbd' }, '{file}'),
        ' nome file.',
      ),
      sec(
        'Aspetto',
        h('label', { class: 'field' }, 'Carattere', fontSel),
        h(
          'div',
          { class: 'row' },
          h(
            'label',
            { class: 'field grow' },
            'Dimensione',
            h('input', {
              class: 'input',
              type: 'number',
              min: 5,
              max: 48,
              value: st.size,
              oninput: e => {
                st.size = clamp(+e.target.value || 10, 4, 72);
                upd();
              },
            }),
          ),
          h(
            'label',
            { class: 'field grow' },
            'Margine (mm)',
            h('input', {
              class: 'input',
              type: 'number',
              min: 2,
              max: 60,
              value: st.margin,
              oninput: e => {
                st.margin = clamp(+e.target.value || 12, 0, 100);
                upd();
              },
            }),
          ),
          h('label', { class: 'field' }, 'Colore', colorIn),
        ),
        checkbox('Grassetto', st.bold, v => {
          st.bold = v;
          upd();
        }),
      ),
      sec(
        'Pagine',
        seg(
          [
            ['all', 'Tutte'],
            ['range', 'Intervallo'],
          ],
          st.range,
          v => {
            st.range = v;
            rangeIn.hidden = v !== 'range';
            upd();
          },
        ),
        rangeIn,
        checkbox('Escludi la prima pagina (copertina)', st.skipFirst, v => {
          st.skipFirst = v;
          upd();
        }),
        err,
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('check', 18), 'Applica la numerazione')],
  );
  onLeave(() => viewer.destroy());
  Flow.trackTool(() => JSON.stringify(st));
  requestAnimationFrame(() => viewer.render());

  async function run() {
    let list;
    try {
      list = pagesSet();
    } catch (e) {
      return toast(e.message, 'error');
    }
    if (!st.num && !st.header && !st.footer) return toast('Attiva almeno numerazione, intestazione o piè di pagina', 'error');
    await withBusy(
      'Applicazione in corso…',
      async () => {
        const pdf = await loadLib(doc.bytes);
        const font = await fontCache(pdf)(st.font, st.bold, false);
        const color = hexToRgb(st.color),
          m = mm(st.margin),
          S = st.size;
        pdf.getPages().forEach((page, i) => {
          const slots = slotsFor(i + 1, list);
          if (!slots) return;
          const T = pageTransform(page);
          for (const [k, raw] of Object.entries(slots)) {
            const text = pdfSafe(font, raw);
            const w = font.widthOfTextAtSize(text, S);
            const dx = k[1] === 'l' ? m : k[1] === 'c' ? (T.dw - w) / 2 : T.dw - m - w;
            const dy = k[0] === 't' ? m + S * 0.72 : T.dh - m;
            const p = T(dx, dy);
            page.drawText(text, { x: p.x, y: p.y, size: S, font, color, rotate: degrees(T.rot) });
          }
        });
        showResult([{ name: `${doc.base}-numerato.pdf`, bytes: await saveDoc(pdf) }]);
      },
      { job: true },
    );
  }
}

/* ---------- anteprima grande di una pagina ----------
   frecce ← → (o i pulsanti) per passare alle altre, + e − per ingrandire, Esc per chiudere; al telefono si scorre col dito quando è ingrandita */
export const PageLook = {
  open(list, start = 0) {
    if (!list.length) return;
    let i = start,
      zoom = 1,
      gen = 0;
    const view = h('div', { class: 'pl-view', tabindex: 0, 'aria-label': 'Pagina ingrandita' });
    const title = h('h3', { class: 'pl-t' }),
      pos = h('span', { class: 'muted small pl-pos', 'aria-live': 'polite' });
    const prev = iconBtn('left', 'Pagina precedente', () => go(-1)),
      next = iconBtn('right', 'Pagina successiva', () => go(1));
    const zLbl = h('span', { class: 'pl-z small' });
    const zout = iconBtn('zoomout', 'Riduci', () => setZoom(zoom / 1.5)),
      zin = iconBtn('zoomin', 'Ingrandisci', () => setZoom(zoom * 1.5)),
      zfit = iconBtn('fit', 'Adatta alla finestra', () => setZoom(1));
    const close = iconBtn('x', 'Chiudi', () => m.close());
    const m = modal(
      [
        h('div', { class: 'pl-head' }, title, pos, h('span', { class: 'grow' }), zout, zLbl, zin, zfit, close),
        h('div', { class: 'pl-body' }, prev, view, next),
      ],
      { cls: 'pl-modal' },
    );
    m.box.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowLeft' && zoom === 1) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'ArrowRight' && zoom === 1) {
        e.preventDefault();
        go(1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom(zoom * 1.5);
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom(zoom / 1.5);
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    });
    // al tocco: scorrimento orizzontale veloce a zoom 1 = pagina accanto
    let sx = null;
    view.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' && zoom === 1) sx = [e.clientX, e.clientY];
    });
    view.addEventListener('pointerup', e => {
      if (!sx) return;
      const dx = e.clientX - sx[0],
        dy = e.clientY - sx[1];
      sx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
    });
    view.addEventListener('dblclick', () => setZoom(zoom === 1 ? 2.25 : 1));
    function go(d) {
      const j = Math.max(0, Math.min(list.length - 1, i + d));
      if (j === i) return;
      i = j;
      zoom = 1;
      draw();
    }
    function setZoom(z) {
      zoom = Math.max(1, Math.min(6, z));
      draw();
    }
    async function draw() {
      const g = ++gen,
        e = list[i];
      title.textContent = typeof e.label === 'function' ? e.label(e.p) : e.label;
      pos.textContent = list.length > 1 ? `${i + 1} di ${list.length}` : '';
      prev.disabled = i === 0;
      next.disabled = i === list.length - 1;
      prev.hidden = next.hidden = list.length < 2;
      zLbl.textContent = Math.round(zoom * 100) + '%';
      zout.disabled = zfit.disabled = zoom === 1;
      zin.disabled = zoom >= 6;
      try {
        const W = Math.max(200, view.clientWidth - 16),
          H = Math.max(200, view.clientHeight - 16);
        const xrot = (((typeof e.rot === 'function' ? e.rot() : e.rot || 0) % 360) + 360) % 360;
        if (e.urls) {
          // immagini (Unisci, Immagini in PDF): si disegnano girate come nella miniatura
          const im = new Image();
          im.src = e.urls[e.p - 1];
          await im.decode();
          if (g !== gen) return;
          const sw = xrot % 180 ? im.naturalHeight : im.naturalWidth,
            sh = xrot % 180 ? im.naturalWidth : im.naturalHeight;
          const css = Math.min(W / sw, H / sh, 4) * zoom,
            k = Math.min(1, Math.sqrt(MAX_CANVAS_PX / (sw * sh)));
          const c = h('canvas', {
            class: 'pl-cv',
            width: Math.round(sw * k),
            height: Math.round(sh * k),
            style: { width: Math.round(sw * css) + 'px', height: Math.round(sh * css) + 'px' },
            role: 'img',
            'aria-label': title.textContent,
          });
          const ctx = c.getContext('2d');
          ctx.translate(c.width / 2, c.height / 2);
          ctx.rotate((xrot * Math.PI) / 180);
          ctx.scale(k, k);
          ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
          view.replaceChildren(c);
          view.classList.toggle('zoomed', zoom > 1);
          return;
        }
        const page = await e.pdfjs.getPage(e.p);
        if (g !== gen) return;
        const rot = (page.rotate + xrot) % 360;
        const v1 = page.getViewport({ scale: 1, rotation: rot });
        const fit = Math.min(W / v1.width, H / v1.height),
          css = fit * zoom,
          dpr = Math.min(2, devicePixelRatio || 1);
        let sc = css * dpr;
        const px = v1.width * v1.height * sc * sc;
        if (px > MAX_CANVAS_PX) sc *= Math.sqrt(MAX_CANVAS_PX / px);
        const vp = page.getViewport({ scale: sc, rotation: rot });
        const c = h('canvas', {
          class: 'pl-cv',
          width: Math.round(vp.width),
          height: Math.round(vp.height),
          style: { width: Math.round(v1.width * css) + 'px', height: Math.round(v1.height * css) + 'px' },
          role: 'img',
          'aria-label': title.textContent,
        });
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (g !== gen) return;
        // si tiene il centro della vista quando si ingrandisce
        const cx = view.scrollWidth ? (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth : 0.5,
          cy = view.scrollHeight ? (view.scrollTop + view.clientHeight / 2) / view.scrollHeight : 0.5;
        view.replaceChildren(c);
        view.classList.toggle('zoomed', zoom > 1);
        view.scrollLeft = cx * view.scrollWidth - view.clientWidth / 2;
        view.scrollTop = cy * view.scrollHeight - view.clientHeight / 2;
      } catch (err) {
        if (g === gen) view.replaceChildren(h('div', { class: 'muted pl-err' }, 'Anteprima non disponibile per questa pagina.'));
      }
    }
    requestAnimationFrame(() => {
      draw();
      view.focus({ preventScroll: true });
    });
    return m;
  },
};
