import { DB, Studi, evento, idSess, membri, sessioni, statoDi } from '../rete.js';
import { MAX_C, cassettaAttiva, lontano, segnaLontano, viaCassetta } from './cassetta.js';
import { segna, testoA } from './chat.js';
import { manda } from './schermo.js';
/* Rete dello studio: la coda dei messaggi in partenza */
/* ---------- coda: un messaggio ci entra PRIMA di partire e ne esce solo quando l'altro conferma ----------
     Così chi scrive può chiudere file360 subito: alla riapertura il messaggio riparte da solo. Se l'altro è spento va nella
     cassetta, quando c'è, o aspetta qui che torni. I file stanno a parte («cf|» + messaggio), una volta sola anche se i
     destinatari sono tanti. Chi riceve due volte lo stesso messaggio lo riconosce dall'id. */
const VIVO_TESTO = 60 * 864e5,
  VIVO_FILE = 48 * 3600e3, // i file occupano spazio su questo computer: dopo due giorni non si aspetta più
  ERRORI_MAX = 5;

// le code (messaggi e compiti per chi non risponde) si cambiano solo così: leggi, cambia, scrivi in un passo unico, uno
// alla volta (DB.cambia: anche con più finestre aperte). Prima un messaggio messo in coda mentre la coda si svuotava poteva
// essere cancellato dalla copia vecchia. Se f dà lo stesso elenco non si scrive nulla.
let codaP = Promise.resolve();

export const muta = (k, f) => (codaP = codaP.catch(() => {}).then(() => DB.cambia(k, L => f(L || []))));

const peso = files => (files || []).reduce((a, f) => a + f.size, 0);

export async function inCoda(d, files, opz = {}) {
  files = [...(files || [])];
  const mid = opz.id || idSess();
  if (files.length) await DB.set('cf|' + mid, files);
  const x = { id: idSess(), d, t: Date.now(), mid, g: opz.g || null, testo: opz.testo || '', nf: files.length, peso: peso(files) };
  await muta('coda', L => (L.some(y => y.mid === mid && y.d === d) ? L : [...L, x]));
  if (!opz.parte) segna(mid, d, 'in coda');
  evento('coda');
}

// consegnato (o da non mandare più): via dalla coda, e via i file se non li aspetta nessun altro
export async function fuoriCoda(mid, d) {
  let era = false;
  const L = await muta('coda', L => {
    era = L.some(x => x.mid === mid && x.d === d);
    return era ? L.filter(x => !(x.mid === mid && x.d === d)) : L;
  });
  tentativi.delete(mid + '|' + d);
  if (!era) return;
  if (!L.some(x => x.mid === mid)) await DB.del('cf|' + mid);
  evento('coda');
}

// un messaggio lo manda una finestra sola: il permesso si libera da sé se quella finestra si chiude a metà
const inUso = new Set();

async function daSolo(k, f) {
  k = 'file360-invio|' + Studi.attivo + '|' + k;
  if (navigator.locks) return navigator.locks.request(k, { ifAvailable: true }, l => (l ? f() : null));
  if (inUso.has(k)) return null;
  inUso.add(k);
  try {
    return await f();
  } finally {
    inUso.delete(k);
  }
}

const tentativi = new Map(); // «messaggio|destinatario» → { t: ultima prova, n: quante, errori }

// manda un messaggio e aspetta com'è andata. «partito» è chiamata appena i file cominciano a viaggiare
async function spedisci(x, files, partito) {
  const m = membri.find(y => y.d === x.d),
    opz = { id: x.mid, g: x.g, testo: x.testo };
  if (!m) return 'in coda';
  const nellaCassetta = async () => {
    if (peso(files) > MAX_C || !(await cassettaAttiva())) return false;
    try {
      await viaCassetta(x.d, { ...opz, files });
      return true;
    } catch (e) {
      console.warn('cassetta:', e.message);
      return false;
    }
  };
  const stato = statoDi(m);
  if (stato !== 'acceso' && (await nellaCassetta())) return 'in cassetta';
  if (stato === 'spento') return 'in coda';
  if (!files.length) return testoA(x.d, x.mid, x.g, x.testo);
  // acceso ma su un'altra rete (telefono in 4G): il collegamento diretto non si apre, il file passa dalla cassetta
  if (lontano(x.d) && (await nellaCassetta())) return 'in cassetta';
  const s = await manda(x.d, files, opz);
  partito?.();
  const esito = await s.finito;
  if (esito === 'consegnato') segnaLontano(x.d, false);
  if (esito === 'irraggiungibile') {
    segnaLontano(x.d);
    if (await nellaCassetta()) return 'in cassetta';
  }
  return esito;
}

// «nuovo»: { files, partito } per un messaggio appena scritto e non ancora salvato in coda (file oltre i 40 MB, o archivio pieno)
export function consegna(x, nuovo = {}) {
  const k = x.mid + '|' + x.d;
  return daSolo(k, async () => {
    let files = nuovo.files || x.files; // x.files: messaggi in coda da prima della 2.60
    if (!nuovo.files) {
      if (!((await DB.get('coda')) || []).some(y => y.mid === x.mid && y.d === x.d)) return 'consegnato'; // ci ha pensato un'altra finestra
      if (!files) files = x.nf ? await DB.get('cf|' + x.mid) : [];
      if (!files) {
        await fuoriCoda(x.mid, x.d);
        segna(x.mid, x.d, 'errore');
        return 'errore';
      }
    }
    const v = tentativi.get(k) || { n: 0, errori: 0 };
    let esito;
    try {
      esito = await spedisci(x, files, nuovo.partito);
    } catch (e) {
      console.warn('messaggio non mandato, riprovo:', e.message);
      esito = 'errore';
    }
    if (['consegnato', 'in cassetta', 'rifiutato', 'annullato'].includes(esito)) await fuoriCoda(x.mid, x.d);
    else if (esito === 'errore' && files.length && v.errori + 1 >= ERRORI_MAX) {
      await fuoriCoda(x.mid, x.d);
      segna(x.mid, x.d, 'errore'); // resta «Riprova»
    } else {
      tentativi.set(k, { t: Date.now(), n: v.n + 1, errori: v.errori + (esito === 'errore' ? 1 : 0) });
      if (nuovo.files) await inCoda(x.d, files, { id: x.mid, g: x.g, testo: x.testo });
      else segna(x.mid, x.d, 'in coda');
    }
    return esito;
  });
}

// di nuovo da capo, subito (il pulsante «Riprova»)
export const daCapo = (mid, d) => tentativi.delete(mid + '|' + d);

let inCodaOra = false;
const conFile = new Set(); // a chi si stanno mandando file: uno alla volta

export async function coda() {
  if (inCodaOra) return;
  inCodaOra = true;
  try {
    const vivo = x => Date.now() - x.t < (x.nf || x.files?.length ? VIVO_FILE : VIVO_TESTO),
      L = await muta('coda', L => (L.every(x => x.mid) ? L : L.map(x => ({ ...x, mid: x.mid || x.id }))));
    const pronti = [];
    for (const x of L) {
      if (!vivo(x)) {
        await fuoriCoda(x.mid, x.d);
        segna(x.mid, x.d, 'errore');
        continue;
      }
      const m = membri.find(y => y.d === x.d), // chi non è (ancora) nell'elenco non fa perdere il messaggio: aspetta
        k = x.mid + '|' + x.d;
      if (!m) continue;
      if (statoDi(m) !== 'acceso') {
        tentativi.delete(k); // quando torna si riparte subito
        if (Date.now() - x.t > 60e3 && (x.peso ?? peso(x.files)) <= MAX_C && (await cassettaAttiva())) pronti.push(x);
        continue;
      }
      const v = tentativi.get(k);
      if (!v || Date.now() - v.t > Math.min(8e3 * 2 ** (v.n - 1), 5 * 60e3)) pronti.push(x);
    }
    // i messaggi di solo testo partono a gruppi (l'ordine lo rimette chi riceve, con l'ora di chi ha scritto): 50 messaggi
    // rimasti in coda arrivano in pochi secondi invece che uno ogni due
    const eFile = x => x.nf || x.files?.length,
      testi = pronti.filter(x => !eFile(x));
    for (let i = 0; i < testi.length; i += 8) await Promise.all(testi.slice(i, i + 8).map(x => consegna(x)));
    // i file uno alla volta per destinatario, senza fermare i messaggi degli altri
    for (const x of pronti.filter(eFile)) {
      if (conFile.has(x.d) || [...sessioni.values()].some(z => z.d === x.d && ['chiamo', 'attesa', 'collego', 'invio'].includes(z.stato))) continue;
      conFile.add(x.d);
      consegna(x)
        .catch(e => console.warn('coda', e))
        .finally(() => conFile.delete(x.d));
    }
  } catch (e) {
    console.warn('coda dei messaggi', e);
  } finally {
    inCodaOra = false;
  }
}
