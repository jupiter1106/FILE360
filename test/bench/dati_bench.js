// «Estrai i dati»: tipo, data, chi emette e destinatario (o le due parti di un contratto) su documenti noti (test/fixtures)
// e su documenti inventati che non sono serviti a scrivere le regole (dati/nuovi.json). Un campo incerto deve restare
// vuoto: conta come «vuoto», non come errore. Esce rosso se un valore è sbagliato o se i giusti scendono sotto la soglia.
// Uso: node test/bench/dati_bench.js [noti|nuovi] [-v]
const { chromium, open, fx } = require('../lib'), fs = require('fs'), path = require('path');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const NOTI = {
  'contratto.pdf': ['Contratto', '12/03/2026', '', '*'],
  'contratto-servizi.pdf': ['Contratto', '15/12/2026', 'Alfa Sistemi S.r.l.', 'Beta Logistica S.p.A.'],
  'condizioni-vendita.pdf': ['Contratto', '', 'Delta Shop S.r.l.', ''],
  'contratto-agenzia.pdf': ['Contratto', '15/03/2027', 'Omega Arredi S.p.A.', 'Marco Sala'],
  'contratto-appalto.pdf': ['Contratto', '10/02/2027', 'Paolo Ferri', 'Edil Rossi S.r.l.'],
  'contratto-lavoro.pdf': ['Contratto', '20/01/2027', 'Gamma Studio S.r.l.', 'Sara Gialli'],
  'preliminare-compravendita.pdf': ['Contratto', '12/06/2027', 'Elena Marchi', 'Davide Greco'],
  'accordo-riservatezza.pdf': ['Contratto', '05/05/2027', 'Sigma Ricerca S.r.l.', 'Tau Engineering S.r.l.'],
  'contratto-ricevuto-corretto.pdf': ['Contratto', '15/04/2025', 'Mario Esempio', 'Laura Prova'],
  'visura-camerale.pdf': ['Visura camerale', '', 'ESEMPIO SOLUZIONI S.R.L.', ''],
  'estratto-conto.pdf': ['Estratto conto', '31/03/2026', 'Banca di Prova', ''],
  'f24.pdf': ['Modello F24', '16/04/2026', 'ROSSI MARIO', ''],
  'referto-1.pdf': ['Referto di laboratorio', '10/01/2026', 'LABORATORIO ANALISI DI PROVA', ''],
  'condizioni-servizio.pdf': ['Contratto', '', '', ''],
  'visura-catastale.pdf': ['Visura catastale', '', 'Agenzia delle Entrate', ''],
  'cedolini.pdf': ['Busta paga', '', 'AZIENDA FITTIZIA SPA', 'PAOLO NERI'],
  'autentica-originale.pdf': ['Fattura', '14/03/2025', 'Alfa Forniture S.r.l.', '*'],
  'due-colonne.pdf': ['', '', '', ''],
  'modulo-spazi.pdf': ['', '', '', ''],
  'fatture-multiple.pdf': ['Fattura', '05/03/2026', 'ESEMPIO SRL', '*'],
};
const SOGLIA = { noti: 18, nuovi: 21 }; // «chi emette» giusto, su 20 e su 24
const CAMPI = ['tipo', 'data', 'da', 'a'];
async function pdf(righe) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([595, 842]); let y = 790;
  for (const r of righe) {
    const [size, v] = Array.isArray(r) && typeof r[0] === 'number' ? r : [10.5, r];
    for (const [x, t] of Array.isArray(v) ? v : [[40, v]]) if (t) p.drawText(t, { x, y, size, font: f });
    y -= size * 1.5;
  }
  return Buffer.from(await d.save());
}
(async () => {
  const solo = process.argv.find(a => a === 'noti' || a === 'nuovi'), tutto = process.argv.includes('-v'); let rosso = 0;
  const b = await chromium.launch(), { page } = await open(b, 'desk1280'); await page.evaluate(() => file360.carica('startEstrai')); await page.evaluate(async () => { await file360.PdfJs.prepara(); });
  const N = JSON.parse(fs.readFileSync(path.join(__dirname, 'dati', 'nuovi.json'), 'utf8')).documenti, gruppi = { noti: [], nuovi: [] };
  for (const [k, v] of Object.entries(NOTI)) gruppi.noti.push([k, fs.readFileSync(fx(k)), v]);
  for (const [k, v] of Object.entries(N)) gruppi.nuovi.push([k, await pdf(v.righe), CAMPI.map(c => v.attesi[c])]);
  for (const g of ['noti', 'nuovi']) {
    if (solo && solo !== g) continue; const conta = CAMPI.map(() => ({ giusti: 0, vuoti: 0, sbagliati: 0 })); console.log(`\n${g}: ${gruppi[g].length} documenti`);
    for (const [nome, bytes, attesi] of gruppi[g]) {
      const s = await page.evaluate(async d => { 
        const doc = await file360.pdfDocument({ data: Uint8Array.from(atob(d), c => c.charCodeAt(0)) }).promise, pagine = [];
        for (let p = 1; p <= doc.numPages; p++) { const pg = await doc.getPage(p), tc = await pg.getTextContent(); pagine.push({ p, text: tc.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join(''), items: file360.DocFields.itemsFromPdf(tc, pg.getViewport({ scale: 1 })) }); }
        const s = (await file360.datiDaPagine(pagine)).summary; return [s.tipo, s.data, s.controparte, s.destinatario].map(x => x || ''); }, bytes.toString('base64'));
      const note = []; attesi.forEach((a, i) => {
        if (a === '*') return; const buoni = [].concat(a), v = s[i]; const esito = buoni.some(x => x.toLowerCase() === v.toLowerCase()) ? 'giusti' : v ? 'sbagliati' : 'vuoti'; conta[i][esito]++;
        if (esito === 'sbagliati') rosso++; if (esito !== 'giusti') note.push(`${CAMPI[i]} ${esito === 'vuoti' ? 'vuoto' : '«' + v.slice(0, 60) + '»'} invece di «${buoni[0]}»`);
      });
      if (note.length || tutto) console.log(note.some(x => !x.includes(' vuoto ')) ? '  ✗' : note.length ? '  ·' : '  ✓', nome.padEnd(32), note.join('; '));
    }
    conta.forEach((c, i) => console.log(`  ${CAMPI[i].padEnd(5)} giusti ${c.giusti}, vuoti ${c.vuoti}, sbagliati ${c.sbagliati}`));
    if (conta[2].giusti < SOGLIA[g]) { rosso++; console.log(`  ✗ chi emette: ${conta[2].giusti} giusti, soglia ${SOGLIA[g]}`); }
  }
  await b.close(); console.log(rosso ? `\n${rosso} ERRORI` : '\ntutto giusto'); process.exit(rosso ? 1 : 0);
})();
