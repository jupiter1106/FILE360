import { JSZip } from './app/librerie.js';
import { COMUNI_IT } from './comuni-it.js';
import { PH, articoli, chi, finali, genere, nomeBreve, val } from './contratti/articoli.js';
import {
  anniMinimi,
  annuoDi,
  controlla,
  dataEstesa,
  eur,
  eurLettere,
  fineDurata,
  lettere,
  mesiDurata,
  num,
  parseIso,
  piuGiorni,
  piuMesi,
  toIso,
} from './contratti/numeri-date.js';
import { FlowPdf } from './office/tag-pdf.js';
/* =====================================================================
   Contratti di locazione e comodato (analisi e fonti in docs/progetti/CONTRATTI.md)
   Compilazione guidata nella colonna laterale, anteprima del contratto dal vivo, clausole facoltative con i loro
   parametri, testo di ogni articolo modificabile, clausole personalizzate. Uscite: PDF accessibile (PDF/UA), Word
   (.docx) con stili veri, promemoria degli adempimenti con date e importi, lettera per la cedolare secca.
   Il testo segue le norme citate articolo per articolo; le clausole che la legge rende nulle non si generano mai
   (deposito oltre tre mensilità, foro diverso da quello dell'immobile, registro tutto al conduttore, aggiornamento
   oltre il 75% nell'uso diverso, rinuncia all'avviamento). Tutto resta nel browser.
   ===================================================================== */
/* ---------- tipi di contratto ---------- */
export const TIPI = {
  libero: {
    label: 'Abitativo 4+4 (canone libero)',
    desc: 'Il più diffuso: canone libero, 4 anni rinnovabili di altri 4.',
    titolo: 'CONTRATTO DI LOCAZIONE AD USO ABITATIVO',
    sotto: 'ai sensi dell’art. 2, comma 1, della legge 9 dicembre 1998, n. 431',
    anni: [4, 30],
    abit: true,
  },
  concordato: {
    label: 'Abitativo 3+2 (canone concordato)',
    desc: 'Canone entro i valori dell’Accordo territoriale del Comune: agevolazioni fiscali per tutte e due le parti.',
    titolo: 'CONTRATTO DI LOCAZIONE ABITATIVA A CANONE CONCORDATO',
    sotto: 'ai sensi dell’art. 2, comma 3, della legge 9 dicembre 1998, n. 431 e del D.M. 16 gennaio 2017',
    anni: [3, 30],
    abit: true,
    accordo: true,
  },
  transitorio: {
    label: 'Transitorio (da 1 a 18 mesi)',
    desc: 'Per un’esigenza temporanea del locatore o dell’inquilino, da indicare e documentare.',
    titolo: 'CONTRATTO DI LOCAZIONE ABITATIVA DI NATURA TRANSITORIA',
    sotto: 'ai sensi dell’art. 5, comma 1, della legge 9 dicembre 1998, n. 431 e del D.M. 16 gennaio 2017',
    mesi: [1, 18],
    abit: true,
  },
  studenti: {
    label: 'Studenti universitari (da 6 a 36 mesi)',
    desc: 'Per chi è iscritto all’università in un comune diverso da quello di residenza.',
    titolo: 'CONTRATTO DI LOCAZIONE ABITATIVA PER STUDENTI UNIVERSITARI',
    sotto: 'ai sensi dell’art. 5, commi 2 e 3, della legge 9 dicembre 1998, n. 431 e del D.M. 16 gennaio 2017',
    mesi: [6, 36],
    abit: true,
    accordo: true,
  },
  commerciale: {
    label: 'Uso diverso: negozio, ufficio, laboratorio (6+6)',
    desc: 'Attività commerciali, artigianali e professionali: 6 anni rinnovabili (9 per le attività alberghiere).',
    titolo: 'CONTRATTO DI LOCAZIONE AD USO DIVERSO DALL’ABITAZIONE',
    sotto: 'ai sensi degli artt. 27 e seguenti della legge 27 luglio 1978, n. 392',
    anni: [6, 30],
  },
  foresteria: {
    label: 'Uso foresteria (conduttore impresa)',
    desc: 'Abitazione locata a un’impresa per i suoi dipendenti, collaboratori od ospiti: durata libera.',
    titolo: 'CONTRATTO DI LOCAZIONE DI IMMOBILE AD USO FORESTERIA',
    sotto: 'ai sensi degli artt. 1571 e seguenti del codice civile',
    anni: [1, 30],
    fores: true,
  },
  box: {
    label: 'Box auto o posto auto',
    desc: 'Autorimessa o posto auto locato da solo, non insieme a un’abitazione: durata libera, rinnovo tacito.',
    titolo: 'CONTRATTO DI LOCAZIONE DI AUTORIMESSA',
    sotto: 'ai sensi degli artt. 1571 e seguenti del codice civile',
    anni: [1, 30],
    box: true,
  },
  fondo: {
    label: 'Affitto di fondo rustico (terreni agricoli)',
    desc: 'Almeno 15 anni; durata e patti diversi solo con l’assistenza delle organizzazioni agricole (art. 45 L. 203/1982).',
    titolo: 'CONTRATTO DI AFFITTO DI FONDO RUSTICO',
    sotto: 'ai sensi della legge 3 maggio 1982, n. 203',
    anni: [1, 30],
    fondo: true,
  },
  comodato: {
    label: 'Comodato d’uso gratuito',
    desc: 'L’immobile si dà in uso senza canone, per esempio a un figlio.',
    titolo: 'CONTRATTO DI COMODATO D’USO GRATUITO DI IMMOBILE',
    sotto: 'ai sensi degli artt. 1803 e seguenti del codice civile',
  },
};
export const isLoc = st => st.tipo !== 'comodato';
// genere delle parti: al femminile quando tutte le persone di quel lato sono donne (persone fisiche con «Sig.ra»);
// con più persone di genere diverso, o con una società, resta il maschile (come vuole la grammatica)
export const fem = list => list.length > 0 && list.every(p => p.tipo !== 'pg' && p.sesso === 'F');
export const pron = list => (list.length > 1 ? 'loro' : fem(list) ? 'lei' : 'lui');
export const isAbit = st => !!TIPI[st.tipo]?.abit;
export const R = st =>
  st.tipo === 'fondo'
    ? { A: 'concedente', B: 'affittuario', As: 'Concedente', Bs: 'Affittuario', Ap: 'concedenti', Bp: 'affittuari' }
    : st.tipo === 'comodato'
      ? { A: 'comodante', B: 'comodatario', As: 'Comodante', Bs: 'Comodatario', Ap: 'comodanti', Bp: 'comodatari' }
      : { A: 'locatore', B: 'conduttore', As: 'Locatore', Bs: 'Conduttore', Ap: 'locatori', Bp: 'conduttori' };

/* ---------- dati di partenza ---------- */
const persona = () => ({
  tipo: 'pf',
  sesso: '',
  nome: '',
  cognome: '',
  luogoN: '',
  provN: '',
  dataN: '',
  cf: '',
  comune: '',
  prov: '',
  indirizzo: '',
  cap: '',
  email: '',
  pec: '',
  tel: '',
  den: '',
  piva: '',
  lr: '',
  lrCf: '',
  lrRuolo: 'legale rappresentante',
});
export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nuovo = () => ({
  v: 1,
  tipo: 'libero',
  A: [persona()],
  B: [persona()],
  gar: { on: false, p: persona(), max: '' },
  imm: {
    comune: '',
    prov: '',
    indirizzo: '',
    cap: '',
    scala: '',
    piano: '',
    interno: '',
    descr: '',
    mq: '',
    arredo: 'no',
    inventario: '',
    cat: { sez: '', foglio: '', part: '', sub: '', categoria: '', classe: '', rendita: '' },
    pert: [],
    ape: { classe: '', codice: '' },
    riscAut: false,
    condominio: true,
    conviventi: '',
  },
  dur: { inizio: '', anni: 4, mesi: 12, alberghiero: false, termine: true, fine: '', preavviso: 30 },
  trans: { chi: 'conduttore', esigenza: '', doc: '', preavviso: 3 },
  stud: { universita: '', corso: '' },
  can: {
    mensile: '',
    periodo: 'mensile',
    giorno: 5,
    modo: 'bonifico',
    iban: '',
    intestatario: '',
    altro: '',
    istat: 75,
    cedolare: false,
    iva: false,
    alta: false,
    accordo: { comune: '', zona: '', assistenza: 'attestazione', org: '' },
  },
  dep: { mesi: 2 },
  spese: { oneri: 'acconto', acconto: '', utenze: 'conduttore' },
  comm: { attivita: '', pubblico: true },
  box: { uso: 'ricovero dell’autovettura del conduttore', targa: '', disdetta: 30 },
  fores: { destinatari: 'propri dipendenti, collaboratori e ospiti' },
  fondo: { terreni: [], deroga: false, org: '', coltivatore: true, coltura: '' },
  comod: { uso: 'abitazione del comodatario e della sua famiglia', parente: false, rel: 'figlio', spCond: 'comodatario', spReg: 'comodatario' },
  cl: {
    recesso: { on: false, mesi: 3 },
    animali: { on: false, mode: 'consenso' },
    fumo: { on: false },
    subParz: { on: false },
    assic: { on: false },
    risolutiva: { on: false, rate: 2 },
    visite: { on: true, giorni: 3 },
    migliorie: { on: true },
    pec: { on: false },
    regLoc: { on: false },
    verbale: { on: false, data: '', luce: '', gas: '', acqua: '', chiavi: '', note: '' },
    esonero: { on: false },
    bombole: { on: false },
    clima: { on: false },
    noPrel: { on: false },
  },
  pers: [],
  ov: {},
  ovT: {},
  off: {},
  der: {}, // valori fuori dai limiti di legge scelti consapevolmente: durata, deposito, istat, recesso
  firma: { luogo: '', data: isoToday() },
});
// una bozza vecchia o incompleta torna una bozza completa (i campi nuovi prendono il valore di partenza)
function normalizza(x) {
  const base = nuovo();
  const merge = (a, b) => {
    if (Array.isArray(a)) return Array.isArray(b) ? b : a;
    if (a && typeof a === 'object') {
      const o = { ...a };
      if (b && typeof b === 'object') for (const k of Object.keys(b)) o[k] = k in a ? merge(a[k], b[k]) : b[k];
      return o;
    }
    return b === undefined ? a : b;
  };
  const st = merge(base, x || {});
  st.A = (st.A && st.A.length ? st.A : [persona()]).map(p => ({ ...persona(), ...p }));
  st.B = (st.B && st.B.length ? st.B : [persona()]).map(p => ({ ...persona(), ...p }));
  st.gar.p = { ...persona(), ...(st.gar.p || {}) };
  if (!TIPI[st.tipo]) st.tipo = 'libero';
  return st;
}

/* ---------- controlli: codice fiscale, partita IVA, IBAN (gli stessi della compilazione dei moduli) ---------- */
const ODD = {
  0: 1,
  1: 0,
  2: 5,
  3: 7,
  4: 9,
  5: 13,
  6: 15,
  7: 17,
  8: 19,
  9: 21,
  A: 1,
  B: 0,
  C: 5,
  D: 7,
  E: 9,
  F: 13,
  G: 15,
  H: 17,
  I: 19,
  J: 21,
  K: 2,
  L: 4,
  M: 18,
  N: 20,
  O: 11,
  P: 3,
  Q: 6,
  R: 8,
  S: 12,
  T: 14,
  U: 16,
  V: 10,
  W: 22,
  X: 25,
  Y: 24,
  Z: 23,
};
const OMO = { L: 0, M: 1, N: 2, P: 3, Q: 4, R: 5, S: 6, T: 7, U: 8, V: 9 };
export function pivaOk(p) {
  p = String(p || '')
    .replace(/\s/g, '')
    .replace(/^IT/i, '');
  if (!/^\d{11}$/.test(p)) return false;
  let s = 0;
  for (let i = 0; i < 10; i++) {
    let d = +p[i];
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    s += d;
  }
  return (10 - (s % 10)) % 10 === +p[10];
}
export function cfOk(cf) {
  cf = String(cf || '')
    .toUpperCase()
    .replace(/\s/g, '');
  if (/^\d{11}$/.test(cf)) return pivaOk(cf);
  if (!/^[A-Z]{6}[\dLMNPQRSTUV]{2}[A-Z][\dLMNPQRSTUV]{2}[A-Z][\dLMNPQRSTUV]{3}[A-Z]$/.test(cf)) return false;
  let s = 0;
  for (let i = 0; i < 15; i++) {
    const c = cf[i];
    s += i % 2 === 0 ? ODD[c] : /\d/.test(c) ? +c : c.charCodeAt(0) - 65;
  }
  return String.fromCharCode(65 + (s % 26)) === cf[15];
}
/* comuni italiani (elenco ISTAT in comuni-it.js): codice catastale → Comune e provincia, Comune → provincia, suggerimenti */
export const Comuni = (() => {
  let byC = null,
    byN = null,
    list = null,
    sig = null;
  const key = s =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z]/g, '');
  const load = () => {
    if (byC) return;
    byC = new Map();
    byN = new Map();
    list = [];
    const src = typeof COMUNI_IT !== 'undefined' ? COMUNI_IT : null;
    sig = new Set(
      String(src?.sigle || '')
        .split(/\s+/)
        .filter(Boolean),
    );
    for (const e of String(src?.cc || '').split('|')) {
      if (e.length < 7) continue;
      const o = { c: e.slice(0, 4), s: e.slice(4, 6), n: e.slice(6), k: key(e.slice(6)) };
      byC.set(o.c, o);
      if (!byN.has(o.k)) byN.set(o.k, []);
      byN.get(o.k).push(o);
      list.push(o);
    }
  };
  return {
    pronti: () => (load(), list.length > 0),
    daCodice: c => (load(), byC.get(String(c || '').toUpperCase()) || null),
    daNome: n => (load(), byN.get(key(n)) || []),
    sigla: s => (load(), !sig.size || sig.has(String(s || '').toUpperCase())),
    // prima i nomi che iniziano così, poi quelli che contengono la parola
    cerca: (q, max = 8) => {
      load();
      const k = key(q);
      if (k.length < 2) return [];
      const a = [],
        b = [];
      for (const o of list) {
        if (o.k.startsWith(k)) a.push(o);
        else if (b.length < max && o.k.includes(k)) b.push(o);
      }
      return [...a.sort((x, y) => x.k.length - y.k.length), ...b].slice(0, max);
    },
  };
})();
// dal codice fiscale: sesso, data di nascita (l'anno a due cifre: il secolo che dà un'età fra 16 e 116 anni) e, se il
// codice catastale è di un Comune dell'elenco ISTAT, luogo e provincia di nascita (i Comuni soppressi e gli Stati esteri restano da scrivere)
export function daCf(cf) {
  cf = String(cf || '')
    .toUpperCase()
    .replace(/\s/g, '');
  if (!cfOk(cf) || /^\d/.test(cf)) return null;
  const dig = s => [...s].map(c => (/\d/.test(c) ? c : String(OMO[c]))).join('');
  const yy = +dig(cf.slice(6, 8)),
    mm = 'ABCDEHLMPRST'.indexOf(cf[8]) + 1;
  let dd = +dig(cf.slice(9, 11));
  if (!mm) return null;
  const sesso = dd > 40 ? 'F' : 'M';
  if (dd > 40) dd -= 40;
  const now = new Date().getFullYear();
  let y = 2000 + yy;
  if (now - y < 16) y -= 100;
  const out = { sesso, dataN: `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}` };
  const luogo = cf[11] === 'Z' ? null : Comuni.daCodice(cf[11] + dig(cf.slice(12, 15)));
  if (luogo) {
    out.luogoN = luogo.n;
    out.provN = luogo.s;
  }
  return out;
}
const IBAN_LEN = {
  IT: 27,
  SM: 27,
  VA: 22,
  DE: 22,
  FR: 27,
  ES: 24,
  AT: 20,
  BE: 16,
  CH: 21,
  GB: 22,
  IE: 22,
  LU: 20,
  NL: 18,
  PT: 25,
  MT: 31,
  SI: 19,
  HR: 21,
  GR: 27,
  PL: 28,
  RO: 24,
};
export function ibanOk(v) {
  const s = String(v || '')
    .toUpperCase()
    .replace(/\s/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (IBAN_LEN[s.slice(0, 2)] && IBAN_LEN[s.slice(0, 2)] !== s.length) return false;
  let m = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of n) m = (m * 10 + +d) % 97;
  }
  return m === 1;
}
export const ibanFmt = v =>
  String(v || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/(.{4})(?=.)/g, '$1 ');

/* il documento: intestazione, parti, articoli numerati (con le modifiche e gli articoli tolti), firme, allegati */
function documento(st) {
  const T = TIPI[st.tipo],
    r = R(st);
  KP = new WeakMap();
  st.A.forEach((p, i) => KP.set(p, 'A.' + i));
  st.B.forEach((p, i) => KP.set(p, 'B.' + i));
  if (st.gar?.p) KP.set(st.gar.p, 'gar.p');
  const parti = (list, ruolo, Rp) => {
    const t = list.map(chi).join(';\ne ');
    return `${t}${list.length > 1 ? `\n(di seguito, congiuntamente, «${ruolo}»)` : `\n(di seguito «${ruolo}»)`}`;
  };
  const intro = [
    'Con la presente scrittura privata, da valere a ogni effetto di legge, tra',
    parti(st.A, r.A),
    'e',
    parti(st.B, r.B),
    'si conviene e si stipula quanto segue.',
  ];
  const all = [...articoli(st), ...finali(st, r)];
  const arts = [],
    off = [];
  for (const a of all) {
    if (st.off[a.key] && !a.fixed) {
      off.push(a);
      continue;
    }
    const o = st.ov[a.key];
    const ot = typeof st.ovT?.[a.key] === 'string' && st.ovT[a.key].trim() ? st.ovT[a.key].trim() : null;
    arts.push({
      ...a,
      auto: a.paras,
      paras:
        typeof o === 'string'
          ? o
              .split(/\n{2,}/)
              .map(x => x.trim())
              .filter(Boolean)
          : a.paras,
      edited: typeof o === 'string' || !!ot,
      testoMano: typeof o === 'string',
      titoloMano: ot,
    });
  }
  arts.forEach((a, i) => (a.n = i + 1));
  const firme = [
    ...st.A.map(p => ({ ruolo: `${st.A.length > 1 ? 'Un' : 'Il'} ${r.A}`, nome: nomeBreve(p) })),
    ...st.B.map(p => ({ ruolo: `${st.B.length > 1 ? 'Un' : 'Il'} ${r.B}`, nome: nomeBreve(p) })),
  ];
  if (isLoc(st) && st.gar.on) firme.push({ ruolo: 'Il garante', nome: nomeBreve(st.gar.p) });
  if (st.tipo === 'fondo' && st.fondo.deroga)
    firme.push({ ruolo: 'Per le organizzazioni professionali agricole', nome: st.fondo.org.trim() || PH('organizzazioni', 'fondo.org') });
  const allegati = [];
  if (isLoc(st) && !['box', 'fondo'].includes(st.tipo) && st.imm.ape.classe && st.imm.ape.classe !== 'esente')
    allegati.push('attestato di prestazione energetica (APE)');
  if (st.imm.arredo !== 'no' && !['box', 'fondo', 'commerciale'].includes(st.tipo)) allegati.push('inventario degli arredi');
  if (st.cl.verbale.on) allegati.push('verbale di consegna');
  if (st.imm.condominio && (isAbit(st) || st.tipo === 'foresteria' || st.tipo === 'box')) allegati.push('regolamento di condominio');
  if (st.tipo === 'transitorio') allegati.push(`documentazione dell’esigenza transitoria (${val(st.trans.doc, 'documento', 'trans.doc')})`);
  const appendici = [];
  if (st.imm.arredo !== 'no' && !['box', 'fondo', 'commerciale'].includes(st.tipo))
    appendici.push({
      key: 'inventario',
      title: 'Allegato – Inventario degli arredi',
      items: st.imm.inventario
        .split('\n')
        .map(x => x.trim())
        .filter(Boolean),
    });
  if (st.cl.verbale.on) {
    const v = st.cl.verbale;
    appendici.push({
      key: 'verbale',
      title: 'Allegato – Verbale di consegna',
      rows: [
        ['Data della consegna', v.data ? dataEstesa(v.data) : ''],
        ['Lettura contatore energia elettrica', v.luce],
        ['Lettura contatore gas', v.gas],
        ['Lettura contatore acqua', v.acqua],
        ['Chiavi consegnate', v.chiavi],
        ['Stato dell’immobile e osservazioni', v.note],
      ],
    });
  }
  const eli = t =>
    typeof t !== 'string'
      ? t
      : t.replace(
          /\b([Dd]al|[Aa]l|[Dd]el|[Nn]el) (8|11|18)(?= (?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b)/g,
          (m, a, n) => ({ dal: 'dall’', Dal: 'Dall’', al: 'all’', Al: 'All’', del: 'dell’', Del: 'Dell’', nel: 'nell’', Nel: 'Nell’' })[a] + n,
        );
  arts.forEach(a => {
    a.paras = a.paras.map(eli);
    a.auto = a.auto.map(eli);
  });
  // «affittuario» comincia per vocale: gli articoli generici («il conduttore») diventano «l’affittuario», «dell’affittuario»…
  if (st.tipo === 'fondo') {
    const g = t =>
      typeof t !== 'string'
        ? t
        : t
            .replace(
              /\b([Ii]l|[Aa]l|[Dd]el|[Dd]al|[Nn]el|[Ss]ul) (affittuari[oa])\b/g,
              (m, a, w) =>
                ({
                  il: 'l’',
                  Il: 'L’',
                  al: 'all’',
                  Al: 'All’',
                  del: 'dell’',
                  Del: 'Dell’',
                  dal: 'dall’',
                  Dal: 'Dall’',
                  nel: 'nell’',
                  Nel: 'Nell’',
                  sul: 'sull’',
                  Sul: 'Sull’',
                })[a] + w,
            )
            .replace(
              /\b([Ii]|[Dd]ei|[Aa]i|[Dd]ai) (affittuari)\b/g,
              (m, a, w) => ({ i: 'gli', I: 'Gli', dei: 'degli', Dei: 'Degli', ai: 'agli', Ai: 'Agli', dai: 'dagli', Dai: 'Dagli' })[a] + ' ' + w,
            );
    arts.forEach(a => {
      a.title = g(a.title);
      a.paras = a.paras.map(g);
      a.auto = a.auto.map(g);
    });
    off.forEach(a => {
      a.title = g(a.title);
    });
    intro.forEach((t, i) => (intro[i] = g(t)));
    firme.forEach(f => (f.ruolo = g(f.ruolo)));
  }
  // genere delle parti (il testo scritto a mano resta com'è)
  const gA = fem(st.A),
    gB = fem(st.B),
    gG = isLoc(st) && st.gar.on && fem([st.gar.p]);
  if (gA || gB || gG) {
    const nomi = [...(gA ? [r.Ap, r.A] : []), ...(gB ? [r.Bp, r.B] : []), ...(gG ? ['garante'] : [])],
      G = t => genere(t, nomi, { B: gB });
    intro.forEach((t, i) => (intro[i] = G(t)));
    firme.forEach(f => (f.ruolo = G(f.ruolo)));
    off.forEach(a => {
      a.title = G(a.title);
    });
    arts.forEach(a => {
      a.title = G(a.title);
      a.auto = a.auto.map(G);
      if (!a.testoMano) a.paras = a.paras.map(G);
    });
  }
  arts.forEach(a => {
    a.titoloAuto = a.title;
    if (a.titoloMano) a.title = a.titoloMano;
  });
  const on = arts.filter(a => a.onerous);
  const approv = on.length
    ? `Ai sensi e per gli effetti degli artt. 1341 e 1342 del codice civile, le parti dichiarano di aver letto e di ` +
      `approvare specificamente le clausole contenute nei seguenti articoli: ${on.map(a => `${a.n} (${a.title})`).join(', ')}.`
    : null;
  // intestazione, parti e chiusura si possono riscrivere a mano come gli articoli
  const ovS = k => (typeof st.ov?.[k] === 'string' ? st.ov[k] : null),
    par = t =>
      t
        .split(/\n{2,}/)
        .map(x => x.trim())
        .filter(Boolean);
  let title = T.titolo,
    sub = T.sotto,
    chiusa = `Letto, approvato e sottoscritto.\n${val(st.firma.luogo, 'luogo', 'firma.luogo')}, ${st.firma.data ? dataEstesa(st.firma.data) : PH('data', 'firma.data')}`;
  const auto = { _titolo: `${T.titolo}\n${T.sotto}`, _intro: intro.join('\n\n'), _chiusa: chiusa };
  if (ovS('_titolo') != null) {
    const [t1, ...t2] = ovS('_titolo').split('\n');
    title = t1.trim() || T.titolo;
    sub = t2.join(' ').trim();
  }
  const introF = ovS('_intro') != null ? par(ovS('_intro')) : intro;
  if (ovS('_chiusa') != null) chiusa = ovS('_chiusa').trim();
  return {
    title,
    sub,
    intro: introF,
    arts,
    off,
    approv,
    chiusa,
    auto,
    mano: { _titolo: ovS('_titolo') != null, _intro: ovS('_intro') != null, _chiusa: ovS('_chiusa') != null },
    firme,
    firme2: firme.filter(f => !/garante/.test(f.ruolo)),
    allegati,
    appendici,
    immBreve: `${st.imm.indirizzo.trim() || 'immobile'}${st.imm.comune.trim() ? ', ' + st.imm.comune.trim() : ''}`,
  };
}

/* ---------- testo a pezzi: **grassetto**, ⟦dato mancante⟧, a capo ---------- */
const segnaposto = x => {
  const i = x.indexOf('§');
  return i < 0 ? { ph: x } : { ph: x.slice(0, i), k: x.slice(i + 1) };
};
const senzaPercorsi = t => String(t).replace(/§[^⟧]*⟧/g, '⟧');
function pezzi(t) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|⟦([^⟧]*)⟧/g;
  let last = 0,
    m;
  const plain = (s, b) => {
    if (s) out.push({ t: s, b });
  };
  while ((m = re.exec(t))) {
    plain(t.slice(last, m.index));
    if (m[1] != null) {
      // grassetto, che può contenere segnaposto
      const inner = m[1];
      let l2 = 0,
        m2;
      const re2 = /⟦([^⟧]*)⟧/g;
      while ((m2 = re2.exec(inner))) {
        plain(inner.slice(l2, m2.index), true);
        out.push({ ...segnaposto(m2[1]), b: true });
        l2 = m2.index + m2[0].length;
      }
      plain(inner.slice(l2), true);
    } else out.push(segnaposto(m[2]));
    last = m.index + m[0].length;
  }
  plain(t.slice(last));
  return out;
}
const BLANK = '________________';
const mancanti = d => {
  const s = new Set();
  const scan = t => {
    for (const m of String(t).matchAll(/⟦([^⟧]*)⟧/g)) s.add(segnaposto(m[1]).ph);
  };
  [d.title, ...d.intro, ...d.arts.flatMap(a => a.paras), d.approv || '', d.chiusa, ...d.allegati].forEach(scan);
  return [...s];
};

/* ---------- PDF accessibile (FlowPdf: tag PDF/UA, titoli, lingua) ---------- */
async function pdf(st) {
  const d = documento(st),
    FAM = 'serif',
    SZ = 11;
  const runs = (t, o = {}) =>
    pezzi(t)
      .map(x =>
        x.ph != null
          ? [
              { t: BLANK, ...o, b: x.b || o.b },
              { t: ` (${x.ph})`, size: 7.5, color: '#555555' },
            ]
          : [{ t: x.t, ...o, b: x.b || o.b }],
      )
      .flat();
  const P = (t, o = {}) => ({ type: 'p', runs: runs(t, o.r || {}), size: SZ, fam: FAM, align: 'justify', lh: 1.32, after: 6, ...o });
  const B = [];
  B.push({ type: 'p', role: 'H1', runs: [{ t: d.title, b: true, size: 14 }], size: 14, fam: FAM, align: 'center', after: 3, lh: 1.2 });
  B.push({ type: 'p', runs: [{ t: d.sub, i: true, size: 10 }], size: 10, fam: FAM, align: 'center', after: 16 });
  d.intro.forEach((t, i) => B.push(P(t, { align: i % 2 === 0 && i !== 1 && i !== 3 ? 'left' : 'justify', after: 6 })));
  for (const a of d.arts) {
    B.push({ type: 'p', role: 'H2', runs: [{ t: `Art. ${a.n} – ${a.title}`, b: true }], size: SZ, fam: FAM, before: 8, after: 3, keepNext: true });
    a.paras.forEach(t => B.push(P(t)));
  }
  if (d.allegati.length) {
    B.push({ type: 'space', h: 4 }, P('Allegati:', { align: 'left', after: 2, r: { b: true }, keepNext: true }));
    d.allegati.forEach(t => B.push(P(t, { align: 'left', marker: '–', left: 18, hang: 12, after: 1 })));
  }
  B.push({ type: 'space', h: 8 });
  d.chiusa.split('\n').forEach(t => B.push(P(t, { align: 'left', after: 2, keepNext: true })));
  const firmeTab = list => ({
    type: 'table',
    cols: [1000, 1000],
    borders: false,
    pad: 6,
    rows: list
      .reduce((rows, f, i) => {
        if (i % 2 === 0) rows.push({ cells: [] });
        rows[rows.length - 1].cells.push({
          blocks: [
            P(f.ruolo, { align: 'left', after: 18 }),
            P('________________________________', { align: 'left', after: 1 }),
            { type: 'p', runs: runs(f.nome, { size: 9 }), size: 9, fam: FAM, after: 6 },
          ],
        });
        return rows;
      }, [])
      .map(r => (r.cells.length < 2 ? { cells: [{ ...r.cells[0], span: 2 }] } : r)),
  });
  B.push({ type: 'space', h: 10 }, firmeTab(d.firme));
  if (d.approv) {
    B.push({ type: 'space', h: 8 }, P(d.approv), firmeTab(d.firme2));
  }
  for (const ap of d.appendici) {
    B.push({ type: 'newpage' }, { type: 'p', role: 'H2', runs: [{ t: ap.title, b: true, size: 12 }], size: 12, fam: FAM, after: 10 });
    if (ap.items)
      ap.items.length
        ? ap.items.forEach(t => B.push(P(t, { align: 'left', marker: '–', left: 18, hang: 12, after: 2 })))
        : B.push(P('(da compilare)', { align: 'left' }));
    if (ap.rows)
      B.push({
        type: 'table',
        cols: [400, 600],
        borders: true,
        borderColor: '#999999',
        pad: 6,
        rows: ap.rows.map(([k, v]) => ({
          cells: [
            { blocks: [P(k, { align: 'left', after: 0, r: { b: true } })] },
            { blocks: [P(String(v || '').trim() || ' ', { align: 'left', after: 0, minH: 18 })] },
          ],
        })),
      });
    B.push({ type: 'space', h: 24 }, firmeTab(d.firme2));
  }
  const foot = [
    {
      type: 'p',
      runs: [
        { t: 'Pagina {PAGE} di {PAGES}', size: 8.5, color: '#555555' },
        { t: '  ·  Sigle delle parti: ______________  ______________', size: 8.5, color: '#555555' },
      ],
      size: 8.5,
      fam: FAM,
      align: 'center',
    },
  ];
  const out = await FlowPdf.make({
    size: FlowPdf.SIZES.a4,
    margins: { t: 64, r: 64, b: 72, l: 64 },
    blocks: B,
    title: `${d.title} – ${d.immBreve}`,
    lang: 'it-IT',
    footer: foot,
    footerY: 30,
    brand: false,
  });
  return { ...out, doc: d };
}

/* ---------- Word (.docx): stili veri (Titolo, Titolo 2), testo giustificato, numeri di pagina, segnaposto evidenziati ---------- */
async function docx(st) {
  const d = documento(st);
  const esc = s =>
    String(s ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rr = (t, { b = false, i = false, sz = null, hl = false, color = null } = {}) =>
    String(t)
      .split('\n')
      .map(
        (l, k) =>
          `${k ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}${hl ? '<w:highlight w:val="yellow"/>' : ''}</w:rPr><w:t ` +
          `xml:space="preserve">${esc(l)}</w:t></w:r>`,
      )
      .join('');
  const runs = (t, o = {}) =>
    pezzi(t)
      .map(x => (x.ph != null ? rr(`${BLANK} (${x.ph})`, { ...o, b: x.b || o.b, hl: true }) : rr(x.t, { ...o, b: x.b || o.b })))
      .join('');
  const para = (t, { style = null, jc = null, keep = false, o = {}, ind = null } = {}) =>
    `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keep ? '<w:keepNext/>' : ''}${ind ? `<w:ind w:left="${ind}" w:hanging="240"/>` : ''}${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr>${runs(t, o)}</w:p>`;
  const W = 11906 - 2 * 1134;
  const sign = list => {
    const rows = [];
    for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
    const cell = f =>
      `<w:tc><w:tcPr><w:tcW w:w="${W / 2}" w:type="dxa"/></w:tcPr>${f ? para(f.ruolo, { jc: 'left' }) + '<w:p/>' + para('________________________________', { jc: 'left' }) + para(f.nome, { jc: 'left', o: { sz: 18 } }) : '<w:p/>'}</w:tc>`;
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="nil"/>`).join('')}</w:tblBorders><w:tblLayout ` +
      `w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${W / 2}"/><w:gridCol w:w="${W / 2}"/></w:tblGrid>${rows.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(r[0])}${cell(r[1])}</w:tr>`).join('')}</w:tbl><w:p/>`
    );
  };
  let body = para(d.title, { style: 'Title' }) + para(d.sub, { style: 'Subtitle' });
  d.intro.forEach(t => (body += para(t)));
  for (const a of d.arts) {
    body += para(`Art. ${a.n} – ${a.title}`, { style: 'Heading2', keep: true });
    a.paras.forEach(t => (body += para(t)));
  }
  if (d.allegati.length) {
    body += para('Allegati:', { jc: 'left', o: { b: true }, keep: true });
    d.allegati.forEach(t => (body += para('– ' + t, { jc: 'left', ind: 360 })));
  }
  body += '<w:p/>' + para(d.chiusa, { jc: 'left', keep: true }) + '<w:p/>' + sign(d.firme);
  if (d.approv) body += para(d.approv) + sign(d.firme2);
  for (const ap of d.appendici) {
    body += `<w:p><w:r><w:br w:type="page"/></w:r></w:p>` + para(ap.title, { style: 'Heading2' });
    if (ap.items) (ap.items.length ? ap.items : ['(da compilare)']).forEach(t => (body += para('– ' + t, { jc: 'left', ind: 360 })));
    if (ap.rows) {
      const cw = [Math.round(W * 0.4), W - Math.round(W * 0.4)],
        bd = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')}</w:tblBorders>`;
      body += `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/>${bd}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${cw.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${ap.rows.map(([k, v]) => `<w:tr><w:trPr><w:trHeight w:val="440"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${cw[0]}" w:type="dxa"/></w:tcPr>${para(k, { jc: 'left', o: { b: true } })}</w:tc><w:tc><w:tcPr><w:tcW w:w="${cw[1]}" w:type="dxa"/></w:tcPr>${para(String(v || ''), { jc: 'left' })}</w:tc></w:tr>`).join('')}</w:tbl><w:p/>`;
    }
    body += sign(d.firme2);
  }
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',
    WNS =
      'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const sect =
    `<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar ` +
    `w:top="1134" w:right="1134" w:bottom="1247" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  const fld = code =>
    `<w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz ` +
    `w:val="17"/></w:rPr><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:rPr><w:sz ` +
    `w:val="17"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz ` +
    `w:val="17"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="17"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `${H}<w:ftr ${WNS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${rr('Pagina ', { sz: 17 })}${fld('PAGE')}${rr(' di ', { sz: 17 })}${fld('NUMPAGES')}${rr('  ·  Sigle delle parti: ______________  ______________', { sz: 17 })}</w:p></w:ftr>`;
  const styles =
    `${H}<w:styles ` +
    `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts ` +
    `w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz ` +
    `w:val="22"/><w:szCs w:val="22"/><w:lang w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing ` +
    `w:after="120" w:line="300" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
    (`<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next ` +
      `w:val="Subtitle"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/><w:outlineLvl ` +
      `w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>`) +
    (`<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next ` +
      `w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:after="320"/></w:pPr><w:rPr><w:i/><w:sz ` +
      `w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>`) +
    (`<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next ` +
      `w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:jc w:val="left"/><w:spacing w:before="200" ` +
      `w:after="60"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/></w:rPr></w:style></w:styles>`);
  const z = new JSZip(),
    now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  z.file(
    '[Content_Types].xml',
    `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ` +
      `ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ` +
      `ContentType="application/xml"/><Override PartName="/word/document.xml" ` +
      `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override ` +
      `PartName="/word/styles.xml" ` +
      `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override ` +
      `PartName="/word/footer1.xml" ` +
      `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override ` +
      `PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  z.file(
    '_rels/.rels',
    `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" ` +
      `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ` +
      `Target="word/document.xml"/><Relationship Id="rId2" ` +
      `Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" ` +
      `Target="docProps/core.xml"/></Relationships>`,
  );
  z.file(
    'word/_rels/document.xml.rels',
    `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" ` +
      `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship ` +
      `Id="rIdF1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" ` +
      `Target="footer1.xml"/></Relationships>`,
  );
  z.file('word/styles.xml', styles);
  z.file('word/footer1.xml', footer);
  z.file('word/document.xml', `${H}<w:document ${WNS}><w:body>${body}${sect}</w:body></w:document>`);
  z.file(
    'docProps/core.xml',
    `${H}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
      `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
      `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(d.title)}</dc:title><dc:language>it-IT</dc:language><dcterms:created ` +
      `xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`,
  );
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/* ---------- dopo la firma: scadenze, imposte, comunicazioni (calcolati sui dati e sulle pagine vere del PDF) ---------- */
function adempimenti(st, pagine = 0) {
  const loc = isLoc(st),
    abit = isAbit(st),
    ced = loc && abit && st.can.cedolare,
    r = R(st),
    items = [];
  const base = loc ? [st.firma.data, st.dur.inizio].filter(parseIso).sort()[0] : parseIso(st.firma.data) ? st.firma.data : null;
  const lim = base ? piuGiorni(base, loc ? 30 : 20) : null,
    dl = lim ? dataEstesa(lim) : 'la data che risulterà dalla firma';
  const fogli = Math.max(1, Math.ceil((pagine || 4) / 4)),
    bollo = fogli * 16;
  const tasse = {};
  if (loc) {
    const annuo = annuoDi(st),
      mesi = mesiDurata(st) || 12,
      primo = isFinite(annuo) ? (annuo / 12) * Math.min(12, mesi) : 0;
    const ridotta = st.tipo === 'concordato' && st.can.alta,
      imp = ridotta ? primo * 0.7 : primo;
    const totFondo = isFinite(annuo) ? (annuo * mesi) / 12 : 0;
    tasse.registro = st.tipo === 'fondo' ? (totFondo ? Math.max(67, Math.round(totFondo * 0.005)) : null) : primo ? Math.max(67, Math.round(imp * 0.02)) : null;
    tasse.bollo = ced ? 0 : bollo;
    items.push({
      t: `Registrazione entro il ${dl}`,
      d:
        `Con il modello RLI, online dal sito dell’Agenzia delle Entrate o presso un suo ufficio, entro 30 giorni dalla ` +
        `firma o dalla decorrenza se precedente (art. 17 D.P.R. 131/1986). Servono i dati catastali, già nel contratto.`,
    });
    if (ced)
      items.push({
        t: 'Cedolare secca: niente imposta di registro né bollo',
        d:
          `L’opzione si esercita nel modello RLI. L’aliquota è del ${ridotta || (st.tipo === 'concordato' && st.can.alta) ? '10%' : st.tipo === 'concordato' ? '21% (10% se il Comune è ad alta tensione abitativa)' : '21%'} ` +
          `sul canone. Prima dell’opzione consegna al ${r.B} la lettera di rinuncia all’aggiornamento del canone (art. 3, comma ` +
          `11, D.Lgs. 23/2011): è tra i file scaricati.`,
      });
    else if (st.tipo === 'fondo') {
      items.push({
        t: tasse.registro
          ? `Imposta di registro: circa ${eur(tasse.registro)} € per tutta la durata`
          : 'Imposta di registro: 0,50% dei canoni di tutta la durata',
        d:
          `Per l’affitto di fondi rustici l’imposta è dello 0,50% dell’ammontare dei canoni per l’intera durata, minimo ` +
          `67 €, metà a carico di ciascuna parte. I contratti non formati per atto pubblico o scrittura privata autenticata si ` +
          `possono registrare anche cumulativamente, entro il mese di febbraio, per quelli stipulati nell’anno precedente (art. 17, ` +
          `comma 3, D.P.R. 131/1986).`,
      });
      items.push({ t: `Imposta di bollo: ${eur(bollo)} € per ciascun originale firmato`, d: '16 € ogni 4 facciate per ciascun originale.' });
    } else {
      items.push({
        t: tasse.registro ? `Imposta di registro: circa ${eur(tasse.registro)} € per la prima annualità` : 'Imposta di registro: 2% del canone annuo',
        d:
          `2% del canone ${ridotta ? 'ridotto al 70% (canone concordato in Comune ad alta tensione abitativa) ' : ''}della ` +
          `prima annualità, minimo 67 €; per legge metà a carico di ciascuna parte${st.cl.regLoc.on ? ' (nel contratto: tutta a carico del ' + r.A + ')' : ''}. ` +
          `Per gli anni successivi si paga entro 30 giorni dall’inizio di ogni annualità con il modello F24 Elementi identificativi ` +
          `(codice 1501), oppure si paga subito l’intera durata con lo sconto previsto.`,
      });
      items.push({
        t: `Imposta di bollo: ${eur(bollo)} € per ciascun originale firmato`,
        d:
          `16 € ogni 4 facciate: il contratto ha ${pagine || '?'} ${pagine === 1 ? 'pagina' : 'pagine'}${pagine ? ` (${fogli} ${fogli === 1 ? 'marca' : 'marche'})` : ''}; ` +
          `con 2 originali sono ${eur(bollo * 2)} €. Con la registrazione online il bollo si paga nel modello RLI.`,
      });
    }
    if (abit)
      items.push({
        t: 'Comunicare l’avvenuta registrazione entro 60 giorni',
        d: `Il ${r.A} consegna la ricevuta della registrazione al ${r.B} e all’amministratore del condominio (art. 13, comma 1, L. 431/1998).`,
      });
    if (st.tipo === 'concordato')
      items.push({
        t: 'Canone concordato: attestazione e agevolazioni',
        d:
          `${st.can.accordo.assistenza === 'assistito' ? 'Il contratto è stipulato con l’assistenza delle organizzazioni.' : 'Per le agevolazioni fiscali chiedi a un’organizzazione firmataria dell’Accordo territoriale l’attestazione di rispondenza del contratto.'} Per il ${r.A}: ` +
          `IMU ridotta al 75% (L. 208/2015, art. 1, commi 53–54); per il ${r.B}: detrazione IRPEF prevista per i contratti concordati.`,
      });
    if (st.tipo === 'transitorio' && st.trans.chi === 'locatore')
      items.push({
        t: 'Prima della scadenza: confermare l’esigenza transitoria',
        d: `Il ${r.A} deve confermarla con lettera raccomandata prima della scadenza, altrimenti il contratto diventa un 4+4.`,
      });
    const mesiT = mesiDurata(st);
    const fine = mesiT && st.dur.inizio ? fineDurata(st.dur.inizio, mesiT) : null;
    if (fine && (st.tipo === 'libero' || st.tipo === 'concordato'))
      items.push({
        t: `Prima scadenza: ${dataEstesa(fine)}`,
        d: `Disdetta del ${r.A} (solo per i motivi dell’art. 3 L. 431/1998) entro il ${dataEstesa(toIso(piuMesi(fine, -6)))}, con lettera raccomandata ricevuta almeno sei mesi prima.`,
      });
    if (fine && st.tipo === 'fondo' && !st.fondo.deroga)
      items.push({
        t: `Scadenza: ${dataEstesa(fine)}`,
        d:
          `Senza disdetta comunicata con lettera raccomandata con avviso di ricevimento almeno un anno prima (entro il ${dataEstesa(toIso(piuMesi(fine, -12)))}) ` +
          `il contratto si rinnova per uguale durata (art. 4 L. 203/1982).`,
      });
    if (fine && st.tipo === 'box')
      items.push({
        t: `Scadenza: ${dataEstesa(fine)}, poi di anno in anno`,
        d: `La disdetta va comunicata almeno ${Math.max(1, +st.box.disdetta || 30)} giorni prima della scadenza.`,
      });
    if (fine && st.tipo === 'commerciale')
      items.push({
        t: `Prima scadenza: ${dataEstesa(fine)}`,
        d:
          `Eventuale diniego di rinnovo (solo per i motivi dell’art. 29 L. 392/1978) entro il ${dataEstesa(toIso(piuMesi(fine, st.dur.alberghiero ? -18 : -12)))}, ` +
          `con lettera raccomandata con avviso di ricevimento.`,
      });
    if (num(st.dep.mesi) > 0)
      items.push({
        t: 'Deposito cauzionale',
        d: `Gli interessi legali sul deposito vanno corrisposti al ${r.B} alla fine di ogni anno (art. 11 L. 392/1978).`,
      });
  } else {
    tasse.registro = 200;
    tasse.bollo = bollo;
    items.push({
      t: `Registrazione entro il ${dl}`,
      d: 'Il comodato scritto di un immobile va registrato entro 20 giorni dalla firma presso un ufficio dell’Agenzia delle Entrate, con il modello 69 e due copie firmate del contratto.',
    });
    items.push({ t: 'Imposta di registro: 200 € (misura fissa)', d: `Più il bollo: 16 € ogni 4 facciate per ciascun originale (${eur(bollo)} € a copia).` });
    if (st.comod.parente)
      items.push({
        t: 'IMU ridotta del 50% (comodato a figli o genitori)',
        d:
          'Se il comodante possiede in Italia un solo immobile abitativo (oppure un secondo, abitazione principale, ' +
          'nello stesso Comune), risiede e dimora nello stesso Comune, l’immobile non è di lusso (A/1, A/8, A/9) e il contratto è ' +
          'registrato. Va presentata la dichiarazione IMU (L. 208/2015, art. 1, comma 10).',
      });
  }
  if (st.tipo === 'foresteria')
    items.push({
      t: 'Chi abita la foresteria',
      d:
        `Se gli occupanti sono cittadini non UE, chi dà loro alloggio ne dà comunicazione all’autorità di pubblica ` +
        `sicurezza entro 48 ore (art. 7 D.Lgs. 286/1998): nel contratto l’obbligo è del ${r.B}.`,
    });
  if (!['commerciale', 'box', 'fondo', 'foresteria'].includes(st.tipo))
    items.push({
      t: `Se il ${r.B} è cittadino non UE`,
      d: 'Chi dà alloggio a un cittadino non UE ne dà comunicazione scritta all’autorità di pubblica sicurezza entro 48 ore (art. 7 D.Lgs. 286/1998).',
    });
  if (loc && !['box', 'fondo'].includes(st.tipo) && st.imm.ape.classe && st.imm.ape.classe !== 'esente')
    items.push({ t: 'Consegna una copia dell’APE', d: `Il contratto dichiara che il ${r.B} l’ha ricevuta (art. 6 D.Lgs. 192/2005).` });
  return { lim, items, tasse };
}

/* promemoria in PDF e lettera per la cedolare secca */
async function promemoriaPdf(st, pagine) {
  const a = adempimenti(st, pagine),
    d = documento(st),
    FAM = 'sans';
  const P = (t, o = {}) => ({ type: 'p', runs: [{ t, ...(o.r || {}) }], size: 10.5, fam: FAM, after: 4, lh: 1.3, ...o });
  const B = [
    { type: 'p', role: 'H1', runs: [{ t: 'Cosa fare dopo la firma', b: true, size: 16 }], size: 16, fam: FAM, after: 4 },
    P(`${d.title} – ${d.immBreve}`, { r: { color: '#555555' }, after: 14 }),
  ];
  a.items.forEach(x => {
    B.push({ type: 'p', role: 'H2', runs: [{ t: x.t, b: true }], size: 11, fam: FAM, before: 6, after: 2, keepNext: true }, P(x.d));
  });
  B.push(
    { type: 'space', h: 10 },
    P(
      'Importi e date sono calcolati sui dati inseriti e sulle norme vigenti al momento della preparazione: verificali con l’Agenzia delle Entrate o con un professionista prima di pagare.',
      { r: { i: true, color: '#555555' }, size: 9 },
    ),
  );
  return (
    await FlowPdf.make({
      size: FlowPdf.SIZES.a4,
      margins: { t: 60, r: 60, b: 60, l: 60 },
      blocks: B,
      title: 'Promemoria del contratto',
      lang: 'it-IT',
      brand: false,
    })
  ).bytes;
}
async function letteraCedolare(st) {
  const r = R(st),
    FAM = 'serif',
    mitt = st.A.map(nomeBreve).join(', '),
    dest = st.B.map(nomeBreve).join(', ');
  const P = (t, o = {}) => ({
    type: 'p',
    runs: pezzi(t).map(x => (x.ph != null ? { t: `${BLANK} (${x.ph})` } : { t: x.t, b: x.b })),
    size: 11,
    fam: FAM,
    after: 8,
    lh: 1.35,
    align: 'justify',
    ...o,
  });
  const B = [
    P(`Mittente: ${mitt}`, { align: 'left', after: 2 }),
    P(`Destinatario: ${dest}`, { align: 'left', after: 18 }),
    P('Raccomandata a mano / con avviso di ricevimento', { align: 'left', after: 18 }),
    {
      type: 'p',
      role: 'H1',
      runs: [{ t: 'Oggetto: opzione per la cedolare secca e rinuncia all’aggiornamento del canone (art. 3, comma 11, D.Lgs. n. 23/2011)', b: true }],
      size: 11,
      fam: FAM,
      after: 12,
    },
    P(
      `Con riferimento al contratto di locazione relativo all’immobile sito in ${val(st.imm.comune, 'Comune', 'imm.comune')}, ${val(st.imm.indirizzo, 'indirizzo', 'imm.indirizzo')}, decorrente dal ${st.dur.inizio ? dataEstesa(st.dur.inizio) : PH('data di inizio', 'dur.inizio')}, ${fem(st.A) ? 'la sottoscritta ' + genere(r.A, [r.A]) : 'il sottoscritto ' + r.A} ` +
        `comunica di voler optare per il regime della cedolare secca previsto dall’art. 3 del D.Lgs. n. 23/2011.`,
    ),
    P(
      'Comunica altresì di rinunciare, per tutto il periodo di durata dell’opzione, alla facoltà di chiedere l’aggiornamento del canone a qualsiasi titolo, compreso l’aggiornamento ISTAT.',
    ),
    P(`${val(st.firma.luogo, 'luogo', 'firma.luogo')}, ${st.firma.data ? dataEstesa(st.firma.data) : PH('data', 'firma.data')}`, {
      align: 'left',
      before: 10,
    }),
    P(`Il ${r.A}`, { align: 'left', before: 16, after: 22 }),
    P('________________________________', { align: 'left' }),
    P(`Per ricevuta, il ${r.B}`, { align: 'left', before: 22, after: 22 }),
    P('________________________________', { align: 'left' }),
  ];
  return (
    await FlowPdf.make({
      size: FlowPdf.SIZES.a4,
      margins: { t: 72, r: 72, b: 72, l: 72 },
      blocks: B,
      title: 'Comunicazione di opzione per la cedolare secca',
      lang: 'it-IT',
      brand: false,
    })
  ).bytes;
}

export const Contratti = {
  TIPI,
  R,
  Comuni,
  senzaPercorsi,
  nuovo,
  normalizza,
  persona,
  controlla,
  documento,
  articoli,
  pdf,
  docx,
  adempimenti,
  promemoriaPdf,
  letteraCedolare,
  mancanti,
  pezzi,
  cfOk,
  pivaOk,
  ibanOk,
  ibanFmt,
  daCf,
  lettere,
  eurLettere,
  eur,
  num,
  dataEstesa,
  fineDurata,
  mesiDurata,
  anniMinimi,
  isLoc,
  isAbit,
  isoToday,
  parseIso,
};

export let KP = new WeakMap(); // persona → percorso nei dati («A.0», «B.1», «gar.p»), preparato da documento()
