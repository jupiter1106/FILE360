import { Busy, Errors, Jobs, Moduli, OPEN_MODALS, Stato, Store, Viewer, cameraButton, carica, clamp, closeAllModals, download, fmtSize, iconBtn, isImage, isPdf, loadLib, modal, osservaDoc, pdfDocument, plural, saveDoc, stripExt, toast, toastActions, withBusy } from './00-avvio.js';
import { CAT_STYLE, FISCAL_GROUP, GROUPS, InstallTip, SEO, SHORT_DESC, TOOLS, dropOpens, handoff, nav, onLeave, pendingHandoff, starWrap, urlFor } from './01-motore-testo-pdf.js';
import { Favs } from './02-preferiti-recenti-e-command.js';
import { Cloud, Ricette } from './16-firma-digitale-pades-con.js';
import { Orbita } from './18-orbita.js';
import { Apri } from './22-apri.js';
import { IS_SITE, IS_TOUCH, PAGES, SITE_BASE, h, ic } from './fondamenta.js';
/* =====================================================================
   Anteprima di un risultato prima di scaricarlo: PDF (pagine), immagini, Word, Excel, CSV, testo/XML, ZIP
   ===================================================================== */
export const Preview = (() => {
  const ext = n => (String(n).match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  const KIND = { pdf: 'pdf', png: 'img', jpg: 'img', jpeg: 'img', webp: 'img', gif: 'img', bmp: 'img', svg: 'img', docx: 'docx', xlsx: 'xlsx', csv: 'csv',
    txt: 'text', xml: 'text', json: 'text', html: 'text', htm: 'text', md: 'text', zip: 'zip' };
  const kindOf = name => KIND[ext(name)] || null;
  const can = o => !!(o && o.bytes && kindOf(o.name));
  const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', zip: 'application/zip' };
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
    const W = Math.max(240, Math.min(680, body.clientWidth - 32)), dpr = Math.min(2, window.devicePixelRatio || 1);
    const first = await d.getPage(1), r0 = first.getViewport({ scale: 1 });
    const slots = [];
    for (let p = 1; p <= d.numPages; p++) {
      const slot = h('div', { class: 'pvw-page', style: { width: W + 'px', aspectRatio: `${r0.width} / ${r0.height}` } }, h('span', { class: 'pvw-n' }, String(p)));
      slot.dataset.p = p; slots.push(slot); body.append(slot);
    }
    const drawn = new Set();
    const draw = async slot => {
      const p = +slot.dataset.p; if (drawn.has(p)) return; drawn.add(p);
      try {
        const pg = await d.getPage(p), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: W / v0.width * dpr });
        slot.style.aspectRatio = `${v0.width} / ${v0.height}`;
        const cv = h('canvas', { width: Math.floor(v.width), height: Math.floor(v.height) });
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
        slot.prepend(cv); pg.cleanup();
      } catch (e) { console.warn(e); }
    };
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) draw(e.target); }), { root: body, rootMargin: '600px 0px' });
    slots.forEach(s => io.observe(s));
    return () => { io.disconnect(); d.destroy(); };
  }

  /* —— Word: paragrafi, titoli, grassetti, elenchi, tabelle, immagini —— */
  async function docxView(o, body, status) {
    const z = await JSZip.loadAsync(o.bytes);
    const docXml = await z.file('word/document.xml')?.async('string');
    if (!docXml) throw new Error('documento Word non leggibile');
    const rels = {}, urls = [];
    const relXml = await z.file('word/_rels/document.xml.rels')?.async('string');
    if (relXml) for (const r of all(xmlDoc(relXml), 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
    const img = async id => {
      const t = rels[id]; if (!t) return null;
      const f = z.file('word/' + t.replace(/^\/?word\//, '').replace(/^\.\//, '')); if (!f) return null;
      const u = URL.createObjectURL(new Blob([await f.async('uint8array')], { type: MIME[ext(t)] || 'image/png' })); urls.push(u); return u;
    };
    const run = async r => {
      const rPr = kids(r, 'rPr')[0];
      const b = rPr && kids(rPr, 'b').length && attr(kids(rPr, 'b')[0], 'val') !== '0', i = rPr && kids(rPr, 'i').length, u = rPr && kids(rPr, 'u').length;
      const out = [];
      for (const c of r.childNodes) {
        if (c.localName === 't') out.push(document.createTextNode(c.textContent));
        else if (c.localName === 'tab') out.push(document.createTextNode('\t'));
        else if (c.localName === 'br') out.push(h('br'));
        else if (c.localName === 'drawing' || c.localName === 'pict') {
          const bl = all(c, 'blip')[0] || all(c, 'imagedata')[0];
          const id = bl && (bl.getAttribute('r:embed') || bl.getAttribute('r:id'));
          const ext0 = all(c, 'extent')[0];
          const u = id && await img(id);
          if (u) out.push(h('img', { src: u, alt: '', style: ext0 ? { width: Math.min(600, +ext0.getAttribute('cx') / 9525) + 'px' } : null }));
        }
      }
      if (!out.length) return null;
      let el = h('span', {}, ...out);
      if (b) el = h('b', {}, el); if (i) el = h('i', {}, el); if (u) el = h('u', {}, el);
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
        if (c.localName === 'r') { const e = await run(c); if (e) parts.push(e); }
        else if (c.localName === 'hyperlink' || c.localName === 'smartTag' || c.localName === 'ins') for (const r of all(c, 'r')) { const e = await run(r); if (e) parts.push(e); }
      }
      const el = h(list ? 'li' : lvl, { style: { textAlign: al === 'both' ? 'justify' : al === 'center' ? 'center' : al === 'right' || al === 'end' ? 'right' : null } }, ...parts);
      if (!parts.length) el.innerHTML = '&nbsp;';
      return el;
    };
    const blockList = async parent => {
      const out = []; let ul = null;
      for (const c of parent.childNodes) {
        if (c.localName === 'p') { const e = await para(c); if (e.tagName === 'LI') { if (!ul) out.push(ul = h('ul')); ul.append(e); } else { ul = null; out.push(e); } }
        else if (c.localName === 'tbl') {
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
        } else if (c.localName === 'sdt') { const ct = kids(c, 'sdtContent')[0]; if (ct) out.push(...(await blockList(ct))); }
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
    const z = await JSZip.loadAsync(o.bytes);
    const wb = xmlDoc(await z.file('xl/workbook.xml').async('string'));
    const rels = {}; for (const r of all(xmlDoc(await z.file('xl/_rels/workbook.xml.rels').async('string')), 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
    const ss = z.file('xl/sharedStrings.xml') ? all(xmlDoc(await z.file('xl/sharedStrings.xml').async('string')), 'si').map(si => all(si, 't').map(t => t.textContent).join('')) : [];
    // formati numerici: date e percentuali
    const st = z.file('xl/styles.xml') ? xmlDoc(await z.file('xl/styles.xml').async('string')) : null;
    const numFmts = {}; if (st) for (const n of all(st, 'numFmt')) numFmts[n.getAttribute('numFmtId')] = n.getAttribute('formatCode');
    const xfs = st ? all(all(st, 'cellXfs')[0] || st, 'xf').map(x => +x.getAttribute('numFmtId') || 0) : [];
    const fmtOf = s => { const id = xfs[+s || 0] || 0; const code = numFmts[id] || ''; return { id, code }; };
    const show = (v, s) => {
      const n = +v; if (!isFinite(n) || v === '') return v;
      const { id, code } = fmtOf(s);
      if ((id >= 14 && id <= 22) || /[dmy]{2}/i.test(code.replace(/"[^"]*"/g, ''))) { const d = new Date(Math.round((n - 25569) * 864e5)); return isNaN(d) ? v : d.toLocaleDateString('it-IT', { timeZone: 'UTC' }); }
      if (/%/.test(code) || id === 9 || id === 10) return (n * 100).toLocaleString('it-IT', { maximumFractionDigits: 2 }) + '%';
      const dec0 = /0\.0+/.test(code) ? code.match(/0\.(0+)/)[1].length : (Number.isInteger(n) ? 0 : 2);
      return n.toLocaleString('it-IT', { minimumFractionDigits: /[#0],[#0]{3}|#,##/.test(code) || dec0 ? dec0 : 0, maximumFractionDigits: Math.max(dec0, Number.isInteger(n) ? 0 : 2) });
    };
    const col = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    const sheets = all(wb, 'sheet').map(s => ({ name: s.getAttribute('name'), target: 'xl/' + rels[s.getAttribute('r:id')].replace(/^\/?xl\//, '') }));
    const tabs = h('div', { class: 'pvw-tabs', role: 'tablist' }), holder = h('div', { class: 'pvw-sheet' });
    const LIMIT = 400;
    const showSheet = async (i) => {
      tabs.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
      const x = xmlDoc(await z.file(sheets[i].target).async('string'));
      const rows = all(x, 'row'); const grid = []; let maxC = 0;
      for (const r of rows.slice(0, LIMIT)) {
        const ri = (+r.getAttribute('r') || grid.length + 1) - 1, line = [];
        for (const c of all(r, 'c')) {
          const t = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? '', is = all(c, 'is')[0];
          const val = t === 's' ? ss[+v] ?? '' : t === 'inlineStr' ? (is ? all(is, 't').map(n => n.textContent).join('') : '') : t === 'b' ? (v === '1' ? 'VERO' : 'FALSO') : t === 'str' || t === 'e' ? v : show(v, c.getAttribute('s'));
          const ci = c.getAttribute('r') ? col(c.getAttribute('r')) : line.length;
          line[ci] = { val, num: !t && v !== '' && isFinite(+v) }; maxC = Math.max(maxC, ci + 1);
        }
        grid[ri] = line;
      }
      const t = h('table', { class: 'pvw-grid' });
      const colName = k => { let s = ''; for (k++; k; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s; };
      t.append(h('tr', {}, h('th'), ...Array.from({ length: maxC }, (_, k) => h('th', {}, colName(k)))));
      for (let r = 0; r < grid.length; r++) {
        const line = grid[r] || [];
        t.append(h('tr', {}, h('th', {}, String(r + 1)), ...Array.from({ length: maxC }, (_, k) => h('td', { class: line[k]?.num ? 'num' : null }, line[k]?.val ?? ''))));
      }
      holder.replaceChildren(t);
      status(`${sheets.length > 1 ? plural(sheets.length, 'foglio', 'fogli') + ' · ' : ''}${plural(rows.length, 'riga', 'righe')}${rows.length > LIMIT ? ` (anteprima delle prime ${LIMIT})` : ''}`);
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
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < txt.length && rows.length < 400; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const t = h('table', { class: 'pvw-grid' }, rows.map((r, i) => h('tr', {}, r.map(c => h(i ? 'td' : 'th', {}, c)))));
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
    const im = h('img', { class: 'pvw-img', src: u, alt: o.name, onload: () => status(`${im.naturalWidth} × ${im.naturalHeight} px · ${fmtSize(o.bytes.length)}`) });
    body.append(im);
    return () => URL.revokeObjectURL(u);
  }
  async function zipView(o, body, status, openChild) {
    const z = await JSZip.loadAsync(o.bytes);
    const files = Object.values(z.files).filter(f => !f.dir);
    status(plural(files.length, 'file', 'file') + ' nell’archivio');
    const list = h('div', { class: 'pvw-zip' });
    for (const f of files) {
      const size = f._data?.uncompressedSize;
      list.append(h('div', { class: 'res-row' }, h('span', { class: 'muted' }, ic(kindOf(f.name) === 'img' ? 'image' : kindOf(f.name) === 'docx' ? 'textedit' : kindOf(f.name) === 'xlsx' || kindOf(f.name) === 'csv' ? 'table' : 'file', 20)),
        h('div', { class: 'rn' }, h('b', { title: f.name }, f.name), size != null ? h('span', { class: 'muted small' }, fmtSize(size)) : null),
        kindOf(f.name) ? h('button', { class: 'btn sm', onclick: async () => openChild({ name: f.name.split('/').pop(), bytes: await f.async('uint8array') }) }, ic('eye', 16), 'Anteprima') : null));
    }
    body.append(list);
  }

  /* —— finestra —— */
  async function open(o, { onDownload } = {}) {
    const k = kindOf(o.name);
    const info = h('div', { class: 'muted small pvw-info' }, 'Preparazione dell’anteprima…');
    const body = h('div', { class: 'pvw-body' + (k === 'pdf' ? ' pages' : '') });
    const dl = () => onDownload ? onDownload(o) : download(o.bytes, o.name, mimeOf(o));
    let cleanup = null;
    const m = modal([
      h('div', { class: 'pvw-head' },
        h('div', { class: 'pvw-t' }, h('span', { class: 'sec-t' }, 'Anteprima'), h('h3', { title: o.name }, o.name), info),
        h('button', { class: 'btn primary', onclick: dl }, ic('download', 17), h('span', { class: 'pvw-dl' }, 'Scarica')),
        iconBtn('x', 'Chiudi l’anteprima', () => m.close())),
      body,
    ], { width: 980, onClose: () => { try { cleanup && cleanup(); } catch (e) { console.warn(e); } } });
    m.box.classList.add('pvw');
    const status = t => { info.textContent = t; };
    try {
      if (k === 'pdf') cleanup = await pdfView(o, body, status);
      else if (k === 'img') cleanup = imgView(o, body, status);
      else if (k === 'docx') cleanup = await docxView(o, body, status);
      else if (k === 'xlsx') await xlsxView(o, body, status);
      else if (k === 'csv') csvView(o, body, status);
      else if (k === 'text') textView(o, body, status);
      else if (k === 'zip') await zipView(o, body, status, c => open(c));
      else throw new Error('formato senza anteprima');
    } catch (e) {
      console.warn(e);
      status('');
      body.replaceChildren(h('div', { class: 'pvw-none' }, ic('eye', 26), h('p', {}, 'Anteprima non disponibile per questo file.'), h('button', { class: 'btn primary', onclick: dl }, ic('download', 17), 'Scarica il file')));
    }
    return m;
  }
  return { open, can, kindOf };
})();

/* =====================================================================
   Spazi pubblicitari e contatore pubblico (solo nel sito pubblicato)

   Spazi:  home        banner orizzontale dopo gli strumenti (728×90, telefono 320×100)
           tool-info   banner tra le domande frequenti e «Altri strumenti» delle pagine strumento
           tool-side   rettangolo 300×250 sotto l'animazione, accanto al riquadro (schermi ≥ 1200 px)
           result      scheda sponsor in fondo alla finestra «Il tuo file è pronto»
   Regole: mai durante il lavoro, mai tra il titolo e il riquadro di caricamento, sempre con l'etichetta,
           spazio riservato (la pagina non salta), niente che somigli a un pulsante «Scarica».
   Configurazione (window.OFFICINA_ADS, scritta da build_site.py leggendo site.config.json):
     mode: 'off' | 'sponsor' | 'adsense'  ·  sponsors: [{ where, tools, title, text, cta, url, logo }]
     adsense: { client: 'ca-pub-…', slots: { home, 'tool-info', 'tool-side' } }
   Con ?anteprima-pubblicita nell'indirizzo gli spazi si vedono vuoti, con le misure, per provarli.
   ===================================================================== */
export const Ads = (() => {
  const C = window.OFFICINA_ADS || { mode: 'off' };
  let preview = false; try { preview = /[?&]anteprima-pubblicita\b/.test(location.search) || sessionStorage.getItem('officina-ads-preview') === '1'; if (preview) sessionStorage.setItem('officina-ads-preview', '1'); } catch { }
  const mode = preview ? 'preview' : (C.mode || 'off');
  const FORMAT = { home: 'lb', 'tool-info': 'lb', 'tool-side': 'rect', result: 'native' };
  const FISCAL = new Set(['fatture', 'xbrl', 'firme']);
  const on = where => IS_SITE && mode !== 'off' && FORMAT[where] && !(where === 'tool-side' && innerWidth < 1200);

  // sponsor diretti: scelti per posizione e (se indicato) per strumento; i fiscali vanno sulle pagine fiscali
  const sponsorFor = (where, tool) => {
    const list = (C.sponsors || []).filter(s => (!s.where || s.where.includes(where)) && (!s.tools || (tool && s.tools.includes(tool)) || (s.tools.includes('fisco') && FISCAL.has(tool))));
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  };
  const label = (t, why = true) => h('div', { class: 'ad-l' }, h('span', {}, t), why ? h('a', { href: new URL('contatti/#pubblicita', SITE_BASE).pathname }, 'Perché vedo questo spazio?') : null);
  function native(sp) {
    return h('a', { class: 'ad-native', href: sp.url, target: '_blank', rel: 'sponsored noopener' },
      h('span', { class: 'lg' }, sp.logo ? h('img', { src: sp.logo, alt: '', loading: 'lazy' }) : ic('seal', 20)),
      h('span', { class: 'tx' }, h('b', {}, sp.title), h('span', {}, sp.text || '')),
      h('span', { class: 'go' }, sp.cta || 'Scopri'));
  }
  let adsenseLoaded = false;
  function adsense(box, where) {
    const slotId = C.adsense && C.adsense.slots && C.adsense.slots[where];
    if (!slotId || !C.adsense.client) return false;
    if (!adsenseLoaded) {
      adsenseLoaded = true;
      const s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous';
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(C.adsense.client);
      document.head.append(s);
    }
    const ins = h('ins', { class: 'adsbygoogle', style: { display: 'block', width: '100%', height: '100%' }, 'data-ad-client': C.adsense.client, 'data-ad-slot': slotId, 'data-ad-format': FORMAT[where] === 'rect' ? 'rectangle' : 'horizontal', 'data-full-width-responsive': 'false' });
    box.append(ins);
    // caricato solo quando lo spazio sta per entrare nello schermo
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { console.warn(e); } } }, { rootMargin: '200px' });
    io.observe(box);
    return true;
  }
  function slot(where, tool = null) {
    if (!on(where)) return null;
    const fmt = FORMAT[where];
    if (fmt === 'native') {
      const sp = mode === 'preview' ? { title: 'Spazio sponsor', text: 'Qui compare la scheda di uno sponsor: logo, una riga di testo e il collegamento.', url: '#', cta: 'Scopri' } : sponsorFor(where, tool);
      if (!sp) return null;
      return h('div', { class: 'ad res-ad' }, label('Sponsor'), native(sp));
    }
    const box = h('div', { class: 'ad-box' });
    const wrap = h('aside', { class: `ad ${fmt}`, 'aria-label': 'Spazio pubblicitario' }, label(mode === 'sponsor' ? 'Sponsor' : 'Pubblicità'), box);
    if (mode === 'preview') box.append(h('span', { class: 'ad-ph' }, fmt === 'rect' ? '300 × 250' : innerWidth < 760 ? '320 × 100' : '728 × 90'));
    else if (mode === 'sponsor') { const sp = sponsorFor(where, tool); if (!sp) return null; box.classList.add('has-native'); box.append(native(sp)); }
    else if (mode === 'adsense') { if (!adsense(box, where)) return null; }
    return wrap;
  }
  // preferenze sul consenso (il messaggio di consenso di Google, se attivo)
  const consentLink = () => mode === 'adsense' ? h('a', { href: '#', onclick: e => { e.preventDefault(); try { (window.googlefc = window.googlefc || {}).callbackQueue = window.googlefc.callbackQueue || []; window.googlefc.callbackQueue.push(() => window.googlefc.showRevocationMessage()); } catch (er) { console.warn(er); } } }, 'Preferenze cookie') : null;
  return { slot, consentLink, mode: () => mode };
})();

/* ---------- contatore pubblico: quanti documenti sono stati elaborati dal lancio ----------
   Il sito invia solo un numero (quanti file sono stati aperti), mai nomi o contenuti.
   Configurazione: window.OFFICINA_COUNTER = { url: '/api/contatore', min: 500 } */
export const Counter = (() => {
  const C = window.OFFICINA_COUNTER || null;
  const enabled = () => IS_SITE && C && C.url;
  let pending = 0, timer = null, cache = null, shownAt = 0;
  function add(n = 1) {
    if (!enabled() || !(n > 0)) return;
    pending += Math.min(50, n);
    clearTimeout(timer); timer = setTimeout(flush, 1500);
  }
  function flush() {
    if (!pending) return;
    const k = pending; pending = 0;
    const body = JSON.stringify({ k });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(C.url, new Blob([body], { type: 'application/json' }))) return;
    } catch { }
    fetch(C.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => { });
  }
  addEventListener('pagehide', flush);
  async function value() {
    if (cache && Date.now() - cache.t < 60000) return cache.n;
    const r = await fetch(C.url, { cache: 'no-store' }); if (!r.ok) throw new Error('contatore');
    const j = await r.json(); cache = { n: +j.n || 0, t: Date.now() }; return cache.n;
  }
  // piccolo avviso in basso nella home: «12.345 documenti elaborati dal lancio»
  async function show() {
    if (!enabled()) return;
    const gen = Stato.gen;
    let n; try { n = await value(); } catch { return; }
    if (gen !== Stato.gen || Stato.strumento || n < (C.min ?? 500) || document.querySelector('.counter-pop')) return;
    const num = h('b', {}, '0');
    const el = h('div', { class: 'counter-pop', role: 'status', title: 'Conteggio anonimo: viene contato solo il numero di documenti aperti, mai il loro contenuto.' },
      h('i', { class: 'counter-dot' }), h('span', {}, num, ' documenti elaborati dal lancio'));
    const fmt = v => Math.round(v).toLocaleString('it-IT');
    const hero = document.querySelector('.home .hero'); if (!hero) return;
    hero.append(el);
    requestAnimationFrame(() => el.classList.add('in'));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { num.textContent = fmt(n); return; }
    const t0 = performance.now(), from = n * 0.985, D = 900;
    const stepFn = t => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); num.textContent = fmt(from + (n - from) * e); if (k < 1 && el.isConnected) requestAnimationFrame(stepFn); };
    setTimeout(() => requestAnimationFrame(stepFn), 350);
    shownAt = Date.now();
  }
  // ogni file conta una volta sola (anche se passa dalla home a uno strumento)
  function files(list) { let n = 0; for (const f of list || []) { if (f && typeof f === 'object' && !f._counted) { try { f._counted = true; } catch { } n++; } } add(n); }
  return { add, files, show, flush };
})();

/* =====================================================================
   Flow — il «documento attivo».
   Carichi un file (dalla home o da uno strumento) e resta aperto mentre passi da uno
   strumento all'altro, uno alla volta: modifichi il testo, poi ruoti una pagina, oscuri
   un dato, aggiungi una pagina bianca… Al cambio di strumento le modifiche fatte vengono
   applicate da sole e diventano una nuova versione (con cronologia per tornare indietro).
   ===================================================================== */
export const Flow = (() => {
  // strumenti che lavorano sul documento PDF attivo (nell'ordine della barra e della home)
  const BAR = [
    ['Modifica', ['modifica', 'moduli', 'oscura', 'numeri']],
    ['Pagine', ['ordina', 'ruota', 'unisci', 'dividi']],
    ['Converti', ['word', 'excel', 'ocr', 'pdfa', 'comprimi']],
  ];
  const DOC_TOOLS = new Set(BAR.flatMap(g => g[1]).concat(['firme']));
  // strumenti il cui PDF prodotto è il documento stesso, modificato (diventa una nuova versione)
  const EDITS = new Set(['modifica', 'moduli', 'oscura', 'numeri', 'ordina', 'ruota', 'unisci', 'ocr', 'pdfa', 'comprimi', 'immagini', 'impagina', 'migliora']);
  // strumenti di ritocco: dopo l'applicazione basta un avviso (niente finestra che blocca)
  const QUICK = new Set(['modifica', 'moduli', 'oscura', 'numeri', 'ordina', 'ruota']);
  const VLABEL = { modifica: 'Testo modificato', moduli: 'Modulo compilabile', oscura: 'Dati oscurati', numeri: 'Numerazione aggiunta', ordina: 'Pagine organizzate', ruota: 'Pagine ruotate', unisci: 'PDF uniti', ocr: 'Testo riconosciuto (OCR)', pdfa: 'Convertito in PDF/A', comprimi: 'Compresso', immagini: 'Creato da immagini', impagina: 'Impaginato', migliora: 'Pagine migliorate' };
  const MAX_VERSIONS = 30;
  let S = null;          // { versions: [{ bytes, name, label, tool, at, pages }], cur }
  let WB = [];           // file caricati in home e non ancora aperti (più file, o file non PDF)
  let track = null;      // { sig, base } dello strumento aperto
  let capture = null;    // applicazione automatica in corso: { resolve }
  let openGen = 0, fromSession = false, applying = null, going = false;
  let wantPage = null;   // pagina da mostrare alla riapertura (dopo un'azione rapida)
  const listeners = new Set();
  const changed = () => listeners.forEach(f => { try { f(); } catch { } });

  const kindOf = f => {
    if (f._kind) return f._kind;
    const n = (f.name || '').toLowerCase();
    if (/^[a-z]{2}[a-z0-9]{8,28}_[a-z0-9]{1,5}\.xml(\.p7m)?$/.test(n) && !/_(mt|rc|ns|mc|ne|dt|at|ec|se)_\d+\.xml$/.test(n)) return 'fattura';
    if (/\.(xbrl|xml)(\.p7m)?$/.test(n)) return 'xbrl';
    if (/\.(rcc|rel)(\.p7m)?$/.test(n) || /\.(p12|pfx|ks)$/.test(n)) return 'rcc';
    if (/\.pdf$/.test(n) || f.type === 'application/pdf') return 'pdf';
    if (/\.(p7m|tsd|m7m)$/.test(n)) return 'p7m';
    if (isImage(f)) return 'img';
    if (/\.zip$/.test(n)) return 'zip';
    if (/\.(docx|xlsx|xlsm|pptx|md|markdown|csv|html?|txt)$/.test(n)) return 'office';
    return 'other';
  };
  /* fatture elettroniche: si riconoscono dal contenuto (XML, P7M, ZIP del cassetto fiscale) */
  async function sniff(f) {
    const n = (f.name || '').toLowerCase();
    try {
      if (/\.(xml|p7m)$/.test(n) && f.size < 60e6) {
        const head = new TextDecoder('latin1').decode(new Uint8Array(await f.slice(0, 1 << 20).arrayBuffer()));
        if (/FatturaElettronica(Semplificata)?[\s>]/.test(head)) f._kind = 'fattura';
        else if (/xbrl/i.test(head)) f._kind = 'xbrl';
      } else if (/\.zip$/.test(n) && f.size < 2e9) {
        // basta l'indice in fondo all'archivio (anche per ZIP di centinaia di MB); se non si legge, si apre tutto
        let names = await carica('zipNames').then(m => m.zipNames(f)).catch(() => null);
        if (!names && f.size < 300e6 && typeof JSZip !== 'undefined') names = Object.keys((await JSZip.loadAsync(await f.arrayBuffer())).files);
        names ||= [];
        if (names.some(x => /(^|\/)[A-Za-z]{2}[A-Za-z0-9]{8,28}_[A-Za-z0-9]{1,5}\.xml(\.p7m)?$/i.test(x))) f._kind = 'fattura';
      }
    } catch (e) { /* si resta al nome */ }
  }
  const KIND_LABEL = { fattura: 'Fattura elettronica', pdf: 'PDF', img: 'Immagine', xbrl: 'Bilancio XBRL', rcc: 'Ricevuta Entratel', p7m: 'File firmato', zip: 'Archivio ZIP', other: 'File' };
  const KIND_COLOR = { fattura: '#0B7285', pdf: '#E0453A', img: '#DB2777', xbrl: '#4F46E5', rcc: '#B45309', p7m: '#0F766E', zip: '#475467', other: '#6F727C' };
  const takesPdf = id => TOOLS[id] && TOOLS[id].pdfIn !== false && !['xbrl', 'ricevute', 'fatture'].includes(id);

  /* —— documento attivo e versioni —— */
  const cur = () => S ? S.versions[S.cur] : null;
  const fileOf = () => { const v = cur(); if (!v) return null; return new File([v.bytes], v.name, { type: 'application/pdf' }); };
  const sessionFiles = () => { const arr = [fileOf()]; arr._fromSession = true; return arr; };
  async function countPages(bytes) { try { const d = await pdfDocument({ data: bytes.slice() }).promise; const n = d.numPages; d.destroy(); return n; } catch { return null; } }
  async function start(file, label = 'Originale') {
    const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
    const v = { bytes, name: file.name || 'documento.pdf', label, tool: null, at: new Date(), pages: null };
    S = { versions: [v], cur: 0 };
    // se non si riesce nemmeno a contarne le pagine non è un PDF leggibile: non resta come documento aperto
    countPages(bytes).then(n => { v.pages = n; if (n == null && S && S.versions.length === 1 && S.versions[0] === v) { end(); return; } changed(); });
    changed();
  }
  function push(bytes, name, tool, label) {
    if (!S) { start(Object.assign(bytes, { name }), label || VLABEL[tool] || 'Documento'); return; }
    const v = { bytes, name: S.versions[0]?.name || name, label: label || VLABEL[tool] || TOOLS[tool]?.short || 'Modifica', tool, at: new Date(), pages: null };
    S.versions.push(v);
    // cronologia limitata: si tengono l'originale e le ultime versioni
    while (S.versions.length > MAX_VERSIONS) S.versions.splice(1, 1);
    S.cur = S.versions.length - 1;
    countPages(bytes).then(n => { v.pages = n; changed(); });
    changed();
  }
  function end() { S = null; track = null; changed(); }
  const many = () => S && S.versions.length > 1;

  /* —— stato dello strumento aperto: cosa è cambiato rispetto all'ultima versione —— */
  function onOpen(id) { track = null; openGen = Stato.gen; fromSession = false; }
  // ogni strumento che modifica il documento registra una «firma» del suo stato
  // opts.save/opts.restore: lo stato dello strumento si salva da solo e, alla ripresa, si rimette com'era
  let pendingDraft = null;
  function trackTool(sig, opts = {}) {
    if (Stato.gen !== openGen) return;
    try {
      const save = opts.save || (opts.restore ? sig : null);
      track = { sig, base: sig(), gen: Stato.gen, save, restore: opts.restore || null, saveBase: save ? save() : null };
    } catch { track = null; }
    // lavoro ripreso dopo una chiusura: lo strumento torna com'era
    if (track?.restore && pendingDraft && pendingDraft.tool === Stato.strumento) {
      const d = pendingDraft; pendingDraft = null;
      setTimeout(() => { try { track.restore(d.state); toast('Ripreso il lavoro che non avevi ancora applicato'); } catch (e) { console.warn('ripresa', e); } }, 0);
    }
  }
  const dirty = () => { if (!track || track.gen !== Stato.gen) return false; try { return track.sig() !== track.base; } catch { return false; } };
  const markClean = () => { if (track) try { track.base = track.sig(); if (track.save) track.saveBase = track.save(); } catch { } };
  // il lavoro in corso nello strumento (senza effetti collaterali), se diverso da com'era all'apertura
  function draft() {
    if (!track || track.gen !== Stato.gen || !track.save || !Stato.strumento) return null;
    try { const st = track.save(); return st === track.saveBase ? null : { tool: Stato.strumento, state: st }; } catch { return null; }
  }
  // il documento attivo, per salvarlo e riprenderlo dopo una chiusura
  const exportSession = () => S ? { versions: S.versions.map(v => ({ bytes: v.bytes, name: v.name, label: v.label, tool: v.tool, at: +v.at })), cur: S.cur } : null;
  function importSession(o, draftIn) {
    S = { versions: o.versions.map(v => ({ ...v, at: new Date(v.at), pages: null })), cur: Math.min(o.cur, o.versions.length - 1) };
    S.versions.forEach(v => countPages(v.bytes).then(n => { v.pages = n; changed(); }));
    pendingDraft = draftIn || null;
    changed();
  }
  const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };

  /* applica le modifiche dello strumento aperto (come premere il suo pulsante), senza finestre */
  function applyPending(next) {
    if (applying) return applying;
    applying = doApply(next).finally(() => { applying = null; });
    return applying;
  }
  async function doApply(next) {
    if (!dirty()) return true;
    const btn = document.querySelector('.stage .btn-run');
    if (!btn || btn.disabled) return true;
    const tool = Stato.strumento, n0 = S ? S.versions.length : 0;
    const got = new Promise(res => { capture = { resolve: res }; });
    btn.click();
    // aspetta il risultato; se lo strumento chiede qualcosa (una finestra) si aspetta la risposta dell'utente
    const outcome = await Promise.race([got, (async () => {
      let idle = 0;
      for (let t = 0; t < 6000; t++) {
        await new Promise(r => setTimeout(r, 100));
        if (!capture) return 'done';
        if (Busy.el || OPEN_MODALS.size || Jobs.activeFor(Stato.gen)) { idle = 0; continue; }
        if (++idle > 25) return 'none';
      }
      return 'none';
    })()]);
    capture = null;
    if (outcome !== 'none') { const nv = S ? S.versions.length : 0; if (nv > n0) toast(`v${nv} · ${VLABEL[tool] || TOOLS[tool].short}`); return true; }
    return await new Promise(res => {
      let done = false; const fin = v => { if (done) return; done = true; res(v); };
      const m = modal([h('h3', {}, 'Modifiche non applicate'),
        h('p', {}, `Le modifiche fatte in «${TOOLS[tool].title}» non sono state applicate: controlla il messaggio dello strumento.`),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
          h('button', { class: 'btn', onclick: () => { fin(false); m.close(); } }, 'Resta qui'),
          h('button', { class: 'btn primary', onclick: () => { fin(true); m.close(); } }, next && TOOLS[next] ? `Vai a ${TOOLS[next].short} senza applicarle` : 'Continua senza applicarle'))], { width: 460, onClose: () => fin(false) });
    });
  }
  /* chiamata da showResult */
  function onResult(outputs, opts) {
    // risultato arrivato dopo aver cambiato strumento: si ignora
    if (Busy.gen != null && Busy.gen !== Stato.gen) { if (capture) { const c = capture; capture = null; c.resolve(outputs); } return { captured: true, stale: true }; }
    const pdfs = outputs.filter(o => /\.pdf$/i.test(o.name) && (!o.type || /pdf/.test(o.type)));
    const main = opts.primary != null ? outputs[opts.primary] : outputs.length === 1 ? outputs[0] : null;
    const one = main && /\.pdf$/i.test(main.name) ? main : pdfs.length === 1 && outputs.length === 1 ? pdfs[0] : null;
    let pushed = false;
    const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false; return true; };
    if (one && EDITS.has(Stato.strumento) && S && fromSession && same(one.bytes, cur()?.bytes)) { markClean(); if (capture) { const c = capture; capture = null; c.resolve(outputs); return { captured: true }; } return { captured: false, pushed: false, unchanged: true }; }
    if (one && EDITS.has(Stato.strumento)) {
      if (S && fromSession) push(one.bytes, one.name, Stato.strumento);
      else { start(Object.assign(new Uint8Array(one.bytes), { name: one.name }), VLABEL[Stato.strumento] || 'Documento'); fromSession = true; }
      markClean(); pushed = true;
    }
    if (capture) { const c = capture; capture = null; c.resolve(outputs); return { captured: true }; }
    return { captured: false, pushed, quick: pushed && QUICK.has(Stato.strumento) && !window.__resultModal };
  }
  /* passa a un altro strumento con il documento attivo */
  async function go(id) {
    if (!TOOLS[id]) { nav(''); return; }
    if (id === Stato.strumento || going) return;
    going = true;
    try {
      if (Stato.strumento) { const ok = await applyPending(id); if (!ok) return; }
      if (S && takesPdf(id)) handoff(id, sessionFiles());
      else { skipGuard = true; nav(id); }
    } finally { going = false; }
  }
  // prima di cambiare pagina (indietro del browser, Home, logo…): le modifiche in sospeso si applicano
  let skipGuard = false;
  async function beforeRoute() {
    if (skipGuard || pendingHandoff) { skipGuard = false; return true; }
    if (!Stato.strumento || !dirty()) return true;
    return applyPending(null);
  }
  // quando uno strumento si apre senza file e c'è un documento attivo, lo usa
  function preloadFor(id) { if (!S || !takesPdf(id)) return null; return sessionFiles(); }
  // file caricati in uno strumento: un solo PDF diventa il documento attivo
  function loaded(id, files) {
    if (files._fromSession) { fromSession = true; return; }
    if (files.length === 1 && kindOf(files[0]) === 'pdf' && takesPdf(id)) { fromSession = true; return start(files[0]); }
    fromSession = false;
    // più file (o file non PDF) in uno strumento: entrano nel progetto
    if (typeof Projects !== 'undefined' && files.length && !files._fromProject) Projects.addFiles(files);
  }
  // nuovo file al posto del documento aperto: conferma se ci sono versioni
  function confirmReplace() {
    if (!many() && !dirty()) return Promise.resolve(true);
    return new Promise(res => {
      let done = false; const fin = v => { if (done) return; done = true; res(v); };
      const m = modal([h('h3', {}, 'Chiudere il documento aperto?'),
        h('p', {}, `«${cur().name}» ha ${plural(S.versions.length, 'versione', 'versioni')}. Se ti serve, scarica prima la versione attuale.`),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
          h('button', { class: 'btn', onclick: () => { fin(false); m.close(); } }, 'Annulla'),
          h('button', { class: 'btn', onclick: async () => { await downloadCurrent(); fin(true); m.close(); } }, ic('download', 15), 'Scarica e chiudi'),
          h('button', { class: 'btn primary', onclick: () => { fin(true); m.close(); } }, 'Chiudi documento'))], { width: 480, onClose: () => fin(false) });
    });
  }
  async function closeDoc() { if (!(await confirmReplace())) return false; end(); return true; }

  /* —— download —— */
  async function downloadCurrent() {
    if (Stato.strumento && dirty()) { const ok = await applyPending(null); if (!ok) return; }
    const v = cur(); if (!v) return;
    download(v.bytes, versionName(v), 'application/pdf');
  }
  const versionName = v => S.versions[0] === v ? v.name : `${stripExt(v.name)}-v${S.versions.indexOf(v) + 1}.pdf`;

  /* —— azioni rapide sulla pagina, da qualunque strumento —— */
  const curPage = () => { const V = typeof Viewer !== 'undefined' ? Viewer.current : null; return V && V.el?.isConnected ? V.page : 1; };
  async function pageAction(kind, n) {
    if (!S) return;
    if (Stato.strumento) { const ok = await applyPending(null); if (!ok) return; }
    const res = await withBusy('Aggiornamento del documento…', async () => {
      const src = await loadLib(cur().bytes);
      const N = src.getPageCount(); const i = clamp(n, 1, N) - 1;
      let label, show = i + 1;
      if (kind === 'rotr' || kind === 'rotl') { const p = src.getPage(i); p.setRotation(degrees((((p.getRotation().angle + (kind === 'rotr' ? 90 : -90)) % 360) + 360) % 360)); label = `Pagina ${i + 1} ruotata`; }
      else if (kind === 'blank') { const p = src.getPage(i); const { width, height } = p.getSize(); const r = p.getRotation().angle % 180 ? [height, width] : [width, height]; src.insertPage(i + 1, r); label = `Pagina bianca dopo la ${i + 1}`; show = i + 2; }
      else if (kind === 'dup') { const [cp] = await src.copyPages(src, [i]); src.insertPage(i + 1, cp); label = `Pagina ${i + 1} duplicata`; show = i + 2; }
      else if (kind === 'del') { if (N <= 1) throw new Error('Il documento non può restare senza pagine'); src.removePage(i); label = `Pagina ${i + 1} eliminata`; show = Math.min(i + 1, N - 1); }
      return { bytes: await saveDoc(src), label, show };
    });
    if (!res) return;
    push(res.bytes, cur().name, 'ordina', res.label);
    toast(`v${S.versions.length} · ${res.label}`);
    wantPage = res.show; wantGen = Stato.gen + 1;
    if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, sessionFiles());
  }
  function moreMenu() {
    const v = cur(); let m;
    const item = (icn, t, fn, cls = '') => h('button', { class: 'pm-a ' + cls, onclick: () => { m.close(); fn(); } }, ic(icn, 17), t);
    m = modal([h('h3', { class: 'db-m-name' }, v.name),
      h('p', { class: 'muted small', style: { margin: '2px 0 12px' } }, `${many() ? `Versione ${S.cur + 1} di ${S.versions.length} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`),
      h('div', { class: 'pm-list' },
        typeof Apri !== 'undefined' && Apri.ha() ? item('eye', 'Torna alla visualizzazione del file', () => Apri.torna()) : null,
        item('blank', 'Azioni sulla pagina (ruota, aggiungi, duplica, elimina)', () => pageMenu()),
        many() ? item('clock', 'Versioni del documento', () => showHistory()) : null,
        item('count', 'Conta parole e caratteri', () => contaParole(cur())),
        item('download', 'Scarica la versione attuale', downloadCurrent),
        item('x', 'Chiudi il documento', async () => { if (await closeDoc()) { skipGuard = true; nav(''); } }, 'danger'))], { width: 440 });
  }
  function pageMenu(anchor) {
    const N = cur().pages || 1;
    const inp = h('input', { class: 'input', type: 'number', min: 1, max: N, value: Math.min(curPage(), N), style: { width: '76px' } });
    const go2 = k => { const n = parseInt(inp.value) || 1; m.close(); pageAction(k, n); };
    const act = (k, icn, t, cls = '') => h('button', { class: 'pm-a ' + cls, onclick: () => go2(k) }, ic(icn, 17), t);
    const m = modal([h('h3', {}, 'Azioni sulla pagina'),
      h('div', { class: 'row', style: { margin: '12px 0 14px' } }, h('span', { class: 'small', style: { fontWeight: 650 } }, 'Pagina'), inp, h('span', { class: 'muted small' }, `di ${N}`)),
      h('div', { class: 'pm-grid' },
        act('rotr', 'rotate', 'Ruota a destra'), act('rotl', 'rotl', 'Ruota a sinistra'),
        act('blank', 'blank', 'Pagina bianca dopo'), act('dup', 'copy', 'Duplica'),
        act('del', 'trash', 'Elimina pagina', 'danger')),
      h('p', { class: 'muted small', style: { margin: '12px 0 0' } }, 'Le modifiche in corso vengono applicate prima; ogni azione crea una versione che puoi annullare.')], { width: 440 });
    setTimeout(() => inp.select(), 50);
  }
  let wantGen = -1;
  const takeWantPage = () => { if (Stato.gen !== wantGen) return null; const p = wantPage; wantPage = null; return p; };

  /* —— barra del documento (in ogni strumento PDF) —— */
  function bar(id) {
    if (!S || !takesPdf(id)) return null;
    const el = h('div', { class: 'docbar' });
    const draw = () => {
      if (!S) { el.remove(); return; }
      const v = cur();
      const tools = h('div', { class: 'db-tools', role: 'toolbar', 'aria-label': 'Passa a un altro strumento' }, BAR.flatMap(([g, ids], gi) => [gi ? h('span', { class: 'db-sep' }) : null, ...ids.map(t => h('button', { class: 'db-t' + (t === id ? ' on' : ''), style: { '--hue': TOOLS[t].hue }, 'data-tip': TOOLS[t].title, 'aria-label': TOOLS[t].title, 'aria-current': t === id ? 'page' : null, onclick: () => go(t) }, ic(TOOLS[t].icon, 15), h('span', { class: 'db-tl' }, TOOLS[t].short)))]).filter(Boolean));
      // telefono: la fascia dello strumento è nascosta, quindi il ritorno al file aperto con file360 sta qui, per primo
      const vis = typeof Apri !== 'undefined' && Apri.ha() ? h('button', { class: 'btn sm db-vis', title: 'Torna al file che stavi guardando', 'aria-label': 'Torna alla visualizzazione', onclick: () => Apri.torna() }, ic('eye', 16), h('span', {}, 'Torna')) : null;
      el.replaceChildren(vis,
        h('div', { class: 'db-doc' },
          h('span', { class: 'db-ic' }, ic('file', 16)),
          h('div', { class: 'db-name' }, h('b', { title: v.name }, v.name), h('span', {}, `${many() ? `v${S.cur + 1} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''}`))),
        tools,
        h('div', { class: 'db-acts' },
          h('button', { class: 'btn sm ghost', title: 'Azioni sulla pagina: ruota, pagina bianca, duplica, elimina', 'aria-label': 'Azioni sulla pagina', onclick: e => pageMenu(e.currentTarget) }, ic('blank', 15), h('span', { class: 'db-l' }, 'Pagina')),
          many() ? h('button', { class: 'btn sm ghost', title: 'Cronologia delle versioni', 'aria-label': 'Versioni', onclick: () => showHistory() }, ic('clock', 15), h('span', { class: 'db-l' }, 'Versioni')) : null,
          h('button', { class: 'btn sm ghost', title: 'Parole e caratteri del documento', 'aria-label': 'Conta parole e caratteri', onclick: () => contaParole(cur()) }, ic('count', 15), h('span', { class: 'db-l' }, 'Parole')),
          h('button', { class: 'btn sm db-dl', title: 'Scarica la versione attuale', 'aria-label': 'Scarica', onclick: downloadCurrent }, ic('download', 15), h('span', { class: 'db-l' }, 'Scarica')),
          h('button', { class: 'icon-btn db-x', title: 'Chiudi il documento', 'aria-label': 'Chiudi il documento', onclick: async () => { if (await closeDoc()) { skipGuard = true; nav(''); } } }, ic('x', 16)),
          // telefono: nome del file e azioni meno frequenti in un menu, così la barra sta su una riga e il documento ha più spazio
          h('button', { class: 'icon-btn db-more', title: 'Documento: nome, pagine, versioni, chiudi', 'aria-label': 'Altre azioni sul documento', 'aria-haspopup': 'dialog', onclick: () => moreMenu() }, ic('more', 18))));
      requestAnimationFrame(() => { const on = tools.querySelector('.db-t.on'); if (on && tools.scrollWidth > tools.clientWidth) { const r = on.getBoundingClientRect(), t = tools.getBoundingClientRect(); tools.scrollLeft += r.left - t.left - (t.width - r.width) / 2; } });
    };
    draw();
    listeners.add(draw); onLeave(() => listeners.delete(draw));
    return el;
  }
  async function resume(i) {
    if (Stato.strumento && dirty()) { const ok = await applyPending(null); if (!ok) return; }
    S.cur = i; markClean(); changed();
    if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, sessionFiles());
  }
  // i passaggi fatti sul documento che una ricetta sa ripetere
  const RECIPE_OF = { comprimi: ['compress', { mode: 'media' }], ocr: ['ocr', {}], pdfa: ['pdfa', { part: 1 }], numeri: ['numbers', {}], impagina: ['a4', {}], migliora: null };
  function showHistory() {
    // i passaggi che una ricetta sa ripetere vengono dal modulo delle ricette: arriva in un attimo, poi si apre
    if (!Moduli.RicetteCorpo && !showHistory.prova) { showHistory.prova = true; Ricette.corpo().catch(() => { }).finally(showHistory); return; }
    const R = Moduli.RicetteCorpo;
    const rows = S.versions.map((v, i) => ({ v, i })).reverse();
    const rsteps = S.versions.map(v => RECIPE_OF[v.tool]).filter(Boolean).map(([id, p]) => ({ id, p: { ...(R ? R.STEPS[id]?.def : {}), ...p } }));
    const m = modal([h('h3', {}, 'Versioni del documento'),
      h('p', { class: 'muted small', style: { marginTop: '4px' } }, 'Ogni modifica applicata crea una versione. Puoi riprenderne una precedente o scaricarla.'),
      h('div', { class: 'ver-list' }, rows.map(({ v, i }) => h('div', { class: 'ver' + (i === S.cur ? ' on' : '') },
        h('span', { class: 'ver-n' }, String(i + 1)),
        h('div', { class: 'ver-t' }, h('b', {}, v.label), h('span', { class: 'small muted' }, `${v.at.toLocaleTimeString('it-IT')}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`)),
        i === S.cur ? h('span', { class: 'ver-cur' }, 'In uso') : h('button', { class: 'btn sm', onclick: () => { m.close(); resume(i); } }, 'Riprendi'),
        h('button', { class: 'icon-btn', title: 'Anteprima di questa versione', 'aria-label': 'Anteprima di questa versione', onclick: () => Preview.open({ bytes: v.bytes, name: versionName(v) }) }, ic('eye', 16)),
        h('button', { class: 'icon-btn', title: 'Scarica questa versione', 'aria-label': 'Scarica questa versione', onclick: () => download(v.bytes, versionName(v), 'application/pdf') }, ic('download', 16))))),
      rsteps.length && R ? h('div', { class: 'ver-rec' }, h('span', { class: 'muted small' }, `Rifai spesso questi passaggi (${rsteps.map(x => R.STEPS[x.id].label.toLowerCase()).join(', ')})?`),
        h('button', { class: 'btn sm', onclick: () => { m.close(); Ricette.editor({ name: '', steps: rsteps }, () => toast('La trovi in «Ricette»')); } }, ic('recipe', 15), 'Salvali come ricetta')) : null], { width: 560 });
  }
  /* avviso dopo un ritocco (al posto della finestra): scarica o annulla */
  // strumenti che ripartono dalla nuova versione dopo l'applicazione (così non restano modifiche «in sospeso»)
  const RELOAD = new Set(['ruota', 'ordina', 'numeri', 'oscura']);
  /* dopo un ritocco che ha creato una nuova versione: alla chiusura della finestra lo strumento riparte da quella versione */
  function reloader(force = false) {
    if (!force && !RELOAD.has(Stato.strumento)) return null;
    const tool = Stato.strumento, gen = Stato.gen, V = typeof Viewer !== 'undefined' ? Viewer.current : null, page = V && V.el?.isConnected ? V.page : null;
    return () => setTimeout(() => { if (Stato.strumento !== tool || Stato.gen !== gen || !S) return; if (page) { wantPage = page; wantGen = Stato.gen + 1; } handoff(tool, sessionFiles()); }, 0);
  }
  function quickToast() {
    const v = cur(), n = S.versions.length;
    if (RELOAD.has(Stato.strumento)) { const V = typeof Viewer !== 'undefined' ? Viewer.current : null; if (V && V.el?.isConnected) { wantPage = V.page; wantGen = Stato.gen + 1; } setTimeout(() => handoff(Stato.strumento, sessionFiles()), 0); }
    setTimeout(() => toastActions(`v${n} · ${v.label}`, [
      ['Anteprima', () => Preview.open({ bytes: v.bytes, name: versionName(v) })],
      ['Scarica', () => download(v.bytes, versionName(v), 'application/pdf')],
      n > 1 ? ['Annulla', () => resume(n - 2)] : null,
    ].filter(Boolean)), 30);
  }

  /* —— risultato: cosa dice la finestra —— */
  function resultNote(pushed) {
    if (!pushed || !S) return null;
    const n = S.versions.length;
    return h('div', { class: 'flow-res' }, ic('layers', 17),
      h('div', { class: 'flow-res-t' }, h('b', {}, `Documento aggiornato · versione ${n}`), h('div', { class: 'small muted' }, 'Puoi continuare con un altro strumento: lavora su questa versione. Tutte le versioni restano nel progetto.')),
      n > 1 ? h('div', { class: 'flow-res-a' },
        h('button', { class: 'btn sm flow-undo', title: `Non ti piace? Torna a «${S.versions[n - 2].label}»`, onclick: () => { closeAllModals(); resume(n - 2); toast(`Tornato alla versione ${n - 1} · ${S.versions[n - 2].label}`); } }, ic('undo', 15), `Torna alla v${n - 1}`),
        n > 2 ? h('button', { class: 'linkish small', onclick: () => { closeAllModals(); showHistory(); } }, 'Tutte le versioni') : null) : null);
  }
  /* —— «Continua con questo file»: dopo uno strumento, si prosegue sul documento aggiornato ——
     cosa noto nella nuova versione (con il suo strumento), i passi più utili, e tutte le funzioni del documento aperto
     (con la ricerca) a un clic. Per i file che non diventano una versione (Word, Excel, più file) le funzioni che li
     accettano, tutte. */
  function continua(closeModal, outputs = null) {
    const chip = (id, fn) => h('button', { type: 'button', class: 'chip', dataset: { id }, style: { '--hue': TOOLS[id].hue }, onclick: fn }, ic(TOOLS[id].icon, 14), TOOLS[id].short);
    const rel = ((typeof SEO !== 'undefined' && SEO.P[Stato.strumento]?.rel) || []);
    if (S && !outputs) {
      const v = cur(), tutte = compatibili([{ name: v.name, type: 'application/pdf' }]).filter(t => t !== Stato.strumento);
      const first = [...new Set([...rel, 'comprimi', 'modifica', 'pdfa', 'unisci', 'word', 'oscura'])].filter(t => tutte.includes(t)).slice(0, 6);
      const noto = h('div', { class: 'cf-noto', 'aria-live': 'polite' });
      {
        let visto = false, attese = 0;
        const paint = (f, DocInsight) => {
          if (noto.isConnected) visto = true; else { if (!visto && attese++ < 120) requestAnimationFrame(() => paint(f, DocInsight)); return; }
          const adv = DocInsight.advise(f).filter(a => a.tool !== Stato.strumento && TOOLS[a.tool]).slice(0, 3);
          noto.replaceChildren(...(!f.done ? [h('div', { class: 'cf-wait small muted' }, h('span', { class: 'jp-spin' }), 'Guardo la nuova versione…')] : adv.map(a =>
            h('div', { class: 'cf-row', style: { '--hue': TOOLS[a.tool].hue } }, h('span', { class: 't-ic' }, ic(TOOLS[a.tool].icon, 15)), h('span', { class: 'cf-t' }, a.text),
              h('button', { type: 'button', class: 'btn sm', onclick: () => { closeModal(); go(a.tool); } }, a.cta, ic('arrow', 14))))));
        };
        const sub = osservaDoc(v.bytes, paint); onLeave(() => sub.off());
      }
      return h('section', { class: 'res-next cf', 'aria-labelledby': 'cf-h' },
        h('div', { class: 'cf-head' }, h('h4', { id: 'cf-h' }, ic('layers', 16), 'Continua con questo file'), h('span', { class: 'small muted' }, `il documento aggiornato, versione ${S.versions.length}`)),
        noto,
        h('div', { class: 'chips' }, first.map(id => chip(id, () => { closeModal(); go(id); })),
          h('button', { type: 'button', class: 'chip cf-all', onclick: () => { closeModal(); skipGuard = true; nav(''); } }, ic('grid', 14), `Tutte le ${tutte.length} funzioni`, ic('arrow', 13))));
    }
    // file prodotti che non sono una versione del documento: ogni funzione che li accetta, con quel file
    const L = (outputs || []).filter(o => o?.bytes?.length);
    if (!L.length) return null;
    const files = L.map(o => new File([o.bytes], o.name, { type: o.type || (/\.pdf$/i.test(o.name) ? 'application/pdf' : '') }));
    const tutte = compatibili(files).filter(t => t !== Stato.strumento && t !== 'passa');
    if (!tutte.length) return null;
    const first = [...new Set([...rel, 'comprimi', 'unisci', 'modifica', 'pdfa', 'oscura', 'officepdf'])].filter(t => tutte.includes(t)).slice(0, 6), rest = tutte.filter(t => !first.includes(t));
    const usa = id => { closeModal(); const t = TOOLS[id], ok = files.filter(f => accetta(id, f)); handoff(id, t.multiple ? ok : ok[0]); };
    const box = h('div', { class: 'chips' }, (first.length ? first : tutte.slice(0, 6)).map(id => chip(id, () => usa(id))));
    const resto = first.length ? rest : tutte.slice(6);
    if (resto.length) box.append(h('button', { type: 'button', class: 'chip more', onclick: e => { e.currentTarget.replaceWith(...resto.map(id => chip(id, () => usa(id)))); } }, `Tutte le altre ${resto.length}…`));
    return h('section', { class: 'res-next cf', 'aria-labelledby': 'cf-h' },
      h('div', { class: 'cf-head' }, h('h4', { id: 'cf-h' }, ic('layers', 16), L.length === 1 ? 'Continua con questo file' : 'Continua con questi file'), h('span', { class: 'small muted' }, L.length === 1 ? L[0].name : `${L.length} file`)),
      box);
  }
  function nextChips(closeModal) {
    if (!S) return null;
    return h('div', { class: 'res-next' },
      h('div', { class: 'sec-t' }, 'Cosa fare dopo'),
      (() => {
        // prima i passi successivi più utili per questo strumento, poi gli altri a richiesta
        const all = BAR.flatMap(g => g[1]).filter(t => t !== Stato.strumento);
        const rel = ((typeof SEO !== 'undefined' && SEO.P[Stato.strumento]?.rel) || []).filter(t => all.includes(t));
        const first = [...new Set([...rel, ...['comprimi', 'modifica', 'pdfa', 'unisci', 'word', 'oscura'].filter(t => all.includes(t))])].slice(0, 6);
        const chip = t => h('button', { class: 'chip', style: { '--hue': TOOLS[t].hue }, onclick: () => { closeModal(); go(t); } }, ic(TOOLS[t].icon, 14), TOOLS[t].short);
        const rest = all.filter(t => !first.includes(t));
        const box = h('div', { class: 'chips' }, first.map(chip));
        if (rest.length) box.append(h('button', { class: 'chip more', onclick: e => { e.currentTarget.replaceWith(...rest.map(chip)); } }, `Altri ${rest.length}…`));
        return box;
      })());
  }

  /* —— home: carica e scegli —— */
  function suggest(files) {
    const ks = files.map(kindOf), has = k => ks.includes(k);
    const pdfs = ks.filter(k => k === 'pdf' || k === 'p7m').length, imgs = ks.filter(k => k === 'img').length;
    const out = [];
    const add = (...ids) => ids.forEach(id => { if (TOOLS[id] && !out.includes(id)) out.push(id); });
    if (has('fattura')) add('fatture');
    if (has('xbrl') || files.some(f => /\.xbrl\.p7m$/i.test(f.name))) add('analisi', 'xbrl');
    if (has('zip')) add('dividizip', 'xbrl');
    if (has('p7m')) add('firme');
    if (pdfs + imgs > 1) add('unisci');
    if (imgs && !pdfs) add('immagini', 'ocr', 'excel', 'word');
    if (pdfs) add('comprimi', 'pdfa', 'modifica', 'excel', 'word', 'ocr', 'ordina');
    if (imgs && pdfs) add('immagini');
    // file di ogni tipo (o tanti file): metterli in uno ZIP
    if (files.length > 1 || ks.some(k => !['pdf', 'p7m', 'img', 'fattura', 'xbrl'].includes(k))) add('dividizip');
    return out;
  }
  /* tutte le funzioni che accettano questi file (per tipo riconosciuto, poi per estensione) */
  const NON_SUL_FILE = new Set(['passa', 'contratto']);
  const PER_TIPO = { fattura: ['fatture', 'vendite', 'incassi', 'qrsepa'], xbrl: ['analisi', 'xbrl'], zip: ['dividizip', 'xbrl', 'analisi'], p7m: ['firme'], rcc: [] };
  function accetta(id, f) {
    const t = TOOLS[id]; if (!t || NON_SUL_FILE.has(id)) return false;
    const k = kindOf(f), n = (f.name || '').toLowerCase();
    if (PER_TIPO[k]) return PER_TIPO[k].includes(id) || (id === 'firme' && /\.p7m$/.test(n));
    if (k === 'pdf' && (id === 'firme' || !takesPdf(id))) return id === 'firme';
    return (t.accept || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean).some(x =>
      x === 'image/*' ? isImage(f) : x.startsWith('.') ? n.endsWith(x) : (f.type || '').toLowerCase() === x);
  }
  const compatibili = files => Object.keys(TOOLS).filter(id => files.some(f => accetta(id, f)));
  function toolCard(id, onClick) {
    const t = TOOLS[id];
    const b = h('button', { class: 'wb-tool', style: { '--hue': t.hue }, onclick: onClick },
      h('span', { class: 'led', 'aria-hidden': 'true' }),
      h('span', { class: 't-ic' }, ic(t.icon, 20)), h('span', { class: 'wb-tt' }, h('b', {}, t.title), h('span', { class: 'small muted' }, SHORT_DESC[id] || t.desc)), h('span', { class: 'wb-go' }, ic('arrow', 16)));
    return typeof starWrap === 'function' && typeof Favs !== 'undefined' ? starWrap(b, id) : b;
  }
  // i file scelti o lasciati sull'orbita della home arrivano al riquadro del file, come se li avessi messi lì
  let homeAddFn = null;
  function homePanel() {
    const box = h('section', { class: 'wb', 'aria-label': 'Carica un file' });
    const input = h('input', { type: 'file', multiple: true, hidden: true, class: 'wb-input', onchange: () => { addFiles([...input.files]); input.value = ''; } });
    async function addFiles(list) {
      if (!list.length) return;
      // un solo PDF: diventa il documento attivo; altrimenti restano sul banco finché non scegli lo strumento
      if (S && !(await confirmReplace())) return;
      if (typeof Counter !== 'undefined') Counter.files(list);
      await Promise.all(list.map(sniff));
      if (list.length === 1 && kindOf(list[0]) === 'pdf') { WB = []; await start(list[0]); }
      else { end(); if (typeof Projects !== 'undefined') { if (!WB.length) await Projects.close(); Projects.addFiles(list); } WB = [...WB, ...list]; }
      draw(); requestAnimationFrame(() => (box.closest('.orb-hero') || box).scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    homeAddFn = addFiles;
    box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
    box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('over'); });
    box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); addFiles([...e.dataTransfer.files]); });
    const thumb = async (cv, bytes) => {
      try { const d = await pdfDocument({ data: bytes.slice() }).promise; const p = await d.getPage(1); const v0 = p.getViewport({ scale: 1 }); const v = p.getViewport({ scale: 132 / v0.width * (window.devicePixelRatio || 1) }); cv.width = v.width; cv.height = v.height; await p.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise; d.destroy(); } catch (e) { console.warn(e); }
    };
    function grouped(onPick, only = null) {
      const favs = typeof Favs !== 'undefined' ? Favs.list().filter(id => !only || only.includes(id)) : [];
      const fav = favs.length ? h('div', { class: 'wb-group favs', style: { '--cat': '#D98A00' } }, h('div', { class: 'wb-gt' }, ic('star', 13), 'Preferiti'), h('div', { class: 'wb-tools' }, favs.map(id => toolCard(id, () => onPick(id))))) : null;
      return [fav, ...GROUPS.map(([label, ids, sub]) => {
        const list = ids.filter(id => (!only || only.includes(id)) && !favs.includes(id));
        if (!list.length) return null;
        const cs = typeof CAT_STYLE !== 'undefined' ? CAT_STYLE[label] : null;
        return h('div', { class: 'wb-group' + (label === FISCAL_GROUP ? ' fiscal' : '') + (cs ? '' : ' plain'), style: cs ? { '--cat': cs[0] } : null }, h('div', { class: 'wb-gt' }, cs ? h('i', { class: 'tcat-dot', 'aria-hidden': 'true' }) : null, cs ? cs[1] : label, sub && !cs ? h('span', {}, sub) : null), h('div', { class: 'wb-tools' }, list.map(id => toolCard(id, () => onPick(id)))));
      })].filter(Boolean);
    }
    function funzioni(ids, onPick, cosa, primi = []) {
      if (!ids.length) return h('p', { class: 'wb-none' }, 'Nessuno strumento lavora su questo tipo di file. Cerca tra tutti i servizi qui sotto.');
      if (typeof Orbita !== 'undefined' && Orbita.funzioni) return Orbita.funzioni(ids, onPick, cosa, primi);
      return h('div', {}, h('div', { class: 'wb-q' }, 'Cosa vuoi fare?'), ...grouped(onPick, ids));
    }
    function draw() {
      if (S) {
        const v = cur();
        const cv = h('canvas', { class: 'wb-thumb' });
        thumb(cv, v.bytes);
        box.replaceChildren(
          h('div', { class: 'wb-doc' },
            h('div', { class: 'wb-thumbw' }, cv),
            h('div', { class: 'wb-docinfo' },
              h('span', { class: 'wb-k' }, 'Documento aperto'),
              h('h2', { title: v.name }, v.name),
              h('p', { class: 'muted small' }, [v.pages ? plural(v.pages, 'pagina', 'pagine') : null, fmtSize(v.bytes.length), S.versions.length > 1 ? `versione ${S.cur + 1} (${v.label})` : null].filter(Boolean).join(' · ')),
              h('p', { class: 'wb-hint' }, 'Il documento resta aperto: passi da uno strumento all’altro e le modifiche si sommano.'),
              h('div', { class: 'row wb-docacts' },
                h('button', { class: 'btn sm', onclick: downloadCurrent }, ic('download', 15), 'Scarica'),
                h('button', { class: 'btn sm ghost', onclick: () => input.click() }, ic('upload', 15), 'Apri un altro file'),
                h('button', { class: 'btn sm ghost', onclick: async () => { if (await closeDoc()) { WB = []; draw(); } } }, ic('x', 15), 'Chiudi'), input))),
          insightBox(v),
          funzioni(compatibili([{ name: v.name, type: 'application/pdf' }]), id => go(id), 'questo PDF'));
        return;
      }
      if (WB.length) {
        const kinds = WB.map(kindOf);
        const sug = suggest(WB);
        box.replaceChildren(
          h('div', { class: 'wb-head' }, h('div', {}, h('span', { class: 'wb-k' }, 'File caricati'), h('h2', {}, `Cosa vuoi fare con ${WB.length === 1 ? 'questo file' : `questi ${WB.length} file`}?`)),
            h('button', { class: 'btn ghost sm', onclick: () => { WB = []; if (typeof Projects !== 'undefined') Projects.close(); draw(); } }, ic('x', 15), 'Ricomincia')),
          h('div', { class: 'wb-files' }, WB.map((f, i) => h('div', { class: 'wb-file' },
            h('i', { class: 'wb-ext', style: { background: KIND_COLOR[kinds[i]] } }, (f.name.match(/\.([a-z0-9]{2,4})$/i)?.[1] || '?').toUpperCase()),
            h('div', { class: 'wb-fn' }, h('b', { title: f.name }, f.name), h('span', { class: 'small muted' }, `${KIND_LABEL[kinds[i]]} · ${fmtSize(f.size)}`)),
            iconBtn('x', 'Togli', () => { WB.splice(i, 1); draw(); }))),
            h('button', { class: 'wb-add', onclick: () => input.click() }, ic('plus', 16), 'Aggiungi file'), input),
          funzioni(compatibili(WB), id => openWith(id), WB.length === 1 ? 'questo file' : 'questi file', sug));
        return;
      }
      const dz = h('div', { class: 'wb-drop', onclick: () => input.click() },
        h('div', { class: 'dz-ic' }, ic('upload', 30)),
        h('div', {}, h('h2', { class: 'dz-t' }, h('span', { class: 'dz-mouse' }, 'Trascina qui il tuo file'), h('span', { class: 'dz-touch' }, 'Apri un documento')),
          h('p', {}, 'PDF, foto, bilanci XBRL, file firmati .p7m. Poi scegli cosa farci, uno strumento alla volta.', IS_TOUCH ? null : h('span', { class: 'dz-kbd' }, ' Premi ', h('kbd', {}, /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K'), ' per cercare uno strumento.'))),
        h('button', { type: 'button', class: 'btn primary dz-pick' }, ic('file', 18), 'Scegli il file'),
        cameraButton(f => addFiles(f), { label: 'Fotografa un documento' }),
        typeof Cloud !== 'undefined' ? h('button', { class: 'btn sm ghost dz-cloud cloud-btn', title: 'Apri dal cloud', onclick: async e => { e.stopPropagation(); const f = await Cloud.pick({ multiple: true }); if (f?.length) addFiles(f); } }, ic('cloud', 15), 'Apri dal cloud') : null,
        h('span', { class: 'dz-note' }, ic('shield', 14), IS_SITE ? 'Elaborato nel browser, senza caricamenti su un server' : 'Resta sul tuo dispositivo: nessun caricamento online'), input);
      // l'animazione arriva col suo modulo (fuori dall'avvio): se non c'è ancora, la pagina si ridisegna appena arriva
      if (!Moduli.Promo) carica('Promo').then(() => { if (box.isConnected && !box.querySelector('.wb-start.with-pv')) draw(); }).catch(() => { });
      const pv = Moduli.Promo?.card('flow', { hue: 'var(--accent)', title: 'file360' }) || null;
      const rs = typeof Resume !== 'undefined' ? Resume.card(() => draw()) : null;
      const quick = quickChips();
      box.replaceChildren(...[typeof InstallTip !== 'undefined' ? InstallTip.el() : null, rs, quick, h('div', { class: 'wb-start' + (pv ? ' with-pv' : '') }, dz, pv)].filter(Boolean));
    }
    // i preferiti sopra il riquadro: la sezione c'è solo quando hai messo almeno una stellina
    function quickChips() {
      const favs = (typeof Favs !== 'undefined' ? Favs.list() : []).filter(id => TOOLS[id]);
      if (!favs.length) return null;
      return h('section', { class: 'home-favs', 'aria-labelledby': 'hf-h' },
        h('div', { class: 'hf-head' }, h('h2', { id: 'hf-h' }, ic('star', 14), 'I tuoi preferiti'), h('span', { class: 'hf-sub' }, plural(favs.length, 'strumento', 'strumenti') + ' · la stellina nell’elenco li toglie')),
        h('div', { class: 'hf-l' }, favs.map(id => {
          const t = TOOLS[id];
          const a = h('a', { class: 'hf-t', href: urlFor(id), draggable: 'false', dataset: { id }, style: { '--hue': t.hue }, title: t.desc,
            onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(id); } },
            h('span', { class: 'led', 'aria-hidden': 'true' }), h('span', { class: 't-ic', 'aria-hidden': 'true' }, ic(t.icon, 18)), h('span', { class: 'hf-n' }, t.title));
          if (typeof dropOpens === 'function') dropOpens(a, id);
          return a;
        })));
    }
    /* —— riconoscimento al caricamento: cosa ho notato e cosa conviene fare —— */
    let insOff = null;
    function insightBox(v) {
      insOff?.(); insOff = null;
      const box2 = h('div', { class: 'wb-ins', 'aria-live': 'polite' });
      // l'analisi già pronta (versione già vista) arriva subito, prima che il riquadro sia sulla pagina: si aspetta che
      // ci sia, invece di perderla (era il riquadro vuoto dopo Ruota, Proteggi, Oscura…); un riquadro già tolto si ignora
      let visto = false, attese = 0;
      const paint = (f, DocInsight) => {
        if (box2.isConnected) visto = true;
        else { if (!visto && attese++ < 120) requestAnimationFrame(() => paint(f, DocInsight)); return; }
        const adv = DocInsight.advise(f), sum = DocInsight.summary(f);
        box2.replaceChildren(
          h('div', { class: 'wb-ins-h' }, f.done ? ic('check', 15, 2.6) : h('span', { class: 'jp-spin' }),
            h('b', {}, f.done ? (adv.length ? 'Cosa ho notato' : 'Nessun intervento necessario') : 'Analisi del documento…'),
            sum ? h('span', { class: 'muted small' }, sum) : null),
          ...adv.slice(0, 6).map(a => h('div', { class: 'wb-ins-row', style: { '--hue': TOOLS[a.tool].hue } },
            h('span', { class: 't-ic' }, ic(TOOLS[a.tool].icon, 17)),
            h('span', { class: 'wb-ins-t' }, a.text),
            h('button', { class: 'btn sm', onclick: () => go(a.tool) }, a.cta, ic('arrow', 14)))),
          ...(f.done && !adv.length ? [h('div', { class: 'muted small', style: { padding: '2px 4px 4px' } }, 'Il documento ha già il testo, nessuna pagina storta, un peso contenuto: scegli tu cosa fare.')] : []));
      };
      const sub = osservaDoc(v.bytes, paint);
      insOff = sub.off;
      return box2;
    }
    function openWith(id) {
      const t = TOOLS[id];
      const usable = WB.filter(f => t.anyFile || isPdf(f) || (/image/.test(t.accept) && isImage(f)));
      if (!usable.length) return toast(`${t.title} non lavora con questi file.`, 'error');
      if (!t.multiple && usable.length > 1) toast(`${t.short} lavora su un file alla volta: apro «${usable[0].name}».`);
      WB = [];
      handoff(id, t.multiple ? usable : [usable[0]]);
    }
    draw();
    const redraw = () => { if (box.isConnected) draw(); };
    listeners.add(redraw); onLeave(() => listeners.delete(redraw));
    // preferiti cambiati: si riordinano le schede (con il documento aperto) o l'accesso rapido
    const favRedraw = () => { if (!box.isConnected) return; if (S || WB.length) draw(); else { const q = box.querySelector('.home-favs'), n = quickChips(); if (q && n) q.replaceWith(n); else if (q) q.remove(); else if (n) box.querySelector('.wb-start')?.before(n); } };
    if (typeof Favs !== 'undefined') { Favs.on(favRedraw); onLeave(() => Favs.off(favRedraw)); }
    return box;
  }
  // la versione prima dell'ultima (per confrontare il risultato con il documento di partenza)
  const prevBytes = () => S && S.cur > 0 ? S.versions[S.cur - 1].bytes : null;
  function setWorkbench(files) { WB = [...files]; changed(); }
  return { homeAdd: f => homeAddFn ? homeAddFn(f) : null, setWorkbench, showHistory: () => S && showHistory(), resumeVersion: i => S && resume(i), exportSession, importSession, draft, onChange, prevBytes, isCapturing: () => !!capture, homePanel, compatibili, onOpen, trackTool, dirty, markClean, onResult, go, beforeRoute, preloadFor, loaded, bar, resultNote, nextChips, continua, quickToast, reloader, downloadCurrent, takesPdf, kindOf, suggest, confirmReplace, closeDoc, pageAction, takeWantPage, applyPending,
    close: () => { end(); WB = []; }, active: () => !!S, state: () => S && { n: S.versions.length, cur: S.cur, labels: S.versions.map(v => v.label), tools: S.versions.map(v => v.tool), name: cur()?.name } };
})();

/* =====================================================================
   Progetti: lo spazio di lavoro che resta. Ogni volta che apri dei file nasce un progetto con
   i file caricati, tutte le versioni del documento (l'originale e ogni modifica applicata), i risultati
   prodotti e il lavoro non ancora applicato nello strumento. Tutto si salva da solo in questo browser
   (IndexedDB): chiudi la scheda, torni domani e ritrovi tutto, come in un'app di grafica.
   ===================================================================== */
export const Projects = (() => {
  const ST = 'progetti', BL = 'blobs', MAX_RESULTS = 40, MAX_AGE_OPEN = 30 * 86400e3;
  let cur = null;                 // il progetto aperto in questa scheda (solo i dati, i file sono nell'archivio)
  const keyOf = new WeakMap();    // contenuto già salvato → chiave nell'archivio (le versioni non si salvano due volte)
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const listeners = new Set();
  const changed = () => listeners.forEach(f => { try { f(); } catch { } });
  let warnedSpace = false;

  /* —— file nell'archivio —— */
  async function putBlob(bytes, type = 'application/octet-stream') {
    let k = keyOf.get(bytes); if (k) return k;
    k = newId('b'); await Store.put(BL, new Blob([bytes], { type }), k); keyOf.set(bytes, k); return k;
  }
  async function getBytes(k) { const b = await Store.get(BL, k); if (!b) return null; const u = new Uint8Array(await b.arrayBuffer()); keyOf.set(u, k); return u; }
  const keysOf = p => [...(p.versions || []), ...(p.files || []), ...(p.results || [])].map(x => x.key).filter(Boolean);
  // file che nessun progetto usa più: via
  async function gc() {
    try {
      const used = new Set((await Store.all(ST)).flatMap(keysOf)); if (cur) keysOf(cur).forEach(k => used.add(k));
      const dead = (await Store.keys(BL)).filter(k => !used.has(k));
      if (dead.length) await Store.batch(BL, o => dead.forEach(k => o.delete(k)));
    } catch (e) { console.warn('progetti: pulizia non riuscita', e); }
  }
  async function write(p) {
    p.updated = Date.now();
    try { await Store.put(ST, JSON.parse(JSON.stringify(p))); }
    catch (e) { if (Store.isQuota(e)) { if (!warnedSpace) { warnedSpace = true; Errors.show(e, { noLog: true }); } } else console.warn('progetto non salvato', e); }
    changed(); spaceCheck();
  }
  async function spaceCheck() {
    if (warnedSpace) return;
    const est = await Store.estimate(); if (!est || !est.quota) return;
    if (est.usage / est.quota > 0.85) { warnedSpace = true; toastActions('Lo spazio per i progetti sta finendo: elimina quelli che non ti servono più', [['Apri i progetti', () => nav('progetti')]], 10000); }
  }

  /* —— il progetto aperto —— */
  function create(name) {
    cur = { id: newId('p'), name: stripExt(name || 'Progetto').slice(0, 80) || 'Progetto', created: Date.now(), updated: Date.now(), open: true, cur: 0, versions: [], files: [], results: [], draft: null, lastTool: null, thumb: null };
    Store.persist();
    return cur;
  }
  // il documento del progetto è stato chiuso (la chiusura si salva con un attimo di ritardo): i file nuovi vanno in un progetto nuovo
  const ensure = name => {
    if (cur && cur.versions.length && !Flow.active()) { const p = cur; p.open = false; cur = null; lastSig = ''; write(p); }
    return cur || create(name);
  };
  // file caricati (più file, file non PDF): entrano nel progetto
  async function addFiles(list) {
    list = [...(list || [])].filter(f => f && f.size != null && f.size < 400e6);
    if (!list.length) return;
    const p = ensure(list.length === 1 ? list[0].name : `${stripExt(list[0].name)} e altri ${list.length - 1}`);
    for (const f of list) {
      if (p.files.some(x => x.name === f.name && x.size === f.size)) continue;
      try { const bytes = new Uint8Array(await f.arrayBuffer()); p.files.push({ key: await putBlob(bytes, f.type), name: f.name, size: f.size, type: f.type || '', at: Date.now() }); }
      catch (e) { console.warn('file non salvato nel progetto', e); }
    }
    if (!p.thumb) thumbFrom(p, list.find(f => isPdf(f) || isImage(f)));
    p.open = true;
    await write(p);
  }
  // risultati prodotti: si ritrovano nel progetto (gli ultimi MAX_RESULTS)
  async function addResults(outputs, tool) {
    const outs = (outputs || []).filter(o => o && o.bytes && o.bytes.length < 300e6);
    if (!outs.length) return;
    const p = ensure(Stato.input[0]?.name || outs[0].name);
    for (const o of outs) {
      try { p.results.push({ key: await putBlob(o.bytes instanceof Uint8Array ? o.bytes : new Uint8Array(o.bytes), o.type), name: o.name, size: o.bytes.length, type: o.type || '', tool: tool || null, at: Date.now() }); }
      catch (e) { console.warn('risultato non salvato nel progetto', e); }
    }
    if (p.results.length > MAX_RESULTS) p.results.splice(0, p.results.length - MAX_RESULTS);
    p.open = true;
    await write(p);
  }
  // il documento attivo (tutte le versioni) e il lavoro non applicato
  let lastSig = '', lastDraft = '', saving = null;
  async function saveDoc() {
    const s = Flow.exportSession();
    if (!s) { if (cur && lastSig) { lastSig = ''; cur.open = false; const p = cur; cur = null; await write(p); gc(); } return; }
    const sig = s.versions.map(v => `${v.bytes.length}:${v.at}`).join('|') + '#' + s.cur;
    if (sig === lastSig && cur) return;
    // un altro documento al posto di quello del progetto: il progetto si chiude (resta tra i progetti) e ne nasce uno nuovo
    if (cur && cur.versions.length && keyOf.get(s.versions[0].bytes) !== cur.versions[0].key) { cur.open = false; await write(cur); cur = null; }
    const p = ensure(s.versions[0].name);
    const prevThumbFor = p.versions[p.cur]?.key;
    p.versions = [];
    for (const v of s.versions) p.versions.push({ key: await putBlob(v.bytes, 'application/pdf'), name: v.name, label: v.label, tool: v.tool, at: +v.at, size: v.bytes.length });
    p.cur = s.cur; p.open = true; p.lastTool = Stato.strumento || p.lastTool;
    lastSig = sig;
    await write(p);
    if (p.versions[p.cur]?.key !== prevThumbFor || !p.thumb) thumbFrom(p, s.versions[s.cur].bytes);
  }
  async function saveDraft() {
    if (!cur || !Flow.active()) return;
    const d = Flow.draft(), j = d ? JSON.stringify(d) : '';
    if (j === lastDraft) return;
    lastDraft = j; cur.draft = d ? { ...d, at: Date.now() } : null;
    await write(cur);
  }
  const schedule = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(() => { saving = (saving || Promise.resolve()).then(saveDoc).then(saveDraft).catch(e => console.warn(e)); }, 600); }; })();
  // miniatura della prima pagina (o della foto) per l'elenco dei progetti
  async function thumbFrom(p, src) {
    if (!src) return;
    try {
      let c;
      if (src instanceof Uint8Array || isPdf(src)) {
        const bytes = src instanceof Uint8Array ? src : new Uint8Array(await src.arrayBuffer());
        const d = await pdfDocument({ data: bytes.slice() }).promise;
        try { const pg = await d.getPage(1), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 220 / v0.width }); c = h('canvas', { width: Math.round(v.width), height: Math.round(v.height) }); await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; } finally { d.destroy(); }
      } else { const bmp = await createImageBitmap(src); const sc = 220 / bmp.width; c = h('canvas', { width: 220, height: Math.round(bmp.height * sc) }); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); }
      p.thumb = c.toDataURL('image/jpeg', 0.7); c.width = c.height = 0;
      if (p === cur || !cur) await write(p);
    } catch (e) { console.warn('miniatura', e); }
  }

  /* —— avvio: salvataggio automatico e passaggio dalla vecchia «ripresa» —— */
  let started = false;
  async function start() {
    if (started || typeof Flow === 'undefined') return; started = true;
    Flow.onChange(schedule);
    setInterval(() => { if (!document.hidden || Busy.el) saveDraft(); }, 4000);
    addEventListener('pagehide', () => { saveDraft(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveDraft(); });
    try {
      const old = await Store.get('ripresa', 'sessione');
      if (old && old.versions?.length && Date.now() - old.at < 14 * 86400e3) {
        const d = await Store.get('ripresa', 'bozza');
        const p = { id: newId('p'), name: stripExt(old.versions[0].name), created: old.at, updated: old.at, open: true, cur: old.cur, versions: [], files: [], results: [], draft: d || null, lastTool: d?.tool || null, thumb: null };
        for (const v of old.versions) p.versions.push({ key: await putBlob(v.bytes, 'application/pdf'), name: v.name, label: v.label, tool: v.tool, at: v.at, size: v.bytes.length });
        await Store.put(ST, p); thumbFrom(p, old.versions[old.cur]?.bytes);
      }
      if (old) { await Store.del('ripresa', 'sessione'); await Store.del('ripresa', 'bozza'); }
    } catch (e) { console.warn('progetti: passaggio dalla ripresa', e); }
    setTimeout(gc, 4000);
  }

  /* —— aprire un progetto —— */
  const list = async () => (await Store.all(ST).catch(() => [])).sort((a, b) => b.updated - a.updated);
  async function openProject(id, { version = null, go = true } = {}) {
    if (Flow.active() && cur?.id !== id && !(await Flow.closeDoc())) return false;
    const p = await Store.get(ST, id); if (!p) { toast('Progetto non trovato', 'error'); return false; }
    const r = await withBusy('Apertura del progetto…', async () => {
      const versions = [];
      for (const [i, v] of p.versions.entries()) { Busy.set(i / Math.max(1, p.versions.length + p.files.length)); const b = await getBytes(v.key); if (b) versions.push({ bytes: b, name: v.name, label: v.label, tool: v.tool, at: v.at }); }
      const files = [];
      for (const f of p.files) { const b = await getBytes(f.key); if (b) files.push(new File([b], f.name, { type: f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : '') })); }
      return { versions, files };
    });
    if (!r) return false;
    if (cur && cur.id !== id) { cur.open = false; await write(cur); }
    cur = p; cur.open = true; lastDraft = '';
    if (r.versions.length) {
      const at = version != null ? Math.min(version, r.versions.length - 1) : Math.min(p.cur, r.versions.length - 1);
      lastSig = r.versions.map(v => `${v.bytes.length}:${v.at}`).join('|') + '#' + at;
      Flow.importSession({ versions: r.versions, cur: at }, version == null ? p.draft : null);
    } else Flow.close();
    if (!r.versions.length && r.files.length) Flow.setWorkbench(r.files);
    await write(cur);
    if (go) { const d = version == null ? p.draft : null; if (d && TOOLS[d.tool] && r.versions.length) Flow.go(d.tool); else nav(''); }
    return true;
  }
  async function remove(id) {
    if (cur?.id === id) { cur = null; lastSig = ''; if (Flow.active()) Flow.close(); }
    await Store.del(ST, id); await gc(); changed();
  }
  async function rename(id, name) { const p = cur?.id === id ? cur : await Store.get(ST, id); if (!p || !name) return; p.name = name.slice(0, 80); await write(p); }
  async function forget(id) { const p = cur?.id === id ? cur : await Store.get(ST, id); if (!p) return; p.open = false; if (cur?.id === id) { cur = null; lastSig = ''; } await write(p); }

  /* —— in home: «Riprendi sessione» e i progetti recenti —— */
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'poco fa' : m < 60 ? `${m} min fa` : m < 1440 ? `${Math.round(m / 60)} ore fa` : m < 2880 ? 'ieri' : new Date(t).toLocaleDateString('it-IT'); };
  const counts = p => [p.files.length ? plural(p.files.length, 'file', 'file') : null, p.versions.length > 1 ? plural(p.versions.length, 'versione', 'versioni') : p.versions.length ? '1 documento' : null,
    p.results.length ? plural(p.results.length, 'risultato', 'risultati') : null].filter(Boolean).join(' · ');
  function resumeCard(onDone) {
    start();
    if (Flow.active()) return null;
    const box = h('div', { class: 'rs-wrap' });
    (async () => {
      const all = await list(); if (!all.length) return;
      const last = all.find(p => p.open && Date.now() - p.updated < MAX_AGE_OPEN);
      const kids = [];
      if (last) {
        const tool = last.draft && TOOLS[last.draft.tool];
        const name = last.versions[last.cur]?.name || last.name;
        const sub = [ago(Math.max(last.updated, last.draft?.at || 0)), tool ? `modifiche in «${tool.short}» da applicare` : counts(last)].filter(Boolean).join(' · ');
        // una riga discreta: si riprende con un clic, la × la toglie (il progetto resta tra i tuoi progetti)
        kids.push(h('div', { class: 'rs-line', role: 'group', 'aria-label': 'Riprendi il lavoro' },
          last.thumb ? h('img', { class: 'rs-thumb', src: last.thumb, alt: '' }) : h('span', { class: 'rs-ic', 'aria-hidden': 'true' }, ic('clock', 16)),
          h('span', { class: 'rs-t' }, h('b', { title: name }, 'Riprendi «', h('span', { class: 'rs-n' }, name), '»'), h('span', {}, sub)),
          h('button', { class: 'btn sm rs-go', onclick: async () => { const ok = await openProject(last.id); if (ok && !(last.draft && TOOLS[last.draft.tool])) onDone?.(); } }, 'Riprendi', ic('arrow', 14)),
          h('button', { class: 'icon-btn rs-no', 'aria-label': 'Non mi serve: il progetto resta tra i tuoi progetti', 'data-tip': 'Non mi serve', onclick: async () => { await forget(last.id); box.querySelector('.rs-line')?.remove(); } }, ic('x', 15))));
      }
      box.replaceChildren(...kids);
    })();
    return box;
  }

  /* —— la pagina dei progetti —— */
  function render(body) {
    const st = { q: '', open: null };
    const search = h('input', { class: 'input pj-q', type: 'search', placeholder: 'Cerca un progetto o un file', oninput: () => { st.q = search.value.trim().toLowerCase(); draw(); } });
    const space = h('span', { class: 'muted small pj-space' });
    const grid = h('div', { class: 'pj-grid' });
    const detail = h('div', { class: 'pj-detail' });
    let all = [];
    const dlBlob = async (k, name, type) => { const b = await getBytes(k); if (b) download(b, name, type || (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream')); else toast('File non più disponibile', 'error'); };
    const pvBlob = async (k, name) => { const b = await getBytes(k); if (b && typeof Preview !== 'undefined') Preview.open({ bytes: b, name }); };
    const openIn = async (k, name, type) => {
      const b = await getBytes(k); if (!b) return;
      const f = new File([b], name, { type: type || (/\.pdf$/i.test(name) ? 'application/pdf' : '') });
      const choose = Object.entries(TOOLS).filter(([id, t]) => t.pdfIn !== false && (isPdf(f) || /image/.test(t.accept || '')) && t.chain !== false);
      const m = modal([h('h3', {}, `Apri «${name}» con…`), h('div', { class: 'chips', style: { marginTop: '10px' } }, choose.map(([id, t]) => h('button', { class: 'chip', style: { '--hue': t.hue }, onclick: () => { m.close(); handoff(id, f); } }, ic(t.icon, 14), t.short)))], { width: 520 });
    };
    function card(p) {
      const isCur = cur?.id === p.id;
      return h('div', { class: 'pj-card' + (st.open === p.id ? ' on' : ''), dataset: { id: p.id } },
        h('button', { class: 'pj-thumb', title: 'Apri il progetto', onclick: () => openProject(p.id) }, p.thumb ? h('img', { src: p.thumb, alt: '' }) : ic('project', 34)),
        h('div', { class: 'pj-info' },
          h('b', { class: 'pj-name', title: p.name }, p.name, isCur ? h('span', { class: 'pj-cur' }, 'aperto') : null),
          h('span', { class: 'muted small' }, `Modificato ${ago(p.updated)}`),
          h('span', { class: 'muted small' }, counts(p) || 'vuoto'),
          p.draft && TOOLS[p.draft.tool] ? h('span', { class: 'pj-pend small' }, `Modifiche in «${TOOLS[p.draft.tool].short}» da applicare`) : null),
        h('div', { class: 'pj-acts' },
          h('button', { class: 'btn sm primary pj-open', onclick: () => openProject(p.id) }, 'Apri'),
          h('button', { class: 'btn sm pj-more', onclick: () => { st.open = st.open === p.id ? null : p.id; draw(); } }, st.open === p.id ? 'Chiudi' : 'Contenuto'),
          iconBtn('edit', 'Rinomina', async () => { const n = await (await carica('askText')).askText('Nome del progetto', p.name); if (n) { await rename(p.id, n); load(); } }),
          iconBtn('trash', 'Elimina il progetto', () => {
            const m = modal([h('h3', {}, 'Eliminare il progetto?'), h('p', {}, `«${p.name}»: file, versioni e risultati vengono cancellati da questo browser. I file che hai già scaricato restano dove li hai salvati.`),
              h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } }, h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
                h('button', { class: 'btn danger pj-del-ok', onclick: async () => { m.close(); await remove(p.id); if (st.open === p.id) st.open = null; load(); } }, 'Elimina'))], { width: 440 });
          })));
    }
    function contents(p) {
      const sec2 = (t, rows, empty) => h('div', { class: 'pj-sec' }, h('div', { class: 'sec-t' }, t), rows.length ? h('div', { class: 'pj-rows' }, rows) : h('div', { class: 'muted small' }, empty));
      const row = (icn, name, sub, acts) => h('div', { class: 'pj-row' }, ic(icn, 17), h('div', { class: 'pj-rt' }, h('b', { title: name }, name), h('span', { class: 'muted small' }, sub)), h('div', { class: 'pj-ra' }, acts));
      const vers = p.versions.map((v, i) => ({ v, i })).reverse().map(({ v, i }) => row('layers', `v${i + 1} · ${v.label}`, `${new Date(v.at).toLocaleString('it-IT')} · ${fmtSize(v.size)}${i === p.cur ? ' · in uso' : ''}`, [
        h('button', { class: 'btn sm pj-restore', onclick: () => openProject(p.id, { version: i }) }, i === p.cur ? 'Apri' : 'Riprendi questa'),
        iconBtn('eye', 'Anteprima', () => pvBlob(v.key, v.name)), iconBtn('download', 'Scarica', () => dlBlob(v.key, i ? `${stripExt(v.name)}-v${i + 1}.pdf` : v.name, 'application/pdf'))]));
      const files = p.files.map(f => row('file', f.name, `${fmtSize(f.size)} · caricato ${ago(f.at)}`, [h('button', { class: 'btn sm', onclick: () => openIn(f.key, f.name, f.type) }, 'Apri con…'), iconBtn('download', 'Scarica', () => dlBlob(f.key, f.name, f.type))]));
      const res = p.results.slice().reverse().map(r => row('check', r.name, `${fmtSize(r.size)} · ${r.tool && TOOLS[r.tool] ? TOOLS[r.tool].short + ' · ' : ''}${ago(r.at)}`, [
        typeof Preview !== 'undefined' && Preview.can({ name: r.name, bytes: new Uint8Array(1) }) ? iconBtn('eye', 'Anteprima', () => pvBlob(r.key, r.name)) : null,
        /\.pdf$/i.test(r.name) ? h('button', { class: 'btn sm', onclick: () => openIn(r.key, r.name, r.type) }, 'Apri con…') : null,
        typeof Cloud !== 'undefined' ? iconBtn('cloud', 'Salva sul cloud', async () => { const b = await getBytes(r.key); if (b) Cloud.saveOutputs([{ name: r.name, bytes: b, type: r.type }]); }, 'icon-btn cloud-btn') : null,
        iconBtn('download', 'Scarica', () => dlBlob(r.key, r.name, r.type))]));
      return h('div', { class: 'pj-content' },
        sec2('Versioni del documento', vers, 'Nessun documento PDF aperto in questo progetto.'),
        sec2('File caricati', files, 'Nessun altro file.'),
        sec2('Risultati', res, 'Ancora nessun risultato.'),
        h('p', { class: 'muted small' }, 'Puoi tornare a qualsiasi versione: le successive restano nella cronologia.'));
    }
    function draw() {
      const rows = all.filter(p => !st.q || [p.name, ...p.files.map(f => f.name), ...p.results.map(r => r.name), ...p.versions.map(v => v.name)].join(' ').toLowerCase().includes(st.q));
      if (!all.length) { grid.replaceChildren(h('div', { class: 'act-empty' }, ic('project', 26), h('b', {}, 'Ancora nessun progetto'), h('span', { class: 'muted small' }, 'Apri un file da qualunque strumento: nasce un progetto che si salva da solo, con versioni e risultati.'), h('button', { class: 'btn primary sm', onclick: () => nav('') }, 'Apri un file'))); detail.replaceChildren(); return; }
      grid.replaceChildren(...rows.map(card));
      const sel = all.find(p => p.id === st.open);
      detail.replaceChildren(...(sel ? [h('div', { class: 'pj-dh' }, h('b', {}, sel.name)), contents(sel)] : []));
      if (sel) { const c = grid.querySelector(`.pj-card[data-id="${sel.id}"]`); c?.after(detail); }
    }
    async function load() {
      all = await list(); draw();
      const est = await Store.estimate();
      space.textContent = est?.quota ? `Spazio usato: ${fmtSize(est.usage || 0)} di ${fmtSize(est.quota)}` : '';
    }
    const old = h('button', { class: 'btn sm ghost', onclick: async () => {
      const lim = Date.now() - 30 * 86400e3, olds = all.filter(p => p.updated < lim && cur?.id !== p.id);
      if (!olds.length) return toast('Nessun progetto più vecchio di 30 giorni');
      const m = modal([h('h3', {}, `Eliminare ${plural(olds.length, 'progetto', 'progetti')}?`), h('p', {}, 'Quelli non modificati negli ultimi 30 giorni.'),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } }, h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'), h('button', { class: 'btn danger', onclick: async () => { m.close(); for (const p of olds) await Store.del(ST, p.id); await gc(); load(); } }, 'Elimina'))], { width: 420 });
    } }, ic('trash', 15), 'Più vecchi di 30 giorni');
    body.replaceChildren(h('div', { class: 'pj' }, h('div', { class: 'act-bar' }, search, h('span', { style: { flex: 1 } }), space, old), grid));
    load();
    listeners.add(load); onLeave(() => listeners.delete(load));
  }
  PAGES.progetti = { title: 'Progetti', short: 'Progetti', icon: 'project', hue: '#0B7285', desc: 'Il lavoro dei giorni scorsi: file caricati, tutte le versioni e i risultati, salvati in questo browser. Riprendi da dove eri, torna a qualsiasi versione.', render };

  // fine del lavoro su questo progetto (nuovi file al suo posto): resta tra i progetti
  async function close() { if (!cur) return; const p = cur; cur = null; lastSig = ''; p.open = false; await write(p); }
  return { start, addFiles, addResults, list, openProject, remove, rename, forget, close, resumeCard, current: () => cur, gc, getBytes };
})();
// compatibilità: la home chiede la «ripresa»
export const Resume = { card: cb => Projects.resumeCard(cb), start: () => Projects.start() };
setTimeout(() => { try { Projects.start(); } catch (e) { console.warn(e); } }, 0);

/* =====================================================================
   Ricette: le tue sequenze di passaggi, salvate e rieseguibili con un clic.
   Esempio «Chiusura mensile»: comprimi le fatture, uniscile in un PDF, aggiungi la dicitura della marca da bollo. Si lanciano su file scelti o su una cartella (che si ricorda: il mese dopo basta un clic) e
   i risultati si scaricano, finiscono nella stessa cartella o sul cloud.
   ===================================================================== */
// «Conta parole» sul documento aperto: il codice del conteggio (servizi per professione) arriva quando serve
function contaParole(d) { return carica('quickCount').then(({ quickCount }) => quickCount(d.bytes, d.name), e => Errors.show(e)); }
