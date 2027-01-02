// «Apri con file360» (app installata): ogni tipo di file si apre nel visore, con il file al centro.
// PDF con pagine e testo selezionabile; immagini come sono; fattura elettronica, bilancio XBRL, XML, Word, Excel e testo
// già convertiti in PDF; file firmati (.p7m) aperti con chi ha firmato; ZIP con l'elenco da cui aprire ogni file;
// password chiesta nella pagina; file sconosciuti con una scheda. La barra resta sottile e il pannello «Lavora sul
// file» compare solo se lo chiedi; da lì una funzione riceve il file giusto (l'originale o il PDF) e «indietro» torna
// al visore. L'arrivo dal sistema (launchQueue, ?apri) mostra subito il visore, mai la home. Nessun errore in console.
const path = require('path'), fs = require('fs'), os = require('os');
const { chromium, open, openTool, fx, closeAll, diventa } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
const BIL = path.join(__dirname, '..', 'bench', 'tools', 'bilancio.xbrl');

(async () => {
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'f360-apri-'));
  // file sintetici: XML generico, JSON, testo con estensione ignota, binario ignoto
  fs.writeFileSync(path.join(D, 'impostazioni.xml'), '<?xml version="1.0"?>\n<config versione="2"><nome>Studio Prova</nome><voci><voce id="1">Alfa</voce><voce id="2">Beta</voce></voci></config>\n');
  fs.writeFileSync(path.join(D, 'dati.json'), JSON.stringify({ cliente: 'Prova srl', righe: [{ q: 1, d: 'Consulenza' }, { q: 2, d: 'Visura' }] }));
  fs.writeFileSync(path.join(D, 'note.cfg'), '[generale]\nnome = Prova\n  rientro = sì\n');
  fs.writeFileSync(path.join(D, 'misterioso.bin'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 7919) % 256)));
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
  const { page } = await open(b, 'desk1440');
  // i file arrivano come dal sistema operativo: oggetti File passati al visore
  const manda = (files, aggiungi = false) => page.evaluate(([list, ag]) => { const fs2 = list.map(([n, b64]) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], n)); file360.Apri.mostra(fs2, { aggiungi: ag }); }, [files.map(p => [path.basename(p), fs.readFileSync(p).toString('base64')]), aggiungi]);
  const stato = () => page.evaluate(() => file360.Apri._stato());
  const pronto = async (ms = 60000) => { await page.waitForFunction(() => { const s = file360.Apri._stato(), it = s.items[s.cur]; return it && it.stato !== 'attesa' && it.stato !== 'lavoro' && (!it.pdf || it.pagine || document.querySelector('.av-scheda')); }, null, { timeout: ms }); const s = await stato(); return s.items[s.cur]; };
  const pagine = () => page.waitForFunction(() => document.querySelector('.av-pg .av-cv') && document.querySelector('.av-pg .textLayer span'), null, { timeout: 30000 });
  const testoPdf = () => page.evaluate(() => [...document.querySelectorAll('.av-pg .textLayer')].map(t => t.textContent).join(' '));

  await prova('un PDF si apre nel visore: pagine disegnate, testo selezionabile, barra sottile, nessun pannello', async () => {
    await manda([fx('contratto.pdf')]); const it = await pronto(); await pagine();
    ok(it.tipo === 'pdf' && it.pdf && !it.conv, 'stato: ' + JSON.stringify(it));
    ok(await page.locator('#main .av').count() === 1 && await page.evaluate(() => location.hash) === '#apri', 'non è nel visore');
    ok(await page.locator('.av-bar h1').innerText() === 'contratto.pdf', 'titolo: ' + await page.locator('.av-bar h1').innerText());
    ok(await page.locator('.av-lato').isHidden(), 'il pannello è aperto da solo');
    ok((await page.locator('.av-bar').boundingBox()).height <= 72, 'barra alta ' + (await page.locator('.av-bar').boundingBox()).height);
    const n = await page.locator('.av-pg').count(); ok(n === it.pagine && n > 0, `pagine ${n} su ${it.pagine}`);
    const vw = await page.locator('.av-vista').boundingBox(), pg = await page.locator('.av-pg').first().boundingBox();
    ok(pg.width > vw.width * .5, 'la pagina occupa poco: ' + pg.width + ' su ' + vw.width);
    ok((await testoPdf()).replace(/\s+/g, ' ').length > 100, 'testo della pagina non selezionabile');
    ok(/contratto|locazione|parti/i.test(await testoPdf()), 'testo del PDF non trovato nel livello di testo');
    ok(/pagin/.test(await page.locator('.av-meta').innerText()), 'meta: ' + await page.locator('.av-meta').innerText());
  });

  await prova('zoom: + e − cambiano la misura delle pagine e si ridisegnano nitide; Ctrl 0 torna ad adattare', async () => {
    const w0 = (await page.locator('.av-pg').first().boundingBox()).width;
    await page.locator('.av-zoom .icon-btn').last().click(); await page.waitForTimeout(500);
    const w1 = (await page.locator('.av-pg').first().boundingBox()).width;
    ok(w1 > w0 * 1.05, `non ingrandisce: ${w0} → ${w1}`);
    await page.waitForFunction(() => { const p = document.querySelector('.av-pg'), c = p.querySelector('.av-cv'); return c && c.width >= p.getBoundingClientRect().width * .99; }, null, { timeout: 10000 });
    await page.keyboard.press('Control+0'); await page.waitForTimeout(300);
    ok(Math.abs((await page.locator('.av-pg').first().boundingBox()).width - w0) < 2, 'Ctrl 0 non torna alla larghezza adattata');
  });

  await prova('«Rifai» su una foto e su una fattura: il lavoro adatto a quel file parte con un tocco, una volta sola; la fattura da sola anche con altre in elenco', async () => {
    for (const v of ['desk1280', 'iphone13']) {
      const { page: p } = await open(b, v), rifai = p.locator('.sl-rifai');
      await p.evaluate(() => localStorage.setItem('file360.lavori', '[{"id":"impagina","scelte":{}},{"id":"migliora","scelte":{"mode":"bw"}},{"id":"fatture","scelte":{"modo":"prestazioni"}}]'));
      for (const [f, nome, fine, conta] of [['foto-documento.jpg', 'Migliora, bianco e nero', 'migliora', null], ['IT01234567890_FPR01.xml', 'Fatture, prestazioni in Excel', 'fatture', 'Prestazioni']]) {
        await p.evaluate(() => { location.hash = ''; }); await p.reload(); if (conta) { await openTool(p, 'fatture', ['vendite.zip']); await p.locator('.ft-table tbody tr').nth(3).waitFor({ timeout: 60000 }); await p.waitForTimeout(500); await p.evaluate(() => { location.hash = ''; }); await p.locator('.home input[type=file]').first().waitFor({ state: 'attached' }); } await p.locator('input[type=file]').first().setInputFiles(fx(f)); await rifai.filter({ hasText: 'Rifai: ' + nome }).waitFor({ timeout: 30000 });
        let m; const misura = () => rifai.evaluate(e => { const r = e.getBoundingClientRect(), t = document.querySelector('.av-tt h1'); return { dentro: r.left >= 0 && r.right <= innerWidth, alto: r.height, titolo: t.clientWidth }; });
        // il pulsante può ridisegnarsi mentre si misura: conta com'è quando si ferma
        ok(await diventa(async () => (m = await misura(), m.dentro && m.alto >= (v === 'iphone13' ? 44 : 30) && m.titolo >= 75), 5000), v + ' ' + f + ': ' + JSON.stringify(m));
        await rifai.locator('.btn').first().click(); await p.waitForFunction(x => location.hash === '#' + x && JSON.parse(localStorage.getItem('file360.lavori'))[0].id === x, fine, { timeout: 60000 });
        if (conta) ok(/1 riga/.test(await p.locator('.modal').innerText()), 'non solo la sua fattura: ' + await p.locator('.modal').innerText());
        await p.keyboard.press('Escape'); await p.evaluate(() => { location.hash = '#apri'; }); await p.locator('.av-bar h1').waitFor(); await p.waitForTimeout(300); ok(await rifai.count() === 0, v + ' ' + f + ': riproposto dove è già stato fatto');
      }
      ok(!p.errs.length, 'errori: ' + p.errs.join('\n')); await p.context().close();
    }
  });

  const lavori = (p, l) => p.evaluate(x => localStorage.setItem('file360.lavori', JSON.stringify(x)), l);
  const cerca = async (p, frase = '') => { await p.keyboard.press('Control+k'); await p.locator('.cmd-input').waitFor(); await p.waitForFunction(() => file360.Moduli?.Comandi || file360.Comandi); if (frase) await p.fill('.cmd-input', frase); };
  await prova('«Rifai su tutti»: più fatture insieme, e solo loro anche con altre in elenco; file di tipi diversi no; nella galleria del visore', async () => {
    const xml = fs.readFileSync(fx('IT01234567890_FPR01.xml'), 'utf8'), fatture = [1, 2, 3].map(i => { const f = path.join(D, `IT01234567890_F00${i}.xml`); fs.writeFileSync(f, xml.replace(/<Numero>[^<]*/, '<Numero>2026/' + i)); return f; });
    for (const v of ['desk1280', 'iphone13']) {
      const { page: p } = await open(b, v), rifai = p.locator('.sl-rifai'), metti = f => p.locator('.home input[type=file][multiple]').first().setInputFiles(f);
      await lavori(p, [{ id: 'impagina', scelte: {} }, { id: 'fatture', scelte: { modo: 'prestazioni' } }]); await p.reload();
      await openTool(p, 'fatture', ['vendite.zip']); await p.locator('.ft-table tbody tr').nth(3).waitFor({ timeout: 60000 }); await p.waitForTimeout(500); await p.evaluate(() => { location.hash = ''; });
      await metti([fatture[0], fx('contratto.pdf')]); await p.locator('.wb-file').nth(1).waitFor(); await p.waitForTimeout(600); ok(await rifai.count() === 0, v + ': proposto su file di tipi diversi');
      await p.locator('.btn', { hasText: 'Ricomincia' }).click(); await metti(fatture); await rifai.filter({ hasText: 'Rifai su tutti: Fatture, prestazioni in Excel' }).waitFor({ timeout: 20000 });
      const m = await rifai.evaluate(e => { const r = e.getBoundingClientRect(); return { dentro: r.left >= 0 && r.right <= innerWidth, alto: r.height, prima: r.bottom < document.querySelector('.wb-file').getBoundingClientRect().top }; });
      ok(m.dentro && m.prima && m.alto >= (v === 'iphone13' ? 44 : 30), v + ': ' + JSON.stringify(m));
      await p.evaluate(() => document.querySelector('.nv-pop')?.remove()); await rifai.locator('.btn').first().click(); await p.locator('.modal', { hasText: '3 righe' }).waitFor({ timeout: 60000 }); ok(!p.errs.length, 'errori: ' + p.errs.join('\n')); await p.context().close();
    }
    const { page: g } = await open(b, 'desk1440'), foto = fs.readFileSync(fx('foto-documento.jpg')).toString('base64'); await lavori(g, [{ id: 'impagina', scelte: {} }, { id: 'immagini', scelte: { size: 'a3' } }]);
    await g.evaluate(([f]) => file360.Apri.mostra([1, 2].map(i => new File([Uint8Array.from(atob(f), c => c.charCodeAt(0))], `foto${i}.jpg`, { type: 'image/jpeg' }))), [foto]);
    await g.locator('.av-tab-tutti button').click(); await g.locator('.sl-rifai', { hasText: 'Rifai su tutti: Immagini in PDF, A3' }).locator('.btn').first().click(); await g.locator('.modal', { hasText: '2 pagine' }).waitFor({ timeout: 60000 }); await g.keyboard.press('Escape');
    await g.evaluate(() => { location.hash = '#apri'; }); await g.locator('.av-gc').nth(1).waitFor(); await g.waitForTimeout(400); ok(await g.locator('.sl-rifai').count() === 0, 'riproposto dove è già stato fatto'); await g.context().close();
  });

  await prova('più file e uno rovinato: il risultato dice quale manca; ridato buono o senza file rovinati non lo dice', async () => {
    const rotta = path.join(D, 'rotta.jpg'); fs.writeFileSync(rotta, 'non è una foto');
    const { page: p } = await open(b, 'iphone13'), note = () => p.locator('.res-note.warn').allInnerTexts();
    const fai = async (id, f) => { await p.evaluate(() => { location.hash = ''; }); await lavori(p, [{ id, scelte: {} }]); await p.reload(); await p.locator('.home input[type=file][multiple]').first().setInputFiles(f);
      await p.locator('.sl-rifai').waitFor(); await p.addStyleTag({ content: '.nv-pop{display:none!important}' }); await p.locator('.sl-rifai .btn').first().click(); await p.locator('.res-scroll').waitFor({ timeout: 60000 }); return (await note()).join(); };
    const manca = n => 'Manca un file, che non si è potuto aprire: ' + n, c = fx('contratto.pdf'), m = fx('modulo.pdf');
    for (const [id, f, a] of [['comprimi', [c, fx('rotto.pdf'), m], manca('rotto.pdf')], ['word', [c, fx('rotto.pdf')], manca('rotto.pdf')], ['migliora', [fx('foto-documento.jpg'), rotta], manca('rotta.jpg')], ['comprimi', [c, m], '']]) {
      const r = await fai(id, f); ok(r === a, `${id}, ${f.length} file: «${r}» (atteso «${a}»)`);
    }
    // ridato con lo stesso nome, questa volta buono
    const r = await p.evaluate(() => { const S = file360.Stato; S.input = []; file360.saltato('a.pdf'); file360.saltato('a.pdf'); file360.saltato('b.pdf'); file360.saltato('a.pdf', true); return S.input.saltati.join(); });
    ok(r === 'b.pdf', 'dopo averlo ridato: ' + r); await p.context().close();
  });

  await prova('«Scrivi cosa fare» su una foto, una fattura e più file: la frase parte, i tuoi lavori in cima, lo strumento scelto riceve il file', async () => {
    const { page: p } = await open(b, 'iphone13'), casa = async f => { await p.evaluate(() => { location.hash = ''; }); await p.reload(); await p.locator('.home input[type=file][multiple]').first().setInputFiles(f); };
    await lavori(p, [{ id: 'fatture', scelte: {} }, { id: 'immagini', scelte: { size: 'a3' } }]); await casa([fx('foto-documento.jpg')]); await p.locator('.av-lav').waitFor(); await p.locator('.sl-rifai').waitFor();
    await cerca(p); await p.locator('.cmd-ultimi button').first().waitFor(); ok((await p.locator('.cmd-ultimi button').allTextContents()).join() === 'Immagini in PDF, A3,Fissa o togli…', 'lavori: ' + await p.locator('.cmd-ultimi').innerText());
    ok(/foto-documento\.jpg/i.test(await p.locator('.cmd-list .cmd-group').first().innerText()), 'non dice su che file'); ok(await p.locator('.cmd-frasi button').count() >= 2, 'frasi');
    const r = await p.evaluate(() => Object.fromEntries(['word in inglese', 'in word, in italiano e tedesco', 'converti la foto in excel', 'word', 'migliora in bianco e nero', 'rendi ricercabile', 'pdf senza margini in verticale', 'ruota a destra', 'comprimi per PEC', 'word in cinese', 'fattura elettronica'].map(f => { const c = file360.Comandi.capisci(f); return [f, c ? c.titolo + (c.sicuro ? '' : '?') : '-']; })));
    const attesi = { 'word in inglese': 'Word, in inglese', 'in word, in italiano e tedesco': 'Word, in italiano e tedesco', 'converti la foto in excel': 'Excel', word: 'Word?', 'migliora in bianco e nero': 'Migliora, bianco e nero', 'rendi ricercabile': 'OCR', 'pdf senza margini in verticale': 'Immagini in PDF, in verticale, senza margini', 'ruota a destra': '-', 'comprimi per PEC': '-', 'word in cinese': '-', 'fattura elettronica': '-' };
    for (const [f, a] of Object.entries(attesi)) ok(r[f] === a, `«${f}»: ${r[f]} (atteso ${a})`);
    await p.fill('.cmd-input', 'in PDF senza margini'); await p.locator('.cmd-item', { hasText: 'Immagini in PDF, senza margini' }).waitFor(); ok(await p.locator('.cmd-item').count() === 1, 'non solo il comando'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => /"margin":"none"/.test(localStorage.getItem('file360.lavori')), null, { timeout: 60000 }); await p.keyboard.press('Escape');
    // uno strumento scelto per nome si apre con la foto
    await casa([fx('foto-documento.jpg')]); await p.locator('.av-lav').waitFor(); await cerca(p, 'word'); await p.locator('.cmd-item', { hasText: 'PDF in Word' }).first().click(); await p.waitForFunction(() => file360.Stato.strumento === 'word' && file360.Stato.input.length === 1);
    // una fattura dal suo XML, e due insieme
    await casa([fx('IT01234567890_FPR01.xml')]); await p.locator('.av-lav').waitFor(); await cerca(p, 'prestazioni in excel'); await p.keyboard.press('Enter'); await p.locator('.modal', { hasText: '1 riga' }).waitFor({ timeout: 60000 }); await p.keyboard.press('Escape');
    await casa(['contratto.pdf', 'modulo.pdf'].map(fx)); await p.locator('.wb-file').nth(1).waitFor(); await cerca(p, 'comprimi per pec'); await p.locator('.cmd-item', { hasText: 'su tutti e 2 i file' }).waitFor(); await p.keyboard.press('Enter'); await p.locator('.modal', { hasText: '2 file' }).waitFor({ timeout: 60000 });
    ok(!p.errs.length, 'errori: ' + p.errs.join('\n')); await p.context().close();
  });

  await prova('«Lavora sul file» apre il pannello con «Cosa ho notato» e le funzioni; Esc lo chiude', async () => {
    await page.locator('.av-lav').click();
    await page.waitForSelector('.av-lato:not([hidden]) .wb-f[data-id="modifica"]');
    ok(await page.locator('.av-lav').getAttribute('aria-expanded') === 'true', 'aria-expanded');
    ok(await page.locator('.av-lato .wb-ins').count() === 1, 'manca «Cosa ho notato»');
    const pw = (await page.locator('.av-pg').first().boundingBox()).width;
    ok(pw > 400, 'con il pannello aperto la pagina resta piccola: ' + pw);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok(await page.locator('.av-lato').isHidden(), 'Esc non chiude il pannello');
  });

  await prova('una funzione scelta dal pannello riceve il documento; «indietro» torna al visore, alla stessa pagina', async () => {
    await page.locator('.av-lav').click(); await page.locator('.av-lato .wb-f[data-id="ruota"], .av-lato .wb-f[data-id="modifica"]').first().click();
    await page.waitForFunction(() => typeof file360.Stato !== 'undefined' && file360.Stato.strumento && !document.querySelector('#main .av'), null, { timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector('.tool .dropzone'), null, { timeout: 20000 });
    ok(await page.evaluate(() => /contratto/.test(document.querySelector('.docbar-slot')?.textContent || '') || file360.Flow.preloadFor(file360.Stato.strumento)?.[0]?.name === 'contratto.pdf'), 'lo strumento non ha il documento');
    await page.goBack(); await page.waitForSelector('#main .av .av-pg', { timeout: 20000 });
    ok(await page.locator('.av-bar h1').innerText() === 'contratto.pdf', 'tornando indietro non c’è il visore con il file');
  });

  await prova('fattura elettronica XML: si vede già in PDF; «Fatture» riceve l’XML originale', async () => {
    await manda([fx('IT01234567890_FPR01.xml')]); const it = await pronto(); await pagine();
    ok(it.tipo === 'fattura' && it.pdf && /Fattura elettronica in PDF/.test(it.conv), 'stato: ' + JSON.stringify(it));
    ok(/fattura/i.test(await testoPdf()), 'il PDF non mostra la fattura');
    ok(/Fattura elettronica in PDF/.test(await page.locator('.av-meta').innerText()), 'la barra non dice che è convertito');
    await page.locator('.av-bar .av-sg', { hasText: /Fatture/ }).first().click().catch(async () => { await page.locator('.av-lav').click(); await page.locator('.av-lato .wb-f[data-id="fatture"]').click(); });
    await page.waitForFunction(() => file360.Stato.strumento === 'fatture', null, { timeout: 20000 });
    await page.waitForFunction(() => /1\b.*fattur|fattur/i.test(document.querySelector('#main .tool .stage')?.innerText || ''), null, { timeout: 30000 });
    await page.goBack(); await page.waitForSelector('#main .av');
  });

  await prova('bilancio XBRL: si apre già impaginato in PDF, con le voci del bilancio', async () => {
    await manda([BIL]); const it = await pronto(90000);
    ok(it.tipo === 'xbrl' && it.pdf && /XBRL in PDF/.test(it.conv), 'stato: ' + JSON.stringify(it)); await pagine();
    ok(/attivo|patrimonio|bilancio/i.test(await testoPdf()), 'il PDF non mostra il bilancio');
  });

  await prova('XML generico, JSON e testo con estensione ignota: impaginati in PDF, rientri e contenuto leggibili', async () => {
    for (const [f, re, conv] of [['impostazioni.xml', /Studio Prova[\s\S]*Alfa/, /XML in PDF/], ['dati.json', /Prova srl[\s\S]*Consulenza/, /JSON in PDF/], ['note.cfg', /generale[\s\S]*rientro/, /Testo in PDF/]]) {
      await manda([path.join(D, f)]); const it = await pronto(); await pagine();
      ok(it.pdf && conv.test(it.conv), f + ': ' + JSON.stringify(it));
      ok(re.test(await testoPdf()), f + ': contenuto mancante nel PDF: ' + (await testoPdf()).slice(0, 200));
    }
  });

  await prova('Stampa e «Salva come PDF»: il PDF si stampa com’è (cornice invisibile, nessun blocco della sicurezza del sito), le pagine come immagini dove serve; Ctrl+P stampa il file; un XML si salva come PDF', async () => {
    const errori = []; const su = m => { if (/Refused|Content Security Policy/i.test(m.text())) errori.push(m.text()); }; page.on('console', su);
    try {
      await manda([path.join(D, 'impostazioni.xml')]); await pronto(); await pagine();
      ok(await page.locator('.av-bar .av-dl', { hasText: 'Salva come PDF' }).count() === 1, 'manca «Salva come PDF» per un file XML');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.av-bar .av-dl', { hasText: 'Salva come PDF' }).click()]);
      ok(/\.pdf$/.test(dl.suggestedFilename()) && fs.readFileSync(await dl.path()).slice(0, 5).toString() === '%PDF-', 'il file salvato non è un PDF: ' + dl.suggestedFilename());
      await manda([fx('contratto.pdf')]); await pronto(); await pagine();
      ok(await page.locator('.av-bar .av-dl', { hasText: 'Salva come PDF' }).count() === 0, 'un PDF non ha bisogno di «Salva come PDF»');
      // stampa vettoriale: il PDF in una cornice blob della stessa origine, consentita dalla politica di sicurezza
      await page.locator('.av-bar .av-pr').click();
      await page.waitForSelector('iframe.av-print-fr', { state: 'attached', timeout: 5000 });
      ok(/^blob:/.test(await page.getAttribute('iframe.av-print-fr', 'src')), 'la cornice non usa il PDF in memoria');
      await page.waitForTimeout(1500);
      ok(!errori.length, 'la sicurezza del sito blocca la stampa: ' + errori.join(' | '));
      // pagine come immagini (telefono, tablet o browser che non stampa il PDF): una per foglio, poi si ripulisce
      await page.evaluate(() => { window.__f360StampaImmagini = true; window.__stampe = []; window.print = () => { window.__stampe.push({ img: document.querySelectorAll('.av-stampa img').length, cl: document.body.classList.contains('av-stampando') }); setTimeout(() => dispatchEvent(new Event('afterprint')), 50); }; });
      await page.keyboard.press('Control+p');
      await page.waitForFunction(() => window.__stampe.length === 1, null, { timeout: 30000 });
      const st = await page.evaluate(() => window.__stampe[0]), it = (await stato()).items.at(-1);
      ok(st.cl && st.img === it.pagine, `stampa per immagini: ${JSON.stringify(st)} su ${it.pagine} pagine`);
      await page.waitForFunction(() => !document.querySelector('.av-stampa') && !document.body.classList.contains('av-stampando'), null, { timeout: 5000 });
    } finally { page.off('console', su); await page.evaluate(() => { delete window.__f360StampaImmagini; }); }
  });

  await prova('Word ed Excel: convertiti in PDF nel visore', async () => {
    await manda([fx('ai/ai-docxjs.docx')]); let it = await pronto(90000);
    ok(it.pdf && /Convertito da Word/.test(it.conv), 'docx: ' + JSON.stringify(it)); await pagine();
    await manda([fx('ai/ai-openpyxl.xlsx')]); it = await pronto(90000);
    ok(it.pdf && /Convertito da Excel/.test(it.conv), 'xlsx: ' + JSON.stringify(it));
  });

  await prova('immagini: la foto si vede com’è (niente conversione) e lo zoom funziona; «Salva come PDF» nel pannello', async () => {
    await manda([fx('foto-documento.jpg')]); const it = await pronto();
    ok(it.tipo === 'img' && !it.pdf, 'stato: ' + JSON.stringify(it));
    await page.waitForFunction(() => document.querySelector('.av-foto img')?.naturalWidth > 0, null, { timeout: 10000 });
    const w0 = (await page.locator('.av-foto img').boundingBox()).width;
    await page.locator('.av-zoom .icon-btn').first().click(); await page.waitForTimeout(200);
    ok((await page.locator('.av-foto img').boundingBox()).width < w0 - 5, 'lo zoom non cambia la foto');
    await page.locator('.av-lav').click();
    ok(await page.locator('.av-lato .btn', { hasText: 'Salva come PDF' }).count() === 1, 'manca «Salva come PDF»');
    ok(await page.locator('.av-lato .wb-f[data-id="ocr"], .av-lato .wb-f[data-id="immagini"]').count() >= 1, 'le funzioni per le foto mancano');
    await page.keyboard.press('Escape');
  });

  await prova('file firmato .p7m: si vede il PDF contenuto; nel pannello chi ha firmato e «Verifica la firma»', async () => {
    await manda([fx('delibera.pdf.p7m')]); const it = await pronto(); await pagine();
    ok(it.pdf && it.firma && /firmato/i.test(it.conv), 'stato: ' + JSON.stringify(it));
    ok(/File firmato/.test(await page.locator('.av-meta').innerText()), 'meta: ' + await page.locator('.av-meta').innerText());
    await page.locator('.av-lav').click(); await page.waitForSelector('.av-firma');
    ok(await page.locator('.av-firma .btn', { hasText: 'Verifica la firma' }).count() === 1, 'manca «Verifica la firma»');
    await page.keyboard.press('Escape');
  });

  await prova('PDF protetto: la password si chiede nella pagina (sbagliata → avviso, giusta → pagine)', async () => {
    await manda([fx('protetto.pdf')]); await page.waitForSelector('.av-scheda input[type=password]', { timeout: 20000 });
    await page.fill('.av-scheda input[type=password]', 'sbagliata'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => /non è corretta/.test(document.querySelector('.av-scheda')?.innerText || ''), null, { timeout: 10000 });
    await page.fill('.av-scheda input[type=password]', 'segreta'); await page.keyboard.press('Enter');
    await pagine();
  });

  await prova('ZIP: elenco dei file; un file dell’archivio si apre in una nuova scheda del visore', async () => {
    await manda([fx('vendite.zip')]); const it = await pronto();
    ok(it.tipo === 'zip' && it.voci > 0, 'stato: ' + JSON.stringify(it));
    const n = await page.locator('.av-zv').count(); ok(n === it.voci, `voci ${n} su ${it.voci}`);
    await page.locator('.av-zv').first().click();
    await page.waitForFunction(() => file360.Apri._stato().items.length === 2 && file360.Apri._stato().cur === 1, null, { timeout: 20000 });
    await pronto(); ok(await page.locator('.av-tabs .av-tab:not(.av-tab-tutti)').count() === 2, 'mancano le schede dei file');
    await page.locator('.av-tabs .av-tab:not(.av-tab-tutti) .av-tb').first().click(); await page.waitForSelector('.av-zv');
  });

  await prova('file sconosciuto e file vuoto: una scheda chiara con ciò che si può fare, nessun errore', async () => {
    await manda([path.join(D, 'misterioso.bin')]); let it = await pronto();
    ok(it.tipo === 'altro' && await page.locator('.av-scheda h2', { hasText: 'Nessuna anteprima' }).count() === 1, 'stato: ' + JSON.stringify(it));
    await page.locator('.av-scheda .btn', { hasText: 'Lavora sul file' }).click();
    ok(await page.locator('.av-lato .wb-f[data-id="dividizip"]').count() >= 1, 'manca la funzione ZIP per i file di ogni tipo');
    await page.keyboard.press('Escape');
    fs.writeFileSync(path.join(D, 'vuoto.pdf'), ''); await manda([path.join(D, 'vuoto.pdf')]); it = await pronto();
    ok(await page.locator('.av-scheda h2', { hasText: 'vuoto' }).count() === 1, 'file vuoto: ' + JSON.stringify(it));
  });

  await prova('più file insieme: una scheda per file e «Con tutti i N file» nel pannello', async () => {
    await manda([fx('contratto.pdf'), fx('appunti-2.pdf'), fx('foto-documento.jpg')]); await pronto(); await pagine();
    ok(await page.locator('.av-tabs .av-tab:not(.av-tab-tutti)').count() === 3, 'schede: ' + await page.locator('.av-tabs .av-tab:not(.av-tab-tutti)').count());
    ok(/Tutti \(3\)/.test(await page.locator('.av-tab-tutti').innerText()), 'manca la scheda «Tutti (3)»');
    await page.locator('.av-lav').click();
    ok(/Con tutti i 3 file/.test(await page.locator('.av-lato').innerText()), 'manca «Con tutti i 3 file»');
    await page.locator('.av-lato .av-sez', { hasText: 'Con tutti i 3 file' }).locator('.btn', { hasText: /Unisci/ }).click();
    await page.waitForFunction(() => file360.Stato.strumento === 'unisci', null, { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('#main .tool .card[data-sort], #main .tool .cards .card:not(.add-card)').length >= 3, null, { timeout: 30000 });
  });

  ok(!page.errs.length, 'errori nella console:\n' + page.errs.join('\n'));
  await closeAll();

  // l'arrivo dal sistema: la pagina si apre con ?apri, il file arriva dalla launchQueue; prima del file il visore, mai la home
  await prova('arrivo con «Apri con file360»: subito il visore (non la home), poi il file; Novità e «Lo sapevi?» non lo coprono', async () => {
    const { chromium: ch } = require('playwright');
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => { window.FILE360_RETE_PONTI = []; window.__forceIntro = true; Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer(fn) { window.__lq = fn; } } }); try { localStorage.setItem('officina.novita', '1.0'); } catch { } });
    const p2 = await ctx.newPage(); const errs = []; p2.on('pageerror', e => errs.push(e.message)); p2.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const { APP } = require('../lib');
    await p2.goto(APP + '?apri');
    await p2.waitForSelector('#main .av .av-stato', { timeout: 20000 });
    // aperta per un file: niente animazione d'apertura, subito il contenuto (anche quando l'intro sarebbe prevista)
    ok(await p2.evaluate(() => !document.getElementById('intro') && !document.documentElement.classList.contains('intro-on')), 'c’è l’animazione d’apertura');
    ok(await p2.locator('#main .home').count() === 0, 'si vede la home in attesa del file');
    const b64 = fs.readFileSync(fx('contratto.pdf')).toString('base64');
    await p2.waitForFunction(() => typeof window.__lq === 'function');
    await p2.evaluate(b => window.__lq({ files: [{ getFile: async () => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'arrivato.pdf', { type: 'application/pdf' }) }] }), b64);
    await p2.waitForSelector('#main .av .av-pg .av-cv', { timeout: 30000 });
    ok(await p2.locator('.av-bar h1').innerText() === 'arrivato.pdf', 'titolo: ' + await p2.locator('.av-bar h1').innerText());
    ok(!/[?&]apri/.test(await p2.evaluate(() => location.search)), 'l’indirizzo tiene ?apri');
    await p2.waitForTimeout(2500);
    ok(await p2.locator('.nv-pop, .sc-pop').count() === 0, 'un avviso automatico copre il file');
    // dal visore a uno strumento e ritorno: «Torna alla visualizzazione» riporta al file, alla stessa pagina
    await p2.locator('.av-sg').first().click();
    await p2.waitForSelector('#main .tool .th-visore', { timeout: 20000 });
    ok(/Torna alla visualizzazione/.test(await p2.locator('.th-visore').innerText()), 'testo del pulsante');
    await p2.locator('.th-visore').click();
    await p2.waitForSelector('#main .av .av-pg .av-cv', { timeout: 20000 });
    ok(await p2.locator('.av-bar h1').innerText() === 'arrivato.pdf', 'tornando non c’è il file');
    ok(!errs.length, 'errori: ' + errs.join('\n'));
    // senza file (pagina ricaricata con ?apri): dopo l'attesa si torna alla home
    const p3 = await ctx.newPage(); await p3.goto(APP + '?apri'); await p3.waitForSelector('#main .home', { timeout: 15000 });
    await ctx.close();
  });

  await prova('telefono: il visore riempie lo schermo, il pannello è un foglio dal basso, da uno strumento si torna con «Torna»', async () => {
    const { page: pm } = await open(b, 'iphone13');
    await pm.evaluate(b64 => file360.Apri.mostra([new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'contratto.pdf')]), fs.readFileSync(fx('contratto.pdf')).toString('base64'));
    await pm.waitForSelector('.av-pg .av-cv', { timeout: 30000 });
    const vw = pm.viewportSize().width, pg = await pm.locator('.av-pg').first().boundingBox();
    ok(pg.width >= vw * .9 && pg.width <= vw, 'pagina larga ' + pg.width + ' su ' + vw);
    ok(await pm.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'scorrimento orizzontale');
    await pm.locator('.av-lav').click(); await pm.waitForSelector('.av-lato:not([hidden])');
    const lb = await pm.locator('.av-lato').boundingBox();
    ok(lb.y + lb.height >= pm.viewportSize().height - 2 && lb.y > 100, 'il pannello non è un foglio dal basso: ' + JSON.stringify(lb));
    // da Modifica (nello spazio di lavoro: barra del documento, fascia dello strumento nascosta) si torna al visore con
    // «Torna», in alto a sinistra, prima del pulsante del menu degli strumenti
    await pm.evaluate(() => [...document.querySelectorAll('.av-sg')].find(x => /Riscrivi/.test(x.title)).click());
    await pm.waitForSelector('#main .tool .docbar .db-vis', { timeout: 20000 });
    const vb = await pm.locator('.db-vis').boundingBox(), on = await pm.locator('.docbar .sl-apri-menu').boundingBox();
    ok(vb && vb.x < 40 && vb.height >= 43.5 && on.x >= vb.x + vb.width - 1, '«Torna» non è in vista: ' + JSON.stringify([vb, on]));
    await pm.locator('.db-vis').click();
    await pm.waitForSelector('.av-pg .av-cv', { timeout: 20000 });
    ok(await pm.locator('.av-bar h1').innerText() === 'contratto.pdf', 'tornando non c’è il file');
    ok(!pm.errs.length, 'errori: ' + pm.errs.join('\n'));
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\nvisore: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
