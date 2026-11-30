// file360 · Rete dello studio su Vercel: /api/rete (vedi netlify/rete-core.mjs e RETE.md).
// I file non passano di qui: solo i messaggi cifrati per aprire il collegamento diretto tra due computer.
import { crea } from '../netlify/rete-core.mjs';
import { datiRedis, magazzinoRedis } from './_redis.mjs';

const H = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const risposta = (stato, dati) => new Response(JSON.stringify(dati), { status: stato, headers: H });

async function servi(req) {
  const d = datiRedis();
  // senza magazzino collegato il servizio lo dice chiaramente (il resto del sito funziona lo stesso)
  if (!d) return risposta(503, { servizio: 'file360-rete', errore: 'Rete dello studio non ancora attiva su questo sito: manca il magazzino (Upstash for Redis) nel progetto Vercel.' });
  const host = new URL(req.url).host;
  try {
    const { stato, dati } = await crea({ store: magazzinoRedis(d) })({ metodo: req.method, corpo: req.method === 'POST' ? await req.text() : '', host });
    return risposta(stato, dati);
  } catch (e) { return risposta(502, { errore: 'Servizio della rete momentaneamente non raggiungibile.' }); }
}
export const GET = servi, POST = servi;
