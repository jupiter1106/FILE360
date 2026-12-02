// file360 · Segnalazioni e idee: il servizio (indipendente da dove gira: Vercel, prove locali).
// Riceve solo dati già cifrati nel browser con la chiave pubblica di chi sviluppa file360: il servizio non può leggere né
// il testo né gli allegati. Chi sviluppa li elenca, scarica e cancella firmando ogni richiesta con la sua chiave privata.
//   GET  ?op=stato                      → { attivo, chiave (pubblica, per cifrare), spazio }
//   POST ?op=parte&id=…&n=…   (corpo: un pezzo cifrato degli allegati, ≤ 3,5 MB)
//   POST ?op=chiudi&id=…&parti=N  (corpo: la scheda cifrata, ≤ 96 kB) → { codice }
//   GET  ?op=elenco  · GET ?op=scarica&id=…&n=…  · POST ?op=elimina&id=…   (firmate: x-f360-ts, x-f360-firma)
export const LIMITI = { parte: 3.9e6, scheda: 96e3, perSegnalazione: 25e6, parti: 8, totale: 300e6, elenco: 120 };
const ID = /^[A-Za-z0-9_-]{16,40}$/;
const PRE = 'segnalazioni/';
const b64u = u8 => Buffer.from(u8).toString('base64url');
const unb64u = s => new Uint8Array(Buffer.from(String(s), 'base64url'));

export function leggiChiavi(testo) {
  try { const j = JSON.parse(Buffer.from(String(testo || '').trim(), 'base64url').toString('utf8')); return j && j.e && j.f ? j : null; } catch { return null; }
}
async function firmaValida(chiavi, firma, testo) {
  try {
    const k = await crypto.subtle.importKey('jwk', chiavi.f, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(firma), new TextEncoder().encode(testo));
  } catch { return false; }
}

export function crea({ store, chiavi, limiti = LIMITI, ora = () => Date.now() }) {
  const json = (stato, dati) => ({ stato, dati });
  const occupato = async () => (await store.list(PRE)).reduce((a, v) => a + v.size, 0);
  return async function servi({ metodo, url, corpo, testa = {} }) {
    const q = url.searchParams, op = q.get('op') || 'stato';
    if (op === 'stato') {
      if (!store || !chiavi) return json(200, { attivo: false, motivo: !store ? 'spazio' : 'chiave' });
      // niente elenchi qui: sul piano gratuito di Vercel le operazioni «avanzate» (elenchi, scritture) sono 2000 al mese
      return json(200, { attivo: true, chiave: chiavi.e, limiti: { perSegnalazione: limiti.perSegnalazione, parte: limiti.parte } });
    }
    if (!store || !chiavi) return json(503, { errore: 'Le segnalazioni non sono ancora attive su questo sito.' });
    const id = q.get('id') || '';
    if (op === 'parte' || op === 'chiudi') {
      if (metodo !== 'POST') return json(405, { errore: 'metodo' });
      if (!ID.test(id)) return json(400, { errore: 'codice della segnalazione non valido' });
      if (op === 'parte') {
        const n = +q.get('n');
        if (!Number.isInteger(n) || n < 0 || n >= limiti.parti) return json(400, { errore: 'troppi allegati: al massimo ' + Math.round(limiti.perSegnalazione / 1e6) + ' MB' });
        if (!corpo?.byteLength || corpo.byteLength > limiti.parte + 64) return json(413, { errore: 'pezzo troppo grande' });
        await store.put(`${PRE}${id}/p${String(n).padStart(2, '0')}`, corpo);
        return json(200, { ok: true });
      }
      if (!corpo?.byteLength || corpo.byteLength > limiti.scheda) return json(413, { errore: 'scheda troppo grande' });
      const parti = Math.max(0, Math.min(limiti.parti, +q.get('parti') || 0));
      const qui = await store.list(`${PRE}${id}/`);
      if (qui.some(v => v.pathname.endsWith('/m'))) return json(409, { errore: 'segnalazione già chiusa' });
      const pz = qui.filter(v => /\/p\d\d$/.test(v.pathname)), tot = pz.reduce((a, v) => a + v.size, 0);
      if (pz.length !== parti) return json(400, { errore: `allegati incompleti (${pz.length} su ${parti}): riprova` });
      if (tot > limiti.perSegnalazione + parti * 64) { await store.del(pz); return json(413, { errore: 'allegati troppo grandi' }); }
      if (parti && (await occupato()) > limiti.totale) { await store.del(pz); return json(507, { errore: 'Lo spazio per gli allegati è pieno: manda la segnalazione senza allegati.' }); }
      await store.put(`${PRE}${id}/m`, corpo);
      return json(200, { ok: true, codice: id.slice(0, 6).toUpperCase() });
    }
    // operazioni di chi sviluppa: firmate con la sua chiave, valide 5 minuti
    const ts = +testa['x-f360-ts'] || 0, firma = testa['x-f360-firma'] || '';
    if (Math.abs(ora() - ts) > 5 * 60e3 || !(await firmaValida(chiavi, firma, `${op}|${id}|${q.get('n') || ''}|${ts}`))) return json(401, { errore: 'firma non valida' });
    if (op === 'elenco') {
      const tutte = await store.list(PRE), per = new Map();
      for (const v of tutte) { const k = v.pathname.slice(PRE.length).split('/')[0]; if (!per.has(k)) per.set(k, []); per.get(k).push(v); }
      const schede = [...per.entries()].map(([k, L]) => ({ id: k, m: L.find(v => v.pathname.endsWith('/m')), parti: L.filter(v => /\/p\d\d$/.test(v.pathname)).length, size: L.reduce((a, v) => a + v.size, 0), t: Math.max(...L.map(v => v.t)) }))
        .filter(x => x.m).sort((a, b) => b.t - a.t).slice(0, limiti.elenco);
      const out = [];
      for (const x of schede) { const b = await store.get(x.m); if (b) out.push({ id: x.id, t: x.t, parti: x.parti, size: x.size, m: b64u(b) }); }
      return json(200, { segnalazioni: out, occupato: tutte.reduce((a, v) => a + v.size, 0), limite: limiti.totale });
    }
    if (!ID.test(id)) return json(400, { errore: 'codice non valido' });
    if (op === 'scarica') {
      const n = String(+q.get('n')).padStart(2, '0'); const v = (await store.list(`${PRE}${id}/p${n}`))[0];
      const b = v && await store.get(v); if (!b) return json(404, { errore: 'pezzo non trovato' });
      return { stato: 200, bytes: b };
    }
    if (op === 'elimina' && metodo === 'POST') { await store.del(await store.list(`${PRE}${id}/`)); return json(200, { ok: true }); }
    return json(400, { errore: 'operazione sconosciuta' });
  };
}

// magazzino in memoria (prove, sviluppo locale)
export function magazzinoMemoria() {
  const M = new Map();
  return {
    _M: M,
    async put(p, b) { M.set(p, { b: new Uint8Array(b), t: Date.now() }); },
    async list(prefix) { return [...M.entries()].filter(([p]) => p.startsWith(prefix)).map(([p, x]) => ({ pathname: p, url: 'mem:' + p, size: x.b.byteLength, t: x.t })); },
    async get(v) { return M.get(v.pathname)?.b || null; },
    async del(L) { for (const v of L) M.delete(v.pathname); },
    async leggi(p) { return M.get(p)?.b || null; },
    async cancella(P) { for (const p of P) M.delete(p); },
  };
}
