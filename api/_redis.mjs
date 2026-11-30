// file360 · Rete dello studio su Vercel: il magazzino dei pochi messaggi del servizio di appuntamento.
// È Redis (Upstash, collegato al progetto dal pannello di Vercel: Storage → Upstash for Redis), parlato con la sua
// interfaccia REST: nessuna dipendenza da installare. Stessa forma del magazzino di Netlify Blobs che il cuore del
// servizio (netlify/rete-core.mjs) si aspetta: get, setJSON (anche «solo se nuovo»), delete, list per prefisso.
export function datiRedis(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}
export function magazzinoRedis({ url, token, fetch: f = globalThis.fetch }) {
  const cmd = async (...a) => {
    const r = await f(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(a) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error('redis: ' + (j.error || r.status));
    return j.result;
  };
  // le chiavi sono impronte in base64url e barre: nessun carattere speciale per MATCH, ma si protegge comunque
  const glob = p => p.replace(/[*?[\]\\]/g, '\\$&') + '*';
  return {
    async get(k) { const v = await cmd('GET', k); return v == null ? null : JSON.parse(v); },
    async setJSON(k, v, o = {}) { const r = await cmd('SET', k, JSON.stringify(v), ...(o.onlyIfNew ? ['NX'] : [])); return { modified: r === 'OK' }; },
    async delete(k) { await cmd('DEL', k); },
    async getMany(ks) { const v = await cmd('MGET', ...ks); return (v || []).map(x => x == null ? null : JSON.parse(x)); },
    async deleteMany(ks) { if (ks.length) await cmd('DEL', ...ks); },
    async list({ prefix = '' } = {}) {
      const keys = new Set(); let cur = '0';
      do { const [next, got] = await cmd('SCAN', cur, 'MATCH', glob(prefix), 'COUNT', '1000'); cur = String(next); (got || []).forEach(k => keys.add(k)); } while (cur !== '0');
      return { blobs: [...keys].map(key => ({ key })) };
    },
  };
}
