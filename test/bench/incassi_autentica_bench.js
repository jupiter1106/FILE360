// Incassi e pagamenti: ogni fattura dello ZIP di prova con la sua sorte attesa (saldata, scaduta, in parte, da verificare).
// Verifica di autenticità: i quattro PDF costruiti apposta danno l'esito giusto; nessun altro PDF di prova risulta alterato.
const { chromium, open, fx, FIX } = require('../lib'); const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); const { page } = await open(b, 'desk1440'); let fail = 0;
  const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fail++; };
  await page.evaluate(async () => { await file360.carica.tutti(); await file360.carica('Vendite'); await file360.carica('Incassi'); await file360.carica('Autentica'); });
  // incassi
  const att = JSON.parse(fs.readFileSync(fx('incassi-attese.json')));
  const r = await page.evaluate(async ({ zip, csv }) => {
    const u8 = Uint8Array.from(atob(zip), c => c.charCodeAt(0)), invs = [];
    for (const f of await file360.FattureKit.zipRead(u8.buffer)) invs.push(...file360.FattureKit.leggiBytes(f.data, f.name));
    const t0 = performance.now(), A = file360.Incassi.analizza(file360.Vendite.prepara(invs), file360.Incassi.leggiCsv(csv).rows);
    return { ms: performance.now() - t0, e: A.emesse.map(x => [x.numero, x.stato]), r: A.ricevute.map(x => [x.numero, x.stato]), senza: A.entrateSenza.filter(m => !/INCASSO POS/.test(m.desc)).length + A.usciteSenza.filter(m => !/STIPENDI|F24|COMMISSIONI/.test(m.desc)).length };
  }, { zip: fs.readFileSync(fx('vendite.zip')).toString('base64'), csv: fs.readFileSync(fx('estratto-conto.csv'), 'utf8') });
  const giusto = (L, exp) => L.filter(([n, s]) => exp[n] === s || (exp[n] === 'fuori' && s !== 'saldata')).length / L.length;
  const pe = giusto(r.e, att.vendite), pr = giusto(r.r, att.acquisti);
  ok(pe >= 0.99, `fatture emesse con la sorte giusta: ${(pe * 100).toFixed(1)}% (soglia 99%)`);
  ok(pr >= 0.99, `fatture ricevute con la sorte giusta: ${(pr * 100).toFixed(1)}% (soglia 99%)`);
  ok(r.senza === 0, `bonifici di fatture finiti tra i movimenti senza fattura: ${r.senza}`);
  ok(r.ms < 2000, `abbinamento di ${r.e.length + r.r.length} fatture: ${Math.round(r.ms)} ms (limite 2 s)`);
  // autenticità
  // contratto.pdf (e firmato-pades.pdf, che ne deriva) è costruito con un rettangolo bianco disegnato sopra l'ultima riga del
  // testo e i dati scritti sopra: il testo coperto c'è davvero, quindi «alterato» è la risposta giusta
  const attese = { 'contratto.pdf': 'alterato', 'firmato-pades.pdf': 'alterato', 'autentica-originale.pdf': 'pulito', 'autentica-modificata.pdf': 'alterato', 'autentica-firmata.pdf': 'alterato', 'autentica-scansione.pdf': 'alterato' };
  const falsi = [];
  for (const f of fs.readdirSync(FIX).filter(f => /\.pdf$/.test(f) && !/^(rotto|finto|protetto)\.pdf$/.test(f))) {
    const e = await page.evaluate(async d => { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); const R = await file360.Autentica.analizza(u); R.doc.destroy(); return R.esito; }, fs.readFileSync(path.join(FIX, f)).toString('base64'));
    if (attese[f]) ok(e === attese[f], `${f}: ${e} (atteso ${attese[f]})`); else if (e === 'alterato') falsi.push(f);
  }
  ok(!falsi.length, `PDF di prova normali segnalati come alterati: ${falsi.length ? falsi.join(', ') : 'nessuno'}`);
  // scala: 3600 fatture e 8000 movimenti (file creati da test/stress/make_corpus2.py; prima dello stress test di dicembre: 45 s)
  const G = require('path').join(__dirname, '..', 'stress', 'corpus2-grandi');
  if (fs.existsSync(path.join(G, 'fatture-3600.zip'))) {
    const sc = await page.evaluate(async ({ zip, csv }) => { const u8 = Uint8Array.from(atob(zip), c => c.charCodeAt(0)), invs = []; for (const f of await file360.FattureKit.zipRead(u8.buffer)) invs.push(...file360.FattureKit.leggiBytes(f.data, f.name));
      const D = file360.Vendite.prepara(invs), mov = file360.Incassi.leggiCsv(csv).rows, t0 = performance.now(); file360.Incassi.analizza(D, mov); return { ms: performance.now() - t0, f: invs.length, m: mov.length }; },
      { zip: fs.readFileSync(path.join(G, 'fatture-3600.zip')).toString('base64'), csv: fs.readFileSync(path.join(G, 'estratto-8000.csv'), 'utf8') });
    ok(sc.ms < 2000, `abbinamento di ${sc.f} fatture con ${sc.m} movimenti in ${Math.round(sc.ms)} ms (limite 2000)`);
  }
  // CSV della banca difficile (Windows-1252, «;» nella descrizione senza virgolette, data impossibile, importi in più formati)
  const csvH = await page.evaluate(async d => { await file360.carica('testoDaByte'); const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); const R = file360.Incassi.leggiCsv(file360.testoDaByte(u, 'x.csv')); return { v: R.rows.map(r => r.v), scartate: R.scartate, euro: R.rows.some(r => /€/.test(r.desc) || /\ufffd/.test(r.desc)) }; },
    require('fs').readFileSync(require('path').join(__dirname, '..', 'stress', 'corpus2', 'estratto-ostile.csv')).toString('base64'));
  ok(JSON.stringify(csvH.v) === JSON.stringify([150, -20, 1234.56, 99.99, 1234.56, 2000, -45]) && csvH.scartate === 1, `CSV ostile: importi ${csvH.v.join(' ')} (attesi 150 −20 1234,56 99,99 1234,56 2000 −45), ${csvH.scartate} riga con data impossibile scartata`);
  ok(page.errs.length === 0, 'nessun errore nella pagina' + (page.errs.length ? ': ' + page.errs.join(' | ') : ''));
  await b.close(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
