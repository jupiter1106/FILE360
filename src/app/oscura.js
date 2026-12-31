import { Scelte, openPdf, parallelSlots, sec, storiaModifiche, toolBtn, workspace } from './attrezzi-pdf.js';
import { carica, checkbox, loadLib, plural, seg, toast, toastActions } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { Jobs, withBusy } from './lavori.js';
import { disponibile, pdfDocument } from './librerie.js';
import { prendiIntento, sapFare } from './menu-pagina.js';
import { onLeave } from './navigazione.js';
import { pageHasImage } from './ocr-motore.js';
import { REDACT_MODELS, RedactKit, startRedactMany } from './oscura-kit.js';
import { oscuraPagine } from './oscura/pagine.js';
import { oscuraRicerca } from './oscura/ricerca.js';
import { oscuraRifai } from './oscura/rifai.js';
import { statoOscura } from './oscura/stato.js';
import { PiiKit } from './pii.js';
import { ricorda, rifacibile } from './scelte-ricordate.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-oscura.css';
aggiungiStile(STILE_DEL_MODULO, 'app-oscura');
/* Oscura: lo strumento */
// le scelte che il passaggio ricorda, oltre alle aree
// (trovati: quali tipi di dati fra quelli trovati si sono oscurati e quali no, { si, no, solo })
const SCELTE = ['color', 'dpi', 'meta', 'clean', 'verify', 'report', 'model', 'trovati'];
export async function startRedact(stage, files, _tool, auto = null) {
  // lo stato di questa apertura, condiviso con le parti della cartella oscura/ (stato.js e le fabbriche)
  const os = statoOscura();
  os.auto = auto;
  oscuraPagine(os);
  oscuraRicerca(os);
  oscuraRifai(os);

  // l'elenco dei Comuni (riconoscere città e province) c'è sempre prima di cercare i dati: il risultato non dipende da quando lo si apre
  await carica('COMUNI_IT').catch(() => {});
  // più file: stesso modello e stesse regole su ciascuno, in automatico (startRedactMany)
  if (!auto && files.length > 1) return startRedactMany(stage, files);
  const RK = RedactKit;
  os.RK = RK;
  // auto: il motore lavora senza interfaccia (per «più file») e restituisce il risultato invece di mostrarlo
  const busy = (t, fn, o) => (auto ? fn() : withBusy(t, fn, o));
  os.busy = busy;
  const doc = await busy('Apertura del documento…', () => openPdf(files[0]));
  os.doc = doc;
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  os.N = N;
  const origBytes = doc.bytes; // (l'impronta del rapporto è quella del file ricevuto)
  os.origBytes = origBytes;
  const boxes = Array.from({ length: N }, () => []);
  os.boxes = boxes;
  os.bid = 0;
  os.metti = aree => {
    aree.forEach((l, i) => i < N && (boxes[i] = l));
    os.bid = Math.max(0, ...boxes.flat().map(b => b.id || 0));
  };
  // com'è adesso, per riaprirlo o rifarlo
  os.com = () => ({ aree: boxes, st: Object.fromEntries(SCELTE.map(k => [k, st[k]])) });
  const st = {
    color: 'match',
    dpi: 200,
    preview: false,
    meta: true,
    regex: false,
    cs: false,
    pan: false,
    pick: 'words',
    verify: true,
    model: 'gdpr',
    report: true,
    clean: true,
    ...(auto?.st || {}),
  };
  // (metadati, commenti, verifica e maiuscole no: sceglierli per un documento non deve togliere protezione a quelli che verranno)
  if (!auto)
    ricorda('oscura', st, ['color', 'dpi', 'model', 'report'], {
      rimetti() {
        if (modSel.value !== st.model) {
          modSel.value = st.model;
          cambiaModello();
        }
        os.drawHint();
        os.changed();
      },
    });
  // com'era il passaggio che si sta cambiando: { aree, st } (prima della 2.51 solo le aree)
  const era = auto ? null : Flow.ripresa('oscura');
  Object.assign(st, era?.st);
  os.metti((Array.isArray(era) ? era : era?.aree) || []);
  os.st = st;
  const keyOf = t =>
    RK.normChars(String(t || ''))
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  os.keyOf = keyOf;
  os.quietAdd = false;
  /* —— fuori dal testo delle pagine: campi compilati, commenti, collegamenti, allegati, segnalibri, metadati ——
     I dati personali stanno spesso anche lì (una nota con l'IBAN, il codice fiscale in un campo, l'e-mail in un
     collegamento). I campi compilati diventano parte della pagina: si trovano e si oscurano come il resto del testo.
     Commenti e collegamenti con dati personali si tolgono dal file prodotto (opzione, attiva di base); allegati e
     segnalibri non vengono copiati; i metadati seguono la loro opzione. */
  const outside = { comments: [], links: [], fields: 0, attach: [], outline: [], meta: '', flattened: false, flatFail: false, hits: [] };
  os.outside = outside;
  const leggiFuori = async () => {
    const o = outside;
    // le domande al motore partono a gruppi: una alla volta, ognuna aspetterebbe il disegno in corso
    const note = [];
    for (let da = 1; da <= N; da += 40)
      note.push(
        ...(await Promise.all(
          Array.from({ length: Math.min(40, N - da + 1) }, (_, i) =>
            doc.pdfjs
              .getPage(da + i)
              .then(g => g.getAnnotations())
              .catch(() => []),
          ),
        )),
      );
    for (const [i, anns] of note.entries()) {
      const p = i + 1;
      for (const a of anns) {
        if (a.subtype === 'Widget') {
          if (a.fieldType !== 'Sig' && a.fieldValue != null && String(a.fieldValue).trim() && String(a.fieldValue) !== 'Off') o.fields++;
          continue;
        }
        if (a.subtype === 'Link') {
          const u = a.url || a.unsafeUrl;
          if (u) o.links.push({ p, url: String(u) });
          continue;
        }
        if (a.subtype === 'Popup') continue;
        o.comments.push({ p, t: [a.titleObj?.str, a.contentsObj?.str, a.richText?.str].filter(Boolean).join(' '), sub: a.subtype });
      }
    }
    try {
      const at = await doc.pdfjs.getAttachments();
      if (at)
        for (const [k, v] of Object.entries(at))
          o.attach.push({
            name: v.filename || k,
            t: (() => {
              try {
                return new TextDecoder().decode(v.content).slice(0, 20000);
              } catch {
                return '';
              }
            })(),
          });
    } catch {}
    try {
      const walk = l =>
        (l || []).forEach(x => {
          o.outline.push(x.title || '');
          walk(x.items);
        });
      walk(await doc.pdfjs.getOutline());
    } catch {}
    try {
      const md = await doc.pdfjs.getMetadata();
      o.meta = [
        ...Object.values(md?.info || {}).filter(v => typeof v === 'string'),
        md?.metadata?.getAll ? Object.values(md.metadata.getAll()).flat().join(' ') : '',
      ].join(' ');
    } catch {}
    // i dati personali che si trovano lì (si cercano come nel testo; per mostrarli e per la verifica finale)
    const scan = (where, text) => {
      if (!text || !text.trim()) return;
      for (const f of PiiKit.detect(text, {})) if (!PiiKit.SOFT.has(f.cat)) o.hits.push({ where, cat: f.cat, text: f.text.replace(/\s+/g, ' ').trim() });
    };
    o.comments.forEach(c => scan('commento', c.t));
    // collegamenti: e-mail e telefono sono sempre dati personali; gli indirizzi web si tolgono solo se contengono un dato oscurato
    o.links
      .filter(l => /^(mailto|tel|sms):/i.test(l.url))
      .forEach(l => {
        let u = l.url.replace(/^(mailto|tel|sms):/i, '').replace(/[?#].*$/, '');
        try {
          u = decodeURIComponent(u);
        } catch {}
        o.hits.push({ where: 'collegamento', cat: /^mailto/i.test(l.url) ? 'email' : 'tel', text: u });
      });
    o.attach.forEach(a => scan('allegato', a.name + ' ' + a.t));
    scan('segnalibro', o.outline.join(' \n '));
    scan('metadati', o.meta);
    if (o.fields) {
      try {
        const L = await loadLib(doc.bytes),
          form = L.getForm();
        if (form.getFields().length) {
          form.flatten();
          const nb = await L.save({ useObjectStreams: false }),
            pj = await pdfDocument({ data: nb.slice(), isEvalSupported: false }).promise;
          if (pj.numPages === N) {
            try {
              doc.pdfjs.destroy();
            } catch {}
            doc.bytes = nb;
            doc.pdfjs = pj;
            o.flattened = true;
          } else {
            pj.destroy();
            o.flatFail = true;
          }
        }
      } catch (e) {
        console.warn('campi del modulo', e);
        o.flatFail = true;
      }
    }
  };
  // un documento con campi si controlla prima di mostrarlo (i campi compilati diventano parte della pagina); gli altri si
  // vedono subito e il controllo finisce intanto: chi cerca o oscura lo aspetta (os.fuori)
  const campi = auto || (await doc.pdfjs.getFieldObjects().catch(() => 1));
  if (campi) await busy('Controllo di commenti, campi e allegati…', leggiFuori);
  os.fuori = campi ? null : leggiFuori();
  const outsideN = () => outside.comments.length + outside.links.length + outside.attach.length + outside.outline.length + outside.fields;
  // modelli: quali categorie si scelgono da sole dopo la ricerca (le altre restano nell'elenco, da spuntare)
  const MODELS = REDACT_MODELS;
  os.MODELS = MODELS;
  const idxCache = new Map();
  os.idxCache = idxCache;
  os.results = [];
  os.pii = null; // risultati della ricerca e dei dati sensibili (da confermare)
  // annulla, ripeti e ripristina tutto: il meccanismo comune a tutti gli strumenti che modificano (Ctrl+Z, Ctrl+Y)
  const storia = storiaModifiche({
    get: () => boxes,
    set: v => {
      v.forEach((b, i) => {
        boxes[i] = b;
      });
      os.changed();
    },
    cosa: 'documento',
    tasti: !auto,
  });
  os.storia = storia;
  // un motore OCR per gruppo di pagine scansionate (creati solo se servono)
  const workers = [];
  os.workers = workers;
  onLeave(() => {
    workers.forEach(w => w && w.then(x => x.terminate()).catch(() => {}));
  });

  /* —— sfondo sotto un'area (per il colore automatico) —— */
  const imgCache = new Map();
  os.imgCache = imgCache;

  /* —— vista —— */
  const previewBtn = toolBtn('eye', 'Anteprima finale', 'Mostra come apparirà il documento', () => {
    st.preview = !st.preview;
    previewBtn.classList.toggle('on', st.preview);
    viewer.refresh();
  });
  // al telefono l'elenco dei dati trovati è sotto la pagina: in cima, il conto e la scorciatoia per arrivarci
  const inCima = el => el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const piiJump = h('button', {
    class: 'btn sm pii-jump',
    hidden: true,
    onclick: () => {
      inCima(piiBox);
      const t = piiBox.querySelector('.pii-title');
      t?.focus({ preventScroll: true });
    },
  });
  os.piiJump = piiJump;
  const clearPageBtn = toolBtn('trash', 'Svuota pagina', 'Rimuovi le aree di questa pagina', () => {
    if (!boxes[viewer.page - 1].length) return;
    os.save();
    boxes[viewer.page - 1] = [];
    os.changed();
  });
  // al tocco: con «Parole» la pagina scorre da sola e un tocco sceglie; dove il dito disegna serve «Scorri» (os.draw lo mostra)
  const panBtn = toolBtn('hand', 'Scorri', 'Tocca per scorrere la pagina invece di disegnare', () => scorri(!st.pan));
  os.panBtn = panBtn;
  const scorri = si => {
    st.pan = si;
    panBtn.classList.toggle('on', si);
    viewer.overlay.dataset.pan = si ? '1' : '';
    viewer.refresh();
  };
  // scelta veloce: clic su una parola (o trascinando da una parola all'altra, doppio clic per la riga intera);
  // nello spazio vuoto si disegna un'area libera
  const pickSeg = seg(
    [
      ['words', 'Parole'],
      ['area', 'Area libera'],
    ],
    st.pick,
    v => {
      st.pick = v;
      scorri(false);
    },
  );
  pickSeg.classList.add('rpick');
  pickSeg.title = 'Parole: clic sulle parole da oscurare · Area libera: trascina un rettangolo';
  // «Ripristina» al tocco sta con le aree, fra le opzioni: nella barra finiva fuori dallo schermo
  let ripristina = null;
  const viewer = auto
    ? { refresh() {}, go() {}, render() {}, destroy() {}, page: 1, cur: 1, overlay: h('div'), el: h('div'), thumbBtns: [], toPt: () => ({ x: 0, y: 0 }) }
    : new Viewer(doc, {
        tools: (() => {
          const [u, r, t] = storia.bottoni();
          if (!IS_TOUCH) return [pickSeg, previewBtn, u, r, clearPageBtn, t];
          t.className = 'btn sm';
          t.lastChild.remove();
          ripristina = t;
          return [pickSeg, panBtn, previewBtn, u, clearPageBtn];
        })(),
        onOverlay: os.draw,
        fit: IS_TOUCH ? 'page' : 'width',
      });
  os.viewer = viewer;
  const wordsBy = new Map(); // pagina -> { idx, words }
  os.wordsBy = wordsBy;
  const COLOR_NEXT = { auto: '#000000', '#000000': '#FFFFFF', '#FFFFFF': 'auto' };
  const COLOR_LBL = { auto: 'automatico', '#000000': 'nero', '#FFFFFF': 'bianco' };
  os.COLOR_LBL = COLOR_LBL;
  const ov = viewer.overlay;
  ov.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const rm = e.target.closest('[data-rm]'),
      col = e.target.closest('[data-col]');
    if (st.pan && !rm && !col) return;
    if (rm) {
      e.preventDefault();
      os.save();
      const pi = viewer.page - 1;
      boxes[pi] = boxes[pi].filter(b => String(b.id) !== rm.dataset.rm);
      os.changed();
      return;
    }
    if (col) {
      e.preventDefault();
      os.save();
      const b = boxes[viewer.page - 1].find(x => String(x.id) === col.dataset.col);
      if (b) b.color = COLOR_NEXT[b.color || 'auto'];
      os.changed();
      return;
    }
    if (e.target.closest('.rbox')) return;
    const wEl = st.pick === 'words' && e.target.closest('.rword');
    if (wEl) {
      e.preventDefault();
      const W = wordsBy.get(viewer.page);
      if (!W) return;
      const a = +wEl.dataset.w;
      let b = a,
        moved = false;
      const paint = () => {
        const [i0, i1] = [Math.min(a, b), Math.max(a, b)];
        ov.querySelectorAll('.rword').forEach(el => el.classList.toggle('pick', +el.dataset.w >= i0 && +el.dataset.w <= i1));
      };
      paint();
      ov.setPointerCapture(e.pointerId);
      const mv = ev => {
        const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.rword');
        if (t && +t.dataset.w !== b) {
          b = +t.dataset.w;
          moved = true;
          paint();
        }
      };
      const up = async ev => {
        ov.removeEventListener('pointermove', mv);
        ov.removeEventListener('pointerup', up);
        ov.removeEventListener('pointercancel', up);
        // il dito stava scorrendo la pagina: nessuna parola scelta
        if (ev.type === 'pointercancel') return ov.querySelectorAll('.rword.pick').forEach(el => el.classList.remove('pick'));
        const [i0, i1] = [Math.min(a, b), Math.max(a, b)],
          pi = viewer.page - 1;
        // un clic su una parola già oscurata la toglie
        const hitOf = w =>
          boxes[pi].filter(r =>
            w.boxes.some(q => {
              const ix = Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x),
                iy = Math.min(q.y + q.h, r.y + r.h) - Math.max(q.y, r.y);
              return ix > 0 && iy > 0 && ix * iy > q.w * q.h * 0.6;
            }),
          );
        if (!moved && hitOf(W.words[a]).length) {
          os.save();
          const rm = new Set(hitOf(W.words[a]).map(r => r.id));
          boxes[pi] = boxes[pi].filter(r => !rm.has(r.id));
          os.changed();
          return;
        }
        os.save();
        await os.addBoxes(viewer.page, os.joinBoxes(W.words.slice(i0, i1 + 1).flatMap(w => w.boxes.map((q, j) => ({ ...q, t: j ? '' : w.t })))));
        os.changed();
        // la stessa parola (o frase) altrove nel documento: un clic per oscurarla ovunque
        const phrase = W.words
          .slice(i0, i1 + 1)
          .map(w => w.t)
          .join(' ')
          .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        if (phrase.length >= 3 && typeof toastActions === 'function')
          toastActions(`Oscurare «${phrase.length > 28 ? phrase.slice(0, 28) + '…' : phrase}» anche dove compare nel resto del documento?`, [
            [
              'Sì, ovunque',
              async () => {
                qIn.value = phrase;
                await os.search();
                if (os.results.some(r => r.on)) await os.addResults();
              },
            ],
          ]);
      };
      ov.addEventListener('pointermove', mv);
      ov.addEventListener('pointerup', up);
      ov.addEventListener('pointercancel', up);
      return;
    }
    if (ov.dataset.tool === 'words') return; // al tocco, fuori dalle parole si scorre
    const p0 = viewer.toPt(e);
    const draft = h('div', { class: 'draft' });
    ov.append(draft);
    ov.setPointerCapture(e.pointerId);
    let r = { x: p0.x, y: p0.y, w: 0, h: 0 };
    const mv = ev => {
      const p = viewer.toPt(ev);
      r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      Object.assign(draft.style, {
        left: r.x * viewer.cur + 'px',
        top: r.y * viewer.cur + 'px',
        width: r.w * viewer.cur + 'px',
        height: r.h * viewer.cur + 'px',
      });
    };
    const up = async () => {
      ov.removeEventListener('pointermove', mv);
      ov.removeEventListener('pointerup', up);
      ov.removeEventListener('pointercancel', up);
      draft.remove();
      if (r.w > 3 && r.h > 3) {
        os.save();
        await os.addBoxes(viewer.page, [{ ...r, manual: true }]);
        os.changed();
      }
    };
    ov.addEventListener('pointermove', mv);
    ov.addEventListener('pointerup', up);
    ov.addEventListener('pointercancel', up);
  });
  ov.addEventListener('dblclick', async e => {
    const wEl = st.pick === 'words' && e.target.closest('.rword, .rbox');
    if (!wEl) return;
    const W = wordsBy.get(viewer.page);
    if (!W) return;
    const p = viewer.toPt(e),
      w0 = W.words.find(w => w.boxes.some(q => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h));
    if (!w0) return;
    os.save();
    await os.addBoxes(viewer.page, os.joinBoxes(W.words.filter(w => w.line === w0.line).flatMap(w => w.boxes.map((q, j) => ({ ...q, t: j ? '' : w.t })))));
    os.changed();
  });
  // i passi che non avevano cambiato nulla si saltano: Ctrl+Z annulla sempre qualcosa di visibile
  if (!auto) onLeave(() => viewer.destroy());

  const countEl = h('div', { class: 'hint' });
  os.countEl = countEl;
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: os.run }, ic('redact', 18), 'Applica l’oscuramento');
  os.runBtn = runBtn;

  /* —— dati sensibili —— */
  const piiBox = h('div', { class: 'pii' });
  os.piiBox = piiBox;

  /* —— ricerca di parole —— */
  const qIn = h('input', {
    class: 'input redact-q',
    placeholder: 'Parola, nome, numero…',
    onkeydown: e => {
      if (e.key === 'Enter') os.search();
    },
  });
  os.qIn = qIn;
  const resList = h('div', { class: 'results' });
  os.resList = resList;
  const resHead = h('div', { class: 'row', hidden: true });
  os.resHead = resHead;
  const regexChk = h('input', { type: 'checkbox', onchange: () => (st.regex = regexChk.checked) });
  const csChk = h('input', { type: 'checkbox', onchange: () => (st.cs = csChk.checked) });

  const colorHint = h('div', { class: 'muted small', style: { marginTop: '6px' } });
  os.colorHint = colorHint;
  os.drawHint();
  if (auto) return os.redactAuto();
  const vediFuori = () =>
    sec(
      'Fuori dal testo delle pagine',
      (() => {
        const o = outside,
          cats = where => [...new Set(o.hits.filter(x => x.where === where).map(x => PiiKit.CATS[x.cat] || x.cat))];
        const li = (t, c) => h('li', {}, t, c && c.length ? h('span', { class: 'rd-out-pii' }, ' · dati personali: ' + c.join(', ')) : null);
        const mail = o.links.filter(l => /^(mailto|tel|sms):/i.test(l.url)).length;
        return h(
          'ul',
          { class: 'rd-out' },
          o.fields
            ? li(
                o.flattened
                  ? `${plural(o.fields, 'campo compilato', 'campi compilati')}: ora ${o.fields === 1 ? 'fa' : 'fanno'} parte della pagina, quindi si trovano e si oscurano come il resto del testo.`
                  : `${plural(o.fields, 'campo compilato', 'campi compilati')}: non si possono rendere parte della pagina, quindi vengono tolti dal file oscurato.`,
              )
            : null,
          o.comments.length ? li(`${plural(o.comments.length, 'commento o nota', 'commenti o note')}`, cats('commento')) : null,
          o.links.length
            ? li(`${plural(o.links.length, 'collegamento', 'collegamenti')}${mail ? ` (${mail} a e-mail o telefono)` : ''}`, cats('collegamento'))
            : null,
          o.attach.length ? li(`${plural(o.attach.length, 'allegato', 'allegati')}: non vengono copiati nel file oscurato`, cats('allegato')) : null,
          o.outline.length ? li(`${plural(o.outline.length, 'segnalibro', 'segnalibri')}: non vengono copiati`, cats('segnalibro')) : null,
        );
      })(),
      checkbox(
        'Togli commenti e note, e i collegamenti a e-mail, telefono o con dati oscurati',
        st.clean,
        v => {
          st.clean = v;
          os.updRun();
        },
        'Restano i collegamenti tra le pagine e quelli ai siti senza dati personali.',
      ),
    );
  const fuoriBox = outsideN() ? vediFuori() : h('div', { hidden: true });
  os.fuori?.then(() => {
    if (!outsideN()) return;
    fuoriBox.replaceWith(vediFuori());
    os.updRun();
  });
  const cambiaModello = () => {
    os.soloCat = null;
    st.model = modSel.value;
    if (os.pii) {
      os.pii.items.forEach(i => (i.on = os.pickOn(i.cat)));
      os.drawPii();
      viewer.refresh();
    }
  };
  const modSel = h(
    'select',
    { class: 'input rd-model', onchange: cambiaModello },
    ...Object.entries(MODELS).map(([k, m]) => h('option', { value: k, selected: k === st.model }, m.label)),
  );
  const ws = workspace(
    stage,
    h('div', { class: 'ws-main vw' }, piiJump, viewer.el),
    [
      sec(
        'Dati sensibili',
        h(
          'p',
          { class: 'muted small', style: { margin: '0 0 8px' } },
          'Nomi, codici fiscali, partite IVA, IBAN e carte, telefoni, email, indirizzi, nascita, documenti, targhe, ' +
            'utenze, IP, dati sanitari, giudiziari e particolari; importi e date da scegliere. Anche nelle scansioni e nelle pagine miste.',
        ),
        h('label', { class: 'field' }, 'Modello', modSel),
        h('button', { class: 'btn find-pii', style: { width: '100%' }, onclick: os.findPii }, ic('search', 16), 'Trova i dati sensibili'),
        piiBox,
      ),
      sec(
        'Cerca e oscura',
        h('div', { class: 'row' }, qIn, h('button', { class: 'btn', title: 'Cerca', onclick: () => os.search() }, ic('search', 16))),
        h('label', { class: 'check' }, csChk, 'Distingui maiuscole/minuscole'),
        h('label', { class: 'check' }, regexChk, 'Espressione regolare (avanzato)'),
        resHead,
        resList,
      ),
      sec('Aree', countEl, ripristina),
      rifacibile(() =>
        sec(
          'Colore delle aree',
          seg(
            [
              ['match', 'Sfondo'],
              ['auto', 'Auto'],
              ['#000000', 'Nero'],
              ['#FFFFFF', 'Bianco'],
            ],
            st.color,
            v => {
              st.color = v;
              os.drawHint();
              os.changed();
            },
          ),
          colorHint,
          h('div', { class: 'muted small', style: { marginTop: '4px' } }, 'Puoi cambiare il colore di una singola area con il pallino sull’area.'),
        ),
      ),
      fuoriBox,
      rifacibile(() =>
        sec(
          'Opzioni',
          h(
            'label',
            { class: 'field' },
            'Qualità delle pagine oscurate',
            seg(
              [
                [150, '150 dpi'],
                [200, '200 dpi'],
                [300, '300 dpi'],
              ],
              st.dpi,
              v => (st.dpi = v),
            ),
          ),
          checkbox('Rimuovi i metadati del documento', st.meta, v => (st.meta = v), 'Autore, titolo, software e date di creazione.'),
          checkbox(
            'Verifica il risultato rileggendolo',
            st.verify,
            v => (st.verify = v),
            'Le pagine oscurate si rileggono come farebbe chiunque: se un dato oscurato si legge ancora, te lo dico.',
          ),
          checkbox(
            'Rapporto di oscuramento',
            st.report,
            v => (st.report = v),
            'Un PDF a parte con che cosa è stato tolto (categorie e pagine, mai i dati), le impronte del file prima e dopo e l’esito della verifica: per dimostrarlo.',
          ),
        ),
      ),
      h(
        'div',
        { class: 'hint warn' },
        'Oscuramento definitivo: le pagine con aree oscurate diventano immagini, quindi ciò che sta sotto le aree sparisce davvero. Il resto del testo resta ricercabile.',
      ),
    ],
    [runBtn],
  );
  // sul telefono la pagina è larga quanto lo schermo; trovato qualcosa, resta ferma in alto e sotto scorre l'elenco
  viewer.ferma(ws);
  ws.dataset.zoom = '';
  os.ferma = () => (ws.dataset.ferma = os.pii?.items.length || os.results.length ? '' : 'alta');
  os.ferma();
  // l'elenco appena trovato sale sotto la pagina ferma (dopo che si è chiuso il pannello delle opzioni)
  os.elenco = el =>
    innerWidth <= 980 &&
    innerHeight >= 500 &&
    setTimeout(() => {
      inCima(el);
      el.querySelector('[tabindex]')?.focus({ preventScroll: true });
    }, 60);
  os.changed();
  // le scelte contano come modifica solo se c'è qualcosa da oscurare
  const scelte = () => SCELTE.map(k => st[k]);
  Flow.trackTool(() => JSON.stringify([boxes.map(b => b.map(x => [x.x, x.y, x.w, x.h, x.color])), boxes.some(b => b.length) ? scelte() : 0]), {
    save: () => JSON.stringify(os.com()),
  });
  // «oscura codici fiscali», «oscura Mario Rossi» da Ctrl+K: si cerca subito, le aree si controllano e si confermano
  const trova = async ({ cats, testo }) => {
    if (testo) {
      qIn.value = testo;
      await os.search();
      return;
    }
    os.soloCat = cats || null;
    await os.findPii();
    const n = os.pii?.items.filter(i => i.on).length;
    if (n) toast(`${plural(n, 'dato trovato', 'dati trovati')}: controlla e premi «Oscura»`);
    else if (os.pii?.items.length) toast('Nessun dato di questo tipo: nell’elenco ci sono gli altri trovati', 'error');
  };
  const daFare = prendiIntento('oscura');
  onLeave(sapFare('trova', trova));
  if (daFare?.fai === 'trova') requestAnimationFrame(() => trova(daFare));
  // le pagine scelte in un altro strumento (Pagine, OCR…): si comincia dalla prima
  const p0 = Scelte.prendi(doc.numPages)?.[0];
  if (p0 > 1 && viewer.page === 1) viewer.page = p0;
  requestAnimationFrame(() => viewer.render());
  // lettura anticipata delle pagine scansionate: «Trova i dati sensibili» e la ricerca le trovano già lette
  // (motori a parte, indici 100+, un processore lasciato libero, pausa durante gli altri lavori)
  let specAlive = true;
  onLeave(() => {
    specAlive = false;
  });
  if (disponibile('tesseract') && (!IS_TOUCH || (navigator.deviceMemory || 0) >= 6))
    setTimeout(async () => {
      const scans = [];
      for (let p = 1; p <= N && specAlive; p++) {
        try {
          if (await pageHasImage(doc.pdfjs, p)) scans.push(p);
          else {
            const idx = await RK.nativeIndex(doc.pdfjs, p);
            idx.scan = false;
            idxCache.set(p, Promise.resolve(idx));
          }
        } catch {}
      }
      let next = 0;
      const slot = async k => {
        for (;;) {
          while (specAlive && Jobs.running) await new Promise(r => setTimeout(r, 700));
          if (!specAlive) return;
          const i = next++;
          if (i >= scans.length) return;
          try {
            await os.indexOf(scans[i], 'Pagina', 100 + k);
          } catch (e) {
            console.warn('lettura anticipata', e);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(Math.max(1, parallelSlots() - 1), scans.length) }, (_, k) => slot(k)));
      for (let k = 100; k < workers.length; k++)
        if (workers[k]) {
          workers[k].then(x => x.terminate()).catch(() => {});
          workers[k] = null;
        }
    }, 900);
}
