// Analisi di un contratto ricevuto: le clausole illegittime dei contratti di prova sono tutte trovate; i contratti scritti
// dal generatore di file360 (nove tipi, conformi alla legge) e quello corretto di prova non hanno clausole «da cambiare».
const { chromium, open, fx } = require('../lib'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const { page } = await open(b, 'desk1440'); let fail = 0;
  const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fail++; };
  await page.evaluate(async () => { await file360.carica.tutti(); await file360.carica('Contratti'); await file360.carica('startLeggiContratto'); });
  const ATTESE = {
    'contratto-ricevuto-rischioso.pdf': { tipo: 'libero', devono: ['deposito', 'durata', 'recessoEscluso', 'recessoLocatore', 'foro', 'registro', 'straordinaria', 'condominio', 'contanti', 'cedolareIstat', 'interessi', 'penale', 'risolutiva', 'ape', 'responsabilita', 'ospiti'], forti: 5 },
    'contratto-ricevuto-corretto.pdf': { tipo: 'libero', devono: [], forti: 0, medi: 0 },
    'condizioni-servizio.pdf': { tipo: 'consumo', devono: ['art1341', 'foro', 'modifiche', 'recessoUnilaterale', 'rinnovo', 'arbitrato', 'responsabilita', 'penale', 'decadenza'], forti: 1 },
  };
  for (const [f, a] of Object.entries(ATTESE)) {
    const r = await page.evaluate(async d => { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); const t = await file360.TextOf.fromFile(new File([u], 'x.pdf', { type: 'application/pdf' }));
      const R = file360.Clausole.analizza(file360.TextOf.stripRepeated(t.pages).map(p => p.body).join('\n\n')); return { tipo: R.tipo.id, ids: R.risultati.map(x => x.id), forti: R.risultati.filter(x => x.sev === 'forte').length, medi: R.risultati.filter(x => x.sev === 'medio').length, dep: R.dati.depMesi, mese: R.dati.canoneMese, fine: R.dati.fine }; }, fs.readFileSync(fx(f)).toString('base64'));
    const manca = a.devono.filter(x => !r.ids.includes(x));
    ok(r.tipo === a.tipo && !manca.length && r.forti === a.forti && (a.medi == null || r.medi === a.medi), `${f}: ${r.tipo}, ${r.forti} da cambiare, ${r.medi} da guardare${manca.length ? ' — mancano ' + manca.join(', ') : ''}`);
  }
  // contratti del generatore: nessuna clausola da cambiare
  const G = await page.evaluate(async () => {
    const C = file360.Contratti;
        const base = () => {
          const st = C.nuovo();
          Object.assign(st.A[0], { nome: 'Mario', cognome: 'Rossi', luogoN: 'Roma', provN: 'RM', cf: 'RSSMRA80A01H501U', comune: 'Roma', prov: 'RM', indirizzo: 'via Appia 10', cap: '00179', email: 'mario@example.com' });
          Object.assign(st.A[0], C.daCf(st.A[0].cf));
          Object.assign(st.B[0], { nome: 'Lucia', cognome: 'Bianchi', luogoN: 'Torino', provN: 'TO', cf: 'BNCLCU90E52L219C', comune: 'Torino', prov: 'TO', indirizzo: 'corso Francia 5' }); Object.assign(st.B[0], C.daCf(st.B[0].cf));
          Object.assign(st.imm, { comune: 'Roma', prov: 'RM', indirizzo: 'via Tuscolana 100', piano: '2', interno: '5', descr: 'ingresso, soggiorno, cucina, due camere e bagno', mq: '75' });
          Object.assign(st.imm.cat, { foglio: '123', part: '456', sub: '7', categoria: 'A/2', classe: '3', rendita: '850,50' }); st.imm.ape.classe = 'D';
          Object.assign(st.dur, { inizio: '2027-02-01' }); Object.assign(st.can, { mensile: '750', iban: 'IT60X0542811101000000123456', intestatario: 'Mario Rossi' });
          st.spese.acconto = '60'; st.firma.luogo = 'Roma'; st.firma.data = '2027-01-20';
          return st;
        };
        const TIPI = {
          libero: st => { st.dur.anni = 4; st.cl.recesso.on = true; st.gar.on = true; Object.assign(st.gar.p, { nome: 'Giuseppe', cognome: 'Verdi', cf: 'VRDGPP85M10F205V', luogoN: 'Milano', comune: 'Milano', indirizzo: 'via Dante 1' }); Object.assign(st.gar.p, C.daCf(st.gar.p.cf)); st.gar.max = '9000'; st.imm.arredo = 'si'; st.imm.inventario = 'Cucina con elettrodomestici\nDivano tre posti'; st.cl.verbale.on = true; st.cl.verbale.chiavi = '3'; },
          concordato: st => { st.dur.anni = 3; st.can.accordo.comune = 'Roma'; st.can.accordo.zona = 'D3'; st.can.cedolare = true; st.can.alta = true; },
          transitorio: st => { st.dur.mesi = 10; st.trans.esigenza = 'trasferimento temporaneo per lavoro'; st.trans.doc = 'lettera del datore di lavoro'; },
          studenti: st => { st.dur.mesi = 12; st.stud.universita = 'Università di Roma'; st.stud.corso = 'laurea in Ingegneria'; st.can.accordo.comune = 'Roma'; st.B.push({ ...C.persona(), nome: 'Paola', cognome: 'Neri', luogoN: 'Roma', cf: 'NREPLA01C41H501S', comune: 'Napoli', indirizzo: 'via Toledo 3', ...C.daCf('NREPLA01C41H501S') }); },
          commerciale: st => { st.dur.anni = 6; st.comm.attivita = 'vendita al dettaglio di libri'; st.can.iva = true; st.cl.recesso.on = true; st.cl.recesso.mesi = 6; st.imm.ape.classe = 'E'; st.imm.cat.categoria = 'C/1'; },
          comodato: st => { st.dur.termine = false; st.comod.parente = true; },
          box: st => { st.dur.anni = 1; Object.assign(st.imm, { descr: 'box auto al piano interrato con porta basculante', mq: '15' }); st.imm.cat.categoria = 'C/6'; st.imm.ape.classe = ''; st.box.targa = 'AB123CD'; st.box.disdetta = 60; st.can.mensile = '120'; st.can.iva = true; st.cl.noPrel.on = true; },
          foresteria: st => { st.dur.anni = 4; st.B[0] = { ...C.persona(), tipo: 'pg', den: 'Alfa Servizi S.r.l.', cf: '01234567897', comune: 'Milano', prov: 'MI', indirizzo: 'via Torino 1', lr: 'Anna Neri' }; st.can.istat = 100; st.cl.bombole.on = true; st.cl.clima.on = true; st.cl.esonero.on = true; },
          fondo: st => { st.dur.anni = 15; st.dep.mesi = 0; st.can.mensile = '3000'; st.can.periodo = 'annuale'; st.imm.indirizzo = 'contrada Valle'; st.fondo.terreni = [{ foglio: '12', part: '34', sup: '1,5', qualita: 'seminativo', rd: '10,50', ra: '5,20' }, { foglio: '12', part: '35', sup: '0,75', qualita: 'uliveto' }]; st.fondo.coltura = 'seminativo e uliveto'; },
        };
    const out = {};
    for (const [tipo, f] of Object.entries(TIPI)) {
      const st = base(); st.tipo = tipo; f(st);
      const d = C.documento(st), T = [d.title, d.sub, ...d.intro, ...d.arts.flatMap((a, i) => [`Art. ${i + 1} – ${a.title}`, ...a.paras]), d.chiusa].filter(Boolean).join('\n');
      const R = file360.Clausole.analizza(T); out[tipo] = { tipo: R.tipo.id, forti: R.risultati.filter(x => x.sev === 'forte').map(x => x.titolo), medi: R.risultati.filter(x => x.sev === 'medio').map(x => x.titolo) };
    }
    return out;
  });
  for (const [k, v] of Object.entries(G)) ok(!v.forti.length && !v.medi.length, `contratto «${k}» del generatore (letto come ${v.tipo}): ${v.forti.length} da cambiare, ${v.medi.length} da guardare${[...v.forti, ...v.medi].length ? ' — ' + [...v.forti, ...v.medi].join('; ') : ''}`);
  // testi che non sono contratti: l'esito non deve dire «nessuna clausola a rischio» come se il contratto fosse a posto
  const NC = await page.evaluate(() => {
    const T = {
      'relazione': 'Relazione sulle attività dell’anno. Nel corso dell’anno il gruppo di lavoro si è riunito dodici volte. Le riunioni hanno avuto una durata media di due ore e hanno riguardato la manutenzione del parco, la raccolta dei rifiuti e le iniziative per i ragazzi del quartiere. Il bilancio si chiude con un piccolo avanzo che sarà destinato alle attività del prossimo anno. '.repeat(4),
      'fattura': 'Fattura n. 12/2026 del 3 marzo 2026. Cedente: Alfa S.r.l., via Roma 1, Milano. Cessionario: Beta S.p.A. Descrizione: consulenza informatica, 10 ore a 80,00 euro. Imponibile 800,00 euro, IVA 22% 176,00 euro, totale documento 976,00 euro. Pagamento con bonifico entro 30 giorni dalla data della fattura sul conto IT60X0542811101000000123456. '.repeat(3),
      'racconto': 'Era una mattina di novembre e la nebbia copriva i campi fino all’argine del fiume. Marco uscì presto, con la bicicletta del nonno, e pedalò fino al paese senza incontrare nessuno. Al bar la radio parlava della partita della sera prima; lui ordinò un caffè e restò a guardare la piazza vuota, pensando alla lettera che non aveva ancora spedito. '.repeat(4),
    };
    const C = {
      'prestazione d’opera': 'CONTRATTO DI PRESTAZIONE D’OPERA PROFESSIONALE. Tra il sig. Mario Rossi, di seguito committente, e la dott.ssa Anna Bianchi, di seguito professionista, premesso che il committente intende affidare un incarico, si conviene e si stipula quanto segue. Art. 1 – Oggetto. La professionista si obbliga a redigere il progetto. Art. 2 – Compenso. Il corrispettivo è di 5.000 euro. Art. 3 – Durata. L’incarico ha durata di sei mesi. Art. 4 – Recesso. Le parti possono recedere con preavviso di trenta giorni. Letto, confermato e sottoscritto.',
      'cessione di quote': 'Atto di cessione di quote. Le parti: il venditore Luca Verdi e l’acquirente Sara Neri. Art. 1. Il venditore cede all’acquirente la quota pari al 30% del capitale sociale. Art. 2. Il prezzo pattuito è di 20.000 euro, pagato alla sottoscrizione. Art. 3. Per ogni controversia è competente il foro di Bologna. Art. 4. Per quanto non previsto si applica il codice civile. In fede.',
    };
    const f = t => file360.Clausole.analizza(t).contratto;
    return { nc: Object.entries(T).map(([k, t]) => [k, f(t)]), c: Object.entries(C).map(([k, t]) => [k, f(t)]) };
  });
  for (const [k, v] of NC.nc) ok(!v.si, `«${k}» (non è un contratto) riconosciuto come tale: ${v.segni} segni di contratto`);
  for (const [k, v] of NC.c) ok(v.si, `contratto generico «${k}» riconosciuto: ${v.segni} segni di contratto`);
  ok(page.errs.length === 0, 'nessun errore nella pagina' + (page.errs.length ? ': ' + page.errs.join(' | ') : ''));
  await b.close(); console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})();
