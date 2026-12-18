// Finestre dell'app installata: ogni file nella sua finestra, le finestre si conoscono e si passa dall'una all'altra.
// Il manifest apre ogni documento in una finestra sua (anche più file scelti insieme; immagini, audio, video e ZIP restano
// insieme). Con due finestre o più compare «Finestre» in alto, con il numero e l'elenco dei file; il titolo della finestra
// dice il file anche dentro uno strumento; «Nuova finestra» e «Dove apro il file?» creano finestre della stessa famiglia,
// che si portano davanti con un clic; quelle aperte da Esplora file lampeggiano nel titolo. Nel browser (non app) niente.
// Serve dist/sito (python3 build.py --sito) con test/csp_server.py.
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const { chromium } = require('playwright');
const ok = (c, m) => { if (!c) throw new Error(m); };
const FX = n => path.join(__dirname, '..', 'fixtures', n);

(async () => {
  const PORT = 9400 + Math.floor(Math.random() * 80), srv = spawn('python3', [path.join(__dirname, '..', 'csp_server.py'), String(PORT)], { stdio: 'ignore' });
  const URL0 = `http://localhost:${PORT}/`;
  await new Promise(r => setTimeout(r, 700));
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
  const errori = [];
  const contesto = async (app = true) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(a => { window.FILE360_RETE_PONTI = []; if (a) window.FILE360_COME_APP = true; try { localStorage.setItem('f360-onboard', '1'); localStorage.setItem('officina.novita', '9.9'); } catch { } }, app);
    ctx.on('page', p => { p.on('pageerror', e => errori.push(p.url() + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errori.push(m.text()); }); });
    return ctx;
  };
  const apri = async (ctx, url = URL0) => { const p = await ctx.newPage(); await p.goto(url); await p.waitForFunction(() => window.file360?.Finestre); return p; };
  const pdf = fs.readFileSync(FX('contratto.pdf')).toString('base64');
  const mostra = (p, nome = 'contratto.pdf') => p.evaluate(([b, n]) => file360.Apri.mostra([new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: 'application/pdf' })]), [pdf, nome]);
  const conta = p => p.locator('#finestre-btn:not([hidden]) .fn-n').innerText({ timeout: 8000 });

  await prova('manifest: un documento per finestra anche scegliendone più insieme; immagini, audio, video e ZIP insieme', async () => {
    const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'dist', 'sito', 'manifest.webmanifest'), 'utf8'));
    ok(m.launch_handler?.client_mode === 'navigate-new', 'client_mode ' + JSON.stringify(m.launch_handler));
    const tipo = mime => m.file_handlers.find(h => h.accept[mime]);
    for (const x of ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pkcs7-mime', 'text/plain'])
      ok(tipo(x)?.launch_type === 'multiple-clients', x + ': ' + tipo(x)?.launch_type);
    for (const x of ['image/jpeg', 'application/zip', 'video/mp4']) ok(tipo(x)?.launch_type === 'single-client', x + ': ' + tipo(x)?.launch_type);
  });

  const ctx = await contesto();
  let A, B, C;
  await prova('due finestre: «Finestre» compare in entrambe con 2, l’elenco dice quale file c’è in ognuna; titolo col nome del file', async () => {
    A = await apri(ctx);
    await A.waitForTimeout(400);
    ok(await A.locator('#finestre-btn:not([hidden])').count() === 0, 'con una finestra sola il pulsante si vede');
    B = await apri(ctx, URL0 + '?apri');
    await B.waitForFunction(() => typeof window.file360.Apri.mostra === 'function');
    await mostra(B, 'contratto-rossi.pdf');
    await B.waitForSelector('.av-pg .av-cv', { timeout: 30000 });
    ok(await conta(A) === '2' && await conta(B) === '2', 'conteggio ' + await conta(A) + ' / ' + await conta(B));
    ok(/^contratto-rossi\.pdf · file360$/.test(await B.title()), 'titolo di B: ' + await B.title());
    await A.locator('#finestre-btn').click();
    await A.waitForSelector('.fn-pop .fn-v');
    await A.waitForFunction(() => /contratto-rossi\.pdf/.test(document.querySelector('.fn-pop').textContent));
    const voci = await A.locator('.fn-pop .fn-v').allInnerTexts();
    ok(voci.length === 2 && /Questa finestra/.test(voci[0]) && /contratto-rossi\.pdf/.test(voci[1]), 'voci: ' + JSON.stringify(voci));
    ok(await A.locator('#finestre-btn').getAttribute('aria-expanded') === 'true', 'aria-expanded');
    // B è stata aperta a parte (come da Esplora file): non si porta davanti da qui, il suo titolo lampeggia e l'elenco lo spiega
    await A.locator('.fn-pop .fn-v.fn-lontana').click();
    await A.waitForSelector('.fn-nota');
    ok(/Alt\+Tab/.test(await A.locator('.fn-nota').innerText()), 'nota: ' + await A.locator('.fn-nota').innerText());
    await B.waitForFunction(() => document.title.startsWith('● '), null, { timeout: 3000 });
    ok(ctx.pages().length === 2, 'si è aperta una finestra in più: ' + ctx.pages().length);
    await A.keyboard.press('Escape');
    ok(await A.locator('.fn-pop').count() === 0, 'Esc non chiude l’elenco');
  });

  await prova('«Nuova finestra»: si apre una finestra della stessa famiglia; dall’elenco si torna davvero alla prima', async () => {
    await A.locator('#finestre-btn').click();
    const [nuova] = await Promise.all([ctx.waitForEvent('page'), A.locator('.fn-nuova').click()]);
    C = nuova; await C.waitForFunction(() => window.file360?.Finestre?._io());
    ok(await conta(C) === '3' && await conta(A) === '3', 'conteggio con tre finestre');
    const [ia, ic] = await Promise.all([A.evaluate(() => file360.Finestre._io()), C.evaluate(() => file360.Finestre._io())]);
    ok(ia.fam === ic.fam && ia.id !== ic.id, 'famiglie: ' + JSON.stringify([ia, ic]));
    await C.locator('#finestre-btn').click();
    await C.waitForSelector('.fn-pop .fn-v:not(.fn-lontana):not([disabled])');
    const prima = ctx.pages().length;
    await C.evaluate(() => { window.__aperte = 0; const o = window.open; window.open = (...a) => { const w = o.apply(window, a); window.__url = w && w.location.href; return w; }; });
    await C.locator('.fn-pop .fn-v:not(.fn-lontana):not([disabled])').first().click();
    ok(await C.locator('.fn-pop').count() === 0, 'l’elenco resta aperto dopo il passaggio');
    ok(ctx.pages().length === prima, 'si è aperta una finestra vuota invece di tornare alla prima');
    ok(await C.evaluate(() => window.__url) === A.url(), 'la finestra raggiunta non è la prima: ' + await C.evaluate(() => window.__url));
  });

  await prova('Ctrl+Alt+→ passa alla finestra successiva della famiglia (senza aprirne di vuote); l’elenco lo ricorda', async () => {
    await C.locator('#finestre-btn').click();
    await C.waitForSelector('.fn-pop .fn-tasti');
    ok(/Ctrl.*Alt.*→/.test(await C.locator('.fn-tasti').innerText()), 'manca il promemoria della scorciatoia');
    await C.keyboard.press('Escape');
    const prima = ctx.pages().length;
    await C.evaluate(() => { window.__url = null; });
    await C.keyboard.press('Control+Alt+ArrowRight');
    await C.waitForFunction(() => window.__url, null, { timeout: 3000 });
    ok(await C.evaluate(() => window.__url) === A.url(), 'la scorciatoia non porta alla prima finestra: ' + await C.evaluate(() => window.__url));
    ok(ctx.pages().length === prima, 'la scorciatoia ha aperto una finestra');
  });

  await prova('galleria del visore: un file passa in una finestra sua e lascia questa; gli altri restano', async () => {
    await C.evaluate(([b]) => { const f = n => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: 'application/pdf' }); file360.Apri.mostra([f('uno.pdf'), f('due.pdf')]); }, [pdf]);
    await C.waitForSelector('.av-tab .av-tw', { timeout: 20000 });
    ok(await C.locator('.av-tab .av-tw').count() === 2, 'pulsanti «finestra a sé»: ' + await C.locator('.av-tab .av-tw').count());
    const [E] = await Promise.all([ctx.waitForEvent('page'), C.locator('.av-tab').filter({ hasText: 'due.pdf' }).locator('.av-tw').click()]);
    await E.waitForFunction(() => /due\.pdf/.test(document.title), null, { timeout: 20000 });
    await C.waitForFunction(() => file360.Apri._stato().items.length === 1);
    ok((await C.evaluate(() => file360.Apri._stato().items.map(x => x.nome))).join() === 'uno.pdf', 'in questa finestra: ' + await C.evaluate(() => file360.Apri._stato().items.map(x => x.nome).join()));
    await E.close();
    await A.waitForFunction(() => document.querySelector('#finestre-btn .fn-n')?.textContent === '3', null, { timeout: 5000 });
  });

  await prova('home con un documento aperto e un file nuovo: «Dove apro il file?» → nuova finestra con il file; la prima tiene il suo', async () => {
    await A.evaluate(([b]) => file360.Flow.homeAdd([new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'primo.pdf', { type: 'application/pdf' })]), [pdf]);
    await A.waitForFunction(() => file360.Flow.state()?.name === 'primo.pdf', null, { timeout: 20000 });
    await A.evaluate(([b]) => { file360.Flow.homeAdd([new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'secondo.pdf', { type: 'application/pdf' })]); }, [pdf]);
    await A.waitForSelector('.modal .fn-dove-nuova', { timeout: 10000 });
    ok(/primo\.pdf/.test(await A.locator('.modal').innerText()) && /secondo\.pdf/.test(await A.locator('.modal').innerText()), 'testo: ' + await A.locator('.modal').innerText());
    const [D] = await Promise.all([ctx.waitForEvent('page'), A.locator('.modal .fn-dove-nuova').click()]);
    await D.waitForFunction(() => window.file360?.Finestre, null, { timeout: 15000 });
    await D.waitForFunction(() => /secondo\.pdf/.test(document.title), null, { timeout: 20000 });
    ok(await A.evaluate(() => file360.Flow.state()?.name) === 'primo.pdf', 'la prima finestra ha perso il suo documento');
    const [ia, id] = await Promise.all([A.evaluate(() => file360.Finestre._io()), D.evaluate(() => file360.Finestre._io())]);
    ok(ia.fam === id.fam, 'la finestra nuova non è della stessa famiglia');
    ok(await conta(A) === '4', 'conteggio con quattro finestre: ' + await conta(A));
    // dentro uno strumento il titolo della finestra dice ancora il file (barra delle applicazioni, Alt+Tab)
    await A.evaluate(() => file360.nav('modifica'));
    await A.waitForFunction(() => /^primo\.pdf · Modifica · file360$/.test(document.title), null, { timeout: 15000 }).catch(async () => { throw new Error('titolo nello strumento: ' + await A.title()); });
    await A.locator('#finestre-btn').click();
    await A.waitForSelector('.fn-pop .fn-io');
    await A.screenshot({ path: path.join(require('os').tmpdir(), 'f360-finestre.png') });
    ok(/In Modifica|Questa finestra/.test(await A.locator('.fn-pop').innerText()), 'elenco: ' + await A.locator('.fn-pop').innerText());
    await A.keyboard.press('Escape');
    await D.close();
  });

  await prova('una finestra chiusa esce dall’elenco; con una sola finestra il pulsante sparisce', async () => {
    await C.close();
    await A.waitForFunction(() => document.querySelector('#finestre-btn .fn-n')?.textContent === '2', null, { timeout: 5000 });
    await B.close();
    await A.waitForFunction(() => document.querySelector('#finestre-btn')?.hidden, null, { timeout: 5000 });
  });
  await ctx.close();

  await prova('nel browser (non come app) niente pulsante e nessuna domanda: tutto come prima', async () => {
    const c2 = await contesto(false);
    const p1 = await apri(c2), p2 = await apri(c2);
    await p2.waitForTimeout(600);
    ok(await p1.locator('#finestre-btn').count() === 0 && await p2.locator('#finestre-btn').count() === 0, 'il pulsante c’è anche nel browser');
    ok(!(await p1.evaluate(() => file360.Finestre.attive())), 'le finestre sono attive nel browser');
    await c2.close();
  });

  ok(!errori.length || (console.log('  errori nella console:\n   ' + errori.join('\n   ')), false) || true, '');
  if (errori.length) fallito++;
  await b.close(); srv.kill();
  console.log(fallito ? `\n${fallito} prove fallite` : '\ntutti verdi');
  process.exit(fallito ? 1 : 0);
})();
