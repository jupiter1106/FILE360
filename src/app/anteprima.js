import { carica, download, fmtSize, iconBtn, modal, plural, stampa, stampabile } from './avvio.js';
import { Preview } from './documento-attivo.js';
import { apriFoglioPowerPoint } from './foglio-powerpoint.js';
import { apriFoglioWord, misuraFoglio, riquadroFoglio } from './foglio-word.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { JSZip, librerie, pdfDocument } from './librerie.js';
import STILE_DEL_MODULO from '../stile/moduli/app-anteprima.css';
aggiungiStile(STILE_DEL_MODULO, 'app-anteprima');
/* file360 · Anteprima di un risultato prima di scaricarlo (arriva al primo «Anteprima»; nel nucleo resta la facciata Preview) */
/* =====================================================================
   Anteprima di un risultato prima di scaricarlo: PDF (pagine), immagini, Word, Excel, CSV, testo/XML, ZIP
   ===================================================================== */
export const PreviewCorpo = (() => {
  const { ext, kindOf } = Preview;
  const MIME = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    zip: 'application/zip',
  };
  const mimeOf = o => o.type || MIME[ext(o.name)] || 'application/octet-stream';
  const dec = b => new TextDecoder('utf-8').decode(b);
  const xmlDoc = s => new DOMParser().parseFromString(s, 'application/xml');
  const kids = (n, tag) => [...n.childNodes].filter(c => c.nodeType === 1 && c.localName === tag);
  const all = (n, tag) => [...n.getElementsByTagNameNS('*', tag)];
  const attr = (n, a) => n && (n.getAttribute('w:' + a) ?? n.getAttribute(a));

  /* —— PDF: pagine disegnate man mano che si scorre —— */
  async function pdfView(o, body, status) {
    const d = await pdfDocument({ data: o.bytes.slice(), isEvalSupported: false }).promise;
    status(plural(d.numPages, 'pagina', 'pagine'));
    const W = Math.max(240, Math.min(680, body.clientWidth - 32)),
      dpr = Math.min(2, window.devicePixelRatio || 1);
    const first = await d.getPage(1),
      r0 = first.getViewport({ scale: 1 });
    const slots = [];
    for (let p = 1; p <= d.numPages; p++) {
      const slot = h(
        'div',
        { class: 'pvw-page', style: { width: W + 'px', aspectRatio: `${r0.width} / ${r0.height}` } },
        h('span', { class: 'pvw-n' }, String(p)),
      );
      slot.dataset.p = p;
      slots.push(slot);
      body.append(slot);
    }
    const drawn = new Set();
    const draw = async slot => {
      const p = +slot.dataset.p;
      if (drawn.has(p)) return;
      drawn.add(p);
      try {
        const pg = await d.getPage(p),
          v0 = pg.getViewport({ scale: 1 }),
          v = pg.getViewport({ scale: (W / v0.width) * dpr });
        slot.style.aspectRatio = `${v0.width} / ${v0.height}`;
        const cv = h('canvas', { width: Math.floor(v.width), height: Math.floor(v.height) });
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
        slot.prepend(cv);
        pg.cleanup();
      } catch (e) {
        console.warn(e);
      }
    };
    const io = new IntersectionObserver(
      es =>
        es.forEach(e => {
          if (e.isIntersecting) draw(e.target);
        }),
      { root: body, rootMargin: '600px 0px' },
    );
    slots.forEach(s => io.observe(s));
    return () => {
      io.disconnect();
      d.destroy();
    };
  }

  function aFogli(f, fogli, body, status, nomi) {
    body.classList.add('pages');
    body.append(...fogli);
    const misura = () => fogli.forEach(x => misuraFoglio(x, Math.min(680, body.clientWidth - 2 * parseFloat(getComputedStyle(body).paddingLeft)))),
      ro = new ResizeObserver(misura);
    ro.observe(body);
    status(plural(fogli.length, ...nomi));
    return () => {
      ro.disconnect();
      f.chiudi();
    };
  }

  /* —— PowerPoint: le diapositive com'è fatto il file di file360; una presentazione arrivata da fuori passa dalla conversione in PDF —— */
  async function pptxView(o, body, status) {
    await librerie('jszip');
    const z = await JSZip.loadAsync(o.bytes);
    if (/creator>file360</.test((await z.file('docProps/core.xml')?.async('string')) || '')) {
      const f = await apriFoglioPowerPoint(o.bytes);
      return aFogli(
        f,
        f.diapositive.map(d => d.riquadro),
        body,
        status,
        ['diapositiva', 'diapositive'],
      );
    }
    const { OfficePdf } = await carica('OfficePdf'),
      r = await OfficePdf.convert(new File([o.bytes], o.name), {}, status);
    return pdfView({ bytes: r.bytes }, body, status);
  }

  /* —— Word: paragrafi, titoli, grassetti, elenchi, tabelle, immagini —— */
  async function docxView(o, body, status) {
    await librerie('jszip');
    const z = await JSZip.loadAsync(o.bytes);
    // un Word fatto da file360: il foglio com'è davvero, lo stesso visto prima di convertire
    if (/>file360</.test((await z.file('docProps/app.xml')?.async('string')) || '')) {
      const f = await apriFoglioWord(o.bytes);
      return aFogli(f, f.pagine.map(riquadroFoglio), body, status, ['pagina', 'pagine']);
    }
    const docXml = await z.file('word/document.xml')?.async('string');
    if (!docXml) throw new Error('documento Word non leggibile');
    const rels = {},
      urls = [];
    const relXml = await z.file('word/_rels/document.xml.rels')?.async('string');
    if (relXml) for (const r of all(xmlDoc(relXml), 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
    const img = async id => {
      const t = rels[id];
      if (!t) return null;
      const f = z.file('word/' + t.replace(/^\/?word\//, '').replace(/^\.\//, ''));
      if (!f) return null;
      const u = URL.createObjectURL(new Blob([await f.async('uint8array')], { type: MIME[ext(t)] || 'image/png' }));
      urls.push(u);
      return u;
    };
    const run = async r => {
      const rPr = kids(r, 'rPr')[0];
      const b = rPr && kids(rPr, 'b').length && attr(kids(rPr, 'b')[0], 'val') !== '0',
        i = rPr && kids(rPr, 'i').length,
        u = rPr && kids(rPr, 'u').length;
      const out = [];
      for (const c of r.childNodes) {
        if (c.localName === 't') out.push(document.createTextNode(c.textContent));
        else if (c.localName === 'tab') out.push(document.createTextNode('\t'));
        else if (c.localName === 'br') out.push(h('br'));
        else if (c.localName === 'drawing' || c.localName === 'pict') {
          const bl = all(c, 'blip')[0] || all(c, 'imagedata')[0];
          const id = bl && (bl.getAttribute('r:embed') || bl.getAttribute('r:id'));
          const ext0 = all(c, 'extent')[0];
          const u = id && (await img(id));
          if (u) out.push(h('img', { src: u, alt: '', style: ext0 ? { width: Math.min(600, +ext0.getAttribute('cx') / 9525) + 'px' } : null }));
        }
      }
      if (!out.length) return null;
      let el = h('span', {}, ...out);
      if (b) el = h('b', {}, el);
      if (i) el = h('i', {}, el);
      if (u) el = h('u', {}, el);
      return el;
    };
    const para = async p => {
      const pPr = kids(p, 'pPr')[0];
      const style = (pPr && attr(kids(pPr, 'pStyle')[0], 'val')) || '';
      const al = pPr && attr(kids(pPr, 'jc')[0], 'val');
      const list = pPr && kids(pPr, 'numPr').length;
      const lvl = /heading\s*1|titolo\s*1|^title$|^titolo$/i.test(style) ? 'h2' : /heading\s*[23]|titolo\s*[23]/i.test(style) ? 'h3' : 'p';
      const parts = [];
      for (const c of p.childNodes) {
        if (c.localName === 'r') {
          const e = await run(c);
          if (e) parts.push(e);
        } else if (c.localName === 'hyperlink' || c.localName === 'smartTag' || c.localName === 'ins')
          for (const r of all(c, 'r')) {
            const e = await run(r);
            if (e) parts.push(e);
          }
      }
      const el = h(
        list ? 'li' : lvl,
        { style: { textAlign: al === 'both' ? 'justify' : al === 'center' ? 'center' : al === 'right' || al === 'end' ? 'right' : null } },
        ...parts,
      );
      if (!parts.length) el.innerHTML = '&nbsp;';
      return el;
    };
    const blockList = async parent => {
      const out = [];
      let ul = null;
      for (const c of parent.childNodes) {
        if (c.localName === 'p') {
          const e = await para(c);
          if (e.tagName === 'LI') {
            if (!ul) out.push((ul = h('ul')));
            ul.append(e);
          } else {
            ul = null;
            out.push(e);
          }
        } else if (c.localName === 'tbl') {
          ul = null;
          const t = h('table');
          for (const tr of kids(c, 'tr')) {
            const row = h('tr');
            for (const tc of kids(tr, 'tc')) {
              const span = +attr(kids(kids(tc, 'tcPr')[0] || tc, 'gridSpan')[0], 'val') || 1;
              row.append(h('td', { colspan: span > 1 ? span : null }, ...(await blockList(tc))));
            }
            t.append(row);
          }
          out.push(t);
        } else if (c.localName === 'sdt') {
          const ct = kids(c, 'sdtContent')[0];
          if (ct) out.push(...(await blockList(ct)));
        }
      }
      return out;
    };
    const bodyEl = all(xmlDoc(docXml), 'body')[0];
    const page = h('div', { class: 'pvw-doc' }, ...(await blockList(bodyEl)));
    body.append(page);
    const words = (page.textContent.match(/\S+/g) || []).length;
    status(plural(words, 'parola', 'parole') + ' · anteprima semplificata: impaginazione e caratteri possono differire in Word');
    return () => urls.forEach(u => URL.revokeObjectURL(u));
  }

  /* —— Excel: un foglio per scheda, valori come appaiono —— */
  async function xlsxView(o, body, status) {
    await librerie('jszip');
    const z = await JSZip.loadAsync(o.bytes);
    const wb = xmlDoc(await z.file('xl/workbook.xml').async('string'));
    const rels = {};
    for (const r of all(xmlDoc(await z.file('xl/_rels/workbook.xml.rels').async('string')), 'Relationship'))
      rels[r.getAttribute('Id')] = r.getAttribute('Target');
    const ss = z.file('xl/sharedStrings.xml')
      ? all(xmlDoc(await z.file('xl/sharedStrings.xml').async('string')), 'si').map(si =>
          all(si, 't')
            .map(t => t.textContent)
            .join(''),
        )
      : [];
    // formati numerici: date e percentuali
    const st = z.file('xl/styles.xml') ? xmlDoc(await z.file('xl/styles.xml').async('string')) : null;
    const numFmts = {};
    if (st) for (const n of all(st, 'numFmt')) numFmts[n.getAttribute('numFmtId')] = n.getAttribute('formatCode');
    const xfs = st ? all(all(st, 'cellXfs')[0] || st, 'xf').map(x => +x.getAttribute('numFmtId') || 0) : [];
    const fmtOf = s => {
      const id = xfs[+s || 0] || 0;
      const code = numFmts[id] || '';
      return { id, code };
    };
    const show = (v, s) => {
      const n = +v;
      if (!isFinite(n) || v === '') return v;
      const { id, code } = fmtOf(s);
      if ((id >= 14 && id <= 22) || /[dmy]{2}/i.test(code.replace(/"[^"]*"/g, ''))) {
        const d = new Date(Math.round((n - 25569) * 864e5));
        return isNaN(d) ? v : d.toLocaleDateString('it-IT', { timeZone: 'UTC' });
      }
      if (/%/.test(code) || id === 9 || id === 10) return (n * 100).toLocaleString('it-IT', { maximumFractionDigits: 2 }) + '%';
      const dec0 = /0\.0+/.test(code) ? code.match(/0\.(0+)/)[1].length : Number.isInteger(n) ? 0 : 2;
      return n.toLocaleString('it-IT', {
        minimumFractionDigits: /[#0],[#0]{3}|#,##/.test(code) || dec0 ? dec0 : 0,
        maximumFractionDigits: Math.max(dec0, Number.isInteger(n) ? 0 : 2),
      });
    };
    const col = ref => {
      let n = 0;
      for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64;
      return n - 1;
    };
    const sheets = all(wb, 'sheet').map(s => ({ name: s.getAttribute('name'), target: 'xl/' + rels[s.getAttribute('r:id')].replace(/^\/?xl\//, '') }));
    const tabs = h('div', { class: 'pvw-tabs', role: 'tablist' }),
      holder = h('div', { class: 'pvw-sheet' });
    const LIMIT = 400;
    const showSheet = async i => {
      tabs.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
      const x = xmlDoc(await z.file(sheets[i].target).async('string'));
      const rows = all(x, 'row');
      const grid = [];
      let maxC = 0;
      for (const r of rows.slice(0, LIMIT)) {
        const ri = (+r.getAttribute('r') || grid.length + 1) - 1,
          line = [];
        for (const c of all(r, 'c')) {
          const t = c.getAttribute('t'),
            v = all(c, 'v')[0]?.textContent ?? '',
            is = all(c, 'is')[0];
          const val =
            t === 's'
              ? (ss[+v] ?? '')
              : t === 'inlineStr'
                ? is
                  ? all(is, 't')
                      .map(n => n.textContent)
                      .join('')
                  : ''
                : t === 'b'
                  ? v === '1'
                    ? 'VERO'
                    : 'FALSO'
                  : t === 'str' || t === 'e'
                    ? v
                    : show(v, c.getAttribute('s'));
          const ci = c.getAttribute('r') ? col(c.getAttribute('r')) : line.length;
          line[ci] = { val, num: !t && v !== '' && isFinite(+v) };
          maxC = Math.max(maxC, ci + 1);
        }
        grid[ri] = line;
      }
      const t = h('table', { class: 'pvw-grid' });
      const colName = k => {
        let s = '';
        for (k++; k; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
        return s;
      };
      t.append(h('tr', {}, h('th'), ...Array.from({ length: maxC }, (_, k) => h('th', {}, colName(k)))));
      for (let r = 0; r < grid.length; r++) {
        const line = grid[r] || [];
        t.append(
          h(
            'tr',
            {},
            h('th', {}, String(r + 1)),
            ...Array.from({ length: maxC }, (_, k) => h('td', { class: line[k]?.num ? 'num' : null }, line[k]?.val ?? '')),
          ),
        );
      }
      holder.replaceChildren(t);
      status(
        `${sheets.length > 1 ? plural(sheets.length, 'foglio', 'fogli') + ' · ' : ''}${plural(rows.length, 'riga', 'righe')}${rows.length > LIMIT ? ` (anteprima delle prime ${LIMIT})` : ''}`,
      );
    };
    sheets.forEach((s, i) => tabs.append(h('button', { class: 'chip', role: 'tab', onclick: () => showSheet(i) }, s.name)));
    if (sheets.length > 1) body.append(tabs);
    body.append(holder);
    await showSheet(0);
  }

  /* —— CSV e testo —— */
  function csvView(o, body, status) {
    const txt = dec(o.bytes).replace(/^﻿/, '');
    const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [],
      cell = '',
      q = false;
    for (let i = 0; i < txt.length && rows.length < 400; i++) {
      const ch = txt[i];
      if (q) {
        if (ch === '"' && txt[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.replace(/\r$/, ''));
        rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    if (cell || row.length) {
      row.push(cell);
      rows.push(row);
    }
    const t = h(
      'table',
      { class: 'pvw-grid' },
      rows.map((r, i) =>
        h(
          'tr',
          {},
          r.map(c => h(i ? 'td' : 'th', {}, c)),
        ),
      ),
    );
    body.append(h('div', { class: 'pvw-sheet' }, t));
    status(plural(rows.length, 'riga', 'righe') + (rows.length >= 400 ? ' (anteprima delle prime 400)' : ''));
  }
  function textView(o, body, status) {
    let txt = dec(o.bytes.subarray(0, 400000));
    if (/\.xml$/i.test(o.name) && !/\n\s*</.test(txt.slice(0, 2000))) txt = txt.replace(/>\s*</g, '>\n<');
    body.append(h('pre', { class: 'pvw-text' }, txt));
    status(fmtSize(o.bytes.length) + (o.bytes.length > 400000 ? ' · anteprima dell’inizio del file' : ''));
  }
  function imgView(o, body, status) {
    const u = URL.createObjectURL(new Blob([o.bytes], { type: mimeOf(o) }));
    const im = h('img', {
      class: 'pvw-img',
      src: u,
      alt: o.name,
      onload: () => status(`${im.naturalWidth} × ${im.naturalHeight} px · ${fmtSize(o.bytes.length)}`),
    });
    body.append(im);
    return () => URL.revokeObjectURL(u);
  }
  async function zipView(o, body, status, openChild) {
    await librerie('jszip');
    const z = await JSZip.loadAsync(o.bytes);
    const files = Object.values(z.files).filter(f => !f.dir);
    status(plural(files.length, 'file', 'file') + ' nell’archivio');
    const list = h('div', { class: 'pvw-zip' });
    for (const f of files) {
      const size = f._data?.uncompressedSize;
      list.append(
        h(
          'div',
          { class: 'res-row' },
          h(
            'span',
            { class: 'muted' },
            ic(
              kindOf(f.name) === 'img'
                ? 'image'
                : kindOf(f.name) === 'docx'
                  ? 'textedit'
                  : kindOf(f.name) === 'xlsx' || kindOf(f.name) === 'csv'
                    ? 'table'
                    : 'file',
              20,
            ),
          ),
          h('div', { class: 'rn' }, h('b', { title: f.name }, f.name), size != null ? h('span', { class: 'muted small' }, fmtSize(size)) : null),
          kindOf(f.name)
            ? h(
                'button',
                { class: 'btn sm', onclick: async () => openChild({ name: f.name.split('/').pop(), bytes: await f.async('uint8array') }) },
                ic('eye', 16),
                'Anteprima',
              )
            : null,
        ),
      );
    }
    body.append(list);
  }

  /* —— finestra —— */
  async function open(o, { onDownload } = {}) {
    const k = kindOf(o.name);
    const info = h('div', { class: 'muted small pvw-info' }, 'Preparazione dell’anteprima…');
    const body = h('div', { class: 'pvw-body' + (k === 'pdf' ? ' pages' : '') });
    const dl = () => (onDownload ? onDownload(o) : download(o.bytes, o.name, mimeOf(o)));
    let cleanup = null;
    const m = modal(
      [
        h(
          'div',
          { class: 'pvw-head' },
          h('div', { class: 'pvw-t' }, h('span', { class: 'sec-t' }, 'Anteprima'), h('h3', { title: o.name }, o.name), info),
          stampabile(o)
            ? h(
                'button',
                { class: 'btn pvw-st', title: 'Stampa (Ctrl+P)', 'aria-label': 'Stampa', onclick: () => stampa(o) },
                ic('print', 17),
                h('span', { class: 'pvw-dl' }, 'Stampa'),
              )
            : null,
          h('button', { class: 'btn primary', onclick: dl }, ic('download', 17), h('span', { class: 'pvw-dl' }, 'Scarica')),
          iconBtn('x', 'Chiudi l’anteprima', () => m.close()),
        ),
        body,
      ],
      {
        width: 980,
        onClose: () => {
          try {
            cleanup && cleanup();
          } catch (e) {
            console.warn(e);
          }
        },
      },
    );
    m.box.classList.add('pvw');
    // Ctrl+P stampa il file che si guarda, non la pagina di file360
    if (stampabile(o))
      m.box.addEventListener('keydown', e => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'p') return;
        e.preventDefault();
        stampa(o);
      });
    const status = t => {
      info.textContent = t;
    };
    try {
      if (k === 'pdf') cleanup = await pdfView(o, body, status);
      else if (k === 'img') cleanup = imgView(o, body, status);
      else if (k === 'docx') cleanup = await docxView(o, body, status);
      else if (k === 'pptx') cleanup = await pptxView(o, body, status);
      else if (k === 'xlsx') await xlsxView(o, body, status);
      else if (k === 'csv') csvView(o, body, status);
      else if (k === 'text') textView(o, body, status);
      else if (k === 'zip') await zipView(o, body, status, c => open(c));
      else throw new Error('formato senza anteprima');
    } catch (e) {
      console.warn(e);
      status('');
      body.replaceChildren(
        h(
          'div',
          { class: 'pvw-none' },
          ic('eye', 26),
          h('p', {}, 'Anteprima non disponibile per questo file.'),
          h('button', { class: 'btn primary', onclick: dl }, ic('download', 17), 'Scarica il file'),
        ),
      );
    }
    return m;
  }
  return { open };
})();
