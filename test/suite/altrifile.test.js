// Stessi passaggi su altri PDF (src/app/altri-file.js): dai passaggi del documento si scelgono altri file e ognuno esce come se lo
// si fosse fatto a mano (confronto col lavoro fatto davvero a mano sullo stesso file). Le scelte sono quelle di chi li ha fatti,
// ciò che vale solo per questo documento è detto, in Oscura le pagine si ricontrollano prima di scaricare. Nessun errore in console.
const { chromium, open, fx, closeAll } = require('../lib');
const fs = require('fs');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  const prova = async (nome, f) => { if (solo && !nome.includes(solo)) return; await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${(e.message || e).split('\n').slice(0, 6).join('\n     ')}`); } };
  const apri = async (f = 'contratto.pdf', dove = 'desk1440') => {
    const { page: p } = await open(b, dove);
    p.setDefaultTimeout(30000);
    await p.locator('.wb-input').setInputFiles(typeof f === 'string' ? fx(f) : f); await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
    await p.evaluate(() => {
      const F = file360.Flow, W = window;
      W.con = async (bytes, l) => { const pdf = await file360.loadLib(bytes), f = await pdf.embedFont('Helvetica'); for (const [s, x, y, solo] of l) pdf.getPages().forEach((p, i) => (solo == null || solo === i) && p.drawText(s, { x, y, size: 12, font: f })); return pdf.save(); };
      W.letto = async bytes => { const d = await file360.pdfDocument({ data: bytes.slice() }).promise, t = [], r = []; for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i), vp = p.getViewport({ scale: 0.6 }), c = new OffscreenCanvas(Math.round(vp.width), Math.round(vp.height)), x = c.getContext('2d', { willReadFrequently: true }); t.push((await p.getTextContent()).items.map(x => x.str).join(' ')); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await p.render({ canvasContext: x, viewport: vp }).promise; r.push({ w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }); } d.destroy(); return { t, r }; };
      // punti diversi nella pagina più diversa (-1: pagine in numero o misura diversi)
      W.diversi = (a, b) => (a.length !== b.length ? -1 : Math.max(...a.map((p, i) => { const q = b[i]; if (p.w !== q.w || p.h !== q.h) return 1e9; let k = 0; for (let j = 0; j < p.d.length; j += 4) if (Math.abs(p.d[j] - q.d[j]) > 60) k++; return k; })));
      W.fai = async l => { const { Comandi } = await file360.carica('Comandi'); for (const s of l) { const n = F.state().n, c = Comandi.capisci(s); if (!c || c.ko) throw new Error('non capito: ' + s); await Comandi.esegui(c); for (let i = 0; i < 300 && F.state().n === n; i++) await new Promise(r => setTimeout(r, 100)); await F.current().letta; } };
      W.pila = () => F.pila().map(v => v.label).join('|');
    });
    return p;
  };
  const strumento = async (p, id) => {
    await p.evaluate(id => file360.Flow.go(id), id);
    await p.waitForFunction(i => file360.Stato?.strumento === i || document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page', id, { timeout: 30000 });
    await p.waitForSelector('#main .tool[data-spazio] .stage .ws .btn-run'); await p.waitForTimeout(600);
  };
  const applica = async (p, ms = 60000) => { const s = await p.evaluate(() => file360.Flow.state().n); await p.click('.stage .btn-run'); await p.waitForFunction(s => file360.Flow.state().n > s, s, { timeout: ms }); await p.waitForTimeout(400); const X = p.locator('.modal.res'); if (await X.count()) { await X.getByRole('button', { name: 'Torna al documento' }).click(); await p.waitForTimeout(400); } await p.evaluate(() => file360.Flow.current().letta); };
  const finestra = p => p.locator('.modal', { hasText: 'Stessi passaggi su altri PDF' });
  // dai passaggi del documento, come chi lo usa
  const apriAltri = async p => {
    await p.evaluate(() => file360.Flow.showHistory());
    await p.locator('.modal').getByRole('button', { name: 'Rifai su altri PDF' }).click();
    const M = finestra(p); await M.waitFor(); return M;
  };
  const scegli = (p, file) => finestra(p).locator('input[type=file]').setInputFiles(file.map(f => (typeof f === 'string' ? fx(f) : f)));
  // i PDF usciti: { nome, bytes } (si leggono dai pulsanti «Scarica»)
  const scaricati = async (p, ms = 120000) => {
    await p.locator('.modal.res').waitFor({ timeout: ms });
    const out = [];
    for (const x of await p.locator('.modal.res .res-row').all()) { const [d] = await Promise.all([p.waitForEvent('download'), x.locator('.res-dl').click()]); out.push({ nome: d.suggestedFilename(), info: await x.locator('.rn > .muted').innerText(), bytes: [...fs.readFileSync(await d.path())] }); }
    // un file solo: il pulsante grande
    if (!out.length) { const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.modal.res .res-main').click()]); out.push({ nome: d.suggestedFilename(), info: '', bytes: [...fs.readFileSync(await d.path())] }); }
    return out;
  };
  const confronta = (p, a, bb) => p.evaluate(async ([a, b]) => { const x = await letto(new Uint8Array(a)), y = await letto(new Uint8Array(b)); return { punti: diversi(x.r, y.r), testo: x.t.join('\n') === y.t.join('\n'), t: x.t, tb: y.t }; }, [a, bb]);
  const adesso = p => p.evaluate(() => [...file360.Flow.current().bytes]);

  await prova('comandi: girate, tolte, numeri, filigrana, compresso: ogni file come fatto a mano, con le sue pagine', async () => {
    const FRASI = ['ruota le pagine pari a destra', 'elimina la 1', 'numera in alto a destra', 'filigrana RISERVATO', 'comprimi'], ALTRI = ['tesi.pdf', 'cedolini.pdf', 'contratto-servizi.pdf'];
    const [p, ...mani] = await Promise.all([apri(), ...ALTRI.map(f => apri(f))]);
    await Promise.all([p, ...mani].map(q => q.evaluate(l => fai(l), FRASI)));
    const M = await apriAltri(p), prima = await p.evaluate(() => pila());
    ok((await M.locator('.check input:checked').count()) === prima.split('|').length - 1, 'righe: ' + (await M.innerText()));
    ok(/pagine pari/.test(await M.innerText()), await M.innerText());
    await scegli(p, ALTRI);
    const out = await scaricati(p);
    ok(out.map(o => o.nome).join() === 'tesi-modificato.pdf,cedolini-modificato.pdf,contratto-servizi-modificato.pdf', out.map(o => o.nome).join());
    for (const [i, o] of out.entries()) { const r = await confronta(p, o.bytes, await adesso(mani[i])); ok(r.testo && r.punti === 0, `${o.nome}: ${r.punti} punti, testo ${r.testo}`); }
    ok((await p.evaluate(() => pila())) === prima, 'il documento aperto è cambiato');
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('strumenti: numeri con le proprie scelte e il nome del file, Impagina, un passaggio tolto dalla lista', async () => {
    const lavora = async p => {
      await strumento(p, 'numeri');
      await p.evaluate(() => 0);
      const t = p.locator('.stage'); await t.locator('label', { hasText: 'Intestazione' }).first().locator('input').setChecked(true, { force: true });
      await applica(p);
      await strumento(p, 'impagina'); await p.evaluate(() => file360.docAttivo.track.restore(JSON.stringify({ mode: 'nup', n: 2, margin: 5, border: true }))); await p.waitForTimeout(500); await applica(p);
    };
    const [p, q] = await Promise.all([apri(), apri('tesi.pdf')]);
    await Promise.all([lavora(p), lavora(q)]);
    await p.evaluate(() => fai(['filigrana BOZZA']));
    const M = await apriAltri(p); await M.locator('.check', { hasText: 'Filigrana' }).locator('input').setChecked(false);
    await scegli(p, ['tesi.pdf']); const [o] = await scaricati(p), r = await confronta(p, o.bytes, await adesso(q));
    ok(r.testo && r.punti === 0 && /tesi/.test(r.t[0]), `${r.punti} punti, testo ${r.testo}: ${r.t[0].slice(0, 80)} | ${r.tb[0].slice(0, 80)}`);
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('scansioni: OCR e Migliora con le stesse scelte', async () => {
    const lavora = async (p, f) => {
      await strumento(p, 'migliora'); await p.locator('.stage [data-mode=bw]').click(); await p.waitForTimeout(500); await applica(p, 90000);
      await strumento(p, 'ocr'); await p.waitForTimeout(1500); await applica(p, 120000);
    };
    const [p, q] = await Promise.all([apri('delega-scansione.pdf'), apri('lettera-scansione.pdf')]);
    await Promise.all([lavora(p), lavora(q)]);
    await apriAltri(p); await scegli(p, ['lettera-scansione.pdf', 'cedolini.pdf']);
    const [o, c] = await scaricati(p, 180000), r = await confronta(p, o.bytes, await adesso(q));
    const parole = t => t.join(' ').split(/\s+/).filter(Boolean).length;
    ok(r.punti >= 0 && r.punti < 400 && Math.abs(parole(r.t) - parole(r.tb)) <= 3 && parole(r.t) > 20, `${r.punti} punti, parole ${parole(r.t)} e ${parole(r.tb)}`);
    // un PDF che ha già il testo resta com'è, e lo dice
    ok(c.nome === 'cedolini.pdf' && /niente da cambiare/.test(c.info) && /il testo c’era già/.test(c.info), `${c.nome}: ${c.info}`);
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('ciò che vale solo per questo documento è detto; file rotti e troppi file non fermano gli altri', async () => {
    const p = await apri();
    await p.evaluate(async () => { const F = file360.Flow; F.push(await con(F.current().bytes, [['X', 50, 50]]), 'x', 'modifica'); await F.current().letta; });
    let M = await apriAltri(p); ok(/valgono solo per questo documento/.test(await M.innerText()) && !(await M.getByRole('button', { name: 'Scegli i PDF' }).count()), await M.innerText()); await M.getByRole('button', { name: 'Ho capito' }).click();
    await p.evaluate(() => fai(['numera']));
    M = await apriAltri(p); ok(/Non si ripetono[\s\S]*Testo modificato: testo, firme/.test(await M.innerText()), await M.innerText());
    const buono = fs.readFileSync(fx('contratto-lavoro.pdf')), file = Array.from({ length: 21 }, (_, i) => ({ name: i === 3 ? 'guasto.pdf' : 'copia.pdf', mimeType: 'application/pdf', buffer: i === 3 ? Buffer.from('non è un pdf') : buono }));
    await scegli(p, file); await p.locator('.modal.res').waitFor({ timeout: 60000 });
    const R = await p.locator('.modal.res').innerText(), nomi = await p.locator('.modal.res .rn b').allInnerTexts();
    // annullato a metà: niente finestra dei risultati, e si può ripartire
    await p.keyboard.press('Escape'); await p.evaluate(async () => { const { Comandi } = await file360.carica('Comandi'); const c = Comandi.capisci('rifai su altri file'); if (c?.passi[0].fai !== 'altri' || Comandi.capisci('stessi passaggi su altri pdf')?.passi[0].fai !== 'altri') throw new Error('comando non capito'); Comandi.esegui(c); });
    M = finestra(p); await M.waitFor(); await scegli(p, Array.from({ length: 20 }, () => 'lungo-300.pdf')); await p.locator('.scrim.busy').getByRole('button', { name: 'Annulla' }).click({ timeout: 60000 });
    await p.locator('.scrim.busy').waitFor({ state: 'detached' }); await p.waitForTimeout(500); ok(!(await p.locator('.modal').count()) && (await p.evaluate(() => file360.Flow.state().n)) === 3, 'annullato: ' + (await p.locator('.modal').count()));
    ok(nomi.length === 19 && new Set(nomi).size === 19, nomi.join()); ok(/primi 20/.test(R) && /Non riusciti: guasto\.pdf/.test(R), R.slice(0, 600));
    ok(!p.errs.filter(e => !/InvalidPDF|guasto|Invalid PDF/.test(e)).length, p.errs.join('\n'));
  });

  const RIGA = [['Il cliente Zeno Quaranti, codice fiscale QRNZNE80A01H501U', 60, 420], ['firma: Zeno Quaranti', 300, 200, 1]];
  const conDati = async (p, f, righe) => { const a = await p.evaluate(async ([a, r]) => [...(await con(new Uint8Array(a), r))], [[...fs.readFileSync(fx(f))], righe]); return Buffer.from(a); };
  await prova('oscura: gli stessi tipi di dati e le stesse parole, si ricontrolla, una zona si toglie e una si aggiunge', async () => {
    const p = await apri('tesi.pdf');
    const uno = await conDati(p, 'tesi.pdf', RIGA), due = await conDati(p, 'cedolini.pdf', [['Sig. Marta Verdini, codice fiscale VRDMRT75B42F205X', 60, 420], ['firma: Zeno Quaranti', 300, 200, 1], ['tel. 333 1234567', 60, 380, 2]]);
    await closeAll();
    const q = await apri({ name: 'pratica.pdf', mimeType: 'application/pdf', buffer: uno });
    await strumento(q, 'oscura'); await q.locator('.stage .btn-run').click(); await q.locator('.stage .add-pii').waitFor(); await q.waitForTimeout(400); await q.locator('.stage .add-pii').click(); await q.waitForTimeout(500);
    await applica(q); await q.evaluate(() => fai(['numera']));
    await apriAltri(q); await scegli(q, [{ name: 'altra.pdf', mimeType: 'application/pdf', buffer: due }, { name: 'appunti-2.pdf', mimeType: 'application/pdf', buffer: fs.readFileSync(fx('appunti-2.pdf')) }]);
    const M = q.locator('.modal', { hasText: 'Ricontrolla prima di scaricare' }); await M.locator('.rc-area').first().waitFor({ timeout: 60000 });
    ok(/altra\.pdf · pagina 1/.test(await M.innerText()), await M.innerText());
    if (process.env.FOTO) await q.screenshot({ path: `${process.env.FOTO}/controlla-desk.png` });
    // si lascia il codice fiscale, si copre a mano un punto
    const cf = M.locator('.rc-area[aria-label^="Codici fiscali"]').first(); await cf.click(); ok((await M.locator('.rc-area[aria-pressed=false]').count()) === 1, 'zona tolta');
    await M.getByRole('button', { name: 'Aggiungi una zona' }).click();
    const c = await M.locator('.rc-foglio').boundingBox(), n0 = await M.locator('.rc-area').count(); await q.mouse.move(c.x + 60, c.y + 60); await q.mouse.down(); await q.mouse.move(c.x + 260, c.y + 100, { steps: 4 }); await q.mouse.up();
    ok((await M.locator('.rc-area').count()) === n0 + 1, 'zona aggiunta');
    // chiusa per sbaglio: si torna dov'era
    await q.keyboard.press('Escape'); await q.getByRole('button', { name: 'Torna al controllo' }).click(); await M.locator('.rc-area[aria-pressed=false]').waitFor();
    for (let i = 0; i < 20 && (await M.count()); i++) { const x = M.getByRole('button', { name: /^Va bene/ }); if (!(await x.count())) break; await x.click(); await q.waitForTimeout(250); }
    const out = await scaricati(q), t = await q.evaluate(async a => (await letto(new Uint8Array(a))).t, out[0].bytes);
    ok(/NREPLA90B15F205T/.test(t.join()) && !/VRDMRT|Verdini|Quaranti|1234567/.test(t.join()) && /Pagina 1 di 3/.test(t[0]), 'testo: ' + t.join(' | ').slice(-400));
    ok(!q.errs.length, q.errs.join('\n'));
  });

  await prova('telefono: finestra e controllo stanno anche a 320 px', async () => {
    for (const v of ['w320', 'iphone13']) {
      const p = await apri('contratto.pdf', v);
      await p.evaluate(async () => { const F = file360.Flow, st = { color: 'auto', dpi: 150, meta: true, clean: true, verify: false, report: false, model: 'gdpr', trovati: { si: ['nome', 'cf'], no: [], solo: false } }; F.push(F.current().bytes, 'x', 'oscura', 'Dati oscurati', { stato: { state: JSON.stringify({ aree: [[], [], []], st }), vivo: null } }); await F.current().letta; });
      await p.evaluate(async () => (await file360.carica('altriFile')).altriFile()); const M = finestra(p); await M.waitFor(); await M.evaluate(e => Promise.all(e.getAnimations({ subtree: true }).map(x => x.finished.catch(() => {}))));
      if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/altri-${v}.png` });
      const dentro = m => m.evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1 && [...e.querySelectorAll('.btn, .icon-btn')].filter(b => b.offsetWidth).every(b => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.height >= 40; }); });
      ok(await dentro(M), v + ': finestra');
      await scegli(p, ['cedolini.pdf', 'referto-1.pdf']);
      const C = p.locator('.modal', { hasText: 'Ricontrolla prima di scaricare' }); await C.locator('canvas').waitFor({ timeout: 60000 }); await C.evaluate(e => Promise.all(e.getAnimations({ subtree: true }).map(x => x.finished.catch(() => {}))));
      if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/controlla-${v}.png` });
      ok(await dentro(C), v + ': controllo'); await C.getByRole('button', { name: 'Vanno bene tutte' }).click(); await p.locator('.modal.res').waitFor({ timeout: 60000 });
      ok(!p.errs.length, p.errs.join('\n')); await closeAll();
    }
  });
  await b.close();
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
