/* Novità › le versioni più vecchie, scritte come in ../versioni.js e senza bollini da dare: si leggono solo nella cronologia */
export const PRIMA = [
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
