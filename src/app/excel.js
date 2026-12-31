import { clamp } from './avvio.js';
import { dividiVoci, sciogliRiquadri } from './excel-voci.js';
import { JSZip, PDFLib } from './librerie.js';
/* Fogli Excel: scrittura (XlsxOut) e lettura delle tabelle dei PDF (ExcelKit) */
/* =====================================================================
   XlsxOut — scrive un file Excel (.xlsx) vero: più fogli, numeri e date come valori
   (con il loro formato), grassetto, testo a capo, celle unite, larghezza delle colonne.
   ===================================================================== */
export const XlsxOut = (() => {
  const esc = s =>
    String(s ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const colName = i => {
    let s = '';
    i++;
    while (i > 0) {
      const m = (i - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      i = (i - 1 - m) / 26;
    }
    return s;
  };
  const ref = (r, c) => colName(c) + (r + 1);
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  // nomi dei fogli: max 31 caratteri, senza []:*?/\ e unici
  function sheetNames(list) {
    const used = new Set();
    return list.map((n, i) => {
      let b =
        String(n || `Foglio ${i + 1}`)
          .replace(/[\[\]:*?\/\\]/g, ' ')
          .replace(/^'+|'+$/g, '')
          .trim()
          .slice(0, 31) || `Foglio ${i + 1}`;
      let name = b,
        k = 2;
      while (used.has(name.toLowerCase())) {
        const suf = ` (${k++})`;
        name = b.slice(0, 31 - suf.length) + suf;
      }
      used.add(name.toLowerCase());
      return name;
    });
  }
  /* sheets: [{ name, rows: [[cell|null]], merges: [[r0,c0,r1,c1]], widths?: [caratteri], heights?: [punti], landscape?, freeze?, fit? }]
     cell: { v, t: 'n'|'d'|'s', fmt?, bold?, italic?, wrap?, align?: 'left'|'right'|'center', valign?: 'top'|'center'|'bottom',
             size?: punti, font?: 'Arial', color?: '#RRGGBB', indent?: livelli, f?: formula (v = valore calcolato), border?: { t, b, l, r: 'thin'|'medium'|'hair' }, fill?: '#RRGGBB' } */
  async function build(sheets, { title = '', creator = 'file360', font: baseFont = 'Calibri', fontSize = 11 } = {}) {
    const zip = new JSZip();
    const numFmts = new Map();
    const fmtId = code => {
      if (!code || code === 'General') return 0;
      if (code === '0') return 1;
      if (code === '0.00') return 2;
      if (code === '#,##0') return 3;
      if (code === '#,##0.00') return 4;
      if (code === '0%') return 9;
      if (code === '0.00%') return 10;
      if (!numFmts.has(code)) numFmts.set(code, 164 + numFmts.size);
      return numFmts.get(code);
    };
    const reg = () => {
      const list = [],
        idx = new Map();
      return {
        list,
        id: (key, xml) => {
          if (!idx.has(key)) {
            idx.set(key, list.length);
            list.push(xml);
          }
          return idx.get(key);
        },
      };
    };
    const fontsR = reg(),
      bordersR = reg(),
      fillsR = reg();
    const fontXml = (name, sz, b, i, col) =>
      `<font>${b ? '<b/>' : ''}${i ? '<i/>' : ''}<sz val="${sz}"/>${col ? `<color rgb="FF${col.replace('#', '').toUpperCase()}"/>` : ''}<name val="${esc(name)}"/><family val="2"/></font>`;
    fontsR.id([baseFont, fontSize, 0, 0, ''].join('|'), fontXml(baseFont, fontSize, 0, 0));
    fillsR.id('none', '<fill><patternFill patternType="none"/></fill>');
    fillsR.id('gray125', '<fill><patternFill patternType="gray125"/></fill>');
    bordersR.id('', '<border><left/><right/><top/><bottom/><diagonal/></border>');
    const side = (tag, st) => (st ? `<${tag} style="${st}"><color rgb="FF000000"/></${tag}>` : `<${tag}/>`);
    const xfs = [],
      xfKey = new Map();
    const styleOf = c => {
      const fname = c.font || baseFont,
        sz = Math.round((c.size || fontSize) * 2) / 2;
      const font = fontsR.id([fname, sz, c.bold ? 1 : 0, c.italic ? 1 : 0, c.color || ''].join('|'), fontXml(fname, sz, c.bold, c.italic, c.color));
      const bd = c.border || {};
      const bkey = ['l', 'r', 't', 'b'].map(k => bd[k] || '').join('|');
      const border =
        bkey === '|||'
          ? 0
          : bordersR.id(bkey, `<border>${side('left', bd.l)}${side('right', bd.r)}${side('top', bd.t)}${side('bottom', bd.b)}<diagonal/></border>`);
      const fill = c.fill
        ? fillsR.id(
            c.fill,
            `<fill><patternFill patternType="solid"><fgColor rgb="FF${c.fill.replace('#', '').toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>`,
          )
        : 0;
      const key = [fmtId(c.fmt), font, border, fill, c.wrap ? 1 : 0, c.align || '', c.valign || '', c.indent ? Math.min(15, Math.round(c.indent)) : 0].join(
        '|',
      );
      if (!xfKey.has(key)) {
        xfKey.set(key, xfs.length);
        xfs.push(key);
      }
      return xfKey.get(key);
    };
    styleOf({});
    const sst = [],
      sstIdx = new Map();
    const si = s => {
      if (!sstIdx.has(s)) {
        sstIdx.set(s, sst.length);
        sst.push(s);
      }
      return sstIdx.get(s);
    };
    let nStr = 0;
    const names = sheetNames(sheets.map(s => s.name));
    sheets.forEach((sh, k) => {
      const rows = sh.rows || [];
      const nCols = Math.max(1, sh.widths ? sh.widths.length : 0, ...rows.map(r => r.length));
      const widths =
        sh.widths ||
        Array.from({ length: nCols }, (_, c) => {
          let w = 6;
          rows.forEach(r => {
            const x = r[c];
            if (!x || x.span) return;
            if (x.t === 's' && r.filter(y => y && y.v !== '').length === 1 && r.length >= 1 && nCols > 1) return;
            /* testo da solo sulla riga: in Excel scorre nelle celle vuote accanto */ const t =
              x.t === 'n' ? x.shown || String(x.v) : x.t === 'd' ? '00/00/0000' : String(x.v);
            const longest = x.wrap ? Math.max(...t.split('\n').map(l => l.length)) : t.length;
            w = Math.max(w, Math.min(60, longest * (x.bold ? 1.1 : 1) + 2));
          });
          return w;
        });
      const xml = [
        HEAD,
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
      ];
      xml.push(
        sh.fit || sh.tabColor
          ? `<sheetPr>${sh.tabColor ? `<tabColor rgb="FF${sh.tabColor.replace('#', '').toUpperCase()}"/>` : ''}${sh.fit ? '<pageSetUpPr fitToPage="1"/>' : ''}</sheetPr>`
          : '',
      );
      const last = rows.length ? ref(Math.max(0, rows.length - 1), nCols - 1) : 'A1';
      xml.push(`<dimension ref="A1:${last}"/>`);
      xml.push(
        `<sheetViews><sheetView workbookViewId="0"${k === 0 ? ' tabSelected="1"' : ''}${sh.noGrid ? ' showGridLines="0"' : ''}${sh.zoom ? ` zoomScale="${sh.zoom}"` : ''}>${sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews>`,
      );
      xml.push('<sheetFormatPr defaultRowHeight="15"/>');
      xml.push(
        '<cols>' +
          widths
            .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${(Math.round(Math.max(0.3, w) * 100) / 100).toFixed(2)}" customWidth="1"/>`)
            .join('') +
          '</cols>',
      );
      xml.push('<sheetData>');
      // celle unite: bordi e stile sulle celle coperte (Excel li vuole su tutto il bordo dell'area unita)
      const covered = new Map();
      for (const [r0, c0, r1, c1] of sh.merges || []) {
        const top = rows[r0]?.[c0];
        if (!top) continue;
        const bd = top.border || {};
        for (let r = r0; r <= r1; r++)
          for (let c = c0; c <= c1; c++) {
            if (r === r0 && c === c0) continue;
            const b = { t: r === r0 ? bd.t : null, b: r === r1 ? bd.b : null, l: c === c0 ? bd.l : null, r: c === c1 ? bd.r : null };
            if (b.t || b.b || b.l || b.r || top.fill) covered.set(r + ',' + c, { t: 's', v: '', border: b, fill: top.fill, _cov: true });
          }
        if (r1 > r0 || c1 > c0) top.border = { t: bd.t, l: bd.l, b: r1 === r0 ? bd.b : null, r: c1 === c0 ? bd.r : null };
      }
      const nRows = Math.max(rows.length, sh.heights ? sh.heights.length : 0);
      for (let ri = 0; ri < nRows; ri++) {
        const r = rows[ri] || [];
        const cells = [];
        const n = Math.max(r.length, nCols);
        for (let ci = 0; ci < n; ci++) {
          let x = r[ci] || covered.get(ri + ',' + ci) || null;
          if (!x) continue;
          const empty = x.v === '' || x.v == null;
          if (empty && !x.f && !x.bold && !x.border && !x.fill && !x._cov) continue;
          const s = styleOf(x);
          const sa = s ? ` s="${s}"` : '';
          if (x.f)
            cells.push(
              `<c r="${ref(ri, ci)}"${sa}${x.t === 's' ? ' t="str"' : ''}><f>${esc(x.f)}</f>${empty || (x.t !== 's' && !Number.isFinite(x.v)) ? '' : `<v>${esc(x.v)}</v>`}</c>`,
            );
          else if (!empty && (x.t === 'n' || x.t === 'd')) {
            if (Number.isFinite(x.v)) cells.push(`<c r="${ref(ri, ci)}"${sa}><v>${x.v}</v></c>`);
          } else if (!empty) {
            nStr++;
            cells.push(`<c r="${ref(ri, ci)}"${sa} t="s"><v>${si(String(x.v))}</v></c>`);
          } else cells.push(`<c r="${ref(ri, ci)}"${sa}/>`);
        }
        const ht = sh.heights?.[ri];
        let attr = '';
        if (ht != null) attr = ` ht="${Math.max(0.75, Math.min(409, Math.round(ht * 100) / 100))}" customHeight="1"`;
        else {
          const lines = Math.max(1, ...r.map(x => (x && x.wrap ? String(x.v).split('\n').length : 1)));
          if (lines > 1) attr = ` ht="${15 * lines}" customHeight="1"`;
        }
        xml.push(`<row r="${ri + 1}"${attr}>${cells.join('')}</row>`);
      }
      xml.push('</sheetData>');
      if (sh.autoFilter) xml.push(`<autoFilter ref="${sh.autoFilter}"/>`);
      const merges = (sh.merges || []).filter(([r0, c0, r1, c1]) => r1 > r0 || c1 > c0);
      if (merges.length)
        xml.push(
          `<mergeCells count="${merges.length}">` +
            merges.map(([r0, c0, r1, c1]) => `<mergeCell ref="${ref(r0, c0)}:${ref(r1, c1)}"/>`).join('') +
            '</mergeCells>',
        );
      xml.push(
        sh.margins
          ? `<pageMargins left="${sh.margins}" right="${sh.margins}" top="${sh.margins}" bottom="${sh.margins}" header="0.1" footer="0.1"/>`
          : '<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>',
      );
      xml.push(`<pageSetup paperSize="${sh.paper || 9}" orientation="${sh.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>`);
      xml.push('</worksheet>');
      zip.file(`xl/worksheets/sheet${k + 1}.xml`, xml.join(''));
    });
    const xfXml = xfs.map(key => {
      const [f, font, border, fill, w, al, va, ind] = key.split('|');
      const align =
        +w || al || va || +ind
          ? `<alignment${al || +ind ? ` horizontal="${al || 'left'}"` : ''}${` vertical="${va || 'top'}"`}${+w ? ' wrapText="1"' : ''}${+ind ? ` indent="${ind}"` : ''}/>`
          : '';
      return `<xf numFmtId="${f}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${+f ? ' applyNumberFormat="1"' : ''}${+font ? ' applyFont="1"' : ''}${+border ? ' applyBorder="1"' : ''}${+fill ? ' applyFill="1"' : ''}${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`;
    });
    zip.file(
      'xl/styles.xml',
      HEAD +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        (numFmts.size
          ? `<numFmts count="${numFmts.size}">` + [...numFmts].map(([c, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(c)}"/>`).join('') + '</numFmts>'
          : '') +
        `<fonts count="${fontsR.list.length}">${fontsR.list.join('')}</fonts>` +
        `<fills count="${fillsR.list.length}">${fillsR.list.join('')}</fills>` +
        `<borders count="${bordersR.list.length}">${bordersR.list.join('')}</borders>` +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        `<cellXfs count="${xfXml.length}">${xfXml.join('')}</cellXfs>` +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    );
    zip.file(
      'xl/sharedStrings.xml',
      HEAD +
        `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${nStr}" uniqueCount="${sst.length}">` +
        sst.map(s => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('') +
        '</sst>',
    );
    zip.file(
      'xl/workbook.xml',
      HEAD +
        ('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>') +
        names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>',
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        names
          .map(
            (n, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `<Relationship Id="rId${names.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    );
    zip.file(
      '_rels/.rels',
      HEAD +
        ('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" ' +
          'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ' +
          'Target="xl/workbook.xml"/><Relationship Id="rId2" ' +
          'Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" ' +
          'Target="docProps/core.xml"/><Relationship Id="rId3" ' +
          'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" ' +
          'Target="docProps/app.xml"/></Relationships>'),
    );
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    zip.file(
      'docProps/core.xml',
      HEAD +
        (`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
          `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
          `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>${esc(creator)}</dc:creator><dcterms:created ` +
          `xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`),
    );
    zip.file(
      'docProps/app.xml',
      HEAD +
        `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${esc(creator)}</Application></Properties>`,
    );
    zip.file(
      '[Content_Types].xml',
      HEAD +
        ('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ' +
          'ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ' +
          'ContentType="application/xml"/>') +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        names
          .map(
            (n, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        ('<Override PartName="/xl/styles.xml" ' +
          'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override ' +
          'PartName="/xl/sharedStrings.xml" ' +
          'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>') +
        ('<Override PartName="/docProps/core.xml" ' +
          'ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ' +
          'ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'),
    );
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return { build, colName, MIME };
})();

/* =====================================================================
   PDF in Excel — le tabelle del PDF (anche senza linee, anche scansionate) diventano
   celle vere: colonne riconosciute dall'allineamento del testo o dalle linee della griglia,
   importi e date come numeri (formato italiano o inglese riconosciuto da solo), righe che
   vanno a capo riunite, intestazioni in grassetto.
   ===================================================================== */
export const ExcelKit = (() => {
  const median = a => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1];
  };
  const NUM_LIKE = /^[-+−–(]?\s?(?:[€£$]\s?)?[\d][\d.,' ]*\d?(?:\s?%)?\)?-?$|^[-+−–(]?\d+[.,]?\d*\)?-?$/;
  const isNumLike = t => {
    t = String(t).trim();
    return /\d/.test(t) && NUM_LIKE.test(t) && !/[a-z]/i.test(t.replace(/[€£$]/g, ''));
  };
  const DATE = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})$/;
  const isDateLike = t => DATE.test(String(t).trim());

  /* formato dei numeri del documento: «1.234,56» (italiano) o «1,234.56» (inglese) */
  function detectLocale(texts) {
    let it = 0,
      en = 0,
      punti = 0, // «52.948»: migliaia all'italiana, se niente dice che i punti sono decimali
      tre = false;
    for (const t of texts) {
      for (const m of String(t).matchAll(/\d[\d.,]*\d/g)) {
        const s = m[0];
        if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) punti++;
        else if (/^(0|\d{4,})\.\d{3}$|^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) tre = true;
        if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) it += 3;
        else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) en += 3;
        else if (/^\d+,\d{1,2}$/.test(s)) it++;
        else if (/^\d+\.\d{1,2}$/.test(s) && !DATE.test(s)) en++;
      }
    }
    // le ore scritte col punto («6.48») non fanno inglese un documento con le migliaia all'italiana
    if (punti >= 3 && !tre) return 'it';
    return en > it * 1.5 && en >= 3 ? 'en' : 'it';
  }
  const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
  /* valore di una cella: numero (con il suo formato), data, oppure testo così com'è */
  function parseValue(s, loc = 'it') {
    const raw0 = String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    // segni attaccati da una scansione («‘08/04/2024», «| 8.623,73 €»): se senza di loro è un numero o una data, vale quello
    const clean = raw0.replace(/^[‘’'"`|¦_—–=~:;,\s]+/, '').replace(/[‘’'"`|¦_—=~:;,\s]+$/, '');
    if (clean && clean !== raw0) {
      const p = parseValue1(clean, loc);
      if (p.t !== 's') return p;
    }
    return parseValue1(raw0, loc);
  }
  function parseValue1(s, loc) {
    const raw = s;
    if (!raw) return { t: 's', v: '' };
    const txt = { t: 's', v: raw };
    const dm = DATE.exec(raw);
    if (dm) {
      let d = +dm[1],
        m = +dm[2],
        y = +dm[3];
      if (loc === 'en' && m > 12 && d <= 12) [d, m] = [m, d];
      if (dm[3].length === 2) y += y < 50 ? 2000 : 1900;
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (m >= 1 && m <= 12 && d >= 1 && dt.getUTCDate() === d && y >= 1900 && y <= 2200)
        return { t: 'd', v: serial(y, m, d), fmt: dm[3].length === 2 ? 'dd/mm/yy' : 'dd/mm/yyyy', shown: raw };
      return txt;
    }
    let t = raw.replace(/^(?:[€£$]|eur|euro)\s*/i, '').replace(/\s*(?:[€£$]|eur|euro)$/i, '');
    let neg = false;
    if (/^\(.*\)$/.test(t)) {
      neg = true;
      t = t.slice(1, -1).trim();
    }
    if (/^[-−–]\s?/.test(t)) {
      neg = !neg;
      t = t.replace(/^[-−–]\s?/, '');
    } else if (/^\+\s?/.test(t)) t = t.replace(/^\+\s?/, '');
    t = t.replace(/^(?:[€£$]|eur)\s*/i, '');
    if (/\s?[-−–]$/.test(t)) {
      neg = !neg;
      t = t.replace(/\s?[-−–]$/, '');
    }
    let pct = false;
    if (/\s?%$/.test(t)) {
      pct = true;
      t = t.replace(/\s?%$/, '');
    }
    const dec = loc === 'en' ? '.' : ',',
      th = loc === 'en' ? ',' : '.';
    const E = c => '\\' + c;
    const reTh = new RegExp(`^\\d{1,3}(?:${E(th)}\\d{3})+(?:${E(dec)}\\d+)?$`),
      rePlain = new RegExp(`^\\d+(?:${E(dec)}\\d+)?$`),
      reDecOnly = new RegExp(`^${E(dec)}\\d+$`);
    if (!(reTh.test(t) || rePlain.test(t) || reDecOnly.test(t))) return txt;
    const [ip0, fp = ''] = t.split(dec);
    const ip = ip0.split(th).join('');
    // codici, non numeri: zeri iniziali (CAP, codici), numeri lunghi senza separatori (partite IVA, telefoni, conti)
    if (ip.length > 1 && ip[0] === '0' && !t.includes(th)) return txt;
    if (!t.includes(th) && !fp && ip.length >= 11) return txt;
    const v0 = Number((ip || '0') + (fp ? '.' + fp : ''));
    if (!Number.isFinite(v0)) return txt;
    let v = neg ? -v0 : v0;
    let fmt = t.includes(th) || fp ? '#,##0' + (fp ? '.' + '0'.repeat(Math.min(fp.length, 6)) : '') : '';
    if (pct) {
      v = v / 100;
      fmt = '0' + (fp ? '.' + '0'.repeat(Math.min(fp.length, 6)) : '') + '%';
    }
    // la valuta resta nel formato della cella (le lire dei documenti vecchi sono scritte «£»)
    const valuta = /€|\beur(o)?\b/i.test(raw) ? '€' : (/[£$]/.exec(raw) || [''])[0];
    if (valuta && !pct) fmt = `${fmt || '#,##0'} "${valuta}"`;
    if (neg && fmt) fmt = `${fmt};-${fmt}`;
    return { t: 'n', v: Number(v.toPrecision(15)), fmt, shown: raw };
  }

  const joinWords = ws => ws.reduce((s, w, i) => s + (i && !w.glue ? ' ' : '') + w.t, '');
  /* una riga di testo divisa in pezzi separati da spazi larghi (le possibili celle) */
  function segments(line) {
    const ws = [...line.words].sort((a, b) => a.x0 - b.x0);
    const em = line.size || 10;
    const segs = [];
    let cur = null;
    for (const w of ws) {
      if (cur) {
        const gap = w.x0 - cur.x1;
        const last = cur.words[cur.words.length - 1];
        const nb = isNumLike(w.t) || isDateLike(w.t),
          pb = isNumLike(last.t) || isDateLike(last.t);
        let split = gap > 0.9 * em;
        if (!split && gap > 0.42 * em && nb && pb) split = true; // due importi vicini
        if (!split && gap > 0.6 * em && nb !== pb && !/[.:]$/.test(last.t)) split = true; // testo e importo
        if (!split) {
          cur.words.push(w);
          cur.x1 = Math.max(cur.x1, w.x1);
          continue;
        }
      }
      cur = { words: [w], x0: w.x0, x1: w.x1 };
      segs.push(cur);
    }
    for (const s of segs) {
      s.t = joinWords(s.words);
      s.b = s.words.every(w => w.b);
      s.num = isNumLike(s.t) || isDateLike(s.t);
    }
    return segs;
  }

  /* colonne di un gruppo di righe: le fasce orizzontali che il testo occupa in (quasi) tutte le righe */
  function columnsOf(lines) {
    const counts = lines.map(l => l.segs.length);
    const maxC = Math.max(...counts);
    // le colonne si leggono dalle righe con gli importi (le intestazioni, spesso su più parole vicine, non fanno da ponte)
    const data = lines.filter(l => l.segs.length >= 2 && l.segs.some(s => s.num));
    const strong = data.length >= 2 ? data : lines.filter(l => l.segs.length >= Math.max(2, Math.round(maxC * 0.6)));
    const X0 = Math.floor(Math.min(...lines.flatMap(l => l.segs.map(s => s.x0)))),
      X1 = Math.ceil(Math.max(...lines.flatMap(l => l.segs.map(s => s.x1))));
    const W = X1 - X0 + 2,
      cov = new Uint16Array(W);
    for (const l of strong) for (const s of l.segs) for (let x = Math.max(0, Math.floor(s.x0 - X0)); x < Math.min(W, Math.ceil(s.x1 - X0)); x++) cov[x]++;
    const thr = Math.floor(strong.length * 0.12);
    const hulls = [];
    let a = -1;
    for (let x = 0; x <= W; x++) {
      const on = x < W && cov[x] > thr;
      if (on && a < 0) a = x;
      if (!on && a >= 0) {
        hulls.push({ x0: a + X0, x1: x + X0 });
        a = -1;
      }
    }
    // pezzi che cadono fuori da tutte le colonne (valori presenti solo in poche righe): colonna propria
    for (const l of lines)
      for (const s of l.segs) {
        if (hulls.some(h => Math.min(h.x1, s.x1) - Math.max(h.x0, s.x0) > 0)) continue;
        hulls.push({ x0: s.x0, x1: s.x1 });
      }
    hulls.sort((p, q) => p.x0 - q.x0);
    const merged = [];
    for (const h of hulls) {
      const l = merged[merged.length - 1];
      if (l && h.x0 < l.x1 - 0.5) l.x1 = Math.max(l.x1, h.x1);
      else merged.push({ ...h });
    }
    return merged;
  }
  const overlap = (h, s) => Math.min(h.x1, s.x1) - Math.max(h.x0, s.x0);
  function assign(cols, s) {
    let best = -1,
      bo = 0;
    cols.forEach((h, i) => {
      const o = overlap(h, s);
      if (o > bo) {
        bo = o;
        best = i;
      }
    });
    if (best >= 0) return best;
    const cx = (s.x0 + s.x1) / 2;
    let bd = Infinity;
    cols.forEach((h, i) => {
      const d = Math.min(Math.abs(cx - h.x0), Math.abs(cx - h.x1));
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  /* in una colonna di codici (CAP, codici articolo…) anche quelli senza zeri iniziali restano testo, come gli altri */
  function codeColumns(rows, r0, r1) {
    const nC = Math.max(0, ...rows.slice(r0, r1).map(r => r.length));
    for (let c = 0; c < nC; c++) {
      const col = rows
        .slice(r0, r1)
        .map(r => r[c])
        .filter(Boolean);
      if (!col.some(x => x.t === 's' && /^0\d+$/.test(x.v))) continue;
      for (const x of col)
        if (x.t === 'n' && !x.fmt && /^\d+$/.test(x.shown || '')) {
          x.t = 's';
          x.v = x.shown;
          delete x.fmt;
        }
    }
  }
  /* prezzi col punto («33.52») in un documento all'italiana: una colonna di soli valori così, dove almeno uno non può essere un'ora
     («33.52» sì, «17.40» no), sono decimali. La prima colonna resta com'è: lì stanno i numeri dei paragrafi («4.61») */
  function decimaliColPunto(rows, r0, r1) {
    const nC = Math.max(0, ...rows.slice(r0, r1).map(r => r.length));
    for (let c = 1; c < nC; c++) {
      const col = rows
        .slice(r0, r1)
        .map(r => r[c])
        .filter(x => x && /^\d[\d.,]*$/.test(String(x.shown ?? x.v)));
      const punti = col.filter(x => x.t === 's' && /^\d+\.\d{2}$/.test(x.v));
      if (punti.length < 2 || punti.length < col.length) continue;
      if (!punti.some(x => +x.v.split('.')[0] > 24 || +x.v.split('.')[1] > 59)) continue;
      for (const x of punti) Object.assign(x, { t: 'n', shown: x.v, v: Number(x.v), fmt: '#,##0.00' });
    }
  }
  /* una pagina (righe di testo e tabelle con griglia, in punti) → righe di celle per il foglio */
  function pageGrid(pagina, { loc = 'it', merge = true, content = 'all', types = true } = {}) {
    const layout = sistema(pagina);
    const val = (s, bold) => {
      const p = types ? parseValue(s, loc) : { t: 's', v: String(s).trim() };
      if (bold) p.bold = true;
      return p;
    };
    const lines = (layout.lines || [])
      .filter(l => l.words.length)
      .map(l => ({ ...l, segs: segments(l) }))
      .sort((a, b) => a.base - b.base);
    // gruppi di righe vicine che contengono almeno due righe «a colonne»
    const blocks = [];
    {
      let run = [];
      const flush = () => {
        // dentro il gruppo, due righe di seguito «a un solo pezzo» separano due tabelle diverse
        let cur = [];
        const close = () => {
          const multi = cur.filter(l => l.segs.length >= 2);
          if (multi.length >= 2) {
            const a = cur.indexOf(multi[0]),
              b = cur.lastIndexOf(multi[multi.length - 1]);
            blocks.push(cur.slice(a, b + 1));
          }
          cur = [];
        };
        // (le righe brevi a un pezzo — titoletti come «2) crediti» — restano dentro la tabella; le righe di testo lunghe la chiudono)
        const rx0 = Math.min(...run.map(l => l.x0)),
          rx1 = Math.max(...run.map(l => l.x1));
        const wide = l => l.segs.length < 2 && l.x1 - l.x0 > (rx1 - rx0) * 0.55;
        run.forEach((l, i) => {
          if (wide(l) && cur.length && wide(cur[cur.length - 1])) {
            const keep = cur.pop();
            close();
            cur.push(keep);
          }
          cur.push(l);
        });
        close();
        run = [];
      };
      lines.forEach((l, i) => {
        const prev = run[run.length - 1];
        if (prev && l.top - prev.bottom > Math.max(prev.size, l.size) * 1.9) flush();
        run.push(l);
      });
      flush();
    }
    const inBlock = new Map();
    blocks.forEach((b, bi) => b.forEach(l => inBlock.set(l, bi)));
    const items = [
      ...lines.filter(l => !inBlock.has(l)).map(l => ({ y: l.top, kind: 'line', l })),
      ...blocks.map((b, bi) => ({ y: b[0].top, kind: 'block', b, bi })),
      ...(layout.tables || []).map(t => ({ y: t.y0, kind: 'table', t })),
    ].sort((p, q) => p.y - q.y);
    const rows = [],
      merges = [],
      shapes = [];
    let lastBottom = null,
      nTables = 0;
    const gapRow = (top, size) => {
      if (lastBottom != null && rows.length && top - lastBottom > (size || 10) * 1.6 && rows[rows.length - 1].length) rows.push([]);
    };
    for (const it of items) {
      if (it.kind === 'line') {
        if (content === 'tables') continue;
        const l = it.l;
        gapRow(l.top, l.size);
        rows.push(
          // (tre pezzi staccati senza numeri: l'intestazione di una tabella, divisa da una descrizione su tutta la larghezza)
          l.segs.length >= 3 || (l.segs.length === 2 && l.segs.some(s => s.num))
            ? l.segs.map(s => val(s.t, s.b))
            : [
                val(
                  joinWords(l.segs.flatMap(s => s.words)),
                  l.words.every(w => w.b),
                ),
              ],
        );
        lastBottom = l.bottom;
        continue;
      }
      if (it.kind === 'block') {
        const b = it.b;
        if (content === 'tables' && rows.length) rows.push([]);
        else gapRow(b[0].top, b[0].size);
        const cols = columnsOf(b);
        const pitches = b.slice(1).map((l, i) => l.base - b[i].base);
        const mp = median(pitches) || b[0].size * 1.2;
        const out = [];
        let firstData = -1;
        b.forEach((l, i) => {
          const cells = new Array(cols.length).fill(null);
          // intestazione su più colonne scritta come un pezzo solo: si divide parola per parola tra le colonne
          const segsL =
            l.segs.length < 2 || l.segs.some(s => s.num)
              ? l.segs
              : l.segs.flatMap(s => {
                  if (s.words.length < 2) return [s];
                  const ks = s.words.map(w => assign(cols, w));
                  if (new Set(ks).size < 2 || ks.some((k, j) => j && k < ks[j - 1])) return [s];
                  const parts = [];
                  s.words.forEach((w, j) => {
                    const last = parts[parts.length - 1];
                    if (last && last.k === ks[j]) {
                      last.words.push(w);
                      last.x1 = w.x1;
                    } else parts.push({ k: ks[j], words: [w], x0: w.x0, x1: w.x1 });
                  });
                  return parts.map(q => ({ ...q, t: joinWords(q.words), num: false, b: q.words.every(w => w.b) }));
                });
          for (const s of segsL) {
            const c = assign(cols, s);
            cells[c] = cells[c] ? { ...cells[c], t: cells[c].t + ' ' + s.t, words: [...cells[c].words, ...s.words] } : { t: s.t, words: s.words, num: s.num };
          }
          const prev = out[out.length - 1];
          // riga che continua la precedente (descrizione andata a capo)
          if (merge && prev && i > 0) {
            const filled = cells.map((c, k) => (c ? k : -1)).filter(k => k >= 0);
            const noNum = filled.every(k => !isNumLike(cells[k].t) && !isDateLike(cells[k].t));
            const sameCols = filled.every(k => prev.cells[k] && !isNumLike(prev.cells[k].t) && !isDateLike(prev.cells[k].t));
            const tight = l.base - b[i - 1].base < mp * 0.86;
            const noLead = filled[0] > 0 && prev.cells[0];
            const prevHasData = prev.cells.some(c => c && (isNumLike(c.t) || isDateLike(c.t)));
            if (filled.length && noNum && sameCols && (tight || (noLead && prevHasData))) {
              filled.forEach(k => {
                prev.cells[k] = { ...prev.cells[k], t: prev.cells[k].t + ' ' + cells[k].t, words: [...prev.cells[k].words, ...cells[k].words] };
              });
              prev.bottom = l.bottom;
              return;
            }
          }
          if (firstData < 0 && cells.some(c => c && (isNumLike(c.t) || isDateLike(c.t)))) firstData = out.length;
          out.push({ cells, l, bottom: l.bottom });
        });
        const r0 = rows.length;
        out.forEach((r, ri) => {
          const header = firstData > 0 && ri < firstData;
          rows.push(r.cells.map(c => (c ? val(c.t, header || c.words.every(w => w.b)) : null)));
        });
        codeColumns(rows, r0, rows.length);
        if (types && loc === 'it') decimaliColPunto(rows, r0, rows.length);
        shapes.push({
          kind: 'block',
          x0: Math.min(...cols.map(c => c.x0)),
          x1: Math.max(...cols.map(c => c.x1)),
          y0: b[0].top,
          y1: b[b.length - 1].bottom,
          cols: cols.slice(1).map((c, i) => (cols[i].x1 + c.x0) / 2),
        });
        nTables++;
        lastBottom = b[b.length - 1].bottom;
        continue;
      }
      // tabella con la griglia disegnata
      const t = it.t;
      if (content === 'tables' && rows.length) rows.push([]);
      else gapRow(t.y0, 10);
      // righe della griglia che contengono più righe di testo allineate in più colonne (elenco senza linee orizzontali): si dividono
      const bands = [];
      for (let r = 0; r < t.R; r++) {
        const cs = t.cells.filter(c => c.r0 === r && c.r1 === r + 1);
        const bases = [];
        for (const c of cs) for (const rr of c.rows || []) bases.push({ base: rr.base, c, size: median(rr.words.map(w => w.size || 10)) || 10 });
        bases.sort((p, q) => p.base - q.base);
        const cl = [];
        for (const x of bases) {
          const k = cl.find(q => Math.abs(q.base - x.base) < x.size * 0.5);
          if (k) k.n.add(x.c);
          else cl.push({ base: x.base, n: new Set([x.c]) });
        }
        const multiCols = cs.some(c => c.voce) ? 0 : cs.filter(c => (c.rows || []).length >= 2).length;
        bands.push(cl.length >= 2 && multiCols >= 2 && cl.filter(q => q.n.size >= 2).length >= 2 ? cl.map(q => q.base) : null);
      }
      const rowStart = [];
      let acc = 0;
      for (let r = 0; r < t.R; r++) {
        rowStart.push(acc);
        acc += bands[r] ? bands[r].length : 1;
      }
      const base0 = rows.length;
      const grid = Array.from({ length: acc }, () => new Array(t.C).fill(null));
      for (const c of t.cells) {
        const txtRows = (c.rows || []).map(r => ({ base: r.base, t: joinWords(r.words), b: r.words.every(w => w.b) }));
        if (c.r1 - c.r0 === 1 && bands[c.r0]) {
          const bs = bands[c.r0];
          for (const tr of txtRows) {
            let k = 0,
              bd = Infinity;
            bs.forEach((b, i) => {
              const d = Math.abs(b - tr.base);
              if (d < bd) {
                bd = d;
                k = i;
              }
            });
            const gr = rowStart[c.r0] + k;
            const prev = grid[gr][c.c0];
            grid[gr][c.c0] = prev ? { t: prev.t + ' ' + tr.t, b: prev.b && tr.b } : { t: tr.t, b: tr.b };
          }
          continue;
        }
        const r0 = rowStart[c.r0],
          r1 = (c.r1 < t.R ? rowStart[c.r1] : acc) - 1;
        grid[r0][c.c0] = { t: txtRows.map(r => r.t).join(' '), b: txtRows.length > 0 && txtRows.every(r => r.b) };
        if (r1 > r0 || c.c1 - c.c0 > 1) merges.push([base0 + r0, c.c0, base0 + r1, c.c1 - 1]);
      }
      grid.forEach(r => rows.push(r.map(c => (c && c.t ? val(c.t, c.b) : null))));
      codeColumns(rows, base0, rows.length);
      if (types && loc === 'it') decimaliColPunto(rows, base0, rows.length);
      shapes.push({ kind: 'table', x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, cols: t.xs.slice(1, -1) });
      nTables++;
      lastBottom = t.y1;
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    return { rows, merges, shapes, nTables };
  }
  /* ---------- foglio che riproduce la tabella come nel PDF: larghezze delle colonne, altezze delle righe,
     bordi, celle unite, allineamenti e dimensione del testo ---------- */
  const PT2CH = pt => Math.max(0.4, ((pt * 96) / 72 - 5) / 7); // larghezza colonna di Excel (caratteri «0» di Calibri 11)
  function cellLines(c) {
    if (c.lines) return c.lines;
    return (c.rows || []).map(r => {
      const size = median(r.words.map(w => w.size || 10)) || 10;
      return {
        text: r.words.reduce((t, w, i) => t + (i && !w.glue ? ' ' : '') + w.t, ''),
        size,
        base: r.base,
        words: r.words.map(w => ({ ...w, y0: r.base - (w.size || size) * 0.78, y1: r.base + (w.size || size) * 0.22 })),
      };
    });
  }
  /* celle «unite» solo perché nella scansione manca un pezzo di linea: se il testo dentro sta in colonne (o righe)
     distinte della griglia, la cella si divide di nuovo, così ogni dato torna nella sua cella */
  function regroup(words) {
    const ws = [...words].sort((a, b) => a.y0 + a.y1 - (b.y0 + b.y1));
    const lines = [];
    for (const w of ws) {
      const l = lines.find(l => Math.min(l.y1, w.y1) - Math.max(l.y0, w.y0) > Math.min(l.y1 - l.y0, w.y1 - w.y0) * 0.5);
      if (l) {
        l.words.push(w);
        l.y0 = Math.min(l.y0, w.y0);
        l.y1 = Math.max(l.y1, w.y1);
      } else lines.push({ y0: w.y0, y1: w.y1, words: [w] });
    }
    return lines
      .sort((a, b) => a.y0 - b.y0)
      .map(l => {
        l.words.sort((a, b) => a.x0 - b.x0);
        return { text: l.words.map(w => w.t).join(' '), size: median(l.words.map(w => w.size || 9)), words: l.words };
      });
  }
  function splitMerged(t) {
    const out = [];
    for (const c of t.cells) {
      // cella unita davvero (dove la griglia è interrotta non c'è nemmeno un pezzo di linea): il testo resta insieme
      if (c.cut != null && c.cut < 0.15) {
        out.push(c);
        continue;
      }
      const ls = cellLines(c);
      const words = ls.flatMap(l => l.words.map(w => ({ ...w, size: w.size || l.size })));
      let parts = [c];
      if (words.length && c.c1 - c.c0 > 1) {
        const xs = t.xs.slice(c.c0, c.c1 + 1);
        const colOfW = w => {
          const cx = (w.x0 + w.x1) / 2;
          for (let k = 0; k < xs.length - 1; k++) if (cx >= xs[k] && cx < xs[k + 1]) return k;
          return -1;
        };
        const crosses = words.some(w => xs.slice(1, -1).some(x => w.x0 < x - 2 && w.x1 > x + 2));
        const used = new Set(words.map(colOfW));
        if (!crosses && used.size >= 2 && !used.has(-1)) {
          parts = xs.slice(0, -1).map((x, k) => {
            const ws = words.filter(w => colOfW(w) === k);
            return { ...c, c0: c.c0 + k, c1: c.c0 + k + 1, x0: xs[k], x1: xs[k + 1], bl: true, br: true, lines: regroup(ws), rows: undefined };
          });
        }
      }
      for (const q of parts) {
        const ws = cellLines(q).flatMap(l => l.words.map(w => ({ ...w, size: w.size || l.size })));
        if (ws.length && q.r1 - q.r0 > 1) {
          const ys = t.ys.slice(q.r0, q.r1 + 1);
          const rowOfW = w => {
            const cy = (w.y0 + w.y1) / 2;
            for (let k = 0; k < ys.length - 1; k++) if (cy >= ys[k] && cy < ys[k + 1]) return k;
            return -1;
          };
          const crosses = ws.some(w => ys.slice(1, -1).some(y => w.y0 < y - 2 && w.y1 > y + 2));
          const used = new Set(ws.map(rowOfW));
          if (!crosses && used.size >= 2 && !used.has(-1)) {
            ys.slice(0, -1).forEach((y, k) =>
              out.push({
                ...q,
                r0: q.r0 + k,
                r1: q.r0 + k + 1,
                y0: ys[k],
                y1: ys[k + 1],
                bt: true,
                bb: true,
                lines: regroup(ws.filter(w => rowOfW(w) === k)),
                rows: undefined,
              }),
            );
            continue;
          }
        }
        out.push(q);
      }
    }
    return { ...t, cells: out };
  }
  // dimensione del carattere dalla larghezza della riga (metriche di Helvetica/Arial): in Excel il testo occupa la stessa larghezza che nel PDF
  let _hv = null,
    _hb = null;
  function sizeFromWidth(text, widthPt, bold) {
    try {
      if (!_hv) {
        _hv = PDFLib.StandardFontEmbedder.for(PDFLib.StandardFonts.Helvetica);
        _hb = PDFLib.StandardFontEmbedder.for(PDFLib.StandardFonts.HelveticaBold);
      }
      const t = String(text).replace(/[^\x20-\x7e\xa0-\xff]/g, 'n');
      if (t.replace(/\s/g, '').length < 4) return null;
      const a = _hv.widthOfTextAtSize(t, 1),
        b = _hb.widthOfTextAtSize(t, 1);
      const adv = bold === true ? b : bold === false ? a : (a + b) / 2;
      return adv > 0 ? widthPt / adv : null;
    } catch {
      return null;
    }
  }
  function geoSheet(L0, { loc = 'it', types = true, oneLine = false } = {}) {
    const L = sistema({ ...L0, tables: (L0.tables || []).filter(t => t.cells && t.cells.length).map(splitMerged) });
    const tables = L.tables;
    if (!tables.length) return null;
    const val = (s, extra) => {
      const p = types ? parseValue(s, loc) : { t: 's', v: String(s).trim() };
      return Object.assign(p, extra);
    };
    // confini delle colonne: quelli di tutte le tabelle della pagina (più l'inizio del testo libero, se sta più a sinistra)
    const free = (L.lines || []).filter(l => l.words && l.words.length);
    let X = tables.flatMap(t => t.xs);
    const minFree = free.length ? Math.min(...free.map(l => l.x0)) : Infinity;
    if (minFree < Math.min(...X) - 4) X.push(minFree - 1);
    X.sort((a, b) => a - b);
    const XS = [];
    for (const x of X) {
      const l = XS[XS.length - 1];
      if (l && x - l.max <= 2.5) {
        l.max = x;
        l.sum += x;
        l.n++;
      } else XS.push({ max: x, sum: x, n: 1 });
    }
    X = XS.map(c => c.sum / c.n);
    const near = x => {
      let k = 0,
        d = Infinity;
      X.forEach((v, i) => {
        if (Math.abs(v - x) < d) {
          d = Math.abs(v - x);
          k = i;
        }
      });
      return k;
    };
    const startCol = x => {
      let k = 0;
      X.forEach((v, i) => {
        if (v <= x + 1.5) k = i;
      });
      return Math.min(k, Math.max(0, X.length - 2));
    };
    // elementi dall'alto in basso: tabelle e fasce di testo libero
    const bands = [];
    for (const l of [...free].sort((a, b) => a.top - b.top)) {
      const b = bands[bands.length - 1];
      if (b && l.top < b.y1 - Math.min(b.h, l.bottom - l.top) * 0.4) {
        b.lines.push(l);
        b.y1 = Math.max(b.y1, l.bottom);
      } else bands.push({ y0: l.top, y1: l.bottom, h: l.bottom - l.top, lines: [l] });
    }
    const items = [...tables.map(t => ({ y0: t.ys[0], y1: t.ys[t.ys.length - 1], t })), ...bands.map(b => ({ y0: b.y0, y1: b.y1, b }))].sort(
      (a, b) => a.y0 - b.y0,
    );
    const rows = [],
      heights = [],
      merges = [];
    const ensure = (r, c) => {
      while (rows.length <= r) {
        rows.push([]);
        heights.push(null);
      }
      return rows[r];
    };
    let cur = null,
      nTables = 0;
    const shapes = [];
    let confuse = 0; // righe con più importi finiti nella stessa cella
    for (const it of items) {
      if (cur != null && it.y0 - cur > 2) {
        ensure(rows.length);
        heights[rows.length - 1] = Math.min(409, it.y0 - cur);
      }
      if (it.t) {
        const t = it.t,
          base = rows.length;
        for (let i = 0; i < t.ys.length - 1; i++) {
          ensure(base + i);
          heights[base + i] = t.ys[i + 1] - t.ys[i];
        }
        const thick = (t.border || 6) >= 12 ? 'medium' : 'thin';
        {
          // dimensione tipica del testo della tabella (per uniformare le stime riga per riga)
          const all = t.cells
            .flatMap(c =>
              cellLines(c)
                .filter(l => l.text && l.words?.length)
                .map(l => {
                  const a = Math.min(...l.words.map(q => q.x0)),
                    z = Math.max(...l.words.map(q => q.x1));
                  return sizeFromWidth(l.text, z - a, null) || l.size;
                }),
            )
            .filter(Boolean);
          t._med = all.length >= 4 ? median(all) : null;
        }
        for (const c of t.cells) {
          const R0 = base + c.r0,
            R1 = base + c.r1 - 1,
            C0 = near(c.x0),
            C1 = Math.max(near(c.x0), near(c.x1) - 1);
          const ls = cellLines(c).filter(l => l.text && l.text.trim());
          const border = {
            t: c.bt !== false ? thick : null,
            b: c.bb !== false ? thick : null,
            l: c.bl !== false ? thick : null,
            r: c.br !== false ? thick : null,
          };
          let cell = { t: 's', v: '', border, font: 'Arial', size: 9, wrap: true, valign: 'top' };
          if (ls.length) {
            const ws = ls.flatMap(l => l.words);
            const bk = ws.some(q => q.b != null) ? ws.filter(q => q.b).length > ws.length / 2 : null;
            const sizes = ls.map(l => {
              const a = Math.min(...l.words.map(q => q.x0)),
                z = Math.max(...l.words.map(q => q.x1));
              return sizeFromWidth(l.text, z - a, bk) || l.size || 9;
            });
            let size = median(sizes) || 9;
            if (t._med) size = clamp(size, t._med * 0.8, t._med * 1.2);
            size = Math.floor(size * 0.97 * 2) / 2;
            const bold = ws.filter(w => w.b).length > ws.length / 2;
            // allineamento orizzontale e verticale del testo dentro la cella
            const w = c.x1 - c.x0,
              hh = c.y1 - c.y0;
            const gaps = ls.map(l => {
              const a = Math.min(...l.words.map(q => q.x0)),
                z = Math.max(...l.words.map(q => q.x1));
              return [a - c.x0, c.x1 - z];
            });
            let align = 'left';
            if (gaps.every(([a, z]) => Math.abs(a - z) < Math.max(3, w * 0.12)) && gaps.some(([a]) => a > Math.max(4, w * 0.08))) align = 'center';
            else if (gaps.every(([a, z]) => z < a && z < Math.max(6, w * 0.15))) align = 'right';
            const iy0 = Math.min(...ws.map(q => q.y0)),
              iy1 = Math.max(...ws.map(q => q.y1));
            const tg = iy0 - c.y0,
              bg = c.y1 - iy1;
            const valign = Math.abs(tg - bg) < Math.max(3, hh * 0.15) ? 'center' : bg < tg ? 'bottom' : 'top';
            const text = oneLine || ls.length === 1 ? ls.map(l => l.text).join(' ') : ls.map(l => l.text).join('\n');
            cell = ls.length === 1 || oneLine ? val(text, {}) : { t: 's', v: text };
            Object.assign(cell, { border, font: 'Arial', size: clamp(size, 5, 36), bold, align, valign, wrap: true });
          }
          ensure(R1);
          rows[R0][C0] = cell; // il valore di una cella unita sta nella prima riga dell'area unita
          if (R1 > R0 || C1 > C0) merges.push([R0, C0, R1, C1]);
        }
        shapes.push({ kind: 'table', x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, cols: t.xs.slice(1, -1) });
        nTables++;
      } else {
        const r = rows.length;
        ensure(r);
        const b = it.b;
        heights[r] = Math.max(b.y1 - b.y0, 6) * 1.12;
        let confusa = false;
        for (const l of b.lines) {
          const size = Math.round((l.size || median(l.words.map(w => w.size || 10)) || 10) * 2) / 2;
          // pezzi della riga separati da spazi larghi (es. «TOTALE» e l'importo): ognuno nella colonna dove sta sulla pagina
          for (const sg of segments({ ...l, size })) {
            let C = startCol(sg.x0);
            // testo allineato a destra di una colonna (come «TOTALE» accanto all'importo): va nella colonna dove finisce
            const Cend = Math.max(0, X.findIndex(x => x >= sg.x1 - 1.5) - 1);
            const rightAligned = Cend >= 0 && Cend > C && Math.abs(X[Cend + 1] - sg.x1) < 6;
            if (rightAligned) C = Cend;
            const v = val(sg.t, {
              font: 'Arial',
              size: clamp(size, 5, 36),
              bold: sg.words.every(w => w.b),
              valign: 'bottom',
              ...(rightAligned ? { align: 'right' } : {}),
            });
            if (rows[r][C] && rows[r][C].v !== '') {
              confusa ||= v.t !== 's';
              rows[r][C] = val(String(rows[r][C].shown || rows[r][C].v) + ' ' + sg.t, { font: 'Arial', size: clamp(size, 5, 36), valign: 'bottom' });
            } else rows[r][C] = v;
          }
        }
        if (confusa) confuse++;
      }
      cur = Math.max(cur ?? it.y1, it.y1);
    }
    // accanto alle tabelle disegnate c'è un elenco senza linee, con colonne sue: il foglio si fa dall'allineamento del testo
    if (confuse >= 3) return null;
    const widths = X.slice(1).map((x, i) => PT2CH(x - X[i]));
    if (types && loc === 'it') decimaliColPunto(rows, 0, rows.length);
    return { rows, merges, heights, widths, shapes, nTables, geo: true, landscape: (L.w || 0) > (L.h || 0), colsPt: X };
  }
  /* più pagine con la stessa tabella in un solo foglio: colonne allineate, intestazione ripetuta una volta */
  function concatGeo(gs) {
    const ref = gs[0];
    const same = gs.every(
      g => g.widths.length === ref.widths.length && g.widths.every((w, i) => Math.abs(w - ref.widths[i]) <= Math.max(1, ref.widths[i] * 0.06)),
    );
    if (!same) return null;
    const rows = [],
      heights = [],
      merges = [],
      seen = new Set();
    gs.forEach((g, gi) => {
      const skip = new Set();
      g.rows.forEach((r, i) => {
        const filled = r.filter(c => c && c.v !== '');
        if (filled.length < 2) return;
        const key = r.map(c => (c ? String(c.v) : '')).join('\u0001');
        const isHead = filled.every(c => c.t === 's') && (filled.some(c => c.bold) || i < 3);
        if (isHead && seen.has(key)) skip.add(i);
        else if (isHead) seen.add(key);
      });
      const map = [];
      let k = rows.length;
      g.rows.forEach((r, i) => {
        map[i] = k;
        if (!skip.has(i)) {
          rows.push(r);
          heights.push(g.heights[i]);
          k++;
        } else map[i] = -1;
      });
      for (const [r0, c0, r1, c1] of g.merges) if (map[r0] >= 0 && map[r1] >= 0) merges.push([map[r0], c0, map[r1], c1]);
    });
    return { rows, heights, merges, widths: ref.widths, landscape: ref.landscape, geo: true };
  }
  /* la pagina pronta per il foglio: riquadri che racchiudono un elenco sciolti, righe della griglia con più voci divise */
  const isValue = t => isNumLike(t) || isDateLike(t) || /^[-–—]$/.test(t);
  function sistema(layout) {
    const L = sciogliRiquadri(layout, segments);
    return L.tables?.length ? { ...L, tables: L.tables.map(t => dividiVoci(t, isValue)) } : L;
  }
  function texts(layout) {
    return [
      ...(layout.lines || []).flatMap(l => l.words.map(w => w.t)),
      ...(layout.tables || []).flatMap(t => t.cells.flatMap(c => (c.rows || []).flatMap(r => r.words.map(w => w.t)))),
    ];
  }
  /* più pagine in un solo foglio: righe una sotto l'altra; le intestazioni di tabella ripetute a ogni pagina si tolgono */
  function concat(grids) {
    const rows = [],
      merges = [],
      seenHead = new Set();
    grids.forEach((g, gi) => {
      if (gi && rows.length) rows.push([]);
      const off = rows.length;
      const skip = new Set();
      g.rows.forEach((r, i) => {
        const key = r.map(c => (c ? String(c.v) : '')).join('\u0001');
        const isHead = r.filter(Boolean).length >= 2 && r.every(c => !c || (c.bold && c.t === 's'));
        if (isHead) {
          if (seenHead.has(key)) skip.add(i);
          else seenHead.add(key);
        }
      });
      const map = [];
      let k = 0;
      g.rows.forEach((r, i) => {
        map[i] = off + k;
        if (!skip.has(i)) {
          rows.push(r);
          k++;
        }
      });
      for (const [r0, c0, r1, c1] of g.merges) if (!skip.has(r0)) merges.push([map[r0], c0, map[r1], c1]);
    });
    return { rows, merges };
  }
  return { parseValue, detectLocale, segments, pageGrid, geoSheet, concatGeo, texts, concat, isNumLike, splitMerged };
})();
