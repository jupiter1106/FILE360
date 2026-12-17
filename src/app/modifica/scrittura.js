import { toast } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
/* ---------- Modifica › scrivere come in Word ----------
   - clic su una parola (testo del documento o già modificato): il cursore va esattamente fra le lettere cliccate;
     trascinando si selezionano le lettere, come in un programma di videoscrittura (lo spostamento del blocco resta
     alla maniglia viola, che compare passando sopra al testo);
   - tasto destro (o pressione lunga sul telefono): prende la parola intera e apre un piccolo menu (paragrafo intero,
     taglia, copia, incolla, grassetto, corsivo, sottolineato, cancella); un secondo tasto destro sulla parola già presa
     prende tutto il paragrafo;
   - frecce: dal bordo di un paragrafo si passa a quello sopra o sotto (e con ← → da una fine all'inizio dell'altro),
     senza dover cliccare di nuovo. */
export function modificaScrittura(md) {
  // testo e lunghezza del blocco in scrittura (gli stessi nodi di testo che usano selOffsets e setOffsets)
  const testo = el => md.liveText(el);

  // dal punto dello schermo al carattere del blocco in scrittura (fuori sopra: inizio, fuori sotto: fine)
  function offsetAtPoint(el, x, y) {
    if (md.live?.el === el) return md.live.map ? md.liveOffsetAt(md.viewer.toPt({ clientX: x, clientY: y })) : null;
    const r = el.getBoundingClientRect();
    if (y < r.top) return 0;
    if (y > r.bottom) return testo(el).length;
    const yy = Math.min(Math.max(y, r.top + 1), r.bottom - 1);
    let node = null,
      off = 0;
    if (document.caretRangeFromPoint) {
      const c = document.caretRangeFromPoint(x, yy);
      if (c) {
        node = c.startContainer;
        off = c.startOffset;
      }
    } else if (document.caretPositionFromPoint) {
      const c = document.caretPositionFromPoint(x, yy);
      if (c) {
        node = c.offsetNode;
        off = c.offset;
      }
    }
    if (!node || !el.contains(node)) return x < r.left + r.width / 2 ? 0 : testo(el).length;
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(node, off);
    return pre.toString().length;
  }
  function seleziona(el, a, b) {
    md.setOffsets(el, a, b);
    md.savedSel = md.selOffsets(el) || [a, b];
    if (md.live?.el === el) md.liveCaret();
    md.updateRibbon?.();
  }

  /* clic come in Word: si entra subito nel testo con il cursore dove si è cliccato; trascinando si selezionano le lettere */
  function scriviQui(it, e) {
    md.startTextEdit(it, e);
    const ed = md.editing;
    if (!ed || ed.it !== it) return;
    const x0 = e.clientX,
      y0 = e.clientY;
    let ancora = null,
      mosso = false;
    md.dragLoop(
      e,
      (q, ev) => {
        if (!mosso && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
        mosso = true;
        if (md.editing !== ed) return;
        if (ancora == null) ancora = md.savedSel ? md.savedSel[0] : offsetAtPoint(ed.el, x0, y0);
        const k = offsetAtPoint(ed.el, ev.clientX, ev.clientY);
        if (k == null || ancora == null) return;
        seleziona(ed.el, Math.min(ancora, k), Math.max(ancora, k));
      },
      () => {
        // il ridisegno alla fine del trascinamento non deve togliere il cursore dal testo
        if (md.editing === ed && document.activeElement !== ed.el) ed.el.focus();
      },
      { fast: true },
    );
  }

  /* ---------- tasto destro: parola, poi paragrafo, e il menu ---------- */
  const SEP = /[\s.,;:!?«»"“”()[\]{}…]/;
  function parolaA(t, k) {
    let a = k,
      b = k;
    // a destra di uno spazio o di una punteggiatura si prende la parola che segue (o quella che precede, a fine riga)
    if ((k >= t.length || SEP.test(t[k])) && k > 0 && !SEP.test(t[k - 1])) a = b = k - 1;
    if (a < t.length && SEP.test(t[a])) {
      while (b < t.length && SEP.test(t[b]) && !/\s/.test(t[b])) b++;
      return b > a ? [a, b] : null;
    }
    while (a > 0 && !SEP.test(t[a - 1])) a--;
    while (b < t.length && !SEP.test(t[b])) b++;
    return b > a ? [a, b] : null;
  }
  function paragrafoA(t, k) {
    let a = k,
      b = k;
    while (a > 0 && t[a - 1] !== '\n') a--;
    while (b < t.length && t[b] !== '\n') b++;
    return [a, b];
  }
  const attendiMappa = () =>
    new Promise(res => {
      const t0 = performance.now();
      const giro = () => (!md.live || md.live.map || performance.now() - t0 > 1500 ? res() : setTimeout(giro, 30));
      giro();
    });

  async function tastoDestro(e) {
    if (md.mode !== 'edittext') return;
    const t = e.target;
    if (t.closest('.handle, .mv-grip, .ln-grip, .grp-grip')) return;
    const inScrittura = md.editing?.el.contains(t);
    const lnEl = !inScrittura && t.closest('.ln'),
      itEl = !inScrittura && t.closest('.it-text');
    if (!inScrittura && !lnEl && !itEl) return;
    e.preventDefault();
    md.closePop();
    if (!inScrittura) {
      if (md.editing) md.finishEdit();
      let it = null;
      if (lnEl) {
        it = md.convertBlock(md.viewer.page - 1, lnEl.dataset.key);
        if (it) it._fresh = true;
      } else it = md.find(itEl.dataset.id)?.it;
      if (!it || it.type !== 'text') return;
      md.selId = it.id;
      md.startTextEdit(it, e);
    }
    const ed = md.editing;
    if (!ed) return;
    ed.el.focus();
    await attendiMappa();
    if (md.editing !== ed) return;
    const tx = testo(ed.el),
      k = offsetAtPoint(ed.el, e.clientX, e.clientY);
    const cur = md.selOffsets(ed.el) || md.savedSel;
    if (k != null) {
      const w = parolaA(tx, k),
        lo = cur ? Math.min(cur[0], cur[1]) : -1,
        hi = cur ? Math.max(cur[0], cur[1]) : -1;
      if (inScrittura && hi > lo && k >= lo && k <= hi) {
        // dentro una selezione: se è proprio la parola si passa al paragrafo, altrimenti resta com'è (come in Word)
        if (w && w[0] === lo && w[1] === hi) {
          const p = paragrafoA(tx, k);
          seleziona(ed.el, p[0], p[1]);
        }
      } else if (w) seleziona(ed.el, w[0], w[1]);
      else seleziona(ed.el, k, k);
    }
    menu(e.clientX, e.clientY);
  }

  function menu(x, y) {
    const ed = md.editing;
    if (!ed) return;
    const el = ed.el;
    const sel = () => md.selOffsets(el) || md.savedSel || [0, 0];
    const tx = testo(el),
      [a, b] = sel(),
      vuota = a === b,
      p = paragrafoA(tx, Math.min(a, b)),
      tuttoPar = Math.min(a, b) === p[0] && Math.max(a, b) === p[1];
    const esegui = f => () => {
      md.closePop();
      if (md.editing !== ed) return;
      el.focus();
      if (md.savedSel) md.setOffsets(el, md.savedSel[0], md.savedSel[1]);
      f();
    };
    const voce = (icn, label, tasti, f, on = true) =>
      h(
        'button',
        { type: 'button', role: 'menuitem', class: 'ed-cm-i', disabled: !on, onclick: esegui(f) },
        icn ? ic(icn, 16) : h('i', { class: 'ed-cm-v' }),
        h('span', { class: 'ed-cm-t' }, label),
        tasti ? h('kbd', {}, tasti) : null,
      );
    const Ctrl = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
    const appunti = cmd => {
      try {
        if (document.execCommand(cmd)) return;
      } catch {}
      toast(`Usa ${Ctrl}${cmd === 'cut' ? 'X' : 'C'} da tastiera`);
    };
    const voci = [
      voce(null, 'Seleziona tutto il paragrafo', null, () => seleziona(el, p[0], p[1]), !tuttoPar),
      h('hr'),
      voce('cut', 'Taglia', Ctrl + 'X', () => appunti('cut'), !vuota),
      voce('copy', 'Copia', Ctrl + 'C', () => appunti('copy'), !vuota),
      voce('paste', 'Incolla', Ctrl + 'V', async () => {
        let t = null;
        try {
          t = await navigator.clipboard.readText();
        } catch {}
        if (t == null) return toast(`Per incollare usa ${Ctrl}V`);
        if (md.editing !== ed) return;
        el.focus();
        document.execCommand('insertText', false, t.replace(/\r\n?/g, '\n'));
      }),
      h('hr'),
      voce('bold', 'Grassetto', Ctrl + 'B', () => md.withSel(() => md.toggleProp('b')), !vuota),
      voce('italic', 'Corsivo', Ctrl + 'I', () => md.withSel(() => md.toggleProp('i')), !vuota),
      voce('underline', 'Sottolineato', Ctrl + 'U', () => md.withSel(() => md.toggleProp('u')), !vuota),
      h('hr'),
      voce('trash', 'Cancella', 'Canc', () => document.execCommand('delete'), !vuota),
    ];
    md.openPop(el, h('div', { class: 'ed-cm', role: 'menu', 'aria-label': 'Testo' }, voci));
    const m = md.pop;
    m.classList.add('ed-cm-pop');
    // sul computer i menu sono ingranditi (zoom 1.1): la posizione si divide per lo zoom, così l'angolo resta sul puntatore
    const r = m.getBoundingClientRect(),
      z = parseFloat(getComputedStyle(m).zoom) || 1;
    m.style.left = Math.max(8, Math.min(x + 2, innerWidth - r.width - 8)) / z + 'px';
    m.style.top = Math.max(8, y + 2 + r.height > innerHeight - 8 ? y - r.height - 2 : y + 2) / z + 'px';
  }

  /* ---------- frecce: da un paragrafo a quello vicino ---------- */
  function blocchiVisibili(escluso) {
    return [...md.ov.querySelectorAll('.ln:not(.ln-grip), .it-text')]
      .filter(x => x !== escluso && !x.classList.contains('it-cover'))
      .map(x => ({ x, r: x.getBoundingClientRect() }))
      .filter(o => o.r.width > 2 && o.r.height > 2);
  }
  function rettangoloCursore(el, k) {
    if (md.live?.el === el && md.live.map) {
      const m = md.live.map,
        c = m[k] || m[k - 1];
      if (!c) return null;
      const o = md.ov.getBoundingClientRect(),
        z = md.viewer.cur,
        x = (m[k] ? c.x0 : c.x1) * z + o.left;
      return { left: x, right: x, top: c.top * z + o.top, bottom: c.bot * z + o.top };
    }
    const s = getSelection();
    if (!s.rangeCount) return null;
    const rg = s.getRangeAt(0).cloneRange();
    rg.collapse(s.anchorNode === rg.endContainer && s.anchorOffset === rg.endOffset);
    let r = rg.getClientRects()[0];
    if (!r || (!r.height && !r.width)) {
      // a inizio o fine riga il cursore può non avere rettangolo: quello della lettera vicina
      const t = testo(el);
      if (!t.length) return el.getBoundingClientRect();
      const a = Math.max(0, Math.min(k, t.length - 1));
      md.setOffsets(el, a, a + 1);
      const q = getSelection().getRangeAt(0).getClientRects();
      r = q[0];
      md.setOffsets(el, k, k);
      if (r) r = { left: k > a ? r.right : r.left, right: k > a ? r.right : r.left, top: r.top, bottom: r.bottom };
    }
    return r || null;
  }
  // true se il tasto è stato usato per passare a un altro blocco
  function frecciaAlBordo(ev, it, el) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return false;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) return false;
    const o = md.selOffsets(el);
    if (!o || o[0] !== o[1]) return false;
    const k = o[0],
      n = testo(el).length;
    if (ev.key === 'ArrowLeft' && k > 0) return false;
    if (ev.key === 'ArrowRight' && k < n) return false;
    const c = rettangoloCursore(el, k),
      er = el.getBoundingClientRect();
    if (!c) return false;
    const hRiga = Math.max(6, c.bottom - c.top);
    if (ev.key === 'ArrowUp' && c.top - er.top > hRiga * 0.6) return false; // non è sulla prima riga
    if (ev.key === 'ArrowDown' && er.bottom - c.bottom > hRiga * 0.6) return false; // non è sull'ultima riga
    const su = ev.key === 'ArrowUp' || ev.key === 'ArrowLeft';
    const altri = blocchiVisibili(el),
      x = c.left;
    let meglio = null,
      md2 = Infinity;
    for (const b of altri) {
      const r = b.r;
      const dy = su ? c.top - r.bottom : r.top - c.bottom;
      if (dy < -hRiga * 0.4) continue; // dall'altra parte (o sulla stessa riga)
      const fuori = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const d = Math.max(0, dy) + fuori * 3;
      if (d < md2) {
        md2 = d;
        meglio = b;
      }
    }
    if (!meglio) return false;
    ev.preventDefault();
    vaiA(meglio, ev.key, x);
    return true;
  }
  function vaiA(b, tasto, x) {
    const pi = md.viewer.page - 1,
      dest = b.x;
    md.finishEdit();
    let it = null;
    if (dest.classList.contains('it-text')) it = md.find(dest.dataset.id)?.it;
    else {
      it = md.convertBlock(pi, dest.dataset.key);
      if (it) it._fresh = true;
    }
    if (!it) return;
    md.selId = it.id;
    const r = b.r,
      xx = Math.min(Math.max(x, r.left + 1), r.right - 1),
      punto = tasto === 'ArrowUp' ? { clientX: xx, clientY: r.bottom - 3 } : tasto === 'ArrowDown' ? { clientX: xx, clientY: r.top + 3 } : null;
    md.startTextEdit(it, punto);
    const ed = md.editing;
    if (!ed || ed.it !== it) return;
    const fine = () => {
      if (md.editing !== ed) return;
      if (tasto === 'ArrowRight') seleziona(ed.el, 0, 0);
      else if (tasto === 'ArrowLeft') {
        const n = testo(ed.el).length;
        seleziona(ed.el, n, n);
      }
    };
    if (md.live?.el === ed.el && !md.live.map) attendiMappa().then(fine);
    else fine();
  }

  Object.assign(md, { scriviQui, tastoDestro, frecciaAlBordo, offsetAtPoint });
}
