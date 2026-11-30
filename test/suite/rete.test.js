// Rete dello studio: due computer (due browser separati) entrano con il codice, si vedono, si mandano file
// identici; un file per un computer spento parte da solo quando torna. Sito servito con la funzione /api/rete vera.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), crypto = require('crypto'), fs = require('fs');
const PORTA = 8790 + Math.floor(Math.random() * 100), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
(async () => {
  // PONTE=1: stesso giro senza il servizio sul sito (come su Vercel senza database): i computer si incontrano su MQTT
  const PONTE = process.env.PONTE === '1';
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PONTE: PONTE ? '1' : '' } });
  await new Promise((r, j) => { srv.stdout.on('data', d => { process.stdout.write(d); if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const A = await chromium.launch(), B = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`✗ ${nome}\n   ${e.message.split('\n')[0]}`); } };
  const ctxA = await A.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ctxB = await B.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  // PONTI_PROVA: servizi MQTT veri da usare (JSON), per esempio Mosquitto con e senza credenziali
  const ponti = process.env.PONTI_PROVA ? JSON.parse(process.env.PONTI_PROVA) : [`ws://127.0.0.1:${PORTA}/mqtt`];
  if (PONTE) for (const c of [ctxA, ctxB]) await c.addInitScript(p => { window.FILE360_RETE_PONTI = p; }, ponti);
  const pa = await ctxA.newPage(), pb = await ctxB.newPage();
  for (const p of [pa, pb]) p.on('pageerror', e => console.log('  errore pagina:', e.message));
  let codice = '';
  await prova('il primo computer crea la rete e ottiene il codice dello studio', async () => {
    await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForSelector('.rt-crea', { timeout: 30000 });
    ok(await pa.locator('.pa-tab.on', { hasText: 'Computer dello studio' }).count() === 1, 'scheda non attiva');
    await pa.click('.rt-crea'); await pa.waitForSelector('.rt-codice .rt-cod');
    codice = (await pa.locator('.rt-codice .rt-cod').innerText()).trim();
    ok(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(codice), 'codice strano: ' + codice);
    await pa.locator('.rt-codice button', { hasText: 'Fatto' }).click();
  });
  await prova('un codice sbagliato di un carattere viene rifiutato (niente studio vuoto per errore)', async () => {
    await pb.goto(BASE + '/passa-file/'); await pb.waitForSelector('.pa-tab'); await pb.locator('.pa-tab', { hasText: 'Computer dello studio' }).click();
    await pb.waitForSelector('.rt-in-cod');
    const sbagliato = codice.slice(0, 5) + (codice[5] === 'A' ? 'B' : 'A') + codice.slice(6);
    await pb.fill('.rt-in-cod', sbagliato); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    await pb.waitForSelector('.toast.error', { timeout: 5000 }); ok(await pb.locator('.rt-in-cod').count() === 1, 'è entrato con un codice sbagliato');
  });
  await prova('il secondo computer entra con il codice (scritto in minuscolo e senza trattini) e i due si vedono', async () => {
    await pb.fill('.rt-in-cod', codice.toLowerCase().replace(/-/g, ' ')); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    await pb.waitForSelector('.rt-pc', { timeout: 15000 });
    await pa.waitForSelector('.rt-pc', { timeout: 15000 });
    ok(/Disponibile/.test(await pa.locator('.rt-pc').first().innerText()), 'B non risulta disponibile');
  });
  const nomeB = (await pb.evaluate(async () => (await Passa.identita()).nome));
  await prova('A trascina 3 file (uno da 24 MB) sul riquadro di B: arrivano da soli in Download, identici', async () => {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rete-')), files = [];
    for (const [n, size] of [['relazione.pdf', 180e3], ['foto studio.jpg', 2.4e6], ['archivio.zip', 24e6]]) { const b = crypto.randomBytes(size); fs.writeFileSync(path.join(dir, n), b); files.push({ n, h: sha(b), p: path.join(dir, n) }); }
    const arrivi = []; pb.on('download', d => arrivi.push(d));
    await pa.locator('.rt-pc input[type=file]').setInputFiles(files.map(f => f.p));
    const t0 = Date.now(); while (arrivi.length < 3 && Date.now() - t0 < 60000) await pa.waitForTimeout(250);
    ok(arrivi.length === 3, `arrivati ${arrivi.length} file su 3`);
    for (const d of arrivi) { const f = files.find(x => x.n === d.suggestedFilename()); ok(f, 'nome inatteso ' + d.suggestedFilename()); ok(sha(fs.readFileSync(await d.path())) === f.h, d.suggestedFilename() + ' arrivato diverso'); }
    await pa.waitForSelector('.rt-sess .au-chip.ok', { timeout: 10000 });
    ok(/consegnato, identico/.test(await pa.locator('.rt-sess').innerText()), 'A non vede «consegnato»');
    await pb.waitForSelector('.rt-arrivi .pa-it', { timeout: 5000 }); ok(/da /.test(await pb.locator('.rt-arrivi').innerText()), 'B non elenca gli arrivi');
  });
  await prova('il nome di B arriva ad A cifrato e A lo legge con la chiave dello studio', async () => {
    if (PONTE) ok(await pa.evaluate(() => Rete.modo) === 'ponte', 'non usa il ponte');
    else { const r = await pa.evaluate(async () => { const x = await fetch('/api/rete'); return x.status; }); ok(r === 200, 'servizio'); }
    const nome = nomeB; ok(nome && nome.length > 1, 'nome');
    const vista = await pa.evaluate(() => JSON.stringify(Rete.membri)); ok(vista.includes(nome), 'A deve vedere il nome di B (decifrato)');
  });
  await prova('un file per B mentre file360 è chiuso su B: va in coda e parte da solo quando B riapre', async () => {
    const dB = await pb.evaluate(() => Rete.io); await pb.close();
    await pa.evaluate(async d => { await Rete.inCoda(d, [new File(['contenuto in coda ' + 'x'.repeat(5000)], 'in-coda.txt', { type: 'text/plain' })]); }, dB);
    const pb2 = await ctxB.newPage(); const arrivi = []; pb2.on('download', d => arrivi.push(d));
    await pb2.goto(BASE + '/');   // una pagina qualsiasi di file360: la rete parte da sola
    const t0 = Date.now(); while (!arrivi.length && Date.now() - t0 < 60000) await pa.waitForTimeout(300);
    ok(arrivi.length === 1 && arrivi[0].suggestedFilename() === 'in-coda.txt', 'il file in coda non è arrivato');
    ok(fs.readFileSync(await arrivi[0].path(), 'utf8').startsWith('contenuto in coda'), 'contenuto diverso');
    ok((await pa.evaluate(() => Rete.coda())).length === 0, 'la coda non si è svuotata');
  });
  await prova('dal risultato di uno strumento: «Manda a …» il computer dello studio', async () => {
    await pa.goto(BASE + '/passa-file/'); await pa.waitForFunction(() => typeof Rete !== 'undefined' && Rete.attiva && Rete.altri().length > 0, null, { timeout: 20000 });
    const b = await pa.evaluate(() => { const el = reteBtn([{ bytes: new Uint8Array([37, 80, 68, 70]), name: 'risultato.pdf', type: 'application/pdf' }], 'big'); return el ? el.textContent : null; });
    ok(b && /Manda a /.test(b), 'pulsante assente: ' + b);
  });
  await A.close(); await B.close(); srv.kill();
  console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
