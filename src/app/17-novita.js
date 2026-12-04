/* ---------- Novità e cronologia delle versioni ----------
   A ogni aggiornamento, chi usava già file360 vede una volta sola cosa è cambiato. La cronologia completa (da
   Officina PDF in poi) si apre dal piè di pagina o con l'indirizzo #novita. Per un aggiornamento nuovo basta
   aggiungere una voce IN CIMA a VERSIONI: il resto è automatico. */
const VERSIONI = [
  { v: '2.11', nome: 'ZIP: crea, dividi, estrai', data: '2026-12-04', punti: [
    'Nuovo strumento «ZIP: crea, dividi, estrai». Scegli una cartella o dei file: diventano un solo ZIP, oppure più ZIP sotto il peso che scegli (per esempio 30 MB per la PEC) o in un numero di parti. Ogni ZIP è completo e si apre da solo: chi lo riceve non deve ricomporre niente.',
    'Uno ZIP grande, anche di centinaia di MB, si divide senza ricomprimere: i file si copiano identici e ogni ZIP viene riaperto e controllato file per file. Oppure lo sfogli come una cartella: cerchi, scegli, estrai tutto in una cartella o apri un documento direttamente in file360.',
    'Password facoltativa: AES-256 (la protezione forte di 7-Zip e WinZip) o «compatibile», che si apre con un doppio clic su Windows e Mac. Con «Estrai i file» si aprono anche gli ZIP protetti con AES che Windows e Mac non sanno aprire. Tutto resta sul dispositivo.'] },
  { v: '2.10', nome: 'Firma col telefono', data: '2026-12-04', punti: [
    'Nella finestra «La tua firma», dal computer, c\'è «Col telefono»: inquadri il QR (o, se il telefono è già abbinato e ha file360 aperto, basta toccare «Apri») e firmi con il dito sullo schermo del telefono. Mentre firmi la vedi comparire sul computer; con «Fatto» entra nel documento.',
    'La firma arriva come tratti, non come foto: il computer la ridisegna a 1600 px, quindi resta nitida a qualsiasi grandezza e ha lo sfondo trasparente. Si può togliere l\'ultimo tratto, ricominciare e scegliere il colore dell\'inchiostro; con «Ricorda» resta tra le firme salvate.',
    'Una firma disegnata è una firma elettronica semplice: vale come firma grafica sul documento, non come firma digitale o qualificata. La finestra lo dice.'] },
  { v: '2.9', nome: 'Dal telefono', data: '2026-12-04', punti: [
    'Il telefono fa da scanner: negli strumenti che prendono PDF o immagini c\'è «Scansiona col telefono» (anche nella ricerca rapida). Inquadri il QR, poi i fogli uno dopo l\'altro: il telefono scatta da solo quando il foglio è fermo e a fuoco, il computer lo raddrizza e lo pulisce a piena risoluzione e il PDF entra direttamente nello strumento.',
    'Cinque modi di scansione: Pagine, Libro (due pagine per scatto), Documento (fronte e retro su un A4, a grandezza vera), Scontrino (alla sua misura) e Foto (com\'è, senza ritocchi). Sul computer scegli Colori, Grigi o Bianco e nero, giri o togli le pagine prima di usarle.',
    'Dalla seconda volta non serve il QR: se sul telefono è aperto file360, il computer lo chiama e si collega da solo. E il primo collegamento non chiede più di copiare un link, né qui né in «Invia file».',
    'Le foto vanno dal telefono al computer direttamente, sullo stesso Wi‑Fi e cifrate: non passano da nessun server. Per ritrovarsi, telefono e computer si scambiano solo pochi byte cifrati attraverso un servizio pubblico di messaggi.'] },
  { v: '2.8.1', nome: 'Avvio più leggero', data: '2026-12-03', punti: [
    'Nei primi secondi dopo l\'apertura la pagina risponde prima: mentre prepara gli strumenti in sottofondo non ricalcola più l\'aspetto di tutta la home a ogni pezzo, lo fa una volta sola alla fine. Nulla cambia in quello che vedi.'] },
  { v: '2.8', nome: 'Più chiaro, più fluido', data: '2026-12-03', punti: [
    'Nomi più chiari: «Passa file» ora è «Invia file» (al tuo telefono o ai colleghi dello studio), «Fai tutto tu» è «Prepara il file», e poi «Fatture pagate», «PDF modificato?», «Controlla contratto», «PDF in immagini», «Immagini in PDF», «Numeri di pagina», «Estrai dati».',
    'Compiti: il modulo per un compito nuovo è subito completo (scadenza, ora, priorità, ripetizione, etichette, descrizione, persone e allegati), senza aprire «Con i dettagli». Scrivere tutto nel titolo funziona ancora.',
    'Modifica: sta sopra quello che hai toccato per ultimo, sempre. Anche spostare un testo o ritoccarlo lo porta davanti a una copertura bianca messa prima, e viceversa.',
    'Più fluido ovunque: il logo animato costringeva il browser a ridisegnare tutta la pagina 60 volte al secondo; ora lo muove la scheda grafica. In home, sui computer meno potenti, da circa 46 a 55 fotogrammi al secondo, e l\'attesa durante le elaborazioni non rallenta più il lavoro.'] },
  { v: '2.7', nome: 'Compiti', data: '2026-12-03', punti: [
    'Compiti: le cose da fare, tue e dello studio. Scrivi una riga come «Mandare F24 a Rossi venerdì alle 15 @Marco !alta #fisco» e data, ora, persona, priorità ed etichetta si capiscono da sole. Promemoria il giorno della scadenza e quando un compito va in ritardo.',
    'Si assegnano ai colleghi della rete dello studio: chi lo riceve accetta, propone un\'altra scadenza o dice che non può; quando lo segna fatto, chi l\'ha dato lo verifica. Ogni scadenza cambiata resta nella cronologia, con il motivo.',
    '«Segnala» dentro ogni strumento, e «Segnala questo risultato» quando un file non viene bene: il file di partenza e quello prodotto si allegano da soli e partono solo con il tuo consenso esplicito.',
    'Modifica: il testo scritto dopo una copertura bianca resta sopra (l\'ordine delle azioni decide chi sta sopra); nelle scansioni le lettere lette male non si usano più per scrivere (niente più «08» al posto di «0») e il testo spostato non lascia aloni.',
    'PDF in Word da scansione: la copia di un documento d\'identità resta un\'immagine intera, il carattere Calibri viene riconosciuto, le righe di sole cifre hanno la grandezza giusta e niente sottolineature inventate.',
    'Prova di resistenza degli strumenti nuovi: la chat dello studio consegna centinaia di messaggi di fila a più colleghi, nell\'ordine giusto, e recapita quelli per chi era spento appena torna in rete; Compiti resta fluido anche con migliaia di compiti; Analisi contratto avvisa quando il testo non è un contratto invece di dire che va tutto bene; Vendite e Incassi usano imponibile più IVA quando il totale della fattura manca o non torna, e lo segnalano; un file danneggiato, vuoto o di un altro tipo ha sempre un messaggio chiaro in italiano.'] },
  { v: '2.6', nome: 'Avvisi ovunque', data: '2026-12-03', punti: [
    'I messaggi dei colleghi ti raggiungono in qualunque schermata e sul computer, anche mentre lavori in altri siti o programmi: basta una scheda di file360 aperta. Si risponde direttamente dall\'avviso.',
    'I file ricevuti in chat non finiscono più da soli sul computer: restano nella conversazione e si salvano con «Scarica» (o come prima, se lo scegli nelle impostazioni).',
    'Copia un messaggio con un clic, oppure scegli più messaggi o tutta la conversazione.',
    'Mostra lo schermo: i commenti di chi guarda restano finché non li elimini e arrivano anche come avviso del computer, sopra gli altri programmi; il riquadro «Dove indica» si ingrandisce.',
    'Le segnalazioni dal sito possono arrivare su un foglio Google, come un modulo compilato, con gli allegati in Drive.'] },
  { v: '2.5', nome: 'Mostra lo schermo', data: '2026-12-02', punti: [
    'Nella chat dello studio, «Mostra lo schermo»: il collega vede il tuo schermo dal vivo e ti dà indicazioni con il puntatore, frecce, cerchi, penna e brevi commenti scritti.',
    '«Chiedi lo schermo»: chi deve aiutare chiede di vedere, l\'altro accetta con un clic. L\'invito resta nella conversazione: si entra anche dopo, e un collegamento caduto si rifà da solo.',
    'Chi guarda ingrandisce (rotellina o pizzico) e salva una foto con i segni; chi condivide mette in pausa quando apre dati riservati e vede tutto nel riquadro «Dove indica», anche sopra le altre finestre.',
    'Lo schermo va diretto da computer a computer, cifrato, senza server in mezzo, senza audio e senza registrazioni.'] },
  { v: '2.4', nome: 'Lo studio in una chat', data: '2026-12-02', punti: [
    'La rete dello studio è una chat: scrivi a un collega, a un gruppo con il suo nome o a tutto lo studio, con testo e documenti insieme. Si vede chi è connesso e se il messaggio è arrivato.',
    'Cassetta dello studio: i messaggi e i file per chi ha file360 chiuso arrivano da soli appena lo riapre, anche se tu hai già spento.',
    'Dopo ogni strumento, «Continua con questo file»: cosa noto nella nuova versione, i passi utili e tutte le funzioni; sul documento aperto c’è la ricerca dei servizi.',
    'Modifica come Word: copia formato, stili rapidi, spaziatura tra i caratteri, le scorciatoie di Word e Tab tra le celle delle tabelle.',
    'Le tabelle del PDF si cambiano in Modifica: righe e colonne in più o in meno, o tutta la tabella via, con il testo e i caratteri originali.',
    'Tabelle in Word ed Excel più fedeli, anche dalle scansioni: le celle con una parola sola non si perdono più, niente colonne vuote dallo sporco, carattere e corpo giusti.',
    'Segnala un problema o un’idea dal menu, anche con il file che non viene bene: è cifrato e lo legge solo chi sviluppa file360.'] },
  { v: '2.3', nome: 'Anche da ferma', data: '2026-12-01', punti: [
    'Con le animazioni spente l’orbita resta un’orbita: le funzioni sono dritte, disposte a specchio sull’arco davanti al disco, nessuna nascosta dietro e nessuna sovrapposta (computer e telefono).',
    'Ogni animazione dei servizi, da ferma, mostra il suo momento più chiaro: il passaggio si capisce anche senza movimento.',
    'In tema scuro le scene dei servizi si leggono tutte: i fogli e le didascalie hanno sotto un vetrino chiaro e il testo resta scuro.',
    'Tutta la sfera al centro dell’orbita sceglie il file con un clic, non solo il pulsante bianco.'] },
  { v: '2.2', nome: 'Rete libera e home leggera', data: '2026-11-30', punti: [
    'Rete dello studio senza database e senza costi: i computer si incontrano su servizi pubblici gratuiti, con messaggi cifrati e firmati. I file vanno sempre diretti da computer a computer.',
    'Home più fluida anche sui computer meno potenti: le animazioni si muovono solo quando si vedono, e l’orbita non ricalcola più le sfocature a ogni fotogramma.',
    'Sui computer più lenti si attiva da sola una modalità leggera: tutto resta, senza gli effetti più pesanti.'] },
  { v: '2.1', nome: 'Orbita, più armoniosa', data: '2026-11-30', punti: [
    'Il cielo dell’orbita sfuma nella pagina senza stacchi, e la barra in alto è trasparente: si vede un unico spazio.',
    'Le funzioni in orbita sono più distanziate; al passaggio del mouse l’orbita rallenta dolcemente e si ferma, poi riparte piano.',
    'Rete dello studio anche sul sito su Vercel, con qualunque database Redis collegato; nel menu laterale, «Versioni e novità».',
    'Riquadri dei servizi più raccolti per la vista al 100%; ogni animazione sta sempre tutta dentro il suo riquadro.'] },
  { v: '2.0', nome: 'Orbita', data: '2026-11-30', punti: [
    'Nuova home: il file al centro e gli strumenti che gli girano intorno (sul computer si aprono con un clic, e ci si può lasciare sopra il file). Sotto, i più usati e tutti i 49 servizi, per categoria o per la tua attività, ognuno con la sua animazione.',
    'Lasci il file nel disco e compaiono subito tutte le funzioni che lo accettano, divise per categoria, con i consigli su cosa fare per quel documento.',
    'Rete dello studio. I computer dello studio si mandano file come in una cartella condivisa: si entra una volta con il codice dello studio, poi si sceglie il computer e si trascina. I file vanno diretti da computer a computer.',
    'Chi riceve trova i file in Download o in una cartella a scelta. Per un computer spento i file restano in coda e partono quando torna.',
    'Dal risultato di ogni strumento: «Manda a…» un computer dello studio.',
    'Novità come questa a ogni aggiornamento, e la cronologia di tutte le versioni.'] },
  { v: '1.9', nome: 'Passa file', data: '2026-11-27', punti: [
    'Passa file: telefono e computer collegati con un QR, diretti e cifrati, senza cloud.',
    'Se il telefono non raggiunge il computer, file360 spiega perché e propone un codice di rete. Con l’indirizzo del computer scritto una volta, poi basta inquadrare.',
    'Tre strumenti nuovi: Incassi e pagamenti veri (estratto conto contro fatture), Verifica di autenticità di un PDF, Analisi di un contratto ricevuto.',
    'Avvio senza domande, animazioni sì o no, OCR automatico delle scansioni prima di ogni lavorazione, Annulla e Ripristina originale in ogni strumento che modifica.'] },
  { v: '1.8', nome: 'Pagamenti', data: '2026-11-26', punti: [
    'Metodo di pagamento in Fatture, QR di pagamento e Vendite e acquisti; «Cosa compri» dai fornitori.',
    'Centro privacy rifatto; il sito funziona anche su Vercel con le stesse protezioni.'] },
  { v: '1.7', nome: 'Acquisti e mappa', data: '2026-11-25', punti: [
    'Analisi di vendite e acquisti: fornitori, cassa e IVA; l’azienda riconosciuta da tutte le fatture.',
    'Mappa stradale di tutta Italia fino al numero civico, per provincia, nei colori di file360.'] },
  { v: '1.6', nome: 'Vendite', data: '2026-11-20', punti: [
    'Nuovo strumento: Analisi delle vendite dalle fatture elettroniche, con i clienti sulla mappa.',
    'Contratti più veloci e semplici da compilare; testo modificabile ovunque, genere delle parti.',
    'Testo scritto con l’AI?: modello più preciso a parità di falsi allarmi.'] },
  { v: '1.5', nome: 'Contratti e AI', data: '2026-11-19', punti: [
    'Nuovo strumento: Contratto di affitto e comodato, guidato, con le regole di legge; PDF e Word.',
    'Nuovo strumento: Testo scritto con l’AI?, con prove nel file e indizi di stile.',
    'Oscura trova anche comuni, province, CAP, società, dati catastali, firme e dati letti male dall’OCR.'] },
  { v: '1.4', nome: 'Sito', data: '2026-11-18', punti: [
    'Il sito vero: una pagina per ogni strumento, protezioni di sicurezza, funziona offline dopo la prima visita.',
    'Sistema visivo unico, file accessibili (PDF/UA), OCR in inglese, francese, tedesco e spagnolo.',
    'Nuovi: PDF in PowerPoint modificabile, Commenti e note, Word, Excel e PowerPoint in PDF.'] },
  { v: '1.3', nome: 'file360', data: '2026-11-17', punti: [
    'Officina PDF diventa file360.',
    'Ogni funzione messa alla prova con file difficili: Oscura pulisce davvero tutto il file, le firme hanno un esito a tre livelli con controllo della revoca, PDF/A senza pagine trasformate in immagine.',
    'Word con elenchi veri, documenti lunghi più veloci, Oscura su più file insieme.'] },
  { v: '1.2', nome: 'Officina PDF · scansioni e dati', data: '', quando: 'prima del 17 novembre 2026', punti: [
    'Modifica sulle scansioni con le lettere originali del foglio, dal vivo, anche su testo storto.',
    'Dai documenti ai dati: estratto conto, F24 e dichiarazioni, visure, esami di laboratorio in Excel.',
    'QR di pagamento, Copia conforme, Misure in scala, Tavola grande su più fogli, Conta parole, Tesi, Immagine in SVG.',
    'Servizi per professione al primo avvio, Google Drive, Centro privacy.'] },
  { v: '1.0', nome: 'Officina PDF', data: '', quando: 'le origini', punti: [
    'Strumenti PDF che lavorano nel browser, senza caricare i file: unisci, dividi, comprimi, ruota, organizza, immagini, OCR, Word ed Excel, PDF/A, firme e P7M, fatture elettroniche, bilanci XBRL, moduli, modifica, confronta, oscura, filigrana, numeri di pagina, password.'] },
];
const Novita = (() => {
  const KEY = 'file360.versioneVista';
  // si guarda all'avvio, prima che l'app salvi le sue preferenze: c'era già qualcosa di file360 su questo dispositivo?
  const GIA = (() => { try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; if (k !== KEY && /^(file360|officina|passa-ruolo)/i.test(k)) return true; } } catch { } return false; })();
  const quando = x => x.data ? new Date(x.data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : x.quando;
  const voce = (x, ultima) => h('section', { class: 'nv-v' + (ultima ? ' nv-ultima' : '') },
    h('div', { class: 'nv-testa' }, h('span', { class: 'nv-num' }, x.v), h('b', {}, x.nome), h('span', { class: 'nv-data' }, quando(x))),
    h('ul', {}, x.punti.map(p => h('li', {}, p))));
  function cronologia() {
    let mref = null;
    mref = modal(h('div', { class: 'nv' }, h('h3', {}, 'Cronologia delle versioni'), h('p', { class: 'muted small' }, 'Da Officina PDF a file360 ' + VERSIONI[0].nome + '.'),
      h('div', { class: 'nv-lista' }, VERSIONI.map((x, i) => voce(x, i === 0))),
      h('div', { class: 'row nv-az' }, h('button', { type: 'button', class: 'btn primary', 'data-autofocus': '', onclick: () => mref.close() }, 'Chiudi'))), { width: 640, label: 'Cronologia delle versioni', cls: 'nv-modal' });
  }
  // la scheda delle novità: in un angolo, non blocca nulla; si chiude da sola quando si apre uno strumento
  function mostra() {
    const x = VERSIONI[0];
    document.querySelector('.nv-pop')?.remove();
    const chiudi = () => { el.classList.add('via'); setTimeout(() => el.remove(), 260); };
    const el = h('aside', { class: 'nv-pop', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Novità di file360' },
      h('div', { class: 'nv-pop-t' }, h('span', { class: 'nv-kick' }, ic('spark', 14), ' Novità · ' + quando(x)), iconBtn('x', 'Chiudi le novità', chiudi)),
      h('b', { class: 'nv-pop-h' }, `file360 ${x.v} · ${x.nome}`),
      h('ul', { class: 'nv-punti' }, x.punti.slice(0, 3).map(p => h('li', {}, p))),
      h('div', { class: 'row nv-az' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { chiudi(); cronologia(); } }, 'Tutte le versioni'), h('button', { type: 'button', class: 'btn sm primary', onclick: chiudi }, 'Ho capito')));
    document.body.append(el);
    // aprendo uno strumento la scheda si toglie, così non copre mai i suoi pannelli
    addEventListener('hashchange', function via() { removeEventListener('hashchange', via); if (el.isConnected && !el.classList.contains('via')) chiudi(); });
  }
  // chi aveva già usato file360 (qualcosa di salvato) vede le novità una volta; chi arriva ora no
  function controlla() {
    try {
      const vista = localStorage.getItem(KEY), ultima = VERSIONI[0].v;
      if (vista === ultima) return;
      const giaUsato = !!vista || GIA;
      // con uno strumento aperto la scheda aspetta il ritorno alla home: non copre mai il lavoro in corso
      const inStrumento = () => !!document.querySelector('#main .tool');
      if (giaUsato && inStrumento()) { addEventListener('hashchange', function dopo() { setTimeout(() => { if (inStrumento()) return; removeEventListener('hashchange', dopo); controlla(); }, 400); }); return; }
      localStorage.setItem(KEY, ultima);
      if (giaUsato) mostra();
    } catch { }
  }
  const etichetta = () => `Versione ${VERSIONI[0].v} · Novità`;
  return { controlla, mostra, cronologia, etichetta, get ultima() { return VERSIONI[0]; } };
})();
