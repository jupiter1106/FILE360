import { h, ic } from '../app/fondamenta.js';
/* Evidenzia e raccogli · il documento che si forma, da scrivere come in Word
   Il foglio è la verità: ogni blocco raccolto porta data-id, l'etichetta della pagina è un .rg-fonte che non si modifica, i titoli
   messi da soli hanno data-t. Ciò che scrive la persona non ha segni e resta dove l'ha messo. Le immagini stanno a parte
   (figure: id → { bytes, tipo, w, h }): nel foglio c'è solo il loro numero, così annullare un'azione non le copia. */
const TIENI = new Set(
  'P H1 H2 H3 H4 UL OL LI TABLE THEAD TBODY TFOOT TR TD TH B STRONG I EM U S SUP SUB BR A SPAN DIV FIGURE FIGCAPTION IMG BLOCKQUOTE MARK'.split(' '),
);
const BLOCCO = /^(P|H[1-4]|UL|OL|FIGURE|TABLE|BLOCKQUOTE|DIV)$/;
const NOSTRI = ['data-id', 'data-t', 'data-f', 'data-img', 'data-bib', 'data-titolo', 'data-c', 'data-nota'];

/* HTML → nodi puliti: gli stessi elementi del foglio, niente stili, script o immagini di altri siti.
   mio: è il foglio salvato da qui, e tiene i suoi segni */
export function pulito(html, { mio = false } = {}) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const giu = n => {
    if (n.nodeType === 3) return document.createTextNode(mio ? n.data : n.data.replace(/[\r\n\t ]+/g, ' '));
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|TEMPLATE|OBJECT|IFRAME|SVG)$/i.test(n.tagName)) return null;
    const figli = [...n.childNodes].map(giu).filter(Boolean);
    let tag = n.tagName;
    if (!TIENI.has(tag) || (tag === 'IMG' && !n.dataset.img)) return figli.length ? h('span', {}, figli) : null;
    if (!mio) {
      // grassetto e corsivo di Word e di Google Documenti stanno negli stili
      if (tag === 'SPAN' || tag === 'DIV') {
        const s = n.style;
        if (tag === 'DIV') tag = [...n.children].some(x => BLOCCO.test(x.tagName)) ? 'SPAN' : 'P';
        else if (+s.fontWeight >= 600 || s.fontWeight === 'bold') tag = 'B';
        else if (s.fontStyle === 'italic') tag = 'I';
      } else if (tag === 'B' && n.style.fontWeight === 'normal') tag = 'SPAN';
      else if (tag === 'H4') tag = 'H3';
    }
    const el = h(tag.toLowerCase(), {}, figli);
    for (const a of ['colspan', 'rowspan', 'start']) if (/^\d{1,3}$/.test(n.getAttribute(a) || '')) el.setAttribute(a, n.getAttribute(a));
    if (tag === 'A' && /^(https?:|mailto:)/i.test(n.getAttribute('href') || '')) el.setAttribute('href', n.getAttribute('href'));
    if (mio) {
      for (const a of NOSTRI) if (n.hasAttribute(a)) el.setAttribute(a, n.getAttribute(a));
      for (const c of ['rg-fonte', 'rg-dubbio']) if (n.classList.contains(c)) el.classList.add(c);
      if (tag === 'IMG') el.alt = n.alt;
    }
    return el;
  };
  return [...doc.body.childNodes].map(giu).filter(Boolean);
}

export function creaFoglio({ figure, cambia, vai, quandoIncolla, colore }) {
  const el = h('div', {
    class: 'rg-foglio',
    contenteditable: 'true',
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': 'Il tuo documento: scrivi, cancella e cambia come vuoi',
    spellcheck: 'true',
    lang: 'it',
  });
  // «Invio» fa capoversi veri, anche dopo un titolo o a foglio svuotato
  document.execCommand('defaultParagraphSeparator', false, 'p');
  const urls = new Map();
  // le immagini arrivano dalla raccolta, le etichette tornano intoccabili: dopo ogni volta che si riscrive il foglio
  function vesti() {
    for (const i of el.querySelectorAll('img[data-img]')) {
      const f = figure.get(i.dataset.img);
      if (!f || i.src) continue;
      if (!urls.has(i.dataset.img)) urls.set(i.dataset.img, URL.createObjectURL(new Blob([f.bytes], { type: f.tipo })));
      i.src = urls.get(i.dataset.img);
      i.draggable = false;
      i.style.width = Math.round(f.w * 1.333) + 'px'; // punti → pixel
    }
    for (const f of el.querySelectorAll('.rg-fonte')) {
      f.contentEditable = 'false';
      f.setAttribute('role', 'button');
      f.tabIndex = 0;
      f.title = 'Vai al punto nel documento';
    }
    if (!el.firstElementChild) el.append(h('p', {}, h('br')));
  }
  const html = () => {
    const c = el.cloneNode(true);
    c.querySelectorAll('img').forEach(i => {
      i.removeAttribute('src');
      i.removeAttribute('style');
    });
    return c.innerHTML;
  };
  const metti = t => {
    el.replaceChildren(...pulito(t, { mio: true }));
    vesti();
  };

  /* ---------- la barra della scrittura ---------- */
  const comando = (c, v) => {
    if (!el.contains(getSelection().anchorNode)) el.focus();
    document.execCommand(c, false, v);
    stato();
  };
  const cella = () => {
    let n = getSelection().anchorNode;
    n = n && (n.nodeType === 1 ? n : n.parentElement);
    return el.contains(n) ? n?.closest('td,th') : null;
  };
  const stile = h(
    'select',
    { class: 'rg-stile', 'aria-label': 'Stile del capoverso', onchange: () => (el.focus(), comando('formatBlock', stile.value)) },
    ...[
      ['p', 'Testo'],
      ['h1', 'Titolo'],
      ['h2', 'Titolo 2'],
      ['h3', 'Titolo 3'],
      ['blockquote', 'Citazione'],
    ].map(([v, t]) => h('option', { value: v }, t)),
  );
  const tasto = (contenuto, nome, fai, c) => {
    const b = h(
      'button',
      { type: 'button', class: 'rg-t', title: nome, 'aria-label': nome, onclick: fai || (() => comando(c)) },
      h('span', { 'aria-hidden': 'true' }, contenuto),
    );
    if (c) b.dataset.c = c;
    return b;
  };
  const colonne = tr => [...tr.cells].reduce((n, c) => n + c.colSpan, 0);
  const tabella = {
    riga() {
      const tr = cella()?.parentElement;
      if (!tr) return;
      cambia.prima();
      tr.after(
        h(
          'tr',
          {},
          Array.from({ length: colonne(tr) }, () => h('td', {}, h('br'))),
        ),
      );
      cambia.dopo();
    },
    colonna() {
      const c = cella();
      if (!c) return;
      cambia.prima();
      const k = c.cellIndex;
      for (const tr of c.closest('table').rows) {
        const qui = tr.cells[Math.min(k, tr.cells.length - 1)];
        qui.after(h(qui.tagName.toLowerCase(), {}, h('br')));
      }
      cambia.dopo();
    },
    toglieRiga() {
      const c = cella();
      if (!c) return;
      cambia.prima();
      const t = c.closest('table');
      c.parentElement.remove();
      if (!t.rows.length) (t.closest('figure') || t).remove();
      cambia.dopo();
    },
    toglieColonna() {
      const c = cella();
      if (!c) return;
      cambia.prima();
      const k = c.cellIndex,
        t = c.closest('table');
      for (const tr of [...t.rows]) {
        tr.cells[k]?.remove();
        if (!tr.cells.length) tr.remove();
      }
      if (!t.rows.length) (t.closest('figure') || t).remove();
      cambia.dopo();
    },
    nuova() {
      const riga = t =>
        h(
          'tr',
          {},
          Array.from({ length: 3 }, () => h(t, {}, h('br'))),
        );
      cambia.prima();
      const f = h('figure', {}, h('table', {}, h('tbody', {}, riga('th'), riga('td'), riga('td'))));
      doveScrivo().after(f, h('p', {}, h('br')));
      cambia.dopo();
      getSelection().collapse(f.querySelector('th'), 0);
      el.focus();
    },
  };
  const scelta = getSelection;
  // l'evidenziatore del foglio: <mark> con il colore scelto; su un testo già evidenziato lo toglie
  function evidenzia() {
    const n = scelta().anchorNode,
      gia = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('mark');
    if (!el.contains(n) || (scelta().isCollapsed && !gia)) return;
    cambia.prima();
    if (gia) gia.replaceWith(...gia.childNodes);
    else {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('hiliteColor', false, '#010203');
      document.execCommand('styleWithCSS', false, false);
      for (const s of el.querySelectorAll('[style*="background"]')) {
        const m = h('mark', { 'data-c': String(colore()) }, ...s.childNodes);
        if (s.matches('span')) s.replaceWith(m);
        else {
          s.style.removeProperty('background-color');
          s.append(m);
        }
      }
    }
    cambia.dopo();
  }
  const daFile = h('input', {
    type: 'file',
    accept: 'image/png,image/jpeg,image/webp,image/gif',
    hidden: true,
    onchange: () => {
      if (daFile.files[0]) quandoIncolla(daFile.files[0], doveScrivo());
      daFile.value = '';
    },
  });
  let ultimo = null; // dove si stava scrivendo, anche dopo aver toccato un pulsante o la pagina
  function doveScrivo() {
    let n = ultimo?.isConnected ? ultimo : null;
    while (n && n.parentElement !== el) n = n.parentElement;
    return n || el.lastElementChild || el.appendChild(h('p', {}, h('br')));
  }
  const perTabella = h(
    'span',
    { class: 'rg-gt', role: 'group', 'aria-label': 'Tabella', hidden: true },
    tasto('+ Riga', 'Aggiungi una riga sotto', tabella.riga),
    tasto('+ Colonna', 'Aggiungi una colonna a destra', tabella.colonna),
    tasto('− Riga', 'Togli questa riga', tabella.toglieRiga),
    tasto('− Colonna', 'Togli questa colonna', tabella.toglieColonna),
  );
  const barra = h(
    'div',
    { class: 'rg-barra', role: 'toolbar', 'aria-label': 'Scrittura' },
    stile,
    tasto(h('b', {}, 'G'), 'Grassetto (Ctrl+B)', null, 'bold'),
    tasto(h('i', {}, 'C'), 'Corsivo (Ctrl+I)', null, 'italic'),
    tasto(h('u', {}, 'S'), 'Sottolineato (Ctrl+U)', null, 'underline'),
    tasto(ic('list', 17), 'Elenco puntato', null, 'insertUnorderedList'),
    tasto('1.', 'Elenco numerato', null, 'insertOrderedList'),
    tasto(ic('highlight', 17), 'Evidenzia nel foglio il testo scelto', evidenzia),
    tasto(ic('table', 17), 'Inserisci una tabella', tabella.nuova),
    tasto(ic('image', 17), 'Inserisci un’immagine', () => daFile.click()),
    daFile,
    perTabella,
  );
  barra.addEventListener('pointerdown', e => e.target.closest('button') && e.preventDefault()); // la selezione nel foglio resta
  function stato() {
    const s = scelta(),
      n = s.anchorNode;
    if (!n || !el.contains(n)) return;
    ultimo = n;
    const b = (n.nodeType === 1 ? n : n.parentElement).closest('h1,h2,h3,blockquote,p');
    stile.value = b && el.contains(b) ? b.tagName.toLowerCase() : 'p';
    for (const t of barra.querySelectorAll('[data-c]')) {
      let on = false;
      try {
        on = document.queryCommandState(t.dataset.c);
      } catch {}
      t.setAttribute('aria-pressed', String(on));
    }
    perTabella.hidden = !cella();
  }

  /* ---------- scrittura ---------- */
  el.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      cambia[e.inputType === 'historyUndo' ? 'annulla' : 'ripeti']();
    }
  });
  el.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'z' || k === 'y')) {
      e.preventDefault();
      e.stopPropagation();
      cambia[k === 'y' || e.shiftKey ? 'ripeti' : 'annulla']();
      return;
    }
    const f = e.target.closest?.('.rg-fonte');
    if (f && (k === 'enter' || k === ' ')) {
      e.preventDefault();
      vai(f.dataset.f, f);
      return;
    }
    // Tab: nella cella dopo; dall'ultima, una riga nuova. Fuori dalle tabelle Tab esce dal foglio, come serve alla tastiera
    if (k === 'tab' && cella()) {
      e.preventDefault();
      const t = cella().closest('table'),
        i = [...t.querySelectorAll('td,th')].indexOf(cella()) + (e.shiftKey ? -1 : 1);
      if (i >= t.querySelectorAll('td,th').length) tabella.riga();
      const c = t.querySelectorAll('td,th')[Math.max(0, i)];
      if (c) scelta().selectAllChildren(c);
    }
  });
  // «Invio» copia sul capoverso nuovo i segni di quello vecchio: se è vuoto è una nota della persona, senza segni
  const sistema = tipo => {
    let n = scelta().anchorNode;
    n = n && (n.nodeType === 1 ? n : n.parentElement);
    while (n && n.parentElement && n.parentElement !== el) n = n.parentElement;
    if (n && n !== el && el.contains(n) && /Paragraph|LineBreak/.test(tipo || '')) {
      const p = n.previousElementSibling,
        fonte = n.querySelector('.rg-fonte');
      const vuoto = !n.textContent.replace(fonte?.textContent || '', '').trim() && !n.querySelector('img,table');
      if (vuoto && p && p.dataset.id && p.dataset.id === n.dataset.id) {
        if (fonte) p.append(fonte);
        delete n.dataset.id;
        delete n.dataset.c;
        delete n.dataset.nota;
        delete n.dataset.n;
        if (!n.firstChild) n.append(h('br'));
      }
      if (vuoto && /^H\d$/.test(n.tagName)) delete n.dataset.t;
      if (p?.dataset.t && n.dataset.t === p.dataset.t) delete n.dataset.t;
      if (p?.hasAttribute('data-titolo')) n.removeAttribute('data-titolo');
    }
    // il testo scritto direttamente nel foglio, fuori da un capoverso (dopo aver cancellato tutto)
    for (const c of [...el.childNodes])
      if (c.nodeType === 3 && c.data.trim()) {
        const w = h('p');
        c.replaceWith(w);
        w.append(c);
        scelta().collapse(c, c.length);
      }
  };
  el.addEventListener('input', e => {
    sistema(e.inputType);
    if (!el.firstElementChild) vesti();
    stato();
    cambia.scritto();
  });
  el.addEventListener('paste', e => {
    e.preventDefault();
    const d = e.clipboardData,
      img = [...d.files].find(f => /^image\/(png|jpeg|webp|gif)$/.test(f.type));
    cambia.prima();
    if (img && !d.getData('text/html').trim()) return quandoIncolla(img, doveScrivo());
    const t = d.getData('text/html');
    if (t) {
      const c = h('div', {}, pulito(t));
      c.querySelectorAll('span').forEach(s => s.replaceWith(...s.childNodes));
      document.execCommand('insertHTML', false, c.innerHTML);
    } else document.execCommand('insertText', false, d.getData('text/plain'));
    vesti();
    cambia.scritto();
  });
  // i ritagli e le etichette copiati portano con sé il testo, non i segni
  el.addEventListener('copy', e => {
    const s = scelta();
    if (s.isCollapsed) return;
    const c = h('div', {}, s.getRangeAt(0).cloneContents());
    c.querySelectorAll('.rg-fonte').forEach(x => x.replaceWith(' (' + x.textContent.trim() + ')'));
    for (const x of c.querySelectorAll('*')) for (const a of [...NOSTRI, 'class']) x.removeAttribute(a);
    e.preventDefault();
    e.clipboardData.setData('text/html', c.innerHTML);
    e.clipboardData.setData('text/plain', s.toString());
  });
  el.addEventListener('drop', e => e.preventDefault());
  el.addEventListener('click', e => {
    const f = e.target.closest('.rg-fonte');
    if (f) return vai(f.dataset.f, f);
    const a = e.target.closest('a[href]');
    if (a && (e.ctrlKey || e.metaKey)) window.open(a.href, '_blank', 'noopener');
  });
  const segui = () => document.activeElement === el && stato();
  document.addEventListener('selectionchange', segui);
  return {
    el,
    barra,
    html,
    metti,
    vesti,
    doveScrivo,
    chiudi() {
      document.removeEventListener('selectionchange', segui);
      urls.forEach(u => URL.revokeObjectURL(u));
    },
  };
}
