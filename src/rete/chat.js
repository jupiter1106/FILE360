import { Stato, carica } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { nav } from '../app/navigazione.js';
import {
  DB,
  ID,
  IMP,
  Rete,
  aadMsg,
  accetta,
  adesso,
  attese,
  chiama,
  cifra,
  evento,
  idSess,
  membri,
  mioNome,
  prossimo,
  rifiuta,
  ritmo,
  statoDi,
} from '../rete.js';
import { inCoda, muta, togliAvviso } from './avvisi.js';
import { MAX_C, cassettaAttiva, lontano, segnaLontano, viaCassetta } from './cassetta.js';
import { manda } from './schermo.js';
/* Rete dello studio: la chat (conversazioni, invio a una o più persone, compiti, spunte, pulsante dei messaggi) */
/* ---------- chat dello studio: conversazioni con una persona, con un gruppo, con tutto lo studio ----------
     Ogni messaggio (testo, file o tutti e due) ha un id; la conversazione è l'insieme dei partecipanti («*» = tutto lo
     studio). Il testo viaggia come la posta della rete: cifrato con la chiave dello studio e firmato; chi lo riceve
     risponde «ok» (consegnato). Se l'altro computer è spento il messaggio aspetta nella coda, come i file. La storia
     resta su questo computer (al massimo 3000 messaggi), i file arrivati sono in Download o nella cartella scelta. */
export const TESTO_MAX = 8000;

export let STORIA = null,
  salvaT = 0;

export const MEM = new Map(),
  RICHIESTE = new Map();

let NOMI = null; // nomi dei gruppi (uguali per tutti: viaggiano con i messaggi)

export async function storia() {
  if (!STORIA) STORIA = (await DB.get('chat')) || [];
  if (!NOMI) NOMI = (await DB.get('gruppi')) || {};
  return STORIA;
}

export const nomeGruppo = g => (NOMI && NOMI[g]) || '';

export async function rinominaGruppo(g, nome) {
  await storia();
  nome = String(nome || '')
    .trim()
    .slice(0, 60);
  if (nome) NOMI[g] = nome;
  else delete NOMI[g];
  await DB.set('gruppi', NOMI);
  evento('chat', { g });
}

export function nomeArrivato(g, gn) {
  gn = String(gn || '')
    .trim()
    .slice(0, 60);
  if (!gn || g === '*' || g.split(',').length < 3 || NOMI[g] === gn) return;
  NOMI[g] = gn;
  DB.set('gruppi', NOMI);
}

// la conversazione: «*» per tutto lo studio, altrimenti i partecipanti in ordine (sempre con me e con chi scrive)
export const gruppo = (g, altro) => (g === '*' ? '*' : [...new Set([...(Array.isArray(g) ? g : []), ID.d, altro].filter(Boolean))].sort());

export const chiave = (g, altro) => {
  const x = gruppo(g, altro);
  return x === '*' ? '*' : x.join(',');
};

export function registra(x) {
  if (!STORIA) return x;
  let r = STORIA.find(y => y.id === x.id);
  if (r) Object.assign(r, x);
  else {
    // messaggi dello stesso collega arrivati in ordine diverso da come li ha scritti (invii ravvicinati): al loro posto,
    // secondo l'ora di chi scrive, ma mai prima di un messaggio di un altro nella stessa conversazione
    r = x;
    let at = STORIA.length;
    if (x.dir === 'in' && x.t)
      for (let i = STORIA.length - 1, n = 0; i >= 0 && n < 400; i--, n++) {
        const y = STORIA[i];
        if (y.g !== x.g) continue;
        if (y.da === x.da && y.dir === 'in' && y.t > x.t) at = i;
        else break;
      }
    STORIA.splice(at, 0, r);
    if (STORIA.length > 3200) STORIA.splice(0, STORIA.length - 3000);
  }
  salvaPresto();
  evento('chat', r);
  return r;
}

export function segna(id, d, stato) {
  const r = STORIA?.find(y => y.id === id);
  if (!r || r.dir !== 'out') return;
  const v =
    {
      chiamo: 'invio',
      attesa: 'invio',
      collego: 'invio',
      invio: 'invio',
      consegnato: 'consegnato',
      'in coda': 'in coda',
      'in cassetta': 'in cassetta',
      rifiutato: 'rifiutato',
      annullato: 'annullato',
    }[stato] || (['nessuna risposta', 'irraggiungibile', 'interrotto', 'errore', 'diverso'].includes(stato) ? 'errore' : stato);
  r.stati = { ...(r.stati || {}), [d]: v };
  registra({ id, stati: r.stati });
}

// un testo a un computer: se è acceso aspetta l'«ok» (30 secondi), altrimenti resta in coda
export async function testoA(d, id, g, testo) {
  const m = membri.find(x => x.d === d);
  if (!m) return 'errore';
  const ok = new Promise(r => {
    attese.set('ok:' + id + '|' + d, r);
    setTimeout(() => r(null), 30e3);
  });
  const msg = await cifra(
    {
      k: 'testo',
      id,
      g: gruppo(g, d),
      gn: nomeGruppo(chiave(g, d)) || undefined,
      testo: String(testo).slice(0, TESTO_MAX),
      t: STORIA?.find(x => x.id === id)?.t || Date.now(),
      nome: await mioNome(),
    },
    aadMsg(ID.d, d),
  );
  try {
    await chiama('manda', { a: d, msg, sveglia: true }, msg);
  } catch {
    attese.delete('ok:' + id + '|' + d);
    return 'in coda';
  }
  ritmo.veloce = Date.now() + 20e3;
  prossimo();
  const r = await ok;
  attese.delete('ok:' + id + '|' + d);
  if (![...attese.keys()].some(k => k.startsWith('ok:'))) ritmo.veloce = 0;
  prossimo(); // altre conferme attese: si continua a chiedere spesso
  segna(id, d, r ? 'consegnato' : 'in coda');
  return r ? 'consegnato' : 'in coda';
}

/* ---------- compiti: gli aggiornamenti viaggiano come i messaggi, ma chi li manda aspetta la conferma ----------
     Un aggiornamento entra nella coda di questo computer PRIMA di partire e ne esce solo quando l'altro conferma di averlo
     salvato. Senza conferma si rimanda (dopo 20 secondi, poi sempre più di rado) finché l'altro è acceso; se è spento va
     nella cassetta, o aspetta che torni. Vale anche se questo computer si chiude a metà: la coda riparte alla riapertura.
     Chi riceve due volte lo stesso aggiornamento lo riconosce dall'id e conferma di nuovo, senza applicarlo. */
const ATTESA_CP = 20e3,
  VIVO_CP = 60 * 864e5, // un compito non confermato si ritenta per 60 giorni
  CASSETTA_CP = 6 * 864e5, // la cassetta tiene 7 giorni: a chi è ancora spento si rideposita prima
  MSG_MAX = 47e3; // il servizio di appuntamento accetta 48.000 caratteri

const inVolo = new Map(), // «id|destinatario» → { t: ultimo invio, n: quanti }
  aspettano = new Map(), // «id|destinatario» → chi vuole sapere com'è andata
  inArrivo = new Map(); // id → ricezione in corso

// arriva un compito: vero solo quando è salvato (o lo era già). Se il modulo non si carica o il salvataggio non riesce non si
// conferma nulla, e chi l'ha mandato lo rimanda
export function riceviCompito(id, cp, da, nome) {
  if (!inArrivo.has(id))
    inArrivo.set(
      id,
      (async () => {
        try {
          if (((await DB.get('cpVisti')) || []).includes(id)) return true;
          const { Compiti } = await carica('Compiti');
          Compiti.avvia();
          await Compiti.ricevi({ cp, da, nome });
          await muta('cpVisti', L => [...L, id].slice(-800));
          return true;
        } catch (e) {
          console.warn('compito non salvato, lo aspetto di nuovo', e);
          return false;
        } finally {
          inArrivo.delete(id);
        }
      })(),
    );
  return inArrivo.get(id);
}

const esitoCompito = (k, esito) => {
  aspettano.get(k)?.(esito);
  aspettano.delete(k);
};

// l'altro computer ha confermato: via dalla coda. Falso se la conferma non riguarda un compito
export async function compitoConfermato(id, d) {
  let era = false;
  await muta('codaCp', L => {
    era = L.some(x => x.id === id && x.d === d);
    return era ? L.filter(x => !(x.id === id && x.d === d)) : L;
  });
  const k = id + '|' + d;
  era ||= inVolo.has(k);
  inVolo.delete(k);
  esitoCompito(k, 'consegnato');
  return era;
}

export async function mandaCompito(d, cp, id = idSess()) {
  if (!d || d === ID?.d) return 'errore';
  const k = id + '|' + d;
  await muta('codaCp', L => (L.some(x => x.id === id && x.d === d) ? L : [...L, { id, d, cp, t: Date.now() }]));
  const esito = new Promise(r => {
    aspettano.set(k, r);
    setTimeout(() => esitoCompito(k, 'in coda'), ATTESA_CP);
  });
  codaCompiti();
  return esito;
}

// quello che parte: chi scrive col suo identificativo (un compito fatto a rete spenta dice «io») e una cronologia che sta
// in un messaggio (chi riceve la unisce alla sua)
function daSpedire(cp, voci = Infinity) {
  const c = cp?.compito;
  if (!c || typeof c !== 'object') return cp;
  const chi = d => (d === 'io' ? ID.d : d),
    ultime = L => (L || []).slice(-voci).map(v => ({ ...v, chi: chi(v.chi) }));
  return {
    ...cp,
    compito: {
      ...c,
      da: chi(c.da),
      a: (c.a || []).map(chi),
      storia: ultime(c.storia),
      commenti: ultime(c.commenti),
      allegati: (c.allegati || []).map(v => ({ ...v, chi: chi(v.chi) })),
      risposte: Object.fromEntries(Object.entries(c.risposte || {}).map(([d, v]) => [chi(d), v])),
    },
  };
}

async function spedisciCompito(x, m) {
  const k = x.id + '|' + x.d;
  inVolo.set(k, { t: adesso(), n: (inVolo.get(k)?.n || 0) + 1 });
  try {
    let msg = '';
    if (statoDi(m) !== 'spento') {
      for (const voci of [Infinity, 50, 15, 3]) {
        msg = await cifra({ k: 'compito', id: x.id, cp: daSpedire(x.cp, voci), t: Date.now(), nome: await mioNome() }, aadMsg(ID.d, x.d));
        if (msg.length <= MSG_MAX) break;
      }
      if (msg.length <= MSG_MAX) {
        await chiama('manda', { a: x.d, msg, sveglia: true }, msg);
        ritmo.veloce = Date.now() + 20e3;
        prossimo();
        return;
      }
    }
    if (!(await cassettaAttiva())) return;
    // l'altro può essere acceso anche se da qui sembra spento (computer lento): dopo il deposito gli si dice di ritirare
    await viaCassetta(x.d, { id: x.id, cp: daSpedire(x.cp) });
    await muta('codaCp', L => L.map(y => (y.id === x.id && y.d === x.d ? { ...y, cassetta: Date.now() } : y)));
    esitoCompito(k, 'in cassetta');
  } catch (e) {
    console.warn('compito non mandato, riprovo:', e.message);
  }
}

// è ora di (ri)mandarlo? A chi è acceso: subito, poi solo se ha guardato la posta dopo l'ultimo invio e non ha confermato
// (la posta non ritirata scade dopo 10 minuti: passati quelli si rimanda comunque)
function daRimandare(x, m) {
  const v = inVolo.get(x.id + '|' + x.d),
    da = v ? adesso() - v.t : Infinity,
    stato = statoDi(m);
  if (stato === 'avviso') return false;
  if (stato === 'spento') return (!x.cassetta || Date.now() - x.cassetta > CASSETTA_CP) && da > 60e3;
  return !v || (da > ATTESA_CP * 2 ** Math.min(v.n - 1, 4) && (m.seen > v.t || da > 10 * 60e3));
}

let codaCpOra = false,
  codaCpAncora = false;

export async function codaCompiti() {
  if (codaCpOra) {
    codaCpAncora = true;
    return;
  }
  codaCpOra = true;
  try {
    do {
      codaCpAncora = false;
      const vivo = x => Date.now() - x.t < VIVO_CP && x.d !== ID?.d;
      const L = await muta('codaCp', L => (L.every(vivo) ? L : L.filter(vivo)));
      for (const x of L) {
        const m = membri.find(y => y.d === x.d); // non (ancora) nell'elenco: resta in coda
        if (m && daRimandare(x, m)) await spedisciCompito(x, m);
      }
    } while (codaCpAncora);
  } catch (e) {
    console.warn('coda dei compiti', e);
  } finally {
    codaCpOra = false;
  }
}

// scrivi a una o più persone (o a tutto lo studio): testo, file o tutti e due, un solo messaggio nella conversazione
export async function scrivi(dests, { testo = '', files = [] } = {}, tutti = false) {
  await storia();
  testo = String(testo || '')
    .trim()
    .slice(0, TESTO_MAX);
  files = [...(files || [])].filter(f => f && f.size != null);
  dests = [...new Set(dests)].filter(d => membri.some(m => m.d === d && !m.io));
  if (!dests.length || (!testo && !files.length)) throw new Error('Scrivi qualcosa o allega un file');
  const id = idSess(),
    g = tutti ? '*' : gruppo(dests);
  registra({
    id,
    g: tutti ? '*' : g.join(','),
    dir: 'out',
    da: ID.d,
    t: oraNuova(),
    testo,
    files: files.map(f => ({ nome: f.name, size: f.size })),
    stati: Object.fromEntries(dests.map(d => [d, 'invio'])),
  });
  files.forEach(f => MEM.set(id + '|' + f.name, { file: f, nome: f.name, tipo: f.type }));
  await Promise.all(
    dests.map(async d => {
      const m = membri.find(x => x.d === d);
      if (statoDi(m) === 'spento') {
        if (await cassettaAttiva())
          try {
            return await viaCassetta(d, { id, g, testo, files });
          } catch (e) {
            console.warn('cassetta:', e.message);
          }
        return inCoda(d, files, { id, g, testo });
      }
      if (files.length) {
        // acceso ma su un'altra rete (telefono in 4G): il collegamento diretto non si apre, il file passa dalla cassetta
        const piccolo = files.reduce((a, f) => a + f.size, 0) <= MAX_C;
        const cassetta = async () => {
          try {
            await viaCassetta(d, { id, g, testo, files });
            return true;
          } catch (e) {
            console.warn('cassetta:', e.message);
            return false;
          }
        };
        if (lontano(d) && piccolo && (await cassettaAttiva()) && (await cassetta())) return;
        const r = await manda(d, files, { id, g, testo });
        if (r.stato === 'consegnato' || r.stato === 'invio') segnaLontano(d, false);
        if (r.stato === 'irraggiungibile') {
          segnaLontano(d);
          if (piccolo && (await cassettaAttiva()) && (await cassetta())) return;
        }
        if (['nessuna risposta', 'irraggiungibile'].includes(r.stato)) await inCoda(d, files, { id, g, testo });
        return;
      }
      const st = await testoA(d, id, g, testo);
      if (st === 'in coda') await inCoda(d, [], { id, g, testo });
    }),
  );
  return STORIA.find(x => x.id === id);
}

// l'ora di un messaggio scritto: sempre più avanti della precedente, così chi riceve due messaggi scritti nello stesso
// millesimo di secondo li mette nello stesso ordine di chi li ha scritti
let oraUltima = 0;

export const oraNuova = () => (oraUltima = Math.max(Date.now(), oraUltima + 1));

const salvaPresto = () => {
  clearTimeout(salvaT);
  salvaT = setTimeout(
    () =>
      DB.set(
        'chat',
        STORIA.map(({ ...y }) => y),
      ),
    250,
  );
};

export async function leggi(g) {
  togliAvviso(g);
  await storia();
  let n = 0;
  const per = new Map();
  for (const x of STORIA)
    if (x.g === g && x.dir === 'in' && !x.letto) {
      x.letto = true;
      n++;
      if (x.da && x.da !== ID?.d) {
        if (!per.has(x.da)) per.set(x.da, []);
        per.get(x.da).push(x.id);
      }
    }
  if (n) {
    salvaPresto();
    evento('letto', g);
  }
  if (per.size && IMP.visti !== false) await accodaVisti(per);
  pillola();
  return n;
}

/* ---------- spunte: ✓ partito, ✓✓ consegnato, ✓✓ colorate visualizzato ----------
     Chi apre la conversazione manda a chi ha scritto gli id dei messaggi letti (cifrati e firmati come la posta). Se chi ha
     scritto è spento, le ricevute aspettano su questo computer e partono quando torna (al massimo 7 giorni). Chi spegne
     «Conferme di lettura» non le manda e non vede quelle degli altri, come nelle chat più diffuse. */
export function segnaVisto(id, d, t) {
  const r = STORIA?.find(y => y.id === id);
  if (!r || r.dir !== 'out') return;
  if (r.visti?.[d]) return;
  r.visti = { ...(r.visti || {}), [d]: t };
  if (r.stati && r.stati[d] !== 'consegnato') r.stati = { ...r.stati, [d]: 'consegnato' }; // visto vuol dire anche arrivato
  registra({ id, visti: r.visti, stati: r.stati });
}

async function accodaVisti(per) {
  await muta('visti', L => {
    const M = new Map((L || []).map(x => [x.d, x]));
    for (const [d, ids] of per) {
      const x = M.get(d) || { d, ids: [], t: Date.now() };
      x.ids = [...new Set([...x.ids, ...ids])].slice(-500);
      x.t = Date.now();
      M.set(d, x);
    }
    return [...M.values()];
  });
  codaVisti();
}

let vistiOra = false;

export async function codaVisti() {
  if (vistiOra || !ID) return;
  vistiOra = true;
  try {
    const vivo = x => Date.now() - x.t < 7 * 864e5;
    const L = await muta('visti', L => (L.every(vivo) ? L : L.filter(vivo)));
    for (const x of L) {
      const m = membri.find(y => y.d === x.d);
      if (!m || statoDi(m) !== 'acceso') continue;
      try {
        const msg = await cifra({ k: 'visto', ids: x.ids, t: Date.now() }, aadMsg(ID.d, x.d));
        await chiama('manda', { a: x.d, msg }, msg);
        await muta('visti', L => (L || []).map(y => (y.d === x.d ? { ...y, ids: y.ids.filter(i => !x.ids.includes(i)) } : y)).filter(y => y.ids.length));
      } catch {}
    }
  } finally {
    vistiOra = false;
  }
}

// fuori dalla chat: un pulsante fisso con i messaggi da leggere (l'avviso passa, questo resta finché non li leggi)
export function pillola() {
  if (typeof document === 'undefined' || !STORIA) return;
  const nuovi = STORIA.filter(x => x.dir === 'in' && !x.letto),
    inChat = Stato.strumento === 'passa' && document.querySelector('.ch');
  let el = document.getElementById('ch-pill');
  if (!nuovi.length || inChat) {
    el?.remove();
    return;
  }
  const ultimo = nuovi[nuovi.length - 1],
    gs = new Set(nuovi.map(x => x.g));
  const testo =
    nuovi.length === 1
      ? `1 messaggio nuovo da ${ultimo.nome || 'un collega'}`
      : `${nuovi.length} messaggi nuovi` + (gs.size === 1 ? ` da ${ultimo.nome || 'un collega'}` : '');
  if (!el) {
    el = h('button', { type: 'button', id: 'ch-pill', class: 'ch-pill' });
    document.body.append(el);
  }
  el.onclick = () => {
    Rete.apriConv = gs.size === 1 ? ultimo.g : null;
    el.remove();
    if (typeof nav === 'function') nav('passa');
  };
  el.replaceChildren(h('span', { class: 'ch-pill-n' }, String(nuovi.length)), h('span', {}, testo), ic('arrow', 15));
  el.setAttribute('aria-label', testo + ': apri la chat dello studio');
}

export async function accettaRichiesta(id) {
  const q = RICHIESTE.get(id);
  if (!q) return;
  RICHIESTE.delete(id);
  registra({ id, stato: 'ricevo' });
  await accetta(q.m, q.da, q.nome);
}

export async function rifiutaRichiesta(id) {
  const q = RICHIESTE.get(id);
  if (!q) return;
  RICHIESTE.delete(id);
  await rifiuta(q.m, q.da);
}

export async function riprova(id) {
  const r = STORIA?.find(y => y.id === id);
  if (!r || r.dir !== 'out') return;
  const files = (r.files || []).map(f => MEM.get(id + '|' + f.nome)?.file).filter(Boolean);
  if (r.files?.length && files.length !== r.files.length) throw new Error('I file non sono più in memoria: allegali di nuovo');
  const g = r.g === '*' ? '*' : r.g.split(',');
  for (const [d, st] of Object.entries(r.stati || {}))
    if (st === 'errore' || st === 'in coda') {
      await muta('coda', L => L.filter(x => !(x.mid === id && x.d === d)));
      segna(id, d, 'invio');
      if (files.length) manda(d, files, { id, g, testo: r.testo });
      else testoA(d, id, g, r.testo).then(st => st === 'in coda' && inCoda(d, [], { id, g, testo: r.testo }));
    }
}
