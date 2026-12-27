import { clamp } from './avvio.js';
import { allerta, altmanZ1, altmanZ2, beneish, consensus, controlli, eur, flussi, fmt1, indici, pct, piotroski } from './bil-analisi/indici-controlli.js';
import { BilancioKit } from './bilancio-kit.js';
/* =====================================================================
   Analisi di bilancio — il motore (dal progetto DeltaFinance, riscritto per girare nel browser).
   1) lettura: dal file XBRL per concetto della tassonomia, dal PDF per voce (schema OIC, art. 2424 e 2425 c.c.);
   2) i numeri di ogni esercizio in un unico modello (con le stime dichiarate quando il bilancio è abbreviato);
   3) riclassificazioni, indici, flussi di cassa, rischio e salute finanziaria, controlli di coerenza.
   Valutazione e diagnosi stanno in analisi-valuta.js e analisi-diagnosi.js.
   ===================================================================== */
export const fin = v => v != null && v !== '' && Number.isFinite(+v);
export const N = v => (fin(v) ? +v : null);
export const z = v => (fin(v) ? +v : 0);
const sum = (...a) => {
  let s = 0,
    any = false;
  for (const v of a)
    if (fin(v)) {
      s += +v;
      any = true;
    }
  return any ? s : null;
};
export const div = (a, b) => (fin(a) && fin(b) && +b !== 0 ? a / b : null);
const median = xs => {
  const s = xs
    .filter(fin)
    .map(Number)
    .sort((a, b) => a - b);
  if (!s.length) return null;
  const n = s.length;
  return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const yearOf = s => {
  const m = String(s || '').match(/(19|20)\d{2}/g);
  return m ? +m[m.length - 1] : null;
};

/* ================= 1. lettura dal file XBRL (concetti della tassonomia itcc-ci) ================= */
const XS = {
  creditiSoci: 'TotaleCreditiVersoSociVersamentiAncoraDovuti',
  immImm: 'TotaleImmobilizzazioniImmateriali',
  avviamento: 'ImmobilizzazioniImmaterialiAvviamento',
  immMat: 'TotaleImmobilizzazioniMateriali',
  terreni: 'ImmobilizzazioniMaterialiTerreniFabbricati',
  immFin: 'TotaleImmobilizzazioniFinanziarie',
  immFinCrediti: 'ImmobilizzazioniFinanziarieCreditiTotaleCrediti',
  totImm: 'TotaleImmobilizzazioni',
  rimanenze: 'TotaleRimanenze',
  immVendita: 'ImmobilizzazioniMaterialiDestinateAllaVendita',
  impAnticipate: 'CreditiImposteAnticipateTotaleImposteAnticipate',
  crediti: 'TotaleCrediti',
  crEntro: 'CreditiEsigibiliEntroEsercizioSuccessivo',
  crOltre: 'CreditiEsigibiliOltreEsercizioSuccessivo',
  attFin: 'TotaleAttivitaFinanziarieNonCostituisconoImmobilizzazioni',
  liquidita: 'TotaleDisponibilitaLiquide',
  totCirc: 'TotaleAttivoCircolante',
  rateiAtt: 'AttivoRateiRisconti',
  totAttivo: 'TotaleAttivo',
  pnCons: 'TotalePatrimonioNettoConsolidato',
  pnTerzi: 'PatrimonioNettoTerziTotalePatrimonioNettoTerzi',
  capitale: 'PatrimonioNettoCapitale',
  utilePortati: 'PatrimonioNettoUtiliPerditePortatiNuovo',
  utileSp: 'PatrimonioNettoUtilePerditaEsercizio',
  pn: 'TotalePatrimonioNetto',
  fondiQuiescenza: 'FondiRischiOneriTrattamentoQuiescenzaObblighiSimili',
  fondiImposte: 'FondiRischiOneriImposteAncheDifferite',
  fondiDerivati: 'FondiRischiOneriStrumentiFinanziariDerivatiPassivi',
  fondiAltri: 'FondiRischiOneriAltri',
  fondi: 'TotaleFondiRischiOneri',
  tfr: 'TrattamentoFineRapportoLavoroSubordinato',
  debiti: 'TotaleDebiti',
  debEntro: 'DebitiEsigibiliEntroEsercizioSuccessivo',
  debOltre: 'DebitiEsigibiliOltreEsercizioSuccessivo',
  rateiPass: 'PassivoRateiRisconti',
  totPassivo: 'TotalePassivo',
  ricavi: 'ValoreProduzioneRicaviVenditePrestazioni',
  varRim23: 'ValoreProduzioneVariazioniRimanenzeProdottiCorsoLavorazioneSemilavoratiFinitiLavoriCorsoOrdinazione',
  varRim2: 'ValoreProduzioneVariazioniRimanenzeProdottiCorsoLavorazioneSemilavoratiFiniti',
  varRim3: 'ValoreProduzioneVariazioniLavoriCorsoOrdinazione',
  incrImm: 'ValoreProduzioneIncrementiImmobilizzazioniLavoriInterni',
  altriRicavi: 'ValoreProduzioneAltriRicaviProventiTotaleAltriRicaviProventi',
  contributi: 'ValoreProduzioneAltriRicaviProventiContributiContoEsercizio',
  vdp: 'TotaleValoreProduzione',
  materie: 'CostiProduzioneMateriePrimeSussidiarieConsumoMerci',
  servizi: 'CostiProduzioneServizi',
  godimento: 'CostiProduzioneGodimentoBeniTerzi',
  personale: 'CostiProduzionePersonaleTotaleCostiPersonale',
  salari: 'CostiProduzionePersonaleSalariStipendi',
  oneriSociali: 'CostiProduzionePersonaleOneriSociali',
  persAltri: 'CostiProduzionePersonaleTrattamentoFineRapportoTrattamentoQuiescenzaAltriCostiPersonale',
  tfrCosto: 'CostiProduzionePersonaleTrattamentoFineRapporto',
  persQuiesc: 'CostiProduzionePersonaleTrattamentoQuiescenzaSimili',
  persAltriCosti: 'CostiProduzionePersonaleAltriCosti',
  ammImm: 'CostiProduzioneAmmortamentiSvalutazioniAmmortamentoImmobilizzazioniImmateriali',
  ammMat: 'CostiProduzioneAmmortamentiSvalutazioniAmmortamentoImmobilizzazioniMateriali',
  svalImm: 'CostiProduzioneAmmortamentiSvalutazioniAltreSvalutazioniImmobilizzazioni',
  ammAbc: 'CostiProduzioneAmmortamentiSvalutazioniAmmortamentoImmobilizzazioniImmaterialiMaterialiAltreSvalutazioniImmobilizzazioni',
  svalCrediti: 'CostiProduzioneAmmortamentiSvalutazioniSvalutazioniCreditiCompresiAttivoCircolanteDisponibilitaLiquide',
  ammSval: 'CostiProduzioneAmmortamentiSvalutazioniTotaleAmmortamentiSvalutazioni',
  varRimMat: 'CostiProduzioneVariazioniRimanenzeMateriePrimeSussidiarieConsumoMerci',
  accRischi: 'CostiProduzioneAccantonamentiRischi',
  altriAcc: 'CostiProduzioneAltriAccantonamenti',
  oneriDiversi: 'CostiProduzioneOneriDiversiGestione',
  costiProd: 'TotaleCostiProduzione',
  diffAB: 'DifferenzaValoreCostiProduzione',
  provPart: 'ProventiOneriFinanziariProventiPartecipazioniTotaleProventiPartecipazioni',
  altriProvFin: 'ProventiOneriFinanziariAltriProventiFinanziariTotaleAltriProventiFinanziari',
  oneriFin: 'ProventiOneriFinanziariInteressiAltriOneriFinanziariTotaleInteressiAltriOneriFinanziari',
  cambi: 'ProventiOneriFinanziariUtiliPerditeCambi',
  totFin: 'TotaleProventiOneriFinanziari',
  rettifiche: 'TotaleRettificheValoreAttivitaPassivitaFinanziarie',
  ante: 'RisultatoPrimaImposte',
  imposte: 'ImposteRedditoEsercizioCorrentiDifferiteAnticipateTotaleImposteRedditoEsercizioCorrentiDifferiteAnticipate',
  utile: 'UtilePerditaEsercizio',
  // nota integrativa e rendiconto finanziario
  dipendenti: 'TotaleDipendentiNumeroMedio',
  compensiAmm: 'AmministratoriCompensi',
  rfCfo: 'FlussoFinanziarioAttivitaOperativa',
  rfInv: 'FlussoFinanziarioAttivitaInvestimento',
  rfFin: 'FlussoFinanziarioAttivitaFinanziamento',
  rfDelta: 'IncrementoDecrementoDisponibilitaLiquide',
  rfCapexMat: 'FlussiFinanziariDerivantiAttivitaInvestimentoImmobilizzazioniMaterialiInvestimenti',
  rfCapexImm: 'FlussiFinanziariDerivantiAttivitaInvestimentoImmobilizzazioniImmaterialiInvestimenti',
  rfPlus: 'FlussiFinanziariDerivantiAttivitaOperativaMetodoIndirettoPlusvalenzeminusvalenzeDerivantiCessioneAttivita',
  niCapexImm: 'VariazioniEsercizioIncrementiAcquisizioniTotaleImmobilizzazioniImmateriali',
  niCapexMat: 'VariazioniEsercizioIncrementiAcquisizioniTotaleImmobilizzazioniMateriali',
};
// voci con «esigibili entro / oltre l'esercizio successivo» (crediti C.II e debiti D)
const CRED = [
  ['crClienti', 'CreditiVersoClienti', 'CreditiVersoClienti'],
  ['crControllate', 'CreditiVersoImpreseControllate', 'CreditiVersoImpreseControllate'],
  ['crCollegate', 'CreditiVersoImpreseCollegate', 'CreditiVersoImpreseCollegate'],
  ['crControllanti', 'CreditiVersoControllanti', 'CreditiVersoImpreseControllanti'],
  ['crSottoposte', 'CreditiVersoImpreseSottoposteControlloControllanti', 'CreditiVersoImpreseSottoposteControlloControllanti'],
  ['crTributari', 'CreditiCreditiTributari', 'CreditiTributari'],
  ['crAltri', 'CreditiVersoAltri', 'CreditiVersoAltri'],
];
const DEBT = [
  ['obbligazioni', 'DebitiObbligazioni'],
  ['obbConv', 'DebitiObbligazioniConvertibili'],
  ['debSoci', 'DebitiDebitiVersoSociFinanziamenti'],
  ['debBanche', 'DebitiDebitiVersoBanche'],
  ['debAltriFin', 'DebitiDebitiVersoAltriFinanziatori'],
  ['acconti', 'DebitiAcconti'],
  ['debFornitori', 'DebitiDebitiVersoFornitori'],
  ['debTitoli', 'DebitiDebitiRappresentatiTitoliCredito'],
  ['debControllate', 'DebitiDebitiVersoImpreseControllate'],
  ['debCollegate', 'DebitiDebitiVersoImpreseCollegate'],
  ['debControllanti', 'DebitiDebitiVersoControllanti'],
  ['debSottoposte', 'DebitiDebitiVersoImpreseSottoposteControlloControllanti'],
  ['debTributari', 'DebitiDebitiTributari'],
  ['debPrevidenza', 'DebitiDebitiVersoIstitutiPrevidenzaSicurezzaSociale'],
  ['debAltri', 'DebitiAltriDebiti'],
];

function fromXbrl(D, name = '') {
  if (typeof D.num !== 'function') throw new Error('XBRL: lettura dei valori non disponibile');
  const concepts = new Set(D.concepts());
  const cur = {},
    prev = {};
  const put = (k, c) => {
    const r = D.num(c);
    if (!r) return;
    if (r.cur != null) cur[k] = r.cur;
    if (r.prev != null) prev[k] = r.prev;
  };
  for (const [k, c] of Object.entries(XS)) put(k, c);
  const totalOf = p => [...concepts].find(c => c.startsWith(p + 'Totale'));
  for (const [k, p, vp] of CRED) {
    const t = totalOf(p);
    if (t) put(k, t);
    put(k + 'Entro', p + 'EsigibiliEntroEsercizioSuccessivo');
    put(k + 'Oltre', p + 'EsigibiliOltreEsercizioSuccessivo');
    // nota integrativa (bilancio abbreviato): valore di inizio esercizio = fine − variazione
    const vr = D.num(vp + 'IscrittiAttivoCircolanteVariazioneEsercizio');
    if (vr && cur[k] != null && prev[k] == null && vr.cur != null) prev[k] = cur[k] - vr.cur;
  }
  for (const [k, p] of DEBT) {
    const t = totalOf(p);
    if (t) put(k, t);
    put(k + 'Entro', p + 'EsigibiliEntroEsercizioSuccessivo');
    put(k + 'Oltre', p + 'EsigibiliOltreEsercizioSuccessivo');
    const vr = D.num(p.replace(/^Debiti/, '') + 'VariazioneEsercizio');
    if (vr && cur[k] != null && prev[k] == null && vr.cur != null) prev[k] = cur[k] - vr.cur;
  }
  if (cur.pnCons != null) cur.pn = cur.pnCons;
  if (prev.pnCons != null) prev.pn = prev.pnCons;
  // seconda lettura, per voce, dai prospetti: completa ciò che i concetti non danno e misura l'accordo tra le due
  let cons = null;
  try {
    const m = typeof BilancioKit !== 'undefined' ? BilancioKit.fromXbrl(D) : null;
    if (m) {
      const r = fromRows(m.sections);
      const yc0 = yearOf(D.P?.cur?.end),
        yp0 = yearOf(D.P?.prev?.end) || (yc0 ? yc0 - 1 : null);
      cons = consensus({ [yc0]: cur, [yp0]: prev }, { [yc0]: r.cur, [yp0]: r.prev });
      for (const [o, t] of [
        [cur, r.cur],
        [prev, r.prev],
      ])
        for (const [k, v] of Object.entries(t)) if (o[k] == null) o[k] = v;
    }
  } catch (e) {
    console.warn('analisi: lettura per voce', e);
  }
  const txt = c => D.text?.(c);
  const yc = yearOf(D.P?.cur?.end),
    yp = yearOf(D.P?.prev?.end) || (yc ? yc - 1 : null);
  const years = [];
  if (yc) years.push({ year: yc, end: D.P.cur.end, v: cur });
  if (yp && Object.keys(prev).length > 8) years.push({ year: yp, end: D.P.prev.end, v: prev });
  const ateco = String(txt('DatiAnagraficiSettoreAttivitaPrevalenteAteco') || '').replace(/\D/g, '') || null;
  return {
    kind: 'xbrl',
    name,
    form: D.kindKey || '',
    formLabel: D.kind || 'Bilancio',
    company: D.info?.DatiAnagraficiDenominazione || '',
    cf: D.info?.DatiAnagraficiCodiceFiscale || '',
    sede: D.info?.DatiAnagraficiSede || '',
    legalForm: D.info?.DatiAnagraficiFormaGiuridica || '',
    ateco,
    capitaleSociale: N(D.num('DatiAnagraficiCapitaleSociale')?.cur),
    years,
    consensus: cons,
    consolidato: D.kindKey === 'cons',
  };
}

/* ================= 1b. lettura dalle voci del bilancio (PDF, anche scansionato) =================
     Segue la struttura degli schemi civilistici: lettere (A–E), numeri romani (I–X), numeri (1–21, 5-bis…),
     lettere minuscole (a–e) ed «esigibili entro / oltre». I totali si attribuiscono al livello che nominano. */
const NORM = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
const STOP = new Set(
  'e ed di del della dei delle degli da dal dalla al alla allo ai agli per in il lo la le i gli un una che non sul sulla sui su verso a'.split(' '),
);
const words = s =>
  NORM(s)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(' ')
    .filter(w => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
function codeOf(label) {
  const t = String(label || '').trim();
  let m;
  if ((m = t.match(/^([A-E])\s*[).]\s*(.*)$/)) && !/^[A-E]\.\d/.test(t)) return { lv: 'L', id: m[1], rest: m[2] };
  if ((m = t.match(/^(IX|IV|X|VI{0,3}|I{1,3})\s*(?:[-–—.)]\s*|\s+(?=[A-ZÀ-Ú]))(.+)$/))) return { lv: 'R', id: ROMAN[m[1].toLowerCase()], rest: m[2] };
  // numeri romani letti dall'OCR («| -», «Il -», «Ill -», «lV -»): solo se seguiti da un trattino
  if ((m = t.match(/^([IVXl|!1]{1,4})\s*[-–—]\s*(.+)$/)) && /[l|!1]/.test(m[1])) {
    const r = m[1].replace(/[l|!1]/g, 'I');
    if (ROMAN[r.toLowerCase()]) return { lv: 'R', id: ROMAN[r.toLowerCase()], rest: m[2] };
  }
  if ((m = t.match(/^(\d{1,2})\s*(?:[-–]\s*(bis|ter|quater))?\s*\)\s*(?:,\s*\d{1,2}\s*\)\s*)?(.*)$/i))) {
    const combo = /^\d{1,2}\s*\)\s*,\s*(\d{1,2})\s*\)/.exec(t);
    return { lv: 'N', id: m[1] + (m[2] ? '-' + m[2].toLowerCase() : ''), combo: combo ? combo[1] : null, rest: m[3] };
  }
  if ((m = t.match(/^([a-e])\s*(?:[-–]\s*bis)?\s*\)\s*(?:,\s*([a-e])\s*\)\s*)*(.*)$/))) {
    const all = [...t.matchAll(/(?:^|,\s*)([a-e])\s*(?:-\s*bis)?\s*\)/g)].map(x => x[1]);
    return { lv: 'S', id: m[1], all, rest: m[3] };
  }
  return null;
}
const ENTRO = /\b(esigibil[ei]\s+)?entro\s+(l'|l |i |il )?(esercizio|12 mesi|dodici mesi)|\bentro\s+l'esercizio successivo/;
const OLTRE = /\b(esigibil[ei]\s+)?oltre\s+(l'|l |i |il )?(esercizio|12 mesi|dodici mesi)|\boltre\s+l'esercizio successivo/;

// dove porta ciascun nodo dello schema
const SP_A = {
  'A': 'creditiSoci',
  'B': 'totImm',
  'B/1': 'immImm',
  'B/1/5': 'avviamento',
  'B/2': 'immMat',
  'B/2/1': 'terreni',
  'B/3': 'immFin',
  'B/3/2': 'immFinCrediti',
  'C': 'totCirc',
  'C/1': 'rimanenze',
  'C/2': 'crediti',
  'C/2/1': 'crClienti',
  'C/2/2': 'crControllate',
  'C/2/3': 'crCollegate',
  'C/2/4': 'crControllanti',
  'C/2/5': 'crSottoposte',
  'C/2/5-bis': 'crTributari',
  'C/2/5-ter': 'impAnticipate',
  'C/2/5-quater': 'crAltri',
  'C/3': 'attFin',
  'C/4': 'liquidita',
  'D': 'rateiAtt',
};
const SP_P = {
  'A': 'pn',
  'A/1': 'capitale',
  'A/8': 'utilePortati',
  'A/9': 'utileSp',
  'B': 'fondi',
  'B/1': 'fondiQuiescenza',
  'B/2': 'fondiImposte',
  'B/3': 'fondiDerivati',
  'B/4': 'fondiAltri',
  'C': 'tfr',
  'D': 'debiti',
  'D/1': 'obbligazioni',
  'D/2': 'obbConv',
  'D/3': 'debSoci',
  'D/4': 'debBanche',
  'D/5': 'debAltriFin',
  'D/6': 'acconti',
  'D/7': 'debFornitori',
  'D/8': 'debTitoli',
  'D/9': 'debControllate',
  'D/10': 'debCollegate',
  'D/11': 'debControllanti',
  'D/11-bis': 'debSottoposte',
  'D/12': 'debTributari',
  'D/13': 'debPrevidenza',
  'D/14': 'debAltri',
  'E': 'rateiPass',
};
const CE = {
  'A': 'vdp',
  'A/1': 'ricavi',
  'A/2': 'varRim2',
  'A/3': 'varRim3',
  'A/4': 'incrImm',
  'A/5': 'altriRicavi',
  'B': 'costiProd',
  'B/6': 'materie',
  'B/7': 'servizi',
  'B/8': 'godimento',
  'B/9': 'personale',
  'B/9/a': 'salari',
  'B/9/b': 'oneriSociali',
  'B/9/c': 'tfrCosto',
  'B/10': 'ammSval',
  'B/10/a': 'ammImm',
  'B/10/b': 'ammMat',
  'B/10/c': 'svalImm',
  'B/10/d': 'svalCrediti',
  'B/11': 'varRimMat',
  'B/12': 'accRischi',
  'B/13': 'altriAcc',
  'B/14': 'oneriDiversi',
  'C': 'totFin',
  'C/15': 'provPart',
  'C/16': 'altriProvFin',
  'C/17': 'oneriFin',
  'C/17-bis': 'cambi',
  'D': 'rettifiche',
  '20': 'imposte',
  '21': 'utile',
};
const ROW_KEYS = new Set([...Object.values(SP_A), ...Object.values(SP_P), ...Object.values(CE)]);

// nel conto economico i totali di C e D non sono somme dei figli (gli oneri si sottraggono)
const NOSUM = new Set(['E|C', 'E|D']);
const EO_KEY = { crediti: 'cr', debiti: 'deb' };
function fromRows(sections) {
  const nodes = new Map(); // «lato|percorso» → { cur, prev, prio }
  const special = { cur: {}, prev: {} },
    sprio = {};
  const rec = (k, row, prio) => {
    if (row.cur == null && row.prev == null) return;
    const o = nodes.get(k);
    if (o && o.prio > prio) return;
    nodes.set(k, { cur: row.cur ?? null, prev: row.prev ?? null, prio });
  };
  const put = (key, row, prio) => {
    if (row.cur == null && row.prev == null) return;
    if (sprio[key] != null && sprio[key] > prio) return;
    sprio[key] = prio;
    special.cur[key] = row.cur ?? undefined;
    special.prev[key] = row.prev ?? undefined;
  };
  for (const sec of sections) {
    const isSP = /patrimoniale/i.test(sec.title),
      isCE = /economico/i.test(sec.title);
    if (!isSP && !isCE) continue;
    let side = isSP ? 'A' : 'E';
    let L = null,
      R = null,
      Nn = null,
      S = null,
      names = {};
    const path = (l = L, r = R, n = Nn, s = S) => [l, r, n, s].filter(x => x != null).join('/');
    const K = p => side + '|' + p;
    const reset = () => {
      L = R = Nn = S = null;
      names = {};
    };
    for (const row of sec.rows) {
      const lab = String(row.label || '').trim();
      if (!lab) continue;
      const nl = NORM(lab);
      const has = row.cur != null || row.prev != null;
      if (isSP && /^(stato patrimoniale\s*[-–]?\s*)?attivo$/.test(nl)) {
        side = 'A';
        reset();
        continue;
      }
      if (isSP && /^(stato patrimoniale\s*[-–]?\s*)?passivo( e patrimonio netto)?$/.test(nl)) {
        side = 'P';
        reset();
        continue;
      }
      if (isSP && /^totale (dell')?attivo(?! circolante)\b/.test(nl)) {
        put('totAttivo', row, 9);
        side = 'P';
        reset();
        continue;
      }
      if (isSP && /^totale (del )?passivo\b/.test(nl)) {
        put('totPassivo', row, 9);
        continue;
      }
      if (isCE && /^differenza (tra )?(il )?valore e (i )?costi/.test(nl)) {
        put('diffAB', row, 9);
        reset();
        continue;
      }
      if (isCE && /^risultato prima delle imposte/.test(nl)) {
        put('ante', row, 9);
        reset();
        continue;
      }
      if (isSP && /^immobilizzazioni materiali destinate alla vendita/.test(nl)) {
        put('immVendita', row, 9);
        continue;
      }
      const c = codeOf(lab);
      if (c) {
        if (c.lv === 'L') {
          if (isSP && side === 'A' && ((c.id === 'A' && /patrimonio netto/.test(NORM(c.rest))) || (L && c.id < L && !/crediti verso soci/.test(NORM(c.rest)))))
            side = 'P';
          L = c.id;
          R = Nn = S = null;
          names = { L: c.rest };
        } else if (c.lv === 'R') {
          R = c.id;
          Nn = S = null;
          names.R = c.rest;
          names.N = names.S = null;
        } else if (c.lv === 'N') {
          if (isCE) {
            const k = parseInt(c.id, 10),
              nL = k <= 5 ? 'A' : k <= 14 ? 'B' : k <= 17 ? 'C' : k <= 19 ? 'D' : null;
            if (nL !== L)
              names = {
                L: {
                  A: 'Valore della produzione',
                  B: 'Costi della produzione',
                  C: 'Proventi e oneri finanziari',
                  D: 'Rettifiche di valore di attività e passività finanziarie',
                }[nL],
              };
            L = nL;
            R = null;
          }
          Nn = c.id;
          S = null;
          names.N = c.rest;
          names.S = null;
          if (isCE && c.combo) {
            if (c.id === '2') put('varRim23', row, 5);
            continue;
          } // «2), 3) variazioni…»
        } else if (c.lv === 'S') {
          if (c.all && c.all.length > 1) {
            // «c), d), e)» o «a), b), c)»: voce aggregata del bilancio abbreviato
            if (isCE && L === 'B' && Nn === '9') put('persAltri', row, 5);
            if (isCE && L === 'B' && Nn === '10') put('ammAbc', row, 5);
            S = '*';
            continue;
          }
          S = c.id;
          names.S = c.rest;
        }
        if (has) {
          const eo = ENTRO.test(nl) ? 'Entro' : OLTRE.test(nl) ? 'Oltre' : '';
          rec(K(path() + (eo ? '/' + eo : '')), row, eo ? 6 : 5);
        }
        continue;
      }
      if (/^totale\b/.test(nl)) {
        if (!has) continue;
        const tw = new Set(words(nl.replace(/^totale\s+/, '')));
        const cands = [
          ['S', names.S, S, path()],
          ['N', names.N, Nn, path(L, R, Nn, null)],
          ['R', names.R, R, path(L, R, null, null)],
          ['L', names.L, L, path(L, null, null, null)],
        ];
        let p = null;
        for (const [, nm, lvl, pp] of cands) {
          if (nm == null || lvl == null || lvl === '*') continue;
          const w = words(nm);
          if (w.length && w.every(x => tw.has(x) || [...tw].some(t => t.slice(0, 6) === x.slice(0, 6)))) {
            p = pp;
            break;
          }
        }
        if (isCE && /^totale (delle )?imposte/.test(nl)) p = '20';
        if (!p) {
          if (isSP && /patrimonio netto/.test(nl)) p = 'A';
          else if (isSP && /fondi per rischi/.test(nl)) p = 'B';
          else if (isSP && /^totale debiti$/.test(nl)) p = 'D';
          else if (isSP && side === 'A' && /^totale crediti$/.test(nl)) p = 'C/2';
          else if (isCE && /valore della produzione/.test(nl)) p = 'A';
          else if (isCE && /costi della produzione/.test(nl)) p = 'B';
          else if (isCE && /proventi e oneri finanziari/.test(nl)) p = 'C';
          else if (isCE && /rettifiche di valore/.test(nl)) p = 'D';
        }
        if (p) rec(K(p), row, 8);
        continue;
      }
      if (ENTRO.test(nl) || OLTRE.test(nl)) {
        if (has) rec(K((Nn != null && S !== '*' ? path(L, R, Nn, null) : path(L, R, null, null)) + '/' + (ENTRO.test(nl) ? 'Entro' : 'Oltre')), row, 6);
        continue;
      }
      if (!has) continue;
      if (isCE && /^(\d{2}\)\s*)?(utile|risultato) ?\(?(perdita)?\)? (netto )?dell'esercizio|^utile o perdita dell'esercizio/.test(nl)) {
        put('utile', row, 9);
        continue;
      }
      if (isCE && /^imposte sul reddito/.test(nl)) {
        rec(K('20'), row, 7);
        continue;
      }
      if (isCE && L === 'A' && Nn === '5' && /contributi in conto esercizio/.test(nl)) {
        put('contributi', row, 7);
        continue;
      }
      if (isSP && side === 'P' && L === 'A' && /utile \(?perdita\)? dell'esercizio/.test(nl)) {
        rec(K('A/9'), row, 7);
        continue;
      }
      if (isSP && side === 'A' && L === 'C' && !R) {
        // abbreviato senza numerazione
        const p = /^rimanenze/.test(nl)
          ? 'C/1'
          : /^crediti/.test(nl)
            ? 'C/2'
            : /^attivita finanziarie/.test(nl)
              ? 'C/3'
              : /^disponibilita liquide/.test(nl)
                ? 'C/4'
                : null;
        if (p) rec(K(p), row, 5);
      }
    }
  }
  // valore di ogni nodo: il suo importo, altrimenti la somma dei figli, altrimenti entro + oltre
  const kids = new Map();
  for (const k of nodes.keys()) {
    const i = k.lastIndexOf('/');
    if (i < 0) continue;
    const par = k.slice(0, i),
      last = k.slice(i + 1);
    if (last === 'Entro' || last === 'Oltre') continue;
    (kids.get(par) || kids.set(par, []).get(par)).push(k);
  }
  const memo = new Map();
  const resolve = k => {
    if (memo.has(k)) return memo.get(k);
    let r = nodes.get(k) || null;
    if (!r && !NOSUM.has(k)) {
      const ks = (kids.get(k) || []).map(resolve).filter(Boolean);
      if (ks.length)
        r = {
          cur: ks.some(x => x.cur != null) ? ks.reduce((s, x) => s + (x.cur || 0), 0) : null,
          prev: ks.some(x => x.prev != null) ? ks.reduce((s, x) => s + (x.prev || 0), 0) : null,
        };
      else {
        const e = nodes.get(k + '/Entro'),
          o = nodes.get(k + '/Oltre');
        if (e || o)
          r = {
            cur: e?.cur != null || o?.cur != null ? (e?.cur || 0) + (o?.cur || 0) : null,
            prev: e?.prev != null || o?.prev != null ? (e?.prev || 0) + (o?.prev || 0) : null,
          };
      }
    }
    memo.set(k, r);
    return r;
  };
  const out = { cur: {}, prev: {} };
  const assign = (key, r) => {
    if (!r) return;
    if (r.cur != null) out.cur[key] = r.cur;
    if (r.prev != null) out.prev[key] = r.prev;
  };
  for (const [side, map] of [
    ['A', SP_A],
    ['P', SP_P],
    ['E', CE],
  ])
    for (const [p, key] of Object.entries(map)) {
      assign(key, resolve(side + '|' + p));
      const ek = EO_KEY[key] || key;
      assign(ek + 'Entro', nodes.get(side + '|' + p + '/Entro'));
      assign(ek + 'Oltre', nodes.get(side + '|' + p + '/Oltre'));
    }
  for (const t of ['cur', 'prev']) for (const [k, v] of Object.entries(special[t])) if (v != null) out[t][k] = v;
  // i nomi del modello XBRL dove differiscono dallo schema
  for (const t of ['cur', 'prev']) {
    const o = out[t];
    if (o.liquidita == null && o.cash != null) o.liquidita = o.cash;
  }
  return out;
}

function fromModel(model, name = '', text = '') {
  const r = fromRows(model.sections);
  let yc = yearOf(model.cols?.[0]),
    yp = yearOf(model.cols?.[1]);
  let guessed = false;
  if (!yc) {
    const m = [
      ...String((model.subtitle || '') + ' ' + text).matchAll(
        /(?:31|30)[\/.\-\s](?:12|06|09|03)[\/.\-\s]((?:19|20)\d{2})|(?:31|30) (?:dicembre|giugno|settembre|marzo) ((?:19|20)\d{2})/gi,
      ),
    ].map(x => +(x[1] || x[2]));
    if (m.length) yc = Math.max(...m.filter(y => y <= new Date().getFullYear()));
    if (!yc) {
      yc = new Date().getFullYear() - 1;
      guessed = true;
    }
  }
  if (!yp) yp = yc - 1;
  const years = [{ year: yc, v: r.cur }];
  if (Object.keys(r.prev).length > 8) years.push({ year: yp, v: r.prev });
  const ateco = (String(text).match(/\bateco\b[^\d]{0,30}(\d{2}[.\s]?\d{2}(?:[.\s]?\d{1,2})?)/i) || [])[1]?.replace(/\D/g, '') || null;
  const capS = (String(text).match(/capitale sociale[^\d]{0,30}(?:euro|€|eur)?\s*([\d.]{4,}(?:,\d{2})?)/i) || [])[1];
  const cf = (String(text).match(/\b(?:codice fiscale|c\.?\s?f\.?|partita iva|p\.?\s?iva)[^\d]{0,20}(\d{11})\b/i) || [])[1] || '';
  return {
    kind: 'pdf',
    name,
    form: /abbreviat/i.test(text) ? 'abb' : /micro/i.test(text) ? 'micr' : '',
    formLabel: /abbreviat/i.test(text) ? 'Bilancio in forma abbreviata' : 'Bilancio',
    company: model.company || '',
    cf,
    ateco,
    capitaleSociale: capS ? +capS.replace(/\./g, '').replace(',', '.') : null,
    years,
    yearGuessed: guessed,
    consolidato: /consolidato/i.test(model.subtitle || ''),
  };
}

/* ================= 2. più bilanci → una serie di esercizi ================= */
const CORE = ['ricavi', 'totAttivo', 'pn', 'utile'];
function merge(files) {
  const sorted = [...files].sort((a, b) => (a.years[0]?.year || 0) - (b.years[0]?.year || 0));
  const byYear = new Map(),
    notes = [];
  for (const f of sorted) {
    f.years.forEach((y, i) => {
      const old = byYear.get(y.year);
      const own = i === 0; // l'esercizio «corrente» del suo bilancio
      if (old) {
        const diff = CORE.filter(k => fin(old.v[k]) && fin(y.v[k]) && Math.abs(old.v[k] - y.v[k]) > Math.max(2, Math.abs(y.v[k]) * 0.005));
        if (diff.length)
          notes.push({
            year: y.year,
            text: `Per il ${y.year} «${f.name}» riporta importi diversi da «${old.src}» (${diff.map(k => LABEL[k] || k).join(', ')}): uso i dati ${own ? 'del bilancio ' + y.year : 'riesposti nel bilancio più recente'}.`,
          });
        // il bilancio più recente riespone l'anno precedente per renderlo comparabile: vale quello
        byYear.set(y.year, { year: y.year, v: { ...old.v, ...y.v }, src: f.name, own: own || old.own });
      } else byYear.set(y.year, { year: y.year, v: { ...y.v }, src: f.name, own });
    });
  }
  const years = [...byYear.values()].sort((a, b) => a.year - b.year);
  const last = sorted[sorted.length - 1] || {};
  const pick = k =>
    [...sorted]
      .reverse()
      .map(f => f[k])
      .find(x => x);
  return {
    company: pick('company') || '',
    cf: pick('cf') || '',
    sede: pick('sede') || '',
    legalForm: pick('legalForm') || '',
    ateco: pick('ateco') || null,
    capitaleSociale: pick('capitaleSociale') ?? null,
    form: last.form || '',
    formLabel: last.formLabel || '',
    consolidato: sorted.some(f => f.consolidato),
    sources: sorted.map(f => ({ name: f.name, kind: f.kind, years: f.years.map(y => y.year) })),
    yearGuessed: sorted.some(f => f.yearGuessed),
    years,
    notes,
  };
}

/* ================= 3. il modello di un esercizio: voci complete, stime dichiarate ================= */
export const LABEL = {
  ricavi: 'ricavi',
  totAttivo: 'totale attivo',
  pn: 'patrimonio netto',
  utile: 'utile',
  crClienti: 'crediti verso clienti',
  debBanche: 'debiti verso banche',
  debFornitori: 'debiti verso fornitori',
  debFin: 'debiti finanziari',
  personale: 'costo del personale',
  amm: 'ammortamenti',
};
const DEBT_KEYS = DEBT.map(d => d[0]),
  CRED_KEYS = CRED.map(c => c[0]);
const FIN_DEBT = ['obbligazioni', 'obbConv', 'debBanche', 'debAltriFin'];
function year(raw, opts = {}) {
  const v = raw.v,
    est = {};
  const g = k => N(v[k]);
  const R = { year: raw.year, src: raw.src };
  // —— attivo ——
  R.creditiSoci = z(g('creditiSoci'));
  R.immImm = z(g('immImm'));
  R.immMat = z(g('immMat'));
  R.immFin = z(g('immFin'));
  R.avviamento = z(g('avviamento'));
  R.terreni = z(g('terreni'));
  R.totImm = g('totImm') ?? R.immImm + R.immMat + R.immFin;
  if (!g('immImm') && !g('immMat') && !g('immFin') && g('totImm')) {
    R.immMat = g('totImm');
    est.immMat = 'Le immobilizzazioni non sono suddivise: considerate tutte materiali.';
  }
  R.rimanenze = z(g('rimanenze'));
  R.immVendita = z(g('immVendita'));
  const crSum = sum(...CRED_KEYS.map(g), g('impAnticipate'));
  R.crediti = g('crediti') ?? crSum ?? sum(g('crEntro'), g('crOltre')) ?? 0;
  R.crGruppo = z(sum(g('crControllate'), g('crCollegate'), g('crControllanti'), g('crSottoposte')));
  R.crTributari = z(g('crTributari'));
  R.impAnticipate = z(g('impAnticipate'));
  R.crAltri = z(g('crAltri'));
  if (g('crClienti') != null) R.crClienti = g('crClienti');
  else if (crSum != null && crSum > 0) R.crClienti = 0;
  else {
    R.crClienti = g('crEntro') ?? R.crediti;
    if (R.crClienti)
      est.crClienti = 'Nel bilancio abbreviato i crediti non sono suddivisi per natura: come crediti verso clienti uso quelli esigibili entro l’esercizio.';
  }
  R.crOltre = g('crOltre') ?? sum(...CRED_KEYS.map(k => g(k + 'Oltre'))) ?? 0;
  R.crEntro = g('crEntro') ?? Math.max(0, R.crediti - R.impAnticipate - R.crOltre);
  // nei crediti «esigibili entro» del bilancio abbreviato non ci sono le imposte anticipate (voce a parte)
  if (g('crEntro') == null && !est.crClienti) R.crEntro = Math.max(0, R.crediti - R.crOltre - R.impAnticipate);
  R.crAltriTot = Math.max(0, R.crediti - R.crClienti); // altri crediti di qualunque natura
  R.attFin = z(g('attFin'));
  R.cash = z(g('liquidita'));
  R.totCirc = g('totCirc') ?? R.rimanenze + R.immVendita + R.crediti + R.attFin + R.cash;
  R.rateiAtt = z(g('rateiAtt'));
  R.totAttivoCalc = R.creditiSoci + R.totImm + R.totCirc + R.rateiAtt;
  R.totAttivo = g('totAttivo') ?? R.totAttivoCalc;
  // —— passivo ——
  R.pn = g('pn');
  R.capitale = g('capitale') ?? opts.capitaleSociale ?? null;
  R.utileSp = g('utileSp');
  R.utilePortati = z(g('utilePortati'));
  R.fondiQuiescenza = z(g('fondiQuiescenza'));
  R.fondiImposte = z(g('fondiImposte'));
  R.fondiDerivati = z(g('fondiDerivati'));
  R.fondiAltri = z(g('fondiAltri'));
  R.fondi = g('fondi') ?? R.fondiQuiescenza + R.fondiImposte + R.fondiDerivati + R.fondiAltri;
  if (g('fondi') && !g('fondiQuiescenza') && !g('fondiImposte') && !g('fondiDerivati') && !g('fondiAltri')) R.fondiAltri = R.fondi; // non dettagliati
  R.tfr = z(g('tfr'));
  const dSum = sum(...DEBT_KEYS.map(g));
  R.debiti = g('debiti') ?? dSum ?? sum(g('debEntro'), g('debOltre')) ?? 0;
  R.debEntro = g('debEntro') ?? sum(...DEBT_KEYS.map(k => g(k + 'Entro')));
  R.debOltre = g('debOltre') ?? sum(...DEBT_KEYS.map(k => g(k + 'Oltre')));
  if (R.debEntro == null && R.debOltre == null) {
    R.debEntro = R.debiti;
    R.debOltre = 0;
    if (R.debiti) est.debEntro = 'Le scadenze dei debiti non sono indicate: considerati tutti a breve.';
  } else if (R.debEntro == null) R.debEntro = R.debiti - z(R.debOltre);
  else if (R.debOltre == null) R.debOltre = R.debiti - R.debEntro;
  for (const k of DEBT_KEYS) R[k] = z(g(k));
  const detailed = dSum != null && dSum > 0;
  const finEntro = sum(...FIN_DEBT.map(k => g(k + 'Entro'))),
    finOltre = sum(...FIN_DEBT.map(k => g(k + 'Oltre')));
  if (detailed) {
    R.debFin = FIN_DEBT.reduce((s, k) => s + R[k], 0);
    R.debFinEntro = finEntro ?? (finOltre != null ? R.debFin - finOltre : R.debFin);
    R.debFinOltre = R.debFin - R.debFinEntro;
    R.debBancheEntro = g('debBancheEntro') ?? (g('debBancheOltre') != null ? R.debBanche - g('debBancheOltre') : R.debBanche);
    R.debBancheOltre = R.debBanche - R.debBancheEntro;
  } else if (R.debiti) {
    // bilancio abbreviato: i debiti non sono suddivisi per natura → stima dichiarata (modificabile)
    R.debFin = z(R.debOltre);
    R.debFinEntro = 0;
    R.debFinOltre = R.debFin;
    R.debBanche = R.debFin;
    R.debBancheEntro = 0;
    R.debBancheOltre = R.debFin;
    R.debFornitori = z(R.debEntro);
    est.debFin =
      'Nel bilancio abbreviato i debiti non sono suddivisi per natura: considero finanziari (banche) quelli esigibili ' +
      'oltre l’esercizio e commerciali quelli entro. Correggi nella scheda «Dati» se conosci il dettaglio.';
    est.debFornitori = est.debFin;
  } else {
    R.debFin = R.debFinEntro = R.debFinOltre = R.debBancheEntro = R.debBancheOltre = 0;
  }
  R.debAltriOp = Math.max(0, R.debiti - R.debFin - R.debSoci - R.debFornitori); // tributari, previdenza, acconti, gruppo, altri
  R.debOpEntro = Math.max(0, R.debEntro - R.debFinEntro - z(g('debSociEntro')));
  R.rateiPass = z(g('rateiPass'));
  if (R.pn == null) {
    // dal totale del passivo, se c'è
    if (g('totPassivo') != null) {
      R.pn = g('totPassivo') - R.fondi - R.tfr - R.debiti - R.rateiPass;
      est.pn = 'Patrimonio netto ricavato per differenza dal totale del passivo.';
    } else R.pn = 0;
  }
  R.totPassivoCalc = R.pn + R.fondi + R.tfr + R.debiti + R.rateiPass;
  R.totPassivo = g('totPassivo') ?? R.totPassivoCalc;
  // —— conto economico ——
  R.ricavi = z(g('ricavi'));
  R.varRim = g('varRim23') ?? z(sum(g('varRim2'), g('varRim3')));
  R.incrImm = z(g('incrImm'));
  R.altriRicavi = z(g('altriRicavi'));
  R.contributi = z(g('contributi'));
  R.vdp = g('vdp') ?? R.ricavi + R.varRim + R.incrImm + R.altriRicavi;
  R.materie = z(g('materie'));
  R.servizi = z(g('servizi'));
  R.godimento = z(g('godimento'));
  R.personale = g('personale') ?? z(sum(g('salari'), g('oneriSociali'), g('persAltri') ?? sum(g('tfrCosto'), g('persQuiesc'), g('persAltriCosti'))));
  R.tfrCosto = z(g('tfrCosto'));
  R.ammImm = z(g('ammImm'));
  R.ammMat = z(g('ammMat'));
  R.svalImm = z(g('svalImm'));
  R.svalCrediti = z(g('svalCrediti'));
  const abc = g('ammAbc');
  R.ammSval = g('ammSval') ?? z(sum(abc ?? sum(g('ammImm'), g('ammMat'), g('svalImm')), g('svalCrediti')));
  // ammortamenti in senso stretto (per i flussi e il DCF)
  R.amm = g('ammImm') != null || g('ammMat') != null ? R.ammImm + R.ammMat : abc != null ? abc - R.svalImm : Math.max(0, R.ammSval - R.svalCrediti);
  if (abc != null && g('ammImm') == null && g('ammMat') == null) {
    R.ammMat = Math.max(0, abc - R.svalImm);
  }
  R.varRimMat = z(g('varRimMat'));
  R.accantonamenti = z(g('accRischi')) + z(g('altriAcc'));
  R.oneriDiversi = z(g('oneriDiversi'));
  R.costiProd = g('costiProd') ?? R.materie + R.servizi + R.godimento + R.personale + R.ammSval + R.varRimMat + R.accantonamenti + R.oneriDiversi;
  R.ebitReported = g('diffAB');
  R.ebit = R.ebitReported ?? R.vdp - R.costiProd;
  // MOL (EBITDA) come nel conto economico a valore aggiunto: prima di ammortamenti, svalutazioni e accantonamenti
  R.ebitda = R.ebit + R.ammSval + R.accantonamenti;
  R.consumi = R.materie + R.varRimMat;
  R.costiEsterni = R.consumi + R.servizi + R.godimento + R.oneriDiversi;
  R.valoreAggiunto = R.vdp - R.costiEsterni;
  R.provFin = z(sum(g('provPart'), g('altriProvFin')));
  R.oneriFin = z(g('oneriFin'));
  R.cambi = z(g('cambi'));
  R.gestFin = g('totFin') ?? R.provFin - R.oneriFin + R.cambi;
  R.rettifiche = z(g('rettifiche'));
  R.ante = g('ante') ?? R.ebit + R.gestFin + R.rettifiche;
  R.imposte = z(g('imposte'));
  R.utile = g('utile') ?? R.ante - R.imposte;
  // —— nota integrativa / rendiconto / dati inseriti ——
  R.dipendenti = N(g('dipendenti'));
  R.compensiAmm = N(g('compensiAmm'));
  R.plusvalenze = N(g('rfPlus')) != null ? -g('rfPlus') : null; // nel rendiconto le plusvalenze si sottraggono
  R.capexRep =
    g('rfCapexMat') != null || g('rfCapexImm') != null
      ? -(z(g('rfCapexMat')) + z(g('rfCapexImm')))
      : g('niCapexMat') != null || g('niCapexImm') != null
        ? z(g('niCapexMat')) + z(g('niCapexImm'))
        : null;
  R.rf = g('rfCfo') != null ? { cfo: g('rfCfo'), inv: N(g('rfInv')), fin: N(g('rfFin')), delta: N(g('rfDelta')) } : null;
  R.costiNonRicorrenti = N(v.costiNonRicorrenti);
  // —— aggregati utili ——
  R.retained = R.capitale != null ? R.pn - R.capitale : null; // riserve e utili accumulati
  R.est = est;
  return R;
}

/* —— le modifiche fatte a mano (scheda «Dati») si applicano sopra ai dati letti —— */
function applyEdits(data, edits = {}) {
  const years = data.years.map(y => ({ ...y, v: { ...y.v, ...(edits[y.year] || {}) } }));
  return { ...data, years };
}

/* ================= 4. riclassificazioni ================= */
// criterio finanziario (liquidità / esigibilità) e margini
export function finanziario(R) {
  const liqImm = R.cash + R.attFin;
  const liqDiff = R.crEntro + R.rateiAtt + R.creditiSoci * 0; // i crediti verso soci non richiamati non sono liquidi
  const disp = R.rimanenze + R.immVendita;
  const attCorr = liqImm + liqDiff + disp;
  const attImm = R.totAttivo - attCorr; // immobilizzazioni + crediti oltre + crediti verso soci + imposte anticipate oltre
  const passCorr = R.debEntro + R.rateiPass;
  const passCons = R.debOltre + R.tfr + R.fondi;
  return {
    liqImm,
    liqDiff,
    disp,
    attCorr,
    attImm,
    passCorr,
    passCons,
    pn: R.pn,
    totale: attCorr + attImm,
    totaleFonti: passCorr + passCons + R.pn,
    margineTesoreria: liqImm + liqDiff - passCorr,
    ccn: attCorr - passCorr,
    margineStruttura1: R.pn - attImm,
    margineStruttura2: R.pn + passCons - attImm,
  };
}
// criterio funzionale (fonti / impieghi) come in DeltaFinance
export function funzionale(R, pfn) {
  const ccno = R.crClienti + R.crAltriTot + R.rimanenze + R.rateiAtt - R.debFornitori - R.debAltriOp - R.rateiPass;
  const afno = R.immImm + R.immMat - R.tfr - R.fondi;
  const cino = ccno + afno;
  const excess = pfn?.surplus?.excessCash || 0;
  let surplus = R.attFin + R.immFin + R.immVendita + R.creditiSoci;
  const pfnV = R.debFin + R.debSoci - R.cash - R.attFin;
  const fonti = pfnV + R.pn;
  let impieghi = cino + surplus;
  const riconc = fonti - impieghi;
  if (Math.abs(riconc) > 1) {
    surplus += riconc;
    impieghi = cino + surplus;
  }
  return {
    ccno,
    afno,
    cino,
    surplus,
    excessCash: excess,
    pfn: pfnV,
    pn: R.pn,
    fonti,
    impieghi,
    riconciliazione: riconc,
    voci: {
      crediti: R.crClienti,
      altriCrediti: R.crAltriTot,
      rimanenze: R.rimanenze,
      ratAtt: R.rateiAtt,
      fornitori: R.debFornitori,
      altriDebiti: R.debAltriOp,
      ratPass: R.rateiPass,
      immImm: R.immImm,
      immMat: R.immMat,
      tfr: R.tfr,
      fondi: R.fondi,
      immFin: R.immFin,
      attFin: R.attFin,
    },
  };
}
// conto economico a valore aggiunto
const valoreAggiunto = R => ({
  ricavi: R.ricavi,
  varRim: R.varRim,
  incrImm: R.incrImm,
  altriRicavi: R.altriRicavi,
  vdp: R.vdp,
  consumi: R.consumi,
  servizi: R.servizi + R.godimento,
  oneriDiversi: R.oneriDiversi,
  valoreAggiunto: R.valoreAggiunto,
  personale: R.personale,
  mol: R.ebitda,
  ammSval: R.ammSval,
  accantonamenti: R.accantonamenti,
  ebit: R.ebit,
  gestFin: R.gestFin,
  rettifiche: R.rettifiche,
  ante: R.ante,
  imposte: R.imposte,
  utile: R.utile,
});

/* ================= 5. PFN, debiti assimilati e attività in eccesso (DeltaFinance pfn_service) ================= */
function pfn(R) {
  const debt = R.debFin,
    cash = R.cash;
  const std = debt - cash;
  const debtLike = { tfr: R.tfr, fondiAltri: R.fondiAltri * 0.5, quiescenza: R.fondiQuiescenza, derivati: R.fondiDerivati, soci: R.debSoci };
  const debtLikeTot = Object.values(debtLike).reduce((s, x) => s + x, 0);
  const opCosts = Math.max(0, R.vdp - R.ebitda); // costi operativi monetari
  const threshold = (opCosts / 12) * 2;
  const excessCash = Math.max(0, cash - threshold);
  const surplus = { excessCash, attFin: R.attFin, immVendita: R.immVendita };
  const surplusTot = excessCash + R.attFin + R.immVendita;
  return {
    debt,
    debtShort: R.debFinEntro,
    debtLong: R.debFinOltre,
    cash,
    std,
    debtLike,
    debtLikeTot,
    surplus,
    surplusTot,
    adjustment: std + debtLikeTot - surplusTot,
    monthlyCosts: opCosts / 12,
    threshold,
  };
}

export const BilAnalisi = {
  fromXbrl,
  fromModel,
  fromRows,
  merge,
  year,
  applyEdits,
  finanziario,
  funzionale,
  valoreAggiunto,
  pfn,
  indici,
  flussi,
  altmanZ1,
  altmanZ2,
  beneish,
  piotroski,
  allerta,
  controlli,
  consensus,
  codeOf,
  util: { fin, N, z, sum, div, clamp, median, eur, pct, fmt1, yearOf, NORM },
  KEYS: { XS, CRED, DEBT, ROW_KEYS },
};
