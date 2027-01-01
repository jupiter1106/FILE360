import { pigro } from '../app/fondamenta.js';
import { PDFLib, fontkit, inlineText, librerie } from '../app/librerie.js';
/* Office: tag di accessibilità e impaginazione a flusso dei PDF prodotti */
/* =====================================================================
   Word, Excel e testi in PDF, sul dispositivo (src/office.js, nei blocchi caricati quando servono).
   Un solo impaginatore (FlowPdf) riceve blocchi — paragrafi con i loro stili, elenchi, tabelle, immagini, salti di
   pagina — e li dispone sulle pagine con i caratteri Liberation incorporati (stesse misure di Arial, Times New Roman
   e Courier New: il testo occupa lo stesso spazio che nell'originale). I lettori trasformano ogni formato in blocchi:
   DocxIn (.docx), XlsxIn (.xlsx: un foglio dopo l'altro, adattato alla larghezza), TextIn (.txt, .md, .csv, .html).
   Nessun file esce dal dispositivo; le pagine web non scaricano nulla (le immagini esterne non si includono).
   ===================================================================== */
/* ---------- Tag di accessibilità scritti da zero (PDF «taggato», come chiede PDF/UA) ----------
   Albero: Document > titoli (H1…H6), paragrafi (P), elenchi (L > LI > Lbl + LBody), tabelle (Table > TR > TH/TD),
   figure (Figure con testo alternativo). Ogni pezzo di contenuto è racchiuso fra BDC (con il suo MCID) ed EMC; ciò che
   non è contenuto (bordi, sfondi, intestazioni e piè di pagina) è marcato come Artifact. Si finisce con ParentTree,
   StructParents su ogni pagina, MarkInfo, lingua e titolo mostrato dal lettore. */
export const TagPdf = pigro(() => {
  const { PDFName, PDFNumber, PDFString, PDFHexString, PDFOperator, PDFArray } = PDFLib;
  const N = s => PDFName.of(s);
  const node = (S, parent = null, o = {}) => {
    const n = { S, kids: [], mcr: [], parent, ...o };
    if (parent) parent.kids.push(n);
    return n;
  };
  const op = (name, args = []) => PDFOperator.of(name, args);
  // apertura e chiusura del contenuto marcato
  function begin(pdf, page, state, n) {
    const id = state.pages.get(page) ?? (state.pages.set(page, { mc: 0, map: [] }), state.pages.get(page));
    const mcid = id.mc++;
    id.map[mcid] = n;
    n.mcr.push({ page, mcid });
    const d = pdf.context.obj({ MCID: PDFNumber.of(mcid) });
    return op('BDC', [N(n.S), d]);
  }
  const artifact = () => op('BMC', [N('Artifact')]);
  const end = () => op('EMC');
  // dall'albero in memoria agli oggetti del PDF
  function finish(pdf, root, state, { lang = 'it-IT', title = '', brand = true } = {}) {
    const ctx = pdf.context,
      pages = pdf.getPages(),
      refOf = new Map();
    const make = (n, parentRef) => {
      const ref = ctx.nextRef();
      refOf.set(n, ref);
      const kids = [];
      for (const k of n.kids) {
        if (!k.kids.length && !k.mcr.length && k.S !== 'Figure') continue;
        kids.push(make(k, ref));
      }
      for (const m of n.mcr) kids.push(ctx.obj({ Type: 'MCR', Pg: m.page.ref, MCID: PDFNumber.of(m.mcid) }));
      const d = ctx.obj({ Type: 'StructElem', S: N(n.S), P: parentRef, K: ctx.obj(kids) });
      if (n.alt) d.set(N('Alt'), PDFHexString.fromText(n.alt));
      if (n.mcr.length) d.set(N('Pg'), n.mcr[0].page.ref);
      if (n.scope || n.colspan > 1)
        d.set(N('A'), ctx.obj({ O: 'Table', ...(n.scope ? { Scope: n.scope } : {}), ...(n.colspan > 1 ? { ColSpan: PDFNumber.of(n.colspan) } : {}) }));
      if (n.bbox) d.set(N('A'), ctx.obj({ O: 'Layout', BBox: n.bbox }));
      ctx.assign(ref, d);
      return ref;
    };
    const rootRef = ctx.nextRef();
    const docRef = make(root, rootRef);
    const nums = [];
    pages.forEach((pg, i) => {
      const st = state.pages.get(pg);
      pg.node.set(N('Tabs'), N('S'));
      if (!st) return;
      pg.node.set(N('StructParents'), PDFNumber.of(i));
      nums.push(PDFNumber.of(i), ctx.obj(st.map.map(n => refOf.get(n) || PDFLib.PDFNull)));
    });
    ctx.assign(
      rootRef,
      ctx.obj({
        Type: 'StructTreeRoot',
        K: docRef,
        ParentTree: ctx.obj({ Nums: ctx.obj(nums) }),
        ParentTreeNextKey: PDFNumber.of(pages.length),
        RoleMap: ctx.obj({}),
      }),
    );
    pdf.catalog.set(N('StructTreeRoot'), rootRef);
    pdf.catalog.set(N('MarkInfo'), ctx.obj({ Marked: true }));
    pdf.catalog.set(N('Lang'), PDFString.of(lang));
    pdf.catalog.set(N('ViewerPreferences'), ctx.obj({ DisplayDocTitle: true }));
    if (title) pdf.setTitle(title, { showInWindowTitleBar: true });
    meta(pdf, { title, lang, brand });
  }
  // metadati XMP: titolo, lingua e dichiarazione PDF/UA (la struttura è completa: ogni contenuto è taggato o decorazione)
  // brand: false → nessun nome del programma nei metadati (documenti come i contratti, che non devono portare marchi)
  function meta(pdf, { title = '', lang = 'it-IT', brand = true } = {}) {
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const x =
      `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
      (`<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
        `xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" ` +
        `xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/">`) +
      `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(title || 'Documento')}</rdf:li></rdf:Alt></dc:title><dc:language><rdf:Bag><rdf:li>${esc(lang)}</rdf:li></rdf:Bag></dc:language>` +
      `${brand ? '<xmp:CreatorTool>file360</xmp:CreatorTool>' : ''}<xmp:CreateDate>${now}</xmp:CreateDate><xmp:ModifyDate>${now}</xmp:ModifyDate>${brand ? '<pdf:Producer>file360</pdf:Producer>' : ''}<pdfuaid:part>1</pdfuaid:part>` +
      `</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
    const stream = pdf.context.stream(new TextEncoder().encode(x), { Type: 'Metadata', Subtype: 'XML' });
    pdf.catalog.set(N('Metadata'), pdf.context.register(stream));
    pdf.setTitle(title || 'Documento', { showInWindowTitleBar: true });
  }
  return { node, begin, end, artifact, finish, meta, state: () => ({ pages: new Map() }) };
});

export const FlowPdf = (() => {
  const PT = 1,
    MM = 72 / 25.4;
  const SIZES = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55] };
  const FAMS = ['sans', 'serif', 'mono'];
  const famOf = name => {
    const n = String(name || '').toLowerCase();
    if (/courier|consolas|mono|lucida console|menlo|typewriter/.test(n)) return 'mono';
    if (/times|georgia|cambria|garamond|book|serif|palatino|century|baskerville|constantia|didot|minion/.test(n) && !/sans/.test(n)) return 'serif';
    return 'sans';
  };
  const keyOf = (fam, b, i) => (FAMS.includes(fam) ? fam : 'sans') + (b ? 'b' : '') + (i ? 'i' : '');
  const color = c => {
    const m = /^#?([0-9a-f]{6})$/i.exec(c || '');
    if (!m) return PDFLib.rgb(0, 0, 0);
    const n = parseInt(m[1], 16);
    return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };

  // caratteri: incorporati solo quelli usati, e di ognuno solo i glifi usati
  async function fonts(pdf) {
    await librerie('fontkit');
    pdf.registerFontkit(fontkit);
    const std = JSON.parse(await inlineText('stdfonts'));
    const cache = new Map(),
      sets = new Map();
    const get = async key => {
      if (!cache.has(key)) {
        const bin = atob(std[key].ttf),
          bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const f = await pdf.embedFont(bytes, { subset: true });
        cache.set(key, f);
        sets.set(key, new Set(f.getCharacterSet()));
      }
      return cache.get(key);
    };
    for (const k of Object.keys(std)) await get(k); // (sottoinsiemi: pesano solo i glifi usati)
    const subs = {
      '‘': "'",
      '’': "'",
      '“': '"',
      '”': '"',
      '–': '-',
      '—': '-',
      '…': '...',
      ' ': ' ',
      '•': '•',
      '▪': '•',
      '●': '•',
      '': '•',
      '': '▪',
      '−': '-',
    };
    let missing = 0;
    // un carattere che il font non ha: la forma equivalente (virgolette, trattini), altrimenti la lettera senza accento, altrimenti «?»
    const safe = (key, s) => {
      const set = sets.get(key);
      let o = '';
      for (const ch of s) {
        const c = ch.codePointAt(0);
        if (set.has(c)) {
          o += ch;
          continue;
        }
        const r = subs[ch];
        if (r && [...r].every(x => set.has(x.codePointAt(0)))) {
          o += r;
          continue;
        }
        const d = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
        if (d && [...d].every(x => set.has(x.codePointAt(0)))) {
          o += d;
          continue;
        }
        if (/\s/.test(ch)) {
          o += ' ';
          continue;
        }
        o += '?';
        missing++;
      }
      return o;
    };
    return { font: k => cache.get(k), safe, missing: () => missing, std };
  }

  /* ---------- paragrafi: righe ---------- */
  // un paragrafo diventa righe (con i pezzi di testo e la loro posizione) dentro una larghezza data
  function lines(F, p, width) {
    const out = [],
      base = p.size || 11;
    const tabW = 36;
    if (p.fit) {
      // contenuto su una riga sola (numeri, date di un foglio): se non entra, il carattere si rimpicciolisce
      const nat = (p.runs || []).reduce(
        (a, r) => a + F.font(keyOf(r.fam || p.fam, r.b, r.i)).widthOfTextAtSize(F.safe(keyOf(r.fam || p.fam, r.b, r.i), String(r.t ?? '')), r.size || base),
        0,
      );
      if (nat > width && nat > 0) {
        const k = Math.max(0.45, (width / nat) * 0.98);
        p = { ...p, runs: p.runs.map(r => ({ ...r, size: (r.size || base) * k })) };
      }
    }
    // gettoni: parole con il loro stile, spazi, tabulazioni, a capo
    const toks = [];
    for (const r of p.runs || []) {
      const key = keyOf(r.fam || p.fam, r.b, r.i),
        size = (r.size || base) * (r.va ? 0.66 : 1);
      const parts = String(r.t ?? '').split(/(\n|\t| +)/);
      for (const s of parts) {
        if (!s) continue;
        if (s === '\n') toks.push({ br: 1 });
        else if (s === '\t') toks.push({ tab: 1, key, size, r });
        else if (/^ +$/.test(s)) toks.push({ sp: 1, key, size, r, t: ' ' });
        else toks.push({ key, size, r, t: F.safe(key, r.caps ? s.toUpperCase() : s) });
      }
      if (r.img) toks.push({ img: r.img, key, size: base, r });
    }
    const wOf = tk => (tk.img ? tk.img.w : tk.tab ? 0 : F.font(tk.key).widthOfTextAtSize(tk.t, tk.size));
    let cur = [],
      w = 0,
      first = true;
    const indent = () => (first ? p.first || 0 : 0);
    const push = end => {
      while (cur.length && cur[cur.length - 1].sp) {
        w -= cur[cur.length - 1].w;
        cur.pop();
      }
      const sz = cur.reduce((m, x) => Math.max(m, x.img ? 0 : x.size), 0) || base;
      const imgH = cur.reduce((m, x) => Math.max(m, x.img ? x.img.h : 0), 0);
      const lh = p.exact ? p.exact : Math.max(sz * (p.lh || 1.17), imgH + sz * 0.25);
      out.push({ items: cur, w, h: lh, asc: Math.max(sz * 0.8, imgH), end, first, ind: indent() });
      cur = [];
      w = 0;
      first = false;
    };
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (tk.br) {
        push(true);
        continue;
      }
      if (tk.tab) {
        const avail = width - indent();
        const nx = Math.min(avail, (Math.floor(w / tabW) + 1) * tabW);
        cur.push({ ...tk, sp: 1, t: '', w: nx - w });
        w = nx;
        continue;
      }
      let tw = wOf(tk);
      if (tk.sp) {
        if (!cur.length) continue;
        cur.push({ ...tk, w: tw });
        w += tw;
        continue;
      }
      const avail = width - indent();
      if (w + tw > avail + 0.01 && cur.some(x => !x.sp)) push(false);
      // parola più lunga della riga: si spezza
      if (tw > avail && !tk.img) {
        let s = tk.t;
        while (s) {
          let n = s.length;
          while (n > 1 && F.font(tk.key).widthOfTextAtSize(s.slice(0, n), tk.size) > width - indent() - w) n--;
          const piece = s.slice(0, n);
          cur.push({ ...tk, t: piece, w: F.font(tk.key).widthOfTextAtSize(piece, tk.size) });
          w += cur[cur.length - 1].w;
          s = s.slice(n);
          if (s) push(false);
        }
        continue;
      }
      cur.push({ ...tk, w: tw });
      w += tw;
    }
    if (cur.length || !out.length) push(true);
    return out;
  }

  /* ---------- impaginazione ---------- */
  // ogni blocco diventa «pezzi» con un'altezza e un disegno; i pezzi si dispongono sulle pagine
  function render(F, doc, onPage, root = null) {
    const T = root ? TagPdf : null;
    const roleOf = b => b.role || 'P';
    const [PW, PH] = doc.size || SIZES.a4,
      M = doc.margins || { t: 72, r: 72, b: 72, l: 72 };
    const pages = [];
    let page = null,
      y = 0;
    const newPage = () => {
      page = { ops: [] };
      pages.push(page);
      y = M.t;
      onPage?.(pages.length);
    };
    newPage();
    const bottom = () => PH - M.b;
    const place = (h, draw, keep = 0) => {
      if (y + h > bottom() + 0.01 && y > M.t + 0.01) newPage();
      page.ops.push({ y, draw });
      y += h;
    };

    // un paragrafo: righe, ciascuna un pezzo (le righe possono passare alla pagina dopo)
    function paraPieces(p, x0, width, tn = null, lbl = null) {
      const L = lines(F, p, width - (p.left || 0) - (p.right || 0));
      const pieces = [];
      L.forEach((ln, k) => {
        const lastLine = k === L.length - 1;
        pieces.push({
          h: ln.h,
          draw: (pg, X, Y) => drawLine(pg, p, ln, X + x0 + (p.left || 0), Y, width - (p.left || 0) - (p.right || 0), lastLine, k === 0, tn, lbl),
        });
      });
      return pieces;
    }
    function drawLine(pg, p, ln, X, Y, width, last, firstLine, tn = null, lbl = null) {
      const items = ln.items;
      let x = X + ln.ind;
      const free = width - ln.ind - ln.w;
      let gap = 0;
      const al = p.align || 'left';
      if (al === 'center') x += free / 2;
      else if (al === 'right') x += free;
      else if (al === 'justify' && !ln.end) {
        const sp = items.filter(i => i.sp && i.t === ' ').length;
        if (sp) gap = free / sp;
      }
      const base = Y + ln.asc;
      // marcatore dell'elenco, a sinistra del rientro
      if (firstLine && p.marker) {
        const mk = keyOf(p.markerFam || p.fam, false, false),
          ms = p.size || 11;
        if (lbl) pg.ops.push(['bdc', lbl]);
        pg.ops.push(['text', F.safe(mk, p.marker), X - (p.hang || 18), base, ms, mk, p.markerColor || '#000000']);
        if (lbl) pg.ops.push(['emc']);
      }
      const tagged = tn && items.some(it => it.img || (!it.sp && it.t));
      if (tagged) pg.ops.push(['bdc', tn]);
      for (const it of items) {
        if (it.img) {
          pg.ops.push(['img', it.img, x, base - it.img.h, it.img.w, it.img.h]);
          x += it.w;
          continue;
        }
        const r = it.r || {},
          w = it.w + (it.sp && it.t === ' ' ? gap : 0);
        if (r.hl) pg.ops.push(['rect', x, base - it.size * 0.82, w, it.size * 1.06, r.hl]);
        if (!it.sp && it.t)
          pg.ops.push([
            'text',
            it.t,
            x,
            base - (r.va === 'sup' ? it.size * 0.45 : r.va === 'sub' ? -it.size * 0.18 : 0),
            it.size,
            it.key,
            r.color || p.color || '#000000',
          ]);
        if (r.u) pg.ops.push(['line', x, base + it.size * 0.12, x + w, base + it.size * 0.12, Math.max(0.5, it.size / 18), r.color || '#000000']);
        if (r.s) pg.ops.push(['line', x, base - it.size * 0.3, x + w, base - it.size * 0.3, Math.max(0.5, it.size / 18), r.color || '#000000']);
        x += w;
      }
      if (tagged) pg.ops.push(['emc']);
    }
    // tabella: righe con celle (ogni cella è una piccola colonna di pezzi); una riga troppo alta si spezza fra le pagine
    function tablePieces(t, x0, width, parent = null) {
      const tbl = T && parent ? T.node('Table', parent) : null;
      const cols = t.cols && t.cols.length ? t.cols : [1];
      const tot = cols.reduce((a, b) => a + b, 0),
        scale = Math.min(1, width / tot) || 1;
      const cw = cols.map(c => c * (tot > width ? scale : 1));
      const pad = t.pad ?? 4,
        padX = t.padX ?? pad,
        padY = t.padY ?? pad;
      const rows = t.rows.map(row => {
        let c0 = 0;
        const tr = tbl ? T.node('TR', tbl) : null;
        const cells = row.cells.map(cell => {
          const cn = tr
            ? T.node(row.header || cell.th ? 'TH' : 'TD', tr, { ...(row.header || cell.th ? { scope: 'Column' } : {}), colspan: cell.span || 1 })
            : null;
          const span = cell.span || 1,
            x = cw.slice(0, c0).reduce((a, b) => a + b, 0),
            w = cw.slice(c0, c0 + span).reduce((a, b) => a + b, 0);
          c0 += span;
          const inner = [];
          const lists = { cur: null };
          for (const b of cell.blocks || []) inner.push(...blockPieces(b, 0, w - 2 * padX, true, cn, lists));
          return { x, w, inner, h: inner.reduce((a, q) => a + q.h, 0) + 2 * padY + 1, cell };
        });
        return { cells, h: Math.max(row.h || 0, ...cells.map(c => c.h), 8), header: row.header };
      });
      const totalW = cw.reduce((a, b) => a + b, 0);
      const ax = t.align === 'center' ? (width - totalW) / 2 : 0;
      const header = rows.filter(r => r.header);
      const pieces = [];
      const drawRow = (r, from, to, h) => (pg, X, Y) => {
        for (const c of r.cells) {
          const cx = X + x0 + ax + c.x;
          if (c.cell.fill) pg.ops.push(['rect', cx, Y, c.w, h, c.cell.fill]);
          let yy = Y + padY + 0.5;
          // contenuto: i pezzi fra «from» e «to» (in altezza) di questa cella
          let acc = 0;
          for (const q of c.inner) {
            if (acc + q.h > from + 0.01 && acc < to - 0.01) {
              q.draw(pg, cx + padX, yy);
              yy += q.h;
            }
            acc += q.h;
          }
          const b = c.cell.borders ?? t.borders;
          if (b) {
            const col = t.borderColor || '#000000',
              th = t.borderW || 0.5;
            if (b === true || b.t) pg.ops.push(['line', cx, Y, cx + c.w, Y, th, col]);
            if (b === true || b.b) pg.ops.push(['line', cx, Y + h, cx + c.w, Y + h, th, col]);
            if (b === true || b.l) pg.ops.push(['line', cx, Y, cx, Y + h, th, col]);
            if (b === true || b.r) pg.ops.push(['line', cx + c.w, Y, cx + c.w, Y + h, th, col]);
          }
          if (t.barra && !c.x) pg.ops.push(['line', cx, Y, cx, Y + h, t.barra.w, t.barra.c]);
        }
      };
      for (const r of rows) {
        // riga che entra in una pagina: un pezzo solo; altrimenti si taglia fra le righe di testo delle celle
        const maxH = (PH - M.t - M.b) * 0.9;
        if (r.h <= maxH) {
          pieces.push({ h: r.h, draw: drawRow(r, 0, 1e9, r.h), row: r });
          continue;
        }
        let from = 0;
        while (from < r.h - 2 * padY - 0.01) {
          const to = from + maxH - 2 * padY;
          pieces.push({ h: Math.min(maxH, r.h - from), draw: drawRow(r, from, to, Math.min(maxH, r.h - from)), row: r });
          from = to;
        }
      }
      pieces.header = header.map(r => ({ h: r.h, draw: drawRow(r, 0, 1e9, r.h) }));
      return pieces;
    }
    function blockPieces(b, x0, width, inCell = false, parent = null, lists = null) {
      if (b.type !== 'p' || !b.marker) {
        if (lists) lists.cur = null;
      }
      if (b.type === 'p') {
        const out = [];
        let tn = null,
          lbl = null;
        if (T && parent) {
          if (b.marker) {
            const L = lists && lists.cur && lists.cur.parent === parent ? lists.cur : T.node('L', parent);
            if (lists) lists.cur = L;
            const li = T.node('LI', L);
            lbl = T.node('Lbl', li);
            tn = T.node('LBody', li);
          } else tn = T.node(roleOf(b), parent);
        }
        if (b.before) out.push({ h: b.before, draw: () => {}, gap: true });
        out.push(...paraPieces(b, x0, width, tn, lbl));
        if (b.border) {
          const last = out[out.length - 1],
            d = last.draw;
          last.draw = (pg, X, Y) => {
            d(pg, X, Y);
            pg.ops.push(['line', X + x0, Y + last.h + 2, X + x0 + width, Y + last.h + 2, 0.75, b.border]);
          };
        }
        // la riga a sinistra del paragrafo, pezzo per pezzo: continua anche quando il testo passa alla pagina dopo
        if (b.barra) {
          const x = x0 + Math.min(b.left || 0, (b.left || 0) + (b.first || 0), b.marker ? (b.left || 0) - (b.hang || 18) : 1e9) - b.barra.d - b.barra.w / 2;
          for (const q of out) {
            if (q.gap) continue;
            const d = q.draw;
            q.draw = (pg, X, Y) => {
              pg.ops.push(['line', X + x, Y, X + x, Y + q.h, b.barra.w, b.barra.c]);
              d(pg, X, Y);
            };
          }
        }
        if (b.after) out.push({ h: b.after, draw: () => {}, gap: true });
        if (b.shade) {
          const body = out.filter(q => !q.gap);
          const tot = body.reduce((a, q) => a + q.h, 0);
          const d0 = body[0].draw;
          let first = true;
          body[0].draw = (pg, X, Y) => {
            pg.ops.push(['rect', X + x0 - 4, Y - 2, width + 8, tot + 4, b.shade]);
            d0(pg, X, Y);
          };
        }
        return out;
      }
      if (b.type === 'table') return tablePieces(b, x0, width, parent);
      if (b.type === 'img') {
        const r = Math.min(1, width / b.w, ((PH - M.t - M.b) * 0.95) / b.h),
          w = b.w * r,
          h = b.h * r;
        const ax = b.align === 'center' ? (width - w) / 2 : b.align === 'right' ? width - w : 0;
        const fig = T && parent ? T.node('Figure', parent, { alt: b.alt || 'Immagine' }) : null;
        return [
          {
            h: h + (b.after ?? 6),
            draw: (pg, X, Y) => {
              const s = b.barra;
              if (s) pg.ops.push(['line', X + x0 - s.d - s.w / 2, Y, X + x0 - s.d - s.w / 2, Y + h + (b.after ?? 6), s.w, s.c]);
              if (fig) {
                fig.bbox = [X + x0 + ax, PH - Y - h, X + x0 + ax + w, PH - Y];
                pg.ops.push(['bdc', fig]);
              }
              pg.ops.push(['img', b, X + x0 + ax, Y, w, h]);
              if (fig) pg.ops.push(['emc']);
            },
          },
        ];
      }
      if (b.type === 'hr') return [{ h: 12, draw: (pg, X, Y) => pg.ops.push(['line', X + x0, Y + 6, X + x0 + width, Y + 6, 0.75, '#999999']) }];
      if (b.type === 'space') return [{ h: b.h, draw: () => {}, gap: true }];
      return [];
    }

    const W = PW - M.l - M.r;
    const lists = { cur: null };
    // elementi a posizione fissa (diapositive): forme, immagini e caselle di testo che non spostano il flusso
    function absolute(b, parent) {
      if (b.kind === 'rect')
        return (pg, Y) => {
          if (b.fill) pg.ops.push(['rect', b.x, b.y, b.w, b.h, b.fill]);
          if (b.line) {
            const c = b.line,
              t = b.lw || 0.75;
            pg.ops.push(
              ['line', b.x, b.y, b.x + b.w, b.y, t, c],
              ['line', b.x, b.y + b.h, b.x + b.w, b.y + b.h, t, c],
              ['line', b.x, b.y, b.x, b.y + b.h, t, c],
              ['line', b.x + b.w, b.y, b.x + b.w, b.y + b.h, t, c],
            );
          }
        };
      if (b.kind === 'line') return pg => pg.ops.push(['line', b.x1, b.y1, b.x2, b.y2, b.w || 0.75, b.c || '#000000']);
      if (b.kind === 'svg') return pg => pg.ops.push(['svg', b.d, b.x, b.y, b.fill || null, b.line || null, b.lw || 0]);
      if (b.kind === 'group') {
        const fig = T && parent ? T.node('Figure', parent, { alt: b.alt || 'Grafico' }) : null;
        const parts = b.blocks.map(x => absolute(x, null));
        return pg => {
          if (fig) {
            fig.bbox = [b.x, PH - b.y - b.h, b.x + b.w, PH - b.y];
            pg.ops.push(['bdc', fig]);
          }
          for (const d of parts) d(pg);
          if (fig) pg.ops.push(['emc']);
        };
      }
      if (b.kind === 'img') {
        const fig = T && parent ? T.node('Figure', parent, { alt: b.alt || 'Immagine' }) : null;
        return pg => {
          if (fig) {
            fig.bbox = [b.x, PH - b.y - b.h, b.x + b.w, PH - b.y];
            pg.ops.push(['bdc', fig]);
          }
          pg.ops.push(['img', b.img, b.x, b.y, b.w, b.h]);
          if (fig) pg.ops.push(['emc']);
        };
      }
      if (b.kind === 'frame') {
        const iw = Math.max(4, b.w - b.l - b.r),
          ih = Math.max(4, b.h - b.t - b.b);
        // testo che non entra: si riduce (come «adatta il testo» di PowerPoint), fino a metà
        let blocks = b.blocks,
          pieces,
          tot,
          k = 1;
        for (;;) {
          const L = { cur: null };
          pieces = [];
          for (const ib of blocks) pieces.push(...blockPieces(ib, 0, iw, true, null, L));
          tot = pieces.reduce((a, q) => a + q.h, 0);
          if (tot <= ih + 0.5 || !b.shrink || k <= 0.5) break;
          k -= 0.08;
          blocks = b.blocks.map(ib =>
            ib.type === 'p'
              ? {
                  ...ib,
                  size: (ib.size || 11) * k,
                  before: (ib.before || 0) * k,
                  after: (ib.after || 0) * k,
                  runs: ib.runs.map(r => ({ ...r, size: (r.size || ib.size || 11) * k })),
                }
              : ib,
          );
        }
        // tag: si creano qui, una volta sola, sui blocchi definitivi
        if (T && parent) {
          const L = { cur: null };
          pieces = [];
          for (const ib of blocks) pieces.push(...blockPieces(ib, 0, iw, true, parent, L));
        }
        const y0 = b.y + b.t + (b.anchor === 'ctr' ? (ih - tot) / 2 : b.anchor === 'b' ? ih - tot : 0);
        return pg => {
          let yy = y0;
          for (const q of pieces) {
            q.draw(pg, b.x + b.l, yy);
            yy += q.h;
          }
        };
      }
      return () => {};
    }
    for (let i = 0; i < doc.blocks.length; i++) {
      const b = doc.blocks[i];
      if (b.type === 'newpage') {
        if (i) newPage();
        continue;
      }
      if (b.type === 'abs') {
        const d = absolute(b, root);
        page.ops.push({ y: 0, draw: pg => d(pg) });
        continue;
      }
      if (b.type === 'break') {
        if (y > M.t + 0.01) newPage();
        continue;
      }
      if (b.pageBefore && y > M.t + 0.01) newPage();
      const pieces = blockPieces(b, 0, W, false, root, lists);
      // un titolo non resta da solo in fondo alla pagina: deve entrarci con almeno due righe di ciò che segue
      if (b.keepNext && pieces.length) {
        const need = pieces.reduce((a, q) => a + q.h, 0) + (doc.blocks[i + 1] ? Math.min(40, (doc.blocks[i + 1].size || 11) * 2.6) : 0);
        if (y + need > bottom() && y > M.t + 0.01 && need < bottom() - M.t) newPage();
      }
      let firstOnPage = pages.length;
      for (const q of pieces) {
        if (q.gap && y === M.t) continue; // nessuno spazio vuoto in cima a una pagina
        const before = pages.length;
        place(q.h, (pg, Y) => q.draw(pg, M.l, Y));
        // tabella che continua su una nuova pagina: si ripetono le righe d'intestazione
        if (pages.length !== before && pieces.header?.length && !q.row?.header) {
          const last = page.ops.pop();
          y -= q.h;
          // righe d'intestazione ripetute: decorazione (il lettore di schermo le ha già lette sulla prima pagina)
          for (const hq of pieces.header)
            place(hq.h, (pg, Y) => {
              const tmp = { ops: [] };
              hq.draw(tmp, M.l, Y);
              pg.ops.push(...tmp.ops.filter(o => o[0] !== 'bdc' && o[0] !== 'emc'));
            });
          page.ops.push(last);
          last.y = y;
          y += q.h;
        }
      }
    }
    return { pages, PW, PH, M };
  }

  // disegno sul PDF (le coordinate dell'impaginatore partono dall'alto)
  async function write(F, pdf, laid, doc, tagState = null) {
    const imgs = new Map();
    const embed = async im => {
      if (imgs.has(im)) return imgs.get(im);
      let e = null;
      try {
        e = im.kind === 'png' ? await pdf.embedPng(im.bytes) : await pdf.embedJpg(im.bytes);
      } catch {
        e = null;
      }
      imgs.set(im, e);
      return e;
    };
    const N = laid.pages.length;
    for (const [k, lp] of laid.pages.entries()) {
      const pg = pdf.addPage([laid.PW, laid.PH]),
        H = laid.PH;
      const ops = [];
      for (const o of lp.ops) o.draw({ ops }, o.y);
      // intestazione e piè di pagina (con il numero di pagina)
      for (const [part, top] of [
        [doc.header, true],
        [doc.footer, false],
      ]) {
        if (!part || !part.length) continue;
        const blocks = part.map(b =>
          b.type === 'p'
            ? {
                ...b,
                runs: b.runs.map(r => ({
                  ...r,
                  t: String(r.t ?? '')
                    .replace(/\{PAGE\}/g, String(k + 1))
                    .replace(/\{PAGES\}/g, String(N)),
                })),
              }
            : b,
        );
        const sub = render(F, { size: [laid.PW, laid.PH], margins: { ...laid.M, t: 0, b: 0 }, blocks }, null).pages[0];
        const h = sub.ops.reduce((m, o) => Math.max(m, o.y), 0) + 14;
        const y0 = top ? Math.max(18, doc.headerY ?? laid.M.t * 0.45) : laid.PH - Math.max(18, doc.footerY ?? laid.M.b * 0.45) - h + 6;
        for (const o of sub.ops) o.draw({ ops }, o.y + y0);
      }
      let inTag = false,
        inArt = false;
      const tagOn = !!tagState;
      for (const o of ops) {
        if (tagOn) {
          if (o[0] === 'bdc') {
            if (inArt) {
              pg.pushOperators(TagPdf.end());
              inArt = false;
            }
            pg.pushOperators(TagPdf.begin(pdf, pg, tagState, o[1]));
            inTag = true;
            continue;
          }
          if (o[0] === 'emc') {
            if (inTag) pg.pushOperators(TagPdf.end());
            inTag = false;
            continue;
          }
          if (!inTag && !inArt) {
            pg.pushOperators(TagPdf.artifact());
            inArt = true;
          }
        } else if (o[0] === 'bdc' || o[0] === 'emc') continue;
        if (o[0] === 'text') {
          const [, t, x, y, size, key, col] = o;
          if (t) pg.drawText(t, { x, y: H - y, size, font: F.font(key), color: color(col) });
        } else if (o[0] === 'line') {
          const [, x1, y1, x2, y2, th, col] = o;
          pg.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, thickness: th, color: color(col) });
        } else if (o[0] === 'rect') {
          const [, x, y, w, h, col] = o;
          pg.drawRectangle({ x, y: H - y - h, width: w, height: h, color: color(col) });
        } else if (o[0] === 'svg') {
          const [, d, x, y, fill, line, lw] = o;
          pg.drawSvgPath(d, { x, y: H - y, ...(fill ? { color: color(fill) } : {}), ...(line ? { borderColor: color(line), borderWidth: lw || 1 } : {}) });
        } else if (o[0] === 'img') {
          const [, im, x, y, w, h] = o;
          const e = await embed(im);
          if (e) pg.drawImage(e, { x, y: H - y - h, width: w, height: h });
        }
      }
      if (inArt || inTag) pg.pushOperators(TagPdf.end());
    }
  }

  // documento → PDF (con titolo e lingua nei metadati)
  async function make(doc, { onPage } = {}) {
    const pdf = await PDFLib.PDFDocument.create();
    const F = await fonts(pdf);
    const root = doc.tags === false ? null : TagPdf.node('Document');
    const st = root ? TagPdf.state() : null;
    let pages = 0;
    for (const sec of doc.sections || [doc]) {
      const laid = render(F, sec, onPage, root && sec.part ? TagPdf.node('Part', root, sec.part) : root);
      await write(F, pdf, laid, sec, st);
      pages += laid.pages.length;
    }
    if (root) TagPdf.finish(pdf, root, st, { lang: doc.lang || 'it-IT', title: doc.title || '', brand: doc.brand !== false });
    if (doc.title) pdf.setTitle(doc.title, { showInWindowTitleBar: true });
    pdf.setLanguage?.('it-IT');
    if (doc.brand === false) {
      pdf.setProducer('');
      pdf.setCreator('');
    } else {
      pdf.setProducer('file360');
      pdf.setCreator('file360');
    }
    return { bytes: await pdf.save({ useObjectStreams: true }), pages, missing: F.missing() };
  }
  return { make, famOf, SIZES, MM };
})();
