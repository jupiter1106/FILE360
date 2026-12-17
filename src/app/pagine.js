import {
  Scelte,
  keepMoveFocus,
  makeSortable,
  openPdf,
  parseRanges,
  posMap,
  rangesText,
  scorriAiBordi,
  sec,
  showExtracted,
  storiaModifiche,
  tick,
  workspace,
} from './attrezzi-pdf.js';
import {
  carica,
  checkbox,
  clamp,
  iconBtn,
  isImage,
  isPdf,
  loadLib,
  plural,
  renderPageCanvas,
  saveDoc,
  seg,
  setText,
  showResult,
  stripExt,
  toast,
  toastActions,
} from './avvio.js';
import { DocStruct } from './docstruct.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { imagesToPdfFile } from './immagini.js';
import { Incolla } from './incolla.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, degrees } from './librerie.js';
import { handoff, onLeave } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
import { pageCard } from './strumenti-pagine.js';
import STILE_DEL_MODULO from '../stile/moduli/app-pagine.css';
aggiungiStile(STILE_DEL_MODULO, 'app-pagine');
/* =====================================================================
   Pagine: Organizza, Ruota, Unisci, Dividi ed Estrai sono una sola superficie (fase 2 della fusione degli strumenti).
   Le pagine stanno al centro; ogni gesto fa la cosa che ci si aspetta: trascinare un PDF o una foto sulle pagine è unire,
   le forbici fra due pagine dividono il documento in più file, i tasti sotto la pagina la girano, la selezione si estrae,
   si copia, si gira o si elimina. I cinque indirizzi di sempre (Organizza, Ruota, Unisci, Dividi) aprono questa vista,
   ciascuno con la sua parte del pannello in cima. Le pagine selezionate valgono anche negli altri strumenti (Scelte).
   ===================================================================== */
// le pagine copiate con Ctrl+C: restano qui anche cambiando documento, fino alla prossima copia
const APPUNTI = { pagine: null };
// colori dei file divisi (la barretta sotto ogni pagina) e dei file d'origine (il pallino accanto al nome)
const COLORI = ['#7C5CFC', '#1E88E5', '#0FA38F', '#F2711C', '#E5484D', '#A855F7', '#22A06B', '#D4A017', '#3E63DD', '#DB2777'];
const A4 = [595.28, 841.89];

export async function startPagine(stage, files, tool, opt = {}) {
  const fuoco = opt.fuoco || 'ordina';
  const docs = [],
    sizes = [];
  let seq = 0;
  const misure = async dc => {
    const out = [];
    for (let i = 1; i <= dc.numPages; i++) {
      const v = (await dc.pdfjs.getPage(i)).getViewport({ scale: 1 });
      out.push([v.width, v.height]);
    }
    return out;
  };
  // un file (PDF o immagine) diventa un documento da cui prendere le pagine
  const apri = async f => {
    const dc = await openPdf(isPdf(f) ? f : await imagesToPdfFile([f], stripExt(f.name) + '.pdf'));
    if (!isPdf(f)) dc.base = f.name;
    dc.nome = f.name;
    docs.push(dc);
    sizes.push(await misure(dc));
    return docs.length - 1;
  };
  const pagineDi = d => Array.from({ length: docs[d].numPages }, (_, i) => ({ key: 'p' + ++seq, d, src: i, rot: 0 }));
  // apertura: il primo file è il documento; gli altri (Unisci) entrano subito dopo. Un file che non si apre si salta
  // con un avviso; se non se ne apre nessuno, l'errore è quello del primo
  let entries = [];
  {
    const errs = [];
    Busy.show(files.length > 1 ? 'Lettura dei file…' : 'Apertura del documento…');
    try {
      for (const [i, f] of files.entries()) {
        if (files.length > 1) Busy.set(i / files.length, f.name);
        try {
          entries.push(...pagineDi(await apri(f)));
        } catch (e) {
          errs.push([e, f]);
        }
      }
    } finally {
      Busy.hide();
    }
    if (!docs.length) {
      const [e, f] = errs[0] || [new Error('Impossibile aprire il file'), files[0]];
      e.file ||= f;
      throw e;
    }
    errs.forEach(([e, f]) => Errors.show(e, { file: f, skipped: true }));
  }
  const doc = docs[0],
    N = doc.numPages;
  const unione = docs.length > 1; // aperto con più file (Unisci)

  const elFor = new Map(),
    sel = new Set(); // sel: chiavi delle pagine selezionate
  // Dividi: tagli = pagine con cui comincia un file nuovo; fuori = pagine che non vanno in nessun file (pagine bianche di
  // separazione, pagine fuori dagli intervalli); nomi dei file, per la chiave della prima pagina
  const tagli = new Set(),
    fuori = new Set(),
    nomi = new Map();
  const det = new Map(); // verso trovato da solo, per pagina: { rot, sure, how }
  const xs = { remove: false }; // estrai: tieni le pagine nel documento, oppure toglile
  // annulla, ripeti, ripristina tutto: ogni spostamento, copia, rotazione, pagina aggiunta, eliminata o taglio
  const storia = storiaModifiche({
    get: () => ({ e: entries, t: [...tagli], f: [...fuori] }),
    set: v => {
      entries = v.e;
      tagli.clear();
      v.t.forEach(k => tagli.add(k));
      fuori.clear();
      v.f.forEach(k => fuori.add(k));
      elFor.clear();
      render();
    },
    cosa: 'documento',
  });
  const grid = h('div', { class: 'cards pg-cards' });
  const info = h('div', { class: 'muted small' }),
    selInfo = h('div', { class: 'muted small' });
  const sizeOf = e => (e.src === 'blank' ? e.size || A4 : sizes[e.d || 0][e.src]);
  const nomeDi = e =>
    e.src === 'blank'
      ? 'Pagina bianca'
      : !e.d
        ? unione
          ? docs[0].numPages > 1
            ? `${docs[0].base} · ${e.src + 1}`
            : docs[0].base
          : `Originale ${e.src + 1}`
        : docs[e.d].numPages > 1
          ? `${docs[e.d].base} · ${e.src + 1}`
          : docs[e.d].base;
  // la miniatura girata come uscirà, rimpicciolita quanto serve per stare nel riquadro
  function girata(el, e) {
    const c = el.querySelector('.thumb > canvas, .thumb > .blank-page');
    if (!c) return;
    const d = (((e.rot || 0) % 360) + 360) % 360;
    let k = 1;
    if (d % 180) {
      const [pw, ph] = sizeOf(e),
        th = el.querySelector('.thumb'),
        bw = (th.clientWidth || 146) - 16,
        bh = (th.clientHeight || 186) - 16,
        s0 = Math.min(bw / pw, bh / ph);
      k = Math.min(1, bw / (ph * s0), bh / (pw * s0));
    }
    c.style.transform = d ? `rotate(${d}deg) scale(${k})` : '';
    el._rotFlag.hidden = !d;
    el._rotFlag.lastChild.textContent = d + '°';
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
    } else c = pageCard(docs[e.d || 0], e.src + 1, { sortKey: e.key, label: nomeDi(e) });
    if (e.d) c.el.classList.add('ord-agg');
    if (docs.length > 1 && e.src !== 'blank') c.el.style.setProperty('--pg-f', COLORI[(e.d || 0) % COLORI.length]);
    Object.defineProperty(c.el, '_rot', { get: () => e.rot || 0 }); // l'anteprima grande la mostra girata come la miniatura
    c.el._rotFlag = h('span', { class: 'rot-flag', hidden: true }, ic('rotate', 12), '');
    const thumb = c.el.querySelector('.thumb');
    c.el._gruppo = h('i', { class: 'pg-gruppo', 'aria-hidden': 'true' });
    thumb.append(c.el._rotFlag, c.el._gruppo);
    c.badge = h('span', { class: 'badge' });
    c.el.prepend(c.badge);
    // forbici fra questa pagina e la precedente: un clic e da qui comincia un file nuovo (Dividi)
    c.el._forbice = h(
      'button',
      {
        type: 'button',
        class: 'pg-forbice',
        'aria-pressed': 'false',
        title: 'Dividi qui: da questa pagina comincia un file nuovo',
        'aria-label': 'Dividi prima di questa pagina',
        draggable: 'false',
        onmousedown: ev => ev.preventDefault(),
        onclick: ev => {
          ev.stopPropagation();
          taglia(e.key);
        },
      },
      ic('split', 14),
    );
    c.el.prepend(c.el._forbice);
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
        iconBtn('rotl', 'Ruota a sinistra', () => ruota([e], -90)),
        iconBtn('rotate', 'Ruota a destra', () => ruota([e], 90)),
        iconBtn('right', 'Sposta avanti', () => move(e, 1)),
        iconBtn('copy', 'Duplica', () => {
          storia.prima();
          const i = entries.indexOf(e);
          entries.splice(i + 1, 0, copia(e));
          render();
        }),
        iconBtn('extract', 'Estrai questa pagina in un PDF a sé', () => extract([e])),
        // una pagina bianca subito dopo questa, dello stesso formato
        iconBtn('blank', 'Aggiungi una pagina bianca dopo questa', () => {
          storia.prima();
          const i = entries.indexOf(e),
            nb = { key: 'p' + ++seq, d: 0, src: 'blank', rot: 0, size: sizeOf(e) };
          entries.splice(i + 1, 0, nb);
          render();
          evidenzia([nb]);
        }),
        iconBtn('trash', 'Elimina', () => {
          if (entries.length <= 1) return toast('Il documento non può restare senza pagine', 'error');
          storia.prima();
          entries.splice(entries.indexOf(e), 1);
          sel.delete(e.key);
          render();
        }),
      ),
    );
    elFor.set(e.key, c.el);
    c.el._badge = c.badge;
    return c.el;
  }
  const evidenzia = list => {
    elFor.get(list[0]?.key)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    for (const e of list) {
      const x = elFor.get(e.key);
      x?.classList.add('just-added');
      setTimeout(() => x?.classList.remove('just-added'), 1400);
    }
  };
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
      `${nomeDi(e)}: posizione ${j + 1} di ${entries.length}`,
    );
  }
  const copia = e => ({ key: 'p' + ++seq, d: e.d || 0, src: e.src, rot: e.rot || 0, ...(e.size ? { size: e.size } : {}) });
  // gira le pagine indicate di 90° alla volta (o le mette al verso dato: Raddrizza)
  function ruota(list, delta, assoluto = null) {
    if (!list.length) return;
    storia.prima();
    for (const e of list) {
      e.rot = (((assoluto ? assoluto.get(e.key) : (e.rot || 0) + delta) % 360) + 360) % 360;
      const el = elFor.get(e.key);
      if (el) girata(el, e);
    }
    render();
  }
  const scelte = () => (sel.size ? entries.filter(e => sel.has(e.key)) : entries);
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
      if (painting || ev.target.closest?.('.ord-chk,.pg-forbice')) ev.preventDefault();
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
      bordi.ferma();
      paintEnd = Date.now();
      painting = false;
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  const bordi = scorriAiBordi(),
    autoScroll = e => bordi.muovi(e, grid);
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
      bordi.ferma();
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
    const picked = entries.filter(e => sel.has(e.key)),
      pos = picked.map(e => entries.indexOf(e) + 1);
    // la selezione vale anche negli altri strumenti (OCR, Excel, Numeri, Filigrana…) per il documento così com'è qui
    Scelte.metti(pos, entries.length);
    selInfo.textContent = picked.length
      ? `Selezionate: ${plural(picked.length, 'pagina', 'pagine')} (${rangesText(pos)}).`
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
    [delSel, dupSel, exSel, cutSel].forEach(b => {
      b.hidden = !picked.length;
    });
    // «Dividi qui»: un file nuovo comincia con la prima pagina di ogni blocco di pagine selezionate
    tagliaSel.hidden = !picked.length || picked.length === entries.length;
    rotTit.textContent = picked.length ? `Ruota le ${plural(picked.length, 'pagina selezionata', 'pagine selezionate')}` : 'Ruota tutte le pagine';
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
          if (sel.has(e.key)) out.push(copia(e));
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
  const tagliaSel = iconBtn('split', 'Dividi qui: le pagine selezionate cominciano un file nuovo', () => {
    storia.prima();
    entries.forEach((e, i) => {
      if (i && sel.has(e.key) && !sel.has(entries[i - 1].key)) tagli.add(e.key);
      if (i && !sel.has(e.key) && sel.has(entries[i - 1].key)) tagli.add(e.key);
    });
    dv.modo = 'mano';
    disegnaDividi();
    render();
  });
  tagliaSel.classList.add('l-d');
  const rotTit = h('div', { class: 'muted small' }, 'Ruota tutte le pagine');
  // copia negli appunti (come Ctrl+C): poi Ctrl+V le incolla dopo le selezionate, anche in un altro documento
  const cutSel = iconBtn('clip', 'Copia negli appunti (Ctrl+C), poi Ctrl+V per incollarle', () => copiaDalPulsante());
  cutSel.classList.add('l-d');
  // ruota: le selezionate, o tutte se non ne hai scelta nessuna
  const rotL = iconBtn('rotl', 'Ruota a sinistra (le selezionate, o tutte)', () => ruota(scelte(), -90)),
    rotR = iconBtn('rotate', 'Ruota a destra (le selezionate, o tutte)', () => ruota(scelte(), 90));
  rotL.classList.add('ord-rot');
  rotR.classList.add('ord-rot');
  const selBar = h(
    'div',
    { class: 'ord-selbar' },
    selCount,
    allBtn,
    noneBtn,
    invBtn,
    h('span', { class: 'grow' }),
    rotL,
    rotR,
    cutSel,
    tagliaSel,
    exSel,
    dupSel,
    delSel,
  );
  // tastiera: Ctrl+A tutte, Esc nessuna, Canc elimina le selezionate, R gira, Ctrl+D duplica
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
    } else if (ev.key.toLowerCase() === 'r' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      // R gira a destra, Maiusc+R a sinistra: le selezionate, o tutte
      ev.preventDefault();
      ruota(scelte(), ev.shiftKey ? -90 : 90);
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'd' && sel.size) {
      ev.preventDefault();
      dupSel.click();
    }
  };
  document.addEventListener('keydown', onKey);
  onLeave(() => document.removeEventListener('keydown', onKey));

  /* Copia, taglia e incolla (Ctrl+C, Ctrl+X, Ctrl+V): le pagine selezionate restano negli appunti di file360 anche passando a
     un altro documento; si incollano dopo l'ultima pagina selezionata (o in fondo). Negli appunti del sistema va un segno
     (per riconoscerle al momento di incollare) e, se è una pagina sola, anche la sua immagine: si incolla in Word o in una chat.
     Un PDF o un'immagine copiati dal computer o da una pagina web si incollano come pagine nuove. */
  const fuoriCampo = ev =>
    grid.isConnected &&
    !ev.defaultPrevented &&
    !Incolla.scrivendo(ev.target) &&
    !Incolla.scrivendo(document.activeElement) &&
    !document.querySelector('.scrim');
  function copiaPagine(taglia) {
    const list = entries.filter(e => sel.has(e.key));
    if (!list.length) return false;
    if (taglia && list.length >= entries.length) {
      toast('Il documento non può restare senza pagine', 'error');
      return false;
    }
    const segno = 'file360-pagine:' + Date.now().toString(36);
    APPUNTI.pagine = { segno, list: list.map(e => ({ doc: docs[e.d || 0], src: e.src, rot: e.rot || 0, size: sizeOf(e) })) };
    if (taglia) {
      storia.prima();
      entries = entries.filter(e => !sel.has(e.key));
      sel.clear();
      render();
    }
    toast(`${plural(list.length, 'pagina copiata', 'pagine copiate')}${taglia ? ' e tolte dal documento' : ''}: Ctrl+V per incollarle`);
    return segno;
  }
  const copiaDalPulsante = () => {
    const segno = copiaPagine(false);
    if (!segno) return;
    navigator.clipboard?.writeText(segno).catch(() => {});
    ancheImmagine(segno);
  };
  // la pagina come immagine negli appunti del sistema (insieme al segno): solo dove il browser lo permette
  function ancheImmagine(segno) {
    const p = APPUNTI.pagine?.list;
    if (!p || p.length !== 1 || p[0].src === 'blank' || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return;
    const png = renderPageCanvas(p[0].doc.pdfjs, p[0].src + 1, 150).then(
      ({ canvas: c }) =>
        new Promise(ok => {
          if (p[0].rot) {
            const r = p[0].rot % 180,
              g = h('canvas', { width: r ? c.height : c.width, height: r ? c.width : c.height }),
              x = g.getContext('2d');
            x.translate(g.width / 2, g.height / 2);
            x.rotate((p[0].rot * Math.PI) / 180);
            x.drawImage(c, -c.width / 2, -c.height / 2);
            c = g;
          }
          c.toBlob(ok, 'image/png');
        }),
    );
    navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([segno], { type: 'text/plain' }), 'image/png': png })]).catch(() => {});
  }
  const onCopia = ev => {
    if (!fuoriCampo(ev) || !sel.size || String(getSelection?.() || '').trim()) return;
    ev.preventDefault();
    const segno = copiaPagine(ev.type === 'cut');
    if (!segno) return;
    // subito, mentre l'evento è valido, il segno negli appunti; l'immagine (una pagina sola) arriva un attimo dopo, col segno
    ev.clipboardData?.setData('text/plain', segno);
    ancheImmagine(segno);
  };
  const riaperti = new Map(); // pagine copiate da un altro documento: si riapre una volta sola dai suoi byte
  async function incollaPagine() {
    const A = APPUNTI.pagine;
    if (!A?.list.length) return false;
    const nuove = [];
    for (const p of A.list) {
      let d = 0;
      if (p.src !== 'blank') {
        d = docs.indexOf(p.doc);
        if (d < 0) d = docs.indexOf(riaperti.get(p.doc));
        if (d < 0) {
          const dc = await withBusy('Preparazione delle pagine…', () => openPdf(new File([p.doc.bytes], p.doc.base + '.pdf', { type: 'application/pdf' })));
          if (!dc) return false;
          riaperti.set(p.doc, dc);
          docs.push(dc);
          sizes.push(await misure(dc));
          d = docs.length - 1;
        }
      }
      nuove.push({ key: 'p' + ++seq, d, src: p.src, rot: p.rot, ...(p.src === 'blank' ? { size: p.size } : {}) });
    }
    storia.prima();
    inserisci(nuove);
    toast(`${plural(nuove.length, 'pagina incollata', 'pagine incollate')}`);
    return true;
  }
  const onIncolla = ev => {
    if (!fuoriCampo(ev)) return;
    const t = ev.clipboardData?.getData('text/plain') || '';
    // file dal computer: li aggiunge aggiungiFile, tramite Incolla (l'immagine messa negli appunti da qui no: è una pagina copiata)
    if (/^file360-pagine:/.test(t) || (!t && APPUNTI.pagine && ![...(ev.clipboardData?.files || [])].length)) {
      ev.preventDefault();
      incollaPagine();
    }
  };
  document.addEventListener('copy', onCopia);
  document.addEventListener('cut', onCopia);
  document.addEventListener('paste', onIncolla);
  onLeave(() => {
    document.removeEventListener('copy', onCopia);
    document.removeEventListener('cut', onCopia);
    document.removeEventListener('paste', onIncolla);
  });

  // le pagine nuove dopo l'ultima selezionata (o dove sono state lasciate, o in fondo); restano selezionate, si vedono
  function inserisci(nuove, dopo = null) {
    let i = dopo != null ? dopo : sel.size ? Math.max(...entries.map((e, j) => (sel.has(e.key) ? j : -1))) + 1 : entries.length;
    entries.splice(i, 0, ...nuove);
    sel.clear();
    nuove.forEach(e => sel.add(e.key));
    render();
    evidenzia(nuove);
  }

  /* Altri PDF e immagini dentro il documento (è Unisci): trascinati sulle pagine (vanno dove li lasci), incollati o scelti
     con «Aggiungi file», nell'ordine in cui arrivano. Ogni file aperto resta a disposizione finché la vista è aperta. */
  async function aggiungiFile(list, dopo = null) {
    const buoni = list.filter(f => isPdf(f) || isImage(f));
    if (!buoni.length) {
      toast('Qui si aggiungono PDF e immagini', 'error');
      return true;
    }
    const nuove = [],
      errs = [];
    await withBusy(buoni.length > 1 ? 'Aggiunta dei file…' : 'Aggiunta del file…', async () => {
      for (const [i, f] of buoni.entries()) {
        if (buoni.length > 1) Busy.set(i / buoni.length, f.name);
        try {
          nuove.push(...pagineDi(await apri(f)));
        } catch (e) {
          errs.push([e, f]);
        }
      }
    });
    errs.forEach(([e, f]) => Errors.show(e, { file: f, skipped: nuove.length > 0 }));
    if (!nuove.length) return true;
    storia.prima();
    inserisci(nuove, dopo);
    disegnaFile();
    toastActions(
      `Aggiunte ${plural(nuove.length, 'pagina', 'pagine')} da ${buoni.length === 1 ? '«' + buoni[0].name + '»' : plural(buoni.length, 'file', 'file')}`,
      [['Annulla', () => storia.undo()]],
    );
    return true;
  }
  onLeave(Incolla.gestisci(files => aggiungiFile(files)));
  // trascinando file dal computer sopra le pagine: una linea mostra dove entreranno
  const segnaPosto = h('div', { class: 'ord-posto', hidden: true });
  const haFile = ev => [...(ev.dataTransfer?.types || [])].includes('Files');
  const posto = ev => {
    const c = ev.target.closest?.('.card[data-key]');
    if (!c || c.parentNode !== grid) return null;
    const r = c.getBoundingClientRect(),
      dopo = ev.clientX > r.left + r.width / 2;
    return { c, dopo, i: entries.findIndex(e => e.key === c.dataset.key) + (dopo ? 1 : 0) };
  };
  const zonaFile = h('div', { class: 'ord-drop', hidden: true }, ic('plus', 22), h('span', {}, 'Rilascia per aggiungere le pagine al documento'));
  let fileSopra = 0;
  const viaFile = () => {
    fileSopra = 0;
    zonaFile.hidden = true;
    segnaPosto.hidden = true;
    bordi.ferma();
  };
  grid.addEventListener('dragover', ev => {
    if (!haFile(ev)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'copy';
    zonaFile.hidden = false;
    bordi.muovi(ev, grid);
    const p = posto(ev);
    if (!p) {
      segnaPosto.hidden = true;
      return;
    }
    const r = p.c.getBoundingClientRect(),
      g = grid.parentNode.getBoundingClientRect();
    Object.assign(segnaPosto.style, { left: (p.dopo ? r.right + 3 : r.left - 5) - g.left + 'px', top: r.top - g.top + 'px', height: r.height + 'px' });
    segnaPosto.hidden = false;
  });
  grid.addEventListener('dragenter', ev => {
    if (haFile(ev)) fileSopra++;
  });
  grid.addEventListener('dragleave', ev => {
    if (haFile(ev) && --fileSopra <= 0) viaFile();
  });
  grid.addEventListener('drop', ev => {
    if (!haFile(ev)) return;
    ev.preventDefault();
    const p = posto(ev);
    viaFile();
    aggiungiFile([...ev.dataTransfer.files], p ? p.i : null);
  });
  const fileIn = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    accept: 'application/pdf,.pdf,image/*,.heic,.heif,.tif,.tiff',
    onchange: () => {
      const f = [...fileIn.files];
      fileIn.value = '';
      if (f.length) aggiungiFile(f);
    },
  });

  /* ---------- Dividi: forbici fra le pagine ----------
     I tagli sono l'unica verità: «Ogni N», «In N file», «Intervalli», «Una per pagina» e «Per documento» li mettono per te,
     poi li correggi a mano con le forbici. Ogni file è colorato (la barretta sotto le pagine). */
  const dv = { modo: 'mano', every: 2, files: 2, ranges: '', by: 'auto', byText: '', dropBlank: true };
  const auto = { info: null, keys: null, busy: false, prog: '' };
  function gruppi() {
    const g = [];
    let nuovo = true;
    entries.forEach((e, i) => {
      if (i && tagli.has(e.key)) nuovo = true;
      if (fuori.has(e.key)) return;
      if (nuovo || !g.length) g.push([]);
      nuovo = false;
      g[g.length - 1].push(e);
    });
    return g;
  }
  function taglia(k) {
    storia.prima();
    tagli.has(k) ? tagli.delete(k) : tagli.add(k);
    dv.modo = 'mano';
    disegnaDividi();
    render();
  }
  // i tagli scritti da una delle modalità (sostituiscono quelli di prima)
  let senzaStoria = false;
  function metti(starts, via = []) {
    if (!senzaStoria) storia.prima();
    tagli.clear();
    fuori.clear();
    nomi.clear();
    starts.forEach(i => entries[i] && i > 0 && tagli.add(entries[i].key));
    via.forEach(i => entries[i] && fuori.add(entries[i].key));
    render();
  }
  function genera() {
    const n = entries.length;
    const err = msg => {
      dvErr.textContent = msg;
    };
    dvErr.textContent = '';
    if (dv.modo === 'every') {
      const k = clamp(dv.every | 0 || 1, 1, n);
      metti(entries.map((_, i) => i).filter(i => i % k === 0));
    } else if (dv.modo === 'each') metti(entries.map((_, i) => i));
    else if (dv.modo === 'files') {
      const m = clamp(dv.files | 0 || 2, 1, n),
        b = Math.floor(n / m),
        r = n % m,
        s = [];
      let at = 0;
      for (let k = 0; k < m; k++) {
        s.push(at);
        at += b + (k < r ? 1 : 0);
      }
      metti(s);
    } else if (dv.modo === 'ranges') {
      let g;
      try {
        g = parseRanges(dv.ranges, n);
      } catch (e) {
        return err(e.message);
      }
      const usate = g.flat();
      if (new Set(usate).size !== usate.length) return err('Gli intervalli si sovrappongono: per mettere una pagina in più file duplicala prima.');
      if (g.some((x, k) => k && x[0] <= g[k - 1][g[k - 1].length - 1]))
        return err('Scrivi gli intervalli nell’ordine delle pagine (per cambiare l’ordine, trascina le pagine).');
      if (g.some(x => x.some((p, k) => k && p !== x[k - 1] + 1))) return err('Ogni intervallo deve essere fatto di pagine consecutive, come 1-3.');
      const dentro = new Set(usate);
      metti(
        g.map(x => x[0] - 1),
        entries.map((_, i) => i).filter(i => !dentro.has(i + 1)),
      );
    } else if (dv.modo === 'auto') leggiDocumenti();
  }
  // «Per documento»: legge le pagine (anche scansioni, con l'OCR) e trova da solo dove comincia ogni fattura, cedolino…
  async function leggiDocumenti() {
    const keys = entries.map(e => e.key).join();
    if (auto.info && auto.keys === keys) return applicaAuto();
    if (auto.busy) return;
    auto.busy = true;
    disegnaDividi();
    let w = null,
      alive = true;
    onLeave(() => {
      alive = false;
      w?.then(x => x.terminate()).catch(() => {});
    });
    try {
      const { SplitAuto, makeOcrWorker } = await carica('SplitAuto', 'makeOcrWorker');
      // il documento così com'è adesso (se è cambiato rispetto all'originale, si ricostruisce)
      const intatto = entries.length === N && entries.every((e, i) => !e.d && e.src === i && !e.rot);
      const dc = intatto ? doc : await openPdf(new File([await saveDoc(await costruisci(entries))], doc.base + '.pdf', { type: 'application/pdf' }));
      auto.info = await SplitAuto.analyze(dc, {
        getWorker: () => (w ||= makeOcrWorker(new Set(['ita']), 300)),
        alive: () => alive,
        onProg: (f, m) => {
          auto.prog = m;
          setText(dvSomma, m);
        },
      });
      auto.keys = keys;
      auto.SplitAuto = SplitAuto;
    } catch (e) {
      console.error(e);
      if (alive) toast('Lettura delle pagine non riuscita: ' + e.message, 'error');
    } finally {
      auto.busy = false;
      w?.then(x => x.terminate()).catch(() => {});
      w = null;
    }
    if (!alive) return;
    if (auto.info && dv.modo === 'auto') applicaAuto();
    else disegnaDividi();
  }
  function applicaAuto() {
    const S = auto.SplitAuto.starts(auto.info, { by: dv.by, text: dv.byText });
    const starts = [],
      via = [];
    S.forEach((s, i) => {
      if (s) starts.push(i);
      if (dv.dropBlank && auto.info[i].blank) via.push(i);
    });
    metti(starts, via);
    disegnaDividi();
  }
  // nome di ogni file: dal contenuto (Per documento, finché le pagine sono quelle lette), altrimenti dalle pagine
  function nomeFile(grp, k) {
    const first = grp[0].key;
    if (nomi.has(first)) return nomi.get(first);
    const keys = entries.map(e => e.key).join();
    const pos = grp.map(e => entries.indexOf(e) + 1);
    if (auto.info && auto.keys === keys) return auto.SplitAuto.nameOf(auto.info, pos, doc.base, k);
    const label =
      pos.length === 1 ? `pagina-${pos[0]}` : pos.every((p, j) => !j || p === pos[j - 1] + 1) ? `pagine-${pos[0]}-${pos[pos.length - 1]}` : 'pagine-estratte';
    return `${doc.base}-${label}`;
  }
  const dvOpz = h('div', { class: 'pg-dv-opz' }),
    dvErr = h('div', { class: 'err-text' }),
    dvSomma = h('div', { class: 'muted small pg-dv-somma', 'aria-live': 'polite' }),
    namesBox = h('div', { class: 'split-names' });
  const dividiBtn = h('button', { class: 'btn primary big pg-dividi', hidden: true, onclick: () => dividi() }, ic('split', 18), h('span', {}, 'Dividi PDF'));
  const dvSenza = h(
    'button',
    {
      class: 'btn sm ghost',
      hidden: true,
      onclick: () => {
        metti([]);
        dv.modo = 'mano';
        disegnaDividi();
      },
    },
    ic('x', 14),
    'Togli i tagli',
  );
  function disegnaDividi() {
    const kids = [];
    const numero = (val, set, label, cls = '') => {
      const inp = h('input', {
        class: 'input ' + cls,
        type: 'number',
        min: 1,
        max: entries.length,
        value: val,
        'aria-label': label,
        oninput: () => {
          set(clamp(+inp.value || 1, 1, entries.length));
          genera();
        },
      });
      return inp;
    };
    if (dv.modo === 'mano')
      kids.push(
        h(
          'div',
          { class: 'muted small' },
          IS_TOUCH
            ? 'Tocca le forbici fra due pagine: da lì comincia un file nuovo. Oppure scegli un modo qui sopra.'
            : 'Passa fra due pagine e clicca le forbici: da lì comincia un file nuovo. Oppure scegli un modo qui sopra.',
        ),
      );
    else if (dv.modo === 'every')
      kids.push(
        h(
          'label',
          { class: 'field' },
          'Pagine per file',
          numero(dv.every, v => (dv.every = v), 'Pagine per file'),
        ),
      );
    else if (dv.modo === 'files') {
      const nIn = numero(dv.files, v => (dv.files = v), 'Numero di file', 'split-nfiles');
      const step = d => {
        dv.files = clamp(dv.files + d, 1, entries.length);
        nIn.value = dv.files;
        genera();
      };
      kids.push(
        h(
          'label',
          { class: 'field' },
          'Quanti file',
          h(
            'div',
            { class: 'row pg-passo' },
            h('button', { class: 'btn sm', 'aria-label': 'Un file in meno', onclick: () => step(-1) }, '−'),
            nIn,
            h('button', { class: 'btn sm', 'aria-label': 'Un file in più', onclick: () => step(1) }, '+'),
          ),
        ),
        h('div', { class: 'muted small' }, 'Parti uguali; sposta le forbici per cambiare dove finisce ciascun file.'),
      );
    } else if (dv.modo === 'ranges') {
      const inp = h('input', {
        class: 'input split-ranges',
        value: dv.ranges,
        placeholder: 'es. 1-3, 4-8, 9',
        oninput: () => {
          dv.ranges = inp.value;
          genera();
        },
      });
      kids.push(
        h('label', { class: 'field' }, 'Un file per ogni intervallo', inp),
        h('div', { class: 'muted small' }, 'Separa con la virgola. «8-» vuol dire dalla pagina 8 alla fine. Le pagine fuori dagli intervalli restano fuori.'),
      );
    } else if (dv.modo === 'each') kids.push(h('div', { class: 'muted small' }, `Un file per ogni pagina (${entries.length}).`));
    else if (dv.modo === 'auto') {
      const txt = h('input', {
        class: 'input',
        value: dv.byText,
        placeholder: 'es. FATTURA, Spett.le, CEDOLINO',
        oninput: () => {
          dv.byText = txt.value;
          if (auto.info) applicaAuto();
        },
      });
      kids.push(
        h('div', { class: 'muted small' }, 'Un PDF con tante fatture, cedolini o documenti diventa un file per ciascuno; poi correggi i tagli con le forbici.'),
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
            dv.by,
            v => {
              dv.by = v;
              disegnaDividi();
              if (auto.info) applicaAuto();
            },
          ),
        ),
        dv.by === 'auto'
          ? h(
              'div',
              { class: 'muted small' },
              'Uso «Pagina 1 di N», il numero del documento, il codice fiscale di chi lo riceve e le pagine bianche di separazione.',
            )
          : null,
        dv.by === 'text' ? h('label', { class: 'field' }, 'Testo in cima alla prima pagina di ogni documento', txt) : null,
        checkbox('Togli le pagine bianche di separazione', dv.dropBlank, v => {
          dv.dropBlank = v;
          if (auto.info) applicaAuto();
        }),
      );
    }
    const modi = seg(
      [
        ['mano', 'Forbici'],
        ...(entries.length > 1
          ? [
              ['auto', 'Per documento'],
              ['files', 'In N file'],
            ]
          : []),
        ['ranges', 'Intervalli'],
        ['every', 'Ogni N'],
        ['each', 'Singole'],
      ],
      dv.modo,
      v => {
        dv.modo = v;
        grid.classList.add('pg-taglia');
        disegnaDividi();
        if (v !== 'mano') genera();
      },
    );
    modi.classList.add('seg-wrap');
    dvOpz.replaceChildren(modi, ...kids);
    aggiornaDividi();
  }
  function aggiornaDividi() {
    const g = gruppi(),
      tanti = g.length > 1;
    dividiBtn.hidden = !tanti;
    dividiBtn.lastChild.textContent = tanti ? `Dividi in ${g.length} file` : 'Dividi PDF';
    runBtn.classList.toggle('primary', !tanti);
    runBtn.classList.toggle('big', !tanti);
    dvSenza.hidden = !tagli.size && !fuori.size;
    if (auto.busy) setText(dvSomma, auto.prog || 'Lettura delle pagine…');
    else
      setText(
        dvSomma,
        tanti
          ? `${plural(g.length, 'file', 'file')}${fuori.size ? `, ${plural(fuori.size, 'pagina lasciata', 'pagine lasciate')} fuori` : ''}: si scaricano insieme in uno ZIP.`
          : 'Nessun taglio: il documento resta uno solo.',
      );
    // i nomi dei file (si possono cambiare); con «Per documento» vengono dal contenuto, quando le pagine sono state lette
    if (!tanti || g.length > 60 || (dv.modo === 'auto' && (auto.busy || !auto.info))) {
      namesBox.replaceChildren();
      return;
    }
    namesBox.replaceChildren(
      h('div', { class: 'sec-t' }, `Nomi dei file (${g.length})`),
      ...g.map((grp, k) => {
        const pos = grp.map(e => entries.indexOf(e) + 1);
        return h(
          'label',
          { class: 'split-name' },
          h('span', { class: 'sn-tag', style: { background: COLORI[k % COLORI.length] } }),
          h('span', { class: 'muted small sn-p' }, pos.length === 1 ? `p. ${pos[0]}` : `p. ${pos[0]}–${pos[pos.length - 1]}`),
          h('input', {
            class: 'input',
            value: nomeFile(grp, k),
            'aria-label': `Nome del file ${k + 1}`,
            oninput: ev => nomi.set(grp[0].key, ev.target.value),
          }),
        );
      }),
    );
  }
  async function dividi() {
    const g = gruppi();
    if (g.length < 2) return;
    const visti = new Map();
    const nomiFile = g.map((grp, k) => {
      const n =
          String(nomeFile(grp, k))
            .replace(/[\\/:*?"<>|]+/g, '-')
            .trim() || `${doc.base}-${k + 1}`,
        c = visti.get(n.toLowerCase()) || 0;
      visti.set(n.toLowerCase(), c + 1);
      return c ? `${n} (${c + 1})` : n;
    });
    await withBusy(
      'Divisione in corso…',
      async () => {
        const outs = [];
        for (const [i, grp] of g.entries()) {
          Busy.set(i / g.length, `File ${i + 1} di ${g.length}`);
          outs.push({ name: nomiFile[i] + '.pdf', bytes: await saveDoc(await costruisci(grp)), info: plural(grp.length, 'pagina', 'pagine') });
          await tick();
        }
        showResult(outs, {
          zipName: `${doc.base}-diviso.zip`,
          ...(dv.modo === 'auto' && auto.info
            ? { note: `${plural(outs.length, 'documento separato', 'documenti separati')}, con il nome preso dal contenuto.` }
            : {}),
        });
      },
      { job: true },
    );
  }

  /* ---------- Ruota: raddrizza da solo le pagine capovolte o di lato ---------- */
  const autoMsg = h('div', {}, 'Trovo da solo le pagine capovolte o di lato e le raddrizzo.');
  const autoBar = h('i'),
    autoProg = h('div', { class: 'bar pg-bar', hidden: true }, autoBar);
  const cercaVerso = h('button', { class: 'btn', onclick: () => controllaVerso() }, ic('wand', 18), 'Controlla il verso');
  const fixBtn = h('button', { class: 'btn primary pg-fix', hidden: true, onclick: () => raddrizza() }, ic('rotate', 18), h('span', {}, ''));
  const autoBox = h('div', { class: 'hint auto-rot' }, autoMsg, autoProg, cercaVerso, fixBtn);
  const trovate = () => entries.filter(e => det.get(e.key)?.sure && det.get(e.key).rot && det.get(e.key).rot !== (e.rot || 0));
  const segnaVerso = e => {
    const el = elFor.get(e.key),
      d = det.get(e.key);
    if (!el) return;
    el._verso?.remove();
    el._verso = null;
    if (d?.sure && d.rot) {
      const fatto = (e.rot || 0) === d.rot;
      el._verso = h(
        'span',
        { class: 'pg-verso' + (fatto ? ' done' : '') },
        ic(fatto ? 'check' : 'rotate', 12),
        fatto ? 'raddrizzata' : d.rot === 180 ? 'capovolta' : 'di lato',
      );
      el.querySelector('.thumb')?.append(el._verso);
    }
  };
  function raddrizza() {
    const f = trovate();
    if (!f.length) return;
    ruota(f, 0, new Map(f.map(e => [e.key, det.get(e.key).rot])));
    f.forEach(segnaVerso);
    fixBtn.hidden = true;
    autoMsg.textContent = `${plural(f.length, 'pagina raddrizzata', 'pagine raddrizzate')}. Applica per salvarle.`;
  }
  let versoVivo = true;
  const orientWorkers = [];
  onLeave(() => {
    versoVivo = false;
    orientWorkers.forEach(w => w.then(x => x.terminate()).catch(() => {}));
  });
  async function controllaVerso() {
    cercaVerso.hidden = true;
    autoProg.hidden = false;
    autoBox.classList.remove('warn', 'ok');
    // il riconoscimento del verso (motore OCR) arriva con il controllo, non con l'apertura della vista
    let PageOrient, makeOcrWorker, batchSlots;
    try {
      ({ PageOrient, makeOcrWorker, batchSlots } = await carica('PageOrient', 'makeOcrWorker', 'batchSlots'));
    } catch (e) {
      console.warn('verso delle pagine', e);
      autoBox.remove();
      return;
    }
    const lista = entries.filter(e => e.src !== 'blank' && !det.has(e.key));
    const tot = lista.length;
    let next = 0,
      done = 0;
    setText(autoMsg, `Controllo del verso di ogni pagina… 0 di ${tot}`);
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
        if (!versoVivo) return;
        const e = lista[next++];
        if (!e) return;
        try {
          det.set(e.key, await PageOrient.detect(docs[e.d || 0].pdfjs, e.src + 1, getW));
        } catch (err) {
          console.warn('verso pagina', e.src + 1, err);
          det.set(e.key, { rot: 0, sure: false, how: 'errore' });
        }
        done++;
        if (!versoVivo) return;
        autoBar.style.width = Math.round((done / Math.max(1, tot)) * 100) + '%';
        setText(autoMsg, `Controllo del verso di ogni pagina… ${done} di ${tot}`);
        segnaVerso(e);
      }
    };
    await Promise.all(Array.from({ length: batchSlots(Math.max(1, tot)) }, slot));
    for (const w of orientWorkers.splice(0)) w.then(x => x.terminate()).catch(() => {});
    if (!versoVivo) return;
    autoProg.hidden = true;
    cercaVerso.hidden = false;
    cercaVerso.lastChild.textContent = 'Controlla di nuovo';
    const f = trovate(),
      pos = e => entries.indexOf(e) + 1,
      dubbie = entries.filter(e => det.get(e.key) && !det.get(e.key).sure).map(pos);
    const elenco = (arr, max = 8) => arr.slice(0, max).join(', ') + (arr.length > max ? '…' : '');
    if (f.length) {
      const cap = f.filter(e => det.get(e.key).rot === 180),
        side = f.filter(e => det.get(e.key).rot !== 180);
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
        ` (${f.length === 1 ? 'pagina' : 'pagine'} ${elenco(f.map(pos))}).`,
      );
      fixBtn.lastChild.textContent =
        f.length === entries.length ? 'Raddrizza tutte le pagine' : `Raddrizza ${f.length === 1 ? 'la pagina' : 'le ' + f.length + ' pagine'}`;
      fixBtn.hidden = false;
    } else {
      autoBox.classList.add('ok');
      autoMsg.textContent = entries.length === 1 ? 'La pagina è nel verso giusto.' : 'Tutte le pagine sono nel verso giusto.';
    }
    const noEngine = dubbie.length && dubbie.every(n => /errore|nessuno/.test(det.get(entries[n - 1].key).how));
    if (dubbie.length)
      autoMsg.append(
        h(
          'div',
          { class: 'muted small pg-dubbie' },
          `${dubbie.length === 1 ? 'Pagina' : 'Pagine'} ${elenco(dubbie)}: ${noEngine ? 'scansioni da leggere con il motore OCR, che non si è avviato (la prima volta serve internet)' : 'poco testo leggibile, verso non verificabile'}. ${dubbie.length === 1 ? 'Controllala' : 'Controllale'} a occhio.`,
        ),
      );
    stage.dataset.orient = 'done';
  }

  /* ---------- i file d'origine (quando sono più d'uno): ordine, colore, togli ---------- */
  const fileBox = h('div', { class: 'pg-file' });
  function disegnaFile() {
    const usati = [...new Set(entries.filter(e => e.src !== 'blank').map(e => e.d || 0))];
    fileSec.hidden = usati.length < 2;
    if (usati.length < 2) return fileBox.replaceChildren();
    const sposta = (d, k) => {
      const i = usati.indexOf(d),
        j = i + k;
      if (j < 0 || j >= usati.length) return;
      storia.prima();
      const ordine = [...usati];
      [ordine[i], ordine[j]] = [ordine[j], ordine[i]];
      // ogni file diventa un blocco, nell'ordine nuovo (le pagine bianche restano dopo il file che le precede)
      const blocchi = new Map(ordine.map(x => [x, []]));
      let ult = ordine[0];
      for (const e of entries) {
        if (e.src !== 'blank') ult = e.d || 0;
        blocchi.get(ult).push(e);
      }
      entries = ordine.flatMap(x => blocchi.get(x));
      render();
      disegnaFile();
    };
    fileBox.replaceChildren(
      ...usati.map((d, i) => {
        const n = entries.filter(e => (e.d || 0) === d && e.src !== 'blank').length;
        return h(
          'div',
          { class: 'pg-f', style: { '--pg-f': COLORI[d % COLORI.length] } },
          h('span', { class: 'pg-f-dot', 'aria-hidden': 'true' }),
          h('span', { class: 'pg-f-n', title: docs[d].nome || docs[d].base }, docs[d].nome || docs[d].base),
          h('span', { class: 'muted small' }, plural(n, 'pagina', 'pagine')),
          Object.assign(
            iconBtn('left', 'Sposta il file prima', () => sposta(d, -1)),
            { disabled: i === 0 },
          ),
          Object.assign(
            iconBtn('right', 'Sposta il file dopo', () => sposta(d, 1)),
            { disabled: i === usati.length - 1 },
          ),
          iconBtn('x', 'Togli le pagine di questo file', () => {
            const resto = entries.filter(e => (e.d || 0) !== d || e.src === 'blank');
            if (!resto.some(e => e.src !== 'blank')) return toast('Il documento non può restare senza pagine', 'error');
            storia.prima();
            entries = resto;
            render();
            disegnaFile();
            toastActions(`Tolte le pagine di «${docs[d].nome || docs[d].base}»`, [
              [
                'Annulla',
                () => {
                  storia.undo();
                  disegnaFile();
                },
              ],
            ]);
          }),
        );
      }),
    );
  }

  function render() {
    grid.replaceChildren(...entries.map(cardFor));
    const g = gruppi(),
      gi = new Map();
    g.forEach((grp, k) => grp.forEach(e => gi.set(e.key, k)));
    const tanti = g.length > 1;
    entries.forEach((e, i) => {
      const el = elFor.get(e.key);
      el._badge.textContent = i + 1;
      if (el._rotFlag && (e.rot || !el._rotFlag.hidden)) girata(el, e);
      el.classList.toggle('sel', sel.has(e.key));
      const l = el.querySelector('[aria-label="Sposta indietro"]'),
        r = el.querySelector('[aria-label="Sposta avanti"]');
      if (l) l.disabled = i === 0;
      if (r) r.disabled = i === entries.length - 1;
      // Dividi: barretta del colore del file in cui finisce la pagina, forbici attive, pagine lasciate fuori
      const k = gi.get(e.key),
        taglio = i > 0 && tagli.has(e.key);
      el._gruppo.style.background = tanti && k != null ? COLORI[k % COLORI.length] : '';
      el._gruppo.title = tanti && k != null ? `File ${k + 1}` : '';
      el._forbice.hidden = i === 0;
      el._forbice.setAttribute('aria-pressed', String(taglio));
      el.classList.toggle('pg-taglio', taglio);
      el.classList.toggle('dim', tanti && fuori.has(e.key));
    });
    grid.classList.toggle('pg-divisa', tanti || tagli.size > 0);
    const moved = entries.length !== N || unione || entries.some((e, i) => e.src !== i || e.d || e.rot);
    info.textContent = `${plural(entries.length, 'pagina', 'pagine')} nel documento finale${moved ? '' : ' · ordine originale'}.`;
    updSel();
    aggiornaDividi();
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
    const build = async arr => saveDoc(await costruisci(arr));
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

  /* ---------- il pannello: le parti dello strumento da cui si è entrati vengono prima ---------- */
  const unisciTesto = fuoco === 'unisci' && unione;
  const runBtn = h(
    'button',
    { class: 'btn primary big btn-run', onclick: run },
    ic(unisciTesto ? 'merge' : 'check', 18),
    unisciTesto ? 'Unisci PDF' : 'Applica le modifiche',
  );
  const fileSec = sec('File', fileBox, h('div', { class: 'muted small' }, 'Ogni file ha il suo colore accanto al nome delle pagine.'));
  const parti = {
    documento: sec('Documento', info),
    aggiungi: sec(
      fuoco === 'unisci' ? 'Unisci altri file' : 'Aggiungi',
      h('button', { class: 'btn', onclick: () => fileIn.click() }, ic('plus', 18), 'Aggiungi PDF o immagini'),
      fileIn,
      h(
        'div',
        { class: 'muted small' },
        IS_TOUCH ? 'Le pagine nuove vanno dopo quelle selezionate, o in fondo.' : 'O trascinali sulle pagine, dove vuoi, o incollali con Ctrl+V.',
      ),
    ),
    file: fileSec,
    ruota: sec(
      'Ruota',
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', onclick: () => ruota(scelte(), -90) }, ic('rotl', 18), 'A sinistra'),
        h('button', { class: 'btn', onclick: () => ruota(scelte(), 90) }, ic('rotate', 18), 'A destra'),
      ),
      rotTit,
      autoBox,
    ),
    dividi: h(
      'details',
      { class: 'sec pg-sez', open: fuoco === 'dividi' || null, ontoggle: ev => ev.target.open && grid.classList.add('pg-taglia') },
      h('summary', { class: 'sec-t' }, 'Dividi in più file'),
      dvOpz,
      dvErr,
      dvSomma,
      dvSenza,
      namesBox,
    ),
    estrai: sec(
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
    rapide: sec(
      'Azioni rapide',
      h(
        'button',
        {
          class: 'btn',
          onclick: () => {
            storia.prima();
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
            const nb = { key: 'p' + ++seq, d: 0, src: 'blank', rot: 0, size: last ? sizeOf(last) : A4 };
            entries.push(nb);
            render();
            evidenzia([nb]);
          },
        },
        ic('blank', 18),
        'Aggiungi pagina bianca',
      ),
      h('button', { class: 'btn', onclick: () => storia.tutto() }, ic('reset', 18), 'Ripristina com’era'),
      ...storia.bottoni().slice(0, 2),
    ),
    // Pagine → Impagina: le pagine così come sono adesso (ordine, bianche, duplicate) passano a Impagina senza scaricare nulla
    impagina: TOOLS.impagina
      ? sec(
          'Più pagine per foglio',
          h('div', { class: 'muted small' }, 'Vuoi stamparle 2 o 4 per foglio, o a libretto? Passa a Impagina con le pagine in quest’ordine.'),
          h(
            'button',
            {
              class: 'btn',
              onclick: async () => {
                const f = await withBusy(
                  'Preparazione delle pagine…',
                  async () => new File([await saveDoc(await costruisci(entries))], doc.base + '.pdf', { type: 'application/pdf' }),
                );
                if (f) handoff('impagina', f);
              },
            },
            ic(TOOLS.impagina.icon, 18),
            'Impagina queste pagine',
          ),
        )
      : null,
  };
  const ORDINE = {
    ordina: ['documento', 'aggiungi', 'ruota', 'estrai', 'dividi', 'file', 'rapide', 'impagina'],
    ruota: ['ruota', 'documento', 'aggiungi', 'estrai', 'dividi', 'file', 'rapide', 'impagina'],
    unisci: ['file', 'aggiungi', 'documento', 'ruota', 'estrai', 'dividi', 'rapide', 'impagina'],
    dividi: ['dividi', 'documento', 'ruota', 'aggiungi', 'estrai', 'file', 'rapide', 'impagina'],
  };
  const TITOLO = {
    ordina: 'Trascina le pagine dove vuoi; trascina qui anche altri PDF o immagini, o incollali con Ctrl+V',
    ruota: 'Gira le pagine con i tasti sotto ciascuna, o tutte (o le selezionate) dal pannello',
    unisci: 'Le pagine di tutti i file, nell’ordine in cui le vuoi: trascinale, o aggiungi altri file',
    dividi: 'Le forbici fra due pagine dividono il documento: ogni colore è un file',
  };
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, IS_TOUCH ? 'Tieni premuta una pagina per spostarla, o usa le frecce sotto ciascuna' : TITOLO[fuoco] || TITOLO.ordina),
      ),
      selBar,
      h('div', { class: 'ord-zona' }, grid, segnaPosto, zonaFile),
    ),
    [
      ...(ORDINE[fuoco] || ORDINE.ordina).map(k => parti[k]),
      h(
        'div',
        { class: 'hint' },
        'Sotto ogni miniatura: frecce per spostarla, tasti per girarla, duplica, estrai, pagina bianca e cestino; le forbici fra due pagine dividono il documento. Da tastiera: R gira, Ctrl+C e Ctrl+V copiano e incollano.',
      ),
    ],
    [dividiBtn, runBtn],
  );
  if (fuoco === 'dividi') {
    grid.classList.add('pg-taglia');
    // come sempre: si comincia da due metà (le forbici in mezzo), oppure «Per documento» se richiesto
    if (opt.auto && entries.length > 1) dv.modo = 'auto';
    else if (entries.length > 1) {
      dv.modo = 'files';
      dv.files = 2;
    }
  }
  // le pagine selezionate in un altro strumento (o qui, prima di cambiarlo) per il documento così com'è
  for (const p of Scelte.prendi(entries.length) || []) if (entries[p - 1]) sel.add(entries[p - 1].key);
  disegnaDividi();
  disegnaFile();
  if (fuoco === 'dividi' && dv.modo !== 'mano') {
    senzaStoria = true;
    genera();
    senzaStoria = false;
    storia.fissa();
  }
  render();
  if (fuoco === 'ruota') controllaVerso();
  const firma = () => entries.map(e => (e.src === 'blank' ? 'b' : `${e.d || 0}.${e.src}.${e.rot || 0}`)).join(',');
  Flow.trackTool(firma, {
    // il lavoro da riprendere dopo una chiusura: solo le pagine del documento (i file aggiunti non restano)
    save: () => JSON.stringify(entries.filter(e => !e.d).map(e => [e.src, e.size || null, e.rot || 0])),
    restore: s => {
      entries = JSON.parse(s)
        .filter(([src]) => src === 'blank' || src < N)
        .map(([src, size, rot]) => ({ key: 'p' + ++seq, d: 0, src, rot: rot || 0, ...(size ? { size } : {}) }));
      tagli.clear();
      fuori.clear();
      elFor.clear();
      render();
    },
  });
  // file arrivati con «Aggiungi al documento» (incollati o trascinati mentre eri in un altro strumento): in fondo
  const daAggiungere = Incolla.prendi();
  if (daAggiungere) aggiungiFile(daAggiungere);

  /* il PDF con le pagine nell'ordine dato: pagine copiate da ogni file d'origine, girate di quanto scelto, pagine bianche;
     segnalibri e allegati di ogni file seguono le sue pagine nella nuova posizione */
  async function costruisci(arr) {
    const out = await PDFDocument.create(),
      parti = [],
      copiate = new Map();
    for (let d = 0; d < docs.length; d++) {
      const usate = arr.filter(e => (e.d || 0) === d && e.src !== 'blank');
      if (!usate.length) continue;
      const src = await loadLib(docs[d].bytes);
      copiate.set(
        d,
        await out.copyPages(
          src,
          usate.map(e => e.src),
        ),
      );
      parti.push({ src, map: posMap(arr.map(e => ((e.d || 0) === d ? e : { src: 'blank' }))) });
    }
    const k = new Map();
    for (const e of arr) {
      let pg;
      if (e.src === 'blank') pg = out.addPage(e.size || A4);
      else {
        const d = e.d || 0,
          i = k.get(d) || 0;
        k.set(d, i + 1);
        pg = out.addPage(copiate.get(d)[i]);
      }
      if (e.rot) pg.setRotation(degrees((pg.getRotation().angle + e.rot) % 360));
    }
    DocStruct.carry(out, parti);
    return out;
  }

  // «Applica»: un documento solo, con le pagine come sono (i tagli di Dividi restano per «Dividi in N file»)
  async function run() {
    if (!entries.length) return toast('Il documento non può restare senza pagine', 'error');
    const aggiunte = entries.some(e => e.d),
      soloGirate = !aggiunte && entries.length === N && entries.every((e, i) => e.src === i) && entries.some(e => e.rot);
    await withBusy(
      unione ? 'Unione in corso…' : 'Applicazione delle modifiche…',
      async () => {
        const out = await costruisci(entries);
        const nome = aggiunte
          ? fuoco === 'unisci'
            ? `${doc.base}-unito.pdf`
            : `${doc.base}-con-aggiunte.pdf`
          : soloGirate
            ? `${doc.base}-ruotato.pdf`
            : `${doc.base}-riordinato.pdf`;
        showResult([{ name: nome, bytes: await saveDoc(out), info: plural(entries.length, 'pagina', 'pagine') }]);
      },
      { job: true },
    );
  }
}
