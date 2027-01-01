import { Stato, download, toast, toastActions } from './app/avvio.js';
import { IS_TOUCH, aggiungiStile } from './app/fondamenta.js';
import { nav } from './app/navigazione.js';
import { Passa } from './passa.js';
import { avvisa, chiediAvvisi } from './rete/avvisi.js';
import { cassettaAttiva, deposita, ritira, ultimoRitiro } from './rete/cassetta.js';
import {
  MEM,
  RICHIESTE,
  STORIA,
  TESTO_MAX,
  accettaRichiesta,
  chiave,
  codaCompiti,
  codaVisti,
  compitiInAttesa,
  compitoConfermato,
  leggi,
  mandaCompito,
  nomeArrivato,
  nomeGruppo,
  pillola,
  registra,
  riceviCompito,
  rifiutaRichiesta,
  rinominaGruppo,
  riprova,
  salvaPresto,
  scrivi,
  segna,
  segnaVisto,
  storia,
} from './rete/chat.js';
import { coda, fuoriCoda, inCoda } from './rete/coda.js';
import {
  annulla,
  chiediSchermo,
  fineTrasmissione,
  guardaSchermo,
  inviti,
  manda,
  mostraSchermo,
  pausaSchermo,
  posteSchermo,
  richiesteSchermo,
  rifiutaSchermo,
  rispostaRichiesta,
  schermi,
  segnoSchermo,
  smettiDiGuardare,
  trasmissioni,
} from './rete/schermo.js';
import STILE_DEL_MODULO from './stile/moduli/rete.css';
aggiungiStile(STILE_DEL_MODULO, 'rete');
/* =====================================================================
   Rete dello studio: i computer dello stesso studio si mandano file come in una cartella condivisa.
   - Si entra una volta sola con il codice dello studio (16 caratteri); poi si sceglie il computer e si manda.
   - I file viaggiano DIRETTI da computer a computer sulla rete dello studio (WebRTC), cifrati: non passano da
     nessun server. Il piccolo servizio di appuntamento (/api/rete, api/_rete-core.mjs) porta solo i messaggi
     cifrati che servono ad aprire il collegamento; non conosce nomi, file, indirizzi né il codice dello studio.
   - Dal codice nascono, solo sul computer, l'identificativo del gruppo e la chiave AES-GCM dello studio.
   - Ogni computer ha una sua chiave ECDSA (privata, non esportabile, in IndexedDB) con cui firma le richieste.
   - Se il computer di destinazione ha file360 chiuso, il servizio può svegliarlo con una notifica del browser
     (vuota: dice solo «controlla la posta»); se è spento, il file resta in coda e parte quando torna.
   ===================================================================== */
export const S = crypto.subtle,
  enc = new TextEncoder(),
  dec = new TextDecoder();
export const b64u = u8 => {
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64u = s => {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  s += '==='.slice((s.length + 3) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
};
export const sha = async x => new Uint8Array(await S.digest('SHA-256', typeof x === 'string' ? enc.encode(x) : x));
export const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
/* ---------- più studi sullo stesso dispositivo: ognuno ha il suo archivio (codice, identità, chat, coda) ----------
   il primo resta in «file360-rete» (chi aveva già uno studio non perde nulla), gli altri in «file360-rete@2», «@3»…;
   si lavora in uno alla volta e si passa all'altro ricaricando la pagina */
const LS_STUDI = 'file360-studi',
  LS_ATTIVO = 'file360-studio-attivo';
const lsGet = k => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
};
const dbOk = d => typeof d === 'string' && /^file360-rete(@\d{1,3})?$/.test(d);
export const Studi = {
  elenco() {
    try {
      const l = JSON.parse(lsGet(LS_STUDI) || '[]');
      return Array.isArray(l)
        ? l.filter(x => x && dbOk(x.db)).map(x => ({ db: x.db, nome: String(x.nome || 'Studio').slice(0, 40), codice: x.codice || '' }))
        : [];
    } catch {
      return [];
    }
  },
  get attivo() {
    const a = lsGet(LS_ATTIVO);
    return dbOk(a) ? a : 'file360-rete';
  },
  salva(l) {
    lsSet(LS_STUDI, JSON.stringify(l));
  },
  // lo studio aperto ora entra (o resta) nell'elenco, con il suo codice
  segna(codice) {
    const l = Studi.elenco(),
      a = Studi.attivo,
      x = l.find(o => o.db === a);
    if (x) x.codice = codice;
    else l.push({ db: a, codice, nome: l.length ? 'Studio ' + (l.length + 1) : 'Studio' });
    Studi.salva(l);
  },
  rinomina(nome) {
    const l = Studi.elenco(),
      x = l.find(o => o.db === Studi.attivo);
    const n = String(nome || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!x || !n) return false;
    x.nome = n;
    Studi.salva(l);
    evento('studi', l);
    return true;
  },
  // un archivio nuovo e vuoto: alla ricarica si sceglie se creare lo studio o entrare con il codice
  nuovo() {
    const usati = new Set([...Studi.elenco().map(o => o.db), Studi.attivo]);
    let n = 2;
    while (usati.has('file360-rete@' + n)) n++;
    lsSet(LS_ATTIVO, 'file360-rete@' + n);
    lsSet('file360-rete', null);
  },
  passaA(db) {
    const x = Studi.elenco().find(o => o.db === db);
    if (!x) return false;
    lsSet(LS_ATTIVO, db);
    lsSet('file360-rete', x.codice ? '1' : null);
    return true;
  },
};
export const DB = (() => {
  let p = null;
  const db = () =>
    p ||
    (p = new Promise((ok, ko) => {
      const r = indexedDB.open(Studi.attivo, 1);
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
    // leggi, cambia e scrivi in una transazione sola: due finestre di file360 aperte insieme non si cancellano a vicenda
    // (f riceve il valore salvato e dà quello nuovo; se dà lo stesso oggetto non si scrive nulla)
    cambia: async (k, f) => {
      const d = await db();
      return new Promise((ok, ko) => {
        const t = d.transaction('kv', 'readwrite'),
          s = t.objectStore('kv'),
          q = s.get(k);
        let nuovo;
        q.onsuccess = () => {
          try {
            nuovo = f(q.result);
            if (nuovo !== q.result) s.put(nuovo, k);
          } catch (e) {
            ko(e);
            t.abort();
          }
        };
        t.oncomplete = () => ok(nuovo);
        t.onerror = () => ko(t.error);
        t.onabort = () => ko(t.error || new Error('scrittura interrotta'));
      });
    },
  };
})();

/* ---------- il codice dello studio ---------- */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const pulisci = t =>
  String(t || '')
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/U/g, 'V')
    .replace(/[^0-9A-Z]/g, '');
const formatta = s => s.match(/.{4}/g).join('-');
const carControllo = async s15 => B32[(await sha('file360-studio|' + s15))[0] % 32];
async function nuovoCodice() {
  const s = [...crypto.getRandomValues(new Uint8Array(15))].map(x => B32[x % 32]).join('');
  return formatta(s + (await carControllo(s)));
}
// 15 caratteri casuali (75 bit) + 1 di controllo: un errore di battitura non porta in uno studio vuoto
async function leggiCodice(t) {
  const s = pulisci(t);
  if (s.length !== 16 || [...s].some(c => !B32.includes(c))) return null;
  return (await carControllo(s.slice(0, 15))) === s[15] ? formatta(s) : null;
}
async function deriva(codice) {
  const ikm = await S.importKey('raw', enc.encode(pulisci(codice).slice(0, 15)), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const salt = enc.encode('file360-rete-v1');
  const g = b64u(new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('gruppo') }, ikm, 128)));
  const key = await S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('chiave') }, ikm, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  return { g, key };
}
export async function cifra(obj, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, ST.key, enc.encode(JSON.stringify(obj))));
  const u = new Uint8Array(12 + ct.length);
  u.set(iv);
  u.set(ct, 12);
  return b64u(u);
}
export async function decifra(t, aad) {
  try {
    const u = unb64u(t);
    return JSON.parse(dec.decode(await S.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(aad) }, ST.key, u.subarray(12))));
  } catch {
    return null;
  }
}
export const aadMsg = (da, a) => `msg|${ST.g}|${da}|${a}`,
  aadCard = d => `card|${ST.g}|${d}`;

/* ---------- identità del computer ---------- */
async function identita() {
  let r = await DB.get('id');
  if (!r || !r.kp) {
    const kp = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const raw = new Uint8Array(await S.exportKey('raw', kp.publicKey));
    r = { kp, pk: b64u(raw), d: b64u(await sha(raw)).slice(0, 22) };
    await DB.set('id', r);
  }
  return r;
}
export const mioNome = async () => {
  try {
    return (await Passa.identita()).nome;
  } catch {
    return 'Computer';
  }
};
const tipo = () => (typeof IS_TOUCH !== 'undefined' && IS_TOUCH && Math.min(screen.width, screen.height) < 820 ? 'telefono' : 'computer');

/* ---------- stato ---------- */
export let ID = null,
  ST = null,
  IMP = { auto: true, salva: false },
  offset = 0,
  vapid = '',
  push = null,
  servizio = null,
  errore = null,
  motivo = '';
export let membri = [],
  timer = 0,
  inCorso = false,
  attivo = false,
  avviato = null,
  ultimoOk = 0;
// fino a quando (ms) controllare la posta più spesso: rapido 0,45 s (uno schermo che si collega), veloce 1,2 s (si aspetta
// una risposta), lento al massimo 4 s (uno schermo condiviso). Le parti della chat e dello schermo li spostano avanti
export const ritmo = { rapido: 0, veloce: 0, lento: 0 };
export const ascolta = new Set(),
  attese = new Map(),
  sessioni = new Map(),
  arrivati = [];
export const evento = (t, x) => {
  for (const f of ascolta)
    try {
      f(t, x);
    } catch (e) {
      console.warn(e);
    }
};
const api = () => window.FILE360_RETE_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api/rete/' : null); // con la barra finale: è l'indirizzo canonico su Vercel (trailingSlash)
export const adesso = () => Date.now() + offset;

/* ---------- Ponte: appuntamento gratuito su servizi MQTT pubblici, senza database ----------
     Se il sito non ha un servizio di appuntamento attivo (su Vercel senza database), i computer si incontrano su due
     servizi pubblici di messaggistica (MQTT su WebSocket cifrato), usati insieme: se uno non risponde basta l'altro.
     Passano solo messaggi già cifrati con la chiave dello studio e firmati dal computer; l'argomento è un'impronta
     del gruppo, da cui non si risale al codice. I FILE NON PASSANO DI QUI: vanno diretti da computer a computer.
     Senza database non ci sono gli avvisi a file360 chiuso: i file partono quando file360 è aperto su tutti e due. */
// tre servizi pubblici, usati insieme; uno risponde sulla porta 443, che passa anche dalle reti d'ufficio più chiuse
const PONTI = (
  window.FILE360_RETE_PONTI || [
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://broker.emqx.io:8084/mqtt',
    { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
  ]
).map(x => (typeof x === 'string' ? { url: x } : x));
const Ponte = (() => {
  const pres = new Map(),
    casella = [],
    visti = new Set();
  // la posta su questi servizi arriva all'istante: si legge subito invece di aspettare il prossimo giro
  let tSubito = 0;
  const subito = () => {
    clearTimeout(tSubito);
    tSubito = setTimeout(() => ciaoOra(), 60);
  };
  let conn = [],
    base = '',
    pronto = null;
  const txt = s => enc.encode(s);
  const lung = n => {
    const o = [];
    do {
      let b = n % 128;
      n = Math.floor(n / 128);
      if (n) b |= 128;
      o.push(b);
    } while (n);
    return o;
  };
  const str = s => {
    const u = txt(s);
    return [u.length >> 8, u.length & 255, ...u];
  };
  const pacchetto = (tipo, corpo) => new Uint8Array([tipo, ...lung(corpo.length), ...corpo]);
  const pubblica = (topic, payload, retain) => {
    const p = txt(payload);
    return pacchetto(0x30 | (retain ? 1 : 0), [...str(topic), ...p]);
  };
  // un collegamento a un servizio: CONNECT, SUBSCRIBE, PINGREQ; i messaggi in arrivo vanno a «arriva»
  function collega({ url, user, pass }, argomenti, arriva) {
    return new Promise(ok => {
      let ws,
        buf = new Uint8Array(0),
        vivo = null,
        fatto = false;
      const fine = v => {
        if (!fatto) {
          fatto = true;
          ok(v);
        }
      };
      try {
        ws = new WebSocket(url, 'mqtt');
      } catch {
        return fine(null);
      }
      ws.binaryType = 'arraybuffer';
      const c = {
        ws,
        invia: u => {
          try {
            if (ws.readyState === 1) ws.send(u);
          } catch {}
        },
        chiudi: () => {
          clearInterval(vivo);
          try {
            ws.close();
          } catch {}
        },
      };
      ws.onopen = () => {
        const id = 'f360-' + b64u(crypto.getRandomValues(new Uint8Array(9)));
        const flag = 2 | (user ? 0x80 : 0) | (pass ? 0x40 : 0);
        c.invia(pacchetto(0x10, [...str('MQTT'), 4, flag, 0, 60, ...str(id), ...(user ? str(user) : []), ...(pass ? str(pass) : [])]));
      };
      ws.onmessage = e => {
        const d = new Uint8Array(e.data),
          n = new Uint8Array(buf.length + d.length);
        n.set(buf);
        n.set(d, buf.length);
        buf = n;
        for (;;) {
          if (buf.length < 2) break;
          let i = 1,
            len = 0,
            mul = 1,
            b;
          do {
            if (i >= buf.length) return;
            b = buf[i++];
            len += (b & 127) * mul;
            mul *= 128;
          } while (b & 128);
          if (buf.length < i + len) break;
          const t = buf[0],
            corpo = buf.subarray(i, i + len);
          buf = buf.slice(i + len);
          if (t >> 4 === 2) {
            // CONNACK
            if (corpo[1] !== 0) {
              c.chiudi();
              return fine(null);
            }
            c.invia(pacchetto(0x82, [0, 1, ...argomenti.flatMap(a => [...str(a), 0])]));
            vivo = setInterval(() => c.invia(new Uint8Array([0xc0, 0])), 45000);
          } else if (t >> 4 === 9)
            fine(c); // SUBACK: pronto
          else if (t >> 4 === 3) {
            // PUBLISH
            const tl = (corpo[0] << 8) | corpo[1],
              topic = dec.decode(corpo.subarray(2, 2 + tl));
            let k = 2 + tl;
            if ((t >> 1) & 3) k += 2;
            arriva(topic, dec.decode(corpo.subarray(k)), !!(t & 1));
          }
        }
      };
      ws.onerror = () => fine(null);
      ws.onclose = () => {
        clearInterval(vivo);
        conn = conn.filter(x => x !== c);
        fine(null);
      };
      setTimeout(() => {
        if (!fatto) {
          c.chiudi();
          fine(null);
        }
      }, 8000);
    });
  }
  async function verifica(pk, testo, sig) {
    try {
      const k = await S.importKey('raw', unb64u(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(sig), enc.encode(testo));
    } catch {
      return false;
    }
  }
  const testoFirma = (op, g, d, ts, a, dati) => sha(dati).then(h => `file360-rete|${op}|${g}|${d}|${ts}|${a || ''}|${hex(h)}`);
  async function arriva(topic, testo, ritenuto) {
    if (!topic.startsWith(base + '/')) return;
    const [tipo, chi] = topic.slice(base.length + 1).split('/');
    if (tipo === 'm') {
      if (!testo) {
        pres.delete(chi);
        return;
      } // uscito dallo studio
      let m;
      try {
        m = JSON.parse(testo);
      } catch {
        return;
      }
      if (!m || m.d !== chi || b64u(await sha(unb64u(m.pk))).slice(0, 22) !== chi) return;
      if (!(await verifica(m.pk, await testoFirma('ciao', ST.g, chi, m.ts, '', m.card + '|'), m.sig))) return;
      const prima = pres.get(chi);
      if (prima && prima.ts >= m.ts) return;
      if (!prima && chi !== ID.d) subito(); // un computer nuovo nello studio: si aggiorna l'elenco subito
      // l'ora vista è quella di arrivo (i computer non devono avere l'orologio uguale); per i messaggi conservati, la loro
      pres.set(chi, { d: chi, pk: m.pk, card: m.card, vis: !!m.vis, push: false, seen: ritenuto ? Math.min(m.ts, Date.now()) : Date.now(), ts: m.ts });
    } else if (tipo === 'p' && chi === ID.d) {
      let p;
      try {
        p = JSON.parse(testo);
      } catch {
        return;
      }
      if (!p || !p.id || visti.has(p.id)) return;
      visti.add(p.id);
      if (visti.size > 2000) visti.clear();
      const mitt = pres.get(p.da);
      if (!mitt) return; // solo da computer dello studio, con la loro firma
      if (!(await verifica(mitt.pk, await testoFirma('manda', ST.g, p.da, p.ts, ID.d, p.msg), p.sig))) return;
      casella.push({ id: p.id, da: p.da, msg: p.msg, t: Date.now() });
      subito();
    }
  }
  async function apri() {
    if (conn.length) return true;
    return (pronto ||= (async () => {
      base = 'f360r/' + hex(await sha('file360-rete-ponte|' + ST.g)).slice(0, 40);
      // si parte con il primo servizio che risponde; gli altri si aggiungono appena pronti (se uno è giù non si aspetta)
      const ok = await new Promise(fine => {
        let resti = PONTI.length;
        for (const u of PONTI)
          collega(u, [base + '/m/+', base + '/p/' + ID.d], arriva).then(c => {
            if (c) {
              conn.push(c);
              fine(true);
            }
            if (--resti === 0) fine(conn.length > 0);
          });
      });
      pronto = null;
      return ok;
    })());
  }
  const manda = (topic, payload, retain) => {
    const u = pubblica(topic, payload, retain);
    conn.forEach(c => c.invia(u));
  };
  async function richiesta(c) {
    if (!(await apri())) throw Object.assign(new Error('I servizi di appuntamento non rispondono: controlla la connessione a internet'), { stato: 503 });
    if (c.op === 'ciao') {
      const io = { d: c.d, pk: c.pk, card: c.card, vis: !!c.vis, ts: c.ts, sig: c.sig };
      manda(`${base}/m/${c.d}`, JSON.stringify(io), true);
      pres.set(c.d, { ...io, push: false, seen: Date.now() });
      const ora = Date.now(),
        limite = 180 * 864e5;
      const membri = [...pres.values()].filter(m => ora - m.seen < limite).map(({ d, pk, card, seen, vis, push }) => ({ d, pk, card, seen, vis, push }));
      return { ora, membri, posta: casella.splice(0) };
    }
    if (c.op === 'manda') {
      if (!pres.has(c.a)) throw Object.assign(new Error('il computer non fa più parte dello studio'), { stato: 404 });
      const id = Date.now().toString(36) + '-' + b64u(crypto.getRandomValues(new Uint8Array(6)));
      manda(`${base}/p/${c.a}`, JSON.stringify({ id, da: c.d, msg: c.msg, ts: c.ts, sig: c.sig }), false);
      return { ok: true, id, push: 'no' };
    }
    if (c.op === 'esci') {
      const chi = c.a || c.d;
      manda(`${base}/m/${chi}`, '', true);
      pres.delete(chi);
      return { ok: true };
    }
    throw new Error('operazione sconosciuta');
  }
  const chiudi = () => {
    conn.forEach(c => c.chiudi());
    conn = [];
    pres.clear();
    casella.length = 0;
  };
  return {
    richiesta,
    chiudi,
    apri,
    get attivo() {
      return conn.length > 0;
    },
  };
})();
let modo = 'servizio'; // 'servizio' (sul sito) oppure 'ponte' (servizi pubblici, senza database)
export const colPonte = () => modo === 'ponte'; // il ponte non conserva la posta: chi è chiuso in quel momento la perde

async function sonda() {
  try {
    const r = await fetch(api(), { cache: 'no-store' });
    const j = await r.json();
    motivo = j.errore || '';
    if (!r.ok || j.servizio !== 'file360-rete') throw new Error();
    if (j.ora) offset = j.ora - Date.now();
    vapid = j.vapid || '';
    servizio = true;
    modo = 'servizio';
    return true;
  } catch {
    // nessun servizio sul sito: si usa il ponte gratuito (serve solo internet). Prima di entrare nello studio basta
    // sapere che c'è; il collegamento vero si apre entrando.
    if (PONTI.length && 'WebSocket' in window) {
      if (!ST || !ID) {
        modo = 'ponte';
        servizio = true;
        motivo = '';
        return true;
      }
      if (await Ponte.apri()) {
        modo = 'ponte';
        servizio = true;
        motivo = '';
        offset = 0;
        vapid = '';
        return true;
      }
      motivo = 'I servizi di appuntamento non rispondono: controlla la connessione a internet e riprova.';
    }
    servizio = false;
    return false;
  }
}
export async function chiama(op, extra = {}, dati = '') {
  const ts = Math.round(adesso());
  const testo = `file360-rete|${op}|${ST.g}|${ID.d}|${ts}|${extra.a || ''}|${hex(await sha(dati))}`;
  const sig = b64u(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, ID.kp.privateKey, enc.encode(testo))));
  if (modo === 'ponte') return Ponte.richiesta({ op, g: ST.g, d: ID.d, ts, ...extra, sig });
  const r = await fetch(api(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, g: ST.g, d: ID.d, ts, ...extra, sig }),
    cache: 'no-store',
    signal: AbortSignal.timeout?.(25e3), // una richiesta appesa fermerebbe la posta finché non si ricarica la pagina
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.errore || 'Il servizio della rete non risponde (' + r.status + ')'), { stato: r.status });
  return j;
}

/* ---------- presenza, elenco e posta: una chiamata ---------- */
// quanto può passare tra due «ciao» di un computer acceso (dipende da come lavora lui: in primo piano, con le notifiche)
// con la chat aperta e visibile si guarda la posta più spesso: le risposte arrivano in un paio di secondi
let chatAperta = false;
const passo = (conPush, visibile) => (visibile && chatAperta ? 2500 : (conPush ? (visibile ? 30 : 90) : visibile ? 6 : 20) * 1000);
export const statoDi = m => (m.io ? 'acceso' : adesso() - m.seen < passo(m.push, m.vis) * 2.5 + 5000 ? 'acceso' : m.push ? 'avviso' : 'spento');
async function ciao() {
  if (!ST || inCorso) return;
  inCorso = true;
  try {
    const card = await cifra({ nome: await mioNome(), tipo: tipo(), v: 1 }, aadCard(ID.d));
    const r = await chiama('ciao', { pk: ID.pk, card, push: push || null, vis: document.visibilityState === 'visible' }, card + '|' + (push || ''));
    if (r.ora) offset = r.ora - Date.now();
    const L = [];
    for (const m of r.membri || []) {
      const c = await decifra(m.card, aadCard(m.d));
      if (c)
        L.push({
          d: m.d,
          nome: String(c.nome || 'Computer').slice(0, 40),
          tipo: c.tipo === 'telefono' ? 'telefono' : 'computer',
          seen: m.seen,
          vis: !!m.vis,
          push: !!m.push,
          io: m.d === ID.d,
          pk: m.pk || null,
        });
    }
    membri = L.sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
    if (errore && Date.now() - ultimoRitiro > 15e3) setTimeout(ritira, 500);
    errore = null;
    ultimoOk = Date.now(); // di nuovo raggiungibili: nella cassetta può esserci posta arrivata nel frattempo
    for (const p of r.posta || []) {
      const m = await decifra(p.msg, aadMsg(p.da, ID.d));
      if (m) posta(m, p.da, p.t).catch(e => console.warn(e));
    }
    evento('membri', membri);
    coda();
    codaCompiti();
    codaVisti();
  } catch (e) {
    errore = e.message;
    if (e.stato === 401) await sonda(); // ora del computer sbagliata: si riallinea all'ora del servizio
    evento('errore', e);
  } finally {
    inCorso = false;
  }
}
export function prossimo() {
  clearTimeout(timer);
  if (!attivo) return;
  const now = Date.now();
  let ms = passo(!!push, document.visibilityState === 'visible');
  if (ritmo.rapido > now) ms = 450;
  else if (ritmo.veloce > now) ms = 1200;
  else if (ritmo.lento > now) ms = Math.min(ms, 4000); // rapido: uno schermo che si collega
  if (errore) ms = Math.max(ms, 15000);
  timer = setTimeout(async () => {
    await ciao();
    prossimo();
  }, ms);
}
async function ciaoOra() {
  if (!attivo) return;
  clearTimeout(timer);
  await ciao();
  prossimo();
}

/* ---------- WebRTC tra i due computer ---------- */
export const nuovoPc = () => new RTCPeerConnection({ iceServers: [] }); // solo la rete dello studio: nessun server esterno
export const canale = pc => pc.createDataChannel('file360', { negotiated: true, id: 0, ordered: true });
// gli indirizzi a cui il computer si raggiunge. Il browser spesso non dice mai «finito»: si aspettavano sempre 3 secondi.
// quiete: ms senza indirizzi nuovi, dopo il primo, che bastano per partire (le schede di rete rispondono in pochi ms)
export const raccogli = (pc, quiete = 300) =>
  new Promise(r => {
    if (pc.iceGatheringState === 'complete') return r();
    let t;
    const dopo = () => {
      clearTimeout(t);
      t = setTimeout(r, quiete);
    };
    pc.addEventListener('icecandidate', dopo);
    if (/^a=candidate:/m.test(pc.localDescription?.sdp || '')) dopo();
    const f = () => {
      if (pc.iceGatheringState === 'complete') {
        pc.removeEventListener('icegatheringstatechange', f);
        r();
      }
    };
    pc.addEventListener('icegatheringstatechange', f);
    setTimeout(r, 3000);
  });
export const impronta = sdp => ((String(sdp).match(/a=fingerprint:sha-256 ([0-9A-F:]+)/i) || [])[1] || '').toUpperCase();
export const idSess = () => b64u(crypto.getRandomValues(new Uint8Array(9)));
export const aperto = (can, ms) =>
  new Promise(r => {
    if (can.aperto) return r(true);
    const off = can.on(t => {
      if (t === 'aperto') {
        off();
        r(true);
      }
      if (t === 'chiuso') {
        off();
        r(false);
      }
    });
    setTimeout(() => {
      off();
      r(can.aperto);
    }, ms);
  });

// un messaggio decifrato da un collega: forma controllata prima di toccare la conversazione (testo sempre testo, file sempre
// un elenco breve con nomi senza percorsi, gruppo sempre un elenco di identificativi)
const nomeF = n =>
  (typeof n === 'string' ? n : '')
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\\/]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 200) || 'file';
export function normale(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.k !== 'string') return null;
  const o = { ...m };
  if ('testo' in o) o.testo = typeof o.testo === 'string' ? o.testo.slice(0, TESTO_MAX) : '';
  if ('id' in o) o.id = typeof o.id === 'string' || typeof o.id === 'number' ? String(o.id).slice(0, 24) : '';
  if ('s' in o && typeof o.s !== 'string') o.s = '';
  if ('ids' in o)
    o.ids = (Array.isArray(o.ids) ? o.ids : [])
      .filter(x => typeof x === 'string')
      .map(x => x.slice(0, 24))
      .slice(0, 500);
  if ('g' in o && o.g !== '*')
    o.g = Array.isArray(o.g)
      ? o.g
          .filter(x => typeof x === 'string')
          .map(x => x.slice(0, 64))
          .slice(0, 100)
      : undefined;
  if ('gn' in o) o.gn = typeof o.gn === 'string' ? o.gn : '';
  if ('nome' in o) o.nome = typeof o.nome === 'string' ? o.nome.slice(0, 80) : '';
  if ('files' in o)
    o.files = (Array.isArray(o.files) ? o.files : [])
      .filter(f => f && typeof f === 'object')
      .slice(0, 500)
      .map(f => ({ ...f, n: nomeF(f.n), size: Math.max(0, +f.size || 0) }));
  return o;
}
async function posta(m, da, t) {
  m = normale(m);
  if (!m) return;
  const chi = membri.find(x => x.d === da) || { nome: m.nome || 'Un computer dello studio' };
  if (m.k === 'risposta' || m.k === 'no') {
    const f = attese.get(m.s);
    if (f) f(m);
    return;
  }
  if (m.k === 'ok') {
    const f = attese.get('ok:' + m.id + '|' + da);
    if (f) f(m);
    else if (!(await compitoConfermato(m.id, da))) {
      segna(m.id, da, 'consegnato');
      await fuoriCoda(m.id, da);
    }
    return;
  } // la conferma è di quel messaggio E di quel computer
  if (m.k === 'ritira') {
    if (membri.some(x => x.d === da)) ritira();
    return;
  }
  if (m.k === 'visto') {
    await storia();
    const t = Math.min(Date.now(), +m.t || Date.now());
    for (const id of m.ids || []) segnaVisto(id, da, t);
    return;
  }
  if (m.k === 'testo') {
    const id = String(m.id || '').slice(0, 24);
    if (!id) return;
    await storia();
    if (!STORIA.some(x => x.id === id)) {
      nomeArrivato(chiave(m.g, da), m.gn);
      registra({
        id,
        g: chiave(m.g, da),
        dir: 'in',
        da,
        nome: chi.nome,
        t: Math.min(Date.now(), +m.t || Date.now()),
        testo: String(m.testo || '').slice(0, TESTO_MAX),
        letto: false,
      });
      evento('messaggio', { id, da, nome: chi.nome, testo: m.testo, g: chiave(m.g, da) });
      avvisa(chi.nome, m.testo, chiave(m.g, da)); // fuori dalla chat (o con la pagina nascosta): un avviso con «Rispondi»
    }
    // la conferma parte solo a messaggio salvato: senza, chi l'ha scritto lo rimanda e qui si riconosce dall'id
    if (
      !(await salvaPresto().then(
        () => true,
        () => false,
      ))
    )
      return;
    const ok = await cifra({ k: 'ok', id }, aadMsg(ID.d, da));
    chiama('manda', { a: da, msg: ok }, ok).catch(() => {});
    return;
  }
  if (m.k === 'compito') {
    const id = String(m.id || '').slice(0, 24);
    if (!id) return;
    // la conferma parte solo a compito salvato: senza, chi manda lo rimanda
    if (!(await riceviCompito(id, m.cp, da, chi.nome))) return;
    const ok = await cifra({ k: 'ok', id }, aadMsg(ID.d, da));
    chiama('manda', { a: da, msg: ok }, ok).catch(() => {});
    return;
  }
  if (/^schermo/.test(m.k)) return posteSchermo(m, da, chi.nome, t);
  if (m.k !== 'offerta' || adesso() - t > 150e3 || sessioni.has(m.s)) return; // offerte vecchie: chi mandava ha già smesso di aspettare
  const tot = (m.files || []).reduce((a, f) => a + (+f.size || 0), 0),
    n = (m.files || []).length;
  const cosa = n === 1 ? `«${String(m.files[0].n).slice(0, 60)}»` : `${n} file`;
  await storia();
  const mid = String(m.id || m.s).slice(0, 24);
  if (RICHIESTE.get(mid)?.m.s === m.s) return; // la stessa offerta rimandata: la domanda è già a schermo
  const prima = STORIA.find(x => x.id === mid && x.dir === 'in' && x.da === da);
  if (prima) {
    if ((prima.files || []).length && prima.files.every(f => f.stato === 'arrivato')) {
      // già arrivati: chi manda non ha avuto la conferma. Gliela si ridà, senza riceverli un'altra volta
      const ok = await cifra({ k: 'ok', id: mid }, aadMsg(ID.d, da));
      chiama('manda', { a: da, msg: ok }, ok).catch(() => {});
      return;
    }
    // interrotto a metà la volta prima: questo invio completa lo stesso messaggio
    for (const f of prima.files || []) if (f.stato !== 'arrivato') delete f.stato;
    registra({ id: mid, s: m.s, stato: IMP.auto ? 'ricevo' : 'da accettare' });
  }
  nomeArrivato(chiave(m.g, da), m.gn);
  if (!STORIA.some(x => x.id === mid))
    registra({
      id: mid,
      g: chiave(m.g, da),
      dir: 'in',
      da,
      nome: chi.nome,
      t: Date.now(),
      testo: String(m.testo || '').slice(0, TESTO_MAX),
      files: (m.files || []).map(f => ({ nome: String(f.n).slice(0, 200), size: +f.size || 0 })),
      s: m.s,
      letto: false,
      stato: IMP.auto ? 'ricevo' : 'da accettare',
    });
  if (IMP.auto) {
    if (!prima) avvisa(chi.nome, m.testo || '📎 ' + cosa, chiave(m.g, da));
    return accetta(m, da, chi.nome);
  }
  RICHIESTE.set(mid, { m, da, nome: chi.nome });
  evento('richiesta', { m, da });
  toastActions(
    `${chi.nome} vuole mandarti ${cosa} (${peso(tot)})`,
    [
      ['Accetta', () => accetta(m, da, chi.nome)],
      ['Rifiuta', () => rifiuta(m, da)],
    ],
    60000,
  );
}
export async function rifiuta(m, da) {
  const r = STORIA?.find(x => x.s === m.s);
  if (r) registra({ id: r.id, stato: 'rifiutato' });
  const msg = await cifra({ k: 'no', s: m.s }, aadMsg(ID.d, da));
  await chiama('manda', { a: da, msg }, msg).catch(() => {});
}
export async function accetta(m, da, nome) {
  const sess = { s: m.s, d: da, nome, dir: 'in', stato: 'collego', files: (m.files || []).map(f => ({ nome: f.n, size: +f.size || 0 })), t0: Date.now() };
  sessioni.set(m.s, sess);
  evento('sessione', sess);
  try {
    const pc = nuovoPc(),
      dc = canale(pc);
    await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await raccogli(pc);
    const can = new Passa.Canale(pc, dc, { io: { nome: await mioNome() }, altro: nome, fpMio: impronta(pc.localDescription.sdp), fpAltro: impronta(m.sdp) });
    sess.can = can;
    can.on((tp, x) => {
      if (tp === 'file' && x.dir === 'in' && (x.stato === 'arrivato' || x.stato === 'diverso')) {
        arrivati.unshift({ x, da: nome, t: Date.now(), s: m.s });
        evento('arrivo', x);
        const r = STORIA?.find(y => y.s === m.s);
        if (r) {
          const f = (r.files || []).find(y => y.nome === x.nome && !y.stato);
          if (f) {
            f.stato = x.stato;
            MEM.set(r.id + '|' + f.nome, x);
            if (x.stato === 'arrivato') {
              tieni(r.id, x);
              salva(x, nome);
            }
          }
          if ((r.files || []).every(y => y.stato)) r.stato = r.files.every(y => y.stato === 'arrivato') ? 'arrivato' : 'diverso';
          registra({ id: r.id });
        }
      }
      if (tp === 'chiuso') {
        sess.stato = sess.stato === 'collego' ? 'irraggiungibile' : 'fatto';
        evento('sessione', sess);
        setTimeout(() => sessioni.delete(m.s), 60000);
      }
      if (tp === 'progresso' || tp === 'file') evento('progresso', sess);
    });
    const msg = await cifra({ k: 'risposta', s: m.s, sdp: pc.localDescription.sdp }, aadMsg(ID.d, da));
    await chiama('manda', { a: da, msg }, msg);
    if (await aperto(can, 25000)) {
      sess.stato = 'ricevo';
      evento('sessione', sess);
    } else {
      sess.stato = 'irraggiungibile';
      can.chiudi();
      evento('sessione', sess);
    }
  } catch (e) {
    sess.stato = 'errore';
    sess.errore = e.message;
    evento('sessione', sess);
  }
}

/* ---------- dove finiscono i file arrivati ----------
     Un file arrivato resta nella chat, conservato in file360 su questo computer (anche dopo aver chiuso il browser):
     si salva nella cartella Download solo con «Scarica». «Salva da solo i file arrivati» (impostazioni) torna al
     comportamento di una cartella condivisa. I file conservati occupano al massimo 2 GB: oltre, si tolgono i più vecchi. */
const MAX_TENUTI = 2e9;
export async function tieni(id, x) {
  if (!x?.file) return;
  const k = 'f|' + id + '|' + x.nome;
  try {
    await DB.set(k, x.file);
    let L = ((await DB.get('tenuti')) || []).filter(y => y.k !== k);
    L.push({ k, size: x.file.size || 0, t: Date.now() });
    let tot = L.reduce((a, y) => a + y.size, 0);
    while (tot > MAX_TENUTI && L.length > 1) {
      const v = L.shift();
      tot -= v.size;
      await DB.del(v.k);
    }
    await DB.set('tenuti', L);
  } catch (e) {
    console.warn('file non conservato', e);
  }
}
// il file di un messaggio: in memoria se c'è, altrimenti quello conservato
async function fileDa(id, nome) {
  const m = MEM.get(id + '|' + nome);
  if (m?.file) return m;
  const f = await DB.get('f|' + id + '|' + nome);
  if (!f) return null;
  const x = { file: f, nome, tipo: f.type, stato: 'arrivato' };
  MEM.set(id + '|' + nome, x);
  return x;
}
export async function salva(x, da) {
  if (!IMP.salva) return;
  const dir = await DB.get('cartella');
  if (dir)
    try {
      if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') {
        let nome = x.nome,
          i = 1;
        for (;;) {
          try {
            await dir.getFileHandle(nome);
            nome = x.nome.replace(/(\.[^.]*)?$/, m => ` (${++i})${m}`);
          } catch {
            break;
          }
        }
        const w = await (await dir.getFileHandle(nome, { create: true })).createWritable();
        await w.write(x.file);
        await w.close();
        x.salvato = dir.name + ' › ' + nome;
        evento('arrivo', x);
        return;
      }
    } catch (e) {
      console.warn(e);
    }
  download(x.file, x.nome, x.tipo || 'application/octet-stream');
  x.salvato = 'Download';
  if (!(Stato.strumento === 'passa')) toast(`Arrivato da ${da}: ${x.nome}`);
}
async function scegliCartella() {
  if (!window.showDirectoryPicker) throw new Error('Questo browser salva i file arrivati nella cartella Download');
  const dir = await window.showDirectoryPicker({ id: 'file360-arrivi', mode: 'readwrite' });
  await DB.set('cartella', dir);
  return dir.name;
}
async function cartella() {
  const dir = await DB.get('cartella');
  if (!dir) return null;
  let ok = false;
  try {
    ok = (await dir.queryPermission({ mode: 'readwrite' })) === 'granted';
  } catch {}
  return { nome: dir.name, ok, dir };
}

/* ---------- notifiche a file360 chiuso ---------- */
const swPronto = () => Promise.race([navigator.serviceWorker?.ready || Promise.reject(), new Promise((_, ko) => setTimeout(ko, 3000))]);
async function pushEsistente() {
  try {
    if (Notification.permission !== 'granted' || !(await DB.get('push'))) return null;
    const reg = await swPronto();
    const sub = await reg.pushManager.getSubscription();
    return sub ? sub.endpoint : null;
  } catch {
    return null;
  }
}
async function attivaAvvisi() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    throw new Error('Questo browser non può avvisarti a file360 chiuso: tienilo aperto (anche ridotto a icona)');
  let reg;
  try {
    reg = await swPronto();
  } catch {
    throw new Error('Gli avvisi funzionano dal sito installato o aperto nel browser, non dal file scaricato');
  }
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifiche non permesse: attivale nelle impostazioni del sito, nel browser');
  if (!vapid) await sonda();
  if (modo === 'ponte' || !vapid)
    throw new Error(
      'Gli avvisi a file360 chiuso richiedono il database della rete sul sito. Senza, i file partono appena file360 è aperto su tutti e due i computer.',
    );
  let sub = await reg.pushManager.getSubscription();
  const chiave = unb64u(vapid);
  if (sub && sub.options?.applicationServerKey && b64u(new Uint8Array(sub.options.applicationServerKey)) !== b64u(chiave)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub = sub || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiave }));
  push = sub.endpoint;
  await DB.set('push', true);
  await ciaoOra();
  return true;
}
async function togliAvvisi() {
  try {
    const reg = await swPronto();
    const sub = await reg.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {}
  push = null;
  await DB.set('push', false);
  await ciaoOra();
}

/* ---------- avvio, ingresso, uscita ---------- */
let ascoltatori = false,
  avviaRitiro = false;
async function avvia() {
  if (attivo) return true;
  if (avviato) return avviato;
  return (avviato = (async () => {
    try {
      if (!api()) return false;
      ID = ID || (await identita());
      const r = await DB.get('studio');
      if (!r || !r.codice) return false;
      ST = { codice: r.codice, ...(await deriva(r.codice)) };
      if (!Studi.elenco().some(o => o.db === Studi.attivo && o.codice === r.codice)) Studi.segna(r.codice);
      {
        const imp = (await DB.get('impostazioni')) || {};
        IMP = { auto: true, ...imp, salva: imp.salvaScelto ? !!imp.salva : false };
      } // i file arrivati non si salvano più da soli sul computer, salvo scelta esplicita
      if (!(await sonda())) {
        evento('errore', new Error('servizio'));
        return false;
      }
      push = await pushEsistente();
      attivo = true;
      if (!ascoltatori) {
        ascoltatori = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') ciaoOra();
          else prossimo();
        });
        navigator.serviceWorker?.addEventListener('message', e => {
          if (e.data?.t === 'rete-sveglia') ciaoOra();
          if (e.data?.t === 'rete-apri') {
            window.focus();
            Rete.apriConv = e.data.g;
            if (typeof nav === 'function') nav('passa');
          }
        });
        window.addEventListener('online', () => {
          ciaoOra();
          setTimeout(ritira, 1200);
        }); // tornata la rete: anche la posta lasciata nella cassetta mentre eravamo via
      }
      await storia();
      await ciao();
      prossimo();
      setTimeout(pillola, 800);
      setTimeout(ritira, 1500);
      if (!avviaRitiro) {
        avviaRitiro = true;
        setInterval(() => {
          if (attivo) ritira();
        }, 60 * 60e3);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && Date.now() - ultimoRitiro > 20 * 60e3) ritira();
        });
      }
      return true;
    } finally {
      avviato = null;
    }
  })());
}
function ferma() {
  attivo = false;
  clearTimeout(timer);
  Ponte.chiudi();
}
async function entra(codice) {
  const c = await leggiCodice(codice);
  if (!c) throw new Error('Codice non valido: controlla i 16 caratteri');
  await DB.set('studio', { codice: c, t: Date.now() });
  Studi.segna(c);
  try {
    localStorage.setItem('file360-rete', '1');
  } catch {}
  ferma();
  if (!(await avvia()))
    throw new Error(servizio === false ? 'Il servizio della rete dello studio non risponde su questo sito' : 'Non riesco a entrare nella rete');
  return c;
}
async function crea() {
  return entra(await nuovoCodice());
}
async function esci() {
  if (ST && attivo) await chiama('esci').catch(() => {});
  ferma();
  ST = null;
  membri = [];
  await DB.del('studio');
  try {
    localStorage.removeItem('file360-rete');
  } catch {}
  // fuori da questo studio: resta nell'elenco solo se ce ne sono altri, e si torna al primo degli altri
  const altri = Studi.elenco().filter(o => o.db !== Studi.attivo);
  Studi.salva(altri);
  evento('membri', membri);
  return altri.length ? (Studi.passaA(altri[0].db), altri[0]) : null;
}
async function togli(d) {
  await chiama('esci', { a: d });
  await ciaoOra();
}
async function imposta(cambi) {
  if ('salva' in cambi) cambi.salvaScelto = true;
  Object.assign(IMP, cambi);
  await DB.set('impostazioni', IMP);
  evento('impostazioni', IMP);
}

const peso = n =>
  n >= 1e9
    ? (n / 1e9).toFixed(2).replace('.', ',') + ' GB'
    : n >= 1e6
      ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB'
      : n >= 1e3
        ? Math.round(n / 1e3) + ' kB'
        : n + ' byte';

export const Rete = {
  mostraSchermo,
  guardaSchermo,
  rifiutaSchermo,
  segnoSchermo,
  fineTrasmissione,
  pausaSchermo,
  chiediSchermo,
  rispostaRichiesta,
  smettiDiGuardare,
  get schermi() {
    return [...schermi.values()];
  },
  get trasmissioni() {
    return [...trasmissioni.values()];
  },
  get inviti() {
    return [...inviti.values()];
  },
  get richiesteSchermo() {
    return [...richiesteSchermo.values()];
  },
  avvia,
  ferma,
  verifica: () => (api() ? sonda() : false),
  entra,
  crea,
  esci,
  togli,
  imposta,
  manda,
  annulla,
  inCoda,
  scrivi,
  storia,
  leggi,
  riprova,
  accettaRichiesta,
  rifiutaRichiesta,
  pillola,
  _g: () => ST?.g,
  ritira,
  deposita,
  cassettaAttiva,
  nomeGruppo,
  rinominaGruppo,
  set chat(v) {
    const prima = chatAperta;
    chatAperta = !!v;
    if (v && !prima) ciaoOra();
  },
  file: (id, nome) => MEM.get(id + '|' + nome) || null,
  fileDa,
  chiediAvvisi,
  mandaCompito,
  compitiInAttesa,
  ciaoOra,
  attivaAvvisi,
  togliAvvisi,
  scegliCartella,
  cartella,
  leggiCodice,
  nuovoCodice,
  studi: () => Studi.elenco(),
  get studio() {
    return Studi.elenco().find(o => o.db === Studi.attivo) || null;
  },
  rinominaStudio: n => Studi.rinomina(n),
  nuovoStudio: () => Studi.nuovo(),
  passaAStudio: db => Studi.passaA(db),
  statoDi,
  peso,
  on: f => (ascolta.add(f), () => ascolta.delete(f)),
  get attiva() {
    return attivo && !!ST;
  },
  get codice() {
    return ST ? ST.codice : null;
  },
  get membri() {
    return membri;
  },
  get io() {
    return ID ? ID.d : null;
  },
  altri: () => membri.filter(m => !m.io),
  get sessioni() {
    return [...sessioni.values()];
  },
  get arrivati() {
    return arrivati;
  },
  get impostazioni() {
    return IMP;
  },
  get avvisi() {
    return !!push;
  },
  get errore() {
    return errore;
  },
  get servizio() {
    return servizio;
  },
  get modo() {
    return modo;
  },
  get motivo() {
    return motivo;
  },
  get disponibile() {
    return !!api();
  },
  get ultimoOk() {
    return ultimoOk;
  },
  coda: async () => (await DB.get('coda')) || [],
  _test: { deriva, pulisci, posta },
};
