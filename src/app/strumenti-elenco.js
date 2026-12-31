import { Moduli } from './avvio.js';
import { IMG_ACCEPT } from './fondamenta.js';
/* L'elenco degli strumenti: schede, testi per i motori di ricerca, gruppi e famiglie */
/* =====================================================================
   Testi per i motori di ricerca: indirizzo, titolo e descrizione di ogni pagina,
   «come funziona» e domande frequenti (mostrati anche nella pagina, sotto il riquadro di caricamento)
   ===================================================================== */
export const SEO = (() => {
  const NAME = 'file360';
  const HOME = {
    title: 'Strumenti PDF online gratis e senza limiti · file360',
    desc: 'Unisci, comprimi, modifica e converti PDF in Word ed Excel. OCR, PDF/A, P7M, fatture XML e bilanci XBRL. Gratis, senza limiti e senza registrazione.',
    why: [
      [
        'shield',
        'I file non vengono caricati',
        'Ogni operazione avviene nel browser che stai usando, su computer o telefono. Nessun server riceve i documenti: puoi lavorare anche su contratti, buste paga e dati sanitari.',
      ],
      [
        'layers',
        'Un documento, tanti strumenti',
        'Apri un PDF una volta e passa da uno strumento all’altro: modifichi, riordini, comprimi e converti mantenendo ogni versione, con la possibilità di tornare indietro.',
      ],
      [
        'seal',
        'Anche i formati del Fisco',
        'Fatture elettroniche XML e P7M, bilanci XBRL, PDF/A per PEC e processo telematico: i file di tutti i giorni di chi lavora con la pubblica amministrazione.',
      ],
    ],
    faq: [
      ['file360 è davvero gratis?', 'Sì: tutti gli strumenti sono gratuiti e senza limiti di file o di utilizzo, senza registrazione.'],
      [
        'I miei documenti vengono caricati su un server?',
        'No. file360 elabora i file direttamente nel browser, senza inviarli a un server. Per questo puoi usarlo anche con documenti riservati.',
      ],
      [
        'Serve registrarsi o installare qualcosa?',
        'No. Basta aprire la pagina dal browser, su computer, tablet o telefono. Non servono account né programmi da installare.',
      ],
      ['Quali browser sono supportati?', 'Le versioni recenti di Chrome, Edge, Firefox e Safari, su Windows, macOS, Linux, Android e iPhone.'],
      [
        'Posso usare lo stesso documento con più strumenti?',
        'Sì. Il PDF che apri diventa il documento attivo: puoi modificarlo, riordinarne le pagine, comprimerlo e convertirlo senza ricaricarlo, e scaricare la versione finale quando hai finito.',
      ],
      [
        'Quali strumenti ci sono per commercialisti e studi?',
        'Visualizzatore di fatture elettroniche XML e P7M con registro in Excel, apertura dei file firmati .p7m con verifica della firma, bilanci XBRL in PDF ed Excel e conversione in PDF/A.',
      ],
      [
        'Che cosa conta il contatore dei documenti?',
        'Solo quanti file vengono aperti: il sito invia un numero, senza nomi, contenuti o dati personali. I documenti restano nel tuo browser.',
        'site',
      ],
      [
        'Funziona con le scansioni?',
        'Sì. Il riconoscimento del testo (OCR) rende ricercabili e copiabili le scansioni e le foto dei documenti, e permette di convertirle in Word o in Excel e di oscurarne i dati personali.',
      ],
    ],
  };
  // l'indirizzo della pagina di ogni strumento (serve subito: i collegamenti della home); i testi delle pagine sono in seo-testi.js
  const SLUG = {
    unisci: 'unire-pdf',
    immagini: 'jpg-in-pdf',
    dividi: 'dividere-pdf',
    comprimi: 'comprimere-pdf',
    modifica: 'modificare-pdf',
    ruota: 'ruotare-pdf',
    ordina: 'eliminare-pagine-pdf',
    numeri: 'numerare-pagine-pdf',
    ocr: 'ocr-pdf',
    word: 'pdf-in-word',
    pdfa: 'pdf-in-pdf-a',
    moduli: 'pdf-compilabile',
    firme: 'aprire-file-p7m',
    xbrl: 'bilancio-xbrl-in-pdf',
    excel: 'pdf-in-excel',
    fatture: 'fattura-elettronica-pdf',
    assistente: 'preparare-pdf-pec-portali',
    immaginipdf: 'pdf-in-jpg',
    impagina: 'impaginare-pdf',
    proteggi: 'proteggere-pdf-password',
    migliora: 'migliorare-scansioni-foto',
    estrai: 'estrarre-dati-documenti',
    verificapdfa: 'verifica-pdf-a',
    analisi: 'analisi-di-bilancio',
    confronta: 'confrontare-pdf',
    oscura: 'oscurare-pdf',
    estrattoconto: 'estratto-conto-in-excel',
    f24: 'f24-dichiarazioni-in-excel',
    visure: 'visure-camerali-catastali-dati',
    laboratorio: 'esami-laboratorio-tabella',
    qrsepa: 'qr-pagamento-sepa',
    conforme: 'copia-conforme-pdf',
    misure: 'misurare-pdf-in-scala',
    conta: 'contare-parole-caratteri',
    tesi: 'tesi-modello-controllo',
    vettoriale: 'immagine-in-svg',
    tavola: 'stampare-tavola-grande-a4',
    officepdf: 'word-excel-in-pdf',
    filigrana: 'filigrana-pdf',
    pdftesto: 'pdf-in-testo',
    pdfppt: 'pdf-in-powerpoint',
    annota: 'commentare-pdf',
    raccogli: 'evidenziare-pdf-e-riassumere',
    contratto: 'contratto-affitto-comodato',
    passa: 'passa-file',
    leggicontratto: 'analisi-contratto-clausole',
    daticontratto: 'leggere-contratto-dati',
    dividizip: 'dividere-file-zip',
    autentica: 'verifica-autenticita-pdf',
    incassi: 'incassi-estratto-conto-fatture',
    vendite: 'analisi-vendite-fatture',
    rilevaai: 'rilevatore-testo-ai',
  };
  const BY_SLUG = Object.fromEntries(Object.entries(SLUG).map(([id, s]) => [s, id]));
  const slug = id => SLUG[id] || id;
  const idFromSlug = s => BY_SLUG[s] || (SLUG[s] || (typeof TOOLS !== 'undefined' && TOOLS[s]) ? s : '');
  // i testi delle pagine (titolo, descrizione, h1, h2, correlati, passi, domande) arrivano con lo strumento (CON_LO_STRUMENTO)
  const testi = () => Moduli.SEO_TESTI || {};
  const meta = id => {
    const p = testi()[id],
      t = typeof TOOLS !== 'undefined' && TOOLS[id];
    // finché i testi non sono arrivati (pochi istanti, all'apertura dello strumento) il titolo è quello dello strumento
    return p
      ? { title: p.title + ' · ' + NAME, desc: p.desc }
      : SLUG[id] && t
        ? { title: t.title + ' · ' + NAME, desc: t.desc }
        : { title: HOME.title, desc: HOME.desc };
  };
  return {
    NAME,
    HOME,
    get P() {
      return testi();
    },
    slug,
    idFromSlug,
    meta,
  };
})();

/* =====================================================================
   App shell: tool registry, routing, home, dropzone
   ===================================================================== */
// registro degli strumenti: «avvio» è il nome della funzione che costruisce lo strumento (openTool la chiede a carica, che
// scarica ed esegue il suo codice solo allora), chiamata con (stage, files, t, opz). Organizza, Ruota, Unisci e Dividi
// aprono la stessa vista Pagine (pagine.js): opz.fuoco dice quale parte del pannello va in cima
// i file che i due strumenti dei contratti leggono (anche scansionati: OCR)
const ACCETTA_CONTRATTO = '.pdf,.docx,.odt,.txt,application/pdf,text/plain,image/*';

export const TOOLS = {
  unisci: {
    title: 'Unisci PDF',
    short: 'Unisci',
    icon: 'merge',
    hue: '#7C5CFC',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc: 'Combina più PDF (e immagini) in un unico documento, nell’ordine che preferisci.',
    avvio: 'startPagine',
    opz: { fuoco: 'unisci' },
  },
  immagini: {
    title: 'Immagini in PDF',
    short: 'Immagini in PDF',
    icon: 'photo',
    hue: '#DB2777',
    accept: IMG_ACCEPT,
    multiple: true,
    pdfIn: false,
    desc: 'Converti foto e scansioni (JPG, PNG, HEIC, TIFF, WebP…) in PDF, con formato e margini a scelta.',
    avvio: 'startImages',
  },
  dividizip: {
    title: 'ZIP: crea, dividi, estrai',
    short: 'ZIP',
    icon: 'zip',
    hue: '#0D9488',
    accept: '',
    multiple: true,
    anyFile: true,
    folder: true,
    folderFirst: true,
    noCamera: true,
    pdfIn: false,
    chain: false,
    dzTitle: 'Trascina qui una cartella, dei file o uno ZIP',
    dzText:
      'Cartella o file diventano uno ZIP (o più ZIP sotto il peso che scegli, per esempio 30 MB), anche con password. Uno ' +
      'ZIP grande, anche di centinaia di MB, si divide o si apre per estrarre i file. Tutto resta sul tuo dispositivo.',
    desc:
      'Crea uno ZIP da file o cartelle, oppure più ZIP sotto un peso (ognuno si apre da solo, niente volumi da ' +
      'ricomporre). Dividi uno ZIP grande senza ricomprimerlo. Estrai i file, anche da ZIP protetti con AES che Windows e Mac ' +
      'non aprono. Password AES-256 facoltativa. Ogni ZIP viene controllato.',
    avvio: 'startDividiZip',
  },
  dividi: {
    title: 'Dividi PDF',
    short: 'Dividi',
    icon: 'split',
    hue: '#1E88E5',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Separa ogni pagina, dividi ogni N pagine, per intervalli o estrai solo quelle scelte.',
    avvio: 'startPagine',
    opz: { fuoco: 'dividi' },
  },
  assistente: {
    title: 'Prepara il file per un uso',
    short: 'Prepara il file',
    icon: 'spark',
    hue: '#5A2BFF',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc:
      'Dimmi a cosa ti serve il file (PEC, portale con limite di peso, email, stampa, archivio, invio riservato) e ' +
      'faccio io i passaggi giusti: guardo il documento, ti mostro il piano con il perché di ogni passo e lo eseguo. Le ' +
      'combinazioni che usi spesso diventano ricette.',
    avvio: 'startAssistente',
  },
  immaginipdf: {
    title: 'PDF in immagini',
    short: 'PDF in immagini',
    icon: 'image',
    hue: '#C026D3',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc: 'Ogni pagina come immagine JPG, PNG, WebP o TIFF fino a 600 dpi. Oppure estrai ciò che il PDF contiene: le foto originali senza perdita di qualità, il testo, i file allegati.',
    avvio: 'startToImages',
  },
  impagina: {
    title: 'Impagina PDF',
    short: 'Impagina',
    icon: 'layout',
    hue: '#7C3AED',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc:
      'Tutte le pagine in A4 (anche scansioni e ricevute di misure diverse), 2 o 4 pagine per foglio, libretto da ' +
      'stampare fronte/retro, margini per rilegare o rifilati, pagine doppie divise in due.',
    avvio: 'startImpagina',
  },
  proteggi: {
    title: 'Proteggi e sblocca',
    short: 'Proteggi',
    icon: 'key',
    hue: '#B45309',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc: 'Metti una password al PDF (AES 256 bit) e scegli se si può stampare, copiare o modificare. Oppure togli password e limiti ai PDF che puoi aprire. Anche più file insieme.',
    avvio: 'startProteggi',
  },
  migliora: {
    title: 'Migliora scansioni e foto',
    short: 'Migliora',
    icon: 'wand',
    hue: '#0E9384',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc:
      'Foto di documenti fatte col telefono e scansioni scure o storte: ritaglio e prospettiva corretti, ombre tolte, ' +
      'carta bianca, testo nitido in bianco e nero. Confronto prima/dopo e PDF leggero.',
    avvio: 'startMigliora',
  },
  comprimi: {
    title: 'Comprimi PDF',
    short: 'Comprimi',
    icon: 'compress',
    hue: '#0FA38F',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc: 'Riduci il peso dei PDF scegliendo il giusto equilibrio tra qualità e dimensione.',
    avvio: 'startCompress',
  },
  modifica: {
    title: 'Modifica PDF',
    short: 'Modifica',
    icon: 'edit',
    hue: '#F2711C',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Riscrivi il testo esistente come in Word, aggiungi testo, immagini, firma, forme ed evidenziazioni.',
    avvio: 'startEdit',
  },
  ruota: {
    title: 'Ruota PDF',
    short: 'Ruota',
    icon: 'rotate',
    hue: '#3E63DD',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Ruota singole pagine, quelle selezionate o l’intero documento.',
    avvio: 'startPagine',
    opz: { fuoco: 'ruota' },
  },
  ordina: {
    title: 'Organizza pagine',
    short: 'Organizza',
    icon: 'order',
    hue: '#E5484D',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Riordina le pagine trascinandole, aggiungi pagine bianche, duplicale o eliminale.',
    avvio: 'startPagine',
    opz: { fuoco: 'ordina' },
  },
  numeri: {
    title: 'Numeri di pagina e intestazioni',
    short: 'Numeri di pagina',
    icon: 'hash',
    hue: '#A855F7',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Aggiungi numerazione, intestazione e calce con anteprima dal vivo.',
    avvio: 'startNumbers',
  },
  ocr: {
    title: 'PDF OCR',
    short: 'OCR',
    icon: 'ocr',
    hue: '#22A06B',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc: 'Riconosci il testo di scansioni e foto: il PDF diventa ricercabile e copiabile. Anche tanti file insieme, ognuno separato.',
    avvio: 'startOcr',
  },
  word: {
    title: 'PDF in Word',
    short: 'Word',
    icon: 'textedit',
    hue: '#2B579A',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc: 'Converti PDF e scansioni in un documento Word modificabile, con loghi e firme come immagini da riposizionare.',
    avvio: 'startOcr',
    opz: { wordMode: true },
  },
  pdfa: {
    title: 'Converti in PDF/A',
    short: 'PDF/A',
    icon: 'pdfa',
    hue: '#0E7490',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc:
      'Crea PDF/A-1b o PDF/A-2b validi per Agenzia delle Entrate, PEC, processo telematico e conservazione. Ogni file ' +
      'viene verificato con le regole della norma; quelli già conformi restano come sono.',
    avvio: 'startPdfa',
  },
  verificapdfa: {
    title: 'Verifica PDF/A',
    short: 'Verifica PDF/A',
    icon: 'pdfacheck',
    hue: '#0F766E',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc:
      'Controlla se un PDF è davvero un PDF/A valido (1a, 1b, 2a, 2b, 2u, 3a, 3b, 3u): struttura, font, colori, ' +
      'trasparenze, metadati e allegati secondo la norma ISO 19005. Ti dico cosa non va e in quale pagina, con il rapporto in PDF o Word.',
    avvio: 'startPdfa',
    opz: { verify: true },
  },
  moduli: {
    title: 'Compila PDF',
    short: 'Compila',
    icon: 'form',
    hue: '#D97706',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Scrivi nei moduli PDF: gli spazi da compilare vengono trovati da soli, anche nelle scansioni. Puoi anche renderli compilabili per chi li riceve.',
    avvio: 'startForms',
  },
  firme: {
    title: 'Firme digitali e P7M',
    short: 'Firme',
    icon: 'seal',
    hue: '#0F766E',
    accept: '',
    multiple: true,
    anyFile: true,
    desc: 'Apri i file firmati .p7m (anche .tsd e .m7m): estrai il PDF e verifica chi ha firmato, quando e con quale certificato. Controlla anche le firme dentro i PDF. Anche tanti file insieme.',
    avvio: 'startFirme',
  },
  xbrl: {
    title: 'XBRL in PDF, CSV ed Excel',
    short: 'XBRL',
    icon: 'xbrl',
    hue: '#4F46E5',
    accept: '.xbrl,.xml,.p7m,.zip',
    multiple: true,
    anyFile: true,
    dzText: 'Bilanci XBRL (.xbrl, anche firmati .xbrl.p7m) — uno o più insieme',
    desc:
      'Trasforma il bilancio depositato in formato XBRL in un PDF leggibile (dati anagrafici, stato patrimoniale, ' +
      'conto economico, rendiconto e nota integrativa) e in CSV ed Excel con tutti i valori.',
    avvio: 'startXbrl',
  },
  excel: {
    title: 'PDF in Excel',
    short: 'Excel',
    icon: 'table',
    hue: '#1D6F42',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc: 'Trasforma le tabelle del PDF in un foglio Excel: colonne riconosciute anche senza linee, importi e date come numeri, scansioni lette con l’OCR. Più PDF insieme: un Excel per ciascuno.',
    avvio: 'startExcel',
  },
  fatture: {
    title: 'Fatture elettroniche',
    short: 'Fatture',
    icon: 'invoice',
    hue: '#0B7285',
    accept: '.xml,.p7m,.zip,.pdf',
    multiple: true,
    anyFile: true,
    folder: true,
    chain: false,
    dzText: 'Fatture XML, .xml.p7m, ZIP del cassetto fiscale o PDF nel formato del foglio di stile — anche l’intera cartella',
    resume: () => Moduli.FT?.fatture.length > 0,
    desc: 'Trasforma le fatture elettroniche (XML, P7M, ZIP) in PDF leggibili, nel layout dell’Agenzia o esteso, ed esporta le prestazioni in Excel. Legge anche i PDF delle fatture.',
    avvio: 'startFatture',
  },
  estrai: {
    title: 'Estrai i dati',
    short: 'Estrai dati',
    icon: 'search',
    hue: '#0369A1',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc: 'Trova da solo i dati chiave di uno o più documenti (anche scansioni): tipo, data, numero, controparte, importi, codici fiscali, partite IVA, IBAN, CIG, CUP, PEC. In Excel, Word o PDF.',
    avvio: 'startEstrai',
  },
  analisi: {
    title: 'Analisi di bilancio',
    short: 'Analisi',
    icon: 'chart',
    hue: '#0D7A5F',
    accept: '.xbrl,.xml,.p7m,.zip,.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    anyFile: true,
    dzText: 'Uno o più bilanci (XBRL o PDF, anche scansionati): più anni insieme danno trend, flussi di cassa e che cosa è cambiato',
    desc:
      'Dal bilancio (XBRL o PDF, anche scansionato) un’analisi chiara: stato patrimoniale e conto economico ' +
      'riclassificati, indici, rendiconto finanziario, valore stimato dell’azienda e una diagnosi di che cosa pesa di più, in ' +
      'positivo e in negativo. Relazione in PDF o Word e foglio Excel.',
    avvio: 'startAnalisi',
  },
  confronta: {
    title: 'Confronta PDF',
    short: 'Confronta',
    icon: 'swap',
    hue: '#9333EA',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    desc:
      'Due o più versioni dello stesso documento, anche scansioni: aggiunte, eliminazioni e modifiche parola per ' +
      'parola, importi e date cambiati in primo piano. PDF con le modifiche evidenziate, rapporto in PDF o Word ed elenco in Excel.',
    avvio: 'startConfronta',
  },
  oscura: {
    title: 'Oscura PDF',
    short: 'Oscura',
    icon: 'redact',
    hue: '#475467',
    accept: '.pdf,application/pdf',
    multiple: true,
    desc: 'Elimina in modo definitivo i dati personali: nomi, codici fiscali, IBAN, telefoni, indirizzi, email. Li trova da solo, anche nelle scansioni.',
    avvio: 'startRedact',
  },
  // servizi per professione (src/pro.js)
  estrattoconto: {
    title: 'Estratto conto in Excel',
    short: 'Estratto conto',
    icon: 'bank',
    hue: '#0F766E',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    dzText: 'Estratti conto in PDF (anche scansioni o foto) — uno o più insieme, anche di mesi diversi',
    desc:
      'I movimenti del conto corrente in un foglio Excel: data, valuta, descrizione, entrate, uscite e saldo, con il ' +
      'tipo di operazione. Controllo automatico: saldo iniziale + movimenti = saldo finale. Più estratti insieme.',
    avvio: 'startDati',
  },
  f24: {
    title: 'F24 e dichiarazioni in Excel',
    short: 'F24 e dichiarazioni',
    icon: 'receipt',
    hue: '#B45309',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    dzText: 'F24, CU, 730, Redditi, IRAP o IVA in PDF (anche scansioni) — tanti file insieme',
    desc: 'F24 (erario, INPS, regioni, IMU), CU, 730, Redditi, IRAP e IVA in Excel: codici tributo, righi, colonne e importi, con la verifica del saldo e il riepilogo per codice. Tanti file insieme.',
    avvio: 'startDati',
  },
  visure: {
    title: 'Visure camerali e catastali in dati',
    short: 'Visure',
    icon: 'building',
    hue: '#4338CA',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    dzText: 'Visure camerali o catastali in PDF (anche scansioni) — una o più insieme',
    desc:
      'Dalla visura camerale: denominazione, codice fiscale, REA, PEC, ATECO, capitale, amministratori. Dalla visura ' +
      'catastale: foglio, particella, categoria, rendita, intestati e valore ai fini IMU.',
    avvio: 'startDati',
  },
  laboratorio: {
    title: 'Esami di laboratorio in tabella',
    short: 'Esami di laboratorio',
    icon: 'flask',
    hue: '#BE123C',
    accept: '.pdf,application/pdf,' + IMG_ACCEPT,
    multiple: true,
    dzText: 'Referti in PDF o foto — più referti insieme per il confronto nel tempo',
    desc: 'I valori dei referti in una tabella: esame, risultato, unità e intervallo di riferimento, con i valori fuori intervallo evidenziati. Più referti insieme: confronto nel tempo.',
    avvio: 'startDati',
  },
  rilevaai: {
    title: 'Testo scritto con l’AI?',
    short: 'Rileva AI',
    icon: 'aidetect',
    hue: '#6941C6',
    accept: '.docx,.docm,.dotx,.pptx,.pptm,.xlsx,.xlsm,.odt,.odp,.ods,.pdf,.txt,.md,.html,.htm,.rtf,.csv',
    multiple: true,
    anyFile: true,
    noFile: 'Incolla o scrivi un testo',
    noFileIcon: 'type',
    dzText: 'Word, PowerPoint, Excel, PDF, OpenDocument o testo — anche tanti file insieme (per esempio i compiti di una classe)',
    desc:
      'Riconosce i testi scritti da Claude (Haiku, Sonnet, Opus) con un modello statistico dello stile, calcolato sul ' +
      'dispositivo, ed evidenzia i passaggi. Cerca anche le prove certe: impronte dei programmi con cui l’AI crea i file, nomi ' +
      'degli assistenti nei metadati, caratteri delle chat, residui della conversazione, testo nascosto. Confronta i testi tra ' +
      'loro: passaggi identici evidenziati.',
    avvio: 'startRilevaAI',
  },
  contratto: {
    title: 'Contratto di affitto e comodato',
    short: 'Contratto di affitto',
    icon: 'lease',
    hue: '#B45309',
    accept: '.pdf,.json,application/pdf,application/json',
    multiple: false,
    anyFile: true,
    noFile: 'Compila un nuovo contratto',
    noFileIcon: 'lease',
    noFileFirst: true,
    pickLabel: 'Apri una visura o una bozza',
    dzTitle: 'Il contratto pronto in pochi minuti',
    dzText: 'Hai la visura catastale in PDF o una bozza salvata (.json)? Trascinala qui: immobile e proprietari si compilano da soli.',
    desc:
      'Contratto di locazione 4+4, 3+2 concordato, transitorio, per studenti, a uso negozio o ufficio, foresteria, ' +
      'box auto, affitto di terreni agricoli e comodato gratuito: compili i dati nella colonna, il contratto si scrive da solo ' +
      'con le clausole che scegli e ogni articolo si può modificare. PDF e Word, più il promemoria di registrazione e imposte.',
    avvio: 'startContratto',
  },
  passa: {
    title: 'Invia file a telefono e colleghi',
    short: 'Invia file',
    icon: 'phone',
    hue: '#0EA5E9',
    accept: '',
    multiple: true,
    anyFile: true,
    pdfIn: false,
    resume: () => true,
    desc: 'La chat dello studio: messaggi e file di ogni dimensione tra colleghi, computer e telefoni, cifrati, senza cloud né account. Il telefono entra inquadrando il QR dello studio.',
    avvio: 'startPassa',
  },
  leggicontratto: {
    title: 'Controlla un contratto ricevuto',
    short: 'Controlla contratto',
    icon: 'contractcheck',
    hue: '#7C3AED',
    accept: ACCETTA_CONTRATTO,
    multiple: false,
    anyFile: true,
    noFile: 'Incolla il testo',
    noFileIcon: 'textedit',
    dzTitle: 'Trascina qui il contratto da firmare',
    dzText:
      'PDF (anche scansionato), Word o foto delle pagine: le clausole a rischio con la norma e la modifica da chiedere. Il file resta sul tuo dispositivo.',
    desc:
      'Il contratto che ti hanno mandato da firmare: clausole nulle, contestabili o onerose (deposito, durata, foro, ' +
      'recesso, spese, rinnovo tacito, penali, modifiche unilaterali, doppia firma), con la frase esatta, la norma e la ' +
      'richiesta di modifica già scritta.',
    avvio: 'startLeggiContratto',
  },
  daticontratto: {
    title: 'Leggi un contratto: tutti i dati',
    short: 'Dati del contratto',
    icon: 'contractdata',
    hue: '#0F766E',
    accept: ACCETTA_CONTRATTO,
    multiple: true,
    anyFile: true,
    noFile: 'Incolla il testo',
    noFileIcon: 'textedit',
    dzText: 'PDF, Word o foto. Il file resta sul tuo dispositivo.',
    desc: 'Parti, durata, scadenze, rinnovo, recesso, importi, penali e foro di un contratto, ognuno con la sua frase.',
    avvio: 'startDatiContratto',
  },
  raccogli: {
    title: 'Evidenzia e raccogli',
    short: 'Evidenzia e raccogli',
    icon: 'highlightdoc',
    hue: '#A15C00',
    accept: '.pdf,.docx,.xlsx,.xlsm,.pptx,.odt,.ods,.rtf,.txt,.md,.csv,.html,.htm,application/pdf,text/plain,image/*',
    multiple: true,
    anyFile: true,
    dzTitle: 'Trascina qui i documenti da studiare',
    dzText: 'PDF, scansioni, Word, Excel, PowerPoint o foto. Restano sul tuo dispositivo.',
    desc:
      'Evidenzia frasi, paragrafi, tabelle e figure: accanto si forma un documento nuovo con le sole cose che ti servono, da modificare ' +
      'come in Word mentre lo guardi. Con la pagina di origine di ogni parte, il ripasso e le citazioni.',
    avvio: 'startRaccogli',
  },
  autentica: {
    title: 'Il PDF è stato modificato?',
    short: 'PDF modificato?',
    icon: 'fingerprint',
    hue: '#BE123C',
    accept: '.pdf,application/pdf',
    multiple: true,
    dzTitle: 'Trascina qui il PDF da verificare',
    dzText:
      'Una fattura, un contratto, un certificato o un estratto conto ricevuti da altri: vedi se sono stati modificati dopo la creazione. Il file resta sul tuo dispositivo.',
    desc:
      'Il PDF è stato modificato? Versioni precedenti rimaste nel file e che cosa è cambiato, testo cambiato dopo la ' +
      'firma digitale, date e programmi incoerenti, cifre in un carattere diverso, testo nascosto, coperture bianche sulle ' +
      'scansioni. Rapporto in PDF.',
    avvio: 'startAutentica',
  },
  incassi: {
    title: 'Quali fatture sono state pagate',
    short: 'Fatture pagate',
    icon: 'bank',
    hue: '#047857',
    accept: '.xml,.p7m,.zip,.pdf,.csv,.txt,application/zip,application/pdf,text/xml,text/csv,image/*',
    multiple: true,
    anyFile: true,
    folder: true,
    dzTitle: 'Trascina qui estratto conto e fatture',
    dzText:
      'L’estratto conto (PDF, anche scansionato, o CSV dell’home banking) e le fatture emesse e ricevute (XML, P7M, ZIP del cassetto fiscale o PDF). Restano sul tuo dispositivo.',
    desc:
      'L’estratto conto abbinato alle fatture: quali sono state davvero incassate o pagate e con quanto ritardo, ' +
      'quali sono scadute, il sollecito già scritto, i movimenti senza fattura. Excel con tutto.',
    avvio: 'startIncassi',
  },
  vendite: {
    title: 'Analisi di vendite e acquisti',
    short: 'Vendite e acquisti',
    icon: 'chart',
    hue: '#1D4ED8',
    accept: '.xml,.p7m,.zip,.pdf,application/zip,application/pdf,text/xml',
    multiple: true,
    anyFile: true,
    folder: true,
    dzTitle: 'Trascina qui le fatture emesse e ricevute',
    dzText: 'XML, P7M, lo ZIP del cassetto fiscale o i PDF della fattura elettronica — anche tutta la cartella. Restano sul tuo dispositivo.',
    desc:
      'Dalle fatture emesse e ricevute: clienti e fornitori sulla mappa fino al civico, che cosa vendi e che cosa ' +
      'compri, prezzi a confronto tra fornitori, margini, metodi di pagamento, ritenute, cassa prevista e IVA stimata, clienti ' +
      'da ricontattare e stima dei prossimi mesi. Excel con tutto.',
    avvio: 'startVendite',
  },
  qrsepa: {
    title: 'QR di pagamento SEPA',
    short: 'QR pagamento',
    icon: 'qr',
    hue: '#0E7490',
    accept: '.pdf,.xml,.p7m,.zip,application/pdf,text/xml',
    multiple: true,
    anyFile: true,
    noFile: 'Scrivi i dati a mano',
    noFileIcon: 'type',
    dzText: 'La fattura (XML, P7M, ZIP o PDF): IBAN, importo e causale si compilano da soli',
    desc:
      'Il codice QR per pagare con bonifico: inquadrato con l’app della banca compila IBAN, beneficiario, importo e ' +
      'causale. Dalla fattura (XML o PDF) o scrivendo i dati; in PNG, SVG o stampato sulla fattura.',
    avvio: 'startQrSepa',
  },
  conforme: {
    title: 'Copia conforme',
    short: 'Copia conforme',
    icon: 'stamp',
    hue: '#7C3AED',
    accept: '.pdf,application/pdf',
    multiple: false,
    dzText: 'Il PDF da dichiarare conforme all’originale',
    desc:
      'Aggiungi la dicitura di conformità all’originale (avvocati, notai, PA, professionisti): in calce, su ogni ' +
      'pagina o su un foglio a parte, con luogo, data, nome e impronta del file. Poi la firmi digitalmente.',
    avvio: 'startConforme',
  },
  misure: {
    title: 'Misure in scala sul PDF',
    short: 'Misure in scala',
    icon: 'ruler',
    hue: '#0369A1',
    accept: '.pdf,application/pdf',
    multiple: false,
    dzText: 'La tavola o la planimetria in PDF (meglio se esportata dal CAD)',
    desc: 'Misura distanze, percorsi, superfici e angoli sulle tavole: imposta la scala (1:100, 1:50…) o tarala su una quota nota. Le misure si salvano nel PDF e in Excel.',
    avvio: 'startMisure',
  },
  conta: {
    title: 'Conta parole e caratteri',
    short: 'Conta parole',
    icon: 'count',
    hue: '#6D28D9',
    accept: '.pdf,.docx,.txt,.md,.odt,application/pdf,text/plain,' + IMG_ACCEPT,
    multiple: true,
    anyFile: true,
    noFile: 'Incolla o scrivi un testo',
    noFileIcon: 'type',
    dzText: 'PDF, Word (.docx), testo (.txt, .md) o foto di pagine — anche più file insieme',
    desc: 'Parole, caratteri con e senza spazi, cartelle editoriali, frasi, paragrafi e tempo di lettura di PDF, Word e testi; pagina per pagina e parole più usate. Anche incollando un testo.',
    avvio: 'startConta',
  },
  tesi: {
    title: 'Tesi: modello e controllo',
    short: 'Tesi',
    icon: 'cap',
    hue: '#1D4ED8',
    accept: '.pdf,application/pdf',
    multiple: false,
    noFile: 'Crea il modello Word per scrivere la tesi',
    noFileIcon: 'cap',
    dzText: 'Il PDF della tesi da controllare — oppure, senza file, il modello Word per scriverla',
    desc:
      'Il modello Word pronto per scrivere la tesi (frontespizio, indice, capitoli, margini, interlinea, numeri di ' +
      'pagina) e il controllo del PDF finale: margini, carattere, interlinea, pagine, parole e PDF/A.',
    avvio: 'startTesi',
  },
  vettoriale: {
    title: 'Immagine in SVG (timbri e loghi)',
    short: 'Immagine in SVG',
    icon: 'vector',
    hue: '#C2410C',
    accept: IMG_ACCEPT + ',.pdf,application/pdf',
    multiple: false,
    dzText: 'Foto o scansione del timbro, del logo o della firma (JPG, PNG, HEIC…) o una pagina PDF',
    desc:
      'Una foto o una scansione di un timbro, di un logo o di una firma diventa un disegno vettoriale pulito: colori, ' +
      'spessore e macchie si correggono. Scarica in SVG o in PNG senza sfondo, o salvalo tra i tuoi timbri.',
    avvio: 'startVettoriale',
  },
  filigrana: {
    title: 'Filigrana',
    short: 'Filigrana',
    icon: 'type',
    hue: '#9F1239',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc:
      'Aggiungi una scritta («COPIA», «BOZZA», «RISERVATO»…) o un logo su tutte le pagine o solo su alcune: in ' +
      'diagonale, al centro, in basso o ripetuta, con l’intensità che vuoi. Anteprima dal vivo.',
    avvio: 'startFiligrana',
  },
  annota: {
    title: 'Commenti e note',
    short: 'Commenti',
    icon: 'comment',
    hue: '#B54708',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc:
      'Evidenzia, sottolinea e barra il testo, aggiungi note e commenti sulla pagina: annotazioni vere, con autore e ' +
      'data, che si leggono e si rispondono in Acrobat, Anteprima e nei browser. Più il riepilogo dei commenti.',
    avvio: 'startAnnota',
  },
  pdftesto: {
    title: 'PDF in testo e HTML',
    short: 'PDF in testo',
    icon: 'type',
    hue: '#475467',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc: 'Il testo del PDF nell’ordine di lettura, anche dalle scansioni (OCR): un file .txt da copiare ovunque e una pagina web .html con titoli e paragrafi, leggibile su ogni dispositivo.',
    avvio: 'startPdfTesto',
  },
  pdfppt: {
    title: 'PDF in PowerPoint',
    short: 'PowerPoint',
    icon: 'layout',
    hue: '#C43E1C',
    accept: '.pdf,application/pdf',
    multiple: false,
    desc:
      'Ogni pagina diventa una diapositiva con il testo modificabile: caselle di testo vere, con carattere, ' +
      'dimensione, colore e allineamento dell’originale, sopra immagini e grafica identiche. Anche dalle scansioni, con l’OCR. ' +
      'Si apre con PowerPoint, Keynote, Google Presentazioni e LibreOffice.',
    avvio: 'startPdfPpt',
  },
  officepdf: {
    title: 'Word, Excel, PowerPoint in PDF',
    short: 'Office in PDF',
    icon: 'pdf',
    hue: '#B42318',
    accept:
      '.docx,.xlsx,.xlsm,.pptx,.ppt,.txt,.md,.markdown,.csv,.html,.htm,.doc,.xls,.odt,.ods,.rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/markdown,text/csv,text/html',
    multiple: true,
    anyFile: true,
    pdfIn: false,
    chain: false,
    dzText: 'Word (.docx), Excel (.xlsx), PowerPoint (.pptx), testo, Markdown, CSV o pagine HTML — anche più file insieme',
    desc:
      'Documenti Word, fogli Excel, presentazioni PowerPoint, testi e pagine web diventano PDF sul tuo dispositivo: ' +
      'titoli, elenchi, tabelle, immagini, intestazioni e numeri di pagina al loro posto. I fogli si adattano alla larghezza della pagina.',
    avvio: 'startOffice',
  },
  // scorciatoie per mestiere: aprono uno strumento già impostato
  tavola: {
    title: 'Stampa una tavola grande',
    short: 'Stampa tavola',
    icon: 'poster',
    hue: '#0E9F6E',
    accept: '.pdf,application/pdf',
    multiple: false,
    alias: 'impagina',
    desc: 'Una tavola A0, A1 o A2 stampata in scala reale su fogli A4 o A3, con le parti che si sovrappongono per incollarle, i crocini e il numero di ogni foglio. Oppure ridotta su un solo foglio.',
    avvio: 'startImpagina',
    opz: { mode: 'poster' },
  },
};

// descrizioni brevi per le schede compatte
export const SHORT_DESC = {
  estrattoconto: 'Movimenti del conto in Excel, con verifica dei saldi',
  f24: 'F24, CU, 730, Redditi, IRAP, IVA in Excel',
  visure: 'Visure camerali e catastali in dati',
  laboratorio: 'Referti in tabella, valori fuori intervallo evidenziati',
  incassi: 'Quali fatture sono state davvero pagate',
  autentica: 'Il PDF è stato modificato?',
  dividizip: 'Crea ZIP da file e cartelle, dividili sotto un peso, estrai i file',
  passa: 'Chat e file con lo studio, anche dal telefono',
  leggicontratto: 'Clausole a rischio prima di firmare',
  daticontratto: 'Parti, date, importi, scadenze, foro: tutti i dati',
  vendite: 'Mappa dei clienti e statistiche dalle fatture',
  contratto: 'Locazione e comodato guidati',
  rilevaai: 'Prove di testo AI e passaggi copiati',
  qrsepa: 'Il QR per pagare con bonifico',
  conforme: 'Dicitura di conformità, poi la firma',
  misure: 'Distanze e superfici in scala',
  conta: 'Parole, caratteri, cartelle',
  tesi: 'Modello Word e controllo del PDF',
  vettoriale: 'Timbri e loghi in SVG e PNG trasparente',
  tavola: 'A0/A1 su fogli A4 o A3',
  officepdf: 'Word, Excel, PowerPoint e testi in PDF',
  filigrana: 'Scritta o logo su tutte le pagine',
  pdftesto: 'Testo e pagina web dal PDF',
  annota: 'Evidenzia, note e commenti',
  raccogli: 'Un documento con le sole parti evidenziate',
  pdfppt: 'Una diapositiva per pagina',
  unisci: 'Più PDF e immagini in un solo documento',
  immagini: 'Foto e scansioni in un PDF ordinato',
  dividi: 'Separa pagine o intervalli in più file',
  comprimi: 'Riduci il peso mantenendo la qualità',
  modifica: 'Riscrivi il testo, aggiungi immagini e firme',
  ruota: 'Raddrizza pagine singole o tutte',
  ordina: 'Riordina, aggiungi pagine bianche, elimina',
  numeri: 'Numerazione, intestazione e piè di pagina',
  ocr: 'Rendi ricercabili scansioni e foto',
  word: 'Documento Word modificabile',
  pdfa: 'PDF/A per PEC, Agenzia e conservazione',
  verificapdfa: 'Controlla se un PDF/A è davvero valido',
  moduli: 'Compila moduli, anche senza campi',
  firme: 'Apri i .p7m e verifica le firme',
  xbrl: 'Bilancio leggibile in PDF, CSV ed Excel',
  excel: 'Tabelle in Excel con numeri veri',
  fatture: 'XML e P7M in PDF, prestazioni in Excel',
  oscura: 'Elimina per sempre dati sensibili',
  estrai: 'Codici, importi, date e controparti in Excel',
  immaginipdf: 'Pagine in JPG o PNG, foto e allegati contenuti',
  impagina: 'Formato A4, più pagine per foglio, libretto',
  proteggi: 'Password AES 256, limiti di stampa e copia',
  migliora: 'Foto e scansioni nitide, dritte e leggere',
  confronta: 'Differenze tra versioni, evidenziate',
  assistente: 'PEC, portali, stampa: i passaggi li faccio io',
  analisi: 'Indici, flussi, valore e diagnosi dal bilancio',
};

export const FISCAL_GROUP = 'Fisco e firme digitali';

export const GROUPS = [
  ['Prepara e invia', ['assistente', 'passa', 'dividizip']],
  ['Modifica e proteggi', ['modifica', 'annota', 'moduli', 'oscura', 'numeri', 'filigrana', 'proteggi']],
  ['Pagine', ['ordina', 'ruota', 'unisci', 'dividi', 'impagina']],
  ['Converti e ottimizza', ['word', 'excel', 'officepdf', 'ocr', 'migliora', 'pdfa', 'verificapdfa', 'comprimi', 'immagini', 'immaginipdf', 'vettoriale']],
  ['Analizza e confronta', ['analisi', 'raccogli', 'estrai', 'confronta', 'autentica', 'rilevaai', 'misure', 'conta']],
  [
    FISCAL_GROUP,
    ['fatture', 'vendite', 'incassi', 'firme', 'xbrl', 'contratto', 'leggicontratto', 'daticontratto'],
    'Fatture elettroniche, incassi, file firmati .p7m, bilanci XBRL, contratti di affitto, controllo e dati dei contratti',
  ],
];

/* ---------- famiglie: strumenti simili o complementari stanno in una scheda sola ----------
   In home compare solo il primo; gli altri sono a un clic sotto di lui e, dentro, nelle linguette in alto
   (il documento aperto passa da una all'altra). Indirizzi, ricerca, ricette e passaggi restano quelli di sempre. */
const FAMILIES = [
  ['ordina', 'Pagine', ['ordina', 'ruota', 'dividi', 'impagina']],
  ['word', 'Converti il PDF', ['word', 'excel', 'pdfppt', 'pdftesto', 'immaginipdf']],
  ['pdfa', 'PDF/A', ['pdfa', 'verificapdfa']],
  ['analisi', 'Bilancio', ['analisi', 'xbrl']],
  ['firme', 'File firmati', ['firme', 'conforme']],
  ['estrai', 'Dati dai documenti', ['estrai', 'estrattoconto', 'f24', 'visure', 'laboratorio']],
  ['fatture', 'Fatture', ['fatture', 'qrsepa']],
  ['conta', 'Testi', ['conta', 'tesi']],
];

export const FAM_LABEL = {
  pdfppt: 'PowerPoint',
  pdftesto: 'Testo',
  ordina: 'Organizza',
  ruota: 'Ruota',
  dividi: 'Dividi',
  impagina: 'Impagina',
  word: 'Word',
  excel: 'Excel',
  immaginipdf: 'Immagini',
  pdfa: 'Converti',
  verificapdfa: 'Verifica',
  analisi: 'Analisi',
  xbrl: 'XBRL in PDF ed Excel',
  firma: 'Firma',
  firme: 'Verifica e apri .p7m',
  conforme: 'Copia conforme',
  estrai: 'Dati',
  estrattoconto: 'Estratto conto',
  f24: 'F24 e dichiarazioni',
  visure: 'Visure',
  laboratorio: 'Esami',
  fatture: 'Fatture elettroniche',
  qrsepa: 'QR di pagamento',
  conta: 'Conta parole',
  tesi: 'Tesi',
};

export const FAM_OF = {};
FAMILIES.forEach(([head, name, ids]) =>
  ids.forEach(id => {
    FAM_OF[id] = { head, name, ids };
  }),
);
