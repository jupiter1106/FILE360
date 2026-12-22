// Dati del contratto: dai contratti di prova (PDF con testo vero: servizi, lavoro, locazione, condizioni generali,
// appalto con tabella, agenzia, riservatezza, preliminare) escono i dati attesi, con la frase giusta; dai contratti
// scritti dal generatore di file360 (nove tipi) escono parti, decorrenza, durata, canone e firma; un testo che non è un
// contratto è riconosciuto come tale.
const { chromium, open, fx } = require('../lib'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const { page } = await open(b, 'desk1440'); let fail = 0;
  const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fail++; };
  await page.evaluate(async () => { await file360.carica.tutti(); await file360.carica('Contratti'); await file360.carica('startDatiContratto'); });
  const leggi = f => page.evaluate(async d => {
    const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); const t = await file360.TextOf.fromFile(new File([u], 'x.pdf', { type: 'application/pdf' }));
    const R = file360.DatiContratto.estrai(file360.TextOf.stripRepeated(t.pages).map(p => ({ p: p.p, testo: p.body })));
    return { tipo: R.tipo.id, voci: R.voci.map(v => [v.l, v.v, v.f ? v.f.t : '']), date: R.date.map(d => [new Date(d.t).toISOString().slice(0, 10), d.cosa]), mancano: R.mancano, contratto: R.contratto };
  }, fs.readFileSync(fx(f)).toString('base64'));
  // [etichetta, valore atteso (espressione regolare), parola attesa nella frase da cui viene il dato]
  const ATTESE = {
    'contratto-servizi.pdf': { tipo: 'servizi', date: ['2027-01-01', '2028-10-02', '2028-12-31'], voci: [
      ['Fornitore', /^Alfa Sistemi S\.r\.l\.$/], ['Fornitore · codice fiscale e partita IVA', /^01234567897$/], ['Fornitore · rappresentato da', /Carlo Bianchi \(legale rappresentante\)/],
      ['Fornitore · PEC', /alfasistemi@pec\.it/], ['Fornitore · REA', /TO-123456/], ['Cliente', /^Beta Logistica S\.p\.A\.$/], ['Cliente · partita IVA', /^09876543217$/],
      ['Cliente · sede', /Novara, via Roma n\. 45/], ['Cliente · rappresentato da', /Paola Verdi \(amministratore delegato\)/], ['Numero', /2026\/045/], ['CIG', /Z1A2B3C4D5/],
      ['Decorrenza', /1 gennaio 2027/, 'dal 1° gennaio'], ['Durata', /^2 anni$/], ['Scadenza', /31 dicembre 2028/], ['Rinnovo', /^Tacito, di anno in anno$/, 'tacitamente'],
      ['Disdetta', /90 giorni prima della scadenza, con PEC/], ['Recesso', /^Cliente .*60 giorni di preavviso \(PEC\)/, 'potrà recedere'],
      ['Canone', /24\.000,00\s€ all'anno oltre IVA/], ['Rata', /6\.000,00\s€ a trimestre/], ['Tariffa', /65,00\s€ all'ora oltre IVA/],
      ['Modalità di pagamento', /^Bonifico$/], ['Termini di pagamento', /entro 30 giorni data fattura fine mese/], ['IBAN', /^IT60 X054 2811 1010 0000 0123 456$/],
      ['Codice destinatario (fatture)', /M5UXCR1/], ['Interessi di ritardo', /231\/2002/], ['Aggiornamento del prezzo', /ISTAT al 100% \(indice FOI\)/],
      ['Penale', /150,00\s€ per ogni ora di ritardo \(massimo 10%\)/, 'Per ogni ora'], ['Garanzia', /12 mesi/], ['Limite di responsabilità', /corrispettivo annuo/],
      ['Assicurazione', /massimale 1\.000\.000,00\s€/], ['Riservatezza', /3 anni dopo la fine/], ['Divieto di assumere il personale', /12 mesi/],
      ['Cessione del contratto', /consenso scritto/], ['Subappalto', /Vietata/], ['Dati personali', /responsabile del trattamento \(il Fornitore\)/],
      ['Clausola risolutiva espressa', /artt\. 9 e 11$/], ['Forza maggiore', /Prevista/], ['Foro competente', /^Torino \(esclusivo\)$/], ['Legge applicabile', /Legge italiana/],
      ['Prima del giudice', /mediazione/], ['Data e luogo di firma', /^Torino, 15 dicembre 2026$/], ['Spazi per la firma', /Fornitore, Cliente/],
      ['Clausole approvate con doppia firma', /3 \(Recesso\), 7 \(Penali\)/], ['Registrazione', /Solo in caso d’uso, spese di chi la chiede/], ['Imposta di bollo', /Cliente/],
      ['Allegato A', /Elenco delle apparecchiature/], ['Allegato B', /Livelli di servizio/] ], mancano: [] },
    'contratto-lavoro.pdf': { tipo: 'lavoro', date: ['2027-02-01', '2027-04-01'], voci: [
      ['Datore di lavoro', /Gamma Studio S\.r\.l\./], ['Datore di lavoro · rappresentato da', /Luca Neri/], ['Lavoratrice', /^Sara Gialli$/],
      ['Lavoratrice · codice fiscale', /GLLSRA95C52F257Z/], ['Lavoratrice · nascita', /Modena, 12 marzo 1995/], ['Decorrenza', /1 febbraio 2027/], ['Durata', /indeterminato/],
      ['Periodo di prova', /60 giorni di lavoro effettivo/], ['Retribuzione', /1\.950,00\s€ al mese lordi/], ['Mensilità', /^14$/],
      ['Contratto collettivo (CCNL)', /^Commercio Terziario Distribuzione e Servizi$/], ['Livello', /^3°$/], ['Qualifica', /^impiegata$/], ['Mansione', /^addetta alla contabilità$/],
      ['Orario', /Tempo pieno, 40 ore/], ['Sede di lavoro', /Bologna, via Indipendenza n\. 8/], ['Data e luogo di firma', /Bologna, 20 gennaio 2027/] ], mancano: [] },
    'contratto-ricevuto-rischioso.pdf': { tipo: 'locazione', date: ['2025-05-01', '2025-05-15', '2028-04-30'], voci: [
      ['Locatore', /^Mario Esempio$/], ['Conduttore', /^Laura Prova$/], ['Immobile', /Bologna, Via delle Prove 3/], ['Uso consentito', /abitazione del conduttore/],
      ['Durata', /^3 anni$/], ['Scadenza', /30 aprile 2028/], ['Recesso', /^Locatore .*3 mesi di preavviso/], ['Recesso (2)', /^Conduttore: escluso$/],
      ['Canone', /9\.600,00\s€ all'anno/], ['Rata', /800,00\s€ al mese/], ['Deposito cauzionale', /^3\.200,00\s€$/], ['Deposito in mensilità', /4 mensilità, senza interessi/],
      ['Modalità di pagamento', /Contanti/], ['Interessi di ritardo', /12%/], ['Foro competente', /Milano/], ['Data e luogo di firma', /Bologna, 15 aprile 2025/] ] },
    'condizioni-servizio.pdf': { tipo: 'consumo', voci: [['Durata', /24 mesi/], ['Rinnovo', /^Tacito/], ['Canone', /29,90\s€ al mese/], ['Penale', /250,00\s€/],
      ['Modifiche unilaterali', /modificare unilateralmente/], ['Foro competente', /Milano/], ['Prima del giudice', /Arbitrato/]] },
    // prezzo in una tabella: ogni riga con il suo nome, il totale è il corrispettivo
    'contratto-appalto.pdf': { tipo: 'appalto', date: ['2027-03-01', '2027-06-28'], voci: [
      ['Committente', /^Paolo Ferri$/], ['Committente · codice fiscale', /FRRPLA70H05G337H/], ['Appaltatore', /^Edil Rossi S\.r\.l\.$/],
      ['Appaltatore · rappresentato da', /Giorgio Rossi/], ['Immobile', /^Parma, via Garibaldi n\. 20$/], ['Decorrenza', /1 marzo 2027/],
      ['Durata', /^120 giorni dalla consegna del cantiere$/], ['Prezzo · Demolizioni e rimozioni', /^4\.500,00\s€ oltre IVA$/], ['Prezzo · Impianto elettrico', /^7\.800,00\s€/],
      ['Prezzo · Totale lavori', /^28\.000,00\s€ oltre IVA$/, 'Totale'], ['Acconto', /^5\.000,00\s€$/], ['Ritenuta di garanzia', /5%/],
      ['Termini di pagamento', /^Entro 15 giorni dalla presentazione di ciascuno stato di avanzamento lavori; alla firma$/], ['Penale', /^100,00\s€ per ogni giorno di ritardo nell'ultimazione \(massimo 10%\)$/],
      ['Garanzia', /^2 anni dalla consegna$/], ['Foro competente', /^Parma$/] ], mancano: ['Recesso'] },
    // condizioni generali senza preambolo: le parti nelle definizioni, le spese in tabella
    'condizioni-vendita.pdf': { tipo: 'consumo', voci: [
      ['Venditore', /^Delta Shop S\.r\.l\.$/], ['Venditore · partita IVA', /^08901234560$/], ['Venditore · PEC', /deltashop@pec\.it/],
      ['Cliente', /^Il consumatore che acquista/], ['Spese · Standard (3-5 giorni)', /^6,90\s€$/], ['Spese · Ritiro in negozio', /^Gratuito$/],
      ['Prezzo', /indicato sul sito, IVA inclusa/], ['Recesso', /^Cliente: entro 14 giorni dalla consegna dei prodotti, senza motivo$/],
      ['Garanzia', /^24 mesi$/], ['Foro competente', /residenza del Cliente/] ] },
    'contratto-agenzia.pdf': { tipo: 'agenzia', date: ['2027-04-01'], voci: [
      ['Preponente', /^Omega Arredi S\.p\.A\.$/], ['Preponente · rappresentato da', /Anna Conti \(amministratore delegato\)/], ['Agente', /^Marco Sala$/],
      ['Agente · partita IVA', /^05678901231$/], ['Durata', /indeterminato/], ['Provvigione', /^8% sul valore netto degli affari conclusi/],
      ['Termini di pagamento', /trimestralmente/], ['Recesso', /^Ciascuna parte con il preavviso di legge \(art\. 1750 c\.c\.\)/],
      ['Esclusiva', /^Sì, zona: province di Verona e Vicenza$/], ['Non concorrenza', /2 anni/], ['Foro competente', /^Udine \(esclusivo\)$/] ] },
    // «Sigma» non è «Sig. ma»
    'accordo-riservatezza.pdf': { tipo: 'nda', voci: [
      ['Parte divulgante', /^Sigma Ricerca S\.r\.l\.$/], ['Parte ricevente', /^Tau Engineering S\.r\.l\.$/], ['Durata', /^5 anni$/],
      ['Riservatezza', /5 anni/], ['Penale', /^50\.000,00\s€$/], ['Foro competente', /^Pisa$/] ], mancano: [] },
    'preliminare-compravendita.pdf': { tipo: 'preliminare', date: ['2027-09-30'], voci: [
      ['Promittente venditrice', /^Elena Marchi$/], ['Promissario acquirente', /^Davide Greco$/], ['Dati catastali', /foglio 45, particella 210, sub\. 8, categoria A\/2/],
      ['Prezzo', /^250\.000,00\s€$/], ['Caparra confirmatoria', /^25\.000,00\s€$/], ['Atto definitivo (rogito)', /30 settembre 2027/] ], mancano: [] },
  };
  for (const [f, a] of Object.entries(ATTESE)) {
    const r = await leggi(f), E = [];
    if (r.tipo !== a.tipo) E.push(`tipo ${r.tipo}`);
    for (const [l, re, fr] of a.voci) { const v = r.voci.find(x => x[0] === l); if (!v) E.push(`manca «${l}»`); else if (!re.test(v[1])) E.push(`«${l}» = ${v[1]}`); else if (fr && !v[2].includes(fr)) E.push(`«${l}»: frase sbagliata (${v[2].slice(0, 60)})`); }
    if (a.date) { const d = r.date.map(x => x[0]); if (a.date.join() !== d.join()) E.push('date ' + d.join(', ')); }
    if (a.mancano && a.mancano.join() !== r.mancano.join()) E.push('non indicati: ' + r.mancano.join(', '));
    ok(!E.length, `${f}: ${r.voci.length} dati${E.length ? ' — ' + E.join('; ') : ''}`);
  }
  // contratti del generatore: parti, decorrenza, durata, corrispettivo, firma
  const G = await page.evaluate(() => {
    const C = file360.Contratti;
    const base = () => {
      const st = C.nuovo();
      Object.assign(st.A[0], { nome: 'Mario', cognome: 'Rossi', luogoN: 'Roma', provN: 'RM', cf: 'RSSMRA80A01H501U', comune: 'Roma', prov: 'RM', indirizzo: 'via Appia 10', cap: '00179' }); Object.assign(st.A[0], C.daCf(st.A[0].cf));
      Object.assign(st.B[0], { nome: 'Lucia', cognome: 'Bianchi', luogoN: 'Torino', provN: 'TO', cf: 'BNCLCU90E52L219C', comune: 'Torino', prov: 'TO', indirizzo: 'corso Francia 5' }); Object.assign(st.B[0], C.daCf(st.B[0].cf));
      Object.assign(st.imm, { comune: 'Roma', prov: 'RM', indirizzo: 'via Tuscolana 100', descr: 'ingresso, soggiorno, cucina, due camere e bagno', mq: '75' }); Object.assign(st.imm.cat, { foglio: '123', part: '456', sub: '7', categoria: 'A/2', classe: '3', rendita: '850,50' }); st.imm.ape.classe = 'D';
      Object.assign(st.dur, { inizio: '2027-02-01' }); Object.assign(st.can, { mensile: '750', iban: 'IT60X0542811101000000123456', intestatario: 'Mario Rossi' }); st.firma.luogo = 'Roma'; st.firma.data = '2027-01-20';
      return st;
    };
    const TIPI = { libero: st => { st.dur.anni = 4; }, concordato: st => { st.dur.anni = 3; st.can.accordo.comune = 'Roma'; }, transitorio: st => { st.dur.mesi = 10; st.trans.esigenza = 'trasferimento temporaneo per lavoro'; },
      studenti: st => { st.dur.mesi = 12; st.stud.universita = 'Università di Roma'; st.stud.corso = 'laurea in Ingegneria'; }, commerciale: st => { st.dur.anni = 6; st.comm.attivita = 'vendita di libri'; st.imm.cat.categoria = 'C/1'; },
      comodato: st => { st.dur.anni = 2; st.dur.fine = '2029-01-31'; }, box: st => { st.dur.anni = 1; st.imm.cat.categoria = 'C/6'; st.imm.ape.classe = ''; st.box.targa = 'AB123CD'; st.can.mensile = '120'; },
      foresteria: st => { st.dur.anni = 4; st.B[0] = { ...C.persona(), tipo: 'pg', den: 'Alfa Servizi S.r.l.', cf: '01234567897', comune: 'Milano', prov: 'MI', indirizzo: 'via Torino 1', lr: 'Anna Neri' }; },
      fondo: st => { st.dur.anni = 15; st.dep.mesi = 0; st.can.mensile = '3000'; st.can.periodo = 'annuale'; st.imm.indirizzo = 'contrada Valle'; st.fondo.terreni = [{ foglio: '12', part: '34', sup: '1,5', qualita: 'seminativo' }]; } };
    const out = {};
    for (const [tipo, f] of Object.entries(TIPI)) {
      const st = base(); st.tipo = tipo; f(st);
      const d = C.documento(st), T = [d.title, d.sub, ...d.intro, ...d.arts.flatMap((a, i) => [`Art. ${i + 1} – ${a.title}`, ...a.paras]), d.chiusa].filter(Boolean).join('\n');
      const R = file360.DatiContratto.estrai(T), k = x => R.voci.find(v => v.k === x)?.v || '';
      out[tipo] = { tipo: R.tipo.label, parti: R.parti.map(p => p.ruolo + ': ' + p.nome), inizio: k('inizio'), durata: k('durata'), corr: (R.voci.find(v => v.ruolo === 'corrispettivo') || R.voci.find(v => v.k === 'corrispettivo'))?.v || '', firma: k('firma'), cf: R.voci.filter(v => v.k === 'cf').length };
    }
    return out;
  });
  for (const [k, v] of Object.entries(G)) {
    const E = [];
    if (v.parti.length < 2 || !v.parti.some(p => /Mario Rossi/.test(p))) E.push('parti ' + v.parti.join(' / '));
    if (!/1 febbraio 2027/.test(v.inizio)) E.push('inizio ' + v.inizio);
    if (!v.durata) E.push('durata');
    if (!v.corr) E.push('corrispettivo');
    if (!/Roma, 20 gennaio 2027/.test(v.firma)) E.push('firma ' + v.firma);
    ok(!E.length, `contratto «${k}» del generatore (${v.tipo}): ${v.parti.join(' / ')} · ${v.durata} · ${v.corr}${E.length ? ' — ' + E.join('; ') : ''}`);
  }
  // un testo che non è un contratto
  const nc = await page.evaluate(() => file360.DatiContratto.estrai('Era una mattina di novembre e la nebbia copriva i campi fino all’argine del fiume. Marco uscì presto, con la bicicletta del nonno, e pedalò fino al paese senza incontrare nessuno. '.repeat(5)).contratto);
  ok(nc === false, 'un racconto non è riconosciuto come contratto');
  ok(page.errs.length === 0, page.errs.join(' | ') || 'nessun errore nella pagina');
  await b.close(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
