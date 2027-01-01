// Evidenzia e raccogli (src/raccogli.js e raccogli/): si evidenzia la pagina e accanto si forma il documento, che si scrive come in
// Word mentre cresce. Si controlla il testo raccolto (capoversi interi, tabelle con le celle, figure con la didascalia, due colonne
// in ordine), che ciò che la persona scrive non venga mai toccato, annulla, ripresa del lavoro, file usciti (Word letto pezzo per
// pezzo, PDF, evidenziature vere nell'originale), ricerca, dati, ripasso e schede, citazioni, telefono e tastiera.
// Una prova sola: node test/suite/raccogli.test.js 'parte del nome'
const { diventa, chromium, open, openTool, closeAll, idle } = require('../lib');
const fs = require('fs'), os = require('os'), path = require('path');
const JSZip = require('jszip');
const { PDFDocument, PDFName } = require('pdf-lib');
const ok = (c, m) => { if (!c) throw new Error(m || 'falso'); };
const prove = [], test = (n, f) => prove.push([n, f]);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'file360-raccogli-'));

async function apri(b, files = ['studio.pdf'], vista = 'desk1440', schema = 'light') {
  const { page: p } = await open(b, vista, schema); await openTool(p, 'raccogli', files);
  await p.waitForSelector('.rg-main .rg-strato', { state: 'attached', timeout: 30000 }); await idle(p);
  ok(await diventa(() => p.locator('.rg-blocco').count(), 60000), 'la pagina non è stata letta'); return p;
}
const blocchi = p => p.evaluate(() => [...document.querySelectorAll('.rg-blocco')].map(e => { const r = e.getBoundingClientRect(); return { t: e.getAttribute('aria-label'), x: r.x, y: r.y, w: r.width, h: r.height }; }));
async function trova(p, re) {
  ok(await diventa(async () => (await blocchi(p)).some(x => re.test(x.t)), 15000), `nella pagina non c’è ${re}: ${(await blocchi(p)).map(x => x.t.slice(0, 40)).join(' | ')}`);
  const i = (await blocchi(p)).findIndex(x => re.test(x.t)); await p.locator('.rg-blocco').nth(i).evaluate(e => e.scrollIntoView({ block: 'center' })); return (await blocchi(p))[i];
}
const parti = p => p.locator('.rg-foglio > [data-id]').count();
async function clic(p, re, dx = 40, dy = 8) { const n = await p.evaluate(() => document.querySelectorAll('.rg-foglio [data-id]').length), r = await trova(p, re); await p.mouse.click(r.x + dx, r.y + dy); ok(await diventa(() => p.evaluate(k => document.querySelectorAll('.rg-foglio [data-id]').length > k, n), 8000), `il clic su ${re} non ha raccolto nulla`); return r; }
const foglio = p => p.evaluate(() => [...document.querySelectorAll('.rg-foglio > *')].map(e => { const c = e.cloneNode(true); c.querySelectorAll('.rg-fonte').forEach(f => f.remove()); return { tag: e.tagName, id: e.dataset.id || '', c: e.dataset.c, auto: e.dataset.t || '', t: c.textContent.trim(), f: e.querySelector('.rg-fonte')?.textContent || '' }; }));
const testi = async p => (await foglio(p)).map(x => x.t.replace(/\u00a0/g, ' '));
// la lista delle uscite sta sopra al foglio (computer) o nel pulsante in basso (telefono)
async function scarica(p, voce) {
  await p.locator('.rg-scarica').click(); await p.locator('.rg-menu button', { hasText: voce }).click();
  const b = p.locator('.modal.res .btn.primary, .scrim .btn.primary').first(); await b.waitFor({ timeout: 45000 });
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), b.click()]); const f = path.join(TMP, `${Date.now()}-${d.suggestedFilename()}`); await d.saveAs(f); await p.keyboard.press('Escape');
  await p.locator('.scrim').first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => {}); return { f, nome: d.suggestedFilename() };
}
const pannello = async p => { if (await p.locator('.ws[data-solo]').count()) await p.locator('button', { hasText: 'Mostra pannello' }).first().click(); };
const pulita = p => ok(!p.errs.length, p.errs.join('\n'));

test('capoversi, elenchi, tabelle e figure si raccolgono con un clic, nell’ordine del documento, con titolo e pagina', async b => {
  const p = await apri(b); await clic(p, /Tabella/); await clic(p, /Figura:/, 90, 50); await clic(p, /dei laghi/); await clic(p, /vento sposta/); await clic(p, /sole fornisce/);
  ok(await diventa(async () => (await testi(p)).filter(t => /^\d\. /.test(t)).length === 2, 8000), 'titoli dei capitoli: ' + JSON.stringify(await testi(p)));
  const l = await foglio(p), pos = re => l.findIndex(x => re.test(x.t));
  ok(pos(/^1\. Evaporazione/) < pos(/^L’acqua dei mari/) && pos(/^L’acqua dei mari/) < pos(/^Il sole fornisce/) && pos(/^Il sole/) < pos(/^Il vento/) && pos(/^Il vento/) < pos(/^2\. Dove/) && pos(/^2\. Dove/) < pos(/Riserva/) && pos(/Riserva/) < pos(/Figura 1/), JSON.stringify(l));
  const par = l[pos(/^L’acqua/)]; ok(/evapora quando il sole la riscalda\. Il vapore .* mare Mediterraneo\.$/.test(par.t) && par.f === 'p. 1', JSON.stringify(par));
  ok(l[pos(/^Il sole/)].tag === 'UL', 'la voce di elenco non è un elenco');
  const t = await p.evaluate(() => [...document.querySelectorAll('.rg-foglio table tr')].map(r => [...r.cells].map(c => c.tagName + ':' + c.textContent.trim())));
  ok(t.length === 4 && t.every(r => r.length === 3) && t[0][0] === 'TH:Riserva' && t[3][1] === 'TD:23.400.000', JSON.stringify(t));
  ok(await p.evaluate(() => { const i = document.querySelector('.rg-foglio img'); return i.naturalWidth > 600 && /Figura 1/.test(i.alt); }), 'figura senza immagine o senza descrizione');
  ok(await p.locator('.rg-segno').count() > 6, 'la pagina non è colorata'); pulita(p);
});

test('poche parole trascinando, tagli segnati; ritaglio e pagina intera come immagini', async b => {
  const p = await apri(b); const r = await trova(p, /condensazione è/);
  await p.mouse.move(r.x + 45, r.y + 8); await p.mouse.down(); await p.mouse.move(r.x + r.w * .6, r.y + 8, { steps: 6 }); await p.mouse.up();
  ok(await diventa(async () => (await testi(p)).some(t => /^\[…\] .*passaggio contrario.* \[…\]$/.test(t)), 5000), JSON.stringify(await testi(p)));
  await p.locator('.rg-bt').first().click(); const q = await trova(p, /Figura:/); await p.mouse.move(q.x + 10, q.y + 10); await p.mouse.down(); await p.mouse.move(q.x + 120, q.y + 70, { steps: 5 }); await p.mouse.up();
  ok(await diventa(() => p.locator('.rg-foglio img').count(), 8000) === 1, 'ritaglio'); ok(await p.locator('.rg-bt[aria-pressed=true]').count() === 0, 'il ritaglio resta acceso');
  await p.locator('.rg-bt').nth(1).click(); ok(await diventa(async () => await p.locator('.rg-foglio img').count() === 2, 10000), 'pagina intera'); pulita(p);
});

test('un ritaglio con righe e colonne diventa una tabella e torna immagine; tabelle senza bordi e due colonne', async b => {
  const p = await apri(b, ['estratto-conto.pdf']); await p.locator('.rg-bt').first().click(); const r = await p.locator('.v-page').boundingBox();
  await p.mouse.move(r.x + 20, r.y + 90); await p.mouse.down(); await p.mouse.move(r.x + r.width - 20, r.y + 300, { steps: 6 }); await p.mouse.up();
  await p.locator('.toast button', { hasText: 'Fanne una tabella' }).click(); ok(await diventa(() => p.evaluate(() => [...document.querySelectorAll('.rg-foglio tr')].some(t => /02\/03\/2026/.test(t.cells[0].textContent) && [...t.cells].some(c => c.textContent.trim() === '1.220,00'))), 5000), await p.locator('.rg-foglio').innerText());
  await p.mouse.click(r.x + 100, r.y + 150); await p.locator('.rg-menu button', { hasText: 'Come immagine' }).click(); ok(await diventa(() => p.locator('.rg-foglio img').count(), 5000) === 1 && !(await p.locator('.rg-foglio table').count()), 'non torna immagine'); pulita(p); await closeAll();
  const c = await apri(b, ['due-colonne.pdf']); const t = (await blocchi(c)).map(x => x.t); const n = i => t.findIndex(x => x.startsWith(`Titolo: ${i}. Sezione`));
  ok([1, 2, 3, 4, 5, 6].every(i => n(i) >= 0 && n(i) > (n(i - 1) ?? -1)), t.join('\n')); ok(t.filter(x => /^Capoverso: Questo è il capoverso della sezione (\d)/.test(x)).length >= 7, t.join('\n')); pulita(c);
});

test('il foglio si scrive come in Word mentre cresce: note e correzioni restano, anche dopo altre evidenziature e il cambio di ordine', async b => {
  const p = await apri(b); await clic(p, /dei laghi/); await p.locator('.rg-foglio p[data-id]').click();
  await p.evaluate(() => { const e = document.querySelector('.rg-foglio p[data-id]'), t = document.createTreeWalker(e, 4).nextNode(); getSelection().collapse(t, 0); }); await p.keyboard.type('CORRETTO ');
  await p.evaluate(() => { const s = getSelection(); s.selectAllChildren(document.querySelector('.rg-foglio p[data-id]')); s.collapseToEnd(); }); await p.keyboard.press('Enter'); await p.keyboard.type('Nota mia'); await p.keyboard.press('Control+b'); await p.keyboard.type(' in grassetto');
  await clic(p, /condensazione è/); await p.locator('.rg-penna').nth(1).click(); await clic(p, /vento sposta/);
  let l = await testi(p); const i = l.findIndex(t => /^CORRETTO L’acqua/.test(t)); ok(i > 0 && l[i + 1] === 'Nota mia in grassetto' && /^La condensazione/.test(l[i + 2]), JSON.stringify(l));
  await pannello(p); await p.locator('.rg-scelta select').first().selectOption('colore'); l = await testi(p); ok(l.some((t, k) => /^CORRETTO/.test(t) && l[k + 1] === 'Nota mia in grassetto') && l.includes('Importante'), JSON.stringify(l));
  await p.locator('.rg-scelta select').first().selectOption('testo'); l = await testi(p); ok(l.some((t, k) => /^CORRETTO/.test(t) && l[k + 1] === 'Nota mia in grassetto') && l.includes('1. Evaporazione e condensazione'), JSON.stringify(l));
  // togliere la parte cambiata: prima chiede
  const r = await trova(p, /dei laghi/); await p.mouse.click(r.x + 40, r.y + 8); await p.locator('.rg-menu button', { hasText: 'Togli' }).click(); await p.locator('.modal button', { hasText: 'Tieni il testo' }).click();
  ok(await diventa(async () => (await foglio(p)).some(x => /^CORRETTO/.test(x.t) && !x.id), 5000), 'il testo cambiato è andato perso'); pulita(p);
});

test('annulla e ripeti su tutto; cancellare dal foglio toglie anche il colore dalla pagina; un secondo clic apre colori e «Togli»', async b => {
  const p = await apri(b); await clic(p, /dei laghi/); await clic(p, /condensazione è/); const [u, r] = [p.locator('.rg-storia button').first(), p.locator('.rg-storia button').nth(1)];
  await u.click(); ok(await parti(p) === 1, 'annulla'); await r.click(); ok(await parti(p) === 2, 'ripeti');
  const q = await trova(p, /dei laghi/); await p.mouse.click(q.x + 40, q.y + 8); await p.locator('.rg-menu [aria-label="Definizione"]').click(); ok((await foglio(p)).find(x => /^L’acqua/.test(x.t)).c === '1', 'colore');
  await p.evaluate(() => { const e = document.querySelectorAll('.rg-foglio p[data-id]')[1], g = document.createRange(); g.selectNode(e); getSelection().removeAllRanges(); getSelection().addRange(g); e.parentElement.focus(); }); await p.keyboard.press('Delete');
  ok(await diventa(() => p.evaluate(() => !document.querySelector('.rg-segno[style*="FFE14D"], .rg-segno[style*="ffe14d"]')), 5000), 'la pagina è ancora colorata'); pulita(p);
});

test('Word, PDF e originale evidenziato: stili veri, tabella, immagine, pagine di origine, evidenziature modificabili', async b => {
  const p = await apri(b); await clic(p, /dei laghi/); await p.locator('.rg-penna').nth(1).click(); await clic(p, /sole fornisce/); await clic(p, /Tabella/); await clic(p, /Figura:/, 90, 50); await p.waitForTimeout(300);
  const w = await scarica(p, 'Scarica in Word'); ok(w.nome === 'studio - raccolta.docx', w.nome); const z = await JSZip.loadAsync(fs.readFileSync(w.f)), x = await z.file('word/document.xml').async('string');
  for (const re of [/<w:pStyle w:val="Heading1"\/>/, /<w:pStyle w:val="Heading2"\/>/, /<w:numPr>/, /<w:tbl>/, /<w:drawing>/, /<w:b\/>[^/]*\/?>?.*evapora/, /\(p\. 1\)/, /w:fill="EEF1F6"/]) ok(re.test(x), 'nel Word manca ' + re); ok(Object.keys(z.files).some(f => /^word\/media\/.+\.(png|jpeg)$/.test(f)), 'immagine');
  const f = await scarica(p, 'Scarica in PDF'); const pdf = await PDFDocument.load(fs.readFileSync(f.f)); ok(pdf.getPageCount() === 1 && /raccolta\.pdf$/.test(f.nome), f.nome);
  const o = await scarica(p, 'Originale'); const d = await PDFDocument.load(fs.readFileSync(o.f)), a = d.getPage(0).node.Annots(); const tipi = a.asArray().map(r => String(d.context.lookup(r).get(PDFName.of('Subtype')))).filter(t => t === '/Highlight'); ok(d.getPageCount() === 2 && tipi.length === 4, tipi.join());
  // quelle evidenziature, riaperte, ridanno lo stesso documento: anche la figura
  await closeAll(); const { page: q } = await open(b); await q.evaluate(() => { location.hash = 'raccogli'; }); await q.locator('.tool .dz-input').first().setInputFiles(o.f); await q.locator('.toast button', { hasText: 'Raccoglile' }).click({ timeout: 30000 });
  ok(await diventa(async () => await q.locator('.rg-foglio img').count() === 1 && await q.locator('.rg-foglio table').count() === 1, 10000), await q.locator('.rg-foglio').innerText()); ok(!(await testi(q)).includes('Definizione'), 'il nome del colore è finito nel testo'); pulita(q);
});

test('il documento si può nascondere: un contatore conta, e alla fine c’è tutto; il lavoro si riprende', async b => {
  const p = await apri(b); await p.getByRole('button', { name: 'Nascondi il documento' }).click(); await clic(p, /dei laghi/); await clic(p, /condensazione è/);
  ok(/2 parti raccolte/.test(await p.locator('.rg-pillola').innerText()) && !(await p.locator('.rg-foglio').isVisible()), 'contatore'); await p.locator('.rg-pillola').click(); ok(await p.locator('.rg-foglio').isVisible() && await parti(p) === 2, 'documento');
  await p.waitForTimeout(1200); await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.rg-main', { state: 'detached' }); await openTool(p, 'raccogli', ['studio.pdf']); await p.waitForSelector('.rg-main');
  ok(await diventa(async () => await parti(p) === 2, 10000), 'il lavoro non è tornato'); await p.locator('.toast button', { hasText: 'Ricomincia' }).click(); ok(await diventa(async () => await parti(p) === 0, 5000), 'ricomincia'); pulita(p);
});

test('tutte le frasi con una parola, date e importi proposti: si scelgono e si raccolgono', async b => {
  const p = await apri(b); await p.locator('.rg-bt').nth(2).click(); await p.locator('.rg-cerca input').fill('FALDA'); await p.keyboard.press('Enter'); await p.waitForSelector('.rg-finestra');
  ok(await p.locator('.rg-trovata').count() === 6, 'frasi: ' + await p.locator('.rg-finestra').innerText()); await p.locator('.rg-trovata input').first().uncheck(); await p.locator('.rg-azioni .primary').click();
  ok(await diventa(async () => (await testi(p)).some(t => /^Per falda si intende/.test(t)), 8000) && !(await p.locator('.rg-foglio table').count()), JSON.stringify(await testi(p)));
  for (const [nome, n, re] of [['Date e scadenze', 3, /12\/06\/2023/], ['Importi', 2, /5\.000 euro/], ['Norme', 1, /r\.d\. 1775\/1933/]]) { await p.locator('.rg-dati button', { hasText: nome }).click(); await p.waitForSelector('.rg-finestra'); ok(await p.locator('.rg-trovata').count() === n && re.test(await p.locator('.rg-elenco').innerText()), nome + ': ' + await p.locator('.rg-elenco').innerText()); await p.keyboard.press('Escape'); await p.waitForSelector('.rg-finestra', { state: 'detached' }); } pulita(p);
});

test('ripasso: parole coperte, scelte e voti; domande proprie; schede per Anki pronte da importare', async b => {
  const p = await apri(b); await clic(p, /dei laghi/); await p.locator('.rg-viste button', { hasText: 'Ripassa' }).click(); const bu = p.locator('.rg-buco'); ok(await bu.count() === 2, 'parole coperte: ' + await bu.count());
  ok(await bu.first().evaluate(e => getComputedStyle(e).color === 'rgba(0, 0, 0, 0)'), 'la parola si vede'); await bu.first().click(); ok(await p.locator('.rg-buco.ok').count() === 1, 'non si scopre');
  await p.locator('.rg-scheda button', { hasText: 'La so' }).click(); ok(/Ne sai 1 su 1/.test(await p.locator('.rg-ripasso').innerText()), 'conto');
  await p.locator('.rg-nuova input').first().fill('Cosa muove il ciclo?'); await p.locator('.rg-nuova input').nth(1).fill('Il sole'); await p.keyboard.press('Enter'); ok(await p.locator('.rg-scheda').count() === 2, 'domanda');
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('button', { hasText: 'Schede per Anki' }).click()]); const f = path.join(TMP, 'anki.txt'); await d.saveAs(f); const r = fs.readFileSync(f, 'utf8').split('\n');
  ok(r[0] === '#separator:tab' && r[1] === '#html:true' && r[2] === '#deck column:3' && r[3] === '#tags column:4', r.slice(0, 4).join()); ok(r[4].split('\t').length === 4 && /<b>\[…\]<\/b>/.test(r[4].split('\t')[0]) && /<b>evapora<\/b>/.test(r[4].split('\t')[1]) && /Cosa muove il ciclo\?\tIl sole\t/.test(r[5]), r.join('\n')); pulita(p);
});

test('più file in un documento, ognuno col suo nome; citazioni con autore e anno e bibliografia', async b => {
  const p = await apri(b, ['studio.pdf', 'contratto.pdf']); await clic(p, /dei laghi/); await pannello(p); await p.locator('.rg-doc').nth(1).click(); await clic(p, /IBAN/);
  let l = await foglio(p); ok(l.some(x => x.auto && x.t === 'studio') && l.some(x => x.auto && x.t === 'contratto') && l.some(x => x.f === 'contratto, p. 1'), JSON.stringify(l));
  await p.locator('.rg-doc').first().click(); await p.locator('.rg-cit select').selectOption('autore'); await p.locator('.rg-campi input').first().fill('Marta Esempio'); await p.locator('.rg-campi input').nth(2).fill('2024'); await p.keyboard.press('Tab');
  ok(await diventa(async () => { l = await foglio(p); return l.some(x => x.f === 'Esempio, 2024, p. 1') && l.at(-2).t === 'Bibliografia' && /^Esempio M\., Il ciclo dell’acqua, 2024/.test(l.at(-1).t); }, 5000), JSON.stringify(l));
  await p.locator('.rg-foglio .rg-fonte').last().click(); ok(await diventa(async () => (await p.locator('.xl-left .xl-head b').innerText()) === 'contratto', 5000), 'il clic sulla fonte non torna al suo file'); pulita(p);
});

test('scansioni e foto: le parole si riconoscono e il colore cade sulla riga giusta', async b => {
  const p = await apri(b, ['foto-documento.jpg']); await clic(p, /Verbale di assemblea/); const s = await p.locator('.rg-segno').first().boundingBox(), v = await p.locator('.v-page').boundingBox();
  ok((await testi(p)).some(t => /^Verbale di assemblea ordinaria$/.test(t)), JSON.stringify(await testi(p))); ok(s.height < v.height * .05 && s.width > v.width * .3 && s.y > v.y && s.y < v.y + v.height * .25, JSON.stringify([s, v])); pulita(p);
});

test('tastiera e lettore di schermo: ogni parte della pagina è un pulsante, Invio la raccoglie, Esc chiude', async b => {
  const p = await apri(b); await p.locator('.rg-blocco').nth(3).focus(); await p.keyboard.press('Enter'); ok(await diventa(async () => await parti(p) === 1, 5000), 'Invio'); await p.keyboard.press('Enter'); await p.waitForSelector('.rg-menu'); await p.keyboard.press('Escape'); ok(await diventa(async () => !(await p.locator('.rg-menu').count()), 3000), 'Esc');
  ok(await p.evaluate(() => { const f = document.querySelector('.rg-foglio'); return f.getAttribute('role') === 'textbox' && f.getAttribute('aria-label') && [...document.querySelectorAll('.rg-main button')].every(b => b.textContent.trim() || b.getAttribute('aria-label')); }), 'nomi mancanti'); pulita(p);
});

test('telefono: un tocco raccoglie, tenendo premuto si scelgono le parole, due linguette e un pulsante solo in basso', async b => {
  for (const v of ['iphone13', 'w320']) {
    const p = await apri(b, ['studio.pdf'], v); let r = await trova(p, /dei laghi/); await p.touchscreen.tap(r.x + 40, r.y + 10); ok(await diventa(async () => await parti(p) === 1, 5000), v + ': tocco');
    r = await trova(p, /condensazione è/); const c = await p.context().newCDPSession(p), t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await t('touchStart', r.x + 30, r.y + 6); await p.waitForTimeout(800); await t('touchMove', r.x + 90, r.y + 7); await p.waitForTimeout(60); await t('touchMove', r.x + 140, r.y + 7); await p.waitForTimeout(60); await t('touchEnd'); ok(await diventa(async () => await parti(p) === 2, 5000), v + ': tenuta');
    ok((await testi(p)).some(x => /passaggio contrario/.test(x) && !/visibili/.test(x)), 'le parole scelte: ' + JSON.stringify(await testi(p))); await p.locator('.xl-ling').nth(1).tap(); ok(await p.locator('.rg-foglio').isVisible(), 'linguetta');
    await p.locator('.rg-tutte-uscite').tap(); const m = await p.locator('.rg-menu').boundingBox(), W = await p.evaluate(() => innerWidth); ok(m.x >= 0 && m.x + m.width <= W && await p.locator('.rg-menu button').count() === 5, JSON.stringify(m)); await p.goBack().catch(() => {}); ok(await diventa(async () => !(await p.locator('.rg-menu').count()) && await p.locator('.rg-main').count() === 1, 5000), '«Indietro» non chiude solo il menu');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la pagina scorre di lato'); pulita(p); await closeAll();
  }
});

(async () => {
  const b = await chromium.launch(), solo = process.argv[2]; let fallito = 0;
  for (const [n, f] of prove.filter(([n]) => !solo || n.includes(solo))) {
    const t = Date.now();
    try { await f(b); console.log(`  ✓ ${n} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${n}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); }
    await closeAll();
  }
  await b.close(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fallito ? `${fallito} fallite` : 'tutti verdi'); process.exit(fallito ? 1 : 0);
})();
