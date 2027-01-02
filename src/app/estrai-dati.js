import { Scelte, inParallel, parallelSlots, parseRanges, sec, tick, workspace } from './attrezzi-pdf.js';
import { canvasToBytes, carica, checkbox, copyText, fmtSize, plural, renderPageCanvas, seg, showResult, toast } from './avvio.js';
import { datiDaPagine } from './dati-lettura.js';
import { DocFields, KeyData } from './docfields.js';
import { aggiungiStile, h, ic, pigro } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, UTIF, disponibile, librerie, pdfjsLib } from './librerie.js';
import { suSchede } from './menu-pagina.js';
import { onLeave } from './navigazione.js';
import { makeOcrWorker, ocrRecognizePage, pageHasText } from './ocr-motore.js';
import { batchOpenPdfs, batchRow, batchThumb, uniqueNames } from './ocr-strumento.js';
import { ricorda } from './scelte-ricordate.js';
import { pageCard } from './strumenti-pagine.js';
import { Report } from './tipo-documento.js';
import STILE_DEL_MODULO from '../stile/moduli/app-estrai-dati.css';
aggiungiStile(STILE_DEL_MODULO, 'app-estrai-dati');
/* Estrai i dati e PDF in immagini */
/* ----------------------------- strumento ------------------------------ */
export async function startEstrai(stage, files) {
  const docs = await batchOpenPdfs(files);
  const many = docs.length > 1;
  const st = { groups: new Set(KeyData.GROUPS.map(g => g[0]).filter(g => g !== 'persone' && g !== 'altro')), xlsx: true, docx: false, pdf: false };
  ricorda('estrai', st, Object.keys(st));
  const results = new Array(docs.length).fill(null);
  const rows = docs.map(d => batchRow(d.name, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`, batchThumb(d)));
  const detail = h('div', { class: 'kd-detail' });
  let open = 0;
  const catsOn = () => new Set(KeyData.GROUPS.filter(g => st.groups.has(g[0])).flatMap(g => g[2]));
  function drawDetail() {
    const r = results[open],
      d = docs[open];
    rows.forEach((x, i) => x.el.classList.toggle('sel', i === open && many));
    if (!r) {
      detail.replaceChildren(h('div', { class: 'muted small', style: { padding: '14px' } }, 'Lettura del documento…'));
      return;
    }
    const on = catsOn();
    const items = r.items.filter(i => on.has(i.cat));
    const byCat = new Map();
    for (const it of items) {
      if (!byCat.has(it.cat)) byCat.set(it.cat, []);
      byCat.get(it.cat).push(it);
    }
    const order = Object.keys(KeyData.CATS);
    detail.replaceChildren(
      h(
        'div',
        { class: 'kd-h' },
        h('b', {}, d.name),
        h(
          'span',
          { class: 'muted small' },
          `${plural(items.length, 'dato', 'dati')}${r.ocr ? ' · ' + plural(r.ocr, 'pagina letta', 'pagine lette') + ' con l’OCR' : ''}`,
        ),
      ),
      items.length
        ? h(
            'div',
            { class: 'kd-grid' },
            ...order
              .filter(c => byCat.has(c))
              .map(c =>
                h(
                  'div',
                  { class: 'kd-cat' },
                  h('div', { class: 'kd-ct' }, KeyData.CATS[c]),
                  ...byCat
                    .get(c)
                    .slice(0, 40)
                    .map(it =>
                      h(
                        'div',
                        { class: 'kd-it', title: it.ctx || '' },
                        h('span', { class: 'kd-v' }, it.value),
                        it.page ? h('span', { class: 'kd-p muted small' }, `p. ${it.page}${it.count > 1 ? ' · ' + it.count + ' volte' : ''}`) : null,
                        h(
                          'button',
                          {
                            class: 'kd-cp',
                            title: 'Copia',
                            'aria-label': `Copia: ${it.value}`,
                            onclick: e => {
                              e.stopPropagation();
                              copyText(it.value);
                            },
                          },
                          ic('copy', 13),
                        ),
                      ),
                    ),
                ),
              ),
          )
        : h('div', { class: 'muted small', style: { padding: '14px' } }, 'Nessun dato delle categorie scelte in questo documento.'),
    );
  }
  rows.forEach((r, i) =>
    r.el.addEventListener('click', () => {
      open = i;
      drawDetail();
    }),
  );
  const sideGroups = h(
    'div',
    { class: 'stack' },
    KeyData.GROUPS.map(([id, label]) =>
      checkbox(label, st.groups.has(id), v => {
        v ? st.groups.add(id) : st.groups.delete(id);
        drawDetail();
      }),
    ),
  );
  const runBtn = h(
    'button',
    { class: 'btn primary big btn-run', onclick: run },
    ic('table', 18),
    many ? `Crea il file con i dati di ${docs.length} documenti` : 'Crea il file con i dati',
  );
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      many
        ? h(
            'div',
            { class: 'toolbar', style: { maxWidth: '980px', margin: '0 auto 12px' } },
            h('div', { class: 'tb-title' }, `${plural(docs.length, 'documento', 'documenti')} · clicca per vedere i dati di ciascuno`),
          )
        : null,
      many
        ? h(
            'div',
            { class: 'filelist kd-files' },
            rows.map(r => r.el),
          )
        : null,
      h('div', { class: 'kd-wrap' }, detail),
    ),
    [
      h(
        'div',
        { class: 'hint ok' },
        many
          ? 'Ogni documento diventa una riga dell’Excel «Riepilogo» (tipo, data, numero, chi lo emette e a chi è destinato, importi, codici); nel foglio «Tutti i dati» trovi ogni dato con la pagina.'
          : 'I dati principali del documento, verificati (codici fiscali, partite IVA e IBAN con le cifre di controllo), con la pagina in cui compaiono.',
      ),
      sec('Dati da estrarre', sideGroups),
      sec(
        'Formato',
        checkbox('Excel (.xlsx)', st.xlsx, v => (st.xlsx = v)),
        checkbox('Word (.docx)', st.docx, v => (st.docx = v)),
        checkbox('PDF', st.pdf, v => (st.pdf = v)),
      ),
    ],
    [runBtn],
  );
  drawDetail();

  // lettura subito (testo del PDF; le pagine scansionate con l'OCR, più pagine insieme)
  const workers = [];
  onLeave(() => workers.forEach(w => w && w.then(x => x.terminate()).catch(() => {})));
  const getW = k => (workers[k] ||= makeOcrWorker(new Set(['ita']), 300));
  let alive = true;
  onLeave(() => {
    alive = false;
  });
  const reading = (async () => {
    let next = 0;
    const slot = async k => {
      for (;;) {
        const i = next++;
        if (i >= docs.length || !alive) return;
        const d = docs[i],
          r = rows[i];
        r.start('Lettura…');
        try {
          const pages = [];
          let ocr = 0;
          for (let p = 1; p <= d.numPages && alive; p++) {
            const page = await d.pdfjs.getPage(p);
            const tc = await page.getTextContent();
            let text = tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join(''),
              items = DocFields.itemsFromPdf(tc, page.getViewport({ scale: 1 }));
            if (text.replace(/\s/g, '').length < 20 && disponibile('tesseract')) {
              r.prog(null, `Pagina ${p}: lettura della scansione (OCR)…`);
              try {
                const rec = await ocrRecognizePage(getW(k), d.pdfjs, p, { dpi: 300, auto: true, fix: true, langs: new Set(['ita']) });
                text = rec.data.text || '';
                items = (rec.data.lines || []).flatMap(l =>
                  (l.words || [])
                    .filter(w => (w.text || '').trim() && w.bbox && (w.confidence ?? 100) >= 30)
                    .map(w => ({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1 })),
                );
                rec.r.canvas.width = 0;
                rec.prep.release?.();
                ocr++;
              } catch (e) {
                console.warn(e);
              }
            }
            pages.push({ p, text, items });
            r.prog(p / d.numPages);
          }
          results[i] = { ...(await datiDaPagine(pages)), ocr };
          const s = results[i].summary;
          r.subEl.textContent =
            [s.tipo, s.numero ? 'n. ' + s.numero : '', s.data, s.totale != null ? 'Totale ' + KeyData.fmtEuro(s.totale) : ''].filter(Boolean).join(' · ') ||
            `${plural(results[i].items.length, 'dato', 'dati')}`;
          r.done(`${plural(results[i].items.length, 'dato', 'dati')}`);
        } catch (e) {
          console.error(e);
          r.fail('Non leggibile');
          results[i] = { items: [], summary: {}, error: e.message };
        }
        if (i === open) drawDetail();
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallelSlots(), docs.length) }, (_, k) => slot(k)));
  })();

  async function run() {
    if (!st.xlsx && !st.docx && !st.pdf) return toast('Scegli almeno un formato', 'error');
    await withBusy(
      'Estrazione dei dati…',
      async () => {
        Busy.set(null, 'Lettura dei documenti…');
        await Busy.until(reading);
        const on = catsOn();
        const base = many ? `Dati estratti (${docs.length} documenti)` : `${docs[0].base} - dati`;
        const outs = [],
          { XlsxOut } = await carica('XlsxOut');
        if (st.xlsx)
          outs.push({
            name: base + '.xlsx',
            bytes: await buildXlsx(XlsxOut, on),
            type: XlsxOut.MIME,
            info: many ? 'Riepilogo (una riga per documento) e tutti i dati' : 'Riepilogo e tutti i dati, con la pagina',
          });
        const blocks = buildBlocks(on);
        if (st.docx)
          outs.push({
            name: base + '.docx',
            bytes: await Report.docx({ title: many ? 'Dati estratti dai documenti' : `Dati estratti: ${docs[0].name}`, subtitle: subtitle(), blocks }),
            type: Report.DOCX,
            info: 'Scheda dei dati',
          });
        if (st.pdf)
          outs.push({
            name: base + '.pdf',
            bytes: await Report.pdf({
              title: many ? 'Dati estratti dai documenti' : `Dati estratti: ${docs[0].name}`,
              subtitle: subtitle(),
              blocks,
              label: 'Dati estratti',
            }),
            info: 'Scheda dei dati',
          });
        showResult(outs, { title: 'Dati estratti', primary: outs.length === 1 ? 0 : null, zipName: base + '.zip' });
      },
      { job: true },
    );
  }
  const subtitle = () =>
    `Estratti con file360 il ${new Date().toLocaleDateString('it-IT')} da ${plural(docs.length, 'documento', 'documenti')}. Codici fiscali, partite IVA e IBAN verificati con le cifre di controllo.`;
  function buildBlocks(on) {
    const blocks = [];
    docs.forEach((d, i) => {
      const r = results[i];
      if (!r) return;
      const s = r.summary;
      blocks.push({ h: d.name });
      const E = v => (v != null ? KeyData.fmtEuro(v) : '');
      const kv = [
        ['Tipo', s.tipo],
        ['Data', s.data],
        ['Numero', s.numero],
        ...(s.parti
          ? [['Parti', s.parti.map(p => `${p.nome} (${p.ruolo.toLowerCase()})`).join('; ')]]
          : [
              ['Emesso da', s.controparte],
              ['Destinatario', s.destinatario],
            ]),
        ['Oggetto', s.oggetto],
        ['Totale', E(s.totale)],
        ['Imponibile', E(s.imponibile)],
        ['IVA', E(s.iva)],
        ['Ritenuta', E(s.ritenuta)],
        ['Netto a pagare', s.netto != null && s.netto !== s.totale ? E(s.netto) : ''],
        ['Scadenza', s.scadenza],
      ].filter(([, v]) => v);
      if (kv.length && (on.has('tipo') || on.has('importo'))) blocks.push({ kv });
      const items = r.items.filter(it => on.has(it.cat) && it.page);
      if (items.length)
        blocks.push({
          table: {
            head: ['Dato', 'Valore', 'Pag.'],
            rows: items.map(it => [KeyData.CATS[it.cat], it.value, String(it.page)]),
            widths: [0.24, 0.66, 0.1],
            align: ['l', 'l', 'c'],
          },
        });
      else if (!kv.length) blocks.push({ p: 'Nessun dato delle categorie scelte.', muted: true });
    });
    return blocks;
  }
  async function buildXlsx(XlsxOut, on) {
    const H = (v, w) => ({ t: 's', v, bold: true, fill: '#17181C', color: '#FFFFFF', valign: 'center', wrap: true });
    const S = v => (v ? { t: 's', v: String(v), wrap: String(v).length > 40 } : null);
    const N = v => (v == null ? null : { t: 'n', v, fmt: '#,##0.00' });
    const D = iso => {
      if (!iso) return null;
      const [y, m, d] = iso.split('-').map(Number);
      return { t: 'd', v: (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000, fmt: 'dd/mm/yyyy' };
    };
    const cols = [
      ['File', 30],
      ['Tipo', 18],
      ['Data', 12],
      ['Numero', 14],
      ['Emesso da', 30],
      ['Destinatario', 30],
      ['Oggetto', 44],
      ['Totale', 14],
      ['Imponibile', 14],
      ['IVA', 12],
      ['Ritenuta', 12],
      ['Netto a pagare', 14],
      ['Scadenza', 12],
      ['Codici fiscali', 22],
      ['Partite IVA', 16],
      ['IBAN', 34],
      ['CIG', 14],
      ['CUP', 18],
      ['PEC', 28],
      ['Protocollo', 18],
    ];
    const sum = [cols.map(c => H(c[0]))];
    docs.forEach((d, i) => {
      const r = results[i];
      const s = r?.summary || {};
      sum.push([
        S(d.name),
        S(s.tipo),
        D(s.dataISO),
        S(s.numero),
        S(s.controparte),
        S(s.destinatario),
        S(s.oggetto),
        N(s.totale),
        N(s.imponibile),
        N(s.iva),
        N(s.ritenuta),
        N(s.netto),
        s.scadenzaISO ? D(s.scadenzaISO) : S(s.scadenza),
        S((s.cf || []).join(', ')),
        S((s.piva || []).join(', ')),
        S((s.iban || []).join(', ')),
        S((s.cig || []).join(', ')),
        S((s.cup || []).join(', ')),
        S((s.pec || []).join(', ')),
        S((s.prot || []).join(', ')),
      ]);
    });
    if (many) {
      const tot = cols.map(() => null),
        ti = cols.findIndex(c => c[0] === 'Totale'),
        L = String.fromCharCode(65 + ti);
      tot[0] = { t: 's', v: 'Totale', bold: true };
      tot[ti] = {
        t: 'n',
        v: docs.reduce((t, d, i) => t + (results[i]?.summary?.totale || 0), 0),
        fmt: '#,##0.00',
        bold: true,
        f: `SUM(${L}2:${L}${docs.length + 1})`,
      };
      sum.push(tot);
    }
    const all = [[H('File'), H('Dato'), H('Valore'), H('Pagina'), H('Volte'), H('Contesto')]];
    docs.forEach((d, i) => {
      for (const it of (results[i]?.items || []).filter(x => on.has(x.cat)))
        all.push([S(d.name), S(KeyData.CATS[it.cat]), S(it.value), it.page ? { t: 'n', v: it.page } : null, { t: 'n', v: it.count || 1 }, S(it.ctx)]);
    });
    return XlsxOut.build(
      [
        { name: 'Riepilogo', rows: sum, widths: cols.map(c => c[1]), freeze: 1 },
        { name: 'Tutti i dati', rows: all, widths: [30, 22, 44, 8, 7, 70], freeze: 1 },
      ],
      { title: 'Dati estratti', font: 'Calibri' },
    );
  }
}

/* =====================================================================
   «PDF in immagini» ed estrazione: le pagine come immagini (JPG, PNG, WebP, TIFF) alla risoluzione
   scelta, oppure ciò che il PDF contiene: le immagini originali (le JPEG senza ricompressione, le altre
   in PNG con la trasparenza), il testo, gli allegati. Più PDF insieme, ognuno separato.
   ===================================================================== */
const PdfExtract = pigro(() => {
  const { PDFName, PDFDict, PDFRawStream, PDFArray, PDFRef, PDFNumber, decodePDFRawStream } = PDFLib;
  const nm = o => (o && o.asString ? o.asString() : String(o || '')).replace(/^\//, '');
  const look = (ctx, o) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  // filtri dello stream (ultimo = formato finale)
  const filters = (ctx, d) => {
    const f = look(ctx, d.get(PDFName.of('Filter')));
    return f instanceof PDFArray ? f.asArray().map(x => nm(x)) : f ? [nm(f)] : [];
  };
  // colori di un'immagine: componenti e tabella dei colori (Indexed)
  function colorInfo(ctx, cs) {
    cs = look(ctx, cs);
    if (!cs) return { n: 1 };
    if (cs instanceof PDFArray) {
      const a = cs.asArray(),
        kind = nm(look(ctx, a[0]));
      if (kind === 'ICCBased') {
        const s = look(ctx, a[1]);
        const N = s?.dict?.get(PDFName.of('N'));
        return { n: N ? N.asNumber() : 3 };
      }
      if (kind === 'Indexed') {
        const base = colorInfo(ctx, a[1]);
        const hival = look(ctx, a[2]).asNumber();
        let lut = look(ctx, a[3]);
        let bytes =
          lut instanceof PDFRawStream ? decodePDFRawStream(lut).decode() : lut?.asBytes ? lut.asBytes() : new TextEncoder().encode(lut?.asString?.() || '');
        return { n: 1, indexed: { base, hival, lut: bytes } };
      }
      if (kind === 'CalRGB' || kind === 'Lab') return { n: 3 };
      if (kind === 'CalGray') return { n: 1 };
      if (kind === 'DeviceN' || kind === 'Separation') return { n: kind === 'Separation' ? 1 : look(ctx, a[1])?.asArray?.().length || 1, sep: true };
      return { n: 3 };
    }
    const k = nm(cs);
    return { n: k === 'DeviceRGB' ? 3 : k === 'DeviceCMYK' ? 4 : 1 };
  }
  // pixel grezzi → RGBA
  function toRGBA(raw, w, hh, bpc, ci, decodeArr) {
    const out = new Uint8ClampedArray(w * hh * 4);
    const n = ci.n,
      rowBytes = Math.ceil((w * n * bpc) / 8);
    const sample = (row, i) => {
      if (bpc === 8) return raw[row * rowBytes + i];
      if (bpc === 16) return raw[row * rowBytes + i * 2];
      const bit = i * bpc,
        byte = raw[row * rowBytes + (bit >> 3)],
        shift = 8 - bpc - (bit & 7);
      return (byte >> shift) & ((1 << bpc) - 1);
    };
    const maxV = bpc === 16 ? 255 : (1 << bpc) - 1;
    const inv = decodeArr && decodeArr[0] === 1 && decodeArr[1] === 0;
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (ci.indexed) {
          const idx = sample(y, x),
            b = ci.indexed.base.n,
            l = ci.indexed.lut;
          const v = c => l[idx * b + c] ?? 0;
          if (b === 3) {
            out[o] = v(0);
            out[o + 1] = v(1);
            out[o + 2] = v(2);
          } else if (b === 4) {
            const k = v(3);
            out[o] = 255 - Math.min(255, v(0) + k);
            out[o + 1] = 255 - Math.min(255, v(1) + k);
            out[o + 2] = 255 - Math.min(255, v(2) + k);
          } else out[o] = out[o + 1] = out[o + 2] = v(0);
        } else if (n === 1) {
          let v = (sample(y, x) * 255) / maxV;
          if (inv) v = 255 - v;
          out[o] = out[o + 1] = out[o + 2] = ci.sep ? 255 - v : v;
        } else if (n === 3) {
          out[o] = (sample(y, x * 3) * 255) / maxV;
          out[o + 1] = (sample(y, x * 3 + 1) * 255) / maxV;
          out[o + 2] = (sample(y, x * 3 + 2) * 255) / maxV;
        } else if (n === 4) {
          const c = sample(y, x * 4) / maxV,
            m = sample(y, x * 4 + 1) / maxV,
            ye = sample(y, x * 4 + 2) / maxV,
            k = sample(y, x * 4 + 3) / maxV;
          out[o] = 255 * (1 - c) * (1 - k);
          out[o + 1] = 255 * (1 - m) * (1 - k);
          out[o + 2] = 255 * (1 - ye) * (1 - k);
        } else {
          out[o] = out[o + 1] = out[o + 2] = (sample(y, x * n) * 255) / maxV;
        }
        out[o + 3] = 255;
      }
    return out;
  }
  // toglie solo i primi «k» filtri di uno stream (quelli sopra al formato immagine)
  function outerDecode(ctx, s, k) {
    const d = s.dict.clone(ctx),
      f = look(ctx, d.get(PDFName.of('Filter'))),
      dp = look(ctx, d.get(PDFName.of('DecodeParms')));
    d.set(PDFName.of('Filter'), ctx.obj(f.asArray().slice(0, k)));
    if (dp instanceof PDFArray) d.set(PDFName.of('DecodeParms'), ctx.obj(dp.asArray().slice(0, k)));
    return decodePDFRawStream(PDFRawStream.of(d, s.contents)).decode();
  }
  async function rgbaToPng(rgba, w, hh) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = hh;
    c.getContext('2d').putImageData(new ImageData(rgba, w, hh), 0, 0);
    const b = await canvasToBytes(c, 'image/png');
    c.width = c.height = 0;
    return b;
  }
  // tutte le immagini di un PDF (una volta sola anche se ripetute), con le pagine in cui compaiono
  async function images(bytes, { minSize = 24, onProgress = () => {}, countOnly = false } = {}) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const ctx = doc.context,
      found = new Map();
    const pages = doc.getPages();
    const walk = (res, pageNo, depth = 0) => {
      res = look(ctx, res);
      if (!(res instanceof PDFDict) || depth > 6) return;
      const xo = look(ctx, res.get(PDFName.of('XObject')));
      if (!(xo instanceof PDFDict)) return;
      for (const [, ref] of xo.entries()) {
        const s = look(ctx, ref);
        if (!(s instanceof PDFRawStream)) continue;
        const st = nm(s.dict.get(PDFName.of('Subtype')));
        if (st === 'Form') {
          walk(s.dict.get(PDFName.of('Resources')), pageNo, depth + 1);
          continue;
        }
        if (st !== 'Image') continue;
        const key = ref instanceof PDFRef ? ref.toString() : Math.random().toString();
        if (found.has(key)) {
          const e = found.get(key);
          if (!e.pages.includes(pageNo)) e.pages.push(pageNo);
          continue;
        }
        found.set(key, { s, pages: [pageNo] });
      }
    };
    pages.forEach((pg, i) => walk(pg.node.Resources(), i + 1));
    if (countOnly)
      return [...found.values()].filter(({ s }) => {
        const d = s.dict,
          n = k => d.get(PDFName.of(k))?.asNumber?.() || 0;
        return n('Width') >= minSize && n('Height') >= minSize && !d.get(PDFName.of('ImageMask'))?.asBoolean?.();
      }).length;
    const out = [];
    let k = 0;
    for (const [, e] of found) {
      onProgress(k++ / Math.max(1, found.size));
      const d = e.s.dict,
        w = d.get(PDFName.of('Width'))?.asNumber?.() || 0,
        hh = d.get(PDFName.of('Height'))?.asNumber?.() || 0;
      if (w < minSize || hh < minSize) continue;
      if (d.get(PDFName.of('ImageMask'))?.asBoolean?.() || nm(d.get(PDFName.of('ImageMask'))) === 'true') continue;
      const f = filters(ctx, d),
        last = f[f.length - 1];
      try {
        if (last === 'DCTDecode' || last === 'JPXDecode') {
          // il file JPEG così com'è; se avvolto in altri filtri (es. ASCII85) si tolgono solo quelli
          const bytes = f.length === 1 ? e.s.contents : outerDecode(ctx, e.s, f.length - 1);
          const jpg = last === 'DCTDecode';
          if (jpg && !(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new Error('JPEG non valido');
          // JPEG in CMYK: molti programmi lo mostrano con i colori invertiti → si ridisegna in RGB
          const cmyk = jpg && colorInfo(ctx, d.get(PDFName.of('ColorSpace'))).n === 4;
          if (!cmyk) {
            out.push({ ext: jpg ? 'jpg' : 'jp2', bytes, w, h: hh, pages: e.pages, type: jpg ? 'image/jpeg' : 'image/jp2', orig: true });
            continue;
          }
          out.push({ unsupported: 'CMYK', w, h: hh, pages: e.pages });
          continue;
        }
        if (/CCITTFax|JBIG2/.test(last)) {
          out.push({ unsupported: last, w, h: hh, pages: e.pages });
          continue;
        }
        const raw = decodePDFRawStream(e.s).decode();
        const bpc = d.get(PDFName.of('BitsPerComponent'))?.asNumber?.() || 8;
        const ci = colorInfo(ctx, d.get(PDFName.of('ColorSpace')));
        const dec = look(ctx, d.get(PDFName.of('Decode')))
          ?.asArray?.()
          .map(x => x.asNumber());
        const rgba = toRGBA(raw, w, hh, bpc, ci, dec);
        // trasparenza (SMask)
        const sm = look(ctx, d.get(PDFName.of('SMask')));
        if (sm instanceof PDFRawStream) {
          try {
            const mw = sm.dict.get(PDFName.of('Width')).asNumber(),
              mh = sm.dict.get(PDFName.of('Height')).asNumber();
            const a = toRGBA(decodePDFRawStream(sm).decode(), mw, mh, sm.dict.get(PDFName.of('BitsPerComponent'))?.asNumber?.() || 8, { n: 1 });
            if (mw === w && mh === hh) for (let i = 0; i < w * hh; i++) rgba[i * 4 + 3] = a[i * 4];
          } catch {}
        }
        out.push({ ext: 'png', bytes: await rgbaToPng(rgba, w, hh), w, h: hh, pages: e.pages, type: 'image/png' });
      } catch (err) {
        console.warn('immagine non estratta', err);
        out.push({ unsupported: last || 'sconosciuto', w, h: hh, pages: e.pages });
      }
      await tick();
    }
    return out;
  }
  // le immagini che pdf-lib non sa leggere (fax, JBIG2): dalla pagina disegnata da pdf.js
  async function imagesViaRender(pdfjs, pageNo) {
    const page = await pdfjs.getPage(pageNo);
    const ops = await page.getOperatorList();
    const out = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] !== pdfjsLib.OPS.paintImageXObject) continue;
      const id = ops.argsArray[i][0];
      const store = id.startsWith('g_') ? page.commonObjs : page.objs;
      const obj = await Promise.race([
        new Promise(res => {
          try {
            store.has(id) ? res(store.get(id)) : store.get(id, res);
          } catch {
            res(null);
          }
        }),
        new Promise(res => setTimeout(() => res(null), 5000)),
      ]);
      if (!obj) continue;
      const c = document.createElement('canvas');
      c.width = obj.width;
      c.height = obj.height;
      const cx = c.getContext('2d');
      if (obj.bitmap) cx.drawImage(obj.bitmap, 0, 0);
      else if (obj.data) {
        const id2 = cx.createImageData(obj.width, obj.height),
          d = obj.data,
          n = obj.width * obj.height;
        if (obj.kind === 3) id2.data.set(d.subarray(0, n * 4));
        else if (obj.kind === 2)
          for (let k = 0; k < n; k++) {
            id2.data[k * 4] = d[k * 3];
            id2.data[k * 4 + 1] = d[k * 3 + 1];
            id2.data[k * 4 + 2] = d[k * 3 + 2];
            id2.data[k * 4 + 3] = 255;
          }
        else {
          const rb = Math.ceil(obj.width / 8);
          for (let y = 0; y < obj.height; y++)
            for (let x = 0; x < obj.width; x++) {
              const v = (d[y * rb + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0,
                o = (y * obj.width + x) * 4;
              id2.data[o] = id2.data[o + 1] = id2.data[o + 2] = v;
              id2.data[o + 3] = 255;
            }
        }
        cx.putImageData(id2, 0, 0);
      } else continue;
      out.push({ ext: 'png', bytes: await canvasToBytes(c, 'image/png'), w: obj.width, h: obj.height, pages: [pageNo], type: 'image/png' });
      c.width = c.height = 0;
    }
    return out;
  }
  async function text(pdfjs, n) {
    let t = '';
    for (let p = 1; p <= n; p++) {
      const tc = await (await pdfjs.getPage(p)).getTextContent();
      t +=
        `===== Pagina ${p} =====\n` +
        tc.items
          .map(it => it.str + (it.hasEOL ? '\n' : ' '))
          .join('')
          .replace(/[ \t]+\n/g, '\n')
          .trim() +
        '\n\n';
    }
    return t;
  }
  async function attachments(pdfjs) {
    const a = await pdfjs.getAttachments().catch(() => null);
    return a
      ? Object.values(a)
          .filter(x => x.content)
          .map(x => ({ name: x.filename || 'allegato', bytes: x.content }))
      : [];
  }
  return { images, imagesViaRender, text, attachments };
});

export async function startToImages(stage, files) {
  const docs = await batchOpenPdfs(files);
  const many = docs.length > 1;
  const st = { mode: 'pages', fmt: 'jpg', dpi: 150, q: 0.9, gray: false, range: 'all', rangeText: '', small: false };
  ricorda('immaginipdf', st, ['mode', 'fmt', 'dpi', 'q', 'gray', 'small']);
  // le pagine scelte in un altro strumento (Pagine, OCR…) per questo documento
  const scelte = !many && Scelte.testo(docs[0].numPages);
  if (scelte) Object.assign(st, { mode: 'pages', range: 'some', rangeText: scelte });
  const FMT = { jpg: ['JPG', 'image/jpeg'], png: ['PNG', 'image/png'], webp: ['WebP', 'image/webp'], tif: ['TIFF', 'image/tiff'] };
  const counts = { img: null, att: null, txt: null };
  // cosa contiene (conta immagini e allegati senza estrarli)
  (async () => {
    let imgs = 0,
      att = 0,
      txt = 0;
    for (const d of docs) {
      if (d.size < 80e6)
        try {
          imgs += await PdfExtract.images(d.bytes, { countOnly: true });
        } catch {}
      try {
        const a = await d.pdfjs.getAttachments();
        att += a ? Object.keys(a).length : 0;
      } catch {}
      try {
        txt += (await pageHasText(d.pdfjs, 1)) ? 1 : 0;
      } catch {}
    }
    Object.assign(counts, { img: imgs, att, txt });
    drawModes();
  })();
  const modeBox = h('div');
  const opts = h('div', { class: 'opt-stack' });
  const pagesTotal = docs.reduce((t, d) => t + d.numPages, 0);
  function drawModes() {
    modeBox.replaceChildren(
      seg(
        [
          ['pages', 'Pagine'],
          ['images', `Immagini${counts.img != null ? ' (' + counts.img + ')' : ''}`],
          ['text', 'Testo'],
          ['attach', `Allegati${counts.att != null ? ' (' + counts.att + ')' : ''}`],
        ],
        st.mode,
        v => {
          st.mode = v;
          drawOpts();
        },
      ),
    );
  }
  function drawOpts() {
    const rangeIn = h('input', {
      class: 'input',
      value: st.rangeText,
      placeholder: 'es. 1-3, 5 (o clicca le pagine)',
      hidden: st.range !== 'some',
      oninput: () => {
        st.rangeText = rangeIn.value;
        markSel();
      },
    });
    const qIn = h('input', {
        type: 'range',
        min: 50,
        max: 100,
        value: Math.round(st.q * 100),
        oninput: () => {
          st.q = qIn.value / 100;
          qv.textContent = qIn.value + '%';
        },
      }),
      qv = h('b', {}, Math.round(st.q * 100) + '%');
    if (st.mode === 'pages')
      opts.replaceChildren(
        h('div', { class: 'hint' }, `Ogni pagina diventa un’immagine (${plural(pagesTotal, 'pagina', 'pagine')} in tutto).`),
        sec(
          'Formato',
          seg(
            Object.entries(FMT).map(([k, v]) => [k, v[0]]),
            st.fmt,
            v => {
              st.fmt = v;
              drawOpts();
            },
          ),
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            {
              jpg: 'Leggero, per foto e scansioni.',
              png: 'Senza perdita, ideale per testo e grafici.',
              webp: 'Molto leggero, per il web.',
              tif: 'Per archivi e programmi di stampa.',
            }[st.fmt],
          ),
        ),
        sec(
          'Risoluzione',
          seg(
            [
              [72, 'Schermo'],
              [150, '150 dpi'],
              [200, '200 dpi'],
              [300, '300 dpi'],
              [600, '600 dpi'],
            ],
            st.dpi,
            v => (st.dpi = +v),
          ),
          h('div', { class: 'muted small', style: { marginTop: '6px' } }, '150 dpi per leggere a schermo, 300 dpi per stampare o per l’OCR.'),
        ),
        st.fmt === 'jpg' || st.fmt === 'webp' ? sec('Qualità', h('div', { class: 'row' }, qIn, qv)) : null,
        sec(
          '',
          checkbox('In bianco e nero (scala di grigi)', st.gray, v => (st.gray = v)),
        ),
        many
          ? null
          : sec(
              'Pagine',
              seg(
                [
                  ['all', 'Tutte'],
                  ['some', 'Solo alcune'],
                ],
                st.range,
                v => {
                  st.range = v;
                  rangeIn.hidden = v !== 'some';
                  markSel();
                },
              ),
              rangeIn,
            ),
      );
    else if (st.mode === 'images')
      opts.replaceChildren(
        h(
          'div',
          { class: 'hint' },
          'Le immagini come sono dentro il PDF, alla loro risoluzione: le foto JPEG senza ricompressione (stessa ' +
            'qualità), le altre in PNG con la trasparenza. Ognuna una volta sola, anche se ripetuta (es. il logo in ogni pagina).',
        ),
        checkbox('Includi anche le immagini piccole (icone, linee)', st.small, v => (st.small = v)),
      );
    else if (st.mode === 'text')
      opts.replaceChildren(
        h('div', { class: 'hint' }, 'Tutto il testo del PDF in un file .txt, pagina per pagina. Per le scansioni senza testo usa prima l’OCR.'),
        counts.txt === 0 ? h('div', { class: 'hint warn' }, 'Questo PDF sembra una scansione: non ha testo da estrarre.') : null,
      );
    else
      opts.replaceChildren(
        h(
          'div',
          { class: 'hint' },
          counts.att
            ? `Il PDF contiene ${plural(counts.att, 'file allegato', 'file allegati')}: si salvano così come sono (es. la fattura XML dentro il PDF).`
            : 'Il PDF non contiene file allegati.',
        ),
      );
    if (!many) markSel();
  }
  const grid = h('div', { class: many ? 'filelist' : 'cards' });
  if (many) docs.forEach(d => grid.append(batchRow(d.name, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`, batchThumb(d)).el));
  else
    for (let p = 1; p <= docs[0].numPages; p++) {
      // clic sulle pagine = solo quelle
      const c = pageCard(docs[0], p);
      c.el.dataset.p = p;
      c.el.classList.add('selectable');
      c.el.onclick = () => {
        if (st.mode !== 'pages') return;
        const sel = new Set(selPages());
        sel.has(p) ? sel.delete(p) : sel.add(p);
        setSel(sel);
      };
      grid.append(c.el);
    }
  if (!many) suSchede(grid, docs[0]);
  function selPages() {
    try {
      return st.range === 'some' && st.rangeText.trim() ? parseRanges(st.rangeText, docs[0].numPages).flat() : [];
    } catch {
      return [];
    }
  }
  function setSel(sel) {
    const a = [...sel].sort((x, y) => x - y),
      parts = [];
    for (let i = 0; i < a.length; i++) {
      let j = i;
      while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
      parts.push(i === j ? `${a[i]}` : `${a[i]}-${a[j]}`);
      i = j;
    }
    st.range = a.length ? 'some' : 'all';
    st.rangeText = parts.join(', ');
    drawOpts();
    markSel();
  }
  function markSel() {
    const s2 = new Set(st.mode === 'pages' ? selPages() : []);
    grid.querySelectorAll('.card').forEach(c => c.classList.toggle('sel', s2.has(+c.dataset.p)));
  }
  drawModes();
  drawOpts();
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar' },
        h(
          'div',
          { class: 'tb-title' },
          many
            ? `${plural(docs.length, 'file', 'file')} · ${plural(pagesTotal, 'pagina', 'pagine')}`
            : `${docs[0].name} · ${plural(docs[0].numPages, 'pagina', 'pagine')}`,
        ),
      ),
      grid,
    ),
    [sec('Cosa vuoi ottenere', modeBox), opts],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('image', 18), 'Estrai')],
  );

  async function run() {
    await withBusy(
      st.mode === 'pages' ? 'Pagine in immagini…' : 'Estrazione…',
      async () => {
        const outs = [];
        let skippedAll = 0;
        const pad = (n, N) => String(n).padStart(String(N).length, '0');
        for (const [di, d] of docs.entries()) {
          Busy.check();
          if (st.mode === 'pages') {
            let pages = Array.from({ length: d.numPages }, (_, i) => i + 1);
            if (!many && st.range === 'some') pages = [...new Set(parseRanges(st.rangeText, d.numPages).flat())].sort((a, b) => a - b);
            if (st.fmt === 'tif') await librerie('utif');
            if (!pages.length) throw new Error('Nessuna pagina scelta.');
            let done = 0;
            // quante pagine insieme: dipende da quanto sono grandi (a 600 dpi una pagina A4 occupa ~140 MB)
            const v1 = (await d.pdfjs.getPage(pages[0])).getViewport({ scale: 1 }),
              px = v1.width * v1.height * (st.dpi / 72) ** 2;
            const k = Math.max(1, Math.min(parallelSlots(pages.length), Math.floor(240e6 / px)));
            const res = await inParallel(pages, k, async p => {
              Busy.check();
              const r = await renderPageCanvas(d.pdfjs, p, st.dpi, { gray: st.gray, maxPixels: 80e6, big: true });
              let bytes;
              if (st.fmt === 'tif') {
                const cx = r.canvas.getContext('2d'),
                  id = cx.getImageData(0, 0, r.canvas.width, r.canvas.height);
                bytes = new Uint8Array(UTIF.encodeImage(id.data, r.canvas.width, r.canvas.height, { t282: [st.dpi], t283: [st.dpi], t296: [2] }));
              } else {
                bytes = await canvasToBytes(r.canvas, FMT[st.fmt][1], st.q);
                if (st.fmt === 'webp' && !(bytes[8] === 0x57 && bytes[9] === 0x45))
                  throw new Error('Questo browser non sa creare immagini WebP: scegli JPG o PNG.');
              }
              const w = r.canvas.width,
                hh = r.canvas.height;
              r.canvas.width = r.canvas.height = 0;
              done++;
              Busy.set((di + done / pages.length) / docs.length, `${d.name}: ${done} di ${plural(pages.length, 'pagina', 'pagine')}`);
              return { name: `${d.base}-pagina-${pad(p, d.numPages)}.${st.fmt}`, bytes, type: FMT[st.fmt][1], info: `${w} × ${hh} px` };
            });
            outs.push(...res);
          } else if (st.mode === 'images') {
            Busy.set(di / docs.length, `${d.name}: ricerca delle immagini…`);
            let skipped = 0;
            let imgs = await PdfExtract.images(d.bytes, {
              minSize: st.small ? 1 : 24,
              onProgress: f => Busy.set((di + f) / docs.length, `${d.name}: estrazione delle immagini…`),
            });
            // fax e JBIG2: dalla pagina disegnata
            const unsup = imgs.filter(x => x.unsupported);
            imgs = imgs.filter(x => !x.unsupported);
            // ognuna dalla prima pagina in cui compare, riconosciuta dalle dimensioni
            const byPage = new Map();
            for (const u of unsup) {
              const p = u.pages[0];
              if (!byPage.has(p)) byPage.set(p, []);
              byPage.get(p).push(u);
            }
            for (const [p, list] of byPage) {
              const got = await PdfExtract.imagesViaRender(d.pdfjs, p).catch(() => []);
              for (const u of list) {
                const k = got.findIndex(g => g.w === u.w && g.h === u.h);
                if (k >= 0) imgs.push({ ...got.splice(k, 1)[0], pages: u.pages });
                else skipped++;
              }
            }
            skippedAll += skipped;
            imgs.sort((a, b) => a.pages[0] - b.pages[0]);
            imgs.forEach((x, i) =>
              outs.push({
                name: `${d.base}-immagine-${pad(i + 1, imgs.length)}.${x.ext}`,
                bytes: x.bytes,
                type: x.type,
                info: `${x.w} × ${x.h} px · pag. ${x.pages.slice(0, 5).join(', ')}${x.pages.length > 5 ? '…' : ''}${x.orig ? ' · originale' : ''}`,
              }),
            );
          } else if (st.mode === 'text') {
            Busy.set(di / docs.length, d.name);
            const t = await PdfExtract.text(d.pdfjs, d.numPages);
            outs.push({
              name: `${d.base}.txt`,
              bytes: new TextEncoder().encode(t),
              type: 'text/plain;charset=utf-8',
              info: `${t.replace(/\s/g, '').length.toLocaleString('it-IT')} caratteri`,
            });
          } else {
            for (const a of await PdfExtract.attachments(d.pdfjs))
              outs.push({ name: a.name, bytes: a.bytes, type: 'application/octet-stream', info: many ? 'da ' + d.name : 'allegato' });
          }
        }
        if (!outs.length)
          throw new Error(
            st.mode === 'images' ? 'Nessuna immagine trovata nel PDF.' : st.mode === 'attach' ? 'Il PDF non contiene allegati.' : 'Niente da estrarre.',
          );
        uniqueNames(outs.map(o => o.name)).forEach((n, i) => (outs[i].name = n));
        const note =
          st.mode === 'images'
            ? [
                `Le foto JPEG sono i file originali, identici a quelli inseriti nel PDF; le altre immagini sono in PNG, senza perdita.`,
                skippedAll
                  ? `${plural(skippedAll, 'immagine', 'immagini')} in un formato non leggibile non ${skippedAll === 1 ? 'è stata estratta' : 'sono state estratte'}: usa la modalità «Pagine».`
                  : '',
              ]
                .filter(Boolean)
                .join(' ')
            : undefined;
        showResult(outs, {
          note,
          title: st.mode === 'pages' ? (outs.length === 1 ? 'Immagine pronta' : `${outs.length} immagini pronte`) : 'Estrazione completata',
          zipName:
            (many
              ? 'estrazione'
              : docs[0].base +
                (st.mode === 'pages' ? '-immagini' : st.mode === 'images' ? '-immagini-contenute' : st.mode === 'text' ? '-testo' : '-allegati')) + '.zip',
        });
      },
      { job: true },
    );
  }
}
