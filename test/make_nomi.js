// Fatture, contratti e altre carte inventate, con impaginazioni diverse fra loro, per la prova dei nomi letti dal documento
// (test/bench/nomi_bench.js). Aziende, persone e codici sono di fantasia. Uso: node test/make_nomi.js   → test/bench/nomi/*.pdf, attese.json
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'bench', 'nomi');
const pagina = (stile, corpo) => `<!doctype html><meta charset="utf-8"><style>body{font:11pt Helvetica,Arial,sans-serif;margin:0;color:#222}table{border-collapse:collapse;width:100%}p{margin:0 0 8px}${stile}</style>${corpo}`;
const righe = l => l.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
const D = [];
const doc = (nome, attese, html, opz = {}) => D.push({ nome, attese, html, ...opz });

/* ---------- fatture ---------- */
doc('fattura-studio', { tipo: 'fattura', emesso: 'Studio Tecnico Marini', cliente: 'Edil Nord S.r.l.', numero: '12/2026', data: '2026-03-04', importo: 1522.56 }, pagina('h1{font-size:22pt;margin:0}td{padding:5px;border-bottom:1px solid #ccc}', `
  <h1>Studio Tecnico Marini</h1><p>Geom. Aldo Marini<br>Via Cavour 18, 40121 Bologna<br>P. IVA 03456789012</p>
  <div style="margin:30px 0 20px 55%"><p>Spett.le<br><b>Edil Nord S.r.l.</b><br>Via dell’Industria 4<br>35010 Padova<br>P. IVA 04567890123</p></div>
  <p><b>Fattura n. 12/2026 del 04/03/2026</b></p>
  <table>${righe([['Rilievo topografico del lotto', '800,00 €'], ['Pratica catastale', '400,00 €'], ['Contributo cassa 4%', '48,00 €'], ['Imponibile', '1.248,00 €'], ['IVA 22%', '274,56 €'], ['<b>Totale fattura</b>', '<b>1.522,56 €</b>']])}</table>
  <p style="margin-top:30px">Pagamento entro il 03/04/2026 con bonifico.</p>`));
doc('fattura-tabella', { tipo: 'fattura', emesso: 'Ferramenta Lombarda S.p.A.', cliente: 'Officina Riva di Riva Paolo', numero: 'FV-004512', data: '2026-09-15', importo: 366 }, pagina('td,th{border:1px solid #888;padding:6px;font-size:9.5pt;text-align:left}', `
  <table style="margin-bottom:16px"><tr><td style="width:50%;border:0"><b style="font-size:15pt">Ferramenta Lombarda S.p.A.</b><br>Corso Milano 200 - 20900 Monza<br>Tel. 039 5550101</td><td><small>CLIENTE</small><br><b>Officina Riva di Riva Paolo</b><br>Via Lecco 7<br>23900 Lecco</td></tr></table>
  <table style="margin-bottom:16px"><tr><th>Tipo documento</th><th>Numero</th><th>Data</th><th>Cod. cliente</th><th>Pagamento</th></tr><tr><td>FATTURA</td><td>FV-004512</td><td>15/09/2026</td><td>C00871</td><td>RIBA 30 gg</td></tr></table>
  <table><tr><th>Descrizione</th><th>Q.tà</th><th>Prezzo</th><th>Importo</th></tr>${righe([['Viti M8 zincate, scatola', '20', '7,50', '150,00'], ['Punte per trapano', '10', '15,00', '150,00']])}</table>
  <table style="margin-top:60px;width:50%;margin-left:50%">${righe([['Totale imponibile', '300,00'], ['Totale IVA', '66,00'], ['TOTALE DOCUMENTO', '366,00']])}</table>`));
doc('fattura-elettronica', { tipo: 'fattura', emesso: 'Verde Pulito Soc. Coop.', cliente: 'Condominio Aurora', numero: '2026/318', data: '2026-06-30', importo: 976 }, pagina('td,th{border:1px solid #aaa;padding:4px;font-size:8.5pt;text-align:left}', `
  <table><tr><td style="width:50%;vertical-align:top"><b>Cedente/prestatore (fornitore)</b><br>Identificativo fiscale ai fini IVA: IT05566778899<br>Denominazione: Verde Pulito Soc. Coop.<br>Regime fiscale: RF01 Ordinario<br>Indirizzo: Via Po 9<br>Comune: Torino Provincia: TO</td>
  <td style="vertical-align:top"><b>Cessionario/committente (cliente)</b><br>Codice fiscale: 97654321098<br>Denominazione: Condominio Aurora<br>Indirizzo: Corso Francia 101<br>Comune: Torino Provincia: TO</td></tr></table><br>
  <table><tr><th>Tipologia documento</th><th>Art. 73</th><th>Numero documento</th><th>Data documento</th><th>Codice destinatario</th></tr><tr><td>TD01 fattura</td><td></td><td>2026/318</td><td>30-06-2026</td><td>0000000</td></tr></table><br>
  <table><tr><th>Descrizione</th><th>Quantità</th><th>Prezzo unitario</th><th>%IVA</th><th>Prezzo totale</th></tr><tr><td>Pulizia scale, giugno</td><td>1,00</td><td>800,00</td><td>22,00</td><td>800,00</td></tr></table><br>
  <p><b>RIEPILOGHI IVA E TOTALI</b></p><table><tr><th>Esigibilità IVA</th><th>%IVA</th><th>Totale imponibile</th><th>Totale imposta</th></tr><tr><td>S (scissione dei pagamenti)</td><td>22,00</td><td>800,00</td><td>176,00</td></tr></table><br>
  <table><tr><th>Importo bollo</th><th>Sconto/Maggiorazione</th><th>Arr.</th><th>Totale documento</th></tr><tr><td></td><td></td><td></td><td>976,00</td></tr></table><br>
  <table><tr><th>Modalità pagamento</th><th>IBAN</th><th>Data scadenza</th><th>Importo</th></tr><tr><td>MP05 Bonifico</td><td>IT60X0542811101000000123456</td><td>31-07-2026</td><td>800,00</td></tr></table>`));
doc('fattura-forfettario', { tipo: 'fattura', emesso: 'Giulia Serra', cliente: 'Teatro Minimo APS', numero: '7', data: '2026-11-02', importo: 652 }, pagina('body{font-family:Georgia,serif}', `
  <div style="display:flex;justify-content:space-between"><div><b style="font-size:20pt">Giulia Serra</b><br>Illustratrice<br>Via dei Mille 3, 09127 Cagliari<br>C.F. SRRGLI90A41B354X</div><div style="text-align:right;font-size:24pt;color:#a33">FATTURA</div></div>
  <div style="display:flex;justify-content:space-between;margin:40px 0"><div><small>Destinatario</small><br>Teatro Minimo APS<br>Piazza Yenne 2<br>09124 Cagliari</div><div>Numero: 7<br>Data: 2 novembre 2026</div></div>
  <table>${righe([['Illustrazioni per la locandina «Notte d’inverno»', '650,00 €'], ['Marca da bollo', '2,00 €'], ['<b>Totale</b>', '<b>652,00 €</b>']])}</table>
  <p style="margin-top:40px;font-size:9pt">Operazione senza applicazione dell’IVA ai sensi dell’art. 1, commi 54-89, legge n. 190/2014, regime forfettario.</p>`));
doc('fattura-avvocato', { tipo: 'fattura', emesso: 'Lorenzo Greco', cliente: 'Maria Fontana', numero: '33/A', data: '2026-05-21', importo: 1268.8 }, pagina('', `
  <p style="text-align:center;font-size:16pt"><b>Avv. Lorenzo Greco</b></p><p style="text-align:center">Via Toledo 256 - 80134 Napoli - P.IVA 06677889900</p><hr>
  <p style="margin-top:30px">Gent.ma Sig.ra<br>Maria Fontana<br>Via Chiaia 40<br>80121 Napoli</p><p>Napoli, 21 maggio 2026</p><p><b>FATTURA N. 33/A</b></p>
  <p>Per l’attività di assistenza stragiudiziale relativa alla pratica n. 1187/2025.</p>
  <table>${righe([['Onorari', '€ 1.000,00'], ['C.P.A. 4%', '€ 40,00'], ['Imponibile IVA', '€ 1.040,00'], ['IVA 22%', '€ 228,80'], ['Totale', '€ 1.268,80'], ['Ritenuta d’acconto 20%', '- € 200,00'], ['Netto a pagare', '€ 1.068,80']])}</table>`));
doc('bolletta-luce', { tipo: 'fattura', emesso: 'Lumen Energia S.p.A.', cliente: 'Paolo Ricci', numero: '4426118877', data: '2026-02-10', importo: 87.45 }, pagina('small{color:#666}', `
  <div style="background:#eef;padding:14px;display:flex;justify-content:space-between"><b style="font-size:18pt">Lumen Energia S.p.A.</b><span>Bolletta dell’energia elettrica</span></div>
  <div style="display:flex;gap:40px;margin:24px 0"><div style="flex:1"><small>Fattura n.</small><br>4426118877<br><small>del</small> 10/02/2026<br><small>Periodo</small><br>01/12/2025 - 31/01/2026</div><div style="flex:1"><small>Intestatario</small><br>Paolo Ricci<br>Via Appia 55<br>00179 Roma</div></div>
  <p style="font-size:16pt">Totale da pagare: <b>87,45 €</b></p><p>Scadenza: 02/03/2026</p>
  <table>${righe([['Spesa per la materia energia', '52,10 €'], ['Trasporto e gestione del contatore', '18,35 €'], ['Oneri di sistema', '9,05 €'], ['IVA 10%', '7,95 €'], ['Totale bolletta', '87,45 €']])}</table><p>Codice POD IT001E12345678 - Codice cliente 800123456</p>`));
doc('nota-di-credito', { tipo: 'notacredito', emesso: 'Ferramenta Lombarda S.p.A.', cliente: 'Officina Riva di Riva Paolo', numero: 'NC-88', data: '2026-10-01', importo: 61 }, pagina('td{padding:4px}', `
  <p><b style="font-size:15pt">Ferramenta Lombarda S.p.A.</b><br>Corso Milano 200 - 20900 Monza</p><p style="margin-left:55%">Spett.le<br>Officina Riva di Riva Paolo<br>Via Lecco 7<br>23900 Lecco</p>
  <p><b>NOTA DI CREDITO n. NC-88 del 01/10/2026</b></p><p>Storno parziale della fattura n. FV-004512 del 15/09/2026 per merce resa.</p>
  <table>${righe([['Imponibile', '50,00'], ['IVA 22%', '11,00'], ['Totale nota di credito', '61,00']])}</table>`));
doc('fattura-senza-numero', { tipo: 'fattura', emesso: 'Tipografia Bassi S.n.c.', cliente: 'Libreria Zenit', numero: null, data: '2026-04-18', importo: 244 }, pagina('td{padding:4px}', `
  <p><b style="font-size:16pt">Tipografia Bassi S.n.c.</b><br>Via Emilia 300, 41121 Modena</p><p>Cliente: Libreria Zenit, Modena</p><p><b>FATTURA</b></p><p>Data fattura: 18/04/2026</p><p>Rif. vostro ordine 5531 del 02/04/2026</p>
  <table>${righe([['Stampa 500 segnalibri', '200,00'], ['Imponibile', '200,00'], ['IVA 22%', '44,00'], ['Totale', '244,00']])}</table>`));

/* ---------- contratti ---------- */
const art = (n, t, x) => `<p><b>Art. ${n} - ${t}</b><br>${x}</p>`;
doc('contratto-pulizie', { tipo: 'contratto', emesso: 'Verde Pulito Soc. Coop.', cliente: 'Farmacia Bellini S.a.s.', numero: '21/2026', data: '2026-01-12', importo: 9600 }, pagina('body{font-family:Georgia,serif;font-size:10.5pt}', `
  <h2 style="text-align:center">CONTRATTO DI SERVIZI DI PULIZIA n. 21/2026</h2><p>Tra</p><p><b>Farmacia Bellini S.a.s.</b>, con sede in Torino, via Garibaldi 12, P. IVA 01122334455, in persona del legale rappresentante Anna Bellini, di seguito “Committente”</p><p>e</p>
  <p><b>Verde Pulito Soc. Coop.</b>, con sede in Torino, via Po 9, P. IVA 05566778899, di seguito “Fornitore”</p><p>si conviene e si stipula quanto segue.</p>
  ${art(1, 'Oggetto', 'Il Fornitore esegue la pulizia quotidiana dei locali della farmacia.')}${art(2, 'Durata', 'Il contratto dura dodici mesi, dal 1 febbraio 2026 al 31 gennaio 2027.')}${art(3, 'Corrispettivo', 'Il corrispettivo annuo è di € 9.600,00 oltre IVA, pagabile in rate mensili di € 800,00.')}${art(4, 'Recesso', 'Ciascuna parte può recedere con preavviso di 60 giorni.')}<p>Torino, 12 gennaio 2026</p><p>Il Committente ____________ Il Fornitore ____________</p>`));
doc('contratto-locazione', { tipo: 'contratto', emesso: 'Franco Testa', cliente: 'Irene Costa', numero: null, data: '2026-08-28', importo: 7800 }, pagina('body{font-family:Georgia,serif;font-size:10.5pt}', `
  <h2 style="text-align:center">CONTRATTO DI LOCAZIONE AD USO ABITATIVO</h2><p>Il signor Franco Testa, nato a Parma il 3 maggio 1961, codice fiscale TSTFNC61E03G337A, di seguito denominato locatore, concede in locazione alla signora Irene Costa, nata a Reggio Emilia il 9 luglio 1994, codice fiscale CSTRNI94L49H223K, di seguito denominata conduttrice, che accetta, l’appartamento in Parma, strada Farini 20, piano secondo.</p>
  ${art(1, 'Durata', 'Il contratto è stipulato per la durata di anni quattro, dal 1 settembre 2026 al 31 agosto 2030.')}${art(2, 'Canone', 'Il canone annuo è convenuto in euro 7.800,00, da pagare in rate mensili anticipate di euro 650,00 entro il giorno 5.')}${art(3, 'Deposito', 'La conduttrice versa un deposito cauzionale di euro 1.300,00.')}<p>Letto, approvato e sottoscritto.</p><p>Parma, 28 agosto 2026</p>`));
doc('contratto-consulenza', { tipo: 'contratto', emesso: 'Elena Vitali', cliente: 'Nuova Meccanica S.r.l.', numero: null, data: '2026-09-07', importo: 15000 }, pagina('', `
  <h2>Contratto di consulenza</h2><p>La società Nuova Meccanica S.r.l., con sede legale in Brescia, via Triumplina 88, partita IVA 02233445566, rappresentata dall’amministratore Carlo Zani (di seguito “Cliente”) e la dott.ssa Elena Vitali, con studio in Milano, via Torino 5, partita IVA 07788990011 (di seguito “Consulente”), convengono quanto segue.</p>
  <p>1. Incarico. Il Cliente affida al Consulente l’incarico di consulenza sull’organizzazione della produzione.</p><p>2. Durata. L’incarico decorre dal 15/09/2026 e termina il 15/03/2027.</p><p>3. Compenso. Il compenso complessivo è pari a 15.000,00 euro oltre IVA e cassa.</p><p>4. Riservatezza. Il Consulente mantiene riservate le informazioni ricevute.</p><p>Brescia, 7 settembre 2026</p>`));
doc('contratto-fornitura', { tipo: 'contratto', emesso: 'Cantina Poggio Alto S.r.l.', cliente: 'Ristoranti Uniti S.p.A.', numero: '2026-0077', data: '2026-02-02', importo: 48000 }, pagina('td{padding:5px;border:1px solid #999}', `
  <p style="text-align:right">Contratto n. 2026-0077</p><h2>CONTRATTO DI FORNITURA</h2><table>${righe([['Fornitore', 'Cantina Poggio Alto S.r.l., Montalcino (SI), P. IVA 00998877665'], ['Acquirente', 'Ristoranti Uniti S.p.A., Firenze, P. IVA 08877665544'], ['Data del contratto', '2 febbraio 2026']])}</table>
  <p style="margin-top:16px">Il Fornitore si obbliga a consegnare all’Acquirente, ogni mese, vino rosso DOC in bottiglie da 0,75 l, alle condizioni che seguono.</p>${art(1, 'Prezzo', 'Il prezzo complessivo della fornitura è di € 48.000,00 oltre IVA.')}${art(2, 'Consegna', 'La merce è consegnata entro il giorno 10 di ogni mese.')}${art(3, 'Durata', 'Dal 1 marzo 2026 al 28 febbraio 2027.')}`));

module.exports = { D, pagina, righe, doc, art };
if (require.main === module) (async () => {
  require('./make_nomi_2.js');
  require('./make_nomi_3.js');
  require('./make_nomi_4.js');
  require('./make_nomi_5.js');
  require('./make_nomi_6.js');
  require('./make_nomi_7.js');
  require('./make_nomi_8.js');
  fs.mkdirSync(DIR, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: 2 });
  for (const d of D) {
    const file = path.join(DIR, d.nome + '.pdf'), carta = { format: 'A4', margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' }, printBackground: true };
    if (fs.existsSync(file) && !process.argv.includes('--tutti')) continue; // rifarli tutti cambierebbe ogni PDF senza motivo
    await p.setContent(d.html);
    if (!d.scansione) { await p.pdf({ path: file, ...carta }); continue; }
    // la pagina come la vede uno scanner: un'immagine a 200 dpi, un po' storta e sporca
    await p.setViewportSize({ width: 794, height: 1123 });
    await p.addStyleTag({ content: 'body{padding:68px;background:#fbfaf6;transform:rotate(.6deg)}' });
    const foto = (await p.screenshot({ type: 'jpeg', quality: 60, scale: 'device' })).toString('base64');
    await p.setContent(`<style>@page{margin:0}body{margin:0}</style><img style="width:210mm;height:296mm" src="data:image/jpeg;base64,${foto}">`);
    await p.pdf({ path: file, format: 'A4', printBackground: true });
  }
  await b.close();
  fs.writeFileSync(path.join(DIR, 'attese.json'), JSON.stringify(Object.fromEntries(D.map(d => [d.nome, d.attese])), null, 1) + '\n');
  console.log(D.length, 'documenti');
})();
