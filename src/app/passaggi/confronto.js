import { openPdf } from '../attrezzi-pdf.js';
import { DPR, iconBtn, plural } from '../avvio.js';
import { Flow } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { cambiate } from './unione.js';
/* Passaggi › vedi che cosa ha cambiato un passaggio, dentro Visualizza: una riga sopra le pagine dice quante ne ha toccate e le
   scorre, le miniature di quelle pagine hanno un segno, sulla pagina sono cerchiati i punti diversi. Dove c'è posto (computer)
   la pagina di prima e quella di dopo stanno una accanto all'altra, nello stesso riquadro: scorrono e si ingrandiscono
   insieme. Dove non c'è, «Prima» la mostra com'era. Non apre altre finestre e non cambia il documento. */
const fatti = new WeakMap(); // passaggio → che cosa ha cambiato
export function cosaCambia(v) {
  if (!fatti.has(v)) {
    const p = cambiate(v.padre.bytes, v.bytes, v.tool);
    p.catch(() => fatti.delete(v));
    fatti.set(v, p);
  }
  return fatti.get(v);
}

/* i punti diversi fra due disegni della stessa pagina: rettangoli in punti. Si guarda a quadretti: quelli vicini si uniscono */
const LATO = 10;
async function diversi(a, b) {
  const [x, y] = await Promise.all(
    [a, b].map(async p => {
      const vp = p.getViewport({ scale: 1 }),
        c = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)),
        t = c.getContext('2d', { willReadFrequently: true });
      t.fillStyle = '#fff';
      t.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: t, viewport: vp }).promise;
      return t.getImageData(0, 0, c.width, c.height);
    }),
  );
  if (x.width !== y.width || x.height !== y.height) return [];
  const W = Math.ceil(x.width / LATO),
    H = Math.ceil(x.height / LATO),
    q = new Uint8Array(W * H);
  let n = 0;
  for (let i = 0; i < x.data.length; i += 4)
    if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 60) {
      const k = i >> 2,
        j = Math.floor(Math.floor(k / x.width) / LATO) * W + Math.floor((k % x.width) / LATO);
      n += !q[j];
      q[j] = 1;
    }
  if (n > q.length / 2) return []; // è cambiata tutta la pagina: cerchiarla non dice niente
  const out = [];
  for (let s = 0; s < q.length; s++) {
    if (q[s] !== 1) continue;
    const r = [W, H, 0, 0],
      coda = [s];
    q[s] = 2;
    while (coda.length) {
      const j = coda.pop(),
        cx = j % W,
        cy = (j - cx) / W;
      r[0] = Math.min(r[0], cx);
      r[1] = Math.min(r[1], cy);
      r[2] = Math.max(r[2], cx + 1);
      r[3] = Math.max(r[3], cy + 1);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const X = cx + dx,
            Y = cy + dy;
          if (X >= 0 && Y >= 0 && X < W && Y < H && q[Y * W + X] === 1) {
            q[Y * W + X] = 2;
            coda.push(Y * W + X);
          }
        }
    }
    out.push({ x: r[0] * LATO, y: r[1] * LATO, w: (r[2] - r[0]) * LATO, h: (r[3] - r[1]) * LATO });
  }
  return out.length > 40 ? [] : out;
}

// [2, 5, 6, 7] → «2, 5-7»; oltre quattro gruppi si dice solo quante sono
const gruppi = l => {
  const g = [];
  for (const n of l) g.at(-1)?.[1] === n - 1 ? (g.at(-1)[1] = n) : g.push([n, n]);
  return g.length > 4 ? '' : g.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(', ');
};
const cambiateLe = (l, tot) => {
  const g = gruppi(l);
  if (l.length === 1) return `cambiata la pagina ${g}`;
  return l.length === tot ? `cambiate tutte le ${tot} pagine` : g ? `cambiate le pagine ${g}` : `cambiate ${l.length} pagine`;
};
const frase = (r, v) => {
  const uguali = r.dove.filter(x => !x.nuova && !x.spostata).map(x => x.n),
    nuove = r.dove.filter(x => x.nuova).length,
    spostate = r.dove.filter(x => x.spostata).length;
  const l = [
    nuove ? plural(nuove, 'pagina nuova', 'pagine nuove') : '',
    r.tolte.length ? plural(r.tolte.length, 'pagina tolta', 'pagine tolte') : '',
    spostate ? plural(spostate, 'pagina spostata', 'pagine spostate') : '',
    uguali.length ? cambiateLe(uguali, r.tot) : '',
  ].filter(Boolean);
  return `${v.label}: ${l.join(', ') || 'le pagine si vedono come prima'}`;
};

const PER_DUE = 620; // sotto questa larghezza due pagine affiancate non si leggono
const etichetta = (t, sopra) =>
  h(
    'span',
    {
      class: 'sl-cambi-nome',
      style: {
        position: 'absolute',
        top: '-9px',
        left: '10px',
        padding: '1px 9px',
        borderRadius: '9px',
        font: '650 12px/18px var(--font)',
        whiteSpace: 'nowrap',
        color: sopra ? 'var(--surface)' : 'var(--ink)',
        background: sopra ? 'var(--accent)' : 'var(--surface)',
        border: `1px solid ${sopra ? 'var(--accent)' : 'var(--line)'}`,
        pointerEvents: 'none',
      },
    },
    t,
  );
const vuota = t =>
  h(
    'span',
    {
      class: 'sl-cambi-vuota',
      style: {
        position: 'absolute',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
        textAlign: 'center',
        font: '500 14px/20px var(--font)',
        color: 'var(--ink-2)',
        background: 'var(--surface)',
        border: '1px dashed var(--line)',
      },
    },
    t,
  );
const cerchio = (p, k) =>
  h('span', {
    class: 'sl-cambio',
    'aria-hidden': 'true',
    style: {
      position: 'absolute',
      left: p.x * k - 3 + 'px',
      top: p.y * k - 3 + 'px',
      width: p.w * k + 6 + 'px',
      height: p.h * k + 6 + 'px',
      borderRadius: '6px',
      border: '2px solid var(--accent)',
      background: 'color-mix(in srgb, var(--accent) 10%, transparent)',
      pointerEvents: 'none',
    },
  });

/* mette la riga sopra le pagine del visore. opz: { viewer, v, chiuso } → funzione che toglie tutto (con false
   non ridisegna la pagina: sta arrivando un altro documento) */
export function confronta({ viewer, v, chiuso }) {
  let r = null,
    modo = 'dopo', // 'due' | 'prima' | 'dopo'
    scelto = false, // l'ha scelto chi guarda: la larghezza non lo cambia più
    tolta = null, // si guarda una pagina che «dopo» non c'è più: il suo numero in «prima»
    docPrima = null, // promessa del documento com'era; «aperto» quando è pronto
    aperto = null,
    via = false;
  const apriPrima = () =>
    (docPrima ||= openPdf(new File([v.padre.bytes], v.name, { type: 'application/pdf' })).then(d => {
      if (via) d.pdfjs.destroy?.();
      return (aperto = d);
    }));
  const punti = new Map(); // pagina → rettangoli
  const testo = h('span', { style: { flex: '1 1 130px', minWidth: 0, font: '600 13px/18px var(--font)' }, 'aria-live': 'polite' }, `${v.label}…`);
  // le cose da vedere, in ordine: pagine cambiate, e pagine tolte (dove stavano)
  let cambi = [];
  const quale = () => cambi.findIndex(x => (tolta ? x.tolta === tolta : !x.tolta && x.n === viewer.page));
  function vaiA(x) {
    const stessa = x.n === viewer.page;
    viewer.go(x.n);
    tolta = x.tolta || null;
    if (stessa || tolta) viewer.render();
  }
  const vai = d => {
    const i = quale();
    if (i >= 0) return vaiA(cambi[(i + d + cambi.length) % cambi.length]);
    vaiA(d > 0 ? (cambi.find(x => x.n > viewer.page) ?? cambi[0]) : (cambi.findLast(x => x.n < viewer.page) ?? cambi.at(-1)));
  };
  const indietro = iconBtn('left', 'Pagina cambiata precedente', () => vai(-1)),
    avanti = iconBtn('right', 'Pagina cambiata successiva', () => vai(1));
  indietro.hidden = avanti.hidden = true;
  const lati = Object.fromEntries(
    [
      ['due', 'Affiancate'],
      ['prima', 'Prima'],
      ['dopo', 'Dopo'],
    ].map(([m, t]) => [
      m,
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': 'false',
          style: { minHeight: '32px' },
          onclick: () => ((scelto = true), (tolta &&= m === 'dopo' ? null : tolta), mostra(m)),
        },
        t,
      ),
    ]),
  );
  const riga = h(
    'div',
    {
      class: 'sl-cambi',
      role: 'group',
      'aria-label': 'Che cosa ha cambiato questo passaggio',
      style: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px 8px',
        padding: '6px 8px 6px 14px',
        borderBottom: '1px solid var(--line)',
        background: 'color-mix(in oklch, var(--accent) 7%, var(--surface))',
      },
    },
    testo,
    h(
      'span',
      { style: { display: 'flex', alignItems: 'center', gap: '4px', flex: 'none', marginLeft: 'auto' } },
      indietro,
      avanti,
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Prima e dopo' }, Object.values(lati)),
      iconBtn('x', 'Chiudi il confronto', () => (togli(), chiuso?.())),
    ),
  );
  viewer.scroll.before(riga);

  /* ---------- la pagina di prima, accanto ---------- */
  const tela = h('canvas', { class: 'v-canvas' }),
    velo = h('div', { class: 'v-overlay' }),
    foglio = h('div', { class: 'v-page', role: 'img', 'aria-label': 'La pagina com’era prima', style: { margin: 'auto 10px auto auto' } }, tela, velo);
  let giro = 0,
    disegno = null,
    fatto = '';
  // la pagina di «prima» da mostrare con quella a schermo (null: non c'era)
  const era = () => tolta || (r ? r.era[viewer.page - 1] : undefined);
  async function accanto() {
    const g = ++giro,
      n = era();
    const misure = (w, h) => Object.assign(foglio.style, { width: w + 'px', height: h + 'px' });
    if (n == null) {
      misure(viewer.vw * viewer.cur, viewer.vh * viewer.cur);
      velo.replaceChildren(...(r ? [vuota('Questa pagina prima non c’era')] : []), etichetta('Prima'));
      return;
    }
    if (!fatto) misure(viewer.vw * viewer.cur, viewer.vh * viewer.cur);
    const p = await apriPrima().then(d => d.pdfjs.getPage(n));
    if (via || g !== giro) return;
    const { width: w, height: a } = p.getViewport({ scale: 1 }),
      k = viewer.misura(w, a);
    misure(w * k, a * k);
    velo.replaceChildren(...(tolta ? [] : (punti.get(viewer.page) || []).map(x => cerchio(x, k))), etichetta(tolta ? `Prima · pagina ${n}` : 'Prima'));
    const come = `${n}@${k * DPR()}`;
    if (come === fatto) return;
    const vp = p.getViewport({ scale: k * DPR() }),
      c = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
    disegno?.cancel();
    disegno = p.render({ canvasContext: c.getContext('2d'), viewport: vp });
    try {
      await disegno.promise;
    } catch (e) {
      if (e?.name === 'RenderingCancelledException') return;
      throw e;
    }
    if (via || g !== giro) return;
    tela.width = c.width;
    tela.height = c.height;
    tela.getContext('2d').drawImage(c, 0, 0);
    fatto = come;
  }
  const errore = e => {
    if (via) return;
    console.warn('confronto', e);
    testo.textContent = 'Non riesco ad aprire il documento com’era prima';
  };

  const qui = () => (tolta ? null : r?.dove.find(x => x.n === viewer.page));
  const cePrima = () => !!tolta || qui()?.da != null;
  const segna = () => {
    const ora = modo === 'due' ? modo : tolta || (modo === 'prima' && cePrima()) ? 'prima' : 'dopo';
    for (const [k, b] of Object.entries(lati)) {
      b.classList.toggle('on', k === ora);
      b.setAttribute('aria-pressed', String(k === ora));
    }
  };
  async function mostra(m) {
    modo = m;
    const due = m === 'due',
      prima = m === 'prima' && cePrima();
    segna();
    if (due) viewer.pageEl.before(foglio);
    else foglio.remove();
    viewer.pageEl.style.margin = due ? 'auto auto auto 10px' : '';
    viewer.accanto = due ? () => accanto().catch(errore) : null;
    if (prima || due) await apriPrima().catch(errore);
    if (!via) viewer.render();
  }
  // due pagine dove c'è posto: allargando o stringendo la finestra si adatta da sé
  function posto() {
    const c = viewer.scroll.clientWidth >= PER_DUE;
    lati.due.hidden = !c;
    if (!c && modo === 'due') mostra('dopo');
    else if (c && !scelto && modo !== 'due') mostra('due');
  }
  const misura = new ResizeObserver(posto);
  misura.observe(viewer.scroll);

  viewer.pageSource = () => {
    const n = tolta || (modo === 'prima' && qui()?.da);
    return n && modo !== 'due' && aperto ? { doc: aperto.pdfjs, n, key: 'prima' } : null;
  };
  // cambiando pagina: «Prima» resta scelto solo dove c'è un prima
  viewer.onOverlay = (i, dove, k) => {
    const x = qui(),
      due = modo === 'due';
    lati.prima.disabled = !cePrima();
    lati.prima.title = x?.nuova ? 'Questa pagina prima non c’era' : x || tolta ? '' : 'Questa pagina non è cambiata';
    if (lati.prima.disabled && modo === 'prima') mostra('dopo');
    segna();
    dove.replaceChildren(
      ...(tolta ? (due ? [vuota('Pagina tolta: qui non c’è più')] : []) : (punti.get(i + 1) || []).map(p => cerchio(p, k))),
      ...(due ? [etichetta('Dopo', true)] : tolta ? [etichetta(`Tolta · era la pagina ${tolta}`)] : []),
    );
  };
  async function cerchia() {
    const x = qui();
    if (!x || x.da == null || punti.has(x.n)) return;
    punti.set(x.n, []);
    const d = await apriPrima();
    const [a, b] = await Promise.all([d.pdfjs.getPage(x.da), viewer.doc.pdfjs.getPage(x.n)]);
    if (via) return;
    punti.set(x.n, a.rotate === b.rotate ? await diversi(a, b) : []);
    if (via) return;
    viewer.refresh();
    if (modo === 'due') accanto().catch(errore);
  }
  const segni = [];
  const cambiata = viewer.onChange,
    primaDi = viewer.beforeChange;
  viewer.beforeChange = () => ((tolta = null), primaDi?.());
  viewer.onChange = n => (cambiata?.(n), r && cerchia().catch(e => via || console.warn('confronto', e)));
  // dalla pagina tolta si esce anche cliccando la miniatura della pagina dov'era
  const daMiniatura = () => tolta && ((tolta = null), viewer.render());
  viewer.thumbs.addEventListener('click', daMiniatura);

  cosaCambia(v)
    .then(x => {
      if (via) return;
      r = x;
      testo.textContent = frase(r, v);
      cambi = [
        ...r.dove.map(({ n }) => ({ n, a: n })),
        // una pagina tolta si vede dov'era: insieme alla prima rimasta dopo di lei
        ...r.tolte.map(t => {
          const i = r.era.findIndex(b => b > t);
          return { n: i < 0 ? r.tot : i + 1, a: (i < 0 ? r.tot + 1 : i + 1) - 0.5, tolta: t };
        }),
      ].sort((p, q) => p.a - q.a || (p.tolta || 0) - (q.tolta || 0));
      indietro.hidden = avanti.hidden = cambi.length < 2;
      for (const { n, nuova, spostata } of r.dove) {
        const b = viewer.thumbBtns[n - 1];
        if (!b) continue;
        const come = nuova ? 'nuova' : spostata ? 'spostata' : 'cambiata';
        b.setAttribute('aria-label', `Pagina ${n}, ${come}`);
        b.title = `Pagina ${come}`;
        const s = h(
          'span',
          {
            class: 'sl-segno',
            style: {
              position: 'absolute',
              top: '2px',
              right: '2px',
              display: 'grid',
              placeItems: 'center',
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              background: 'var(--accent)',
              color: 'var(--surface)',
            },
          },
          ic(nuova ? 'plus' : spostata ? 'swap' : 'edit', 11),
        );
        b.style.position = 'relative';
        b.append(s);
        segni.push(s);
      }
      posto();
      // la pagina che si guardava non è cambiata: si va alla prima che lo è (o a quella tolta)
      if (cambi.length && !qui()) apriPrima().then(() => via || vaiA(cambi[0]), errore);
      else {
        viewer.refresh();
        if (viewer.rendered) cerchia().catch(e => via || console.warn('confronto', e));
      }
      // chi guarda un passaggio di solito ne guarda altri: i più vicini si preparano intanto, uno alla volta
      const l = Flow.pila(),
        io = l.indexOf(v),
        altri = l
          .slice(1)
          .filter(p => !fatti.has(p) && p.bytes.length < 3e6)
          .sort((p, q) => Math.abs(l.indexOf(p) - io) - Math.abs(l.indexOf(q) - io))
          .slice(0, 6);
      const prepara = () => !via && altri.length && cosaCambia(altri.shift()).then(() => setTimeout(prepara, 60), prepara);
      setTimeout(prepara, 400);
    })
    .catch(e => {
      if (via) return;
      console.warn('confronto', e);
      testo.textContent = 'Non riesco a confrontare questo passaggio con quello prima';
    });

  function togli(ridisegna = true) {
    if (via) return;
    via = true;
    misura.disconnect();
    disegno?.cancel();
    riga.remove();
    foglio.remove();
    for (const s of segni) {
      s.parentNode.removeAttribute('aria-label');
      s.parentNode.title = '';
      s.remove();
    }
    viewer.pageEl.style.margin = '';
    viewer.pageSource = viewer.onOverlay = viewer.accanto = null;
    viewer.onChange = cambiata;
    viewer.beforeChange = primaDi;
    viewer.thumbs.removeEventListener('click', daMiniatura);
    viewer.overlay.replaceChildren();
    aperto?.pdfjs.destroy?.();
    if (ridisegna && (modo !== 'dopo' || tolta) && !viewer.morto) viewer.render();
  }
  return togli;
}
