// Spazio di lavoro (src/app/spazio-lavoro.js): un PDF caricato nella home si apre subito in visualizzazione, con gli
// strumenti compatibili raggruppati a lato e la barra del documento con le azioni fisse (Applica, Scarica, Condividi,
// Rinomina, Annulla, Versioni). Scegliere uno strumento cambia solo la parte centrale: il menu è lo stesso elemento (non
// si ridisegna, non scorre), la barra resta in alto. Passando a un altro strumento le modifiche in corso si applicano da
// sole e il nuovo strumento lavora sulla versione appena fatta; «Applica» non apre finestre. «Annulla», il tasto indietro
// del browser, «Rinomina» e il menu sul telefono funzionano. Un file non PDF si apre nel visore. Clic nel menu → strumento
// a schermo entro 100 ms (computer); nessuna interazione oltre 200 ms (INP). Nessun errore in console.
const { chromium, open, openTool, fx, closeAll } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
  const stato = p => p.evaluate(() => file360.Flow.state());
  const carica = async (p, f = 'contratto.pdf') => {
    await p.locator('.wb-input').setInputFiles(fx(f));
    await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
    await p.waitForFunction(() => document.querySelector('.sl-vedi .v-pageno')?.textContent.includes('/'), null, { timeout: 30000 });
  };
  const scegli = async (p, id) => {
    if (await p.locator('.sl-apri-menu').isVisible()) { await p.click('.sl-apri-menu'); await p.waitForSelector('.sl-menu[data-aperto]'); }
    await p.click(`.sl-voce[data-id="${id}"]`);
    await p.waitForFunction(i => document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page' && document.querySelector('#main .tool[data-spazio] .stage .ws'), id, { timeout: 30000 });
  };
  const senzaFinestra = p => p.evaluate(() => !document.querySelector('.modal.res'));

  await prova('computer: il PDF caricato nella home si apre in visualizzazione, con il menu degli strumenti e la barra del documento', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    ok(await page.evaluate(() => location.hash) === '#documento', 'indirizzo ' + await page.evaluate(() => location.hash));
    const menu = await page.evaluate(() => [...document.querySelectorAll('.sl-voce')].map(x => x.dataset.id));
    ok(menu[0] === 'documento' && ['modifica', 'ruota', 'numeri', 'comprimi', 'ocr', 'word'].every(i => menu.includes(i)), 'menu: ' + menu.join(','));
    ok(!menu.includes('fatture') && !menu.includes('xbrl'), 'nel menu strumenti che non leggono un PDF: ' + menu.join(','));
    ok(await page.locator('.sl-voce[data-id="documento"][aria-current="page"]').count() === 1, 'Visualizza non è segnata');
    for (const s of ['.sl-applica', '.db-dl', '.sl-condividi', '.sl-rinomina', '.sl-annulla']) ok(await page.locator('.sl-barra ' + s).isVisible(), 'manca ' + s);
    const m = await page.locator('.sl-menu').boundingBox(), st = await page.locator('#main .stage').boundingBox();
    ok(m.x < 2 && m.width >= 200 && m.x + m.width <= st.x + 1, 'menu non a sinistra dello strumento: ' + JSON.stringify([m, st]));
    ok(await page.evaluate(() => document.querySelectorAll('.sl-vedi .v-th').length) === 3, 'miniature delle pagine');
    // il menu si filtra scrivendo
    await page.fill('.sl-m-input', 'comprim');
    ok(await page.evaluate(() => [...document.querySelectorAll('.sl-voce')].filter(x => !x.hidden).map(x => x.dataset.id).join()) === 'comprimi', 'ricerca nel menu');
    await page.fill('.sl-m-input', '');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('computer: si passa da uno strumento all’altro senza cambiare pagina, e ognuno lavora sul risultato del precedente', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await page.evaluate(() => { const m = document.querySelector('.sl-menu'); m.__segno = 1; document.querySelector('.sl-m-lista').scrollTop = 120; });
    await scegli(page, 'ruota');
    ok(await page.evaluate(() => document.querySelector('.sl-menu').__segno === 1), 'il menu è stato ridisegnato');
    ok(await page.evaluate(() => Math.abs(document.querySelector('.sl-m-lista').scrollTop - 120) < 60), 'il menu ha perso la posizione: ' + await page.evaluate(() => document.querySelector('.sl-m-lista').scrollTop));
    ok(await page.evaluate(() => /eliminare-pagine|ruotare|#ruota/.test(location.href)), 'indirizzo: ' + await page.evaluate(() => location.href));
    // ruota e passa ai numeri di pagina: la rotazione diventa la versione 2 da sola, i numeri lavorano su quella
    await page.getByRole('button', { name: 'Tutte a destra' }).click();
    await page.waitForFunction(() => document.querySelector('.sl-applica').hasAttribute('data-pronto'), null, { timeout: 5000 });
    // un solo pulsante per applicare: lo strumento ha il suo, quello della barra non si vede
    ok(await page.evaluate(() => [...document.querySelectorAll('#main .btn.primary')].filter(b => b.getClientRects().length).length) === 1, 'più di un pulsante primario: ' + await page.evaluate(() => [...document.querySelectorAll('#main .btn.primary')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' | ')));
    await scegli(page, 'numeri');
    let s = await stato(page);
    ok(s.n === 2 && s.cur === 1 && s.tools[1] === 'ruota', 'versioni dopo il cambio: ' + JSON.stringify(s));
    ok(await senzaFinestra(page), 'finestra del risultato aperta');
    ok(/v2 di 2/.test(await page.locator('.sl-barra .db-name').innerText()), 'barra: ' + await page.locator('.sl-barra .db-name').innerText());
    // «Applica» dello strumento: nuova versione, nessuna finestra, si resta nello strumento sulla nuova versione
    await page.waitForSelector('.stage .btn-run');
    await page.waitForFunction(() => document.querySelector('.sl-applica').hidden, null, { timeout: 5000 });
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 3, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    ok(await senzaFinestra(page), 'Applica ha aperto la finestra del risultato');
    ok(await page.locator('#toasts .toast.act').count() >= 1, 'nessun avviso con Anteprima e Scarica');
    await page.waitForSelector('#main .tool[data-spazio] .stage .ws', { timeout: 20000 });
    ok(await page.locator('.sl-voce[data-id="numeri"][aria-current="page"]').count() === 1, 'non è rimasto nei numeri di pagina');
    // «Annulla» torna alla versione prima
    await page.click('.sl-annulla');
    await page.waitForFunction(() => file360.Flow.state().cur === 1, null, { timeout: 10000 });
    // indietro del browser: lo strumento di prima, sempre nello spazio di lavoro
    await page.goBack();
    await page.waitForFunction(() => document.querySelector('.sl-voce[data-id="ruota"]')?.getAttribute('aria-current') === 'page', null, { timeout: 20000 });
    ok(await page.locator('#main .tool[data-spazio]').count() === 1, 'indietro è uscito dallo spazio di lavoro');
    // «Visualizza» dal menu: il documento com'è ora
    await page.click('.sl-voce[data-id="documento"]');
    await page.waitForSelector('.sl-vedi .viewer .v-canvas', { timeout: 20000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('computer: una trasformazione (Comprimi) applicata mostra il documento aggiornato, senza finestra né file ripetuto', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'pesante.pdf');
    await scegli(page, 'comprimi');
    await page.waitForSelector('.stage .btn-run');
    ok(!(await page.locator('.stage .filelist').isVisible()), 'il file è ripetuto sotto la barra');
    await page.waitForFunction(() => document.querySelector('.sl-applica').hidden, null, { timeout: 5000 });
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 2 && location.hash === '#documento', null, { timeout: 90000 });
    await page.waitForSelector('.sl-vedi .viewer .v-canvas', { timeout: 20000 });
    ok(await senzaFinestra(page), 'finestra del risultato aperta');
    ok(/Compress/.test((await stato(page)).labels[1]), 'versione: ' + JSON.stringify(await stato(page)));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Rinomina e Scarica: il nome nuovo vale nella barra e nel file scaricato', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await page.click('.sl-rinomina');
    await page.fill('.modal input.input', 'Contratto firmato');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.sl-nome')?.textContent === 'Contratto firmato.pdf');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('.sl-barra .db-dl')]);
    ok(d.suggestedFilename() === 'Contratto firmato.pdf', 'scaricato come ' + d.suggestedFilename());
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('un file non PDF caricato nella home si apre nel visore', async () => {
    const { page } = await open(b, 'desk1440');
    await page.locator('.wb-input').setInputFiles(fx('foto-documento.jpg'));
    await page.waitForFunction(() => location.hash === '#apri' && document.querySelector('#main .av'), null, { timeout: 20000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('telefono: il menu degli strumenti si apre da sinistra, si sceglie e si chiude; niente scorrimento di lato', async () => {
    const { page } = await open(b, 'iphone13');
    await carica(page);
    ok(await page.locator('.sl-apri-menu').isVisible(), 'manca «Strumenti»');
    ok(await page.locator('.sl-barra .sl-applica').isVisible() && await page.locator('.sl-barra .db-dl').isVisible(), 'Applica e Scarica non a portata');
    await page.click('.sl-apri-menu');
    await page.waitForSelector('.sl-menu[data-aperto]');
    await page.waitForFunction(() => Math.abs(document.querySelector('.sl-menu').getBoundingClientRect().x) < 1, null, { timeout: 3000 }).catch(() => {});
    const m = await page.locator('.sl-menu').boundingBox();
    ok(m.x >= -1 && m.x < 4 && m.width > 250, 'menu non aperto a sinistra: ' + JSON.stringify(m));
    const h = await page.locator('.sl-voce[data-id="modifica"]').boundingBox();
    ok(h.height >= 43.5, 'voci piccole per il dito: ' + h.height);
    await page.click('.sl-voce[data-id="ordina"]');
    await page.waitForFunction(() => document.querySelector('.sl-voce[data-id="ordina"]')?.getAttribute('aria-current') === 'page' && document.querySelector('#main .stage .ws'), null, { timeout: 30000 });
    ok(!(await page.locator('.sl-menu').evaluate(e => e.hasAttribute('data-aperto'))), 'il menu resta aperto');
    ok(/Organizza/.test(await page.locator('.sl-apri-menu').innerText()), 'il pulsante non dice lo strumento: ' + await page.locator('.sl-apri-menu').innerText());
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'scorrimento orizzontale');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('dalla pagina di uno strumento: il primo risultato nella finestra di sempre, poi il documento passa nello spazio di lavoro', async () => {
    const { page } = await open(b, 'desk1440');
    await openTool(page, 'ruota', ['contratto.pdf']);
    await page.getByRole('button', { name: 'Tutte a destra' }).click();
    await page.click('.stage .btn-run');
    await page.waitForSelector('.modal.res', { timeout: 30000 });
    ok((await stato(page)).n === 2, 'versione: ' + JSON.stringify(await stato(page)));
    ok(!(await page.locator('#main .tool[data-spazio]').count()), 'la pagina è cambiata sotto la finestra del risultato');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.modal.res'), null, { timeout: 5000 });
    // lo strumento si riapre per un altro ritocco: ora nello spazio di lavoro, sulla versione nuova
    await page.waitForSelector('#main .tool[data-spazio] .sl-menu', { timeout: 20000 });
    ok(await page.locator('.sl-voce[data-id="ruota"][aria-current="page"]').count() === 1, 'Ruota non è segnata nel menu');
    ok(/v2 di 2/.test(await page.locator('.sl-barra .db-name').innerText()), 'barra: ' + await page.locator('.sl-barra .db-name').innerText());
    // il secondo strumento: nello spazio di lavoro, nessuna finestra
    await scegli(page, 'numeri');
    await page.waitForSelector('.stage .btn-run');
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 3, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    ok(await senzaFinestra(page), 'il secondo risultato ha aperto la finestra');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('computer: in Modifica il menu si riduce alle icone e il documento si allarga; tornando a Visualizza si riapre', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    const prima = await page.locator('.sl-menu').boundingBox();
    await scegli(page, 'modifica');
    await page.waitForTimeout(500);
    const ora = await page.locator('.sl-menu').boundingBox(), doc = await page.locator('#main .stage .ws-main').boundingBox();
    ok(prima.width > 200 && ora.width < 80, `menu ${prima.width} → ${ora.width}`);
    ok(doc.width >= 0.6 * 1440, 'documento largo ' + doc.width);
    await scegli(page, 'documento');
    await page.waitForTimeout(300);
    ok((await page.locator('.sl-menu').boundingBox()).width > 200, 'il menu resta ridotto');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('telefono: in Modifica nessun testo resta tagliato dietro il pulsante fisso in basso; un solo pulsante per applicare', async () => {
    for (const v of ['iphone13', 'iphoneSE']) {
      const { page } = await open(b, v);
      await carica(page);
      await scegli(page, 'modifica');
      await page.waitForSelector('.stage .side-foot .btn-run');
      await page.waitForTimeout(600);
      const g = await page.evaluate(() => {
        const piede = document.querySelector('.stage .side-foot').getBoundingClientRect().top;
        // ciò che sta nello schermo sopra il pulsante: nessun testo del pannello deve cominciare sopra e finire sotto
        const tagliati = [...document.querySelectorAll('.stage .side .hint, .stage .side .sec-t, .stage .side p, .stage .side label')]
          .map(e => e.getBoundingClientRect())
          .filter(r => r.height && r.top < piede && r.bottom > piede + 1);
        const doc = document.querySelector('.stage .ws-main').getBoundingClientRect();
        const primari = [...document.querySelectorAll('#main .btn.primary')].filter(b => b.getClientRects().length).length;
        return { piede, tagliati: tagliati.length, fineDoc: doc.bottom, primari };
      });
      ok(!g.tagliati, `${v}: ${g.tagliati} testi tagliati dal pulsante in basso`);
      ok(Math.abs(g.fineDoc - g.piede) <= 12, `${v}: il documento finisce a ${g.fineDoc}, il pulsante comincia a ${g.piede}`);
      ok(g.primari === 1, `${v}: ${g.primari} pulsanti primari`);
      ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
      await closeAll();
    }
  });

  await prova('prestazioni: clic nel menu → strumento a schermo entro 100 ms (computer), nessuna interazione oltre 200 ms', async () => {
    const { page } = await open(b, 'desk1280');
    await page.evaluate(() => { window.__ev = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__ev.push([e.name, Math.round(e.duration)]))).observe({ type: 'event', durationThreshold: 16, buffered: true }); });
    await carica(page);
    // ogni strumento una volta (il codice arriva), poi i tempi veri
    for (const id of ['ruota', 'numeri', 'ordina']) await scegli(page, id);
    await scegli(page, 'documento');
    const tempi = [];
    for (const id of ['ruota', 'numeri', 'ordina', 'ruota']) {
      // a pagina ferma, come chi guarda lo strumento prima di sceglierne un altro
      await page.waitForTimeout(1200);
      const t = await page.evaluate(async i => {
        const b = document.querySelector(`.sl-voce[data-id="${i}"]`);
        const t0 = performance.now();
        b.click();
        await new Promise(r => { const k = () => (document.querySelector('.sl-voce[aria-current]')?.dataset.id === i && document.querySelector('#main .tool[data-spazio] .stage') ? requestAnimationFrame(() => r()) : requestAnimationFrame(k)); k(); });
        return performance.now() - t0;
      }, id);
      tempi.push(Math.round(t));
      await page.waitForSelector('#main .tool[data-spazio] .stage .ws', { timeout: 20000 });
    }
    // le interazioni vere (mouse): menu, Visualizza, menu ridotto
    for (const id of ['documento', 'numeri', 'documento']) await scegli(page, id);
    await page.click('.sl-m-riduci'); await page.click('.sl-m-riduci');
    await page.waitForTimeout(300);
    const ev = await page.evaluate(() => window.__ev.filter(e => /click|pointer|key/.test(e[0])));
    const peggio = Math.max(0, ...ev.map(e => e[1]));
    const med = [...tempi].sort((a, b) => a - b)[Math.floor(tempi.length / 2)];
    ok(med < 100, 'clic → strumento: ' + tempi.join(', ') + ' ms');
    ok(peggio < 200, 'interazione più lenta ' + peggio + ' ms: ' + JSON.stringify(ev));
    return `(clic → strumento ${tempi.join(', ')} ms; interazione più lenta ${peggio} ms)`;
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\nspazio di lavoro: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
