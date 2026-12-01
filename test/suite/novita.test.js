// Novità e cronologia delle versioni: chi usava già file360 vede le novità una volta; chi arriva ora no;
// la cronologia si apre dal piè di pagina, dal menu laterale e da #novita, con tutte le versioni da Officina PDF in poi.
const L = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await L.chromium.launch(); let fallito = 0;
  const prova = async (nome, f) => { try { await f(); console.log('  ✓ ' + nome); } catch (e) { fallito++; console.log('  ✗ ' + nome + '\n     ' + e.message.split('\n')[0]); } };
  await prova('chi arriva per la prima volta non vede finestre', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(2500);
    ok(!(await page.locator('.nv-pop').count()), 'novità a un utente nuovo');
    ok(await page.evaluate(() => localStorage.getItem('file360.versioneVista') === VERSIONI[0].v), 'versione non segnata'); await ctx.close();
  });
  await prova('chi aveva già usato file360 vede le novità una volta sola, poi la cronologia completa', async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    await page.addInitScript(() => { if (!localStorage.getItem('file360.versioneVista')) { localStorage.setItem('file360.ribbonTab', 'home'); localStorage.setItem('file360.versioneVista', '1.9'); } });
    await page.goto(L.APP); await page.waitForSelector('.nv-pop', { timeout: 8000 });
    const t = await page.locator('.nv-pop').innerText(); const ult = await page.evaluate(() => VERSIONI[0]); ok(/Novità/.test(t) && t.includes(ult.nome) && t.includes(ult.punti[0].slice(0, 40)), 'contenuto: ' + t.slice(0, 80));
    await page.locator('.nv-pop button', { hasText: 'Tutte le versioni' }).click(); await page.waitForSelector('.nv-lista');
    const n = await page.locator('.nv-v').count(); ok(n >= 8, 'versioni elencate: ' + n);
    const lista = await page.locator('.nv-lista').innerText(); ok(/Officina PDF/.test(lista) && /30 novembre 2026/.test(lista), 'manca l’inizio o la data');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    // (con file:// il browser di prova non conserva localStorage tra un caricamento e l'altro: si ripete il controllo dell'avvio)
    await page.evaluate(() => Novita.controlla()); await page.waitForTimeout(400);
    ok(!(await page.locator('.nv-pop').count()), 'le novità si ripresentano'); await ctx.close();
  });
  await prova('dal piè di pagina e con #novita si apre la cronologia', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(1500);
    await page.locator('.foot-nv').click(); await page.waitForSelector('.nv-lista'); await page.keyboard.press('Escape');
    await page.goto(L.APP.split('#')[0] + '#novita'); await page.waitForSelector('.nv-lista', { timeout: 8000 }); await ctx.close();
  });
  await prova('dal menu laterale: «Versioni e novità» con la versione attuale apre la cronologia completa', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(1200);
    await page.locator('#menu-btn, .topbar .icon-btn').first().click(); await page.waitForSelector('.drawer.open');
    const voce = page.locator('.drawer .dr-row', { hasText: 'Versioni e novità' });
    const ult = await page.evaluate(() => VERSIONI[0].v + ' ' + VERSIONI[0].nome);
    ok((await voce.innerText()).includes(ult), 'la voce non dice la versione attuale: ' + ult);
    await voce.click(); await page.waitForSelector('.nv-lista');
    ok((await page.locator('.nv-v').count()) >= 8 && !(await page.locator('.drawer.open').count()), 'cronologia o menu'); await ctx.close();
  });
  await b.close(); console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
