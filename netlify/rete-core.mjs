// file360 · Rete dello studio: il servizio di appuntamento.
//
// Cosa fa: permette ai computer dello stesso studio di trovarsi e di scambiarsi i pochi messaggi che servono ad
// aprire un collegamento diretto (WebRTC). I FILE NON PASSANO MAI DI QUI: viaggiano da computer a computer sulla
// rete dello studio, cifrati.
//
// Cosa vede il server: identificativi casuali (il gruppo è l'impronta del codice dello studio, che il server non
// conosce; il dispositivo è l'impronta della sua chiave pubblica) e messaggi cifrati con la chiave dello studio.
// Non vede nomi, file, indirizzi di rete né il codice dello studio.
//
// Sicurezza:
// - ogni richiesta è firmata dalla chiave del dispositivo (ECDSA P-256) e vale 5 minuti: nessuno può parlare a nome
//   di un altro computer, né cancellarne la scheda o leggerne la posta;
// - la sveglia (Web Push) parte solo verso i servizi di notifica dei browser (Google, Mozilla, Apple, Microsoft) e
//   non contiene nulla: dice solo «controlla la posta»;
// - limiti di dimensione e di quantità su ogni cosa salvata; la posta non ritirata scade dopo 10 minuti.
//
// Il modulo non dipende da Netlify: riceve un «magazzino» con l'interfaccia di @netlify/blobs (get, setJSON,
// delete, list) e una funzione fetch. Così si prova in locale con un magazzino in memoria.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
export const b64u = u8 => Buffer.from(u8).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => new Uint8Array(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
const hex = u8 => Buffer.from(u8).toString('hex');
const sha = async t => new Uint8Array(await subtle.digest('SHA-256', typeof t === 'string' ? enc.encode(t) : t));

export const LIMITI = { finestra: 5 * 60e3, scheda: 4096, messaggio: 48000, corpo: 64 * 1024, membri: 60, posta: 120, scadenzaPosta: 10 * 60e3, assenza: 180 * 864e5 };
const ID = /^[A-Za-z0-9_-]{22}$/, PK = /^[A-Za-z0-9_-]{87}$/, SIG = /^[A-Za-z0-9_-]{86}$/;
// solo i servizi di notifica dei browser: il server non chiama indirizzi scelti da chi scrive
const PUSH = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\/[\x21-\x7e]{1,900}$/;

export const idDispositivo = async pkRaw => b64u(await sha(pkRaw)).slice(0, 22);
// il testo firmato: operazione, gruppo, dispositivo, ora, destinatario e impronta dei dati
export const daFirmare = async ({ op, g, d, ts, a = '', dati = '' }) => `file360-rete|${op}|${g}|${d}|${ts}|${a}|${hex(await sha(dati))}`;

class Errore extends Error { constructor(stato, msg) { super(msg); this.stato = stato; } }
const no = (stato, msg) => { throw new Errore(stato, msg); };

async function verifica(pkB64, testo, sig) {
  try {
    const k = await subtle.importKey('raw', unb64u(pkB64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(sig), enc.encode(testo));
  } catch { return false; }
}

export function crea({ store, invia = globalThis.fetch, ora = () => Date.now() }) {
  const chiaveM = (g, d) => `m/${g}/${d}`, chiaveP = (g, d) => `p/${g}/${d}/`;
  const elenco = async prefix => { const r = await store.list({ prefix }); return (r.blobs || []).map(b => b.key); };
  const leggi = async k => { try { return await store.get(k, { type: 'json' }); } catch { return null; } };
  // più chiavi in una volta (Redis: MGET e DEL multipli; Blobs: in parallelo)
  const leggiTutte = async ks => { if (!ks.length) return []; if (store.getMany) { try { return await store.getMany(ks); } catch { return ks.map(() => null); } } return Promise.all(ks.map(leggi)); };
  const cancellaTutte = async ks => { if (!ks.length) return; if (store.deleteMany) return store.deleteMany(ks); await Promise.all(ks.map(k => store.delete(k))); };

  async function vapid() {
    let v = await leggi('cfg/vapid');
    if (v?.pub && v?.jwk) return v;
    const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = { pub: b64u(new Uint8Array(await subtle.exportKey('raw', kp.publicKey))), jwk: await subtle.exportKey('jwk', kp.privateKey) };
    // due richieste insieme non devono creare due chiavi diverse: vince la prima, l'altra rilegge
    try { await store.setJSON('cfg/vapid', v, { onlyIfNew: true }); } catch { await store.setJSON('cfg/vapid', v); }
    return (await leggi('cfg/vapid')) || v;
  }

  async function sveglia(endpoint, host) {
    if (!PUSH.test(endpoint)) return 'no';
    const v = await vapid(), now = Math.floor(ora() / 1000);
    const parte = o => b64u(enc.encode(JSON.stringify(o)));
    const corpo = parte({ typ: 'JWT', alg: 'ES256' }) + '.' + parte({ aud: new URL(endpoint).origin, exp: now + 12 * 3600, sub: 'https://' + String(host || 'file360.app').replace(/[^a-z0-9.:-]/gi, '') });
    const k = await subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const jwt = corpo + '.' + b64u(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(corpo))));
    try {
      const r = await invia(endpoint, { method: 'POST', headers: { TTL: '300', Urgency: 'high', Authorization: `vapid t=${jwt}, k=${v.pub}`, 'Content-Length': '0' } });
      return r.status === 404 || r.status === 410 ? 'scaduto' : r.ok ? 'ok' : 'errore';
    } catch { return 'errore'; }
  }

  async function controlla(c, { op, dati = '', pk = null }) {
    const { g, d, ts, sig, a = '' } = c;
    if (!ID.test(g || '') || !ID.test(d || '') || (a && !ID.test(a)) || !SIG.test(sig || '')) no(400, 'richiesta non valida');
    if (typeof ts !== 'number' || Math.abs(ora() - ts) > LIMITI.finestra) no(401, 'ora del computer sbagliata o richiesta scaduta');
    let m = null;
    if (pk) { if (!PK.test(pk) || (await idDispositivo(unb64u(pk))) !== d) no(400, 'chiave non valida'); }
    else { m = await leggi(chiaveM(g, d)); if (!m) no(404, 'dispositivo non registrato'); pk = m.pk; }
    if (!(await verifica(pk, await daFirmare({ op, g, d, ts, a, dati }), sig))) no(401, 'firma non valida');
    return m;
  }

  async function posta(g, d, consuma) {
    const out = [], now = ora(), ks = (await elenco(chiaveP(g, d))).sort(), via = [];
    const ps = await leggiTutte(ks);
    ks.forEach((k, i) => {
      const p = ps[i];
      if (consuma || !p || now - p.t > LIMITI.scadenzaPosta) via.push(k);
      if (p && now - p.t <= LIMITI.scadenzaPosta) out.push({ id: k.slice(k.lastIndexOf('/') + 1), da: p.da, msg: p.msg, t: p.t });
    });
    await cancellaTutte(via);
    return out;
  }

  const op = {
    // presenza, elenco dello studio e posta in arrivo, in una sola chiamata
    async ciao(c) {
      const card = String(c.card || ''), push = c.push == null ? null : String(c.push);
      if (!card || card.length > LIMITI.scheda) no(400, 'scheda non valida');
      if (push && !PUSH.test(push)) no(400, 'indirizzo di notifica non ammesso');
      await controlla(c, { op: 'ciao', dati: card + '|' + (push || ''), pk: c.pk });
      const membri = await elenco(`m/${c.g}/`);
      if (!membri.includes(chiaveM(c.g, c.d)) && membri.length >= LIMITI.membri) no(403, 'lo studio ha già troppi computer');
      const now = ora();
      await store.setJSON(chiaveM(c.g, c.d), { pk: c.pk, card, push, seen: now, vis: !!c.vis });
      const L = [], io = { pk: c.pk, card, push, seen: now, vis: !!c.vis }, altri = membri.filter(k => k !== chiaveM(c.g, c.d)), vecchi = [];
      const lette = new Map((await leggiTutte(altri)).map((m, i) => [altri[i], m]));
      for (const k of membri) {
        const m = k === chiaveM(c.g, c.d) ? io : lette.get(k);
        if (!m) continue;
        if (now - m.seen > LIMITI.assenza) { vecchi.push(k); continue; }
        L.push({ d: k.slice(k.lastIndexOf('/') + 1), pk: m.pk, card: m.card, seen: m.seen, vis: !!m.vis, push: !!m.push });
      }
      await cancellaTutte(vecchi);
      if (!L.find(x => x.d === c.d)) L.push({ d: c.d, pk: c.pk, card, seen: now, vis: !!c.vis, push: !!push });
      return { ora: now, membri: L, posta: await posta(c.g, c.d, true) };
    },
    // un messaggio cifrato per un altro computer dello studio; «sveglia» lo avvisa anche a file360 chiuso
    async manda(c) {
      const msg = String(c.msg || '');
      if (!msg || msg.length > LIMITI.messaggio || !c.a) no(400, 'messaggio non valido');
      await controlla(c, { op: 'manda', dati: msg });
      const dest = await leggi(chiaveM(c.g, c.a)); if (!dest) no(404, 'il computer non fa più parte dello studio');
      const giacenti = await elenco(chiaveP(c.g, c.a));
      if (giacenti.length >= LIMITI.posta) no(429, 'troppi messaggi in attesa per quel computer');
      const now = ora(), id = now.toString(36).padStart(9, '0') + '-' + b64u(globalThis.crypto.getRandomValues(new Uint8Array(6)));
      await store.setJSON(chiaveP(c.g, c.a) + id, { da: c.d, msg, t: now });
      let push = 'no';
      if (c.sveglia && dest.push) { push = await sveglia(dest.push, c.host); if (push === 'scaduto') await store.setJSON(chiaveM(c.g, c.a), { ...dest, push: null }); }
      return { ok: true, id, push };
    },
    // il computer lascia lo studio (o ne toglie un altro: chiunque nello studio può farlo)
    async esci(c) {
      await controlla(c, { op: 'esci' });
      const chi = c.a || c.d;
      await cancellaTutte([chiaveM(c.g, chi), ...await elenco(chiaveP(c.g, chi))]);
      return { ok: true };
    },
  };

  return async function gestisci({ metodo, corpo, host }) {
    try {
      if (metodo === 'GET') return { stato: 200, dati: { servizio: 'file360-rete', v: 1, ora: ora(), vapid: (await vapid()).pub } };
      if (metodo !== 'POST') no(405, 'metodo non ammesso');
      if (typeof corpo !== 'string' || corpo.length > LIMITI.corpo) no(413, 'richiesta troppo grande');
      let c; try { c = JSON.parse(corpo); } catch { no(400, 'richiesta non valida'); }
      if (!c || typeof c !== 'object' || !Object.hasOwn(op, c.op)) no(400, 'operazione sconosciuta');
      return { stato: 200, dati: await op[c.op]({ ...c, host }) };
    } catch (e) {
      if (e instanceof Errore) return { stato: e.stato, dati: { errore: e.message } };
      console.error(e); return { stato: 500, dati: { errore: 'errore interno' } };
    }
  };
}

// magazzino in memoria con la stessa interfaccia di @netlify/blobs (per le prove e per un server locale)
export function magazzinoMemoria() {
  const M = new Map();
  return {
    _M: M,
    async get(k) { return M.has(k) ? JSON.parse(M.get(k)) : null; },
    async setJSON(k, v, o = {}) { if (o.onlyIfNew && M.has(k)) return { modified: false }; M.set(k, JSON.stringify(v)); return { modified: true }; },
    async delete(k) { M.delete(k); },
    async list({ prefix = '' } = {}) { return { blobs: [...M.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }; },
  };
}
