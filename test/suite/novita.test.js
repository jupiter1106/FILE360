// Novità e cronologia delle versioni: chi usava già file360 vede le novità una volta; chi arriva ora no;
// la cronologia si apre dal piè di pagina, dal menu laterale e da #novita, con tutte le versioni da Officina PDF in poi.
const L = require('../lib'); const { diventa } = L;
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await L.chromium.launch(); let fallito = 0;
  const prova = async (nome, f) => { try { await f(); console.log('  ✓ ' + nome); } catch (e) { fallito++; console.log('  ✗ ' + nome + '\n     ' + e.message.split('\n')[0]); } };
  await prova('chi arriva per la prima volta non vede finestre', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(2500);
    ok(!(await page.locator('.nv-pop').count()), 'novità a un utente nuovo');
    ok(await page.evaluate(() => localStorage.getItem('file360.versioneVista') === file360.VERSIONI[0].v), 'versione non segnata'); await ctx.close();
  });
  await prova('chi aveva già usato file360 vede le novità una volta sola, poi la cronologia completa', async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    await page.addInitScript(() => { if (!localStorage.getItem('file360.versioneVista')) { localStorage.setItem('file360.ribbonTab', 'home'); localStorage.setItem('file360.versioneVista', '1.9'); } });
    await page.goto(L.APP); await page.waitForSelector('.nv-pop', { timeout: 8000 });
    const t = await page.locator('.nv-pop').innerText(); const ult = await page.evaluate(() => file360.carica('NovitaCorpo').then(M => M.NovitaCorpo.versioni[0])); ok(/Novità/.test(t) && t.includes(ult.nome) && t.includes(ult.punti[0][1].slice(0, 40)), 'contenuto: ' + t.slice(0, 80));
    await page.locator('.nv-pop button', { hasText: 'Tutte le versioni' }).click(); await page.waitForSelector('.nv-lista');
    const n = await page.locator('.nv-v').count(); ok(n >= 8, 'versioni elencate: ' + n);
    const lista = await page.locator('.nv-lista').innerText(); ok(/Officina PDF/.test(lista) && /30 novembre 2026/.test(lista), 'manca l’inizio o la data');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    // (con file:// il browser di prova non conserva localStorage tra un caricamento e l'altro: si ripete il controllo dell'avvio)
    await page.evaluate(() => file360.Novita.controlla()); await page.waitForTimeout(400);
    ok(!(await page.locator('.nv-pop').count()), 'le novità si ripresentano'); await ctx.close();
  });
  await prova('note di lavori diversi: il numero lo dà la data, e chi arriva con una data vecchia viene fermato', async () => {
    const N = require('../../tools/build/note.js'), nota = (file, ora, altro) => ({ file, nome: file, quando: `2027-01-02T${ora}:00+01:00`, punti: [], ...altro });
    const a = nota('a.json', '10:00'), c = nota('c.json', '11:00', { piccola: true }), d = nota('d.json', '12:00'), num = L => N.numera(L, '2.75').map(n => n.file[0] + n.v).join(' ');
    ok(num([d, c, a]) === 'a2.76 c2.76.1 d2.77' && num([d, a, c]) === num([a, c, d]), num([d, c, a]));
    ok(!N.spostate([a, c, d], [a, c]).length && N.spostate([a, c, d], [d]).length === 1, 'numeri già pubblicati');
    ok(/T\d\d:\d\d:\d\d\+01:00$/.test(N.adesso(new Date('2026-12-31T23:30:00Z'))) && N.adesso(new Date('2026-07-01T23:30:00Z')) === '2026-07-02T01:30:00+02:00', N.adesso());
    let e = ''; try { N.leggi('x.json', '{"v":"2.80","nome":"x","quando":"2027-01-02T10:00:00+01:00","punti":[["nuovo","y"]]}'); } catch (x) { e = x.message; }
    ok(/il numero lo dà la build/.test(e), 'numero scritto a mano accettato');
  });
  await prova('note di rilascio: ogni punto è [nuovo|meglio|corretto, frase ≤180 caratteri, strumento esistente]', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(800);
    const err = await page.evaluate(async () => {
      // le note complete arrivano con la scheda delle novità; il nucleo ne ha solo l'indice (senza testi), che deve corrispondere
      const V = (await file360.carica('NovitaCorpo')).NovitaCorpo.versioni;
      const E = [], TIPI = ['nuovo', 'meglio', 'corretto'], esiste = id => !!(file360.TOOLS[id] || file360.PAGES[id]);
      // (l'indice si ferma alle versioni che possono ancora dare un bollino: le escluse sono tutte più vecchie di GIORNI_BOLLINO giorni)
      const I = file360.VERSIONI, breve = x => [x.v, x.data, (x.strumenti || []).join(), [...new Set(x.cita || x.punti.flatMap(p => p[2] || []))].join()].join('|');
      if (JSON.stringify(V.slice(0, I.length).map(breve)) !== JSON.stringify(I.map(breve)) || I[0].nome !== V[0].nome) E.push('indice delle versioni diverso dalle note');
      if (V.slice(I.length).some(x => x.data && Date.parse(V[0].data) - Date.parse(x.data) <= file360.GIORNI_BOLLINO * 864e5)) E.push('nell’indice manca una versione recente');
      for (const x of V) {
        if (!x.v || !x.nome || !Array.isArray(x.punti) || !x.punti.length) E.push(x.v + ': versione incompleta');
        if (x.data && !/^\d{4}-\d{2}-\d{2}$/.test(x.data)) E.push(x.v + ': data');
        for (const id of [...(x.strumenti || []), ...(x.prova || [])]) if (!esiste(id)) E.push(x.v + ': strumento inesistente ' + id);
        for (const p of x.punti || []) {
          if (!Array.isArray(p) || !TIPI.includes(p[0])) { E.push(x.v + ': tipo ' + JSON.stringify(p).slice(0, 40)); continue; }
          if (typeof p[1] !== 'string' || p[1].length < 15 || p[1].length > 180) E.push(x.v + ': lunghezza ' + (p[1] || '').length);
          for (const id of p[2] == null ? [] : [].concat(p[2])) if (!esiste(id)) E.push(x.v + ': strumento inesistente ' + id);
        }
      }
      for (const x of V) for (const id of x.strumenti || []) if (!x.punti.some(p => [].concat(p[2] || []).includes(id))) E.push(x.v + ': nessun punto per lo strumento nuovo ' + id);
      return E;
    });
    ok(!err.length, err.slice(0, 5).join(' · ')); await ctx.close();
  });
  await prova('chi torna dopo più versioni le vede tutte, con «Apri» per gli strumenti nuovi', async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    await page.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('file360.versioneVista', '2.6'); } });
    await page.goto(L.APP); await page.waitForSelector('.nv-pop', { timeout: 8000 });
    const atteso = await page.evaluate(async () => (await file360.carica('NovitaCorpo')).NovitaCorpo.versioni.findIndex(x => x.v === '2.6'));
    const t = await page.locator('.nv-pop').innerText(), n = await page.locator('.nv-perse > li').count();
    ok(t.includes(atteso + ' aggiornamenti dalla tua ultima visita'), 'titolo: ' + t.slice(0, 80));
    ok(n === Math.min(6, atteso), 'versioni elencate ' + n + ' su ' + atteso);
    const apri = page.locator('.nv-pop .nv-vai', { hasText: 'Apri ZIP' }); ok(await apri.count(), 'manca «Apri ZIP»');
    await apri.click(); await page.waitForSelector('.tool .toolhead', { timeout: 8000 }); ok(await diventa(async () => page.evaluate(() => file360.routeId() === 'dividizip' && !document.querySelector('.nv-pop'))), 'non apre lo strumento'); await ctx.close();
  });
  await prova('la cronologia divide ogni versione in Nuovo, Migliorato e Corretto', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(800);
    await page.evaluate(() => file360.Novita.cronologia()); await page.waitForSelector('.nv-lista');
    const tipi = await page.locator('.nv-lista .nv-tipo').allInnerTexts();
    ok(['Nuovo', 'Migliorato', 'Corretto'].every(x => tipi.includes(x)), 'tipi: ' + [...new Set(tipi)]);
    ok(!(await page.locator('.nv-lista .nv-g:not(.nv-nuovo):not(.nv-meglio):not(.nv-corretto)').count()), 'gruppo senza tipo'); await ctx.close();
  });
  await prova('dal piè di pagina e con #novita si apre la cronologia', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(1500);
    await page.locator('.foot-nv').click(); await page.waitForSelector('.nv-lista'); await page.keyboard.press('Escape');
    await page.goto(L.APP.split('#')[0] + '#novita'); await page.waitForSelector('.nv-lista', { timeout: 8000 }); await ctx.close();
  });
  await prova('dal menu laterale: «Versioni e novità» con la versione attuale apre la cronologia completa', async () => {
    const { page, ctx } = await L.open(b, 'desk1440'); await page.waitForTimeout(1200);
    await page.locator('#menu-btn, .topbar .icon-btn').first().click(); await page.waitForSelector('.drawer.open');
    const voce = page.locator('.drawer .dr-row', { hasText: 'Versioni e novità' });
    const ult = await page.evaluate(() => file360.VERSIONI[0].v + ' ' + file360.VERSIONI[0].nome);
    ok((await voce.innerText()).includes(ult), 'la voce non dice la versione attuale: ' + ult);
    await voce.click(); await page.waitForSelector('.nv-lista');
    ok((await page.locator('.nv-v').count()) >= 8 && !(await page.locator('.drawer.open').count()), 'cronologia o menu'); await ctx.close();
  });
  await b.close(); console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
