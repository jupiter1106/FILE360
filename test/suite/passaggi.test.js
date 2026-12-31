// Passaggi del documento e due documenti affiancati, fase 5 della fusione degli strumenti (src/app/passaggi.js con le sue
// parti, spazio-lavoro/pila.js, pagine/affianca.js). Ogni modifica applicata è un passaggio della pila sotto il documento:
// ci si torna, si ripete, si toglie anche in mezzo o si cambia, e quelli dopo restano. Il motore si prova confrontando i
// disegni: togliere un passaggio deve dare lo stesso documento che non averlo mai fatto. Se due passaggi hanno toccato la
// stessa cosa si sceglie. Le pagine tolte non restano nascoste nel file. In Pagine due documenti stanno affiancati: le pagine
// si trascinano dall'uno all'altro e «Applica» salva tutti e due. Un passaggio scelto dice
// quali pagine ha cambiato e le mostra com'erano. Al telefono: barra della selezione su una riga, «Annulla» e «Ripeti»
// sempre visibile, passaggi in una riga che scorre (o dal menu «⋯»), i due documenti come linguette. Nessun errore in console.
const { diventa, chromium, open, fx, closeAll } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  const prova = async (nome, f) => { if (solo && !nome.includes(solo)) return; await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${(e.message || e).split('\n').slice(0, 4).join('\n     ')}`); } };
  const carica = async (p, f = 'contratto.pdf') => {
    await p.locator('.wb-input').setInputFiles(fx(f));
    await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
    // attrezzi nella pagina: pila, testo delle pagine, passaggi fatti senza passare dallo strumento
    await p.evaluate(() => {
      const F = file360.Flow, W = window;
      W.pila = () => F.pila().map(v => v.label);
      W.testi = async (v = F.current()) => { const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise, r = []; for (let i = 1; i <= d.numPages; i++) r.push((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' ')); d.destroy(); return r; };
      W.scrivi = async (s, tool = 'modifica') => { const pdf = await file360.loadLib(F.current().bytes), f = await pdf.embedFont('Helvetica'); pdf.getPages().forEach((p, i) => p.drawText(s + i, { x: 60, y: 100, size: 11, font: f })); F.push(await pdf.save(), 'x.pdf', tool, 'Scritto ' + s); await F.current().letta; };
      W.fai = async t => { const { Comandi } = await file360.carica('Comandi'), c = Comandi.capisci(t); for (const x of c.passi) { const r = await Comandi.rifai(F.current().bytes, x); F.push(r.bytes, 'x.pdf', r.tool || x.tool, r.label, { passo: ['numeri', 'filigrana'].includes(x.fai) ? x : null }); } await F.current().letta; };
      W.disegni = async (v = F.current()) => { const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise, r = []; for (let i = 1; i <= Math.min(3, d.numPages); i++) { const p = await d.getPage(i), vp = p.getViewport({ scale: 0.6 }), c = new OffscreenCanvas(Math.round(vp.width), Math.round(vp.height)), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await p.render({ canvasContext: x, viewport: vp }).promise; r.push({ w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }); } r.n = d.numPages; d.destroy(); return r; };
      W.diversi = (a, b) => { if (a.n !== b.n) return 1e9; return Math.max(...a.map((p, i) => { const q = b[i]; if (p.w !== q.w || p.h !== q.h) return 1e9; let k = 0; for (let j = 0; j < p.d.length; j += 4) if (Math.abs(p.d[j] - q.d[j]) > 40) k++; return k; })); };
      W.togli = async n => { const { Passaggi } = await file360.carica('Passaggi'); await Passaggi.togli(F.pila()[n]); await F.current().letta; };
    });
  };
  const scegli = async (p, id) => {
    await p.click(`.sl-voce[data-id="${id}"]`);
    await p.waitForFunction(i => document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page' && document.querySelector('#main .tool[data-spazio] .stage .ws') && !document.querySelector('.sl-fantasma'), id, { timeout: 30000 });
  };
  const pila = (p, l) => p.waitForFunction(l => window.pila().join('|') === l, l.join('|'), { timeout: 20000 }).catch(async () => { throw new Error('pila: ' + (await p.evaluate(() => window.pila().join('|')))); });
  const qui = p => p.evaluate(() => file360.Flow.current().label);
  const erroriDi = p => ok(!p.errs.length, 'errori: ' + p.errs.join('\n'));

  await prova('motore: togliere un passaggio dà lo stesso documento che non averlo mai fatto', async () => {
    let n = 0;
    await Promise.all(['contratto.pdf', 'modulo.pdf', 'fattura-scansionata.pdf'].map(async f => {
      const { page } = await open(b, 'desk1440');
      await carica(page, f);
      const r = await page.evaluate(async () => {
        const F = file360.Flow, zero = F.current(), ko = [];
        let n = 0;
        const fa = p => (p[0] === '!' ? scrivi(p.slice(1)) : fai(p));
        for (const s of [['aggiungi numeri in basso', '!UNO', 'filigrana BOZZA', 'ruota la 1 a destra', 'inverti', '!DUE'], ['!UNO', 'duplica la 1', 'aggiungi numeri in alto', '!DUE']]) {
          for (let k = 0; k < s.length; k++) {
            if (/^(inverti|duplica)/.test(s[k])) continue; // le pagine «la 1» di dopo sarebbero altre
            F.mettiSu(zero); for (const [i, p] of s.entries()) if (i !== k) await fa(p);
            const atteso = await disegni();
            F.mettiSu(zero); for (const p of s) await fa(p);
            await togli(k + 1);
            const x = diversi(await disegni(), atteso);
            n++;
            if (x > 4) ko.push(`${s.join(' · ')} senza «${s[k]}»: ${x} punti diversi`);
          }
        }
        return { n, ko };
      });
      ok(!r.ko.length, f + ': ' + r.ko.join('\n'));
      n += r.n; erroriDi(page);
    }));
    return `${n} casi`;
  });

  await prova('pila: togli in mezzo, annulla, ripeti; la × e la matita sotto il documento; «Cambia» rifà i passaggi dopo', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    ok(!(await page.locator('.sl-pila').isVisible()), 'la pila si vede senza passaggi');
    await scegli(page, 'numeri'); await page.click('.stage .btn-run'); await pila(page, ['Originale', 'Numerazione aggiunta']);
    // un ritocco vero in Modifica, applicato passando allo strumento dopo
    await scegli(page, 'modifica'); await page.waitForSelector('.v-overlay .ln'); await page.waitForTimeout(500);
    await page.locator('.v-overlay .ln').nth(3).dblclick(); await page.waitForTimeout(300); await page.keyboard.press('End'); await page.keyboard.type(' ZORRO');
    await scegli(page, 'filigrana'); await page.click('.stage .btn-run');
    const P = ['Originale', 'Numerazione aggiunta', 'Testo modificato', 'Filigrana aggiunta'];
    await pila(page, P);
    ok((await page.locator('.sl-pila .sl-passo').count()) === 4 && (await page.locator('.sl-pila [data-qui]').innerText()) === 'Filigrana aggiunta', 'riga dei passaggi');
    // cambia i numeri, che stanno sotto gli altri due: lo strumento si riapre com'era, poi testo e filigrana restano
    await page.click('.sl-pila [aria-label="Cambia «Numerazione aggiunta»"]');
    await page.waitForSelector('.pos-grid'); ok(/Cambi: Numerazione/.test(await page.locator('.sl-pila').innerText()), 'non dice che si sta cambiando');
    await page.locator('.stage select').first().selectOption('{n} / {N}'); await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 7 && file360.Flow.current().label === 'Filigrana aggiunta', null, { timeout: 20000 });
    await pila(page, P);
    const t = (await page.evaluate(() => testi()))[0];
    ok(/ZORRO/.test(t) && /COPIA/.test(t) && /1 \/ 3/.test(t) && t.match(/Pagina 1 di 3/g).length === 1, 'dopo il cambio: ' + t.slice(-200));
    // togli il testo in mezzo, poi «Annulla» dell'avviso
    await page.locator('.sl-pila [aria-label="Togli «Testo modificato»"]').click(); await pila(page, P.filter(x => !/Testo/.test(x)));
    ok(!/ZORRO/.test((await page.evaluate(() => testi()))[0]), 'il testo tolto c’è ancora');
    await page.locator('.sl-pila-nota', { hasText: 'Tolto «Testo modificato»' }).getByText('Rimettilo').click(); await pila(page, P);
    // Annulla due volte, Ripeti una; Ctrl+Maiusc+Z fino in cima; i passaggi dopo restano nella riga
    await page.click('.sl-annulla'); await page.waitForFunction(() => file360.Flow.current().label === 'Testo modificato');
    await page.click('.sl-annulla'); await page.waitForFunction(() => file360.Flow.current().label === 'Numerazione aggiunta');
    ok((await page.locator('.sl-pila [data-dopo]').count()) === 2, 'i passaggi da ripetere non si vedono');
    await page.click('.sl-ripeti'); await page.waitForFunction(() => file360.Flow.current().label === 'Testo modificato');
    await page.waitForTimeout(300); await page.keyboard.press('Control+Shift+Z'); await page.waitForFunction(() => file360.Flow.current().label === 'Filigrana aggiunta');
    ok(!(await page.locator('.sl-ripeti').count()), '«Ripeti» in cima alla pila');
    // «Cambia» e poi via senza toccare niente: resta com'era
    await page.click('.sl-pila [aria-label="Cambia «Numerazione aggiunta»"]'); await page.waitForSelector('.pos-grid'); await page.waitForTimeout(400);
    const n = await page.evaluate(() => file360.Flow.state().n);
    await page.click('.sl-voce[data-id="documento"]'); await page.waitForSelector('.sl-vedi .viewer .v-canvas');
    ok((await qui(page)) === 'Filigrana aggiunta' && (await page.evaluate(() => file360.Flow.state().n)) === n, 'uscendo da «Cambia»: ' + await qui(page));
    erroriDi(page);
  });

  await prova('due passaggi sullo stesso punto: si sceglie; ciò che è oscurato resta oscurato', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    // lo stesso pezzo di pagina cambiato due volte: «prima» sposta un testo, «dopo» ne cambia il colore
    await page.evaluate(async () => {
      const F = file360.Flow, fai1 = async (f, l) => { const pdf = await file360.loadLib(F.current().bytes), font = await pdf.embedFont('Helvetica'); f(pdf.getPages(), font); F.push(await pdf.save(), 'x', 'modifica', l); await F.current().letta; };
      await fai1((pp, f) => pp[0].drawText('ALFA', { x: 60, y: 60, size: 10, font: f }), 'Scritto ALFA');
      // riscrive l'istruzione appena messa (come fa Modifica cambiando quel testo)
      const pdf = await file360.loadLib(F.current().bytes), p = pdf.getPage(0), ctx = pdf.context, c = p.node.Contents().asArray(), i = c.length - 1;
      const s = ctx.flateStream('q BT 1 0 0 rg /' + p.node.Resources().lookup(p.node.Resources().keys().find(k => k.toString() === '/Font')).keys().at(-1).toString().slice(1) + ' 10 Tf 1 0 0 1 90 60 Tm <414C464132> Tj ET Q');
      ctx.assign(c[i], s); F.push(await pdf.save(), 'x', 'modifica', 'Cambiato ALFA'); await F.current().letta;
      togli(1);
    });
    const m = page.locator('.modal', { hasText: 'Due passaggi sullo stesso punto' }); await m.waitFor();
    ok(/pagina 1/.test(await m.innerText()) && (await m.locator('.pm-a').count()) === 3, 'finestra: ' + await m.innerText());
    await m.getByText('Lascia com’è').click(); await page.waitForTimeout(200);
    ok((await page.evaluate(() => window.pila().length)) === 3, '«Lascia com’è» ha cambiato la pila');
    await page.evaluate(() => { togli(1); }); await m.waitFor(); await m.getByText('Togli tutti e due').click(); await pila(page, ['Originale']);
    // numeri, poi Oscura vera sul codice fiscale: tolti i numeri il dato resta oscurato
    await page.evaluate(() => fai('aggiungi numeri in alto'));
    await scegli(page, 'oscura'); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(400);
    await page.click('.stage .btn-run'); await page.locator('.stage .btn-run', { hasText: /^Oscura \d/ }).click({ timeout: 30000 });
    await page.waitForFunction(() => window.pila().includes('Dati oscurati'), null, { timeout: 30000 });
    ok(!/RSSMRA/.test((await page.evaluate(() => testi()))[0]), 'non era oscurato');
    await page.evaluate(() => { togli(1); }); await page.waitForTimeout(1200);
    if (await m.count()) await m.getByText('Toglilo dove si può').click();
    await pila(page, ['Originale', 'Dati oscurati']);
    ok(!/RSSMRA/.test((await page.evaluate(() => testi()))[0]), 'togliendo i numeri è tornato il dato oscurato');
    erroriDi(page);
  });

  await prova('una pagina oscurata è un’immagine: cambiando il testo fatto prima si chiede, non resta scritto il vecchio in silenzio', async () => {
    const { page } = await open(b, 'desk1440'); await carica(page);
    await page.evaluate(async () => { await scrivi('UNO'); window.DUE = await (async () => { const F = file360.Flow, pdf = await file360.loadLib(F.pila()[0].bytes), f = await pdf.embedFont('Helvetica'); pdf.getPages().forEach((p, i) => p.drawText('DUE' + i, { x: 60, y: 100, size: 11, font: f })); return pdf.save(); })(); });
    await scegli(page, 'oscura'); await page.waitForSelector('.tool .v-overlay'); await page.waitForTimeout(1200);
    const r = await page.locator('.tool .v-overlay').boundingBox(); await page.mouse.move(r.x + 100, r.y + 100); await page.mouse.down(); await page.mouse.move(r.x + 260, r.y + 130, { steps: 4 }); await page.mouse.up();
    await page.click('.stage .btn-run'); await page.waitForFunction(() => file360.Flow.pila().length === 3, null, { timeout: 40000 });
    const u = await page.evaluate(async () => {
      const { Passaggi } = await file360.carica('Passaggi'), l = file360.Flow.pila(), corr = Array.from({ length: (await testi(l[1])).length }, (_, i) => i);
      const r = await Passaggi._unisci({ prima: l[1].bytes, nostro: window.DUE, loro: l[2].bytes, corr, tool: 'oscura' });
      return { c: r.conflitti, n: corr.length, t: await testi({ bytes: r.bytes }) };
    });
    ok(u.c.join() === '1', 'pagine da chiedere: ' + u.c); ok(!/DUE/.test(u.t[0]) && (u.n < 2 || (/DUE1/.test(u.t[1]) && !/UNO/.test(u.t[1]))), 'testo: ' + u.t.map(x => x.slice(-60)).join(' | '));
    erroriDi(page);
  });

  await prova('Compila sopra i numeri: tolti i numeri, il modulo resta compilato', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'modulo.pdf'); await page.evaluate(() => fai('aggiungi numeri in alto'));
    await scegli(page, 'moduli'); await page.waitForSelector('.v-overlay .fi', { timeout: 30000 }); await page.waitForTimeout(1000);
    await page.locator('.v-overlay .fi').first().click(); await page.keyboard.type('Zorro Prova'); await page.waitForTimeout(300);
    await page.click('.sl-voce[data-id="documento"]'); await page.waitForFunction(() => window.pila().length === 3, null, { timeout: 20000 });
    await page.evaluate(() => togli(1)); await page.waitForFunction(() => window.pila().length === 2, null, { timeout: 10000 });
    const r = await page.evaluate(async () => { const d = await file360.pdfDocument({ data: file360.Flow.current().bytes.slice() }).promise, f = await d.getFieldObjects(); return { v: Object.values(f || {}).flat().map(x => x.value).filter(Boolean).join(), t: (await testi())[0] }; });
    ok(/Zorro Prova/.test(r.v + r.t) && !/Pagina 1 di 1/.test(r.t), JSON.stringify(r));
    erroriDi(page);
  });

  await prova('le pagine tolte non restano nascoste nel file (tasto destro, comandi, passaggi)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    const r = await page.evaluate(async () => {
      const F = file360.Flow, quanti = async () => { const pdf = await file360.loadLib(F.current().bytes); return pdf.context.enumerateIndirectObjects().filter(([, o]) => /\/Type \/Page\b/.test(String(o.contents ? o.dict : o))).length; };
      const out = [await quanti()];
      await F.pageAction('del', 2); out.push(await quanti(), F.current().label);
      await fai('elimina la 1'); out.push(await quanti());
      return out;
    });
    ok(r.join() === '3,2,Pagina 2 eliminata,1', 'pagine nel file: ' + r);
    erroriDi(page);
  });

  await prova('progetto riaperto: la pila è la stessa e i numeri si possono ancora cambiare', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    await page.evaluate(async () => { await fai('aggiungi numeri in basso'); await scrivi('UNO'); await fai('filigrana BOZZA'); await togli(2); file360.Flow.mettiSu(file360.Flow.pila()[1]); file360.Flow.push(file360.Flow.current().bytes, 'x', 'modifica', 'Ramo nuovo'); });
    ok(await diventa(() => page.evaluate(async () => { const s = file360.Flow.exportSession(); return (await file360.Store.all('progetti')).some(p => p.versions.length === s.versions.length && p.cima === s.cima); })), 'il progetto non si salva');
    const r = await page.evaluate(async () => {
      const F = file360.Flow, s = F.exportSession(), prima = pila().join('|');
      F.importSession({ ...s }, null);
      const p = (await file360.Store.all('progetti')).find(x => x.versions.length === s.versions.length);
      // un progetto salvato prima della pila: solo l'elenco
      const dopo = pila().join('|'), cambia = F.pila().map(v => !!v.passo).join();
      F.importSession({ versions: s.versions.map(({ bytes, name, label, tool, at }) => ({ bytes, name, label, tool, at })), cur: s.cur }, null);
      return { prima, dopo, cambia, salvato: !!p && p.versions.every((v, i) => v.padre === s.versions[i].padre) && p.cima === s.cima, vecchio: F.pila().length === s.versions.length };
    });
    ok(r.prima === 'Originale|Numerazione aggiunta|Ramo nuovo' && r.dopo === r.prima && r.cambia === 'false,true,false' && r.salvato && r.vecchio, JSON.stringify(r));
    erroriDi(page);
  });

  await prova('due documenti affiancati: le pagine si trascinano, Ctrl+Z le rimette, «Applica» salva tutti e due, «Lavora su questo» li scambia', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina'); await page.waitForSelector('.ord-zona .card');
    ok(await page.locator('.pg-affianca').isVisible(), 'manca «Affianca un documento»');
    await page.locator('.stage input[aria-label="Documento da affiancare"]').setInputFiles(fx('modulo.pdf'));
    await page.waitForSelector('.pg-altro-doc .card');
    const A = '.pg-due > :first-child .card', B = '.pg-altro-doc .card';
    const nomi = async () => (await page.$$eval(A + ' .page-label', x => x.map(e => e.textContent))).join() + ' | ' + (await page.$$eval(B + ' .page-label', x => x.map(e => e.textContent))).join();
    const vale = async (v, m) => ok(await page.waitForFunction(([a, b, v]) => [a, b].map(s => [...document.querySelectorAll(s + ' .page-label')].map(e => e.textContent).join()).join(' | ') === v, [A, B, v], { timeout: 5000 }).then(() => true, () => false), m + ': ' + await nomi());
    await vale('contratto · 1,contratto · 2,contratto · 3 | modulo', 'aperti');
    await page.dragAndDrop(A + ' >> nth=1', B + ' >> nth=0', { targetPosition: { x: 8, y: 90 } });
    await vale('contratto · 1,contratto · 3 | contratto · 2,modulo', 'trascinata');
    await page.keyboard.press('Control+z'); await vale('contratto · 1,contratto · 2,contratto · 3 | modulo', 'Ctrl+Z'); await page.keyboard.press('Escape');
    // più pagine insieme con il pulsante, e una copia al contrario dal menu «Altro»
    await page.locator(A + ' .ord-chk').nth(0).click(); await page.locator(A + ' .ord-chk').nth(1).click();
    await page.locator('.ord-selbar').getByRole('button', { name: 'Sposta nell’altro documento' }).click();
    await vale('contratto · 3 | modulo,contratto · 1,contratto · 2', 'pulsante');
    await page.locator('.ord-selbar').getByRole('button', { name: 'Nessuna' }).click(); await page.locator(B + ' .ord-chk').first().click();
    await page.getByRole('button', { name: 'Altro', exact: true }).click(); await page.getByRole('button', { name: 'Copia nell’altro documento' }).click();
    await vale('contratto · 3,modulo | modulo,contratto · 1,contratto · 2', 'copia');
    // l'ultima pagina di un documento non se ne va
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 2 && document.querySelectorAll('.pg-altro-doc .card').length === 3, null, { timeout: 20000 });
    const t = await page.evaluate(() => testi()); ok(t.length === 2 && /Pagina 3 di 3/.test(t[0]) && /Codice fiscale|Cognome/i.test(t[1]), 'documento aperto: ' + t.map(x => x.slice(0, 60)));
    await page.getByRole('button', { name: /^Lavora su questo/ }).click();
    await page.waitForFunction(() => file360.Flow.current().name === 'modulo.pdf' && document.querySelectorAll('.pg-altro-doc .card').length === 2, null, { timeout: 20000 });
    ok((await page.evaluate(() => testi())).length === 3 && (await page.evaluate(() => window.pila().join('|'))) === 'Originale|Aggiunto «contratto.pdf»', 'scambiati: ' + await page.evaluate(() => window.pila().join('|')));
    // chiudendo il documento aperto resta quello affiancato, che ha delle modifiche
    await page.click('.db-x'); await page.locator('.modal .btn', { hasText: /Chiudi/ }).last().click();
    await page.waitForFunction(() => file360.Flow.current()?.name === 'contratto.pdf', null, { timeout: 5000 });
    erroriDi(page);
  });

  await prova('vedi cosa cambia: pagine segnate, punti cerchiati, «Prima» e «Dopo», al computer e al telefono', async () => {
    await Promise.all(['desk1440', 'iphone13', 'w320'].map(async v => {
      const { page } = await open(b, v);
      await carica(page);
      await page.evaluate(async () => { const F = file360.Flow, pdf = await file360.loadLib(F.current().bytes), f = await pdf.embedFont('Helvetica'); pdf.getPage(1).drawText('AGGIUNTA A MANO', { x: 200, y: 120, size: 14, font: f }); F.push(await pdf.save(), 'x.pdf', 'modifica', 'Testo'); await F.current().letta; await fai('aggiungi numeri in basso'); await fai('elimina la 1'); });
      const stato = () => page.evaluate(() => ({ riga: document.querySelector('.sl-cambi span')?.textContent, segni: [...document.querySelectorAll('.v-th')].map((x, i) => (x.querySelector('.sl-segno') ? i + 1 : 0)).filter(Boolean).join(), cerchi: document.querySelectorAll('.sl-cambio').length, pagina: document.querySelector('.v-pageno').textContent.trim() }));
      const attendi = async (riga, segni, cerchi, pagina) => { const t0 = Date.now(); let s; while (Date.now() - t0 < 9000) { s = await stato(); if (s.riga === riga && s.segni === segni && s.cerchi === cerchi * (v === 'desk1440' ? 2 : 1) && s.pagina === pagina) return; await page.waitForTimeout(60); } throw new Error(`${v}: ${JSON.stringify(s)} invece di ${[riga, segni, cerchi, pagina]}`); };
      const carta = () => page.evaluate(() => { const c = document.querySelector('.viewer .v-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] < 128; return n; });
      ok(!(await stato()).riga, v + ': il confronto si apre da solo');
      await page.click('.sl-pila [aria-label^="Vedi che cosa"]'); await attendi('Pagina 1 eliminata: 1 pagina tolta', '', 0, '1 / 2');
      // la pagina tolta si vede ancora: sul computer accanto al posto vuoto, sul telefono da sola
      await page.locator('.sl-cambi-nome', { hasText: v === 'desk1440' ? 'Prima · pagina 1' : 'Tolta · era la pagina 1' }).waitFor({ timeout: 5000 });
      await page.locator('.sl-passo[data-n="2"] button').first().click(); await attendi('Numerazione aggiunta: cambiate tutte le 3 pagine', '1,2,3', 1, '1 / 3');
      await page.click('.sl-cambi [aria-label="Pagina cambiata successiva"]'); await attendi('Numerazione aggiunta: cambiate tutte le 3 pagine', '1,2,3', 1, '2 / 3');
      await page.locator('.sl-passo[data-n="1"] button').first().click(); await attendi('Testo: cambiata la pagina 2', '2', 1, '2 / 3'); await page.waitForTimeout(300);
      const due = () => page.evaluate(() => { const r = document.querySelector('.v-scroll').getBoundingClientRect(); return [...document.querySelectorAll('.v-scroll .v-page')].map(x => x.getBoundingClientRect()).map(q => (q.top >= r.top && q.bottom <= r.bottom && q.left >= r.left && q.right <= r.right ? Math.round(q.width) : 'fuori')).join(); });
      const pagine = (await due()).split(',');
      ok(v === 'desk1440' ? pagine.length === 2 && pagine[0] === pagine[1] && +pagine[0] > 300 : pagine.length === 1 && !(await page.locator('.sl-cambi button', { hasText: 'Affiancate' }).isVisible()), `${v}: pagine a schermo ${pagine}`);
      if (v === 'desk1440') {
        // si ingrandiscono e scorrono insieme; stringendo la finestra ne resta una
        await page.click('.v-zoomctl [aria-label="Ingrandisci"]'); await page.waitForTimeout(500);
        const [x, y] = await page.evaluate(() => { document.querySelector('.v-scroll').scrollTop = 60; return [...document.querySelectorAll('.v-scroll .v-page')].map(q => q.getBoundingClientRect()).map(q => `${Math.round(q.width)} ${Math.round(q.top)}`); });
        ok(x === y && +x.split(' ')[0] > +pagine[0], `zoom e scorrimento: ${x} e ${y}`);
        await page.setViewportSize({ width: 600, height: 900 }); await page.waitForFunction(() => document.querySelectorAll('.v-scroll .v-page').length === 1, null, { timeout: 5000 });
        await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForFunction(() => document.querySelectorAll('.v-scroll .v-page').length === 2, null, { timeout: 5000 });
        await page.locator('.sl-cambi .seg button', { hasText: 'Dopo' }).click(); await page.waitForFunction(() => document.querySelectorAll('.v-scroll .v-page').length === 1); await page.click('.v-zoomctl [aria-label^="Adatta"]'); await page.waitForTimeout(600);
      }
      const dopo = await carta(), lato = t => page.locator('.sl-cambi .seg button', { hasText: t }).click();
      await lato('Prima'); await page.waitForTimeout(700); const prima = await carta();
      await lato('Dopo'); await page.waitForTimeout(700);
      ok(prima < dopo && (await carta()) === dopo, `${v}: «Prima» e «Dopo» disegnano ${prima} e ${dopo}`);
      await page.click('.sl-cambi [aria-label="Chiudi il confronto"]'); ok(!(await stato()).riga && !(await stato()).segni, v + ': il confronto resta aperto');
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), v + ': la pagina è più larga dello schermo');
      ok((await page.evaluate(() => file360.Flow.state().n)) === 4, v + ': guardare ha cambiato il documento');
      erroriDi(page);
    }));
  });

  await prova('passaggi vicini: la pagina è già disegnata quando ci si clicca, ed è identica a quella disegnata da capo', async () => {
    const r = await Promise.all(['desk1440', 'iphone13'].map(async v => {
      const { page } = await open(b, v); await carica(page);
      await page.evaluate(async () => { for (const t of ['aggiungi numeri in basso', 'filigrana BOZZA', 'ruota la 1 a destra']) await fai(t); await file360.carica('SpazioLavoro').then(m => m.SpazioLavoro.ridisegna()); });
      let pronte = 0;
      for (const i of [1, 2, 0, 1, 3]) {
        await page.waitForTimeout(1500); // il tempo di prepararli
        const x = await page.evaluate(async i => {
          const V = file360.Viewer.current, d0 = V.doc, aspetta = async f => { for (let k = 0; !f(); k++) { if (k > 3600) throw new Error('la pagina non si disegna'); await new Promise(requestAnimationFrame); } };
          const foto = c => c && { w: c.width, h: c.height, d: c.getContext('2d').getImageData(0, 0, c.width, c.height).data };
          // si conta quante volte il motore disegna la pagina che si guarda prima che sia a schermo
          V.rendered = null; V.task = null; document.querySelectorAll('.sl-passo')[i].querySelector('button').click();
          await aspetta(() => file360.Viewer.current.doc !== d0 && file360.Viewer.current.rendered);
          const W = file360.Viewer.current, pronta = !W.task; await new Promise(r => setTimeout(r, 1200));
          const due = () => [W.canvas, document.querySelector('.v-page[role=img] canvas')].map(foto), a = due();
          W.tele = null; W.rendered = null; await W.render(); await aspetta(() => W.rendered);
          const b = due(), k = a.map((p, j) => { const q = b[j]; if (!p || !q) return p || q ? 1e9 : 0; if (p.w !== q.w || p.h !== q.h) return 1e9; let n = 0; for (let z = 0; z < p.d.length; z++) if (Math.abs(p.d[z] - q.d[z]) > 40) n++; return n; });
          return { pronta, k, riga: document.querySelector('.sl-cambi')?.innerText || '', qui: file360.Flow.pila().indexOf(file360.Flow.current()) };
        }, i);
        ok(!/Non riesco/.test(x.riga), `${v}, passaggio ${i}: ${x.riga}`); ok(x.qui === i && Math.max(...x.k) < 5, `${v}, passaggio ${i}: ${JSON.stringify(x)}`);
        pronte += x.pronta;
      }
      erroriDi(page); ok(pronte >= 4, `${v}: già pronte solo ${pronte} su 5`);
      return `${v} ${pronte}/5`;
    }));
    return `(${r.join(', ')})`;
  });

  await prova('matita su ogni passaggio: azioni rapide, file aggiunti, commenti e impaginazione si riaprono com’erano, e quelli dopo restano', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page);
    const comanda = c => page.evaluate(async c => { const { Comandi } = await file360.carica('Comandi'); await Comandi.esegui(Comandi.capisci(c)); await file360.Flow.current().letta; }, c);
    const cambia = async n => { await page.locator(`.sl-passo[data-n="${n}"] [aria-label^="Cambia «"]`).click(); await page.locator('.sl-pila-nota', { hasText: 'ritocca e applica' }).waitFor({ timeout: 15000 }); await page.waitForTimeout(500); };
    const lascia = async () => { await page.locator('.sl-pila-nota').getByRole('button', { name: 'Lascia com’era' }).click(); await page.waitForSelector('.sl-vedi .v-canvas, .stage .ws'); await page.waitForTimeout(500); };
    const carte = () => page.evaluate(() => [...document.querySelectorAll('.ord-zona .card')].map(c => c.innerText.replace(/\s+/g, ' ').trim().replace(/^\d+ /, '')).join(' / '));
    await page.evaluate(() => file360.Flow.pageAction('rotr', 2)); await comanda('duplica la 1');
    // la conferma è nella riga, non sopra il documento
    await page.locator('.sl-pila-nota .btn', { hasText: 'Stampa' }).waitFor({ timeout: 5000 }); ok(!(await page.locator('#toasts .toast').count()), 'un avviso copre il documento');
    await page.evaluate(async f => { const { inserisci } = await file360.carica('inserisci'); await inserisci([new File([Uint8Array.from(atob(f), c => c.charCodeAt(0))], 'modulo.pdf', { type: 'application/pdf' })], 1); }, require('fs').readFileSync(fx('modulo.pdf')).toString('base64'));
    await comanda('aggiungi numeri in basso'); await page.waitForTimeout(400);
    // un commento, poi due pagine per foglio
    await scegli(page, 'annota'); await page.waitForTimeout(700); await page.locator('.an-modes button', { hasText: 'Nota' }).click();
    const r = await page.locator('.tool .v-overlay').boundingBox(); await page.mouse.click(r.x + 200, r.y + 130); await page.locator('.an-list textarea').last().fill('Da rivedere');
    await page.click('.stage .btn-run'); await page.waitForFunction(() => file360.Flow.pila().length === 6, null, { timeout: 20000 }); ok(!(await page.locator('.modal').count()), 'i commenti aprono una finestra');
    await scegli(page, 'impagina'); await page.waitForTimeout(700); await page.locator('.stage button', { hasText: /^4$/ }).first().click(); await page.waitForTimeout(300); await page.click('.stage .btn-run');
    const tutti = ['Originale', 'Pagina 2 ruotata', 'Pagina 1 duplicata', 'Aggiunto modulo.pdf', 'Numerazione aggiunta', '1 commento aggiunto', 'Impaginato'];
    await pila(page, tutti); await page.waitForSelector('.sl-vedi .v-canvas'); await page.waitForTimeout(600);
    ok((await page.locator('.sl-pila [aria-label^="Cambia «"]').count()) === 6, 'manca la matita: ' + await page.locator('.sl-pila [aria-label^="Cambia «"]').count());
    await cambia(6); ok((await page.locator('.stage .seg .on, .stage [aria-pressed="true"]', { hasText: /^4$/ }).count()) === 1, 'impaginazione non com’era'); await lascia();
    await cambia(3); await page.waitForFunction(() => document.querySelectorAll('.ord-zona .card').length === 5); ok((await carte()) === 'Originale 1 / modulo / Originale 2 / Originale 3 / Originale 4', 'file aggiunto: ' + await carte()); await lascia();
    await cambia(2); await page.waitForFunction(() => document.querySelectorAll('.ord-zona .card').length === 4); ok((await carte()) === 'Originale 1 / Originale 1 / Originale 2 / Originale 3', 'duplicata: ' + await carte()); await lascia();
    // toglie l'impaginazione e cambia i primi: la rotazione passa alla pagina 1, il commento si riscrive; il resto si rifà
    await page.locator('.sl-pila [aria-label="Togli «Impaginato»"]').click(); await pila(page, tutti.slice(0, 6)); await page.waitForTimeout(500);
    await cambia(5); await page.locator('.an-list textarea').first().waitFor(); ok((await page.locator('.an-list textarea').first().inputValue()) === 'Da rivedere', 'commento non com’era');
    await page.locator('.an-list textarea').first().fill('Corretto'); await page.click('.stage .btn-run'); await pila(page, tutti.slice(0, 6)); await page.waitForTimeout(900);
    await cambia(1); await page.waitForSelector('.ord-zona .card'); ok(/^Originale 1 \/ Originale 2 90° \//.test((await carte()).replace(/90° ?/g, '90° ').replace(/^90° /, '')) || /90°/.test(await carte()), 'rotazione: ' + await carte());
    await page.locator('.ord-zona .card').first().getByRole('button', { name: /destra/ }).click(); await page.waitForTimeout(200); await page.click('.stage .btn-run');
    await pila(page, ['Originale', 'Ruotate 2 pagine', ...tutti.slice(2, 6)]);
    const fine = await page.evaluate(async () => { await file360.Flow.current().letta; const d = await file360.pdfDocument({ data: file360.Flow.current().bytes.slice() }).promise, r = []; for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i); r.push(p.rotate + (await p.getAnnotations()).filter(a => a.subtype === 'Text').map(a => a.contentsObj?.str).join()); } return r.join(' | '); });
    ok(fine === '90Corretto | 0 | 90 | 90 | 0', 'risultato: ' + fine);
    erroriDi(page);
  });

  await prova('telefono: barra della selezione su una riga, riga dei passaggi con «Annulla» e «Ripeti», due documenti a linguette', async () => {
    await Promise.all(['iphone13', 'w320'].map(async v => {
      const { page } = await open(b, v);
      await carica(page); await page.click('.sl-apri-menu'); await page.click('.sl-voce[data-id="ordina"]'); await page.waitForSelector('.ord-zona .card');
      await page.locator('.stage input[aria-label="Documento da affiancare"]').setInputFiles(fx('modulo.pdf')); await page.waitForSelector('.pg-due [role="tab"]');
      ok(!(await page.locator('.pg-altro-doc').isVisible()), v + ': i due documenti si vedono insieme');
      await page.locator('.pg-due .card:visible .ord-chk').first().click(); await page.waitForTimeout(200);
      const barra = await page.evaluate(() => { const s = document.querySelector('.ord-selbar').getBoundingClientRect(), l = [...document.querySelectorAll('.ord-selbar > *, .ord-selbar .pg-altro > button')].filter(e => !e.matches('.pg-altro,.grow') && e.getClientRects().length).map(e => e.getBoundingClientRect()).sort((a, b) => a.left - b.left); return { fuori: l.some(r => r.right > s.right + 1 || r.left < s.left - 1), sopra: l.some((r, i) => i && r.left < l[i - 1].right - 1), testo: [...document.querySelectorAll('.ord-selbar > .btn')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).length }; });
      ok(!barra.fuori && !barra.sopra && !barra.testo, `${v}: barra della selezione ${JSON.stringify(barra)}`);
      await page.locator('.ord-selbar').getByRole('button', { name: 'Sposta nell’altro documento' }).click();
      await page.locator('.toast').getByText('Vedi', { exact: true }).click();
      ok((await page.locator('.pg-altro-doc .card:visible').count()) === 2, v + ': linguetta dell’altro documento');
      await page.click('.stage .btn-run'); await page.waitForFunction(() => file360.Flow.state().n === 2, null, { timeout: 20000 });
      await page.waitForSelector('.sl-pila:visible'); await page.waitForTimeout(600);
      const tasti = await page.evaluate(() => { const r = document.querySelector('.sl-pila').getBoundingClientRect(), s = document.querySelector('.stage').getBoundingClientRect(); return { sopra: r.bottom <= s.top + 1, piccoli: [...document.querySelectorAll('.sl-pila button')].map(e => e.getBoundingClientRect()).filter(q => q.width && (q.height < 36 || q.width < 36)).length }; });
      ok(tasti.sopra && !tasti.piccoli, `${v}: riga dei passaggi ${JSON.stringify(tasti)}`);
      await page.click('.sl-pila [aria-label="Annulla"]'); await page.waitForFunction(() => file360.Flow.state().cur === 0); await page.waitForTimeout(600);
      await page.click('.sl-pila [aria-label="Ripeti"]'); await page.waitForFunction(() => file360.Flow.state().cur === 1); await page.waitForTimeout(600);
      ok(await page.locator('.sl-pila [aria-label="Annulla"]').isVisible(), v + ': «Annulla» non si vede');
      await page.click('.db-more');
      await page.locator('.modal .pm-a', { hasText: 'Passaggi del documento' }).click();
      await page.locator('.ver-list [aria-label="Togli questo passaggio"]').click();
      await page.waitForFunction(() => window.pila().length === 1, null, { timeout: 10000 });
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), v + ': la pagina è più larga dello schermo');
      erroriDi(page);
    }));
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\npassaggi e documenti affiancati: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
