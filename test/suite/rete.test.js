// Rete dello studio: due computer (due browser separati) entrano con il codice, si vedono, si mandano file
// identici; un file per un computer spento parte da solo quando torna. Sito servito con la funzione /api/rete vera.
const { chromium } = require('playwright');
const { finche } = require('../lib');
const { spawn } = require('child_process');
const path = require('path'), crypto = require('crypto'), fs = require('fs');
// porta in un intervallo solo suo (anche col ponte): la batteria esegue le prove in parallelo
const PORTA = 8790 + (process.env.PONTE === '1' ? 50 : 0) + Math.floor(Math.random() * 50), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };
// le cartelle temporanee delle prove si cancellano all'uscita (file da decine di MB a ogni giro)
const temporanee = []; process.on('exit', () => { for (const d of temporanee) try { fs.rmSync(d, { recursive: true, force: true }); } catch { } });
const tmp = pre => { const d = fs.mkdtempSync(path.join(require('os').tmpdir(), pre)); temporanee.push(d); return d; };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const aspetta = async (p, f, ms = 60000, arg) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await p.evaluate(f, arg); if (v) return v; } catch { } await new Promise(r => setTimeout(r, 500)); } return null; };
(async () => {
  // PONTE=1: stesso giro senza il servizio sul sito (come su Vercel senza database): i computer si incontrano su MQTT
  const PONTE = process.env.PONTE === '1';
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PONTE: PONTE ? '1' : '' } });
  await new Promise((r, j) => { srv.stdout.on('data', d => { process.stdout.write(d); if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const A = await chromium.launch(), B = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`✗ ${nome}\n   ${e.message.split('\n')[0]}`); } };
  const ctxA = await A.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const ctxB = await B.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  // PONTI_PROVA: servizi MQTT veri da usare (JSON), per esempio Mosquitto con e senza credenziali
  const ponti = process.env.PONTI_PROVA ? JSON.parse(process.env.PONTI_PROVA) : [`ws://127.0.0.1:${PORTA}/mqtt`];
  if (PONTE) for (const c of [ctxA, ctxB]) await c.addInitScript(p => { window.FILE360_RETE_PONTI = p; }, ponti);
  const pa = await ctxA.newPage(), pb = await ctxB.newPage();
  for (const p of [pa, pb]) p.on('pageerror', e => console.log('  errore pagina:', e.message));
  const avvisiConsole = [];   // avvisi e errori in console di A e B (per capire una consegna mancata)
  for (const [n, p] of [['A', pa], ['B', pb]]) p.on('console', m => { if (/warn|error/.test(m.type())) avvisiConsole.push(n + ': ' + m.text().slice(0, 160)); });
  let codice = '',
    qrStudio = '';
  await prova('il primo computer crea la rete e ottiene il codice dello studio', async () => {
    await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForSelector('.rt-crea', { timeout: 30000 });
    ok(!(await pa.locator('.pa-diretto-b, .pa-torna-b, .pa-tabs').count()) && !/Collega il telefono/.test(await pa.locator('#main').innerText()), 'in Invia file resta il collegamento telefono-computer');
    await pa.click('.rt-crea'); await pa.waitForSelector('.rt-codice .rt-cod');
    codice = (await pa.locator('.rt-codice .rt-cod').innerText()).trim();
    ok(await pa.locator('.rt-codice .rt-qr-img svg').count() === 1, 'manca il QR dello studio per il telefono');
    qrStudio = await pa.locator('.rt-codice .rt-qr-img').innerHTML();
    ok(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(codice), 'codice strano: ' + codice);
    await pa.locator('.rt-codice button', { hasText: 'Fatto' }).click();
  });
  await prova('Invia file è solo la chat dello studio (anche dai vecchi link del collegamento diretto); il QR dello studio scrive il codice', async () => {
    await pb.goto(BASE + '/passa-file/'); await pb.waitForSelector('.rt-in-cod', { timeout: 30000 });
    ok(!(await pb.locator('.pa-diretto-b, .pa-torna-b, .pa-qr-img').count()), 'resta il collegamento diretto');
    ok(!(await pb.locator('.rt-inquadra').count()), 'sul computer compare «Inquadra il QR dello studio»');
    for (const vecchio of ['#c=AQIDBAUG', '#abbina=' + 'A'.repeat(43) + '.Telefono']) {
      await pb.goto(BASE + '/passa-file/' + vecchio); await pb.waitForSelector('.rt-in-cod', { timeout: 30000 });
      ok(!(await pb.locator('.pa-qr-img, .pa-diretto-b').count()), 'un vecchio link apre ancora il collegamento diretto: ' + vecchio);
    }
    await pb.goto(BASE + '/passa-file/#studio=' + codice); await pb.waitForSelector('.rt-in-cod', { timeout: 30000 });
    ok(await pb.locator('.rt-in-cod').inputValue() === codice, 'il QR dello studio non scrive il codice: ' + await pb.locator('.rt-in-cod').inputValue());
    await pb.goto(BASE + '/passa-file/'); await pb.waitForSelector('.rt-in-cod', { timeout: 30000 });
  });
  await prova('dal telefono «Inquadra il QR dello studio» legge con la fotocamera il QR mostrato dal computer e scrive il codice', async () => {
    // la fotocamera del telefono riprende il QR dello studio così come il computer A lo mostra
    const svg = qrStudio;
    ok(/<svg/.test(svg), 'QR dello studio non letto dal computer');
    const ctxT = await A.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    await ctxT.addInitScript(svg => {
      navigator.mediaDevices.getUserMedia = async () => {
        const c = document.createElement('canvas');
        c.width = 640; c.height = 480;
        const g = c.getContext('2d'), im = new Image();
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await im.decode();
        const disegna = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 480); g.drawImage(im, 170, 90, 300, 300); };
        disegna(); setInterval(disegna, 100);
        return c.captureStream(10);
      };
    }, svg);
    const pt = await ctxT.newPage();
    try {
      await pt.goto(BASE + '/passa-file/'); await pt.waitForSelector('.rt-inquadra', { timeout: 30000 });
      await pt.click('.rt-inquadra');
      await pt.waitForFunction(c => document.querySelector('.rt-in-cod')?.value === c, codice, { timeout: 20000 });
      ok(!(await pt.locator('.pa-cam').count()), 'la fotocamera resta aperta dopo aver letto il QR');
    } finally {
      await ctxT.close();
    }
  });
  await prova('un codice sbagliato di un carattere viene rifiutato (niente studio vuoto per errore)', async () => {
    await pb.waitForSelector('.rt-in-cod');
    const sbagliato = codice.slice(0, 5) + (codice[5] === 'A' ? 'B' : 'A') + codice.slice(6);
    await pb.fill('.rt-in-cod', sbagliato); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    await pb.waitForSelector('.toast.error', { timeout: 5000 }); ok(await pb.locator('.rt-in-cod').count() === 1, 'è entrato con un codice sbagliato');
  });
  await prova('il secondo computer entra con il codice (scritto in minuscolo e senza trattini) e i due si vedono, come in una chat', async () => {
    await pb.fill('.rt-in-cod', codice.toLowerCase().replace(/-/g, ' ')); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    await pb.waitForSelector('.ch-c .ch-dot', { timeout: 15000 });
    await pa.waitForSelector('.ch-c .ch-dot.acceso', { timeout: 15000 });
    ok(await pa.locator('.ch-c[data-g="*"]').count() === 1, 'manca il canale «Tutto lo studio»');
  });
  const nomeB = (await pb.evaluate(async () => (await file360.Passa.identita()).nome));
  const conB = () => pa.locator('.ch-c', { hasText: nomeB }).first();
  await prova('A scrive a B: il messaggio arriva, B lo vede da leggere, A vede «consegnato»', async () => {
    // da «Nuovo messaggio» scegliendo una persona sola si apre la sua conversazione
    await pa.locator('.ch-nuovo').click(); await pa.locator('.ch-grp-p', { hasText: nomeB }).locator('input').check();
    ok(await pa.locator('.ch-grp-nome').isHidden(), 'con una persona sola chiede il nome del gruppo');
    await pa.locator('.ch-grp button', { hasText: 'Scrivi a ' + nomeB }).click(); await pa.waitForSelector('.ch-h h3');
    ok((await pa.locator('.ch-h h3').innerText()).includes(nomeB), 'la conversazione aperta non è quella con B');
    await pb.locator('.ch-c[data-g="*"]').click();   // B guarda un'altra conversazione: il messaggio resta da leggere
    await pa.fill('.ch-in', 'Ciao, ti mando la relazione.\nGuarda pagina 3.'); await pa.press('.ch-in', 'Enter');
    await pa.waitForSelector('.ch-m.out .ch-st.ok', { timeout: 30000 });
    await pb.waitForSelector('.ch-c .ch-badge', { timeout: 15000 });
    await pb.locator('.ch-c', { has: pb.locator('.ch-badge') }).first().click();
    await pb.waitForSelector('.ch-m.in .ch-m-t', { timeout: 5000 });
    ok((await pb.locator('.ch-m.in .ch-m-t').last().innerText()) === 'Ciao, ti mando la relazione.\nGuarda pagina 3.', 'testo diverso');
    ok(await pb.locator('.ch-badge').count() === 0, 'aperta la conversazione, resta il «da leggere»');
    ok(await pa.locator('.ch-in').inputValue() === '', 'la casella non si è svuotata');
    // spunte: prima di aprirlo, due spunte grigie («consegnato»); aperto da B, colorate («visualizzato alle …», con chi e quando)
    await pa.waitForSelector('.ch-m.out:last-child .ch-st.visto', { timeout: 30000 }).catch(() => { throw new Error('A non vede «visualizzato» dopo che B ha aperto la conversazione'); });
    const st = pa.locator('.ch-m.out:last-child .ch-st');
    ok(/^visualizzato alle \d\d:\d\d$/.test((await st.innerText()).trim()), 'testo delle spunte: ' + await st.innerText());
    ok((await st.getAttribute('title')).includes(nomeB), 'passando sopra non si vede chi l’ha visualizzato');
    ok(await st.locator('.ch-tk svg').count() === 1, 'mancano le due spunte');
  });
  await prova('compiti: A assegna a B; B lo riceve con l’avviso, propone un’altra scadenza, A accetta; B lo segna fatto, A lo verifica e lo approva', async () => {
    const dB = await pb.evaluate(() => file360.Rete.io), dA = await pa.evaluate(() => file360.Rete.io);
    const id = await pa.evaluate(async d => { await file360.carica('Compiti'); file360.Compiti.avvia(); const c = await file360.Compiti.crea({ titolo: 'Preparare la visura per Rossi', scadenza: '2027-01-15', a: [d], priorita: 'alta' }); return c.id; }, dB);
    const arrivato = await aspetta(pb, async id => typeof file360.Compiti !== 'undefined' && (await file360.Compiti.lista()).find(c => c.id === id), 60000, id);
    // se non arriva, cosa vedeva ciascuno: lo stato di B per A, gli avvisi in console, il modulo Compiti caricato su B
    const diagnosi = async () => JSON.stringify({ perA: await pa.evaluate(d => { const m = file360.Rete.membri.find(x => x.d === d); return m && file360.Rete.statoDi(m); }, dB), compitiSuB: await pb.evaluate(() => typeof file360.Compiti), avvisi: avvisiConsole.filter(x => /compit|rete/i.test(x)).slice(-6) });
    ok(arrivato, 'il compito non è arrivato a B ' + (arrivato ? '' : await diagnosi()));
    await aspetta(pb, () => /ti ha assegnato un compito/.test(document.getElementById('toasts')?.innerText || ''), 20000);
    ok(/ti ha assegnato un compito/.test(await pb.locator('#toasts').innerText()), 'B non ha l’avviso del compito');
    ok(await aspetta(pb, () => document.querySelector('.tw-btn[data-id="compiti"]')?.dataset.n === '1', 30000), 'B non vede il numero sul pulsante Compiti');
    await pb.evaluate(async id => file360.Compiti.rispondi(id, 'proposta', { scadenza: '2027-01-20', motivo: 'aspetto i documenti' }), id);
    ok(await aspetta(pa, async ([id, d]) => (await file360.Compiti.lista()).find(c => c.id === id)?.risposte?.[d]?.tipo === 'proposta', 30000, [id, dB]), 'A non vede la proposta');
    await pa.evaluate(async ([id, d]) => file360.Compiti.decidi(id, d, true), [id, dB]);
    ok(await aspetta(pb, async id => { const c = (await file360.Compiti.lista()).find(c => c.id === id); return c?.scadenza === '2027-01-20' && c.stato === 'in corso' && c.storia.some(v => v.cosa === 'rimodulato' && /aspetto i documenti/.test(v.motivo)); }, 30000, id), 'la nuova scadenza (con il motivo nella cronologia) non è arrivata a B');
    await pb.evaluate(async id => file360.Compiti.stato(id, 'completato'), id);
    ok(await aspetta(pa, async id => (await file360.Compiti.lista()).find(c => c.id === id)?.stato === 'da verificare', 30000, id), 'per A il compito non è «da verificare»');
    await pa.evaluate(async id => file360.Compiti.stato(id, 'completato'), id);
    ok(await aspetta(pb, async id => (await file360.Compiti.lista()).find(c => c.id === id)?.stato === 'completato', 30000, id), 'l’approvazione non è arrivata a B');
    // solo chi partecipa può cambiare un compito: un messaggio finto da un estraneo non tocca nulla
    const prima = await pb.evaluate(async id => (await file360.Compiti.lista()).find(c => c.id === id).titolo, id);
    await pb.evaluate(async ([id, a]) => { const c = (await file360.Compiti.lista()).find(c => c.id === id); await file360.Compiti.ricevi({ cp: { compito: { ...c, titolo: 'manomesso', aggiornato: Date.now() + 1e6 } }, da: 'estraneo', nome: 'X' }); }, [id, dA]);
    ok(await pb.evaluate(async id => (await file360.Compiti.lista()).find(c => c.id === id).titolo, id) === prima, 'un estraneo ha cambiato il compito');
  });
  await prova('A allega 3 file (uno da 24 MB): arrivano nella chat di B ma non finiscono da soli sul computer; con «Scarica» sono identici', async () => {
    const dir = tmp('rete-'), files = [];
    for (const [n, size] of [['relazione.pdf', 180e3], ['foto studio.jpg', 2.4e6], ['archivio.zip', 24e6]]) { const b = crypto.randomBytes(size); fs.writeFileSync(path.join(dir, n), b); files.push({ n, h: sha(b), p: path.join(dir, n) }); }
    const arrivi = []; const presa = d => arrivi.push(d); pb.on('download', presa);
    await pa.locator('.ch-comp input[type=file]').setInputFiles(files.map(f => f.p));
    ok(await pa.locator('.ch-a').count() === 3, 'gli allegati non compaiono sopra la casella');
    await pa.fill('.ch-in', 'Eccoli'); await pa.click('.ch-send');
    await pa.waitForFunction(() => [...document.querySelectorAll('.ch-m.out')].some(m => m.querySelectorAll('.ch-f').length === 3 && m.querySelector('.ch-st.ok')), null, { timeout: 60000 });
    await pb.waitForFunction(() => [...document.querySelectorAll('.ch-m.in')].some(m => m.querySelectorAll('.ch-f').length === 3 && /Eccoli/.test(m.innerText) && (m.innerText.match(/da scaricare/g) || []).length === 3), null, { timeout: 15000 });
    await pb.waitForTimeout(1500);
    ok(arrivi.length === 0, `${arrivi.length} file salvati da soli sul computer di B`);
    const m = pb.locator('.ch-m.in', { hasText: 'Eccoli' }).last();
    for (const f of files) {
      const [d] = await Promise.all([pb.waitForEvent('download'), m.locator('.ch-f', { hasText: f.n }).locator('.ch-f-dl').click()]);
      ok(d.suggestedFilename() === f.n && sha(fs.readFileSync(await d.path())) === f.h, f.n + ' scaricato diverso');
    }
    await pb.waitForFunction(() => /salvato in Download/.test([...document.querySelectorAll('.ch-m.in')].pop().innerText), null, { timeout: 5000 });
    pb.off('download', presa);
  });
  await prova('avviso in qualunque schermata: B lavora in un altro strumento, riceve il messaggio con il testo e risponde da lì', async () => {
    await pb.goto(BASE + '/comprimere-pdf/'); await pb.waitForFunction(() => typeof file360.Rete !== 'undefined' && file360.Rete.attiva, null, { timeout: 30000 });
    await pa.fill('.ch-in', 'Mi mandi il contratto firmato?'); await pa.press('.ch-in', 'Enter');
    await pb.waitForSelector('.ch-nota', { timeout: 30000 });
    ok(/Mi mandi il contratto firmato\?/.test(await pb.locator('.ch-nota').innerText()), 'l\'avviso non mostra il testo');
    // l'avviso non è schiacciato: la classe dell'avatar (.ch-av, 36×36) non deve toccarlo
    const mis = await pb.evaluate(() => { const a = document.querySelector('.ch-nota'), b = a.querySelector('.ch-av-h b'); return { w: a.getBoundingClientRect().width, h: a.getBoundingClientRect().height, t: b.getBoundingClientRect().height }; });
    ok(mis.w >= 240 && mis.h > 80 && mis.t <= 24, 'avviso schiacciato: ' + JSON.stringify(mis));
    await pb.waitForTimeout(9000); ok(await pb.locator('.ch-nota').count() === 1, 'l\'avviso è sparito da solo');
    await pb.locator('.ch-nota button', { hasText: 'Rispondi' }).click(); await pb.fill('.ch-av-r input', 'Certo, arriva tra poco'); await pb.press('.ch-av-r input', 'Enter');
    await pb.waitForFunction(() => !document.querySelector('.ch-nota'), null, { timeout: 15000 });
    await pa.waitForFunction(() => [...document.querySelectorAll('.ch-m.in .ch-m-t')].some(e => e.textContent === 'Certo, arriva tra poco'), null, { timeout: 30000 });
    // con file360 nascosto dietro un altro programma: l'avviso del computer (servono i permessi, dati qui al browser di prova)
    const sist = await pb.evaluate(async () => { const fatti = []; window.Notification = class { constructor(t, o) { fatti.push([t, o.body, !!o.requireInteraction]); } static get permission() { return 'granted'; } }; Object.defineProperty(document, 'hasFocus', { value: () => false, configurable: true }); window.__notifiche = fatti; return true; });
    await pa.fill('.ch-in', 'Ti aspetto alle 16'); await pa.press('.ch-in', 'Enter');
    await pb.waitForFunction(() => (window.__notifiche || []).some(n => n[1] === 'Ti aspetto alle 16' && n[2]), null, { timeout: 30000 }).catch(() => { throw new Error('nessun avviso del computer (che resta finché non lo chiudi)'); });
    await pb.goto(BASE + '/passa-file/#rete'); await pb.waitForSelector('.ch-c', { timeout: 20000 });
    await pb.locator('.ch-c', { hasText: await pa.evaluate(async () => (await file360.Passa.identita()).nome) }).first().click(); await pb.waitForSelector('.ch-h h3');
    void sist;
  });
  await prova('copia: il testo di un messaggio, di più messaggi scelti e di tutta la conversazione', async () => {
    const m = pa.locator('.ch-m.out', { hasText: 'Mi mandi il contratto firmato?' }).last(); await m.hover();
    await m.locator('[aria-label="Copia il messaggio"]').click();
    let t = await pa.evaluate(() => navigator.clipboard.readText());
    ok(/^\[\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\] Tu: Mi mandi il contratto firmato\?$/.test(t), 'testo copiato: ' + t);
    await pa.locator('.ch-sel').click(); await pa.waitForSelector('.ch-sb');
    await pa.locator('.ch-m', { hasText: 'Mi mandi il contratto firmato?' }).last().click(); await pa.locator('.ch-m', { hasText: 'Certo, arriva tra poco' }).last().click();
    ok(/2 messaggi scelti/.test(await pa.locator('.ch-sb').innerText()), 'la barra non conta i messaggi scelti');
    await pa.locator('.ch-sb button', { hasText: /^Copia$/ }).click();
    t = await pa.evaluate(() => navigator.clipboard.readText());
    ok(t.split('\n').length === 2 && /Tu: Mi mandi/.test(t) && /: Certo, arriva tra poco$/.test(t), 'messaggi scelti copiati: ' + t);
    ok(await pa.locator('.ch-sb').isHidden(), 'dopo la copia la scelta resta aperta');
    await pa.locator('.ch-sel').click(); await pa.locator('.ch-sb button', { hasText: 'Copia tutta la conversazione' }).click();
    t = await pa.evaluate(() => navigator.clipboard.readText());
    ok(/Ciao, ti mando la relazione\./.test(t) && /📎 archivio\.zip/.test(t) && /Ti aspetto alle 16/.test(t), 'conversazione copiata incompleta');
  });
  await prova('il nome di B arriva ad A cifrato e A lo legge con la chiave dello studio', async () => {
    if (PONTE) ok(await pa.evaluate(() => file360.Rete.modo) === 'ponte', 'non usa il ponte');
    else { const r = await pa.evaluate(async () => { const x = await fetch('/api/rete'); return x.status; }); ok(r === 200, 'servizio'); }
    const nome = nomeB; ok(nome && nome.length > 1, 'nome');
    const vista = await pa.evaluate(() => JSON.stringify(file360.Rete.membri)); ok(vista.includes(nome), 'A deve vedere il nome di B (decifrato)');
  });
  await prova('un file per B mentre file360 è chiuso su B: va in coda e parte da solo quando B riapre', async () => {
    const dB = await pb.evaluate(() => file360.Rete.io); await pb.close();
    await pa.evaluate(async d => { await file360.Rete.inCoda(d, [new File(['contenuto in coda ' + 'x'.repeat(5000)], 'in-coda.txt', { type: 'text/plain' })]); }, dB);
    const pb2 = await ctxB.newPage(); const arrivi = []; pb2.on('download', d => arrivi.push(d)); pb2.on('pageerror', e => console.log('  errore pagina B2:', e.message));
    await pb2.goto(BASE + '/');   // una pagina qualsiasi di file360: la rete parte da sola
    const testo = await aspetta(pb2, async () => { if (typeof file360.Rete === 'undefined' || !file360.Rete.storia) return null; const x = (await file360.Rete.storia()).find(y => (y.files || []).some(f => f.nome === 'in-coda.txt' && f.stato === 'arrivato')); if (!x) return null; const f = await file360.Rete.fileDa(x.id, 'in-coda.txt'); return f ? await f.file.text() : null; });
    ok(testo && testo.startsWith('contenuto in coda'), 'il file in coda non è arrivato nella chat');
    ok(arrivi.length === 0, 'il file in coda è finito da solo nel computer');
    // esce dalla coda alla conferma, non alla partenza. In coda può esserci anche «Ti aspetto alle 16»: B ha cambiato pagina prima di
    // confermarlo, e A lo rimanda da solo dopo 30 secondi senza conferma
    ok(await aspetta(pa, async () => !(await file360.Rete.coda()).some(x => x.nf), 15000), 'il file consegnato resta in coda');
    ok(await aspetta(pa, async () => (await file360.Rete.coda()).length === 0, 75000), 'la coda non si è svuotata');
  });
  await prova('un terzo computer entra; A scrive a tutto lo studio e poi a un gruppo (B e C): arriva a tutti e due', async () => {
    const C = await chromium.launch(); const ctxC = await C.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
    if (PONTE) await ctxC.addInitScript(p => { window.FILE360_RETE_PONTI = p; }, ponti);
    const pc = await ctxC.newPage(); pc.on('pageerror', e => console.log('  errore pagina C:', e.message));
    try {
      await pc.goto(BASE + '/passa-file/#rete'); await pc.waitForSelector('.rt-in-cod', { timeout: 30000 });
      await pc.fill('.rt-in-cod', codice); await pc.locator('.rt-card button', { hasText: 'Entra' }).click();
      await pc.waitForSelector('.ch-c', { timeout: 15000 });
      const pb2 = ctxB.pages().find(p => !p.isClosed()) || pb;
      await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForFunction(() => typeof file360.Rete !== 'undefined' && file360.Rete.altri().filter(m => file360.Rete.statoDi(m) === 'acceso').length >= 2, null, { timeout: 30000 });
      await pa.locator('.ch-c[data-g="*"]').click();
      const dir = tmp('rete-'), p1 = path.join(dir, 'circolare.pdf'); fs.writeFileSync(p1, crypto.randomBytes(50e3));
      const dlC = [], dlB = []; pc.on('download', d => dlC.push(d)); pb2.on('download', d => dlB.push(d));
      await pa.locator('.ch-comp input[type=file]').setInputFiles([p1]); await pa.fill('.ch-in', 'Avviso per tutti: nuova circolare'); await pa.press('.ch-in', 'Enter');
      await pa.waitForFunction(() => /consegnato a tutti \(2\)/.test(document.querySelector('.ch-m.out:last-child .ch-st')?.innerText || ''), null, { timeout: 45000 });
      const arrivata = async p => !!(await aspetta(p, async () => (await file360.Rete.storia()).some(x => x.g === '*' && (x.files || []).some(f => f.nome === 'circolare.pdf' && f.stato === 'arrivato')), 30000));
      ok(await arrivata(pb2) && await arrivata(pc), 'la circolare non è arrivata a tutti e due');
      ok(dlB.length === 0 && dlC.length === 0, 'la circolare è finita da sola nei computer');
      await pc.waitForSelector('.ch-c[data-g="*"] .ch-badge', { timeout: 10000 });
      // gruppo: «Scrivi a più persone» → B e C
      await pa.locator('.ch-nuovo').click(); await pa.waitForSelector('.ch-grp-p');
      for (const l of await pa.locator('.ch-grp-p input').all()) await l.check();
      ok(await pa.locator('.ch-grp-nome').isVisible(), 'con due persone non chiede il nome del gruppo');
      await pa.fill('.ch-grp-nome input', 'Segreteria');
      await pa.locator('.ch-grp button', { hasText: 'Crea il gruppo' }).click();
      await pa.waitForFunction(() => document.querySelector('.ch-h h3')?.textContent === 'Segreteria', null, { timeout: 5000 }).catch(() => { throw new Error('il gruppo non ha il suo nome'); });
      await pa.fill('.ch-in', 'Riunione alle 15'); await pa.press('.ch-in', 'Enter');
      await pa.waitForFunction(() => /consegnato a tutti \(2\)/.test(document.querySelector('.ch-m.out:last-child .ch-st')?.innerText || ''), null, { timeout: 45000 });
      // C è nella chat: la conversazione di gruppo compare tra i gruppi; B è sulla home: avviso con «Rispondi» e messaggio nella storia
      await pc.waitForFunction(() => [...document.querySelectorAll('.ch-c')].some(c => c.dataset.g.split(',').length === 3 && /Riunione alle 15/.test(c.innerText) && /Segreteria/.test(c.innerText)), null, { timeout: 15000 }).catch(() => { throw new Error('C non ha la conversazione di gruppo «Segreteria»'); });
      await finche(pb2, async () => (await file360.Rete.storia()).some(x => x.g.split(',').length === 3 && x.testo === 'Riunione alle 15'), null, { timeout: 15000 }).catch(() => { throw new Error('B non ha il messaggio di gruppo'); });
      // l'avviso passa dopo qualche secondo; il pulsante dei messaggi da leggere resta finché non li leggi
      await pb2.waitForSelector('.ch-pill', { timeout: 8000 }).catch(() => { throw new Error('B (fuori dalla chat) non ha il pulsante dei messaggi nuovi'); });
      ok(/messagg/.test(await pb2.locator('.ch-pill').innerText()), 'pulsante dei messaggi senza testo');
      await pb2.locator('.ch-pill').click();
      await pb2.waitForSelector('.ch-h h3', { timeout: 15000 });
      ok(await pb2.locator('.ch-pill').count() === 0, 'nella chat il pulsante dei messaggi nuovi resta');
      // sul telefono: la lista, poi la conversazione a tutto schermo con «indietro»
      await pc.locator('.ch-c', { hasText: 'Riunione alle 15' }).click(); await pc.waitForSelector('.ch.aperta .ch-m.in');
      ok(await pc.locator('.ch-side').isHidden(), 'sul telefono la lista resta accanto alla conversazione');
      await pc.locator('.ch-back').click(); ok(await pc.locator('.ch-side').isVisible(), '«indietro» non torna alla lista');
    } finally { await C.close(); }
  });
  await prova('dal risultato di uno strumento: «Manda a …» il computer dello studio', async () => {
    await pa.goto(BASE + '/passa-file/'); await pa.waitForFunction(() => typeof file360.Rete !== 'undefined' && file360.Rete.attiva && file360.Rete.altri().length > 0, null, { timeout: 20000 });
    const b = await pa.evaluate(async () => { await file360.carica('reteBtn'); const el = file360.reteBtn([{ bytes: new Uint8Array([37, 80, 68, 70]), name: 'risultato.pdf', type: 'application/pdf' }], 'big'); return el ? el.textContent : null; });
    ok(b && /Manda a /.test(b), 'pulsante assente: ' + b);
  });
  await prova('su un’altra rete (telefono in 4G): il collegamento diretto non si apre, il file arriva lo stesso dalla cassetta, identico, e A vede «consegnato»', async () => {
    if (process.env.SENZA_CASSETTA === '1') return;
    const pbx = ctxB.pages().find(p => !p.isClosed()) || await ctxB.newPage();
    await pbx.goto(BASE + '/passa-file/#rete'); await pa.goto(BASE + '/passa-file/#rete');
    for (const p of [pa, pbx]) await p.waitForFunction(() => typeof file360.Rete !== 'undefined' && file360.Rete.attiva && file360.Rete.altri().some(m => file360.Rete.statoDi(m) === 'acceso'), null, { timeout: 60000 });
    // reti diverse: nessuno dei due conosce un indirizzo dell'altro raggiungibile direttamente
    for (const p of [pa, pbx]) await p.evaluate(() => { const P = RTCPeerConnection.prototype, o = P.setRemoteDescription; P.setRemoteDescription = function (d) { return o.call(this, d && d.sdp ? { type: d.type, sdp: d.sdp.split('\r\n').filter(l => !/^a=candidate/.test(l)).join('\r\n') } : d); }; P.addIceCandidate = async () => {}; });
    const dB = await pbx.evaluate(() => file360.Rete.io);
    await pa.locator(`.ch-c[data-g="${await pa.evaluate(d => [file360.Rete.io, d].sort().join(','), dB)}"]`).click(); await pa.waitForSelector('.ch-in');
    const dir = tmp('4g-'), pf = path.join(dir, 'dal-telefono-4g.pdf'), dati = crypto.randomBytes(1.3e6); fs.writeFileSync(pf, dati);
    const t0 = Date.now();
    await pa.locator('.ch-comp input[type=file]').setInputFiles([pf]); await pa.fill('.ch-in', 'Dal telefono, fuori ufficio'); await pa.press('.ch-in', 'Enter');
    const impronta = await aspetta(pbx, async () => { const x = (await file360.Rete.storia()).find(y => (y.files || []).some(f => f.nome === 'dal-telefono-4g.pdf' && f.stato === 'arrivato')); if (!x) return null; const f = await file360.Rete.fileDa(x.id, 'dal-telefono-4g.pdf'); if (!f) return null; return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.file.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join(''); }, 90000);
    ok(impronta, 'il file non è arrivato: ' + await pa.evaluate(async () => JSON.stringify((await file360.Rete.storia()).slice(-1).map(x => x.stati))));
    ok(impronta === sha(dati), 'arrivato diverso');
    ok(Date.now() - t0 < 75000, 'arrivato troppo tardi: ' + Math.round((Date.now() - t0) / 1000) + ' s');
    ok((await pbx.evaluate(async () => (await file360.Rete.storia()).filter(x => x.testo === 'Dal telefono, fuori ufficio').length)) === 1, 'il messaggio è doppio nella conversazione di B');
    await pa.waitForFunction(() => /consegnato|visualizzato/.test(document.querySelector('.ch-m.out:last-child .ch-st')?.innerText || ''), null, { timeout: 45000 }).catch(async () => { throw new Error('A non vede «consegnato»: ' + await pa.evaluate(() => document.querySelector('.ch-m.out:last-child .ch-st')?.innerText)); });
    // il secondo file a quel computer va subito dalla cassetta, senza aspettare di nuovo il collegamento diretto
    const pf2 = path.join(dir, 'secondo.pdf'), dati2 = crypto.randomBytes(2e5); fs.writeFileSync(pf2, dati2);
    const t1 = Date.now();
    await pa.locator('.ch-comp input[type=file]').setInputFiles([pf2]); await pa.press('.ch-in', 'Enter');
    const ok2 = await aspetta(pbx, async () => (await file360.Rete.storia()).some(y => (y.files || []).some(f => f.nome === 'secondo.pdf' && f.stato === 'arrivato')), 45000);
    ok(ok2 && Date.now() - t1 < 20000, 'il secondo file non va subito dalla cassetta: ' + Math.round((Date.now() - t1) / 1000) + ' s');
  });
  await prova('cassetta dello studio: B ha file360 chiuso, A manda testo e file e spegne; B riapre e li riceve, A poi vede «consegnato»', async () => {
    if (process.env.SENZA_CASSETTA === '1') return;
    const pbx = ctxB.pages().find(p => !p.isClosed()) || await ctxB.newPage(); if (pbx.url() === 'about:blank') await pbx.goto(BASE + '/');
    await pbx.waitForFunction(() => typeof file360.Rete !== 'undefined' && file360.Rete.io, null, { timeout: 20000 }); const dB = await pbx.evaluate(() => file360.Rete.io);
    for (const p of ctxB.pages()) await p.close();
    await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForSelector('.ch-c', { timeout: 20000 });
    await pa.waitForFunction(d => file360.Rete.statoDi(file360.Rete.altri().find(m => m.d === d)) === 'spento', dB, { timeout: 60000 });
    await pa.locator(`.ch-c[data-g="${await pa.evaluate(d => [file360.Rete.io, d].sort().join(','), dB)}"]`).click(); await pa.waitForSelector('.ch-in');
    // (proprio di questo messaggio: anche quello di prima può essere ancora «nella cassetta», se B si è chiuso prima di salvarlo)
    const dir = tmp('cas-'), pf = path.join(dir, 'per-quando-torna.pdf'), dati = crypto.randomBytes(5.2e6); fs.writeFileSync(pf, dati);
    await pa.locator('.ch-comp input[type=file]').setInputFiles([pf]); await pa.fill('.ch-in', 'Te lo lascio nella cassetta'); await pa.press('.ch-in', 'Enter');
    await pa.waitForFunction(() => { const m = document.querySelector('.ch-m.out:last-child'); return /Te lo lascio/.test(m?.innerText) && /cassetta/.test(m.querySelector('.ch-st')?.innerText || ''); }, null, { timeout: 45000 }).catch(async () => { throw new Error('non è andato nella cassetta: ' + await pa.evaluate(async () => JSON.stringify((await file360.Rete.storia()).slice(-2).map(x => ({ t: x.testo, s: x.stati, f: x.files?.length, g: x.g.length })))) + ' | ' + await pa.evaluate(() => document.querySelector('.ch-log')?.lastElementChild?.outerHTML.slice(0, 300))); });
    for (const p of ctxA.pages()) await p.close();   // anche chi manda spegne
    const pb3 = await ctxB.newPage(), arrivi = []; pb3.on('download', d => arrivi.push(d)); pb3.on('pageerror', e => console.log('  errore pagina B3:', e.message));
    await pb3.goto(BASE + '/');
    const impronta = await aspetta(pb3, async () => { if (typeof file360.Rete === 'undefined' || !file360.Rete.storia) return null; const x = (await file360.Rete.storia()).find(y => (y.files || []).some(f => f.nome === 'per-quando-torna.pdf' && f.stato === 'arrivato')); if (!x) return null; const f = await file360.Rete.fileDa(x.id, 'per-quando-torna.pdf'); if (!f) return null; return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.file.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join(''); }, 90000);
    if (!impronta) console.log('  debug B:', await pb3.evaluate(async () => { const g = file360.Rete._g?.(); const r = await fetch('/api/cassetta/?op=stato').then(r => r.json()); let el = null; try { el = await fetch('/api/cassetta/?op=elenco&g=' + g + '&a=' + file360.Rete.io).then(r => r.text()); } catch (e) { el = e.message; } return JSON.stringify({ attiva: file360.Rete.attiva, stato: r, g, io: file360.Rete.io, membri: file360.Rete.membri.map(m => ({ d: m.d, pk: !!m.pk })), el: String(el).slice(0, 300) }); }));
    ok(impronta, 'il file della cassetta non è arrivato nella chat');
    ok(impronta === sha(dati), 'arrivato diverso');
    ok(arrivi.length === 0, 'il file della cassetta è finito da solo nel computer');
    ok(await pb3.evaluate(async () => (await file360.Rete.storia()).some(x => x.testo === 'Te lo lascio nella cassetta' && x.dir === 'in')), 'il testo non è nella conversazione di B');
    await pb3.waitForSelector('.ch-pill', { timeout: 8000 }).catch(() => { throw new Error('B non vede i messaggi nuovi'); });
    // si toglie dalla cassetta dopo averlo salvato, quindi un attimo dopo che si vede
    let piena = true; for (let i = 0; piena && i < 40; i++) { piena = (await (await fetch(BASE + '/__test/blob')).json()).some(x => x.p.startsWith('cassetta/') && x.p.includes('/' + dB + '/')); if (piena) await new Promise(r => setTimeout(r, 250)); }
    ok(!piena, 'la cassetta di B non si è svuotata');
    const pa3 = await ctxA.newPage(); await pa3.goto(BASE + '/passa-file/#rete');
    // «consegnato» (due spunte) o, se B l'ha già aperto, «visualizzato» (che vuol dire anche consegnato)
    await pa3.waitForFunction(() => /consegnato|visualizzato/.test(document.querySelector('.ch-m.out:last-child .ch-st')?.innerText || ''), null, { timeout: 45000 }).catch(async () => { throw new Error('A non vede «consegnato»: ' + await pa3.evaluate(async () => JSON.stringify([(await file360.Rete.storia()).slice(-1)[0]?.stati, (await file360.Rete.storia()).slice(-1)[0]?.visti, document.querySelector('.ch-m.out:last-child .ch-st')?.innerText, document.querySelectorAll('.ch-m.out').length]))); });
  });
  await prova('più studi sullo stesso dispositivo: rinomina, aggiungi un altro studio con il codice, passa dall’uno all’altro, esci e torni al primo', async () => {
    const ctx = await A.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage();
    p.on('pageerror', e => console.log('  errore pagina:', e.message));
    await p.goto(BASE + '/passa-file/#rete'); await p.waitForSelector('.rt-crea', { timeout: 30000 });
    ok(await p.locator('.ch-studi-torna').count() === 0, 'senza altri studi non deve proporre di tornarci');
    await p.click('.rt-crea'); await p.waitForSelector('.rt-codice .rt-cod');
    const mio = (await p.locator('.rt-codice .rt-cod').innerText()).trim();
    await p.locator('.rt-codice button', { hasText: 'Fatto' }).click();
    await p.waitForSelector('.ch-studio-b'); ok((await p.locator('.ch-studio-b h2').innerText()).trim() === 'Studio', 'nome iniziale: ' + await p.locator('.ch-studio-b h2').innerText());
    await p.click('.ch-studio-b'); await p.fill('.ch-studi-nome .input', 'Sede di Milano'); await p.locator('.ch-studi-nome button', { hasText: 'Rinomina' }).click();
    await p.waitForFunction(() => document.querySelector('.ch-studio-b h2')?.innerText.trim() === 'Sede di Milano', null, { timeout: 5000 }).catch(() => { throw new Error('il nome nuovo non si vede'); });
    await p.click('.ch-studio-b'); await p.click('.ch-studi-nuovo');
    await p.waitForSelector('.rt-in-cod', { timeout: 30000 });
    ok(/Sede di Milano/.test(await p.locator('.ch-studi-torna').innerText()), 'dal secondo studio manca «Torna a Sede di Milano»');
    await p.fill('.rt-in-cod', codice); await p.locator('.rt-card button', { hasText: 'Entra' }).click();
    await p.waitForSelector('.ch-studio-b', { timeout: 20000 });
    ok(await p.evaluate(c => file360.Rete.codice === c && file360.Rete.studi().length === 2, codice), 'il secondo studio non è quello del codice: ' + await p.evaluate(() => JSON.stringify(file360.Rete.studi().map(o => o.nome))));
    await p.click('.ch-studio-b'); await p.locator('.ch-studi-v', { hasText: 'Sede di Milano' }).click();
    await p.waitForFunction(() => document.querySelector('.ch-studio-b h2')?.innerText.trim() === 'Sede di Milano', null, { timeout: 30000 }).catch(() => { throw new Error('non è tornato a «Sede di Milano»'); });
    ok(await p.evaluate(c => file360.Rete.codice === c, mio), 'tornato al primo studio ma con il codice sbagliato');
    await p.click('.ch-studio-b'); await p.locator('.ch-studi-v', { hasText: 'Studio 2' }).click();
    await p.waitForFunction(c => window.file360?.Rete?.codice === c, codice, { timeout: 30000 });
    const altro = await p.evaluate(async () => (await file360.Rete.esci())?.nome);
    ok(altro === 'Sede di Milano', 'uscendo dal secondo studio non torna al primo: ' + altro);
    await p.reload(); await p.waitForFunction(c => window.file360?.Rete?.codice === c && window.file360.Rete.studi().length === 1, mio, { timeout: 30000 }).catch(() => { throw new Error('dopo l’uscita non riapre il primo studio'); });
    await ctx.close();
  });
  await A.close(); await B.close(); srv.kill();
  console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
