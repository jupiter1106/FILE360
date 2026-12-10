// «Dal telefono»: il telefono fa da scanner per il computer. Due browser separati (il telefono con una fotocamera
// finta che inquadra fogli inventati), un servizio MQTT locale al posto di quelli pubblici, nessuna rete esterna.
// Si controlla ciò che la persona vede e riceve: abbinamento senza link, scatto automatico, PDF raddrizzato
// nello strumento, documento d'identità su un A4, richiesta immediata col collegamento aperto, chiamata a un
// telefono già abbinato; e che dal servizio passino solo pochi byte cifrati (mai le foto, mai l'indirizzo in chiaro).
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const { chromium, open } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const { ponteMqtt } = await import(path.join(__dirname, '..', 'mqtt_ws.mjs'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f360-tel-')), cam = path.join(dir, 'fogli.y4m');
  execFileSync('python3', [path.join(__dirname, '..', 'make_cam.py'), cam]);
  const passati = [];   // ciò che attraversa il servizio MQTT
  const srv = http.createServer((q, r) => { r.writeHead(404); r.end(); });
  const broker = ponteMqtt(srv, '/mqtt', { spia: (topic, payload, retain) => passati.push({ topic, n: payload.length, testo: payload.toString('latin1'), retain }) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PONTI = [`ws://127.0.0.1:${srv.address().port}/mqtt`];
  const b = await chromium.launch();
  const b2 = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + cam] });
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); } catch (e) { fallito++; console.log(`✗ ${nome}\n   ${e.message.split('\n')[0]}`); } };
  const conPonti = async (page, ctx) => { await ctx.addInitScript(p => { window.FILE360_RETE_PONTI = p; }, PONTI); await page.evaluate(p => { window.FILE360_RETE_PONTI = p; }, PONTI); };

  await prova('motore: il foglio si trova (anche ruotato o in prospettiva), il tavolo vuoto no; la nitidezza distingue il mosso', async () => {
    const { page, ctx } = await open(b, 'desk1440');
    const r = await page.evaluate(async () => {
      await file360.carica('Telefono');
      const scena = (pts, { sfondo = '#5a4632', carta = '#f4f2ec', sfoca = 0 } = {}) => {
        const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const g = c.getContext('2d');
        g.fillStyle = sfondo; g.fillRect(0, 0, c.width, c.height);
        if (pts) { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * c.width, y * c.height) : g.moveTo(x * c.width, y * c.height)); g.closePath(); g.fillStyle = carta; g.fill(); g.save(); g.clip(); g.fillStyle = '#333'; for (let y = 0; y < c.height; y += 14) g.fillRect(0, y, c.width * (0.6 + (y % 5) / 12), 4); g.restore(); }
        const w = 144, hh = 192, s = document.createElement('canvas'); s.width = w; s.height = hh; const sg = s.getContext('2d'); if (sfoca) sg.filter = `blur(${sfoca}px)`; sg.drawImage(c, 0, 0, w, hh);
        const d = sg.getImageData(0, 0, w, hh).data, gr = new Uint8Array(w * hh); for (let i = 0, j = 0; i < gr.length; i++, j += 4) gr[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
        return { gr, w, hh };
      };
      const casi = { dritto: [[.15, .12], [.85, .12], [.85, .88], [.15, .88]], prospettiva: [[.25, .15], [.75, .17], [.9, .9], [.08, .86]], ruotato: [[.3, .1], [.88, .25], [.7, .9], [.12, .75]] };
      const out = {};
      for (const [k, pts] of Object.entries(casi)) { const s = scena(pts), q = file360.Telefono._t.rileva(s.gr, s.w, s.hh).quad; out[k] = q ? Math.max(...q.map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))) : null; }
      const v = scena(null); out.vuoto = file360.Telefono._t.rileva(v.gr, v.w, v.hh).quad ? 'trovato' : 'niente';
      const n = scena(casi.dritto), m = scena(casi.dritto, { sfoca: 2 });
      out.nitido = file360.Telefono._t.nitidezza(n.gr, n.w, n.hh); out.mosso = file360.Telefono._t.nitidezza(m.gr, m.w, m.hh);
      return out;
    });
    for (const k of ['dritto', 'prospettiva', 'ruotato']) ok(r[k] !== null && r[k] < 0.04, `${k}: angoli del foglio sbagliati (${r[k]})`);
    await ctx.close(); ok(r.vuoto === 'niente', 'sul tavolo vuoto vede un foglio');
    ok(r.nitido > r.mosso * 2, `nitidezza: ${r.nitido} contro ${r.mosso} sul mosso`);
  });

  await prova('motore: Libro divide in due pagine, Foto resta identica, Documento sta su un A4 a grandezza vera, Scontrino alla sua misura, la rotazione gira davvero', async () => {
    const { page, ctx } = await open(b, 'desk1440');
    const r = await page.evaluate(async () => {
      await file360.carica('Telefono'); await file360.carica.tutti();
      const img = async (W, H, pts) => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, W, H); g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H)); g.closePath(); g.fillStyle = '#f2f0ea'; g.fill(); g.save(); g.clip(); g.fillStyle = '#333'; for (let y = 0; y < H; y += 18) g.fillRect(0, y, W * .8, 5); g.restore(); return new File([await c.convertToBlob({ type: 'image/jpeg', quality: .92 })], 'x.jpg', { type: 'image/jpeg' }); };
      const rac = async (voci, colore = 'color') => { const R = new file360.Telefono._t.Raccolta({ colore }); for (const [f, meta] of voci) R.aggiungi(f, meta); while (!R.pronte) await new Promise(r => setTimeout(r, 100)); return R; };
      const pagine = async f => (await (await file360.librerie('pdflib')).PDFDocument.load(await f.arrayBuffer())).getPages().map(p => p.getSize()).map(s => [Math.round(s.width), Math.round(s.height)]);
      const out = {};
      const libro = await rac([[await img(2000, 1300, [[.05, .08], [.95, .08], [.95, .92], [.05, .92]]), { modo: 'libro', n: 1 }]]);
      out.libro = libro.elenco().map(x => x.w > x.hh ? 'orizz' : 'vert');
      const foto = await img(1600, 1200, [[.2, .2], [.8, .2], [.8, .8], [.2, .8]]);
      const rf = await rac([[foto, { modo: 'foto', n: 1 }]]); const fb = new Uint8Array(await rf.elenco()[0].blob.arrayBuffer()), ob = new Uint8Array(await foto.arrayBuffer());
      out.fotoIdentica = fb.length === ob.length && fb.every((x, i) => x === ob[i]);
      const doc = await rac([[await img(1600, 1200, [[.2, .25], [.8, .25], [.8, .75], [.2, .75]]), { modo: 'documento', lato: 'fronte', n: 1 }], [await img(1600, 1200, [[.22, .27], [.78, .27], [.78, .73], [.22, .73]]), { modo: 'documento', lato: 'retro', n: 2 }]]);
      out.documento = await pagine(await file360.Telefono._t.inPdf(doc));
      const sc = await rac([[await img(900, 1600, [[.38, .04], [.62, .04], [.62, .96], [.38, .96]]), { modo: 'scontrino', n: 1 }]]);
      out.scontrino = await pagine(await file360.Telefono._t.inPdf(sc));
      const pg = await rac([[await img(1200, 1600, [[.1, .08], [.9, .08], [.9, .92], [.1, .92]]), { modo: 'pagine', n: 1 }]]);
      out.a4 = await pagine(await file360.Telefono._t.inPdf(pg));
      pg.gira(pg.pag[0]); const [im] = await file360.Telefono._t.inImmagini(pg), bm = await createImageBitmap(im); out.girata = bm.width > bm.height;
      return out;
    });
    await ctx.close(); ok(r.libro.length === 2 && r.libro.every(x => x === 'vert'), 'Libro: ' + JSON.stringify(r.libro));
    ok(r.fotoIdentica, 'Foto: il file non arriva com’è');
    ok(r.documento.length === 1 && r.documento[0][0] === 595 && r.documento[0][1] === 842, 'Documento: ' + JSON.stringify(r.documento));
    ok(r.scontrino.length === 1 && r.scontrino[0][1] > r.scontrino[0][0] * 2.2, 'Scontrino non lungo e stretto: ' + JSON.stringify(r.scontrino));
    ok(JSON.stringify(r.a4) === '[[595,842]]', 'Pagine: non A4 verticale ' + JSON.stringify(r.a4));
    ok(r.girata, 'la rotazione non gira l’immagine');
  });

  const { page: pc, ctx: cpc } = await open(b, 'desk1440'); await conPonti(pc, cpc);
  const { page: tel, ctx: ctel } = await open(b2, 'iphoneSE'); await ctel.grantPermissions(['camera']); await conPonti(tel, ctel);
  const APP = pc.url().split('#')[0];
  const chiedi = o => pc.evaluate(async o => { window.__avviso = ''; new MutationObserver(() => { const a = document.querySelector('.tf-avviso'); if (a && a.textContent) window.__avviso = a.textContent; }).observe(document.body, { subtree: true, childList: true, characterData: true }); await file360.carica('Telefono'); window.__file = null; file360.Telefono.chiedi('scan', o).then(f => { window.__file = f || []; }); }, o);
  const pdfPagine = () => pc.evaluate(async () => (await (await file360.librerie('pdflib')).PDFDocument.load(await window.__file[0].arrayBuffer())).getPages().map(p => p.getSize()).map(s => [Math.round(s.width), Math.round(s.height)]));

  await prova('Unisci › «Scansiona col telefono»: il telefono nuovo inquadra il QR e si abbina senza link; scatta da solo un foglio dopo l’altro; il PDF arriva nello strumento', async () => {
    await pc.evaluate(() => { location.hash = 'unisci'; }); await pc.waitForSelector('.dz-tel');
    await pc.locator('.dz-tel').click(); await pc.waitForSelector('.tf-qr svg', { timeout: 20000 });
    const url = await pc.getAttribute('.tf-qr', 'data-url'); ok(/#c=/.test(url) && url.length < 220, 'QR strano: ' + url.length);
    const t0 = Date.now();
    await tel.goto(APP + '#' + url.split('#')[1]); await tel.waitForSelector('.tf-chiede', { timeout: 30000 });
    ok(Date.now() - t0 < 15000, 'abbinamento lento: ' + (Date.now() - t0) + ' ms');
    ok(!(await tel.locator('.pa-abb-link:visible').count()), 'il telefono chiede ancora di copiare il link');
    await pc.waitForSelector('.pa-conf', { timeout: 10000 });
    const sas = await pc.locator('.pa-conf').innerText(); ok(/\d\d-\d\d/.test(sas), 'manca il codice di controllo: ' + sas);
    await tel.locator('.tf-chiede .btn.primary').click(); await tel.waitForSelector('.tf-scanner video', { timeout: 10000 });
    const t1 = Date.now();
    await pc.waitForSelector('.tf-pag', { timeout: 30000 }); ok(Date.now() - t1 < 12000, 'primo scatto lento: ' + (Date.now() - t1) + ' ms');
    await pc.waitForFunction(() => document.querySelectorAll('.tf-pag').length >= 2, null, { timeout: 40000 });
    await pc.waitForFunction(() => !document.querySelector('.tf-pag.lavoro'), null, { timeout: 30000 });
    const n = await pc.locator('.tf-pag').count();
    ok(await tel.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'lo scanner scorre in orizzontale');
    await tel.locator('.tf-fine').click(); await tel.waitForSelector('.tf-fatto', { timeout: 10000 });
    await pc.waitForSelector('.tf-finestra', { state: 'detached', timeout: 30000 });
    await pc.waitForFunction(() => /Scansione/.test(document.querySelector('.tool')?.innerText || ''), null, { timeout: 15000 });
    const pdfs = await pc.evaluate(() => [...document.querySelectorAll('.tool *')].filter(e => !e.children.length && /^Scansione .*\.pdf$/.test(e.textContent.trim())).length);
    ok(pdfs >= 1, 'il PDF della scansione non è tra i file di Unisci');
    ok(n >= 2, 'pagine arrivate: ' + n);
    ok(pc.errs.length === 0 && tel.errs.length === 0, [...pc.errs, ...tel.errs].join(' | '));
  });

  await prova('Documento: fronte e retro diventano una pagina A4; con il collegamento aperto la richiesta successiva arriva subito, senza QR; «Non ora» lascia «Riapri sul telefono»', async () => {
    await tel.locator('.tf-fatto .btn.primary').click().catch(() => { });
    let t0 = Date.now(); await chiedi({ per: 'Prova' });
    await tel.waitForSelector('.tf-chiede', { timeout: 10000 }); ok(Date.now() - t0 < 3000, 'richiesta lenta col collegamento aperto: ' + (Date.now() - t0) + ' ms');
    ok(!(await pc.locator('.tf-qr').count()), 'mostra il QR anche se il telefono è collegato');
    await tel.locator('.tf-chiede .btn.primary').click(); await tel.waitForSelector('.tf-scanner video');
    await tel.locator('.tf-modo[data-m=documento]').click();
    await pc.waitForFunction(() => document.querySelectorAll('.tf-pag').length >= 2, null, { timeout: 40000 });
    const etichette = (await pc.locator('.tf-pag figcaption').allInnerTexts()).join(' ');
    ok(/fronte/i.test(etichette) && /retro/i.test(etichette), 'etichette fronte/retro: ' + etichette);
    await tel.locator('.tf-fine').click();
    await pc.waitForFunction(() => window.__file, null, { timeout: 30000 });
    ok(JSON.stringify(await pdfPagine()) === '[[595,842]]', 'documento: ' + JSON.stringify(await pdfPagine()));
    await tel.locator('.tf-fatto .btn.primary').click();
    t0 = Date.now(); await chiedi({ per: 'Seconda', uscita: 'img' });
    await tel.waitForSelector('.tf-chiede', { timeout: 10000 });
    await tel.locator('.tf-chiede .btn.ghost').click();
    await pc.waitForSelector('.tf-stato button', { timeout: 10000 });
    ok(/Riapri sul telefono/.test(await pc.locator('.tf-stato button').innerText()), 'dopo «Non ora» manca «Riapri sul telefono»');
    await pc.keyboard.press('Escape'); await pc.waitForSelector('.tf-finestra', { state: 'detached', timeout: 5000 });
    ok(pc.errs.length === 0 && tel.errs.length === 0, [...pc.errs, ...tel.errs].join(' | '));
  });

  await prova('chiamata: il telefono già abbinato, con file360 aperto, sente la richiesta del computer e si collega da solo (anche abbinato in questa stessa visita, senza ricaricare)', async () => {
    await tel.evaluate(() => file360.PassaSessione.canale?.chiudi()); await pc.waitForTimeout(1500);
    await tel.waitForSelector('.pa-big', { timeout: 20000 });
    const ts = Date.now(); await chiedi({ per: 'Subito' });
    await tel.waitForSelector('.tf-chiede', { timeout: 30000 }); ok(Date.now() - ts < 20000, 'chiamata senza ricaricare lenta: ' + (Date.now() - ts) + ' ms');
    await tel.locator('.tf-chiede .btn.ghost').click(); await pc.keyboard.press('Escape'); await pc.waitForSelector('.tf-finestra', { state: 'detached', timeout: 5000 });
    await tel.evaluate(() => file360.PassaSessione.canale?.chiudi()); await pc.waitForTimeout(1500);
    await tel.goto(APP + '?r=1#passa'); await tel.waitForSelector('.pa-big', { timeout: 20000 }); await tel.waitForTimeout(3500);
    ok(await tel.evaluate(() => localStorage.getItem('file360-tel') === '1'), 'il telefono non si ricorda di essere abbinato');
    const t0 = Date.now(); await chiedi({ per: 'Chiamata' });
    await tel.waitForSelector('.tf-chiede', { timeout: 30000 });
    ok(Date.now() - t0 < 20000, 'chiamata lenta: ' + (Date.now() - t0) + ' ms');
    const avv = await pc.evaluate(() => window.__avviso); ok(/Ho avvisato|collegamento in corso/.test(avv), 'il computer non dice che sta chiamando il telefono: ' + avv);
    await tel.locator('.tf-chiede .btn.ghost').click(); await pc.keyboard.press('Escape');
    ok(pc.errs.length === 0 && tel.errs.length === 0, [...pc.errs, ...tel.errs].join(' | '));
  });

  await prova('firma col telefono: «La tua firma» › «Col telefono»; la firma compare sul computer mentre si firma, «Fatto» la consegna nitida e trasparente; annulla tratto e Cancella; in orizzontale il foglio resta 2:1 e dentro lo schermo', async () => {
    await tel.goto(APP + '#'); await tel.waitForTimeout(500);
    await pc.evaluate(() => file360.PassaSessione.canale?.chiudi()); await pc.waitForTimeout(800);
    await pc.evaluate(async () => { await file360.carica('FillKit'); window.__sig = undefined; file360.FillKit.signatureDialog().then(u => { window.__sig = u; }); });
    await pc.waitForSelector('.sig-body'); await pc.locator('.seg button', { hasText: 'Col telefono' }).click();
    await pc.waitForSelector('.sig-tel .tf-qr svg', { timeout: 20000 });
    ok(/firma elettronica semplice/.test(await pc.locator('.sig-nota').innerText()), 'manca la nota sul valore della firma');
    await tel.goto(APP + '#' + (await pc.getAttribute('.sig-tel .tf-qr', 'data-url')).split('#')[1]);
    await tel.waitForSelector('.tf-chiede', { timeout: 30000 });
    ok(/firma/.test(await tel.locator('.tf-chiede h2').innerText()), 'la richiesta sul telefono non parla di firma');
    await tel.locator('.tf-chiede .btn.primary').click(); await tel.waitForSelector('.tf-firma-tela'); await tel.waitForTimeout(300);
    const dentro = async () => tel.evaluate(() => { const r = document.querySelector('.tf-firma-foglio').getBoundingClientRect(); return { ar: r.width / r.height, ok: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5 }; });
    let d = await dentro(); ok(d.ok && Math.abs(d.ar - 2) < 0.02, 'foglio in verticale: ' + JSON.stringify(d));
    const r = await tel.locator('.tf-firma-tela').boundingBox();
    const tratto = async pts => { const P = pts.map(([x, y]) => [r.x + x * r.width, r.y + y * r.height]); await tel.mouse.move(...P[0]); await tel.mouse.down(); for (const p of P.slice(1)) await tel.mouse.move(...p, { steps: 4 }); await tel.mouse.up(); };
    const onda = []; for (let i = 0; i <= 30; i++) onda.push([0.1 + i * 0.022, 0.6 - Math.sin(i / 3) * 0.18]);
    await tratto(onda);
    await pc.waitForFunction(() => !document.querySelector('.tf-fpc-foglio.vuoto'), null, { timeout: 5000 });
    // un tratto che esce dal foglio (il dito scende fino in fondo allo schermo) arriva lo stesso, fermato al bordo
    const inchiostro = () => pc.evaluate(() => { const c = document.querySelector('.tf-fpc-tela'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
    // (e non blocca i tratti dopo: il computer scarta un messaggio con punti fuori dai limiti)
    await tratto([[0.6, 0.5], [0.62, (660 - r.y) / r.height]]); await pc.waitForTimeout(400); const dopoFuori = await inchiostro();
    await tratto([[0.15, 0.15], [0.3, 0.2]]); await pc.waitForTimeout(400);
    ok(await inchiostro() > dopoFuori + 100, 'dopo un tratto uscito dal foglio la firma non arriva più sul computer');
    for (let k = 0; k < 2; k++) await tel.locator('.tf-firma .tf-tb[aria-label="Togli l’ultimo tratto"]').click();
    await tratto([[0.75, 0.3], [0.8, 0.7]]);
    await tel.locator('.tf-firma .tf-tb[aria-label="Togli l’ultimo tratto"]').click();
    await tratto([[0.72, 0.35], [0.8, 0.7], [0.88, 0.4]]);
    await pc.waitForTimeout(400);
    const inchiostroPc = await pc.evaluate(() => { const c = document.querySelector('.tf-fpc-tela'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
    ok(inchiostroPc > 500, 'l’anteprima sul computer è vuota');
    await tel.setViewportSize({ width: 667, height: 375 }); await tel.waitForTimeout(400);
    d = await dentro(); ok(d.ok && Math.abs(d.ar - 2) < 0.02, 'foglio in orizzontale: ' + JSON.stringify(d));
    await tel.locator('.tf-firma-ok').click();
    await pc.waitForFunction(() => window.__sig !== undefined, null, { timeout: 10000 });
    const info = await pc.evaluate(async () => { const u = window.__sig; if (!u) return null; const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let t = 0; for (let i = 3; i < d.length; i += 4) if (d[i] === 0) t++; return { w: im.width, h: im.height, trasparente: t / (d.length / 4), salvata: JSON.parse(localStorage.getItem('officina-firme') || '[]').includes(u) }; });
    ok(info && info.w > 1000, 'firma piccola: ' + JSON.stringify(info));
    ok(info.trasparente > 0.8, 'sfondo non trasparente: ' + info.trasparente);
    ok(info.salvata, 'la firma non è tra le salvate («Ricorda» attivo)');
    ok(!(await pc.$('.sig-body')), 'la finestra della firma non si chiude');
    await tel.waitForSelector('.tf-firma .tf-fatto', { timeout: 3000 });
    await tel.setViewportSize({ width: 375, height: 667 });
    ok(pc.errs.length === 0 && tel.errs.length === 0, [...pc.errs, ...tel.errs].join(' | '));
  });

  await prova('firma: chiudere sul telefono lascia «Riapri sul telefono»; chiudere la finestra sul computer chiude il foglio sul telefono; sul telefono la scheda non c’è', async () => {
    await pc.evaluate(() => { window.__sig = undefined; file360.FillKit.signatureDialog().then(u => { window.__sig = u; }); });
    await pc.waitForSelector('.sig-body'); await pc.locator('.seg button', { hasText: 'Col telefono' }).click();
    await tel.waitForSelector('.tf-chiede', { timeout: 10000 }); await tel.locator('.tf-chiede .btn.primary').click(); await tel.waitForSelector('.tf-firma-tela');
    await tel.locator('.tf-firma .tf-tb[aria-label="Chiudi senza firmare"]').click();
    await pc.waitForSelector('.tf-fpc .tf-stato button', { timeout: 10000 });
    ok(/Riapri sul telefono/.test(await pc.locator('.tf-fpc .tf-stato button').innerText()), 'manca «Riapri sul telefono»');
    await pc.locator('.tf-fpc .tf-stato button').click(); await tel.waitForSelector('.tf-chiede', { timeout: 10000 }); await tel.locator('.tf-chiede .btn.primary').click(); await tel.waitForSelector('.tf-firma-tela');
    await pc.keyboard.press('Escape'); await pc.waitForFunction(() => window.__sig === null, null, { timeout: 5000 });
    await tel.waitForSelector('.tf-firma', { state: 'detached', timeout: 10000 });
    // telefono che si scollega a firma iniziata: la firma arrivata resta utilizzabile, «Collega di nuovo» rimostra il QR
    await pc.evaluate(() => { window.__sig = undefined; file360.FillKit.signatureDialog().then(u => { window.__sig = u; }); });
    await pc.waitForSelector('.sig-body'); await pc.locator('.modal .seg button', { hasText: 'Col telefono' }).click();
    await tel.waitForSelector('.tf-chiede', { timeout: 10000 }); await tel.locator('.tf-chiede .btn.primary').click(); await tel.waitForSelector('.tf-firma-tela'); await tel.waitForTimeout(300);
    const rr = await tel.locator('.tf-firma-tela').boundingBox();
    await tel.mouse.move(rr.x + rr.width * 0.2, rr.y + rr.height * 0.5); await tel.mouse.down(); await tel.mouse.move(rr.x + rr.width * 0.7, rr.y + rr.height * 0.4, { steps: 8 }); await tel.mouse.up();
    await pc.waitForFunction(() => !document.querySelector('.tf-fpc-foglio.vuoto'), null, { timeout: 5000 });
    await tel.evaluate(() => file360.PassaSessione.canale?.chiudi());
    await pc.waitForSelector('.tf-fpc .tf-stato button:has-text("Collega di nuovo")', { timeout: 10000 });
    ok(!(await pc.locator('.tf-fpc-azioni .btn.primary').isDisabled()), '«Usa questa firma» spento dopo lo scollegamento');
    // il telefono è abbinato e ha file360 aperto: la chiamata lo ricollega da solo, la firma arrivata resta e la richiesta torna sul telefono
    await pc.locator('.tf-fpc .tf-stato button:has-text("Collega di nuovo")').click();
    await tel.waitForSelector('.tf-chiede', { timeout: 30000 });
    await pc.waitForFunction(() => /collegato/.test(document.querySelector('.tf-fpc .tf-stato')?.innerText || '') && !document.querySelector('.tf-fpc-foglio.vuoto'), null, { timeout: 10000 });
    await tel.locator('.tf-chiede .btn.ghost').click();
    await pc.keyboard.press('Escape'); await pc.waitForFunction(() => window.__sig === null, null, { timeout: 5000 });
    const { page: mt } = await open(b, 'iphoneSE');
    const schede = await mt.evaluate(async () => { await file360.carica('FillKit'); file360.FillKit.signatureDialog(); await new Promise(r => setTimeout(r, 300)); return [...document.querySelectorAll('.modal .seg button')].map(b => b.textContent); });
    ok(schede.length && !schede.includes('Col telefono'), 'sul telefono compare «Col telefono»: ' + schede.join(', '));
    ok(pc.errs.length === 0 && tel.errs.length === 0 && mt.errs.length === 0, [...pc.errs, ...tel.errs, ...mt.errs].join(' | '));
  });

  await prova('privacy: dal servizio di incontro passano solo pochi messaggi cifrati, nessuna foto e nessun indirizzo in chiaro; alla fine non resta niente di conservato', async () => {
    await pc.waitForTimeout(2000);
    const tot = passati.reduce((s, x) => s + x.n, 0), max = Math.max(...passati.map(x => x.n));
    ok(passati.length > 0, 'il servizio non è stato usato (la prova non prova niente)');
    ok(max < 4096 && tot < 200000, `troppi dati sul servizio: ${tot} byte, messaggio più grande ${max}`);
    ok(passati.every(x => !/http|#c=|chiama|coppia|Scansione|\.jpg/i.test(x.testo)), 'un messaggio passa in chiaro');
    ok(passati.every(x => /^f360t\//.test(x.topic)), 'argomenti fuori dallo spazio previsto');
    const restano = [...broker.ritenuti.keys()].filter(k => k.startsWith('f360t/'));
    ok(restano.length === 0, 'messaggi conservati rimasti: ' + restano.length);
  });

  await prova('ricerca rapida: «Scansiona col telefono» apre la stessa finestra; sul telefono non c’è (è lui lo scanner)', async () => {
    const { page } = await open(b, 'desk1440');
    await page.keyboard.press('Control+k'); await page.waitForSelector('.cmd-list'); await page.keyboard.type('scansiona col telefono'); await page.waitForTimeout(300);
    await page.locator('#cmd-option-act\\:telefono').click(); await page.waitForSelector('.tf-finestra', { timeout: 15000 });
    await page.keyboard.press('Escape'); await page.waitForSelector('.tf-finestra', { state: 'detached', timeout: 5000 });
    const { page: m } = await open(b, 'iphoneSE');
    await m.evaluate(() => { location.hash = 'unisci'; }); await m.waitForSelector('.tool .btn-run, .tool input[type=file]', { state: 'attached', timeout: 15000 });
    ok(!(await m.locator('.dz-tel').count()), 'sul telefono compare «Scansiona col telefono»');
    ok(page.errs.length === 0 && m.errs.length === 0, [...page.errs, ...m.errs].join(' | '));
  });

  await b.close(); await b2.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(fallito ? `${fallito} prove fallite` : 'tutti verdi');
  process.exit(fallito ? 1 : 0);
})();
