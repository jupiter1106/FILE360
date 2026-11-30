// Server locale per provare la Rete dello studio: il sito compilato (dist/netlify, con le sue intestazioni) e
// /api/rete con la VERA funzione Netlify su un magazzino Blobs locale (@netlify/blobs/server) se c'è, altrimenti
// sullo stesso codice con un magazzino in memoria.   Uso: node test/rete_server.mjs PORTA
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SITO = path.join(ROOT, 'dist', 'netlify');
const porta = +process.argv[2] || 8790;
let api;
try {
  const { BlobsServer } = await import('@netlify/blobs/server');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blobs-')), bs = new BlobsServer({ directory: dir, token: 't', port: 0 });
  const { port } = await bs.start(), u = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: u, uncachedEdgeURL: u, siteID: 'prova', token: 't' })).toString('base64');
  const fn = (await import('../netlify/functions/rete.mjs')).default;
  api = async (req, body) => fn(new Request('http://127.0.0.1' + req.url, { method: req.method, body: req.method === 'POST' ? body : undefined }));
  console.log('rete: funzione Netlify con Blobs locale');
} catch (e) {
  const { crea, magazzinoMemoria } = await import('../netlify/rete-core.mjs'); const srv = crea({ store: magazzinoMemoria() });
  api = async (req, body) => { const r = await srv({ metodo: req.method, corpo: body, host: 'localhost' }); return new Response(JSON.stringify(r.dati), { status: r.stato, headers: { 'content-type': 'application/json' } }); };
  console.log('rete: magazzino in memoria (' + e.message.slice(0, 60) + ')');
}
const intest = {}; let blocco = null;
for (const l of fs.readFileSync(path.join(SITO, '_headers'), 'utf8').split('\n')) { if (/^\S/.test(l)) blocco = intest[l.trim()] = {}; else if (l.trim() && blocco) { const i = l.indexOf(':'); blocco[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } }
const tipi = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
// PONTE=1: il sito non ha il servizio (come su Vercel senza database) e i computer si incontrano su un servizio MQTT
// (qui uno finto, sullo stesso indirizzo: ws://…/mqtt)
const PONTE = process.env.PONTE === '1';
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (PONTE && (u.pathname === '/api/rete' || u.pathname === '/api/rete/')) { res.writeHead(503, { 'content-type': 'application/json' }); res.end(JSON.stringify({ servizio: 'file360-rete', errore: 'senza database' })); return; }
  if (u.pathname === '/api/rete' || u.pathname === '/api/rete/') {
    let body = ''; for await (const c of req) body += c;
    const r = await api(req, body); res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text()); return;
  }
  let f = path.join(SITO, decodeURIComponent(u.pathname)); if (!f.startsWith(SITO)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
  const h = { ...(intest['/*'] || {}) };
  // prove con un servizio MQTT vero su un'altra porta (Mosquitto): lo si ammette nella CSP solo qui
  if (process.env.PONTE_CSP && h['Content-Security-Policy']) h['Content-Security-Policy'] = h['Content-Security-Policy'].replace('connect-src ', 'connect-src ' + process.env.PONTE_CSP + ' ');
  res.writeHead(200, { ...h, 'content-type': tipi[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
if (PONTE) { const { ponteMqtt } = await import('./mqtt_ws.mjs'); ponteMqtt(server); console.log('rete: modalità ponte (MQTT locale su /mqtt)'); }
server.listen(porta, '127.0.0.1', () => console.log('pronto http://127.0.0.1:' + porta));
