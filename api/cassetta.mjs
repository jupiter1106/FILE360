// file360 · Cassetta dello studio su Vercel: /api/cassetta (vedi api/_cassetta.mjs e docs/progetti/RETE.md).
// Usa lo stesso spazio Vercel Blob delle segnalazioni (BLOB_READ_WRITE_TOKEN). Conserva solo dati cifrati con la
// chiave dello studio, per al massimo 7 giorni: il computer che li riceve li ritira e li cancella.
import { crea } from './_cassetta.mjs';
import { magazzinoBlob } from './_blob.mjs';

const H = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
async function servi(req) {
  const url = new URL(req.url);
  try {
    const corpo = req.method === 'POST' ? new Uint8Array(await req.arrayBuffer()) : null;
    const r = await crea({ store: magazzinoBlob() })({ metodo: req.method, url, corpo });
    if (r.bytes) return new Response(r.bytes, { status: r.stato, headers: { ...H, 'content-type': 'application/octet-stream' } });
    return new Response(JSON.stringify(r.dati), { status: r.stato, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
  } catch (e) {
    console.error('cassetta:', e?.message);
    return new Response(JSON.stringify({ errore: 'La cassetta dello studio non risponde: riprova tra poco.' }), { status: 502, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
  }
}
export const GET = servi, POST = servi;
