import { MM, PDF } from '../fatture-kit.js';
import { T_CASSA, T_DOC, T_ESIG, T_LIQ, T_PAG, T_REGIME, T_RIT, T_SM, T_SOGG, T_SU, dtDash, eur, nf, price, qty } from './codici.js';
import { descrizioneEstesa, dettagliPagamento, peso, scadenzaPagamento, scontoTxt } from './layout-ministeriale.js';
/* FattureKit: layout standard (riproduzione del foglio di stile) */
/* =========================================================================
     9. LAYOUT STANDARD — riproduzione del foglio di stile: solo filetti,
        nessuna intestazione, celle squadrate
     ========================================================================= */
const NERO = '#000000',
  FILO = 0.25;

/* griglia a blocchi: ogni riga porta le proprie colonne, come nel modello */
function griglia(pdf, righe) {
  const x0 = pdf.left;
  righe.forEach((r, idx) => {
    const size = r.size || (r.head ? 7 : 8);
    const grassetto = r.head === true || r.bold === true;
    const pad = 1.1,
      lh = (size * 1.3) / MM;
    const testi = r.celle.map(c => {
      let out = [];
      String(c.t == null ? '' : c.t)
        .split('\n')
        .forEach(part => {
          out = out.concat(pdf.wrap(part, c.w - 2 * pad, size, grassetto || c.bold));
        });
      return out;
    });
    const h = Math.max(
      r.minH || 4.7,
      Math.max.apply(
        null,
        testi.map(t => t.length),
      ) *
        lh +
        1.9,
    );
    let primo = idx === 0;
    if (pdf.y + h > pdf.H - pdf.bottom) {
      pdf.addPage();
      primo = true;
    }
    const y = pdf.y,
      tot = r.celle.reduce((t, c) => t + c.w, 0);
    if (primo || righe[idx - 1].head || r.head) pdf.line(x0, y, x0 + tot, y, { color: NERO, lw: FILO });
    let x = x0;
    pdf.line(x, y, x, y + h, { color: NERO, lw: FILO });
    r.celle.forEach((c, i) => {
      const al = c.align || (r.head ? 'center' : 'left');
      const tx = al === 'right' ? x + c.w - pad : al === 'center' ? x + c.w / 2 : x + pad;
      pdf.textLines(tx, y + 0.95, testi[i], { size, lh, bold: grassetto || c.bold, align: al, color: NERO });
      x += c.w;
      pdf.line(x, y, x, y + h, { color: NERO, lw: FILO });
    });
    pdf.y = y + h;
    if (r.head || idx === righe.length - 1) pdf.line(x0, pdf.y, x0 + tot, pdf.y, { color: NERO, lw: FILO });
  });
  pdf.y += 3.6;
}

/* i due riquadri anagrafici in testa alla pagina */
function riquadri(pdf, inv) {
  const bw = (pdf.innerW - 1.6) / 2,
    pad = 2.2,
    lh = 3.9;
  const comp = a => {
    if (!a) return [];
    const r = [];
    if (a.piva) r.push('Identificativo fiscale ai fini IVA: ' + a.piva);
    if (a.cf) r.push('Codice fiscale: ' + a.cf);
    if (a.nome) r.push((a.persona ? 'Cognome nome: ' : 'Denominazione: ') + a.nome);
    if (a.eori) r.push('Codice EORI: ' + a.eori);
    if (a.regime) r.push('Regime fiscale: ' + a.regime + (T_REGIME[a.regime] ? ' ' + T_REGIME[a.regime].toLowerCase() : ''));
    if (a.albo) r.push('Albo professionale: ' + a.albo);
    if (a.via) r.push('Indirizzo: ' + a.via);
    if (a.comune) r.push('Comune: ' + a.comune + (a.prov ? ' Provincia: ' + a.prov : ''));
    if (a.cap || a.nazAll) r.push([a.cap ? 'Cap: ' + a.cap : '', a.nazAll ? 'Nazione: ' + a.nazAll : ''].filter(Boolean).join(' '));
    if (a.stabile) r.push('Stabile organizzazione: ' + a.stabile);
    if (a.rea)
      r.push(
        [
          'Iscrizione REA: ' + a.rea,
          a.reaCap ? 'Capitale sociale: ' + eur(a.reaCap) : '',
          a.reaSocio ? a.reaSocio + (T_SU[a.reaSocio] ? ' (' + T_SU[a.reaSocio] + ')' : '') : '',
          a.reaLiq ? a.reaLiq + (T_LIQ[a.reaLiq] ? ' (' + T_LIQ[a.reaLiq] + ')' : '') : '',
        ]
          .filter(Boolean)
          .join(' \u00b7 '),
      );
    if (a.rappr) r.push('Rappresentante fiscale: ' + a.rappr);
    if (a.tel) r.push('Telefono: ' + a.tel);
    if (a.fax) r.push('Fax: ' + a.fax);
    if (a.mail) r.push('Email: ' + a.mail);
    if (a.rifAmm) r.push('Riferimento amministrazione: ' + a.rifAmm);
    return r;
  };
  const sx = [{ t: 'Cedente/prestatore (fornitore)', b: true }].concat(comp(inv.cedente).map(t => ({ t })));
  if (inv.rappr && inv.rappr.nome !== '(anagrafica assente)')
    sx.push({ t: '', b: false }, { t: 'Rappresentante fiscale', b: true }, ...comp(inv.rappr).map(t => ({ t })));
  if (inv.terzo && inv.terzo.nome !== '(anagrafica assente)')
    sx.push({ t: '', b: false }, { t: 'Terzo Intermediario', b: true }, ...comp(inv.terzo).map(t => ({ t })));
  const dx = [{ t: 'Cessionario/committente (cliente)', b: true }].concat(comp(inv.cessionario).map(t => ({ t })));

  const spezza = arr => {
    const out = [];
    arr.forEach(o => {
      if (o.t === '') {
        out.push({ t: '', b: false });
        return;
      }
      pdf.wrap(o.t, bw - 2 * pad, o.b ? 8.5 : 8, !!o.b).forEach(l => out.push({ t: l, b: !!o.b }));
    });
    return out;
  };
  const L = spezza(sx),
    R = spezza(dx);
  const h = Math.max(L.length, R.length) * lh + 2 * pad + 0.6;
  const disegna = (x, righe) => {
    pdf.rect(x, pdf.y, bw, h, { stroke: NERO, lw: FILO });
    righe.forEach((o, i) => pdf.text(x + pad, pdf.y + pad + i * lh, o.t, { size: o.b ? 8.5 : 8, bold: o.b, color: NERO }));
  };
  disegna(pdf.left, L);
  disegna(pdf.left + bw + 1.6, R);
  pdf.y += h + 3.6;
}

export function renderStandard(inv) {
  const pdf = new PDF({ top: 12, bottom: 11, left: 8, right: 8 });
  const W = pdf.innerW;
  riquadri(pdf, inv);

  /* dati generali del documento */
  griglia(pdf, [
    {
      head: true,
      celle: [
        { t: 'Tipologia documento', w: 46 },
        { t: 'Art. 73', w: 18 },
        { t: 'Numero documento', w: 40 },
        { t: 'Data documento', w: 28 },
        { t: 'Divisa', w: 18 },
        { t: 'Codice destinatario', w: 44 },
      ],
    },
    {
      celle: [
        { t: inv.tipo + (T_DOC[inv.tipo] ? ' ' + T_DOC[inv.tipo].toLowerCase() : ''), w: 46 },
        { t: inv.art73, w: 18, align: 'center' },
        { t: inv.numero, w: 40, align: 'center' },
        { t: dtDash(inv.data), w: 28, align: 'center' },
        { t: inv.divisa, w: 18, align: 'center' },
        { t: inv.trasm.destinatario, w: 44, align: 'center' },
      ],
    },
  ]);

  /* dati della trasmissione */
  const t = inv.trasm;
  griglia(pdf, [
    {
      head: true,
      celle: [
        { t: 'Identificativo trasmittente', w: 40 },
        { t: 'Progressivo invio', w: 26 },
        { t: 'Formato', w: 22 },
        { t: 'PEC destinatario', w: 48 },
        { t: 'Contatti trasmittente', w: 34 },
        { t: 'Soggetto emittente', w: 24 },
      ],
    },
    {
      celle: [
        { t: (t.idPaese || '') + (t.idCodice || ''), w: 40 },
        { t: t.progressivo, w: 26, align: 'center' },
        { t: t.formato, w: 22, align: 'center' },
        { t: t.pec, w: 48 },
        { t: [t.tel, t.mail].filter(Boolean).join('\n'), w: 34 },
        { t: inv.emittente + (T_SOGG[inv.emittente] ? ' ' + T_SOGG[inv.emittente] : ''), w: 24, align: 'center' },
      ],
    },
  ]);

  if (inv.rettifica)
    griglia(pdf, [
      {
        head: true,
        celle: [
          { t: 'Fattura rettificata \u2014 numero', w: 60 },
          { t: 'Data', w: 40 },
          { t: 'Elementi rettificati', w: 94 },
        ],
      },
      {
        celle: [
          { t: inv.rettifica.numero, w: 60 },
          { t: dtDash(inv.rettifica.data), w: 40, align: 'center' },
          { t: inv.rettifica.elementi, w: 94 },
        ],
      },
    ]);

  if (inv.causali.length) griglia(pdf, [{ head: true, celle: [{ t: 'Causale', w: W }] }].concat(inv.causali.map(c => ({ celle: [{ t: c, w: W }] }))));

  const rif = [];
  const cell5 = (et, id, data, linea, commessa, cup, cig) => ({
    celle: [
      { t: et, w: 36 },
      { t: id, w: 40 },
      { t: dtDash(data), w: 24, align: 'center' },
      { t: linea, w: 20, align: 'center' },
      { t: commessa, w: 24 },
      { t: cup, w: 25 },
      { t: cig, w: 25 },
    ],
  });
  const agg = (et, list) =>
    list.forEach(o =>
      rif.push(
        cell5(
          et,
          o.id,
          o.data,
          [o.rifLinea ? 'linea ' + o.rifLinea : '', o.numItem ? 'item ' + o.numItem : ''].filter(Boolean).join(' \u00b7 '),
          o.commessa,
          o.cup,
          o.cig,
        ),
      ),
    );
  agg('Ordine di acquisto', inv.ordini);
  agg('Contratto', inv.contratti);
  agg('Convenzione', inv.convenzioni);
  agg('Ricezione', inv.ricezioni);
  agg('Fattura collegata', inv.collegate);
  inv.ddt.forEach(d => rif.push(cell5('Documento di trasporto', d.numero, d.data, d.rifLinea ? 'linea ' + d.rifLinea : '', '', '', '')));
  inv.sal.forEach(o => rif.push(cell5('Stato avanzamento lavori', '', '', 'fase ' + o.fase, '', '', '')));
  if (inv.principale) rif.push(cell5('Fattura principale', inv.principale.numero, inv.principale.data, '', '', '', ''));
  if (rif.length)
    griglia(
      pdf,
      [
        {
          head: true,
          celle: [
            { t: 'Documenti correlati', w: 36 },
            { t: 'Numero', w: 40 },
            { t: 'Data', w: 24 },
            { t: 'Linea / item', w: 20 },
            { t: 'Commessa', w: 24 },
            { t: 'CUP', w: 25 },
            { t: 'CIG', w: 25 },
          ],
        },
      ].concat(rif),
    );

  /* trasporto */
  if (inv.trasporto && Object.keys(inv.trasporto).some(k => inv.trasporto[k])) {
    const tr = inv.trasporto;
    const bl = [
      {
        head: true,
        celle: [
          { t: 'Vettore', w: 56 },
          { t: 'N. licenza guida', w: 26 },
          { t: 'Causale trasporto', w: 30 },
          { t: 'Colli', w: 14 },
          { t: 'Aspetto beni', w: 34 },
          { t: 'Mezzo', w: 34 },
        ],
      },
      {
        celle: [
          { t: [tr.vettore, tr.vettorePiva].filter(Boolean).join(' \u2014 '), w: 56 },
          { t: tr.licenza, w: 26 },
          { t: tr.causale, w: 30 },
          { t: tr.colli, w: 14, align: 'center' },
          { t: tr.aspetto, w: 34 },
          { t: tr.mezzo, w: 34 },
        ],
      },
      {
        head: true,
        celle: [
          { t: 'Peso lordo', w: 28 },
          { t: 'Peso netto', w: 28 },
          { t: 'Data ritiro', w: 32 },
          { t: 'Inizio trasporto', w: 32 },
          { t: 'Consegna', w: 32 },
          { t: 'Tipo resa', w: 42 },
        ],
      },
      {
        celle: [
          { t: peso(tr.pesoLordo, tr.um), w: 28, align: 'right' },
          { t: peso(tr.pesoNetto, tr.um), w: 28, align: 'right' },
          { t: dtDash(tr.ritiro), w: 32, align: 'center' },
          { t: dtDash(tr.inizio), w: 32, align: 'center' },
          { t: dtDash(tr.consegna), w: 32, align: 'center' },
          { t: tr.resa, w: 42 },
        ],
      },
    ];
    if (tr.indirizzoResa) {
      bl.push({ head: true, celle: [{ t: 'Indirizzo di resa', w: W }] });
      bl.push({ celle: [{ t: tr.indirizzoResa, w: W }] });
    }
    griglia(pdf, bl);
  }

  if (inv.veicoli && (inv.veicoli.data || inv.veicoli.percorso))
    griglia(pdf, [
      {
        head: true,
        celle: [
          { t: 'Veicoli \u2014 data immatricolazione o prima iscrizione', w: 97 },
          { t: 'Totale percorso', w: 97 },
        ],
      },
      {
        celle: [
          { t: dtDash(inv.veicoli.data), w: 97, align: 'center' },
          { t: inv.veicoli.percorso, w: 97, align: 'right' },
        ],
      },
    ]);

  if (inv.casse.length)
    griglia(
      pdf,
      [
        {
          head: true,
          celle: [
            { t: 'Tipo cassa', w: 46 },
            { t: 'Aliq. cassa', w: 18 },
            { t: 'Imponibile cassa', w: 26 },
            { t: 'Contributo cassa', w: 26 },
            { t: '%IVA', w: 14 },
            { t: 'Ritenuta', w: 14 },
            { t: 'Natura', w: 16 },
            { t: 'Rif. amministrazione', w: 34 },
          ],
        },
      ].concat(
        inv.casse.map(c => ({
          celle: [
            { t: c.tipo + (T_CASSA[c.tipo] ? ' ' + T_CASSA[c.tipo].toLowerCase() : ''), w: 46 },
            { t: nf(c.aliquota, 2), w: 18, align: 'right' },
            { t: eur(c.imponibile), w: 26, align: 'right' },
            { t: eur(c.importo), w: 26, align: 'right' },
            { t: nf(c.iva, 2), w: 14, align: 'right' },
            { t: c.ritenuta === 'SI' ? 'SI' : '', w: 14, align: 'center' },
            { t: c.natura, w: 16, align: 'center' },
            { t: c.rifAmm, w: 34 },
          ],
        })),
      ),
    );

  if (inv.ritenute.length)
    griglia(
      pdf,
      [
        {
          head: true,
          celle: [
            { t: 'Tipo ritenuta', w: 60 },
            { t: 'Aliquota ritenuta', w: 26 },
            { t: 'Importo ritenuta', w: 34 },
            { t: 'Causale di pagamento', w: 74 },
          ],
        },
      ].concat(
        inv.ritenute.map(r => ({
          celle: [
            { t: r.tipo + (T_RIT[r.tipo] ? ' ' + T_RIT[r.tipo].toLowerCase() : ''), w: 60 },
            { t: nf(r.aliquota, 2), w: 26, align: 'right' },
            { t: eur(r.importo), w: 34, align: 'right' },
            { t: r.causale, w: 74 },
          ],
        })),
      ),
    );

  /* linee di dettaglio */
  griglia(
    pdf,
    [
      {
        head: true,
        celle: [
          { t: 'Cod. articolo', w: 27 },
          { t: 'Descrizione', w: 57 },
          { t: 'Quantità', w: 20 },
          { t: 'Prezzo unitario', w: 24 },
          { t: 'UM', w: 12 },
          { t: 'Sconto o magg.', w: 18 },
          { t: '%IVA', w: 14 },
          { t: 'Prezzo totale', w: 22 },
        ],
      },
    ].concat(
      inv.righe.map(l => ({
        celle: [
          { t: (l.codici || []).map(c => [c.t, c.v].filter(Boolean).join(' ')).join('\n'), w: 27 },
          { t: descrizioneEstesa(l, false), w: 57 },
          { t: qty(l.qta), w: 20, align: 'right' },
          { t: price(l.prezzo), w: 24, align: 'right' },
          { t: l.um, w: 12, align: 'center' },
          { t: scontoTxt(l.sconti), w: 18, align: 'right' },
          { t: l.natura ? l.natura : nf(l.iva, 2), w: 14, align: 'right' },
          { t: eur(l.totale), w: 22, align: 'right' },
        ],
      })),
    ),
  );

  /* riepiloghi IVA e totali */
  const cassa = (inv.casse || []).reduce((t, c) => t + (c.importo || 0), 0);
  const sconti = inv.scontiDoc
    .map(x => (T_SM[x.tipo] || x.tipo) + ' ' + (x.perc != null ? nf(x.perc, 2) + '%' : '') + (x.importo != null ? ' ' + eur(x.importo) : ''))
    .join('  ');
  const blocco = [
    { head: true, celle: [{ t: 'RIEPILOGHI IVA E TOTALI', w: W }] },
    {
      head: true,
      celle: [
        { t: 'esigibilità iva / riferimenti normativi', w: 74 },
        { t: '%IVA', w: 18 },
        { t: 'Spese accessorie', w: 22 },
        { t: 'Arr.', w: 16 },
        { t: 'Totale imponibile', w: 32 },
        { t: 'Totale imposta', w: 32 },
      ],
    },
  ];
  inv.riepiloghi.forEach(r =>
    blocco.push({
      celle: [
        {
          t: [r.esigibilita ? T_ESIG[r.esigibilita] || r.esigibilita : 'Esigib. non dich. (si presume immediata)', r.norma].filter(Boolean).join('\n'),
          w: 74,
        },
        { t: r.natura ? r.natura : nf(r.iva, 2), w: 18, align: 'right' },
        { t: r.spese != null ? eur(r.spese) : '', w: 22, align: 'right' },
        { t: r.arrot != null ? eur(r.arrot) : '', w: 16, align: 'right' },
        { t: eur(r.imponibile), w: 32, align: 'right' },
        { t: eur(r.imposta), w: 32, align: 'right' },
      ],
    }),
  );
  blocco.push({
    head: true,
    celle: [
      { t: 'Importo bollo', w: 42 },
      { t: 'Sconto/Maggiorazione', w: 66 },
      { t: 'Arr.', w: 22 },
      { t: 'Totale documento', w: 64 },
    ],
  });
  blocco.push({
    celle: [
      {
        t: inv.bollo
          ? [inv.bollo.importo != null ? eur(inv.bollo.importo) : '', inv.bollo.virtuale ? 'virtuale ' + inv.bollo.virtuale : '']
              .filter(Boolean)
              .join(' \u2014 ')
          : '',
        w: 42,
        align: 'right',
      },
      { t: sconti, w: 66 },
      { t: inv.arrotondamento != null ? eur(inv.arrotondamento) : '', w: 22, align: 'right' },
      { t: inv.totale == null ? '' : eur(inv.totale), w: 64, align: 'right' },
    ],
  });
  if (cassa || inv.ritenutaTot)
    blocco.push(
      {
        head: true,
        celle: [
          { t: 'Contributo cassa', w: 97 },
          { t: "Ritenuta d'acconto", w: 97 },
        ],
      },
      {
        celle: [
          { t: cassa ? eur(cassa) : '', w: 97, align: 'right' },
          { t: inv.ritenutaTot ? eur(inv.ritenutaTot) : '', w: 97, align: 'right' },
        ],
      },
    );
  griglia(pdf, blocco);

  /* pagamento */
  const dett = inv.pagamenti.reduce((a2, p) => a2.concat(p.dettagli.map(d => Object.assign({ cond: p.condizioni }, d))), []);
  if (dett.length)
    griglia(
      pdf,
      [
        {
          head: true,
          celle: [
            { t: 'Modalità pagamento', w: 42 },
            { t: 'Beneficiario', w: 36 },
            { t: 'Dettagli', w: 62 },
            { t: 'Scadenze', w: 30 },
            { t: 'Importo', w: 24 },
          ],
        },
      ].concat(
        dett.map(d => ({
          celle: [
            { t: (d.modalita || '') + (T_PAG[d.modalita] ? ' ' + T_PAG[d.modalita] : ''), w: 42 },
            { t: d.beneficiario, w: 36 },
            { t: dettagliPagamento(d), w: 62 },
            { t: scadenzaPagamento(d), w: 30, align: 'center' },
            { t: eur(d.importo), w: 24, align: 'right' },
          ],
        })),
      ),
    );

  if (inv.allegati.length)
    griglia(
      pdf,
      [
        {
          head: true,
          celle: [
            { t: 'Allegato', w: 60 },
            { t: 'Formato', w: 24 },
            { t: 'Compressione', w: 28 },
            { t: 'Descrizione', w: 82 },
          ],
        },
      ].concat(
        inv.allegati.map(a2 => ({
          celle: [
            { t: a2.nome, w: 60 },
            { t: a2.formato, w: 24, align: 'center' },
            { t: a2.algoritmo, w: 28, align: 'center' },
            { t: a2.desc, w: 82 },
          ],
        })),
      ),
    );

  /* numero di pagina solo se il documento ne occupa più di una */
  const n = pdf.pages.length;
  if (n > 1)
    for (let i = 0; i < n; i++) {
      pdf.ops = pdf.pages[i];
      pdf.text(pdf.W - pdf.right, pdf.H - pdf.bottom + 3.5, 'Pag. ' + (i + 1) + ' di ' + n, { size: 7, align: 'right', color: '#3D3D3D' });
    }
  return pdf;
}
