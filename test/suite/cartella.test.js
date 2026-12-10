// Cartella ZIP: la finestra leggera che si apre con «Apri con file360» su un .zip (/cartella/ del sito).
// Si sfoglia l'archivio come una cartella (colonne, ordinamento naturale, ricerca nelle sottocartelle, archivi dentro
// archivi, anteprima) e si estrae: «Estrai qui» (la seconda volta senza chiedere la cartella), «Estrai in “Nome”»
// (cartella nuova, poi «Nome (2)»), «Estrai…» con tipi, dimensioni, cartelle appiattite e file già presenti.
// La scelta della cartella è sostituita dalla memoria privata del browser (OPFS), dove si controllano i file scritti
// byte per byte. Gli archivi di prova sono creati qui (dati sintetici).
const path = require('path'), fs = require('fs'), os = require('os');
const { spawn, execFileSync } = require('child_process');
const { chromium, devices } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
const PORTA = 9030 + Math.floor(Math.random() * 40), BASE = `http://127.0.0.1:${PORTA}`;

// archivi di prova (python zipfile; 7z per quello con password AES)
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cz-'));
execFileSync('python3', ['-I', '-c', `
import zipfile, io, sys, random
d = sys.argv[1]; random.seed(7)
b = io.BytesIO()
with zipfile.ZipFile(b, 'w') as z: z.writestr('dentro/nota.txt', 'ciao dal file annidato\\n')
with zipfile.ZipFile(d + '/prova.zip', 'w', zipfile.ZIP_DEFLATED) as z:
  z.writestr('Documenti/', '')
  z.writestr('Documenti/relazione.txt', 'Relazione di prova\\n' * 200)
  z.writestr('Documenti/Vuota/', '')
  z.writestr('Foto/grande.bin', bytes(random.getrandbits(8) for _ in range(1_500_000)))
  z.writestr('Foto/piccola.bin', bytes(random.getrandbits(8) for _ in range(20_000)))
  z.writestr('leggimi.txt', 'Leggimi di prova')
  z.writestr('__MACOSX/._leggimi.txt', 'x')
  z.writestr('.DS_Store', 'x')
  z.writestr('interno.zip', b.getvalue())
  for i in range(1, 13): z.writestr(f'Serie/file {i}.txt', f'n {i}')
`, DIR]);
fs.writeFileSync(path.join(DIR, 'segreto.txt'), 'contenuto riservato di prova');
// archivio misto (file sintetici di prova): PDF, foto, una fattura elettronica dal nome e una riconoscibile solo dal contenuto
{ const FX = path.join(__dirname, '..', 'fixtures'); execFileSync('python3', ['-I', '-c', `
import zipfile, sys
d, fx = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(d + '/misto.zip', 'w', zipfile.ZIP_DEFLATED) as z:
  for n in ['contratto.pdf', 'referto-1.pdf', 'referto-2.pdf']: z.write(fx + '/' + n, 'Documenti/' + n)
  z.write(fx + '/foto-documento.jpg', 'Foto/uno.jpg'); z.write(fx + '/foto-documento.jpg', 'Foto/due.jpg')
  x = open(fx + '/IT01234567890_FPR01.xml', 'rb').read()
  z.writestr('Fatture/IT01234567890_FPR01.xml', x); z.writestr('Fatture/fattura-marzo.xml', x.replace(b'<Numero>', b'<Numero>B', 1))
  z.writestr('Fatture/impostazioni.xml', '<?xml version="1.0"?><config><v>1</v></config>')
`, DIR, FX]); }
execFileSync('7z', ['a', '-tzip', '-pSegreta123', '-mem=AES256', path.join(DIR, 'protetto.zip'), path.join(DIR, 'segreto.txt')], { stdio: 'ignore' });

(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n')[0]}`); } };
  const errori = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'it-IT', timezoneId: 'Europe/Rome' });
  // gli archivi arrivano alla pagina da un indirizzo finto (solo in questa prova)
  await ctx.route('**/__prova/*', r => r.fulfill({ body: fs.readFileSync(path.join(DIR, path.basename(new URL(r.request().url()).pathname))), contentType: 'application/zip' }));
  // la scelta della cartella: una cartella nella memoria privata del browser; si contano le volte in cui si chiede
  await ctx.addInitScript(() => {
    window.__scelte = []; window.__f360SoloMemoria = true;
    window.showDirectoryPicker = async o => { window.__scelte.push(o?.id || ''); const r = await navigator.storage.getDirectory(); return r.getDirectoryHandle(o?.id === 'f360-cartella-scelta' ? 'scelta' : 'dest', { create: true }); };
  });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errori.push(m.text()); });
  page.on('pageerror', e => errori.push(e.message)); page.on('crash', () => errori.push('pagina bloccata (crash)'));

  // aiuti nella pagina: mettere lo ZIP nella cartella «dest» (come fosse sul computer) e aprirlo; leggere la cartella
  const apriDaCartella = nome => page.evaluate(async nome => {
    const r = await navigator.storage.getDirectory(), d = await r.getDirectoryHandle('dest', { create: true });
    const fh = await d.getFileHandle(nome, { create: true }), w = await fh.createWritable();
    await w.write(await (await fetch('/__prova/' + nome)).blob()); await w.close();
    await file360.Cartella.apri(fh);
  }, nome);
  const elenca = cart => page.evaluate(async cart => {
    const r = await navigator.storage.getDirectory(); let d; try { d = await r.getDirectoryHandle(cart); } catch { return null; }
    const out = {};
    const giu = async (d, p) => { for await (const [n, h] of d.entries()) { const q = p ? p + '/' + n : n; if (h.kind === 'directory') { out[q + '/'] = 0; await giu(h, q); } else out[q] = (await h.getFile()).size; } };
    await giu(d, ''); return out;
  }, cart);
  const testo = (cart, p) => page.evaluate(async ([cart, p]) => { let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(cart); const s = p.split('/'); for (const x of s.slice(0, -1)) d = await d.getDirectoryHandle(x); return (await (await d.getFileHandle(s.at(-1))).getFile()).text(); }, [cart, p]);
  const svuota = () => page.evaluate(async () => { const r = await navigator.storage.getDirectory(); for await (const [n] of r.entries()) await r.removeEntry(n, { recursive: true }); window.__scelte = []; });
  const nomi = () => page.$$eval('.cz-lista .cz-riga .cz-n', r => r.map(x => x.textContent));
  const fine = async () => { await page.waitForFunction(() => !file360.Cartella._stato().lavoro && document.querySelector('#cz-avvisi .cz-esito'), null, { timeout: 15000 }); const t = await page.locator('#cz-avvisi .cz-esito').last().innerText(); await page.evaluate(() => document.querySelectorAll('#cz-avvisi > *').forEach(e => e.remove())); return t; };

  await page.goto(BASE + '/cartella/');
  await page.waitForSelector('.cz-vuoto');

  await prova('finestra vuota: invito ad aprire un archivio, pagina leggera (non carica file360)', async () => {
    ok(/Apri un archivio ZIP/.test(await page.locator('.cz-vuoto').innerText()), 'manca l’invito');
    const script = await page.$$eval('script[src]', s => s.map(x => x.getAttribute('src')));
    ok(!script.some(s => /\/assets\/app\.|file360\./.test(s)) && script.length <= 2, 'carica anche file360: ' + script.join(', '));
  });
  await svuota();
  await apriDaCartella('prova.zip');
  await page.waitForSelector('.cz-lista .cz-riga');

  await prova('apertura: cartelle prima, file di sistema nascosti, conteggi senza file di sistema', async () => {
    const n = await nomi();
    ok(JSON.stringify(n) === JSON.stringify(['Documenti', 'Foto', 'Serie', 'interno.zip', 'leggimi.txt']), 'elenco: ' + n.join(', '));
    const meta = await page.locator('.cz-meta').innerText();
    ok(/^17 file · /.test(meta), 'intestazione: ' + meta);
    const doc = await page.locator('.cz-riga', { hasText: 'Documenti' }).locator('.c-size').innerText();
    ok(doc === '1 file', 'Documenti: ' + doc);
    ok(!(await page.locator('#cz').innerText()).includes('null'), 'testo «null» nella pagina');
  });
  await prova('ordinamento per dimensione e per nome (numeri in ordine naturale)', async () => {
    await page.click('.cz-col.c-size');
    let n = await nomi(); ok(n.indexOf('leggimi.txt') < n.indexOf('interno.zip'), 'dimensione crescente: ' + n.join(', '));
    await page.click('.cz-col.c-size');
    n = await nomi(); ok(n[0] === 'Foto', 'dimensione decrescente: ' + n.join(', '));
    await page.click('.cz-col.c-nome');
    await page.locator('.cz-riga', { hasText: 'Serie' }).dblclick();
    n = await nomi();
    ok(n.length === 12 && n[1] === 'file 2.txt' && n[11] === 'file 12.txt', 'ordine naturale: ' + n.join(', '));
  });
  await prova('navigazione: indietro (Backspace), avanti e indietro (Alt+frecce), briciole', async () => {
    await page.locator('.cz-lista').focus();
    await page.keyboard.press('Backspace'); await page.waitForFunction(() => document.querySelectorAll('.cz-lista .cz-riga').length === 5);
    await page.keyboard.press('Alt+ArrowLeft'); await page.waitForFunction(() => document.querySelectorAll('.cz-lista .cz-riga').length === 12);
    ok((await page.locator('.cz-briciole').innerText()).includes('Serie'), 'briciole senza «Serie»');
    await page.click('.cz-bc >> nth=0'); await page.waitForFunction(() => document.querySelectorAll('.cz-lista .cz-riga').length === 5);
  });
  await prova('ricerca in tutte le sottocartelle, con il percorso', async () => {
    await page.fill('.cz-cerca', 'file 1');
    const n = await nomi();
    ok(n.length === 4 && n.includes('file 10.txt'), 'trovati: ' + n.join(', '));
    ok((await page.locator('.cz-riga .cz-dove').first().innerText()) === 'Serie', 'percorso non mostrato');
    await page.fill('.cz-cerca', '');
  });
  await prova('archivio dentro l’archivio: si apre nella stessa finestra', async () => {
    await page.locator('.cz-riga', { hasText: 'interno.zip' }).dblclick();
    await page.waitForFunction(() => [...document.querySelectorAll('.cz-lista .cz-n')].some(x => x.textContent === 'dentro'));
    const bc = await page.locator('.cz-briciole').innerText();
    ok(bc.includes('prova.zip') && bc.includes('interno.zip'), 'briciole: ' + bc);
    await page.click('.cz-bc >> nth=0');
    await page.waitForFunction(() => document.querySelectorAll('.cz-lista .cz-riga').length === 5);
  });
  await prova('anteprima con la barra spaziatrice', async () => {
    await page.locator('.cz-riga', { hasText: 'leggimi.txt' }).click();
    await page.keyboard.press(' ');
    await page.waitForSelector('.cz-lato .cz-pre');
    ok((await page.locator('.cz-lato .cz-pre').innerText()).includes('Leggimi di prova'), 'anteprima del testo sbagliata');
    await page.keyboard.press(' ');
    await page.waitForSelector('.cz-lato', { state: 'detached' });
  });
  await prova('«Estrai qui»: tutto accanto allo ZIP, cartelle vuote comprese, niente file di sistema; la seconda volta senza chiedere', async () => {
    await page.evaluate(() => { file360.Cartella._stato().sel.clear(); });
    await page.click('.cz-qui');
    const t = await fine();
    ok(/17 file estratti in «dest»/.test(t), 'esito: ' + t);
    const L = await elenca('dest');
    ok(L['Documenti/Vuota/'] === 0, 'cartella vuota non ricreata');
    ok(L['Foto/grande.bin'] === 1500000 && L['Serie/file 12.txt'] === 4, 'file mancanti o di peso sbagliato');
    ok(!Object.keys(L).some(k => /MACOSX|DS_Store/.test(k)), 'estratti file di sistema');
    ok(await testo('dest', 'Documenti/relazione.txt') === 'Relazione di prova\n'.repeat(200), 'contenuto diverso');
    ok((await page.evaluate(() => window.__scelte)).length === 1, 'cartella chiesta ' + (await page.evaluate(() => window.__scelte)).length + ' volte');
    await page.click('.cz-qui');
    const t2 = await fine();
    ok(/17 file estratti/.test(t2), 'secondo esito: ' + t2);
    ok((await page.evaluate(() => window.__scelte)).length === 1, 'la seconda volta ha chiesto di nuovo la cartella');
    const L2 = await elenca('dest');
    ok(L2['leggimi (2).txt'] === 16 && L2['leggimi.txt'] === 16, 'i file già presenti non sono tenuti tutti e due');
  });
  await prova('«Estrai in “prova”»: cartella nuova accanto allo ZIP; la seconda volta «prova (2)»', async () => {
    await svuota(); await page.evaluate(() => file360.Cartella._Ricordo.svuota());
    await apriDaCartella('prova.zip'); await page.waitForSelector('.cz-lista .cz-riga');
    await page.click('.cz-incart'); let t = await fine();
    ok(/in «prova»/.test(t), 'esito: ' + t);
    await page.click('.cz-incart'); t = await fine();
    ok(/in «prova \(2\)»/.test(t), 'esito 2: ' + t);
    const L = await elenca('dest');
    ok(L['prova/Serie/file 3.txt'] === 3 && L['prova (2)/leggimi.txt'] === 16 && L['prova.zip'] > 0, 'struttura: ' + Object.keys(L).slice(0, 8).join(', '));
  });
  await prova('«Estrai…»: solo i testi, tutti in una cartella, in un’altra cartella', async () => {
    await page.click('.cz-pers'); await page.waitForSelector('.cz-dlg');
    ok(/17 file/.test(await page.locator('.cz-dlg').innerText()), 'conteggio nel pannello con i file di sistema');
    await page.locator('.cz-dlg .chip', { hasText: 'Testo e dati' }).click();
    await page.locator('.cz-dlg label', { hasText: 'In un’altra cartella' }).click();
    await page.locator('.cz-dlg label', { hasText: 'Tutti i file in una cartella sola' }).click();
    const r = await page.locator('.cz-riass').innerText();
    ok(/14 file/.test(r) && /senza sottocartelle/.test(r), 'riassunto: ' + r);
    await page.click('.cz-dlg .btn.primary'); const t = await fine();
    ok(/14 file estratti in «scelta»/.test(t), 'esito: ' + t);
    const L = await elenca('scelta');
    ok(Object.keys(L).length === 14 && !Object.keys(L).some(k => k.includes('/')), 'non piatta: ' + Object.keys(L).join(', '));
  });
  await prova('«Estrai…» per dimensione (sopra 1 MB) e «Salta» i file già presenti', async () => {
    await page.click('.cz-pers'); await page.waitForSelector('.cz-dlg');
    await page.locator('.cz-dlg .cz-mb').first().fill('1');
    ok(/1 file/.test(await page.locator('.cz-riass').innerText()), 'filtro per dimensione: ' + await page.locator('.cz-riass').innerText());
    await page.locator('.cz-dlg label', { hasText: 'In un’altra cartella' }).click();
    await page.locator('.cz-dlg label', { hasText: 'Salta' }).click();
    await page.click('.cz-dlg .btn.primary'); let t = await fine();
    ok(/1 file estratto/.test(t), 'esito: ' + t);
    await page.click('.cz-pers'); await page.waitForSelector('.cz-dlg');
    await page.locator('.cz-dlg .chip', { hasText: 'Testo e dati' }).click();
    await page.locator('.cz-dlg label', { hasText: 'In un’altra cartella' }).click();
    await page.locator('.cz-dlg label', { hasText: 'Tutti i file in una cartella sola' }).click();
    await page.locator('.cz-dlg label', { hasText: 'Salta' }).click();
    await page.click('.cz-dlg .btn.primary'); t = await fine();
    ok(/0 file estratti/.test(t) && /14 già presenti saltati/.test(t), 'esito salta: ' + t);
  });
  await prova('archivio con password AES: barra della password, password sbagliata, poi estrazione giusta', async () => {
    await apriDaCartella('protetto.zip'); await page.waitForSelector('.cz-pw');
    await page.fill('.cz-pw input', 'sbagliata'); await page.press('.cz-pw input', 'Enter');
    await page.waitForSelector('.cz-pw-no');
    await page.fill('.cz-pw input', 'Segreta123'); await page.press('.cz-pw input', 'Enter');
    await page.waitForSelector('.cz-pw', { state: 'detached' });
    await page.click('.cz-incart'); const t = await fine();
    ok(/1 file estratto in «protetto»/.test(t), 'esito: ' + t);
    ok(await testo('dest', 'protetto/segreto.txt') === 'contenuto riservato di prova', 'contenuto decifrato sbagliato');
  });
  // dal tasto destro di Windows: lo ZIP e il file-segnale con l'azione arrivano insieme
  // (il file-segnale si chiama «qui.f360.zip»; «qui.f360op» è quello della prima versione dello script, ancora accettato)
  const dalTastoDestro = (azione, est = '.f360.zip') => page.evaluate(async ([azione, est]) => {
    const r = await navigator.storage.getDirectory(), d = await r.getDirectoryHandle('dest', { create: true }), sg = await r.getDirectoryHandle('segnali', { create: true });
    const z = await d.getFileHandle('prova.zip', { create: true }); if (!(await z.getFile()).size) { const w = await z.createWritable(); await w.write(await (await fetch('/__prova/prova.zip')).blob()); await w.close(); }
    const f = await sg.getFileHandle(azione + est, { create: true }), w = await f.createWritable(); await w.write(JSON.stringify({ azione })); await w.close();
    window.__scelte = []; await file360.Cartella._arrivo([z, f]);
  }, [azione, est]);
  await prova('tasto destro › «Estrai qui» con la cartella già ricordata: estrae subito, senza chiedere', async () => {
    await dalTastoDestro('qui');
    const t = await fine();
    ok(/17 file estratti in «dest»/.test(t), 'esito: ' + t);
    ok((await page.evaluate(() => window.__scelte)).length === 0, 'ha chiesto la cartella');
  });
  await prova('tasto destro › «Estrai in una cartella» la prima volta: un pulsante chiaro, poi la cartella nuova', async () => {
    await page.evaluate(() => file360.Cartella._Ricordo.svuota());
    await dalTastoDestro('cartella', '.f360op');
    await page.waitForSelector('#cz-proponi');
    const b = await page.locator('#cz-proponi').innerText();
    ok(/Estrai in una cartella: 17 file/.test(b) && /«prova»/.test(b), 'barra: ' + b);
    ok(await page.evaluate(() => document.activeElement?.matches('#cz-proponi .btn.primary')), 'il pulsante non ha il fuoco');
    await page.click('#cz-proponi .btn.primary');
    const t = await fine();
    ok(/17 file estratti in «prova( \(\d+\))?»/.test(t), 'esito: ' + t);
    ok(!(await page.locator('#cz-proponi').count()), 'la barra resta');
  });
  await prova('tasto destro › «Estrai con le tue scelte» apre il pannello; «Visualizza» mostra solo il contenuto', async () => {
    await dalTastoDestro('scegli');
    await page.waitForSelector('.cz-dlg'); await page.keyboard.press('Escape');
    await page.waitForSelector('.cz-dlg', { state: 'detached' });
    await dalTastoDestro('vedi');
    await page.waitForSelector('.cz-lista .cz-riga');
    ok(!(await page.locator('.cz-dlg, #cz-proponi').count()) && !(await page.evaluate(() => file360.Cartella._stato().lavoro)), 'ha fatto qualcosa oltre a mostrare');
    ok((await page.evaluate(() => window.__scelte)).length === 0, 'ha chiesto una cartella');
  });
  await prova('tasto destro con il manifest di prima: lo ZIP e il segnale arrivano alla pagina principale, che li passa alla finestra ZIP', async () => {
    // Chrome può avere ancora in memoria il manifest della versione precedente (gli ZIP aperti da «/?apri»): la pagina
    // principale non deve mostrare la home né il visore, ma la finestra ZIP con l'azione scelta
    const p2 = await ctx.newPage(); const err2 = []; p2.on('pageerror', e => err2.push(e.message));
    await p2.addInitScript(() => { try { localStorage.setItem('f360-onboard', '1'); } catch { } Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer(fn) { window.__lq = fn; } } }); });
    await p2.goto(BASE + '/?apri'); await p2.waitForFunction(() => typeof window.__lq === 'function', null, { timeout: 30000 });
    await p2.evaluate(async () => {
      const r = await navigator.storage.getDirectory(), d = await r.getDirectoryHandle('dest', { create: true }), sg = await r.getDirectoryHandle('segnali', { create: true });
      const z = await d.getFileHandle('prova.zip'), f = await sg.getFileHandle('cartella.f360.zip', { create: true }), w = await f.createWritable(); await w.write('{"azione":"cartella"}'); await w.close();
      window.__lq({ files: [z, f] });
    });
    await p2.waitForURL(u => u.pathname === '/cartella/', { timeout: 20000 });
    await p2.waitForSelector('#cz-proponi', { timeout: 20000 });
    const b = await p2.locator('#cz-proponi').innerText();
    ok(/Estrai in una cartella: 17 file/.test(b), 'barra: ' + b);
    ok(!/consegna=/.test(p2.url()), 'l’indirizzo tiene la consegna: ' + p2.url());
    ok(!err2.length, 'errori: ' + err2.join(' | '));
    await p2.close();
  });
  await prova('aperta per un file che il browser non consegna: dopo pochi istanti la home con la spiegazione (non in silenzio)', async () => {
    const p3 = await ctx.newPage(); const err3 = []; p3.on('pageerror', e => err3.push(e.message));
    await p3.addInitScript(() => { try { localStorage.setItem('f360-onboard', '1'); } catch { } Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer() { } } }); });
    await p3.goto(BASE + '/?apri');
    const t = await p3.waitForSelector('.toast', { timeout: 20000 }).then(e => e.innerText());
    ok(/non gliel’ha consegnato/.test(t) && /Apri con › file360/.test(t), 'avviso: ' + t);
    ok(!/apri/.test(new URL(p3.url()).search), 'l’indirizzo resta con ?apri: ' + p3.url());
    ok(!err3.length, 'errori: ' + err3.join(' | '));
    await p3.close();
  });
  await prova('«Apri» su un file: lo passa a file360, che lo mostra nel visore (e non lo lascia nel browser)', async () => {
    await apriDaCartella('prova.zip'); await page.waitForSelector('.cz-lista .cz-riga');
    const [nuova] = await Promise.all([ctx.waitForEvent('page'), page.locator('.cz-riga', { hasText: 'leggimi.txt' }).dblclick()]);
    nuova.on('pageerror', e => errori.push('file360: ' + e.message));
    await nuova.waitForFunction(() => /leggimi\.txt/.test(document.querySelector('#main')?.innerText || ''), null, { timeout: 20000 });
    ok(!/consegna=/.test(nuova.url()), 'l’indirizzo conserva la consegna: ' + nuova.url());
    const resto = await nuova.evaluate(() => new Promise(ok => { const r = indexedDB.open('file360-consegne', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').count(); q.onsuccess = () => ok(q.result); }; }));
    ok(resto === 0, 'la consegna resta nel browser');
    await nuova.close();
  });
  await prova('archivio misto: propone «Apri le fatture» (anche quella riconosciuta dal contenuto), «Vedi tutti» e «Unisci»; «Vedi tutti» apre le anteprime da scorrere', async () => {
    await apriDaCartella('misto.zip'); await page.waitForSelector('#cz-idee');
    await page.waitForFunction(() => /2 fatture elettroniche/.test(document.querySelector('#cz-idee')?.innerText || ''), null, { timeout: 10000 });
    const t = await page.locator('#cz-idee').innerText();
    ok(/3 PDF e 2 foto/.test(t) && /Vedi tutti/.test(t) && /Unisci i 3 PDF/.test(t) && /Apri le fatture/.test(t), 'proposte: ' + t.replace(/\s+/g, ' '));
    // le fatture vanno allo strumento giusto, solo loro
    let [nuova] = await Promise.all([ctx.waitForEvent('page'), page.locator('#cz-idee .btn', { hasText: 'Apri le fatture' }).click()]);
    nuova.on('pageerror', e => errori.push('file360: ' + e.message));
    await nuova.waitForFunction(() => location.pathname.includes('fattur') || location.hash.includes('fatture'), null, { timeout: 20000 });
    await nuova.waitForFunction(() => /\b2 di 2\b|2 fatture/.test(document.querySelector('#main')?.innerText || ''), null, { timeout: 30000 }).catch(async () => { throw new Error('Fatture non ha ricevuto i 2 file: ' + nuova.url() + ' ' + (await nuova.locator('#main').innerText()).slice(0, 300).replace(/\s+/g, ' ')); });
    await nuova.close();
    // «Vedi tutti»: il visore con le anteprime di tutti i PDF e le foto, disegnate mentre si scorre
    [nuova] = await Promise.all([ctx.waitForEvent('page'), page.locator('#cz-idee .btn', { hasText: 'Vedi tutti' }).click()]);
    nuova.on('pageerror', e => errori.push('file360: ' + e.message));
    await nuova.waitForSelector('.av-gal .av-gc', { timeout: 20000 });
    ok(await nuova.locator('.av-gal .av-gc').count() === 5, 'anteprime: ' + await nuova.locator('.av-gal .av-gc').count());
    await nuova.waitForFunction(() => document.querySelectorAll('.av-gt canvas').length === 3 && document.querySelectorAll('.av-gt img').length === 2, null, { timeout: 30000 }).catch(async () => { throw new Error('anteprime disegnate: ' + await nuova.evaluate(() => document.querySelectorAll('.av-gt canvas').length + ' pdf, ' + document.querySelectorAll('.av-gt img').length + ' foto · ' + JSON.stringify(file360.Apri._stato().items.map(x => [x.nome, x.stato, x.tipo])))); });
    ok(/5 file aperti/.test(await nuova.locator('.av-bar h1').innerText()), 'titolo: ' + await nuova.locator('.av-bar h1').innerText());
    ok(await nuova.locator('.av-tab-tutti.on').count() === 1, 'la scheda «Tutti» non è quella attiva');
    // un clic su un’anteprima apre il file; la scheda «Tutti» riporta alla galleria
    await nuova.locator('.av-gc', { hasText: 'referto-1.pdf' }).click();
    await nuova.waitForSelector('.av-pg .av-cv', { timeout: 20000 });
    ok(await nuova.locator('.av-bar h1').innerText() === 'referto-1.pdf', 'non ha aperto il file scelto');
    await nuova.locator('.av-tab-tutti .av-tb').click(); await nuova.waitForSelector('.av-gal');
    await nuova.close();
  });
  await prova('telefono: niente scorrimento orizzontale, azioni raggiungibili', async () => {
    const m = await b.newContext({ ...devices['iPhone 13'], locale: 'it-IT' });
    await m.route('**/__prova/*', r => r.fulfill({ body: fs.readFileSync(path.join(DIR, 'prova.zip')), contentType: 'application/zip' }));
    const p = await m.newPage(); p.on('pageerror', e => errori.push('telefono: ' + e.message));
    await p.goto(BASE + '/cartella/'); await p.waitForSelector('.cz-vuoto');
    await p.evaluate(async () => file360.Cartella.apri(new File([await (await fetch('/__prova/prova.zip')).blob()], 'prova.zip')));
    await p.waitForSelector('.cz-lista .cz-riga');
    const largo = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(largo <= 0, 'scorrimento orizzontale di ' + largo + ' px');
    ok(await p.locator('.cz-pers').isVisible(), '«Salva i file…» non visibile');
    await m.close();
  });
  await prova('nessun errore nella console', async () => { ok(!errori.length, errori.join(' | ')); });

  await b.close(); srv.kill(); fs.rmSync(DIR, { recursive: true, force: true });
  if (fallito) { console.log(`cartella: ${fallito} prove fallite`); process.exit(1); }
  console.log('cartella: tutte le prove superate');
})().catch(e => { console.error(e); process.exit(1); });
