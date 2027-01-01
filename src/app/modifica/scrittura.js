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

  let ultimoTocco = 0;
  async function tastoDestro(e) {
    if (md.mode !== 'edittext') return;
    const t = e.target;
    if (t.closest('.handle, .mv-grip, .ln-grip, .grp-grip, .ed-man')) return;
    // pressione lunga: il nostro tempo (iPhone non manda il tasto destro) e il tasto destro di Android valgono una volta sola
    const daTocco = e.pointerType === 'touch';
    if (daTocco) {
      const ora = performance.now();
      if (ora - ultimoTocco < 900) {
        e.preventDefault();
        return;
      }
    }
    const inScrittura = md.editing?.el.contains(t);
    const lnEl = !inScrittura && t.closest('.ln'),
      // (le linee di una tabella di file360 stanno sopra il testo delle sue celle: conta la cella sotto il puntatore)
      itEl =
        !inScrittura &&
        (t.closest('.it-text') || (t.closest('.it-grid') ? document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches('.it-text')) : null));
    // fuori dal testo il tasto destro (o la pressione lunga) è quello della pagina (menu-pagina.js)
    if (!inScrittura && !lnEl && !itEl) return;
    if (daTocco) ultimoTocco = performance.now();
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
    if (daTocco || matchMedia('(pointer: coarse)').matches) {
      // al tocco: maniglie per allargare la selezione e il menu sotto la parola (il dito non lo copre)
      mostraManiglie();
      barra(e.clientX, e.clientY);
    } else menu(e.clientX, e.clientY);
  }
  // la barra del tocco sopra l'inizio della selezione (anche dopo aver mosso le maniglie, come sui telefoni)
  function barra(x, y) {
    const ed = md.editing,
      o = ed && md.selOffsets(ed.el),
      r = o && rettangoloA(ed.el, Math.min(o[0], o[1]));
    if (r) x = r.left;
    menu(Math.max(8, x - 150), r ? r.top - 64 : y - 64, true);
  }

  /* ---------- telefono: pressione lunga e maniglie della selezione ---------- */
  // tenere il dito fermo su una parola mezzo secondo vale il tasto destro (anche dove il telefono non lo manda)
  function pressioneLunga(e) {
    if (md.mode !== 'edittext' || e.pointerType !== 'touch') return;
    const x0 = e.clientX,
      y0 = e.clientY,
      target = e.target;
    const via = () => {
      clearTimeout(tm);
      md.ov.removeEventListener('pointermove', mv);
      md.ov.removeEventListener('pointerup', via);
      md.ov.removeEventListener('pointercancel', via);
    };
    const mv = ev => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) via();
    };
    const tm = setTimeout(() => {
      via();
      tastoDestro({ type: 'pressione', pointerType: 'touch', clientX: x0, clientY: y0, target, preventDefault() {} });
    }, 520);
    md.ov.addEventListener('pointermove', mv);
    md.ov.addEventListener('pointerup', via);
    md.ov.addEventListener('pointercancel', via);
  }
  // il punto dello schermo di un carattere del blocco in scrittura, senza toccare la selezione
  function rettangoloA(el, k) {
    if (md.live?.el === el && md.live.map) {
      const m = md.live.map,
        c = m[k] || m[k - 1];
      if (!c) return null;
      const o = md.ov.getBoundingClientRect(),
        z = md.viewer.cur,
        x = (m[k] ? c.x0 : c.x1) * z + o.left;
      return { left: x, right: x, top: c.top * z + o.top, bottom: c.bot * z + o.top };
    }
    const ts = md.textNodes(el);
    let n = 0;
    for (const t of ts) {
      const L = t.nodeValue.length;
      if (k <= n + L) {
        const r = document.createRange(),
          i = k - n;
        // il rettangolo della lettera accanto: a sinistra di quella che segue, o a destra di quella prima
        if (i < L) {
          r.setStart(t, i);
          r.setEnd(t, i + 1);
          const q = r.getClientRects()[0];
          if (q) return { left: q.left, right: q.left, top: q.top, bottom: q.bottom };
        }
        if (i > 0) {
          r.setStart(t, i - 1);
          r.setEnd(t, i);
          const q = r.getClientRects()[0];
          if (q) return { left: q.right, right: q.right, top: q.top, bottom: q.bottom };
        }
      }
      n += L;
    }
    return null;
  }
  let maniglie = null;
  function togliManiglie() {
    maniglie?.forEach(m => m.remove());
    maniglie = null;
  }
  function mostraManiglie() {
    const ed = md.editing,
      o = ed && md.selOffsets(ed.el);
    if (!ed || !o || o[0] === o[1]) return togliManiglie();
    const ov = md.ov,
      or = ov.getBoundingClientRect(),
      z = or.width / (ov.offsetWidth || or.width) || 1;
    if (!maniglie || !maniglie[0].isConnected) {
      togliManiglie();
      maniglie = [0, 1].map(lato => {
        // il pallino sopra l'inizio e sotto la fine; il cerchio trasparente intorno è largo quanto un dito
        const m = h('div', { class: 'ed-man', role: 'presentation' }, h('i', { style: lato ? { bottom: '-24px' } : { top: '-24px' } }));
        m.addEventListener('pointerdown', ev => trascinaManiglia(ev, lato));
        ov.append(m);
        return m;
      });
    }
    const lo = Math.min(o[0], o[1]),
      hi = Math.max(o[0], o[1]);
    [lo, hi].forEach((k, lato) => {
      const r = rettangoloA(ed.el, k),
        m = maniglie[lato];
      if (!r) return (m.style.display = 'none');
      m.style.display = '';
      m.style.left = (r.left - or.left) / z + 'px';
      m.style.top = (r.top - or.top) / z + 'px';
      m.style.height = (r.bottom - r.top) / z + 'px';
    });
  }
  function trascinaManiglia(ev, lato) {
    ev.preventDefault();
    ev.stopPropagation();
    const ed = md.editing;
    if (!ed) return;
    md.closePop();
    const m = ev.currentTarget;
    m.setPointerCapture(ev.pointerId);
    const o = md.selOffsets(ed.el) || md.savedSel;
    const fermo = lato ? Math.min(o[0], o[1]) : Math.max(o[0], o[1]);
    // il dito sta sotto la maniglia: si guarda la riga un po' più su
    const dy = ev.clientY - m.getBoundingClientRect().top;
    let e0 = ev;
    const mv = e => {
      if (md.editing !== ed) return;
      e0 = e;
      const k = offsetAtPoint(ed.el, e.clientX, e.clientY - dy + 4);
      if (k == null) return;
      seleziona(ed.el, Math.min(fermo, k), Math.max(fermo, k));
      mostraManiglie();
    };
    const su = () => {
      m.removeEventListener('pointermove', mv);
      m.removeEventListener('pointerup', su);
      m.removeEventListener('pointercancel', su);
      if (md.editing !== ed) return;
      ed.el.focus();
      if (maniglie) barra(e0.clientX, e0.clientY);
    };
    m.addEventListener('pointermove', mv);
    m.addEventListener('pointerup', su);
    m.addEventListener('pointercancel', su);
  }
  // le maniglie seguono la selezione (tastiera, menu) e spariscono quando non c'è più
  document.addEventListener('selectionchange', () => {
    if (maniglie) requestAnimationFrame(mostraManiglie);
  });

  // al tocco il menu è una barra di icone sopra la parola (come sui telefoni), sul computer l'elenco col mouse
  function menu(x, y, orizz = false) {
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
        { type: 'button', role: 'menuitem', class: 'ed-cm-i', title: label, 'aria-label': label, disabled: !on, onclick: esegui(f) },
        // in barra (telefono) solo l'icona, nell'elenco icona (o spazio), nome e tasti
        icn ? ic(icn, 16) : orizz ? null : h('i', { style: { display: 'inline-block', width: '16px' } }),
        orizz && icn ? null : h('span', { class: 'ed-cm-t', style: { flex: '1', textAlign: 'left' } }, label),
        tasti && !orizz
          ? h('kbd', { style: { font: '500 11px/1 var(--font)', color: 'var(--muted)', background: 'none', border: '0', padding: '0' } }, tasti)
          : null,
      );
    const sep = () => (orizz ? h('i', { style: { width: '1px', height: '22px', margin: '0 2px', background: 'var(--line)' } }) : h('hr'));
    const Ctrl = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
    const appunti = cmd => {
      try {
        if (document.execCommand(cmd)) return;
      } catch {}
      toast(`Usa ${Ctrl}${cmd === 'cut' ? 'X' : 'C'} da tastiera`);
    };
    const voci = [
      voce(null, orizz ? 'Paragrafo' : 'Seleziona tutto il paragrafo', null, () => seleziona(el, p[0], p[1]), !tuttoPar),
      sep(),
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
      sep(),
      voce('bold', 'Grassetto', Ctrl + 'B', () => md.withSel(() => md.toggleProp('b')), !vuota),
      voce('italic', 'Corsivo', Ctrl + 'I', () => md.withSel(() => md.toggleProp('i')), !vuota),
      voce('underline', 'Sottolineato', Ctrl + 'U', () => md.withSel(() => md.toggleProp('u')), !vuota),
      sep(),
      voce('trash', 'Cancella', 'Canc', () => document.execCommand('delete'), !vuota),
      // in una cella di tabella, come in Word: righe da aggiungere o togliere (disegno.js tabOp)
      ...(md.tabCtx()
        ? [
            sep(),
            voce('plus', 'Inserisci una riga sopra', null, () => md.tabOp('riga-sopra')),
            voce('plus', 'Inserisci una riga sotto', null, () => md.tabOp('riga-sotto')),
            voce('minus', 'Elimina la riga', null, () => md.tabOp('via-riga')),
          ]
        : []),
    ];
    md.openPop(el, h('div', { class: 'ed-cm' + (orizz ? ' orizz' : ''), role: 'menu', 'aria-label': 'Testo' }, voci));
    const m = md.pop;
    Object.assign(m.style, orizz ? { padding: '3px', maxWidth: 'calc(100vw - 16px)', overflowX: 'auto' } : { padding: '4px', minWidth: '236px' });
    // sul computer i menu sono ingranditi (zoom 1.1): la posizione si divide per lo zoom, così l'angolo resta sul puntatore
    const r = m.getBoundingClientRect(),
      z = parseFloat(getComputedStyle(m).zoom) || 1;
    m.style.left = Math.max(8, Math.min(x + 2, innerWidth - r.width - 8)) / z + 'px';
    // sopra la parola se c'è spazio (al tocco y è già sopra), altrimenti sotto
    const sotto = orizz ? (y < 8 ? y + 64 + 40 : y) : y + 2 + r.height > innerHeight - 8 ? y - r.height - 2 : y + 2;
    m.style.top = Math.max(8, sotto) / z + 'px';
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
    const meglio = vicino(el, su, c.left, c, hRiga);
    if (!meglio) return false;
    ev.preventDefault();
    vaiA(meglio, ev.key, c.left);
    return true;
  }
  // il blocco più vicino sopra (su) o sotto il punto c, alla colonna x
  function vicino(el, su, x, c, hRiga) {
    let meglio = null,
      md2 = Infinity;
    for (const b of blocchiVisibili(el)) {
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
    return meglio;
  }
  // l'elemento di testo di un blocco a schermo (il testo del documento si converte, senza aprirlo)
  function bloccoDi(dest) {
    if (dest.classList.contains('it-text')) return md.find(dest.dataset.id)?.it || null;
    const it = md.convertBlock(md.viewer.page - 1, dest.dataset.key);
    if (it) it._fresh = true;
    return it;
  }

  /* ---------- Backspace all'inizio e Canc alla fine: due paragrafi diventano uno (come in Word) ----------
     Il testo del secondo passa in fondo al primo; il secondo resta vuoto (così il suo testo originale esce dal PDF) o
     sparisce se era una casella aggiunta. Non sulle scansioni (le lettere vere stanno nel loro riquadro) né nelle celle. */
  const unibile = it => it && it.type === 'text' && !it.scan && it.kind !== 'cell' && !it.inGrid;
  const scansioneUnibile = it => it && it.type === 'text' && !!it.scan && it.kind !== 'cell' && !it.inGrid;
  function uniscoParagrafi(ev, it, el) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return false;
    if (ev.key !== 'Backspace' && ev.key !== 'Delete') return false;
    // anche il testo delle scansioni (riscritto con le sue lettere), ma solo con un altro testo di scansione
    const scan = !!it?.scan;
    if (scan ? !scansioneUnibile(it) : !unibile(it) || md.live) return false;
    const o = md.selOffsets(el);
    if (!o || o[0] !== o[1]) return false;
    const indietro = ev.key === 'Backspace',
      n = testo(el).length;
    if (indietro ? o[0] !== 0 : o[0] !== n) return false;
    const er = el.getBoundingClientRect(),
      c = indietro ? { top: er.top, bottom: er.top + 4 } : { top: er.bottom - 4, bottom: er.bottom };
    const b = vicino(el, indietro, er.left + 2, c, 12);
    if (!b) return false;
    // l'altro deve poter ricevere il testo: niente scansioni né celle (si guarda prima di convertirlo)
    const adatto = x => (scan ? scansioneUnibile(x) : unibile(x));
    if (b.x.classList.contains('it-text')) {
      if (!adatto(md.find(b.x.dataset.id)?.it)) return false;
    } else {
      const bl = (md.pageData.get(md.viewer.page - 1)?.blocks || []).find(x => x.key === b.x.dataset.key);
      if (!bl || !!bl.scan !== scan || bl.kind === 'cell') return false;
    }
    ev.preventDefault();
    md.finishEdit({ keep: true });
    const altro = bloccoDi(b.x);
    if (!adatto(altro)) return true;
    const [primo, secondo] = indietro ? [altro, it] : [it, altro];
    // (il paragrafo unito prende il posto di tutti e due: se è più corto, il testo sotto sale; se è più lungo, scende)
    const k = md.textOf(primo.runs).length,
      fondoPrimo = Math.max(primo.y + (primo.h || 0), secondo.y + (secondo.h || 0));
    primo.runs = [...primo.runs, ...secondo.runs.map(r => ({ ...r }))];
    secondo.runs = [];
    if (scan) {
      // le parole vere di tutti e due i paragrafi restano a disposizione per riscrivere il testo con le lettere della pagina
      const P = primo.scan,
        S = secondo.scan,
        x0 = Math.min(P.box.x, S.box.x),
        x1 = Math.max(P.box.x + P.box.w, S.box.x + S.box.w),
        unione = (a, b) => [...new Set([...(a || []), ...(b || [])])];
      primo.scan = {
        ...P,
        lines: [...P.lines, ...S.lines],
        box: { x: x0, w: x1 - x0 },
        fs: unione(P.fs, S.fs),
        szs: unione(P.szs, S.szs),
        styles: unione(P.styles, S.styles),
      };
    }
    delete primo._fresh;
    delete secondo._fresh;
    md.relayout(primo);
    // la riscrittura con le lettere della scansione segue il riquadro del testo unito (come quando lo si allarga)
    if (scan)
      Object.assign(primo.scan, { box: { x: primo.scan.box.x, w: Math.max(6, primo.scan.x0 + primo.w - primo.scan.box.x) }, wrap: primo.wrap, reflow: true });
    if (secondo.srcs?.length) md.relayout(secondo);
    else md.removeItem(secondo.id);
    md.faiScendere(primo, fondoPrimo);
    md.commit();
    md.selId = primo.id;
    const riapri = () => {
      if (md.editing || !md.find(primo.id)) return;
      md.selId = primo.id;
      md.startTextEdit(primo);
      if (md.editing?.it === primo) seleziona(md.editing.el, k, k);
    };
    // (se intanto il testo della pagina dopo sale a riempire il fondo, si riprende a scrivere quando ha finito, nello stesso punto)
    if (!md.flussoInCorso) riapri();
    else {
      tieniTasti();
      md.flussoInCorso.then(riapri).then(ridaiTasti);
    }
    return true;
  }
  /* ---------- Invio divide il paragrafo in due (come in Word); Maiusc+Invio va a capo nello stesso ---------- */
  // lo spazio tra due paragrafi: quello che c'è di solito nella pagina tra un blocco di testo e quello sotto
  function spazioTraParagrafi(pi, lh) {
    const B = (md.pageData.get(pi)?.blocks || []).filter(b => b.kind !== 'cell' && b.srcs?.length),
      giu = B.map(b => ({ x0: b.box.x, x1: b.box.x + b.box.w, top: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)) })).sort(
        (a, b) => a.top - b.top,
      ),
      gap = [];
    giu.forEach((a, i) => {
      const b = giu.slice(i + 1).find(x => x.x0 < a.x1 && x.x1 > a.x0);
      if (b && b.top > a.bot && b.top - a.bot < lh * 3) gap.push(b.top - a.bot);
    });
    gap.sort((a, b) => a - b);
    const g = gap.length ? gap[gap.length >> 1] : lh * 0.5;
    return Math.min(lh * 1.5, Math.max(lh * 0.25, g));
  }
  function taglia(runs, k) {
    const a = [],
      b = [];
    let n = 0;
    for (const r of runs) {
      const L = r.t.length;
      if (n + L <= k) a.push({ ...r });
      else if (n >= k) b.push({ ...r });
      else {
        a.push({ ...r, t: r.t.slice(0, k - n) });
        b.push({ ...r, t: r.t.slice(k - n) });
      }
      n += L;
    }
    return [a.filter(r => r.t), b.filter(r => r.t)];
  }
  // scansione: le parole vere si spartiscono tra i due paragrafi (il primo tiene le sue, il secondo le altre), così tutti e
  // due restano scritti con le lettere della pagina
  function dividiScansione(it, nuovo, prima) {
    const P = it.scan,
      parole = [];
    P.lines.forEach((ln, li) => [...ln].sort((a, b) => a.x0 - b.x0).forEach(w => parole.push({ w, li })));
    const n = (md.textOf(prima).match(/[^\s]+/g) || []).length,
      righe = lista => {
        const per = new Map();
        lista.forEach(({ w, li }) => (per.get(li) || per.set(li, []).get(li)).push(w));
        return [...per.values()];
      };
    const a = righe(parole.slice(0, n)),
      b = righe(parole.slice(n));
    it.scan = { ...P, lines: a.length ? a : P.lines.slice(0, 1) };
    const w0 = b[0]?.[0];
    nuovo.scan = {
      ...P,
      lines: b.length ? b : P.lines.slice(-1),
      // l'origine del pezzo nuovo è la sua prima riga nella scansione: lo spostamento è quanto è sceso
      y0: w0 ? w0.base - w0.size * 0.95 : P.y0,
    };
  }
  /* mentre il paragrafo passa alla pagina dopo si continua a scrivere: i tasti si tengono da parte (non diventano scorciatoie,
     non si perdono) e si ridanno, nell'ordine, appena si scrive di nuovo; un altro Invio a pagina piena ricomincia il giro */
  function tieniTasti() {
    if (md.tasti) return;
    md.tasti = [];
    md.tasti.prendi = ev => {
      if (!ev.isTrusted || ev.ctrlKey || ev.metaKey || ev.altKey || !(ev.key.length === 1 || ['Enter', 'Backspace', 'Delete', 'Escape'].includes(ev.key)))
        return;
      md.tasti.push({ key: ev.key, shiftKey: ev.shiftKey });
      ev.preventDefault();
      ev.stopImmediatePropagation();
    };
    window.addEventListener('keydown', md.tasti.prendi, true);
  }
  function ridaiTasti() {
    const T = md.tasti;
    if (!T) return;
    while (T.length) {
      if (md.flussoInCorso) return; // (un Invio ridato ha fatto passare un altro paragrafo: continua il giro dopo)
      const t = T.shift(),
        el = md.editing?.el;
      if (!el) break;
      if (t.key === 'Enter') el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: t.shiftKey, bubbles: true, cancelable: true }));
      else if (t.key === 'Backspace') document.execCommand('delete');
      else if (t.key === 'Delete') document.execCommand('forwardDelete');
      // (Esc premuto mentre il testo passava: hai finito di scrivere)
      else if (t.key === 'Escape') {
        T.length = 0;
        md.finishEdit();
      } else document.execCommand('insertText', false, t.key);
    }
    window.removeEventListener('keydown', T.prendi, true);
    md.tasti = null;
  }
  function dividoParagrafo(ev, it, el) {
    if (ev.key !== 'Enter' || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || ev.isComposing) return false;
    const scan = !!it?.scan;
    if (scan ? !scansioneUnibile(it) : !unibile(it) || md.live) return false;
    ev.preventDefault();
    let o = md.selOffsets(el);
    if (!o) return true;
    if (o[0] !== o[1]) {
      document.execCommand('delete');
      o = md.selOffsets(el);
      if (!o) return true;
    }
    const k = Math.min(o[0], o[1]);
    md.finishEdit({ keep: true });
    const loc = md.find(it.id);
    if (!loc) return true;
    const fondo = it.y + it.h;
    const [prima, dopo] = taglia(it.runs, k),
      ultimo = prima[prima.length - 1] || it.runs[0] || it.def;
    it.runs = prima;
    delete it._fresh;
    md.relayout(it);
    // il primo pezzo vuoto di un blocco nuovo (Invio all'inizio di un testo aggiunto) resta come riga vuota
    if (!prima.length && !it.srcs?.length) ((it.runs = [{ ...md.propsOf(ultimo || {}), t: ' ' }]), md.relayout(it));
    const lh = it.lh || (ultimo?.sz || 11) * 1.2,
      nuovo = {
        id: md.nid(),
        type: 'text',
        kind: 'box',
        x: it.x,
        y: it.y + it.h + spazioTraParagrafi(loc.pi, lh),
        w: it.w,
        wrap: it.wrap,
        lh: it.lh,
        align: it.align,
        // un pezzo di paragrafo del documento: crescendo fa scendere il testo sotto, come il suo primo pezzo
        flusso: !!(it.srcs?.length || it.flusso || scan),
        indent: 0,
        runs: dopo,
        def: md.propsOf(dopo[0] || ultimo || {}),
        _fresh: true,
      };
    if (scan) dividiScansione(it, nuovo, prima);
    md.items[loc.pi].push(nuovo);
    md.relayout(nuovo);
    if (scan)
      for (const x of [it, nuovo])
        Object.assign(x.scan, { box: { x: x.scan.box.x, w: Math.max(6, x.scan.x0 + x.w - x.scan.box.x) }, wrap: x.wrap, reflow: true });
    md.seguiFlusso = true;
    md.faiScendere(it, fondo, [nuovo]);
    md.seguiFlusso = false;
    md.commit();
    md.selId = nuovo.id;
    // a pagina piena il paragrafo nuovo passa alla pagina dopo (come in Word): si continua a scrivere lì, all'inizio
    const scrivi = async () => {
      const l = md.find(nuovo.id);
      if (!l || md.editing) return;
      if (l.pi !== md.viewer.page - 1) {
        md.viewer.go(l.pi + 1);
        for (let i = 0; i < 60 && md.viewer.rendered !== l.pi + 1; i++) await new Promise(r => requestAnimationFrame(r));
      }
      md.selId = l.it.id;
      md.startTextEdit(l.it);
      if (md.editing?.it === l.it) seleziona(md.editing.el, 0, 0);
    };
    if (!md.flussoInCorso) scrivi();
    else {
      tieniTasti();
      md.flussoInCorso.then(scrivi).then(ridaiTasti);
    }
    return true;
  }
  function vaiA(b, tasto, x) {
    const dest = b.x;
    md.finishEdit();
    const it = bloccoDi(dest);
    if (!it) return;
    md.selId = it.id;
    const r = b.r,
      xx = Math.min(Math.max(x, r.left + 1), r.right - 1),
      punto = tasto === 'ArrowUp' ? { clientX: xx, clientY: r.bottom - 3 } : tasto === 'ArrowDown' ? { clientX: xx, clientY: r.top + 3 } : null;
    entra(it, tasto, punto);
  }
  // dentro un testo con la tastiera: il cursore nel punto, o all'inizio (→) o alla fine (←)
  function entra(it, tasto, punto = null) {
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

  Object.assign(md, { scriviQui, entra, tastoDestro, pressioneLunga, frecciaAlBordo, uniscoParagrafi, dividoParagrafo, offsetAtPoint, tieniTasti, ridaiTasti });
}
