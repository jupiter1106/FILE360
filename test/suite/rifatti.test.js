// Impagina e Oscura si rifanno da soli (src/app/passaggi/rifatti.js): se si toglie o si cambia un passaggio che stava prima,
// nessuna domanda e lo stesso documento che rifarli a mano, in ogni modo di Impagina e con gli altri passaggi dopo. In Oscura
// l'area segue il dato che si è spostato, le scelte restano, le pagine che non sono cambiate restano quelle già fatte, e quelle
// cambiate si fanno ricontrollare una a una (anche al telefono). Nessun errore in console.
const { chromium, open, fx, closeAll } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  const prova = async (nome, f) => { if (solo && !nome.includes(solo)) return; await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${(e.message || e).split('\n').slice(0, 6).join('\n     ')}`); } };
  const apri = async (f = 'contratto.pdf', dove = 'desk1440') => {
    const { page: p } = await open(b, dove);
    p.setDefaultTimeout(30000);
    await p.locator('.wb-input').setInputFiles(fx(f)); await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
    await p.evaluate(() => {
      const F = file360.Flow, W = window;
      // un testo scritto su ogni pagina (o su una), come passaggio
      W.con = async (bytes, l) => { const pdf = await file360.loadLib(bytes), f = await pdf.embedFont('Helvetica'); for (const [s, x, y, solo] of l) pdf.getPages().forEach((p, i) => (solo == null || solo === i) && p.drawText(s, { x, y, size: 12, font: f })); return pdf.save(); };
      W.scrivi = async (...l) => { F.push(await con(F.current().bytes, l), 'x.pdf', 'modifica', 'Scritto'); await F.current().letta; };
      W.testi = async (v = F.current()) => { const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise, r = []; for (let i = 1; i <= d.numPages; i++) r.push((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' ')); d.destroy(); return r; };
      W.disegni = async (v = F.current()) => { const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise, r = []; for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i), vp = p.getViewport({ scale: 0.6 }), c = new OffscreenCanvas(Math.round(vp.width), Math.round(vp.height)), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await p.render({ canvasContext: x, viewport: vp }).promise; r.push({ w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }); } d.destroy(); return r; };
      W.diversi = (a, b) => { if (a.length !== b.length) return `pagine ${a.length} e ${b.length}`; return Math.max(...a.map((p, i) => { const q = b[i]; if (p.w !== q.w || p.h !== q.h) return 1e9; let k = 0; for (let j = 0; j < p.d.length; j += 4) if (Math.abs(p.d[j] - q.d[j]) > 60) k++; return k; })); };
      W.togli = async n => { const { Passaggi } = await file360.carica('Passaggi'); await Passaggi.togli(F.pila()[n]); await F.current().letta; };
      // il passaggio 1 cambiato: la strada di «Cambia» e «Applica», con un documento preparato qui
      W.cambia1 = async l => { const { Passaggi } = await file360.carica('Passaggi'), S = file360.docAttivo.S; F.riapri(F.pila()[1], F.pila().slice(2)); S.rifare.aperto = false; F.push(await con(F.pila()[0].bytes, l), 'x.pdf', 'modifica', 'Scritto'); await Passaggi.riporta(); await F.current().letta; };
      W.pila = () => F.pila().map(v => v.label).join('|');
      W.domande = 0; new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => /Due passaggi sullo stesso punto/.test(n.textContent || '') && W.domande++))).observe(document.body, { childList: true, subtree: true });
    });
    return p;
  };
  const scegli = async (p, id) => {
    await p.evaluate(id => file360.Flow.go(id), id);
    await p.waitForFunction(i => file360.Stato?.strumento === i || document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page', id, { timeout: 30000 });
    await p.waitForSelector('#main .tool[data-spazio] .stage .ws .btn-run'); await p.waitForTimeout(500);
  };
  const applica = async p => { const s = await p.evaluate(() => file360.Flow.state().n); await p.click('.stage .btn-run'); await p.waitForFunction(s => file360.Flow.state().n > s, s, { timeout: 60000 }); await p.waitForTimeout(400); const X = p.locator('.modal.res'); if (await X.count()) { await X.getByRole('button', { name: 'Torna al documento' }).click(); await p.waitForTimeout(400); } await p.evaluate(() => file360.Flow.current().letta); };
  const senzaDomande = async (p, nome) => { ok(!(await p.evaluate(() => window.domande)), nome + ': ha fatto una domanda'); ok(!p.errs.length, nome + ': errori ' + p.errs.join('\n')); };

  const MODI = {
    formato: { mode: 'uniform', paper: 'a5', margin: 5 },
    'due per foglio': { mode: 'nup', n: 2, margin: 5, border: true },
    libretto: { mode: 'booklet', margin: 5 },
    rilegatura: { mode: 'margins', mType: 'add', bind: 15 },
    rifilate: { mode: 'margins', mType: 'crop', pad: 5 },
    'divise in due': { mode: 'split', splitAll: true },
    tavola: { mode: 'poster', pscale: 'custom', pct: 150, margin: 6 },
    'pagine scelte': { mode: 'nup', n: 2, margin: 5, seq: [2, 0] },
  };
  const impagina = async (p, st) => { await scegli(p, 'impagina'); await p.evaluate(st => file360.docAttivo.track.restore(JSON.stringify(st)), st); await p.waitForTimeout(st.mType === 'crop' ? 2500 : 500); await applica(p); };
  for (const gruppo of [Object.keys(MODI).slice(0, 4), Object.keys(MODI).slice(4)])
    await prova(`impagina (${gruppo.join(', ')}): cambiando o togliendo ciò che stava prima, come rifarlo a mano`, async () => {
      const esiti = await Promise.all(gruppo.map(async nome => {
        const p = await apri(), st = MODI[nome];
        try {
          // a mano, sul documento cambiato e su quello senza il passaggio
          await p.evaluate(() => scrivi(['CAMBIATO', 200, 300])); await impagina(p, st);
          await p.evaluate(async () => { window.aMano = await disegni(); const F = file360.Flow; F.mettiSu(F.pila()[0]); }); await impagina(p, st);
          await p.evaluate(async () => { window.senza = await disegni(); const F = file360.Flow; F.mettiSu(F.pila()[0]); await scrivi(['UNO', 200, 300]); }); await impagina(p, st);
          const r = await p.evaluate(async () => {
            const F = file360.Flow, out = {};
            await cambia1([['CAMBIATO', 200, 300]]); out.pila = pila(); out.cambiato = diversi(await disegni(), aMano);
            // ora anche qualcosa dopo: resta sui fogli, e il documento sotto è lo stesso
            await scrivi(['DOPO', 40, 40]); await togli(1); out.dopo = (await testi()).every(t => /DOPO/.test(t)); out.pila2 = pila();
            await togli(2); out.tolto = diversi(await disegni(), senza);
            return out;
          });
          ok(r.pila === 'Originale|Scritto|Impaginato' && r.cambiato <= 4, `cambiato: ${r.pila} ${r.cambiato} punti`);
          ok(r.dopo && r.pila2 === 'Originale|Impaginato|Scritto' && r.tolto <= 4, `tolto: ${r.pila2} ${r.tolto} punti, dopo ${r.dopo}`);
          await senzaDomande(p, nome);
        } catch (e) { return `${nome}: ${e.message.slice(0, 300)}`; }
      }));
      ok(!esiti.some(Boolean), esiti.filter(Boolean).join('\n'));
    });

  await prova('impagina: tolta una pagina prima, i fogli si rifanno e il commento sul foglio resta al suo posto', async () => {
    const p = await apri();
    const r = await p.evaluate(async () => { const { Comandi } = await file360.carica('Comandi'); await Comandi.esegui(Comandi.capisci('elimina la 1')); await file360.Flow.current().letta; return pila(); });
    ok(/eliminata/.test(r), r); await impagina(p, { ...MODI['due per foglio'], n: 2 });
    const t = await p.evaluate(async () => { await scrivi(['DOPO', 40, 40]); await togli(1); return { t: await testi(), pila: pila() }; });
    ok(t.t.length === 2 && /Pagina 1 di 3/.test(t.t[0]) && /Pagina 3 di 3/.test(t.t[1]), 'fogli: ' + t.t.map(x => x.slice(-70)).join(' | ')); ok(/DOPO/.test(t.t.join()), 'il testo sul foglio è sparito');
    await senzaDomande(p, 'pagina tolta');
  });

  // il dato da coprire: scritto in un punto, poi spostato
  const DATO = 'Zeno Quaranti', area = async (p, n = 1) => { await p.evaluate(n => file360.Moduli.Viewer.current.go(n), n); await p.waitForTimeout(700); };
  const copri = async (p, parole) => { // un clic sulla prima parola, trascinando fino all'ultima
    await p.waitForFunction(w => [...document.querySelectorAll('.v-overlay .rword')].length > 5, null, { timeout: 30000 });
    const q = await p.evaluate(([a, z]) => { const V = file360.Moduli.Viewer.current, r = V.overlay.getBoundingClientRect(); return [a, z].map(([x, y]) => [r.x + x * V.cur, r.y + (V.overlay.clientHeight / V.cur - y) * V.cur]); }, parole);
    await p.locator('.v-overlay').evaluate((e, y) => { const s = e.closest('.v-scroll'); s.scrollTop += y - innerHeight / 2; }, q[0][1]); await p.waitForTimeout(200);
    const q2 = await p.evaluate(([a, z]) => { const V = file360.Moduli.Viewer.current, r = V.overlay.getBoundingClientRect(); return [a, z].map(([x, y]) => [r.x + x * V.cur, r.y + (V.overlay.clientHeight / V.cur - y) * V.cur]); }, parole);
    await p.mouse.move(...q2[0]); await p.mouse.down(); await p.mouse.move(...q2[1], { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(400);
  };
  const nero = (p, x, y, w, h, n = 1) => p.evaluate(async ([x, y, w, h, n]) => { const d = (await disegni())[n - 1], k = 0.6; let s = 0, t = 0; for (let j = Math.round(d.h - (y + h) * k); j < d.h - y * k; j++) for (let i = Math.round(x * k); i < (x + w) * k; i++) { t++; s += d.d[(j * d.w + i) * 4] < 60; } return s / t; }, [x, y, w, h, n]);

  await prova('oscura: l’area segue il dato che si è spostato, il resto è come prima, le pagine cambiate si ricontrollano', async () => {
    const p = await apri();
    await p.evaluate(D => scrivi([D, 200, 300, 0], ['fine', 300, 300, 1]), DATO);
    await scegli(p, 'oscura'); await copri(p, [[205, 304], [270, 304]]);
    await p.locator('.stage .seg button', { hasText: /^Nero$/ }).click(); await p.locator('.stage label', { hasText: 'Rapporto di oscuramento' }).locator('input').setChecked(false, { force: true });
    await applica(p);
    ok((await nero(p, 202, 300, 60, 8)) > 0.9, 'non è nero: ' + await nero(p, 202, 300, 60, 8)); ok(!/Quaranti/.test((await p.evaluate(() => testi()))[0]), 'il dato si legge ancora');
    // il testo di prima si sposta più in basso, e in seconda pagina cambia
    const r = await p.evaluate(async D => { const prima = file360.Flow.current().bytes; await cambia1([[D, 200, 220, 0], ['cambiata', 300, 300, 1]]); const v = file360.Flow.current(); return { t: await testi(), pila: pila(), c: v.controlla, st: JSON.parse(v.stato.state) }; }, DATO);
    ok(r.pila === 'Originale|Scritto|Dati oscurati', r.pila); ok(!/Zeno|Quaranti/.test(r.t.join()) && /cambiata/.test(r.t[1]) && !/fine/.test(r.t[1].slice(-60)), 'testo: ' + r.t.map(x => x.slice(-60)).join(' | '));
    ok((await nero(p, 202, 220, 60, 8)) > 0.9, 'il dato spostato non è coperto'); ok((await nero(p, 202, 300, 60, 8)) < 0.3, 'resta l’area dove il dato non c’è più');
    ok(r.c?.join() === '1' && r.st.aree[0].length === 1 && r.st.st.color === '#000000' && r.st.st.report === false, JSON.stringify([r.c, r.st]));
    // la nota lo dice, «Ricontrolla» mostra la pagina con l'area; «Va bene» chiude il conto
    await p.locator('.sl-pila-nota', { hasText: 'Oscurate di nuovo pagina 1: ricontrollale' }).getByText('Ricontrolla', { exact: true }).click();
    const M = p.locator('.modal', { hasText: 'Ricontrolla la pagina 1' }); await M.locator('.rc-area').waitFor(); ok((await M.locator('.rc-area').count()) === 1, 'aree');
    await M.getByRole('button', { name: 'Va bene' }).click(); await M.waitFor({ state: 'detached' }); ok(!(await p.locator('.sl-pila [aria-label^="Ricontrolla"]').count()), 'il segno resta');
    // con la matita le scelte sono quelle
    await p.evaluate(async () => (await file360.carica('Passaggi')).Passaggi.cambia(file360.Flow.pila()[2])); await p.waitForSelector('.stage .btn-run'); await p.waitForTimeout(900);
    ok((await p.locator('.stage .seg button.on').allInnerTexts()).includes('Nero') && !(await p.evaluate(() => file360.Flow.dirty())), 'riaperto con altre scelte');
    await senzaDomande(p, 'oscura');
  });

  await prova('oscura: togliendo quello che stava prima le pagine oscurate non cambiate restano quelle, e una copia si oscura anche lei', async () => {
    const p = await apri();
    await p.evaluate(D => scrivi([D, 200, 300, 0]), DATO); await p.evaluate(() => scrivi(['ALTRO', 300, 200, 1]));
    await scegli(p, 'oscura'); await copri(p, [[205, 304], [270, 304]]); await applica(p);
    const r = await p.evaluate(async () => {
      const F = file360.Flow, img = async v => { const pdf = await file360.loadLib(v.bytes), R = pdf.getPage(0).node.Resources().toString(); const X = pdf.context.lookup(pdf.getPage(0).node.Resources().lookup(file360.PDFLib.PDFName.of('XObject')).values()[0]); return X.getContents().length; };
      const a = await img(F.current()); await togli(2); return { a, b: await img(F.current()), c: F.current().controlla, t: await testi(), pila: pila() };
    });
    ok(r.a === r.b && !r.c && !/Zeno|ALTRO/.test(r.t.join()) && r.pila === 'Originale|Scritto|Dati oscurati', JSON.stringify([r.a, r.b, r.c, r.pila]));
    await senzaDomande(p, 'tenute');
  });

  await prova('telefono: la riga dei passaggi dice che c’è da ricontrollare, la finestra ci sta anche a 320 px', async () => {
    for (const v of ['w320', 'iphone13']) {
      const p = await apri('contratto.pdf', v);
      await p.evaluate(D => scrivi([D, 200, 300]), DATO); await scegli(p, 'oscura');
      await p.evaluate(async () => { const B = [{ id: 1, x: 198, y: 528, w: 90, h: 18, color: 'auto', bg: '#FFFFFF', t: 'Zeno Quaranti' }], N = 3; file360.Flow.push(file360.Flow.current().bytes, 'x', 'oscura', 'Dati oscurati', { stato: { state: JSON.stringify({ aree: Array.from({ length: N }, () => B), st: { color: 'auto', dpi: 150, meta: true, clean: true, verify: false, report: false, model: 'gdpr' } }), vivo: null } }); await file360.Flow.current().letta; });
      await p.evaluate(D => cambia1([[D, 100, 220]]), DATO); await p.waitForTimeout(500);
      ok(!/Zeno/.test((await p.evaluate(() => testi())).join()), 'si legge ancora'); await p.evaluate(async () => { await (await file360.carica('SpazioLavoro')).SpazioLavoro.ridisegna(); }); await p.waitForTimeout(700);
      await p.evaluate(async () => (await file360.carica('Passaggi')).Passaggi.guardaOscurate(file360.Flow.current()));
      const M = p.locator('.modal', { hasText: 'Ricontrolla la pagina 1 (1 di 3)' }); await M.locator('.rc-area').first().waitFor(); await M.evaluate(e => Promise.all(e.getAnimations({ subtree: true }).map(x => x.finished.catch(() => {}))));
      if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/ricontrolla-${v}.png` });
      ok(await M.evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1 && [...e.querySelectorAll('.btn')].every(b => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.height >= 40; }); }), v + ': pulsanti fuori o piccoli');
      await M.getByRole('button', { name: 'Va bene, la prossima' }).click(); await p.locator('.modal h3', { hasText: 'pagina 2 (2 di 3)' }).waitFor();
      await p.getByRole('button', { name: 'Correggi le aree' }).click(); await p.waitForSelector('.stage .btn-run'); await p.waitForFunction(() => file360.Moduli.Viewer.current?.page === 2, null, { timeout: 10000 });
      ok(!p.errs.length, p.errs.join('\n'));
      await closeAll();
    }
  });
  await b.close();
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
