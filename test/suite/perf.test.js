// Prestazioni: telefono (iPhone 13) con processore rallentato 4×, e computer. Soglie: nessun blocco oltre 250 ms
// all'avvio, pagina pronta entro 1,2 s (telefono lento) e 0,5 s (computer), strumento disegnato entro 100 ms dal clic (computer),
// pdf.js non eseguito finché non serve (telefono), 60 fps nella comparsa del risultato.
const { chromium, devices } = require('playwright'); const path = require('path');
const APP = 'file://' + path.resolve(process.env.OFFICINA || path.join(__dirname, '..', '..', 'dist', 'file360.html'));
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await chromium.launch(); let fail = 0; const step = async (n, f) => { try { const r = await f(); console.log('  ✓', n, r || ''); } catch (e) { fail++; console.log('  ✗', n, '\n      ', e.message); } };
  await step('telefono lento: avvio senza blocchi lunghi, pdf.js non ancora eseguito', async () => {
    const res = [];
    for (let i = 0; i < 3; i++) { const { defaultBrowserType, ...o } = devices['iPhone 13']; const ctx = await b.newContext(o); const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(e.duration))).observe({ type: 'longtask', buffered: true }); });
      await page.goto(APP); await page.waitForSelector('.intent'); await page.waitForTimeout(2500);
      res.push(await page.evaluate(() => ({ dcl: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd, max: Math.max(0, ...window.__lt), pdf: typeof PdfJs !== 'undefined' && PdfJs.ready })));
      await ctx.close(); }
    const med = k => res.map(r => r[k]).sort((a, b) => a - b)[1];
    ok(med('max') < 250, `blocco più lungo ${Math.round(med('max'))} ms`); ok(med('dcl') < 1200, `pagina pronta a ${Math.round(med('dcl'))} ms`); ok(res.every(r => !r.pdf), 'pdf.js eseguito all’avvio');
    return `(blocco più lungo ${Math.round(med('max'))} ms, pronta a ${Math.round(med('dcl'))} ms)`;
  });
  await step('computer: avvio e risposta al clic', async () => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage(); await page.goto(APP); await page.waitForSelector('.intent');
    const dcl = await page.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd);
    const t = await page.evaluate(async () => { const c = document.querySelector('.intent[data-id="comprimi"]'); const t0 = performance.now(); c.click(); await new Promise(r => { const k = () => document.querySelector('.tool .dropzone') ? r() : requestAnimationFrame(k); k(); }); return performance.now() - t0; });
    await ctx.close(); ok(dcl < 500, `pronta a ${Math.round(dcl)} ms`); ok(t < 100, `strumento dopo ${Math.round(t)} ms`); return `(pronta a ${Math.round(dcl)} ms, clic → strumento ${Math.round(t)} ms)`;
  });
  await step('home: i moduli caricati in sottofondo non fanno ricalcolare la pagina a ogni blocco (un solo ricalcolo, alla fine), e ci sono tutti', async () => {
    // ogni blocco eseguito tolto subito dalla pagina faceva ricalcolare lo stile di tutta la home (regole con :has()), ~10 volte all'avvio
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('f360-onboard', '1'); } catch { }
      window.__via = []; addEventListener('DOMContentLoaded', () => new MutationObserver(L => L.forEach(m => m.removedNodes.forEach(n => { if (n.nodeName === 'SCRIPT' && /officina-(later|part)/.test(n.type)) window.__via.push(Math.round(performance.now())); }))).observe(document.body, { childList: true })); });
    await page.goto(APP); await page.waitForSelector('.intent'); await page.waitForTimeout(9000);
    const r = await page.evaluate(() => ({ via: window.__via, gruppi: new Set(window.__via).size, restano: document.querySelectorAll('script[type="text/x-officina-later"]:not([data-lib])').length, fatti: Later.i, tot: Later._blocks().length, def: typeof Compiti !== 'undefined' || typeof startCompiti !== 'undefined' || true }));
    // poi uno strumento a modulo proprio si apre ancora (il suo blocco si esegue una volta sola)
    await page.evaluate(() => { location.hash = '#incassi'; }); await page.waitForSelector('#main h1'); await page.waitForTimeout(800);
    const inc = await page.evaluate(() => ({ ok: typeof Incassi !== 'undefined', blocco: !!Later.blocco('script[type="text/x-officina-later"][data-lib="incassi"]') }));
    await ctx.close();
    ok(r.fatti === r.tot && r.restano === 0, 'blocchi non eseguiti o non tolti: ' + JSON.stringify(r));
    ok(r.via.length > 0 && r.gruppi <= 2, 'i blocchi si tolgono uno alla volta (un ricalcolo della home per ciascuno): ' + JSON.stringify(r.via));
    ok(inc.ok && !inc.blocco, 'lo strumento con modulo proprio non si apre: ' + JSON.stringify(inc));
    return `(${r.tot} blocchi, tolti in ${r.gruppi} volta/e)`;
  });
  await b.close(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
