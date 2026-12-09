// Banco dell'avvio del sito (dist/netlify, o SITO=cartella): un server locale che comprime come Vercel (brotli) e
// rispetta _headers; telefono medio (processore 4× più lento, 4G lento come Lighthouse: 1,6 Mbit/s, 150 ms) e computer;
// prima visita e ritorno (service worker). Misura: primo contenuto, pagina pronta (DOMContentLoaded), home utilizzabile
// (.intent a schermo e codice dell'avvio finito), blocchi lunghi, tempo del processore per file, byte scaricati,
// clic → strumento. Uso: node tools/banco_avvio.js [giri=3] [--profilo] [--json file]
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');
const SITO = process.env.SITO || path.join(__dirname, '..', 'dist', 'netlify');
const GIRI = +process.argv[2] || 3, PROFILO = process.argv.includes('--profilo');
const JOUT = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const tipi = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.gz': 'application/gzip' };
const intest = {}; let bl = null;
for (const l of fs.readFileSync(path.join(SITO, '_headers'), 'utf8').split('\n')) { if (/^\S/.test(l)) bl = intest[l.trim()] = {}; else if (l.trim() && bl) { const i = l.indexOf(':'); bl[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } }
const cache = new Map();
function servi(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(SITO, p); if (!f.startsWith(SITO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { f = path.join(SITO, p, 'index.html'); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } }
  const h = { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' };
  for (const [pat, v] of Object.entries(intest)) if (new RegExp('^' + pat.replace(/\*/g, '.*') + '$').test(p)) Object.assign(h, v);
  let b = fs.readFileSync(f);
  if (/br/.test(req.headers['accept-encoding'] || '') && /text|javascript|json|css|manifest|svg/.test(h['content-type'])) {
    if (!cache.has(f)) cache.set(f, zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }));
    b = cache.get(f); h['content-encoding'] = 'br';
  }
  res.writeHead(200, h); res.end(b);
}
const PROFILI = {
  telefono: { cpu: 4, rete: { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 }, vista: { width: 390, height: 844 }, mobile: true },
  computer: { cpu: 1, rete: null, vista: { width: 1440, height: 900 }, mobile: false },
};
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
(async () => {
  const srv = http.createServer(servi); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(); const tutto = {};
  for (const [nome, P] of Object.entries(PROFILI)) for (const visita of ['prima', 'ritorno']) {
    const giri = [];
    for (let g = 0; g < GIRI; g++) {
      const ctx = await b.newContext({ viewport: P.vista, isMobile: P.mobile, hasTouch: P.mobile, deviceScaleFactor: P.mobile ? 3 : 1, serviceWorkers: 'allow' });
      await ctx.addInitScript(() => { try { localStorage.setItem('f360-onboard', '1'); } catch { } window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true }); });
      if (visita === 'ritorno') {   // prima visita senza misure: il service worker si installa e tiene il codice
        const p0 = await ctx.newPage(); await p0.goto(BASE + '/'); await p0.waitForSelector('.intent', { timeout: 60000 });
        await p0.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60000 }).catch(() => p0.reload());
        await p0.waitForTimeout(4000); await p0.close();
      }
      const page = await ctx.newPage(); const c = await ctx.newCDPSession(page);
      await c.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
      await c.send('Network.enable'); if (P.rete) await c.send('Network.emulateNetworkConditions', P.rete);
      let byte = 0; c.on('Network.loadingFinished', e => { byte += e.encodedDataLength; });
      if (PROFILO) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start'); }
      await c.send('Performance.enable');
      await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForSelector('.intent', { timeout: 120000 });
      const usabile = await page.evaluate(() => performance.now());
      await page.waitForTimeout(P.mobile ? 6000 : 3000);
      let perFile = null;
      if (PROFILO) {
        const { profile } = await c.send('Profiler.stop'); const dt = {}; const per = new Map(profile.nodes.map(n => [n.id, n]));
        const tot = new Map(); profile.samples.forEach((id, i) => tot.set(id, (tot.get(id) || 0) + (profile.timeDeltas[i] || 0)));
        for (const [id, us] of tot) { const n = per.get(id); let u = n.callFrame.url || '(' + n.callFrame.functionName + ')'; u = u.replace(BASE, '').replace(/\.[0-9a-f]{10}\./, '.'); dt[u] = (dt[u] || 0) + us / 1000; }
        perFile = Object.fromEntries(Object.entries(dt).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => [k, Math.round(v)]));
      }
      const m = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const f = performance.getEntriesByName('first-contentful-paint')[0];
        const lt = window.__lt; return { fcp: f ? f.startTime : 0, dcl: n.domContentLoadedEventEnd, lungo: Math.max(0, ...lt.map(x => x[1])), tbt: lt.reduce((a, x) => a + Math.max(0, x[1] - 50), 0) }; });
      const pm = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
      // clic → strumento disegnato (Comprimi)
      const clic = await page.evaluate(async () => { const el = document.querySelector('.intent[data-id="comprimi"]') || document.querySelector('.intent'); const t0 = performance.now(); el.click();
        await new Promise(r => { const k = () => document.querySelector('.tool .dropzone, .tool .btn-run, #main h1') ? r() : requestAnimationFrame(k); k(); }); return performance.now() - t0; });
      giri.push({ fcp: m.fcp, dcl: m.dcl, usabile, lungo: m.lungo, tbt: m.tbt, script: pm.ScriptDuration * 1000, stile: (pm.RecalcStyleDuration + pm.LayoutDuration) * 1000, kb: byte / 1024, clic, perFile });
      await ctx.close();
    }
    const r = {}; for (const k of ['fcp', 'dcl', 'usabile', 'lungo', 'tbt', 'script', 'stile', 'kb', 'clic']) r[k] = Math.round(med(giri.map(x => x[k])));
    if (PROFILO) r.perFile = giri[Math.floor(giri.length / 2)].perFile;
    tutto[`${nome} · ${visita}`] = r;
    console.log(`${nome.padEnd(8)} ${visita.padEnd(7)}  primo contenuto ${String(r.fcp).padStart(5)} ms · pronta ${String(r.dcl).padStart(5)} ms · home usabile ${String(r.usabile).padStart(5)} ms · blocco max ${String(r.lungo).padStart(4)} ms · TBT ${String(r.tbt).padStart(5)} ms · script ${String(r.script).padStart(5)} ms · stile+layout ${String(r.stile).padStart(4)} ms · ${String(r.kb).padStart(5)} KB · clic→strumento ${r.clic} ms`);
    if (PROFILO) console.log('          per file (ms di processore):', JSON.stringify(r.perFile));
  }
  if (JOUT) fs.writeFileSync(JOUT, JSON.stringify(tutto, null, 1));
  await b.close(); srv.close();
})();
