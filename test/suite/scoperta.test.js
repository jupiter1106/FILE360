// Scoperta: bollini «Nuovo» e «Aggiornato» (solo per ciò che è arrivato dopo la tua ultima visita), la riga che spiega
// cosa è cambiato (una volta sola), il «Lo sapevi?» in home (mai durante il lavoro, al massimo uno al giorno, spegnibile).
const L = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await L.chromium.launch(); let fallito = 0;
  const prova = async (nome, f) => { try { await f(); console.log('  ✓ ' + nome); } catch (e) { fallito++; console.log('  ✗ ' + nome + '\n     ' + e.message.split('\n')[0]); } };
  // con file:// il browser di prova non conserva localStorage tra un caricamento e l'altro: lo stato si prepara una volta
  const apri = async (stato = {}, view = 'desk1440') => {
    const { defaultBrowserType, ...opts } = L.VIEW[view];
    const ctx = await b.newContext(opts); const page = await ctx.newPage(); const errori = [];
    page.on('pageerror', e => errori.push(e.message));
    await ctx.addInitScript(s => { window.FILE360_RETE_PONTI = []; if (!sessionStorage.getItem('pronto')) { sessionStorage.setItem('pronto', '1'); for (const k in s) localStorage.setItem(k, s[k]); } }, stato);
    await page.goto(L.APP); await page.waitForSelector('#main .orb-hero', { timeout: 10000 }); await page.waitForTimeout(600);
    return { ctx, page, errori };
  };
  const bollini = page => page.evaluate(() => [...new Set([...document.querySelectorAll('.nuovo-b')].map(x => x.dataset.id + ':' + x.textContent))].sort().join(' '));
  const torna = async page => { await page.evaluate(() => { location.hash = ''; }); await page.waitForSelector('#main .orb-hero'); await page.waitForTimeout(400); };

  await prova('chi arriva per la prima volta non vede bollini né suggerimenti', async () => {
    const { page, ctx, errori } = await apri();
    ok(!(await page.locator('.nuovo-b').count()), 'bollini a un utente nuovo: ' + await bollini(page));
    await page.evaluate(() => Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), '«Lo sapevi?» prima di aver usato qualcosa');
    ok(!errori.length, errori[0]); await ctx.close();
  });

  await prova('chi torna dalla 2.9 vede «Nuovo» solo su ZIP e «Aggiornato» su ciò che usa ed è cambiato', async () => {
    const { page, ctx, errori } = await apri({ 'file360.versioneVista': '2.9', 'officina-recents': JSON.stringify(['modifica', 'comprimi', 'word']) });
    await page.locator('.nv-pop button', { hasText: 'Ho capito' }).click(); await page.waitForTimeout(400);
    const atteso = await page.evaluate(() => {
      const i = VERSIONI.findIndex(x => x.v === '2.9'), dopo = VERSIONI.slice(0, i), uso = ['modifica', 'comprimi', 'word'];
      const nuovi = new Set(dopo.flatMap(x => x.strumenti || [])), cambiati = new Set();
      for (const x of dopo) for (const p of x.punti) for (const id of [].concat(p[2] || [])) if (uso.includes(id) && !(x.strumenti || []).includes(id)) cambiati.add(id);
      return [...[...nuovi].map(id => id + ':Nuovo'), ...[...cambiati].map(id => id + ':Aggiornato')].sort().join(' ');
    });
    const visti = await bollini(page);
    ok(visti === atteso && /dividizip:Nuovo/.test(visti) && /modifica:Aggiornato/.test(visti), `bollini «${visti}», attesi «${atteso}»`);
    // la barra laterale degli strumenti porta lo stesso bollino
    await page.evaluate(() => { location.hash = 'comprimi'; }); await page.waitForSelector('.tool .toolhead');
    ok(await page.locator('.rail-btn .nuovo-b[data-id="dividizip"]').count() || !(await page.locator('.rail-btn').count()), 'manca il bollino nella barra');
    ok(!(await page.locator('.sc-agg').count()), 'riga «Aggiornato» su uno strumento non cambiato');
    ok(!errori.length, errori[0]); await ctx.close();
  });

  await prova('aprendo uno strumento aggiornato una riga spiega cosa è cambiato, una volta sola; poi il bollino sparisce', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': '2.9', 'officina-recents': JSON.stringify(['modifica']) });
    await page.locator('.nv-pop button', { hasText: 'Ho capito' }).click();
    await page.evaluate(() => { location.hash = 'modifica'; }); await page.waitForSelector('.tool .toolhead');
    const riga = page.locator('.sc-agg'); ok(await riga.count() === 1, 'manca la riga');
    const t = await riga.innerText(), cambi = await page.evaluate(() => Scoperta.cambi('modifica'));
    ok(/Aggiornato il \d+ \w+: ecco cosa puoi fare ora/.test(t) && cambi.length && t.includes(cambi[0].testo.slice(0, 40)), 'testo: ' + t.slice(0, 120));
    ok(await page.locator('.sc-agg li').count() === Math.min(3, cambi.length), 'punti nella riga');
    ok(await page.evaluate(() => document.activeElement?.closest('.sc-agg') == null), 'la riga ruba il fuoco');
    await torna(page);
    ok(!(await page.locator('.nuovo-b[data-id="modifica"]').count()), 'il bollino «Aggiornato» resta dopo la lettura');
    await page.evaluate(() => { location.hash = 'modifica'; }); await page.waitForSelector('.tool .toolhead'); await page.waitForTimeout(300);
    ok(!(await page.locator('.sc-agg').count()), 'la riga si ripresenta');
    await torna(page); await page.evaluate(() => { location.hash = 'dividizip'; }); await page.waitForSelector('.tool .toolhead');
    ok(!(await page.locator('.sc-agg').count()), 'riga «Aggiornato» alla prima apertura di uno strumento nuovo');
    await torna(page); ok(!(await page.locator('.nuovo-b[data-id="dividizip"]').count()), '«Nuovo» resta dopo il primo uso'); await ctx.close();
  });

  await prova('«Lo sapevi?»: in home, una volta al giorno, con il pulsante che porta allo strumento', async () => {
    const ultima = await (async () => { const { page, ctx } = await apri(); const v = await page.evaluate(() => VERSIONI[0].v); await ctx.close(); return v; })();
    const { page, ctx, errori } = await apri({ 'file360.versioneVista': ultima, 'officina-recents': JSON.stringify(['comprimi', 'unisci']) });
    await page.evaluate(() => Scoperta.forse(10)); await page.waitForSelector('.sc-pop', { timeout: 3000 });
    const t = await page.locator('.sc-pop').innerText();
    ok(/Lo sapevi\?/.test(t) && /Non mostrarli più/.test(t), 'contenuto: ' + t.slice(0, 100));
    const k = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('file360.scoperta')); return Object.keys(s.s)[0]; });
    ok(k && !['comprimi', 'unisci'].includes(k), 'suggerisce ciò che già usi: ' + k);
    const box = await page.locator('.sc-pop').boundingBox(), vp = page.viewportSize();
    ok(box.x + box.width <= vp.width && box.y + box.height <= vp.height && box.width <= 420, 'fuori posto: ' + JSON.stringify(box));
    await page.locator('.sc-pop .btn.primary, .sc-pop .btn-primary, .sc-pop button.primary').last().click();
    await page.waitForTimeout(600);
    ok(!(await page.locator('.sc-pop').count()), 'il suggerimento resta aperto');
    if (!k.startsWith('f:')) ok(await page.evaluate(id => location.hash === '#' + id, k), 'non porta allo strumento ' + k);
    await torna(page); await page.evaluate(() => Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), 'secondo suggerimento nello stesso giorno');
    ok(!errori.length, errori[0]); await ctx.close();
  });

  await prova('«Lo sapevi?» mai durante il lavoro né insieme alle novità; «Non mostrarli più» lo spegne', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': '2.9', 'officina-recents': JSON.stringify(['comprimi']) });
    await page.waitForSelector('.nv-pop', { timeout: 8000 });
    await page.evaluate(() => Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), 'suggerimento sopra le novità');
    await page.locator('.nv-pop button', { hasText: 'Ho capito' }).click(); await page.waitForTimeout(300);
    await page.evaluate(() => Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), 'suggerimento nel giorno delle novità');
    await ctx.close();
    const ultima = await (async () => { const { page: p, ctx: c } = await apri(); const v = await p.evaluate(() => VERSIONI[0].v); await c.close(); return v; })();
    const x = await apri({ 'file360.versioneVista': ultima, 'officina-recents': JSON.stringify(['comprimi']) });
    await x.page.evaluate(() => { location.hash = 'comprimi'; }); await x.page.waitForSelector('.tool .toolhead');
    await x.page.evaluate(() => Scoperta.forse(10)); await x.page.waitForTimeout(400);
    ok(!(await x.page.locator('.sc-pop').count()), 'suggerimento con uno strumento aperto');
    await torna(x.page); await x.page.evaluate(() => Scoperta.forse(10)); await x.page.waitForSelector('.sc-pop');
    // cambiare pagina lo chiude
    await x.page.evaluate(() => { location.hash = 'unisci'; }); await x.page.waitForTimeout(400);
    ok(!(await x.page.locator('.sc-pop').count()), 'il suggerimento resta cambiando pagina');
    await torna(x.page);
    await x.page.evaluate(() => Scoperta.mostra()); await x.page.waitForSelector('.sc-pop');
    await x.page.locator('.sc-pop button', { hasText: 'Non mostrarli più' }).click(); await x.page.waitForTimeout(300);
    const s = await x.page.evaluate(() => JSON.parse(localStorage.getItem('file360.scoperta')));
    ok(s.basta === true && !(await x.page.locator('.sc-pop').count()), 'non si spegne');
    await x.page.evaluate(() => { const s = JSON.parse(localStorage.getItem('file360.scoperta')); s.t = 0; localStorage.setItem('file360.scoperta', JSON.stringify(s)); });
    await x.page.evaluate(() => Scoperta.forse(10)); await x.page.waitForTimeout(400);
    ok(!(await x.page.locator('.sc-pop').count()), 'torna dopo «Non mostrarli più»');
    // si riattivano dal menu, in Impostazioni
    await x.page.locator('#menu-btn, .topbar .icon-btn').first().click(); await x.page.waitForSelector('.drawer.open');
    const gruppo = x.page.locator('.drawer [role=radiogroup][aria-label^="Suggerimenti"]');
    ok(await gruppo.locator('[aria-checked=true]').innerText() === 'No', 'il menu non dice che sono spenti');
    await gruppo.locator('button', { hasText: 'Sì' }).click();
    ok(await x.page.evaluate(() => Scoperta.attivi() && !JSON.parse(localStorage.getItem('file360.scoperta')).basta), 'non si riattivano');
    await x.ctx.close();
  });

  await prova('ogni strumento ha la sua frase «Puoi…», chiara e breve', async () => {
    const { page, ctx } = await apri();
    const err = await page.evaluate(() => {
      const E = [];
      for (const id of Object.keys(TOOLS)) { const t = Scoperta.SAPEVI[id]; if (!t) E.push('manca ' + id); else if (!/^Puoi /.test(t) || t.length > 150) E.push(id + ': ' + t.length); }
      for (const id of Object.keys(Scoperta.SAPEVI)) if (!TOOLS[id]) E.push('strumento inesistente ' + id);
      for (const [k, f] of Object.entries(Scoperta.FUNZIONI)) if (!f.t || f.t.length > 150 || (f.fa && typeof f.fa !== 'function')) E.push('funzione ' + k);
      return E;
    });
    ok(!err.length, err.slice(0, 5).join(' · ')); await ctx.close();
  });

  await prova('al telefono il suggerimento sta nello schermo e i pulsanti sono comodi', async () => {
    const ultima = await (async () => { const { page, ctx } = await apri(); const v = await page.evaluate(() => VERSIONI[0].v); await ctx.close(); return v; })();
    const { page, ctx } = await apri({ 'file360.versioneVista': ultima, 'officina-recents': JSON.stringify(['comprimi']) }, 'iphone13');
    await page.evaluate(() => Scoperta.mostra()); await page.waitForSelector('.sc-pop'); await page.waitForTimeout(500);
    const r = await page.evaluate(() => { const p = document.querySelector('.sc-pop').getBoundingClientRect(); return { p: [p.left, p.right, p.bottom], w: innerWidth, h: innerHeight, b: [...document.querySelectorAll('.sc-pop button')].map(x => x.getBoundingClientRect().height) }; });
    ok(r.p[0] >= 0 && r.p[1] <= r.w && r.p[2] <= r.h, 'fuori schermo ' + JSON.stringify(r));
    ok(r.b.every(hh => hh >= 40), 'pulsanti piccoli ' + r.b); await ctx.close();
  });

  await b.close(); console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
