// Scoperta: bollini «Nuovo» e «Aggiornato» (solo per ciò che è arrivato dopo la tua ultima visita), la riga che spiega
// cosa è cambiato (una volta sola), il «Lo sapevi?» in home (a intervalli regolari, mai durante il lavoro, solo su strumenti
// mai usati o lasciati a metà, in ogni sezione che non sia uno strumento, spegnibile e riaccendibile).
const L = require('../lib'); const { diventa, quando } = L;
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await L.chromium.launch(); let fallito = 0;
  const prova = async (nome, f) => { try { await f(); console.log('  ✓ ' + nome); } catch (e) { fallito++; console.log('  ✗ ' + nome + '\n     ' + e.message.split('\n')[0]); } };
  // con file:// il browser di prova non conserva localStorage tra un caricamento e l'altro: lo stato si prepara una volta
  const apri = async (stato = {}, view = 'desk1440', orologio = false) => {
    const { defaultBrowserType, ...opts } = L.VIEW[view];
    const ctx = await b.newContext(opts); const page = await ctx.newPage(); const errori = [];
    if (orologio) await page.clock.install();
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
    await page.evaluate(() => file360.Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), '«Lo sapevi?» prima di aver usato qualcosa');
    ok(!errori.length, errori[0]); await ctx.close();
  });

  await prova('chi torna dalla 2.9 vede «Nuovo» solo su ZIP e «Aggiornato» su ciò che usa ed è cambiato', async () => {
    const { page, ctx, errori } = await apri({ 'file360.versioneVista': '2.9', 'officina-recents': JSON.stringify(['modifica', 'comprimi', 'word']) });
    await page.locator('.nv-pop button', { hasText: 'Ho capito' }).click(); await page.waitForTimeout(400);
    const atteso = await page.evaluate(() => {
      const i = file360.VERSIONI.findIndex(x => x.v === '2.9'), dopo = file360.VERSIONI.slice(0, i), uso = ['modifica', 'comprimi', 'word'];
      const nuovi = new Set(dopo.flatMap(x => x.strumenti || [])), cambiati = new Set();
      for (const x of dopo) for (const id of x.cita) if (uso.includes(id) && !(x.strumenti || []).includes(id)) cambiati.add(id);
      return [...[...nuovi].map(id => id + ':Nuovo'), ...[...cambiati].map(id => id + ':Aggiornato')].sort().join(' ');
    });
    const visti = await bollini(page);
    ok(visti === atteso && /dividizip:Nuovo/.test(visti) && /modifica:Aggiornato/.test(visti), `bollini «${visti}», attesi «${atteso}»`);
    // la barra laterale degli strumenti porta lo stesso bollino
    // (uno strumento che nessuna versione dopo la 2.9 cita: prima quelli usati, poi gli altri)
    const fermo = await page.evaluate(() => {
      const i = file360.VERSIONI.findIndex(x => x.v === '2.9'), citati = new Set(file360.VERSIONI.slice(0, i).flatMap(x => [...(x.strumenti || []), ...x.cita]));
      return ['modifica', 'comprimi', 'word', ...Object.keys(file360.TOOLS)].find(id => !citati.has(id));
    });
    await page.evaluate(id => { location.hash = id; }, fermo); await page.waitForSelector('.tool:not([aria-busy]) .toolhead');
    ok(await page.locator('.rail-btn .nuovo-b[data-id="dividizip"]').count() || !(await page.locator('.rail-btn').count()), 'manca il bollino nella barra');
    ok(!(await page.locator('.sc-agg').count()), 'riga «Aggiornato» su uno strumento non cambiato');
    ok(!errori.length, errori[0]); await ctx.close();
  });

  await prova('aprendo uno strumento aggiornato una riga spiega cosa è cambiato, una volta sola; poi il bollino sparisce', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': '2.9', 'officina-recents': JSON.stringify(['modifica']) });
    await page.locator('.nv-pop button', { hasText: 'Ho capito' }).click();
    await page.evaluate(() => { location.hash = 'modifica'; }); await page.waitForSelector('.tool:not([aria-busy]) .toolhead');
    // la riga arriva con lo strumento: sotto carico può metterci un attimo più del titolo
    await page.waitForSelector('.sc-agg', { timeout: 5000 }).catch(() => {});
    const riga = page.locator('.sc-agg'); ok(await riga.count() === 1, 'manca la riga');
    // i testi arrivano con le note complete (NovitaCorpo), un attimo dopo la riga
    await page.waitForSelector('.sc-agg li');
    const t = await riga.innerText(), cambi = await page.evaluate(() => file360.NovitaCorpo.punti('modifica', file360.Scoperta.cambi('modifica').map(x => x.v)));
    ok(/Aggiornato il \d+ \w+: ecco cosa puoi fare ora/.test(t) && cambi.length && t.includes(cambi[0][1].slice(0, 40)), 'testo: ' + t.slice(0, 120));
    ok(await page.locator('.sc-agg li').count() === Math.min(3, cambi.length), 'punti nella riga');
    ok(await page.evaluate(() => document.activeElement?.closest('.sc-agg') == null), 'la riga ruba il fuoco');
    await torna(page);
    ok(!(await page.locator('.nuovo-b[data-id="modifica"]').count()), 'il bollino «Aggiornato» resta dopo la lettura');
    await page.evaluate(() => { location.hash = 'modifica'; }); await page.waitForSelector('.tool:not([aria-busy]) .toolhead'); await page.waitForTimeout(300);
    ok(!(await page.locator('.sc-agg').count()), 'la riga si ripresenta');
    await torna(page); await page.evaluate(() => { location.hash = 'dividizip'; }); await page.waitForSelector('.tool:not([aria-busy]) .toolhead');
    ok(!(await page.locator('.sc-agg').count()), 'riga «Aggiornato» alla prima apertura di uno strumento nuovo');
    await torna(page); ok(!(await page.locator('.nuovo-b[data-id="dividizip"]').count()), '«Nuovo» resta dopo il primo uso'); await ctx.close();
  });

  const ultimaV = async () => { const { page, ctx } = await apri(); const v = await page.evaluate(() => file360.VERSIONI[0].v); await ctx.close(); return v; };
  const ULTIMA = await ultimaV();

  await prova('«Lo sapevi?» torna a intervalli regolari (10 minuti), ogni volta su uno strumento diverso, e porta allo strumento', async () => {
    const { page, ctx, errori } = await apri({ 'file360.versioneVista': ULTIMA, 'officina-recents': JSON.stringify(['comprimi', 'unisci']) }, 'desk1440', true);
    await page.evaluate(() => file360.Scoperta.fatto('unisci'));   // Unisci usato fino in fondo, Comprimi solo aperto
    await page.evaluate(() => file360.Scoperta.forse(10)); await page.waitForSelector('.sc-pop', { timeout: 3000 });
    const t = (await page.locator('.sc-pop').innerText()).replace(/\s+/g, ' '), k1 = await page.locator('.sc-pop').getAttribute('data-id'), s1 = await page.locator('.sc-pop').getAttribute('data-stato');
    ok(/Lo sapevi\?/.test(t) && /Non mostrarli più/.test(t) && (s1 === 'mai' ? /Prova «/ : /Riprendi «/).test(t), 'contenuto: ' + t.replace(/\s+/g, ' ').slice(0, 300));
    ok(k1 && k1 !== 'unisci' && s1 !== 'usato', 'suggerisce uno strumento già usato: ' + k1);
    const box = await page.locator('.sc-pop').boundingBox(), vp = page.viewportSize();
    ok(box.x + box.width <= vp.width && box.y + box.height <= vp.height && box.width <= 420, 'fuori posto: ' + JSON.stringify(box));
    await page.locator('.sc-pop .icon-btn').click(); await page.waitForTimeout(400);
    await page.evaluate(() => file360.Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), 'un altro suggerimento subito dopo');
    await page.clock.fastForward('09:00'); await page.waitForTimeout(300);
    ok(!(await page.locator('.sc-pop').count()), 'un altro suggerimento dopo 9 minuti');
    await page.clock.fastForward('01:30'); await page.waitForSelector('.sc-pop', { timeout: 3000 });
    const k2 = await page.locator('.sc-pop').getAttribute('data-id');
    ok(k2 && k2 !== k1, 'dopo 10 minuti in home, da solo, un suggerimento diverso: ' + k1 + ' → ' + k2);
    await page.locator('.sc-pop button.primary').click(); ok(await diventa(async () => !(await page.locator('.sc-pop').count()) && await page.evaluate(id => location.hash === '#' + id, k2)), 'non porta allo strumento ' + k2);
    ok(!errori.length, errori[0]); await ctx.close();
  });

  await prova('suggerisce solo strumenti mai usati o lasciati a metà, e lo dice: «Hai aperto…», «Hai provato…»', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': ULTIMA, 'officina-recents': JSON.stringify(['comprimi']) });
    // tutti usati fino in fondo, tranne Comprimi (solo aperto) e Word (file dato, mai arrivato al risultato)
    await page.evaluate(() => { for (const id of Object.keys(file360.TOOLS)) if (id !== 'comprimi' && id !== 'word') file360.Scoperta.fatto(id); file360.Scoperta.apri('word'); file360.Scoperta.file('word'); });
    ok(await page.evaluate(() => file360.Scoperta.stato('comprimi') === 'aperto' && file360.Scoperta.stato('word') === 'provato' && file360.Scoperta.stato('unisci') === 'usato'), 'stati sbagliati');
    const visti = {};
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => file360.Scoperta.mostra()); await page.waitForSelector('.sc-pop');
      const k = await page.locator('.sc-pop').getAttribute('data-id'); visti[k] = (await page.locator('.sc-pop').innerText()).replace(/\s+/g, ' ');
      await page.locator('.sc-pop .icon-btn').click(); await page.waitForTimeout(400);
    }
    ok(Object.keys(visti).sort().join() === 'comprimi,word', 'suggeriti: ' + Object.keys(visti));
    ok(/Hai aperto «Comprimi PDF» ma non ci hai ancora lavorato un file/.test(visti.comprimi) && /Riprendi «Comprimi PDF»/.test(visti.comprimi), visti.comprimi);
    ok(/Hai provato «[^»]+» ma non sei arrivato al risultato/.test(visti.word) && /Riprendi «/.test(visti.word), visti.word);
    ok(await page.evaluate(async () => (await file360.Scoperta.mostra()) === null), 'suggerisce uno strumento già usato o già suggerito oggi'); await ctx.close();
  });

  await prova('«usato» vuol dire arrivato al risultato: Comprimi fino al file finale; i lettori (Firme) appena ricevono il file', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': ULTIMA });
    await L.openTool(page, 'comprimi'); await page.waitForSelector('.tool .btn-run'); await page.waitForTimeout(1800);
    ok(await page.evaluate(() => file360.Scoperta.stato('comprimi')) === 'provato', 'file dato a Comprimi: ' + await page.evaluate(() => file360.Scoperta.stato('comprimi')));
    await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(800);
    ok(await page.evaluate(() => file360.Scoperta.stato('comprimi')) === 'usato', 'risultato di Comprimi non contato');
    await page.keyboard.press('Escape'); await torna(page);
    await L.openTool(page, 'firme'); await page.waitForTimeout(3000);
    const r = await page.evaluate(() => [file360.Scoperta.stato('firme'), !!document.querySelector('#main .tool .btn-run')]);
    ok(r[1] ? r[0] === 'provato' : r[0] === 'usato', 'Firme: ' + r); await ctx.close();
  });

  await prova('«Lo sapevi?» mai durante il lavoro né insieme alle novità; «Non mostrarli più» lo spegne', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': '2.9', 'officina-recents': JSON.stringify(['comprimi']) });
    await page.waitForSelector('.nv-pop', { timeout: 8000 });
    await page.evaluate(() => file360.Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), 'suggerimento sopra le novità');
    await page.locator('.nv-pop button', { hasText: 'Ho capito' }).click(); await page.waitForTimeout(300);
    await page.evaluate(() => file360.Scoperta.forse(10)); await page.waitForTimeout(400);
    ok(!(await page.locator('.sc-pop').count()), 'suggerimento subito dopo le novità');
    await ctx.close();
    const x = await apri({ 'file360.versioneVista': ULTIMA, 'officina-recents': JSON.stringify(['comprimi']) }, 'desk1440', true);
    await x.page.evaluate(() => { location.hash = 'comprimi'; }); await x.page.waitForSelector('.tool:not([aria-busy]) .toolhead');
    await x.page.evaluate(() => file360.Scoperta.forse(10)); await x.page.waitForTimeout(400);
    ok(!(await x.page.locator('.sc-pop').count()), 'suggerimento con uno strumento aperto');
    await torna(x.page); await x.page.evaluate(() => file360.Scoperta.forse(10)); await x.page.waitForSelector('.sc-pop');
    // cambiare pagina lo chiude
    await x.page.evaluate(() => { location.hash = 'unisci'; }); ok(await diventa(async () => !(await x.page.locator('.sc-pop').count())), 'il suggerimento resta cambiando pagina');
    await torna(x.page);
    await x.page.evaluate(() => file360.Scoperta.mostra()); await x.page.waitForSelector('.sc-pop');
    await x.page.locator('.sc-pop button', { hasText: 'Non mostrarli più' }).click(); const s = await quando(() => x.page.evaluate(() => JSON.parse(localStorage.getItem('file360.scoperta'))), async s => s.basta === true && !(await x.page.locator('.sc-pop').count()));
    ok(s.basta === true && !(await x.page.locator('.sc-pop').count()), 'non si spegne');
    await x.page.clock.fastForward('31:00'); await x.page.waitForTimeout(400);
    ok(!(await x.page.locator('.sc-pop').count()), 'torna dopo «Non mostrarli più»');
    // si riattivano dal menu, in Impostazioni
    await x.page.locator('#menu-btn, .topbar .icon-btn').first().click(); await x.page.waitForSelector('.drawer.open');
    const gruppo = x.page.locator('.drawer [role=radiogroup][aria-label^="Suggerimenti"]');
    ok(await gruppo.locator('[aria-checked=true]').innerText() === 'No', 'il menu non dice che sono spenti');
    await gruppo.locator('button', { hasText: 'Sì' }).click();
    ok(await x.page.evaluate(() => file360.Scoperta.attivi() && !JSON.parse(localStorage.getItem('file360.scoperta')).basta), 'non si riattivano');
    await x.ctx.close();
  });

  await prova('ogni strumento ha la sua frase «Puoi…», chiara e breve', async () => {
    const { page, ctx } = await apri();
    const err = await page.evaluate(async () => {
      const E = [], { SAPEVI } = await file360.carica('sapeviMostra');
      for (const id of Object.keys(file360.TOOLS)) { const t = SAPEVI[id]; if (!t) E.push('manca ' + id); else if (!/^Puoi /.test(t) || t.length > 150) E.push(id + ': ' + t.length); }
      for (const id of Object.keys(SAPEVI)) if (!file360.TOOLS[id]) E.push('strumento inesistente ' + id);
      return E;
    });
    ok(!err.length, err.slice(0, 5).join(' · ')); await ctx.close();
  });

  await prova('al telefono è una striscia sottile in fondo, che non copre il riquadro del file e se ne va appena scorri la pagina', async () => {
    for (const dev of ['iphone13', 'iphoneSE']) {
      const { page, ctx } = await apri({ 'file360.versioneVista': ULTIMA, 'officina-recents': JSON.stringify(['comprimi']) }, dev);
      await page.evaluate(() => file360.Scoperta.mostra()); await page.waitForSelector('.sc-pop'); const r = await quando(() => page.evaluate(() => {
        const p = document.querySelector('.sc-pop').getBoundingClientRect(), k = document.querySelector('.orb-pick').getBoundingClientRect(), t = document.querySelector('.topbar').getBoundingClientRect();
        return { top: p.top, bottom: p.bottom, h: p.height, l: p.left, r: p.right, w: innerWidth, alto: innerHeight, sotto: p.top >= t.bottom - 1, copre: !(p.bottom <= k.top || p.top >= k.bottom), b: [...document.querySelectorAll('.sc-pop button')].filter(x => x.offsetParent).map(x => Math.round(x.getBoundingClientRect().height)), testo: document.querySelector('.sc-pop-b').innerText };
      }), r => r.sotto && r.alto - r.bottom >= 0 && r.alto - r.bottom < 40 && r.h <= 76 && r.l >= 0 && r.r <= r.w && !r.copre && r.b.length === 2 && r.b.every(x => x >= 40) && / · /.test(r.testo) && r.testo.length > 20);
      ok(r.sotto && r.alto - r.bottom >= 0 && r.alto - r.bottom < 40 && r.h <= 76 && r.l >= 0 && r.r <= r.w, dev + ': non è una striscia in fondo ' + JSON.stringify(r));
      ok(!r.copre, dev + ': copre «Scegli il file»');
      ok(r.b.length === 2 && r.b.every(x => x >= 40), dev + ': pulsanti ' + r.b);
      ok(/ · /.test(r.testo) && r.testo.length > 20, dev + ': manca il nome dello strumento');
      await page.mouse.wheel(0, 900); ok(await diventa(async () => !(await page.locator('.sc-pop').count())), dev + ': la striscia segue lo scorrimento');
      // toccare la frase apre lo strumento
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); await page.evaluate(() => file360.Scoperta.mostra()); await page.waitForSelector('.sc-pop'); await page.waitForTimeout(500);
      const k = await page.locator('.sc-pop').getAttribute('data-id'); await page.locator('.sc-pop-b').click(); ok(await diventa(async () => page.evaluate(id => location.hash === '#' + id && !document.querySelector('.sc-pop'), k)), dev + ': toccare la striscia non apre ' + k);
      await ctx.close();
    }
  });

  await prova('in tutte le sezioni che non sono strumenti (home, Progetti, Attività, Compiti, Ricette), mai negli strumenti', async () => {
    const { page, ctx } = await apri({ 'file360.versioneVista': ULTIMA, 'officina-recents': JSON.stringify(['comprimi']) }, 'iphone13', true);
    const pagine = await page.evaluate(() => ['progetti', 'attivita', 'compiti', 'ricette'].filter(id => file360.PAGES[id]));
    ok(pagine.length >= 3, 'pagine: ' + pagine);
    // (chiuderli con × conta come ignorarli: dal terzo l'intervallo passa a 30 minuti)
    for (const id of pagine) {
      await page.evaluate(i => { location.hash = i; }, id); await page.waitForTimeout(500);
      await page.clock.fastForward('31:00'); await page.waitForSelector('.sc-pop', { timeout: 4000 }).catch(() => { });
      ok(await page.locator('.sc-pop').count(), 'non compare in #' + id); // fine dell'entrata
      const r = await quando(() => page.evaluate(() => { const p = document.querySelector('.sc-pop').getBoundingClientRect(), t = document.querySelector('#main .toolhead').getBoundingClientRect(); return p.top >= t.bottom && p.bottom <= innerHeight; }), r => r);
      ok(r, 'in #' + id + ' copre il titolo');
      await page.locator('.sc-pop .icon-btn').click(); await page.waitForTimeout(400);
    }
    // negli strumenti no: entrandoci si chiude, e passato l'intervallo non torna
    await torna(page); await page.clock.fastForward('31:00'); await page.waitForSelector('.sc-pop', { timeout: 4000 });
    await page.evaluate(() => { location.hash = 'unisci'; }); await page.waitForSelector('.tool:not([aria-busy]) .toolhead'); ok(await diventa(async () => !(await page.locator('.sc-pop').count())), 'resta aperto entrando in uno strumento');
    await page.clock.fastForward('31:00'); await page.waitForTimeout(500);
    ok(!(await page.locator('.sc-pop').count()), 'compare dentro uno strumento dopo l’intervallo');
    await ctx.close();
  });

  await prova('al telefono la frase si legge tutta, per ognuno dei 50 strumenti, anche sullo schermo più stretto', async () => {
    const corte = await (async () => { const { page, ctx } = await apri(); const r = await page.evaluate(async () => { const { BREVE } = await file360.carica('sapeviMostra'); return Object.keys(file360.TOOLS).map(id => [id, file360.TOOLS[id].title, BREVE[id]]); }); await ctx.close(); return r; })();
    const err = corte.filter(([id, n, t]) => !t || (n + ' · ' + t).length > 85 || t.length < 20).map(([id]) => id);
    ok(!err.length, 'frasi brevi mancanti o troppo lunghe: ' + err);
    const { page, ctx } = await apri({ 'file360.versioneVista': ULTIMA, 'officina-recents': JSON.stringify(['comprimi']) }, 'iphoneSE');
    const r = await page.evaluate(async ids => {
      const out = [], { BREVE } = await file360.carica('sapeviMostra');
      for (const id of ids) {
        const el = await file360.Scoperta.mostra(id); const b = el.querySelector('.sc-pop-b'), q = el.getBoundingClientRect();
        out.push({ id, h: Math.round(q.height), tagliato: b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1, intera: b.innerText.replace(/\s+/g, ' ').includes(BREVE[id].replace(/\s+/g, ' ')), dentro: q.left >= 0 && q.right <= innerWidth });
        el.remove();
      }
      return out;
    }, corte.map(x => x[0]));
    const male = r.filter(x => x.tagliato || !x.intera || !x.dentro || x.h > 76);
    ok(!male.length, 'frasi che non stanno nella striscia: ' + male.map(x => x.id + ' ' + x.h + 'px').join(', '));
    await ctx.close();
  });

  await prova('al telefono il «Lo sapevi?» non copre mai il titolo della pagina, e su 320 px la pagina non esce dallo schermo', async () => {
    for (const v of ['iphoneSE', 'iphone13', 'w320']) {
      const { page, ctx } = await apri({ 'file360.versioneVista': ULTIMA }, v);
      for (const id of ['', 'compiti', 'progetti', 'attivita', 'ricette']) {
        await page.evaluate(h => { location.hash = h; }, id); await page.waitForSelector(id ? '#main > .tool.page h1' : '#main .orb-hero h1'); await page.waitForTimeout(300);
        const r = await page.evaluate(async () => {
          document.querySelector('.sc-pop')?.remove(); const el = await file360.Scoperta.mostra('unisci'); await Promise.all(el.getAnimations().map(a => a.finished));
          const a = el.getBoundingClientRect(), t = [...document.querySelectorAll('#main > :not(.riposo) h1')].find(x => x.checkVisibility()).getBoundingClientRect();
          return { sotto: a.top >= t.bottom, dentro: a.top >= 0 && a.bottom <= innerHeight && a.left >= 0 && a.right <= innerWidth, largo: document.documentElement.scrollWidth, schermo: screen.width };
        });
        ok(r.sotto && r.dentro, `${v}, «${id || 'home'}»: il suggerimento copre il titolo o esce dallo schermo ${JSON.stringify(r)}`);
        ok(r.largo <= r.schermo, `${v}, «${id || 'home'}»: la pagina è larga ${r.largo} px su ${r.schermo}`);
      }
      await ctx.close();
    }
  });

  await b.close(); console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
