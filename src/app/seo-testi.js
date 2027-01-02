/* file360 · i testi delle pagine degli strumenti: titolo e descrizione (motori di ricerca, anteprime dei link), h1 e h2,
   strumenti correlati, come si usa (passi) e domande frequenti. Una voce per strumento, l'unico posto dove si scrivono.
   Arrivano con lo strumento (CON_LO_STRUMENTO in navigazione.js) e nelle pagine prerenderizzate sono già
   nell'HTML; nel nucleo resta solo l'indirizzo di ogni pagina (SEO.slug), che serve subito ai collegamenti della home. */
export const SEO_TESTI = {
  unisci: {
    title: 'Unire PDF online gratis, anche con immagini',
    desc: 'Unisci più PDF e immagini in un unico file, nell’ordine che vuoi. Gratis e senza limiti, senza registrazione né upload su server. Trascina i file e inizia.',
    h1: 'Unisci PDF',
    h2: 'Come unire due o più PDF in un unico file',
    rel: ['comprimi', 'ordina', 'numeri'],
    steps: ['Trascina i PDF (e, se vuoi, foto JPG o PNG) nel riquadro.', 'Riordinali trascinandoli o con le frecce.', 'Premi «Unisci» e scarica il PDF unico.'],
    faq: [
      [
        'Come unisco due PDF in uno solo?',
        'Trascina i due file nel riquadro, mettili nell’ordine giusto trascinandoli o con le frecce e premi «Unisci»: ' +
          'scarichi subito un unico PDF. Funziona allo stesso modo con tre, dieci o cinquanta file.',
      ],
      [
        'Posso unire i PDF dal telefono?',
        'Sì: dal browser di Android o iPhone scegli i PDF (e, se vuoi, le foto) dalla memoria del telefono, riordinali e scarica il PDF unico. Non serve installare app.',
      ],
      ['Posso unire PDF e immagini insieme?', 'Sì: JPG, PNG, HEIC e le altre immagini diventano pagine del PDF, nella posizione che scegli.'],
      ['C’è un limite al numero di file?', 'No, il limite è solo la memoria del dispositivo. Anche decine di documenti si uniscono in pochi secondi.'],
      ['I segnalibri e la qualità restano uguali?', 'Le pagine vengono copiate così come sono, senza ricompressione: testo, immagini e qualità non cambiano.'],
    ],
  },
  immagini: {
    title: 'JPG in PDF: converti foto, PNG e HEIC gratis',
    desc: 'Trasforma foto JPG, PNG e HEIC dell’iPhone in un PDF ordinato, con formato pagina e margini a scelta. Gratis e senza limiti. Scegli le foto e crea il PDF.',
    h1: 'JPG in PDF',
    h2: 'Come trasformare foto e immagini in un PDF',
    rel: ['unisci', 'comprimi', 'ocr'],
    steps: ['Scegli o scatta le foto, anche più di una.', 'Ordina le pagine e scegli formato, orientamento e margini.', 'Crea il PDF e scaricalo.'],
    faq: [
      [
        'Posso mettere più foto in un unico PDF?',
        'Sì: scegli tutte le foto insieme, ordinale trascinandole e ottieni un solo PDF con una foto per pagina, nel formato e con i margini che preferisci.',
      ],
      [
        'Come converto in PDF una foto HEIC dell’iPhone?',
        'Scegli la foto dalla galleria o trascinala nel riquadro: il formato HEIC viene letto direttamente, senza convertirlo prima in JPG, e l’orientamento viene rispettato.',
      ],
      ['Le foto HEIC dell’iPhone sono supportate?', 'Sì, insieme a JPG, PNG, TIFF multipagina, WebP, GIF e BMP. L’orientamento della foto viene rispettato.'],
      [
        'Posso fare un PDF dalle foto del telefono?',
        'Sì: dal telefono puoi scegliere le foto dalla galleria o scattarle al momento, e ottenere subito il PDF.',
      ],
      ['Le immagini perdono qualità?', 'No: le foto vengono inserite alla risoluzione originale, a meno che tu non scelga di ridurne il peso.'],
    ],
  },
  dividi: {
    title: 'Dividere PDF ed estrarre pagine gratis',
    desc: 'Dividi un PDF in più file: ogni pagina, ogni N pagine, per intervalli, o estrai solo le pagine che ti servono. Gratis e senza limiti. Prova ora.',
    h1: 'Dividi PDF',
    h2: 'Come dividere un PDF o estrarre solo alcune pagine',
    rel: ['ordina', 'unisci'],
    steps: [
      'Apri il PDF da dividere.',
      'Scegli come dividerlo: ogni pagina, ogni N pagine, per intervalli o selezionando le pagine.',
      'Scarica i file ottenuti, anche tutti insieme in un archivio ZIP.',
    ],
    faq: [
      [
        'Come salvo una sola pagina di un PDF?',
        'Seleziona la pagina nelle anteprime (o scrivi il suo numero negli intervalli) e scarica: ottieni un nuovo PDF con quella sola pagina, mentre l’originale resta intatto.',
      ],
      [
        'Posso dividere un PDF ogni 2 o ogni 10 pagine?',
        'Sì: con «Ogni N» scegli il numero di pagine per file e ottieni tanti file quanti servono, scaricabili tutti insieme in un archivio ZIP.',
      ],
      [
        'Posso estrarre solo alcune pagine?',
        'Sì: selezionale nelle anteprime o scrivi gli intervalli (per esempio 1-3, 7, 10-12) per ottenere un nuovo PDF con quelle pagine.',
      ],
      ['Come ricevo i file divisi?', 'Un solo file si scarica direttamente; più file arrivano in un archivio ZIP con i nomi in ordine.'],
      ['Il PDF originale viene modificato?', 'No: il documento di partenza resta intatto e ottieni nuovi file.'],
    ],
  },
  comprimi: {
    title: 'Comprimere PDF: riduci la dimensione gratis',
    desc: 'Riduci il peso dei PDF per email, PEC e portali con 4 livelli di compressione e confronta il peso prima e dopo. Gratis e senza limiti. Prova ora.',
    h1: 'Comprimi PDF',
    h2: 'Come ridurre la dimensione di un PDF per email e PEC',
    rel: ['pdfa', 'dividi', 'unisci'],
    steps: ['Trascina uno o più PDF.', 'Scegli il livello: senza perdita, consigliata, forte o massima.', 'Confronta il peso prima e dopo e scarica.'],
    faq: [
      [
        'Perché il mio PDF è così pesante?',
        'Quasi sempre per le immagini: scansioni e foto ad alta risoluzione occupano molto spazio. Un PDF di solo testo è ' +
          'già leggero, mentre una scansione può ridursi molto con i livelli «Consigliata», «Forte» o «Massima».',
      ],
      [
        'Il PDF è ancora troppo grande per il portale: cosa posso fare?',
        'Prova il livello «Forte» o «Massima» e controlla il peso indicato prima e dopo. Se il limite è molto basso, puoi anche dividere il documento in più parti con «Dividi PDF».',
      ],
      [
        'Quanto si riduce un PDF?',
        'Dipende dal contenuto: le scansioni e i PDF con molte foto si riducono molto; quelli di solo testo sono già leggeri e cambiano poco.',
      ],
      [
        'Il testo resta selezionabile?',
        'Con il livello «Senza perdita» sì: testo e qualità restano identici. Negli altri livelli le pagine diventano immagini; se ti serve il testo, passa poi il file all’OCR.',
      ],
      [
        'Posso comprimere un PDF per inviarlo via PEC?',
        'Sì: il livello «Consigliata» (150 dpi) è pensato per email e PEC; per i portali con limiti stretti c’è «Massima».',
      ],
    ],
  },
  modifica: {
    title: 'Modificare PDF online gratis: testo e firma',
    desc: 'Correggi il testo di un PDF come in Word, aggiungi testo, immagini, firma ed evidenziazioni. Editor gratis e senza limiti, senza account. Apri il PDF.',
    h1: 'Modifica PDF',
    h2: 'Come modificare il testo di un PDF e aggiungere una firma',
    rel: ['moduli', 'oscura', 'word'],
    steps: [
      'Apri il PDF da modificare.',
      'Fai clic sul testo per riscriverlo, oppure aggiungi testo, immagini, firma e forme.',
      'Salva e scarica il PDF modificato.',
    ],
    faq: [
      [
        'Come scrivo su un PDF?',
        'Apri il PDF e aggiungi un testo nel punto dove vuoi scrivere; per correggere una frase già presente fai clic sulla riga e riscrivila. Poi salva e scarica.',
      ],
      [
        'Posso modificare un PDF senza Adobe Acrobat?',
        'Sì: l’editor funziona nel browser, su computer e telefono, senza installare programmi e senza account.',
      ],
      [
        'Posso cambiare il testo già scritto nel PDF?',
        'Sì: fai clic su una riga e riscrivila. Il carattere, la dimensione e il colore originali vengono mantenuti il più possibile.',
      ],
      [
        'Posso firmare un PDF?',
        'Sì: disegna la firma o ricavala dalla foto di una firma su carta, poi posizionala dove serve. Per una firma digitale con valore legale serve invece il dispositivo di firma.',
      ],
      [
        'Funziona anche con i PDF scansionati?',
        'Sulle scansioni puoi aggiungere testo, immagini e firme; per riscrivere il testo esistente, la pagina si riconosce prima con l’OCR, con un clic.',
      ],
    ],
  },
  ruota: {
    title: 'Ruotare PDF: gira le pagine e salva gratis',
    desc: 'Ruota una pagina, quelle selezionate o tutto il PDF e salvalo nel verso giusto, senza perdere qualità. Gratis e senza limiti. Apri il PDF e ruotalo.',
    h1: 'Ruota PDF',
    h2: 'Come ruotare un PDF e salvarlo nel verso giusto',
    rel: ['ordina', 'ocr'],
    steps: ['Apri il PDF.', 'Ruota le pagine una per una, quelle selezionate o tutte insieme.', 'Salva il PDF con le pagine nel verso giusto.'],
    faq: [
      [
        'Come giro un PDF e lo salvo così?',
        'Ruota le pagine con le frecce e salva: il PDF scaricato si apre già nel verso giusto in qualsiasi programma, non solo qui.',
      ],
      ['Posso ruotare una sola pagina?', 'Sì: ogni pagina ha i suoi pulsanti di rotazione, oppure selezionane alcune e ruotale insieme.'],
      ['La rotazione resta salvata?', 'Sì: il PDF scaricato si apre già con le pagine nel verso giusto in qualsiasi programma.'],
      ['La qualità cambia?', 'No: la rotazione non ricomprime le pagine.'],
      [
        'Posso ruotare solo le pagine pari o dispari?',
        'Sì: seleziona in un clic le pagine pari, le dispari o tutte, poi ruotale a destra o a sinistra. È comodo per le scansioni fronte-retro.',
      ],
    ],
  },
  ordina: {
    title: 'Eliminare pagine PDF e riordinarle gratis',
    desc: 'Elimina le pagine che non servono, riordinale trascinandole, duplicale o aggiungi pagine bianche. Gratis e senza limiti, senza registrazione. Apri il PDF.',
    h1: 'Elimina e riordina pagine PDF',
    h2: 'Come eliminare, spostare e aggiungere pagine in un PDF',
    rel: ['dividi', 'unisci', 'ruota'],
    steps: ['Apri il PDF.', 'Trascina le anteprime per riordinarle, elimina, duplica o inserisci pagine bianche.', 'Salva il nuovo PDF.'],
    faq: [
      [
        'Come sposto una pagina in un PDF?',
        'Trascina l’anteprima della pagina nella nuova posizione: le altre si spostano da sole. Quando l’ordine è giusto, salva il nuovo PDF.',
      ],
      ['Posso eliminare più pagine insieme?', 'Sì: selezionale nelle anteprime e premi elimina una volta sola.'],
      ['Come elimino una pagina da un PDF?', 'Selezionala nelle anteprime e premi elimina; puoi rimuoverne anche più di una alla volta.'],
      ['Posso aggiungere una pagina bianca?', 'Sì, nel punto che preferisci, con lo stesso formato delle pagine vicine.'],
      [
        'Posso tornare all’ordine di partenza?',
        'Sì: «Ripristina ordine originale» annulla gli spostamenti; dopo il salvataggio le versioni precedenti del documento restano disponibili.',
      ],
    ],
  },
  numeri: {
    title: 'Numerare pagine PDF online gratis',
    desc: 'Aggiungi i numeri di pagina a un PDF («Pagina 1 di 12», «Pag. 1»), intestazione e piè di pagina, con anteprima dal vivo. Gratis e senza limiti. Prova ora.',
    h1: 'Numera pagine PDF',
    h2: 'Come inserire i numeri di pagina in un PDF',
    rel: ['unisci', 'pdfa'],
    steps: ['Apri il PDF.', 'Scegli posizione, formato e prima pagina da numerare; aggiungi intestazione e calce.', 'Controlla l’anteprima e scarica.'],
    faq: [
      [
        'Posso iniziare la numerazione da un numero diverso da 1?',
        'Sì: scegli il numero da cui iniziare a contare e le pagine da numerare, per esempio per continuare la numerazione di un altro documento o saltare la copertina.',
      ],
      ['Posso escludere la copertina?', 'Sì: puoi escludere la prima pagina, scegliere l’intervallo di pagine e il numero da cui iniziare a contare.'],
      [
        'Quali formati di numerazione ci sono?',
        '«Pagina 1», «Pagina 1 di 12», «Pag. 1» o un formato personalizzato, in sei posizioni, con carattere, dimensione e colore a scelta.',
      ],
      [
        'Posso aggiungere un’intestazione con il nome dello studio?',
        'Sì: intestazione e piè di pagina accettano testo libero, a sinistra, al centro o a destra.',
      ],
    ],
  },
  ocr: {
    title: 'OCR PDF gratis: scansioni ricercabili',
    desc: 'Riconosci il testo di PDF scansionati e foto: il documento diventa ricercabile e copiabile, con correzione dell’italiano. Gratis e senza limiti. Prova ora.',
    h1: 'OCR PDF',
    h2: 'Come rendere ricercabile un PDF scansionato',
    rel: ['word', 'excel', 'oscura'],
    steps: [
      'Carica la scansione o la foto del documento.',
      'Scegli la lingua e la qualità del riconoscimento.',
      'Scarica il PDF ricercabile, identico all’originale ma con il testo selezionabile.',
    ],
    faq: [
      [
        'Come copio il testo da un PDF scansionato?',
        'Passa la scansione all’OCR: il PDF che scarichi ha lo stesso aspetto dell’originale ma il testo si può ' +
          'selezionare, copiare e cercare. Se ti serve un documento da modificare, usa «PDF in Word».',
      ],
      [
        'Funziona con le foto dei documenti fatte col telefono?',
        'Sì: puoi caricare anche immagini JPG, PNG o HEIC; pagine storte o capovolte vengono raddrizzate prima del riconoscimento.',
      ],
      ['Quali lingue riconosce?', 'Italiano, inglese, francese, tedesco e spagnolo, anche insieme nello stesso documento.'],
      ['Le pagine storte o capovolte vengono corrette?', 'Sì: l’orientamento e l’inclinazione vengono rilevati e corretti prima del riconoscimento.'],
      [
        'La scansione viene inviata a un servizio esterno?',
        'No: il riconoscimento avviene nel browser. La prima volta si scaricano solo i modelli di lettura.',
      ],
    ],
  },
  word: {
    title: 'PDF in Word gratis: convertire in DOCX',
    desc: 'Converti PDF e scansioni in un Word modificabile, con tabelle, stili e immagini al loro posto. Gratis e senza limiti, senza registrazione. Prova ora.',
    h1: 'PDF in Word',
    h2: 'Come convertire un PDF in Word modificabile',
    rel: ['ocr', 'excel'],
    steps: [
      'Apri il PDF o la scansione.',
      'Avvia la conversione: le scansioni vengono prima riconosciute con l’OCR.',
      'Scarica il file .docx e modificalo in Word, LibreOffice o Google Documenti.',
    ],
    faq: [
      [
        'Come trasformo un PDF in un Word modificabile gratis?',
        'Apri il PDF, avvia la conversione e scarica il file .docx: lo modifichi in Word, LibreOffice o Google Documenti. Il servizio è gratuito e senza limiti di utilizzo.',
      ],
      [
        'La formattazione resta uguale?',
        'Paragrafi, tabelle, stili e immagini vengono ricostruiti al loro posto; nei layout molto elaborati (colonne, grafiche sovrapposte) può servire qualche ritocco nel documento Word.',
      ],
      ['Le tabelle restano tabelle?', 'Sì: righe e colonne vengono ricostruite come tabelle di Word, modificabili come quelle scritte a mano.'],
      ['Posso convertire un PDF scansionato in Word?', 'Sì: il testo della scansione viene riconosciuto con l’OCR e diventa testo modificabile.'],
      ['Loghi e firme vengono mantenuti?', 'Sì: restano immagini che puoi spostare o eliminare nel documento Word.'],
    ],
  },
  pdfa: {
    title: 'Convertire PDF in PDF/A gratis (1b e 2b)',
    desc: 'Crea PDF/A-1b o PDF/A-2b per Registro imprese, PEC, processo telematico e conservazione, con verifica di conformità. Gratis e senza limiti. Converti ora.',
    h1: 'Converti PDF in PDF/A',
    h2: 'Come trasformare un PDF in PDF/A-1b o PDF/A-2b',
    rel: ['verificapdfa', 'comprimi', 'firme'],
    steps: ['Trascina uno o più PDF.', 'Scegli la versione: PDF/A-1b o PDF/A-2b.', 'Controlla la verifica di conformità pagina per pagina e scarica i PDF/A.'],
    faq: [
      [
        'Che differenza c’è tra PDF e PDF/A?',
        'Il PDF/A è un PDF «autosufficiente» pensato per durare nel tempo: incorpora caratteri e colori e non può ' +
          'dipendere da elementi esterni. Per questo lo chiedono la conservazione digitale e molti portali pubblici.',
      ],
      [
        'Che cos’è il PDF/A?',
        'È la versione del PDF pensata per la conservazione a lungo termine: incorpora i caratteri e i colori e non dipende da elementi esterni.',
      ],
      ['Quale versione scegliere?', 'PDF/A-1b è la più accettata dai portali pubblici; PDF/A-2b consente trasparenze e una compressione migliore.'],
      [
        'Va bene per il deposito telematico?',
        'Sì: il formato prodotto è quello richiesto per gli atti del processo telematico e per molti portali della pubblica amministrazione.',
      ],
    ],
  },
  moduli: {
    title: 'PDF compilabile: crea e compila moduli gratis',
    desc: 'Compila un modulo PDF o rendilo compilabile: caselle e campi vengono riconosciuti da soli, anche nelle scansioni. Gratis e senza limiti. Apri il modulo.',
    h1: 'Compila un PDF o rendilo compilabile',
    h2: 'Come compilare un modulo PDF o renderlo compilabile',
    rel: ['modifica', 'pdfa'],
    steps: [
      'Apri il modulo PDF: gli spazi da compilare vengono trovati da soli.',
      'Controlla i campi trovati, poi compilali, anche con i tuoi dati salvati.',
      'Scarica il modulo compilato, da inviare o ancora modificabile.',
    ],
    faq: [
      [
        'Come compilo un PDF che non ha campi?',
        'Aprilo qui: linee, caselle e riquadri vengono riconosciuti e trasformati in campi. Controlli quelli trovati, li compili e scarichi il modulo, da inviare o ancora modificabile.',
      ],
      [
        'Posso salvare il modulo dopo averlo compilato?',
        'Sì: scarichi il PDF con i dati inseriti, pronto da stampare o inviare. Se scegli «Ancora modificabile», chi lo riceve può correggere i campi.',
      ],
      [
        'Come vengono trovati i campi?',
        'Linee, caselle, riquadri e spazi dopo le etichette vengono riconosciuti in automatico e collegati al testo vicino, che diventa il nome del campo.',
      ],
      ['Posso compilare un PDF che ha già i campi?', 'Sì: i moduli compilabili si aprono pronti da compilare, salvare e stampare.'],
      ['Funziona con un modulo scansionato?', 'Sì: anche sulle scansioni vengono riconosciuti linee e caselle da compilare.'],
    ],
  },
  firme: {
    title: 'Aprire file P7M e verificare la firma gratis',
    desc: 'Apri i file .p7m (anche .tsd e .m7m), estrai il PDF e verifica chi ha firmato e quando. Senza programmi di firma, gratis e senza limiti. Trascina il file.',
    h1: 'Apri file P7M e verifica la firma',
    h2: 'Come aprire un file P7M e convertirlo in PDF',
    rel: ['fatture', 'pdfa', 'xbrl'],
    steps: [
      'Trascina il file .p7m, .tsd, .m7m o il PDF firmato.',
      'Leggi i firmatari, la data della firma e il certificato.',
      'Apri o scarica il documento contenuto.',
    ],
    faq: [
      [
        'Come converto un file P7M in PDF?',
        'Trascina il file .p7m nel riquadro: il documento firmato viene estratto e puoi aprirlo o scaricarlo. Con un file .pdf.p7m ottieni direttamente il PDF originale.',
      ],
      [
        'Il PDF estratto ha ancora valore legale?',
        'La firma digitale vale per il file .p7m: il PDF estratto è una copia da leggere e stampare. Conserva sempre anche il file .p7m originale, insieme al rapporto di verifica se ti serve.',
      ],
      [
        'Che cos’è un file P7M?',
        'È un documento firmato digitalmente in formato CAdES: contiene il file originale (spesso un PDF) insieme alla firma e al certificato di chi ha firmato.',
      ],
      ['Posso aprire un .p7m senza programmi di firma?', 'Sì: il documento viene estratto nel browser e puoi leggerlo, stamparlo o salvarlo come PDF.'],
      [
        'Viene controllata anche la marca temporale?',
        'Sì: vengono verificate più firme nello stesso file, le controfirme e le marche temporali, anche nei file .tsd e .m7m. Puoi scaricare il rapporto di verifica in PDF.',
      ],
    ],
  },
  xbrl: {
    title: 'Bilancio XBRL in PDF ed Excel: aprilo gratis',
    desc: 'Apri il bilancio XBRL (anche .xbrl.p7m) e ottieni un PDF leggibile con stato patrimoniale, conto economico e nota integrativa, più Excel e CSV. Gratis.',
    h1: 'Bilancio XBRL in PDF ed Excel',
    h2: 'Come aprire e leggere un bilancio XBRL',
    rel: ['firme', 'fatture', 'excel'],
    steps: [
      'Trascina il file .xbrl, anche firmato .xbrl.p7m.',
      'Controlla i prospetti ricostruiti con le voci della tassonomia.',
      'Scarica il PDF, il CSV o il file Excel.',
    ],
    faq: [
      [
        'Come si apre un file XBRL?',
        'Il file .xbrl è un XML pensato per i computer, non per la lettura. Trascinalo qui: viene ricostruito il bilancio ' +
          'con i prospetti e le voci della tassonomia, da leggere, stampare in PDF o esportare in Excel.',
      ],
      [
        'Il mio bilancio finisce in .xbrl.p7m: posso aprirlo?',
        'Sì: la busta di firma viene rimossa automaticamente e il bilancio si legge come un normale file .xbrl.',
      ],
      [
        'Quali tassonomie sono supportate?',
        'Le tassonomie del bilancio d’esercizio italiano usate per il deposito al Registro delle imprese, comprese le versioni precedenti.',
      ],
      [
        'Posso analizzare il bilancio in Excel?',
        'Sì: il foglio «Bilancio» riporta ogni voce con l’esercizio e l’esercizio precedente, pronti per i calcoli, più tutti i dati per sezione.',
      ],
      ['Viene inclusa la nota integrativa?', 'Sì: le tabelle e i testi della nota integrativa sono riportati nel PDF.'],
    ],
  },
  excel: {
    title: 'PDF in Excel gratis: tabelle e importi',
    desc: 'Estrai le tabelle di un PDF in Excel: colonne riconosciute anche senza linee, importi e date come numeri, scansioni lette con l’OCR. Gratis e senza limiti.',
    h1: 'PDF in Excel',
    h2: 'Come convertire un PDF in Excel mantenendo le tabelle',
    rel: ['ocr', 'word'],
    steps: [
      'Apri il PDF con le tabelle (estratti conto, listini, report).',
      'Controlla righe e colonne riconosciute.',
      'Scarica il file .xlsx, con importi e date pronti per i calcoli.',
    ],
    faq: [
      [
        'Come converto un estratto conto PDF in Excel?',
        'Apri l’estratto conto e scegli «Tutto in un foglio»: le pagine finiscono una sotto l’altra, le intestazioni ' +
          'ripetute compaiono una volta sola e importi e date diventano numeri e date di Excel.',
      ],
      ['Gli importi diventano numeri?', 'Sì: «1.234,56 €» diventa il numero 1234,56 e le date diventano date di Excel, pronte per somme e filtri.'],
      ['Funziona con un PDF scansionato?', 'Sì: le scansioni vengono riconosciute con l’OCR prima di ricostruire le tabelle.'],
      [
        'Le tabelle su più pagine vengono unite?',
        'Sì: con «Tutto in un foglio» le pagine vanno una sotto l’altra e le intestazioni ripetute compaiono una volta sola, ideale per estratti conto ed elenchi lunghi.',
      ],
    ],
  },
  fatture: {
    title: 'Fattura elettronica XML e P7M in PDF gratis',
    desc: 'Visualizza e converti in PDF le fatture elettroniche XML e P7M, anche ZIP del cassetto fiscale o cartelle intere. Registro in Excel. Gratis e senza limiti.',
    h1: 'Visualizzatore fatture elettroniche',
    h2: 'Come aprire una fattura elettronica XML e convertirla in PDF',
    rel: ['firme', 'pdfa', 'unisci'],
    steps: [
      'Trascina le fatture XML o P7M, uno ZIP o un’intera cartella.',
      'Cerca, filtra e ordina le fatture nel registro.',
      'Scarica i PDF, gli allegati o il registro in Excel.',
    ],
    faq: [
      [
        'Come apro una fattura elettronica XML?',
        'Trascina il file .xml (o .xml.p7m) nel riquadro: la fattura si apre già impaginata, nel layout del foglio di stile dell’Agenzia delle Entrate o in quello esteso, e la scarichi in PDF.',
      ],
      [
        'Posso convertire in PDF tutte le fatture del cassetto fiscale insieme?',
        'Sì: trascina lo ZIP scaricato dal cassetto fiscale o un’intera cartella. Ottieni il registro con tutte le fatture, da cui scaricare i PDF, gli allegati e l’Excel.',
      ],
      ['Posso aprire una fattura .xml.p7m?', 'Sì: la busta di firma viene rimossa automaticamente e la fattura si legge come le altre.'],
      [
        'Che layout ha il PDF?',
        'Puoi scegliere il layout del foglio di stile ufficiale dell’Agenzia delle Entrate oppure un layout esteso, più leggibile, con tutti i dati della fattura.',
      ],
      ['Posso esportare le fatture in Excel?', 'Sì: un foglio con il registro delle fatture e uno con le singole righe, con imponibili, IVA e totali.'],
    ],
  },
  assistente: {
    title: 'Preparare un PDF per PEC, portali e stampa',
    desc: 'Dici cosa ti serve (PEC, portale con limite di peso, stampa, archivio) e file360 sceglie i passaggi: raddrizza, comprime, rende ricercabile, converte in PDF/A.',
    h1: 'Prepara il file',
    h2: 'Come preparare un PDF per PEC, portali e stampa in un passaggio',
    rel: ['comprimi', 'pdfa', 'ocr'],
    steps: [
      'Carica uno o più PDF.',
      'Scegli l’obiettivo (PEC, portale, email, stampa, archivio) o scrivilo con parole tue.',
      'Controlla i passaggi proposti e scarica il risultato.',
    ],
    faq: [
      [
        'Che cosa fa «Prepara il file»?',
        'Guarda il documento (scansioni, pagine storte, peso, firme) e, in base all’obiettivo, sceglie da solo i passaggi ' +
          'giusti: raddrizzare, rendere ricercabile, comprimere, convertire in PDF/A, togliere i metadati.',
      ],
      [
        'Posso chiedere un PDF sotto 1 MB per un portale?',
        'Sì: scrivi per esempio «portale, massimo 1 MB» e la compressione si regola per stare nel limite mantenendo il testo leggibile.',
      ],
      ['Posso salvare i passaggi come ricetta?', 'Sì: una sequenza usata spesso si salva come ricetta e si riapplica con un clic.'],
    ],
  },
  immaginipdf: {
    title: 'PDF in JPG e PNG: pagine e immagini contenute',
    desc: 'Converti le pagine di un PDF in JPG, PNG, WebP o TIFF alla risoluzione che vuoi, oppure estrai le foto, il testo e gli allegati contenuti nel PDF. Gratis.',
    h1: 'PDF in immagini',
    h2: 'Come trasformare un PDF in immagini JPG o PNG',
    rel: ['immagini', 'comprimi', 'dividi'],
    steps: ['Apri il PDF.', 'Scegli cosa ottenere: pagine come immagini, immagini contenute, testo o allegati.', 'Scegli formato e risoluzione e scarica.'],
    faq: [
      ['Come salvo una pagina di un PDF come JPG?', 'Seleziona la pagina, scegli JPG e la risoluzione (per esempio 150 o 300 dpi) e scarica l’immagine.'],
      [
        'Posso estrarre le foto originali da un PDF?',
        'Sì: con «Immagini» le foto contenute vengono estratte nel loro formato originale, senza ricompressione.',
      ],
      ['Quali formati sono disponibili?', 'JPG, PNG, WebP e TIFF, da 72 a 600 dpi.'],
    ],
  },
  impagina: {
    title: 'Impaginare PDF: A4, più pagine per foglio, libretto',
    desc: 'Porta tutte le pagine in A4, metti 2, 4 o 9 pagine per foglio, crea un libretto da piegare, aggiungi o togli margini, dividi le scansioni a doppia pagina. Gratis.',
    h1: 'Impagina PDF',
    h2: 'Come cambiare formato e impaginazione delle pagine di un PDF',
    rel: ['ordina', 'numeri', 'dividi'],
    steps: [
      'Apri il PDF.',
      'Scegli: formato uniforme, più pagine per foglio, libretto, margini o divisione delle pagine doppie.',
      'Controlla l’anteprima e scarica.',
    ],
    faq: [
      [
        'Come stampo due pagine per foglio?',
        'Scegli «Più pagine per foglio» e 2: ottieni un PDF con due pagine affiancate su ogni foglio, pronto da stampare.',
      ],
      ['Posso creare un libretto da piegare?', 'Sì: le pagine vengono riordinate per la stampa fronte e retro, così piegando i fogli si legge in ordine.'],
      ['Come porto tutte le pagine in A4?', 'Con «Formato uniforme» ogni pagina viene adattata all’A4 (o al formato scelto) senza deformarla.'],
    ],
  },
  proteggi: {
    title: 'Proteggere un PDF con password o sbloccarlo',
    desc: 'Metti una password al PDF con cifratura AES a 256 bit, limita stampa e copia, oppure togli password e limiti da un PDF di cui conosci la password. Gratis.',
    h1: 'Proteggi e sblocca',
    h2: 'Come proteggere un PDF con password o togliere la protezione',
    rel: ['firme', 'oscura', 'comprimi'],
    steps: ['Apri uno o più PDF.', 'Scegli se proteggere (password e limiti) o sbloccare.', 'Scarica il PDF protetto o sbloccato.'],
    faq: [
      ['Che cifratura viene usata?', 'AES a 256 bit, lo standard più robusto previsto dal formato PDF, compatibile con tutti i lettori moderni.'],
      ['Posso togliere la password da un PDF?', 'Sì, se la conosci: il PDF viene aperto con la password e salvato senza protezione.'],
      ['Posso impedire stampa o copia del testo?', 'Sì: puoi lasciare il PDF apribile da tutti ma limitare stampa, copia e modifiche.'],
    ],
  },
  migliora: {
    title: 'Migliorare scansioni e foto di documenti',
    desc: 'Rendi nitide e leggibili le foto dei documenti: taglio automatico dei bordi, prospettiva raddrizzata, ombre tolte, bianco e nero o colore. Con confronto prima e dopo.',
    h1: 'Migliora scansioni e foto',
    h2: 'Come migliorare la foto o la scansione di un documento',
    rel: ['ocr', 'comprimi', 'immagini'],
    steps: [
      'Carica le foto o il PDF scansionato.',
      'Controlla il ritaglio e scegli colore, grigi o bianco e nero.',
      'Confronta prima e dopo e scarica il PDF.',
    ],
    faq: [
      ['Funziona con le foto fatte col telefono?', 'Sì: trova i bordi del foglio, corregge la prospettiva e toglie ombre e sfondo grigio.'],
      ['Il file diventa più leggero?', 'Sì: soprattutto in bianco e nero il PDF pesa molto meno della foto originale.'],
      ['Posso correggere il ritaglio?', 'Sì: i quattro angoli si spostano trascinandoli.'],
    ],
  },
  estrai: {
    title: 'Estrarre dati da PDF e scansioni in Excel',
    desc: 'Trova da soli i dati chiave di uno o più documenti, anche scansioni: tipo, data, numero, importi, codici fiscali, partite IVA, IBAN, CIG, CUP, PEC. In Excel, Word o PDF.',
    h1: 'Estrai i dati',
    h2: 'Come estrarre i dati principali da tanti documenti',
    rel: ['excel', 'ocr', 'confronta'],
    steps: ['Carica uno o più documenti, anche scansioni.', 'Controlla i dati trovati e correggili se serve.', 'Scarica l’elenco in Excel, Word o PDF.'],
    faq: [
      ['Quali dati vengono trovati?', 'Tipo di documento, data, numero, controparte, importi, codici fiscali, partite IVA, IBAN, CIG, CUP, PEC e altro.'],
      ['Funziona con documenti scansionati?', 'Sì: le scansioni vengono lette con l’OCR prima dell’estrazione.'],
      ['Posso elaborare molti documenti insieme?', 'Sì: ogni documento diventa una riga dell’elenco in Excel.'],
    ],
  },
  verificapdfa: {
    title: 'Verificare se un PDF è PDF/A valido (validatore gratis)',
    desc: 'Controlla se un PDF è davvero PDF/A-1b, 2b, 2u, 3b o livello A secondo la norma ISO 19005: font, colori, metadati, trasparenze. Rapporto in PDF o Word, gratis.',
    h1: 'Verifica PDF/A',
    h2: 'Come controllare se un PDF/A è valido',
    rel: ['pdfa', 'firme', 'comprimi'],
    steps: [
      'Carica uno o più PDF.',
      'Leggi l’esito: conforme o no, con l’elenco dei problemi per area e per pagina.',
      'Scarica il rapporto in PDF o Word, oppure converti i file non conformi in PDF/A.',
    ],
    faq: [
      [
        'Come faccio a sapere se un PDF è PDF/A?',
        'Caricalo qui: leggo la dichiarazione nei metadati (per esempio PDF/A-1b) e verifico se il file rispetta davvero le regole di quella parte della norma ISO 19005.',
      ],
      [
        'Un PDF che dichiara di essere PDF/A è sempre valido?',
        'No: molti programmi scrivono la dichiarazione ma lasciano font non incorporati, colori senza profilo o metadati incoerenti. La verifica controlla le regole una per una.',
      ],
      ['Quali versioni vengono verificate?', 'PDF/A-1 (livelli a e b), PDF/A-2 e PDF/A-3 (livelli a, b e u).'],
      [
        'Se il file non è conforme cosa faccio?',
        'Con «Converti in PDF/A» lo sistemo: le pagine conformi restano come sono, le altre vengono ricostruite e il risultato viene verificato di nuovo.',
      ],
    ],
  },
  analisi: {
    title: 'Analisi di bilancio gratis: indici, flussi e valore dell’azienda',
    desc:
      'Dal bilancio XBRL o PDF un’analisi chiara: riclassificati, indici, rendiconto finanziario, valore stimato ' +
      'dell’azienda e che cosa pesa di più sul risultato. Relazione in PDF, Word ed Excel.',
    h1: 'Analisi di bilancio',
    h2: 'Come analizzare un bilancio e stimare il valore di un’azienda',
    rel: ['xbrl', 'excel', 'confronta'],
    steps: [
      'Carica uno o più bilanci (XBRL o PDF, anche scansionati): più anni danno trend e flussi di cassa.',
      'Esplora sintesi, riclassificati, indici, flussi e diagnosi; correggi i dati se serve.',
      'Scarica la relazione in PDF o Word e il foglio Excel.',
    ],
    faq: [
      [
        'Quali bilanci posso analizzare?',
        'Il bilancio depositato in XBRL (anche firmato .p7m) oppure il PDF, anche scansionato: ordinario, abbreviato e ' +
          'micro. Caricando più anni ottieni trend, rendiconto finanziario e che cosa è cambiato da un anno all’altro.',
      ],
      [
        'Quali indici vengono calcolati?',
        'Redditività (ROE, ROI, ROS, margine EBITDA), liquidità, solidità (leva, PFN/EBITDA, copertura degli interessi), ' +
          'giorni di incasso, pagamento e scorta, e i margini di struttura e di tesoreria.',
      ],
      [
        'Come viene stimato il valore dell’azienda?',
        'Combinando più metodi di valutazione ricavati dal bilancio in un unico valore indicativo: non è una perizia.',
      ],
      [
        'Che cosa dice la diagnosi?',
        'Che cosa ha migliorato o peggiorato il risultato rispetto all’anno prima, da dove arriva e dove va la cassa e su ' +
          'cosa si spendono i ricavi, ordinato per peso: senza soglie fisse, perché ogni attività ha le sue regole.',
      ],
      [
        'Il bilancio abbreviato va bene?',
        'Sì: dove non indica il dettaglio (per esempio i debiti verso banche) l’analisi usa una stima dichiarata, che puoi correggere inserendo il dato.',
      ],
    ],
  },
  confronta: {
    title: 'Confrontare due PDF e trovare le differenze',
    desc: 'Confronta due o più versioni di un documento, anche scansioni: aggiunte, eliminazioni e modifiche evidenziate parola per parola, importi e date cambiati in primo piano.',
    h1: 'Confronta PDF',
    h2: 'Come confrontare due versioni di un PDF',
    rel: ['estrai', 'modifica', 'ocr'],
    steps: [
      'Carica due o più versioni dello stesso documento.',
      'Scorri le differenze: aggiunte, eliminazioni e modifiche, con le pagine affiancate.',
      'Scarica il PDF evidenziato, il rapporto in PDF o Word o l’elenco in Excel.',
    ],
    faq: [
      ['Posso confrontare due contratti?', 'Sì: ogni parola aggiunta, tolta o cambiata viene evidenziata, con importi e date in primo piano.'],
      ['Funziona con documenti scansionati?', 'Sì: le scansioni vengono lette con l’OCR prima del confronto.'],
      ['Posso confrontare più di due versioni?', 'Sì: ciascuna con la precedente o tutte con la prima.'],
    ],
  },
  oscura: {
    title: 'Oscurare PDF: anonimizza i dati sensibili',
    desc: 'Oscura per sempre nomi, codici fiscali, IBAN e indirizzi in un PDF: vengono trovati da soli, anche nelle scansioni. Gratis e senza limiti. Apri il PDF.',
    h1: 'Oscura PDF',
    h2: 'Come oscurare parti di un PDF in modo definitivo',
    rel: ['ocr', 'pdfa', 'comprimi'],
    steps: [
      'Apri il PDF da anonimizzare.',
      'Premi «Trova i dati sensibili» o cerca le parole da coprire, poi controlla i riquadri.',
      'Applica l’oscuramento e scarica il PDF anonimizzato.',
    ],
    faq: [
      [
        'Basta coprire il testo con un rettangolo nero?',
        'No: un rettangolo disegnato sopra lascia il testo nel file, che si può ancora copiare o cercare. Qui il testo coperto viene eliminato dal PDF, non solo nascosto.',
      ],
      [
        'Posso anonimizzare un atto prima di pubblicarlo?',
        'Sì: «Trova i dati sensibili» individua nomi, codici fiscali, IBAN, indirizzi e altri dati; controlli i riquadri, ' +
          'aggiungi quelli mancanti e scarichi il PDF anonimizzato. Rileggi sempre il risultato prima di pubblicarlo.',
      ],
      [
        'L’oscuramento è definitivo?',
        'Sì: il testo coperto viene eliminato dal file, non solo nascosto da un rettangolo, e non si può più copiare né cercare.',
      ],
      [
        'Quali dati vengono trovati automaticamente?',
        'Nomi e cognomi, codici fiscali e partite IVA (con controllo del codice), IBAN, numeri di telefono, indirizzi, email, date e luoghi di nascita, documenti d’identità e targhe.',
      ],
      [
        'Funziona su pagine con sfondo scuro?',
        'Sì: il colore del riquadro si adatta allo sfondo di ogni dato, oppure puoi sceglierlo tu, riquadro per riquadro.',
      ],
    ],
  },
  estrattoconto: {
    title: 'Estratto conto PDF in Excel, con verifica dei saldi',
    desc: 'Trasforma gli estratti conto in PDF, anche scansioni, in un foglio Excel con data, valuta, descrizione, entrate, uscite e saldo. Gratis, senza upload su server.',
    h1: 'Estratto conto in Excel',
    h2: 'Come portare i movimenti del conto corrente in Excel',
    rel: ['excel', 'f24', 'ocr'],
    steps: [
      'Trascina uno o più estratti conto in PDF (anche scansioni o foto).',
      'Controlla i movimenti letti e la verifica dei saldi.',
      'Scarica il foglio Excel con tutti i movimenti.',
    ],
    faq: [
      [
        'Come trasformo un estratto conto PDF in Excel?',
        'Trascina il PDF nel riquadro: i movimenti vengono letti e messi in colonne (data, valuta, descrizione, entrate, uscite, saldo). Controlli la verifica dei saldi e scarichi il file Excel.',
      ],
      [
        'Come faccio a sapere che non manca nessun movimento?',
        'Viene fatto un controllo automatico: saldo iniziale più movimenti deve dare il saldo finale indicato nell’estratto. Se i conti non tornano, lo vedi subito.',
      ],
      ['Posso unire gli estratti conto di più mesi?', 'Sì: trascinali insieme e ottieni un unico foglio con i movimenti di tutti i periodi, in ordine.'],
      [
        'Funziona con gli estratti conto scansionati?',
        'Sì: le scansioni e le foto vengono lette con il riconoscimento del testo (OCR), direttamente nel browser.',
      ],
      ['I miei dati bancari vengono inviati da qualche parte?', 'No: l’estratto conto viene letto nel tuo browser e non viene caricato su alcun server.'],
    ],
  },
  f24: {
    title: 'F24, CU, 730 e Redditi in Excel: codici tributo e importi',
    desc: 'Estrai codici tributo, righi e importi da F24, CU, 730, Redditi, IRAP e IVA in PDF, anche scansioni, in un foglio Excel con il riepilogo. Gratis e senza upload.',
    h1: 'F24 e dichiarazioni in Excel',
    h2: 'Come portare F24 e dichiarazioni dei redditi in Excel',
    rel: ['estrattoconto', 'excel', 'fatture'],
    steps: [
      'Trascina i modelli F24 o le dichiarazioni in PDF, anche tanti insieme.',
      'Controlla i dati letti e la verifica del saldo.',
      'Scarica il foglio Excel con il riepilogo per codice tributo.',
    ],
    faq: [
      [
        'Come metto in Excel i dati di un F24?',
        'Trascina l’F24 nel riquadro: sezioni (erario, INPS, regioni, IMU), codici tributo, anni di riferimento e importi finiscono in colonne, con il controllo del saldo del modello.',
      ],
      [
        'Quali modelli vengono letti?',
        'F24 (sezioni erario, INPS, regioni e IMU), Certificazione Unica (CU), 730, Redditi, IRAP e dichiarazione IVA: righi, colonne e importi.',
      ],
      ['Posso elaborare gli F24 di tutti i clienti insieme?', 'Sì: trascina tanti file insieme e ottieni un unico foglio con un riepilogo per codice tributo.'],
      ['Funziona con le quietanze scansionate?', 'Sì: le scansioni vengono lette con l’OCR nel browser. Controlla sempre gli importi segnalati come incerti.'],
      ['I dati fiscali escono dal mio computer?', 'No: i documenti vengono letti nel browser e non vengono caricati su alcun server.'],
    ],
  },
  visure: {
    title: 'Visure camerali e catastali: dati in Excel',
    desc: 'Ricava dai PDF delle visure camerali denominazione, codice fiscale, REA, PEC, ATECO e amministratori; dalle catastali foglio, particella, rendita e valore IMU.',
    h1: 'Visure camerali e catastali in dati',
    h2: 'Come ricavare i dati da una visura camerale o catastale',
    rel: ['excel', 'estrattoconto', 'ocr'],
    steps: ['Trascina una o più visure in PDF (anche scansioni).', 'Controlla i dati riconosciuti.', 'Copia i dati o scaricali in Excel.'],
    faq: [
      [
        'Quali dati vengono letti da una visura camerale?',
        'Denominazione, forma giuridica, codice fiscale e partita IVA, numero REA, PEC, sede, codice ATECO, capitale sociale e amministratori con le cariche.',
      ],
      [
        'E da una visura catastale?',
        'Comune, foglio, particella e subalterno, categoria, classe, consistenza, rendita, intestati con le quote e il valore ai fini IMU calcolato dalla rendita.',
      ],
      ['Posso elaborare più visure insieme?', 'Sì: trascinale insieme e ottieni un foglio con una riga per ogni impresa o immobile.'],
      [
        'Il valore IMU è quello da versare?',
        'È la base imponibile calcolata dalla rendita con i coefficienti di legge: per l’imposta servono l’aliquota del Comune e la quota di possesso.',
      ],
      ['Le visure vengono caricate su un server?', 'No: vengono lette nel browser, sul tuo dispositivo.'],
    ],
  },
  laboratorio: {
    title: 'Esami del sangue in tabella: confronta i referti nel tempo',
    desc: 'Metti in tabella i valori dei referti di laboratorio, con unità e intervalli di riferimento, e confronta più esami nel tempo. Nessun dato sanitario esce dal dispositivo.',
    h1: 'Esami di laboratorio in tabella',
    h2: 'Come mettere in tabella e confrontare gli esami del sangue',
    rel: ['excel', 'ocr', 'oscura'],
    steps: [
      'Trascina uno o più referti in PDF o in foto.',
      'Controlla la tabella: i valori fuori intervallo sono evidenziati.',
      'Scarica la tabella in Excel, con il confronto tra le date.',
    ],
    faq: [
      [
        'Come confronto gli esami del sangue di date diverse?',
        'Trascina insieme i referti: ogni esame diventa una riga e ogni data una colonna, così vedi come cambiano i valori nel tempo.',
      ],
      [
        'Quali valori vengono evidenziati?',
        'Quelli fuori dall’intervallo di riferimento indicato nel referto stesso. Non è un parere medico: per l’interpretazione rivolgiti al tuo medico.',
      ],
      ['Posso usare la foto del referto?', 'Sì: le foto e le scansioni vengono lette con l’OCR nel browser.'],
      ['I miei dati sanitari sono al sicuro?', 'Il referto non viene caricato su alcun server: viene letto nel browser, sul tuo dispositivo.'],
      ['Posso fare la tabella per un familiare?', 'Sì, con qualsiasi referto di laboratorio in formato PDF o immagine.'],
    ],
  },
  qrsepa: {
    title: 'QR di pagamento SEPA per bonifico, anche dalla fattura',
    desc: 'Crea il codice QR per pagare con bonifico (standard EPC): con l’app della banca si compilano IBAN, beneficiario, importo e causale. Dalla fattura XML o a mano.',
    h1: 'QR di pagamento SEPA',
    h2: 'Come creare un QR code per ricevere un bonifico',
    rel: ['fatture', 'conforme', 'numeri'],
    steps: [
      'Trascina la fattura (XML, P7M, ZIP o PDF) oppure scrivi i dati a mano.',
      'Controlla IBAN, beneficiario, importo e causale.',
      'Scarica il QR in PNG o SVG, o stampalo sulla fattura.',
    ],
    faq: [
      [
        'Che cos’è il QR di pagamento SEPA?',
        'È un codice QR secondo lo standard europeo EPC per i bonifici: inquadrato con l’app di una banca che lo supporta, compila IBAN, beneficiario, importo e causale senza doverli scrivere.',
      ],
      [
        'Posso metterlo sulla fattura?',
        'Sì: dalla fattura in PDF ottieni lo stesso PDF con il QR stampato nella posizione che scegli; dalla fattura elettronica XML i dati si compilano da soli.',
      ],
      [
        'Tutte le app bancarie lo leggono?',
        'Molte app italiane ed europee lo leggono. Se la tua non lo fa, i dati del bonifico restano scritti accanto al codice.',
      ],
      ['L’IBAN viene controllato?', 'Sì: viene verificato il codice di controllo dell’IBAN prima di creare il QR, per evitare bonifici a un conto sbagliato.'],
      ['Serve un account o un servizio a pagamento?', 'No: il QR si crea nel browser, gratis e senza registrazione.'],
    ],
  },
  conforme: {
    title: 'Copia conforme all’originale: dicitura sul PDF',
    desc: 'Aggiungi al PDF la dicitura di conformità all’originale, con luogo, data, nome e impronta del file, in calce, su ogni pagina o su un foglio a parte. Gratis.',
    h1: 'Copia conforme',
    h2: 'Come aggiungere l’attestazione di conformità a un PDF',
    rel: ['pdfa', 'firme', 'numeri'],
    steps: [
      'Apri il PDF da dichiarare conforme.',
      'Scegli il testo dell’attestazione, dove metterla e i tuoi dati.',
      'Scarica il PDF e firmalo con il tuo dispositivo di firma digitale.',
    ],
    faq: [
      [
        'Chi può usare la dicitura di conformità?',
        'Avvocati, notai, pubblici ufficiali e professionisti che possono attestare la conformità di una copia ' +
          'all’originale: lo strumento prepara il documento, la responsabilità dell’attestazione resta di chi firma.',
      ],
      [
        'Dove viene messa l’attestazione?',
        'In calce all’ultima pagina, su una pagina aggiunta in fondo, su ogni pagina (una riga breve su ciascuna e la ' +
          'dicitura completa sull’ultima) oppure in un documento separato che lascia il PDF intatto e ne cita nome e impronta.',
      ],
      [
        'A cosa serve l’impronta del file?',
        'L’impronta (hash SHA-256) identifica in modo univoco il documento: chi lo riceve può verificare che sia proprio quello attestato.',
      ],
      ['La firma digitale si fa qui?', 'No: scarichi il PDF con l’attestazione e lo firmi con il tuo dispositivo o servizio di firma digitale.'],
      ['Il PDF viene caricato su un server?', 'No: tutto avviene nel browser.'],
    ],
  },
  misure: {
    title: 'Misurare distanze e superfici su un PDF in scala',
    desc: 'Misura distanze, percorsi, superfici e angoli su tavole e planimetrie in PDF: imposta la scala o tarala su una quota nota. Misure salvate nel PDF e in Excel.',
    h1: 'Misure in scala sul PDF',
    h2: 'Come misurare una planimetria in PDF',
    rel: ['tavola', 'modifica', 'impagina'],
    steps: [
      'Apri la tavola o la planimetria in PDF.',
      'Imposta la scala (1:100, 1:50…) o tarala su una quota nota.',
      'Misura distanze, superfici e angoli e salva le misure nel PDF o in Excel.',
    ],
    faq: [
      [
        'Come misuro una superficie su una planimetria?',
        'Imposta la scala, scegli la misura di superficie e fai clic sui vertici del perimetro: l’area viene calcolata in metri quadrati.',
      ],
      [
        'E se non conosco la scala?',
        'Tarala su una quota nota: tracci un segmento di cui conosci la lunghezza reale (una porta, una quota scritta) e la scala si calcola da sola.',
      ],
      [
        'Le misure sono precise?',
        'Sui PDF esportati dal CAD sì, perché le linee sono vettoriali. Sulle scansioni la precisione dipende dalla qualità e dalla deformazione della scansione.',
      ],
      ['Posso consegnare le misure?', 'Sì: restano disegnate nel PDF e puoi scaricarne l’elenco in Excel.'],
      ['Serve un programma CAD?', 'No: basta il browser, anche su tablet.'],
    ],
  },
  conta: {
    title: 'Conta parole e caratteri di PDF e Word, con le cartelle',
    desc: 'Conta parole, caratteri con e senza spazi, cartelle editoriali da 1.800 battute, frasi e paragrafi di PDF, Word e testi incollati. Gratis e senza upload.',
    h1: 'Conta parole e caratteri',
    h2: 'Come contare le parole e i caratteri di un documento',
    rel: ['tesi', 'word', 'ocr'],
    steps: [
      'Trascina PDF, Word o testi, oppure incolla il testo.',
      'Leggi parole, caratteri, cartelle, frasi e tempo di lettura.',
      'Guarda il conteggio pagina per pagina e copia i numeri.',
    ],
    faq: [
      [
        'Quante battute ha una cartella editoriale?',
        'La cartella editoriale standard è di 1.800 battute, spazi inclusi: il numero di cartelle viene calcolato così.',
      ],
      ['Gli spazi vengono contati?', 'Vengono mostrati entrambi i valori: caratteri spazi inclusi e caratteri senza spazi.'],
      ['Posso contare le parole di un PDF scansionato?', 'Sì: le pagine scansionate e le foto vengono lette con l’OCR prima del conteggio.'],
      ['Posso contare più file insieme?', 'Sì: ottieni il conteggio di ogni file e il totale.'],
      ['Posso fissare un limite di caratteri?', 'Sì: imposti il limite e vedi subito quanto manca o quanto lo superi.'],
    ],
  },
  tesi: {
    title: 'Tesi di laurea: modello Word e controllo del PDF finale',
    desc: 'Scarica il modello Word per la tesi (frontespizio, indice, margini, interlinea, numeri di pagina) e controlla il PDF finale: margini, carattere, pagine e PDF/A.',
    h1: 'Tesi: modello e controllo',
    h2: 'Come impaginare la tesi e controllare il PDF da consegnare',
    rel: ['pdfa', 'conta', 'word'],
    steps: [
      'Senza file: crea il modello Word con frontespizio, indice e capitoli già impostati.',
      'Con il PDF finale: trascinalo per il controllo.',
      'Correggi ciò che è segnalato e converti in PDF/A se richiesto.',
    ],
    faq: [
      [
        'Cosa contiene il modello Word?',
        'Frontespizio con i tuoi dati, indice automatico, capitoli con gli stili dei titoli, bibliografia (note a piè di ' +
          'pagina o autore-anno), margini, interlinea, carattere e numeri di pagina già impostati.',
      ],
      [
        'Cosa viene controllato nel PDF della tesi?',
        'Margini, carattere e dimensione, interlinea, numero di pagine e di parole, e se il file è un PDF/A valido.',
      ],
      [
        'L’università chiede la tesi in PDF/A: come faccio?',
        'Il controllo ti dice se il file è già PDF/A; se non lo è, con «PDF in PDF/A» lo converti e lo verifichi, nel browser.',
      ],
      ['Il testo della tesi viene inviato a qualcuno?', 'No: il PDF viene analizzato nel browser, sul tuo dispositivo.'],
      [
        'Va bene per qualsiasi ateneo?',
        'Scegli tra le impostazioni più diffuse per triennale, magistrale e dottorato; verifica sempre le indicazioni del tuo corso di laurea.',
      ],
    ],
  },
  vettoriale: {
    title: 'Timbro o logo da foto a SVG vettoriale e PNG trasparente',
    desc: 'Trasforma la foto di un timbro, di un logo o di una firma in un disegno vettoriale pulito: SVG o PNG senza sfondo, con colore e spessore regolabili. Gratis.',
    h1: 'Immagine in SVG',
    h2: 'Come trasformare un timbro o un logo in SVG',
    rel: ['modifica', 'immagini', 'migliora'],
    steps: [
      'Trascina la foto o la scansione del timbro, del logo o della firma.',
      'Regola colori, spessore e pulizia delle macchie.',
      'Scarica in SVG o in PNG trasparente, o salvalo tra i tuoi timbri.',
    ],
    faq: [
      [
        'Come ottengo un timbro senza sfondo?',
        'Fotografa il timbro su carta bianca e trascina la foto: lo sfondo viene tolto e ottieni un PNG trasparente o un SVG da mettere sui documenti.',
      ],
      [
        'Che differenza c’è tra SVG e PNG?',
        'L’SVG è vettoriale: si ingrandisce senza perdere nitidezza ed è adatto a stampe e loghi. Il PNG è un’immagine a punti, comoda per incollarla ovunque.',
      ],
      ['Posso usarlo poi nei PDF?', 'Sì: salvato tra i tuoi timbri, lo inserisci con un clic in «Modifica PDF».'],
      ['Funziona con i loghi a più colori?', 'Sì: scegli quanti colori tenere e vengono separati in zone pulite.'],
      ['L’immagine viene caricata su un server?', 'No: viene elaborata nel browser.'],
    ],
  },
  tavola: {
    title: 'Stampare una tavola A0 o A1 su fogli A4 o A3, in scala',
    desc: 'Stampa una tavola A0, A1 o A2 in scala reale su fogli A4 o A3, con le parti sovrapposte per incollarli, i crocini e il numero di ogni foglio. Gratis e senza upload.',
    h1: 'Stampa una tavola grande',
    h2: 'Come stampare un PDF grande su più fogli A4',
    rel: ['misure', 'impagina', 'dividi'],
    steps: [
      'Apri la tavola in PDF.',
      'Scegli il formato dei fogli (A4 o A3) e la sovrapposizione.',
      'Scarica il PDF pronto da stampare al 100% e unisci i fogli seguendo i crocini.',
    ],
    faq: [
      [
        'Come stampo una tavola A1 con una stampante A4?',
        'Apri la tavola, scegli fogli A4: ottieni un PDF con tanti fogli quanti servono, ciascuno numerato, da stampare al 100% (senza «adatta alla pagina») e da unire.',
      ],
      ['La scala resta quella reale?', 'Sì: le misure sulla carta restano quelle della tavola. Stampa sempre al 100% delle dimensioni.'],
      ['Come unisco i fogli?', 'Ogni foglio ha una parte che si sovrappone al vicino, con crocini e numero di riga e colonna: allinea i crocini e incolla.'],
      ['Posso invece ridurla su un solo foglio?', 'Sì: puoi stampare l’intera tavola ridotta su un unico A4 o A3.'],
      ['Serve un programma CAD?', 'No: basta il PDF della tavola e il browser.'],
    ],
  },
  officepdf: {
    title: 'Word, Excel e PowerPoint in PDF, gratis e senza upload',
    desc: 'Converti documenti Word (.docx), fogli Excel (.xlsx), presentazioni PowerPoint (.pptx), testi e pagine HTML in PDF nel browser: titoli, tabelle, immagini e numeri di pagina al loro posto.',
    h1: 'Word, Excel e PowerPoint in PDF',
    h2: 'Come trasformare un documento Word, un foglio Excel o una presentazione in PDF',
    rel: ['unisci', 'pdfa', 'comprimi'],
    steps: [
      'Trascina uno o più file Word, Excel, testo o HTML.',
      'Scegli il formato della pagina e, per Excel, l’orientamento.',
      'Converti e scarica il PDF (o un PDF per file).',
    ],
    faq: [
      [
        'Come trasformo un documento Word in PDF senza Word?',
        'Trascina il file .docx nel riquadro e premi «Converti in PDF»: la conversione avviene nel browser, con caratteri ' +
          'dalle stesse misure di Arial, Times New Roman e Courier, così il testo occupa lo stesso spazio che nell’originale.',
      ],
      [
        'Un foglio Excel largo esce tagliato?',
        'No: ogni foglio si adatta alla larghezza della pagina e, se serve, gira in orizzontale. Se le colonne sono davvero troppe, vengono divise in gruppi uno dopo l’altro, senza perdere dati.',
      ],
      [
        'Cosa viene mantenuto del documento Word?',
        'Titoli, paragrafi con allineamento e rientri, grassetti e colori, elenchi puntati e numerati, tabelle con celle ' +
          'unite e sfondi, immagini, salti di pagina, intestazioni e piè di pagina con il numero di pagina.',
      ],
      [
        'Posso convertire una presentazione PowerPoint?',
        'Sì: ogni diapositiva diventa una pagina, con caselle di testo, elenchi, colori del tema, immagini e tabelle al loro posto. Grafici e SmartArt non sono ancora inclusi: il PDF lo segnala.',
      ],
      [
        'Posso convertire i vecchi .doc, .xls e .ppt?',
        'Il browser non sa leggere quei formati: aprili con il programma che li ha creati e salvali come .docx, .xlsx o .pptx (oppure direttamente in PDF).',
      ],
      [
        'I miei documenti vengono caricati su un server?',
        'No: la conversione avviene sul tuo dispositivo e le pagine web convertite non scaricano nulla da internet.',
      ],
    ],
  },
  filigrana: {
    title: 'Filigrana su PDF: scritta o logo su ogni pagina',
    desc: 'Aggiungi una filigrana a un PDF: «COPIA», «BOZZA» o il tuo logo, in diagonale, al centro, in basso o ripetuta, su tutte le pagine o solo su alcune. Gratis e senza upload.',
    h1: 'Filigrana PDF',
    h2: 'Come aggiungere una filigrana a un PDF',
    rel: ['numeri', 'proteggi', 'modifica'],
    steps: [
      'Apri il PDF.',
      'Scrivi il testo o scegli un’immagine, la disposizione e l’intensità: l’anteprima si aggiorna subito.',
      'Applica e scarica il PDF con la filigrana.',
    ],
    faq: [
      [
        'Come metto la scritta «COPIA» su tutte le pagine?',
        'Apri il PDF, scrivi «COPIA» (o «BOZZA», «RISERVATO»…), scegli la disposizione in diagonale e premi «Applica la filigrana»: la scritta compare su ogni pagina, semitrasparente.',
      ],
      [
        'Posso usare il logo dello studio?',
        'Sì: scegli «Immagine» e un file PNG (meglio con lo sfondo trasparente) o JPG; puoi metterlo al centro, in basso o ripeterlo su tutta la pagina.',
      ],
      ['Posso mettere la filigrana solo su alcune pagine?', 'Sì: tutte, solo le dispari, solo le pari oppure un intervallo come 1-3, 5.'],
      ['Il testo del documento resta selezionabile?', 'Sì: la filigrana si aggiunge sopra la pagina senza trasformarla in immagine.'],
      ['Il PDF viene caricato su un server?', 'No: la filigrana si applica nel browser, sul tuo dispositivo.'],
    ],
  },
  pdftesto: {
    title: 'PDF in testo e HTML: estrai il testo, anche dalle scansioni',
    desc: 'Estrai il testo di un PDF nell’ordine di lettura, anche dalle scansioni con l’OCR: file .txt e pagina web .html con titoli e paragrafi. Gratis e senza upload.',
    h1: 'PDF in testo e HTML',
    h2: 'Come estrarre il testo da un PDF',
    rel: ['ocr', 'word', 'conta'],
    steps: ['Apri il PDF.', 'Controlla il testo nell’anteprima (le scansioni si leggono da sole).', 'Scarica il .txt, la pagina .html o entrambi.'],
    faq: [
      [
        'Come copio tutto il testo di un PDF?',
        'Apri il PDF: il testo compare nell’anteprima nell’ordine di lettura, con i paragrafi. Scarica il file .txt e copialo dove ti serve.',
      ],
      [
        'Funziona con un PDF scansionato?',
        'Sì: le pagine senza testo vengono lette con l’OCR, nel browser. Controlla nomi e numeri, che la lettura può sbagliare.',
      ],
      [
        'A cosa serve la versione HTML?',
        'È una pagina web con titoli e paragrafi: si legge bene sul telefono, si ingrandisce senza scorrere di lato ed è comoda per i lettori di schermo.',
      ],
      ['Le colonne restano nell’ordine giusto?', 'Il testo segue l’ordine di lettura della pagina, colonna per colonna.'],
      ['Il PDF viene caricato su un server?', 'No: tutto avviene sul tuo dispositivo.'],
    ],
  },
  pdfppt: {
    title: 'PDF in PowerPoint modificabile, anche da scansione, gratis',
    desc: 'Trasforma un PDF in una presentazione PowerPoint (.pptx) con il testo modificabile: carattere, dimensione, colore e posizione dell’originale. Anche dalle scansioni. Senza upload.',
    h1: 'PDF in PowerPoint',
    h2: 'Come trasformare un PDF in una presentazione modificabile',
    rel: ['officepdf', 'immaginipdf', 'word'],
    steps: [
      'Apri il PDF.',
      'Scegli «Testo modificabile» (oppure «Pagine identiche») e la qualità delle immagini.',
      'Crea la presentazione e aprila con PowerPoint, Keynote o Google Presentazioni.',
    ],
    faq: [
      [
        'Posso modificare il testo nelle diapositive?',
        'Sì: il testo diventa caselle di testo vere, a paragrafi, con il carattere, la dimensione, il colore, ' +
          'l’interlinea e l’allineamento dell’originale. Immagini, linee e colori di fondo restano identici sotto il testo.',
      ],
      [
        'Funziona con un PDF scansionato?',
        'Sì: le pagine scansionate vengono lette con l’OCR, sul tuo dispositivo; la scritta originale si toglie ' +
          'dall’immagine e al suo posto c’è il testo modificabile, inclinato come nella scansione. Dove la carta intorno non è ' +
          'uniforme (timbri, cornici) la scritta resta nell’immagine e il suo testo va nelle note. Controlla nomi e numeri.',
      ],
      [
        'Le diapositive sono uguali al PDF?',
        'Sì, a meno di differenze minime dovute ai caratteri installati sul computer. Se ti serve la copia esatta, scegli ' +
          '«Pagine identiche»: ogni pagina diventa un’immagine fedele e il testo va nelle note del relatore.',
      ],
      ['Con quali programmi si apre?', 'Con PowerPoint, Keynote, Google Presentazioni e LibreOffice Impress.'],
      ['C’è un limite di pagine?', 'No: il limite è la memoria del dispositivo. 300 pagine di testo si convertono in meno di un minuto.'],
      ['Il PDF viene caricato su un server?', 'No: la presentazione si crea nel browser.'],
    ],
  },
  raccogli: {
    title: 'Evidenziare un PDF e raccogliere in un documento solo le parti importanti',
    desc: 'Evidenzia frasi, tabelle e figure di un PDF, di un Word o di una scansione: accanto nasce un documento con le sole parti che ti servono. Gratis, senza upload.',
    h1: 'Evidenzia e raccogli',
    h2: 'Come trasformare le parti evidenziate in un documento',
    rel: ['annota', 'word', 'tesi'],
    steps: [
      'Apri uno o più documenti: PDF, scansioni, Word, Excel, PowerPoint o foto.',
      'Clicca i paragrafi, le tabelle e le figure che ti servono, trascina sulle parole o ritaglia un riquadro: tutto si scrive nel documento accanto.',
      'Correggi e aggiungi le tue note nel documento, come in Word, poi scaricalo in Word o in PDF.',
    ],
    faq: [
      [
        'Posso modificare il documento mentre evidenzio?',
        'Sì: accanto alla pagina c’è un foglio vero, con titoli, grassetto, elenchi e tabelle. Ciò che scrivi non viene toccato da ciò che evidenzi dopo.',
      ],
      [
        'Devo vedere per forza il documento mentre si forma?',
        'No: lo puoi nascondere e continuare a evidenziare a tutta pagina. Un contatore dice quante parti hai raccolto, e lo apri quando hai finito.',
      ],
      [
        'Funziona con le scansioni e con le foto?',
        'Sì: le parole vengono riconosciute sul tuo dispositivo e quelle dubbie restano segnate. Con «Ritaglia» prendi un pezzo di pagina com’è.',
      ],
      [
        'So da che pagina viene ogni parte?',
        'Sì: accanto a ogni parte c’è la pagina di origine, e un clic la riapre lì. Se preferisci puoi avere autore, anno e pagina, con la bibliografia.',
      ],
      [
        'Avevo già evidenziato il PDF con Acrobat: devo rifare tutto?',
        'No: se il file contiene già evidenziature, un pulsante le raccoglie tutte nel documento, con le loro note.',
      ],
      [
        'Mi aiuta anche a studiare?',
        'Sì: «Ripassa» copre le parole che scegli nelle tue parti e ti interroga, e puoi esportare le schede per Anki, l’app gratuita per memorizzare.',
      ],
      ['I miei documenti vengono caricati su un server?', 'No: lettura, riconoscimento e scrittura avvengono nel browser, sul tuo dispositivo.'],
    ],
  },
  annota: {
    title: 'Commentare un PDF: evidenzia, note e commenti, gratis',
    desc: 'Evidenzia, sottolinea e barra il testo di un PDF, aggiungi note e commenti con il tuo nome: si leggono in Acrobat, Anteprima e nei browser. Senza upload.',
    h1: 'Commenti e note sul PDF',
    h2: 'Come evidenziare e commentare un PDF',
    rel: ['modifica', 'confronta', 'unisci'],
    steps: [
      'Apri il PDF.',
      'Scegli Evidenzia, Sottolinea, Barra, Nota o Testo e lavora sulla pagina; scrivi i commenti nel pannello.',
      'Salva il PDF con i commenti (e, se vuoi, il riepilogo).',
    ],
    faq: [
      [
        'I commenti si vedono in Acrobat?',
        'Sì: sono annotazioni PDF vere, con autore e data. Si vedono, si spostano e si rispondono in Acrobat Reader, Anteprima di macOS, Chrome, Edge e Firefox.',
      ],
      [
        'Posso evidenziare un PDF scansionato?',
        'Sì: sulle scansioni l’evidenziatura segue il riquadro che trascini; sui PDF con testo segue le righe del testo.',
      ],
      ['Come raccolgo tutti i commenti?', 'Insieme al PDF puoi scaricare il riepilogo: per ogni commento la pagina, il tipo, il testo evidenziato e la nota.'],
      ['Il testo del documento cambia?', 'No: i commenti stanno sopra la pagina e si possono togliere; il documento resta com’è.'],
      ['Il PDF viene caricato su un server?', 'No: tutto avviene nel browser.'],
    ],
  },
  contratto: {
    title: 'Contratto di affitto e comodato gratuito: compilazione guidata, PDF e Word',
    desc:
      'Contratto di locazione 4+4, 3+2 a canone concordato, transitorio, per studenti, a uso negozio o ufficio, uso ' +
      'foresteria, box auto, affitto di terreni agricoli e comodato d’uso gratuito: compilazione guidata, clausole a scelta, ' +
      'testo modificabile, PDF e Word. Senza upload.',
    h1: 'Contratto di affitto e comodato',
    h2: 'Come scrivere un contratto di affitto o di comodato',
    rel: ['visure', 'firme', 'modifica'],
    steps: [
      'Scegli il tipo di contratto (4+4, 3+2, transitorio, studenti, uso diverso, foresteria, box auto, fondo rustico o comodato).',
      'Compila i dati nella colonna: quelli obbligatori sono segnati, i dati catastali si leggono anche dalla visura in PDF.',
      'Scegli le clausole facoltative, modifica gli articoli che vuoi e scarica PDF, Word e il promemoria di registrazione.',
    ],
    faq: [
      [
        'Quali contratti posso fare?',
        'Locazione abitativa a canone libero (4+4), a canone concordato (3+2), transitoria (da 1 a 18 mesi), per studenti ' +
          'universitari (da 6 a 36 mesi), locazione a uso diverso (negozio, ufficio, laboratorio: 6+6), locazione a uso foresteria ' +
          '(a un’impresa per i suoi dipendenti), locazione di box auto o posto auto, affitto di fondo rustico (terreni agricoli, ' +
          'legge 203/1982, anche con patti in deroga) e comodato d’uso gratuito di immobile.',
      ],
      [
        'Il contratto rispetta la legge?',
        'Il testo segue la legge 431/1998, la legge 392/1978, il D.M. 16 gennaio 2017, la legge 203/1982 sui contratti ' +
          'agrari e il codice civile, citati articolo per articolo. Durate minime, deposito massimo di tre mensilità, clausola ' +
          'sull’APE e pagamento tracciabile sono applicati da soli; le clausole nulle non vengono mai proposte. Per i casi ' +
          'particolari è sempre bene farlo vedere a un professionista.',
      ],
      [
        'Posso modificare il testo?',
        'Sì: ogni articolo si modifica direttamente nell’anteprima, si può togliere un articolo facoltativo e aggiungere ' +
          'clausole personalizzate. Il Word scaricato si modifica come qualsiasi documento.',
      ],
      [
        'Mi dice come registrarlo?',
        'Sì: insieme al contratto c’è il promemoria con la scadenza della registrazione, l’imposta di registro e i bolli ' +
          'calcolati, la cedolare secca (con la lettera per l’inquilino) e le comunicazioni da fare.',
      ],
      [
        'Posso usare la visura catastale?',
        'Sì: trascina la visura in PDF e foglio, particella, subalterno, categoria, rendita, indirizzo, pertinenze e proprietari si compilano da soli.',
      ],
      ['I dati vengono inviati da qualche parte?', 'No: tutto avviene nel browser. La bozza resta solo su questo dispositivo, oppure la salvi tu in un file.'],
    ],
  },
  passa: {
    title: 'Invia file tra colleghi, computer e telefono: la chat dello studio, cifrata',
    desc:
      'La chat dello studio: messaggi e file di ogni dimensione tra i computer e i telefoni dello studio, cifrati, ' +
      'senza app né account. Sulla stessa rete i file vanno diretti da un dispositivo all’altro; da fuori ufficio passano ' +
      'cifrati dalla cassetta dello studio. Ogni file arriva con l’impronta verificata.',
    h1: 'Invia file tra colleghi, computer e telefono',
    h2: 'Come mandare un file a un collega o al tuo telefono senza cloud',
    rel: ['immagini', 'migliora', 'comprimi'],
    steps: [
      'Sul primo computer apri «Invia file» e crea la rete dello studio: compare il codice dello studio, con il suo QR.',
      'Sugli altri computer scrivi il codice una volta; dal telefono basta inquadrare il QR dello studio con la fotocamera.',
      'Scegli a chi mandare e trascina i file: arrivano identici, pronti da aprire in file360 o da salvare.',
    ],
    faq: [
      [
        'I file passano da un server?',
        'Sulla stessa rete no: vanno direttamente da un dispositivo all’altro, cifrati. Dal servizio che mette in ' +
          'contatto i dispositivi passano solo pochi messaggi cifrati. Se il destinatario è spento o fuori ufficio, il file aspetta ' +
          'cifrato nella cassetta dello studio, che non può leggerlo.',
      ],
      [
        'Come entra il telefono?',
        'Sul computer apri il codice dello studio e inquadra il suo QR con la fotocamera del telefono: si apre file360 con il codice già scritto, tocchi «Entra». Una volta sola.',
      ],
      [
        'C’è un limite di dimensione?',
        'Sulla stessa rete no: i file si mandano a pezzi e si ricompongono, anche di molti gigabyte; ogni file arriva con la sua impronta SHA-256 controllata dalle due parti.',
      ],
    ],
  },
  leggicontratto: {
    title: 'Analisi di un contratto ricevuto: clausole vessatorie e illegittime prima di firmare',
    desc:
      'Carica il contratto da firmare (PDF anche scansionato, Word o testo): deposito oltre tre mensilità, durata ' +
      'sotto il minimo, foro sbagliato, recesso escluso, spese straordinarie all’inquilino, rinnovo tacito, penali, modifiche ' +
      'unilaterali, clausole senza doppia firma. Frase esatta, norma e modifica da chiedere. Senza upload.',
    h1: 'Analisi di un contratto ricevuto',
    h2: 'Come controllare un contratto prima di firmarlo',
    rel: ['contratto', 'confronta', 'oscura'],
    steps: [
      'Carica il contratto (PDF, anche scansionato, Word, foto) oppure incolla il testo.',
      'Guarda le clausole da cambiare, da guardare e da sapere: per ognuna la frase esatta evidenziata nel testo, la norma e la modifica da chiedere.',
      'Copia la lettera con le richieste di modifica, aggiungi le scadenze al calendario e scarica il rapporto.',
    ],
    faq: [
      [
        'Che contratti controlla?',
        'Locazioni abitative (4+4, 3+2, transitorie, per studenti), locazioni a uso diverso, foresteria, box, comodato, e ' +
          'contratti di servizi o fornitura con un consumatore. Le regole seguono la legge 431/1998, la legge 392/1978, il codice ' +
          'civile e il Codice del consumo.',
      ],
      [
        'È un parere legale?',
        'No: è un controllo automatico che trova le clausole note per essere nulle, contestabili o onerose e spiega ' +
          'perché, citando la norma. Per i contratti importanti fatti assistere da un professionista.',
      ],
      ['Il contratto viene caricato su un server?', 'No: tutto avviene nel browser. Il testo non lascia il dispositivo.'],
    ],
  },
  daticontratto: {
    title: 'Leggere un contratto ed estrarre tutti i dati: parti, scadenze, importi, foro',
    desc:
      'Carica un contratto (PDF anche scansionato, Word, foto o testo): parti con codice fiscale e partita IVA, ' +
      'oggetto, decorrenza, durata, scadenza, rinnovo, disdetta, recesso, canone o prezzo, pagamenti, IBAN, penali, garanzie, ' +
      'foro, firme e allegati, ognuno con la sua frase. Date in calendario, Excel e scheda PDF. Senza upload.',
    h1: 'Leggi un contratto: tutti i dati',
    h2: 'Come ricavare i dati fondamentali di un contratto',
    rel: ['leggicontratto', 'estrai', 'confronta'],
    steps: [
      'Carica il contratto (PDF, anche scansionato, Word, foto), anche più contratti insieme, oppure incolla il testo.',
      'Leggi il riepilogo e i dati raggruppati: tocca un dato per vedere la frase del contratto da cui viene; in fondo, ciò che il contratto non indica.',
      'Aggiungi le scadenze al calendario, copia i dati, scarica l’Excel (un contratto per riga) o la scheda in PDF.',
    ],
    faq: [
      [
        'Quali contratti legge?',
        'Contratti di ogni tipo: servizi, forniture, appalti, incarichi professionali, lavoro, locazioni, comodati, ' +
          'compravendite, licenze, agenzia, finanziamenti, condizioni generali. Il tipo viene riconosciuto dal titolo e dal testo; ' +
          'i dati comuni (parti, durata, importi, foro…) si cercano in tutti.',
      ],
      [
        'Come faccio a sapere che un dato è giusto?',
        'Ogni dato porta con sé la frase da cui viene, con l’articolo e la pagina: un tocco e la frase si illumina nel ' +
          'testo. Codici fiscali, partite IVA e IBAN sono controllati con la cifra di controllo. I dati calcolati (per esempio la ' +
          'scadenza ricavata da inizio e durata) sono segnati come tali.',
      ],
      [
        'E se il contratto è una scansione?',
        'Il testo viene riconosciuto con l’OCR, sul dispositivo. Con una scansione di buona qualità i dati sono gli stessi di un PDF nativo.',
      ],
      [
        'Il contratto viene caricato su un server?',
        'No: tutto avviene nel browser, senza intelligenza artificiale esterna. Il testo non lascia il dispositivo.',
      ],
    ],
  },
  dividizip: {
    title: 'Creare, dividere ed estrarre file ZIP, anche con password',
    desc:
      'Metti una cartella o dei file in uno ZIP, o in più ZIP sotto il peso che scegli (per esempio 30 MB per la ' +
      'PEC). Dividi uno ZIP grande, anche di centinaia di MB, in ZIP che si aprono da soli. Estrai i file, anche da ZIP ' +
      'protetti con AES. Password AES-256 facoltativa. Gratis, nel browser, senza caricare i file.',
    h1: 'Creare, dividere ed estrarre ZIP',
    h2: 'Come creare, dividere o aprire uno ZIP',
    rel: ['comprimi', 'passa', 'unisci'],
    steps: [
      'Trascina una cartella, dei file o uno ZIP (oppure «Scegli una cartella»).',
      'Scegli cosa fare: un solo ZIP, più ZIP sotto un peso (per esempio 30 MB) o in un numero di parti; con uno ZIP, dividerlo o estrarre i file. Se vuoi, aggiungi una password.',
      'Scarica gli ZIP (ognuno completo e controllato file per file) o estrai i file in una cartella.',
    ],
    faq: [
      [
        'Chi riceve gli ZIP divisi deve ricomporli?',
        'No: ogni ZIP è un archivio completo, che si apre da solo con qualsiasi programma (anche quello già presente in Windows o sul Mac). Non sono volumi .z01, .z02 da riunire.',
      ],
      [
        'Che differenza c’è tra password AES-256 e «compatibile»?',
        'AES-256 è la protezione forte, la stessa di 7-Zip e WinZip: si apre con 7-Zip, WinRAR, WinZip, Keka o con ' +
          'file360, ma non con Esplora file di Windows né con Utility Archivio del Mac. «Compatibile» si apre con un doppio clic ' +
          'ovunque, ma è debole: va bene contro i curiosi, non per dati personali o riservati.',
      ],
      [
        'Dividendo uno ZIP, i file vengono ricompressi o cambiati?',
        'No: i dati compressi si copiano così come sono, con lo stesso codice di controllo (CRC). Alla fine ogni ZIP ' +
          'viene riaperto e ogni file controllato. I file già protetti da password restano protetti dalla stessa password.',
      ],
      [
        'E se un solo file è più grande del limite?',
        'Se è salvato senza compressione viene compresso; se è un PDF si può dividere in più PDF di pagine consecutive; altrimenti resta intero, da solo in uno ZIP, e lo strumento lo dice.',
      ],
      [
        'Posso aprire uno ZIP con password che Windows non apre?',
        'Sì: con «Estrai i file» scrivi la password e puoi estrarre tutto in una cartella, scaricare un file o aprirlo ' +
          'direttamente in file360. Funziona con le password AES (128, 192, 256 bit) e con quelle tradizionali.',
      ],
      [
        'Funziona con archivi molto grandi?',
        'Sì: lo ZIP non viene caricato tutto in memoria, si leggono solo i pezzi che servono. Vanno bene archivi di centinaia di MB o di qualche GB, anche in formato ZIP64.',
      ],
      ['I file vengono caricati su un server?', 'No: tutto avviene nel browser. I file non lasciano il dispositivo.'],
    ],
  },
  autentica: {
    title: 'Verifica di autenticità di un PDF: il documento è stato modificato?',
    desc:
      'Controlla se un PDF ricevuto (fattura, contratto, certificato, estratto conto) è stato modificato dopo la ' +
      'creazione: versioni precedenti rimaste nel file e che cosa è cambiato, testo cambiato dopo la firma digitale, date e ' +
      'programmi dei metadati, cifre in un carattere diverso, testo nascosto, coperture bianche sulle scansioni. Senza upload.',
    h1: 'Verifica di autenticità di un PDF',
    h2: 'Come capire se un PDF è stato modificato',
    rel: ['firme', 'confronta', 'verificapdfa'],
    steps: [
      'Trascina il PDF da controllare, anche più di uno.',
      'Guarda l’esito e i controlli: ogni segno è spiegato e, quando riguarda un punto preciso, è evidenziato sulla pagina.',
      'Se il file contiene versioni precedenti, scaricale o confrontale con quella finale; scarica il rapporto in PDF.',
    ],
    faq: [
      [
        'Può dire con certezza che un PDF è autentico?',
        'No, e nessun programma può: un documento ricreato da zero o ristampato non porta tracce. Può trovare i segni ' +
          'concreti di una modifica: versioni precedenti rimaste nel file, testo cambiato dopo una firma, date incoerenti, cifre ' +
          'scritte con un altro carattere, rettangoli bianchi sopra una scansione.',
      ],
      [
        'Che cosa sono le versioni precedenti?',
        'Molti programmi, quando salvano un PDF modificato, aggiungono le modifiche in coda al file e lasciano dentro la ' +
          'versione di prima. Qui vengono recuperate: si possono scaricare, confrontare parola per parola con quella finale e ' +
          'ottenere il PDF con le modifiche evidenziate.',
      ],
      ['Il file viene caricato su un server?', 'No: tutto avviene nel browser. Il PDF non lascia il dispositivo.'],
    ],
  },
  incassi: {
    title: 'Incassi e pagamenti veri: estratto conto abbinato alle fatture, scaduti e solleciti',
    desc:
      'Carica l’estratto conto (PDF anche scansionato o CSV dell’home banking) e le fatture emesse e ricevute: quali ' +
      'fatture sono state davvero incassate o pagate, quando e con quanto ritardo, quali sono scadute, il sollecito già ' +
      'scritto, i movimenti senza fattura. Senza upload.',
    h1: 'Incassi e pagamenti veri',
    h2: 'Come sapere quali fatture sono state davvero pagate',
    rel: ['vendite', 'estrattoconto', 'fatture'],
    steps: [
      'Carica insieme le fatture (XML, P7M, lo ZIP del cassetto fiscale o i PDF della fattura elettronica) e l’estratto conto dello stesso periodo, in PDF o CSV.',
      'Il programma abbina ogni movimento alla fattura che paga: importo, rate, nome della controparte e numero della ' +
        'fattura nella causale, anche un bonifico per più fatture o una fattura pagata in più volte.',
      'Guarda le fatture scadute e non incassate, il ritardo vero di ogni cliente e i movimenti senza fattura; copia il sollecito o scaricalo in PDF; scarica tutto in Excel.',
    ],
    faq: [
      [
        'Come capisce quale movimento paga una fattura?',
        'Confronta l’importo con il totale da pagare (o con le rate scritte in fattura) e cerca nella causale il nome ' +
          'della controparte e il numero della fattura. Riconosce anche un bonifico che paga più fatture dello stesso cliente e una ' +
          'fattura pagata in più volte. Le fatture successive all’ultimo movimento dell’estratto restano «da giudicare».',
      ],
      [
        'Va bene l’estratto conto scansionato?',
        'Sì: le pagine si migliorano e si leggono con il riconoscimento del testo (OCR), sul dispositivo. Il CSV dell’home banking è ancora più preciso.',
      ],
      ['I dati vengono inviati da qualche parte?', 'No: tutto avviene nel browser. Fatture ed estratti conto non lasciano il dispositivo.'],
    ],
  },
  vendite: {
    title: 'Analisi di vendite e acquisti dalle fatture elettroniche: clienti, fornitori, mappa e statistiche',
    desc:
      'Carica le fatture emesse e ricevute (XML, P7M, ZIP del cassetto fiscale o PDF): mappa dei clienti fino al ' +
      'civico, chi sono e che cosa comprano, fornitori e rincari, vendite meno acquisti, cassa prevista, IVA stimata, stima dei ' +
      'prossimi mesi ed Excel. Senza upload.',
    h1: 'Analisi di vendite e acquisti',
    h2: 'Come analizzare vendite e acquisti partendo dalle fatture',
    rel: ['fatture', 'excel', 'f24'],
    steps: [
      'Carica le fatture emesse e ricevute: i file XML o P7M, lo ZIP scaricato dal cassetto fiscale o i PDF della fattura elettronica, anche tutta la cartella.',
      'Guarda le scoperte, la mappa dei clienti e le schede Clienti, Fornitori, Prodotti, Andamento e Incassi e pagamenti; filtra per periodo, tipo di cliente e territorio.',
      'Tocca un Comune sulla mappa per vedere chi sono i clienti e che cosa hanno comprato; scarica tutto in Excel.',
    ],
    faq: [
      [
        'Quali dati usa?',
        'Solo quelli scritti nelle fatture: cliente e sede, data, righe con prodotti, quantità e prezzi, imponibile, IVA, ' +
          'modalità e scadenze di pagamento. La posizione sulla mappa è quella del Comune della sede del cliente, presa da un ' +
          'elenco dei Comuni italiani incorporato nel programma.',
      ],
      ['Le fatture vengono caricate su un server?', 'No: tutto avviene nel browser, anche la mappa. Nessun dato esce dal dispositivo.'],
      [
        'Che cosa scopre?',
        'La concentrazione del fatturato sui primi clienti, i clienti abituali che non comprano da più tempo del loro ' +
          'solito, il mese migliore e il peggiore, i prodotti comprati insieme, le variazioni di prezzo, il raggio d’azione dalla ' +
          'sede, i termini di pagamento e una stima dei prossimi tre mesi.',
      ],
      [
        'E se carico anche le fatture di acquisto?',
        'Il programma riconosce l’azienda (chi ha emesso più fatture) e analizza solo le vendite; le fatture di acquisto ' +
          'vengono contate ed escluse. Se nei file ci sono più aziende, si sceglie quale analizzare.',
      ],
    ],
  },
  rilevaai: {
    title: 'Rilevatore di testo AI e antiplagio: Claude, ChatGPT, Gemini, senza upload',
    desc:
      'Verifica se un compito, una tesina o un documento è stato scritto con Claude (Haiku, Sonnet, Opus): modello ' +
      'statistico dello stile, passaggi evidenziati, prove nei file Word, PowerPoint, Excel e PDF, residui di chat, testo ' +
      'nascosto, passaggi identici. Tutto sul tuo dispositivo.',
    h1: 'Testo scritto con l’AI?',
    h2: 'Come verificare se un testo è stato scritto con l’AI',
    rel: ['confronta', 'conta', 'oscura'],
    steps: [
      'Trascina uno o più file (Word, PowerPoint, Excel, PDF, OpenDocument) oppure incolla il testo.',
      'Leggi l’esito: lo stile confrontato con quello di Claude, con i passaggi evidenziati, e le prove trovate ' +
        '(programma che ha creato il file, nomi di assistenti, caratteri delle chat, residui di conversazione, testo nascosto).',
      'Confronta il testo con altri compiti o con le risposte dell’AI alla stessa consegna, e scarica il rapporto.',
    ],
    faq: [
      [
        'Come riconosce un testo scritto da Claude?',
        'Con un modello statistico calcolato sul tuo dispositivo, addestrato su 970 testi scritti da Claude (Haiku, ' +
          'Sonnet e Opus, in 47 generi, anche su richieste come «scrivilo in modo che non sembri fatto con l’AI») e su oltre 40.000 ' +
          'testi scritti da persone prima degli assistenti AI. Su testi di prova riconosce il 98% dei testi di Haiku, il 90% di ' +
          'Sonnet e l’80% di Opus.',
      ],
      [
        'Quanto spesso sbaglia su un testo scritto da una persona?',
        'La soglia è tarata per segnalare al massimo 3 testi umani su 1.000 in ogni gruppo misurato. Su testi mai visti ' +
          'dal modello: nessun falso allarme su 901 brani di letteratura, 733 articoli di Fanpage e 700 temi e appunti di studenti, ' +
          '1 su 500 tra le tesi, 5 su 707 tra gli articoli del Post, i testi umani più simili allo stile di Claude. È una ' +
          'valutazione statistica, non una prova: un testo segnalato va verificato.',
      ],
      [
        'Quali prove trova?',
        'Sono certe solo quando il file nomina un assistente: nei metadati, nell’autore di un commento o nel carattere della ' +
          'sua chat. Poi le frasi della conversazione («Spero che ti sia utile», «Fammi sapere se…»), la formattazione Markdown e il ' +
          'testo nascosto. Il programma che ha creato il file (per esempio python-docx o ReportLab) è solo un indizio: lo usano gli ' +
          'assistenti AI, ma anche gestionali e siti.',
      ],
      [
        'Funziona con un testo incollato?',
        'Sì: scrivi o incolla il testo. Se lo incolli da Word o da una pagina web, si controllano anche i caratteri tipografici.',
      ],
      [
        'Posso controllare i compiti di tutta la classe?',
        'Sì: trascina tutti i file insieme. Per ognuno vedi l’esito e, tra i file, i passaggi identici di almeno 8 parole.',
      ],
      ['I testi vengono inviati a un server?', 'No: tutto avviene nel browser, sul tuo dispositivo.'],
    ],
  },
};
