// Strumenti fusi nello spazio di lavoro, fase 1 (src/app/incolla.js, Organizza ora in src/app/pagine.js, Modifica):
// in Organizza si aggiungono PDF e immagini trascinandoli sulle pagine (dove li lasci), incollandoli (Ctrl+V) o scegliendoli;
// ogni pagina si gira con i tasti sotto la miniatura, «Ruota» gira tutte (o le selezionate); le pagine si copiano e si
// incollano (Ctrl+C/X/V); trascinando una pagina vicino al bordo la zona scorre da sola. Un file incollato va dove ha senso:
// nel riquadro di caricamento, nella home, in Modifica come immagine sulla pagina, altrimenti «Aggiungi al documento».
// In Modifica Ctrl+C/V e Ctrl+D copiano gli elementi. Il PDF che esce ha le pagine aggiunte e girate. Nessun errore in console.
// Fase 2 (src/app/pagine.js): Organizza, Ruota, Unisci, Dividi ed Estrai sono una sola vista «Pagine»; le pagine selezionate
// valgono anche negli altri strumenti; le forbici fra due pagine dividono in più file; Unisci mostra un colore per file.
// Fase 3 (src/app/menu-pagina.js): tasto destro (o pressione lunga) su una pagina in ogni visore e in Pagine: ruota, duplica,
// elimina, estrai, copia come immagine; «Firma qui», «Oscura dati qui», «Rendi ricercabile» aprono lo strumento su quella
// pagina. Un file lasciato su una pagina entra lì, di qualunque tipo (PDF, foto, fattura XML, .p7m, CSV); incollato, si
// sceglie dove (e la scelta poi vale da sola). In Modifica l'immagine lasciata va nel punto esatto. Schede di Pagine
// leggere: solo i tasti per girarle. Al telefono il menu sale dal basso e si apre anche dal tasto «⋯»; c'è anche in OCR.
// Fase 4 (comprimi.js, visore.js, comandi.js, spazio-lavoro/sottofondo.js): Comprimi dice il peso di ogni livello prima (e il
// peso vero gli corrisponde) e con un limite sceglie da solo il livello; Filigrana e Numeri si vedono sulla pagina e sulle
// miniature mentre si cambiano; Ctrl+K capisce i comandi scritti e li esegue sul documento; i lavori lunghi vanno avanti
// mentre si usano altri strumenti, con un pallino nel menu, e il risultato entra nel documento.
// Fase 5 (passaggi e due documenti affiancati): in passaggi.test.js.
const fs = require('fs');
const { quando, diventa, chromium, open, openTool, fx, closeAll, idle } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  const prova = async (nome, f) => { if (solo && !nome.includes(solo)) return; await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
  const b64 = n => fs.readFileSync(fx(n)).toString('base64');
  // file nella pagina, dai byte delle prove
  const FILE = `(l) => l.map(([n, t, d]) => new File([Uint8Array.from(atob(d), c => c.charCodeAt(0))], n, { type: t }))`;
  const dati = (...n) => n.map(x => [x, /\.pdf$/.test(x) ? 'application/pdf' : /\.xml$/.test(x) ? 'text/xml' : /\.csv$/.test(x) ? 'text/csv' : /\.p7m$/.test(x) ? '' : 'image/jpeg', b64(x)]);
  const incolla = (p, files, testo = null) => p.evaluate(([F, l, t]) => {
    const dt = new DataTransfer(); eval(F)(l).forEach(f => dt.items.add(f)); if (t != null) dt.setData('text/plain', t);
    document.activeElement?.blur?.(); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [FILE, files, testo]);
  // il punto: a destra a metà (Pagine: dopo la scheda), o la frazione [x, y] del riquadro
  const lascia = (p, sel, files, k = null) => p.evaluate(([F, l, s, k]) => {
    const dt = new DataTransfer(); eval(F)(l).forEach(f => dt.items.add(f));
    const el = document.querySelector(s), r = el.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: k ? r.left + r.width * k[0] : r.right - 4, clientY: k ? r.top + r.height * k[1] : r.top + r.height / 2 };
    el.dispatchEvent(new DragEvent('dragenter', o)); el.dispatchEvent(new DragEvent('dragover', o)); el.dispatchEvent(new DragEvent('drop', o));
    return [o.clientX, o.clientY];
  }, [FILE, files, sel, k]);
  const carica = async (p, f = 'contratto.pdf') => {
    await p.locator('.wb-input').setInputFiles(fx(f));
    await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
  };
  const scegli = async (p, id) => {
    await p.click(`.sl-voce[data-id="${id}"]`);
    await p.waitForFunction(i => document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page' && document.querySelector('#main .tool[data-spazio] .stage .ws'), id, { timeout: 30000 });
  };
  const etichette = p => p.evaluate(() => [...document.querySelectorAll('.ord-zona .cards .card .page-label')].map(x => x.textContent));
  // il documento attivo: pagine e rotazione di ciascuna
  const uscito = p => p.evaluate(async () => { const v = file360.Flow.current(); const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise; const r = []; for (let i = 1; i <= d.numPages; i++) r.push((await d.getPage(i)).rotate); return r; });

  await prova('Organizza: ruota una pagina dal suo tasto e tutte dal pannello; aggiunge un PDF lasciato sulle pagine e foto incollate; il PDF esce con tutto', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.ord-zona .cards .card');
    const n0 = (await etichette(page)).length;
    // tasto sotto la prima pagina, poi «A destra» (nessuna selezionata: tutte)
    await page.locator('.ord-zona .card').first().getByRole('button', { name: 'Ruota a destra', exact: true }).click();
    ok(await page.evaluate(() => document.querySelector('.ord-zona .card .rot-flag:not([hidden])')?.textContent) === '90°', 'la prima pagina non mostra 90°');
    await page.getByRole('button', { name: 'A destra', exact: true }).click();
    ok(await page.evaluate(() => [...document.querySelectorAll('.ord-zona .card .rot-flag')].map(x => x.hidden ? '0' : x.textContent).join()) === ['180°', ...Array(n0 - 1).fill('90°')].join(), 'rotazioni dopo «A destra»');
    // un PDF lasciato sulla prima pagina entra subito dopo di lei
    await lascia(page, '.ord-zona .card', dati('appunti-2.pdf')); await idle(page);
    await page.waitForFunction(n => document.querySelectorAll('.ord-zona .cards .card').length > n, n0, { timeout: 20000 });
    const e1 = await etichette(page);
    ok(e1[0] === 'Originale 1' && /^appunti-2/.test(e1[1]), 'il PDF non è entrato dopo la prima pagina: ' + e1.join(' | '));
    const nAgg = e1.length - n0;
    // una foto incollata: in fondo (dopo le selezionate: ora lo sono le pagine appena aggiunte)
    await page.click('.ord-selbar >> text=Nessuna').catch(() => {});
    await page.keyboard.press('Escape');
    await incolla(page, dati('foto-documento.jpg')); await idle(page);
    await page.waitForFunction(n => document.querySelectorAll('.ord-zona .cards .card').length === n, e1.length + 1, { timeout: 20000 });
    ok(/foto-documento|immagine/.test((await etichette(page)).at(-1)), 'la foto non è in fondo: ' + (await etichette(page)).at(-1));
    // Annulla toglie la foto; Ripeti la rimette
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    ok((await etichette(page)).length === e1.length, 'Ctrl+Z non toglie la foto');
    await page.keyboard.press('Control+y'); await page.waitForTimeout(200);
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 2, null, { timeout: 60000 });
    const rot = await uscito(page);
    ok(rot.length === n0 + nAgg + 1, 'pagine nel PDF: ' + rot.length);
    ok(rot[0] === 180 && rot.slice(1 + nAgg, 1 + nAgg + n0 - 1).every(r => r === 90) && rot.slice(1, 1 + nAgg).every(r => r === 0), 'rotazioni nel PDF: ' + rot.join());
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Organizza: copia, taglia e incolla le pagine (anche R per girare le selezionate)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.ord-zona .cards .card');
    const n0 = (await etichette(page)).length;
    await page.locator('.ord-zona .card').nth(0).click();
    await page.keyboard.press('r');
    ok(await page.evaluate(() => document.querySelector('.ord-zona .card .rot-flag:not([hidden])')?.textContent) === '90°', 'R non gira la selezionata');
    // copia della prima (segno negli appunti) e incolla dopo l'ultima selezionata: la seleziono
    const segno = await page.evaluate(() => { const dt = new DataTransfer(); document.body.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); });
    ok(/^file360-pagine:/.test(segno), 'nessun segno negli appunti: ' + segno);
    await page.keyboard.press('Escape');
    await page.locator('.ord-zona .card').nth(n0 - 1).click();
    await incolla(page, [], segno); await idle(page);
    const e = await etichette(page);
    ok(e.length === n0 + 1 && e.at(-1) === 'Originale 1', 'pagina incollata: ' + e.join(' | '));
    ok(await page.evaluate(() => [...document.querySelectorAll('.ord-zona .card')].at(-1).querySelector('.rot-flag').textContent) === '90°', 'la copia non è girata come l’originale');
    // taglia l'ultima: torna com'era
    await page.evaluate(() => document.body.dispatchEvent(new ClipboardEvent('cut', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })));
    ok((await etichette(page)).length === n0, 'taglia non toglie la pagina');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Organizza: trascinando una pagina vicino al bordo basso la zona scorre da sola (300 pagine)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'lungo-300.pdf'); await scegli(page, 'ordina');
    await page.waitForSelector('.ord-zona .cards .card');
    const sc = () => page.evaluate(() => { let n = document.querySelector('.ord-zona .cards'); for (; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n.scrollTop; } return document.scrollingElement.scrollTop; });
    const y0 = await sc();
    await page.evaluate(() => {
      const c = document.querySelector('.ord-zona .card'), dt = new DataTransfer();
      c.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      const giu = () => document.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 600, clientY: innerHeight - 6 }));
      giu(); window.__giu = setInterval(giu, 50);
    });
    // lo scorrimento automatico va a fotogrammi: sotto carico ne arrivano meno, si aspetta fino a 3 s
    let y1 = y0;
    for (let t = 0; t < 3000 && y1 - y0 <= 300; t += 250) (await page.waitForTimeout(250), (y1 = await sc()));
    await page.evaluate(() => { clearInterval(window.__giu); document.querySelector('.ord-zona .card').dispatchEvent(new DragEvent('dragend', { bubbles: true })); });
    await page.waitForTimeout(150);
    const y2 = await sc(); await page.waitForTimeout(300);
    ok(y1 - y0 > 300, `non scorre: ${y0} → ${y1}`);
    ok((await sc()) === y2, 'continua a scorrere dopo aver lasciato la pagina');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
    return `(${Math.round(y1 - y0)} px in 0,7 s)`;
  });

  await prova('un file incollato va dove ha senso: riquadro di uno strumento, home, documento aperto (si sceglie dove: «In fondo»)', async () => {
    const { page } = await open(b, 'desk1440');
    // home: il PDF incollato si apre come documento
    await incolla(page, dati('contratto.pdf'));
    await page.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 }); await idle(page);
    // documento aperto, in Visualizza: un altro PDF incollato chiede dove; «In fondo» lo aggiunge in una versione nuova, restando qui
    await incolla(page, dati('appunti-2.pdf'));
    await page.locator('.toast.act', { hasText: 'dove lo metto' }).getByRole('button', { name: 'In fondo' }).click();
    await page.waitForFunction(() => file360.Flow.state().n === 2 && file360.Flow.current().pages > 3, null, { timeout: 30000 });
    ok(await page.evaluate(() => !!document.querySelector('.sl-vedi') && /^Aggiunto appunti-2/.test(file360.Flow.state().labels[1])), 'non è rimasto in Visualizza con la versione nuova');
    // la volta dopo non lo chiede più (vale l'ultima scelta), finché non si sceglie «Chiedimelo di nuovo»
    await page.waitForFunction(() => !document.querySelector('.sl-fantasma'), null, { timeout: 20000 }); await idle(page);
    await incolla(page, dati('appunti-2.pdf'));
    await page.waitForFunction(() => file360.Flow.state().n === 3, null, { timeout: 30000 });
    ok(!(await page.locator('.toast.act', { hasText: 'dove lo metto' }).count()), 'ha chiesto di nuovo dove metterlo');
    await page.locator('.sl-pila-nota').getByRole('button', { name: 'Chiedimelo di nuovo' }).click();
    await page.waitForFunction(() => !document.querySelector('.sl-fantasma'), null, { timeout: 20000 }); await idle(page);
    await incolla(page, dati('appunti-2.pdf'));
    await page.locator('.toast.act', { hasText: 'dove lo metto' }).waitFor({ timeout: 20000 });
    // pagina di uno strumento senza file: come se lo avessi trascinato nel riquadro
    const p2 = (await open(b, 'desk1440')).page;
    await p2.evaluate(() => { location.hash = 'comprimi'; }); await p2.waitForSelector('.tool .dropzone');
    await incolla(p2, dati('contratto.pdf'));
    await p2.waitForSelector('#main .tool .ws', { timeout: 30000 });
    ok(!page.errs.length && !p2.errs.length, 'errori: ' + [...page.errs, ...p2.errs].join('\n'));
  });

  await prova('Modifica: un’immagine incollata va sulla pagina; Ctrl+C/Ctrl+V e Ctrl+D copiano l’elemento', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'modifica');
    await page.waitForSelector('.v-overlay', { timeout: 30000 }); await idle(page);
    await incolla(page, dati('foto-documento.jpg'));
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 1, null, { timeout: 20000 });
    await page.keyboard.press('Control+c');
    await incolla(page, [], 'file360-elemento');
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 2, null, { timeout: 5000 });
    await page.keyboard.press('Control+d');
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 3, null, { timeout: 5000 });
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 2, null, { timeout: 5000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  /* Fase 2: Organizza, Ruota, Unisci, Dividi ed Estrai sono una sola vista «Pagine» (src/app/pagine.js) */
  await prova('Pagine: le pagine selezionate valgono anche in OCR e Numeri di pagina (selezione condivisa)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.pg-cards .card');
    await page.locator('.pg-cards .card').nth(1).click(); await page.locator('.pg-cards .card').nth(2).click({ modifiers: ['Shift'] });
    ok(/2 di 3/.test(await page.locator('.ord-count').innerText()), 'selezione: ' + await page.locator('.ord-count').innerText());
    const campo = () => page.waitForFunction(() => [...document.querySelectorAll('.tool .side input')].filter(x => x.offsetParent && x.value === '2-3').length === 1, null, { timeout: 15000 }).then(() => true, () => false);
    await scegli(page, 'ocr');
    ok(await campo(), 'OCR non parte dalle pagine 2-3');
    await scegli(page, 'numeri');
    ok(await campo(), 'Numeri di pagina non parte dalle pagine 2-3');
    await scegli(page, 'immaginipdf');
    ok(await campo(), 'PDF in immagini non parte dalle pagine 2-3');
    // Modifica e Oscura si aprono sulla prima pagina scelta
    for (const id of ['modifica', 'oscura']) {
      await scegli(page, id);
      ok(await page.waitForFunction(() => document.querySelector('.tool .v-pageno')?.textContent.trim() === '2 / 3', null, { timeout: 15000 }).then(() => true, () => false), id + ' non parte dalla pagina 2: ' + await page.locator('.tool .v-pageno').first().textContent().catch(() => '?'));
    }
    // tornando a Pagine le stesse pagine sono ancora selezionate
    await scegli(page, 'ordina'); await page.waitForSelector('.pg-cards .card');
    ok(await page.locator('.pg-cards .card.sel').count() === 2, 'Pagine ha perso la selezione');
    // titolo della vista e barra della selezione su una riga, con le azioni meno usate in «Altro»
    ok((await page.locator('.toolhead h1').first().textContent()).trim() === 'Pagine', 'titolo: ' + await page.locator('.toolhead h1').first().textContent());
    const barra = await page.locator('.ord-selbar').boundingBox();
    ok(barra.height < 64, 'barra della selezione su più righe: ' + barra.height);
    await page.locator('.pg-altro > button').click();
    const voci = (await page.locator('.pg-altro-m button:visible').allInnerTexts()).map(t => t.trim());
    ok(['Estrai', 'Duplica', 'Dividi qui', 'Inverti'].every(v => voci.includes(v)), 'voci di «Altro»: ' + voci.join(', '));
    await page.locator('.pg-altro-m button', { hasText: 'Inverti' }).click();
    ok(await page.locator('.pg-cards .card.sel').count() === 1 && await page.locator('.pg-altro-m').isHidden(), 'Inverti dal menu «Altro»');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Pagine da Unisci: le pagine di tutti i file, un colore per file, i file si riordinano a blocchi; il PDF esce con tutte', async () => {
    const { page } = await open(b, 'desk1440');
    await openTool(page, 'unisci', ['contratto.pdf', 'foto-documento.jpg', 'appunti-2.pdf']); await idle(page);
    await page.waitForFunction(() => document.querySelectorAll('.pg-f').length === 3, null, { timeout: 30000 });
    ok((await page.locator('.toolhead h1').first().textContent()).trim() === 'Pagine · Unisci', 'titolo: ' + await page.locator('.toolhead h1').first().textContent());
    const e0 = await page.evaluate(() => [...document.querySelectorAll('.pg-cards .card .page-label')].map(x => x.textContent));
    ok(e0.length === 6 && /^contratto/.test(e0[0]) && /^foto-documento/.test(e0[3]) && /^appunti-2/.test(e0[4]), 'pagine: ' + e0.join(' | '));
    ok(await page.evaluate(() => new Set([...document.querySelectorAll('.pg-cards .card')].map(c => c.style.getPropertyValue('--pg-f'))).size) === 3, 'un colore per file');
    await page.locator('.pg-f').first().getByRole('button', { name: 'Sposta il file dopo' }).click();
    const e1 = await page.evaluate(() => [...document.querySelectorAll('.pg-cards .card .page-label')].map(x => x.textContent));
    ok(/^foto-documento/.test(e1[0]) && /^contratto/.test(e1[1]), 'riordino dei file: ' + e1.join(' | '));
    await page.click('.stage .btn-run'); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
    ok((await uscito(page)).length === 6, 'pagine nel PDF unito');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Pagine: le forbici fra due pagine dividono in più file; «Applica» e il cambio di strumento non dividono', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.pg-cards .card');
    ok(await page.locator('.pg-dividi').isHidden(), 'Dividi visibile senza tagli');
    await page.locator('.pg-cards .card').nth(1).hover(); await page.locator('.pg-cards .card').nth(1).locator('.pg-forbice').click();
    ok(/Dividi in 2 file/.test(await page.locator('.pg-dividi').innerText()), 'pulsante: ' + await page.locator('.pg-dividi').innerText());
    ok(await page.evaluate(() => [...document.querySelectorAll('.pg-cards .pg-gruppo')].map(g => g.style.background).filter(Boolean).length) === 3, 'colori dei file mancanti');
    await page.click('.pg-dividi'); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
    ok(/2 file|\.zip/i.test(await page.locator('.modal.res').innerText()), 'risultato: ' + (await page.locator('.modal.res').innerText()).slice(0, 160));
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    // i tagli non sono modifiche al documento: cambiando strumento non nasce una versione nuova
    await scegli(page, 'numeri');
    const st = await page.evaluate(() => file360.Flow.state());
    ok(st.n === 1, 'versioni: ' + JSON.stringify(st));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  /* Fase 3: le azioni vengono dalle pagine; ogni file trascinato diventa pagine (src/app/menu-pagina.js) */
  const voci = p => p.evaluate(() => [...document.querySelectorAll('.ed-cm-pop .ed-cm-i')].map(x => x.textContent.replace(/(R|Maiusc\+R|Canc)$/, '')));
  await prova('tasto destro su una pagina: in Visualizza ruota la pagina della miniatura; «Oscura dati qui» apre Oscura su quella pagina; «Firma qui» apre Modifica con la firma', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await idle(page);
    // «⋯» nella barra del visore: compare passando sul visore e apre le azioni della pagina che si vede
    await page.locator('.sl-vedi .v-scroll').hover(); ok(await diventa(async () => await page.evaluate(() => getComputedStyle(document.querySelector('.sl-vedi .v-altro')).opacity) === '1'), '«⋯» non compare sul visore');
    await page.locator('.sl-vedi .v-float').getByRole('button', { name: /^Azioni sulla pagina/ }).click();
    ok(/Pagina 1 di 3/.test(await page.locator('.ed-cm-pop').innerText()), 'il «⋯» del visore non apre il menu');
    await page.keyboard.press('Escape');
    await page.locator('.v-th').nth(1).click({ button: 'right' });
    const v = await voci(page);
    ok(['Ruota a destra', 'Duplica', 'Elimina', 'Estrai in un PDF a sé', 'Copia come immagine', 'Firma qui', 'Oscura dati qui', 'Rendi ricercabile (OCR)'].every(x => v.includes(x)), 'voci: ' + v.join(' | '));
    await page.getByRole('menuitem', { name: 'Ruota a destra' }).click();
    await page.waitForFunction(() => file360.Flow.state().n === 2, null, { timeout: 20000 });
    ok((await uscito(page)).join() === '0,90,0', 'rotazioni: ' + (await uscito(page)).join());
    await page.waitForFunction(() => !document.querySelector('.sl-fantasma') && document.querySelector('.sl-vedi .v-pageno')?.textContent === '2 / 3', null, { timeout: 20000 });
    await page.locator('.v-th').nth(2).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Oscura dati qui' }).click();
    await page.waitForFunction(() => document.querySelector('.sl-voce[data-id="oscura"]')?.getAttribute('aria-current') === 'page' && document.querySelector('.v-pageno')?.textContent === '3 / 3', null, { timeout: 30000 });
    await idle(page);
    await page.locator('.v-th').first().click({ button: 'right' });
    ok(!(await voci(page)).includes('Oscura dati qui'), 'nel menu di Oscura c’è «Oscura dati qui»');
    await page.getByRole('menuitem', { name: 'Firma qui' }).click();
    await page.waitForFunction(() => document.querySelector('.sl-voce[data-id="modifica"]')?.getAttribute('aria-current') === 'page' && document.querySelector('.v-pageno')?.textContent === '1 / 3', null, { timeout: 30000 });
    await page.waitForSelector('.scrim .modal canvas', { timeout: 30000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Pagine: schede leggere (solo ruota); tasto destro sulle pagine selezionate agisce su tutte, su un’altra solo su lei; Alt+frecce spostano', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.pg-cards .card');
    // sotto la pagina: i due tasti per girarla e «⋯», che col mouse compare solo passandoci sopra
    const op = () => page.evaluate(() => getComputedStyle(document.querySelector('.pg-cards .card .card-altro')).opacity);
    ok((await page.locator('.pg-cards .card').first().locator('.card-acts button').count()) === 3, 'la scheda non ha tre tasti');
    await page.mouse.move(5, 5);
    ok(await diventa(async () => (await op()) === '0'), '«⋯» visibile senza passare sulla pagina');
    ok(await diventa(async () => { await page.locator('.pg-cards .card').first().hover(); return (await op()) === '1'; }), '«⋯» non compare passando sulla pagina');
    await page.locator('.pg-cards .card').first().locator('.card-altro').click();
    ok(/Pagina 1 di 3/.test(await page.locator('.ed-cm-pop').innerText()), 'il tasto «⋯» non apre il menu della pagina');
    await page.keyboard.press('Escape');
    await page.locator('.pg-cards .card').nth(0).click(); await page.locator('.pg-cards .card').nth(1).click({ modifiers: ['Shift'] });
    await page.locator('.pg-cards .card').nth(1).click({ button: 'right' });
    ok(/2 pagine selezionate/.test(await page.locator('.ed-cm-pop').innerText()), 'il menu non parla delle selezionate');
    await page.getByRole('menuitem', { name: 'Duplica le pagine' }).click();
    ok((await etichette(page)).join() === 'Originale 1,Originale 1,Originale 2,Originale 2,Originale 3', 'dopo «Duplica le pagine»: ' + (await etichette(page)).join());
    await page.locator('.pg-cards .card').nth(4).click({ button: 'right' });
    ok(/Pagina 5 di 5/.test(await page.locator('.ed-cm-pop').innerText()), 'menu della pagina non selezionata');
    await page.getByRole('menuitem', { name: 'Sposta all’inizio' }).click();
    await page.locator('.pg-cards .card').nth(4).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Pagina bianca dopo' }).click();
    await page.locator('.pg-cards .card').nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Elimina/ }).click();
    ok((await etichette(page)).join() === 'Originale 1,Originale 1,Originale 2,Originale 2,Pagina bianca', 'dopo sposta, bianca, elimina: ' + (await etichette(page)).join());
    // tastiera: Alt+freccia sposta la pagina col fuoco e lo annuncia
    await page.locator('.pg-cards .card').nth(4).getByRole('button', { name: 'Ruota a destra' }).focus();
    await page.keyboard.press('Alt+ArrowLeft');
    await page.waitForFunction(() => /posizione 4 di 5/.test(document.getElementById('sr-say')?.textContent) && document.activeElement?.getAttribute('aria-label') === 'Ruota a destra', null, { timeout: 5000 });
    ok((await etichette(page))[3] === 'Pagina bianca', 'Alt+← non ha spostato la pagina');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('un file lasciato su una pagina entra subito dopo, di qualunque tipo: fattura XML, .p7m in Pagine; in Modifica l’immagine va dove la lasci', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await idle(page);
    await lascia(page, '.v-th', dati('IT01234567890_FPR01.xml'), [0.5, 0.5]);
    await page.waitForFunction(() => file360.Flow.state().n === 2 && file360.Flow.current().pages > 3, null, { timeout: 30000 });
    ok(await page.evaluate(() => /^Aggiunto IT01234567890_FPR01/.test(file360.Flow.state().labels[1])), 'etichetta: ' + (await page.evaluate(() => file360.Flow.state().labels.join())));
    await scegli(page, 'ordina'); await page.waitForSelector('.pg-cards .card');
    const n0 = (await etichette(page)).length;
    await lascia(page, '.pg-cards .card', dati('delibera.pdf.p7m'));
    await page.waitForFunction(n => document.querySelectorAll('.pg-cards .card').length > n, n0, { timeout: 30000 });
    await scegli(page, 'modifica'); await page.waitForSelector('.v-overlay', { timeout: 30000 }); await idle(page);
    const [x, y] = await lascia(page, '.v-overlay', dati('foto-documento.jpg'), [0.3, 0.6]);
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 1, null, { timeout: 20000 });
    const c = await page.evaluate(() => { const r = document.querySelector('.v-overlay .it-img').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    ok(Math.abs(c[0] - x) < 3 && Math.abs(c[1] - y) < 3, `immagine centrata in ${c.map(Math.round)}, lasciata in ${[x, y].map(Math.round)}`);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('al telefono il menu della pagina sale dal basso, e si apre anche dal tasto «⋯» (visore, Pagine, OCR)', async () => {
    const { page } = await open(b, 'iphone13');
    await carica(page); await idle(page);
    await page.locator('.sl-vedi .v-float').getByRole('button', { name: /^Azioni sulla pagina/ }).click();
    // il pannello sale in 0,18 s
    const r = await quando(() => page.evaluate(() => { const m = document.querySelector('.ed-cm-pop.foglio'); const q = m?.getBoundingClientRect(); return q && [Math.round(q.left), Math.round(q.right), Math.round(q.bottom), innerWidth, innerHeight]; }), r => r && r[0] === 0 && r[1] === r[3] && Math.abs(r[2] - r[4]) <= 1);
    ok(r && r[0] === 0 && r[1] === r[3] && Math.abs(r[2] - r[4]) <= 1, 'il menu non è un pannello in basso: ' + r);
    ok(/Pagina 1 di 3/.test(await page.locator('.ed-cm-pop').innerText()), 'intestazione: ' + await page.locator('.ed-cm-pop').innerText());
    await page.locator('.ed-cm-velo').click({ position: { x: 20, y: 20 } });
    ok(!(await page.locator('.ed-cm-pop').count()), 'il velo non chiude il menu');
    const f = await page.evaluate(() => { const q = document.querySelector('.sl-vedi .v-float').getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth; });
    ok(f, 'la barra della pagina esce dallo schermo');
    await page.evaluate(() => file360.Flow.go('ordina'));
    await page.waitForSelector('.pg-cards .card .card-acts');
    ok((await page.locator('.pg-cards .card').first().locator('.card-acts button').count()) === 3, 'la scheda non ha il tasto «⋯»');
    await page.locator('.pg-cards .card').nth(1).getByRole('button', { name: 'Altre azioni sulla pagina' }).click();
    ok(/Pagina 2 di 3/.test(await page.locator('.ed-cm-pop.foglio').innerText()), 'menu della scheda');
    await page.getByRole('menuitem', { name: 'Duplica' }).click();
    ok((await etichette(page)).length === 4, 'dopo «Duplica»: ' + (await etichette(page)).join());
    await page.evaluate(() => file360.Flow.go('ocr'));
    await page.waitForSelector('.ws .cards .card .card-acts', { timeout: 30000 });
    await page.locator('.ws .cards .card').nth(2).getByRole('button', { name: 'Azioni sulla pagina' }).click();
    const v = await voci(page);
    ok(/Pagina 3 di/.test(await page.locator('.ed-cm-pop.foglio').innerText()) && v.includes('Ruota a destra') && !v.includes('Rendi ricercabile (OCR)'), 'menu in OCR: ' + v.join(' | '));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('tasto destro nella griglia di OCR: ruota la pagina e OCR riparte sul documento nuovo', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ocr');
    await page.waitForSelector('.ws .cards .card');
    await page.locator('.ws .cards .card').nth(2).hover();
    await page.locator('.ws .cards .card').nth(2).locator('.card-altro').click();
    ok(/Pagina 3 di 3/.test(await page.locator('.ed-cm-pop').innerText()), 'il «⋯» della miniatura non apre il menu');
    await page.keyboard.press('Escape');
    await page.locator('.ws .cards .card').nth(1).click({ button: 'right' });
    ok((await voci(page)).includes('Modifica il testo qui'), 'voci: ' + (await voci(page)).join(' | '));
    await page.getByRole('menuitem', { name: 'Ruota a destra' }).click();
    await page.waitForFunction(() => file360.Flow.state().n === 2, null, { timeout: 20000 });
    ok((await uscito(page)).join() === '0,90,0', 'rotazioni: ' + (await uscito(page)).join());
    await page.waitForSelector('.ws .cards .card', { timeout: 30000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  /* —— fase 4 —— */
  const comando = async (p, frase) => {
    // la ricerca chiusa da poco resta nella pagina il tempo della dissolvenza: si scrive in quella nuova
    await p.waitForFunction(() => !document.querySelector('.cmd-overlay'));
    await p.keyboard.press('Control+k'); await p.waitForSelector('.cmd-input');
    await p.waitForFunction(() => !!file360.Comandi && document.querySelector('.cmd .cmd-empty-tags'));
    await p.fill('.cmd-input', frase);
  };
  const versioni = (p, n, timeout = 60000) => p.waitForFunction(k => file360.Flow.state()?.n === k, n, { timeout });
  // quanto inchiostro c'è in un canvas (punti non trasparenti)
  const inchiostro = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].map(c => { if (!c.width || c.style.opacity === '0') return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }), sel);

  await prova('Comprimi: il peso di ogni livello si sa prima ed è quello vero; con un limite sceglie da solo il livello', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'scansione.pdf'); await scegli(page, 'comprimi');
    await page.waitForFunction(() => document.querySelectorAll('.level .lv-peso:not([data-bozza]) b').length === 4, null, { timeout: 60000 });
    const kb = await page.$$eval('.level .lv-peso b', x => x.map(e => { const m = e.textContent.match(/([\d.,]+)\s*(KB|MB)/); return parseFloat(m[1].replace('.', '').replace(',', '.')) * (m[2] === 'MB' ? 1024 : 1); }));
    ok(kb[0] >= kb[1] && kb[1] > kb[2] && kb[2] > kb[3], 'i pesi non calano: ' + kb.join());
    // «Altro» con un limite che solo «Forte» rispetta
    const max = ((kb[1] + kb[2]) / 2 / 1024).toFixed(2);
    await page.locator('.side').getByRole('button', { name: 'Altro', exact: true }).click();
    await page.getByLabel('Peso massimo in MB').fill(max);
    ok(await page.getAttribute('.level.on', 'data-level') === 'strong', 'livello scelto: ' + await page.getAttribute('.level.on', 'data-level'));
    await page.click('.stage .btn-run'); await versioni(page, 2);
    const vero = await page.evaluate(() => file360.Flow.current().bytes.length / 1024);
    ok(Math.abs(vero - kb[2]) < kb[2] * 0.15 && vero <= max * 1024, `stima ${kb[2]} KB, vero ${vero.toFixed(0)} KB, limite ${max} MB`);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Comprimi: con il documento già aperto lo strumento e i primi pesi arrivano senza aspettare che il PDF si riapra', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'scansione.pdf');
    // il motore di disegno non risponde: livelli e pesi (provvisori) ci sono lo stesso, il confronto aspetta
    await page.evaluate(() => { const P = file360.PdfJs, v = P.pronta; fila = []; P.pronta = () => new Promise(r => fila.push(r)); window.__via = () => { P.pronta = v; fila.forEach(r => r(v.call(P))); }; });
    await page.evaluate(() => document.querySelector('.sl-voce[data-id="comprimi"]').click());
    await page.waitForFunction(() => document.querySelectorAll('.level .lv-peso b').length === 4, null, { timeout: 15000 });
    ok(await page.locator('.level .lv-peso[data-bozza]').count() === 3 && !await page.locator('.qp-inner').count(), 'non ha aspettato il motore per i pesi definitivi');
    await page.evaluate(() => window.__via());
    await page.waitForFunction(() => document.querySelectorAll('.level .lv-peso:not([data-bozza]) b').length === 4 && document.querySelector('.qp-inner'), null, { timeout: 30000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Comprimi: se il file non si alleggerisce il confronto mostra lo stesso le due metà; nella ricerca le stelle stanno accanto alla loro voce', async () => {
    const { page } = await open(b, 'iphone13');
    await carica(page); await page.evaluate(() => document.querySelector('.sl-voce[data-id="comprimi"]').click());
    await page.waitForFunction(() => document.querySelectorAll('.level .lv-peso:not([data-bozza]) b').length === 4 && document.querySelectorAll('.qp-inner canvas').length === 2, null, { timeout: 60000 });
    const scuri = await page.$$eval('.qp-inner canvas', l => l.map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] < 100) n++; return n; }));
    ok(scuri.length === 2 && scuri.every(n => n > 500), 'una metà del confronto è vuota: ' + scuri);
    await page.keyboard.press('Control+k'); await page.waitForSelector('.cmd-input'); await page.fill('.cmd-input', 'excel');
    await page.waitForFunction(() => document.querySelectorAll('.cmd-result-row .fav-star').length > 1);
    const fuori = await page.$$eval('.cmd-result-row', l => l.filter(r => { const s = r.querySelector('.fav-star'); if (!s) return false; const a = r.getBoundingClientRect(), z = s.getBoundingClientRect(), v = r.querySelector('.cmd-item').getBoundingClientRect(); return z.top < a.top - 1 || z.bottom > a.bottom + 1 || z.left < v.right - 1 || z.right > a.right + 2; }).length);
    ok(!fuori, 'stelle fuori posto: ' + fuori);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Filigrana: si vede sulla pagina e sulle miniature mentre si scrive; «Pari» la toglie dalle altre; il PDF ha la scritta', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'filigrana');
    await page.waitForFunction(() => document.querySelectorAll('.v-thumbs .v-th span canvas:only-child').length === 3, null, { timeout: 20000 });
    const testo = page.locator('.tool .sec input.input').first();
    await testo.fill('A'); await page.waitForTimeout(100);
    const uno = [(await inchiostro(page, '.fl-cv'))[0], ...await inchiostro(page, '.v-th span span canvas')];
    await testo.fill('RISERVATO'); await page.waitForTimeout(100);
    const due = [(await inchiostro(page, '.fl-cv'))[0], ...await inchiostro(page, '.v-th span span canvas')];
    ok(uno.length === 4 && uno.every(n => n > 0) && due.every((n, i) => n > 0 && n !== uno[i]), `l'anteprima non segue il testo: ${uno} → ${due}`);
    await page.getByRole('button', { name: 'Pari', exact: true }).click(); await page.waitForTimeout(300);
    ok((await inchiostro(page, '.v-th span span canvas')).map(n => n > 0).join() === 'false,true,false', 'miniature con «Pari»: ' + await inchiostro(page, '.v-th span span canvas'));
    await page.click('.stage .btn-run'); await versioni(page, 2);
    const conScritta = await page.evaluate(async () => { const d = await file360.pdfDocument({ data: file360.Flow.current().bytes.slice() }).promise, r = []; for (let i = 1; i <= d.numPages; i++) r.push(/RISERVATO/.test((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' '))); return r; });
    ok(conScritta.join() === 'false,true,false', 'pagine con la scritta: ' + conScritta);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Numeri: anche le miniature mostrano il numero al suo posto; dopo «Applica» non si raddoppiano e si possono rifare', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'numeri');
    const mini = () => page.$$eval('.v-th .num-prev', x => x.map(e => { const r = e.getBoundingClientRect(), t = e.closest('.v-th').querySelector('canvas').getBoundingClientRect(); return e.textContent + ((r.top + r.height / 2 - t.top) / t.height > 0.5 ? ' giù' : ' su'); }));
    await page.waitForFunction(() => document.querySelectorAll('.v-th .num-prev').length === 3, null, { timeout: 20000 });
    ok((await mini()).join() === 'Pagina 1 di 3 giù,Pagina 2 di 3 giù,Pagina 3 di 3 giù', 'miniature: ' + await mini());
    await page.locator('.pos-grid button').first().click(); ok(await diventa(async () => (await mini()).every(t => / su$/.test(t))), 'in alto: ' + await mini());
    await page.click('.stage .btn-run'); await versioni(page, 2);
    await page.waitForSelector('text=I numeri sono già nel documento');
    // (il velo dello strumento di prima sfuma in un attimo)
    ok(await page.waitForFunction(() => !document.querySelector('.num-prev'), null, { timeout: 4000 }).then(() => true, () => false), 'l’anteprima si somma ai numeri già scritti');
    // «Cambiali» riapre lo strumento com'era quando si sono messi (in alto), sulla pagina senza numeri
    await page.click('.stage .hint >> text=Cambiali');
    await page.waitForFunction(() => file360.Flow.state().cur === 0 && document.querySelectorAll('.v-th .num-prev').length === 3, null, { timeout: 20000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Ctrl+K: capisce i comandi scritti a parole e lascia stare le ricerche', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await comando(page, 'ruota');
    ok(/^Ruota PDF/.test(await page.locator('.cmd-item').first().innerText()), 'un verbo da solo resta prima lo strumento: ' + await page.locator('.cmd-item').first().innerText());
    const r = await page.evaluate(() => {
      const c = f => { const x = file360.Comandi.capisci(f); return x ? (x.ko ? 'KO ' : '') + x.passi.map(p => p.fai + (p.sicuro ? '' : '?')).join('+') : '-'; };
      return Object.fromEntries(['ruota 2-3 a destra', 'gira le pagine pari di 180 gradi', 'elimina pagina 9', 'togli le ultime 2 pagine', 'togli password', 'estrai dati', 'estrai le prime 2', "sposta la 3 all'inizio",
        'comprimi per PEC', 'comprimi sotto i 5 MB', 'comprimi immagini', 'comprimi', 'numeri in alto a destra da 5', 'filigrana bozza', 'filigrana pdf', 'oscura codici fiscali e iban', 'oscura Mario Rossi', 'rendi ricercabile e poi scarica',
        'converti in pdf/a', 'converti in word', 'dividi pdf', 'dividi ogni 2 pagine', 'fattura elettronica', 'bilancio 2024', 'unisci', 'vai a pagina 2', 'rinomina in Contratto Rossi', 'annulla',
        'ruota tutto e comprimi per PEC', 'metti i numeri di pagina e la filigrana bozza', 'filigrana COPIA e scarica', 'numera, comprimi per email e scarica', 'ruota la 1 e la 3 a destra', 'oscura nomi e indirizzi', 'filigrana «copia e scarica»', 'unisci e dividi', 'ruota la 2 e fattura',
        'firma', "firma l'ultima pagina", 'metti la firma a pagina 2', 'firma digitale', 'verifica firma', 'metti la password', 'proteggi pdf', 'sblocca pdf', 'togli la filigrana', 'rimuovi watermark', 'togli pagine bianche', 'unisci con un altro file', 'unisci pdf', 'unisci foto in pdf', "aggiungi un pdf all'inizio", 'aggiungi un file dopo la pagina 2', 'aggiungi immagine', 'togli la filigrana e comprimi per PEC', 'numera e metti la password', 'metti la password e numera', 'stampa', 'numera e stampa', 'stampa tavola', 'word', 'testo', 'word in inglese', 'converti in word, in tedesco e francese', 'excel in un foglio solo', '4 pagine per foglio', 'comprimi per PEC e word in inglese', 'in pdf', 'word in cinese'].map(f => [f, c(f)]));
    });
    const attesi = { word: '-', testo: '-', 'word in inglese': 'converti', 'converti in word, in tedesco e francese': 'converti', 'excel in un foglio solo': 'converti', '4 pagine per foglio': 'converti', 'comprimi per PEC e word in inglese': 'comprimi+converti', 'in pdf': '-', 'word in cinese': '-', 'ruota 2-3 a destra': 'ruota', 'gira le pagine pari di 180 gradi': 'ruota', 'elimina pagina 9': 'KO elimina', 'togli le ultime 2 pagine': 'elimina', 'togli password': 'sblocca', 'estrai dati': '-', 'estrai le prime 2': 'estrai', "sposta la 3 all'inizio": 'sposta',
      'comprimi per PEC': 'comprimi', 'comprimi sotto i 5 MB': 'comprimi', 'comprimi immagini': '-', comprimi: 'comprimi?', 'numeri in alto a destra da 5': 'numeri', 'filigrana bozza': 'filigrana', 'filigrana pdf': '-', 'oscura codici fiscali e iban': 'oscura', 'oscura Mario Rossi': 'oscura', 'rendi ricercabile e poi scarica': 'ocr+scarica',
      'converti in pdf/a': 'pdfa', 'converti in word': 'converti', 'dividi pdf': '-', 'dividi ogni 2 pagine': 'dividi', 'fattura elettronica': '-', 'bilancio 2024': '-', unisci: '-', 'vai a pagina 2': 'vai', 'rinomina in Contratto Rossi': 'rinomina', annulla: 'KO annulla',
      'ruota tutto e comprimi per PEC': 'ruota+comprimi', 'metti i numeri di pagina e la filigrana bozza': 'numeri+filigrana', 'filigrana COPIA e scarica': 'filigrana+scarica', 'numera, comprimi per email e scarica': 'numeri?+comprimi+scarica', 'ruota la 1 e la 3 a destra': 'ruota', 'oscura nomi e indirizzi': 'oscura', 'filigrana «copia e scarica»': 'filigrana', 'unisci e dividi': '-', 'ruota la 2 e fattura': '-',
      firma: 'firma?', "firma l'ultima pagina": 'firma', 'metti la firma a pagina 2': 'firma', 'firma digitale': '-', 'verifica firma': '-', 'metti la password': 'password', 'proteggi pdf': '-', 'sblocca pdf': 'sblocca?', 'togli la filigrana': 'viaFiligrana', 'rimuovi watermark': 'viaFiligrana', 'togli pagine bianche': '-', 'unisci con un altro file': 'unisci', 'unisci pdf': '-', 'unisci foto in pdf': '-',
      "aggiungi un pdf all'inizio": 'unisci', 'aggiungi un file dopo la pagina 2': 'unisci', 'aggiungi immagine': '-', 'togli la filigrana e comprimi per PEC': 'viaFiligrana+comprimi', 'numera e metti la password': 'numeri?+password', 'metti la password e numera': '-', stampa: 'stampa', 'numera e stampa': 'numeri?+stampa', 'stampa tavola': '-' };
    const male = Object.keys(attesi).filter(k => r[k] !== attesi[k]).map(k => `«${k}»: ${r[k]} (atteso ${attesi[k]})`);
    ok(!male.length, male.join('\n'));
    // capita la frase intera si vede solo il comando (niente «ZIP» sotto «ruota tutto e comprimi per PEC»); un verbo solo resta
    // una ricerca, con lo strumento in cima; sotto le ricerche niente strumenti che c'entrano poco
    const vista = async f => { await page.fill('.cmd-input', f); return page.$$eval('.cmd-item', l => l.map(x => x.innerText.replace(/\s+/g, ' '))); };
    for (const [f, a] of Object.entries(attesi).filter(([, a]) => a !== '-' && !/^\w+\?$/.test(a))) {
      const v = await vista(f);
      ok(v.length === 1 && (/^KO/.test(a) || /Invio/.test(v[0])), `«${f}»: ${v.join(' | ')}`);
    }
    ok(!(await vista('proteggi pdf')).some(t => /Filigrana|ZIP/.test(t)) && !(await vista('comprimi')).some(t => /ZIP/.test(t)), 'strumenti estranei: ' + await vista('proteggi pdf'));
    // le pagine che toccherà, vere, passo per passo
    for (const [f, re] of [['ruota pari a destra', /pagina 2 di 3/], ['togli le ultime 2 pagine', /pagine 2 e 3 di 3, ne resta 1/], ['numera senza copertina', /pagine 2 e 3 di 3/], ['comprimi per PEC', /tutto il documento, 3 pagine/],
      ['elimina la 1 e ruota la 2', /pagina 1 di 3, ne restano 2.*pagina 2 di 2/], ['elimina la 1 e ruota la 3', /Al passaggio 2: la pagina 3 non c’è: il documento ha 2 pagine/], ['dividi ogni 2 pagine', /3 pagine in 2 file/]])
      ok(re.test((await vista(f))[0]), `pagine toccate, «${f}»: ${(await vista(f))[0]}`);
    // chi vuole scegliere da sé apre lo strumento di quel comando
    await vista('numeri in alto a destra'); await page.click('.cmd .cmd-empty-tags button'); await page.waitForFunction(() => file360.Stato.strumento === 'numeri');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Il documento si apre una volta sola: Visualizza e gli strumenti usano lo stesso PDF; una versione nuova ne apre un altro e chiude il vecchio', async () => {
    const { page } = await open(b, 'desk1440');
    // le richieste al motore dei PDF: quanti documenti ha aperto e chiuso
    await page.evaluate(() => { const vera = Worker.prototype.postMessage, n = (window.__pdf = { aperti: 0, chiusi: 0 }); Worker.prototype.postMessage = function (m, ...r) { if (m?.action === 'GetDocRequest') n.aperti++; if (m?.action === 'Terminate') n.chiusi++; return vera.call(this, m, ...r); }; });
    const conta = () => page.evaluate(() => ({ ...window.__pdf }));
    await carica(page, 'pesante.pdf'); await page.evaluate(() => file360.Flow.current().letta);
    ok((await conta()).aperti === 1, 'aperture per mostrarlo: ' + (await conta()).aperti);
    for (const id of ['filigrana', 'numeri', 'ordina', 'ocr', 'modifica', 'oscura', 'excel']) await scegli(page, id);
    ok((await conta()).aperti === 1 && !(await conta()).chiusi, 'dopo sette strumenti: ' + JSON.stringify(await conta()));
    await scegli(page, 'filigrana'); await page.click('.stage .btn-run'); await versioni(page, 2);
    await page.waitForSelector('#main .sl-vedi .v-canvas'); await scegli(page, 'numeri');
    await page.waitForTimeout(800);
    ok((await conta()).aperti === 2, 'con la versione nuova: ' + JSON.stringify(await conta()));
    // il vecchio si chiude anche se uno strumento non l'ha chiuso: al più tardi quando il browser libera la memoria
    const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.enable');
    for (let i = 0; i < 10 && !(await conta()).chiusi; i++) { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(200); }
    ok((await conta()).chiusi === 1, 'il documento di prima resta in memoria: ' + JSON.stringify(await conta()));
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Ctrl+K: esegue sul documento aperto, un passo o più passi; «Annulla» torna a prima; «oscura codici fiscali» li trova', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await comando(page, 'ruota 2-3 a destra'); await page.keyboard.press('Enter'); await versioni(page, 2);
    ok((await uscito(page)).join() === '0,90,90', 'rotazioni: ' + (await uscito(page)).join());
    await page.waitForSelector('#main .sl-vedi .v-canvas');
    await comando(page, "sposta la 3 all'inizio e poi elimina l'ultima e poi filigrana prova"); await page.keyboard.press('Enter'); await versioni(page, 5);
    ok((await uscito(page)).join() === '90,0', 'dopo i tre passi: ' + (await uscito(page)).join());
    await page.locator('.sl-pila-nota .btn', { hasText: 'Annulla' }).click();
    await page.waitForFunction(() => file360.Flow.state().cur === 1, null, { timeout: 10000 });
    await comando(page, 'oscura codici fiscali'); await page.keyboard.press('Enter');
    await page.waitForSelector('.tool .rcand', { timeout: 30000 });
    ok(await page.locator('.tool .rcand').count() === 1, 'aree proposte: ' + await page.locator('.tool .rcand').count());
    ok(/1 dat/.test(await page.locator('.stage .btn-run').innerText()), 'pulsante: ' + await page.locator('.stage .btn-run').innerText());
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Ctrl+K: «togli la filigrana» toglie solo quella, anche dopo altri passaggi e se l’ha messa Acrobat; «unisci con un altro file» apre la scelta e lo mette dove dici', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    const testo = () => page.evaluate(async () => { const d = await file360.pdfDocument({ data: file360.Flow.current().bytes.slice() }).promise; const r = []; for (let i = 1; i <= d.numPages; i++) r.push((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' ')); d.destroy(); return r; });
    const prima = await testo();
    await comando(page, 'filigrana RISERVATO e numeri in basso a destra'); await page.keyboard.press('Enter'); await versioni(page, 3); await page.waitForSelector('#main .sl-vedi .v-canvas');
    ok((await testo()).every(t => /RISERVATO/.test(t)), 'la filigrana non c’è');
    const conNumeri = (await testo()).map(t => t.replace(/\s*RISERVATO\s*/, ' ').replace(/\s+/g, ' ').trim());
    await comando(page, 'togli la filigrana'); await page.keyboard.press('Enter'); await versioni(page, 4);
    const dopo = (await testo()).map(t => t.replace(/\s+/g, ' ').trim());
    ok(dopo.join('|') === conNumeri.join('|') && dopo.every((t, i) => t.length >= prima[i].replace(/\s+/g, ' ').trim().length), 'testo diverso dopo aver tolto la filigrana: ' + dopo[0].slice(-80) + ' / ' + conNumeri[0].slice(-80));
    // non c'è più: lo dice e non fa una versione inutile
    await comando(page, 'togli la filigrana'); await page.keyboard.press('Enter');
    await page.locator('#toasts', { hasText: 'Non trovo una filigrana' }).waitFor();
    // come la scrive Acrobat, con stringhe e parentesi che somigliano ai segni; una segnatura diversa resta
    const r = await page.evaluate(async () => {
      const f = file360.Filigrana.senza, vuoto = new Set();
      return [
        f('q (EMC BDC \\) ) Tj Q /Artifact <</Subtype /Watermark /Type /Pagination >>BDC q /Fm0 Do /P <</MCID 0>> BDC (x) Tj EMC Q EMC\nq 1 0 0 1 0 0 cm Q', vuoto),
        f('/Artifact /MC0 BDC (A) Tj EMC (B) Tj', new Set(['/MC0'])),
        f('/Artifact <</Subtype /Header /Type /Pagination>> BDC (Watermark) Tj EMC', vuoto),
        f('/Artifact <</Subtype /Watermark>> BDC (senza fine) Tj', vuoto),
      ].map(x => x && x.replace(/\s+/g, ' ').trim());
    });
    ok(r[0] === 'q (EMC BDC \\) ) Tj Q q 1 0 0 1 0 0 cm Q' && r[1] === '(B) Tj' && r[2] === null && r[3] === null, 'pezzi tolti: ' + JSON.stringify(r));
    const aperta = page.waitForEvent('filechooser');
    await comando(page, "unisci con un altro file all'inizio"); await page.keyboard.press('Enter');
    const scelta = await aperta;
    await scelta.setFiles(fx('timbro.png'));
    await versioni(page, 5);
    ok((await uscito(page)).length > 3, 'pagine: ' + (await uscito(page)).length);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Ctrl+K: «firma la pagina 2» apre la firma lì; «metti la password» apre Proteggi con il cursore nel campo', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await comando(page, 'firma la pagina 2'); await page.keyboard.press('Enter');
    const firma = page.getByText('La tua firma', { exact: true });
    await firma.waitFor({ timeout: 30000 });
    ok(await page.evaluate(() => file360.Viewer.current.page) === 2, 'pagina: ' + await page.evaluate(() => file360.Viewer.current.page));
    await page.keyboard.press('Escape'); await firma.waitFor({ state: 'hidden' });
    await comando(page, 'metti la password'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => file360.Stato.strumento === 'proteggi' && document.activeElement?.type === 'password', null, { timeout: 20000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('telefono: in Comprimi si sceglie il livello senza scorrere, il confronto è sotto; «Scrivi» apre i comandi', async () => {
    const { page } = await open(b, 'iphone13');
    await carica(page); await page.evaluate(() => document.querySelector('.sl-voce[data-id="comprimi"]').click());
    await page.waitForFunction(() => document.querySelectorAll('.level .lv-peso:not([data-bozza]) b').length === 4 && document.querySelector('.qp-inner'), null, { timeout: 60000 });
    const m = await page.evaluate(() => { const y = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom]; }; return { livello: y('.level[data-level="balanced"]'), piede: y('.side-foot'), confronto: y('.qp') }; });
    ok(m.livello[1] <= m.piede[0] && m.confronto[0] > m.livello[1], 'posizioni: ' + JSON.stringify(m));
    await page.locator('.sl-comandi').click(); await page.waitForSelector('.cmd-input');
    await page.waitForFunction(() => document.querySelector('.cmd .cmd-empty-tags'));
    // sul telefono niente nomi di tasti: «Chiudi» ed «Esegui», abbastanza grandi per un dito
    await page.fill('.cmd-input', 'ruota la 1 a destra'); await page.waitForSelector('.cmd-fai');
    const c = await page.evaluate(() => { const x = document.querySelector('.cmd-close'), r = x.getBoundingClientRect(); return { testo: document.querySelector('.cmd').innerText, alto: x.offsetHeight, largo: x.offsetWidth, fuori: r.right - document.querySelector('.cmd').getBoundingClientRect().right }; });
    ok(/Chiudi/.test(c.testo) && /Esegui/.test(c.testo) && !/\bEsc\b|Invio|Ctrl/.test(c.testo) && c.alto >= 44 && c.largo >= 44 && c.fuori <= -8, 'pannello: ' + JSON.stringify(c));
    await page.locator('.cmd-item').first().click(); await versioni(page, 2);
    ok((await uscito(page))[0] === 90, 'la prima pagina non è girata');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('le foto delle pagine le decodifica il browser: uguali a prima, dritte anche se il JPEG dice di girarle, e dopo una modifica la pagina è subito a schermo', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'pesante.pdf');
    const r = await page.evaluate(async () => {
      await file360.librerie('pdflib', 'pdfjs'); const { PDFDocument } = window.PDFLib;
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 900; c.height = 600;
      const g = x.createLinearGradient(0, 0, 900, 600); g.addColorStop(0, '#d03010'); g.addColorStop(1, '#1040d0'); x.fillStyle = g; x.fillRect(0, 0, 900, 600); x.fillStyle = '#fff'; x.fillRect(60, 60, 300, 90);
      const jpg = new Uint8Array(await (await new Promise(f => c.toBlob(f, 'image/jpeg', .92))).arrayBuffer());
      // orientamento 6 (girata) nei dati della foto: in un PDF non conta
      const ex = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
      const girata = new Uint8Array([...jpg.subarray(0, 2), ...ex, ...jpg.subarray(2)]), tagliata = jpg.slice(0, jpg.length * .6 | 0);
      const w = new window.pdfjsLib.PDFWorker(), out = {};
      for (const [nome, foto] of Object.entries({ jpg, girata, tagliata })) {
        const pdf = await PDFDocument.create(), im = await pdf.embedJpg(foto); pdf.addPage([900, 600]).drawImage(im, { x: 0, y: 0, width: 900, height: 600 }); const bytes = await pdf.save();
        const punti = async o => { const d = await window.pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, worker: w, ...o }).promise, p = await d.getPage(1), v = p.getViewport({ scale: 1 }), k = document.createElement('canvas'); k.width = v.width; k.height = v.height; await p.render({ canvasContext: k.getContext('2d'), viewport: v }).promise; return k.getContext('2d').getImageData(0, 0, k.width, k.height).data; };
        // senza OffscreenCanvas la strada è quella di pdf.js
        const a = await punti({}), v = await punti({ isOffscreenCanvasSupported: false }); let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - v[i]);
        out[nome] = s / a.length;
      }
      return out;
    });
    ok(Object.values(r).every(x => x < 1.5), 'differenza media: ' + JSON.stringify(r));
    const ms = await page.evaluate(async () => {
      const { Comandi } = await file360.carica('Comandi'), V = file360.Viewer.current, prima = V.doc, t = performance.now();
      Comandi.esegui(Comandi.capisci('ruota la 1 a destra'));
      while (V.doc === prima) await new Promise(requestAnimationFrame);
      V.rendered = null; while (!V.rendered && performance.now() - t < 15000) await new Promise(requestAnimationFrame);
      const c = V.canvas; return [Math.round(performance.now() - t), c.width > c.height];
    });
    ok(ms[1], 'la pagina a schermo non è girata');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
    return `a schermo in ${ms[0]} ms`;
  });

  await prova('telefono: in Numeri e Filigrana l’anteprima è larga quanto lo schermo, resta ferma mentre le opzioni scorrono e mostra il punto che si cambia', async () => {
    const { page } = await open(b, 'iphone13');
    await carica(page, 'contratto.pdf');
    const vedo = () => page.evaluate(() => { const q = s => document.querySelector('.stage ' + s).getBoundingClientRect(), p = q('.v-page'), m = q('.ws-main'), f = q('.v-float'); return { largo: p.width / innerWidth, su: m.top, giu: m.bottom / innerHeight, testa: p.top >= m.top - 1, fondo: p.bottom <= f.top + 2, y: scrollY, fuori: document.documentElement.scrollWidth > innerWidth }; });
    for (const id of ['numeri', 'filigrana']) {
      await page.evaluate(id => file360.Flow.go(id), id); await page.waitForFunction(() => document.querySelector('.stage .ws[data-ferma]') && file360.Viewer.current?.rendered);
      let v = await vedo(); ok(v.largo > .9 && v.giu < .75 && !v.fuori, id + ': ' + JSON.stringify(v));
      if (id === 'numeri') {
        ok(v.fondo, 'il numero in basso non si vede: ' + JSON.stringify(v));
        await page.locator('.pos-grid button').first().click(); await page.waitForFunction(() => document.querySelector('.stage .v-scroll').scrollTop < 1);
        ok((await vedo()).testa, 'il numero in alto non si vede');
      }
      await page.evaluate(() => scrollTo(0, 400)); await page.waitForTimeout(100);
      v = await vedo(); ok(v.y > 200 && Math.abs(v.su) < 2, id + ', scorrendo l’anteprima non resta ferma: ' + JSON.stringify(v));
      await page.evaluate(() => scrollTo(0, 0));
    }
    // via dallo strumento la pagina torna come sempre
    await page.evaluate(() => file360.Flow.go('comprimi')); await page.waitForSelector('.cp-ws');
    ok(!(await page.evaluate(() => 'ferma' in document.querySelector('#main').dataset)), 'è rimasta ferma anche altrove');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('telefono: in Oscura, Migliora e Impagina la pagina è larga quanto lo schermo e nessun comando è tagliato, anche a 320 px', async () => {
    for (const [w, hh] of [[390, 664], [320, 568]]) {
      const { page } = await open(b, 'iphone13'); await page.setViewportSize({ width: w, height: hh });
      await carica(page, 'contratto.pdf');
      const vedo = sel => page.evaluate(sel => { const c = document.querySelector('.stage ' + sel).getBoundingClientRect(), m = document.querySelector('.stage .ws-main').getBoundingClientRect();
        return { largo: c.width / innerWidth, su: Math.abs(m.top) < 2, giu: m.bottom / innerHeight, fuori: [...document.querySelectorAll('.stage button')].filter(x => x.offsetWidth && !x.closest('.v-scroll') && (x.getBoundingClientRect().right > innerWidth + 1 || x.scrollWidth > x.clientWidth + 2)).map(x => x.innerText || x.title), scorre: document.documentElement.scrollWidth > innerWidth }; }, sel);
      for (const [id, sel] of [['oscura', '.v-page'], ['migliora', '.mg-frame'], ['impagina', '.imp-paper canvas']]) {
        await page.evaluate(id => file360.Flow.go(id), id); await page.waitForSelector(id === 'oscura' ? '.rword' : '.stage ' + sel); await page.waitForTimeout(400);
        let v = await vedo(sel); ok(v.largo > .9 && !v.fuori.length && !v.scorre, id + ' ' + w + ': ' + JSON.stringify(v));
        if (id === 'oscura') {
          // toccare sceglie una parola, «Annulla» si accende; scorrere col dito non sceglie niente; «Scorri» c'è solo dove il dito disegna
          await page.locator('.rword').nth(12).tap(); await page.waitForSelector('.rbox'); ok(await page.locator('.v-bar .tbtn', { hasText: 'Annulla' }).isEnabled(), 'Annulla spento dopo la prima area');
          await page.locator('.v-bar .tbtn', { hasText: 'Annulla' }).tap(); await page.waitForSelector('.rbox', { state: 'detached' });
          const q = await page.locator('.rword').nth(40).boundingBox(), s = await page.context().newCDPSession(page), punti = y => [{ x: q.x + 3, y }];
          await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punti(q.y + 3) });
          for (let k = 1; k <= 8; k++) await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punti(q.y + 3 - k * 12) });
          await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(400);
          ok(!(await page.locator('.rbox, .rword.pick').count()), 'scorrendo ha scelto una parola');
          ok(await page.evaluate(() => scrollY + document.querySelector('.stage .v-scroll').scrollTop) > 20, 'col dito la pagina non scorre'); await page.evaluate(() => scrollTo(0, 0));
          ok(!(await page.locator('.v-bar .tbtn', { hasText: 'Scorri' }).isVisible()), '«Scorri» dove non serve');
          await page.locator('.rpick button', { hasText: 'Area' }).tap(); await page.locator('.v-bar .tbtn', { hasText: 'Scorri' }).waitFor();
          v = await vedo(sel); ok(!v.fuori.length, 'Area libera ' + w + ': ' + JSON.stringify(v)); continue;
        }
        await page.evaluate(() => scrollTo(0, 420)); await page.waitForTimeout(100);
        v = await vedo(sel); ok(v.su && v.giu < .75, id + ', scorrendo l’anteprima non resta ferma: ' + JSON.stringify(v));
        await page.evaluate(() => scrollTo(0, 0));
      }
      // in Impagina il risultato cambia sotto gli occhi e le pagine da scegliere stanno con le opzioni
      ok(await page.evaluate(() => !!document.querySelector('.side-scroll .imp-pages') && /fogli/.test(document.querySelector('.imp > .toolbar').innerText)), 'pagine o spiegazione fuori posto');
      ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
      await page.close();
    }
  });

  await prova('sottofondo: mentre Comprimi lavora si numera il documento; il pallino dice quando è pronto; se il documento è cambiato si sceglie', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'pesante.pdf'); await scegli(page, 'comprimi');
    await page.click('.stage .btn-run'); await page.waitForSelector('.scrim.busy');
    ok(await page.getAttribute('.sl-voce[data-id="comprimi"]', 'data-lavoro') === 'lavora' || await page.waitForSelector('.sl-voce[data-id="comprimi"][data-lavoro="lavora"]', { timeout: 3000 }), 'manca il pallino');
    // la finestra copre solo lo strumento: il menu si usa, e il lavoro continua
    await scegli(page, 'numeri');
    await page.click('.stage .btn-run'); await versioni(page, 2);
    await page.waitForSelector('.sl-voce[data-id="comprimi"][data-lavoro="pronto"]', { timeout: 90000 });
    await page.click('.sl-voce[data-id="comprimi"]');
    await page.getByText('Intanto il documento è cambiato').waitFor();
    await page.click('text=Usa questo risultato'); await versioni(page, 3);
    ok((await page.evaluate(() => file360.Flow.state().labels.join())) === 'Originale,Numerazione aggiunta,Compresso', 'versioni: ' + await page.evaluate(() => file360.Flow.state().labels.join()));
    ok(!(await page.locator('.sl-voce[data-lavoro]').count()), 'il pallino è rimasto');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('sottofondo: «comprimi per PEC» da Ctrl+K non ferma nulla; se il documento non cambia il risultato entra da solo', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'pesante.pdf');
    await comando(page, 'comprimi per PEC'); await page.keyboard.press('Enter');
    await page.waitForSelector('.jobs-pill.busy', { timeout: 10000 });
    ok(!(await page.locator('.scrim.busy').count()), 'una finestra ferma il lavoro');
    await versioni(page, 2, 90000);
    const v = await page.evaluate(() => file360.Flow.current().bytes.length);
    ok(v < 15 * 1048576, 'peso: ' + v);
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\nstrumenti fusi: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
