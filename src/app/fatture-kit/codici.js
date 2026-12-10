/* FattureKit: tabelle dei codici ministeriali, metodi di pagamento, contanti, formattazioni */
/* =========================================================================
     4. TABELLE DEI CODICI MINISTERIALI
     ========================================================================= */
export const T_DOC = {
  TD01: 'Fattura',
  TD02: 'Acconto/anticipo su fattura',
  TD03: 'Acconto/anticipo su parcella',
  TD04: 'Nota di credito',
  TD05: 'Nota di debito',
  TD06: 'Parcella',
  TD07: 'Fattura semplificata',
  TD08: 'Nota di credito semplificata',
  TD09: 'Nota di debito semplificata',
  TD10: 'Fattura per acquisto intracomunitario beni',
  TD11: 'Fattura per acquisto intracomunitario servizi',
  TD12: 'Documento riepilogativo',
  TD16: 'Integrazione fattura reverse charge interno',
  TD17: "Integrazione/autofattura acquisto servizi dall'estero",
  TD18: 'Integrazione acquisto beni intracomunitari',
  TD19: 'Integrazione/autofattura acquisto beni ex art.17 c.2',
  TD20: 'Autofattura per regolarizzazione',
  TD21: 'Autofattura per splafonamento',
  TD22: 'Estrazione beni da deposito IVA',
  TD23: 'Estrazione beni da deposito IVA con versamento',
  TD24: 'Fattura differita ex art.21 c.4 lett. a)',
  TD25: 'Fattura differita ex art.21 c.4 terzo periodo lett. b)',
  TD26: 'Cessione di beni ammortizzabili e passaggi interni',
  TD27: 'Fattura per autoconsumo o cessioni gratuite',
  TD28: 'Acquisti da San Marino con IVA (fattura cartacea)',
};

export const T_DOC_BREVE = {
  TD01: 'Fattura',
  TD02: 'Acconto',
  TD03: 'Acconto parcella',
  TD04: 'Nota di credito',
  TD05: 'Nota di debito',
  TD06: 'Parcella',
  TD07: 'Fattura semplificata',
  TD08: 'Nota di credito semplificata',
  TD09: 'Nota di debito semplificata',
  TD10: 'Fattura intracomunitaria beni',
  TD11: 'Fattura intracomunitaria servizi',
  TD12: 'Documento riepilogativo',
  TD16: 'Integrazione reverse charge',
  TD17: 'Autofattura servizi estero',
  TD18: 'Integrazione beni UE',
  TD19: 'Autofattura art.17 c.2',
  TD20: 'Autofattura regolarizzazione',
  TD21: 'Autofattura splafonamento',
  TD22: 'Estrazione da deposito IVA',
  TD23: 'Estrazione da deposito IVA',
  TD24: 'Fattura differita',
  TD25: 'Fattura differita',
  TD26: 'Cessione beni ammortizzabili',
  TD27: 'Autoconsumo',
  TD28: 'Acquisti San Marino',
};

export const T_NATURA = {
  N1: 'Escluse ex art. 15',
  N2: 'Non soggette',
  'N2.1': 'Non soggette ad IVA ex artt. da 7 a 7-septies',
  'N2.2': 'Non soggette — altri casi',
  N3: 'Non imponibili',
  'N3.1': 'Non imponibili — esportazioni',
  'N3.2': 'Non imponibili — cessioni intracomunitarie',
  'N3.3': 'Non imponibili — cessioni verso San Marino',
  'N3.4': 'Non imponibili — operazioni assimilate alle esportazioni',
  'N3.5': "Non imponibili — a seguito di dichiarazioni d'intento",
  'N3.6': 'Non imponibili — altre operazioni che non concorrono al plafond',
  N4: 'Esenti',
  N5: 'Regime del margine / IVA non esposta in fattura',
  N6: 'Inversione contabile',
  'N6.1': 'Inversione contabile — cessione di rottami',
  'N6.2': 'Inversione contabile — cessione di oro e argento puro',
  'N6.3': 'Inversione contabile — subappalto nel settore edile',
  'N6.4': 'Inversione contabile — cessione di fabbricati',
  'N6.5': 'Inversione contabile — cessione di telefoni cellulari',
  'N6.6': 'Inversione contabile — cessione di prodotti elettronici',
  'N6.7': 'Inversione contabile — prestazioni comparto edile e settori connessi',
  'N6.8': 'Inversione contabile — operazioni settore energetico',
  'N6.9': 'Inversione contabile — altri casi',
  N7: 'IVA assolta in altro stato UE',
};

export const T_PAG = {
  MP01: 'Contanti',
  MP02: 'Assegno',
  MP03: 'Assegno circolare',
  MP04: 'Contanti presso Tesoreria',
  MP05: 'Bonifico',
  MP06: 'Vaglia cambiario',
  MP07: 'Bollettino bancario',
  MP08: 'Carta di pagamento',
  MP09: 'RID',
  MP10: 'RID utenze',
  MP11: 'RID veloce',
  MP12: 'RIBA',
  MP13: 'MAV',
  MP14: 'Quietanza erario',
  MP15: 'Giroconto su conti di contabilità speciale',
  MP16: 'Domiciliazione bancaria',
  MP17: 'Domiciliazione postale',
  MP18: 'Bollettino di c/c postale',
  MP19: 'SEPA Direct Debit',
  MP20: 'SEPA Direct Debit CORE',
  MP21: 'SEPA Direct Debit B2B',
  MP22: 'Trattenuta su somme già riscosse',
  MP23: 'PagoPA',
};

export const T_COND = { TP01: 'Pagamento a rate', TP02: 'Pagamento completo', TP03: 'Anticipo' };

/* famiglie dei metodi di pagamento: per l'evidenza a colpo d'occhio, i filtri e i riepiloghi */
export const PAG_FAM = {
  MP01: 'contanti',
  MP04: 'contanti',
  MP08: 'carta',
  MP05: 'bonifico',
  MP15: 'bonifico',
  MP02: 'assegno',
  MP03: 'assegno',
  MP06: 'assegno',
  MP09: 'addebito',
  MP10: 'addebito',
  MP11: 'addebito',
  MP16: 'addebito',
  MP17: 'addebito',
  MP19: 'addebito',
  MP20: 'addebito',
  MP21: 'addebito',
  MP07: 'bollettino',
  MP12: 'bollettino',
  MP13: 'bollettino',
  MP18: 'bollettino',
  MP23: 'bollettino',
  MP14: 'altro',
  MP22: 'altro',
};

export const PAG_FAM_NOME = {
  contanti: 'Contanti',
  carta: 'Carta',
  bonifico: 'Bonifico',
  assegno: 'Assegno',
  addebito: 'Addebito diretto',
  bollettino: 'RiBa, MAV, bollettino',
  altro: 'Altro',
  misto: 'Più metodi',
  nd: 'Non indicato',
};

/* trasferimenti in contanti fra soggetti diversi: vietati da 5.000 euro in su (art. 49 d.lgs. 231/2007, dal 2023) */
export const SOGLIA_CONTANTI = 5000;

export const T_REGIME = {
  RF01: 'Ordinario',
  RF02: 'Contribuenti minimi',
  RF04: 'Agricoltura e attività connesse e pesca',
  RF05: 'Vendita sali e tabacchi',
  RF06: 'Commercio dei fiammiferi',
  RF07: 'Editoria',
  RF08: 'Gestione servizi telefonia pubblica',
  RF09: 'Rivendita documenti di trasporto pubblico e di sosta',
  RF10: 'Intrattenimenti e giochi',
  RF11: 'Agenzie viaggi e turismo',
  RF12: 'Agriturismo',
  RF13: 'Vendite a domicilio',
  RF14: "Rivendita beni usati, oggetti d'arte, d'antiquariato o da collezione",
  RF15: "Agenzie di vendite all'asta di oggetti d'arte",
  RF16: 'IVA per cassa P.A.',
  RF17: 'IVA per cassa',
  RF18: 'Altro',
  RF19: 'Regime forfettario',
};

export const T_RIT = {
  RT01: 'Ritenuta persone fisiche',
  RT02: 'Ritenuta persone giuridiche',
  RT03: 'Contributo INPS',
  RT04: 'Contributo ENASARCO',
  RT05: 'Contributo ENPAM',
  RT06: 'Altro contributo previdenziale',
};

export const T_CASSA = {
  TC01: 'Cassa nazionale previdenza e assistenza avvocati e procuratori legali',
  TC02: 'Cassa previdenza dottori commercialisti',
  TC03: 'Cassa previdenza e assistenza geometri',
  TC04: 'Cassa nazionale previdenza e assistenza ingegneri e architetti liberi professionisti',
  TC05: 'Cassa nazionale del notariato',
  TC06: 'Cassa nazionale previdenza e assistenza ragionieri e periti commerciali',
  TC07: 'ENASARCO',
  TC08: 'ENPACL — consulenti del lavoro',
  TC09: 'ENPAM — medici',
  TC10: 'ENPAF — farmacisti',
  TC11: 'ENPAV — veterinari',
  TC12: 'ENPAIA — impiegati agricoltura',
  TC13: 'Fondo previdenza impiegati imprese di spedizione e agenzie marittime',
  TC14: 'INPGI — giornalisti',
  TC15: 'ONAOSI — orfani sanitari italiani',
  TC16: 'CASAGIT — giornalisti',
  TC17: 'EPPI — periti industriali',
  TC18: 'EPAP — psicologi e altri',
  TC19: 'ENPAB — biologi',
  TC20: 'ENPAPI — infermieri',
  TC21: 'ENPAP — psicologi',
  TC22: 'INPS',
};

export const T_ESIG = { I: 'Immediata', D: 'Differita', S: 'Scissione dei pagamenti' };

export const T_SM = { SC: 'Sconto', MG: 'Maggiorazione' };

export const T_CESSIONE = { SC: 'sconto', PR: 'premio', AB: 'abbuono', AC: 'spesa accessoria' };

export const T_SOGG = { CC: 'cessionario/committente', TZ: 'terzo' };

export const T_SU = { SU: 'socio unico', SM: 'pi\u00f9 soci' };

export const T_LIQ = { LS: 'in liquidazione', LN: 'non in liquidazione' };

export const decode = (tab, code, prefix) => {
  if (!code) return '';
  const v = tab[code];
  return v ? (prefix === false ? v : code + ' — ' + v) : code;
};

/* =========================================================================
     5. FORMATTAZIONI
     ========================================================================= */
export function nf(v, dec) {
  if (v === '' || v == null || isNaN(v)) return '';
  let n = Number(v);
  const neg = n < 0 && Math.abs(n) >= Math.pow(10, -dec) / 2;
  const parti = Math.abs(n).toFixed(dec).split('.');
  const interi = parti[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + interi + (parti[1] ? ',' + parti[1] : '');
}

export const eur = v => nf(v, 2);

/* quantità e prezzi unitari: da 2 a 5 decimali, senza zeri superflui */
function decimaliUtili(v, min, max) {
  const s = Number(v).toFixed(max).replace(/0+$/, '');
  const i = s.indexOf('.');
  return Math.max(min, i < 0 ? 0 : s.length - i - 1);
}

export const qty = v => (v === '' || v == null || isNaN(v) ? '' : nf(v, decimaliUtili(v, 2, 5)));

export const price = qty;

export function dt(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  return m ? m[3] + '/' + m[2] + '/' + m[1] : iso;
}

export function dtFile(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  return m ? m[3] + '-' + m[2] + '-' + m[1] : iso.replace(/[^\dA-Za-z]/g, '-');
}

export const dtDash = iso => dt(iso).replace(/\//g, '-');

export const num = s => {
  const v = parseFloat(s);
  return isNaN(v) ? null : v;
};

const onlyDigits = s => (s || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
