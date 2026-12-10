import { Stato, carica, download, iconBtn, toast, toastActions } from './app/00-avvio.js';
import { nav } from './app/01-motore-testo-pdf.js';
import { IS_TOUCH, h, ic } from './app/fondamenta.js';
import { Passa } from './passa.js';
/* =====================================================================
   Rete dello studio: i computer dello stesso studio si mandano file come in una cartella condivisa.
   - Si entra una volta sola con il codice dello studio (16 caratteri); poi si sceglie il computer e si manda.
   - I file viaggiano DIRETTI da computer a computer sulla rete dello studio (WebRTC), cifrati: non passano da
     nessun server. Il piccolo servizio di appuntamento (/api/rete, netlify/rete-core.mjs) porta solo i messaggi
     cifrati che servono ad aprire il collegamento; non conosce nomi, file, indirizzi né il codice dello studio.
   - Dal codice nascono, solo sul computer, l'identificativo del gruppo e la chiave AES-GCM dello studio.
   - Ogni computer ha una sua chiave ECDSA (privata, non esportabile, in IndexedDB) con cui firma le richieste.
   - Se il computer di destinazione ha file360 chiuso, il servizio può svegliarlo con una notifica del browser
     (vuota: dice solo «controlla la posta»); se è spento, il file resta in coda e parte quando torna.
   ===================================================================== */
export const Rete = (() => {
  const S = crypto.subtle,
    enc = new TextEncoder(),
    dec = new TextDecoder();
  const b64u = u8 => {
    let s = '';
    for (const b of u8) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64u = s => {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    s += '==='.slice((s.length + 3) % 4);
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  };
  const sha = async x => new Uint8Array(await S.digest('SHA-256', typeof x === 'string' ? enc.encode(x) : x));
  const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
  const DB = (() => {
    let p = null;
    const db = () =>
      p ||
      (p = new Promise((ok, ko) => {
        const r = indexedDB.open('file360-rete', 1);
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
  async function cifra(obj, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, ST.key, enc.encode(JSON.stringify(obj))));
    const u = new Uint8Array(12 + ct.length);
    u.set(iv);
    u.set(ct, 12);
    return b64u(u);
  }
  async function decifra(t, aad) {
    try {
      const u = unb64u(t);
      return JSON.parse(dec.decode(await S.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(aad) }, ST.key, u.subarray(12))));
    } catch {
      return null;
    }
  }
  const aadMsg = (da, a) => `msg|${ST.g}|${da}|${a}`,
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
  const mioNome = async () => {
    try {
      return (await Passa.identita()).nome;
    } catch {
      return 'Computer';
    }
  };
  const tipo = () => (typeof IS_TOUCH !== 'undefined' && IS_TOUCH && Math.min(screen.width, screen.height) < 820 ? 'telefono' : 'computer');

  /* ---------- stato ---------- */
  let ID = null,
    ST = null,
    IMP = { auto: true, salva: false },
    offset = 0,
    vapid = '',
    push = null,
    servizio = null,
    errore = null,
    motivo = '';
  let membri = [],
    timer = 0,
    inCorso = false,
    attivo = false,
    veloce = 0,
    lento = 0,
    rapido = 0,
    avviato = null,
    ultimoOk = 0;
  const ascolta = new Set(),
    attese = new Map(),
    sessioni = new Map(),
    arrivati = [];
  const evento = (t, x) => {
    for (const f of ascolta)
      try {
        f(t, x);
      } catch (e) {
        console.warn(e);
      }
  };
  const api = () => window.FILE360_RETE_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api/rete/' : null); // con la barra finale: è l'indirizzo canonico su Vercel (trailingSlash)
  const adesso = () => Date.now() + offset;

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
  async function chiama(op, extra = {}, dati = '') {
    const ts = Math.round(adesso());
    const testo = `file360-rete|${op}|${ST.g}|${ID.d}|${ts}|${extra.a || ''}|${hex(await sha(dati))}`;
    const sig = b64u(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, ID.kp.privateKey, enc.encode(testo))));
    if (modo === 'ponte') return Ponte.richiesta({ op, g: ST.g, d: ID.d, ts, ...extra, sig });
    const r = await fetch(api(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op, g: ST.g, d: ID.d, ts, ...extra, sig }),
      cache: 'no-store',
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
  const statoDi = m => (m.io ? 'acceso' : adesso() - m.seen < passo(m.push, m.vis) * 2.5 + 5000 ? 'acceso' : m.push ? 'avviso' : 'spento');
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
  function prossimo() {
    clearTimeout(timer);
    if (!attivo) return;
    const now = Date.now();
    let ms = passo(!!push, document.visibilityState === 'visible');
    if (rapido > now) ms = 450;
    else if (veloce > now) ms = 1200;
    else if (lento > now) ms = Math.min(ms, 4000); // rapido: uno schermo che si collega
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
  const nuovoPc = () => new RTCPeerConnection({ iceServers: [] }); // solo la rete dello studio: nessun server esterno
  const canale = pc => pc.createDataChannel('file360', { negotiated: true, id: 0, ordered: true });
  const raccogli = pc =>
    new Promise(r => {
      if (pc.iceGatheringState === 'complete') return r();
      const f = () => {
        if (pc.iceGatheringState === 'complete') {
          pc.removeEventListener('icegatheringstatechange', f);
          r();
        }
      };
      pc.addEventListener('icegatheringstatechange', f);
      setTimeout(r, 3000);
    });
  const impronta = sdp => ((String(sdp).match(/a=fingerprint:sha-256 ([0-9A-F:]+)/i) || [])[1] || '').toUpperCase();
  const idSess = () => b64u(crypto.getRandomValues(new Uint8Array(9)));
  const aperto = (can, ms) =>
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
  function normale(m) {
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
      else {
        segna(m.id, da, 'consegnato');
        muta('coda', L => L.filter(x => !(x.mid === m.id && x.d === da)));
      }
      return;
    } // la conferma è di quel messaggio E di quel computer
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
      const ok = await cifra({ k: 'ok', id }, aadMsg(ID.d, da));
      chiama('manda', { a: da, msg: ok }, ok).catch(() => {});
      return;
    }
    if (m.k === 'compito') {
      const id = String(m.id || '').slice(0, 24);
      if (!id) return;
      if (!(await giaVisto(id))) {
        await compitiPronti();
        evento('compito', { cp: m.cp, da, nome: chi.nome });
      }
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
      avvisa(chi.nome, m.testo || '📎 ' + cosa, chiave(m.g, da));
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
  async function rifiuta(m, da) {
    const r = STORIA?.find(x => x.s === m.s);
    if (r) registra({ id: r.id, stato: 'rifiutato' });
    const msg = await cifra({ k: 'no', s: m.s }, aadMsg(ID.d, da));
    await chiama('manda', { a: da, msg }, msg).catch(() => {});
  }
  async function accetta(m, da, nome) {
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

  /* ---------- «Mostra lo schermo»: assistenza tra colleghi, tutto nel browser ----------
     Chi condivide sceglie cosa mostrare (una «trasmissione»); ogni collega che guarda ha il suo collegamento diretto (WebRTC,
     solo la rete dello studio, cifrato): niente server in mezzo, niente registrazioni, niente audio. Gli inviti passano dalla posta cifrata
     della rete e restano validi finché la trasmissione è attiva: chi arriva dopo, o perde il collegamento, chiede un
     collegamento nuovo («schermo-chiedi») e lo riceve da solo. Un canale dati porta i segni di chi guarda (puntatore,
     cerchio, freccia, penna, commento) e la pausa di chi condivide. */
  const schermi = new Map(); // s → collegamento { s, tid, dir: 'out'|'in', d, nome, pc, dc, stream, audio, stato }
  const trasmissioni = new Map(); // tid → { tid, stream, g, dests, pausa }   (chi condivide)
  const inviti = new Map(); // tid → { tid, da, nome, g, s, sdp, t, chiesto }  (chi guarda)
  const richiesteSchermo = new Map(); // da → { da, nome, g, t }  colleghi che chiedono di vedere il mio schermo
  const chiestoA = new Map(); // d → t: ho chiesto io di vedere lo schermo di d (la sua offerta si accetta da sola)
  const canaleSchermo = pc => pc.createDataChannel('schermo', { negotiated: true, id: 1, ordered: true });
  // durante il collegamento di uno schermo la posta si controlla spesso (mezzo secondo) per 30 secondi: risposta immediata
  const svelto = () => {
    rapido = Date.now() + 30e3;
    prossimo();
  };
  const mandaA = async (d, v) => {
    const msg = await cifra(v, aadMsg(ID.d, d));
    const r = await chiama('manda', { a: d, msg, sveglia: true }, msg);
    if (/^schermo|^risposta/.test(v.k)) svelto();
    return r;
  };
  const segnoA = (x, v) => {
    try {
      if (x?.dc?.readyState === 'open') x.dc.send(JSON.stringify(v));
    } catch {}
  };
  function chiudiCollegamento(x, perche) {
    if (!x || x.stato === 'finito') return;
    x.stato = 'finito';
    x.perche = perche;
    segnoA(x, { k: 'fine' });
    try {
      x.pc?.close();
    } catch {}
    if (schermi.get(x.s) === x) schermi.delete(x.s);
    evento('schermo', x);
  }
  // chi condivide
  function fineTrasmissione(tid, perche = 'fermato') {
    const tx = trasmissioni.get(tid);
    if (!tx) return;
    trasmissioni.delete(tid);
    for (const x of [...schermi.values()]) if (x.tid === tid) chiudiCollegamento(x, perche);
    tx.stream.getTracks().forEach(t => t.stop());
    for (const d of tx.dests) mandaA(d, { k: 'schermo-fine', tid }).catch(() => {}); // le schede «sta mostrando lo schermo» spariscono
    evento('trasmissione', { ...tx, finita: true });
  }
  async function mostraSchermo(dests, stream, opz = {}) {
    if (!stream?.getVideoTracks().length) throw new Error('Nessuno schermo scelto');
    const tid = idSess(),
      tx = { tid, stream, g: opz.g, dests: [...dests], pausa: false, t0: Date.now() };
    trasmissioni.set(tid, tx);
    const v = stream.getVideoTracks()[0];
    try {
      v.contentHint = 'detail';
    } catch {} // uno schermo si legge: prima la nitidezza (il testo), poi la fluidità
    v.addEventListener('ended', () => fineTrasmissione(tid, 'fermato')); // «Interrompi condivisione» del browser
    evento('trasmissione', tx);
    for (const d of dests) offri(tx, d).catch(() => {});
    return tx;
  }
  async function offri(tx, d, auto = false) {
    const m = membri.find(x => x.d === d);
    if (!m || !trasmissioni.has(tx.tid)) return null;
    for (const y of [...schermi.values()]) if (y.tid === tx.tid && y.d === d) chiudiCollegamento(y, 'sostituito');
    const s = idSess(),
      x = { s, tid: tx.tid, dir: 'out', d, nome: m.nome, stream: tx.stream, stato: 'invito', t0: Date.now() };
    schermi.set(s, x);
    evento('schermo', x);
    try {
      const pc = (x.pc = nuovoPc()),
        dc = (x.dc = canaleSchermo(pc));
      const invii = tx.stream.getVideoTracks().map(tr => pc.addTrack(tr, tx.stream));
      dc.onopen = () => {
        if (tx.pausa) segnoA(x, { k: 'pausa', v: true });
      };
      dc.onmessage = e => {
        try {
          const v = JSON.parse(e.data);
          if (v.k === 'fine') return chiudiCollegamento(x, 'chiuso');
          evento('schermo-segno', { s, d, nome: m.nome, ...v });
        } catch {}
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected' && x.stato !== 'finito') {
          x.stato = 'in onda';
          evento('schermo', x);
        }
        if (pc.connectionState === 'failed' && x.stato !== 'finito') {
          x.stato = 'perso';
          evento('schermo', x);
        } // chi guarda chiede da solo un collegamento nuovo
      };
      await pc.setLocalDescription(await pc.createOffer());
      await raccogli(pc);
      for (const snd of invii)
        try {
          const q = snd.getParameters();
          q.degradationPreference = 'maintain-resolution';
          if (q.encodings?.[0]) q.encodings[0].maxBitrate = 6e6;
          await snd.setParameters(q);
        } catch {}
      const risposta = new Promise(r => attese.set(s, r));
      await mandaA(d, {
        k: 'schermo',
        s,
        tid: tx.tid,
        sdp: pc.localDescription.sdp,
        nome: await mioNome(),
        g: gruppo(tx.g, d),
        gn: nomeGruppo(chiave(tx.g, d)) || undefined,
        auto: !!auto,
      });
      const r = await risposta;
      attese.delete(s); // l'invito vale finché la trasmissione è attiva
      if (x.stato === 'finito') return x;
      if (r.k === 'no') {
        chiudiCollegamento(x, 'rifiutato');
        // se tutti hanno detto di no, lo schermo si spegne da solo (nessuno resta a guardare una condivisione inutile)
        (tx.rifiuti ||= new Set()).add(d);
        if (tx.dests.every(z => tx.rifiuti.has(z)) && ![...schermi.values()].some(y => y.tid === tx.tid && y.stato !== 'finito'))
          fineTrasmissione(tx.tid, 'rifiutato');
        return x;
      }
      await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
      if (x.stato === 'invito') {
        x.stato = 'collego';
        evento('schermo', x);
      }
    } catch (e) {
      x.errore = e.message;
      chiudiCollegamento(x, 'errore');
    }
    return x;
  }
  function pausaSchermo(tid, v) {
    const tx = trasmissioni.get(tid);
    if (!tx) return;
    tx.pausa = !!v;
    for (const t of tx.stream.getVideoTracks()) t.enabled = !v;
    for (const x of schermi.values()) if (x.tid === tid) segnoA(x, { k: 'pausa', v: !!v });
    evento('trasmissione', tx);
  }
  // chi guarda
  function posteSchermo(m, da, nome, t) {
    svelto();
    if (m.k === 'schermo-fine' && m.tid === 'richiesta') {
      chiestoA.delete(da);
      evento('schermo-rifiuto', { da, nome });
      return;
    }
    if (m.k === 'schermo-fine') {
      const inv = inviti.get(m.tid);
      if (inv) {
        inviti.delete(m.tid);
        evento('schermo-invito', { ...inv, scaduto: true });
      }
      for (const x of [...schermi.values()]) if (x.tid === m.tid && x.dir === 'in') chiudiCollegamento(x, 'fermato');
      return;
    }
    if (m.k === 'schermo-chiedi') {
      // un collega vuole (ri)collegarsi alla mia trasmissione
      const tx = trasmissioni.get(m.tid);
      if (!tx) return mandaA(da, { k: 'schermo-fine', tid: m.tid }).catch(() => {});
      if (!tx.dests.includes(da)) {
        if (!membri.some(x => x.d === da)) return;
        tx.dests.push(da);
      }
      return offri(tx, da, true);
    }
    if (m.k === 'schermo-richiesta') {
      // un collega chiede di vedere il mio schermo
      richiesteSchermo.set(da, { da, nome, g: m.g, t: Date.now() });
      evento('schermo-richiesta', { da, nome, g: m.g });
      if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted')
        try {
          new Notification(nome, { body: 'Ti chiede di vedere il tuo schermo', tag: 'f360-schermo' });
        } catch {}
      return;
    }
    if (m.k !== 'schermo' || !m.tid) return;
    const prima = inviti.get(m.tid);
    const inv = { tid: m.tid, da, nome, g: m.g, s: m.s, sdp: m.sdp, t: Date.now() };
    inviti.set(m.tid, inv);
    const collegato = [...schermi.values()].find(x => x.tid === m.tid && x.dir === 'in' && x.stato !== 'finito');
    // si accetta da solo: l'ho chiesto io (Guarda, «Chiedimi lo schermo»), oppure è il collegamento nuovo dopo una caduta
    if (prima?.chiesto || collegato || (chiestoA.get(da) && Date.now() - chiestoA.get(da) < 180e3)) {
      chiestoA.delete(da);
      return guardaSchermo(m.tid).catch(() => {});
    }
    if (adesso() - t > 6 * 3600e3) return;
    evento('schermo-invito', inv);
    if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted')
      try {
        new Notification(nome, { body: 'Vuole mostrarti il suo schermo', tag: 'f360-schermo' });
      } catch {}
  }
  async function rifiutaSchermo(tid) {
    const inv = inviti.get(tid);
    if (!inv) return;
    inviti.delete(tid);
    evento('schermo-invito', { ...inv, scaduto: true });
    const msg = await cifra({ k: 'no', s: inv.s }, aadMsg(ID.d, inv.da));
    chiama('manda', { a: inv.da, msg }, msg).catch(() => {});
  }
  async function guardaSchermo(tid) {
    const inv = inviti.get(tid);
    if (!inv) throw new Error('Non sta più mostrando lo schermo');
    // l'offerta dell'invito vale una volta: già usata (o vecchia) → se ne chiede una nuova, che si accetterà da sola
    if (!inv.sdp || inv.usato) {
      inv.chiesto = Date.now();
      evento('schermo-invito', { ...inv, silenzioso: true });
      await mandaA(inv.da, { k: 'schermo-chiedi', tid });
      setTimeout(() => {
        if (inviti.get(tid) === inv && inv.chiesto) {
          inviti.delete(tid);
          evento('schermo-invito', { ...inv, scaduto: true, perso: true });
        }
      }, 20000);
      return null;
    }
    inv.usato = true;
    inv.chiesto = 0;
    const vecchio = [...schermi.values()].find(x => x.tid === tid && x.dir === 'in' && x.stato !== 'finito');
    const x = vecchio || { s: inv.s, tid, dir: 'in', d: inv.da, nome: inv.nome, stato: 'collego', t0: Date.now(), stream: null, tentativi: 0 };
    if (vecchio) {
      try {
        vecchio.pc?.close();
      } catch {}
      schermi.delete(vecchio.s);
      x.s = inv.s;
      x.stato = 'riconnetto';
    }
    schermi.set(x.s, x);
    evento('schermo', x);
    try {
      const pc = (x.pc = nuovoPc()),
        dc = (x.dc = canaleSchermo(pc));
      dc.onmessage = e => {
        try {
          const v = JSON.parse(e.data);
          if (v.k === 'fine') {
            inviti.delete(tid);
            return chiudiCollegamento(x, 'fermato');
          }
          if (v.k === 'pausa') {
            x.pausa = !!v.v;
            evento('schermo', x);
          }
          if (v.k === 'togli-commento' || v.k === 'pulisci') evento('schermo-segno-in', { s: x.s, ...v });
        } catch {}
      };
      pc.ontrack = e => {
        if (e.track.kind === 'video') {
          x.stream = e.streams[0] || new MediaStream([e.track]);
          evento('schermo', x);
        }
      };
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          x.stato = 'in onda';
          x.tentativi = 0;
          evento('schermo', x);
        }
        if ((st === 'failed' || st === 'disconnected') && x.stato !== 'finito' && x.pc === pc) {
          setTimeout(
            () => {
              if (x.pc !== pc || x.stato === 'finito' || !['failed', 'disconnected'].includes(pc.connectionState)) return;
              // collegamento caduto: se ne chiede uno nuovo (fino a 4 volte), chi guarda resta nella stessa finestra
              if (x.tentativi++ < 4 && inviti.has(tid)) {
                x.stato = 'riconnetto';
                evento('schermo', x);
                const i = inviti.get(tid);
                i.usato = true;
                guardaSchermo(tid).catch(() => {});
              } else chiudiCollegamento(x, 'perso');
            },
            st === 'disconnected' ? 3000 : 0,
          );
        }
      };
      await pc.setRemoteDescription({ type: 'offer', sdp: inv.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await raccogli(pc);
      await mandaA(inv.da, { k: 'risposta', s: inv.s, sdp: pc.localDescription.sdp });
    } catch (e) {
      x.errore = e.message;
      chiudiCollegamento(x, 'errore');
      throw e;
    }
    return x;
  }
  // «Chiedimi lo schermo»: si chiede a un collega di mostrare il suo; la sua offerta, quando arriva, si accetta da sola
  async function chiediSchermo(d, opz = {}) {
    chiestoA.set(d, Date.now());
    await mandaA(d, { k: 'schermo-richiesta', g: gruppo(opz.g, d), nome: await mioNome() });
  }
  function rispostaRichiesta(da, si) {
    const r = richiesteSchermo.get(da);
    richiesteSchermo.delete(da);
    evento('schermo-richiesta', { da, chiusa: true });
    if (!si && r) mandaA(da, { k: 'schermo-fine', tid: 'richiesta' }).catch(() => {});
    return r;
  }
  const segnoSchermo = (s, v) => segnoA(schermi.get(s), v);
  // chi guarda chiude la finestra: il collega può continuare a mostrare lo schermo, e da «Guarda» si rientra quando si vuole
  function smettiDiGuardare(s) {
    const x = schermi.get(s);
    if (!x) return;
    const inv = inviti.get(x.tid);
    if (inv) {
      inv.usato = true;
      inv.sdp = null;
    }
    chiudiCollegamento(x, 'chiuso');
    evento('schermo-invito', inv ? { ...inv, silenzioso: true } : { tid: x.tid, scaduto: true });
  }

  async function manda(d, files, opz = {}) {
    files = [...files].filter(f => f && f.size != null);
    const m = membri.find(x => x.d === d);
    if (!m || !files.length) throw new Error('Computer o file mancanti');
    await storia();
    // ogni invio è anche un messaggio della conversazione (da «Manda a…», dalla coda o dalla chat)
    const mid = opz.id || idSess();
    if (!STORIA.some(x => x.id === mid))
      registra({
        id: mid,
        g: chiave(opz.g, d),
        dir: 'out',
        da: ID.d,
        t: oraNuova(),
        testo: opz.testo || '',
        files: files.map(f => ({ nome: f.name, size: f.size })),
        stati: { [d]: 'invio' },
      });
    const s = idSess(),
      sess = { s, d, nome: m.nome, dir: 'out', stato: 'chiamo', files: files.map(f => ({ nome: f.name, size: f.size })), t0: Date.now(), mid };
    sessioni.set(s, sess);
    evento('sessione', sess);
    const fine = (stato, msg) => {
      sess.stato = stato;
      if (msg) sess.errore = msg;
      segna(mid, d, stato);
      evento('sessione', sess);
      return sess;
    };
    let pc = null;
    try {
      pc = nuovoPc();
      const dc = canale(pc);
      await pc.setLocalDescription(await pc.createOffer());
      await raccogli(pc);
      const risposta = new Promise(r => attese.set(s, r));
      const msg = await cifra(
        {
          k: 'offerta',
          s,
          sdp: pc.localDescription.sdp,
          files: files.map(f => ({ n: f.name, size: f.size })),
          nome: await mioNome(),
          id: mid,
          g: gruppo(opz.g, d),
          gn: nomeGruppo(chiave(opz.g, d)) || undefined,
          testo: (opz.testo || '').slice(0, TESTO_MAX),
        },
        aadMsg(ID.d, d),
      );
      const r = await chiama('manda', { a: d, msg, sveglia: true }, msg);
      sess.push = r.push;
      fine('attesa');
      veloce = Date.now() + 25e3;
      lento = Date.now() + 130e3;
      prossimo();
      const ans = await Promise.race([
        risposta,
        new Promise(ok => {
          sess._stop = () => ok({ k: 'stop' });
          setTimeout(() => ok(null), 120e3);
        }),
      ]);
      attese.delete(s);
      veloce = lento = 0;
      prossimo();
      if (!ans || ans.k === 'stop') {
        pc.close();
        return fine(ans ? 'annullato' : 'nessuna risposta');
      }
      if (ans.k === 'no') {
        pc.close();
        return fine('rifiutato');
      }
      await pc.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
      const can = new Passa.Canale(pc, dc, {
        io: { nome: await mioNome() },
        altro: m.nome,
        fpMio: impronta(pc.localDescription.sdp),
        fpAltro: impronta(ans.sdp),
      });
      sess.can = can;
      fine('collego');
      const out = new Set();
      can.on((tp, x) => {
        if (tp === 'file' && x.dir === 'out') {
          out.add(x);
          if ([...out].length === files.length && [...out].every(y => ['consegnato', 'diverso', 'annullato', 'errore', 'interrotto'].includes(y.stato))) {
            fine([...out].every(y => y.stato === 'consegnato') ? 'consegnato' : 'errore', [...out].find(y => y.stato !== 'consegnato')?.stato);
            setTimeout(() => can.chiudi(), 800);
          }
        }
        if (tp === 'progresso' || tp === 'file') evento('progresso', sess);
        if (tp === 'chiuso' && !['consegnato', 'errore'].includes(sess.stato)) fine('interrotto');
      });
      can.invia(files);
      if (!(await aperto(can, 20000))) {
        can.chiudi();
        return fine('irraggiungibile', 'I due computer non si raggiungono');
      }
      fine('invio');
      return sess;
    } catch (e) {
      try {
        pc?.close();
      } catch {}
      return fine('errore', e.message);
    }
  }
  function annulla(s) {
    const x = sessioni.get(s);
    if (!x) return;
    if (x._stop) x._stop();
    if (x.can) x.can.chiudi();
  }

  /* ---------- chat dello studio: conversazioni con una persona, con un gruppo, con tutto lo studio ----------
     Ogni messaggio (testo, file o tutti e due) ha un id; la conversazione è l'insieme dei partecipanti («*» = tutto lo
     studio). Il testo viaggia come la posta della rete: cifrato con la chiave dello studio e firmato; chi lo riceve
     risponde «ok» (consegnato). Se l'altro computer è spento il messaggio aspetta nella coda, come i file. La storia
     resta su questo computer (al massimo 3000 messaggi), i file arrivati sono in Download o nella cartella scelta. */
  const TESTO_MAX = 8000;
  let STORIA = null,
    salvaT = 0;
  const MEM = new Map(),
    RICHIESTE = new Map();
  let NOMI = null; // nomi dei gruppi (uguali per tutti: viaggiano con i messaggi)
  async function storia() {
    if (!STORIA) STORIA = (await DB.get('chat')) || [];
    if (!NOMI) NOMI = (await DB.get('gruppi')) || {};
    return STORIA;
  }
  const nomeGruppo = g => (NOMI && NOMI[g]) || '';
  async function rinominaGruppo(g, nome) {
    await storia();
    nome = String(nome || '')
      .trim()
      .slice(0, 60);
    if (nome) NOMI[g] = nome;
    else delete NOMI[g];
    await DB.set('gruppi', NOMI);
    evento('chat', { g });
  }
  function nomeArrivato(g, gn) {
    gn = String(gn || '')
      .trim()
      .slice(0, 60);
    if (!gn || g === '*' || g.split(',').length < 3 || NOMI[g] === gn) return;
    NOMI[g] = gn;
    DB.set('gruppi', NOMI);
  }
  // la conversazione: «*» per tutto lo studio, altrimenti i partecipanti in ordine (sempre con me e con chi scrive)
  const gruppo = (g, altro) => (g === '*' ? '*' : [...new Set([...(Array.isArray(g) ? g : []), ID.d, altro].filter(Boolean))].sort());
  const chiave = (g, altro) => {
    const x = gruppo(g, altro);
    return x === '*' ? '*' : x.join(',');
  };
  function registra(x) {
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
  function segna(id, d, stato) {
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
  async function testoA(d, id, g, testo) {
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
    veloce = Date.now() + 20e3;
    prossimo();
    const r = await ok;
    attese.delete('ok:' + id + '|' + d);
    if (![...attese.keys()].some(k => k.startsWith('ok:'))) veloce = 0;
    prossimo(); // altre conferme attese: si continua a chiedere spesso
    segna(id, d, r ? 'consegnato' : 'in coda');
    return r ? 'consegnato' : 'in coda';
  }
  /* ---------- compiti: gli aggiornamenti viaggiano come i messaggi (cifrati, con conferma, in coda o nella cassetta) ---------- */
  async function giaVisto(id) {
    const L = (await DB.get('cpVisti')) || [];
    if (L.includes(id)) return true;
    L.push(id);
    await DB.set('cpVisti', L.slice(-800));
    return false;
  }
  // un compito arrivato con la pagina Compiti mai aperta: il modulo si carica e si mette in ascolto prima dell'evento
  function compitiPronti() {
    return carica('Compiti').then(
      ({ Compiti }) => Compiti.avvia(),
      e => console.warn('compiti', e),
    );
  }
  async function mandaCompito(d, cp, id = idSess()) {
    const m = membri.find(x => x.d === d);
    if (!m) return 'errore';
    if (statoDi(m) === 'acceso') {
      const ok = new Promise(r => {
        attese.set('ok:' + id + '|' + d, r);
        setTimeout(() => r(null), 20e3);
      });
      const msg = await cifra({ k: 'compito', id, cp, t: Date.now(), nome: await mioNome() }, aadMsg(ID.d, d));
      try {
        await chiama('manda', { a: d, msg, sveglia: true }, msg);
        veloce = Date.now() + 20e3;
        prossimo();
        const r = await ok;
        attese.delete('ok:' + id + '|' + d);
        if (r) return 'consegnato';
      } catch {
        attese.delete('ok:' + id + '|' + d);
      }
    }
    if (statoDi(m) === 'spento' && (await cassettaAttiva())) {
      try {
        await deposita(d, { id, cp });
        return 'in cassetta';
      } catch {}
    }
    await muta('codaCp', L => (L.some(x => x.id === id && x.d === d) ? L : [...L, { id, d, cp, t: Date.now() }]));
    return 'in coda';
  }
  let codaCpOra = false;
  async function codaCompiti() {
    if (codaCpOra) return;
    codaCpOra = true;
    try {
      const L = (await muta('codaCp', L => L.filter(x => Date.now() - x.t < 14 * 864e5 && membri.some(m => m.d === x.d)))).slice();
      for (const x of L) {
        const m = membri.find(y => y.d === x.d);
        if (!m || statoDi(m) === 'avviso') continue;
        if (statoDi(m) === 'spento' && !(await cassettaAttiva())) continue;
        await muta('codaCp', L => L.filter(y => !(y.id === x.id && y.d === x.d)));
        await mandaCompito(x.d, x.cp, x.id); // se non arriva, torna in coda da sé
      }
    } finally {
      codaCpOra = false;
    }
  }
  // scrivi a una o più persone (o a tutto lo studio): testo, file o tutti e due, un solo messaggio nella conversazione
  async function scrivi(dests, { testo = '', files = [] } = {}, tutti = false) {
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
              return await deposita(d, { id, g, testo, files });
            } catch (e) {
              console.warn('cassetta:', e.message);
            }
          return inCoda(d, files, { id, g, testo });
        }
        if (files.length) {
          const r = await manda(d, files, { id, g, testo });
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
  const oraNuova = () => (oraUltima = Math.max(Date.now(), oraUltima + 1));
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
  async function leggi(g) {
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
  function segnaVisto(id, d, t) {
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
  async function codaVisti() {
    if (vistiOra || !ID) return;
    vistiOra = true;
    try {
      const L = await muta('visti', L => (L || []).filter(x => Date.now() - x.t < 7 * 864e5 && membri.some(m => m.d === x.d)));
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
  function pillola() {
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
  async function accettaRichiesta(id) {
    const q = RICHIESTE.get(id);
    if (!q) return;
    RICHIESTE.delete(id);
    registra({ id, stato: 'ricevo' });
    await accetta(q.m, q.da, q.nome);
  }
  async function rifiutaRichiesta(id) {
    const q = RICHIESTE.get(id);
    if (!q) return;
    RICHIESTE.delete(id);
    await rifiuta(q.m, q.da);
  }
  async function riprova(id) {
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

  /* ---------- cassetta dello studio: per chi ha file360 chiuso ----------
     Se il sito ha lo spazio (Vercel Blob), un messaggio o un file per un computer spento non aspetta sul computer di
     chi manda: va nella cassetta, cifrato con la chiave dello studio e firmato, e chi manda può spegnere. Il computer
     che lo riceve, appena apre una qualsiasi pagina di file360, lo ritira da solo (file in Download o nella cartella
     scelta), lo cancella dalla cassetta e manda la ricevuta («consegnato»). Dura al massimo 7 giorni; sopra i 40 MB
     resta la coda sul computer di chi manda. */
  const apiC = () => window.FILE360_CASSETTA_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api/cassetta/' : null);
  const MAX_C = 40e6,
    PEZZO_C = 3.5 * 1024 * 1024;
  let cassettaSi = null,
    cassettaT = 0,
    ritiroOra = false,
    ultimoRitiro = 0;
  async function cassettaAttiva() {
    if (!apiC() || !ST) return false;
    if (cassettaSi != null && Date.now() - cassettaT < 10 * 60e3) return cassettaSi;
    try {
      const r = await fetch(apiC() + '?op=stato', { cache: 'no-store' });
      cassettaSi = r.ok && (await r.json()).attivo === true;
    } catch {
      cassettaSi = false;
    }
    cassettaT = Date.now();
    return cassettaSi;
  }
  const unisciB = parti => {
    const o = new Uint8Array(parti.reduce((n, x) => n + x.length, 0));
    let i = 0;
    for (const x of parti) {
      o.set(x, i);
      i += x.length;
    }
    return o;
  };
  async function cifraB(u8, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return unisciB([iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, ST.key, u8))]);
  }
  async function decifraB(u8, aad) {
    return new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12), additionalData: enc.encode(aad) }, ST.key, u8.subarray(12)));
  }
  async function firmaCon(testo) {
    return b64u(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, ID.kp.privateKey, enc.encode(testo))));
  }
  async function firmaOk(pk, testo, sig) {
    try {
      const k = await S.importKey('raw', unb64u(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(sig), enc.encode(testo));
    } catch {
      return false;
    }
  }
  const qC = o => new URLSearchParams({ g: ST.g, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) });
  async function postC(o, corpo) {
    for (let tent = 0; ; tent++) {
      try {
        const r = await fetch(apiC() + '?' + qC(o), { method: 'POST', body: corpo, headers: { 'content-type': 'application/octet-stream' } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(j.errore || 'cassetta ' + r.status), { stato: r.status });
        return j;
      } catch (e) {
        if (tent >= 2 || (e.stato && e.stato < 500)) throw e;
        await new Promise(r => setTimeout(r, 700 * (tent + 1)));
      }
    }
  }
  async function deposita(d, { id, g = null, testo = '', files = [], ricevuta = null, cp = null }) {
    files = [...files].filter(f => f && f.size != null);
    const size = files.reduce((a, f) => a + f.size, 0);
    if (size > MAX_C) throw Object.assign(new Error('troppo grande per la cassetta'), { stato: 413 });
    const descr = [];
    let n = 0;
    for (const f of files) {
      const b = new Uint8Array(await f.arrayBuffer()),
        parti = [];
      for (let i = 0; i < b.length || (i === 0 && !b.length); i += PEZZO_C) {
        await postC({ op: 'parte', a: d, id, n }, await cifraB(b.subarray(i, i + PEZZO_C), `cassetta|${ST.g}|${d}|${id}|${n}`));
        parti.push(n++);
        if (!b.length) break;
      }
      descr.push({ n: f.name, size: f.size, tipo: f.type || '', parti });
    }
    const r = b64u(crypto.getRandomValues(new Uint8Array(24))),
      h = hex(await sha(r));
    const c = await cifra(
      {
        k: 'cassetta',
        id,
        g: ricevuta ? undefined : gruppo(g, d),
        gn: ricevuta ? undefined : nomeGruppo(chiave(g, d)) || undefined,
        testo: String(testo || '').slice(0, TESTO_MAX),
        files: descr,
        nome: await mioNome(),
        t: Date.now(),
        r,
        ricevuta: ricevuta || undefined,
        cp: cp || undefined,
      },
      `cassetta|${ST.g}|${ID.d}|${d}|${id}`,
    );
    const s = await firmaCon(`file360-cassetta|${ST.g}|${ID.d}|${d}|${id}|${hex(await sha(c))}`);
    await postC({ op: 'chiudi', a: d, da: ID.d, id, parti: n, size, h }, enc.encode(JSON.stringify({ c, s, pk: ID.pk })));
    if (!ricevuta && !cp) segna(id, d, 'in cassetta');
  }
  // ritiro: all'avvio, quando la pagina torna visibile dopo un po', e ogni ora (una sola lettura semplice ogni volta)
  async function ritira() {
    if (ritiroOra || !ST || !attivo || !(await cassettaAttiva())) return;
    ritiroOra = true;
    ultimoRitiro = Date.now();
    try {
      await storia();
      const r = await fetch(apiC() + '?' + qC({ op: 'elenco', a: ID.d }), { cache: 'no-store' });
      if (!r.ok) return;
      for (const v of (await r.json()).consegne || []) {
        try {
          await apriConsegna(v);
        } catch (e) {
          console.warn('cassetta:', e?.message);
        }
      }
    } catch {
    } finally {
      ritiroOra = false;
    }
  }
  async function apriConsegna(v) {
    const mitt = membri.find(m => m.d === v.da);
    if (!mitt?.pk || b64u(await sha(unb64u(mitt.pk))).slice(0, 22) !== v.da) return; // solo da computer dello studio
    const busta = JSON.parse(dec.decode(unb64u(v.m)));
    if (!(await firmaOk(mitt.pk, `file360-cassetta|${ST.g}|${v.da}|${ID.d}|${v.id}|${hex(await sha(busta.c))}`, busta.s))) return;
    const m0 = await decifra(busta.c, `cassetta|${ST.g}|${v.da}|${ID.d}|${v.id}`);
    if (!m0 || m0.k !== 'cassetta' || m0.id !== v.id) return;
    const m = normale(m0);
    const via = () => fetch(apiC() + '?' + qC({ op: 'ritira', a: ID.d, id: v.id, r: m.r }), { method: 'POST' });
    if (m.ricevuta) {
      segna(String(m.ricevuta).slice(0, 24), v.da, 'consegnato');
      await via();
      return;
    }
    if (m.cp) {
      if (!(await giaVisto(m.id))) {
        await compitiPronti();
        evento('compito', { cp: m.cp, da: v.da, nome: mitt.nome || m.nome });
      }
      await via();
      return;
    }
    const g = chiave(m.g, v.da);
    nomeArrivato(g, m.gn);
    if (!STORIA.some(x => x.id === m.id)) {
      const files = [];
      for (const f of m.files || []) {
        const parti = [];
        for (const n of f.parti) {
          const b = await fetch(apiC() + '?' + qC({ op: 'pezzo', a: ID.d, id: v.id, n }), { cache: 'no-store' });
          if (!b.ok) throw new Error('pezzo mancante');
          parti.push(await decifraB(new Uint8Array(await b.arrayBuffer()), `cassetta|${ST.g}|${ID.d}|${v.id}|${n}`));
        }
        files.push(new File(parti, String(f.n).slice(0, 200), { type: f.tipo || '' }));
      }
      const nome = mitt.nome || m.nome || 'Un collega';
      registra({
        id: m.id,
        g,
        dir: 'in',
        da: v.da,
        nome,
        t: Math.min(Date.now(), +m.t || Date.now()),
        testo: String(m.testo || '').slice(0, TESTO_MAX),
        files: files.map(f => ({ nome: f.name, size: f.size, stato: 'arrivato' })),
        stato: files.length ? 'arrivato' : undefined,
        letto: false,
        cassetta: true,
      });
      for (const f of files) {
        const x = { nome: f.name, size: f.size, tipo: f.type, file: f, stato: 'arrivato' };
        MEM.set(m.id + '|' + f.name, x);
        arrivati.unshift({ x, da: nome, t: Date.now() });
        await tieni(m.id, x);
        await salva(x, nome);
        evento('arrivo', x);
      }
      evento('messaggio', { id: m.id, da: v.da, nome, testo: m.testo, g });
      avvisa(nome, m.testo || (files.length === 1 ? '📎 ' + files[0].name : files.length ? `📎 ${files.length} file` : ''), g);
    }
    await via();
    // la ricevuta: subito se chi ha mandato è acceso, altrimenti nella sua cassetta
    if (statoDi(mitt) !== 'spento') {
      const ok = await cifra({ k: 'ok', id: m.id }, aadMsg(ID.d, v.da));
      chiama('manda', { a: v.da, msg: ok }, ok).catch(() => {});
    } else deposita(v.da, { id: idSess(), ricevuta: m.id }).catch(() => {});
  }
  /* ---------- avvisi dei messaggi, in qualunque schermata ----------
     Un riquadro in alto a destra per ogni conversazione con messaggi nuovi: chi scrive, il testo, «Rispondi» (si scrive
     lì, senza cambiare pagina) e «Apri la chat». Resta finché non lo chiudi o leggi i messaggi. Un suono breve (si spegne
     nelle impostazioni) e, con file360 in un'altra scheda, l'avviso del computer. Nessun avviso solo se stai già guardando
     quella conversazione. */
  let suonoCtx = null;
  function suono() {
    if (IMP.suono === false) return;
    try {
      suonoCtx ||= new (window.AudioContext || window.webkitAudioContext)();
      const t = suonoCtx.currentTime,
        g = suonoCtx.createGain();
      g.connect(suonoCtx.destination);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      for (const [f, d] of [
        [880, 0],
        [1320, 0.11],
      ]) {
        const o = suonoCtx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        o.connect(g);
        o.start(t + d);
        o.stop(t + d + 0.3);
      }
    } catch {}
  }
  async function avvisoSistema(nome, testo, g) {
    const titolo = g === '*' ? `${nome} · Tutto lo studio` : nomeGruppo(g) ? `${nome} · ${nomeGruppo(g)}` : nome;
    const opz = {
      body: String(testo || '').slice(0, 180),
      tag: 'f360-msg-' + g,
      renotify: true,
      requireInteraction: true,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { g, url: '/passa-file/' },
    };
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.showNotification(titolo, opz);
        return;
      }
    } catch {}
    try {
      const n = new Notification(titolo, opz);
      n.onclick = () => {
        window.focus();
        Rete.apriConv = g;
        if (typeof nav === 'function') nav('passa');
        n.close();
      };
    } catch {}
  }
  // letta la conversazione, il suo avviso del sistema sparisce (non resta lì inutilmente)
  async function togliAvvisoSistema(g) {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      for (const n of (await reg?.getNotifications({ tag: 'f360-msg-' + g })) || []) n.close();
    } catch {}
  }
  async function chiediAvvisi() {
    if (!('Notification' in window)) return 'non disponibile';
    if (Notification.permission === 'default')
      try {
        await Notification.requestPermission();
      } catch {}
    return Notification.permission;
  }
  const avvisiMsg = new Map(); // g → riquadro
  function avvisa(nome, testo, g) {
    setTimeout(pillola, 300);
    const guardo = Rete.convAperta === g && document.visibilityState === 'visible' && document.querySelector('.ch.aperta, .ch');
    if (guardo) return;
    suono();
    // sul computer: basta una scheda di file360 aperta in Chrome, anche dietro altri siti o programmi. L'avviso del sistema
    // resta finché non lo chiudi; cliccandolo si apre la conversazione.
    if ((document.visibilityState !== 'visible' || !document.hasFocus()) && 'Notification' in window && Notification.permission === 'granted')
      avvisoSistema(nome, testo, g);
    if (typeof document === 'undefined' || typeof h !== 'function') return;
    let box = document.getElementById('ch-avvisi');
    if (!box) {
      box = h('div', { id: 'ch-avvisi', class: 'ch-avvisi', 'aria-live': 'polite' });
      document.body.append(box);
    }
    let r = avvisiMsg.get(g);
    const apri = () => {
      chiudi();
      Rete.apriConv = g;
      if (typeof nav === 'function') nav('passa');
    };
    const chiudi = () => {
      r?.el.remove();
      avvisiMsg.delete(g);
    };
    if (!r) {
      const corpo = h('div', { class: 'ch-av-c' }),
        campo = h('input', { class: 'input', maxlength: TESTO_MAX, placeholder: 'Scrivi la risposta e premi Invio', 'aria-label': 'Risposta a ' + nome });
      const risposta = h(
        'div',
        { class: 'ch-av-r', hidden: true },
        campo,
        h('button', { type: 'button', class: 'btn sm primary', 'aria-label': 'Invia la risposta', onclick: () => manda() }, ic('send', 14)),
      );
      const manda = async () => {
        const t = campo.value.trim();
        if (!t) return;
        campo.disabled = true;
        try {
          await scrivi(g === '*' ? '*' : g.split(',').filter(d => d !== ID.d), { testo: t }, g === '*');
          await leggi(g);
          toast('Risposta mandata a ' + nome);
          chiudi();
        } catch (e) {
          campo.disabled = false;
          toast(e.message, 'error');
        }
      };
      campo.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          manda();
        }
        if (e.key === 'Escape') {
          risposta.hidden = true;
        }
      });
      const el = h(
        'div',
        { class: 'ch-av', role: 'status' },
        h(
          'div',
          { class: 'ch-av-h' },
          h('b', {}),
          iconBtn('x', "Chiudi l'avviso", () => chiudi()),
        ),
        corpo,
        h(
          'div',
          { class: 'ch-av-az' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm primary',
              onclick: () => {
                risposta.hidden = false;
                campo.focus();
              },
            },
            ic('send', 14),
            'Rispondi',
          ),
          h('button', { type: 'button', class: 'btn sm', onclick: apri }, 'Apri la chat'),
        ),
        risposta,
        'Notification' in window && Notification.permission === 'default'
          ? h(
              'button',
              {
                type: 'button',
                class: 'linkish small ch-av-perm',
                onclick: async e => {
                  e.target.remove();
                  try {
                    await Notification.requestPermission();
                  } catch {}
                },
              },
              "Avvisami anche quando file360 è in un'altra scheda",
            )
          : null,
      );
      r = { el, corpo, testi: [] };
      avvisiMsg.set(g, r);
      box.prepend(el);
      while (box.children.length > 3) {
        const ult = box.lastElementChild;
        for (const [k, v] of avvisiMsg) if (v.el === ult) avvisiMsg.delete(k);
        ult.remove();
      }
    }
    r.testi.push(
      String(testo || '')
        .replace(/\s+/g, ' ')
        .slice(0, 140),
    );
    r.testi = r.testi.slice(-3);
    r.el.querySelector('.ch-av-h b').textContent = g === '*' ? `${nome} · Tutto lo studio` : nomeGruppo(g) ? `${nome} · ${nomeGruppo(g)}` : nome;
    r.corpo.replaceChildren(...r.testi.map(t => h('p', {}, t)));
    r.el.classList.remove('nuovo');
    void r.el.offsetWidth;
    r.el.classList.add('nuovo');
  }
  // letti i messaggi di una conversazione (aprendola), il suo avviso sparisce
  const togliAvviso = g => {
    avvisiMsg.get(g)?.el.remove();
    avvisiMsg.delete(g);
    togliAvvisoSistema(g);
  };

  /* ---------- coda: file per un computer spento, partono quando torna ---------- */
  // le code (messaggi e compiti per chi non risponde) si cambiano solo così: leggi, cambia, scrivi in un passo unico, uno
  // alla volta. Prima un messaggio messo in coda mentre la coda si svuotava poteva essere cancellato dalla copia vecchia.
  let codaP = Promise.resolve();
  const muta = (k, f) =>
    (codaP = codaP
      .catch(() => {})
      .then(async () => {
        const L = f((await DB.get(k)) || []);
        await DB.set(k, L);
        return L;
      }));
  async function inCoda(d, files, opz = {}) {
    const x = { id: idSess(), d, files: [...(files || [])], t: Date.now(), mid: opz.id || null, g: opz.g || null, testo: opz.testo || '' };
    await muta('coda', L => (x.mid && L.some(y => y.mid === x.mid && y.d === d) ? L : [...L, x]));
    if (opz.id) segna(opz.id, d, 'in coda');
    evento('coda');
  }
  let inCodaOra = false;
  async function coda() {
    if (inCodaOra) return;
    inCodaOra = true;
    try {
      const vivo = x => Date.now() - x.t < 48 * 3600e3 && membri.some(m => m.d === x.d);
      const L = (await muta('coda', L => L.filter(vivo))).slice();
      const togli = x => muta('coda', L => L.filter(y => y.id !== x.id));
      // i messaggi di solo testo per chi è di nuovo acceso partono a gruppi (l'ordine lo rimette chi riceve, con l'ora di
      // chi ha scritto): 50 messaggi rimasti in coda arrivano in pochi secondi invece che uno ogni due
      const acceso = x => {
        const m = membri.find(y => y.d === x.d);
        return m && statoDi(m) === 'acceso';
      };
      const testi = L.filter(x => !x.files?.length && x.mid && acceso(x));
      for (let i = 0; i < testi.length; i += 8)
        await Promise.all(
          testi.slice(i, i + 8).map(async x => {
            await togli(x);
            const st = await testoA(x.d, x.mid, x.g, x.testo);
            if (st !== 'consegnato') {
              await muta('coda', L => (L.some(y => y.id === x.id) ? L : [...L, x]));
              segna(x.mid, x.d, 'in coda');
            }
          }),
        );
      if (testi.length) evento('coda');
      for (const x of L) {
        if (testi.includes(x)) continue;
        const m = membri.find(y => y.d === x.d);
        if (
          m &&
          statoDi(m) === 'spento' &&
          x.mid &&
          Date.now() - x.t > 60e3 &&
          (x.files || []).reduce((a, f) => a + f.size, 0) <= MAX_C &&
          (await cassettaAttiva())
        ) {
          try {
            await deposita(x.d, { id: x.mid, g: x.g, testo: x.testo, files: x.files });
            await togli(x);
            evento('coda');
            continue;
          } catch {}
        }
        if (!m || statoDi(m) !== 'acceso' || [...sessioni.values()].some(z => z.d === x.d && ['chiamo', 'attesa', 'collego', 'invio'].includes(z.stato)))
          continue;
        await togli(x);
        evento('coda');
        const r = x.files?.length
          ? await manda(x.d, x.files, { id: x.mid || undefined, g: x.g, testo: x.testo })
          : { stato: await testoA(x.d, x.mid, x.g, x.testo) };
        if (!['consegnato', 'invio', 'rifiutato'].includes(r.stato)) {
          await muta('coda', L => (L.some(y => y.id === x.id) ? L : [...L, x]));
          if (x.mid) segna(x.mid, x.d, 'in coda');
        }
      }
      evento('coda');
    } finally {
      inCodaOra = false;
    }
  }

  /* ---------- dove finiscono i file arrivati ----------
     Un file arrivato resta nella chat, conservato in file360 su questo computer (anche dopo aver chiuso il browser):
     si salva nella cartella Download solo con «Scarica». «Salva da solo i file arrivati» (impostazioni) torna al
     comportamento di una cartella condivisa. I file conservati occupano al massimo 2 GB: oltre, si tolgono i più vecchi. */
  const MAX_TENUTI = 2e9;
  async function tieni(id, x) {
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
  async function salva(x, da) {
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
    evento('membri', membri);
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
  return {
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
    ciaoOra,
    attivaAvvisi,
    togliAvvisi,
    scegliCartella,
    cartella,
    leggiCodice,
    nuovoCodice,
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
})();
