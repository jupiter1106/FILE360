import { BilAnalisi } from './bil-analisi.js';
import { ceo, forensic } from './bil-run/giudizi.js';
import { BilValuta } from './bil-valuta.js';
/* Analisi di bilancio: esecuzione dell'analisi */
/* =====================================================================
   Analisi di bilancio — diagnosi e regia (DeltaFinance: ebitda_normalization, ceo_mode, forensic_audit,
   yoy_narrative, management_analytics, company_score, reliability_score, full_analysis).
   BilRun.run(dati, impostazioni) → tutta l'analisi, pronta per lo schermo e per i rapporti.
   ===================================================================== */
export const { fin, div, clamp: limita, eur, pct, fmt1 } = BilAnalisi.util;
export const pc = (v, d = 1) => pct(v, d);
export const gr = (a, b) => (fin(a) && fin(b) && Math.abs(b) > 1e-6 ? (a - b) / Math.abs(b) : null);
export const k = v => {
  const a = Math.abs(v),
    s = v < 0 ? '−' : '';
  return a >= 1e6
    ? s + (a / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 2 }) + ' mln €'
    : a >= 1e3
      ? s + Math.round(a / 1e3).toLocaleString('it-IT') + ' mila €'
      : s + Math.round(a).toLocaleString('it-IT') + ' €';
};

/* ---------- EBITDA normalizzato (rettifiche suggerite, da approvare) ---------- */
const compensoEquo = rev => (rev < 5e6 ? 150000 : rev < 10e6 ? 250000 : 400000);
function normalizzazione(Rs) {
  const out = [];
  const nrAll = Rs.map(R => R.costiNonRicorrenti || 0);
  for (const R of Rs) {
    const adj = [];
    if (R.compensiAmm > 0) {
      const eq = compensoEquo(R.ricavi),
        ex = R.compensiAmm - eq;
      if (ex > 0)
        adj.push({
          cat: 'Compensi degli amministratori',
          importo: ex,
          nota: `Compensi ${eur(R.compensiAmm)} oltre il riferimento di mercato per la fascia di ricavi (${eur(eq)}): l’eccedenza si somma all’EBITDA.`,
          doppia: Math.abs(ex) > 0.1 * Math.abs(R.ebitda),
        });
    }
    const nr = R.costiNonRicorrenti || 0;
    if (nr > 0) {
      const avg = nrAll.length >= 2 ? nrAll.reduce((a, b) => a + b, 0) / nrAll.length : 0;
      const why = [];
      if (nr > 50000) why.push('oltre la soglia di 50.000 €');
      if (avg > 0 && nr > avg * 1.15) why.push(`oltre il 15% sopra la media (${eur(avg)})`);
      if (why.length || nr > 0)
        adj.push({
          cat: 'Costi non ricorrenti',
          importo: nr,
          nota: `Costi una tantum indicati: ${eur(nr)}${why.length ? ' (' + why.join('; ') + ')' : ''}.`,
          doppia: nr > 0.1 * Math.abs(R.ebitda),
        });
    }
    if (R.plusvalenze)
      adj.push({
        cat: R.plusvalenze > 0 ? 'Plusvalenze' : 'Minusvalenze',
        importo: -R.plusvalenze,
        nota: `${R.plusvalenze > 0 ? 'Plusvalenza' : 'Minusvalenza'} da cessione di beni (${eur(Math.abs(R.plusvalenze))}, dal rendiconto finanziario): non è gestione ricorrente.`,
        doppia: Math.abs(R.plusvalenze) > 0.1 * Math.abs(R.ebitda),
      });
    const tot = adj.reduce((s, a) => s + a.importo, 0);
    out.push({
      year: R.year,
      ebitda: R.ebitda,
      rettifiche: adj,
      totale: tot,
      normalizzato: R.ebitda + tot,
      equo: R.ricavi > 0 ? compensoEquo(R.ricavi) : null,
    });
  }
  return out;
}

/* ---------- azioni per l'imprenditore (DeltaFinance ceo_mode: 12 regole) ---------- */

/* ---------- lettura ragionata delle variazioni (DeltaFinance yoy_narrative: 11 regole) ---------- */
function yoy(P, R) {
  const o = [];
  const add = (sev, cat, titolo, testo) => o.push({ sev, cat, titolo, testo });
  const g = (a, b) => gr(a, b);
  const s = v => (v == null ? 'n.d.' : (v >= 0 ? '+' : '') + pc(v));
  const dRev = R.ricavi - P.ricavi,
    dInv = R.rimanenze - P.rimanenze;
  if (dRev > 0 && dInv < 0 && P.ricavi > 0 && Math.abs(dInv) >= 0.15 * Math.abs(dRev))
    add(
      'info',
      'operativo',
      'Ricavi in crescita con il magazzino in calo',
      `I ricavi crescono di ${k(dRev)} (${s(g(R.ricavi, P.ricavi))}) mentre le rimanenze scendono di ${k(Math.abs(dInv))}: ` +
        `parte della crescita può venire dalla vendita di scorte esistenti più che da nuova attività. Da capire se è strutturale ` +
        `o uno smaltimento di articoli lenti.`,
    );
  const rg = g(R.ricavi, P.ricavi),
    cg = g(R.crClienti, P.crClienti);
  if (rg != null && cg != null && rg > 0 && cg > rg + 0.05)
    add(
      'attenzione',
      'circolante',
      'Ricavi in crescita ma incassi più lenti',
      `I ricavi crescono del ${s(rg)} ma i crediti verso clienti del ${s(cg)}: si vende di più ma si incassa più lentamente. Cassa sotto pressione nei prossimi mesi.`,
    );
  const ig = g(R.rimanenze, P.rimanenze);
  if (rg != null && ig != null && rg <= 0.05 && ig >= 0.2)
    add(
      'preoccupazione',
      'circolante',
      'Magazzino che si accumula senza crescita dei ricavi',
      `Rimanenze ${s(ig)} con ricavi ${s(rg)}: vendite in rallentamento non ancora riflesse nella produzione o stime di domanda troppo alte. Cresce il rischio di svalutazioni.`,
    );
  const imP = P.immImm + P.immMat + P.immFin,
    imR = R.immImm + R.immMat + R.immFin,
    dIm = imR - imP,
    dPf = R.provFin - P.provFin;
  if (dIm < 0 && dPf > 0 && Math.abs(dIm) >= 0.05 * imP)
    add(
      'info',
      'patrimonio',
      'Possibile cessione di beni',
      `Le immobilizzazioni scendono di ${k(Math.abs(dIm))} mentre i proventi finanziari salgono di ${k(dPf)}: compatibile con la vendita di beni o partecipazioni. Da verificare in nota integrativa.`,
    );
  const dD = R.debFin - P.debFin,
    dC = R.cash - P.cash;
  if (dD >= 50000 && dC >= 50000)
    add(
      'attenzione',
      'finanziaria',
      'Nuovo debito tenuto in cassa',
      `Il debito finanziario sale di ${k(dD)} e la cassa di ${k(dC)}: linee aperte e liquidità ferma, per prudenza o in vista di operazioni. Il debito costa se non è impiegato.`,
    );
  const eg = P.ebitda !== 0 ? g(R.ebitda, P.ebitda) : null,
    sg = P.servizi !== 0 ? g(R.servizi, P.servizi) : null;
  if (eg != null && sg != null && eg < 0 && sg > (rg || 0) + 0.05)
    add(
      'preoccupazione',
      'marginalita',
      'EBITDA eroso dai costi per servizi',
      `EBITDA ${s(eg)} con costi per servizi ${s(sg)} contro ricavi ${s(rg || 0)}: contratti di servizio poco efficienti o più attività affidate all’esterno.`,
    );
  const pg = g(R.personale, P.personale);
  if (rg != null && pg != null && rg > 0.05 && pg < rg - 0.03)
    add(
      'info',
      'produttivita',
      'Più produttività per addetto',
      `Ricavi ${s(rg)} con costo del personale ${s(pg)}: leva operativa positiva, più valore per ogni euro di personale.`,
    );
  const fg = g(R.debFornitori, P.debFornitori);
  if (fg != null && rg != null && fg > 0.2 && fg > rg + 0.15)
    add(
      'attenzione',
      'circolante',
      'Fornitori pagati più tardi',
      `Debiti verso fornitori ${s(fg)} contro ricavi ${s(rg)}: il circolante si finanzia con i fornitori. Utile per la cassa nel breve, ma logora i rapporti di filiera.`,
    );
  const ag = P.ammSval ? g(R.ammSval, P.ammSval) : null;
  if (ag != null && ag >= 0.3)
    add(
      'info',
      'investimenti',
      'Ammortamenti in forte aumento',
      `Ammortamenti e svalutazioni ${s(ag)}: effetto di investimenti recenti o di rivalutazioni. L’EBITDA resta la misura più pulita del risultato operativo.`,
    );
  if (R.ricavi > 0) {
    const oc = R.altriRicavi / R.ricavi,
      op = P.ricavi ? P.altriRicavi / P.ricavi : 0;
    if (oc >= 0.1 && oc >= op + 0.05)
      add(
        'attenzione',
        'qualita ricavi',
        'Più ricavi non caratteristici',
        `Gli altri ricavi e proventi sono il ${pc(oc)} dei ricavi (contro il ${pc(op)} dell’anno prima): contributi, sopravvenienze o plusvalenze, da escludere nelle previsioni.`,
      );
  }
  if (P.debBanche + P.debFin > 0) {
    const tP = P.debFin || 1,
      tR = R.debFin || 1,
      sp = P.debFinEntro / tP,
      sr = R.debFinEntro / tR;
    if (sr >= sp + 0.2 && sr >= 0.5)
      add(
        'preoccupazione',
        'finanziaria',
        'Debito che si sposta sul breve termine',
        `La quota di debito finanziario a breve passa dal ${pc(sp, 0)} al ${pc(sr, 0)}: più esposizione al rinnovo delle linee e ai tassi.`,
      );
  }
  const ord = { preoccupazione: 0, attenzione: 1, info: 2 };
  o.sort((a, b) => ord[a.sev] - ord[b.sev]);
  return { y0: P.year, y1: R.year, oss: o };
}

/* ---------- indicatori di gestione (DeltaFinance management_analytics) ---------- */
function gestione(Rs, Is) {
  const R = Rs[Rs.length - 1],
    P = Rs[Rs.length - 2];
  let emp = R.dipendenti;
  if (emp != null && (emp <= 0 || (R.personale > 0 && R.personale / emp < 8000) || (R.ricavi > 0 && R.ricavi / emp < 5000))) emp = null;
  const cls = (v, good, warn, hib = true) =>
    v == null ? 'na' : hib ? (v >= good ? 'ok' : v >= warn ? 'warn' : 'bad') : v <= good ? 'ok' : v <= warn ? 'warn' : 'bad';
  const out = [];
  const add = (id, label, v, unit, st, nota) => out.push({ id, label, v, unit, st, nota });
  const avg = emp ? R.personale / emp : null;
  add(
    'costoMedio',
    'Costo medio per dipendente',
    avg,
    '€',
    avg == null ? 'na' : avg >= 38000 && avg <= 55000 ? 'ok' : avg < 30000 || avg > 75000 ? 'bad' : 'warn',
    avg == null
      ? 'Numero di dipendenti non disponibile: puoi inserirlo nella scheda «Dati».'
      : avg < 30000
        ? 'Molto basso: verifica la composizione (apprendisti, part-time, stagionali).'
        : avg > 75000
          ? 'Alto: personale concentrato su figure esperte o specialistiche.'
          : avg >= 38000 && avg <= 55000
            ? 'In linea con le PMI italiane.'
            : 'Verifica il mix delle figure.',
  );
  const rpe = emp ? R.ricavi / emp : null;
  add(
    'ricaviAddetto',
    'Ricavi per dipendente',
    rpe,
    '€',
    cls(rpe, 250000, 120000),
    rpe == null
      ? ''
      : rpe > 400000
        ? 'Produttività alta, tipica di commercio, servizi finanziari, tecnologia.'
        : rpe < 100000
          ? 'Produttività bassa: organico forse ampio rispetto al fatturato.'
          : 'Da confrontare con il margine del settore.',
  );
  const epe = emp ? R.ebitda / emp : null;
  add(
    'ebitdaAddetto',
    'EBITDA per dipendente',
    epe,
    '€',
    cls(epe, 40000, 10000),
    epe == null
      ? ''
      : epe < 0
        ? 'Negativo: la struttura non genera valore.'
        : epe < 10000
          ? 'Molto basso: margini sotto pressione.'
          : epe > 60000
            ? 'Eccellente.'
            : '',
  );
  const ptr = div(R.personale, R.ricavi);
  add(
    'incidenzaPersonale',
    'Personale su ricavi',
    ptr,
    '%',
    cls(ptr, 0.2, 0.4, false),
    ptr == null
      ? ''
      : ptr > 0.5
        ? 'Oltre metà dei ricavi: attività ad alta intensità di lavoro (consulenza, servizi professionali).'
        : ptr < 0.1
          ? 'Molto bassa: commercio, attività ad alta intensità di capitale o automatizzate.'
          : '',
  );
  const icr = R.oneriFin > 0 ? R.ebit / R.oneriFin : null;
  add(
    'icr',
    'Copertura degli interessi (EBIT / oneri)',
    icr,
    '×',
    cls(icr, 3, 1.5),
    icr == null
      ? 'Nessun onere finanziario.'
      : icr < 1
        ? 'L’EBIT non copre gli oneri finanziari.'
        : icr < 1.5
          ? 'Copertura critica.'
          : icr < 3
            ? 'Copertura bassa: poco margine contro un rialzo dei tassi.'
            : icr > 10
              ? 'Copertura eccellente.'
              : 'Situazione normale.',
  );
  const nd = R.debFin - R.cash,
    fcf = R.ebitda - R.amm;
  const yrs = nd > 0 && fcf > 0 ? nd / fcf : nd > 0 ? null : 0;
  add(
    'anniDebito',
    'Anni per ripagare il debito (debito netto / EBITDA meno ammortamenti)',
    yrs,
    'anni',
    nd <= 0 ? 'ok' : yrs == null ? 'bad' : cls(yrs, 4, 8, false),
    nd <= 0
      ? 'Cassa superiore ai debiti finanziari.'
      : yrs == null
        ? 'Flusso negativo: il debito non si ripaga con la gestione.'
        : yrs > 10
          ? `Circa ${Math.round(yrs)} anni: indebitamento alto.`
          : yrs > 4
            ? `Circa ${Math.round(yrs)} anni: elevato ma gestibile.`
            : `Circa ${fmt1(yrs)} anni: buona capacità di rientro.`,
  );
  const nwcI = div(R.crClienti + R.rimanenze - R.debFornitori, R.ricavi);
  add(
    'circolante',
    'Circolante commerciale su ricavi',
    nwcI,
    '%',
    cls(nwcI, 0.1, 0.25, false),
    nwcI == null
      ? ''
      : nwcI > 0.3
        ? 'Molta cassa ferma nel circolante.'
        : nwcI < 0
          ? 'Negativo: sono i fornitori a finanziare l’attività (tipico di commercio al dettaglio e abbonamenti).'
          : nwcI < 0.1
            ? 'Ciclo operativo efficiente.'
            : '',
  );
  const sf = div(R.ebitda, R.amm);
  add(
    'autofinanziamento',
    'Autofinanziamento (EBITDA / ammortamenti)',
    sf,
    '×',
    cls(sf, 2.5, 1.2),
    sf == null
      ? ''
      : sf < 1
        ? 'L’EBITDA non copre gli ammortamenti: investimenti pagati con debito.'
        : sf < 1.5
          ? 'Poco spazio per investire oltre il rinnovo.'
          : sf > 3
            ? 'Forte capacità di autofinanziare la crescita.'
            : '',
  );
  let leva = null;
  if (P) {
    const rg = gr(R.ricavi, P.ricavi),
      eg = gr(R.ebitda, P.ebitda);
    if (rg && eg != null) leva = { rg, eg, leva: eg / rg };
  }
  return { kpi: out, dipendenti: emp, leva };
}

/* ---------- punteggio d'impresa 0–100 (DeltaFinance company_score: 9 dimensioni, curve sigmoidi) ---------- */
const SP = {
  cagrR: [0.03, 50],
  cagrE: [0.05, 40],
  mE: [0.1, 30],
  mO: [0.06, 35],
  roic: [0.1, 25],
  pers: [0.3, 15, 1],
  rot: [0.9, 4],
  dso: [75, 0.04, 1],
  dpo: [70, 0.04],
  ccc: [60, 0.03, 1],
  fcf: [0.05, 40],
  pfn: [3, 1.5, 1],
  icr: [5, 0.5],
  eq: [0.3, 10],
  z: [2, 1.5],
  size: [1, 1.5],
};
const sg = (k2, x) => {
  if (x == null || !Number.isFinite(x)) return null;
  const [c, s, inv] = SP[k2];
  const v = inv ? 100 / (1 + Math.exp(s * (x - c))) : 100 / (1 + Math.exp(-s * (x - c)));
  return limita(v, 0, 100);
};
const wavg = arr => {
  const v = arr.filter(([s]) => s != null);
  const w = v.reduce((a, [, x]) => a + x, 0);
  return w ? v.reduce((a, [s, x]) => a + s * x, 0) / w : 50;
};
const cagr = xs => (xs.length < 2 || !(xs[0] > 0) || !(xs[xs.length - 1] > 0) ? null : Math.pow(xs[xs.length - 1] / xs[0], 1 / (xs.length - 1)) - 1);
function punteggio(Rs, Is, CF, z2, qualita) {
  const R = Rs[Rs.length - 1],
    I = Is[Is.length - 1],
    P = Rs[Rs.length - 2];
  const revs = Rs.map(x => x.ricavi).filter(x => x > 0);
  const cR = cagr(revs);
  let persist = null;
  if (revs.length >= 2) {
    let pos = 0;
    for (let i = 1; i < revs.length; i++) if (revs[i] > revs[i - 1]) pos++;
    persist = (pos / (revs.length - 1)) * 100;
  }
  const d = {};
  d.crescitaRicavi = {
    label: 'Crescita dei ricavi',
    score: wavg([
      [sg('cagrR', cR), 0.7],
      [persist, 0.3],
    ]),
    info: cR != null ? `Crescita media ${pc(cR)} l’anno` : '',
  };
  const ebs = Rs.map(x => x.ebitda);
  let sE;
  if (ebs.length >= 2 && ebs.every(e => e > 0)) sE = sg('cagrE', cagr(ebs));
  else sE = (ebs.filter(e => e > 0).length / ebs.length) * 60;
  d.crescitaEbitda = {
    label: 'Crescita dell’EBITDA',
    score: limita(sE || 30, 0, 100),
    info: ebs.every(e => e > 0) && ebs.length >= 2 ? `Crescita media ${pc(cagr(ebs))} l’anno` : 'EBITDA non sempre positivo',
  };
  d.redditivita = {
    label: 'Redditività',
    score: wavg([
      [sg('mE', I.redditivita.ebitdaMargin), 0.45],
      [sg('mO', I.redditivita.ros), 0.35],
      [sg('roic', I.redditivita.roi), 0.2],
    ]),
    info: `Margine EBITDA ${pc(I.redditivita.ebitdaMargin)}, ROI ${pc(I.redditivita.roi)}`,
  };
  d.efficienza = {
    label: 'Efficienza operativa',
    score: wavg([
      [sg('pers', div(R.personale, R.ricavi)), 0.6],
      [sg('rot', I.redditivita.rotazioneAttivo), 0.4],
    ]),
    info: `Personale ${pc(div(R.personale, R.ricavi))} dei ricavi`,
  };
  d.circolante = {
    label: 'Capitale circolante',
    score: wavg([
      [sg('dso', I.rotazione.dso), 0.35],
      [sg('dpo', I.rotazione.dpo), 0.3],
      [sg('ccc', I.rotazione.ccc), 0.35],
    ]),
    info: I.rotazione.ccc != null ? `Ciclo di cassa ${Math.round(I.rotazione.ccc)} giorni` : '',
  };
  const lastCf = CF[CF.length - 1];
  let fcff = lastCf ? (lastCf.riportato?.cfo ?? lastCf.op.totale) - lastCf.inv.capex : null;
  if (fcff == null && R.ebit) fcff = R.ebit * 0.72 + R.amm - R.ricavi * 0.06;
  d.cassa = {
    label: 'Generazione di cassa',
    score: limita(sg('fcf', div(fcff, R.ricavi)) ?? 40, 0, 100),
    info: fcff != null ? `Flusso di cassa libero ${pc(div(fcff, R.ricavi))} dei ricavi` : '',
  };
  const pfnE = R.ebitda > 0 ? (R.debFin - R.cash) / R.ebitda : R.debFin - R.cash <= 0 ? -1 : null;
  const icr = R.oneriFin > 0 ? R.ebit / R.oneriFin : R.ebit > 0 ? 20 : null;
  d.solidita = {
    label: 'Solidità finanziaria',
    score: wavg([
      [sg('pfn', pfnE), 0.3],
      [sg('icr', icr), 0.25],
      [sg('eq', div(R.pn, R.totAttivo)), 0.2],
      [sg('z', z2?.z), 0.25],
    ]),
    info: `Patrimonio ${pc(div(R.pn, R.totAttivo), 0)} dell’attivo`,
  };
  const emp = R.dipendenti || 0;
  const empS = emp >= 250 ? 95 : emp >= 100 ? 85 : emp >= 50 ? 75 : emp >= 20 ? 60 : emp >= 5 ? 45 : emp > 0 ? 30 : 35;
  d.posizione = {
    label: 'Dimensione e storia',
    score: wavg([
      [sg('size', Math.log10(Math.max(R.ricavi / 1e6, 0.1))), 0.5],
      [limita(40 + (Rs.length - 2) * 15, 0, 100), 0.25],
      [empS, 0.25],
    ]),
    info: `${Rs.length} esercizi analizzati`,
  };
  d.qualita = {
    label: 'Qualità dei dati',
    score: wavg([
      [qualita, 0.7],
      [limita(40 + Math.max(0, Rs.length - 2) * 15, 0, 100), 0.2],
      [Math.abs(R.totAttivo - R.totPassivo) <= Math.max(2, R.totAttivo * 0.01) ? 100 : 30, 0.1],
    ]),
    info: '',
  };
  const W = {
    crescitaRicavi: 0.12,
    crescitaEbitda: 0.1,
    redditivita: 0.18,
    efficienza: 0.08,
    circolante: 0.07,
    cassa: 0.12,
    solidita: 0.18,
    posizione: 0.1,
    qualita: 0.05,
  };
  const base = Object.entries(W).reduce((s, [k2, w]) => s + d[k2].score * w, 0);
  // tetto in caso di crisi
  const flags = [];
  let sev = 0,
    mod = 0;
  const yoyR = P && P.ricavi ? (R.ricavi - P.ricavi) / P.ricavi : null;
  if (R.pn < 0) {
    sev++;
    flags.push('Patrimonio netto negativo');
  }
  if (R.ebitda < 0) {
    sev++;
    flags.push('EBITDA negativo');
  }
  if (icr != null && icr < 1) {
    sev++;
    flags.push('EBIT inferiore agli oneri finanziari');
  }
  if (R.utile < 0 && P && P.utile < 0) {
    sev++;
    flags.push('Perdite in almeno due esercizi');
  } else if (R.utile < 0) {
    mod++;
    flags.push('Perdita nell’ultimo esercizio');
  }
  if (z2 && z2.z < 1.1) {
    sev++;
    flags.push(`Altman Z″ in zona di fragilità (${fmt1(z2.z)})`);
  }
  if (yoyR != null && yoyR < -0.05) {
    mod++;
    flags.push(`Ricavi in calo (${pc(yoyR, 0)})`);
  }
  if (cR != null && cR < 0) {
    mod++;
    flags.push('Ricavi in calo su più anni');
  }
  if (P && P.ebitda > 0 && R.ebitda < P.ebitda) {
    mod++;
    flags.push('EBITDA in calo');
  }
  if (z2 && z2.z >= 1.1 && z2.z < 1.8) {
    mod++;
    flags.push(`Altman Z″ in zona grigia (${fmt1(z2.z)})`);
  }
  if (pfnE != null && pfnE > 6) {
    mod++;
    flags.push(`Debito elevato (PFN / EBITDA ${fmt1(pfnE)})`);
  }
  const idx = sev * 2 + mod;
  const growth = cR != null && cR >= 0.2 && (yoyR == null || yoyR > 0) && R.pn > 0 && (icr == null || icr > 0.5);
  const hard = R.pn < 0 || (R.ebitda < 0 && yoyR != null && yoyR < 0) || (icr != null && icr < 1 && R.utile < 0);
  let cap = null,
    mult = 1,
    nota = '';
  if (growth) nota = 'Perdite coerenti con una fase di crescita (ricavi in forte aumento, società solvibile): nessuna penalità aggiuntiva.';
  else if (hard) {
    cap = 35;
    mult = 0.8;
    nota = 'Crisi conclamata: punteggio limitato a 35.';
  } else if (idx >= 5) {
    cap = 45;
    mult = 0.85;
    nota = 'Più segnali di tensione finanziaria: punteggio limitato a 45.';
  } else if (idx >= 3) {
    mult = 0.85;
    nota = 'Segnali di tensione: penalità moderata.';
  } else if (idx >= 1) mult = 0.95;
  let tot = base;
  if (cap != null) tot = Math.min(tot, cap);
  tot = limita(tot * mult, 0, 100);
  const rating = tot >= 80 ? 'Eccellente' : tot >= 65 ? 'Solido' : tot >= 50 ? 'Adeguato' : tot >= 35 ? 'Sotto la media' : 'Critico';
  return { totale: tot, base, rating, dims: d, pesi: W, flags, nota, cap };
}

/* ---------- affidabilità del risultato (DeltaFinance reliability_score) ---------- */
function affidabilita({ fonte, consensusConf, controlli, nAnni, dcfOk, valori, lastAgg }) {
  const comps = [];
  const add = (k2, label, v, w) => {
    if (v != null) comps.push({ k: k2, label, v: limita(v, 0, 100), w });
  };
  add('lettura', 'Lettura del dato', fonte === 'xbrl' ? 100 : fonte === 'pdf' ? 85 : fonte === 'scan' ? 70 : null, 0.2);
  add('consenso', 'Doppia lettura in accordo', consensusConf, 0.2);
  add('quadrature', 'Quadrature contabili', controlli.score, 0.1);
  let comp = { 1: 55, 2: 82 }[nAnni] ?? 100;
  if (!lastAgg.ebitda) comp -= 15;
  if (!lastAgg.ricavi) comp -= 15;
  if (!dcfOk) comp -= 8;
  add('completezza', 'Completezza del dato', comp, 0.15);
  const vs = valori.filter(v => v > 0);
  if (vs.length >= 2) {
    const m = vs.reduce((a, b) => a + b, 0) / vs.length,
      sd = Math.sqrt(vs.reduce((a, b) => a + (b - m) ** 2, 0) / vs.length);
    add('convergenza', 'Convergenza tra i metodi', 100 - (sd / m) * 100, 0.2);
  }
  const tw = comps.reduce((s, c) => s + c.w, 0);
  let score = Math.round(comps.reduce((s, c) => s + (c.v * c.w) / tw, 0));
  let capR = null;
  if (controlli.badge === 'errore') capR = 'Le quadrature contabili segnalano dati non affidabili.';
  else if (!(lastAgg.ricavi || lastAgg.ebitda || lastAgg.ebit)) capR = 'Conto economico dell’ultimo esercizio non letto.';
  if (capR && score > 45) score = 45;
  comps.forEach(c => {
    c.peso = c.w / tw;
  });
  const livello = score >= 80 ? 'alta' : score >= 60 ? 'media' : 'bassa';
  return {
    score,
    livello,
    grado: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D',
    comps: comps.sort((a, b) => a.v * a.peso - b.v * b.peso),
    capR,
    messaggio: capR
      ? `Affidabilità limitata: ${capR} Correggi i dati per una valutazione attendibile.`
      : livello === 'alta'
        ? 'Risultato molto affidabile: dati verificati da più controlli e metodi convergenti.'
        : livello === 'media'
          ? 'Affidabilità media: usa il risultato come stima di riferimento, verificando i punti deboli indicati.'
          : 'Affidabilità bassa: considera il risultato indicativo finché non migliorano la lettura dei dati o la convergenza dei metodi.',
  };
}

/* ================= regia: tutta l'analisi ================= */
function run(data, set = {}) {
  const edits = set.edits || {},
    over = set.params || {};
  const D = BilAnalisi.applyEdits(data, edits);
  const Rs = D.years.map(y => BilAnalisi.year(y, { capitaleSociale: data.capitaleSociale }));
  if (!Rs.length) throw new Error('Nessun esercizio letto dal bilancio.');
  for (const R of Rs) {
    const e = edits[R.year] || {};
    if (e.dipendenti != null) R.dipendenti = e.dipendenti;
    if (e.compensiAmm != null) R.compensiAmm = e.compensiAmm;
    if (e.costiNonRicorrenti != null) R.costiNonRicorrenti = e.costiNonRicorrenti;
  }
  if (set.dipendenti != null) Rs[Rs.length - 1].dipendenti = set.dipendenti;
  const iva = over.iva !== false;
  const Is = Rs.map((R, i) => BilAnalisi.indici(R, Rs[i - 1], { iva }));
  const CF = Rs.slice(1).map((R, i) => BilAnalisi.flussi(Rs[i], R));
  const last = Rs[Rs.length - 1],
    prev = Rs[Rs.length - 2],
    IL = Is[Is.length - 1],
    IP = Is[Is.length - 2];
  const ateco = over.ateco || data.ateco;
  const PFN = BilAnalisi.pfn(last);
  const { p: P, fonti, S } = BilValuta.parametri(Rs, ateco, over);
  // EBITDA normalizzato: suggerimenti; nella valutazione solo se lo chiedi
  const norm = normalizzazione(Rs);
  const adj = P.normalizza ? Object.fromEntries(norm.map(n => [n.year, n.normalizzato])) : null;
  const ebitdaV = adj ? adj[last.year] : last.ebitda;
  const dcf = BilValuta.dcf(Rs, P, PFN.adjustment, { ebitdaAdj: adj });
  const sens = BilValuta.sensibilita(dcf),
    mc = BilValuta.montecarlo(dcf);
  const mult = BilValuta.multipli(last, S, PFN.adjustment, ebitdaV);
  const nav = BilValuta.patrimoniale(last, ateco);
  const evE = mult.blocks.find(b => b.label === 'EV/EBITDA');
  const dlomR = BilValuta.dlom(last.ricavi);
  const sint = BilValuta.sintesi({
    dcfEq: dcf.error ? null : dcf.equity,
    multEq: evE?.applicabile ? evE.eq[1] : null,
    nav: nav.nav,
    heavy: nav.heavy,
    q: dcf.quality,
    dlomR,
    stake: P.stake,
  });
  const ke = dcf.error ? null : dcf.ke;
  const apv = BilValuta.apv(dcf),
    rim = BilValuta.rim(last.pn, last.utile, ke, dcf.error ? 0.015 : Math.min(dcf.g, 0.02));
  const K = Math.max(0, nav.adjusted - nav.immateriali);
  const Rm = Rs.reduce((s, R) => s + R.utile, 0) / Rs.length;
  const misto = BilValuta.misto(K, Rm, ke && ke > 0 ? ke : dcf.wacc || 0.1);
  const gw = sint.valore != null ? BilValuta.avviamentoImplicito(sint.valore, K) : null;
  const ponte = Rs.length >= 2 ? BilValuta.ponte(Is[0], IL, S.evEbitda) : null;
  const inv = BilValuta.inverso(
    Rs,
    dcf,
    [
      { nome: 'Valore DCF (controprova)', valore: dcf.error ? null : dcf.equity, su: 'equity' },
      { nome: 'Multipli di settore (mediana)', valore: mult.medianaEv, su: 'ev' },
      { nome: 'Prezzo richiesto', valore: P.prezzo, su: 'equity' },
    ],
    adj,
  );
  // rischio e salute
  const z1 = BilAnalisi.altmanZ1(last, IL),
    z2 = BilAnalisi.altmanZ2(last);
  const ben = prev ? BilAnalisi.beneish(prev, last) : null;
  const cfoLast = CF.length ? (CF[CF.length - 1].riportato?.cfo ?? CF[CF.length - 1].op.totale) : null;
  const pio = IP ? BilAnalisi.piotroski(IP, IL, cfoLast) : null;
  const all = BilAnalisi.allerta(last, IL, z2);
  // diagnosi
  const ctl = BilAnalisi.controlli(Rs, D);
  const az = ceo(Rs, Is, { sectorMargin: P.sectorMargin, wacc: dcf.error ? null : dcf.wacc, ev: dcf.error ? null : dcf.ev });
  const fo = Rs.length >= 2 ? forensic(Rs, Is, CF) : null;
  const yy = prev ? yoy(prev, last) : null;
  const gest = gestione(Rs, Is);
  const score = punteggio(Rs, Is, CF, z2, ctl.score);
  const valori = [...sint.comps.map(c => c.valore), rim?.valore, mc?.equity.p50];
  const aff = affidabilita({
    fonte: set.fonte || (data.sources?.some(s => s.kind === 'pdf') ? 'pdf' : 'xbrl'),
    consensusConf: set.consensus ?? null,
    controlli: ctl,
    nAnni: Rs.length,
    dcfOk: !dcf.error,
    valori,
    lastAgg: IL.aggregati,
  });
  return {
    data: D,
    Rs,
    Is,
    CF,
    PFN,
    P,
    fonti,
    S,
    ateco,
    settoreKey: S.key,
    fin: Rs.map(BilAnalisi.finanziario),
    fun: Rs.map(R => BilAnalisi.funzionale(R)),
    va: Rs.map(BilAnalisi.valoreAggiunto),
    norm,
    ebitdaV,
    dcf,
    sens,
    mc,
    mult,
    nav,
    sint,
    apv,
    rim,
    misto,
    gw,
    ponte,
    inv,
    z1,
    z2,
    ben,
    pio,
    all,
    ctl,
    az,
    fo,
    yy,
    gest,
    score,
    aff,
    fat: fattori(Rs, CF),
  };
}

/* ---------- cosa pesa sul risultato e sulla cassa (senza soglie né obiettivi: solo direzione e peso relativo) ---------- */
function fattori(Rs, CF) {
  const R = Rs[Rs.length - 1],
    P = Rs[Rs.length - 2];
  const livello = rel => (rel >= 0.5 ? 'molto' : rel >= 0.2 ? 'abbastanza' : 'poco');
  // tiene le voci che contano, ordinate per peso; il peso è relativo alla voce più grande del gruppo
  const ordina = (list, base) => {
    const max = Math.max(0, ...list.map(x => Math.abs(x.v)));
    const out = list
      .filter(x => Number.isFinite(x.v) && max > 0 && Math.abs(x.v) >= Math.max(max * 0.03, Math.abs(base || 0) * 0.0005))
      .map(x => ({ ...x, segno: x.v >= 0 ? 1 : -1, rel: Math.abs(x.v) / max, livello: livello(Math.abs(x.v) / max), testo: x.v >= 0 ? x.pos : x.neg }))
      .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    out.forEach(x => {
      delete x.pos;
      delete x.neg;
    });
    return out;
  };
  const res = { y0: P ? P.year : null, y1: R.year, risultato: null, cassa: null, costi: null, sintesi: [] };
  // 1. che cosa ha fatto cambiare l'utile rispetto all'anno prima (la somma delle voci è la variazione dell'utile)
  if (P && P.vdp > 0) {
    const k = R.vdp / P.vdp,
      vaM = P.valoreAggiunto / P.vdp;
    const prop = (cR, cP) => -(cR - cP * k); // il costo rispetto a quanto sarebbe stato crescendo come le vendite
    const L = [
      {
        key: 'ricavi',
        label: 'Vendite',
        v: (R.vdp - P.vdp) * vaM,
        pos: 'Le vendite sono cresciute e hanno portato più margine.',
        neg: 'Le vendite sono calate e si è perso margine.',
      },
      {
        key: 'consumi',
        label: 'Materie prime e merci',
        v: prop(R.consumi, P.consumi),
        pos: 'In proporzione alle vendite, materie prime e merci costano meno dell’anno prima.',
        neg: 'In proporzione alle vendite, materie prime e merci costano più dell’anno prima.',
      },
      {
        key: 'servizi',
        label: 'Servizi, affitti e noleggi',
        v: prop(R.servizi + R.godimento, P.servizi + P.godimento),
        pos: 'In proporzione alle vendite, servizi, affitti e noleggi costano meno dell’anno prima.',
        neg: 'In proporzione alle vendite, servizi, affitti e noleggi costano più dell’anno prima.',
      },
      {
        key: 'oneriDiversi',
        label: 'Altri costi di gestione',
        v: prop(R.oneriDiversi, P.oneriDiversi),
        pos: 'Gli altri costi di gestione pesano meno, in proporzione alle vendite.',
        neg: 'Gli altri costi di gestione pesano di più, in proporzione alle vendite.',
      },
      {
        key: 'personale',
        label: 'Personale',
        v: -(R.personale - P.personale),
        pos: 'Il costo del personale è sceso.',
        neg: 'Il costo del personale è aumentato.',
      },
      {
        key: 'ammortamenti',
        label: 'Ammortamenti, svalutazioni e accantonamenti',
        v: -(R.ammSval + R.accantonamenti - (P.ammSval + P.accantonamenti)),
        pos: 'Ammortamenti, svalutazioni e accantonamenti sono diminuiti.',
        neg: 'Ammortamenti, svalutazioni e accantonamenti sono aumentati: spesso è l’effetto di investimenti recenti o di prudenza su crediti e rischi.',
      },
      {
        key: 'finanza',
        label: 'Interessi e gestione finanziaria',
        v: R.gestFin + R.rettifiche - (P.gestFin + P.rettifiche),
        pos: 'La gestione finanziaria pesa meno: meno interessi o più proventi.',
        neg: 'La gestione finanziaria pesa di più: più interessi o meno proventi.',
      },
      {
        key: 'imposte',
        label: 'Imposte',
        v: -(R.imposte - P.imposte),
        pos: 'Le imposte sono diminuite.',
        neg: 'Le imposte sono aumentate (di solito perché è cresciuto l’utile).',
      },
    ];
    res.risultato = ordina(L, R.vdp);
    const d = R.utile - P.utile,
      up = res.risultato.filter(x => x.segno > 0),
      dn = res.risultato.filter(x => x.segno < 0);
    const low = s => s[0].toLowerCase() + s.slice(1);
    if (res.risultato.length)
      res.sintesi.push(
        `Rispetto al ${P.year} il risultato ${Math.abs(d) < Math.max(1, Math.abs(P.utile) * 0.02) ? 'è rimasto quasi invariato' : d > 0 ? 'è migliorato' : 'è peggiorato'}.` +
          (up.length ? ` Ha aiutato soprattutto: ${low(up[0].label)}${up[1] ? ', poi ' + low(up[1].label) : ''}.` : '') +
          (dn.length ? ` Ha pesato di più: ${low(dn[0].label)}${dn[1] ? ', poi ' + low(dn[1].label) : ''}.` : ''),
      );
  }
  // 2. da dove arriva e dove va la cassa nell'ultimo esercizio (la somma è la variazione della liquidità)
  const c = CF[CF.length - 1];
  if (c) {
    const L = [
      {
        key: 'gestione',
        label: 'Gestione (utile più ammortamenti e accantonamenti)',
        v: c.op.primaCcn,
        pos: 'La gestione ha prodotto cassa.',
        neg: 'La gestione ha consumato cassa.',
      },
      {
        key: 'crediti',
        label: 'Crediti verso clienti',
        v: c.op.crediti,
        pos: 'I crediti verso clienti sono scesi: si è incassato di più.',
        neg: 'I crediti verso clienti sono cresciuti: più soldi restano da incassare.',
      },
      {
        key: 'rimanenze',
        label: 'Magazzino',
        v: c.op.rimanenze,
        pos: 'Il magazzino si è ridotto e ha liberato cassa.',
        neg: 'Il magazzino è cresciuto e ha assorbito cassa.',
      },
      {
        key: 'fornitori',
        label: 'Debiti verso fornitori',
        v: c.op.fornitori,
        pos: 'I debiti verso fornitori sono cresciuti: i fornitori finanziano una parte maggiore dell’attività.',
        neg: 'I debiti verso fornitori sono scesi: i fornitori sono stati pagati prima o di più.',
      },
      {
        key: 'altro',
        label: 'Altri crediti e debiti di gestione',
        v: c.op.altriCrediti + c.op.altriDebiti + c.op.ratei,
        pos: 'Le altre voci di gestione (crediti e debiti diversi, ratei) hanno liberato cassa.',
        neg: 'Le altre voci di gestione (crediti e debiti diversi, ratei) hanno assorbito cassa.',
      },
      {
        key: 'investimenti',
        label: 'Investimenti',
        v: c.inv.totale,
        pos: 'Le cessioni di beni e partecipazioni hanno liberato cassa.',
        neg: 'Gli investimenti hanno assorbito cassa.',
      },
      {
        key: 'debiti',
        label: 'Finanziamenti di banche e soci',
        v: c.fi.debitiFinanziari,
        pos: 'Nuovi finanziamenti hanno portato cassa.',
        neg: 'Il rimborso dei finanziamenti ha assorbito cassa.',
      },
      {
        key: 'soci',
        label: 'Capitale e dividendi',
        v: c.fi.capitale,
        pos: 'I soci hanno versato capitale.',
        neg: 'La distribuzione di utili o riserve ha assorbito cassa.',
      },
    ];
    res.cassa = ordina(L, R.ricavi);
    const dn = res.cassa.filter(x => x.segno < 0),
      up = res.cassa.filter(x => x.segno > 0);
    if (res.cassa.length)
      res.sintesi.push(
        `Nel ${R.year} la liquidità ${Math.abs(c.delta) < Math.max(1, R.ricavi * 0.002) ? 'è rimasta quasi invariata' : c.delta > 0 ? 'è aumentata' : 'è diminuita'}.` +
          (up.length ? ` La fonte principale: ${up[0].label.toLowerCase()}.` : '') +
          (dn.length ? ` L’uscita principale: ${dn[0].label.toLowerCase()}.` : ''),
      );
  }
  // 3. su cosa si spendono i ricavi nell'ultimo esercizio (quanto pesa ogni voce, dalla più grande)
  if (R.vdp > 0) {
    const L = [
      ['Materie prime e merci', R.consumi],
      ['Servizi, affitti e noleggi', R.servizi + R.godimento],
      ['Personale', R.personale],
      ['Ammortamenti, svalutazioni e accantonamenti', R.ammSval + R.accantonamenti],
      ['Altri costi di gestione', R.oneriDiversi],
      ['Interessi e gestione finanziaria', Math.max(0, -(R.gestFin + R.rettifiche))],
      ['Imposte', Math.max(0, R.imposte)],
    ].map(([label, v]) => ({ label, v: -Math.max(0, v || 0), pos: '', neg: '' }));
    res.costi = ordina(L, R.vdp).map((x, i) => ({
      ...x,
      testo:
        i === 0
          ? 'È la voce che assorbe la parte più grande dei ricavi.'
          : x.livello === 'molto'
            ? 'Pesa in modo importante sui ricavi.'
            : x.livello === 'abbastanza'
              ? 'Ha un peso intermedio.'
              : 'Pesa poco.',
    }));
    res.esito = R.utile >= 0 ? 'Dopo tutti i costi resta un utile.' : 'I costi superano i ricavi: l’esercizio chiude in perdita.';
  }
  return res;
}

export const BilRun = { run, normalizzazione, ceo, forensic, yoy, gestione, punteggio, affidabilita, fattori };
