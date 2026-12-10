// Segnalazioni e idee: chi usa il sito scrive e allega file (anche grandi, a pezzi); sul servizio arrivano solo dati
// cifrati; chi sviluppa li legge, scarica gli allegati identici e li cancella. Gira con la VERA funzione Vercel
// (api/segnala.mjs) e un finto Vercel Blob che risponde come quello vero (test/rete_server.mjs).
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), crypto = require('crypto'), fs = require('fs'), os = require('os');
const PORTA = 8990 + Math.floor(Math.random() * 100), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n')[0]}`); } };
  const utente = await b.newContext({ viewport: { width: 1440, height: 900 } }), sviluppo = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  const pu = await utente.newPage(), ps = await sviluppo.newPage();
  for (const p of [pu, ps]) p.on('pageerror', e => console.log('  errore pagina:', e.message));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-')), FILE = [['tabella-storta.pdf', 7.4e6], ['foto modulo.jpg', 180e3]].map(([n, s]) => { const x = crypto.randomBytes(s); fs.writeFileSync(path.join(dir, n), x); return { n, h: sha(x), p: path.join(dir, n) }; });
  const TESTO = 'La tabella a pagina 2 esce con le colonne sfasate in Word. Parola-spia: zafferano-77.';

  await prova('senza la chiave sul sito il modulo lo dice e non invia', async () => {
    await pu.goto(BASE + '/'); await pu.waitForSelector('.foot-sg'); await pu.click('.foot-sg');
    await pu.waitForSelector('.sg-t'); await pu.waitForFunction(() => /non sono ancora attive/.test(document.querySelector('.sg-stato')?.textContent || ''), null, { timeout: 8000 });
    ok(await pu.locator('.sg-azioni .btn.primary').isDisabled(), 'Invia attivo senza servizio');
    await pu.keyboard.press('Escape');
  });
  let chiave = '';
  await prova('chi sviluppa crea la chiave nella pagina «Segnalazioni ricevute» (copia di sicurezza scaricata) e la mette sul sito', async () => {
    await ps.goto(BASE + '/#segnalazioni'); await ps.waitForSelector('.sg-casella .rt-card');
    const dl = ps.waitForEvent('download'); await ps.locator('.rt-card button', { hasText: 'Crea la chiave' }).click();
    const d = await dl; ok(d.suggestedFilename() === 'chiave-segnalazioni-file360.json', 'copia della chiave non scaricata');
    const j = JSON.parse(fs.readFileSync(await d.path(), 'utf8')); ok(j.ePriv && j.fPriv, 'copia della chiave incompleta');
    chiave = await ps.evaluate(async () => file360.Segnala._prova.pubblica((await file360.Segnala._prova.chiavi()).j));
    await fetch(BASE + '/__test/chiave', { method: 'POST', body: chiave });
    await ps.waitForSelector('.sg-ch h2'); ok(/Segnalazioni ricevute/.test(await ps.locator('.sg-ch h2').innerText()), 'pagina non aperta');
  });
  await prova('chi usa il sito manda un problema con due allegati (uno da 7 MB, a pezzi): «Grazie», con il codice', async () => {
    await pu.reload(); await pu.waitForSelector('.foot-sg'); await pu.click('.foot-sg'); await pu.waitForSelector('.sg-t');
    await pu.fill('.sg-t', TESTO); await pu.fill('.sg input[type=text]', 'prova@esempio.it');
    await pu.locator('.sg-zona input[type=file]').setInputFiles(FILE.map(f => f.p));
    ok(await pu.locator('.sg-files .ch-a').count() === 2, 'allegati non elencati');
    // senza il consenso esplicito gli allegati non partono
    await pu.locator('.sg-azioni .btn.primary').click(); await pu.waitForTimeout(400);
    ok(await pu.locator('.sg-conf.err').count() === 1 && !(await pu.locator('.sg-ok').count()), 'inviato senza il consenso agli allegati');
    ok(!(await (await fetch(BASE + '/__test/blob')).json()).length, 'pezzi partiti senza il consenso');
    await pu.locator('.sg-conf input').check();
    await pu.locator('.sg-azioni .btn.primary').click();
    await pu.waitForSelector('.sg-ok', { timeout: 60000 }); ok(/Codice [A-Z0-9_-]{6}/i.test(await pu.locator('.sg-ok').innerText()), 'manca il codice');
  });
  await prova('sul servizio arrivano solo dati cifrati: né il testo né i file sono leggibili', async () => {
    const L = await (await fetch(BASE + '/__test/blob')).json();
    ok(L.length >= 4 && L.some(x => x.p.endsWith('/m')), 'pezzi mancanti: ' + L.length);
    const tutto = Buffer.concat(L.map(x => Buffer.from(x.b64, 'base64')));
    ok(!tutto.includes('zafferano-77') && !tutto.includes('prova@esempio.it') && !tutto.includes('tabella-storta'), 'testo in chiaro sul servizio');
    for (const f of FILE) { const x = fs.readFileSync(f.p); ok(!tutto.includes(x.subarray(1000, 1064)), f.n + ' in chiaro sul servizio'); }
  });
  await prova('chi sviluppa la legge, scarica gli allegati identici e il «banco di prova» in ZIP', async () => {
    await ps.reload(); await ps.waitForSelector('.sg-card', { timeout: 20000 });
    const t = await ps.locator('.sg-card').first().innerText();
    ok(t.includes('zafferano-77') && t.includes('prova@esempio.it') && t.includes('tabella-storta.pdf'), 'scheda incompleta: ' + t.slice(0, 120));
    for (const f of FILE) {
      const dl = ps.waitForEvent('download'); await ps.locator('.sg-card .ch-f', { hasText: f.n }).locator('button[aria-label^="Scarica"]').click();
      const d = await dl; ok(sha(fs.readFileSync(await d.path())) === f.h, f.n + ' scaricato diverso');
    }
    const dz = ps.waitForEvent('download'); await ps.locator('.sg-top button', { hasText: 'Scarica tutto' }).click(); ok((await dz).suggestedFilename() === 'segnalazioni-file360.zip', 'zip');
  });
  await prova('senza la firma di chi sviluppa il servizio non elenca né scarica', async () => {
    const r1 = await fetch(BASE + '/api/segnala/?op=elenco'); ok(r1.status === 401, 'elenco senza firma: ' + r1.status);
    const r2 = await fetch(BASE + '/api/segnala/?op=elenco', { headers: { 'x-f360-ts': String(Date.now()), 'x-f360-firma': 'AAAA' } }); ok(r2.status === 401, 'firma finta accettata');
  });
  await prova('un errore imprevisto o un file che non si apre ha «Segnala»: il modulo si apre già scritto', async () => {
    await pu.goto(BASE + '/'); await pu.waitForSelector('.foot-sg');
    await pu.evaluate(() => file360.Errors.show(new Error('Qualcosa di strano nella tabella'), { tool: 'word' }));
    await pu.locator('.err-toast .toast-b', { hasText: 'Segnala' }).click(); await pu.waitForSelector('.sg-t');
    ok(/Qualcosa non ha funzionato/.test(await pu.locator('.sg-t').inputValue()), 'testo non precompilato');
    ok(/errore/.test(await pu.locator('.sg-tech').textContent()), 'dettaglio tecnico non incluso');
  });
  await prova('chi sviluppa elimina la segnalazione: sparisce anche dal servizio', async () => {
    ps.once('dialog', d => d.accept()); await ps.locator('.sg-card button', { hasText: 'Elimina' }).first().click();
    await ps.waitForSelector('.sg-vuota', { timeout: 15000 });
    ok((await (await fetch(BASE + '/__test/blob')).json()).length === 0, 'restano pezzi sul servizio');
  });
  // foglio Google: ogni segnalazione è una riga del foglio, gli allegati nella cartella di Drive (finto Apps Script)
  await prova('modo foglio Google: la segnalazione con un allegato grande (a pezzi) arriva come riga, allegato identico', async () => {
    await fetch(BASE + '/__test/foglio', { method: 'POST', body: 'segreto-di-prova' });
    const st = await (await fetch(BASE + '/api/segnala?op=stato')).json(); ok(st.attivo && st.modo === 'foglio', 'il servizio non è in modo foglio');
    await pu.reload(); await pu.evaluate(() => { try { sessionStorage.clear(); } catch { } }); await pu.waitForSelector('.foot-sg'); await pu.click('.foot-sg'); await pu.waitForSelector('.sg-t');
    await pu.waitForFunction(() => /foglio Google privato/.test(document.querySelector('.sg-priv')?.textContent || ''), null, { timeout: 8000 });
    await pu.locator('.sg-tipo', { hasText: 'Una miglioria' }).click();
    await pu.fill('.sg-t', 'Vorrei poter unire PDF trascinandoli. Parola-spia: rosmarino-12.'); await pu.fill('.sg input[type=text]', 'giulia@esempio.it');
    await pu.locator('.sg input[type=file]').setInputFiles([FILE[0].p]); await pu.locator('.sg-conf input').check();
    await pu.locator('.sg-azioni .btn.primary').click();
    await pu.waitForSelector('.sg-ok', { timeout: 60000 });
    const conferma = await pu.locator('.sg-ok').innerText(); ok(!/cifrat/.test(conferma), 'la conferma parla di cifratura nel modo foglio');
    const righe = await (await fetch(BASE + '/__test/foglio-righe')).json(), r = righe.find(x => /rosmarino-12/.test(x.testo));
    ok(r, 'la riga non è arrivata nel foglio');
    ok(r.tipo === 'miglioria' && r.contatto === 'giulia@esempio.it' && r.tecnico?.pagina && r.tecnico?.browser, 'riga incompleta: ' + JSON.stringify({ ...r, testo: undefined }));
    ok(r.files.length === 1 && r.files[0].nome === FILE[0].n && r.files[0].sha === FILE[0].h, 'allegato arrivato diverso');
    ok(conferma.includes(r.codice), 'il codice della conferma non è quello del foglio');
  });
  await prova('dentro ogni strumento c’è «Segnala»: il modulo sa in che strumento sei', async () => {
    await pu.goto(BASE + '/#comprimi'); await pu.waitForSelector('.toolhead .th-sg'); await pu.click('.toolhead .th-sg'); await pu.waitForSelector('.sg-t');
    ok(/comprimi/.test(await pu.locator('.sg-tech').textContent()), 'lo strumento non è nei dati tecnici');
    await pu.keyboard.press('Escape');
  });
  await prova('«Segnala questo risultato»: il file di partenza e quello prodotto arrivano nel foglio, con lo strumento e i dettagli, solo dopo il consenso', async () => {
    await pu.goto(BASE + '/#comprimi'); await pu.waitForSelector('.tool .dz-input', { state: 'attached' });
    await pu.locator('.tool .dz-input').first().setInputFiles(path.join(__dirname, '..', 'fixtures', 'contratto.pdf'));
    await pu.waitForSelector('.tool .btn-run', { timeout: 60000 }); await pu.locator('.tool .btn-run').last().click();
    await pu.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 120000 });
    await pu.click('.res-sg-b'); await pu.waitForSelector('.sg-t');
    ok(/Segnala questo risultato/.test(await pu.locator('.sg h3').innerText()) && !(await pu.locator('.sg-tipi').count()), 'non è il modulo del risultato');
    const att = await pu.locator('.sg-files .ch-a').allInnerTexts();
    ok(att.length === 2 && /di partenza/i.test(att[0]) && /contratto/.test(att[0]) && /prodotto/i.test(att[1]), 'allegati: ' + JSON.stringify(att));
    ok(await pu.locator('.sg-conf').isVisible() && !(await pu.locator('.sg-conf input').isChecked()), 'il consenso non c’è o è già dato');
    const prima = (await (await fetch(BASE + '/__test/foglio-righe')).json()).length;
    await pu.fill('.sg-t', 'Il risultato è sfocato. Parola-spia: salvia-31.');
    await pu.locator('.sg-azioni .btn.primary').click(); await pu.waitForTimeout(500);
    ok((await (await fetch(BASE + '/__test/foglio-righe')).json()).length === prima && await pu.locator('.sg-conf.err').count() === 1, 'inviato senza consenso');
    await pu.locator('.sg-conf input').check(); await pu.locator('.sg-azioni .btn.primary').click();
    await pu.waitForSelector('.sg-ok', { timeout: 60000 });
    const r = (await (await fetch(BASE + '/__test/foglio-righe')).json()).find(x => /salvia-31/.test(x.testo));
    ok(r && r.tipo === 'risultato', 'riga del risultato mancante o di tipo sbagliato: ' + (r && r.tipo));
    ok(r.files.length === 2 && /^di partenza · /.test(r.files[0].nome) && /^prodotto · /.test(r.files[1].nome) && r.files.every(f => f.size > 1000), 'file nel foglio: ' + JSON.stringify(r.files.map(f => [f.nome, f.size])));
    ok(r.tecnico.strumento === 'comprimi' && /contratto/.test(r.tecnico.origine || '') && r.tecnico.segnalato === 'dal risultato', 'dettagli: ' + JSON.stringify(r.tecnico));
  });
  await prova('modo foglio: con il segreto sbagliato il foglio rifiuta e chi scrive lo sa', async () => {
    await fetch(BASE + '/__test/foglio', { method: 'POST', body: 'segreto-sbagliato' });
    const id = 'x'.repeat(20), r = await fetch(BASE + `/api/segnala?op=chiudi&id=${id}&parti=0`, { method: 'POST', body: JSON.stringify({ tipo: 'idea', testo: 'prova', files: [] }) });
    const j = await r.json(); ok(!r.ok && /rifiutato|non autorizzato/.test(j.errore || ''), 'il foglio ha accettato un segreto sbagliato: ' + JSON.stringify(j));
    ok(!(await (await fetch(BASE + '/__test/foglio-righe')).json()).some(x => x.testo === 'prova'), 'è stata scritta una riga');
  });
  await b.close(); srv.kill();
  console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
