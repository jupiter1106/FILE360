import { Scelte, openPdf, parallelSlots, parseRanges, sec, tick, workspace } from './attrezzi-pdf.js';
import { checkbox, clamp, closeAllModals, fmtSize, isImage, plural, seg, showResult, stripExt } from './avvio.js';
import { BilancioKit } from './bilancio-kit.js';
import { DocxOut } from './docx-out.js';
import { Errors } from './errori.js';
import { correggiFoglio, dubbiDellaPagina, dubbiNelFoglio } from './excel-dubbi.js';
import { ExcelKit, XlsxOut } from './excel.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { imagesToPdfFile } from './immagini.js';
import { Busy, Jobs, withBusy } from './lavori.js';
import { disponibile } from './librerie.js';
import { Brand } from './marchio.js';
import { onLeave } from './navigazione.js';
import { OCR_STATUS, SharedRead, makeOcrWorker, ocrRecognizePage, ocrTableCells, pageHasText } from './ocr-motore.js';
import { openOcrReview, pageMixed, richiamoRevisione } from './ocr-revisione.js';
import { batchMain, batchNote, batchOpenPdfs, batchPool, batchRow, batchSlots, batchThumb, uniqueNames } from './ocr-strumento.js';
import { ricorda } from './scelte-ricordate.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-pdf-in-excel.css';
aggiungiStile(STILE_DEL_MODULO, 'app-pdf-in-excel');
/* Strumento PDF in Excel */
/* ----------------------------- interfaccia ------------------------------ */
// motore: legge le pagine (testo o OCR) e prepara i fogli; usato sia per un file sia per tanti
export function excelEngine(doc, { getWorker, status = () => {}, parallel = 1 }) {
  const N = doc.numPages;
  const layouts = new Map(),
    kinds = new Array(N).fill(null);
  const isScan = async p => {
    if (kinds[p - 1]) return kinds[p - 1] === 'scan';
    // le scansioni con testo aggiunto dopo si leggono con l'OCR (legge anche il testo aggiunto)
    const has = (await pageHasText(doc.pdfjs, p)) && !(await pageMixed(doc, p, { estesa: true }));
    kinds[p - 1] = has ? 'text' : 'scan';
    return !has;
  };
  // una pagina si legge una volta sola, anche se la chiedono insieme l'anteprima, la lettura anticipata e la conversione
  const inflight = new Map();
  function layoutOf(p, opts = {}) {
    if (layouts.has(p)) return Promise.resolve(layouts.get(p));
    if (inflight.has(p)) return inflight.get(p).then(L => L || (opts.ocr === false ? null : layoutOf(p, opts)));
    const pr = layoutOfRaw(p, opts);
    if (opts.ocr === false) return pr;
    inflight.set(p, pr);
    pr.finally(() => inflight.delete(p)).catch(() => {});
    return pr;
  }
  async function layoutOfRaw(p, { ocr = true, slot = 0 } = {}) {
    if (layouts.has(p)) return layouts.get(p);
    let L;
    if (await isScan(p)) {
      if (!ocr) return null;
      const w = await getWorker(slot);
      const { data, prep, r, orient } = await ocrRecognizePage(w, doc.pdfjs, p, {
        dpi: 300,
        auto: true,
        fix: true,
        langs: new Set(['ita']),
        onPhase: () => {},
      });
      // la pagina preparata in RGBA (grigio: R = G = B), senza passare da un canvas
      const rgba = new Uint8ClampedArray(prep.img.w * prep.img.h * 4);
      for (let i = 0, j = 0; j < prep.img.g.length; i += 4, j++) {
        const v = prep.img.g[j];
        rgba[i] = rgba[i + 1] = rgba[i + 2] = v;
        rgba[i + 3] = 255;
      }
      const lay = DocxOut.fromOcr(data, prep.img, r.scale, rgba, { images: false });
      // tabelle con la griglia: ogni cella si rilegge da sola, così il suo testo resta unito e preciso
      const sc = r.scale,
        pt = v => v / sc;
      const rk = await SharedRead.key(doc.pdfjs, p, { dpi: 300, auto: true, fix: true, langs: new Set(['ita']) }).catch(() => null);
      const T = await SharedRead.memo(rk, 'cells', () =>
        ocrTableCells(w, prep, sc, {
          pageWords: data.words || [],
          onCell: (k, n) => status(`Pagina ${p} — lettura delle celle della tabella (${k + 1} di ${n})`),
        }),
      );
      const lsize = l => {
        const lt = l.text,
          hh = (l.bbox.y1 - l.bbox.y0) / sc;
        const desc = /[gjpqyQ,;()]/.test(lt),
          asc = /[A-Z0-9bdfhklt'"()]/.test(lt);
        return clamp(hh / (desc ? (asc ? 0.93 : 0.73) : asc ? 0.72 : 0.52), 4, 40);
      };
      // tabella storta nella scansione: le posizioni del testo si riportano nel rettangolo di riferimento delle celle
      const straight = (t, b) => {
        const k = t.skew;
        if (!k) return b;
        const cx = (b.x0 + b.x1) / 2,
          cy = (b.y0 + b.y1) / 2,
          dx = -k.v * (cy - k.cy),
          dy = -k.h * (cx - k.cx);
        return { x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy };
      };
      const box = (t, b) => {
        const q = straight(t, b);
        return { x0: pt(q.x0), x1: pt(q.x1), y0: pt(q.y0), y1: pt(q.y1) };
      };
      const tables = T.map(t => ({
        xs: t.xs.map(pt),
        ys: t.ys.map(pt),
        x0: pt(t.x0),
        x1: pt(t.x1),
        y0: pt(t.y0),
        y1: pt(t.y1),
        R: t.R,
        C: t.C,
        border: t.border,
        cells: t.cells.map(c => ({
          r0: c.r0,
          r1: c.r1,
          c0: c.c0,
          c1: c.c1,
          x0: pt(c.x0),
          x1: pt(c.x1),
          y0: pt(c.y0),
          y1: pt(c.y1),
          bt: c.bt,
          bb: c.bb,
          bl: c.bl,
          br: c.br,
          cut: c.cut,
          marks: c.marks && c.marks.map(m => box(t, m)),
          lines: (c.lines || []).map(l => {
            const size = l.mark ? null : lsize(l);
            return {
              text: l.text,
              size,
              words: l.words.map(w => ({ t: w.t, ...box(t, w), size, mark: w.mark, px: { x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 } })),
            };
          }),
        })),
      }));
      // testo fuori dalle tabelle: dalla lettura della pagina intera
      const inTab = l =>
        tables.some(t => (l.x0 + l.x1) / 2 > t.x0 && (l.x0 + l.x1) / 2 < t.x1 && (l.top + l.bottom) / 2 > t.y0 && (l.top + l.bottom) / 2 < t.y1);
      L = {
        lines: lay.lines.filter(l => !inTab(l)),
        tables: tables.length ? tables : lay.tables,
        scale: sc,
        ocr: true,
        w: prep.img.w / sc,
        h: prep.img.h / sc,
        dubbi: dubbiDellaPagina(T, data.lines || [], p),
        foto: { orient, data: { warp: data.warp } }, // per ridisegnare la pagina in «Rivedi» senza rileggerla
      };
      if (r.canvas) r.canvas.width = r.canvas.height = 0;
      prep.release?.();
    } else {
      const lay = await DocxOut.fromPdfPage(doc.pdfjs, p, { images: false });
      L = { lines: lay.lines, tables: lay.tables, w: lay.w, h: lay.h };
    }
    layouts.set(p, L);
    return L;
  }
  const optsOf = (st, locale) => ({ loc: locale || 'it', merge: st.merge, content: st.content, types: st.types, oneLine: st.oneLine });
  // tabella con la griglia: foglio che la riproduce (misure, bordi, celle unite); altrimenti colonne dall'allineamento del testo
  const gridOf = (L, st, locale) => (st.geo && ExcelKit.geoSheet(L, optsOf(st, locale))) || ExcelKit.pageGrid(L, optsOf(st, locale));
  // il file Excel delle pagine scelte
  async function build(pages, st, progress = () => {}) {
    // le pagine scansionate si leggono in parallelo (un motore OCR per gruppo), le altre sono immediate
    let next = 0,
      done = 0;
    const slot = async k => {
      for (;;) {
        Busy.check();
        const i = next++;
        if (i >= pages.length) return;
        const p = pages[i];
        progress(done / pages.length, `Pagina ${p} di ${N}${(await isScan(p)) && !layouts.has(p) ? ' — riconoscimento del testo (OCR)' : ''}`);
        await layoutOf(p, { slot: k });
        done++;
        await tick();
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel, pages.length)) }, (_, k) => slot(k)));
    const locale = ExcelKit.detectLocale(pages.flatMap(p => ExcelKit.texts(layouts.get(p))));
    const grids = pages.map(p => ({ p, g: gridOf(layouts.get(p), st, locale) }));
    const nTables = grids.reduce((n, x) => n + x.g.nTables, 0);
    const brandRows = rows => rows.map(r => r.map(c => (c ? { font: 'Instrument Sans', ...c } : c)));
    const sheetOf = (name, g) =>
      g.geo
        ? {
            name,
            rows: g.rows,
            merges: g.merges,
            widths: g.widths,
            heights: g.heights,
            landscape: g.landscape,
            fit: true,
            margins: 0.3,
            paper: 9,
            tabColor: Brand.C.ink2,
          }
        : { name, rows: brandRows(g.rows), merges: g.merges, tabColor: Brand.C.ink2 };
    let sheets;
    if (st.sheets === 'one' && pages.length > 1) {
      const allGeo = grids.every(x => x.g.geo);
      const cg = allGeo ? ExcelKit.concatGeo(grids.map(x => x.g)) : null;
      sheets = cg
        ? [sheetOf(doc.base.slice(0, 31) || 'Foglio 1', cg)]
        : allGeo
          ? grids.map(x => sheetOf(`Pagina ${x.p}`, x.g)) // tabelle diverse tra le pagine: un foglio ciascuna, per non deformarle
          : [
              (c => ({ name: doc.base.slice(0, 31) || 'Foglio 1', ...c, rows: brandRows(c.rows), tabColor: Brand.C.ink2 }))(
                ExcelKit.concat(grids.map(x => x.g)),
              ),
            ];
    } else sheets = grids.map(x => sheetOf(pages.length === 1 ? doc.base.slice(0, 31) || 'Foglio 1' : `Pagina ${x.p}`, x.g));
    // tutte le tabelle del documento in un foglio solo, in testa: una tabella che continua su più pagine diventa una tabella
    // (intestazione una volta sola, niente righe vuote in mezzo); i fogli pagina per pagina restano dopo, con tutto il resto
    if (st.content === 'all' && nTables && pages.length > 1) {
      try {
        const tg = pages
          .map(p => gridOf(layouts.get(p), { ...st, content: 'tables', geo: false }, locale))
          .filter(g => g.nTables && g.rows.some(r => r.some(Boolean)));
        if (tg.length) {
          // solo righe di tabella: almeno due celle, nessuna frase lunga (quella è testo), in sequenze di almeno due righe
          const prose = c => c && c.t === 's' && (String(c.v).length > 40 || String(c.v).trim().split(/\s+/).length >= 6);
          const rowOk = r => r.filter(Boolean).length >= 2 && !r.some(prose);
          const onlyTables = rows => {
            const out = [];
            let run = [];
            const flush = () => {
              if (run.length >= 2) out.push(...run);
              run = [];
            };
            for (const r of rows) {
              if (rowOk(r)) run.push(r);
              else flush();
            }
            flush();
            return out;
          };
          const c = ExcelKit.concat(
            tg.map(g => ({ ...g, geo: false, merges: [], rows: onlyTables(g.rows.filter(r => r.some(Boolean))) })).filter(g => g.rows.length),
          );
          const filled = r => (r || []).filter(Boolean).length;
          for (let i = c.rows.length - 2; i > 0; i--)
            if (!filled(c.rows[i]) && filled(c.rows[i - 1]) && filled(c.rows[i - 1]) === filled(c.rows[i + 1])) {
              c.rows.splice(i, 1);
              c.merges = (c.merges || []).map(m => (m[0] > i ? [m[0] - 1, m[1], m[2] - 1, m[3]] : m));
            }
          sheets = [sheetOf('Tabelle', { ...c, geo: false }), ...sheets];
        }
      } catch (e) {
        console.warn('foglio delle tabelle', e);
      }
    }
    // bilancio: primo foglio con voce | esercizio | esercizio precedente
    let bil = null;
    if (st.bilancio) {
      try {
        bil = BilancioKit.fromLayouts(
          pages.map(p => layouts.get(p)),
          { loc: locale },
        );
      } catch (e) {
        console.warn('bilancio', e);
      }
    }
    if (bil) sheets = [BilancioKit.sheet(bil), ...sheets];
    progress(1, 'Creazione del file Excel…');
    const bytes = await XlsxOut.build(sheets, { title: doc.base });
    const ocrN = pages.filter(p => layouts.get(p)?.ocr).length;
    const dubbi = pages.flatMap(p => dubbiNelFoglio(layouts.get(p), st.content === 'tables'));
    return { bytes, sheets, nTables, bil, locale, ocrN, dubbi };
  }
  return { N, layouts, kinds, isScan, layoutOf, gridOf, build };
}

const excelInfo = r =>
  `${plural(r.sheets.length, 'foglio', 'fogli')} · ${r.nTables ? plural(r.nTables, 'tabella', 'tabelle') : 'nessuna tabella riconosciuta'}${r.bil ? ' · bilancio riconosciuto' : ''}${r.ocrN ? ` · ${plural(r.ocrN, 'pagina letta', 'pagine lette')} con l’OCR` : ''}${r.dubbi.length ? ` · ${plural(r.dubbi.length, 'numero', 'numeri')} da controllare` : ''}`;

const DA_RICORDARE_XLS = ['sheets', 'content', 'merge', 'types', 'geo', 'oneLine', 'bilancio'];
export async function startExcel(stage, files) {
  if (files.length > 1) return startExcelMany(stage, files);
  let file = files[0];
  if (isImage(file)) file = await withBusy('Preparazione dell’immagine…', () => imagesToPdfFile([file], stripExt(file.name) + '.pdf'));
  const doc = await withBusy('Apertura del documento…', () => openPdf(file));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const st = {
    sheets: 'page',
    content: 'all',
    merge: true,
    types: true,
    geo: true,
    oneLine: false,
    bilancio: true,
    range: Scelte.prendi(N) ? 'some' : 'all',
    rangeText: Scelte.testo(N) || `1-${N}`,
  };
  ricorda('excel', st, DA_RICORDARE_XLS);
  let locale = null;
  // un motore OCR per gruppo di pagine (creati solo se servono, chiusi uscendo)
  const workers = [];
  onLeave(() => {
    workers.forEach(w => w.then(x => x.terminate()).catch(() => {}));
  });
  const ocrWorker = (k = 0) => {
    if (!workers[k]) {
      workers[k] = makeOcrWorker(new Set(['ita']), 300).then(w => {
        w._box.log = m => {
          if (OCR_STATUS[m.status]) Busy.set(null, OCR_STATUS[m.status]);
        };
        return w;
      });
      workers[k].catch(() => {
        workers[k] = null;
      });
    }
    return workers[k];
  };
  const eng = excelEngine(doc, { getWorker: ocrWorker, status: t => Busy.set(null, t), parallel: batchSlots(N) });
  const { layouts, kinds, isScan, layoutOf } = eng;
  const gridOf = L => eng.gridOf(L, st, locale);

  // anteprima: la pagina a sinistra (con le tabelle trovate evidenziate), il foglio a destra
  const prev = h('div', { class: 'xl-sheet', tabindex: '0', role: 'region', 'aria-label': 'Anteprima del foglio (si scorre con le frecce)' });
  const prevHead = h('div', { class: 'xl-head' });
  let shown = 0,
    curGrid = null;
  const viewer = new Viewer(doc, {
    fit: 'width',
    onOverlay: (i, ov, k) => {
      ov.replaceChildren();
      if (!curGrid || shown !== i + 1) return;
      // le coordinate delle forme sono in punti dall'alto della pagina
      for (const s of curGrid.shapes) {
        ov.append(
          h(
            'div',
            {
              class: 'xl-shape',
              style: { left: s.x0 * k - 3 + 'px', top: s.y0 * k - 3 + 'px', width: (s.x1 - s.x0) * k + 6 + 'px', height: (s.y1 - s.y0) * k + 6 + 'px' },
            },
            ...s.cols.map(x => h('div', { class: 'xl-colline', style: { left: (x - s.x0) * k + 3 + 'px' } })),
          ),
        );
      }
    },
    onChange: p => showPreview(p),
  });
  onLeave(() => viewer.destroy());
  const fmtCell = c => {
    if (!c) return '';
    if (c.t === 'd') {
      const d = new Date(Date.UTC(1899, 11, 30) + c.v * 86400000);
      return d.toISOString().slice(0, 10).split('-').reverse().join('/');
    }
    if (c.t === 'n') {
      const pct = /%/.test(c.fmt || '');
      const dec = ((c.fmt || '').match(/\.(0+)/) || ['', ''])[1].length;
      return (
        (pct ? c.v * 100 : c.v).toLocaleString('it-IT', {
          minimumFractionDigits: dec,
          maximumFractionDigits: c.fmt ? dec : 10,
          useGrouping: /#,##0/.test(c.fmt || ''),
        }) + (pct ? '%' : '')
      );
    }
    return String(c.v);
  };
  function renderSheet(g) {
    const nC = Math.max(1, g.widths ? g.widths.length : 0, ...g.rows.map(r => r.length));
    if (g.geo) return renderGeo(g, nC);
    const covered = new Set(),
      span = new Map();
    for (const [r0, c0, r1, c1] of g.merges) {
      span.set(`${r0},${c0}`, [r1 - r0 + 1, c1 - c0 + 1]);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) covered.add(`${r},${c}`);
    }
    const MAXR = 400;
    const tb = h(
      'table',
      { class: 'xl-grid' },
      h('thead', {}, h('tr', {}, h('th', { class: 'xl-rn' }), ...Array.from({ length: nC }, (_, c) => h('th', {}, XlsxOut.colName(c))))),
      h(
        'tbody',
        {},
        ...g.rows.slice(0, MAXR).map((r, ri) =>
          h(
            'tr',
            {},
            h('th', { class: 'xl-rn' }, String(ri + 1)),
            ...Array.from({ length: nC }, (_, c) => {
              if (covered.has(`${ri},${c}`)) return null;
              const filled = r.filter(y => y && y.v !== '').length;
              if (filled <= 1 && c > 0 && !r[c] && r.slice(0, c).some(Boolean)) return null; // il testo scorre a destra, come in Excel
              const x = r[c];
              const sp = span.get(`${ri},${c}`) || (filled === 1 && x?.t === 's' && c === r.findIndex(Boolean) ? [1, nC - c] : null);
              return h(
                'td',
                {
                  class: [x?.t === 'n' || x?.t === 'd' ? 'num' : '', x?.bold ? 'b' : '', x?.italic ? 'i' : ''].join(' '),
                  ...(sp ? { rowSpan: sp[0], colSpan: sp[1] } : {}),
                  title: x?.f ? '=' + x.f : x?.shown && x.shown !== fmtCell(x) ? 'Nel PDF: ' + x.shown : '',
                  style: {
                    paddingLeft: x?.indent ? 6 + x.indent * 12 + 'px' : '',
                    background: x?.fill || '',
                    color: x?.color && x.fill ? x.color : '',
                    borderTop: x?.border?.t ? '1px solid #555' : '',
                    textAlign: x?.align || '',
                  },
                },
                fmtCell(x),
              );
            }).filter(Boolean),
          ),
        ),
      ),
    );
    return [
      tb,
      g.rows.length > MAXR
        ? h(
            'div',
            { class: 'muted small', style: { padding: '8px' } },
            `Anteprima limitata alle prime ${MAXR} righe: nel file ci sono tutte (${g.rows.length}).`,
          )
        : null,
    ];
  }
  // anteprima fedele: larghezze, altezze, bordi, allineamenti e dimensione del testo come nel file Excel
  function renderGeo(g, nC) {
    const covered = new Set(),
      span = new Map();
    for (const [r0, c0, r1, c1] of g.merges) {
      span.set(`${r0},${c0}`, [r1 - r0 + 1, c1 - c0 + 1]);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) covered.add(`${r},${c}`);
    }
    const px = w => Math.round(w * 7 + 5),
      ptpx = v => (v * 96) / 72;
    const k = 1;
    const bd = s => (s === 'medium' ? '2px solid #111' : s ? '1px solid #222' : '1px solid transparent');
    const MAXR = 400;
    const tb = h(
      'table',
      { class: 'xl-grid geo' },
      h('colgroup', {}, h('col', { style: { width: '34px' } }), ...g.widths.map(w => h('col', { style: { width: px(w) * k + 'px' } }))),
      h('thead', {}, h('tr', {}, h('th', { class: 'xl-rn' }), ...Array.from({ length: nC }, (_, c) => h('th', {}, XlsxOut.colName(c))))),
      h(
        'tbody',
        {},
        ...g.rows.slice(0, MAXR).map((r, ri) =>
          h(
            'tr',
            { style: { height: ptpx(g.heights[ri] || 15) * k + 'px' } },
            h('th', { class: 'xl-rn' }, String(ri + 1)),
            ...Array.from({ length: nC }, (_, c) => {
              if (covered.has(`${ri},${c}`)) return null;
              const x = r[c],
                sp = span.get(`${ri},${c}`);
              const b = x?.border || {};
              const freeText = x && !x.border && x.t === 's';
              return h(
                'td',
                {
                  class: (x?.bold ? 'b ' : '') + (freeText ? 'ov' : ''),
                  ...(sp ? { rowSpan: sp[0], colSpan: sp[1] } : {}),
                  title: x?.shown && x.shown !== fmtCell(x) ? 'Nel PDF: ' + x.shown : '',
                  style: {
                    borderTop: bd(b.t),
                    borderBottom: bd(b.b),
                    borderLeft: bd(b.l),
                    borderRight: bd(b.r),
                    textAlign: x?.align || (x?.t === 'n' || x?.t === 'd' ? 'right' : 'left'),
                    verticalAlign: x?.valign === 'center' ? 'middle' : x?.valign || 'top',
                    fontSize: ptpx(x?.size || 11) * k + 'px',
                    fontFamily: x?.font === 'Arial' ? 'Arial, Helvetica, sans-serif' : '',
                    whiteSpace: x?.wrap ? 'pre-wrap' : 'pre',
                    maxWidth: freeText ? 'none' : '',
                  },
                },
                fmtCell(x),
              );
            }).filter(Boolean),
          ),
        ),
      ),
    );
    return [tb, g.rows.length > MAXR ? h('div', { class: 'muted small', style: { padding: '8px' } }, `Anteprima limitata alle prime ${MAXR} righe.`) : null];
  }
  // guardando il foglio a tutta larghezza (linguette, più sotto) le pagine si cambiano da qui: quelle del visore sono dall'altra parte
  const vai = () =>
    N < 2
      ? ''
      : h(
          'span',
          { class: 'xl-vai' },
          [
            ['left', 'Pagina precedente', -1],
            ['right', 'Pagina successiva', 1],
          ].map(([icona, nome, d]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'icon-btn sm',
                'aria-label': nome,
                title: nome,
                disabled: shown + d < 1 || shown + d > N,
                onclick: () => viewer.go(shown + d),
              },
              ic(icona, 16),
            ),
          ),
        );
  async function showPreview(p) {
    shown = p;
    let L = layouts.get(p);
    if (!L) {
      if (await isScan(p)) {
        curGrid = null;
        viewer.refresh();
        prevHead.replaceChildren(h('b', {}, `Pagina ${p}`), h('span', { class: 'muted small' }, ' · scansione'), vai());
        prev.replaceChildren(
          h(
            'div',
            { class: 'xl-empty' },
            h('p', {}, 'Questa pagina è un’immagine (scansione): il testo verrà riconosciuto con l’OCR durante la conversione.'),
            h(
              'button',
              {
                class: 'btn',
                onclick: async () => {
                  await withBusy(`Riconoscimento della pagina ${p}…`, () => layoutOf(p));
                  showPreview(p);
                },
              },
              ic('ocr', 16),
              'Riconosci ora questa pagina',
            ),
          ),
        );
        return;
      }
      prev.replaceChildren(h('div', { class: 'xl-empty muted' }, 'Analisi della pagina…'));
      L = await layoutOf(p, { ocr: false });
      if (shown !== p) return;
    }
    if (!locale) locale = ExcelKit.detectLocale(ExcelKit.texts(L));
    curGrid = gridOf(L);
    viewer.refresh();
    prevHead.replaceChildren(
      h('b', {}, `Pagina ${p}`),
      h(
        'span',
        { class: 'muted small' },
        ` · ${curGrid.nTables ? plural(curGrid.nTables, 'tabella trovata', 'tabelle trovate') : 'nessuna tabella'}${L.ocr ? ' · testo riconosciuto con OCR' : ''}`,
      ),
      vai(),
    );
    prev.replaceChildren(
      ...(curGrid.rows.length
        ? renderSheet(curGrid).filter(Boolean)
        : [h('div', { class: 'xl-empty muted' }, st.content === 'tables' ? 'In questa pagina non ci sono tabelle.' : 'Pagina senza testo.')]),
    );
  }
  const refreshAll = () => {
    if (shown) showPreview(shown);
  };
  // bilancio: foglio con voce | esercizio | esercizio precedente
  let bilModel = null;
  async function bilancioOf(pages, { ocr = true } = {}) {
    const Ls = [];
    for (const p of pages) {
      const L = ocr ? await layoutOf(p) : await layoutOf(p, { ocr: false });
      if (L) Ls.push(L);
    }
    if (!locale) locale = ExcelKit.detectLocale(Ls.flatMap(L => ExcelKit.texts(L)));
    return BilancioKit.fromLayouts(Ls, { loc: locale || 'it' });
  }
  async function showBilancio() {
    const all = Array.from({ length: N }, (_, i) => i + 1);
    const m = await withBusy('Lettura del bilancio…', async () => {
      const r = [];
      for (const p of all) if (!(await isScan(p))) r.push(p);
      return r.length ? bilancioOf(r, { ocr: false }) : null;
    });
    bilModel = m;
    guarda('foglio');
    shown = 0;
    curGrid = null;
    viewer.refresh();
    if (!m) {
      prevHead.replaceChildren(h('b', {}, 'Foglio «Bilancio»'));
      prev.replaceChildren(
        h(
          'div',
          { class: 'xl-empty' },
          h(
            'p',
            {},
            kinds.some(k => k === 'scan')
              ? 'Le pagine sono scansioni: il foglio «Bilancio» si crea durante la conversione, dopo la lettura con l’OCR.'
              : 'Non ho trovato i prospetti del bilancio (stato patrimoniale, conto economico) con gli importi in colonna.',
          ),
        ),
      );
      return;
    }
    const sh = BilancioKit.sheet(m);
    const nV = m.sections.reduce((n, s) => n + s.rows.filter(r => r.cur != null || r.prev != null).length, 0);
    prevHead.replaceChildren(
      h('b', {}, 'Foglio «Bilancio»'),
      h('span', { class: 'muted small' }, ` · ${m.sections.map(s => s.title).join(', ')} · ${plural(nV, 'voce con importi', 'voci con importi')}`),
    );
    prev.replaceChildren(...renderSheet({ rows: sh.rows, merges: [] }).filter(Boolean));
  }
  const bilBox = h(
    'div',
    { hidden: true },
    h(
      'div',
      { class: 'hint ok' },
      h('b', {}, 'È un bilancio. '),
      'Nel file Excel il primo foglio, «Bilancio», ha le voci in una colonna, l’esercizio nella successiva e l’esercizio ' +
        'precedente nell’ultima: importi come numeri, totali in grassetto, variazioni già calcolate.',
    ),
    h(
      'button',
      { class: 'btn sm', style: { marginTop: '8px' }, onclick: () => showBilancio().catch(e => Errors.show(e)) },
      ic('table', 15),
      'Vedi il foglio «Bilancio»',
    ),
  );
  (async () => {
    try {
      let txt = '';
      for (let p = 1; p <= Math.min(N, 8); p++) {
        const tc = await (await doc.pdfjs.getPage(p)).getTextContent();
        txt += tc.items.map(i => i.str).join(' ') + '\n';
      }
      if (BilancioKit.looksLike(txt)) bilBox.hidden = false;
    } catch {}
  })();
  const rangeIn = h('input', {
    class: 'input',
    value: st.rangeText,
    oninput: () => {
      st.rangeText = rangeIn.value;
    },
  });
  const rangeBox = h('div', { style: { display: st.range === 'some' ? '' : 'none', marginTop: '8px' } }, rangeIn);
  /* pagina e foglio stanno affiancati finché ognuno ha almeno 330 px; quando il posto non basta (un portatile con il menu e il
     pannello aperti) si vedono uno alla volta, a tutta larghezza, con due linguette. Sotto i 900 px di schermo restano uno
     sotto l'altro, come sempre: lì la pagina scorre. */
  const guarda = quale => {
    main.dataset.vista = quale;
    linguette.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.k === quale)));
  };
  const linguetta = (k, icona, testo) =>
    h('button', { type: 'button', role: 'tab', class: 'xl-ling', dataset: { k }, onclick: () => guarda(k) }, ic(icona, 16), testo);
  const linguette = h(
    'div',
    { class: 'xl-ling-r', role: 'tablist', 'aria-label': 'Che cosa guardare' },
    linguetta('pagina', 'file', 'Pagina del PDF'),
    linguetta('foglio', 'table', 'Foglio di Excel'),
  );
  const main = h('div', { class: 'ws-main xl-split' }, linguette, h('div', { class: 'xl-left' }, viewer.el), h('div', { class: 'xl-right' }, prevHead, prev));
  guarda('pagina');
  const posto = new ResizeObserver(([e]) => main.toggleAttribute('data-stretto', e.contentRect.width < 680 && innerWidth > 900));
  posto.observe(main);
  onLeave(() => posto.disconnect());
  workspace(
    stage,
    main,
    [
      bilBox,
      sec(
        'Fogli di Excel',
        seg(
          [
            ['page', 'Un foglio per pagina'],
            ['one', 'Tutto in un foglio'],
          ],
          st.sheets,
          v => {
            st.sheets = v;
          },
        ),
        h(
          'div',
          { class: 'muted small', style: { marginTop: '6px' } },
          'Con «Tutto in un foglio» le pagine vanno una sotto l’altra e le intestazioni di tabella ripetute a ogni pagina compaiono una volta sola: ideale per estratti conto e elenchi lunghi.',
        ),
      ),
      sec(
        'Cosa riportare',
        seg(
          [
            ['all', 'Tutta la pagina'],
            ['tables', 'Solo le tabelle'],
          ],
          st.content,
          v => {
            st.content = v;
            refreshAll();
          },
        ),
      ),
      sec(
        'Opzioni',
        checkbox(
          'Importi e date come numeri',
          st.types,
          v => {
            st.types = v;
            refreshAll();
          },
          'Così in Excel puoi sommarli e ordinarli. Il formato (1.234,56 o 1,234.56) è riconosciuto da solo; codici, CAP, partite IVA restano testo.',
        ),
        checkbox(
          'Riproduci le tabelle come nel PDF',
          st.geo,
          v => {
            st.geo = v;
            refreshAll();
          },
          'Per le tabelle con i bordi: stesse colonne, stesse larghezze e altezze, bordi, celle unite, allineamenti e dimensione del testo. Ogni cella del PDF è una cella di Excel.',
        ),
        checkbox(
          'Testo di ogni cella su una riga',
          st.oneLine,
          v => {
            st.oneLine = v;
            refreshAll();
          },
          'Toglie gli a capo dentro le celle (comodo per filtrare e ordinare); altrimenti restano come nel PDF.',
        ),
        checkbox(
          'Bilancio: foglio pronto per i calcoli',
          st.bilancio,
          v => {
            st.bilancio = v;
          },
          'Se il PDF è un bilancio (anche scansionato), il primo foglio ha voce, esercizio ed esercizio precedente in tre colonne, con la variazione calcolata.',
        ),
        checkbox(
          'Riunisci le descrizioni che vanno a capo',
          st.merge,
          v => {
            st.merge = v;
            refreshAll();
          },
          'Nelle tabelle senza bordi: la seconda riga di una descrizione lunga resta nella stessa cella, non diventa una riga a sé.',
        ),
      ),
      sec(
        'Pagine',
        seg(
          [
            ['all', 'Tutte'],
            ['some', 'Solo alcune'],
          ],
          st.range,
          v => {
            st.range = v;
            rangeBox.style.display = v === 'some' ? '' : 'none';
          },
        ),
        rangeBox,
      ),
      h(
        'div',
        { class: 'hint' },
        'Sulla pagina sono evidenziate le tabelle trovate, con le divisioni tra le colonne; accanto vedi il foglio come sarà in Excel. Le pagine scansionate vengono lette con l’OCR.',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: () => run() }, ic('table', 18), 'Converti in Excel')],
  );
  requestAnimationFrame(() => viewer.render());

  /* lettura anticipata delle pagine scansionate: mentre si guarda l'anteprima e si scelgono le opzioni (che non cambiano
     la lettura), le scansioni si leggono già; la conversione poi le trova pronte. Motori a parte (indici 100+), un
     processore lasciato libero, pausa durante gli altri lavori. */
  const specEl = h('div', { class: 'spec-note', hidden: true });
  {
    const run0 = stage.querySelector('.side-foot .btn-run');
    if (run0) run0.before(specEl);
  }
  let specAlive = true;
  onLeave(() => {
    specAlive = false;
  });
  if (disponibile('tesseract') && (!IS_TOUCH || (navigator.deviceMemory || 0) >= 6))
    setTimeout(async () => {
      const scans = [];
      for (let p = 1; p <= N && specAlive; p++) if (await isScan(p)) scans.push(p);
      if (!scans.length || !specAlive) return;
      const draw = () => {
        const ready = scans.filter(p => layouts.has(p)).length,
          all = ready >= scans.length;
        specEl.hidden = false;
        specEl.className = 'spec-note' + (all ? ' ok' : '');
        specEl.dataset.breve = all ? 'già lette' : `lette ${ready}/${scans.length}`;
        specEl.replaceChildren(
          all ? ic('check', 14, 2.6) : h('span', { class: 'jp-spin' }),
          h(
            'span',
            {},
            all
              ? `Scansioni già lette in anticipo (${scans.length}): la conversione sarà quasi immediata.`
              : `Lettura anticipata delle scansioni: ${ready} di ${scans.length} pronte`,
          ),
        );
      };
      draw();
      let next = 0;
      const slot = async k => {
        for (;;) {
          while (specAlive && typeof Jobs !== 'undefined' && Jobs.running) await new Promise(r => setTimeout(r, 700));
          if (!specAlive) return;
          const i = next++;
          if (i >= scans.length) return;
          try {
            await layoutOf(scans[i], { slot: 100 + k });
          } catch (e) {
            if (!e?.cancel) console.warn('lettura anticipata', e);
          }
          if (specAlive) {
            draw();
            if (shown === scans[i]) showPreview(shown);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(Math.max(1, parallelSlots() - 1), scans.length) }, (_, k) => slot(k)));
      // i motori della lettura anticipata si chiudono (la conversione usa i suoi)
      for (let k = 100; k < workers.length; k++)
        if (workers[k]) {
          workers[k].then(x => x.terminate()).catch(() => {});
          workers[k] = null;
        }
    }, 900);

  async function run(corrette = 0) {
    let pages;
    try {
      pages = st.range === 'all' ? Array.from({ length: N }, (_, i) => i + 1) : [...new Set(parseRanges(st.rangeText, N).flat())].sort((a, b) => a - b);
    } catch (e) {
      return Errors.show(e);
    }
    await withBusy(
      'Conversione in Excel…',
      async () => {
        const R = await eng.build(pages, st, (f, t) => Busy.set(f, t));
        const { bytes, bil, ocrN, dubbi } = R;
        // i numeri letti con poca sicurezza: la correzione va nella cella e il file si rifà senza rileggere le pagine
        const rivedi = () =>
          openOcrReview({
            doc,
            st: { quality: 'acc', auto: true },
            cache: { take: async p => ({ prep: { img: null }, ...layouts.get(p).foto }) },
            items: dubbi,
            onApply: fx => {
              closeAllModals();
              run(corrette + pages.reduce((n, p) => n + correggiFoglio(layouts.get(p), fx), 0));
            },
          });
        locale = R.locale;
        setTimeout(refreshAll, 0); // l'anteprima mostra ora le pagine lette
        showResult(
          [
            {
              name: `${doc.base}.xlsx`,
              bytes,
              type: XlsxOut.MIME,
              info: `${plural(R.sheets.length, 'foglio', 'fogli')} · ${R.nTables ? plural(R.nTables, 'tabella', 'tabelle') : 'nessuna tabella riconosciuta'}`,
            },
          ],
          {
            title: 'Conversione in Excel completata',
            primary: 0,
            note:
              [
                bil
                  ? `Bilancio riconosciuto: il foglio «Bilancio» ha ${bil.sections.map(x => x.title.toLowerCase()).join(', ')} con ${bil.cols.join(' e ')} affiancati, pronti per i calcoli.`
                  : '',
                locale === 'en' ? 'Numeri nel formato inglese (1,234.56): convertiti in valori.' : '',
                ocrN ? `${plural(ocrN, 'pagina scansionata letta', 'pagine scansionate lette')} con l’OCR: controlla gli importi.` : '',
                corrette ? `${plural(corrette, 'correzione tua applicata', 'correzioni tue applicate')}.` : '',
              ]
                .filter(Boolean)
                .join(' ') || null,
            extra: dubbi.length ? richiamoRevisione(dubbi, rivedi) : null,
          },
        );
      },
      { cancellable: true },
    );
  }
}

/* più PDF insieme: un file Excel per ciascuno */
async function startExcelMany(stage, files) {
  const docs = await batchOpenPdfs(files);
  if (docs.length === 1) return startExcel(stage, [docs[0].file]);
  const st = { sheets: 'page', content: 'all', merge: true, types: true, geo: true, oneLine: false, bilancio: true };
  ricorda('excel', st, DA_RICORDARE_XLS);
  const rows = docs.map(d => batchRow(d.name, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`, batchThumb(d)));
  const totalPages = docs.reduce((t, d) => t + d.numPages, 0);
  workspace(
    stage,
    batchMain(rows, `${plural(docs.length, 'file', 'file')} · ${plural(totalPages, 'pagina', 'pagine')} in totale`),
    [
      h(
        'div',
        { class: 'hint ok' },
        'Ogni PDF diventa un file Excel separato, con lo stesso nome: li scarichi uno per uno o tutti insieme in uno ZIP. Le pagine scansionate vengono lette con l’OCR.',
      ),
      sec(
        'Fogli di Excel',
        seg(
          [
            ['page', 'Un foglio per pagina'],
            ['one', 'Tutto in un foglio'],
          ],
          st.sheets,
          v => {
            st.sheets = v;
          },
        ),
        h(
          'div',
          { class: 'muted small', style: { marginTop: '6px' } },
          'Con «Tutto in un foglio» le pagine di ogni file vanno una sotto l’altra: ideale per estratti conto e elenchi lunghi.',
        ),
      ),
      sec(
        'Cosa riportare',
        seg(
          [
            ['all', 'Tutta la pagina'],
            ['tables', 'Solo le tabelle'],
          ],
          st.content,
          v => {
            st.content = v;
          },
        ),
      ),
      sec(
        'Opzioni',
        checkbox(
          'Importi e date come numeri',
          st.types,
          v => {
            st.types = v;
          },
          'Così in Excel puoi sommarli e ordinarli.',
        ),
        checkbox(
          'Riproduci le tabelle come nel PDF',
          st.geo,
          v => {
            st.geo = v;
          },
          'Stesse colonne, larghezze, bordi e celle unite delle tabelle con i bordi.',
        ),
        checkbox('Testo di ogni cella su una riga', st.oneLine, v => {
          st.oneLine = v;
        }),
        checkbox(
          'Bilancio: foglio pronto per i calcoli',
          st.bilancio,
          v => {
            st.bilancio = v;
          },
          'Per i file che sono bilanci: voce, esercizio ed esercizio precedente in tre colonne.',
        ),
        checkbox('Riunisci le descrizioni che vanno a capo', st.merge, v => {
          st.merge = v;
        }),
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('table', 18), `Converti ${docs.length} file in Excel`)],
  );

  async function run() {
    const workers = [];
    rows.forEach(r => r.reset());
    await withBusy(
      'Conversione in Excel…',
      async () => {
        const S = parallelSlots(),
          K = batchSlots(docs.length),
          perDoc = Math.max(1, Math.floor(S / K));
        const { results, errors } = await batchPool(rows, K, async (i, r, ctx, prog) => {
          const d = docs[i];
          const eng = excelEngine(d, {
            parallel: perDoc,
            getWorker: k => {
              ctx.w ||= [];
              if (!ctx.w[k]) {
                prog(null, 'Avvio del motore OCR…');
                ctx.w[k] = makeOcrWorker(new Set(['ita']), 300).then(w => {
                  workers.push(w);
                  w._box.log = () => {};
                  return w;
                });
                ctx.cleanup = async () => {
                  for (const wp of ctx.w) {
                    try {
                      (await wp).terminate();
                    } catch {}
                  }
                };
              }
              return ctx.w[k];
            },
            status: t => prog(null, t),
          });
          const res = await eng.build(
            Array.from({ length: d.numPages }, (_, k) => k + 1),
            st,
            prog,
          );
          r.subEl.textContent = `${plural(d.numPages, 'pagina', 'pagine')} · ${excelInfo(res)}`;
          return res;
        });
        const outs = [];
        results.forEach((res, i) => {
          if (res) outs.push({ name: `${docs[i].base}.xlsx`, bytes: res.bytes, type: XlsxOut.MIME, info: excelInfo(res) });
        });
        if (!outs.length) throw new Error(errors[0] || 'Nessun file convertito');
        uniqueNames(outs.map(o => o.name)).forEach((n, i) => (outs[i].name = n));
        const ocrTot = results.reduce((t, r) => t + (r?.ocrN || 0), 0);
        showResult(outs, {
          title: 'Conversione in Excel completata',
          zipName: 'pdf-in-excel.zip',
          note: batchNote(outs.length, errors, [
            ocrTot ? `${plural(ocrTot, 'pagina scansionata letta', 'pagine scansionate lette')} con l’OCR: controlla gli importi.` : '',
            results.some(r => r?.dubbi.length) ? 'Per rivedere i numeri da controllare, converti quel file da solo.' : '',
          ]),
        });
      },
      {
        cancellable: true,
        onCancel: () => {
          workers.forEach(w => {
            try {
              w.terminate();
            } catch {}
          });
        },
      },
    );
  }
}
