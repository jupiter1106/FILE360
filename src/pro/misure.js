import { askText } from '../app/assistente.js';
import { openPdf, sec, storiaModifiche, workspace } from '../app/attrezzi-pdf.js';
import { checkbox, iconBtn, pdfSafe, plural, saveDoc, seg, showResult, toast } from '../app/avvio.js';
import { XlsxOut } from '../app/excel.js';
import { IS_TOUCH, aggiungiStile, h, ic } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { PDFDocument, PDFLib, StandardFonts, pdfjsLib } from '../app/librerie.js';
import { onLeave } from '../app/navigazione.js';
import { Viewer } from '../app/visore.js';
import { XC } from './dati.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-misure.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-misure');
/* Misure in scala e tavole su più fogli */
/* ---------- misure in scala: distanze, percorsi, superfici e angoli sulle tavole ---------- */
export async function startMisure(stage, files) {
  const doc = await withBusy('Apertura della tavola…', () => openPdf(files[0]), { apre: true });
  if (!doc) throw new Error('Impossibile aprire il file');
  const N = doc.numPages,
    PT_MM = 25.4 / 72;
  const SVGNS = 'http://www.w3.org/2000/svg',
    svgEl = (t, a = {}) => {
      const e = document.createElementNS(SVGNS, t);
      for (const k in a) e.setAttribute(k, a[k]);
      return e;
    };
  // scala per pagina: { n } = 1:n sul foglio stampato al 100%, oppure { mPerPt } dalla taratura
  const scales = Array.from({ length: N }, () => null),
    found = Array.from({ length: N }, () => null);
  for (let p = 1; p <= N; p++) {
    try {
      const tc = await (await doc.pdfjs.getPage(p)).getTextContent();
      const m = /scala\s*1\s*[:/]\s*(\d{1,5})/i.exec(tc.items.map(i => i.str).join(' '));
      if (m) found[p - 1] = +m[1];
    } catch {}
  }
  const st = { tool: 'dist', unit: 'm', n: found.find(Boolean) || 100, dec: 2 };
  scales.forEach((s, i) => {
    scales[i] = { n: found[i] || st.n };
  });
  const meas = [];
  let draft = null,
    hover = null,
    seq = 0;
  // annulla, ripeti, ripristina tutto (misure aggiunte, tolte, rinominate)
  const storia = storiaModifiche({
    get: () => ({ meas, seq }),
    set: v => {
      meas.splice(0, meas.length, ...v.meas);
      seq = v.seq;
      sel = null;
      drawSide();
      viewer.refresh();
    },
    cosa: 'disegno',
  });
  const mPerPt = p => {
    const s = scales[p - 1];
    return s.mPerPt || (s.n * PT_MM) / 1000;
  };
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const lenPts = pts => pts.slice(1).reduce((t, q, i) => t + dist(pts[i], q), 0);
  const areaPts = pts =>
    Math.abs(
      pts.reduce((t, q, i) => {
        const r = pts[(i + 1) % pts.length];
        return t + q.x * r.y - r.x * q.y;
      }, 0),
    ) / 2;
  const U = { m: [1, 'm'], cm: [100, 'cm'], mm: [1000, 'mm'] };
  const fmtL = m =>
    (m * U[st.unit][0]).toLocaleString('it-IT', {
      maximumFractionDigits: st.unit === 'mm' ? 0 : st.dec,
      minimumFractionDigits: st.unit === 'mm' ? 0 : st.dec,
    }) +
    ' ' +
    U[st.unit][1];
  const fmtA = m2 =>
    (m2 * (st.unit === 'm' ? 1 : st.unit === 'cm' ? 1e4 : 1e6)).toLocaleString('it-IT', {
      maximumFractionDigits: st.unit === 'm' ? 2 : 0,
      minimumFractionDigits: st.unit === 'm' ? 2 : 0,
    }) +
    ' ' +
    U[st.unit][1] +
    '²';
  const angleOf = ([a, b, c]) => {
    const v1 = Math.atan2(a.y - b.y, a.x - b.x),
      v2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = (Math.abs(v1 - v2) * 180) / Math.PI;
    if (d > 180) d = 360 - d;
    return d;
  };
  function valueOf(m) {
    const k = mPerPt(m.p);
    if (m.kind === 'dist' || m.kind === 'path') return { v: lenPts(m.pts) * k, txt: fmtL(lenPts(m.pts) * k) };
    if (m.kind === 'area') {
      const a = areaPts(m.pts) * k * k,
        per = (lenPts(m.pts) + dist(m.pts[m.pts.length - 1], m.pts[0])) * k;
      return { v: a, txt: fmtA(a), sub: 'perimetro ' + fmtL(per), per };
    }
    if (m.kind === 'angle') {
      const a = angleOf(m.pts);
      return { v: a, txt: a.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '°' };
    }
    return { v: 0, txt: '' };
  }
  const NEED = { dist: 2, angle: 3, cal: 2 },
    MINIMO = { path: 2, area: 3 }; // punti che bastano per finire
  // aggancio agli spigoli del disegno vettoriale (estremi delle linee, angoli dei rettangoli): misure esatte anche senza ingrandire
  st.snap = true;
  const snapCache = new Map();
  async function snapPoints(p) {
    if (snapCache.has(p)) return snapCache.get(p);
    const job = (async () => {
      try {
        const page = await doc.pdfjs.getPage(p),
          vp = page.getViewport({ scale: 1 }),
          ol = await page.getOperatorList(),
          O = pdfjsLib.OPS;
        const mul = (m, n) => [
          m[0] * n[0] + m[2] * n[1],
          m[1] * n[0] + m[3] * n[1],
          m[0] * n[2] + m[2] * n[3],
          m[1] * n[2] + m[3] * n[3],
          m[0] * n[4] + m[2] * n[5] + m[4],
          m[1] * n[4] + m[3] * n[5] + m[5],
        ];
        let ctm = vp.transform.slice();
        const stack = [],
          grid = new Map();
        let n = 0;
        const add = (x, y) => {
          const X = ctm[0] * x + ctm[2] * y + ctm[4],
            Y = ctm[1] * x + ctm[3] * y + ctm[5],
            k = Math.round(X / 6) + ',' + Math.round(Y / 6);
          const l = grid.get(k);
          if (l) {
            if (!l.some(q => Math.abs(q.x - X) < 0.05 && Math.abs(q.y - Y) < 0.05)) l.push({ x: X, y: Y });
          } else grid.set(k, [{ x: X, y: Y }]);
          n++;
        };
        for (let i = 0; i < ol.fnArray.length && n < 150000; i++) {
          const f = ol.fnArray[i],
            a = ol.argsArray[i];
          if (f === O.save) stack.push(ctm);
          else if (f === O.restore) ctm = stack.pop() || ctm;
          else if (f === O.transform) ctm = mul(ctm, a);
          else if (f === O.paintFormXObjectBegin) {
            stack.push(ctm);
            if (a?.[0]) ctm = mul(ctm, a[0]);
          } else if (f === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
          else if (f === O.constructPath && Array.isArray(a?.[0])) {
            const [ops, c] = a;
            let k = 0;
            for (const op of ops) {
              if (op === O.rectangle) {
                const [x, y, w, hh] = c.slice(k, k + 4);
                k += 4;
                add(x, y);
                add(x + w, y);
                add(x + w, y + hh);
                add(x, y + hh);
              } else if (op === O.moveTo || op === O.lineTo) {
                add(c[k], c[k + 1]);
                k += 2;
              } else if (op === O.curveTo) {
                add(c[k + 4], c[k + 5]);
                k += 6;
              } else if (op === O.curveTo2 || op === O.curveTo3) {
                add(c[k + 2], c[k + 3]);
                k += 4;
              }
            }
          }
        }
        return grid;
      } catch (e) {
        console.warn(e);
        return new Map();
      }
    })();
    snapCache.set(p, job);
    return job;
  }
  const snapGrid = new Map();
  function nearest(p, q, r) {
    const g = snapGrid.get(p);
    if (!g) return null;
    let best = null,
      bd = r;
    const cx = Math.round(q.x / 6),
      cy = Math.round(q.y / 6),
      span = Math.ceil(r / 6) + 1;
    for (let i = -span; i <= span; i++)
      for (let j = -span; j <= span; j++)
        for (const c of g.get(cx + i + ',' + (cy + j)) || []) {
          const d = Math.hypot(c.x - q.x, c.y - q.y);
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
    return best;
  }
  const viewer = new Viewer(doc, {
    tools: toolsBar(),
    onOverlay: drawOverlay,
    fit: innerWidth <= 640 ? 'width' : 'page',
    beforeChange: () => {
      draft = null;
    },
  });
  onLeave(() => viewer.destroy());
  function toolsBar() {
    const T = [
      ['dist', 'ruler', 'Distanza'],
      ['path', 'line', 'Percorso'],
      ['area', 'square', 'Superficie'],
      ['angle', 'cursor', 'Angolo'],
      ['cal', 'fit', 'Taratura'],
    ];
    const box = h('div', { class: 'ms-tools', role: 'toolbar', 'aria-label': 'Strumenti di misura' });
    const draw = () =>
      box.replaceChildren(
        ...T.map(([id, icn, l]) =>
          h(
            'button',
            {
              class: 'tbtn' + (st.tool === id ? ' on' : ''),
              'aria-pressed': String(st.tool === id),
              title: l,
              onclick: () => {
                st.tool = id;
                draft = null;
                draw();
                viewer.refresh();
                hint();
              },
            },
            ic(icn, 18),
            h('span', {}, l),
          ),
        ),
      );
    draw();
    return box;
  }
  const hintEl = h('div', { class: 'ms-hint' });
  function hint() {
    const [t, fine] = IS_TOUCH ? ['Tocca', 'ritocca l’ultimo'] : ['Clicca', 'doppio clic o Invio'];
    hintEl.textContent =
      {
        dist: `${t} i due estremi della misura.`,
        path: `${t} i punti del percorso; ${fine} per finire.`,
        area: `${t} gli spigoli della superficie; ${fine} per chiuderla.`,
        angle: `${t} un punto, il vertice e il secondo punto.`,
        cal: `${t} i due estremi di una quota che conosci, poi scrivi quanto misura.`,
      }[st.tool] + (IS_TOUCH ? '' : ' Il quadratino indica l’aggancio a uno spigolo. Maiusc: linee dritte. Esc: annulla.');
  }
  hint();
  viewer.scroll.before(hintEl);
  function snap(prev, q, e, p = viewer.page) {
    if (st.snap && !e.altKey) {
      const c = nearest(p, q, 9 / viewer.cur);
      if (c) return { x: c.x, y: c.y, snapped: true };
    }
    if (!e.shiftKey || !prev) return q;
    const a = Math.atan2(q.y - prev.y, q.x - prev.x),
      s = (Math.round(a / (Math.PI / 4)) * Math.PI) / 4,
      d = dist(prev, q);
    return { x: prev.x + Math.cos(s) * d, y: prev.y + Math.sin(s) * d };
  }
  function drawOverlay(idx, ov, k) {
    const p = idx + 1,
      W = viewer.vw,
      H = viewer.vh;
    const svg = svgEl('svg', { class: 'ms-svg', viewBox: `0 0 ${W} ${H}`, width: '100%', height: '100%' });
    const sw = 1.6 / k,
      fs = 11 / k;
    const label = (x, y, t, cls = '') => {
      const g = svgEl('g', { class: 'ms-lab ' + cls });
      const tx = svgEl('text', { x, y, 'font-size': fs, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      tx.textContent = t;
      const w = t.length * fs * 0.56 + fs;
      g.append(svgEl('rect', { x: x - w / 2, y: y - fs * 0.8, width: w, height: fs * 1.6, rx: fs * 0.4 }), tx);
      return g;
    };
    const shape = (m, cls) => {
      const g = svgEl('g', { class: 'ms-m ' + cls }),
        pts = m.pts.map(q => `${q.x},${q.y}`).join(' ');
      if (m.kind === 'area') g.append(svgEl('polygon', { points: pts, 'stroke-width': sw }));
      else g.append(svgEl('polyline', { points: pts, 'stroke-width': sw, fill: 'none' }));
      m.pts.forEach(q => g.append(svgEl('circle', { cx: q.x, cy: q.y, r: 3 / k })));
      if (m.pts.length >= (NEED[m.kind] || 2)) {
        const v = m.kind === 'cal' ? { txt: 'quota nota' } : valueOf(m);
        const c =
          m.kind === 'area'
            ? m.pts.reduce((t, q) => ({ x: t.x + q.x / m.pts.length, y: t.y + q.y / m.pts.length }), { x: 0, y: 0 })
            : m.kind === 'angle'
              ? m.pts[1]
              : { x: (m.pts[m.pts.length - 2].x + m.pts[m.pts.length - 1].x) / 2, y: (m.pts[m.pts.length - 2].y + m.pts[m.pts.length - 1].y) / 2 - 10 / k };
        g.append(label(c.x, c.y, (m.label ? m.label + ': ' : '') + v.txt));
      }
      return g;
    };
    meas.filter(m => m.p === p).forEach(m => svg.append(shape(m, m.id === sel ? 'sel' : '')));
    if (draft && draft.p === p) svg.append(shape({ ...draft, pts: hover ? [...draft.pts, { x: hover.x, y: hover.y }] : draft.pts }, 'draft'));
    ov.replaceChildren(svg);
    if (!snapGrid.has(p) && st.snap)
      snapPoints(p).then(g => {
        snapGrid.set(p, g);
      });
    if (hover?.snapped && (!draft || draft.p === p))
      svg.append(svgEl('rect', { class: 'ms-snap', x: hover.x - 5 / k, y: hover.y - 5 / k, width: 10 / k, height: 10 / k, 'stroke-width': 1.5 / k }));
    svg.onpointermove = e => {
      const q = viewer.toPt(e);
      hover = snap(draft ? draft.pts[draft.pts.length - 1] : null, q, e, p);
      if (draft || hover.snapped || svg.querySelector('.ms-snap')) viewer.refresh();
    };
    svg.onclick = e => {
      const q0 = snap(draft ? draft.pts[draft.pts.length - 1] : null, viewer.toPt(e), e, p);
      if (!draft) {
        draft = { kind: st.tool, p, pts: [{ x: q0.x, y: q0.y }] };
        hover = null;
        viewer.refresh();
        return;
      }
      const q = { x: q0.x, y: q0.y };
      // un altro tocco sull'ultimo punto finisce percorso e superficie: col dito non ci sono Invio né doppio clic
      if (MINIMO[draft.kind] <= draft.pts.length && dist(q, draft.pts.at(-1)) < (IS_TOUCH ? 14 : 4) / k) return finish();
      draft.pts.push(q);
      if (NEED[draft.kind] && draft.pts.length >= NEED[draft.kind]) finish();
      else viewer.refresh();
    };
    svg.ondblclick = e => {
      e.preventDefault();
      if (MINIMO[draft?.kind] <= draft?.pts.length) {
        draft.pts = draft.pts.filter((q, i, a) => i === 0 || dist(q, a[i - 1]) > 0.5);
        finish();
      }
    };
  }
  let sel = null;
  async function finish() {
    const d = draft;
    draft = null;
    hover = null;
    if (d.kind === 'cal') {
      const pts = dist(d.pts[0], d.pts[1]);
      if (pts < 2) return viewer.refresh();
      const v = await askText('Quanto misura nella realtà? (in metri, es. 5 oppure 4,25)', '');
      const m =
        v != null
          ? +String(v)
              .replace(',', '.')
              .replace(/[^\d.]/g, '')
          : NaN;
      if (m > 0) {
        scales[d.p - 1] = { mPerPt: m / pts, cal: true };
        toast(`Scala tarata sulla pagina ${d.p}: ora le misure seguono la tua quota.`);
      }
      drawSide();
      viewer.refresh();
      return;
    }
    storia.prima();
    d.id = ++seq;
    d.label = '';
    meas.push(d);
    sel = d.id;
    drawSide();
    viewer.refresh();
  }
  const onKey = e => {
    if (e.target.closest?.('input,textarea')) return;
    if (e.key === 'Escape' && draft) {
      draft = null;
      viewer.refresh();
      e.preventDefault();
    }
    if (e.key === 'Enter' && MINIMO[draft?.kind] <= draft?.pts.length) {
      finish();
      e.preventDefault();
    }
    if (e.key === 'Backspace' && draft && draft.pts.length > 1) {
      draft.pts.pop();
      viewer.refresh();
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey);
  onLeave(() => document.removeEventListener('keydown', onKey));
  const scaleBox = h('div', { class: 'stack' }),
    listEl = h('div', { class: 'ms-list' });
  function drawSide() {
    const s = scales[viewer.page - 1];
    const nIn = h('input', {
      class: 'input',
      type: 'number',
      min: 1,
      max: 100000,
      value: s.n || st.n,
      oninput: () => {
        const n = +nIn.value;
        if (n >= 1) {
          scales[viewer.page - 1] = { n };
          drawList();
          viewer.refresh();
        }
      },
    });
    scaleBox.replaceChildren(
      s.cal
        ? h(
            'div',
            { class: 'dr-check ok' },
            ic('check', 16),
            h(
              'span',
              {},
              `Pagina ${viewer.page}: scala tarata su una quota nota (1 mm sul foglio = ${((s.mPerPt / PT_MM) * 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} mm reali).`,
            ),
          )
        : h('label', { class: 'field' }, `Scala della pagina ${viewer.page}: 1 :`, nIn),
      found[viewer.page - 1] && !s.cal ? h('div', { class: 'muted small' }, `Trovata sulla tavola: 1:${found[viewer.page - 1]}.`) : null,
      s.cal
        ? h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                scales[viewer.page - 1] = { n: found[viewer.page - 1] || st.n };
                drawSide();
                viewer.refresh();
              },
            },
            'Torna alla scala 1:n',
          )
        : h(
            'div',
            { class: 'muted small' },
            'Vale se il PDF è a grandezza reale (esportato dal CAD). Se è stato ridotto o è una scansione, usa «Taratura» su una quota nota.',
          ),
      N > 1 && !s.cal
        ? h(
            'button',
            {
              class: 'btn sm ghost',
              onclick: () => {
                scales.forEach((x, i) => {
                  if (!x.cal) scales[i] = { n: +nIn.value || st.n };
                });
                toast('Scala applicata a tutte le pagine');
                drawList();
                viewer.refresh();
              },
            },
            'Usa questa scala per tutte le pagine',
          )
        : null,
    );
    drawList();
  }
  function drawList() {
    if (!meas.length) {
      listEl.replaceChildren(h('div', { class: 'muted small' }, 'Le misure compaiono qui: puoi dar loro un nome, vederle e toglierle.'));
      runBtn.disabled = true;
      return;
    }
    runBtn.disabled = false;
    const K = { dist: 'Distanza', path: 'Percorso', area: 'Superficie', angle: 'Angolo' };
    listEl.replaceChildren(
      ...meas.map(m => {
        const v = valueOf(m);
        return h(
          'div',
          { class: 'ms-it' + (m.id === sel ? ' on' : '') },
          h(
            'button',
            {
              class: 'ms-go',
              title: 'Mostra',
              onclick: () => {
                sel = m.id;
                viewer.go(m.p);
                viewer.refresh();
                drawList();
              },
            },
            h('b', {}, v.txt),
            h('span', { class: 'muted small' }, `${K[m.kind]} · p. ${m.p}${v.sub ? ' · ' + v.sub : ''}`),
          ),
          h('input', {
            class: 'input ms-name',
            placeholder: 'Nome (es. Soggiorno)',
            value: m.label,
            'aria-label': 'Nome della misura',
            onfocus: () => storia.prima(),
            oninput: e => {
              m.label = e.target.value;
              viewer.refresh();
            },
          }),
          iconBtn('trash', 'Togli', () => {
            storia.prima();
            meas.splice(meas.indexOf(m), 1);
            drawList();
            viewer.refresh();
          }),
        );
      }),
    );
  }
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run, disabled: true }, ic('ruler', 18), 'Salva le misure');
  const st2 = { pdf: true, xlsx: true };
  workspace(
    stage,
    h('div', { class: 'ws-main vw' }, viewer.el),
    [
      sec('Scala', scaleBox),
      sec(
        'Unità',
        seg(
          [
            ['m', 'metri'],
            ['cm', 'centimetri'],
            ['mm', 'millimetri'],
          ],
          st.unit,
          v => {
            st.unit = v;
            drawList();
            viewer.refresh();
          },
        ),
      ),
      sec(
        '',
        checkbox(
          'Aggancia agli spigoli del disegno',
          st.snap,
          v => {
            st.snap = v;
            viewer.refresh();
          },
          'Il punto si ferma da solo sugli estremi delle linee e sugli angoli: misure esatte. Tieni premuto Alt per staccarlo.',
        ),
      ),
      sec('Misure', h('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap', marginBottom: '8px' } }, ...storia.bottoni()), listEl),
      sec(
        'Salva',
        checkbox('PDF con le misure disegnate', st2.pdf, v => {
          st2.pdf = v;
        }),
        checkbox('Excel con l’elenco', st2.xlsx, v => {
          st2.xlsx = v;
        }),
      ),
    ],
    [runBtn],
  );
  const origGo = viewer.go.bind(viewer);
  viewer.go = n => {
    origGo(n);
    drawSide();
  };
  drawSide();
  requestAnimationFrame(() => viewer.render());
  async function run() {
    await withBusy(
      'Salvataggio delle misure…',
      async () => {
        const outs = [],
          K = { dist: 'Distanza', path: 'Percorso', area: 'Superficie', angle: 'Angolo' };
        if (st2.pdf) {
          const pdf = await PDFDocument.load(doc.bytes, { ignoreEncryption: true, updateMetadata: false }),
            font = await pdf.embedFont(StandardFonts.HelveticaBold),
            pages = pdf.getPages();
          for (const m of meas) {
            const pg = pages[m.p - 1],
              { height: H } = pg.getSize(),
              rot = pg.getRotation().angle % 360;
            if (rot) continue; // le pagine ruotate restano senza disegno (le misure sono nell'Excel)
            const col = PDFLib.rgb(0.91, 0.14, 0.42),
              P = q => ({ x: q.x, y: H - q.y }),
              pts = m.pts.map(P),
              sw = Math.max(0.8, pg.getSize().width / 900);
            for (let i = 1; i < pts.length; i++) pg.drawLine({ start: pts[i - 1], end: pts[i], thickness: sw, color: col });
            if (m.kind === 'area') pg.drawLine({ start: pts[pts.length - 1], end: pts[0], thickness: sw, color: col });
            const v = valueOf(m),
              t = pdfSafe(font, (m.label ? m.label + ': ' : '') + v.txt),
              fs = Math.max(7, pg.getSize().width / 110);
            const c =
              m.kind === 'area'
                ? pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 })
                : m.kind === 'angle'
                  ? pts[1]
                  : { x: (pts[pts.length - 2].x + pts[pts.length - 1].x) / 2, y: (pts[pts.length - 2].y + pts[pts.length - 1].y) / 2 + fs };
            const w = font.widthOfTextAtSize(t, fs);
            pg.drawRectangle({
              x: c.x - w / 2 - 3,
              y: c.y - fs * 0.35,
              width: w + 6,
              height: fs * 1.3,
              color: PDFLib.rgb(1, 1, 1),
              borderColor: col,
              borderWidth: 0.5,
            });
            pg.drawText(t, { x: c.x - w / 2, y: c.y, size: fs, font, color: col });
          }
          outs.push({ name: `${doc.base} - misure.pdf`, bytes: await saveDoc(pdf), info: plural(meas.length, 'misura', 'misure') + ' disegnate' });
        }
        if (st2.xlsx) {
          const { H, S, N } = XC;
          const rows = [
            ['Nome', 'Tipo', 'Pagina', 'Valore', 'Unità', 'Perimetro', 'Scala'].map(H),
            ...meas.map(m => {
              const v = valueOf(m),
                s = scales[m.p - 1];
              return [
                S(m.label),
                S(K[m.kind]),
                N(m.p, '0'),
                m.kind === 'angle'
                  ? N(v.v, '0.0')
                  : m.kind === 'area'
                    ? N(v.v * (st.unit === 'm' ? 1 : st.unit === 'cm' ? 1e4 : 1e6), '#,##0.00')
                    : N(v.v * U[st.unit][0], '#,##0.00'),
                S(m.kind === 'angle' ? '°' : m.kind === 'area' ? U[st.unit][1] + '²' : U[st.unit][1]),
                m.kind === 'area' ? N(v.per * U[st.unit][0], '#,##0.00') : null,
                S(s.cal ? 'tarata' : '1:' + s.n),
              ];
            }),
          ];
          outs.push({
            name: `${doc.base} - misure.xlsx`,
            bytes: await XlsxOut.build([{ name: 'Misure', rows, widths: [26, 12, 8, 14, 7, 14, 10], freeze: 1 }], { title: 'Misure ' + doc.base }),
            type: XlsxOut.MIME,
            info: 'Elenco delle misure',
          });
        }
        showResult(outs, {
          title: 'Misure salvate',
          zipName: `${doc.base} - misure.zip`,
          note: 'Le misure dipendono dalla scala impostata: per i documenti ridotti o scansionati usa la taratura su una quota nota.',
        });
      },
      { job: true },
    );
  }
}
