/* ---------- Novità e cronologia delle versioni ----------
   (Modulo rimandato: arriva con la scheda delle novità. Nel codice d'avvio entra solo l'indice «file360:versioni» che
   tools/build/bundle.js ricava da qui, senza i testi: il file deve contenere solo «export const VERSIONI = [...]».)
   A ogni aggiornamento, chi usava già file360 vede cosa è cambiato dalla sua ultima visita. La cronologia completa (da
   Officina PDF in poi) si apre dal piè di pagina o con l'indirizzo #novita. Per un aggiornamento nuovo basta
   aggiungere una voce IN CIMA a VERSIONI: il resto è automatico.
   COME SI SCRIVE UNA NOTA (vale per ogni versione futura; la prova novita.test.js lo controlla):
   - ogni punto è [tipo, testo, strumento]: tipo 'nuovo' (prima non c'era), 'meglio' (c'era e ora funziona meglio)
     o 'corretto' (non funzionava come doveva); strumento è l'id dello strumento (o un elenco), se il punto ne riguarda uno;
   - una frase semplice, al massimo 180 caratteri, che dice cosa puoi fare ora, non come è fatto dentro;
   - niente parole tecniche che chi usa file360 non conosce.
   «strumenti»: gli strumenti nuovi della versione (bollino «Nuovo» per 30 giorni e pulsante «Apri» nelle novità);
   «prova»: dove si provano le funzioni nuove. Gli strumenti citati nei punti (di ogni tipo) arrivati dopo l'ultima
   visita, negli ultimi 30 giorni, prendono il bollino «Aggiornato» e, all'apertura, una riga che spiega cosa è cambiato:
   per questo il testo di ogni punto deve stare in piedi da solo. */
export const VERSIONI = [
  {
    v: '2.77',
    nome: 'Alla prova del nuovo',
    data: '2026-12-31',
    punti: [
      ['meglio', 'PDF in Word: opuscoli e copertine con il testo sopra una foto o un colore pieno restano com’erano, e il testo si modifica.', 'word'],
      ['meglio', 'PDF in Word: negli articoli di rivista le note a margine e la lettera iniziale grande non finiscono più in mezzo alle frasi.', 'word'],
      ['corretto', 'PDF in Word: le foto non diventano più tabelle piene di righe, e il documento non si allunga di pagine in più.', 'word'],
      ['meglio', 'PDF in Excel: listini con fasce scure e tabelle con poche linee vanno ognuno nelle sue colonne, un numero per cella.', 'excel'],
      ['corretto', 'PDF in Excel: «52.948» resta cinquantaduemila anche se nella pagina ci sono ore scritte «6.48»; i codici lunghi restano esatti.', 'excel'],
      ['meglio', 'Scansioni di bilanci in lire: gli importi letti a pezzi («6. 680.024») tornano un numero solo.', ['ocr', 'word', 'excel']],
    ],
  },
  {
    v: '2.76',
    nome: 'Rifai, con un tocco',
    data: '2026-12-31',
    punti: [
      ['nuovo', 'Appena apri un PDF trovi accanto il pulsante «Rifai» con il tuo ultimo lavoro, per esempio «Rifai: Word, in inglese»: un tocco e parte.'],
      [
        'meglio',
        'In «Scrivi cosa fare» le frecce e Invio arrivano anche ai tuoi ultimi lavori e alle frasi d’esempio. Funziona anche con il lettore di schermo.',
      ],
      ['meglio', 'Il pulsante «Scrivi cosa fare» ora si vede anche sui telefoni più piccoli.'],
    ],
  },
  {
    v: '2.75',
    nome: 'I conti tornano',
    data: '2026-12-31',
    punti: [
      [
        'meglio',
        'Nelle scansioni in italiano gli importi letti con il punto («777.36») prendono da soli la virgola. Orari e paragrafi restano come sono.',
        ['ocr', 'word', 'excel'],
      ],
      [
        'nuovo',
        '«Rivedi» segnala quando quantità per prezzo non fa l’importo, anche con lo sconto, e ti propone il numero che fa tornare il conto.',
        ['ocr', 'excel'],
      ],
      ['nuovo', '«Rivedi» controlla anche imponibile, IVA e totale di una fattura scansionata e ti avvisa se uno dei tre non corrisponde.', ['ocr', 'excel']],
      ['corretto', 'Sul telefono il lettore di schermo legge la riga delle scelte con le stesse parole che si vedono.', ['ocr', 'word', 'excel']],
    ],
  },
  {
    v: '2.74',
    nome: 'Pronti al primo tocco',
    data: '2026-12-31',
    punti: [
      [
        'meglio',
        'Aprendo uno strumento da un link scegli il file quasi subito: su un telefono lento Modifica è pronta in 2 secondi, non più in 5.',
        ['modifica', 'word'],
      ],
      ['corretto', 'Mentre la pagina di uno strumento finisce di caricarsi non si vedono più scritte sovrapposte e niente si sposta.'],
      ['corretto', 'Su un computer lento il menu del tasto destro sulle pagine non si chiude più da solo appena aperto.', 'ordina'],
    ],
  },
  {
    v: '2.73',
    nome: 'Word come l’originale',
    data: '2026-12-31',
    punti: [
      ['meglio', 'Un modulo fitto di caselle, come il 730, in Word resta sulle sue pagine: caselle al loro posto e scritte modificabili.', 'word'],
      ['meglio', 'In Word le frasi che passano alla pagina o alla colonna dopo restano intere, e gli elenchi sono elenchi veri.', 'word'],
      ['meglio', 'In Word grassetti, colori delle scritte e fondi delle tabelle sono quelli del PDF, anche quando il carattere non ha un nome.', 'word'],
      ['meglio', 'Nelle fotocopie sporche macchie, timbri e bordi non diventano più parole senza senso.', ['ocr', 'word']],
      ['meglio', 'In Excel gli importi in euro, lire o dollari tengono la loro valuta e restano numeri da sommare.', 'excel'],
      ['corretto', 'Una pagina scritta al computer con un logo non viene più riletta come una scansione: il testo in Word è quello esatto.', 'word'],
      ['corretto', 'Aprendo uno strumento appena caricata la pagina, le scritte della barra in alto si leggono sempre.'],
    ],
  },
  {
    v: '2.72',
    nome: 'La pagina iniziale più leggera',
    data: '2026-12-31',
    punti: [
      ['meglio', 'La ricerca nella pagina iniziale risponde più svelta mentre scrivi, anche sui telefoni meno potenti.'],
      ['meglio', 'Tornando alla pagina iniziale dopo il primo strumento non c’è più un attimo di attesa.'],
      ['meglio', 'Sul telefono la pagina iniziale è più corta: «I più usati» stanno su una riga che scorri di lato.'],
    ],
  },
  {
    v: '2.71',
    nome: 'La diapositiva prima di convertire',
    data: '2026-12-31',
    punti: [
      [
        'nuovo',
        'PDF in PowerPoint mostra la diapositiva vera accanto alla pagina, prima di convertire e anche a file pronto. Le scansioni si leggono solo se lo chiedi.',
        'pdfppt',
      ],
      [
        'meglio',
        'Col telefono di traverso la pagina ha più di metà dell’altezza in tutti gli strumenti: le barre si stringono e le opzioni salgono dal basso.',
      ],
      [
        'meglio',
        'Sul telefono Misure e Copia conforme mostrano la pagina larga quanto lo schermo. In Misure ritocca l’ultimo punto per finire un percorso.',
        'misure',
      ],
      ['corretto', 'Nelle presentazioni i numeri delle tabelle strette non vanno più a capo e il testo delle copertine non è più doppio.', 'pdfppt'],
      ['corretto', 'Le presentazioni PowerPoint fatte con altri programmi si aprono anche appena entri nel sito.'],
    ],
  },
  {
    v: '2.70',
    nome: 'Il testo che chiude il buco',
    data: '2026-12-31',
    punti: [
      [
        'meglio',
        'In Modifica, se cancelli o accorci un paragrafo del PDF, il testo sotto sale a chiudere il buco, come in Word. Anche unendo due paragrafi con Backspace.',
        'modifica',
      ],
      [
        'nuovo',
        'In Modifica le immagini e le tabelle fra i paragrafi scendono e salgono con il testo e, se non ci stanno, passano intere alla pagina dopo.',
        'modifica',
      ],
      ['meglio', 'In Modifica la pagina aggiunta in fondo ha anche le linee e le cornici dell’intestazione e del piè di pagina.', 'modifica'],
      ['corretto', 'In Modifica, con un logo in alto, la pagina aggiunta non fa più ricomparire doppio il testo della pagina da cui è copiata.', 'modifica'],
    ],
  },
  {
    v: '2.69',
    nome: 'Le tue scelte, anche domani',
    data: '2026-12-30',
    prova: ['ricette'],
    punti: [
      ['nuovo', 'I passaggi fatti su un documento si salvano come ricetta con le tue scelte: un altro giorno li applichi a 20 PDF senza riaprire il primo.'],
      ['nuovo', 'Logo, timbro, firma e scritte aggiunti con Modifica escono nello stesso punto sugli altri PDF, con «Rifai su altri PDF».', 'modifica'],
      ['nuovo', 'Oscura su tanti file: una parola coperta a mano si copre con un tocco in tutti, e un dato lasciato leggibile si lascia in tutti.', 'oscura'],
      ['meglio', 'Con 20 file da oscurare le pagine da ricontrollare arrivano in pochi secondi; la rilettura di sicurezza si fa subito dopo.', 'oscura'],
      ['corretto', 'Nel controllo delle pagine oscurate, sul computer, una zona disegnata a mano ora resta esattamente dove la disegni.', 'oscura'],
    ],
  },
  {
    v: '2.67.1',
    nome: 'Schede più larghe',
    data: '2026-12-31',
    punti: [
      ['meglio', 'Sul telefono le schede degli strumenti sono più larghe: le animazioni si leggono e le descrizioni si vedono intere.'],
      ['corretto', 'Nelle animazioni di Tesi e Fatture pagate le scritte non si coprono più e non vanno a capo.'],
    ],
  },
  {
    v: '2.67',
    nome: 'Di nuovo, con un tocco',
    data: '2026-12-30',
    punti: [
      [
        'nuovo',
        'In «Scrivi cosa fare» trovi i tuoi ultimi lavori, come «Word, in inglese» o «Comprimi, per PEC»: un tocco e ripartono sul documento aperto.',
        ['word', 'excel', 'ocr', 'comprimi', 'immaginipdf', 'pdfa', 'numeri', 'impagina', 'migliora'],
      ],
      [
        'nuovo',
        'Anche Numeri, Impagina, Migliora, Proteggi, Oscura, Confronta e Dividi si riaprono con le tue ultime scelte. Password e testi non si salvano mai.',
        ['numeri', 'impagina', 'migliora', 'proteggi', 'oscura', 'confronta', 'dividi'],
      ],
    ],
  },
  {
    v: '2.66',
    nome: 'Le pagine a portata di clic',
    data: '2026-12-30',
    punti: [
      ['nuovo', 'In Modifica giri la pagina che guardi o ne aggiungi una bianca con i pulsanti sotto il documento, senza passare dal menu.', 'modifica'],
      ['meglio', 'Quando il menu degli strumenti è ridotto alle icone, passaci sopra col mouse: si allarga coi nomi e, uscendo, torna piccolo.'],
      ['corretto', 'In Copia conforme le scelte di «Chi attesta» e «Dove» si vedono tutte: prima le ultime finivano fuori dallo schermo.', 'conforme'],
      ['corretto', 'In Copia conforme «Avv.» non compare più da solo: il titolo davanti al nome lo scegli o lo scrivi tu, oppure lo lasci vuoto.', 'conforme'],
    ],
  },
  {
    v: '2.65.2',
    nome: 'Scansioni lette fino in fondo',
    data: '2026-12-30',
    punti: [
      ['corretto', 'Una scansione con sopra solo una data o un numero di protocollo ora si legge e si modifica riga per riga.', 'modifica'],
      [
        'corretto',
        'Cambiare una scelta o annullare mentre le scansioni si leggono non fa più comparire un errore e non blocca più la conversione.',
        ['word', 'ocr'],
      ],
    ],
  },
  {
    v: '2.65.1',
    nome: 'Scansioni in Word più fedeli',
    data: '2026-12-29',
    punti: [
      ['corretto', 'Da PDF a Word importi, date e firme sulla stessa riga restano incolonnati come nell’originale, senza attaccarsi al testo.', 'word'],
      ['corretto', 'In Word le pagine in orizzontale dentro un documento verticale hanno il loro foglio e non escono più tagliate.', 'word'],
      [
        'meglio',
        'Più scansioni diverse nello stesso PDF: in Word ognuna tiene il suo carattere, con grandezze, grassetti ed elenchi puntati più precisi.',
        'word',
      ],
      ['meglio', 'Una tabella scansionata troppo fitta per essere letta bene resta un’immagine nel Word, invece di riempirsi di lettere sbagliate.', 'word'],
    ],
  },
  {
    v: '2.65',
    nome: 'Più svelta sul telefono',
    data: '2026-12-28',
    punti: [
      ['meglio', 'Sul telefono la ricerca nella pagina iniziale risponde più in fretta: mentre scrivi l’orbita in cima si ferma e riparte appena smetti.'],
      ['meglio', 'Aprire uno strumento dalla pagina iniziale e tornarci è più rapido sui telefoni meno potenti.'],
      ['meglio', 'Sui telefoni piccoli, come iPhone SE, la pagina iniziale è più corta: «I più usati» stanno su una riga che scorre di lato.'],
    ],
  },
  {
    v: '2.64.1',
    nome: 'La testata si legge sempre',
    data: '2026-12-28',
    punti: [['corretto', 'Con il tema chiaro, aprendo un file dalla home, la barra in alto a volte restava con le scritte bianche e non si leggeva.']],
  },
  {
    v: '2.64',
    nome: 'Word uguale al PDF',
    data: '2026-12-28',
    punti: [
      ['meglio', 'Da PDF a Word le pagine restano le stesse: niente più mezze pagine in fondo e numeri di pagina che scivolano in quella dopo.', 'word'],
      ['meglio', 'In Word grafici e riquadri colorati sono come nel PDF: il grafico è un’immagine intera, il testo intorno resta modificabile.', 'word'],
      ['meglio', 'Le tabelle con le sole righe orizzontali diventano tabelle vere di Word, con colonne ombreggiate, bordi e numeri incolonnati.', 'word'],
      ['corretto', 'I documenti su due colonne vicine, come la Gazzetta Ufficiale, in Word si leggono nell’ordine giusto.', 'word'],
    ],
  },
  {
    v: '2.63',
    nome: 'Niente si perde',
    data: '2026-12-28',
    punti: [
      [
        'corretto',
        'I messaggi e i file della chat dello studio non si perdono più: file360 li rimanda da solo finché il collega non li ha ricevuti, anche se chiudi subito.',
        'passa',
      ],
      ['nuovo', 'Nei Compiti vedi «In attesa di conferma» finché il computer del collega non ha ricevuto il compito.', 'compiti'],
      ['meglio', 'Su un telefono lento la pagina di uno strumento aperta da un link è pronta prima: Comprimi in 2,9 secondi invece di 3,1.'],
      ['corretto', 'Al telefono il «Lo sapevi?» sta in fondo e non copre più il titolo della pagina.'],
    ],
  },
  {
    v: '2.62',
    nome: 'Il Word prima di convertirlo',
    data: '2026-12-28',
    punti: [
      [
        'nuovo',
        'In PDF in Word vedi accanto alla pagina come verrà il documento: caratteri, tabelle e immagini al loro posto; cambia subito con le tue scelte.',
        'word',
      ],
      [
        'meglio',
        'In Modifica sul telefono i comandi sono sempre in vista in cinque schede: ognuno a due tocchi al massimo, senza scorrere di lato, e la pagina è più larga.',
        'modifica',
      ],
      ['meglio', 'In Modifica sul telefono, mentre scrivi, i comandi stanno appena sopra la tastiera e il testo che scrivi resta in vista.', 'modifica'],
      ['meglio', 'Sul telefono, in PDF in Word e PDF in Excel, passi dalla pagina al risultato con due linguette, a tutto schermo.', ['word', 'excel']],
      ['meglio', 'L’anteprima di un documento Word appena creato mostra i fogli veri, pagina per pagina.', 'word'],
    ],
  },
  {
    v: '2.61',
    nome: 'Le pagine come sono',
    data: '2026-12-28',
    punti: [
      [
        'meglio',
        'Modificando un PDF le miniature mostrano le pagine come sono con le tue modifiche, e in alto vedi quante pagine avrà il documento.',
        'modifica',
      ],
      [
        'nuovo',
        'Mentre cancelli, o se togli un paragrafo con Canc, il testo passato alla pagina dopo torna su subito e continui a scrivere dov’eri.',
        'modifica',
      ],
      [
        'meglio',
        'Le pagine aggiunte per il testo che scorre hanno anche i loghi dell’intestazione e la carta della scansione, e tornano riaprendo le modifiche.',
        'modifica',
      ],
    ],
  },
  {
    v: '2.60',
    nome: 'Fatto una volta, fatto su tutti',
    data: '2026-12-28',
    punti: [
      [
        'nuovo',
        'Dai passaggi del documento premi «Rifai su altri PDF»: ne scegli fino a 20 e ognuno esce come se l’avessi fatto a mano, con le tue scelte.',
        ['numeri', 'filigrana', 'comprimi', 'pdfa', 'ocr', 'impagina', 'migliora'],
      ],
      [
        'nuovo',
        'Anche Oscura si ripete su altri PDF: prima di scaricare guardi le pagine, e con un tocco lasci un dato visibile o copri una zona in più.',
        'oscura',
      ],
      ['nuovo', 'Nei commenti un tocco segna «Risolto» e un filtro mostra solo quelli aperti. Lo stato resta nel PDF, come in Acrobat.', 'annota'],
      ['meglio', 'Si vedono anche gli stati messi da altri: accettato, rifiutato, annullato, completato.', 'annota'],
    ],
  },
  {
    v: '2.59',
    nome: 'I numeri tornano interi',
    data: '2026-12-28',
    punti: [
      [
        'nuovo',
        'Convertendo una scansione in Excel, «Rivedi» ti mostra i numeri letti con poca sicurezza accanto al pezzo di pagina: la correzione va nella cella giusta.',
        'excel',
      ],
      ['meglio', 'Nelle scansioni un importo o una data letti a pezzi, come «2 346 47», tornano interi da soli: «2.346,47».', ['ocr', 'word', 'excel']],
      ['corretto', 'In Modifica la scritta che accompagna la lettura di una scansione si legge meglio.', 'modifica'],
    ],
  },
  {
    v: '2.58.1',
    nome: 'Animazioni intere',
    data: '2026-12-28',
    punti: [
      ['corretto', 'Le animazioni degli strumenti nella pagina iniziale si vedono intere e centrate su ogni schermo: sul telefono erano tagliate ai lati.'],
    ],
  },
  {
    v: '2.58',
    nome: 'Come l’avevi lasciato',
    data: '2026-12-28',
    punti: [
      [
        'nuovo',
        'Gli strumenti che convertono ricordano le tue scelte, anche quando riapri file360. In fondo alle opzioni «Torna alle scelte iniziali» le rimette com’erano.',
        ['ocr', 'word', 'excel', 'immagini', 'immaginipdf', 'comprimi', 'pdfa', 'pdfppt', 'pdftesto', 'estrai', 'vettoriale'],
      ],
      [
        'meglio',
        'Sul telefono l’avanzamento della lettura anticipata sta nella riga delle scelte: con una scansione la fascia in basso resta bassa e vedi più pagina.',
        ['ocr', 'word', 'excel'],
      ],
    ],
  },
  {
    v: '2.57',
    nome: 'I compiti arrivano',
    data: '2026-12-28',
    punti: [
      [
        'corretto',
        'I compiti dati a un collega non si perdono più: se il suo computer è spento, lento o senza rete, file360 li rimanda finché non li ha salvati.',
        'compiti',
      ],
      ['corretto', 'Con file360 aperto in più finestre i Compiti restano uguali in tutte, e quelli eliminati non tornano.', 'compiti'],
      ['meglio', 'file360 parte più leggero: su un telefono lento il primo strumento si apre un po’ prima.'],
    ],
  },
  {
    v: '2.56',
    nome: 'Il testo torna su',
    data: '2026-12-28',
    punti: [
      [
        'nuovo',
        'In Modifica, se accorci un paragrafo, il testo passato alla pagina dopo torna su, come in Word; una pagina aggiunta che resta vuota sparisce subito.',
        'modifica',
      ],
      [
        'nuovo',
        'In Modifica il testo sotto si sposta mentre scrivi; a pagina piena le righe passano alla pagina dopo e continui a scrivere senza fermarti.',
        'modifica',
      ],
      [
        'meglio',
        'In Modifica le pagine aggiunte in fondo hanno la stessa intestazione e lo stesso piè di pagina, e «Pagina 2 di 3» diventa «di 4» in tutte le pagine.',
        'modifica',
      ],
    ],
  },
  {
    v: '2.55',
    nome: 'Provato su documenti veri',
    data: '2026-12-28',
    punti: [
      [
        'meglio',
        'Nei bilanci e nei fogli delle banche ogni importo ha la sua riga e la sua colonna, anche quando la tabella ha poche linee disegnate.',
        ['excel'],
      ],
      ['meglio', 'Nelle pagine a due colonne i paragrafi restano interi, senza frasi e parole spezzate a fine riga.', ['word']],
      [
        'meglio',
        'I PDF con il testo già dentro e un logo o una figura non passano più dalla lettura delle scansioni: più veloci e senza errori di lettura.',
        ['word', 'excel'],
      ],
      ['meglio', 'Le scansioni a due colonne si leggono una colonna alla volta, nell’ordine giusto.', ['ocr', 'word']],
    ],
  },
  {
    v: '2.54',
    nome: 'I numeri si ricontrollano',
    data: '2026-12-28',
    punti: [
      [
        'nuovo',
        'In OCR «Rivedi» mostra anche i numeri letti male o a metà: importi, date, partite IVA e IBAN, ognuno con il suo pezzo di pagina accanto.',
        'ocr',
      ],
      ['nuovo', 'In OCR, quando file360 ha un’idea di come va letto un numero dubbio, la propone: basta un tocco su «Forse» per usarla.', 'ocr'],
      ['corretto', 'Sui telefoni più stretti i pulsanti in fondo al risultato e le parole da rivedere si vedono per intero.', 'ocr'],
      ['meglio', 'Il testo letto e l’elenco delle versioni si usano anche con la tastiera e con il lettore di schermo.'],
    ],
  },
  {
    v: '2.53',
    nome: 'La pagina in primo piano',
    data: '2026-12-28',
    punti: [
      [
        'meglio',
        'Sul telefono, in Oscura, Migliora e Impagina la pagina è larga quasi quanto lo schermo e i comandi ci stanno tutti.',
        ['oscura', 'migliora', 'impagina'],
      ],
      ['meglio', 'In Oscura, sul telefono, la pagina resta ferma in alto mentre scorri l’elenco dei dati trovati; se ne tocchi uno, vedi dov’è.', 'oscura'],
      ['meglio', 'In Oscura, sul telefono, si scorre con il dito e si tocca una parola per coprirla: «Scorri» serve solo quando disegni un’area.', 'oscura'],
      ['meglio', 'In Migliora e Impagina, sul telefono, il risultato resta in vista mentre cambi le opzioni.', ['migliora', 'impagina']],
      ['corretto', 'In Oscura, «Annulla» si accende subito, già dopo la prima area.', 'oscura'],
    ],
  },
  {
    v: '2.52',
    nome: 'I passaggi si aggiornano da soli',
    data: '2026-12-28',
    punti: [
      ['nuovo', 'Se cambi o togli un passaggio precedente, «Impagina» si rifà da solo con le stesse scelte: nessuna domanda e niente da ripetere.', 'impagina'],
      [
        'nuovo',
        'Anche «Oscura» si rifà da solo: se il dato coperto si è spostato, l’area lo segue. Poi ti mostra le pagine cambiate, una alla volta, per ricontrollarle.',
        'oscura',
      ],
      [
        'nuovo',
        'Sul telefono un commento si apre in basso, accanto alla pagina: il punto commentato resta in vista mentre leggi, rispondi o scrivi, e le frecce passano agli altri.',
        'annota',
      ],
      [
        'corretto',
        'Sul telefono la conferma dopo aver cambiato un passaggio si legge per intero, e il pulsante che salva i commenti non esce più dallo schermo.',
      ],
    ],
  },
  {
    v: '2.51',
    nome: '«Indietro» al suo posto',
    data: '2026-12-28',
    punti: [
      [
        'meglio',
        'Sul telefono «Indietro» chiude prima quello che è aperto (opzioni, menu, ricerca, risultato, pagina ingrandita): il lavoro e le scelte restano dov’erano.',
      ],
      [
        'nuovo',
        'Sul telefono, sopra il pulsante per convertire, leggi le scelte attive, per esempio «Italiano · Accurata · tutte le pagine». Un tocco apre le opzioni.',
        ['ocr', 'word', 'excel', 'immagini', 'immaginipdf', 'comprimi', 'pdfa', 'pdfppt', 'pdftesto', 'estrai', 'fatture'],
      ],
    ],
  },
  {
    v: '2.50',
    nome: 'Il testo scorre da solo',
    data: '2026-12-27',
    punti: [
      [
        'nuovo',
        'In Modifica il testo che non sta più nella pagina passa da solo alla pagina dopo, come in Word, anche con Invio: si continua a scrivere lì. «Annulla» lo riporta indietro.',
        'modifica',
      ],
      [
        'nuovo',
        'In Modifica, quando anche l’ultima pagina è piena, se ne aggiunge una in fondo per il testo che continua; se poi resta vuota, non si salva.',
        'modifica',
      ],
      [
        'meglio',
        'In Modifica le righe di una scansione passate alla pagina dopo si cambiano come le altre, con le lettere vere; anche un paragrafo già modificato si divide fra due pagine.',
        'modifica',
      ],
      [
        'corretto',
        'In Modifica, nelle scansioni salvate non si vede più dove il testo è stato cancellato o spostato: niente ombre, fili ai bordi o lettere tagliate.',
        'modifica',
      ],
    ],
  },
  {
    v: '2.49.1',
    nome: 'Niente si perde in silenzio',
    data: '2026-12-27',
    punti: [
      [
        'corretto',
        'Se cambi un testo su una pagina che dopo hai oscurato, file360 ora ti chiede che cosa tenere: prima la pagina restava con il testo vecchio, senza dirlo.',
        ['oscura', 'modifica'],
      ],
      ['corretto', 'In Commenti, un clic su un commento già nel PDF lo apre nell’elenco, pronto da modificare o a cui rispondere.', 'annota'],
    ],
  },
  {
    v: '2.49',
    nome: 'Commenti completi, passaggi immediati',
    data: '2026-12-27',
    punti: [
      ['nuovo', 'I commenti che ci sono già nel PDF, anche scritti da altri con Acrobat, si possono modificare, togliere e ricevere una risposta.', 'annota'],
      ['nuovo', 'La risposta a un commento resta nel file: chi apre il PDF con Acrobat la legge sotto il commento.', 'annota'],
      [
        'meglio',
        'La matita su un passaggio riapre lo strumento con tutto ciò che avevi scritto, scelto o disegnato: non si ricomincia mai da capo.',
        ['modifica', 'moduli', 'annota', 'oscura', 'ocr', 'migliora', 'impagina', 'pdfa'],
      ],
      ['meglio', 'Passare da un passaggio all’altro è immediato, anche con centinaia di pagine: quelli vicini si preparano mentre guardi.'],
      [
        'corretto',
        'Cambiando un passaggio fatto con OCR o Oscura, quelli che venivano dopo adesso si rifanno anche quando lo strumento crea più file.',
        ['ocr', 'oscura'],
      ],
    ],
  },
  {
    v: '2.48',
    nome: 'Subito a schermo',
    data: '2026-12-27',
    punti: [
      ['meglio', 'Nei file pesanti le modifiche si vedono quasi subito: ruoti, numeri o togli una pagina e il risultato è già lì.'],
      ['meglio', 'Le pagine scansionate e le foto compaiono prima, in tutti gli strumenti.'],
      [
        'meglio',
        'Sul telefono, in Numeri di pagina la pagina è larga quanto lo schermo e resta ferma in alto mentre scorri le opzioni: si sposta da sola sul punto che stai cambiando.',
        'numeri',
      ],
      ['meglio', 'Sul telefono anche Filigrana ha l’anteprima grande e sempre in vista.', 'filigrana'],
    ],
  },
  {
    v: '2.47',
    nome: 'Opzioni a portata di dito',
    data: '2026-12-27',
    punti: [
      ['nuovo', 'Sul telefono «Opzioni», accanto al pulsante principale, porta su le scelte dello strumento: non scorri più tutte le pagine.'],
      ['meglio', 'In Migliora i nomi «Originale» e «Migliorata» stanno sopra la pagina e non ne coprono più il testo.', 'migliora'],
      ['meglio', 'In Estrai dati i pulsanti per copiare sono più grandi, comodi da toccare.', 'estrai'],
      ['corretto', 'Dividendo un PDF sul telefono, il pulsante «Applica le modifiche» finiva fuori dallo schermo.', 'dividi'],
      ['corretto', 'In Confronta, sui telefoni piccoli, i nomi dei file e lo stato della lettura si leggono.', 'confronta'],
    ],
  },
  {
    v: '2.46',
    nome: 'Due letture sono meglio di una',
    data: '2026-12-27',
    punti: [
      [
        'meglio',
        'Fax e scansioni sgranate si leggono meglio, soprattutto importi, date e codici: le parole incerte vengono rilette una seconda volta.',
        ['ocr', 'word', 'excel', 'modifica'],
      ],
      ['meglio', 'La seconda lettura avviene sul tuo dispositivo: la prima volta si scaricano circa 9 MB, poi funziona anche senza rete.', 'ocr'],
    ],
  },
  {
    v: '2.45',
    nome: 'Il testo continua nella pagina dopo',
    data: '2026-12-26',
    punti: [
      [
        'corretto',
        'In Modifica «Porta il resto nella pagina dopo» sposta le righe in fondo alla pagina, come in Word: il testo resta nell’ordine giusto, sotto l’intestazione.',
        'modifica',
      ],
      ['nuovo', 'In Modifica, se anche la pagina dopo si riempie, il testo continua da solo nelle pagine seguenti, con un clic solo.', 'modifica'],
      ['nuovo', 'In Modifica un titolo che resterebbe solo in fondo alla pagina passa alla pagina dopo insieme al suo paragrafo.', 'modifica'],
      ['nuovo', 'In Modifica anche le righe di una scansione passano alla pagina dopo, con le loro lettere vere.', 'modifica'],
      ['corretto', 'In Modifica le righe di una scansione spostate molto più in basso non si sovrappongono più a quelle di prima.', 'modifica'],
    ],
  },
  {
    v: '2.44',
    nome: 'Più ordine, meno peso',
    data: '2026-12-27',
    punti: [
      ['meglio', 'Nella home trovi per primi i tuoi strumenti: i preferiti e quelli che usi, sempre nello stesso posto.'],
      ['meglio', 'Tornare alla home è più rapido e sul telefono consuma meno: si prepara solo quello che si vede.'],
      ['meglio', 'Sui portatili, in PDF in Excel la pagina e il foglio si guardano uno alla volta, grandi, con due linguette.', 'excel'],
      ['meglio', 'In Confronta puoi nascondere il pannello di destra e vedere le due versioni più grandi.', 'confronta'],
      ['meglio', 'Sul telefono il nome dello strumento si legge sempre per intero, anche sugli schermi più piccoli.'],
      ['corretto', 'In Confronta, sugli schermi piccoli, i nomi dei file e i pulsanti finivano tagliati a destra.', 'confronta'],
      ['corretto', 'Aprendo la ricerca appena entrato e scrivendo subito, le prime lettere si perdevano: ora restano.'],
    ],
  },
  {
    v: '2.43',
    nome: 'Tutto già aperto',
    data: '2026-12-27',
    punti: [
      ['meglio', 'Passi da uno strumento all’altro senza aspettare: il documento si apre una volta sola, anche se è pesante.'],
      ['meglio', 'Quando scrivi cosa fare e la frase è chiara, vedi solo il comando: spariscono gli strumenti che c’entrano poco.'],
      ['nuovo', 'Il comando dice quali pagine toccherà, passo per passo, prima di farlo: «pagine 2 e 3 di 3, ne resta 1».'],
      ['nuovo', 'Se preferisci decidere i dettagli, sotto al comando c’è il pulsante che apre lo strumento giusto.'],
      ['corretto', 'Se il secondo passaggio di un comando non si può fare, te lo dice subito e non a metà del lavoro.'],
    ],
  },
  {
    v: '2.42',
    nome: 'Prima e dopo, fianco a fianco',
    data: '2026-12-26',
    punti: [
      ['nuovo', 'Sul computer la pagina di prima e quella di dopo stanno una accanto all’altra: scorrono e si ingrandiscono insieme.'],
      ['nuovo', 'Ogni passaggio ha la matita: anche pagine ruotate, tolte o aggiunte, commenti e impaginazione si riaprono com’erano e quelli dopo restano.'],
      ['nuovo', 'I commenti diventano un passaggio del documento aperto: continui a lavorarci, li annulli o li cambi quando vuoi.', 'annota'],
      ['meglio', 'Le conferme non coprono più il documento: compaiono nella riga dei passaggi, con «Scarica» e «Stampa».'],
      ['meglio', 'Passare da un passaggio all’altro è più veloce e la pagina non sparisce mentre cambia.'],
      ['corretto', 'Se un passaggio ha tolto delle pagine, ora le puoi rivedere.'],
    ],
  },
  {
    v: '2.41',
    nome: 'Vedi che cosa è cambiato',
    data: '2026-12-26',
    punti: [
      ['nuovo', 'Scegli un passaggio e vedi quali pagine ha cambiato: sono segnate, con i punti diversi cerchiati.'],
      ['nuovo', 'Con «Prima» e «Dopo» confronti la pagina com’era e com’è, senza aprire altre finestre.'],
      ['nuovo', 'Sul telefono e sul tablet i passaggi stanno in una riga sopra il documento: li scorri col dito, li togli o li cambi.'],
      ['meglio', 'Sul telefono «Annulla» e «Ripeti» sono sempre a un tocco, anche sugli schermi più piccoli.'],
      ['meglio', 'Nei documenti lunghi togliere un passaggio è circa tre volte più veloce.'],
    ],
  },
  {
    v: '2.40',
    nome: 'Il testo trova sempre posto',
    data: '2026-12-26',
    punti: [
      [
        'nuovo',
        'In Modifica, se sotto non c’è posto nemmeno stringendo, «Porta il resto nella pagina dopo» sposta le ultime righe in cima alla pagina seguente.',
        'modifica',
      ],
      ['meglio', 'In Modifica i paragrafi che scendono o risalgono si illuminano per un attimo: vedi subito cosa si è spostato.', 'modifica'],
      ['corretto', 'In Modifica i titoli in grassetto di alcuni PDF si vedevano normali e con le parole attaccate mentre li modificavi.', 'modifica'],
    ],
  },
  {
    v: '2.39',
    nome: 'Subito pronto',
    data: '2026-12-26',
    punti: [
      ['meglio', 'Comprimi si apre subito anche sui file grandi, e i pesi dei livelli arrivano ancora prima.', 'comprimi'],
      ['meglio', 'I PDF con molte foto si comprimono più in fretta: le immagini si alleggeriscono insieme, non una alla volta.', 'comprimi'],
      ['meglio', 'Sul telefono, quando scrivi cosa fare, trovi «Esegui» e «Chiudi» al posto dei tasti del computer.'],
      ['meglio', 'Sul telefono «Applica» compare nella barra solo quando c’è qualcosa da applicare: il nome dello strumento si legge meglio.'],
    ],
  },
  {
    v: '2.38',
    nome: 'Più spazio al documento',
    data: '2026-12-26',
    punti: [
      ['nuovo', 'Sul computer il pannello di destra si chiude con un clic e la pagina si vede molto più grande; «Applica» passa nella barra in alto.'],
      ['nuovo', 'Quando un lavoro produce più file, «Stampa tutto» li manda alla stampante con un clic solo.', ['ordina', 'dividi']],
      ['meglio', 'Sui portatili le barre dei pulsanti si stringono da sole: nessun pulsante resta tagliato fuori dallo schermo.'],
      ['meglio', '«Adatta», accanto allo zoom, passa dalla pagina intera a tutta la larghezza e viceversa.'],
      ['corretto', 'Sul telefono, quando un lavoro produce più file, i loro nomi si leggono per intero.'],
    ],
  },
  {
    v: '2.37',
    nome: 'Torna sui tuoi passi',
    data: '2026-12-23',
    punti: [
      ['nuovo', 'Sotto il documento ci sono i passaggi che hai fatto: con un clic torni a uno qualunque, con Annulla e Ripeti vai avanti e indietro.'],
      ['nuovo', 'Togli un passaggio in mezzo con la ✕: quelli dopo restano. Se due hanno cambiato lo stesso punto, scegli tu quale tenere.'],
      ['nuovo', 'Cambia un passaggio già fatto con la matita: i numeri di pagina, la filigrana, il testo. Quelli dopo si rifanno da soli.'],
      ['nuovo', 'In Pagine puoi affiancare un altro documento e trascinare le pagine dall’uno all’altro: «Applica» li salva tutti e due.', 'ordina'],
      ['nuovo', 'I progetti ricordano anche i passaggi: riaprendo il documento puoi ancora toglierli o cambiarli.'],
      ['meglio', 'Sul telefono «Annulla» è nella barra in alto e la barra delle pagine selezionate sta su una riga anche sugli schermi piccoli.'],
      ['meglio', 'Le pagine e le parti che togli spariscono davvero dal file: non restano più nascoste dentro.'],
    ],
  },
  {
    v: '2.36',
    nome: 'Più svelto, anche dal telefono',
    data: '2026-12-23',
    punti: [
      ['meglio', 'In Comprimi i pesi dei livelli arrivano molto prima sui file pieni di foto e scansioni.', 'comprimi'],
      ['meglio', 'Sul telefono Comprimi mostra subito i livelli con il loro peso; il confronto della pagina è sotto.', 'comprimi'],
      ['nuovo', 'Sul telefono, con un documento aperto, tocca «Scrivi» in alto e di’ cosa fare: «comprimi per PEC», «ruota la 2 a destra».'],
      ['nuovo', 'Scrivi «togli la filigrana» e sparisce da tutte le pagine, anche dopo altri passaggi: vale per quelle di file360 e di Acrobat.', 'filigrana'],
      ['nuovo', 'Scrivi «firma l’ultima pagina», «metti la password» o «unisci con un altro file»: si apre già al punto giusto.'],
    ],
  },
  {
    v: '2.35',
    nome: 'Il testo che torna al suo posto',
    data: '2026-12-23',
    punti: [
      [
        'meglio',
        'In Modifica, quando accorci un paragrafo, quelli sotto che erano scesi risalgono, come in Word, ma mai più in alto di dov’erano.',
        'modifica',
      ],
      ['nuovo', 'Se sotto manca poco posto, l’avviso di Modifica ha «Stringi per farlo stare»: le righe del paragrafo si avvicinano quanto basta.', 'modifica'],
    ],
  },
  {
    v: '2.34.3',
    nome: 'Stampa ovunque',
    data: '2026-12-23',
    punti: [
      ['nuovo', 'Accanto a «Scarica» c’è sempre «Stampa»: nella barra del documento, nelle versioni, nell’anteprima e negli avvisi. Funziona anche Ctrl+P.'],
      ['nuovo', 'In Pagine stampi solo le pagine che hai scelto, dal menu «Altro» o col tasto destro su una pagina.', 'ordina'],
      ['nuovo', 'Con Ctrl+K puoi scrivere «stampa», anche insieme ad altri comandi: «numera e stampa».'],
      ['nuovo', 'Puoi stampare le fatture elettroniche dalla loro anteprima, senza prima scaricarle.', 'fatture'],
      ['corretto', 'Sul telefono il menu «Altro» di Pagine finiva dietro il pulsante in basso: ora si apre verso l’alto.', 'ordina'],
    ],
  },
  {
    v: '2.34.2',
    nome: 'Le azioni anche col mouse',
    data: '2026-12-23',
    punti: [
      [
        'meglio',
        'Sul computer, passando sopra una pagina compare il tasto «⋯» con le sue azioni: ruota, duplica, estrai, firma o modifica quella pagina.',
        'ordina',
      ],
    ],
  },
  {
    v: '2.34.1',
    nome: 'Più comandi in una frase',
    data: '2026-12-23',
    punti: [
      ['meglio', 'Con Ctrl+K puoi unire più comandi con «e»: «ruota tutto e comprimi per PEC», «numera e scarica».'],
      ['corretto', 'In Comprimi il confronto mostra sempre anche la pagina di partenza, pure quando il file non si può alleggerire.', 'comprimi'],
      ['corretto', 'Nella ricerca le stelle dei preferiti sono accanto a ogni strumento: sul telefono finivano una sull’altra in alto.'],
    ],
  },
  {
    v: '2.34',
    nome: 'Vedi prima, fai subito',
    data: '2026-12-23',
    punti: [
      ['nuovo', 'In Comprimi vedi quanto peserà il file con ogni livello prima di comprimere, e come verrà davvero la pagina.', 'comprimi'],
      ['nuovo', 'Scegli «PEC», «Email» o «Portale» e Comprimi trova da solo il livello migliore che sta sotto il peso ammesso.', 'comprimi'],
      ['meglio', 'La filigrana si vede sulla pagina e sulle miniature mentre scrivi il testo o cambi colore e disposizione.', 'filigrana'],
      ['meglio', 'I numeri di pagina si vedono anche sulle miniature, già al loro posto, mentre li sistemi.', 'numeri'],
      ['nuovo', 'Con un documento aperto premi Ctrl+K e scrivi cosa fare: «ruota 3-5 a destra», «comprimi per PEC», «filigrana BOZZA». Invio e lo fa.'],
      ['nuovo', 'Con Ctrl+K puoi scrivere «oscura codici fiscali» o un nome: li trova lui, tu controlli e confermi.', 'oscura'],
      ['nuovo', 'I lavori lunghi (OCR, compressione, Word) vanno avanti mentre usi altri strumenti: un pallino nel menu ti dice quando sono pronti.'],
    ],
  },
  {
    v: '2.33',
    nome: 'Il testo che fa spazio',
    data: '2026-12-22',
    punti: [
      ['meglio', 'In Modifica, quando un paragrafo si allunga o lo dividi con Invio, i paragrafi sotto scendono per fargli posto, come in Word.', 'modifica'],
      ['meglio', 'Se sotto non c’è posto (fondo della pagina o una tabella), in Modifica non si sposta nulla e un avviso te lo dice.', 'modifica'],
      [
        'nuovo',
        'Nelle scansioni Invio divide il paragrafo in due: tutti e due restano scritti con le lettere della pagina, anche nel PDF salvato.',
        'modifica',
      ],
    ],
  },
  {
    v: '2.32',
    nome: 'Le azioni a portata di dito',
    data: '2026-12-22',
    punti: [
      [
        'meglio',
        'Sul telefono il tasto «⋯» sotto ogni pagina (e nella barra in basso) apre le sue azioni in un pannello che sale dal basso, con voci grandi.',
        'ordina',
      ],
      [
        'meglio',
        'Tasto destro (o «⋯» sul telefono) anche sulle pagine di OCR ed Estrai i dati: ruota, duplica, elimina, firma o modifica quella pagina.',
        ['ocr', 'estrai'],
      ],
      ['meglio', 'Incollando un file nel documento, file360 ricorda dove l’hai messo l’ultima volta e non lo chiede di nuovo.'],
    ],
  },
  {
    v: '2.31',
    nome: 'Contratti comodi al telefono',
    data: '2026-12-22',
    punti: [
      [
        'meglio',
        'Al telefono, in Dati del contratto, un dato si apre in un riquadro dal basso con la frase e la pagina già sulla frase; chiuso, sei di nuovo al tuo posto.',
        'daticontratto',
      ],
      ['meglio', 'Al telefono i numeri chiave del contratto stanno in due colonne: li vedi quasi tutti senza scorrere.', 'daticontratto'],
      ['corretto', 'Codici fiscali e partite IVA non vanno più a capo a metà nelle schede delle parti.', 'daticontratto'],
      [
        'corretto',
        'Nei termini di pagamento «entro 15 giorni dalla presentazione di ciascuno» dice anche di cosa: ogni stato di avanzamento lavori.',
        'daticontratto',
      ],
    ],
  },
  {
    v: '2.30',
    nome: 'Le pagine più ordinate',
    data: '2026-12-18',
    punti: [
      [
        'meglio',
        'La barra delle pagine selezionate sta su una riga: in vista ruota, copia ed elimina; estrai, duplica, dividi e inverti sono in «Altro».',
        'ordina',
      ],
      [
        'meglio',
        'Con il file aperto il titolo dice dove sei: «Pagine», «Pagine · Unisci», «Pagine · Ruota» o «Pagine · Dividi».',
        ['unisci', 'ruota', 'dividi'],
      ],
      ['meglio', 'Sul telefono i pulsanti in fondo a «Pagine» stanno affiancati: resta più spazio per vedere le pagine.', 'ordina'],
      [
        'meglio',
        'Le pagine scelte in «Pagine» valgono anche qui: Modifica e Oscura si aprono sulla prima, PDF in immagini parte solo da quelle.',
        ['modifica', 'oscura', 'immaginipdf'],
      ],
    ],
  },
  {
    v: '2.29',
    nome: 'Paragrafi come in Word',
    data: '2026-12-18',
    punti: [
      [
        'meglio',
        'In Modifica PDF Invio divide il paragrafo in due, con lo spazio tra i paragrafi del documento; Maiusc+Invio va a capo nello stesso.',
        'modifica',
      ],
      ['meglio', 'Backspace e Canc uniscono i paragrafi anche nelle scansioni: il testo unito resta scritto con le lettere della pagina.', 'modifica'],
      ['meglio', 'Sul telefono la pagina da modificare non ha più un contorno intorno a ogni paragrafo.', 'modifica'],
      ['meglio', 'Sul telefono, dopo aver spostato le maniglie della selezione, la barra con taglia, copia e stili torna da sola.', 'modifica'],
    ],
  },
  {
    v: '2.28',
    nome: 'Contratti più completi',
    data: '2026-12-18',
    punti: [
      ['meglio', 'Dati del contratto legge anche le tabelle: ogni riga con il suo nome e importo, e il totale come prezzo.', 'daticontratto'],
      [
        'meglio',
        'Più dati: provvigioni, caparra, tempi dei lavori, durata della riservatezza, recesso del consumatore e parti scritte nelle definizioni.',
        'daticontratto',
      ],
      ['nuovo', 'Tocchi un dato e vedi la pagina del PDF da cui viene, con la frase evidenziata; un altro tocco la ingrandisce.', 'daticontratto'],
    ],
  },
  {
    v: '2.27',
    nome: 'Le azioni nelle pagine',
    data: '2026-12-18',
    punti: [
      [
        'nuovo',
        'Tasto destro su una pagina (al telefono tienila premuta) in ogni strumento: la ruoti, duplichi, elimini, estrai o copi come immagine.',
        ['ordina', 'modifica'],
      ],
      [
        'nuovo',
        'Dal tasto destro su una pagina, «Firma qui», «Oscura dati qui» e «Rendi ricercabile» aprono lo strumento già su quella pagina.',
        ['oscura', 'ocr'],
      ],
      [
        'nuovo',
        'Trascina un file su una pagina del documento aperto: entra subito dopo. Vale anche per Word, Excel, fatture elettroniche e file .p7m.',
        'unisci',
      ],
      ['meglio', 'In Modifica un’immagine trascinata dal computer va proprio dove la lasci, non più al centro della pagina.', 'modifica'],
      ['meglio', 'In «Pagine» le schede sono più pulite: sotto ogni pagina solo i tasti per girarla, il resto col tasto destro o selezionandola.', 'ordina'],
    ],
  },
  {
    v: '2.26',
    nome: 'Ancora più Word',
    data: '2026-12-18',
    punti: [
      ['meglio', 'In Modifica PDF Invio va a capo con un nuovo paragrafo, come in Word; per confermare premi Esc o clicca fuori dal testo.', 'modifica'],
      ['nuovo', 'Backspace all’inizio di un paragrafo lo unisce a quello sopra, Canc alla fine porta su quello sotto.', 'modifica'],
      ['meglio', 'Mentre scrivi il paragrafo ha solo un filo leggero intorno: la pagina resta pulita come un foglio.', 'modifica'],
      [
        'nuovo',
        'Sul telefono tieni il dito su una parola: si seleziona, compaiono le maniglie per allargare la scelta e una barra con taglia, copia, incolla e stili.',
        'modifica',
      ],
      ['corretto', 'Sul telefono le righe del paragrafo che stai scrivendo non si allargano più.', 'modifica'],
    ],
  },
  {
    v: '2.25',
    nome: 'Finestre a portata di tasto',
    data: '2026-12-18',
    punti: [
      ['nuovo', 'Con Ctrl+Alt+→ (o ←) passi alla finestra successiva di file360 aperta da file360 stessa, senza toccare il mouse.'],
      ['nuovo', 'Con più file aperti insieme nel visore, ognuno ha accanto al nome il pulsante per spostarlo in una finestra sua.'],
    ],
  },
  {
    v: '2.24',
    nome: 'Le pagine in un posto solo',
    data: '2026-12-17',
    punti: [
      [
        'nuovo',
        'Organizza, Ruota, Unisci, Dividi ed Estrai sono una sola vista, «Pagine»: riordini, giri, aggiungi file, dividi ed estrai senza cambiare schermata.',
        ['ordina', 'ruota', 'unisci', 'dividi'],
      ],
      ['nuovo', 'Per dividere un PDF clicca le forbici fra due pagine: da lì comincia un file nuovo, e ogni file ha il suo colore.', ['dividi', 'ordina']],
      ['meglio', 'Unisci mostra tutte le pagine dei file, con un colore per file: le riordini una per una, o sposti un file intero in su o in giù.', 'unisci'],
      [
        'nuovo',
        'Le pagine selezionate in «Pagine» restano scelte in OCR, Excel, Numeri di pagina e Filigrana: lavorano solo su quelle.',
        ['ocr', 'excel', 'numeri', 'filigrana'],
      ],
      ['meglio', 'In «Pagine», «Controlla il verso» trova le pagine capovolte o di lato, anche quelle dei file aggiunti, e le raddrizza con un clic.', 'ruota'],
    ],
  },
  {
    v: '2.23',
    nome: 'Tutto a portata di mano',
    data: '2026-12-17',
    punti: [
      [
        'nuovo',
        'In Organizza trascina altri PDF o foto sulle pagine: entrano nel punto in cui li lasci. Puoi anche incollarli con Ctrl+V o sceglierli con «Aggiungi».',
        'ordina',
      ],
      ['nuovo', 'In Organizza ogni pagina ha i tasti per girarla, e «Ruota» gira tutte le pagine o solo quelle selezionate (anche col tasto R).', 'ordina'],
      ['nuovo', 'In Organizza copi, tagli e incolli le pagine con Ctrl+C, Ctrl+X e Ctrl+V, anche da un documento all’altro.', 'ordina'],
      [
        'meglio',
        'Trascinando una pagina verso il bordo alto o basso, l’elenco scorre da solo: la porti dove vuoi anche in un documento lungo.',
        ['ordina', 'unisci'],
      ],
      ['nuovo', 'In Modifica incolli un’immagine o un logo con Ctrl+V, e copi o duplichi le caselle e le immagini con Ctrl+C, Ctrl+V e Ctrl+D.', 'modifica'],
      ['nuovo', 'Incolla un file o una foto con Ctrl+V nella home o nella pagina di uno strumento: si apre come se lo avessi trascinato.'],
      ['corretto', '«Apri un file» dal menu principale carica di nuovo il file: prima non succedeva nulla.'],
    ],
  },
  {
    v: '2.22',
    nome: 'Dati del contratto',
    data: '2026-12-17',
    strumenti: ['daticontratto'],
    punti: [['nuovo', 'Nuovo: Dati del contratto. Parti, date, importi, scadenze e foro, anche in Excel e nel calendario.', 'daticontratto']],
  },
  {
    v: '2.21',
    nome: 'Scrivi come in Word',
    data: '2026-12-17',
    punti: [
      ['meglio', 'In Modifica PDF clicchi su una parola e il cursore va proprio tra le lettere che hai cliccato: scrivi subito, come in Word.', 'modifica'],
      ['meglio', 'Trascinando sul testo selezioni le parole invece di spostare il paragrafo; per spostarlo c’è la maniglia viola.', 'modifica'],
      [
        'nuovo',
        'Tasto destro su una parola: la prende intera, un secondo tasto destro prende tutto il paragrafo, con un menu per tagliare, copiare, incollare e il grassetto.',
        'modifica',
      ],
      ['nuovo', 'Con le frecce passi da un paragrafo all’altro del PDF senza cliccare di nuovo.', 'modifica'],
    ],
  },
  {
    v: '2.20',
    nome: 'Una finestra per file',
    data: '2026-12-17',
    punti: [
      [
        'nuovo',
        'Con l’app installata ogni documento che apri dal computer ha la sua finestra, anche se ne scegli più di uno insieme: i lavori restano distinti.',
      ],
      ['nuovo', 'Con più finestre aperte, in alto compare «Finestre»: vedi quale file c’è in ognuna e passi all’altra con un clic.'],
      [
        'meglio',
        'Il titolo di ogni finestra dice il nome del file, anche dentro uno strumento: lo ritrovi subito con Alt+Tab o nella barra delle applicazioni.',
      ],
      ['nuovo', 'Con un documento già aperto, un file nuovo dalla home può aprirsi in una finestra sua invece di sostituire quello su cui lavori.'],
    ],
  },
  {
    v: '2.19',
    nome: 'Strumenti a portata',
    data: '2026-12-17',
    punti: [
      [
        'meglio',
        'Scegli uno strumento dalla home e carica il file: a lato compare il menu con tutti gli strumenti adatti a quel file e passi dall’uno all’altro senza ricaricarlo.',
      ],
      [
        'nuovo',
        'Il menu degli strumenti c’è anche per immagini, fatture elettroniche, archivi ZIP e documenti Office, o più file insieme: lo strumento scelto riceve gli stessi file.',
      ],
      ['meglio', 'Il primo risultato di uno strumento si vede nella finestra di sempre; dopo, ogni passaggio diventa una nuova versione senza fermarti.'],
    ],
  },
  {
    v: '2.18.1',
    nome: 'Strumenti in fila',
    data: '2026-12-17',
    punti: [
      [
        'corretto',
        'In Modifica, nello spazio di lavoro, il doppio clic su una cella di tabella resta in scrittura: prima si chiudeva da solo dopo un istante.',
        'modifica',
      ],
      [
        'corretto',
        'Ogni strumento lavora su tutto il documento nuovo: il testo scritto con Compila ora si corregge in Modifica e lo vedono anche Oscura, Word, Excel e Conta parole.',
        ['modifica', 'moduli'],
      ],
      ['meglio', 'Passando da uno strumento all’altro la pagina non sembra più ricaricarsi: resta a schermo finché il nuovo strumento è pronto, poi sfuma.'],
      ['meglio', 'Nella home «Passa i file» porta solo alla chat dello studio: la scheda a parte per il telefono non c’è più.', 'passa'],
    ],
  },
  {
    v: '2.18',
    nome: 'Spazio di lavoro',
    data: '2026-12-17',
    punti: [
      [
        'nuovo',
        'Carichi un PDF al centro della home e si apre subito in visualizzazione, con a lato tutti gli strumenti che lavorano su quel file (sul telefono nel menu «Strumenti»).',
      ],
      [
        'nuovo',
        'Scegli uno strumento dal menu e cambia solo la parte centrale: passando a un altro, le modifiche fatte diventano una nuova versione e si continua da lì, senza fermarsi.',
      ],
      ['meglio', 'Dopo «Applica» niente finestra che blocca il lavoro: un avviso con Anteprima, Scarica e Annulla, e si prosegue dal menu laterale.'],
      ['meglio', 'La home si apre più leggera: ogni strumento porta con sé il suo aspetto solo quando lo usi.'],
    ],
  },
  {
    v: '2.17',
    nome: 'Invia file più semplice',
    data: '2026-12-17',
    punti: [
      [
        'meglio',
        'Invia file è solo la chat dello studio: il collegamento a parte tra telefono e computer non c’è più. Il telefono entra nello studio inquadrando il QR dello studio.',
        'passa',
      ],
      ['meglio', 'Dal telefono, in Invia file, «Inquadra il QR dello studio» legge il codice con la fotocamera: poi tocchi «Entra».', 'passa'],
      ['meglio', 'Scansione e firma si fanno sul dispositivo che stai usando: dal telefono fotografi il documento o firmi col dito direttamente lì.'],
    ],
  },
  {
    v: '2.16.1',
    nome: 'Moduli con pochi campi',
    data: '2026-12-16',
    punti: [
      [
        'meglio',
        'Compila trova le caselle disegnate anche nei modelli che hanno solo uno o due campi veri (come «Pagina n.»): le altre si compilano come quelle.',
        'moduli',
      ],
    ],
  },
  {
    v: '2.16',
    nome: 'Le vostre segnalazioni',
    data: '2026-12-15',
    punti: [
      [
        'corretto',
        'L’avviso di un messaggio nuovo della chat dello studio, in alto a destra, si legge di nuovo per intero, con «Rispondi» e «Apri la chat».',
        'passa',
      ],
      ['nuovo', 'Alla fine di ogni strumento c’è «Stampa»: il PDF o l’immagine appena preparati vanno alla stampante senza scaricarli. Funziona anche Ctrl+P.'],
      [
        'nuovo',
        'In Modifica PDF › Inserisci › «Da un altro file» prendi una parte di un PDF, di un’immagine, di un Word o di un Excel, come immagine o come testo. Le immagini si ritagliano.',
        'modifica',
      ],
      [
        'meglio',
        'Invia file si apre sulla chat dello studio: telefono e computer entrano con il codice o, dal telefono, inquadrando il QR dello studio. Il collegamento diretto resta a un clic.',
        'passa',
      ],
      [
        'corretto',
        'I file mandati dal telefono in 4G, o da fuori ufficio, arrivano: se il collegamento diretto non si apre passano, cifrati, dalla cassetta dello studio.',
        'passa',
      ],
      [
        'nuovo',
        'Più studi sullo stesso computer o telefono (lo studio, il coworking, un’altra sede): ognuno con il suo nome, e si passa dall’uno all’altro dal nome in cima alla chat.',
        'passa',
      ],
      [
        'meglio',
        'Compila riconosce le celle dei modelli dell’Agenzia delle Entrate: codice fiscale, partita IVA, date e CAP a caselle; nelle informative niente più campi inesistenti.',
        'moduli',
      ],
    ],
  },
  {
    v: '2.15',
    nome: 'Più veloce e i tuoi file in primo piano',
    data: '2026-12-09',
    punti: [
      ['meglio', 'file360 si apre molto più in fretta, soprattutto sul telefono: la pagina è pronta in circa metà del tempo di prima.'],
      ['meglio', 'Aprendo un file con file360 (doppio clic o «Apri con») vedi subito il file, senza l’animazione iniziale.'],
      ['nuovo', 'Se dal file aperto passi a uno strumento, in alto trovi «Torna alla visualizzazione» (su telefono «Torna») per tornare al file con un clic.'],
      [
        'nuovo',
        'Su Windows i file che apri con file360 hanno un’icona con il formato scritto in viola (PDF, DOC, XLS, ZIP...). Avvia di nuovo lo script del tasto destro e scegli 1.',
      ],
      [
        'corretto',
        'Tasto destro sugli ZIP: se sul computer c’erano più installazioni di file360, lo script ora sceglie quella giusta e ti dice come togliere le vecchie.',
      ],
    ],
  },
  {
    v: '2.14.1',
    nome: 'Tasto destro sugli ZIP',
    data: '2026-12-09',
    punti: [
      [
        'corretto',
        'Clic destro su uno ZIP › file360 › «Estrai qui» (e le altre voci) apriva solo la pagina iniziale: ora estrae. Avvia di nuovo lo script e scegli 1 per aggiornarlo.',
      ],
    ],
  },
  {
    v: '2.14',
    nome: 'Ritaglia, stampa e ZIP intelligenti',
    data: '2026-12-09',
    prova: ['modifica'],
    punti: [
      [
        'nuovo',
        'Modifica PDF › Ritaglia: scegli la parte del foglio da tenere, il resto viene eliminato davvero dal file. Anche uguale su tutte le pagine.',
        'modifica',
      ],
      ['nuovo', 'Nel visore c’è «Stampa» (anche Ctrl+P); fatture, XML, XBRL, Word ed Excel si salvano come PDF con «Salva come PDF».'],
      [
        'nuovo',
        'Aprendo uno ZIP, file360 propone cosa farci: aprire le fatture, leggere il bilancio, unire i PDF, mettere le foto in un PDF, verificare le firme.',
      ],
      ['nuovo', '«Vedi tutti»: le anteprime di tutti i file dello ZIP in una griglia da scorrere; con un clic apri quello che ti serve.'],
      [
        'nuovo',
        'Su Windows, clic destro su uno ZIP › file360: estrai qui, in una cartella o con le tue scelte, oppure guarda cosa contiene. Dal menu laterale.',
      ],
      ['meglio', 'Nomi più chiari: «Collega il telefono al computer» e «Chat dello studio» (messaggi, file, schermo e compiti con i colleghi).', 'passa'],
      ['meglio', 'La chat dello studio mostra le spunte: consegnato al computer del collega e letto.', 'passa'],
      ['meglio', 'Fasce in alto più sottili in ogni strumento: più spazio per il file e meno scorrimento.'],
      ['meglio', 'Il pulsante «Installa» è in vista finché file360 non è installata; nel menu laterale vedi da quando è installata.'],
    ],
  },
  {
    v: '2.13',
    nome: 'Apri con file360',
    data: '2026-12-09',
    punti: [
      ['nuovo', 'Con file360 installato sul computer, «Apri con file360» apre PDF, foto, fatture, bilanci XBRL, XML, Word, Excel, ZIP e ogni altro file.'],
      ['nuovo', 'Il file si apre a tutta pagina: PDF e foto come sono, fatture elettroniche, bilanci XBRL, XML, Word ed Excel già trasformati in PDF.'],
      ['nuovo', '«Lavora sul file», in alto, apre a lato tutto ciò che puoi farci; se non lo tocchi resta solo il file. Con «indietro» torni al file.'],
      ['nuovo', 'Nel visore: testo selezionabile e cercabile, zoom (anche Ctrl + e Ctrl −), password chiesta nella pagina, più file aperti insieme.'],
      ['corretto', '«Cosa ho notato» elenca per nome tutti i dati personali trovati (società, date, importi…), senza voci incomplete.'],
    ],
  },
  {
    v: '2.12.1',
    nome: 'Nomi accentati negli ZIP',
    data: '2026-12-04',
    punti: [
      ['corretto', 'Gli ZIP creati da file360 mostrano i nomi con accenti giusti anche su Linux: «perché.pdf» resta «perché.pdf» quando lo apri.', 'dividizip'],
      ['corretto', 'Lo ZIP dei PDF delle fatture conserva gli accenti nei nomi (per esempio «Forlì») anche aperto su Linux.', 'fatture'],
    ],
  },
  {
    v: '2.12',
    nome: 'Scopri file360',
    data: '2026-12-04',
    punti: [
      ['nuovo', 'Il bollino «Nuovo» segna gli strumenti arrivati dalla tua ultima visita; «Aggiornato» quelli che usi e che nel frattempo sono cambiati.'],
      ['nuovo', 'Quando apri uno strumento aggiornato, una riga sotto il titolo ti dice cosa è cambiato e cosa puoi fare ora.'],
      [
        'nuovo',
        '«Lo sapevi?», a intervalli regolari in home, Progetti, Attività e nelle altre sezioni: uno strumento che non hai mai usato o non fino in fondo, da provare con un tocco.',
      ],
      ['meglio', 'Le novità mostrano tutti gli aggiornamenti dalla tua ultima visita, non solo l’ultimo, con il pulsante per aprire ciò che è nuovo.'],
      ['meglio', 'Note di rilascio riscritte: per ogni versione, in breve, cosa è nuovo, cosa è migliorato e cosa è stato corretto.'],
    ],
  },
  {
    v: '2.11',
    nome: 'ZIP: crea, dividi, estrai',
    data: '2026-12-04',
    strumenti: ['dividizip'],
    punti: [
      [
        'nuovo',
        'Nuovo strumento «ZIP: crea, dividi, estrai»: una cartella o dei file diventano uno ZIP, o più ZIP sotto il peso che scegli (per esempio 30 MB per la PEC).',
        'dividizip',
      ],
      [
        'nuovo',
        'Dividi uno ZIP grande, anche di centinaia di MB, in ZIP più piccoli che si aprono ognuno da solo. Ogni ZIP viene ricontrollato file per file.',
        'dividizip',
      ],
      ['nuovo', 'Apri uno ZIP come una cartella: cerchi, scegli ed estrai i file, oppure apri un documento direttamente in file360.', 'dividizip'],
      ['nuovo', 'Password facoltativa: AES-256, la più sicura, o «compatibile», che si apre con un doppio clic su Windows e Mac.', 'dividizip'],
    ],
  },
  {
    v: '2.10',
    nome: 'Firma col telefono',
    data: '2026-12-04',
    prova: ['moduli', 'modifica'],
    punti: [
      [
        'nuovo',
        'Firma con il dito sul telefono: in «La tua firma» scegli «Col telefono», inquadri il QR e la firma compare sul computer mentre la fai.',
        ['moduli', 'modifica'],
      ],
      [
        'nuovo',
        'La firma fatta sul telefono resta nitida a qualsiasi grandezza, con lo sfondo trasparente; scegli il colore e la salvi tra le tue firme.',
        ['moduli', 'modifica'],
      ],
    ],
  },
  {
    v: '2.9',
    nome: 'Dal telefono',
    data: '2026-12-04',
    prova: ['immagini'],
    punti: [
      [
        'nuovo',
        'Usa il telefono come scanner: scegli «Scansiona col telefono» e i fogli arrivano sul computer già raddrizzati e puliti.',
        ['immagini', 'migliora', 'ocr'],
      ],
      [
        'nuovo',
        'Cinque modi di scansione: pagine, libro (due pagine per scatto), documento fronte e retro, scontrino e foto.',
        ['immagini', 'migliora', 'ocr'],
      ],
      ['nuovo', 'Le foto passano dal telefono al computer direttamente e cifrate, senza nessun server in mezzo.'],
      ['meglio', 'Dalla seconda volta il telefono si collega da solo, senza QR, anche in «Invia file».', 'passa'],
    ],
  },
  { v: '2.8.1', nome: 'Avvio più veloce', data: '2026-12-03', punti: [['meglio', 'La pagina risponde prima nei primi secondi dopo l’apertura.']] },
  {
    v: '2.8',
    nome: 'Più chiaro, più fluido',
    data: '2026-12-03',
    punti: [
      ['meglio', 'Nomi più chiari per diversi strumenti: per esempio «Passa file» ora si chiama «Invia file» e «Fai tutto tu» si chiama «Prepara il file».'],
      ['meglio', 'Compiti: il modulo per un compito nuovo mostra subito tutti i campi (scadenza, priorità, persone, allegati).', 'compiti'],
      ['corretto', 'Modifica: quello che tocchi per ultimo sta sempre sopra, anche rispetto a una copertura bianca messa prima.', 'modifica'],
      ['meglio', 'Tutto più fluido, soprattutto sui computer meno potenti e mentre un file viene elaborato.'],
    ],
  },
  {
    v: '2.7',
    nome: 'Compiti',
    data: '2026-12-03',
    prova: ['compiti'],
    punti: [
      [
        'nuovo',
        'Compiti: le cose da fare, tue e dello studio. Scrivi «F24 a Rossi venerdì alle 15 @Marco» e data, ora e persona si capiscono da sole.',
        'compiti',
      ],
      ['nuovo', 'Assegna un compito a un collega: lui accetta o propone un’altra data, e quando ha finito tu lo verifichi.', 'compiti'],
      ['nuovo', 'In ogni strumento c’è «Segnala»: se un file non viene bene puoi mandarlo, con il risultato, solo se dai il consenso.'],
      ['corretto', 'Modifica sulle scansioni: niente più cifre sbagliate (come «08» al posto di «0») e niente aloni dove sposti il testo.', 'modifica'],
      [
        'meglio',
        'PDF in Word da scansione: documenti d’identità come immagine intera, caratteri e cifre della grandezza giusta, niente sottolineature inventate.',
        'word',
      ],
      ['corretto', 'Controlla contratto ti avvisa quando il testo non è un contratto, invece di dire che va tutto bene.', 'leggicontratto'],
      [
        'corretto',
        'Vendite e Fatture pagate usano imponibile più IVA quando il totale della fattura manca o non torna, e te lo dicono.',
        ['vendite', 'incassi'],
      ],
      ['meglio', 'Un file rovinato, vuoto o del tipo sbagliato dà sempre un messaggio chiaro.'],
    ],
  },
  {
    v: '2.6',
    nome: 'Avvisi ovunque',
    data: '2026-12-03',
    prova: ['passa'],
    punti: [
      ['nuovo', 'I messaggi dei colleghi arrivano come avviso anche mentre usi altri programmi, e rispondi direttamente dall’avviso.', 'passa'],
      ['meglio', 'I file ricevuti in chat restano nella conversazione finché non scegli «Scarica».', 'passa'],
      ['nuovo', 'Copia un messaggio, più messaggi o tutta la conversazione.', 'passa'],
      ['meglio', 'Mostra lo schermo: i commenti di chi guarda restano visibili e arrivano anche come avviso.', 'passa'],
    ],
  },
  {
    v: '2.5',
    nome: 'Mostra lo schermo',
    data: '2026-12-02',
    prova: ['passa'],
    punti: [
      ['nuovo', 'Mostra lo schermo a un collega dalla chat: lo vede dal vivo e ti indica cosa fare con frecce, cerchi e penna.', 'passa'],
      ['nuovo', '«Chiedi lo schermo»: chi ti aiuta chiede di vedere, tu accetti con un clic.', 'passa'],
      ['nuovo', 'Chi guarda può ingrandire e salvare una foto con i segni; tu puoi mettere in pausa quando apri dati riservati.', 'passa'],
      ['nuovo', 'Lo schermo va diretto da computer a computer, cifrato, senza audio e senza registrazioni.', 'passa'],
    ],
  },
  {
    v: '2.4',
    nome: 'Lo studio in una chat',
    data: '2026-12-02',
    prova: ['passa'],
    punti: [
      ['nuovo', 'La rete dello studio diventa una chat: scrivi a un collega, a un gruppo o a tutti, con testo e documenti.', 'passa'],
      ['nuovo', 'Messaggi e file per chi ha file360 chiuso arrivano appena lo riapre, anche se tu hai già spento.', 'passa'],
      ['nuovo', 'Finito un lavoro, «Continua con questo file» ti propone i passi utili e tutti gli strumenti adatti.'],
      ['nuovo', 'Modifica come Word: copia formato, stili rapidi, spaziatura tra le lettere e le scorciatoie di Word.', 'modifica'],
      ['nuovo', 'Cambia le tabelle del PDF in Modifica: aggiungi o togli righe e colonne, o elimina tutta la tabella.', 'modifica'],
      ['meglio', 'Tabelle in Word ed Excel più fedeli all’originale, anche dalle scansioni.', ['word', 'excel']],
      ['nuovo', 'Segnala un problema o un’idea dal menu, anche allegando il file: è cifrato.'],
    ],
  },
  {
    v: '2.3',
    nome: 'Anche da ferma',
    data: '2026-12-01',
    punti: [
      ['meglio', 'Con le animazioni spente la home resta ordinata: nessuna funzione nascosta o sovrapposta.'],
      ['meglio', 'In tema scuro tutte le illustrazioni dei servizi si leggono bene.'],
      ['meglio', 'Clicca in qualsiasi punto della sfera al centro della home per scegliere il file.'],
    ],
  },
  {
    v: '2.2',
    nome: 'Home più leggera',
    data: '2026-11-30',
    punti: [
      ['meglio', 'La rete dello studio funziona senza database e senza costi; i file vanno sempre diretti da computer a computer.', 'passa'],
      ['meglio', 'Home più fluida; sui computer lenti si alleggerisce da sola, togliendo gli effetti più pesanti.'],
    ],
  },
  {
    v: '2.1',
    nome: 'Orbita, più armoniosa',
    data: '2026-11-30',
    punti: [
      ['meglio', 'Home più armoniosa: nessuno stacco tra l’orbita e la pagina, funzioni più distanziate e riquadri più compatti.'],
      ['meglio', 'Con il mouse sopra, l’orbita rallenta e si ferma: è più facile scegliere uno strumento.'],
      ['nuovo', 'Nel menu laterale c’è «Versioni e novità».'],
    ],
  },
  {
    v: '2.0',
    nome: 'Orbita',
    data: '2026-11-30',
    punti: [
      ['nuovo', 'Nuova home: il file al centro e gli strumenti intorno. Trascini il file su uno strumento e si apre già con il file.'],
      ['nuovo', 'Lasci il file al centro e vedi subito tutto ciò che puoi farci, con i consigli per quel documento.'],
      ['nuovo', 'Rete dello studio: mandi file ai computer dei colleghi come in una cartella condivisa, diretti e senza cloud.', 'passa'],
      ['nuovo', 'Dal risultato di ogni strumento, «Manda a…» un collega.'],
      ['nuovo', 'Le novità a ogni aggiornamento e la cronologia delle versioni.'],
    ],
  },
  {
    v: '1.9',
    nome: 'Passa file',
    data: '2026-11-27',
    strumenti: ['passa', 'incassi', 'autentica', 'leggicontratto'],
    punti: [
      ['nuovo', 'Passa file: telefono e computer si collegano con un QR e si scambiano file diretti e cifrati, senza cloud.', 'passa'],
      ['nuovo', 'Nuovo: Fatture pagate. Confronta l’estratto conto con le fatture e ti dice quali sono state pagate davvero.', 'incassi'],
      ['nuovo', 'Nuovo: PDF modificato? Controlla se un PDF è stato cambiato dopo la firma o dopo la creazione.', 'autentica'],
      ['nuovo', 'Nuovo: Controlla contratto. Trova le clausole nulle o a rischio di un contratto ricevuto, con la norma.', 'leggicontratto'],
      ['meglio', 'Le scansioni vengono lette da sole (OCR) prima di ogni lavorazione.'],
      ['nuovo', '«Annulla» e «Ripristina originale» in ogni strumento che modifica.'],
    ],
  },
  {
    v: '1.8',
    nome: 'Pagamenti',
    data: '2026-11-26',
    punti: [
      ['nuovo', 'Il metodo di pagamento della fattura in Fatture elettroniche, QR di pagamento e Vendite e acquisti.', ['fatture', 'qrsepa', 'vendite']],
      ['nuovo', '«Cosa compri»: cosa acquisti da ogni fornitore.', 'vendite'],
      ['meglio', 'Centro privacy più chiaro.'],
    ],
  },
  {
    v: '1.7',
    nome: 'Acquisti e mappa',
    data: '2026-11-25',
    punti: [
      ['nuovo', 'Vendite e acquisti: fornitori, cassa e IVA, oltre ai clienti.', 'vendite'],
      ['nuovo', 'Mappa stradale di tutta Italia, fino al numero civico.', 'vendite'],
    ],
  },
  {
    v: '1.6',
    nome: 'Vendite',
    data: '2026-11-20',
    strumenti: ['vendite'],
    punti: [
      ['nuovo', 'Nuovo: analisi delle vendite dalle fatture elettroniche, con i clienti sulla mappa.', 'vendite'],
      ['meglio', 'Contratti più veloci da compilare, con il testo modificabile ovunque.', 'contratto'],
      ['meglio', 'Testo scritto con l’AI?: più preciso, con lo stesso basso rischio di falsi allarmi.', 'rilevaai'],
    ],
  },
  {
    v: '1.5',
    nome: 'Contratti e AI',
    data: '2026-11-19',
    strumenti: ['contratto', 'rilevaai'],
    punti: [
      ['nuovo', 'Nuovo: Contratto di affitto e comodato, guidato passo passo nei limiti di legge, in PDF e Word.', 'contratto'],
      ['nuovo', 'Nuovo: Testo scritto con l’AI?, con le prove trovate nel file e gli indizi di stile.', 'rilevaai'],
      ['meglio', 'Oscura trova anche comuni, CAP, società, dati catastali e firme.', 'oscura'],
    ],
  },
  {
    v: '1.4',
    nome: 'Sito',
    data: '2026-11-18',
    strumenti: ['pdfppt', 'annota', 'officepdf'],
    punti: [
      ['nuovo', 'Una pagina per ogni strumento; dopo la prima visita il sito funziona anche senza rete.'],
      ['meglio', 'I PDF prodotti si leggono con i lettori di schermo; OCR anche in inglese, francese, tedesco e spagnolo.'],
      ['nuovo', 'Nuovi: PDF in PowerPoint, Commenti e note, Word, Excel e PowerPoint in PDF.', ['pdfppt', 'annota', 'officepdf']],
    ],
  },
  {
    v: '1.3',
    nome: 'file360',
    data: '2026-11-17',
    punti: [
      ['nuovo', 'Officina PDF diventa file360.'],
      [
        'meglio',
        'Strumenti provati con file difficili: Oscura pulisce davvero tutto il file, le firme controllano la revoca, il PDF/A non trasforma le pagine in immagini.',
        ['oscura', 'firme', 'pdfa'],
      ],
      ['meglio', 'PDF in Word con elenchi veri, documenti lunghi più veloci, Oscura su più file insieme.', ['word', 'oscura']],
    ],
  },
  {
    v: '1.2',
    nome: 'Officina PDF · scansioni e dati',
    data: '',
    quando: 'prima del 17 novembre 2026',
    punti: [
      ['nuovo', 'Modifica le scansioni con le lettere originali del foglio.', 'modifica'],
      ['nuovo', 'Dai documenti a Excel: estratto conto, F24 e dichiarazioni, visure, esami di laboratorio.', ['estrattoconto', 'f24', 'visure', 'laboratorio']],
      ['nuovo', 'QR di pagamento, Copia conforme, Misure in scala, Tavola grande, Conta parole, Tesi, Immagine in SVG.'],
      ['nuovo', 'Strumenti consigliati per la tua professione, Google Drive, Centro privacy.'],
    ],
  },
  {
    v: '1.0',
    nome: 'Officina PDF',
    data: '',
    quando: 'le origini',
    punti: [
      [
        'nuovo',
        'Strumenti PDF che lavorano nel browser, senza caricare i file: unisci, dividi, comprimi, OCR, Word ed Excel, PDF/A, firme, fatture elettroniche, modifica, oscura e altri.',
      ],
    ],
  },
];
