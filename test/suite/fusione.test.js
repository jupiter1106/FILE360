// Strumenti fusi nello spazio di lavoro, fase 1 (src/app/incolla.js, Organizza in src/app/organizza-numera.js, Modifica):
// in Organizza si aggiungono PDF e immagini trascinandoli sulle pagine (dove li lasci), incollandoli (Ctrl+V) o scegliendoli;
// ogni pagina si gira con i tasti sotto la miniatura, «Ruota» gira tutte (o le selezionate); le pagine si copiano e si
// incollano (Ctrl+C/X/V); trascinando una pagina vicino al bordo la zona scorre da sola. Un file incollato va dove ha senso:
// nel riquadro di caricamento, nella home, in Modifica come immagine sulla pagina, altrimenti «Aggiungi al documento».
// In Modifica Ctrl+C/V e Ctrl+D copiano gli elementi. Il PDF che esce ha le pagine aggiunte e girate. Nessun errore in console.
const fs = require('fs');
const { chromium, open, fx, closeAll, idle } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
  const b64 = n => fs.readFileSync(fx(n)).toString('base64');
  // file nella pagina, dai byte delle prove
  const FILE = `(l) => l.map(([n, t, d]) => new File([Uint8Array.from(atob(d), c => c.charCodeAt(0))], n, { type: t }))`;
  const dati = (...n) => n.map(x => [x, /\.pdf$/.test(x) ? 'application/pdf' : 'image/jpeg', b64(x)]);
  const incolla = (p, files, testo = null) => p.evaluate(([F, l, t]) => {
    const dt = new DataTransfer(); eval(F)(l).forEach(f => dt.items.add(f)); if (t != null) dt.setData('text/plain', t);
    document.activeElement?.blur?.(); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [FILE, files, testo]);
  const lascia = (p, sel, files) => p.evaluate(([F, l, s]) => {
    const dt = new DataTransfer(); eval(F)(l).forEach(f => dt.items.add(f));
    const el = document.querySelector(s), r = el.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.right - 4, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new DragEvent('dragenter', o)); el.dispatchEvent(new DragEvent('dragover', o)); el.dispatchEvent(new DragEvent('drop', o));
  }, [FILE, files, sel]);
  const carica = async (p, f = 'contratto.pdf') => {
    await p.locator('.wb-input').setInputFiles(fx(f));
    await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
  };
  const scegli = async (p, id) => {
    await p.click(`.sl-voce[data-id="${id}"]`);
    await p.waitForFunction(i => document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page' && document.querySelector('#main .tool[data-spazio] .stage .ws'), id, { timeout: 30000 });
  };
  const etichette = p => p.evaluate(() => [...document.querySelectorAll('.ord-zona .cards .card .page-label')].map(x => x.textContent));
  // il documento attivo: pagine e rotazione di ciascuna
  const uscito = p => p.evaluate(async () => { const v = file360.Flow.current(); const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise; const r = []; for (let i = 1; i <= d.numPages; i++) r.push((await d.getPage(i)).rotate); return r; });

  await prova('Organizza: ruota una pagina dal suo tasto e tutte dal pannello; aggiunge un PDF lasciato sulle pagine e foto incollate; il PDF esce con tutto', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.ord-zona .cards .card');
    const n0 = (await etichette(page)).length;
    // tasto sotto la prima pagina, poi «A destra» (nessuna selezionata: tutte)
    await page.locator('.ord-zona .card').first().getByRole('button', { name: 'Ruota a destra', exact: true }).click();
    ok(await page.evaluate(() => document.querySelector('.ord-zona .card .rot-flag:not([hidden])')?.textContent) === '90°', 'la prima pagina non mostra 90°');
    await page.getByRole('button', { name: 'A destra', exact: true }).click();
    ok(await page.evaluate(() => [...document.querySelectorAll('.ord-zona .card .rot-flag')].map(x => x.hidden ? '0' : x.textContent).join()) === ['180°', ...Array(n0 - 1).fill('90°')].join(), 'rotazioni dopo «A destra»');
    // un PDF lasciato sulla prima pagina entra subito dopo di lei
    await lascia(page, '.ord-zona .card', dati('appunti-2.pdf')); await idle(page);
    await page.waitForFunction(n => document.querySelectorAll('.ord-zona .cards .card').length > n, n0, { timeout: 20000 });
    const e1 = await etichette(page);
    ok(e1[0] === 'Originale 1' && /^appunti-2/.test(e1[1]), 'il PDF non è entrato dopo la prima pagina: ' + e1.join(' | '));
    const nAgg = e1.length - n0;
    // una foto incollata: in fondo (dopo le selezionate: ora lo sono le pagine appena aggiunte)
    await page.click('.ord-selbar >> text=Nessuna').catch(() => {});
    await page.keyboard.press('Escape');
    await incolla(page, dati('foto-documento.jpg')); await idle(page);
    await page.waitForFunction(n => document.querySelectorAll('.ord-zona .cards .card').length === n, e1.length + 1, { timeout: 20000 });
    ok(/foto-documento|immagine/.test((await etichette(page)).at(-1)), 'la foto non è in fondo: ' + (await etichette(page)).at(-1));
    // Annulla toglie la foto; Ripeti la rimette
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    ok((await etichette(page)).length === e1.length, 'Ctrl+Z non toglie la foto');
    await page.keyboard.press('Control+y'); await page.waitForTimeout(200);
    await page.click('.stage .btn-run');
    await page.waitForFunction(() => file360.Flow.state().n === 2, null, { timeout: 60000 });
    const rot = await uscito(page);
    ok(rot.length === n0 + nAgg + 1, 'pagine nel PDF: ' + rot.length);
    ok(rot[0] === 180 && rot.slice(1 + nAgg, 1 + nAgg + n0 - 1).every(r => r === 90) && rot.slice(1, 1 + nAgg).every(r => r === 0), 'rotazioni nel PDF: ' + rot.join());
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Organizza: copia, taglia e incolla le pagine (anche R per girare le selezionate)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'ordina');
    await page.waitForSelector('.ord-zona .cards .card');
    const n0 = (await etichette(page)).length;
    await page.locator('.ord-zona .card').nth(0).click();
    await page.keyboard.press('r');
    ok(await page.evaluate(() => document.querySelector('.ord-zona .card .rot-flag:not([hidden])')?.textContent) === '90°', 'R non gira la selezionata');
    // copia della prima (segno negli appunti) e incolla dopo l'ultima selezionata: la seleziono
    const segno = await page.evaluate(() => { const dt = new DataTransfer(); document.body.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); });
    ok(/^file360-pagine:/.test(segno), 'nessun segno negli appunti: ' + segno);
    await page.keyboard.press('Escape');
    await page.locator('.ord-zona .card').nth(n0 - 1).click();
    await incolla(page, [], segno); await idle(page);
    const e = await etichette(page);
    ok(e.length === n0 + 1 && e.at(-1) === 'Originale 1', 'pagina incollata: ' + e.join(' | '));
    ok(await page.evaluate(() => [...document.querySelectorAll('.ord-zona .card')].at(-1).querySelector('.rot-flag').textContent) === '90°', 'la copia non è girata come l’originale');
    // taglia l'ultima: torna com'era
    await page.evaluate(() => document.body.dispatchEvent(new ClipboardEvent('cut', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })));
    ok((await etichette(page)).length === n0, 'taglia non toglie la pagina');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await prova('Organizza: trascinando una pagina vicino al bordo basso la zona scorre da sola (300 pagine)', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page, 'lungo-300.pdf'); await scegli(page, 'ordina');
    await page.waitForSelector('.ord-zona .cards .card');
    const sc = () => page.evaluate(() => { let n = document.querySelector('.ord-zona .cards'); for (; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n.scrollTop; } return document.scrollingElement.scrollTop; });
    const y0 = await sc();
    await page.evaluate(() => {
      const c = document.querySelector('.ord-zona .card'), dt = new DataTransfer();
      c.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      const giu = () => document.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 600, clientY: innerHeight - 6 }));
      giu(); window.__giu = setInterval(giu, 50);
    });
    await page.waitForTimeout(700);
    const y1 = await sc();
    await page.evaluate(() => { clearInterval(window.__giu); document.querySelector('.ord-zona .card').dispatchEvent(new DragEvent('dragend', { bubbles: true })); });
    await page.waitForTimeout(150);
    const y2 = await sc(); await page.waitForTimeout(300);
    ok(y1 - y0 > 300, `non scorre: ${y0} → ${y1}`);
    ok((await sc()) === y2, 'continua a scorrere dopo aver lasciato la pagina');
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
    return `(${Math.round(y1 - y0)} px in 0,7 s)`;
  });

  await prova('un file incollato va dove ha senso: riquadro di uno strumento, home, documento aperto («Aggiungi al documento»)', async () => {
    const { page } = await open(b, 'desk1440');
    // home: il PDF incollato si apre come documento
    await incolla(page, dati('contratto.pdf'));
    await page.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
    // documento aperto, in Visualizza: un altro PDF incollato chiede cosa fare; «Aggiungi al documento» porta in Organizza con le pagine in fondo
    await incolla(page, dati('appunti-2.pdf'));
    await page.getByRole('button', { name: 'Aggiungi al documento' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.ord-zona .cards .card .page-label')].some(x => /^appunti-2/.test(x.textContent)), null, { timeout: 30000 });
    // pagina di uno strumento senza file: come se lo avessi trascinato nel riquadro
    const p2 = (await open(b, 'desk1440')).page;
    await p2.evaluate(() => { location.hash = 'comprimi'; }); await p2.waitForSelector('.tool .dropzone');
    await incolla(p2, dati('contratto.pdf'));
    await p2.waitForSelector('#main .tool .ws', { timeout: 30000 });
    ok(!page.errs.length && !p2.errs.length, 'errori: ' + [...page.errs, ...p2.errs].join('\n'));
  });

  await prova('Modifica: un’immagine incollata va sulla pagina; Ctrl+C/Ctrl+V e Ctrl+D copiano l’elemento', async () => {
    const { page } = await open(b, 'desk1440');
    await carica(page); await scegli(page, 'modifica');
    await page.waitForSelector('.v-overlay', { timeout: 30000 }); await idle(page);
    await incolla(page, dati('foto-documento.jpg'));
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 1, null, { timeout: 20000 });
    await page.keyboard.press('Control+c');
    await incolla(page, [], 'file360-elemento');
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 2, null, { timeout: 5000 });
    await page.keyboard.press('Control+d');
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 3, null, { timeout: 5000 });
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => document.querySelectorAll('.v-overlay .it-img').length === 2, null, { timeout: 5000 });
    ok(!page.errs.length, 'errori: ' + page.errs.join('\n'));
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\nstrumenti fusi: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
