// file360 · Segnalazioni e idee su Vercel: /api/segnala (vedi api/_segnala.mjs e SEGNALAZIONI.md).
// Serve uno spazio Vercel Blob collegato al progetto (BLOB_READ_WRITE_TOKEN) e la chiave pubblica di chi sviluppa
// (FILE360_SEGNALAZIONI_CHIAVE, si crea dalla pagina «Segnalazioni ricevute» del sito). Riceve solo dati già cifrati.
import { crea, leggiChiavi } from './_segnala.mjs';
import { magazzinoBlob } from './_blob.mjs';

const H = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-f360-ts, x-f360-firma', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
async function servi(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  const url = new URL(req.url);
  const store = magazzinoBlob(), chiavi = leggiChiavi(process.env.FILE360_SEGNALAZIONI_CHIAVE);
  try {
    const corpo = req.method === 'POST' ? new Uint8Array(await req.arrayBuffer()) : null;
    const r = await crea({ store, chiavi })({ metodo: req.method, url, corpo, testa: { 'x-f360-ts': req.headers.get('x-f360-ts'), 'x-f360-firma': req.headers.get('x-f360-firma') } });
    if (r.bytes) return new Response(r.bytes, { status: r.stato, headers: { ...H, 'content-type': 'application/octet-stream' } });
    return new Response(JSON.stringify(r.dati), { status: r.stato, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
  } catch (e) {
    console.error('segnala:', e?.message);
    return new Response(JSON.stringify({ errore: 'Lo spazio delle segnalazioni non risponde: riprova tra poco.' }), { status: 502, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
  }
}
export const GET = servi, POST = servi, OPTIONS = servi;
