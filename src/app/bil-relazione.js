import { Brand } from './00-avvio.js';
import { BilAnalisi } from './13-analisi-di-bilancio-il.js';
/* Analisi di bilancio: relazione */
/* ---------------- relazione (blocchi per PDF e Word) e foglio Excel ---------------- */
export const AnReport = (() => {
  const { fin, eur, pct, fmt1 } = BilAnalisi.util;
  const n0 = v => (fin(v) ? Math.round(v).toLocaleString('it-IT') : '—');
  const pc = (v, d = 1) => (fin(v) ? pct(v, d) : '—');
  const x1 = v => (fin(v) ? fmt1(v) : '—');
  const xv = v => (fin(v) ? fmt1(v) + '×' : '—');
  const gg = v => (fin(v) ? Math.round(v) + ' gg' : '—');
  function blocks(r, D) {
    const Rs = r.Rs,
      R = Rs[Rs.length - 1],
      I = r.Is[r.Is.length - 1],
      ys = Rs.map(x => String(x.year)),
      n = Rs.length;
    const W = (first = 0.42) => [first, ...Array(n).fill((1 - first) / n)];
    const al = ['l', ...Array(n).fill('r')];
    const b = [];
    b.push({
      kv: [
        ['Azienda', D.company || '—'],
        ['Bilancio', [D.formLabel, D.consolidato ? 'consolidato' : ''].filter(Boolean).join(' ')],
        ['Esercizi analizzati', ys.join(', ')],
        r.ateco ? ['ATECO', String(r.ateco)] : null,
        ['Fonti', D.sources.map(s => s.name).join(', ')],
        ['Affidabilità', `${r.aff.score}/100 (${r.aff.livello})`],
      ].filter(Boolean),
    });
    b.push({ h: 'Sintesi' });
    b.push({
      table: {
        head: ['', ...ys],
        rows: [
          ['Ricavi', ...Rs.map(x => n0(x.ricavi))],
          ['EBITDA', ...Rs.map(x => n0(x.ebitda))],
          ['Margine EBITDA', ...r.Is.map(i => pc(i.redditivita.ebitdaMargin))],
          ['Utile netto', ...Rs.map(x => n0(x.utile))],
          ['Patrimonio netto', ...Rs.map(x => n0(x.pn))],
          ['Posizione finanziaria netta', ...Rs.map(x => n0(x.debFin - x.cash))],
        ],
        widths: W(),
        align: al,
      },
    });
    b.push({
      box: `Punteggio ${Math.round(r.score.totale)}/100 (${r.score.rating})${r.sint.valore != null ? ` · valore stimato dell’azienda: ${eur(r.sint.valore)}` : ''}`,
      tone: r.score.totale >= 65 ? 'ok' : r.score.totale >= 50 ? 'warn' : 'bad',
    });
    r.fat.sintesi.forEach(t => b.push({ p: t }));
    if (r.ctl.badge !== 'ok') b.push({ box: r.ctl.sintesi, tone: r.ctl.badge === 'errore' ? 'bad' : 'warn' });
    b.push({ h: 'Stato patrimoniale riclassificato (criterio finanziario)' });
    const F = r.fin;
    b.push({
      table: {
        head: ['', ...ys],
        rows: [
          ['Liquidità immediate', 'liqImm'],
          ['Liquidità differite', 'liqDiff'],
          ['Disponibilità (magazzino)', 'disp'],
          ['Attivo corrente', 'attCorr'],
          ['Attivo immobilizzato', 'attImm'],
          ['Totale impieghi', 'totale'],
          ['Passività correnti', 'passCorr'],
          ['Passività consolidate', 'passCons'],
          ['Patrimonio netto', 'pn'],
          ['Totale fonti', 'totaleFonti'],
          ['Margine di tesoreria', 'margineTesoreria'],
          ['Capitale circolante netto', 'ccn'],
          ['Margine di struttura primario', 'margineStruttura1'],
          ['Margine di struttura secondario', 'margineStruttura2'],
        ].map(([l, k]) => [l, ...F.map(f => n0(f[k]))]),
        widths: W(),
        align: al,
      },
    });
    b.push({ h: 'Stato patrimoniale funzionale' });
    b.push({
      table: {
        head: ['', ...ys],
        rows: [
          ['Capitale circolante netto operativo', f => f.ccno],
          ['Attivo fisso netto operativo', f => f.afno],
          ['Capitale investito netto operativo', f => f.cino],
          ['Attività non operative', f => f.surplus],
          ['Totale impieghi', f => f.impieghi],
          ['Posizione finanziaria netta', f => f.pfn],
          ['Patrimonio netto', f => f.pn],
          ['Totale fonti', f => f.fonti],
        ].map(([l, fn]) => [l, ...r.fun.map(f => n0(fn(f)))]),
        widths: W(),
        align: al,
      },
    });
    b.push({ h: 'Conto economico a valore aggiunto' });
    b.push({
      table: {
        head: ['', ...ys],
        rows: [
          ['Valore della produzione', 'vdp'],
          ['Consumi di materie', 'consumi'],
          ['Servizi e godimento beni di terzi', 'servizi'],
          ['Oneri diversi di gestione', 'oneriDiversi'],
          ['Valore aggiunto', 'valoreAggiunto'],
          ['Costo del personale', 'personale'],
          ['EBITDA (MOL)', 'mol'],
          ['Ammortamenti e svalutazioni', 'ammSval'],
          ['Accantonamenti', 'accantonamenti'],
          ['EBIT', 'ebit'],
          ['Gestione finanziaria', 'gestFin'],
          ['Rettifiche', 'rettifiche'],
          ['Risultato prima delle imposte', 'ante'],
          ['Imposte', 'imposte'],
          ['Utile (perdita)', 'utile'],
        ].map(([l, k]) => [l, ...r.va.map(v => n0(v[k]))]),
        widths: W(),
        align: al,
      },
    });
    b.push({ h: 'Indici' });
    const ind = [
      ['ROE', 'redditivita', 'roe', pc],
      ['ROI', 'redditivita', 'roi', pc],
      ['ROS', 'redditivita', 'ros', pc],
      ['Margine EBITDA', 'redditivita', 'ebitdaMargin', pc],
      ['Rotazione dell’attivo', 'redditivita', 'rotazioneAttivo', xv],
      ['Current ratio', 'liquidita', 'current', xv],
      ['Quick ratio', 'liquidita', 'quick', xv],
      ['Debiti finanziari / patrimonio', 'solidita', 'debtEquity', xv],
      ['Patrimonio / attivo', 'solidita', 'equityRatio', pc],
      ['Copertura interessi', 'solidita', 'icr', xv],
      ['PFN / EBITDA', 'solidita', 'pfnEbitda', xv],
      ['Copertura immobilizzazioni', 'solidita', 'coperturaImm', xv],
      ['Giorni di incasso (DSO)', 'rotazione', 'dso', gg],
      ['Giorni di pagamento (DPO)', 'rotazione', 'dpo', gg],
      ['Giorni di scorta (DIO)', 'rotazione', 'dio', gg],
      ['Ciclo di cassa', 'rotazione', 'ccc', gg],
    ];
    b.push({ table: { head: ['', ...ys], rows: ind.map(([l, g, k, f]) => [l, ...r.Is.map(i => f(i[g][k]))]), widths: W(), align: al } });
    if (r.CF.length) {
      b.push({ h: 'Rendiconto finanziario (metodo indiretto)' });
      const cy = r.CF.map(c => String(c.year)),
        m = r.CF.length;
      b.push({
        table: {
          head: ['', ...cy],
          rows: [
            ['Flusso prima delle variazioni del circolante', c => c.op.primaCcn],
            ['Variazioni del circolante', c => c.op.ccn],
            ['A) Gestione operativa', c => c.op.totale],
            ['B) Investimenti', c => c.inv.totale],
            ['C) Finanziamenti', c => c.fi.totale],
            ['Variazione delle disponibilità', c => c.delta],
            ['Flusso di cassa libero operativo', c => c.fcff],
          ].map(([l, fn]) => [l, ...r.CF.map(c => n0(fn(c)))]),
          widths: [0.5, ...Array(m).fill(0.5 / m)],
          align: ['l', ...Array(m).fill('r')],
        },
      });
    }
    const fx = (list, onlyWeight) =>
      list.forEach(x => b.push({ p: `• ${x.label} — ${onlyWeight ? '' : x.segno > 0 ? 'in positivo, ' : 'in negativo, '}pesa ${x.livello}. ${x.testo}` }));
    b.push({ h: 'Diagnosi' });
    if (r.fat.risultato?.length) {
      b.push({ h2: `Che cosa ha cambiato il risultato (${r.fat.y0} → ${r.fat.y1})` });
      fx(r.fat.risultato);
    }
    if (r.fat.cassa?.length) {
      b.push({ h2: `Da dove arriva e dove va la cassa (${r.fat.y1})` });
      fx(r.fat.cassa);
    }
    if (r.fat.costi?.length) {
      b.push({ h2: `Su cosa si spendono i ricavi (${r.fat.y1})` });
      fx(r.fat.costi, true);
      b.push({ p: r.fat.esito });
    }
    b.push({ p: 'Ogni attività ha le sue regole: la diagnosi confronta l’azienda con sé stessa, non con valori ideali.', muted: true });
    b.push({ h: 'Controlli sui dati' });
    b.push({ p: `${r.ctl.score}/100 — ${r.ctl.sintesi}` });
    const iss = r.ctl.issues;
    if (iss.length)
      b.push({ table: { head: ['Anno', 'Controllo', 'Dettaglio'], rows: iss.map(i => [String(i.year), i.label, i.nota]), widths: [0.08, 0.37, 0.55] } });
    b.push({
      p: 'Analisi elaborata con file360 sulla base dei bilanci indicati. Valori indicativi: non sostituiscono una perizia né il giudizio di un professionista.',
      muted: true,
    });
    return {
      title: `Analisi di bilancio — ${D.company || ''}`.trim(),
      subtitle: `Esercizi ${ys.join(', ')} · ${new Date().toLocaleDateString('it-IT')}`,
      blocks: b,
      label: 'Analisi di bilancio',
    };
  }

  function sheets(r, D) {
    const B = Brand.C,
      FONT = 'Instrument Sans';
    const S = (v, o = {}) => ({ t: 's', v: v ?? '', font: FONT, ...o });
    const Nn = (v, fmt = '#,##0;[Red]-#,##0', o = {}) => (fin(v) ? { t: 'n', v: Math.round(v * 100) / 100, fmt, font: FONT, ...o } : S(''));
    const P = v => Nn(v, '0.0%;[Red]-0.0%'),
      X = v => Nn(v, '0.00;[Red]-0.00');
    const H = v => S(v, { bold: true, fill: B.ink, color: '#FFFFFF', align: 'right' });
    const H0 = v => S(v, { bold: true, fill: B.ink, color: '#FFFFFF' });
    const sec = t => [S(t, { bold: true, color: B.accent2, size: 12 })];
    const ys = r.Rs.map(x => String(x.year));
    const head = (title, sub) => [[S(title, { bold: true, size: 15 })], [S(sub, { size: 9.5, color: B.muted })], []];
    const sheet = (name, rows, widths) => ({ name, rows, widths: widths || [52, ...ys.map(() => 16), 16, 16], freeze: 0, tabColor: B.accent });
    const sub = `${D.company || ''} · esercizi ${ys.join(', ')} · creato con file360`;
    const tbl = (rowsDef, fmt = Nn, src = r.Rs) => [
      [H0(''), ...ys.map(H)],
      ...rowsDef.map(([l, fn, bold]) => [
        S(l, { bold: !!bold }),
        ...src.map(x => {
          const c = fmt(fn(x));
          if (bold) c.bold = true;
          return c;
        }),
      ]),
    ];
    const out = [];
    // Sintesi
    out.push(
      sheet('Sintesi', [
        ...head('Analisi di bilancio', sub),
        ...tbl([
          ['Ricavi', x => x.ricavi],
          ['Valore della produzione', x => x.vdp],
          ['EBITDA', x => x.ebitda, 1],
          ['EBIT', x => x.ebit],
          ['Utile (perdita)', x => x.utile, 1],
          ['Patrimonio netto', x => x.pn],
          ['Debiti finanziari', x => x.debFin],
          ['Disponibilità liquide', x => x.cash],
          ['Posizione finanziaria netta', x => x.debFin - x.cash, 1],
          ['Totale attivo', x => x.totAttivo],
        ]),
        [],
        [S('Punteggio', { bold: true }), Nn(r.score.totale, '0'), S(r.score.rating)],
        [S('Valore stimato dell’azienda', { bold: true }), Nn(r.sint.valore)],
        [S('Affidabilità', { bold: true }), Nn(r.aff.score, '0'), S(r.aff.livello)],
      ]),
    );
    // Riclassificati
    const F = r.fin,
      Fz = r.fun,
      V = r.va;
    out.push(
      sheet('Riclassificati', [
        ...head('Riclassificazioni', sub),
        sec('Stato patrimoniale finanziario'),
        ...tbl(
          [
            ['Liquidità immediate', (_, i) => F[i].liqImm],
            ['Liquidità differite', (_, i) => F[i].liqDiff],
            ['Disponibilità', (_, i) => F[i].disp],
            ['Attivo corrente', (_, i) => F[i].attCorr, 1],
            ['Attivo immobilizzato', (_, i) => F[i].attImm, 1],
            ['Totale impieghi', (_, i) => F[i].totale, 1],
            ['Passività correnti', (_, i) => F[i].passCorr],
            ['Passività consolidate', (_, i) => F[i].passCons],
            ['Patrimonio netto', (_, i) => F[i].pn],
            ['Totale fonti', (_, i) => F[i].totaleFonti, 1],
            ['Margine di tesoreria', (_, i) => F[i].margineTesoreria],
            ['Capitale circolante netto', (_, i) => F[i].ccn],
            ['Margine di struttura primario', (_, i) => F[i].margineStruttura1],
            ['Margine di struttura secondario', (_, i) => F[i].margineStruttura2],
          ].map(([l, fn, b]) => [l, x => fn(x, r.Rs.indexOf(x)), b]),
        ),
        [],
        sec('Stato patrimoniale funzionale'),
        ...tbl(
          [
            ['Capitale circolante netto operativo', (_, i) => Fz[i].ccno],
            ['Attivo fisso netto operativo', (_, i) => Fz[i].afno],
            ['Capitale investito netto operativo', (_, i) => Fz[i].cino, 1],
            ['Attività non operative', (_, i) => Fz[i].surplus],
            ['Posizione finanziaria netta', (_, i) => Fz[i].pfn],
            ['Patrimonio netto', (_, i) => Fz[i].pn],
          ].map(([l, fn, b]) => [l, x => fn(x, r.Rs.indexOf(x)), b]),
        ),
        [],
        sec('Conto economico a valore aggiunto'),
        ...tbl(
          [
            ['Valore della produzione', 'vdp', 1],
            ['Consumi di materie', 'consumi'],
            ['Servizi e godimento beni di terzi', 'servizi'],
            ['Oneri diversi di gestione', 'oneriDiversi'],
            ['Valore aggiunto', 'valoreAggiunto', 1],
            ['Costo del personale', 'personale'],
            ['EBITDA (MOL)', 'mol', 1],
            ['Ammortamenti e svalutazioni', 'ammSval'],
            ['Accantonamenti', 'accantonamenti'],
            ['EBIT', 'ebit', 1],
            ['Gestione finanziaria', 'gestFin'],
            ['Rettifiche', 'rettifiche'],
            ['Risultato prima delle imposte', 'ante'],
            ['Imposte', 'imposte'],
            ['Utile (perdita)', 'utile', 1],
          ].map(([l, k, b]) => [l, x => V[r.Rs.indexOf(x)][k], b]),
        ),
      ]),
    );
    // Indici
    const I = r.Is;
    const ind = [
      ['ROE', 'redditivita', 'roe', P],
      ['ROI', 'redditivita', 'roi', P],
      ['ROS', 'redditivita', 'ros', P],
      ['Margine EBITDA', 'redditivita', 'ebitdaMargin', P],
      ['ROA', 'redditivita', 'roa', P],
      ['Rotazione dell’attivo', 'redditivita', 'rotazioneAttivo', X],
      ['Costo del debito', 'redditivita', 'rod', P],
      ['Current ratio', 'liquidita', 'current', X],
      ['Quick ratio', 'liquidita', 'quick', X],
      ['Cash ratio', 'liquidita', 'cash', X],
      ['Debiti finanziari / patrimonio', 'solidita', 'debtEquity', X],
      ['Patrimonio / attivo', 'solidita', 'equityRatio', P],
      ['Leva (attivo / patrimonio)', 'solidita', 'leva', X],
      ['Copertura interessi', 'solidita', 'icr', X],
      ['PFN / EBITDA', 'solidita', 'pfnEbitda', X],
      ['PFN / patrimonio', 'solidita', 'pfnPn', X],
      ['Copertura immobilizzazioni', 'solidita', 'coperturaImm', X],
      ['Oneri finanziari / ricavi', 'solidita', 'oneriFinSuRicavi', P],
      ['DSO (giorni)', 'rotazione', 'dso', v => Nn(v, '0')],
      ['DPO (giorni)', 'rotazione', 'dpo', v => Nn(v, '0')],
      ['DIO (giorni)', 'rotazione', 'dio', v => Nn(v, '0')],
      ['Ciclo di cassa (giorni)', 'rotazione', 'ccc', v => Nn(v, '0')],
    ];
    out.push(sheet('Indici', [...head('Indici', sub), [H0('Indice'), ...ys.map(H)], ...ind.map(([l, g, k, f]) => [S(l), ...I.map(i => f(i[g][k]))])]));
    // Flussi
    if (r.CF.length) {
      const cy = r.CF.map(c => String(c.year));
      const L = [
        ['Utile (perdita)', c => c.op.utile],
        ['Ammortamenti e svalutazioni immobilizzazioni', c => c.op.ammSval],
        ['Variazione TFR e fondi', c => c.op.fondiTfr],
        ['Flusso prima del circolante', c => c.op.primaCcn, 1],
        ['Crediti verso clienti', c => c.op.crediti],
        ['Altri crediti', c => c.op.altriCrediti],
        ['Rimanenze', c => c.op.rimanenze],
        ['Debiti verso fornitori', c => c.op.fornitori],
        ['Altri debiti operativi', c => c.op.altriDebiti],
        ['Ratei e risconti', c => c.op.ratei],
        ['A) Gestione operativa', c => c.op.totale, 1],
        ['Investimenti immateriali', c => c.inv.immateriali],
        ['Investimenti materiali', c => c.inv.materiali],
        ['Investimenti finanziari', c => c.inv.finanziarie],
        ['Attività finanziarie e altre', c => c.inv.attFin],
        ['B) Investimenti', c => c.inv.totale, 1],
        ['Debiti finanziari', c => c.fi.debitiFinanziari],
        ['Mezzi propri', c => c.fi.capitale],
        ['C) Finanziamenti', c => c.fi.totale, 1],
        ['Variazione disponibilità (A+B+C)', c => c.delta, 1],
        ['Variazione da stato patrimoniale', c => c.deltaReale],
        ['Flusso di cassa libero operativo', c => c.fcff, 1],
      ];
      out.push(
        sheet('Flussi di cassa', [
          ...head('Rendiconto finanziario (indiretto)', sub),
          [H0(''), ...cy.map(H)],
          ...L.map(([l, fn, b]) => [S(l, { bold: !!b }), ...r.CF.map(c => Nn(fn(c), undefined, { bold: !!b }))]),
        ]),
      );
    }
    // Diagnosi
    const dg = [...head('Diagnosi', sub), ...r.fat.sintesi.map(t => [S(t, { wrap: true })]), []];
    const fxr = (title, list, onlyWeight) => {
      if (!list?.length) return;
      dg.push(
        sec(title),
        [H0('Voce'), H0('Effetto'), H0('Peso'), H0('Che cosa significa')],
        ...list.map(x => [
          S(x.label, { wrap: true }),
          onlyWeight ? S('') : S(x.segno > 0 ? 'positivo' : 'negativo', { color: x.segno > 0 ? B.ok : '#D23B3B' }),
          S(x.livello),
          S(x.testo, { wrap: true }),
        ]),
        [],
      );
    };
    fxr(`Che cosa ha cambiato il risultato (${r.fat.y0} → ${r.fat.y1})`, r.fat.risultato);
    fxr(`Da dove arriva e dove va la cassa (${r.fat.y1})`, r.fat.cassa);
    fxr(`Su cosa si spendono i ricavi (${r.fat.y1})`, r.fat.costi, true);
    out.push(sheet('Diagnosi', dg, [44, 14, 14, 70]));
    // Dati
    const keys = [
      ['Immobilizzazioni immateriali', 'immImm'],
      ['Immobilizzazioni materiali', 'immMat'],
      ['Immobilizzazioni finanziarie', 'immFin'],
      ['Rimanenze', 'rimanenze'],
      ['Crediti verso clienti', 'crClienti'],
      ['Altri crediti', 'crAltriTot'],
      ['Attività finanziarie', 'attFin'],
      ['Disponibilità liquide', 'cash'],
      ['Ratei e risconti attivi', 'rateiAtt'],
      ['Totale attivo', 'totAttivo'],
      ['Patrimonio netto', 'pn'],
      ['Capitale sociale', 'capitale'],
      ['Fondi per rischi e oneri', 'fondi'],
      ['TFR', 'tfr'],
      ['Debiti finanziari', 'debFin'],
      ['di cui verso banche', 'debBanche'],
      ['Debiti verso soci', 'debSoci'],
      ['Debiti verso fornitori', 'debFornitori'],
      ['Altri debiti', 'debAltriOp'],
      ['Ratei e risconti passivi', 'rateiPass'],
      ['Totale passivo', 'totPassivo'],
      ['Ricavi', 'ricavi'],
      ['Altri ricavi', 'altriRicavi'],
      ['Valore della produzione', 'vdp'],
      ['Materie', 'materie'],
      ['Servizi', 'servizi'],
      ['Godimento beni di terzi', 'godimento'],
      ['Personale', 'personale'],
      ['Ammortamenti', 'amm'],
      ['Svalutazioni', d => d.svalImm + d.svalCrediti],
      ['Accantonamenti', 'accantonamenti'],
      ['Oneri diversi', 'oneriDiversi'],
      ['EBITDA', 'ebitda'],
      ['EBIT', 'ebit'],
      ['Proventi finanziari', 'provFin'],
      ['Oneri finanziari', 'oneriFin'],
      ['Imposte', 'imposte'],
      ['Utile', 'utile'],
      ['Dipendenti', 'dipendenti'],
    ];
    out.push(
      sheet('Dati', [
        ...head('Dati dell’analisi', sub + ' · con le eventuali correzioni'),
        ...tbl(keys.map(([l, k]) => [l, x => (typeof k === 'function' ? k(x) : x[k])])),
      ]),
    );
    return out;
  }
  return { blocks, sheets };
})();
