// «Mostra lo schermo»: un computer dello studio mostra lo schermo a un collega, che lo vede dal vivo, indica e cerchia;
// chi condivide vede i segni nel riquadro «Dove indica» e ferma con un clic. Due browser veri, sito servito con la
// funzione /api/rete vera. Lo schermo di chi condivide è simulato (una tela animata): nelle prove automatiche il browser
// non può far scegliere uno schermo vero, il resto (invito cifrato, collegamento diretto, video, segni) è quello vero.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const PORTA = 8590 + Math.floor(Math.random() * 100), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const A = await chromium.launch(), B = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`✗ ${nome}\n   ${e.message.split('\n')[0]}`); } };
  const ctxA = await A.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true }), ctxB = await B.newContext({ viewport: { width: 1280, height: 800 }, bypassCSP: true });
  // lo «schermo» di A: una tela animata catturata come video (stesso tipo di flusso di getDisplayMedia)
  await ctxA.addInitScript(() => {
    window.__chiesto = 0;
    navigator.mediaDevices.getDisplayMedia = async () => {
      window.__chiesto++;
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); let f = 0;
      const giro = () => { x.fillStyle = '#f4f2ed'; x.fillRect(0, 0, 1280, 720); x.fillStyle = '#5b2eff'; x.fillRect(100 + (f++ % 200), 200, 300, 160); x.fillStyle = '#111'; x.font = '48px sans-serif'; x.fillText('Fattura n. 145', 520, 420); setTimeout(giro, 66); };
      giro(); return c.captureStream(15);
    };
  });
  const pa = await ctxA.newPage(), pb = await ctxB.newPage();
  for (const p of [pa, pb]) p.on('pageerror', e => console.log('  errore pagina:', e.message));
  await prova('due computer nella stessa rete, conversazione aperta', async () => {
    await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForSelector('.rt-crea', { timeout: 30000 });
    await pa.click('.rt-crea'); await pa.waitForSelector('.rt-codice .rt-cod'); const codice = (await pa.locator('.rt-codice .rt-cod').innerText()).trim();
    await pa.locator('.rt-codice button', { hasText: 'Fatto' }).click();
    await pb.goto(BASE + '/passa-file/'); await pb.waitForSelector('.pa-tab'); await pb.locator('.pa-tab', { hasText: 'Computer dello studio' }).click(); await pb.waitForSelector('.rt-in-cod');
    await pb.fill('.rt-in-cod', codice); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    await pa.waitForSelector('.ch-c .ch-dot.acceso', { timeout: 20000 });
    await pa.locator('.ch-c').filter({ has: pa.locator('.ch-dot.acceso') }).first().click(); await pa.waitForSelector('.ch-h h3');
    ok(await pa.locator('.ch-schermo').count() === 1, 'manca «Mostra lo schermo» nella conversazione');
  });
  await prova('B rifiuta: A lo sa e la barra sparisce, lo schermo non resta acceso', async () => {
    await pa.locator('.ch-schermo').click(); await pa.waitForSelector('.sc-barra', { timeout: 10000 });
    ok(/Aspetto che/.test(await pa.locator('.sc-b-t').innerText()), 'la barra non dice che aspetta');
    await pb.waitForSelector('.toast button:has-text("No")', { timeout: 20000 }); await pb.locator('.toast button', { hasText: 'No' }).click();
    await pa.waitForFunction(() => !document.querySelector('.sc-barra'), null, { timeout: 20000 });
  });
  await prova('B guarda: vede lo schermo di A dal vivo, A vede «Stai mostrando lo schermo a…» e il riquadro «Dove indica»', async () => {
    await pa.locator('.ch-schermo').click(); await pa.waitForSelector('.sc-barra');
    await pb.waitForSelector('.toast button:has-text("Guarda")', { timeout: 20000 }); await pb.locator('.toast button', { hasText: 'Guarda' }).click();
    await pb.waitForSelector('.sc[role=dialog]', { timeout: 10000 });
    await pb.waitForFunction(() => { const v = document.querySelector('.sc-video'); return v && v.videoWidth > 0 && !v.paused; }, null, { timeout: 25000 });
    // a piena risoluzione entro pochi secondi (il testo dello schermo deve leggersi)
    await pb.waitForFunction(() => document.querySelector('.sc-video').videoWidth === 1280, null, { timeout: 8000 }).catch(() => { });
    const dim = await pb.evaluate(() => { const v = document.querySelector('.sc-video'); return [v.videoWidth, v.videoHeight]; });
    ok(dim[0] === 1280 && dim[1] === 720, 'video non a piena risoluzione: ' + dim);
    ok(/In diretta/.test(await pb.locator('.sc-stato').innerText()), 'B non vede «In diretta»');
    await pa.waitForFunction(() => /Stai mostrando lo schermo a/.test(document.querySelector('.sc-b-t')?.textContent || ''), null, { timeout: 15000 });
    await pa.waitForSelector('.sc-mini', { timeout: 5000 });
    ok(await pa.evaluate(() => window.__chiesto) === 2, 'lo schermo è stato chiesto un numero di volte inatteso');
  });
  await prova('B indica e cerchia: A riceve il puntatore e il cerchio nel punto giusto dello schermo', async () => {
    const box = await pb.locator('.sc-video').boundingBox(), b = await pb.evaluate(() => SchermoUI._area(document.querySelector('.sc-video')));
    // un punto al 25% della larghezza e al 50% dell'altezza del contenuto
    const px = box.x + b.x + b.w * 0.25, py = box.y + b.y + b.h * 0.5;
    await pb.mouse.move(px - 20, py); await pb.mouse.move(px, py, { steps: 4 });
    await pa.waitForFunction(() => SchermoUI.barra?.ultimo?.k === 'punto', null, { timeout: 10000 });
    const p = await pa.evaluate(() => SchermoUI.barra.ultimo);
    ok(Math.abs(p.x - 0.25) < 0.02 && Math.abs(p.y - 0.5) < 0.02, `puntatore nel posto sbagliato: ${p.x}, ${p.y}`);
    await pb.locator('.sc-t[data-id=cerchia]').click();
    const cx = box.x + b.x + b.w * 0.6, cy = box.y + b.y + b.h * 0.3;
    await pb.mouse.move(cx, cy); await pb.mouse.down(); await pb.mouse.move(cx + b.w * 0.1, cy + b.h * 0.15, { steps: 6 }); await pb.mouse.up();
    await pa.waitForFunction(() => SchermoUI.barra?.ultimo?.k === 'cerchio', null, { timeout: 10000 });
    const k = await pa.evaluate(() => SchermoUI.barra.ultimo);
    ok(Math.abs(k.x0 - 0.6) < 0.02 && Math.abs(k.y0 - 0.3) < 0.02 && Math.abs(k.x1 - 0.7) < 0.02 && Math.abs(k.y1 - 0.45) < 0.02, 'cerchio nel posto sbagliato: ' + JSON.stringify(k));
    ok(await pa.evaluate(() => SchermoUI.barra.st.cerchi.length) >= 1, 'il cerchio non è nel riquadro «Dove indica»');
    // schermate per la revisione (SCHERMO_FOTO=cartella)
    if (process.env.SCHERMO_FOTO) { const D = process.env.SCHERMO_FOTO; require('fs').mkdirSync(D, { recursive: true });
      await pb.mouse.move(px, py); await pb.waitForTimeout(300);
      for (const t of ['light', 'dark']) { for (const p of [pa, pb]) await p.evaluate(x => { document.documentElement.dataset.theme = x; }, t); await pa.waitForTimeout(400);
        await pb.screenshot({ path: path.join(D, `guarda-${t}.png`) }); await pa.screenshot({ path: path.join(D, `condivido-${t}.png`) }); }
      for (const p of [pa, pb]) await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); }
  });
  await prova('contrasto (WCAG AA) della finestra di chi guarda, della barra e del riquadro di chi condivide, in tema chiaro e scuro', async () => {
    const AXE = require('fs').readFileSync(path.join(__dirname, '..', '..', 'tools', 'node', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
    const errori = [];
    for (const [p, sel] of [[pb, '.sc'], [pa, '.sc-barra'], [pa, '.sc-mini']]) for (const t of ['light', 'dark']) {
      await p.evaluate(x => { document.documentElement.dataset.theme = x; }, t); if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ content: AXE });
      const v = await p.evaluate(async s => (await axe.run({ include: [[s]], exclude: [['video'], ['canvas']] }, { runOnly: ['color-contrast', 'button-name', 'aria-allowed-attr'] })).violations.flatMap(v => v.nodes.map(n => v.id + ' ' + n.target.join(' '))), sel);
      errori.push(...v.map(x => `${sel} (${t}): ${x}`));
    }
    for (const p of [pa, pb]) await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    ok(!errori.length, errori.slice(0, 4).join(' | '));
  });
  await prova('A interrompe: lo schermo si ferma, B lo vede e la finestra si chiude da sola', async () => {
    await pa.locator('.sc-b-stop').click();
    await pa.waitForFunction(() => !document.querySelector('.sc-barra') && !document.querySelector('.sc-mini'), null, { timeout: 10000 });
    await pb.waitForFunction(() => /smesso|interrotto/.test(document.querySelector('.sc-stato')?.textContent || '') || !document.querySelector('.sc[role=dialog]'), null, { timeout: 15000 });
    await pb.waitForFunction(() => !document.querySelector('.sc[role=dialog]'), null, { timeout: 8000 });
  });
  await prova('di nuovo, e questa volta è B a chiudere: A smette di condividere da solo', async () => {
    await pa.locator('.ch-schermo').click();
    await pb.waitForSelector('.toast button:has-text("Guarda")', { timeout: 20000 }); await pb.locator('.toast button', { hasText: 'Guarda' }).last().click();
    await pb.waitForFunction(() => { const v = document.querySelector('.sc-video'); return v && v.videoWidth > 0; }, null, { timeout: 25000 });
    await pb.keyboard.press('Escape');
    await pb.waitForFunction(() => !document.querySelector('.sc[role=dialog]'), null, { timeout: 5000 });
    await pa.waitForFunction(() => !document.querySelector('.sc-barra'), null, { timeout: 15000 });
  });
  await A.close(); await B.close(); srv.kill();
  console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
