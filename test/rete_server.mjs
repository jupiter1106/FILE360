import crypto from 'node:crypto';
// Server locale per provare la Rete dello studio: il sito compilato (dist/netlify, con le sue intestazioni) e
// /api/rete con la VERA funzione Netlify su un magazzino Blobs locale (@netlify/blobs/server) se c'è, altrimenti
// sullo stesso codice con un magazzino in memoria.   Uso: node test/rete_server.mjs PORTA
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SITO = process.env.SITO || path.join(ROOT, 'dist', 'netlify');
const porta = +process.argv[2] || 8790;
let api;
try {
  const { BlobsServer } = await import('@netlify/blobs/server');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blobs-')); process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { } }); process.on('SIGTERM', () => process.exit(0)); const bs = new BlobsServer({ directory: dir, token: 't', port: 0 });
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
// Segnalazioni: la VERA funzione Vercel (api/segnala.mjs) con un finto Vercel Blob sullo stesso server (/__blob),
// che risponde come l'API vera (versione 13) e controlla token, versione e accesso privato
const BLOB = new Map(), BLOBLOG = [];
process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_negozio1_segreto';
process.env.VERCEL_BLOB_API_URL = `http://127.0.0.1:${porta}/__blob`;
process.env.VERCEL_BLOB_FILE_URL = `http://127.0.0.1:${porta}/__blobfile/`;
const segnala = (await import('../api/segnala.mjs')).POST, cassetta = (await import('../api/cassetta.mjs')).POST;
// SENZA_CASSETTA=1: il sito senza spazio Blob (la coda resta sul computer di chi manda, come prima)
if (process.env.SENZA_CASSETTA === '1') delete process.env.BLOB_READ_WRITE_TOKEN;
const FOGLIO = { pezzi: new Map(), righe: [], eco: new Map(), n: 0 };
async function corpoDi(req) { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c); }
async function finto(req, res, u) {
  const ok = req.headers.authorization === 'Bearer vercel_blob_rw_negozio1_segreto';
  if (!ok) { res.writeHead(403); return res.end('{"error":{"message":"token"}}'); }
  if (u.pathname.startsWith('/__blobfile/')) { const p = u.pathname.slice(12).split('/').map(decodeURIComponent).join('/'); const x = BLOB.get(p); if (!x) { res.writeHead(404); return res.end(); } res.writeHead(200); return res.end(x.b); }
  if (req.headers['x-api-version'] !== '13' || req.headers['x-vercel-blob-store-id'] !== 'negozio1') { res.writeHead(400); return res.end('{"error":{"message":"api"}}'); }
  if (req.method === 'PUT') {
    if (req.headers['x-vercel-blob-access'] !== 'private') { res.writeHead(400); return res.end('{"error":{"message":"Cannot use public access on a private store"}}'); }
    const p = u.searchParams.get('pathname'), b = await corpoDi(req); BLOB.set(p, { b, t: new Date().toISOString() }); BLOBLOG.push(['put', p, b.length]);
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ url: `http://127.0.0.1:${porta}/__blobfile/${p.split('/').map(encodeURIComponent).join('/')}`, pathname: p }));
  }
  if (req.method === 'POST' && u.pathname.endsWith('/delete')) { const { urls } = JSON.parse(await corpoDi(req)); for (const x of urls) BLOB.delete(x.split('/__blobfile/')[1].split('?')[0].split('/').map(decodeURIComponent).join('/')); res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
  const pre = u.searchParams.get('prefix') || '';
  res.writeHead(200, { 'content-type': 'application/json' });
  return res.end(JSON.stringify({ hasMore: false, blobs: [...BLOB.entries()].filter(([p]) => p.startsWith(pre)).map(([p, x]) => ({ pathname: p, size: x.b.length, uploadedAt: x.t, url: `http://127.0.0.1:${porta}/__blobfile/${p.split('/').map(encodeURIComponent).join('/')}` })) }));
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/__blob')) return finto(req, res, u);
  // finto Apps Script del foglio Google (tools/segnalazioni-foglio.gs): stesso protocollo, compreso il rinvio 302
  if (u.pathname === '/__foglio' && req.method === 'POST') {
    let r; try { r = JSON.parse((await corpoDi(req)).toString()); } catch { r = {}; }
    let esito;
    if (r.segreto !== 'segreto-di-prova') esito = { errore: 'non autorizzato' };
    else if (r.azione === 'parte') { FOGLIO.pezzi.set(r.id + '-' + r.n, Buffer.from(r.dati, 'base64')); esito = { ok: true }; }
    else if (r.azione === 'chiudi') { const files = (r.scheda.files || []).map(f => ({ nome: f.nome, b: Buffer.concat(f.parti.map(n => FOGLIO.pezzi.get(r.id + '-' + n) || Buffer.alloc(0))) })); FOGLIO.righe.push({ codice: r.codice, ...r.scheda, files: files.map(f => ({ nome: f.nome, size: f.b.length, sha: crypto.createHash('sha256').update(f.b).digest('hex') })) }); esito = { ok: true, codice: r.codice }; }
    else esito = { errore: 'azione sconosciuta' };
    const k = String(++FOGLIO.n); FOGLIO.eco.set(k, esito);
    res.writeHead(302, { location: `http://127.0.0.1:${porta}/__foglio/eco?k=${k}` }); return res.end();
  }
  if (u.pathname === '/__foglio/eco') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(FOGLIO.eco.get(u.searchParams.get('k')) || { errore: 'eco' })); }
  if (u.pathname === '/__test/foglio') { process.env.FILE360_SEGNALAZIONI_FOGLIO = `http://127.0.0.1:${porta}/__foglio`; process.env.FILE360_SEGNALAZIONI_SEGRETO = (await corpoDi(req)).toString() || 'segreto-di-prova'; res.writeHead(200); return res.end('ok'); }
  if (u.pathname === '/__test/foglio-righe') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(FOGLIO.righe)); }
  if (u.pathname === '/__test/chiave') { process.env.FILE360_SEGNALAZIONI_CHIAVE = (await corpoDi(req)).toString(); res.writeHead(200); return res.end('ok'); }
  if (u.pathname === '/__test/blob') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify([...BLOB.entries()].map(([p, x]) => ({ p, b64: x.b.toString('base64') })))); }
  if (u.pathname === '/api/cassetta' || u.pathname === '/api/cassetta/') {
    const body = req.method === 'POST' ? await corpoDi(req) : undefined;
    const r = await cassetta(new Request('http://127.0.0.1' + req.url, { method: req.method, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  if (u.pathname === '/api/segnala' || u.pathname === '/api/segnala/') {
    const body = req.method === 'POST' ? await corpoDi(req) : undefined;
    const r = await segnala(new Request('http://127.0.0.1' + req.url, { method: req.method, body, headers: req.headers }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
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
