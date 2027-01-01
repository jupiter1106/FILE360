import { JSZip, librerie } from '../app/librerie.js';
import { COLORI } from './parti.js';
/* Evidenzia e raccogli · dal foglio al documento Word
   Stili veri (Titolo 1-3, Citazione, Elenco), tabelle con le celle unite, immagini alla loro misura, note della fonte in piccolo.
   Da qui viene anche il PDF: lo stesso .docx passa da «Word in PDF» (OfficePdf), così i due documenti sono uguali. */
const esc = s =>
  String(s)
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
const LARGA = 451, // punti fra i margini di un A4
  ALTA = 640;
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const tinta = c => (COLORI[c] || COLORI[0]).tinta.slice(1);

export async function docxDi(radice, { figure, titolo = '', fonti = true, bordi = true }) {
  await librerie('jszip');
  const media = [],
    link = [],
    liste = []; // ogni elenco numerato: il suo primo numero
  const rpr = f =>
    '<w:rPr>' +
    (f.b ? '<w:b/><w:bCs/>' : '') +
    (f.i ? '<w:i/><w:iCs/>' : '') +
    (f.s ? '<w:strike/>' : '') +
    (f.fonte ? '<w:color w:val="667085"/><w:sz w:val="17"/><w:szCs w:val="17"/>' : f.a ? '<w:color w:val="0563C1"/>' : '') +
    (f.u || f.a ? '<w:u w:val="single"/>' : '') +
    (f.m != null ? `<w:shd w:val="clear" w:color="auto" w:fill="${tinta(f.m)}"/>` : '') +
    (f.sup ? '<w:vertAlign w:val="superscript"/>' : f.sub ? '<w:vertAlign w:val="subscript"/>' : '') +
    '</w:rPr>';
  const immagine = i => {
    const f = figure.get(i.dataset.img);
    if (!f) return '';
    const est = f.tipo === 'image/png' ? 'png' : f.tipo === 'image/gif' ? 'gif' : 'jpeg',
      n = media.push({ nome: `immagine${media.length + 1}.${est}`, bytes: f.bytes }),
      k = Math.min(1, LARGA / f.w, ALTA / f.h),
      cx = Math.round(f.w * k * 12700),
      cy = Math.round(f.h * k * 12700),
      nome = esc(i.alt || 'Immagine ' + n);
    return (
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Immagine ${n}" descr="${nome}"/>` +
      `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData ` +
      `uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="Immagine ${n}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="rImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ` +
      `cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    );
  };
  const scritte = (n, f = {}) => {
    if (n.nodeType === 3) {
      const t = n.data.replace(/[\n\r\t]+|\u00a0/g, ' ').replace(/\u200b/g, '');
      return t ? `<w:r>${rpr(f)}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>` : '';
    }
    if (n.nodeType !== 1) return '';
    if (n.classList.contains('rg-fonte')) return fonti ? `<w:r>${rpr({ fonte: true })}<w:t xml:space="preserve"> ${esc(testoFonte(n))}</w:t></w:r>` : '';
    const g = { ...f },
      t = n.tagName;
    if (t === 'BR') return '<w:r><w:br/></w:r>';
    if (t === 'IMG') return immagine(n);
    if (t === 'B' || t === 'STRONG') g.b = true;
    else if (t === 'I' || t === 'EM') g.i = true;
    else if (t === 'U') g.u = true;
    else if (t === 'S') g.s = true;
    else if (t === 'SUP') g.sup = true;
    else if (t === 'SUB') g.sub = true;
    else if (t === 'MARK') g.m = +n.dataset.c || 0;
    else if (t === 'A' && n.href) {
      g.a = true;
      const k = link.push(n.href);
      return `<w:hyperlink r:id="rLink${k}" w:history="1">${[...n.childNodes].map(c => scritte(c, g)).join('')}</w:hyperlink>`;
    }
    return [...n.childNodes].map(c => scritte(c, g)).join('');
  };
  const testoFonte = n => (/^\(/.test(n.textContent.trim()) ? n.textContent.trim() : `(${n.textContent.trim()})`);
  // il colore della parte: una riga sottile a sinistra, che resta anche stampando in bianco e nero (più chiara o più scura)
  // negli elenchi rientrati la distanza cresce, così le righe colorate stanno tutte una sotto l'altra
  const bordo = (c, liv = 0) =>
    bordi && c != null ? `<w:pBdr><w:left w:val="single" w:sz="24" w:space="${Math.min(31, 8 + liv * 21)}" w:color="${tinta(c)}"/></w:pBdr>` : '';
  const para = (corpo, { stile = '', piu = '', c = null, liv = 0 } = {}) =>
    `<w:p><w:pPr>${stile ? `<w:pStyle w:val="${stile}"/>` : ''}${piu.keep || ''}${piu.num || ''}${bordo(c, liv)}${piu.altro || ''}</w:pPr>${corpo}</w:p>`;
  const BLOCCHI = /^(P|H[1-4]|UL|OL|FIGURE|TABLE|BLOCKQUOTE|DIV|FIGCAPTION|LI)$/;
  const elenco = (n, liv, c) => {
    const num = n.tagName === 'OL' ? liste.push(+n.getAttribute('start') || 1) + 1 : 1;
    return [...n.children]
      .map(li => {
        const dentro = [...li.childNodes].filter(x => /^(UL|OL)$/.test(x.tagName || '')),
          testo = [...li.childNodes].filter(x => !dentro.includes(x));
        return (
          para(testo.map(x => scritte(x)).join(''), {
            stile: 'Elenco',
            piu: { num: `<w:numPr><w:ilvl w:val="${Math.min(liv, 2)}"/><w:numId w:val="${num}"/></w:numPr>` },
            c,
            liv,
          }) + dentro.map(x => elenco(x, liv + 1, c)).join('')
        );
      })
      .join('');
  };
  const tabella = (t, c = null) => {
    const righe = [...t.rows],
      occupate = []; // celle unite in verticale: colonna → { fino, larga }
    const N = Math.max(1, ...righe.slice(0, 1).map(r => [...r.cells].reduce((n, c) => n + c.colSpan, 0)), ...righe.map(r => r.cells.length)),
      w = Math.round((LARGA * 20) / N);
    const cella = (corpo, larga, unita, fondo) =>
      `<w:tc><w:tcPr><w:tcW w:w="${w * larga}" w:type="dxa"/>${larga > 1 ? `<w:gridSpan w:val="${larga}"/>` : ''}${unita}${fondo ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF1F6"/>' : ''}</w:tcPr>${corpo}</w:tc>`;
    const xml = righe
      .map((r, ri) => {
        let x = '',
          k = 0;
        const seguito = () => {
          while (occupate[k] && occupate[k].fino >= ri) {
            const { larga, fondo } = occupate[k];
            x += cella('<w:p><w:pPr><w:pStyle w:val="Cella"/></w:pPr></w:p>', larga, '<w:vMerge/>', fondo);
            k += larga;
          }
        };
        for (const c of r.cells) {
          seguito();
          const testa = c.tagName === 'TH',
            pezzi = [...c.childNodes],
            blocchi = pezzi.some(q => BLOCCHI.test(q.tagName || ''))
              ? pezzi.map(q => para(scritte(q, testa ? { b: true } : {}), { stile: 'Cella' })).join('')
              : para(pezzi.map(q => scritte(q, testa ? { b: true } : {})).join(''), { stile: 'Cella' });
          if (c.rowSpan > 1) occupate[k] = { fino: ri + c.rowSpan - 1, larga: c.colSpan, fondo: testa };
          x += cella(blocchi, c.colSpan, c.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : '', testa);
          k += c.colSpan;
        }
        seguito();
        for (; k < N; k++) x += cella('<w:p><w:pPr><w:pStyle w:val="Cella"/></w:pPr></w:p>', 1, '', false);
        const testata = ri === 0 && [...r.cells].every(c => c.tagName === 'TH');
        return `<w:tr><w:trPr><w:cantSplit/>${testata ? '<w:tblHeader/>' : ''}</w:trPr>${x}</w:tr>`;
      })
      .join('');
    const lato = n =>
      n === 'left' && bordi && c != null
        ? `<w:left w:val="single" w:sz="24" w:space="0" w:color="${tinta(c)}"/>`
        : `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="AEB4C0"/>`;
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="${w * N}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(lato).join('')}</w:tblBorders>` +
      `<w:tblCellMar><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(N)}</w:tblGrid>${xml}</w:tbl>`
    );
  };
  const blocco = n => {
    if (n.nodeType === 3) return n.data.trim() ? para(scritte(n)) : '';
    if (n.nodeType !== 1) return '';
    const t = n.tagName,
      c = n.dataset.c != null && n.dataset.id ? +n.dataset.c : null;
    if (t === 'UL' || t === 'OL') return elenco(n, 0, c);
    if (t === 'TABLE') return tabella(n, c) + para('', { stile: 'Dopo' });
    if (t === 'FIGURE' || (t === 'DIV' && [...n.children].some(x => BLOCCHI.test(x.tagName)))) {
      const tab = n.querySelector('table'),
        resto = [...n.childNodes].filter(x => !(x.nodeType === 1 && (x === tab || x.contains(tab)))),
        righe = resto.filter(x => x.nodeType !== 3 || x.data.trim());
      if (!tab) {
        const img = righe.filter(x => x.nodeType === 1 && (x.tagName === 'IMG' || x.querySelector?.('img'))),
          dopo = righe.filter(x => !img.includes(x));
        return (
          para(img.map(x => scritte(x)).join(''), { stile: 'Figura', piu: dopo.length ? { keep: '<w:keepNext/>' } : {}, c }) +
          (dopo.length ? para(dopo.map(x => scritte(x)).join(' '), { stile: 'Didascalia', c }) : '')
        );
      }
      const x = righe.map(q => scritte(q)).join(' ');
      return tabella(tab, c) + para(x, { stile: x ? 'Didascalia' : 'Dopo' });
    }
    if (!n.textContent.trim() && !n.querySelector('img')) return para('');
    const stile = { H1: 'Heading1', H2: 'Heading2', H3: 'Heading3', H4: 'Heading3', BLOCKQUOTE: 'Citazione' }[t] || (n.dataset.nota != null ? 'Nota' : '');
    return para(scritte(n), { stile, c, piu: n.dataset.bib != null ? { altro: '<w:ind w:left="425" w:hanging="425"/>' } : {} });
  };
  const corpo = [...radice.childNodes].map(blocco).join('') || para('');
  const documento =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${corpo}<w:sectPr><w:footerReference w:type="default" r:id="rPie"/><w:pgSz w:w="11906" ` +
    `w:h="16838"/><w:pgMar w:top="1304" w:right="1440" w:bottom="1304" w:left="1440" w:header="709" w:footer="624" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const stile = (id, nome, { base = 'Normal', dopo = '', p = '', r = '', q = true } = {}) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nome}"/><w:basedOn w:val="${base}"/>${dopo ? `<w:next w:val="${dopo}"/>` : ''}${q ? '<w:qFormat/>' : ''}<w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const misura = n => `<w:sz w:val="${n * 2}"/><w:szCs w:val="${n * 2}"/>`;
  const titoloStile = (n, sz, prima, dopo) =>
    stile('Heading' + n, 'heading ' + n, {
      dopo: 'Normal',
      p: `<w:keepNext/><w:keepLines/><w:spacing w:before="${prima}" w:after="${dopo}" w:line="240" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`,
      r: `<w:b/><w:bCs/><w:color w:val="1F2937"/>${misura(sz)}`,
    });
  const stili =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" ` +
    `w:cs="Calibri" w:eastAsia="Calibri"/>${misura(11.5)}<w:lang w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="271" ` +
    `w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
    titoloStile(1, 20, 0, 160) +
    titoloStile(2, 15, 320, 100) +
    titoloStile(3, 12.5, 220, 80) +
    stile('Elenco', 'List Paragraph', { p: '<w:spacing w:after="60"/><w:contextualSpacing/>' }) +
    stile('Citazione', 'Quote', { p: '<w:ind w:left="567" w:right="567"/>', r: '<w:i/><w:iCs/>' }) +
    stile('Nota', 'footnote text', { p: '<w:spacing w:after="100" w:line="247" w:lineRule="auto"/>', r: `<w:color w:val="3F4756"/>${misura(9.5)}` }) +
    stile('Figura', 'Figura', { p: '<w:spacing w:before="80" w:after="80" w:line="240" w:lineRule="auto"/>' }) +
    stile('Didascalia', 'caption', { p: '<w:spacing w:before="40" w:after="180" w:line="240" w:lineRule="auto"/>', r: misura(9.5) }) +
    stile('Cella', 'Testo della tabella', { p: '<w:spacing w:before="70" w:after="70" w:line="240" w:lineRule="auto"/>', r: misura(10.5) }) +
    stile('Dopo', 'Dopo la tabella', { p: '<w:spacing w:after="60" w:line="120" w:lineRule="exact"/>', q: false }) +
    stile('Pie', 'footer', { p: '<w:spacing w:after="0"/><w:jc w:val="right"/>', r: `<w:color w:val="667085"/>${misura(9)}`, q: false }) +
    '</w:styles>';
  const livelli = (tipo, inizio) =>
    [0, 1, 2]
      .map(
        l =>
          `<w:lvl w:ilvl="${l}"><w:start w:val="${l ? 1 : inizio}"/><w:numFmt w:val="${tipo ? ['decimal', 'lowerLetter', 'lowerRoman'][l] : 'bullet'}"/><w:lvlText ` +
          `w:val="${tipo ? `%${l + 1}.` : ['•', '–', '•'][l]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${425 * (l + 1)}" w:hanging="425"/></w:pPr></w:lvl>`,
      )
      .join('');
  const astratto = (id, tipo, inizio) =>
    `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${livelli(tipo, inizio)}</w:abstractNum>`;
  const numeri =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering ${W}>${astratto(0, 0, 1)}${liste.map((n, i) => astratto(i + 1, 1, n)).join('')}` +
    `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${liste.map((_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="${i + 1}"/></w:num>`).join('')}</w:numbering>`;
  const campo = c =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${c} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const piede = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${W}><w:p><w:pPr><w:pStyle w:val="Pie"/></w:pPr>${campo('PAGE')}</w:p></w:ftr>`;
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    rel = (id, tipo, dove, fuori) => `<Relationship Id="${id}" Type="${R}/${tipo}" Target="${esc(dove)}"${fuori ? ' TargetMode="External"' : ''}/>`,
    testa = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',
    relazioni = x => `${testa}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${x}</Relationships>`,
    tipoW = t => `application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml`;
  const z = new JSZip();
  z.file(
    '[Content_Types].xml',
    `${testa}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ` +
      `ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ` +
      `ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>` +
      [
        ['document', 'document.main'],
        ['styles', 'styles'],
        ['numbering', 'numbering'],
        ['footer1', 'footer'],
      ]
        .map(([n, t]) => `<Override PartName="/word/${n}.xml" ContentType="${tipoW(t)}"/>`)
        .join('') +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  z.file(
    '_rels/.rels',
    relazioni(
      rel('r1', 'officeDocument', 'word/document.xml') +
        `<Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>`,
    ),
  );
  z.file(
    'docProps/core.xml',
    `${testa}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
      `xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(titolo)}</dc:title><dc:creator>file360</dc:creator></cp:coreProperties>`,
  );
  z.file('word/document.xml', documento);
  z.file('word/styles.xml', stili);
  z.file('word/numbering.xml', numeri);
  z.file('word/footer1.xml', piede);
  z.file(
    'word/_rels/document.xml.rels',
    relazioni(
      rel('rSt', 'styles', 'styles.xml') +
        rel('rNum', 'numbering', 'numbering.xml') +
        rel('rPie', 'footer', 'footer1.xml') +
        media.map((m, i) => rel('rImg' + (i + 1), 'image', 'media/' + m.nome)).join('') +
        link.map((u, i) => rel('rLink' + (i + 1), 'hyperlink', u, true)).join(''),
    ),
  );
  for (const m of media) z.file('word/media/' + m.nome, m.bytes);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
