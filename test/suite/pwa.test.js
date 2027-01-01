// App installabile (sito pubblicato): manifest con icone e «Apri con» per i PDF, service worker; senza rete l'app si apre
// lo stesso e gli strumenti lavorano. Serve dist/sito (python3 build.py --sito) con test/csp_server.py.
const { chromium, fx, finche } = require('../lib'); const { spawn } = require('child_process'); const path = require('path');
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  // porta in un intervallo solo suo: la batteria esegue le prove in parallelo
  const PORT = 8300 + Math.floor(Math.random() * 250), srv = spawn('python3', [path.join(__dirname, '..', 'csp_server.py'), String(PORT)], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(); let fail = 0;
  const step = async (name, fn) => { try { await fn(); console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n      ', String(e.message).split('\n')[0]); } };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  const base = `http://127.0.0.1:${PORT}/`;
  await page.goto(base); await page.waitForSelector('.intent, .tool-card');
  await step('manifest valido: nome, icone 192/512 e maskable, apre i PDF («Apri con»)', async () => {
    const m = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const j = await (await fetch(l.href)).json(); const ic = await Promise.all(j.icons.map(async i => (await fetch(i.src)).ok)); return { j, ic }; });
    ok(m.j.short_name === 'file360' && m.j.display === 'standalone' && m.ic.every(Boolean) && m.j.icons.some(i => i.purpose === 'maskable') && m.j.file_handlers?.[0]?.accept?.['application/pdf'], JSON.stringify(m).slice(0, 300));
  });
  await step('pagina di uno strumento: il codice preparato in sottofondo non si mette in coda davanti a quello dello strumento', async () => {
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p2 = await c2.newPage(), chiesti = [];
    let libera; const attesa = new Promise(r => { libera = r; });
    await p2.goto(base); await p2.waitForSelector('.intent');
    const suoi = { fondo: await p2.evaluate(() => window.OFFICINA_MODULI.sottofondo) };
    // i file dei moduli (non del nucleo) si fermano: finché lo strumento aspetta i suoi, nessun altro deve partire
    await c2.route('**/assets/m-parte.*', async r => { const u = new URL(r.request().url()).pathname; if (suoi.fondo.includes(u)) { chiesti.push(u); await attesa; } return r.continue(); });
    await p2.goto(base + 'comprimere-pdf/'); await finche(p2, () => window.file360 && document.querySelector('#main .tool[data-arriva]')); await p2.waitForTimeout(1500);
    const prima = chiesti.length; libera(); await p2.waitForSelector('#main .tool:not([data-arriva]) .dz-input', { state: 'attached' });
    await finche(p2, () => { const s = file360.carica.stato(); return s.sottofondo && s.pronti === s.sottofondo; }, null, { timeout: 30000 });
    await c2.close(); ok(prima > 0 && prima <= 10, `con lo strumento in attesa si chiedono ${prima} file del sottofondo`);
  });
  // la pagina di uno strumento aperta da un link con il codice dello strumento fermo in rete: «fermi» lo tiene, «via» lo lascia passare
  const conCodiceFermo = async (slug, dai) => {
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p2 = await c2.newPage();
    await p2.goto(base); await p2.waitForSelector('.intent'); const fondo = await p2.evaluate(() => window.OFFICINA_MODULI.sottofondo);
    let via; const attesa = new Promise(r => { via = r; });
    await c2.route('**/assets/m-*', async r => { if (fondo.includes(new URL(r.request().url()).pathname) && await attesa === 'cade') return r.abort(); return r.continue(); });
    await p2.addInitScript(() => { window.__salti = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { window.__salti += e.value; })).observe({ type: 'layout-shift', buffered: true }); });
    await p2.goto(base + slug + '/'); await finche(p2, () => window.file360?.Stato?.strumento && document.querySelector('#main .tool[data-arriva]'));
    try { await dai(p2, via); } finally { via(); await c2.close(); }
  };
  await step('pagina di uno strumento da un link: il riquadro del file è pronto prima del codice, e il file scelto intanto si apre', async () => {
    await conCodiceFermo('modificare-pdf', async (p2, via) => {
      const r = await p2.evaluate(() => ({ h1: document.querySelector('#main h1').textContent, passi: document.querySelectorAll('.seo-steps li').length, titolo: document.title, cornice: document.querySelector('.dz-wrap .pv-stage')?.offsetHeight || 0 }));
      ok(/Modifica/.test(r.h1) && r.passi > 1 && r.cornice > 100, 'pagina incompleta: ' + JSON.stringify(r));
      await p2.locator('#main .dz-input').setInputFiles(fx('contratto.pdf')); await p2.waitForSelector('.scrim.busy', { timeout: 10000 });
      ok(!(await p2.locator('#main .ws').count()), 'lo strumento è partito senza il suo codice');
      via(); await p2.waitForSelector('#main .ws .v-canvas', { timeout: 60000 });
    });
  });
  await step('il file scelto si apre senza aspettare il codice degli altri strumenti', async () => {
    const lenti = [];
    await Promise.all(['modificare-pdf', 'pdf-in-word', 'proteggere-pdf-password', 'oscurare-pdf'].map(async slug => {
      const c2 = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }), p2 = await c2.newPage(), err = [];
      p2.on('pageerror', e => err.push(e.message));
      await p2.addInitScript(() => { window.FILE360_SENZA_SOTTOFONDO = true; }); // il sottofondo non avanza da solo
      await p2.goto(base + slug + '/'); await p2.waitForSelector('#main .tool:not([data-arriva]) .dz-input', { state: 'attached' });
      await p2.locator('#main .dz-input').first().setInputFiles(fx('contratto.pdf')); await p2.waitForSelector('#main .ws', { timeout: 60000 });
      const s = await p2.evaluate(() => file360.carica.stato());
      if (err.length || !s.sottofondo || s.pronti > s.sottofondo / 2) lenti.push(`${slug}: ${s.pronti} moduli su ${s.sottofondo} ${err.join(' ')}`);
      await c2.close();
    }));
    ok(!lenti.length, lenti.join(' | '));
  });
  await step('anche il lavoro si fa senza aspettare il codice degli altri strumenti: Comprimi e PDF in Word danno il risultato', async () => {
    await Promise.all([['comprimere-pdf', 'pesante.pdf'], ['pdf-in-word', 'contratto.pdf']].map(async ([slug, file]) => {
      const c2 = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }), p2 = await c2.newPage(), err = [];
      p2.on('pageerror', e => err.push(e.message));
      await p2.addInitScript(() => { window.FILE360_SENZA_SOTTOFONDO = true; });
      await p2.goto(base + slug + '/'); await p2.waitForSelector('#main .tool:not([data-arriva]) .dz-input', { state: 'attached' });
      await p2.locator('#main .dz-input').first().setInputFiles(fx(file)); await p2.waitForSelector('#main .ws', { timeout: 60000 });
      await p2.locator('.tool .btn-run:not([disabled])').last().click();
      await finche(p2, () => !!document.querySelector('.modal.res') || (!document.querySelector('.scrim.busy') && file360.Flow.state().n > 1), null, { timeout: 60000 });
      const s = await p2.evaluate(() => file360.carica.stato()); await c2.close();
      ok(!err.length && s.sottofondo && s.pronti < s.sottofondo * 0.7, `${slug}: ${s.pronti} moduli su ${s.sottofondo} ${err.join(' ')}`);
    }));
  });
  await step('scheda toccata dalla home con il codice fermo in rete: prima la cornice, poi il riquadro del file senza aspettarlo', async () => {
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p2 = await c2.newPage();
    let via; const attesa = new Promise(r => { via = r; });
    await c2.route('**/assets/m-*', async r => { const a = await r.fetch(); if (/ as startImpagina\b/.test(await a.text())) await attesa; return r.fulfill({ response: a }); });
    try {
      await p2.goto(base, { waitUntil: 'commit' }); await p2.waitForSelector('.intent'); await finche(p2, () => window.file360?.openTool && document.querySelector('.app'));
      ok(!(await p2.evaluate(() => 'startImpagina' in window.file360)), 'il codice non è fermo: la prova non prova nulla');
      await p2.evaluate(() => { window.file360.openTool('impagina'); window.__cornice = !!document.querySelector('#main .tool[aria-busy]'); });
      ok(await p2.evaluate(() => window.__cornice), 'la cornice non risponde subito');
      await p2.waitForSelector('#main .tool[data-arriva] .dropzone', { timeout: 5000 });
      await p2.locator('#main .dz-input').setInputFiles(fx('contratto.pdf')); via(); await p2.waitForSelector('#main .ws', { timeout: 60000 });
    } finally { via(); await c2.unrouteAll({ behavior: 'ignoreErrors' }); await c2.close(); } // (una risposta ancora in arrivo non deve far cadere la prova)
  });
  await step('pagina di uno strumento da un link: arrivato il codice nulla si sposta e l’animazione parte', async () => {
    await conCodiceFermo('modificare-pdf', async (p2, via) => {
      const pos = () => p2.evaluate(() => ['.dropzone', '.pv', '.seo-tool'].map(q => { const r = document.querySelector('#main ' + q).getBoundingClientRect(); return [r.top, r.height].map(Math.round).join('+'); }).join(' '));
      const prima = await pos(); via(); await p2.waitForSelector('.dz-wrap .pv-scene [data-a]', { state: 'attached' }); await p2.waitForSelector('#main .tool:not([data-arriva])');
      const dopo = await pos(), salti = await p2.evaluate(() => window.__salti);
      ok(prima === dopo && salti < 0.01, `da ${prima} a ${dopo}, spostamenti ${salti}`);
    });
  });
  await step('pagina di uno strumento da un link: se il codice non arriva lo dice subito, con «Riprova»', async () => {
    await conCodiceFermo('pdf-in-word', async (p2, via) => {
      via('cade'); await p2.waitForSelector('#main .tool-attesa .btn', { timeout: 20000 });
      ok(/connessione/.test(await p2.locator('#main .tool-attesa').innerText()), await p2.locator('#main .tool-attesa').innerText());
    });
  });
  await step('il service worker si attiva e controlla la pagina', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('.intent, .tool-card');
    ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'la pagina non è controllata dal service worker');
    // il resto del codice si conserva appena la pagina è ferma: senza rete serve averlo tutto
    await finche(page, async () => { const t = await (await fetch('/sw.js')).text(), d = JSON.parse(t.match(/DOPO = (\[.*?\]);/)[1]);
      const c = await caches.open((await caches.keys()).find(k => /^file360-(?!ocr)/.test(k))); return (await Promise.all(d.map(u => c.match(u)))).every(Boolean); }, null, { timeout: 30000, ogni: 500 });
  });
  await step('senza rete: l’app si apre e Unisci lavora', async () => {
    await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.intent, .tool-card', { timeout: 20000 });
    await page.evaluate(() => { location.hash = 'unisci'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
    await page.locator('.tool .dz-input').first().setInputFiles([fx('contratto.pdf'), fx('appunti-2.pdf')]); await page.waitForSelector('.tool .btn-run:not([disabled])');
    await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
    await ctx.setOffline(false);
  });
  await step('senza rete: la pagina di uno strumento mai aperta prima si apre lo stesso', async () => {
    await ctx.setOffline(true); await page.goto(base + 'comprimere-pdf/'); await page.waitForSelector('.tool .dz-input', { state: 'attached', timeout: 20000 });
    ok(/Comprimi/.test(await page.locator('h1').first().textContent()), 'strumento sbagliato'); await ctx.setOffline(false);
  });
  await step('OCR senza rete dopo il primo uso (motore e lingua tenuti dal sito installato)', async () => {
    const read = async () => { await page.goto(base + 'modificare-pdf/'); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
      await page.locator('.tool .dz-input').first().setInputFiles([fx('scansione-firma.pdf')]); await page.waitForSelector('.ed-read.done', { timeout: 180000 }); };
    await read();                                        // prima volta, con la rete: il motore OCR si scarica e resta
    await ctx.setOffline(true); await read(); await ctx.setOffline(false);
  });
  await step('nessun errore', async () => { ok(!errs.length, errs.slice(0, 3).join(' | ')); });
  await b.close(); srv.kill(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
