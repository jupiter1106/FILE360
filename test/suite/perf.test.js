// Prestazioni: telefono (iPhone 13) con processore rallentato 4×, e computer. Soglie: nessun blocco oltre 250 ms
// all'avvio, pagina pronta entro 1,2 s (telefono lento) e 0,5 s (computer), strumento disegnato entro 100 ms dal clic (computer),
// pdf.js non eseguito finché non serve (telefono), 60 fps nella comparsa del risultato.
// PERF_BASE=…/file360.html: confronto con quella build (main) alternando le misure sulla stessa macchina.
const { chromium, devices } = require('playwright'); const path = require('path');
const APP = 'file://' + path.resolve(process.env.OFFICINA || path.join(__dirname, '..', '..', 'dist', 'file360.html'));
const BASE = process.env.PERF_BASE ? 'file://' + path.resolve(process.env.PERF_BASE) : null;   // build di confronto (main)
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await chromium.launch(); let fail = 0; const step = async (n, f) => { try { const r = await f(); console.log('  ✓', n, r || ''); } catch (e) { fail++; console.log('  ✗', n, '\n      ', e.message); } };
  // misure di una pagina (APP o la base di confronto): telefono lento e computer
  const telefono = async app => { const { defaultBrowserType, ...o } = devices['iPhone 13']; const ctx = await b.newContext(o); const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addInitScript(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(e.duration))).observe({ type: 'longtask', buffered: true }); });
    await page.goto(app); await page.waitForSelector('.intent'); await page.waitForTimeout(2500);
    const r = await page.evaluate(() => ({ dcl: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd, max: Math.max(0, ...window.__lt), pdf: typeof file360.PdfJs !== 'undefined' && file360.PdfJs.ready }));
    await ctx.close(); return r; };
  const computer = async app => { const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage(); await page.goto(app); await page.waitForSelector('.intent');
    const dcl = await page.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd);
    const t = await page.evaluate(async () => { const c = document.querySelector('.intent[data-id="comprimi"]'); const t0 = performance.now(); c.click(); await new Promise(r => { const k = () => document.querySelector('.tool .dropzone') ? r() : requestAnimationFrame(k); k(); }); return performance.now() - t0; });
    await ctx.close(); return { dcl, t }; };
  // senza base: mediana di 3 contro le soglie fisse. Con PERF_BASE (la build di main, vedi tools/base-main.sh): 5 misure
  // alternate fra le due versioni sulla stessa macchina; passa chi sta sotto la soglia OPPURE non è più lento di main
  // oltre il 15% (+10 ms di rumore). Su macchine lente le soglie fisse sono rosse anche su main: il confronto dice se è peggiorato.
  const misura = async f => { const n = BASE ? 5 : 3, qui = [], base = [];
    for (let i = 0; i < n; i++) { qui.push(await f(APP)); if (BASE) base.push(await f(BASE)); }
    const med = (l, k) => l.map(r => r[k]).sort((x, y) => x - y)[n >> 1];
    return { qui, med: k => med(qui, k), base: k => BASE ? med(base, k) : null }; };
  const entro = (m, k, soglia, cosa) => { const v = m.med(k), bv = m.base(k);
    ok(v < soglia || (bv != null && v <= bv * 1.15 + 10), `${cosa} ${Math.round(v)} ms (soglia ${soglia}${bv != null ? `, main ${Math.round(bv)} ms` : ''})`);
    return `${Math.round(v)} ms` + (bv != null ? ` / main ${Math.round(bv)}` : ''); };
  await step('telefono lento: avvio senza blocchi lunghi, pdf.js non ancora eseguito', async () => {
    const m = await misura(telefono);
    const r = [entro(m, 'max', 250, 'blocco più lungo'), entro(m, 'dcl', 1200, 'pagina pronta a')]; ok(m.qui.every(r => !r.pdf), 'pdf.js eseguito all’avvio');
    return `(blocco più lungo ${r[0]}, pronta a ${r[1]})`;
  });
  await step('computer: avvio e risposta al clic', async () => {
    const m = await misura(computer);
    const r = [entro(m, 'dcl', 500, 'pronta a'), entro(m, 't', 100, 'strumento dopo')];
    return `(pronta a ${r[0]}, clic → strumento ${r[1]})`;
  });
  await step('home: i moduli caricati in sottofondo non fanno ricalcolare la pagina a ogni blocco (un solo ricalcolo, alla fine), e ci sono tutti', async () => {
    // ogni blocco eseguito tolto subito dalla pagina faceva ricalcolare lo stile di tutta la home (regole con :has()), ~10 volte all'avvio
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('f360-onboard', '1'); } catch { }
      window.__via = []; addEventListener('DOMContentLoaded', () => new MutationObserver(L => L.forEach(m => m.removedNodes.forEach(n => { if (n.nodeName === 'SCRIPT' && /file360-mod|officina-part/.test(n.type)) window.__via.push(Math.round(performance.now())); }))).observe(document.body, { childList: true })); });
    await page.goto(APP); await page.waitForSelector('.intent'); await page.waitForTimeout(9000);
    const r = await page.evaluate(() => ({ via: window.__via, gruppi: new Set(window.__via).size, ...file360.carica.stato() }));
    // poi uno strumento a modulo proprio si apre ancora (il suo blocco si esegue una volta sola)
    await page.evaluate(() => { location.hash = '#incassi'; }); await page.waitForSelector('#main h1'); await page.waitForTimeout(800);
    const inc = await page.evaluate(() => ({ ok: typeof file360.Incassi !== 'undefined', ...file360.carica.stato() }));
    await ctx.close();
    ok(r.pronti === r.sottofondo, 'moduli in sottofondo non tutti pronti: ' + JSON.stringify(r));
    ok(r.via.length > 0 && r.gruppi <= 2, 'i blocchi si tolgono uno alla volta (un ricalcolo della home per ciascuno): ' + JSON.stringify(r.via));
    ok(inc.ok && inc.moduli > r.moduli, 'lo strumento con modulo proprio non si apre: ' + JSON.stringify(inc));
    return `(${r.sottofondo} moduli, tolti in ${r.gruppi} volta/e)`;
  });
  await b.close(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
