// file360 · Rete dello studio su Vercel: il magazzino dei pochi messaggi del servizio di appuntamento.
// Funziona con qualunque Redis collegato al progetto dal pannello di Vercel (Storage):
// - Upstash (o «KV»): interfaccia REST, variabili …REST_API_URL / …REST_API_TOKEN (con qualunque prefisso);
// - Redis classico: indirizzo redis:// o rediss:// (variabile …REDIS_URL o …KV_URL), con un piccolo client RESP.
// Nessuna dipendenza da installare. Stessa forma del magazzino di Netlify Blobs che il cuore del servizio
// (netlify/rete-core.mjs) si aspetta: get, setJSON (anche «solo se nuovo»), delete, list per prefisso, più letture
// e cancellazioni a gruppi.
import net from 'node:net';
import tls from 'node:tls';

// le variabili si cercano per desinenza: Vercel permette un prefisso a scelta (KV_, STORAGE_, REDIS_ …)
export function datiRedis(env = process.env) {
  const k = Object.keys(env);
  const trova = re => k.find(n => re.test(n) && env[n]);
  const u = trova(/(^|_)(REST_API_URL|REDIS_REST_URL)$/);
  if (u) {
    const t = [u.replace(/REST_API_URL$/, 'REST_API_TOKEN').replace(/REDIS_REST_URL$/, 'REDIS_REST_TOKEN')].find(n => env[n]);
    if (t && /^https:\/\//.test(env[u])) return { tipo: 'rest', url: env[u].replace(/\/+$/, ''), token: env[t] };
  }
  const tcp = k.find(n => /(^|_)(REDIS_URL|KV_URL)$/.test(n) && /^rediss?:\/\//.test(env[n] || ''));
  if (tcp) return { tipo: 'tcp', url: env[tcp] };
  return null;
}
// solo i NOMI delle variabili che somigliano a un Redis (mai i valori): per spiegare cosa manca
export const nomiRedis = (env = process.env) => Object.keys(env).filter(n => /REDIS|UPSTASH|(^|_)KV_/.test(n)).sort();

function sopra(cmd) {
  // le chiavi sono impronte in base64url e barre: nessun carattere speciale per MATCH, ma si protegge comunque
  const glob = p => p.replace(/[*?[\]\\]/g, '\\$&') + '*';
  const json = v => v == null ? null : JSON.parse(String(v));
  return {
    async get(k) { return json(await cmd('GET', k)); },
    async setJSON(k, v, o = {}) { const r = await cmd('SET', k, JSON.stringify(v), ...(o.onlyIfNew ? ['NX'] : [])); return { modified: r === 'OK' }; },
    async delete(k) { await cmd('DEL', k); },
    async getMany(ks) { return ((await cmd('MGET', ...ks)) || []).map(json); },
    async deleteMany(ks) { if (ks.length) await cmd('DEL', ...ks); },
    async list({ prefix = '' } = {}) {
      const keys = new Set(); let cur = '0';
      do { const [next, got] = await cmd('SCAN', cur, 'MATCH', glob(prefix), 'COUNT', '1000'); cur = String(next); (got || []).forEach(x => keys.add(String(x))); } while (cur !== '0');
      return { blobs: [...keys].map(key => ({ key })) };
    },
  };
}

export function magazzinoRedis({ url, token, fetch: f = globalThis.fetch }) {
  return sopra(async (...a) => {
    const r = await f(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(a) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error('redis: ' + (j.error || r.status));
    return j.result;
  });
}

// Redis classico: protocollo RESP su TCP (TLS con rediss://). Una connessione per richiesta, chiusa alla fine.
export function magazzinoTcp(indirizzo, { connetti } = {}) {
  const u = new URL(indirizzo), sicuro = u.protocol === 'rediss:';
  let sock = null, buf = Buffer.alloc(0), attesa = [], pronto = null;
  const codifica = a => Buffer.from(`*${a.length}\r\n` + a.map(x => { const s = Buffer.from(String(x)); return `$${s.length}\r\n${s.toString('latin1')}\r\n`; }).join(''), 'latin1');
  // legge una risposta completa da buf a partire da i; restituisce [valore, nuovo i] o null se mancano byte
  function leggi(i) {
    const fine = buf.indexOf('\r\n', i); if (fine < 0) return null;
    const t = String.fromCharCode(buf[i]), riga = buf.toString('utf8', i + 1, fine), dopo = fine + 2;
    if (t === '+') return [riga, dopo];
    if (t === '-') return [new Error('redis: ' + riga), dopo];
    if (t === ':') return [Number(riga), dopo];
    if (t === '$') { const n = Number(riga); if (n < 0) return [null, dopo]; if (buf.length < dopo + n + 2) return null; return [buf.toString('utf8', dopo, dopo + n), dopo + n + 2]; }
    if (t === '*') { const n = Number(riga); if (n < 0) return [null, dopo]; const out = []; let j = dopo; for (let x = 0; x < n; x++) { const r = leggi(j); if (!r) return null; out.push(r[0]); j = r[1]; } return [out, j]; }
    return [new Error('redis: risposta non valida'), buf.length];
  }
  function arrivati(d) {
    buf = Buffer.concat([buf, d]);
    for (;;) { const r = leggi(0); if (!r) break; buf = buf.subarray(r[1]); const w = attesa.shift(); if (w) (r[0] instanceof Error ? w.no(r[0]) : w.si(r[0])); }
  }
  const manda = a => new Promise((si, no) => { attesa.push({ si, no }); sock.write(codifica(a)); });
  function apri() {
    return pronto ||= new Promise((ok, ko) => {
      const opz = { host: u.hostname, port: Number(u.port) || 6379, ...(sicuro ? { servername: u.hostname } : {}) };
      sock = connetti ? connetti(opz) : sicuro ? tls.connect(opz) : net.connect(opz);
      sock.setTimeout?.(8000, () => sock.destroy(new Error('redis: tempo scaduto')));
      sock.on('data', arrivati);
      sock.on('error', e => { attesa.splice(0).forEach(w => w.no(e)); ko(e); });
      sock.once(sicuro && !connetti ? 'secureConnect' : 'connect', async () => {
        try {
          const pass = decodeURIComponent(u.password || ''), utente = decodeURIComponent(u.username || '');
          if (pass) await manda(utente ? ['AUTH', utente, pass] : ['AUTH', pass]);
          const db = u.pathname.replace('/', ''); if (db) await manda(['SELECT', db]);
          ok();
        } catch (e) { ko(e); }
      });
    });
  }
  const m = sopra(async (...a) => { await apri(); return manda(a); });
  m.chiudi = () => { try { sock?.end(); } catch { } };
  return m;
}
