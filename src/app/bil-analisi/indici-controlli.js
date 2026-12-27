import { clamp } from '../avvio.js';
import { LABEL, N, div, fin, finanziario, funzionale, z } from '../bil-analisi.js';
/* Analisi di bilancio: indici, rendiconto finanziario, rischio, salute finanziaria, controlli e confronto tra letture */
/* ================= 6. indici (DeltaFinance financial_indices + nwc) ================= */
const IVA = 1.22;

export function indici(R, P, opts = {}) {
  const iva = opts.iva === false ? 1 : IVA;
  const F = finanziario(R);
  const guard = (num, den, scale) => {
    if (!fin(den) || den === 0) return null;
    const floor = Math.max(1000, 0.005 * (scale || 0));
    return Math.abs(den) < floor ? null : num / den;
  };
  const fz = funzionale(R);
  const cin = fz.cino > 0 ? fz.cino : R.totImm + R.crClienti + R.rimanenze - R.debFornitori;
  const avg = (a, b) => (P && fin(b) ? (a + b) / 2 : a);
  const debtAvg = avg(R.debFin + R.debSoci, P ? P.debFin + P.debSoci : null);
  const acquisti = R.materie + R.servizi + R.godimento;
  const ros = div(R.ebit, R.ricavi),
    ebm = div(R.ebitda, R.ricavi);
  const out = {
    year: R.year,
    redditivita: {
      roe: guard(R.utile, R.pn, R.totAttivo),
      roi: guard(R.ebit, cin, R.totAttivo),
      ros,
      ebitdaMargin: ebm,
      roa: div(R.ebit, R.totAttivo),
      rotazioneAttivo: div(R.ricavi, R.totAttivo),
      vaSuVdp: div(R.valoreAggiunto, R.vdp),
      utileSuRicavi: div(R.utile, R.ricavi),
      rod: debtAvg > 1000 ? R.oneriFin / debtAvg : null,
    },
    liquidita: {
      current: div(F.attCorr, F.passCorr),
      quick: div(F.liqImm + F.liqDiff, F.passCorr),
      cash: div(F.liqImm, F.passCorr),
      ccn: F.ccn,
      margineTesoreria: F.margineTesoreria,
    },
    solidita: {
      debtEquity: R.pn > 0 ? guard(R.debFin, R.pn, R.totAttivo) : null,
      debtAssets: div(R.debFin, R.totAttivo),
      equityRatio: div(R.pn, R.totAttivo),
      icr: R.oneriFin > 0 ? R.ebit / R.oneriFin : null,
      pfnEbitda: R.ebitda > 0 ? (R.debFin - R.cash) / R.ebitda : null,
      leva: R.pn > 0 ? R.totAttivo / R.pn : null,
      indebitamento: R.pn > 0 ? (R.totAttivo - R.pn) / R.pn : null,
      coperturaImm: div(R.pn + F.passCons, F.attImm),
      margineStruttura1: F.margineStruttura1,
      margineStruttura2: F.margineStruttura2,
      oneriFinSuRicavi: div(R.oneriFin, R.ricavi),
      pfnPn: R.pn > 0 ? (R.debFin - R.cash) / R.pn : null,
    },
    rotazione: {
      dso: R.ricavi > 0 ? (R.crClienti / (R.ricavi * iva)) * 365 : null,
      dpo: acquisti > 0 ? (R.debFornitori / (acquisti * iva)) * 365 : null,
      dio: R.consumi > 0 ? (R.rimanenze / R.consumi) * 365 : R.costiProd > 0 ? (R.rimanenze / R.costiProd) * 365 : null,
    },
    aggregati: {
      ricavi: R.ricavi,
      vdp: R.vdp,
      ebitda: R.ebitda,
      ebit: R.ebit,
      utile: R.utile,
      pn: R.pn,
      totAttivo: R.totAttivo,
      cin,
      pfn: R.debFin - R.cash,
      nwc: R.crClienti + R.rimanenze - R.debFornitori,
      personale: R.personale,
      oneriFin: R.oneriFin,
      amm: R.amm,
    },
  };
  const r = out.rotazione;
  r.ccc = r.dso != null && r.dpo != null && r.dio != null ? r.dso + r.dio - r.dpo : null;
  if (R.rimanenze === 0) r.dio = r.dio ?? 0;
  return out;
}

/* ================= 7. rendiconto finanziario indiretto (OIC 10) =================
     Dalla variazione delle voci tra due esercizi: la somma A + B + C coincide con la variazione delle disponibilità liquide
     (se lo stato patrimoniale quadra). Le voci di dettaglio seguono DeltaFinance cash_flow_service. */
export function flussi(P, R) {
  const d = k => z(R[k]) - z(P[k]);
  const op = {
    utile: R.utile,
    // ammortamenti e svalutazioni delle immobilizzazioni (la svalutazione dei crediti è già nella loro variazione)
    ammSval: R.amm + R.svalImm,
    fondiTfr: d('fondi') + d('tfr'),
    crediti: -d('crClienti'),
    altriCrediti: -d('crAltriTot'),
    rimanenze: -d('rimanenze'),
    fornitori: d('debFornitori'),
    altriDebiti: d('debAltriOp'),
    ratei: -d('rateiAtt') + d('rateiPass'),
  };
  op.primaCcn = op.utile + op.ammSval + op.fondiTfr;
  op.ccn = op.crediti + op.altriCrediti + op.rimanenze + op.fornitori + op.altriDebiti + op.ratei;
  op.totale = op.primaCcn + op.ccn;
  // investimenti: variazione delle immobilizzazioni al lordo di ammortamenti e svalutazioni
  const ammImmPart = R.ammImm || (R.immImm + R.immMat > 0 ? R.amm * (P.immImm / Math.max(1, P.immImm + P.immMat)) : R.amm * 0.3);
  const ammMatPart = R.ammImm || R.ammMat ? R.ammMat : R.amm - ammImmPart;
  const inv = {
    immateriali: -(d('immImm') + ammImmPart + (R.ammImm || R.ammMat ? 0 : 0)),
    materiali: -(d('immMat') + ammMatPart + R.svalImm),
    finanziarie: -d('immFin'),
    attFin: -d('attFin') - d('immVendita') - d('creditiSoci'),
  };
  inv.totale = inv.immateriali + inv.materiali + inv.finanziarie + inv.attFin;
  inv.capex = -(inv.immateriali + inv.materiali);
  const dPn = d('pn');
  const fi = { debitiFinanziari: d('debFin') + d('debSoci'), capitale: dPn - R.utile };
  fi.totale = fi.debitiFinanziari + fi.capitale;
  const calc = op.totale + inv.totale + fi.totale;
  const real = d('cash');
  const gap = calc - real;
  const q = Math.abs(gap) / Math.max(Math.abs(real), 1);
  return {
    year: R.year,
    prevYear: P.year,
    op,
    inv,
    fi,
    delta: calc,
    deltaReale: real,
    gap,
    quadra: q < 0.1 ? 'ok' : q < 0.3 ? 'scarto lieve' : 'scarto',
    fcff: op.totale - inv.capex,
    riportato: R.rf || null,
  };
}

/* ================= 8. rischio: Altman Z' (privati) e Beneish M (DeltaFinance risk_service) ================= */
export function altmanZ1(R, I) {
  if (!(R.totAttivo > 0)) return null;
  const F = finanziario(R);
  const x1 = F.ccn / R.totAttivo,
    x2 = (R.retained ?? 0) / R.totAttivo,
    x3 = R.ebit / R.totAttivo;
  const x4 = R.debiti + R.tfr + R.fondi > 0 ? R.pn / R.debiti : 4;
  const x5 = R.ricavi / R.totAttivo;
  const z = 0.717 * x1 + 0.847 * x2 + 3.107 * x3 + 0.42 * (R.debiti > 0 ? x4 : 4) + 0.998 * x5;
  const zone = z >= 2.9 ? 'safe' : z >= 1.23 ? 'grey' : 'distress';
  return {
    z,
    zone,
    label: { safe: 'Zona di sicurezza', grey: 'Zona grigia', distress: 'Zona di rischio' }[zone],
    verdict: {
      safe: 'Rischio di default minimo nei prossimi 24 mesi.',
      grey: 'Situazione da monitorare: la probabilità di stress finanziario non è trascurabile.',
      distress: 'Alta probabilità di default nei prossimi 24 mesi: verifica capacità di rifinanziamento e consumo di cassa.',
    }[zone],
    comp: [
      ['CCN / totale attivo (liquidità)', x1, 0.717],
      ['Utili e riserve / totale attivo (autofinanziamento)', x2, 0.847],
      ['EBIT / totale attivo (redditività)', x3, 3.107],
      ['Patrimonio netto / debiti (struttura)', R.debiti > 0 ? x4 : 4, 0.42],
      ['Ricavi / totale attivo (rotazione)', x5, 0.998],
    ],
    soglie: [1.23, 2.9],
  };
}

export function altmanZ2(R) {
  if (!(R.totAttivo > 0)) return null;
  const F = finanziario(R);
  const x1 = F.ccn / R.totAttivo,
    x2 = (R.retained ?? 0) / R.totAttivo,
    x3 = R.ebit / R.totAttivo;
  const liab = R.totAttivo - R.pn;
  let x4 = liab > 0 ? R.pn / liab : R.pn > 0 ? 8 : null;
  if (x4 == null) return null;
  x4 = Math.min(x4, 8);
  const z = Math.round((6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4) * 100) / 100;
  const zone = z > 2.6 ? 'safe' : z >= 1.1 ? 'grey' : 'distress';
  return {
    z,
    zone,
    label: { safe: 'Bassa probabilità di default', grey: 'Zona di incertezza: monitorare', distress: 'Segnali di fragilità finanziaria' }[zone],
    model: 'Altman Z″ (imprese non quotate)',
    comp: [
      ['CCN / totale attivo', x1, 6.56],
      ['Utili e riserve / totale attivo', x2, 3.26],
      ['EBIT / totale attivo', x3, 6.72],
      ['Patrimonio netto / passività', x4, 1.05],
    ],
    soglie: [1.1, 2.6],
  };
}

export function beneish(P, R) {
  if (!(P.ricavi > 0 && R.ricavi > 0 && P.totAttivo > 0 && R.totAttivo > 0)) return null;
  const sd = (a, b, d = 0) => (b ? a / b : d);
  const recP = P.crClienti || P.crediti,
    recC = R.crClienti || R.crediti;
  const DSRI = sd(sd(recC, R.ricavi), sd(recP, P.ricavi), 1) || 1;
  const gmC = sd(R.ebit, R.ricavi),
    gmP = sd(P.ebit, P.ricavi);
  const GMI = gmC > 0 ? sd(gmP, gmC, 1) : 1;
  const caC = R.totCirc,
    caP = P.totCirc;
  const aqC = 1 - sd(caC + R.immMat, R.totAttivo),
    aqP = 1 - sd(caP + P.immMat, P.totAttivo);
  const AQI = aqP !== 0 ? sd(aqC, aqP, 1) : 1;
  const SGI = sd(R.ricavi, P.ricavi, 1);
  const depC = sd(R.ammSval, R.ammSval + R.immMat),
    depP = sd(P.ammSval, P.ammSval + P.immMat);
  const DEPI = depC > 0 ? sd(depP, depC, 1) : 1;
  const sgC = sd(R.servizi, R.ricavi),
    sgP = sd(P.servizi, P.ricavi);
  const SGAI = sgP !== 0 ? sd(sgC, sgP, 1) : 1;
  const cfo = R.utile + R.ammSval - (recC - recP) - (R.rimanenze - P.rimanenze) + (R.debFornitori - P.debFornitori);
  const TATA = sd(R.utile - cfo, R.totAttivo, 0);
  const levC = sd(R.debiti, R.totAttivo),
    levP = sd(P.debiti, P.totAttivo);
  const LVGI = levP !== 0 ? sd(levC, levP, 1) : 1;
  const m = -4.84 + 0.92 * DSRI + 0.528 * GMI + 0.404 * AQI + 0.892 * SGI + 0.115 * DEPI - 0.172 * SGAI + 4.679 * TATA - 0.327 * LVGI;
  const zone = m > -1.78 ? 'high' : m > -2.22 ? 'grey' : 'safe';
  return {
    m,
    zone,
    label: { high: 'Segnale d’allarme', grey: 'Zona grigia', safe: 'Nessun segnale' }[zone],
    verdict: {
      high: 'M-Score sopra la soglia di Beneish: il modello indica un profilo compatibile con manipolazioni contabili. Approfondisci accantonamenti, riconoscimento dei ricavi, capitalizzazioni.',
      grey: 'Situazione al limite: alcuni indicatori (giorni di incasso, accantonamenti) sono fuori norma.',
      safe: 'Indicatori coerenti con un quadro contabile genuino.',
    }[zone],
    comp: [
      ['DSRI', 'Giorni di incasso (variazione)', DSRI, 0.92],
      ['GMI', 'Margine operativo (compressione)', GMI, 0.528],
      ['AQI', 'Qualità dell’attivo', AQI, 0.404],
      ['SGI', 'Crescita dei ricavi', SGI, 0.892],
      ['DEPI', 'Politica di ammortamento', DEPI, 0.115],
      ['SGAI', 'Costi per servizi', SGAI, -0.172],
      ['TATA', 'Componenti non monetarie (accruals)', TATA, 4.679],
      ['LVGI', 'Leva', LVGI, -0.327],
    ],
    soglie: [-2.22, -1.78],
  };
}

/* ================= 9. salute finanziaria: Piotroski e allerta crisi (DeltaFinance financial_health) ================= */
export function piotroski(IP, IC, cfo) {
  if (!IP || !IC) return null;
  const a = IC.aggregati,
    ap = IP.aggregati;
  const roa = div(a.utile, a.totAttivo),
    roaP = div(ap.utile, ap.totAttivo);
  const checks = [
    ['roa', 'Utile positivo (ROA > 0)', roa != null && roa > 0],
    ['cfo', 'Flusso di cassa operativo positivo', cfo != null && cfo > 0],
    ['roaUp', 'ROA in crescita', roa != null && roaP != null && roa > roaP],
    ['qualita', 'Cassa operativa superiore all’utile', cfo != null && roa != null && a.totAttivo > 0 && cfo / a.totAttivo > roa],
    [
      'leva',
      'Debiti finanziari su attivo in calo',
      IC.solidita.debtAssets != null && IP.solidita.debtAssets != null && IC.solidita.debtAssets < IP.solidita.debtAssets,
    ],
    ['liq', 'Liquidità corrente in crescita', IC.liquidita.current != null && IP.liquidita.current != null && IC.liquidita.current > IP.liquidita.current],
    ['dil', 'Nessun nuovo capitale dai soci', a.pn - ap.pn <= a.utile + Math.abs(ap.pn) * 0.01],
    [
      'marg',
      'Margine EBITDA in crescita',
      IC.redditivita.ebitdaMargin != null && IP.redditivita.ebitdaMargin != null && IC.redditivita.ebitdaMargin > IP.redditivita.ebitdaMargin,
    ],
    [
      'rot',
      'Rotazione dell’attivo in crescita',
      IC.redditivita.rotazioneAttivo != null && IP.redditivita.rotazioneAttivo != null && IC.redditivita.rotazioneAttivo > IP.redditivita.rotazioneAttivo,
    ],
  ];
  const score = checks.filter(c => c[2]).length;
  return { score, max: 9, checks, label: score >= 7 ? 'Fondamentali solidi' : score >= 4 ? 'Fondamentali nella media' : 'Fondamentali deboli' };
}

export function allerta(R, I, z2) {
  const inds = [];
  let red = 0,
    yellow = 0;
  const add = (nome, valore, stato, nota) => {
    inds.push({ nome, valore, stato, nota });
    if (stato === 'red') red++;
    if (stato === 'yellow') yellow++;
  };
  const cap = R.capitale;
  if (cap > 0) {
    if (R.pn <= 0)
      add(
        'Patrimonio rispetto al capitale (art. 2447 c.c.)',
        null,
        'red',
        'Patrimonio netto negativo: capitale azzerato, obbligo di ricapitalizzare o di sciogliere la società.',
      );
    else if (R.pn < cap / 3)
      add(
        'Patrimonio rispetto al capitale (art. 2446 c.c., perdite oltre i 2/3)',
        null,
        'red',
        'Perdite oltre i due terzi del capitale: situazione grave; verificare se il capitale residuo è sotto il minimo legale (art. 2447 c.c.).',
      );
    else if (R.pn < (cap * 2) / 3)
      add(
        'Patrimonio rispetto al capitale (art. 2446 c.c.)',
        null,
        'yellow',
        'Perdite oltre un terzo del capitale: l’assemblea deve prendere gli opportuni provvedimenti.',
      );
    else add('Patrimonio rispetto al capitale', null, 'green', 'Capitale sociale integro.');
  } else if (R.pn <= 0) add('Patrimonio netto', null, 'red', 'Patrimonio netto negativo.');
  const de = I.solidita.pfnEbitda;
  if (de != null)
    add(
      'Sostenibilità del debito (PFN / EBITDA)',
      de,
      de > 6 ? 'red' : de > 4 ? 'yellow' : 'green',
      de <= 0 ? 'Cassa superiore ai debiti finanziari.' : `Circa ${fmt1(de)} anni di EBITDA per ripagare il debito netto.`,
    );
  else if (R.ebitda <= 0 && R.debFin - R.cash > 0)
    add('Sostenibilità del debito (PFN / EBITDA)', null, 'red', 'EBITDA non positivo con debito netto: il debito non è ripagabile con la gestione.');
  const icr = I.solidita.icr;
  if (icr != null)
    add(
      'Copertura degli oneri finanziari (EBIT / oneri)',
      icr,
      icr < 1 ? 'red' : icr < 2 ? 'yellow' : 'green',
      `L’EBIT copre ${fmt1(icr)} volte gli oneri finanziari.`,
    );
  if (z2) {
    if (z2.zone === 'distress') red++;
    else if (z2.zone === 'grey') yellow++;
  }
  const sem = red ? 'rosso' : yellow ? 'giallo' : 'verde';
  return {
    semaforo: sem,
    inds,
    messaggio: {
      rosso: 'Ci sono segnali di allerta: valutare per tempo gli interventi e, con un professionista, gli adeguati assetti.',
      giallo: 'Alcuni indicatori meritano attenzione: monitorarne l’evoluzione nei prossimi mesi.',
      verde: 'Nessun segnale di allerta rilevante dagli indicatori di bilancio.',
    }[sem],
    norma:
      'Art. 2086 c.c. e Codice della crisi d’impresa (D.Lgs. 14/2019, art. 3): l’imprenditore deve dotarsi di assetti adeguati a rilevare per tempo i segnali di crisi.',
    avvertenza:
      'Indicazione basata sul bilancio storico: non sostituisce gli adeguati assetti, il DSCR prospettico a sei mesi né ' +
      'il giudizio di un professionista. I debiti scaduti (fornitori, dipendenti, erario, banche) richiedono lo scadenzario, ' +
      'che il bilancio non contiene.',
  };
}

export const fmt1 = v => (Math.round(v * 10) / 10).toLocaleString('it-IT', { maximumFractionDigits: 1 });

/* ================= 10. controlli: quadrature, coerenza, plausibilità (DeltaFinance reconciliation + validation) ================= */
export function controlli(Rs, data) {
  const out = [],
    issues = [];
  let score = 100;
  const rel = (a, b) => {
    const base = Math.max(Math.abs(a), Math.abs(b));
    return base < 1e-9 ? 0 : Math.abs(a - b) / base;
  };
  Rs.forEach((R, i) => {
    const y = { year: R.year, checks: [] };
    const add = (label, stato, nota, penal = 0) => {
      y.checks.push({ label, stato, nota });
      score -= penal;
      if (stato !== 'ok' && stato !== 'info') issues.push({ year: R.year, label, stato, nota });
    };
    // attivo = passivo
    const d = rel(R.totAttivo, R.totPassivo);
    add(
      'Totale attivo = totale passivo',
      d > 0.05 ? 'errore' : d > 0.01 ? 'attenzione' : 'ok',
      d > 0.01 ? `Attivo ${eur(R.totAttivo)}, passivo ${eur(R.totPassivo)}: differenza ${eur(R.totAttivo - R.totPassivo)}.` : `${eur(R.totAttivo)}`,
      d > 0.05 ? 32 : d > 0.01 ? 12 : 0,
    );
    // le voci lette sommano ai totali
    const da = rel(R.totAttivoCalc, R.totAttivo),
      dp = rel(R.totPassivoCalc, R.totPassivo);
    if (da > 0.01)
      add(
        'Le voci dell’attivo sommano al totale',
        da > 0.05 ? 'errore' : 'attenzione',
        `Somma delle voci lette ${eur(R.totAttivoCalc)} contro un totale di ${eur(R.totAttivo)}: qualche voce potrebbe non essere stata letta.`,
        da > 0.05 ? 10 : 4,
      );
    if (dp > 0.01)
      add(
        'Le voci del passivo sommano al totale',
        dp > 0.05 ? 'errore' : 'attenzione',
        `Somma delle voci lette ${eur(R.totPassivoCalc)} contro un totale di ${eur(R.totPassivo)}.`,
        dp > 0.05 ? 10 : 4,
      );
    // utile CE = utile in PN
    if (R.utileSp != null) {
      const du = rel(R.utile, R.utileSp);
      add(
        'Utile del conto economico = utile nel patrimonio netto',
        du > 0.05 ? 'errore' : du > 0.01 ? 'attenzione' : 'ok',
        du > 0.01 ? `Conto economico ${eur(R.utile)}, patrimonio netto ${eur(R.utileSp)}.` : eur(R.utile),
        du > 0.05 ? 26 : du > 0.01 ? 10 : 0,
      );
    }
    // A − B
    if (R.ebitReported != null) {
      const calcAB = R.vdp - R.costiProd;
      const de = Math.abs(calcAB - R.ebitReported);
      if (de > Math.max(2, Math.abs(R.vdp) * 0.005))
        add('Differenza A − B coerente con le voci', 'attenzione', `Valore della produzione meno costi = ${eur(calcAB)}, riportata ${eur(R.ebitReported)}.`, 4);
    }
    // ponte del patrimonio netto
    if (i > 0) {
      const P = Rs[i - 1];
      const res = R.pn - (P.pn + R.utile),
        base = Math.max(Math.abs(P.pn), Math.abs(R.pn), 1);
      const pr = Math.abs(res) / base;
      add(
        'Ponte del patrimonio netto (PN iniziale + utile)',
        pr <= 0.01 ? 'ok' : 'info',
        pr <= 0.01
          ? 'Nessun movimento oltre all’utile (né dividendi né aumenti di capitale).'
          : `Movimento oltre all’utile${pr > 0.5 ? ' importante' : ''}: ${res > 0 ? 'apporti o aumenti di capitale' : 'dividendi distribuiti o altre riduzioni'} per ${eur(Math.abs(res))}.`,
      );
    }
    // plausibilità
    if (R.ricavi > 0 && R.ebitda > R.vdp)
      add('EBITDA non superiore al valore della produzione', 'errore', 'L’EBITDA supera il valore della produzione: probabile errore di lettura.', 20);
    if (R.ricavi === 0 && R.totAttivo === 0) add('Bilancio letto', 'errore', 'Ricavi e totale attivo a zero: lettura non riuscita.', 30);
    else if (R.ricavi === 0 && R.vdp === 0) add('Ricavi presenti', 'attenzione', 'Ricavi a zero: verifica la voce A.1 del conto economico.', 3);
    const m = div(R.ebitda, R.ricavi);
    if (m != null && m > 0.6) add('Margine EBITDA plausibile', 'info', `Margine EBITDA del ${pct(m)}: molto alto, verifica le voci di costo.`);
    if (i > 0) {
      const P = Rs[i - 1];
      if (P.ricavi > 0 && Math.abs(R.ricavi / P.ricavi - 1) > 5)
        add(
          'Variazione dei ricavi plausibile',
          'attenzione',
          `Ricavi da ${eur(P.ricavi)} a ${eur(R.ricavi)}: possibile cambio di unità (migliaia/unità) o di perimetro.`,
          3,
        );
    }
    for (const [k, t] of Object.entries(R.est || {})) add(`Stima: ${LABEL[k] || k}`, 'info', t);
    out.push(y);
  });
  score = clamp(Math.round(score), 0, 100);
  const err = issues.some(i => i.stato === 'errore'),
    warn = issues.some(i => i.stato === 'attenzione');
  return {
    score,
    label: score >= 92 ? 'Dati affidabili' : score >= 75 ? 'Dati buoni' : score >= 55 ? 'Da verificare' : 'Dati poco affidabili',
    badge: err ? 'errore' : warn ? 'attenzione' : 'ok',
    years: out,
    issues,
    sintesi: err
      ? 'Ci sono problemi di quadratura: i dati letti potrebbero contenere errori. Controlla la scheda «Dati» prima di usare le valutazioni.'
      : warn
        ? 'Le quadrature tornano quasi del tutto: ci sono scostamenti minori da verificare.'
        : 'Tutte le quadrature tornano: i numeri sono coerenti e affidabili per l’analisi.',
    notes: data?.notes || [],
  };
}

export const eur = v => (fin(v) ? Math.round(v).toLocaleString('it-IT') + ' €' : '—');

export const pct = (v, d = 1) => (fin(v) ? (v * 100).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%' : '—');

/* ================= confronto tra due letture dello stesso file (doppio estrattore) ================= */
export function consensus(a, b) {
  // a, b: { year: v } per le stesse annate; si confrontano le voci principali
  const keys = [
    'totAttivo',
    'totPassivo',
    'pn',
    'crediti',
    'liquidita',
    'debiti',
    'ricavi',
    'vdp',
    'costiProd',
    'personale',
    'utile',
    'immMat',
    'immImm',
    'rimanenze',
    'tfr',
    'fondi',
  ];
  let n = 0,
    okN = 0;
  const diff = [];
  for (const y of Object.keys(a))
    for (const k of keys) {
      const x = N(a[y]?.[k]),
        w = N(b[y]?.[k]);
      if (x == null || w == null) continue;
      n++;
      if (Math.abs(x - w) <= Math.max(1.5, Math.abs(x) * 0.001)) okN++;
      else diff.push({ year: +y, key: k, a: x, b: w });
    }
  return { n, ok: okN, diff, confidence: n ? Math.round((okN / n) * 100) : null };
}
