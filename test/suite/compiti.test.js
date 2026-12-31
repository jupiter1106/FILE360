// Compiti fra due computer dello studio: un compito non si perde. Chi lo manda lo tiene in coda finché l'altro non conferma di
// averlo salvato, e lo rimanda; chi lo riceve due volte lo riconosce. Si provano i guasti veri: l'altro si chiude a metà, il
// modulo non si carica, la conferma si perde, chi manda si chiude subito, un computer lento sembra spento, due finestre aperte.
// Serve dist/sito (python3 build.py --sito); il servizio è quello vero (test/rete_server.mjs).
const { chromium } = require('playwright');
const { diventa, finche } = require('../lib');
const { spawn } = require('child_process');
const path = require('path');
const PORTA = 8900 + Math.floor(Math.random() * 60), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 30000); });
  process.on('exit', () => srv.kill());
  const br = await chromium.launch();
  const ctxA = await br.newContext(), ctxB = await br.newContext();
  // PONTE=1: senza il servizio sul sito, come online senza database (i computer si incontrano su MQTT, qui locale)
  if (process.env.PONTE === '1') for (const c of [ctxA, ctxB]) await c.addInitScript(p => { window.FILE360_RETE_PONTI = p; }, [`ws://127.0.0.1:${PORTA}/mqtt`]);
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n')[0]}`); } };
  // una pagina leggera (niente strumenti aperti); la rete si avvia da sola solo dopo qualche secondo: qui subito
  const apri = async ctx => {
    const p = await ctx.newPage();
    p.on('pageerror', e => console.log('  errore pagina:', e.message));
    await p.goto(BASE + '/');
    await p.waitForFunction(() => window.file360?.carica);
    await p.evaluate(async () => { await file360.carica('Rete'); });
    return p;
  };
  const accendi = p => p.evaluate(() => file360.Rete.avvia());
  const compiti = p => p.evaluate(async () => { await file360.carica('Compiti'); file360.Compiti.avvia(); });
  const crea = (p, titolo, d, altro = {}) => p.evaluate(async ([t, d, o]) => (await file360.Compiti.crea({ titolo: t, a: [d], ...o })).id, [titolo, d, altro]);
  // il compito è davvero salvato (nell'archivio del browser, non solo in memoria)
  const salvato = id => new Promise(r => { const q = indexedDB.open('file360-compiti', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('lista'); g.onsuccess = () => { q.result.close(); r((g.result || []).some(c => c.id === id)); }; }; });
  const inCoda = p => p.evaluate(() => new Promise(r => { const q = indexedDB.open('file360-rete', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('codaCp'); g.onsuccess = () => { q.result.close(); r((g.result || []).length); }; }; }));
  const codaVuota = async (p, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (!(await inCoda(p))) return true; await new Promise(r => setTimeout(r, 300)); } return false; };
  const vede = (p, d, ms = 60000) => finche(p, d => file360.Rete.membri.some(m => m.d === d && file360.Rete.statoDi(m) === 'acceso'), d, { timeout: ms });

  let pa = await apri(ctxA), pb = await apri(ctxB);
  const codice = await pa.evaluate(() => file360.Rete.crea());
  await pb.evaluate(c => file360.Rete.entra(c), codice);
  const dA = await pa.evaluate(() => file360.Rete.io), dB = await pb.evaluate(() => file360.Rete.io);
  await compiti(pa);
  await vede(pa, dB); await vede(pb, dA);

  await prova('A assegna un compito a B: B lo salva, conferma e la coda di A si svuota', async () => {
    const id = await crea(pa, 'Visura Rossi', dB);
    ok(await inCoda(pa) >= 1 || await pb.evaluate(salvato, id), 'il compito parte senza passare dalla coda');
    await finche(pb, salvato, id, { timeout: 30000 });
    ok(await codaVuota(pa), 'A non ha ricevuto la conferma');
  });

  await prova('B non riesce a salvare: non conferma, A lo tiene e lo rimanda finché B non lo salva', async () => {
    await pb.evaluate(() => { const C = file360.Compiti; window.__vero = C.ricevi; window.__no = 0; C.ricevi = async () => { window.__no++; throw new Error('archivio pieno (prova)'); }; });
    const id = await crea(pa, 'Bilancio Bianchi', dB);
    await finche(pb, () => window.__no > 0, null, { timeout: 30000 });
    await pb.waitForTimeout(1500);
    ok(await inCoda(pa) === 1, 'A ha tolto dalla coda un compito che B non ha salvato');
    await pb.evaluate(() => { file360.Compiti.ricevi = window.__vero; });
    await finche(pb, salvato, id, { timeout: 60000 }).catch(() => { throw new Error('il compito non è stato rimandato'); });
    ok(await codaVuota(pa), 'dopo il rinvio A non ha la conferma');
  });

  await prova('la conferma si perde: A rimanda, B riconosce il doppione (un compito, un avviso) e conferma di nuovo', async () => {
    let perse = 0;
    await ctxB.route('**/api/rete/', async r => { const b = r.request().postDataJSON?.() || {}; if (b.op === 'manda' && !perse) { perse++; return r.abort(); } return r.continue(); });
    const id = await crea(pa, 'F24 Verdi', dB);
    await finche(pb, salvato, id, { timeout: 30000 });
    ok(await codaVuota(pa, 90000), 'A non ha mai avuto la conferma');
    await ctxB.unroute('**/api/rete/');
    ok(perse === 1, 'la prova non ha fermato la conferma');
    const n = await pb.evaluate(async t => ({ c: (await file360.Compiti.lista()).filter(c => c.titolo === t).length, avvisi: [...document.querySelectorAll('.toast')].filter(e => e.textContent.includes(t)).length }), 'F24 Verdi');
    ok(n.c === 1 && n.avvisi <= 1, 'doppione: ' + JSON.stringify(n));
  });

  await prova('A si chiude prima che B risponda: alla riapertura il compito riparte da solo', async () => {
    await ctxA.route('**/api/rete/', async r => ((r.request().postDataJSON?.() || {}).op === 'manda' ? r.abort() : r.continue()));
    const id = await crea(pa, 'Atto Neri', dB);
    await finche(pa, () => new Promise(r => { const q = indexedDB.open('file360-rete', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('codaCp'); g.onsuccess = () => { q.result.close(); r((g.result || []).length === 1); }; }; }), null, { timeout: 10000 });
    await pa.close(); await ctxA.unroute('**/api/rete/');
    ok(!(await pb.evaluate(salvato, id)), 'B lo aveva già: la prova non vale');
    pa = await apri(ctxA); await accendi(pa); await compiti(pa);
    await finche(pb, salvato, id, { timeout: 60000 }).catch(() => { throw new Error('il compito si è perso con la chiusura di A'); });
    ok(await codaVuota(pa), 'la coda non si è svuotata');
  });

  await prova('un computer dello studio che non compare (ancora) nell’elenco non fa perdere il compito', async () => {
    const strano = 'x'.repeat(22);
    await pa.evaluate(d => { file360.Rete.mandaCompito(d, { compito: { id: 'fantasma', titolo: 'x', da: file360.Rete.io, a: [d] } }); }, strano);
    await pa.waitForTimeout(500); await pa.evaluate(() => file360.Rete.ciaoOra());
    ok(await inCoda(pa) === 1, 'il compito per chi non è in elenco è sparito dalla coda');
    await pa.evaluate(() => new Promise(r => { const q = indexedDB.open('file360-rete', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); t.objectStore('kv').put([], 'codaCp'); t.oncomplete = () => { q.result.close(); r(); }; }; }));
  });

  await prova('B è acceso ma lento e per A sembra spento: il compito va nella cassetta e B lo ritira subito, non dopo un’ora', async () => {
    await pa.evaluate(d => { const m = file360.Rete.membri.find(x => x.d === d); m.seen = 0; m.push = false; }, dB);
    const t0 = Date.now(), id = await crea(pa, 'Perizia Gialli', dB);
    await finche(pb, salvato, id, { timeout: 45000 }).catch(() => { throw new Error('B è acceso ma il compito resta nella cassetta'); });
    ok(Date.now() - t0 < 45000 && await codaVuota(pa), 'la conferma dalla cassetta non arriva');
  });

  await prova('un compito con una lunga storia (oltre il limite del servizio) arriva lo stesso', async () => {
    const id = await crea(pa, 'Pratica lunga', dB);
    await finche(pb, salvato, id, { timeout: 30000 });
    await pa.evaluate(async id => { const c = (await file360.Compiti.lista()).find(c => c.id === id); for (let i = 0; i < 40; i++) c.commenti.push({ id: 'k' + i, t: 1e12 + i, chi: file360.Rete.io, testo: 'nota ' + i + ' ' + 'à'.repeat(1500) }); await file360.Compiti.commenta(id, 'ultima nota'); }, id);
    await finche(pb, async id => (await file360.Compiti.lista()).find(c => c.id === id)?.commenti.some(k => k.testo === 'ultima nota'), id, { timeout: 45000 }).catch(() => { throw new Error('l’aggiornamento troppo lungo non arriva'); });
    ok(await codaVuota(pa), 'la coda non si è svuotata');
  });

  await prova('B ha due finestre: il compito arrivato in una resta anche quando l’altra salva; eliminato, non ricompare', async () => {
    const pb2 = await apri(ctxB); await compiti(pb2); await compiti(pb); await pb2.evaluate(() => file360.Compiti.lista());
    const id = await crea(pa, 'Catasto Blu', dB);
    await finche(pb, salvato, id, { timeout: 30000 });
    const mio = await pb2.evaluate(async () => { const c = await file360.Compiti.crea({ titolo: 'Solo mio' }); return c.id; });
    await finche(pb, salvato, mio, { timeout: 10000 });
    ok(await pb.evaluate(salvato, id), 'l’altra finestra ha cancellato il compito arrivato');
    await finche(pb2, async id => (await file360.Compiti.lista()).some(c => c.id === id), id, { timeout: 10000 }).catch(() => { throw new Error('la seconda finestra non vede il compito'); });
    const vecchio = await pb.evaluate(async id => JSON.parse(JSON.stringify((await file360.Compiti.lista()).find(c => c.id === id))), id);
    await pa.evaluate(id => file360.Compiti.elimina(id), id);
    const via = async id => !(await file360.Compiti.lista()).some(c => c.id === id);
    await finche(pb, via, id, { timeout: 30000 }); await finche(pb2, via, id, { timeout: 10000 });
    await pb2.evaluate(async ([c, d]) => file360.Compiti.ricevi({ cp: { compito: c }, da: d, nome: 'A' }), [vecchio, dA]);
    ok(await pb2.evaluate(via, id) && !(await pb.evaluate(salvato, id)), 'un aggiornamento vecchio ha fatto ricomparire il compito eliminato');
    await pb2.close();
  });

  await prova('B è chiuso: nei Compiti di A si vede «In attesa di conferma» (scheda e dettaglio); B riapre, conferma, e sparisce da solo', async () => {
    await pb.close();
    await pa.evaluate(() => { sessionStorage.setItem('f360-cp-filtro', 'dati'); location.hash = '#compiti'; });
    await pa.waitForSelector('.cp-elenco', { timeout: 20000 });
    const id = await crea(pa, 'Visto Viola', dB);
    ok(await pa.locator('.cp-att').count() === 0, 'l’attesa si vede subito, prima ancora di dare il tempo alla conferma');
    const carta = pa.locator(`.cp-card[data-id="${id}"]`);
    await carta.locator('.cp-att').waitFor({ timeout: 15000 });
    ok(/In attesa di conferma/.test(await carta.innerText()), 'manca il testo');
    ok(/non l'ha ancora ricevuto|nella cassetta/.test(await carta.locator('.cp-att').getAttribute('title')), 'l’attesa non dice perché');
    await carta.click(); await pa.waitForSelector('.cp-det .cp-att-det p', { timeout: 5000 });
    await pa.locator('.cp-det textarea[aria-label="Commento"]').fill('sto scrivendo');
    pb = await apri(ctxB); await accendi(pb); await compiti(pb);
    await finche(pb, salvato, id, { timeout: 60000 });
    await finche(pa, () => !document.querySelector('.cp-att-det p') && !document.querySelector('.cp-card .cp-att'), null, { timeout: 40000 }).catch(() => { throw new Error('dopo la conferma l’attesa resta scritta'); });
    ok(await pa.locator('.cp-det textarea[aria-label="Commento"]').inputValue() === 'sto scrivendo', 'la conferma ha cancellato il commento che stavi scrivendo');
  });

  await prova('B ha file360 chiuso ma gli avvisi accesi: il compito lo sveglia una volta sola, e resta in coda finché non conferma', async () => {
    if (process.env.PONTE === '1') return;   // senza servizio sul sito gli avvisi non ci sono
    await pa.close(); await pb.close();
    await ctxA.route('**/api/cassetta/**', r => r.fulfill({ json: { attivo: false } }));
    let sveglie = 0;
    await ctxA.route('**/api/rete/', async r => {
      const b = r.request().postDataJSON?.() || {};
      if (b.op === 'manda' && b.a === dB && b.sveglia) sveglie++;
      const x = await r.fetch(), j = await x.json();
      for (const m of j.membri || []) if (m.d === dB) { m.push = true; m.seen = 0; }
      return r.fulfill({ response: x, json: j });
    });
    pa = await apri(ctxA); await accendi(pa); await compiti(pa);
    await finche(pa, d => file360.Rete.membri.some(m => m.d === d && file360.Rete.statoDi(m) === 'avviso'), dB, { timeout: 20000 });
    const id = await crea(pa, 'Sveglia Rosa', dB);
    await diventa(() => sveglie > 0); await pa.waitForTimeout(9000);   // parte, e per 9 s non si ripete
    ok(sveglie === 1, 'avvisi mandati: ' + sveglie);
    ok(await inCoda(pa) === 1, 'il compito non è più in coda');
    await ctxA.unroute('**/api/rete/');
    pb = await apri(ctxB); await accendi(pb); await compiti(pb);
    await finche(pb, salvato, id, { timeout: 60000 });
    ok(await codaVuota(pa), 'la conferma non arriva');
  });

  await br.close(); srv.kill();
  console.log(fallito ? `\ncompiti: ${fallito} prove fallite` : '\ncompiti: tutto verde');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
