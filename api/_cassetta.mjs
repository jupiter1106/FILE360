// file360 · Cassetta dello studio: file e messaggi per un computer spento, che li ritira quando riapre file360.
// Il servizio conserva solo dati cifrati con la chiave dello studio (che non conosce) e firmati da chi manda; ogni
// consegna ha un segreto di ritiro (qui c'è solo la sua impronta): la cancella solo chi l'ha ricevuta e decifrata.
// Pensata per il piano gratuito di Vercel Blob, che conta le operazioni «avanzate» (scritture, elenchi: 2000 al mese):
// niente elenchi, un indice per computer che riceve, letto con una lettura semplice.
//   GET  ?op=stato
//   POST ?op=parte&g=…&a=…&id=…&n=…               un pezzo cifrato (≤ 3,9 MB)
//   POST ?op=chiudi&g=…&a=…&da=…&id=…&parti=N&size=…&h=…   la scheda cifrata e firmata; h = SHA-256 del segreto
//   GET  ?op=elenco&g=…&a=…                        le consegne in attesa per «a» (una lettura semplice)
//   GET  ?op=pezzo&g=…&a=…&id=…&n=…  ·  POST ?op=ritira&g=…&a=…&id=…&r=…
export const LIMITI = { parte: 3.9e6, scheda: 64e3, perConsegna: 40e6, parti: 11, inAttesa: 8, perCoppia: 120e6, durata: 7 * 864e5, mittenti: 40 };
const ID = /^[A-Za-z0-9_-]{8,48}$/;
const hex = u8 => Buffer.from(u8).toString('hex');
const sha = async s => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
const pz = n => 'p' + String(n).padStart(2, '0');

export function crea({ store, limiti = LIMITI, ora = () => Date.now() }) {
  const json = (stato, dati) => ({ stato, dati });
  // un indice per computer che riceve (una lettura semplice per sapere se c'è posta), i pezzi accanto
  const dir = (g, a) => `cassetta/${g}/${a}/`;
  async function indice(g, a) { const b = await store.leggi(dir(g, a) + 'i'); if (!b) return []; try { return JSON.parse(Buffer.from(b).toString('utf8')).voci || []; } catch { return []; } }
  const salvaIndice = (g, a, voci) => voci.length ? store.put(dir(g, a) + 'i', new TextEncoder().encode(JSON.stringify({ voci })), 'application/json') : store.cancella([dir(g, a) + 'i']);
  const pezziDi = (g, a, v) => Array.from({ length: v.parti }, (_, n) => `${dir(g, a)}${v.id}/${pz(n)}`);
  return async function servi({ metodo, url, corpo }) {
    const q = url.searchParams, op = q.get('op') || 'stato';
    if (op === 'stato') return json(200, { attivo: !!store, limiti: store ? { perConsegna: limiti.perConsegna, parte: limiti.parte, durata: limiti.durata } : undefined });
    if (!store) return json(503, { errore: 'La cassetta dello studio non è attiva su questo sito.' });
    const g = q.get('g') || '', a = q.get('a') || '';
    if (!ID.test(g) || !ID.test(a)) return json(400, { errore: 'studio o computer non validi' });
    if (op === 'elenco') return json(200, { consegne: (await indice(g, a)).filter(v => ora() - v.t <= limiti.durata).map(({ h, ...v }) => v) });
    const id = q.get('id') || '';
    if (!ID.test(id)) return json(400, { errore: 'consegna non valida' });
    if (op === 'pezzo') {
      const n = +q.get('n'); if (!Number.isInteger(n) || n < 0 || n >= limiti.parti) return json(400, { errore: 'pezzo' });
      const b = await store.leggi(`${dir(g, a)}${id}/${pz(n)}`); if (!b) return json(404, { errore: 'pezzo non trovato' });
      return { stato: 200, bytes: b };
    }
    if (metodo !== 'POST') return json(405, { errore: 'metodo' });
    if (op === 'parte') {
      const n = +q.get('n');
      if (!Number.isInteger(n) || n < 0 || n >= limiti.parti) return json(413, { errore: `troppo grande per la cassetta: al massimo ${Math.round(limiti.perConsegna / 1e6)} MB per invio` });
      if (!corpo?.byteLength || corpo.byteLength > limiti.parte + 64) return json(413, { errore: 'pezzo troppo grande' });
      await store.put(`${dir(g, a)}${id}/${pz(n)}`, corpo);
      return json(200, { ok: true });
    }
    if (op === 'chiudi') {
      const h = q.get('h') || '', da = q.get('da') || '', parti = Math.max(0, Math.min(limiti.parti, +q.get('parti') || 0)), size = Math.max(0, +q.get('size') || 0);
      if (!/^[0-9a-f]{64}$/.test(h) || !ID.test(da)) return json(400, { errore: 'consegna incompleta' });
      if (!corpo?.byteLength || corpo.byteLength > limiti.scheda) return json(413, { errore: 'scheda troppo grande' });
      if (size > limiti.perConsegna || size > parti * (limiti.parte + 64)) return json(413, { errore: 'troppo grande per la cassetta' });
      const voce = { id, da, t: ora(), h, parti, size, m: Buffer.from(corpo).toString('base64url') };
      // più computer possono scrivere allo stesso indice: si scrive, si rilegge, e se la voce manca si riprova
      for (let tent = 0; tent < 4; tent++) {
        let voci = await indice(g, a);
        const scadute = voci.filter(v => ora() - v.t > limiti.durata);
        if (scadute.length) { await store.cancella(scadute.flatMap(v => pezziDi(g, a, v))); voci = voci.filter(v => !scadute.includes(v)); }
        if (voci.some(v => v.id === id)) return json(200, { ok: true });
        if (voci.length >= limiti.inAttesa || voci.reduce((s, v) => s + v.size, 0) + size > limiti.perCoppia) return json(507, { errore: 'La cassetta di questo computer è piena: i file restano in coda sul tuo computer.' });
        await salvaIndice(g, a, [...voci, voce]);
        if ((await indice(g, a)).some(v => v.id === id)) return json(200, { ok: true });
        await new Promise(r => setTimeout(r, 150 + Math.random() * 400));
      }
      return json(503, { errore: 'cassetta occupata: riprova' });
    }
    if (op === 'ritira') {
      const voci = await indice(g, a), v = voci.find(x => x.id === id);
      if (!v) return json(200, { ok: true });
      if ((await sha(q.get('r') || '')) !== v.h) return json(403, { errore: 'segreto di ritiro sbagliato' });
      await store.cancella(pezziDi(g, a, v));
      await salvaIndice(g, a, (await indice(g, a)).filter(x => x.id !== id));
      return json(200, { ok: true });
    }
    return json(400, { errore: 'operazione sconosciuta' });
  };
}
