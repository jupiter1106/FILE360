import {
  BASELINE,
  FONT_CSS,
  FONT_LABEL,
  fontCache,
  hexToRgb,
  keepMoveFocus,
  makeSortable,
  measureBaselines,
  openPdf,
  pageTransform,
  parseRanges,
  posMap,
  rangesText,
  scorriAiBordi,
  sec,
  showExtracted,
  storiaModifiche,
  workspace,
} from './attrezzi-pdf.js';
import {
  checkbox,
  clamp,
  iconBtn,
  isImage,
  isPdf,
  loadLib,
  pdfSafe,
  plural,
  renderPageCanvas,
  saveDoc,
  seg,
  showResult,
  stripExt,
  toast,
  toastActions,
} from './avvio.js';
import { DocStruct } from './docstruct.js';
import { Flow } from './documento-attivo.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { imagesToPdfFile } from './immagini.js';
import { Incolla } from './incolla.js';
import { withBusy } from './lavori.js';
import { PDFDocument, degrees } from './librerie.js';
import { handoff, onLeave } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
import { pageCard } from './strumenti-pagine.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-organizza-numera.css';
aggiungiStile(STILE_DEL_MODULO, 'app-organizza-numera');
// le pagine copiate con Ctrl+C in Organizza: restano qui anche cambiando documento, fino alla prossima copia
const APPUNTI = { pagine: null };
/* Strumenti di pagina: Organizza e Numerazione */
/* ----------------------------- ORDINA ------------------------------ */
export async function startOrder(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  let seq = 0;
  // docs: il documento e i file aggiunti mentre si lavora (trascinati, incollati o scelti); ogni pagina sa da quale viene (d),
  // quale pagina è (src, o 'blank') e di quanto è girata in più (rot, in gradi)
  const docs = [doc],
    sizes = [];
  const initial = () => Array.from({ length: N }, (_, i) => ({ key: 'p' + ++seq, d: 0, src: i, rot: 0 }));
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
  const misure = async dc => {
    const out = [];
    for (let i = 1; i <= dc.numPages; i++) {
      const v = (await dc.pdfjs.getPage(i)).getViewport({ scale: 1 });
      out.push([v.width, v.height]);
    }
    return out;
  };
  sizes.push(await misure(doc));
  const sizeOf = e => (e.src === 'blank' ? e.size || [595.28, 841.89] : sizes[e.d || 0][e.src]);
  const nomeDi = e =>
    e.src === 'blank' ? 'Pagina bianca' : !e.d ? `Originale ${e.src + 1}` : docs[e.d].numPages > 1 ? `${docs[e.d].base} · ${e.src + 1}` : docs[e.d].base;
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
    Object.defineProperty(c.el, '_rot', { get: () => e.rot || 0 }); // l'anteprima grande la mostra girata come la miniatura
    c.el._rotFlag = h('span', { class: 'rot-flag', hidden: true }, ic('rotate', 12), '');
    c.el.querySelector('.thumb').append(c.el._rotFlag);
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
      `${nomeDi(e)}: posizione ${j + 1} di ${entries.length}`,
    );
  }
  const copia = e => ({ key: 'p' + ++seq, d: e.d || 0, src: e.src, rot: e.rot || 0, ...(e.size ? { size: e.size } : {}) });
  // gira le pagine indicate (tutte, se nessuna è indicata) di 90° alla volta
  function ruota(list, delta) {
    if (!list.length) return;
    storia.prima();
    for (const e of list) {
      e.rot = ((((e.rot || 0) + delta) % 360) + 360) % 360;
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
    [delSel, dupSel, exSel, cutSel].forEach(b => {
      b.hidden = !picked.length;
    });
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
  const rotTit = h('div', { class: 'muted small' }, 'Ruota tutte le pagine');
  // copia negli appunti (come Ctrl+C): poi Ctrl+V le incolla dopo le selezionate, anche in un altro documento
  const cutSel = iconBtn('clip', 'Copia negli appunti (Ctrl+C), poi Ctrl+V per incollarle', () => copiaDalPulsante());
  cutSel.classList.add('l-d');
  // ruota: le selezionate, o tutte se non ne hai scelta nessuna
  const rotL = iconBtn('rotl', 'Ruota a sinistra (le selezionate, o tutte)', () => ruota(scelte(), -90)),
    rotR = iconBtn('rotate', 'Ruota a destra (le selezionate, o tutte)', () => ruota(scelte(), 90));
  rotL.classList.add('ord-rot');
  rotR.classList.add('ord-rot');
  const selBar = h('div', { class: 'ord-selbar' }, selCount, allBtn, noneBtn, invBtn, h('span', { class: 'grow' }), rotL, rotR, cutSel, exSel, dupSel, delSel);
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
    const el = elFor.get(nuove[0].key);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    for (const e of nuove) {
      const x = elFor.get(e.key);
      x?.classList.add('just-added');
      setTimeout(() => x?.classList.remove('just-added'), 1400);
    }
  }

  /* Altri PDF e immagini dentro il documento: trascinati sulle pagine (vanno dove li lasci), incollati o scelti con
     «Aggiungi file». Ogni file aperto resta a disposizione finché lo strumento è aperto. */
  async function aggiungiFile(list, dopo = null) {
    const buoni = list.filter(f => isPdf(f) || isImage(f));
    if (!buoni.length) {
      toast('Qui si aggiungono PDF e immagini', 'error');
      return true;
    }
    const nuove = [];
    await withBusy(buoni.length > 1 ? 'Aggiunta dei file…' : 'Aggiunta del file…', async () => {
      const imgs = buoni.filter(f => !isPdf(f));
      for (const f of buoni) {
        if (!isPdf(f) && f !== imgs[0]) continue; // le immagini insieme, in un solo passaggio
        const pdf = isPdf(f) ? f : await imagesToPdfFile(imgs, stripExt(imgs[0].name) + '.pdf');
        const dc = await openPdf(pdf);
        if (!isPdf(f) && imgs.length > 1) dc.base = plural(imgs.length, 'immagine', 'immagini');
        docs.push(dc);
        sizes.push(await misure(dc));
        const d = docs.length - 1;
        for (let i = 0; i < dc.numPages; i++) nuove.push({ key: 'p' + ++seq, d, src: i, rot: 0 });
      }
    });
    if (!nuove.length) return true;
    storia.prima();
    inserisci(nuove, dopo);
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
  function render() {
    grid.replaceChildren(...entries.map(cardFor));
    entries.forEach((e, i) => {
      const el = elFor.get(e.key);
      el._badge.textContent = i + 1;
      if (el._rotFlag && (e.rot || !el._rotFlag.hidden)) girata(el, e);
      el.classList.toggle('sel', sel.has(e.key));
      const l = el.querySelector('[aria-label="Sposta indietro"]'),
        r = el.querySelector('[aria-label="Sposta avanti"]');
      if (l) l.disabled = i === 0;
      if (r) r.disabled = i === entries.length - 1;
    });
    const moved = entries.length !== N || entries.some((e, i) => e.src !== i || e.d || e.rot);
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
            : 'Trascina le pagine dove vuoi; trascina qui anche altri PDF o immagini, o incollali con Ctrl+V',
        ),
      ),
      selBar,
      h('div', { class: 'ord-zona' }, grid, segnaPosto, zonaFile),
    ),
    [
      sec('Documento', info),
      sec(
        'Aggiungi',
        h('button', { class: 'btn', onclick: () => fileIn.click() }, ic('plus', 18), 'Aggiungi PDF o immagini'),
        fileIn,
        h(
          'div',
          { class: 'muted small' },
          IS_TOUCH
            ? 'Le pagine nuove vanno dopo quelle selezionate, o in fondo.'
            : 'Oppure trascinali sulle pagine, nel punto in cui li vuoi, o incollali con Ctrl+V.',
        ),
      ),
      sec(
        'Ruota',
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', onclick: () => ruota(scelte(), -90) }, ic('rotl', 18), 'A sinistra'),
          h('button', { class: 'btn', onclick: () => ruota(scelte(), 90) }, ic('rotate', 18), 'A destra'),
        ),
        rotTit,
      ),
      sec(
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
              entries.push({ key: 'p' + ++seq, d: 0, src: 'blank', rot: 0, size: last ? sizeOf(last) : [595.28, 841.89] });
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
      h(
        'div',
        { class: 'hint' },
        'Usa le frecce sotto ogni miniatura per spostamenti di precisione, l’icona copia per duplicare, quella di estrazione per salvare la pagina in un PDF a sé e il cestino per eliminare.',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('check', 18), 'Applica le modifiche')],
  );
  render();
  Flow.trackTool(() => entries.map(e => (e.src === 'blank' ? 'b' : `${e.d || 0}.${e.src}.${e.rot || 0}`)).join(','), {
    // il lavoro da riprendere dopo una chiusura: solo le pagine del documento (i file aggiunti non restano)
    save: () => JSON.stringify(entries.filter(e => !e.d).map(e => [e.src, e.size || null, e.rot || 0])),
    restore: s => {
      entries = JSON.parse(s)
        .filter(([src]) => src === 'blank' || src < N)
        .map(([src, size, rot]) => ({ key: 'p' + ++seq, d: 0, src, rot: rot || 0, ...(size ? { size } : {}) }));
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
      if (e.src === 'blank') pg = out.addPage(e.size || [595.28, 841.89]);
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

  async function run() {
    if (!entries.length) return toast('Il documento non può restare senza pagine', 'error');
    await withBusy(
      'Riordino in corso…',
      async () => {
        const out = await costruisci(entries);
        const nome = entries.some(e => e.d) ? `${doc.base}-con-aggiunte.pdf` : `${doc.base}-riordinato.pdf`;
        showResult([{ name: nome, bytes: await saveDoc(out), info: plural(entries.length, 'pagina', 'pagine') }]);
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
