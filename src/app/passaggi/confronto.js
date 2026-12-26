import { openPdf } from '../attrezzi-pdf.js';
import { iconBtn, plural } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { cambiate } from './unione.js';
/* Passaggi › vedi che cosa ha cambiato un passaggio, dentro Visualizza: una riga sopra le pagine dice quante ne ha toccate e le
   scorre, le miniature di quelle pagine hanno un segno, sulla pagina sono cerchiati i punti diversi e «Prima» la mostra
   com'era. Non apre altre finestre e non cambia il documento. */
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
    r.tolte ? plural(r.tolte, 'pagina tolta', 'pagine tolte') : '',
    spostate ? plural(spostate, 'pagina spostata', 'pagine spostate') : '',
    uguali.length ? cambiateLe(uguali, r.tot) : '',
  ].filter(Boolean);
  return `${v.label}: ${l.join(', ') || 'le pagine si vedono come prima'}`;
};

/* mette la riga sopra le pagine del visore. opz: { viewer, v, chiuso } → funzione che toglie tutto */
export function confronta({ viewer, v, chiuso }) {
  let r = null,
    prima = false,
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
  const vai = d => {
    const l = r.dove.map(x => x.n);
    viewer.go(d > 0 ? (l.find(n => n > viewer.page) ?? l[0]) : (l.findLast(n => n < viewer.page) ?? l.at(-1)));
  };
  const indietro = iconBtn('left', 'Pagina cambiata precedente', () => vai(-1)),
    avanti = iconBtn('right', 'Pagina cambiata successiva', () => vai(1));
  indietro.hidden = avanti.hidden = true;
  const lati = ['Prima', 'Dopo'].map((t, i) =>
    h('button', { type: 'button', 'aria-pressed': String(!!i), class: i ? 'on' : '', style: { minHeight: '32px' }, onclick: () => mostra(!i) }, t),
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
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Prima e dopo' }, lati),
      iconBtn('x', 'Chiudi il confronto', () => (togli(), chiuso?.())),
    ),
  );
  viewer.scroll.before(riga);

  const qui = () => r?.dove.find(x => x.n === viewer.page);
  async function mostra(si) {
    prima = si && qui()?.da != null;
    lati.forEach((b, i) => {
      b.classList.toggle('on', prima === !i);
      b.setAttribute('aria-pressed', String(prima === !i));
    });
    try {
      if (prima) await apriPrima();
    } catch (e) {
      console.warn('confronto', e);
      testo.textContent = 'Non riesco ad aprire il documento com’era prima';
      return;
    }
    if (!via) viewer.render();
  }
  viewer.pageSource = n => {
    const x = prima && r.dove.find(y => y.n === n);
    return x && x.da != null && aperto ? { doc: aperto.pdfjs, n: x.da, key: 'prima' } : null;
  };
  // cambiando pagina: «Prima» resta scelto solo dove c'è un prima
  viewer.onOverlay = (i, dove, k) => {
    const x = qui();
    lati[0].disabled = !x || x.da == null;
    lati[0].title = x?.nuova ? 'Questa pagina prima non c’era' : x ? '' : 'Questa pagina non è cambiata';
    if (lati[0].disabled && prima) mostra(false);
    dove.replaceChildren(
      ...(punti.get(i + 1) || []).map(p =>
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
        }),
      ),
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
    if (!via) viewer.refresh();
  }
  const segni = [];
  const cambiata = viewer.onChange;
  viewer.onChange = n => (cambiata?.(n), r && cerchia().catch(e => via || console.warn('confronto', e)));

  cosaCambia(v)
    .then(x => {
      if (via) return;
      r = x;
      testo.textContent = frase(r, v);
      indietro.hidden = avanti.hidden = r.dove.length < 2;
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
      // la pagina che si guardava non è cambiata: si va alla prima che lo è
      if (r.dove.length && !qui()) viewer.go(r.dove[0].n);
      else {
        viewer.refresh();
        if (viewer.rendered) cerchia().catch(e => via || console.warn('confronto', e));
      }
    })
    .catch(e => {
      console.warn('confronto', e);
      testo.textContent = 'Non riesco a confrontare questo passaggio con quello prima';
    });

  function togli() {
    if (via) return;
    via = true;
    riga.remove();
    for (const s of segni) {
      s.parentNode.removeAttribute('aria-label');
      s.parentNode.title = '';
      s.remove();
    }
    viewer.pageSource = viewer.onOverlay = null;
    viewer.onChange = cambiata;
    viewer.overlay.replaceChildren();
    aperto?.pdfjs.destroy?.();
    if (prima && !viewer.morto) viewer.render();
  }
  return togli;
}
