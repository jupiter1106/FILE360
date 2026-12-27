import { seg, toast } from '../app/avvio.js';
import { FattureKit } from '../app/fatture-kit.js';
import { h, ic } from '../app/fondamenta.js';
import { Mappa } from '../mappa.js';
/* Analisi vendite: grafici per mese, la mappa d'Italia e la mappa stradale con la sua barra, la selezione con i dettagli */
export function venditeMappa(vd) {
  // vendite (blu) e acquisti (arancio) per mese, una coppia di barre per mese; la linea è la differenza
  function dueSerie(dati, { h: H = 260, desc = '', meta = false } = {}) {
    const W = vd.larg(meta),
      padL = 52,
      padB = 26,
      padT = 12,
      n = dati.length || 1,
      max = Math.max(1, ...dati.map(d => Math.max(d.vendite, d.acquisti))),
      min = Math.min(0, ...dati.map(d => d.saldo));
    const ih = H - padB - padT,
      yv = v => padT + (ih * (max - v)) / (max - min),
      bw = (W - padL) / n,
      z = yv(0);
    const svg = vd.S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vd-chart', role: 'img', 'aria-label': desc });
    for (const t of [min, 0, max / 2, max].filter((v, i, a) => a.indexOf(v) === i && (v >= 0 || -v > (max - min) * 0.12)))
      svg.append(
        vd.S('line', { x1: padL, x2: W, y1: yv(t), y2: yv(t), class: 'vd-grid' }),
        vd.S('text', { x: padL - 6, y: yv(t) + 4, class: 'vd-ax', 'text-anchor': 'end' }, vd.corto(t)),
      );
    const pts = [];
    dati.forEach((d, i) => {
      const x = padL + i * bw,
        w = Math.max(1, (bw - 3) / 2);
      if (d.vendite > 0)
        svg.append(vd.S('rect', { x: x + 1, y: yv(d.vendite), width: w, height: Math.max(0, z - yv(d.vendite)), class: 'vd-bar', rx: Math.min(2, w / 2) }));
      if (d.acquisti > 0)
        svg.append(
          vd.S('rect', { x: x + 1 + w, y: yv(d.acquisti), width: w, height: Math.max(0, z - yv(d.acquisti)), class: 'vd-bar2', rx: Math.min(2, w / 2) }),
        );
      pts.push([x + bw / 2, yv(d.saldo)]);
      if (n * 34 <= W || d.k.endsWith('-01') || i === 0)
        svg.append(
          vd.S(
            'text',
            { x: x + bw / 2, y: H - 8, class: 'vd-ax', 'text-anchor': 'middle' },
            d.k.endsWith('-01') || i === 0 ? `${vd.V.MESI3[+d.k.slice(5) - 1]} ${d.k.slice(2, 4)}` : vd.V.MESI3[+d.k.slice(5) - 1],
          ),
        );
      const hit = vd.S('rect', {
        x,
        y: padT,
        width: bw,
        height: ih + 4,
        class: 'vd-hit',
        tabindex: '0',
        role: 'img',
        'aria-label': `${d.nome}: vendite ${vd.eur(d.vendite)}, acquisti ${vd.eur(d.acquisti)}, differenza ${vd.eur(d.saldo)}`,
      });
      const info = () => [
        h('b', {}, d.nome),
        h('div', {}, `Vendite ${vd.eur(d.vendite)}`),
        h('div', {}, `Acquisti ${vd.eur(d.acquisti)}`),
        h('div', { class: 'muted' }, `Differenza ${vd.eur(d.saldo)}`),
      ];
      hit.addEventListener('pointerenter', e => vd.mostraTip(e, info()));
      hit.addEventListener('pointermove', e => vd.mostraTip(e, [...vd.tip.childNodes]));
      hit.addEventListener('pointerleave', vd.nascondiTip);
      hit.addEventListener('focus', e => vd.mostraTip(e, info()));
      hit.addEventListener('blur', vd.nascondiTip);
      svg.append(hit);
    });
    if (pts.length > 1) {
      svg.append(vd.S('polyline', { points: pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' '), class: 'vd-sal' }));
      for (const [x, y] of pts) svg.append(vd.S('circle', { cx: x, cy: y, r: 2.2, class: 'vd-sald' }));
    }
    svg.append(vd.S('line', { x1: padL, x2: W, y1: z, y2: z, class: 'vd-base' }));
    return h(
      'div',
      { class: 'vd-chartw' },
      svg,
      h(
        'div',
        { class: 'vd-legr' },
        h('span', {}, h('i', { class: 'vd-legc v' }), 'Vendite'),
        h('span', {}, h('i', { class: 'vd-legc a' }), 'Acquisti'),
        h('span', {}, '— differenza'),
      ),
    );
  }
  function linea(pts, { w = 120, h: H = 28 } = {}) {
    if (pts.length < 2) return null;
    const xs = pts.map(p => p[0]),
      ys = pts.map(p => p[1]),
      x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    const X = x => 2 + ((x - x0) / Math.max(1, x1 - x0)) * (w - 4),
      Y = y => H - 3 - ((y - y0) / Math.max(1e-9, y1 - y0)) * (H - 6);
    return vd.S(
      'svg',
      { viewBox: `0 0 ${w} ${H}`, class: 'vd-spark', 'aria-hidden': 'true' },
      vd.S('polyline', { points: pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' '), class: 'vd-line' }),
    );
  }

  /* chi si vede sulla mappa: clienti, fornitori o tutti e due (quando ci sono vendite e acquisti) */
  const haC = () => vd.D.fatture.length > 0,
    haF = () => !!vd.A?.acq;
  const chi = () => (haC() && haF() ? vd.st.chi : haF() ? 'fornitori' : 'clienti');
  const insiemi = (c = chi()) => [haC() && c !== 'fornitori' ? 'clienti' : null, haF() && c !== 'clienti' ? 'fornitori' : null].filter(Boolean);
  const TV = c => (c === 'fornitori' ? vd.A.acq.terr : vd.A); // territorio di clienti o fornitori, con gli stessi campi
  const ENT = c => (c === 'fornitori' ? vd.A.acq.fornitori : vd.A.clienti);
  const val = e => e.fatt ?? e.spesa ?? 0;
  const W = c =>
    c === 'fornitori'
      ? { uno: 'fornitore', tanti: 'fornitori', val: 'acquisti', Val: 'Acquisti', tipo: 'fornitore' }
      : { uno: 'cliente', tanti: 'clienti', val: 'fatturato', Val: 'Fatturato', tipo: 'cliente' };
  const nn = (n, c) => `${n} ${n === 1 ? W(c).uno : W(c).tanti}`;
  const sedeT = () => (vd.A.distanze?.sede ? vd.A : vd.A.acq?.terr?.distanze?.sede ? vd.A.acq.terr : null);

  function mappa({ grande = false } = {}) {
    if (!vd.GEO) return h('div', { class: 'hint' }, 'Mappa non disponibile.');
    const vis = insiemi(),
      cProv = vis.length === 1 ? vis[0] : vd.st.modo === 'province' && chi() === 'fornitori' ? 'fornitori' : 'clienti',
      T = TV(cProv);
    const svg = vd.S('svg', {
      viewBox: vd.vb.join(' '),
      class: 'vd-map' + (grande ? ' big' : '') + (vd.primaVolta ? ' entra' : ''),
      role: 'group',
      'aria-label': `Mappa dei ${vis.map(c => W(c).tanti).join(' e dei ')} in Italia`,
    });
    vd.primaVolta = false;
    const g = vd.S('g');
    svg.append(g);
    const provV = new Map(T.province.map(p => [p.s, p.fatt])),
      vals = T.province
        .map(p => p.fatt)
        .filter(v => v > 0)
        .sort((a, b) => a - b);
    const classe = v => {
      if (!(v > 0) || !vals.length) return 0;
      const q = vals.findIndex(x => x >= v) / vals.length;
      return 1 + Math.min(4, Math.floor(q * 5));
    };
    const provInfo = sig =>
      vis
        .map(c => {
          const ls = TV(c).luoghi.filter(l => l.prov === sig),
            n = ls.reduce((a, l) => a + l.clienti.length, 0);
          return n ? h('div', {}, `${nn(n, c)} · ${vd.eur(ls.reduce((a, l) => a + l.fatt, 0))}`) : null;
        })
        .filter(Boolean);
    for (const [sig, p] of Object.entries(vd.GEO.province)) {
      const c = vd.st.modo === 'province' ? classe(provV.get(sig)) : 0,
        el = vd.S('path', { d: p.d, class: `vd-prov c${c}` + (cProv === 'fornitori' && c ? ' f' : '') + (vd.st.prov === sig ? ' sel' : ''), 'data-s': sig });
      el.addEventListener('pointerenter', e => {
        const inf = provInfo(sig);
        vd.mostraTip(e, [h('b', {}, `${p.n} (${sig})`), ...(inf.length ? inf : [h('div', {}, 'Nessuno qui')]), h('div', { class: 'muted' }, p.r)]);
      });
      el.addEventListener('pointermove', e => {
        vd.tip.style.left = `${Math.min(innerWidth - 240, e.clientX + 14)}px`;
        vd.tip.style.top = `${e.clientY - 10}px`;
      });
      el.addEventListener('pointerleave', vd.nascondiTip);
      el.addEventListener('click', () => {
        if (moved) return;
        seleziona({ tipo: 'prov', k: sig });
      });
      g.append(el);
    }
    for (const d of Object.values(vd.GEO.reg)) g.append(vd.S('path', { d, class: 'vd-reg' }));
    const sc = vd.vb[2] / vd.GEO.proj.w; // a ingrandimento maggiore, segni più sottili
    const sd = sedeT()?.distanze?.sede;
    if (sd) {
      const perKm =
        vd.GEO.proj.k /
        6371 /
        Math.cos(
          (() => {
            const P = vd.GEO.proj,
              Y0 = Math.log(Math.tan(Math.PI / 4 + (P.lat1 * Math.PI) / 360));
            return 2 * Math.atan(Math.exp(Y0 - sd.y / P.k)) - Math.PI / 2;
          })(),
        );
      for (const r of [50, 100])
        g.append(
          vd.S('circle', { cx: sd.x, cy: sd.y, r: r * perKm, class: 'vd-ring', 'stroke-width': 1.2 * sc }),
          vd.S('text', { x: sd.x + r * perKm * 0.72, y: sd.y - r * perKm * 0.72, class: 'vd-ringl', 'font-size': 11 * sc }, `${r} km`),
        );
    }
    if (vd.st.modo !== 'province') {
      const tuttiL = vis.flatMap(c => TV(c).luoghi.map(l => ({ l, c }))).filter(x => x.l.fatt > 0),
        max = Math.max(1, ...tuttiL.map(x => x.l.fatt));
      const raggio = l => (3 + 24 * Math.sqrt(l.fatt / max)) * Math.sqrt(sc),
        rCli = new Map(tuttiL.filter(x => x.c === 'clienti').map(x => [x.l.k, raggio(x.l)]));
      tuttiL
        .sort((a, b) => b.l.fatt - a.l.fatt)
        .forEach(({ l, c: cc }, i) => {
          const r = raggio(l),
            on = vd.st.sel?.tipo === 'luogo' && vd.st.sel.k === l.k && (vd.st.sel.chi || 'clienti') === cc;
          // nello stesso Comune di clienti, il cerchio dei fornitori si sposta di lato: si toccano tutti e due
          const dx = cc === 'fornitori' && rCli.has(l.k) ? (rCli.get(l.k) + r) * 0.62 : 0;
          const el = vd.S('circle', {
            cx: l.x + dx,
            cy: l.y,
            r,
            class: 'vd-dot' + (cc === 'fornitori' ? ' f' : '') + (on ? ' sel' : ''),
            style: `--i:${Math.min(i, 60)}`,
            'stroke-width': 1.5 * sc,
            tabindex: '0',
            role: 'button',
            'aria-label': `${l.comune}: ${nn(l.clienti.length, cc)}, ${vd.eur(l.fatt)}`,
          });
          const info = () => [
            h('b', {}, `${l.comune} (${l.prov})`),
            h('div', {}, `${vd.eur(l.fatt)} · ${nn(l.clienti.length, cc)}`),
            h(
              'div',
              { class: 'muted' },
              l.clienti
                .slice(0, 3)
                .map(c => c.nome)
                .join(', ') + (l.clienti.length > 3 ? '…' : ''),
            ),
          ];
          el.addEventListener('pointerenter', e => vd.mostraTip(e, info()));
          el.addEventListener('pointermove', e => {
            vd.tip.style.left = `${Math.min(innerWidth - 240, e.clientX + 14)}px`;
            vd.tip.style.top = `${e.clientY - 10}px`;
          });
          el.addEventListener('pointerleave', vd.nascondiTip);
          el.addEventListener('focus', e => vd.mostraTip(e, info()));
          el.addEventListener('blur', vd.nascondiTip);
          el.addEventListener('click', e => {
            e.stopPropagation();
            if (!moved) seleziona({ tipo: 'luogo', k: l.k, chi: cc });
          });
          el.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              seleziona({ tipo: 'luogo', k: l.k, chi: cc });
            }
          });
          g.append(el);
        });
    }
    if (sd) {
      const k = 7 * Math.sqrt(sc);
      g.append(
        vd.S(
          'path',
          { d: `M${sd.x} ${sd.y - k}l${k} ${k}l${-k} ${k}l${-k} ${-k}z`, class: 'vd-sede', 'stroke-width': 1.5 * sc },
          vd.S('title', {}, `Sede: ${sd.comune}`),
        ),
      );
    }
    // zoom con la rotella e con i pulsanti (animato), spostamento trascinando; doppio clic per avvicinarsi
    let moved = false,
      drag = null,
      anim = 0;
    const lim = nv => {
      const W0 = vd.GEO.proj.w,
        H0 = vd.GEO.proj.h;
      nv[2] = Math.max(W0 / 14, Math.min(W0, nv[2]));
      nv[3] = (nv[2] * H0) / W0;
      nv[0] = Math.max(-W0 * 0.1, Math.min(W0 * 1.1 - nv[2], nv[0]));
      nv[1] = Math.max(-H0 * 0.1, Math.min(H0 * 1.1 - nv[3], nv[1]));
      return nv;
    };
    const set = nv => {
      vd.vb = lim(nv);
      svg.setAttribute('viewBox', vd.vb.join(' '));
    };
    const vaiA = (nv, ms = 260) => {
      cancelAnimationFrame(anim);
      const da = [...vd.vb],
        a = lim(nv);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        set(a);
        redrawSoon();
        return;
      }
      const t0 = performance.now();
      const passo = t => {
        const x = Math.max(0, Math.min(1, (t - t0) / ms)),
          e = 1 - Math.pow(1 - x, 3);
        set(da.map((v, i) => v + (a[i] - v) * e));
        if (x < 1) anim = requestAnimationFrame(passo);
        else redrawSoon();
      };
      anim = requestAnimationFrame(passo);
    };
    const zoom = (f, cx, cy, ms) => {
      const nw = vd.vb[2] / f;
      vaiA([cx - (cx - vd.vb[0]) / f, cy - (cy - vd.vb[1]) / f, nw, 0], ms);
    };
    svg.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        const r = svg.getBoundingClientRect(),
          cx = vd.vb[0] + ((e.clientX - r.left) / r.width) * vd.vb[2],
          cy = vd.vb[1] + ((e.clientY - r.top) / r.height) * vd.vb[3];
        zoom(e.deltaY < 0 ? 1.3 : 1 / 1.3, cx, cy, 180);
      },
      { passive: false },
    );
    svg.addEventListener('dblclick', e => {
      const r = svg.getBoundingClientRect();
      zoom(1.8, vd.vb[0] + ((e.clientX - r.left) / r.width) * vd.vb[2], vd.vb[1] + ((e.clientY - r.top) / r.height) * vd.vb[3]);
    });
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, vb: [...vd.vb] };
      moved = false;
    });
    svg.addEventListener('pointermove', e => {
      if (!drag) return;
      const r = svg.getBoundingClientRect(),
        dx = ((e.clientX - drag.x) / r.width) * drag.vb[2],
        dy = ((e.clientY - drag.y) / r.height) * drag.vb[3];
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) {
        moved = true;
        svg.classList.add('drag');
        svg.setPointerCapture?.(e.pointerId);
      }
      if (moved) set([drag.vb[0] - dx, drag.vb[1] - dy, drag.vb[2], 0]);
    });
    svg.addEventListener('pointerup', () => {
      drag = null;
      svg.classList.remove('drag');
      setTimeout(() => {
        moved = false;
      }, 0);
    });
    const ctr = h(
      'div',
      { class: 'vd-mapctl' },
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn',
          title: 'Ingrandisci',
          'aria-label': 'Ingrandisci la mappa',
          onclick: () => zoom(1.5, vd.vb[0] + vd.vb[2] / 2, vd.vb[1] + vd.vb[3] / 2),
        },
        ic('zoomin', 18),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn',
          title: 'Rimpicciolisci',
          'aria-label': 'Rimpicciolisci la mappa',
          onclick: () => zoom(1 / 1.5, vd.vb[0] + vd.vb[2] / 2, vd.vb[1] + vd.vb[3] / 2),
        },
        ic('zoomout', 18),
      ),
      h(
        'button',
        { type: 'button', class: 'icon-btn', title: 'Tutta Italia', 'aria-label': 'Mostra tutta Italia', onclick: () => vaiA([0, 0, vd.GEO.proj.w, 0], 420) },
        ic('fit', 18),
      ),
    );
    const legenda =
      vd.st.modo === 'province'
        ? h(
            'div',
            { class: 'vd-leg' },
            h('span', {}, `${W(cProv).Val} per provincia`),
            h(
              'span',
              { class: 'vd-ramp' + (cProv === 'fornitori' ? ' f' : '') },
              [1, 2, 3, 4, 5].map(i => h('i', { class: 'c' + i })),
            ),
            h('span', { class: 'muted' }, 'meno → più'),
          )
        : h(
            'div',
            { class: 'vd-leg' },
            ...vis
              .map(c => [h('i', { class: 'vd-legdot' + (c === 'fornitori' ? ' f' : '') }), h('span', {}, c === 'fornitori' ? 'Fornitori' : 'Clienti')])
              .flat(),
            h('span', { class: 'muted' }, 'un cerchio per Comune, grande come il valore'),
            sd ? [h('i', { class: 'vd-legsede' }), h('span', {}, `Sede (${sd.comune})`)] : null,
          );
    return h('div', { class: 'vd-mapw' }, svg, ctr, legenda, h('div', { class: 'vd-fonte muted' }, vd.GEO.fonte));
  }

  const redrawSoon = () => {
    clearTimeout(vd.rdT);
    vd.rdT = setTimeout(() => {
      const old = vd.main.querySelector('.vd-mapw');
      if (old) old.replaceWith(mappa({ grande: old.querySelector('svg')?.classList.contains('big') }));
    }, 160);
  };

  const statoGL = t => {
    if (vd.GL.stato) {
      vd.GL.stato.textContent = t;
      vd.GL.stato.hidden = !t;
    }
  };
  const gid = s => (s?.tipo === 'cliente' ? 'c:' + s.k : s?.tipo === 'fornitore' ? 'f:' + s.k : '');
  async function geocodifica() {
    if (typeof Mappa === 'undefined') return;
    await Mappa.riprendi(false);
    const visti0 = new Set(),
      tutti = [...vd.D.clienti.values(), ...vd.D.fornitori.values()].filter(
        c => c.luogo && !c.luogo.estero && c.luogo.x != null && !visti0.has(c.key) && visti0.add(c.key),
      );
    const provs = [...new Set([...tutti.map(c => c.luogo.prov), vd.D.me?.luogo?.prov].filter(Boolean))];
    if (Mappa.haCivici()) statoGL('Cerco gli indirizzi…');
    const I = new Map(await Promise.all(provs.map(async p => [p, Mappa.haCivici() ? await Mappa.indice(p) : null])));
    const pos = (L, via) => {
      const r = (L.prec === 'comune' || L.prec === 'cap') && via ? Mappa.cerca(I.get(L.prov), L.comune, L.prov, via) : null;
      if (r) return r;
      const [lon, lat] = vd.V.lonLat(L.x, L.y);
      return { lon, lat, prec: L.prec };
    };
    vd.geoC.clear();
    const visti = new Map();
    for (const c of tutti) {
      const g = pos(c.luogo, c.via),
        k = `${g.lon.toFixed(5)},${g.lat.toFixed(5)}`,
        n = visti.get(k) || 0;
      visti.set(k, n + 1);
      if (n) {
        const a = n * 2.4,
          r = 0.00004 * Math.sqrt(n);
        g.lon += (r * Math.cos(a)) / Math.cos((g.lat * Math.PI) / 180);
        g.lat += r * Math.sin(a);
      } // stesso edificio: i punti si affiancano
      vd.geoC.set(c.key, g);
    }
    vd.sedeGL = vd.D.me?.luogo?.x != null ? { ...pos(vd.D.me.luogo, vd.D.me.via), nome: vd.D.me.nome } : null;
    // le province da vedere in dettaglio: dove ci sono clienti o fornitori (prima quelle che valgono di più) e la sede
    const perProv = new Map(),
      conta = (c, v) => {
        const pr = c?.luogo?.estero ? null : c?.luogo?.prov;
        if (pr) perProv.set(pr, (perProv.get(pr) || 0) + Math.abs(v || 0) + 1);
      };
    for (const f of vd.D.fatture) conta(vd.D.clienti.get(f.cli), f.imp);
    for (const f of vd.D.acquisti) conta(vd.D.fornitori.get(f.forn), f.imp);
    vd.GL.prov = [...perProv.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    vd.GL.provSede = vd.D.me?.luogo?.prov || null;
  }
  function puntiGL() {
    const out = [];
    for (const c of insiemi('tutti'))
      for (const e of ENT(c)) {
        const g = vd.geoC.get(e.key);
        if (!g) continue;
        const v = val(e),
          forn = c === 'fornitori';
        out.push({
          id: (forn ? 'f:' : 'c:') + e.key,
          tipo: forn ? 'f' : 'c',
          nome: e.nome,
          lon: g.lon,
          lat: g.lat,
          f: v,
          prec: g.prec,
          prov: e.luogo?.prov,
          comune: e.luogo?.comune || '',
          tip: () =>
            h(
              'div',
              { class: 'vd-popt' },
              h('span', { class: 'vd-popk' + (forn ? ' f' : '') }, forn ? 'Fornitore' : 'Cliente'),
              h('b', {}, e.nome),
              h('div', {}, `${vd.eur(v)} · ${e.n} ${e.n === 1 ? 'fattura' : 'fatture'}`),
              forn
                ? e.voci?.[0]
                  ? h(
                      'div',
                      { class: 'muted' },
                      `Compri: ${e.voci
                        .slice(0, 2)
                        .map(x => x.desc)
                        .join(', ')}`,
                    )
                  : null
                : e.prodotti?.[0]
                  ? h(
                      'div',
                      { class: 'muted' },
                      `Compra: ${e.prodotti
                        .slice(0, 2)
                        .map(x => x.desc)
                        .join(', ')}`,
                    )
                  : null,
              h('div', { class: 'muted' }, `${e.luogo?.comune || ''} · ${vd.PREC[g.prec] || ''}`),
            ),
        });
      }
    return out;
  }
  function provValGL() {
    const o = {};
    for (const c of insiemi('tutti'))
      for (const l of TV(c).luoghi) {
        const x = o[l.prov] || (o[l.prov] = { nome: geo().prov?.[l.prov]?.n || l.prov, c: 0, nc: 0, f: 0, nf: 0 });
        if (c === 'fornitori') {
          x.f += l.fatt;
          x.nf += l.clienti.length;
        } else {
          x.c += l.fatt;
          x.nc += l.clienti.length;
        }
      }
    return o;
  }
  const geo = () => vd.V.geo();
  function zonaGL(ps) {
    if (!vd.GL.zona) return;
    const blocco = (c, l) => {
      const tot = l.reduce((a, p) => a + Math.max(0, p.f), 0),
        totT = ENT(c).reduce((a, e) => a + Math.max(0, val(e)), 0),
        top = [...l].sort((a, b) => b.f - a.f).slice(0, 6);
      return h(
        'div',
        { class: 'vd-zb' + (c === 'fornitori' ? ' f' : '') },
        h(
          'div',
          { class: 'vd-zbh' },
          h('span', {}, c === 'fornitori' ? 'Fornitori' : 'Clienti'),
          h('b', {}, vd.eur(tot)),
          h('small', {}, ` · ${l.length} · ${vd.pct(tot / Math.max(1, totT))} del totale`),
        ),
        top.length
          ? h(
              'ul',
              { class: 'vd-cl' },
              top.map(p =>
                h(
                  'li',
                  {},
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'vd-clb',
                      onclick: () => {
                        seleziona({ tipo: p.tipo === 'f' ? 'fornitore' : 'cliente', k: p.id.slice(2) });
                        vd.GL.inst?.vola(p.id);
                      },
                    },
                    h('b', {}, p.nome),
                    h('span', {}, vd.eur(p.f)),
                  ),
                ),
              ),
            )
          : h('p', { class: 'muted small' }, 'Nessuno in questa zona.'),
      );
    };
    const vis = insiemi();
    vd.GL.zona.replaceChildren(
      h('h3', {}, 'Nella zona che vedi'),
      ...vis.map(c =>
        blocco(
          c,
          ps.filter(p => (p.tipo === 'f') === (c === 'fornitori')),
        ),
      ),
    );
  }
  function precGL() {
    if (!vd.GL.prec) return;
    const n = {};
    for (const p of puntiGL()) n[p.prec] = (n[p.prec] || 0) + 1;
    const righe = ['civico', 'stimato', 'via', 'comune', 'cap', 'provincia']
      .filter(k => n[k])
      .map(k => h('li', {}, h('b', {}, String(n[k])), ` ${vd.PREC[k]}`));
    const pv = vd.GL.inst?.province || [];
    vd.GL.prec.replaceChildren(
      h('h3', {}, 'Precisione delle posizioni'),
      righe.length ? h('ul', { class: 'vd-precl' }, righe) : h('p', { class: 'muted small' }, '—'),
      vd.GL.inst?.regione
        ? h(
            'p',
            { class: 'small vd-provd' },
            h('b', {}, `Solo ${vd.GL.inst.regione}`),
            `: sono tutti in questa regione, quindi la mappa mostra lei sola${pv.length ? `, con strade ed edifici delle sue ${pv.length} province` : ''}. Il resto d’Italia non si scarica.`,
          )
        : pv.length
          ? h(
              'p',
              { class: 'small vd-provd' },
              h('b', {}, `Strade ed edifici in ${pv.length} ${pv.length === 1 ? 'provincia' : 'province'}`),
              `, quelle dove hai clienti o fornitori: ${pv.slice(0, 12).join(', ')}${pv.length > 12 ? '…' : ''}. Il resto d’Italia è d’insieme: si scarica solo ciò che serve.`,
            )
          : null,
      h(
        'p',
        { class: 'muted small' },
        Mappa.haCivici()
          ? 'Gli indirizzi si cercano su questo dispositivo, nell’indice dei numeri civici di OpenStreetMap: nessun indirizzo viene inviato.'
          : 'Senza l’indice degli indirizzi clienti e fornitori stanno al centro del Comune scritto in fattura.',
      ),
    );
  }
  function avvisoGL() {
    if (!vd.GL.avviso) return;
    const det = vd.GL.inst ? vd.GL.inst.dettaglio : Mappa.haDettaglio(),
      civ = Mappa.haCivici();
    if (det && civ) {
      vd.GL.avviso.hidden = true;
      return;
    }
    const sceglie = async () => {
      const n = await Mappa.scegliCartella();
      if (!n) return toast('Nella cartella scelta non c’è la mappa: serve la cartella «mappa-italia» (italia.pmtiles e la cartella civici).', 'error');
      vd.GL.pronto = null;
      vd.GL.rifai = true;
      avviaGL();
    };
    const riapri = async () => {
      if (await Mappa.riprendi(true)) {
        vd.GL.pronto = null;
        vd.GL.rifai = true;
        avviaGL();
      }
    };
    vd.GL.avviso.hidden = false;
    vd.GL.avviso.replaceChildren(
      h(
        'div',
        {},
        h('b', {}, !det ? 'Vedi l’Italia d’insieme.' : 'Mappa dettagliata senza indirizzi.'),
        ' ',
        !det
          ? 'Per strade ed edifici delle province dove lavori scegli la cartella «mappa-italia»: resta su questo dispositivo e funziona senza rete.'
          : 'Per mettere clienti e fornitori sul numero civico serve anche la cartella «civici».',
      ),
      h(
        'div',
        { class: 'vd-acts' },
        h('button', { type: 'button', class: 'btn sm primary', onclick: sceglie }, ic('folder', 15), 'Scegli la cartella della mappa'),
        vd.GL.ricordata ? h('button', { type: 'button', class: 'btn sm', onclick: riapri }, 'Riapri l’ultima cartella') : null,
      ),
    );
  }
  // la barra sopra la mappa stradale: cerca, chi mostrare, tutta l'area, la sede, il giro dei principali, i collegamenti
  function barraGL() {
    const ris = h('ul', { class: 'vd-glris', role: 'listbox', hidden: true });
    const inp = h('input', {
      class: 'input vd-glq',
      type: 'search',
      placeholder: 'Cerca un cliente, un fornitore, un Comune',
      'aria-label': 'Cerca sulla mappa',
      autocomplete: 'off',
      value: vd.GL.cerca,
      oninput: () => {
        vd.GL.cerca = inp.value;
        const t = inp.value.trim().toLowerCase();
        const P =
          t.length < 2
            ? []
            : puntiGL()
                .filter(p => p.nome.toLowerCase().includes(t) || p.comune.toLowerCase().includes(t))
                .sort((a, b) => b.f - a.f)
                .slice(0, 8);
        ris.hidden = !P.length;
        ris.replaceChildren(
          ...P.map(p =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  role: 'option',
                  onclick: () => {
                    ris.hidden = true;
                    seleziona({ tipo: p.tipo === 'f' ? 'fornitore' : 'cliente', k: p.id.slice(2) });
                    vd.GL.inst?.vola(p.id);
                  },
                },
                h('i', { class: 'vd-legdot' + (p.tipo === 'f' ? ' f' : '') }),
                h('b', {}, p.nome),
                h('span', { class: 'muted' }, `${p.comune} · ${vd.eur(p.f)}`),
              ),
            ),
          ),
        );
      },
      onkeydown: e => {
        if (e.key === 'Enter') {
          ris.querySelector('button')?.click();
        } else if (e.key === 'Escape') ris.hidden = true;
      },
    });
    const giroBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn sm vd-glgiro',
        title: 'La mappa vola sui principali, uno dopo l’altro',
        onclick: () => {
          if (vd.GL.inst?.inGiro) return vd.GL.inst.fermaGiro();
          const top = puntiGL()
            .sort((a, b) => b.f - a.f)
            .slice(0, 8)
            .map(p => p.id);
          giroBtn.classList.add('on');
          giroBtn.lastChild.textContent = 'Ferma il giro';
          vd.GL.inst?.giro(top, {
            onPasso: id => seleziona({ tipo: id[0] === 'f' ? 'fornitore' : 'cliente', k: id.slice(2) }, true),
            onFine: () => {
              giroBtn.classList.remove('on');
              giroBtn.lastChild.textContent = 'Giro dei principali';
            },
          });
        },
      },
      ic('play', 15),
      h('span', {}, 'Giro dei principali'),
    );
    const raggiBtn = vd.sedeGL
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm' + (vd.GL.inst?.conRaggi !== false ? ' on' : ''),
            'aria-pressed': String(vd.GL.inst?.conRaggi !== false),
            title: 'Archi dalla sede a ogni cliente e fornitore',
            onclick: e => {
              const on = !vd.GL.inst?.conRaggi;
              vd.GL.inst?.raggi(on);
              e.currentTarget.classList.toggle('on', on);
              e.currentTarget.setAttribute('aria-pressed', String(on));
            },
          },
          ic('share', 15),
          'Collegamenti',
        )
      : null;
    return h(
      'div',
      { class: 'vd-glbar' },
      h('div', { class: 'vd-glcerca' }, ic('search', 16), inp, ris),
      haC() && haF()
        ? seg(
            [
              ['tutti', 'Tutti'],
              ['clienti', 'Clienti'],
              ['fornitori', 'Fornitori'],
            ],
            vd.st.chi,
            v => {
              vd.st.chi = v;
              vd.GL.inst?.mostra(v);
              zonaGL([]);
              vd.GL.inst?.map.fire('moveend');
              drawSideIfMap();
            },
          )
        : null,
      h('button', { type: 'button', class: 'btn sm', title: 'Inquadra tutti', onclick: () => vd.GL.inst?.tutta(true) }, ic('fit', 15), 'Tutta l’area'),
      vd.sedeGL ? h('button', { type: 'button', class: 'btn sm', title: 'Vola sulla sede', onclick: () => vd.GL.inst?.sede() }, ic('home', 15), 'Sede') : null,
      giroBtn,
      raggiBtn,
    );
  }
  const drawSideIfMap = () => {
    if (!vd.st.sel) drawSide();
  };
  function vistaGL() {
    if (!vd.GL.wrap) {
      vd.GL.box = h('div', { class: 'vd-gl', role: 'region', 'aria-label': 'Mappa stradale di clienti e fornitori' });
      vd.GL.stato = h('div', { class: 'vd-glst', role: 'status' }, 'Preparo la mappa…');
      vd.GL.avviso = h('div', { class: 'vd-glav', hidden: true });
      vd.GL.barra = h('div');
      vd.GL.wrap = h('div', { class: 'vd-glw' }, vd.GL.box, vd.GL.stato);
      vd.GL.zona = h('section', { class: 'vd-sec vd-zona' });
      vd.GL.prec = h('section', { class: 'vd-sec' });
    }
    return vd.GL.wrap;
  }
  function avviaGL() {
    vd.GL.coda = vd.GL.coda.then(async () => {
      if (vd.st.tab !== 'mappa' || vd.st.modo !== 'strade' || !vd.GL.box?.isConnected) return;
      try {
        if (!vd.GL.pronto) {
          vd.GL.pronto = geocodifica();
          vd.GL.rifai = true;
        }
        await vd.GL.pronto;
        if (vd.GL.ricordata == null) vd.GL.ricordata = await Mappa.ricordata();
        const P = puntiGL(),
          tema = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        if (vd.GL.inst && vd.GL.tema === tema && !vd.GL.rifai) {
          vd.GL.inst.map.resize();
          vd.GL.inst.aggiorna(P);
          vd.GL.inst.mostra(chi());
        } else {
          vd.GL.inst?.chiudi();
          vd.GL.inst = null;
          statoGL('Preparo la mappa…');
          vd.GL.inst = await Mappa.disegna(vd.GL.box, {
            punti: P,
            sede: vd.sedeGL,
            province: vd.GL.prov,
            provSede: vd.GL.provSede,
            provVal: provValGL(),
            tipi: chi(),
            raggi: P.length <= 600,
            onPunto: id => seleziona({ tipo: id[0] === 'f' ? 'fornitore' : 'cliente', k: id.slice(2) }),
            onZona: zonaGL,
            onProv: s => seleziona({ tipo: 'prov', k: s }, true),
          });
          vd.GL.tema = tema;
          vd.GL.rifai = false;
          vd.GL.box._mappa = vd.GL.inst;
          vd.GL.inst.map.resize();
          vd.GL.inst.tutta();
        }
        vd.GL.barra.replaceChildren(barraGL());
        vd.GL.inst.seleziona(gid(vd.st.sel));
        statoGL('');
        precGL();
        avvisoGL();
      } catch (e) {
        statoGL('La mappa stradale non si può mostrare su questo dispositivo: usa la vista per Comuni.');
        console.warn(e);
      }
    });
    return vd.GL.coda;
  }

  /* selezione: un Comune, una provincia, un cliente o un fornitore → dettagli nel pannello */
  function seleziona(s, quieto = false) {
    vd.st.sel = s;
    vd.GL.inst?.seleziona(gid(s));
    drawSide();
    vd.main.querySelectorAll('.vd-dot.sel').forEach(e => e.classList.remove('sel'));
    redrawSoon();
    if (!quieto && matchMedia('(max-width: 900px)').matches) vd.side.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const chipSeg = s => h('span', { class: `vd-seg s-${s.replace(/\s/g, '-')}`, title: vd.segInfo[s] || '' }, s);
  // il metodo di pagamento come etichetta (lo stesso disegno di Fatture elettroniche)
  const chipMetodo = cod => h('span', { html: FattureKit.pagChip(cod ? { codici: [cod], famiglia: FattureKit.tabelle.PAG_FAM[cod] || 'altro' } : null) });
  const metodiDi = lista => {
    const m = new Map();
    for (const f of lista)
      if (f.segno > 0)
        for (const k of f.metodo?.codici?.length ? f.metodo.codici : [f.modalita || ''])
          if (k) m.set(k, (m.get(k) || 0) + f.imp / Math.max(1, f.metodo?.codici?.length || 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const sulla = (tipo, key) =>
    vd.geoC.has(key) && typeof Mappa !== 'undefined' && Mappa.webgl()
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              const id = (tipo === 'fornitore' ? 'f:' : 'c:') + key;
              if (vd.st.tab !== 'mappa' || vd.st.modo !== 'strade') {
                vd.st.tab = 'mappa';
                vd.st.modo = 'strade';
                vd.drawMain();
                avviaGL().then(() => vd.GL.inst?.vola(id));
              } else vd.GL.inst?.vola(id);
            },
          },
          ic('pin', 15),
          'Mostra sulla mappa',
        )
      : null;
  const chiudiBtn = () =>
    h(
      'button',
      {
        type: 'button',
        class: 'icon-btn',
        'aria-label': 'Chiudi',
        onclick: () => {
          vd.st.sel = null;
          vd.GL.inst?.seleziona('');
          drawSide();
          redrawSoon();
        },
      },
      ic('x', 16),
    );
  const luogoDi = e => (e.luogo?.estero ? e.luogo.paese : e.luogo?.comune ? `${e.luogo.comune} (${e.luogo.prov})` : e.sede || '—');
  function schedaCliente(c) {
    const comprati = c.prodotti.slice(0, 6),
      g = vd.geoC.get(c.key),
      mt = metodiDi(vd.V.filtra(vd.D, { ...vd.filtro(), cliente: c.key })),
      forn = vd.A.acq?.fornitori.find(x => x.key === c.key);
    return [
      h('div', { class: 'vd-sh' }, h('b', {}, c.nome), chipSeg(c.segmento), chiudiBtn()),
      h(
        'div',
        { class: 'muted small' },
        [c.pa ? 'Pubblica amministrazione' : c.persona ? 'Privato' : 'Azienda', c.piva ? `P.IVA ${c.piva}` : null, luogoDi(c)].filter(Boolean).join(' · '),
      ),
      c.via ? h('div', { class: 'muted small' }, c.via, g ? ` · posizione ${vd.PREC[g.prec] || ''}` : '') : null,
      h(
        'dl',
        { class: 'vd-dl' },
        h('dt', {}, 'Fatturato'),
        h('dd', {}, `${vd.eur(c.fatt)} (${vd.pct(c.quota)})`),
        h('dt', {}, 'Fatture'),
        h('dd', {}, String(c.n) + (c.note ? ` · note di credito ${vd.eur(c.note)}` : '')),
        h('dt', {}, 'Primo e ultimo acquisto'),
        h('dd', {}, `${vd.data(c.primo)} → ${vd.data(c.ultimo)}`),
        h('dt', {}, 'Ritmo'),
        h('dd', {}, c.ritmo ? `ogni ${c.ritmo} giorni circa` : '—'),
        c.prossimo
          ? [h('dt', {}, 'Prossimo acquisto atteso'), h('dd', {}, c.prossimo < vd.oggi() ? `${vd.data(c.prossimo)} (in ritardo)` : vd.data(c.prossimo))]
          : null,
        h('dt', {}, 'Come paga'),
        h(
          'dd',
          { class: 'vd-mt' },
          mt.length ? mt.slice(0, 3).map(([k]) => chipMetodo(k)) : chipMetodo(''),
          c.termini != null ? h('span', { class: 'muted' }, ` a ${c.termini} giorni`) : null,
        ),
        forn ? [h('dt', {}, 'È anche fornitore'), h('dd', {}, `gli compri ${vd.eur(forn.spesa)} · saldo ${vd.eur(c.fatt - forn.spesa)}`)] : null,
      ),
      h('div', { class: 'vd-st' }, 'Che cosa ha comprato'),
      vd.hbar(comprati.map(p => ({ l: p.desc, v: p.fatt, sub: p.qta ? `· ${Math.round(p.qta).toLocaleString('it-IT')}` : '' }))),
      h(
        'div',
        { class: 'vd-acts' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              vd.st.cliente = c.key;
              vd.st.sel = null;
              vd.ridisegna();
            },
          },
          ic('search', 15),
          'Solo questo cliente',
        ),
        sulla('cliente', c.key),
        forn ? h('button', { type: 'button', class: 'btn sm', onclick: () => seleziona({ tipo: 'fornitore', k: c.key }) }, 'Scheda fornitore') : null,
      ),
    ];
  }
  function schedaFornitore(g) {
    const B = vd.A.acq,
      F = vd.V.filtraAcq(vd.D, { ...vd.filtro(), fornitore: g.key }),
      mt = metodiDi(F),
      cli = vd.A.clienti.find(x => x.key === g.key),
      gg = vd.geoC.get(g.key);
    // dove paghi di più che da un altro fornitore per la stessa voce
    const caro = B.confronti
      .map(cf => ({ cf, me: cf.fornitori.find(x => x.forn === g.key) }))
      .filter(x => x.me && x.me !== x.cf.best && x.me.prezzo > x.cf.best.prezzo);
    const cats = new Map();
    for (const f of F)
      for (const r of f.righe) {
        const k = vd.V.categoria(r);
        cats.set(k, (cats.get(k) || 0) + r.tot);
      }
    const rit = F.reduce((a, f) => a + (f.rit || 0), 0);
    return [
      h('div', { class: 'vd-sh' }, h('b', {}, g.nome), h('span', { class: 'vd-seg s-forn' }, 'fornitore'), chiudiBtn()),
      h(
        'div',
        { class: 'muted small' },
        [g.piva ? `P.IVA ${g.piva}` : null, luogoDi(g), g.km != null ? `${g.km} km dalla sede` : null].filter(Boolean).join(' · '),
      ),
      g.via ? h('div', { class: 'muted small' }, g.via, gg ? ` · posizione ${vd.PREC[gg.prec] || ''}` : '') : null,
      h(
        'dl',
        { class: 'vd-dl' },
        h('dt', {}, 'Acquisti'),
        h('dd', {}, `${vd.eur(g.spesa)} (${vd.pct(g.quota)}) · classe ${g.abc}`),
        h('dt', {}, 'Fatture'),
        h('dd', {}, String(g.n) + (g.note ? ` · note di credito ${vd.eur(g.note)}` : '')),
        h('dt', {}, 'Primo e ultimo acquisto'),
        h('dd', {}, `${vd.data(g.primo)} → ${vd.data(g.ultimo)}`),
        h('dt', {}, 'Ritmo'),
        h('dd', {}, g.ritmo ? `ogni ${g.ritmo} giorni circa` : '—'),
        h('dt', {}, 'Come lo paghi'),
        h(
          'dd',
          { class: 'vd-mt' },
          mt.length ? mt.slice(0, 3).map(([k]) => chipMetodo(k)) : chipMetodo(''),
          g.termini != null ? h('span', { class: 'muted' }, ` a ${g.termini} giorni`) : null,
        ),
        rit ? [h('dt', {}, 'Ritenute trattenute'), h('dd', {}, `${vd.eur(rit)} da versare con l’F24`)] : null,
        cli ? [h('dt', {}, 'È anche cliente'), h('dd', {}, `gli vendi ${vd.eur(cli.fatt)} · saldo ${vd.eur(cli.fatt - g.spesa)}`)] : null,
      ),
      cats.size > 1
        ? [
            h('div', { class: 'vd-st' }, 'Per categoria'),
            vd.hbar(
              [...cats.entries()]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([k, v]) => ({ l: vd.V.nomeCat[k], v })),
            ),
          ]
        : null,
      h('div', { class: 'vd-st' }, 'Che cosa gli compri'),
      h(
        'ul',
        { class: 'vd-voci' },
        g.voci.slice(0, 6).map(v => {
          const vv = B.voci.find(x => x.k === v.k);
          return h(
            'li',
            {},
            h('span', { class: 'vd-vn', title: v.desc }, v.desc),
            vv?.prezzi?.length > 1 ? linea(vv.prezzi, { w: 64, h: 20 }) : h('span'),
            h('b', {}, vd.eur(v.spesa)),
            vv?.variazione != null && Math.abs(vv.variazione) >= 0.02
              ? h('small', { class: vv.variazione > 0 ? 'vd-neg' : 'vd-pos' }, `${vv.variazione > 0 ? '+' : '−'}${vd.pct(Math.abs(vv.variazione))}`)
              : h('small'),
          );
        }),
      ),
      caro.length
        ? [
            h('div', { class: 'vd-st' }, 'Qui paghi di più'),
            h(
              'ul',
              { class: 'vd-pairs' },
              caro
                .slice(0, 4)
                .map(({ cf, me }) =>
                  h(
                    'li',
                    {},
                    h('b', {}, cf.desc),
                    h('span', { class: 'vd-neg' }, ` ${vd.eur(me.prezzo)}`),
                    h(
                      'span',
                      { class: 'muted' },
                      ` contro ${vd.eur(cf.best.prezzo)} da ${cf.best.nome} · ${vd.eur(me.qta * (me.prezzo - cf.best.prezzo))} in più`,
                    ),
                  ),
                ),
            ),
          ]
        : null,
      h(
        'div',
        { class: 'vd-acts' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              vd.st.fornitore = g.key;
              vd.st.sel = null;
              vd.ridisegna();
            },
          },
          ic('search', 15),
          'Solo questo fornitore',
        ),
        sulla('fornitore', g.key),
        cli ? h('button', { type: 'button', class: 'btn sm', onclick: () => seleziona({ tipo: 'cliente', k: g.key }) }, 'Scheda cliente') : null,
      ),
    ];
  }
  function drawSide() {
    const s = vd.st.sel,
      out = [];
    if (s?.tipo === 'luogo') {
      const c = s.chi || 'clienti',
        l = TV(c)?.luoghi.find(x => x.k === s.k),
        tipo = c === 'fornitori' ? 'fornitore' : 'cliente';
      if (l)
        out.push(
          h('div', { class: 'vd-sh' }, h('b', {}, `${l.comune} (${l.prov})`), chiudiBtn()),
          h(
            'div',
            { class: 'muted small' },
            `${l.regione}${l.km != null ? ` · ${l.km} km dalla sede` : ''}${l.prec === 'cap' ? ' · posizione dal CAP' : l.prec === 'provincia' ? ' · posizione della provincia' : ''}`,
          ),
          h('div', { class: 'vd-big' }, vd.eur(l.fatt), h('small', {}, ` · ${nn(l.clienti.length, c)}`)),
          h('div', { class: 'vd-st' }, c === 'fornitori' ? 'Chi sono e che cosa compri' : 'Chi sono e che cosa hanno comprato'),
          h(
            'ul',
            { class: 'vd-cl' },
            l.clienti.map(e =>
              h(
                'li',
                {},
                h(
                  'button',
                  { type: 'button', class: 'vd-clb', onclick: () => seleziona({ tipo, k: e.key }) },
                  h('b', {}, e.nome),
                  h('span', {}, vd.eur(val(e))),
                ),
                h('div', { class: 'muted small' }, `${e.n} fatture · ultima ${vd.data(e.ultimo)}`),
                h(
                  'div',
                  { class: 'small' },
                  (e.prodotti || e.voci || [])
                    .slice(0, 3)
                    .map(p => p.desc)
                    .join(' · '),
                ),
              ),
            ),
          ),
          c === 'clienti'
            ? h(
                'div',
                { class: 'vd-acts' },
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm',
                    onclick: () => {
                      vd.st.comune = l.comune;
                      vd.st.prov = l.prov;
                      vd.st.sel = null;
                      vd.ridisegna();
                    },
                  },
                  ic('search', 15),
                  'Solo questo Comune',
                ),
              )
            : null,
        );
    } else if (s?.tipo === 'prov') {
      const p = vd.GEO?.province[s.k];
      out.push(h('div', { class: 'vd-sh' }, h('b', {}, `${p?.n || s.k} (${s.k})`), chiudiBtn()), h('div', { class: 'muted small' }, p?.r || ''));
      for (const c of insiemi()) {
        const ls = TV(c).luoghi.filter(l => l.prov === s.k),
          tot = ls.reduce((a, l) => a + l.fatt, 0);
        out.push(
          h(
            'div',
            { class: 'vd-big' + (c === 'fornitori' ? ' f' : '') },
            vd.eur(tot),
            h(
              'small',
              {},
              ` · ${nn(
                ls.reduce((a, l) => a + l.clienti.length, 0),
                c,
              )}`,
            ),
          ),
          ls.length
            ? vd.hbar(
                ls.map(l => ({ l: l.comune, v: l.fatt, k: l.k })),
                { onClick: r => seleziona({ tipo: 'luogo', k: r.k, chi: c }) },
              )
            : h(
                'p',
                { class: 'muted small' },
                c === 'clienti' ? 'Nessun cliente in questa provincia: un territorio da esplorare.' : 'Nessun fornitore in questa provincia.',
              ),
        );
      }
      if (haC())
        out.push(
          h(
            'div',
            { class: 'vd-acts' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                onclick: () => {
                  vd.st.prov = s.k;
                  vd.st.sel = null;
                  vd.ridisegna();
                },
              },
              ic('search', 15),
              'Solo questa provincia',
            ),
          ),
        );
    } else if (s?.tipo === 'cliente') {
      const c = vd.A.clienti.find(x => x.key === s.k);
      if (c) out.push(...schedaCliente(c));
    } else if (s?.tipo === 'fornitore' && vd.A.acq) {
      const g = vd.A.acq.fornitori.find(x => x.key === s.k);
      if (g) out.push(...schedaFornitore(g));
    } else {
      const p = vd.A.precisione,
        q = vd.A.acq?.terr?.precisione;
      out.push(
        h('div', { class: 'vd-st' }, 'Dati letti'),
        h(
          'dl',
          { class: 'vd-dl' },
          h('dt', {}, 'Azienda'),
          h('dd', {}, vd.D.me ? `${vd.D.me.nome}${vd.D.me.luogo?.comune ? ` · ${vd.D.me.luogo.comune}` : ''}` : '—'),
          vd.D.fatture.length
            ? [h('dt', {}, 'Fatture di vendita'), h('dd', {}, `${vd.D.fatture.length.toLocaleString('it-IT')} · fino al ${vd.data(vd.oggi())}`)]
            : null,
          vd.D.acquisti.length
            ? [h('dt', {}, 'Fatture di acquisto'), h('dd', {}, `${vd.D.acquisti.length.toLocaleString('it-IT')} · ${vd.D.fornitori.size} fornitori`)]
            : null,
          vd.D.scartate.doppie
            ? [
                h('dt', {}, 'Doppioni'),
                h(
                  'dd',
                  {},
                  `${vd.D.scartate.doppie} ${vd.D.scartate.doppie === 1 ? 'fattura caricata due volte, contata una volta' : 'fatture caricate due volte, contate una volta'}`,
                ),
              ]
            : null,
          vd.errori.length ? [h('dt', {}, 'File non letti'), h('dd', {}, String(vd.errori.length))] : null,
          !vd.D.fatture.length ? null : h('dt', {}, 'Clienti sulla mappa'),
          !vd.D.fatture.length
            ? null
            : h(
                'dd',
                {},
                `${p.comune + p.cap + p.provincia} su ${vd.A.clienti.length - p.estero}${p.cap || p.provincia ? ` (${[p.cap ? `${p.cap} dal CAP` : '', p.provincia ? `${p.provincia} dalla provincia` : ''].filter(Boolean).join(', ')})` : ''}${p.estero ? ` · ${p.estero} all'estero` : ''}`,
              ),
          q
            ? [
                h('dt', {}, 'Fornitori sulla mappa'),
                h('dd', {}, `${q.comune + q.cap + q.provincia} su ${vd.A.acq.fornitori.length - q.estero}${q.estero ? ` · ${q.estero} all'estero` : ''}`),
              ]
            : null,
        ),
        vd.D.emittenti.length > 1
          ? h(
              'label',
              { class: 'vd-f' },
              h('span', {}, 'Azienda da analizzare'),
              h(
                'select',
                {
                  class: 'select',
                  onchange: e => {
                    vd.D = vd.V.prepara(vd.invs, e.target.value);
                    vd.st.sel = null;
                    vd.GL.pronto = null;
                    vd.ridisegna();
                  },
                },
                vd.D.emittenti
                  .sort((a, b) => b.n - a.n)
                  .map(e => h('option', { value: e.key, selected: e.key === vd.D.me?.key }, `${e.nome} (${e.vendite} vendite, ${e.acquisti} acquisti)`)),
              ),
            )
          : null,
        h('div', { class: 'vd-st' }, 'Come leggere'),
        !vd.D.fatture.length && vd.D.acquisti.length
          ? h(
              'p',
              { class: 'small muted' },
              'Ci sono solo fatture di acquisto: l’azienda è chi le riceve. Tocca un fornitore per vedere che cosa gli ' +
                'compri e a quali condizioni; in «Cosa compri» le categorie di spesa, i prezzi a confronto e le ritenute. Carica anche le ' +
                'fatture emesse per vedere clienti, margini e vendite meno acquisti. Gli importi sono imponibili (senza IVA). Tutto ' +
                'avviene su questo dispositivo.',
            )
          : null,
        !vd.D.fatture.length
          ? null
          : h(
              'p',
              { class: 'small muted' },
              `Sulla mappa stradale tocca un gruppo per ingrandire, un punto per la sua scheda, una provincia per inquadrarla.${haF() ? ' In viola i clienti, in arancio i fornitori.' : ''} ` +
                `Gli importi sono imponibili (senza IVA), al netto delle note di credito.`,
            ),
        !vd.D.fatture.length
          ? null
          : h(
              'p',
              { class: 'small muted' },
              'Sulla mappa stradale clienti e fornitori stanno all’indirizzo della sede scritta in fattura, fino al ' +
                'numero civico; nelle viste per Comune e provincia, al centro del Comune. Tutto avviene su questo dispositivo: nessun dato viene inviato.',
            ),
      );
    }
    vd.side.replaceChildren(...out.flat(3).filter(Boolean));
  }

  Object.assign(vd, { dueSerie, linea, haC, haF, insiemi, TV, W, nn, sedeT, mappa, vistaGL, avviaGL, seleziona, chipSeg, chipMetodo, drawSide });
}
