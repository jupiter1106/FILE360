import { tick, workspace } from './app/attrezzi-pdf.js';
import { toast } from './app/avvio.js';
import { FattureKit } from './app/fatture-kit.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { Busy, withBusy } from './app/lavori.js';
import { GEO_IT } from './geo-it.js';
import { Mappa } from './mappa.js';
import { venditeExcel } from './vendite-ui/excel.js';
import { venditeMappa } from './vendite-ui/mappa.js';
import { venditeSchede } from './vendite-ui/schede.js';
import { statoVendite } from './vendite-ui/stato.js';
import { Vendite } from './vendite.js';
import STILE_DEL_MODULO from './stile/moduli/vendite-ui.css';
aggiungiStile(STILE_DEL_MODULO, 'vendite-ui');
/* Analisi delle vendite: interfaccia dello strumento */
/* ---------- lo strumento: filtri in alto, schede, mappa, dettagli nel pannello laterale ---------- */
export async function startVendite(stage, files = []) {
  // lo stato di questa apertura, condiviso con le parti della cartella vendite-ui/ (stato.js e le fabbriche)
  const vd = statoVendite();
  vd.barre = barre;
  venditeMappa(vd);
  venditeSchede(vd);
  venditeExcel(vd);

  const V = Vendite;
  vd.V = V;
  const eur = V.eur;
  vd.eur = eur;
  const pct = V.pct;
  vd.pct = pct;
  const DAY = 864e5;
  vd.DAY = DAY;
  const NS = 'http://www.w3.org/2000/svg';
  const S = (tag, attrs = {}, ...kids) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  };
  vd.S = S;
  const corto = v => {
    const a = Math.abs(v);
    return a >= 1e6
      ? `${(v / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} mln`
      : a >= 1e3
        ? `${Math.round(v / 1e3).toLocaleString('it-IT')} k`
        : Math.round(v).toLocaleString('it-IT');
  };
  vd.corto = corto;
  const data = t => (t ? new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  vd.data = data;

  /* lettura dei file: XML, P7M, ZIP (anche annidati) e PDF con l'XML incorporato o nel formato del foglio di stile */
  const invs = [];
  vd.invs = invs;
  const errori = [];
  vd.errori = errori;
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
  vd.D = V.prepara(invs);
  const st = {
    tab: vd.D.fatture.length || !vd.D.acquisti.length ? 'panoramica' : 'fornitori',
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
  vd.st = st;
  vd.A = null;
  const tutte = () => [...vd.D.fatture, ...vd.D.acquisti];
  const periodi = () => {
    const anni = [...new Set(tutte().map(f => new Date(f.t).getFullYear()))].sort();
    return [['tutto', 'Tutto il periodo'], ['12', 'Ultimi 12 mesi'], ...anni.reverse().map(y => [String(y), `Anno ${y}`])];
  };
  vd.periodi = periodi;
  const ultima = () => Math.max(vd.D.fatture[vd.D.fatture.length - 1]?.t || 0, vd.D.acquisti[vd.D.acquisti.length - 1]?.t || 0) || Date.now();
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
  vd.filtro = filtro;
  // «oggi» per l'analisi è il giorno dell'ultima fattura caricata: un archivio dell'anno scorso non fa sembrare fermi tutti i clienti
  const oggi = () => ultima();
  vd.oggi = oggi;
  const calcola = () => {
    vd.A = V.analizza(vd.D, filtro(), oggi());
  };
  vd.calcola = calcola;

  /* grafici (SVG): barre verticali con previsione, barre orizzontali, linea dei prezzi */
  const tip = h('div', { class: 'vd-tip', role: 'tooltip', hidden: true });
  vd.tip = tip;
  const mostraTip = (e, html) => {
    tip.replaceChildren(...html);
    tip.hidden = false;
    const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect?.() || e.currentTarget.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2,
      y = e.clientY || r.top;
    tip.style.left = `${Math.min(innerWidth - 240, Math.max(8, x + 14))}px`;
    tip.style.top = `${Math.max(8, y - 10)}px`;
  };
  vd.mostraTip = mostraTip;
  const nascondiTip = () => {
    tip.hidden = true;
  };
  vd.nascondiTip = nascondiTip;
  // larghezza vera del grafico: il testo resta di 11 px su telefono e su computer
  const larg = (meta = false) => {
    const cw = Math.max(300, (main.clientWidth || 760) - 48);
    return Math.round(meta && innerWidth > 1200 ? (cw - 24) / 2 : cw);
  };
  vd.larg = larg;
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
  vd.hbar = hbar;

  /* mappa per Comuni e province (SVG): province e regioni dai confini ISTAT, un cerchio per Comune grande come il valore,
     viola per i clienti e arancio per i fornitori; la sede con i cerchi di 50 e 100 km. Zoom con la rotella e i pulsanti, morbido. */
  const GEO = typeof GEO_IT !== 'undefined' ? GEO_IT : null;
  vd.GEO = GEO;
  vd.vb = GEO ? [0, 0, GEO.proj.w, GEO.proj.h] : [0, 0, 1000, 1300];
  vd.primaVolta = true;
  vd.rdT = 0;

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
  vd.GL = GL;
  const geoC = new Map();
  vd.geoC = geoC;
  vd.sedeGL = null;
  const PREC = {
    civico: 'al civico',
    stimato: 'civico stimato tra i vicini',
    via: 'sulla via (civico non trovato)',
    comune: 'al centro del Comune',
    cap: 'dal CAP',
    provincia: 'al centro della provincia',
  };
  vd.PREC = PREC;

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
  vd.segInfo = segInfo;

  const main = h('div', { class: 'ws-main vd-main' });
  vd.main = main;
  const side = h('div', { class: 'vd-side' });
  vd.side = side;

  const ws = workspace(
    stage,
    main,
    [side],
    [
      h('button', { class: 'btn primary big btn-run', onclick: vd.excel }, ic('download', 18), 'Scarica l’analisi in Excel'),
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
        vd.drawMain();
      }
    }, 200);
  };
  addEventListener('resize', onRz);
  if (errori.length && !vd.D.fatture.length && !vd.D.acquisti.length) toast(`${errori.length} file non letti: ${errori[0][1]}`, 'error');
  vd.ridisegna();
}
