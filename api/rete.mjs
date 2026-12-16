// file360 · Rete dello studio su Vercel: /api/rete (vedi api/_rete-core.mjs e docs/progetti/RETE.md).
// I file non passano di qui: solo i messaggi cifrati per aprire il collegamento diretto tra due computer.
import { crea } from './_rete-core.mjs';
import { datiRedis, magazzinoRedis, magazzinoTcp, nomiRedis } from './_redis.mjs';

const H = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const risposta = (stato, dati) => new Response(JSON.stringify(dati), { status: stato, headers: H });

async function servi(req) {
  const d = datiRedis();
  // senza database collegato il servizio lo dice chiaramente, con i nomi (mai i valori) delle variabili che vede
  if (!d) {
    const visti = nomiRedis();
    return risposta(503, { servizio: 'file360-rete', errore: visti.length
      ? `Rete dello studio non ancora attiva: vedo ${visti.join(', ')} ma manca l’indirizzo completo del database. Su Vercel: Storage → il database → Connect Project, poi Deployments → Redeploy.`
      : 'Rete dello studio non ancora attiva su questo sito: su Vercel collega un database Redis al progetto (Storage → Create Database → Upstash for Redis → Connect Project), poi Deployments → Redeploy.' });
  }
  const host = new URL(req.url).host;
  const store = d.tipo === 'rest' ? magazzinoRedis(d) : magazzinoTcp(d.url);
  try {
    const { stato, dati } = await crea({ store })({ metodo: req.method, corpo: req.method === 'POST' ? await req.text() : '', host });
    return risposta(stato, dati);
  } catch (e) { console.error('rete:', e?.message); return risposta(502, { errore: 'Il database della rete non risponde: riprova tra poco.' }); }
  finally { store.chiudi?.(); }
}
export const GET = servi, POST = servi;
