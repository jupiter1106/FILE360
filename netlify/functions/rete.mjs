// file360 · Rete dello studio su Netlify: /api/rete (vedi netlify/rete-core.mjs e RETE.md).
// I file non passano di qui: solo i messaggi cifrati per aprire il collegamento diretto tra due computer.
import { getStore } from '@netlify/blobs';
import { crea } from '../rete-core.mjs';

export default async req => {
  const store = getStore({ name: 'file360-rete', consistency: 'strong' });
  const host = new URL(req.url).host;
  const { stato, dati } = await crea({ store })({ metodo: req.method, corpo: req.method === 'POST' ? await req.text() : '', host });
  return new Response(JSON.stringify(dati), { status: stato, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
};

export const config = { path: ['/api/rete', '/api/rete/'] };
