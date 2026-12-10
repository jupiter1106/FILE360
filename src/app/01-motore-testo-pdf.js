import { Brand, Busy, Errors, Jobs, Moduli, OPEN_MODALS, PdfJs, Stato, cameraButton, carica, closeAllModals, codedError, fmtSize, iconBtn, isImage, isPdf, modal, plural, segnala, toast, toastActions, warmLibs } from './00-avvio.js';
import { Cmd, Favs, Recents } from './02-preferiti-recenti-e-command.js';
import { Installa } from './02b-installa.js';
import { Ads, Counter, Flow, Projects, Resume } from './15-anteprima-documento-attivo-progetti.js';
import { Activity, Cloud, Ricette } from './16-firma-digitale-pades-con.js';
import { Novita } from './17-novita.js';
import { Scoperta } from './17b-scoperta.js';
import { Orbita } from './18-orbita.js';
import { Apri } from './22-apri.js';
import { $, CAN_PICK_DIR, IMG_ACCEPT, IS_ARTIFACT, IS_IOS, IS_SITE, IS_TOUCH, PAGES, SITE_BASE, h, ic } from './fondamenta.js';
import { BgFlow, UX } from '../ux.js';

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
      ['shield', 'I file non vengono caricati', 'Ogni operazione avviene nel browser che stai usando, su computer o telefono. Nessun server riceve i documenti: puoi lavorare anche su contratti, buste paga e dati sanitari.'],
      ['layers', 'Un documento, tanti strumenti', 'Apri un PDF una volta e passa da uno strumento all’altro: modifichi, riordini, comprimi e converti mantenendo ogni versione, con la possibilità di tornare indietro.'],
      ['seal', 'Anche i formati del Fisco', 'Fatture elettroniche XML e P7M, bilanci XBRL, PDF/A per PEC e processo telematico: i file di tutti i giorni di chi lavora con la pubblica amministrazione.'],
    ],
    faq: [
      ['file360 è davvero gratis?', 'Sì: tutti gli strumenti sono gratuiti e senza limiti di file o di utilizzo, senza registrazione.'],
      ['I miei documenti vengono caricati su un server?', 'No. file360 elabora i file direttamente nel browser, senza inviarli a un server. Per questo puoi usarlo anche con documenti riservati.'],
      ['Serve registrarsi o installare qualcosa?', 'No. Basta aprire la pagina dal browser, su computer, tablet o telefono. Non servono account né programmi da installare.'],
      ['Quali browser sono supportati?', 'Le versioni recenti di Chrome, Edge, Firefox e Safari, su Windows, macOS, Linux, Android e iPhone.'],
      ['Posso usare lo stesso documento con più strumenti?', 'Sì. Il PDF che apri diventa il documento attivo: puoi modificarlo, riordinarne le pagine, comprimerlo e convertirlo senza ricaricarlo, e scaricare la versione finale quando hai finito.'],
      ['Quali strumenti ci sono per commercialisti e studi?', 'Visualizzatore di fatture elettroniche XML e P7M con registro in Excel, apertura dei file firmati .p7m con verifica della firma, bilanci XBRL in PDF ed Excel e conversione in PDF/A.'],
      ['Che cosa conta il contatore dei documenti?', 'Solo quanti file vengono aperti: il sito invia un numero, senza nomi, contenuti o dati personali. I documenti restano nel tuo browser.', 'site'],
      ['Funziona con le scansioni?', 'Sì. Il riconoscimento del testo (OCR) rende ricercabili e copiabili le scansioni e le foto dei documenti, e permette di convertirle in Word o in Excel e di oscurarne i dati personali.'],
    ],
  };
  const P = {
    unisci: {
      slug: 'unire-pdf', title: 'Unire PDF online gratis, anche con immagini',
      desc: 'Unisci più PDF e immagini in un unico file, nell’ordine che vuoi. Gratis e senza limiti, senza registrazione né upload su server. Trascina i file e inizia.',
      h1: 'Unisci PDF', h2: 'Come unire due o più PDF in un unico file', rel: ["comprimi", "ordina", "numeri"],
    },
    immagini: {
      slug: 'jpg-in-pdf', title: 'JPG in PDF: converti foto, PNG e HEIC gratis',
      desc: 'Trasforma foto JPG, PNG e HEIC dell’iPhone in un PDF ordinato, con formato pagina e margini a scelta. Gratis e senza limiti. Scegli le foto e crea il PDF.',
      h1: 'JPG in PDF', h2: 'Come trasformare foto e immagini in un PDF', rel: ["unisci", "comprimi", "ocr"],
    },
    dividi: {
      slug: 'dividere-pdf', title: 'Dividere PDF ed estrarre pagine gratis',
      desc: 'Dividi un PDF in più file: ogni pagina, ogni N pagine, per intervalli, o estrai solo le pagine che ti servono. Gratis e senza limiti. Prova ora.',
      h1: 'Dividi PDF', h2: 'Come dividere un PDF o estrarre solo alcune pagine', rel: ["ordina", "unisci"],
    },
    comprimi: {
      slug: 'comprimere-pdf', title: 'Comprimere PDF: riduci la dimensione gratis',
      desc: 'Riduci il peso dei PDF per email, PEC e portali con 4 livelli di compressione e confronta il peso prima e dopo. Gratis e senza limiti. Prova ora.',
      h1: 'Comprimi PDF', h2: 'Come ridurre la dimensione di un PDF per email e PEC', rel: ["pdfa", "dividi", "unisci"],
    },
    modifica: {
      slug: 'modificare-pdf', title: 'Modificare PDF online gratis: testo e firma',
      desc: 'Correggi il testo di un PDF come in Word, aggiungi testo, immagini, firma ed evidenziazioni. Editor gratis e senza limiti, senza account. Apri il PDF.',
      h1: 'Modifica PDF', h2: 'Come modificare il testo di un PDF e aggiungere una firma', rel: ["moduli", "oscura", "word"],
    },
    ruota: {
      slug: 'ruotare-pdf', title: 'Ruotare PDF: gira le pagine e salva gratis',
      desc: 'Ruota una pagina, quelle selezionate o tutto il PDF e salvalo nel verso giusto, senza perdere qualità. Gratis e senza limiti. Apri il PDF e ruotalo.',
      h1: 'Ruota PDF', h2: 'Come ruotare un PDF e salvarlo nel verso giusto', rel: ["ordina", "ocr"],
    },
    ordina: {
      slug: 'eliminare-pagine-pdf', title: 'Eliminare pagine PDF e riordinarle gratis',
      desc: 'Elimina le pagine che non servono, riordinale trascinandole, duplicale o aggiungi pagine bianche. Gratis e senza limiti, senza registrazione. Apri il PDF.',
      h1: 'Elimina e riordina pagine PDF', h2: 'Come eliminare, spostare e aggiungere pagine in un PDF', rel: ["dividi", "unisci", "ruota"],
    },
    numeri: {
      slug: 'numerare-pagine-pdf', title: 'Numerare pagine PDF online gratis',
      desc: 'Aggiungi i numeri di pagina a un PDF («Pagina 1 di 12», «Pag. 1»), intestazione e piè di pagina, con anteprima dal vivo. Gratis e senza limiti. Prova ora.',
      h1: 'Numera pagine PDF', h2: 'Come inserire i numeri di pagina in un PDF', rel: ["unisci", "pdfa"],
    },
    ocr: {
      slug: 'ocr-pdf', title: 'OCR PDF gratis: scansioni ricercabili',
      desc: 'Riconosci il testo di PDF scansionati e foto: il documento diventa ricercabile e copiabile, con correzione dell’italiano. Gratis e senza limiti. Prova ora.',
      h1: 'OCR PDF', h2: 'Come rendere ricercabile un PDF scansionato', rel: ["word", "excel", "oscura"],
    },
    word: {
      slug: 'pdf-in-word', title: 'PDF in Word gratis: convertire in DOCX',
      desc: 'Converti PDF e scansioni in un Word modificabile, con tabelle, stili e immagini al loro posto. Gratis e senza limiti, senza registrazione. Prova ora.',
      h1: 'PDF in Word', h2: 'Come convertire un PDF in Word modificabile', rel: ["ocr", "excel"],
    },
    pdfa: {
      slug: 'pdf-in-pdf-a', title: 'Convertire PDF in PDF/A gratis (1b e 2b)',
      desc: 'Crea PDF/A-1b o PDF/A-2b per Registro imprese, PEC, processo telematico e conservazione, con verifica di conformità. Gratis e senza limiti. Converti ora.',
      h1: 'Converti PDF in PDF/A', h2: 'Come trasformare un PDF in PDF/A-1b o PDF/A-2b', rel: ["verificapdfa", "comprimi", "firme"],
    },
    moduli: {
      slug: 'pdf-compilabile', title: 'PDF compilabile: crea e compila moduli gratis',
      desc: 'Compila un modulo PDF o rendilo compilabile: caselle e campi vengono riconosciuti da soli, anche nelle scansioni. Gratis e senza limiti. Apri il modulo.',
      h1: 'Compila un PDF o rendilo compilabile', h2: 'Come compilare un modulo PDF o renderlo compilabile', rel: ["modifica", "pdfa"],
    },
    firme: {
      slug: 'aprire-file-p7m', title: 'Aprire file P7M e verificare la firma gratis',
      desc: 'Apri i file .p7m (anche .tsd e .m7m), estrai il PDF e verifica chi ha firmato e quando. Senza programmi di firma, gratis e senza limiti. Trascina il file.',
      h1: 'Apri file P7M e verifica la firma', h2: 'Come aprire un file P7M e convertirlo in PDF', rel: ["fatture", "pdfa", "xbrl"],
    },
    xbrl: {
      slug: 'bilancio-xbrl-in-pdf', title: 'Bilancio XBRL in PDF ed Excel: aprilo gratis',
      desc: 'Apri il bilancio XBRL (anche .xbrl.p7m) e ottieni un PDF leggibile con stato patrimoniale, conto economico e nota integrativa, più Excel e CSV. Gratis.',
      h1: 'Bilancio XBRL in PDF ed Excel', h2: 'Come aprire e leggere un bilancio XBRL', rel: ["firme", "fatture", "excel"],
    },
    excel: {
      slug: 'pdf-in-excel', title: 'PDF in Excel gratis: tabelle e importi',
      desc: 'Estrai le tabelle di un PDF in Excel: colonne riconosciute anche senza linee, importi e date come numeri, scansioni lette con l’OCR. Gratis e senza limiti.',
      h1: 'PDF in Excel', h2: 'Come convertire un PDF in Excel mantenendo le tabelle', rel: ["ocr", "word"],
    },
    fatture: {
      slug: 'fattura-elettronica-pdf', title: 'Fattura elettronica XML e P7M in PDF gratis',
      desc: 'Visualizza e converti in PDF le fatture elettroniche XML e P7M, anche ZIP del cassetto fiscale o cartelle intere. Registro in Excel. Gratis e senza limiti.',
      h1: 'Visualizzatore fatture elettroniche', h2: 'Come aprire una fattura elettronica XML e convertirla in PDF', rel: ["firme", "pdfa", "unisci"],
    },
    assistente: {
      slug: 'preparare-pdf-pec-portali', title: 'Preparare un PDF per PEC, portali e stampa',
      desc: 'Dici cosa ti serve (PEC, portale con limite di peso, stampa, archivio) e file360 sceglie i passaggi: raddrizza, comprime, rende ricercabile, converte in PDF/A.',
      h1: 'Prepara il file', h2: 'Come preparare un PDF per PEC, portali e stampa in un passaggio', rel: ['comprimi', 'pdfa', 'ocr'],
    },
    immaginipdf: {
      slug: 'pdf-in-jpg', title: 'PDF in JPG e PNG: pagine e immagini contenute',
      desc: 'Converti le pagine di un PDF in JPG, PNG, WebP o TIFF alla risoluzione che vuoi, oppure estrai le foto, il testo e gli allegati contenuti nel PDF. Gratis.',
      h1: 'PDF in immagini', h2: 'Come trasformare un PDF in immagini JPG o PNG', rel: ['immagini', 'comprimi', 'dividi'],
    },
    impagina: {
      slug: 'impaginare-pdf', title: 'Impaginare PDF: A4, più pagine per foglio, libretto',
      desc: 'Porta tutte le pagine in A4, metti 2, 4 o 9 pagine per foglio, crea un libretto da piegare, aggiungi o togli margini, dividi le scansioni a doppia pagina. Gratis.',
      h1: 'Impagina PDF', h2: 'Come cambiare formato e impaginazione delle pagine di un PDF', rel: ['ordina', 'numeri', 'dividi'],
    },
    proteggi: {
      slug: 'proteggere-pdf-password', title: 'Proteggere un PDF con password o sbloccarlo',
      desc: 'Metti una password al PDF con cifratura AES a 256 bit, limita stampa e copia, oppure togli password e limiti da un PDF di cui conosci la password. Gratis.',
      h1: 'Proteggi e sblocca', h2: 'Come proteggere un PDF con password o togliere la protezione', rel: ['firme', 'oscura', 'comprimi'],
    },
    migliora: {
      slug: 'migliorare-scansioni-foto', title: 'Migliorare scansioni e foto di documenti',
      desc: 'Rendi nitide e leggibili le foto dei documenti: taglio automatico dei bordi, prospettiva raddrizzata, ombre tolte, bianco e nero o colore. Con confronto prima e dopo.',
      h1: 'Migliora scansioni e foto', h2: 'Come migliorare la foto o la scansione di un documento', rel: ['ocr', 'comprimi', 'immagini'],
    },
    estrai: {
      slug: 'estrarre-dati-documenti', title: 'Estrarre dati da PDF e scansioni in Excel',
      desc: 'Trova da soli i dati chiave di uno o più documenti, anche scansioni: tipo, data, numero, importi, codici fiscali, partite IVA, IBAN, CIG, CUP, PEC. In Excel, Word o PDF.',
      h1: 'Estrai i dati', h2: 'Come estrarre i dati principali da tanti documenti', rel: ['excel', 'ocr', 'confronta'],
    },
    verificapdfa: {
      slug: 'verifica-pdf-a', title: 'Verificare se un PDF è PDF/A valido (validatore gratis)',
      desc: 'Controlla se un PDF è davvero PDF/A-1b, 2b, 2u, 3b o livello A secondo la norma ISO 19005: font, colori, metadati, trasparenze. Rapporto in PDF o Word, gratis.',
      h1: 'Verifica PDF/A', h2: 'Come controllare se un PDF/A è valido', rel: ['pdfa', 'firme', 'comprimi'],
    },
    analisi: {
      slug: 'analisi-di-bilancio', title: 'Analisi di bilancio gratis: indici, flussi e valore dell’azienda',
      desc: 'Dal bilancio XBRL o PDF un’analisi chiara: riclassificati, indici, rendiconto finanziario, valore stimato dell’azienda e che cosa pesa di più sul risultato. Relazione in PDF, Word ed Excel.',
      h1: 'Analisi di bilancio', h2: 'Come analizzare un bilancio e stimare il valore di un’azienda', rel: ['xbrl', 'excel', 'confronta'],
    },
    confronta: {
      slug: 'confrontare-pdf', title: 'Confrontare due PDF e trovare le differenze',
      desc: 'Confronta due o più versioni di un documento, anche scansioni: aggiunte, eliminazioni e modifiche evidenziate parola per parola, importi e date cambiati in primo piano.',
      h1: 'Confronta PDF', h2: 'Come confrontare due versioni di un PDF', rel: ['estrai', 'modifica', 'ocr'],
    },
    oscura: {
      slug: 'oscurare-pdf', title: 'Oscurare PDF: anonimizza i dati sensibili',
      desc: 'Oscura per sempre nomi, codici fiscali, IBAN e indirizzi in un PDF: vengono trovati da soli, anche nelle scansioni. Gratis e senza limiti. Apri il PDF.',
      h1: 'Oscura PDF', h2: 'Come oscurare parti di un PDF in modo definitivo', rel: ["ocr", "pdfa", "comprimi"],
    },
    estrattoconto: {
      slug: 'estratto-conto-in-excel', title: 'Estratto conto PDF in Excel, con verifica dei saldi',
      desc: 'Trasforma gli estratti conto in PDF, anche scansioni, in un foglio Excel con data, valuta, descrizione, entrate, uscite e saldo. Gratis, senza upload su server.',
      h1: 'Estratto conto in Excel', h2: 'Come portare i movimenti del conto corrente in Excel', rel: ["excel", "f24", "ocr"],
    },
    f24: {
      slug: 'f24-dichiarazioni-in-excel', title: 'F24, CU, 730 e Redditi in Excel: codici tributo e importi',
      desc: 'Estrai codici tributo, righi e importi da F24, CU, 730, Redditi, IRAP e IVA in PDF, anche scansioni, in un foglio Excel con il riepilogo. Gratis e senza upload.',
      h1: 'F24 e dichiarazioni in Excel', h2: 'Come portare F24 e dichiarazioni dei redditi in Excel', rel: ["estrattoconto", "excel", "fatture"],
    },
    visure: {
      slug: 'visure-camerali-catastali-dati', title: 'Visure camerali e catastali: dati in Excel',
      desc: 'Ricava dai PDF delle visure camerali denominazione, codice fiscale, REA, PEC, ATECO e amministratori; dalle catastali foglio, particella, rendita e valore IMU.',
      h1: 'Visure camerali e catastali in dati', h2: 'Come ricavare i dati da una visura camerale o catastale', rel: ["excel", "estrattoconto", "ocr"],
    },
    laboratorio: {
      slug: 'esami-laboratorio-tabella', title: 'Esami del sangue in tabella: confronta i referti nel tempo',
      desc: 'Metti in tabella i valori dei referti di laboratorio, con unità e intervalli di riferimento, e confronta più esami nel tempo. Nessun dato sanitario esce dal dispositivo.',
      h1: 'Esami di laboratorio in tabella', h2: 'Come mettere in tabella e confrontare gli esami del sangue', rel: ["excel", "ocr", "oscura"],
    },
    qrsepa: {
      slug: 'qr-pagamento-sepa', title: 'QR di pagamento SEPA per bonifico, anche dalla fattura',
      desc: 'Crea il codice QR per pagare con bonifico (standard EPC): con l’app della banca si compilano IBAN, beneficiario, importo e causale. Dalla fattura XML o a mano.',
      h1: 'QR di pagamento SEPA', h2: 'Come creare un QR code per ricevere un bonifico', rel: ["fatture", "conforme", "numeri"],
    },
    conforme: {
      slug: 'copia-conforme-pdf', title: 'Copia conforme all’originale: dicitura sul PDF',
      desc: 'Aggiungi al PDF la dicitura di conformità all’originale, con luogo, data, nome e impronta del file, in calce, su ogni pagina o su un foglio a parte. Gratis.',
      h1: 'Copia conforme', h2: 'Come aggiungere l’attestazione di conformità a un PDF', rel: ["pdfa", "firme", "numeri"],
    },
    misure: {
      slug: 'misurare-pdf-in-scala', title: 'Misurare distanze e superfici su un PDF in scala',
      desc: 'Misura distanze, percorsi, superfici e angoli su tavole e planimetrie in PDF: imposta la scala o tarala su una quota nota. Misure salvate nel PDF e in Excel.',
      h1: 'Misure in scala sul PDF', h2: 'Come misurare una planimetria in PDF', rel: ["tavola", "modifica", "impagina"],
    },
    conta: {
      slug: 'contare-parole-caratteri', title: 'Conta parole e caratteri di PDF e Word, con le cartelle',
      desc: 'Conta parole, caratteri con e senza spazi, cartelle editoriali da 1.800 battute, frasi e paragrafi di PDF, Word e testi incollati. Gratis e senza upload.',
      h1: 'Conta parole e caratteri', h2: 'Come contare le parole e i caratteri di un documento', rel: ["tesi", "word", "ocr"],
    },
    tesi: {
      slug: 'tesi-modello-controllo', title: 'Tesi di laurea: modello Word e controllo del PDF finale',
      desc: 'Scarica il modello Word per la tesi (frontespizio, indice, margini, interlinea, numeri di pagina) e controlla il PDF finale: margini, carattere, pagine e PDF/A.',
      h1: 'Tesi: modello e controllo', h2: 'Come impaginare la tesi e controllare il PDF da consegnare', rel: ["pdfa", "conta", "word"],
    },
    vettoriale: {
      slug: 'immagine-in-svg', title: 'Timbro o logo da foto a SVG vettoriale e PNG trasparente',
      desc: 'Trasforma la foto di un timbro, di un logo o di una firma in un disegno vettoriale pulito: SVG o PNG senza sfondo, con colore e spessore regolabili. Gratis.',
      h1: 'Immagine in SVG', h2: 'Come trasformare un timbro o un logo in SVG', rel: ["modifica", "immagini", "migliora"],
    },
    tavola: {
      slug: 'stampare-tavola-grande-a4', title: 'Stampare una tavola A0 o A1 su fogli A4 o A3, in scala',
      desc: 'Stampa una tavola A0, A1 o A2 in scala reale su fogli A4 o A3, con le parti sovrapposte per incollarli, i crocini e il numero di ogni foglio. Gratis e senza upload.',
      h1: 'Stampa una tavola grande', h2: 'Come stampare un PDF grande su più fogli A4', rel: ["misure", "impagina", "dividi"],
    },
    officepdf: {
      slug: 'word-excel-in-pdf', title: 'Word, Excel e PowerPoint in PDF, gratis e senza upload',
      desc: 'Converti documenti Word (.docx), fogli Excel (.xlsx), presentazioni PowerPoint (.pptx), testi e pagine HTML in PDF nel browser: titoli, tabelle, immagini e numeri di pagina al loro posto.',
      h1: 'Word, Excel e PowerPoint in PDF', h2: 'Come trasformare un documento Word, un foglio Excel o una presentazione in PDF', rel: ["unisci", "pdfa", "comprimi"],
    },
    filigrana: {
      slug: 'filigrana-pdf', title: 'Filigrana su PDF: scritta o logo su ogni pagina',
      desc: 'Aggiungi una filigrana a un PDF: «COPIA», «BOZZA» o il tuo logo, in diagonale, al centro, in basso o ripetuta, su tutte le pagine o solo su alcune. Gratis e senza upload.',
      h1: 'Filigrana PDF', h2: 'Come aggiungere una filigrana a un PDF', rel: ["numeri", "proteggi", "modifica"],
    },
    pdftesto: {
      slug: 'pdf-in-testo', title: 'PDF in testo e HTML: estrai il testo, anche dalle scansioni',
      desc: 'Estrai il testo di un PDF nell’ordine di lettura, anche dalle scansioni con l’OCR: file .txt e pagina web .html con titoli e paragrafi. Gratis e senza upload.',
      h1: 'PDF in testo e HTML', h2: 'Come estrarre il testo da un PDF', rel: ["ocr", "word", "conta"],
    },
    pdfppt: {
      slug: 'pdf-in-powerpoint', title: 'PDF in PowerPoint modificabile, anche da scansione, gratis',
      desc: 'Trasforma un PDF in una presentazione PowerPoint (.pptx) con il testo modificabile: carattere, dimensione, colore e posizione dell’originale. Anche dalle scansioni. Senza upload.',
      h1: 'PDF in PowerPoint', h2: 'Come trasformare un PDF in una presentazione modificabile', rel: ["officepdf", "immaginipdf", "word"],
    },
    annota: {
      slug: 'commentare-pdf', title: 'Commentare un PDF: evidenzia, note e commenti, gratis',
      desc: 'Evidenzia, sottolinea e barra il testo di un PDF, aggiungi note e commenti con il tuo nome: si leggono in Acrobat, Anteprima e nei browser. Senza upload.',
      h1: 'Commenti e note sul PDF', h2: 'Come evidenziare e commentare un PDF', rel: ["modifica", "confronta", "unisci"],
    },
    contratto: {
      slug: 'contratto-affitto-comodato', title: 'Contratto di affitto e comodato gratuito: compilazione guidata, PDF e Word',
      desc: 'Contratto di locazione 4+4, 3+2 a canone concordato, transitorio, per studenti, a uso negozio o ufficio, uso foresteria, box auto, affitto di terreni agricoli e comodato d’uso gratuito: compilazione guidata, clausole a scelta, testo modificabile, PDF e Word. Senza upload.',
      h1: 'Contratto di affitto e comodato', h2: 'Come scrivere un contratto di affitto o di comodato', rel: ["visure", "firme", "modifica"],
    },
    passa: {
      slug: 'passa-file', title: 'Invia file dal telefono al computer e viceversa: diretto, cifrato, senza cloud',
      desc: 'Passa foto, documenti e file di ogni dimensione tra telefono e computer inquadrando un QR: collegamento diretto sulla tua rete, cifrato, senza app, account, cloud né cavi. Funziona tra iPhone, Android, Windows e Mac. Ogni file arriva con l’impronta verificata.',
      h1: 'Invia file tra telefono, computer e colleghi', h2: 'Come passare un file dal telefono al computer senza cavo né cloud', rel: ["immagini", "migliora", "comprimi"],
    },
    leggicontratto: {
      slug: 'analisi-contratto-clausole', title: 'Analisi di un contratto ricevuto: clausole vessatorie e illegittime prima di firmare',
      desc: 'Carica il contratto da firmare (PDF anche scansionato, Word o testo): deposito oltre tre mensilità, durata sotto il minimo, foro sbagliato, recesso escluso, spese straordinarie all’inquilino, rinnovo tacito, penali, modifiche unilaterali, clausole senza doppia firma. Frase esatta, norma e modifica da chiedere. Senza upload.',
      h1: 'Analisi di un contratto ricevuto', h2: 'Come controllare un contratto prima di firmarlo', rel: ["contratto", "confronta", "oscura"],
    },
    dividizip: {
      slug: 'dividere-file-zip', title: 'Creare, dividere ed estrarre file ZIP, anche con password',
      desc: 'Metti una cartella o dei file in uno ZIP, o in più ZIP sotto il peso che scegli (per esempio 30 MB per la PEC). Dividi uno ZIP grande, anche di centinaia di MB, in ZIP che si aprono da soli. Estrai i file, anche da ZIP protetti con AES. Password AES-256 facoltativa. Gratis, nel browser, senza caricare i file.',
      h1: 'Creare, dividere ed estrarre ZIP', h2: 'Come creare, dividere o aprire uno ZIP', rel: ['comprimi', 'passa', 'unisci'],
    },
    autentica: {
      slug: 'verifica-autenticita-pdf', title: 'Verifica di autenticità di un PDF: il documento è stato modificato?',
      desc: 'Controlla se un PDF ricevuto (fattura, contratto, certificato, estratto conto) è stato modificato dopo la creazione: versioni precedenti rimaste nel file e che cosa è cambiato, testo cambiato dopo la firma digitale, date e programmi dei metadati, cifre in un carattere diverso, testo nascosto, coperture bianche sulle scansioni. Senza upload.',
      h1: 'Verifica di autenticità di un PDF', h2: 'Come capire se un PDF è stato modificato', rel: ["firme", "confronta", "verificapdfa"],
    },
    incassi: {
      slug: 'incassi-estratto-conto-fatture', title: 'Incassi e pagamenti veri: estratto conto abbinato alle fatture, scaduti e solleciti',
      desc: 'Carica l’estratto conto (PDF anche scansionato o CSV dell’home banking) e le fatture emesse e ricevute: quali fatture sono state davvero incassate o pagate, quando e con quanto ritardo, quali sono scadute, il sollecito già scritto, i movimenti senza fattura. Senza upload.',
      h1: 'Incassi e pagamenti veri', h2: 'Come sapere quali fatture sono state davvero pagate', rel: ["vendite", "estrattoconto", "fatture"],
    },
    vendite: {
      slug: 'analisi-vendite-fatture', title: 'Analisi di vendite e acquisti dalle fatture elettroniche: clienti, fornitori, mappa e statistiche',
      desc: 'Carica le fatture emesse e ricevute (XML, P7M, ZIP del cassetto fiscale o PDF): mappa dei clienti fino al civico, chi sono e che cosa comprano, fornitori e rincari, vendite meno acquisti, cassa prevista, IVA stimata, stima dei prossimi mesi ed Excel. Senza upload.',
      h1: 'Analisi di vendite e acquisti', h2: 'Come analizzare vendite e acquisti partendo dalle fatture', rel: ["fatture", "excel", "f24"],
    },
    rilevaai: {
      slug: 'rilevatore-testo-ai', title: 'Rilevatore di testo AI e antiplagio: Claude, ChatGPT, Gemini, senza upload',
      desc: 'Verifica se un compito, una tesina o un documento è stato scritto con Claude (Haiku, Sonnet, Opus): modello statistico dello stile, passaggi evidenziati, prove nei file Word, PowerPoint, Excel e PDF, residui di chat, testo nascosto, passaggi identici. Tutto sul tuo dispositivo.',
      h1: 'Testo scritto con l’AI?', h2: 'Come verificare se un testo è stato scritto con l’AI', rel: ["confronta", "conta", "oscura"],
    },
  };
  const BY_SLUG = Object.fromEntries(Object.entries(P).map(([id, p]) => [p.slug, id]));
  const slug = id => (P[id] || {}).slug || id;
  const idFromSlug = s => BY_SLUG[s] || (P[s] || (typeof TOOLS !== 'undefined' && TOOLS[s]) ? s : '');
  const meta = id => P[id] ? { title: P[id].title + ' · ' + NAME, desc: P[id].desc } : { title: HOME.title, desc: HOME.desc };
  return { NAME, HOME, P, slug, idFromSlug, meta };
})();

/* =====================================================================
   App shell: tool registry, routing, home, dropzone
   ===================================================================== */
// registro degli strumenti: «avvio» è il nome della funzione che costruisce lo strumento (openTool la chiede a carica, che
// scarica ed esegue il suo codice solo allora), chiamata con (stage, files, t, opz)
export const TOOLS = {
  unisci:   { title: 'Unisci PDF', short: 'Unisci', icon: 'merge', hue: '#7C5CFC', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Combina più PDF (e immagini) in un unico documento, nell’ordine che preferisci.', avvio: 'startMerge' },
  immagini: { title: 'Immagini in PDF', short: 'Immagini in PDF', icon: 'photo', hue: '#DB2777', accept: IMG_ACCEPT, multiple: true, pdfIn: false,
              desc: 'Converti foto e scansioni (JPG, PNG, HEIC, TIFF, WebP…) in PDF, con formato e margini a scelta.', avvio: 'startImages' },
  dividizip: { title: 'ZIP: crea, dividi, estrai', short: 'ZIP', icon: 'zip', hue: '#0D9488', accept: '', multiple: true, anyFile: true, folder: true, folderFirst: true, noCamera: true, pdfIn: false, chain: false,
              dzTitle: 'Trascina qui una cartella, dei file o uno ZIP', dzText: 'Cartella o file diventano uno ZIP (o più ZIP sotto il peso che scegli, per esempio 30 MB), anche con password. Uno ZIP grande, anche di centinaia di MB, si divide o si apre per estrarre i file. Tutto resta sul tuo dispositivo.',
              desc: 'Crea uno ZIP da file o cartelle, oppure più ZIP sotto un peso (ognuno si apre da solo, niente volumi da ricomporre). Dividi uno ZIP grande senza ricomprimerlo. Estrai i file, anche da ZIP protetti con AES che Windows e Mac non aprono. Password AES-256 facoltativa. Ogni ZIP viene controllato.', avvio: 'startDividiZip' },
  dividi:   { title: 'Dividi PDF', short: 'Dividi', icon: 'split', hue: '#1E88E5', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Separa ogni pagina, dividi ogni N pagine, per intervalli o estrai solo quelle scelte.', avvio: 'startSplit' },
  assistente: { title: 'Prepara il file per un uso', short: 'Prepara il file', icon: 'spark', hue: '#5A2BFF', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Dimmi a cosa ti serve il file (PEC, portale con limite di peso, email, stampa, archivio, invio riservato) e faccio io i passaggi giusti: guardo il documento, ti mostro il piano con il perché di ogni passo e lo eseguo. Le combinazioni che usi spesso diventano ricette.', avvio: 'startAssistente' },
  immaginipdf: { title: 'PDF in immagini', short: 'PDF in immagini', icon: 'image', hue: '#C026D3', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Ogni pagina come immagine JPG, PNG, WebP o TIFF fino a 600 dpi. Oppure estrai ciò che il PDF contiene: le foto originali senza perdita di qualità, il testo, i file allegati.', avvio: 'startToImages' },
  impagina: { title: 'Impagina PDF', short: 'Impagina', icon: 'layout', hue: '#7C3AED', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Tutte le pagine in A4 (anche scansioni e ricevute di misure diverse), 2 o 4 pagine per foglio, libretto da stampare fronte/retro, margini per rilegare o rifilati, pagine doppie divise in due.', avvio: 'startImpagina' },
  proteggi: { title: 'Proteggi e sblocca', short: 'Proteggi', icon: 'key', hue: '#B45309', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Metti una password al PDF (AES 256 bit) e scegli se si può stampare, copiare o modificare. Oppure togli password e limiti ai PDF che puoi aprire. Anche più file insieme.', avvio: 'startProteggi' },
  migliora: { title: 'Migliora scansioni e foto', short: 'Migliora', icon: 'wand', hue: '#0E9384', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Foto di documenti fatte col telefono e scansioni scure o storte: ritaglio e prospettiva corretti, ombre tolte, carta bianca, testo nitido in bianco e nero. Confronto prima/dopo e PDF leggero.', avvio: 'startMigliora' },
  comprimi: { title: 'Comprimi PDF', short: 'Comprimi', icon: 'compress', hue: '#0FA38F', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Riduci il peso dei PDF scegliendo il giusto equilibrio tra qualità e dimensione.', avvio: 'startCompress' },
  modifica: { title: 'Modifica PDF', short: 'Modifica', icon: 'edit', hue: '#F2711C', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Riscrivi il testo esistente come in Word, aggiungi testo, immagini, firma, forme ed evidenziazioni.', avvio: 'startEdit' },
  ruota:    { title: 'Ruota PDF', short: 'Ruota', icon: 'rotate', hue: '#3E63DD', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Ruota singole pagine, quelle selezionate o l’intero documento.', avvio: 'startRotate' },
  ordina:   { title: 'Organizza pagine', short: 'Organizza', icon: 'order', hue: '#E5484D', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Riordina le pagine trascinandole, aggiungi pagine bianche, duplicale o eliminale.', avvio: 'startOrder' },
  numeri:   { title: 'Numeri di pagina e intestazioni', short: 'Numeri di pagina', icon: 'hash', hue: '#A855F7', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Aggiungi numerazione, intestazione e calce con anteprima dal vivo.', avvio: 'startNumbers' },
  ocr:      { title: 'PDF OCR', short: 'OCR', icon: 'ocr', hue: '#22A06B', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Riconosci il testo di scansioni e foto: il PDF diventa ricercabile e copiabile. Anche tanti file insieme, ognuno separato.', avvio: 'startOcr' },
  word:     { title: 'PDF in Word', short: 'Word', icon: 'textedit', hue: '#2B579A', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Converti PDF e scansioni in un documento Word modificabile, con loghi e firme come immagini da riposizionare.', avvio: 'startOcr', opz: { wordMode: true } },
  pdfa:     { title: 'Converti in PDF/A', short: 'PDF/A', icon: 'pdfa', hue: '#0E7490', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Crea PDF/A-1b o PDF/A-2b validi per Agenzia delle Entrate, PEC, processo telematico e conservazione. Ogni file viene verificato con le regole della norma; quelli già conformi restano come sono.', avvio: 'startPdfa' },
  verificapdfa: { title: 'Verifica PDF/A', short: 'Verifica PDF/A', icon: 'pdfacheck', hue: '#0F766E', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Controlla se un PDF è davvero un PDF/A valido (1a, 1b, 2a, 2b, 2u, 3a, 3b, 3u): struttura, font, colori, trasparenze, metadati e allegati secondo la norma ISO 19005. Ti dico cosa non va e in quale pagina, con il rapporto in PDF o Word.', avvio: 'startPdfa', opz: { verify: true } },
  moduli:   { title: 'Compila PDF', short: 'Compila', icon: 'form', hue: '#D97706', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Scrivi nei moduli PDF: gli spazi da compilare vengono trovati da soli, anche nelle scansioni. Puoi anche renderli compilabili per chi li riceve.', avvio: 'startForms' },
  firme:    { title: 'Firme digitali e P7M', short: 'Firme', icon: 'seal', hue: '#0F766E', accept: '', multiple: true, anyFile: true,
              desc: 'Apri i file firmati .p7m (anche .tsd e .m7m): estrai il PDF e verifica chi ha firmato, quando e con quale certificato. Controlla anche le firme dentro i PDF. Anche tanti file insieme.', avvio: 'startFirme' },
  xbrl:     { title: 'XBRL in PDF, CSV ed Excel', short: 'XBRL', icon: 'xbrl', hue: '#4F46E5', accept: '.xbrl,.xml,.p7m,.zip', multiple: true, anyFile: true, dzText: 'Bilanci XBRL (.xbrl, anche firmati .xbrl.p7m) — uno o più insieme',
              desc: 'Trasforma il bilancio depositato in formato XBRL in un PDF leggibile (dati anagrafici, stato patrimoniale, conto economico, rendiconto e nota integrativa) e in CSV ed Excel con tutti i valori.', avvio: 'startXbrl' },
  excel:    { title: 'PDF in Excel', short: 'Excel', icon: 'table', hue: '#1D6F42', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Trasforma le tabelle del PDF in un foglio Excel: colonne riconosciute anche senza linee, importi e date come numeri, scansioni lette con l’OCR. Più PDF insieme: un Excel per ciascuno.', avvio: 'startExcel' },
  fatture:  { title: 'Fatture elettroniche', short: 'Fatture', icon: 'invoice', hue: '#0B7285', accept: '.xml,.p7m,.zip,.pdf', multiple: true, anyFile: true, folder: true, chain: false,
              dzText: 'Fatture XML, .xml.p7m, ZIP del cassetto fiscale o PDF nel formato del foglio di stile — anche l’intera cartella',
              resume: () => Moduli.FT?.fatture.length > 0,
              desc: 'Trasforma le fatture elettroniche (XML, P7M, ZIP) in PDF leggibili, nel layout dell’Agenzia o esteso, ed esporta le prestazioni in Excel. Legge anche i PDF delle fatture.', avvio: 'startFatture' },
  estrai:   { title: 'Estrai i dati', short: 'Estrai dati', icon: 'search', hue: '#0369A1', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Trova da solo i dati chiave di uno o più documenti (anche scansioni): tipo, data, numero, controparte, importi, codici fiscali, partite IVA, IBAN, CIG, CUP, PEC. In Excel, Word o PDF.', avvio: 'startEstrai' },
  analisi:  { title: 'Analisi di bilancio', short: 'Analisi', icon: 'chart', hue: '#0D7A5F', accept: '.xbrl,.xml,.p7m,.zip,.pdf,application/pdf,' + IMG_ACCEPT, multiple: true, anyFile: true, dzText: 'Uno o più bilanci (XBRL o PDF, anche scansionati): più anni insieme danno trend, flussi di cassa e che cosa è cambiato',
              desc: 'Dal bilancio (XBRL o PDF, anche scansionato) un’analisi chiara: stato patrimoniale e conto economico riclassificati, indici, rendiconto finanziario, valore stimato dell’azienda e una diagnosi di che cosa pesa di più, in positivo e in negativo. Relazione in PDF o Word e foglio Excel.', avvio: 'startAnalisi' },
  confronta: { title: 'Confronta PDF', short: 'Confronta', icon: 'swap', hue: '#9333EA', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              desc: 'Due o più versioni dello stesso documento, anche scansioni: aggiunte, eliminazioni e modifiche parola per parola, importi e date cambiati in primo piano. PDF con le modifiche evidenziate, rapporto in PDF o Word ed elenco in Excel.', avvio: 'startConfronta' },
  oscura:   { title: 'Oscura PDF', short: 'Oscura', icon: 'redact', hue: '#475467', accept: '.pdf,application/pdf', multiple: true,
              desc: 'Elimina in modo definitivo i dati personali: nomi, codici fiscali, IBAN, telefoni, indirizzi, email. Li trova da solo, anche nelle scansioni.', avvio: 'startRedact' },
  // servizi per professione (src/pro.js)
  estrattoconto: { title: 'Estratto conto in Excel', short: 'Estratto conto', icon: 'bank', hue: '#0F766E', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              dzText: 'Estratti conto in PDF (anche scansioni o foto) — uno o più insieme, anche di mesi diversi',
              desc: 'I movimenti del conto corrente in un foglio Excel: data, valuta, descrizione, entrate, uscite e saldo, con il tipo di operazione. Controllo automatico: saldo iniziale + movimenti = saldo finale. Più estratti insieme.', avvio: 'startDati' },
  f24:      { title: 'F24 e dichiarazioni in Excel', short: 'F24 e dichiarazioni', icon: 'receipt', hue: '#B45309', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              dzText: 'F24, CU, 730, Redditi, IRAP o IVA in PDF (anche scansioni) — tanti file insieme',
              desc: 'F24 (erario, INPS, regioni, IMU), CU, 730, Redditi, IRAP e IVA in Excel: codici tributo, righi, colonne e importi, con la verifica del saldo e il riepilogo per codice. Tanti file insieme.', avvio: 'startDati' },
  visure:   { title: 'Visure camerali e catastali in dati', short: 'Visure', icon: 'building', hue: '#4338CA', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              dzText: 'Visure camerali o catastali in PDF (anche scansioni) — una o più insieme',
              desc: 'Dalla visura camerale: denominazione, codice fiscale, REA, PEC, ATECO, capitale, amministratori. Dalla visura catastale: foglio, particella, categoria, rendita, intestati e valore ai fini IMU.', avvio: 'startDati' },
  laboratorio: { title: 'Esami di laboratorio in tabella', short: 'Esami di laboratorio', icon: 'flask', hue: '#BE123C', accept: '.pdf,application/pdf,' + IMG_ACCEPT, multiple: true,
              dzText: 'Referti in PDF o foto — più referti insieme per il confronto nel tempo',
              desc: 'I valori dei referti in una tabella: esame, risultato, unità e intervallo di riferimento, con i valori fuori intervallo evidenziati. Più referti insieme: confronto nel tempo.', avvio: 'startDati' },
  rilevaai: { title: 'Testo scritto con l’AI?', short: 'Rileva AI', icon: 'aidetect', hue: '#6941C6', accept: '.docx,.docm,.dotx,.pptx,.pptm,.xlsx,.xlsm,.odt,.odp,.ods,.pdf,.txt,.md,.html,.htm,.rtf,.csv', multiple: true, anyFile: true, noFile: 'Incolla o scrivi un testo', noFileIcon: 'type',
              dzText: 'Word, PowerPoint, Excel, PDF, OpenDocument o testo — anche tanti file insieme (per esempio i compiti di una classe)',
              desc: 'Riconosce i testi scritti da Claude (Haiku, Sonnet, Opus) con un modello statistico dello stile, calcolato sul dispositivo, ed evidenzia i passaggi. Cerca anche le prove certe: impronte dei programmi con cui l’AI crea i file, nomi degli assistenti nei metadati, caratteri delle chat, residui della conversazione, testo nascosto. Confronta i testi tra loro: passaggi identici evidenziati.', avvio: 'startRilevaAI' },
  contratto: { title: 'Contratto di affitto e comodato', short: 'Contratto di affitto', icon: 'lease', hue: '#B45309', accept: '.pdf,.json,application/pdf,application/json', multiple: false, anyFile: true, noFile: 'Compila un nuovo contratto', noFileIcon: 'lease', noFileFirst: true, pickLabel: 'Apri una visura o una bozza',
              dzTitle: 'Il contratto pronto in pochi minuti', dzText: 'Hai la visura catastale in PDF o una bozza salvata (.json)? Trascinala qui: immobile e proprietari si compilano da soli.',
              desc: 'Contratto di locazione 4+4, 3+2 concordato, transitorio, per studenti, a uso negozio o ufficio, foresteria, box auto, affitto di terreni agricoli e comodato gratuito: compili i dati nella colonna, il contratto si scrive da solo con le clausole che scegli e ogni articolo si può modificare. PDF e Word, più il promemoria di registrazione e imposte.', avvio: 'startContratto' },
  passa:    { title: 'Invia file a telefono e colleghi', short: 'Invia file', icon: 'phone', hue: '#0EA5E9', accept: '', multiple: true, anyFile: true, pdfIn: false, resume: () => true,
              desc: 'Inquadra il QR con il telefono: foto, documenti e file di ogni dimensione passano diretti tra telefono e computer, cifrati, senza cloud né account.', avvio: 'startPassa' },
  leggicontratto: { title: 'Controlla un contratto ricevuto', short: 'Controlla contratto', icon: 'contractcheck', hue: '#7C3AED', accept: '.pdf,.docx,.odt,.txt,application/pdf,text/plain,image/*', multiple: false, anyFile: true, noFile: 'Incolla il testo', noFileIcon: 'textedit',
              dzTitle: 'Trascina qui il contratto da firmare', dzText: 'PDF (anche scansionato), Word o foto delle pagine: le clausole a rischio con la norma e la modifica da chiedere. Il file resta sul tuo dispositivo.',
              desc: 'Il contratto che ti hanno mandato da firmare: clausole nulle, contestabili o onerose (deposito, durata, foro, recesso, spese, rinnovo tacito, penali, modifiche unilaterali, doppia firma), con la frase esatta, la norma e la richiesta di modifica già scritta.', avvio: 'startLeggiContratto' },
  autentica: { title: 'Il PDF è stato modificato?', short: 'PDF modificato?', icon: 'fingerprint', hue: '#BE123C', accept: '.pdf,application/pdf', multiple: true,
              dzTitle: 'Trascina qui il PDF da verificare', dzText: 'Una fattura, un contratto, un certificato o un estratto conto ricevuti da altri: vedi se sono stati modificati dopo la creazione. Il file resta sul tuo dispositivo.',
              desc: 'Il PDF è stato modificato? Versioni precedenti rimaste nel file e che cosa è cambiato, testo cambiato dopo la firma digitale, date e programmi incoerenti, cifre in un carattere diverso, testo nascosto, coperture bianche sulle scansioni. Rapporto in PDF.', avvio: 'startAutentica' },
  incassi:  { title: 'Quali fatture sono state pagate', short: 'Fatture pagate', icon: 'bank', hue: '#047857', accept: '.xml,.p7m,.zip,.pdf,.csv,.txt,application/zip,application/pdf,text/xml,text/csv,image/*', multiple: true, anyFile: true, folder: true,
              dzTitle: 'Trascina qui estratto conto e fatture', dzText: 'L’estratto conto (PDF, anche scansionato, o CSV dell’home banking) e le fatture emesse e ricevute (XML, P7M, ZIP del cassetto fiscale o PDF). Restano sul tuo dispositivo.',
              desc: 'L’estratto conto abbinato alle fatture: quali sono state davvero incassate o pagate e con quanto ritardo, quali sono scadute, il sollecito già scritto, i movimenti senza fattura. Excel con tutto.', avvio: 'startIncassi' },
  vendite:  { title: 'Analisi di vendite e acquisti', short: 'Vendite e acquisti', icon: 'chart', hue: '#1D4ED8', accept: '.xml,.p7m,.zip,.pdf,application/zip,application/pdf,text/xml', multiple: true, anyFile: true, folder: true,
              dzTitle: 'Trascina qui le fatture emesse e ricevute', dzText: 'XML, P7M, lo ZIP del cassetto fiscale o i PDF della fattura elettronica — anche tutta la cartella. Restano sul tuo dispositivo.',
              desc: 'Dalle fatture emesse e ricevute: clienti e fornitori sulla mappa fino al civico, che cosa vendi e che cosa compri, prezzi a confronto tra fornitori, margini, metodi di pagamento, ritenute, cassa prevista e IVA stimata, clienti da ricontattare e stima dei prossimi mesi. Excel con tutto.', avvio: 'startVendite' },
  qrsepa:   { title: 'QR di pagamento SEPA', short: 'QR pagamento', icon: 'qr', hue: '#0E7490', accept: '.pdf,.xml,.p7m,.zip,application/pdf,text/xml', multiple: true, anyFile: true, noFile: 'Scrivi i dati a mano', noFileIcon: 'type', dzText: 'La fattura (XML, P7M, ZIP o PDF): IBAN, importo e causale si compilano da soli',
              desc: 'Il codice QR per pagare con bonifico: inquadrato con l’app della banca compila IBAN, beneficiario, importo e causale. Dalla fattura (XML o PDF) o scrivendo i dati; in PNG, SVG o stampato sulla fattura.', avvio: 'startQrSepa' },
  conforme: { title: 'Copia conforme', short: 'Copia conforme', icon: 'stamp', hue: '#7C3AED', accept: '.pdf,application/pdf', multiple: false,
              dzText: 'Il PDF da dichiarare conforme all’originale',
              desc: 'Aggiungi la dicitura di conformità all’originale (avvocati, notai, PA, professionisti): in calce, su ogni pagina o su un foglio a parte, con luogo, data, nome e impronta del file. Poi la firmi digitalmente.', avvio: 'startConforme' },
  misure:   { title: 'Misure in scala sul PDF', short: 'Misure in scala', icon: 'ruler', hue: '#0369A1', accept: '.pdf,application/pdf', multiple: false,
              dzText: 'La tavola o la planimetria in PDF (meglio se esportata dal CAD)',
              desc: 'Misura distanze, percorsi, superfici e angoli sulle tavole: imposta la scala (1:100, 1:50…) o tarala su una quota nota. Le misure si salvano nel PDF e in Excel.', avvio: 'startMisure' },
  conta:    { title: 'Conta parole e caratteri', short: 'Conta parole', icon: 'count', hue: '#6D28D9', accept: '.pdf,.docx,.txt,.md,.odt,application/pdf,text/plain,' + IMG_ACCEPT, multiple: true, anyFile: true, noFile: 'Incolla o scrivi un testo', noFileIcon: 'type', dzText: 'PDF, Word (.docx), testo (.txt, .md) o foto di pagine — anche più file insieme',
              desc: 'Parole, caratteri con e senza spazi, cartelle editoriali, frasi, paragrafi e tempo di lettura di PDF, Word e testi; pagina per pagina e parole più usate. Anche incollando un testo.', avvio: 'startConta' },
  tesi:     { title: 'Tesi: modello e controllo', short: 'Tesi', icon: 'cap', hue: '#1D4ED8', accept: '.pdf,application/pdf', multiple: false, noFile: 'Crea il modello Word per scrivere la tesi', noFileIcon: 'cap', dzText: 'Il PDF della tesi da controllare — oppure, senza file, il modello Word per scriverla',
              desc: 'Il modello Word pronto per scrivere la tesi (frontespizio, indice, capitoli, margini, interlinea, numeri di pagina) e il controllo del PDF finale: margini, carattere, interlinea, pagine, parole e PDF/A.', avvio: 'startTesi' },
  vettoriale: { title: 'Immagine in SVG (timbri e loghi)', short: 'Immagine in SVG', icon: 'vector', hue: '#C2410C', accept: IMG_ACCEPT + ',.pdf,application/pdf', multiple: false,
              dzText: 'Foto o scansione del timbro, del logo o della firma (JPG, PNG, HEIC…) o una pagina PDF',
              desc: 'Una foto o una scansione di un timbro, di un logo o di una firma diventa un disegno vettoriale pulito: colori, spessore e macchie si correggono. Scarica in SVG o in PNG senza sfondo, o salvalo tra i tuoi timbri.', avvio: 'startVettoriale' },
  filigrana: { title: 'Filigrana', short: 'Filigrana', icon: 'type', hue: '#9F1239', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Aggiungi una scritta («COPIA», «BOZZA», «RISERVATO»…) o un logo su tutte le pagine o solo su alcune: in diagonale, al centro, in basso o ripetuta, con l’intensità che vuoi. Anteprima dal vivo.', avvio: 'startFiligrana' },
  annota:   { title: 'Commenti e note', short: 'Commenti', icon: 'comment', hue: '#B54708', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Evidenzia, sottolinea e barra il testo, aggiungi note e commenti sulla pagina: annotazioni vere, con autore e data, che si leggono e si rispondono in Acrobat, Anteprima e nei browser. Più il riepilogo dei commenti.', avvio: 'startAnnota' },
  pdftesto: { title: 'PDF in testo e HTML', short: 'PDF in testo', icon: 'type', hue: '#475467', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Il testo del PDF nell’ordine di lettura, anche dalle scansioni (OCR): un file .txt da copiare ovunque e una pagina web .html con titoli e paragrafi, leggibile su ogni dispositivo.', avvio: 'startPdfTesto' },
  pdfppt:   { title: 'PDF in PowerPoint', short: 'PowerPoint', icon: 'layout', hue: '#C43E1C', accept: '.pdf,application/pdf', multiple: false,
              desc: 'Ogni pagina diventa una diapositiva con il testo modificabile: caselle di testo vere, con carattere, dimensione, colore e allineamento dell’originale, sopra immagini e grafica identiche. Anche dalle scansioni, con l’OCR. Si apre con PowerPoint, Keynote, Google Presentazioni e LibreOffice.', avvio: 'startPdfPpt' },
  officepdf: { title: 'Word, Excel, PowerPoint in PDF', short: 'Office in PDF', icon: 'pdf', hue: '#B42318', accept: '.docx,.xlsx,.xlsm,.pptx,.ppt,.txt,.md,.markdown,.csv,.html,.htm,.doc,.xls,.odt,.ods,.rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/markdown,text/csv,text/html', multiple: true, anyFile: true, pdfIn: false, chain: false,
              dzText: 'Word (.docx), Excel (.xlsx), PowerPoint (.pptx), testo, Markdown, CSV o pagine HTML — anche più file insieme',
              desc: 'Documenti Word, fogli Excel, presentazioni PowerPoint, testi e pagine web diventano PDF sul tuo dispositivo: titoli, elenchi, tabelle, immagini, intestazioni e numeri di pagina al loro posto. I fogli si adattano alla larghezza della pagina.', avvio: 'startOffice' },
  // scorciatoie per mestiere: aprono uno strumento già impostato
  tavola:   { title: 'Stampa una tavola grande', short: 'Stampa tavola', icon: 'poster', hue: '#0E9F6E', accept: '.pdf,application/pdf', multiple: false, alias: 'impagina',
              desc: 'Una tavola A0, A1 o A2 stampata in scala reale su fogli A4 o A3, con le parti che si sovrappongono per incollarle, i crocini e il numero di ogni foglio. Oppure ridotta su un solo foglio.', avvio: 'startImpagina', opz: { mode: 'poster' } },
};

// descrizioni brevi per le schede compatte
export const SHORT_DESC = {
  estrattoconto: 'Movimenti del conto in Excel, con verifica dei saldi', f24: 'F24, CU, 730, Redditi, IRAP, IVA in Excel', visure: 'Visure camerali e catastali in dati', laboratorio: 'Referti in tabella, valori fuori intervallo evidenziati',
  incassi: 'Quali fatture sono state davvero pagate', autentica: 'Il PDF è stato modificato?', dividizip: 'Crea ZIP da file e cartelle, dividili sotto un peso, estrai i file', passa: 'Dal telefono al computer, diretto e cifrato', leggicontratto: 'Clausole a rischio prima di firmare', vendite: 'Mappa dei clienti e statistiche dalle fatture', contratto: 'Locazione e comodato guidati', rilevaai: 'Prove di testo AI e passaggi copiati', qrsepa: 'Il QR per pagare con bonifico', conforme: 'Dicitura di conformità, poi la firma', misure: 'Distanze e superfici in scala', conta: 'Parole, caratteri, cartelle', tesi: 'Modello Word e controllo del PDF', vettoriale: 'Timbri e loghi in SVG e PNG trasparente',
  tavola: 'A0/A1 su fogli A4 o A3', officepdf: 'Word, Excel, PowerPoint e testi in PDF', filigrana: 'Scritta o logo su tutte le pagine', pdftesto: 'Testo e pagina web dal PDF', annota: 'Evidenzia, note e commenti', pdfppt: 'Una diapositiva per pagina',
  unisci: 'Più PDF e immagini in un solo documento', immagini: 'Foto e scansioni in un PDF ordinato', dividi: 'Separa pagine o intervalli in più file',
  comprimi: 'Riduci il peso mantenendo la qualità', modifica: 'Riscrivi il testo, aggiungi immagini e firme', ruota: 'Raddrizza pagine singole o tutte',
  ordina: 'Riordina, aggiungi pagine bianche, elimina', numeri: 'Numerazione, intestazione e piè di pagina', ocr: 'Rendi ricercabili scansioni e foto',
  word: 'Documento Word modificabile', pdfa: 'PDF/A per PEC, Agenzia e conservazione', verificapdfa: 'Controlla se un PDF/A è davvero valido', moduli: 'Compila moduli, anche senza campi',
  firme: 'Apri i .p7m e verifica le firme', xbrl: 'Bilancio leggibile in PDF, CSV ed Excel', excel: 'Tabelle in Excel con numeri veri',
  fatture: 'XML e P7M in PDF, prestazioni in Excel', oscura: 'Elimina per sempre dati sensibili',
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
  ['Analizza e confronta', ['analisi', 'estrai', 'confronta', 'autentica', 'rilevaai', 'misure', 'conta']],
  [FISCAL_GROUP, ['fatture', 'vendite', 'incassi', 'firme', 'xbrl', 'contratto', 'leggicontratto'], 'Fatture elettroniche, incassi, file firmati .p7m, bilanci XBRL, contratti di affitto e controllo dei contratti'],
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
const FAM_LABEL = { pdfppt: 'PowerPoint', pdftesto: 'Testo', ordina: 'Organizza', ruota: 'Ruota', dividi: 'Dividi', impagina: 'Impagina', word: 'Word', excel: 'Excel', immaginipdf: 'Immagini',
  pdfa: 'Converti', verificapdfa: 'Verifica', analisi: 'Analisi', xbrl: 'XBRL in PDF ed Excel', firma: 'Firma', firme: 'Verifica e apri .p7m', conforme: 'Copia conforme',
  estrai: 'Dati', estrattoconto: 'Estratto conto', f24: 'F24 e dichiarazioni', visure: 'Visure', laboratorio: 'Esami', fatture: 'Fatture elettroniche', qrsepa: 'QR di pagamento', conta: 'Conta parole', tesi: 'Tesi' };
export const FAM_OF = {};
FAMILIES.forEach(([head, name, ids]) => ids.forEach(id => { FAM_OF[id] = { head, name, ids }; }));
// un file va bene per lo strumento? (stessa regola dell'attributo accept)
function fitsAccept(f, accept) {
  if (!accept) return true;
  const n = (f.name || '').toLowerCase(), ty = (f.type || '').toLowerCase();
  return accept.split(',').map(x => x.trim().toLowerCase()).filter(Boolean).some(a => a.startsWith('.') ? n.endsWith(a) : a.endsWith('/*') ? ty.startsWith(a.slice(0, -1)) : ty === a);
}
// passa a un'altra funzione della stessa famiglia portandosi dietro i file, se vanno bene anche lì
function famGo(to) {
  const t = TOOLS[to]; if (!t || to === Stato.strumento) return;
  const f = Stato.input || [];
  if (typeof Flow !== 'undefined' && Flow.active && Flow.active()) return nav(to);   // il documento aperto viene ripreso da solo
  if (f.length && f.every(x => fitsAccept(x, t.accept))) return handoff(to, t.multiple ? [...f] : [f[0]]);
  nav(to);
}
function famTabs(id) {
  const fam = FAM_OF[id]; if (!fam) return null;
  return h('nav', { class: 'fam-tabs', 'aria-label': `${fam.name}: le funzioni` },
    fam.ids.filter(x => TOOLS[x]).map(x => h('button', { type: 'button', class: 'fam-tab' + (x === id ? ' on' : ''), 'aria-current': x === id ? 'page' : null, dataset: { id: x }, title: TOOLS[x].desc, onclick: () => famGo(x) }, ic(TOOLS[x].icon, 15), FAM_LABEL[x] || TOOLS[x].short)));
}
export let pendingHandoff = null;
export let cleanups = [];
export function onLeave(fn) { cleanups.push(fn); }
export function runCleanups() {
  const c = cleanups; cleanups = [];
  // un lavoro di questo strumento è ancora in corso o in coda: le sue risorse restano finché non finisce
  if (typeof Jobs !== 'undefined' && Jobs.activeFor(Stato.gen)) { Jobs.defer(Stato.gen, c); return; }
  c.forEach(f => { try { f(); } catch (e) { console.warn(e); } });
}

export function handoff(id, file) {
  pendingHandoff = file;
  if (routeId() === id) route(); else nav(id);
}

/* ---------- indirizzi ----------
   file unico e pagina pubblicata: #strumento · sito: una pagina vera per strumento (/unire-pdf/), indicizzabile */
export const PATH_MODE = IS_SITE;
export const pagePath = id => id && TOOLS[id] ? SEO.slug(id) + '/' : '';
export function urlFor(id) { return PATH_MODE ? new URL(pagePath(id), SITE_BASE).pathname : '#' + (id || ''); }
const canonicalFor = id => (window.OFFICINA_SITE || location.origin + '/') + pagePath(id);
// i link di «Invia file» (QR del computer, abbinamento del telefono) portano i dati dopo «#»: si conservano qui prima che
// l'indirizzo venga riscritto, e non arrivano mai al server
export function routeId() {
  // l'app installata aperta da un file («Apri con file360»): il visore, mentre il file arriva
  if (typeof Apri !== 'undefined' && Apri.inArrivo()) return 'apri';
  if (/^#(c|abbina)=/.test(location.hash) || location.hash === '#rete') { Stato.passaIngresso = location.hash; return 'passa'; }
  if (location.hash === '#novita') { setTimeout(() => { try { history.replaceState(null, '', location.pathname + location.search); } catch { } Novita.cronologia(); }, 0); return ''; }
  if (location.hash.length > 1) return decodeURIComponent(location.hash.slice(1));
  if (!PATH_MODE) return '';
  const rel = decodeURIComponent(location.pathname).slice(new URL(SITE_BASE).pathname.length).replace(/(index\.html)?$/, '').replace(/\/+$/, '');
  return SEO.idFromSlug(rel);
}
export function nav(id) {
  if (!PATH_MODE || PAGES[id]) { if (PATH_MODE && location.pathname !== new URL(SITE_BASE).pathname) { history.pushState(null, '', new URL(SITE_BASE).pathname + '#' + id); if (Stato.navHandler) Stato.navHandler(); return; } location.hash = id || ''; return; }
  const url = urlFor(id);
  if (url === location.pathname && !location.hash) return;
  history.pushState(null, '', url);
  if (Stato.navHandler) Stato.navHandler();
}
function setMeta(id) {
  const m = SEO.meta(id);
  document.title = m.title;
  const set = (sel, attr, val) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, val); };
  set('meta[name="description"]', 'content', m.desc);
  if (PATH_MODE) {
    const url = canonicalFor(id);
    set('link[rel="canonical"]', 'href', url); set('meta[property="og:url"]', 'content', url);
    set('meta[property="og:title"]', 'content', m.title); set('meta[property="og:description"]', 'content', m.desc);
  }
}
/* «come funziona», domande frequenti e altri strumenti: utili a chi arriva da un motore di ricerca */
function faqList(items) {
  return h('div', { class: 'faq' }, items.map(([q, a]) => h('details', {}, h('summary', {}, h('span', {}, q), ic('chevron', 16)), h('p', {}, a))));
}
function toolLink(id, cls = 'seo-link') {
  const t = TOOLS[id];
  return h('a', { class: cls, href: urlFor(id), style: { '--hue': t.hue }, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); Flow.go(id); } }, ic(t.icon, 16), h('span', {}, t.title));
}
const leadOf = p => p.desc.replace(/\s+(Prova ora|Apri il (PDF|modulo)( e ruotalo)?|Trascina (il file|i file e inizia)|Converti ora|Scegli le foto e crea il PDF)\.$/, '');
function seoTool(id) {
  const p = SEO.P[id]; if (!p) return null;
  // passi e domande frequenti arrivano con il loro modulo (testi lunghi, fuori dall'avvio): la sezione c'è subito, si riempie dopo
  const passi = h('ol', { class: 'seo-steps' }), faq = h('div', { class: 'seo-faq', hidden: true }, h('h2', {}, 'Domande frequenti'));
  carica('SEO_TESTI').then(({ SEO_TESTI }) => {
    const x = SEO_TESTI[id]; if (!x) return;
    passi.append(...x.steps.map((st, i) => h('li', {}, h('b', {}, String(i + 1)), h('span', {}, st))));
    faq.append(faqList(x.faq)); faq.hidden = false;
  }).catch(() => { });
  return h('section', { class: 'seo seo-tool', 'aria-label': 'Come funziona' },
    h('div', { class: 'seo-how' },
      h('h2', {}, p.h2 || p.title),
      h('p', { class: 'seo-lead' }, leadOf(p)),
      passi),
    faq,
    p.rel && p.rel.length ? h('nav', { class: 'seo-rel', 'aria-label': 'Spesso usato insieme' }, h('h2', {}, 'Spesso usato insieme'),
      h('div', { class: 'seo-rel-l' }, p.rel.filter(k => TOOLS[k]).map(k => { const a = toolLink(k, 'seo-rel-a'); a.append(h('small', {}, SHORT_DESC[k] || '')); return a; }))) : null,
    typeof Ads !== 'undefined' ? Ads.slot('tool-info', id) : null,
    h('nav', { class: 'seo-more', 'aria-label': 'Altri strumenti' }, h('h2', {}, 'Altri strumenti'),
      h('div', { class: 'seo-groups' }, GROUPS.map(([label, ids]) => h('div', { class: 'seo-g' }, h('div', { class: 'seo-g-t' }, label),
        h('div', { class: 'seo-links' }, ids.filter(k => k !== id).map(k => toolLink(k))))))),
    siteFoot());
}
/* piè di pagina: nel sito con le pagine legali e i contatti */
function siteFoot() {
  const mark = h('div', { class: 'foot-mark' }, h('span', { class: 'foot-logo', html: Brand.logoSvg(40, { live: true }) }), h('span', { class: 'wordmark' }, 'file', h('b', {}, '360')));
  const sg = h('button', { type: 'button', class: 'foot-sg', onclick: () => segnala() }, ic('send', 14), 'Segnala un problema o un’idea');
  if (!IS_SITE) return h('footer', { class: 'site-foot' }, mark, h('div', { class: 'foot' }, h('button', { type: 'button', class: 'foot-nv', onclick: () => Novita.cronologia() }, Novita.etichetta()), sg));
  const line = h('div', { class: 'foot' }, h('span', { class: 'foot-logo', html: Brand.logoSvg(18) }), IS_SITE ? 'file360 · i file vengono elaborati nel browser, senza caricarli su un server' : 'file360 · tutto avviene sul tuo dispositivo', IS_ARTIFACT ? null : ' · l’OCR scarica il modello della lingua una sola volta, al primo uso', h('button', { type: 'button', class: 'foot-nv', onclick: () => Novita.cronologia() }, Novita.etichetta()));
  const work = Object.keys(PAGES).length ? h('nav', { class: 'work-links', 'aria-label': 'Il tuo lavoro' }, Object.entries(PAGES).map(([id, P]) => h('a', { href: '#' + id, onclick: e => { e.preventDefault(); nav(id); } }, ic(P.icon, 14), P.title))) : null;
  if (!IS_SITE) return work ? h('footer', { class: 'site-foot' }, line, work) : line;
  const a = (href, t) => h('a', { href: new URL(href, SITE_BASE).pathname }, t);
  return h('footer', { class: 'site-foot' }, line, work,
    h('nav', { class: 'site-links', 'aria-label': 'Informazioni' }, a('informazioni/', 'Informazioni'), a('privacy/', 'Privacy'), a('termini/', 'Condizioni d’uso'), a('informazioni/#contatti', 'Contatti e segnalazioni'), sg,
      window.OFFICINA_ADS && window.OFFICINA_ADS.mode !== 'off' ? a('informazioni/#pubblicita', 'Pubblicità e sponsor') : null,
      typeof Ads !== 'undefined' && Ads.consentLink ? Ads.consentLink() : null));
}
function seoHome() {
  return h('section', { class: 'seo seo-home' },
    h('h2', { class: 'seo-why-t' }, 'Perché usare file360'),
    h('div', { class: 'seo-why' }, SEO.HOME.why.map(([icon, t, d]) => h('div', { class: 'why' }, h('span', { class: 'why-ic' }, ic(icon, 20)), h('h3', {}, t), h('p', {}, d)))),
    h('div', { class: 'seo-faq' }, h('h2', {}, 'Domande frequenti'), faqList(SEO.HOME.faq.filter(q => q[2] !== 'site' || (IS_SITE && window.OFFICINA_COUNTER)))));
}

export function buildRail() {
  const rail = $('#rail');
  const btn = (id, t) => {
    const fav = typeof Favs !== 'undefined' && Favs.has(id);
    const b = h('button', { class: 'rail-btn', dataset: { id }, title: t.title + (fav ? ' ★' : ''), style: { '--hue': t.hue }, onclick: () => Flow.go(id) }, ic(t.icon, 20), h('span', {}, t.short));
    if (fav) b.append(h('i', { class: 'fav-dot', 'aria-hidden': 'true' }));
    const nu = typeof Scoperta !== 'undefined' && Scoperta.bollino(id, 'rail-nuovo'); if (nu) { b.append(nu); b.title += ' · Nuovo'; }
    return b;
  };
  const homeBtn = h('button', { class: 'rail-btn', dataset: { id: '' }, title: 'Tutti gli strumenti · Ctrl+K per cercare', style: { '--hue': 'var(--accent)' }, onclick: () => nav('') }, ic('grid', 20), h('span', {}, 'Home'));
  const nodes = [homeBtn];
  // il tuo lavoro (progetti, ricette, attività): subito sotto Home, sempre a portata di mano
  if (Object.keys(PAGES).length) Object.entries(PAGES).forEach(([id, P]) => nodes.push(h('button', { class: 'rail-btn rail-page', dataset: { id }, title: P.title, style: { '--hue': P.hue }, onclick: () => nav(id) }, ic(P.icon, 20), h('span', {}, P.short))));
  // preferiti in cima agli strumenti, se ce ne sono
  const favIds = (typeof Favs !== 'undefined' ? Favs.list() : []).filter(id => TOOLS[id]);
  if (favIds.length) { nodes.push(h('div', { class: 'rail-sep fav', title: 'Preferiti' }, ic('star', 10))); favIds.forEach(id => nodes.push(btn(id, TOOLS[id]))); }
  GROUPS.forEach(([label, ids]) => {
    const rest = ids.filter(id => !favIds.includes(id));
    if (!rest.length) return;
    nodes.push(h('div', { class: 'rail-sep' + (label === FISCAL_GROUP ? ' fiscal' : ''), title: label }, label === FISCAL_GROUP ? h('span', {}, 'Fisco') : null));
    rest.forEach(id => nodes.push(btn(id, TOOLS[id])));
  });
  rail.replaceChildren(...nodes);
  railTab();
  if (typeof Drawer !== 'undefined') Drawer.refresh();
  if (!rail._keys) { rail._keys = true; rail.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const bs = [...rail.querySelectorAll('.rail-btn')], i = bs.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); const n = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : Math.max(0, Math.min(bs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    bs.forEach((b, k) => b.tabIndex = k === n ? 0 : -1); bs[n].focus();
  }); }
  buildTopWork();
}
/* in alto: Progetti, Ricette e Attività sempre visibili (anche sul telefono, dove la barra laterale non c'è) */
function buildTopWork() {
  const el = document.getElementById('top-work'); if (!el) return;
  el.replaceChildren(...Object.entries(PAGES).map(([id, P]) => h('button', { class: 'tw-btn', dataset: { id }, style: { '--hue': P.hue }, 'data-tip': P.title + ': ' + P.desc.split(/[.:]/)[0].toLowerCase(), 'aria-label': P.title, onclick: () => nav(id) }, ic(P.icon, 17), h('span', {}, P.title))));
  el.hidden = !el.children.length;
  Moduli.Compiti?.badge();
}
/* ---------- il menu a comparsa (pulsante ☰ in alto a sinistra) ----------
   Una colonna scura con il marchio grande e il motto, e quello che completa la home: dove andare, azioni rapide,
   i preferiti, un suggerimento alla volta (con il pulsante per provarlo) e cosa succede ai tuoi file.
   Si apre sopra la pagina, si chiude con Esc, con un clic fuori o scegliendo una voce. */
export const Drawer = (() => {
  let el = null, scrim = null, back = null, tipI = Math.floor(Math.random() * 7);
  const btn = () => document.getElementById('menu-btn');
  const TIPS = [
    ['Trascina un file direttamente sopra uno strumento: si apre già caricato, senza passare dal riquadro.', null],
    ['Premi Ctrl+Invio per eseguire lo strumento aperto, senza cercare il pulsante.', ['Tutte le scorciatoie', () => typeof UX !== 'undefined' && UX.help()]],
    ['Hai sbagliato? Ctrl+Z torna alla versione precedente del documento, anche dopo aver applicato uno strumento.', null],
    ['Una ricetta ripete gli stessi passaggi su tanti file: trascina i file sopra la ricetta e fa tutto da sola.', ['Apri le ricette', () => nav('ricette')]],
    ['Fai una foto a un foglio: file360 lo trova, lo ritaglia, lo raddrizza e lo schiarisce.', ['Apri Migliora', () => Flow.go('migliora')]],
    ['Metti la stellina agli strumenti che usi di più: compaiono sopra il riquadro della home.', null],
    ['Non sai quale strumento ti serve? Descrivi cosa devi fare: «Prepara il file» guarda il file e sceglie i passaggi.', ['Prova «Prepara il file»', () => Flow.go('assistente')]],
  ];
  const fileIn = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { const f = [...fileIn.files]; fileIn.value = ''; if (f.length) openFiles(f); } });
  // i file scelti dal menu arrivano al riquadro della home come se li avessi trascinati lì
  function openFiles(files) {
    const deliver = () => { const box = document.querySelector('.home > .wb'); if (!box) return false; const dt = new DataTransfer(); files.forEach(f => dt.items.add(f)); box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return true; };
    if (routeId && routeId()) nav('');
    let n = 0; const tryIt = () => { if (!deliver() && ++n < 40) setTimeout(tryIt, 50); }; setTimeout(tryIt, 0);
  }
  const row = (icon, label, sub, fn, extra = {}) => h('button', { type: 'button', class: 'dr-row' + (extra.cls ? ' ' + extra.cls : ''), onclick: () => { close(); fn(); } },
    h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic(icon, 18)), h('span', { class: 'dr-tx' }, h('b', {}, label), sub ? h('span', {}, sub) : null), extra.kbd ? h('kbd', {}, extra.kbd) : null);
  const MOD = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '') ? '⌘' : 'Ctrl';
  function tipBox() {
    const box = h('div', { class: 'dr-tip', 'aria-live': 'polite' });
    const draw = () => {
      const TIPS_ALL = [...(Prefs.profile()?.[4] || []).map(t => [t, null]), ...TIPS], TIPS_N = TIPS_ALL.length;
      const [text, act] = TIPS_ALL[tipI % TIPS_N];
      box.replaceChildren(...[h('div', { class: 'dr-tip-h' }, ic('bulb', 16), h('span', {}, 'Lo sapevi?'), h('span', { class: 'grow' }),
          h('button', { type: 'button', class: 'dr-mini', 'aria-label': 'Suggerimento precedente', onclick: () => { tipI = (tipI + TIPS_N - 1) % TIPS_N; draw(); } }, ic('left', 15)),
          h('span', { class: 'dr-tip-n' }, `${tipI % TIPS_N + 1}/${TIPS_N}`),
          h('button', { type: 'button', class: 'dr-mini', 'aria-label': 'Suggerimento successivo', onclick: () => { tipI = (tipI + 1) % TIPS_N; draw(); } }, ic('right', 15))),
        h('p', {}, text),
        act ? h('button', { type: 'button', class: 'dr-tip-go', onclick: () => { close(); act[1](); } }, act[0], ic('arrow', 15)) : null].filter(Boolean));
    };
    draw(); return box;
  }
  function build() {
    const pages = Object.entries(typeof PAGES !== 'undefined' ? PAGES : {});
    const favs = (typeof Favs !== 'undefined' ? Favs.list() : []).filter(id => TOOLS[id]);
    const counts = {};
    const work = h('div', { class: 'dr-work' }, pages.map(([id, P]) => {
      const n = h('span', { class: 'dr-count' });
      counts[id] = n;
      return h('a', { class: 'dr-page', href: '#' + id, dataset: { id }, style: { '--hue': P.hue }, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); close(); nav(id); } },
        h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic(P.icon, 18)), h('b', {}, P.title), n);
    }));
    (async () => { try {
      if (counts.progetti && typeof Projects !== 'undefined') { const a = await Projects.list(); counts.progetti.textContent = a.length || ''; }
      if (counts.ricette && typeof Ricette !== 'undefined') counts.ricette.textContent = Ricette.list().length || '';
      if (counts.attivita && typeof Activity !== 'undefined') { const a = await Activity.list(); const d = new Date().toDateString(); const k = a.filter(e => new Date(e.at).toDateString() === d).length; counts.attivita.textContent = k ? k + ' oggi' : ''; }
    } catch { } })();
    const space = h('span', {}, 'Spazio usato: …');
    (async () => { try { const e = await navigator.storage?.estimate?.(); space.textContent = e ? `Spazio usato da progetti e versioni: ${fmtSize(e.usage || 0)}` : 'Progetti e versioni restano in questo browser'; } catch { space.textContent = 'Progetti e versioni restano in questo browser'; } })();
    const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    const themeBtn = document.getElementById('theme-btn');
    el.replaceChildren(...[
      h('div', { class: 'dr-top' },
        h('div', { class: 'dr-brand' }, h('span', { class: 'dr-logo', html: Brand.logoSvg(64, { live: true }) }),
          h('div', {}, h('div', { class: 'dr-wm' }, 'file', h('b', {}, '360')), h('p', { class: 'dr-motto' }, 'Ogni lavoro sui tuoi file, in un giro solo.'))),
        h('button', { type: 'button', class: 'dr-x', 'aria-label': 'Chiudi il menu', onclick: () => close() }, ic('x', 20))),
      (() => { const r = typeof Installa !== 'undefined' ? Installa.riga() : null; return r ? h('section', { class: 'dr-sec', 'aria-label': 'App' }, h('h3', {}, 'App'), r) : null; })(),
      h('nav', { class: 'dr-sec', 'aria-label': 'Inizia' }, h('h3', {}, 'Inizia'),
        row('upload', 'Apri un file', 'PDF, foto, .p7m, fatture XML, bilanci', () => fileIn.click(), { cls: 'main' }),
        row('search', 'Cerca uno strumento', 'Scrivi cosa devi fare, anche a parole tue', () => Cmd.show(), { kbd: MOD + ' K' }),
        TOOLS.assistente ? row('spark', 'Prepara il file', 'PEC, portali, stampa, archivio: i passaggi li scelgo io', () => Flow.go('assistente')) : null,
        typeof Ricette !== 'undefined' ? row('recipe', 'Nuova ricetta', 'Una sequenza di passaggi da rilanciare con un clic', () => { nav('ricette'); setTimeout(() => Ricette.editor(null, () => { }), 120); }) : null,
        fileIn),
      pages.length ? h('nav', { class: 'dr-sec', 'aria-label': 'Il tuo lavoro' }, h('h3', {}, 'Il tuo lavoro'), work) : null,
      favs.length ? h('nav', { class: 'dr-sec', 'aria-label': 'Preferiti' }, h('h3', {}, 'Preferiti'),
        h('div', { class: 'dr-favs' }, favs.map(id => { const t = TOOLS[id]; return h('a', { class: 'dr-fav', href: urlFor(id), style: { '--hue': t.hue }, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); close(); Flow.go(id); } }, ic(t.icon, 15), t.short); }))) : null,
      tipBox(),
      h('section', { class: 'dr-sec dr-info', 'aria-label': 'I tuoi file' }, h('h3', {}, 'I tuoi file'),
        h('p', {}, ic('shield', 16), h('span', {}, IS_SITE ? 'Nessun file viene caricato: tutto avviene nel tuo browser.' : 'Nessun file lascia il dispositivo: tutto avviene qui, anche senza internet.')),
        h('p', {}, ic('disk', 16), space),
        h('p', {}, ic('keyboard', 16), h('span', {}, 'Premi ', h('kbd', {}, '?'), ' per tutte le scorciatoie da tastiera'))),
      typeof Novita !== 'undefined' ? h('nav', { class: 'dr-sec', 'aria-label': 'Versioni' }, h('h3', {}, 'Versioni'),
        row('layers', `Versioni e novità · ${Novita.ultima.v} ${Novita.ultima.nome}`, 'Tutte le implementazioni, da Officina PDF a oggi, con le date', () => { close(); Novita.cronologia(); })) : null,
      h('nav', { class: 'dr-sec', 'aria-label': 'Aiutaci a migliorare' }, h('h3', {}, 'Aiutaci a migliorare'),
        row('send', 'Segnala un problema o un’idea', 'Anche con il file che non viene bene: diventa un caso di prova', () => { close(); segnala(); }, { cls: 'dr-sg' }),
        (() => { try { return localStorage.getItem('file360-segnala-casella') ? row('comment', 'Segnalazioni ricevute', 'Solo per chi sviluppa file360', () => { close(); nav('segnalazioni'); }) : null; } catch { return null; } })()),
      h('section', { class: 'dr-sec dr-set', 'aria-label': 'Impostazioni' }, h('h3', {}, 'Impostazioni'),
        row(Prefs.profile()?.[2] || 'user', 'Il tuo lavoro', Prefs.profile() ? Prefs.profile()[1] + ' · cambia' : 'Facoltativo: metto in cima i tuoi strumenti', () => { close(); Onboard.show(); }),
        h('div', { class: 'dr-theme dr-anim', role: 'radiogroup', 'aria-label': 'Animazioni' }, h('span', { class: 'dr-lab' }, 'Animazioni'), [['full', 'Sì'], ['off', 'No']].map(([v, l]) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(Prefs.anim === v), class: 'dr-chip' + (Prefs.anim === v ? ' on' : ''), onclick: () => { Prefs.set({ anim: v, asked: true }); build(); } }, l))),
        typeof Scoperta !== 'undefined' ? h('div', { class: 'dr-theme dr-sugg', role: 'radiogroup', 'aria-label': 'Suggerimenti «Lo sapevi?»', title: 'In home, ogni tanto, su uno strumento che non hai ancora usato fino in fondo' }, h('span', { class: 'dr-lab' }, 'Suggerimenti'), [[true, 'Sì'], [false, 'No']].map(([v, l]) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(Scoperta.attivi() === v), class: 'dr-chip' + (Scoperta.attivi() === v ? ' on' : ''), onclick: () => { Scoperta.attiva(v); build(); } }, l))) : null),
      h('div', { class: 'dr-foot' },
        themeBtn && !themeBtn.hidden && window.Theme ? h('div', { class: 'dr-theme', role: 'radiogroup', 'aria-label': 'Tema' }, [['auto', 'Automatico'], ['light', 'Chiaro'], ['dark', 'Scuro']].map(([v, l]) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(Theme.choice() === v), class: 'dr-chip' + (Theme.choice() === v ? ' on' : ''), title: v === 'auto' ? 'Come il dispositivo; se non ne ha uno, scuro dalle 15 alle 7' : null, onclick: () => Theme.set(v) }, l))) : null,
        typeof UX !== 'undefined' ? h('button', { type: 'button', class: 'dr-chip', onclick: () => { close(); UX.help(); } }, ic('keyboard', 15), 'Scorciatoie') : null,
        typeof Novita !== 'undefined' ? h('button', { type: 'button', class: 'dr-chip dr-ver', onclick: () => { close(); Novita.cronologia(); } }, 'file360 ' + Novita.ultima.v) : h('span', { class: 'dr-ver' }, 'file360'))].filter(Boolean));
  }
  function trap(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll('button, a[href], input:not([hidden])')].filter(x => x.offsetParent);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
  function open() {
    if (!el) {
      el = h('aside', { class: 'drawer', id: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu di file360', tabindex: '-1' });
      scrim = h('div', { class: 'drawer-scrim', onclick: () => close() });
      document.body.append(scrim, el);
      el.addEventListener('keydown', trap);
    }
    if (el.classList.contains('open')) return;
    back = document.activeElement;
    build();
    el.hidden = scrim.hidden = false;
    requestAnimationFrame(() => { el.classList.add('open'); scrim.classList.add('open'); (el.querySelector('.dr-row.main') || el).focus(); });
    btn()?.setAttribute('aria-expanded', 'true');
    document.querySelector('.app')?.setAttribute('inert', '');
  }
  function close() {
    if (!el || !el.classList.contains('open')) return;
    el.classList.remove('open'); scrim.classList.remove('open');
    btn()?.setAttribute('aria-expanded', 'false');
    document.querySelector('.app')?.removeAttribute('inert');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => { if (!el.classList.contains('open')) { el.hidden = scrim.hidden = true; } }, reduce ? 0 : 300);
    const b = back && back.isConnected && back !== document.body ? back : btn(); b?.focus?.({ preventScroll: true });
  }
  return { open, close, toggle: () => (el && el.classList.contains('open') ? close() : open()), isOpen: () => !!el && el.classList.contains('open'), refresh: () => { if (el && el.classList.contains('open')) build(); } };
})();
// con la tastiera la barra è un solo punto di sosta (la voce attiva); dentro ci si muove con le frecce
function railTab() { const bs = [...document.querySelectorAll('#rail .rail-btn')]; if (!bs.length) return; const on = bs.find(b => b.classList.contains('on')) || bs[0]; bs.forEach(b => b.tabIndex = b === on ? 0 : -1); }
export let RAIL_ON = '';
export function markRail(id) {
  RAIL_ON = id || '';
  document.querySelectorAll('.rail-btn, .tw-btn').forEach(b => { const on = b.dataset.id === (id || ''); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); if (on && id && b.classList.contains('rail-btn')) b.scrollIntoView({ block: 'nearest' }); });
  railTab();
}
/* stellina dei preferiti nell'angolo di ogni scheda: un clic e lo strumento va in cima (home, barra, ricerca) */
export function favStar(id) {
  const t = TOOLS[id], on = Favs.has(id);
  const tip = on ? `Togli «${t.short}» dai preferiti` : `Metti «${t.short}» tra i preferiti: lo trovi sempre in cima`;
  return h('button', { type: 'button', class: 'fav-star' + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': tip, 'data-tip': on ? 'Togli dai preferiti' : 'Aggiungi ai preferiti',
    onclick: e => { e.preventDefault(); e.stopPropagation(); favToggle(id, { kb: e.detail === 0 }); } }, ic(on ? 'star' : 'star-o', 17));
}
function favToggle(id, { kb = false } = {}) {
  const t = TOOLS[id], on = Favs.toggle(id);
  toastActions(on ? `«${t.short}» aggiunto ai preferiti` : `«${t.short}» tolto dai preferiti`, [['Annulla', () => Favs.toggle(id)]], 5000);
  // la scheda si è spostata: un lampo nella nuova posizione; con la tastiera il fuoco la segue
  requestAnimationFrame(() => {
    const w = [...document.querySelectorAll(`.card-w[data-id="${CSS.escape(id)}"]`)].find(x => x.offsetParent);
    if (!w) return;
    w.classList.remove('moved'); void w.offsetWidth; w.classList.add('moved');
    if (kb) w.querySelector('.fav-star')?.focus();
  });
  return on;
}
/* suggerimento immediato per i pulsanti con la sola icona (data-tip): compare subito, anche con la tastiera */
const Tip = (() => {
  let el = null, timer = 0, cur = null;
  const hide = () => { clearTimeout(timer); cur = null; el?.classList.remove('on'); };
  function show(t) {
    const text = t.getAttribute('data-tip'); if (!text || !t.isConnected) return;
    el ||= document.body.appendChild(h('div', { class: 'tip', role: 'tooltip', 'aria-hidden': 'true' }));
    el.textContent = text; el.style.left = '0px'; el.style.top = '0px'; el.classList.add('on');
    const r = t.getBoundingClientRect(), w = el.offsetWidth, ht = el.offsetHeight;
    let x = Math.round(r.left + r.width / 2 - w / 2), y = Math.round(r.bottom + 8);
    if (y + ht > innerHeight - 6) y = Math.round(r.top - ht - 8);
    x = Math.max(6, Math.min(innerWidth - w - 6, x));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  document.addEventListener('pointerover', e => {
    const t = e.target.closest?.('[data-tip]');
    if (t === cur) return; hide();
    if (!t || e.pointerType === 'touch') return;
    cur = t; timer = setTimeout(() => show(t), 260);
  });
  document.addEventListener('focusin', e => { const t = e.target.closest?.('[data-tip]'); hide(); if (t && t.matches(':focus-visible')) { cur = t; show(t); } });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  addEventListener('scroll', hide, true);
  return { hide };
})();
export function starWrap(card, id) { return h('div', { class: 'card-w', dataset: { id } }, card, favStar(id)); }

// un file trascinato sopra una scheda (o un compito): diventa il riquadro di caricamento di quello strumento
export function dropOpens(card, id) {
  const t = TOOLS[id], hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  card.addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); card.classList.add('dropping'); } });
  card.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch (_) { /* niente */ } card.classList.add('dropping'); });
  card.addEventListener('dragleave', e => { if (!card.contains(e.relatedTarget)) card.classList.remove('dropping'); });
  card.addEventListener('drop', async e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); e.stopPropagation(); card.classList.remove('dropping');
    const raw = t.folder ? await filesFromDrop(e.dataTransfer) : [...e.dataTransfer.files];
    const files = acceptFiles(t, raw);
    if (!files.length) return;
    if (Flow.active() && !(await Flow.closeDoc())) return;
    handoff(id, files);
  });
}
/* «Cosa devi fare?»: tutti gli strumenti, in blocchi per categoria (un colore della palette per categoria).
   In cima l'aiuto per chi non sa quale strumento serve (apre «Prepara il file», che guarda il file e propone i passaggi).
   La ricerca qui sopra filtra l'elenco mentre si scrive; Invio apre la ricerca completa. */
export const INTENTS = [
  ['comprimi', 'Ridurre il peso per PEC e portali'], ['unisci', 'Unire più file in uno'], ['firme', 'Aprire o verificare un .p7m'],
  ['word', 'Trasformare in Word'], ['ocr', 'Rendere ricercabile una scansione'], ['migliora', 'Raddrizzare la foto di un foglio'],
  ['oscura', 'Oscurare dati personali'], ['moduli', 'Compilare un modulo'], ['fatture', 'Leggere una fattura XML'],
  ['dividi', 'Dividere o estrarre pagine'], ['ruota', 'Ruotare le pagine'],
];
export const CAT_STYLE = { 'Modifica e proteggi': ['#5A2BFF', 'Modifica e proteggi'], 'Pagine': ['#E8246A', 'Pagine'], 'Converti e ottimizza': ['#D98A00', 'Converti e ottimizza'],
  'Analizza e confronta': ['#00A08A', 'Analizza e confronta'], [FISCAL_GROUP]: ['#1F6FE0', 'Fisco e firme'] };
export const foldText = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export function homeSearch() {
  const input = h('input', {
    class: 'home-search-input', type: 'search', name: 'q', autocomplete: 'off', spellcheck: 'false',
    placeholder: 'Es. riduci il peso, oscura un IBAN…',
    'aria-label': 'Cerca uno strumento o descrivi l’operazione che vuoi fare',
  });
  const form = h('form', { class: 'home-search', role: 'search', 'aria-label': 'Ricerca strumenti PDF',
    onsubmit: e => { e.preventDefault(); Cmd.show(input.value); } },
    ic('search', 20), input,
    h('kbd', { class: 'home-search-shortcut' }, navigator.platform?.includes('Mac') ? '⌘ K' : 'Ctrl K'),
    h('button', { class: 'home-search-submit', type: 'submit', 'aria-label': 'Cerca tra gli strumenti' }, h('span', {}, 'Cerca'), ic('arrow', 16)));
  const examples = ['Riduci il peso', 'Oscura dati personali', 'PDF in Excel'];
  return h('div', { class: 'home-search-wrap' },
    h('div', { class: 'home-search-label' }, 'Che cosa devi fare?'),
    form,
    h('div', { class: 'home-search-examples', 'aria-label': 'Esempi di ricerca' },
      h('span', {}, 'Prova:'), ...examples.map(q => h('button', { type: 'button', onclick: () => Cmd.show(q) }, q))));
}

export const PROFILES = [
  ['pa', 'Pubblica amministrazione', 'building', ['firme', 'conforme', 'oscura', 'pdfa', 'numeri', 'unisci'], ['Per l’albo: «Oscura» toglie i dati personali, poi «PDF/A» prepara il file per la pubblicazione e la conservazione.', '«Copia conforme» aggiunge la dicitura con l’impronta del file; poi lo firmi con «Firma».']],
  ['contabile', 'Contabilità', 'table', ['estrattoconto', 'incassi', 'fatture', 'vendite', 'qrsepa', 'excel', 'f24'], ['«Estratto conto» porta i movimenti in Excel e verifica che i saldi tornino.', 'Dalla fattura (XML o PDF) creo il codice QR per pagarla con bonifico dall’app della banca.']],
  ['commercialista', 'Commercialista', 'receipt', ['f24', 'fatture', 'vendite', 'estrattoconto', 'visure', 'analisi', 'firme', 'xbrl'], ['«F24 e dichiarazioni» legge tanti F24 insieme e fa il riepilogo per codice tributo.', 'Dalle visure catastali calcolo anche il valore ai fini IMU di ogni immobile.']],
  ['lavoro', 'Consulente del lavoro', 'user', ['f24', 'proteggi', 'oscura', 'firme', 'moduli'], ['«Oscura» toglie IBAN, codici fiscali e altri dati personali prima di inoltrare un documento.', '«Proteggi» mette una password diversa a ogni cedolino prima dell’invio.']],
  ['notaio', 'Notaio', 'seal', ['conforme', 'visure', 'firme', 'oscura', 'confronta', 'migliora'], ['«Copia conforme» con la formula notarile; «Firme» verifica i .p7m che ricevi ed estrae il PDF.', '«Confronta» trova ogni parola cambiata tra due bozze dell’atto.']],
  ['avvocato', 'Avvocato', 'sign', ['conforme', 'leggicontratto', 'firme', 'autentica', 'unisci', 'numeri', 'confronta', 'oscura', 'pdfa'], ['Attestazione di conformità per il deposito: «Copia conforme»; «Firme» verifica le firme dei .p7m ricevuti.', 'Allegati numerati con «Numeri di pagina», atti uniti con «Unisci».']],
  ['architetto', 'Architetto', 'poster', ['misure', 'tavola', 'comprimi', 'confronta', 'firme', 'migliora'], ['«Misure in scala» si aggancia agli spigoli del disegno: misure esatte su piante e sezioni.', '«Stampa una tavola grande» divide un A1 su fogli A4 in scala reale.']],
  ['ingegnere', 'Ingegnere', 'ruler', ['misure', 'tavola', 'comprimi', 'confronta', 'firme', 'pdfa'], ['Tavole troppo pesanti per il portale? «Comprimi» le alleggerisce senza perdere le linee.', '«Confronta» mostra cosa è cambiato tra due revisioni.']],
  ['geometra', 'Geometra', 'home', ['visure', 'contratto', 'misure', 'tavola', 'migliora', 'comprimi', 'firme'], ['Dalle visure catastali: foglio, particella, rendita e valore IMU in Excel.', 'Le planimetrie vecchie scansionate: «Migliora» le raddrizza e le pulisce.']],
  ['sanitario', 'Medico o sanitario', 'flask', ['laboratorio', 'proteggi', 'oscura', 'moduli', 'unisci', 'migliora'], ['«Esami di laboratorio» mette i referti in tabella e confronta i valori nel tempo.', 'Prima di inviare un referto, «Proteggi» lo chiude con una password.']],
  ['insegnante', 'Insegnante', 'bulb', ['conta', 'immagini', 'migliora', 'impagina', 'word', 'oscura'], ['Le foto delle verifiche diventano un PDF pulito con «Immagini in PDF» e «Migliora».', '«Impagina» stampa 2 o 4 pagine per foglio, o un libretto.']],
  ['studente', 'Studente', 'cap', ['tesi', 'conta', 'migliora', 'comprimi', 'pdfa', 'impagina'], ['«Tesi» prepara il modello Word con frontespizio e indice, e controlla il PDF finale.', '«Conta parole» ti dice battute e cartelle, anche con un limite da rispettare.']],
  ['personale', 'Uso personale', 'user', ['migliora', 'moduli', 'comprimi', 'unisci', 'firme', 'vettoriale'], ['Moduli da compilare? «Compila» trova da solo gli spazi, anche nelle scansioni.', 'Una foto della carta d’identità diventa un PDF pulito con «Migliora».']],
  ['altro', 'Altro', 'spark', [], []],
];
export const Prefs = (() => {
  const K = 'file360-prefs'; let p = {};
  try { p = JSON.parse(localStorage.getItem(K) || '{}'); } catch { }
  const apply = () => {
    // due scelte: «Sì» (tutto com'è) o «No»: gli effetti decorativi spariscono dalla pagina (sfondo di documenti, bagliore
    // attorno agli strumenti, caselle che tremano, orbite, apertura animata), non restano fermi. La vecchia «Leggere» vale «No».
    const a = p.anim === 'off' || p.anim === 'light' ? 'off' : 'full';
    document.documentElement.dataset.anim = a;
    try { if (typeof BgFlow !== 'undefined') BgFlow.apply(); } catch (e) { console.warn(e); }
    // i loghi animati (in alto e in fondo): con «No» diventano fermi, con «Sì» tornano a girare subito, senza ricaricare
    const nuovo = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
    if (a === 'off') document.querySelectorAll('.logo-live').forEach(s => { try { s.replaceWith(nuovo(Brand.logoSvg(+s.dataset.liveSize || 32, { title: s.getAttribute('aria-label') || 'file360', live: true }))); } catch { } });
    else document.querySelectorAll('svg[data-live-size]').forEach(s => { try { s.replaceWith(nuovo(Brand.logoSvg(+s.dataset.liveSize || 32, { title: s.getAttribute('aria-label') || 'file360', live: true }))); } catch { } });
  };
  return {
    get prof() { return p.prof || null; }, get anim() { return p.anim === 'off' || p.anim === 'light' ? 'off' : 'full'; }, get asked() { return !!p.asked; },
    profile() { return PROFILES.find(x => x[0] === p.prof) || null; },
    set(o) { Object.assign(p, o); try { localStorage.setItem(K, JSON.stringify(p)); } catch { } apply(); },
    apply,
  };
})();
const Onboard = (() => {
  // la scelta del lavoro: facoltativa, solo dal menu ☰ (nessuna domanda all'avvio). Le animazioni si scelgono nel menu.
  function show() {
    let m = null;
    const pick = id => { Prefs.set({ prof: id, asked: true }); m?.close(); if (!routeId()) showHome(); if (typeof Drawer !== 'undefined') Drawer.refresh?.(); };
    const cur = Prefs.prof;
    const box = h('div', { class: 'ob' },
      h('div', { class: 'ob-head' }, h('h2', {}, 'Il tuo lavoro'),
        h('p', { class: 'muted' }, 'Facoltativo: metto in cima gli strumenti che ti servono di più. Tutti gli altri restano a portata di mano.')),
      h('div', { class: 'ob-grid', role: 'radiogroup', 'aria-label': 'Lavoro' }, PROFILES.map(([id, label, icn]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(cur === id), class: 'ob-p' + (cur === id ? ' on' : ''), onclick: () => pick(id) }, ic(icn, 22), h('span', {}, label)))),
      h('div', { class: 'ob-foot' }, cur ? h('button', { class: 'btn ghost', onclick: () => pick(null) }, 'Nessuna preferenza') : null, h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla')));
    m = modal([box], { width: 760, cls: 'ob-modal', label: 'Il tuo lavoro' });
    box.querySelector('.ob-p.on, .ob-p')?.focus();
  }
  return { show };
})();
// in home, sotto il riquadro del file: gli strumenti utili a tutti, e quelli del tuo lavoro
function showHome() {
  runCleanups(); Stato.gen++; Stato.strumento = null; Stato.soggetto = ''; Stato.input = []; markRail('');
  Flow.onOpen(null);
  setMeta('');
  const main = $('#main');
  // chi torna (ha preferiti, strumenti usati o lavori salvati) vuole lavorare: la presentazione si fa piccola
  const back = (typeof Favs !== 'undefined' && Favs.list().length) || (typeof Recents !== 'undefined' && Recents.get().length);
  if (typeof Favs !== 'undefined') { const marks = () => document.querySelectorAll('.home .tl-w').forEach(w => { const on = Favs.has(w.dataset.id); w.classList.toggle('fav', on); w.querySelector('.fav-star')?.replaceWith(favStar(w.dataset.id)); }); Favs.on(marks); onLeave(() => Favs.off(marks)); }
  main.replaceChildren(h('div', { class: 'home' + (back ? ' back' : '') + (showHome.seen ? '' : ' enter') },
    // Orbita: in alto il file e gli strumenti che gli girano intorno; il riquadro del file (documento aperto, preferiti,
    // lavori da riprendere) subito sotto; poi i più usati e tutti i servizi, per categoria o per attività
    ...(() => { const [hero, ...resto] = Orbita.home(); const work = h('div', { class: 'home-left orb-work' }, Flow.homePanel()); const dentro = Orbita.posa(hero, work); requestAnimationFrame(() => Orbita.scura(hero)); return [hero, ...(dentro ? [] : [work]), ...resto]; })(),
    workRow(),
    typeof Ads !== 'undefined' ? Ads.slot('home') : null,
    seoHome(),
    siteFoot()));
  // in cima; la prima volta nel fotogramma successivo, che impagina comunque: qui forzerebbe stile e impaginazione
  // della pagina intera dentro il compito dell'avvio
  if (showHome.seen) main.scrollTop = 0; else requestAnimationFrame(() => { if (main.scrollTop) main.scrollTop = 0; });
  showHome.seen = true;
  if (typeof Counter !== 'undefined') Counter.show();
}
/* «Il tuo lavoro» in home: progetti, ricette e attività con quello che contengono, a un clic */
function workRow() {
  if (!Object.keys(PAGES).length) return null;
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'poco fa' : m < 60 ? `${m} min fa` : m < 1440 ? `${Math.round(m / 60)} ore fa` : m < 2880 ? 'ieri' : new Date(t).toLocaleDateString('it-IT'); };
  const card = (id, empty) => {
    const P = PAGES[id]; if (!P) return null;
    const stat = h('span', { class: 'wk-n' }), sub = h('span', { class: 'wk-s muted small' }, empty);
    const el = h('a', { class: 'wk', href: '#' + id, dataset: { id }, style: { '--hue': P.hue }, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); nav(id); } },
      h('span', { class: 'wk-ic' }, ic(P.icon, 20)), h('span', { class: 'wk-t' }, h('b', {}, P.title, stat), sub), h('span', { class: 'wk-go' }, ic('arrow', 16)));
    // il testo completo resta a disposizione anche quando la riga si accorcia (titolo del riquadro)
    new MutationObserver(() => { el.title = sub.textContent; }).observe(sub, { childList: true, characterData: true, subtree: true }); el.title = sub.textContent;
    return { el, stat, sub };
  };
  const pj = card('progetti', 'Ogni file che apri diventa un progetto, con versioni e risultati.');
  const rc = card('ricette', 'Salva una sequenza di passaggi e rilanciala con un clic.');
  const at = card('attivita', 'Il registro di ogni operazione, esportabile.');
  (async () => {
    try {
      if (pj && typeof Projects !== 'undefined') { const a = await Projects.list(); if (a.length) { pj.stat.textContent = a.length; pj.sub.textContent = `Ultimo: «${a[0].name}» · ${ago(a[0].updated)}`; } }
      if (rc && typeof Ricette !== 'undefined') { const a = Ricette.list(); if (a.length) { rc.stat.textContent = a.length; rc.sub.textContent = a.slice(0, 2).map(r => r.name).join(' · ') + (a.length > 2 ? ` e altre ${a.length - 2}` : ''); } else rc.sub.textContent = 'Parti da un modello: «Pronto per PEC», «Archivio ricercabile»…'; }
      if (at && typeof Activity !== 'undefined') { const a = await Activity.list(); if (a.length) { const today = new Date().toDateString(), n = a.filter(e => new Date(e.at).toDateString() === today).length; at.stat.textContent = a.length; at.sub.textContent = `Ultima: ${a[0].toolName} · ${ago(a[0].at)}${n ? ` · ${n} oggi` : ''}`; } }
    } catch (e) { console.warn(e); }
  })();
  return h('section', { class: 'work-row', 'aria-label': 'Il tuo lavoro' }, h('div', { class: 'wr-h' }, h('h2', {}, 'Il tuo lavoro'), h('span', { class: 'muted small' }, 'Salvato solo in questo browser')),
    h('div', { class: 'wr-l' }, [pj, rc, at].filter(Boolean).map(c => c.el)));
}

/* sul telefono: invito (una volta, chiudibile) ad aggiungere file360 alla schermata Home, così si apre come un'app */
export const InstallTip = {
  K: 'officina.installTip',
  standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  el() {
    if (!IS_TOUCH || IS_ARTIFACT || this.standalone() || !/^https:$/.test(location.protocol)) return null;
    if (typeof Installa !== 'undefined' && !Installa.proponibile()) return null;
    try { if (localStorage.getItem(this.K)) return null; } catch { return null; }
    const ios = IS_IOS, box = h('div', { class: 'inst-tip' }, h('span', { class: 'inst-ic' }, ic('phone', 20)),
      h('div', { class: 'inst-t' }, h('b', {}, 'Usala come un’app'), h('span', { class: 'muted small' }, 'Si apre a tutto schermo, apre i tuoi file e funziona anche senza internet.')),
      typeof Installa !== 'undefined' ? h('button', { type: 'button', class: 'btn primary sm', onclick: () => Installa.installa() }, ios ? 'Come si fa' : 'Installa') : null,
      h('button', { class: 'icon-btn', title: 'Chiudi', 'aria-label': 'Chiudi', onclick: () => { try { localStorage.setItem(this.K, '1'); } catch { } box.remove(); } }, ic('x', 16)));
    return box;
  },
};
function showPage(id) {
  runCleanups(); Stato.gen++; Stato.strumento = null; Stato.soggetto = ''; Stato.input = []; markRail(id);
  Flow.onOpen(null);
  const P = PAGES[id];
  document.title = P.title + ' · file360';
  const main = $('#main');
  const body = h('div', { class: 'page-body' });
  main.replaceChildren(h('div', { class: 'tool page', style: { '--hue': P.hue } },
    h('div', { class: 'toolhead' }, iconBtn('back', 'Home', () => nav('')), h('div', { class: 't-ic' }, ic(P.icon, 22)), h('div', { class: 'th-text' }, h('h1', {}, P.title), h('p', { title: P.desc }, P.desc))),
    body), siteFoot());
  main.scrollTop = 0;
  try { P.render(body); } catch (e) { Errors.show(e); }
}
// arrivano con ogni strumento (fuori dall'avvio): l'animazione accanto al riquadro del file, quella dell'attesa, i testi della pagina
const CON_LO_STRUMENTO = ['Promo', 'Loader', 'SEO_TESTI'];
export function openTool(id, preload, { fresh = false } = {}) {
  const fn = TOOLS[id]?.avvio;
  // il codice dello strumento non è ancora arrivato (sito, prima visita, rete lenta): la cornice subito, lo strumento appena
  // il codice c'è; la pagina non si ferma mai ad aspettare la rete
  if (!carica.pronto(fn, ...CON_LO_STRUMENTO)) {
    const g = ++Stato.gen, t = TOOLS[id];
    runCleanups(); markRail(id); setMeta(id);
    $('#main').replaceChildren(h('div', { class: 'tool', style: { '--hue': t.hue }, 'aria-busy': 'true' },
      h('div', { class: 'toolhead' }, iconBtn('back', 'Home', () => nav('')), h('div', { class: 't-ic' }, ic(t.icon, 22)), h('div', { class: 'th-text' }, h('h1', {}, t.title), h('p', { title: t.desc }, t.desc))),
      h('div', { class: 'stage' }, h('div', { class: 'tool-attesa', role: 'status', hidden: true }, h('div', { class: 'spinner-brand', html: Brand.spinnerSvg(40) }), h('span', { class: 'muted' }, 'Preparo lo strumento…')))));
    // l'attesa si vede solo se dura: di solito il modulo è pronto in poche decine di millisecondi e lo spinner sarebbe un lampo
    setTimeout(() => { if (Stato.gen === g) $('#main .tool-attesa')?.removeAttribute('hidden'); }, 200);
    // senza rete il codice non arriva: al posto dell'attesa infinita, il motivo e «Riprova» (la Home resta in alto a sinistra)
    carica(fn, ...CON_LO_STRUMENTO).then(() => { if (Stato.gen === g) openTool(id, preload, { fresh }); }, e => {
      if (Stato.gen !== g) return;
      $('#main .tool')?.removeAttribute('aria-busy');
      const a = $('#main .tool-attesa'); a?.removeAttribute('hidden');
      a?.replaceChildren(h('span', {}, e.message || 'Impossibile scaricare lo strumento.'), h('button', { type: 'button', class: 'btn primary', onclick: () => openTool(id, preload, { fresh }) }, 'Riprova'));
    });
    return;
  }
  const avvia = carica.subito(fn)[fn]; warmLibs(id);
  runCleanups(); Stato.gen++;
  document.querySelectorAll('#toasts .toast.act').forEach(t => t.remove());
  const t = TOOLS[id]; Stato.strumento = id; Stato.soggetto = ''; Stato.input = []; markRail(id);
  if (typeof Recents !== 'undefined') Recents.push(id);
  if (typeof Scoperta !== 'undefined') Scoperta.apri(id);
  Flow.onOpen(id);
  if (!preload && !fresh) preload = Flow.preloadFor(id);
  setMeta(id);
  const main = $('#main');
  const stage = h('div', { class: 'stage' });
  const changeBtn = h('button', { class: 'btn sm ghost', hidden: true, title: 'Lavora su un altro file', onclick: async () => { if (Flow.active() && !(await Flow.closeDoc())) return; openTool(id, null, { fresh: true }); } }, ic('upload', 16), h('span', { class: 'th-l' }, 'Altro file'));
  const barSlot = h('div', { class: 'docbar-slot' });
  const fillBar = () => barSlot.replaceChildren(...[Flow.bar(id)].filter(Boolean));
  const view = h('div', { class: 'tool', style: { '--hue': t.hue } },
    h('div', { class: 'toolhead' },
      iconBtn('back', 'Home', () => nav('')),
      // arrivati qui dal visore (un file aperto da Esplora file o con «Apri»): si torna con un clic al file, come lo si era lasciato
      id !== 'apri' && typeof Apri !== 'undefined' && Apri.ha() ? h('button', { class: 'btn sm th-visore', title: 'Torna al file che stavi guardando', onclick: () => Apri.torna() }, ic('eye', 16), h('span', { class: 'th-l' }, 'Torna alla visualizzazione')) : null,
      h('div', { class: 't-ic' }, ic(t.icon, 22)),
      h('div', { class: 'th-text' }, h('h1', {}, (IS_SITE && SEO.P[id] && SEO.P[id].h1) || t.title), h('p', { title: t.desc }, t.desc)),
      famTabs(id),
      typeof Favs !== 'undefined' ? (() => { const b = h('button', { class: 'icon-btn th-fav' + (Favs.has(id) ? ' on' : ''), 'aria-pressed': String(Favs.has(id)), title: Favs.has(id) ? 'Togli dai preferiti' : 'Aggiungi ai preferiti (in cima alla barra e nella ricerca)', onclick: () => { const on = Favs.toggle(id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = on ? 'Togli dai preferiti' : 'Aggiungi ai preferiti (in cima alla barra e nella ricerca)'; b.replaceChildren(ic(on ? 'star' : 'star-o', 18)); toast(on ? `«${t.short}» tra i preferiti` : `«${t.short}» tolto dai preferiti`); } }, ic(Favs.has(id) ? 'star' : 'star-o', 18)); return b; })() : null,
      // un problema mentre si usa lo strumento: si segnala da qui, con lo strumento e (se lo vuoi) il file in uso
      h('button', { class: 'btn sm ghost th-sg', title: 'Segnala un problema con questo strumento', 'aria-label': 'Segnala un problema con questo strumento', onclick: () => segnala({ tipo: 'problema', extra: { segnalato: 'durante l’uso' } }) }, ic('comment', 16), h('span', { class: 'th-l' }, 'Segnala')),
      changeBtn),
    typeof Scoperta !== 'undefined' ? Scoperta.riga(id) : null,
    barSlot,
    stage);
  fillBar();
  main.replaceChildren(view); main.scrollTop = 0;
  // gli avvisi (in alto a destra sul computer) si mettono sotto intestazione e barra del documento
  if (typeof ResizeObserver !== 'undefined') {
    const th = view.firstChild, setH = () => document.documentElement.style.setProperty('--toolhead-h', (th.offsetHeight + barSlot.offsetHeight) + 'px');
    const ro = new ResizeObserver(setH); ro.observe(th); ro.observe(barSlot); onLeave(() => ro.disconnect());
  }
  const seoBox = seoTool(id);
  const withDz = () => [dropzone(t, begin), seoBox].filter(Boolean);
  const begin = async files => {
    const gen = Stato.gen;
    Stato.soggetto = files.length === 1 ? (files[0]?.name || '') : files.length > 1 ? `${files.length} file` : '';
    Stato.input = [...files];
    if (!files._fromSession && typeof Counter !== 'undefined') Counter.files(files);
    if (files.length && typeof Scoperta !== 'undefined') Scoperta.file(id);
    if (seoBox) seoBox.remove();
    try {
      const had = Flow.active();
      await Flow.loaded(id, files);
      if (!had || !files._fromSession) fillBar();
      // file del tipo sbagliato per questo strumento (un PDF in «Immagini in PDF», in «XBRL»…): lo si dice subito, con lo
      // strumento adatto, invece di un errore generico a metà lavoro. Anche negli strumenti che leggono file non PDF: un ZIP
      // in «Rileva AI» o un DOCX in «Contratto» si fermano qui; passa solo un file senza estensione (decide lo strumento)
      if (files.length && t.accept && !files.some(f => matchAccept(t.accept, f) || (/pdf/.test(t.accept) && isPdf(f)) || (/image/.test(t.accept) && isImage(f)) || (t.anyFile && !/\.[a-z0-9]{1,6}$/i.test(f.name || '')))) {
        const f = files[0], kind = typeof Flow !== 'undefined' ? Flow.kindOf(f) : 'other', ext = (f.name.match(/\.([^.]+)$/)?.[1] || '').toUpperCase();
        const sugg = ({ pdf: { immagini: ['immaginipdf', 'unisci'], xbrl: ['analisi'], vettoriale: ['immaginipdf'] }, img: { xbrl: ['immagini'], fatture: ['immagini'] } }[kind] || {})[id] || [];
        const what = kind === 'pdf' ? 'un PDF' : kind === 'img' ? 'un’immagine' : ext ? `un file ${ext}` : 'un file di un altro tipo';
        const e = codedError(`«${f.name}» è ${what}: «${t.title}» lavora con ${acceptLabel(t.accept)}.${sugg.length ? ' Per questo file prova ' + sugg.filter(k => TOOLS[k]).map(k => '«' + TOOLS[k].title + '»').join(' o ') + '.' : ''}`, 'FORMAT');
        e.file = f;
        if (sugg.length && typeof toastActions === 'function') setTimeout(() => toastActions(`Apri «${f.name}» con:`, sugg.filter(k => TOOLS[k]).map(k => [TOOLS[k].short || TOOLS[k].title, () => handoff(k, f)]), 12000), 50);
        throw e;
      }
      await avvia(stage, files, t, t.opz);
      if (gen === Stato.gen && stage.querySelector('.ws') && !t.resume) changeBtn.hidden = false;   // chi riprende il lavoro (Fatture) ha già «Aggiungi» e «Svuota»
    } catch (e) {
      Busy.hide();
      if (gen !== Stato.gen) return;
      const info = Errors.show(e, { tool: id, file: e?.file || (files.length === 1 ? files[0] : null), retry: files.length ? () => openTool(id, files) : null, inline: true });
      // un file che non si è potuto aprire (rotto, non un PDF, sparito) non resta come «documento aperto»
      if (!files._fromSession && info && ['invalid', 'format', 'missing'].includes(info.kind) && Flow.active() && Flow.state()?.n === 1) { Flow.close(); fillBar(); }
      stage.replaceChildren(...withDz());
      const dzEl = stage.querySelector('.dropzone');
      // gli avvisi d'errore usciti durante l'apertura (file per file) dicono la stessa cosa del riquadro: via
      if (dzEl && info && info.kind !== 'abort') document.querySelectorAll('#toasts .toast.error').forEach(x => x.remove());
      if (dzEl && info && info.kind !== 'abort') {
        // riquadro d'errore: cosa è successo (titolo), perché (testo, con il nome del file se non c'è già), cosa fare (pulsanti)
        const fname = files.length === 1 || e?.file ? (e?.file || files[0])?.name : '';
        const text = fname && !info.text.includes(fname) ? `«${fname}»: ${info.text}` : info.text;
        const acts = info.actions.slice(0, 2);
        dzEl.prepend(h('div', { class: 'dz-err', role: 'alert', onclick: ev => ev.stopPropagation() }, ic('alert', 18, 2.2),
          h('div', { class: 'dz-err-b' }, h('b', {}, files.length > 1 && !e?.file ? 'I file non si sono potuti aprire' : info.title), h('span', {}, text + (acts.length ? '' : ' Scegli un altro file.')),
            acts.length ? h('div', { class: 'dz-err-a' }, acts.map(([l, fn], i) => h('button', { class: 'btn sm' + (i ? '' : ' primary'), onclick: ev => { ev.stopPropagation(); fn(); } }, l))) : null)));
      }
    }
  };
  if (preload) {
    const list = Array.isArray(preload) ? acceptFiles(t, preload) : [preload];
    if (preload._fromSession) list._fromSession = true;
    if (list.length) begin(list); else stage.append(...withDz());
  } else if (!fresh && t.resume && t.resume()) begin([]);   // il lavoro lasciato a metà (es. il registro delle fatture)
  else {
    stage.append(...withDz());
    // pagina ricaricata dentro uno strumento: se c'è un lavoro lasciato a metà lo si propone qui, sopra il riquadro del file
    if (!fresh && typeof Resume !== 'undefined' && t.pdfIn !== false) { try { const rc = Resume.card(() => openTool(id)); if (rc) stage.prepend(h('div', { class: 'tool-resume' }, rc)); } catch (e) { console.warn(e); } }
  }
}

// il file corrisponde ai formati dichiarati dallo strumento (estensioni o tipi, come nell'attributo accept)
function matchAccept(accept, f) {
  const name = (f.name || '').toLowerCase(), type = (f.type || '').toLowerCase();
  return String(accept).split(',').map(x => x.trim().toLowerCase()).filter(Boolean).some(tk => tk.startsWith('.') ? name.endsWith(tk) : tk.endsWith('/*') ? type.startsWith(tk.slice(0, -1)) : type === tk);
}
function acceptLabel(accept) {
  const ex = [...new Set(String(accept).split(',').map(x => x.trim()).filter(x => x.startsWith('.')).map(x => x.slice(1).toUpperCase()))];
  const img = /image\//.test(accept);
  return (img ? 'immagini' + (ex.length ? ' (' + ex.filter(x => !/^(JPEG|JFIF|TIF|HEIF)$/.test(x)).slice(0, 8).join(', ') + ')' : '') : ex.length ? 'file ' + ex.join(', ') : 'altri tipi di file');
}
export function acceptFiles(t, list) {
  const okImg = /image/.test(t.accept);
  const files = [...list].filter(f => t.anyFile || isPdf(f) || okImg && isImage(f));
  const skipped = list.length - files.length;
  if (skipped) {
    // file giusto, strumento sbagliato: si propone quello adatto (un .p7m in OCR → Firme, una fattura XML → Fatture…)
    const other = [...list].filter(f => !files.includes(f));
    const kinds = other.map(f => typeof Flow !== 'undefined' ? Flow.kindOf(f) : 'other');
    const dest = { fattura: 'fatture', xbrl: 'xbrl', p7m: 'firme', img: 'immagini', pdf: null, zip: 'fatture', office: 'officepdf' }[kinds[0]];
    const same = kinds.every(k => k === kinds[0]);
    if (dest && same && TOOLS[dest] && dest !== Stato.strumento && typeof toastActions === 'function')
      toastActions(`${plural(skipped, 'file non adatto', 'file non adatti')} a ${t.short}: ${kinds[0] === 'img' ? 'sono immagini' : 'si apr' + (skipped > 1 ? 'ono' : 'e') + ' con ' + TOOLS[dest].short}.`, [[`Apri in ${TOOLS[dest].short}`, () => handoff(dest, other)]], 9000);
    else toast(`${plural(skipped, 'file ignorato', 'file ignorati')}: formato non supportato`, 'error');
  }
  return t.multiple ? files : files.slice(0, 1);
}
/* mentre si sceglie il file (finestra di sistema) o lo si trascina: si preparano il motore PDF e le librerie dello strumento */
function prewarm(t) {
  const id = Object.keys(TOOLS).find(k => TOOLS[k] === t) || '';
  setTimeout(() => { try { if (!t || t.pdfIn !== false) PdfJs.pronta().catch(() => { }); warmLibs(id, true); } catch (e) { console.warn(e); } }, 30);
}
addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { const t = TOOLS[Stato.strumento]; prewarm(t || null); } }, { once: false, passive: true });
// sul computer: «Scansiona col telefono» (lo scanner dal vivo del telefono, le pagine arrivano già raddrizzate)
/* —— file da una cartella trascinata (anche sottocartelle) —— */
export async function filesFromDrop(dt) {
  const direct = dt.files ? [...dt.files] : [];
  const entries = [];
  if (dt.items && dt.items.length && dt.items[0].webkitGetAsEntry) for (const it of [...dt.items]) { if (it.kind && it.kind !== 'file') continue; const en = it.webkitGetAsEntry(); if (en) entries.push(en); }
  if (!entries.some(e => e.isDirectory)) return direct;
  const out = [];
  const walk = async en => {
    // il percorso dentro la cartella resta sul file (_rel): serve a chi ricrea le cartelle, come Dividi ZIP
    if (en.isFile) await new Promise(res => en.file(f => { try { f._rel = String(en.fullPath || '').replace(/^\/+/, ''); } catch { } out.push(f); res(); }, res));
    else if (en.isDirectory) { const r = en.createReader(); let batch; do { batch = await new Promise(res => r.readEntries(res, () => res([]))); for (const e of batch) await walk(e); } while (batch.length); }
  };
  for (const en of entries) { try { await walk(en); } catch (e) { /* voce saltata */ } }
  return out.length ? out : direct;
}

const NO_TELEFONO = new Set(['verificapdfa', 'autentica', 'immaginipdf']);
function telefonoButton(t, onFiles) {
  if (IS_TOUCH || t.anyFile || !/\.pdf|image/.test(t.accept || '')) return null;
  const id = Object.keys(TOOLS).find(k => TOOLS[k] === t); if (NO_TELEFONO.has(id)) return null;
  const img = !/\.pdf/.test(t.accept || '');
  return h('button', { type: 'button', class: 'btn sm ghost dz-tel', title: 'Usa il telefono come scanner', onclick: async e => {
    e.stopPropagation();
    const { Telefono } = await carica('Telefono');
    const f = await Telefono.chiedi('scan', { per: t.short, uscita: img ? 'img' : 'pdf', multiplo: !!t.multiple });
    if (f?.length) { const ok = acceptFiles(t, f); if (ok.length) onFiles(ok); }
  } }, ic('phone', 15), 'Scansiona col telefono');
}
function dropzone(t, onFiles) {
  const input = h('input', { type: 'file', class: 'dz-input', accept: /\.pdf/.test(t.accept) ? t.accept + ',.p7m,.tsd,.m7m' : t.accept || undefined, multiple: t.multiple, hidden: true,
    onchange: () => { const f = acceptFiles(t, input.files); input.value = ''; if (f.length) onFiles(f); } });
  const dirInput = t.folder ? h('input', { type: 'file', multiple: true, hidden: true, webkitdirectory: '', directory: '', onchange: () => { const f = acceptFiles(t, dirInput.files); dirInput.value = ''; if (f.length) onFiles(f); } }) : null;
  const dz = h('div', { class: 'dropzone',
    onclick: () => { prewarm(t); input.click(); },
    onkeydown: e => { if (e.target !== dz) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
    ondragover: e => { e.preventDefault(); dz.classList.add('over'); },
    ondragleave: () => dz.classList.remove('over'),
    ondrop: async e => { e.preventDefault(); dz.classList.remove('over'); const f = acceptFiles(t, t.folder ? await filesFromDrop(e.dataTransfer) : e.dataTransfer.files); if (f.length) onFiles(f); } },
    h('div', { class: 'dz-ic' }, ic('upload', 34)),
    t.dzTitle ? h('h2', { class: 'dz-t' }, t.dzTitle) : h('h2', { class: 'dz-t' }, h('span', { class: 'dz-mouse' }, t.pdfIn === false ? 'Trascina qui le tue foto' : t.multiple ? 'Trascina qui i tuoi file' : 'Trascina qui il tuo file'),
      h('span', { class: 'dz-touch' }, t.pdfIn === false ? 'Scegli o scatta le foto' : t.multiple ? 'Scegli i file dal telefono' : 'Scegli il file dal telefono')),
    h('p', {}, t.dzText ? t.dzText : t.anyFile ? 'File firmato (.p7m, .tsd, .m7m) o PDF con firma digitale' : t.pdfIn === false ? 'JPG, PNG, HEIC, TIFF, WebP, GIF, BMP' : /image/.test(t.accept) ? 'PDF o immagini (JPG, PNG, HEIC…)' : 'Documento PDF'),
    t.folder && CAN_PICK_DIR ? (t.folderFirst
      // chi lavora con le cartelle (ZIP): la cartella è la strada principale, i file subito accanto
      ? h('div', { class: 'row dz-btns' }, h('button', { type: 'button', class: 'btn primary dz-dir', onclick: e => { e.stopPropagation(); dirInput.click(); } }, ic('folder', 18), 'Scegli una cartella'),
        h('button', { type: 'button', class: 'btn dz-pick' }, ic('file', 18), 'Scegli i file'))
      : h('div', { class: 'row dz-btns' }, h('button', { type: 'button', class: 'btn primary dz-pick' }, ic('file', 18), 'Scegli i file'),
        h('button', { class: 'btn', onclick: e => { e.stopPropagation(); dirInput.click(); } }, ic('layers', 18), 'Cartella')))
      // senza file è la strada principale (es. il contratto da compilare): quel pulsante viene prima ed è il principale
      : t.noFileFirst ? h('div', { class: 'row dz-btns' }, h('button', { type: 'button', class: 'btn primary dz-nofile', onclick: e => { e.stopPropagation(); onFiles([]); } }, ic(t.noFileIcon || 'type', 18), t.noFile), h('button', { type: 'button', class: 'btn dz-pick' }, ic('file', 18), t.pickLabel || 'Scegli il file'))
      : h('button', { type: 'button', class: 'btn primary dz-pick' }, ic('file', 18), t.multiple ? 'Scegli i file' : 'Scegli il file'),
    // al telefono: foto del documento direttamente dalla fotocamera (poi raddrizzata e pulita dallo strumento)
    !t.noCamera && (t.pdfIn === false || /image/.test(t.accept || '')) ? cameraButton(f => { const ok = acceptFiles(t, f); if (ok.length) onFiles(ok); }, { label: t.pdfIn === false ? 'Scatta una foto' : 'Fotografa il documento' }) : null,
    telefonoButton(t, onFiles),
    typeof Cloud !== 'undefined' ? h('button', { class: 'btn sm ghost dz-cloud cloud-btn', title: 'Apri dal cloud', onclick: async e => { e.stopPropagation(); const f = await Cloud.pick({ multiple: !!t.multiple }); if (f?.length) { const ok = acceptFiles(t, f); if (ok.length) onFiles(ok); } } }, ic('cloud', 15), 'Apri dal cloud') : null,
    t.noFile && !t.noFileFirst ? h('button', { type: 'button', class: 'btn dz-nofile', onclick: e => { e.stopPropagation(); onFiles([]); } }, ic(t.noFileIcon || 'type', 18), t.noFile) : null,
    h('div', { class: 'dz-note' }, ic('shield', 15), IS_SITE ? (t.multiple ? 'I file vengono elaborati nel browser, senza caricarli su un server' : 'Il file viene elaborato nel browser, senza caricarlo su un server') : 'Il file viene elaborato solo sul tuo dispositivo, senza caricamenti online'),
    input, dirInput);
  const wrap = h('div', { class: 'dz-wrap' }, dz);
  // accanto: la breve animazione che mostra come funziona (in loop, parte da sola)
  try {
    const id = Object.keys(TOOLS).find(k => TOOLS[k] === t); const pv = Moduli.Promo?.card(id, t);
    // accanto: l'animazione e, sugli schermi larghi, lo spazio sponsor
    const ad = pv && typeof Ads !== 'undefined' ? Ads.slot('tool-side', id) : null;
    if (pv) { wrap.classList.add('with-pv'); wrap.append(ad ? h('div', { class: 'dz-col' }, pv, ad) : pv); }
  } catch (e) { console.warn(e); }
  return wrap;
}

export function route() {
  closeAllModals(); Jobs.onNavigate();
  const id = routeId();
  const pre = pendingHandoff; pendingHandoff = null;
  const visore = id === 'apri' && typeof Apri !== 'undefined' && Apri.ha();
  const show = () => { if (TOOLS[id]) openTool(id, pre); else if (PAGES[id]) showPage(id); else if (visore) Apri.pagina(); else showHome(); };
  // il primo disegno è immediato; poi il cambio di schermata è un passaggio (se il browser lo sa fare e il movimento non è ridotto)
  const kb = route.started && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected || document.activeElement.closest('.cmd-overlay, .rail, .top-work, .intents, .home-tools, .wb-tools, .wb-fun'));
  if (typeof UX !== 'undefined' && route.started) UX.transition(show, id); else show();
  if (kb && !OPEN_MODALS.size) requestAnimationFrame(() => { const t = document.querySelector('#main h1'), ae = document.activeElement; if (t && (!ae || ae === document.body || !ae.isConnected || ae.closest('.cmd-overlay'))) { t.tabIndex = -1; try { t.focus({ preventScroll: true }); } catch { } } });
  route.started = true;
  // nel sito l'indirizzo è sempre quello della pagina dello strumento (anche arrivando da un vecchio link con #)
  if (PATH_MODE && !PAGES[id] && !visore) { const want = urlFor(TOOLS[id] ? id : ''); if (location.pathname !== want || location.hash) history.replaceState(null, '', want + location.search); }
  // messaggi dello studio da leggere: il pulsante in basso segue la pagina (sparisce nella chat)
  if (Moduli.Rete?.pillola) setTimeout(() => Moduli.Rete.pillola(), 400);
  // «Lo sapevi?»: si chiude entrando in uno strumento; nelle altre sezioni (home, Progetti, Attività…) può arrivare
  if (typeof Scoperta !== 'undefined') Scoperta.pagina(id);
}

/* =====================================================================
   Preferiti e Command Palette — accesso rapido agli strumenti
   ===================================================================== */
