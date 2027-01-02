import { canvasToBytes, loadImage, plural, stripExt, toast } from '../avvio.js';
import { FillKit } from '../fillkit.js';
import { h, ic } from '../fondamenta.js';
import { decodeImageFile } from '../immagini.js';
import { Impose } from '../impose.js';
import { Busy, withBusy } from '../lavori.js';
import { ScanEdit } from '../../pro/scan-edit.js';
/* Modifica PDF: selezione multipla, ritaglia pagina, maniglie delle righe, scrittura dal vivo nelle scansioni, avvisi sulle lettere, tabelle, immagini e firma */
export function modificaSelezione(md) {
  const mRefs = () => (md.multi.pi === md.viewer.page - 1 ? md.multi.refs : []);
  const mSet = refs => {
    md.multi = { pi: md.viewer.page - 1, refs: [...new Set(refs)] };
  };
  function refOfEl(el) {
    if (!el) return null;
    if (el.classList.contains('ln')) return 'b:' + el.dataset.key;
    // (un'immagine del documento non si sceglie insieme ad altro: si prende da sola, gesti.js)
    if (el.classList.contains('ob')) return el.dataset.ogg ? null : 'o:' + el.dataset.key;
    if (el.classList.contains('it') && el.dataset.id) {
      const r = md.find(el.dataset.id)?.it;
      if (r && r.type !== 'cover' && !r.inGrid) return 'i:' + r.id;
    }
    return null;
  }
  const refOf = t => refOfEl(t.closest('.ln, .ob, .it'));
  const multiEls = () => [...md.ov.querySelectorAll('.ln, .ob, .it[data-id]')].filter(el => refOfEl(el));
  function paintMulti(set = new Set(mRefs())) {
    md.ov.querySelector('.ed-group')?.remove();
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      n = 0;
    const o = md.ov.getBoundingClientRect();
    for (const el of multiEls()) {
      const on = set.has(refOfEl(el));
      el.classList.toggle('msel', on);
      if (!on) continue;
      n++;
      const r = el.getBoundingClientRect();
      x0 = Math.min(x0, r.left);
      y0 = Math.min(y0, r.top);
      x1 = Math.max(x1, r.right);
      y1 = Math.max(y1, r.bottom);
    }
    if (n < 2) return;
    const tr = md.dragXY?.ids ? `translate(${md.dragXY.dx * md.viewer.cur}px, ${md.dragXY.dy * md.viewer.cur}px)` : '';
    md.ov.append(
      h(
        'div',
        {
          class: 'ed-group',
          style: { left: x0 - o.left - 4 + 'px', top: y0 - o.top - 4 + 'px', width: x1 - x0 + 8 + 'px', height: y1 - y0 + 8 + 'px', transform: tr },
        },
        h(
          'div',
          { class: 'grp-grip', title: 'Trascina per spostare tutti gli elementi scelti (oppure usa le frecce)', 'aria-label': 'Sposta gli elementi scelti' },
          ic('move', 15),
        ),
        h('span', { class: 'grp-n' }, n + ' elementi'),
      ),
    );
  }
  // gli elementi scelti diventano elementi modificabili (righe convertite, timbri presi) e il gruppo si riferisce a loro
  function mTake(pi) {
    const out = [];
    for (const r of mRefs()) {
      const k = r.slice(2);
      if (r[0] === 'i') {
        const it = md.find(k)?.it;
        if (it) out.push(it);
      } else if (r[0] === 'b') {
        const t = md.items[pi].find(i => i.blockKey === k && i.type === 'text') || md.convertBlock(pi, k);
        if (t) out.push(t);
      } else {
        let t = md.items[pi].find(i => i.type === 'scanobj' && i.key === k);
        if (!t) {
          const o = (md.pageData.get(pi)?.objs || []).find(q => q.key === k);
          if (!o) continue;
          t = { id: md.nid(), type: 'scanobj', key: o.key, x: o.x, y: o.y, w: o.w, h: o.h, x0: o.x, y0: o.y };
          md.items[pi].push(t);
          md.objCut(pi, t);
        }
        out.push(t);
      }
    }
    mSet(out.map(t => 'i:' + t.id));
    return out;
  }

  const compSoon = (pi, its) => {
    clearTimeout(md.compT);
    md.compT = setTimeout(() => {
      for (const t of its) if (t.type === 'text' && t.scan && md.find(t.id)) md.ensureComp(pi, t);
    }, 250);
  };
  function mDrag(e, p0, onClick) {
    const pi = md.viewer.page - 1;
    let its = null,
      origs = null,
      moved = false,
      d = [0, 0];
    md.dragLoop(
      e,
      (q, ev) => {
        if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) * md.viewer.cur < 4) return;
        if (!moved) {
          moved = true;
          its = mTake(pi);
          if (!its.length) return;
          origs = its.map(t => JSON.parse(JSON.stringify(t)));
          md.selId = null;
          md.activeId = its[0].id;
          md.dragXY = { id: null, ids: new Set(its.map(t => t.id)), dx: 0, dy: 0 };
          md.goLive();
          md.ov.classList.add('dragging');
          md.render();
        }
        if (!its?.length) return;
        d = md.snapMove(q.x - p0.x, q.y - p0.y, ev);
        md.dragXY.dx = d[0];
        md.dragXY.dy = d[1];
        const z = md.viewer.cur,
          tr = `translate(${d[0] * z}px, ${d[1] * z}px)`;
        for (const t of its) for (const el of md.dragEls(t.id)) if (!el.classList.contains('it-cover')) el.style.transform = tr;
        const g = md.ov.querySelector('.ed-group');
        if (g) g.style.transform = tr;
      },
      () => {
        md.ov.classList.remove('dragging');
        md.dragXY = null;
        md.activeId = null;
        md.guides(null, null);
        if (moved && its?.length) {
          its.forEach((t, i) => md.moveBy(t, d[0], d[1], origs[i]));
          compSoon(pi, its);
          md.commit();
          md.drawProps();
          md.endLive();
        } else if (!moved) onClick?.();
      },
      { fast: true },
    );
  }
  function marquee(e, p0, add) {
    const base = add ? (mRefs().length ? mRefs().slice() : md.selId ? ['i:' + md.selId] : []) : [];
    let box = null,
      sel = new Set(base);
    if (!add) {
      md.selId = null;
      mSet([]);
      md.ov.querySelector('.mv-grip:not(.ln-grip)')?.remove();
      paintMulti(sel);
    }
    md.dragLoop(
      e,
      q => {
        if (!box && Math.hypot(q.x - p0.x, q.y - p0.y) * md.viewer.cur < 4) return;
        const z = md.viewer.cur,
          x0 = Math.min(p0.x, q.x),
          y0 = Math.min(p0.y, q.y),
          x1 = Math.max(p0.x, q.x),
          y1 = Math.max(p0.y, q.y);
        if (!box) {
          md.ov.append((box = h('div', { class: 'ed-marq' })));
          md.ov.querySelector('.ln-grip')?.remove();
          md.hoverKey = null;
        }
        Object.assign(box.style, { left: x0 * z + 'px', top: y0 * z + 'px', width: (x1 - x0) * z + 'px', height: (y1 - y0) * z + 'px' });
        const o = md.ov.getBoundingClientRect(),
          R = { l: o.left + x0 * z, t: o.top + y0 * z, r: o.left + x1 * z, b: o.top + y1 * z };
        sel = new Set(base);
        for (const el of multiEls()) {
          const r = el.getBoundingClientRect();
          if (r.right > R.l && r.left < R.r && r.bottom > R.t && r.top < R.b) sel.add(refOfEl(el));
        }
        paintMulti(sel);
      },
      () => {
        box?.remove();
        const refs = [...sel];
        if (refs.length === 1 && refs[0][0] === 'i') {
          md.selId = refs[0].slice(2);
          mSet([]);
        } else {
          mSet(refs);
          if (refs.length) md.selId = null;
        }
        md.drawProps();
      },
      { fast: true },
    );
  }
  function mDelete() {
    const pi = md.viewer.page - 1,
      its = mTake(pi);
    // (dall'alto in basso: ogni paragrafo svuotato fa risalire quelli sotto)
    for (const it of [...its].sort((a, b) => (a.y ?? 0) - (b.y ?? 0))) {
      if (it.type === 'text' && (it.srcs?.length || it.flusso)) {
        md.svuota(it);
        if (it.srcs?.length) compSoon(pi, its);
      } else if (it.type === 'scanobj') it.del = true;
      else if (it.type === 'pdfobj') md.togliOggetto(it);
      else md.removeItem(it.id);
    }
    mSet([]);
    md.selId = null;
    md.commit();
    md.render();
    md.drawProps();
  }

  const cropOf = pi => md.items[pi].find(x => x.type === 'crop') || null;
  const pagWH = () => ({ W: md.ov.offsetWidth / md.viewer.cur, H: md.ov.offsetHeight / md.viewer.cur });
  const pageWHof = async pi => {
    const v = (await md.doc.pdfjs.getPage(pi + 1)).getViewport({ scale: 1 });
    return { W: v.width, H: v.height };
  };
  function cropEls(pi, z) {
    const c = cropOf(pi);
    if (!c) return [];
    const on = md.mode === 'crop',
      { W, H } = pagWH();
    const b = (x, y, w, hh) => ({ left: x * z + 'px', top: y * z + 'px', width: Math.max(0, w) * z + 'px', height: Math.max(0, hh) * z + 'px' });
    const v = 'crop-velo' + (on ? '' : ' quieto');
    const box = h('div', { class: 'crop-box' + (on ? ' on' : ''), style: b(c.x, c.y, c.w, c.h) });
    if (on) {
      for (const k of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) box.append(h('div', { class: 'crop-h crop-' + k, dataset: { h: k } }));
      box.append(h('span', { class: 'crop-mis' }, `${Math.round(c.w * md.MM)} × ${Math.round(c.h * md.MM)} mm`));
    }
    return [
      h('div', { class: v, style: b(0, 0, W, c.y) }),
      h('div', { class: v, style: b(0, c.y + c.h, W, H - c.y - c.h) }),
      h('div', { class: v, style: b(0, c.y, c.x, c.h) }),
      h('div', { class: v, style: b(c.x + c.w, c.y, W - c.x - c.w, c.h) }),
      box,
    ];
  }
  const cl = (v, a, b) => Math.min(b, Math.max(a, v));
  function cropDown(e) {
    e.preventDefault();
    const pi = md.viewer.page - 1,
      p = md.viewer.toPt(e),
      { W, H } = pagWH();
    let c = cropOf(pi);
    const prima = c ? { x: c.x, y: c.y, w: c.w, h: c.h } : null,
      hk = e.target.closest('.crop-h')?.dataset.h;
    // maniglia: si allarga o si stringe; dentro il riquadro: si sposta; fuori: se ne traccia uno nuovo
    const tipo = hk && c ? hk : c && p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h ? 'sposta' : 'nuovo';
    if (!c) {
      c = { id: md.nid(), type: 'crop', x: p.x, y: p.y, w: 0, h: 0 };
      md.items[pi].push(c);
    }
    const x0 = cl(p.x, 0, W),
      y0 = cl(p.y, 0, H);
    md.dragLoop(
      e,
      q => {
        const qx = cl(q.x, 0, W),
          qy = cl(q.y, 0, H);
        if (tipo === 'nuovo') return Object.assign(c, { x: Math.min(x0, qx), y: Math.min(y0, qy), w: Math.abs(qx - x0), h: Math.abs(qy - y0) });
        if (tipo === 'sposta') return Object.assign(c, { x: cl(prima.x + q.x - p.x, 0, W - prima.w), y: cl(prima.y + q.y - p.y, 0, H - prima.h) });
        let L = prima.x,
          T = prima.y,
          R = prima.x + prima.w,
          B = prima.y + prima.h;
        if (tipo.includes('w')) L = Math.min(qx, R - md.CROP_MIN);
        if (tipo.includes('e')) R = Math.max(qx, L + md.CROP_MIN);
        if (tipo.includes('n')) T = Math.min(qy, B - md.CROP_MIN);
        if (tipo.includes('s')) B = Math.max(qy, T + md.CROP_MIN);
        Object.assign(c, { x: L, y: T, w: R - L, h: B - T });
      },
      () => {
        // un clic senza trascinare (o un riquadro minuscolo) non cambia niente
        if (c.w < md.CROP_MIN || c.h < md.CROP_MIN) {
          if (prima) Object.assign(c, prima);
          else md.items[pi] = md.items[pi].filter(x => x !== c);
        } else if (!prima || ['x', 'y', 'w', 'h'].some(k => Math.abs(c[k] - prima[k]) > 0.01)) md.commit();
        md.render();
        md.drawProps();
      },
    );
  }
  function setCrop(pi, r) {
    md.items[pi] = md.items[pi].filter(x => x.type !== 'crop');
    if (r) md.items[pi].push({ id: md.nid(), type: 'crop', x: r.x, y: r.y, w: r.w, h: r.h });
  }
  async function cropContenuto(pi) {
    const b = await Impose.contentBox(md.doc.pdfjs, pi + 1).catch(() => null);
    if (!b) return null;
    const { W, H } = await pageWHof(pi),
      m = 4; // un filo di margine attorno a quello che c'è
    const x = Math.max(0, b.x - m),
      y = Math.max(0, b.y - m);
    return { x, y, w: Math.min(W, b.x + b.w + m) - x, h: Math.min(H, b.y + b.h + m) - y };
  }
  function cropPanel(pi) {
    const c = cropOf(pi),
      { W, H } = pagWH();
    const out = [];
    if (c) {
      const mg = { top: c.y, bottom: H - c.y - c.h, left: c.x, right: W - c.x - c.w };
      const campo = (k, lab) =>
        h(
          'label',
          { class: 'crop-m' },
          h('span', {}, lab),
          h('input', {
            class: 'input',
            type: 'number',
            min: 0,
            step: 1,
            inputmode: 'decimal',
            value: Math.round(mg[k] * md.MM),
            'aria-label': `Da togliere ${lab.toLowerCase()} (mm)`,
            onchange: ev => {
              const m = { ...mg, [k]: Math.max(0, (+String(ev.target.value).replace(',', '.') || 0) / md.MM) };
              const L = m.left,
                T = m.top,
                R = W - m.right,
                B = H - m.bottom;
              if (R - L < md.CROP_MIN || B - T < md.CROP_MIN) {
                ev.target.value = Math.round(mg[k] * md.MM);
                return toast('Così non resterebbe niente della pagina', 'error');
              }
              Object.assign(c, { x: L, y: T, w: R - L, h: B - T });
              md.commit();
              md.render();
              md.drawProps();
            },
          }),
          h('small', {}, 'mm'),
        );
      out.push(
        h('div', { class: 'sec-t' }, 'Da togliere ai bordi'),
        h('div', { class: 'crop-mg' }, campo('top', 'Sopra'), campo('bottom', 'Sotto'), campo('left', 'Sinistra'), campo('right', 'Destra')),
        h(
          'div',
          { class: 'small muted' },
          `Resta ${Math.round(c.w * md.MM)} × ${Math.round(c.h * md.MM)} mm della pagina (${Math.round(W * md.MM)} × ${Math.round(H * md.MM)} mm).`,
        ),
      );
    }
    const tutte = async () => {
      const r = cropOf(pi);
      if (!r) return;
      const base = await pageWHof(pi);
      let fatte = 0,
        diverse = 0;
      for (let j = 0; j < md.N; j++) {
        if (j === pi) continue;
        const s2 = await pageWHof(j);
        if (Math.abs(s2.W - base.W) > 1 || Math.abs(s2.H - base.H) > 1) {
          diverse++;
          continue;
        }
        setCrop(j, r);
        fatte++;
      }
      if (fatte) md.commit();
      md.render();
      md.drawProps();
      toast(
        fatte
          ? `Stesso ritaglio su ${plural(fatte, 'altra pagina', 'altre pagine')}${diverse ? ` (${plural(diverse, 'pagina di formato diverso lasciata', 'pagine di formato diverso lasciate')} com’era)` : ''}`
          : 'Nessun’altra pagina dello stesso formato',
        fatte ? 'ok' : 'error',
      );
    };
    const adatta = async () => {
      const r = await withBusy('Ricerca del contenuto…', () => cropContenuto(pi));
      if (!r) return toast('La pagina è bianca: non c’è niente da tenere', 'error');
      setCrop(pi, r);
      md.commit();
      md.render();
      md.drawProps();
    };
    const adattaTutte = async () => {
      let fatte = 0;
      await withBusy('Ricerca del contenuto in ogni pagina…', async () => {
        for (let j = 0; j < md.N; j++) {
          Busy.set(j / md.N, `Pagina ${j + 1} di ${md.N}`);
          const r = await cropContenuto(j);
          if (r) {
            setCrop(j, r);
            fatte++;
          }
        }
      });
      if (fatte) md.commit();
      md.render();
      md.drawProps();
      toast(fatte ? `${plural(fatte, 'pagina ritagliata', 'pagine ritagliate')} attorno al contenuto` : 'Le pagine sono bianche', fatte ? 'ok' : 'error');
    };
    out.push(
      h(
        'div',
        { class: 'crop-az' },
        h(
          'button',
          { class: 'btn sm', onclick: adatta, title: 'Il riquadro si stringe attorno a quello che c’è sulla pagina (testo, disegni, immagini)' },
          ic('crop', 15),
          'Adatta al contenuto',
        ),
        c
          ? h(
              'button',
              { class: 'btn sm', onclick: tutte, title: 'Lo stesso riquadro su ogni pagina dello stesso formato' },
              ic('copy', 15),
              'Uguale su tutte le pagine',
            )
          : null,
        h('button', { class: 'btn sm ghost', onclick: adattaTutte, title: 'Ogni pagina ritagliata attorno al suo contenuto' }, 'Adatta ogni pagina'),
        c
          ? h(
              'button',
              {
                class: 'btn sm ghost',
                onclick: () => {
                  setCrop(pi, null);
                  md.commit();
                  md.render();
                  md.drawProps();
                },
              },
              ic('trash', 15),
              'Togli il ritaglio',
            )
          : null,
      ),
    );
    const quante = md.items.filter(a => a.some(x => x.type === 'crop')).length;
    if (quante)
      out.push(
        h(
          'div',
          { class: 'small muted' },
          `${plural(quante, 'pagina', 'pagine')} con il ritaglio. Fuori dal riquadro testo, disegni, immagini e commenti vengono eliminati dal PDF, non solo nascosti.`,
        ),
      );
    return out;
  }

  function hoverGrip() {
    md.ov.querySelector('.ln-grip')?.remove();
    if (!md.hoverKey || md.editing || md.mode !== 'edittext' || md.ov.classList.contains('dragging')) return;
    const ln = md.ov.querySelector(`.ln[data-key="${CSS.escape(md.hoverKey)}"]`);
    if (!ln) {
      md.hoverKey = null;
      return;
    }
    const top = Math.min(Math.max(parseFloat(ln.style.top), md.hoverTop - 12), parseFloat(ln.style.top) + parseFloat(ln.style.height) - 24);
    md.ov.append(
      h(
        'div',
        {
          class: 'ln-grip mv-grip',
          dataset: { key: md.hoverKey },
          title: 'Trascina per spostare questo testo (Ctrl+clic o un rettangolo per prenderne più di uno)',
          'aria-label': 'Sposta il testo',
          style: { left: Math.max(2, parseFloat(ln.style.left) - 26) + 'px', top: Math.max(0, top) + 'px' },
        },
        ic('move', 15),
      ),
    );
  }
  function nearGrip(e) {
    const g = md.ov.querySelector('.ln-grip'),
      ln = md.hoverKey && md.ov.querySelector(`.ln[data-key="${CSS.escape(md.hoverKey)}"]`);
    if (!g || !ln) return false;
    const a = g.getBoundingClientRect(),
      b = ln.getBoundingClientRect(),
      x0 = Math.min(a.left, b.left) - 8,
      x1 = Math.max(a.right, Math.min(b.right, a.right + 40)) + 8,
      y0 = Math.min(a.top, b.top) - 8,
      y1 = Math.max(a.bottom, b.bottom) + 8;
    return e.clientX >= x0 && e.clientX <= x1 && e.clientY >= y0 && e.clientY <= y1;
  }

  const liveText = el =>
    md
      .textNodes(el)
      .map(n => n.nodeValue)
      .join('');
  function liveStart(it, el) {
    const pi = md.viewer.page - 1;
    el.querySelectorAll('.sc-img').forEach(x => x.remove());
    el.classList.add('scan-live');
    md.ov.querySelectorAll('.it-cover').forEach(c => {
      if (c.dataset.of === it.id) c.style.display = 'none';
    });
    const cv = h('canvas', { class: 'sc-live-cv' }),
      sel = h('div', { class: 'sc-sel' }),
      caret = h('i', { class: 'sc-caret' });
    md.ov.append(cv, sel, caret);
    const L = (md.live = { it, el, pi, cv, sel, caret, map: null, E: null, s: 1, busy: false, again: false });
    // ogni cambiamento (tasti, incolla, stili dalla barra) ridisegna il risultato vero
    const mo = new MutationObserver(() => liveRedraw());
    mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-p', 'style'] });
    L.off = () => mo.disconnect();
    liveRedraw();
  }
  function liveStop() {
    const L = md.live;
    if (!L) return;
    md.live = null;
    L.off?.();
    L.cv.remove();
    L.sel.remove();
    L.caret.remove();
    L.el.classList.remove('scan-live');
    md.ov.querySelectorAll('.it-cover').forEach(c => {
      if (c.dataset.of === L.it.id) c.style.display = '';
    });
  }
  async function liveRedraw() {
    const L = md.live;
    if (!L) return;
    if (L.busy) {
      L.again = true;
      return;
    }
    L.busy = true;
    try {
      do {
        L.again = false;
        const runs = md.readRuns(L.el, L.it.def),
          cur = { ...L.it, runs };
        if (!md.scanOk(cur)) {
          liveStop();
          return;
        } // un altro carattere: testo normale
        const da = L.it.scan.pi0 ?? L.pi,
          Lb0 = await md.libFor(da);
        if (md.live !== L) return;
        if (!Lb0) {
          liveStop();
          return;
        }
        const txt = liveText(L.el),
          Lb = await md.withOthers(da, Lb0, txt, false),
          hi = await md.hiFor(da);
        if (md.live !== L) return;
        const sc = L.it.scan,
          R = await ScanEdit.rewrite(hi, Lb, sc.lines, txt, {
            box: sc.box,
            wrap: sc.wrap,
            align: sc.align,
            st: sc.st,
            dx: L.it.x - sc.x0,
            dy: L.it.y - sc.y0,
            raw: true,
            reflow: !!sc.reflow,
            sty: md.textOf(runs) === txt ? md.scanSty(cur) : null,
            maxR: md.textRight(da),
            sprite: da !== L.pi,
          });
        if (md.live !== L) return;
        if (!R) {
          liveStop();
          return;
        }
        L.map = R.map;
        L.E = R.E;
        L.s = R.s;
        L.stats = R.stats;
        livePaint();
        liveCaret();
        scanStatEl(L.stats);
      } while (L.again && md.live === L);
    } catch (e) {
      console.warn('scrittura dal vivo', e);
      liveStop();
    } finally {
      L.busy = false;
    }
  }
  function livePaint() {
    const L = md.live;
    if (!L) return;
    const { cv, E, s } = L,
      z = md.viewer.cur;
    if (!E) {
      cv.style.display = 'none';
      return;
    }
    if (cv.width !== E.W || cv.height !== E.H) {
      cv.width = E.W;
      cv.height = E.H;
    }
    cv.getContext('2d').putImageData(new ImageData(E.px, E.W, E.H), 0, 0);
    Object.assign(cv.style, {
      display: '',
      left: (E.X0 / s) * z + 'px',
      top: (E.Y0 / s) * z + 'px',
      width: (E.W / s) * z + 'px',
      height: (E.H / s) * z + 'px',
    });
  }
  // posizione del cursore prima del carattere k (punti della pagina)
  function liveAt(k) {
    const m = md.live?.map;
    if (!m) return null;
    if (k < m.length && m[k]) return { x: m[k].x0, top: m[k].top, bot: m[k].bot };
    const p = m[Math.min(k, m.length) - 1];
    if (!p) {
      const f = m.find(Boolean);
      return f ? { x: f.x0, top: f.top, bot: f.bot } : null;
    }
    if (p.nl) {
      const f = m.find(Boolean),
        hh = p.bot - p.top;
      return { x: f.x0, top: p.top + hh * 1.25, bot: p.bot + hh * 1.25 };
    }
    return { x: p.x1, top: p.top, bot: p.bot };
  }
  function liveCaret() {
    const L = md.live;
    if (!L) return;
    const o = md.selOffsets(L.el),
      z = md.viewer.cur;
    L.sel.replaceChildren();
    if (!o || !L.map) {
      L.caret.style.display = 'none';
      return;
    }
    const [a, b] = o[0] <= o[1] ? o : [o[1], o[0]];
    if (a === b) {
      const q = liveAt(a);
      if (!q) {
        L.caret.style.display = 'none';
        return;
      }
      Object.assign(L.caret.style, { display: '', left: q.x * z - 1 + 'px', top: q.top * z + 'px', height: (q.bot - q.top) * z + 'px' });
      L.caret.classList.remove('blink');
      void L.caret.offsetWidth;
      L.caret.classList.add('blink');
    } else {
      L.caret.style.display = 'none';
      let cur = null;
      const out = [];
      for (let i = a; i < b; i++) {
        const c = L.map[i];
        if (!c) continue;
        if (cur && cur.li === c.li && Math.abs(c.x0 - cur.x1) < c.bot - c.top) {
          cur.x1 = Math.max(cur.x1, c.x1);
        } else {
          cur = { ...c };
          out.push(cur);
        }
      }
      L.sel.append(
        ...out.map(r =>
          h('i', { style: { left: r.x0 * z + 'px', top: r.top * z + 'px', width: Math.max(2, (r.x1 - r.x0) * z) + 'px', height: (r.bot - r.top) * z + 'px' } }),
        ),
      );
    }
  }
  // dal punto cliccato al carattere: la riga più vicina, poi il confine tra due lettere più vicino
  function liveOffsetAt(p) {
    const m = md.live?.map;
    if (!m) return null;
    let bestLi = null,
      bd = Infinity;
    for (const c of m)
      if (c) {
        const d = p.y < c.top ? c.top - p.y : p.y > c.bot ? p.y - c.bot : 0;
        if (d < bd) {
          bd = d;
          bestLi = c.li;
        }
      }
    let k = null,
      kd = Infinity;
    m.forEach((c, i) => {
      if (!c || c.li !== bestLi || c.nl) return;
      const d0 = Math.abs(p.x - c.x0),
        d1 = Math.abs(p.x - c.x1);
      if (d0 < kd) {
        kd = d0;
        k = i;
      }
      if (d1 < kd) {
        kd = d1;
        k = i + 1;
      }
    });
    return k;
  }
  const liveHit = p => {
    const m = md.live?.map;
    if (!m) return false;
    return m.some(c => c && p.x >= c.x0 - 6 && p.x <= c.x1 + 6 && p.y >= c.top - 4 && p.y <= c.bot + 4);
  };

  function scanStatEl(stats, ok = true) {
    const el = md.statEl2?.isConnected ? md.statEl2 : (md.statEl2 = h('div', { class: 'hint sc-stat' }));
    const fb = [...new Set(stats?.fallback || [])],
      ac = [...new Set(stats?.accents || [])];
    el.className = 'hint sc-stat ' + (!ok || fb.length || stats?.overflow ? 'warn' : 'ok');
    el.replaceChildren(
      ...(stats?.overflow && ok
        ? [
            h('b', {}, 'Non entra: '),
            'il testo nuovo occupa più righe di prima e può finire sopra quello che c’è sotto (in una cella, oltre il bordo). Accorcialo, oppure riduci la dimensione dalla barra.',
          ]
        : !ok
          ? [
              'Con un carattere diverso da quello della scansione il testo si scrive con un carattere normale (si nota). Per restare invisibile usa lo stesso carattere.',
            ]
          : fb.length
            ? [
                h('b', {}, 'Da controllare: '),
                `${fb.join(' ')} non ${fb.length === 1 ? 'compare' : 'compaiono'} in questa pagina: ${fb.length === 1 ? 'è ricostruita' : 'sono ricostruite'} ` +
                  `col carattere più simile, con lo spessore e la morbidezza della scansione.`,
              ]
            : [
                'Riscritto con le lettere vere della scansione: si notano solo le parole che hai cambiato.' +
                  (ac.length ? ` Accenti composti: ${ac.join(' ')}.` : ''),
              ]),
    );
    return el;
  }

  /* ---------- scrittura nel blocco ---------- */
  function startTextEdit(it, evt) {
    if (md.editing) finishEdit();
    // mentre il testo sta passando alla pagina dopo, si comincia a scrivere appena ha finito (dove ora è il paragrafo)
    if (md.flussoInCorso) {
      const p = evt && { clientX: evt.clientX, clientY: evt.clientY };
      md.flussoInCorso.then(() => {
        const l = md.find(it.id);
        if (l && l.pi === md.viewer.page - 1 && !md.editing) startTextEdit(l.it, p);
      });
      return;
    }
    md.selId = it.id;
    md.activeId = it.id;
    md.goLive();
    md.render();
    const el = md.ov.querySelector(`[data-id="${it.id}"]`);
    if (!el) {
      md.activeId = null;
      return;
    }
    el.querySelector('.handle')?.remove();
    el.contentEditable = 'true';
    el.spellcheck = true;
    el.classList.add('editing');
    if (!it.layout) md.relayout(it);
    // dove finiva il paragrafo prima di scrivere: se poi è più alto, il testo sotto scende (md.faiScendere)
    md.editing = { it, el, t0: el.innerText, h0: el.innerHTML, fondo0: it.y + (it.h || 0) };
    el.focus();
    const sel = getSelection();
    let placed = false;
    if (evt && document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(evt.clientX, evt.clientY);
      if (r && el.contains(r.startContainer)) {
        sel.removeAllRanges();
        sel.addRange(r);
        placed = true;
      }
    } else if (evt && document.caretPositionFromPoint) {
      const cp = document.caretPositionFromPoint(evt.clientX, evt.clientY);
      if (cp && el.contains(cp.offsetNode)) {
        const r = document.createRange();
        r.setStart(cp.offsetNode, cp.offset);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        placed = true;
      }
    }
    if (!placed) {
      const t = md.textNodes(el);
      const r = document.createRange();
      if (t.length) {
        const last = t[t.length - 1];
        r.setStart(last, last.nodeValue.length);
      } else r.selectNodeContents(el);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    md.savedSel = md.selOffsets(el);
    if (it.scan && md.scanOk(it)) {
      liveStart(it, el);
      // il cursore va dove si è cliccato sulle lettere vere (appena si sa dove sono)
      if (evt) {
        const p = md.viewer.toPt(evt);
        const wait = () => {
          if (!md.live || md.live.it !== it) return;
          if (!md.live.map) return setTimeout(wait, 30);
          const k = liveOffsetAt(p);
          if (k != null) {
            md.setOffsets(el, k, k);
            md.savedSel = [k, k];
            liveCaret();
          }
        };
        wait();
      }
    }
    md.addGrip();
    md.rbText();
    md.barraTabella();
    el.addEventListener('keydown', ev => {
      ev.stopPropagation();
      const k = ev.key.toLowerCase(),
        mod = ev.ctrlKey || ev.metaKey;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        el.blur();
        finishEdit();
        md.tornaAlParagrafo(it);
        return;
      }
      if (mod && (k === 'b' || k === 'i' || k === 'u')) {
        ev.preventDefault();
        md.withSel(() => md.toggleProp(k));
        return;
      }
      if (md.scorciatoia(ev)) return;
      // in una cella di tabella: Tab passa alla cella dopo, Maiusc+Tab a quella prima (come in Excel)
      if (ev.key === 'Tab' && it.kind === 'cell') {
        const nx = md.cellaVicina(it, ev.shiftKey ? -1 : 1);
        if (nx) {
          ev.preventDefault();
          finishEdit();
          md.selId = nx.id;
          md.render();
          startTextEdit(nx);
          requestAnimationFrame(() => {
            if (md.editing?.it === nx) {
              const n = md.textOf(nx.runs).length;
              md.setOffsets(md.editing.el, 0, n);
              md.savedSel = [0, n];
            }
          });
        }
        return;
      }
      if (mod && k === 'f') {
        ev.preventDefault();
        md.findReplace();
        return;
      }
      // dal bordo del paragrafo le frecce passano a quello sopra o sotto; Backspace all'inizio e Canc alla fine uniscono
      // due paragrafi (come in Word)
      if (md.frecciaAlBordo(ev, it, el) || md.uniscoParagrafi(ev, it, el) || md.dividoParagrafo(ev, it, el)) return;
      // scrittura dal vivo su una scansione: frecce su/giù e Inizio/Fine seguono le righe che si vedono (non il testo nascosto);
      // con Maiusc si estende la selezione
      if (md.live && md.live.it === it && md.live.map && !mod && !ev.altKey && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ev.key)) {
        const o = md.selOffsets(el);
        if (o) {
          const M = md.live.map,
            lo = Math.min(o[0], o[1]),
            hi = Math.max(o[0], o[1]);
          const caret = lo === hi ? lo : ev.key === 'ArrowUp' || ev.key === 'Home' ? lo : hi,
            anchor = lo === hi ? lo : caret === lo ? hi : lo;
          const at = liveAt(caret);
          if (at) {
            const mid = (at.top + at.bot) / 2;
            const lines = [...new Map(M.filter(c => c && !c.nl).map(c => [c.li, c])).values()]
              .map(c => ({ li: c.li, y: (c.top + c.bot) / 2 }))
              .sort((a, b) => a.y - b.y);
            const curI = lines.reduce((bi, l, i) => (Math.abs(l.y - mid) < Math.abs(lines[bi].y - mid) ? i : bi), 0),
              cur = lines[curI];
            let kk = null;
            if (ev.key === 'Home' || ev.key === 'End') {
              const idx = M.map((c, i) => (c && !c.nl && c.li === cur.li ? i : -1)).filter(i => i >= 0);
              if (idx.length) kk = ev.key === 'Home' ? idx[0] : idx[idx.length - 1] + 1;
            } else {
              if (!(md.live.goalX >= 0) || md.live.goalAt !== caret) md.live.goalX = at.x;
              const tgt = lines[curI + (ev.key === 'ArrowUp' ? -1 : 1)];
              kk = tgt ? liveOffsetAt({ x: md.live.goalX, y: tgt.y }) : ev.key === 'ArrowUp' ? 0 : liveText(el).length;
            }
            if (kk != null) {
              ev.preventDefault();
              if (ev.shiftKey) md.setOffsets(el, Math.min(anchor, kk), Math.max(anchor, kk));
              else md.setOffsets(el, kk, kk);
              md.savedSel = md.selOffsets(el);
              md.live.goalAt = ev.key === 'Home' || ev.key === 'End' ? -1 : kk;
              liveCaret();
              return;
            }
          }
        }
      }
      // Invio divide il paragrafo (md.dividoParagrafo); qui Maiusc+Invio, e Invio dove non si divide (scansioni, celle), va a
      // capo nello stesso; Ctrl/⌘+Invio (o Esc, o un clic fuori) conferma
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (mod) {
          el.blur();
          finishEdit();
          return;
        }
        document.execCommand('insertText', false, '\n');
      }
    });
    el.addEventListener('paste', ev => {
      ev.preventDefault();
      const t = ev.clipboardData.getData('text/plain');
      if (t) document.execCommand('insertText', false, t.replace(/\r\n?/g, '\n'));
    });
    el.addEventListener('drop', ev => ev.preventDefault());
    // il testo sotto si sposta mentre scrivi, e se non sta più passa alla pagina dopo (flusso-indietro.js)
    el.addEventListener('input', () => md.scorriVivo?.());
    el.addEventListener('blur', ev => {
      const to = ev.relatedTarget;
      if (to && (md.rib.contains(to) || md.propsEl.contains(to) || md.pop?.contains(to))) return;
      setTimeout(() => {
        if (
          md.editing &&
          md.editing.el === el &&
          document.activeElement !== el &&
          !md.rib.contains(document.activeElement) &&
          !md.pop?.contains(document.activeElement)
        )
          finishEdit();
      }, 0);
    });
    md.drawProps();
    md.updateRibbon();
  }
  function finishEdit({ keep = false } = {}) {
    if (!md.editing) return;
    liveStop();
    const E = md.editing,
      { it, el, fondo0, richiamati } = E;
    md.editing = null;
    md.activeId = null;
    md.savedSel = null;
    it.runs = md.readRuns(el, it.def);
    const loc = md.find(it.id);
    if (loc) {
      md.relayout(it);
      // (una cella: la sua riga si allunga o torna com'era, e il testo sotto la tabella scende o risale: celle.js)
      if (it.kind === 'cell' || it.inGrid || it.in) md.cellaCresce(E, false);
      // (anche un paragrafo svuotato: il testo sotto risale e quello passato alla pagina dopo torna su)
      md.faiScendere(it, fondo0);
      // (una cella di una tabella di file360 resta anche tornata com'era: la sua riga può essersi spostata)
      if (it.srcs?.length && md.untouched(it) && !keep && !it.inGrid) {
        md.removeItem(it.id);
        md.selId = null;
      } else if (!md.textOf(it.runs).trim() && !it.srcs?.length) {
        md.removeItem(it.id);
        md.selId = null;
        md.commit();
      } else md.commit();
      // (il testo tornato su mentre cancellavi può aver lasciato vuota una pagina aggiunta)
      if (richiamati) md.pagineVuote?.();
      delete it._fresh;
      md.rememberStyle(it);
    }
    md.render();
    md.drawProps();
    md.updateRibbon();
    md.endLive();
  }

  /* ---------- tabelle, immagini, firma ---------- */
  function addTable(rows, cols) {
    finishEdit();
    const pi = md.viewer.page - 1,
      W = md.viewer.vw,
      H = md.viewer.vh;
    const w = Math.min(W - 100, cols * 90),
      hh = rows * 22;
    // sotto l'ultimo testo della pagina, se c'è spazio; altrimenti al centro
    const bottom = Math.max(
      0,
      ...(md.pageData.get(pi)?.blocks || []).map(b => b.y + b.h),
      ...md.items[pi].filter(x => x.type !== 'cover').map(x => (x.y ?? 0) + (x.h ?? 0)),
    );
    const y = bottom + 24 + hh < H - 40 ? bottom + 24 : Math.min(H - hh - 40, H * 0.4);
    const g = { id: md.nid(), type: 'grid', x: (W - w) / 2, y, w, h: hh, rows, cols, cw: Array(cols).fill(1 / cols), color: '#111111', stroke: 0.8 };
    md.items[pi].push(g);
    md.selId = g.id;
    md.commit();
    md.setMode('edittext');
    toast('Tabella inserita: clicca in una cella per scrivere, trascinala per spostarla');
  }
  async function addImage(file, opts = {}) {
    if (file.name !== 'firma.png') {
      Busy.show('Lettura dell’immagine…');
      try {
        const fr = (await decodeImageFile(file))[0];
        if (!(fr.type === 'png' || (fr.type === 'jpg' && fr.exif === 1))) {
          const im = await loadImage(fr.url);
          const c = h('canvas', { width: im.naturalWidth, height: im.naturalHeight });
          c.getContext('2d').drawImage(im, 0, 0);
          const png = fr.type === 'jpg';
          file = new File([await canvasToBytes(c, png ? 'image/jpeg' : 'image/png', 0.92)], stripExt(file.name) + (png ? '.jpg' : '.png'), {
            type: png ? 'image/jpeg' : 'image/png',
          });
        } else file = new File([fr.blob], file.name, { type: fr.type === 'png' ? 'image/png' : 'image/jpeg' });
        URL.revokeObjectURL(fr.url);
      } finally {
        Busy.hide();
      }
    }
    const url = await new Promise(r => {
      const fr = new FileReader();
      fr.onload = () => r(fr.result);
      fr.readAsDataURL(file);
    });
    const img = await loadImage(url);
    const id = 'img' + ++md.uid;
    md.imgStore.set(id, { url, file });
    const pi = md.viewer.page - 1,
      W = md.viewer.vw,
      H = md.viewer.vh;
    const w = Math.min(opts.width || W * 0.35, img.naturalWidth * 0.75),
      hh = (w * img.naturalHeight) / img.naturalWidth;
    const it = { id: md.nid(), type: 'img', img: id, x: (W - w) / 2, y: opts.y ?? (H - hh) / 2, w, h: hh };
    if (opts.y != null) it.x = W - w - 60;
    // trascinata dal computer sulla pagina: centrata dove la lasci (dentro la pagina)
    const r = opts.punto && md.ov.getBoundingClientRect();
    if (r && opts.punto.clientX >= r.left && opts.punto.clientX <= r.right && opts.punto.clientY >= r.top && opts.punto.clientY <= r.bottom) {
      it.x = Math.max(0, Math.min(W - w, (opts.punto.clientX - r.left) / md.viewer.cur - w / 2));
      it.y = Math.max(0, Math.min(H - hh, (opts.punto.clientY - r.top) / md.viewer.cur - hh / 2));
    }
    md.items[pi].push(it);
    md.selId = it.id;
    md.commit();
    md.setMode('select');
    toast('Immagine inserita: trascinala dove vuoi, ridimensiona dall’angolo');
  }
  async function signatureDialog() {
    const url = await FillKit.signatureDialog();
    if (!url) return;
    const bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
    await addImage(new File([bytes], 'firma.png', { type: 'image/png' }), { width: 150, y: md.viewer.vh - 160 });
  }

  Object.assign(md, {
    mRefs,
    mSet,
    refOfEl,
    refOf,
    multiEls,
    paintMulti,
    mTake,
    compSoon,
    mDrag,
    marquee,
    mDelete,
    cropOf,
    cropEls,
    cropDown,
    setCrop,
    cropPanel,
    hoverGrip,
    nearGrip,
    liveText,
    liveRedraw,
    liveCaret,
    liveOffsetAt,
    liveHit,
    scanStatEl,
    startTextEdit,
    finishEdit,
    addTable,
    addImage,
    signatureDialog,
  });
}
