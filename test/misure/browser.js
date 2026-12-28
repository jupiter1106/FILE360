// Misure nel browser (Chromium di Playwright) sul sito servito come da Vercel (server.js).
// Ogni scenario restituisce numeri (vedi metriche.js); misura.js li ripete e prende la mediana.
// Profili: «telefono» = schermo Pixel 5, processore 4× più lento, rete 4G lenta (1,6 Mbit/s, 150 ms, come Lighthouse);
// «computer» = 1440×900, processore e rete normali.
'use strict';
const { chromium, devices } = require('playwright');

const RETE_MOBILE = { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
const PROFILI = {
  telefono: { contesto: { ...devices['Pixel 5'] }, cpu: 4, rete: RETE_MOBILE },
  computer: { contesto: { viewport: { width: 1440, height: 900 } }, cpu: 1, rete: null },
};
const SCHEDA = id => `.intent[data-id="${id}"]:visible`;

// si salta la scelta iniziale (professione, animazioni): misura la home di chi torna, che è il caso di ogni giorno
const PREPARA = () => {
  try { localStorage.setItem('f360-onboard', '1'); } catch { }
  window.__lt = []; window.__ev = []; window.__sx = [];
  // home usabile: il fotogramma dopo che la scheda «Comprimi» costruita dal codice (con i suoi comportamenti) è nella
  // pagina. Si registra nella pagina stessa: aspettarla da fuori aggiungerebbe la latenza di Playwright (centinaia di ms
  // con il processore rallentato), che non è del prodotto
  // la scheda scritta nell'HTML dal prerender (tools/prerender.js) non conta: si legge mentre la pagina arriva, prima del
  // codice, e la si contava a volte sì e a volte no (computer: 115 o 330 ms a seconda del giro, 18/12/2026)
  window.__pronta = 0;
  new MutationObserver(() => { if (document.readyState === 'loading') return; const c = document.querySelector('.intent[data-id="comprimi"]'); if (c && c !== window.__scheda) { window.__scheda = c; requestAnimationFrame(() => { if (window.__scheda === c) window.__pronta = performance.now(); }); } })
    .observe(document, { childList: true, subtree: true });
  new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.interactionId) window.__ev.push(e.duration); })).observe({ type: 'event', durationThreshold: 16, buffered: true });
  const o = XMLHttpRequest.prototype.open, s = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u, a) { this.__sinc = a === false; return o.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () { const t = performance.now(); const r = s.apply(this, arguments); if (this.__sinc) window.__sx.push(performance.now() - t); return r; };
};

async function pagina(browser, profilo, { rete = true, sw = 'block' } = {}) {
  const P = PROFILI[profilo];
  const ctx = await browser.newContext({ ...P.contesto, serviceWorkers: sw });
  await ctx.addInitScript(PREPARA);
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Network.enable');
  if (P.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
  if (rete && P.rete) await cdp.send('Network.emulateNetworkConditions', P.rete);
  const metriche = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  return { ctx, page, cdp, metriche };
}
const homePronta = page => page.waitForSelector(SCHEDA('comprimi'), { timeout: 120000 });

/* ---------- avvio: prima visita (niente in memoria) e ritorno (service worker attivo) ---------- */
async function avvio(browser, base, profilo, visita) {
  const P = PROFILI[profilo];
  const ctx = await browser.newContext({ ...P.contesto, serviceWorkers: 'allow' });
  await ctx.addInitScript(PREPARA);
  if (visita === 'ritorno') {
    const p0 = await ctx.newPage(); await p0.goto(base + '/'); await homePronta(p0);
    await p0.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 60000 }).catch(() => p0.reload());
    await p0.waitForTimeout(4000); await p0.close();
  }
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  if (P.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
  if (P.rete) await cdp.send('Network.emulateNetworkConditions', P.rete);
  // alla prima visita contano anche i file che passano dal service worker: per la pagina il browser li dà a 0 byte, e lo
  // stesso pezzo da 136 KB contava o no a seconda che arrivasse prima o dopo la sua attivazione (28/12/2026: 552 KB
  // contro 394 con gli stessi file). Al ritorno invece vengono dalla memoria: contano solo quelli chiesti alla rete
  const dalSW = new Map();
  if (visita === 'prima') cdp.on('Network.responseReceived', e => { if (e.response.fromServiceWorker) dalSW.set(e.requestId, +(e.response.headers['content-length'] || e.response.headers['Content-Length'] || 0)); });
  let byte = 0; cdp.on('Network.loadingFinished', e => { byte += e.encodedDataLength || dalSW.get(e.requestId) || 0; });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await homePronta(page);
  // la scheda costruita dal codice (quella del prerender c'è già dall'inizio): si aspetta il fotogramma registrato
  await page.waitForFunction(() => window.__pronta > 0, null, { timeout: 30000 }).catch(() => {});
  const usabile = await page.evaluate(() => window.__pronta || performance.now());
  await page.waitForTimeout(P.cpu > 1 ? 6000 : 3000);
  const m = await page.evaluate(() => {
    const f = performance.getEntriesByName('first-contentful-paint')[0], lt = window.__lt;
    return { fcp: f ? f.startTime : 0, lungo: Math.max(0, ...lt.map(x => x[1])), tbt: lt.reduce((a, x) => a + Math.max(0, x[1] - 50), 0) };
  });
  const pm = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  await ctx.close();
  const k = `avvio.${profilo}_${visita}`;
  return { [`${k}.fcp_ms`]: m.fcp, [`${k}.usabile_ms`]: usabile, [`${k}.blocco_max_ms`]: m.lungo, [`${k}.tbt_ms`]: m.tbt,
    [`${k}.script_ms`]: pm.ScriptDuration * 1000, [`${k}.stile_ms`]: (pm.RecalcStyleDuration + pm.LayoutDuration) * 1000, [`${k}.scaricati_kb`]: byte / 1024 };
}

/* ---------- reattività: gesti di tutti i giorni sul telefono ---------- */
async function interazioni(browser, base) {
  const { ctx, page, metriche } = await pagina(browser, 'telefono', { rete: false });
  await page.goto(base + '/', { waitUntil: 'load' }); await homePronta(page); await page.waitForTimeout(8000);
  const out = {};
  const gesto = async (nome, fn, attesa) => {
    const a = await metriche(); await page.evaluate(() => { window.__ev = []; });
    await fn(); await page.waitForTimeout(attesa);
    const z = await metriche(), ev = await page.evaluate(() => window.__ev);
    out[`reattivita.${nome}.inp_ms`] = Math.max(0, ...ev);
    out[`reattivita.${nome}.stile_ms`] = (z.RecalcStyleDuration - a.RecalcStyleDuration + z.LayoutDuration - a.LayoutDuration) * 1000;
    out[`reattivita.${nome}.script_ms`] = (z.ScriptDuration - a.ScriptDuration) * 1000;
  };
  const q = page.locator('.home-search-input').first();
  await gesto('ricerca', () => q.pressSequentially('ridurre il peso', { delay: 60 }), 1500);
  await q.fill(''); await page.waitForTimeout(800);
  const c = page.locator(SCHEDA('comprimi')).first(); await c.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  await gesto('apri_strumento', () => c.click(), 2500);
  await gesto('torna_home', () => page.goBack(), 2500);
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(500);
  await gesto('scorrimento', async () => { for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(80); } }, 800);
  await ctx.close();
  return out;
}

/* ---------- memoria: andata e ritorno da uno strumento, ripetuti; si conta ciò che resta dopo la raccolta ---------- */
async function memoria(browser, base, giri = 20) {
  const { ctx, page, cdp, metriche } = await pagina(browser, 'computer', { rete: false });
  await cdp.send('HeapProfiler.enable');
  await page.goto(base + '/', { waitUntil: 'load' }); await homePronta(page); await page.waitForTimeout(4000);
  const conta = async () => { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(200); await cdp.send('HeapProfiler.collectGarbage'); const m = await metriche(); return { n: m.Nodes, a: m.JSEventListeners, h: m.JSHeapUsedSize }; };
  const ids = ['comprimi', 'ocr', 'word'];
  // due giri a vuoto: ciò che si crea una volta sola (moduli, cache che si riempiono) non è una perdita
  for (const id of [...ids, ...ids]) { const c = page.locator(SCHEDA(id)).first(); await c.scrollIntoViewIfNeeded(); await c.click(); await page.waitForTimeout(700); await page.goBack(); await page.waitForTimeout(700); }
  const andata = async n => { for (let g = 0; g < n; g++) { const id = ids[g % ids.length]; const c = page.locator(SCHEDA(id)).first(); await c.scrollIntoViewIfNeeded(); await c.click(); await page.waitForTimeout(700); await page.goBack(); await page.waitForTimeout(700); } };
  // la crescita per ritorno è la pendenza tra il 10° e il 10°+«giri» ritorno: ciò che si riempie una volta sola nei primi
  // usi (verificato: con 10 ritorni pesava 3 nodi e 9 KB «per ritorno» che con 30 sparivano) non è una perdita
  await andata(10); const a = await conta();
  await andata(giri); const z = await conta();
  await ctx.close();
  return { 'memoria.nodi_per_ritorno': (z.n - a.n) / giri, 'memoria.ascoltatori_per_ritorno': (z.a - a.a) / giri, 'memoria.heap_kb_per_ritorno': (z.h - a.h) / giri / 1024, 'memoria.nodi_dopo_10_ritorni': a.n };
}

/* ---------- primo tocco: telefono su rete mobile, si tocca uno strumento appena la home è usabile ---------- */
async function primoTocco(browser, base, id = 'word') {
  const { ctx, page } = await pagina(browser, 'telefono', { rete: true, sw: 'allow' });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  const c = page.locator(SCHEDA(id)).first(); await c.waitFor({ timeout: 120000 });
  await page.waitForFunction(() => typeof file360.initApp === 'function' && document.querySelector('.app'), null, { timeout: 120000 }).catch(() => { });
  await page.waitForTimeout(500);
  // l'istante in cui lo strumento compare si prende nella pagina (un osservatore), non con le domande periodiche di Playwright
  const t0 = await page.evaluate(() => { window.__tool = 0; new MutationObserver((_, o) => { if (document.querySelector('.tool')) { window.__tool = performance.now(); o.disconnect(); } }).observe(document.body, { childList: true, subtree: true }); return performance.now(); });
  await c.click({ noWaitAfter: true });
  const pronto = await page.waitForFunction(() => window.__tool, null, { timeout: 120000, polling: 50 }).then(h => h.jsonValue());
  await page.waitForTimeout(12000);   // il lavoro che segue il tocco (codice dello strumento) finisce entro questo tempo anche su rete lenta
  const r = await page.evaluate(t => ({ lt: window.__lt.filter(([s]) => s >= t - 50).map(x => x[1]), sx: window.__sx }), t0);
  await ctx.close();
  return { 'tocco.strumento_ms': pronto - t0, 'tocco.blocco_max_ms': Math.max(0, ...r.lt), 'tocco.bloccato_totale_ms': r.lt.reduce((a, x) => a + x, 0), 'tocco.xhr_sincrone': r.sx.length };
}

/* ---------- copertura: quanta parte del codice d'avvio e dello stile serve davvero alla home ---------- */
async function copertura(browser, base) {
  const { ctx, page } = await pagina(browser, 'computer', { rete: false });
  await page.coverage.startJSCoverage({ resetOnNavigation: false }); await page.coverage.startCSSCoverage({ resetOnNavigation: false });
  await page.goto(base + '/', { waitUntil: 'load' }); await homePronta(page); await page.waitForTimeout(5000);
  const js = await page.coverage.stopJSCoverage(), css = await page.coverage.stopCSSCoverage();
  // codice d'avvio: gli script che la pagina dichiara (modulo d'ingresso, modulepreload, classici), non le librerie pigre
  // né i moduli che arrivano dopo in sottofondo
  const avvio = new Set([...(await (await fetch(base + '/')).text()).matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="modulepreload"[^>]*\shref)="([^"]+\.js)"/g)].map(m => m[1]).filter(u => !/\/later-/.test(u)));
  let jt = 0, ju = 0, ct = 0, cu = 0;
  for (const e of js) {
    if (!avvio.has(new URL(e.url).pathname)) continue;
    const n = e.source.length, segni = new Uint8Array(n), rs = e.functions.flatMap(f => f.ranges).sort((a, b) => (a.startOffset - b.startOffset) || (b.endOffset - a.endOffset));
    for (const r of rs) segni.fill(r.count > 0 ? 1 : 0, r.startOffset, Math.min(r.endOffset, n));
    jt += n; for (let i = 0; i < n; i++) ju += segni[i];
  }
  for (const e of css) { if (!/\/assets\/style\./.test(e.url)) continue; ct += e.text.length; for (const r of e.ranges) cu += r.end - r.start; }
  await ctx.close();
  return { 'copertura.core_js_usato_pct': 100 * ju / jt, 'copertura.css_usato_pct': 100 * cu / ct };
}

/* ---------- riposo: home ferma, nessun lavoro in sottofondo; DOM e animazioni ---------- */
async function riposo(browser, base) {
  const { ctx, page, metriche } = await pagina(browser, 'computer', { rete: false });
  await page.goto(base + '/', { waitUntil: 'load' }); await homePronta(page); await page.waitForTimeout(8000);
  const a = await metriche(); await page.waitForTimeout(5000); const z = await metriche();
  const dom = await page.evaluate(() => {
    const anim = document.getAnimations(); let fuori = 0;
    for (const x of anim) { const t = x.effect && x.effect.target; if (!t || x.playState !== 'running' || x.effect.getTiming().iterations !== Infinity) continue; // fuori vista: né l'elemento né i suoi discendenti hanno un pezzo nello schermo (un contenitore di misura zero con i figli
      // posizionati, come i pezzi rotanti del logo, si vede eccome)
      const vede = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
      if (!(t.checkVisibility ? t.checkVisibility({ visibilityProperty: true }) : true) || !(vede(t) || [...t.querySelectorAll('*')].some(vede))) fuori++; }
    return { nodi: document.getElementsByTagName('*').length, svg: document.querySelectorAll('svg, svg *').length, fuori };
  });
  await ctx.close();
  return { 'riposo.lavoro_ms_in_5s': (z.TaskDuration - a.TaskDuration) * 1000, 'riposo.ricalcoli_in_5s': z.RecalcStyleCount - a.RecalcStyleCount,
    'dom.nodi_home': dom.nodi, 'dom.svg_home': dom.svg, 'dom.animazioni_infinite_fuori_vista': dom.fuori, 'dom.ascoltatori_home': a.JSEventListeners };
}

async function apri() { return chromium.launch(); }
module.exports = { apri, avvio, interazioni, memoria, primoTocco, copertura, riposo, pagina };
