// Comportamenti dell'interfaccia: verificano ciò che la persona vede e può fare, non la forma del codice.
const { quando, diventa, chromium, open, openTool, idle, fx, finche } = require('../lib');
const T = []; const test = (name, fn) => T.push([name, fn]);
const ok = (c, msg) => { if (!c) throw new Error(msg); };
const runTo = async (page, sel = '.scrim:not(.busy) .modal.res') => { await page.locator('.tool .btn-run').last().click(); await page.waitForSelector(sel, { timeout: 60000 }); await page.waitForTimeout(300); };

test('home: al primo accesso il riquadro del file e il suo pulsante sono nel primo schermo (telefono piccolo)', async b => {
  const { page } = await open(b, 'iphoneSE');
  const r = await page.evaluate(() => { const bt = document.querySelector('.orb-hero .orb-pick').getBoundingClientRect(); return { bottom: bt.bottom, vh: innerHeight, h1: !!document.querySelector('.hero h1') }; });
  ok(r.h1 && r.bottom <= r.vh, `il pulsante «Scegli il file» finisce a ${Math.round(r.bottom)} px su ${r.vh}`);
});
test('home: tutta la sfera centrale sceglie il file, pulsante compreso (computer e telefono)', async b => {
  // si osserva la richiesta della finestra dei file (il selettore cliccato con il gesto della persona ancora valido):
  // l'evento «filechooser» del browser senza schermo è incerto anche sul pulsante, quindi non fa da prova
  const spia = page => page.evaluate(() => { window.__scelte = []; if (window.__spia) return; window.__spia = 1; const orig = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { if (this.type === 'file' && this.isConnected) window.__scelte.push(navigator.userActivation.isActive); return orig.call(this); }; });
  const apre = async (page, x, y) => { await spia(page); await page.mouse.click(x, y); await page.waitForTimeout(200); return page.evaluate(() => window.__scelte.length === 1 && window.__scelte[0]); };
  for (const dev of ['desk1440', 'desk1280', 'iphone13', 'iphoneSE']) {
    const { page } = await open(b, dev);
    const k = await page.locator('.orb-pick').boundingBox();
    ok(await apre(page, k.x + k.width / 2, k.y + k.height / 2), dev + ': il pulsante bianco non chiede la scelta del file');
    // a orbita ferma: ogni punto della sfera è della sfera (gli anelli disegnati non rubano più i clic) e chiede il file
    await page.evaluate(() => { document.documentElement.dataset.anim = 'off'; }); await page.waitForTimeout(300);
    const g = await page.evaluate(() => { const d = document.querySelector('.orb-disc-in'), q = d.getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2, R = q.width / 2 * .9;
      let n = 0, buoni = 0; for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const x = cx + R * i / 8, y = cy + R * j / 8; if ((x - cx) ** 2 + (y - cy) ** 2 > R * R) continue; n++; if (d.contains(document.elementFromPoint(x, y))) buoni++; }
      const libero = ([x, y]) => !document.elementFromPoint(x, y)?.closest('button,a,label');   // i pulsanti della sfera fanno la loro parte («Fotografa» apre la fotocamera)
      return { n, buoni, punti: [[cx, cy - R * .7], [cx - R * .5, cy - R * .5], [cx + R * .5, cy - R * .5], [cx - R * .6, cy], [cx + R * .6, cy], [cx + R * .5, cy + R * .55], [cx - R * .5, cy + R * .55], [cx, cy + R * .85]].filter(libero) }; });
    ok(g.punti.length >= 3, dev + ': troppo pochi punti liberi sulla sfera (' + g.punti.length + ')');
    ok(g.buoni === g.n, `${dev}: solo ${g.buoni} punti su ${g.n} della sfera ricevono il clic`);
    for (const [x, y] of g.punti) ok(await apre(page, x, y), `${dev}: il clic sulla sfera in (${Math.round(x)}, ${Math.round(y)}) non chiede la scelta del file`);
  }
});
test('home: niente più «Il tuo telefono nello studio»; «Passa i file» porta solo alla chat dello studio', async b => {
  const { page } = await open(b, 'desk1440');
  await page.waitForSelector('.orb-net');
  const r = await page.evaluate(() => ({ t: document.querySelector('#main').innerText, schede: [...document.querySelectorAll('.orb-net-c')].map(a => a.getAttribute('href')) }));
  ok(!/telefono nello studio|Aggiungi il telefono|TELEFONO ↔ COMPUTER/i.test(r.t), 'la home parla ancora del telefono collegato a parte');
  ok(r.schede.length === 1 && /#rete$/.test(r.schede[0]), 'schede: ' + JSON.stringify(r.schede));
  const c = await page.locator('.orb-net-c').boundingBox(), l = await page.locator('.orb-net-l').boundingBox();
  ok(c.width > l.width - 2, 'la scheda rimasta non occupa tutta la riga');
});
test('documento aperto: «Cosa ho notato» resta dopo ogni strumento, e la ricerca trova il servizio per quel documento', async b => {
  const { page } = await open(b, 'desk1440');
  // il PDF si apre nello spazio di lavoro; dalla home con il documento aperto si sceglie lo strumento, si applica (nello
  // spazio di lavoro nessuna finestra: nuova versione) e tornando alla home «Cosa ho notato» c'è ancora
  const home = async () => { await page.evaluate(() => { location.hash = ''; }); await page.waitForSelector('.wb-doc', { timeout: 10000 }); await page.waitForSelector('.wb-ins-row', { timeout: 15000 }).catch(() => {}); };
  await page.locator('.orb-input').setInputFiles(fx('contratto.pdf')); await page.waitForSelector('.tool[data-spazio].sl-vedi', { timeout: 20000 });
  await home(); await page.waitForSelector('.orb-open .wb-ins-row', { timeout: 20000 });
  for (const [k, id] of ['numeri', 'pdfa'].entries()) {
    await page.locator(`.wb-f[data-id="${id}"]`).click(); await page.waitForSelector('.tool .btn-run', { timeout: 15000 }); await page.waitForTimeout(800);
    await page.locator('.tool .btn-run').last().click(); await page.waitForFunction(n => file360.Flow.state().n === n, k + 2, { timeout: 60000 }); await page.waitForTimeout(800);
    ok(!(await page.locator('.modal.res').count()), `«${id}» ha aperto la finestra del risultato nello spazio di lavoro`);
    await home();
    if (id === 'numeri') { await page.locator('.wb-f[data-id="ruota"]').click(); await page.waitForSelector('.tool', { timeout: 15000 }); await page.waitForTimeout(800); await home(); ok(await page.locator('.wb-ins-row').count() > 0, 'tornando da Ruota il riquadro «Cosa ho notato» è vuoto'); }
    ok(await page.locator('.wb-ins-row').count() > 0, `dopo «${id}» il riquadro «Cosa ho notato» è vuoto`);
  }
  await page.fill('.wb-f-q', 'ridurre il peso'); await page.waitForTimeout(200);
  ok(await page.locator('.wb-f-l .wb-f').first().getAttribute('data-id') === 'comprimi', 'la ricerca non porta a Comprimi');
  await page.fill('.wb-f-q', 'fattura xml'); await page.waitForTimeout(200);
  ok(await page.locator('.wb-f-x[data-id="fatture"]').count() === 1, 'i servizi per altri file non compaiono a parte');
  await page.press('.wb-f-q', 'Escape'); ok(!(await page.locator('.wb-f-tabs').isHidden()) && await page.locator('.wb-f').count() > 30, 'Esc non torna all’elenco completo');
});
test('fine strumento: «Continua con questo file» con cosa noto, i passi e tutte le funzioni; «Torna al documento»', async b => {
  for (const dev of ['desk1280', 'iphone13']) {
    const { page } = await open(b, dev);
    // dalla pagina dello strumento (dalla home il PDF va nello spazio di lavoro, dove non c'è finestra: spazio.test.js)
    const tutte = await page.evaluate(() => file360.Flow.compatibili([{ name: 'scansione.pdf', type: 'application/pdf' }]).length);
    await openTool(page, 'comprimi', ['scansione.pdf']); await page.waitForSelector('.tool .btn-run', { timeout: 15000 }); await page.waitForTimeout(800);
    await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.modal.res .cf', { timeout: 60000 });
    ok(!(await page.getByText('Continua a lavorare').count()), 'c’è ancora «Continua a lavorare»');
    ok(await page.locator('.res-done', { hasText: 'Resta in' }).count() === 1, 'manca «Resta in …»');
    await page.waitForSelector('.cf-row', { timeout: 15000 }).catch(() => {});
    ok(await page.locator('.cf-row').count() > 0, dev + ': nessun suggerimento sulla nuova versione');
    const n = +(await page.locator('.cf-all').innerText()).match(/\d+/)[0];
    ok(n === tutte - 1, `${dev}: «Tutte le funzioni» ne conta ${n}, il documento ne ha ${tutte} (meno quella appena usata)`);
    // il pulsante in fondo resta tutto dentro la finestra anche sul telefono
    const fuori = await page.evaluate(() => { const m = document.querySelector('.modal.res').getBoundingClientRect(); return [...document.querySelectorAll('.res-foot .btn')].some(x => { const r = x.getBoundingClientRect(); return r.right > m.right + 1 || r.left < m.left - 1; }); });
    ok(!fuori, dev + ': un pulsante della finestra esce dal bordo');
    await page.locator('.res-doc').click(); await page.waitForSelector('.wb-doc', { timeout: 10000 });
    ok(await page.locator('.wb-doc h2').innerText() === 'scansione.pdf' && /versione 2/.test(await page.locator('.wb-docinfo').textContent()), dev + ': non torna al documento aggiornato');
  }
});
test('modifica come Word: copia formato (anche doppio clic), stili, scorciatoie e Tab tra le celle di una tabella', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1200);
  const stile = re => page.evaluate(r => { const e = [...document.querySelectorAll('.v-overlay .it')].find(x => new RegExp(r).test(x.textContent)); if (!e) return null; const sp = e.querySelector('[data-p]') || e, cs = getComputedStyle(sp); return { w: cs.fontWeight, i: cs.fontStyle, sz: parseFloat(cs.fontSize), c: cs.color, al: getComputedStyle(e).textAlign, t: e.textContent }; }, re);
  const ov = await page.locator('.v-overlay').boundingBox();
  const nuova = async (y, t) => { await page.locator('.rbtab', { hasText: 'Inserisci' }).click(); await page.keyboard.press('t'); await page.mouse.click(ov.x + 140, ov.y + y); await page.waitForTimeout(150); await page.keyboard.type(t); await page.keyboard.press('Escape'); await page.waitForTimeout(200); };
  await nuova(70, 'Origine'); await nuova(150, 'Destinazione'); await nuova(230, 'Terza');
  // l'origine: grassetta, più grande, centrata (scorciatoie Ctrl+B, Ctrl+], Ctrl+E)
  await page.locator('.v-overlay .it', { hasText: 'Origine' }).dblclick(); await page.waitForTimeout(200);
  await page.keyboard.press('Control+a'); await page.keyboard.press('Control+b'); for (let i = 0; i < 3; i++) await page.keyboard.press('Control+BracketRight'); await page.keyboard.press('Control+e'); await page.waitForTimeout(150);
  const o = await stile('Origine'), d0 = await stile('Destinazione');
  ok(o.w === '700' && o.sz > d0.sz * 1.2 && o.al === 'center', 'scorciatoie: ' + JSON.stringify(o));
  // copia formato: un clic → si dà al prossimo testo cliccato, poi si spegne
  await page.locator('.rbtab', { hasText: 'Testo' }).click(); await page.locator('.rb[aria-label^="Copia formato"]').click();
  ok(await page.locator('.rb[aria-label^="Copia formato"].on').count() === 1, 'il pennello non si accende');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.locator('.v-overlay .it', { hasText: 'Destinazione' }).click(); ok(await diventa(async () => await page.locator('.rb[aria-label^="Copia formato"].on').count() === 0), 'il pennello resta acceso dopo un uso');
  const d1 = await stile('Destinazione'); ok(d1.w === '700' && Math.abs(d1.sz - o.sz) < 0.6 && d1.al === 'center', 'copia formato non applicato: ' + JSON.stringify(d1));
  // Ctrl+Maiusc+C / Ctrl+Maiusc+V
  await page.keyboard.press('Escape'); await page.locator('.v-overlay .it', { hasText: 'Origine' }).click(); await page.waitForTimeout(150); await page.keyboard.press('Control+Shift+KeyC');
  await page.keyboard.press('Escape'); await page.locator('.v-overlay .it', { hasText: 'Terza' }).click(); await page.waitForTimeout(150); await page.keyboard.press('Control+Shift+KeyV'); await page.waitForTimeout(200);
  const t1 = await stile('Terza'); ok(t1.w === '700' && Math.abs(t1.sz - o.sz) < 0.6, 'Ctrl+Maiusc+V: ' + JSON.stringify(t1));
  // stili: Normale (Ctrl+Maiusc+N) e il menu Stili; Maiusc+F3 cambia maiuscole/minuscole
  await page.keyboard.press('Control+Shift+KeyN'); await page.waitForTimeout(150); const t2 = await stile('Terza'); ok(t2.w === '400' && t2.sz < t1.sz, 'stile Normale: ' + JSON.stringify(t2));
  await page.locator('.rb.stili').click(); await page.locator('.rstili button', { hasText: 'Citazione' }).click(); await page.waitForTimeout(150);
  ok((await stile('Terza')).i === 'italic', 'stile Citazione non applicato');
  await page.keyboard.press('Shift+F3'); await page.waitForTimeout(150); ok((await stile('TERZA'))?.t === 'TERZA', 'Maiusc+F3 non passa a MAIUSCOLO');
  // Tab tra le celle di un modulo con tabella
  const { page: p2 } = await open(b, 'desk1440'); await openTool(p2, 'modifica', ['modulo-nativo.pdf']); await p2.waitForSelector('.v-overlay .ln-cell', { timeout: 20000 }); await p2.waitForTimeout(800);
  await p2.locator('.v-overlay .ln-cell').first().click(); await p2.waitForTimeout(400);
  const prima = await p2.evaluate(() => document.activeElement?.isContentEditable ? document.activeElement.textContent : null);
  await p2.keyboard.press('Tab'); await p2.waitForTimeout(400);
  const dopo = await p2.evaluate(() => document.activeElement?.isContentEditable ? document.activeElement.textContent : null);
  ok(prima != null && dopo != null && prima !== dopo, `Tab non passa alla cella dopo («${prima}» → «${dopo}»)`);
  await p2.keyboard.press('Shift+Tab'); await p2.waitForTimeout(400);
  ok(await p2.evaluate(() => document.activeElement?.textContent) === prima, 'Maiusc+Tab non torna alla cella prima');
});
test('modifica › tabelle del PDF: barra della tabella, righe e colonne in più e in meno, eliminazione; il testo tolto sparisce davvero dal PDF', async b => {
  const salva = async page => { await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
    return page.evaluate(async a => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' ').replace(/\s+/g, ' '); }, [...require('fs').readFileSync(await dl.path())]); };
  const apri = async () => { const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['../bench/tabelle/intestazione-unita.pdf']); await page.waitForSelector('.v-overlay .ln-cell', { timeout: 20000 }); await page.waitForTimeout(600); await page.locator('.v-overlay .ln-cell').nth(6).click(); await page.waitForSelector('.tb-bar'); return page; };
  // righe e colonne: la cella cliccata è «Consulenza fiscale» (prima colonna)
  let page = await apri();
  ok(await page.locator('.tb-bar .tb-b').count() === 7, 'la barra della tabella non ha i 7 comandi');
  await page.locator('.tb-b[aria-label="Riga sotto"]').click(); await page.waitForTimeout(300);
  ok(await page.locator('.tb-bar').count() === 1, 'dopo un comando la barra sparisce');
  await page.locator('.tb-b[aria-label="Togli la colonna"]').click(); await page.waitForTimeout(300);
  let txt = await salva(page);
  ok(!/Consulenza fiscale|Tenuta contabilit|Entrate/.test(txt), 'il testo della colonna tolta resta nel PDF: ' + txt.slice(0, 160));
  ok(/Revisione conti/.test(txt) && /Ricavi 2026/.test(txt) && /495,13/.test(txt), 'testo delle altre colonne perso: ' + txt.slice(0, 200));
  // eliminare tutta la tabella
  page = await apri();
  await page.locator('.tb-b[aria-label="Elimina la tabella"]').click(); await page.waitForTimeout(300);
  ok(await page.locator('.tb-bar').count() === 0 && await page.locator('.v-overlay .it-grid').count() === 0, 'la tabella non è sparita');
  txt = await salva(page);
  ok(!/Revisione conti|Ricavi 2026|495,13|Pratica SUAP/.test(txt), 'il testo della tabella eliminata resta nel PDF: ' + txt.slice(0, 160));
});
test('Modifica › Da un altro file: una parte di un PDF come testo vero, un’immagine come immagine, una scansione letta con l’OCR; l’immagine si ritaglia e torna intera; tutto nel PDF salvato', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1200);
  await page.locator('.rbtab', { hasText: 'Inserisci' }).click();
  ok(await page.locator('.rb[aria-label^="Da un altro file"]').isVisible(), 'manca «Da un altro file» in Inserisci');
  const apriDa = async f => { await page.locator('.tool input.md-dafile').setInputFiles(fx(f)); await page.waitForSelector('.df-modal .df-tela', { timeout: 60000 }); await page.waitForTimeout(400); };
  const trascina = async (fx0, fy0, fx1, fy1) => { const r = await page.locator('.df-modal .df-tela').boundingBox(); await page.mouse.move(r.x + r.width * fx0, r.y + r.height * fy0); await page.mouse.down(); await page.mouse.move(r.x + r.width * (fx0 + fx1) / 2, r.y + r.height * (fy0 + fy1) / 2, { steps: 4 }); await page.mouse.move(r.x + r.width * fx1, r.y + r.height * fy1, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300); };
  // 1. testo vero da un altro PDF: la riga del titolo, correggibile prima di inserirla
  await apriDa('appunti-2.pdf');
  ok(await page.locator('.df-modal .btn.primary', { hasText: 'Inserisci' }).isDisabled(), '«Inserisci» attivo senza una parte scelta');
  await page.locator('.df-modal .df-come [data-v="txt"]').click();
  await trascina(0.02, 0.02, 0.98, 0.115);
  await page.waitForFunction(() => /fornitura n\. 145\/2026/.test(document.querySelector('.df-modal .df-testo')?.value || ''), null, { timeout: 30000 });
  const letto = await page.locator('.df-modal .df-testo').inputValue();
  ok(!/Il presente contratto disciplina/.test(letto), 'preso anche il testo fuori dal riquadro: ' + letto.slice(0, 120));
  await page.locator('.df-modal .btn.primary', { hasText: 'Inserisci' }).click(); await page.waitForTimeout(500);
  ok(await page.locator('.df-modal').count() === 0, 'la finestra non si chiude');
  ok(await page.evaluate(() => [...document.querySelectorAll('.v-overlay .it-text')].some(e => /fornitura n\. 145\/2026/.test(e.innerText))), 'il testo non è sulla pagina');
  // 2. un'immagine intera come immagine, poi ritagliata a metà e di nuovo intera
  const nImg = await page.locator('.v-overlay .it-img').count();
  await apriDa('timbro.png'); await page.locator('.df-modal .df-come [data-v="img"]').click(); await page.locator('.df-modal .btn', { hasText: 'Tutta la pagina' }).click();
  await page.locator('.df-modal .btn.primary', { hasText: 'Inserisci' }).click();
  await page.waitForFunction(n => document.querySelectorAll('.v-overlay .it-img').length === n + 1, nImg, { timeout: 15000 }); await page.waitForTimeout(400);
  const larga = async () => (await page.locator('.v-overlay .it-img').last().boundingBox()).width;
  const w0 = await larga();
  await page.locator('.ed-crop').click(); await page.waitForSelector('.df-modal .df-tela'); await page.waitForTimeout(300);
  await trascina(0.02, 0.02, 0.5, 0.5);
  await page.locator('.df-modal .btn.primary', { hasText: 'Ritaglia' }).click(); const w1 = await quando(() => larga(), w1 => Math.abs(w1 / w0 - 0.48) < 0.06);
  ok(Math.abs(w1 / w0 - 0.48) < 0.06, `ritaglio: larga ${Math.round(w1)} su ${Math.round(w0)}`);
  await page.locator('.ed-uncrop').click(); ok(await diventa(async () => Math.abs((await larga()) - w0) < 2), '«Immagine intera» non la riporta com’era');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  ok(Math.abs((await larga()) / w0 - 0.48) < 0.06, 'Ctrl+Z non torna al ritaglio');
  // 3. una scansione: il testo letto con l'OCR
  await apriDa('scansione.pdf'); await page.locator('.df-modal .df-come [data-v="txt"]').click();
  await trascina(0.05, 0.05, 0.95, 0.5);
  await page.waitForFunction(() => (document.querySelector('.df-modal .df-testo')?.value || '').split(/\s+/).filter(w => /\w{3,}/.test(w)).length >= 5, null, { timeout: 90000 });
  await page.locator('.df-modal .btn', { hasText: 'Annulla' }).click(); await page.waitForTimeout(300);
  // 4. il PDF salvato: il testo è vero (si cerca) e l'immagine c'è
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const bytes = require('fs').readFileSync(await dl.path());
  const testo = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' ').replace(/\s+/g, ' '); }, [...bytes]);
  ok(/fornitura n\. ?145\/2026/.test(testo), 'il testo preso non è nel PDF salvato');
  const { PDFDocument, PDFName } = require('pdf-lib'); const d = await PDFDocument.load(bytes);
  const xo = d.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'));
  ok(xo && xo.keys().length >= 1, 'l’immagine non è nel PDF salvato');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › Ritaglia pagina: riquadro con maniglie, annulla, margini in mm, uguale su tutte; nel PDF salvato la pagina è il riquadro e il testo fuori è eliminato davvero', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1200);
  await page.locator('.rb[data-mode="crop"]').click();
  ok(await page.locator('.v-overlay').getAttribute('data-tool') === 'crop', 'la modalità Ritaglia non si attiva');
  const ov = await page.locator('.v-overlay').boundingBox();
  const trascina = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(250); };
  await trascina(ov.x + ov.width * 0.03, ov.y + ov.height * 0.08, ov.x + ov.width * 0.97, ov.y + ov.height * 0.42);
  ok(await page.locator('.crop-box.on').count() === 1 && await page.locator('.crop-velo').count() === 4, 'riquadro o velo mancanti');
  ok(await page.locator('.crop-box .crop-h').count() === 8, 'mancano le 8 maniglie');
  ok(/\d+ × \d+ mm/.test(await page.locator('.crop-mis').innerText()), 'misura del riquadro assente');
  const box = () => page.locator('.crop-box').boundingBox();
  const b1 = await box();
  // maniglia in basso a destra: il riquadro si stringe; Ctrl+Z lo riporta com'era
  const se = await page.locator('.crop-se').boundingBox();
  await trascina(se.x + se.width / 2, se.y + se.height / 2, se.x - 60, se.y - 40);
  const b2 = await box(); ok(b2.width < b1.width - 40 && b2.height < b1.height - 25, 'la maniglia non ridimensiona');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  const b3 = await box(); ok(Math.abs(b3.width - b1.width) < 2 && Math.abs(b3.height - b1.height) < 2, 'Ctrl+Z non riporta il riquadro com’era');
  // margine «Sopra» in millimetri
  const sopra = page.locator('.crop-m input').first();
  await sopra.fill('20'); await sopra.press('Enter'); await page.waitForTimeout(250);
  ok(await page.locator('.crop-m input').first().inputValue() === '20', 'il margine scritto non resta');
  // uguale su tutte le pagine
  await page.locator('.crop-az .btn', { hasText: 'Uguale su tutte le pagine' }).click(); await page.waitForTimeout(400);
  const N = await page.evaluate(() => document.querySelectorAll('.v-th').length);
  ok(N > 1 && new RegExp(`${N} pagine ritagliate`).test(await page.locator('.side').innerText()), 'il ritaglio non è su tutte le pagine: ' + N);
  // dove sta il riquadro, in punti della pagina
  const R = await page.evaluate(() => { const o = document.querySelector('.v-overlay'), c = document.querySelector('.crop-box'), k = o.getBoundingClientRect(), r = c.getBoundingClientRect(); return { fx0: (r.left - k.left) / k.width, fy0: (r.top - k.top) / k.height, fx1: (r.right - k.left) / k.width, fy1: (r.bottom - k.top) / k.height }; });
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  ok(/pagine ritagliate: fuori dal riquadro eliminati dal file \d+ caratteri/.test(await page.locator('.modal.res').innerText()), 'nota del risultato: ' + (await page.locator('.modal.res').innerText()).slice(0, 300));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const fs = require('fs'), dati = [...fs.readFileSync(await dl.path())], orig = [...fs.readFileSync(fx('contratto.pdf'))];
  const v = await page.evaluate(async ([a, o, R]) => {
    const prima = await file360.pdfDocument({ data: new Uint8Array(o) }).promise, dopo = await file360.pdfDocument({ data: new Uint8Array(a) }).promise;
    const p0 = await prima.getPage(1), vp = p0.getViewport({ scale: 1 }), p1 = await dopo.getPage(1), v1 = p1.getViewport({ scale: 1 });
    const x0 = R.fx0 * vp.width, x1 = R.fx1 * vp.width, y0 = R.fy0 * vp.height, y1 = R.fy1 * vp.height;
    const dentro = [], fuori = [];
    for (const it of (await p0.getTextContent()).items) {
      const s = it.str.trim(); if (s.length < 6) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]), w = it.width, hh = it.height;
      if (x >= x0 + 1 && x + w <= x1 - 1 && y - hh >= y0 + 1 && y <= y1 - 1) dentro.push(s);
      else if (y < y0 - 2 || y - hh > y1 + 2) fuori.push(s);
    }
    const testo = (await p1.getTextContent()).items.map(i => i.str).join(' ');
    // il contratto di prova ripete alcune frasi: contano solo quelle che sulla pagina compaiono una volta
    const tutte = (await p0.getTextContent()).items.map(i => i.str.trim()), una = s => tutte.filter(x => x.includes(s) || s.includes(x) && x.length >= 6).length === 1;
    return { w: v1.width, h: v1.height, attesa: { w: x1 - x0, h: y1 - y0 }, dentro, fuori: fuori.filter(una), testo, n: dopo.numPages, w2: (await dopo.getPage(2)).getViewport({ scale: 1 }).width };
  }, [dati, orig, R]);
  ok(Math.abs(v.w - v.attesa.w) < 2 && Math.abs(v.h - v.attesa.h) < 2, `la pagina salvata non è il riquadro: ${v.w}×${v.h} invece di ${v.attesa.w.toFixed(1)}×${v.attesa.h.toFixed(1)}`);
  ok(v.dentro.length >= 3, 'troppo poco testo dentro il riquadro per la prova: ' + JSON.stringify({ d: v.dentro.length, f: v.fuori.length, R, a: v.attesa }));
  ok(v.dentro.every(s => v.testo.includes(s)), 'testo dentro il riquadro perso: ' + v.dentro.filter(s => !v.testo.includes(s)).slice(0, 3).join(' | '));
  ok(v.fuori.length >= 3 && v.fuori.every(s => !v.testo.includes(s)), 'testo fuori dal riquadro ancora nel file: ' + v.fuori.filter(s => v.testo.includes(s)).slice(0, 3).join(' | '));
  ok(Math.abs(v.w2 - v.w) < 2, 'la seconda pagina non ha lo stesso ritaglio');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('home: i compiti di tutti i giorni aprono lo strumento giusto con un tocco', async b => {
  const { page } = await open(b, 'desk1280');
  ok(await page.locator('.intent').count() >= 10, 'meno di 10 compiti');
  await page.locator('.intent[data-id="comprimi"]').click(); await page.waitForSelector('.tool .dropzone');
  ok(await page.evaluate(() => location.hash) === '#comprimi', 'non ha aperto Comprimi');
  await page.goBack(); await page.waitForSelector('.intent.guide');
  await page.locator('.intent.guide').click(); await page.waitForSelector('.tool');
  ok(await page.evaluate(() => location.hash) === '#assistente', '«guidami» non apre Prepara il file');
});
test('home: la stellina mette lo strumento tra i preferiti, che compaiono sopra il riquadro e nel menu', async b => {
  const { page } = await open(b, 'desk1280');
  ok(await page.locator('.home-favs').count() === 0, 'sezione preferiti visibile senza preferiti');
  await page.locator('.orb-cat', { hasText: 'Pagine' }).click();
  // senza «force» il clic aspetta che la scheda abbia finito di entrare: prima, a macchina carica, cadeva accanto
  await page.locator('.tl-w[data-id="unisci"]').hover();
  await page.locator('.tl-w[data-id="unisci"] .fav-star').click();
  ok(await diventa(async () => await page.locator('.home-favs .hf-t[data-id="unisci"]').count() === 1, 10000), 'il preferito non compare sopra il riquadro');
  ok(await page.locator('.home-favs').count() === 1, 'sezione dei preferiti doppia');
  await page.reload(); await page.waitForSelector('.intent');
  ok(await page.locator('.home.back').count() === 1, 'la home non riconosce chi torna');
  ok(await page.locator('.home-favs .hf-t[data-id="unisci"]').count() === 1, 'dopo la riapertura il preferito non c’è');
  await page.click('#menu-btn'); await page.waitForSelector('.drawer.open');
  ok(await page.locator('.drawer .dr-fav', { hasText: 'Unisci' }).count() === 1, 'il preferito non è nel menu');
});
test('risultato: finestra vera (ruolo, titolo, fuoco dentro, Tab non esce, Esc chiude, il fuoco torna)', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'ruota', ['contratto.pdf']); await idle(page); await page.waitForSelector('.tool .ws');
  await page.locator('.tool button', { hasText: /destra/i }).first().click().catch(() => {});
  const run = page.locator('.tool .btn-run').last(); await run.focus(); await page.keyboard.press('Enter');
  await page.waitForSelector('.scrim:not(.busy) .modal.res'); await page.waitForTimeout(300);
  const a = await page.evaluate(() => { const m = document.querySelector('.modal.res'); return { role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), named: !!document.getElementById(m.getAttribute('aria-labelledby'))?.textContent, inside: m.contains(document.activeElement), onMain: document.activeElement.classList.contains('res-main') }; });
  ok(a.role === 'dialog' && a.modal === 'true' && a.named, 'ruolo/etichetta mancanti'); ok(a.inside && a.onMain, 'il fuoco non è sul pulsante principale');
  for (let i = 0; i < 30; i++) { await page.keyboard.press('Tab'); ok(await page.evaluate(() => document.querySelector('.modal.res').contains(document.activeElement)), 'Tab è uscito dalla finestra'); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok(await page.locator('.modal.res').count() === 0, 'Esc non chiude');
});
test('risultato: «Stampa» manda il file prodotto alla stampante senza scaricarlo (anche Ctrl+P, anche per pagine come immagini)', async b => {
  const { page } = await open(b, 'desk1280');
  const scaricati = []; page.on('download', d => { const n = d.suggestedFilename(); if (!/^[0-9a-f-]{36}(\.pdf)?$/i.test(n)) scaricati.push(n); });
  await openTool(page, 'ruota', ['contratto.pdf']); await idle(page); await page.waitForSelector('.tool .ws');
  await page.locator('.tool button', { hasText: /destra/i }).first().click().catch(() => {});
  await runTo(page);
  const bt = page.locator('.modal.res .res-more .res-print, .modal.res .res-print').first();
  ok(await bt.isVisible() && /Stampa/.test(await bt.innerText()), 'manca «Stampa» nel risultato');
  // sul computer il PDF va al visore del browser così com'è (stampa vettoriale)
  await bt.click(); await page.waitForSelector('.av-print-fr', { state: 'attached', timeout: 10000 });
  ok(/^blob:/.test(await page.getAttribute('.av-print-fr', 'src')), 'la stampa non usa il file del dispositivo');
  // pagine come immagini (telefono o browser senza visore PDF): una per foglio, poi tutto torna com'era
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.__f360StampaImmagini = true; window.print = () => { window.__fogli = document.querySelectorAll('body.av-stampando .av-stampa img').length; setTimeout(() => dispatchEvent(new Event('afterprint')), 50); }; });
  await page.locator('.modal.res .res-main').focus(); await page.keyboard.press('Control+p');
  await page.waitForFunction(() => window.__fogli !== undefined, null, { timeout: 30000 });
  const aperta = await page.locator('.modal.res').count();
  const fogli = await page.evaluate(() => window.__fogli);
  const { PDFDocument } = require('pdf-lib'); const nPag = (await PDFDocument.load(require('fs').readFileSync(fx('contratto.pdf')))).getPageCount();
  ok(fogli === nPag, `fogli stampati ${fogli} su ${nPag} pagine`);
  await page.waitForTimeout(300);
  ok(await page.locator('.av-stampa').count() === 0 && !(await page.evaluate(() => document.body.classList.contains('av-stampando'))), 'dopo la stampa la pagina non torna com’era');
  ok(aperta === 1, 'la finestra del risultato si è chiusa');
  ok(scaricati.length === 0, 'la stampa ha scaricato il file: ' + scaricati.join(', '));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('risultato: un solo pulsante principale, il risparmio di peso in grande, «cosa fare dopo» con pochi passi', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'comprimi', ['pesante.pdf']); await idle(page, 60000); await page.waitForSelector('.tool .ws'); await page.waitForTimeout(500);
  await runTo(page); await page.waitForTimeout(900);
  // la miniatura si disegna dopo la finestra del risultato: con le altre prove in corso arrivava oltre i 900 ms
  await page.waitForSelector('.modal.res .res-thumb canvas', { state: 'attached', timeout: 15000 }).catch(() => { });
  const r = await page.evaluate(() => { const m = document.querySelector('.modal.res'); return { primary: m.querySelectorAll('.btn.primary').length, stat: m.querySelector('.res-stat b')?.textContent, thumb: !!m.querySelector('.res-thumb canvas'), chips: m.querySelectorAll('.res-next .chip').length, dupNote: !!m.querySelector('.res-note') }; });
  ok(r.primary === 1, `pulsanti principali: ${r.primary}`); ok(/^−\d+%$/.test(r.stat || ''), 'manca il risparmio in percentuale: ' + r.stat); ok(r.thumb, 'manca la miniatura della prima pagina');
  ok(r.chips > 0 && r.chips <= 8, `passi successivi: ${r.chips}`); ok(!r.dupNote, 'il risparmio è scritto due volte');
});
test('risultato da un file firmato: i passi successivi non sono l’elenco di tutti gli strumenti', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'firme', ['delibera.pdf.p7m']); await idle(page); await page.waitForSelector('.tool .ws'); await page.waitForTimeout(400);
  await runTo(page);
  const n = await page.locator('.modal.res .res-next .chip').count(); ok(n >= 2 && n <= 6, `passi proposti: ${n}`);
});
test('errori: un file rotto non resta «documento aperto»; il messaggio resta nel riquadro, una volta sola, con le azioni', async b => {
  const { page } = await open(b, 'desk1280');
  for (const tool of ['comprimi', 'unisci']) {
    await openTool(page, tool, ['rotto.pdf']); await page.waitForSelector('.dropzone .dz-err', { timeout: 15000 }); await page.waitForTimeout(800);
    ok(await page.locator('.docbar').count() === 0, `${tool}: il file rotto è rimasto come documento aperto`);
    ok(await page.locator('.dz-err .btn').count() >= 1, `${tool}: mancano le azioni`); ok(await page.locator('.toast.error').count() === 0, `${tool}: messaggio ripetuto anche in un avviso`);
    await page.waitForTimeout(13000 * (tool === 'comprimi')); ok(await page.locator('.dz-err').count() === 1, `${tool}: il messaggio è sparito`);
  }
});
test('tastiera: ? mostra le scorciatoie, G H torna a casa, Ctrl+Invio esegue, Ctrl+Z annulla l’ultima versione', async b => {
  const { page } = await open(b, 'desk1280');
  await page.keyboard.press('?'); await page.waitForSelector('.modal .keys'); ok(await page.locator('.modal .keys kbd').count() > 10, 'elenco scorciatoie vuoto'); await page.keyboard.press('Escape');
  await openTool(page, 'ruota', ['contratto.pdf']); await idle(page); await page.waitForSelector('.tool .ws');
  await page.locator('.tool button', { hasText: /destra/i }).first().click().catch(() => {});
  await page.locator('.toolhead h1').click(); await page.keyboard.press('Control+Enter');
  await page.waitForSelector('.scrim:not(.busy) .modal.res'); await page.keyboard.press('Escape'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => file360.Flow.state().n) === 2, 'Ctrl+Invio non ha creato la versione 2');
  await page.locator('.toolhead h1').click(); await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => file360.Flow.state().cur) === 0, 'Ctrl+Z non è tornato alla versione precedente');
  ok(await page.locator('.toast .toast-b', { hasText: 'Ripristina' }).count() === 1, 'manca «Ripristina»');
  await page.keyboard.press('g'); await page.keyboard.press('h'); await page.waitForSelector('.home'); 
});
test('menu a comparsa: finestra vera, fuoco dentro, Tab non esce, Esc chiude e il fuoco torna sul pulsante', async b => {
  const { page } = await open(b, 'desk1280');
  await page.locator('#menu-btn').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.drawer.open'); await page.waitForTimeout(350);
  const r = await page.evaluate(() => { const d = document.querySelector('.drawer'); return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), inside: d.contains(document.activeElement), exp: document.getElementById('menu-btn').getAttribute('aria-expanded'), inert: document.querySelector('.app').hasAttribute('inert') }; });
  ok(r.role === 'dialog' && r.modal === 'true' && r.inside && r.exp === 'true' && r.inert, JSON.stringify(r));
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.querySelector('.drawer').contains(document.activeElement)), 'Tab esce dal menu');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.activeElement.id === 'menu-btn' && !document.querySelector('.drawer.open') && !document.querySelector('.app').hasAttribute('inert')), 'Esc non chiude o il fuoco non torna');
});
test('telefono: nessuno scorrimento laterale a 320 px e comandi principali di almeno 44 px', async b => {
  const { page } = await open(b, 'w320');
  for (const id of ['', 'comprimi', 'modifica', 'progetti']) {
    if (id === 'comprimi' || id === 'modifica') { await openTool(page, id, ['contratto.pdf']); await idle(page); await page.waitForTimeout(900); } else { await page.evaluate(i => { location.hash = i; }, id); await page.waitForTimeout(700); }
    const r = await page.evaluate(() => { const bad = [...document.querySelectorAll('.topbar button, .toolhead button, .docbar button, .btn-run, .intent, .tool-card, .wb-drop .btn, .dropzone .btn, .rb, .seg button')].filter(e => { const q = e.getBoundingClientRect(); return q.width > 0 && (q.height < 43.5 || q.width < 43.5); }).map(e => e.className + ' ' + Math.round(e.getBoundingClientRect().width) + '×' + Math.round(e.getBoundingClientRect().height)); return { over: document.documentElement.scrollWidth - innerWidth, bad }; });
    ok(r.over <= 0, `«${id || 'home'}» scorre di lato di ${r.over} px`); ok(r.bad.length === 0, `«${id || 'home'}» comandi piccoli: ${r.bad.slice(0, 4).join(', ')}`);
  }
});
test('telefono: la home sta in 5,5 schermate su iPhone 13 e in 7 su iPhone SE, anche con l’invito a installare l’app, senza scorrimento laterale', async b => {
  // il file unico non ha i testi del sito (domande, perché): sul sito si conta circa 0,3 schermate in più (iPhone 13 ≈5,5, SE ≈6,8)
  for (const [dev, max] of [['iphone13', 5.3], ['iphoneSE', 7]]) {
    const { page } = await open(b, dev); await page.waitForTimeout(1500);
    // l'invito «Usala come un'app» compare solo in https (qui il server è http): se ne mette uno uguale a quello di InstallTip
    await page.evaluate(() => { const w = document.querySelector('section.wb'); if (!w || document.querySelector('.inst-tip')) return;
      const t = document.createElement('div'); t.className = 'inst-tip';
      t.innerHTML = '<span class="inst-ic"><span class="ic" style="width:20px;height:20px"></span></span><div class="inst-t"><b>Usala come un’app</b><span class="muted small">Si apre a tutto schermo, apre i tuoi file e funziona anche senza internet.</span></div><button type="button" class="btn primary sm">Come si fa</button><button class="icon-btn" aria-label="Chiudi"></button>';
      w.prepend(t); });
    // si scorre fino in fondo: le sezioni lontane si disegnano solo quando arrivano (content-visibility)
    for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(120); }
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => ({ schermate: document.scrollingElement.scrollHeight / innerHeight, invito: Math.round(document.querySelector('.inst-tip')?.getBoundingClientRect().height || 0), lato: document.documentElement.scrollWidth > innerWidth + 1,
      scorrono: ['#orb-top .orb-bento', '.seo-why', '.work-row .wr-l'].map(s => { const e = document.querySelector(s); return !!e && e.scrollWidth > e.clientWidth; }) }));
    // le descrizioni delle schede (tutte, anche dei gruppi non scelti) si leggono intere, senza «…»
    r.tronche = await page.evaluate(async () => { document.querySelector('#orb-tutti').dispatchEvent(new Event('completa')); await new Promise(x => setTimeout(x, 300));
      document.querySelectorAll('.home [hidden]').forEach(e => { if (e.querySelector('.orb-bd')) e.hidden = false; });
      return [...document.querySelectorAll('.orb-bento .orb-bd')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.textContent); });
    if (process.env.VEDI) console.log(dev, JSON.stringify(r));
    ok(r.schermate <= max && r.invito > 0 && !r.lato && r.scorrono.every(Boolean) && !r.tronche.length, dev + ' ' + JSON.stringify(r));
    await page.context().close();
  }
});
test('telefono: i campi hanno testo di almeno 16 px (nessuno zoom involontario)', async b => {
  const { page } = await open(b, 'iphone13');
  for (const id of ['numeri', 'oscura', 'proteggi']) { await openTool(page, id, ['contratto.pdf']); await idle(page); await page.waitForTimeout(700);
    const small = await page.evaluate(() => [...document.querySelectorAll('.tool input, .tool select, .tool textarea')].filter(f => f.offsetParent && !/checkbox|radio|range|color|file/.test(f.type) && parseFloat(getComputedStyle(f).fontSize) < 16).length); ok(small === 0, `${id}: ${small} campi sotto i 16 px`); }
});
test('movimento ridotto: nessuna animazione, nessun passaggio animato, niente coriandoli', async b => {
  const { page } = await open(b, 'desk1280', 'light', { reducedMotion: 'reduce' });
  const d = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.home > *, .tool-card, .btn')].map(e => parseFloat(getComputedStyle(e).animationDuration) || 0)));
  ok(d <= 0.01, `durata animazione ${d}s`);
  await openTool(page, 'comprimi', ['pesante.pdf']); await idle(page, 60000); await page.waitForSelector('.tool .ws'); await runTo(page);
  ok(await page.locator('.confetti').count() === 0 || await page.evaluate(() => getComputedStyle(document.querySelector('.confetti')).display) === 'none', 'coriandoli con movimento ridotto');
});
test('colori: testo dell’accento, tinte degli strumenti e pulsante principale con contrasto AA (chiaro e scuro)', async b => {
  for (const scheme of ['light', 'dark']) {
    const { page } = await open(b, 'desk1280', scheme);
    const r = await page.evaluate(() => {
      const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }, cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return cv.getImageData(0, 0, 1, 1).data; };
      const L = c => { const d = rgb(c); return .2126 * lin(d[0]) + .7152 * lin(d[1]) + .0722 * lin(d[2]); }, cr = (a, b2) => { const x = L(a), y = L(b2); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      const out = []; const pieno = c => c && !/rgba?\(0, 0, 0, 0\)|transparent/.test(c) && rgb(c)[3] >= 128;   // un velo quasi trasparente non è lo sfondo
      // lo sfondo vero: prima i contenitori; se sono tutti trasparenti (barra sul cielo dell'orbita), ciò che sta sotto
      // lo sfondo vero è ciò che si vede sotto il testo: la pila degli elementi in quel punto (contenitori compresi),
      // così una barra trasparente sopra il cielo dell'orbita si misura contro il cielo, non contro la pagina
      const bgOf = e => { const r = e.getBoundingClientRect();
        if (r.width && r.bottom > 0 && r.top < innerHeight) for (const n of document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)) { if (e.contains(n) && n !== e) continue; const c = getComputedStyle(n).backgroundColor; if (pieno(c)) return c; }
        for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (pieno(c)) return c; }
        return getComputedStyle(document.body).backgroundColor; };
      for (const sel of ['.wordmark b', '.tool-card .t-ic', '.intent.tl .t-ic', '.privacy', '.hero h1 em', '.group-t', '.tool-card p', '.rail-btn.on']) for (const e of [...document.querySelectorAll(sel)].slice(0, 30)) { const c = cr(getComputedStyle(e).color, bgOf(e)); if (c < (sel.includes('t-ic') ? 3 : 4.5)) out.push(sel + ' ' + c.toFixed(2)); }
      const bt = document.querySelector('.wb-drop .btn.primary'); const st = getComputedStyle(bt); out.push(...(cr('#fff', getComputedStyle(document.documentElement).getPropertyValue('--accent-fill').trim() || st.backgroundColor) < 4.5 ? ['bianco su pulsante principale'] : []));
      return out;
    });
    ok(r.length === 0, `${scheme}: ${r.slice(0, 5).join(' · ')}`);
  }
});
test('attesa: percentuale leggibile e barra annunciata (progressbar)', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'comprimi', ['pesante.pdf']); await idle(page, 60000); await page.waitForSelector('.tool .ws'); await page.waitForTimeout(400);
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim.busy [role=progressbar]', { timeout: 8000 });
  await page.waitForFunction(() => /\d+%/.test(document.querySelector('.busy-pct')?.textContent || ''), null, { timeout: 30000 });
  ok(await page.locator('.busy-card button', { hasText: 'secondo piano' }).count() === 1, 'manca «Continua in secondo piano»');
});
test('strumenti: le opzioni rare stanno sotto «Altre opzioni» con il riassunto, e l’apertura si ricorda', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'ocr', ['scansione.pdf']); await idle(page); await page.waitForSelector('.tool details.adv');
  const r = await page.evaluate(() => { const d = document.querySelector('.tool details.adv'); return { open: d.open, sum: d.querySelector('.adv-sum').textContent }; });
  ok(!r.open && /pagine/.test(r.sum), 'chiuse con riassunto: ' + JSON.stringify(r));
  await page.locator('.tool details.adv > summary').click(); await openTool(page, 'ocr', ['scansione.pdf']); await idle(page); await page.waitForSelector('.tool details.adv');
  ok(await page.evaluate(() => document.querySelector('.tool details.adv').open), 'l’apertura non è stata ricordata');
});
test('risultato OCR: il numero che conta (parole lette) e il pulsante principale prima del testo', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'ocr', ['scansione.pdf']); await idle(page); await page.waitForSelector('.tool .ws'); await page.waitForTimeout(500);
  await page.locator('.tool .btn-run').last().click();
  for (let i = 0; i < 240 && !(await page.locator('.modal.res').count()); i++) { await page.waitForTimeout(500); const m = page.locator('.scrim:not(.busy) .modal:not(.res) .btn.primary'); if (await m.count()) await m.last().click().catch(() => {}); }
  const r = await page.evaluate(() => { const m = document.querySelector('.modal.res'), cta = m.querySelector('.res-main'), ta = m.querySelector('textarea'); return { stat: m.querySelector('.res-stat b')?.textContent, order: ta ? !!(cta.compareDocumentPosition(ta) & Node.DOCUMENT_POSITION_FOLLOWING) : true }; });
  ok(/^\d[\d.]*$/.test(r.stat || '') && parseInt(r.stat.replace(/\./g, '')) > 100, 'parole lette: ' + r.stat); ok(r.order, 'il testo letto viene prima del pulsante principale');
});
test('pagine di lavoro: stati vuoti con illustrazione, titolo e cosa fare', async b => {
  const { page } = await open(b, 'desk1280');
  for (const pg of ['progetti', 'ricette', 'attivita']) { await page.evaluate(i => { location.hash = i; }, pg); await page.waitForSelector('.act-empty');
    const r = await page.evaluate(() => { const e = document.querySelector('.act-empty'); return { art: getComputedStyle(e, '::after').content !== 'none', title: !!e.querySelector('b')?.textContent, text: (e.querySelector('.muted')?.textContent || '').length }; });
    ok(r.art && r.title && r.text > 30, pg + ': ' + JSON.stringify(r)); }
});
test('passaggi tra le schermate: animati se il browser li sa fare, istantanei con movimento ridotto', async b => {
  for (const [rm, want] of [['no-preference', true], ['reduce', false]]) {
    const { page } = await open(b, 'desk1280', 'light', { reducedMotion: rm });
    await page.evaluate(() => { window.__anim = 0; const o = Element.prototype.animate; Element.prototype.animate = function (...a) { if (this.matches('.toolhead .t-ic')) window.__anim++; return o.apply(this, a); }; });
    await page.locator('.intent[data-id="comprimi"]').click(); await page.waitForSelector('.tool .dropzone'); await page.waitForTimeout(500);
    const n = await page.evaluate(() => window.__anim); ok(want ? n === 1 : n === 0, `${rm}: l'icona della scheda ${n ? 'vola' : 'non vola'} nell'intestazione`);
    await page.context().close();
  }
});
test('attesa visibile: durante un lavoro la finestra d’attesa si vede (non solo blocca i clic)', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'comprimi', ['pesante.pdf']); await idle(page, 60000); await page.waitForSelector('.tool .ws'); await page.waitForTimeout(400);
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim.busy'); await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const s = document.querySelector('.scrim.busy'), m = s?.querySelector('.modal'); return s ? { scrim: +getComputedStyle(s).opacity, card: +getComputedStyle(m).opacity, title: m.querySelector('h3')?.textContent } : null; });
  ok(r && r.scrim > 0.95 && r.card > 0.95, 'finestra d’attesa invisibile: ' + JSON.stringify(r));
});
test('etichette oneste e nomi accessibili: il pulsante principale dice cosa fa; i comandi con etichetta si chiamano come si leggono', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'firme', ['delibera.pdf.p7m']); await idle(page); await page.waitForSelector('.tool .ws');
  ok(!/^Scarica/.test((await page.locator('.tool .btn-run').textContent()).trim()), 'Firme: il pulsante dice «Scarica» ma apre una finestra');
  const sig = await page.evaluate(() => { const d = document.querySelector('.side .sigc'); return d ? d.getBoundingClientRect().height : 999; }); ok(sig > 40, `scheda del firmatario schiacciata a ${sig} px`);
  await openTool(page, 'oscura', ['contratto.pdf']); await idle(page); await page.waitForTimeout(500);
  const bad = await page.evaluate(() => [...document.querySelectorAll('.tool button[aria-label]')].filter(e => { const t = e.textContent.trim(); return t.length > 1 && !e.getAttribute('aria-label').toLowerCase().includes(t.toLowerCase()); }).map(e => e.textContent.trim() + ' ≠ ' + e.getAttribute('aria-label')));
  ok(bad.length === 0, 'nomi diversi dall’etichetta: ' + bad.slice(0, 3).join(' · '));
  ok(await page.locator('.tool :is(.find-pii,.btn-run):visible', { hasText: 'Trova i dati sensibili' }).count() === 1, 'due pulsanti identici «Trova i dati sensibili»');
});
test('ricerca aperta appena entrati: le lettere scritte prima che arrivi non si perdono, e Invio apre lo strumento', async b => {
  const { page } = await open(b, 'desk1280');
  await page.reload(); await page.waitForFunction(() => window.file360?.Cmd || document.querySelector('.orb-pick'));
  await page.keyboard.press('Control+k'); await page.keyboard.type('unireX'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
  await page.waitForSelector('.tool .dropzone', { timeout: 10000 }); await page.waitForTimeout(400);
  ok(await page.evaluate(() => location.hash === '#unisci' && document.activeElement !== document.body), 'aperto ' + await page.evaluate(() => location.hash + ', fuoco su ' + document.activeElement.tagName));
  await page.keyboard.press('Control+k'); await page.keyboard.type('ocr'); ok(await page.locator('.cmd-input').inputValue() === 'ocr', 'seconda apertura'); ok(!page.errs.length, page.errs.join());
});
test('fuoco: dopo la ricerca e dopo la chiusura del risultato non si perde (mai su BODY)', async b => {
  const { page } = await open(b, 'desk1280');
  await page.keyboard.press('Control+k'); await page.keyboard.type('unire'); await page.keyboard.press('Enter'); await page.waitForSelector('.tool .dropzone'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.activeElement !== document.body), 'dopo Ctrl+K e Invio il fuoco è su BODY');
  await openTool(page, 'ruota', ['contratto.pdf']); await idle(page); await page.waitForSelector('.tool .ws');
  await page.locator('.tool button', { hasText: /destra/i }).first().click().catch(() => {});
  await page.locator('.tool .btn-run').last().focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.modal.res'); await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  // il fuoco torna dopo l'animazione di chiusura: sotto carico può metterci di più
  await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 3000 }).catch(() => {});
  ok(await page.evaluate(() => document.activeElement !== document.body), 'dopo Esc sul risultato il fuoco è su BODY');
});
test('telefono: l’avviso non copre il pulsante principale; in Firme l’esito viene prima dell’anteprima', async b => {
  const { page } = await open(b, 'iphone13');
  await openTool(page, 'moduli', ['modulo.pdf']); await idle(page); await page.waitForSelector('.toast'); await page.waitForTimeout(400);
  const r = await page.evaluate(() => { const t = document.querySelector('.toast').getBoundingClientRect(), bt = [...document.querySelectorAll('.tool .btn-run')].pop().getBoundingClientRect(); return { overlap: t.bottom > bt.top && t.top < bt.bottom, cut: document.querySelector('.toast').scrollWidth > document.querySelector('.toast').clientWidth + 1 }; });
  ok(!r.overlap && !r.cut, JSON.stringify(r));
  await openTool(page, 'firme', ['delibera.pdf.p7m']); await idle(page); await page.waitForSelector('.tool .ws'); await page.waitForTimeout(500);
  const top = await page.evaluate(() => { const s = document.querySelector('.side .sigc, .side'); return s.getBoundingClientRect().top; }); ok(top < 700, `esito della verifica a ${Math.round(top)} px`);
});
test('home Orbita: tutti i servizi (52, il numero scritto in home è quello vero) in 7 categorie (una alla volta), la guida e il riquadro del file nel primo schermo; l’orbita apre gli strumenti', async b => {
  const { page } = await open(b, 'desk1280');
  // si costruisce solo ciò che si vede: le altre categorie quando si scelgono (o tutte, per la pagina scritta per i motori di ricerca)
  const nodi = await page.evaluate(() => document.querySelectorAll('*').length); ok(nodi <= 2000, 'elementi nella home: ' + nodi);
  await page.evaluate(() => document.querySelector('#orb-tutti').dispatchEvent(new Event('completa')));
  const r = await page.evaluate(() => { const ids = [...document.querySelectorAll('.intent.tl')].map(a => a.dataset.id); const g = document.querySelector('.intent.guide').getBoundingClientRect(), d = document.querySelector('.orb-pick').getBoundingClientRect();
    return { n: ids.length, uniq: new Set(ids).size, cats: document.querySelectorAll('.tcat').length, visibili: document.querySelectorAll('.tcat:not([hidden])').length, firma: ids.includes('firme') && !ids.includes('firma'), scritto: [document.querySelector('.orb-sub').textContent, document.querySelector('.orb-jump').textContent].map(t => +(t.match(/(\d+) (?:strumenti|servizi)/) || [])[1]), guide: g.bottom <= innerHeight, disco: d.bottom <= innerHeight }; });
  ok(r.n === 52 && r.uniq === 52 && r.scritto.every(x => x === r.n) && r.cats === 7 && r.visibili === 1 && r.firma && r.guide && r.disco, JSON.stringify(r));
  await page.locator('.orb-cat', { hasText: 'Fisco e studio' }).click();
  ok(await page.locator('.tcat:not([hidden]) .tl-w[data-id="fatture"]').count() === 1, 'la categoria scelta non mostra i suoi servizi');
  await page.locator('.orb-mode button', { hasText: 'Per attività' }).click(); await page.locator('.orb-act', { hasText: 'Avvocato' }).click();
  ok(await page.locator('.orb-att:not([hidden]) .orb-pop[data-id="leggicontratto"]').count() === 1, 'la vista per attività non mostra i servizi dell’avvocato');
  // come una persona: si aspetta che «Comprimi» passi davanti, ci si va sopra (l'orbita si ferma) e si clicca
  await page.evaluate(() => document.querySelector('.orb-hero').scrollIntoView()); await page.waitForTimeout(300);
  let pt = null;
  for (let i = 0; i < 80 && !pt; i++) {
    pt = await page.evaluate(() => { const e = document.querySelector('.orb-pill[data-id="comprimi"]'), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return document.elementFromPoint(x, y)?.closest('.orb-pill') === e ? { x, y } : null; });
    if (!pt) await page.waitForTimeout(250);
  }
  ok(pt, 'la funzione in orbita non passa mai davanti');
  await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(250);
  // la frenata è dolce: dopo un quarto di secondo l'orbita gira ancora, più piano; poi si ferma
  const meta = await page.evaluate(() => document.querySelector('.orb-ring').getAnimations()[0]?.playbackRate);
  ok(meta > 0 && meta < .9, 'l\'orbita non rallenta gradualmente: ' + meta);
  const fermo = await quando(() => page.evaluate(() => document.querySelector('.orb-ring').getAnimations()[0]?.playState), fermo => fermo === 'paused');
  ok(fermo === 'paused', 'al passaggio del mouse l\'orbita non si ferma: ' + fermo);
  await page.mouse.click(pt.x, pt.y); await page.waitForSelector('.tool .dropzone');
  ok(await page.evaluate(() => location.hash) === '#comprimi', 'la funzione in orbita non apre lo strumento');
});
test('home: chi torna trova per primi i suoi strumenti (preferiti, poi quelli usati), sempre nello stesso ordine; chi è nuovo i più usati da tutti', async b => {
  const { page } = await open(b, 'desk1280');
  const top = () => page.evaluate(() => [document.querySelector('#orb-top-h').textContent, document.querySelector('.orb-jump a').textContent, [...document.querySelectorAll('#orb-top .orb-bento > a')].map(a => a.dataset.id).join()]);
  let t = await top(); ok(t[0] === 'I più usati' && t[1] === t[0] && t[2] === 'modifica,comprimi,oscura,word,unisci,excel,firme,migliora', JSON.stringify(t));
  for (const recenti of [['fatture', 'ocr', 'firme'], ['firme', 'fatture', 'ocr']]) {
    await page.evaluate(r => { localStorage.setItem('officina-recents', JSON.stringify(r)); localStorage.setItem('officina-favs', '["oscura"]'); }, recenti);
    await page.reload(); await page.waitForSelector('#orb-tutti[data-pieno]', { state: 'attached' });
    t = await top(); ok(t[0] === 'I tuoi strumenti' && t[1] === t[0] && t[2] === 'oscura,ocr,fatture,firme,modifica,comprimi,word,unisci', JSON.stringify(t));
  }
  // cambiando categoria e tornando alla home da uno strumento resta tutto al suo posto, senza costruire il resto
  await page.locator('.orb-cat', { hasText: 'Pagine' }).click(); await page.locator('.tcat:not([hidden]) .intent[data-id="numeri"]').click(); await page.waitForSelector('.tool .dropzone');
  await page.goBack(); await page.waitForSelector('.tcat:not([hidden]) .intent[data-id="numeri"]');
  // la home tenuta da parte torna con i gruppi già costruiti (qui «Converti» e «Pagine»): gli altri restano da fare
  const n = await page.evaluate(() => document.querySelectorAll('*').length);
  // il limite segue l'elenco: con «Evidenzia e raccogli» la home ha 58 elementi in più (scheda, scena, voce di menu)
  ok(n <= 2160 && !page.errs.length, `al ritorno: ${n} elementi ` + page.errs.join('\n'));
});
test('home: la ricerca restringe l’elenco mentre scrivi; Invio apre la ricerca completa', async b => {
  const { page } = await open(b, 'desk1280');
  await page.fill('.home-search-input', 'firma'); await page.waitForTimeout(200);
  const vis = await page.evaluate(() => [...document.querySelectorAll('.tl-w:not([hidden])')].map(w => w.dataset.id));
  ok(vis.includes('firme') && vis.length < 8, JSON.stringify(vis));
  await page.fill('.home-search-input', 'zzzqqq'); await page.waitForTimeout(200);
  ok(await page.locator('.tcat-none:not([hidden])').count() === 1, 'nessun messaggio quando non trova niente');
});
test('marchio: il satellite gira sull’orbita del logo; con movimento ridotto il logo è fermo', async b => {
  const { page } = await open(b, 'desk1280', 'light', { logo: true });
  // il punto gira sull'orbita (ellisse 28×10,5 inclinata di 24° attorno a 32,35), resta rotondo, e lo muove la scheda grafica:
  // nessuna animazione SVG che costringa la pagina a ridisegnarsi a ogni fotogramma
  const giro = [];
  for (let i = 0; i < 5; i++) { giro.push(await page.evaluate(() => { const s = document.querySelector('#brand-logo .logo-live'), r = s.getBoundingClientRect(), c = s.querySelector('.lg-s:not(.lg-fr) .lg-c i').getBoundingClientRect(), k = 64 / r.width;
    const dx = (c.x + c.width / 2 - r.x) * k - 32, dy = (c.y + c.height / 2 - r.y) * k - 35, a = 24 * Math.PI / 180, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
    return { e: (u / 28) ** 2 + (v / 10.5) ** 2, tondo: Math.abs(c.width - c.height) < 0.5, x: c.x, y: c.y }; })); await page.waitForTimeout(500); }
  ok(giro.every(g => Math.abs(g.e - 1) < 0.08 && g.tondo), 'il satellite esce dall’orbita del logo: ' + JSON.stringify(giro));
  ok(new Set(giro.map(g => Math.round(g.x) + ',' + Math.round(g.y))).size >= 4, 'logo fermo');
  ok(await page.locator('animateMotion').count() === 0, 'animazione SVG che ridisegna la pagina a ogni fotogramma');
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }); const p2 = await ctx.newPage();
  await p2.goto(require('../lib').APP); await p2.waitForSelector('.intent'); await p2.waitForTimeout(1200);
  ok(await p2.locator('#brand-logo .logo-live').count() === 0 && await p2.locator('#brand-logo svg').count() === 1, 'con movimento ridotto il logo si muove');
  ok(await p2.locator('canvas.bg-flow').count() === 1, 'sfondo assente');
  await ctx.close();
});
test('Comprimi: «Ora/Consigliata» in didascalia sotto l’anteprima, niente sopra la pagina', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'comprimi', ['pesante.pdf']); await idle(page, 60000); await page.waitForSelector('.qp-box .qp-inner', { timeout: 30000 }); await page.waitForTimeout(800);
  const r = await page.evaluate(() => ({ over: [...document.querySelectorAll('.qp .ba-nomi, .qp .ba > span')].filter(e => e.getBoundingClientRect().height > 0).length, cap: document.querySelector('.qp-cap')?.textContent || '' }));
  ok(r.over === 0 && /Ora/.test(r.cap) && /Consigliata/.test(r.cap), JSON.stringify(r));
});
test('annunci: una sola regione live per messaggio (niente regioni annidate)', async b => {
  const { page } = await open(b, 'desk1280');
  await openTool(page, 'fatture', ['contratto.pdf']); await page.waitForSelector('.toast', { timeout: 15000 });
  const n = await page.evaluate(() => { const t = document.querySelector('.toast'); let k = 0; for (let e = t; e; e = e.parentElement) if (e.getAttribute('aria-live') || /^(alert|status|log)$/.test(e.getAttribute('role') || '')) k++; return k; });
  ok(n === 1, `regioni live attorno all’avviso: ${n}`);
  await openTool(page, 'comprimi', ['rotto.pdf']); await page.waitForSelector('.dz-err');
  ok(await page.evaluate(() => { const e = document.querySelector('.dz-err'); let k = 0; for (let x = e; x; x = x.parentElement) if (x.getAttribute('aria-live') || /^(alert|status|log)$/.test(x.getAttribute('role') || '')) k++; return k; }) === 1, 'riquadro d’errore annunciato più volte o mai');
});
test('Compila al telefono: dall’ultimo campo «Completa il modulo» porta al risultato', async b => {
  const { page } = await open(b, 'iphone13');
  await openTool(page, 'moduli', ['modulo.pdf']); await idle(page); await page.waitForTimeout(800);
  await page.locator('.v-overlay .fi').first().click(); await page.waitForSelector('.fsheet');
  for (let i = 0; i < 10 && !(await page.locator('.modal.res').count()); i++) {
    const inp = page.locator('.fsheet input:visible, .fsheet textarea:visible').first(); if (await inp.count()) await inp.fill('Prova ' + i).catch(() => {});
    const nx = page.locator('.fsheet button', { hasText: /Avanti|Completa/ }).last(); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(300);
    const m = page.locator('.scrim:not(.busy) .modal:not(.res) .btn.primary'); if (await m.count()) await m.last().click().catch(() => {});
  }
  await page.waitForSelector('.modal.res', { timeout: 15000 });
});
test('Attività vuota: niente esportazioni né «Svuota» attivi', async b => {
  const { page } = await open(b, 'desk1280'); await page.evaluate(() => { location.hash = 'attivita'; }); await page.waitForSelector('.act-empty'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => [...document.querySelectorAll('.act-csv, .act-json, .act-clear')].every(b => b.disabled)), 'pulsanti attivi su registro vuoto');
});
test('Fatture a 320 px: la tabella che scorre lo mostra con un’ombra visibile sopra le celle', async b => {
  const { page } = await open(b, 'w320');
  await openTool(page, 'fatture', ['IT01234567890_FPR01.xml']); await idle(page); await page.waitForSelector('.ft-tw:not([hidden])'); await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const w = document.querySelector('.ft-tw'), i = w.querySelector('.ft-sh i.r'); return { scrolls: w.scrollWidth > w.clientWidth, visible: +getComputedStyle(i).opacity, h: i.getBoundingClientRect().height, z: getComputedStyle(w.querySelector('.ft-sh')).zIndex }; });
  ok(!r.scrolls || (r.visible > 0.9 && r.h > 40), JSON.stringify(r));
});
test('Annulla e Ripristina: in Modifica Ctrl+Z funziona anche dalla barra e da una casella non cambiata; «Ripristina tutto» si annulla; Annota e Organizza annullano e ripristinano', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1200);
  const n = () => page.evaluate(() => [...document.querySelectorAll('.v-overlay .it')].filter(x => /Casella di prova/.test(x.textContent)).length);
  const size = () => page.evaluate(() => { const e = [...document.querySelectorAll('.v-overlay .it')].find(x => /Casella di prova/.test(x.textContent)); return e ? parseFloat(getComputedStyle(e.querySelector('[data-p]') || e).fontSize) : 0; });
  await page.locator('.rbtab', { hasText: 'Inserisci' }).click(); await page.keyboard.press('t');
  const ov = await page.locator('.v-overlay').boundingBox(); await page.mouse.click(ov.x + 120, ov.y + ov.height * 0.12); await page.waitForTimeout(200); await page.keyboard.type('Casella di prova');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const s0 = await size(); await page.locator('.v-overlay .it', { hasText: 'Casella di prova' }).click(); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.locator('.v-overlay .it', { hasText: 'Casella di prova' }).click({ position: { x: 3, y: 3 } }).catch(() => {}); await page.waitForTimeout(150);
  const inp = page.locator('.ribbon input[type=number]').first(); if (await inp.count()) { await inp.fill('30'); await inp.press('Enter'); await page.waitForTimeout(200); }
  const s1 = await size();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  const s2 = await size();
  ok(s1 !== s0 ? Math.abs(s2 - s0) < 0.5 : true, `Ctrl+Z dopo la dimensione dalla barra: ${s0} → ${s1} → ${s2}`);
  await page.locator('.ribbon button.rb[title^="Ripristina tutto"]').click(); await page.locator('.modal .btn', { hasText: 'Ripristina tutto' }).click(); await page.waitForTimeout(300);
  ok(await n() === 0, 'Ripristina tutto non toglie la casella');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(await n() === 1, 'Ctrl+Z non rimette le modifiche tolte da Ripristina tutto');
  ok(page.errs.length === 0, page.errs.join(' | '));
  // Annota: un commento aggiunto si annulla e si rimette
  const p2 = (await open(b, 'desk1280')).page; await openTool(p2, 'annota', ['contratto.pdf']); await p2.waitForSelector('.tool .v-canvas'); await p2.waitForTimeout(1200);
  const box = await p2.locator('.tool .v-overlay').boundingBox(); const k = await p2.evaluate(() => file360.Viewer.current.cur);
  await p2.locator('.an-modes button', { hasText: 'Nota' }).click(); await p2.mouse.click(box.x + 400 * k, box.y + 130 * k); await p2.waitForTimeout(300);
  const c = () => p2.locator('.an-list textarea').count();
  ok(await c() === 1, 'nessun commento aggiunto'); await p2.evaluate(() => document.activeElement?.blur()); await p2.keyboard.press('Control+z'); await p2.waitForTimeout(200);
  ok(await c() === 0, 'Ctrl+Z non toglie il commento'); await p2.keyboard.press('Control+y'); await p2.waitForTimeout(200); ok(await c() === 1, 'Ctrl+Y non rimette il commento');
  ok(p2.errs.length === 0, p2.errs.join(' | '));
  // Organizza: elimina una pagina, Ctrl+Z la rimette; «Ripristina ordine originale» si annulla
  const p3 = (await open(b, 'desk1440')).page; await openTool(p3, 'ordina', ['contratto.pdf']); await p3.waitForSelector('.cards .card'); await p3.waitForTimeout(400);
  const cards = () => p3.locator('.cards .card').count(), n0 = await cards();
  await p3.locator('.cards .card .thumb').first().click({ button: 'right' }); await p3.getByRole('menuitem', { name: /^Elimina/ }).click(); await p3.waitForTimeout(200);
  ok(await cards() === n0 - 1, 'la pagina non si elimina'); await p3.keyboard.press('Control+z'); await p3.waitForTimeout(300);
  ok(await cards() === n0, 'Ctrl+Z non rimette la pagina eliminata');
  ok(p3.errs.length === 0, p3.errs.join(' | '));
});
test('Rileva AI: un PDF scansionato si legge con l’OCR prima dell’analisi (testo e avviso)', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'rilevaai', ['scansione.pdf']);
  await page.waitForFunction(() => /letto con il riconoscimento ottico/.test(document.querySelector('.ws-main')?.innerText || ''), null, { timeout: 120000 });
  ok(/Verbale di assemblea/.test(await page.locator('.ws-main').innerText()), 'il testo della scansione non c’è');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Fatture: una fattura scansionata si migliora e si legge con l’OCR (numero, parti, importi, pagamento), segnata «OCR» e da verificare', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'fatture', ['fattura-scansionata.pdf']); await page.waitForSelector('.ft-tw:not([hidden]), .ft-err:not([hidden])', { timeout: 180000 });
  const f = await page.evaluate(() => file360.FT.fatture.map(i => ({ n: i.numero, d: i.data, tot: i.totale, imp: i.imponibile, ced: i.cedente?.nome, mp: (i.metodo?.codici || []).join(), scan: i.daScansione, av: (i.avvisi || []).length })));
  ok(f.length === 1 && f[0].n === '145/2026' && f[0].d === '2026-03-12' && f[0].tot === 1525 && f[0].imp === 1250 && /ALFA SERVIZI/.test(f[0].ced) && f[0].mp === 'MP05' && f[0].scan && f[0].av >= 1, JSON.stringify(f));
  ok(await page.locator('.ft-table .ft-orig', { hasText: 'OCR' }).count() === 1, 'manca il segno «OCR» nel registro');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Fatture: il metodo di pagamento di ogni fattura è in evidenza, filtrabile, cercabile; i contanti da 5.000 € in su sono segnalati', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'fatture', ['vendite.zip']); await page.waitForSelector('.ft-tw:not([hidden])', { timeout: 60000 });
  const bar = await page.locator('.pag-bar').innerText();
  ok(/Bonifico/.test(bar) && /Carta/.test(bar) && /Contanti da 5\.000/.test(bar), 'riepilogo dei metodi incompleto: ' + bar.replace(/\n/g, ' '));
  ok(await page.locator('.ft-table tbody .pag-chip').count() > 50, 'la colonna del pagamento non c’è');
  await page.locator('.pag-bar button', { hasText: 'Contanti da 5.000' }).click(); await page.waitForTimeout(200);
  ok(await page.locator('.ft-table tbody tr').count() === 1 && await page.locator('.ft-table tbody .pag-chip.soglia').count() === 1, 'il filtro della soglia del contante non funziona');
  await page.locator('.pag-bar button', { hasText: 'Contanti da 5.000' }).click(); await page.locator('.ft-search').fill('carta'); await page.waitForTimeout(200);
  ok(await page.locator('.ft-table tbody tr').count() > 20, 'la ricerca per metodo di pagamento non trova le fatture pagate con carta');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('errori: lo stesso file non valido ha la stessa diagnosi in ogni strumento, con la riparazione come prima azione', async b => {
  const { page } = await open(b, 'desk1280'); const seen = {};
  for (const tool of ['comprimi', 'word', 'ocr', 'dividi', 'ruota', 'modifica']) {
    await openTool(page, tool, ['finto.pdf']); await page.waitForSelector('.dropzone .dz-err', { timeout: 15000 });
    seen[tool] = await page.evaluate(() => ({ t: document.querySelector('.dz-err b').textContent, a: document.querySelector('.dz-err .btn')?.textContent, x: document.querySelector('.dz-err-b span').textContent }));
    await page.evaluate(() => { location.hash = ''; }); await page.waitForTimeout(200);
  }
  const bad = Object.entries(seen).filter(([, v]) => v.t !== 'File non valido' || v.a !== 'Prova a ripararlo' || !/«finto\.pdf»/.test(v.x) || /"/.test(v.x));
  ok(!bad.length, JSON.stringify(bad).slice(0, 300));
});
test('PDF/A: esito pagina per pagina (originale o ricostruita) e aggiornato cambiando standard', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'pdfa', ['firmato-pades.pdf']);
  await page.waitForSelector('.pa-pages .pa-pg', { timeout: 60000 });
  const one = await page.evaluate(() => [...document.querySelectorAll('.pa-pg')].map(f => f.classList.contains('warn') ? 'R' : 'O').join(''));
  ok(one === 'OOR', 'PDF/A-1b: atteso OOR, ottenuto ' + one);
  await page.locator('.tool .seg button', { hasText: 'PDF/A-2b' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.pa-pg').length === 3 && !document.querySelector('.pa-pg.warn'), null, { timeout: 60000 });
});
test('telefono: con un documento aperto il documento occupa almeno il 65% dell’altezza in Modifica; il menu «⋯» dà nome, pagine e chiusura', async b => {
  const { page } = await open(b, 'iphone13'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForFunction(() => [...document.querySelectorAll('.tool canvas')].some(c => c.getBoundingClientRect().width > 100), null, { timeout: 30000 }); await page.waitForTimeout(1500);
  const r = await page.evaluate(() => { const H = innerHeight; const pg = [...document.querySelectorAll('.tool canvas')].map(e => e.getBoundingClientRect()).filter(r => r.width > 100).sort((a, b) => a.top - b.top)[0];
    const foot = document.querySelector('.side-foot').getBoundingClientRect(); return { pct: Math.round(100 * (foot.top - pg.top) / H), h1: [...document.querySelectorAll('h1')].filter(x => !x.closest('.riposo')).length, over: document.documentElement.scrollWidth > innerWidth }; });
  ok(r.pct >= 65 && r.h1 === 1 && !r.over, JSON.stringify(r));
  await page.locator('.docbar .db-more').click(); await page.waitForSelector('.modal .pm-list');
  const m = await page.evaluate(() => ({ name: document.querySelector('.modal .db-m-name')?.textContent, n: document.querySelectorAll('.modal .pm-a').length }));
  ok(m.name === 'contratto.pdf' && m.n >= 4, JSON.stringify(m));
  await page.locator('.modal .pm-a', { hasText: 'Chiudi il documento' }).click(); await page.waitForFunction(() => !document.querySelector('.docbar'), null, { timeout: 10000 });
});
test('pannelli: al massimo 60 parole di spiegazione visibili; le altre si aprono con «?» (e si leggono)', async b => {
  const { page } = await open(b, 'desk1280'); const bad = [];
  for (const [tool, f] of [['oscura', 'contratto.pdf'], ['excel', 'contratto.pdf'], ['modifica', 'contratto.pdf'], ['pdfa', 'contratto.pdf'], ['ordina', 'contratto.pdf'], ['moduli', 'contratto.pdf'], ['ocr', 'contratto.pdf']]) {
    await page.evaluate(() => { try { file360.Flow.close(); } catch { } location.hash = ''; }); await page.waitForTimeout(150);
    await openTool(page, tool, [f]); await page.waitForSelector('.tool .side'); await page.waitForTimeout(1200);
    const n = await page.evaluate(() => { const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'; const seen = []; let w = 0;
      for (const e of document.querySelectorAll('.tool .side .hint, .tool .side .muted, .tool .side .small, .tool .side p')) { if (!vis(e) || e.closest('button, .seg') || seen.some(s => s.contains(e))) continue; seen.push(e); w += e.innerText.trim().split(/\s+/).filter(Boolean).length; } return w; });
    if (n > 60) bad.push(`${tool}: ${n}`);
  }
  ok(!bad.length, bad.join(', '));
  const btn = page.locator('.tool .help-btn').first(); await btn.click();
  ok(await btn.getAttribute('aria-expanded') === 'true' && await page.evaluate(() => [...document.querySelectorAll('.tool .sec.help-on .help-t')].some(e => e.getClientRects().length)), 'la spiegazione non si apre');
});
test('Word, Excel e testi in PDF: due file → due PDF; un .doc vecchio è spiegato, non un errore', async b => {
  const { page } = await open(b, 'desk1280'); const T = f => require('path').join(__dirname, '..', 'bench', 'tools', f);
  await page.evaluate(() => { location.hash = 'officepdf'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles([['relazione.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['bilancio.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']].map(([n, m]) => ({ name: n, mimeType: m, buffer: require('fs').readFileSync(T(n)) })).concat([{ name: 'vecchio.doc', mimeType: 'application/msword', buffer: Buffer.from('x') }]));
  await page.waitForSelector('.tool .btn-run:not([disabled])');
  ok(/formato vecchio/i.test(await page.locator('.tool .filelist').innerText()), 'il .doc non è spiegato');
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  const names = await page.$$eval('.modal.res .res-row, .modal.res .rf-name, .modal.res b', x => x.map(e => e.textContent).join(' '));
  ok(/relazione\.pdf/.test(names) && /bilancio\.pdf/.test(names), names.slice(0, 200));
});
test('Filigrana: anteprima dal vivo, poi il PDF con la scritta', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'filigrana', ['contratto.pdf']);
  await page.waitForFunction(() => { const c = document.querySelector('.fl-cv'); return c && c.width > 100; }, null, { timeout: 30000 });
  await page.locator('.tool .sec input.input').first().fill('BOZZA'); await page.waitForTimeout(600);
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  ok(/BOZZA/.test(await page.locator('.modal.res').innerText()), 'manca la conferma della scritta');
});
test('zoom al 400% (320×256): nessuno scorrimento orizzontale della pagina, in home e negli strumenti con il documento aperto', async b => {
  const ctx = await b.newContext({ viewport: { width: 320, height: 256 } }); const page = await ctx.newPage(); const bad = [];
  await page.goto(require('../lib').APP); await page.waitForSelector('.intent, .hm-tool');
  const sw = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (await sw() > 1) bad.push('home');
  for (const t of ['unisci', 'comprimi', 'modifica', 'oscura', 'pdfa', 'filigrana', 'officepdf']) {
    await page.evaluate(() => { try { file360.Flow.close(); } catch { } location.hash = ''; }); await page.waitForTimeout(150);
    await page.evaluate(i => { location.hash = i; }, t); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
    if (t !== 'officepdf') { await page.locator('.tool .dz-input').first().setInputFiles([require('../lib').fx('contratto.pdf')]); await page.waitForTimeout(2000); }
    if (await sw() > 1) bad.push(t);
  }
  await ctx.close(); ok(!bad.length, 'scorre: ' + bad.join(', '));
});
test('PDF in Word da scansione: la copia del documento d’identità resta un’immagine (niente «<<<» come testo), Calibri riconosciuto, la riga della data grande come il resto, nessuna griglia vuota sotto la firma', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'word', ['delega-scansione.pdf']); await page.waitForSelector('.tool .btn-run', { timeout: 60000 });
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 300000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const buf = require('fs').readFileSync(await dl.path()); await page.keyboard.press('Escape'); if (process.env.DBG_DOCX) require('fs').writeFileSync(process.env.DBG_DOCX, buf);
  const r = await page.evaluate(async b64 => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); const d = await z.file('word/document.xml').async('string'), st = await z.file('word/styles.xml').async('string');
    const paras = d.split(/<\/w:p>/).map(p => ({ t: [...p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map(m => m[1]).join(''), sz: [...p.matchAll(/<w:sz w:val="(\d+)"/g)].map(m => +m[1] / 2) })).filter(p => p.t.trim());
    const all = paras.map(p => p.t).join('\n'), szOf = p => p.sz.length ? p.sz.sort((a, b) => a - b)[p.sz.length >> 1] : null;
    const body = paras.filter(p => /pratica|allegati|documentazione/i.test(p.t) && !/^Delega per/.test(p.t)).map(szOf).filter(Boolean), date = paras.find(p => /12\D03\D2026/.test(p.t));
    return { mrz: /<{3,}|«{2,}/.test(all) || /VENTURA\s*<|8105047/.test(all), docId: /name="Copia del documento/.test(d), calibri: /Calibri/.test(st) || /w:ascii="Calibri"/.test(d), tbl: (d.match(/<w:tbl>/g) || []).length,
      body: body.length ? body.sort((a, b) => a - b)[body.length >> 1] : null, date: date ? szOf(date) : null, text: /pratica edilizia/i.test(all) && /documento di identit/i.test(all), dbg: paras.map(p => p.t.slice(0, 40) + ' ' + p.sz.join(',')) };
  }, buf.toString('base64'));
  ok(!r.mrz, 'le righe «<<<» della carta d’identità sono diventate testo');
  ok(r.docId, 'la copia del documento non è un’immagine con il suo nome');
  ok(r.calibri, 'il carattere non è Calibri');
  ok(r.tbl === 0, 'una tabella vuota sotto la firma: ' + r.tbl);
  ok(r.text, 'manca il testo della delega');
  ok(r.body && r.date && Math.abs(r.date - r.body) <= 1, `la data (${r.date} pt) non è grande come il testo (${r.body} pt) ` + JSON.stringify(r.dbg));
});
test('PDF in Word da un fascicolo scansionato: ogni documento col suo carattere, importi e firme incolonnati, puntini dell’elenco, foglio orizzontale intero, la tabella illeggibile resta un’immagine', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'word', ['fascicolo-scansione.pdf']); await page.waitForSelector('.tool .btn-run', { timeout: 60000 });
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 300000 });
  const note = await page.locator('.modal.res').innerText();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const buf = require('fs').readFileSync(await dl.path()); if (process.env.DBG_DOCX) require('fs').writeFileSync(process.env.DBG_DOCX, buf);
  const r = await page.evaluate(async b64 => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0))), base = (await z.file('word/styles.xml').async('string')).match(/w:ascii="([^"]+)"/)[1];
    const x = new DOMParser().parseFromString(await z.file('word/document.xml').async('string'), 'application/xml'), tutti = (n, t) => [...n.getElementsByTagName(t)];
    const P = tutti(x, 'w:p').map(p => ({
      t: tutti(p, 'w:r').map(r => tutti(r, 'w:tab').length ? '→' : tutti(r, 'w:t').map(q => q.textContent).join('')).join(''), font: tutti(p, 'w:rFonts')[0]?.getAttribute('w:ascii') || base, elenco: tutti(p, 'w:numPr').length > 0,
      sz: Math.max(0, ...tutti(p, 'w:r').flatMap(r => tutti(r, 'w:sz')).map(q => +q.getAttribute('w:val') / 2)), fermate: tutti(p, 'w:tabs').flatMap(q => tutti(q, 'w:tab')).map(q => [q.getAttribute('w:val'), +q.getAttribute('w:pos') / 20]),
    }));
    return { P, fogli: tutti(x, 'w:pgSz').map(q => +q.getAttribute('w:w') > +q.getAttribute('w:h')), tbl: tutti(x, 'w:tbl').length, img: tutti(x, 'wp:docPr').map(q => q.getAttribute('name')) };
  }, buf.toString('base64'));
  const trova = re => r.P.find(p => re.test(p.t)) || {}, dbg = JSON.stringify(r).slice(0, 3000);
  ok(/Times/.test(trova(/sottoscritto Marco/).font) && /Arial/.test(trova(/copertura della spesa/).font), 'un carattere solo per documenti diversi ' + dbg);
  const el = r.P.filter(p => p.elenco); ok(el.length === 3 && el.every(p => /^di (avere|essere|non)/.test(p.t)), 'elenco puntato: ' + dbg);
  const firma = trova(/Luogo e data/); ok(/Luogo e data della firma→Firma del dichiarante/.test(firma.t) && firma.fermate?.[0]?.[0] === 'left' && firma.fermate[0][1] > 280, 'luogo e firma attaccati: ' + JSON.stringify(firma));
  const imp = r.P.filter(p => /→[\d.]+,\d\d$/.test(p.t)); ok(imp.length === 2 && imp.every(p => p.fermate[0][0] === 'right' && Math.abs(p.fermate[0][1] - imp[0].fermate[0][1]) < 4), 'importi non incolonnati: ' + dbg);
  ok(Math.abs(trova(/BANCA DEI/).sz - trova(/sottoscritto Marco/).sz) <= 1, 'riga con le maiuscole più grande del testo: ' + trova(/BANCA DEI/).sz);
  ok(r.fogli.length === 2 && !r.fogli[0] && r.fogli[1], 'il foglio orizzontale non ha la sua sezione: ' + r.fogli);
  ok(r.tbl === 0 && r.img.some(n => /^Tabella/.test(n)), 'tabella illeggibile riscritta: ' + r.tbl + ' ' + r.img);
  ok(/1 tabella troppo fitta/.test(note), 'la tabella rimasta immagine non è spiegata');
  // l'anteprima del Word mostra le stesse colonne e il foglio orizzontale
  await page.locator('.modal.res .btn', { hasText: 'Anteprima' }).first().click(); await page.waitForSelector('.pvw .fw-pagina', { timeout: 60000 });
  const a = await page.evaluate(() => { const p = [...document.querySelectorAll('.pvw .fw-pagina')]; return { n: p.length, oriz: p.map(q => q.offsetWidth > q.offsetHeight), dx: [...p[1].querySelectorAll('p>span')].filter(q => /^[\d.]+,\d\d$/.test(q.textContent) && q.style.position === 'absolute').map(q => Math.round(q.getBoundingClientRect().right)) }; });
  ok(a.n === 3 && a.oriz.join() === 'false,false,true' && a.dx.length === 2 && Math.max(...a.dx) - Math.min(...a.dx) < 5, 'anteprima: ' + JSON.stringify(a));
});
// relazione di due pagine: un grafico a barre, una tabella con i soli filetti orizzontali e una colonna ombreggiata, due colonne vicine, numeri 7 e 8
const relazioneConGrafico = async () => {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), blu = rgb(0.1, 0.25, 0.5), nero = rgb(0, 0, 0);
  const P = [0, 1].map(() => d.addPage([595, 842])), t = (p, s, x, y, size = 10) => p.drawText(s, { x, y, size, font: f });
  P.forEach((p, i) => { t(p, 'Relazione annuale sulle vendite', 60, 805, 9); t(p, String(7 + i), 530, 30, 9); });
  const riga = 'Le vendite del periodo sono cresciute in tutte le zone servite, come mostra il grafico seguente.';
  for (let i = 0; i < 4; i++) t(P[0], riga, 60, 770 - i * 13);
  const val = [120, 180, 90, 210, 150, 60]; for (let v = 0; v <= 200; v += 50) { P[0].drawLine({ start: { x: 100, y: 480 + v }, end: { x: 520, y: 480 + v }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) }); t(P[0], String(v), 76, 477 + v, 8); }
  val.forEach((v, i) => { P[0].drawRectangle({ x: 120 + i * 66, y: 480, width: 40, height: v, color: blu }); t(P[0], 'Zona ' + 'ABCDEF'[i], 126 + i * 66, 466, 8); });
  for (let i = 0; i < 3; i++) t(P[0], 'Dopo il grafico il testo continua e si può ancora modificare parola per parola, come sempre.', 60, 430 - i * 13);
  const righe = [['Prodotto', 'Pezzi', 'Importo'], ['Carta per stampanti', '1.250', '3.400,50'], ['Penne e matite', '980', '1.215,00'], ['Cartelle sospese', '410', '2.870,25'], ['Buste imbottite', '75', '188,90']];
  P[0].drawRectangle({ x: 300, y: 340 - righe.length * 20, width: 100, height: righe.length * 20, color: rgb(0.85, 0.85, 0.85) });
  righe.forEach((r, i) => { const y = 340 - i * 20; P[0].drawLine({ start: { x: 60, y }, end: { x: 520, y }, thickness: 0.8, color: nero }); t(P[0], r[0], 64, y - 14); t(P[0], r[1], 392 - f.widthOfTextAtSize(r[1], 10), y - 14); t(P[0], r[2], 514 - f.widthOfTextAtSize(r[2], 10), y - 14); });
  P[0].drawLine({ start: { x: 60, y: 240 }, end: { x: 520, y: 240 }, thickness: 0.8, color: nero });
  const varie = ['visto il regolamento europeo del 2021 sui fondi', 'considerata la nota del ministero competente', 'ritenuto di dover procedere senza altri rinvii', 'sentita la commissione tecnica in seduta', 'tenuto conto delle osservazioni ricevute', 'acquisito il parere favorevole degli uffici', 'richiamata la delibera della giunta in materia'];
  const larga = (parola, x) => { for (let i = 0; i < 30; i++) { const ws = `${parola}${i} ${varie[(i * 3 + parola.length) % 7]}`.split(' '), w = ws.reduce((a, q) => a + f.widthOfTextAtSize(q, 9), 0), sp = (236 - w) / (ws.length - 1); let xx = x; for (const q of ws) { t(P[1], q, xx, 760 - i * 13, 9); xx += f.widthOfTextAtSize(q, 9) + sp; } } };
  larga('sinistra', 55); larga('destra', 300);
  return Buffer.from(await d.save());
};
test('PDF in Word: il grafico è una sola immagine con le sue scritte, la tabella con i soli filetti ha righe e colonne vere, le due colonne vicine restano in ordine, il numero di pagina riparte da quello del PDF', async b => {
  const { page } = await open(b, 'desk1280'); await page.evaluate(() => { location.hash = 'word'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles([{ name: 'relazione.pdf', mimeType: 'application/pdf', buffer: await relazioneConGrafico() }]);
  await page.waitForSelector('.tool .btn-run', { timeout: 60000 }); await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const buf = require('fs').readFileSync(await dl.path()); if (process.env.DBG_DOCX) require('fs').writeFileSync(process.env.DBG_DOCX, buf);
  const r = await page.evaluate(async b64 => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0))), d = await z.file('word/document.xml').async('string'), testo = x => [...x.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
    const tab = (d.match(/<w:tbl>[\s\S]*?<\/w:tbl>/) || [''])[0], piede = z.file('word/footer1.xml') ? await z.file('word/footer1.xml').async('string') : '';
    return { grafici: (d.match(/descr="Grafico /g) || []).length, corpo: testo(d.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, '')), righe: [...tab.matchAll(/<w:tr>[\s\S]*?<\/w:tr>/g)].map(m => [...m[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(c => testo(c[0]))),
      ombra: (tab.match(/w:fill="D[89]D[89]D[89]"/g) || []).length, inizio: (d.match(/<w:pgNumType w:start="(\d+)"/) || [])[1], campo: /w:instr=" PAGE "/.test(piede), salti: (d.match(/<w:pageBreakBefore\/>/g) || []).length };
  }, buf.toString('base64'));
  ok(r.grafici === 1 && !/Zona [A-F]/.test(r.corpo), `grafici ${r.grafici}, scritte del grafico nel testo: ${/Zona [A-F]/.test(r.corpo)}`);
  ok(/Dopo il grafico il testo continua/.test(r.corpo), 'manca il testo dopo il grafico');
  ok(r.righe.length === 5 && r.righe[3].join('|') === 'Cartelle sospese|410|2.870,25', 'tabella: ' + JSON.stringify(r.righe));
  ok(r.ombra === 5, 'celle ombreggiate: ' + r.ombra);
  const sin = [...r.corpo.matchAll(/(sinistra|destra)(\d+)/g)].map(m => m[1][0] + m[2]); ok(sin.join() === [...Array(30).keys()].map(i => 's' + i).concat([...Array(30).keys()].map(i => 'd' + i)).join(), 'ordine delle colonne: ' + sin.join());
  ok(r.inizio === '7' && r.campo, `numero di pagina: inizio ${r.inizio}, campo ${r.campo}`);
  ok(r.salti === 1, 'pagine: ' + (r.salti + 1));
  await page.locator('.res-preview').first().click(); await page.waitForSelector('.pvw .fw-pagina');
  const v = await page.evaluate(() => [...document.querySelectorAll('.pvw .fw-pagina')].map(p => ({ t: p.textContent.replace(/[\s\u200b]+/g, ' ').trim(), lunga: p.offsetHeight > parseFloat(p.style.minHeight) + 1 })));
  ok(v.length === 2 && v.every((x, i) => new RegExp(`Relazione annuale sulle vendite ?${7 + i}`).test(x.t) && !x.lunga), 'anteprima: ' + JSON.stringify(v.map(x => [x.t.slice(0, 60), x.lunga])));
});
// due pagine con linee e colori e nessuna griglia: linea verde sotto la testata, blu sotto il titolo, fascia grigia, tabella fatta di rettangoli, filetto sopra la nota
const paginaColorata = async () => {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), P = [0, 1].map(() => d.addPage([595, 842]));
  const t = (p, s, x, y, size = 10) => p.drawText(s, { x, y, size, font: f }), linea = (p, x0, x1, y, thickness, c) => p.drawLine({ start: { x: x0, y }, end: { x: x1, y }, thickness, color: rgb(...c) });
  const righe = (p, y, n) => { for (let i = 0; i < n; i++) { const ws = ['Il regolamento disciplina le concessioni temporanee del suolo pubblico nelle aree centrali e in quelle di', 'nuova espansione; la domanda si presenta allo sportello almeno quindici giorni prima, con la planimetria', 'e la misura esatta dello spazio richiesto. Chi occupa senza titolo paga la tariffa intera, aumentata della', 'metà, salvo che dimostri di aver pagato in ritardo per una causa che non dipende dalla sua volontà, e'][i % 4].split(' '), sp = (475 - ws.reduce((q, w) => q + f.widthOfTextAtSize(w, 10), 0)) / (ws.length - 1); let x = 60; for (const w of ws) { t(p, w, x, y - i * 13); x += f.widthOfTextAtSize(w, 10) + sp; } } };
  P.forEach((p, i) => { t(p, 'Comune di Prova, settore tributi', 60, 805, 9); linea(p, 60, 535, 796, 1, [0, 0.5, 0.2]); t(p, String(i + 1), 530, 30, 9); });
  t(P[0], 'Regolamento delle occupazioni', 60, 750, 16); linea(P[0], 60, 535, 742, 1.5, [0.1, 0.3, 0.8]); righe(P[0], 715, 6);
  P[0].drawRectangle({ x: 60, y: 600, width: 475, height: 14, color: rgb(0.85, 0.85, 0.85) }); t(P[0], 'Tariffe per zona', 60, 604, 11); righe(P[0], 575, 4);
  [['Zona', 'Tariffa al giorno'], ['Centro storico', '3,50 euro'], ['Periferia', '1,20 euro']].forEach((r, i) => r.forEach((s, j) => { P[0].drawRectangle({ x: 60 + j * 238.5, y: 480 - i * 25, width: 236.5, height: 23, color: i ? rgb(0.9, 0.94, 0.98) : rgb(0.6, 0.75, 0.9) }); t(P[0], s, 68 + j * 238.5, 488 - i * 25); }));
  righe(P[0], 400, 5); linea(P[0], 60, 200, 110, 0.6, [0, 0, 0]); t(P[0], 'Nota: le tariffe valgono dal primo gennaio.', 60, 97, 8); righe(P[1], 750, 20);
  return Buffer.from(await d.save());
};
test('PDF in Word: le linee restano linee (della testata nell’intestazione, sotto il titolo bordo del paragrafo, sopra la nota al suo posto), la fascia è l’ombra del titolo, la tabella di soli colori ha righe e colonne; l’anteprima le mostra', async b => {
  const { page } = await open(b, 'desk1280'); await page.evaluate(() => { location.hash = 'word'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles([{ name: 'colori.pdf', mimeType: 'application/pdf', buffer: await paginaColorata() }]);
  await page.waitForSelector('.tool .btn-run', { timeout: 60000 }); await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const buf = require('fs').readFileSync(await dl.path()); if (process.env.DBG_DOCX) require('fs').writeFileSync(process.env.DBG_DOCX, buf);
  const r = await page.evaluate(async b64 => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0))), leggi = async n => new DOMParser().parseFromString(await z.file('word/' + n).async('string'), 'application/xml'), tutti = (n, t) => [...n.getElementsByTagName(t)];
    const d = await leggi('document.xml'), h = await leggi('header1.xml'), testo = n => tutti(n, 'w:t').map(q => q.textContent).join(''), tinta = n => n?.getAttribute('w:fill') || '', segni = n => tutti(n, 'mc:Choice').flatMap(q => tutti(q, 'a:ln')).map(q => tutti(q, 'a:srgbClr')[0]?.getAttribute('val') || '').filter(Boolean);
    const par = re => tutti(d, 'w:p').find(p => re.test(testo(p))), sotto = tutti(par(/^Regolamento delle/), 'w:bottom')[0];
    return { testata: segni(h), corpo: segni(d), titolo: [sotto?.getAttribute('w:color'), +sotto?.getAttribute('w:sz') / 8], fascia: tinta(tutti(tutti(par(/Tariffe per zona/), 'w:pPr')[0], 'w:shd')[0]), figure: tutti(d, 'a:blip').length,
      // la pagina dopo comincia a metà frase: il salto sta dentro il paragrafo
      salti: tutti(d, 'w:pageBreakBefore').length + tutti(d, 'w:br').filter(q => q.getAttribute('w:type') === 'page').length,
      tab: tutti(d, 'w:tr').map(x => tutti(x, 'w:tc').map(c => testo(c) + ' ' + tinta(tutti(c, 'w:shd')[0]))) };
  }, buf.toString('base64'));
  const vicino = (a, c, k = 6) => /^[0-9A-F]{6}$/.test(a || '') && [0, 2, 4].every((i, n) => Math.abs(parseInt(a.slice(i, i + 2), 16) - c[n]) <= k), J = JSON.stringify(r);
  ok(r.testata.length === 1 && vicino(r.testata[0], [0, 128, 51], 24), 'linea della testata: ' + J);
  ok(vicino(r.titolo[0], [26, 77, 204]) && Math.abs(r.titolo[1] - 1.5) <= 0.5, 'bordo sotto il titolo: ' + J);
  ok(vicino(r.fascia, [217, 217, 217]), 'fascia grigia: ' + J); ok(r.corpo.length === 1 && r.figure === 0 && r.salti === 1, 'filetto della nota, figure, pagine: ' + J);
  ok(r.tab.length === 3 && r.tab.map(x => x.map(c => c.slice(0, -7)).join('|')).join('/') === 'Zona|Tariffa al giorno/Centro storico|3,50 euro/Periferia|1,20 euro' && vicino(r.tab[0][0].slice(-6), [153, 191, 230]) && vicino(r.tab[2][1].slice(-6), [230, 240, 250]), 'tabella di soli colori: ' + J);
  await page.locator('.res-preview').first().click(); await page.waitForSelector('.pvw .fw-pagina');
  const v = await page.evaluate(() => [...document.querySelectorAll('.pvw .fw-pagina')].map(p => { const k = p.getBoundingClientRect().width / 595, y0 = p.getBoundingClientRect().top; return {
    linee: [...p.querySelectorAll('div')].filter(q => q.style.background && !q.textContent).map(q => Math.round((q.getBoundingClientRect().top - y0) / k)), bordi: [...p.querySelectorAll('p')].filter(q => q.style.borderBottomStyle === 'solid').map(q => Math.round((q.getBoundingClientRect().bottom - y0) / k)), ombre: [...p.querySelectorAll('p')].filter(q => q.style.background).map(q => q.textContent) }; }));
  const circa = (L, ...Y) => L.length === Y.length && L.sort((a, b) => a - b).every((y, i) => Math.abs(y - Y[i]) <= 4);
  ok(v.length === 2 && circa(v[0].linee, 46, 732) && circa(v[1].linee, 46) && circa(v[0].bordi, 101) && v[0].ombre.join() === 'Tariffe per zona', 'anteprima: ' + JSON.stringify(v));
});
test('PDF in Word: il filetto fra due colonne, uguale in ogni pagina, non passa in mezzo al testo diventato largo', async b => {
  const { PDFDocument, StandardFonts } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  const frasi = ['Il Consiglio approva il regolamento per', 'la gestione dei rifiuti urbani e fissa le', 'tariffe per ogni anno, sentiti gli uffici', 'e le associazioni che ne fanno richiesta', 'entro trenta giorni dalla pubblicazione', 'nel sito del Comune e presso la sede.'];
  for (let k = 0; k < 2; k++) { const p = d.addPage([595, 842]); for (const [c, x] of [60, 312].entries()) for (let i = 0; i < 44; i++) p.drawText(frasi[(i + c * 2 + k) % 6], { x, y: 770 - i * 15, size: 11, font: f }); p.drawLine({ start: { x: 297, y: 782 }, end: { x: 297, y: 120 }, thickness: 0.8 }); }
  const { page } = await open(b, 'desk1280'); await page.evaluate(() => { location.hash = 'word'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles([{ name: 'colonne.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }]);
  await page.waitForSelector('.tool .btn-run', { timeout: 60000 }); await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const r = await page.evaluate(async b64 => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0))), x = (await Promise.all(Object.keys(z.files).filter(n => /^word\/(document|header\d)\.xml$/.test(n)).map(n => z.file(n).async('string')))).join('');
    return { alte: [...x.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)].filter(m => +m[1] < 40000 && +m[2] > 2e6).length, colonne: /<w:cols[^>]*w:num="2"/.test(x), testo: (x.match(/Il Consiglio approva/g) || []).length };
  }, require('fs').readFileSync(await dl.path()).toString('base64'));
  ok(r.testo > 10 && (r.colonne || r.alte === 0), 'filetto in mezzo al testo: ' + JSON.stringify(r));
});
test('Compiti: una riga in italiano diventa un compito (data, ora, priorità, etichetta), nel gruppo giusto; numero sul pulsante; stati con finestre dell’app (niente prompt); resta dopo il ricaricamento', async b => {
  const { page } = await open(b, 'desk1280'); const dialoghi = []; page.on('dialog', d => { dialoghi.push(d.message()); d.dismiss(); });
  await page.evaluate(() => { location.hash = 'compiti'; }); await page.waitForSelector('.cp-q-in', { timeout: 15000 });
  ok(await page.locator('.cp-vuoto').count() === 1, 'manca lo stato vuoto');
  await page.fill('.cp-q-in', 'Mandare il preventivo a Bianchi oggi alle 23:59 !alta #clienti');
  const ant = await page.locator('.cp-ant').innerText(); ok(/oggi alle 23:59/.test(ant) && /priorità alta/.test(ant) && /#clienti/.test(ant), 'anteprima: ' + ant);
  await page.press('.cp-q-in', 'Enter'); await page.waitForSelector('.cp-card');
  await page.fill('.cp-q-in', 'Rinnovare la PEC venerdì'); await page.press('.cp-q-in', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('.cp-card').length === 2);
  const g = await page.evaluate(() => [...document.querySelectorAll('.cp-gr')].map(x => [x.querySelector('h3').firstChild.textContent, [...x.querySelectorAll('.cp-card b')].map(b => b.textContent)]));
  ok(g[0][0] === 'Oggi' && g[0][1][0] === 'Mandare il preventivo a Bianchi', 'gruppi: ' + JSON.stringify(g));
  ok(await page.locator('.cp-card.prio-alta').count() === 1, 'la priorità alta non si vede');
  ok(await page.waitForFunction(() => document.querySelector('.tw-btn[data-id="compiti"]')?.dataset.n === '1', null, { timeout: 5000 }).then(() => true, () => false), 'il numero sul pulsante Compiti non è 1');
  // dettaglio: «In attesa» chiede il motivo in una finestra dell'app
  await page.locator('.cp-card', { hasText: 'PEC' }).click(); await page.waitForSelector('.cp-det');
  await page.locator('.cp-sb', { hasText: 'In attesa' }).click(); await page.waitForSelector('.cp-ask-t');
  await page.fill('.cp-ask-t', 'codice del gestore'); await page.locator('.cp-ask .btn.primary').click();
  await page.waitForFunction(() => /In attesa di: codice del gestore/.test(document.querySelector('.cp-det')?.innerText || ''));
  await page.locator('.cp-det .btn', { hasText: 'Chiudi' }).click(); await page.waitForTimeout(300);
  // fatto con un clic sul cerchio: va nell'archivio
  await page.locator('.cp-card', { hasText: 'preventivo' }).locator('.cp-fatto').click(); await page.waitForTimeout(400);
  await page.locator('.cp-tab', { hasText: 'Archivio' }).click(); await page.waitForTimeout(200);
  ok(/preventivo/.test(await page.locator('.cp-elenco').innerText()), 'il compito fatto non è nell’archivio');
  // eliminare chiede conferma (finestra dell'app) e funziona
  await page.locator('.cp-card', { hasText: 'preventivo' }).click(); await page.waitForSelector('.cp-det');
  await page.locator('.cp-det .btn', { hasText: 'Elimina' }).click(); await page.waitForSelector('.cp-ask .btn.danger'); await page.locator('.cp-ask .btn.danger').click();
  await page.waitForTimeout(500);
  ok(!/preventivo/.test(await page.locator('.cp-elenco').innerText()), 'il compito non è stato eliminato');
  ok(!dialoghi.length, 'finestre del browser: ' + dialoghi.join(' | '));
  await page.waitForTimeout(800); await page.reload(); await page.waitForSelector('.cp-q-in');
  await page.locator('.cp-tab', { hasText: 'Il mio lavoro' }).click();
  ok(/Rinnovare la PEC/.test(await page.locator('.cp-elenco').innerText()), 'dopo il ricaricamento il compito non c’è più');
});
test('Compiti: il modulo completo è quello di base (niente «Con i dettagli»): scadenza, priorità, etichette e descrizione dai campi; poi si svuota', async b => {
  const { page } = await open(b, 'desk1280');
  await page.evaluate(() => { location.hash = 'compiti'; }); await page.waitForSelector('.cp-nf');
  ok(!(await page.locator('.cp-nuovo .btn', { hasText: 'Con i dettagli' }).count()), 'c’è ancora il pulsante «Con i dettagli»');
  for (const s of ['input[type=date]', 'input[type=time]', 'select[aria-label="Priorità"]', 'select[aria-label="Si ripete"]', 'input[aria-label="Etichette"]', 'textarea']) ok(await page.locator('.cp-nf ' + s).isVisible(), 'campo non visibile: ' + s);
  await page.fill('.cp-q-in', 'Rinnovare la PEC #studio'); await page.fill('.cp-nf input[type=date]', '2030-01-15'); await page.selectOption('.cp-nf select[aria-label="Priorità"]', 'alta');
  await page.fill('.cp-nf input[aria-label="Etichette"]', 'fisco'); await page.fill('.cp-nf textarea', 'chiamare il gestore');
  await page.locator('.cp-nf-ok').click(); await page.waitForSelector('.cp-card');
  const c = await page.evaluate(async () => (await file360.Compiti.lista())[0]);
  ok(c.titolo === 'Rinnovare la PEC' && c.scadenza === '2030-01-15' && c.priorita === 'alta' && c.tag.join() === 'studio,fisco' && c.descr === 'chiamare il gestore', 'compito salvato: ' + JSON.stringify(c));
  ok(await page.inputValue('.cp-nf input[type=date]') === '' && await page.inputValue('.cp-nf textarea') === '' && await page.inputValue('.cp-q-in') === '', 'il modulo non si è svuotato');
  ok(!page.errs.length, 'errori: ' + page.errs.join(' | '));
});
test('PDF in PowerPoint: una diapositiva per pagina, pacchetto valido, testo modificabile (e nelle note con «Pagine identiche»)', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'pdfppt', ['contratto.pdf']); await page.waitForSelector('.tool .btn-run');
  const get = async () => {
    await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
    const buf = require('fs').readFileSync(await dl.path()); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    return page.evaluate(async b64 => { const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); const slides = Object.keys(z.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length; const s1 = await z.file('ppt/slides/slide1.xml').async('string'); const note = await z.file('ppt/notesSlides/notesSlide1.xml')?.async('string'); return { slides, ct: !!z.file('[Content_Types].xml'), boxes: (s1.match(/txBox="1"/g) || []).length, title: /<a:t>Contratto di fornitura n\. 145\/2026<\/a:t>/.test(s1) && /b="1"/.test(s1), pic: /<p:pic>/.test(s1), note: /Contratto di fornitura/.test(note || '') }; }, buf.toString('base64'));
  };
  const r = await get(); ok(r.slides === 3 && r.ct && r.boxes >= 5 && r.title && r.pic, JSON.stringify(r));
  await page.locator('.tool .seg button', { hasText: 'Pagine identiche' }).click();
  const r2 = await get(); ok(r2.slides === 3 && r2.boxes === 0 && r2.note, JSON.stringify(r2));
});
test('PDF in testo e HTML: paragrafi e titoli nell’ordine, anche da una scansione', async b => {
  const { page } = await open(b, 'desk1280');
  for (const [f, want] of [['contratto.pdf', /Contratto di fornitura[\s\S]*Il presente contratto/], ['scansione-firma.pdf', /\w{4,}/]]) {
    await page.evaluate(() => { try { file360.Flow.close(); } catch { } location.hash = ''; }); await page.waitForTimeout(150);
    await openTool(page, 'pdftesto', [f]); await page.waitForFunction(() => document.querySelectorAll('.pt-prev p, .pt-prev h3').length > 1, null, { timeout: 120000 });
    const t = await page.locator('.pt-prev').innerText(); ok(want.test(t), f + ': ' + t.slice(0, 120));
  }
});
test('Commenti e note: evidenziatura agganciata alle parole e nota, annotazioni vere con commento e riepilogo', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'annota', ['contratto.pdf']); await page.waitForSelector('.tool .v-canvas'); await page.waitForTimeout(1200);
  const box = await page.locator('.tool .v-overlay').boundingBox(); const k = await page.evaluate(() => file360.Viewer.current.cur);
  await page.mouse.move(box.x + 60 * k, box.y + 50 * k); await page.mouse.down(); await page.mouse.move(box.x + 330 * k, box.y + 66 * k, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400);
  await page.locator('.an-list textarea').first().fill('Controllare il numero');
  await page.locator('.an-modes button', { hasText: 'Nota' }).click(); await page.mouse.click(box.x + 400 * k, box.y + 130 * k); await page.waitForTimeout(300);
  await page.locator('.an-list textarea').last().fill('Da rivedere');
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const zip = require('fs').readFileSync(await dl.path()).toString('base64');
  const r = await page.evaluate(async z64 => { const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(z64), c => c.charCodeAt(0))); const pdfName = Object.keys(z.files).find(n => /\.pdf$/.test(n)), txtName = Object.keys(z.files).find(n => /\.txt$/.test(n));
    const d = await file360.pdfDocument({ data: await z.file(pdfName).async('uint8array') }).promise; const a = await (await d.getPage(1)).getAnnotations();
    return { a: a.map(x => [x.subtype, x.contentsObj?.str]), sum: await z.file(txtName).async('string') }; }, zip);
  ok(JSON.stringify(r.a) === JSON.stringify([['Highlight', 'Controllare il numero'], ['Text', 'Da rivedere']]), JSON.stringify(r.a));
  ok(/«Contratto di fornitura n\. 145\/2026»/.test(r.sum), r.sum.slice(0, 200));
});
const ctOpen = async (page, files = []) => {
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
  if (files.length) await openTool(page, 'contratto', files); else { await page.evaluate(() => { location.hash = '#contratto'; }); await page.waitForSelector('.dz-nofile'); await page.click('.dz-nofile'); }
  await page.waitForSelector('.ct-side .ct-sec', { timeout: 30000 });
};
const ctFill = async (page, path, v) => { const l = page.locator(`[data-path="${path}"] input, [data-path="${path}"] textarea`).first(); await l.fill(v); await l.dispatchEvent('blur'); };
const ctSec = (page, id) => page.evaluate(id => { const d = document.querySelector(`.ct-sec[data-sec="${id}"]`); if (d && !d.open) d.querySelector('summary').click(); }, id);
async function ctCompila(page) {
  await ctFill(page, 'A.0.nome', 'Mario'); await ctFill(page, 'A.0.cognome', 'Rossi'); await ctFill(page, 'A.0.cf', 'RSSMRA80A01H501U'); await page.waitForTimeout(250);
  await ctFill(page, 'A.0.luogoN', 'Roma'); await ctFill(page, 'A.0.comune', 'Roma'); await ctFill(page, 'A.0.indirizzo', 'via Appia 10');
  await ctSec(page, 'B'); await ctFill(page, 'B.0.nome', 'Lucia'); await ctFill(page, 'B.0.cognome', 'Bianchi'); await ctFill(page, 'B.0.cf', 'BNCLCU90E52L219C'); await page.waitForTimeout(250);
  await ctFill(page, 'B.0.luogoN', 'Torino'); await ctFill(page, 'B.0.comune', 'Torino'); await ctFill(page, 'B.0.indirizzo', 'corso Francia 5');
  await ctSec(page, 'imm'); await ctFill(page, 'imm.comune', 'Roma'); await ctFill(page, 'imm.indirizzo', 'via Tuscolana 100'); await ctFill(page, 'imm.descr', 'ingresso, soggiorno, cucina, due camere e bagno');
  await ctFill(page, 'imm.cat.foglio', '123'); await ctFill(page, 'imm.cat.part', '456'); await ctFill(page, 'imm.cat.sub', '7'); await ctFill(page, 'imm.cat.categoria', 'A/2');
  await page.selectOption('[data-path="imm.ape.classe"] select', 'D');
  await ctSec(page, 'dur'); await ctFill(page, 'dur.inizio', '2027-02-01');
  await ctSec(page, 'can'); await ctFill(page, 'can.mensile', '750'); await ctFill(page, 'can.iban', 'IT60X0542811101000000123456'); await ctFill(page, 'can.intestatario', 'Mario Rossi');
  await ctSec(page, 'spese'); await ctFill(page, 'spese.acconto', '60');
  await ctSec(page, 'firma'); await ctFill(page, 'firma.luogo', 'Roma'); await page.waitForTimeout(400);
}
test('Contratto: i dati obbligatori guidano, il codice fiscale compila nascita e titolo, il tipo cambia il testo', async b => {
  const { page } = await open(b, 'desk1280'); await ctOpen(page);
  ok(/Da compilare: \d+ dati obbligatori/.test(await page.locator('.ct-status').innerText()), 'manca lo stato dei dati da compilare');
  await ctCompila(page);
  const r = await page.evaluate(() => ({ status: document.querySelector('.ct-status').innerText, dataN: document.querySelector('[data-path="A.0.dataN"] input').value, sesso: document.querySelector('[data-path="A.0.sesso"] select').value, txt: document.querySelector('.ct-paper').innerText }));
  ok(/Dati obbligatori completi/.test(r.status), r.status.slice(0, 160)); ok(r.dataN === '1980-01-01' && r.sesso === 'M', 'il codice fiscale non ha compilato nascita e titolo: ' + r.dataN + ' ' + r.sesso);
  ok(/euro 9\.000,00 \(novemila\/00\)/.test(r.txt) && /il sig\. Mario Rossi, nato a Roma \(RM\) il 1° gennaio 1980/.test(r.txt), 'testo del contratto inatteso');
  await ctSec(page, 'tipo'); await page.locator('.ct-type', { hasText: 'Comodato' }).click(); await page.waitForTimeout(300);
  const c = await page.evaluate(() => document.querySelector('.ct-paper').innerText);
  ok(/COMODATO D’USO GRATUITO/.test(c) && /essenzialmente gratuito/.test(c) && !/Canone e pagamento/.test(c), 'il comodato non ha cambiato il testo');
  // codice fiscale sbagliato: errore accanto al campo dopo averlo lasciato
  await ctSec(page, 'B'); await ctFill(page, 'B.0.cf', 'BNCLCU90E52L219X'); await page.waitForTimeout(250);
  ok(/non valido/.test(await page.locator('[data-path="B.0.cf"] .ct-e').innerText()), 'nessun errore per il codice fiscale sbagliato');
});
test('Contratto: un articolo si modifica e si ripristina, una clausola facoltativa compare, la bozza resta dopo il ricaricamento', async b => {
  const { page } = await open(b, 'desk1280'); await ctOpen(page); await ctCompila(page);
  const art = page.locator('.paper-art[data-key="consegna"]'); await art.hover(); await art.locator('button', { hasText: 'Modifica' }).click();
  await page.locator('.paper-art.editing textarea').fill('Testo concordato a mano tra le parti.'); await page.locator('.paper-art.editing button', { hasText: 'Salva il testo' }).click(); await page.waitForTimeout(300);
  ok(/Testo concordato a mano tra le parti\./.test(await page.locator('.paper-art[data-key="consegna"]').innerText()) && await page.locator('.paper-art.edited').count() === 1, 'la modifica dell’articolo non è entrata');
  await ctSec(page, 'cl'); await page.locator('[data-path="cl.fumo.on"]').click(); await page.waitForTimeout(300);
  ok(/Divieto di fumo/.test(await page.locator('.ct-paper').innerText()), 'la clausola facoltativa non compare');
  await page.reload(); await page.waitForSelector('.dz-nofile', { timeout: 30000 }); await page.click('.dz-nofile'); await page.waitForSelector('.ct-paper');
  const t = await page.locator('.ct-paper').innerText();
  ok(/Testo concordato a mano/.test(t) && /Divieto di fumo/.test(t) && /Ho ripreso la bozza/.test(await page.locator('.ct-banner').innerText()), 'la bozza non è stata ripresa');
  const a2 = page.locator('.paper-art[data-key="consegna"]'); await a2.hover(); await a2.locator('button', { hasText: 'Modifica' }).click(); await page.locator('.paper-art.editing button', { hasText: 'Ripristina' }).click(); await page.waitForTimeout(300);
  ok(/dichiara di aver visitato/.test(await page.locator('.paper-art[data-key="consegna"]').innerText()), 'il ripristino del testo automatico non funziona');
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Contratto: dalla visura catastale si compilano dati catastali, pertinenze e proprietari', async b => {
  const { page } = await open(b, 'desk1280'); await ctOpen(page, ['visura-catastale.pdf']);
  await page.waitForFunction(() => document.querySelector('[data-path="imm.cat.foglio"] input')?.value, null, { timeout: 60000 });
  const r = await page.evaluate(() => { const v = p => document.querySelector(`[data-path="${p}"] input`)?.value; return [v('imm.comune'), v('imm.cat.foglio'), v('imm.cat.part'), v('imm.cat.sub'), v('imm.cat.categoria'), v('A.0.cognome'), v('A.0.nome'), document.querySelectorAll('[data-path$=".tipo"][data-path^="imm.pert."]').length]; });
  ok(r[0] === 'Roma' && r[1] === '123' && r[2] === '456' && r[3] === '7' && r[4] === 'A/2' && r[5] === 'Rossi' && r[6] === 'Mario' && r[7] >= 1, JSON.stringify(r));
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Contratto: una visura del Catasto Terreni porta all’affitto di fondo rustico con i terreni compilati', async b => {
  const { page } = await open(b, 'desk1280'); await ctOpen(page, ['visura-terreni.pdf']);
  await page.waitForFunction(() => document.querySelector('[data-path="fondo.terreni.2.part"] input')?.value, null, { timeout: 60000 });
  const r = await page.evaluate(() => { const v = p => document.querySelector(`[data-path="${p}"] input`)?.value; return { tipo: document.querySelector('input[name="ct-tipo"]:checked')?.value, t: [0, 1, 2].map(i => [v(`fondo.terreni.${i}.foglio`), v(`fondo.terreni.${i}.part`), v(`fondo.terreni.${i}.sup`), v(`fondo.terreni.${i}.qualita`), v(`fondo.terreni.${i}.rd`)].join('/')), own: v('A.0.cognome'), txt: document.querySelector('.ct-paper').innerText }; });
  ok(r.tipo === 'fondo' && r.t[0] === '12/34/1,5000/seminativo/10,50' && r.t[2] === '13/101/2,0540/vigneto/95,40' && r.own === 'Verdi', JSON.stringify(r).slice(0, 300));
  ok(/superficie complessiva di ettari 4,304/.test(r.txt) && /AFFITTO DI FONDO RUSTICO/i.test(r.txt), 'testo del contratto senza i terreni: ' + (r.txt.match(/superficie complessiva[^;.]*/) || [r.txt.slice(0, 200)])[0]);
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Contratto: dal codice fiscale anche luogo e provincia di nascita; il Comune porta la provincia; intestatario e luogo della firma proposti finché non si cambiano', async b => {
  const { page } = await open(b, 'desk1440'); await ctOpen(page);
  ok(await page.evaluate(() => [...document.querySelectorAll('.ct-chip.bad, .ct-sline.bad, .ct-warn li, [aria-invalid="true"]')].filter(e => e.getClientRects().length).length) === 0, 'allarmi rossi prima di iniziare');
  await ctFill(page, 'A.0.nome', 'Mario'); await ctFill(page, 'A.0.cognome', 'Rossi'); await ctFill(page, 'A.0.cf', 'RSSMRA80A01H501U'); await page.waitForTimeout(300);
  const v = p => page.evaluate(p => document.querySelector(`[data-path="${p}"] input, [data-path="${p}"] select`)?.value, p);
  ok(await v('A.0.luogoN') === 'Roma' && await v('A.0.provN') === 'RM' && await v('A.0.dataN') === '1980-01-01', 'nascita dal codice fiscale: ' + [await v('A.0.luogoN'), await v('A.0.provN')]);
  await ctFill(page, 'A.0.comune', 'torino'); await page.waitForTimeout(200);
  ok(await v('A.0.comune') === 'Torino' && await v('A.0.prov') === 'TO', 'provincia dal Comune: ' + [await v('A.0.comune'), await v('A.0.prov')]);
  ok(await v('can.intestatario') === 'Mario Rossi', 'intestatario non proposto: ' + await v('can.intestatario'));
  await ctFill(page, 'imm.comune', 'Milano'); await page.waitForTimeout(200);
  ok(await v('firma.luogo') === 'Milano' && await v('imm.prov') === 'MI', 'luogo della firma o provincia non proposti');
  await ctFill(page, 'firma.luogo', 'Roma'); await ctFill(page, 'imm.comune', 'Napoli'); await page.waitForTimeout(200);
  ok(await v('firma.luogo') === 'Roma', 'il luogo della firma scritto a mano è stato cambiato');
  // un dato scritto male si segnala accanto al campo
  await ctFill(page, 'A.0.cap', '123'); await page.waitForTimeout(200);
  ok(/5 cifre/.test(await page.locator('[data-path="A.0.cap"] .ct-e').innerText()), 'CAP sbagliato non segnalato');
  ok(page.errs.length === 0, page.errs.join(' | '));
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Contratto: un clic su un dato mancante nell’anteprima porta al suo campo; al telefono «Anteprima» e «Dati» sono a un tocco', async b => {
  { const { page } = await open(b, 'desk1440'); await ctOpen(page);
    for (const [i, path] of [[0, 'A.0.nome'], [3, 'A.0.dataN']]) {
      await page.locator('.ct-paper mark.paper-ph').nth(i).click(); ok(await diventa(async () => await page.evaluate(() => document.activeElement?.closest('[data-path]')?.dataset.path) === path), `il segnaposto ${i} non porta a ${path}`);
    }
    await page.locator('.ct-paper mark.paper-ph', { hasText: 'importo' }).first().click(); ok(await diventa(async () => await page.evaluate(() => document.activeElement?.closest('[data-path]')?.dataset.path) === 'can.mensile'), 'l’importo non porta al canone');
    await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } }); }
  { const { page } = await open(b, 'iphone13'); await ctOpen(page);
    ok(!(await page.locator('.ct-paper').isVisible()) && await page.locator('[data-ct-vista="anteprima"]').isVisible(), 'al telefono la scheda Anteprima non c’è o il contratto è già sotto i dati');
    await page.locator('[data-ct-vista="anteprima"]').click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => { const r = document.querySelector('.ct-paper').getBoundingClientRect(); return r.top < innerHeight && r.width > 300; }), 'l’anteprima non si vede dopo il tocco');
    await page.locator('.ct-paper mark.paper-ph').first().click(); ok(await diventa(async () => await page.evaluate(() => document.activeElement?.closest('[data-path]')?.dataset.path) === 'A.0.nome' && await page.locator('[data-ct-vista="dati"][aria-pressed="true"]').count() === 1), 'dal segnaposto non torna ai dati');
    await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } }); }
});
test('Contratto: durata e deposito anche fuori dai limiti di legge con un clic consapevole; intestazione, parti e titoli si riscrivono; con «Sig.ra» il testo è al femminile', async b => {
  const { page } = await open(b, 'desk1440'); await ctOpen(page);
  const txt = () => page.locator('.ct-paper').innerText();
  await ctFill(page, 'dur.anni', '2'); await page.waitForTimeout(250);
  ok(/durata di quattro anni/.test(await txt()) && /Fuori dai limiti di legge/.test(await page.locator('[data-path="dur.anni"] .ct-e').innerText()), 'senza consenso il contratto non usa la durata di legge con l’avviso');
  await page.locator('[data-path="dur.anni"] .ct-der').click(); await page.waitForTimeout(300);
  ok(/durata di due anni/.test(await txt()), 'con «Usa comunque» la durata scelta non entra');
  await page.locator('[data-path="dur.anni"] .ct-der', { hasText: 'Torna' }).click(); await page.waitForTimeout(300);
  ok(/durata di quattro anni/.test(await txt()), '«Torna al valore di legge» non funziona');
  // intestazione e titolo di un articolo riscritti a mano
  await page.locator('.ct-paper [data-key="_titolo"]').dblclick(); await page.locator('.paper-art.editing textarea').fill('CONTRATTO DI LOCAZIONE\nscritto a mano'); await page.locator('.paper-art.editing button', { hasText: 'Salva il testo' }).click(); await page.waitForTimeout(300);
  await page.locator('.ct-paper .paper-art[data-key="oggetto"]').dblclick(); await page.locator('.paper-art.editing .paper-ti').fill('Oggetto della locazione'); await page.locator('.paper-art.editing button', { hasText: 'Salva il testo' }).click(); await page.waitForTimeout(300);
  const t = await txt();
  ok(/scritto a mano/.test(t) && /Art\. 1 – Oggetto della locazione/.test(t), 'intestazione o titolo non riscritti');
  // locatrice
  await page.selectOption('[data-path="A.0.sesso"] select', 'F'); await page.waitForTimeout(300);
  ok(/La locatrice concede in locazione/.test(await txt()) && /«locatrice»/.test(await txt()), 'il testo non passa al femminile');
  ok(page.errs.length === 0, page.errs.join(' | '));
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Contratto: «Ti aiuto io» porta al tipo giusto con poche domande', async b => {
  const { page } = await open(b, 'desk1440'); await ctOpen(page);
  for (const [risposte, tipo] of [[['Un box o un posto auto', 'Con un canone'], 'box'], [['Una casa', 'Una persona o una famiglia', 'Con un canone', 'Per pochi mesi'], 'transitorio'], [['Una casa', 'Una persona o una famiglia', 'Gratis'], 'comodato']]) {
    await page.locator('[data-ct-guida]').click();
    for (const r of risposte) await page.locator('.ct-guida button', { hasText: r }).first().click();
    await page.locator('.ct-guida [data-ct-usa]').click(); await page.waitForTimeout(200);
    ok(await page.evaluate(() => document.querySelector('input[name="ct-tipo"]:checked')?.value) === tipo, `${risposte.join(' › ')}: non è ${tipo}`);
  }
  ok(/COMODATO/.test(await page.locator('.ct-paper').innerText()), 'il testo non segue il tipo scelto');
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Contratto: si scaricano il PDF, il Word e il promemoria; con dati mancanti si avvisa e si può avere la bozza', async b => {
  const { page } = await open(b, 'desk1280'); await ctOpen(page);
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.modal .ct-dlg');
  ok(/Mancano \d+ dati obbligatori/.test(await page.locator('.modal .ct-dlg').innerText()), 'nessun avviso per i dati mancanti');
  await page.locator('.modal button', { hasText: 'Completa i dati' }).click(); ok(await diventa(async () => page.evaluate(() => document.activeElement?.closest('[data-path]')?.dataset.path === 'A.0.nome')), 'il fuoco non va al primo dato mancante');
  // la bozza con i dati mancanti si scarica davvero
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.modal .ct-dlg'); await page.locator('.modal button', { hasText: 'Scarica la bozza' }).click();
  await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  ok(/Bozza pronta/.test(await page.locator('.modal.res').innerText()), 'la bozza non si scarica'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await ctCompila(page);
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  const names = await page.locator('.modal.res').innerText();
  ok(/\.pdf/.test(names) && /\.docx/.test(names) && /Promemoria/.test(names) && /Registrazione entro il/.test(names), names.slice(0, 300));
  await page.evaluate(() => { try { localStorage.removeItem('officina-contratto'); } catch { } });
});
test('Testo scritto con l’AI?: un testo incollato da una chat mostra le prove e le evidenzia nel testo', async b => {
  const { page } = await open(b, 'desk1280'); await page.evaluate(() => { location.hash = '#rilevaai'; }); await page.waitForSelector('.dz-nofile'); await page.click('.dz-nofile'); await page.waitForSelector('.ra-ta');
  await page.fill('.ra-ta', 'Ieri sono andata al mare con mia sorella, faceva freddo ma ci siamo divertite lo stesso... poi pizza e a casa perchè era tardi.'); ok(await diventa(async () => /Nessuna prova trovata/.test(await page.locator('.ra-verd').innerText())), 'un testo spontaneo ha prodotto prove');
  await page.fill('.ra-ta', 'Certo! Ecco una versione migliorata del tuo tema.\n\n## Introduzione\nLa scuola è **fondamentale** per la crescita.\n\nSpero che questo ti sia utile! Fammi sapere se vuoi altre modifiche.'); ok(await diventa(async () => /Tracce di copia da una chat AI/.test(await page.locator('.ra-verd').innerText())), 'nessuna traccia nel testo copiato da una chat');
  ok(await page.locator('.ra-text .ra-chat').count() >= 2 && await page.locator('.ra-text .ra-markdown').count() >= 1, 'le tracce non sono evidenziate nel testo');
});
test('Testo scritto con l’AI?: lo stile di Claude è riconosciuto e i passaggi evidenziati; un testo umano no', async b => {
  const fs = require('fs'), path = require('path'); const F = f => fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'ai', f), 'utf8');
  const { page } = await open(b, 'desk1280'); await page.evaluate(() => { location.hash = '#rilevaai'; }); await page.waitForSelector('.dz-nofile'); await page.click('.dz-nofile'); await page.waitForSelector('.ra-ta');
  await page.fill('.ra-ta', F('claude-sonnet.txt')); ok(await diventa(async () => /Stile molto simile a quello di Claude/.test(await page.locator('.ra-verd').innerText())), 'testo di Claude non riconosciuto');
  ok(await page.locator('.ra-text .ra-pass').count() >= 1 && /Nelle prove su testi mai visti/.test(await page.locator('.ra-side').innerText()), 'passaggi o misure non mostrati');
  await page.fill('.ra-ta', F('costituzione.txt')); ok(await diventa(async () => /Nessuna prova trovata/.test(await page.locator('.ra-verd').innerText()) && await page.locator('.ra-text .ra-pass').count() === 0), 'testo umano segnalato');
});
test('Testo scritto con l’AI?: più file insieme, esito per ciascuno, passaggi in comune tra compiti, rapporto', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'rilevaai', ['ai/compito-a.docx', 'ai/compito-b.docx', 'ai/umano.docx', 'ai/ai-docxjs.docx']);
  await page.waitForSelector('.ra-tab', { timeout: 30000 });
  const r = await page.evaluate(() => [...document.querySelectorAll('.ra-tab tbody tr')].map(tr => tr.innerText.replace(/\s+/g, ' ')));
  ok(r.length === 4 && /compito-a.*Nessuna prova.*\d+% con «compito-b/.test(r[0]) && /ai-docxjs.*Prove certe/.test(r[3]) && /umano.*Nessuna prova.*—/.test(r[2]), JSON.stringify(r));
  ok(await page.locator('.ra-text .ra-comune').count() === 1, 'il passaggio in comune non è evidenziato');
  await page.locator('.ra-tab tbody tr').nth(3).click(); await page.waitForTimeout(200);
  ok(/docx\.js/.test(await page.locator('.ra-list').innerText()), 'la prova del file creato con docx.js non è spiegata');
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  ok(/Rapporto verifica AI\.pdf/.test(await page.locator('.modal.res').innerText()), 'il rapporto non si scarica');
});
test('errore d’apertura scritto anche nel riquadro del file, con le azioni', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'comprimi', ['rotto.pdf']); await page.waitForSelector('.dropzone .dz-err', { timeout: 15000 });
  ok(await page.locator('.dropzone .dz-err .btn').count() >= 1, 'nessuna azione nel riquadro');
});
test('menu: ogni voce ha un nome visibile e le azioni funzionano (Cerca apre la ricerca)', async b => {
  const { page } = await open(b, 'desk1280');
  await page.click('#menu-btn'); await page.waitForSelector('.drawer.open'); await page.waitForTimeout(300);
  const mute = await page.evaluate(() => [...document.querySelectorAll('.drawer button, .drawer a')].filter(x => x.offsetParent && !(x.innerText.trim() || x.getAttribute('aria-label'))).length);
  ok(mute === 0, mute + ' voci senza nome');
  await page.locator('.drawer .dr-row', { hasText: 'Cerca uno strumento' }).click(); ok(await diventa(async () => page.evaluate(() => !!document.querySelector('#cmd-dialog:not([hidden]), .cmd, .scrim .cmd-input, .cmd-input'))), 'la ricerca non si apre');
});
test('nessun errore JavaScript nel giro completo (home → 6 strumenti → pagine di lavoro)', async b => {
  const { page } = await open(b, 'desk1280');
  for (const id of ['comprimi', 'unisci', 'oscura', 'numeri', 'moduli', 'fatture']) { await openTool(page, id); await idle(page, 30000); await page.waitForTimeout(500); }
  for (const pg of ['progetti', 'ricette', 'attivita', '']) { await page.evaluate(i => { location.hash = i; }, pg); await page.waitForTimeout(500); }
  ok(page.errs.length === 0, page.errs.slice(0, 3).join(' | '));
});
test('Compila al telefono: il campo del foglio ha un nome accessibile (il nome del campo)', async b => {
  const { page } = await open(b, 'iphone13');
  await openTool(page, 'moduli', ['modulo.pdf']); await idle(page); await page.waitForTimeout(800);
  await page.locator('.v-overlay .fi').first().click(); await page.waitForSelector('.fsheet .fs-in');
  const r = await page.evaluate(() => { const i = [...document.querySelectorAll('.fsheet .fs-in')].find(x => x.isConnected); const id = i.getAttribute('aria-labelledby'); return { id, txt: id && document.getElementById(id)?.textContent.trim() }; });
  ok(r.id && r.txt && r.txt.length > 1, JSON.stringify(r));
});
test('Unisci: «Sposta il file dopo» lascia il fuoco sullo stesso file e annuncia la nuova posizione', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'unisci'); await idle(page); await page.waitForSelector('.pg-f'); await page.waitForTimeout(500);
  const name = await page.locator('.pg-f .pg-f-n').first().textContent();
  await page.locator('.pg-f [aria-label="Sposta il file dopo"]').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const r = await page.evaluate(() => ({ tag: document.activeElement.tagName, lab: document.activeElement.getAttribute('aria-label'), file: document.activeElement.closest('.pg-f')?.querySelector('.pg-f-n')?.textContent, say: document.getElementById('sr-say')?.textContent }));
  ok(r.tag === 'BUTTON' && /Sposta il file/.test(r.lab) && r.file === name, JSON.stringify(r));
  ok(r.say && r.say.includes(name) && /posizione 2 di 2/.test(r.say), 'annuncio: ' + r.say);
});
test('Unisci con un file rotto fra quelli buoni: l’avviso dice quale file è stato escluso', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'unisci', ['contratto.pdf', 'rotto.pdf', 'appunti-2.pdf']); await idle(page); await page.waitForTimeout(600);
  const t = await page.locator('#toasts .toast.error').first().textContent().catch(() => '');
  ok(/rotto\.pdf/.test(t) && /non è stato aggiunto/.test(t), 'avviso: ' + t);
  // nella vista Pagine: i due file buoni nell'elenco dei file, con tutte le loro pagine (contratto 3 + appunti 2)
  ok(await page.locator('.pg-f').count() === 2 && await page.locator('.pg-cards .card').count() === 5, 'file buoni non tutti presenti');
});
test('telefono: le barre di comandi di Oscura e Compila hanno una parola sotto ogni icona', async b => {
  for (const [id, f] of [['oscura', 'contratto.pdf'], ['moduli', 'modulo.pdf']]) {
    const { page } = await open(b, 'iphoneSE'); await openTool(page, id, [f]); await idle(page); await page.waitForTimeout(800);
    const mute = await page.evaluate(() => [...document.querySelectorAll('.v-bar .tbtn')].filter(x => x.offsetParent && !x.innerText.trim()).map(x => x.title));
    ok(!mute.length, id + ': icone mute ' + mute.join(', '));
  }
});
test('Oscura al telefono: dopo la ricerca la pagina resta ferma in alto coi dati in vista e l’elenco le sale sotto, col fuoco sul titolo', async b => {
  const { page } = await open(b, 'iphoneSE'); await openTool(page, 'oscura', ['contratto.pdf']); await idle(page); await page.waitForTimeout(600);
  await page.click('.btn-run'); await page.waitForSelector('.pii-title', { timeout: 30000 }); const r = await quando(() => page.evaluate(() => { const q = s => document.querySelector(s).getBoundingClientRect(), m = q('.ws-main.vw'), c = q('.rcand'), t = q('.pii-title'), f = q('.side-foot'); return { testo: document.querySelector('.pii-title').textContent, ferma: Math.abs(m.top) < 2, dato: c.top > q('.v-bar').bottom && c.bottom < q('.v-float').top, elenco: t.top >= m.bottom && t.bottom < f.top, fuoco: document.activeElement.classList.contains('pii-title') }; }), r => /dati? trovat/.test(r.testo) && r.ferma && r.dato && r.elenco && r.fuoco);
  ok(/dati? trovat/.test(r.testo) && r.ferma && r.dato && r.elenco && r.fuoco, JSON.stringify(r));
});
test('Oscura col telefono in orizzontale: il conto dei dati trovati è sopra la pagina e porta all’elenco', async b => {
  const { page } = await open(b, 'iphoneSE'); await page.setViewportSize({ width: 667, height: 375 }); await openTool(page, 'oscura', ['contratto.pdf']); await idle(page); await page.waitForTimeout(600);
  await page.click('.btn-run'); await page.waitForSelector('.pii-jump:not([hidden])', { timeout: 30000 }); await page.waitForTimeout(400);
  const r = await page.evaluate(() => { const j = document.querySelector('.pii-jump'), v = document.querySelector('.ws-main.vw .viewer'); return { txt: j.textContent, above: j.getBoundingClientRect().bottom <= v.getBoundingClientRect().top + 1 }; });
  ok(/dati? trovat/.test(r.txt) && r.above, JSON.stringify(r));
  await page.click('.pii-jump'); ok(await diventa(async () => page.evaluate(() => { const r = document.querySelector('.pii').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })), 'elenco non in vista');
});
test('Compila sul computer: l’aiuto lungo è chiuso e si apre a richiesta', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'moduli', ['modulo.pdf']); await idle(page);
  // il pannello arriva quando i campi del modulo sono stati cercati: si aspetta lui, non un tempo fisso
  await page.waitForSelector('.review-how-d', { state: 'attached', timeout: 30000 }).catch(() => {});
  const seg = page.locator('button', { hasText: 'Controlla i campi' }).first(); if (await seg.count()) await seg.click();
  const d = page.locator('.review-how-d'); ok(await diventa(async () => await d.count() === 1), 'aiuto non trovato');
  ok(!(await d.evaluate(e => e.open)), 'aiuto aperto di partenza');
});
test('computer: l’avviso d’errore non copre barre, pannello né pulsante principale', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'unisci', ['contratto.pdf', 'rotto.pdf', 'appunti-2.pdf']); await idle(page); await page.waitForTimeout(700);
  // barre (intestazione, barra del documento, barra degli strumenti), menu degli strumenti, pannello e pulsante principale;
  // il contenuto che scorre nella colonna del documento (le schede dei file) può passare sotto l'avviso
  const hits = await page.evaluate(() => { const t = document.querySelector('#toasts .toast'); const r = t.getBoundingClientRect(); return [...document.querySelectorAll('.tool button, .tool input, .side-scroll, .toolbar, .toolhead')].filter(el => !t.contains(el) && !el.closest('.ws-main')).filter(el => { const q = el.getBoundingClientRect(); return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map(el => el.className); });
  ok(!hits.length, 'coperti: ' + hits.join(', '));
});
test('Organizza: Alt+freccia sposta la pagina col fuoco fino in fondo; il fuoco resta e la posizione si annuncia', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'ordina', ['contratto.pdf']); await idle(page); await page.waitForTimeout(600);
  await page.locator('.card [aria-label="Ruota a sinistra"]').first().focus();
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Alt+ArrowRight'); await page.waitForTimeout(250); }
  const r = await page.evaluate(() => ({ f: document.activeElement.getAttribute('aria-label'), say: document.getElementById('sr-say').textContent, ord: [...document.querySelectorAll('.card .page-label')].map(x => x.textContent).join() }));
  ok(r.f === 'Ruota a sinistra' && /posizione 3 di 3/.test(r.say) && r.ord === 'Originale 2,Originale 3,Originale 1', JSON.stringify(r));
});
test('Compila al telefono: tutti i comandi della barra dentro lo schermo (anche a 320 px)', async b => {
  for (const v of ['iphone13', 'iphoneSE', 'w320']) { const { page } = await open(b, v); await openTool(page, 'moduli', ['modulo.pdf']); await idle(page); await page.waitForTimeout(600);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.v-tools-in .tbtn')].filter(x => x.offsetParent).filter(x => { const q = x.getBoundingClientRect(); return q.right > innerWidth + 0.5 || q.left < 0 || q.width < 40 || x.scrollWidth > x.clientWidth + 1; }).map(x => x.innerText));
    ok(!cut.length, v + ': tagliati ' + cut.join(', ')); }
});
test('Oscura col telefono in orizzontale: «Vedi l’elenco» porta anche il fuoco sul titolo dell’elenco', async b => {
  const { page } = await open(b, 'iphoneSE'); await page.setViewportSize({ width: 667, height: 375 }); await openTool(page, 'oscura', ['contratto.pdf']); await idle(page); await page.waitForTimeout(600);
  await page.click('.btn-run'); await page.waitForSelector('.pii-jump:not([hidden])', { timeout: 30000 }); await page.click('.pii-jump'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => document.activeElement.classList.contains('pii-title')), 'fuoco altrove');
});
test('miniature: «Ingrandisci» apre la pagina grande, le frecce passano alle altre, Esc chiude e il fuoco torna', async b => {
  for (const [id, f] of [['ordina', ['contratto.pdf']], ['unisci', ['contratto.pdf', 'appunti-2.pdf']], ['dividi', ['contratto.pdf']]]) {
    const { page } = await open(b, 'desk1440'); await openTool(page, id, f); await idle(page);
    // nello spazio di lavoro lo strumento arriva dopo il menu: si aspettano le schede, non un tempo fisso
    await page.waitForFunction(() => document.querySelectorAll('.card-look').length >= 2, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(300);
    ok(await page.locator('.card-look').count() >= 2, id + ': pulsanti mancanti');
    await page.locator('.card-look').first().focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.pl-modal .pl-cv', { timeout: 10000 });
    const r = await page.evaluate(() => ({ role: document.querySelector('.pl-modal').getAttribute('role'), w: parseFloat(document.querySelector('.pl-cv').style.width), t: document.querySelector('.pl-t').textContent, sel: document.querySelectorAll('.card.sel').length }));
    ok(r.role === 'dialog' && r.w > 400 && r.sel === 0, id + ' ' + JSON.stringify(r));
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); ok((await page.textContent('.pl-t')) !== r.t, id + ': la freccia non cambia pagina');
    await page.keyboard.press('+'); await page.waitForTimeout(300); ok(/150%/.test(await page.textContent('.pl-z')), id + ': zoom');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(!(await page.locator('.pl-modal').count()) && await page.evaluate(() => document.activeElement.classList.contains('card-look')), id + ': chiusura/fuoco');
  }
});
test('Migliora › ritaglio a mano: si trascina anche un lato intero (su e giù, destra e sinistra), anche con le frecce', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'migliora', ['foto-documento.jpg']); await idle(page, 30000); await page.waitForTimeout(1200);
  await page.locator('.btn', { hasText: 'Ritaglio' }).first().click(); await page.waitForSelector('.mg-s');
  ok(await page.locator('.mg-s').count() === 4, 'prese dei lati');
  const ys = () => page.evaluate(() => [...document.querySelectorAll('.mg-h')].map(d => [parseFloat(d.style.left), parseFloat(d.style.top)]));
  const a = await ys(); const bb = await page.locator('.mg-s').nth(0).boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x + bb.width / 2 + 25, bb.y + bb.height / 2 + 30, { steps: 5 }); await page.mouse.up();
  const c = await ys();
  ok(c[0][1] > a[0][1] + 1 && Math.abs(c[0][1] - c[1][1] - (a[0][1] - a[1][1])) < 0.01 && c[0][0] === a[0][0] && c[2][1] === a[2][1], 'lato in alto: ' + JSON.stringify([a, c]));
  await page.locator('.mg-s').nth(3).focus(); await page.keyboard.press('Shift+ArrowRight'); const d = await ys();
  ok(d[3][0] > c[3][0] && d[0][0] > c[0][0] && d[1][0] === c[1][0], 'lato sinistro con le frecce');
});
test('Ricette: i file trascinati sopra una ricetta la eseguono', async b => {
  const { page } = await open(b, 'desk1440'); await page.evaluate(() => { location.hash = 'ricette'; }); await page.waitForSelector('.rc'); await page.waitForTimeout(300);
  await page.locator('.rc-t', { hasText: 'Archivio' }).first().click(); await page.locator('.rc-save').click(); await page.waitForSelector('.rc-card');
  const data = require('fs').readFileSync(fx('contratto.pdf')).toString('base64');
  const dt = await page.evaluateHandle(d => { const dt = new DataTransfer(); const bin = atob(d), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); dt.items.add(new File([u], 'contratto.pdf', { type: 'application/pdf' })); return dt; }, data);
  const card = page.locator('.rc-card').first();
  await card.dispatchEvent('dragenter', { dataTransfer: dt }); await card.dispatchEvent('dragover', { dataTransfer: dt });
  ok(await card.evaluate(e => e.classList.contains('dropping') && getComputedStyle(e.querySelector('.rc-drop')).display !== 'none'), 'nessun segnale di rilascio');
  await card.dispatchEvent('drop', { dataTransfer: dt });
  await page.waitForSelector('.scrim .modal', { timeout: 60000 });
  ok(!(await card.evaluate(e => e.classList.contains('dropping'))), 'segnale rimasto');
});
test('anteprima grande al telefono: lo scorrimento col dito e le frecce cambiano pagina; le lenti hanno nome e 44 px', async b => {
  const { page, ctx } = await open(b, 'iphone13'); await openTool(page, 'ordina', ['contratto.pdf']); await idle(page); await page.waitForTimeout(600);
  const lens = await page.$$eval('.card-look', bs => bs.map(x => [x.getAttribute('aria-label'), x.getBoundingClientRect().width]));
  ok(lens.every(([l, w]) => /\d/.test(l) && w >= 44) && new Set(lens.map(x => x[0])).size === lens.length, JSON.stringify(lens));
  await page.locator('.card-look').first().tap(); await page.waitForSelector('.pl-cv'); await page.waitForTimeout(400);
  const cdp = await ctx.newCDPSession(page); const bb = await page.locator('.pl-view').boundingBox();
  const y = bb.y + bb.height / 2, x0 = bb.x + bb.width * 0.8, x1 = bb.x + bb.width * 0.2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let k = 1; k <= 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * k / 8, y: y + k }] }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(600);
  ok((await page.textContent('.pl-pos')) === '2 di 3', 'scorrimento: ' + await page.textContent('.pl-pos'));
  await page.locator('.pl-body > .icon-btn').last().tap(); await page.waitForTimeout(500);
  ok((await page.textContent('.pl-pos')) === '3 di 3', 'freccia');
});
test('home con un documento aperto: al posto dell\'orbita il file e tutte le sue funzioni, larghe e non schiacciate', async b => {
  for (const [w, hh] of [[1500, 940], [1280, 720], [1920, 1080]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: hh } }); const page = await ctx.newPage();
    await page.goto(require('../lib').APP); await page.waitForSelector('.intent'); await page.waitForTimeout(500);
    // il PDF si apre nello spazio di lavoro; tornando alla home con il documento aperto c'è il riquadro del file
    await page.locator('.home input[type=file]').first().setInputFiles(fx('contratto.pdf')); await page.waitForSelector('.tool[data-spazio].sl-vedi', { timeout: 15000 });
    await page.evaluate(() => { location.hash = ''; }); await page.waitForSelector('.home .wb-doc', { timeout: 15000 }); await page.waitForTimeout(600);
    // le schede del file entrano e la pagina torna in cima mentre la home si ridisegna: si misura a home ferma
    await finche(page, () => { const c = [...document.querySelectorAll('.home .wb .wb-f')].find(x => x.offsetParent); return c && c.getBoundingClientRect().top < innerHeight && c.getBoundingClientRect().width >= 240; }, null, { timeout: 10000 }).catch(() => { });
    const r = await page.evaluate(() => { const wb = document.querySelector('.home .wb'), home = document.querySelector('.home .orb-work') || document.querySelector('.home'); const cards = [...wb.querySelectorAll('.wb-f')].filter(c => c.offsetParent); const hero = document.querySelector('.orb-hero'); return { wb: wb.getBoundingClientRect().width, home: home.getBoundingClientRect().width - parseFloat(getComputedStyle(home).paddingLeft) - parseFloat(getComputedStyle(home).paddingRight), narrow: cards.filter(c => c.getBoundingClientRect().width < 240).length, n: cards.length, nelCielo: !!wb.closest('.orb-hero.orb-open'), orbita: getComputedStyle(hero.querySelector('.orb-persp')).display, primo: cards[0] ? cards[0].getBoundingClientRect().top < innerHeight : false }; });
    ok(r.wb >= r.home * .93 && r.n >= 30 && r.narrow === 0 && r.nelCielo && r.orbita === 'none' && r.primo, w + ' ' + JSON.stringify(r));
    await ctx.close();
  }
});
test('file sul disco: compaiono solo le funzioni che lo accettano, per categoria; Chiudi riporta l\'orbita', async b => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  await page.goto(require('../lib').APP); await page.waitForSelector('.orb-pick'); await page.waitForTimeout(400);
  const per = await page.evaluate(() => ({ pdf: file360.Flow.compatibili([{ name: 'a.pdf', type: 'application/pdf' }]), img: file360.Flow.compatibili([{ name: 'a.jpg', type: 'image/jpeg' }]), doc: file360.Flow.compatibili([{ name: 'a.docx', type: '' }]), p7m: file360.Flow.compatibili([{ name: 'a.pdf.p7m', type: '' }]) }));
  ok(per.pdf.includes('modifica') && per.pdf.includes('oscura') && per.pdf.includes('firme') && !per.pdf.includes('immagini') && !per.pdf.includes('officepdf') && !per.pdf.includes('passa') && !per.pdf.includes('fatture'), 'pdf ' + per.pdf);
  ok(per.img.includes('immagini') && per.img.includes('ocr') && !per.img.includes('modifica'), 'img ' + per.img);
  ok(per.doc.includes('officepdf') && !per.doc.includes('comprimi'), 'docx ' + per.doc);
  ok(per.p7m.join() === 'firme', 'p7m ' + per.p7m);
  const allaHome = async () => { await page.waitForSelector('.tool[data-spazio].sl-vedi', { timeout: 15000 }); await page.evaluate(() => { location.hash = ''; }); };
  await page.locator('.orb-input').setInputFiles(fx('contratto.pdf')); await allaHome(); await page.waitForSelector('.orb-open .wb-f', { timeout: 15000 }); await page.waitForTimeout(900);
  const n = await page.locator('.wb-f').count();
  ok(n === per.pdf.length, `${n} schede per ${per.pdf.length} funzioni`);
  await page.locator('.wb-f-tab', { hasText: 'Pagine' }).click(); await page.waitForTimeout(200);
  const pag = await page.$$eval('.wb-f', e => e.map(x => x.dataset.id));
  ok(pag.includes('unisci') && !pag.includes('word'), 'pagine ' + pag);
  await page.locator('.wb-docacts button', { hasText: 'Chiudi' }).click(); await page.waitForTimeout(600);
  const via = await page.evaluate(() => ({ open: !!document.querySelector('.orb-open'), orbita: getComputedStyle(document.querySelector('.orb-persp')).display, tiles: document.querySelectorAll('.wb-f').length }));
  ok(!via.open && via.orbita !== 'none' && via.tiles === 0, 'chiudi ' + JSON.stringify(via));
  await page.locator('.orb-input').setInputFiles(fx('contratto.pdf')); await allaHome(); await page.waitForSelector('.orb-open .wb-f', { timeout: 15000 }); await page.waitForTimeout(900);
  await page.locator('.wb-f[data-id=ruota]').click(); await page.waitForSelector('.toolhead', { timeout: 15000 });
  ok(/ruota/.test(page.url()) || await page.isVisible('.toolhead'), 'apre lo strumento con il file');
  await ctx.close();
});
test('telefono: la pagina non si allarga oltre lo schermo (la barra in alto ci sta a 320 px)', async b => {
  for (const v of ['w320', 'iphoneSE', 'iphone13']) { const { page } = await open(b, v); await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ iw: innerWidth, cw: document.documentElement.clientWidth, top: document.querySelector('.topbar').scrollWidth - document.querySelector('.topbar').clientWidth }));
    ok(r.iw === r.cw && r.top <= 0, v + ' ' + JSON.stringify(r)); }
});
test('apertura animata: dura poco meno di 3 s e finisce da sola, poi la pagina è visibile', async b => {
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } }); await ctx.addInitScript(() => { window.__forceIntro = true; });
  const page = await ctx.newPage(); await page.goto(require('../lib').APP); await page.waitForSelector('#intro', { state: 'attached' });
  ok(await page.locator('#intro .in-word').count() === 1, 'manca il nome');
  await page.waitForTimeout(1200); ok(await page.locator('#intro').count() === 1, 'l’apertura finisce troppo presto');
  ok(await diventa(async () => await page.locator('#intro').count() === 0), 'l’apertura non finisce da sola');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.app')).opacity) === '1', 'pagina nascosta');
  await page.reload(); await page.waitForTimeout(400);
  ok(await page.locator('#intro').count() === 0, 'l’apertura si ripete nella stessa sessione');
  await ctx.close();
});
test('tema: segue il dispositivo e cambia con lui; senza preferenza è scuro dalle 15; la scelta col pulsante resta', async b => {
  const { page } = await open(b, 'desk1280', 'light');
  const th = () => page.evaluate(() => document.documentElement.dataset.theme);
  ok(await th() === 'light', 'non segue il chiaro');
  await page.emulateMedia({ colorScheme: 'dark' }); ok(await diventa(async () => await th() === 'dark', 10000), 'non cambia col dispositivo');
  await page.click('#theme-btn'); ok(await th() === 'light', 'il pulsante non cambia tema');
  await page.emulateMedia({ colorScheme: 'dark' }); await page.reload(); await page.waitForSelector('.intent'); ok(await th() === 'light', 'la scelta non resta');
  await page.evaluate(() => Theme.set('auto')); ok(await th() === 'dark', '«Automatico» non torna al dispositivo');
  for (const [hour, want] of [[16, 'dark'], [10, 'light']]) {
    // un dispositivo che non dichiara il tema (né chiaro né scuro)
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const p = await ctx.newPage();
    await p.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = q => /prefers-color-scheme/.test(q) ? { matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q); });
    await p.clock.install({ time: new Date(2026, 10, 13, hour, 0, 0) });
    await p.goto(require('../lib').APP); await p.waitForSelector('.intent', { timeout: 30000 }).catch(() => {}); await p.clock.runFor(1500);
    const t = await p.evaluate(() => document.documentElement.dataset.theme); ok(t === want, `alle ${hour}: ${t}`); await ctx.close();
  }
});
test('impagina: si tolgono e si riordinano le pagine, il PDF esce con quelle scelte nell’ordine scelto; ponte con Organizza', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'impagina'); await idle(page, 30000); await page.waitForSelector('.imp-pages .card');
  ok(await page.locator('.imp-pages .card').count() === 3, 'pagine non elencate');
  await page.locator('.imp-pages .card').nth(1).click(); await page.locator('.imp-pbar .btn', { hasText: 'Togli le selezionate' }).click();
  await page.locator('.imp-pages .card').nth(1).locator('[aria-label="Sposta indietro"]').click(); await page.waitForTimeout(400);
  ok(/2 pagine, 1 tolta/.test(await page.textContent('.imp-pinfo')), 'conteggio errato');
  await page.locator('.btn-run').last().click({ force: true }); await page.waitForSelector('.modal.res', { timeout: 60000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica il file' }).click()]);
  const bytes = require('fs').readFileSync(await dl.path());
  const r = await page.evaluate(async a => (await file360.loadLib(new Uint8Array(a))).getPageCount(), [...bytes]);
  ok(r === 1, 'fogli in uscita: ' + r);
  ok(bytes.length > 1000, 'PDF vuoto');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(await page.locator('.imp-more .linkish').count() === 1, 'manca il ponte verso Organizza');
  const { page: p2 } = await open(b, 'desk1440'); await openTool(p2, 'ordina'); await idle(p2, 30000);
  await p2.locator('.btn', { hasText: 'Impagina queste pagine' }).click(); await p2.waitForSelector('.imp-pages .card', { timeout: 30000 });
  ok(await p2.locator('.imp-pages .card').count() >= 1, 'Organizza non passa a Impagina');
});
test('famiglie: Organizza porta con sé Ruota, Dividi e Impagina; si passa dall’una all’altra con il documento già aperto', async b => {
  const { page } = await open(b, 'desk1440');
  await page.evaluate(() => document.querySelector('#orb-tutti').dispatchEvent(new Event('completa')));
  ok(await page.locator('.intent.tl[data-id="ruota"]').count() === 1 && await page.locator('.intent.tl[data-id="xbrl"]').count() === 1, 'in home manca un servizio della famiglia');
  await page.fill('.home-search-input', 'ruota'); await page.waitForTimeout(200);
  ok(await page.locator('.tl-w[data-id="ruota"]:not([hidden])').count() === 1, 'la ricerca «ruota» non trova Ruota');
  await page.locator('.intent.tl[data-id="ruota"]').click(); await page.waitForSelector('.tool .fam-tab.on[data-id="ruota"]');
  // con il file caricato le schede della famiglia lasciano il posto al menu degli strumenti a lato (spazio di lavoro)
  await openTool(page, 'ordina', ['contratto.pdf']); await idle(page); await page.waitForSelector('.cards .card'); await page.waitForSelector('.tool[data-spazio] .sl-menu');
  await page.locator('.sl-voce[data-id="impagina"]').click(); await page.waitForSelector('.imp-pages .card', { timeout: 30000 });
  ok(await page.locator('.tool .dropzone').count() === 0, 'passando a Impagina il documento non è stato ripreso');
  // Organizza, Ruota e Dividi sono una voce sola nel menu, «Pagine»
  ok(await page.locator('.sl-voce[data-id="dividi"], .sl-voce[data-id="ruota"]').count() === 0, 'Ruota o Dividi hanno ancora una voce a sé');
  await page.locator('.sl-voce[data-id="ordina"]').click(); await page.waitForSelector('.sl-voce[data-id="ordina"][aria-current="page"]'); await idle(page); await page.waitForTimeout(600);
  ok(await page.locator('.tool .dropzone').count() === 0 && await page.locator('.pg-cards .card').count() > 0, 'tornando a Pagine il documento non è stato ripreso');
});
test('menu: nessun testo «null»; le schede Progetti, Ricette, Attività si leggono (testo chiaro su fondo scuro)', async b => {
  for (const scheme of ['light', 'dark']) { const { page } = await open(b, 'iphone13', scheme); await page.click('#menu-btn'); await page.waitForSelector('.drawer.open'); await page.waitForTimeout(400);
    const r = await page.evaluate(() => { const d = document.querySelector('.drawer'), pg = d.querySelector('.dr-page'), lum = c => { const [r, g, b] = c.match(/\d+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; return { nul: /\bnull\b/.test(d.innerText), bg: lum(getComputedStyle(pg).backgroundColor), fg: lum(getComputedStyle(pg.querySelector('b')).color) }; });
    ok(!r.nul && r.fg - r.bg > 120, scheme + ' ' + JSON.stringify(r)); }
});
test('Modifica › casella di testo: si sposta (maniglia e frecce), cambia carattere, dimensione, grassetto e colore anche dopo averla scritta, e si riscrive', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1200);
  const info = () => page.evaluate(() => { const e = [...document.querySelectorAll('.v-overlay .it')].find(x => /Casella di prova/.test(x.textContent)); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e.querySelector('[data-p]') || e); return { x: r.x, y: r.y, size: parseFloat(cs.fontSize), font: cs.fontFamily, w: cs.fontWeight, t: e.textContent, tab: document.querySelector('.rbtab.on')?.textContent }; });
  await page.locator('.rbtab', { hasText: 'Inserisci' }).click(); await page.keyboard.press('t');
  const ov = await page.locator('.v-overlay').boundingBox(); await page.mouse.click(ov.x + 120, ov.y + ov.height * 0.12); await page.waitForTimeout(200); await page.keyboard.type('Casella di prova');
  const a = await info(); ok(a.tab === 'Testo', 'la barra non torna su Testo');
  await page.locator('.ed-box input[type=number]').fill('24'); await page.locator('.ed-box input[type=number]').press('Enter'); await page.waitForTimeout(200);
  const b2 = await info(); ok(Math.abs(b2.size / a.size - 24 / 12) < 0.15, 'dimensione mentre scrivi: ' + a.size + ' → ' + b2.size);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const g = await page.locator('.mv-grip').boundingBox(); ok(g, 'manca la maniglia per spostare');
  await page.mouse.move(g.x + 10, g.y + 10); await page.mouse.down(); await page.mouse.move(g.x + 90, g.y + 70, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200);
  const c = await info(); ok(c.x - b2.x > 60 && c.y - b2.y > 50, 'la maniglia non sposta');
  await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(150); ok((await info()).x > c.x + 5, 'le frecce non spostano');
  await page.locator('.ed-box select').selectOption({ label: 'Times New Roman' }).catch(() => page.locator('.ed-box select').selectOption({ index: 3 }));
  await page.locator('.ed-box button[aria-label=Grassetto]').click(); await page.waitForTimeout(200);
  const d = await info(); ok(/Times|serif/i.test(d.font) && +d.w >= 600, 'carattere/grassetto: ' + d.font + ' ' + d.w);
  await page.locator('.side button', { hasText: 'Modifica il testo' }).click(); await page.keyboard.press('End'); await page.keyboard.type(' bis'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok((await info()).t === 'Casella di prova bis', 'non si riscrive');
});
test('Modifica › le caselle restano libere sopra la pagina fino al salvataggio, e la nuova prende carattere, dimensione e colore della precedente', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1200);
  const info = re => page.evaluate(r => { const e = [...document.querySelectorAll('.v-overlay .it-text')].find(x => new RegExp(r).test(x.textContent)); if (!e) return null; const cs = getComputedStyle(e.querySelector('[data-p]') || e); return { ghost: e.classList.contains('ghost'), font: cs.fontFamily, size: parseFloat(cs.fontSize), color: cs.color, key: file360.Viewer.current.renderedKey }; }, re);
  await page.keyboard.press('t'); const ov = await page.locator('.v-overlay').boundingBox();
  await page.mouse.click(ov.x + 150, ov.y + 60); await page.waitForTimeout(150); await page.keyboard.type('Prima casella');
  await page.locator('.ed-box input[type=number]').fill('20'); await page.locator('.ed-box input[type=number]').press('Enter');
  await page.locator('.ed-box input[type=color]').evaluate(el => { el.value = '#c0262d'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  const a = await info('Prima casella'); ok(a && !a.ghost && a.key === 'orig', 'la casella è stata «incollata» nell’anteprima: ' + JSON.stringify(a));
  await page.keyboard.press('t'); await page.mouse.click(ov.x + 150, ov.y + 200); await page.waitForTimeout(150); await page.keyboard.type('Seconda casella'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const c = await info('Seconda casella'); ok(Math.abs(c.size - a.size) < 0.5 && c.color === a.color, 'la seconda non eredita lo stile: ' + JSON.stringify([a, c]));
  ok((await page.evaluate(() => [...document.querySelectorAll('.v-overlay .it-text')].filter(x => /Prima casella/.test(x.textContent)).length)) === 1, 'doppione');
});
test('[dicembre] Compila › modelli dell’Agenzia delle Entrate (fondo colorato, celle bianche, quadretti a stanghette): celle, codice fiscale a 16, data a 8, casella; nell’informativa nessun campo', async b => {
  const { page } = await open(b, 'desk1440');
  const r = await page.evaluate(async () => {
    const PDFLib = await file360.librerie('pdflib'), { rgb, StandardFonts } = PDFLib;
    const doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
    const ciano = rgb(0.25, 0.7, 0.85), fondo = rgb(0.86, 0.94, 0.97);
    // pagina 1: informativa a due colonne, divisa da righe lunghe sotto l'ultima riga di ogni paragrafo
    const p1 = doc.addPage([595, 842]);
    const testo = 'Il trattamento dei dati personali avviene per le finalita indicate dalla legge e con strumenti adeguati alla protezione delle informazioni.';
    for (let k = 0; k < 4; k++) {
      const y0 = 760 - k * 150;
      p1.drawText('Titolo della sezione', { x: 40, y: y0, size: 10, font });
      p1.drawText('numero ' + (k + 1) + ' del 2003', { x: 40, y: y0 - 12, size: 10, font });
      for (let r = 0; r < 6; r++) p1.drawText(r < 5 ? testo.slice(0, 78) : 'fine del paragrafo.', { x: 190, y: y0 - r * 12, size: 9, font });
      p1.drawLine({ start: { x: 40, y: y0 - 66 }, end: { x: 555, y: y0 - 66 }, thickness: 0.8, color: ciano });
    }
    // pagina 2: pannello colorato con celle bianche, etichetta piccola in alto e stanghette in basso
    const p2 = doc.addPage([595, 842]);
    p2.drawRectangle({ x: 150, y: 400, width: 420, height: 380, color: fondo });
    const cella = (x, y, w, h, et, n) => {
      p2.drawRectangle({ x, y, width: w, height: h, color: rgb(1, 1, 1) });
      p2.drawText(et, { x: x + 3, y: y + h - 7, size: 5.5, font });
      p2.drawLine({ start: { x, y }, end: { x: x + w, y }, thickness: 0.6, color: ciano });
      for (let i = 1; i < n; i++) p2.drawLine({ start: { x: x + (w * i) / n, y }, end: { x: x + (w * i) / n, y: y + (i % 3 ? 4 : 7) }, thickness: 0.5, color: ciano });
    };
    cella(165, 720, 230, 24, 'CODICE FISCALE', 16);
    cella(410, 720, 115, 24, 'DATA DI NASCITA', 8);
    cella(165, 660, 360, 24, 'COGNOME O DENOMINAZIONE', 0);
    p2.drawRectangle({ x: 165, y: 610, width: 11, height: 9, color: rgb(1, 1, 1), borderColor: ciano, borderWidth: 0.6 });
    p2.drawText('FUSIONE', { x: 182, y: 611, size: 7, font });
    const pd = await file360.pdfDocument({ data: await doc.save() }).promise;
    const { FormDetect } = await file360.carica('FormDetect');
    const f = [];
    for (const p of [1, 2]) for (const x of (await FormDetect.detectPage(pd, p, FormDetect.DEFAULTS)).fields || []) f.push({ p, type: x.type, n: x.maxLen || 0, label: x.label || '', x: Math.round(x.x), y: Math.round(x.y), w: Math.round(x.w) });
    return f;
  });
  const p1 = r.filter(x => x.p === 1), p2 = r.filter(x => x.p === 2);
  ok(!p1.length, 'nell’informativa ha trovato campi: ' + JSON.stringify(p1));
  ok(p2.some(x => x.type === 'comb' && x.n === 16 && x.w > 200), 'manca il codice fiscale a 16 caselle: ' + JSON.stringify(p2));
  ok(p2.some(x => x.type === 'comb' && x.n === 8), 'manca la data a 8 caselle: ' + JSON.stringify(p2));
  ok(p2.some(x => x.type === 'text' && /COGNOME/.test(x.label)), 'manca la cella «Cognome»: ' + JSON.stringify(p2));
  ok(p2.some(x => x.type === 'check' && /FUSIONE/.test(x.label)), 'manca la casella «Fusione»: ' + JSON.stringify(p2));
});
test('[dicembre] Word da scansione: la parola andata a capo senza trattino in una cella stretta si riunisce («RESPONSABI» ↵ «LITÀ»), due parole vere no', async b => {
  const { page } = await open(b, 'desk1440');
  const r = await page.evaluate(async () => {
    const { spezzata } = (await file360.carica('DocxOut')).DocxOut;
    const { OCRFix } = await file360.carica('OCRFix');
    await file360.librerie('lexicon');
    return [spezzata('RESPONSABI', 'LITÀ'), spezzata('delle amministrazio', 'ni'), spezzata('ESCLUSO', 'SOCIALE'), spezzata('il contratto', 'firmato'), spezzata('fine.', 'Inizio'), spezzata('RESPON', 'sabilità'), OCRFix.isWord('responsabilità')];
  });
  ok(r[6], 'il lessico non è caricato');
  ok(r[0] && r[1], 'non riunisce le parole spezzate: ' + JSON.stringify(r));
  ok(!r[2] && !r[3] && !r[4] && !r[5], 'riunisce parole che non vanno unite: ' + JSON.stringify(r));
});
test('[dicembre] Compila › modulo con pochi campi e caselle solo disegnate (riquadri bianchi su fondo tinto, trattini dal fondo): si trovano anche quelle', async b => {
  const { page } = await open(b, 'desk1440');
  // modulo sintetico nello stile dei modelli fiscali: un solo campo vero, il resto sono riquadri bianchi su fondo azzurro
  const bytes = await page.evaluate(async () => {
    const { PDFDocument, StandardFonts, rgb } = await file360.librerie('pdflib');
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), pg = d.addPage([595.28, 841.89]);
    d.getForm().createTextField('pagina').addToPage(pg, { x: 460, y: 780, width: 80, height: 18 });
    pg.drawText('Pagina n.', { x: 410, y: 785, size: 9, font: f });
    pg.drawRectangle({ x: 40, y: 420, width: 515, height: 320, color: rgb(0.85, 0.94, 0.97) });
    const box = (x, y, w, label, ticks, step) => {
      pg.drawRectangle({ x, y, width: w, height: 24, color: rgb(1, 1, 1) });
      pg.drawText(label, { x: x + 3, y: y + 17, size: 5, font: f, color: rgb(0.2, 0.2, 0.2) });
      for (let i = 1; i <= ticks; i++) pg.drawLine({ start: { x: x + i * step, y }, end: { x: x + i * step, y: y + (i % 4 ? 5 : 9) }, thickness: 0.6, color: rgb(0.3, 0.3, 0.3) });
    };
    box(60, 690, 240, 'CODICE FISCALE', 15, 15);
    box(330, 690, 120, 'DATA DI NASCITA', 7, 15);
    box(60, 640, 470, 'INDIRIZZO COMPLETO', 0, 0);
    box(60, 590, 160, 'PARTITA IVA', 10, 16);
    return [...(await d.save())];
  });
  await page.evaluate(() => { location.hash = 'moduli'; }); await page.waitForSelector('.tool .dropzone');
  await page.locator('.tool .dz-input').first().setInputFiles({ name: 'modello.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
  await page.waitForSelector('.tool .stage[data-ready="1"]', { timeout: 60000 }); await idle(page, 60000); await page.waitForTimeout(600);
  const toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' '));
  const n = await page.locator('.v-overlay .fi').count();
  ok(/1 campo, più [4-9] spazi trovati/.test(toast) && n >= 5, `caselle disegnate non trovate: ${n} campi, avviso «${toast}»`);
  const names = await page.evaluate(() => document.querySelector('.tool .side').innerText);
  ok(/CODICE FISCALE/i.test(names) && /PARTITA IVA/i.test(names) && /INDIRIZZO/i.test(names), 'nomi: ' + names.slice(0, 400));
});
test('Compila › modulo scansionato: si compila subito; codice fiscale a 16 caselle; nessun campo nel riquadro di testo; nomi letti dall’immagine', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'moduli', ['modulo-scansione.pdf']);
  await page.waitForSelector('.tool .stage[data-ready="1"]', { timeout: 180000 }); await idle(page, 60000); await page.waitForTimeout(600);
  ok(/Compila/.test(await page.evaluate(() => document.querySelector('.step-b.on')?.innerText || '')), 'non parte dalla compilazione');
  const names = await page.evaluate(() => [...document.querySelectorAll('.side .fl-row, .side .f-row, .side [data-fid], .side .fl-name')].map(e => e.textContent.trim()).join(' ; '));
  ok(/Codice fiscale/i.test(names) && /sottoscritto/i.test(names) && /Proprietario/.test(names), 'nomi: ' + names.slice(0, 400));
  ok(!/OGGETTO|Domanda di prova/i.test(names), 'campi nel riquadro di testo');
});
test('OCR › scansione con testo aggiunto dopo: la scansione si legge comunque e il testo aggiunto non si ripete', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'ocr', ['scansione-mista.pdf']); await idle(page);
  await page.waitForSelector('.tool .ws'); await page.waitForFunction(() => /testo aggiunto/.test(document.querySelector('.page-label')?.innerText || ''), null, { timeout: 20000 });
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 180000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'PDF' }).first().click()]);
  const txt = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' '); }, [...require('fs').readFileSync(await dl.path())]);
  ok(/sottoscritto/.test(txt) && /codice fiscale/i.test(txt) && /Contitolare/.test(txt), 'la scansione non è stata letta: ' + txt.slice(0, 200));
  ok((txt.match(/Bianchi/g) || []).length === 1 && (txt.match(/10100/g) || []).length === 1, 'testo aggiunto ripetuto: ' + txt.slice(0, 300));
});
test('Modifica › scansione con testo aggiunto dopo: il testo aggiunto si modifica subito, la scansione si riconosce e si aggiunge senza doppioni', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['scansione-mista.pdf']); await page.waitForSelector('.v-overlay'); await page.waitForTimeout(1500);
  // riquadri dei blocchi modificabili; due che si coprono = lo stesso testo due volte
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('.v-overlay .ln')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  const n0 = (await boxes()).length; ok(n0 >= 4, 'testo aggiunto non modificabile: ' + n0 + ' blocchi');
  ok(/testo aggiunto/.test(await page.locator('.side .hint').filter({ hasText: 'Scansione' }).first().innerText()), 'avviso non adatto alla pagina mista');
  // il riconoscimento della scansione parte da solo, senza finestre che bloccano
  await page.waitForFunction(n => document.querySelectorAll('.v-overlay .ln').length >= n + 12, n0, { timeout: 180000 }); await page.waitForTimeout(800);
  const B = await boxes(), ov = (p, q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])) / Math.min((p[2] - p[0]) * (p[3] - p[1]), (q[2] - q[0]) * (q[3] - q[1]));
  ok(B.length >= n0 + 12, 'scansione non riconosciuta: ' + n0 + ' → ' + B.length + ' blocchi');
  const dup = B.flatMap((p, i) => B.slice(i + 1).filter(q => ov(p, q) > 0.5)).length; ok(!dup, dup + ' blocchi doppi');
});
test('Modifica › scansione con sopra solo una data (pochi caratteri): si legge e si modifica come le altre', async b => {
  // file sintetico: una scansione girata come quelle dei fascicoli, con una data scritta dopo dal programma di protocollo
  const { PDFDocument, degrees } = require('pdf-lib'), src = await PDFDocument.load(require('fs').readFileSync(fx('modulo-scansione.pdf'))), pdf = await PDFDocument.create();
  const [im] = await pdf.embedPdf(src, [0]), pg = pdf.addPage([im.height, im.width]); pg.drawPage(im, { x: im.height, y: 0, rotate: degrees(90) }); pg.setRotation(degrees(90));
  pg.drawText(', 01/02/2026', { x: im.height - 40, y: 250, size: 8, rotate: degrees(90) });
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', []); await page.locator('.tool .dz-input').first().setInputFiles({ name: 'datata.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await page.waitForSelector('.v-overlay'); const n = await diventa(async () => { const k = await page.locator('.v-overlay .ln').count(); return k >= 12 && k; }, 60000);
  ok(n >= 12, 'la scansione con sopra una data non è stata letta: ' + await page.locator('.v-overlay .ln').count() + ' blocchi');
});
test('Modifica › ruota e pagina bianca con i pulsanti sotto il documento: agiscono sulla pagina che si guarda e si annullano', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay .ln');
  const barra = page.locator('.stage .v-float'), dove = () => barra.locator('.v-pageno').innerText(), largo = () => page.locator('.stage .v-page').evaluate(e => e.offsetWidth / e.offsetHeight);
  const [, N] = (await dove()).split('/').map(Number); await barra.locator('[aria-label^="Pagina successiva"]').click(); ok(await diventa(async () => /^2\s*\//.test(await dove())), 'pagina 2: ' + await dove());
  ok(await largo() < 1, 'la pagina di partenza non è verticale');
  await barra.getByRole('button', { name: 'Ruota la pagina a destra' }).click(); ok(await diventa(async () => /^2\s*\//.test(await dove()) && await largo() > 1), 'non ruotata: ' + await dove() + ' ' + await largo()); await idle(page);
  await barra.getByRole('button', { name: 'Ruota la pagina a sinistra' }).click(); ok(await diventa(async () => /^2\s*\//.test(await dove()) && await largo() < 1), 'non tornata dritta'); await idle(page);
  await barra.getByRole('button', { name: 'Aggiungi una pagina bianca' }).click(); ok(await diventa(async () => new RegExp('^3\\s*/\\s*' + (N + 1)).test(await dove())), 'pagina bianca: ' + await dove() + ' di partenza ' + N); await idle(page);
  await page.locator('.docbar .db-undo, .docbar button', { hasText: 'Annulla' }).first().click(); ok(await diventa(async () => new RegExp('/\\s*' + N + '$').test(await dove())), 'annulla non toglie la pagina: ' + await dove());
  ok(!page.errs.length, page.errs.join(' | '));
  // a ogni larghezza la barra sta dentro la zona del documento
  for (const w of [1440, 1280, 1200, 1100, 1000, 900, 780]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(500);
    const f = await page.evaluate(() => { const q = s => document.querySelector('.stage ' + s).getBoundingClientRect(), a = q('.v-main'), c = q('.v-float'); return Math.round(Math.max(a.left - c.left, c.right - a.right)); }); ok(f <= 0, `a ${w} la barra esce di ${f} px`);
    if (w >= 1280) ok(await page.locator('.stage .v-rapide').isVisible(), 'pulsanti nascosti a ' + w); }
  const { page: t } = await open(b, 'iphone13'); await openTool(t, 'modifica', ['contratto.pdf']); await t.waitForSelector('.v-float'); ok(!await t.locator('.v-rapide').isVisible(), 'al telefono i pulsanti stringono la barra');
});
test('OCR › l’ordine delle righe: la riga di una tabella resta una riga, due colonne divise da una fascia colorata si leggono una alla volta', async b => {
  const { page } = await open(b, 'desk1440');
  const r = await page.evaluate(async () => {
    const { ordinaColonne } = await file360.carica('ordinaColonne'), { trovaColonne } = await file360.carica('trovaColonne');
    const riga = (t, x, y) => { let a = x; const words = t.split(' ').map(text => { const w = { text, confidence: 95, bbox: { x0: a, y0: y, x1: a + text.length * 20, y1: y + 36 } }; a = w.bbox.x1 + 16; return w; }); return { words, text: t, bbox: { x0: x, y0: y, x1: a - 16, y1: y + 36 } }; };
    const dati = lines => ({ lines, words: lines.flatMap(l => l.words) }), testo = d => d.lines.map(l => (l.accanto ? ' ' : '\n') + l.words.map(w => w.text).join(' ')).join('').trim().split('\n');
    // il motore legge la tabella a blocchi, storta di qualche punto, e infila «5000» in mezzo a una riga di puntini
    const t = dati([...[0, 1, 2].map(i => riga(String(1961 + i), 100, 200 + i * 60)), ...[2, 0, 1].map(i => riga(`9.${300 + i}`, 1300, 206 + i * 60)), ...[1, 2].map(i => riga(`3.${200 + i}`, 700, 203 + i * 60)), riga('Potenza a . . . . giri', 100, 420), riga('5000', 320, 424)]);
    ordinaColonne(t, []);
    // due elenchi sfalsati, in mezzo una fascia larga 24 punti che passa sotto a una foto; poi la stessa pagina come griglia
    const pagina = griglia => {
      const w = 2400, h = 3200, g = new Uint8Array(w * h).fill(240), pieno = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) g.fill(130, y * w + x0, y * w + x1); };
      pieno(1180, 40, 1204, 3160); if (griglia) for (let y = 300; y < 2600; y += 80) pieno(100, y, 2300, y + 4); else pieno(900, 60, 1500, 260);
      const voci = Array.from({ length: 24 }, (_, i) => i), d = dati(voci.flatMap(i => [riga(`sinistra voce ${i}`, 200, 320 + i * 80), riga(`destra numero ${i}`, 1300, 336 + i * 80)]));
      return { d, zone: trovaColonne(d, { g, w, h }) };
    };
    const c = pagina(false); ordinaColonne(c.d, c.zone);
    return { tabella: testo(t), zone: c.zone.length, colonne: testo(c.d), griglia: pagina(true).zone.length };
  });
  ok(/^1961 9\.300\/1962 3\.201 9\.301\/1963 3\.202 9\.302\/Potenza a .*5000.* giri$/.test(r.tabella.join('/')), 'tabella: ' + r.tabella.join(' / '));
  ok(r.zone === 1 && r.colonne.length === 48 && r.colonne.slice(0, 24).every(x => x.startsWith('sinistra')) && r.colonne.slice(24).every(x => x.startsWith('destra')), `colonne: ${r.zone} zone, ` + r.colonne.slice(0, 6).join(' / '));
  ok(r.griglia === 0, 'una griglia si legge per righe');
});
test('OCR › motori restituiti mentre leggono (scelta cambiata, strumento lasciato): la pagina a metà finisce, poi il motore non risponde più a chi l’ha restituito', async b => {
  const { page } = await open(b, 'desk1440');
  const r = await page.evaluate(async b64 => {
    const [{ openPdf }, { makeOcrWorker }, { ocrRecognizePage }] = await Promise.all(['openPdf', 'makeOcrWorker', 'ocrRecognizePage'].map(n => file360.carica(n)));
    const doc = await openPdf(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'a.pdf', { type: 'application/pdf' }));
    // cinque motori: uno più di quelli che restano a disposizione, quindi alla restituzione uno viene spento
    const ws = await Promise.all([1, 2, 3, 4, 5].map(() => makeOcrWorker(new Set(['ita']), 200)));
    let partiti; const via = new Promise(si => (partiti = si)); let n = 0;
    const letture = ws.map(w => ocrRecognizePage(w, doc.pdfjs, 1, { dpi: 200, shared: false, onPhase: f => f === 'main' && ++n === 5 && partiti() }).then(x => x.data.text.length, e => 'errore: ' + e.message));
    await via; const resi = Promise.all(ws.map(w => w.terminate())); const scade = new Promise(si => setTimeout(() => si('mai finite'), 80000));
    const esiti = await Promise.race([Promise.all(letture), scade]); if (esiti !== 'mai finite') await resi;
    const dopo = esiti === 'mai finite' ? '' : await ws[0].recognize(new Uint8Array(1)).then(() => 'risponde', e => (e.cancel ? 'annullato' : e.message)); return { esiti, dopo };
  }, require('fs').readFileSync(fx('modulo-scansione.pdf')).toString('base64'));
  ok(Array.isArray(r.esiti) && r.esiti.every(x => x > 200), 'letture interrotte: ' + JSON.stringify(r.esiti)); ok(r.dopo === 'annullato', 'dopo la restituzione: ' + r.dopo);
});
test('Modifica › scansione: il testo si riconosce da solo, si riscrive con lo stesso carattere e si cancella senza toccare cornici e righe', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']); await page.waitForSelector('.v-overlay');
  await page.waitForFunction(() => document.querySelectorAll('.v-overlay .ln').length >= 15, null, { timeout: 180000 }); await page.waitForTimeout(2500);
  // il titolo nel riquadro a doppia cornice (in alto a destra): Times grassetto, non Helvetica
  const ov = await page.locator('.v-overlay').boundingBox();
  const key = await page.evaluate(o => [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect()]).filter(([, r]) => r.x > o.x + o.width * 0.6).sort((p, q) => p[1].y - q[1].y)[0][0], ov);
  const r = await page.locator(`.v-overlay .ln[data-key="${key}"]`).boundingBox();
  await page.mouse.click(r.x + r.width - 6, r.y + r.height - 5); await page.waitForTimeout(500);
  const st = await page.evaluate(() => { const e = document.querySelector('.it-text.editing span'); const c = getComputedStyle(e); return { f: c.fontFamily, w: +c.fontWeight, col: c.color, t: document.querySelector('.it-text.editing').textContent }; });
  ok(/Times/.test(st.f) && st.w >= 600, 'carattere del titolo: ' + JSON.stringify(st));
  ok(/MODELLO DI PROVA/.test(st.t) && /2026/.test(st.t), 'testo del titolo: ' + st.t);
  await page.keyboard.press('Control+End'); await page.keyboard.type('X'); await page.keyboard.press('Escape'); await page.waitForTimeout(3000);
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const out = [...require('fs').readFileSync(await dl.path())], orig = [...require('fs').readFileSync(require('../lib').fx('modulo-scansione.pdf'))];
  const m = await page.evaluate(async ([a, o]) => {
    const draw = async bytes => { const d = await file360.pdfDocument({ data: new Uint8Array(bytes) }).promise, pg = await d.getPage(1), v = pg.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: v }).promise; return { g: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, text: (await pg.getTextContent()).items.map(i => i.str).join(' ') }; };
    const A = await draw(o), B = await draw(a), S = 2;
    let diff = 0, n = 0; const inBox = (x, y) => x > 414 * S && x < 556 * S && y > 30 * S && y < 76 * S;
    for (let y = 0; y < A.h; y += 2) for (let x = 0; x < A.w; x += 2) { if (inBox(x, y)) continue; n++; const i = (y * A.w + x) * 4; if (Math.abs(A.g[i] - B.g[i]) > 40) diff++; }
    // le due cornici del riquadro: pixel scuri lungo i quattro lati, prima e dopo
    const dark = (G, x0, y0, x1, y1) => { let k = 0; for (let y = Math.round(y0 * S); y < y1 * S; y++) for (let x = Math.round(x0 * S); x < x1 * S; x++) { const i = (y * A.w + x) * 4; if (G[i] < 150) k++; } return k; };
    // (fasce solo sulle cornici: sinistra, sopra, sotto; il testo sta tra 427 e 547, tra 42 e 64)
    const edges = [[416, 32, 425.5, 74], [416, 32, 554, 40.5], [416, 65.5, 554, 74]].map(([x0, y0, x1, y1]) => [dark(A.g, x0, y0, x1, y1), dark(B.g, x0, y0, x1, y1)]);
    return { outside: diff / n, edges, text: B.text };
  }, [out, orig]);
  ok(/2026X/.test(m.text), 'testo nuovo non scritto: ' + m.text.slice(0, 120));
  ok(m.outside < 0.002, 'cambiato anche fuori dal riquadro: ' + m.outside);
  ok(m.edges.every(([a, b2]) => b2 >= a * 0.85), 'cornici rovinate: ' + JSON.stringify(m.edges));
});
test('Modifica › livelli nell’ordine delle azioni: testo scritto dopo il bianchetto resta sopra (anche modificando il testo del documento); bianchetto dato dopo copre', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay .ln'); await page.waitForTimeout(1200);
  const ov = await page.locator('.v-overlay').boundingBox();
  // due righe del documento: sulla prima prima il bianchetto e poi la modifica del testo; sulla seconda il contrario
  const lines = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect().toJSON()]).filter(([, r]) => r.width > 300 && r.height < 120 && r.y < innerHeight - 150));
  // (la prima riga di due paragrafi non vicini)
  const [k1, R1] = lines[0], [k2, R2] = lines[2], top = R => ({ x: R.x, y: R.y, width: R.width, height: R.height / 3 }), r1 = top(R1), r2 = top(R2);
  // la barra della scheda scelta può avere un'altra altezza (spazio stretto): le righe si ritrovano rispetto alla pagina
  const c0 = await page.locator('.v-canvas').boundingBox(), qui = async r => { const c = await page.locator('.v-canvas').boundingBox(); return { ...r, x: r.x - c0.x + c.x, y: r.y - c0.y + c.y }; };
  const white = async r => { await page.locator('.rbtab', { hasText: 'Inserisci' }).click(); await page.keyboard.press('e'); r = await qui(r); await page.mouse.move(r.x - 4, r.y - 3); await page.mouse.down(); await page.mouse.move(r.x + r.width * 0.6, r.y + r.height + 3, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300); await page.keyboard.press('Escape'); };
  const edit = async R => { await page.locator('.rbtab', { hasText: 'Testo' }).click(); await page.keyboard.press('m'); await page.waitForTimeout(150); R = await qui(R); await page.mouse.click(R.x + R.width - 4, R.y + R.height - 4); await page.waitForSelector('.it-text.editing', { timeout: 5000 }); await page.keyboard.press('Control+Home'); await page.keyboard.type('ZZ '); await page.keyboard.press('Escape'); await page.waitForTimeout(400); };
  await white(r1); await edit(R1);
  await edit(R2); await white(r2);
  await page.waitForTimeout(800);
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const out = [...require('fs').readFileSync(await dl.path())]; if (process.env.DBG_PDF) { require('fs').copyFileSync(await dl.path(), process.env.DBG_PDF); console.log(JSON.stringify(await page.evaluate(() => window.__ed.items[0].map(i => [i.type, i.id, !!i.srcs?.length, Math.round(i.x), Math.round(i.y), Math.round(i.w || 0), Math.round(i.h || 0)])))); }
  const c = c0;
  const rel = r => ({ x0: (r.x - c.x) / c.width, x1: (r.x + r.width * 0.55 - c.x) / c.width, y0: (r.y - c.y) / c.height, y1: (r.y + r.height - c.y) / c.height });
  const ink = await page.evaluate(async ([a, A, B]) => {
    const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, pg = await d.getPage(1), v = pg.getViewport({ scale: 2 }), cv = document.createElement('canvas'); cv.width = v.width; cv.height = v.height; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); await pg.render({ canvasContext: x, viewport: v }).promise;
    const dark = R => { const X0 = Math.round(R.x0 * cv.width), X1 = Math.round(R.x1 * cv.width), Y0 = Math.round(R.y0 * cv.height), Y1 = Math.round(R.y1 * cv.height), id = x.getImageData(X0, Y0, X1 - X0, Y1 - Y0).data; let n = 0; for (let i = 0; i < id.length; i += 4) if (id[i] < 120) n++; return n; };
    return [dark(A), dark(B)];
  }, [out, rel(r1), rel(r2)]);
  ok(ink[0] > 150, 'il testo modificato dopo il bianchetto non si vede: ' + ink[0] + ' pixel scuri');
  ok(ink[1] < 20, 'il bianchetto dato dopo la modifica non copre il testo: ' + ink[1] + ' pixel scuri');
});
test('Modifica › livelli per TUTTO: conta l’ultima azione, anche uno spostamento (testo già modificato, poi bianchetto, poi ritoccato: sopra; bianchetto spostato dopo: copre)', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay .ln'); await page.waitForTimeout(1200);
  const lines = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect().toJSON()]).filter(([, r]) => r.width > 300 && r.height < 120 && r.y < innerHeight - 150));
  const [, R1] = lines[0], [, R2] = lines[2], top = R => ({ x: R.x, y: R.y, width: R.width, height: R.height / 3 }), r1 = top(R1), r2 = top(R2);
  const c0 = await page.locator('.v-canvas').boundingBox(), qui = async r => { const c = await page.locator('.v-canvas').boundingBox(); return { ...r, x: r.x - c0.x + c.x, y: r.y - c0.y + c.y }; };
  const white = async r => { await page.locator('.rbtab', { hasText: 'Inserisci' }).click(); await page.keyboard.press('e'); r = await qui(r); await page.mouse.move(r.x - 4, r.y - 3); await page.mouse.down(); await page.mouse.move(r.x + r.width * 0.6, r.y + r.height + 3, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300); };
  const edit = async (R, s) => { await page.locator('.rbtab', { hasText: 'Testo' }).click(); await page.keyboard.press('m'); await page.waitForTimeout(150); R = await qui(R); await page.mouse.click(R.x + R.width - 4, R.y + R.height - 4); await page.waitForSelector('.it-text.editing', { timeout: 5000 }); await page.keyboard.press('Control+Home'); await page.keyboard.type(s); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
  // riga 1: testo modificato, poi bianchetto sopra, poi il testo ritoccato → il testo torna sopra
  await edit(R1, 'ZZ '); await white(r1); await page.keyboard.press('Escape'); await edit(R1, 'Y');
  // riga 2: bianchetto, testo modificato (sopra), poi il bianchetto spostato di un passo con le frecce → ora copre
  await white(r2); await page.keyboard.press('Escape'); await edit(R2, 'ZZ ');
  await page.locator('.rbtab', { hasText: 'Testo' }).click(); await page.keyboard.press('v'); await page.waitForTimeout(150);
  const wid = await page.evaluate(() => window.__ed.items[0].filter(i => i.type === 'white').pop().id);
  await page.locator(`.v-overlay [data-id="${wid}"]`).first().click({ position: { x: 3, y: 3 }, force: true }); await page.waitForTimeout(150);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(600);
  const ordine = await page.evaluate(() => window.__ed.items[0].filter(i => i.type !== 'cover').map(i => i.type));
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const out = [...require('fs').readFileSync(await dl.path())];
  const c = c0;
  const rel = r => ({ x0: (r.x - c.x) / c.width, x1: (r.x + r.width * 0.55 - c.x) / c.width, y0: (r.y - c.y) / c.height, y1: (r.y + r.height - c.y) / c.height });
  const ink = await page.evaluate(async ([a, A, B]) => {
    const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, pg = await d.getPage(1), v = pg.getViewport({ scale: 2 }), cv = document.createElement('canvas'); cv.width = v.width; cv.height = v.height; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); await pg.render({ canvasContext: x, viewport: v }).promise;
    const dark = R => { const X0 = Math.round(R.x0 * cv.width), X1 = Math.round(R.x1 * cv.width), Y0 = Math.round(R.y0 * cv.height), Y1 = Math.round(R.y1 * cv.height), id = x.getImageData(X0, Y0, X1 - X0, Y1 - Y0).data; let n = 0; for (let i = 0; i < id.length; i += 4) if (id[i] < 120) n++; return n; };
    return [dark(A), dark(B)];
  }, [out, rel(r1), rel(r2)]);
  ok(ink[0] > 150, 'testo ritoccato dopo il bianchetto: non si vede (' + ink[0] + ' pixel scuri) · ordine ' + ordine.join(','));
  ok(ink[1] < 20, 'bianchetto spostato dopo il testo: non copre (' + ink[1] + ' pixel scuri) · ordine ' + ordine.join(','));
});
test('Modifica › scansione: le lettere lette male non si usano per scrivere (un «9» letto «1», «08» letto «0») e il testo spostato non si porta dietro pezzi delle righe vicine', async b => {
  const { page } = await open(b, 'desk1440'); await page.evaluate(async d => { await file360.carica.tutti(); window.__dbgPng = d; }, !!process.env.DBG_PNG);
  const r = await page.evaluate(async () => {
    // scansione sintetica: tre righe fitte (gambe sotto nella prima, aste alte nella terza), Helvetica 11 pt a 300 dpi
    const s = 300 / 72, W = 1600, H = 420, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#111'; x.font = `${11 * s}px Helvetica, Arial, "Liberation Sans", sans-serif`; x.textBaseline = 'alphabetic';
    const size = 11, bases = [26, 37.5, 49], lines = [
      [['pggpqy', 'pggpqy'], ['jugg', 'jugg'], ['pqgy', 'pqgy']],
      [['1', '1'], ['9', '1'], ['17', '17'], ['08', '0'], ['91', '91'], ['2026', '2026']],
      [['ldhbk', 'ldhbk'], ['lltt', 'lltt'], ['dbhk', 'dbhk']]];
    const words = []; lines.forEach((ln, li) => { let X = 20; for (const [drawn, read] of ln) { const m = x.measureText(drawn), base = bases[li]; x.fillText(drawn, X * s, base * s); const x0 = X + (-(m.actualBoundingBoxLeft || 0)) / s, x1 = X + (m.actualBoundingBoxRight || m.width) / s; words.push({ t: read, x0, x1, base, size, y0: base - (m.actualBoundingBoxAscent / s), y1: base + (m.actualBoundingBoxDescent / s), f: 'std:helv', ln: 'L' + li, li }); X = x1 + 7; } });
    const id = x.getImageData(0, 0, W, H), hi = { w: W, h: H, rgba: id.data, s };
    const L = file360.ScanEdit.library(hi, words); L.s = s;
    const lib = ch => (L.lib.get(ch) || []).map(q => q.m.w);
    // la riga di mezzo spostata di poco: sopra e sotto non devono comparire pezzi delle righe vicine
    const l2 = words.filter(w => w.li === 1), text = l2.map(w => w.t).join(' ');
    const box = { x: l2[0].x0, y: 37.5 - 9, w: l2[l2.length - 1].x1 - l2[0].x0, h: 12 };
    const P = await file360.ScanEdit.rewrite(hi, L, [l2], text, { box, wrap: false, st: { fam: 'helv', b: false, i: false, size, f: 'std:helv' }, dx: 5, dy: 2.5 });
    if (!P?.bytes) return { lib1: lib('1'), lib0: lib('0'), lib9: lib('9'), err: 'nessuna riscrittura' };
    const im = await createImageBitmap(new Blob([P.bytes], { type: 'image/png' })), c2 = document.createElement('canvas'); c2.width = im.width; c2.height = im.height; const x2 = c2.getContext('2d'); x2.drawImage(im, 0, 0); const pd = x2.getImageData(0, 0, im.width, im.height).data;
    // inchiostro nuovo (dove la pagina era carta) fuori dalla fascia della riga spostata
    const top = (37.5 - size * 0.8 + 2.5) * s, bot = (37.5 + size * 0.25 + 2.5) * s, X0 = Math.round(P.x * s), Y0 = Math.round(P.y * s); let stray = 0;
    for (let yy = 0; yy < im.height; yy++) for (let xx = 0; xx < im.width; xx++) { const Y = Y0 + yy, X = X0 + xx; if (Y >= top && Y <= bot) continue; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const k = (yy * im.width + xx) * 4, o = (Y * W + X) * 4; if (pd[k + 3] > 200 && pd[k] < 150 && id.data[o] > 200) { stray++; (window.__strayPx ||= []).push([X, Y]); } }
    let png = null; if (window.__dbgPng) { const o = document.createElement('canvas'); o.width = W; o.height = H; const ox = o.getContext('2d'); ox.putImageData(id, 0, 0); ox.drawImage(im, X0, Y0); ox.fillStyle = '#f0f'; for (const [px2, py2] of window.__strayPx || []) ox.fillRect(px2, py2, 1, 1); ox.strokeStyle = 'red'; ox.strokeRect(X0, Y0, im.width, im.height); ox.strokeStyle = 'blue'; ox.beginPath(); ox.moveTo(0, top); ox.lineTo(W, top); ox.moveTo(0, bot); ox.lineTo(W, bot); ox.stroke(); png = o.toDataURL(); }
    return { lib1: lib('1'), lib0: lib('0'), lib9: lib('9'), stray, png };
  });
  if (process.env.DBG_PNG) console.log(JSON.stringify({ ...r, png: undefined }));
  if (process.env.DBG_PNG && r.png) require('fs').writeFileSync(process.env.DBG_PNG, Buffer.from(r.png.split(',')[1], 'base64'));
  ok(!r.err, r.err);
  // gli «1» veri sono stretti; la «9» etichettata «1» non deve restare tra gli esemplari di «1»
  // (gli «1» veri sono tre: in «1», «17» e «91»)
  ok(r.lib1.length === 3, 'esemplari di «1»: ' + JSON.stringify(r.lib1) + ' (le «9» sono ' + JSON.stringify(r.lib9) + ')');
  // «08» letto «0»: nessun esemplare largo come due cifre
  ok(!r.lib0.some(w => w > Math.max(...r.lib9) * 1.5), 'esemplari di «0»: ' + JSON.stringify(r.lib0) + ' (le «9» sono ' + JSON.stringify(r.lib9) + ')');
  ok(r.stray < 15, 'pezzi delle righe vicine spostati con il testo: ' + r.stray + ' pixel');
});
test('Modifica › scansione: cambiando una cifra il resto resta identico, con le lettere vere; trascinato, il blocco resta lo stesso', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']); await page.waitForSelector('.v-overlay');
  await page.waitForFunction(() => document.querySelectorAll('.v-overlay .ln').length >= 15, null, { timeout: 180000 }); await page.waitForTimeout(2500);
  const ov = await page.locator('.v-overlay').boundingBox();
  const blockAt = (fx, fy) => page.evaluate(([x, y]) => [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect()]).sort((p, q) => Math.hypot(p[1].x + p[1].width / 2 - x, p[1].y + p[1].height / 2 - y) - Math.hypot(q[1].x + q[1].width / 2 - x, q[1].y + q[1].height / 2 - y))[0][0], [ov.x + ov.width * fx, ov.y + ov.height * fy]);
  // la scatola di un elemento che il codice sta ridisegnando (lettura delle righe, maniglia che ricompare) può mancare per
  // un istante: si riprova per qualche secondo invece di cadere su «null» (succedeva con le altre prove in corso)
  const scatola = async (sel, prima) => { for (let i = 0; i < 20; i++) { if (prima) await prima(); const r = await page.locator(sel).first().boundingBox().catch(() => null); if (r) return r; await page.waitForTimeout(250); } throw new Error('non trovo ' + sel); };
  const k1 = await blockAt(0.8, 0.06), r1 = await scatola(`.v-overlay .ln[data-key="${k1}"]`);
  await page.mouse.click(r1.x + r1.width - 4, r1.y + r1.height - 4); await page.waitForTimeout(400);
  await page.keyboard.press('Control+End'); await page.keyboard.press('Backspace'); await page.keyboard.type('5'); await page.keyboard.press('Escape');
  await page.waitForSelector('.it-text.scan-comp .sc-img', { timeout: 15000 });
  // trascinamento di una riga (dalla maniglia che compare passandoci sopra): segue il puntatore e resta fatta delle sue lettere
  const k2 = await blockAt(0.12, 0.255), r2 = await scatola(`.v-overlay .ln[data-key="${k2}"]`);
  const g = await scatola('.ln-grip', async () => { await page.mouse.move(r2.x + 5, r2.y + r2.height / 2); await page.waitForSelector('.ln-grip', { timeout: 3000 }).catch(() => { }); });
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(g.x + g.width / 2 + i * 9, g.y + g.height / 2 + 1);
  const mid = await page.evaluate(() => document.querySelector('.v-overlay.dragging .it-text.sel')?.style.transform || '');
  await page.mouse.up(); await page.waitForTimeout(2500);
  ok(/translate\(\d+/.test(mid), 'durante il trascinamento il testo non segue il puntatore: ' + mid);
  ok(await page.locator('.it-text.sel.scan-comp, .it-text.sel.ghost').count() === 1, 'il blocco spostato non è più fatto delle sue lettere');
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const out = [...require('fs').readFileSync(await dl.path())], orig = [...require('fs').readFileSync(require('../lib').fx('modulo-scansione.pdf'))];
  const m = await page.evaluate(async ([a, o]) => {
    const draw = async bytes => { const d = await file360.pdfDocument({ data: new Uint8Array(bytes) }).promise, pg = await d.getPage(1), v = pg.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: v }).promise; return { g: x.getImageData(0, 0, c.width, c.height).data, w: c.width, text: (await pg.getTextContent()).items.map(i => i.str).join(' ') }; };
    const A = await draw(o), B = await draw(a);
    // la prima riga del titolo (non toccata): identica
    let d = 0, n = 0; for (let y = 41 * 2; y < 53 * 2; y++) for (let x = 426 * 2; x < 546 * 2; x++) { const i = (y * A.w + x) * 4; n++; if (Math.abs(A.g[i] - B.g[i]) > 30) d++; }
    return { line1: d / n, text: B.text };
  }, [out, orig]);
  ok(m.line1 < 0.003, 'la riga non toccata è cambiata: ' + m.line1);
  ok(/2025/.test(m.text) && /residente/.test(m.text), 'testo cercabile mancante: ' + m.text.slice(0, 150));
});
test('Cloud › senza un servizio pronto (file aperto dal disco, nessuna chiave) i pulsanti del cloud non compaiono da nessuna parte', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'unisci', []); await page.waitForTimeout(600);
  const v = await page.evaluate(() => ({ attr: document.documentElement.dataset.cloud, vis: [...document.querySelectorAll('.cloud-btn, .dz-cloud, .res-cloud')].filter(e => e.offsetParent).length }));
  ok(v.attr === 'off' && v.vis === 0, JSON.stringify(v));
});
test('Modifica › scansione dal vivo: mentre scrivi si vede già il risultato con le lettere vere, il cursore sta sulle lettere, Esc conferma', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']); await page.waitForSelector('.v-overlay');
  await page.waitForFunction(() => document.querySelectorAll('.v-overlay .ln').length >= 15, null, { timeout: 180000 }); await page.waitForTimeout(2500);
  const ov = await page.locator('.v-overlay').boundingBox();
  const k = await page.evaluate(o => [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect()]).filter(([, r]) => r.x > o.x + o.width * 0.6).sort((p, q) => p[1].y - q[1].y)[0][0], ov);
  const r = await page.locator(`.v-overlay .ln[data-key="${k}"]`).boundingBox();
  await page.mouse.click(r.x + r.width - 5, r.y + r.height - 5); await page.waitForSelector('.it-text.editing.scan-live', { timeout: 10000 }); await page.waitForTimeout(600);
  await page.keyboard.press('Backspace'); await page.keyboard.type('5'); await page.waitForTimeout(700);
  const st = await page.evaluate(() => { const cv = document.querySelector('.sc-live-cv'), c = document.querySelector('.sc-caret'), e = document.querySelector('.it-text.editing'); return { cv: !!cv && cv.style.display !== 'none' && cv.width > 10, caret: !!c && c.style.display !== 'none', txt: e?.textContent, color: e && getComputedStyle(e.querySelector('span') || e).color }; });
  ok(st.cv && st.caret, 'risultato dal vivo o cursore mancanti: ' + JSON.stringify(st));
  ok(/2025/.test(st.txt), 'testo: ' + st.txt);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  ok(!(await page.locator('.it-text.editing').count()), 'Esc non ha confermato');
  await page.waitForSelector('.it-text.scan-comp .sc-img, .it-text.ghost', { timeout: 15000 });
});
test('Modifica › scansione: all’apertura si legge tutta da sola con un avviso ben visibile; timbro spostato e firma tolta senza lasciare tracce; grassetto sulle lettere vere', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['scansione-firma.pdf']);
  await page.waitForSelector('.ed-read:not([hidden])', { timeout: 20000 });
  ok(/leggendo la scansione/i.test(await page.locator('.ed-read').innerText()), 'avviso di lettura mancante');
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1200);
  // il timbro è quello quasi quadrato, la firma quella larga e bassa (l'ordine nella pagina non conta)
  const obs = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ob')].map(e => [e.dataset.key, e.offsetWidth / e.offsetHeight]).sort((p, q) => Math.abs(p[1] - 1) - Math.abs(q[1] - 1)).map(x => x[0]));
  ok(obs.length === 2, 'oggetti trovati: ' + obs.length);
  // timbro (il primo) trascinato più in alto, firma (il secondo) tolta
  await page.locator(`.v-overlay .ob[data-key="${obs[0]}"]`).scrollIntoViewIfNeeded();
  let r = await page.locator(`.v-overlay .ob[data-key="${obs[0]}"]`).boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(r.x + r.width / 2 + i * 15, r.y + r.height / 2 - i * 6);
  await page.mouse.up(); await page.waitForTimeout(1200);
  await page.locator(`.v-overlay .ob[data-key="${obs[1]}"]`).scrollIntoViewIfNeeded();
  r = await page.locator(`.v-overlay .ob[data-key="${obs[1]}"]`).boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await page.waitForTimeout(300); await page.keyboard.press('Delete'); await page.waitForTimeout(1200);
  // grassetto su una parola della scansione: resta fatta delle sue lettere (niente carattere normale)
  const k = await page.evaluate(() => { const o = document.querySelector('.v-overlay').getBoundingClientRect(); return [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect()]).sort((p, q) => Math.hypot(p[1].x - o.x - o.width * 0.07, p[1].y - o.y - o.height * 0.215) - Math.hypot(q[1].x - o.x - o.width * 0.07, q[1].y - o.y - o.height * 0.215))[0][0]; });
  await page.locator(`.v-overlay .ln[data-key="${k}"]`).scrollIntoViewIfNeeded();
  const lr = await page.locator(`.v-overlay .ln[data-key="${k}"]`).boundingBox();
  await page.mouse.click(lr.x + 30, lr.y + lr.height / 2); await page.waitForSelector('.it-text.editing.scan-live'); await page.waitForTimeout(500);
  await page.mouse.dblclick(lr.x + 30, lr.y + lr.height / 2); await page.keyboard.press('Control+b'); await page.waitForTimeout(900);
  ok(await page.locator('.it-text.editing.scan-live').count() === 1, 'il grassetto ha fatto passare al carattere normale');
  ok(/lettere vere/.test(await page.locator('.sc-stat').innerText()), 'avviso: ' + await page.locator('.sc-stat').innerText());
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const out = [...require('fs').readFileSync(await dl.path())]; if (process.env.DBG) { require('fs').copyFileSync(await dl.path(), process.env.DBG); console.log(JSON.stringify(await page.evaluate(() => window.__ed.items[0].map(i => [i.type, i.key, i.del, Math.round(i.x), Math.round(i.y)])))); }
  const m = await page.evaluate(async a => {
    const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, pg = await d.getPage(1), S = 150 / 72, v = pg.getViewport({ scale: S }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: v }).promise;
    const D = x.getImageData(0, 0, c.width, c.height).data, W = c.width;
    const colored = (x0, y0, x1, y1) => { let n = 0; for (let y = Math.round(y0 * S); y < y1 * S; y++) for (let xx = Math.round(x0 * S); xx < x1 * S; xx++) { const i = (y * W + xx) * 4; if (Math.max(D[i], D[i + 1], D[i + 2]) - Math.min(D[i], D[i + 1], D[i + 2]) > 40) n++; } return n; };
    // timbro originale (150,700) r 34; firma (400-545, 735-775)
    return { stampOld: colored(112, 662, 188, 738), sigOld: colored(395, 735, 550, 778), stampAny: colored(100, 560, 400, 760) };
  }, out);
  ok(m.stampOld < 25 && m.sigOld < 25, 'tracce rimaste: ' + JSON.stringify(m));
  ok(m.stampAny > 300, 'il timbro spostato non c’è: ' + JSON.stringify(m));
});
test('Modifica › scansione: più elementi insieme (rettangolo o Ctrl+clic) si spostano in blocco; la maniglia viola sposta anche la riga appena aperta', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['scansione-firma.pdf']);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1200);
  const obs = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ob')].map(e => [e.dataset.key, e.offsetWidth / e.offsetHeight]).sort((p, q) => Math.abs(p[1] - 1) - Math.abs(q[1] - 1)).map(x => x[0]));
  ok(obs.length === 2, 'oggetti trovati: ' + obs.length);
  // timbro + una riga di testo con Ctrl+clic
  const lnKey = await page.evaluate(() => { const o = document.querySelector('.v-overlay').getBoundingClientRect(); return [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect()]).sort((p, q) => Math.hypot(p[1].x - o.x - o.width * 0.07, p[1].y - o.y - o.height * 0.215) - Math.hypot(q[1].x - o.x - o.width * 0.07, q[1].y - o.y - o.height * 0.215))[0][0]; });
  const st = page.locator(`.v-overlay .ob[data-key="${obs[0]}"]`); await st.scrollIntoViewIfNeeded();
  await page.keyboard.down('Control');
  let r = await st.boundingBox(); await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  const ln = page.locator(`.v-overlay .ln[data-key="${lnKey}"]`); await ln.scrollIntoViewIfNeeded(); const lr = await ln.boundingBox(); await page.mouse.click(lr.x + 20, lr.y + lr.height / 2);
  await page.keyboard.up('Control');
  ok(await page.locator('.v-overlay .msel').count() === 2 && await page.locator('.ed-group').count() === 1, 'scelta multipla non riuscita');
  ok(await page.locator('.it-text.editing').count() === 0, 'Ctrl+clic ha aperto la scrittura');
  // trascinando uno dei due si spostano entrambi
  await st.scrollIntoViewIfNeeded(); r = await st.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(r.x + r.width / 2 + i * 14, r.y + r.height / 2 - i * 5);
  ok((await page.evaluate(() => [...document.querySelectorAll('.v-overlay.dragging .it')].filter(e => /translate\(\d/.test(e.style.transform)).length)) >= 2, 'durante il trascinamento non si muovono insieme');
  await page.mouse.up(); await page.waitForTimeout(1500);
  const mv = await page.evaluate(() => window.__ed.items[0].filter(i => i.type === 'scanobj' || (i.type === 'text' && i.scan)).map(i => [i.type, Math.round(i.x - (i.type === 'scanobj' ? i.x0 : i.scan.x0)), Math.round(i.y - (i.type === 'scanobj' ? i.y0 : i.scan.y0))]));
  ok(mv.length === 2 && mv.every(m => m[1] > 40 && m[2] < -10) && mv[0][1] === mv[1][1] && mv[0][2] === mv[1][2], 'spostamento di gruppo: ' + JSON.stringify(mv));
  // frecce: tutto il gruppo; Esc lascia la scelta
  await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(200);
  const mv2 = await page.evaluate(() => window.__ed.items[0].filter(i => i.type === 'scanobj' || (i.type === 'text' && i.scan)).map(i => Math.round(i.x - (i.type === 'scanobj' ? i.x0 : i.scan.x0))));
  ok(mv2.every((x, k) => x === mv[k][1] + 10), 'frecce sul gruppo: ' + JSON.stringify(mv2));
  await page.keyboard.press('Escape'); ok(await page.locator('.v-overlay .msel').count() === 0, 'Esc non lascia la scelta');
  // rettangolo da uno spazio vuoto: prende più righe
  const ov = await page.locator('.v-overlay').boundingBox(); await page.evaluate(() => document.querySelector('.v-overlay').scrollIntoView());
  const L = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ln')].map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; }).filter(r => r.y > 120 && r.y < 800).sort((a, b) => a.y - b.y));
  const o2 = await page.locator('.v-overlay').boundingBox(), a0 = L[0], a1 = L[Math.min(2, L.length - 1)];
  await page.mouse.move(o2.x + 6, a0.y - 2); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(o2.x + 6 + (a0.x + 30 - o2.x) * i / 8, a0.y - 2 + (a1.y + a1.h / 2 - a0.y) * i / 8); await page.mouse.up(); await page.waitForTimeout(300);
  ok(await page.locator('.v-overlay .msel').count() >= 2, 'il rettangolo non sceglie le righe: ' + await page.locator('.v-overlay .msel').count());
  await page.keyboard.press('Escape');
  // la maniglia viola della riga appena aperta (senza averla cambiata) la sposta, non la chiude
  const k2 = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ln')].map(e => [e.dataset.key, e.getBoundingClientRect()]).filter(p => p[1].y > 150 && p[1].y < 700)[1][0]);
  const l2 = page.locator(`.v-overlay .ln[data-key="${k2}"]`), r2 = await l2.boundingBox();
  await page.mouse.click(r2.x + r2.width - 4, r2.y + r2.height / 2); await page.waitForSelector('.it-text.editing'); await page.waitForTimeout(300);
  const g = await page.locator('.mv-grip:not(.ln-grip)').boundingBox();
  await page.mouse.move(g.x + 12, g.y + 12); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(g.x + 12 + i * 6, g.y + 12 + i * 4); await page.mouse.up(); await page.waitForTimeout(600);
  const mv3 = await page.evaluate(k => { const t = window.__ed.items[0].find(i => i.blockKey === k); return t && [Math.round(t.x - t.scan.x0), Math.round(t.y - t.scan.y0)]; }, k2);
  ok(mv3 && mv3[0] > 20 && mv3[1] > 10, 'la maniglia non ha spostato la riga aperta: ' + JSON.stringify(mv3));
  // il salvataggio porta tutto
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › il testo esistente non cambia aspetto al clic e il suo riquadro si allarga o si stringe (anche sulla scansione)', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']);
  await page.waitForFunction(() => document.querySelectorAll('.v-overlay .ln').length >= 15 && !document.querySelector('.ed-read:not([hidden]):not(.done)'), null, { timeout: 180000 }); await page.waitForTimeout(2000);
  // un paragrafo della scansione: selezionato (maniglia), poi stretto dalla maniglia di larghezza → più righe, sempre con le sue lettere
  const k = await page.evaluate(() => { const bs = window.__ed.pageData.get(0).blocks.filter(b => b.scan && b.kind !== 'cell' && b.lines.length === 1 && b.lines[0].words.length >= 4); return bs[0]?.key; });
  ok(k, 'nessuna riga adatta');
  const ln = page.locator(`.v-overlay .ln[data-key="${k}"]`); await ln.scrollIntoViewIfNeeded(); const r = await ln.boundingBox();
  await page.mouse.move(r.x + 8, r.y + r.height / 2); await page.waitForSelector('.ln-grip'); const g = await page.locator('.ln-grip').boundingBox();
  await page.mouse.click(g.x + g.width / 2, g.y + g.height / 2); await page.waitForTimeout(600);
  const hd = page.locator('.it-text.sel .handle.wh'); ok(await hd.count() === 1, 'manca la maniglia di larghezza sul testo esistente');
  const hb = await hd.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(hb.x + hb.width / 2 - i * r.width * 0.06, hb.y + hb.height / 2);
  await page.mouse.up(); await page.waitForTimeout(2500);
  const st = await page.evaluate(k => { const t = window.__ed.items[0].find(i => i.blockKey === k); return t && { wrap: t.wrap, reflow: !!t.scan?.reflow, lines: new Set(t.layout.pieces.map(p => Math.round(p.base))).size, comp: !!document.querySelector(`.it-text.scan-comp[data-id="${t.id}"] .sc-img, .it-text.ghost[data-id="${t.id}"]`), cls: document.querySelector(`.it-text[data-id="${t.id}"]`)?.className }; }, k);
  ok(st && st.wrap && st.reflow && st.lines >= 2, 'il riquadro stretto non manda a capo: ' + JSON.stringify(st));
  ok(st.comp, 'dopo il ridimensionamento non è più fatto delle sue lettere');
  // testo digitato sopra le righe di un modulo: non finisce mai in una «cella» più stretta di lui
  const narrow = await page.evaluate(() => window.__ed.pageData.get(0).blocks.filter(b => b.kind === 'cell' && b.srcs.some(s => s.w > b.box.w + 2)).length);
  ok(narrow === 0, 'blocchi in celle più strette del testo: ' + narrow);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Oscura: clic sulle parole (trascinando più parole, di nuovo per toglierle), «Sfondo» di base, pagine miste lette per intero, verifica finale', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'oscura', ['contratto.pdf']); await idle(page); await page.waitForTimeout(800);
  // le scelte del pannello arrivano con il codice dello strumento: sotto carico dopo gli 800 ms
  await page.waitForSelector('.side .seg button.on:has-text("Sfondo"), .side .seg [aria-pressed="true"]:has-text("Sfondo")', { timeout: 15000 }).catch(() => { });
  ok(await page.locator('.side .seg button.on, .side .seg [aria-pressed="true"]', { hasText: 'Sfondo' }).count() >= 1, '«Sfondo» non è la scelta di base');
  await page.waitForSelector('.v-overlay .rword', { timeout: 30000 });
  const ws = await page.evaluate(() => [...document.querySelectorAll('.v-overlay .rword')].map(e => { const r = e.getBoundingClientRect(); return { w: +e.dataset.w, x: r.x, y: r.y, wd: r.width, h: r.height }; }).filter(r => r.y > 150 && r.y < 800).sort((a, b) => a.w - b.w));
  ok(ws.length > 20, 'parole cliccabili: ' + ws.length);
  const a = ws[5]; await page.mouse.click(a.x + a.wd / 2, a.y + a.h / 2); ok(await diventa(async () => await page.locator('.v-overlay .rbox').count() === 1), 'il clic sulla parola non la oscura');
  // trascinando da una parola alle due successive: una sola barra sulla riga
  const p1 = ws.find(r => r.w === a.w + 3), p3 = ws.find(r => r.w === a.w + 5);
  await page.mouse.move(p1.x + 2, p1.y + p1.h / 2); await page.mouse.down(); await page.mouse.move(p3.x + p3.wd / 2, p3.y + p3.h / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500);
  const n2 = await page.locator('.v-overlay .rbox').count(); ok(n2 === 2 || n2 === 3, 'parole trascinate: ' + n2);
  // di nuovo sulla prima parola (sotto c'è già la barra: si toglie con la ×); la parola libera successiva si sceglie
  await page.locator('.v-overlay .rbox').first().hover(); await page.locator('.v-overlay .rbox .rx').first().click(); await page.waitForTimeout(300);
  ok(await page.locator('.v-overlay .rbox').count() === n2 - 1, 'la × non toglie l’area');
  await page.locator('.side .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 180000 });
  const note = await page.locator('.modal.res').innerText(); ok(/Verificat|si legge ancora/.test(note), 'manca l’esito della verifica: ' + note.slice(0, 200));
  ok(/rapporto di oscuramento/.test(note), 'manca il rapporto di oscuramento');
  await page.keyboard.press('Escape');
  // pagina mista: anche le parole della parte scansionata si trovano
  const { page: p2 } = await open(b, 'desk1440'); await openTool(p2, 'oscura', ['scansione-mista.pdf']); await idle(p2); await p2.waitForTimeout(600);
  await p2.fill('.redact-q', 'sottoscritto'); await p2.keyboard.press('Enter');
  await p2.waitForFunction(() => /occorrenz/.test(document.querySelector('.side')?.innerText || ''), null, { timeout: 180000 });
  ok(/\d+ occorrenz/.test(await p2.locator('.side').innerText()), 'la parte scansionata della pagina mista non viene letta');
  ok(page.errs.length === 0 && p2.errs.length === 0, [...page.errs, ...p2.errs].join(' | '));
});
test('Privacy: il bollino apre il centro privacy; frase segreta (cifrati a riposo, bloccati alla riapertura), scadenza automatica, nessuna traccia, cancella tutto', async b => {
  const { page } = await open(b, 'desk1440');
  await page.evaluate(() => { localStorage.setItem('officina-profilo', JSON.stringify({ nome: 'Prova', cf: 'PRVPRV80A01H501X' })); localStorage.setItem('officina-favs', '["unisci"]'); });
  await page.locator('.privacy').click(); await page.waitForSelector('.pd-modal');
  const nRows = await page.waitForFunction(() => document.querySelectorAll('.pd-modal .pd-item').length >= 5, null, { timeout: 10000 }).then(() => page.locator('.pd-modal .pd-item').count()).catch(() => page.locator('.pd-modal .pd-item').count());
  ok(nRows === 5, 'righe del centro privacy: ' + nRows);
  // proporzioni: la finestra sta nello schermo e le righe non prendono stili di altre parti dell'app
  const geo = await page.evaluate(() => { const m = document.querySelector('.pd-modal').getBoundingClientRect(), s = getComputedStyle(document.querySelector('.pd-size')); return { top: m.top, bottom: m.bottom, vh: innerHeight, border: s.borderRightStyle }; });
  ok(geo.top >= 0 && geo.bottom <= geo.vh && geo.border === 'none', 'centro privacy sproporzionato: ' + JSON.stringify(geo));
  await page.locator('.pd-modal .btn', { hasText: 'Proteggi con una frase segreta' }).click();
  // (si lavora dentro la finestra della frase: un'altra finestra che si apre nel frattempo, come le novità, non deve confondere la prova)
  const fin = page.locator('.modal', { has: page.locator('input[type=password]') }).last(), pw = fin.locator('input[type=password]');
  await pw.nth(1).waitFor(); await pw.nth(0).fill('corta'); await pw.nth(1).fill('corta'); 
  // il messaggio compare al clic: se il clic cade mentre la finestra sta ancora entrando si ripete (la frase corta non chiude nulla)
  ok(await diventa(async () => { await fin.locator('.btn', { hasText: 'Conferma' }).click({ timeout: 5000 }); return fin.getByText('Almeno 8 caratteri').isVisible(); }), 'frase troppo corta accettata');
  await pw.nth(0).fill('frase-di-prova-1'); await pw.nth(1).fill('frase-di-prova-1'); await fin.locator('.btn', { hasText: 'Conferma' }).click();
  const cifrato = () => page.evaluate(() => { const f = document.createElement('iframe'); document.body.append(f); const v = f.contentWindow.Storage.prototype.getItem.call(localStorage, 'officina-profilo'); f.remove(); return /^enc1:/.test(v || ''); });
  await diventa(cifrato); await fin.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  // a riposo il profilo è cifrato (lettura diretta dalla memoria del browser, senza passare dal centro privacy)
  const rawv = await page.evaluate(() => { const f = Object.getPrototypeOf(localStorage); const d = document.createElement('iframe'); document.body.append(d); const v = d.contentWindow.Storage.prototype.getItem.call(localStorage, 'officina-profilo'); d.remove(); return v; });
  ok(/^enc1:/.test(rawv || '') && !/PRVPRV/.test(rawv), 'il profilo non è cifrato a riposo: ' + String(rawv).slice(0, 30));
  await page.reload(); await page.waitForSelector('.intent, .tool-card'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => localStorage.getItem('officina-profilo')) === null, 'dopo la riapertura il profilo si legge senza la frase');
  ok(await page.evaluate(() => file360.Privacy.unlock('sbagliata')) === false, 'frase sbagliata accettata');
  ok(await page.evaluate(async () => await file360.Privacy.unlock('frase-di-prova-1') && JSON.parse(localStorage.getItem('officina-profilo')).cf), 'frase giusta: profilo non leggibile');
  // scadenza: un progetto vecchio di 100 giorni sparisce all'apertura (90 giorni di base), uno recente resta
  await page.evaluate(async () => { await file360.Store.put('progetti', { id: 'pvecchio', name: 'vecchio', created: Date.now() - 100 * 864e5, updated: Date.now() - 100 * 864e5, versions: [], files: [], results: [] }); await file360.Store.put('progetti', { id: 'pnuovo', name: 'nuovo', created: Date.now(), updated: Date.now(), versions: [], files: [], results: [] }); });
  await page.evaluate(() => file360.Privacy.startup()); await page.waitForTimeout(300);
  const ids = await page.evaluate(async () => (await file360.Store.all('progetti')).map(p => p.id));
  ok(!ids.includes('pvecchio') && ids.includes('pnuovo'), 'scadenza: ' + JSON.stringify(ids));
  // nessuna traccia: alla riapertura non resta niente (tranne la scelta stessa)
  await page.evaluate(() => file360.Privacy.setCfg({ ...file360.Privacy.cfg(), temp: true }));
  await page.reload(); await page.waitForSelector('.intent, .tool-card');
  await diventa(() => page.evaluate(async () => localStorage.getItem('officina-favs') === null && !(await file360.Store.all('progetti')).length)); await page.waitForTimeout(2500);   // vuoto, e niente si riscrive da solo
  const left = await page.evaluate(async () => ({ favs: localStorage.getItem('officina-favs'), prog: (await file360.Store.all('progetti')).length }));
  ok(left.favs === null && left.prog === 0, 'nessuna traccia: ' + JSON.stringify(left));
  // cancella tutto
  await page.evaluate(() => { file360.Privacy.setCfg({}); localStorage.setItem('officina-favs', '["x"]'); });
  await page.locator('.privacy').click(); await page.waitForSelector('.pd-modal'); page.once('dialog', d => d.accept());
  await page.locator('.pd-modal .btn', { hasText: 'Cancella tutto' }).click(); await page.waitForTimeout(600);
  ok(await page.evaluate(() => localStorage.getItem('officina-favs')) === null, 'cancella tutto non cancella le preferenze');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scrittura dal vivo: frecce su/giù e Inizio/Fine seguono le righe che si vedono (anche con Maiusc)', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['scansione-firma.pdf']);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1200);
  const k = await page.evaluate(() => window.__ed.pageData.get(0).blocks.find(b => b.scan && b.lines.length >= 2)?.key); ok(k, 'nessun paragrafo su più righe');
  const ln = page.locator(`.v-overlay .ln[data-key="${k}"]`); await ln.scrollIntoViewIfNeeded(); const r = await ln.boundingBox();
  await page.mouse.click(r.x + 30, r.y + 8); await page.waitForSelector('.it-text.editing.scan-live'); await page.waitForTimeout(700);
  const car = () => page.evaluate(() => { const c = document.querySelector('.sc-caret'); return c && c.style.display !== 'none' ? { x: parseFloat(c.style.left), y: parseFloat(c.style.top) } : null; });
  // dopo un tasto si legge il cursore quando si è spostato (al più 3 s): con le altre prove in corso 150 ms non bastavano
  const tasto = async k => { const p = JSON.stringify(await car()); await page.keyboard.press(k); for (let i = 0; i < 20 && JSON.stringify(await car()) === p; i++) await page.waitForTimeout(150); return car(); };
  const c0 = await car(); ok(c0, 'cursore non visibile');
  const c1 = await tasto('ArrowDown');
  ok(c1 && c1.y > c0.y + 5 && Math.abs(c1.x - c0.x) < 40, 'freccia giù: ' + JSON.stringify([c0, c1]));
  const c2 = await tasto('ArrowUp');
  ok(c2 && Math.abs(c2.y - c0.y) < 3 && Math.abs(c2.x - c0.x) < 12, 'freccia su (torna alla stessa colonna): ' + JSON.stringify([c0, c2]));
  const c3 = await tasto('End');
  const c4 = await tasto('Home');
  ok(c3.x > c0.x + 30 && c4.x < c0.x && Math.abs(c3.y - c0.y) < 3 && Math.abs(c4.y - c0.y) < 3, 'Inizio/Fine: ' + JSON.stringify([c0, c3, c4]));
  await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(150);
  ok(await page.locator('.sc-sel i').count() >= 1, 'Maiusc+freccia giù non seleziona');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica come Word: clic = cursore fra le lettere, trascinare seleziona (il paragrafo non si sposta), tasto destro = parola poi paragrafo con menu, frecce da un paragrafo all’altro', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  const st = () => page.evaluate(() => { const e = document.querySelector('.it-text.editing'), s = getSelection(); if (!e || !s.rangeCount || document.activeElement !== e) return null;
    const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(e); pre.setEnd(r.startContainer, r.startOffset);
    return { k: window.__ed.items[0].find(i => i.id === e.dataset.id)?.blockKey, a: pre.toString().length, sel: s.toString(), t: e.textContent }; });
  const keys = await page.evaluate(() => window.__ed.pageData.get(0).blocks.filter(b => !b.scan && b.lines.length >= 2).map(b => b.key)); ok(keys.length >= 4, 'paragrafi: ' + keys.length);
  const box = async k => { const l = page.locator(`.v-overlay .ln[data-key="${k}"]`).first(); await l.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(250); return l.boundingBox(); };
  // clic: un solo clic, il cursore cade fra le lettere sotto il puntatore (si scrive subito lì)
  let r = await box(keys[0]); const x = r.x + r.width * 0.37, y = r.y + 8;
  await page.mouse.click(x, y); await page.waitForTimeout(250); let s = await st();
  ok(s && s.k === keys[0] && s.sel === '' && s.a > 5, 'il clic non mette il cursore nel testo: ' + JSON.stringify(s));
  const cx = await page.evaluate(() => getSelection().getRangeAt(0).getClientRects()[0]?.x); ok(Math.abs(cx - x) < 6, `cursore a ${cx}, clic a ${x}`);
  await page.keyboard.type('XY'); s = await st(); ok(s.t.slice(s.a - 2, s.a) === 'XY', 'il testo non si scrive dove si è cliccato');
  // un altro paragrafo: basta un clic
  r = await box(keys[1]); await page.mouse.click(r.x + r.width * 0.5, r.y + 8); await page.waitForTimeout(250); s = await st();
  ok(s && s.k === keys[1], 'il clic su un altro paragrafo non ci entra: ' + JSON.stringify(s));
  // trascinare sul testo seleziona le parole e il paragrafo resta fermo
  r = await box(keys[2]); const y0 = await page.evaluate(k => window.__ed.pageData.get(0).blocks.find(b => b.key === k).y, keys[2]);
  await page.mouse.move(r.x + 40, r.y + 8); await page.mouse.down(); await page.mouse.move(r.x + 160, r.y + 8, { steps: 6 }); await page.mouse.move(r.x + 220, r.y + 30, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(250);
  s = await st(); ok(s && s.k === keys[2] && s.sel.length > 30, 'trascinando non si seleziona: ' + JSON.stringify(s));
  const it2 = await page.evaluate(k => window.__ed.items[0].find(i => i.blockKey === k)?.y, keys[2]); ok(Math.abs(it2 - y0) < 3, 'trascinando il paragrafo si è spostato: ' + it2 + ' / ' + y0);
  // tasto destro: la parola intera e il menu; di nuovo sulla stessa parola: tutto il paragrafo
  r = await box(keys[3]); const px = r.x + r.width * 0.45, py = r.y + 8;
  await page.mouse.click(px, py, { button: 'right' }); await page.waitForTimeout(300); s = await st();
  ok(s && s.k === keys[3] && /^[\p{L}\d]{2,}$/u.test(s.sel), 'il tasto destro non prende la parola: ' + JSON.stringify(s && s.sel));
  ok(await page.locator('.ed-cm .ed-cm-i').count() >= 7, 'manca il menu del tasto destro');
  await page.mouse.click(px, py, { button: 'right' }); await page.waitForTimeout(300); s = await st();
  ok(s.sel === s.t && s.t.length > 100, 'il secondo tasto destro non prende il paragrafo: ' + s.sel.slice(0, 40));
  await page.locator('.ed-cm-i', { hasText: 'Grassetto' }).click(); await page.waitForTimeout(250);
  ok(await page.evaluate(() => [...document.querySelectorAll('.it-text.editing .rn')].every(x => JSON.parse(x.dataset.p || '{}').b)), 'Grassetto dal menu non applicato a tutto il paragrafo');
  ok(await page.locator('.ed-cm').count() === 0, 'il menu resta aperto');
  // frecce: dalla fine del paragrafo, giù entra in quello sotto; su torna; ← dall'inizio va alla fine di quello sopra
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250); s = await st();
  ok(s && s.k === keys[4], 'freccia giù non passa al paragrafo sotto: ' + JSON.stringify(s && s.k));
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(250); s = await st(); ok(s && s.k === keys[3], 'freccia su non torna al paragrafo sopra');
  await page.keyboard.press('Control+Home'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(250); s = await st();
  ok(s && s.k === keys[2] && s.a === s.t.length, '← dall’inizio non va alla fine del paragrafo sopra: ' + JSON.stringify(s && [s.k, s.a, s.t.length]));
  // Backspace all'inizio unisce al paragrafo sopra, Canc alla fine a quello sotto
  const lunghezza = k => page.evaluate(k => window.__ed.items[0].find(i => i.blockKey === k && i.type === 'text')?.runs.map(r => r.t).join('').length ?? -1, k);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200); s = await st(); ok(s && s.k === keys[3] && s.a === 0, '→ dalla fine non va all’inizio del paragrafo sotto: ' + JSON.stringify(s && [s.k, s.a]));
  const n3 = s.t.length; await page.keyboard.press('Control+Home'); await page.keyboard.press('Backspace'); await page.waitForTimeout(300); s = await st();
  ok(s && s.k === keys[2] && (await lunghezza(keys[3])) === 0 && s.t.length > n3, 'Backspace all’inizio non unisce i paragrafi: ' + JSON.stringify(s && [s.k, s.t.length, n3]));
  ok(s.t.slice(s.a).startsWith('Il presente'), 'il cursore non sta dove si uniscono: ' + s.t.slice(s.a, s.a + 15));
  // (il paragrafo unito prende il posto di tutti e due: il testo sotto sale a chiudere il buco, come in Word)
  const buco = await page.evaluate(k => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === k && i.type === 'text'), c = md.flusso.colonnaSotto(0, [A], A.y + A.h, false).colonna[0]; return { fondo: A.y + A.h, sotto: c?.top, lh: A.lh }; }, keys[2]);
  ok(buco.sotto >= buco.fondo - 0.5 && buco.sotto - buco.fondo < buco.lh * 2, 'unendo due paragrafi il testo sotto non ha chiuso il buco (o si sovrappone): ' + JSON.stringify(buco));
  await page.keyboard.press('Control+End'); await page.keyboard.press('Delete'); await page.waitForTimeout(300); s = await st();
  ok(s && s.k === keys[2] && (await lunghezza(keys[4])) === 0, 'Canc alla fine non unisce il paragrafo sotto');
  // Maiusc+Invio va a capo nello stesso paragrafo; Invio lo divide in due (il secondo sotto, con lo spazio tra i paragrafi)
  await page.keyboard.press('Shift+Enter'); await page.keyboard.type('RIGA DUE'); await page.waitForTimeout(200);
  const tm = await page.evaluate(() => document.querySelector('.it-text.editing')?.innerText || ''); ok(/\nRIGA DUE/.test(tm), 'Maiusc+Invio non va a capo nello stesso paragrafo: ' + JSON.stringify(tm.slice(-30)));
  await page.keyboard.press('Control+Home'); for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  const t0 = (await st()).t; await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const div = await page.evaluate(k => { const its = window.__ed.items[0].filter(i => i.type === 'text'), a = its.find(i => i.blockKey === k), ed = document.querySelector('.it-text.editing'), b = its.find(i => i.id === ed?.dataset.id); return a && b && { a: a.runs.map(r => r.t).join(''), b: b.runs.map(r => r.t).join('') || ed.innerText, sotto: b.y - (a.y + a.h), nuovo: !b.blockKey }; }, keys[2]);
  ok(div && div.nuovo && div.a === t0.slice(0, 12) && t0.slice(12).startsWith(div.b.slice(0, 20)) && div.sotto > 0, 'Invio non divide il paragrafo: ' + JSON.stringify(div));
  // il paragrafo sotto è sceso: non si sovrappone a quello nuovo
  const giu = await page.evaluate(k => { const its = window.__ed.items[0], ed = its.find(i => i.id === document.querySelector('.it-text.editing')?.dataset.id), sotto = its.find(i => i.blockKey === k && i.type === 'text'); return ed && sotto ? [sotto.y, ed.y + ed.h] : null; }, keys[5]);
  ok(giu && giu[0] >= giu[1] - 0.5, 'il testo sotto non è sceso: ' + JSON.stringify(giu));
  await page.keyboard.type('NUOVO '); await page.waitForTimeout(150); ok(/^NUOVO /.test(await page.evaluate(() => document.querySelector('.it-text.editing')?.innerText || '')), 'dopo Invio non si scrive all’inizio del nuovo paragrafo');
  // la cornice mentre si scrive è un filo leggero
  const cornice = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.it-text.editing')); return [c.outlineWidth, c.outlineStyle, c.boxShadow]; });
  ok(cornice[0] === '1px' && cornice[1] === 'dashed' && cornice[2] === 'none', 'cornice: ' + cornice);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250); ok(await page.locator('.it-text.editing').count() === 0, 'Esc non conferma');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › il testo sotto risale quando il paragrafo si accorcia (torna dov’era); se sotto manca poco posto «Stringi per farlo stare» lo fa stare', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  const keys = await page.evaluate(() => window.__ed.pageData.get(0).blocks.filter(b => !b.scan && b.kind !== 'cell' && b.lines.length >= 2).sort((a, b) => a.y - b.y).map(b => b.key));
  const yDi = k => page.evaluate(k => { const md = window.__ed, i = md.items[0].find(i => i.blockKey === k && i.type === 'text'); return i ? i.y : md.pageData.get(0).blocks.find(b => b.key === k).y; }, k);
  const entra = async k => { const l = page.locator(`.v-overlay .ln[data-key="${k}"], .v-overlay .it-text[data-id="${await page.evaluate(k => window.__ed.items[0].find(i => i.blockKey === k)?.id || '', k)}"]`).first(); await l.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(250); const r = await l.boundingBox(); await page.mouse.click(r.x + 30, r.y + 6); await page.waitForTimeout(250); };
  // una riga in più nel primo paragrafo: il secondo scende; tolta la riga, risale esattamente dov'era
  const y1 = await yDi(keys[1]);
  await entra(keys[0]); await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('X'); await page.keyboard.press('Escape'); // il paragrafo spostato si illumina per un attimo
  ok(await diventa(async () => page.evaluate(k => { const id = window.__ed.items[0].find(i => i.blockKey === k)?.id; return document.getAnimations().some(a => a.effect?.target?.dataset?.id === id); }, keys[1])), 'il paragrafo spostato non si illumina'); await page.waitForTimeout(250);
  const y1giu = await yDi(keys[1]); ok(y1giu > y1 + 5, 'il paragrafo sotto non è sceso: ' + [y1, y1giu]);
  // (convertito in elemento modificabile, il paragrafo si allinea sulla prima riga: la sua posizione «com’era» è quella)
  const y1doc = await page.evaluate(k => window.__ed.items[0].find(i => i.blockKey === k)?.yDoc, keys[1]); ok(Math.abs(y1doc - y1) < 1.5, 'posizione di partenza: ' + [y1, y1doc]);
  await entra(keys[0]); await page.keyboard.press('Control+End'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const y1su = await yDi(keys[1]); ok(Math.abs(y1su - y1doc) < 0.1, 'il paragrafo sotto non è risalito dov’era: ' + [y1doc, y1giu, y1su]);
  // «Stringi per farlo stare»: gli ultimi due paragrafi portati in fondo alla pagina, con poco posto sotto
  const [ka, kb] = keys.slice(-2);
  const pos = await page.evaluate(([ka, kb]) => {
    const md = window.__ed, prendi = k => md.items[0].find(i => i.blockKey === k && i.type === 'text') || md.convertBlock(0, k), A = prendi(ka), B = prendi(kb), limite = md.md.viewer.vh - 4;
    A.y = limite - (A.h + 0.2 * A.lh + B.h) - 0.75 * A.lh; B.y = A.y + A.h + 0.2 * A.lh; md.md.render();
    return { limite, lh: A.lh };
  }, [ka, kb]);
  // (portati in fondo coprono altri paragrafi: si entra nel primo dal codice, non col clic)
  await page.evaluate(ka => { const md = window.__ed.md; md.selId = window.__ed.items[0].find(i => i.blockKey === ka && i.type === 'text').id; md.startTextEdit(md.find(md.selId).it); }, ka); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('X'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(300);
  const bottone = page.locator('.toast .toast-b', { hasText: 'Stringi per farlo stare' }); ok((await bottone.count()) === 1, 'manca «Stringi per farlo stare» nell’avviso');
  await bottone.click(); await page.waitForTimeout(400);
  const dopo = await page.evaluate(([ka, kb]) => { const md = window.__ed, A = md.items[0].find(i => i.blockKey === ka && i.type === 'text'), B = md.items[0].find(i => i.blockKey === kb && i.type === 'text'); return { lh: A.lh, aBot: A.y + A.h, bTop: B.y, bBot: B.y + B.h }; }, [ka, kb]);
  ok(dopo.lh < pos.lh && dopo.lh >= pos.lh * 0.85 - 0.01, 'interlinea non stretta o stretta troppo: ' + JSON.stringify([pos, dopo]));
  ok(dopo.bBot <= pos.limite + 0.5 && dopo.bTop >= dopo.aBot - 0.5, 'non ci sta ancora o si sovrappone: ' + JSON.stringify([pos, dopo]));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  const lhAnn = await page.evaluate(ka => window.__ed.items[0].find(i => i.blockKey === ka && i.type === 'text')?.lh, ka); ok(Math.abs(lhAnn - pos.lh) < 0.01, 'Ctrl+Z non annulla lo stringi: ' + [lhAnn, pos.lh]);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
// il testo di tutte le pagine nell'ordine in cui si legge (senza intestazioni ripetute), e i riquadri di ogni pagina
const pagineDiTesto = page => page.evaluate(() => {
  const md = window.__ed.md, testo = [], riquadri = [];
  for (let pi = 0; pi < md.items.length; pi++) {
    const conv = new Set(md.items[pi].filter(i => i.blockKey).map(i => i.blockKey)),
      L = [...md.items[pi].filter(i => i.type === 'text' && md.textOf(i.runs).trim()).map(i => ({ y: i.y, bot: i.y + i.h, t: md.textOf(i.runs), id: i.id, flusso: !!i.flusso })),
        ...(md.pageData.get(pi)?.blocks || []).filter(b => !conv.has(b.key)).map(b => ({ y: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)), t: md.textOf(b.runs), key: b.key }))].sort((a, b) => a.y - b.y);
    riquadri.push(L);
    testo.push(...L.map(x => x.t).filter(t => !/^(Contratto di fornitura n\. 145\/2026|Pagina \d di \d)$/.test(t.trim())));
  }
  return { testo: testo.join(' ').replace(/\s+/g, ' ').trim(), riquadri, vh: md.viewer.vh };
});
test('Modifica › il testo passa da solo alla pagina dopo come in Word: le righe in fondo alla pagina, nell’ordine, sotto l’intestazione; se anche la pagina dopo si riempie si continua', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__ed.md.ensurePage(i); });
  const prima = await pagineDiTesto(page), aggiunta = Array.from({ length: 16 }, (_, i) => `Riga aggiunta numero ${i + 1} con parole in più per allungare il paragrafo di una riga intera.`).join(' ');
  // nel primo paragrafo della pagina 1 si scrive molto testo: sotto non c'è posto nemmeno stringendo gli spazi
  await page.evaluate(() => { const md = window.__ed.md, A = md.convertBlock(0, '0:2'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End'); await page.keyboard.insertText(' ' + aggiunta); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  // nessun clic: come in Word il testo passa da solo alla pagina dopo, e l'avviso offre «Annulla»
  await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(400);
  ok(await page.locator('.toast .toast-b', { hasText: 'Annulla' }).count() === 1, 'nell’avviso manca «Annulla»');
  const dopo = await pagineDiTesto(page);
  // il testo si legge come prima (con l'aggiunta al suo posto): niente perso, niente doppio, niente fuori ordine
  const atteso = prima.testo.replace(/(Il presente contratto disciplina[^]*?)( Il presente contratto disciplina)/, (m, a, b2) => a + ' ' + aggiunta + b2);
  ok(dopo.testo === atteso.replace(/\s+/g, ' '), 'il testo non si legge più nell’ordine giusto:\n' + dopo.testo.slice(0, 600) + '\n---\n' + atteso.slice(0, 600));
  // ogni pagina: niente sovrapposizioni e niente fuori dal foglio; le intestazioni restano dov'erano, in cima
  dopo.riquadri.forEach((L, pi) => L.forEach((x, k) => {
    ok(x.bot <= dopo.vh - 3.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» esce dal foglio (${Math.round(x.bot)})`);
    ok(!k || x.y >= L[k - 1].bot - 0.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» si sovrappone a quello sopra: ` + JSON.stringify(L.map(q => [q.key || (q.flusso ? 'F' : '?'), Math.round(q.y), Math.round(q.bot)])));
  }));
  for (const pi of [1, 2]) {
    const L = dopo.riquadri[pi];
    // («Pagina 2 di 3» è diventato «Pagina 2 di 4»: c'è una pagina in più)
    ok(L[0].key === `${pi}:0` && (L[1].key === `${pi}:1` || L[1].t === `Pagina ${pi + 1} di 4`) && Math.abs(L[1].y - prima.riquadri[pi][1].y) < 2, `pagina ${pi + 1}: l’intestazione non è più in cima: ` + JSON.stringify(L.slice(0, 3).map(x => [x.t.slice(0, 20), x.y])));
    ok(L[2].flusso, `pagina ${pi + 1}: sotto l’intestazione non c’è il testo arrivato dalla pagina prima`);
  }
  // l'ultima pagina si è riempita: in fondo se n'è aggiunta una uguale, con il testo che non stava
  ok(await page.locator('.toast', { hasText: 'continua da solo fino alla pagina 4 (una pagina nuova in fondo)' }).count() === 1, 'manca l’avviso che dice fin dove continua: ' + (await page.locator('.toast').allInnerTexts()).join(' | '));
  const nuova = await page.evaluate(() => { const md = window.__ed.md; return { N: md.N, pagine: md.doc.numPages, miniature: document.querySelectorAll('.v-th').length, testo: md.items[3].filter(i => i.flusso).length, vh: md.viewer.vh }; });
  ok(nuova.N === 4 && nuova.pagine === 4 && nuova.miniature === 4 && nuova.testo >= 1, 'la pagina nuova in fondo non c’è o è vuota: ' + JSON.stringify(nuova));
  // la pagina nuova ha la stessa intestazione dell'ultima, con il numero giusto; nelle altre «di 3» è diventato «di 4»
  const teste = await page.evaluate(() => { const md = window.__ed.md, t = pi => [...md.items[pi].filter(i => i.type === 'text').map(i => [md.textOf(i.runs), Math.round(i.y)]), ...md.pageData.get(pi).blocks.filter(b => !md.items[pi].some(i => i.blockKey === b.key)).map(b => [md.textOf(b.runs), Math.round(b.y)])].filter(([x]) => /^(Contratto di fornitura|Pagina \d)/.test(x)).sort((a, b) => a[1] - b[1]); return [0, 1, 2, 3].map(t); });
  ok(JSON.stringify(teste[3].map(x => x[0])) === JSON.stringify(['Contratto di fornitura n. 145/2026', 'Pagina 4 di 4']) && teste[3].every((x, k) => Math.abs(x[1] - teste[2][k][1]) <= 1), 'la pagina nuova non ha l’intestazione dell’ultima: ' + JSON.stringify(teste));
  ok([0, 1, 2].every(pi => teste[pi].some(x => x[0] === `Pagina ${pi + 1} di 4`)), '«Pagina N di 3» non è diventato «di 4»: ' + JSON.stringify(teste));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => [1, 2].every(p => !window.__ed.md.items[p].some(i => i.flusso))), 'Ctrl+Z non riporta il testo nella pagina 1');
  // la pagina aggiunta, rimasta vuota, sparisce subito; i numeri tornano «di 3»
  await page.waitForFunction(() => window.__ed.md.N === 3 && window.__ed.md.doc.numPages === 3, null, { timeout: 10000 }).catch(() => {});
  const via = await page.evaluate(() => { const md = window.__ed.md; return { N: md.N, pagine: md.doc.numPages, miniature: document.querySelectorAll('.v-th').length, numeri: md.items.flat().filter(i => i.numera).length }; });
  ok(via.N === 3 && via.pagine === 3 && via.miniature === 3 && via.numeri === 0, 'dopo Ctrl+Z la pagina aggiunta vuota è rimasta, o i numeri «di 4»: ' + JSON.stringify(via));
  // la pagina aggiunta, rimasta vuota, non si salva (con un'altra modifica nella pagina 1)
  await page.evaluate(() => { const md = window.__ed.md, A = md.convertBlock(0, '0:3'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Fine.'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const salvate = await page.evaluate(async a => (await file360.pdfDocument({ data: new Uint8Array(a) }).promise).numPages, [...require('fs').readFileSync(await dl.path())]);
  ok(salvate === 3, 'il PDF salvato dopo Ctrl+Z ha ' + salvate + ' pagine (la pagina vuota aggiunta doveva sparire)');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › accorciando il paragrafo il testo passato alla pagina dopo torna su, come in Word, e la pagina aggiunta vuota sparisce', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__ed.md.ensurePage(i); });
  const prima = await pagineDiTesto(page), aggiunta = Array.from({ length: 16 }, (_, i) => `Riga aggiunta numero ${i + 1} con parole in più per allungare il paragrafo di una riga intera.`).join(' ');
  const scrivi = async (testo, tutto) => {
    await page.evaluate(() => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === '0:2') || md.convertBlock(0, '0:2'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
    if (tutto) await page.keyboard.press('Control+a'); else await page.keyboard.press('Control+End');
    await page.keyboard.insertText(testo); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(600);
  };
  const A0 = await page.evaluate(() => window.__ed.md.textOf(window.__ed.md.pageData.get(0).blocks.find(b => b.key === '0:2').runs));
  await scrivi(' ' + aggiunta);
  ok(await page.evaluate(() => window.__ed.md.N) === 4, 'il testo non è passato fino a una pagina nuova');
  // si toglie quasi tutto quello che si era scritto: resta la prima frase
  const resta = aggiunta.split('. ')[0] + '.';
  await scrivi(A0 + ' ' + resta, true);
  const dopo = await pagineDiTesto(page);
  const atteso = prima.testo.replace(/(Il presente contratto disciplina[^]*?)( Il presente contratto disciplina)/, (m, a, b2) => a + ' ' + resta + b2);
  ok(dopo.testo === atteso.replace(/\s+/g, ' '), 'il testo tornato su non si legge nell’ordine giusto:\n' + dopo.testo.slice(0, 700) + '\n---\n' + atteso.slice(0, 700));
  dopo.riquadri.forEach((L, pi) => L.forEach((x, k) => {
    ok(x.bot <= dopo.vh - 3.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» esce dal foglio (${Math.round(x.bot)})`);
    ok(!k || x.y >= L[k - 1].bot - 0.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» si sovrappone a quello sopra: ` + JSON.stringify(L.map(q => [q.key || (q.flusso ? 'F' : '?'), Math.round(q.y), Math.round(q.bot)])));
  }));
  // la pagina aggiunta è sparita, «di 4» è tornato «di 3», e le pagine 2 e 3 cominciano come nel PDF
  await page.waitForFunction(() => window.__ed.md.N === 3, null, { timeout: 10000 }).catch(() => {});
  const r = await page.evaluate(() => { const md = window.__ed.md; return { N: md.N, pagine: md.doc.numPages, miniature: document.querySelectorAll('.v-th').length, numeri: md.items.flat().filter(i => i.numera).length, pezzi: md.items.flat().filter(i => i.flusso).length }; });
  ok(r.N === 3 && r.pagine === 3 && r.miniature === 3 && r.numeri === 0, 'la pagina aggiunta, ora vuota, è rimasta: ' + JSON.stringify(r));
  for (const pi of [1, 2]) ok(dopo.riquadri[pi].slice(0, 3).every((x, k) => x.key === prima.riquadri[pi][k].key || Math.abs(x.y - prima.riquadri[pi][k].y) < 1), `pagina ${pi + 1}: non comincia più come nel PDF: ` + JSON.stringify(dopo.riquadri[pi].slice(0, 3).map(x => [x.t.slice(0, 20), Math.round(x.y)])));
  // un solo Ctrl+Z torna a prima di aver accorciato (testo di nuovo fino alla pagina 4)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => window.__ed.md.items.flat().filter(i => i.flusso).length) > r.pezzi, 'Ctrl+Z non riporta il testo com’era prima di accorciarlo');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › mentre scrivi il testo sotto scende subito, e quando la pagina è piena le righe passano alla pagina dopo senza smettere di scrivere', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__ed.md.ensurePage(i); });
  const prima = await pagineDiTesto(page);
  await page.evaluate(() => { const md = window.__ed.md, A = md.convertBlock(0, '0:2'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End');
  const y0 = await page.evaluate(() => { const md = window.__ed.md, b = md.pageData.get(0).blocks.find(b => b.key === '0:3'); return b.y; });
  // una riga e mezza in più: il paragrafo sotto scende mentre si scrive ancora
  await page.keyboard.type(' Una frase scritta adesso, lettera per lettera, che allunga il paragrafo di più di una riga intera.', { delay: 4 });
  const su = await quando(() => page.evaluate(() => { const md = window.__ed.md, x = md.items[0].find(i => i.blockKey === '0:3'); return { scrivendo: !!md.editing, y: x?.y, vede: !!(x && document.querySelector(`.v-overlay .it[data-id="${x.id}"]`)) }; }), su => su.scrivendo && su.y > y0 + 5 && su.vede);
  ok(su.scrivendo && su.y > y0 + 5 && su.vede, 'il paragrafo sotto non è sceso mentre si scriveva: ' + JSON.stringify({ ...su, y0 }));
  // tanto testo: la pagina si riempie, le righe passano alla pagina dopo e si continua a scrivere
  const frasi = Array.from({ length: 9 }, (_, i) => `Frase ${i + 1} scritta senza fermarsi, con abbastanza parole da occupare quasi una riga intera.`);
  for (const f of frasi) await page.keyboard.type(' ' + f, { delay: 2 });
  await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(500);
  await page.keyboard.type(' Ultima.', { delay: 10 }); await page.waitForTimeout(300);
  const r = await page.evaluate(() => { const md = window.__ed.md, e = md.editing; return { scrivendo: !!e, testo: e && md.textOf(md.readRuns(e.el, e.it.def)), pi: e && md.find(e.it.id)?.pi, pagina: md.viewer.page }; });
  ok(r.scrivendo && r.testo.endsWith(frasi.at(-1) + ' Ultima.'), 'non si scrive più in fondo al testo: ' + JSON.stringify(r).slice(0, 400));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(300);
  const dopo = await pagineDiTesto(page),
    atteso = prima.testo.replace(/(Il presente contratto disciplina[^]*?)( Il presente contratto disciplina)/, (m, a, b2) => a + ' Una frase scritta adesso, lettera per lettera, che allunga il paragrafo di più di una riga intera. ' + frasi.join(' ') + ' Ultima.' + b2);
  ok(dopo.testo === atteso.replace(/\s+/g, ' '), 'il testo scritto non si legge nell’ordine giusto:\n' + dopo.testo.slice(0, 900) + '\n---\n' + atteso.slice(0, 900));
  dopo.riquadri.forEach((L, pi) => L.forEach((x, k) => {
    ok(x.bot <= dopo.vh - 3.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» esce dal foglio (${Math.round(x.bot)})`);
    ok(!k || x.y >= L[k - 1].bot - 0.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» si sovrappone a quello sopra: ` + JSON.stringify(L.map(q => [q.key || (q.flusso ? 'F' : '?'), Math.round(q.y), Math.round(q.bot)])));
  }));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › cancellando, il testo passato alla pagina dopo torna su mentre scrivi (anche il seguito del paragrafo, al cursore); Canc su un paragrafo scelto fa tornare su il resto', async b => {
  let { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__ed.md.ensurePage(i); });
  const prima = await pagineDiTesto(page), righe = n => Array.from({ length: n }, (_, i) => `Riga aggiunta numero ${i + 1} con parole in più per allungare il paragrafo di una riga intera.`).join(' ');
  const scrivi = async (key, testo) => {
    await page.evaluate(k => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === k) || md.convertBlock(0, k); md.selId = A.id; md.startTextEdit(A); }, key); await page.waitForTimeout(250);
    await page.keyboard.press('Control+End'); await page.keyboard.insertText(' ' + testo); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(600);
  };
  const fermo = () => page.waitForFunction(() => !window.__ed.md.flussoInCorso && !window.__ed.md.tasti, null, { timeout: 15000 });
  // 1) il paragrafo è tanto lungo che passa anche lui in parte alla pagina 2; cancellando dalla fine, il suo seguito torna su
  //    mentre si scrive ancora, e si continua a scrivere dove si era
  await scrivi('0:2', righe(48));
  const catena = id => page.evaluate(id => { const md = window.__ed.md; return md.items.flatMap((L, pi) => L.filter(i => i.type === 'text' && (i.id === id || i.segue === id)).map(i => [pi, i.y, md.textOf(i.runs)])).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]).join(' ').replace(/\s+/g, ' ').trim(); }, id);
  const s1 = await page.evaluate(() => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === '0:2'); return { id: A.id, t0: md.textOf(A.runs), seguito: md.items[1].filter(i => i.segue === A.id).map(i => md.textOf(i.runs).length), c0: md.items[1].filter(i => i.segue === A.id).map(i => md.textOf(i.runs)).join(' ') }; });
  ok(s1.seguito.length === 1 && s1.seguito[0] > 300, 'il paragrafo non è passato in parte alla pagina 2: ' + JSON.stringify(s1));
  await page.evaluate(id => { const md = window.__ed.md, A = md.find(id).it; md.selId = A.id; md.startTextEdit(A); }, s1.id); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End');
  for (let i = 0; i < 500; i++) await page.keyboard.press('Backspace');
  await page.waitForTimeout(600); await fermo(); await page.waitForTimeout(300);
  const s2 = await page.evaluate(id => { const md = window.__ed.md, e = md.editing; return { scrivendo: e?.it.id === id, seguito: md.items[1].filter(i => i.segue === id).map(i => md.textOf(i.runs).length) }; }, s1.id);
  ok(s2.scrivendo && s2.seguito.length === 1 && s2.seguito[0] < s1.seguito[0] - 300, 'cancellando il seguito non è tornato su (o non si scrive più): ' + JSON.stringify([s1, s2]));
  await page.keyboard.type(' QUI', { delay: 15 }); await page.keyboard.press('Escape'); await page.waitForTimeout(400); await fermo(); await page.waitForTimeout(400);
  const dopo = await pagineDiTesto(page), atteso = (s1.t0.slice(0, -500) + ' QUI ' + s1.c0).replace(/\s+/g, ' ').trim(), letto = await catena(s1.id);
  ok(letto === atteso, 'il paragrafo non si legge nell’ordine giusto: ' + JSON.stringify([letto.length, atteso.length, letto.slice(-700), atteso.slice(-700)]));
  dopo.riquadri.forEach((L, pi) => L.forEach((x, k) => ok(!k || x.y >= L[k - 1].bot - 0.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» si sovrappone a quello sopra`)));
  // 2) Canc su un paragrafo scelto: il testo passato alle pagine dopo torna su, la pagina aggiunta sparisce; Ctrl+Z rimette tutto
  ok(page.errs.length === 0, page.errs.join(' | '));
  ({ page } = await open(b, 'desk1440')); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__ed.md.ensurePage(i); });
  await scrivi('0:3', righe(16));
  const c1 = await page.evaluate(() => { const md = window.__ed.md; return { N: md.N, giu: md.items.slice(1).flat().filter(i => i.flusso && md.textOf(i.runs).trim()).length }; });
  ok(c1.N === 4 && c1.giu >= 3, 'il testo non è passato alle pagine dopo: ' + JSON.stringify(c1));
  await page.evaluate(() => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === '0:3'); md.setMode('select'); md.selId = A.id; md.render(); document.activeElement?.blur?.(); }); await page.waitForTimeout(300);
  await page.keyboard.press('Delete'); await page.waitForTimeout(500); await fermo();
  await page.waitForFunction(() => window.__ed.md.N === 3, null, { timeout: 10000 }).catch(() => {});
  const c2 = await page.evaluate(() => { const md = window.__ed.md; return { N: md.N, giu: md.items.slice(1).flat().filter(i => i.flusso && md.textOf(i.runs).trim()).length }; });
  ok(c2.N === 3 && c2.giu === 0, 'dopo Canc il testo non è tornato su: ' + JSON.stringify(c2));
  const tolto = await pagineDiTesto(page);
  tolto.riquadri.forEach((L, pi) => L.forEach((x, k) => ok(!k || x.y >= L[k - 1].bot - 0.5, `dopo Canc, pagina ${pi + 1}: «${x.t.slice(0, 30)}» si sovrappone a quello sopra`)));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(800); await fermo();
  await page.waitForFunction(() => window.__ed.md.N === 4, null, { timeout: 10000 }).catch(() => {});
  const c3 = await page.evaluate(() => { const md = window.__ed.md; return { N: md.N, giu: md.items.slice(1).flat().filter(i => i.flusso && md.textOf(i.runs).trim()).length }; });
  ok(c3.N === 4 && c3.giu === c1.giu, 'Ctrl+Z dopo Canc non rimette il testo nelle pagine dopo: ' + JSON.stringify([c1, c3]));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
// un PDF con intestazione (linea blu), piè di pagina (cornice blu) e, nel corpo della pagina 1, un'immagine e una tabella fra i paragrafi
async function pdfConOggetti() {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), fs = require('fs'), os = require('os'), path = require('path');
  const doc = await PDFDocument.create(), F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold), png = await doc.embedPng(fs.readFileSync(fx('timbro.png')));
  const frase = 'Il presente accordo regola i rapporti fra le parti per la fornitura dei servizi descritti negli allegati, con le modalità e nei tempi indicati qui di seguito.';
  const para = (p, y, n) => {
    const parole = (frase + ' ' + frase + ' ' + frase).split(' ');
    let riga = '', k = 0;
    for (const w of parole) {
      if ((riga + ' ' + w).length > 88) { p.drawText(riga.trim(), { x: 60, y, size: 11, font: F }); y -= 14; riga = ''; if (++k >= n) return y - 8; }
      riga += ' ' + w;
    }
    p.drawText(riga.trim(), { x: 60, y, size: 11, font: F }); return y - 22;
  };
  for (let n = 1; n <= 2; n++) {
    const p = doc.addPage([595, 842]);
    p.drawText('Studio Rossi & Associati', { x: 60, y: 800, size: 12, font: B });
    p.drawLine({ start: { x: 60, y: 792 }, end: { x: 535, y: 792 }, thickness: 1, color: rgb(0.2, 0.3, 0.6) });
    p.drawRectangle({ x: 60, y: 30, width: 475, height: 26, borderColor: rgb(0.2, 0.3, 0.6), borderWidth: 1 });
    p.drawText('Via Roma 1, Milano - Pagina ' + n, { x: 70, y: 39, size: 9, font: F });
    let y = 760;
    p.drawText(n === 1 ? 'Art. 1 - Oggetto' : 'Art. 3 - Corrispettivo', { x: 60, y, size: 11, font: B }); y -= 18;
    if (n === 2) { y = para(p, y, 4); para(p, y, 3); continue; }
    y = para(p, y, 4); y = para(p, y, 3);
    p.drawImage(png, { x: 60, y: y - 70, width: 120, height: 70 }); y -= 84;
    y = para(p, y, 3);
    const top = y + 4, celle = [['Voce', 'Quantità', 'Prezzo'], ['Servizio A', '2', '100,00'], ['Servizio B', '1', '250,00']];
    // (sfondi colorati: la riga dei titoli e quella di «Servizio B»)
    p.drawRectangle({ x: 60, y: top - 18, width: 475, height: 18, color: rgb(0.86, 0.9, 0.95) });
    p.drawRectangle({ x: 60, y: top - 54, width: 475, height: 18, color: rgb(1, 0.95, 0.8) });
    for (let r = 0; r <= 3; r++) p.drawLine({ start: { x: 60, y: top - r * 18 }, end: { x: 535, y: top - r * 18 }, thickness: 0.8 });
    for (const c of [0, 160, 320, 475]) p.drawLine({ start: { x: 60 + c, y: top }, end: { x: 60 + c, y: top - 54 }, thickness: 0.8 });
    celle.forEach((r, i) => r.forEach((t, j) => p.drawText(t, { x: 65 + [0, 160, 320][j], y: top - i * 18 - 13, size: 10, font: F })));
    y = top - 74;
    y = para(p, y, 4);
    p.drawText('Art. 2 - Durata', { x: 60, y, size: 11, font: B }); y -= 18;
    for (const k of [4, 4, 3, 4]) y = para(p, y, k);
  }
  const file = path.join(os.tmpdir(), 'accordo-oggetti.pdf'); fs.writeFileSync(file, await doc.save());
  return file;
}
test('Modifica › come in Word: togliendo o accorciando un paragrafo il testo sotto sale a chiudere il buco; immagini e tabelle scendono, salgono e passano alla pagina dopo con il testo; la pagina aggiunta ha le linee dell’intestazione', async b => {
  const file = await pdfConOggetti(), fs = require('fs');
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', []);
  await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(file);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 2; i++) await window.__ed.md.ensurePage(i); });
  const fermo = () => page.waitForFunction(() => !window.__ed.md.flussoInCorso && !window.__ed.md.tasti, null, { timeout: 15000 });
  // dove sono i paragrafi (per chiave del PDF) e gli oggetti, e se qualcosa si sovrappone
  const stato = () => page.evaluate(() => {
    const md = window.__ed.md, pagine = md.items.map((L, pi) => {
      const conv = new Set(L.filter(i => i.blockKey).map(i => i.blockKey)), presi = new Set(md.oggettiDa(pi).map(o => o.key));
      return [...L.filter(i => (i.type === 'pdfobj' && !i.del) || (i.type === 'text' && !i.in && md.textOf(i.runs).trim())).map(i => ({ k: i.type === 'pdfobj' ? (i.tab ? 'TAB' : 'IMG') : i.blockKey || i.id, y: i.y, bot: i.y + i.h })),
        ...(md.pageData.get(pi)?.blocks || []).filter(b => !conv.has(b.key) && b.kind !== 'cell' && b.y < md.viewer.vh * 0.9 && b.y > md.viewer.vh * 0.05).map(b => ({ k: b.key, y: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)) })),
        ...(md.pageData.get(pi)?.ogg || []).filter(o => !presi.has(o.key) && !o.fisso).map(o => ({ k: o.tab ? 'TAB' : 'IMG', y: o.y0, bot: o.y1 }))].sort((a, b) => a.y - b.y);
    });
    return { N: md.N, pagine, ogg: md.pageData.get(0).ogg.map(o => ({ tab: !!o.tab, y: o.y0, fisso: !!o.fisso })) };
  });
  const sovrapposti = s => s.pagine.flatMap((L, pi) => L.filter((x, k) => k && x.y < L[k - 1].bot - 0.5).map(x => `pagina ${pi + 1}: ${x.k}`));
  const s0 = await stato(), y0 = k => s0.pagine[0].find(x => x.k === k)?.y;
  ok(s0.ogg.length === 2 && s0.ogg.some(o => o.tab) && s0.ogg.some(o => !o.tab) && s0.ogg.every(o => !o.fisso), 'l’immagine e la tabella del corpo non sono riconosciute: ' + JSON.stringify(s0.ogg));
  const yImg0 = s0.pagine[0].find(x => x.k === 'IMG').y, yTab0 = s0.pagine[0].find(x => x.k === 'TAB').y;
  // 1) Canc su un paragrafo scelto: l'immagine sotto prende il suo posto, e tutto il resto (testo e tabella) sale della stessa misura
  await page.evaluate(() => { const md = window.__ed.md, A = md.convertBlock(0, '0:3'); md.setMode('select'); md.selId = A.id; md.render(); document.activeElement?.blur?.(); }); await page.waitForTimeout(300);
  await page.keyboard.press('Delete'); await page.waitForTimeout(500); await fermo(); await page.waitForTimeout(300);
  const s1 = await stato(), su = yImg0 - y0('0:3'), y1 = k => s1.pagine[0].find(x => x.k === k)?.y;
  ok(Math.abs(y1('IMG') - y0('0:3')) < 1.5, 'l’immagine sotto non ha preso il posto del paragrafo tolto: ' + JSON.stringify([y0('0:3'), yImg0, y1('IMG')]));
  ok(Math.abs(y1('0:4') - (y0('0:4') - su)) < 1.5 && Math.abs(y1('TAB') - (yTab0 - su)) < 1.5, 'il testo e la tabella sotto non sono saliti con l’immagine: ' + JSON.stringify([su, y0('0:4'), y1('0:4'), yTab0, y1('TAB')]));
  ok(!sovrapposti(s1).length, 'dopo Canc qualcosa si sovrappone: ' + sovrapposti(s1));
  // (a schermo: il ritaglio dell'immagine al posto nuovo, o l'anteprima della pagina che lo ha già, sotto il testo delle celle)
  await page.waitForFunction(() => [...document.querySelectorAll('.v-overlay .it-pdfobj')].length === 2 && (window.__ed.md.ghostPage(0) || [...document.querySelectorAll('.v-overlay .it-pdfobj')].every(e => /url\(/.test(e.style.background))), null, { timeout: 10000 });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  const s2 = await stato();
  ok(Math.abs(s2.pagine[0].find(x => x.k === 'IMG').y - yImg0) < 0.5 && Math.abs(s2.pagine[0].find(x => x.k === 'TAB').y - yTab0) < 0.5, 'Ctrl+Z non rimette l’immagine e la tabella: ' + JSON.stringify(s2.pagine[0]));
  // 2) accorciando di una riga un paragrafo mai toccato, quello sotto (mai spostato) sale di una riga
  await page.evaluate(() => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === '0:2') || md.convertBlock(0, '0:2'); md.setMode('edittext'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+Home'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500); await fermo();
  const s3 = await stato(), y3 = k => s3.pagine[0].find(x => x.k === k)?.y;
  ok(Math.abs(y0('0:3') - y3('0:3') - 14) < 2 && Math.abs(yImg0 - s3.pagine[0].find(x => x.k === 'IMG').y - 14) < 2, 'accorciando di una riga il testo sotto non è salito di una riga: ' + JSON.stringify([y0('0:3'), y3('0:3'), yImg0]));
  ok(!sovrapposti(s3).length, 'dopo l’accorciamento qualcosa si sovrappone: ' + sovrapposti(s3));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  // 3) tante righe nel primo paragrafo: l'immagine e la tabella scendono e passano intere alla pagina 2; se ne aggiunge una terza
  await page.evaluate(() => { const md = window.__ed.md, A = md.items[0].find(i => i.blockKey === '0:2') || md.convertBlock(0, '0:2'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End');
  for (let i = 0; i < 75; i++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type('riga ' + i, { delay: 5 }); }
  await page.waitForTimeout(600); await page.keyboard.press('Escape');
  await page.waitForTimeout(500); await fermo(); await page.waitForFunction(() => window.__ed.md.N === 3, null, { timeout: 15000 }).catch(() => {}); await fermo(); await page.waitForTimeout(500);
  const s4 = await stato(), dove = k => s4.pagine.findIndex(L => L.some(x => x.k === k));
  ok(s4.N === 3 && dove('IMG') === 1 && dove('TAB') === 1, 'l’immagine e la tabella non sono passate alla pagina 2: ' + JSON.stringify([s4.N, dove('IMG'), dove('TAB')]));
  ok(!sovrapposti(s4).length, 'dopo il passaggio qualcosa si sovrappone: ' + sovrapposti(s4));
  // salvato: immagine e tabella (con il suo testo, che si cerca ancora) nella pagina 2, non più nella 1; nella pagina aggiunta la
  // linea dell'intestazione e la cornice del piè di pagina (con «Pagina 3» una volta sola)
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const salvato = await page.evaluate(async a => {
    const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, O = file360.pdfjsLib?.OPS || window.pdfjsLib.OPS, out = [];
    for (let i = 1; i <= d.numPages; i++) {
      const p = await d.getPage(i), t = (await p.getTextContent()).items.map(x => x.str).join(' '), ops = await p.getOperatorList(),
        vp = p.getViewport({ scale: 1 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, blu = (x, y) => { const k = (Math.round(y) * c.width + Math.round(x)) * 4; return px[k + 2] > 150 && px[k + 2] - px[k] > 35; };
      const riga = y => { let n = 0; for (let x = 70; x < 525; x += 5) n += [-1, 0, 1].some(d => blu(x, y + d)) ? 1 : 0; return n; };
      out.push({ t, img: ops.fnArray.filter(f => f === O.paintImageXObject || f === O.paintJpegXObject).length + ops.fnArray.filter(f => f === O.paintFormXObjectBegin).length, img0: ops.fnArray.filter(f => f === O.paintImageXObject || f === O.paintJpegXObject).length, testa: riga(50), piede: riga(786) });
    }
    return out;
  }, [...fs.readFileSync(await dl.path())]);
  ok(salvato.length === 3, 'il PDF salvato non ha 3 pagine: ' + salvato.length);
  ok(!/Servizio A/.test(salvato[0].t) && /Servizio A/.test(salvato[1].t), 'la tabella salvata non è nella pagina 2 (o è rimasta anche nella 1): ' + JSON.stringify(salvato.map(x => x.t.slice(0, 80))));
  ok(salvato[0].img0 === 0 && salvato[1].img >= 1, 'l’immagine salvata non è passata alla pagina 2: ' + JSON.stringify(salvato.map(x => [x.img0, x.img])));
  ok(salvato[2].testa > 80 && salvato[2].piede > 80, 'nella pagina aggiunta mancano la linea dell’intestazione o la cornice del piè di pagina: ' + JSON.stringify(salvato.map(x => [x.testa, x.piede])));
  ok((salvato[2].t.match(/Pagina 3/g) || []).length === 1 && !/Pagina 2/.test(salvato[2].t), 'nella pagina aggiunta il piè di pagina è doppio o sbagliato: ' + salvato[2].t.slice(-120));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
// l'accordo con l'immagine e la tabella aperto in Modifica: dove sono i paragrafi, l'immagine e la tabella di ogni pagina
async function apriOggetti(b) {
  const file = await pdfConOggetti();
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', []);
  await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(file);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 2; i++) await window.__ed.md.ensurePage(i); window.__ed.md.render(); });
  const fermo = () => page.waitForFunction(() => !window.__ed.md.flussoInCorso && !window.__ed.md.tasti, null, { timeout: 15000 });
  const stato = () => page.evaluate(() => {
    const md = window.__ed.md, testo = i => md.textOf(i.runs || []).trim();
    return md.items.map((L, pi) => {
      const conv = new Set(L.filter(i => i.blockKey).map(i => i.blockKey)), presi = new Set(md.oggettiDa(pi).map(o => o.key)), fuori = md.flusso.ripetuti(pi);
      // (una tabella diventata di file360 per allungare le righe: conta lei, non le sue celle né la tabella del PDF sotto)
      const griglie = L.filter(i => i.type === 'grid' && i.orig);
      return [...L.filter(i => (i.type === 'pdfobj' && !i.del) || i.type === 'grid' || (i.type === 'text' && !i.in && !i.inGrid && !i.numera && testo(i) && !fuori.has(i.blockKey))).map(i => ({ k: i.type === 'pdfobj' || i.type === 'grid' ? (i.tab || i.type === 'grid' ? 'TAB' : 'IMG') : i.blockKey || i.id, t: i.type === 'text' ? testo(i) : '', id: i.id, y: i.y, bot: i.y + i.h, h: i.h })),
        ...(md.pageData.get(pi)?.blocks || []).filter(b => !conv.has(b.key) && !fuori.has(b.key) && b.kind !== 'cell' && b.srcs?.length).map(b => ({ k: b.key, t: md.textOf(b.runs).trim(), y: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)) })),
        ...(md.pageData.get(pi)?.ogg || []).filter(o => !presi.has(o.key) && !o.fisso && !griglie.some(g => g.orig.x0 < o.x1 && g.orig.x1 > o.x0 && g.orig.y0 < o.y1 && g.orig.y1 > o.y0)).map(o => ({ k: o.tab ? 'TAB' : 'IMG', y: o.y0, bot: o.y1, h: o.y1 - o.y0 }))].filter(x => x.k).sort((a, b) => a.y - b.y);
    });
  });
  const sovrapposti = s => s.flatMap((L, pi) => L.flatMap((x, k) => (k && x.y < L[k - 1].bot - 0.5 ? [`pagina ${pi + 1}: ${x.k} (${Math.round(x.y)} < ${Math.round(L[k - 1].bot)} di ${L[k - 1].k})`] : [])));
  // un punto della pagina (in punti) sullo schermo
  const schermo = (x, y) => page.evaluate(([x, y]) => { const md = window.__ed.md, r = md.ov.getBoundingClientRect(); return [r.left + x * md.viewer.cur, r.top + y * md.viewer.cur]; }, [x, y]);
  const trascina = async (da, a) => { await page.mouse.move(...da); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(da[0] + ((a[0] - da[0]) * i) / 8, da[1] + ((a[1] - da[1]) * i) / 8); await page.mouse.up(); await page.waitForTimeout(400); await fermo(); };
  return { page, fermo, stato, sovrapposti, schermo, trascina };
}
test('Modifica › come in Word: un clic sceglie un’immagine del documento, trascinata va fra due paragrafi e ingrandita sposta il testo; le celle di una tabella spostata si scrivono', async b => {
  const { page, fermo, stato, sovrapposti, schermo, trascina } = await apriOggetti(b);
  await page.evaluate(() => { window.__ed.md.setMode('edittext'); window.__ed.md.render(); });
  const s0 = (await stato())[0], i0 = s0.findIndex(x => x.k === 'IMG'), IMG0 = s0[i0], Pb = s0[i0 + 1], t0 = s0.findIndex(x => x.k === 'TAB'), TAB0 = s0[t0], Pc = s0[t0 + 1];
  ok(i0 > 0 && t0 === i0 + 2 && Pc, 'l’ordine dei pezzi della pagina non è quello atteso: ' + JSON.stringify(s0.map(x => x.k)));
  // 1) un clic sull'immagine la sceglie (con la maniglia per ingrandirla)
  ok(await page.locator('.v-overlay .ob-pdf').count() === 1, 'l’immagine del documento non si può cliccare');
  const c0 = await schermo(90, IMG0.y + IMG0.h / 2);
  await page.mouse.click(...c0); await page.waitForTimeout(300);
  ok(await page.locator('.v-overlay .it-pdfobj.sel .handle').count() === 1, 'il clic non ha scelto l’immagine (o manca la maniglia)');
  // 2) trascinata sotto la tabella: il suo posto si chiude, va fra la tabella e il paragrafo dopo, che scende
  await trascina(c0, await schermo(90, (TAB0.bot + (Pc.y + Pc.bot) / 2) / 2 + 2));
  const s1 = (await stato())[0], y1 = k => s1.find(x => x.k === k), ord = s1.map(x => x.k);
  ok(ord.indexOf('IMG') === ord.indexOf('TAB') + 1 && ord.indexOf(Pb.k) === i0, 'l’immagine trascinata non è andata fra la tabella e il paragrafo dopo: ' + JSON.stringify(ord));
  ok(Math.abs(y1(Pb.k).y - IMG0.y) < 1.5, 'il paragrafo sotto non ha preso il posto dell’immagine: ' + JSON.stringify([IMG0.y, y1(Pb.k).y]));
  ok(y1('IMG').y >= y1('TAB').bot && y1(Pc.k).y >= y1('IMG').bot + 2, 'l’immagine non sta fra la tabella e il paragrafo dopo: ' + JSON.stringify(s1.map(x => [x.k, Math.round(x.y), Math.round(x.bot)])));
  ok(!sovrapposti([s1]).length, 'dopo lo spostamento qualcosa si sovrappone: ' + sovrapposti([s1]));
  // 3) ingrandita dall'angolo (le proporzioni restano): il paragrafo sotto scende quanto lei è cresciuta
  // (in vista e riletto dopo: un ridisegno può sostituire l'elemento)
  const riquadro = async sel => { await page.waitForSelector(sel, { timeout: 5000 }); await page.evaluate(sel => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel); await page.waitForTimeout(300); return page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, sel); };
  const hb = await riquadro('.v-overlay .it-pdfobj.sel .handle'), hc = [hb.x + hb.width / 2, hb.y + hb.height / 2];
  await trascina(hc, [hc[0] + 30, hc[1] + 10]);
  const s2 = (await stato())[0], I2 = s2.find(x => x.k === 'IMG'), I1 = y1('IMG'), cresce = I2.h - I1.h;
  ok(cresce > 8 && Math.abs(s2.find(x => x.k === Pc.k).y - y1(Pc.k).y - cresce) < 1.5, 'ingrandendo l’immagine il testo sotto non è sceso quanto lei: ' + JSON.stringify([I1.h, I2.h, y1(Pc.k).y, s2.find(x => x.k === Pc.k).y]));
  ok(!sovrapposti([s2]).length, 'dopo l’ingrandimento qualcosa si sovrappone: ' + sovrapposti([s2]));
  await page.screenshot({ path: '/tmp/oggetti-pagina1.png' });
  // 4) la tabella si sposta con il testo (Canc sul paragrafo sopra di lei) e le sue celle si scrivono ancora, cella per cella
  await page.evaluate(k => { const md = window.__ed.md, A = md.items[0].find(i => i.type === 'text' && i.blockKey === k) || md.convertBlock(0, k); md.setMode('select'); md.selId = A.id; md.render(); document.activeElement?.blur?.(); }, Pb.k);
  await page.keyboard.press('Delete'); await page.waitForTimeout(500); await fermo();
  const cella = () => page.evaluate(() => { const md = window.__ed.md, c = md.items[0].find(i => i.in && /Servizio A/.test(md.textOf(i.runs))), t = md.find(c?.in)?.it; return c && t && { id: c.id, t: md.textOf(c.runs), dy: c.y - t.y, dx: c.x - t.x, x: c.x, y: c.y, tab: [t.x, t.y, t.w, t.h] }; });
  const k1 = await cella();
  ok(k1 && k1.dy > 0 && k1.dy < 54 && k1.dx >= 0, 'la cella non sta dentro la tabella spostata: ' + JSON.stringify(k1));
  await page.evaluate(() => { const md = window.__ed.md; md.setMode('edittext'); md.render(); });
  const cb = await riquadro(`.v-overlay .it[data-id="${k1.id}"]`);
  await page.mouse.click(cb.x + Math.min(20, cb.width / 2), cb.y + cb.height / 2); await page.waitForTimeout(300);
  await page.keyboard.press('End'); await page.keyboard.type(' bis', { delay: 10 }); await page.keyboard.press('Escape'); await page.waitForTimeout(400); await fermo();
  const k2 = await cella();
  ok(k2?.t === 'Servizio A bis' && Math.abs(k2.dy - k1.dy) < 0.5, 'la cella della tabella spostata non si scrive come il testo: ' + JSON.stringify([k1, k2]));
  // salvato: il testo della cella cambiato, una volta sola e dentro la tabella
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const salvato = await page.evaluate(async a => {
    const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, p = await d.getPage(1), vp = p.getViewport({ scale: 1 });
    return (await p.getTextContent()).items.filter(x => /Servizio/.test(x.str)).map(x => ({ s: x.str, y: vp.height - x.transform[5] }));
  }, [...require('fs').readFileSync(await dl.path())]);
  ok(salvato.filter(x => x.s === 'Servizio A bis').length === 1 && salvato.filter(x => /^Servizio A$/.test(x.s)).length === 0, 'nel PDF salvato la cella non è quella scritta (o c’è anche quella di prima): ' + JSON.stringify(salvato));
  ok(salvato.every(x => x.y > k2.tab[1] && x.y < k2.tab[1] + k2.tab[3]), 'nel PDF salvato le celle non sono dentro la tabella: ' + JSON.stringify([salvato, k2.tab]));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › come in Word: scrivendo in una cella la riga della tabella si allunga e il testo sotto scende (anche in una tabella spostata); cancellando torna com’era; col tasto destro una riga in più o in meno', async b => {
  const { page, fermo, stato, sovrapposti, schermo } = await apriOggetti(b);
  // un punto della pagina al centro dello schermo (la tabella sta in fondo, sotto i comandi della pagina)
  const centra = async (x, y) => { await page.evaluate(([x, y]) => { const md = window.__ed.md, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${x * md.viewer.cur}px;top:${y * md.viewer.cur}px;width:1px;height:1px`; md.ov.append(d); d.scrollIntoView({ block: 'center' }); d.remove(); }, [x, y]); await page.waitForTimeout(250); return schermo(x, y); };
  await page.evaluate(() => { window.__ed.md.setMode('edittext'); window.__ed.md.render(); });
  const s0 = (await stato())[0], t0 = s0.findIndex(x => x.k === 'TAB'), TAB0 = s0[t0], Pc = s0[t0 + 1];
  ok(t0 > 0 && Pc, 'la tabella non è stata trovata: ' + JSON.stringify(s0.map(x => x.k)));
  // la griglia, la riga della cella «Servizio A», la cella sotto e il paragrafo sotto la tabella
  const info = () => page.evaluate(k => {
    const md = window.__ed.md, L = md.items[0], g = L.find(i => i.type === 'grid'), P = L.find(i => i.type === 'text' && i.blockKey === k), pb = md.pageData.get(0).blocks.find(b => b.key === k);
    const B = L.find(i => i.type === 'text' && /Servizio B/.test(md.textOf(i.runs)));
    const ys = g ? md.gridYs(g) : null;
    return { g: g && { y: g.y, h: g.h, rows: g.rows, r1: ys[2] - ys[1] }, pc: P ? P.y : pb.y, b: B ? B.y : null, ed: md.editing ? md.textOf(md.readRuns(md.editing.el)) : null, obj: L.some(i => i.type === 'pdfobj' && i.del) };
  }, Pc.k);
  // 1) un clic nella cella «Servizio A», scrivendo oltre la sua larghezza: la riga si allunga mentre scrivi
  const ca = await page.evaluate(() => { const md = window.__ed.md, b = md.pageData.get(0).blocks.find(b => b.kind === 'cell' && /Servizio A/.test(b.text)); return [b.x + b.w - 2, b.y + b.h / 2]; });
  await page.mouse.click(...await centra(...ca)); await page.waitForTimeout(300);
  await page.keyboard.press('End'); await page.keyboard.type(' con la manutenzione ordinaria e straordinaria', { delay: 8 }); await page.waitForTimeout(500);
  let i1 = await info();
  ok(i1.ed && /straordinaria/.test(i1.ed) && i1.g && i1.g.rows === 3 && i1.g.r1 > 18 + 8, 'mentre scrivi la riga della cella non si allunga: ' + JSON.stringify(i1));
  const cresce = i1.g.h - 54;
  ok(Math.abs(i1.pc - Pc.y - cresce) < 1.5, 'il paragrafo sotto la tabella non scende quanto lei: ' + JSON.stringify([Pc.y, i1.pc, cresce]));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); await fermo();
  const s1 = (await stato())[0];
  ok(!sovrapposti([s1]).length, 'dopo aver scritto nella cella qualcosa si sovrappone: ' + sovrapposti([s1]));
  await page.screenshot({ path: '/tmp/cella-cresce.png' });
  // 2) cancellando il testo scritto la riga torna alta com'era e il paragrafo risale
  const ea = await page.evaluate(() => { const md = window.__ed.md, t = md.items[0].find(i => i.type === 'text' && /Servizio A/.test(md.textOf(i.runs))); return [t.x + 10, t.y + 5]; });
  await page.mouse.click(...await centra(...ea)); await page.waitForTimeout(300);
  await page.keyboard.press('Control+End'); for (let k = 0; k < ' con la manutenzione ordinaria e straordinaria'.length; k++) await page.keyboard.press('Backspace');
  await page.waitForTimeout(500);
  const i2 = await info();
  ok(i2.g && Math.abs(i2.g.r1 - i1.g.r1) > 8 && Math.abs(i2.g.h - 54) < 1.5 && Math.abs(i2.pc - Pc.y) < 1.5, 'cancellando la riga non torna com’era (o il testo sotto non risale): ' + JSON.stringify(i2));
  // 3) col tasto destro su una cella: «Inserisci una riga sotto» (il testo sotto scende di una riga), poi «Elimina la riga»
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await fermo();
  const eb = await page.evaluate(() => { const md = window.__ed.md, t = md.items[0].find(i => i.type === 'text' && /Servizio B/.test(md.textOf(i.runs))); return [t.x + 10, t.y + 5]; });
  await page.mouse.click(...await centra(...eb), { button: 'right' }); await page.waitForTimeout(400);
  ok(await page.locator('.ed-cm .ed-cm-i', { hasText: 'Inserisci una riga sotto' }).count() === 1 && await page.locator('.ed-cm .ed-cm-i', { hasText: 'Elimina la riga' }).count() === 1, 'nel menu del tasto destro su una cella mancano le righe da aggiungere o togliere');
  await page.locator('.ed-cm .ed-cm-i', { hasText: 'Inserisci una riga sotto' }).click(); await page.waitForTimeout(400); await fermo();
  const i3 = await info();
  ok(i3.g.rows === 4 && Math.abs(i3.g.h - 72) < 1.5 && Math.abs(i3.pc - Pc.y - 18) < 1.5, 'la riga aggiunta non fa scendere il testo sotto la tabella: ' + JSON.stringify(i3));
  await page.mouse.click(...await centra(...eb), { button: 'right' }); await page.waitForTimeout(400);
  await page.locator('.ed-cm .ed-cm-i', { hasText: 'Elimina la riga' }).click(); await page.waitForTimeout(400); await fermo();
  const i4 = await info();
  ok(i4.g.rows === 3 && i4.b == null && Math.abs(i4.pc - Pc.y) < 1.5, 'togliendo la riga il testo sotto non risale (o «Servizio B» resta): ' + JSON.stringify(i4));
  ok(!sovrapposti([(await stato())[0]]).length, 'dopo le righe aggiunte e tolte qualcosa si sovrappone');
});
test('Modifica › come in Word: gli sfondi colorati delle celle scendono con le loro righe, a schermo e nel PDF salvato', async b => {
  const { page, fermo, schermo } = await apriOggetti(b);
  const centra = async (x, y) => { await page.evaluate(([x, y]) => { const md = window.__ed.md, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${x * md.viewer.cur}px;top:${y * md.viewer.cur}px;width:1px;height:1px`; md.ov.append(d); d.scrollIntoView({ block: 'center' }); d.remove(); }, [x, y]); await page.waitForTimeout(250); return schermo(x, y); };
  await page.evaluate(() => { window.__ed.md.setMode('edittext'); window.__ed.md.render(); });
  const ca = await page.evaluate(() => { const md = window.__ed.md, b = md.pageData.get(0).blocks.find(b => b.kind === 'cell' && /Servizio A/.test(b.text)); return [b.x + b.w - 2, b.y + b.h / 2]; });
  await page.mouse.click(...await centra(...ca)); await page.waitForTimeout(300);
  await page.keyboard.press('End'); await page.keyboard.type(' con la manutenzione ordinaria e straordinaria', { delay: 8 }); await page.waitForTimeout(400);
  // mentre scrivi: la griglia ha preso i colori e la riga gialla è scesa con «Servizio B»
  const g = await page.evaluate(() => { const md = window.__ed.md, g = md.items[0].find(i => i.type === 'grid'); if (!g) return null; const ys = md.gridYs(g), f = md.fondiDi(g); return { ys, f: f.map(q => [Math.round(q.y0), q.color]), k: Object.keys(g.fondi || {}).sort() }; });
  ok(g && g.k.join() === '0:0,0:1,0:2,2:0,2:1,2:2', 'la tabella non ha preso gli sfondi delle celle: ' + JSON.stringify(g));
  ok(g.f.filter(q => /^#ff/.test(q[1])).every(q => Math.abs(q[0] - g.ys[2]) < 1) && g.ys[2] - g.ys[1] > 26, 'lo sfondo giallo non è sceso con la sua riga: ' + JSON.stringify(g));
  await page.keyboard.press('Escape'); await fermo();
  // nel PDF salvato: il giallo nella riga di «Servizio B» dov'è ora, il bianco dove stava prima, l'azzurro nei titoli
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const px = await page.evaluate(async ([a, ys]) => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, pg = await d.getPage(1), vp = pg.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; const x = c.getContext('2d'); const at = y => [...x.getImageData(2 * 470, Math.round(2 * y), 1, 1).data].slice(0, 3); return { titoli: at((ys[0] + ys[1]) / 2), prima: at(ys[1] + 27), ora: at((ys[2] + ys[3]) / 2) }; }, [[...require('fs').readFileSync(await dl.path())], g.ys]);
  const giallo = c => c[0] > 240 && c[1] > 225 && c[2] < 220, bianco = c => c.every(v => v > 245), azzurro = c => c[2] > 230 && c[0] < 230;
  ok(azzurro(px.titoli) && giallo(px.ora) && bianco(px.prima), 'nel PDF salvato gli sfondi non sono dove sono le loro righe: ' + JSON.stringify(px));
});
test('Modifica › come in Word: una tabella che non sta più nella pagina continua nella pagina dopo con la riga dei titoli ripetuta, e torna su quando si fa posto', async b => {
  const { page, fermo, stato, sovrapposti, schermo } = await apriOggetti(b);
  const centra = async (x, y) => { await page.evaluate(([x, y]) => { const md = window.__ed.md, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${x * md.viewer.cur}px;top:${y * md.viewer.cur}px;width:1px;height:1px`; md.ov.append(d); d.scrollIntoView({ block: 'center' }); d.remove(); }, [x, y]); await page.waitForTimeout(250); return schermo(x, y); };
  await page.evaluate(() => { window.__ed.md.setMode('edittext'); window.__ed.md.render(); });
  const ca = await page.evaluate(() => { const md = window.__ed.md, b = md.pageData.get(0).blocks.find(b => b.kind === 'cell' && /Servizio A/.test(b.text)); return [b.x + b.w - 2, b.y + b.h / 2]; });
  await page.mouse.click(...await centra(...ca)); await page.waitForTimeout(300);
  await page.keyboard.press('End'); await page.keyboard.type(' con la manutenzione ordinaria e straordinaria', { delay: 8 }); await page.keyboard.press('Escape'); await page.waitForTimeout(400); await fermo();
  // righe nuove sotto «Servizio A», una alla volta (tasto destro › Riga sotto), finché la tabella non sta più nella pagina
  const righe = await page.evaluate(async () => {
    const md = window.__ed.md, g = md.items[0].find(i => i.type === 'grid');
    for (let n = 1; n <= 30; n++) {
      md.viewer.page = 1; md.selId = md.items[0].find(t => t.inGrid === g.id && t.cell === '1:0').id; md.tabOp('riga-sotto');
      await new Promise(r => setTimeout(r, 60)); while (md.flussoInCorso) await md.flussoInCorso;
      if ((md.items[1] || []).some(i => i.type === 'grid')) return n;
    }
    return 0;
  });
  await page.waitForTimeout(400); await fermo();
  const info = () => page.evaluate(() => {
    const md = window.__ed.md, t = (pi, id) => md.items[pi].filter(x => x.type === 'text' && x.inGrid === id && md.textOf(x.runs).trim()).map(x => [x.cell, md.textOf(x.runs).trim()]);
    const g = md.items[0].find(i => i.type === 'grid'), g2 = (md.items[1] || []).find(i => i.type === 'grid');
    return { vh: md.viewer.vh, g: g && { id: g.id, rows: g.rows, bot: g.y + g.h, celle: t(0, g.id) }, g2: g2 && { segue: g2.segue, testa: !!g2.testa, rows: g2.rows, y: g2.y, fondo0: g2.fondi?.['0:0'], celle: t(1, g2.id), altrove: t(0, g2.id).length } };
  });
  const i1 = await info();
  ok(righe > 0 && i1.g2 && i1.g2.segue === i1.g.id && i1.g.bot <= i1.vh, 'la tabella non è continuata nella pagina dopo: ' + JSON.stringify([righe, i1]));
  const testo = c => c.map(x => x[1]).join('|');
  ok(i1.g2.testa && /^Voce\|Quantità\|Prezzo/.test(testo(i1.g2.celle.filter(x => x[0].startsWith('0:')))) && /Servizio B/.test(testo(i1.g2.celle)) && !/Servizio B/.test(testo(i1.g.celle)) && /Voce/.test(testo(i1.g.celle)) && !i1.g2.altrove, 'nella pagina dopo manca la riga dei titoli o «Servizio B»: ' + JSON.stringify(i1));
  ok(i1.g2.fondo0 && i1.g2.y < 120, 'la riga dei titoli ripetuta non ha il suo colore, o la tabella non è in cima alla pagina: ' + JSON.stringify(i1.g2));
  ok(!sovrapposti(await stato()).length, 'dopo la tabella divisa qualcosa si sovrappone');
  if (process.env.FOTO) { await page.evaluate(() => window.__ed.md.viewer.go(1)); await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.FOTO}/tabella-p1.png` }); await page.evaluate(() => window.__ed.md.viewer.go(2)); await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.FOTO}/tabella-p2.png` }); }
  // nel PDF salvato: i titoli in tutte e due le pagine, «Servizio B» solo nella seconda
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const txt = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, t = async n => (await (await d.getPage(n)).getTextContent()).items.map(i => i.str).join(' ').replace(/\s+/g, ' '); return [await t(1), await t(2)]; }, [...require('fs').readFileSync(await dl.path())]);
  ok(/Voce/.test(txt[0]) && /Servizio A/.test(txt[0]) && !/Servizio B/.test(txt[0]) && /Voce Quantità Prezzo/.test(txt[1]) && /Servizio B/.test(txt[1]), 'nel PDF salvato la tabella non continua nella pagina dopo: ' + JSON.stringify(txt.map(x => x.slice(0, 400))));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // togliendo le righe vuote nella prima pagina, le righe della seconda tornano su e la tabella è di nuovo una sola
  // (un clic nella cella vuota dell'ultima riga, poi tasto destro › Elimina riga)
  for (let n = 0; n < 30; n++) {
    const c = await page.evaluate(() => { const md = window.__ed.md, g = md.items[0].find(i => i.type === 'grid'), ys = md.gridYs(g), k = g.rows - 1; return md.items[0].some(t => t.inGrid === g.id && t.cell === `${k}:0` && md.textOf(t.runs).trim()) ? null : [g.x + 8, (ys[k] + ys[k + 1]) / 2]; });
    if (!c) break;
    await page.mouse.click(...await centra(...c)); await page.waitForTimeout(150);
    await page.evaluate(async () => { const md = window.__ed.md; md.viewer.page = 1; md.tabOp('via-riga'); await new Promise(r => setTimeout(r, 60)); while (md.flussoInCorso) await md.flussoInCorso; });
  }
  await page.waitForTimeout(600); await fermo();
  const i2 = await info();
  ok(!i2.g2 && /Voce\|Quantità\|Prezzo/.test(testo(i2.g.celle)) && /Servizio B/.test(testo(i2.g.celle)) && (testo(i2.g.celle).match(/Voce/g) || []).length === 1, 'togliendo righe la tabella della pagina dopo non è tornata su: ' + JSON.stringify(i2));
});
test('Modifica › come in Word: la riga di una tabella spostata con il testo si allunga scrivendo nella sua cella', async b => {
  const { page, fermo, stato, sovrapposti, schermo } = await apriOggetti(b);
  // un punto della pagina al centro dello schermo (la tabella sta in fondo, sotto i comandi della pagina)
  const centra = async (x, y) => { await page.evaluate(([x, y]) => { const md = window.__ed.md, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${x * md.viewer.cur}px;top:${y * md.viewer.cur}px;width:1px;height:1px`; md.ov.append(d); d.scrollIntoView({ block: 'center' }); d.remove(); }, [x, y]); await page.waitForTimeout(250); return schermo(x, y); };
  const s0 = (await stato())[0], t0 = s0.findIndex(x => x.k === 'TAB'), Pb = s0[t0 - 1], Pc = s0[t0 + 1];
  // Canc sul paragrafo sopra la tabella: lei sale con il testo (diventa un oggetto spostato)
  await page.evaluate(k => { const md = window.__ed.md, A = md.items[0].find(i => i.type === 'text' && i.blockKey === k) || md.convertBlock(0, k); md.setMode('select'); md.selId = A.id; md.render(); document.activeElement?.blur?.(); }, Pb.k);
  await page.keyboard.press('Delete'); await page.waitForTimeout(500); await fermo();
  await page.evaluate(() => { const md = window.__ed.md; md.setMode('edittext'); md.render(); });
  const c0 = await page.evaluate(() => { const md = window.__ed.md, c = md.items[0].find(i => i.in && /Servizio A/.test(md.textOf(i.runs))), t = md.find(c.in).it; return { x: c.x + 10, y: c.y + 5, tab: t.y, h: t.h }; });
  const s1 = (await stato())[0], P1 = s1.find(x => x.k === Pc.k);
  await page.mouse.click(...await centra(c0.x, c0.y)); await page.waitForTimeout(300);
  await page.keyboard.press('End'); await page.keyboard.type(' con la manutenzione ordinaria e straordinaria', { delay: 8 }); await page.waitForTimeout(500);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); await fermo();
  const r = await page.evaluate(() => { const md = window.__ed.md, L = md.items[0], g = L.find(i => i.type === 'grid'), o = L.find(i => i.type === 'pdfobj' && i.tab); return { g: g && { y: g.y, h: g.h }, del: !!o?.del, celle: L.filter(i => i.in).length }; });
  ok(r.g && Math.abs(r.g.y - c0.tab) < 1.5 && r.g.h > c0.h + 8 && r.del && !r.celle, 'la tabella spostata non è diventata una tabella che si allunga dov’era: ' + JSON.stringify([c0, r]));
  const s2 = (await stato())[0], P2 = s2.find(x => x.k === Pc.k);
  ok(P2 && Math.abs(P2.y - P1.y - (r.g.h - c0.h)) < 1.5, 'il testo sotto la tabella spostata non scende quanto lei: ' + JSON.stringify([P1, P2, r.g.h - c0.h]));
  // nel PDF salvato: il testo della cella una volta sola, le linee della tabella dove è lei adesso
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const txt = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' ').replace(/\s+/g, ' '); }, [...require('fs').readFileSync(await dl.path())]);
  ok(/Servizio A con la manutenzione ordinaria e/.test(txt) && (txt.match(/Servizio B/g) || []).length === 1 && (txt.match(/Servizio A/g) || []).length === 1, 'nel PDF salvato il testo delle celle manca o è doppio: ' + txt.slice(0, 300));
});
test('Modifica › come in Word: l’evidenziato, la sottolineatura e il riquadro disegnati sul testo si spostano con la loro riga, anche nella pagina dopo; Ctrl+Z li rimette', async b => {
  const { page, fermo, stato, schermo } = await apriOggetti(b);
  const centra = async (x, y) => { await page.evaluate(([x, y]) => { const md = window.__ed.md, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${x * md.viewer.cur}px;top:${y * md.viewer.cur}px;width:1px;height:1px`; md.ov.append(d); d.scrollIntoView({ block: 'center' }); d.remove(); }, [x, y]); await page.waitForTimeout(250); return schermo(x, y); };
  const disegna = async (modo, a, z) => { await page.evaluate(m => window.__ed.md.setMode(m), modo); const p = await centra(...a), q = await schermo(...z); await page.mouse.move(...p); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(p[0] + ((q[0] - p[0]) * i) / 6, p[1] + ((q[1] - p[1]) * i) / 6); await page.mouse.up(); await page.waitForTimeout(200); };
  const s0 = (await stato())[0], t0 = s0.findIndex(x => x.k === 'TAB'), Pc = s0[t0 + 1], U = s0.at(-1);
  // le righe dei due paragrafi (linee di base del PDF)
  const righe = await page.evaluate(ks => ks.map(k => window.__ed.md.pageData.get(0).blocks.find(b => b.key === k).srcs.map(s => [s.x, s.base])), [Pc.k, U.k]);
  const [r1, r2] = [righe[0][0], righe[0][1]], ru = righe[1].at(-1);
  await disegna('hl', [r1[0] + 2, r1[1] - 9], [r1[0] + 120, r1[1] + 2]);
  await disegna('line', [r2[0] + 10, r2[1] + 1.5], [r2[0] + 90, r2[1] + 1.5]);
  await disegna('rect', [ru[0] - 2, ru[1] - 11], [ru[0] + 60, ru[1] + 4]);
  const segni = () => page.evaluate(() => window.__ed.md.items.flatMap((L, pi) => L.filter(i => ['hl', 'line', 'rect'].includes(i.type)).map(i => ({ t: i.type, pi, y: i.type === 'line' ? i.y1 : i.y, x: i.type === 'line' ? i.x1 : i.x }))));
  const g0 = await segni(), di = (L, t) => L.find(x => x.t === t);
  ok(g0.length === 3 && g0.every(x => x.pi === 0), 'i segni non sono stati disegnati: ' + JSON.stringify(g0));
  // 1) la riga di una cella si allunga: il paragrafo sotto la tabella scende e i suoi segni con lui
  await page.evaluate(() => window.__ed.md.setMode('edittext'));
  const ca = await page.evaluate(() => { const md = window.__ed.md, b = md.pageData.get(0).blocks.find(b => b.kind === 'cell' && /Servizio A/.test(b.text)); return [b.x + b.w - 2, b.y + b.h / 2]; });
  await page.mouse.click(...await centra(...ca)); await page.waitForTimeout(300);
  await page.keyboard.press('End'); await page.keyboard.type(' con la manutenzione ordinaria e straordinaria', { delay: 8 }); await page.keyboard.press('Escape'); await page.waitForTimeout(400); await fermo();
  const yPc = (await stato())[0].find(x => x.k === Pc.k).y, d1 = yPc - Pc.y, g1 = await segni();
  const cella = () => page.evaluate(() => { const md = window.__ed.md, g = md.items[0].find(i => i.type === 'grid'), c = md.items[0].find(i => i.inGrid === g?.id && /Servizio B/.test(md.textOf(i.runs))); return g && c ? { g: g.y, dy: c.y - g.y, dx: c.x - g.x } : null; });
  const c1 = await cella();
  // (l'evidenziato, ora che il paragrafo è modificabile, è diventato evidenziazione delle sue parole: vedi la prova dopo)
  const hlParole = await page.evaluate(k => { const md = window.__ed.md, it = md.items[0].find(i => i.type === 'text' && i.blockKey === k); return it ? it.runs.filter(r => r.hl).map(r => r.t).join('') : ''; }, Pc.k);
  ok(d1 > 8 && Math.abs(di(g1, 'line').y - di(g0, 'line').y - d1) < 0.6 && Math.abs(di(g1, 'line').x - di(g0, 'line').x) < 0.6 && (di(g1, 'hl') ? Math.abs(di(g1, 'hl').y - di(g0, 'hl').y - d1) < 0.6 : hlParole.length > 8), 'i segni sul paragrafo sceso non sono scesi con lui: ' + JSON.stringify([d1, g0, g1, hlParole]));
  // 2) il primo paragrafo si allunga di molte righe: l'ultimo paragrafo della pagina passa alla pagina dopo, con il suo riquadro
  const p1 = await page.evaluate(() => { const b = window.__ed.md.pageData.get(0).blocks.find(b => /^Il presente accordo/.test(b.text)); return [b.x + 40, b.y + 5]; });
  await page.mouse.click(...await centra(...p1)); await page.waitForTimeout(300);
  await page.keyboard.press('Control+End'); for (let i = 0; i < 8; i++) await page.keyboard.type(' Le parti si impegnano a collaborare in buona fede per tutta la durata del presente accordo.', { delay: 2 });
  await page.keyboard.press('Escape'); await page.waitForTimeout(600); await fermo();
  const g2 = await segni(), R = di(g2, 'rect'), c2 = await cella();
  ok(c1 && c2 && c2.g > c1.g + 8 && Math.abs(c2.dy - c1.dy) < 0.5 && Math.abs(c2.dx - c1.dx) < 0.5, 'la tabella allungata non scende con il testo sopra (o le sue celle non la seguono): ' + JSON.stringify([c1, c2]));
  const arrivo = await page.evaluate(() => { const md = window.__ed.md, L = md.items[1], r = L.find(i => i.type === 'rect'); const t = r && L.filter(i => i.type === 'text').find(i => { const b = md.boxOfItem(i); return b && r.y + r.h / 2 > b.y0 && r.y + r.h / 2 < b.y1; }); return t ? md.textOf(t.runs).slice(0, 30) : null; });
  ok(R.pi === 1 && arrivo, 'il riquadro non è passato alla pagina dopo con la sua riga: ' + JSON.stringify([g2, arrivo]));
  // 3) Ctrl+Z: tutto torna dov'era prima di scrivere nel primo paragrafo
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500); await fermo();
  const g3 = await segni();
  ok(di(g3, 'rect').pi === 0 && Math.abs(di(g3, 'rect').y - di(g1, 'rect').y) < 0.6, 'dopo Ctrl+Z il riquadro non torna dov’era: ' + JSON.stringify([g1, g3]));
});
test('Modifica › come in Word: un evidenziato disegnato sul testo diventa evidenziazione delle parole e resta su di loro quando vanno a capo altrove, anche nel PDF salvato', async b => {
  const { page, fermo, schermo } = await apriOggetti(b);
  const centra = async (x, y) => { await page.evaluate(([x, y]) => { const md = window.__ed.md, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${x * md.viewer.cur}px;top:${y * md.viewer.cur}px;width:1px;height:1px`; md.ov.append(d); d.scrollIntoView({ block: 'center' }); d.remove(); }, [x, y]); await page.waitForTimeout(250); return schermo(x, y); };
  const r = await page.evaluate(() => { const b = window.__ed.md.pageData.get(0).blocks.find(b => /^Il presente accordo/.test(b.text)), s = b.srcs[0], c = document.createElement('canvas').getContext('2d'); c.font = `${s.size}px Helvetica, Arial, sans-serif`; return { x: s.x, base: s.base, k: b.key, base2: b.srcs[1].base, a: s.x + c.measureText('Il presente accordo ').width, z: s.x + c.measureText('Il presente accordo regola i rapporti').width }; });
  // l'evidenziatore su tre parole della prima riga del paragrafo, ancora com'era nel PDF: per ora resta un segno
  await page.evaluate(() => window.__ed.md.setMode('hl'));
  const p = await centra(r.a - 1, r.base - 9), q = await schermo(r.z + 1, r.base + 2);
  await page.mouse.move(...p); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(p[0] + ((q[0] - p[0]) * i) / 6, p[1] + ((q[1] - p[1]) * i) / 6); await page.mouse.up(); await page.waitForTimeout(200);
  const info = () => page.evaluate(k => { const md = window.__ed.md, it = md.items[0].find(i => i.type === 'text' && i.blockKey === k); const pz = it?.layout?.pieces || []; return { segni: md.items[0].filter(i => i.type === 'hl').length, hl: it ? it.runs.filter(r => r.hl).map(r => r.t).join('|') : null, x: pz.find(q => q.p.hl)?.x, y: pz.find(q => q.p.hl)?.base, prima: pz[0]?.t }; }, r.k);
  const i0 = await info();
  ok(i0.segni === 1 && i0.hl == null, 'l’evidenziato sul testo intatto non è rimasto un segno: ' + JSON.stringify(i0));
  // un clic nel paragrafo: diventa modificabile e l'evidenziato passa alle parole
  await page.evaluate(() => window.__ed.md.setMode('edittext'));
  await page.mouse.click(...await centra(r.x + 150, r.base2 - 3)); await page.waitForTimeout(300);
  const i1 = await info();
  ok(i1.segni === 0 && i1.hl === 'regola i rapporti', 'l’evidenziato non è diventato evidenziazione delle parole sotto: ' + JSON.stringify(i1));
  // scrivendo in testa al paragrafo le parole vanno più avanti e a capo: il colore resta su di loro
  await page.keyboard.press('Control+Home'); await page.keyboard.type('Con la firma in fondo a questo documento, le parti dichiarano che ', { delay: 4 });
  await page.keyboard.press('Escape'); await page.waitForTimeout(500); await fermo();
  const i2 = await info();
  ok(i2.hl === 'regola i rapporti' && i2.y > i1.y + 5 && i2.prima === 'Con', 'scrivendo prima, l’evidenziato non è rimasto sulle sue parole: ' + JSON.stringify([i1, i2]));
  const dom = await page.evaluate(() => [...document.querySelectorAll('.tool .v-overlay [data-p]')].filter(s => /rgb\(255, 212, 59\)/.test(s.style.backgroundColor)).map(s => s.textContent).join('|'));
  ok(/regola i rapporti/.test(dom), 'a schermo le parole non sono evidenziate: ' + dom);
  // nel PDF salvato il giallo sta dietro le parole dove sono ora, non più dove erano prima
  const dove = await page.evaluate(k => { const md = window.__ed.md, it = md.items[0].find(i => i.type === 'text' && i.blockKey === k), p = it.layout.pieces.find(q => q.p.hl); return { x: it.x + p.x + 3, y: it.y + p.base - 2 }; }, r.k);
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const px = await page.evaluate(async ([a, d0, o]) => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, pg = await d.getPage(1), vp = pg.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; const x = c.getContext('2d'); const gialli = (cx, cy) => { let n = 0; const im = x.getImageData(Math.round(2 * cx), Math.round(2 * cy) - 4, 60, 8).data; for (let i = 0; i < im.length; i += 4) if (im[i] > 235 && im[i + 1] > 190 && im[i + 2] < 120) n++; return n; }; return { ora: gialli(d0.x, d0.y), prima: gialli(o.a + 3, o.base - 2) }; }, [[...require('fs').readFileSync(await dl.path())], dove, r]);
  ok(px.ora > 40 && px.prima < 10, 'nel PDF salvato l’evidenziato non è dietro le parole dove sono ora: ' + JSON.stringify([dove, px]));
});
test('Modifica › come in Word: togliendo un’immagine il testo della pagina dopo sale a riempire il fondo della pagina (il titolo con il suo testo) e Ctrl+Z lo rimette', async b => {
  const { page, fermo, stato, sovrapposti, schermo } = await apriOggetti(b);
  await page.evaluate(() => { window.__ed.md.setMode('edittext'); window.__ed.md.render(); });
  const s0 = await stato(), IMG0 = s0[0].find(x => x.k === 'IMG'), fondo0 = Math.max(...s0[0].map(x => x.bot)), titolo = s0[1][0];
  ok(/^Art\. 3/.test(titolo?.t), 'la pagina 2 non comincia con il titolo: ' + JSON.stringify(s0[1].map(x => x.t)));
  await page.mouse.click(...(await schermo(90, IMG0.y + IMG0.h / 2))); await page.waitForTimeout(300);
  await page.keyboard.press('Delete'); await page.waitForTimeout(600); await fermo(); await page.waitForTimeout(300); await fermo();
  const s1 = await stato(), fondo1 = Math.max(...s1[0].map(x => x.bot)), su = s1[0].findIndex(x => /^Art\. 3/.test(x.t));
  ok(su > 0 && s1[0].length > su + 1, 'il titolo della pagina 2 (con il suo testo) non è salito in fondo alla pagina 1: ' + JSON.stringify(s1[0].map(x => x.t.slice(0, 20))));
  ok(fondo1 <= fondo0 + 8, 'il testo salito va oltre il fondo della pagina com’era: ' + JSON.stringify([fondo0, fondo1]));
  ok(s1[1].length && Math.abs(s1[1][0].y - titolo.y) < 2, 'nella pagina 2 il testo rimasto non è salito in cima: ' + JSON.stringify([titolo.y, s1[1].map(x => [x.t.slice(0, 20), Math.round(x.y)])]));
  ok(!sovrapposti(s1).length, 'dopo il riempimento qualcosa si sovrappone: ' + sovrapposti(s1));
  // (il testo salito è tutto: quello della pagina 2 di prima, senza doppioni)
  const tutto = s => s.flatMap(L => L.map(x => x.t)).join(' ').replace(/\s+/g, '').length;
  ok(tutto(s1) === tutto(s0), 'del testo si è perso o è doppio: ' + JSON.stringify([tutto(s0), tutto(s1)]));
  await page.screenshot({ path: '/tmp/riempi-pagina1.png' });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(700); await fermo();
  const s2 = await stato();
  ok(/^Art\. 3/.test(s2[1][0]?.t) && !s2[0].some(x => /^Art\. 3/.test(x.t)) && s2[0].some(x => x.k === 'IMG'), 'Ctrl+Z non rimette l’immagine e il titolo nella pagina 2: ' + JSON.stringify([s2[0].map(x => x.k), s2[1].map(x => x.t.slice(0, 20))]));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › le miniature e la barra mostrano le pagine come sono con le modifiche; la pagina aggiunta ha il logo dell’intestazione e torna riaprendo con la matita', async b => {
  const { PDFDocument } = require('pdf-lib'), fs = require('fs'), os = require('os'), path = require('path');
  // il contratto con un logo in alto a destra in ogni pagina
  const src = await PDFDocument.load(fs.readFileSync(fx('contratto.pdf'))), png = await src.embedPng(fs.readFileSync(fx('timbro.png')));
  for (const p of src.getPages()) p.drawImage(png, { x: 470, y: 770, width: 60, height: 60 });
  const file = path.join(os.tmpdir(), 'contratto-logo.pdf'); fs.writeFileSync(file, await src.save());
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', []);
  await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(file);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__ed.md.ensurePage(i); });
  // quanto è scura una miniatura nella fascia del testo (0 = bianca)
  const pixel = n => page.evaluate(n => { const c = document.querySelectorAll('.v-th canvas')[n]; return [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data]; }, n);
  const diversi = (a, b) => { let k = 0; for (let i = 0; i < Math.min(a.length, b.length); i += 4) if (Math.abs(a[i] - b[i]) > 40) k++; return k; },
    scuri = (a, da = 0.3, a1 = 0.9) => { let k = 0; for (let i = Math.floor(a.length * da / 4) * 4; i < a.length * a1; i += 4) if (a[i] < 200) k++; return k; };
  const m1 = await pixel(0);
  // tutto il testo del documento (paragrafi e blocchi mai toccati, senza le copie dell'intestazione)
  const tuttoIlTesto = () => page.evaluate(() => { const md = window.__ed.md; return md.items.map((L, pi) => { const conv = new Set(L.map(i => i.blockKey).filter(Boolean)); return [...L.filter(i => i.type === 'text' && !i.numera).map(i => md.textOf(i.runs)), ...(md.pageData.get(pi)?.blocks || []).filter(b => !conv.has(b.key)).map(b => md.textOf(b.runs))].filter(t => !/^\s*Pagina \d+ di \d+\s*$/.test(t)).join(' '); }).join(' ').replace(/\s+/g, '').length; });
  const t0 = await tuttoIlTesto();
  await page.evaluate(() => { const md = window.__ed.md, A = md.convertBlock(0, '0:2'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End'); await page.keyboard.insertText(' ' + Array.from({ length: 16 }, (_, i) => `Riga aggiunta numero ${i + 1} con parole in più per allungare il paragrafo di una riga intera.`).join(' ')); await page.keyboard.press('Escape');
  await page.waitForTimeout(500); await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 });
  // le miniature si rifanno a riposo, solo quelle delle pagine cambiate: anche la pagina aggiunta ha il suo testo
  await page.evaluate(() => { const t = document.querySelector('.v-thumbs'); t.scrollTop = 1e4; });
  await page.waitForFunction(() => document.querySelectorAll('.v-th[data-modificata]').length === 4, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  // (il logo copiato nella pagina aggiunta non si porta dietro il testo invisibile della pagina da cui viene)
  const t1 = await tuttoIlTesto(), agg = Array.from({ length: 16 }, (_, i) => `Riga aggiunta numero ${i + 1} con parole in più per allungare il paragrafo di una riga intera.`).join('').replace(/\s+/g, '').length;
  ok(Math.abs(t1 - t0 - agg) < 8, 'il testo del documento non è quello di prima più quello scritto (doppio o perso): ' + JSON.stringify([t0, agg, t1]));
  const segnate = await page.evaluate(() => [...document.querySelectorAll('.v-th')].map(b => b.hasAttribute('data-modificata')));
  ok(segnate.length === 4 && segnate.every(Boolean), 'le miniature delle pagine cambiate non sono state rifatte: ' + JSON.stringify(segnate));
  // (nella pagina aggiunta c'è solo l'ultimo paragrafo, sotto l'intestazione)
  const d1 = diversi(m1, await pixel(0)), m4 = scuri(await pixel(3), 0.12, 0.22);
  ok(d1 > 150 && m4 > 60, 'le miniature non mostrano il testo come è adesso: ' + JSON.stringify({ d1, m4 }));
  // la barra: quante pagine ha il documento con le modifiche
  ok(await page.waitForFunction(() => /3 pagine, 4 con le modifiche/.test(document.querySelector('.db-name span')?.textContent), null, { timeout: 5000 }).then(() => true, () => false), 'la barra non dice le pagine con le modifiche: ' + await page.locator('.db-name span').innerText());
  // il logo nella pagina aggiunta, allo stesso posto
  const logo = await page.evaluate(async () => { const md = window.__ed.md, scuro = async n => { const pg = await md.doc.pdfjs.getPage(n), vp = pg.getViewport({ scale: 1 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; const d = x.getImageData(470, 842 - 830, 60, 60).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 600) k++; return k; }; return [await scuro(3), await scuro(4)]; });
  ok(logo[1] > 50 && Math.abs(logo[1] - logo[0]) < logo[0] * 0.1, 'la pagina aggiunta non ha il logo dell’intestazione: ' + JSON.stringify(logo));
  // applicato e riaperto con la matita: la pagina aggiunta c'è ancora, con il suo testo
  const testi = () => page.evaluate(() => { const md = window.__ed.md; return md.items.map(L => L.filter(i => i.type === 'text').map(i => md.textOf(i.runs)).join('|')); });
  const prima = await testi();
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  await page.locator('.modal.res').getByRole('button', { name: 'Torna al documento' }).click(); await page.waitForTimeout(1200);
  await page.evaluate(async () => { const { Passaggi } = await file360.carica('Passaggi'); Passaggi.cambia(file360.Flow.pila().at(-1)); });
  await page.locator('.sl-pila-nota', { hasText: /ritocca e applica/ }).waitFor({ timeout: 20000 });
  await page.waitForFunction(() => window.__ed?.md?.N === 4 && document.querySelectorAll('.v-th').length === 4, null, { timeout: 20000 }).catch(() => {});
  const dopo = await testi();
  ok(dopo.length === 4 && JSON.stringify(dopo) === JSON.stringify(prima), 'riaperto con la matita la pagina aggiunta non c’è: ' + JSON.stringify(dopo.map(t => t.slice(0, 60))));
  // (la barra si aggiorna a riposo, una volta al secondo)
  ok(await page.waitForFunction(() => /4 con le modifiche/.test(document.querySelector('.db-name span')?.textContent), null, { timeout: 5000 }).then(() => true, () => false), 'riaperto con la matita, la barra non dice le pagine con le modifiche: ' + await page.locator('.db-name span').innerText());
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: la pagina aggiunta in fondo ha la carta della scansione, non il bianco', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['lettera-scansione.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 40000 }); await page.waitForTimeout(1200);
  await page.evaluate(async () => { const md = window.__ed.md; for (let i = 0; i < 2; i++) await md.ensurePage(i); md.viewer.go(2); }); await page.waitForTimeout(1500);
  await page.evaluate(() => { const md = window.__ed.md, bs = md.pageData.get(1).blocks.filter(b => b.scan).sort((a, b) => a.y - b.y), A = md.convertBlock(1, bs[Math.floor(bs.length / 2)].key); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(300);
  await page.keyboard.press('Control+End'); for (let i = 1; i <= 45; i++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type('riga ' + i); }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => { const md = window.__ed.md; return !md.editing && !md.flussoInCorso && md.N === 3; }, null, { timeout: 60000 });
  // la carta: in una zona senza testo, la pagina aggiunta ha lo stesso tono della scansione (e la sua grana), non il bianco
  const t = await page.evaluate(async () => { const md = window.__ed.md, tono = async n => { const pg = await md.doc.pdfjs.getPage(n), vp = pg.getViewport({ scale: 1 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); await pg.render({ canvasContext: x, viewport: vp }).promise; const d = x.getImageData(0, c.height - 40, c.width, 30).data; let s = 0, s2 = 0, n2 = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; s += v; s2 += v * v; n2++; } const m = s / n2; return { m, dev: Math.sqrt(s2 / n2 - m * m) }; }; return [await tono(2), await tono(3)]; });
  ok(t[1].m < 254 && Math.abs(t[1].m - t[0].m) < 6 && t[1].dev > 0.3, 'la pagina aggiunta non ha la carta della scansione: ' + JSON.stringify(t));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › Invio in fondo a una pagina piena: il paragrafo nuovo passa alla pagina dopo e si continua a scrivere lì, come in Word', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  await page.evaluate(async () => { const md = window.__ed.md; for (let i = 0; i < 3; i++) await md.ensurePage(i);
    const bs = md.pageData.get(0).blocks.filter(b => b.lines.length >= 2).sort((a, b) => a.y - b.y), A = md.convertBlock(0, bs.at(-1).key); md.selId = A.id; md.startTextEdit(A); });
  // (in fondo alla pagina 1 ci sono due riquadri affiancati, alla stessa altezza: lì la sovrapposizione c'era già)
  const sopra = L => L.filter((x, k) => k && x.y < L[k - 1].bot - 0.5).map(x => x.t), gia = (await pagineDiTesto(page)).riquadri.map(sopra);
  await page.waitForTimeout(250); await page.keyboard.press('Control+End');
  const frasi = ['Primo paragrafo nuovo scritto qui.', 'Secondo paragrafo nuovo.', 'Terzo paragrafo nuovo.', 'Quarto paragrafo nuovo.'];
  for (const w of frasi) { await page.keyboard.press('Enter'); await page.keyboard.type(w); }
  // i tasti battuti mentre la pagina 2 si prepara sono ridati al riquadro nuovo: si aspetta l'ultima frase intera, non un tempo fisso
  await page.waitForFunction(ultima => { const md = window.__ed.md, e = md.editing; return !md.flussoInCorso && e && md.textOf(md.readRuns(e.el, e.it.def)) === ultima; }, frasi.at(-1), { timeout: 45000 }).catch(() => {});
  const r = await page.evaluate(() => { const md = window.__ed.md, e = md.editing; return { pagina: md.viewer.page, scritto: e && md.textOf(md.readRuns(e.el, e.it.def)), dove: e && md.find(e.it.id)?.pi }; });
  ok(r.pagina === 2 && r.dove === 1 && r.scritto === frasi.at(-1), 'non si scrive nella pagina 2 dopo Invio a pagina piena: ' + JSON.stringify(r));
  ok(await page.locator('.toast .toast-b', { hasText: 'Annulla' }).count() === 1 && await page.locator('.toast .toast-b', { hasText: 'Vai alla pagina' }).count() === 0, 'avviso: serve «Annulla», non «Vai alla pagina» (ci si è già)');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const dopo = await pagineDiTesto(page);
  ok(frasi.every((f, k) => !k || dopo.testo.indexOf(f) > dopo.testo.indexOf(frasi[k - 1])), 'i paragrafi nuovi non si leggono nell’ordine: ' + frasi.map(f => dopo.testo.indexOf(f)));
  dopo.riquadri.forEach((L, pi) => {
    L.forEach(x => ok(x.bot <= dopo.vh - 3.5, `pagina ${pi + 1}: «${x.t.slice(0, 30)}» esce dal foglio`));
    const nuove = sopra(L).filter(t => !gia[pi].includes(t)); ok(!nuove.length, `pagina ${pi + 1}: si sovrappongono ` + nuove.map(t => t.slice(0, 30)));
  });
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › testo alla pagina dopo: un titolo rimasto solo in fondo alla pagina passa con il suo paragrafo', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(800);
  // nella pagina 2 il penultimo paragrafo diventa un titolo (una riga in grassetto)
  await page.evaluate(async () => { const md = window.__ed.md; for (let i = 0; i < 3; i++) await md.ensurePage(i);
    const T = md.convertBlock(1, '1:11'); T.runs = [{ ...T.runs[0], t: 'Articolo 12 - Recesso', b: true }]; md.relayout(T);
    const A = md.convertBlock(0, '0:2'); md.selId = A.id; md.startTextEdit(A); }); await page.waitForTimeout(250);
  await page.keyboard.press('Control+End'); await page.keyboard.insertText(' ' + Array.from({ length: 9 }, (_, i) => `Riga aggiunta numero ${i + 1} con parole in più per allungare il paragrafo di una riga intera.`).join(' '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.waitForFunction(() => !window.__ed.md.flussoInCorso, null, { timeout: 15000 }); await page.waitForTimeout(400);
  const r = await page.evaluate(() => { const md = window.__ed.md, tit = it => it.type === 'text' && md.textOf(it.runs) === 'Articolo 12 - Recesso';
    const su3 = md.items[2].filter(i => i.type === 'text' && i.flusso).sort((a, b) => a.y - b.y);
    return { in2: md.items[1].some(tit), in3: su3.findIndex(tit), dopo: su3[1] && md.textOf(su3[1].runs).slice(0, 30), vuoto: md.items[1].find(i => i.blockKey === '1:12')?.runs.length };
  });
  ok(!r.in2 && r.in3 === 0, 'il titolo è rimasto solo in fondo alla pagina 2: ' + JSON.stringify(r));
  ok(r.dopo === 'Il presente contratto discipli' && r.vuoto === 0, 'il paragrafo del titolo non lo segue nella pagina 3: ' + JSON.stringify(r));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: il testo che non sta passa alla pagina dopo, scritto con le lettere vere e ancora modificabile, sotto l’intestazione', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['lettera-scansione.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 40000 }); await page.waitForTimeout(1200);
  const prima = await page.evaluate(async () => { const md = window.__ed.md; for (let i = 0; i < 2; i++) await md.ensurePage(i);
    const bs = md.pageData.get(0).blocks.filter(b => b.scan).sort((a, b) => a.y - b.y), A = md.convertBlock(0, bs[4].key); md.selId = A.id; md.startTextEdit(A);
    return { ultime: bs.slice(-3).map(b => b.key), testi: bs.map(b => md.textOf(b.runs)), testa2: md.pageData.get(1).blocks.sort((a, b) => a.y - b.y)[0] };
  }); await page.waitForTimeout(300);
  // venti righe in più nel paragrafo (Maiusc+Invio va a capo nello stesso paragrafo): le ultime righe passano da sole
  await page.keyboard.press('Control+End'); for (let i = 1; i <= 20; i++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type('riga ' + i); }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => { const md = window.__ed.md; return !md.editing && !md.flussoInCorso && md.items[1].some(i => i.scan?.pi0 === 0); }, null, { timeout: 60000 });
  await page.locator('.v-th').nth(1).click();
  // le lettere vere si ritagliano dalla scansione e poi compaiono nella pagina: si aspettano tutte e due le cose
  await page.waitForFunction(() => { const md = window.__ed.md, a = md.items[1].filter(i => i.type === 'text' && i.scan?.pi0 === 0); return a.length && a.every(i => md.comps.get(i.id)?.P && document.querySelector(`.v-overlay [data-id="${i.id}"] img.sc-img`)); }, null, { timeout: 60000 });
  const r = await page.evaluate(({ ultime, testa2 }) => {
    const md = window.__ed.md, arrivati = md.items[1].filter(i => i.type === 'text' && i.scan?.pi0 === 0).sort((a, b) => a.y - b.y),
      svuotati = ultime.map(k => md.items[0].find(i => i.blockKey === k)?.runs.length),
      resto2 = md.items[1].filter(i => i.type === 'text' && i.scan && i.scan.pi0 == null && md.textOf(i.runs).trim()).sort((a, b) => a.y - b.y);
    return { n: arrivati.length, testi: arrivati.map(i => md.textOf(i.runs)), disegnati: arrivati.map(i => !!document.querySelector(`.v-overlay [data-id="${i.id}"] img.sc-img`)),
      y: arrivati.map(i => [i.y, i.y + i.h]), svuotati, testa: testa2.y, sotto: resto2[0]?.y };
  }, prima);
  ok(r.n >= 3 && r.disegnati.every(Boolean), 'nella pagina 2 le righe arrivate non sono scritte con le lettere della scansione: ' + JSON.stringify(r));
  ok(r.svuotati.every(n => n === 0), 'le ultime righe della pagina 1 sono ancora lì: ' + JSON.stringify(r.svuotati));
  ok(prima.testi.slice(-r.n).join(' ').replace(/\s+/g, ' ') === r.testi.join(' ').replace(/\s+/g, ' '), 'le righe arrivate non si leggono come prima: ' + JSON.stringify([prima.testi, r.testi]));
  ok(r.y[0][0] > r.testa + 10 && r.y.every((v, k) => !k || v[0] >= r.y[k - 1][1] - 0.5) && r.sotto >= r.y.at(-1)[1] - 0.5, 'nella pagina 2 le righe arrivate non stanno fra l’intestazione e il testo che c’era: ' + JSON.stringify(r));
  // una riga arrivata si modifica come le altre: si riscrive con le lettere della scansione
  const id = await page.evaluate(() => { const md = window.__ed.md, a = md.items[1].filter(i => i.scan?.pi0 === 0).sort((a, b) => a.y - b.y)[0]; md.selId = a.id; md.startTextEdit(a); return a.id; });
  await page.waitForTimeout(300); await page.keyboard.press('Control+End'); await page.keyboard.type(' Arrivata.'); await page.keyboard.press('Escape');
  await page.waitForFunction(id => { const md = window.__ed.md, it = md.find(id)?.it; return it && md.textOf(it.runs).endsWith('Arrivata.') && md.compOf(it); }, id, { timeout: 30000 });
  // salvato: due pagine, e nella seconda il testo arrivato e quello scritto lì (cercabile)
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const salvato = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise; return { n: d.numPages, t: (await (await d.getPage(2)).getTextContent()).items.map(x => x.str).join(' ') }; }, [...require('fs').readFileSync(await dl.path())]);
  ok(salvato.n === 2 && /Arrivata\./.test(salvato.t), 'il PDF salvato: ' + JSON.stringify({ n: salvato.n, t: salvato.t.slice(0, 200) }));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: un paragrafo già modificato che non sta più si divide fra le due pagine, tutti e due i pezzi con le lettere vere', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['lettera-scansione.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 40000 }); await page.waitForTimeout(1200);
  const k = await page.evaluate(async () => { const md = window.__ed.md; for (let i = 0; i < 2; i++) await md.ensurePage(i);
    const bs = md.pageData.get(0).blocks.filter(b => b.scan).sort((a, b) => a.y - b.y), A = md.convertBlock(0, bs.at(-2).key); md.selId = A.id; md.startTextEdit(A); return A.id; });
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+End'); for (let i = 1; i <= 14; i++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type('riga aggiunta numero ' + i); }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => { const md = window.__ed.md; return !md.editing && !md.flussoInCorso && md.items[1].some(i => i.scan?.pi0 === 0); }, null, { timeout: 60000 }).catch(() => {});
  const r = await page.evaluate(k => { const md = window.__ed.md, A = md.find(k), B = md.items[1].filter(i => i.scan?.pi0 === 0).sort((a, b) => a.y - b.y)[0];
    return { pa: A?.pi, ta: A && md.textOf(A.it.runs), tb: B && md.textOf(B.runs), vh: md.viewer.vh, fondo: A && A.it.y + A.it.h }; }, k);
  ok(r.pa === 0 && /riga aggiunta numero \d+$/.test(r.ta) && /^riga aggiunta numero \d+/.test(r.tb) && r.tb.endsWith('riga aggiunta numero 14'), 'il paragrafo non si è diviso fra le pagine: ' + JSON.stringify(r));
  ok(r.fondo <= r.vh - 3.5, 'il pezzo rimasto esce dal foglio: ' + JSON.stringify(r));
  await page.locator('.v-th').nth(1).click();
  await page.waitForFunction(() => { const md = window.__ed.md, a = md.items[1].filter(i => i.scan?.pi0 === 0); return a.length && a.every(i => md.compOf(i)); }, null, { timeout: 30000 });
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: nel PDF salvato non si vede dove il testo è stato cancellato o spostato (niente ombre delle lettere, niente fili ai bordi)', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['lettera-scansione.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 40000 }); await page.waitForTimeout(1200);
  // tre righe in più nel terzo paragrafo: quelli sotto scendono e il posto dove erano si ripulisce
  const fasce = await page.evaluate(async () => { const md = window.__ed.md; await md.ensurePage(0);
    const bs = md.pageData.get(0).blocks.filter(b => b.scan).sort((a, b) => a.y - b.y), A = md.convertBlock(0, bs[2].key); md.selId = A.id; md.startTextEdit(A);
    return bs.slice(3, 9).map(b => ({ key: b.key, y0: Math.min(...b.lines.flatMap(l => l.words.map(w => w.y0 ?? w.base - w.size))), y1: Math.max(...b.lines.flatMap(l => l.words.map(w => w.y1 ?? w.base + w.size * 0.3))), x0: b.box.x, x1: b.box.x + b.box.w }));
  }); await page.waitForTimeout(300);
  await page.keyboard.press('Control+End'); for (let i = 1; i <= 3; i++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type('riga ' + i); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const r = await page.evaluate(async ({ a, fasce }) => {
    const md = window.__ed.md, d = await file360.pdfDocument({ data: new Uint8Array(a) }).promise, pg = await d.getPage(1), k = 200 / 72, vp = pg.getViewport({ scale: k }),
      c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const D = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, gr = (x, y) => { const i = (y * c.width + x) * 4; return (D[i] * 77 + D[i + 1] * 150 + D[i + 2] * 29) >> 8; };
    // dove ora non c'è testo: le fasce delle righe di prima che nessun paragrafo occupa più
    const pieni = md.items[0].filter(i => i.type === 'text' && md.textOf(i.runs).trim()).map(i => [i.y - 2, i.y + i.h + 2]);
    const vals = [];
    for (const f of fasce) for (let y = Math.ceil(f.y0 * k); y < f.y1 * k; y++) {
      if (pieni.some(([a2, b2]) => y / k > a2 && y / k < b2)) continue;
      for (let x = Math.ceil(f.x0 * k); x < f.x1 * k; x++) vals.push(gr(x, y));
    }
    vals.sort((p, q) => p - q);
    const carta = []; for (let y = Math.round(40 * k); y < 60 * k; y++) for (let x = Math.round(300 * k); x < 500 * k; x++) carta.push(gr(x, y));
    carta.sort((p, q) => p - q);
    const q = (v, f) => v[Math.floor(v.length * f)];
    return { n: vals.length, carta: [q(carta, 0.01), q(carta, 0.5), q(carta, 0.99)], fasce: [q(vals, 0.002), q(vals, 0.01), q(vals, 0.5), q(vals, 0.99), q(vals, 0.998)] };
  }, { a: [...require('fs').readFileSync(await dl.path())], fasce });
  ok(r.n > 5000, 'nessuna fascia ripulita da controllare: ' + JSON.stringify(r));
  ok(r.fasce[1] >= r.carta[0] - 6 && r.fasce[0] >= r.carta[1] - 25, 'nelle righe cancellate si vede ancora un’ombra delle lettere o un filo: ' + JSON.stringify(r));
  ok(r.fasce[3] <= r.carta[2] + 2, 'le righe cancellate sono più bianche della carta: ' + JSON.stringify(r));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica come Word al telefono: tocco = cursore, pressione lunga = parola con maniglie e barra; la maniglia allarga la selezione', async b => {
  const { page } = await open(b, 'iphone13'); await openTool(page, 'modifica', ['contratto.pdf']);
  await page.waitForSelector('.v-overlay .ln', { timeout: 30000 }); await page.waitForTimeout(1000);
  const k = await page.evaluate(() => window.__ed.pageData.get(0).blocks.filter(b => !b.scan && b.lines.length >= 2)[1].key);
  const l = page.locator(`.v-overlay .ln[data-key="${k}"]`).first(); await l.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); const r = await l.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const tocca = async (x, y, ms) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.waitForTimeout(ms); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(500); };
  await tocca(r.x + r.width * 0.4, r.y + 5, 600);
  let s = await page.evaluate(() => ({ sel: getSelection().toString(), man: document.querySelectorAll('.ed-man').length, barra: !!document.querySelector('.ed-cm.orizz') }));
  ok(/^[\p{L}]{3,}$/u.test(s.sel) && s.man === 2 && s.barra, 'pressione lunga: ' + JSON.stringify(s));
  // altezza delle righe mentre si scrive uguale a quella del documento (prima al telefono si allargavano)
  const alte = await page.evaluate(k => { const e = document.querySelector('.it-text.editing'), b = window.__ed.pageData.get(0).blocks.find(x => x.key === k); return [e.getBoundingClientRect().height, b.lines.length]; }, k);
  ok(alte[0] < r.height * 1.25, 'righe allargate mentre si scrive: ' + alte[0] + ' contro ' + r.height);
  const m = await page.locator('.ed-man i').nth(1).boundingBox(), n0 = s.sel.length;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: m.x + 20, y: m.y + 20 }] });
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: m.x + 20 + i * 10, y: m.y + 20 }] }); await page.waitForTimeout(30); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300);
  s = await page.evaluate(() => getSelection().toString()); ok(s.length > n0 + 3, 'la maniglia non allarga la selezione: ' + s);
  ok(await page.locator('.ed-cm.orizz').count() === 1, 'la barra non torna dopo aver mosso la maniglia');
  // al telefono i paragrafi non hanno un contorno ciascuno (la pagina resta pulita)
  ok(await page.evaluate(() => [...document.querySelectorAll('.v-overlay .ln')].slice(0, 5).every(e => getComputedStyle(e).boxShadow === 'none')), 'i paragrafi hanno ancora il contorno');
  // il paragrafo non si è spostato né raddoppiato
  ok(await page.evaluate(k => window.__ed.items[0].filter(i => i.blockKey === k && i.type === 'text').length, k) === 1, 'paragrafo raddoppiato');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: Backspace all’inizio unisce due paragrafi riconosciuti e il PDF salvato li ha tutti e due', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1500);
  // due blocchi della scansione uno sotto l'altro, nella stessa colonna
  const c = await page.evaluate(() => { const B = window.__ed.pageData.get(0).blocks.filter(b => b.scan && b.kind !== 'cell' && b.text.trim().length > 8).sort((a, b) => a.y - b.y);
    for (let i = 0; i < B.length - 1; i++) { const a = B[i], n = B.slice(i + 1).find(x => x.box.x < a.box.x + a.box.w && x.box.x + x.box.w > a.box.x); if (n && n.y - a.y < 60) return { a: a.key, b: n.key, ta: a.text, tb: n.text }; } return null; });
  ok(c, 'nessuna coppia di paragrafi nella scansione');
  const r = await page.locator(`.v-overlay .ln[data-key="${c.b}"]`).boundingBox(); await page.mouse.click(r.x + 4, r.y + r.height / 2); await page.waitForSelector('.it-text.editing'); await page.waitForTimeout(800);
  await page.keyboard.press('Control+Home'); await page.waitForTimeout(300); await page.keyboard.press('Backspace'); await page.waitForTimeout(800);
  const st = await page.evaluate(c => { const its = window.__ed.items[0].filter(i => i.type === 'text'), t = k => its.find(i => i.scan?.bk === k), e = its.find(i => i.id === document.querySelector('.it-text.editing')?.dataset.id); return { a: e && e.scan && e.scan.bk !== c.b && e.runs.map(r => r.t).join(''), ta: e && window.__ed.pageData.get(0).blocks.find(b => b.key === e.scan.bk)?.text, b: t(c.b) ? t(c.b).runs.map(r => r.t).join('') : null, ed: !!e }; }, c);
  if (st.ta) c.ta = st.ta;
  const sp = t => t.replace(/\s+/g, ' ').trim();
  ok(st.a && sp(st.a).includes(sp(c.tb).slice(0, 12)) && st.b === '' && st.ed, 'Backspace non unisce i paragrafi della scansione: ' + JSON.stringify(st).slice(0, 300));
  await page.keyboard.press('Escape'); await page.waitForTimeout(3500);
  // la riscrittura con le lettere della scansione segue il riquadro del testo unito
  ok(await page.evaluate(() => window.__ed.items[0].some(i => i.type === 'text' && i.scan?.reflow && Math.abs(i.scan.box.x + i.scan.box.w - (i.scan.x0 + i.w)) < 1)), 'la riscrittura non segue il riquadro del testo unito');
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 90000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const a = require('fs').readFileSync(await dl.path()).toString('base64');
  const t = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' '); }, a);
  const parola = x => sp(x).split(' ').find(w => w.length > 4);
  ok(sp(t).includes(parola(c.ta)) && sp(t).includes(parola(c.tb)), 'nel PDF salvato manca il testo unito');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: Invio divide un paragrafo riconosciuto, tutti e due scritti con le lettere della pagina e nel PDF salvato', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1500);
  const c = await page.evaluate(() => window.__ed.pageData.get(0).blocks.filter(b => b.scan && b.kind !== 'cell' && b.text.trim().split(/\s+/).length >= 4).sort((a, b) => b.text.length - a.text.length).map(b => ({ k: b.key, t: b.text }))[0]);
  ok(c, 'nessun paragrafo lungo nella scansione');
  const r = await page.locator(`.v-overlay .ln[data-key="${c.k}"]`).boundingBox(); await page.mouse.click(r.x + 4, r.y + r.height / 2); await page.waitForSelector('.it-text.editing'); await page.waitForTimeout(800);
  const primo = c.t.trim().split(/\s+/)[0];
  await page.keyboard.press('Control+Home'); for (let i = 0; i < primo.length; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const avviso = await page.locator('.toast', { hasText: 'non c’è spazio' }).count();
  const st = await page.evaluate(k => window.__ed.items[0].filter(i => i.type === 'text' && i.scan?.bk === k).map(i => ({ t: i.runs.map(r => r.t).join(''), y: i.y, h: i.h, n: i.scan.lines.flat().length })).sort((a, b) => a.y - b.y), c.k);
  ok(st.length === 2 && st[0].t.trim() === primo && st[1].t.trim().length > 3 && st[1].y >= st[0].y + st[0].h && st[0].n >= 1 && st[1].n >= 2, 'Invio non divide il paragrafo della scansione: ' + JSON.stringify(st));
  await page.keyboard.press('Escape'); await page.waitForTimeout(3500);
  // il primo pezzo resta com'era (le sue parole non cambiano), il secondo è riscritto con le lettere della pagina più in basso
  ok(await page.evaluate(k => { const its = window.__ed.items[0].filter(i => i.type === 'text' && i.scan?.bk === k).sort((a, b) => a.y - b.y), C = window.__ed.comps.get(its[1]?.id); return its.length === 2 && C && C.P && !C.P.none; }, c.k), 'il secondo pezzo non è riscritto con le lettere della pagina');
  // e il paragrafo sotto è sceso
  const sotto = await page.evaluate(k => { const E = window.__ed, its = E.items[0].filter(i => i.type === 'text' && i.scan?.bk === k).sort((a, b) => a.y - b.y), fondo = its[1].y + its[1].h, B = E.pageData.get(0).blocks.filter(b => b.key !== k && b.y > its[0].y + 2 && b.box.x < its[1].x + its[1].w && b.box.x + b.box.w > its[1].x).sort((a, b) => a.y - b.y)[0], it = B && E.items[0].find(i => i.blockKey === B.key && i.type === 'text'); return B ? [it ? it.y : B.y, fondo] : null; }, c.k);
  // (in questo modulo sotto c'è una tabella: o il paragrafo sotto scende, o non si muove nulla e un avviso lo dice)
  ok(!sotto || sotto[0] >= sotto[1] - 1 || avviso === 1, 'il paragrafo sotto non è sceso e nessun avviso: ' + JSON.stringify(sotto));
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 90000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const a = require('fs').readFileSync(await dl.path());
  const t = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' '); }, a.toString('base64'));
  const ultima = c.t.trim().split(/\s+/).filter(w => w.length > 3).pop();
  ok(t.includes(primo) && t.includes(ultima), 'nel PDF salvato manca un pezzo: ' + primo + ' / ' + ultima);
  // sopra la scansione c'è almeno un'immagine in più: il ritaglio del pezzo nuovo (85 = paintImageXObject di pdf.js)
  const imm = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; return (await (await d.getPage(1)).getOperatorList()).fnArray.filter(f => f === 85).length; }, a.toString('base64'));
  ok(imm >= 2, 'nel PDF salvato manca il ritaglio del pezzo nuovo: immagini ' + imm);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: il PDF salvato è ricercabile per intero (anche le righe non toccate), senza doppioni', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1500);
  const k = await page.evaluate(() => window.__ed.pageData.get(0).blocks.find(b => b.scan && /OGGETTO/.test(b.text))?.key || window.__ed.pageData.get(0).blocks[0].key);
  const r = await page.locator(`.v-overlay .ln[data-key="${k}"]`).boundingBox(); await page.mouse.click(r.x + r.width - 3, r.y + r.height / 2); await page.waitForSelector('.it-text.editing'); await page.keyboard.press('End'); await page.keyboard.type('X'); await page.keyboard.press('Escape'); await page.waitForTimeout(2000);
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 90000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const a = require('fs').readFileSync(await dl.path()).toString('base64');
  const t = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' '); }, a);
  const n = w => t.split(w).length - 1;
  ok(['sottoscritto', 'residente', 'Proprietario', 'Contitolare', 'fiscale'].every(w => n(w) === 1) && n('OGGETTO') === 1, 'testo ricercabile: ' + ['sottoscritto', 'residente', 'Proprietario', 'Contitolare', 'fiscale', 'OGGETTO'].map(w => w + ':' + n(w)).join(' '));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: «Correggi la lettura» cambia il testo cercabile del PDF salvato, non un pixel della pagina', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'modifica', ['modulo-scansione.pdf']);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1500);
  const k = await page.evaluate(() => window.__ed.pageData.get(0).blocks.find(b => b.scan && /sottoscritto/.test(b.text)).key);
  const r = await page.locator(`.v-overlay .ln[data-key="${k}"]`).boundingBox(); await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await page.waitForSelector('.it-text.editing');
  await page.locator('.side .fr-open').click(); await page.waitForSelector('.fr-modal .fr-inp');
  const n0 = await page.locator('.fr-modal .fr-inp').count();
  await page.waitForFunction(() => [...document.querySelectorAll('.fr-modal .fr-img')].some(c => c.width > 10), null, { timeout: 20000 });
  const i = await page.evaluate(() => [...document.querySelectorAll('.fr-modal .fr-inp')].findIndex(x => /sottoscritto/.test(x.value)));
  const inp = page.locator('.fr-modal .fr-inp').nth(i); const v = await inp.inputValue(); await inp.fill(v.replace('sottoscritto', 'sottoscrittaQ'));
  await page.locator('.fr-modal .fr-save').click(); await page.waitForTimeout(800);
  ok(n0 >= 1, 'righe nella finestra: ' + n0);
  ok(await page.evaluate(() => window.__ed.pageData.get(0).blocks.some(b => /sottoscrittaQ/.test(b.text)) && !window.__ed.pageData.get(0).blocks.some(b => /sottoscritto\b/.test(b.text))), 'il testo letto non è cambiato');
  // una parola in più: le parole si distribuiscono sulla riga e non insegnano lettere alla pagina
  { const k2 = await page.evaluate(() => window.__ed.pageData.get(0).blocks.find(b => b.scan && /sottoscrittaQ/.test(b.text)).key);
    const r2 = await page.locator(`.v-overlay .ln[data-key="${k2}"]`).boundingBox(); await page.mouse.click(r2.x + r2.width / 2, r2.y + r2.height / 2); await page.waitForSelector('.it-text.editing');
    await page.locator('.side .fr-open').click(); await page.waitForSelector('.fr-modal .fr-inp');
    const j = await page.evaluate(() => [...document.querySelectorAll('.fr-modal .fr-inp')].findIndex(x => /sottoscrittaQ/.test(x.value)));
    const in2 = page.locator('.fr-modal .fr-inp').nth(j); await in2.fill((await in2.inputValue()).replace('sottoscrittaQ', 'sottoscrittaQ aggiuntaZ')); await in2.press('Enter'); await page.waitForTimeout(600);
    const w = await page.evaluate(() => { const L = window.__ed.pageData.get(0).blocks.flatMap(b => b.lines).find(l => l.words.some(w => w.t.startsWith('aggiuntaZ'))); return L ? { n: L.words.length, approx: L.words.every(w => w.approx), inside: L.words.every((w, i) => w.x1 > w.x0 && (!i || w.x0 >= L.words[i - 1].x1 - 0.01)) } : null; });
    ok(w && w.approx && w.inside, 'parola in più: ' + JSON.stringify(w)); }
  await page.locator('.side .btn', { hasText: 'Applica le modifiche' }).click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 90000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const a = require('fs').readFileSync(await dl.path()).toString('base64'), o = require('fs').readFileSync(require('../lib').fx('modulo-scansione.pdf')).toString('base64');
  const res = await page.evaluate(async ([a, o]) => {
    const load = s => file360.pdfDocument({ data: Uint8Array.from(atob(s), c => c.charCodeAt(0)) }).promise;
    const px = async d => { const pg = await d.getPage(1), v = pg.getViewport({ scale: 1.5 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
    const A = await load(a), O = await load(o), pa = await px(A), po = await px(O); let diff = 0; for (let i = 0; i < pa.length; i += 4) if (Math.abs(pa[i] - po[i]) > 24 || Math.abs(pa[i + 1] - po[i + 1]) > 24 || Math.abs(pa[i + 2] - po[i + 2]) > 24) diff++;
    const t = (await (await A.getPage(1)).getTextContent()).items.map(i => i.str).join(' ');
    return { diff, same: pa.length === po.length, hasNew: /sottoscrittaQ/.test(t) && /aggiuntaZ/.test(t), hasOld: /sottoscritto\b/.test(t) };
  }, [a, o]);
  ok(res.same && res.diff === 0, 'pixel cambiati: ' + JSON.stringify(res));
  ok(res.hasNew && !res.hasOld, 'testo cercabile: ' + JSON.stringify(res));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Modifica › scansione: una lettera che manca nella pagina si prende vera da un’altra pagina del documento', async b => {
  const { page } = await open(b, 'desk1440'); const F = require('path').join(__dirname, '..', 'bench', 'scanedit', 'carlito300-2p.pdf');
  await page.evaluate(() => { location.hash = 'modifica'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
  await page.waitForSelector('.ed-read.done', { timeout: 180000 }); await page.waitForTimeout(1500);
  const k = await page.evaluate(() => window.__ed.pageData.get(0).blocks.find(b => /Roma/.test(b.text)).key);
  const r = await page.locator(`.v-overlay .ln[data-key="${k}"]`).boundingBox(); await page.mouse.click(r.x + r.width - 3, r.y + r.height - 3); await page.waitForSelector('.it-text.editing'); await page.waitForTimeout(400);
  const before = await page.evaluate(() => document.querySelector('.it-text.editing').textContent);
  await page.keyboard.press('Control+A'); await page.keyboard.insertText(before.replace('Roma', 'Zagarolo')); await page.keyboard.press('Escape');
  await page.waitForFunction(() => { const E = window.__ed, it = E.items[0].find(i => i.scan); return it && E.comps.get(it.id)?.P?.stats; }, null, { timeout: 60000 });
  const res = await page.evaluate(() => { const E = window.__ed, it = E.items[0].find(i => i.scan), X = E.cross.get(0); return { fb: E.comps.get(it.id).P.stats.fallback, got: X ? [...X.got.keys()] : [] }; });
  ok(res.got.includes('Z') && !res.fb.includes('Z'), 'la Z non viene dalla seconda pagina: ' + JSON.stringify(res));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Oscura: i dati personali fuori dal testo (campi, commenti, collegamenti, allegati, metadati) spariscono dal file, la pagina oscurata resta ricercabile, «Verificato» solo se è tutto pulito', async b => {
  const { page } = await open(b, 'desk1440'); const F = require('path').join(__dirname, '..', 'stress', 'corpus', 'privacy-nascosti.pdf');
  await page.evaluate(() => { location.hash = 'oscura'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
  await page.waitForSelector('.rd-out'); const panel = await page.locator('.rd-out').innerText();
  ok(/2 campi compilati: ora fanno parte della pagina/.test(panel) && /1 commento/.test(panel) && /1 allegato/.test(panel) && /e-mail/.test(panel), 'pannello: ' + panel);
  await page.locator('.btn-run').first().click(); await page.waitForSelector('.pii .pii-cat'); await page.waitForFunction(() => !document.querySelector('.scrim.busy'));
  await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
  const note = await page.locator('.modal.res').innerText(); ok(/Verificato: il file prodotto è stato riletto per intero/.test(note), 'esito: ' + note.slice(0, 300));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const a = require('fs').readFileSync(await dl.path()).toString('base64');
  const r = await page.evaluate(async a => {
    const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; let all = '';
    for (let p = 1; p <= d.numPages; p++) { const pg = await d.getPage(p); all += (await pg.getTextContent()).items.map(i => i.str).join(' ') + ' ' + (await pg.getAnnotations()).map(x => [x.contentsObj?.str, x.fieldValue, x.url].join(' ')).join(' '); }
    const md = await d.getMetadata(); all += ' ' + JSON.stringify(md.info) + ' ' + (md.metadata ? JSON.stringify(md.metadata.getAll()) : '') + ' ' + JSON.stringify(Object.keys(await d.getAttachments() || {}));
    const k = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return { all: all.slice(0, 300), left: ['RSSMRA80A01H501U', 'BNCLRA85M41F205Z', 'IT60X0542811101000000123456', '+39 333 123 4567', 'mario.rossi@esempio.it', 'CA12345AB'].filter(v => k(all).includes(k(v))), searchable: /Pagina 1/.test(all) && /Pagina 2/.test(all) };
  }, a);
  ok(!r.left.length, 'dati rimasti nel file: ' + r.left.join(', ')); ok(r.searchable, 'pagine oscurate non più ricercabili: ' + r.all);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Organizza › selezione veloce su 300 pagine: «Seleziona tutto», Maiusc+clic, trascinando dal cerchietto, Esc, Canc con Annulla', async b => {
  const { page } = await open(b, 'desk1440');
  await page.evaluate(() => { location.hash = 'ordina'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles(require('../lib').fx('lungo-300.pdf')); await page.waitForSelector('.cards .card .ord-chk', { timeout: 60000 }); await page.waitForTimeout(600);
  const cards = page.locator('.cards .card'), nSel = () => page.locator('.cards .card.sel').count();
  await page.locator('.ord-selbar > button[title="Seleziona tutto"]').click(); ok(await nSel() === 300, 'seleziona tutto');
  ok(/300 di 300/.test(await page.locator('.ord-count').innerText()), 'conteggio');
  await page.keyboard.press('Escape'); ok(await nSel() === 0, 'Esc');
  const t0 = Date.now(); await cards.nth(2).click(); await cards.nth(9).click({ modifiers: ['Shift'] }); ok(await nSel() === 8, 'Maiusc+clic: ' + await nSel());
  ok(Date.now() - t0 < 1500, 'clic lenti: ' + (Date.now() - t0) + ' ms');
  await page.keyboard.press('Escape');
  // si trascina lungo la prima riga di miniature (quante sono dipende dalla larghezza: c'è anche il menu degli strumenti)
  const riga = await page.evaluate(() => { const c = [...document.querySelectorAll('.cards .card')], y = c[0].getBoundingClientRect().top; return c.filter(x => Math.abs(x.getBoundingClientRect().top - y) < 4).length; });
  ok(riga >= 3, 'miniature per riga: ' + riga);
  await cards.nth(0).scrollIntoViewIfNeeded(); const a = await cards.nth(0).locator('.ord-chk').boundingBox(), c = await cards.nth(riga - 1).boundingBox();
  await page.mouse.move(a.x + 10, a.y + 10); await page.mouse.down(); await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 10 }); await page.mouse.up();
  ok(await nSel() === riga, 'trascinando dal cerchietto: ' + await nSel() + ' su ' + riga);
  // spostamento di gruppo: le 4 selezionate dopo la pagina 8
  const order0 = await page.evaluate(() => [...document.querySelectorAll('.cards .card .page-label')].slice(0, 10).map(x => x.textContent));
  await page.keyboard.press('Delete'); ok(await cards.count() === 300 - riga, 'Canc sulle selezionate');
  await page.locator('#toasts .toast-b', { hasText: 'Annulla' }).click(); ok(await cards.count() === 300, 'Annulla');
  ok(page.errs.length === 0, page.errs.join(' | ') + JSON.stringify(order0).slice(0, 0));
});
test('Unisci e Organizza › i tag di accessibilità restano: pagine rimappate, pagine tolte potate, nessun rimando rotto', async b => {
  const { page } = await open(b, 'desk1440'); const path = require('path'), fs = require('fs');
  const TAG = path.join(__dirname, '..', 'stress', 'corpus', 'taggato.pdf');
  const dl = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]); return fs.readFileSync(await d.path()).toString('base64'); };
  const tagsOf = b64 => page.evaluate(async a => {
    const PDFLib = await file360.librerie('pdflib');
    const u = Uint8Array.from(atob(a), c => c.charCodeAt(0)), doc = await PDFLib.PDFDocument.load(u), ctx = doc.context, N = PDFLib.PDFName.of;
    const pages = new Set(doc.getPages().map(p => p.ref.toString())), annots = new Set(doc.getPages().flatMap(p => { const a = p.node.lookup(N('Annots')); return a ? a.asArray().map(r => r.toString()) : []; }));
    let broken = 0, n = 0; const seen = new Set();
    const visit = o => { const d = o instanceof PDFLib.PDFRef ? ctx.lookup(o) : o; if (!(d instanceof PDFLib.PDFDict) || seen.has(d)) return; seen.add(d); n++;
      const pg = d.get(N('Pg')); if (pg && !pages.has(pg.toString())) broken++; const ob = d.get(N('Obj')); if (ob && !annots.has(ob.toString())) broken++;
      const k = d.get(N('K')); const kk = k instanceof PDFLib.PDFRef ? ctx.lookup(k) : k; (kk instanceof PDFLib.PDFArray ? kk.asArray() : k ? [k] : []).forEach(visit); };
    const root = doc.catalog.lookup(N('StructTreeRoot')); if (root) visit(root.get(N('K')));
    const keys = doc.getPages().map(p => p.node.get(N('StructParents'))).filter(Boolean).map(String);
    const d = await file360.pdfDocument({ data: u.slice() }).promise, per = [];
    for (let p = 1; p <= d.numPages; p++) { const t = await (await d.getPage(p)).getStructTree(); const cnt = x => (x?.children || []).reduce((s, c) => s + (c.type === 'content' ? 1 : cnt(c)), 0); per.push(cnt(t)); }
    return { root: !!root, broken, elems: n, per, dupKeys: keys.length !== new Set(keys).size };
  }, b64);
  // Unisci: file con tag + file senza
  await page.evaluate(() => { location.hash = 'unisci'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles([TAG, fx('contratto.pdf')]); await page.waitForSelector('.tool .btn-run:not([disabled])', { timeout: 60000 });
  await runTo(page); const u = await tagsOf(await dl());
  ok(u.root && !u.broken && !u.dupKeys, 'Unisci: albero assente o rotto ' + JSON.stringify(u));
  ok(u.per.slice(0, 4).every(x => x > 5) && u.per.slice(4).every(x => x === 0), 'Unisci: contenuti con tag per pagina ' + u.per.join(','));
  // Organizza: via la pagina 2
  await page.evaluate(() => { try { file360.Flow.close(); } catch { } location.hash = ''; setTimeout(() => { location.hash = 'ordina'; }, 40); }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles(TAG); await page.waitForSelector('.cards .card .ord-chk', { timeout: 60000 }); await page.waitForTimeout(500);
  await page.locator('.cards .card').nth(1).click(); await page.keyboard.press('Delete'); ok(await page.locator('.cards .card').count() === 3, 'pagina non tolta');
  await runTo(page); const o = await tagsOf(await dl());
  ok(o.root && !o.broken && !o.dupKeys && o.per.length === 3 && o.per.every(x => x > 5), 'Organizza: ' + JSON.stringify(o));
  ok(o.elems < u.elems, 'Organizza: gli elementi della pagina tolta non sono stati potati');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Dividi › «In N file» e forbici: parti uguali (150 + 150), un file in più (100 × 3), le forbici spostano dove finisce un file (120 + 180)', async b => {
  const { page } = await open(b, 'desk1440');
  await page.evaluate(() => { location.hash = 'dividi'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles(require('../lib').fx('lungo-300.pdf')); await page.waitForSelector('.split-nfiles', { timeout: 60000 });
  const parti = () => page.locator('.split-name .sn-p').allInnerTexts();
  // Dividi si apre già in due metà, con le forbici in mezzo
  ok(JSON.stringify(await parti()) === '["p. 1–150","p. 151–300"]', 'parti uguali: ' + await parti());
  await page.locator('[aria-label="Un file in più"]').click();
  ok(JSON.stringify(await parti()) === '["p. 1–100","p. 101–200","p. 201–300"]', 'tre file: ' + await parti());
  await page.locator('[aria-label="Un file in meno"]').click();
  // le forbici prima della pagina 121 aggiungono un taglio; quelle prima della 151 (premute) lo tolgono
  await page.locator('.pg-cards .card').nth(120).locator('.pg-forbice').click();
  ok(JSON.stringify(await parti()) === '["p. 1–120","p. 121–150","p. 151–300"]', 'taglio aggiunto: ' + await parti());
  ok(await page.locator('.pg-cards .card').nth(150).locator('.pg-forbice').getAttribute('aria-pressed') === 'true', 'le forbici del taglio non sono premute');
  await page.locator('.pg-cards .card').nth(150).locator('.pg-forbice').click();
  ok(JSON.stringify(await parti()) === '["p. 1–120","p. 121–300"]', 'taglio tolto: ' + await parti());
  // Ctrl+Z rimette il taglio tolto
  await page.locator('.toolhead h1').click(); await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok((await parti()).length === 3, 'Ctrl+Z non rimette il taglio: ' + await parti());
  await page.keyboard.press('Control+y'); await page.waitForTimeout(200);
  await page.locator('.tool .pg-dividi').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  const info = await page.locator('.modal.res').innerText();
  ok(/120 pagine/.test(info) && /180 pagine/.test(info), 'file prodotti: ' + info.slice(0, 200));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR › revisione: una parola incerta si elimina e sparisce dal testo estratto (e si rimette con un clic)', async b => {
  const { page } = await open(b, 'desk1440'); const F = require('path').join(__dirname, '..', 'bench', 'tools', 'pii-scansione.pdf');
  await page.evaluate(() => { location.hash = 'ocr'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
  await page.waitForSelector('.tool .btn-run'); await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 });
  const textOf = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica il PDF' }).first().click()]); const a = require('fs').readFileSync(await dl.path()).toString('base64'); return page.evaluate(async a => { const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; return (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(' '); }, a); };
  const before = await textOf();
  await page.locator('.rv-open').click(); await page.waitForSelector('.rv-card .rv-del');
  const word = await page.locator('.rv-card .rv-in').first().inputValue();
  await page.locator('.rv-card .rv-del').first().click(); ok(await page.locator('.rv-card.removed').count() === 1, 'la parola non risulta eliminata');
  await page.locator('.rv-card .rv-del').first().click(); ok(await page.locator('.rv-card.removed').count() === 0, '«Rimetti» non la rimette');
  await page.locator('.rv-card .rv-del').first().click(); ok(/eliminazion/.test(await page.locator('.modal .btn.primary').last().innerText()), 'il pulsante non parla dell’eliminazione');
  await page.locator('.modal .btn.primary').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 }); await page.waitForTimeout(500);
  const after = await textOf(), n = t => t.split(word).length - 1;
  ok(n(after) === n(before) - 1, `«${word}»: prima ${n(before)}, dopo ${n(after)}`);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR › numeri: la virgola torna da sola solo negli importi; «Rivedi» propone il numero che fa tornare il conto, senza avvisi dove il conto è un altro', async b => {
  const { page } = await open(b, 'desk1280');
  const r = await page.evaluate(async () => {
    const { sistemaNumeri } = await file360.carica('sistemaNumeri'), { controllaConti } = await file360.carica('controllaConti');
    // una riga di testo = parole staccate da «|» (colonne: bordo destro fisso) o da spazi
    const riga = (t, y) => { const words = []; t.split('|').forEach((pezzo, i) => { const P = pezzo.trim().split(/\s+/), W = P.map(x => x.length * 14), tot = W.reduce((a, x) => a + x + 14, -14); let x = i ? 600 + i * 300 - tot : 100; P.forEach((text, j) => { words.push({ text, confidence: 95, bbox: { x0: x, y0: y, x1: x + W[j], y1: y + 28 } }); x += W[j] + 14; }); }); return { words, bbox: { x0: 100, y0: y, x1: 1800, y1: y + 28 } }; };
    const pagina = L => L.map((t, i) => riga(t, 100 + i * 50));
    const testo = R => R.map(l => l.words.map(w => w.text).join(' ')), virgole = L => { const R = pagina(L); sistemaNumeri(R, {}); return testo(R); };
    const conti = L => { const R = pagina(L), d = controllaConti(R.flatMap(l => l.words), []); return d.map(x => [x.ws.map(w => w.text).join(' '), x.proposta]); };
    const F = ['Descrizione | Quantità | Prezzo | Importo', 'Tubo | 3 | 12,50 | 37,50', 'Vernice | 12 | 8,30 | 99,60', 'Lampada | 7 | 21,40 | 149,80', 'Filtro | 24 | 5,15 | 123,60'], con = (i, t) => F.map((x, j) => (j === i ? t : x));
    return {
      si: virgole(['Tubo | 125.50', 'Vernice | 1.234,50', 'Lampada | 99,10', 'Filtro | 48,00', 'Cemento | 2.310.40']), no: virgole(['Tubo | 125,50', 'Vernice | 1.234,50', 'Lampada | 99,10', 'Ritiro alle ore 14.30 del giorno', 'art. 12.10 e versione 3.25', 'punto 7.12']), inglese: virgole(['Pipe | 125.50', 'Paint | 1.23', 'Lamp | 99.10', 'Costo | 48,00']),
      lire: virgole([...['4.200.000', '918.300', '1.250.000', '77.410', '6.310.905', '504.110', '31.880', '2.000.000'].map(x => 'Somma | ' + x), 'Partite | 6. 680.024', 'Fondo | 504, 859,545', '5. 186 abitanti nel comune']), decimali: virgole(['Sale | 1,250', 'Olio | 3. 125', ...F]).slice(0, 2),
      giusta: conti([...F, 'Imponibile ||| 410,50', 'IVA 22% ||| 90,31', 'Totale ||| 500,81']), importo: conti(con(2, 'Vernice | 12 | 8,30 | 39,60')), prezzo: conti(con(3, 'Lampada | 7 | 27,40 | 149,80')), totale: conti([...F, 'Imponibile ||| 410,50', 'IVA 22% ||| 90,31', 'Totale ||| 560,81']),
      sconto: conti(['Tubo | 3 | 12,50 | 33,75', 'Vernice | 12 | 8,30 | 89,64', 'Lampada | 7 | 21,40 | 134,82', 'Filtro | 24 | 5,15 | 111,24']), bollo: conti([...F, 'Imponibile ||| 410,50', 'IVA 22% ||| 90,31', 'Bollo ||| 2,00', 'Totale ||| 502,81']), altro: conti(['12/03/2026 | 243 | 9 | 125,72', '13/03/2026 | 260 | 2 | 27,13', '14/03/2026 | 165 | 3 | 69,88', '15/03/2026 | 88 | 1 | 163,69']),
    };
  });
  const e = (a, d, m) => ok(JSON.stringify(a) === JSON.stringify(d), `${m}: ${JSON.stringify(a)}`);
  e(r.si, ['Tubo 125,50', 'Vernice 1.234,50', 'Lampada 99,10', 'Filtro 48,00', 'Cemento 2.310,40'], 'la virgola non torna da sola');
  e(r.no.slice(3), ['Ritiro alle ore 14.30 del giorno', 'art. 12.10 e versione 3.25', 'punto 7.12'], 'orari e paragrafi cambiati');
  e(r.inglese.slice(0, 3), ['Pipe 125.50', 'Paint 1.23', 'Lamp 99.10'], 'una pagina scritta con i punti è cambiata');
  e(r.lire.slice(-3), ['Partite 6.680.024', 'Fondo 504.859.545', '5. 186 abitanti nel comune'], 'importi interi in lire'); e(r.decimali, ['Sale 1,250', 'Olio 3. 125'], 'decimali presi per migliaia');
  e(r.giusta, [], 'conti giusti segnalati'); e(r.importo, [['39,60', '99,60']], 'importo sbagliato'); e(r.prezzo, [['27,40', '21,40']], 'prezzo sbagliato'); e(r.totale, [['560,81', '500,81']], 'totale sbagliato');
  e(r.sconto, [], 'con uno sconto'); e(r.altro, [], 'colonne che non si moltiplicano'); e(r.bollo, [], 'con un bollo in mezzo');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR › revisione: i numeri dubbi si vedono; quelli spezzati tornano interi da soli; una correzione entra nel testo e non si impara', async b => {
  const { page } = await open(b, 'w320'); const F = require('path').join(__dirname, '..', 'bench', 'tools', 'seconda-fax-conto.pdf');
  await page.evaluate(() => { location.hash = 'ocr'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
  await page.waitForSelector('.tool .btn-run'); await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 });
  const tagliati = await page.evaluate(() => { const m = document.querySelector('.modal.res').getBoundingClientRect(); return [...document.querySelectorAll('.res-foot .btn')].filter(e => { const r = e.getBoundingClientRect(); return r.right > m.right || r.left < m.left || e.scrollWidth > e.clientWidth + 1; }).map(e => e.textContent); });
  ok(!tagliati.length, 'pulsanti tagliati a 320 px: ' + tagliati); ok(await page.locator('.modal.res textarea[aria-label]').count() === 1, 'il testo letto non ha un nome');
  ok(/numeri? da controllare/.test(await page.locator('.rv-cta').innerText()), 'i numeri dubbi non si contano');
  await page.locator('.rv-open').click(); await page.waitForSelector('.rv-card');
  const quale = await page.evaluate(() => [...document.querySelectorAll('.rv-card .rv-in')].findIndex(e => /\d/.test(e.value) && !/[a-z]/i.test(e.value))), c = page.locator('.rv-card').nth(quale), fatto = [await c.locator('.rv-in').inputValue(), '7.654.321,09']; await c.locator('.rv-in').fill(fatto[1]);
  await page.locator('.modal .btn.primary').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 }); await page.waitForTimeout(400);
  const testo = await page.locator('.modal.res textarea').inputValue(); ok(testo.includes(fatto[1]), `«${fatto[0]}» → «${fatto[1]}» non è nel testo`);
  ok(!/\d \d{3} \d\d\b|\d\.\d{3}, \d\d\b/.test(testo), 'un importo è rimasto spezzato: ' + (testo.match(/.*(\d \d{3} \d\d\b|\d\.\d{3}, \d\d\b).*/) || [''])[0]);
  ok(!/\d/.test(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('officina.ocr.impara') || '{}')).join(''))), 'un numero corretto è stato imparato'); ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR e PDF in Excel › una fattura scansionata con due conti sbagliati: «Rivedi» propone il numero giusto, spiega il conto e la proposta entra', async b => {
  // nella pagina «12 × 8,30» fa 39,60 (è 99,60) e il totale è 1.081,14 (è 1.031,14): il resto torna
  for (const [id, dev] of [['ocr', 'w320'], ['excel', 'desk1440']]) {
    const { page } = await open(b, dev), F = require('path').join(__dirname, '..', 'bench', 'tools', 'fattura-conti.pdf');
    await page.evaluate(i => { location.hash = i; }, id); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
    await page.waitForSelector('.tool .btn-run'); await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 });
    await page.locator('.rv-open').click(); await page.waitForSelector('.rv-card .rv-conto');
    const carte = await page.evaluate(() => [...document.querySelectorAll('.rv-card')].filter(c => c.querySelector('.rv-conto')).map(c => [c.querySelector('.rv-in').value, c.querySelector('.rv-forse')?.textContent, c.querySelector('.rv-conto').textContent].join(' | ')));
    ok(carte.join(' // ') === '39,60 | Forse: 99,60 | Così il conto torna: 12 × 8,30 = 99,60 // 1.081,14 | Forse: 1.031,14 | Così il conto torna: 845,20 + 185,94 = 1.031,14', `${id}: ${carte.join(' // ')}`);
    const c = page.locator('.rv-card', { has: page.locator('.rv-forse') }).first(); await c.locator('.rv-forse').click(); ok(await c.locator('.rv-in').inputValue() === '99,60', id + ': la proposta non entra nel campo');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.rv-card')].every(x => x.scrollWidth <= x.clientWidth + 1)), id + ': la scheda esce dallo schermo');
    ok(page.errs.length === 0, page.errs.join(' | ')); await page.close();
  }
});
test('OCR › estratti conto e IBAN: saldo riga per riga, totali e cifre di controllo; niente avvisi dove tutto torna', async b => {
  const { page } = await open(b, 'desk1280');
  const r = await page.evaluate(async () => {
    const { sistemaNumeri } = await file360.carica('sistemaNumeri'), { numeriDaRivedere } = await file360.carica('numeriDaRivedere');
    // colonne separate da «|»: la prima comincia a sinistra, le altre finiscono a destra sempre nello stesso punto
    const riga = (t, y) => { const words = []; t.split('|').forEach((pezzo, i) => { const P = pezzo.trim().split(/\s+/).filter(Boolean), W = P.map(x => x.length * 14), tot = W.reduce((a, x) => a + x + 14, -14); let x = i ? 700 + i * 300 - tot : 100; P.forEach((text, j) => { words.push({ text, confidence: 95, bbox: { x0: x, y0: y, x1: x + W[j], y1: y + 28 } }); x += W[j] + 14; }); }); return { words, bbox: { x0: 100, y0: y, x1: 1800, y1: y + 28 } }; };
    const pagina = L => L.map((t, i) => riga(t, 100 + i * 50)), prova = L => { const R = pagina(L); sistemaNumeri(R, {}); return { testo: R.map(l => l.words.map(w => w.text).join(' ')), dubbi: numeriDaRivedere(R, 1).map(d => [d.text, d.proposta, d.conto || '']) }; };
    const C = ['Descrizione | Dare | Avere | Saldo', 'Saldo iniziale ||| 1.000,00', 'Bonifico | 250,00 || 750,00', 'Stipendio || 1.500,00 | 2.250,00', 'Prelievo | 100,00 || 2.150,00', 'Giroconto || 35,40 | 2.185,40', 'Totali | 350,00 | 1.535,40', 'Saldo finale ||| 2.185,40'], con = (L, i, t) => L.map((x, j) => (j === i ? t : x));
    const S = ['Descrizione | Dare | Avere', 'Saldo iniziale || 1.000,00', 'Bonifico | 250,00', 'Stipendio || 1.500,00', 'Prelievo | 100,00', 'Giroconto || 35,40', 'Totali | 350,00 | 1.535,40', 'Saldo finale || 2.185,40'];
    const I = t => { const x = prova(['Pagare entro il mese', t]); return [x.testo[1], ...x.dubbi.map(d => d.slice(0, 2))]; };
    return {
      giusto: prova(C).dubbi, saldo: prova(con(C, 3, 'Stipendio || 1.500,00 | 2.260,00')).dubbi, movimento: prova(con(C, 4, 'Prelievo | 180,00 || 2.150,00')).dubbi, totale: prova(con(C, 6, 'Totali | 850,00 | 1.535,40')).dubbi, recenti: prova([C[0], C[5], con(C, 4, 'Prelievo | 180,00 || 2.150,00')[4], C[3], C[2], C[1]]).dubbi,
      senza: prova(S).dubbi, somma: prova(con(S, 4, 'Prelievo | 160,00')).dubbi, finale: prova(con(S, 7, 'Saldo finale || 2.135,40')).dubbi,
      bilancio: prova(['Voce | 2024 | 2025 | 2026', 'Entrate | 613.451,41 | 0,00 | 0,00', 'Uscite | 613.451,41 | 0,00 | 0,00', 'Prestiti | 0,00 | 12,00 | 0,00', 'Equilibrio | 0,00 | 0,00 | 613.451,41']).dubbi, ibanInTabella: prova([...C, 'Gamma Srl IBAN IT60 X 05428 11101 000000123456']).dubbi,
      intero: I('IBAN IT60 X054 2811 1010 0000 0123 456'), spezzato: I('IBAN IT60X0542811 101000000123456 grazie'), lettera: I('IBAN IT6O X054 2811 1010 0000 0I23 456.'), cifra: I('IBAN IT60 X 05428 11101 000000128456'), manca: I('versare su IT60 X054 2811 1010 0000 0123 45'), estero: I('IBAN DE89 3704 0044 0532 0130 00'), esteroNo: I('IBAN DE89 3704 0044 0532 0180 00'), anni: I('Anni 2019 2020 2021 2022 2023 2024 2025'),
    };
  });
  const e = (k, d) => ok(JSON.stringify(r[k]) === JSON.stringify(d), `${k}: ${JSON.stringify(r[k])}`);
  for (const k of ['giusto', 'senza', 'bilancio', 'ibanInTabella']) e(k, []);
  e('saldo', [['2.260,00', '2.250,00', '750,00 + 1.500,00 = 2.250,00']]); e('movimento', [['180,00', '100,00', '2.250,00 − 100,00 = 2.150,00']]); e('recenti', [['180,00', '100,00', '2.250,00 − 100,00 = 2.150,00']]); e('totale', [['850,00', '350,00', 'la somma dei movimenti è 350,00']]);
  e('somma', [['160,00', '100,00', 'la somma dei movimenti è 350,00']]); e('finale', [['2.135,40', '2.185,40', '1.000,00 − 350,00 + 1.535,40 = 2.185,40']]);
  e('intero', ['IBAN IT60 X054 2811 1010 0000 0123 456']); e('spezzato', ['IBAN IT60X0542811101000000123456 grazie']); e('lettera', ['IBAN IT60 X054 2811 1010 0000 0123 456.']); e('estero', ['IBAN DE89 3704 0044 0532 0130 00']); e('anni', ['Anni 2019 2020 2021 2022 2023 2024 2025']);
  e('cifra', ['IBAN IT60 X 05428 11101 000000128456', ['IT60 X 05428 11101 000000128456', 'IT60 X 05428 11101 000000123456']]); ok(r.manca[1]?.[0] === 'IT60 X054 2811 1010 0000 0123 45', 'manca: ' + JSON.stringify(r.manca)); e('esteroNo', ['IBAN DE89 3704 0044 0532 0180 00', ['DE89 3704 0044 0532 0180 00', null]]);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR › numeri riletti in più modi: vale la lettura su cui si è d’accordo; segni e sigle; la pagina quasi illeggibile si dice', async b => {
  const { page } = await open(b, 'desk1280');
  const r = await page.evaluate(async () => {
    const nomi = ['scegliImporto', 'segniPersi', 'proponibile', 'ibanRiletto', 'quasiIlleggibile', 'avvisoPagine', 'pagineDaRifare', 'numeriDubbi'], F = {}; for (const n of nomi) F[n] = (await file360.carica(n))[n];
    const c = {}, d = { date: true, fra: '.', anno: '26', anni: ['26'] }, w = (text, confidence = 40) => [{ text, confidence }], L = (...a) => a.map(([t, p = 0.95]) => ({ t, p }));
    const s = (c, ws, l) => { const x = F.scegliImporto({ c, ws }, l); return x && [x.testo, x.altre.join(), x.dubbia]; };
    const meno = ['-1,00', '-2,00', '-3,00'].map(testo => [{ c }, { testo }]).concat([[{ c }, { testo: '4,00', forse: true }]]); F.segniPersi(meno);
    const isWord = x => x === 'giroconto', p = (a, b, o = {}) => F.proponibile(a, b, { isWord, ...o }), riga = (n, k) => [{ words: Array.from({ length: n }, (_, i) => ({ text: 'parola', confidence: i < k ? 20 : 95 })) }];
    const pezzo = (t, x) => ({ text: t, confidence: 60, bbox: { x0: x, x1: x + t.length * 14, y0: 0, y1: 20 } });
    return {
      accordo: s(c, w('1454,44-'), L(['145,43-'], ['145,43-'])), punto: s(c, w('x'), L(['1.234.56'], ['1 234,56'])), diverse: s(c, w('10,00'), L(['16,00'], ['18,00', 0.9])), lettera: s(c, [], L(['2H4,08-'], ['2H4,08-'])), nulla: s(c, [], L(['ATM'], ['ATM'])),
      data: s(d, w('04 26'), L(['04,04.26'], ['04.04.26'])), finta: s(d, w('x'), L(['41.04.26'], ['41.04.26'])), meno: meno[3][1].testo,
      sigla: p('SOD', '500'), sigla2: p('XQZ', '500'), parola: p('Giroconto', 'G1roc0nto'), noParola: p('Commissiona', 'Commissa0na'), dataP: p('11/03/2026', '11/83/2626', { fra: '.' }), corta: p('9', '2'), segno: p('759,43', '-759,45'), lungo: p('800320203', '00320203'),
      iban: F.ibanRiletto(['N 1T60 X054 2811 1010 0000 0123 456', 'IT60 X054 2811 1010 0000 0128 456'], w('1760 X05')), ibanNo: F.ibanRiletto(['IT60 X054 2811 1010 0000 0128 456'], w('IT60')),
      pezzi: F.numeriDubbi([[pezzo('12.04.26', 0), pezzo('IMPOSTA', 200)], [pezzo('22.', 0), pezzo('04', 50), pezzo('BOLLO', 200)]]).map(x => x.proposta), perc: F.numeriDubbi([[pezzo('tasso', 0), pezzo('7,279;', 90)]]).map(x => x.proposta),
      brutta: [F.quasiIlleggibile(riga(20, 8)), F.quasiIlleggibile(riga(20, 3)), F.quasiIlleggibile(riga(6, 6))], frasi: [F.avvisoPagine([1], 1), F.avvisoPagine([3], 9), F.avvisoPagine([2, 5, 7], 9)].map(e => e.querySelector('b').textContent), niente: F.avvisoPagine([], 3),
      insieme: F.pagineDaRifare([{ illeggibili: [2, 3] }, null, { illeggibili: [1] }, { illeggibili: [] }], [{ name: 'a.pdf', numPages: 4 }, {}, { name: 'c.pdf', numPages: 1 }, { name: 'd.pdf', numPages: 1 }]),
    };
  });
  const e = (k, d) => ok(JSON.stringify(r[k]) === JSON.stringify(d), `${k}: ${JSON.stringify(r[k])}`);
  e('accordo', ['145,43-', '1.454,44-', false]); e('punto', ['1.234,56', '', false]); ok(r.diverse[2] === true, 'diverse: ' + r.diverse); e('lettera', ['284,08-', '', true]); e('nulla', null); e('data', ['04.04.26', '', false]); e('finta', null); e('meno', '-4,00');
  e('sigla', 'SDD'); e('sigla2', null); e('parola', 'Giroconto'); e('noParola', null); e('dataP', '11.03.2026'); e('corta', null); e('segno', '-759,43'); e('lungo', '800320203'); e('iban', 'IT60 X054 2811 1010 0000 0123 456'); e('ibanNo', null);
  ok(r.pezzi.every(x => x === null), 'un pezzo di data proposto come importo: ' + r.pezzi); e('perc', ['7,27%']); e('brutta', [true, false, false]);
  e('frasi', ['La pagina è quasi illeggibile', 'La pagina 3 è quasi illeggibile', 'Le pagine 2, 5 e 7 sono quasi illeggibili']); e('niente', null); e('insieme', 'Quasi illeggibile, conviene rifare la scansione: a.pdf (pag. 2 e 3); c.pdf.');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR › le date di un estratto conto si rimettono a posto con le righe vicine; un IBAN rovinato si segnala per intero', async b => {
  const { page } = await open(b, 'desk1280');
  const r = await page.evaluate(async () => {
    const F = {}; for (const n of ['dateInOrdine', 'dateConSegni', 'ibanSomiglia', 'ibanDaUnire', 'numeriDubbi', 'forseDate']) F[n] = (await file360.carica(n))[n];
    // movimento e valuta: [lettura, sicurezza]; «=» vuol dire letta uguale due volte
    const colonna = (x0, L) => { const c = { date: true, fra: '/', anno: '2026', anni: [], x0, alta: 20 }; return L.map((t, i) => { const certa = t[0] === '=', s = t.replace('=', ''); return { k: { b: { x0, x1: x0 + 110, y0: i * 50, y1: i * 50 + 20 }, c, ws: [] }, lette: [{ t: s, p: 0.95 }, { t: s, p: 0.9 }], scelta: certa ? { testo: s, altre: [], conf: 90, dubbia: false } : null, certa: false }; }); };
    const esito = L => F.dateInOrdine(L).map(({ k, scelta: s }) => `${k.b.y0 / 50}:${s.testo}${s.dubbia ? '?' + s.altre : ''}`);
    const mov = ['=02/04/2026', '=04/04/2026', '0S:04 2026', '=09/04/2026', '=10/06/2026', '=12/04/2026', '1504/Z026', '=18/04/2026', 'ATM', '=22/04/2026'], val = ['=02/04/2026', '=05/04/2026', '=06/04/2026', '=09/04/2026', '=10/04/2026', '=13/04/2026', '=15/04/2026', '=17/04/2026', '=20/04/2026', '=22/04/2026'];
    const riga = (...T) => { let x = 0; return T.map(([text, confidence = 60]) => { const w = { text, confidence, bbox: { x0: x, x1: x + text.length * 12, y0: 0, y1: 20 } }; x = w.bbox.x1 + 10; return w; }); }, righe = (...L) => L.map(t => riga(...t.split(' ').map(x => [x])));
    const date = ['02/04/2026', '04/04/2026', '06/04/2026', '08/04/2026'].map(t => riga([t, 95])), dubbi = t => F.numeriDubbi(righe(t)).map(d => d.ws.map(w => w.text).join(' ') + (d.proposta ? ' → ' + d.proposta : '')).join('|');
    // una pagina dove il primo motore ha letto solo le descrizioni: a sinistra restano otto pezzi larghi uguali
    const img = { w: 600, h: 500, g: new Uint8Array(300000).fill(255) }, nero = (x0, x1, y) => { for (let j = y; j < y + 16; j++) for (let x = x0; x < x1; x++) if ((x + j) % 3) img.g[j * 600 + x] = 0; }, testo = [];
    for (let i = 0; i < 8; i++) { nero(40, 150, 40 + i * 50); nero(200, 320 + i * 10, 40 + i * 50); testo.push({ words: [{ text: 'Prelievo', confidence: 95, bbox: { x0: 200, x1: 320 + i * 10, y0: 40 + i * 50, y1: 56 + i * 50 } }] }); }
    return {
      date: esito([...colonna(0, mov), ...colonna(200, val)]), poche: esito(colonna(0, ['=02/04/2026', 'x'])), valuta: esito([...colonna(0, mov), ...colonna(200, val)].filter(x => x.k.b.x0)).filter(x => x.includes('?')),
      segni: F.dateConSegni([...date, ...righe('16:01:2026', 'del 12.03/2026', 'art. 12.03.2026 ore 10:30', '45:01:2026')]).map(x => x.testo), cort: F.dateConSegni([...['02.04.26', '04.04.26', '06.04.26'].map(t => riga([t, 95])), riga(['23.'], ['04.'], ['26'])]).map(x => x.testo),
      frantumi: dubbi('IBAN: STO 4284 7929 GA'), anna: dubbi('beneficiario Anna: 1191 50 34942 ACUTO 4478'), bono: dubbi('Sr 1BAN IT32 F076 0197 3240 0000 0244'), telefono: dubbi('Telefono: 06 1234 5678 int. 12'), codice: dubbi('codice IBAN del conto 4512'), testa: F.ibanDaUnire(righe('T60X0542811101000000123456')).map(x => x.testo),
      somiglia: F.ibanSomiglia(['IHAN:1184R0326R45800000000691214', 'IBAN:T184R0326R45800000000691214', 'THAN:1184R0326R45800000000691214'], riga(['EEA'], ['4R'], ['45800'])), somigliaNo: F.ibanSomiglia(['saldo iniziale 1.234,00'], riga(['EEA'])), colonne: F.forseDate(img, testo).map(x => [Math.round(x.c.x0), x.prova.length > 2]),
    };
  });
  const e = (k, d) => ok(JSON.stringify(r[k]) === JSON.stringify(d), `${k}: ${JSON.stringify(r[k])}`), val = [2, 5, 6, 9, 10, 13, 15, 17, 20, 22].map(g => String(g).padStart(2, '0') + '/04/2026');
  // «0S:04 2026» si propone, «10/06» fra il 9 e il 12 aprile si segnala, «1504/Z026» torna da sola, «ATM» non è una data
  e('date', ['0:02/04/2026', '1:04/04/2026', '2:0S:04 2026?05/04/2026', '3:09/04/2026', '4:10/06/2026?10/04/2026', '5:12/04/2026', '6:15/04/2026', '7:18/04/2026', '9:22/04/2026', ...val.map((t, i) => `${i}:${t}`)]);
  e('poche', ['0:02/04/2026']); e('valuta', []); e('segni', ['16/01/2026', '12/03/2026']); e('cort', ['23.04.26']);
  e('frantumi', 'STO 4284 7929 GA'); e('anna', '1191 50 34942 ACUTO 4478'); e('bono', 'IT32 F076 0197 3240 0000 0244'); e('telefono', ''); e('codice', ''); e('testa', ['IT60X0542811101000000123456']);
  e('somiglia', { testo: 'IT84R0326845800000000691214', dubbia: false }); e('somigliaNo', null); e('colonne', [[40, true]]);
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('OCR e PDF in Excel › un estratto conto scansionato: «Rivedi» propone il saldo e il movimento giusti e l’IBAN intero', async b => {
  // nella pagina il terzo saldo è 2.819,70 (è 2.619,70), «Pagamento con carta» 68,90 (è 63,90) e il secondo IBAN ha un 8 al posto di un 3
  for (const [id, dev] of [['ocr', 'w320'], ['excel', 'desk1440']]) {
    const { page } = await open(b, dev), F = require('path').join(__dirname, '..', 'bench', 'tools', 'estratto-conto.pdf');
    await page.evaluate(i => { location.hash = i; }, id); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
    await page.waitForSelector('.tool .btn-run'); await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 });
    await page.locator('.rv-open').click(); await page.waitForSelector('.rv-card .rv-conto');
    const carte = await page.evaluate(() => [...document.querySelectorAll('.rv-card')].filter(c => c.querySelector('.rv-forse')).map(c => [c.querySelector('.rv-in').value, c.querySelector('.rv-forse').textContent, c.querySelector('.rv-conto')?.textContent || ''].join(' | ')));
    for (const x of ['2.819,70 | Forse: 2.619,70 | Così il conto torna: 2.769,70 − 150,00 = 2.619,70', '68,90 | Forse: 63,90 | Così il conto torna: 2.992,25 − 63,90 = 2.928,35', 'IT60 X054 2811 1010 0000 0128 456 | Forse: IT60 X054 2811 1010 0000 0123 456 | ']) ok(carte.includes(x), `${id}: manca «${x}» fra ${carte.join(' // ')}`);
    ok(await page.evaluate(() => [...document.querySelectorAll('.rv-in,.rv-forse')].every(x => x.scrollWidth <= x.clientWidth + 1)), id + ': l’IBAN o la proposta non si vedono interi');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.rv-card')].every(x => x.scrollWidth <= x.clientWidth + 1)), id + ': la scheda esce dallo schermo');
    ok(page.errs.length === 0, page.errs.join(' | ')); await page.close();
  }
});
test('PDF in Excel › una scansione: i numeri dubbi si rivedono e la correzione finisce nella sua cella, senza rileggere la pagina', async b => {
  for (const dev of ['w320', 'desk1440']) {
    const { page } = await open(b, dev), F = require('path').join(__dirname, '..', 'bench', 'tools', 'seconda-fax-conto.pdf');
    await page.evaluate(() => { location.hash = 'excel'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.locator('.tool .dz-input').first().setInputFiles(F);
    await page.waitForSelector('.tool .btn-run'); await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 200000 });
    const quanti = async () => +((await page.locator('.rv-cta b').innerText()).match(/^(\d+) numer[oi] da controllare$/) || [])[1];
    const n = await quanti(); ok(n > 0, dev + ': i numeri dubbi non si contano');
    const celle = async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
      return page.evaluate(async a => { const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(a), c => c.charCodeAt(0))), P = new DOMParser(), x = async f => P.parseFromString(await z.file(f).async('string'), 'text/xml');
        const S = z.file('xl/sharedStrings.xml') ? [...(await x('xl/sharedStrings.xml')).querySelectorAll('si')].map(e => e.textContent) : [], f = Object.keys(z.files).filter(k => /worksheets\/sheet\d+\.xml$/.test(k)).pop();
        return Object.fromEntries([...(await x(f)).querySelectorAll('c')].map(c => [c.getAttribute('r'), c.getAttribute('t') === 's' ? S[+c.querySelector('v').textContent] : (c.querySelector('v') || c.querySelector('is'))?.textContent || '']).filter(c => c[1])); }, require('fs').readFileSync(await dl.path()).toString('base64'));
    };
    const prima = await celle(); await page.locator('.rv-open').click(); await page.waitForSelector('.rv-card .rv-crop');
    ok(!(await page.locator('.rv-foot .check').count()), dev + ': i numeri non si imparano, la spunta non serve');
    const quale = await page.evaluate(() => [...document.querySelectorAll('.rv-card .rv-in')].findIndex(e => !/[a-z]/i.test(e.value))), carta = page.locator('.rv-card').nth(quale), da = await carta.locator('.rv-in').inputValue(); await carta.locator('.rv-in').fill('7.654,32'); await page.locator('.modal .btn.primary').last().click();
    await page.waitForFunction(() => /1 correzione tua applicata/.test(document.querySelector('.scrim:not(.busy) .modal.res')?.innerText || ''), null, { timeout: 15000 }); // rilegge la pagina? ci vorrebbe di più
    ok(((await page.locator('.rv-cta b').count()) ? await quanti() : 0) === n - 1, dev + ': il numero corretto è ancora da controllare');
    const dopo = await celle(), cambiate = [...new Set([...Object.keys(prima), ...Object.keys(dopo)])].filter(k => prima[k] !== dopo[k]);
    ok(cambiate.length === 1 && String(dopo[cambiate[0]]) === '7654.32', `${dev}: «${da}» → celle cambiate ${cambiate.map(k => `${k}: ${prima[k]} → ${dopo[k]}`)}`); ok(page.errs.length === 0, page.errs.join(' | '));
    await page.close();
  }
});
test('Organizza: «Pagina bianca dopo» dal tasto destro su ogni pagina; il PDF esce con la pagina bianca al suo posto (al telefono i tasti stanno nella scheda)', async b => {
  for (const dev of ['desk1440', 'iphone13']) {
    const { page } = await open(b, dev); await openTool(page, 'ordina', ['contratto.pdf']); await page.waitForSelector('.card-acts'); await page.waitForTimeout(600);
    await page.locator('.card .thumb').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Pagina bianca dopo' }).click(); await page.waitForTimeout(400);
    const labels = await page.evaluate(() => [...document.querySelectorAll('.card .page-label')].map(x => x.textContent));
    ok(labels.join() === 'Originale 1,Pagina bianca,Originale 2,Originale 3', dev + ': ' + labels.join());
    ok(!(await page.evaluate(() => [...document.querySelectorAll('.card')].some(c => { const a = c.querySelector('.card-acts'); return a && a.scrollWidth > c.clientWidth + 2; }))), dev + ': comandi fuori dalla scheda');
    if (dev === 'desk1440') {
      await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
      const a = require('fs').readFileSync(await dl.path()).toString('base64');
      const n = await page.evaluate(async a => { const d = await file360.pdfDocument({ data: Uint8Array.from(atob(a), c => c.charCodeAt(0)) }).promise; const o = []; for (let p = 1; p <= d.numPages; p++) o.push((await (await d.getPage(p)).getTextContent()).items.length > 0); return o; }, a);
      ok(n.join() === 'true,false,true,true', 'pagine del PDF: ' + n.join());
    }
    ok(page.errs.length === 0, page.errs.join(' | '));
  }
});
test('Analisi delle vendite: dallo ZIP le scoperte, la mappa e i clienti; un Comune dice chi sono e che cosa hanno comprato; il filtro cambia i numeri; Excel', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'vendite', ['vendite.zip']); await page.waitForSelector('.vd-kpis', { timeout: 60000 });
  const t = await page.locator('.vd-body').innerText();
  ok(/2\.449\.546/.test(t) && /da 3 clienti/.test(t) && /non compra da/.test(t) && /si comprano insieme/.test(t), 'panoramica o scoperte mancanti: ' + t.slice(0, 200));
  await page.locator('.vd-tab', { hasText: 'Mappa' }).click(); await page.locator('.vd-maptb button', { hasText: 'Comuni' }).click(); await page.locator('.vd-dot:not(.f)').first().dispatchEvent('click'); await page.waitForTimeout(300);
  const side = await page.locator('.vd-side').innerText();
  ok(/Milano/.test(side) && /Rossi Impianti/.test(side) && /fatture/.test(side), 'il Comune non mostra i clienti: ' + side.slice(0, 160));
  await page.locator('.vd-side button', { hasText: 'Solo questo Comune' }).click(); await page.waitForTimeout(300);
  ok(await page.locator('.vd-chipf', { hasText: 'Milano' }).count() === 1, 'il filtro del Comune non compare');
  await page.locator('.vd-chipf', { hasText: 'Milano' }).click(); await page.waitForTimeout(200);
  await page.locator('.vd-tab', { hasText: 'Clienti' }).click(); await page.locator('.vd-segb', { hasText: 'da recuperare' }).click();
  ok(/Verdi Costruzioni/.test(await page.locator('.vd-t').innerText()), 'il cliente dormiente non è tra quelli da recuperare');
  await runTo(page); ok(/\.xlsx/.test(await page.locator('.modal.res').innerText()), 'nessun Excel');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Analisi delle vendite: insieme a fatture di altre aziende e a PDF analizza solo le vendite dell’azienda; con soli file non validi lo dice', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'vendite', ['vendite.zip', 'IT01234567890_FPR01.xml', 'fatture-multiple.pdf']); await page.waitForSelector('.vd-kpis', { timeout: 60000 });
  const side = await page.locator('.vd-side').innerText();
  ok(/Alfa Forniture/.test(side) && /465/.test(side), 'non riconosce l’azienda o conta fatture non sue: ' + side.slice(0, 200));
  ok(await page.locator('.vd-side select').count() === 1, 'manca la scelta dell’azienda con più emittenti');
  ok(page.errs.length === 0, page.errs.join(' | '));
  const p2 = (await open(b, 'desk1280')).page; await openTool(p2, 'vendite', ['rotto.pdf']); await p2.waitForSelector('.vd-empty, .toast', { timeout: 60000 });
  ok(/Nessuna fattura/.test(await p2.locator('.tool').innerText()), 'nessun messaggio per i file non validi');
});
test('Analisi di vendite e acquisti: con le fatture passive compaiono fornitori, rincari, cassa e IVA; con sole fatture di acquisto l’azienda è chi le riceve', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'vendite', ['vendite.zip']); await page.waitForSelector('.vd-kpis', { timeout: 60000 });
  ok(/Acquisti/.test(await page.locator('.vd-kpis').innerText()) && /Doppioni/.test(await page.locator('.vd-side').innerText()), 'mancano gli acquisti in panoramica o i doppioni');
  await page.locator('.vd-tab', { hasText: 'Fornitori' }).click();
  const t = await page.locator('.vd-body').innerText();
  ok(/Elettroforniture Nord/.test(t) && /anche cliente/.test(t), 'fornitori, rincari o fornitori-clienti mancanti: ' + t.slice(0, 200));
  await page.locator('.vd-tab', { hasText: 'Incassi e pagamenti' }).click();
  const inc = await page.locator('.vd-body').innerText();
  ok(/Cassa prevista/.test(inc) && /IVA per trimestre/.test(inc) && /Pagamenti in contanti/.test(inc) && /5\.000/.test(inc) && await page.locator('.vd-body .pag-chip.f-contanti').count() > 0, 'manca la cassa, l’IVA o il controllo del contante');
  // cosa compri: categorie dalle descrizioni, stesso articolo da due fornitori, margini dei rivenduti, ritenute
  await page.locator('.vd-tab', { hasText: 'Cosa compri' }).click();
  const cc = await page.locator('.vd-body').innerText();
  for (const [re, m] of [[/Sensore grezzo SG-1[\s\S]*\+12/, 'rincaro del sensore'], [/Energia e gas/, 'categoria energia'], [/Consulenze e professionisti/, 'categoria consulenze'], [/Lavorazioni e subappalti/, 'categoria subappalti'], [/Cavo FG16 rotolo 100 m[\s\S]*risparmiabili/, 'confronto dei prezzi'], [/Termostato smart TRM-2/, 'margine sul rivenduto'], [/Ritenute d’acconto/, 'ritenute']]) ok(re.test(cc), 'Cosa compri: manca ' + m);
  // la scheda del fornitore più caro dice dove paghi di più
  await page.locator('.vd-tab', { hasText: 'Fornitori' }).click(); await page.locator('.vd-t tbody tr', { hasText: 'Elettroforniture' }).click();
  ok(/Qui paghi di più[\s\S]*Cavi Veneto/i.test(await page.locator('.vd-side').innerText()), 'la scheda del fornitore non confronta i prezzi');
  ok(page.errs.length === 0, page.errs.join(' | '));
  const p2 = (await open(b, 'desk1280')).page; await openTool(p2, 'vendite', ['acquisti-solo.zip']); await p2.waitForSelector('.vd-tabs', { timeout: 60000 });
  const tabs = await p2.locator('.vd-tab').allInnerTexts(), side = await p2.locator('.vd-side').innerText();
  ok(tabs.join() === 'Fornitori,Cosa compri,Mappa,Andamento,Pagamenti' && /Alfa Forniture/.test(side) && !/Fatture di vendita/.test(side), JSON.stringify({ tabs, side: side.slice(0, 120) }));
  ok(p2.errs.length === 0, p2.errs.join(' | '));
});
test('Analisi delle vendite: mappa stradale dall’Italia al civico con la cartella della mappa, clienti e fornitori, giro e ricerca; senza WebGL resta la mappa per Comuni', async b => {
  const os = require('os'), fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mappa-italia-'));
  fs.mkdirSync(path.join(dir, 'province')); fs.copyFileSync(path.join(__dirname, '..', 'fixtures', 'mappa', 'BO.pmtiles'), path.join(dir, 'province', 'BO.pmtiles')); fs.mkdirSync(path.join(dir, 'civici'));
  for (const p of ['BO', 'MI', 'MO', 'RE']) fs.copyFileSync(path.join(__dirname, '..', '..', 'dati', 'mappa', 'civici', p + '.json.gz'), path.join(dir, 'civici', p + '.json.gz'));
  try {
    // la cartella di vendite si legge tutta prima dei numeri chiave: con le altre prove in corso oltre i 60 s
    const { page } = await open(b, 'desk1440'); await openTool(page, 'vendite', ['vendite.zip']); await page.waitForSelector('.vd-kpis', { timeout: 120000 });
    await page.evaluate(() => { window.showDirectoryPicker = undefined; });
    await page.locator('.vd-tab', { hasText: 'Mappa' }).click();
    const pronta = () => page.waitForFunction(() => document.querySelector('.vd-glst')?.hidden && document.querySelector('.vd-gl')?._mappa?.map?.loaded(), null, { timeout: 90000 });
    await pronta();
    ok(/Italia d’insieme/.test(await page.locator('.vd-glav').innerText()), 'senza cartella non propone la mappa dettagliata');
    const fc = page.waitForEvent('filechooser'); await page.locator('.vd-glav button.primary').click(); await (await fc).setFiles(dir);
    await page.waitForFunction(() => document.querySelector('.vd-glav')?.hidden, null, { timeout: 90000 }); await pronta();
    ok(/\d+ al civico/.test(await page.locator('.vd-precl').innerText()), 'nessun cliente al civico');
    await page.locator('.vd-zona .vd-zb:not(.f) .vd-clb', { hasText: 'Rossi Impianti' }).click();
    await page.waitForFunction(() => { const m = document.querySelector('.vd-gl')._mappa.map; return !m.isMoving() && m.getZoom() >= 16; }, null, { timeout: 20000 }).catch(async () => { throw new Error('volo su Rossi: zoom ' + await page.evaluate(() => document.querySelector('.vd-gl')._mappa.map.getZoom())); });
    const side = await page.locator('.vd-side').innerText();
    ok(/Rossi Impianti/.test(side) && /posizione al civico/.test(side), 'la scheda non dice l’indirizzo e la precisione: ' + side.slice(0, 200));
    // clienti e fornitori insieme, poi solo i fornitori; provincia al passaggio; giro dei principali; niente rilievo
    const tipi = () => page.evaluate(() => { const m = document.querySelector('.vd-gl')._mappa.map; return [...new Set(m.querySourceFeatures('clienti').map(f => f.properties.t).filter(Boolean))].sort().join(); });
    ok(await tipi() === 'c,f', 'sulla mappa non ci sono clienti e fornitori insieme: ' + await tipi());
    await page.locator('.vd-glbar .seg button', { hasText: 'Fornitori' }).click(); ok(await diventa(async () => await tipi() === 'f'), 'il filtro dei fornitori non funziona: ' + await tipi());
    ok(await page.evaluate(() => !document.querySelector('.vd-gl')._mappa.map.getLayer('rilievo')) && !(await page.locator('text=Rilievo').count()), 'il rilievo c’è ancora');
    await page.locator('.vd-glbar .seg button', { hasText: 'Tutti' }).click(); await page.locator('.vd-glbar button', { hasText: 'Tutta l’area' }).click(); await page.waitForTimeout(1200);
    await page.locator('.vd-glbar .vd-glgiro').click();
    await page.waitForFunction(() => document.querySelector('.vd-gl')._mappa.inGiro && document.querySelector('.vd-side .vd-sh'), null, { timeout: 20000 }).catch(async e => { throw new Error('giro: ' + JSON.stringify(await page.evaluate(() => ({ giro: document.querySelector('.vd-gl')._mappa.inGiro, side: document.querySelector('.vd-side')?.innerText.slice(0, 80), btn: document.querySelector('.vd-glgiro')?.textContent })))); });
    await page.locator('.vd-glbar .vd-glgiro').click(); ok(await page.evaluate(() => !document.querySelector('.vd-gl')._mappa.inGiro), 'il giro non si ferma');
    await page.locator('.vd-glq').fill('Cavi Ven'); await page.locator('.vd-glris button').first().click();
    await page.waitForFunction(() => /Cavi Veneto/.test(document.querySelector('.vd-side')?.innerText || ''), null, { timeout: 20000 }).catch(async () => { throw new Error('ricerca: ' + (await page.locator('.vd-side').innerText()).slice(0, 80)); });
    ok(page.errs.length === 0, page.errs.join(' | '));
    const p2 = (await open(b, 'desk1280')).page;
    await p2.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
    await p2.reload(); await openTool(p2, 'vendite', ['vendite.zip']); await p2.waitForSelector('.vd-kpis', { timeout: 60000 });
    await p2.locator('.vd-tab', { hasText: 'Mappa' }).click(); await p2.waitForTimeout(300);
    ok(await p2.locator('.vd-dot').count() > 10 && !(await p2.locator('.vd-maptb button', { hasText: 'Strade' }).count()), 'senza WebGL la mappa per Comuni non compare');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('Incassi e pagamenti: fatture ed estratto conto CSV; ogni fattura ha la sua sorte (saldata, scaduta, in parte), il sollecito è già scritto, i movimenti senza fattura sono elencati; Excel', async b => {
  const att = JSON.parse(require('fs').readFileSync(fx('incassi-attese.json'), 'utf8'));
  const scad = Object.values(att.vendite).filter(v => v === 'scaduta' || v === 'parziale').length;
  const { page } = await open(b, 'desk1440'); await openTool(page, 'incassi', ['vendite.zip', 'estratto-conto.csv']); await page.waitForSelector('.vd-kpis', { timeout: 60000 });
  const k = await page.locator('.vd-kpis').innerText();
  ok(/Incassato/.test(k) && /378 fatture saldate/.test(k) && /Movimenti senza fattura/.test(k), 'indicatori sbagliati: ' + k.replace(/\s+/g, ' ').slice(0, 300));
  const tab = await page.locator('.vd-tab').first().innerText(), n = +(/\((\d+)\)/.exec(tab) || [])[1];
  ok(n >= scad && n <= scad + 6, `scadute da incassare: ${n}, attese almeno ${scad} (più quelle scadute negli ultimi giorni dell'estratto)`);
  // la scheda del cliente con il sollecito già scritto
  await page.locator('.vd-t tbody tr.cl').first().click(); await page.waitForSelector('.vd-side .in-sol');
  const sol = await page.locator('.vd-side .in-sol').inputValue();
  ok(/^Spett\.le /.test(sol) && /fattur[ae] n\. \d+\/\d{4}/.test(sol) && /per un totale di/.test(sol) && /entro 10 giorni/.test(sol), 'sollecito incompleto: ' + sol.slice(0, 200));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.vd-side button', { hasText: 'PDF del sollecito' }).click()]);
  ok(/^Sollecito .+\.pdf$/.test(dl.suggestedFilename()), 'PDF del sollecito: ' + dl.suggestedFilename());
  // tutte le emesse: la fattura pagata insieme a un'altra e quella pagata in ritardo
  await page.locator('.vd-tab', { hasText: 'Tutte le emesse' }).click(); await page.locator('.vd-q').fill('441/2024'); await page.waitForTimeout(200);
  ok(/saldata/.test(await page.locator('.vd-t').innerText()) && /più fatture/.test(await page.locator('.vd-t').innerText()), 'la fattura pagata con un bonifico unico non è saldata');
  await page.locator('.vd-q').fill('');
  await page.locator('.vd-tab', { hasText: 'Clienti' }).click(); ok(/Ritardo medio/.test(await page.locator('.vd-body').innerText()) && /%/.test(await page.locator('.vd-t').innerText()), 'clienti senza puntualità');
  await page.locator('.vd-tab', { hasText: 'Fornitori' }).click(); ok(await page.locator('.vd-t tbody tr.cl').count() > 5, 'fornitori assenti');
  await page.locator('.vd-tab', { hasText: 'Movimenti senza fattura' }).click();
  const senza = await page.locator('.vd-body').innerText();
  ok(/INCASSO POS/.test(senza) && /STIPENDI/.test(senza) && !/BONIFICO DA CLIENTE/.test(senza), 'movimenti senza fattura sbagliati: ' + senza.slice(0, 200));
  await runTo(page); ok(/\.xlsx/.test(await page.locator('.modal.res').innerText()), 'nessun Excel');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Incassi e pagamenti: senza estratto conto lo dice e spiega che cosa caricare', async b => {
  const { page } = await open(b, 'iphoneSE'); await openTool(page, 'incassi', ['vendite.zip']); await page.waitForSelector('.vd-empty', { timeout: 60000 });
  ok(/Manca l’estratto conto/.test(await page.locator('.vd-empty').innerText()), 'nessuna spiegazione');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'la pagina scorre in orizzontale al telefono');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Verifica di autenticità: la fattura modificata dopo la creazione (importo coperto e riscritto, versione precedente nel file), l’originale pulito; versione di prima, confronto, PDF evidenziato e rapporto', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'autentica', ['autentica-modificata.pdf', 'autentica-originale.pdf']); await page.waitForSelector('.au-esito', { timeout: 60000 });
  const t = await page.locator('.vd-body').innerText();
  ok(/Segni di alterazione/.test(t) && /Testo coperto da un riquadro bianco/.test(t) && /1\.200,00 EUR/.test(t) && /Cifre scritte con un altro programma/.test(t) && /iLovePDF/.test(t), 'segni mancanti: ' + t.slice(0, 400));
  ok(/7\.200,00/.test(await page.locator('.au-diff').innerText()), 'la differenza con la prima versione non c’è');
  await page.waitForSelector('.au-pg .au-mark.bad'); await page.locator('.au-segni .au-sb', { hasText: 'riquadro bianco' }).click();
  ok(/1\.200,00 EUR/.test(await page.locator('.au-zoom').innerText()), 'il segno selezionato non si vede nella colonna');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('.au-vacts button', { hasText: 'Scarica questa versione' }).first().click()]);
  ok(/versione 1\.pdf$/.test(d1.suggestedFilename()), 'versione precedente: ' + d1.suggestedFilename());
  const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('button', { hasText: 'PDF con le modifiche evidenziate' }).click()]);
  ok(/modifiche evidenziate\.pdf$/.test(d2.suggestedFilename()), 'PDF evidenziato: ' + d2.suggestedFilename());
  await page.locator('.au-fb', { hasText: 'autentica-originale' }).click(); await page.waitForTimeout(500);
  ok(/Nessun segno di modifica/.test(await page.locator('.au-esito').innerText()), 'l’originale non risulta pulito');
  await page.locator('.au-fb', { hasText: 'autentica-modificata' }).click(); await page.waitForSelector('.au-vacts');
  await runTo(page); ok(/Verifica di autenticità .+\.pdf/.test(await page.locator('.modal.res').innerText()), 'nessun rapporto');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('.au-vacts button', { hasText: 'Confrontala con la finale' }).first().click();
  await page.waitForFunction(() => /confronta/.test(location.hash + location.pathname), null, { timeout: 15000 });
  await page.waitForSelector('.cf-files .fr-info, .filelist', { timeout: 30000 });
  ok(/versione 1/.test(await page.locator('.tool').innerText()), 'Confronta non ha ricevuto le due versioni');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Verifica di autenticità: contratto cambiato dopo la firma digitale, scansione con riquadro bianco; al telefono senza scorrimento orizzontale', async b => {
  const { page } = await open(b, 'iphoneSE'); await openTool(page, 'autentica', ['autentica-firmata.pdf', 'autentica-scansione.pdf']); await page.waitForSelector('.au-esito', { timeout: 60000 });
  const t = await page.locator('.vd-body').innerText();
  ok(/cambiato dopo la firma digitale/.test(t) && /Mario Esempio/.test(t), 'firma: ' + t.slice(0, 300));
  ok(/800,00/.test(await page.locator('.au-diff').innerText()) && /600,00/.test(await page.locator('.au-diff').innerText()), 'differenza del canone mancante');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'la pagina scorre in orizzontale al telefono');
  await page.locator('.au-fb', { hasText: 'autentica-scansione' }).click(); await page.waitForTimeout(600);
  const s = await page.locator('.vd-body').innerText();
  ok(/Riquadro chiaro sopra la scansione/.test(s) && /4\.500,00/.test(s), 'scansione: ' + s.slice(0, 300));
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Analisi di un contratto ricevuto: la locazione con clausole illegittime (deposito, durata, recesso, foro…), la frase evidenziata nel testo, la lettera di richiesta, le scadenze in calendario e il rapporto', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'leggicontratto', ['contratto-ricevuto-rischioso.pdf']); await page.waitForSelector('.au-esito', { timeout: 60000 });
  const t = await page.locator('.vd-body').innerText();
  ok(/5 clausole da cambiare/.test(t) && /Deposito cauzionale di 4 mensilità/.test(t) && /Foro di Milano, ma l’immobile è a Bologna/.test(t) && /art\. 11 L\. 392\/1978/.test(t), 'clausole mancanti: ' + t.slice(0, 300));
  ok(/9600,00|9\.600,00/.test(await page.locator('.lc-kpis').innerText()) && /4 mensilità/.test(await page.locator('.lc-kpis').innerText()), 'dati chiave sbagliati');
  await page.locator('.lc-ruolo button', { hasText: 'Conduttore' }).click(); ok(await page.locator('.au-segni .au-chip', { hasText: 'a tuo sfavore' }).count() >= 5, 'il ruolo non evidenzia le clausole a sfavore');
  await page.locator('.au-segni .au-sb', { hasText: 'Il conduttore non può recedere' }).click(); await page.waitForTimeout(300);
  ok(/rinuncia alla facolta di recesso/.test(await page.locator('.lc-m.on').first().innerText()), 'la frase non è evidenziata nel testo');
  ok(/ridurre il deposito cauzionale a tre mensilità/.test(await page.locator('.lc-lett').inputValue()), 'lettera di richiesta senza le modifiche');
  const [ics] = await Promise.all([page.waitForEvent('download'), page.locator('.lc-side button', { hasText: 'Aggiungi al calendario' }).click()]);
  const cal = require('fs').readFileSync(await ics.path(), 'utf8'); ok(/BEGIN:VCALENDAR/.test(cal) && /DTSTART;VALUE=DATE:20280430/.test(cal) && /disdetta/.test(cal), 'calendario: ' + cal.slice(0, 200));
  await runTo(page); ok(/Analisi del contratto .+\.pdf/.test(await page.locator('.modal.res').innerText()), 'nessun rapporto');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Analisi di un contratto ricevuto: il contratto corretto non ha segnalazioni; al telefono il testo incollato delle condizioni di un abbonamento mostra le clausole vessatorie senza doppia firma', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'leggicontratto', ['contratto-ricevuto-corretto.pdf']); await page.waitForSelector('.au-esito', { timeout: 60000 });
  const tc = await page.locator('.vd-body').innerText(); ok(/Nessuna clausola a rischio/.test(tc), 'il contratto corretto ha segnalazioni: ' + tc.slice(0, 300));
  const p2 = (await open(b, 'iphoneSE')).page; await openTool(p2, 'leggicontratto', []); await p2.locator('.dz-nofile').click(); await p2.waitForSelector('.lc-paste');
  const Q = '"'.repeat(3), txt = require('fs').readFileSync(require('path').join(__dirname, '..', 'make_contratti_ricevuti.py'), 'utf8').split('SERVIZIO = ' + Q)[1].split(Q)[0];
  await p2.locator('.lc-paste').fill(txt); await p2.locator('button', { hasText: 'Analizza il testo' }).click(); await p2.waitForSelector('.au-esito');
  const s2 = await p2.locator('.vd-body').innerText();
  ok(/senza approvazione specifica/.test(s2) && /Modifiche unilaterali/.test(s2) && /Rinnovo automatico/.test(s2), 'condizioni del servizio: ' + s2.slice(0, 900));
  ok(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'la pagina scorre in orizzontale al telefono');
  ok(page.errs.length === 0 && p2.errs.length === 0, [...page.errs, ...p2.errs].join(' | '));
});
test('Dati del contratto: due contratti insieme, nello spazio di lavoro; parti, durata, importi, foro; il dato porta alla sua frase e alla pagina; ricerca, calendario, Excel e scheda', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'daticontratto', ['contratto-servizi.pdf', 'contratto-lavoro.pdf']); await page.waitForSelector('.dc-voci', { timeout: 60000 });
  ok(await page.locator('.sl-voce[data-id="daticontratto"]').count() === 1, 'lo strumento non è nel menu laterale dello spazio di lavoro');
  const t = await page.locator('.vd-body').innerText();
  ok(/Contratto di servizi/.test(t) && /Alfa Sistemi S\.r\.l\./.test(t) && /01234567897/.test(t) && /Carlo Bianchi/.test(t) && /Tacito, di anno in anno/.test(t), 'dati mancanti: ' + t.slice(0, 400));
  const k = await page.locator('.dc-kpis').innerText(); ok(/24\.000,00/.test(k) && /31 dicembre 2028/.test(k) && /Torino/.test(k), 'riepilogo: ' + k);
  await page.locator('.dc-vb', { hasText: 'Recesso' }).first().click(); await page.waitForTimeout(300);
  ok(/potrà recedere/.test(await page.locator('.dc-m.on').innerText()) && /potrà recedere/.test(await page.locator('.dc-side .dc-q').innerText()), 'il dato non porta alla sua frase');
  // e alla pagina del PDF, con la frase evidenziata sopra il testo vero (a metà pagina, non in un angolo)
  await page.waitForSelector('.dc-side .dc-pag .dc-hl', { timeout: 15000 });
  const hl = await page.evaluate(() => [...document.querySelectorAll('.dc-side .dc-hl')].map(e => [parseFloat(e.style.left), parseFloat(e.style.top), parseFloat(e.style.width)]));
  ok(hl.length >= 1 && hl.length <= 4 && hl.every(([x, y, w]) => x >= 5 && x < 60 && y > 10 && y < 95 && w > 5), 'evidenziazione nella pagina: ' + JSON.stringify(hl));
  ok(/Pagina 1, con la frase evidenziata/.test(await page.locator('.dc-side .dc-pag figcaption').innerText()), 'didascalia della pagina');
  await page.locator('.dc-side .dc-pag').click(); ok(await page.locator('.dc-pag.big').count() === 1, 'la pagina non si ingrandisce');
  await page.keyboard.press('Escape'); ok(await page.locator('.dc-pag.big').count() === 0, 'Esc non chiude la pagina ingrandita');
  await page.locator('.dc-side .dc-pag').click(); await page.locator('.dc-side .dc-pag').click(); ok(await page.locator('.dc-pag.big').count() === 0, 'un secondo tocco non chiude la pagina ingrandita');
  await page.fill('.dc-cerca', 'iban'); await page.waitForTimeout(150);
  ok(await page.locator('.dc-dati .dc-voce').count() === 1 && /IT60 X054/.test(await page.locator('.dc-dati').innerText()), 'la ricerca fra i dati non filtra');
  await page.fill('.dc-cerca', '');
  const [ics] = await Promise.all([page.waitForEvent('download'), page.locator('.dc-side button', { hasText: 'Aggiungi al calendario' }).click()]);
  const cal = require('fs').readFileSync(await ics.path(), 'utf8'); ok(/DTSTART;VALUE=DATE:20281002/.test(cal) && /disdetta/.test(cal), 'calendario: ' + cal.slice(0, 200));
  const [xl] = await Promise.all([page.waitForEvent('download'), page.locator('.dc-side button', { hasText: 'Excel di 2 contratti' }).click()]);
  ok(xl.suggestedFilename() === 'Dati di 2 contratti.xlsx', 'Excel: ' + xl.suggestedFilename());
  await page.locator('.dc-doc', { hasText: 'contratto-lavoro.pdf' }).click();
  const t2 = await page.locator('.vd-body').innerText(); ok(/Contratto di lavoro subordinato/.test(t2) && /Commercio Terziario Distribuzione e Servizi/.test(t2) && /60 giorni di lavoro effettivo/.test(t2), 'secondo contratto: ' + t2.slice(0, 300));
  await runTo(page); ok(/Dati del contratto - contratto-lavoro\.pdf/.test(await page.locator('.modal.res').innerText()), 'nessuna scheda');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Dati del contratto: al telefono il testo incollato di un contratto di servizi dà parti e scadenze, senza scorrere in orizzontale', async b => {
  const { page } = await open(b, 'iphoneSE'); await openTool(page, 'daticontratto', []); await page.locator('.dz-nofile').click(); await page.waitForSelector('.dc-paste');
  const Q = '"'.repeat(3), txt = require('fs').readFileSync(require('path').join(__dirname, '..', 'make_contratti_ricevuti.py'), 'utf8').split('SERVIZI = ' + Q)[1].split(Q)[0];
  await page.locator('.dc-paste').fill(txt); await page.locator('button:visible', { hasText: 'Leggi i dati' }).click(); await page.waitForSelector('.dc-voci');
  const t = await page.locator('.vd-body').innerText();
  ok(/Beta Logistica S\.p\.A\./.test(t) && /Foro competente/.test(t) && /Allegato B/.test(t), 'testo incollato: ' + t.slice(0, 300));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'la pagina scorre in orizzontale al telefono');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
test('Dati del contratto: al telefono il dato si apre in un riquadro dal basso con la pagina centrata sulla frase, senza spostare l’elenco; codici mai spezzati', async b => {
  const { page } = await open(b, 'iphoneSE'); await openTool(page, 'daticontratto', ['contratto-appalto.pdf']); await page.waitForSelector('.dc-voci', { timeout: 60000 });
  // i numeri chiave in due colonne: i primi quattro si vedono sopra il pulsante fisso
  const kp = await page.evaluate(() => [...document.querySelectorAll('.dc-kpis .vd-kpi')].slice(0, 4).map(e => Math.round(e.getBoundingClientRect().left)));
  ok(new Set(kp).size === 2, 'numeri chiave non in due colonne: ' + kp);
  const cod = await page.evaluate(() => [...document.querySelectorAll('.dc-parte .dc-v.cod')].map(e => [e.textContent, e.getClientRects().length, Math.round(e.getBoundingClientRect().height)]));
  ok(cod.length >= 2 && cod.every(([, n, hh]) => n === 1 && hh <= 24), 'codice fiscale o partita IVA spezzati: ' + JSON.stringify(cod));
  const riga = page.locator('.dc-dati .dc-voce', { hasText: 'Penale' }).first(); await riga.scrollIntoViewIfNeeded(); const y0 = await page.evaluate(() => scrollY);
  await riga.locator('.dc-vb').tap(); await page.waitForSelector('.modal.dc-foglio .dc-pag .dc-hl', { timeout: 15000 }); await page.waitForTimeout(400);
  ok(Math.abs(await page.evaluate(() => scrollY) - y0) < 5, 'l’elenco si è spostato');
  ok(/Penale: 100,00/.test(await page.locator('.dc-foglio h3').innerText()) && /penale di euro 100,00/.test(await page.locator('.dc-foglio .dc-q').innerText()), 'riquadro senza dato o frase');
  const vis = await page.evaluate(() => { const t = document.querySelector('.dc-foglio .dc-pag-c').getBoundingClientRect(), s = document.querySelector('.dc-foglio .dc-hl').getBoundingClientRect(); return s.top >= t.top - 1 && s.bottom <= t.bottom + 1 && s.top >= 0 && s.bottom <= innerHeight; });
  ok(vis, 'la frase evidenziata non si vede nella pagina del riquadro');
  ok(!(await page.locator('.dc-side .dc-pag').count()), 'la pagina è anche nella colonna sotto il testo');
  await page.locator('.dc-foglio .dc-pag').tap(); ok(await page.locator('.dc-foglio .dc-pag.big').count() === 1, 'la pagina non si ingrandisce');
  const w = await page.evaluate(() => { const t = document.querySelector('.dc-foglio .dc-pag-c'), s = t.querySelector('.dc-hl').getBoundingClientRect(), r = t.getBoundingClientRect(); return [t.scrollWidth > t.clientWidth * 2, s.top < r.bottom && s.bottom > r.top]; });
  ok(w[0] && w[1], 'pagina ingrandita: ' + w);
  await page.keyboard.press('Escape'); ok(await page.locator('.dc-foglio').count() === 1 && !(await page.locator('.dc-pag.big').count()), 'il primo Esc deve solo rimpicciolire la pagina');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); ok(!(await page.locator('.dc-foglio').count()), 'Esc non chiude il riquadro');
  ok(Math.abs(await page.evaluate(() => scrollY) - y0) < 5 && await page.evaluate(() => document.activeElement?.classList.contains('dc-vb')), 'chiuso il riquadro non si torna al dato');
  await riga.locator('.dc-vb').tap(); await page.waitForSelector('.modal.dc-foglio');
  await page.locator('.dc-foglio button', { hasText: 'Chiudi' }).tap(); await page.waitForTimeout(200); ok(!(await page.locator('.dc-foglio').count()), '«Chiudi» non chiude');
  ok(page.errs.length === 0, page.errs.join(' | '));
});
// ---------- Modifica sul telefono: i comandi a schede ----------
const schermo = (page, w, h) => page.setViewportSize({ width: w, height: h });
test('Modifica al telefono: cinque schede sempre in vista, ogni comando a due tocchi senza scorrere di lato, da 320 px; pagina larga almeno il 90%', async b => {
  for (const [w, h] of [[320, 568], [390, 664], [667, 375]]) {
    const { page, ctx } = await open(b, 'iphone13'); await schermo(page, w, h); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay .ln');
    // fuori dallo schermo, tagliati, oppure troppo piccoli per il dito
    const guasti = () => page.evaluate(() => [...document.querySelectorAll('.ribbon :is(button, select, input)')].filter(x => x.offsetWidth).filter(x => { const r = x.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.height < 36 || x.scrollWidth > x.clientWidth + 1; }).map(x => (x.getAttribute('aria-label') || x.textContent)));
    const visti = () => page.evaluate(() => [...document.querySelectorAll('.ribbon :is(button, select, input):not(.rbtab)')].filter(x => x.offsetWidth && x.getBoundingClientRect().right <= innerWidth).map(x => x.getAttribute('aria-label') || x.title || x.textContent));
    const schede = page.locator('.rbtab'); ok(await schede.count() === 5 && !(await guasti()).length, w + ' px: ' + await guasti());
    const tocchi = new Set(await visti());
    for (let i = 0; i < 5; i++) { await schede.nth(i).tap(); await diventa(() => schede.nth(i).getAttribute('aria-expanded').then(v => v === 'true')); ok(!(await guasti()).length, `${w} px, scheda ${i}: ` + await guasti()); for (const v of await visti()) tocchi.add(v); }
    const tutti = await page.evaluate(() => [...document.querySelectorAll('.ribbon :is(button, select, input:not([hidden])):not(.rbtab)')].map(x => x.getAttribute('aria-label') || x.title || x.textContent)), mancano = tutti.filter(x => !tocchi.has(x));
    ok(tutti.length > 35 && !mancano.length, `${w} px: ${tutti.length} comandi, a più di due tocchi: ${mancano}`);
    // «Indietro» chiude la scheda aperta, non lo strumento
    await page.goBack(); await diventa(() => page.locator('.rbtab[aria-expanded="true"]').count().then(n => !n)); ok(await page.locator('.tool .v-overlay').count() === 1, 'Indietro ha chiuso Modifica');
    if (w <= 640) ok(await page.evaluate(() => document.querySelector('.v-page').offsetWidth / innerWidth) >= 0.9, w + ' px: pagina stretta');
    ok(!page.errs.length, page.errs.join(' | ')); await ctx.close();
  }
});
test('Modifica al telefono: mentre scrivi i comandi stanno sopra la tastiera e il testo che scrivi resta in vista', async b => {
  const { page } = await open(b, 'iphone13'); await openTool(page, 'modifica', ['contratto.pdf']); await page.waitForSelector('.v-overlay .ln');
  await page.evaluate(() => { const vv = visualViewport; let alto = innerHeight; Object.defineProperty(vv, 'height', { get: () => alto, configurable: true }); window.__tastiera = k => { alto = innerHeight - k; vv.dispatchEvent(new Event('resize')); }; });
  const riga = page.locator('.v-overlay .ln').nth(9); await riga.tap(); await riga.tap({ position: { x: 60, y: 6 } }); await page.waitForSelector('.v-overlay [contenteditable="true"]');
  await page.evaluate(() => __tastiera(290));
  const posto = () => page.evaluate(() => { const b = document.querySelector('.v-bar').getBoundingClientRect(), e = document.querySelector('.v-overlay [contenteditable="true"]').getBoundingClientRect(); return { sotto: Math.abs(b.bottom - visualViewport.height), vede: e.bottom <= b.top + 1 && e.top >= 0 }; });
  await diventa(async () => { const p = await posto(); return p.sotto < 2 && p.vede; });
  await page.locator('.rbtab', { hasText: 'Testo' }).tap(); await diventa(async () => { const p = await posto(); return p.sotto < 2 && p.vede; }); let p = await posto(); ok(p.sotto < 2 && p.vede, 'con la scheda aperta: ' + JSON.stringify(p));
  await page.locator('.rb[aria-label^=Grassetto]').tap(); await page.keyboard.type('CIAO'); ok(/CIAO/.test(await page.locator('.v-overlay [contenteditable="true"]').innerText()), 'dopo il grassetto non si scrive più');
  await page.evaluate(() => __tastiera(0)); await diventa(() => page.evaluate(() => document.querySelector('.v-bar').getBoundingClientRect().top < innerHeight / 2)); ok(!page.errs.length, page.errs.join(' | '));
});
// un PDF creato qui, convertito in Word e scaricato: il corpo del documento (XML) e i suoi paragrafi
const inWord = async (page, buffer) => {
  await page.evaluate(() => { location.hash = 'word'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.locator('.tool .dz-input').first().setInputFiles([{ name: 'prova.pdf', mimeType: 'application/pdf', buffer }]);
  await page.waitForSelector('.tool .btn-run', { timeout: 60000 }); await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]), buf = require('fs').readFileSync(await dl.path()); if (process.env.DBG_DOCX) require('fs').writeFileSync(process.env.DBG_DOCX, buf);
  const xml = await page.evaluate(async b64 => (await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0)))).file('word/document.xml').async('string'), buf.toString('base64'));
  const testo = x => [...x.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
  return { xml, testo, par: [...xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, '').matchAll(/<w:p>[\s\S]*?<\/w:p>/g)].map(m => ({ x: m[0], t: testo(m[0]).trim() })).filter(p => p.t) };
};
const RIGHE = ['Il servizio comprende la raccolta dei documenti presso gli uffici, la loro', 'verifica e la consegna entro i termini indicati, senza altri oneri a carico', 'dei richiedenti, salvo quanto previsto per le pratiche urgenti e per quelle'];
test('PDF in Word: la frase continua nella pagina dopo in un solo paragrafo, il capoverso rientrato resta a parte, l’elenco tiene il segno e il suo colore, la tabella colorata ha fondo e scritte come nel PDF', async b => {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), g = await d.embedFont(StandardFonts.HelveticaBold), arancio = rgb(0.93, 0.46, 0.29), P = [0, 1].map(() => d.addPage([595, 842]));
  // ogni riga piena arriva al margine destro (430 punti)
  const riga = (p, s, x, y, largo = 370 - (x - 60)) => { const ws = s.split(' '), sp = (largo - ws.reduce((a, w) => a + f.widthOfTextAtSize(w, 11), 0)) / (ws.length - 1); let q = x; for (const w of ws) { p.drawText(w, { x: q, y, size: 11, font: f }); q += f.widthOfTextAtSize(w, 11) + sp; } };
  let y = 780; const giu = () => (y -= 14) + 14;
  riga(P[0], RIGHE[0], 84, giu()); riga(P[0], RIGHE[1], 60, giu()); riga(P[0], 'dei richiedenti, salvo quanto previsto per le sole pratiche molto urgenti.', 60, giu());
  riga(P[0], 'Secondo capoverso rientrato, che comincia sotto una riga piena e che', 84, giu()); riga(P[0], RIGHE[1], 60, giu()); P[0].drawText('dei richiedenti.', { x: 60, y: giu(), size: 11, font: f }); y -= 14;
  for (const v of ['la prima voce', 'la seconda voce', 'la terza voce']) { P[0].drawText('•', { x: 60, y, size: 11, font: f, color: arancio }); P[0].drawText(v + ' dell’elenco colorato;', { x: 74, y: giu(), size: 11, font: f }); } y -= 20;
  P[0].drawRectangle({ x: 60, y: y - 24, width: 370, height: 24, color: arancio }); for (let i = 0; i < 4; i++) for (const x of [60, 245]) P[0].drawRectangle({ x, y: y - 24 * (i + 1), width: 185, height: 24, borderColor: rgb(0, 0, 0), borderWidth: 0.8 });
  ['TIPO DI REDDITO', 'CONDIZIONI'].forEach((s, i) => P[0].drawText(s, { x: 70 + i * 185, y: y - 16, size: 11, font: g, color: rgb(1, 1, 1) })); for (let i = 1; i < 4; i++) for (const k of [0, 1]) P[0].drawText(`cella ${i} ${k}`, { x: 70 + k * 185, y: y - 24 * i - 16, size: 11, font: f });
  y -= 130; while (y > 90) { riga(P[0], RIGHE[y % 3], 60, y); y -= 14; } P[0].drawText('1', { x: 300, y: 30, size: 9, font: f });
  y = 780; riga(P[1], 'che arrivano dopo la chiusura degli sportelli e che si lavorano il giorno', 60, giu()); P[1].drawText('seguente.', { x: 60, y: giu(), size: 11, font: f }); y -= 20; P[1].drawText('Ultimo capoverso della seconda pagina.', { x: 60, y, size: 11, font: f }); P[1].drawText('2', { x: 300, y: 30, size: 9, font: f });
  const { page } = await open(b, 'desk1280'), r = await inWord(page, Buffer.from(await d.save()));
  const unito = r.par.find(p => /che arrivano dopo la chiusura/.test(p.t)); ok(unito && /salvo quanto|senza altri|raccolta dei/.test(unito.t) && /<w:br w:type="page"\/>/.test(unito.x), 'la frase fra due pagine è spezzata: ' + unito?.t.slice(0, 80));
  ok(r.par.some(p => /^Secondo capoverso rientrato/.test(p.t)), 'il capoverso rientrato è attaccato a quello di sopra');
  const voci = r.par.filter(p => /^la (prima|seconda|terza) voce/.test(p.t)); ok(voci.length === 3 && voci.every(v => /<w:numPr>/.test(v.x) && /<w:rPr><w:color w:val="ED754A"\/>/.test(v.x)), 'elenco: ' + voci.map(v => v.x.slice(0, 300)).join('\n'));
  const tab = (r.xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/) || [''])[0], testa = (tab.match(/<w:tr>[\s\S]*?<\/w:tr>/) || [''])[0]; ok((testa.match(/w:fill="ED754A"/g) || []).length === 2 && (testa.match(/<w:color w:val="FFFFFF"\/>/g) || []).length === 2 && /TIPO DI REDDITO/.test(r.testo(testa)), 'riga colorata: ' + testa.slice(0, 900));
  ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in Word: un modulo fitto di caselle resta una pagina sola, con le caselle nello sfondo e ogni scritta modificabile al suo posto', async b => {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([595, 842]);
  for (let q = 0; q < 6; q++) { const y0 = 790 - q * 125; p.drawText('QUADRO ' + 'ABCDEF'[q], { x: 40, y: y0 + 6, size: 11, font: f }); for (let i = 0; i < 5; i++) for (let k = 0; k < 6; k++) { p.drawRectangle({ x: 40 + k * 86, y: y0 - 20 * (i + 1), width: 86, height: 20, borderColor: rgb(0.8, 0.3, 0.1), borderWidth: 0.7 }); if (!i) p.drawText(`Casella ${q + 1}${k + 1}`, { x: 46 + k * 86, y: y0 - 14, size: 7, font: f }); } }
  const { page } = await open(b, 'desk1280'), r = await inWord(page, Buffer.from(await d.save()));
  ok(!/<w:tbl>/.test(r.xml) && /Caselle del modulo/.test(r.xml), 'il modulo non è rimasto una pagina com’era'); ok(!/w:type="page"|<w:pageBreakBefore/.test(r.xml), 'più di una pagina');
  const t = r.testo(r.xml); for (let q = 1; q <= 6; q++) ok(t.includes('QUADRO ' + 'ABCDEF'[q - 1]) && t.includes(`Casella ${q}6`), 'manca una scritta del quadro ' + q);
  ok(!page.errs.length, page.errs.join(' | '));
});
test('Dalla home, uno strumento aperto subito: la barra in alto non resta con le scritte bianche del cielo su una pagina chiara', async b => {
  const { page } = await open(b, 'desk1440'); await page.waitForSelector('.orb-hero');
  // si torna alla home e, nello stesso istante, si apre uno strumento: prima che la home sia disegnata
  await page.evaluate(() => { location.hash = 'word'; }); await page.waitForSelector('.tool .dz-input', { state: 'attached' });
  await page.evaluate(() => { file360.showHome(); file360.openTool('word'); }); await page.waitForSelector('.tool .dz-input', { state: 'attached' }); await page.waitForTimeout(600);
  ok(!(await page.evaluate(() => /orb-(dark|cima|viva)/.test(document.querySelector('.topbar').className))), 'la barra è rimasta scura: ' + await page.evaluate(() => document.querySelector('.topbar').className));
  await page.evaluate(() => file360.showHome()); await diventa(() => page.evaluate(() => document.querySelector('.topbar').classList.contains('orb-dark'))); ok(await page.evaluate(() => document.querySelector('.topbar').classList.contains('orb-dark')), 'nella home la barra non prende il cielo');
});
// ---------- PDF in Word: il documento prima di convertire ----------
const foglioPronto = page => page.waitForFunction(() => document.querySelector('.xl-right .fw-pagina') && !document.querySelector('.xl-right [aria-busy]'), null, { timeout: 90000 });
test('PDF in Word: l’opuscolo con le scritte chiare su un fondo pieno o su una foto resta com’è, senza tabelle inventate; nella rivista la colonnina a margine e il capolettera non entrano nelle frasi', async b => {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), bianco = rgb(1, 1, 1);
  const a = d.addPage([595, 842]); a.drawRectangle({ x: 0, y: 0, width: 300, height: 842, color: rgb(0.93, 0.11, 0.14) }); a.drawText('Buone prassi', { x: 40, y: 740, size: 26, font: f, color: bianco });
  const chiaro = ['Le problematiche che derivano da pratiche', 'scorrette nella movimentazione dei carichi', 'si sviluppano gradualmente nel tempo e', 'non vengono classificate come infortuni.']; chiaro.forEach((t, i) => a.drawText(t, { x: 40, y: 700 - i * 13, size: 10.5, font: f, color: bianco }));
  ['Questi problemi non si limitano al lavoro', 'ma compromettono la vita quotidiana.'].forEach((t, i) => a.drawText(t, { x: 340, y: 700 - i * 13, size: 10.5, font: f }));
  const r = d.addPage([595, 842]); r.drawText('D', { x: 150, y: 676, size: 40, font: f });
  const corpo = ['engue è una malattia infettiva di origine virale tipica delle zone', 'tropicali trasmessa dalla zanzara, e la sua incidenza è cresciuta', 'notevolmente nell’ultimo ventennio passando da cinquecentomila casi']; corpo.forEach((t, i) => r.drawText(t, { x: 180, y: 700 - i * 12, size: 10.5, font: f }));
  for (let i = 3; i < 26; i++) r.drawText('a quasi sette milioni, secondo i dati raccolti dai medici di famiglia nella nota ' + i, { x: 150, y: 700 - i * 12, size: 10.5, font: f });
  for (let i = 0; i < 16; i++) r.drawText('margine stretto ' + i, { x: 40, y: 690 - i * 11, size: 7, font: f });
  const { page } = await open(b, 'desk1280'), w = await inWord(page, Buffer.from(await d.save())), t = w.testo(w.xml);
  ok(!/<w:tbl>/.test(w.xml), 'una tabella inventata'); ok(/Sfondo della pagina/.test(w.xml), 'l’opuscolo ha perso il suo sfondo');
  ok(/pratiche scorrette nella movimentazione dei carichi si sviluppano/.test(t), 'il capoverso dell’opuscolo è spezzato: ' + t.slice(0, 400));
  ok(/Dengue è una malattia/.test(t), 'il capolettera è staccato'); const c = w.par.find(p => /Dengue è una malattia/.test(p.t)); ok(c && !/margine/.test(c.t) && /margine stretto 15/.test(t), 'la colonnina a margine è finita nel testo: ' + c?.t.slice(0, 300));
  ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in Word: il testo a colonne resta a colonne (titolo a tutta larghezza, due colonne, poi tre), la frase che passa di colonna e di pagina è una sola, e l’anteprima lo fa vedere così', async b => {
  const { PDFDocument, StandardFonts } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman), P = [0, 1].map(() => d.addPage([595, 842])), parole = 'la raccolta del latte e dei formaggi si controlla ogni anno con prove fatte nei laboratori delle province che tengono il registro e mandano i dati agli uffici'.split(' ');
  let n = 0, prossima = null; // parole numerate qua e là: si riconosce l'ordine di lettura
  const colonna = (p, x, largo, y, righe) => { for (let i = 0; i < righe; i++) { const ws = prossima || []; prossima = null; for (;;) { const w = n % 9 ? parole[n % parole.length] : 'n' + n; n++; if (ws.concat(w).reduce((a, q) => a + f.widthOfTextAtSize(q, 10) + 2.5, -2.5) > largo) { prossima = [w]; break; } ws.push(w); } const sp = (largo - ws.reduce((a, w) => a + f.widthOfTextAtSize(w, 10), 0)) / (ws.length - 1); let q = x; for (const w of ws) { p.drawText(w, { x: q, y: y - i * 12, size: 10, font: f }); q += f.widthOfTextAtSize(w, 10) + sp; } } };
  P[0].drawText('Piano dei controlli sul latte e sui formaggi della regione', { x: 50, y: 770, size: 18, font: f }); colonna(P[0], 50, 235, 730, 50); colonna(P[0], 310, 235, 730, 50);
  for (const x of [50, 220, 390]) colonna(P[1], x, 155, 780, 40);
  const { page } = await open(b, 'desk1280'), w = await inWord(page, Buffer.from(await d.save())), cols = [...w.xml.matchAll(/<w:cols [^>]*w:num="(\d)"/g)].map(m => +m[1]), numeri = [...w.testo(w.xml).matchAll(/n(\d+)/g)].map(m => +m[1]);
  ok(cols.join() === '2,3', 'colonne delle sezioni: ' + cols); ok(!/<w:tbl>/.test(w.xml), 'una tabella inventata'); ok((w.xml.match(/w:br w:type="column"/g) || []).length === 3, 'interruzioni di colonna');
  ok(numeri.length > 80 && numeri.every((v, i) => !i || v === numeri[i - 1] + 9), 'le righe delle colonne sono mescolate: ' + numeri.slice(0, 40)); ok(w.par.length === 3, 'le frasi che cambiano colonna sono spezzate: ' + w.par.length);
  await page.locator('.res-preview').first().click(); await page.waitForSelector('.pvw .fw-pagina');
  const v = await page.evaluate(() => [...document.querySelectorAll('.pvw .fw-pagina')].map(p => { const q = p.getBoundingClientRect(), k = p.offsetWidth / q.width; return { lunga: p.offsetHeight > parseFloat(p.style.minHeight) + 1, x: [...p.querySelectorAll('.fw-colonne > div')].map(c => Math.round((c.getBoundingClientRect().left - q.left) * k)) }; }));
  ok(v.length === 2 && v.every(q => !q.lunga) && v[0].x.every((x, i) => Math.abs(x - [50, 310][i]) < 6) && v[1].x.every((x, i) => Math.abs(x - [50, 220, 390][i]) < 6) && v[1].x.length === 3, 'anteprima: ' + JSON.stringify(v));
  ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in Word: le scritte bianche su una foto restano bianche e al loro posto, la foto non ha rettangoli al posto delle parole, il testo in verticale tiene il suo colore; una copertina senza testo entra intera', async b => {
  const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([595, 842]), { page } = await open(b, 'desk1280');
  // una «foto»: sfumature da verde scuro a chiaro
  const foto = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 400, 300); g.addColorStop(0, '#2c5a2e'); g.addColorStop(0.5, '#b9d0b0'); g.addColorStop(1, '#3d6b3a'); x.fillStyle = g; x.fillRect(0, 0, 400, 300); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${(i * 37) % 120},${120 + ((i * 17) % 90)},80,.35)`; x.beginPath(); x.arc((i * 71) % 400, (i * 53) % 300, 24, 0, 7); x.fill(); } return c.toDataURL('image/jpeg', 0.9); });
  const im = await d.embedJpg(foto); p.drawImage(im, { x: 320, y: 480, width: 230, height: 240 });
  for (let i = 0; i < 24; i++) p.drawText('La fornitura comincia dal giorno della firma ' + (10 + i), { x: 60, y: 712 - i * 13, size: 10, font: f });
  ['Scegli la bolletta digitale', 'la ricevi subito per posta', 'e non stampi più niente'].forEach((t, i) => p.drawText(t, { x: 350, y: 660 - i * 20, size: 13, font: f, color: rgb(1, 1, 1) }));
  p.drawText('Sezione seconda del manuale', { x: 30, y: 300, size: 14, font: f, color: rgb(0.63, 0.13, 0.5), rotate: degrees(90) });
  const w = await inWord(page, Buffer.from(await d.save())), pezzi = [...w.xml.matchAll(/<w:r><w:rPr>((?:(?!<\/w:rPr>).)*)<\/w:rPr><w:t[^>]*>([^<]*)</g)].map(m => [m[2], (m[1].match(/w:color w:val="(\w+)"/) || [])[1]]);
  const colore = re => [...new Set(pezzi.filter(q => re.test(q[0])).map(q => q[1]))].join(); ok(colore(/bolletta|ricevi|stampi/) === 'FFFFFF', 'scritte sulla foto: ' + colore(/bolletta|ricevi|stampi/)); ok(/^A1?[0-9A-F]2[0-9A-F]{3}$|^A[01][0-9A-F]{4}$/.test(colore(/Sezione seconda/)), 'testo verticale: ' + colore(/Sezione seconda/)); ok(colore(/fornitura/) === '', 'testo normale: ' + colore(/fornitura/));
  await page.locator('.res-preview').first().click(); await page.waitForSelector('.pvw .fw-pagina img');
  const v = await page.evaluate(async () => { const P = document.querySelector('.pvw .fw-pagina'), q = P.getBoundingClientRect(), k = P.offsetWidth / q.width, im = [...P.querySelectorAll('img')].sort((a, b) => b.offsetWidth - a.offsetWidth)[0], r = im.getBoundingClientRect(); await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const D = x.getImageData(0, 0, c.width, c.height).data; let bianchi = 0; for (let i = 0; i < D.length; i += 4) bianchi += D[i] > 245 && D[i + 2] > 245; return { x: Math.round((r.left - q.left) * k), y: Math.round((r.top - q.top) * k), w: Math.round(r.width * k), h: Math.round(r.height * k), bianchi: bianchi / (D.length / 4) }; });
  ok(Math.abs(v.x - 320) < 5 && Math.abs(v.y - 122) < 8 && Math.abs(v.w - 230) < 8 && Math.abs(v.h - 240) < 10 && v.bianchi < 0.01, 'la foto: ' + JSON.stringify(v));
  const c = await page.evaluate(async () => { const { DocxOut } = await file360.carica('DocxOut'), W = 300, H = 400, pagina = quanta => { const a = new Uint8ClampedArray(W * H * 4).fill(255); for (let i = 0; i < W * H * quanta; i++) { a[i * 4] = 180; a[i * 4 + 1] = 30; a[i * 4 + 2] = 40; } return a; }, dati = n => ({ lines: [{ words: Array.from({ length: n }, () => ({ text: 'rischi', confidence: 90 })) }] }), prova = (n, q) => DocxOut.copertina(dati(n), pagina(q), W, H, 1); return { piena: prova(4, 0.9)?.images.map(i => [i.x1, i.bottom, i.testo.split(' ').length]), testo: !prova(200, 0.9), bianca: !prova(4, 0.3) }; });
  ok(JSON.stringify(c) === '{"piena":[[300,400,4]],"testo":true,"bianca":true}', 'copertina: ' + JSON.stringify(c));
  ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in Excel: intestazioni chiare su fasce scure, codici di dieci cifre, prezzi e ore col punto, griglia con meno linee che colonne', async b => {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), scuro = rgb(0.13, 0.13, 0.2);
  const a = d.addPage([595, 842]), X = [40, 260, 350, 450, 530]; a.drawRectangle({ x: 36, y: 700, width: 530, height: 40, color: scuro }); ['Articolo', 'Codice', 'Prezzo', 'Tubo'].forEach((t, i) => a.drawText(t, { x: X[i], y: 715, size: 8, font: f, color: rgb(1, 1, 1) }));
  a.drawRectangle({ x: 36, y: 670, width: 530, height: 26, color: rgb(0.43, 0.43, 0.43) }); ['Pannello piano in rotoli realizzato in polistirene espanso con grafite e accoppiato a una pellicola che riflette il calore', 'con funzione di freno al vapore, adatto al riscaldamento a pavimento'].forEach((t, i) => a.drawText(t, { x: 40, y: 686 - i * 10, size: 8, font: f, color: rgb(1, 1, 1) }));
  [['Isolante 23 mm', '7747215718', '33.52', '1.050'], ['Isolante 38 mm', '7747215719', '37.52', '2.400'], ['Tubo multistrato', '7738331790', '28.69', '1.300'], ['Tubo reticolato', '7738331791', '25.77', '3.150']].forEach((L, i) => L.forEach((t, k) => a.drawText(t, { x: X[k], y: 650 - i * 16, size: 8, font: f })));
  const o = d.addPage([595, 842]); [['501', '5.05', '12.34', '152.949'], ['502', '6.26', '19.10', '66.983'], ['503', '6.05', '9.00', '163.784'], ['505', '6.37', '14.33', '67.768'], ['507', '7.48', '15.20', '52.948']].forEach((L, i) => L.forEach((t, k) => o.drawText(t, { x: 60 + k * 110, y: 700 - i * 18, size: 9, font: f })));
  const g = d.addPage([595, 842]); for (const y of [720, 700, 560]) g.drawLine({ start: { x: 50, y }, end: { x: 540, y }, thickness: 0.8 }); for (const x of [50, 200, 540]) g.drawLine({ start: { x, y: 560 }, end: { x, y: 720 }, thickness: 0.8 });
  for (let i = 0; i < 7; i++) ['Provincia ' + 'ABCDEFG'[i], String(120 + i * 7), String(2300 + i * 11), String(45100 + i * 13)].forEach((t, k) => g.drawText(t, { x: [56, 240, 340, 440][k], y: 686 - i * 18, size: 9, font: f }));
  const { page } = await open(b, 'desk1280'), R = await page.evaluate(async b64 => {
    const { openPdf } = await file360.carica('openPdf'), { excelEngine } = await file360.carica('excelEngine'), D = await openPdf(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'p.pdf', { type: 'application/pdf' })), E = excelEngine(D, {}), out = [];
    for (const p of [1, 2, 3]) { const L = await E.layoutOf(p); out.push(E.gridOf(L, { merge: true, content: 'all', types: true, geo: true }).rows.map(r => Array.from(r, c => (c && c.v !== '' ? c.v : null)).filter(v => v != null))); }
    return out;
  }, Buffer.from(await d.save()).toString('base64'));
  const ha = (P, r, m) => ok(R[P].some(q => JSON.stringify(q) === JSON.stringify(r)), `${m}: ${JSON.stringify(R[P])}`);
  ha(0, ['Articolo', 'Codice', 'Prezzo', 'Tubo'], 'intestazione'); ha(0, ['Isolante 23 mm', 7747215718, 33.52, 1050], 'codice o prezzo'); ha(1, [501, '5.05', '12.34', 152949], 'ore e migliaia'); ha(2, ['Provincia C', 134, 2322, 45126], 'numeri nella stessa cella');
  ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in Word: accanto alla pagina c’è il documento Word vero, grande uguale; cambia con le scelte e con la pagina; convertito, il testo è lo stesso', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'word', ['contratto.pdf']); await foglioPronto(page);
  const testo = s => page.evaluate(q => document.querySelector(q).textContent.replace(/[\s\u200b]+/g, ' ').trim(), s), largo = () => page.evaluate(() => ['.xl-left .v-page', '.xl-right .fw-foglio'].map(s => document.querySelector(s).getBoundingClientRect().width));
  ok(/Contratto di fornitura n\. 145\/2026 ?Pagina 1 di 3/.test(await testo('.fw-pagina')), 'testo: ' + (await testo('.fw-pagina')).slice(0, 80));
  await diventa(async () => { const [x, y] = await largo(); return Math.abs(x - y) < 2; }); let l = await largo(); ok(Math.abs(l[0] - l[1]) < 2 && l[0] > 300, 'larghezze: ' + l);
  await page.locator('.xl-left [aria-label="Ingrandisci"]').click(); await diventa(async () => { const [x, y] = await largo(); return x > l[0] * 1.2 && Math.abs(x - y) < 2; }); l = await largo(); ok(Math.abs(l[0] - l[1]) < 2, 'ingrandita: ' + l);
  const prima = await testo('.fw-pagina');
  await page.locator('.side summary, .side .adv-t, .side button', { hasText: 'Altre opzioni' }).first().click(); await page.locator('.side select').first().selectOption('Garamond');
  await page.waitForFunction(() => /Garamond/.test(document.querySelector('.fw-pagina')?.style.fontFamily) && /Garamond/.test(document.querySelector('.xl-right .xl-head').textContent), null, { timeout: 15000 }); ok(await testo('.fw-pagina') === prima, 'cambiando carattere è cambiato il testo');
  await page.locator('.xl-left [aria-label^="Pagina successiva"]').click(); await page.waitForFunction(() => /Pagina 2 di 3/.test(document.querySelector('.fw-pagina')?.textContent), null, { timeout: 15000 });
  const seconda = await testo('.fw-pagina');
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.locator('.res-preview').first().click(); await page.waitForSelector('.pvw .fw-pagina');
  ok(await page.locator('.pvw .fw-pagina').count() === 3 && await testo('.pvw .fw-foglio:nth-of-type(2) .fw-pagina') === seconda, 'il file convertito è diverso da quello visto prima');
  ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in Word: intestazione, piè di pagina, colonne a destra e tabella nel foglio come nel file; il foglio non spinge niente fuori', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'word', []); await page.locator('.tool .dz-input, .stage input[type=file]').first().setInputFiles(require('path').join(__dirname, '..', 'stress', 'corpus', 'impaginato.pdf')); await foglioPronto(page);
  const r = await page.evaluate(() => { const p = document.querySelector('.fw-pagina'), f = p.getBoundingClientRect(), y = e => (e.getBoundingClientRect().top - f.top) / f.height, trova = t => [...p.querySelectorAll('p')].find(e => e.textContent.includes(t)); const t = trova('STUDIO ESEMPIO'), n = t.lastChild.getBoundingClientRect(); return { testa: y(t), piede: y(trova('Documento riservato')), num: t.lastChild.textContent, destra: (n.right - f.left) / f.width, righe: p.querySelectorAll('tr').length, bordi: getComputedStyle(p.querySelector('td')).borderTopStyle, fuori: [...p.querySelectorAll('span,td')].filter(e => e.getBoundingClientRect().right > f.right).length }; });
  ok(r.testa < 0.08 && r.piede > 0.9, 'intestazione e piè: ' + JSON.stringify(r)); ok(r.num === 'Pag. 1 di 2' && r.destra > 0.8, 'numero di pagina: ' + JSON.stringify(r)); ok(r.righe === 7 && r.bordi === 'solid' && !r.fuori, 'tabella: ' + JSON.stringify(r));
});
test('PDF in Word al telefono: pagina e documento con due linguette; una scansione si legge a richiesta, con firma e immagini al loro posto', async b => {
  const { page } = await open(b, 'w320'); await openTool(page, 'word', ['delega-scansione.pdf']); await page.waitForSelector('.xl-ling[aria-selected="true"]');
  const linguetta = page.locator('.xl-ling', { hasText: 'Documento Word' }); await linguetta.tap(); ok(await linguetta.getAttribute('aria-selected') === 'true' && await page.locator('.xl-right').isVisible(), 'linguetta');
  await page.waitForSelector('.wa-avviso .btn'); await page.locator('.wa-avviso .btn').tap({ timeout: 5000 }).catch(() => { }); /* può averla già letta la lettura anticipata */ await foglioPronto(page);
  const r = await page.evaluate(() => { const p = document.querySelector('.fw-pagina'), f = p.getBoundingClientRect(); return { t: p.textContent, img: [...p.querySelectorAll('img')].map(i => [i.naturalWidth > 20, (i.getBoundingClientRect().top - f.top) / f.height]), largo: f.width / innerWidth, w: document.documentElement.scrollWidth }; });
  ok(/Delega per il ritiro di documenti/.test(r.t) && /Marta Ventura/.test(r.t), 'testo: ' + r.t.slice(0, 200)); ok(r.img.length === 2 && r.img.every(x => x[0]) && r.img.some(x => x[1] > 0.55), 'immagini: ' + JSON.stringify(r.img)); ok(r.largo >= 0.9 && r.w === 320, 'larghezza: ' + r.largo + ' ' + r.w);
  ok(!(await page.locator('.scrim').count()) && !page.errs.length, page.errs.join(' | '));
});
// ---------- PDF in PowerPoint: la diapositiva prima di convertire ----------
const diapositivaPronta = page => page.waitForFunction(() => document.querySelector('.xl-right .fp-casella, .xl-right .fw-foglio img') && !document.querySelector('.xl-right [aria-busy]'), null, { timeout: 90000 });
test('PDF in PowerPoint: accanto alla pagina c’è la diapositiva vera; cambia con pagina e scelte; a file pronto si vede la stessa', async b => {
  const { page } = await open(b, 'desk1440'); await openTool(page, 'pdfppt', ['contratto.pdf']); await diapositivaPronta(page);
  const caselle = q => page.evaluate(q => [...document.querySelectorAll(q + ' .fp-casella')].map(e => e.textContent.trim()), q);
  const prima = await caselle('.xl-right'); ok(prima[0] === 'Contratto di fornitura n. 145/2026' && prima.length >= 5, 'caselle: ' + prima.slice(0, 3));
  const posto = await page.evaluate(() => { const f = document.querySelector('.xl-right .fw-foglio').getBoundingClientRect(), p = document.querySelector('.xl-left .v-page').getBoundingClientRect(); return [Math.abs(f.width - p.width), Math.abs(f.height - p.height)]; }); ok(posto.every(x => x < 2), 'pagina e diapositiva non sono grandi uguali: ' + posto);
  await page.locator('.xl-left [aria-label^="Pagina successiva"]').click(); await page.waitForFunction(() => /Pagina 2 di 3/.test(document.querySelector('.xl-right .fw-foglio')?.textContent), null, { timeout: 15000 });
  await page.locator('.tool .seg button', { hasText: 'Pagine identiche' }).click(); ok(await diventa(async () => !(await caselle('.xl-right')).length && /un’immagine/.test(await page.locator('.xl-right .xl-head').innerText())), '«Pagine identiche» mostra ancora le caselle');
  await page.locator('.tool .seg button', { hasText: 'Testo modificabile' }).click(); ok(await diventa(async () => (await caselle('.xl-right')).length > 4), 'tornando a «Testo modificabile» mancano le caselle');
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await page.locator('.res-preview').first().click(); await page.waitForSelector('.pvw .fp-casella');
  ok(await page.locator('.pvw .fw-foglio').count() === 3 && JSON.stringify(await caselle('.pvw .fw-foglio:nth-of-type(1)')) === JSON.stringify(prima), 'il file pronto è diverso da quello visto prima'); ok(!page.errs.length, page.errs.join(' | '));
});
test('PDF in PowerPoint: una pagina con poche parole (la copertina) non si legge con l’OCR e il testo non è doppio; il file si apre appena entrati', async b => {
  const { page } = await open(b, 'desk1440'); const pdf = await page.evaluate(async () => { const L = await file360.librerie('pdflib'), d = await L.PDFDocument.create(), p = d.addPage([842, 595]); p.drawRectangle({ x: 60, y: 60, width: 700, height: 200, color: L.rgb(0.9, 0.8, 1) }); p.drawText('Grazie a tutti', { x: 80, y: 400, size: 40 }); d.addPage([595, 842]); return Array.from(await d.save()); });
  await openTool(page, 'pdfppt', []); await page.locator('.tool .dz-input, .stage input[type=file]').first().setInputFiles({ name: 'copertina.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) }); await diapositivaPronta(page);
  ok(await page.locator('.xl-right .fp-casella').allTextContents().then(t => t.map(x => x.trim()).join() === 'Grazie a tutti'), 'caselle: ' + await page.locator('.xl-right .fp-casella').allTextContents());
  await page.locator('.tool .btn-run').click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .btn', { hasText: 'Scarica' }).first().click()]);
  const { page: nuova } = await open(b, 'desk1440'); await nuova.locator('.wb-input').setInputFiles({ name: 'copertina.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer: require('fs').readFileSync(await dl.path()) });
  await nuova.waitForFunction(() => /Salva come PDF|Non riesco/.test(document.querySelector('#main').innerText), null, { timeout: 30000 }); ok(!/Non riesco/.test(await nuova.locator('#main').innerText()), 'la presentazione non si apre');
});
test('PDF in PowerPoint al telefono (320 px): una scansione si legge a richiesta e la diapositiva riempie la larghezza', async b => {
  const { page } = await open(b, 'w320'); await openTool(page, 'pdfppt', ['delega-scansione.pdf']); await page.waitForSelector('.xl-ling[aria-selected="true"]'); await page.locator('.xl-ling', { hasText: 'Diapositiva' }).tap();
  await page.waitForSelector('.wa-avviso .btn'); ok(!(await page.locator('.fp-casella').count()), 'letta senza chiederlo'); await page.locator('.wa-avviso .btn').tap(); await diapositivaPronta(page);
  const r = await page.evaluate(() => ({ t: document.querySelector('.xl-right .fw-foglio').textContent, largo: document.querySelector('.xl-right .fw-foglio').getBoundingClientRect().width / innerWidth, w: document.documentElement.scrollWidth }));
  ok(/Delega per il ritiro di documenti/.test(r.t) && r.largo >= 0.9 && r.w === 320, JSON.stringify(r)); ok(!page.errs.length, page.errs.join(' | '));
});
// ---------- telefono di traverso ----------
const TRAVERSO = ['modifica', 'word', 'excel', 'pdfppt', 'oscura', 'numeri', 'filigrana', 'annota', 'moduli', 'firme', 'conforme', 'misure'];
const traverso = (W, H) => async b => {
  const { page } = await open(b, 'iphone13'); await page.setViewportSize({ width: W, height: H }); await openTool(page, 'modifica', ['contratto.pdf']); const male = [];
  for (const id of TRAVERSO) {
    await page.evaluate(i => file360.Flow.go(i), id); await page.waitForFunction(i => document.querySelector('.ws-main.vw .v-canvas')?.offsetWidth > 200 && location.hash.includes(i), id, { timeout: 20000 }).catch(() => male.push(id + ': pagina non pronta'));
    await page.waitForSelector('.sl-fantasma', { state: 'detached' }); // la vista di prima, finché il nuovo strumento non è a schermo
    const vede = () => page.evaluate(() => {
      const q = s => [...document.querySelectorAll(s)].find(e => e.offsetWidth)?.getBoundingClientRect(), c = q('.ws-main.vw .v-canvas'), s = q('.ws-main.vw .v-scroll'), f = q('.tool .side-foot');
      const fuori = [...document.querySelectorAll('.docbar button, .v-bar button, .side-foot button, .v-float button, .xl-ling')].filter(e => e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5; }).map(e => e.getAttribute('aria-label') || e.textContent.trim());
      return { alta: (Math.min(c.bottom, s.bottom, f.top) - Math.max(c.top, s.top)) / innerHeight, fuori, scorre: document.documentElement.scrollWidth - innerWidth };
    });
    let r; await diventa(async () => { r = await vede(); return r.alta >= 0.5 && !r.fuori.length; }); if (r.alta < 0.5 || r.fuori.length || r.scorre > 0) male.push(`${id}: ${Math.round(r.alta * 100)}% ${r.fuori.join(', ')} ${r.scorre}`);
    // le opzioni salgono dal basso, a portata di mano
    const opz = page.locator('.tool .sl-opz'); if (!(await opz.isVisible())) { male.push(id + ': manca «Opzioni»'); continue; }
    await opz.tap(); if (!(await diventa(() => page.evaluate(() => document.querySelector('.ws[data-opz-su] .side-scroll')?.getBoundingClientRect().height > 100)))) male.push(id + ': le opzioni non si aprono'); await page.keyboard.press('Escape');
  }
  ok(!male.length, male.join(' | '));
  await page.locator('.db-more').tap(); await page.locator('.pm-a', { hasText: 'Menu di file360' }).tap(); ok(await diventa(() => page.locator('#drawer').isVisible()), 'il menu di file360 non si apre'); ok(!page.errs.length, page.errs.join(' | '));
};
test('telefono di traverso (667×375): la pagina ha almeno metà dell’altezza e ogni comando è nello schermo', traverso(667, 375));
test('telefono di traverso (568×320): la pagina ha almeno metà dell’altezza e ogni comando è nello schermo', traverso(568, 320));
test('telefono di traverso (844×390): la pagina ha almeno metà dell’altezza e ogni comando è nello schermo', traverso(844, 390));
test('telefono in piedi: Misure e Copia conforme mostrano la pagina larga; in Misure il suggerimento non la copre e un tocco sull’ultimo punto finisce il percorso', async b => {
  for (const v of ['iphone13', 'w320']) {
    const { page } = await open(b, v); await openTool(page, 'conforme', ['contratto.pdf']); const larga = () => page.evaluate(() => (document.querySelector('.v-canvas')?.getBoundingClientRect().width || 0) / innerWidth);
    ok(await diventa(async () => await larga() >= 0.9), v + ' conforme: ' + await larga()); await page.evaluate(() => file360.Flow.go('misure')); await page.waitForSelector('.ms-svg'); ok(await diventa(async () => await larga() >= 0.9), v + ' misure: ' + await larga());
    const r = await page.evaluate(() => { const y = s => document.querySelector(s).getBoundingClientRect(); return { copre: y('.ms-hint').bottom > y('.v-scroll').top + 1, righe: new Set([...document.querySelectorAll('.ms-tools .tbtn')].map(e => Math.round(e.getBoundingClientRect().top))).size, tagliati: [...document.querySelectorAll('.ms-tools .tbtn')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth).length }; });
    ok(!r.copre && r.righe === 1 && !r.tagliati, v + ' ' + JSON.stringify(r)); await page.locator('.ms-tools .tbtn', { hasText: 'Percorso' }).tap(); const c = await page.locator('.ms-svg').boundingBox();
    for (const [x, y] of [[60, 60], [160, 60], [160, 160], [160, 160]]) { await page.touchscreen.tap(c.x + x, c.y + y); await page.waitForTimeout(400); }
    ok(await diventa(() => page.evaluate(() => document.querySelectorAll('.ms-m:not(.draft)').length === 1 && document.querySelectorAll('.ms-m circle').length === 3)), v + ': il percorso non è finito'); ok(!page.errs.length, page.errs.join(' | '));
  }
});
// tablet di traverso, da toccare: la pagina ha almeno il 35% dello schermo e comincia entro 240 px, e nessun comando resta fuori
const paginaGrande = async (page, ids, almeno, entro) => {
  const male = [];
  for (const id of ids) {
    await page.evaluate(i => file360.Flow.go(i), id); await page.waitForFunction(i => location.hash === '#' + i && document.querySelectorAll('.tool').length === 1, id); await page.waitForTimeout(300); const misura = () => page.evaluate(() => {
      const q = s => [...document.querySelectorAll(s)].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()), c = q('.tool .ws-main canvas').sort((x, y) => y.width * y.height - x.width * x.height)[0], v = q('.tool .ws-main .v-scroll')[0]; if (!c || !v) return { area: 0, da: 999, fuori: [] };
      const su = Math.max(c.top, v.top), giu = Math.min(c.bottom, v.bottom, innerHeight), lar = Math.min(c.right, v.right) - Math.max(c.left, v.left); const scorre = e => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX + getComputedStyle(x).overflowY)) return true; return false; };
      const fuori = [...document.querySelectorAll('.tool button, .tool select, .tool input')].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !scorre(e)).filter(e => { const r = e.getBoundingClientRect(); return r.width > 1 && (r.right > innerWidth + 1 || r.left < -1 || (innerWidth > 980 && r.bottom > innerHeight + 1)); }).map(e => (e.title || e.innerText || e.className).slice(0, 30));
      return { area: Math.round((giu - su) * lar / innerWidth / innerHeight * 100), da: Math.round(su), fuori }; });
    let m; if (!(await diventa(async () => (m = await misura(), m.area >= almeno && m.da <= entro && !m.fuori.length)))) male.push(id + ' ' + JSON.stringify(m));
  }
  ok(!male.length, male.join(' | '));
};
const tablet = (w, h) => async b => {
  const { page } = await open(b, 'ipad'); await page.setViewportSize({ width: w, height: h }); await openTool(page, 'modifica', ['contratto.pdf']);
  await paginaGrande(page, ['modifica', 'annota', 'moduli', 'oscura', 'numeri', 'filigrana', 'firme', 'conforme', 'misure'], 35, 240); await page.evaluate(() => file360.Flow.go('annota')); const num = page.locator('.tool .v-pageno[role="button"]').filter({ visible: true }); ok(await diventa(async () => await num.count() === 1), 'il numero della pagina non si può toccare'); ok(await num.getAttribute('aria-expanded') === 'false', 'le miniature partono chiuse');
  await num.tap(); ok(await diventa(() => page.locator('.tool .v-thumbs').isVisible()), 'toccando il numero della pagina le miniature non si aprono'); await num.tap(); ok(await diventa(async () => !(await page.locator('.tool .v-thumbs').isVisible())), 'le miniature non si richiudono');
  await page.locator('.db-more').tap(); ok(await diventa(async () => /preferiti/i.test(await page.locator('.pm-list').innerText()) && /Segnala un problema/.test(await page.locator('.pm-list').innerText())), 'in «⋯» mancano i preferiti o la segnalazione'); await page.keyboard.press('Escape');
  await page.locator('.topbar .menu-btn').tap(); ok(await diventa(() => page.locator('#drawer').isVisible()), 'il menu di file360 non si apre'); ok(!page.errs.length, page.errs.join(' | '));
};
test('tablet di traverso (1024×768): la pagina ha almeno il 35% dello schermo in 9 strumenti e ogni comando è a portata', tablet(1024, 768));
test('tablet di traverso (1180×820): la pagina ha almeno il 35% dello schermo in 9 strumenti e ogni comando è a portata', tablet(1180, 820));
// tablet in piedi: la pagina ha almeno il 40% dello schermo; il risultato di Word, Excel e PowerPoint e le scelte sono a un tocco
const inPiedi = (w, h) => async b => {
  const { page } = await open(b, 'ipad'); await page.setViewportSize({ width: w, height: h }); await openTool(page, 'modifica', ['contratto.pdf']);
  await paginaGrande(page, ['oscura', 'numeri', 'filigrana', 'misure', 'word', 'excel', 'pdfppt'], 40, 300); const male = [];
  for (const id of ['word', 'excel', 'pdfppt']) {
    await page.evaluate(i => file360.Flow.go(i), id); await page.waitForFunction(i => location.hash === '#' + i && document.querySelectorAll('.tool').length === 1, id); await diventa(async () => await page.locator('.tool .xl-ling[data-k="foglio"]').count() === 1 && await page.locator('.tool .sl-opz').isVisible(), 8000); await page.locator('.tool .xl-ling[data-k="foglio"]').tap();
    if (!(await diventa(() => page.evaluate(() => { const r = document.querySelector('.tool .xl-right'); return getComputedStyle(r).visibility === 'visible' && r.getBoundingClientRect().width > innerWidth * 0.9; }), 8000))) male.push(id + ': il risultato non prende lo schermo');
    await page.locator('.tool .sl-opz').tap(); if (!(await diventa(() => page.evaluate(() => document.querySelector('.ws[data-opz-su] .side-scroll')?.getBoundingClientRect().height > 100), 8000))) male.push(id + ': le opzioni non si aprono'); await page.keyboard.press('Escape');
  }
  // il numero che si sta mettendo in fondo alla pagina si vede
  await page.evaluate(() => file360.Flow.go('numeri')); if (!(await diventa(() => page.evaluate(() => { const s = document.querySelector('.tool .v-scroll')?.getBoundingClientRect(), c = document.querySelector('.tool .v-page')?.getBoundingClientRect(); return c && c.height > s.height && c.bottom <= s.bottom + 1; }), 8000))) male.push('numeri: il fondo della pagina non è in vista');
  ok(!male.length, male.join(' | ')); ok(!page.errs.length, page.errs.join(' | '));
};
test('tablet in piedi (768×1024): la pagina ha almeno il 40% dello schermo in 7 strumenti, risultato e scelte a un tocco', inPiedi(768, 1024));
test('tablet in piedi (820×1180): la pagina ha almeno il 40% dello schermo in 7 strumenti, risultato e scelte a un tocco', inPiedi(820, 1180));
test('sola tastiera: scelto uno strumento dal menu, un Tab e Invio portano alla prima scelta; il menu e le pagine in piccolo sono una tappa sola', async b => {
  const { page } = await open(b, 'desk1280'); await openTool(page, 'modifica', ['contratto.pdf']); const male = [], fuoco = f => page.evaluate(f);
  for (const id of ['annota', 'oscura', 'numeri', 'comprimi', 'word', 'firme', 'ordina', 'moduli', 'filigrana', 'modifica']) {
    await page.locator(`.sl-voce[data-id="${id}"]`).focus(); await page.keyboard.press('Enter'); await page.waitForFunction(i => location.hash === '#' + i && document.querySelectorAll('.tool').length === 1, id);
    if (!(await diventa(() => fuoco(() => document.activeElement.matches('.tool h1') && !!document.querySelector('.tool .sl-salta')), 15000))) { male.push(id + ': il fuoco non è sul titolo'); continue; }
    let n = 0; while (n < 10 && !(await fuoco(() => document.activeElement.matches('.sl-salta')))) { await page.keyboard.press('Tab'); n++; }
    if (!(await fuoco(() => document.activeElement.matches('.sl-salta') && document.activeElement.getBoundingClientRect().width > 80))) { male.push(id + ': «Vai alle scelte» non si vede'); continue; }
    await page.keyboard.press('Enter'); if (!(await diventa(() => fuoco(() => !!document.activeElement.closest('.tool .side')), 5000))) male.push(`${id}: dopo ${n} Tab e Invio il fuoco non è nelle scelte`);
    const tappe = await fuoco(() => [document.querySelectorAll('.sl-voce[tabindex="0"]').length, document.querySelector('.sl-voce[tabindex="0"]')?.ariaCurrent]); if (tappe[0] !== 1 || tappe[1] !== 'page') male.push(id + ': tappe nel menu ' + tappe);
  }
  ok(!male.length, male.join(' | ')); const voce = () => fuoco(() => document.activeElement.dataset.id);
  await page.locator('.sl-voce[tabindex="0"]').focus(); await page.keyboard.press('ArrowDown'); const dopo = await voce(); await page.keyboard.press('ArrowUp'); ok(await voce() === 'modifica' && dopo && dopo !== 'modifica', 'le frecce nel menu: ' + dopo + ', ' + await voce());
  await page.keyboard.press('End'); const ultima = await voce(); await page.keyboard.press('ArrowDown'); ok(ultima !== await voce() && await voce() === await fuoco(() => document.querySelector('.sl-voce').dataset.id), 'dall’ultima voce non si torna alla prima');
  await page.evaluate(() => file360.Flow.go('numeri')); await page.waitForFunction(() => location.hash === '#numeri' && document.querySelectorAll('.tool .v-th').length === 3); await page.locator('.sl-m-input').fill('filigrana'); await page.keyboard.press('ArrowDown'); ok(await voce() === 'filigrana', 'dalla ricerca alla prima voce: ' + await voce());
  ok(await page.locator('.v-th[tabindex="0"]').count() === 1, 'le pagine in piccolo sono più tappe'); await page.locator('.v-th[tabindex="0"]').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  ok(await diventa(async () => await page.locator('.v-pageno').innerText() === '3 / 3' && await fuoco(() => document.activeElement.matches('.v-th.on[tabindex="0"]'))), 'le frecce non cambiano pagina'); ok(!page.errs.length, page.errs.join(' | '));
});
// accessibilità: ogni sezione con un documento aperto, chiaro e scuro, senza neanche una segnalazione di axe
const accessibile = (v, w, h, k) => async b => {
  const { page } = await open(b, v); await page.setViewportSize({ width: w, height: h }); await page.locator('.wb-input').setInputFiles(fx('contratto.pdf')); await page.waitForSelector('.sl-vedi .v-canvas'); await page.evaluate(() => file360.Flow.go('visore')); await page.addScriptTag({ content: require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8') });
  const tutte = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-tool],[data-id]')].map(e => e.dataset.tool || e.dataset.id))]); ok(tutte.length >= 57, 'sezioni trovate: ' + tutte.length); const male = [];
  const guarda = () => page.evaluate(() => axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(x => x.id + ' ' + x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', '))));
  for (const id of tutte.filter((_, i) => i % 2 === k)) {
    await page.evaluate(i => { if (['ricette', 'attivita', 'progetti', 'compiti'].includes(i)) location.hash = '#' + i; else return file360.Flow.go(i); }, id).catch(() => 0); await page.waitForTimeout(600);
    for (const t of ['light', 'dark']) { await page.evaluate(x => { document.documentElement.dataset.theme = x; }, t); let r; if (!(await diventa(async () => !(r = await guarda()).length, 5000))) male.push(`«${id}» ${t}: ${r.join('; ')}`); }
  }
  ok(!male.length, male.join(' | ').slice(0, 1500));
};
test('accessibilità sul telefono, chiaro e scuro: zero segnalazioni nelle sezioni pari', accessibile('iphone13', 390, 664, 0));
test('accessibilità sul telefono, chiaro e scuro: zero segnalazioni nelle sezioni dispari', accessibile('iphone13', 390, 664, 1));
test('accessibilità sul tablet, chiaro e scuro: zero segnalazioni nelle sezioni pari', accessibile('ipad', 1024, 768, 0));
test('accessibilità sul tablet, chiaro e scuro: zero segnalazioni nelle sezioni dispari', accessibile('ipad', 1024, 768, 1));
(async () => {
  // PARTE=k/n (batteria in parallelo): questa esecuzione fa solo le prove con indice ≡ k (mod n); insieme le n parti le fanno tutte
  const only = process.argv[2], [pk, pn] = (process.env.PARTE || '0/1').split('/').map(Number); const browser = await chromium.launch(); let fail = 0;
  for (const [i, [name, fn]] of T.entries()) { if (only && !name.includes(only) || i % pn !== pk) continue; const t0 = Date.now(); try { await fn(browser); await require('../lib').closeAll(); console.log('  ✓', name, `(${Date.now() - t0} ms)`); } catch (e) { await require('../lib').closeAll(); fail++; console.log('  ✗', name, '\n      ', String(e.message).split('\n')[0]); if (process.env.STACK) console.log(e.stack); } for (const c of browser.contexts()) await c.close(); }
  await browser.close(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
