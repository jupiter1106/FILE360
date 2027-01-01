// «Mostra lo schermo»: un computer dello studio mostra lo schermo a un collega, che lo vede dal vivo e dà indicazioni
// (puntatore, freccia, cerchio, penna, commento), ingrandisce, fa una foto; chi condivide vede i segni in «Dove indica»,
// mette in pausa e ferma con un clic. L'invito resta nella conversazione (si entra anche dopo), il collegamento caduto si
// rifà da solo, e si può chiedere a un collega di mostrare il suo schermo. Due browser veri, sito servito con la funzione
// /api/rete vera. Lo schermo di chi condivide è simulato (una tela animata): nelle prove automatiche il browser non può far
// scegliere uno schermo vero; tutto il resto (inviti cifrati, collegamento diretto, video, segni) è quello vero.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const PORTA = 8590 + Math.floor(Math.random() * 100), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const A = await chromium.launch(), B = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`✗ ${nome}\n   ${e.message.split('\n')[0]}`); } };
  const ctxA = await A.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true }), ctxB = await B.newContext({ viewport: { width: 1280, height: 800 }, bypassCSP: true, acceptDownloads: true });
  // lo «schermo» (di A e, per «Chiedi lo schermo», di chiunque): una tela animata catturata come video
  for (const c of [ctxA, ctxB]) await c.addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); let f = 0;
      const giro = () => { x.fillStyle = '#f4f2ed'; x.fillRect(0, 0, 1280, 720); x.fillStyle = '#5b2eff'; x.fillRect(100 + (f++ % 200), 200, 300, 160); x.fillStyle = '#111'; x.font = '48px sans-serif'; x.fillText('Fattura n. 145', 520, 420); setTimeout(giro, 66); };
      giro(); return c.captureStream(15);
    };
  });
  const pa = await ctxA.newPage(), pb = await ctxB.newPage();
  for (const p of [pa, pb]) p.on('pageerror', e => console.log('  errore pagina:', e.message));
  const video = () => pb.waitForFunction(() => { const v = document.querySelector('.sc-video'); return v && v.videoWidth > 0 && !v.paused; }, null, { timeout: 25000 });
  // un punto del contenuto (0..1) in coordinate dello schermo di B, con lo zoom attuale
  const punto = (x, y) => pb.evaluate(([x, y]) => { const v = document.querySelector('.sc-video'), r = v.getBoundingClientRect(), vw = v.videoWidth, vh = v.videoHeight, k = Math.min(r.width / vw, r.height / vh), w = vw * k, h = vh * k; return { x: r.left + (r.width - w) / 2 + x * w, y: r.top + (r.height - h) / 2 + y * h }; }, [x, y]);
  const ultimo = k => pa.waitForFunction(k => file360.SchermoUI.barra?.ultimo?.k === k, k, { timeout: 10000 }).then(() => pa.evaluate(() => file360.SchermoUI.barra.ultimo));
  const vicino = (a, b, m) => ok(Math.abs(a - b) < 0.02, `${m}: ${a} invece di ${b}`);
  await prova('due computer nella stessa rete, conversazione aperta su tutti e due', async () => {
    await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForSelector('.rt-crea', { timeout: 30000 });
    await pa.click('.rt-crea'); await pa.waitForSelector('.rt-codice .rt-cod'); const codice = (await pa.locator('.rt-codice .rt-cod').innerText()).trim();
    await pa.locator('.rt-codice button', { hasText: 'Fatto' }).click();
    await pb.goto(BASE + '/passa-file/'); await pb.waitForSelector('.rt-in-cod');
    await pb.fill('.rt-in-cod', codice); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    for (const p of [pa, pb]) { await p.waitForSelector('.ch-c .ch-dot.acceso', { timeout: 20000 }); await p.locator('.ch-c').filter({ has: p.locator('.ch-dot.acceso') }).first().click(); await p.waitForSelector('.ch-h h3'); }
    ok(await pa.locator('.ch-schermo').count() === 1 && await pa.locator('.ch-chiedi').count() === 1, 'mancano «Mostra lo schermo» o «Chiedi lo schermo»');
  });
  await prova('B rifiuta dall\'avviso: A lo sa, la barra sparisce e lo schermo non resta acceso', async () => {
    await pa.locator('.ch-schermo').click(); await pa.waitForSelector('.sc-barra', { timeout: 10000 });
    ok(/Aspetto che/.test(await pa.locator('.sc-b-t').innerText()), 'la barra non dice che aspetta');
    await pb.waitForSelector('.toast button:has-text("No")', { timeout: 20000 }); await pb.locator('.toast button', { hasText: 'No' }).click();
    await pa.waitForFunction(() => !document.querySelector('.sc-barra'), null, { timeout: 20000 });
  });
  await prova('l\'invito resta nella conversazione: B entra da «Guarda» quando vuole e vede lo schermo a piena risoluzione', async () => {
    await pa.locator('.ch-schermo').click(); await pa.waitForSelector('.sc-barra');
    await pb.waitForSelector('.ch-live-r button:has-text("Guarda")', { timeout: 20000 });
    ok(/sta mostrando lo schermo/.test(await pb.locator('.ch-live').innerText()), 'la scheda in cima alla conversazione non lo dice');
    await pb.waitForTimeout(1500);
    await pb.locator('.ch-live-r button', { hasText: 'Guarda' }).click();
    await pb.waitForSelector('.sc[role=dialog]', { timeout: 10000 }); await video();
    await pb.waitForFunction(() => document.querySelector('.sc-video').videoWidth === 1280, null, { timeout: 8000 }).catch(() => { });
    const dim = await pb.evaluate(() => { const v = document.querySelector('.sc-video'); return [v.videoWidth, v.videoHeight]; });
    ok(dim[0] === 1280 && dim[1] === 720, 'video non a piena risoluzione: ' + dim);
    ok(/In diretta/.test(await pb.locator('.sc-stato').innerText()), 'B non vede «In diretta»');
    await pa.waitForFunction(() => /Stai mostrando lo schermo a/.test(document.querySelector('.sc-b-t')?.textContent || ''), null, { timeout: 15000 });
    await pa.waitForSelector('.sc-mini', { timeout: 5000 });
  });
  await prova('«Dove indica» si sposta trascinandolo e resta dentro la finestra', async () => {
    const t = await pa.locator('.sc-mini-t').boundingBox(); await pa.mouse.move(t.x + 40, t.y + t.height / 2); await pa.mouse.down(); await pa.mouse.move(200, 500, { steps: 6 }); await pa.mouse.up();
    const r = await pa.locator('.sc-mini').boundingBox(); ok(r.x < 300 && r.y > 400 && r.y + r.height <= 900, 'riquadro non spostato: ' + JSON.stringify(r));
  });
  await prova('indicazioni: puntatore, freccia, cerchio, penna e commento arrivano ad A nel punto giusto', async () => {
    let p = await punto(0.25, 0.5); await pb.mouse.move(p.x - 20, p.y); await pb.mouse.move(p.x, p.y, { steps: 4 });
    let v = await ultimo('punto'); vicino(v.x, 0.25, 'puntatore x'); vicino(v.y, 0.5, 'puntatore y');
    const trascina = async (modo, a, b) => { await pb.locator(`.sc-t[data-id=${modo}]`).click(); const p0 = await punto(...a), p1 = await punto(...b); await pb.mouse.move(p0.x, p0.y); await pb.mouse.down(); await pb.mouse.move(p1.x, p1.y, { steps: 8 }); await pb.mouse.up(); };
    await trascina('freccia', [0.1, 0.1], [0.3, 0.4]); v = await ultimo('freccia'); vicino(v.x0, 0.1, 'freccia x0'); vicino(v.y1, 0.4, 'freccia y1');
    await trascina('cerchia', [0.6, 0.3], [0.7, 0.45]); v = await ultimo('cerchio'); vicino(v.x0, 0.6, 'cerchio x0'); vicino(v.y1, 0.45, 'cerchio y1');
    await trascina('penna', [0.4, 0.7], [0.55, 0.8]); v = await ultimo('penna'); ok(v.p.length >= 4, 'tratto di penna vuoto'); vicino(v.p[0], 0.4, 'penna inizio'); vicino(v.p[v.p.length - 2], 0.55, 'penna fine');
    await pb.locator('.sc-t[data-id=commento]').click(); p = await punto(0.8, 0.2); await pb.mouse.click(p.x, p.y);
    await pb.waitForSelector('.sc-nota-campo'); await pb.fill('.sc-nota-campo', 'Clicca qui, poi su Salva'); await pb.press('.sc-nota-campo', 'Enter');
    v = await ultimo('commento'); ok(v.testo === 'Clicca qui, poi su Salva', 'testo del commento diverso: ' + v.testo); vicino(v.x, 0.8, 'commento x');
    const st = await pa.evaluate(() => { const s = file360.SchermoUI.barra.st; return [s.frecce.length, s.cerchi.length, s.penne.length, s.commenti.length]; });
    ok(st.every(n => n >= 1), 'nel riquadro «Dove indica» manca un segno: ' + st);
  });
  await prova('commenti che restano: numerati sui due schermi, avviso del computer per chi condivide, si eliminano da tutte e due le parti', async () => {
    // per chi condivide: l'avviso del computer (sopra gli altri programmi) per ogni commento, finché non lo chiude o lo elimina
    await pa.evaluate(() => { const fatti = []; window.__avvisi = fatti; window.Notification = class { constructor(t, o) { this.t = t; this.o = o; this.chiuso = false; fatti.push(this); } close() { this.chiuso = true; } static get permission() { return 'granted'; } }; });
    await pb.locator('.sc-t[data-id=commento]').click();
    const scrivi = async (x, y, t) => { const p = await punto(x, y); await pb.mouse.click(p.x, p.y); await pb.waitForSelector('.sc-nota-campo'); await pb.fill('.sc-nota-campo', t); await pb.press('.sc-nota-campo', 'Enter'); };
    await scrivi(0.3, 0.3, 'Apri il menu File'); await scrivi(0.5, 0.6, 'Poi Salva con nome');
    await pa.waitForFunction(() => file360.SchermoUI.barra.st.commenti.length >= 3 && (window.__avvisi || []).length >= 2, null, { timeout: 10000 });
    const av = await pa.evaluate(() => window.__avvisi.map(n => [n.o.body, !!n.o.requireInteraction]));
    ok(av.some(a => a[0] === 'Poi Salva con nome' && a[1]), 'avviso del computer mancante o temporaneo: ' + JSON.stringify(av));
    await pb.waitForTimeout(3000);
    ok(await pb.locator('.sc-com .sc-com-r').count() >= 3 && await pa.locator('.sc-mini-com .sc-com-r').count() >= 3, 'i commenti non restano negli elenchi');
    // chi condivide elimina «Apri il menu File»: sparisce anche da chi guarda, e il suo avviso si chiude
    await pa.locator('.sc-mini-com .sc-com-r', { hasText: 'Apri il menu File' }).locator('button').click();
    await pb.waitForFunction(() => ![...document.querySelectorAll('.sc-com-r')].some(r => /Apri il menu File/.test(r.textContent)), null, { timeout: 8000 });
    ok(await pa.evaluate(() => window.__avvisi.find(n => n.o.body === 'Apri il menu File')?.chiuso), 'l\'avviso del commento eliminato è rimasto');
    // chi guarda elimina «Poi Salva con nome»: sparisce anche da chi condivide
    await pb.locator('.sc-com-r', { hasText: 'Poi Salva con nome' }).locator('button').click();
    await pa.waitForFunction(() => !file360.SchermoUI.barra.st.commenti.some(k => k.testo === 'Poi Salva con nome'), null, { timeout: 8000 });
    // il riquadro «Dove indica» si ingrandisce quasi a tutto schermo
    await pa.locator('.sc-mini [aria-label="Ingrandisci"]').click(); const r = await pa.locator('.sc-mini').boundingBox();
    ok(r.width > 1200 && r.height > 700, 'riquadro non ingrandito: ' + JSON.stringify(r));
    await pa.locator('.sc-mini [aria-label="Rimpicciolisci"]').click();
    await pb.locator('.sc-t[data-id=indica]').click();
  });
  await prova('zoom: la rotellina ingrandisce e il puntatore resta preciso sul contenuto ingrandito', async () => {
    await pb.locator('.sc-t[data-id=indica]').click();
    const c = await punto(0.5, 0.5); await pb.mouse.move(c.x, c.y); for (let i = 0; i < 4; i++) await pb.mouse.wheel(0, -250);
    await pb.waitForTimeout(200);
    const z = parseInt(await pb.locator('.sc-zl').innerText()); ok(z >= 200, 'zoom troppo basso: ' + z + '%');
    const p = await punto(0.55, 0.52); await pb.mouse.move(p.x - 10, p.y); await pb.mouse.move(p.x, p.y, { steps: 3 });
    const v = await ultimo('punto'); vicino(v.x, 0.55, 'puntatore con lo zoom x'); vicino(v.y, 0.52, 'puntatore con lo zoom y');
    await pb.locator('.sc-adatta').click(); ok((await pb.locator('.sc-zl').innerText()) === '100%', '«Adatta» non torna al 100%');
  });
  await prova('foto: B salva l\'istantanea a piena risoluzione, con i segni', async () => {
    const [dl] = await Promise.all([pb.waitForEvent('download'), pb.locator('[aria-label="Foto dello schermo"]').click()]);
    const b = fs.readFileSync(await dl.path());
    ok(b.slice(1, 4).toString() === 'PNG' && b.readUInt32BE(16) === 1280 && b.readUInt32BE(20) === 720, 'foto non valida o non a piena risoluzione');
    ok(/^schermo .+\.png$/.test(dl.suggestedFilename()), 'nome della foto: ' + dl.suggestedFilename());
  });
  await prova('pausa: A mette in pausa, B lo vede; A riprende e B torna in diretta', async () => {
    await pa.locator('.sc-b-pausa').click();
    await pb.waitForFunction(() => { const v = document.querySelector('.sc-velo'); return v && !v.hidden && /pausa/.test(v.textContent); }, null, { timeout: 8000 });
    ok(/pausa/.test(await pa.locator('.sc-b-t').innerText()), 'la barra di A non dice «in pausa»');
    await pa.locator('.sc-b-pausa').click();
    await pb.waitForFunction(() => document.querySelector('.sc-velo').hidden && /In diretta/.test(document.querySelector('.sc-stato').textContent), null, { timeout: 8000 });
  });
  await prova('collegamento caduto: si rifà da solo, nella stessa finestra', async () => {
    await pb.evaluate(() => { const x = file360.Rete.schermi.find(x => x.dir === 'in'); x.pc.close(); file360.Rete.guardaSchermo(x.tid); });
    await pb.waitForFunction(() => { const x = file360.Rete.schermi.find(x => x.dir === 'in'); return x && x.stato === 'in onda' && x.pc.connectionState === 'connected'; }, null, { timeout: 25000 });
    await video(); ok(await pb.locator('.sc[role=dialog]').count() === 1, 'si è aperta una seconda finestra');
  });
  await prova('B chiude e rientra da «Guarda» mentre A continua a mostrare lo schermo', async () => {
    await pb.evaluate(() => { window._vecchio = file360.Rete.schermi.find(x => x.dir === 'in'); });
    await pb.keyboard.press('Escape'); await pb.waitForFunction(() => !document.querySelector('.sc[role=dialog]'), null, { timeout: 5000 });
    // un «fine» rimasto in coda sul collegamento appena chiuso non deve cancellare l'invito (31/12: «Guarda» non rientrava più)
    ok(await pb.evaluate(() => { window._vecchio.dc.onmessage({ data: '{"k":"fine"}' }); return file360.Rete.inviti.length; }) === 1, 'il «fine» arrivato dopo la chiusura ha cancellato l\'invito');
    ok(await pa.locator('.sc-barra').count() === 1, 'chiudendo B, A ha smesso di condividere');
    await pb.waitForSelector('.ch-live-r button:has-text("Guarda")', { timeout: 10000 }); await pb.locator('.ch-live-r button', { hasText: 'Guarda' }).click(); const t0 = Date.now();
    // rientrare rifà il collegamento diretto come «Chiedi lo schermo» accettato: stesso tempo massimo (con le altre prove
    // in corso i 15 s non bastavano, il rientro arrivava dopo)
    await pb.waitForSelector('.sc[role=dialog]', { timeout: 25000 }); await video();
    // prima ogni rientro aspettava 3 s a vuoto gli indirizzi dei due computer; margine largo perché gira con le altre prove
    ok(Date.now() - t0 < 3000 || process.env.CI, `il rientro ha richiesto ${Date.now() - t0} ms`);
  });
  await prova('A interrompe: B lo vede, la finestra si chiude da sola e la scheda sparisce dalla conversazione', async () => {
    await pa.locator('.sc-b-stop').click();
    await pa.waitForFunction(() => !document.querySelector('.sc-barra') && !document.querySelector('.sc-mini'), null, { timeout: 10000 });
    await pb.waitForFunction(() => !document.querySelector('.sc[role=dialog]'), null, { timeout: 15000 });
    await pb.waitForFunction(() => !document.querySelector('.ch-live-r'), null, { timeout: 15000 });
  });
  await prova('«Chiedi lo schermo»: B chiede, A accetta dalla conversazione e lo schermo si apre da solo su B', async () => {
    await pb.locator('.ch-chiedi').click();
    await pa.waitForSelector('.ch-live-r button:has-text("Mostra")', { timeout: 20000 });
    ok(/vuole vedere il tuo schermo/.test(await pa.locator('.ch-live').innerText()), 'A non vede la richiesta nella conversazione');
    await pa.locator('.ch-live-r button', { hasText: 'Mostra' }).click();
    await pb.waitForSelector('.sc[role=dialog]', { timeout: 25000 }); await video();
    await pa.locator('.sc-b-stop').click(); await pb.waitForFunction(() => !document.querySelector('.sc[role=dialog]'), null, { timeout: 15000 });
  });
  await prova('«Chiedi lo schermo» rifiutato: B lo sa', async () => {
    await pb.locator('.ch-chiedi').click();
    await pa.waitForSelector('.ch-live-r button:has-text("Non ora")', { timeout: 20000 }); await pa.locator('.ch-live-r button', { hasText: 'Non ora' }).click();
    await pb.waitForSelector('.toast:has-text("non può mostrarti lo schermo")', { timeout: 15000 });
  });
  await prova('contrasto (WCAG AA) e nomi dei controlli: finestra di chi guarda, barra, riquadro e conversazione, chiaro e scuro', async () => {
    await pa.locator('.ch-schermo').click(); await pb.waitForSelector('.ch-live-r button:has-text("Guarda")', { timeout: 20000 });
    for (const t of ['light', 'dark']) { await pb.evaluate(x => { document.documentElement.dataset.theme = x; }, t); }
    const AXE = fs.readFileSync(path.join(__dirname, '..', '..', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
    const controlla = async (p, sel, t) => { await p.evaluate(x => { document.documentElement.dataset.theme = x; }, t); await p.waitForTimeout(450); if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ content: AXE });
      return (await p.evaluate(async s => (await axe.run({ include: [[s]], exclude: [['video'], ['canvas']] }, { runOnly: ['color-contrast', 'button-name', 'aria-allowed-attr', 'label'] })).violations.flatMap(v => v.nodes.map(n => v.id + ' ' + n.target.join(' ') + ' ' + JSON.stringify(n.any[0]?.data || {}).slice(0, 160))), sel)).map(x => `${sel} (${t}): ${x}`); };
    const errori = [];
    for (const t of ['light', 'dark']) errori.push(...await controlla(pb, '.ch-live', t));
    await pb.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pb.locator('.ch-live-r button', { hasText: 'Guarda' }).click(); await video(); await pa.waitForSelector('.sc-mini', { timeout: 15000 });
    for (const [p, sel] of [[pb, '.sc'], [pa, '.sc-barra'], [pa, '.sc-mini'], [pa, '.ch-main']]) for (const t of ['light', 'dark']) errori.push(...await controlla(p, sel, t));
    if (process.env.SCHERMO_FOTO) { const D = process.env.SCHERMO_FOTO; fs.mkdirSync(D, { recursive: true });
      for (const t of ['light', 'dark']) { for (const p of [pa, pb]) await p.evaluate(x => { document.documentElement.dataset.theme = x; }, t);
        await pb.locator('.sc-t[data-id=freccia]').click(); const a0 = await punto(0.3, 0.75), a1 = await punto(0.42, 0.6); await pb.mouse.move(a0.x, a0.y); await pb.mouse.down(); await pb.mouse.move(a1.x, a1.y, { steps: 6 }); await pb.mouse.up();
        await pb.locator('.sc-t[data-id=commento]').click(); const q = await punto(0.62, 0.3); await pb.mouse.click(q.x, q.y); await pb.fill('.sc-nota-campo', 'Qui: Salva con nome'); await pb.press('.sc-nota-campo', 'Enter'); await pa.waitForTimeout(600);
        await pb.screenshot({ path: path.join(D, `guarda-${t}.png`) }); await pa.screenshot({ path: path.join(D, `condivido-${t}.png`) }); } }
    for (const p of [pa, pb]) await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pa.locator('.sc-b-stop').click();
    ok(!errori.length, errori.slice(0, 4).join(' | '));
  });
  await A.close(); await B.close(); srv.kill();
  console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
