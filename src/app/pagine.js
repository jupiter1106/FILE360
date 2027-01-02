import {
  Scelte,
  keepMoveFocus,
  makeSortable,
  openPdf,
  posMap,
  rangesText,
  scorriAiBordi,
  sec,
  showExtracted,
  storiaModifiche,
  workspace,
} from './attrezzi-pdf.js';
import {
  Stato,
  clamp,
  iconBtn,
  isImage,
  isPdf,
  loadLib,
  plural,
  renderPageCanvas,
  saltato,
  saveDoc,
  seg,
  showResult,
  stampa,
  stripExt,
  toast,
  toastActions,
} from './avvio.js';
import { DocStruct } from './docstruct.js';
import { Flow, docAttivo } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { imagesToPdfFile } from './immagini.js';
import { Incolla } from './incolla.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, degrees } from './librerie.js';
import { comePagine, copiaImmagine, menuPagina, suPagine } from './menu-pagina.js';
import { handoff, onLeave } from './navigazione.js';
import { affiancaPagine } from './pagine/affianca.js';
import { COLORI } from './pagine/colori.js';
import { dividiPagine } from './pagine/dividi.js';
import { versoPagine } from './pagine/verso.js';
import { ricorda } from './scelte-ricordate.js';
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
const A4 = [595.28, 841.89];

export async function startPagine(stage, files, tool, opt = {}) {
  const fuoco = opt.fuoco || 'ordina';
  const docs = [],
    sizes = [];
  let seq = 0;
  const misure = async dc => {
    const out = [];
    for (let i = 1; i <= dc.numPages; i += 60)
      out.push(...(await Promise.all(Array.from({ length: Math.min(60, dc.numPages - i + 1) }, (_, k) => dc.pdfjs.getPage(i + k)))));
    return out.map(g => g.getViewport({ scale: 1 })).map(v => [v.width, v.height]);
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

  let A = { e: [], aperto: false }; // il documento affiancato (pagine/affianca.js), quando la vista è pronta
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
    get: () => ({ e: entries, t: [...tagli], f: [...fuori], b: A.aperto ? A.e : null }),
    set: v => {
      entries = v.e;
      A.e = v.b;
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
        ? unione || A.aperto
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
    c.el.title = 'Clic per selezionare · Maiusc+clic: tutte fino a questa · tasto destro: altre azioni';
    c.el.addEventListener('click', ev => {
      if (ev.target.closest('button') || ev.target.closest('.ord-chk') || Date.now() - paintEnd < 250) return;
      if (ev.shiftKey && anchor && tutte().some(x => x.key === anchor)) {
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
        iconBtn('rotl', 'Ruota a sinistra', () => ruota([e], -90)),
        iconBtn('rotate', 'Ruota a destra', () => ruota([e], 90)),
        // il terzo tasto apre le altre azioni (come il tasto destro o tenerla premuta), che da soli non si scoprono:
        // col mouse compare passando sulla pagina (menu-pagina.css)
        iconBtn(
          'more',
          'Altre azioni sulla pagina',
          ev => {
            const p = menuDi(c.el),
              r = ev.currentTarget.getBoundingClientRect();
            if (p) menuPagina(p, r.left, r.bottom);
          },
          'icon-btn card-altro',
        ),
      ),
    );
    // scheda leggera: sotto la pagina solo i due tasti per girarla (e la lente sulla miniatura); il resto nel tasto destro
    // (al tocco: tenerla premuta e lasciarla ferma) e nella barra della selezione. Da tastiera: Alt+frecce la spostano,
    // il tasto Menu (o Maiusc+F10) apre le sue azioni
    c.el.addEventListener('keydown', ev => {
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[ev.key];
      if (!ev.altKey || !d || ev.ctrlKey || ev.metaKey) return;
      ev.preventDefault();
      move(e, d, document.activeElement?.getAttribute('aria-label'));
    });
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
  function move(e, d, fuoco = 'Ruota a destra') {
    const l = casa(e),
      i = l.indexOf(e),
      j = clamp(i + d, 0, l.length - 1);
    if (i === j) return;
    storia.prima();
    l.splice(i, 1);
    l.splice(j, 0, e);
    render();
    keepMoveFocus(elFor.get(e.key), fuoco, 'Ruota a destra', `${nomeDi(e)}: posizione ${j + 1} di ${l.length}`);
  }
  // all'inizio o in fondo al documento, nell'ordine in cui sono (tasto destro)
  function sposta(list, d) {
    storia.prima();
    per(l => {
      const [mie, resto] = [l.filter(e => list.includes(e)), l.filter(e => !list.includes(e))];
      return d < 0 ? [...mie, ...resto] : [...resto, ...mie];
    });
    render();
    evidenzia(list);
  }
  // duplica, pagina bianca dopo (dello stesso formato), elimina: dai tasti della pagina, dalla barra e dal tasto destro
  function duplica(list) {
    storia.prima();
    per(l => l.flatMap(e => (list.includes(e) ? [e, copia(e)] : [e])));
    render();
  }
  function bianca(e) {
    storia.prima();
    const nb = { key: 'p' + ++seq, d: 0, src: 'blank', rot: 0, size: sizeOf(e) };
    casa(e).splice(casa(e).indexOf(e) + 1, 0, nb);
    render();
    evidenzia([nb]);
  }
  function elimina(list) {
    if ([entries, A.e].some(l => l.length && l.every(e => list.includes(e)))) return toast('Il documento non può restare senza pagine', 'error');
    storia.prima();
    per(l => l.filter(e => !list.includes(e)));
    list.forEach(e => sel.delete(e.key));
    render();
    if (list.length > 1) toastActions(`${plural(list.length, 'pagina eliminata', 'pagine eliminate')}`, [['Annulla', () => storia.undo()]]);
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
  // con un documento affiancato (pagine/affianca.js) le azioni valgono per le pagine di tutti e due
  const tutte = () => (A.aperto ? entries.concat(A.e) : entries),
    casa = e => (A.e.includes(e) ? A.e : entries),
    selezionate = () => tutte().filter(e => sel.has(e.key)),
    per = f => {
      entries = f(entries);
      A.e = f(A.e);
    };
  const scelte = () => (sel.size ? selezionate() : entries);
  let anchor = null,
    paintEnd = 0;
  function toggle(k, on = !sel.has(k)) {
    on ? sel.add(k) : sel.delete(k);
    updSel();
  }
  function selectRange(a, b, on) {
    const l = tutte(),
      i = l.findIndex(x => x.key === a),
      j = l.findIndex(x => x.key === b);
    if (i < 0 || j < 0) return;
    for (let k = Math.min(i, j); k <= Math.max(i, j); k++) on ? sel.add(l[k].key) : sel.delete(l[k].key);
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
  // la barra passa alle sole icone quando i pulsanti non ci stanno davvero (dipende da quante pagine sono scelte e dal
  // carattere): la larghezza che serviva si ricorda, così torna intera solo quando c'è posto
  function misuraBarra() {
    const w = selBar.clientWidth;
    if (!w) return;
    if (!corta && selBar.scrollWidth > w + 1) serve = selBar.scrollWidth;
    const c = innerWidth <= 760 || w < serve;
    if (c === corta) return;
    selBar.classList.toggle('corta', (corta = c));
    updSel();
  }
  function updSel() {
    const tt = tutte();
    for (const k of [...sel]) if (!tt.some(e => e.key === k)) sel.delete(k);
    for (const e of tt) {
      const el = elFor.get(e.key);
      if (!el) continue;
      const on = sel.has(e.key);
      el.classList.toggle('sel', on);
      el._chk?.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    const picked = tt.filter(e => sel.has(e.key)),
      pos = picked.filter(e => entries.includes(e)).map(e => entries.indexOf(e) + 1);
    // la selezione vale anche negli altri strumenti (OCR, Excel, Numeri, Filigrana…) per il documento così com'è qui
    Scelte.metti(pos, entries.length);
    selInfo.textContent = picked.length
      ? `Selezionate: ${plural(picked.length, 'pagina', 'pagine')}${pos.length === picked.length ? ` (${rangesText(pos)})` : ''}.`
      : 'Clic sulle miniature per selezionarle; Maiusc+clic seleziona tutte quelle in mezzo; dal cerchietto, trascinando, ne selezioni tante insieme.';
    exBtn.disabled = !picked.length;
    exBtn.lastChild.textContent =
      picked.length > 1 ? `Estrai le ${picked.length} pagine selezionate` : picked.length ? 'Estrai la pagina selezionata' : 'Estrai le pagine selezionate';
    selBar.classList.toggle('on', picked.length > 0);
    selCount.replaceChildren(
      ...(picked.length
        ? [`${picked.length}${corta ? '/' : ' di '}${tt.length}`, h('span', { class: 'l-d' }, ' selezionate')]
        : [plural(tt.length, 'pagina', 'pagine')]),
    );
    // con una selezione la barra tiene su una riga le azioni sulle pagine: «Seleziona tutto» passa in «Altro»
    allBtn.hidden = picked.length === tt.length || (picked.length > 0 && (A.aperto || corta));
    dilaSel.hidden = dilaCopia.hidden = !picked.length || !A.aperto;
    noneBtn.hidden = !picked.length;
    [delSel, cutSel, altro].forEach(b => {
      b.hidden = !picked.length;
    });
    if (!picked.length) apriAltro(false);
    if (!corta) requestAnimationFrame(misuraBarra);
    // «Dividi qui»: un file nuovo comincia con la prima pagina di ogni blocco di pagine selezionate
    tagliaSel.hidden = !pos.length || pos.length === entries.length || pos.length < picked.length;
    rotTit.textContent =
      picked.length === 1 ? 'Ruota la pagina selezionata' : picked.length ? `Ruota le ${picked.length} pagine selezionate` : 'Ruota tutte le pagine';
  }
  // barra di selezione sopra le pagine: sempre a portata, anche con tante pagine
  // poco posto (telefono, menu aperto, due documenti): i pulsanti restano su una riga con le sole icone
  let corta = innerWidth <= 760,
    serve = 560;
  const selCount = h('span', { class: 'ord-count', 'aria-live': 'polite' });
  const allBtn = h(
    'button',
    {
      class: 'btn sm',
      title: 'Seleziona tutto', // (il nome per il lettore di schermo è la scritta che si vede: «Tutte» sul telefono)
      onclick: () => {
        tutte().forEach(e => sel.add(e.key));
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
      'aria-label': 'Nessuna',
      title: 'Togli la selezione',
      onclick: () => {
        sel.clear();
        updSel();
      },
    },
    h('span', { class: 'l-m' }, ic('x', 17)),
    h('span', { class: 'l-d' }, 'Nessuna'),
  );
  const tutteM = h('button', { class: 'btn sm', onclick: () => allBtn.onclick() }, ic('check', 15), 'Seleziona tutto');
  const invBtn = h(
    'button',
    {
      class: 'btn sm',
      onclick: () => {
        tutte().forEach(e => (sel.has(e.key) ? sel.delete(e.key) : sel.add(e.key)));
        updSel();
      },
    },
    'Inverti',
  );
  const exSel = h('button', { class: 'btn sm', onclick: () => extract(selezionate()) }, ic('extract', 15), 'Estrai');
  const stSel = h('button', { class: 'btn sm', onclick: () => stampaPagine(selezionate()) }, ic('print', 15), 'Stampa');
  const dupSel = h(
    'button',
    {
      class: 'btn sm',
      onclick: () => duplica(selezionate()),
    },
    ic('copy', 15),
    'Duplica',
  );
  const delSel = h(
    'button',
    {
      class: 'btn sm danger',
      'aria-label': 'Elimina',
      title: 'Elimina le pagine selezionate',
      onclick: () => elimina(selezionate()),
    },
    ic('trash', 15),
    h('span', { class: 'l-d' }, 'Elimina'),
  );
  // due documenti affiancati: le pagine scelte vanno nell'altro
  const dilaSel = h(
    'button',
    {
      class: 'btn sm primary',
      title: 'Sposta le pagine selezionate nell’altro documento',
      'aria-label': 'Sposta nell’altro documento',
      onclick: () => A.trasferisci(selezionate()),
    },
    ic('arrow', 15),
    h('span', { class: 'l-d' }, 'Nell’altro'),
  );
  const dilaCopia = h(
    'button',
    { class: 'btn sm', onclick: () => A.trasferisci(selezionate(), { copia: true }) },
    ic('copy', 15),
    'Copia nell’altro documento',
  );
  const tagliaSel = iconBtn('split', 'Dividi qui: le pagine selezionate cominciano un file nuovo', () => {
    storia.prima();
    entries.forEach((e, i) => {
      if (i && sel.has(e.key) && !sel.has(entries[i - 1].key)) tagli.add(e.key);
      if (i && !sel.has(e.key) && sel.has(entries[i - 1].key)) tagli.add(e.key);
    });
    D.aMano();
    disegnaDividi();
    render();
  });
  tagliaSel.className = 'btn sm';
  tagliaSel.removeAttribute('aria-label');
  const rotTit = h('div', { class: 'muted small' }, 'Ruota tutte le pagine');
  // copia negli appunti (come Ctrl+C): poi Ctrl+V le incolla dopo le selezionate, anche in un altro documento
  const cutSel = iconBtn('clip', 'Copia negli appunti (Ctrl+C), poi Ctrl+V per incollarle', () => copiaDalPulsante());
  cutSel.classList.add('l-d');
  // ruota: le selezionate, o tutte se non ne hai scelta nessuna
  const rotL = iconBtn('rotl', 'Ruota a sinistra (le selezionate, o tutte)', () => ruota(scelte(), -90)),
    rotR = iconBtn('rotate', 'Ruota a destra (le selezionate, o tutte)', () => ruota(scelte(), 90));
  rotL.classList.add('ord-rot');
  rotR.classList.add('ord-rot');
  // su una riga sola: in vista ruota, copia ed elimina; le azioni meno usate in «Altro»
  tagliaSel.append(h('span', {}, 'Dividi qui'));
  invBtn.prepend(ic('swap', 15));
  [exSel, stSel, dupSel, dilaCopia, tagliaSel, tutteM, invBtn].forEach(b => b.classList.add('ghost'));
  const altroM = h(
    'div',
    { class: 'pg-altro-m', role: 'group', 'aria-label': 'Altre azioni', hidden: true, onclick: ev => ev.target.closest('button') && apriAltro(false) },
    exSel,
    stSel,
    dupSel,
    dilaCopia,
    tagliaSel,
    tutteM,
    invBtn,
  );
  const altroB = h(
    'button',
    {
      type: 'button',
      class: 'btn sm ghost',
      'aria-expanded': 'false',
      title: 'Altre azioni sulle pagine selezionate',
      onclick: () => apriAltro(altroM.hidden),
    },
    ic('more', 15),
    h('span', { class: 'l-d' }, 'Altro'),
  );
  const altro = h('div', { class: 'pg-altro' }, altroB, altroM);
  const apriAltro = on => {
    altroM.hidden = !on;
    altroB.setAttribute('aria-expanded', String(on));
  };
  const chiudiAltro = ev => !altroM.hidden && (ev.type === 'keydown' ? ev.key === 'Escape' : !altro.contains(ev.target)) && apriAltro(false);
  document.addEventListener('pointerdown', chiudiAltro);
  document.addEventListener('keydown', chiudiAltro);
  onLeave(() => {
    document.removeEventListener('pointerdown', chiudiAltro);
    document.removeEventListener('keydown', chiudiAltro);
  });
  const selBar = h(
    'div',
    { class: corta ? 'ord-selbar corta' : 'ord-selbar' },
    selCount,
    allBtn,
    noneBtn,
    h('span', { class: 'grow' }),
    dilaSel,
    rotL,
    rotR,
    cutSel,
    delSel,
    altro,
  );
  const misura = new ResizeObserver(misuraBarra);
  misura.observe(selBar);
  onLeave(() => misura.disconnect());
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
    const list = selezionate();
    if (!list.length) return false;
    if (taglia && [entries, A.e].some(l => l.length && l.every(e => sel.has(e.key)))) {
      toast('Il documento non può restare senza pagine', 'error');
      return false;
    }
    const segno = 'file360-pagine:' + Date.now().toString(36);
    APPUNTI.pagine = { segno, list: list.map(e => ({ doc: docs[e.d || 0], src: e.src, rot: e.rot || 0, size: sizeOf(e) })) };
    if (taglia) {
      storia.prima();
      per(l => l.filter(e => !sel.has(e.key)));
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
    const l = dopo == null && sel.size && !entries.some(e => sel.has(e.key)) ? A.e : entries,
      i = dopo ?? (sel.size ? l.findLastIndex(e => sel.has(e.key)) + 1 : l.length);
    l.splice(i, 0, ...nuove);
    sel.clear();
    nuove.forEach(e => sel.add(e.key));
    render();
    evidenzia(nuove);
  }

  /* Altri PDF e immagini dentro il documento (è Unisci): trascinati sulle pagine (vanno dove li lasci), incollati o scelti
     con «Aggiungi file», nell'ordine in cui arrivano. Ogni file aperto resta a disposizione finché la vista è aperta. */
  async function aggiungiFile(list, dopo = null) {
    // anche Word, Excel, testi, fatture elettroniche, file firmati…: diventano PDF prima di entrare
    const altri = list.filter(f => !isPdf(f) && !isImage(f));
    const conv = altri.length ? await withBusy('Conversione in PDF…', () => comePagine(altri)) : { pagine: [], fuori: [] };
    if (!conv) return true;
    const buoni = list.filter(f => isPdf(f) || isImage(f)).concat(conv.pagine);
    if (conv.fuori.length) toast(`${conv.fuori.map(f => '«' + f.name + '»').join(', ')}: non diventa pagine, resta fuori`, buoni.length ? '' : 'error');
    if (!buoni.length) return true;
    const nuove = [],
      errs = [];
    await withBusy(buoni.length > 1 ? 'Aggiunta dei file…' : 'Aggiunta del file…', async () => {
      for (const [i, f] of buoni.entries()) {
        if (buoni.length > 1) Busy.set(i / buoni.length, f.name);
        saltato(f.name, true);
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
  const zona = h('div', { class: 'ord-zona' }, grid, segnaPosto, zonaFile);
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

  // le parti della vista in file a sé (pagine/): ricevono lo stato attraverso C
  const C = {
    get entries() {
      return entries;
    },
    set entries(v) {
      entries = v;
    },
    tutte: () => tutte(),
    sel,
    apri,
    pagineDi,
    copia,
    cardFor,
    evidenzia,
    ordina,
    etichetta,
    zona,
    segnaPosto,
    tagli,
    fuori,
    nomi,
    storia,
    grid,
    doc,
    N,
    costruisci,
    render: () => render(),
    runBtn: () => runBtn,
    det,
    elFor,
    docs,
    stage,
    ruota,
  };
  const D = dividiPagine(C),
    { dv, gruppi, taglia, genera, disegnaDividi, aggiornaDividi, dividiBtn } = D;
  const { autoBox, controllaVerso } = versoPagine(C);
  A = affiancaPagine(C);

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
      // il fuoco resta sul file spostato, e si dice dove è finito
      const riga = fileBox.querySelector(`.pg-f[data-d="${d}"]`);
      if (riga)
        keepMoveFocus(
          riga,
          k < 0 ? 'Sposta il file prima' : 'Sposta il file dopo',
          k < 0 ? 'Sposta il file dopo' : 'Sposta il file prima',
          `${docs[d].nome || docs[d].base}: posizione ${j + 1} di ${ordine.length}`,
        );
    };
    fileBox.replaceChildren(
      ...usati.map((d, i) => {
        const n = entries.filter(e => (e.d || 0) === d && e.src !== 'blank').length;
        return h(
          'div',
          { class: 'pg-f', dataset: { d } },
          h('span', { class: 'pg-f-dot', 'aria-hidden': 'true', style: { background: COLORI[d % COLORI.length] } }),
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
    A.disegna();
    A.e.forEach((e, i) => {
      const el = elFor.get(e.key);
      el._badge.textContent = i + 1;
      if (e.rot || !el._rotFlag.hidden) girata(el, e);
      el._gruppo.style.background = '';
      el._forbice.hidden = true;
      el.classList.remove('pg-taglio', 'dim');
    });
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
      el._forbice.hidden = false;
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
    { class: 'btn', disabled: true, onclick: () => extract(selezionate()) },
    ic('extract', 18),
    h('span', {}, 'Estrai le pagine selezionate'),
  );
  // le pagine scelte, nell'ordine attuale, in un PDF a sé; se richiesto escono anche dal documento
  async function extract(list) {
    if (!list.length) return;
    // si tolgono solo dal documento aperto: quello affiancato resta com'è
    const togli = xs.remove && list.every(e => entries.includes(e));
    if (togli && list.length >= entries.length)
      return toast('Non puoi togliere tutte le pagine: il documento resterebbe vuoto. Scegli «Tienile anche nel documento».', 'error');
    const positions = list.map(e => casa(e).indexOf(e) + 1).sort((a, b) => a - b);
    const ordered = tutte().filter(e => list.includes(e));
    const build = async arr => saveDoc(await costruisci(arr));
    let res = null;
    await withBusy(list.length === 1 ? 'Estrazione della pagina…' : 'Estrazione delle pagine…', async () => {
      const extracted = await build(ordered);
      let rest = null;
      if (togli) {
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
  // solo le pagine scelte, come si vedono ora (ordine e rotazioni compresi), senza cambiare né scaricare il documento
  async function stampaPagine(list) {
    if (!list.length) return;
    const bytes = await withBusy('Preparo la stampa…', async () => saveDoc(await costruisci(tutte().filter(e => list.includes(e)))));
    if (bytes) stampa({ bytes, name: doc.base + '.pdf' });
  }
  // trascinando una scheda si riordina (griglia: del documento aperto, lato 'a', o di quello affiancato, 'b')
  function ordina(griglia, lato) {
    let dragKey = null;
    griglia.addEventListener(
      'dragstart',
      ev => {
        dragKey = ev.target.closest?.('[data-sort]')?.dataset.sort || null;
      },
      true,
    );
    makeSortable(
      griglia,
      keys => {
        // è andata nell'altro documento: qui l'ordine non cambia
        if (A.arriva) return render();
        const mie = lato === 'a' ? entries : A.e;
        storia.prima();
        if (dragKey && sel.has(dragKey) && sel.size > 1) {
          const group = mie.filter(e => sel.has(e.key)).map(e => e.key),
            rest = keys.filter(k => !sel.has(k) || k === dragKey);
          const at = rest.indexOf(dragKey);
          rest.splice(at, 1, ...group);
          keys = rest;
        }
        mie.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
        dragKey = null;
        render();
      },
      {
        tenuta: (card, x, y) => {
          const p = menuDi(card);
          if (p) menuPagina(p, x, y);
        },
      },
    );
  }
  ordina(grid, 'a');
  // tasto destro su una pagina (al tocco: tenerla premuta e lasciarla ferma): le sue azioni, o quelle delle selezionate
  // se è fra loro; gli strumenti che lavorano su una pagina si aprono su di lei (menu-pagina.js)
  function menuDi(card) {
    const e = tutte().find(x => x.key === card?.dataset.key);
    if (!e) return null;
    const list = sel.has(e.key) && sel.size > 1 ? selezionate() : [e];
    return {
      n: casa(e).indexOf(e) + 1,
      N: casa(e).length,
      quante: list.length,
      azioni: {
        ruota: d => ruota(list, d),
        sposta: d => sposta(list, d),
        duplica: () => duplica(list),
        bianca: () => bianca(e),
        elimina: () => elimina(list),
        estrai: () => extract(list),
        stampa: () => stampaPagine(list),
        immagine: e.src === 'blank' ? null : () => copiaImmagine(() => docs[e.d || 0].pdfjs, e.src + 1, e.rot || 0),
      },
    };
  }
  for (const g of [grid, A.griglia]) suPagine(g, ev => menuDi(ev.target.closest?.('.card[data-key]')), { tocco: false });

  /* ---------- il pannello: le parti dello strumento da cui si è entrati vengono prima ---------- */
  const unisciTesto = fuoco === 'unisci' && unione;
  const runBtn = h(
    'button',
    { class: 'btn primary big btn-run', onclick: run },
    ic(unisciTesto ? 'merge' : 'check', 18),
    unisciTesto ? 'Unisci PDF' : 'Applica le modifiche',
  );
  // due documenti aperti insieme: solo quando quello aperto è un documento vero e proprio (non più file da unire)
  const affianca =
    Flow.active() && !unione
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn pg-affianca',
            title: 'Un altro documento accanto a questo: sposti le pagine dall’uno all’altro',
            onclick: () => A.scegli(),
          },
          ic('columns', 18),
          'Affianca un documento',
        )
      : null;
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
      affianca,
      A.campo,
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
      h('summary', { class: 'sec-t', style: { cursor: 'pointer', listStylePosition: 'inside' } }, 'Dividi in più file'),
      ...D.parti,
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
    ordina: 'Trascina le pagine dove vuoi, tasto destro per le altre azioni; trascina qui anche altri file, o incollali con Ctrl+V',
    ruota: 'Gira le pagine con i tasti sotto ciascuna, o tutte (o le selezionate) dal pannello',
    unisci: 'Le pagine di tutti i file, nell’ordine in cui le vuoi: trascinale, o aggiungi altri file',
    dividi: 'Le forbici fra due pagine dividono il documento: ogni colore è un file',
  };
  if (fuoco === 'dividi') {
    grid.classList.add('pg-taglia');
    // si comincia da due metà (le forbici in mezzo) o dal modo dell'ultima volta, oppure «Per documento» se richiesto
    if (opt.auto && entries.length > 1) dv.modo = 'auto';
    else if (entries.length > 1) {
      dv.modo = 'files';
      dv.files = 2;
      ricorda('dividi', dv, ['modo', 'every', 'files', 'by', 'dropBlank'], {
        // (intervalli e testo da cercare sono di questo documento)
        salta: k => (k === 'modo' && (dv.modo === 'ranges' || !dv.scelto)) || (k === 'by' && dv.by === 'text'),
        rimetti() {
          disegnaDividi();
          genera();
        },
        dove: D.dove,
      });
    }
  }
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
          IS_TOUCH ? 'Tieni premuta una pagina per spostarla; lasciala ferma per le altre azioni' : TITOLO[fuoco] || TITOLO.ordina,
        ),
      ),
      selBar,
      A.el,
    ),
    [
      ...(ORDINE[fuoco] || ORDINE.ordina).map(k => parti[k]),
      h('div', { class: 'hint' }, 'Da tastiera: R gira, Ctrl+C e Ctrl+V copiano e incollano, Canc elimina.'),
    ],
    [dividiBtn, runBtn],
  );
  // con il file aperto lo strumento è la vista Pagine: il titolo lo dice (prima del file resta quello della pagina)
  const titolo = stage.closest('.tool')?.querySelector('.toolhead h1');
  if (titolo) titolo.textContent = fuoco === 'ordina' ? 'Pagine' : `Pagine · ${TOOLS[fuoco]?.short || ''}`;
  // sul telefono i pulsanti finali stanno affiancati: più spazio per le pagine
  stage.querySelector('.side-foot')?.classList.add('pg-piede');
  A.monta();
  // le pagine selezionate in un altro strumento (o qui, prima di cambiarlo) per il documento così com'è
  for (const p of Scelte.prendi(entries.length) || []) if (entries[p - 1]) sel.add(entries[p - 1].key);
  disegnaDividi();
  disegnaFile();
  if (fuoco === 'dividi' && dv.modo !== 'mano') D.iniziale();
  render();
  if (fuoco === 'ruota') controllaVerso();
  const firmaDi = l => l.map(e => (e.src === 'blank' ? 'b' : `${e.d || 0}.${e.src}.${e.rot || 0}`)).join(','),
    firmaA0 = firmaDi(entries),
    firma = () => firmaDi(entries) + (A.cambiato() ? '|' + firmaDi(A.e) : '');
  Flow.trackTool(firma, {
    // il lavoro da riprendere dopo una chiusura: solo le pagine del documento (i file aggiunti non restano)
    save: () => JSON.stringify(entries.filter(e => !e.d).map(e => [e.src, e.size || null, e.rot || 0])),
    // con pagine di altri file non si può riaprire com'era
    vivo: () => (entries.some(e => e.d) ? false : null),
    // altri: il file da cui vengono le pagine aggiunte (di un passaggio già fatto)
    restore: async (s, altri) => {
      const g = Stato.gen,
        d = altri ? await withBusy('Preparazione delle pagine…', () => apri(altri)) : 0;
      if (g !== Stato.gen) return;
      entries = JSON.parse(s)
        .filter(([src, , , suo]) => src === 'blank' || src < (suo ? docs[d].numPages : N))
        .map(([src, size, rot, suo]) => ({ key: 'p' + ++seq, d: suo ? d : 0, src, rot: rot || 0, ...(size ? { size } : {}) }));
      disegnaFile();
      tagli.clear();
      fuori.clear();
      elFor.clear();
      render();
    },
  });

  if (docAttivo.affianco) A.mostra();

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
    const etich = etichetta(entries, 0, N);
    const aggiunte = entries.some(e => e.d),
      soloGirate = !aggiunte && entries.length === N && entries.every((e, i) => e.src === i) && entries.some(e => e.rot);
    await withBusy(
      unione ? 'Unione in corso…' : 'Applicazione delle modifiche…',
      async () => {
        // il documento affiancato, se è cambiato: un passaggio nella sua pila
        const altro = A.cambiato() ? await A.applica() : null;
        if (altro && firmaDi(entries) === firmaA0) return soloAltro(altro);
        const out = await costruisci(entries);
        const nome = aggiunte
          ? fuoco === 'unisci'
            ? `${doc.base}-unito.pdf`
            : `${doc.base}-con-aggiunte.pdf`
          : soloGirate
            ? `${doc.base}-ruotato.pdf`
            : `${doc.base}-riordinato.pdf`;
        showResult([{ name: nome, bytes: await saveDoc(out), info: plural(entries.length, 'pagina', 'pagine'), label: etich }]);
        if (altro) setTimeout(() => toast(`Aggiornato anche «${altro}»`), 400);
      },
      { job: true },
    );
  }
  // è cambiato solo il documento affiancato: quello aperto non prende un passaggio in più
  function soloAltro(nome) {
    const riparte = !Flow.isCapturing() && Flow.reloader(true);
    Flow.concludi();
    riparte?.();
    setTimeout(() => toast(`Aggiornato «${nome}»`), 200);
  }
  // il nome del passaggio dice cosa è successo: «Aggiunto «fattura.pdf»», «Ruotate 2 pagine», «Tolte 3 pagine»
  function etichetta(l, d0, n) {
    const mie = l.filter(e => e.src !== 'blank' && (e.d || 0) === d0),
      altri = [...new Set(l.filter(e => e.src !== 'blank' && (e.d || 0) !== d0).map(e => e.d || 0))],
      girate = l.filter(e => e.rot).length,
      tolte = n - new Set(mie.map(e => e.src)).size,
      // tolte da qui perché portate nel documento affiancato
      diLa = l === entries && A.e.filter(e => e.src !== 'blank' && (e.d || 0) === d0).length >= tolte,
      ordine = mie.every((e, i) => !i || mie[i - 1].src < e.src),
      altro = l.length > mie.length + l.filter(e => (e.d || 0) !== d0 && e.src !== 'blank').length || mie.length + tolte > n;
    const cose = [
      altri.length === 1 ? `Aggiunto «${docs[altri[0]].nome || docs[altri[0]].base}»` : altri.length ? `Aggiunti ${altri.length} file` : '',
      girate ? (girate === 1 ? 'Ruotata 1 pagina' : `Ruotate ${girate} pagine`) : '',
      tolte ? (diLa ? `${plural(tolte, 'pagina spostata', 'pagine spostate')} in «${A.nome}»` : tolte === 1 ? 'Tolta 1 pagina' : `Tolte ${tolte} pagine`) : '',
      ordine ? '' : 'Pagine riordinate',
      altro ? 'Pagine organizzate' : '',
    ].filter(Boolean);
    return cose.length === 1 && fuoco !== 'unisci' ? cose[0] : null;
  }
}
