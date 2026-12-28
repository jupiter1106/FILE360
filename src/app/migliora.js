import { inParallel, openPdf, parallelSlots, sec, workspace } from './attrezzi-pdf.js';
import { checkbox, fmtSize, iconBtn, loadLib, modal, plural, renderPageCanvas, saveDoc, seg, showResult, stripExt } from './avvio.js';
import { DocStruct } from './docstruct.js';
import { Flow } from './documento-attivo.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { decodeImageFile } from './immagini.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, degrees, pdfDocument } from './librerie.js';
import { onLeave } from './navigazione.js';
import { PageOrient, makeOcrWorker, pageHasImage } from './ocr-motore.js';
import { makeOCRPrep } from './ocr-preparazione.js';
import { ScanKit, sorgenteScanKit } from './scan-kit.js';
import { anteprimaFerma } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-migliora.css';
aggiungiStile(STILE_DEL_MODULO, 'app-migliora');
/* Migliora scansioni e foto: lo strumento, prima/dopo, confronto pagina per pagina */
/* le pagine in parallelo, nei worker (se il browser li ha); altrimenti nella pagina */
export const ScanWork = (() => {
  // ScanKit arriva come parametro: il testo della funzione gira nel worker, dove i nomi del programma non esistono
  function workerMain(ScanKit) {
    self.onmessage = async e => {
      const { id, a } = e.data;
      try {
        const r = ScanKit.process(a.bmp, a.opts);
        a.bmp.close();
        const res = { w: r.canvas.width, h: r.canvas.height, quad: r.quad, angle: r.angle };
        const tr = [];
        if (a.out === 'bitmap') {
          res.bmp = r.canvas.transferToImageBitmap();
          tr.push(res.bmp);
        } else if (a.out === 'bits') {
          res.bytes = ScanKit.pack1(r.canvas);
          tr.push(res.bytes.buffer);
        } else {
          res.bytes = await ScanKit.encode(r.canvas, a.out, a.q);
          tr.push(res.bytes.buffer);
        }
        r.canvas.width = r.canvas.height = 0;
        self.postMessage({ id, ok: true, res }, tr);
      } catch (err) {
        self.postMessage({ id, ok: false, err: String((err && err.stack) || err) });
      }
    };
  }
  let url = null,
    ok = null,
    seq = 0;
  const pool = [],
    waiting = [];
  function init() {
    return (ok ??= (async () => {
      try {
        if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.transferToImageBitmap) return false;
        url = URL.createObjectURL(
          new Blob([`const OCRPrep = (${makeOCRPrep.toString()})();\n${sorgenteScanKit()}(${workerMain.toString()})(ScanKit);`], { type: 'text/javascript' }),
        );
        return true;
      } catch {
        return false;
      }
    })());
  }
  function worker() {
    let o = pool.find(x => !x.busy);
    if (!o && pool.length < parallelSlots()) {
      o = { w: new Worker(url), busy: false, cb: new Map() };
      o.w.onmessage = e => {
        const f = o.cb.get(e.data.id);
        o.cb.delete(e.data.id);
        f && f(e.data);
      };
      pool.push(o);
    }
    return o;
  }
  async function run(bmp, opts, out = 'bitmap', q = 0.85) {
    if (await init()) {
      let o = worker();
      while (!o) {
        await new Promise(r => waiting.push(r));
        o = worker();
      }
      o.busy = true;
      try {
        return await new Promise((res, rej) => {
          const id = ++seq;
          o.cb.set(id, m => (m.ok ? res(m.res) : rej(new Error(m.err))));
          o.w.postMessage({ id, a: { bmp, opts, out, q } }, [bmp]);
        });
      } finally {
        o.busy = false;
        const r = waiting.shift();
        r && r();
      }
    }
    // nella pagina
    const r = ScanKit.process(bmp, opts);
    bmp.close?.();
    const res = { w: r.canvas.width, h: r.canvas.height, quad: r.quad, angle: r.angle };
    if (out === 'bitmap') res.bmp = await createImageBitmap(r.canvas);
    else if (out === 'bits') res.bytes = ScanKit.pack1(r.canvas);
    else res.bytes = await ScanKit.encode(r.canvas, out, q);
    r.canvas.width = r.canvas.height = 0;
    return res;
  }
  const close = () => {
    pool.splice(0).forEach(o => o.w.terminate());
  };
  return { run, close };
})();

/* ---------- prima/dopo con il cursore: si trascina la linea (o si usano le frecce) ---------- */
export function beforeAfter({ before, after, labels = ['Prima', 'Dopo'], start = 0.5 } = {}) {
  const wrap = h('div', { class: 'ba', tabindex: 0, role: 'slider', 'aria-label': 'Confronto prima e dopo', 'aria-valuemin': 0, 'aria-valuemax': 100 });
  const bL = h('div', { class: 'ba-layer ba-before' }),
    aL = h('div', { class: 'ba-layer ba-after' });
  const line = h('div', { class: 'ba-line' }, h('div', { class: 'ba-knob' }, ic('left', 14), ic('right', 14)));
  // i nomi delle due metà stanno in una riga sopra la pagina (nomi): sulla pagina ne coprivano il testo
  const nomi = h('div', { class: 'ba-nomi' }, h('span', {}, labels[0]), h('span', {}, labels[1]));
  wrap.append(bL, aL, line);
  let pos = start;
  const set = p => {
    pos = Math.max(0, Math.min(1, p));
    aL.style.clipPath = `inset(0 0 0 ${pos * 100}%)`;
    line.style.left = pos * 100 + '%';
    wrap.setAttribute('aria-valuenow', Math.round(pos * 100));
  };
  const at = e => {
    const r = wrap.getBoundingClientRect();
    set((e.clientX - r.left) / r.width);
  };
  // col dito la linea si sposta trascinando di lato o toccando: in verticale (Migliora sul telefono) scorre la pagina
  let giu = null;
  wrap.addEventListener('pointerdown', e => {
    giu = e.pointerType === 'touch' ? e : null;
    wrap.setPointerCapture(e.pointerId);
    wrap.classList.add('drag');
    if (!giu) at(e);
  });
  wrap.addEventListener('pointermove', e => {
    const dx = giu ? Math.abs(e.clientX - giu.clientX) : 0;
    if (giu && (dx < 6 || dx < Math.abs(e.clientY - giu.clientY))) return;
    giu = null;
    if (wrap.hasPointerCapture(e.pointerId)) at(e);
  });
  wrap.addEventListener('pointercancel', () => wrap.classList.remove('drag'));
  wrap.addEventListener('pointerup', e => {
    wrap.classList.remove('drag');
    if (giu) at(e); // un tocco
    try {
      wrap.releasePointerCapture(e.pointerId);
    } catch {}
  });
  wrap.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') {
      set(pos - 0.05);
      e.preventDefault();
    }
    if (e.key === 'ArrowRight') {
      set(pos + 0.05);
      e.preventDefault();
    }
  });
  const put = (layer, src) => {
    if (!src) return;
    layer.replaceChildren(src);
  };
  put(bL, before);
  put(aL, after);
  set(start);
  // dentro un riquadro che scorre (dettaglio ingrandito): linea e pomello restano nella parte visibile
  function follow(box) {
    const knob = line.firstChild;
    const upd = () => {
      const r = wrap.getBoundingClientRect(),
        b = box.getBoundingClientRect();
      const top = Math.max(0, b.top - r.top),
        bottom = Math.min(r.height, b.bottom - r.top);
      knob.style.top = (top + bottom) / 2 + 'px';
    };
    box.addEventListener('scroll', upd, { passive: true });
    upd();
    return () => {
      const r = wrap.getBoundingClientRect(),
        b = box.getBoundingClientRect();
      set(((Math.max(b.left, r.left) + Math.min(b.right, r.right)) / 2 - r.left) / r.width);
      upd();
    };
  }
  return {
    el: wrap,
    nomi,
    set,
    follow,
    update(b, a) {
      put(bL, b);
      put(aL, a);
    },
    get pos() {
      return pos;
    },
  };
}

// nel dettaglio ingrandito si parte dal testo, non dal margine bianco
export function scrollToInk(box, canvas, shownW) {
  try {
    const k = Math.max(1, Math.floor(canvas.width / 200)),
      w = canvas.width,
      hh = canvas.height,
      d = canvas.getContext('2d').getImageData(0, 0, w, hh).data;
    let x0 = w,
      y0 = hh;
    for (let y = 0; y < hh; y += k)
      for (let x = 0; x < w; x += k) {
        const i = (y * w + x) * 4;
        if (d[i] + d[i + 1] + d[i + 2] < 450) {
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
        }
      }
    if (x0 >= w) return;
    const s = shownW / w;
    box.scrollTo({ left: Math.max(0, x0 * s - 24), top: Math.max(0, y0 * s - 24) });
  } catch {}
}

// un'immagine (ImageBitmap o canvas) su un canvas delle dimensioni giuste
function bitmapCanvas(bmp) {
  const c = h('canvas', { width: bmp.width, height: bmp.height });
  c.getContext('2d').drawImage(bmp, 0, 0);
  return c;
}

export async function startMigliora(stage, files) {
  /* le pagine: foto (una per file, o più per HEIC/TIFF) e pagine dei PDF */
  const pages = await withBusy('Lettura dei file…', async () => {
    const out = [];
    for (const [i, f] of files.entries()) {
      Busy.set(i / files.length, f.name);
      const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      if (isPdf) {
        const d = await openPdf(f);
        for (let p = 1; p <= d.numPages; p++) out.push({ kind: 'pdf', doc: d, p, name: `${d.name} · p. ${p}`, file: d.base, rot: 0, crop: null });
      } else {
        const frames = await decodeImageFile(f);
        frames.forEach((fr, k) =>
          out.push({ kind: 'img', fr, name: frames.length > 1 ? `${f.name} · ${k + 1}` : f.name, file: stripExt(f.name), rot: 0, crop: null }),
        );
      }
    }
    return out;
  });
  if (!pages.length) throw new Error('Nessuna pagina da migliorare');
  const photos = pages.some(p => p.kind === 'img');
  const st = { mode: 'color', crop: photos, deskew: true, orient: photos, size: 'a4', quality: 'light', output: 'one' };
  // com'era il passaggio che si sta cambiando: { ...st, pagine: [{ rot, crop }] }
  const { pagine = [], ...scelte } = Flow.ripresa('migliora') || {};
  Object.assign(st, scelte);
  pages.forEach((pg, i) => Object.assign(pg, pagine[i]));
  onLeave(() => {
    ScanWork.close();
    pages.forEach(p => {
      p.orig?.close?.();
      p.prev?.after?.close?.();
      p.prev?.before?.close?.();
    });
  });
  // l'immagine di partenza (girata come scelto), a una certa grandezza massima
  async function source(pg, maxSide) {
    let bmp;
    if (pg.kind === 'pdf') {
      const v = (await pg.doc.pdfjs.getPage(pg.p)).getViewport({ scale: 1 });
      const dpi = Math.min(st.mode === 'bw' ? 300 : 220, (maxSide / Math.max(v.width, v.height)) * 72);
      const r = await renderPageCanvas(pg.doc.pdfjs, pg.p, dpi, { maxPixels: 30e6 });
      bmp = await createImageBitmap(r.canvas);
      r.canvas.width = r.canvas.height = 0;
    } else {
      const blob = pg.fr.blob,
        k = Math.min(1, maxSide / Math.max(pg.fr.w, pg.fr.h));
      bmp = await createImageBitmap(blob, {
        imageOrientation: 'from-image',
        ...(k < 1 ? { resizeWidth: Math.round(pg.fr.w * k), resizeHeight: Math.round(pg.fr.h * k), resizeQuality: 'high' } : {}),
      });
    }
    if (!pg.rot) return bmp;
    const q = pg.rot % 180,
      c = h('canvas', { width: q ? bmp.height : bmp.width, height: q ? bmp.width : bmp.height }),
      cx = c.getContext('2d');
    cx.translate(c.width / 2, c.height / 2);
    cx.rotate((pg.rot * Math.PI) / 180);
    cx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    bmp.close();
    const r = await createImageBitmap(c);
    c.width = c.height = 0;
    return r;
  }
  const optsFor = (pg, mode = st.mode) => ({ mode, crop: pg.crop || (st.crop ? 'auto' : 'none'), deskew: st.deskew, maxSide: 0 });

  /* ---------- interfaccia ---------- */
  let cur = 0,
    editing = false,
    previewGen = 0;
  const viewer = h('div', { class: 'mg-view' });
  const strip = h('div', { class: 'mg-strip' });
  const counter = h('span', { class: 'mg-count' });
  const prevB = iconBtn('left', 'Pagina precedente', () => show(cur - 1)),
    nextB = iconBtn('right', 'Pagina successiva', () => show(cur + 1));
  const cropB = h('button', {
    class: 'btn sm',
    onclick: () => {
      editing = !editing;
      drawView();
    },
  });
  const rotB = iconBtn('rotate', 'Ruota la pagina', () => {
    const pg = pages[cur];
    pg.rot = (pg.rot + 90) % 360;
    pg.crop = null;
    pg.auto = null;
    invalidate(pg);
    drawView();
  });
  const thumbs = pages.map((pg, i) => {
    const c = h('canvas', { class: 'mg-th' });
    const b = h('button', { class: 'mg-tb', title: pg.name, onclick: () => show(i) }, c, h('span', {}, i + 1));
    strip.append(b);
    return { b, c };
  });
  function invalidate(pg) {
    pg.prev = null;
    pg.thumbOk = false;
  }
  function show(i) {
    cur = Math.max(0, Math.min(pages.length - 1, i));
    editing = false;
    drawView();
  }
  async function preview(pg) {
    const sig = JSON.stringify([st.mode, st.crop, st.deskew, pg.rot, pg.crop]);
    if (pg.prev && pg.prev.sig === sig) return pg.prev;
    const bmpA = await source(pg, 1500),
      bmpB = await createImageBitmap(bmpA),
      bmpO = await createImageBitmap(bmpA);
    const [after, before] = await Promise.all([
      ScanWork.run(bmpA, { ...optsFor(pg), maxSide: 1500 }),
      ScanWork.run(bmpB, { ...optsFor(pg, 'orig'), maxSide: 1500 }),
    ]);
    pg.orig?.close?.();
    pg.orig = bmpO;
    if (!pg.crop) pg.auto = after.quad || null;
    pg.prev?.after?.close?.();
    pg.prev?.before?.close?.();
    pg.prev = { sig, after: after.bmp, before: before.bmp, w: after.w, h: after.h };
    return pg.prev;
  }
  async function drawThumb(i) {
    const pg = pages[i];
    if (pg.thumbOk) return;
    const pv = await preview(pg);
    const c = thumbs[i].c,
      k = 96 / Math.max(pv.w, pv.h);
    c.width = Math.round(pv.w * k);
    c.height = Math.round(pv.h * k);
    c.getContext('2d').drawImage(pv.after, 0, 0, c.width, c.height);
    pg.thumbOk = true;
  }
  async function drawView() {
    const gen = ++previewGen,
      pg = pages[cur];
    counter.textContent = `${cur + 1} / ${pages.length}`;
    prevB.disabled = cur === 0;
    nextB.disabled = cur === pages.length - 1;
    thumbs.forEach((t, i) => t.b.classList.toggle('on', i === cur));
    // ritagliando la foto si vede tutta: sul telefono prende quasi tutto lo schermo
    viewer.closest('.ws')?.toggleAttribute('data-ritaglio', editing);
    cropB.replaceChildren(ic(editing ? 'check' : 'square', 15), editing ? 'Fatto' : 'Ritaglio');
    viewer.replaceChildren(h('div', { class: 'mg-wait muted' }, 'Anteprima…'));
    try {
      if (editing) {
        await preview(pg);
        if (gen !== previewGen) return;
        viewer.replaceChildren(cropEditor(pg));
        return;
      }
      const pv = await preview(pg);
      if (gen !== previewGen) return;
      const ba = beforeAfter({ before: bitmapCanvas(pv.before), after: bitmapCanvas(pv.after), labels: ['Originale', 'Migliorata'] });
      const box = h('div', { class: 'mg-frame' }, ba.el);
      fitFrame(box, pv.w, pv.h);
      const pagina = h('div', { class: 'mg-pagina' }, ba.nomi, box);
      viewer.replaceChildren(pagina);
      ba.follow(pagina);
      thumbsLater();
    } catch (e) {
      console.error(e);
      viewer.replaceChildren(h('div', { class: 'err-text' }, e.message));
    }
  }
  // la cornice grande quanto serve, con le proporzioni della pagina
  function fitFrame(box, w, hh) {
    const r = viewer.getBoundingClientRect(),
      mw = Math.max(200, r.width - 24),
      mh = Math.max(240, (r.height || 600) - Math.max(52, (box.nextElementSibling?.offsetHeight || 0) + 42)), // sotto: i pulsanti del ritaglio
      k = Math.min(mw / w, mh / hh);
    // lo stile le usa così; sul telefono solo le proporzioni, la larghezza è quella dello schermo
    for (const [n, v] of [
      ['--w', Math.round(w * k) + 'px'],
      ['--h', Math.round(hh * k) + 'px'],
      ['--ar', `${w}/${hh}`],
    ])
      box.style.setProperty(n, v);
  }
  let thumbsBusy = false;
  async function thumbsLater() {
    if (thumbsBusy) return;
    thumbsBusy = true;
    try {
      for (let i = 0; i < pages.length; i++) {
        if (!pages[i].thumbOk) await drawThumb(i).catch(() => {});
      }
    } finally {
      thumbsBusy = false;
    }
  }
  /* ritaglio a mano: i quattro angoli si trascinano sulla foto originale */
  function cropEditor(pg) {
    const bmp = pg.orig,
      W = bmp.width,
      H = bmp.height;
    const cv = bitmapCanvas(bmp);
    cv.classList.add('mg-crop-img');
    const q = (
      pg.crop ||
      pg.auto || [
        [0.03, 0.03],
        [0.97, 0.03],
        [0.97, 0.97],
        [0.03, 0.97],
      ]
    ).map(p => [Math.max(0, Math.min(1, p[0])), Math.max(0, Math.min(1, p[1]))]);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 1000 1000');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.classList.add('mg-crop-svg');
    const poly = document.createElementNS(svg.namespaceURI, 'polygon');
    svg.append(poly);
    const box = h('div', { class: 'mg-frame mg-crop' }, cv, svg);
    const clamp01 = v => Math.max(0, Math.min(1, v));
    const CORNERS = ['Angolo in alto a sinistra', 'Angolo in alto a destra', 'Angolo in basso a destra', 'Angolo in basso a sinistra'];
    // i lati: [primo angolo, secondo angolo, direzione in cui si spostano] — su e giù per i lati orizzontali, a destra e a sinistra per i verticali
    const SIDES = [
      [0, 1, 'y', 'Lato in alto'],
      [1, 2, 'x', 'Lato destro'],
      [2, 3, 'y', 'Lato in basso'],
      [3, 0, 'x', 'Lato sinistro'],
    ];
    const handles = q.map((p, i) => {
      const d = h('div', { class: 'mg-h', tabindex: 0, role: 'slider', 'aria-label': CORNERS[i] + ': trascina, o usa le frecce' });
      box.append(d);
      return d;
    });
    const sides = SIDES.map(([a, b, ax, lab]) => {
      const d = h('div', {
        class: 'mg-s mg-s-' + ax,
        tabindex: 0,
        role: 'slider',
        'aria-label': lab + ': trascina ' + (ax === 'y' ? 'su o giù' : 'a destra o a sinistra') + ', o usa le frecce',
      });
      box.append(d);
      return d;
    });
    // lente d'ingrandimento sotto il dito mentre si sposta un angolo (come nelle app di scansione): si vede dove cade lo spigolo
    const loupe = h('canvas', { class: 'mg-loupe', width: 220, height: 220, 'aria-hidden': 'true', hidden: true });
    box.append(loupe);
    const drawLoupe = (x, y) => {
      const c = loupe.getContext('2d'),
        R = 220,
        z = Math.max(0.04, (70 / Math.max(W, H)) * 3); // area mostrata: ~1/14 del lato lungo
      const sw = W * z,
        sh = sw,
        sx = x * W - sw / 2,
        sy = y * H - sh / 2;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, R, R);
      c.drawImage(cv, (sx * cv.width) / W, (sy * cv.height) / H, (sw * cv.width) / W, (sh * cv.height) / H, 0, 0, R, R);
      c.strokeStyle = '#0E9384';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(R / 2, R / 2 - 26);
      c.lineTo(R / 2, R / 2 + 26);
      c.moveTo(R / 2 - 26, R / 2);
      c.lineTo(R / 2 + 26, R / 2);
      c.stroke();
      loupe.hidden = false;
      loupe.classList.toggle('far', x < 0.5); // dalla parte opposta all'angolo: il dito non la copre
    };
    const drawQ = () => {
      poly.setAttribute('points', q.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' '));
      handles.forEach((d, i) => {
        d.style.left = q[i][0] * 100 + '%';
        d.style.top = q[i][1] * 100 + '%';
        d.setAttribute('aria-valuetext', `${Math.round(q[i][0] * 100)}% da sinistra, ${Math.round(q[i][1] * 100)}% dall'alto`);
      });
      sides.forEach((d, k) => {
        const [a, b, ax] = SIDES[k];
        d.style.left = (q[a][0] + q[b][0]) * 50 + '%';
        d.style.top = (q[a][1] + q[b][1]) * 50 + '%';
        const ang = (Math.atan2((q[b][1] - q[a][1]) * box.offsetHeight, (q[b][0] - q[a][0]) * box.offsetWidth) * 180) / Math.PI;
        d.style.transform = `translate(-50%,-50%) rotate(${ang}deg)`; // la presa segue il lato
        d.setAttribute('aria-valuetext', `${Math.round((ax === 'y' ? q[a][1] + q[b][1] : q[a][0] + q[b][0]) * 50)}%`);
      });
    };
    const commit = () => {
      pg.crop = q.map(p => [...p]);
      invalidate(pg);
    };
    const STEP = e => (e.shiftKey ? 0.01 : 0.002);
    handles.forEach((d, i) => {
      d.addEventListener('pointerdown', e => {
        d.setPointerCapture(e.pointerId);
        e.preventDefault();
        d.classList.add('drag');
        drawLoupe(q[i][0], q[i][1]);
      });
      d.addEventListener('pointermove', e => {
        if (!d.hasPointerCapture(e.pointerId)) return;
        const r = box.getBoundingClientRect();
        q[i] = [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)];
        drawQ();
        drawLoupe(q[i][0], q[i][1]);
      });
      d.addEventListener('pointerup', () => {
        d.classList.remove('drag');
        loupe.hidden = true;
        commit();
      });
      d.addEventListener('pointercancel', () => {
        d.classList.remove('drag');
        loupe.hidden = true;
      });
      d.addEventListener('keydown', e => {
        const s = STEP(e),
          m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
        if (!m) return;
        e.preventDefault();
        q[i] = [clamp01(q[i][0] + m[0]), clamp01(q[i][1] + m[1])];
        drawQ();
        commit();
      });
    });
    sides.forEach((d, k) => {
      const [a, b, ax] = SIDES[k],
        j = ax === 'x' ? 0 : 1;
      let start = null;
      // il lato si sposta tutto insieme, solo nella sua direzione; i due angoli restano dentro la foto
      const shift = (from, dv) => {
        const lo = -Math.min(from[a][j], from[b][j]),
          hi = 1 - Math.max(from[a][j], from[b][j]);
        dv = Math.max(lo, Math.min(hi, dv));
        q[a][j] = from[a][j] + dv;
        q[b][j] = from[b][j] + dv;
      };
      d.addEventListener('pointerdown', e => {
        d.setPointerCapture(e.pointerId);
        e.preventDefault();
        d.classList.add('drag');
        start = { x: e.clientX, y: e.clientY, q: q.map(p => [...p]) };
      });
      d.addEventListener('pointermove', e => {
        if (!start || !d.hasPointerCapture(e.pointerId)) return;
        const r = box.getBoundingClientRect();
        shift(start.q, j ? (e.clientY - start.y) / r.height : (e.clientX - start.x) / r.width);
        drawQ();
      });
      const end = () => {
        if (!start) return;
        start = null;
        d.classList.remove('drag');
        commit();
      };
      d.addEventListener('pointerup', end);
      d.addEventListener('pointercancel', end);
      d.addEventListener('keydown', e => {
        const s = STEP(e),
          dv = ax === 'y' ? { ArrowUp: -s, ArrowDown: s }[e.key] : { ArrowLeft: -s, ArrowRight: s }[e.key];
        if (dv == null) return;
        e.preventDefault();
        shift(
          q.map(p => [...p]),
          dv,
        );
        drawQ();
        commit();
      });
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(drawQ);
      ro.observe(box);
      onLeave(() => ro.disconnect());
    }
    drawQ();
    const bar = h(
      'div',
      { class: 'mg-crop-bar' },
      h('span', { class: 'muted small' }, 'Trascina gli angoli o i lati sui bordi del foglio.'),
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            pg.crop = null;
            invalidate(pg);
            editing = false;
            drawView();
          },
        },
        'Automatico',
      ),
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            pg.crop = [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ];
            invalidate(pg);
            editing = false;
            drawView();
          },
        },
        'Tutta la foto',
      ),
    );
    const wrap = h('div', { class: 'mg-crop-wrap' }, box, bar);
    requestAnimationFrame(() => fitFrame(box, W, H));
    return wrap;
  }
  const levelsEl = h('div', { class: 'levels' });
  const MODES = [
    ['color', 'Documento a colori', 'Carta bianca, via ombre e dominanti; timbri e firme restano a colori.'],
    ['gray', 'Scala di grigi', 'Testo scuro su fondo bianco, file leggero.'],
    ['bw', 'Bianco e nero', 'Testo nitidissimo e file leggerissimo: ideale per l’OCR e per l’invio.'],
    ['orig', 'Colori originali', 'Solo ritaglio e raddrizzamento, nessun ritocco.'],
  ];
  const drawModes = () =>
    levelsEl.replaceChildren(
      ...MODES.map(([id, name, desc]) =>
        h(
          'button',
          {
            class: 'level' + (st.mode === id ? ' on' : ''),
            dataset: { mode: id },
            onclick: () => {
              st.mode = id;
              drawModes();
              pages.forEach(invalidate);
              drawView();
            },
          },
          h('span', { class: 'dot' }),
          h('div', {}, h('b', {}, name), st.mode === id ? h('span', {}, desc) : null),
        ),
      ),
    );
  drawModes();
  const changed = () => {
    pages.forEach(invalidate);
    drawView();
  };
  const ws = workspace(
    stage,
    h(
      'div',
      { class: 'ws-main mg' },
      h('div', { class: 'toolbar' }, prevB, counter, nextB, h('div', { class: 'grow' }), rotB, cropB),
      viewer,
      pages.length > 1 ? strip : null,
    ),
    [
      sec('Risultato', levelsEl),
      sec(
        'Correzioni',
        checkbox(
          'Ritaglia il foglio e correggi la prospettiva',
          st.crop,
          v => {
            st.crop = v;
            changed();
          },
          'Per le foto: trova i bordi del documento e lo raddrizza.',
        ),
        checkbox('Raddrizza il testo inclinato', st.deskew, v => {
          st.deskew = v;
          changed();
        }),
        checkbox(
          'Gira le pagine nel verso giusto',
          st.orient,
          v => {
            st.orient = v;
          },
          'Per le foto fatte di lato o capovolte: legge il testo e gira la pagina nel PDF.',
        ),
      ),
      sec(
        'Pagina',
        seg(
          [
            ['a4', 'A4'],
            ['fit', 'Come l’immagine'],
          ],
          st.size,
          v => (st.size = v),
        ),
      ),
      sec(
        'Peso del file',
        seg(
          [
            ['light', 'Leggero'],
            ['high', 'Alta qualità'],
          ],
          st.quality,
          v => (st.quality = v),
        ),
      ),
      pages.length > 1 || files.length > 1
        ? sec(
            'File',
            seg(
              [
                ['one', 'Un solo PDF'],
                ['each', 'Un PDF per file'],
                ['img', 'Immagini'],
              ],
              st.output,
              v => (st.output = v),
            ),
          )
        : null,
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('wand', 18), 'Migliora')],
  );
  onLeave(anteprimaFerma(ws));
  Flow.trackTool(() => JSON.stringify(st), {
    save: () => JSON.stringify({ ...st, pagine: pages.map(({ rot, crop }) => (rot || crop ? { rot, crop } : null)) }),
  });
  requestAnimationFrame(() => drawView());

  // il verso delle pagine (foto fatte di lato o capovolte): si legge il testo, si gira la pagina nel PDF
  async function orientPdf(pdf) {
    let n = 0,
      wp = null,
      d = null;
    try {
      d = await pdfDocument({ data: await pdf.save(), isEvalSupported: false }).promise;
      for (let p = 1; p <= d.numPages; p++) {
        Busy.set(null, `Verso della pagina ${p} di ${d.numPages}`);
        const r = await PageOrient.detect(d, p, () => (wp ||= makeOcrWorker(new Set(['ita']), PageOrient.DPI)));
        if (r?.sure && r.rot) {
          const pg = pdf.getPage(p - 1);
          pg.setRotation(degrees((pg.getRotation().angle + r.rot) % 360));
          n++;
        }
      }
    } catch (e) {
      console.warn('verso delle pagine', e);
    } finally {
      d?.destroy();
      if (wp) wp.then(w => w.terminate()).catch(() => {});
    }
    return n;
  }
  async function run() {
    await withBusy(
      'Miglioramento delle pagine…',
      async () => {
        const maxSide = st.quality === 'high' ? 3508 : st.mode === 'bw' ? 2480 : 2000;
        const out = st.output === 'img' ? (st.mode === 'bw' ? 'image/png' : 'image/jpeg') : st.mode === 'bw' ? 'bits' : 'image/jpeg';
        const q = st.quality === 'high' ? 0.9 : 0.8;
        let done = 0;
        // pagine digitali (testo e grafica del PDF, nessuna immagine), non girate né ritagliate a mano: nel PDF restano come sono
        // (nitide, leggere, con il testo copiabile); si migliorano solo le pagine scansionate o fotografate
        const keep = new Set();
        if (st.output !== 'img')
          for (const pg of pages) if (pg.kind === 'pdf' && !pg.rot && !pg.crop && !(await pageHasImage(pg.doc.pdfjs, pg.p).catch(() => true))) keep.add(pg);
        const res = await inParallel(pages, parallelSlots(pages.length), async pg => {
          Busy.check();
          if (keep.has(pg)) {
            Busy.set(++done / pages.length, `Pagina ${done} di ${pages.length}`);
            return null;
          }
          const bmp = await source(pg, maxSide);
          const r = await ScanWork.run(bmp, { ...optsFor(pg), maxSide, minSide: st.mode === 'bw' ? (st.quality === 'high' ? 3300 : 2339) : 0 }, out, q);
          Busy.set(++done / pages.length, `Pagina ${done} di ${pages.length}`);
          return r;
        });
        const outs = [];
        let turned = 0;
        if (st.output === 'img') {
          res.forEach((r, i) =>
            outs.push({
              name: `${pages[i].file}-migliorata${pages.length > 1 ? '-' + String(i + 1).padStart(String(pages.length).length, '0') : ''}.${out === 'image/png' ? 'png' : 'jpg'}`,
              bytes: r.bytes,
              type: out,
              info: `${r.w} × ${r.h} px`,
            }),
          );
        } else {
          const groups =
            st.output === 'each'
              ? [...new Set(pages.map(p => p.file))].map(f => pages.map((p, i) => [p, i]).filter(([p]) => p.file === f))
              : [pages.map((p, i) => [p, i])];
          for (const grp of groups) {
            const pdf = await PDFDocument.create(),
              libs = new Map();
            for (const [pg, i] of grp) {
              const r = res[i];
              if (!r && keep.has(pg)) {
                if (!libs.has(pg.doc)) libs.set(pg.doc, await loadLib(pg.doc.bytes));
                const [cp] = await pdf.copyPages(libs.get(pg.doc), [pg.p - 1]);
                pdf.addPage(cp);
                continue;
              }
              // A4 nel verso dell'immagine; «come l'immagine» = 200 dpi
              const land = r.w > r.h;
              const [PW, PH] = st.size === 'a4' ? (land ? [841.89, 595.28] : [595.28, 841.89]) : [(r.w / 200) * 72, (r.h / 200) * 72];
              const page = pdf.addPage([PW, PH]);
              const k = Math.min(PW / r.w, PH / r.h),
                dw = r.w * k,
                dh = r.h * k,
                x = (PW - dw) / 2,
                y = (PH - dh) / 2;
              if (out === 'bits') {
                const ref = pdf.context.register(
                  pdf.context.flateStream(r.bytes, {
                    Type: 'XObject',
                    Subtype: 'Image',
                    Width: r.w,
                    Height: r.h,
                    ColorSpace: 'DeviceGray',
                    BitsPerComponent: 1,
                  }),
                );
                const name = page.node.newXObject('Im', ref);
                page.pushOperators(
                  PDFLib.pushGraphicsState(),
                  PDFLib.concatTransformationMatrix(dw, 0, 0, dh, x, y),
                  PDFLib.drawObject(name),
                  PDFLib.popGraphicsState(),
                );
              } else page.drawImage(await pdf.embedJpg(r.bytes), { x, y, width: dw, height: dh });
            }
            // segnalibri e allegati dei PDF di partenza, sulle pagine nella loro posizione nel file migliorato
            {
              const byDoc = new Map(),
                same = new Map();
              grp.forEach(([pg, i], j) => {
                if (pg.kind === 'pdf') {
                  if (!byDoc.has(pg.doc)) {
                    byDoc.set(pg.doc, new Map());
                    same.set(pg.doc, new Map());
                  }
                  const m = byDoc.get(pg.doc);
                  if (!m.has(pg.p - 1)) {
                    m.set(pg.p - 1, j);
                    if (!res[i]) same.get(pg.doc).set(pg.p - 1, j);
                  }
                }
              });
              // (i tag valgono solo per le pagine copiate così come sono: quelle migliorate sono immagini nuove)
              const parts = [];
              for (const [d, m] of byDoc) {
                try {
                  if (!libs.has(d)) libs.set(d, await loadLib(d.bytes));
                  const sm = same.get(d);
                  parts.push({ src: libs.get(d), map: k => m.get(k), tagMap: k => sm.get(k) });
                } catch {}
              }
              if (parts.length) DocStruct.carry(pdf, parts);
            }
            const base = grp[0][0].file;
            if (st.orient) turned += await orientPdf(pdf);
            outs.push({ name: `${base}-migliorato.pdf`, bytes: await saveDoc(pdf) });
          }
        }
        showResult(outs, {
          title: 'Pagine migliorate',
          zipName: 'migliorate.zip',
          note:
            st.output === 'img'
              ? undefined
              : (turned ? `${plural(turned, 'pagina girata', 'pagine girate')} nel verso giusto. ` : '') +
                (keep.size ? `${plural(keep.size, 'pagina digitale lasciata', 'pagine digitali lasciate')} com’era (già nitida, testo copiabile). ` : '') +
                (keep.size < pages.length ? 'Per poter cercare e copiare il testo delle pagine migliorate, passa il PDF all’OCR.' : ''),
        });
      },
      { job: true },
    );
  }
}

/* ---------- confronto di due PDF pagina per pagina, con il cursore (risultato contro originale) ---------- */
export async function compareModal(beforeBytes, afterBytes, { title = 'Confronto con l’originale', labels = ['Originale', 'Risultato'] } = {}) {
  const [A, B] = await Promise.all([
    pdfDocument({ data: beforeBytes.slice(), isEvalSupported: false }).promise,
    pdfDocument({ data: afterBytes.slice(), isEvalSupported: false }).promise,
  ]);
  const N = Math.min(A.numPages, B.numPages);
  let p = 1,
    zoom = 'fit',
    gen = 0;
  const frame = h('div', { class: 'cmp-frame' }),
    nomi = h('div'),
    count = h('span', { class: 'mg-count' });
  const prev = iconBtn('left', 'Pagina precedente', () => go(p - 1)),
    next = iconBtn('right', 'Pagina successiva', () => go(p + 1));
  const zoomSeg = seg(
    [
      ['fit', 'Pagina intera'],
      ['detail', 'Dettaglio'],
    ],
    zoom,
    v => {
      zoom = v;
      draw();
    },
  );
  const sizes = h('span', { class: 'muted small' }, `${fmtSize(beforeBytes.length)} → ${fmtSize(afterBytes.length)}`);
  const m = modal(
    h(
      'div',
      { class: 'cmp' },
      h('div', { class: 'cmp-head' }, h('h3', {}, title), sizes),
      h('div', { class: 'cmp-bar' }, prev, count, next, h('div', { style: { flex: 1 } }), zoomSeg),
      nomi,
      frame,
      h(
        'div',
        { class: 'muted small', style: { textAlign: 'center', marginTop: '8px' } },
        'Trascina la linea per confrontare; con «Dettaglio» si vede la nitidezza del testo.',
      ),
    ),
    {
      width: 980,
      onClose: () => {
        A.destroy();
        B.destroy();
      },
    },
  );
  async function render(doc, k, W) {
    const page = await doc.getPage(k),
      v = page.getViewport({ scale: 1 }),
      dpr = Math.min(2, devicePixelRatio || 1);
    const sc = (W / v.width) * dpr,
      vp = page.getViewport({ scale: sc });
    const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) });
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: cx, viewport: vp }).promise;
    return { c, w: v.width, h: v.height };
  }
  function go(k) {
    p = Math.max(1, Math.min(N, k));
    draw();
  }
  async function draw() {
    const g = ++gen;
    count.textContent = `${p} / ${N}`;
    prev.disabled = p === 1;
    next.disabled = p === N;
    const W = Math.min(920, innerWidth - 80) * (zoom === 'detail' ? 2 : 1);
    frame.replaceChildren(h('div', { class: 'muted', style: { padding: '40px', textAlign: 'center' } }, 'Disegno della pagina…'));
    const [a, b] = await Promise.all([render(A, p, W), render(B, p, W)]);
    if (g !== gen) return;
    const ba = beforeAfter({ before: a.c, after: b.c, labels });
    const inner = h('div', { class: 'cmp-inner', style: { width: W + 'px', height: Math.round((W * a.h) / a.w) + 'px' } }, ba.el);
    nomi.replaceChildren(ba.nomi);
    frame.replaceChildren(inner);
    frame.classList.toggle('zoom', zoom === 'detail');
    const centre = ba.follow(frame);
    requestAnimationFrame(() => {
      if (zoom === 'detail') scrollToInk(frame, a.c, W);
      centre();
    });
  }
  draw();
  return m;
}
