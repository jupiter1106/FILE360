import { Comuni, R, TIPI, cfOk, daCf, ibanOk, isLoc, isoToday, pivaOk } from '../contratti.js';
import { haNum } from './articoli.js';
/* Contratti: numeri in lettere, importi, durate e scadenze */
/* ---------- numeri in lettere (importi dei contratti) ---------- */
const U = [
  '',
  'uno',
  'due',
  'tre',
  'quattro',
  'cinque',
  'sei',
  'sette',
  'otto',
  'nove',
  'dieci',
  'undici',
  'dodici',
  'tredici',
  'quattordici',
  'quindici',
  'sedici',
  'diciassette',
  'diciotto',
  'diciannove',
];

const DEC = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];

function cent(n) {
  const c = Math.floor(n / 100),
    r = n % 100;
  let t = '';
  if (r < 20) t = U[r];
  else {
    const d = Math.floor(r / 10),
      u = r % 10;
    t = DEC[d];
    if (u === 1 || u === 8) t = t.slice(0, -1);
    t += U[u];
  }
  if (!c) return t;
  const h = c === 1 ? 'cento' : U[c] + 'cento';
  return /^o/.test(t) ? h.slice(0, -1) + t : h + t; // centotto, duecentottanta
}

export function lettere(n) {
  n = Math.floor(Math.abs(+n || 0));
  if (!n) return 'zero';
  const mld = Math.floor(n / 1e9),
    mil = Math.floor(n / 1e6) % 1000,
    k = Math.floor(n / 1000) % 1000,
    r = n % 1000;
  const parts = [];
  if (mld) parts.push(mld === 1 ? 'un miliardo' : cent(mld) + ' miliardi');
  if (mil) parts.push(mil === 1 ? 'un milione' : cent(mil) + ' milioni');
  let tail = '';
  if (k) tail += k === 1 ? 'mille' : cent(k) + 'mila';
  if (r) tail += cent(r);
  if (tail) parts.push(tail);
  let s = parts.join(' ');
  // «tre» in fondo a un numero composto vuole l'accento: ventitré, centotré, milletré
  if (n > 3 && /tre$/.test(s) && !/(^| )tre$/.test(s)) s = s.slice(0, -3) + 'tré';
  return s;
}

export const num = v => {
  const s = String(v ?? '')
    .trim()
    .replace(/\s/g, '');
  if (!s) return NaN;
  const t = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  return +t;
};

// 9.000,00 (il separatore delle migliaia anche a quattro cifre, come nei contratti)
export const eur = v => {
  const c = Math.round(Math.abs(v) * 100),
    i = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${v < 0 ? '-' : ''}${i},${String(c % 100).padStart(2, '0')}`;
};

export const eurLettere = v => {
  const c = Math.round(v * 100);
  return `${lettere(Math.floor(c / 100))}/${String(c % 100).padStart(2, '0')}`;
};

export const importo = v => `euro ${eur(v)} (${eurLettere(v)})`;

/* ---------- date ---------- */
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export const parseIso = s => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null;
};

export const toIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const dataEstesa = s => {
  const d = parseIso(s);
  return d ? `${d.getDate() === 1 ? '1°' : d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}` : '';
};

const dataBreve = s => {
  const d = parseIso(s);
  return d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';
};

// fine della durata: dal 1° febbraio per 4 anni → 31 gennaio (l'ultimo giorno compreso)
export function piuMesi(s, m) {
  const d = parseIso(s);
  if (!d) return null;
  const day = d.getDate();
  const e = new Date(d.getFullYear(), d.getMonth() + m, 1);
  e.setDate(Math.min(day, new Date(e.getFullYear(), e.getMonth() + 1, 0).getDate()));
  return e;
}

export function fineDurata(s, mesi) {
  const e = piuMesi(s, mesi);
  if (!e) return '';
  e.setDate(e.getDate() - 1);
  return toIso(e);
}

export const piuGiorni = (s, g) => {
  const d = parseIso(s);
  if (!d) return '';
  d.setDate(d.getDate() + g);
  return toIso(d);
};

export const anniMinimi = st =>
  st.tipo === 'commerciale' && st.dur.alberghiero ? 9 : st.tipo === 'fondo' ? (st.fondo.deroga ? 1 : 15) : TIPI[st.tipo].anni?.[0];

// il fondo rustico ha il canone annuo (si scrive quello); gli altri il canone mensile
export const annuoDi = st => {
  const v = num(st.can.mensile);
  return isFinite(v) ? (st.tipo === 'fondo' ? v : v * 12) : NaN;
};

export const RATE = { mensile: 12, trimestrale: 4, semestrale: 2, annuale: 1 };

// durata in mesi del contratto (i tipi «ad anni» la chiedono in anni)
export function mesiDurata(st) {
  const T = TIPI[st.tipo];
  const libera = !!st.der?.durata;
  if (T.anni) {
    const lo = anniMinimi(st);
    return (libera ? Math.max(1, Math.min(99, Math.round(+st.dur.anni || lo))) : Math.max(lo, Math.min(T.anni[1], Math.round(+st.dur.anni || lo)))) * 12;
  }
  if (T.mesi)
    return libera
      ? Math.max(1, Math.min(600, Math.round(+st.dur.mesi || T.mesi[0])))
      : Math.max(T.mesi[0], Math.min(T.mesi[1], Math.round(+st.dur.mesi || T.mesi[0])));
  return null;
}

/* ---------- controllo dei dati: obbligatori (bloccano il contratto definitivo) e avvisi ---------- */
export function controlla(st) {
  const req = [],
    warn = [];
  let tot = 0;
  const need = (sec, path, label, ok, msg) => {
    tot++;
    if (!ok) req.push({ sec, path, label, msg: msg || `Manca: ${label}`, need: true });
  };
  // dati scritti male: avviso accanto al campo (non blocca il contratto)
  const fmt = (sec, path, v, ok, msg) => {
    if (String(v ?? '').trim() && !ok) warn.push({ sec, path, msg });
  };
  const contatti = (sec, P, p) => {
    fmt(sec, P + 'cap', p.cap, /^\d{5}$/.test(String(p.cap).trim()), 'Il CAP ha 5 cifre');
    fmt(sec, P + 'prov', p.prov, Comuni.sigla(p.prov), 'Sigla di provincia inesistente: per esempio RM, MI, NA');
    for (const f of ['email', 'pec'])
      fmt(sec, P + f, p[f], /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(String(p[f]).trim()), 'Indirizzo e-mail incompleto: per esempio nome@dominio.it');
    fmt(sec, P + 'tel', p.tel, /\d{6,}/.test(String(p.tel).replace(/[\s./-]/g, '')), 'Il numero di telefono ha almeno 6 cifre');
  };
  const T = TIPI[st.tipo],
    r = R(st);
  const persone = (sec, list, ruolo) =>
    list.forEach((p, i) => {
      const P = `${sec}.${i}.`,
        n = list.length > 1 ? ` (${ruolo} ${i + 1})` : ` (${ruolo})`;
      if (p.tipo === 'pg') {
        need(sec, P + 'den', 'denominazione' + n, p.den.trim());
        need(sec, P + 'comune', 'comune della sede' + n, p.comune.trim());
        need(sec, P + 'indirizzo', 'indirizzo della sede' + n, p.indirizzo.trim());
        need(sec, P + 'cf', 'codice fiscale' + n, p.cf.trim());
        if (p.cf.trim() && !cfOk(p.cf))
          req.push({ sec, path: P + 'cf', label: 'codice fiscale' + n, msg: `Codice fiscale non valido${n}: controlla le cifre` });
        if (p.piva.trim() && !pivaOk(p.piva)) req.push({ sec, path: P + 'piva', label: 'partita IVA' + n, msg: `Partita IVA non valida${n}` });
        need(sec, P + 'lr', 'legale rappresentante' + n, p.lr.trim());
        if (p.lrCf.trim() && !cfOk(p.lrCf))
          warn.push({ sec, path: P + 'lrCf', msg: 'Codice fiscale del rappresentante non valido: controlla le lettere e le cifre' });
        contatti(sec, P, p);
      } else {
        need(sec, P + 'nome', 'nome' + n, p.nome.trim());
        need(sec, P + 'cognome', 'cognome' + n, p.cognome.trim());
        need(sec, P + 'luogoN', 'luogo di nascita' + n, p.luogoN.trim());
        need(sec, P + 'dataN', 'data di nascita' + n, parseIso(p.dataN));
        need(sec, P + 'cf', 'codice fiscale' + n, p.cf.trim());
        if (p.cf.trim() && !cfOk(p.cf))
          req.push({ sec, path: P + 'cf', label: 'codice fiscale' + n, msg: `Codice fiscale non valido${n}: controlla le lettere e le cifre` });
        else if (p.cf.trim()) {
          const d = daCf(p.cf);
          if (d && p.dataN && d.dataN.slice(5) !== p.dataN.slice(5))
            warn.push({ sec, path: P + 'dataN', msg: `Il codice fiscale${n} non corrisponde al giorno e mese di nascita indicati: controlla.` });
          if (d && d.luogoN && p.luogoN.trim() && !Comuni.daNome(p.luogoN).some(c => c.n === d.luogoN))
            warn.push({ sec, path: P + 'luogoN', msg: `Il codice fiscale indica la nascita a ${d.luogoN} (${d.provN}): controlla.` });
        }
        need(sec, P + 'comune', 'comune di residenza' + n, p.comune.trim());
        need(sec, P + 'indirizzo', 'indirizzo di residenza' + n, p.indirizzo.trim());
        fmt(sec, P + 'provN', p.provN, Comuni.sigla(p.provN) || /^EE$/i.test(p.provN.trim()), 'Sigla di provincia inesistente (per l’estero: EE)');
        contatti(sec, P, p);
      }
    });
  persone('A', st.A, r.A);
  persone('B', st.B, r.B);
  if (isLoc(st) && st.gar.on) {
    const g = st.gar.p;
    need('dep', 'gar.p.nome', 'nome del garante', g.nome.trim());
    need('dep', 'gar.p.cognome', 'cognome del garante', g.cognome.trim());
    need('dep', 'gar.p.cf', 'codice fiscale del garante', g.cf.trim() && cfOk(g.cf), g.cf.trim() ? 'Codice fiscale del garante non valido' : null);
    need('dep', 'gar.p.comune', 'residenza del garante', g.comune.trim() && g.indirizzo.trim());
    need('dep', 'gar.max', 'importo massimo garantito (art. 1938 c.c.)', num(st.gar.max) > 0);
  }
  const I = st.imm;
  fmt('imm', 'imm.prov', I.prov, Comuni.sigla(I.prov), 'Sigla di provincia inesistente: per esempio RM, MI, NA');
  fmt('imm', 'imm.cap', I.cap, /^\d{5}$/.test(String(I.cap).trim()), 'Il CAP ha 5 cifre');
  need('imm', 'imm.comune', st.tipo === 'fondo' ? 'Comune in cui si trovano i terreni' : 'Comune dell’immobile', I.comune.trim());
  if (st.tipo === 'fondo') {
    // terreni: almeno uno, con foglio e particella del Catasto Terreni
    const tr = st.fondo.terreni;
    need('imm', 'fondo.terreni', 'almeno un terreno (foglio e particella)', tr.length);
    tr.forEach((x, i) => {
      need('imm', `fondo.terreni.${i}.foglio`, `foglio del terreno ${i + 1}`, String(x.foglio || '').trim());
      need('imm', `fondo.terreni.${i}.part`, `particella del terreno ${i + 1}`, String(x.part || '').trim());
      fmt('imm', `fondo.terreni.${i}.foglio`, x.foglio, /\d/.test(String(x.foglio)), 'Il foglio è un numero (lo trovi nella visura)');
      fmt('imm', `fondo.terreni.${i}.sup`, x.sup, haNum(x.sup) > 0, 'Superficie in ettari, per esempio 1,2500');
    });
    if (+st.dur.anni < 15 && !st.fondo.deroga)
      warn.push({
        sec: 'dur',
        msg: 'Senza l’assistenza delle organizzazioni agricole la durata è di almeno 15 anni (art. 1 L. 203/1982): il contratto usa 15 anni.',
      });
    if (st.fondo.deroga)
      need(
        'dur',
        'fondo.org',
        'organizzazioni professionali agricole che assistono le parti',
        st.fondo.org.trim(),
        'Per i patti in deroga servono le organizzazioni professionali agricole che assistono le parti (art. 45 L. 203/1982)',
      );
  } else {
    need('imm', 'imm.indirizzo', 'indirizzo dell’immobile', I.indirizzo.trim());
    need('imm', 'imm.descr', 'descrizione dell’immobile', I.descr.trim());
    need('imm', 'imm.cat.foglio', 'foglio catastale', I.cat.foglio.trim());
    need('imm', 'imm.cat.part', 'particella catastale', I.cat.part.trim());
    need('imm', 'imm.cat.categoria', 'categoria catastale', I.cat.categoria.trim());
    if (I.cat.categoria.trim() && !/^[A-F]\/?\d{1,2}$/i.test(I.cat.categoria.trim()))
      warn.push({ sec: 'imm', path: 'imm.cat.categoria', msg: 'Categoria catastale insolita: di solito è come A/2, A/3, C/1, C/6.' });
    else if (st.tipo === 'box' && I.cat.categoria.trim() && !/^C\/?[67]$/i.test(I.cat.categoria.trim()))
      warn.push({
        sec: 'imm',
        path: 'imm.cat.categoria',
        msg: 'Un box o un posto auto è di solito in categoria C/6 (o C/7 se coperto ma aperto): controlla la visura.',
      });
    fmt('imm', 'imm.cat.foglio', I.cat.foglio, /\d/.test(I.cat.foglio), 'Il foglio è un numero (lo trovi nella visura)');
    fmt('imm', 'imm.cat.rendita', I.cat.rendita, num(I.cat.rendita) > 0, 'Rendita in euro, per esempio 523,58');
    fmt('imm', 'imm.mq', I.mq, num(I.mq) > 0, 'Superficie in metri quadrati, per esempio 75');
    if (!I.cat.sub.trim() && I.cat.foglio.trim() && I.cat.part.trim())
      warn.push({ sec: 'imm', path: 'imm.cat.sub', msg: 'Subalterno non indicato: quasi tutti gli appartamenti ne hanno uno (è nella visura).' });
  }
  // APE: non per box, posti auto e terreni (casi esclusi dall'obbligo)
  if (isLoc(st) && !['box', 'fondo'].includes(st.tipo)) need('imm', 'imm.ape.classe', 'classe energetica (APE)', I.ape.classe);
  if (st.tipo === 'foresteria' && st.B.some(p => p.tipo !== 'pg'))
    warn.push({
      sec: 'B',
      msg: 'Nell’uso foresteria il conduttore è un’impresa o un ente: scegli «Società o ente». Se il conduttore è una persona, il contratto giusto è un abitativo (4+4 o 3+2).',
    });
  if (I.arredo !== 'no' && !I.inventario.trim())
    warn.push({ sec: 'imm', msg: 'Immobile arredato: scrivi l’inventario degli arredi, diventa un allegato del contratto.' });
  // durata
  need('dur', 'dur.inizio', 'data di inizio', parseIso(st.dur.inizio));
  if (st.tipo === 'comodato' && st.dur.termine) {
    need('dur', 'dur.fine', 'data di fine del comodato', parseIso(st.dur.fine));
    if (parseIso(st.dur.fine) && parseIso(st.dur.inizio) && st.dur.fine <= st.dur.inizio)
      req.push({ sec: 'dur', path: 'dur.fine', label: 'data di fine', msg: 'La fine del comodato deve venire dopo l’inizio' });
  }
  // valori fuori dai limiti di legge: il contratto usa quelli di legge, a meno che chi compila non scelga consapevolmente il proprio
  const D = st.der || {},
    deroga = (key, path, sec, fuori, legale, scelto, effetto) => {
      if (!fuori) return;
      warn.push(
        D[key]
          ? { sec, path, der: key, on: true, msg: `Valore scelto da te, fuori dai limiti di legge (${legale}): ${effetto}` }
          : { sec, path, der: key, msg: `Fuori dai limiti di legge (${legale}): il contratto usa il valore di legge.`, scelto },
      );
    };
  if (T.anni && +st.dur.anni && +st.dur.anni < anniMinimi(st))
    deroga(
      'durata',
      'dur.anni',
      'dur',
      true,
      `almeno ${anniMinimi(st)} anni`,
      `${+st.dur.anni} ${+st.dur.anni === 1 ? 'anno' : 'anni'}`,
      'in caso di contestazione si applica la durata di legge.',
    );
  if (T.mesi && +st.dur.mesi && (+st.dur.mesi < T.mesi[0] || +st.dur.mesi > T.mesi[1]))
    deroga(
      'durata',
      'dur.mesi',
      'dur',
      true,
      `da ${T.mesi[0]} a ${T.mesi[1]} mesi`,
      `${+st.dur.mesi} mesi`,
      st.tipo === 'transitorio' ? 'oltre 18 mesi il contratto può essere ricondotto al 4+4.' : 'in caso di contestazione si applica la durata di legge.',
    );
  if (st.tipo === 'transitorio') {
    need('dur', 'trans.esigenza', 'esigenza transitoria', st.trans.esigenza.trim());
    need('dur', 'trans.doc', 'documento che prova l’esigenza', st.trans.doc.trim());
  }
  if (st.tipo === 'studenti') {
    need('B', 'stud.universita', 'università del conduttore', st.stud.universita.trim());
    need('B', 'stud.corso', 'corso di studi del conduttore', st.stud.corso.trim());
  }
  if (st.tipo === 'commerciale') need('imm', 'comm.attivita', 'attività che si svolgerà nei locali', st.comm.attivita.trim());
  // canone
  if (isLoc(st)) {
    need(
      'can',
      'can.mensile',
      st.tipo === 'fondo' ? 'canone annuo' : 'canone mensile',
      num(st.can.mensile) > 0,
      String(st.can.mensile).trim() ? 'Scrivi il canone in cifre, per esempio 750' : null,
    );
    if (st.can.modo === 'bonifico') {
      need('can', 'can.iban', 'IBAN per il bonifico', st.can.iban.trim());
      if (st.can.iban.trim() && !ibanOk(st.can.iban)) req.push({ sec: 'can', path: 'can.iban', label: 'IBAN', msg: 'IBAN non valido: controlla le cifre' });
      need('can', 'can.intestatario', 'intestatario del conto', st.can.intestatario.trim());
    } else need('can', 'can.altro', 'modalità di pagamento', st.can.altro.trim());
    if (T.accordo || (st.tipo === 'transitorio' && st.can.accordo.comune.trim()))
      need('can', 'can.accordo.comune', 'Comune dell’Accordo territoriale', st.can.accordo.comune.trim());
    if (st.tipo === 'concordato' && st.can.accordo.assistenza === 'assistito')
      need('can', 'can.accordo.org', 'organizzazioni che assistono le parti', st.can.accordo.org.trim());
    if (st.can.cedolare && st.A.some(p => p.tipo === 'pg'))
      req.push({
        sec: 'can',
        path: 'can.cedolare',
        label: 'cedolare secca',
        msg: 'La cedolare secca è solo per i locatori persone fisiche: togli la scelta',
      });
    if (st.tipo === 'concordato' || st.tipo === 'studenti' || (st.tipo === 'transitorio' && st.can.accordo.comune.trim()))
      warn.push({
        sec: 'can',
        msg: 'Verifica che il canone rientri nei valori minimo e massimo dell’Accordo territoriale per la zona dell’immobile: il programma non li conosce.',
      });
    if (!['fondo', 'box'].includes(st.tipo) && st.spese.oneri === 'acconto' && !(num(st.spese.acconto) > 0))
      warn.push({ sec: 'spese', path: 'spese.acconto', msg: 'Acconto spese non indicato: scrivi l’importo mensile o scegli «a consuntivo».' });
  }
  if (st.cl.recesso.on && isLoc(st)) {
    const m = +st.cl.recesso.mesi;
    deroga(
      'recesso',
      'cl.recesso.mesi',
      'cl',
      st.tipo === 'commerciale' && m < 6,
      'almeno 6 mesi nell’uso diverso, art. 27 L. 392/1978',
      `${m} mesi`,
      'il patto può essere contestato e sostituito dal preavviso di legge.',
    );
  }
  if (isLoc(st)) {
    const dm = Math.round(+st.dep.mesi || 0);
    deroga(
      'deposito',
      'dep.mesi',
      'dep',
      dm > 3,
      'al massimo 3 mensilità, art. 11 L. 392/1978',
      `${dm} mensilità`,
      'il patto è nullo per la parte oltre le 3 mensilità e l’inquilino può chiederla indietro.',
    );
    deroga(
      'istat',
      'can.istat',
      'can',
      ['commerciale', 'foresteria'].includes(st.tipo) && +st.can.istat > 75,
      'al massimo il 75% della variazione, art. 32 L. 392/1978',
      `${+st.can.istat}%`,
      'la parte oltre il 75% può essere contestata.',
    );
  }
  if (st.cl.pec.on && ![...st.A, ...st.B].some(p => (p.pec || p.email).trim()))
    warn.push({ sec: 'cl', msg: 'Comunicazioni via PEC o e-mail: scrivi gli indirizzi delle parti.' });
  need('firma', 'firma.luogo', 'luogo della firma', st.firma.luogo.trim());
  need('firma', 'firma.data', 'data della firma', parseIso(st.firma.data));
  // scadenza della registrazione già passata
  // locazione: 30 giorni dalla firma o dalla decorrenza se precedente (art. 17 D.P.R. 131/1986); comodato: 20 giorni dalla firma
  const base = isLoc(st) ? [st.firma.data, st.dur.inizio].filter(parseIso).sort()[0] : parseIso(st.firma.data) ? st.firma.data : null;
  if (base) {
    const lim = piuGiorni(base, isLoc(st) ? 30 : 20);
    if (lim < isoToday())
      warn.push({ sec: 'firma', msg: `La registrazione andava fatta entro il ${dataEstesa(lim)}: registra il prima possibile (ravvedimento operoso).` });
  }
  return { req, warn, tot };
}
