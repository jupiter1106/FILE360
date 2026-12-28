import { inParallel, parallelSlots } from './attrezzi-pdf.js';
import { loadLib, renderPageCanvas, saveDoc } from './avvio.js';
import { DocStruct } from './docstruct.js';
import { h } from './fondamenta.js';
import { Busy } from './lavori.js';
import { PDFDocument, PDFLib, degrees, pdfDocument } from './librerie.js';
import { PageOrient, makeOcrWorker, pageHasImage } from './ocr-motore.js';
import { makeOCRPrep } from './ocr-preparazione.js';
import { ScanKit, sorgenteScanKit } from './scan-kit.js';
/* Migliora scansioni e foto senza interfaccia: le pagine passano nei worker, poi diventano un PDF (o immagini). Lo usano lo
   strumento e «Rifai su altri file» (altri-file.js), con le stesse scelte.
   pages: [{ kind: 'pdf', doc, p } | { kind: 'img', fr }, + { file, rot, crop }]; st: le scelte dello strumento */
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

// l'immagine di partenza (girata come scelto), a una certa grandezza massima
export async function immaginePagina(pg, st, maxSide) {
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
export const opzioniPagina = (pg, st, mode = st.mode) => ({ mode, crop: pg.crop || (st.crop ? 'auto' : 'none'), deskew: st.deskew, maxSide: 0 });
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
// → { outs: i file fatti, turned: pagine girate, keep: pagine digitali lasciate com'erano }
export async function miglioraPagine(pages, st) {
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
    const bmp = await immaginePagina(pg, st, maxSide);
    const r = await ScanWork.run(bmp, { ...opzioniPagina(pg, st), maxSide, minSide: st.mode === 'bw' ? (st.quality === 'high' ? 3300 : 2339) : 0 }, out, q);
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
  return { outs, turned, keep };
}

/* le stesse scelte su un altro PDF già aperto: il ritaglio fatto a mano vale per la foto su cui è stato fatto, la rotazione solo se
   era la stessa per tutte le pagine → { bytes } o { niente } se non c'è niente da migliorare */
export async function rifaiMigliora(doc, { pagine = [], ...st }) {
  const giri = new Set(pagine.map(p => p?.rot || 0)),
    rot = giri.size === 1 ? [...giri][0] : 0,
    pages = Array.from({ length: doc.numPages }, (_, i) => ({ kind: 'pdf', doc, p: i + 1, file: doc.base, rot, crop: null }));
  const r = await miglioraPagine(pages, { ...st, output: 'one' });
  return r.keep.size === pages.length ? { niente: true } : { bytes: r.outs[0].bytes };
}
