import { openPdf, rangesText, sec, workspace } from '../app/attrezzi-pdf.js';
import { checkbox, plural, seg, showResult } from '../app/avvio.js';
import { DocFields } from '../app/docfields.js';
import { aggiungiStile, h, ic } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { JSZip } from '../app/librerie.js';
import { handoff } from '../app/navigazione.js';
import { Report } from '../app/tipo-documento.js';
import { TextOf, WordStats, statsCards } from './conta-parole.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-tesi.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-tesi');
/* Tesi: impaginazione e controlli */
/* ---------- tesi: il modello Word pronto per scrivere e il controllo del PDF finale ---------- */
const TESI_PRESETS = {
  std: { label: 'Standard', font: 'Times New Roman', size: 12, line: 1.5, top: 2.5, bottom: 2.5, inner: 3.5, outer: 2.5, notes: 10, mirror: false },
  fr: { label: 'Fronte/retro', font: 'Times New Roman', size: 12, line: 1.5, top: 2.5, bottom: 2.5, inner: 3.5, outer: 2.5, notes: 10, mirror: true },
  gar: { label: 'Garamond', font: 'Garamond', size: 12, line: 1.5, top: 2.5, bottom: 2.5, inner: 3.5, outer: 2.5, notes: 10, mirror: false },
  ari: { label: 'Arial 11', font: 'Arial', size: 11, line: 1.5, top: 2.5, bottom: 2.5, inner: 3, outer: 2.5, notes: 9, mirror: false },
};

const ThesisDocx = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const tw = cm => Math.round(cm * 567);
  const run = (t, { b = false, i = false, sz = null, caps = false } = {}) =>
    `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${caps ? '<w:caps/>' : ''}${sz ? `<w:sz w:val="${sz * 2}"/><w:szCs w:val="${sz * 2}"/>` : ''}</w:rPr><w:t ` +
    `xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const p = (content, { style = null, align = null, before = null, after = null, pageBreak = false, keep = false } = {}) =>
    `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keep ? '<w:keepNext/>' : ''}${pageBreak ? '<w:pageBreakBefore/>' : ''}${before != null || after != null ? `<w:spacing${before != null ? ` w:before="${before}"` : ''}${after != null ? ` w:after="${after}"` : ''}/>` : ''}${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${content}</w:p>`;
  function build(o) {
    const P = o.preset,
      line = Math.round(240 * P.line);
    const front = [
      p(run(o.uni || 'Università degli Studi di …', { b: true, sz: 16, caps: true }), { align: 'center', after: 120, style: 'Frontespizio' }),
      o.dip ? p(run(o.dip, { sz: 13 }), { align: 'center', after: 60, style: 'Frontespizio' }) : '',
      o.corso
        ? p(run('Corso di laurea ' + (o.tipo === 'magistrale' ? 'magistrale ' : '') + 'in ' + o.corso, { sz: 13 }), {
            align: 'center',
            after: 1400,
            style: 'Frontespizio',
          })
        : p('', { after: 1400 }),
      p(
        run(
          o.tipo === 'dottorato'
            ? 'Tesi di dottorato'
            : `Tesi di laurea${o.tipo === 'magistrale' ? ' magistrale' : o.tipo === 'triennale' ? ' triennale' : ''}${o.materia ? ' in ' + o.materia : ''}`,
          { i: true, sz: 13 },
        ),
        { align: 'center', after: 360, style: 'Frontespizio' },
      ),
      p(run(o.titolo || 'Titolo della tesi', { b: true, sz: 20 }), { align: 'center', after: 1600, style: 'Frontespizio' }),
      `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom ` +
        `w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV ` +
        `w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr>` +
        `<w:tc><w:tcPr><w:tcW w:w="2500" w:type="pct"/></w:tcPr>${p(run('Relatore', { b: true }), { style: 'Frontespizio' })}${p(run(o.relatore || 'Prof. …'), { style: 'Frontespizio' })}${o.correlatore ? p(run('Correlatore', { b: true }), { style: 'Frontespizio', before: 200 }) + p(run(o.correlatore), { style: 'Frontespizio' }) : ''}</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="2500" w:type="pct"/></w:tcPr>${p(run('Candidato', { b: true }), { style: 'Frontespizio', align: 'right' })}${p(run(o.candidato || '…'), { style: 'Frontespizio', align: 'right' })}${o.matricola ? p(run('Matricola n. ' + o.matricola), { style: 'Frontespizio', align: 'right' }) : ''}</w:tc></w:tr></w:tbl>`,
      p(run('Anno accademico ' + (o.anno || ''), { sz: 13 }), { align: 'center', before: 1600, style: 'Frontespizio' }),
    ].join('');
    const toc =
      p(run('Indice'), { style: 'TitoloIndice', pageBreak: true }) +
      (`<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o ` +
        `"1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Per aggiornare l’indice: ` +
        `clic destro qui → «Aggiorna campo» (in Word) o «Aggiorna indice» (in LibreOffice).</w:t></w:r><w:r><w:fldChar ` +
        `w:fldCharType="end"/></w:r></w:p>`);
    const body = (t, n = 1) => Array.from({ length: n }, () => p(run(t))).join('');
    const chapters = [
      p(run('Introduzione'), { style: 'Heading1' }),
      body(
        'Scrivi qui l’introduzione: il problema, perché è importante, come è organizzata la tesi. Il testo è già ' +
          'impostato con il carattere, la dimensione, l’interlinea e i margini scelti: scrivi o incolla con «Incolla solo testo» ' +
          'per mantenere il formato.',
        2,
      ),
      ...[1, 2, 3].slice(0, Math.max(1, Math.min(3, o.capitoli || 3))).map(k =>
        [
          p(run(`Capitolo ${k} – Titolo del capitolo`), { style: 'Heading1' }),
          p(run(`${k}.1 Primo paragrafo`), { style: 'Heading2' }),
          `<w:p>${run('Testo del paragrafo. Per una nota a piè di pagina usa «Inserisci nota» (in Word: Riferimenti → Inserisci nota a piè di pagina); questa è un esempio')}${k === 1 ? '<w:r><w:rPr><w:rStyle w:val="RifNota"/></w:rPr><w:footnoteReference w:id="1"/></w:r>' : ''}${run('.')}</w:p>`,
          p(run('«Le citazioni lunghe vanno staccate dal testo, rientrate e senza virgolette, con un carattere un po’ più piccolo.»'), {
            style: 'Citazione',
          }),
          p(run(`${k}.2 Secondo paragrafo`), { style: 'Heading2' }),
          body('Testo del paragrafo.'),
        ].join(''),
      ),
      p(run('Conclusioni'), { style: 'Heading1' }),
      body('Riassumi i risultati e le prospettive future.'),
      p(run('Bibliografia'), { style: 'Heading1' }),
      ...(o.cit === 'apa'
        ? [
            'Cognome, N. (2024). Titolo del libro. Città: Editore.',
            'Cognome, N., & Cognome, N. (2023). Titolo dell’articolo. Nome della rivista, 12(3), 45–67.',
          ]
        : ['Cognome N., Titolo del libro, Editore, Città 2024.', 'Cognome N., «Titolo dell’articolo», in Nome della rivista, 12 (2023), pp. 45–67.']
      ).map(t => p(run(t), { style: 'Bibliografia' })),
      o.grazie ? p(run('Ringraziamenti'), { style: 'Heading1' }) + body('…') : '',
    ].join('');
    const sect =
      `<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${tw(P.top)}" w:right="${tw(P.outer)}" w:bottom="${tw(P.bottom)}" w:left="${tw(P.inner)}" ` +
      `w:header="708" w:footer="567" w:gutter="0"/><w:pgNumType w:start="1"/><w:titlePg/></w:sectPr>`;
    const NS =
      'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${front}${toc}${chapters}${sect}</w:body></w:document>`;
    const font = `<w:rFonts w:ascii="${esc(P.font)}" w:hAnsi="${esc(P.font)}" w:cs="${esc(P.font)}" w:eastAsia="${esc(P.font)}"/>`;
    const styles =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
      (`<w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="${P.size * 2}"/><w:szCs w:val="${P.size * 2}"/><w:lang ` +
        `w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${line}" ` +
        `w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`) +
      (`<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name ` +
        `w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="0" w:line="${line}" w:lineRule="auto"/><w:ind w:firstLine="${tw(o.indent ? 1 : 0)}"/><w:jc ` +
        `w:val="both"/></w:pPr></w:style>`) +
      [
        ['Heading1', 'heading 1', 0, P.size + 4, true, false, 1, 480, 240, true],
        ['Heading2', 'heading 2', 1, P.size + 2, true, false, 1, 360, 120, false],
        ['Heading3', 'heading 3', 2, P.size, true, true, 1, 240, 120, false],
      ]
        .map(
          ([id, name, lvl, sz, b, i, , before, after, brk]) =>
            `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next ` +
            `w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/>${brk ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="${before}" w:after="${after}"/><w:ind ` +
            `w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="${lvl}"/></w:pPr><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}<w:sz w:val="${sz * 2}"/><w:szCs w:val="${sz * 2}"/></w:rPr></w:style>`,
        )
        .join('') +
      (`<w:style w:type="paragraph" w:styleId="TitoloIndice"><w:name w:val="Titolo indice"/><w:basedOn ` +
        `w:val="Normal"/><w:pPr><w:spacing w:after="240"/><w:ind w:firstLine="0"/><w:jc w:val="left"/></w:pPr><w:rPr><w:b/><w:sz w:val="${(P.size + 4) * 2}"/></w:rPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="Frontespizio"><w:name w:val="Frontespizio"/><w:basedOn ` +
        `w:val="Normal"/><w:pPr><w:spacing w:line="276" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc ` +
        `w:val="center"/></w:pPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="Citazione"><w:name w:val="Citazione"/><w:basedOn ` +
        `w:val="Normal"/><w:pPr><w:spacing w:before="120" w:after="120" w:line="240" w:lineRule="auto"/><w:ind w:left="${tw(1)}" w:right="${tw(1)}" ` +
        `w:firstLine="0"/></w:pPr><w:rPr><w:sz w:val="${(P.size - 1) * 2}"/></w:rPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="Bibliografia"><w:name w:val="Bibliografia"/><w:basedOn ` +
        `w:val="Normal"/><w:pPr><w:spacing w:after="120"/><w:ind w:left="${tw(0.75)}" w:hanging="${tw(0.75)}" ` +
        `w:firstLine="0"/><w:jc w:val="left"/></w:pPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="Didascalia"><w:name w:val="caption"/><w:basedOn ` +
        `w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="60" w:after="200" w:line="240" w:lineRule="auto"/><w:ind ` +
        `w:firstLine="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:i/><w:sz w:val="${(P.size - 2) * 2}"/></w:rPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="TestoNota"><w:name w:val="footnote text"/><w:basedOn ` +
        `w:val="Normal"/><w:pPr><w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/></w:pPr><w:rPr><w:sz w:val="${P.notes * 2}"/><w:szCs w:val="${P.notes * 2}"/></w:rPr></w:style>`) +
      `<w:style w:type="character" w:styleId="RifNota"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>` +
      (`<w:style w:type="paragraph" w:styleId="Pidipagina"><w:name w:val="footer"/><w:basedOn ` +
        `w:val="Normal"/><w:pPr><w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc ` +
        `w:val="center"/></w:pPr><w:rPr><w:sz w:val="${(P.size - 1) * 2}"/></w:rPr></w:style>`) +
      [1, 2, 3]
        .map(
          k =>
            `<w:style w:type="paragraph" w:styleId="Sommario${k}"><w:name w:val="toc ${k}"/><w:basedOn ` +
            `w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${tw(21 - P.inner - P.outer)}"/></w:tabs><w:spacing ` +
            `w:after="60" w:line="240" w:lineRule="auto"/><w:ind w:left="${(k - 1) * 360}" w:firstLine="0"/><w:jc ` +
            `w:val="left"/></w:pPr></w:style>`,
        )
        .join('') +
      `</w:styles>`;
    const footer =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${NS}><w:p><w:pPr><w:pStyle ` +
      `w:val="Pidipagina"/>${P.mirror ? '' : ''}</w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText ` +
      `xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar ` +
      `w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
    const notes =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:footnotes ${NS}><w:footnote ` +
      `w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" ` +
      `w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote><w:footnote w:id="1"><w:p><w:pPr><w:pStyle ` +
      `w:val="TestoNota"/></w:pPr><w:r><w:rPr><w:rStyle w:val="RifNota"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t ` +
      `xml:space="preserve"> Esempio di nota: carattere ${P.notes} punti, interlinea ` +
      `singola.</w:t></w:r></w:p></w:footnote></w:footnotes>`;
    const settings =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings ` +
      `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${P.mirror ? '<w:mirrorMargins/>' : ''}<w:updateFields ` +
      `w:val="true"/><w:defaultTabStop w:val="709"/><w:hyphenationZone ` +
      `w:val="283"/><w:autoHyphenation/><w:footnotePr><w:footnote w:id="-1"/><w:footnote ` +
      `w:id="0"/></w:footnotePr><w:compat><w:compatSetting w:name="compatibilityMode" ` +
      `w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
    const zip = new JSZip(),
      add = zip.file.bind(zip);
    zip.file = (n, d) => add(n, d, { createFolders: false });
    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types ` +
        `xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ` +
        `ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ` +
        `ContentType="application/xml"/><Override PartName="/word/document.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override ` +
        `PartName="/word/styles.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override ` +
        `PartName="/word/settings.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override ` +
        `PartName="/word/footer1.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override ` +
        `PartName="/word/footnotes.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override ` +
        `PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    );
    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships ` +
        `xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" ` +
        `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ` +
        `Target="word/document.xml"/><Relationship Id="rId2" ` +
        `Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" ` +
        `Target="docProps/core.xml"/></Relationships>`,
    );
    zip.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships ` +
        `xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" ` +
        `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship ` +
        `Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" ` +
        `Target="settings.xml"/><Relationship Id="rIdF1" ` +
        `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship ` +
        `Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" ` +
        `Target="footnotes.xml"/></Relationships>`,
    );
    zip.file('word/document.xml', document);
    zip.file('word/styles.xml', styles);
    zip.file('word/settings.xml', settings);
    zip.file('word/footer1.xml', footer);
    zip.file('word/footnotes.xml', notes);
    zip.file(
      'docProps/core.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties ` +
        `xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
        `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
        `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(o.titolo || 'Tesi')}</dc:title><dc:creator>${esc(o.candidato || '')}</dc:creator><dc:language>it-IT</dc:language></cp:coreProperties>`,
    );
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
  return { build };
})();

// controllo del PDF della tesi: formato, margini, carattere, interlinea, numeri di pagina, pagine bianche, parole
async function thesisCheck(doc, P, onProg = () => {}) {
  const res = { pages: doc.numPages, items: [] },
    MM = 25.4 / 72,
    add = (ok, t, sub = '') => res.items.push({ ok, t, sub });
  const sizes = [],
    margins = [],
    gaps = [],
    missingNo = [],
    blank = [],
    texts = [];
  for (let p = 1; p <= doc.numPages; p++) {
    onProg(p / doc.numPages);
    const page = await doc.pdfjs.getPage(p),
      vp = page.getViewport({ scale: 1 }),
      tc = await page.getTextContent();
    const its = DocFields.itemsFromPdf(tc, vp),
      lines = DocFields.layout({ items: its, height: vp.height });
    texts.push(lines.map(L => L.text).join('\n'));
    sizes.push({ w: vp.width, h: vp.height });
    if (!lines.length) {
      blank.push(p);
      continue;
    }
    const isNum = L => /^\s*[-–]?\s*\d{1,4}\s*[-–]?\s*$/.test(L.text) || /^\s*(pag(ina|\.)?\s*)?\d{1,4}(\s*(di|\/)\s*\d{1,4})?\s*$/i.test(L.text);
    const first = lines[0],
      last = lines[lines.length - 1];
    const hasNo = (isNum(last) && last.y > vp.height * 0.85) || (isNum(first) && first.y < vp.height * 0.15);
    if (!hasNo && p > 1) missingNo.push(p);
    const body = lines.filter(L => !isNum(L) && L.cells.length);
    if (p > 1 && body.length > 8) {
      const x0 = Math.min(...body.map(L => L.cells[0].x0)),
        x1 = Math.max(...body.map(L => L.cells[L.cells.length - 1].x1)),
        y0 = Math.min(...body.map(L => L.y - L.size)),
        y1 = Math.max(...body.map(L => L.y));
      margins.push({ p, left: x0 * MM, right: (vp.width - x1) * MM, top: y0 * MM, bottom: (vp.height - y1) * MM });
      body.forEach((L, i) => {
        if (i && Math.abs(L.size - body[i - 1].size) < 0.6) {
          const g = L.y - body[i - 1].y;
          if (g > L.size * 0.9 && g < L.size * 3) gaps.push({ g, s: L.size });
        }
      });
    }
  }
  const med = a => {
    const s = [...a].sort((x, y) => x - y);
    return s.length ? s[s.length >> 1] : null;
  };
  const a4 = sizes.filter(s => Math.abs(Math.min(s.w, s.h) - 595.3) < 6 && Math.abs(Math.max(s.w, s.h) - 841.9) < 6).length;
  add(a4 === sizes.length, a4 === sizes.length ? 'Tutte le pagine sono A4.' : `${sizes.length - a4} pagine non sono A4.`);
  // carattere del testo: la dimensione più frequente nelle righe del corpo
  const fsz = med(gaps.map(x => x.s));
  if (fsz) {
    const ok = Math.abs(fsz - P.size) <= 0.6;
    add(ok, `Carattere del testo: circa ${fsz.toLocaleString('it-IT', { maximumFractionDigits: 1 })} punti${ok ? '' : ` (richiesti ${P.size})`}.`);
  }
  const gap = med(gaps.map(x => x.g));
  if (gap && fsz) {
    const lines = gap / (fsz * 1.15),
      ok = Math.abs(lines - P.line) <= 0.3 || Math.abs(gap / fsz - P.line) <= 0.25; // «1,5» di Word (1,15 × 1,5) o tipografico (1,5 × corpo)
    add(
      ok,
      `Interlinea: ${gap.toLocaleString('it-IT', { maximumFractionDigits: 1 })} punti tra le righe (circa ${lines.toLocaleString('it-IT', { maximumFractionDigits: 2 })} righe)${ok ? '' : `: per l’interlinea ${String(P.line).replace('.', ',')} servono circa ${(P.line * fsz * 1.15).toLocaleString('it-IT', { maximumFractionDigits: 1 })} punti`}.`,
    );
  }
  if (margins.length) {
    const odd = margins.filter(m => m.p % 2),
      even = margins.filter(m => !(m.p % 2));
    const L = med(margins.map(m => m.left)) / 10,
      R = med(margins.map(m => m.right)) / 10,
      T = med(margins.map(m => m.top)) / 10,
      B = med(margins.map(m => m.bottom)) / 10;
    const f = v => v.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' cm';
    const inner = P.mirror ? med(odd.map(m => m.left)) / 10 : L;
    const okL = inner >= P.inner - 0.35,
      okR = R >= P.outer - 0.6,
      okTB = T >= P.top - 0.8 && B >= P.bottom - 0.8;
    add(
      okL && okR && okTB,
      `Margini misurati sul testo: sinistro ${f(L)}, destro ${f(R)}, sopra ${f(T)}, sotto ${f(B)}.`,
      okL ? '' : `Il margine interno dovrebbe essere almeno ${f(P.inner)} per la rilegatura.`,
    );
    if (P.mirror && even.length && odd.length) {
      const eR = med(even.map(m => m.right)) / 10;
      add(eR >= P.inner - 0.35, `Fronte/retro: sulle pagine pari il margine interno (a destra) è ${f(eR)}.`);
    }
  }
  add(
    !missingNo.length,
    missingNo.length ? `Senza numero di pagina: ${rangesText(missingNo)}.` : 'Il numero di pagina c’è su tutte le pagine (frontespizio escluso).',
    missingNo.length ? 'Il frontespizio di solito non ha il numero; le altre pagine sì.' : '',
  );
  add(!blank.length, blank.length ? `Pagine bianche: ${rangesText(blank)} (vanno bene solo per far iniziare i capitoli a destra).` : 'Nessuna pagina bianca.');
  const s = WordStats.of(
    TextOf.stripRepeated(texts.map((t, i) => ({ p: i + 1, text: t })))
      .map(p => p.body)
      .join('\n\n'),
  );
  res.stats = s;
  res.text = texts;
  return res;
}

export async function startTesi(stage, files) {
  let mem = {};
  try {
    mem = JSON.parse(localStorage.getItem('file360.tesi') || '{}');
  } catch {}
  const y = new Date().getFullYear(),
    mo = new Date().getMonth();
  const o = {
    uni: '',
    dip: '',
    corso: '',
    tipo: 'triennale',
    materia: '',
    titolo: '',
    candidato: '',
    matricola: '',
    relatore: '',
    correlatore: '',
    anno: mo >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`,
    cit: 'note',
    indent: true,
    grazie: true,
    capitoli: 3,
    ...mem,
  };
  const st = { preset: mem.presetId || 'std', mode: files.length ? 'check' : 'model' };
  const preset = () => ({ ...TESI_PRESETS[st.preset], ...(o.custom || {}) });
  const save = () => {
    try {
      localStorage.setItem('file360.tesi', JSON.stringify({ ...o, presetId: st.preset }));
    } catch {}
  };
  const F = (label, key, attrs = {}) =>
    h(
      'label',
      { class: 'field' },
      label,
      h('input', {
        class: 'input',
        value: o[key] || '',
        ...attrs,
        oninput: e => {
          o[key] = e.target.value;
          save();
          drawPrev();
        },
      }),
    );
  const prev = h('div', { class: 'ts-prev' });
  function drawPrev() {
    const P = preset();
    prev.replaceChildren(
      h(
        'div',
        {
          class: 'ts-page',
          style: {
            '--top': (P.top / 29.7) * 100 + '%',
            '--bottom': (P.bottom / 29.7) * 100 + '%',
            '--inner': (P.inner / 21) * 100 + '%',
            '--outer': (P.outer / 21) * 100 + '%',
            fontFamily: `"${P.font}", serif`,
          },
        },
        h(
          'div',
          { class: 'ts-in' },
          h('div', { class: 'ts-uni' }, o.uni || 'Università degli Studi di …'),
          h('div', { class: 'ts-c' }, o.corso ? 'Corso di laurea in ' + o.corso : 'Corso di laurea in …'),
          h('div', { class: 'ts-t' }, o.titolo || 'Titolo della tesi'),
          h(
            'div',
            { class: 'ts-names' },
            h('div', {}, h('b', {}, 'Relatore'), h('span', {}, o.relatore || 'Prof. …')),
            h('div', {}, h('b', {}, 'Candidato'), h('span', {}, o.candidato || '…'), o.matricola ? h('span', {}, 'Matricola n. ' + o.matricola) : null),
          ),
          h('div', { class: 'ts-a' }, 'Anno accademico ' + o.anno),
        ),
      ),
      h(
        'div',
        { class: 'ts-spec' },
        `${P.font} ${P.size} pt · interlinea ${String(P.line).replace('.', ',')} · margini: interno ${String(P.inner).replace('.', ',')} cm, esterno ${String(P.outer).replace('.', ',')} cm, sopra e sotto ${String(P.top).replace('.', ',')} cm${P.mirror ? ' · margini a specchio' : ''} · note ${P.notes} pt`,
      ),
    );
  }
  const checkBox = h('div', { class: 'ts-check' });
  let doc = null,
    chk = null;
  async function runCheck() {
    if (!doc) return;
    checkBox.replaceChildren(h('div', { class: 'dr-wait muted small' }, h('span', { class: 'spinner' }), 'Controllo della tesi…'));
    chk = await thesisCheck(doc, preset());
    const s = chk.stats;
    checkBox.replaceChildren(
      h('div', { class: 'dr-h' }, h('b', {}, doc.name), h('span', { class: 'chip-s' }, plural(chk.pages, 'pagina', 'pagine'))),
      h(
        'div',
        { class: 'dr-checks' },
        chk.items.map(c =>
          h(
            'div',
            { class: 'dr-check ' + (c.ok ? 'ok' : 'bad') },
            ic(c.ok ? 'check' : 'alert', 16),
            h('span', {}, c.t, c.sub ? h('div', { class: 'muted small' }, c.sub) : null),
          ),
        ),
      ),
      statsCards(s, { pages: chk.pages }),
      h(
        'div',
        { class: 'hint' },
        'Per il deposito molte università chiedono il PDF/A (formato per la conservazione): ',
        h(
          'button',
          { class: 'linkish', onclick: () => handoff('pdfa', [doc.file || new File([doc.bytes], doc.name, { type: 'application/pdf' })]) },
          'converti la tesi in PDF/A',
        ),
        '. Controlla sempre il regolamento del tuo corso.',
      ),
    );
  }
  if (files.length) {
    doc = await withBusy('Apertura della tesi…', () => openPdf(files[0]), { apre: true });
  }
  const main = h('div', { class: 'ws-main ts-main' });
  const drawMain = () => main.replaceChildren(st.mode === 'model' ? prev : checkBox);
  const presetSeg = seg(
    Object.entries(TESI_PRESETS).map(([k, v]) => [k, v.label]),
    st.preset,
    v => {
      st.preset = v;
      save();
      drawPrev();
      if (st.mode === 'check') runCheck();
    },
  );
  const modelSide = [
    sec(
      'Frontespizio',
      F('Università', 'uni', { placeholder: 'Università degli Studi di …' }),
      F('Dipartimento o facoltà', 'dip'),
      F('Corso di laurea', 'corso', { placeholder: 'es. Economia aziendale' }),
      seg(
        [
          ['triennale', 'Triennale'],
          ['magistrale', 'Magistrale'],
          ['dottorato', 'Dottorato'],
        ],
        o.tipo,
        v => {
          o.tipo = v;
          save();
          drawPrev();
        },
      ),
      F('Materia (facoltativa)', 'materia'),
      F('Titolo della tesi', 'titolo'),
      F('Candidato', 'candidato', { autocomplete: 'name' }),
      F('Matricola', 'matricola', { inputmode: 'numeric' }),
      F('Relatore', 'relatore', { placeholder: 'Prof. …' }),
      F('Correlatore (facoltativo)', 'correlatore'),
      F('Anno accademico', 'anno'),
    ),
    sec(
      'Bibliografia',
      seg(
        [
          ['note', 'Note a piè di pagina'],
          ['apa', 'Autore-anno (APA)'],
        ],
        o.cit,
        v => {
          o.cit = v;
          save();
        },
      ),
    ),
    sec(
      '',
      checkbox('Rientro della prima riga dei paragrafi', o.indent, v => {
        o.indent = v;
        save();
      }),
      checkbox('Pagina dei ringraziamenti', o.grazie, v => {
        o.grazie = v;
        save();
      }),
    ),
  ];
  const side = h('div', { class: 'stack' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run });
  const drawSide = () => {
    side.replaceChildren(
      seg(
        [
          ['model', 'Modello Word'],
          ['check', 'Controlla il PDF'],
        ],
        st.mode,
        v => {
          st.mode = v;
          drawSide();
          drawMain();
          if (v === 'check' && doc && !chk) runCheck();
        },
      ),
      sec(
        'Formato richiesto',
        presetSeg,
        h(
          'div',
          { class: 'muted small' },
          'Se il tuo corso ha regole diverse (margini, carattere, interlinea), seguile: trovi i valori nel regolamento della prova finale.',
        ),
      ),
      ...(st.mode === 'model'
        ? modelSide
        : [doc ? null : h('div', { class: 'hint' }, 'Carica il PDF della tesi per controllarlo: torna alla scheda dello strumento e scegli il file.')]),
    );
    runBtn.replaceChildren(ic(st.mode === 'model' ? 'cap' : 'download', 18), st.mode === 'model' ? 'Crea il modello Word' : 'Scarica il rapporto');
    runBtn.disabled = st.mode === 'check' && !doc;
  };
  workspace(stage, main, [side], [runBtn]);
  drawSide();
  drawPrev();
  drawMain();
  if (doc && st.mode === 'check') runCheck();
  async function run() {
    if (st.mode === 'model') {
      save();
      const bytes = await withBusy('Creazione del modello…', () => ThesisDocx.build({ ...o, preset: preset() }));
      if (!bytes) return;
      showResult(
        [
          {
            name: `Tesi - ${(o.candidato || 'modello').replace(/[\\/:*?"<>|]+/g, '-')}.docx`,
            bytes,
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            info: 'Frontespizio, indice, capitoli, bibliografia',
          },
        ],
        {
          title: 'Modello pronto',
          primary: 0,
          note: 'Aprilo con Word, LibreOffice o Google Documenti. Usa gli stili «Titolo 1» e «Titolo 2» per i capitoli: l’indice si aggiorna da solo (clic destro sull’indice → Aggiorna campo).',
        },
      );
    } else if (chk) {
      const blocks = [
        { h: 'Controllo del formato' },
        {
          table: {
            head: ['Esito', 'Controllo'],
            rows: chk.items.map(c => [c.ok ? 'OK' : 'Da rivedere', c.t + (c.sub ? ' ' + c.sub : '')]),
            widths: [0.16, 0.84],
            align: ['c', 'l'],
          },
        },
        { h: 'Parole e caratteri' },
        {
          kv: [
            ['Parole', WordStats.n(chk.stats.words)],
            ['Caratteri (spazi inclusi)', WordStats.n(chk.stats.chars)],
            ['Caratteri senza spazi', WordStats.n(chk.stats.noSpace)],
            ['Cartelle da 1.800 battute', chk.stats.cartelle.toLocaleString('it-IT', { maximumFractionDigits: 1 })],
            ['Pagine', String(chk.pages)],
          ],
        },
      ];
      const bytes = await withBusy('Creazione del rapporto…', () =>
        Report.pdf({
          title: 'Controllo della tesi',
          subtitle: `${doc.name} · formato ${TESI_PRESETS[st.preset].label} · ${new Date().toLocaleDateString('it-IT')}`,
          blocks,
          label: 'Controllo tesi',
        }),
      );
      showResult([{ name: `${doc.base} - controllo.pdf`, bytes, info: 'Rapporto del controllo' }], { title: 'Rapporto pronto', primary: 0 });
    }
  }
}
