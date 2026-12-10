import { seg, showResult, toast } from './app/00-avvio.js';
import { FattureKit } from './app/14-fatturekit-il-motore-di.js';
import { tick, workspace } from './app/attrezzi-pdf.js';
import { XlsxOut } from './app/excel.js';
import { h, ic } from './app/fondamenta.js';
import { Busy, withBusy } from './app/lavori.js';
import { GEO_IT } from './geo-it.js';
import { Mappa } from './mappa.js';
import { Vendite } from './vendite.js';
/* Analisi delle vendite: interfaccia dello strumento */
/* ---------- lo strumento: filtri in alto, schede, mappa, dettagli nel pannello laterale ---------- */
export async function startVendite(stage, files = []) {
  const V = Vendite,
    eur = V.eur,
    pct = V.pct,
    DAY = 864e5;
  const NS = 'http://www.w3.org/2000/svg';
  const S = (tag, attrs = {}, ...kids) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  };
  const corto = v => {
    const a = Math.abs(v);
    return a >= 1e6
      ? `${(v / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} mln`
      : a >= 1e3
        ? `${Math.round(v / 1e3).toLocaleString('it-IT')} k`
        : Math.round(v).toLocaleString('it-IT');
  };
  const data = t => (t ? new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

  /* lettura dei file: XML, P7M, ZIP (anche annidati) e PDF con l'XML incorporato o nel formato del foglio di stile */
  const invs = [],
    errori = [];
  async function leggi(name, bytes) {
    if (/\.zip$/i.test(name)) {
      // un archivio rotto non ferma gli altri file; uno vuoto o senza fatture lo si dice, come le voci saltate
      let L;
      try {
        L = await FattureKit.zipRead(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      } catch (e) {
        errori.push([name, e.message || 'archivio ZIP non leggibile']);
        return;
      }
      const prima = invs.length + errori.length;
      // migliaia di fatture: ogni 40 ms la pagina respira e l'avanzamento si aggiorna (prima restava ferma per secondi)
      let respiro = performance.now();
      for (const [j, f] of L.entries()) {
        await leggi(f.name, f.data);
        if (performance.now() - respiro > 40) {
          Busy.set?.(null, `${name}: ${j + 1} di ${L.length} file`);
          await tick();
          respiro = performance.now();
        }
      }
      for (const x of L.saltate || []) errori.push([`${name} › ${x.name}`, x.motivo]);
      if (invs.length + errori.length === prima) errori.push([name, L.length ? 'nell’archivio non ci sono fatture elettroniche' : 'archivio vuoto']);
      return;
    }
    if (/\.pdf$/i.test(name)) {
      try {
        invs.push(...(await FattureKit.leggiPdf(bytes, name)));
      } catch (e) {
        errori.push([name, e.message]);
      }
      return;
    }
    if (/\.(xml|p7m)$/i.test(name)) {
      try {
        invs.push(...FattureKit.leggiBytes(bytes, name));
      } catch (e) {
        errori.push([name, e.message]);
      }
    }
  }
  if (files.length)
    await withBusy('Lettura delle fatture…', async () => {
      for (const [i, f] of files.entries()) {
        Busy.set?.(i / files.length, `File ${i + 1} di ${files.length}`);
        await leggi(f.name, new Uint8Array(await f.arrayBuffer()));
      }
    });
  let D = V.prepara(invs);
  const st = {
    tab: D.fatture.length || !D.acquisti.length ? 'panoramica' : 'fornitori',
    periodo: 'tutto',
    fornitore: '',
    tipoCli: '',
    regione: '',
    prov: '',
    comune: '',
    estero: false,
    cliente: '',
    prodotto: '',
    segmento: '',
    sel: null,
    chi: 'tutti',
    modo: typeof Mappa !== 'undefined' && Mappa.webgl() ? 'strade' : 'bolle',
    cerca: '',
    ord: { clienti: ['fatt', -1], prodotti: ['fatt', -1], fornitori: ['spesa', -1], voci: ['spesa', -1], margini: ['vendite', -1] },
  };
  let A = null;
  const tutte = () => [...D.fatture, ...D.acquisti];
  const periodi = () => {
    const anni = [...new Set(tutte().map(f => new Date(f.t).getFullYear()))].sort();
    return [['tutto', 'Tutto il periodo'], ['12', 'Ultimi 12 mesi'], ...anni.reverse().map(y => [String(y), `Anno ${y}`])];
  };
  const ultima = () => Math.max(D.fatture[D.fatture.length - 1]?.t || 0, D.acquisti[D.acquisti.length - 1]?.t || 0) || Date.now();
  const filtro = () => {
    const fine = ultima();
    let da = null,
      a = null;
    if (st.periodo === '12') {
      da = fine - 365 * DAY;
    } else if (/^\d{4}$/.test(st.periodo)) {
      da = Date.parse(`${st.periodo}-01-01`);
      a = Date.parse(`${st.periodo}-12-31T23:59:59`);
    }
    return {
      da,
      a,
      tipoCli: st.tipoCli,
      regione: st.regione,
      prov: st.prov,
      comune: st.comune,
      estero: st.estero,
      cliente: st.cliente,
      prodotto: st.prodotto,
      fornitore: st.fornitore,
    };
  };
  // «oggi» per l'analisi è il giorno dell'ultima fattura caricata: un archivio dell'anno scorso non fa sembrare fermi tutti i clienti
  const oggi = () => ultima();
  const calcola = () => {
    A = V.analizza(D, filtro(), oggi());
  };

  /* grafici (SVG): barre verticali con previsione, barre orizzontali, linea dei prezzi */
  const tip = h('div', { class: 'vd-tip', role: 'tooltip', hidden: true });
  const mostraTip = (e, html) => {
    tip.replaceChildren(...html);
    tip.hidden = false;
    const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect?.() || e.currentTarget.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2,
      y = e.clientY || r.top;
    tip.style.left = `${Math.min(innerWidth - 240, Math.max(8, x + 14))}px`;
    tip.style.top = `${Math.max(8, y - 10)}px`;
  };
  const nascondiTip = () => {
    tip.hidden = true;
  };
  // larghezza vera del grafico: il testo resta di 11 px su telefono e su computer
  const larg = (meta = false) => {
    const cw = Math.max(300, (main.clientWidth || 760) - 48);
    return Math.round(meta && innerWidth > 1200 ? (cw - 24) / 2 : cw);
  };
  function barre(dati, { h: H = 220, prev = [], fmt = eur, desc = '', meta = false } = {}) {
    const W = larg(meta),
      padL = 46,
      padB = 26,
      padT = 10,
      all = [...dati, ...prev],
      n = all.length || 1,
      max = Math.max(1, ...all.map(d => Math.max(d.v, d.hi || 0))),
      bw = (W - padL) / n,
      ih = H - padB - padT;
    const yv = v => padT + ih - (Math.max(0, v) / max) * ih,
      ticks = [0, max / 2, max];
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vd-chart', role: 'img', 'aria-label': desc });
    for (const t of ticks)
      svg.append(
        S('line', { x1: padL, x2: W, y1: yv(t), y2: yv(t), class: 'vd-grid' }),
        S('text', { x: padL - 6, y: yv(t) + 4, class: 'vd-ax', 'text-anchor': 'end' }, corto(t)),
      );
    all.forEach((d, i) => {
      const x = padL + i * bw + 1,
        w = Math.max(1, bw - 2),
        y = yv(d.v),
        hh = padT + ih - y,
        r = Math.min(4, w / 2, hh);
      const path = hh > 0 ? `M${x} ${padT + ih}V${y + r}q0 -${r} ${r} -${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${padT + ih}z` : '';
      if (d.hi != null) svg.append(S('rect', { x, y: yv(d.hi), width: w, height: Math.max(0, yv(d.lo) - yv(d.hi)), class: 'vd-band', rx: 2 }));
      if (path) svg.append(S('path', { d: path, class: d.prev ? 'vd-bar vd-bar-prev' : d.on ? 'vd-bar on' : 'vd-bar' }));
      if (d.lbl && (n * 34 <= W || d.mostra)) svg.append(S('text', { x: x + w / 2, y: H - 8, class: 'vd-ax', 'text-anchor': 'middle' }, d.lbl));
      const hit = S('rect', {
        x: x - 1,
        y: padT,
        width: bw,
        height: ih + 4,
        class: 'vd-hit',
        tabindex: '0',
        role: 'img',
        'aria-label': `${d.tit}: ${fmt(d.v)}`,
      });
      hit.addEventListener('pointerenter', e =>
        mostraTip(e, [
          h('b', {}, d.tit),
          h('div', {}, d.prev ? `stima ${fmt(d.v)} (tra ${fmt(d.lo)} e ${fmt(d.hi)})` : fmt(d.v)),
          d.extra ? h('div', { class: 'muted' }, d.extra) : null,
        ]),
      );
      hit.addEventListener('pointermove', e => mostraTip(e, [...tip.childNodes]));
      hit.addEventListener('pointerleave', nascondiTip);
      hit.addEventListener('focus', e => mostraTip(e, [h('b', {}, d.tit), h('div', {}, fmt(d.v))]));
      hit.addEventListener('blur', nascondiTip);
      svg.append(hit);
    });
    svg.append(S('line', { x1: padL, x2: W, y1: padT + ih, y2: padT + ih, class: 'vd-base' }));
    return h('div', { class: 'vd-chartw' }, svg);
  }
  const hbar = (righe, { fmt = eur, onClick = null } = {}) => {
    const max = Math.max(1, ...righe.map(r => Math.abs(r.v)));
    return h(
      'ol',
      { class: 'vd-hb' },
      righe.map(r =>
        h(
          'li',
          {
            class: onClick ? 'cl' : '',
            tabindex: onClick ? '0' : null,
            onclick: onClick ? () => onClick(r) : null,
            onkeydown: onClick
              ? e => {
                  if (e.key === 'Enter') onClick(r);
                }
              : null,
          },
          h('span', { class: 'vd-hbl', title: r.l }, r.l),
          h('span', { class: 'vd-hbt' }, h('i', { style: `width:${Math.max(1, (Math.abs(r.v) / max) * 100)}%` })),
          h('span', { class: 'vd-hbv' }, fmt(r.v), r.sub ? h('small', {}, ' ' + r.sub) : null),
        ),
      ),
    );
  };
  // vendite (blu) e acquisti (arancio) per mese, una coppia di barre per mese; la linea è la differenza
  function dueSerie(dati, { h: H = 260, desc = '', meta = false } = {}) {
    const W = larg(meta),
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
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vd-chart', role: 'img', 'aria-label': desc });
    for (const t of [min, 0, max / 2, max].filter((v, i, a) => a.indexOf(v) === i && (v >= 0 || -v > (max - min) * 0.12)))
      svg.append(
        S('line', { x1: padL, x2: W, y1: yv(t), y2: yv(t), class: 'vd-grid' }),
        S('text', { x: padL - 6, y: yv(t) + 4, class: 'vd-ax', 'text-anchor': 'end' }, corto(t)),
      );
    const pts = [];
    dati.forEach((d, i) => {
      const x = padL + i * bw,
        w = Math.max(1, (bw - 3) / 2);
      if (d.vendite > 0)
        svg.append(S('rect', { x: x + 1, y: yv(d.vendite), width: w, height: Math.max(0, z - yv(d.vendite)), class: 'vd-bar', rx: Math.min(2, w / 2) }));
      if (d.acquisti > 0)
        svg.append(S('rect', { x: x + 1 + w, y: yv(d.acquisti), width: w, height: Math.max(0, z - yv(d.acquisti)), class: 'vd-bar2', rx: Math.min(2, w / 2) }));
      pts.push([x + bw / 2, yv(d.saldo)]);
      if (n * 34 <= W || d.k.endsWith('-01') || i === 0)
        svg.append(
          S(
            'text',
            { x: x + bw / 2, y: H - 8, class: 'vd-ax', 'text-anchor': 'middle' },
            d.k.endsWith('-01') || i === 0 ? `${V.MESI3[+d.k.slice(5) - 1]} ${d.k.slice(2, 4)}` : V.MESI3[+d.k.slice(5) - 1],
          ),
        );
      const hit = S('rect', {
        x,
        y: padT,
        width: bw,
        height: ih + 4,
        class: 'vd-hit',
        tabindex: '0',
        role: 'img',
        'aria-label': `${d.nome}: vendite ${eur(d.vendite)}, acquisti ${eur(d.acquisti)}, differenza ${eur(d.saldo)}`,
      });
      const info = () => [
        h('b', {}, d.nome),
        h('div', {}, `Vendite ${eur(d.vendite)}`),
        h('div', {}, `Acquisti ${eur(d.acquisti)}`),
        h('div', { class: 'muted' }, `Differenza ${eur(d.saldo)}`),
      ];
      hit.addEventListener('pointerenter', e => mostraTip(e, info()));
      hit.addEventListener('pointermove', e => mostraTip(e, [...tip.childNodes]));
      hit.addEventListener('pointerleave', nascondiTip);
      hit.addEventListener('focus', e => mostraTip(e, info()));
      hit.addEventListener('blur', nascondiTip);
      svg.append(hit);
    });
    if (pts.length > 1) {
      svg.append(S('polyline', { points: pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' '), class: 'vd-sal' }));
      for (const [x, y] of pts) svg.append(S('circle', { cx: x, cy: y, r: 2.2, class: 'vd-sald' }));
    }
    svg.append(S('line', { x1: padL, x2: W, y1: z, y2: z, class: 'vd-base' }));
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
    return S(
      'svg',
      { viewBox: `0 0 ${w} ${H}`, class: 'vd-spark', 'aria-hidden': 'true' },
      S('polyline', { points: pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' '), class: 'vd-line' }),
    );
  }

  /* chi si vede sulla mappa: clienti, fornitori o tutti e due (quando ci sono vendite e acquisti) */
  const haC = () => D.fatture.length > 0,
    haF = () => !!A?.acq;
  const chi = () => (haC() && haF() ? st.chi : haF() ? 'fornitori' : 'clienti');
  const insiemi = (c = chi()) => [haC() && c !== 'fornitori' ? 'clienti' : null, haF() && c !== 'clienti' ? 'fornitori' : null].filter(Boolean);
  const TV = c => (c === 'fornitori' ? A.acq.terr : A); // territorio di clienti o fornitori, con gli stessi campi
  const ENT = c => (c === 'fornitori' ? A.acq.fornitori : A.clienti);
  const val = e => e.fatt ?? e.spesa ?? 0;
  const W = c =>
    c === 'fornitori'
      ? { uno: 'fornitore', tanti: 'fornitori', val: 'acquisti', Val: 'Acquisti', tipo: 'fornitore' }
      : { uno: 'cliente', tanti: 'clienti', val: 'fatturato', Val: 'Fatturato', tipo: 'cliente' };
  const nn = (n, c) => `${n} ${n === 1 ? W(c).uno : W(c).tanti}`;
  const sedeT = () => (A.distanze?.sede ? A : A.acq?.terr?.distanze?.sede ? A.acq.terr : null);

  /* mappa per Comuni e province (SVG): province e regioni dai confini ISTAT, un cerchio per Comune grande come il valore,
     viola per i clienti e arancio per i fornitori; la sede con i cerchi di 50 e 100 km. Zoom con la rotella e i pulsanti, morbido. */
  const GEO = typeof GEO_IT !== 'undefined' ? GEO_IT : null;
  let vb = GEO ? [0, 0, GEO.proj.w, GEO.proj.h] : [0, 0, 1000, 1300],
    primaVolta = true;
  function mappa({ grande = false } = {}) {
    if (!GEO) return h('div', { class: 'hint' }, 'Mappa non disponibile.');
    const vis = insiemi(),
      cProv = vis.length === 1 ? vis[0] : st.modo === 'province' && chi() === 'fornitori' ? 'fornitori' : 'clienti',
      T = TV(cProv);
    const svg = S('svg', {
      viewBox: vb.join(' '),
      class: 'vd-map' + (grande ? ' big' : '') + (primaVolta ? ' entra' : ''),
      role: 'group',
      'aria-label': `Mappa dei ${vis.map(c => W(c).tanti).join(' e dei ')} in Italia`,
    });
    primaVolta = false;
    const g = S('g');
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
          return n ? h('div', {}, `${nn(n, c)} · ${eur(ls.reduce((a, l) => a + l.fatt, 0))}`) : null;
        })
        .filter(Boolean);
    for (const [sig, p] of Object.entries(GEO.province)) {
      const c = st.modo === 'province' ? classe(provV.get(sig)) : 0,
        el = S('path', { d: p.d, class: `vd-prov c${c}` + (cProv === 'fornitori' && c ? ' f' : '') + (st.prov === sig ? ' sel' : ''), 'data-s': sig });
      el.addEventListener('pointerenter', e => {
        const inf = provInfo(sig);
        mostraTip(e, [h('b', {}, `${p.n} (${sig})`), ...(inf.length ? inf : [h('div', {}, 'Nessuno qui')]), h('div', { class: 'muted' }, p.r)]);
      });
      el.addEventListener('pointermove', e => {
        tip.style.left = `${Math.min(innerWidth - 240, e.clientX + 14)}px`;
        tip.style.top = `${e.clientY - 10}px`;
      });
      el.addEventListener('pointerleave', nascondiTip);
      el.addEventListener('click', () => {
        if (moved) return;
        seleziona({ tipo: 'prov', k: sig });
      });
      g.append(el);
    }
    for (const d of Object.values(GEO.reg)) g.append(S('path', { d, class: 'vd-reg' }));
    const sc = vb[2] / GEO.proj.w; // a ingrandimento maggiore, segni più sottili
    const sd = sedeT()?.distanze?.sede;
    if (sd) {
      const perKm =
        GEO.proj.k /
        6371 /
        Math.cos(
          (() => {
            const P = GEO.proj,
              Y0 = Math.log(Math.tan(Math.PI / 4 + (P.lat1 * Math.PI) / 360));
            return 2 * Math.atan(Math.exp(Y0 - sd.y / P.k)) - Math.PI / 2;
          })(),
        );
      for (const r of [50, 100])
        g.append(
          S('circle', { cx: sd.x, cy: sd.y, r: r * perKm, class: 'vd-ring', 'stroke-width': 1.2 * sc }),
          S('text', { x: sd.x + r * perKm * 0.72, y: sd.y - r * perKm * 0.72, class: 'vd-ringl', 'font-size': 11 * sc }, `${r} km`),
        );
    }
    if (st.modo !== 'province') {
      const tuttiL = vis.flatMap(c => TV(c).luoghi.map(l => ({ l, c }))).filter(x => x.l.fatt > 0),
        max = Math.max(1, ...tuttiL.map(x => x.l.fatt));
      const raggio = l => (3 + 24 * Math.sqrt(l.fatt / max)) * Math.sqrt(sc),
        rCli = new Map(tuttiL.filter(x => x.c === 'clienti').map(x => [x.l.k, raggio(x.l)]));
      tuttiL
        .sort((a, b) => b.l.fatt - a.l.fatt)
        .forEach(({ l, c: cc }, i) => {
          const r = raggio(l),
            on = st.sel?.tipo === 'luogo' && st.sel.k === l.k && (st.sel.chi || 'clienti') === cc;
          // nello stesso Comune di clienti, il cerchio dei fornitori si sposta di lato: si toccano tutti e due
          const dx = cc === 'fornitori' && rCli.has(l.k) ? (rCli.get(l.k) + r) * 0.62 : 0;
          const el = S('circle', {
            cx: l.x + dx,
            cy: l.y,
            r,
            class: 'vd-dot' + (cc === 'fornitori' ? ' f' : '') + (on ? ' sel' : ''),
            style: `--i:${Math.min(i, 60)}`,
            'stroke-width': 1.5 * sc,
            tabindex: '0',
            role: 'button',
            'aria-label': `${l.comune}: ${nn(l.clienti.length, cc)}, ${eur(l.fatt)}`,
          });
          const info = () => [
            h('b', {}, `${l.comune} (${l.prov})`),
            h('div', {}, `${eur(l.fatt)} · ${nn(l.clienti.length, cc)}`),
            h(
              'div',
              { class: 'muted' },
              l.clienti
                .slice(0, 3)
                .map(c => c.nome)
                .join(', ') + (l.clienti.length > 3 ? '…' : ''),
            ),
          ];
          el.addEventListener('pointerenter', e => mostraTip(e, info()));
          el.addEventListener('pointermove', e => {
            tip.style.left = `${Math.min(innerWidth - 240, e.clientX + 14)}px`;
            tip.style.top = `${e.clientY - 10}px`;
          });
          el.addEventListener('pointerleave', nascondiTip);
          el.addEventListener('focus', e => mostraTip(e, info()));
          el.addEventListener('blur', nascondiTip);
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
        S(
          'path',
          { d: `M${sd.x} ${sd.y - k}l${k} ${k}l${-k} ${k}l${-k} ${-k}z`, class: 'vd-sede', 'stroke-width': 1.5 * sc },
          S('title', {}, `Sede: ${sd.comune}`),
        ),
      );
    }
    // zoom con la rotella e con i pulsanti (animato), spostamento trascinando; doppio clic per avvicinarsi
    let moved = false,
      drag = null,
      anim = 0;
    const lim = nv => {
      const W0 = GEO.proj.w,
        H0 = GEO.proj.h;
      nv[2] = Math.max(W0 / 14, Math.min(W0, nv[2]));
      nv[3] = (nv[2] * H0) / W0;
      nv[0] = Math.max(-W0 * 0.1, Math.min(W0 * 1.1 - nv[2], nv[0]));
      nv[1] = Math.max(-H0 * 0.1, Math.min(H0 * 1.1 - nv[3], nv[1]));
      return nv;
    };
    const set = nv => {
      vb = lim(nv);
      svg.setAttribute('viewBox', vb.join(' '));
    };
    const vaiA = (nv, ms = 260) => {
      cancelAnimationFrame(anim);
      const da = [...vb],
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
      const nw = vb[2] / f;
      vaiA([cx - (cx - vb[0]) / f, cy - (cy - vb[1]) / f, nw, 0], ms);
    };
    svg.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        const r = svg.getBoundingClientRect(),
          cx = vb[0] + ((e.clientX - r.left) / r.width) * vb[2],
          cy = vb[1] + ((e.clientY - r.top) / r.height) * vb[3];
        zoom(e.deltaY < 0 ? 1.3 : 1 / 1.3, cx, cy, 180);
      },
      { passive: false },
    );
    svg.addEventListener('dblclick', e => {
      const r = svg.getBoundingClientRect();
      zoom(1.8, vb[0] + ((e.clientX - r.left) / r.width) * vb[2], vb[1] + ((e.clientY - r.top) / r.height) * vb[3]);
    });
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, vb: [...vb] };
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
          onclick: () => zoom(1.5, vb[0] + vb[2] / 2, vb[1] + vb[3] / 2),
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
          onclick: () => zoom(1 / 1.5, vb[0] + vb[2] / 2, vb[1] + vb[3] / 2),
        },
        ic('zoomout', 18),
      ),
      h(
        'button',
        { type: 'button', class: 'icon-btn', title: 'Tutta Italia', 'aria-label': 'Mostra tutta Italia', onclick: () => vaiA([0, 0, GEO.proj.w, 0], 420) },
        ic('fit', 18),
      ),
    );
    const legenda =
      st.modo === 'province'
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
    return h('div', { class: 'vd-mapw' }, svg, ctr, legenda, h('div', { class: 'vd-fonte muted' }, GEO.fonte));
  }
  let rdT = 0;
  const redrawSoon = () => {
    clearTimeout(rdT);
    rdT = setTimeout(() => {
      const old = main.querySelector('.vd-mapw');
      if (old) old.replaceWith(mappa({ grande: old.querySelector('svg')?.classList.contains('big') }));
    }, 160);
  };

  /* mappa stradale (MapLibre, src/mappa.js): l'Italia nello stile del prodotto; ingrandendo, strade, edifici e clienti e
     fornitori sul civico scritto in fattura. Gli indirizzi si cercano sul dispositivo nell'indice dei civici di OpenStreetMap. */
  const GL = {
    wrap: null,
    box: null,
    stato: null,
    avviso: null,
    zona: null,
    prec: null,
    barra: null,
    inst: null,
    tema: '',
    pronto: null,
    coda: Promise.resolve(),
    rifai: false,
    prov: [],
    cerca: '',
  };
  const geoC = new Map();
  let sedeGL = null;
  const PREC = {
    civico: 'al civico',
    stimato: 'civico stimato tra i vicini',
    via: 'sulla via (civico non trovato)',
    comune: 'al centro del Comune',
    cap: 'dal CAP',
    provincia: 'al centro della provincia',
  };
  const statoGL = t => {
    if (GL.stato) {
      GL.stato.textContent = t;
      GL.stato.hidden = !t;
    }
  };
  const gid = s => (s?.tipo === 'cliente' ? 'c:' + s.k : s?.tipo === 'fornitore' ? 'f:' + s.k : '');
  async function geocodifica() {
    if (typeof Mappa === 'undefined') return;
    await Mappa.riprendi(false);
    const visti0 = new Set(),
      tutti = [...D.clienti.values(), ...D.fornitori.values()].filter(
        c => c.luogo && !c.luogo.estero && c.luogo.x != null && !visti0.has(c.key) && visti0.add(c.key),
      );
    const provs = [...new Set([...tutti.map(c => c.luogo.prov), D.me?.luogo?.prov].filter(Boolean))];
    if (Mappa.haCivici()) statoGL('Cerco gli indirizzi…');
    const I = new Map(await Promise.all(provs.map(async p => [p, Mappa.haCivici() ? await Mappa.indice(p) : null])));
    const pos = (L, via) => {
      const r = (L.prec === 'comune' || L.prec === 'cap') && via ? Mappa.cerca(I.get(L.prov), L.comune, L.prov, via) : null;
      if (r) return r;
      const [lon, lat] = V.lonLat(L.x, L.y);
      return { lon, lat, prec: L.prec };
    };
    geoC.clear();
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
      geoC.set(c.key, g);
    }
    sedeGL = D.me?.luogo?.x != null ? { ...pos(D.me.luogo, D.me.via), nome: D.me.nome } : null;
    // le province da vedere in dettaglio: dove ci sono clienti o fornitori (prima quelle che valgono di più) e la sede
    const perProv = new Map(),
      conta = (c, v) => {
        const pr = c?.luogo?.estero ? null : c?.luogo?.prov;
        if (pr) perProv.set(pr, (perProv.get(pr) || 0) + Math.abs(v || 0) + 1);
      };
    for (const f of D.fatture) conta(D.clienti.get(f.cli), f.imp);
    for (const f of D.acquisti) conta(D.fornitori.get(f.forn), f.imp);
    GL.prov = [...perProv.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    GL.provSede = D.me?.luogo?.prov || null;
  }
  function puntiGL() {
    const out = [];
    for (const c of insiemi('tutti'))
      for (const e of ENT(c)) {
        const g = geoC.get(e.key);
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
              h('div', {}, `${eur(v)} · ${e.n} ${e.n === 1 ? 'fattura' : 'fatture'}`),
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
              h('div', { class: 'muted' }, `${e.luogo?.comune || ''} · ${PREC[g.prec] || ''}`),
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
  const geo = () => V.geo();
  function zonaGL(ps) {
    if (!GL.zona) return;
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
          h('b', {}, eur(tot)),
          h('small', {}, ` · ${l.length} · ${pct(tot / Math.max(1, totT))} del totale`),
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
                        GL.inst?.vola(p.id);
                      },
                    },
                    h('b', {}, p.nome),
                    h('span', {}, eur(p.f)),
                  ),
                ),
              ),
            )
          : h('p', { class: 'muted small' }, 'Nessuno in questa zona.'),
      );
    };
    const vis = insiemi();
    GL.zona.replaceChildren(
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
    if (!GL.prec) return;
    const n = {};
    for (const p of puntiGL()) n[p.prec] = (n[p.prec] || 0) + 1;
    const righe = ['civico', 'stimato', 'via', 'comune', 'cap', 'provincia'].filter(k => n[k]).map(k => h('li', {}, h('b', {}, String(n[k])), ` ${PREC[k]}`));
    const pv = GL.inst?.province || [];
    GL.prec.replaceChildren(
      h('h3', {}, 'Precisione delle posizioni'),
      righe.length ? h('ul', { class: 'vd-precl' }, righe) : h('p', { class: 'muted small' }, '—'),
      GL.inst?.regione
        ? h(
            'p',
            { class: 'small vd-provd' },
            h('b', {}, `Solo ${GL.inst.regione}`),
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
    if (!GL.avviso) return;
    const det = GL.inst ? GL.inst.dettaglio : Mappa.haDettaglio(),
      civ = Mappa.haCivici();
    if (det && civ) {
      GL.avviso.hidden = true;
      return;
    }
    const sceglie = async () => {
      const n = await Mappa.scegliCartella();
      if (!n) return toast('Nella cartella scelta non c’è la mappa: serve la cartella «mappa-italia» (italia.pmtiles e la cartella civici).', 'error');
      GL.pronto = null;
      GL.rifai = true;
      avviaGL();
    };
    const riapri = async () => {
      if (await Mappa.riprendi(true)) {
        GL.pronto = null;
        GL.rifai = true;
        avviaGL();
      }
    };
    GL.avviso.hidden = false;
    GL.avviso.replaceChildren(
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
        GL.ricordata ? h('button', { type: 'button', class: 'btn sm', onclick: riapri }, 'Riapri l’ultima cartella') : null,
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
      value: GL.cerca,
      oninput: () => {
        GL.cerca = inp.value;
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
                    GL.inst?.vola(p.id);
                  },
                },
                h('i', { class: 'vd-legdot' + (p.tipo === 'f' ? ' f' : '') }),
                h('b', {}, p.nome),
                h('span', { class: 'muted' }, `${p.comune} · ${eur(p.f)}`),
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
          if (GL.inst?.inGiro) return GL.inst.fermaGiro();
          const top = puntiGL()
            .sort((a, b) => b.f - a.f)
            .slice(0, 8)
            .map(p => p.id);
          giroBtn.classList.add('on');
          giroBtn.lastChild.textContent = 'Ferma il giro';
          GL.inst?.giro(top, {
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
    const raggiBtn = sedeGL
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm' + (GL.inst?.conRaggi !== false ? ' on' : ''),
            'aria-pressed': String(GL.inst?.conRaggi !== false),
            title: 'Archi dalla sede a ogni cliente e fornitore',
            onclick: e => {
              const on = !GL.inst?.conRaggi;
              GL.inst?.raggi(on);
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
            st.chi,
            v => {
              st.chi = v;
              GL.inst?.mostra(v);
              zonaGL([]);
              GL.inst?.map.fire('moveend');
              drawSideIfMap();
            },
          )
        : null,
      h('button', { type: 'button', class: 'btn sm', title: 'Inquadra tutti', onclick: () => GL.inst?.tutta(true) }, ic('fit', 15), 'Tutta l’area'),
      sedeGL ? h('button', { type: 'button', class: 'btn sm', title: 'Vola sulla sede', onclick: () => GL.inst?.sede() }, ic('home', 15), 'Sede') : null,
      giroBtn,
      raggiBtn,
    );
  }
  const drawSideIfMap = () => {
    if (!st.sel) drawSide();
  };
  function vistaGL() {
    if (!GL.wrap) {
      GL.box = h('div', { class: 'vd-gl', role: 'region', 'aria-label': 'Mappa stradale di clienti e fornitori' });
      GL.stato = h('div', { class: 'vd-glst', role: 'status' }, 'Preparo la mappa…');
      GL.avviso = h('div', { class: 'vd-glav', hidden: true });
      GL.barra = h('div');
      GL.wrap = h('div', { class: 'vd-glw' }, GL.box, GL.stato);
      GL.zona = h('section', { class: 'vd-sec vd-zona' });
      GL.prec = h('section', { class: 'vd-sec' });
    }
    return GL.wrap;
  }
  function avviaGL() {
    GL.coda = GL.coda.then(async () => {
      if (st.tab !== 'mappa' || st.modo !== 'strade' || !GL.box?.isConnected) return;
      try {
        if (!GL.pronto) {
          GL.pronto = geocodifica();
          GL.rifai = true;
        }
        await GL.pronto;
        if (GL.ricordata == null) GL.ricordata = await Mappa.ricordata();
        const P = puntiGL(),
          tema = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        if (GL.inst && GL.tema === tema && !GL.rifai) {
          GL.inst.map.resize();
          GL.inst.aggiorna(P);
          GL.inst.mostra(chi());
        } else {
          GL.inst?.chiudi();
          GL.inst = null;
          statoGL('Preparo la mappa…');
          GL.inst = await Mappa.disegna(GL.box, {
            punti: P,
            sede: sedeGL,
            province: GL.prov,
            provSede: GL.provSede,
            provVal: provValGL(),
            tipi: chi(),
            raggi: P.length <= 600,
            onPunto: id => seleziona({ tipo: id[0] === 'f' ? 'fornitore' : 'cliente', k: id.slice(2) }),
            onZona: zonaGL,
            onProv: s => seleziona({ tipo: 'prov', k: s }, true),
          });
          GL.tema = tema;
          GL.rifai = false;
          GL.box._mappa = GL.inst;
          GL.inst.map.resize();
          GL.inst.tutta();
        }
        GL.barra.replaceChildren(barraGL());
        GL.inst.seleziona(gid(st.sel));
        statoGL('');
        precGL();
        avvisoGL();
      } catch (e) {
        statoGL('La mappa stradale non si può mostrare su questo dispositivo: usa la vista per Comuni.');
        console.warn(e);
      }
    });
    return GL.coda;
  }

  /* selezione: un Comune, una provincia, un cliente o un fornitore → dettagli nel pannello */
  function seleziona(s, quieto = false) {
    st.sel = s;
    GL.inst?.seleziona(gid(s));
    drawSide();
    main.querySelectorAll('.vd-dot.sel').forEach(e => e.classList.remove('sel'));
    redrawSoon();
    if (!quieto && matchMedia('(max-width: 900px)').matches) side.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const segInfo = {
    campioni: 'Comprano spesso, da poco e molto: i clienti migliori.',
    fedeli: 'Comprano con regolarità.',
    nuovi: 'Primo acquisto negli ultimi 4 mesi.',
    'da coltivare': 'Comprano poco o di rado: margine per crescere.',
    'a rischio': 'Non comprano da più tempo degli altri.',
    'da recuperare': 'Clienti importanti fermi da molto più del loro solito: da ricontattare subito.',
    persi: 'Clienti abituali fermi da tempo.',
    note: 'Solo note di credito nel periodo.',
  };
  const chipSeg = s => h('span', { class: `vd-seg s-${s.replace(/\s/g, '-')}`, title: segInfo[s] || '' }, s);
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
    geoC.has(key) && typeof Mappa !== 'undefined' && Mappa.webgl()
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              const id = (tipo === 'fornitore' ? 'f:' : 'c:') + key;
              if (st.tab !== 'mappa' || st.modo !== 'strade') {
                st.tab = 'mappa';
                st.modo = 'strade';
                drawMain();
                avviaGL().then(() => GL.inst?.vola(id));
              } else GL.inst?.vola(id);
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
          st.sel = null;
          GL.inst?.seleziona('');
          drawSide();
          redrawSoon();
        },
      },
      ic('x', 16),
    );
  const luogoDi = e => (e.luogo?.estero ? e.luogo.paese : e.luogo?.comune ? `${e.luogo.comune} (${e.luogo.prov})` : e.sede || '—');
  function schedaCliente(c) {
    const comprati = c.prodotti.slice(0, 6),
      g = geoC.get(c.key),
      mt = metodiDi(V.filtra(D, { ...filtro(), cliente: c.key })),
      forn = A.acq?.fornitori.find(x => x.key === c.key);
    return [
      h('div', { class: 'vd-sh' }, h('b', {}, c.nome), chipSeg(c.segmento), chiudiBtn()),
      h(
        'div',
        { class: 'muted small' },
        [c.pa ? 'Pubblica amministrazione' : c.persona ? 'Privato' : 'Azienda', c.piva ? `P.IVA ${c.piva}` : null, luogoDi(c)].filter(Boolean).join(' · '),
      ),
      c.via ? h('div', { class: 'muted small' }, c.via, g ? ` · posizione ${PREC[g.prec] || ''}` : '') : null,
      h(
        'dl',
        { class: 'vd-dl' },
        h('dt', {}, 'Fatturato'),
        h('dd', {}, `${eur(c.fatt)} (${pct(c.quota)})`),
        h('dt', {}, 'Fatture'),
        h('dd', {}, String(c.n) + (c.note ? ` · note di credito ${eur(c.note)}` : '')),
        h('dt', {}, 'Primo e ultimo acquisto'),
        h('dd', {}, `${data(c.primo)} → ${data(c.ultimo)}`),
        h('dt', {}, 'Ritmo'),
        h('dd', {}, c.ritmo ? `ogni ${c.ritmo} giorni circa` : '—'),
        c.prossimo ? [h('dt', {}, 'Prossimo acquisto atteso'), h('dd', {}, c.prossimo < oggi() ? `${data(c.prossimo)} (in ritardo)` : data(c.prossimo))] : null,
        h('dt', {}, 'Come paga'),
        h(
          'dd',
          { class: 'vd-mt' },
          mt.length ? mt.slice(0, 3).map(([k]) => chipMetodo(k)) : chipMetodo(''),
          c.termini != null ? h('span', { class: 'muted' }, ` a ${c.termini} giorni`) : null,
        ),
        forn ? [h('dt', {}, 'È anche fornitore'), h('dd', {}, `gli compri ${eur(forn.spesa)} · saldo ${eur(c.fatt - forn.spesa)}`)] : null,
      ),
      h('div', { class: 'vd-st' }, 'Che cosa ha comprato'),
      hbar(comprati.map(p => ({ l: p.desc, v: p.fatt, sub: p.qta ? `· ${Math.round(p.qta).toLocaleString('it-IT')}` : '' }))),
      h(
        'div',
        { class: 'vd-acts' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              st.cliente = c.key;
              st.sel = null;
              ridisegna();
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
    const B = A.acq,
      F = V.filtraAcq(D, { ...filtro(), fornitore: g.key }),
      mt = metodiDi(F),
      cli = A.clienti.find(x => x.key === g.key),
      gg = geoC.get(g.key);
    // dove paghi di più che da un altro fornitore per la stessa voce
    const caro = B.confronti
      .map(cf => ({ cf, me: cf.fornitori.find(x => x.forn === g.key) }))
      .filter(x => x.me && x.me !== x.cf.best && x.me.prezzo > x.cf.best.prezzo);
    const cats = new Map();
    for (const f of F)
      for (const r of f.righe) {
        const k = V.categoria(r);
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
      g.via ? h('div', { class: 'muted small' }, g.via, gg ? ` · posizione ${PREC[gg.prec] || ''}` : '') : null,
      h(
        'dl',
        { class: 'vd-dl' },
        h('dt', {}, 'Acquisti'),
        h('dd', {}, `${eur(g.spesa)} (${pct(g.quota)}) · classe ${g.abc}`),
        h('dt', {}, 'Fatture'),
        h('dd', {}, String(g.n) + (g.note ? ` · note di credito ${eur(g.note)}` : '')),
        h('dt', {}, 'Primo e ultimo acquisto'),
        h('dd', {}, `${data(g.primo)} → ${data(g.ultimo)}`),
        h('dt', {}, 'Ritmo'),
        h('dd', {}, g.ritmo ? `ogni ${g.ritmo} giorni circa` : '—'),
        h('dt', {}, 'Come lo paghi'),
        h(
          'dd',
          { class: 'vd-mt' },
          mt.length ? mt.slice(0, 3).map(([k]) => chipMetodo(k)) : chipMetodo(''),
          g.termini != null ? h('span', { class: 'muted' }, ` a ${g.termini} giorni`) : null,
        ),
        rit ? [h('dt', {}, 'Ritenute trattenute'), h('dd', {}, `${eur(rit)} da versare con l’F24`)] : null,
        cli ? [h('dt', {}, 'È anche cliente'), h('dd', {}, `gli vendi ${eur(cli.fatt)} · saldo ${eur(cli.fatt - g.spesa)}`)] : null,
      ),
      cats.size > 1
        ? [
            h('div', { class: 'vd-st' }, 'Per categoria'),
            hbar(
              [...cats.entries()]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([k, v]) => ({ l: V.nomeCat[k], v })),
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
            h('b', {}, eur(v.spesa)),
            vv?.variazione != null && Math.abs(vv.variazione) >= 0.02
              ? h('small', { class: vv.variazione > 0 ? 'vd-neg' : 'vd-pos' }, `${vv.variazione > 0 ? '+' : '−'}${pct(Math.abs(vv.variazione))}`)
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
                    h('span', { class: 'vd-neg' }, ` ${eur(me.prezzo)}`),
                    h('span', { class: 'muted' }, ` contro ${eur(cf.best.prezzo)} da ${cf.best.nome} · ${eur(me.qta * (me.prezzo - cf.best.prezzo))} in più`),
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
              st.fornitore = g.key;
              st.sel = null;
              ridisegna();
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
    const s = st.sel,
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
          h('div', { class: 'vd-big' }, eur(l.fatt), h('small', {}, ` · ${nn(l.clienti.length, c)}`)),
          h('div', { class: 'vd-st' }, c === 'fornitori' ? 'Chi sono e che cosa compri' : 'Chi sono e che cosa hanno comprato'),
          h(
            'ul',
            { class: 'vd-cl' },
            l.clienti.map(e =>
              h(
                'li',
                {},
                h('button', { type: 'button', class: 'vd-clb', onclick: () => seleziona({ tipo, k: e.key }) }, h('b', {}, e.nome), h('span', {}, eur(val(e)))),
                h('div', { class: 'muted small' }, `${e.n} fatture · ultima ${data(e.ultimo)}`),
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
                      st.comune = l.comune;
                      st.prov = l.prov;
                      st.sel = null;
                      ridisegna();
                    },
                  },
                  ic('search', 15),
                  'Solo questo Comune',
                ),
              )
            : null,
        );
    } else if (s?.tipo === 'prov') {
      const p = GEO?.province[s.k];
      out.push(h('div', { class: 'vd-sh' }, h('b', {}, `${p?.n || s.k} (${s.k})`), chiudiBtn()), h('div', { class: 'muted small' }, p?.r || ''));
      for (const c of insiemi()) {
        const ls = TV(c).luoghi.filter(l => l.prov === s.k),
          tot = ls.reduce((a, l) => a + l.fatt, 0);
        out.push(
          h(
            'div',
            { class: 'vd-big' + (c === 'fornitori' ? ' f' : '') },
            eur(tot),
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
            ? hbar(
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
                  st.prov = s.k;
                  st.sel = null;
                  ridisegna();
                },
              },
              ic('search', 15),
              'Solo questa provincia',
            ),
          ),
        );
    } else if (s?.tipo === 'cliente') {
      const c = A.clienti.find(x => x.key === s.k);
      if (c) out.push(...schedaCliente(c));
    } else if (s?.tipo === 'fornitore' && A.acq) {
      const g = A.acq.fornitori.find(x => x.key === s.k);
      if (g) out.push(...schedaFornitore(g));
    } else {
      const p = A.precisione,
        q = A.acq?.terr?.precisione;
      out.push(
        h('div', { class: 'vd-st' }, 'Dati letti'),
        h(
          'dl',
          { class: 'vd-dl' },
          h('dt', {}, 'Azienda'),
          h('dd', {}, D.me ? `${D.me.nome}${D.me.luogo?.comune ? ` · ${D.me.luogo.comune}` : ''}` : '—'),
          D.fatture.length ? [h('dt', {}, 'Fatture di vendita'), h('dd', {}, `${D.fatture.length.toLocaleString('it-IT')} · fino al ${data(oggi())}`)] : null,
          D.acquisti.length
            ? [h('dt', {}, 'Fatture di acquisto'), h('dd', {}, `${D.acquisti.length.toLocaleString('it-IT')} · ${D.fornitori.size} fornitori`)]
            : null,
          D.scartate.doppie
            ? [
                h('dt', {}, 'Doppioni'),
                h(
                  'dd',
                  {},
                  `${D.scartate.doppie} ${D.scartate.doppie === 1 ? 'fattura caricata due volte, contata una volta' : 'fatture caricate due volte, contate una volta'}`,
                ),
              ]
            : null,
          errori.length ? [h('dt', {}, 'File non letti'), h('dd', {}, String(errori.length))] : null,
          !D.fatture.length ? null : h('dt', {}, 'Clienti sulla mappa'),
          !D.fatture.length
            ? null
            : h(
                'dd',
                {},
                `${p.comune + p.cap + p.provincia} su ${A.clienti.length - p.estero}${p.cap || p.provincia ? ` (${[p.cap ? `${p.cap} dal CAP` : '', p.provincia ? `${p.provincia} dalla provincia` : ''].filter(Boolean).join(', ')})` : ''}${p.estero ? ` · ${p.estero} all'estero` : ''}`,
              ),
          q
            ? [
                h('dt', {}, 'Fornitori sulla mappa'),
                h('dd', {}, `${q.comune + q.cap + q.provincia} su ${A.acq.fornitori.length - q.estero}${q.estero ? ` · ${q.estero} all'estero` : ''}`),
              ]
            : null,
        ),
        D.emittenti.length > 1
          ? h(
              'label',
              { class: 'vd-f' },
              h('span', {}, 'Azienda da analizzare'),
              h(
                'select',
                {
                  class: 'select',
                  onchange: e => {
                    D = V.prepara(invs, e.target.value);
                    st.sel = null;
                    GL.pronto = null;
                    ridisegna();
                  },
                },
                D.emittenti
                  .sort((a, b) => b.n - a.n)
                  .map(e => h('option', { value: e.key, selected: e.key === D.me?.key }, `${e.nome} (${e.vendite} vendite, ${e.acquisti} acquisti)`)),
              ),
            )
          : null,
        h('div', { class: 'vd-st' }, 'Come leggere'),
        !D.fatture.length && D.acquisti.length
          ? h(
              'p',
              { class: 'small muted' },
              'Ci sono solo fatture di acquisto: l’azienda è chi le riceve. Tocca un fornitore per vedere che cosa gli compri e a quali condizioni; in «Cosa compri» le categorie di spesa, i prezzi a confronto e le ritenute. Carica anche le fatture emesse per vedere clienti, margini e vendite meno acquisti. Gli importi sono imponibili (senza IVA). Tutto avviene su questo dispositivo.',
            )
          : null,
        !D.fatture.length
          ? null
          : h(
              'p',
              { class: 'small muted' },
              `Sulla mappa stradale tocca un gruppo per ingrandire, un punto per la sua scheda, una provincia per inquadrarla.${haF() ? ' In viola i clienti, in arancio i fornitori.' : ''} Gli importi sono imponibili (senza IVA), al netto delle note di credito.`,
            ),
        !D.fatture.length
          ? null
          : h(
              'p',
              { class: 'small muted' },
              'Sulla mappa stradale clienti e fornitori stanno all’indirizzo della sede scritta in fattura, fino al numero civico; nelle viste per Comune e provincia, al centro del Comune. Tutto avviene su questo dispositivo: nessun dato viene inviato.',
            ),
      );
    }
    side.replaceChildren(...out.flat(3).filter(Boolean));
  }

  /* contenuto delle schede */
  const kpi = (l, v, sub = null, cls = '') => h('div', { class: 'vd-kpi ' + cls }, h('span', {}, l), h('b', {}, v), sub ? h('small', {}, sub) : null);
  const sez = (titolo, ...kids) => h('section', { class: 'vd-sec' }, h('h3', {}, titolo), ...kids);
  const mesiDati = (lbl = true) =>
    A.mesi.map((m, i) => ({
      v: m.fatt,
      tit: m.nome,
      lbl: lbl && (m.k.endsWith('-01') || i === 0) ? `${V.MESI3[+m.k.slice(5) - 1]} ${m.k.slice(2, 4)}` : V.MESI3[+m.k.slice(5) - 1],
      mostra: m.k.endsWith('-01') || i === 0,
      extra: `${m.n} fatture · ${m.clienti} clienti${m.nuovi ? ` · ${m.nuovi} nuovi` : ''}`,
    }));
  const prevDati = () =>
    (A.previsione?.mesi || []).map(m => ({ v: m.val, lo: m.lo, hi: m.hi, prev: true, tit: `${m.nome} (stima)`, lbl: V.MESI3[+m.k.slice(5) - 1] }));
  function scoperteEl(max = 6) {
    if (!A.scoperte.length) return h('p', { class: 'muted' }, 'Servono più fatture per trovare tendenze.');
    const ICO = { rischio: 'alert', azione: 'bell', stagione: 'cal', bene: 'check', info: 'bulb', territorio: 'home', incassi: 'bank', previsione: 'chart' };
    return h(
      'div',
      { class: 'vd-scop' },
      A.scoperte.slice(0, max).map(s =>
        h(
          'article',
          { class: `vd-sc t-${s.tipo}` },
          h('div', { class: 'vd-sci' }, ic(ICO[s.tipo] || 'bulb', 18)),
          h(
            'div',
            {},
            h('h4', {}, s.titolo),
            h('p', {}, s.testo),
            s.rif
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'linkbtn',
                    onclick: () => {
                      st.tab = s.rif.tab;
                      if (s.rif.segmento) st.segmento = s.rif.segmento;
                      drawMain();
                    },
                  },
                  s.azione || 'Approfondisci',
                )
              : null,
          ),
        ),
      ),
    );
  }
  function tabella(cols, righe, key, { onRow = null, vuoto = 'Nessun dato.' } = {}) {
    const [k, dir] = st.ord[key] || [cols[0].k, 1];
    const sorted = [...righe].sort((a, b) => {
      const x = a[k],
        y = b[k];
      return (x == null) - (y == null) || (typeof x === 'string' ? x.localeCompare(y, 'it') : x - y) * dir;
    });
    return h(
      'div',
      { class: 'vd-tw' },
      h(
        'table',
        { class: 'vd-t' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            cols.map(c =>
              h(
                'th',
                { class: c.num ? 'num' : '', 'aria-sort': k === c.k ? (dir > 0 ? 'ascending' : 'descending') : null },
                h(
                  'button',
                  {
                    type: 'button',
                    onclick: () => {
                      st.ord[key] = [c.k, k === c.k ? -dir : c.num ? -1 : 1];
                      drawMain();
                    },
                  },
                  c.l,
                  k === c.k ? (dir > 0 ? ' ↑' : ' ↓') : '',
                ),
              ),
            ),
          ),
        ),
        h(
          'tbody',
          {},
          sorted.length
            ? sorted.slice(0, 500).map(r =>
                h(
                  'tr',
                  {
                    tabindex: onRow ? '0' : null,
                    class: onRow ? 'cl' : '',
                    onclick: onRow ? () => onRow(r) : null,
                    onkeydown: onRow
                      ? e => {
                          if (e.key === 'Enter') onRow(r);
                        }
                      : null,
                  },
                  cols.map(c => h('td', { class: c.num ? 'num' : '' }, c.f ? c.f(r) : (r[c.k] ?? '—'))),
                ),
              )
            : h('tr', {}, h('td', { colspan: cols.length, class: 'muted' }, vuoto)),
        ),
      ),
    );
  }
  const pv = v => (v == null ? '' : `${v > 0 ? '+' : '−'}${(Math.abs(v) * 100).toFixed(1).replace('.', ',')}%`);
  const cercaInp = ph =>
    h('input', {
      class: 'input vd-q',
      type: 'search',
      placeholder: ph,
      value: st.cerca,
      'aria-label': ph,
      oninput: e => {
        st.cerca = e.target.value;
        const pos = e.target.selectionStart;
        drawMain();
        const el = main.querySelector('.vd-q');
        el?.focus();
        try {
          el?.setSelectionRange(pos, pos);
        } catch {}
      },
    });
  // metodo di pagamento per famiglia: barre con l'etichetta del metodo, i contanti in evidenza
  function metodiEl(lista, chiaveV) {
    if (!lista.length) return h('p', { class: 'muted' }, '—');
    const max = Math.max(1, ...lista.map(m => Math.abs(m[chiaveV]))),
      tot = lista.reduce((a, m) => a + Math.max(0, m[chiaveV]), 0) || 1;
    return h(
      'ol',
      { class: 'vd-hb vd-hbm' },
      lista.map(m =>
        h(
          'li',
          {},
          h('span', { class: 'vd-hbl' }, chipMetodo(m.k === '—' ? '' : m.k)),
          h(
            'span',
            { class: 'vd-hbt' },
            h('i', { class: FattureKit.tabelle.PAG_FAM[m.k] === 'contanti' ? 'w' : '', style: `width:${Math.max(1, (Math.abs(m[chiaveV]) / max) * 100)}%` }),
          ),
          h('span', { class: 'vd-hbv' }, eur(m[chiaveV]), h('small', {}, ' ' + pct(Math.max(0, m[chiaveV]) / tot))),
        ),
      ),
    );
  }
  function sogliaEl(ct, lab) {
    if (!ct?.n) return null;
    return h(
      'div',
      { class: 'vd-soglia' + (ct.soglia.length ? ' bad' : '') },
      ic(ct.soglia.length ? 'alert' : 'receipt', 18),
      h(
        'div',
        {},
        h('b', {}, `${lab} in contanti: ${eur(ct.tot)} in ${ct.n} ${ct.n === 1 ? 'fattura' : 'fatture'}`),
        ct.soglia.length
          ? h(
              'p',
              {},
              `${ct.soglia.length} da 5.000 € in su, che fra soggetti diversi non sono ammesse in contanti (d.lgs. 231/2007): `,
              ct.soglia.slice(0, 4).map((x, i) => [i ? ', ' : '', h('b', {}, x.nome), ` n. ${x.numero} del ${data(x.t)} (${eur(x.imp)})`]),
              '. Verifica come sono state pagate davvero.',
            )
          : h('p', { class: 'muted' }, 'Tutte sotto la soglia di 5.000 €.'),
      ),
    );
  }
  // categorie di spesa: nome, voci principali, andamento mese per mese, valore e variazione degli ultimi 6 mesi
  function categorieEl(B) {
    const max = Math.max(1, ...B.categorie.map(c => c.spesa));
    return h(
      'ol',
      { class: 'vd-cats' },
      B.categorie.map(c =>
        h(
          'li',
          {},
          h(
            'div',
            { class: 'vd-catn' },
            h('b', {}, c.nome),
            h(
              'small',
              { class: 'muted' },
              c.voci
                .slice(0, 3)
                .map(v => v.desc)
                .join(' · '),
            ),
          ),
          h('div', { class: 'vd-catb' }, h('i', { style: `width:${Math.max(1, (c.spesa / max) * 100)}%` })),
          linea(c.mesi, { w: 90, h: 26 }) || h('span'),
          h(
            'div',
            { class: 'vd-catv' },
            h('b', {}, eur(c.spesa)),
            h('small', {}, `${pct(c.quota)} · ${c.fornitori} ${c.fornitori === 1 ? 'fornitore' : 'fornitori'}`),
            c.var6 != null && Math.abs(c.var6) >= 0.05
              ? h('small', { class: c.var6 > 0 ? 'vd-neg' : 'vd-pos', title: 'Ultimi 6 mesi rispetto ai 6 prima' }, `${pv(c.var6)} in 6 mesi`)
              : null,
          ),
        ),
      ),
    );
  }
  // stessa voce da più fornitori: una barra per fornitore con il prezzo medio pagato
  function confrontiEl(B) {
    if (!B.confronti.length)
      return h(
        'p',
        { class: 'muted' },
        'Nessuna voce comprata da più fornitori a prezzi diversi (si confrontano voci con la stessa descrizione e la stessa unità di misura).',
      );
    return h(
      'div',
      { class: 'vd-cfs' },
      B.confronti.slice(0, 6).map(cf => {
        const max = Math.max(...cf.fornitori.map(x => x.prezzo));
        return h(
          'article',
          { class: 'vd-cf' },
          h('div', { class: 'vd-cfh' }, h('b', {}, cf.desc), h('span', { class: 'vd-pos' }, `${eur(cf.risparmio)} risparmiabili`)),
          h(
            'ol',
            {},
            cf.fornitori.map((x, i) =>
              h(
                'li',
                { class: i ? '' : 'best' },
                h('span', { class: 'vd-cfn', title: x.nome }, x.nome),
                h('span', { class: 'vd-cft' }, h('i', { style: `width:${Math.max(4, (x.prezzo / max) * 100)}%` })),
                h('b', {}, `${eur(x.prezzo)}${cf.um ? '/' + cf.um : ''}`),
                h('small', { class: 'muted' }, `${Math.round(x.qta).toLocaleString('it-IT')} ${cf.um || ''} · ${x.n} ${x.n === 1 ? 'volta' : 'volte'}`),
              ),
            ),
          ),
        );
      }),
      h(
        'p',
        { class: 'muted small' },
        `In tutto ${eur(B.risparmio)}: quanto avresti risparmiato comprando ogni voce al prezzo medio del fornitore più conveniente. Confronta anche qualità, tempi di consegna e condizioni.`,
      ),
    );
  }
  function contenuto() {
    if (!D.fatture.length && !D.acquisti.length)
      return [
        h(
          'div',
          { class: 'vd-empty' },
          h('h3', {}, invs.length ? 'Nessuna fattura dell’azienda' : 'Nessuna fattura letta'),
          h(
            'p',
            {},
            invs.length
              ? 'I file caricati non sono fatture elettroniche leggibili dell’azienda. Carica le fatture emesse e ricevute: XML, P7M, lo ZIP del cassetto fiscale o i PDF della fattura elettronica.'
              : 'Carica le fatture emesse (vendite) e ricevute (acquisti): XML, P7M, lo ZIP scaricato dal cassetto fiscale o i PDF della fattura elettronica.',
          ),
        ),
      ];
    const B = A.acq;
    const t = st.tab;
    if (t === 'panoramica')
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Fatturato', eur(A.fatturato), 'imponibile, senza IVA'),
          kpi('Fatture', A.nFatture.toLocaleString('it-IT'), A.nNote ? `${A.nNote} note di credito` : null),
          kpi('Clienti', A.nClienti.toLocaleString('it-IT'), `80% da ${A.pareto.n80}`),
          B ? kpi('Acquisti', eur(B.spesa), `${B.nFornitori} fornitori`) : null,
          B && A.vendite ? kpi('Vendite − acquisti', eur(A.saldo), `acquisti ${pct(B.spesa / A.vendite)} delle vendite`, A.saldo >= 0 ? 'up' : 'down') : null,
          kpi('Fattura media', eur(A.media)),
          A.crescita?.var != null
            ? kpi(
                'Ultimi 12 mesi',
                `${A.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(A.crescita.var))}`,
                'sui 12 mesi prima',
                A.crescita.var >= 0 ? 'up' : 'down',
              )
            : kpi('Periodo', `${data(A.da)}`, `→ ${data(A.a)}`),
        ),
        sez('Scoperte', scoperteEl(A.acq ? 10 : 6)),
        h(
          'div',
          { class: 'vd-two' },
          sez(B ? 'Dove sono clienti e fornitori' : 'Dove sono i clienti', mappa()),
          sez(
            'Andamento mensile',
            B
              ? dueSerie(A.confronto, { desc: 'Vendite e acquisti per mese', meta: true })
              : barre([...mesiDati()], { prev: prevDati(), desc: 'Fatturato per mese', meta: true }),
            !B && A.previsione ? h('p', { class: 'muted small' }, 'In chiaro la stima dei prossimi 3 mesi, con l’intervallo probabile.') : null,
            h('div', { class: 'vd-st' }, 'Primi clienti'),
            hbar(
              A.clienti.slice(0, 5).map(c => ({ l: c.nome, v: c.fatt, sub: pct(c.quota), k: c.key })),
              { onClick: r => seleziona({ tipo: 'cliente', k: r.k }) },
            ),
            B
              ? [
                  h('div', { class: 'vd-st' }, 'Primi fornitori'),
                  hbar(
                    B.fornitori.slice(0, 5).map(g => ({ l: g.nome, v: g.spesa, sub: pct(g.quota), k: g.key })),
                    { onClick: r => seleziona({ tipo: 'fornitore', k: r.k }) },
                  ),
                ]
              : null,
          ),
        ),
      ];
    const sw =
      haC() && haF()
        ? seg(
            st.modo === 'province'
              ? [
                  ['clienti', 'Clienti'],
                  ['fornitori', 'Fornitori'],
                ]
              : [
                  ['tutti', 'Tutti'],
                  ['clienti', 'Clienti'],
                  ['fornitori', 'Fornitori'],
                ],
            st.modo === 'province' && st.chi === 'tutti' ? 'clienti' : st.chi,
            v => {
              st.chi = v;
              if (st.modo === 'strade') {
                GL.inst?.mostra(v);
                avviaGL();
              }
              drawMain();
            },
          )
        : null;
    const tbMappa = () =>
      h(
        'div',
        { class: 'vd-maptb' },
        seg([...(typeof Mappa !== 'undefined' && Mappa.webgl() ? [['strade', 'Strade']] : []), ['bolle', 'Comuni'], ['province', 'Province']], st.modo, v => {
          st.modo = v;
          drawMain();
        }),
        st.modo === 'strade' ? null : sw,
        sedeT()?.distanze
          ? h(
              'span',
              { class: 'muted small' },
              insiemi()
                .map(c => (TV(c).distanze ? `Metà ${c === 'fornitori' ? 'degli acquisti' : 'del fatturato'} entro ${TV(c).distanze.mediana ?? '—'} km` : ''))
                .filter(Boolean)
                .join(' · ') + ' dalla sede',
            )
          : null,
      );
    const listeTerr = () =>
      insiemi().map(c => {
        const T = TV(c),
          Wc = W(c);
        return h(
          'div',
          { class: 'vd-terr' + (c === 'fornitori' ? ' f' : '') },
          insiemi().length > 1 ? h('h3', { class: 'vd-terrh' }, c === 'fornitori' ? 'Fornitori' : 'Clienti') : null,
          T.distanze
            ? sez(
                'Distanza dalla sede',
                hbar(
                  T.distanze.fasce.filter(f => f.n).map(f => ({ l: f.r === Infinity ? 'oltre 250 km' : `entro ${f.r} km`, v: f.fatt, sub: `· ${nn(f.n, c)}` })),
                ),
              )
            : null,
          sez(
            'Regioni',
            hbar(
              T.regioni.slice(0, 10).map(r => ({ l: r.n, v: r.fatt, k: r.n })),
              c === 'clienti'
                ? {
                    onClick: r => {
                      st.regione = r.k;
                      ridisegna();
                    },
                  }
                : {},
            ),
          ),
          sez(
            'Comuni',
            hbar(
              T.luoghi.slice(0, 10).map(l => ({ l: `${l.comune} (${l.prov})`, v: l.fatt, sub: `· ${l.clienti.length}`, k: l.k })),
              { onClick: r => seleziona({ tipo: 'luogo', k: r.k, chi: c }) },
            ),
          ),
          T.estero.length ? sez('Estero', hbar(T.estero.map(e => ({ l: e.paese, v: e.fatt, sub: `· ${e.clienti.length}` })))) : null,
          T.senzaLuogo.n
            ? h('p', { class: 'muted small' }, `${nn(T.senzaLuogo.n, c)} senza un Comune riconoscibile in fattura (${eur(T.senzaLuogo.fatt)}).`)
            : null,
        );
      });
    if (t === 'mappa' && st.modo === 'strade') {
      setTimeout(avviaGL, 0);
      vistaGL();
      return [
        tbMappa(),
        GL.barra,
        GL.wrap,
        GL.avviso,
        h('div', { class: 'vd-two' }, GL.zona, h('div', {}, GL.prec)),
        h('div', { class: 'vd-two vd-terrs' }, ...listeTerr()),
      ];
    }
    if (t === 'mappa') return [tbMappa(), h('div', { class: 'vd-two map' }, mappa({ grande: true }), h('div', {}, ...listeTerr()))];
    if (t === 'clienti') {
      const q = st.cerca.toLowerCase(),
        righe = A.clienti.filter(
          c => (!st.segmento || c.segmento === st.segmento) && (!q || c.nome.toLowerCase().includes(q) || (c.luogo?.comune || '').toLowerCase().includes(q)),
        );
      return [
        h(
          'div',
          { class: 'vd-segs', role: 'group', 'aria-label': 'Segmenti di clienti' },
          h(
            'button',
            {
              type: 'button',
              class: 'vd-segb' + (!st.segmento ? ' on' : ''),
              'aria-pressed': String(!st.segmento),
              onclick: () => {
                st.segmento = '';
                drawMain();
              },
            },
            `Tutti · ${A.clienti.length}`,
          ),
          A.segmenti.map(s =>
            h(
              'button',
              {
                type: 'button',
                class: 'vd-segb' + (st.segmento === s.s ? ' on' : ''),
                'aria-pressed': String(st.segmento === s.s),
                title: segInfo[s.s],
                onclick: () => {
                  st.segmento = st.segmento === s.s ? '' : s.s;
                  drawMain();
                },
              },
              `${s.s} · ${s.n}`,
              h('small', {}, ` ${corto(s.fatt)} €`),
            ),
          ),
        ),
        st.segmento ? h('p', { class: 'muted small' }, segInfo[st.segmento]) : null,
        cercaInp('Cerca un cliente o un Comune'),
        tabella(
          [
            {
              k: 'nome',
              l: 'Cliente',
              f: c => h('span', {}, h('b', {}, c.nome), h('small', { class: 'muted' }, ' ' + (c.luogo?.estero ? c.luogo.paese : c.luogo?.comune || ''))),
            },
            { k: 'fatt', l: 'Fatturato', num: true, f: c => eur(c.fatt) },
            { k: 'quota', l: 'Quota', num: true, f: c => pct(c.quota) },
            { k: 'n', l: 'Fatture', num: true },
            { k: 'ultimo', l: 'Ultimo acquisto', num: true, f: c => data(c.ultimo) },
            { k: 'ritmo', l: 'Ritmo', num: true, f: c => (c.ritmo ? `${c.ritmo} gg` : '—') },
            { k: 'modalita', l: 'Pagamento', f: c => chipMetodo(c.modalita) },
            { k: 'segmento', l: 'Segmento', f: c => chipSeg(c.segmento) },
            { k: 'abc', l: 'ABC' },
          ],
          righe,
          'clienti',
          { onRow: c => seleziona({ tipo: 'cliente', k: c.key }), vuoto: 'Nessun cliente con questi filtri.' },
        ),
      ];
    }
    if (t === 'prodotti')
      return [
        tabella(
          [
            { k: 'desc', l: 'Prodotto o servizio', f: p => h('b', {}, p.desc) },
            { k: 'fatt', l: 'Fatturato', num: true, f: p => eur(p.fatt) },
            { k: 'qta', l: 'Quantità', num: true, f: p => `${Math.round(p.qta).toLocaleString('it-IT')} ${p.um || ''}` },
            { k: 'clienti', l: 'Clienti', num: true },
            { k: 'prezzoMedio', l: 'Prezzo medio', num: true, f: p => (p.prezzoMedio != null ? eur(p.prezzoMedio) : '—') },
            {
              k: 'variazione',
              l: 'Prezzo nel tempo',
              num: true,
              f: p =>
                h(
                  'span',
                  { class: 'vd-pv' },
                  linea(p.prezzi),
                  p.variazione != null ? h('small', { class: p.variazione > 0.005 ? 'up' : p.variazione < -0.005 ? 'down' : '' }, pv(p.variazione)) : null,
                ),
            },
          ],
          A.prodotti,
          'prodotti',
          {
            onRow: p => {
              st.prodotto = st.prodotto === p.k ? '' : p.k;
              ridisegna();
            },
          },
        ),
        h('p', { class: 'muted small' }, 'Tocca un prodotto per vedere solo le vendite che lo contengono (mappa, clienti, andamento).'),
        A.margini?.length ? sez('Margini sui prodotti che compri e rivendi', margineEl()) : null,
        A.coppie.length
          ? sez(
              'Comprati insieme',
              h(
                'ul',
                { class: 'vd-pairs' },
                A.coppie
                  .slice(0, 6)
                  .map(c =>
                    h(
                      'li',
                      {},
                      h('b', {}, c.nomeA),
                      ' + ',
                      h('b', {}, c.nomeB),
                      h('span', { class: 'muted' }, ` · ${c.n} fatture · ${c.lift.toFixed(1)} volte più del caso`),
                    ),
                  ),
              ),
            )
          : null,
      ];
    if ((t === 'fornitori' || t === 'acquisti') && !B)
      return [
        h(
          'div',
          { class: 'vd-empty' },
          h('h3', {}, 'Nessuna fattura di acquisto'),
          h(
            'p',
            {},
            'Carica anche le fatture ricevute dai fornitori (passive): lo ZIP del cassetto fiscale le contiene già. Qui vedrai a chi compri, che cosa, a che prezzo e quando devi pagare.',
          ),
        ),
      ];
    if (t === 'fornitori') {
      const q = st.cerca.toLowerCase(),
        righe = B.fornitori.filter(
          g =>
            !q || g.nome.toLowerCase().includes(q) || (g.luogo?.comune || '').toLowerCase().includes(q) || g.voci.some(v => v.desc.toLowerCase().includes(q)),
        );
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Acquisti', eur(B.spesa), 'imponibile, senza IVA'),
          kpi('Fatture ricevute', B.nFatture.toLocaleString('it-IT'), B.nNote ? `${B.nNote} note di credito` : null),
          kpi('Fornitori', B.nFornitori.toLocaleString('it-IT'), B.top ? `il primo vale ${pct(B.top.quota)}` : null),
          kpi('IVA sugli acquisti', eur(B.iva), 'a credito, stima'),
          B.vicini != null ? kpi('Entro 50 km', pct(B.vicini), 'degli acquisti') : null,
          B.crescita?.var != null
            ? kpi(
                'Ultimi 12 mesi',
                `${B.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(B.crescita.var))}`,
                'sui 12 mesi prima',
                B.crescita.var > 0 ? 'down' : 'up',
              )
            : B.vicini == null
              ? kpi('Termini medi', B.termini != null ? `${B.termini} giorni` : '—', 'per pagare')
              : null,
        ),
        cercaInp('Cerca un fornitore, un Comune o una voce'),
        tabella(
          [
            {
              k: 'nome',
              l: 'Fornitore',
              f: g =>
                h(
                  'span',
                  {},
                  h('b', {}, g.nome),
                  h('small', { class: 'muted' }, ' ' + (g.luogo?.estero ? g.luogo.paese : g.luogo?.comune || '') + (g.cliente ? ' · anche cliente' : '')),
                ),
            },
            { k: 'spesa', l: 'Acquisti', num: true, f: g => eur(g.spesa) },
            { k: 'quota', l: 'Quota', num: true, f: g => pct(g.quota) },
            { k: 'n', l: 'Fatture', num: true },
            { k: 'ultimo', l: 'Ultimo acquisto', num: true, f: g => data(g.ultimo) },
            { k: 'termini', l: 'Termini', num: true, f: g => (g.termini != null ? `${g.termini} gg` : '—') },
            { k: 'modalita', l: 'Pagamento', f: g => chipMetodo(g.modalita) },
            { k: 'km', l: 'Km', num: true, f: g => (g.km != null ? `${g.km}` : '—') },
            { k: 'abc', l: 'ABC' },
          ],
          righe,
          'fornitori',
          { onRow: g => seleziona({ tipo: 'fornitore', k: g.key }), vuoto: 'Nessun fornitore con questi filtri.' },
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Dove sono i fornitori',
            mappa(),
            B.vicini != null
              ? h(
                  'p',
                  { class: 'muted small' },
                  `${pct(B.vicini)} degli acquisti da fornitori entro 50 km dalla sede. Apri «Mappa» per vederli strada per strada.`,
                )
              : null,
          ),
          h(
            'div',
            {},
            sez(
              'Concentrazione',
              h(
                'p',
                {},
                `I primi 3 fornitori valgono ${pct(B.fornitori.slice(0, 3).reduce((a, g) => a + g.quota, 0))} degli acquisti; ${B.fornitori.filter(g => g.abc === 'A').length} fornitori fanno l’80%.`,
              ),
              hbar(
                B.fornitori.slice(0, 8).map(g => ({ l: g.nome, v: g.spesa, sub: pct(g.quota), k: g.key })),
                { onClick: r => seleziona({ tipo: 'fornitore', k: r.k }) },
              ),
            ),
            sez(
              'Fornitori che sono anche clienti',
              (() => {
                const l = B.fornitori.filter(g => g.cliente);
                return l.length
                  ? hbar(
                      l.map(g => ({ l: g.nome, v: g.spesa, sub: `· vendite ${corto(A.clienti.find(c => c.key === g.key)?.fatt || 0)} €`, k: g.key })),
                      { onClick: r => seleziona({ tipo: 'fornitore', k: r.k }) },
                    )
                  : h('p', { class: 'muted' }, 'Nessuno.');
              })(),
            ),
          ),
        ),
      ];
    }
    if (t === 'acquisti') {
      const q = st.cerca.toLowerCase(),
        voci = B.voci.filter(
          v => !q || v.desc.toLowerCase().includes(q) || v.catNome.toLowerCase().includes(q) || v.nomiFornitori.some(n => n.toLowerCase().includes(q)),
        );
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Voci acquistate', B.voci.length.toLocaleString('it-IT'), `80% della spesa da ${B.paretoVoci.n80}`),
          B.categorie[0] ? kpi('Categoria principale', B.categorie[0].nome, `${pct(B.categorie[0].quota)} · ${eur(B.categorie[0].spesa)}`) : null,
          kpi(
            'Risparmio possibile',
            eur(B.risparmio),
            B.confronti.length ? `su ${B.confronti.length} ${B.confronti.length === 1 ? 'voce' : 'voci'} da più fornitori` : 'nessuna voce da più fornitori',
            B.risparmio > 0 ? 'up' : '',
          ),
          A.margini?.length
            ? kpi(
                'Margine sui rivenduti',
                pct(
                  A.margini.reduce((a, m) => a + m.utile, 0) /
                    Math.max(
                      1,
                      A.margini.reduce((a, m) => a + m.vendite, 0),
                    ),
                ),
                `${A.margini.length} ${A.margini.length === 1 ? 'prodotto' : 'prodotti'}`,
              )
            : null,
          B.ritenute ? kpi('Ritenute da versare', eur(B.ritenute.tot), `${B.ritenute.n} fatture di professionisti`) : null,
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Categorie di spesa',
            categorieEl(B),
            h(
              'p',
              { class: 'muted small' },
              'Riconosciute dalle parole della descrizione di ogni riga: indicative. A destra la variazione degli ultimi 6 mesi sui 6 prima.',
            ),
          ),
          sez('Stesso articolo, prezzi diversi', confrontiEl(B)),
        ),
        sez(
          'Che cosa compri',
          cercaInp('Cerca una voce, una categoria o un fornitore'),
          tabella(
            [
              { k: 'desc', l: 'Voce', f: v => h('span', {}, h('b', {}, v.desc), h('small', { class: 'muted' }, ' ' + v.catNome)) },
              { k: 'spesa', l: 'Acquisti', num: true, f: v => eur(v.spesa) },
              { k: 'qta', l: 'Quantità', num: true, f: v => `${Math.round(v.qta).toLocaleString('it-IT')} ${v.um || ''}` },
              { k: 'prezzoMedio', l: 'Prezzo medio', num: true, f: v => (v.prezzoMedio != null ? eur(v.prezzoMedio) : '—') },
              {
                k: 'variazione',
                l: 'Prezzo nel tempo',
                num: true,
                f: v =>
                  h(
                    'span',
                    { class: 'vd-pv' },
                    linea(v.prezzi),
                    v.variazione != null ? h('small', { class: v.variazione > 0.005 ? 'down' : v.variazione < -0.005 ? 'up' : '' }, pv(v.variazione)) : null,
                  ),
              },
              { k: 'fornitori', l: 'Fornitori', num: true, f: v => h('span', { title: v.nomiFornitori.join(', ') }, String(v.fornitori)) },
              { k: 'ritmo', l: 'Ogni', num: true, f: v => (v.ritmo ? `${v.ritmo} gg` : '—') },
              { k: 'prossimo', l: 'Prossimo acquisto', num: true, f: v => (v.prossimo ? data(v.prossimo) : '—') },
            ],
            voci,
            'voci',
            {
              onRow: v => {
                if (v.chiaviFornitori.length === 1) seleziona({ tipo: 'fornitore', k: v.chiaviFornitori[0] });
              },
              vuoto: 'Nessuna voce.',
            },
          ),
          h(
            'p',
            { class: 'muted small' },
            'Il prezzo è quello pagato davvero (importo della riga diviso la quantità, sconti compresi). «Prossimo acquisto» è la data attesa dal ritmo abituale.',
          ),
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Voci con un solo fornitore',
            B.unici.length
              ? hbar(
                  B.unici.map(v => ({ l: v.desc, v: v.spesa, sub: `· ${v.nomiFornitori[0]}`, k: v.chiaviFornitori[0] })),
                  { onClick: r => seleziona({ tipo: 'fornitore', k: r.k }) },
                )
              : h('p', { class: 'muted' }, 'Le voci principali hanno almeno due fornitori.'),
            h(
              'p',
              { class: 'muted small' },
              'Voci comprate più volte, sopra il 2% della spesa, sempre dallo stesso fornitore: se si ferma lui, si ferma la voce.',
            ),
          ),
          A.margini?.length ? sez('Margini sui prodotti che compri e rivendi', margineEl()) : sez('Ritenute d’acconto', ritenuteEl(B)),
        ),
        A.margini?.length && B.ritenute ? sez('Ritenute d’acconto', ritenuteEl(B)) : null,
      ];
    }
    if (t === 'tempo' && !D.fatture.length)
      return [
        sez(
          'Acquisti per mese',
          barre(
            B.mesi.map((m, i) => ({
              v: m.spesa,
              tit: m.nome,
              lbl: m.k.endsWith('-01') || i === 0 ? `${V.MESI3[+m.k.slice(5) - 1]} ${m.k.slice(2, 4)}` : V.MESI3[+m.k.slice(5) - 1],
              mostra: m.k.endsWith('-01') || i === 0,
              extra: `${m.n} fatture`,
            })),
            { h: 260, desc: 'Acquisti per mese' },
          ),
        ),
        sez('Categorie di spesa nel tempo', categorieEl(B)),
      ];
    if (t === 'tempo')
      return [
        B
          ? sez(
              'Vendite e acquisti per mese',
              dueSerie(A.confronto, { desc: 'Vendite e acquisti per mese, con la differenza' }),
              h(
                'p',
                { class: 'muted small' },
                `Nel periodo: vendite ${eur(A.vendite)}, acquisti ${eur(B.spesa)}, differenza ${eur(A.saldo)}. Imponibili; non è l’utile (mancano personale, affitti e le spese senza fattura).`,
              ),
            )
          : null,
        sez(
          'Fatturato per mese',
          barre(mesiDati(), { prev: prevDati(), h: 260, desc: 'Fatturato per mese con la stima dei prossimi tre mesi' }),
          A.previsione
            ? h(
                'p',
                { class: 'muted small' },
                `Stima dei prossimi 3 mesi con la tendenza (${A.previsione.tendenza >= 0 ? 'in crescita' : 'in calo'} di circa ${eur(Math.abs(A.previsione.tendenza))} al mese) e la stagionalità: ${A.previsione.mesi.map(m => `${m.nome} ${eur(m.val)}`).join(', ')}.`,
              )
            : h('p', { class: 'muted small' }, 'Con almeno 12 mesi di fatture compare anche la stima dei prossimi 3 mesi.'),
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Stagionalità: media di ogni mese',
            barre(
              A.stagioni.map(s => ({
                v: s.media || 0,
                tit: s.nome,
                lbl: V.MESI3[s.m],
                extra: s.anni ? `media di ${s.anni} ${s.anni === 1 ? 'anno' : 'anni'}` : 'nessun dato',
              })),
              { h: 200, desc: 'Fatturato medio per mese dell’anno', meta: true },
            ),
          ),
          sez(
            'Clienti nuovi per mese',
            barre(
              A.mesi.map((m, i) => ({ v: m.nuovi, tit: m.nome, lbl: V.MESI3[+m.k.slice(5) - 1], mostra: m.k.endsWith('-01') || i === 0 })),
              { h: 200, fmt: v => `${v} ${v === 1 ? 'cliente nuovo' : 'clienti nuovi'}`, desc: 'Clienti nuovi per mese', meta: true },
            ),
          ),
        ),
        B ? sez('Categorie di spesa nel tempo', categorieEl(B)) : null,
      ];
    if (t === 'incassi' && B) {
      const cassa = h(
        'div',
        { class: 'vd-tw', tabindex: '0', role: 'region', 'aria-label': 'Cassa prevista' },
        h(
          'table',
          { class: 'vd-t vd-cassa' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              ['Scadenze', 'Incassi attesi', 'Pagamenti attesi', 'Saldo'].map((x, i) => h('th', { class: i ? 'num' : '' }, x)),
            ),
          ),
          h(
            'tbody',
            {},
            A.cassa.map(c =>
              h(
                'tr',
                {},
                h('td', {}, c.d === 30 ? 'entro 30 giorni' : `da ${c.d - 29} a ${c.d} giorni`),
                h('td', { class: 'num' }, eur(c.entrate)),
                h('td', { class: 'num' }, eur(c.uscite)),
                h('td', { class: 'num' + (c.saldo < 0 ? ' neg' : '') }, eur(c.saldo)),
              ),
            ),
          ),
        ),
      );
      const iva = A.ivaTrim.length
        ? h(
            'div',
            { class: 'vd-tw', tabindex: '0', role: 'region', 'aria-label': 'IVA per trimestre' },
            h(
              'table',
              { class: 'vd-t vd-cassa' },
              h(
                'thead',
                {},
                h(
                  'tr',
                  {},
                  ['Trimestre', 'IVA sulle vendite', 'IVA sugli acquisti', 'Differenza'].map((x, i) => h('th', { class: i ? 'num' : '' }, x)),
                ),
              ),
              h(
                'tbody',
                {},
                A.ivaTrim
                  .slice(-8)
                  .reverse()
                  .map(x =>
                    h(
                      'tr',
                      {},
                      h('td', {}, x.nome),
                      h('td', { class: 'num' }, eur(x.debito)),
                      h('td', { class: 'num' }, eur(x.credito)),
                      h('td', { class: 'num' + (x.saldo < 0 ? ' neg' : '') }, eur(x.saldo)),
                    ),
                  ),
              ),
            ),
          )
        : null;
      const V0 = !D.fatture.length,
        paghi = sez('Come paghi i fornitori', metodiEl(B.modalita, 'spesa'));
      if (V0)
        cassa.querySelectorAll('tr').forEach(tr => {
          tr.children[1]?.remove();
          tr.children[2]?.remove();
        });
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          V0 ? null : kpi('Incassi attesi a 30 giorni', eur(A.cassa[0].entrate)),
          kpi('Pagamenti attesi a 30 giorni', eur(A.cassa[0].uscite)),
          V0
            ? kpi('Pagamenti attesi da 31 a 60 giorni', eur(A.cassa[1].uscite))
            : kpi('Saldo a 30 giorni', eur(A.cassa[0].saldo), null, A.cassa[0].saldo >= 0 ? 'up' : 'down'),
          V0 ? null : kpi('Incassi dai clienti', A.pagamenti.termini != null ? `${A.pagamenti.termini} giorni` : '—', 'termini medi'),
          kpi('Pagamenti ai fornitori', B.termini != null ? `${B.termini} giorni` : '—', 'termini medi'),
        ),
        V0 ? null : sogliaEl(A.pagamenti.contanti, 'Incassi'),
        sogliaEl(B.contanti, 'Pagamenti'),
        sez(
          V0 ? 'Pagamenti previsti' : 'Cassa prevista',
          cassa,
          h('p', { class: 'muted small' }, 'Dalle scadenze scritte nelle fatture: il programma non sa quali sono già state incassate o pagate.'),
        ),
        h(
          'div',
          { class: 'vd-two' },
          V0 ? paghi : sez('Come pagano i clienti', metodiEl(A.pagamenti.modalita, 'fatt')),
          V0 ? (B.ritenute ? sez('Ritenute d’acconto', ritenuteEl(B)) : null) : paghi,
        ),
        V0
          ? null
          : h(
              'div',
              { class: 'vd-two' },
              sez(
                'IVA per trimestre (stima)',
                iva,
                h(
                  'p',
                  { class: 'muted small' },
                  'IVA delle vendite meno IVA degli acquisti caricati. È una stima: non tiene conto di detraibilità, scissione dei pagamenti, inversione contabile, acconti e crediti precedenti. Per il versamento fa fede la liquidazione del commercialista.',
                ),
              ),
              B.ritenute ? sez('Ritenute d’acconto', ritenuteEl(B)) : null,
            ),
      ];
    }
    if (t === 'incassi')
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Termini medi', A.pagamenti.termini != null ? `${A.pagamenti.termini} giorni` : '—', 'dalla data della fattura alla scadenza'),
          ...A.pagamenti.futuro.map((f, i) => kpi(`Scadenze entro ${f.d} giorni`, eur(f.imp), `${f.n} rate${i ? '' : ' · da verificare in banca'}`)),
        ),
        sogliaEl(A.pagamenti.contanti, 'Incassi'),
        h(
          'div',
          { class: 'vd-two' },
          sez('Come pagano i clienti', metodiEl(A.pagamenti.modalita, 'fatt')),
          sez(
            'Termini di 90 giorni o più',
            A.pagamenti.lunghi.length
              ? hbar(
                  A.pagamenti.lunghi.map(c => ({ l: c.nome, v: c.fatt, sub: `· ${c.termini} gg`, k: c.key })),
                  { onClick: r => seleziona({ tipo: 'cliente', k: r.k }) },
                )
              : h('p', { class: 'muted' }, 'Nessun cliente con termini così lunghi.'),
          ),
        ),
        h('p', { class: 'muted small' }, 'Le scadenze vengono dalle fatture: il programma non sa quali sono già state incassate.'),
      ];
    return [];
  }
  function margineEl() {
    return h(
      'div',
      {},
      tabella(
        [
          { k: 'desc', l: 'Prodotto', f: m => h('span', {}, h('b', {}, m.desc), h('small', { class: 'muted' }, ' da ' + m.fornitori.slice(0, 2).join(', '))) },
          { k: 'pa', l: 'Compri a', num: true, f: m => eur(m.pa) },
          { k: 'pv', l: 'Vendi a', num: true, f: m => eur(m.pv) },
          { k: 'margine', l: 'Margine', num: true, f: m => h('b', { class: m.margine < 0.15 ? 'vd-neg' : '' }, pct(m.margine)) },
          { k: 'utile', l: 'Sul periodo', num: true, f: m => eur(m.utile) },
          {
            k: 'varA',
            l: 'Prezzi (acquisto / vendita)',
            num: true,
            f: m => h('span', { class: 'muted' }, `${m.varA == null ? '—' : pv(m.varA)} / ${m.varV == null ? '—' : pv(m.varV)}`),
          },
        ],
        A.margini,
        'margini',
        {},
      ),
      h(
        'p',
        { class: 'muted small' },
        'Stessa descrizione (o stesso codice articolo) nelle vendite e negli acquisti, stessa unità di misura. Prezzi medi pagati e incassati: il margine non tiene conto di trasporti, scarti e magazzino.',
      ),
    );
  }
  function ritenuteEl(B) {
    if (!B.ritenute) return h('p', { class: 'muted' }, 'Nessuna ritenuta d’acconto nelle fatture di acquisto.');
    return h(
      'div',
      {},
      barre(
        B.ritenute.mesi.map((m, i) => ({ v: m.imp, tit: m.nome, lbl: V.MESI3[+m.k.slice(5) - 1], mostra: m.k.endsWith('-01') || i === 0 })),
        { h: 160, desc: 'Ritenute d’acconto per mese della fattura', meta: true },
      ),
      hbar(
        B.ritenute.fornitori.slice(0, 6).map(x => ({ l: x.nome, v: x.imp, k: x.key })),
        { onClick: r => seleziona({ tipo: 'fornitore', k: r.k }) },
      ),
      h(
        'p',
        { class: 'muted small' },
        `In tutto ${eur(B.ritenute.tot)} trattenuti a professionisti e agenti: li versa l’azienda con l’F24 entro il 16 del mese dopo il pagamento (qui per mese della fattura).`,
      ),
    );
  }

  /* filtri in una riga sopra i contenuti; schede */
  const TABS = () =>
    D.fatture.length
      ? [
          ['panoramica', 'Panoramica'],
          ['mappa', 'Mappa'],
          ['clienti', 'Clienti'],
          ...(D.acquisti.length
            ? [
                ['fornitori', 'Fornitori'],
                ['acquisti', 'Cosa compri'],
              ]
            : []),
          ['prodotti', 'Prodotti'],
          ['tempo', 'Andamento'],
          ['incassi', D.acquisti.length ? 'Incassi e pagamenti' : 'Incassi'],
        ]
      : D.acquisti.length
        ? [
            ['fornitori', 'Fornitori'],
            ['acquisti', 'Cosa compri'],
            ['mappa', 'Mappa'],
            ['tempo', 'Andamento'],
            ['incassi', 'Pagamenti'],
          ]
        : [];
  function barraFiltri() {
    const attivi = [
      st.regione && ['regione', st.regione],
      st.prov && !st.comune && ['prov', `Provincia ${st.prov}`],
      st.comune && ['comune', `${st.comune}${st.prov ? ` (${st.prov})` : ''}`],
      st.estero && ['estero', 'Estero'],
      st.cliente && ['cliente', D.clienti.get(st.cliente)?.nome || 'cliente'],
      st.fornitore && ['fornitore', `Fornitore: ${D.fornitori.get(st.fornitore)?.nome || ''}`],
      st.prodotto && [
        'prodotto',
        A.prodotti.find(p => p.k === st.prodotto)?.desc || D.fatture.flatMap(f => f.righe).find(r => r.k === st.prodotto)?.desc || 'prodotto',
      ],
    ].filter(Boolean);
    return h(
      'div',
      { class: 'vd-filt' },
      h(
        'label',
        { class: 'vd-f' },
        h('span', {}, 'Periodo'),
        h(
          'select',
          {
            class: 'select',
            onchange: e => {
              st.periodo = e.target.value;
              ridisegna();
            },
          },
          periodi().map(([v, l]) => h('option', { value: v, selected: st.periodo === v }, l)),
        ),
      ),
      !D.fatture.length
        ? null
        : h(
            'label',
            { class: 'vd-f' },
            h('span', {}, 'Clienti'),
            h(
              'select',
              {
                class: 'select',
                onchange: e => {
                  st.tipoCli = e.target.value;
                  ridisegna();
                },
              },
              [
                ['', 'Tutti'],
                ['aziende', 'Aziende'],
                ['privati', 'Privati'],
                ['pa', 'Pubblica amministrazione'],
              ].map(([v, l]) => h('option', { value: v, selected: st.tipoCli === v }, l)),
            ),
          ),
      attivi.map(([k, l]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'vd-chipf',
            'aria-label': `Togli il filtro ${l}`,
            onclick: () => {
              st[k] = k === 'estero' ? false : '';
              if (k === 'prov' || k === 'comune') {
                st.comune = '';
                st.prov = '';
              }
              ridisegna();
            },
          },
          l,
          ic('x', 14),
        ),
      ),
    );
  }
  const main = h('div', { class: 'ws-main vd-main' }),
    side = h('div', { class: 'vd-side' });
  function drawMain() {
    nascondiTip();
    main.replaceChildren(
      ...[
        h('div', { class: 'toolbar vd-tb' }, barraFiltri()),
        TABS().length
          ? h(
              'div',
              { class: 'vd-tabs', role: 'tablist', 'aria-label': 'Analisi' },
              TABS().map(([k, l]) =>
                h(
                  'button',
                  {
                    type: 'button',
                    role: 'tab',
                    class: 'vd-tab' + (st.tab === k ? ' on' : ''),
                    'aria-selected': String(st.tab === k),
                    onclick: () => {
                      st.tab = k;
                      drawMain();
                    },
                  },
                  l,
                ),
              ),
            )
          : null,
        h('div', { class: 'vd-body', role: 'tabpanel' }, ...contenuto().filter(Boolean)),
        tip,
      ].filter(Boolean),
    );
  }
  function ridisegna() {
    calcola();
    drawMain();
    drawSide();
  }

  /* Excel: clienti, prodotti, mesi, luoghi, fatture e scoperte */
  async function excel() {
    if (!D.fatture.length && !D.acquisti.length) return toast('Nessuna fattura da esportare', 'error');
    await withBusy('Preparazione del file Excel…', async () => {
      const b = { bold: true, fill: '#EEF2FF' },
        n = v => ({ v: +v || 0, t: 'n', fmt: '#,##0.00' }),
        i = v => ({ v: +v || 0, t: 'n', fmt: '0' }),
        p = v => ({ v: +v || 0, t: 'n', fmt: '0.0%' }),
        d = t => (t ? { v: Math.round((t - Date.UTC(1899, 11, 30)) / DAY), t: 'd', fmt: 'dd/mm/yyyy' } : null),
        s = v => ({ v: v ?? '' });
      const head = l => l.map(x => ({ v: x, ...b }));
      const mNome = f =>
        !f.metodo?.codici?.length
          ? f.modalita
            ? V.MOD_PAG[f.modalita] || f.modalita
            : 'Non indicato'
          : f.metodo.nome + (f.metodo.oltreSoglia ? ' (contanti da 5.000 € in su)' : '');
      const B = A.acq,
        sheets = [
          { name: 'Scoperte', widths: [40, 110], rows: [head(['Scoperta', 'Dettaglio']), ...A.scoperte.map(x => [s(x.titolo), { v: x.testo, wrap: true }])] },
          {
            name: 'Clienti',
            freeze: 1,
            widths: [34, 16, 22, 8, 16, 10, 10, 14, 14, 10, 16, 8, 30],
            rows: [
              head([
                'Cliente',
                'P.IVA',
                'Comune',
                'Prov.',
                'Regione',
                'Fatturato',
                'Quota',
                'Fatture',
                'Primo acquisto',
                'Ultimo acquisto',
                'Ritmo (giorni)',
                'Segmento',
                'ABC',
                'Prodotto principale',
                'Metodo di pagamento',
                'Termini (giorni)',
              ]),
              ...A.clienti.map(c => [
                s(c.nome),
                s(c.piva),
                s(c.luogo?.estero ? c.luogo.paese : c.luogo?.comune),
                s(c.luogo?.prov),
                s(c.luogo?.regione),
                n(c.fatt),
                p(c.quota),
                i(c.n),
                d(c.primo),
                d(c.ultimo),
                c.ritmo ? i(c.ritmo) : null,
                s(c.segmento),
                s(c.abc),
                s(c.prodotti[0]?.desc),
                s(c.modalita ? V.MOD_PAG[c.modalita] || c.modalita : 'Non indicato'),
                c.termini != null ? i(c.termini) : null,
              ]),
            ],
          },
          {
            name: 'Prodotti',
            freeze: 1,
            widths: [44, 14, 12, 8, 10, 14, 14],
            rows: [
              head(['Prodotto o servizio', 'Fatturato', 'Quantità', 'U.M.', 'Clienti', 'Prezzo medio', 'Variazione prezzo']),
              ...A.prodotti.map(x => [
                s(x.desc),
                n(x.fatt),
                n(x.qta),
                s(x.um),
                i(x.clienti),
                x.prezzoMedio != null ? n(x.prezzoMedio) : null,
                x.variazione != null ? p(x.variazione) : null,
              ]),
            ],
          },
          {
            name: 'Mesi',
            freeze: 1,
            widths: [18, 14, 10, 10, 12],
            rows: [
              head(['Mese', 'Fatturato', 'Fatture', 'Clienti', 'Clienti nuovi']),
              ...A.mesi.map(m => [s(m.nome), n(m.fatt), i(m.n), i(m.clienti), i(m.nuovi)]),
              ...(A.previsione?.mesi || []).map(m => [s(`${m.nome} (stima)`), n(m.val), null, null, null]),
            ],
          },
          {
            name: 'Territorio',
            freeze: 1,
            widths: [26, 8, 18, 14, 10, 10, 60],
            rows: [
              head(['Comune', 'Prov.', 'Regione', 'Fatturato', 'Clienti', 'Km dalla sede', 'Clienti']),
              ...A.luoghi.map(l => [
                s(l.comune),
                s(l.prov),
                s(l.regione),
                n(l.fatt),
                i(l.clienti.length),
                l.km != null ? i(l.km) : null,
                s(l.clienti.map(c => c.nome).join(', ')),
              ]),
              ...A.estero.map(e => [s(e.paese), s(e.naz), s('Estero'), n(e.fatt), i(e.clienti.length), null, s(e.clienti.map(c => c.nome).join(', '))]),
            ],
          },
          {
            name: 'Fatture',
            freeze: 1,
            widths: [12, 12, 8, 34, 14, 12, 14, 30],
            rows: [
              head(['Data', 'Numero', 'Tipo', 'Cliente', 'Imponibile', 'IVA', 'Totale', 'Metodo di pagamento', 'File']),
              ...V.filtra(D, filtro()).map(f => [d(f.t), s(f.numero), s(f.tipo), s(f.cliNome), n(f.imp), n(f.iva), n(f.tot), s(mNome(f)), s(f.file)]),
            ],
          },
        ];
      // senza vendite restano solo i fogli degli acquisti; con gli acquisti, cinque fogli in più
      if (!D.fatture.length) sheets.splice(0, sheets.length, sheets[0]);
      if (B)
        sheets.push(
          {
            name: 'Fornitori',
            freeze: 1,
            widths: [34, 16, 22, 8, 14, 10, 10, 14, 14, 12, 8, 12, 30],
            rows: [
              head([
                'Fornitore',
                'P.IVA',
                'Comune o paese',
                'Prov.',
                'Acquisti',
                'Quota',
                'Fatture',
                'Primo acquisto',
                'Ultimo acquisto',
                'Termini (giorni)',
                'ABC',
                'Anche cliente',
                'Voce principale',
                'Metodo di pagamento',
                'Km dalla sede',
              ]),
              ...B.fornitori.map(g => [
                s(g.nome),
                s(g.piva),
                s(g.luogo?.estero ? g.luogo.paese : g.luogo?.comune),
                s(g.luogo?.prov),
                n(g.spesa),
                p(g.quota),
                i(g.n),
                d(g.primo),
                d(g.ultimo),
                g.termini != null ? i(g.termini) : null,
                s(g.abc),
                s(g.cliente ? 'sì' : ''),
                s(g.voci[0]?.desc),
                s(g.modalita ? V.MOD_PAG[g.modalita] || g.modalita : 'Non indicato'),
                g.km != null ? i(g.km) : null,
              ]),
            ],
          },
          {
            name: 'Voci di spesa',
            freeze: 1,
            widths: [44, 26, 14, 12, 8, 10, 14, 14, 12, 14, 40],
            rows: [
              head([
                'Voce',
                'Categoria',
                'Acquisti',
                'Quantità',
                'U.M.',
                'Fornitori',
                'Prezzo medio',
                'Variazione prezzo',
                'Ogni (giorni)',
                'Prossimo acquisto',
                'Fornitori',
              ]),
              ...B.voci.map(v => [
                s(v.desc),
                s(v.catNome),
                n(v.spesa),
                n(v.qta),
                s(v.um),
                i(v.fornitori),
                v.prezzoMedio != null ? n(v.prezzoMedio) : null,
                v.variazione != null ? p(v.variazione) : null,
                v.ritmo ? i(v.ritmo) : null,
                d(v.prossimo),
                s(v.nomiFornitori.join(', ')),
              ]),
            ],
          },
          {
            name: 'Categorie di spesa',
            freeze: 1,
            widths: [32, 14, 10, 10, 16, 60],
            rows: [
              head(['Categoria', 'Acquisti', 'Quota', 'Fornitori', 'Ultimi 6 mesi su 6 prima', 'Voci principali']),
              ...B.categorie.map(c => [
                s(c.nome),
                n(c.spesa),
                p(c.quota),
                i(c.fornitori),
                c.var6 != null ? p(c.var6) : null,
                s(c.voci.map(v => v.desc).join(', ')),
              ]),
            ],
          },
          {
            name: 'Prezzi a confronto',
            freeze: 1,
            widths: [40, 8, 34, 14, 12, 14],
            rows: [
              head(['Voce', 'U.M.', 'Fornitore', 'Prezzo medio', 'Quantità', 'Spesa in più']),
              ...B.confronti.flatMap(cf =>
                cf.fornitori.map((x, k) => [
                  s(cf.desc),
                  s(cf.um),
                  s(x.nome + (k ? '' : ' (il più conveniente)')),
                  n(x.prezzo),
                  n(x.qta),
                  n(x.qta * (x.prezzo - cf.best.prezzo)),
                ]),
              ),
            ],
          },
          {
            name: 'Vendite e acquisti',
            freeze: 1,
            widths: [18, 14, 14, 14],
            rows: [head(['Mese', 'Vendite', 'Acquisti', 'Differenza']), ...(A.confronto || []).map(m => [s(m.nome), n(m.vendite), n(m.acquisti), n(m.saldo)])],
          },
          {
            name: 'Cassa e IVA',
            widths: [26, 16, 16, 16],
            rows: [
              head(['Scadenze', 'Incassi attesi', 'Pagamenti attesi', 'Saldo']),
              ...(A.cassa || []).map(c => [s(c.d === 30 ? 'entro 30 giorni' : `da ${c.d - 29} a ${c.d} giorni`), n(c.entrate), n(c.uscite), n(c.saldo)]),
              [],
              head(['Trimestre', 'IVA vendite', 'IVA acquisti', 'Differenza (stima)']),
              ...(A.ivaTrim || []).map(x => [s(x.nome), n(x.debito), n(x.credito), n(x.saldo)]),
            ],
          },
          {
            name: 'Fatture di acquisto',
            freeze: 1,
            widths: [12, 14, 8, 34, 14, 12, 14, 12, 26, 30],
            rows: [
              head(['Data', 'Numero', 'Tipo', 'Fornitore', 'Imponibile', 'IVA', 'Totale', 'Ritenuta', 'Metodo di pagamento', 'File']),
              ...V.filtraAcq(D, filtro()).map(f => [
                d(f.t),
                s(f.numero),
                s(f.tipo),
                s(f.fornNome),
                n(f.imp),
                n(f.iva),
                n(f.tot),
                f.rit ? n(f.rit) : null,
                s(mNome(f)),
                s(f.file),
              ]),
            ],
          },
        );
      if (B && A.margini?.length)
        sheets.push({
          name: 'Margini',
          freeze: 1,
          widths: [40, 8, 14, 14, 10, 14, 14, 14, 30],
          rows: [
            head([
              'Prodotto',
              'U.M.',
              'Prezzo d’acquisto',
              'Prezzo di vendita',
              'Margine',
              'Utile sul periodo',
              'Variazione acquisto',
              'Variazione vendita',
              'Fornitori',
            ]),
            ...A.margini.map(m => [
              s(m.desc),
              s(m.um),
              n(m.pa),
              n(m.pv),
              p(m.margine),
              n(m.utile),
              m.varA != null ? p(m.varA) : null,
              m.varV != null ? p(m.varV) : null,
              s(m.fornitori.join(', ')),
            ]),
          ],
        });
      if (B?.ritenute)
        sheets.push({
          name: 'Ritenute',
          freeze: 1,
          widths: [22, 14, 4, 34, 14],
          rows: [
            head(['Mese della fattura', 'Ritenute']),
            ...B.ritenute.mesi.map(m => [s(m.nome), n(m.imp)]),
            [],
            head(['Fornitore', 'Ritenute']),
            ...B.ritenute.fornitori.map(x => [s(x.nome), n(x.imp)]),
          ],
        });
      const bytes = await XlsxOut.build(sheets, { title: 'Analisi di vendite e acquisti' });
      showResult(
        [
          {
            name: `Analisi vendite e acquisti - ${D.me?.nome || 'azienda'}.xlsx`.replace(/[\\/:*?"<>|]+/g, '-'),
            bytes,
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            info: `${sheets.length} fogli: ${sheets.map(x => x.name.toLowerCase()).join(', ')}`,
          },
        ],
        { title: 'Analisi pronta', note: 'Gli importi sono imponibili al netto delle note di credito. Il file resta sul tuo dispositivo.' },
      );
    });
  }

  const ws = workspace(
    stage,
    main,
    [side],
    [
      h('button', { class: 'btn primary big btn-run', onclick: excel }, ic('download', 18), 'Scarica l’analisi in Excel'),
      h('div', { class: 'muted small vd-foot' }, 'Clienti, fornitori, cosa compri, margini, cassa e fatture in un file.'),
    ],
  );
  ws.classList.add('vd-ws');
  // se la finestra cambia larghezza, i grafici si ridisegnano sulla misura nuova
  let lw = 0,
    rz = 0;
  const onRz = () => {
    if (!ws.isConnected) return removeEventListener('resize', onRz);
    clearTimeout(rz);
    rz = setTimeout(() => {
      const w = main.clientWidth;
      if (Math.abs(w - lw) > 40) {
        lw = w;
        drawMain();
      }
    }, 200);
  };
  addEventListener('resize', onRz);
  if (errori.length && !D.fatture.length && !D.acquisti.length) toast(`${errori.length} file non letti: ${errori[0][1]}`, 'error');
  ridisegna();
}
