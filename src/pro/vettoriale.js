import { openPdf, sec, workspace } from '../app/attrezzi-pdf.js';
import { canvasToBytes, checkbox, fmtSize, isPdf, loadImage, plural, renderPageCanvas, seg, showResult, stripExt, toast } from '../app/avvio.js';
import { aggiungiStile, h, ic } from '../app/fondamenta.js';
import { decodeImageFile } from '../app/immagini.js';
import { withBusy } from '../app/lavori.js';
import { ricorda } from '../app/scelte-ricordate.js';
import { Stamps } from './conforme.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-vettoriale.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-vettoriale');
/* Immagine in SVG */
/* ---------- immagine in SVG: sfondo tolto, colori ridotti, contorni tracciati in curve (timbri, loghi, firme) ---------- */
const Tracer = (() => {
  const hex = ([r, g, b]) =>
    '#' +
    [r, g, b]
      .map(v =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  // colore dello sfondo: la mediana dei pixel del bordo
  function background(d, w, hh) {
    const R = [],
      G = [],
      B = [],
      take = i => {
        R.push(d[i]);
        G.push(d[i + 1]);
        B.push(d[i + 2]);
      };
    for (let x = 0; x < w; x += 2) {
      take(x * 4);
      take(((hh - 1) * w + x) * 4);
    }
    for (let y = 0; y < hh; y += 2) {
      take(y * w * 4);
      take((y * w + w - 1) * 4);
    }
    const med = a => a.sort((x, y) => x - y)[a.length >> 1];
    return [med(R), med(G), med(B)];
  }
  function otsu(vals) {
    const hist = new Array(256).fill(0);
    vals.forEach(v => hist[Math.min(255, v | 0)]++);
    const tot = vals.length;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0,
      wB = 0,
      best = 0,
      t = 40;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = tot - wB;
      if (!wF) break;
      sB += i * hist[i];
      const mB = sB / wB,
        mF = (sum - sB) / wF,
        v = wB * wF * (mB - mF) ** 2;
      if (v > best) {
        best = v;
        t = i;
      }
    }
    return t;
  }
  // etichette delle parti collegate (4-vicini) di una maschera; toglie le parti più piccole di minA
  function components(mask, w, hh, minA) {
    const lab = new Int32Array(w * hh),
      sizes = [0];
    let n = 0;
    const st = [];
    for (let i = 0; i < w * hh; i++) {
      if (!mask[i] || lab[i]) continue;
      n++;
      let a = 0;
      st.push(i);
      lab[i] = n;
      while (st.length) {
        const j = st.pop();
        a++;
        const x = j % w,
          y = (j - x) / w;
        if (x > 0 && mask[j - 1] && !lab[j - 1]) {
          lab[j - 1] = n;
          st.push(j - 1);
        }
        if (x < w - 1 && mask[j + 1] && !lab[j + 1]) {
          lab[j + 1] = n;
          st.push(j + 1);
        }
        if (y > 0 && mask[j - w] && !lab[j - w]) {
          lab[j - w] = n;
          st.push(j - w);
        }
        if (y < hh - 1 && mask[j + w] && !lab[j + w]) {
          lab[j + w] = n;
          st.push(j + w);
        }
      }
      sizes.push(a);
    }
    for (let i = 0; i < w * hh; i++)
      if (lab[i] && sizes[lab[i]] < minA) {
        mask[i] = 0;
        lab[i] = 0;
      }
    return lab;
  }
  function morph(mask, w, hh, r) {
    let m = mask;
    for (let k = 0; k < Math.abs(r); k++) {
      const out = new Uint8Array(w * hh),
        grow = r > 0;
      for (let y = 0; y < hh; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x,
            nb = [m[i], x > 0 ? m[i - 1] : 0, x < w - 1 ? m[i + 1] : 0, y > 0 ? m[i - w] : 0, y < hh - 1 ? m[i + w] : 0];
          out[i] = grow ? (nb.some(Boolean) ? 1 : 0) : nb.every(Boolean) ? 1 : 0;
        }
      m = out;
    }
    return m;
  }
  // contorni sui bordi dei pixel (il pieno resta a destra): anelli chiusi, uno per bordo esterno o buco
  function loops(mask, lab, w, hh) {
    const W1 = w + 1,
      out = new Map();
    const add = (ax, ay, bx, by, l) => {
      const k = ay * W1 + ax,
        e = { b: by * W1 + bx, l, dx: bx - ax, dy: by - ay },
        arr = out.get(k);
      if (arr) arr.push(e);
      else out.set(k, [e]);
    };
    const M = (x, y) => x >= 0 && y >= 0 && x < w && y < hh && mask[y * w + x];
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        const l = lab[y * w + x];
        if (!M(x, y - 1)) add(x, y, x + 1, y, l);
        if (!M(x + 1, y)) add(x + 1, y, x + 1, y + 1, l);
        if (!M(x, y + 1)) add(x + 1, y + 1, x, y + 1, l);
        if (!M(x - 1, y)) add(x, y + 1, x, y, l);
      }
    const res = [];
    for (const [k0, list] of out)
      while (list.length) {
        let e = list.pop(),
          k = e.b,
          guard = 0;
        const l = e.l,
          pts = [[k0 % W1, (k0 / W1) | 0]];
        while (k !== k0 && guard++ < 5e6) {
          pts.push([k % W1, (k / W1) | 0]);
          const cand = out.get(k);
          if (!cand || !cand.length) break;
          // all'incrocio di due angoli si gira a destra: le parti che si toccano solo in diagonale restano separate
          let jx = 0;
          if (cand.length > 1) {
            const rx = -e.dy,
              ry = e.dx;
            jx = cand.findIndex(c => c.dx === rx && c.dy === ry);
            if (jx < 0) jx = 0;
          }
          e = cand.splice(jx, 1)[0];
          k = e.b;
        }
        if (pts.length > 3) res.push({ pts, l });
      }
    return res;
  }
  // semplificazione (Douglas-Peucker) di un anello
  function dp(pts, tol) {
    if (pts.length < 4) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop();
      let md = 0,
        mi = -1;
      const [ax, ay] = pts[a],
        [bx, by] = pts[b],
        dx = bx - ax,
        dy = by - ay,
        L = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
        if (d > md) {
          md = d;
          mi = i;
        }
      }
      if (md > tol && mi > 0) {
        keep[mi] = 1;
        st.push([a, mi], [mi, b]);
      }
    }
    return pts.filter((_, i) => keep[i]);
  }
  // anello → percorso SVG: scalini smussati, angoli vivi conservati, curve quadratiche tra i punti medi
  function pathOf(pts, tol, k = 1) {
    let P = pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length];
      return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    });
    if (P.length > 6) {
      // anello chiuso: si divide nel punto più lontano dall'inizio e si semplificano le due metà
      let far = 0,
        fd = -1;
      P.forEach((p, i) => {
        const d = (p[0] - P[0][0]) ** 2 + (p[1] - P[0][1]) ** 2;
        if (d > fd) {
          fd = d;
          far = i;
        }
      });
      const A = dp(P.slice(0, far + 1), tol),
        B = dp([...P.slice(far), P[0]], tol);
      P = [...A, ...B.slice(1, -1)];
    }
    const n = P.length;
    if (n < 3) return '';
    const f = v => (Math.round(v * k * 100) / 100).toString();
    const corner = i => {
      const a = P[(i - 1 + n) % n],
        b = P[i],
        c = P[(i + 1) % n];
      const v1 = [a[0] - b[0], a[1] - b[1]],
        v2 = [c[0] - b[0], c[1] - b[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
      return cos > -0.55;
    };
    const mid = i => {
      const a = P[i % n],
        b = P[(i + 1) % n];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    };
    let d = '',
      start = mid(n - 1);
    d += `M${f(start[0])} ${f(start[1])}`;
    for (let i = 0; i < n; i++) {
      const b = P[i],
        m = mid(i);
      if (corner(i)) d += `L${f(b[0])} ${f(b[1])}L${f(m[0])} ${f(m[1])}`;
      else d += `Q${f(b[0])} ${f(b[1])} ${f(m[0])} ${f(m[1])}`;
    }
    return d + 'Z';
  }
  // analisi completa: maschere per colore, parti, percorsi
  function run(img, o) {
    const { w, h: hh, data: d } = img,
      N = w * hh,
      bg = background(d, w, hh);
    const dist = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const j = i * 4,
        a = d[j + 3] / 255;
      dist[i] = a < 0.1 ? 0 : Math.min(255, Math.hypot(d[j] - bg[0], d[j + 1] - bg[1], d[j + 2] - bg[2]) * a);
    }
    const t = o.threshold ?? Math.max(18, otsu(Array.from(dist.filter((_, i) => i % 3 === 0))));
    const ink = new Uint8Array(N);
    for (let i = 0; i < N; i++) ink[i] = dist[i] > t ? 1 : 0;
    // colori: k-means sui pixel d'inchiostro
    const K = o.colors || 1,
      idx = [];
    for (let i = 0; i < N; i++) if (ink[i]) idx.push(i);
    const sample = idx.filter((_, k) => k % Math.max(1, Math.floor(idx.length / 6000)) === 0);
    const px = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
    let C = [];
    if (sample.length) {
      C.push(px(sample[0]));
      while (C.length < K) {
        let best = null,
          bd = -1;
        for (const i of sample) {
          const p = px(i),
            dd = Math.min(...C.map(c => (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2));
          if (dd > bd) {
            bd = dd;
            best = p;
          }
        }
        if (!best || bd < 400) break;
        C.push(best);
      }
      for (let it = 0; it < 8; it++) {
        const acc = C.map(() => [0, 0, 0, 0]);
        for (const i of sample) {
          const p = px(i);
          let bi = 0,
            bd = Infinity;
          C.forEach((c, k) => {
            const dd = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2;
            if (dd < bd) {
              bd = dd;
              bi = k;
            }
          });
          acc[bi][0] += p[0];
          acc[bi][1] += p[1];
          acc[bi][2] += p[2];
          acc[bi][3]++;
        }
        C = C.map((c, k) => (acc[k][3] ? [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]] : c));
      }
    }
    const layers = C.map((c, k) => {
      let m = new Uint8Array(N);
      for (const i of idx) {
        const p = px(i);
        let bi = 0,
          bd = Infinity;
        C.forEach((cc, kk) => {
          const dd = (cc[0] - p[0]) ** 2 + (cc[1] - p[1]) ** 2 + (cc[2] - p[2]) ** 2;
          if (dd < bd) {
            bd = dd;
            bi = kk;
          }
        });
        if (bi === k) m[i] = 1;
      }
      if (o.weight) m = morph(m, w, hh, o.weight);
      // buchi piccolissimi riempiti, macchie tolte
      const inv = new Uint8Array(N);
      for (let i = 0; i < N; i++) inv[i] = m[i] ? 0 : 1;
      components(inv, w, hh, Math.max(2, o.speck / 3));
      for (let i = 0; i < N; i++) m[i] = inv[i] ? 0 : 1;
      const lab = components(m, w, hh, o.speck);
      const parts = new Map();
      for (const L of loops(m, lab, w, hh)) {
        const dpath = pathOf(L.pts, o.smooth);
        if (!dpath) continue;
        const key = k + ':' + L.l;
        parts.set(key, (parts.get(key) || '') + dpath);
      }
      return { color: hex(c), parts: [...parts].map(([key, dd]) => ({ key, d: dd })) };
    });
    return { w, h: hh, bg: hex(bg), threshold: t, layers };
  }
  function svg(res, { colors = null, removed = new Set(), bgFill = null, scale = 1 } = {}) {
    const W = res.w * scale,
      H = res.h * scale;
    const body = res.layers
      .map((L, i) => {
        const ps = L.parts.filter(p => !removed.has(p.key));
        return ps.length ? `<g fill="${colors?.[i] || L.color}" fill-rule="evenodd">${ps.map(p => `<path data-k="${p.key}" d="${p.d}"/>`).join('')}</g>` : '';
      })
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${res.w} ${res.h}" width="${W}" height="${H}">${bgFill ? `<rect width="100%" height="100%" fill="${bgFill}"/>` : ''}${body}</svg>`;
  }
  return { run, svg };
})();

async function svgToPng(svgText, wPx, hPx) {
  const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
  try {
    const im = await loadImage(url);
    const c = h('canvas', { width: wPx, height: hPx });
    c.getContext('2d').drawImage(im, 0, 0, wPx, hPx);
    const b = await canvasToBytes(c, 'image/png');
    c.width = 0;
    return b;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function startVettoriale(stage, files) {
  const f = files[0];
  // l'immagine, ridotta a una misura comoda per il tracciamento (fino a 1400 px di lato)
  const img = await withBusy('Apertura dell’immagine…', async () => {
    let canvas;
    if (isPdf(f)) {
      const doc = await openPdf(f);
      const r = await renderPageCanvas(doc.pdfjs, 1, 200, { maxPixels: 4e6 });
      canvas = r.canvas;
    } else {
      const fr = (await decodeImageFile(f))[0];
      const im = await loadImage(fr.url);
      canvas = h('canvas', { width: im.naturalWidth, height: im.naturalHeight });
      canvas.getContext('2d').drawImage(im, 0, 0);
    }
    const k = Math.min(1, 1400 / Math.max(canvas.width, canvas.height)),
      w = Math.max(1, Math.round(canvas.width * k)),
      hh = Math.max(1, Math.round(canvas.height * k));
    const c = h('canvas', { width: w, height: hh }),
      g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(canvas, 0, 0, w, hh);
    return { w, h: hh, data: g.getImageData(0, 0, w, hh).data, url: c.toDataURL('image/png') };
  });
  if (!img) return;
  const base = stripExt(f.name);
  const st = {
    colors: 1,
    speck: Math.round((img.w * img.h) / 25000) + 8,
    weight: 0,
    smooth: 1.2,
    threshold: null,
    bg: 'none',
    size: 1024,
    name: base,
    showOrig: false,
    svg: true,
    png: true,
  };
  ricorda('vettoriale', st, ['colors', 'weight', 'smooth', 'size', 'svg', 'png']);
  let res = null,
    removed = new Set(),
    custom = [];
  const view = h('div', { class: 'vx-view' }),
    sw = h('div', { class: 'vx-sw' });
  const info = h('div', { class: 'muted small vx-info' });
  const compute = () => {
    res = Tracer.run(img, st);
    custom = res.layers.map((L, i) => (custom[i] && custom._k === st.colors ? custom[i] : L.color));
    custom._k = st.colors;
    drawSw();
    draw();
  };
  let tq = 0;
  const recompute = () => {
    clearTimeout(tq);
    view.classList.add('busy');
    tq = setTimeout(() => {
      compute();
      view.classList.remove('busy');
    }, 60);
  };
  function draw() {
    if (st.showOrig) {
      view.replaceChildren(h('img', { src: img.url, alt: 'Originale' }));
      return;
    }
    const s = Tracer.svg(res, { colors: custom, removed });
    view.innerHTML = s;
    const el = view.firstChild;
    el.removeAttribute('width');
    el.removeAttribute('height');
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'Anteprima del disegno vettoriale');
    el.onclick = e => {
      const p = e.target.closest('path');
      if (!p) return;
      removed.add(p.dataset.k);
      draw();
    };
    const n = res.layers.reduce((t, L) => t + L.parts.length, 0),
      bytes = new Blob([s]).size;
    info.textContent = `${plural(n, 'parte', 'parti')} · ${fmtSize(bytes)}${removed.size ? ` · ${plural(removed.size, 'parte tolta', 'parti tolte')}` : ''} · clicca su una parte per toglierla`;
  }
  function drawSw() {
    sw.replaceChildren(
      ...res.layers.map((L, i) =>
        h(
          'label',
          { class: 'vx-c' },
          h('input', {
            type: 'color',
            value: custom[i],
            'aria-label': `Colore ${i + 1}`,
            oninput: e => {
              custom[i] = e.target.value;
              draw();
            },
          }),
          h('span', {}, custom[i].toUpperCase()),
        ),
      ),
      h(
        'div',
        { class: 'vx-pre' },
        [
          ['#1F3C99', 'Blu timbro'],
          ['#111111', 'Nero'],
          ['#C0262D', 'Rosso'],
          ['#0B6E4F', 'Verde'],
        ].map(([c, l]) =>
          h(
            'button',
            {
              class: 'chip',
              style: { '--c': c },
              onclick: () => {
                custom = custom.map(() => c);
                custom._k = st.colors;
                drawSw();
                draw();
              },
            },
            h('i', {}),
            l,
          ),
        ),
      ),
    );
  }
  const slider = (label, key, min, max, step, fmt = v => v) => {
    const out = h('b', {}, fmt(st[key]));
    const r = h('input', {
      type: 'range',
      min,
      max,
      step,
      value: st[key],
      'aria-label': label,
      oninput: () => {
        st[key] = +r.value;
        out.textContent = fmt(st[key]);
        recompute();
      },
    });
    return h('label', { class: 'field vx-sl' }, h('span', {}, label, out), r);
  };
  const thr = h('input', {
    type: 'range',
    min: 5,
    max: 200,
    step: 1,
    value: 40,
    'aria-label': 'Sensibilità',
    oninput: () => {
      st.threshold = +thr.value;
      recompute();
    },
  });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('download', 18), 'Scarica');
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main vx-main' },
      h('div', { class: 'vx-stage' }, view),
      info,
      h(
        'div',
        { class: 'row', style: { justifyContent: 'center' } },
        h(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              st.showOrig = !st.showOrig;
              draw();
            },
          },
          ic('eye', 16),
          'Originale / disegno',
        ),
        h(
          'button',
          {
            class: 'btn sm ghost',
            onclick: () => {
              removed.clear();
              draw();
            },
          },
          ic('undo', 16),
          'Rimetti le parti tolte',
        ),
      ),
    ),
    [
      sec(
        'Colori',
        seg(
          [
            [1, 'Un colore'],
            [2, '2'],
            [3, '3'],
            [4, '4'],
            [6, '6'],
          ],
          st.colors,
          v => {
            st.colors = +v;
            removed.clear();
            recompute();
          },
        ),
        sw,
      ),
      sec(
        'Pulizia',
        slider('Togli le macchie', 'speck', 0, 2000, 5, v => (v ? v + ' px' : 'no')),
        slider('Spessore', 'weight', -2, 3, 1, v => (v > 0 ? '+' + v : String(v))),
        slider('Morbidezza dei contorni', 'smooth', 0.3, 3, 0.1, v => v.toLocaleString('it-IT', { maximumFractionDigits: 1 })),
        h('label', { class: 'field vx-sl' }, h('span', {}, 'Sensibilità all’inchiostro chiaro'), thr),
        h('div', { class: 'muted small' }, 'Più a sinistra prende anche i tratti chiari; più a destra solo quelli decisi.'),
      ),
      sec(
        'Scarica',
        checkbox('SVG (vettoriale, si ingrandisce senza perdere qualità)', st.svg, v => {
          st.svg = v;
        }),
        checkbox('PNG con lo sfondo trasparente', st.png, v => {
          st.png = v;
        }),
        seg(
          [
            [512, '512 px'],
            [1024, '1024 px'],
            [2048, '2048 px'],
            [4096, '4096 px'],
          ],
          st.size,
          v => {
            st.size = +v;
          },
        ),
        h('div', { class: 'muted small' }, 'Per la stampa: 1024 px bastano per circa 8,7 cm a 300 dpi; 2048 px per 17 cm.'),
      ),
      sec(
        'I miei timbri',
        h(
          'label',
          { class: 'field' },
          'Nome',
          h('input', {
            class: 'input',
            value: st.name,
            oninput: e => {
              st.name = e.target.value;
            },
          }),
        ),
        h(
          'button',
          {
            class: 'btn',
            onclick: async () => {
              const s = Tracer.svg(res, { colors: custom, removed });
              const k = 600 / Math.max(res.w, res.h);
              const png = await svgToPng(s, Math.round(res.w * k), Math.round(res.h * k));
              const url = 'data:image/png;base64,' + btoa(String.fromCharCode(...png));
              if (Stamps.add({ name: st.name || 'Timbro', png: url })) toast('Salvato tra i tuoi timbri: lo trovi in «Copia conforme».');
            },
          },
          ic('stamp', 16),
          'Salva tra i miei timbri',
        ),
        h('div', { class: 'muted small' }, 'Resta solo in questo browser.'),
      ),
    ],
    [runBtn],
  );
  compute();
  thr.value = Math.round(res.threshold);
  st.threshold = null;
  async function run() {
    if (!st.svg && !st.png) return toast('Scegli almeno un formato', 'error');
    await withBusy(
      'Preparazione dei file…',
      async () => {
        const s = Tracer.svg(res, { colors: custom, removed }),
          outs = [];
        if (st.svg) outs.push({ name: base + '.svg', bytes: new TextEncoder().encode(s), type: 'image/svg+xml', info: 'Vettoriale' });
        if (st.png) {
          const k = st.size / Math.max(res.w, res.h);
          outs.push({
            name: `${base} (${st.size} px).png`,
            bytes: await svgToPng(s, Math.round(res.w * k), Math.round(res.h * k)),
            type: 'image/png',
            info: 'Sfondo trasparente',
          });
        }
        showResult(outs, {
          title: 'Disegno pronto',
          zipName: base + ' - vettoriale.zip',
          primary: outs.length === 1 ? 0 : null,
          note: 'Per apporlo su un PDF: «Modifica PDF» → Immagine, oppure salvalo tra i tuoi timbri e usalo in «Copia conforme».',
        });
      },
      { job: true },
    );
  }
}
