import { Scelte } from './attrezzi-pdf.js';
import { Moduli, fmtSize, plural } from './avvio.js';
import { esegui, rifai } from './comandi/esegui.js';
import { capisciSuFile, comandoDi, esempiSuFile, lavoroDetto, rifaiSuTutti, suCosa, suFile } from './comandi/su-file.js';
import { nomeLavoro, rifaiLavoro, ultimi } from './comandi/ultimi.js';
import { LIMITI, LIVELLI } from './comprimi.js';
import { Flow } from './documento-attivo.js';
import { IS_TOUCH } from './fondamenta.js';
import { NUMERI } from './organizza-numera.js';
import { PiiKit } from './pii.js';
import { sulDocumento } from './ultimi-lavori.js';
/* =====================================================================
   Ctrl+K che esegue (fase 4 della fusione degli strumenti): con un documento aperto la ricerca capisce anche i comandi
   scritti come si direbbero a voce, e li fa subito sul documento.
     «ruota 3-5 a destra» · «elimina le pagine dalla 4 alla 6» · «sposta la 7 all'inizio» · «comprimi per PEC» ·
     «aggiungi numeri in basso a destra, senza copertina» · «filigrana BOZZA» · «oscura codici fiscali» ·
     «rendi ricercabile e poi comprimi sotto 5 MB» · «estrai le prime 3» · «dividi ogni 10 pagine» · «vai a pagina 12» ·
     «firma l'ultima pagina» · «metti la password» · «togli la filigrana» · «unisci con un altro file»
   Qui si capisce la frase (capisci); comandi/esegui.js la esegue. Regola: non si tira a indovinare. Se nella frase resta
   una parola che non si è capita, non è un comando e la ricerca funziona come sempre. Ogni comando che cambia il documento
   è una versione nuova, con «Annulla».
   ===================================================================== */

/* ---------- parole ---------- */
export const pulisci = s =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[«»"“”!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:]+$/, '');
const ORDINALI = ['prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava', 'nona', 'decima'];
const CARDINALI = { un: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, venti: 20, trenta: 30 };
const NUM = `(\\d+|${Object.keys(CARDINALI).join('|')})`;
const num = s => CARDINALI[s] ?? +s;
// parole che non cambiano il senso
const RIEMPI =
  /\b(?:il|lo|la|i|gli|le|un|una|l|di|del|della|dello|delle|dei|da|dal|dalla|a|ad|al|alla|allo|alle|ai|in|su|sul|sulla|sulle|per|con|e|mi|me|per favore|favore|grazie|subito|adesso|ora|solo|soltanto|documento|file|pdf|pagina|pagine|pag|questo|tutto|tutta|po|po')\b|[',.:;]/g;
export const vuoto = s => !s.replace(RIEMPI, ' ').trim();

/* ---------- quali pagine ----------
   { spec, resto }: la scelta (si risolve quando il comando parte: dopo «elimina la 1» le pagine sono altre) e la frase senza */
const INTORNO = "(?:(?:pagin[ae]|pag\\.?|pp?\\.|la|le|l'|alla|alle|dalla|dalle|della|delle|sulla|sulle|solo)\\s+)*";
const PAGINE = [
  [/\b(?:pagin[ae] )?selezionat[ae]\b/, () => ({ k: 'scelte' })],
  [/\b(?:pagine )?dispari\b/, () => ({ k: 'dispari' })],
  [/\b(?:pagine )?pari\b/, () => ({ k: 'pari' })],
  [new RegExp(`\\b${INTORNO}prim[ei] ${NUM}(?: pagine)?\\b`), m => ({ k: 'prime', n: num(m[1]) })],
  [new RegExp(`\\b${INTORNO}ultim[ei] ${NUM}(?: pagine)?\\b`), m => ({ k: 'ultime', n: num(m[1]) })],
  [
    /\b(?:pagine? )?(?:da|dalla|dalle|dal)(?: pagina)? (\d+)(?: fino)? (?:a|alla|al|all'|alle)(?: pagina)? ?(\d+|fine|ultima)\b/,
    m => ({ k: 'da', a: +m[1], b: /\d/.test(m[2]) ? +m[2] : Infinity }),
  ],
  [/\b(?:pagine? )?(?:da|dalla|dal)(?: pagina)? (\d+) in (?:poi|avanti)\b/, m => ({ k: 'da', a: +m[1], b: Infinity })],
  [/\bfino (?:a|alla|al)(?: pagina)? (\d+)\b/, m => ({ k: 'da', a: 1, b: +m[1] })],
  [new RegExp(`\\b${INTORNO}(${ORDINALI.join('|')}|ultima|penultima)(?: pagina)?\\b`), m => ({ k: 'una', q: m[1] })],
  [
    new RegExp(`(?:\\b${INTORNO})?\\b(\\d+(?:\\s*(?:-|,|e|,\\s*e)\\s*(?:(?:la|le|pagina)\\s+)?\\d+)*)\\b`),
    m => ({
      k: 'lista',
      t: m[1]
        .replace(/\b(?:la|le|pagina)\b/g, '')
        .replace(/\be\b/g, ',')
        .replace(/\s+/g, '')
        .replace(/,+/g, ','),
    }),
  ],
  [/\b(?:pagina )?(?:questa|corrente|attuale|che (?:sto guardando|vedo))(?: pagina)?\b/, () => ({ k: 'questa' })],
  [/\b(?:tutt[eoi]|intero|ogni)(?: (?:il|le|lo))?(?: (?:pagin[ae]|documento|pdf|file))?\b/, () => ({ k: 'tutte' })],
];
function pagine(t) {
  for (const [re, f] of PAGINE) {
    const m = t.match(re);
    if (m) return { spec: f(m), resto: (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).trim() };
  }
  return { spec: null, resto: t };
}
/* la scelta → numeri di pagina veri; una pagina che non c'è è un errore da spiegare */
export function risolvi(spec, N, { pagina = 1, scelte = null } = {}) {
  const da = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i),
    fuori = n => {
      throw new Error(`La pagina ${n} non c’è: il documento ha ${plural(N, 'pagina', 'pagine')}`);
    },
    una = n => (n < 1 || n > N ? fuori(n) : [n]);
  switch (spec?.k) {
    case 'scelte':
      if (!scelte?.length) throw new Error('Nessuna pagina selezionata: selezionale in «Pagine» o scrivi i numeri');
      return scelte;
    case 'pari':
      return da(1, N).filter(n => n % 2 === 0);
    case 'dispari':
      return da(1, N).filter(n => n % 2);
    case 'prime':
      return da(1, Math.min(N, spec.n));
    case 'ultime':
      return da(Math.max(1, N - spec.n + 1), N);
    case 'da':
      if (spec.a > N || spec.a < 1) fuori(spec.a);
      if (spec.b !== Infinity && spec.b > N) fuori(spec.b);
      if (spec.b < spec.a) throw new Error(`«${spec.a}-${spec.b}» va scritto dal numero più piccolo al più grande`);
      return da(spec.a, Math.min(spec.b, N));
    case 'una':
      return una(spec.q === 'ultima' ? N : spec.q === 'penultima' ? N - 1 : ORDINALI.indexOf(spec.q) + 1);
    case 'questa':
      return una(pagina);
    case 'lista': {
      const out = new Set();
      for (const p of spec.t.split(',').filter(Boolean)) {
        const [a, b = a] = p.split('-').map(Number);
        for (const n of risolvi({ k: 'da', a, b }, N)) out.add(n);
      }
      return [...out];
    }
    default:
      return da(1, N);
  }
}
// «pagina 3», «pagine 3-5», «le pagine pari», «tutte le pagine»
function dette(spec) {
  switch (spec?.k) {
    case 'scelte':
      return 'le pagine selezionate';
    case 'pari':
    case 'dispari':
      return 'le pagine ' + spec.k;
    case 'prime':
    case 'ultime':
      return spec.n === 1 ? (spec.k === 'prime' ? 'la prima pagina' : 'l’ultima pagina') : `le ${spec.k} ${spec.n} pagine`;
    case 'da':
      return spec.b === Infinity ? `dalla pagina ${spec.a} in poi` : `le pagine ${spec.a}-${spec.b}`;
    case 'una':
      return /^ultima/.test(spec.q) ? 'l’ultima pagina' : `la ${spec.q} pagina`;
    case 'questa':
      return 'la pagina che stai guardando';
    case 'lista':
      return /[-,]/.test(spec.t) ? `le pagine ${spec.t.replace(/,/g, ', ')}` : `la pagina ${spec.t}`;
    default:
      return 'tutte le pagine';
  }
}

// le pagine vere, a parole: «pagine 3-5 di 12», «tutte e 12 le pagine», «pagine 2, 4, 6, 8… (150 di 300)»
function quali(l, N) {
  if (l.length === N) return N === 1 ? 'l’unica pagina' : `tutte e ${N} le pagine`;
  if (l.length === 1) return `pagina ${l[0]} di ${N}`;
  const tratti = [];
  for (const n of [...l].sort((a, b) => a - b))
    if (tratti.at(-1)?.[1] === n - 1) tratti.at(-1)[1] = n;
    else tratti.push([n, n]);
  const detti = tratti.flatMap(([a, b]) => (b === a ? [a] : b === a + 1 ? [a, b] : [`${a}-${b}`]));
  return detti.length > 6 ? `pagine ${detti.slice(0, 5).join(', ')}… (${l.length} di ${N})` : `pagine ${LISTA(detti)} di ${N}`;
}
/* che cosa tocca un passo in un documento di N pagine → { pagine: detto a parole ('' se non riguarda le pagine), n: quante
   pagine avrà dopo }; se il passo non si può fare lancia l'errore da spiegare */
function tocca(p, N, ctx, primo) {
  const tante = N === 1 ? 'una pagina' : `${N} pagine`,
    l = p.pagine || p.fai === 'ruota' ? risolvi(p.pagine, N, ctx) : null;
  if (l && !l.length) throw new Error('Il documento non ha pagine così');
  if (p.dove?.spec) risolvi(p.dove.spec, N, ctx);
  // dopo un altro passo la pagina che si guarda può essere un’altra: niente numeri
  const dove = l && (primo || p.pagine?.k !== 'questa') ? quali(l, N) : '';
  switch (p.fai) {
    case 'elimina':
      if (l.length >= N) throw new Error('Il documento non può restare senza pagine');
      return { pagine: `${dove}${dove && ', '}${N - l.length === 1 ? 'ne resta 1' : `ne restano ${N - l.length}`}`, n: N - l.length };
    case 'tieni':
      return { pagine: dove + (l.length < N ? `, via ${N - l.length === 1 ? 'l’altra' : `le altre ${N - l.length}`}` : ''), n: l.length };
    case 'duplica':
      return { pagine: dove, n: N + l.length };
    case 'bianca':
      return { pagine: `il documento avrà ${N + 1} pagine`, n: N + 1 };
    case 'numeri': {
      const da = p.opz.skipFirst ? 2 : 1;
      if (da > N) throw new Error('Il documento ha una pagina sola: senza la prima non ne resta nessuna da numerare');
      return { pagine: quali(risolvi({ k: 'da', a: da, b: Infinity }, N), N), n: N };
    }
    case 'filigrana':
    case 'viaFiligrana':
    case 'inverti':
      return { pagine: quali(risolvi(null, N), N), n: N };
    case 'dividi':
      if (p.modo.dopo >= N) throw new Error(`Il documento ha ${plural(N, 'pagina', 'pagine')}`);
      return { pagine: `${tante} in ${plural(p.modo.dopo ? 2 : p.modo.parti || Math.ceil(N / p.modo.ogni), 'file', 'file')}`, n: N };
    case 'raddrizza':
    case 'comprimi':
    case 'ocr':
    case 'pdfa':
    case 'oscura':
    case 'converti':
      return { pagine: `tutto il documento, ${tante}`, n: N };
    case 'ruota': // «tutte» lo dice già il titolo
      return { pagine: l.length === N ? tante : dove, n: N };
    default:
      return { pagine: dove, n: N };
  }
}

/* ---------- i comandi ----------
   ognuno: (frase pulita, frase com'è scritta) → { titolo, …, sicuro } oppure null. «sicuro» = nella frase c'è tutto: si propone
   per primo; un verbo da solo («comprimi») resta prima una ricerca dello strumento. */
const DATI = [
  ['cf', /\b(?:codic[ei] fiscal[ei]|cf)\b/],
  ['piva', /\b(?:partit[ae] iva|p\.? ?iva)\b/],
  ['iban', /\b(?:codic[ei] )?iban\b/],
  ['email', /\b(?:indirizz[oi] )?(?:e-?mail|di posta(?: elettronica)?)\b/],
  ['tel', /\b(?:numer[oi] di (?:telefono|cellulare)|telefon[oi]|cellular[ei])\b/],
  ['nascita', /\bdat[ae] (?:e luogh?[oi] )?di nascita\b/],
  ['doc', /\b(?:document[oi]|cart[ae]) d'identita\b|\bpatent[ei]\b|\bpassaport[oi]\b/],
  ['carta', /\b(?:cart[ae] di (?:credito|pagamento|debito)|numer[oi] di carta)\b/],
  ['nome', /\bnom[ei](?: (?:e )?cognom[ei])?\b|\bcognom[ei]\b/],
  ['indirizzo', /\bindirizz[oi]\b/],
  ['targa', /\btarg(?:a|he)\b/],
  ['importo', /\b(?:import[oi]|cifr[ae]|prezz[oi])\b/],
  ['segno', /\b(?:firm[ae]|timbr[oi]|codic[ei] qr|qr)\b/],
  ['sanita', /\bdati sanitari\b/],
  ['catasto', /\bdati catastali\b/],
  ['ente', /\b(?:ditt[ae]|societa|aziend[ae])\b/],
  ['data', /\bdat[ae]\b/],
];
const LISTA = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l.at(-1));
const dentro = s => s.charAt(0).toLowerCase() + s.slice(1);
const POSTI = {
  tl: 'in alto a sinistra',
  tc: 'in alto al centro',
  tr: 'in alto a destra',
  bl: 'in basso a sinistra',
  bc: 'in basso al centro',
  br: 'in basso a destra',
};

const REGOLE = [
  /* —— pagine —— */
  t => {
    const m = t.match(/^(?:ruota(?:re)?|gira(?:re)?|capovolg(?:i|ere))\b\s*(.*)$/);
    if (!m) return null;
    let r = m[1],
      g = /^capovolg/.test(t) ? 180 : 0;
    const via = (re, v) => {
      if (!re.test(r)) return;
      r = r.replace(re, ' ');
      g ||= v;
    };
    via(/\b(?:di )?180(?: ?°| gradi)?|\bsottosopra\b/, 180);
    via(/\b(?:di )?270(?: ?°| gradi)?/, 270);
    r = r.replace(/\b(?:di )?90(?: ?°| gradi)/, ' ');
    via(/\b(?:(?:verso|a) )?(?:la )?sinistra\b|\b(?:in senso )?antiorario\b/, 270);
    const dx = /\b(?:(?:verso|a) )?(?:la )?destra\b|\b(?:in senso )?orario\b/;
    const detto = !!g || dx.test(r);
    via(dx, 90);
    g ||= 90;
    const p = pagine(r);
    if (!vuoto(p.resto)) return null;
    return {
      titolo: `${g === 180 ? 'Capovolgi' : 'Ruota'} ${dette(p.spec)}${g === 180 ? '' : g === 90 ? ' a destra' : ' a sinistra'}`,
      icona: g === 270 ? 'rotl' : 'rotate',
      tool: 'ruota',
      sicuro: detto || !!p.spec,
      fai: 'ruota',
      pagine: p.spec,
      gradi: g,
    };
  },
  t => {
    if (!/^raddrizza(?:re)?\b/.test(t) || !vuoto(pagine(t.replace(/^raddrizza(?:re)?/, '')).resto.replace(/\bstorte|capovolte\b/g, ''))) return null;
    return {
      titolo: 'Raddrizza le pagine capovolte o di lato',
      desc: 'dal verso del testo, anche nelle scansioni',
      icona: 'rotate',
      tool: 'ruota',
      sicuro: / /.test(t),
      fai: 'raddrizza',
      pesante: true,
    };
  },
  t => {
    const m = t.match(/^(elimina(?:re)?|cancella(?:re)?|togli(?:ere)?|rimuov(?:i|ere)|leva(?:re)?|tieni|tenere|mantieni|lascia)\b\s*(.*)$/);
    if (!m) return null;
    const p = pagine(m[2]);
    if (!p.spec || p.spec.k === 'tutte' || !vuoto(p.resto)) return null;
    const tieni = /^(?:tieni|tenere|mantieni|lascia)/.test(m[1]);
    return {
      titolo: `${tieni ? 'Tieni solo' : 'Elimina'} ${dette(p.spec)}`,
      icona: 'trash',
      tool: 'ordina',
      sicuro: true,
      fai: tieni ? 'tieni' : 'elimina',
      pagine: p.spec,
    };
  },
  t => {
    const m = t.match(/^(?:estra(?:i|rre)|tira fuori)\b\s*(.*)$/);
    if (!m) return null;
    const p = pagine(m[1]);
    if (!p.spec || p.spec.k === 'tutte' || !vuoto(p.resto)) return null;
    return { titolo: `Estrai ${dette(p.spec)} in un PDF a parte`, icona: 'extract', tool: 'dividi', sicuro: true, fai: 'estrai', pagine: p.spec, fuori: true };
  },
  t => {
    const m = t.match(/^(?:duplica(?:re)?|raddoppia)\b\s*(.*)$/);
    if (!m) return null;
    const p = pagine(m[1]);
    if (!vuoto(p.resto)) return null;
    return {
      titolo: `Duplica ${dette(p.spec || { k: 'questa' })}`,
      icona: 'copy',
      tool: 'ordina',
      sicuro: !!p.spec,
      fai: 'duplica',
      pagine: p.spec || { k: 'questa' },
    };
  },
  t => {
    const m = t.match(
      /^(?:sposta(?:re)?|porta|metti)\s+(.+?)\s+(all'inizio|per prim[ae]|davanti a tutt[eo]|alla fine|in fondo|per ultim[ae]|dopo|prima di|prima della)\b\s*(.*)$/,
    );
    if (!m) return null;
    const p = pagine(m[1]),
      q = m[3] ? pagine(m[3]) : null;
    if (!p.spec || p.spec.k === 'tutte' || !vuoto(p.resto)) return null;
    const dopo = m[2] === 'dopo',
      primaDi = /^prima d/.test(m[2]);
    if ((dopo || primaDi) !== !!q?.spec || (q && !vuoto(q.resto))) return null;
    return {
      titolo: `Sposta ${dette(p.spec)} ${q ? (dopo ? 'dopo ' : 'prima del') + (dopo ? dette(q.spec) : dette(q.spec).replace(/^l’/, 'l’').replace(/^la /, 'la ')) : /inizio|prim|davanti/.test(m[2]) ? 'all’inizio' : 'in fondo'}`,
      icona: 'order',
      tool: 'ordina',
      sicuro: true,
      fai: 'sposta',
      pagine: p.spec,
      dove: q ? { spec: q.spec, dopo } : { inizio: /inizio|prim|davanti/.test(m[2]) },
    };
  },
  t =>
    /^(?:inverti(?:re)?|rovescia(?:re)?|ribalta)\b/.test(t) && vuoto(t.replace(/^\S+/, '').replace(/\bordine|pagine\b/g, ''))
      ? { titolo: 'Inverti l’ordine delle pagine', icona: 'order', tool: 'ordina', sicuro: / /.test(t), fai: 'inverti' }
      : null,
  t => {
    const m = t.match(/^(?:(?:aggiungi|inserisci|metti|crea)(?:re)?\s+)?(?:una )?pagina (?:bianca|vuota)\b\s*(.*)$/);
    if (!m) return null;
    const inizio = /inizio/.test(m[1]),
      fondo = /in fondo|alla fine/.test(m[1]);
    const p = pagine(m[1].replace(/all'inizio|in fondo|alla fine|\bdopo\b/g, ' '));
    if (!vuoto(p.resto)) return null;
    return {
      titolo: `Aggiungi una pagina bianca ${inizio ? 'all’inizio' : fondo ? 'in fondo' : 'dopo ' + dette(p.spec || { k: 'questa' })}`,
      icona: 'blank',
      tool: 'ordina',
      sicuro: true,
      fai: 'bianca',
      pagine: p.spec || { k: 'questa' },
      dove: inizio ? 'inizio' : fondo ? 'fondo' : null,
    };
  },
  t => {
    const m = t.match(/^(?:dividi(?:re)?|separa(?:re)?|spezza(?:re)?|taglia)\b\s*(.*)$/);
    if (!m) return null;
    const r = m[1];
    let x,
      titolo = '',
      modo = null;
    if ((x = r.match(new RegExp(`^(?:.*\\b)?ogni ${NUM}(?: pagin[ae])?$`))))
      ((modo = { ogni: num(x[1]) }), (titolo = `Dividi ogni ${plural(num(x[1]), 'pagina', 'pagine')}`));
    else if ((x = r.match(new RegExp(`^(?:.*\\b)?in ${NUM}(?: parti| file| pezzi)?$`))))
      ((modo = { parti: num(x[1]) }), (titolo = `Dividi in ${num(x[1])} file`));
    else if (/(?:pagin[ae] singol[ae]|una pagina per file|pagina per pagina|singole pagine)$/.test(r))
      ((modo = { ogni: 1 }), (titolo = 'Dividi in pagine singole'));
    else if ((x = r.match(/^(?:.*\b)?(?:a|dopo|alla|dopo la)(?: pagina)? (\d+)$/)))
      ((modo = { dopo: +x[1] }), (titolo = `Dividi in due dopo la pagina ${x[1]}`));
    if (!modo || modo.ogni === 0 || modo.parti < 2) return null;
    return { titolo, icona: 'split', tool: 'dividi', sicuro: true, fai: 'dividi', modo, fuori: true };
  },
  /* —— firma, password, altri file —— */
  t => {
    const m = t.match(/^(?:firma(?:re|lo)?|(?:metti|aggiungi|inserisci)(?:re)? (?:la |una |la mia )?firma)\b\s*(.*)$/);
    if (!m) return null;
    const p = pagine(m[1].replace(/\b(?:in fondo|alla fine)\b/, 'ultima').replace(/\bqui\b/, 'questa'));
    if (p.spec?.k === 'tutte' || !vuoto(p.resto.replace(/\bcontratto|lettera\b/, ' '))) return null;
    const dove = p.spec || { k: 'una', q: 'ultima' };
    return {
      titolo: `Firma ${dette(dove)}`,
      desc: 'apro la pagina con la tua firma da mettere',
      icona: 'sign',
      tool: 'modifica',
      sicuro: / /.test(t),
      fai: 'firma',
      pagine: dove,
      fuori: true,
    };
  },
  t => {
    const m = t.match(
      /^(?:(?:metti|aggiungi|imposta|inserisci)(?:re)? (?:la |una )?(?:password|protezione)|(?:proteggi|blocca)(?:lo)?(?: (?:il |questo )?(?:documento|file|pdf))? con (?:la |una )?password|proteggi(?:lo| (?:il |questo )(?:documento|file|pdf)))\b\s*(.*)$/,
    );
    if (!m || !vuoto(m[1])) return null;
    return {
      titolo: 'Proteggi con una password',
      desc: 'apro lo strumento: scrivi lì la password',
      icona: 'key',
      tool: 'proteggi',
      sicuro: true,
      fai: 'password',
      fuori: true,
    };
  },
  t => {
    const m = t.match(/^(?:(?:togli|elimina|rimuovi|leva)(?:re|ere)? (?:la |le )?(?:password|protezione)|sblocca(?:re|lo)?)\b\s*(.*)$/);
    if (!m || !vuoto(m[1])) return null;
    return {
      titolo: 'Togli la password',
      desc: 'il documento si apre senza chiederla',
      icona: 'key',
      tool: 'proteggi',
      sicuro: /password|protezione/.test(t),
      fai: 'sblocca',
      fuori: true,
    };
  },
  t => {
    const m = t.match(/^(?:togli|elimina|rimuovi|leva|cancella)(?:re|ere)? (?:la |le )?(?:filigran[ae]|watermark)\b\s*(.*)$/);
    if (!m || !vuoto(pagine(m[1]).resto) || (pagine(m[1]).spec && pagine(m[1]).spec.k !== 'tutte')) return null;
    return {
      titolo: 'Togli la filigrana',
      desc: 'il resto non cambia',
      icona: 'eraser',
      tool: 'filigrana',
      sicuro: true,
      fai: 'viaFiligrana',
    };
  },
  t => {
    // «un altro file», «altri pdf», «una scansione»: serve dire che il file è un altro, «unisci pdf» resta una ricerca
    const m =
      t.match(
        /^(?:unisci|attacca|accoda)(?:re|lo)?(?: (?:il |questo )?(?:documento|file|pdf))? (?:(?:con|a|ad) )?(?:un altro|un'altra|altri|altre|un|una|dei|delle)(?: (?:file|pdf|document[oi]|foto|immagin[ei]|scansion[ei]))?\b\s*(.*)$/,
      ) || t.match(/^(?:aggiungi|inserisci)(?:re)? (?:un altro|altri|un|dei) (?:file|pdf|document[oi])\b\s*(.*)$/);
    if (!m) return null;
    const inizio = /\b(?:all'inizio|in cima|davanti|prima di tutto)/.test(m[1]);
    const p = pagine(m[1].replace(/\b(?:all'inizio|in cima|davanti|prima di tutto|in fondo|alla fine|dopo)\b/g, ' ').replace(/\bqui\b/, 'questa'));
    if (p.spec?.k === 'tutte' || !vuoto(p.resto)) return null;
    return {
      titolo: `Unisci un altro file ${inizio ? 'all’inizio' : p.spec ? 'dopo ' + dette(p.spec) : 'in fondo'}`,
      desc: 'PDF, foto, Word, Excel: lo scegli adesso',
      icona: 'plus',
      tool: 'ordina',
      sicuro: true,
      fai: 'unisci',
      pagine: p.spec,
      dove: inizio ? 'inizio' : null,
      fuori: true,
    };
  },
  t => {
    if (!/^(?:affianca|metti accanto|apri accanto)(?:re)?(?: (?:un|una|un altro|altro|il|due|i due))?(?: (?:file|pdf|document[oi]))*$/.test(t)) return null;
    return {
      titolo: 'Affianca un altro documento',
      desc: 'Sposti le pagine dall’uno all’altro: lo scegli adesso',
      icona: 'columns',
      tool: 'ordina',
      sicuro: true,
      fai: 'affianca',
      fuori: true,
    };
  },
  /* —— tutto il documento —— */
  t => {
    const m = t.match(/^(?:comprim(?:i|ere)|alleggerisc(?:i|e)|alleggerire|rimpicciolisci|riduci(?: (?:il )?(?:peso|dimension[ei]))?)\b\s*(.*)$/);
    if (!m) return null;
    let r = m[1],
      limite = 0,
      da = 1,
      come = '';
    const riduci = t === 'riduci';
    const mb = r.match(/\b(?:sotto|entro|fino|max|massimo|al massimo|meno|a|di|i|gli)?\s*(?:a |di |i |gli )?(\d+(?:[.,]\d+)?) ?(mb|mega|megabyte|kb)\b/);
    if (mb) {
      limite = parseFloat(mb[1].replace(',', '.')) * (mb[2] === 'kb' ? 1024 : 1048576);
      r = r.replace(mb[0], ' ').replace(/\b(?:sotto|entro|massimo)\b/, ' ');
      come = 'sotto ' + fmtSize(limite);
    } else if (/\bpec\b/.test(r)) ((limite = LIMITI.pec), (r = r.replace(/\b(?:la )?pec\b/, ' ')), (come = 'per la PEC'));
    else if (/\b(?:e-?mail|posta|mail)\b/.test(r)) ((limite = LIMITI.email), (r = r.replace(/\b(?:e-?mail|posta|mail)\b/, ' ')), (come = 'per l’email'));
    else if (/\bportal[ei]\b/.test(r)) ((limite = LIMITI.portale), (r = r.replace(/\bportal[ei]\b/, ' ')), (come = 'per un portale'));
    if (/\bsenza perdit[ae](?: di qualita)?\b/.test(r)) ((da = 0), (r = r.replace(/\bsenza perdit[ae](?: di qualita)?\b/, ' ')), (come ||= 'senza perdita'));
    else if (/\b(?:al )?(?:massimo|massima)\b/.test(r)) ((da = 3), (r = r.replace(/\b(?:al )?(?:massimo|massima)\b/, ' ')), (come ||= 'al massimo'));
    else if (/\b(?:molto|forte|tanto)\b/.test(r)) ((da = 2), (r = r.replace(/\b(?:molto|forte|tanto)\b/, ' ')), (come ||= 'forte'));
    else if (limite) da = 0;
    if (!vuoto(r) || riduci) return null;
    return {
      titolo: `Comprimi${come ? ' ' + come : ''}`,
      desc: limite ? `il livello migliore che sta sotto ${fmtSize(limite)}` : `livello «${LIVELLI[da].name}»`,
      icona: 'compress',
      tool: 'comprimi',
      sicuro: !!come,
      fai: 'comprimi',
      limite,
      da,
      pesante: true,
    };
  },
  t => {
    const m = t.match(
      /^(?:(?:aggiungi|metti|inserisci|scrivi)\s+(?:i |il )?(?:numer[oi]|numerazione)|numera|numer[oi] (?:di |delle )?pagin[ae]|numerazione|numeri)\b\s*(.*)$/,
    );
    if (!m) return null;
    let r = m[1].replace(/^(?:di |delle |alle |le )?pagin[ae]\b/, ' ');
    const o = {};
    const via = (re, f) => {
      const x = r.match(re);
      if (!x) return;
      f(x);
      r = r.replace(re, ' ');
    };
    let v = 'b',
      z = 'c',
      posto = false;
    via(/\b(?:senza|salta(?:ndo)?|tranne|esclus[ao]|eccetto) (?:la )?(?:copertina|prima(?: pagina)?)\b/, () => (o.skipFirst = true));
    via(/\b(?:partendo |inizia(?:ndo)? |parti )?(?:da|dal|dal numero) (\d+)\b/, x => (o.start = +x[1]));
    via(/\b(?:in )?alto\b/, () => ((v = 't'), (posto = true)));
    via(/\b(?:in )?basso\b/, () => (posto = true));
    via(/\b(?:a )?destra\b/, () => ((z = 'r'), (posto = true)));
    via(/\b(?:a )?sinistra\b/, () => ((z = 'l'), (posto = true)));
    via(/\b(?:al )?centro\b/, () => (posto = true));
    via(/\bsolo (?:il )?numero\b/, () => (o.format = '{n}'));
    if (!vuoto(r)) return null;
    o.pos = v + z;
    const extra = [o.start ? `da ${o.start}` : null, o.skipFirst ? 'senza la prima pagina' : null].filter(Boolean);
    return {
      titolo: `Aggiungi i numeri di pagina ${POSTI[o.pos]}${extra.length ? ', ' + extra.join(', ') : ''}`,
      desc: `«${(o.format || NUMERI.format).replace('{n}', o.start || 1).replace('{N}', '…')}»`,
      icona: 'hash',
      tool: 'numeri',
      sicuro: posto || extra.length > 0 || /^(?:numera |aggiungi|metti|inserisci)/.test(t),
      fai: 'numeri',
      opz: o,
    };
  },
  (t, com) => {
    const m = com.match(/^\s*(?:(?:aggiungi|metti|inserisci|scrivi)\s+)?(?:la\s+|una\s+)?(?:filigrana|watermark)\s+(.+)$/i);
    if (!m) return null;
    let testo = m[1].trim(),
      layout = 'diag';
    for (const [re, l] of [
      [/[\s,]+(?:in\s+)?diagonale$/i, 'diag'],
      [/[\s,]+al\s+centro$/i, 'center'],
      [/[\s,]+in\s+basso$/i, 'bottom'],
      [/[\s,]+ripetut[ao]$/i, 'tile'],
    ])
      if (re.test(testo)) ((testo = testo.replace(re, '')), (layout = l));
    testo = testo
      .replace(/^(?:con (?:scritto|il testo) )/i, '')
      .replace(/^[«"“']+|[»"”']+$/g, '')
      .trim();
    if (!testo || /^(?:pdf|su|sul|a|al)\b/i.test(testo) || testo.length > 60) return null;
    if (testo === testo.toLowerCase() && testo.length <= 14) testo = testo.toUpperCase();
    return {
      titolo: `Filigrana «${testo}» ${{ diag: 'in diagonale', center: 'al centro', bottom: 'in basso', tile: 'ripetuta' }[layout]}`,
      desc: 'leggera',
      icona: 'type',
      tool: 'filigrana',
      sicuro: true,
      fai: 'filigrana',
      opz: { kind: 'text', text: testo, layout },
    };
  },
  (t, com) => {
    const m = t.match(/^(oscura(?:re)?|censura(?:re)?|nascond(?:i|ere)|anonimizza(?:re)?|annerisci)\b\s*(.*)$/);
    if (!m) return null;
    let r = m[2];
    const base = { icona: 'redact', tool: 'oscura', fai: 'oscura', fuori: true };
    const cats = [];
    for (const [c, re] of DATI)
      if (re.test(r)) {
        cats.push(c);
        r = r.replace(re, ' ');
      }
    if (cats.length && vuoto(r.replace(/\btutt[iaeo]\b/g, ' ')))
      return {
        ...base,
        titolo: `Oscura ${LISTA(cats.map(c => (c === 'iban' ? 'IBAN' : dentro(PiiKit.CATS[c]))))}`,
        desc: 'li trovo, li controlli e confermi',
        sicuro: true,
        cats,
      };
    if (vuoto(m[2].replace(/\bdati (?:sensibili|personali)\b|\btutt[iaeo]\b|\bdati\b/g, ' ')))
      return {
        ...base,
        titolo: 'Oscura i dati sensibili',
        desc: 'li trovo, li controlli e confermi',
        sicuro: /anonim/.test(m[1]) || /\bdati\b/.test(m[2]),
        cats: null,
      };
    // il resto è il testo da cercare, scritto com'è
    const testo = com
      .trim()
      .replace(/^\S+\s+/, '')
      .replace(/^(?:il nome|la parola|le parole|il testo|tutti i)\s+/i, '')
      .replace(/^[«"“']+|[»"”']+$/g, '')
      .trim();
    // «oscura pdf», «oscura documento»: si cerca lo strumento
    if (testo.length < 3 || vuoto(pulisci(testo))) return null;
    return { ...base, titolo: `Oscura «${testo}» ovunque compare`, desc: 'lo trovo, controlli e confermi', sicuro: true, testo };
  },
  t => {
    const m = t.match(
      /^(?:rendi(?:lo)?(?: (?:il )?(?:documento|pdf|file))? ricercabile|(?:fai (?:l')?)?ocr|riconosci (?:il )?testo|leggi (?:la )?scansione)\b\s*(.*)$/,
    );
    if (!m || !vuoto(m[1])) return null;
    return {
      titolo: 'Rendi ricercabile (OCR)',
      desc: 'legge le pagine scansionate',
      icona: 'ocr',
      tool: 'ocr',
      sicuro: t !== 'ocr',
      fai: 'ocr',
      pesante: true,
    };
  },
  t => {
    const m = t.match(
      /^((?:converti|trasforma|salva|esporta|fai|porta)(?:lo)?\s+)?(?:(?:il |questo )?(?:documento|file|pdf) )?(?:in |come )?pdf ?[/-]? ?a(?: ?-? ?([123]) ?b?)?$/,
    );
    if (!m) return null;
    return {
      titolo: `Converti in PDF/A${m[2] ? '-' + m[2] : ''}`,
      desc: 'per la conservazione e gli uffici',
      icona: 'pdfa',
      tool: 'pdfa',
      sicuro: !!m[1],
      fai: 'pdfa',
      parte: +m[2] || 1,
      pesante: true,
    };
  },
  t => {
    const m = t.match(/^(?:converti|trasforma|esporta|salva)(?:lo)?\s+(?:(?:il |questo )?(?:documento|file|pdf) )?(?:in |come )?(word|docx|excel|xlsx)$/);
    if (!m) return null;
    const w = /word|docx/.test(m[1]);
    return {
      titolo: `Converti in ${w ? 'Word' : 'Excel'}`,
      desc: 'apre lo strumento e parte subito',
      icona: w ? 'textedit' : 'table',
      tool: w ? 'word' : 'excel',
      sicuro: true,
      fai: 'converti',
      fuori: true,
    };
  },
  // «word in inglese», «excel in un foglio solo», «4 pagine per foglio»: lo strumento con le sue scelte, e parte
  t => {
    const l = lavoroDetto(t, { adatto: sulDocumento });
    return l?.certo ? comandoDi(l, 'apre lo strumento e parte subito') : null;
  },
  /* —— la barra —— */
  (t, com) => {
    const m = com.match(/^\s*(?:rinomina(?:lo)?|chiama(?:lo)?)\s+(?:(?:il\s+)?(?:documento|file|pdf)\s+)?(?:in\s+|come\s+)?(.+)$/i);
    if (!m) return null;
    const nome = m[1]
      .replace(/^[«"“']+|[»"”']+$/g, '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\.pdf$/i, '');
    return nome.length > 1 && !vuoto(pulisci(nome))
      ? { titolo: `Rinomina in «${nome}.pdf»`, icona: 'edit', sicuro: true, fai: 'rinomina', nome, fuori: true }
      : null;
  },
  t => {
    const m = t.match(
      /^(?:vai|salta|apri|mostra(?:mi)?)?\s*(?:a |alla |al |la )?(?:pagina|pag\.?) (\d+|ultima)$|^(?:vai|salta) (?:a |alla )(?:pagina )?(\d+|prima|ultima|fine|inizio)(?: pagina)?$/,
    );
    if (!m) return null;
    const x = m[1] || m[2],
      spec = /\d/.test(x) ? { k: 'lista', t: x } : { k: 'una', q: /ultima|fine/.test(x) ? 'ultima' : 'prima' };
    return { titolo: `Vai a${dette(spec).replace(/^la /, 'lla ').replace(/^l’/, 'll’')}`, icona: 'eye', sicuro: true, fai: 'vai', pagine: spec, fuori: true };
  },
  t => {
    const AZIONI = [
      [/^(?:scarica|salva)(?:lo)?$/, 'Scarica il documento', 'download', 'scarica'],
      [/^stampa(?:lo|re)?$/, 'Stampa il documento', 'print', 'stampa'],
      [/^(?:condividi|invia|manda)(?:lo)?$/, 'Condividi il documento', 'share', 'condividi'],
      [/^(?:annulla|torna indietro|indietro)$/, 'Annulla l’ultimo passaggio', 'undo', 'annulla'],
      [
        /^(?:rifai|ripeti|fai|applica)(?:lo|re)?(?: (?:gli )?(?:stessi )?passaggi)?(?: anche)? (?:su|con) (?:altri|un altro|piu)(?: documenti)?$|^(?:gli )?stessi passaggi(?: (?:su|con) altri)?$/,
        'Rifai gli stessi passaggi su altri PDF',
        'layers',
        'altri',
      ],
      [/^(?:versioni|cronologia|storia)$/, 'Vedi le versioni del documento', 'clock', 'versioni'],
      [/^(?:chiudi|chiudilo)$/, 'Chiudi il documento', 'x', 'chiudi'],
    ];
    const s = t.replace(/\s+(?:il |questo |del |ultima |ultimo |l')?(?:documento|file|pdf|passaggio|modifica)$/, '');
    const a = AZIONI.find(([re]) => re.test(s));
    return a ? { titolo: a[1], icona: a[2], fai: a[3], sicuro: true, fuori: true } : null;
  },
];

/* ---------- la frase intera ---------- */
export const contesto = () => {
  const v = Flow.current(),
    V = Moduli.Viewer?.current,
    N = v?.pages || 0;
  return { N, pagina: V?.el?.isConnected ? V.page : 1, scelte: N ? Scelte.prendi(N) : null, v };
};
export function uno(frase) {
  const t = pulisci(frase);
  if (!t) return null;
  for (const r of REGOLE) {
    const c = r(t, frase);
    if (c) return c;
  }
  return null;
}
/* più comandi uniti da «e» o da una virgola: «ruota tutto e comprimi per PEC», «numera, filigrana BOZZA e scarica».
   La «e» sta anche dentro un comando solo («ruota la 2 e la 4», «oscura nomi e indirizzi»): si divide subito solo se dopo
   c'è un verbo che apre un altro comando, altrimenti solo quando la frase intera non si capisce. Fra virgolette mai. */
const VERBO =
  /^(?:ruota|gira|capovolg|raddrizza|elimina|cancella|togli|rimuov|leva|tieni|mantieni|estra|duplica|sposta|porta|metti|inverti|aggiungi|inserisci|dividi|separa|spezza|comprim|alleggeri|riduci|numera|oscura|censura|nascond|anonimizza|annerisci|rendi|converti|trasforma|esporta|salva|rinomina|vai|scarica|stampa|condividi|invia|annulla|chiudi|firma|proteggi|sblocca|unisci|attacca|accoda|i numeri|numeri (?:di pagina|in )|(?:la )?filigrana)/;
function scomponi(frase) {
  const dopo = [...frase.matchAll(/\s*,\s*(?:e\s+)?|\s+ed?\s+/gi)]
    .filter(m => !((frase.slice(0, m.index).match(/["“”«»]/g) || []).length % 2))
    .map(m => [frase.slice(0, m.index), frase.slice(m.index + m[0].length)])
    .filter(([a, b]) => a.trim() && b.trim());
  const prova = l => {
    for (const [a, b] of l) {
      const x = uno(a),
        y = x && scomponi(b);
      if (y) return [x, ...y];
    }
    return null;
  };
  const verbo = ([, b]) => VERBO.test(pulisci(b));
  const intera = () => {
    const c = uno(frase);
    return c && [c];
  };
  return prova(dopo.filter(verbo)) || intera() || prova(dopo.filter(x => !verbo(x)));
}
/* «ruota la 2 a destra e poi comprimi per PEC» → un comando con i suoi passi; null se la frase non è un comando.
   { titolo, desc, icona, tool, sicuro, ko (perché non si può), passi: [...], toccate: [le pagine di ogni passo, a parole] } */
export function capisci(frase, ctx = contesto()) {
  if (String(frase).trim().length < 3) return null;
  const su = suFile();
  if (su) return capisciSuFile(frase, su);
  if (!Flow.active()) return null;
  const passi = String(frase)
    .split(/\s*[,;]?\s+(?:e\s+)?poi\s+|\s*;\s*/i)
    .filter(x => x.trim())
    .map(scomponi)
    .flat();
  if (!passi.length || passi.some(p => !p)) return null;
  // un passo che porta fuori dal documento (estrai, scarica, apri uno strumento) può stare solo in fondo
  if (passi.slice(0, -1).some(p => p.fuori)) return null;
  const primo = passi[0];
  let ko = '';
  // passo per passo, le pagine che toccherà (dopo «elimina la 1» le pagine sono una di meno)
  const toccate = passi.map(() => '');
  if (ctx.N) {
    let n = ctx.N;
    for (const [i, p] of passi.entries())
      try {
        const x = tocca(p, n, ctx, !i);
        toccate[i] = x.pagine;
        n = x.n;
      } catch (e) {
        ko = i ? `Al passaggio ${i + 1}: ${dentro(e.message)}` : e.message;
        break;
      }
  }
  if (primo.fai === 'annulla' && !(Flow.state()?.cur > 0)) ko = 'Non c’è niente da annullare';
  const uniti = (...x) => x.filter(Boolean).join(' · ');
  return {
    passi,
    ko,
    toccate,
    titolo: passi.map((p, i) => (i ? dentro(p.titolo) : p.titolo)).join(', poi '),
    desc:
      ko ||
      (passi.length > 1 ? `${passi.length} passaggi, uno dopo l’altro` : uniti(toccate[0], primo.desc) || (primo.fuori ? 'subito' : 'subito, con Annulla')),
    icona: primo.icona,
    tool: primo.tool,
    pesante: passi.some(p => p.pesante),
    sicuro: passi.length > 1 || primo.sicuro,
  };
}
/* qualche frase da provare, adatta al documento; gia: gli strumenti degli ultimi lavori, che prendono il posto di altrettante
   frasi (per prime quelle che fanno la stessa cosa) */
export function esempi(gia = []) {
  const su = suFile(),
    max = (IS_TOUCH && innerWidth < 760 ? 4 : 7) - gia.length; // sul telefono poche: sotto ci sono i recenti
  if (su || !Flow.active()) return su ? esempiSuFile(su, gia, max) : [];
  const N = contesto().N;
  const tutti = [
    N > 4 ? 'ruota 3-5 a destra' : N > 1 ? 'ruota la 2 a destra' : 'ruota a destra',
    'comprimi per PEC',
    'oscura codici fiscali',
    'aggiungi numeri in basso a destra',
    'filigrana BOZZA',
    'firma l’ultima pagina',
    N > 3 ? 'estrai le prime 3' : N > 1 ? 'estrai la prima pagina' : 'converti in Word',
  ];
  const doppia = f => gia.includes(capisci(f)?.tool);
  return [...tutti.filter(f => !doppia(f)), ...tutti.filter(doppia)].slice(0, max);
}
export const Comandi = { suFile, suCosa, rifaiSuTutti, capisci, esempi, ultimi, nomeLavoro, rifaiLavoro, esegui, rifai, contesto, risolvi };
