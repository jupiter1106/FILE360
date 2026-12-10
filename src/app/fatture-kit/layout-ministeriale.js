import { MM, PDF, toWin } from '../fatture-kit.js';
import { T_CASSA, T_CESSIONE, T_COND, T_DOC, T_ESIG, T_NATURA, T_PAG, T_REGIME, T_RIT, T_SM, decode, dt, dtDash, eur, nf, price, qty } from './codici.js';
/* FattureKit: primitive di impaginazione e layout ministeriale */
/* =========================================================================
     7. PRIMITIVE DI IMPAGINAZIONE
     ========================================================================= */
/* niente colori: solo scala di grigi */
const P_GRAY = {
  blu: '#1A1A1A',
  blu2: '#3D3D3D',
  pale: '#EAEAE8',
  line: '#B4B4B2',
  hair: '#E6E6E4',
  grigio: '#7A7A78',
  ink: '#0E0E0E',
  ink2: '#454545',
  zebra: '#F7F7F5',
  bianco: '#FFFFFF',
  rosso: '#0E0E0E',
};

export const P_BRAND = {
  blu: '#5A2BFF',
  blu2: '#615D7E',
  pale: '#F0EDFB',
  line: '#CFC8EC',
  hair: '#E4E0F5',
  grigio: '#615D7E',
  ink: '#15122E',
  ink2: '#38345A',
  zebra: '#F7F5FD',
  bianco: '#FFFFFF',
  rosso: '#15122E',
};

export const stile = {
  P: P_GRAY,
  BR: false,
  mkPdf: o => new PDF(o),
};

function titoloSezione(pdf, title) {
  pdf.ensure(14);
  if (stile.BR) {
    pdf.rect(pdf.left, pdf.y, pdf.innerW, 5.6, { fill: stile.P.ink });
    pdf.rect(pdf.left, pdf.y, 1.1, 5.6, { fill: stile.P.blu });
    pdf.text(pdf.left + 3, pdf.y + 1.55, title.toUpperCase(), { size: 7, bold: true, color: '#FFFFFF' });
  } else {
    pdf.rect(pdf.left, pdf.y, pdf.innerW, 5.4, { stroke: '#000000', lw: 0.25 });
    pdf.text(pdf.left + 2, pdf.y + 1.5, title.toUpperCase(), { size: 7, bold: true, color: '#000000' });
  }
  pdf.y += 7.6;
}

function kvGrid(pdf, pairs, ncol) {
  pairs = pairs.filter(p => p && (p[1] || p[1] === 0));
  if (!pairs.length) return;
  const gap = 3.5,
    w = (pdf.innerW - (ncol - 1) * gap) / ncol;
  const vs = 7.6,
    lh = (vs * 1.2) / MM;
  for (let i = 0; i < pairs.length; i += ncol) {
    const slice = pairs.slice(i, i + ncol);
    const cells = slice.map(p => pdf.wrap(String(p[1]), w, vs, !!p[2]));
    const h =
      Math.max.apply(
        null,
        cells.map(c => c.length),
      ) *
        lh +
      4.3;
    pdf.ensure(h);
    slice.forEach((p, j) => {
      const x = pdf.left + j * (w + gap);
      pdf.text(x, pdf.y, p[0].toUpperCase(), { size: 5.6, bold: true, color: stile.P.grigio });
      pdf.textLines(x, pdf.y + 2.7, cells[j], { size: vs, lh, color: stile.P.ink, bold: !!p[2] });
    });
    pdf.y += h;
  }
  pdf.y += 1.4;
}

function tbl(pdf, cols, rows, o) {
  o = o || {};
  const size = o.size || 7.1,
    hs = o.hs || 6,
    pad = o.pad || 1.15;
  const lh = (size * 1.2) / MM;
  const x0 = o.x != null ? o.x : pdf.left;
  const totW = cols.reduce((s, c) => s + c.w, 0);
  function head() {
    pdf.ensure(5 + lh * 2);
    let x = x0;
    for (const c of cols) {
      const tx2 = c.align === 'right' ? x + c.w - pad : c.align === 'center' ? x + c.w / 2 : x + pad;
      pdf.text(tx2, pdf.y + 1.25, c.label, { size: hs, bold: true, color: stile.BR ? stile.P.ink2 : '#000000', align: c.align, max: c.w - 2 * pad });
      x += c.w;
    }
    pdf.y += 5;
    pdf.line(x0, pdf.y, x0 + totW, pdf.y, { color: stile.P.line, lw: 0.25 });
  }
  head();
  rows.forEach((r, z) => {
    const cells = cols.map((c, i) => {
      const v = r[i] == null ? '' : String(r[i]);
      if (c.wrap === false) return [pdf.clip(toWin(v), c.w - 2 * pad, size, !!c.bold)];
      let out = [];
      v.split('\n').forEach(part => {
        out = out.concat(pdf.wrap(part, c.w - 2 * pad, size, !!c.bold));
      });
      return out;
    });
    const h =
      Math.max.apply(
        null,
        cells.map(c => c.length),
      ) *
        lh +
      2 * pad;
    if (pdf.y + h > pdf.H - pdf.bottom) {
      pdf.addPage();
      head();
    }
    if (o.zebra === true && z % 2 === 1) pdf.rect(x0, pdf.y, totW, h, { fill: stile.P.zebra });
    let x = x0;
    cells.forEach((lines, i) => {
      const c = cols[i];
      const tx2 = c.align === 'right' ? x + c.w - pad : c.align === 'center' ? x + c.w / 2 : x + pad;
      pdf.textLines(tx2, pdf.y + pad, lines, { size, lh, bold: !!c.bold, align: c.align, color: c.color || stile.P.ink });
      x += c.w;
    });
    pdf.y += h;
    pdf.line(x0, pdf.y, x0 + totW, pdf.y, { color: stile.P.hair, lw: 0.15 });
  });
  pdf.y += 2.2;
}

/* riquadro dei totali */
function totaliBox(pdf, inv, x, w, yStart) {
  const rows = [];
  rows.push(['Totale imponibile', eur(inv.imponibile)]);
  rows.push(['Totale imposta', eur(inv.imposta)]);
  const cassa = (inv.casse || []).reduce((s, c) => s + (c.importo || 0), 0);
  if (cassa) rows.push(['Contributo cassa', eur(cassa)]);
  if (inv.bollo && inv.bollo.importo) rows.push(['Bollo', eur(inv.bollo.importo)]);
  if (inv.arrotondamento) rows.push(['Arrotondamento', eur(inv.arrotondamento)]);
  if (inv.ritenutaTot) rows.push(["Ritenuta d'acconto", '\u2212 ' + eur(inv.ritenutaTot)]);
  const lh = 4.1,
    headH = 0;
  const h = rows.length * lh + 11.5;
  let y = yStart != null ? yStart : pdf.y;
  if (yStart == null && pdf.y + h > pdf.H - pdf.bottom) {
    pdf.addPage();
    y = pdf.y;
  }
  pdf.rect(x, y, w, h, { fill: stile.BR ? '#FBF9F5' : '#FAFAF8', stroke: stile.P.line, lw: 0.3 });
  let ry = y + 2.6;
  rows.forEach(r => {
    pdf.text(x + 3, ry, r[0], { size: 6.9, color: stile.P.ink2 });
    pdf.text(x + w - 3, ry, r[1], { size: 6.9, align: 'right', color: stile.P.ink });
    ry += lh;
  });
  pdf.line(x + 2.5, ry + 0.4, x + w - 2.5, ry + 0.4, { color: stile.P.blu, lw: 0.4 });
  pdf.text(x + 3, ry + 2.4, 'TOTALE DOCUMENTO', { size: 6.4, bold: true, color: stile.P.blu });
  pdf.text(x + w - 3, ry + 1.6, (inv.totale == null ? '' : eur(inv.totale)) + ' ' + (inv.divisa || 'EUR'), {
    size: 10.5,
    bold: true,
    align: 'right',
    color: stile.P.blu,
  });
  return y + h;
}

function footers(pdf, inv) {
  if (stile.BR) return; /* nel layout di file360 intestazione e piè di pagina sono del marchio */
  const n = pdf.pages.length;
  const label = 'Rappresentazione grafica di ' + (inv.srcName || 'documento') + (inv.tot > 1 ? '  \u00b7  documento ' + (inv.idx + 1) + ' di ' + inv.tot : '');
  for (let i = 0; i < n; i++) {
    pdf.ops = pdf.pages[i];
    const y = pdf.H - pdf.bottom + 4.5;
    pdf.line(pdf.left, y - 2.4, pdf.W - pdf.right, y - 2.4, { color: stile.P.line, lw: 0.2 });
    pdf.text(pdf.left, y, label, { size: 5.8, color: stile.P.grigio, max: pdf.innerW - 34 });
    pdf.text(pdf.W - pdf.right, y, 'Pagina ' + (i + 1) + ' di ' + n, { size: 5.8, color: stile.P.grigio, align: 'right' });
  }
}

/* testo di sconto/maggiorazione di riga */
export function scontoTxt(list) {
  if (!list || !list.length) return '';
  return list
    .map(
      s =>
        (s.tipo || '') +
        ' ' +
        (T_SM[s.tipo] === 'Maggiorazione' ? '+' : '\u2212') +
        (s.perc != null ? ' ' + nf(s.perc, 2) + '%' : '') +
        (s.importo != null ? (s.perc != null ? ' / ' : ' ') + eur(s.importo) : ''),
    )
    .join('\n');
}

/* i pesi vanno in formato italiano come ogni altro numero */
export function peso(v, um) {
  if (!v) return '';
  return (isNaN(v) ? String(v) : nf(v, 2)) + (um ? ' ' + um : '');
}

export function dettagliPagamento(d) {
  return [
    d.iban ? 'IBAN: ' + d.iban : '',
    [d.abi ? 'ABI ' + d.abi : '', d.cab ? 'CAB ' + d.cab : '', d.bic ? 'BIC ' + d.bic : ''].filter(Boolean).join('  '),
    d.istituto,
    (d.cond || '') + (T_COND[d.cond] ? ' ' + T_COND[d.cond].toLowerCase() : ''),
    d.quietanzante ? 'Quietanzante: ' + d.quietanzante : '',
    d.codUff ? 'Ufficio postale: ' + d.codUff : '',
    d.scontoPag != null ? 'Sconto anticipato: ' + eur(d.scontoPag) + (d.dataSconto ? ' entro ' + dtDash(d.dataSconto) : '') : '',
    d.penale != null ? 'Penale ritardo: ' + eur(d.penale) + (d.dataPenale ? ' dal ' + dtDash(d.dataPenale) : '') : '',
    d.codPag ? 'Codice pagamento: ' + d.codPag : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function scadenzaPagamento(d) {
  return [dtDash(d.scadenza), d.giorni ? d.giorni + ' gg' : '', d.dataRif ? 'dal ' + dtDash(d.dataRif) : ''].filter(Boolean).join('\n');
}

function anagraficaRighe(a) {
  const out = [];
  if (a.via) out.push(a.via);
  if (a.citta) out.push(a.citta + (a.naz ? ' ' + a.naz : ''));
  return out;
}

/* =========================================================================
     8. LAYOUT MINISTERIALE
     ========================================================================= */
export function renderMinisteriale(inv) {
  const pdf = stile.mkPdf({ top: 12, bottom: 16, left: 12, right: 12 });
  pdf.text(pdf.left, pdf.y, inv.semplificata ? 'FATTURA ELETTRONICA SEMPLIFICATA' : 'FATTURA ELETTRONICA', { size: 6.4, bold: true, color: stile.P.blu2 });
  pdf.y += 3.6;
  pdf.text(pdf.left, pdf.y, inv.tipoLabel, { size: 13.5, bold: true, color: stile.P.ink, max: 118 });
  pdf.text(pdf.W - pdf.right, pdf.y + 1, 'n. ' + inv.numero + '   del   ' + dt(inv.data), { size: 10, bold: true, align: 'right', color: stile.P.blu });
  pdf.y += 7.2;
  pdf.line(pdf.left, pdf.y, pdf.W - pdf.right, pdf.y, { color: stile.P.blu, lw: 0.5 });
  pdf.y += 4.2;

  const t = inv.trasm;
  titoloSezione(pdf, 'Dati relativi alla trasmissione');
  kvGrid(
    pdf,
    [
      ['Identificativo trasmittente', (t.idPaese || '') + (t.idCodice || '')],
      ['Progressivo invio', t.progressivo],
      ['Formato trasmissione', t.formato],
      ['Codice destinatario', t.destinatario],
      ['PEC destinatario', t.pec],
      ['Contatti trasmittente', [t.tel, t.mail].filter(Boolean).join(' \u00b7 ')],
    ],
    3,
  );

  const blocco = (titolo, a) => {
    if (!a) return;
    titoloSezione(pdf, titolo);
    kvGrid(
      pdf,
      [
        ['Denominazione', a.nome, true],
        ['Identificativo fiscale IVA', a.piva],
        ['Codice fiscale', a.cf],
        ['Sede', [a.via, a.citta, a.naz].filter(Boolean).join(' \u2014 ')],
        ['Regime fiscale', decode(T_REGIME, a.regime)],
        ['Iscrizione REA', a.rea],
        ['Capitale sociale', a.reaCap ? eur(a.reaCap) : ''],
        ['Socio unico', a.reaSocio],
        ['Stato liquidazione', a.reaLiq],
        ['Albo professionale', a.albo],
        ['Codice EORI', a.eori],
        ['Stabile organizzazione', a.stabile],
        ['Rappresentante fiscale', a.rappr],
        ['Riferimento amministrazione', a.rifAmm],
        ['Fax', a.fax],
        ['Telefono', a.tel],
        ['Email', a.mail],
      ],
      3,
    );
  };
  blocco('Dati del cedente / prestatore', inv.cedente);
  blocco('Dati del cessionario / committente', inv.cessionario);
  if (inv.rappr && inv.rappr.nome !== '(anagrafica assente)') blocco('Rappresentante fiscale', inv.rappr);
  if (inv.terzo && inv.terzo.nome !== '(anagrafica assente)') blocco('Terzo intermediario o soggetto emittente', inv.terzo);

  titoloSezione(pdf, 'Dati generali del documento');
  kvGrid(
    pdf,
    [
      ['Tipologia documento', decode(T_DOC, inv.tipo)],
      ['Numero documento', inv.numero, true],
      ['Data documento', dt(inv.data), true],
      ['Divisa', inv.divisa],
      ['Importo totale documento', inv.totale == null ? '' : eur(inv.totale), true],
      ['Arrotondamento', inv.arrotondamento != null ? eur(inv.arrotondamento) : ''],
      ['Art. 73', inv.art73],
      ['Soggetto emittente', inv.emittente],
    ],
    3,
  );
  if (inv.causali.length) {
    pdf.text(pdf.left, pdf.y, 'CAUSALE', { size: 5.6, bold: true, color: stile.P.grigio });
    pdf.y += 2.7;
    inv.causali.forEach(c => {
      const lines = pdf.wrap(c, pdf.innerW, 7.4, false);
      pdf.ensure(lines.length * 3.2 + 2);
      pdf.y += pdf.textLines(pdf.left, pdf.y, lines, { size: 7.4, color: stile.P.ink });
    });
    pdf.y += 2.4;
  }

  if (inv.rettifica) {
    titoloSezione(pdf, 'Dati della fattura rettificata');
    kvGrid(
      pdf,
      [
        ['Numero fattura rettificata', inv.rettifica.numero],
        ['Data fattura rettificata', dt(inv.rettifica.data)],
        ['Elementi rettificati', inv.rettifica.elementi],
      ],
      3,
    );
  }
  if (inv.casse.length) {
    titoloSezione(pdf, 'Dati cassa previdenziale');
    tbl(
      pdf,
      [
        { label: 'Tipo cassa', w: 46 },
        { label: 'Aliq. cassa %', w: 18, align: 'right' },
        { label: 'Imponibile', w: 24, align: 'right' },
        { label: 'Contributo', w: 24, align: 'right', bold: true },
        { label: 'IVA %', w: 14, align: 'right' },
        { label: 'Ritenuta', w: 14 },
        { label: 'Natura', w: 16 },
        { label: 'Rif. amministrazione', w: 30 },
      ],
      inv.casse.map(c => [
        decode(T_CASSA, c.tipo),
        nf(c.aliquota, 2),
        eur(c.imponibile),
        eur(c.importo),
        nf(c.iva, 2),
        c.ritenuta === 'SI' ? 'SI' : '',
        c.natura,
        c.rifAmm,
      ]),
    );
  }
  if (inv.ritenute.length) {
    titoloSezione(pdf, 'Dati ritenuta');
    tbl(
      pdf,
      [
        { label: 'Tipo ritenuta', w: 62 },
        { label: 'Aliquota %', w: 24, align: 'right' },
        { label: 'Importo', w: 26, align: 'right', bold: true },
        { label: 'Causale di pagamento', w: 74 },
      ],
      inv.ritenute.map(r => [decode(T_RIT, r.tipo), nf(r.aliquota, 2), eur(r.importo), r.causale]),
    );
  }
  if (inv.bollo || inv.scontiDoc.length) {
    titoloSezione(pdf, 'Bollo, sconti e maggiorazioni sul documento');
    kvGrid(
      pdf,
      [
        ['Bollo virtuale', inv.bollo ? (inv.bollo.virtuale === 'SI' ? 'S\u00ec' : inv.bollo.virtuale) : ''],
        ['Importo bollo', inv.bollo && inv.bollo.importo != null ? eur(inv.bollo.importo) : ''],
        [
          'Sconto / maggiorazione',
          inv.scontiDoc
            .map(s => (T_SM[s.tipo] || s.tipo) + ' ' + (s.perc != null ? nf(s.perc, 2) + '%' : '') + (s.importo != null ? ' ' + eur(s.importo) : ''))
            .join('  \u00b7  '),
        ],
      ],
      3,
    );
  }

  const rifTbl = (titolo, list) => {
    if (!list || !list.length) return;
    titoloSezione(pdf, titolo);
    tbl(
      pdf,
      [
        { label: 'Id documento', w: 40 },
        { label: 'Data', w: 20 },
        { label: 'Linea / item', w: 24 },
        { label: 'Codice CUP', w: 34 },
        { label: 'Codice CIG', w: 34 },
        { label: 'Commessa', w: 34 },
      ],
      list.map(o => [
        o.id,
        dt(o.data),
        [o.rifLinea ? 'linea ' + o.rifLinea : '', o.numItem ? 'item ' + o.numItem : ''].filter(Boolean).join(' \u00b7 '),
        o.cup,
        o.cig,
        o.commessa,
      ]),
    );
  };
  rifTbl('Dati ordine di acquisto', inv.ordini);
  rifTbl('Dati contratto', inv.contratti);
  rifTbl('Dati convenzione', inv.convenzioni);
  rifTbl('Dati ricezione', inv.ricezioni);
  rifTbl('Dati fatture collegate', inv.collegate);
  if (inv.principale) rifTbl('Fattura principale', [{ id: inv.principale.numero, data: inv.principale.data }]);
  if (inv.sal && inv.sal.length) {
    titoloSezione(pdf, 'Dati stato avanzamento lavori');
    kvGrid(
      pdf,
      inv.sal.map(o => ['Riferimento fase', o.fase]),
      3,
    );
  }
  if (inv.veicoli && (inv.veicoli.data || inv.veicoli.percorso)) {
    titoloSezione(pdf, 'Dati veicoli');
    kvGrid(
      pdf,
      [
        ['Data immatricolazione o prima iscrizione', dt(inv.veicoli.data)],
        ['Totale percorso', inv.veicoli.percorso],
      ],
      3,
    );
  }
  if (inv.ddt.length) {
    titoloSezione(pdf, 'Dati documento di trasporto');
    tbl(
      pdf,
      [
        { label: 'Numero DDT', w: 93 },
        { label: 'Data DDT', w: 93 },
      ],
      inv.ddt.map(d => [d.numero, dt(d.data)]),
    );
  }
  if (inv.trasporto && Object.keys(inv.trasporto).some(k => inv.trasporto[k])) {
    titoloSezione(pdf, 'Dati relativi al trasporto');
    kvGrid(
      pdf,
      [
        ['Vettore', [inv.trasporto.vettore, inv.trasporto.vettorePiva].filter(Boolean).join(' \u2014 ')],
        ['Numero licenza guida', inv.trasporto.licenza],
        ['Causale del trasporto', inv.trasporto.causale],
        ['Numero colli', inv.trasporto.colli],
        ['Aspetto dei beni', inv.trasporto.aspetto],
        ['Peso lordo', peso(inv.trasporto.pesoLordo, inv.trasporto.um)],
        ['Peso netto', peso(inv.trasporto.pesoNetto, inv.trasporto.um)],
        ['Mezzo di trasporto', inv.trasporto.mezzo],
        ['Tipo resa', inv.trasporto.resa],
        ['Data ritiro', dt(inv.trasporto.ritiro)],
        ['Inizio trasporto', dt(inv.trasporto.inizio)],
        ['Data consegna', dt(inv.trasporto.consegna)],
        ['Indirizzo di resa', inv.trasporto.indirizzoResa],
      ],
      3,
    );
  }

  titoloSezione(pdf, 'Dati delle linee di dettaglio');
  tbl(
    pdf,
    [
      { label: 'N.', w: 7, align: 'right' },
      { label: 'Descrizione', w: 60 },
      { label: 'Qt\u00e0', w: 14, align: 'right' },
      { label: 'U.M.', w: 10 },
      { label: 'Prezzo unit.', w: 21, align: 'right' },
      { label: 'Sc/Mg', w: 12, align: 'right' },
      { label: 'Prezzo totale', w: 22, align: 'right', bold: true },
      { label: 'IVA %', w: 11, align: 'right' },
      { label: 'Natura', w: 29 },
    ],
    inv.righe.map(l => [
      l.n,
      descrizioneEstesa(l),
      qty(l.qta),
      l.um,
      price(l.prezzo),
      scontoTxt(l.sconti),
      eur(l.totale),
      l.iva != null ? nf(l.iva, 2) : '',
      l.natura,
    ]),
  );

  titoloSezione(pdf, 'Riepiloghi IVA');
  tbl(
    pdf,
    [
      { label: 'Aliquota IVA %', w: 20, align: 'right' },
      { label: 'Natura', w: 32 },
      { label: 'Spese acc.', w: 20, align: 'right' },
      { label: 'Imponibile', w: 26, align: 'right', bold: true },
      { label: 'Imposta', w: 24, align: 'right', bold: true },
      { label: 'Esigibilit\u00e0', w: 22 },
      { label: 'Riferimento normativo', w: 42 },
    ],
    inv.riepiloghi.map(r => [
      r.iva != null ? nf(r.iva, 2) : '',
      r.natura ? decode(T_NATURA, r.natura) : '',
      r.spese != null ? eur(r.spese) : '',
      eur(r.imponibile),
      eur(r.imposta),
      decode(T_ESIG, r.esigibilita, false),
      r.norma,
    ]),
  );

  const dett = inv.pagamenti.reduce((a, p) => a.concat(p.dettagli.map(d => Object.assign({ cond: p.condizioni }, d))), []);
  if (dett.length) {
    titoloSezione(pdf, 'Dati relativi al pagamento');
    tbl(
      pdf,
      [
        { label: 'Modalit\u00e0', w: 40 },
        { label: 'Beneficiario', w: 32 },
        { label: 'Scadenza', w: 24 },
        { label: 'Importo', w: 24, align: 'right', bold: true },
        { label: 'Dettagli', w: 66 },
      ],
      dett.map(d => [
        (d.modalita || '') + (T_PAG[d.modalita] ? ' \u2014 ' + T_PAG[d.modalita] : ''),
        d.beneficiario,
        scadenzaPagamento(d),
        eur(d.importo),
        dettagliPagamento(d),
      ]),
    );
  }
  if (inv.allegati.length) {
    titoloSezione(pdf, 'Allegati');
    tbl(
      pdf,
      [
        { label: 'Nome', w: 60 },
        { label: 'Formato', w: 24 },
        { label: 'Compressione', w: 26 },
        { label: 'Descrizione', w: 76 },
      ],
      inv.allegati.map(a => [a.nome, a.formato, a.algoritmo, a.desc]),
    );
  }

  pdf.ensure(34);
  totaliBox(pdf, inv, pdf.W - pdf.right - 82, 82);
  footers(pdf, inv);
  return pdf;
}

export function descrizioneEstesa(l, conCodici) {
  const out = [l.desc || ''];
  if (conCodici !== false && l.codici && l.codici.length) out.push(l.codici.map(c => (c.t ? c.t + ': ' : 'cod. ') + c.v).join('  \u00b7  '));
  if (l.tipo) out.push('Tipo cessione/prestazione: ' + l.tipo + (T_CESSIONE[l.tipo] ? ' ' + T_CESSIONE[l.tipo] : ''));
  if (l.ritenuta === 'SI') out.push('Soggetta a ritenuta');
  if (l.dal || l.al) out.push('Periodo: ' + dt(l.dal) + (l.al ? ' \u2013 ' + dt(l.al) : ''));
  if (l.rifAmm) out.push('Rif. amministrazione: ' + l.rifAmm);
  if (l.gestionali && l.gestionali.length)
    out.push('Dati gestionali: ' + l.gestionali.map(g => [g.t, g.rt, g.rn, g.rd ? dt(g.rd) : ''].filter(Boolean).join(' ')).join('  \u00b7  '));
  return out.filter(Boolean).join('\n');
}
