// file360 · Vercel Blob senza dipendenze: le quattro chiamate che servono alle segnalazioni (scrivi, elenca, leggi, cancella).
// Stesso protocollo di @vercel/blob 2.x (API versione 13), solo con fetch. Il token è quello che Vercel mette da solo nel
// progetto quando colleghi uno spazio Blob (BLOB_READ_WRITE_TOKEN); l'indirizzo dell'API si può cambiare per le prove.
const API = () => (process.env.VERCEL_BLOB_API_URL || 'https://vercel.com/api/blob').replace(/\/+$/, '');
export const tokenBlob = () => {
  const t = process.env.BLOB_READ_WRITE_TOKEN || Object.entries(process.env).find(([k, v]) => /BLOB_READ_WRITE_TOKEN$/.test(k) && v)?.[1];
  return t && /^vercel_blob_rw_/.test(t) ? t : null;
};
export function magazzinoBlob(token = tokenBlob()) {
  if (!token) return null;
  const store = token.split('_')[3] || '';
  let accesso = process.env.FILE360_BLOB_ACCESSO === 'public' ? 'public' : 'private';
  const testa = extra => ({ authorization: `Bearer ${token}`, 'x-api-version': '13', 'x-vercel-blob-store-id': store, ...extra });
  async function chiama(percorso, init) {
    const r = await fetch(API() + percorso, { ...init, headers: testa(init.headers || {}) });
    if (!r.ok) { const e = new Error(`blob ${r.status}: ${(await r.text()).slice(0, 200)}`); e.stato = r.status; throw e; }
    return r.json();
  }
  return {
    async put(pathname, bytes, tipo = 'application/octet-stream') {
      const invia = acc => chiama('/?' + new URLSearchParams({ pathname }), { method: 'PUT', body: bytes, headers: { 'x-vercel-blob-access': acc, 'x-add-random-suffix': '0', 'x-allow-overwrite': '1', 'x-content-type': tipo, 'x-content-length': String(bytes.byteLength), 'x-cache-control-max-age': '60' } });
      try { return await invia(accesso); }
      catch (e) {
        // uno spazio creato come «pubblico» non accetta file privati (e viceversa): si usa il tipo dello spazio.
        // Il contenuto è cifrato nel browser: anche in uno spazio pubblico resta leggibile solo con la chiave di chi sviluppa.
        if (e.stato >= 400 && e.stato < 500 && /access|private|public/i.test(e.message)) { accesso = accesso === 'private' ? 'public' : 'private'; return invia(accesso); }
        throw e;
      }
    },
    async list(prefix) {
      const out = []; let cursor = '';
      for (let i = 0; i < 50; i++) {
        const q = new URLSearchParams({ prefix, limit: '1000' }); if (cursor) q.set('cursor', cursor);
        const r = await chiama('?' + q, { method: 'GET' });
        out.push(...(r.blobs || []).map(b => ({ pathname: b.pathname, url: b.url, size: +b.size || 0, t: Date.parse(b.uploadedAt) || 0 })));
        if (!r.hasMore || !r.cursor) break; cursor = r.cursor;
      }
      return out;
    },
    async get(voce) {
      const r = await fetch(voce.url, { headers: { authorization: `Bearer ${token}` } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('blob lettura ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    },
    // lettura diretta di un percorso noto (operazione «semplice», non conta tra le avanzate come list e put)
    async leggi(pathname) {
      const prova = async acc => {
        const baseFile = process.env.VERCEL_BLOB_FILE_URL || `https://${store}.${acc}.blob.vercel-storage.com/`;
        const r = await fetch(baseFile + pathname.split('/').map(encodeURIComponent).join('/') + (acc === 'private' ? '?cache=0' : ''), { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('blob lettura ' + r.status);
        return new Uint8Array(await r.arrayBuffer());
      };
      // lo spazio è privato o pubblico: se l'indirizzo dell'altro tipo non risponde, si prova l'altro (e si ricorda)
      try { return await prova(accesso); }
      catch (e) { if (process.env.VERCEL_BLOB_FILE_URL) throw e; const altro = accesso === 'private' ? 'public' : 'private'; const r = await prova(altro); accesso = altro; return r; }
    },
    async cancella(percorsi) {
      if (!percorsi.length) return;
      const baseFile = process.env.VERCEL_BLOB_FILE_URL || `https://${store}.${accesso}.blob.vercel-storage.com/`;
      await chiama('/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ urls: percorsi.map(p => baseFile + p.split('/').map(encodeURIComponent).join('/')) }) });
    },
    async del(voci) { if (voci.length) await chiama('/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ urls: voci.map(v => v.url) }) }); },
  };
}
