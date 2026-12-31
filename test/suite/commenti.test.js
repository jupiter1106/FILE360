// Commenti già nel file (src/office/commenti.js e commenti/): un PDF commentato in un altro programma si apre in «Commenti e
// note» con tutti i suoi commenti, che si cambiano, si tolgono e ricevono risposta. Si controlla il file che ne esce: la
// risposta è legata al commento (IRT, come la scrive Acrobat), il testo con gli stili di prima non resta, un commento tolto se ne
// va con finestrella, risposte e stati, quelli bloccati restano com'erano, e sulla pagina si vede il risultato. Anche su
// pagine girate, e al telefono i pulsanti dei commenti stanno su una riga sola. Nessun errore in console.
const { diventa, quando, chromium, open, openTool, closeAll } = require('../lib');
const fs = require('fs'), os = require('os'), path = require('path');
const ok = (c, m) => { if (!c) throw new Error(m); };
const { PDFDocument, PDFHexString, PDFString, PDFName, degrees } = require('pdf-lib');

// un documento con i commenti come li scrive Acrobat (nomi inventati); giro: rotazione delle pagine
async function commentato(giro = 0) {
  const pdf = await PDFDocument.load(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'contratto.pdf'))), c = pdf.context, p = pdf.getPage(0);
  const T = s => PDFHexString.fromText(s), S = s => PDFString.of(s), d = { T: T('Anna Verdi'), P: p.ref, M: S('D:20261201093000'), CreationDate: S('D:20261201093000') };
  if (giro) pdf.getPages().forEach(x => x.setRotation(degrees(giro)));
  const nota = c.nextRef(), pop = c.nextRef();
  c.assign(nota, c.obj({ Type: 'Annot', Subtype: 'Text', Rect: [400, 700, 420, 720], C: [1, 0.82, 0], F: 28, Name: 'Comment', Contents: T('Il prezzo va rivisto'), RC: T('<?xml version="1.0"?><body><p>Il prezzo va rivisto</p></body>'), NM: S('a-1'), Popup: pop, ...d }));
  c.assign(pop, c.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [430, 600, 600, 700], Parent: nota, F: 28 }));
  const risp = c.register(c.obj({ Type: 'Annot', Subtype: 'Text', Rect: [400, 700, 420, 720], F: 30, Contents: T('Sono d’accordo'), NM: S('a-2'), IRT: nota, ...d, T: T('Luca Neri') }));
  const stato = c.register(c.obj({ Type: 'Annot', Subtype: 'Text', Rect: [400, 700, 420, 720], F: 30, Contents: T('Accettato da Luca'), State: T('Accepted'), StateModel: T('Review'), IRT: nota, ...d }));
  const riga = c.register(c.obj({ Type: 'Annot', Subtype: 'Highlight', Rect: [58, 755, 330, 775], QuadPoints: [58, 775, 330, 775, 58, 755, 330, 755], C: [1, 1, 0], F: 4, ...d }));
  const libero = c.register(c.obj({ Type: 'Annot', Subtype: 'FreeText', Rotate: giro, Rect: giro % 180 ? [300, 300, 330, 420] : [300, 300, 420, 330], C: [1, 1, 0.8], F: 4, Contents: T('Aggiungere la penale'), RC: T('<body>Aggiungere la penale</body>'), DA: S('0.1 0.2 0.8 rg /Helv 12 Tf'), NM: S('a-4'), ...d }));
  const fermo = c.register(c.obj({ Type: 'Annot', Subtype: 'Square', Rect: [60, 400, 200, 460], C: [1, 0, 0], F: 132, Contents: T('Non toccare questo'), NM: S('a-5'), ...d }));
  p.node.set(PDFName.of('Annots'), c.obj([nota, pop, risp, stato, riga, libero, fermo]));
  const f = path.join(os.tmpdir(), `file360-commentato-${process.pid}-${giro}.pdf`);
  fs.writeFileSync(f, await pdf.save());
  return f;
}

(async () => {
  const b = await chromium.launch(), fatti = [];
  let fallito = 0;
  const solo = process.argv[2];
  const prova = async (nome, f) => { if (solo && !nome.includes(solo)) return; await closeAll(); const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${(e.message || e).split('\n').slice(0, 4).join('\n     ')}`); } };
  const apri = async (vista, giro, dopo) => {
    const f = await commentato(giro); fatti.push(f);
    const { page } = await open(b, vista); await page.evaluate(() => { localStorage.setItem('file360.annota.autore', 'Zoe Prova'); });
    if (dopo) await page.evaluate(dopo); await openTool(page, 'annota', []); await page.waitForSelector('.dz-input', { state: 'attached' }); await page.locator('.dz-input').first().setInputFiles(f);
    await page.waitForSelector('.an-gia', { timeout: 20000 });
    return page;
  };
  const riga = (p, t) => p.locator('.an-gia', { hasText: t });
  // quello che c'è nel file di adesso, letto con pdf-lib: tipo, testo, autore, a chi risponde, se ha ancora il testo con gli stili
  const leggi = async p => { const u = await p.evaluate(() => Array.from(file360.Flow.current().bytes)); const pdf = await PDFDocument.load(Uint8Array.from(u)), v = (d, k) => d.lookup(PDFName.of(k));
    const l = (pdf.getPage(0).node.Annots()?.asArray() || []).map(r => ({ r: String(r), d: pdf.context.lookup(r) }));
    return { l: l.map(({ r, d }) => ({ r, tipo: v(d, 'Subtype').toString().slice(1), testo: v(d, 'Contents')?.decodeText() || '', di: v(d, 'T')?.decodeText(), su: String(d.get(PDFName.of('IRT')) || ''), rc: d.has(PDFName.of('RC')), rect: v(d, 'Rect').asArray().map(x => x.asNumber()), rt: String(v(d, 'RT') || '') })), tutto: pdf.context.enumerateIndirectObjects().filter(([, o]) => o.get?.(PDFName.of('Subtype')) && /Text|Popup/.test(String(o.get(PDFName.of('Subtype'))))).length }; };
  const applica = async p => { await p.click('.stage .btn-run'); await p.waitForFunction(() => file360.Flow.state()?.n >= 1 && document.querySelector('.scrim:not(.busy) .modal.res'), null, { timeout: 30000 }); };
  // quanti punti colorati (né bianchi né grigi) si vedono in un riquadro della pagina, in punti
  const colore = (p, x, y, w, h) => p.evaluate(([x, y, w, h]) => { const V = file360.Viewer.current, k = V.k, d = V.canvas.getContext('2d').getImageData(x * k, y * k, w * k, h * k).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) n++; return n; }, [x, y, w, h]);

  await prova('ogni commento del file ha modifica, elimina e rispondi; il file che ne esce ha tutto', async () => {
    const p = await apri('desk1280');
    ok((await p.locator('.an-gia').count()) === 4, 'commenti nell’elenco: ' + await p.locator('.an-gia').count());
    const t = await p.locator('.an-list').innerText();
    ok(/Anna Verdi/.test(t) && /Sono d’accordo/.test(t) && !/Accettato da/.test(t), t); await p.waitForFunction(() => /«Pagina 1 di 3»/.test(document.querySelector('.an-list').innerText), null, { timeout: 5000 });
    ok(await p.locator('.stage .btn-run').isDisabled(), '«Salva» acceso senza modifiche');
    for (const x of ['Il prezzo', 'Pagina 1 di 3', 'Aggiungere la penale']) for (const k of ['Modifica', 'Elimina', 'Rispondi']) ok(await riga(p, x).locator(`button[aria-label^="${k}: "]`).first().isEnabled(), `${k} su «${x}»`);
    // bloccato da chi l'ha scritto: si può solo rispondere
    ok(await riga(p, 'Non toccare').locator('button[aria-label^="Bloccato"]').count() === 2 && await riga(p, 'Non toccare').locator('button[aria-label^="Rispondi: "]').isEnabled(), 'commento bloccato');
    // cambia la nota e il testo sulla pagina (più lungo del riquadro), rispondi alla nota, togli la risposta di prima
    await riga(p, 'Il prezzo').locator('button[aria-label="Modifica: Nota, pagina 1"]').click(); await p.waitForTimeout(100); await p.keyboard.type(' entro marzo');
    await riga(p, 'Aggiungere').locator('button[aria-label^="Modifica: "]').click(); await p.waitForTimeout(100); await p.keyboard.type(' per ogni giorno di ritardo nella consegna\nCome da accordi');
    ok(/Come da accordi/.test(await p.locator('.v-overlay .an-box').innerText()), 'il testo cambiato non si vede sulla pagina');
    await p.locator('.an-gia button[aria-label="Rispondi: Nota, pagina 1"]').click(); await p.waitForTimeout(100); await p.keyboard.type('Va bene così');
    await p.locator('.an-gia button[aria-label^="Elimina: risposta di Luca Neri"]').click();
    ok(!/Sono d’accordo/.test(await p.locator('.an-list').innerText()), 'risposta tolta ancora in elenco');
    // togli l'evidenziatura: sparisce subito dalla pagina, «Annulla» la rimette
    const y = await p.evaluate(() => file360.Viewer.current.vh - 773), giallo = await colore(p, 60, y, 200, 14); ok(giallo > 500, 'evidenziatura non disegnata: ' + giallo);
    await p.locator('.an-gia button[aria-label="Elimina: Evidenziato, pagina 1"]').click(); await p.waitForTimeout(700); ok((await colore(p, 60, y, 200, 14)) === 0, 'evidenziatura tolta ancora sulla pagina');
    await p.keyboard.press('Escape'); await p.locator('.side button', { hasText: 'Annulla' }).first().click(); ok(await diventa(async () => (await colore(p, 60, y, 200, 14)) === giallo), '«Annulla» non la rimette');
    await p.locator('.side button', { hasText: 'Ripeti' }).first().click(); await p.waitForTimeout(200);
    await applica(p);
    const { l } = await leggi(p), nota = l.find(x => /^Il prezzo/.test(x.testo)), risposta = l.find(x => x.testo === 'Va bene così'), lib = l.find(x => x.tipo === 'FreeText');
    ok(nota.testo === 'Il prezzo va rivisto entro marzo' && nota.di === 'Anna Verdi' && !nota.rc, JSON.stringify(nota));
    ok(risposta && risposta.tipo === 'Text' && risposta.su === nota.r && risposta.rt === '/R' && risposta.di === 'Zoe Prova', JSON.stringify(risposta));
    ok(/ritardo nella consegna\nCome da accordi$/.test(lib.testo) && !lib.rc && lib.rect[1] < 300 && lib.rect[3] === 330, JSON.stringify(lib));
    ok(!l.some(x => /Sono d’accordo/.test(x.testo)) && !l.some(x => x.tipo === 'Highlight') && l.some(x => x.testo === 'Non toccare questo'), JSON.stringify(l));
    ok(!p.errs.length, p.errs.join('\n'));
  });
  await prova('un commento tolto se ne va con finestrella, risposte e stati, anche da dentro il file', async () => {
    const p = await apri('desk1280'), prima = await leggi(p);
    await p.locator('.an-gia button[aria-label="Elimina: Nota, pagina 1"]').click(); await applica(p);
    const { l, tutto } = await leggi(p);
    ok(l.map(x => x.tipo).sort().join() === 'FreeText,Highlight,Square', JSON.stringify(l)); ok(prima.tutto - tutto === 4, `restano oggetti nascosti: ${prima.tutto} → ${tutto}`);
    ok(!p.errs.length, p.errs.join('\n'));
  });
  await prova('un clic o un tocco su un commento del file lo sceglie nell’elenco, senza aggiungerne altri', async () => {
    for (const v of ['desk1280', 'iphone13']) {
      const p = await apri(v), { k, vh } = await p.evaluate(() => ({ k: file360.Viewer.current.cur, vh: file360.Viewer.current.vh }));
      for (const [x, y, t] of [[120, 765, 'Evidenziato'], [330, 315, 'Testo sulla pagina'], [410, 710, 'Nota']]) {
        await p.evaluate(y => { const s = file360.Viewer.current.scroll; for (let e = s.parentElement; e; e = e.parentElement) e.scrollTop = 0; s.scrollTop = Math.max(0, y - s.clientHeight / 2); }, (vh - y) * k); await p.waitForTimeout(150); const box = await p.locator('.tool .v-overlay').boundingBox(), q = [box.x + x * k, box.y + (vh - y) * k];
        await (v === 'iphone13' ? p.touchscreen.tap(...q) : p.mouse.click(...q)); await p.waitForTimeout(400);
        const r = await p.evaluate(() => ({ sel: document.querySelector('.an-row.sel .an-head')?.innerText.trim() || '', n: document.querySelectorAll('.an-row').length }));
        ok(r.sel.startsWith(t) && r.n === 4, `${v}, ${t}: ${JSON.stringify(r)}`);
      }
      ok(!p.errs.length, p.errs.join('\n'));
    }
  });
  await prova('pagine girate: nuovi commenti e testi cambiati dritti e al loro posto', async () => {
    for (const giro of [90, 180, 270]) {
      const p = await apri('desk1280', giro);
      const box = await p.locator('.tool .v-overlay').boundingBox(), k = await p.evaluate(() => file360.Viewer.current.cur);
      await p.locator('.an-modes button', { hasText: 'Testo' }).click(); await p.mouse.move(box.x + 100 * k, box.y + 60 * k); await p.mouse.down(); await p.mouse.move(box.x + 300 * k, box.y + 90 * k, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200); await p.keyboard.type('Scritto qui');
      await riga(p, 'Aggiungere').locator('button[aria-label^="Modifica: "]').click(); await p.waitForTimeout(100); await p.keyboard.type(' e altro testo che va a capo');
      const atteso = await p.evaluate(() => { const V = file360.Viewer.current, o = V.overlay.getBoundingClientRect(); return [...V.overlay.querySelectorAll('.an-box')].map(e => { const r = e.getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height].map(v => v / V.cur); }); });
      await applica(p);
      // riaperto: i testi si vedono negli stessi riquadri, scritti da sinistra a destra (il testo occupa l'alto a sinistra)
      const r = await p.evaluate(async att => { const d = await file360.pdfDocument({ data: file360.Flow.current().bytes.slice() }).promise, pg = await d.getPage(1), an = await pg.getAnnotations(), vp = pg.getViewport({ scale: 2 }), v1 = pg.getViewport({ scale: 1 }), c = new OffscreenCanvas(vp.width, vp.height), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise;
        return an.filter(a => a.subtype === 'FreeText').map(a => { const q = v1.convertToViewportRectangle(a.rect), l = Math.min(q[0], q[2]), t = Math.min(q[1], q[3]), w = Math.abs(q[2] - q[0]), h = Math.abs(q[3] - q[1]);
          const scuri = (X, Y, W, H) => { const D = x.getImageData(X * 2, Y * 2, W * 2, H * 2).data; let n = 0; for (let i = 0; i < D.length; i += 4) if (D[i] + D[i + 1] + D[i + 2] < 500) n++; return n; };
          return { t: a.contentsObj.str, vicino: Math.min(...att.map(b => Math.abs(b[0] - l) + Math.abs(b[1] - t) + Math.abs(b[2] - w))), alto: scuri(l + 3, t + 3, w * 0.45, 13), basso: scuri(l + w * 0.75, t + h - 6, w * 0.2, 4) }; }); }, atteso);
      ok(r.length === 2 && r.every(x => x.vicino < 4 && x.alto > 60 && x.basso < 20), giro + '°: ' + JSON.stringify(r)); ok(!p.errs.length, p.errs.join('\n')); await closeAll();
    }
  });
  await prova('telefono, anche 320 px: i cinque pulsanti su una riga, uguali; modifica, elimina e rispondi si toccano bene', async () => {
    for (const v of ['w320', 'iphone13']) {
      const p = await apri(v), W = p.viewportSize().width;
      const r = await p.locator('.an-modes button').evaluateAll(l => l.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.height].map(Math.round); }));
      ok(r.length === 5 && new Set(r.map(x => x[1])).size === 1 && new Set(r.map(x => x[3])).size === 1 && r.every(x => x[0] >= 0 && x[2] <= W && x[3] >= 44), v + ': ' + JSON.stringify(r));
      await p.locator('.an-gia button[aria-label^="Rispondi: Nota"]').tap(); await p.waitForTimeout(200); await p.keyboard.type('Ok');
      const t = await p.locator('.an-gia button').evaluateAll(l => l.map(e => e.getBoundingClientRect()).filter(b => b.width < 40 || b.height < 40 || b.right > innerWidth).length); ok(t === 0, `${v}: ${t} pulsanti piccoli o tagliati`);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la pagina scorre di lato'); ok(!p.errs.length, p.errs.join('\n')); await closeAll();
    }
  });

  await prova('pannello sul telefono: il commento scelto sale dal basso e il suo punto resta in vista, anche con la tastiera', async () => {
    // la tastiera finta: il riquadro visibile si accorcia come sui telefoni veri
    const finta = () => { const v = new EventTarget(); v.scale = 1; v.offsetTop = 0; v.su = 0; Object.defineProperty(v, 'height', { get: () => innerHeight - v.su }); Object.defineProperty(window, 'visualViewport', { get: () => v }); };
    for (const v of ['w320', 'iphone13']) {
      const p = await apri(v, 0, finta);
      const come = async (chi, su = 0) => {
        const r = await quando(() => p.evaluate(() => {
          const f = document.querySelector('.an-row.sel'), b = f?.getBoundingClientRect(), m = document.querySelector('.v-overlay .an-scelto, .v-overlay .sel')?.getBoundingClientRect(), c = document.activeElement.getBoundingClientRect();
          return f && m && { fisso: getComputedStyle(f).position, b: [b.left, b.top, b.right, b.bottom].map(Math.round), m: [m.top, m.bottom].map(Math.round), vista: visualViewport.height, w: innerWidth, sotto: document.elementFromPoint(m.left + m.width / 2, m.top + m.height / 2)?.closest('.v-overlay') != null, campo: [c.top, c.bottom].map(Math.round), stretto: document.documentElement.scrollWidth <= innerWidth };
        }), r => r && r.fisso === 'fixed' && r.b[0] === 0 && r.b[2] === r.w && r.b[3] <= r.vista && r.stretto && r.sotto && r.m[0] >= 0 && r.m[1] <= r.b[1]);
        ok(r && r.fisso === 'fixed' && r.b[0] === 0 && r.b[2] === r.w && r.b[3] <= r.vista && r.stretto, `${v}, ${chi}: pannello ${JSON.stringify(r)}`);
        ok(r.sotto && r.m[0] >= 0 && r.m[1] <= r.b[1], `${v}, ${chi}: il punto non si vede ${JSON.stringify(r)}`);
        if (su) ok(r.campo[0] >= r.b[1] && r.campo[1] <= r.vista, `${v}, ${chi}: il campo è coperto ${JSON.stringify(r)}`);
      };
      const { k, vh } = await p.evaluate(() => ({ k: file360.Viewer.current.cur, vh: file360.Viewer.current.vh })), o = await p.locator('.tool .v-overlay').boundingBox();
      await p.touchscreen.tap(o.x + 120 * k, o.y + (vh - 765) * k); await come('toccato');
      const dopo = p.locator('button[aria-label="Commento dopo"]'); let n = 1;
      for (; await dopo.isEnabled(); n++) { await dopo.tap(); await come('dopo ' + n); }
      ok(n === 4, v + ': commenti passati ' + n);
      const piccoli = await p.locator('.an-row.sel button').evaluateAll(l => l.map(e => e.getBoundingClientRect()).filter(b => b.width < 40 || b.height < 40).length); ok(!piccoli, `${v}: ${piccoli} pulsanti piccoli`);
      await p.locator('.an-row.sel button[aria-label^="Rispondi"]').tap(); await p.evaluate(() => { visualViewport.su = 280; visualViewport.dispatchEvent(new Event('resize')); }); await p.keyboard.type('Va bene'); await come('risposta', 280);
      await p.evaluate(() => { visualViewport.su = 0; visualViewport.dispatchEvent(new Event('resize')); }); await come('tastiera chiusa');
      // si scorre col dito e la barra del browser si ritira: la pagina non torna indietro da sola
      const giu = () => p.evaluate(() => { let y = 0; for (let e = file360.Viewer.current.scroll; e; e = e.parentElement) y += e.scrollTop; return y; });
      await p.waitForTimeout(800); await p.evaluate(() => { for (let e = file360.Viewer.current.scroll; e; e = e.parentElement) e.scrollTo({ top: 0, behavior: 'instant' }); visualViewport.su = -40; visualViewport.dispatchEvent(new Event('resize')); });
      await p.waitForTimeout(300); ok((await giu()) === 0, v + ': la pagina torna da sola al punto'); await p.evaluate(() => { visualViewport.su = 0; });
      await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      let r = await p.evaluate(() => [document.querySelectorAll('.an-row.sel').length, document.querySelectorAll('.an-foglio-t').length, document.querySelector('.an-gia textarea')?.value ?? document.querySelector('.an-gia').innerText.includes('Va bene')]);
      ok(!r[0] && !r[1] && r[2], v + ', chiuso: ' + JSON.stringify(r));
      // «Indietro» del telefono chiude il pannello e basta
      await p.locator('.an-gia .an-head .linkbtn').first().evaluate(e => e.click()); await p.waitForSelector('.an-foglio-t'); await p.goBack(); await p.waitForTimeout(400);
      r = await p.evaluate(() => [location.hash, document.querySelectorAll('.an-foglio-t').length, document.querySelectorAll('.an-row').length]); ok(r[0] === '#annota' && !r[1] && r[2] === 4, v + ', indietro: ' + JSON.stringify(r));
      // uno nuovo: si apre già pronto da scrivere; eliminandolo il pannello se ne va
      await p.locator('.an-modes button', { hasText: 'Nota' }).tap(); await p.evaluate(() => { for (let e = file360.Viewer.current.scroll; e; e = e.parentElement) e.scrollTop = 0; });
      const q = await p.locator('.tool .v-overlay').boundingBox(); await p.touchscreen.tap(q.x + q.width * 0.8, q.y + 120); await come('nota nuova');
      ok(await p.evaluate(() => document.activeElement.tagName === 'TEXTAREA' && !!document.activeElement.closest('.an-row.sel')), v + ': non si scrive subito');
      await p.locator('.an-row.sel button[aria-label^="Elimina"]').first().tap(); await p.waitForTimeout(300);
      r = await p.evaluate(() => [document.querySelectorAll('.an-foglio-t').length, document.querySelectorAll('.an-row').length]); ok(!r[0] && r[1] === 4, v + ', eliminata: ' + JSON.stringify(r));
      ok(!p.errs.length, p.errs.join('\n')); await closeAll();
    }
    // sul computer niente pannello: la voce resta nell'elenco
    const p = await apri('desk1280'); await p.locator('.an-gia .an-head .linkbtn').first().click(); await p.waitForTimeout(300);
    ok(await p.evaluate(() => getComputedStyle(document.querySelector('.an-row.sel')).position !== 'fixed' && !document.querySelector('.an-foglio-t')), 'pannello anche sul computer');
  });

  // gli stati nel file: chi, che cosa, a chi risponde (come li scrive Acrobat)
  const stati = async p => { const u = await p.evaluate(() => Array.from(file360.Flow.current().bytes)), pdf = await PDFDocument.load(Uint8Array.from(u)), v = (d, k) => d.lookup(PDFName.of(k)); return pdf.getPage(0).node.Annots().asArray().map(r => [String(r), pdf.context.lookup(r)]).filter(([, d]) => d.has(PDFName.of('State')) || v(d, 'NM')?.decodeText() === 'a-1').map(([r, d]) => ({ r, s: v(d, 'State')?.decodeText(), m: v(d, 'StateModel')?.decodeText(), di: v(d, 'T').decodeText(), su: String(d.get(PDFName.of('IRT')) || ''), f: v(d, 'F').asNumber() })); };
  await prova('risolto e riaperto: lo stato di Acrobat si vede, si cambia e resta nel file; il filtro mostra solo gli aperti', async () => {
    const p = await apri('desk1280'), nota = riga(p, 'Il prezzo'), vista = p.locator('[aria-label="Quali commenti vedere"] button');
    ok(/Accettato · Anna Verdi · 0?1\/12\/2026/.test(await nota.innerText()), await nota.innerText()); ok((await vista.allInnerTexts()).join() === 'Tutti (4),Aperti (4)', (await vista.allInnerTexts()).join());
    await nota.getByRole('button', { name: 'Segna come risolto: Nota' }).click(); ok(/Risolto/.test(await nota.innerText()) && !/Accettato/.test(await nota.innerText()), await nota.innerText());
    // si annulla e si rifà come il resto
    await p.locator('.side button', { hasText: 'Annulla' }).first().click(); ok(/Accettato/.test(await nota.innerText()), 'annulla'); await p.locator('.side button', { hasText: 'Ripeti' }).first().click();
    await vista.nth(1).click(); ok((await vista.nth(1).innerText()) === 'Aperti (3)' && (await p.locator('.an-gia').count()) === 3 && !(await nota.count()), 'filtro'); if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/commenti-desk.png` });
    await applica(p); ok((await p.evaluate(() => file360.Flow.current().label)) === '1 commento risolto', await p.evaluate(() => file360.Flow.current().label));
    let l = await stati(p); const base = l.find(x => !x.s), mio = l.find(x => x.di === 'Zoe Prova'); ok(mio?.s === 'Completed' && mio.m === 'Review' && mio.su === base.r && mio.f === 30, JSON.stringify(l));
    // riaperto lo strumento: è risolto, da chi; si riapre, e lo stato nuovo risponde a quello di prima
    await p.locator('.modal.res').getByRole('button', { name: 'Torna al documento' }).click(); await p.evaluate(() => file360.Flow.go('numeri')); await p.waitForSelector('.stage .ws .btn-run'); await p.waitForTimeout(500); await p.evaluate(() => file360.Flow.go('annota')); await p.waitForFunction(() => /Risolto · Zoe Prova/.test(document.querySelector('.an-list')?.innerText || ''), null, { timeout: 15000 });
    if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/commenti-desk2.png` });
    await nota.getByRole('button', { name: 'Riapri: Nota' }).click(); ok((await vista.nth(1).innerText()) === 'Aperti (4)', 'riaperto'); const n = await p.evaluate(() => file360.Flow.state().n); await p.click('.stage .btn-run'); await p.waitForFunction(n => file360.Flow.state().n > n, n);
    l = await stati(p); const poi = l.find(x => x.s === 'None'); ok(poi?.su === mio.r || poi?.su === l.find(x => x.s === 'Completed').r, JSON.stringify(l)); ok(!p.errs.length, p.errs.join('\n'));
  });
  await prova('risolti dal telefono, anche 320 px: segnato uno, il pannello passa al prossimo aperto; finiti, lo dice', async () => {
    for (const v of ['w320', 'iphone13']) {
      const p = await apri(v), vista = p.locator('[aria-label="Quali commenti vedere"] button'); await vista.nth(1).tap(); await p.locator('.an-gia .an-head .linkbtn').first().tap(); await p.waitForSelector('.an-foglio-t'); await p.waitForTimeout(500);
      const piccoli = await p.locator('.an-row.sel button').evaluateAll(l => l.map(e => e.getBoundingClientRect()).filter(b => b.width < 40 || b.height < 40 || b.right > innerWidth).length); ok(!piccoli, `${v}: ${piccoli} pulsanti piccoli`); if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/commenti-${v}.png` });
      for (let i = 4; i > 0; i--) { ok((await p.locator('.an-foglio-t b').innerText()).endsWith(` di ${i}`), `${v}, ${i}: ` + (await p.locator('.an-foglio-t b').innerText())); await p.locator('.an-row.sel button[aria-label^="Segna come risolto"]').tap(); await p.waitForTimeout(300); }
      ok(!(await p.locator('.an-foglio-t').count()) && /sono tutti risolti/.test(await p.locator('.an-list').innerText()) && (await vista.nth(1).innerText()) === 'Aperti (0)', v + ': ' + (await p.locator('.an-list').innerText()));
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la pagina scorre di lato'); ok(!p.errs.length, p.errs.join('\n')); await closeAll();
    }
  });

  await closeAll(); await b.close(); fatti.forEach(f => fs.rmSync(f, { force: true }));
  if (fallito) process.exit(1);
})();
