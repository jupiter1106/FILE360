import { FONT_CSS, baselineFor, toolBtn } from '../attrezzi-pdf.js';
import { clamp, loadImage, toast } from '../avvio.js';
import { FillKit } from '../fillkit.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { FormDetect } from '../form-detect.js';
/* Compila moduli: campi eliminati, barra, sovrapposizione, caselle che si escludono, oggetti liberi, mouse e dito, modalità Campi */
export function compilaPagina(cm) {
  const snap = () => {
    if (!cm.fissato) {
      cm.fissato = true;
      cm.storia.fissa();
    }
    cm.storia.prima();
  };

  const labelOf = f => f.label || f.near || f.name || '';
  const semOfF = f => {
    if (f._sem !== undefined) return f._sem;
    let s = null;
    for (const l of [f.label, f.near, f.name]) if (l && (s = FillKit.semOf(l, f))) break;
    if (!s && f.fmt) s = FillKit.semOf('', f);
    return (f._sem = s);
  };
  const keyOf = (f, ctx) => {
    for (const l of [f.label, f.near, cm.GENERIC.test(f.name) ? '' : f.name]) {
      if (!l) continue;
      const k = FillKit.profileKey(l, ctx);
      if (k) return k;
    }
    return null;
  };
  const isText = f => f.type === 'text' || f.type === 'multi' || f.type === 'comb';

  /* ---------- valori: formati, controlli, calcoli ---------- */
  const decSep = f => (f.fmt?.sep === 2 || f.fmt?.sep === 3 ? ',' : '.');
  const editText = f => {
    const v = f.value ?? '';
    if ((f.fmt?.kind === 'num' || f.fmt?.kind === 'pct') && v !== '' && isFinite(+v))
      return String(f.fmt.kind === 'pct' ? +(+v * 100).toFixed(10) : +v).replace('.', decSep(f));
    return v;
  };
  const formatted = f => {
    const v = f.value ?? '',
      fm = f.fmt;
    if (!fm || v === '') return v;
    if (fm.kind === 'num' && isFinite(+v)) {
      const n = +v;
      let s = FillKit.fmtNum(n, fm.dec, fm.sep);
      if (fm.cur) s = fm.pre ? fm.cur + s : s + fm.cur;
      return n < 0 && +n.toFixed(fm.dec) !== 0 ? (fm.neg >= 2 ? `(${s})` : '-' + s) : s;
    }
    if (fm.kind === 'pct' && isFinite(+v)) return FillKit.fmtNum(+v * 100, fm.dec, fm.sep) + '%';
    return v;
  };
  const shown = f => (f.focused ? editText(f) : formatted(f));
  const sameField = f => cm.fields.filter(o => o === f || (f.ex && o.ex && o.ex.name === f.ex.name && !isRemoved(o)));
  function setVal(f, v, skipEl) {
    for (const o of sameField(f)) {
      o.value = v;
      if (o !== skipEl) updateEl(o);
    }
  }
  function liveNorm(f, v) {
    const sem = semOfF(f);
    if (f.fmt?.kind === 'num' || f.fmt?.kind === 'pct') v = v.replace(/[^\d.,\-+ ()€$%]/g, '');
    if (
      sem === 'cf' ||
      sem === 'iban' ||
      (sem === 'prov' && v.length <= 3) ||
      (f.type === 'comb' && /^[a-z0-9 ]*$/i.test(v) && (sem === 'cf' || sem === 'piva'))
    )
      v = v.toUpperCase();
    if (f.type === 'comb' && (sem === 'cf' || sem === 'iban' || sem === 'cap' || sem === 'piva')) v = v.replace(/\s+/g, '');
    return v;
  }
  function commit(f) {
    const sem = semOfF(f);
    let v = String(f.value ?? '');
    if (f.type !== 'multi') v = v.trim();
    if ((f.fmt?.kind === 'num' || f.fmt?.kind === 'pct') && v !== '') {
      let n = FillKit.parseNum(v.replace('%', ''), f.fmt.sep);
      if (isFinite(n)) {
        if (f.fmt.kind === 'pct') n /= 100;
        v = String(+n.toFixed(10));
      }
    } else if ((f.fmt?.kind === 'date' || sem === 'date') && /\d/.test(v)) {
      const fmt = f.fmt?.kind === 'date' ? f.fmt.f : null;
      const dt = FillKit.parseDate(v, !!fmt && /^m/.test(fmt));
      if (dt)
        v = FillKit.fmtDate(dt, fmt || (f.type === 'comb' && f.maxLen === 8 ? 'ddmmyyyy' : f.type === 'comb' && f.maxLen === 6 ? 'ddmmyy' : 'dd/mm/yyyy'));
    }
    v = FillKit.normalize(sem, v, f);
    if (f.maxLen && isText(f)) v = v.slice(0, f.maxLen);
    setVal(f, v);
    let err = FillKit.check(sem, v, f);
    if (!err && f.range && v !== '' && isFinite(+v)) {
      if (f.range.gt != null && +v < f.range.gt) err = `Il valore minimo è ${f.range.gt}`;
      if (f.range.lt != null && +v > f.range.lt) err = `Il valore massimo è ${f.range.lt}`;
    }
    for (const o of sameField(f)) o.err = err;
    recalc();
    updateEl(f);
    cm.updateCount();
    cm.listRow(f);
  }
  function recalc() {
    const calcs = cm.fields.filter(f => f.calc && !isRemoved(f)).sort((a, b) => (a.co < 0 ? 1e9 : a.co) - (b.co < 0 ? 1e9 : b.co));
    if (!calcs.length) return;
    for (let pass = 0; pass < 3; pass++)
      for (const c of calcs) {
        const seen = new Set(),
          vals = [];
        let any = false;
        for (const n of c.calc.names)
          for (const o of cm.fields) {
            if (
              isRemoved(o) ||
              o.name === c.name ||
              !(o.name === n || o.name.startsWith(n + '.')) ||
              seen.has(o.name) ||
              o.type === 'radio' ||
              o.type === 'check'
            )
              continue;
            seen.add(o.name);
            const x = o.fmt ? +o.value : FillKit.parseNum(o.value, 2);
            if (o.value !== '' && o.value != null) any = true;
            vals.push(o.value !== '' && isFinite(x) ? x : 0);
          }
        let r = '';
        if (vals.length && any) {
          const op = c.calc.op;
          r =
            op === 'PRD'
              ? vals.reduce((a, b) => a * b, 1)
              : op === 'AVG'
                ? vals.reduce((a, b) => a + b, 0) / vals.length
                : op === 'MIN'
                  ? Math.min(...vals)
                  : op === 'MAX'
                    ? Math.max(...vals)
                    : vals.reduce((a, b) => a + b, 0);
          r = String(+r.toFixed(10));
        }
        if (r !== c.value) {
          setVal(c, r);
          cm.listRow(c);
        }
      }
  }
  const filled = f => (f.type === 'check' ? !!f.value : String(f.value ?? '').trim() !== '');
  const fieldState = f => (f.ro ? 'ro' : f.calc ? (filled(f) ? 'calc' : 'empty') : f.err ? 'err' : filled(f) ? 'ok' : f.req ? 'req' : 'empty');

  const mkType = (t, icon, label, title) =>
    (cm.typeBtns[t] = toolBtn(icon, label, title, () => {
      cm.st.newType = t;
      Object.entries(cm.typeBtns).forEach(([k, b]) => b.classList.toggle('on', k === t));
    }));

  const mkTool = (t, icon, label, title) => (cm.fillBtns[t] = toolBtn(icon, label, title, () => setTool(cm.st.tool === t ? null : t)));
  function setTool(t) {
    cm.st.tool = t;
    Object.entries(cm.fillBtns).forEach(([k, b]) => b.classList.toggle('on', k === t));
    cm.viewer.overlay.dataset.ftool = t || '';
  }

  // i due passi del lavoro, sempre visibili: 1 controlla i campi trovati, 2 compila (il 3, scarica, è il pulsante principale)
  const drawMode = () =>
    cm.modeSeg.replaceChildren(
      ...[
        ['edit', '1', 'Controlla i campi'],
        ['fill', '2', 'Compila'],
      ].map(([v, n, l]) =>
        h(
          'button',
          {
            class: 'step-b' + (cm.st.mode === v ? ' on' : ''),
            title: v === 'fill' ? 'Scrivi nei campi del modulo' : 'Aggiungi, togli o correggi gli spazi da compilare',
            onclick: () => setMode(v),
          },
          h('b', { class: 'step-n' }, n),
          h('span', { class: 'step-l' }, l),
        ),
      ),
    );

  function setMode(m) {
    if (document.activeElement?.closest?.('.v-overlay')) document.activeElement.blur();
    cm.closeSheet();
    cm.st.mode = m;
    cm.st.sel = null;
    cm.st.osel = null;
    drawMode();
    cm.toolsBox.replaceChildren(m === 'edit' ? cm.editTools : cm.fillTools);
    setTool(m === 'fill' ? cm.st.tool : null);
    cm.drawSide();
    cm.viewer.refresh();
    cm.updateRun();
    if (IS_TOUCH) {
      const fm = m === 'fill' ? 'width' : 'page';
      if (cm.viewer.fitMode !== fm) {
        cm.viewer.fitMode = fm;
        cm.viewer.zoom = null;
        cm.viewer.render();
      }
    }
  }

  /* ---------- overlay ---------- */
  const isRemoved = f => f.ex && cm.removed.includes(f.ex.name);
  const pageFields = pi => cm.fields.filter(f => f.page === pi && !isRemoved(f));
  const rowSort = (a, b) => a.page - b.page || (Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.5 ? a.x - b.x : a.y - b.y);
  const ordered = () => cm.fields.filter(f => !isRemoved(f)).sort(rowSort);
  function draw(pi, ov, z) {
    ov.dataset.tool = cm.st.mode === 'edit' ? 'fields' : 'fill';
    const list = pageFields(pi).sort(rowSort);
    if (cm.st.mode === 'edit') {
      ov.replaceChildren(
        ...list.map(f =>
          h(
            'div',
            {
              class: `ff ff-${f.type}${f.ex ? ' ff-ex' : ''}${cm.st.sel === f.id ? ' sel' : ''}${f.w * z < 34 ? ' tiny' : ''}`,
              dataset: { id: f.id, kind: f.kind || '' },
              style: { left: f.x * z + 'px', top: f.y * z + 'px', width: f.w * z + 'px', height: f.h * z + 'px', '--n': f.type === 'comb' ? f.maxLen || 1 : 1 },
            },
            h('span', { class: 'ff-n' }, f.name || '—', f.req ? ' *' : ''),
            f.type !== 'check' && filled(f)
              ? h('span', { class: 'ff-v' }, formatted(f))
              : f.type === 'check' && f.value
                ? h('span', { class: 'ff-v' }, '✓')
                : null,
            f.ex ? null : h('i', { class: 'ff-h', dataset: { h: f.id } }),
          ),
        ),
      );
    } else {
      ov.replaceChildren(...list.map(f => fillInput(f, z)), ...cm.objs.filter(o => o.page === pi).map(o => objEl(o, z)));
      const s = cm.objs.find(o => o.id === cm.st.osel && o.page === pi);
      if (s) ov.append(objBar(s, z));
    }
  }
  const elOf = f => cm.viewer.overlay.querySelector(`[data-fid="${f.id}"]`);
  const cssColor = c => (c ? `rgb(${c.map(v => Math.round(clamp(v, 0, 1) * 255)).join(',')})` : '#111');
  const tipOf = f => [labelOf(f), f.req ? 'obbligatorio' : '', f.calc ? 'calcolato automaticamente' : '', f.err || ''].filter(Boolean).join(' · ');
  function styleText(f, el, z) {
    const L = FillKit.layout(f, f.type === 'comb' ? f.value : el.value);
    const fam = f.font?.fam || 'helv',
      css = FONT_CSS[fam],
      s = L.size;
    Object.assign(el.style, {
      fontFamily: css,
      fontWeight: f.font?.bold ? '700' : '400',
      fontStyle: f.font?.italic ? 'italic' : 'normal',
      fontSize: s * z + 'px',
      color: cssColor(f.color),
    });
    if (f.type === 'comb') return L;
    el.style.paddingLeft = el.style.paddingRight = L.b * z + 'px';
    if (f.type === 'multi') {
      const bl = baselineFor(css, L.lh / s);
      Object.assign(el.style, { lineHeight: L.lh * z + 'px', paddingTop: Math.max(0, L.b + L.lh - bl * s) * z + 'px' });
    } else {
      const asc = FillKit.ASC(L.font),
        baseTop = f.h - (L.b + (L.bh - asc * s) / 2),
        bl = baselineFor(css, 1.2);
      Object.assign(el.style, { lineHeight: 1.2 * s * z + 'px', paddingTop: Math.max(0, baseTop - bl * s) * z + 'px' });
    }
    return L;
  }
  function drawComb(f, wrap, z) {
    const L = styleText(f, wrap, z);
    const css = FONT_CSS[f.font?.fam || 'helv'],
      s = L.size,
      asc = FillKit.ASC(L.font),
      bl = baselineFor(css, 1);
    const top = (f.h - (L.b + (L.bh - asc * s) / 2) - bl * s) * z;
    const cells = wrap.querySelector('.comb-cells');
    const chars = [...L.t];
    const focused = wrap.classList.contains('focus');
    cells.replaceChildren(
      ...chars.map((ch, i) => {
        const w = L.font.widthOfTextAtSize(ch, s);
        return h('span', { style: { left: (L.b + L.cell * i + L.cell / 2 - w / 2) * z + 'px', top: top + 'px', lineHeight: '1' } }, ch);
      }),
      ...(focused && chars.length < (f.maxLen || 1)
        ? [h('i', { class: 'comb-cur', style: { left: (L.b + L.cell * chars.length) * z + 'px', width: L.cell * z + 'px' } })]
        : []),
    );
  }
  function updateEl(f) {
    const el = elOf(f);
    if (!el) return;
    const z = cm.viewer.cur;
    el.title = tipOf(f);
    el.classList.toggle('bad', !!f.err);
    el.classList.toggle('need', !!f.req && !filled(f));
    if (f.type === 'check') {
      el.classList.toggle('on', !!f.value);
      el.setAttribute('aria-pressed', String(!!f.value));
      return;
    }
    if (f.type === 'radio') {
      el.classList.toggle('on', f.value === f.opt);
      return;
    }
    if (f.type === 'select') {
      el.value = f.value ?? '';
      return;
    }
    if (f.type === 'comb') {
      const inp = el.querySelector('input');
      if (document.activeElement !== inp) inp.value = f.value ?? '';
      drawComb(f, el, z);
      return;
    }
    if (document.activeElement !== el) el.value = shown(f);
    styleText(f, el, z);
  }
  function fillInput(f, z) {
    const base = { left: f.x * z + 'px', top: f.y * z + 'px', width: f.w * z + 'px', height: f.h * z + 'px' };
    if (f.mkBg) base.backgroundColor = cssColor(f.mkBg);
    if (f.mkB && f.bw) base['--bd'] = `inset 0 0 0 ${Math.max(1, f.bw * z)}px ${cssColor(f.mkB)}`;
    const cls = 'fi' + (f.err ? ' bad' : '') + (f.req && !filled(f) ? ' need' : '') + (f.calc ? ' calc' : '');
    const lab = labelOf(f);
    if (f.type === 'check') {
      const b = h(
        'button',
        {
          class: cls + ' fc' + (f.value ? ' on' : ''),
          dataset: { fid: f.id },
          style: base,
          disabled: f.ro,
          title: tipOf(f),
          'aria-label': lab,
          'aria-pressed': String(!!f.value),
          onclick: () => {
            snap();
            checkSet(f, !f.value);
            b.setAttribute('aria-pressed', String(!!f.value));
            cm.updateCount();
          },
        },
        ic('check', Math.max(8, Math.min(f.w, f.h) * z * 0.9), 3),
      );
      return b;
    }
    if (f.type === 'radio') {
      return h(
        'button',
        {
          class: cls + ' fc fr' + (f.value === f.opt ? ' on' : ''),
          dataset: { fid: f.id },
          style: base,
          disabled: f.ro,
          title: `${lab}: ${f.opt}`,
          'aria-label': `${lab}: ${f.opt}`,
          onclick: () => {
            snap();
            const v = f.value === f.opt ? '' : f.opt;
            cm.fields
              .filter(o => o.type === 'radio' && o.name === f.name)
              .forEach(o => {
                o.value = v;
                updateEl(o);
              });
            cm.updateCount();
            cm.listRow(f);
          },
        },
        h('span', { class: 'dot' }),
      );
    }
    if (f.type === 'select') {
      const L = FillKit.layout(f, f.value || 'Xg');
      const sel = h(
        'select',
        {
          class: cls,
          dataset: { fid: f.id },
          style: { ...base, fontSize: L.size * z + 'px', fontFamily: FONT_CSS[f.font?.fam || 'helv'] },
          disabled: f.ro,
          title: tipOf(f),
          'aria-label': lab,
          onfocus: () => snap(),
          onchange: () => {
            setVal(f, sel.value, f);
            cm.updateCount();
            cm.listRow(f);
          },
        },
        h('option', { value: '' }, ''),
        ...(f.options || []).map(o => h('option', { value: o, selected: o === f.value }, o)),
      );
      return sel;
    }
    if (f.type === 'comb') {
      const inp = h('input', {
        class: 'comb-in',
        maxLength: f.maxLen || 99,
        disabled: f.ro,
        readOnly: IS_TOUCH || !!f.calc,
        spellcheck: false,
        autocomplete: 'off',
        'aria-label': lab,
        value: f.value || '',
      });
      const wrap = h('div', { class: cls + ' comb', dataset: { fid: f.id }, style: base, title: tipOf(f) }, h('div', { class: 'comb-cells' }), inp);
      inp.addEventListener('focus', () => {
        if (IS_TOUCH) return;
        snap();
        f.focused = true;
        wrap.classList.add('focus');
        drawComb(f, wrap, z);
        cm.markList(f);
        fieldBar(f, z);
      });
      inp.addEventListener('blur', () => {
        if (IS_TOUCH) return;
        f.focused = false;
        wrap.classList.remove('focus');
        commit(f);
        setTimeout(() => {
          if (!document.activeElement?.closest?.(`[data-fid="${f.id}"]`)) cm.viewer.overlay.querySelector('.fe-bar')?.remove();
        }, 0);
      });
      inp.addEventListener('input', () => {
        const v = liveNorm(f, inp.value);
        if (v !== inp.value) inp.value = v;
        setVal(f, v, f);
        f.err = null;
        drawComb(f, wrap, z);
        recalc();
        cm.updateCount();
        cm.listRow(f);
      });
      inp.addEventListener('keydown', e => navKey(e, inp));
      if (IS_TOUCH) wrap.addEventListener('click', () => cm.openSheet(f));
      drawComb(f, wrap, z);
      return wrap;
    }
    const multi = f.type === 'multi';
    const el = h('textarea', {
      class: cls,
      dataset: { fid: f.id },
      title: tipOf(f),
      'aria-label': lab,
      disabled: f.ro,
      readOnly: IS_TOUCH || !!f.calc,
      spellcheck: false,
      wrap: multi ? 'soft' : 'off',
      rows: 1,
      style: { ...base, textAlign: ['left', 'center', 'right'][f.align || 0] },
    });
    el.value = shown(f);
    if (f.maxLen) el.maxLength = f.maxLen;
    styleText(f, el, z);
    el.addEventListener('focus', () => {
      if (f.calc || IS_TOUCH) return;
      snap();
      f.focused = true;
      el.value = editText(f);
      styleText(f, el, z);
      cm.markList(f);
      fieldBar(f, z);
    });
    el.addEventListener('blur', () => {
      if (f.calc || IS_TOUCH) return;
      f.focused = false;
      commit(f);
      setTimeout(() => {
        if (!document.activeElement?.closest?.(`[data-fid="${f.id}"]`)) cm.viewer.overlay.querySelector('.fe-bar')?.remove();
      }, 0);
    });
    el.addEventListener('input', () => {
      let v = multi ? el.value : el.value.replace(/\r?\n/g, ' ');
      const nv = liveNorm(f, v);
      if (nv !== el.value) {
        const p = el.selectionStart;
        el.value = nv;
        try {
          el.setSelectionRange(p, p);
        } catch {}
      }
      setVal(f, nv, f);
      f.err = null;
      el.classList.remove('bad');
      styleText(f, el, z);
      recalc();
      cm.updateCount();
      cm.listRow(f);
    });
    el.addEventListener('keydown', e => {
      if (!multi && e.key === 'Enter') {
        e.preventDefault();
        return nextField(f, 1);
      }
      navKey(e, el);
    });
    if (IS_TOUCH && !f.calc && !f.ro) el.addEventListener('click', () => cm.openSheet(f));
    return el;
  }
  // caselle che si escludono a vicenda (Sì / No sulla stessa riga): spuntarne una toglie le altre
  function checkSet(f, v) {
    setVal(f, v);
    if (v && f.excl)
      for (const o of cm.fields)
        if (o !== f && o.excl === f.excl && o.value) {
          o.value = false;
          updateEl(o);
          cm.listRow(o);
        }
    cm.listRow(f);
  }
  // nel campo in uso, a destra, un piccolo «⋯»: correggerlo o toglierlo senza cambiare passo a mano
  function fieldBar(f, z) {
    cm.viewer.overlay.querySelector('.fe-bar')?.remove();
    if (f.ex && f.ex.nw !== 1) return;
    const keep = e => e.preventDefault();
    const menu = h(
      'div',
      { class: 'fe-menu', hidden: true },
      h(
        'button',
        {
          onpointerdown: keep,
          title: 'Sposta, ridimensiona o cambia il tipo di questo campo',
          onclick: () => {
            const id = f.id;
            setMode('edit');
            cm.st.sel = id;
            cm.viewer.refresh();
            cm.drawSide();
          },
        },
        ic('edit', 13),
        'Correggi campo',
      ),
      h(
        'button',
        {
          onpointerdown: keep,
          title: 'Questo non è un campo da compilare',
          onclick: () => {
            cm.viewer.overlay.querySelector('.fe-bar')?.remove();
            cm.removeField(f);
          },
        },
        ic('trash', 13),
        'Togli campo',
      ),
    );
    const side = Math.max(14, Math.min(20, f.h * z - 4));
    const bar = h(
      'div',
      { class: 'fe-bar', style: { left: (f.x + f.w) * z - side - 2 + 'px', top: (f.y + f.h / 2) * z - side / 2 + 'px' } },
      h(
        'button',
        {
          class: 'fe-more',
          style: { width: side + 'px', height: side + 'px' },
          title: 'Correggi o togli questo campo',
          'aria-label': 'Correggi o togli questo campo',
          onpointerdown: keep,
          onclick: () => {
            menu.hidden = !menu.hidden;
          },
        },
        '⋯',
      ),
      menu,
    );
    cm.viewer.overlay.append(bar);
  }
  function navKey(e, el) {
    if (e.key !== 'Tab') return;
    const all = [
      ...cm.viewer.overlay.querySelectorAll('textarea.fi:not(:disabled), .comb-in:not(:disabled), select.fi:not(:disabled), button.fi:not(:disabled)'),
    ];
    const k = all.indexOf(el);
    if (!e.shiftKey && k === all.length - 1 && cm.viewer.page < cm.N) {
      e.preventDefault();
      cm.viewer.go(cm.viewer.page + 1);
      waitEl(() => cm.viewer.overlay.querySelector('.fi:not(:disabled)')).then(x => (x?.matches('.comb') ? x.querySelector('input') : x)?.focus());
    } else if (e.shiftKey && k === 0 && cm.viewer.page > 1) {
      e.preventDefault();
      cm.viewer.go(cm.viewer.page - 1);
      waitEl(() => [...cm.viewer.overlay.querySelectorAll('.fi:not(:disabled)')].pop()).then(x =>
        (x?.matches('.comb') ? x.querySelector('input') : x)?.focus(),
      );
    }
  }
  const waitEl = fn =>
    new Promise(res => {
      let n = 0;
      const t = () => {
        const x = fn();
        if (x || n++ > 60) res(x);
        else requestAnimationFrame(t);
      };
      t();
    });
  const sheetList = () =>
    cm
      .groups()
      .filter(f => !f.ro && !f.calc && (isText(f) || f.type === 'check' || f.type === 'radio' || f.type === 'select'))
      .sort(rowSort);
  const navList = () => ordered().filter(f => !f.ro && !f.calc && (isText(f) || f.type === 'select'));
  function nextField(f, dir) {
    const L = navList();
    const k = L.indexOf(f);
    const g = L[k + dir];
    if (g) goToField(g, true);
    else if (document.activeElement) document.activeElement.blur();
  }
  async function goToField(f, focus = true) {
    if (cm.viewer.page !== f.page + 1) cm.viewer.go(f.page + 1);
    const el = await waitEl(() => elOf(f));
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: IS_TOUCH ? 'auto' : 'smooth' });
    if (!focus) return;
    if (IS_TOUCH) {
      if (isText(f)) cm.openSheet(f);
      return;
    }
    (el.matches('.comb') ? el.querySelector('input') : el).focus({ preventScroll: true });
  }

  const TBL = () => baselineFor(FONT_CSS.helv, 1.2);
  function objEl(o, z) {
    const sel = cm.st.osel === o.id;
    const base = { left: o.x * z + 'px', top: o.y * z + 'px' };
    if (o.kind === 'text') {
      const el = h('div', {
        class: 'fo fo-text' + (sel ? ' sel' : ''),
        dataset: { oid: o.id },
        spellcheck: false,
        style: { ...base, fontSize: o.size * z + 'px', fontFamily: FONT_CSS.helv, color: cm.COLORS[o.color] || cm.COLORS.black },
      });
      el.setAttribute('contenteditable', 'plaintext-only');
      if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
      el.textContent = o.text;
      el.addEventListener('focus', () => {
        if (cm.st.osel !== o.id) {
          cm.st.osel = o.id;
          showBar(o);
        }
        o._snap = JSON.stringify({ fields: cm.fields, removed: cm.removed, objs: cm.objs });
      });
      el.addEventListener('input', () => {
        o.text = el.innerText.replace(/\n$/, '');
        o.w = el.offsetWidth / cm.viewer.cur;
        o.h = el.offsetHeight / cm.viewer.cur;
        placeBar(o);
      });
      el.addEventListener('paste', e => {
        if (el.getAttribute('contenteditable') === 'true') {
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }
      });
      el.addEventListener('blur', () => {
        setTimeout(() => {
          if (document.activeElement?.closest?.('.fo-bar')) return;
          if (!o.text.trim()) {
            cm.objs = cm.objs.filter(x => x !== o);
            el.remove();
            if (cm.st.osel === o.id) {
              cm.st.osel = null;
              cm.viewer.overlay.querySelector('.fo-bar')?.remove();
            }
            return;
          }
          if (o._snap) cm.storia.aggiungi(o._snap);
          o._snap = null;
        }, 0);
      });
      el.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          el.blur();
        }
      });
      return el;
    }
    const el = h(
      'div',
      {
        class: 'fo fo-' + o.kind + (sel ? ' sel' : ''),
        dataset: { oid: o.id },
        style: { ...base, width: o.w * z + 'px', height: o.h * z + 'px', color: cm.COLORS[o.color] || cm.COLORS.black },
      },
      o.kind === 'sign' ? h('img', { src: o.src, alt: 'Firma', draggable: false }) : null,
      h('i', { class: 'fo-h', dataset: { h: o.id } }),
    );
    if (cm.MARK[o.kind])
      el.insertAdjacentHTML(
        'afterbegin',
        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${cm.MARK[o.kind].svg}</svg>`,
      );
    return el;
  }
  function objBar(o, z) {
    const keep = e => e.preventDefault(); // non togliere il cursore dal testo
    const btn = (icon, title, fn, cls = '') =>
      h(
        'button',
        {
          class: 'icon-btn sm ' + cls,
          title,
          'aria-label': title,
          onpointerdown: keep,
          onclick: e => {
            e.stopPropagation();
            fn();
          },
        },
        icon,
      );
    const bar = h(
      'div',
      { class: 'fo-bar', dataset: { bar: o.id } },
      h('span', { class: 'fo-move', title: 'Trascina per spostare', dataset: { move: o.id } }, ic('hand', 16)),
      o.kind === 'text' ? btn(h('b', {}, 'A−'), 'Testo più piccolo', () => resizeText(o, -1)) : null,
      o.kind === 'text' ? btn(h('b', {}, 'A+'), 'Testo più grande', () => resizeText(o, 1)) : null,
      o.kind !== 'sign'
        ? btn(
            h('span', { class: 'fo-sw', style: { background: cm.COLORS[o.color === 'blue' ? 'black' : 'blue'] } }),
            o.color === 'blue' ? 'Nero' : 'Blu',
            () => {
              snap();
              o.color = o.color === 'blue' ? 'black' : 'blue';
              cm.st.color = o.color;
              if (typeof saveTextStyle === 'function') saveTextStyle();
              cm.viewer.refresh();
              refocus(o);
            },
          )
        : null,
      btn(
        ic('trash', 16),
        'Elimina',
        () => {
          snap();
          cm.objs = cm.objs.filter(x => x !== o);
          cm.st.osel = null;
          cm.viewer.refresh();
        },
        'danger',
      ),
    );
    requestAnimationFrame(() => placeBar(o, bar));
    return bar;
  }
  function placeBar(o, bar = cm.viewer.overlay.querySelector('.fo-bar')) {
    const el = cm.viewer.overlay.querySelector(`[data-oid="${o.id}"]`);
    if (!bar || !el) return;
    const z = cm.viewer.cur,
      top = o.y * z - bar.offsetHeight - 6;
    Object.assign(bar.style, { left: Math.max(0, o.x * z) + 'px', top: (top < 0 ? o.y * z + el.offsetHeight + 6 : top) + 'px' });
  }
  function showBar(o) {
    cm.viewer.overlay.querySelectorAll('.fo.sel').forEach(e => e.classList.remove('sel'));
    cm.viewer.overlay.querySelector('.fo-bar')?.remove();
    cm.viewer.overlay.querySelector(`[data-oid="${o.id}"]`)?.classList.add('sel');
    cm.viewer.overlay.append(objBar(o, cm.viewer.cur));
  }
  function refocus(o) {
    if (o.kind !== 'text') return;
    const el = cm.viewer.overlay.querySelector(`[data-oid="${o.id}"]`);
    if (el) {
      el.focus();
      caretEnd(el);
    }
  }
  function caretEnd(el) {
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } catch {}
  }
  function resizeText(o, d) {
    snap();
    o.size = clamp(Math.round((o.size + d) * 2) / 2, 5, 48);
    cm.st.textSize = o.size;
    saveTextStyle();
    const el = cm.viewer.overlay.querySelector(`[data-oid="${o.id}"]`);
    if (el) {
      el.style.fontSize = o.size * cm.viewer.cur + 'px';
      o.w = el.offsetWidth / cm.viewer.cur;
      o.h = el.offsetHeight / cm.viewer.cur;
      placeBar(o);
    }
  }

  const saveTextStyle = () => {
    try {
      localStorage.setItem('file360.forms.textStyle', JSON.stringify({ size: cm.st.textSize, color: cm.st.color }));
    } catch {}
  };
  function addObj(o) {
    snap();
    o.id = ++cm.oid;
    o.page = cm.viewer.page - 1;
    o.color = o.color || cm.st.color;
    cm.objs.push(o);
    cm.st.osel = o.id;
    cm.viewer.refresh();
    return o;
  }
  function placeAt(p) {
    const t = cm.st.tool;
    if (!t) return;
    if (t === 'text' || t === 'date') {
      // il testo nasce con la riga centrata sul punto cliccato
      const s = cm.st.textSize,
        o = addObj({ kind: 'text', x: p.x, y: p.y - s * 0.6, size: s, text: t === 'date' ? FillKit.today() : '' });
      const el = cm.viewer.overlay.querySelector(`[data-oid="${o.id}"]`);
      setTool(null); // uno strumento vale per un inserimento: poi si torna a compilare i campi
      const el2 = cm.viewer.overlay.querySelector(`[data-oid="${o.id}"]`);
      if (el2) {
        el2.focus();
        caretEnd(el2);
        o.w = el2.offsetWidth / cm.viewer.cur;
        o.h = el2.offsetHeight / cm.viewer.cur;
      }
      return;
    }
    const sz = 11;
    addObj({ kind: t, x: p.x - sz / 2, y: p.y - sz / 2, w: sz, h: sz });
    setTool(null);
  }
  async function addSignature() {
    const url = await FillKit.signatureDialog();
    if (!url) return;
    const im = await loadImage(url);
    const pi = cm.viewer.page - 1;
    let w = 130,
      hh = (w * im.naturalHeight) / im.naturalWidth;
    if (hh > 55) {
      hh = 55;
      w = (hh * im.naturalWidth) / im.naturalHeight;
    }
    // vicino a un campo «Firma» della pagina, se c'è; altrimenti al centro della parte visibile
    const fl = pageFields(pi).find(f => /firma|sottoscrizione/i.test(labelOf(f)) && isText(f));
    let x, y;
    if (fl) {
      x = fl.x + Math.max(0, (fl.w - w) / 2);
      y = fl.y + fl.h - hh * 0.85;
    } else {
      const sr = cm.viewer.scroll.getBoundingClientRect(),
        orr = cm.viewer.overlay.getBoundingClientRect();
      x = (sr.left + sr.width / 2 - orr.left) / cm.viewer.cur - w / 2;
      y = (sr.top + sr.height / 2 - orr.top) / cm.viewer.cur - hh / 2;
      x = clamp(x, 0, cm.viewer.vw - w);
      y = clamp(y, 0, cm.viewer.vh - hh);
    }
    addObj({ kind: 'sign', src: url, x, y, w, h: hh });
    if (!cm.st.flatChosen && !cm.st.flatten) {
      cm.st.flatten = true;
      cm.drawSide();
    }
    toast(IS_TOUCH ? 'Firma inserita: trascinala dove vuoi' : 'Firma inserita: trascinala dove vuoi e ridimensionala dall’angolo');
  }

  const dist = (f, p) => Math.hypot(Math.max(f.x - p.x, 0, p.x - f.x - f.w), Math.max(f.y - p.y, 0, p.y - f.y - f.h));

  function fillPointer(e) {
    const t = e.target;
    const hEl = t.closest('.fo-h'),
      mvEl = t.closest('.fo-move'),
      foEl = t.closest('.fo');
    if (!hEl && !mvEl && !foEl) return;
    const id = +(hEl?.dataset.h || mvEl?.dataset.move || foEl?.dataset.oid);
    const o = cm.objs.find(x => x.id === id);
    if (!o) return;
    if (foEl && o.kind === 'text' && !mvEl) {
      if (cm.st.osel !== o.id) {
        cm.st.osel = o.id;
        showBar(o);
      }
      return;
    } // cursore nel testo
    e.preventDefault();
    if (cm.st.osel !== o.id) {
      cm.st.osel = o.id;
      showBar(o);
    }
    const p0 = cm.viewer.toPt(e),
      z = cm.viewer.cur,
      s0 = { x: o.x, y: o.y, w: o.w, h: o.h };
    let moved = false;
    cm.ov.setPointerCapture(e.pointerId);
    const el = () => cm.ov.querySelector(`[data-oid="${o.id}"]`);
    const mv = ev => {
      const p = cm.viewer.toPt(ev),
        dx = p.x - p0.x,
        dy = p.y - p0.y;
      if (!moved && Math.hypot(dx, dy) * z < 3) return;
      if (!moved) {
        snap();
        moved = true;
      }
      if (hEl) {
        const k = Math.max(0.15, (s0.w + dx) / s0.w);
        o.w = Math.max(5, s0.w * k);
        o.h = Math.max(5, s0.h * k);
      } else {
        o.x = clamp(s0.x + dx, -o.w / 2, cm.viewer.vw - o.w / 2);
        o.y = clamp(s0.y + dy, -o.h / 2, cm.viewer.vh - o.h / 2);
      }
      const d = el();
      if (d)
        Object.assign(d.style, { left: o.x * z + 'px', top: o.y * z + 'px', ...(o.kind !== 'text' ? { width: o.w * z + 'px', height: o.h * z + 'px' } : {}) });
      placeBar(o);
    };
    const up = () => {
      cm.ov.removeEventListener('pointermove', mv);
      cm.ov.removeEventListener('pointerup', up);
      cm.ov.removeEventListener('pointercancel', up);
      if (moved) cm.ov._dragged = true;
      if (o.kind === 'text' && mvEl) refocus(o);
    };
    cm.ov.addEventListener('pointermove', mv);
    cm.ov.addEventListener('pointerup', up);
    cm.ov.addEventListener('pointercancel', up);
  }

  /* interazione in modalità Campi */
  function editPointer(e) {
    const hEl = e.target.closest('[data-h]'),
      fEl = e.target.closest('.ff');
    if (cm.st.pan && !hEl && !fEl) return;
    e.preventDefault();
    const p0 = cm.viewer.toPt(e);
    const z = cm.viewer.cur;
    cm.ov.setPointerCapture(e.pointerId);
    let mv, up;
    const end = fn => {
      up = ev => {
        cm.ov.removeEventListener('pointermove', mv);
        cm.ov.removeEventListener('pointerup', up);
        cm.ov.removeEventListener('pointercancel', up);
        fn(ev);
      };
      cm.ov.addEventListener('pointermove', mv);
      cm.ov.addEventListener('pointerup', up);
      cm.ov.addEventListener('pointercancel', up);
    };
    if (hEl || fEl) {
      const f = cm.fields.find(x => String(x.id) === (hEl ? hEl.dataset.h : fEl.dataset.id));
      if (!f) return;
      const resize = !!hEl,
        o = { x: f.x, y: f.y, w: f.w, h: f.h };
      let moved = false;
      if (cm.st.sel !== f.id) {
        cm.st.sel = f.id;
        cm.viewer.refresh();
        cm.drawSide();
      }
      const el = () => cm.ov.querySelector(`.ff[data-id="${f.id}"]`);
      const canMove = !f.ex || f.ex.nw === 1;
      mv = ev => {
        const p = cm.viewer.toPt(ev),
          dx = p.x - p0.x,
          dy = p.y - p0.y;
        if (!moved && Math.hypot(dx, dy) * z < 4) return;
        if (!canMove) return;
        if (!moved) {
          snap();
          moved = true;
        }
        if (resize) {
          f.w = Math.max(4, o.w + dx);
          f.h = Math.max(4, o.h + dy);
        } else {
          f.x = clamp(o.x + dx, 0, cm.viewer.vw - f.w);
          f.y = clamp(o.y + dy, 0, cm.viewer.vh - f.h);
        }
        if (f.ex) f.moved = true;
        const d = el();
        if (d) Object.assign(d.style, { left: f.x * z + 'px', top: f.y * z + 'px', width: f.w * z + 'px', height: f.h * z + 'px' });
      };
      end(() => {
        if (moved) cm.drawSide();
      });
      return;
    }
    // disegno di un nuovo campo
    const draft = h('div', { class: 'draft' });
    cm.ov.append(draft);
    let r = { x: p0.x, y: p0.y, w: 0, h: 0 };
    mv = ev => {
      const p = cm.viewer.toPt(ev);
      r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      Object.assign(draft.style, { left: r.x * z + 'px', top: r.y * z + 'px', width: r.w * z + 'px', height: r.h * z + 'px' });
    };
    end(() => {
      draft.remove();
      const t = cm.st.newType;
      if (r.w * z < 6 && r.h * z < 6) {
        if (cm.st.sel) {
          cm.st.sel = null;
          cm.viewer.refresh();
          cm.drawSide();
          return;
        } // il primo clic fuori deseleziona
        if (t === 'check') r = { x: p0.x - 5.5, y: p0.y - 5.5, w: 11, h: 11 };
        else if (t === 'text') {
          const w = Math.min(170, cm.viewer.vw - p0.x + 4);
          r = { x: p0.x - 4, y: p0.y - 11, w, h: 15 };
        } else return;
      }
      if (t !== 'check' && (r.w < 8 || r.h < 5)) return;
      snap();
      const f = {
        id: ++cm.fid,
        page: cm.viewer.page - 1,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        type: t === 'text' && r.h >= 30 ? 'multi' : t,
        src: 'manual',
        value: t === 'check' ? false : '',
      };
      if (t === 'comb') f.maxLen = Math.max(1, Math.round(r.w / Math.max(r.h * 0.8, 8)));
      f.name = cm.uniqueName(FormDetect.labelFor(f, cm.labelsCache.get(f.page) || []) || cm.defaultName(f));
      cm.fields.push(f);
      cm.st.sel = f.id;
      cm.changed();
      if (!cm.labelsCache.has(f.page))
        cm.loadLabels(f.page).then(items => {
          if (f.name.startsWith('Campo') || f.name.startsWith('Casella')) {
            const l = FormDetect.labelFor(f, items);
            if (l) {
              f.name = cm.uniqueName(l, f);
              f._sem = undefined;
              cm.changed();
            }
          }
        });
    });
  }

  Object.assign(cm, {
    snap,
    labelOf,
    semOfF,
    keyOf,
    isText,
    editText,
    formatted,
    setVal,
    liveNorm,
    commit,
    recalc,
    filled,
    fieldState,
    mkType,
    mkTool,
    drawMode,
    setMode,
    isRemoved,
    pageFields,
    rowSort,
    ordered,
    draw,
    elOf,
    updateEl,
    checkSet,
    sheetList,
    navList,
    goToField,
    TBL,
    placeAt,
    addSignature,
    dist,
    fillPointer,
    editPointer,
  });
}
