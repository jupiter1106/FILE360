// Nomi letti dal documento (src/app/altri-file/dati.js): cliente, chi l'ha emesso, numero, data e importo di fatture e contratti con impaginazioni
// diverse (test/make_nomi.js). Un documento è giusto se cliente, numero, data e importo lo sono e nessuno è in dubbio (in dubbio
// non entra nel nome); un dato sbagliato che non è segnalato come dubbio è
// un errore grave: nel nome del file ci finirebbe senza che nessuno lo sappia.
// Uso: node test/bench/nomi_bench.js [parola del nome]   DIR=cartella con altri PDF e attese.json
const { chromium, open } = require('../lib'), fs = require('fs'), path = require('path');
const DIR = process.env.DIR || path.join(__dirname, 'nomi'), ALMENO = 0.9, CAMPI = ['cliente', 'emesso', 'numero', 'data documento', 'importo'];
const uguale = (a, b) => (typeof b === 'string' ? String(a ?? '').replace(/[’‘]/g, "'").toLowerCase() === b.replace(/[’‘]/g, "'").toLowerCase() : (a ?? null) === (b ?? null));
// i PDF non stanno nel repository: la prima volta si fanno da test/make_nomi.js (mezzo minuto)
if (!process.env.DIR) require('child_process').execFileSync('node', [path.join(__dirname, '..', 'make_nomi.js')], { stdio: ['ignore', 'ignore', 'inherit'] });
(async () => {
  const b = await chromium.launch(), { page: p } = await open(b, 'desk1440'), A = JSON.parse(fs.readFileSync(path.join(DIR, 'attese.json')));
  let giusti = 0, zitti = 0, n = 0;
  for (const [nome, a] of Object.entries(A)) {
    if (process.argv[2] && !nome.includes(process.argv[2])) continue;
    n++;
    // in un'altra cartella può esserci la foto del documento: prima diventa un PDF, come nella cartella tenuta d'occhio
    const foto = fs.existsSync(path.join(DIR, nome + '.jpg'));
    if (!foto && !fs.existsSync(path.join(DIR, nome + '.pdf'))) { n--; continue; }
    const r = await p.evaluate(async ([d, foto]) => {
      const { datiDelDocumento, motoriOcr, pdfDaFoto } = await file360.carica('datiDelDocumento', 'motoriOcr', 'pdfDaFoto'), m = motoriOcr(), t = performance.now();
      let u = Uint8Array.from(atob(d), c => c.charCodeAt(0));
      try {
        if (foto) u = new Uint8Array(await (await pdfDaFoto(new File([u], 'IMG.jpg'), m)).arrayBuffer());
        return { ...(await datiDelDocumento(u, m)), ms: performance.now() - t };
      } finally { m.chiudi(); }
    }, [fs.readFileSync(path.join(DIR, nome + (foto ? '.jpg' : '.pdf'))).toString('base64'), foto]);
    const attesi = { ...a, 'data documento': a.data }, male = [];
    if (r.famiglia !== (a.famiglia || (a.tipo === 'notacredito' ? 'fattura' : a.tipo))) { male.push(`tipo: ${r.tipo}`); if (r.famiglia) zitti++; }
    for (const k of CAMPI) {
      // in una scansione l'OCR può perdere la sigla: «Tecno Ufficio» per «Tecno Ufficio S.r.l.» è ancora lui
      if (r.ocr && k === 'emesso' && uguale(r.valori[k], String(attesi[k]).replace(/\s+S\.\w\.\w\.$/, ''))) continue;
      // ciò che nel documento non c'è: va bene anche un valore segnalato come dubbio, perché nel nome non entra
      if (!(k in attesi) || (uguale(r.valori[k], attesi[k]) && (k === 'emesso' || attesi[k] === null || !r.dubbi.includes(k))) || (attesi[k] === null && r.dubbi.includes(k))) continue;
      const detto = r.valori[k] == null || r.dubbi.includes(k);
      // chi ha emesso il documento non è fra i dati promessi: conta solo se è sbagliato senza avviso
      if (k === 'emesso' && detto) continue;
      if (!detto) zitti++;
      male.push(`${k}: ${r.valori[k]} invece di ${attesi[k]}${detto ? ' (segnalato)' : ' ZITTO'}`);
    }
    if (!male.length) giusti++;
    console.log(`${male.length ? '  ✗' : '  ✓'} ${nome} ${Math.round(r.ms)} ms${r.ocr ? ' OCR' : ''}${r.dubbi.length ? ` dubbi: ${r.dubbi}` : ''}${male.map(x => '\n      ' + x).join('')}`);
  }
  await b.close();
  const bene = giusti >= Math.ceil(n * ALMENO) && !zitti;
  console.log(`${giusti} su ${n} giusti, ${zitti} sbagliati senza avviso: ${bene ? 'bene' : 'NON BASTA'}`);
  process.exit(bene ? 0 : 1);
})();
