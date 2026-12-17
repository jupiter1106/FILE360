import { ensurePdf, inParallel, makeSortable, openPdf, parallelSlots, sec, tick, workspace } from './attrezzi-pdf.js';
import {
  MAX_CANVAS_PX,
  canvasToBytes,
  carica,
  checkbox,
  fmtSize,
  iconBtn,
  lazyThumb,
  loadLib,
  modal,
  plural,
  renderPageCanvas,
  saveDoc,
  seg,
  showResult,
  stripExt,
} from './avvio.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { addFramePage, decodeImageFile, layoutImage } from './immagini.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument } from './librerie.js';
import { acceptFiles, onLeave } from './navigazione.js';
import STILE_DEL_MODULO from '../stile/moduli/app-strumenti-pagine.css';
aggiungiStile(STILE_DEL_MODULO, 'app-strumenti-pagine');
/* file360 · strumenti sulle pagine: Comprimi, Immagini in PDF e la scheda di pagina comune (pageCard, anteprima grande).
   Organizza, Ruota, Unisci e Dividi sono la vista Pagine (pagine.js). Caricati con lo strumento (carica). */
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
    { class: 'filelist' + (docs.length === 1 ? ' sl-ripete' : '') },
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
        // nello spazio di lavoro il file è già nella barra in alto: con un solo file titolo e scheda non si ripetono
        { class: 'toolbar' + (docs.length === 1 ? ' sl-ripete' : ''), style: { maxWidth: '820px', margin: '0 auto 16px' } },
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
