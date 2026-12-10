import { showResult, toast } from '../app/avvio.js';
import { XlsxOut } from '../app/excel.js';
import { withBusy } from '../app/lavori.js';
/* Analisi vendite: Excel con clienti, prodotti, mesi, luoghi, fatture e scoperte */
export function venditeExcel(vd) {
  /* Excel: clienti, prodotti, mesi, luoghi, fatture e scoperte */
  async function excel() {
    if (!vd.D.fatture.length && !vd.D.acquisti.length) return toast('Nessuna fattura da esportare', 'error');
    await withBusy('Preparazione del file Excel…', async () => {
      const b = { bold: true, fill: '#EEF2FF' },
        n = v => ({ v: +v || 0, t: 'n', fmt: '#,##0.00' }),
        i = v => ({ v: +v || 0, t: 'n', fmt: '0' }),
        p = v => ({ v: +v || 0, t: 'n', fmt: '0.0%' }),
        d = t => (t ? { v: Math.round((t - Date.UTC(1899, 11, 30)) / vd.DAY), t: 'd', fmt: 'dd/mm/yyyy' } : null),
        s = v => ({ v: v ?? '' });
      const head = l => l.map(x => ({ v: x, ...b }));
      const mNome = f =>
        !f.metodo?.codici?.length
          ? f.modalita
            ? vd.V.MOD_PAG[f.modalita] || f.modalita
            : 'Non indicato'
          : f.metodo.nome + (f.metodo.oltreSoglia ? ' (contanti da 5.000 € in su)' : '');
      const B = vd.A.acq,
        sheets = [
          {
            name: 'Scoperte',
            widths: [40, 110],
            rows: [head(['Scoperta', 'Dettaglio']), ...vd.A.scoperte.map(x => [s(x.titolo), { v: x.testo, wrap: true }])],
          },
          {
            name: 'Clienti',
            freeze: 1,
            widths: [34, 16, 22, 8, 16, 10, 10, 14, 14, 10, 16, 8, 30],
            rows: [
              head([
                'Cliente',
                'P.IVA',
                'Comune',
                'Prov.',
                'Regione',
                'Fatturato',
                'Quota',
                'Fatture',
                'Primo acquisto',
                'Ultimo acquisto',
                'Ritmo (giorni)',
                'Segmento',
                'ABC',
                'Prodotto principale',
                'Metodo di pagamento',
                'Termini (giorni)',
              ]),
              ...vd.A.clienti.map(c => [
                s(c.nome),
                s(c.piva),
                s(c.luogo?.estero ? c.luogo.paese : c.luogo?.comune),
                s(c.luogo?.prov),
                s(c.luogo?.regione),
                n(c.fatt),
                p(c.quota),
                i(c.n),
                d(c.primo),
                d(c.ultimo),
                c.ritmo ? i(c.ritmo) : null,
                s(c.segmento),
                s(c.abc),
                s(c.prodotti[0]?.desc),
                s(c.modalita ? vd.V.MOD_PAG[c.modalita] || c.modalita : 'Non indicato'),
                c.termini != null ? i(c.termini) : null,
              ]),
            ],
          },
          {
            name: 'Prodotti',
            freeze: 1,
            widths: [44, 14, 12, 8, 10, 14, 14],
            rows: [
              head(['Prodotto o servizio', 'Fatturato', 'Quantità', 'U.M.', 'Clienti', 'Prezzo medio', 'Variazione prezzo']),
              ...vd.A.prodotti.map(x => [
                s(x.desc),
                n(x.fatt),
                n(x.qta),
                s(x.um),
                i(x.clienti),
                x.prezzoMedio != null ? n(x.prezzoMedio) : null,
                x.variazione != null ? p(x.variazione) : null,
              ]),
            ],
          },
          {
            name: 'Mesi',
            freeze: 1,
            widths: [18, 14, 10, 10, 12],
            rows: [
              head(['Mese', 'Fatturato', 'Fatture', 'Clienti', 'Clienti nuovi']),
              ...vd.A.mesi.map(m => [s(m.nome), n(m.fatt), i(m.n), i(m.clienti), i(m.nuovi)]),
              ...(vd.A.previsione?.mesi || []).map(m => [s(`${m.nome} (stima)`), n(m.val), null, null, null]),
            ],
          },
          {
            name: 'Territorio',
            freeze: 1,
            widths: [26, 8, 18, 14, 10, 10, 60],
            rows: [
              head(['Comune', 'Prov.', 'Regione', 'Fatturato', 'Clienti', 'Km dalla sede', 'Clienti']),
              ...vd.A.luoghi.map(l => [
                s(l.comune),
                s(l.prov),
                s(l.regione),
                n(l.fatt),
                i(l.clienti.length),
                l.km != null ? i(l.km) : null,
                s(l.clienti.map(c => c.nome).join(', ')),
              ]),
              ...vd.A.estero.map(e => [s(e.paese), s(e.naz), s('Estero'), n(e.fatt), i(e.clienti.length), null, s(e.clienti.map(c => c.nome).join(', '))]),
            ],
          },
          {
            name: 'Fatture',
            freeze: 1,
            widths: [12, 12, 8, 34, 14, 12, 14, 30],
            rows: [
              head(['Data', 'Numero', 'Tipo', 'Cliente', 'Imponibile', 'IVA', 'Totale', 'Metodo di pagamento', 'File']),
              ...vd.V.filtra(vd.D, vd.filtro()).map(f => [d(f.t), s(f.numero), s(f.tipo), s(f.cliNome), n(f.imp), n(f.iva), n(f.tot), s(mNome(f)), s(f.file)]),
            ],
          },
        ];
      // senza vendite restano solo i fogli degli acquisti; con gli acquisti, cinque fogli in più
      if (!vd.D.fatture.length) sheets.splice(0, sheets.length, sheets[0]);
      if (B)
        sheets.push(
          {
            name: 'Fornitori',
            freeze: 1,
            widths: [34, 16, 22, 8, 14, 10, 10, 14, 14, 12, 8, 12, 30],
            rows: [
              head([
                'Fornitore',
                'P.IVA',
                'Comune o paese',
                'Prov.',
                'Acquisti',
                'Quota',
                'Fatture',
                'Primo acquisto',
                'Ultimo acquisto',
                'Termini (giorni)',
                'ABC',
                'Anche cliente',
                'Voce principale',
                'Metodo di pagamento',
                'Km dalla sede',
              ]),
              ...B.fornitori.map(g => [
                s(g.nome),
                s(g.piva),
                s(g.luogo?.estero ? g.luogo.paese : g.luogo?.comune),
                s(g.luogo?.prov),
                n(g.spesa),
                p(g.quota),
                i(g.n),
                d(g.primo),
                d(g.ultimo),
                g.termini != null ? i(g.termini) : null,
                s(g.abc),
                s(g.cliente ? 'sì' : ''),
                s(g.voci[0]?.desc),
                s(g.modalita ? vd.V.MOD_PAG[g.modalita] || g.modalita : 'Non indicato'),
                g.km != null ? i(g.km) : null,
              ]),
            ],
          },
          {
            name: 'Voci di spesa',
            freeze: 1,
            widths: [44, 26, 14, 12, 8, 10, 14, 14, 12, 14, 40],
            rows: [
              head([
                'Voce',
                'Categoria',
                'Acquisti',
                'Quantità',
                'U.M.',
                'Fornitori',
                'Prezzo medio',
                'Variazione prezzo',
                'Ogni (giorni)',
                'Prossimo acquisto',
                'Fornitori',
              ]),
              ...B.voci.map(v => [
                s(v.desc),
                s(v.catNome),
                n(v.spesa),
                n(v.qta),
                s(v.um),
                i(v.fornitori),
                v.prezzoMedio != null ? n(v.prezzoMedio) : null,
                v.variazione != null ? p(v.variazione) : null,
                v.ritmo ? i(v.ritmo) : null,
                d(v.prossimo),
                s(v.nomiFornitori.join(', ')),
              ]),
            ],
          },
          {
            name: 'Categorie di spesa',
            freeze: 1,
            widths: [32, 14, 10, 10, 16, 60],
            rows: [
              head(['Categoria', 'Acquisti', 'Quota', 'Fornitori', 'Ultimi 6 mesi su 6 prima', 'Voci principali']),
              ...B.categorie.map(c => [
                s(c.nome),
                n(c.spesa),
                p(c.quota),
                i(c.fornitori),
                c.var6 != null ? p(c.var6) : null,
                s(c.voci.map(v => v.desc).join(', ')),
              ]),
            ],
          },
          {
            name: 'Prezzi a confronto',
            freeze: 1,
            widths: [40, 8, 34, 14, 12, 14],
            rows: [
              head(['Voce', 'U.M.', 'Fornitore', 'Prezzo medio', 'Quantità', 'Spesa in più']),
              ...B.confronti.flatMap(cf =>
                cf.fornitori.map((x, k) => [
                  s(cf.desc),
                  s(cf.um),
                  s(x.nome + (k ? '' : ' (il più conveniente)')),
                  n(x.prezzo),
                  n(x.qta),
                  n(x.qta * (x.prezzo - cf.best.prezzo)),
                ]),
              ),
            ],
          },
          {
            name: 'Vendite e acquisti',
            freeze: 1,
            widths: [18, 14, 14, 14],
            rows: [
              head(['Mese', 'Vendite', 'Acquisti', 'Differenza']),
              ...(vd.A.confronto || []).map(m => [s(m.nome), n(m.vendite), n(m.acquisti), n(m.saldo)]),
            ],
          },
          {
            name: 'Cassa e IVA',
            widths: [26, 16, 16, 16],
            rows: [
              head(['Scadenze', 'Incassi attesi', 'Pagamenti attesi', 'Saldo']),
              ...(vd.A.cassa || []).map(c => [s(c.d === 30 ? 'entro 30 giorni' : `da ${c.d - 29} a ${c.d} giorni`), n(c.entrate), n(c.uscite), n(c.saldo)]),
              [],
              head(['Trimestre', 'IVA vendite', 'IVA acquisti', 'Differenza (stima)']),
              ...(vd.A.ivaTrim || []).map(x => [s(x.nome), n(x.debito), n(x.credito), n(x.saldo)]),
            ],
          },
          {
            name: 'Fatture di acquisto',
            freeze: 1,
            widths: [12, 14, 8, 34, 14, 12, 14, 12, 26, 30],
            rows: [
              head(['Data', 'Numero', 'Tipo', 'Fornitore', 'Imponibile', 'IVA', 'Totale', 'Ritenuta', 'Metodo di pagamento', 'File']),
              ...vd.V.filtraAcq(vd.D, vd.filtro()).map(f => [
                d(f.t),
                s(f.numero),
                s(f.tipo),
                s(f.fornNome),
                n(f.imp),
                n(f.iva),
                n(f.tot),
                f.rit ? n(f.rit) : null,
                s(mNome(f)),
                s(f.file),
              ]),
            ],
          },
        );
      if (B && vd.A.margini?.length)
        sheets.push({
          name: 'Margini',
          freeze: 1,
          widths: [40, 8, 14, 14, 10, 14, 14, 14, 30],
          rows: [
            head([
              'Prodotto',
              'U.M.',
              'Prezzo d’acquisto',
              'Prezzo di vendita',
              'Margine',
              'Utile sul periodo',
              'Variazione acquisto',
              'Variazione vendita',
              'Fornitori',
            ]),
            ...vd.A.margini.map(m => [
              s(m.desc),
              s(m.um),
              n(m.pa),
              n(m.pv),
              p(m.margine),
              n(m.utile),
              m.varA != null ? p(m.varA) : null,
              m.varV != null ? p(m.varV) : null,
              s(m.fornitori.join(', ')),
            ]),
          ],
        });
      if (B?.ritenute)
        sheets.push({
          name: 'Ritenute',
          freeze: 1,
          widths: [22, 14, 4, 34, 14],
          rows: [
            head(['Mese della fattura', 'Ritenute']),
            ...B.ritenute.mesi.map(m => [s(m.nome), n(m.imp)]),
            [],
            head(['Fornitore', 'Ritenute']),
            ...B.ritenute.fornitori.map(x => [s(x.nome), n(x.imp)]),
          ],
        });
      const bytes = await XlsxOut.build(sheets, { title: 'Analisi di vendite e acquisti' });
      showResult(
        [
          {
            name: `Analisi vendite e acquisti - ${vd.D.me?.nome || 'azienda'}.xlsx`.replace(/[\\/:*?"<>|]+/g, '-'),
            bytes,
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            info: `${sheets.length} fogli: ${sheets.map(x => x.name.toLowerCase()).join(', ')}`,
          },
        ],
        { title: 'Analisi pronta', note: 'Gli importi sono imponibili al netto delle note di credito. Il file resta sul tuo dispositivo.' },
      );
    });
  }

  Object.assign(vd, { excel });
}
