// Spazio di lavoro (src/app/spazio-lavoro.js): un PDF caricato nella home si apre subito in visualizzazione, con gli
// strumenti compatibili raggruppati a lato e la barra del documento con le azioni fisse (Applica, Scarica, Condividi,
// Rinomina, Annulla, Versioni). Scegliere uno strumento cambia solo la parte centrale: il menu è lo stesso elemento (non
// si ridisegna, non scorre), la barra resta in alto. Passando a un altro strumento le modifiche in corso si applicano da
// sole e il nuovo strumento lavora sulla versione appena fatta; «Applica» non apre finestre. «Annulla», il tasto indietro
// del browser, «Rinomina» e il menu sul telefono funzionano. Un file non PDF si apre nel visore. Clic nel menu → strumento
// a schermo entro 100 ms (computer); nessuna interazione oltre 200 ms (INP). Nessun errore in console.
const { quando, chromium, open, fx, closeAll, openTool, diventa } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  // la prova di tempi («prestazioni: …») nella batteria gira a parte, da sola: con le altre in corso misurerebbe il carico
  const aParte = nome => process.env.TEMPI_A_PARTE && nome.startsWith('prestazioni:');
  const prova = async (nome, f) => { if (solo ? !nome.includes(solo) : aParte(nome)) return; await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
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
    ok(menu[0] === 'documento' && ['modifica', 'ordina', 'numeri', 'comprimi', 'ocr', 'word'].every(i => menu.includes(i)), 'menu: ' + menu.join(','));
    // Organizza, Ruota, Unisci e Dividi sono una voce sola, «Pagine»; cercando «ruota» si trova lei
    ok(!['ruota', 'unisci', 'dividi'].some(i => menu.includes(i)) && /Pagine/.test(await page.locator('.sl-voce[data-id="ordina"]').innerText()), 'Pagine non è una voce sola: ' + menu.join(','));
    ok(!menu.includes('fatture') && !menu.includes('xbrl'), 'nel menu strumenti che non leggono un PDF: ' + menu.join(','));
    ok(await page.locator('.sl-voce[data-id="documento"][aria-current="page"]').count() === 1, 'Visualizza non è segnata');
    for (const s of ['.sl-applica', '.db-dl', '.db-st', '.sl-condividi', '.sl-rinomina', '.sl-annulla']) ok(await page.locator('.sl-barra ' + s).isVisible(), 'manca ' + s);
    const m = await page.locator('.sl-menu').boundingBox(), st = await page.locator('#main .stage').boundingBox();
    ok(m.x < 2 && m.width >= 200 && m.x + m.width <= st.x + 1, 'menu non a sinistra dello strumento: ' + JSON.stringify([m, st]));
    ok(await page.evaluate(() => document.querySelectorAll('.sl-vedi .v-th').length) === 3, 'miniature delle pagine');
    // il menu si filtra scrivendo
    await page.fill('.sl-m-input', 'comprim');
    ok(await page.evaluate(() => [...document.querySelectorAll('.sl-voce')].filter(x => !x.hidden).map(x => x.dataset.id).join()) === 'comprimi', 'ricerca nel menu');
    await page.fill('.sl-m-input', 'ruota');
    ok((await page.evaluate(() => [...document.querySelectorAll('.sl-voce')].filter(x => !x.hidden).map(x => x.dataset.id))).includes('ordina'), 'cercando «ruota» non si trova Pagine');
    await page.fill('.sl-m-input', '');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  // la home resta nella pagina, nascosta: una sua misura ancora in coda ridava alla testata le scritte bianche del cielo
  for (const v of ['desk1280', 'iphone13']) await prova(`tema chiaro (${v}): aprendo un file dalla home la testata torna leggibile, scritte scure su fondo chiaro`, async () => {
    const { page } = await open(b, v);
    await page.emulateMedia({ colorScheme: 'light' });
    ok(await diventa(() => page.evaluate(() => document.querySelector('.topbar').classList.contains('orb-viva'))), 'home non pronta');
    await page.evaluate(() => { const t = setInterval(() => dispatchEvent(new Event('resize')), 1); setTimeout(() => clearInterval(t), 4000); });
    await carica(page);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const c = await page.evaluate(() => document.querySelector('.topbar').className);
    ok(!/orb-/.test(c), 'la testata ha ancora i colori della home: ' + c);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('computer: si passa da uno strumento all’altro senza cambiare pagina, e ognuno lavora sul risultato del precedente', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    // (al fotogramma dopo il montaggio il menu porta in vista lo strumento scelto: si scorre dopo, come farebbe una persona)
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => { const m = document.querySelector('.sl-menu'); m.__segno = 1; document.querySelector('.sl-m-lista').scrollTop = 120; });
    await scegli(page, 'ordina');
    ok(await page.evaluate(() => document.querySelector('.sl-menu').__segno === 1), 'il menu è stato ridisegnato');
    ok(await page.evaluate(() => Math.abs(document.querySelector('.sl-m-lista').scrollTop - 120) < 60), 'il menu ha perso la posizione: ' + await page.evaluate(() => document.querySelector('.sl-m-lista').scrollTop));
    ok(await page.evaluate(() => /eliminare-pagine|#ordina/.test(location.href)), 'indirizzo: ' + await page.evaluate(() => location.href));
    // ruota e passa ai numeri di pagina: la rotazione diventa la versione 2 da sola, i numeri lavorano su quella
    await page.getByRole('button', { name: 'A destra', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.sl-applica').hasAttribute('data-pronto'), null, { timeout: 5000 });
    // un solo pulsante per applicare: lo strumento ha il suo, quello della barra non si vede
    ok(await page.evaluate(() => [...document.querySelectorAll('#main .btn.primary')].filter(b => b.getClientRects().length).length) === 1, 'più di un pulsante primario: ' + await page.evaluate(() => [...document.querySelectorAll('#main .btn.primary')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' | ')));
    await scegli(page, 'numeri');
    let s = await stato(page);
    ok(s.n === 2 && s.cur === 1 && s.tools[1] === 'ordina', 'versioni dopo il cambio: ' + JSON.stringify(s));
    ok(await senzaFinestra(page), 'finestra del risultato aperta');
    ok(/v2 di 2/.test(await page.locator('.sl-barra .db-name').innerText()), 'barra: ' + await page.locator('.sl-barra .db-name').innerText());
    // «Applica» dello strumento: nuova versione, nessuna finestra, si resta nello strumento sulla nuova versione
    await page.waitForSelector('.stage .btn-run');
    await page.waitForFunction(() => document.querySelector('.sl-applica').hidden, null, { timeout: 5000 });
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 3, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    ok(await senzaFinestra(page), 'Applica ha aperto la finestra del risultato');
    ok(await page.locator('.sl-pila-nota .btn', { hasText: 'Scarica' }).count() === 1 && !(await page.locator('#toasts .toast').count()), 'la conferma con Scarica e Stampa non è nella riga dei passaggi, o copre il documento');
    await page.waitForSelector('#main .tool[data-spazio] .stage .ws', { timeout: 20000 });
    ok(await page.locator('.sl-voce[data-id="numeri"][aria-current="page"]').count() === 1, 'non è rimasto nei numeri di pagina');
    // «Annulla» torna alla versione prima
    await page.click('.sl-annulla');
    await page.waitForFunction(() => file360.Flow.state().cur === 1, null, { timeout: 10000 });
    // indietro del browser: lo strumento di prima, sempre nello spazio di lavoro
    await page.goBack();
    await page.waitForFunction(() => document.querySelector('.sl-voce[data-id="ordina"]')?.getAttribute('aria-current') === 'page', null, { timeout: 20000 });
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

  // «Stampa» accanto a ogni «Scarica»: qui si contano i fogli mandati alla stampante (pagine come immagini, come sul telefono)
  const contaFogli = p => p.evaluate(() => {
    window.__f360StampaImmagini = true; window.__fogli = [];
    window.print = () => { window.__fogli.push([...document.querySelectorAll('body.av-stampando .av-stampa img')].map(i => (i.naturalWidth > i.naturalHeight ? 'o' : 'v')).join('')); setTimeout(() => dispatchEvent(new Event('afterprint')), 30); };
  });
  const fogli = async (p, n) => { await p.waitForFunction(k => window.__fogli.length === k && !document.querySelector('.av-stampa'), n, { timeout: 30000 }); return p.evaluate(() => window.__fogli.at(-1)); };
  await prova('Stampa accanto a Scarica: barra (con le modifiche in corso), Ctrl+P, avviso, versioni, anteprima, pagine scelte, menu della pagina, comando scritto', async () => {
    const { page } = await open(b, 'desk1440');
    const scaricati = []; page.on('download', d => scaricati.push(d.suggestedFilename()));
    await carica(page); await contaFogli(page);
    let k = 0, f;
    await page.keyboard.press('Control+p'); f = await fogli(page, ++k); ok(f === 'vvv', 'Ctrl+P in Visualizza: ' + f);
    // solo le pagine scelte, come si vedono: la 1 girata; il documento resta alla versione 1
    await scegli(page, 'ordina');
    await page.locator('.pg-cards .card[data-key]').first().click();
    await page.getByRole('button', { name: 'Ruota a destra (le selezionate, o tutte)' }).click();
    await page.locator('.pg-altro > button').click(); await page.locator('.pg-altro-m button', { hasText: 'Stampa' }).click();
    f = await fogli(page, ++k); ok(f === 'o', 'pagina scelta: ' + f);
    await page.locator('.pg-cards .card[data-key]').nth(1).click({ button: 'right' }); await page.locator('.ed-cm-i', { hasText: 'Stampa la pagina' }).click();
    f = await fogli(page, ++k); ok(f === 'v', 'menu della pagina: ' + f);
    ok((await stato(page)).n === 1, 'stampare le pagine scelte ha cambiato il documento');
    // dalla barra: le modifiche in corso si applicano prima, come con «Scarica»
    await page.click('.sl-barra .db-st'); f = await fogli(page, ++k); ok(f === 'ovv', 'barra: ' + f);
    ok((await stato(page)).n === 2, 'versioni: ' + JSON.stringify(await stato(page)));
    await page.click('.sl-versioni'); await page.locator('.ver-list [aria-label="Stampa questa versione"]').last().click();
    f = await fogli(page, ++k); ok(f === 'vvv', 'versione 1 dalla cronologia: ' + f);
    await page.locator('.ver-list [aria-label="Anteprima di questa versione"]').first().click();
    await page.waitForSelector('.pvw canvas'); await page.keyboard.press('Control+p'); f = await fogli(page, ++k); ok(f === 'ovv', 'Ctrl+P nell’anteprima: ' + f);
    await page.click('.pvw .pvw-st'); f = await fogli(page, ++k); ok(f === 'ovv', 'anteprima: ' + f);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.scrim'));
    await scegli(page, 'numeri'); await page.click('.stage .btn-run');
    await page.locator('.sl-pila-nota .btn', { hasText: 'Stampa' }).click(); f = await fogli(page, ++k); ok(f === 'ovv', 'avviso: ' + f);
    await page.evaluate(async () => { const { Comandi } = await file360.carica('Comandi'); return Comandi.esegui(Comandi.capisci('ruota la 2 e stampa')); }); f = await fogli(page, ++k); ok(f === 'oov', 'comando scritto: ' + f);
    ok(!scaricati.length, 'la stampa ha scaricato: ' + scaricati.join());
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Stampa tutto: un documento diviso in 3 file va alla stampante con un clic; moduli compilati, immagini e file con password insieme', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await contaFogli(page);
    await scegli(page, 'ordina'); await page.waitForSelector('.pg-cards .card');
    for (const i of [1, 2]) { await page.locator('.pg-cards .card').nth(i).hover(); await page.locator('.pg-cards .card').nth(i).locator('.pg-forbice').click(); }
    await page.click('.pg-dividi'); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
    ok(await page.locator('.modal.res .res-dl').count() === 3, 'file prodotti: ' + await page.locator('.modal.res .res-dl').count());
    ok((await page.locator('.res-print-all').innerText()).trim() === 'Stampa tutto', 'pulsante: ' + await page.locator('.res-print-all').innerText());
    await page.click('.res-print-all'); let f = await fogli(page, 1); ok(f === 'vvv', 'Stampa tutto: ' + f);
    await page.waitForSelector('.scrim:not(.busy) .modal.res'); await page.locator('.res-print-all').focus();
    await page.keyboard.press('Control+p'); f = await fogli(page, 2); ok(f === 'vvv', 'Ctrl+P sul risultato: ' + f);
    // un modulo compilato (il valore è solo nel campo), un'immagine larga e un file rovinato: escono i primi due, l'altro si dice
    f = await page.evaluate(async () => {
      const d = await PDFLib.PDFDocument.create(), p = d.addPage([400, 600]), t = d.getForm().createTextField('nome');
      t.setText('MARIO ROSSI'); t.addToPage(p, { x: 20, y: 300, width: 300, height: 60 });
      const c = Object.assign(document.createElement('canvas'), { width: 300, height: 100 }); c.getContext('2d').fillRect(0, 0, 300, 100);
      const png = new Uint8Array(await (await new Promise(r => c.toBlob(r))).arrayBuffer());
      const inchiostro = new Promise(r => { const prima = window.print; window.print = () => { const i = document.querySelector('.av-stampa img'), k = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }), x = k.getContext('2d'); x.drawImage(i, 0, 0); const D = x.getImageData(0, 0, k.width, k.height).data; let n = 0; for (let q = 0; q < D.length; q += 4) if (D[q] < 90) n++; r(n); prima(); }; });
      const rotto = PDFLib.PDFString ? new TextEncoder().encode('%PDF-1.4 rotto') : null;
      file360.stampa([{ name: 'modulo.pdf', bytes: await d.save() }, { name: 'targa.png', bytes: png, type: 'image/png' }, { name: 'rotto.pdf', bytes: rotto }]);
      return inchiostro;
    });
    ok(f > 300, 'il testo del modulo compilato non si stampa: ' + f + ' punti scuri');
    f = await fogli(page, 3); ok(f === 'vo', 'modulo e immagine: ' + f);
    ok(/Non stampato: rotto\.pdf/.test(await page.locator('#toasts').innerText()), 'non dice quale file è rimasto fuori: ' + await page.locator('#toasts').innerText());
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('portatili: nessun pulsante tagliato a 1024, 1100, 1280 e 1366 px; il pannello di destra si chiude, la pagina cresce, «Applica» passa nella barra e la scelta si ricorda', async () => {
    const fuori = (p, box, sel) => p.evaluate(([bx, s]) => { const m = document.querySelector('.stage ' + bx).getBoundingClientRect(); return [...document.querySelectorAll('.stage ' + s + ' button')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > m.right + 1 || r.left < m.left - 1); }).length; }, [box, sel]);
    const larga = p => p.evaluate(() => Math.round(document.querySelector('.stage .v-canvas').getBoundingClientRect().width));
    const cresce = (p, n) => p.waitForFunction(k => document.querySelector('.stage .v-canvas').getBoundingClientRect().width >= k, n, { timeout: 8000 });
    for (const w of [1024, 1100, 1280, 1366]) {
      const { page } = await open(b, 'desk1280', 'light', { viewport: { width: w, height: 768 } });
      await carica(page); await page.waitForTimeout(300);
      ok(await fuori(page, '.v-main', '.v-float') === 0, `barra della pagina tagliata a ${w}`);
      // guardando il documento su uno schermo piccolo il pannello parte chiuso
      ok(await page.locator('.sl-lato').isVisible() === w >= 1200, `pannello di Visualizza a ${w}`);
      if (w < 1200) await cresce(page, 400);
      else { const p0 = await larga(page); await page.click('.th-lato'); await cresce(page, p0 + 100); await page.click('.th-lato'); await page.locator('.sl-lato').waitFor(); }
      await scegli(page, 'ordina'); await page.locator('.pg-cards .card[data-key]').first().click(); await page.waitForTimeout(200);
      ok(await fuori(page, '.ord-selbar', '.ord-selbar') === 0, `barra della selezione tagliata a ${w}`);
      await scegli(page, 'numeri'); await page.waitForSelector('.v-canvas'); await page.waitForTimeout(400);
      ok(await fuori(page, '.v-main', '.v-float') === 0, `barra della pagina tagliata in Numeri a ${w}`);
      ok(await page.locator('.stage .side').isVisible(), 'in uno strumento il pannello parte chiuso');
      if (w === 1024) {
        await page.click('.th-lato'); await cresce(page, 400);
        ok(await page.locator('.th-lato').getAttribute('aria-expanded') === 'false', 'aria-expanded');
        // «Adatta» passa alla pagina intera e torna alla larghezza
        const L = await larga(page), adatta = page.locator('.v-zoomctl .icon-btn').last();
        await adatta.click(); await page.waitForFunction(l => document.querySelector('.stage .v-canvas').getBoundingClientRect().width < l - 100, L);
        await adatta.click(); await cresce(page, L - 2);
        // chiuso il pannello, si applica dalla barra
        await page.waitForFunction(() => { const a = document.querySelector('.sl-applica'); return !a.hidden && !a.disabled; });
        await page.click('.sl-applica'); await page.waitForFunction(() => file360.Flow.state().n === 2, null, { timeout: 30000 });
        await page.waitForSelector('.stage .ws[data-solo]'); // e resta chiuso, in questo strumento
        await scegli(page, 'filigrana'); ok(await page.locator('.stage .side').isVisible(), 'chiuso anche in Filigrana');
      }
      // gli strumenti con più pulsanti accanto alla pagina
      for (const id of ['modifica', 'excel']) {
        await scegli(page, id); await page.waitForSelector('.stage .v-canvas'); await page.waitForTimeout(500);
        ok(await fuori(page, '.v-main', '.v-main') === 0, `pulsanti tagliati in ${id} a ${w}`);
      }
      ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
      await page.close();
    }
  });

  await prova('telefono: Stampa sta nella barra accanto a Scarica, senza uscire dallo schermo', async () => {
    for (const v of ['iphone13', 'w320']) {
      const { page } = await open(b, v);
      await carica(page); await contaFogli(page);
      const m = await page.evaluate(() => { const r = s => document.querySelector('.sl-barra ' + s).getBoundingClientRect(); const a = r('.db-dl'), c = r('.db-st'), z = r('.db-more'); return { accanto: c.left >= a.right && c.left - a.right < 12, alto: c.height, largo: c.width, fine: z.right, W: innerWidth, doc: document.documentElement.scrollWidth }; });
      ok(m.accanto && m.alto >= 44 && m.largo >= 44 && m.fine <= m.W + 1 && m.doc <= m.W + 1, v + ': ' + JSON.stringify(m));
      // il nome dello strumento si legge per intero, qualunque sia; «Scrivi» è un'icona; sui telefoni piccoli, quando c'è «Applica», la prima voce di «⋯»
      const tagliati = await page.evaluate(() => { const l = document.querySelector('.sl-am-l'), b = l.closest('button'), prima = l.textContent, no = [];
        for (const t of [prima, ...Object.values(file360.TOOLS).map(x => x.short).filter(Boolean)]) { l.textContent = t; const r = document.createRange(); r.selectNodeContents(l); if (l.scrollWidth > l.clientWidth + 1 || new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 2 || b.offsetHeight > 50) no.push(t); }
        l.textContent = prima; return { prima, no, righe: l.offsetHeight }; });
      ok(tagliati.prima === 'Visualizza' && !tagliati.no.length && tagliati.righe < 24, v + ': nomi tagliati ' + JSON.stringify(tagliati));
      ok(await page.evaluate(() => { const c = document.querySelector('.sl-barra .sl-comandi'); return c.getBoundingClientRect().width >= 44 && c.querySelector('svg').getBoundingClientRect().width >= 12; }), v + ': «Scrivi» senza icona');
      if (v === 'w320') { ok(await page.evaluate(() => { document.querySelector('.sl-applica').disabled = false; const via = !document.querySelector('.sl-comandi').offsetWidth; document.querySelector('.sl-barra .db-more').click(); return via; }), 'con «Applica» resta anche «Scrivi»'); await page.locator('.pm-a', { hasText: 'Scrivi cosa fare' }).click(); await page.waitForSelector('.cmd-input'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.cmd-input')); }
      await page.click('.sl-barra .db-st'); const f = await fogli(page, 1); ok(f === 'vvv', v + ': ' + f);
      // il menu «Altro» di Pagine sale sopra la barra in basso, tutto visibile
      await scegli(page, 'ordina'); await page.locator('.pg-cards .card[data-key]').first().click(); await page.locator('.pg-altro > button').click();
      const q = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), m = r('.pg-altro-m'); return { sotto: r('.ord-selbar').top - m.bottom, su: m.top, voce: [...document.querySelectorAll('.pg-altro-m button')].filter(b => b.offsetParent).at(-1).getBoundingClientRect().bottom - m.bottom }; });
      ok(q.sotto >= -2 && q.su > 0 && q.voce <= 0, v + ', menu «Altro»: ' + JSON.stringify(q));
      ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
    }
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
    ok(await page.locator('.sl-barra .db-dl').isVisible(), 'Scarica non a portata');
    // «Applica» sul telefono c'è solo quando c'è qualcosa da applicare: in Visualizza lascia il posto al nome
    await page.waitForTimeout(300); ok(!await page.locator('.sl-barra .sl-applica').isVisible(), '«Applica» in Visualizza, dove non serve');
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
    ok(/Pagine/.test(await page.locator('.sl-apri-menu').innerText()), 'il pulsante non dice lo strumento: ' + await page.locator('.sl-apri-menu').innerText());
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'scorrimento orizzontale');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('un solo pulsante principale in ogni strumento dello spazio di lavoro, anche quando il file non è adatto', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    const ids = await page.$$eval('.sl-voce[data-id]', v => v.map(x => x.dataset.id));
    const piu = [];
    for (const id of ids) {
      await page.locator(`.sl-voce[data-id="${id}"]`).first().click();
      await page.waitForTimeout(1200);
      // si conta a strumento fermo: lo stesso elenco per 1,2 s di fila (entro 15 s). Con le altre prove in corso lo
      // strumento poteva essere ancora a metà (risultato in arrivo) e l'elenco di un istante ne aveva tre
      const principali = () => page.evaluate(() => [...document.querySelectorAll('#main .btn.primary')].filter(x => x.getClientRects().length).map(x => x.textContent.trim().slice(0, 20)).join(' / '));
      let n = await principali();
      for (let k = 0, uguali = 0, fine = Date.now() + 15000; uguali < 3 && Date.now() < fine; k++) {
        await page.waitForTimeout(400);
        const ora = await principali();
        uguali = ora === n ? uguali + 1 : 0;
        n = ora;
      }
      if (n.split(' / ').length > 1) piu.push(id + ': ' + n);
    }
    ok(ids.length >= 30 && !piu.length, `${ids.length} strumenti; con più pulsanti principali: ${piu.join(' | ')}`);
    // il contratto non è un bilancio: l'errore spiegato all'utente in Analisi si registra anche in console, ed è giusto così
    const errs = page.errs.filter(e => !/«contratto\.pdf»|Non trovo un bilancio/.test(e));
    ok(!errs.length, 'errori: ' + errs.join('\n'));
  });

  await prova('dalla pagina di uno strumento: il menu c’è appena caricato il PDF; il primo risultato nella finestra di sempre, poi senza finestra', async () => {
    const { page } = await open(b, 'desk1440');
    // prima del file la pagina dello strumento è quella di sempre (il menu dipende dal tipo di file)
    await page.evaluate(() => { location.hash = 'ruota'; });
    await page.waitForSelector('.tool .dropzone');
    ok(!(await page.locator('#main .tool[data-spazio]').count()), 'menu prima del file');
    await page.locator('.tool .dz-input').first().setInputFiles(fx('contratto.pdf'));
    await page.waitForSelector('#main .tool[data-spazio] .sl-menu', { timeout: 20000 });
    ok(await page.locator('.sl-voce[data-id="ordina"][aria-current="page"]').count() === 1, 'Pagine non è segnata nel menu (aperto da Ruota)');
    ok(await page.locator('.sl-voce[data-id="documento"]').count() === 1, 'manca Visualizza nel menu');
    await page.getByRole('button', { name: 'A destra', exact: true }).click();
    await page.click('.stage .btn-run');
    await page.waitForSelector('.modal.res', { timeout: 30000 });
    ok((await stato(page)).n === 2, 'versione: ' + JSON.stringify(await stato(page)));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.modal.res'), null, { timeout: 5000 });
    await page.waitForSelector('#main .tool[data-spazio] .sl-menu', { timeout: 20000 });
    ok(/v2 di 2/.test(await page.locator('.sl-barra .db-name').innerText()), 'barra: ' + await page.locator('.sl-barra .db-name').innerText());
    // il secondo strumento lavora sulla versione nuova, senza finestra
    await scegli(page, 'numeri');
    await page.waitForSelector('.stage .btn-run');
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 3, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    ok(await senzaFinestra(page), 'il secondo risultato ha aperto la finestra');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('file non PDF in uno strumento (immagini, fattura): menu con gli strumenti per quel tipo, si passa dall’uno all’altro con gli stessi file', async () => {
    const { page } = await open(b, 'desk1440');
    await page.evaluate(() => { location.hash = 'immagini'; });
    await page.waitForSelector('.tool .dropzone');
    await page.locator('.tool .dz-input').first().setInputFiles([fx('foto-documento.jpg'), fx('timbro.png')]);
    await page.waitForSelector('#main .tool[data-spazio] .sl-menu', { timeout: 20000 });
    let menu = await page.evaluate(() => [...document.querySelectorAll('.sl-voce')].map(x => x.dataset.id));
    ok(['immagini', 'ocr', 'word'].every(i => menu.includes(i)), 'menu delle immagini: ' + menu.join(','));
    ok(!menu.includes('documento') && !menu.includes('modifica') && !menu.includes('fatture'), 'nel menu strumenti che non leggono immagini: ' + menu.join(','));
    ok(/2 file/.test(await page.locator('.sl-barra .db-name').innerText()), 'barra: ' + await page.locator('.sl-barra .db-name').innerText());
    await page.evaluate(() => { document.querySelector('.sl-menu').__segno = 1; });
    await scegli(page, 'ocr');
    ok(await page.evaluate(() => document.querySelector('.sl-menu').__segno === 1), 'il menu è stato ridisegnato');
    ok(await page.evaluate(() => file360.Stato.input.map(f => f.name).join()) === 'foto-documento.jpg,timbro.png', 'OCR non ha ricevuto le immagini: ' + await page.evaluate(() => file360.Stato.input.map(f => f.name).join()));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
    // una fattura elettronica: gli strumenti delle fatture
    await page.evaluate(() => { location.hash = ''; });
    await page.waitForSelector('#main .home');
    await page.evaluate(() => { location.hash = 'fatture'; });
    await page.waitForSelector('.tool .dropzone');
    ok(!(await page.locator('#main .tool[data-spazio]').count()), 'il menu delle immagini è rimasto dopo la home');
    await page.locator('.tool .dz-input').first().setInputFiles(fx('IT01234567890_FPR01.xml'));
    await page.waitForSelector('#main .tool[data-spazio] .sl-menu', { timeout: 20000 });
    menu = await page.evaluate(() => [...document.querySelectorAll('.sl-voce')].map(x => x.dataset.id));
    ok(menu.includes('fatture') && menu.includes('vendite') && !menu.includes('ocr'), 'menu della fattura: ' + menu.join(','));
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
      // il velo del cambio di strumento (il vecchio contenuto, con il suo pulsante) sfuma: sotto carico ci mette di più
      await page.waitForFunction(() => [...document.querySelectorAll('#main .btn.primary')].filter(b => b.getClientRects().length).length === 1, null, { timeout: 3000 }).catch(() => {});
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

  await prova('Modifica nello spazio di lavoro: il doppio clic in una cella di tabella resta in scrittura (non si chiude da solo)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, '../bench/tabelle/intestazione-unita.pdf');
    await scegli(page, 'modifica');
    await page.waitForSelector('.v-overlay .ln-cell', { timeout: 20000 }); await page.waitForTimeout(800);
    await page.locator('.v-overlay .ln-cell').nth(6).dblclick();
    // la barra dello spazio di lavoro controlla «c'è qualcosa da applicare?» dopo ogni clic e ogni secondo: non deve chiudere la scrittura
    await page.waitForTimeout(2500);
    ok(await page.evaluate(() => !!document.activeElement?.closest('.v-overlay .editing')), 'la scrittura nella cella si è chiusa da sola');
    await page.keyboard.press('End'); await page.keyboard.type(' bis'); await page.waitForTimeout(1300);
    ok(/ bis$/.test(await page.evaluate(() => document.querySelector('.v-overlay .editing')?.textContent || '')), 'il testo scritto non è nella cella');
    // passando a un altro strumento quello che si stava scrivendo si applica (nuova versione)
    await scegli(page, 'numeri');
    const s = await stato(page);
    ok(s.n === 2 && s.tools[1] === 'modifica', 'la scrittura in corso non è diventata una versione: ' + JSON.stringify(s));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Compila e poi Modifica: il testo scritto nei campi del modulo si modifica come il resto', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'modulo.pdf');
    await scegli(page, 'moduli');
    await page.waitForSelector('.v-overlay .fi', { timeout: 30000 }); await page.waitForTimeout(1200);
    const x0 = (await page.locator('.v-overlay .fi').first().boundingBox()).x - (await page.locator('.v-overlay').boundingBox()).x;
    await page.locator('.v-overlay .fi').first().click(); await page.keyboard.type('Zorro Prova'); await page.waitForTimeout(400);
    await scegli(page, 'modifica');
    await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(1500);
    // il valore del campo ora è una riga di testo della pagina, dove era il campo
    const ov = await page.locator('.v-overlay').boundingBox();
    const riga = await page.evaluate(([x, ox]) => { const l = [...document.querySelectorAll('.v-overlay .ln')].find(e => Math.abs(e.getBoundingClientRect().x - ox - x) < 8); if (!l) return null; const r = l.getBoundingClientRect(); return [r.x + 4, r.y + r.height / 2]; }, [x0, ov.x]);
    ok(riga, 'nessun testo modificabile al posto del campo compilato');
    await page.mouse.click(riga[0], riga[1]); await page.waitForTimeout(500);
    ok(/Zorro Prova/.test(await page.evaluate(() => document.querySelector('.v-overlay .editing')?.textContent || '')), 'il testo compilato non si apre in scrittura');
    await page.keyboard.press('End'); await page.keyboard.type(' bis');
    // salvato: il testo corretto è nel PDF, il campo compilato non c'è più (gli altri campi, vuoti, restano)
    await page.click('.stage .btn-run');   // un solo pulsante per applicare: quello dello strumento
    await page.waitForFunction(() => file360.Flow.state().n === 3, null, { timeout: 60000 });
    const r = await page.evaluate(async () => { const v = file360.Flow.current(); const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise; const p = await d.getPage(1);
      const t = (await p.getTextContent()).items.map(i => i.str).join(' '); const campi = await d.getFieldObjects(); return { t, campi: Object.values(campi || {}).flat().filter(f => f.type === 'text').map(f => f.value) }; });
    ok(/Zorro Prova bis/.test(r.t), 'testo nel PDF: ' + r.t.slice(0, 200));
    ok(r.campi.length >= 1 && r.campi.every(v => !v), 'campi rimasti: ' + JSON.stringify(r.campi));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('ogni strumento lavora sul documento nuovo: dopo Compila anche Oscura, Word, Excel, Conta parole… vedono il testo compilato; Compila ritrova i suoi campi; dopo Modifica Compila vede il testo nuovo', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'modulo.pdf');
    // il testo del PDF che lo strumento ha ricevuto (prima pagina)
    const ricevuto = () => page.evaluate(async () => { const f = file360.Stato.input[0]; const d = await file360.pdfDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' '); });
    await scegli(page, 'moduli');
    await page.waitForSelector('.v-overlay .fi', { timeout: 30000 }); await page.waitForTimeout(1000);
    await page.locator('.v-overlay .fi').first().click(); await page.keyboard.type('Zorro Prova'); await page.waitForTimeout(400);
    for (const id of ['oscura', 'word', 'excel', 'conta', 'pdftesto', 'ordina']) {
      await scegli(page, id);
      ok(/Zorro Prova/.test(await ricevuto()), id + ': lo strumento non vede il testo scritto con Compila');
    }
    ok((await stato(page)).n === 2, 'versioni: ' + JSON.stringify(await stato(page)));
    // Compila riceve la versione con i campi: il campo è ancora compilato e si può correggere
    await scegli(page, 'moduli');
    await page.waitForSelector('.v-overlay .fi', { timeout: 30000 }); await page.waitForTimeout(800);
    ok(await page.evaluate(() => [...document.querySelectorAll('.v-overlay .fi')].some(e => /Zorro Prova/.test(e.value || e.textContent))), 'Compila non ritrova il campo compilato');
    // al contrario: il testo scritto in Modifica arriva a Compila e agli altri
    await scegli(page, 'modifica');
    await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
    await page.locator('.rbtab', { hasText: 'Inserisci' }).click(); await page.keyboard.press('t');
    const ov = await page.locator('.v-overlay').boundingBox(); await page.mouse.click(ov.x + 140, ov.y + 60); await page.waitForTimeout(150);
    await page.keyboard.type('Pippo Nuovo'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    for (const id of ['moduli', 'oscura']) {
      await scegli(page, id);
      const t = await ricevuto();
      ok(/Pippo Nuovo/.test(t) && /Zorro Prova/.test(t), id + ': non vede il documento uscito da Modifica: ' + t.slice(0, 160));
    }
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('passaggio tra strumenti: la parte centrale non resta mai vuota (niente effetto «ricarica»)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    for (const id of ['ordina', 'modifica', 'numeri', 'documento', 'ordina']) {
      await page.waitForTimeout(500);
      const vuoti = await page.evaluate(async i => {
        let n = 0, visti = 0; const t0 = performance.now();
        document.querySelector(`.sl-voce[data-id="${i}"]`).click();
        await new Promise(r => { const k = () => { visti++; const st = document.querySelector('#main > .tool > .stage'), velo = document.querySelector('#main > .tool > .sl-fantasma');
          if (!velo && !(st && st.querySelector('.ws'))) n++;
          if (performance.now() - t0 < 900) requestAnimationFrame(k); else r(); }; requestAnimationFrame(k); });
        return [n, visti];
      }, id);
      ok(vuoti[0] === 0, `${id}: parte centrale vuota in ${vuoti[0]} fotogrammi su ${vuoti[1]}`);
      await page.waitForFunction(i => document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page' && !document.querySelector('.sl-fantasma'), id, { timeout: 5000 });
    }
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('prestazioni: clic nel menu → strumento a schermo entro 100 ms (computer), nessuna interazione oltre 200 ms', async () => {
    // una misura su una build (questa o la base di confronto): clic → strumento a schermo e interazione più lenta
    const misura = async build => {
      const prima = process.env.OFFICINA;
      if (build) process.env.OFFICINA = build;
      let page;
      try { ({ page } = await open(b, 'desk1280')); } finally { if (build) { if (prima === undefined) delete process.env.OFFICINA; else process.env.OFFICINA = prima; } }
      await page.evaluate(() => { window.__ev = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__ev.push([e.name, Math.round(e.duration)]))).observe({ type: 'event', durationThreshold: 16, buffered: true }); });
      await carica(page);
      // ogni strumento una volta (il codice arriva), poi i tempi veri
      for (const id of ['ordina', 'numeri']) await scegli(page, id);
      await scegli(page, 'documento');
      const tempi = [];
      for (const id of ['ordina', 'numeri', 'ordina', 'numeri']) {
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
      await page.context().close();
      return { tempi, med: [...tempi].sort((a, b) => a - b)[Math.floor(tempi.length / 2)], peggio: Math.max(0, ...ev.map(e => e[1])), ev };
    };
    // con PERF_BASE (la build di main, tools/base-main.sh: la batteria la passa da sola) le due versioni si misurano
    // alternate sulla stessa macchina e passa anche chi non è più lento di main (oltre il 15%): sotto carico i 100 ms
    // fissi erano rossi anche su main (valutazione del 22/12/2026, gruppo B2)
    const BASE = process.env.PERF_BASE || null;
    const qui = await misura(null), base = BASE ? await misura(BASE) : null;
    const meglio = (v, bv, soglia) => v < soglia || (bv != null && v <= bv * 1.15 + 10);
    const main = base ? ` (main ${base.tempi.join(', ')} ms, interazione ${base.peggio} ms)` : '';
    ok(meglio(qui.med, base?.med, 100), 'clic → strumento: ' + qui.tempi.join(', ') + ' ms' + main);
    ok(meglio(qui.peggio, base?.peggio, 200), 'interazione più lenta ' + qui.peggio + ' ms: ' + JSON.stringify(qui.ev) + main);
    return `(clic → strumento ${qui.tempi.join(', ')} ms; interazione più lenta ${qui.peggio} ms${main})`;
  });

  await prova('telefono: «Opzioni» porta su le scelte con un tocco, anche con 300 pagine; Esc e lo sfondo chiudono, il piede sta nello schermo', async () => {
    const { page } = await open(b, 'w320');
    await openTool(page, 'ocr', ['lungo-300.pdf']); const opz = page.locator('.sl-opz'); await opz.waitFor({ timeout: 30000 });
    const lingua = page.locator('.side-scroll').getByText('Inglese', { exact: true }).first(), qui = () => lingua.evaluate(e => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && (e === x || e.contains(x) || x.contains(e)); });
    ok(!(await qui()), 'le opzioni si vedono già: la prova non prova niente');
    await opz.click(); await page.waitForTimeout(350); ok(await qui(), 'la lingua non è a portata di dito');
    ok(await page.locator('.side-foot .btn-run').isVisible(), 'manca il pulsante principale');
    await lingua.click(); ok(await page.locator('.ws[data-opz-su]').count() === 1, 'scegliendo si chiude');
    await page.keyboard.press('Escape'); ok(await page.locator('.ws[data-opz-su]').count() === 0 && await opz.evaluate(e => e === document.activeElement), 'Esc non chiude o perde il fuoco');
    await opz.click(); await page.mouse.click(160, 30); ok(await page.locator('.ws[data-opz-su], .sl-opz-velo').count() === 0 && !(await page.evaluate(() => document.querySelector('.ws-main').inert)), 'lo sfondo non chiude');
    // Dividi ha due pulsanti finali: stanno interi accanto a «Opzioni»
    await openTool(page, 'dividi', []); await page.waitForSelector('.pg-piede .sl-opz:visible');
    ok(await page.evaluate(() => [...document.querySelectorAll('.pg-piede .btn')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth)), 'pulsanti finali tagliati');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });
  const eq = (a, x, che = '') => ok(a === x, `${che} «${a}» invece di «${x}»`);
  await prova('telefono: «Indietro» chiude solo l’ultima cosa aperta (opzioni, menu, ricerca, risultato, pagina ingrandita) e il lavoro resta', async () => {
    const { page } = await open(b, 'android'), url = () => page.evaluate(() => location.hash);
    const via = async (chi, quanti = 0) => { await page.goBack(); await page.waitForFunction(([c, n]) => [...document.querySelectorAll(c)].filter(x => x.checkVisibility()).length === n, [chi, quanti], { timeout: 5000 }); eq(await url(), '#ocr', 'dopo ' + chi); };
    await openTool(page, 'ocr', ['contratto.pdf']); await page.locator('.sl-opz:visible').waitFor();
    await page.click('.sl-opz'); await page.locator('.side .chip', { hasText: 'Inglese' }).click(); await via('.ws[data-opz-su]');
    await page.click('.sl-apri-menu'); await via('.sl-menu[data-aperto]');
    await page.click('#menu-btn'); await page.waitForSelector('.drawer.open'); await via('.drawer.open');
    await page.click('.sl-comandi'); await page.waitForSelector('.cmd-overlay.open'); await via('.cmd-overlay');
    await page.locator('[aria-label="Ingrandisci la pagina 1"]').click(); await via('.scrim');
    await page.locator('.ws-main [aria-label="Azioni sulla pagina"]').first().click(); await via('.ed-cm-pop');
    eq(await page.locator('.side .chip.on').allTextContents().then(x => x.join()), 'Italiano,Inglese', 'le scelte non sono rimaste');
    // chiusa col suo pulsante: «Indietro» non va a vuoto, esce dallo strumento al primo colpo
    await page.click('.sl-opz'); await page.keyboard.press('Escape'); await page.goBack();
    await page.waitForFunction(() => location.hash !== '#ocr', null, { timeout: 5000 });
    // il risultato con la sua anteprima sopra: una finestra alla volta, poi si è ancora nello strumento
    await openTool(page, 'immagini', ['foto-documento.jpg']); await page.click('.side-foot .btn-run'); await page.locator('.scrim .res-preview').click({ timeout: 30000 });
    const finestre = n => page.waitForFunction(k => document.querySelectorAll('.scrim:not(.busy)').length === k, n, { timeout: 5000 });
    await finestre(2); await page.goBack(); await finestre(1); ok(await page.locator('.scrim .res-preview').count() === 1, 'si è chiuso il risultato, non l’anteprima');
    await page.goBack(); await finestre(0); eq(await url(), '#immagini', 'dopo il risultato');
  });
  await prova('telefono: sopra il pulsante principale si leggono le scelte attive, vere e aggiornate, intere anche a 320 px', async () => {
    const { page } = await open(b, 'w320'), riga = page.locator('.sl-scelte'), pronta = () => page.waitForFunction(() => document.querySelectorAll('.sl-scelte').length === 1 && !document.querySelector('.sl-scelte').hidden), testo = () => page.waitForTimeout(80).then(() => riga.textContent());
    await openTool(page, 'word', ['contratto.pdf']); await pronta(); eq((await testo()).trim(), 'Italiano · Accurata · tutte le pagine');
    await riga.click(); ok(await page.locator('.ws[data-opz-su]').count() === 1, 'la riga non apre le opzioni');
    await page.locator('.side .chip', { hasText: 'Inglese' }).click(); eq((await testo()).trim(), 'Italiano, Inglese · Accurata · tutte le pagine');
    await openTool(page, 'excel', ['contratto.pdf']); await pronta(); await page.waitForTimeout(600);
    eq((await testo()).trim(), 'Foglio per pagina · tutte le pagine');
    await openTool(page, 'comprimi', ['contratto.pdf']); await pronta(); eq((await testo()).trim(), 'Compressione consigliata');
    for (const [id, f] of [['word', 'contratto.pdf'], ['immagini', 'foto-documento.jpg'], ['immaginipdf', 'contratto.pdf'], ['pdfa', 'contratto.pdf'], ['pdfppt', 'contratto.pdf']]) {
      await openTool(page, id, [f]); await pronta(); await page.waitForTimeout(200);
      ok(await riga.evaluate(e => e.firstChild.scrollWidth <= e.firstChild.clientWidth && e.getBoundingClientRect().right <= innerWidth), 'tagliata in ' + id);
    }
    const { page: d } = await open(b, 'desk1440'); await openTool(d, 'word', ['contratto.pdf']); ok(!(await d.locator('.sl-scelte').isVisible()), 'la riga sul computer, dove le opzioni sono accanto');
  });
  await prova('le scelte si ritrovano cambiando strumento e riaprendo file360; un tocco rimette quelle iniziali; niente del documento', async () => {
    const { page } = await open(b, 'android'), voce = t => page.locator('.side-scroll .seg button, .side-scroll .chip, .side-scroll .level').filter({ hasText: t }).first();
    // (cercata e toccata nello stesso istante: Comprimi ridisegna i livelli mentre stima i pesi)
    const tocca = t => page.evaluate(x => [...document.querySelectorAll('.side-scroll .seg button, .side-scroll .chip, .side-scroll .level')].find(e => e.textContent.includes(x)).click(), t);
    const accesa = t => voce(t).evaluate(e => e.matches('.on')), apri = async (id, f) => { await page.evaluate(() => document.querySelectorAll('.side-scroll').forEach(e => (e.dataset.vecchio = ''))); await openTool(page, id, [f]); await page.waitForFunction(() => { const l = [...document.querySelectorAll('.side-scroll')]; return l.length === 1 && !('vecchio' in l[0].dataset); }); };
    const casi = [['ocr', 'contratto.pdf', 'Veloce', 'Accurata'], ['word', 'contratto.pdf', 'Massima', 'Accurata'], ['excel', 'contratto.pdf', 'Tutto in un foglio', 'Un foglio per pagina'], ['immagini', 'foto-documento.jpg', 'A3', 'A4'],
      ['immaginipdf', 'contratto.pdf', 'PNG', 'JPG'], ['comprimi', 'contratto.pdf', 'Forte', 'Consigliata'], ['pdfa', 'contratto.pdf', 'PDF/A-2b', 'PDF/A-1b'], ['pdfppt', 'contratto.pdf', 'Pagine identiche', 'Testo modificabile']];
    for (const [id, f, nuova, prima] of casi) {
      await apri(id, f); ok(await accesa(prima), id + ': non parte da ' + prima); ok(await page.locator('.sl-iniziali').isHidden(), id + ': «Torna alle scelte iniziali» senza motivo');
      await tocca(nuova);
    }
    await page.locator('.side-scroll').waitFor(); await page.reload();
    for (const [id, f, nuova, prima] of casi) {
      await apri(id, f); ok(await accesa(nuova), id + ': persa ' + nuova);
      await page.locator('.sl-iniziali').evaluate(e => e.click()); await page.waitForFunction(t => [...document.querySelectorAll('.side-scroll .on')].some(e => e.textContent.includes(t)), prima, { timeout: 15000 });
    }
    eq(await page.evaluate(() => localStorage.getItem('file360.scelte')), '{}', 'restano scelte dopo averle azzerate');
    // le pagine sono del documento; col peso da rispettare il livello lo trova lo strumento: non si ricordano
    await apri('excel', 'contratto.pdf'); await tocca('Solo alcune'); await apri('comprimi', 'pesante.pdf'); await tocca('PEC'); await page.waitForTimeout(100);
    eq(await page.evaluate(() => Object.entries(JSON.parse(localStorage.getItem('file360.scelte'))).map(([k, v]) => k + ':' + Object.keys(v)).join()), 'comprimi:limite', 'ricordate');
  });
  await prova('anche Numeri, Impagina, Migliora, Proteggi, Oscura, Confronta e Dividi si riaprono come li avevi lasciati; password, testi e protezioni no', async () => {
    const TUTTE = '.side-scroll :is(.seg button, .level, .pos-grid button, input, select)';
    const stato = page => page.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.type === 'checkbox' || e.offsetParent).map(e => e.type === 'checkbox' ? +e.checked : e.matches('select, input') ? e.value : +e.classList.contains('on')).join(), TUTTE);
    const casi = {
      numeri: [['[title="In alto a destra"]'], ['select:has([value="times"])', 'times'], ['.check:has-text("Grassetto") input']],
      impagina: [['.level[data-mode="booklet"]'], ['.seg button:has-text("Fascicoli da 5")']],
      migliora: [['.level[data-mode="bw"]'], ['.seg button:has-text("Alta qualità")']],
      proteggi: [['.check:has-text("Limita cosa") input'], ['.sec:has-text("Consentito") .check:nth-of-type(3) input']],
      oscura: [['.seg button:has-text("Nero")'], ['.seg button:has-text("300 dpi")'], ['select.rd-model', 'id']],
      confronta: [['.check:has-text("Punteggiatura") input'], ['.check:has-text("Elenco in Excel") input']],
      dividi: [['.pg-dv-opz .seg button:has-text("Ogni N")']],
    };
    await Promise.all([Object.keys(casi).slice(0, 4), Object.keys(casi).slice(4)].map(async ids => {
      const { page } = await open(b, 'desk1440');
      const apri = async id => {
        await openTool(page, id, id === 'confronta' ? ['contratto.pdf', 'scansione.pdf'] : ['contratto.pdf']);
        let prima; ok(await diventa(async () => { const x = await stato(page), uguale = !!x && x === prima; prima = x; return uguale; }), id + ': opzioni ancora in arrivo'); return prima;
      };
      for (const id of ids) {
        await page.reload(); const iniziali = await apri(id);
        for (const [q, v] of casi[id]) { const el = page.locator('.side-scroll').locator(q).first(); await (v ? el.selectOption(v) : el.evaluate(e => e.click())); }
        await page.waitForTimeout(100); const scelte = await stato(page); ok(scelte !== iniziali, id + ': niente di cambiato');
        await page.reload(); eq(await apri(id), scelte, id + ' riaperto');
        await page.locator('.sl-iniziali').evaluate(e => e.click()); ok(await diventa(async () => (await stato(page)) === iniziali), id + ': scelte iniziali non rimesse');
      }
      eq(await page.evaluate(() => localStorage.getItem('file360.scelte')), '{}', 'restano scelte dopo averle azzerate');
    }));
    const { page } = await open(b, 'desk1440'); await openTool(page, 'proteggi', ['contratto.pdf']);
    for (const c of [0, 1]) await page.locator('.pw-row input').nth(c).fill('Segreta-2026');
    await openTool(page, 'numeri', ['contratto.pdf']); await page.locator('.side-scroll select').first().selectOption('custom'); await page.getByPlaceholder('es. {n} di {N}').fill('Pratica Rossi {n}');
    await openTool(page, 'oscura', ['contratto.pdf']); for (const t of ['Rimuovi i metadati', 'Verifica il risultato']) await page.locator('.side-scroll .check', { hasText: t }).locator('input').evaluate(e => e.click());
    await page.waitForTimeout(100); eq(await page.evaluate(() => localStorage.getItem('file360.scelte') || '{}'), '{}', 'salvato qualcosa che non si deve');
  });
  await prova('«Scrivi cosa fare»: gli ultimi lavori al posto delle frasi, un tocco e ripartono con le loro scelte', async () => {
    const { page } = await open(b, 'iphone13'), carica = async () => { await page.locator('input[type=file]').first().setInputFiles(require('path').join(__dirname, '../fixtures/contratto.pdf')); await page.locator('.sl-comandi').click(); await page.locator('.cmd-empty-tags button').first().waitFor(); };
    await carica(); eq([await page.locator('.cmd-ultimi').count(), await page.locator('.cmd-empty-tags button').count()].join(), '0,4', 'chi non ha lavori'); await page.locator('.cmd-close').click();
    for (const [id, scelta] of [['immaginipdf', 'PNG'], ['word', 'Inglese']]) {
      await openTool(page, id, ['contratto.pdf']); await page.waitForFunction(x => { const e = [...document.querySelectorAll('.side-scroll :is(.seg button, .chip)')].find(y => y.textContent.includes(x)); e?.click(); return !!e; }, scelta);
      await page.waitForTimeout(50); await page.waitForFunction(() => [...document.querySelectorAll('.btn-run')].filter(e => e.checkVisibility()).length === 1); /* lo strumento di prima resta un attimo mentre entra il nuovo */ await page.locator('.btn-run:visible').click(); await page.waitForFunction(x => (localStorage.getItem('file360.lavori') || '').includes(x), id, { timeout: 60000 });
    }
    eq(await page.evaluate(() => localStorage.getItem('file360.lavori')), '[{"id":"word","scelte":{"langs":["eng","ita"]}},{"id":"immaginipdf","scelte":{"fmt":"png"}}]', 'salvati');
    await page.evaluate(() => localStorage.removeItem('file360.scelte')); await page.reload(); await carica();
    const voci = page.locator('.cmd-ultimi button'); eq((await voci.allTextContents()).join(' | '), 'Word, in italiano e inglese | PDF in immagini, PNG | Fissa o togli…', 'voci'); eq(await page.locator('.cmd-empty-tags button').count(), 4, 'voci e frasi');
    await page.evaluate(() => localStorage.setItem('file360.lavori', localStorage.getItem('file360.lavori').replace(/]$/, ',{"id":"immagini","scelte":{}}]'))); await voci.last().click(); eq(await page.locator('.sl-lavori li', { hasText: 'Per altri tipi di file' }).count(), 1, 'dalla ricerca: un lavoro che non va bene per il PDF'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.cmd-overlay')); await page.locator('.sl-comandi').click(); await voci.first().waitFor();
    ok(await voci.first().evaluate(e => { const r = e.getBoundingClientRect(), s = e.closest('.cmd-list').getBoundingClientRect(); return r.bottom <= s.bottom && r.right <= innerWidth && r.height >= 24; }), 'non si vede senza scorrere');
    // frecce e Invio: prima i lavori, poi le frasi (che si scrivono, non partono), poi gli strumenti; l'elenco contiene solo voci
    const qui = () => page.evaluate(() => { const e = document.getElementById(document.querySelector('.cmd-input').getAttribute('aria-activedescendant')); return e?.getAttribute('aria-selected') + ' ' + e?.innerText; });
    eq(await qui(), 'true Word, in italiano e inglese', 'prima voce'); await page.keyboard.press('ArrowDown'); eq(await qui(), 'true PDF in immagini, PNG', 'freccia'); await page.keyboard.press('ArrowDown'); eq(await qui(), 'true Fissa o togli…', 'elenco');
    const frase = await page.locator('.cmd-frasi button').first().innerText(); await page.keyboard.press('ArrowDown'); eq(await qui(), 'true ' + frase, 'frase');
    eq(await page.evaluate(() => [...document.querySelectorAll('.cmd-list button')].filter(e => e.getAttribute('role') !== 'option' && !e.matches('[aria-hidden]')).length), 0, 'pulsanti che non sono voci');
    await page.keyboard.press('Enter'); eq(await page.inputValue('.cmd-input'), frase, 'la frase si scrive'); await page.fill('.cmd-input', '');
    await voci.first().waitFor(); await page.keyboard.press('Enter'); await page.getByText('Conversione in Word completata').waitFor({ timeout: 60000 }); ok(await page.locator('.chip.on', { hasText: 'Inglese' }).count() === 1, 'scelte del lavoro non rimesse');
  });
  await prova('«Rifai»: accanto al PDF appena aperto, un tocco e l’ultimo lavoro riparte con le sue scelte; non per chi non ha lavori né dopo averlo fatto', async () => {
    for (const v of ['desk1440', 'w320']) {
      const { page } = await open(b, v), rifai = page.locator('.sl-rifai');
      await carica(page); eq(await rifai.count(), 0, v + ': chi non ha lavori');
      await page.evaluate(() => localStorage.setItem('file360.lavori', '[{"id":"proteggi","scelte":{}},{"id":"word","scelte":{"langs":["eng","ita"]}},{"id":"comprimi","scelte":{}}]')); await page.reload();
      await carica(page); await page.locator('.sl-rifai', { hasText: 'Rifai: Word, in italiano e inglese' }).waitFor();
      const m = await rifai.evaluate(e => { const r = e.getBoundingClientRect(), t = e.querySelector('button > span:last-child'); return { r: [r.left, r.top, r.right, r.bottom], dentro: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, alto: r.height, taglio: t.scrollWidth - t.clientWidth, sotto: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('.sl-rifai') === e }; });
      ok(m.dentro && m.sotto && m.taglio <= 0 && m.alto >= (v === 'w320' ? 44 : 24), v + ': ' + JSON.stringify(m));
      await rifai.locator('.btn').first().click(); await page.getByText('Conversione in Word completata').waitFor({ timeout: 60000 }); eq(await page.locator('.chip.on', { hasText: 'Inglese' }).count(), 1, v + ': scelte');
      await page.keyboard.press('Escape'); await page.evaluate(() => { location.hash = '#documento'; }); await page.locator('.tool h1', { hasText: 'Il tuo documento' }).waitFor({ state: 'attached' }); eq(await rifai.count(), 0, v + ': già fatto qui');
      ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
    }
  });
  await prova('«I tuoi lavori»: quello fissato resta davanti anche dopo averne fatti altri; uno tolto torna solo se lo rifai', async () => {
    const { page } = await open(b, 'iphone13'), rifai = page.locator('.sl-rifai .btn'), letti = () => page.evaluate(() => JSON.parse(localStorage.getItem('file360.lavori')).map(x => x.id + (x.fissato ? '*' : '')).join());
    const apri = async f => { await page.evaluate(() => { location.hash = ''; }); await page.reload(); await page.locator('input[type=file]').first().setInputFiles(fx(f)); await rifai.first().waitFor(); };
    await page.evaluate(() => localStorage.setItem('file360.lavori', '[{"id":"word","scelte":{}},{"id":"comprimi","scelte":{}},{"id":"fatture","scelte":{}},{"id":"pdftesto","scelte":{}}]'));
    await apri('contratto.pdf'); await rifai.nth(1).click(); const casa = page.locator('.sl-lavori li'); await casa.nth(3).waitFor();
    eq(await casa.filter({ hasText: 'Per altri tipi di file' }).count(), 1, 'un lavoro che non va bene per il PDF'); ok(await casa.first().evaluate(e => [...e.children].every(x => x.getBoundingClientRect().height >= 44)), 'pulsanti piccoli');
    await page.getByRole('button', { name: 'Fissa Comprimi' }).click(); eq(await page.getByRole('button', { name: 'Fissa Comprimi' }).getAttribute('aria-pressed'), 'true', 'fissato');
    await page.getByRole('button', { name: 'Togli Word' }).click(); eq(await page.evaluate(() => document.activeElement.ariaLabel), 'Rimetti Word', 'fuoco'); eq(await letti(), 'comprimi*,fatture,pdftesto', 'tolto');
    await page.keyboard.press('Enter'); eq(await letti(), 'comprimi*,word,fatture,pdftesto', 'rimesso'); await page.getByRole('button', { name: 'Togli Word' }).click(); await page.keyboard.press('Escape'); await page.locator('.sl-rifai', { hasText: 'Rifai: Comprimi' }).waitFor();
    eq(await page.evaluate(() => document.activeElement.ariaLabel), 'Scegli cosa propone «Rifai»', 'fuoco alla chiusura');
    await rifai.nth(1).click(); await casa.locator('.btn', { hasText: 'PDF in testo' }).first().click(); await page.waitForFunction(() => JSON.parse(localStorage.getItem('file360.lavori'))[1].id === 'pdftesto', null, { timeout: 60000 });
    eq(await letti(), 'comprimi*,pdftesto,fatture', 'dopo un altro lavoro'); await apri('contratto.pdf'); await page.locator('.sl-rifai', { hasText: 'Rifai: Comprimi' }).waitFor();
    await openTool(page, 'word', ['contratto.pdf']); await page.waitForFunction(() => [...document.querySelectorAll('.btn-run')].filter(e => e.checkVisibility()).length === 1); await page.locator('.btn-run:visible').click(); await page.waitForFunction(() => localStorage.getItem('file360.lavori').includes('word'), null, { timeout: 60000 }); eq(await letti(), 'comprimi*,word,pdftesto,fatture', 'rifatto');
  });
  await prova('Fatture: le scelte fatte fino alla 2.83 restano e si torna a quelle iniziali senza perdere le fatture', async () => {
    const { page } = await open(b, 'desk1440'); await page.evaluate(() => localStorage.setItem('officina.fatture.cfg', '{"modo":"prestazioni","tipo":"attive","layout":"min","tipopref":false}')); await page.reload();
    await openTool(page, 'fatture', ['IT01234567890_FPR01.xml']); await page.locator('.ft-table tbody tr').first().waitFor(); const lette = () => page.evaluate(() => [document.querySelector('.ft-mode.on b').innerText, [...document.querySelectorAll('.side .seg .on')].map(e => e.innerText).join(), document.querySelectorAll('.ft-table tbody tr').length, localStorage.getItem('file360.scelte'), localStorage.getItem('officina.fatture.cfg')].join(' | '));
    eq(await lette(), 'Prestazioni | Emesse (attive),Esteso | 1 | {"fatture":{"modo":"prestazioni","layout":"min"}} | ', 'scelte di prima');
    await page.locator('.sl-iniziali').click(); eq(await lette(), 'Fatture | Emesse (attive),Standard | 1 | {} | ', 'iniziali'); ok(!page.errs.length, page.errs.join());
  });
  await prova('Immagini in PDF: tornare alle scelte iniziali non toglie le foto aggiunte', async () => {
    const { page } = await open(b, 'desk1440'); await openTool(page, 'immagini', ['foto-documento.jpg', 'timbro.png']); const foto = page.locator('.stage .cards .card .badge'); await foto.nth(1).waitFor();
    await page.setInputFiles('.ws-main input[type=file]', require('path').join(__dirname, '../fixtures/foto-documento.jpg')); await foto.nth(2).waitFor();
    await page.locator('.side .seg button', { hasText: 'Verticale' }).click(); await page.locator('.sl-iniziali').click();
    ok(await page.locator('.side .seg .on', { hasText: 'Automatico' }).count() === 1, 'orientamento non rimesso'); eq(await foto.count(), 3, 'foto');
  });
  await prova('telefono: la lettura anticipata di una scansione sta nella riga delle scelte e il piede resta basso', async () => {
    const { page } = await open(b, 'w320'); await openTool(page, 'ocr', ['scansione.pdf']); await page.locator('.sl-scelte small:visible', { hasText: /lette/ }).waitFor({ timeout: 30000 });
    const r = await page.evaluate(() => { const s = document.querySelector('.sl-scelte'), t = s.firstChild; return { piede: document.querySelector('.side-foot').offsetHeight / innerHeight, taglio: t.scrollWidth - t.clientWidth, avviso: document.querySelector('.spec-note').checkVisibility(), nome: s.getAttribute('aria-label') }; });
    ok(r.piede <= 0.155 && r.taglio <= 0 && !r.avviso && /pagine/.test(r.nome.split('opzioni')[1]), JSON.stringify(r));
    const { page: d } = await open(b, 'desk1440'); await openTool(d, 'ocr', ['scansione.pdf']); await d.locator('.spec-note:visible').waitFor({ timeout: 30000 });
  });
  await prova('computer: niente «Opzioni» in basso, il pannello è già accanto; telefono: dove le opzioni si vedono (Comprimi) il pulsante non serve', async () => {
    const { page } = await open(b, 'desk1280'); await openTool(page, 'ocr', ['contratto.pdf']); await page.waitForSelector('.side-foot .btn-run'); await page.waitForTimeout(400);
    ok(!(await page.locator('.sl-opz').isVisible()), '«Opzioni» sul computer');
    const { page: t } = await open(b, 'iphone13'); await openTool(t, 'comprimi', ['contratto.pdf']); await t.waitForSelector('.side-foot .btn-run'); await t.waitForTimeout(400);
    ok(!(await t.locator('.sl-opz').isVisible()), '«Opzioni» in Comprimi');
  });

  await prova('portatile: Confronta sta tutto nel suo posto; in PDF in Excel pagina e foglio si alternano con due linguette', async () => {
    const { page } = await open(b, 'desk1280', 'light', { viewport: { width: 1024, height: 768 } });
    const vai = async (id, f) => { await page.evaluate(i => { location.hash = i; }, id); const c = page.locator('.stage input[type=file]:not([capture])').first(); await c.waitFor({ state: 'attached' }); await c.setInputFiles(f.map(fx)); };
    await vai('confronta', ['autentica-originale.pdf', 'autentica-modificata.pdf']);
    await page.waitForSelector('.cf-pages canvas', { timeout: 30000 });
    const fuori = () => page.evaluate(() => { const m = document.querySelector('.cf-ws'), r = m.getBoundingClientRect(); return [m.scrollWidth - m.clientWidth, ...[...m.querySelectorAll('*')].filter(e => { const q = e.getBoundingClientRect(); return q.width && q.right > r.right + 1 && !e.closest('.cf-scroll'); }).map(e => e.className)].filter(Boolean); });
    ok(!(await fuori()).length, 'Confronta tagliata: ' + await fuori());
    ok(await page.locator('.cf-filters .chip', { hasText: '(0)' }).count() === 0, 'filtri che non trovano niente');
    // pannello chiuso: le pagine si ridisegnano più grandi e il pulsante principale passa in alto
    const largo = () => page.evaluate(() => document.querySelector('.cf-pages canvas')?.clientWidth || 0), prima = await largo();
    await page.click('.th-lato'); await page.waitForFunction(w => document.querySelector('.cf-pages canvas')?.clientWidth > w * 1.6, prima, { timeout: 5000 });
    ok(await page.locator('.cf-crea').isVisible() && !(await fuori()).length, 'pannello chiuso: manca «Crea il confronto» o esce qualcosa');
    await vai('excel', ['estratto-conto.pdf']); await page.waitForSelector('.xl-grid', { state: 'attached', timeout: 30000 });
    const misure = () => page.evaluate(() => ['.stage .v-canvas', '.xl-right'].map(s => { const e = document.querySelector(s); return [Math.round(e.getBoundingClientRect().width), getComputedStyle(e).visibility === 'visible']; }));
    await page.waitForFunction(() => document.querySelector('.stage .v-canvas')?.getBoundingClientRect().width >= 330, null, { timeout: 5000 });
    let m = await misure(); ok(m[0][1] && !m[1][1] && m[1][0] >= 330, 'linguetta della pagina: ' + JSON.stringify(m));
    await page.locator('.xl-ling', { hasText: 'Foglio' }).click(); m = await misure(); ok(!m[0][1] && m[1][1], 'linguetta del foglio: ' + JSON.stringify(m));
    // con più posto tornano affiancati
    await page.click('.th-lato'); await page.waitForFunction(() => !document.querySelector('.xl-ling-r').offsetWidth);
    m = await misure(); ok(m.every(x => x[0] >= 330 && x[1]), 'affiancati: ' + JSON.stringify(m));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('menu ridotto: col mouse sopra si allarga coi nomi, fuori torna piccolo; il documento e le icone non si muovono', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'modifica');
    await page.mouse.move(900, 500); await page.waitForTimeout(600);
    const misura = () => page.evaluate(() => {
      const x = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round); };
      const n = document.querySelector('.sl-voce[data-id="modifica"] .sl-v-n').getBoundingClientRect();
      return { menu: x('.sl-menu')[2], stage: x('#main .tool[data-spazio] .stage').join(), ic: x('.sl-voce[data-id="modifica"] .sl-v-ic'), rid: x('.sl-m-riduci'), nome: n.width > 0 && document.elementFromPoint(n.left + 4, n.top + n.height / 2)?.closest('.sl-voce')?.dataset.id === 'modifica' };
    });
    const prima = await misura(); ok(prima.menu < 90 && !prima.nome, 'il menu non parte ridotto: ' + JSON.stringify(prima));
    const sopra = () => page.mouse.move(prima.ic[0] + 10, prima.ic[1] + 10);
    await sopra(); const dentro = await quando(() => misura(), dentro => dentro.menu > 200 && dentro.nome && dentro.stage === prima.stage);
    ok(dentro.menu > 200 && dentro.nome, 'col mouse sopra non si allarga: ' + JSON.stringify(dentro));
    ok(dentro.stage === prima.stage, 'il documento si sposta: ' + prima.stage + ' → ' + dentro.stage);
    for (const k of ['ic', 'rid']) ok(Math.abs(dentro[k][0] - prima[k][0]) <= 2 && Math.abs(dentro[k][1] - prima[k][1]) <= 1, `${k} si sposta sotto il mouse: ${prima[k]} → ${dentro[k]}`);
    await page.mouse.move(900, 500); ok(await diventa(async () => (await misura()).menu < 90), 'uscendo col mouse non torna piccolo');
    // scelto uno strumento dal menu allargato, uscendo torna piccolo anche nella schermata nuova
    await sopra(); await page.waitForTimeout(400); await scegli(page, 'annota');
    await page.mouse.move(900, 500); await page.waitForTimeout(500);
    ok((await misura()).menu < 90, 'dopo il cambio di strumento resta largo');
    // il pulsante lo tiene largo anche a mouse fuori
    await sopra(); await page.waitForTimeout(400); await page.click('.sl-m-riduci');
    await page.mouse.move(900, 500); await page.waitForTimeout(500);
    ok((await misura()).menu > 200, 'allargato col pulsante non resta largo');
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\nspazio di lavoro: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
