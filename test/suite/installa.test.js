// «Installa l'app»: un pulsante ben visibile in alto solo dove si può installare e solo se file360 non è già installata
// su questo dispositivo; dopo l'installazione sparisce e nel menu laterale compaiono data e ora («Installata su questo
// dispositivo il … alle …»). Se il browser propone di nuovo l'installazione (app tolta), il pulsante torna.
// iPhone: le istruzioni in tre passaggi; con «L'ho aggiunta» il pulsante e l'invito in home non compaiono più.
// Si prova sul sito compilato (dist/netlify), dove l'app è installabile.
const path = require('path');
const { spawn } = require('child_process');
const { chromium, devices } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
const PORTA = 8990 + Math.floor(Math.random() * 40), BASE = `http://127.0.0.1:${PORTA}`;

(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n')[0]}`); } };
  // la proposta del browser (beforeinstallprompt), come la manda Chrome quando l'app è installabile e non installata
  const proponi = (page, esito = 'accepted') => page.evaluate(es => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__chiesto = (window.__chiesto || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: es }); dispatchEvent(e); }, esito);
  const errori = [];

  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'it-IT', timezoneId: 'Europe/Rome' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errori.push(m.text()); });
  page.on('pageerror', e => errori.push(e.message));
  await page.goto(BASE + '/'); await page.waitForFunction(() => typeof file360.Installa !== 'undefined' && document.querySelector('.home'));

  await prova('senza proposta del browser (es. Firefox) il pulsante non c’è', async () => {
    ok(await page.locator('#inst-btn').count() === 1, 'pulsante non creato');
    ok(await page.locator('#inst-btn').isHidden(), 'il pulsante si vede anche dove non si può installare');
  });
  await prova('con la proposta del browser: pulsante «Installa l’app» ben visibile in alto, e la riga nel menu', async () => {
    await proponi(page);
    await page.waitForSelector('#inst-btn:not([hidden])', { timeout: 3000 });
    const bb = await page.locator('#inst-btn').boundingBox(), top = await page.locator('.topbar').boundingBox();
    ok(bb.y >= top.y && bb.y + bb.height <= top.y + top.height, 'il pulsante non è nella barra in alto');
    ok((await page.locator('#inst-btn').innerText()).includes('Installa l’app'), 'testo del pulsante: ' + await page.locator('#inst-btn').innerText());
    const sfondo = await page.locator('#inst-btn').evaluate(e => getComputedStyle(e).backgroundColor);
    ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(sfondo), 'il pulsante non risalta (sfondo trasparente)');
    await page.click('#menu-btn'); await page.waitForSelector('.drawer.open');
    ok(await page.locator('.drawer .dr-inst-go', { hasText: 'Installa l’app' }).count() === 1, 'nel menu manca «Installa l’app»');
    await page.keyboard.press('Escape');
  });
  await prova('dopo l’installazione il pulsante sparisce e il menu dice «Installata su questo dispositivo il … alle …»', async () => {
    await page.click('#inst-btn');
    await page.waitForSelector('#inst-btn[hidden]', { state: 'attached', timeout: 3000 });
    ok(await page.evaluate(() => window.__chiesto) === 1, 'non ha chiesto al browser di installare');
    await page.click('#menu-btn'); await page.waitForSelector('.drawer.open .dr-inst.ok');
    const t = await page.locator('.drawer .dr-inst.ok').innerText();
    ok(/Installata su questo dispositivo/.test(t) && /Il \d{1,2} [a-z]+ \d{4} alle \d\d:\d\d/.test(t), 'riga del menu: ' + t);
    const oggi = await page.evaluate(() => new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }));
    ok(t.includes(oggi), `la data non è oggi (${oggi}): ${t}`);
    ok(await page.locator('.drawer .dr-inst-go').count() === 0, 'nel menu si propone ancora di installare');
    await page.keyboard.press('Escape');
    await page.reload(); await page.waitForFunction(() => typeof file360.Installa !== 'undefined' && document.querySelector('.home'));
    ok(await page.locator('#inst-btn').isHidden(), 'ricaricata la pagina, il pulsante torna');
  });
  await prova('anche se si installa dal menu del browser (appinstalled) la data è quella giusta', async () => {
    await page.evaluate(() => { localStorage.removeItem('file360-installata'); dispatchEvent(new Event('appinstalled')); });
    const v = await page.evaluate(() => JSON.parse(localStorage.getItem('file360-installata')));
    ok(v && Math.abs(Date.now() - v.t) < 10000 && !v.stima, 'data non salvata: ' + JSON.stringify(v));
  });
  await prova('app tolta: il browser la propone di nuovo, il pulsante torna e la data si cancella', async () => {
    await proponi(page);
    await page.waitForSelector('#inst-btn:not([hidden])', { timeout: 3000 });
    ok(await page.evaluate(() => localStorage.getItem('file360-installata')) === null, 'la data dell’installazione tolta è rimasta');
  });
  await prova('telefono stretto: il pulsante resta, ridotto all’icona, senza allargare la barra', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const bb = await page.locator('#inst-btn').boundingBox();
    ok(bb && bb.width <= 40, 'largo ' + bb?.width);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la barra va oltre lo schermo');
  });
  await ctx.close();

  await prova('iPhone: istruzioni in tre passaggi; con «L’ho aggiunta» pulsante e invito in home spariscono', async () => {
    const c2 = await b.newContext({ ...devices['iPhone 13'], locale: 'it-IT' });
    const p2 = await c2.newPage();
    p2.on('pageerror', e => errori.push(e.message));
    await p2.goto(BASE + '/'); await p2.waitForFunction(() => typeof file360.Installa !== 'undefined' && document.querySelector('.home'));
    await p2.waitForSelector('#inst-btn:not([hidden])', { timeout: 3000 });
    await p2.locator('#inst-btn').tap();
    await p2.waitForSelector('.inst-passi li');
    ok(await p2.locator('.inst-passi li').count() === 3, 'passaggi: ' + await p2.locator('.inst-passi li').count());
    ok((await p2.locator('.inst-passi').innerText()).includes('Aggiungi alla schermata Home'), 'istruzioni sbagliate');
    await p2.locator('button', { hasText: 'L’ho aggiunta' }).tap();
    await p2.waitForSelector('#inst-btn[hidden]', { state: 'attached', timeout: 3000 });
    ok(await p2.locator('.inst-tip').count() === 0, 'l’invito in home è rimasto');
    await c2.close();
  });

  await prova('Windows con l’app installata: nel menu «Tasto destro sugli ZIP», istruzioni e script da scaricare', async () => {
    const w = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'it-IT', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
    const p = await w.newPage(); p.on('pageerror', e => errori.push('windows: ' + e.message));
    await p.addInitScript(() => localStorage.setItem('file360-installata', JSON.stringify({ t: Date.now(), come: 'pulsante' })));
    await p.goto(BASE + '/'); await p.waitForFunction(() => typeof file360.Installa !== 'undefined' && document.querySelector('.home'));
    await p.click('#menu-btn'); await p.waitForSelector('.drawer.open');
    const riga = p.locator('.drawer .dr-row', { hasText: 'Tasto destro sugli ZIP' });
    ok(await riga.count() === 1, 'manca la riga nel menu');
    await riga.click();
    const link = p.locator('a[download="file360-tasto-destro.cmd"]'); await link.waitFor();
    ok(await link.getAttribute('href') === '/windows/file360-tasto-destro.cmd', 'indirizzo dello script');
    const r = await p.request.get(BASE + '/windows/file360-tasto-destro.cmd');
    ok(r.ok() && (await r.text()).includes('#==PS==#'), 'lo script non si scarica dal sito');
    await w.close();
    // fuori da Windows la riga non c'è
    const l = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'it-IT' }), q = await l.newPage();
    await q.addInitScript(() => localStorage.setItem('file360-installata', JSON.stringify({ t: Date.now(), come: 'pulsante' })));
    await q.goto(BASE + '/'); await q.waitForFunction(() => typeof file360.Installa !== 'undefined' && document.querySelector('.home'));
    await q.click('#menu-btn'); await q.waitForSelector('.drawer.open');
    ok(await q.locator('.drawer .dr-inst.ok').count() === 1 && await q.locator('.drawer .dr-row', { hasText: 'Tasto destro' }).count() === 0, 'la riga compare anche fuori da Windows');
    await l.close();
  });
  await prova('nessun errore in console', async () => { ok(!errori.length, errori.slice(0, 3).join(' | ')); });
  await b.close(); srv.kill();
  console.log(fallito ? `\n${fallito} FALLITI` : '\ninstalla: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
