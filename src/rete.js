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
const Rete = (() => {
  const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  const b64u = u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); s += '==='.slice((s.length + 3) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
  const sha = async x => new Uint8Array(await S.digest('SHA-256', typeof x === 'string' ? enc.encode(x) : x));
  const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
  const DB = (() => {
    let p = null;
    const db = () => p || (p = new Promise((ok, ko) => { const r = indexedDB.open('file360-rete', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }));
    const op = async (m, f) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction('kv', m); const q = f(t.objectStore('kv')); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error); }); };
    return { get: k => op('readonly', s => s.get(k)).catch(() => null), set: (k, v) => op('readwrite', s => s.put(v, k)), del: k => op('readwrite', s => s.delete(k)) };
  })();

  /* ---------- il codice dello studio ---------- */
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const pulisci = t => String(t || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V').replace(/[^0-9A-Z]/g, '');
  const formatta = s => s.match(/.{4}/g).join('-');
  const carControllo = async s15 => B32[(await sha('file360-studio|' + s15))[0] % 32];
  async function nuovoCodice() { const s = [...crypto.getRandomValues(new Uint8Array(15))].map(x => B32[x % 32]).join(''); return formatta(s + await carControllo(s)); }
  // 15 caratteri casuali (75 bit) + 1 di controllo: un errore di battitura non porta in uno studio vuoto
  async function leggiCodice(t) { const s = pulisci(t); if (s.length !== 16 || [...s].some(c => !B32.includes(c))) return null; return (await carControllo(s.slice(0, 15))) === s[15] ? formatta(s) : null; }
  async function deriva(codice) {
    const ikm = await S.importKey('raw', enc.encode(pulisci(codice).slice(0, 15)), 'HKDF', false, ['deriveBits', 'deriveKey']);
    const salt = enc.encode('file360-rete-v1');
    const g = b64u(new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('gruppo') }, ikm, 128)));
    const key = await S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('chiave') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return { g, key };
  }
  async function cifra(obj, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, ST.key, enc.encode(JSON.stringify(obj))));
    const u = new Uint8Array(12 + ct.length); u.set(iv); u.set(ct, 12); return b64u(u);
  }
  async function decifra(t, aad) { try { const u = unb64u(t); return JSON.parse(dec.decode(await S.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(aad) }, ST.key, u.subarray(12)))); } catch { return null; } }
  const aadMsg = (da, a) => `msg|${ST.g}|${da}|${a}`, aadCard = d => `card|${ST.g}|${d}`;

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
  const mioNome = async () => { try { return (await Passa.identita()).nome; } catch { return 'Computer'; } };
  const tipo = () => (typeof IS_TOUCH !== 'undefined' && IS_TOUCH && Math.min(screen.width, screen.height) < 820) ? 'telefono' : 'computer';

  /* ---------- stato ---------- */
  let ID = null, ST = null, IMP = { auto: true, salva: true }, offset = 0, vapid = '', push = null, servizio = null, errore = null, motivo = '';
  let membri = [], timer = 0, inCorso = false, attivo = false, veloce = 0, lento = 0, avviato = null, ultimoOk = 0;
  const ascolta = new Set(), attese = new Map(), sessioni = new Map(), arrivati = [];
  const evento = (t, x) => { for (const f of ascolta) try { f(t, x); } catch (e) { console.warn(e); } };
  const api = () => window.FILE360_RETE_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api/rete/' : null);   // con la barra finale: è l'indirizzo canonico su Vercel (trailingSlash)
  const adesso = () => Date.now() + offset;

  /* ---------- Ponte: appuntamento gratuito su servizi MQTT pubblici, senza database ----------
     Se il sito non ha un servizio di appuntamento attivo (su Vercel senza database), i computer si incontrano su due
     servizi pubblici di messaggistica (MQTT su WebSocket cifrato), usati insieme: se uno non risponde basta l'altro.
     Passano solo messaggi già cifrati con la chiave dello studio e firmati dal computer; l'argomento è un'impronta
     del gruppo, da cui non si risale al codice. I FILE NON PASSANO DI QUI: vanno diretti da computer a computer.
     Senza database non ci sono gli avvisi a file360 chiuso: i file partono quando file360 è aperto su tutti e due. */
  // tre servizi pubblici, usati insieme; uno risponde sulla porta 443, che passa anche dalle reti d'ufficio più chiuse
  const PONTI = (window.FILE360_RETE_PONTI || ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' }])
    .map(x => typeof x === 'string' ? { url: x } : x);
  const Ponte = (() => {
    const pres = new Map(), casella = [], visti = new Set();
    // la posta su questi servizi arriva all'istante: si legge subito invece di aspettare il prossimo giro
    let tSubito = 0; const subito = () => { clearTimeout(tSubito); tSubito = setTimeout(() => ciaoOra(), 60); };
    let conn = [], base = '', pronto = null;
    const txt = s => enc.encode(s);
    const lung = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
    const str = s => { const u = txt(s); return [u.length >> 8, u.length & 255, ...u]; };
    const pacchetto = (tipo, corpo) => new Uint8Array([tipo, ...lung(corpo.length), ...corpo]);
    const pubblica = (topic, payload, retain) => { const p = txt(payload); return pacchetto(0x30 | (retain ? 1 : 0), [...str(topic), ...p]); };
    // un collegamento a un servizio: CONNECT, SUBSCRIBE, PINGREQ; i messaggi in arrivo vanno a «arriva»
    function collega({ url, user, pass }, argomenti, arriva) {
      return new Promise(ok => {
        let ws, buf = new Uint8Array(0), vivo = null, fatto = false;
        const fine = v => { if (!fatto) { fatto = true; ok(v); } };
        try { ws = new WebSocket(url, 'mqtt'); } catch { return fine(null); }
        ws.binaryType = 'arraybuffer';
        const c = { ws, invia: u => { try { if (ws.readyState === 1) ws.send(u); } catch { } }, chiudi: () => { clearInterval(vivo); try { ws.close(); } catch { } } };
        ws.onopen = () => {
          const id = 'f360-' + b64u(crypto.getRandomValues(new Uint8Array(9)));
          const flag = 2 | (user ? 0x80 : 0) | (pass ? 0x40 : 0);
          c.invia(pacchetto(0x10, [...str('MQTT'), 4, flag, 0, 60, ...str(id), ...(user ? str(user) : []), ...(pass ? str(pass) : [])]));
        };
        ws.onmessage = e => {
          const d = new Uint8Array(e.data), n = new Uint8Array(buf.length + d.length); n.set(buf); n.set(d, buf.length); buf = n;
          for (;;) {
            if (buf.length < 2) break;
            let i = 1, len = 0, mul = 1, b; do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
            if (buf.length < i + len) break;
            const t = buf[0], corpo = buf.subarray(i, i + len); buf = buf.slice(i + len);
            if ((t >> 4) === 2) {   // CONNACK
              if (corpo[1] !== 0) { c.chiudi(); return fine(null); }
              c.invia(pacchetto(0x82, [0, 1, ...argomenti.flatMap(a => [...str(a), 0])]));
              vivo = setInterval(() => c.invia(new Uint8Array([0xC0, 0])), 45000);
            } else if ((t >> 4) === 9) fine(c);   // SUBACK: pronto
            else if ((t >> 4) === 3) {   // PUBLISH
              const tl = (corpo[0] << 8) | corpo[1], topic = dec.decode(corpo.subarray(2, 2 + tl)); let k = 2 + tl;
              if ((t >> 1) & 3) k += 2;
              arriva(topic, dec.decode(corpo.subarray(k)), !!(t & 1));
            }
          }
        };
        ws.onerror = () => fine(null);
        ws.onclose = () => { clearInterval(vivo); conn = conn.filter(x => x !== c); fine(null); };
        setTimeout(() => { if (!fatto) { c.chiudi(); fine(null); } }, 8000);
      });
    }
    async function verifica(pk, testo, sig) {
      try { const k = await S.importKey('raw', unb64u(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); return await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(sig), enc.encode(testo)); } catch { return false; }
    }
    const testoFirma = (op, g, d, ts, a, dati) => sha(dati).then(h => `file360-rete|${op}|${g}|${d}|${ts}|${a || ''}|${hex(h)}`);
    async function arriva(topic, testo, ritenuto) {
      if (!topic.startsWith(base + '/')) return;
      const [tipo, chi] = topic.slice(base.length + 1).split('/');
      if (tipo === 'm') {
        if (!testo) { pres.delete(chi); return; }   // uscito dallo studio
        let m; try { m = JSON.parse(testo); } catch { return; }
        if (!m || m.d !== chi || b64u(await sha(unb64u(m.pk))).slice(0, 22) !== chi) return;
        if (!(await verifica(m.pk, await testoFirma('ciao', ST.g, chi, m.ts, '', m.card + '|'), m.sig))) return;
        const prima = pres.get(chi);
        if (prima && prima.ts >= m.ts) return;
        if (!prima && chi !== ID.d) subito();   // un computer nuovo nello studio: si aggiorna l'elenco subito
        // l'ora vista è quella di arrivo (i computer non devono avere l'orologio uguale); per i messaggi conservati, la loro
        pres.set(chi, { d: chi, pk: m.pk, card: m.card, vis: !!m.vis, push: false, seen: ritenuto ? Math.min(m.ts, Date.now()) : Date.now(), ts: m.ts });
      } else if (tipo === 'p' && chi === ID.d) {
        let p; try { p = JSON.parse(testo); } catch { return; }
        if (!p || !p.id || visti.has(p.id)) return; visti.add(p.id); if (visti.size > 2000) visti.clear();
        const mitt = pres.get(p.da); if (!mitt) return;   // solo da computer dello studio, con la loro firma
        if (!(await verifica(mitt.pk, await testoFirma('manda', ST.g, p.da, p.ts, ID.d, p.msg), p.sig))) return;
        casella.push({ id: p.id, da: p.da, msg: p.msg, t: Date.now() });
        subito();
      }
    }
    async function apri() {
      if (conn.length) return true;
      return pronto ||= (async () => {
        base = 'f360r/' + hex(await sha('file360-rete-ponte|' + ST.g)).slice(0, 40);
        // si parte con il primo servizio che risponde; gli altri si aggiungono appena pronti (se uno è giù non si aspetta)
        const ok = await new Promise(fine => {
          let resti = PONTI.length;
          for (const u of PONTI) collega(u, [base + '/m/+', base + '/p/' + ID.d], arriva).then(c => {
            if (c) { conn.push(c); fine(true); }
            if (--resti === 0) fine(conn.length > 0);
          });
        });
        pronto = null;
        return ok;
      })();
    }
    const manda = (topic, payload, retain) => { const u = pubblica(topic, payload, retain); conn.forEach(c => c.invia(u)); };
    async function richiesta(c) {
      if (!(await apri())) throw Object.assign(new Error('I servizi di appuntamento non rispondono: controlla la connessione a internet'), { stato: 503 });
      if (c.op === 'ciao') {
        const io = { d: c.d, pk: c.pk, card: c.card, vis: !!c.vis, ts: c.ts, sig: c.sig };
        manda(`${base}/m/${c.d}`, JSON.stringify(io), true);
        pres.set(c.d, { ...io, push: false, seen: Date.now() });
        const ora = Date.now(), limite = 180 * 864e5;
        const membri = [...pres.values()].filter(m => ora - m.seen < limite).map(({ d, pk, card, seen, vis, push }) => ({ d, pk, card, seen, vis, push }));
        return { ora, membri, posta: casella.splice(0) };
      }
      if (c.op === 'manda') {
        if (!pres.has(c.a)) throw Object.assign(new Error('il computer non fa più parte dello studio'), { stato: 404 });
        const id = Date.now().toString(36) + '-' + b64u(crypto.getRandomValues(new Uint8Array(6)));
        manda(`${base}/p/${c.a}`, JSON.stringify({ id, da: c.d, msg: c.msg, ts: c.ts, sig: c.sig }), false);
        return { ok: true, id, push: 'no' };
      }
      if (c.op === 'esci') { const chi = c.a || c.d; manda(`${base}/m/${chi}`, '', true); pres.delete(chi); return { ok: true }; }
      throw new Error('operazione sconosciuta');
    }
    const chiudi = () => { conn.forEach(c => c.chiudi()); conn = []; pres.clear(); casella.length = 0; };
    return { richiesta, chiudi, apri, get attivo() { return conn.length > 0; } };
  })();
  let modo = 'servizio';   // 'servizio' (sul sito) oppure 'ponte' (servizi pubblici, senza database)

  async function sonda() {
    try {
      const r = await fetch(api(), { cache: 'no-store' }); const j = await r.json();
      motivo = j.errore || '';
      if (!r.ok || j.servizio !== 'file360-rete') throw new Error();
      if (j.ora) offset = j.ora - Date.now(); vapid = j.vapid || ''; servizio = true; modo = 'servizio'; return true;
    } catch {
      // nessun servizio sul sito: si usa il ponte gratuito (serve solo internet). Prima di entrare nello studio basta
      // sapere che c'è; il collegamento vero si apre entrando.
      if (PONTI.length && 'WebSocket' in window) {
        if (!ST || !ID) { modo = 'ponte'; servizio = true; motivo = ''; return true; }
        if (await Ponte.apri()) { modo = 'ponte'; servizio = true; motivo = ''; offset = 0; vapid = ''; return true; }
        motivo = 'I servizi di appuntamento non rispondono: controlla la connessione a internet e riprova.';
      }
      servizio = false; return false;
    }
  }
  async function chiama(op, extra = {}, dati = '') {
    const ts = Math.round(adesso());
    const testo = `file360-rete|${op}|${ST.g}|${ID.d}|${ts}|${extra.a || ''}|${hex(await sha(dati))}`;
    const sig = b64u(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, ID.kp.privateKey, enc.encode(testo))));
    if (modo === 'ponte') return Ponte.richiesta({ op, g: ST.g, d: ID.d, ts, ...extra, sig });
    const r = await fetch(api(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, g: ST.g, d: ID.d, ts, ...extra, sig }), cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.errore || 'Il servizio della rete non risponde (' + r.status + ')'), { stato: r.status });
    return j;
  }

  /* ---------- presenza, elenco e posta: una chiamata ---------- */
  // quanto può passare tra due «ciao» di un computer acceso (dipende da come lavora lui: in primo piano, con le notifiche)
  const passo = (conPush, visibile) => (conPush ? (visibile ? 30 : 90) : (visibile ? 6 : 20)) * 1000;
  const statoDi = m => m.io ? 'acceso' : adesso() - m.seen < passo(m.push, m.vis) * 2.5 + 5000 ? 'acceso' : m.push ? 'avviso' : 'spento';
  async function ciao() {
    if (!ST || inCorso) return; inCorso = true;
    try {
      const card = await cifra({ nome: await mioNome(), tipo: tipo(), v: 1 }, aadCard(ID.d));
      const r = await chiama('ciao', { pk: ID.pk, card, push: push || null, vis: document.visibilityState === 'visible' }, card + '|' + (push || ''));
      if (r.ora) offset = r.ora - Date.now();
      const L = [];
      for (const m of r.membri || []) { const c = await decifra(m.card, aadCard(m.d)); if (c) L.push({ d: m.d, nome: String(c.nome || 'Computer').slice(0, 40), tipo: c.tipo === 'telefono' ? 'telefono' : 'computer', seen: m.seen, vis: !!m.vis, push: !!m.push, io: m.d === ID.d }); }
      membri = L.sort((a, b) => a.nome.localeCompare(b.nome, 'it')); errore = null; ultimoOk = Date.now();
      for (const p of r.posta || []) { const m = await decifra(p.msg, aadMsg(p.da, ID.d)); if (m) posta(m, p.da, p.t).catch(e => console.warn(e)); }
      evento('membri', membri); coda();
    } catch (e) {
      errore = e.message;
      if (e.stato === 401) await sonda();   // ora del computer sbagliata: si riallinea all'ora del servizio
      evento('errore', e);
    } finally { inCorso = false; }
  }
  function prossimo() {
    clearTimeout(timer); if (!attivo) return;
    const now = Date.now(); let ms = passo(!!push, document.visibilityState === 'visible');
    if (veloce > now) ms = 1200; else if (lento > now) ms = Math.min(ms, 4000);
    if (errore) ms = Math.max(ms, 15000);
    timer = setTimeout(async () => { await ciao(); prossimo(); }, ms);
  }
  async function ciaoOra() { if (!attivo) return; clearTimeout(timer); await ciao(); prossimo(); }

  /* ---------- WebRTC tra i due computer ---------- */
  const nuovoPc = () => new RTCPeerConnection({ iceServers: [] });   // solo la rete dello studio: nessun server esterno
  const canale = pc => pc.createDataChannel('file360', { negotiated: true, id: 0, ordered: true });
  const raccogli = pc => new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const f = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', f); r(); } }; pc.addEventListener('icegatheringstatechange', f); setTimeout(r, 3000); });
  const impronta = sdp => ((String(sdp).match(/a=fingerprint:sha-256 ([0-9A-F:]+)/i) || [])[1] || '').toUpperCase();
  const idSess = () => b64u(crypto.getRandomValues(new Uint8Array(9)));
  const aperto = (can, ms) => new Promise(r => { if (can.aperto) return r(true); const off = can.on(t => { if (t === 'aperto') { off(); r(true); } if (t === 'chiuso') { off(); r(false); } }); setTimeout(() => { off(); r(can.aperto); }, ms); });

  async function posta(m, da, t) {
    const chi = membri.find(x => x.d === da) || { nome: m.nome || 'Un computer dello studio' };
    if (m.k === 'risposta' || m.k === 'no') { const f = attese.get(m.s); if (f) f(m); return; }
    if (m.k !== 'offerta' || adesso() - t > 150e3 || sessioni.has(m.s)) return;   // offerte vecchie: chi mandava ha già smesso di aspettare
    const tot = (m.files || []).reduce((a, f) => a + (+f.size || 0), 0), n = (m.files || []).length;
    const cosa = n === 1 ? `«${String(m.files[0].n).slice(0, 60)}»` : `${n} file`;
    if (IMP.auto) return accetta(m, da, chi.nome);
    evento('richiesta', { m, da });
    toastActions(`${chi.nome} vuole mandarti ${cosa} (${peso(tot)})`, [['Accetta', () => accetta(m, da, chi.nome)], ['Rifiuta', () => rifiuta(m, da)]], 60000);
  }
  async function rifiuta(m, da) { const msg = await cifra({ k: 'no', s: m.s }, aadMsg(ID.d, da)); await chiama('manda', { a: da, msg }, msg).catch(() => { }); }
  async function accetta(m, da, nome) {
    const sess = { s: m.s, d: da, nome, dir: 'in', stato: 'collego', files: (m.files || []).map(f => ({ nome: f.n, size: +f.size || 0 })), t0: Date.now() };
    sessioni.set(m.s, sess); evento('sessione', sess);
    try {
      const pc = nuovoPc(), dc = canale(pc);
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer()); await raccogli(pc);
      const can = new Passa.Canale(pc, dc, { io: { nome: await mioNome() }, altro: nome, fpMio: impronta(pc.localDescription.sdp), fpAltro: impronta(m.sdp) });
      sess.can = can;
      can.on((tp, x) => {
        if (tp === 'file' && x.dir === 'in' && (x.stato === 'arrivato' || x.stato === 'diverso')) { arrivati.unshift({ x, da: nome, t: Date.now() }); if (x.stato === 'arrivato') salva(x, nome); evento('arrivo', x); }
        if (tp === 'chiuso') { sess.stato = sess.stato === 'collego' ? 'irraggiungibile' : 'fatto'; evento('sessione', sess); setTimeout(() => sessioni.delete(m.s), 60000); }
        if (tp === 'progresso' || tp === 'file') evento('progresso', sess);
      });
      const msg = await cifra({ k: 'risposta', s: m.s, sdp: pc.localDescription.sdp }, aadMsg(ID.d, da));
      await chiama('manda', { a: da, msg }, msg);
      if (await aperto(can, 25000)) { sess.stato = 'ricevo'; evento('sessione', sess); }
      else { sess.stato = 'irraggiungibile'; can.chiudi(); evento('sessione', sess); }
    } catch (e) { sess.stato = 'errore'; sess.errore = e.message; evento('sessione', sess); }
  }

  async function manda(d, files) {
    files = [...files].filter(f => f && f.size != null);
    const m = membri.find(x => x.d === d); if (!m || !files.length) throw new Error('Computer o file mancanti');
    const s = idSess(), sess = { s, d, nome: m.nome, dir: 'out', stato: 'chiamo', files: files.map(f => ({ nome: f.name, size: f.size })), t0: Date.now() };
    sessioni.set(s, sess); evento('sessione', sess);
    const fine = (stato, msg) => { sess.stato = stato; if (msg) sess.errore = msg; evento('sessione', sess); return sess; };
    let pc = null;
    try {
      pc = nuovoPc(); const dc = canale(pc);
      await pc.setLocalDescription(await pc.createOffer()); await raccogli(pc);
      const risposta = new Promise(r => attese.set(s, r));
      const msg = await cifra({ k: 'offerta', s, sdp: pc.localDescription.sdp, files: files.map(f => ({ n: f.name, size: f.size })), nome: await mioNome() }, aadMsg(ID.d, d));
      const r = await chiama('manda', { a: d, msg, sveglia: true }, msg);
      sess.push = r.push; fine('attesa');
      veloce = Date.now() + 25e3; lento = Date.now() + 130e3; prossimo();
      const ans = await Promise.race([risposta, new Promise(ok => { sess._stop = () => ok({ k: 'stop' }); setTimeout(() => ok(null), 120e3); })]);
      attese.delete(s); veloce = lento = 0; prossimo();
      if (!ans || ans.k === 'stop') { pc.close(); return fine(ans ? 'annullato' : 'nessuna risposta'); }
      if (ans.k === 'no') { pc.close(); return fine('rifiutato'); }
      await pc.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
      const can = new Passa.Canale(pc, dc, { io: { nome: await mioNome() }, altro: m.nome, fpMio: impronta(pc.localDescription.sdp), fpAltro: impronta(ans.sdp) });
      sess.can = can; fine('collego');
      const out = new Set();
      can.on((tp, x) => {
        if (tp === 'file' && x.dir === 'out') { out.add(x); if ([...out].length === files.length && [...out].every(y => ['consegnato', 'diverso', 'annullato', 'errore', 'interrotto'].includes(y.stato))) { fine([...out].every(y => y.stato === 'consegnato') ? 'consegnato' : 'errore', [...out].find(y => y.stato !== 'consegnato')?.stato); setTimeout(() => can.chiudi(), 800); } }
        if (tp === 'progresso' || tp === 'file') evento('progresso', sess);
        if (tp === 'chiuso' && !['consegnato', 'errore'].includes(sess.stato)) fine('interrotto');
      });
      can.invia(files);
      if (!(await aperto(can, 20000))) { can.chiudi(); return fine('irraggiungibile', 'I due computer non si raggiungono'); }
      fine('invio'); return sess;
    } catch (e) { try { pc?.close(); } catch { } return fine('errore', e.message); }
  }
  function annulla(s) { const x = sessioni.get(s); if (!x) return; if (x._stop) x._stop(); if (x.can) x.can.chiudi(); }

  /* ---------- coda: file per un computer spento, partono quando torna ---------- */
  async function inCoda(d, files) { const L = (await DB.get('coda')) || []; L.push({ id: idSess(), d, files: [...files], t: Date.now() }); await DB.set('coda', L); evento('coda'); }
  let inCodaOra = false;
  async function coda() {
    if (inCodaOra) return; inCodaOra = true;
    try {
      let L = (await DB.get('coda')) || []; const prima = L.length;
      L = L.filter(x => Date.now() - x.t < 48 * 3600e3 && membri.some(m => m.d === x.d));
      for (const x of L.slice()) {
        const m = membri.find(y => y.d === x.d);
        if (!m || statoDi(m) !== 'acceso' || [...sessioni.values()].some(z => z.d === x.d && ['chiamo', 'attesa', 'collego', 'invio'].includes(z.stato))) continue;
        L = L.filter(y => y !== x); await DB.set('coda', L); evento('coda');
        const r = await manda(x.d, x.files);
        if (r.stato !== 'consegnato' && r.stato !== 'invio') { L.push(x); await DB.set('coda', L); }
      }
      if (L.length !== prima) { await DB.set('coda', L); evento('coda'); }
    } finally { inCodaOra = false; }
  }

  /* ---------- dove finiscono i file arrivati ---------- */
  async function salva(x, da) {
    if (!IMP.salva) return;
    const dir = await DB.get('cartella');
    if (dir) try {
      if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') {
        let nome = x.nome, i = 1;
        for (; ;) { try { await dir.getFileHandle(nome); nome = x.nome.replace(/(\.[^.]*)?$/, m => ` (${++i})${m}`); } catch { break; } }
        const w = await (await dir.getFileHandle(nome, { create: true })).createWritable(); await w.write(x.file); await w.close();
        x.salvato = dir.name + ' › ' + nome; evento('arrivo', x); return;
      }
    } catch (e) { console.warn(e); }
    download(x.file, x.nome, x.tipo || 'application/octet-stream'); x.salvato = 'Download';
    if (!(typeof CURRENT_TOOL !== 'undefined' && CURRENT_TOOL === 'passa')) toast(`Arrivato da ${da}: ${x.nome}`);
  }
  async function scegliCartella() {
    if (!window.showDirectoryPicker) throw new Error('Questo browser salva i file arrivati nella cartella Download');
    const dir = await window.showDirectoryPicker({ id: 'file360-arrivi', mode: 'readwrite' }); await DB.set('cartella', dir); return dir.name;
  }
  async function cartella() { const dir = await DB.get('cartella'); if (!dir) return null; let ok = false; try { ok = (await dir.queryPermission({ mode: 'readwrite' })) === 'granted'; } catch { } return { nome: dir.name, ok, dir }; }

  /* ---------- notifiche a file360 chiuso ---------- */
  const swPronto = () => Promise.race([navigator.serviceWorker?.ready || Promise.reject(), new Promise((_, ko) => setTimeout(ko, 3000))]);
  async function pushEsistente() {
    try { if (Notification.permission !== 'granted' || !(await DB.get('push'))) return null; const reg = await swPronto(); const sub = await reg.pushManager.getSubscription(); return sub ? sub.endpoint : null; } catch { return null; }
  }
  async function attivaAvvisi() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('Questo browser non può avvisarti a file360 chiuso: tienilo aperto (anche ridotto a icona)');
    let reg; try { reg = await swPronto(); } catch { throw new Error('Gli avvisi funzionano dal sito installato o aperto nel browser, non dal file scaricato'); }
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifiche non permesse: attivale nelle impostazioni del sito, nel browser');
    if (!vapid) await sonda();
    if (modo === 'ponte' || !vapid) throw new Error('Gli avvisi a file360 chiuso richiedono il database della rete sul sito. Senza, i file partono appena file360 è aperto su tutti e due i computer.');
    let sub = await reg.pushManager.getSubscription();
    const chiave = unb64u(vapid);
    if (sub && sub.options?.applicationServerKey && b64u(new Uint8Array(sub.options.applicationServerKey)) !== b64u(chiave)) { await sub.unsubscribe(); sub = null; }
    sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiave });
    push = sub.endpoint; await DB.set('push', true); await ciaoOra(); return true;
  }
  async function togliAvvisi() { try { const reg = await swPronto(); const sub = await reg.pushManager.getSubscription(); await sub?.unsubscribe(); } catch { } push = null; await DB.set('push', false); await ciaoOra(); }

  /* ---------- avvio, ingresso, uscita ---------- */
  let ascoltatori = false;
  async function avvia() {
    if (attivo) return true; if (avviato) return avviato;
    return (avviato = (async () => {
      try {
        if (!api()) return false;
        ID = ID || await identita();
        const r = await DB.get('studio'); if (!r || !r.codice) return false;
        ST = { codice: r.codice, ...(await deriva(r.codice)) };
        IMP = { auto: true, salva: true, ...((await DB.get('impostazioni')) || {}) };
        if (!(await sonda())) { evento('errore', new Error('servizio')); return false; }
        push = await pushEsistente(); attivo = true;
        if (!ascoltatori) {
          ascoltatori = true;
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ciaoOra(); else prossimo(); });
          navigator.serviceWorker?.addEventListener('message', e => { if (e.data && e.data.t === 'rete-sveglia') ciaoOra(); });
          window.addEventListener('online', () => ciaoOra());
        }
        await ciao(); prossimo(); return true;
      } finally { avviato = null; }
    })());
  }
  function ferma() { attivo = false; clearTimeout(timer); Ponte.chiudi(); }
  async function entra(codice) {
    const c = await leggiCodice(codice); if (!c) throw new Error('Codice non valido: controlla i 16 caratteri');
    await DB.set('studio', { codice: c, t: Date.now() }); try { localStorage.setItem('file360-rete', '1'); } catch { }
    ferma(); if (!(await avvia())) throw new Error(servizio === false ? 'Il servizio della rete dello studio non risponde su questo sito' : 'Non riesco a entrare nella rete');
    return c;
  }
  async function crea() { return entra(await nuovoCodice()); }
  async function esci() { if (ST && attivo) await chiama('esci').catch(() => { }); ferma(); ST = null; membri = []; await DB.del('studio'); try { localStorage.removeItem('file360-rete'); } catch { } evento('membri', membri); }
  async function togli(d) { await chiama('esci', { a: d }); await ciaoOra(); }
  async function imposta(cambi) { Object.assign(IMP, cambi); await DB.set('impostazioni', IMP); evento('impostazioni', IMP); }

  const peso = n => n >= 1e9 ? (n / 1e9).toFixed(2).replace('.', ',') + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' kB' : n + ' byte';
  return {
    avvia, ferma, verifica: () => (api() ? sonda() : false), entra, crea, esci, togli, imposta, manda, annulla, inCoda, ciaoOra, attivaAvvisi, togliAvvisi, scegliCartella, cartella, leggiCodice, nuovoCodice, statoDi, peso,
    on: f => (ascolta.add(f), () => ascolta.delete(f)),
    get attiva() { return attivo && !!ST; }, get codice() { return ST ? ST.codice : null; }, get membri() { return membri; }, get io() { return ID ? ID.d : null; },
    altri: () => membri.filter(m => !m.io), get sessioni() { return [...sessioni.values()]; }, get arrivati() { return arrivati; },
    get impostazioni() { return IMP; }, get avvisi() { return !!push; }, get errore() { return errore; }, get servizio() { return servizio; }, get modo() { return modo; }, get motivo() { return motivo; }, get disponibile() { return !!api(); },
    get ultimoOk() { return ultimoOk; }, coda: async () => (await DB.get('coda')) || [], _test: { deriva, pulisci },
  };
})();

/* ---------- la vista «Computer dello studio» (dentro Passa file) ---------- */
function vistaRete(main) {
  const tok = {}; main._vista = tok;
  const vivo = { v: true }; onLeave(() => { vivo.v = false; off(); });
  const mio = () => vivo.v && main._vista === tok && main.isConnected;
  const metti = (...els) => { if (mio()) main.replaceChildren(...els); };
  const peso = Rete.peso;
  const stato = { acceso: ['ok', 'Disponibile'], avviso: ['', 'Riceve con un avviso'], spento: ['bad', 'Spento o file360 chiuso'] };
  const ora = t => { const d = new Date(t), oggi = new Date(); return d.toDateString() === oggi.toDateString() ? d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }); };
  const off = Rete.on(t => { if (!mio()) { if (main._vista !== tok) off(); return; } if (t === 'progresso') { if (!raf) raf = requestAnimationFrame(() => { raf = 0; disegnaSessioni(); }); } else disegna(); });
  let raf = 0, inviando = null;
  const garanzia = h('p', { class: 'pa-priv small muted' }, ic('shield', 14), ' I file vanno diretti da computer a computer sulla rete dello studio, cifrati. Dal servizio di appuntamento passano solo messaggi cifrati, mai i file.');

  function primaVolta() {
    const campo = h('input', { class: 'input rt-in-cod', placeholder: 'XXXX-XXXX-XXXX-XXXX', 'aria-label': 'Codice dello studio', autocomplete: 'off', spellcheck: 'false', maxlength: 24 });
    const vai = async () => { try { busyBtn(bEntra, true); await Rete.entra(campo.value); toast('Sei nella rete dello studio'); disegna(); } catch (e) { toast(e.message, 'error'); } finally { busyBtn(bEntra, false); } };
    const bEntra = h('button', { type: 'button', class: 'btn primary', onclick: vai }, 'Entra');
    campo.addEventListener('keydown', e => { if (e.key === 'Enter') vai(); });
    const bCrea = h('button', { type: 'button', class: 'btn primary big rt-crea', onclick: async () => { try { busyBtn(bCrea, true); const c = await Rete.crea(); disegna(); mostraCodice(c, true); } catch (e) { toast(e.message, 'error'); } finally { busyBtn(bCrea, false); } } }, ic('pcs', 18), 'Crea la rete dello studio');
    metti(
      h('div', { class: 'pa-head' }, h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)), h('div', {}, h('h2', {}, 'Computer dello studio'), h('p', { class: 'muted' }, 'Mandi un file a un collega come in una cartella condivisa: scegli il computer e trascini. Si prepara una volta sola.'))),
      h('div', { class: 'rt-start' },
        h('div', { class: 'rt-card' }, h('b', {}, 'È il primo computer dello studio?'), h('p', { class: 'small muted' }, 'Crea la rete: ottieni un codice da scrivere una volta sugli altri computer.'), bCrea),
        h('div', { class: 'rt-card' }, h('b', {}, 'Hai già il codice dello studio?'), h('p', { class: 'small muted' }, 'Scrivilo qui: da ora questo computer vede gli altri e riceve i loro file.'), h('div', { class: 'row rt-row' }, campo, bEntra))),
      garanzia);
  }
  function mostraCodice(c, nuovo) {
    let mref = null;
    const copia = h('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(c); toast('Codice copiato'); } catch { toast('Seleziona il codice e copialo', 'error'); } } }, ic('copy', 15), 'Copia');
    mref = modal(h('div', { class: 'rt-codice' }, h('h3', {}, nuovo ? 'Rete creata: ecco il codice dello studio' : 'Codice dello studio'),
      h('p', { class: 'muted small' }, 'Su ogni altro computer dello studio: apri file360 › Passa file › Computer dello studio e scrivi questo codice. Una volta sola.'),
      h('div', { class: 'rt-cod', 'aria-label': 'Codice ' + c.split('').join(' ') }, c),
      h('p', { class: 'small muted' }, 'Tienilo per te: chi ha il codice entra nella rete. Se esce dallo studio, crea una rete nuova.'),
      h('div', { class: 'row' }, copia, h('button', { type: 'button', class: 'btn primary', onclick: () => mref.close() }, 'Fatto'))), { width: 520, label: 'Codice dello studio' });
  }
  const zona = m => {
    const pick = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { if (pick.files.length) invia(m, [...pick.files]); pick.value = ''; } });
    const st = stato[Rete.statoDi(m)];
    const el = h('div', { class: 'rt-pc rt-' + Rete.statoDi(m), tabindex: '0', role: 'button', 'aria-label': `Manda file a ${m.nome}, ${st[1]}`, onclick: e => { if (!e.target.closest('button')) pick.click(); }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.click(); } } },
      h('span', { class: 'rt-pc-ic' }, ic(m.tipo === 'telefono' ? 'phone' : 'network', 24)),
      h('b', { class: 'rt-pc-n', title: m.nome }, m.nome),
      h('span', { class: 'small' }, chip(st[0], st[1]), Rete.statoDi(m) === 'acceso' ? null : h('span', { class: 'muted' }, ' · visto ' + ora(m.seen))),
      h('span', { class: 'rt-pc-drop small muted' }, ic('upload', 15), ' Trascina qui i file, o clicca'), pick);
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); const f = [...(e.dataTransfer?.files || [])]; if (f.length) invia(m, f); });
    return el;
  };
  async function invia(m, files) {
    const s = await Rete.manda(m.d, files);
    if (s.stato === 'nessuna risposta' || s.stato === 'irraggiungibile') {
      toastActions(s.stato === 'irraggiungibile' ? `${m.nome} non si raggiunge sulla rete: è sulla stessa rete dello studio?` : `${m.nome} non risponde: file360 è chiuso o il computer è spento`, [['Mandalo appena torna', async () => { await Rete.inCoda(m.d, files); toast(`In coda: parte da solo quando ${m.nome} torna disponibile`); }]], 15000);
    } else if (s.stato === 'rifiutato') toast(`${m.nome} ha rifiutato i file`, 'error');
    else if (s.stato === 'consegnato') toast(`Consegnato a ${m.nome}, identico`);
  }
  const sessEl = h('ul', { class: 'pa-list rt-sess', 'aria-live': 'polite' });
  function disegnaSessioni() {
    const L = Rete.sessioni.slice().reverse().slice(0, 12);
    const testo = { chiamo: 'preparo…', attesa: 'aspetto che risponda…', collego: 'mi collego…', invio: 'invio', ricevo: 'ricevo', consegnato: 'consegnato, identico', fatto: 'finito', rifiutato: 'rifiutato', 'nessuna risposta': 'non risponde', irraggiungibile: 'non si raggiunge sulla rete', interrotto: 'interrotto', annullato: 'annullato', errore: 'errore' };
    sessEl.replaceChildren(...L.map(s => {
      const fz = s.can ? s.can.file : [], tot = s.files.reduce((a, f) => a + f.size, 0), fatti = fz.reduce((a, x) => a + (x.fatti || 0), 0);
      const pct = tot ? Math.min(100, Math.round(fatti / tot * 100)) : 0, corso = ['invio', 'ricevo'].includes(s.stato);
      const cls = ['consegnato', 'fatto'].includes(s.stato) ? 'ok' : ['rifiutato', 'nessuna risposta', 'irraggiungibile', 'interrotto', 'errore'].includes(s.stato) ? 'bad' : '';
      return h('li', { class: 'pa-it' + (s.dir === 'in' ? ' in' : '') }, h('span', { class: 'pa-ic' }, ic(s.dir === 'in' ? 'download' : 'upload', 18)),
        h('div', { class: 'pa-tx' }, h('b', {}, (s.dir === 'in' ? 'Da ' : 'A ') + s.nome + ': ' + (s.files.length === 1 ? s.files[0].nome : s.files.length + ' file')),
          h('span', { class: 'small muted' }, peso(tot) + ' · ', chip(cls, testo[s.stato] + (corso ? ` ${pct}%` : ''))), corso ? h('div', { class: 'pa-bar' }, h('i', { style: { width: pct + '%' } })) : null),
        ['chiamo', 'attesa', 'collego', 'invio'].includes(s.stato) && s.dir === 'out' ? iconBtn('x', 'Annulla', () => Rete.annulla(s.s)) : null);
    }));
  }
  const arriviEl = h('ul', { class: 'pa-list rt-arrivi' });
  function disegnaArrivi() {
    const L = Rete.arrivati.slice(0, 20);
    arriviEl.replaceChildren(...(L.length ? L.map(({ x, da, t }) => h('li', { class: 'pa-it in' }, h('span', { class: 'pa-ic' }, ic('download', 18)),
      h('div', { class: 'pa-tx' }, h('b', { title: x.nome }, x.nome), h('span', { class: 'small muted' }, `da ${da} · ${ora(t)} · ${peso(x.size)} · `, chip(x.stato === 'arrivato' ? 'ok' : 'bad', x.stato === 'arrivato' ? (x.salvato ? 'salvato in ' + x.salvato : 'arrivato, identico') : 'arrivato diverso: fallo rimandare')),
        x.file ? h('div', { class: 'pa-open' }, h('button', { type: 'button', class: 'btn sm', onclick: () => download(x.file, x.nome, x.tipo || 'application/octet-stream') }, ic('download', 14), 'Scarica di nuovo'),
          /pdf/i.test(x.tipo) || /\.pdf$/i.test(x.nome) ? h('button', { type: 'button', class: 'btn sm', onclick: () => handoff('modifica', [x.file]) }, ic('textedit', 14), 'Apri in file360') : null) : null)))
      : [h('li', { class: 'pa-vuoto muted small' }, 'I file che ti mandano i colleghi compaiono qui e finiscono subito in ' + 'Download (o nella cartella che scegli sotto).')]));
  }
  async function impostazioni() {
    const I = Rete.impostazioni, cart = await Rete.cartella();
    const sw = (lab, val, fn, desc) => h('label', { class: 'rt-opt' }, h('input', { type: 'checkbox', checked: val, onchange: e => fn(e.target.checked) }), h('span', {}, h('b', {}, lab), desc ? h('span', { class: 'small muted' }, desc) : null));
    const nome = h('input', { class: 'input rt-nome', value: (await Passa.identita()).nome, maxlength: 40, 'aria-label': 'Nome di questo computer' });
    nome.addEventListener('change', async () => { await Passa.rinomina(nome.value); Rete.ciaoOra(); toast('Nome salvato'); });
    return h('details', { class: 'rt-imp' }, h('summary', {}, ic('key', 15), ' Impostazioni della rete'),
      h('label', { class: 'rt-opt' }, h('span', {}, h('b', {}, 'Nome di questo computer'), h('span', { class: 'small muted' }, 'Così lo vedono i colleghi.')), nome),
      sw('Ricevi senza chiedere', I.auto, v => Rete.imposta({ auto: v }), 'I file dai computer dello studio arrivano da soli, come in una cartella condivisa.'),
      Rete.modo === 'ponte' ? h('p', { class: 'rt-opt small muted rt-ponte' }, ic('shield', 14), ' Appuntamento gratuito su servizi pubblici (HiveMQ, EMQX, shiftr.io): passano solo messaggi cifrati con la chiave dello studio, mai i file. Senza database sul sito, gli avvisi a file360 chiuso non ci sono: i file partono quando file360 è aperto su tutti e due i computer.') : null,
      Rete.modo === 'ponte' ? null : sw('Avvisami anche a file360 chiuso', Rete.avvisi, async v => { try { v ? await Rete.attivaAvvisi() : await Rete.togliAvvisi(); toast(v ? 'Avvisi attivi: i colleghi ti raggiungono anche a file360 chiuso' : 'Avvisi disattivati'); } catch (e) { toast(e.message, 'error'); } disegna(); }, 'Una notifica del browser ti chiama quando un collega ti manda file.'),
      window.showDirectoryPicker ? h('div', { class: 'rt-opt' }, h('span', {}, h('b', {}, 'Cartella dei file in arrivo'), h('span', { class: 'small muted' }, cart ? (cart.ok ? `I file finiscono in «${cart.nome}».` : `«${cart.nome}»: il browser chiede di nuovo il permesso.`) : 'Ora finiscono in Download.')),
        h('button', { type: 'button', class: 'btn sm', onclick: async () => { try { if (cart && !cart.ok) await cart.dir.requestPermission({ mode: 'readwrite' }); else await Rete.scegliCartella(); disegna(); } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); } } }, cart && !cart.ok ? 'Consenti' : 'Scegli…')) : null,
      h('div', { class: 'row rt-azioni' }, h('button', { type: 'button', class: 'btn sm', onclick: () => mostraCodice(Rete.codice) }, ic('key', 14), 'Mostra il codice dello studio'),
        h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => { if (!confirm('Uscire dalla rete dello studio su questo computer?')) return; await Rete.esci(); disegna(); } }, 'Esci dalla rete')));
  }
  async function disegna() {
    if (!mio()) return;
    if (!Rete.disponibile) return metti(h('div', { class: 'pa-head' }, h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)), h('div', {}, h('h2', {}, 'Computer dello studio'), h('p', { class: 'muted' }, 'La rete dello studio funziona dal sito di file360 (anche installato come app), non dal file scaricato.'))));
    if (!Rete.attiva) { await Rete.avvia(); if (!Rete.attiva) { if (Rete.servizio == null) await Rete.verifica(); if (Rete.servizio === false) return metti(h('div', { class: 'pa-head' }, h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)), h('div', {}, h('h2', {}, 'Computer dello studio'), h('p', { class: 'muted' }, Rete.motivo || 'Il servizio della rete dello studio non risponde su questo sito. Riprova tra poco.')))); return primaVolta(); } }
    const altri = Rete.altri(), codaL = await Rete.coda();
    const testa = h('div', { class: 'pa-head rt-testa' }, h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)), h('div', {}, h('h2', {}, 'Computer dello studio'),
      h('p', { class: 'muted' }, Rete.errore ? h('span', { class: 'rt-err' }, 'Non raggiungo il servizio: riprovo da solo. ') : null, altri.length ? 'Scegli il computer e trascina i file sul suo riquadro.' : 'Nessun altro computer ancora: scrivi il codice dello studio sugli altri computer.')),
      h('button', { type: 'button', class: 'btn sm', onclick: () => mostraCodice(Rete.codice) }, ic('plus', 14), 'Aggiungi un computer'));
    metti(testa,
      altri.length ? h('div', { class: 'rt-grid' }, ...altri.map(zona)) : h('div', { class: 'rt-vuoto' }, h('b', {}, 'Codice dello studio'), h('div', { class: 'rt-cod' }, Rete.codice), h('p', { class: 'small muted' }, 'Scrivilo una volta su ogni altro computer: apri file360 › Passa file › Computer dello studio.')),
      codaL.length ? h('p', { class: 'small rt-coda' }, ic('bell', 14), ` In coda: ${codaL.length} invio${codaL.length > 1 ? 'i' : ''} per computer spenti, partono da soli quando tornano.`) : null,
      Rete.sessioni.length ? h('section', {}, h('h3', { class: 'rt-h' }, 'In corso e recenti'), sessEl) : null,
      h('section', {}, h('h3', { class: 'rt-h' }, 'Arrivati'), arriviEl),
      await impostazioni(), garanzia);
    disegnaSessioni(); disegnaArrivi();
  }
  disegna();
}
function chip(cls, t) { return h('span', { class: 'au-chip ' + cls }, t); }
function busyBtn(b, on) { if (b) { b.disabled = on; b.classList.toggle('busy', on); } }
