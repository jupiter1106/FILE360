import { toast } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
/* Modifica PDF: barra degli strumenti come in Word, copia formato, tabelle e paragrafi, comandi sul testo, elenchi */
export function modificaBarra(md) {
  const keep = e => e.preventDefault(); // i pulsanti non tolgono il cursore dal testo
  const rbtn = (icn, title, fn, extra = {}) => h('button', { class: 'rb', title, 'aria-label': title, onmousedown: keep, onclick: fn, ...extra }, ic(icn, 17));
  const group = (label, ...kids) => h('div', { class: 'rg' }, h('div', { class: 'rg-row' }, ...kids), label ? h('div', { class: 'rg-l' }, label) : null);

  const modeBtn = (id, icn, label, title, extra = {}) => {
    const b = h(
      'button',
      { class: 'rb lbl', title, onmousedown: keep, onclick: () => md.setMode(id), dataset: { mode: id }, ...extra },
      ic(icn, 17),
      h('span', {}, label),
    );
    md.toolBtns[id] = b;
    return b;
  };

  const stepSize = d =>
    withSel(() =>
      mapRuns(r => {
        const cur = r.sz || 12;
        const i = md.SIZES.findIndex(s => s >= cur - 0.01);
        const n = d > 0 ? md.SIZES.find(s => s > cur + 0.01) || cur + 4 : [...md.SIZES].reverse().find(s => s < cur - 0.01) || Math.max(3, cur - 1);
        return { ...r, sz: n };
      }),
    );

  const togBtn = (icn, key, title) => (md.tog[key] = rbtn(icn, title, () => withSel(() => toggleProp(key))));
  const vaBtn = (icn, va, title) =>
    (md.tog['va_' + va] = rbtn(icn, title, () =>
      withSel(() => {
        const all = selRunsProps().every(p => p.va === va);
        setRunProp({ va: all ? null : va });
      }),
    ));

  const formatoQui = () => {
    const p = { ...(selRunsProps()[0] || md.defaultRun()) };
    delete p.t;
    const it = md.editing ? md.editing.it : md.selected();
    return {
      r: md.propsOf(p),
      al: it?.type === 'text' ? it.align || 'left' : null,
      lh: it?.type === 'text' ? it.lh : null,
      base: it?.type === 'text' ? md.maxSize(it.runs) : null,
    };
  };
  function applicaFormato(F) {
    if (!F) return;
    const r = F.r;
    setRunProp({
      f: r.f,
      sz: r.sz,
      b: !!r.b,
      i: !!r.i,
      u: !!r.u,
      s: !!r.s,
      c: r.c ?? null,
      hl: r.hl ?? null,
      va: r.va ?? null,
      ls: r.ls ?? null,
      fill: r.c ? null : (r.fill ?? null),
    });
    if (F.al)
      setPara(it => {
        it.align = F.al;
        if (F.al !== 'left' && !it.wrap) {
          it.wrap = true;
          it.w = Math.max(it.w || 0, 40);
        }
        if (F.lh && F.base) it.lh = Math.round((F.lh / F.base) * md.maxSize(it.runs) * 100) / 100;
      });
  }

  function fineFormato() {
    md.pennello = null;
    md.brushBtn.classList.remove('on');
    md.viewer.el.classList.remove('pennello');
  }
  const suPennello = e => {
    if (!md.pennello || md.rib.contains(e.target) || e.target.closest?.('.rpop,.modal')) return;
    setTimeout(() => {
      if (!md.pennello) return;
      if (md.editing && !md.editing.el.contains(e.target) && !md.viewer.el.contains(e.target)) return;
      if (!md.editing && md.selected()?.type !== 'text') return;
      withSel(() => applicaFormato(md.pennello));
      if (!md.pennello.fisso) fineFormato();
    }, 60);
  };

  // stili rapidi: dimensioni proporzionate al testo normale della pagina
  const corpoPagina = () => {
    const m = new Map();
    for (const b of md.pageData.get(md.viewer.page - 1)?.blocks || [])
      for (const r of b.runs)
        if (r.t?.trim()) {
          const k = Math.round((r.sz || 11) * 2) / 2;
          m.set(k, (m.get(k) || 0) + r.t.length);
        }
    return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
  };
  const r1 = x => Math.round(x * 2) / 2;

  const stile = nome =>
    withSel(() => {
      const st0 = md.STILI.find(x => x[0] === nome);
      if (st0) setRunProp(st0[1](corpoPagina()));
    });

  // tabelle come in Excel: Tab va alla cella dopo, Maiusc+Tab a quella prima (riga per riga)
  function cellaVicina(it, d) {
    const pi = md.viewer.page - 1,
      B = (md.pageData.get(pi)?.blocks || []).filter(b => b.kind === 'cell' && b.cell);
    const qui = B.find(b => b.key === it.blockKey);
    if (!qui) return null;
    const ord = B.slice().sort((a, b) => (Math.abs(a.cell.y0 - b.cell.y0) < 3 ? a.cell.x0 - b.cell.x0 : a.cell.y0 - b.cell.y0));
    const k = ord.indexOf(qui) + d;
    if (k < 0 || k >= ord.length) return null;
    const nb = ord[k];
    return md.items[pi].find(x => x.blockKey === nb.key && x.type === 'text') || md.convertBlock(pi, nb.key);
  }
  // le scorciatoie di Word (valgono mentre scrivi e con un testo selezionato)
  function scorciatoia(ev) {
    const k = ev.key.toLowerCase(),
      mod = ev.ctrlKey || ev.metaKey,
      code = ev.code || '';
    const fai = f => {
      ev.preventDefault();
      f();
      updateRibbon();
      return true;
    };
    if (ev.key === 'Escape' && md.pennello) return fai(fineFormato);
    if (mod && ev.shiftKey && code === 'KeyC')
      return fai(() => {
        md.formatoCopiato = formatoQui();
        toast('Formato copiato: seleziona il testo e premi Ctrl+Maiusc+V');
      });
    if (mod && ev.shiftKey && code === 'KeyV') return fai(() => withSel(() => applicaFormato(md.formatoCopiato || md.pennello)));
    if (mod && ev.shiftKey && code === 'KeyN') return fai(() => stile('Normale'));
    if (mod && ev.altKey && /^Digit[123]$/.test(code)) return fai(() => stile('Titolo ' + code.slice(5)));
    if (mod && !ev.shiftKey && !ev.altKey && ['e', 'l', 'r', 'j'].includes(k))
      return fai(() => md.alBtn[{ e: 'center', l: 'left', r: 'right', j: 'justify' }[k]].click());
    if (mod && (code === 'BracketRight' || (ev.shiftKey && (ev.key === '>' || code === 'Period')))) return fai(() => stepSize(1));
    if (mod && (code === 'BracketLeft' || (ev.shiftKey && (ev.key === '<' || code === 'Comma')))) return fai(() => stepSize(-1));
    if (mod && !ev.altKey && (ev.key === '=' || ev.key === '+' || code === 'Equal'))
      return fai(() => (ev.shiftKey || ev.key === '+' ? md.tog.va_sup : md.tog.va_sub).click());
    if (mod && code === 'Space') return fai(() => md.clearBtn.click());
    if (ev.shiftKey && ev.key === 'F3')
      return fai(() =>
        withSel(() =>
          transformText(t =>
            t === t.toLocaleUpperCase('it')
              ? t.toLocaleLowerCase('it')
              : t === t.toLocaleLowerCase('it')
                ? t.replace(/(^|[\s'’(“"-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('it'))
                : t.toLocaleUpperCase('it'),
          ),
        ),
      );
    if (mod && ev.shiftKey && code === 'KeyL') return fai(() => setPara(it => toggleList(it, 'bullet')));
    if (mod && !ev.shiftKey && ['Digit1', 'Digit2', 'Digit5'].includes(code) && !ev.altKey)
      return fai(() =>
        setPara(it => {
          it.lh = Math.round({ Digit1: 1, Digit2: 2, Digit5: 1.5 }[code] * 1.17 * md.maxSize(it.runs) * 100) / 100;
        }),
      );
    if (mod && code === 'KeyM') return fai(() => indent(ev.shiftKey ? -1 : 1));
    if (mod && k === 'h') return fai(() => md.findReplace());
    return false;
  }

  const alignBtn = (icn, al, title) =>
    (md.alBtn[al] = rbtn(icn, title, () =>
      setPara(it => {
        it.align = al;
        if (!it.wrap) {
          it.wrap = true;
          it.w = Math.max(it.w || 0, 40);
        }
      }),
    ));

  const listBtn = (icn, kind, title) => rbtn(icn, title, () => setPara(it => toggleList(it, kind)));
  const indent = d =>
    setPara(it => {
      const dx = d * 18;
      it.x += dx;
      if (it.wrap) it.w = Math.max(20, it.w - dx);
    });

  const closePop = () => {
    md.pop?.remove();
    md.pop = null;
    document.removeEventListener('pointerdown', outPop, true);
  };
  const outPop = e => {
    if (md.pop && !md.pop.contains(e.target)) closePop();
  };
  function openPop(anchor, content) {
    closePop();
    md.pop = h('div', { class: 'rpop', onmousedown: keep }, content);
    document.body.append(md.pop);
    const r = anchor.getBoundingClientRect();
    md.pop.style.left = Math.max(8, Math.min(innerWidth - md.pop.offsetWidth - 8, r.left)) + 'px';
    // sotto il pulsante, o sopra quando sotto non ci sta (la barra sopra la tastiera del telefono)
    const vv = window.visualViewport,
      alto = md.pop.offsetHeight,
      fondo = vv ? vv.offsetTop + vv.height : innerHeight;
    md.pop.style.top = (r.bottom + 6 + alto > fondo && r.top - 6 - alto > 0 ? r.top - 6 - alto : r.bottom + 6) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', outPop, true), 0);
  }
  function palette(anchor, cols, pick, autoLabel, auto) {
    openPop(anchor, [
      h(
        'div',
        { class: 'rpal' },
        cols.map(c =>
          h('button', {
            class: 'sw',
            style: { background: c },
            title: c,
            onmousedown: keep,
            onclick: () => {
              closePop();
              pick(c);
            },
          }),
        ),
      ),
      h(
        'div',
        { class: 'row', style: { marginTop: '8px', gap: '6px' } },
        h('input', {
          type: 'color',
          value: '#1D4ED8',
          onchange: e => {
            closePop();
            pick(e.target.value);
          },
        }),
        autoLabel
          ? h(
              'button',
              {
                class: 'btn sm',
                onmousedown: keep,
                onclick: () => {
                  closePop();
                  auto();
                },
              },
              autoLabel,
            )
          : null,
      ),
    ]);
  }
  function menu(anchor, list) {
    openPop(
      anchor,
      h(
        'div',
        { class: 'rmenu' },
        list.map(([l, fn]) =>
          h(
            'button',
            {
              onmousedown: keep,
              onclick: () => {
                closePop();
                fn();
              },
            },
            l,
          ),
        ),
      ),
    );
  }
  function symbolMenu(anchor) {
    openPop(
      anchor,
      h(
        'div',
        { class: 'rsym' },
        md.SYMBOLS.map(s =>
          h(
            'button',
            {
              onmousedown: keep,
              onclick: () => {
                closePop();
                insertText(s);
              },
            },
            s,
          ),
        ),
      ),
    );
  }
  function tableMenu(anchor) {
    const grid = h('div', { class: 'rtab' }),
      lbl = h('div', { class: 'muted small' }, 'Scegli righe e colonne');
    for (let r = 1; r <= 8; r++)
      for (let c = 1; c <= 8; c++)
        grid.append(
          h('i', {
            dataset: { r, c },
            onmouseenter: () => {
              grid.querySelectorAll('i').forEach(x => x.classList.toggle('on', +x.dataset.r <= r && +x.dataset.c <= c));
              lbl.textContent = `${r} × ${c}`;
            },
            onclick: () => {
              closePop();
              md.addTable(r, c);
            },
          }),
        );
    openPop(anchor, [grid, lbl]);
  }

  const textNodes = el => {
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const a = [];
    while (tw.nextNode()) a.push(tw.currentNode);
    return a;
  };
  function selOffsets(el) {
    const sel = getSelection();
    if (!sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
    const off = (node, o) => {
      let n = 0;
      for (const t of textNodes(el)) {
        if (t === node) return n + o;
        n += t.nodeValue.length;
      }
      if (node.nodeType === 1) {
        let k = 0;
        const kids = node.childNodes;
        for (const t of textNodes(el)) {
          if (kids[o] && (kids[o] === t || kids[o].contains(t))) return k;
          k += t.nodeValue.length;
        }
        return k;
      }
      return n;
    };
    return [off(r.startContainer, r.startOffset), off(r.endContainer, r.endOffset)];
  }
  function setOffsets(el, a, b) {
    const pos = n => {
      let k = 0;
      const ts = textNodes(el);
      for (const t of ts) {
        if (n <= k + t.nodeValue.length) return [t, n - k];
        k += t.nodeValue.length;
      }
      const t = ts[ts.length - 1];
      return t ? [t, t.nodeValue.length] : [el, 0];
    };
    const [sn, so] = pos(a),
      [en, eo] = pos(b);
    const r = document.createRange();
    r.setStart(sn, so);
    r.setEnd(en, eo);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function onSelChange() {
    if (!md.editing) return;
    const o = selOffsets(md.editing.el);
    if (o) {
      md.savedSel = o;
      updateRibbon();
    }
  }
  // applica un comando: al testo selezionato (o alla parola sotto il cursore) se si sta scrivendo,
  // a tutto l'elemento se è selezionato, alle impostazioni del testo nuovo altrimenti
  function withSel(fn) {
    if (md.editing) {
      md.editing.el.focus();
      if (md.savedSel) setOffsets(md.editing.el, md.savedSel[0], md.savedSel[1]);
    }
    fn();
    updateRibbon();
  }
  function selRange() {
    const el = md.editing.el,
      txt = textNodes(el)
        .map(t => t.nodeValue)
        .join('');
    let [a, b] = selOffsets(el) || md.savedSel || [0, 0];
    if (a > b) [a, b] = [b, a];
    if (a === b && md.editing.it.kind === 'box' && !md.editing.it.srcs?.length && txt.length) return [0, txt.length]; // casella aggiunta: senza selezione cambia tutta
    if (a === b) {
      // nessuna selezione: la parola sotto il cursore (come Word)
      let s = a,
        e = b;
      while (s > 0 && /[\p{L}\p{N}'’\-]/u.test(txt[s - 1])) s--;
      while (e < txt.length && /[\p{L}\p{N}'’\-]/u.test(txt[e])) e++;
      if (s === e) return null;
      a = s;
      b = e;
    }
    return [a, b];
  }
  // esplode i nodi di testo agli estremi e restituisce gli span (uno per pezzo) che coprono [a, b)
  function spansIn(el, a, b) {
    for (const sp of [...el.querySelectorAll('[data-p]')]) {
      // un nodo di testo per span
      const kids = [...sp.childNodes];
      if (kids.length > 1) {
        for (const k of kids) {
          const n = h('span', { class: 'rn' });
          n.dataset.p = sp.dataset.p;
          n.setAttribute('style', sp.getAttribute('style') || '');
          n.append(k.nodeType === 3 ? k : document.createTextNode(k.textContent));
          sp.before(n);
        }
        sp.remove();
      }
    }
    for (const t of textNodes(el))
      if (!t.parentElement.closest('[data-p]')) {
        const n = md.runSpan({ ...(md.editing?.it.def || md.defaultRun()), t: '' }, md.viewer.cur);
        t.before(n);
        n.firstChild.replaceWith(t);
      }
    let k = 0;
    const out = [];
    for (const t of textNodes(el)) {
      const len = t.nodeValue.length,
        s = k,
        e = k + len;
      k = e;
      if (e <= a || s >= b) continue;
      let node = t;
      if (a > s) {
        node = node.splitText(a - s);
      }
      const cut = Math.min(b, e) - Math.max(a, s);
      if (cut < node.nodeValue.length) node.splitText(cut);
      const sp = node.parentElement.closest('[data-p]');
      if (sp.childNodes.length > 1) {
        const parts = [...sp.childNodes];
        for (const p of parts) {
          const n = h('span', { class: 'rn' });
          n.dataset.p = sp.dataset.p;
          n.setAttribute('style', sp.getAttribute('style') || '');
          n.append(p);
          sp.before(n);
          if (p === node) out.push(n);
        }
        sp.remove();
      } else out.push(sp);
    }
    return out;
  }
  function normalizeEl(el) {
    for (const sp of [...el.querySelectorAll('[data-p]')]) {
      const n = sp.nextSibling;
      if (n && n.nodeType === 1 && n.dataset?.p === sp.dataset.p) {
        n.prepend(...sp.childNodes);
        sp.remove();
      }
    }
    for (const sp of [...el.querySelectorAll('[data-p]')]) sp.normalize();
  }
  function selRunsProps() {
    if (md.editing) {
      const rg = selRange();
      if (!rg) {
        const sp = caretSpan();
        return [sp ? JSON.parse(sp.dataset.p) : md.editing.it.def || md.defaultRun()];
      }
      const out = [];
      let k = 0;
      for (const t of textNodes(md.editing.el)) {
        const s = k,
          e = k + t.nodeValue.length;
        k = e;
        if (e > rg[0] && s < rg[1] && t.nodeValue.trim()) out.push(JSON.parse(t.parentElement.closest('[data-p]')?.dataset.p || '{}'));
      }
      return out.length ? out : [md.editing.it.def || md.defaultRun()];
    }
    const it = md.selected();
    if (it && it.type === 'text') return it.runs.filter(r => r.t.trim()).length ? it.runs.filter(r => r.t.trim()) : [it.def || md.defaultRun()];
    return [md.defaultRun()];
  }
  function caretSpan() {
    const sel = getSelection();
    if (!sel.rangeCount || !md.editing) return null;
    let n = sel.getRangeAt(0).startContainer;
    if (n.nodeType === 3) n = n.parentElement;
    return n?.closest?.('[data-p]') || null;
  }
  function mapRuns(fn) {
    if (md.editing) {
      const rg = selRange();
      if (!rg) {
        // casella vuota: vale per quello che si scriverà
        md.editing.it.def = fn({ ...(md.editing.it.def || md.defaultRun()), t: '' });
        delete md.editing.it.def.t;
        const sp = md.editing.el.querySelector('[data-p]');
        if (sp && !md.editing.el.textContent) {
          sp.dataset.p = JSON.stringify(md.propsOf(md.editing.it.def));
          Object.assign(sp.style, md.runCss(md.editing.it.def, md.viewer.cur));
        }
        return;
      }
      const sps = spansIn(md.editing.el, rg[0], rg[1]);
      for (const sp of sps) {
        const p = fn({ ...JSON.parse(sp.dataset.p), t: '' });
        sp.dataset.p = JSON.stringify(md.propsOf(p));
        sp.removeAttribute('style');
        Object.assign(sp.style, md.runCss(p, md.viewer.cur));
      }
      normalizeEl(md.editing.el);
      setOffsets(md.editing.el, rg[0], rg[1]);
      md.savedSel = rg;
      return;
    }
    const it = md.selected();
    if (it && it.type === 'text') {
      it.runs = it.runs.map(r => ({ ...fn({ ...r }), t: r.t }));
      if (it.def) {
        const d = fn({ ...it.def });
        delete d.t;
        it.def = d;
      }
      md.relayout(it);
      md.rememberStyle(it);
      md.commit();
      md.render();
      return;
    }
    const d = fn(md.defaultRun());
    Object.assign(md.st, { f: d.f, sz: d.sz, b: !!d.b, i: !!d.i, u: !!d.u, s: !!d.s });
    if (d.c) md.colors.text = d.c;
  }
  function setRunProp(props, fontChange) {
    mapRuns(r => {
      const o = { ...r, ...props };
      if (fontChange) {
        const F = md.FONTS.get(props.f);
        if (F?.kind === 'doc') {
          o.b = F.bold;
          o.i = F.italic;
        }
      }
      for (const k of Object.keys(props)) if (props[k] == null) delete o[k];
      return o;
    });
  }
  function toggleProp(key) {
    const all = selRunsProps().every(p => !!p[key]);
    setRunProp({ [key]: !all });
  }
  function transformText(fn) {
    if (!md.editing) {
      const it = md.selected();
      if (it?.type === 'text') {
        it.runs = it.runs.map(r => ({ ...r, t: fn(r.t) }));
        md.relayout(it);
        md.commit();
        md.render();
      }
      return;
    }
    const rg = selRange();
    if (!rg) return;
    const sps = spansIn(md.editing.el, rg[0], rg[1]);
    const whole = sps.map(s => s.textContent).join(''),
      out = fn(whole);
    let k = 0;
    for (const s of sps) {
      const n = s.textContent.length;
      s.firstChild.nodeValue = out.slice(k, k + n);
      k += n;
    }
    normalizeEl(md.editing.el);
    setOffsets(md.editing.el, rg[0], rg[1]);
  }
  function insertText(s) {
    if (!md.editing) {
      toast('Clicca prima nel testo, nel punto dove inserire', 'error');
      return;
    }
    withSel(() => document.execCommand('insertText', false, s));
  }
  function setPara(fn) {
    const it = md.editing ? md.editing.it : md.selected();
    if (!it || it.type !== 'text') {
      if (fn.length) {
        const tmp = { align: md.st.align };
        try {
          fn(tmp);
        } catch {}
        md.st.align = tmp.align || md.st.align;
      }
      updateRibbon();
      return;
    }
    if (md.editing) it.runs = md.readRuns(md.editing.el, it.def);
    fn(it);
    if (md.editing) {
      const o = selOffsets(md.editing.el) || md.savedSel;
      const nel = md.richEl(it, md.viewer.cur);
      md.editing.el.replaceChildren(...nel.childNodes);
      Object.assign(md.editing.el.style, {
        left: nel.style.left,
        top: nel.style.top,
        width: nel.style.width,
        whiteSpace: nel.style.whiteSpace,
        lineHeight: nel.style.lineHeight,
        textAlign: nel.style.textAlign,
        textIndent: nel.style.textIndent,
        overflowWrap: nel.style.overflowWrap,
      });
      md.editing.el.focus();
      if (o) setOffsets(md.editing.el, Math.min(o[0], md.textOf(it.runs).length), Math.min(o[1], md.textOf(it.runs).length));
    } else {
      md.relayout(it);
      md.commit();
      md.render();
    }
    updateRibbon();
  }
  // elenchi: un segno all'inizio di ogni riga (dopo ogni a capo)
  function toggleList(it, kind) {
    const txt = md.textOf(it.runs);
    const lines = txt.split('\n');
    const has = lines.every(l => !l.trim() || (kind === 'bullet' ? /^• /.test(l) : /^\d+\. /.test(l)));
    let n = 0;
    const out = lines
      .map(l => {
        const bare = l.replace(/^(• |\d+\. )/, '');
        if (has || !bare.trim()) return bare;
        n++;
        return (kind === 'bullet' ? '• ' : n + '. ') + bare;
      })
      .join('\n');
    it.runs = respliceRuns(it.runs, txt, out);
  }
  // riporta gli stili sul testo cambiato: i caratteri rimasti tengono il loro stile, quelli nuovi prendono quello del vicino
  function diffMap(A, B) {
    const n = A.length,
      m = B.length,
      max = n + m,
      off = max + 1;
    const out = new Int32Array(m).fill(-1);
    const v = new Int32Array(2 * max + 3),
      trace = [];
    let done = false;
    for (let d = 0; d <= max && !done; d++) {
      if (d > 600) return null;
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[k - 1 + off] < v[k + 1 + off]) ? v[k + 1 + off] : v[k - 1 + off] + 1;
        let y = x - k;
        while (x < n && y < m && A[x] === B[y]) {
          x++;
          y++;
        }
        v[k + off] = x;
        if (x >= n && y >= m) {
          done = true;
          break;
        }
      }
    }
    let x = n,
      y = m;
    for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) {
      const V = trace[d],
        k = x - y;
      const pk = k === -d || (k !== d && V[k - 1 + off] < V[k + 1 + off]) ? k + 1 : k - 1;
      const px = V[pk + off],
        py = px - pk;
      while (x > px && y > py) {
        x--;
        y--;
        out[y] = x;
      }
      if (d > 0) {
        x = px;
        y = py;
      }
    }
    return out;
  }
  function respliceRuns(runs, before, after) {
    const chars = [];
    for (const r of runs) for (const ch of r.t) chars.push(r);
    const fallback = runs[0] || { ...md.defaultRun() };
    let src = diffMap(before, after);
    if (!src) {
      // troppe differenze: prefisso e suffisso comuni
      src = new Int32Array(after.length).fill(-1);
      let p = 0;
      while (p < before.length && p < after.length && before[p] === after[p]) {
        src[p] = p;
        p++;
      }
      let s = 0;
      while (s < before.length - p && s < after.length - p && before[before.length - 1 - s] === after[after.length - 1 - s]) {
        src[after.length - 1 - s] = before.length - 1 - s;
        s++;
      }
    }
    const styleOf = new Array(after.length);
    let last = null;
    for (let j = 0; j < after.length; j++) {
      if (src[j] >= 0) last = chars[src[j]];
      styleOf[j] = src[j] >= 0 ? chars[src[j]] : last;
    }
    let next = null;
    for (let j = after.length - 1; j >= 0; j--) {
      if (src[j] >= 0) next = chars[src[j]];
      if (!styleOf[j]) styleOf[j] = next || fallback;
    }
    const out = [];
    for (let j = 0; j < after.length; j++) {
      const r = styleOf[j],
        l = out[out.length - 1];
      if (l && l._r === r) l.t += after[j];
      else out.push({ ...md.propsOf(r), t: after[j], _r: r });
    }
    out.forEach(r => delete r._r);
    return out;
  }
  function updateRibbon() {
    const ps = selRunsProps(),
      p = ps[0] || {};
    const it = md.editing ? md.editing.it : md.selected();
    const fonts = pageFontsList(md.viewer.page - 1);
    const cur = p.f || md.st.f;
    const opts = [];
    if (fonts.length)
      opts.push(
        h(
          'optgroup',
          { label: 'Font del documento' },
          fonts.map(F => h('option', { value: F.id }, F.label)),
        ),
      );
    opts.push(
      h(
        'optgroup',
        { label: 'Caratteri standard' },
        [...md.FONTS.values()].filter(F => F.kind === 'std').map(F => h('option', { value: F.id }, F.label)),
      ),
    );
    if (!fonts.some(F => F.id === cur) && md.FONTS.get(cur)?.kind === 'doc') opts.unshift(h('option', { value: cur }, md.FONTS.get(cur).label));
    md.fontSel.replaceChildren(...opts);
    md.fontSel.value = cur;
    const sizes = [...new Set(ps.map(x => Math.round((x.sz || md.st.sz) * 10) / 10))];
    if (document.activeElement !== md.sizeIn) md.sizeIn.value = sizes.length === 1 ? String(sizes[0]).replace('.', ',') : '';
    for (const k of ['b', 'i', 'u', 's'])
      md.tog[k].classList.toggle(
        'on',
        ps.every(x => !!x[k]),
      );
    md.tog.va_sup.classList.toggle(
      'on',
      ps.every(x => x.va === 'sup'),
    );
    md.tog.va_sub.classList.toggle(
      'on',
      ps.every(x => x.va === 'sub'),
    );
    const al = it?.type === 'text' ? it.align || 'left' : md.st.align;
    for (const [k, b] of Object.entries(md.alBtn)) b.classList.toggle('on', k === al);
    md.undoBtn.disabled = !md.editing && !md.storia.passi;
    md.resetAllBtn.disabled = !md.editing && !md.storia.modificato;
    md.redoBtn.disabled = !md.editing && !md.storia.avanti;
    md.schedaInUso();
  }
  function pageFontsList(pi) {
    const used = new Set();
    for (const b of md.pageData.get(pi)?.blocks || []) for (const r of b.runs) used.add(r.f);
    return [...used].map(id => md.FONTS.get(id)).filter(F => F && F.kind === 'doc');
  }

  Object.assign(md, {
    keep,
    rbtn,
    group,
    modeBtn,
    stepSize,
    togBtn,
    vaBtn,
    formatoQui,
    fineFormato,
    suPennello,
    corpoPagina,
    r1,
    stile,
    cellaVicina,
    scorciatoia,
    alignBtn,
    listBtn,
    indent,
    closePop,
    openPop,
    palette,
    menu,
    symbolMenu,
    tableMenu,
    textNodes,
    selOffsets,
    setOffsets,
    onSelChange,
    withSel,
    selRunsProps,
    mapRuns,
    setRunProp,
    toggleProp,
    transformText,
    insertText,
    setPara,
    respliceRuns,
    updateRibbon,
  });
}
