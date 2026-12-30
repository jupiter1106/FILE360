// Server locale del sito compilato che risponde come Vercel: comprime in brotli, applica le intestazioni di _headers
// (CSP compresa) e serve index.html per le cartelle. Usato dal banco di misura (test/misure/misura.js).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');

const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.gz': 'application/gzip', '.woff2': 'font/woff2', '.xml': 'application/xml' };

function intestazioni(sito) {
  const out = {}; let blocco = null; const f = path.join(sito, '_headers');
  if (!fs.existsSync(f)) return out;
  for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    if (/^\S/.test(l)) blocco = out[l.trim()] = {};
    else if (l.trim() && blocco) { const i = l.indexOf(':'); blocco[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  }
  return out;
}

/** Avvia il server su una porta libera. → { base, chiudi() } */
async function avvia(sito) {
  sito = path.resolve(sito);
  const regole = Object.entries(intestazioni(sito)).map(([pat, h]) => [new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), h]);
  const compressi = new Map();
  const srv = http.createServer((req, res) => {
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
    let f = path.join(sito, p);
    if (!f.startsWith(sito)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    const h = { 'content-type': TIPI[path.extname(f)] || 'application/octet-stream' };
    for (const [re, v] of regole) if (re.test(p)) Object.assign(h, v);
    let corpo = fs.readFileSync(f);
    if (/\bbr\b/.test(req.headers['accept-encoding'] || '') && /text|javascript|json|css|manifest|svg|xml/.test(h['content-type'])) {
      if (!compressi.has(f)) compressi.set(f, zlib.brotliCompressSync(corpo, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }));
      corpo = compressi.get(f); h['content-encoding'] = 'br';
    }
    h['content-length'] = corpo.length;
    res.writeHead(200, h); res.end(corpo);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, chiudi: () => new Promise(r => srv.close(r)) };
}

module.exports = { avvia };
