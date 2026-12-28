import { toastActions } from './app/avvio.js';
import { aggiungiStile } from './app/fondamenta.js';
import { nav } from './app/navigazione.js';
import { dettaglio, on } from './compiti/modulo-dettaglio.js';
import { V, aggiornaAttese, disegna, vista } from './compiti/pagina.js';
import { Rete } from './rete.js';
import STILE_DEL_MODULO from './stile/moduli/compiti.css';
aggiungiStile(STILE_DEL_MODULO, 'compiti');
/* =====================================================================
   Compiti: il lavoro da fare, tuo e dello studio.
   Un compito ha titolo, scadenza (con l'ora, se serve), descrizione, allegati, priorità, etichette, sotto-passi,
   commenti e una cronologia di tutto quello che è successo. Si assegna ai colleghi della rete dello studio: chi lo
   riceve accetta, propone un'altra scadenza o dice che non può; quando lo segna fatto, chi l'ha dato lo approva
   («Da verificare») o lo riapre. «Rimodulato» e «modificato» non sono stati ma fatti della cronologia: la scadenza
   cambiata resta scritta, con il motivo.
   Tutto resta su questo computer (IndexedDB); i compiti condivisi viaggiano cifrati nella rete dello studio, come i
   messaggi della chat (con la coda e la cassetta per chi ha file360 chiuso). Gli allegati passano come file della chat.
   ===================================================================== */
export const STATI = {
  'da fare': { t: 'Da fare', c: 'todo' },
  'in corso': { t: 'In corso', c: 'doing' },
  'in attesa': { t: 'In attesa', c: 'wait' },
  sospeso: { t: 'Sospeso', c: 'paused' },
  'da verificare': { t: 'Da verificare', c: 'review' },
  completato: { t: 'Completato', c: 'done' },
  annullato: { t: 'Annullato', c: 'off' },
};
export const APERTI = ['da fare', 'in corso', 'in attesa', 'sospeso', 'da verificare'];
export const PRIO = { alta: 'Alta', media: 'Media', bassa: 'Bassa' };
const DB = (() => {
  let p = null;
  const db = () =>
    p ||
    (p = new Promise((ok, ko) => {
      const r = indexedDB.open('file360-compiti', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    }));
  const op = async (m, f) => {
    const d = await db();
    return new Promise((ok, ko) => {
      const t = d.transaction('kv', m);
      const q = f(t.objectStore('kv'));
      t.oncomplete = () => ok(q && q.result);
      t.onerror = () => ko(t.error);
    });
  };
  return {
    get: k => op('readonly', s => s.get(k)).catch(() => null),
    set: (k, v) => op('readwrite', s => s.put(v, k)),
    del: k => op('readwrite', s => s.delete(k)),
    // elenco e compiti tolti, letti e riscritti in una transazione sola
    fondi: async f => {
      const d = await db();
      return new Promise((ok, ko) => {
        const t = d.transaction('kv', 'readwrite'),
          s = t.objectStore('kv'),
          a = s.get('lista'),
          b = s.get('tolti');
        b.onsuccess = () => {
          const r = f(a.result || [], b.result || []);
          s.put(r.lista, 'lista');
          s.put(r.tolti, 'tolti');
        };
        t.oncomplete = () => ok();
        t.onerror = t.onabort = () => ko(t.error || new Error('compiti non salvati'));
      });
    },
  };
})();
const nid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const ascolta = new Set(),
  evento = (t, x) =>
    ascolta.forEach(f => {
      try {
        f(t, x);
      } catch (e) {
        console.warn(e);
      }
    });
export let LISTA = null;
let leggo = null;
export const lista = async () => {
  if (!LISTA) LISTA = await (leggo ||= DB.get('lista').then(L => L || []));
  return LISTA;
};
/* Più finestre di file360 aperte insieme hanno ognuna la sua copia dell'elenco: salvando non si riscrive tutto con la
   propria, si fonde con ciò che le altre hanno salvato (di ogni compito vince la versione più nuova) e lo si dice alle altre.
   I compiti eliminati restano annotati: un aggiornamento vecchio, rimandato dalla rete, non li fa ricomparire. */
const TOLTI = new Map(); // id → le versioni fino a quest'ora non tornano (Infinity: mai più)
const togliDaElenco = (id, fino = Infinity) => {
  TOLTI.set(id, Math.max(fino, TOLTI.get(id) || 0));
  LISTA = LISTA.filter(x => x.id !== id);
};
const fermo = c => (c.aggiornato || 0) <= (TOLTI.get(c.id) ?? -1);
function fondiElenco(salvati, tolti) {
  for (const [id, t] of tolti) TOLTI.set(id, Math.max(t, TOLTI.get(id) || 0));
  const nuovi = [];
  for (const c of salvati) {
    const mia = trova(c.id);
    if (!mia) nuovi.push(c);
    else if ((c.aggiornato || 0) > (mia.aggiornato || 0)) {
      Object.keys(mia).forEach(k => delete mia[k]);
      Object.assign(mia, c);
    }
  }
  LISTA = [...nuovi, ...LISTA].filter(c => !fermo(c));
}
const canale = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('file360-compiti');
if (canale)
  canale.onmessage = async () => {
    if (!LISTA) return;
    fondiElenco((await DB.get('lista')) || [], (await DB.get('tolti')) || []);
    evento('cambiato', null);
    badge();
  };
let salvaT = 0;
export async function salvaOra() {
  clearTimeout(salvaT);
  salvaT = 0;
  await DB.fondi((salvati, tolti) => {
    fondiElenco(salvati, tolti);
    return { lista: LISTA, tolti: [...TOLTI].slice(-1000) };
  });
  canale?.postMessage(1);
  badge();
  try {
    localStorage.setItem('file360-compiti', LISTA.length ? '1' : '0');
  } catch {}
}
export const salva = () => {
  clearTimeout(salvaT);
  salvaT = setTimeout(() => salvaOra().catch(e => console.warn('compiti non salvati', e)), 150);
};
addEventListener('pagehide', () => salvaT && salvaOra().catch(() => {}));
export const rete = () => typeof Rete !== 'undefined' && Rete.attiva;
export const io = () => (rete() && Rete.io) || 'io';
export const nomeDi = d => (d === io() || d === 'io' ? 'Tu' : (typeof Rete !== 'undefined' && Rete.membri.find(m => m.d === d)?.nome) || 'Un collega');
export const partecipanti = c => [...new Set([c.da, ...(c.a || [])])];
export const altri = c => partecipanti(c).filter(d => d !== io() && d !== 'io');
export const mio = c => (c.a || []).includes(io()) || (!(c.a || []).length && c.da === io()); // lo devo fare io
export const dato = c => c.da === io() && (c.a || []).some(d => d !== io()); // l'ho dato a qualcun altro

/* ---------- date ---------- */
const giornoISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const oggi0 = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
export const daISO = s => {
  const [y, m, g] = String(s).split('-').map(Number);
  return new Date(y, m - 1, g);
};
const giorniA = s => Math.round((daISO(s) - oggi0()) / 864e5);
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export function quando(c) {
  if (!c.scadenza) return '';
  const n = giorniA(c.scadenza),
    d = daISO(c.scadenza),
    ora = c.ora ? ' alle ' + c.ora : '';
  if (n === 0) return 'oggi' + ora;
  if (n === 1) return 'domani' + ora;
  if (n === -1) return 'ieri' + ora;
  if (n > 1 && n < 7) return GIORNI[d.getDay()] + ora;
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) + ora;
}
export const urgenza = c =>
  !c.scadenza
    ? 'senza'
    : giorniA(c.scadenza) < 0
      ? 'ritardo'
      : giorniA(c.scadenza) === 0
        ? 'oggi'
        : giorniA(c.scadenza) === 1
          ? 'domani'
          : giorniA(c.scadenza) < 7
            ? 'settimana'
            : 'dopo';

/* ---------- inserimento rapido: una riga in italiano diventa un compito ----------
     «Mandare F24 a Rossi venerdì alle 15 @Marco !alta #fisco» → titolo, scadenza, ora, persona, priorità, etichetta.
     Capisce: oggi, domani, dopodomani, i giorni della settimana, «tra 3 giorni / 2 settimane», «fine mese», «fine
     settimana», 12/12, 12/12/2027, «15 dicembre», «alle 15», «ore 9:30», «ogni mese il 16», «ogni lunedì». */
export function leggi(testo, membri = []) {
  let t = ' ' + String(testo || '') + ' ';
  const out = { titolo: '', scadenza: null, ora: null, a: [], priorita: 'media', tag: [], ricorrenza: null };
  const togli = re => {
    const m = t.match(re);
    if (m) t = t.replace(m[0], ' ');
    return m;
  };
  const base = oggi0(),
    conGiorni = n => {
      const d = new Date(base);
      d.setDate(d.getDate() + n);
      return d;
    };
  let m;
  if ((m = togli(/\s!(alta|urgente|!+)\b|\s!!+(?=\s)/i))) out.priorita = 'alta';
  else if ((m = togli(/\s!(bassa)\b/i))) out.priorita = 'bassa';
  else if ((m = togli(/\s!(media)\b/i))) out.priorita = 'media';
  while ((m = togli(/\s#([\p{L}\p{N}_-]{2,30})/u))) out.tag.push(m[1].toLowerCase());
  while ((m = togli(/\s@([\p{L}\p{N}._-]{2,40})/u))) {
    const q = m[1].toLowerCase();
    if (q === 'io' || q === 'me') {
      out.a.push('io');
      continue;
    }
    const x =
      membri.find(y => y.nome.toLowerCase().replace(/\s+/g, '') === q) ||
      membri.find(y => y.nome.toLowerCase().startsWith(q)) ||
      membri.find(y =>
        y.nome
          .toLowerCase()
          .split(/\s+/)
          .some(w => w.startsWith(q)),
      );
    if (x) out.a.push(x.d);
    else t += ' @' + m[1] + ' ';
  }
  if ((m = togli(/\sogni\s+mese\s+(?:il\s+)?(\d{1,2})\b/i))) out.ricorrenza = { ogni: 'mese', giorno: +m[1] };
  else if ((m = togli(/\sogni\s+(lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica)(?=[\s,.;:!?]|$)/i)))
    out.ricorrenza = { ogni: 'settimana', gs: GIORNI.findIndex(g => g.slice(0, 5) === m[1].toLowerCase().slice(0, 5)) };
  else if ((m = togli(/\sogni\s+(giorno|settimana|mese|anno)\b/i))) out.ricorrenza = { ogni: m[1].toLowerCase() };
  if ((m = togli(/\s(?:alle|ore|h)\s*(\d{1,2})(?:[:.](\d{2}))?\b/i)) && +m[1] < 24) out.ora = String(m[1]).padStart(2, '0') + ':' + (m[2] || '00');
  const pre = String.raw`(?:\s(?:entro|per|da\s+fare)(?:\s+(?:il|la|lo|l'))?)?`;
  let d = null;
  if ((m = togli(new RegExp(pre + String.raw`\s(oggi|stasera)\b`, 'i')))) d = conGiorni(0);
  else if ((m = togli(new RegExp(pre + String.raw`\s(dopodomani)\b`, 'i')))) d = conGiorni(2);
  else if ((m = togli(new RegExp(pre + String.raw`\s(domani)\b`, 'i')))) d = conGiorni(1);
  else if ((m = togli(new RegExp(pre + String.raw`\stra\s+(\d{1,3})\s+(giorn[oi]|settiman[ae]|mes[ei])\b`, 'i')))) {
    const n = +m[1],
      u = m[2][0].toLowerCase();
    d =
      u === 'g'
        ? conGiorni(n)
        : u === 's'
          ? conGiorni(7 * n)
          : (() => {
              const x = new Date(base);
              x.setMonth(x.getMonth() + n);
              return x;
            })();
  } else if ((m = togli(new RegExp(pre + String.raw`\sfine\s+mese\b`, 'i')))) d = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  else if ((m = togli(new RegExp(pre + String.raw`\sfine\s+settimana\b`, 'i')))) d = conGiorni((5 - base.getDay() + 7) % 7 || 7);
  else if ((m = togli(new RegExp(pre + String.raw`\s(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?(?=\s)`, 'i')))) {
    let y = m[3] ? +m[3] : base.getFullYear();
    if (y < 100) y += 2000;
    d = new Date(y, +m[2] - 1, +m[1]);
    if (!m[3] && d < base) d.setFullYear(y + 1);
  } else if ((m = togli(new RegExp(pre + String.raw`\s(\d{1,2})\s+(` + MESI.join('|') + String.raw`)(?:\s+(\d{4}))?\b`, 'i')))) {
    const y = m[3] ? +m[3] : base.getFullYear();
    d = new Date(y, MESI.indexOf(m[2].toLowerCase()), +m[1]);
    if (!m[3] && d < base) d.setFullYear(y + 1);
  } else if (
    (m = togli(
      new RegExp(pre + String.raw`\s(lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica)(?=[\s,.;:!?]|$)`, 'i'),
    ))
  ) {
    const g = GIORNI.findIndex(x => x.slice(0, 5) === m[1].toLowerCase().slice(0, 5));
    d = conGiorni((g - base.getDay() + 7) % 7 || 7);
  }
  if (d && !isNaN(d)) out.scadenza = giornoISO(d);
  if (!out.scadenza && out.ricorrenza) out.scadenza = giornoISO(prossima(out.ricorrenza, base, true));
  if (!out.scadenza && out.ora) out.scadenza = giornoISO(base);
  out.titolo = t
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;:.!?])/g, '$1')
    .trim()
    .replace(/^[,;:–-]\s*/, '')
    .replace(/\s[,;:–-]$/, '');
  out.titolo = out.titolo.charAt(0).toUpperCase() + out.titolo.slice(1);
  return out;
}
// la prossima scadenza di un compito che si ripete
function prossima(r, dopo, anche = false) {
  const d = new Date(dopo);
  d.setHours(0, 0, 0, 0);
  if (!anche) d.setDate(d.getDate() + 1);
  if (r.ogni === 'giorno') return d;
  if (r.ogni === 'settimana') {
    const g = r.gs ?? d.getDay();
    d.setDate(d.getDate() + ((g - d.getDay() + 7) % 7));
    return d;
  }
  if (r.ogni === 'mese') {
    const g = r.giorno || d.getDate();
    const x = new Date(d.getFullYear(), d.getMonth(), Math.min(g, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    if (x < d) {
      x.setMonth(x.getMonth() + 1, 1);
      x.setDate(Math.min(g, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
    }
    return x;
  }
  if (r.ogni === 'anno') {
    const x = new Date(d);
    x.setFullYear(x.getFullYear() + (anche ? 0 : 1));
    return x;
  }
  return d;
}
export const descriviRic = r =>
  !r
    ? ''
    : r.ogni === 'mese'
      ? `ogni mese${r.giorno ? ' il ' + r.giorno : ''}`
      : r.ogni === 'settimana'
        ? `ogni ${r.gs != null ? GIORNI[r.gs] : 'settimana'}`
        : r.ogni === 'giorno'
          ? 'ogni giorno'
          : 'ogni anno';

/* ---------- il motore ---------- */
const voce = (cosa, extra = {}) => ({ id: nid(), t: Date.now(), chi: io(), cosa, ...extra });
export async function crea(dati, files = []) {
  await lista();
  const c = {
    id: nid(),
    titolo:
      String(dati.titolo || '')
        .trim()
        .slice(0, 200) || 'Senza titolo',
    descr: String(dati.descr || '').slice(0, 8000),
    scadenza: dati.scadenza || null,
    ora: dati.ora || null,
    priorita: dati.priorita || 'media',
    tag: [...new Set(dati.tag || [])].slice(0, 8),
    stato: 'da fare',
    da: io(),
    a: [...new Set((dati.a || []).map(d => (d === 'io' ? io() : d)))],
    ricorrenza: dati.ricorrenza || null,
    passi: (dati.passi || []).map(t => ({ id: nid(), t: String(t).slice(0, 300), fatto: false })),
    allegati: [],
    commenti: [],
    storia: [],
    risposte: {},
    creato: Date.now(),
    aggiornato: Date.now(),
    g: dati.g || null,
  };
  c.storia.push(voce('creato', { a: c.a }));
  LISTA.unshift(c);
  salva();
  evento('cambiato', c);
  if (files.length) await allega(c.id, files, false);
  await condividi(c);
  return c;
}
export const trova = id => LISTA?.find(c => c.id === id);
export async function cambia(id, cambi, { cosa = 'modificato', motivo = '', silenzioso = false } = {}) {
  await lista();
  const c = trova(id);
  if (!c) return null;
  const prima = { ...c };
  Object.assign(c, cambi);
  c.aggiornato = Date.now();
  if (('scadenza' in cambi && (cambi.scadenza || null) !== (prima.scadenza || null)) || ('ora' in cambi && (cambi.ora || null) !== (prima.ora || null)))
    c.storia.push(voce('rimodulato', { da: [prima.scadenza, prima.ora], a: [c.scadenza, c.ora], motivo: String(motivo || '').slice(0, 300) }));
  if ('stato' in cambi && cambi.stato !== prima.stato)
    c.storia.push(voce('stato', { da: prima.stato, a: cambi.stato, motivo: String(motivo || '').slice(0, 300) }));
  if ('a' in cambi && JSON.stringify(cambi.a) !== JSON.stringify(prima.a)) c.storia.push(voce('assegnato', { a: cambi.a }));
  const edit = ['titolo', 'descr', 'priorita', 'tag', 'ricorrenza'].filter(k => k in cambi && JSON.stringify(cambi[k]) !== JSON.stringify(prima[k]));
  if (edit.length && cosa === 'modificato') c.storia.push(voce('modificato', { campi: edit }));
  salva();
  evento('cambiato', c);
  if (!silenzioso) await condividi(c);
  return c;
}
// stati con le regole del lavoro vero: chi riceve un compito lo segna fatto, chi l'ha dato lo verifica
export async function stato(id, nuovo, motivo = '') {
  const c = trova(id);
  if (!c) return;
  if (nuovo === 'completato' && c.da !== io() && c.stato !== 'da verificare') nuovo = 'da verificare';
  await cambia(id, { stato: nuovo, ...(nuovo === 'in attesa' ? { attesa: String(motivo || '').slice(0, 200) } : {}) }, { motivo });
  if (nuovo === 'completato' && c.ricorrenza) await ripeti(c);
}
async function ripeti(c) {
  const dopo = c.scadenza ? daISO(c.scadenza) : oggi0();
  await crea({
    titolo: c.titolo,
    descr: c.descr,
    scadenza: giornoISO(prossima(c.ricorrenza, dopo)),
    ora: c.ora,
    priorita: c.priorita,
    tag: c.tag,
    a: c.a,
    ricorrenza: c.ricorrenza,
    passi: c.passi.map(p => p.t),
    g: c.g,
  });
}
export async function passo(id, testo) {
  const c = trova(id);
  if (!c || !String(testo).trim()) return;
  await cambia(id, { passi: [...c.passi, { id: nid(), t: String(testo).trim().slice(0, 300), fatto: false }] }, { cosa: 'passi' });
}
export async function spunta(id, pid) {
  const c = trova(id);
  if (!c) return;
  await cambia(id, { passi: c.passi.map(p => (p.id === pid ? { ...p, fatto: !p.fatto } : p)) }, { cosa: 'passi' });
}
export async function togliPasso(id, pid) {
  const c = trova(id);
  if (!c) return;
  await cambia(id, { passi: c.passi.filter(p => p.id !== pid) }, { cosa: 'passi' });
}
export async function commenta(id, testo) {
  const c = trova(id);
  if (!c || !String(testo).trim()) return;
  c.commenti.push({ id: nid(), t: Date.now(), chi: io(), testo: String(testo).trim().slice(0, 4000) });
  c.aggiornato = Date.now();
  salva();
  evento('cambiato', c);
  await condividi(c, { commento: true });
}
// risposta di chi riceve: accetta, propone un'altra scadenza, non può
export async function rispondi(id, tipo, { scadenza = null, ora = null, motivo = '' } = {}) {
  const c = trova(id);
  if (!c) return;
  c.risposte = { ...c.risposte, [io()]: { tipo, scadenza, ora, motivo: String(motivo || '').slice(0, 300), t: Date.now() } };
  c.storia.push(voce(tipo === 'accetto' ? 'accettato' : tipo === 'proposta' ? 'proposta' : 'rifiutato', { scadenza, ora, motivo }));
  if (tipo === 'accetto' && c.stato === 'da fare') c.stato = 'in corso';
  c.aggiornato = Date.now();
  salva();
  evento('cambiato', c);
  await condividi(c);
}
// chi ha dato il compito decide sulla proposta di una nuova scadenza
export async function decidi(id, d, si) {
  const c = trova(id);
  const r = c?.risposte?.[d];
  if (!r || r.tipo !== 'proposta') return;
  c.risposte = { ...c.risposte, [d]: { ...r, tipo: si ? 'accetto' : 'respinta', deciso: Date.now() } };
  if (si)
    await cambia(
      id,
      { scadenza: r.scadenza, ora: r.ora, ...(c.stato === 'da fare' ? { stato: 'in corso' } : {}) },
      { motivo: `proposta di ${nomeDi(d)}${r.motivo ? ': ' + r.motivo : ''}` },
    );
  else {
    c.storia.push(voce('proposta respinta', { di: d }));
    c.aggiornato = Date.now();
    salva();
    evento('cambiato', c);
    await condividi(c);
  }
}
export async function elimina(id) {
  const c = trova(id);
  if (!c) return;
  if (c.da !== io() && altri(c).length) throw new Error('Solo chi ha creato il compito può eliminarlo: puoi annullarlo o segnarlo fatto');
  const resta = { ...c, eliminato: true, aggiornato: Date.now() };
  togliDaElenco(id);
  salva();
  evento('cambiato', null);
  await condividi(resta);
}
// allegati: conservati qui; ai colleghi arrivano come file della chat (con la coda e la cassetta della rete)
export async function allega(id, files, manda = true) {
  const c = trova(id);
  if (!c) return;
  files = [...files].filter(f => f && f.size != null);
  if (!files.length) return;
  let msg = null;
  if (altri(c).length && rete())
    try {
      msg = await Rete.scrivi(altri(c), { testo: `📎 ${files.length === 1 ? 'Allegato' : 'Allegati'} del compito «${c.titolo}»`, files });
    } catch (e) {
      console.warn('allegati del compito', e);
    }
  for (const f of files) {
    await DB.set('f|' + c.id + '|' + f.name, f);
    c.allegati.push({ id: nid(), nome: f.name, size: f.size, tipo: f.type || '', msg: msg?.id || null, chi: io(), t: Date.now() });
  }
  c.storia.push(voce('allegato', { nomi: files.map(f => f.name) }));
  c.aggiornato = Date.now();
  salva();
  evento('cambiato', c);
  if (manda) await condividi(c);
}
export async function file(c, a) {
  const f = await DB.get('f|' + c.id + '|' + a.nome);
  if (f) return f;
  if (a.msg && typeof Rete !== 'undefined') {
    const m = await Rete.fileDa(a.msg, a.nome);
    if (m?.file) {
      await DB.set('f|' + c.id + '|' + a.nome, m.file);
      return m.file;
    }
  }
  return null;
}
// condividere: il compito intero (senza file) a ogni partecipante; si fonde con la copia che ha
// (a rete spenta entra lo stesso nella coda: parte quando questo computer torna nello studio)
const inStudio = () => {
  try {
    return rete() || (typeof Rete !== 'undefined' && localStorage.getItem('file360-rete') === '1');
  } catch {
    return false;
  }
};
async function condividi(c, opz = {}) {
  if (!altri(c).length || !inStudio()) return;
  const { ...cp } = c;
  cp.v = 1;
  for (const d of altri(c)) Rete.mandaCompito(d, { compito: cp, ...opz }).catch(e => console.warn('compito non mandato', e));
}
const unisci = (a, b, k = 'id') => {
  const m = new Map();
  for (const x of [...(a || []), ...(b || [])]) m.set(x[k], { ...(m.get(x[k]) || {}), ...x });
  return [...m.values()].sort((x, y) => x.t - y.t);
};
/* ---------- un compito arrivato da un altro computer: solo i campi noti, ognuno nella sua forma ----------
     Chi manda è un collega dello studio (firma verificata dalla Rete), ma il contenuto può essere di una versione diversa
     di file360 o semplicemente sbagliato: niente tipi inattesi, niente chiavi speciali, niente elenchi senza fine. */
const VIETATE = new Set(['__proto__', 'constructor', 'prototype']);
const tx = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '').slice(0, max);
const idOk = v => (typeof v === 'string' && /^[\w.:-]{1,64}$/.test(v) && !VIETATE.has(v) ? v : null);
const tempo = v => {
  const n = +v;
  return isFinite(n) && n > 0 ? Math.min(n, Date.now() + 864e5) : 0;
};
const giornoOk = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number),
    x = new Date(y, m - 1, d);
  return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d && y >= 1970 && y <= 2200 ? v : null;
};
const oraOk = v => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const elenco = (v, max) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(-max) : []);
// una voce di cronologia, un commento, un allegato: chiavi semplici, valori semplici (o elenchi di valori semplici)
const piatto = (x, maxTesto = 1000) => {
  const o = {};
  for (const k of Object.keys(x).slice(0, 20)) {
    if (VIETATE.has(k) || !/^[\w-]{1,30}$/.test(k)) continue;
    const v = x[k];
    if (typeof v === 'string') o[k] = v.slice(0, maxTesto);
    else if (typeof v === 'boolean' || v === null) o[k] = v;
    else if (typeof v === 'number' && isFinite(v)) o[k] = v;
    else if (Array.isArray(v))
      o[k] = v
        .filter(y => y === null || ['string', 'number', 'boolean'].includes(typeof y))
        .slice(0, 50)
        .map(y => (typeof y === 'string' ? y.slice(0, 200) : y));
  }
  o.id = idOk(o.id) || nid();
  o.t = tempo(o.t);
  if ('chi' in o) o.chi = tx(o.chi, 64);
  return o;
};
function pulito(n) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const id = idOk(n.id);
  if (!id) return null;
  if (n.eliminato === true)
    return {
      id,
      eliminato: true,
      titolo: tx(n.titolo, 200) || 'Senza titolo',
      da: tx(n.da, 64),
      a: (Array.isArray(n.a) ? n.a : [])
        .map(d => tx(d, 64))
        .filter(Boolean)
        .slice(0, 50),
    };
  const r =
    n.ricorrenza && typeof n.ricorrenza === 'object' && ['giorno', 'settimana', 'mese', 'anno'].includes(n.ricorrenza.ogni)
      ? { ogni: n.ricorrenza.ogni }
      : null;
  if (r && Number.isInteger(n.ricorrenza.gs) && n.ricorrenza.gs >= 0 && n.ricorrenza.gs <= 6) r.gs = n.ricorrenza.gs;
  if (r && Number.isInteger(n.ricorrenza.giorno) && n.ricorrenza.giorno >= 1 && n.ricorrenza.giorno <= 31) r.giorno = n.ricorrenza.giorno;
  const risposte = {};
  if (n.risposte && typeof n.risposte === 'object')
    for (const [d, v] of Object.entries(n.risposte).slice(0, 50)) {
      if (VIETATE.has(d) || !v || typeof v !== 'object' || !['accetto', 'proposta', 'rifiuto', 'respinta'].includes(v.tipo)) continue;
      risposte[tx(d, 64)] = {
        tipo: v.tipo,
        scadenza: giornoOk(v.scadenza),
        ora: oraOk(v.ora),
        motivo: tx(v.motivo, 300),
        t: tempo(v.t),
        ...(v.deciso ? { deciso: tempo(v.deciso) } : {}),
      };
    }
  return {
    id,
    titolo: tx(n.titolo, 200).trim() || 'Senza titolo',
    descr: tx(n.descr, 8000),
    scadenza: giornoOk(n.scadenza),
    ora: oraOk(n.ora),
    priorita: PRIO[n.priorita] ? n.priorita : 'media',
    stato: STATI[n.stato] ? n.stato : 'da fare',
    tag: [...new Set((Array.isArray(n.tag) ? n.tag : []).map(t => tx(t, 40).trim()).filter(Boolean))].slice(0, 8),
    da: tx(n.da, 64),
    a: [...new Set((Array.isArray(n.a) ? n.a : []).map(d => tx(d, 64)).filter(Boolean))].slice(0, 50),
    ricorrenza: r,
    passi: elenco(n.passi, 200).map(p => ({ id: idOk(p.id) || nid(), t: tx(p.t, 300), fatto: p.fatto === true })),
    allegati: elenco(n.allegati, 50).map(a => ({
      id: idOk(a.id) || nid(),
      nome: tx(a.nome, 200).replace(/[\\/]/g, '_') || 'allegato',
      size: Math.max(0, +a.size || 0),
      tipo: tx(a.tipo, 100),
      msg: idOk(a.msg),
      chi: tx(a.chi, 64),
      t: tempo(a.t),
    })),
    commenti: elenco(n.commenti, 500)
      .map(k => ({ ...piatto(k, 4000), testo: tx(k.testo, 4000) }))
      .filter(k => k.testo),
    storia: elenco(n.storia, 500).map(v => ({ ...piatto(v), cosa: tx(v.cosa, 40) || 'modificato' })),
    risposte,
    creato: tempo(n.creato) || Date.now(),
    aggiornato: tempo(n.aggiornato),
    g: typeof n.g === 'string' ? n.g.slice(0, 400) : null,
  };
}
// finisce solo a compito salvato: è il segnale per confermarlo a chi l'ha mandato (rete/chat.js, riceviCompito)
async function ricevi(x) {
  await applica(x);
  await salvaOra();
}
async function applica({ cp, da, nome }) {
  const n = pulito(cp?.compito);
  if (!n) return;
  await lista();
  nome = tx(nome, 80) || 'Un collega';
  if (!partecipanti(n).includes(da)) return; // solo chi partecipa al compito può cambiarlo
  const c = trova(n.id);
  if (n.eliminato) {
    togliDaElenco(n.id); // anche se qui non c'era: la prima versione potrebbe arrivare dopo
    if (c) {
      evento('cambiato', null);
      avvisa(`${nome} ha eliminato il compito «${n.titolo}»`, '', null);
    }
    return;
  }
  if (!partecipanti(n).includes(io())) {
    if (c) {
      togliDaElenco(n.id, n.aggiornato);
      evento('cambiato', null);
    }
    return;
  } // tolto dal compito
  if (fermo(n)) return; // eliminato, o versione di prima che questo computer ne fosse tolto
  if (!c) {
    LISTA.unshift({ ...n, nuovo: true });
    evento('cambiato', n);
    if ((n.a || []).includes(io())) avvisa(`${nome} ti ha assegnato un compito`, n.titolo + (n.scadenza ? ` · entro ${quando(n)}` : ''), n.id, true);
    return;
  }
  const piuNuovo = (n.aggiornato || 0) >= (c.aggiornato || 0),
    primaStato = c.stato;
  const fuso = piuNuovo ? { ...c, ...n } : { ...n, ...c };
  fuso.storia = unisci(c.storia, n.storia).slice(-500);
  fuso.commenti = unisci(c.commenti, n.commenti).slice(-500);
  fuso.allegati = unisci(c.allegati, n.allegati).slice(-50);
  fuso.risposte = { ...(piuNuovo ? c.risposte : n.risposte), ...(piuNuovo ? n.risposte : c.risposte) };
  fuso.nuovo = c.nuovo;
  Object.keys(c).forEach(k => delete c[k]);
  Object.assign(c, fuso);
  evento('cambiato', c);
  // cosa vale la pena dire a chi lavora
  const ultima = (n.storia || []).filter(v => v.chi === da).slice(-1)[0];
  if (cp.commento) avvisa(`${nome} ha commentato «${c.titolo}»`, (n.commenti || []).slice(-1)[0]?.testo || '', c.id);
  else if (ultima?.cosa === 'proposta' && c.da === io())
    avvisa(
      `${nome} propone un'altra scadenza`,
      `«${c.titolo}»: ${ultima.scadenza ? daISO(ultima.scadenza).toLocaleDateString('it-IT') : ''}${ultima.motivo ? ' · ' + ultima.motivo : ''}`,
      c.id,
      true,
    );
  else if (ultima?.cosa === 'rifiutato' && c.da === io())
    avvisa(`${nome} non può fare il compito`, `«${c.titolo}»${ultima.motivo ? ': ' + ultima.motivo : ''}`, c.id, true);
  else if (ultima?.cosa === 'accettato' && c.da === io()) avvisa(`${nome} ha accettato il compito`, c.titolo, c.id);
  else if (c.stato !== primaStato)
    avvisa(
      c.stato === 'da verificare' ? `${nome} ha completato un compito: da verificare` : `«${c.titolo}»: ${STATI[c.stato]?.t.toLowerCase()}`,
      c.stato === 'da verificare' ? c.titolo : `cambiato da ${nome}`,
      c.id,
      c.stato === 'da verificare',
    );
  else if (ultima?.cosa === 'rimodulato')
    avvisa(`«${c.titolo}»: nuova scadenza`, `${quando(c) || 'senza scadenza'}${ultima.motivo ? ' · ' + ultima.motivo : ''} (da ${nome})`, c.id);
}

/* ---------- avvisi e promemoria ---------- */
function avvisa(titolo, testo, id, importante = false) {
  if (typeof toastActions === 'function')
    toastActions(testo ? `${titolo}: ${testo}` : titolo, id ? [['Apri', () => apri(id)]] : [], importante ? 30000 : 12000);
  if ((document.visibilityState !== 'visible' || !document.hasFocus()) && 'Notification' in window && Notification.permission === 'granted') {
    const opz = {
      body: testo || '',
      tag: 'f360-cp-' + (id || nid()),
      requireInteraction: importante,
      icon: '/icons/icon-192.png',
      data: { url: '/#compiti' },
    };
    try {
      const n = new Notification(titolo, opz);
      n.onclick = () => {
        window.focus();
        if (id) apri(id);
        n.close();
      };
    } catch {}
  }
  badge();
}
function apri(id) {
  sessionStorage.setItem('f360-cp-apri', id);
  if (typeof nav === 'function') nav('compiti');
  setTimeout(() => {
    if (document.querySelector('.cp')) dettaglio(id);
  }, 400);
}
// promemoria: una volta al giorno per i compiti di oggi, e quando un compito va in ritardo
async function promemoria() {
  const L = await lista(),
    fatti = JSON.parse(localStorage.getItem('f360-cp-ricordati') || '{}'),
    oggi = giornoISO(new Date());
  for (const c of L) {
    if (!mio(c) || !APERTI.includes(c.stato) || c.stato === 'da verificare' || !c.scadenza) continue;
    const n = giorniA(c.scadenza),
      k = c.id + '|' + c.scadenza;
    if (n === 0 && fatti[k] !== oggi) {
      const adesso = new Date();
      if (!c.ora || adesso.getHours() * 60 + adesso.getMinutes() >= +c.ora.slice(0, 2) * 60 + +c.ora.slice(3) - 30) {
        fatti[k] = oggi;
        avvisa('In scadenza oggi' + (c.ora ? ' alle ' + c.ora : ''), c.titolo, c.id, true);
      }
    } else if (n < 0 && !String(fatti[k] || '').startsWith('r')) {
      fatti[k] = 'r' + oggi;
      avvisa('Compito in ritardo', `${c.titolo} · era per ${quando(c)}`, c.id, true);
    }
  }
  try {
    localStorage.setItem('f360-cp-ricordati', JSON.stringify(fatti));
  } catch {}
  badge();
}
// il numero sul pulsante «Compiti» in alto: in ritardo, di oggi, da accettare e da verificare
export async function badge() {
  const L = await lista();
  const n = L.filter(
    c =>
      APERTI.includes(c.stato) &&
      ((mio(c) && (urgenza(c) === 'ritardo' || urgenza(c) === 'oggi' || (c.da !== io() && !c.risposte?.[io()]))) ||
        (c.da === io() && (c.stato === 'da verificare' || Object.values(c.risposte || {}).some(r => r.tipo === 'proposta' || r.tipo === 'rifiuto')))),
  ).length;
  const b = document.querySelector('.tw-btn[data-id="compiti"]');
  if (b) {
    b.dataset.n = n || '';
    b.setAttribute('aria-label', 'Compiti' + (n ? `: ${n} da guardare` : ''));
  }
}
let avviato = false;
export function avvia() {
  if (avviato) return;
  avviato = true;
  if (typeof Rete !== 'undefined')
    Rete.on(t => {
      if (t === 'membri' && V) disegna();
      if (t === 'attese' && V) aggiornaAttese();
    });
  lista().then(() => {
    promemoria();
    badge();
  });
  setInterval(promemoria, 60e3);
}

export const Compiti = {
  leggi,
  prossima,
  crea,
  cambia,
  stato,
  passo,
  spunta,
  commenta,
  rispondi,
  decidi,
  elimina,
  allega,
  lista,
  ricevi,
  vista,
  dettaglio,
  avvia,
  badge,
  promemoria,
  on,
  STATI,
  _quando: quando,
};
