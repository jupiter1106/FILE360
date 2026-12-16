// file360 · Segnalazioni e idee su Vercel: /api/segnala (vedi docs/progetti/SEGNALAZIONI.md).
// Due modi, a scelta di chi pubblica il sito:
// - foglio Google (FILE360_SEGNALAZIONI_FOGLIO = indirizzo dell'Apps Script, FILE360_SEGNALAZIONI_SEGRETO): ogni
//   segnalazione diventa una riga del foglio, gli allegati vanno in una cartella di Drive (api/_foglio.mjs);
// - cifrato (FILE360_SEGNALAZIONI_CHIAVE + uno spazio Vercel Blob): dati cifrati nel browser, letti dalla pagina
//   «Segnalazioni ricevute» (api/_segnala.mjs).
import { crea, leggiChiavi } from './_segnala.mjs';
import { creaFoglio } from './_foglio.mjs';
import { magazzinoBlob } from './_blob.mjs';

const H = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-f360-ts, x-f360-firma', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
async function servi(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  const url = new URL(req.url);
  const foglio = (process.env.FILE360_SEGNALAZIONI_FOGLIO || '').trim(), segreto = (process.env.FILE360_SEGNALAZIONI_SEGRETO || '').trim();
  const store = foglio ? null : magazzinoBlob(), chiavi = foglio ? null : leggiChiavi(process.env.FILE360_SEGNALAZIONI_CHIAVE);
  try {
    const corpo = req.method === 'POST' ? new Uint8Array(await req.arrayBuffer()) : null;
    const r = await (foglio ? creaFoglio({ url: foglio, segreto }) : crea({ store, chiavi }))({ metodo: req.method, url, corpo, testa: { 'x-f360-ts': req.headers.get('x-f360-ts'), 'x-f360-firma': req.headers.get('x-f360-firma') } });
    if (r.bytes) return new Response(r.bytes, { status: r.stato, headers: { ...H, 'content-type': 'application/octet-stream' } });
    return new Response(JSON.stringify(r.dati), { status: r.stato, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
  } catch (e) {
    console.error('segnala:', e?.message);
    return new Response(JSON.stringify({ errore: e?.dalFoglio ? 'Il foglio delle segnalazioni ha rifiutato l\'invio: ' + e.message : 'Lo spazio delle segnalazioni non risponde: riprova tra poco.' }), { status: 502, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
  }
}
export const GET = servi, POST = servi, OPTIONS = servi;
