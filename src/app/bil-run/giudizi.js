import { eur, fmt1, gr, k, pc } from '../bil-run.js';
/* Analisi del bilancio: sintesi per la direzione (ceo) e controlli contabili (forensic) */
export function ceo(Rs, Is, ctx) {
  const R = Rs[Rs.length - 1],
    P = Rs[Rs.length - 2],
    I = Is[Is.length - 1],
    IP = Is[Is.length - 2];
  const B = { ebitda: ctx.sectorMargin, wacc: 0.1, de: 3, icr: 3, dso: 75, dpo: 60, dio: 60, pers: 0.3, growth: 0.04, capex: 0.04 };
  const rev = R.ricavi,
    items = [];
  const add = o => items.push(o);
  const dso = I.rotazione.dso,
    dio = I.rotazione.dio;
  if (dso != null && dso > B.dso && rev > 0) {
    const ex = dso - B.dso,
      cash = (ex / 365) * rev * 1.22;
    add({
      id: 'dso',
      cat: 'liquidita',
      sev: ex > 60 ? 'critica' : 'alta',
      titolo: 'I clienti pagano troppo tardi',
      diagnosi: `Giorni medi di incasso ${Math.round(dso)} contro un obiettivo di ${B.dso} (${Math.round(ex)} giorni in più).`,
      impatto: `Circa ${k(cash)} fermi nei crediti che potrebbero tornare in cassa entro sei mesi.`,
      valore: cash,
      valoreLabel: 'cassa recuperabile',
      azione:
        'Scadenze più brevi (60 giorni), solleciti automatici, sconto per pagamento anticipato; per i crediti più lenti valutare il factoring pro soluto.',
      kpi: `Giorni di incasso da ${Math.round(dso)} a ${B.dso}`,
      mesi: 6,
      delta: cash * 0.7,
    });
  }
  if (dio != null && dio > B.dio && rev > 0) {
    const ex = dio - B.dio,
      val = (ex / 365) * (R.consumi > 0 ? R.consumi : rev * 0.6);
    add({
      id: 'dio',
      cat: 'liquidita',
      sev: ex > 30 ? 'alta' : 'media',
      titolo: 'Magazzino sovradimensionato',
      diagnosi: `Giorni di scorta ${Math.round(dio)} contro un obiettivo di ${B.dio}.`,
      impatto: `Circa ${k(val)} immobilizzati in scorte: meno rischio di obsolescenza e più cassa riducendole.`,
      valore: val,
      valoreLabel: 'scorte da liberare',
      azione: 'Analisi ABC del magazzino, smaltimento degli articoli a lenta rotazione, consegne più frequenti dai fornitori principali.',
      kpi: `Giorni di scorta da ${Math.round(dio)} a ${B.dio}`,
      mesi: 9,
      delta: val * 0.5,
    });
  }
  if (R.personale > 0 && rev > 0) {
    const r = R.personale / rev;
    if (r > B.pers * 1.1) {
      const ex = (r - B.pers) * rev;
      const fte = R.dipendenti ? ex / (R.personale / R.dipendenti) : null;
      add({
        id: 'pers',
        cat: 'redditivita',
        sev: r > B.pers * 1.5 ? 'alta' : 'media',
        titolo: 'Costo del personale alto rispetto ai ricavi',
        diagnosi: `Il personale costa il ${pc(r)} dei ricavi contro un riferimento del ${pc(B.pers, 0)}. Eccesso annuo stimato ${k(ex)}${fte ? ` (circa ${Math.round(fte)} addetti equivalenti)` : ''}.`,
        impatto: `Riorganizzando si possono recuperare circa ${k(ex)} l’anno di margine.`,
        valore: ex,
        valoreLabel: 'risparmio annuo potenziale',
        azione: 'Mappare produttività per reparto, non sostituire le uscite nei ruoli non strategici, esternalizzare le attività non centrali.',
        kpi: `Personale su ricavi da ${pc(r)} a ${pc(B.pers, 0)}`,
        mesi: 12,
        delta: ex * 6,
      });
    }
  }
  const m = I.redditivita.ebitdaMargin;
  if (m != null && rev > 0 && m < B.ebitda && B.ebitda - m >= 0.02) {
    const d = B.ebitda - m,
      ex = d * rev;
    add({
      id: 'margine',
      cat: 'redditivita',
      sev: d > 0.05 ? 'critica' : 'alta',
      titolo: 'Margine EBITDA sotto il settore',
      diagnosi: `Margine EBITDA ${pc(m)} contro il ${pc(B.ebitda, 0)} di riferimento: ${fmt1(d * 100)} punti in meno.`,
      impatto: `Allinearsi vale circa ${k(ex)} di EBITDA in più all’anno (circa ${k(ex * 6)} di valore d’impresa a 6 volte l’EBITDA).`,
      valore: ex,
      valoreLabel: 'EBITDA potenziale annuo',
      azione:
        'Rinegoziare con i fornitori principali, rivedere i prezzi puntando sui prodotti a margine più alto, tenere sotto controllo il margine per prodotto e cliente.',
      kpi: `Margine EBITDA da ${pc(m)} a ${pc(B.ebitda, 0)}`,
      mesi: 18,
      delta: ex * 6,
    });
  }
  const de = I.solidita.pfnEbitda;
  if (de != null && de > B.de) {
    const ex = (de - B.de) * R.ebitda,
      int = ex * 0.06;
    add({
      id: 'leva',
      cat: 'struttura',
      sev: de > 5 ? 'critica' : 'alta',
      titolo: 'Debito troppo alto rispetto alla redditività',
      diagnosi: `Debito finanziario netto pari a ${fmt1(de)} volte l’EBITDA, contro una soglia prudente di ${B.de}.`,
      impatto: `Debito in eccesso circa ${k(ex)}: ridurlo farebbe risparmiare circa ${k(int)} l’anno di interessi.`,
      valore: int,
      valoreLabel: 'interessi evitabili l’anno',
      azione:
        'Piano di riduzione del debito in 24 mesi: sospendere i dividendi, cedere beni non strategici, rinegoziare scadenze; con garanzia pubblica (Fondo di garanzia, SACE) il costo scende.',
      kpi: `PFN / EBITDA da ${fmt1(de)} a ${B.de}`,
      mesi: 24,
      delta: int * 8,
    });
  }
  const icr = I.solidita.icr;
  if (icr != null && icr < B.icr) {
    const v = (R.debFin + R.debSoci) * 0.015;
    add({
      id: 'icr',
      cat: 'struttura',
      sev: icr < 1.5 ? 'critica' : 'alta',
      titolo: 'Interessi poco coperti dal reddito operativo',
      diagnosi: `L’EBIT copre ${fmt1(icr)} volte gli oneri finanziari (obiettivo oltre ${B.icr}): molto sensibile a un rialzo dei tassi.`,
      impatto: 'Rinegoziando lo spread (−1/−2 punti) si recupera fino all’1,5% del costo del debito.',
      valore: v,
      valoreLabel: 'minor costo del debito stimato',
      azione: 'Confronto con più banche, garanzia pubblica sui finanziamenti, consolidamento delle linee a breve in finanziamenti a medio termine.',
      kpi: `Copertura interessi da ${fmt1(icr)} a oltre ${B.icr}`,
      mesi: 6,
      delta: v * 5,
    });
  }
  const roe = I.redditivita.roe,
    wacc = ctx.wacc;
  if (wacc && roe != null && roe < wacc && R.pn > 0) {
    const v = (wacc - roe) * R.pn;
    add({
      id: 'roe',
      cat: 'redditivita',
      sev: 'alta',
      titolo: 'Il capitale rende meno del suo costo',
      diagnosi: `ROE ${pc(roe)} sotto il costo del capitale (${pc(wacc)}): ogni euro dei soci rende meno di quanto costa.`,
      impatto: `Valore distrutto stimato ${k(v)} l’anno.`,
      valore: v,
      valoreLabel: 'valore distrutto l’anno',
      azione: 'Concentrarsi sulle attività che rendono più del costo del capitale, rivedere o dismettere le altre; distribuire il capitale in eccesso.',
      kpi: `ROE da ${pc(roe)} a oltre ${pc(wacc)}`,
      mesi: 18,
      delta: v * 5,
    });
  }
  const g = P && P.ricavi > 0 ? (R.ricavi - P.ricavi) / P.ricavi : null;
  if (g != null && g < B.growth) {
    const miss = (B.growth - g) * rev;
    add({
      id: 'crescita',
      cat: 'crescita',
      sev: g < -0.05 ? 'alta' : g < 0 ? 'media' : 'bassa',
      titolo: 'Ricavi che crescono meno del mercato',
      diagnosi: `Ricavi ${g >= 0 ? '+' : ''}${pc(g)} rispetto all’anno precedente, contro un riferimento del ${pc(B.growth, 0)}.`,
      impatto: `Circa ${k(miss)} di ricavi in meno rispetto a una crescita in linea.`,
      valore: miss,
      valoreLabel: 'ricavi mancati',
      azione: 'Analisi commerciale (trattative, conversione, clienti persi), concentrazione sui clienti più redditizi, nuovi canali (digitale, export).',
      kpi: `Crescita da ${pc(g)} a ${pc(B.growth, 0)}`,
      mesi: 12,
      delta: miss * 0.12 * 6,
    });
  }
  const nwc = R.crClienti + R.rimanenze - R.debFornitori;
  if (rev > 0 && nwc / rev > 0.25) {
    const ex = (nwc / rev - 0.2) * rev;
    add({
      id: 'circolante',
      cat: 'efficienza',
      sev: 'media',
      titolo: 'Troppa cassa ferma nel circolante',
      diagnosi: `Crediti più scorte meno fornitori pari al ${pc(nwc / rev)} dei ricavi.`,
      impatto: `Scendere al 20% libererebbe circa ${k(ex)} di cassa.`,
      valore: ex,
      valoreLabel: 'cassa nel circolante',
      azione: 'Lavorare insieme su incassi, scorte e pagamenti con obiettivi mensili per area.',
      kpi: `Circolante su ricavi da ${pc(nwc / rev)} al 20%`,
      mesi: 9,
      delta: ex * 0.6,
    });
  }
  if (R.amm > 0 && rev > 0 && R.amm / rev < B.capex * 0.7) {
    const gap = (B.capex - R.amm / rev) * rev;
    add({
      id: 'investimenti',
      cat: 'crescita',
      sev: 'media',
      titolo: 'Investimenti sotto il fabbisogno di rinnovo',
      diagnosi: `Ammortamenti pari al ${pc(R.amm / rev)} dei ricavi contro un riferimento del ${pc(B.capex, 0)}.`,
      impatto: `Sotto-investimento di circa ${k(gap)} l’anno: rischio di impianti obsoleti nei prossimi 3–5 anni.`,
      valore: gap,
      valoreLabel: 'investimenti mancanti l’anno',
      azione: 'Piano degli investimenti triennale, sfruttando i crediti d’imposta (Transizione 4.0 / 5.0).',
      kpi: `Investimenti verso il ${pc(B.capex, 0)} dei ricavi`,
      mesi: 18,
      delta: -gap * 0.5,
    });
  }
  const cap = R.capitale;
  if (cap > 0 && R.pn < (cap * 2) / 3) {
    const t =
      R.pn <= 0
        ? [
            'critica',
            'Patrimonio netto negativo (art. 2447 c.c.)',
            'Ricapitalizzare con urgenza o sciogliere la società: le perdite hanno azzerato il capitale.',
          ]
        : R.pn < cap / 3
          ? [
              'critica',
              'Capitale ridotto di oltre due terzi dalle perdite',
              'Obbligo di legge: ricostituire o ridurre il capitale, o trasformare la società; assemblea senza indugio.',
            ]
          : ['alta', 'Perdite oltre un terzo del capitale (art. 2446 c.c.)', 'Convocare l’assemblea per gli opportuni provvedimenti.'];
    add({
      id: 'capitale',
      cat: 'struttura',
      sev: t[0],
      titolo: t[1],
      diagnosi: `Patrimonio netto ${eur(R.pn)} a fronte di un capitale sociale di ${eur(cap)}.`,
      impatto: 'Oltre all’aspetto legale, pesa sul merito di credito e sul valore.',
      valore: Math.max(0, cap - R.pn),
      valoreLabel: 'ricapitalizzazione indicativa',
      azione: t[2],
      kpi: 'Ripristino del capitale',
      mesi: 1,
      delta: 0,
    });
  }
  if (IP && m != null && IP.redditivita.ebitdaMargin != null) {
    const drop = (IP.redditivita.ebitdaMargin - m) * 100;
    if (drop >= 2) {
      const lost = (drop / 100) * rev;
      add({
        id: 'contrazione',
        cat: 'redditivita',
        sev: drop >= 4 ? 'alta' : 'media',
        titolo: 'Margine EBITDA in calo',
        diagnosi: `Margine EBITDA dal ${pc(IP.redditivita.ebitdaMargin)} al ${pc(m)}: ${fmt1(drop)} punti in meno.`,
        impatto: `A parità di ricavi, circa ${k(lost)} di EBITDA in meno dell’anno prima.`,
        valore: lost,
        valoreLabel: 'EBITDA perso',
        azione: 'Analizzare prezzi, costo del venduto e costi fissi che crescono più dei ricavi.',
        kpi: `Margine EBITDA di nuovo al ${pc(IP.redditivita.ebitdaMargin)}`,
        mesi: 9,
        delta: lost * 6,
      });
    }
  }
  const ord = { critica: 0, alta: 1, media: 2, bassa: 3 };
  items.sort((a, b) => ord[a.sev] - ord[b.sev] || Math.abs(b.delta) - Math.abs(a.delta));
  const top = items.slice(0, 5);
  const ev = ctx.ev || 0,
    uplift = top.reduce((s, i) => s + Math.max(0, i.delta), 0);
  return {
    azioni: top,
    tutte: items.length,
    ev,
    evObiettivo: ev + uplift,
    uplift,
    cassa: items.filter(i => i.cat === 'liquidita' || i.cat === 'efficienza').reduce((s, i) => s + i.valore, 0),
    conto: items.filter(i => i.cat === 'redditivita' || i.cat === 'struttura').reduce((s, i) => s + i.valore, 0),
    bench: B,
  };
}

/* ---------- verifiche forensi tra un esercizio e il precedente (DeltaFinance forensic_audit) ---------- */
export function forensic(Rs, Is, CF) {
  const flags = [];
  const add = (sev, cat, year, titolo, oss, rac, code) => flags.push({ sev, cat, year, titolo, oss, rac, code });
  for (let i = 1; i < Rs.length; i++) {
    const P = Rs[i - 1],
      R = Rs[i],
      y = R.year;
    const rv = gr(R.vdp, P.vdp);
    const cP = P.crClienti || P.crEntro,
      cR = R.crClienti || R.crEntro;
    if (cP > 0 && P.vdp > 0) {
      const g = gr(cR, cP),
        gap = g - rv;
      if (gap >= 0.15)
        add(
          gap > 0.3 ? 'alta' : 'media',
          'ricavi',
          y,
          'Crediti verso clienti in crescita molto più dei ricavi',
          `Crediti +${pc(g)} contro ricavi ${rv >= 0 ? '+' : ''}${pc(rv)}: ${fmt1(gap * 100)} punti di scarto. Possibili ricavi anticipati, crediti di qualità in peggioramento o dilazioni concesse.`,
          'Verificare l’anzianità dei crediti, la quota scaduta, le condizioni di pagamento; chiedere conferma ai principali clienti.',
          'REV_01',
        );
    }
    if (P.rimanenze > 0 && P.vdp > 0) {
      const g = gr(R.rimanenze, P.rimanenze),
        gap = g - rv;
      if (gap >= 0.2)
        add(
          gap > 0.4 ? 'alta' : 'media',
          'circolante',
          y,
          'Magazzino in crescita sproporzionata',
          `Rimanenze +${pc(g)} contro ricavi ${rv >= 0 ? '+' : ''}${pc(rv)}. Possibili costi capitalizzati nel magazzino (che alzano l’EBITDA) o scorte lente non svalutate.`,
          'Verificare i criteri di valutazione e svalutazione del magazzino e l’anzianità degli articoli; inventario fisico indipendente.',
          'WC_01',
        );
    }
    if (P.debFornitori > 0) {
      const g = gr(R.debFornitori, P.debFornitori);
      if (g >= 0.4)
        add(
          'media',
          'circolante',
          y,
          'Fornitori pagati molto più tardi',
          `Debiti verso fornitori +${pc(g)}: possibile tensione di liquidità o cambio nella politica di pagamento.`,
          'Verificare i giorni di pagamento effettivi, eventuali insoluti, fidi revocati.',
          'WC_02',
        );
    }
    if (P.ammSval > 0 && P.totImm > 0) {
      const ga = gr(R.ammSval, P.ammSval),
        gi = gr(R.totImm, P.totImm);
      if (ga < -0.15 && gi > -0.05)
        add(
          'alta',
          'costi',
          y,
          'Ammortamenti in calo senza dismissioni',
          `Ammortamenti ${pc(ga)} con immobilizzazioni ${gi >= 0 ? '+' : ''}${pc(gi)}: un allungamento delle vite utili alza l’EBIT di circa ${eur(Math.abs(R.ammSval - P.ammSval))}.`,
          'Verificare in nota integrativa eventuali cambi dei criteri di ammortamento.',
          'COST_01',
        );
    }
    const cfo = CF[i - 1]?.riportato?.cfo ?? CF[i - 1]?.op?.totale;
    if (cfo != null && R.utile > 0) {
      const r = cfo / R.utile;
      if (r < 0.7)
        add(
          r < 0.3 ? 'alta' : 'media',
          'flussi',
          y,
          'Cassa operativa molto inferiore all’utile',
          `Flusso operativo ${eur(cfo)} contro un utile di ${eur(R.utile)} (${Math.round(r * 100)}%): utili di bassa qualità, poca cassa dietro il risultato contabile.`,
          'Analizzare le variazioni del circolante e le componenti non monetarie dell’utile.',
          'CF_01',
        );
    }
    if (P.pn > 0) {
      const un = R.pn - P.pn - R.utile,
        q = Math.abs(un) / Math.max(Math.abs(P.pn), 1);
      if (q >= 0.05)
        add(
          q < 0.15 ? 'media' : 'alta',
          'governance',
          y,
          'Variazione del patrimonio netto non spiegata dall’utile',
          `Variazione del patrimonio ${eur(R.pn - P.pn)} contro un utile di ${eur(R.utile)}: ${eur(un)} da spiegare (dividendi, aumenti di capitale, riserve, correzioni di errori).`,
          'Riconciliare con il prospetto delle variazioni del patrimonio netto e i verbali di assemblea.',
          'GOV_01',
        );
    }
    if (R.ante > 0) {
      const t = R.imposte / R.ante;
      if (t < 0.18)
        add(
          t >= 0.1 ? 'bassa' : 'media',
          'fisco',
          y,
          'Carico fiscale sotto la media',
          `Imposte al ${pc(t)} dell’utile ante imposte (IRES più IRAP circa 27%). Possibili crediti d’imposta, perdite pregresse, agevolazioni.`,
          'Verificare in nota integrativa la natura della differenza e se è ripetibile.',
          'TAX_01',
        );
    }
    if (P.vdp > 0 && rv < -0.05)
      add(
        rv < -0.15 ? 'alta' : 'media',
        'ricavi',
        y,
        'Ricavi in calo significativo',
        `Valore della produzione ${pc(rv)} (da ${eur(P.vdp)} a ${eur(R.vdp)}).`,
        'Capire se il calo dipende da clienti persi, prezzi, ciclo del settore o fatti una tantum.',
        'REV_02',
      );
    if (P.immImm > 0) {
      const g = gr(R.immImm, P.immImm);
      if (g >= 0.3)
        add(
          g < 0.6 ? 'bassa' : 'media',
          'patrimonio',
          y,
          'Immobilizzazioni immateriali in forte crescita',
          `Immateriali +${pc(g)}: possibile capitalizzazione di costi (sviluppo, software, pubblicità) che rinvia costi agli anni futuri.`,
          'Verificare le voci capitalizzate e la coerenza con l’OIC 24.',
          'BS_01',
        );
    }
    if (P.debBancheEntro > 0) {
      const g = gr(R.debBancheEntro, P.debBancheEntro);
      if (g >= 0.5)
        add(
          g < 1 ? 'media' : 'alta',
          'patrimonio',
          y,
          'Debito bancario che si sposta sul breve termine',
          `Debiti verso banche entro l’anno +${pc(g)}: le banche accorciano le linee o l’azienda copre bisogni strutturali con il breve.`,
          'Verificare scadenze, rinnovi e utilizzo delle linee.',
          'BS_02',
        );
    }
    if (P.cash > 1000) {
      const g = gr(R.cash, P.cash);
      if (g <= -0.5)
        add(
          'alta',
          'flussi',
          y,
          'Liquidità in forte calo',
          `Disponibilità liquide ${pc(g)} (da ${eur(P.cash)} a ${eur(R.cash)}).`,
          'Riconciliare con il rendiconto finanziario e individuare le uscite straordinarie.',
          'CF_02',
        );
    }
    const fp = P.fondi;
    if (fp > 0) {
      const g = gr(R.fondi, fp);
      if (g >= 0.5)
        add(
          'bassa',
          'patrimonio',
          y,
          'Fondi rischi in forte crescita',
          `Fondi per rischi e oneri +${pc(g)}: possibili contenziosi o rischi emergenti.`,
          'Leggere la nota integrativa sui rischi e sui contenziosi.',
          'BS_03',
        );
    }
    if (R.debControllanti > 0 && R.vdp > 0) {
      const q = R.debControllanti / R.vdp;
      if (q >= 0.05)
        add(
          q < 0.15 ? 'media' : 'alta',
          'governance',
          y,
          'Posizioni rilevanti verso il gruppo',
          `Debiti verso controllanti pari al ${pc(q)} dei ricavi (${eur(R.debControllanti)}).`,
          'Esaminare le operazioni con parti correlate e le loro condizioni.',
          'GOV_02',
        );
    }
    if (P.crOltre > 0) {
      const g = gr(R.crOltre, P.crOltre);
      if (g >= 0.4)
        add(
          'bassa',
          'patrimonio',
          y,
          'Crediti oltre l’anno in crescita',
          `Crediti esigibili oltre l’esercizio +${pc(g)}: partite sospese o dilazioni atipiche.`,
          'Verificare natura e recuperabilità.',
          'BS_04',
        );
    }
    const mP = Is[i - 1].redditivita.ebitdaMargin,
      mR = Is[i].redditivita.ebitdaMargin;
    if (mP != null && mR != null) {
      const sw = Math.abs(mR - mP) * 100;
      if (sw >= 5)
        add(
          sw < 8 ? 'media' : 'alta',
          'costi',
          y,
          'Margine EBITDA molto variabile',
          `Margine EBITDA dal ${pc(mP)} al ${pc(mR)} (${fmt1(sw)} punti): oscillazione difficilmente spiegabile con la sola attività.`,
          'Individuare eventi una tantum e calcolare l’EBITDA normalizzato.',
          'COST_02',
        );
    }
  }
  const ord = { critica: 0, alta: 1, media: 2, bassa: 3 };
  flags.sort((a, b) => ord[a.sev] - ord[b.sev] || b.year - a.year);
  const pen = flags.reduce((s, f) => s + ({ critica: 30, alta: 20, media: 10, bassa: 4 }[f.sev] || 0), 0);
  const integ = Math.max(0, 100 - pen);
  // segnali positivi
  const I = Is[Is.length - 1],
    IP = Is[Is.length - 2],
    R = Rs[Rs.length - 1],
    P = Rs[Rs.length - 2],
    green = [];
  const g = (t, o) => green.push({ t, o });
  if (I.solidita.icr != null && I.solidita.icr >= 4) g('Ottima copertura degli interessi', `L’EBIT copre ${fmt1(I.solidita.icr)} volte gli oneri finanziari.`);
  if (I.solidita.debtAssets != null && I.solidita.debtAssets < 0.4 && I.solidita.debtAssets >= 0)
    g('Basso indebitamento finanziario', `Debiti finanziari pari al ${pc(I.solidita.debtAssets, 0)} dell’attivo.`);
  if (I.liquidita.current != null && I.liquidita.current >= 1.5)
    g('Liquidità solida', `Attività correnti ${fmt1(I.liquidita.current)} volte le passività correnti.`);
  if (I.redditivita.roe != null && I.redditivita.roe >= 0.12) g('Rendimento del capitale elevato', `ROE ${pc(I.redditivita.roe)}.`);
  if (IP) {
    if (I.redditivita.ebitdaMargin != null && IP.redditivita.ebitdaMargin != null && I.redditivita.ebitdaMargin > IP.redditivita.ebitdaMargin + 0.005)
      g('Margini in miglioramento', `Margine EBITDA dal ${pc(IP.redditivita.ebitdaMargin)} al ${pc(I.redditivita.ebitdaMargin)}.`);
    if (P.ricavi > 0 && R.ricavi > P.ricavi * 1.02) g('Ricavi in crescita', `Ricavi +${pc(R.ricavi / P.ricavi - 1)} sull’anno precedente.`);
    if (R.pn > P.pn && P.pn > 0) g('Patrimonio in rafforzamento', 'Il patrimonio netto è cresciuto rispetto all’anno precedente.');
  }
  const cfo = CF.length ? (CF[CF.length - 1].riportato?.cfo ?? CF[CF.length - 1].op.totale) : null;
  if (cfo != null && R.utile > 0 && cfo > R.utile) g('Utili di qualità', 'La cassa operativa supera l’utile contabile: risultati sostenuti da flussi reali.');
  const label =
    integ >= 85 ? 'Bilancio coerente' : integ >= 65 ? 'Approfondimenti consigliati' : integ >= 40 ? 'Anomalie rilevanti' : 'Profilo ad alto rischio';
  const verdetto =
    integ >= 85
      ? 'Nessuna anomalia significativa nel confronto tra gli esercizi.'
      : integ >= 65
        ? 'Alcuni scostamenti meritano una verifica sui documenti (nota integrativa, allegati).'
        : integ >= 40
          ? 'Più segnali divergenti rispetto alla prassi: approfondire con accesso ai documenti di dettaglio.'
          : 'Numerose anomalie: serve una revisione indipendente prima di qualsiasi operazione straordinaria.';
  return { flags, green, integrita: integ, label, verdetto, anni: Rs.length };
}
