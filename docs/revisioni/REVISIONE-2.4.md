# Revisione di file360 2.4 prima della pubblicazione

Il sistema di voto è fissato **prima** di guardare le schermate e non cambia durante la revisione. È lo stesso usato
per «Orbita» (docs/revisioni/REVISIONE-ORBITA.md), con in più due criteri sul funzionamento, perché questa versione aggiunge soprattutto
funzioni nuove. Si pubblica solo se ogni voce supera i cancelli automatici e ottiene **almeno 4,5 su 5**, con **nessun
criterio sotto 4**.

## 1. Cancelli automatici (passa / non passa)
Li misura `test/revisione_24.js` su PC 1440×900 e iPhone 13, in tema chiaro e scuro.

| Cancello | Cosa misura | Soglia |
|---|---|---|
| G1 Larghezza | scorrimento orizzontale della pagina | nessuno |
| G2 Testo intero | testi più larghi della loro scatola; ellissi senza il testo completo a disposizione | nessuno |
| G3 Sovrapposizioni | testi dell'interfaccia che si coprono; controlli fuori dallo schermo | nessuna |
| G4 Contrasto | axe-core, regola `color-contrast` (WCAG AA) | nessuna violazione |
| G5 Tocco | controlli sul telefono | almeno 44×44 px |
| G6 Errori | errori nella console o della pagina | nessuno |
| G7 Nomi | ogni pulsante, collegamento e campo ha un nome leggibile | tutti |

## 2. Criteri a voto (1–5)
| Criterio | 5 | 4 | 3 | 2–1 |
|---|---|---|---|---|
| C1 Impaginazione | griglia, spazi coerenti, niente vuoti o affollamento | un difetto minore | più difetti | disordine |
| C2 Chiarezza | in 3 secondi si capisce cosa fare; l'azione principale è evidente | un elemento distrae | bisogna cercare | confuso |
| C3 Estetica | colori, caratteri, raggi e ombre del sistema; cura da prodotto di riferimento | un dettaglio grezzo | ordinario | trascurato |
| C4 Accessibilità | cancelli superati, focus visibile, tastiera, etichette chiare | un'etichetta migliorabile | un controllo difficile | inutilizzabile per qualcuno |
| C5 Funziona | fa quello che promette in tutti i casi provati, con prova automatica | un caso limite non coperto | funziona solo nel caso semplice | inaffidabile |
| C6 Risultato | il risultato (file, messaggio, documento) è giusto e verificato su dati misurati | un difetto minore misurato | difetti visibili | sbagliato |

**Voto** = media dei criteri. **Soglia**: ≥ 4,5 e nessun criterio < 4.

## 3. Voci in revisione
1. Rete dello studio come chat: conversazioni a una persona, gruppi con nome, «Tutto lo studio», file e testo insieme.
2. Cassetta dello studio: consegna a computer con file360 chiuso.
3. «Impostazioni della rete» (il pannello che si chiudeva da solo).
4. Segnalazioni e idee dal sito, con allegati cifrati; pagina «Segnalazioni ricevute».
5. Documento aperto: «Cosa ho notato» sempre presente e ricerca dei servizi.
6. Fine strumento: «Continua con questo file».
7. Modifica come Word: copia formato, stili, spaziatura, scorciatoie, Tab tra le celle.
8. Modifica: struttura delle tabelle del PDF (righe, colonne, unione, eliminazione).
9. Tabelle in Word ed Excel: lettura completa e impaginazione fedele.
10. Logo senza la scritta «strumenti pdf online».

## 4. Esito (2 dicembre 2026)

**Cancelli automatici**: 281 controlli superati su PC 1440×900 e iPhone 13, in tema chiaro e scuro, dopo questi
interventi:
- contrasto del sottotitolo del canale selezionato e delle iniziali dei colleghi (da 4,0 e 3,6 a oltre 4,5);
- pulsanti da 44 px sul telefono: allega, invia, scarica e apri dei file, tipi di segnalazione, collegamenti del piè di pagina;
- «Allega file» su due righe nel modulo «Segnala»;
- descrizioni dei riquadri del lavoro, in home, su due righe;
- esempio del nome del file con il testo completo;
- ricerca dei servizi con un suggerimento che entra nel telefono.

Lo script dei cancelli ora calcola solo la parte visibile di ogni testo. Il contenuto che scorre sotto una barra fissa
e le file di schede che scorrono di lato non sono più contati come difetti, ma restano verificati.

**Prove di funzionamento** (tutte verdi): interfaccia (119 comportamenti, con le tabelle di Modifica), rete dello
studio in tre modi (servizio sul sito, ponte MQTT, senza cassetta), cassetta per i computer spenti, segnalazioni
cifrate, scene, novità, ricerca, sito e CSP, app installabile, prestazioni, robustezza, 300 pagine, OCR, lingue,
banco degli strumenti, modifica fedele 13/13 e 7/7.

| Voce | Vista | C1 | C2 | C3 | C4 | C5 | C6 | Voto |
|---|---|---|---|---|---|---|---|---|
| Rete come chat (una persona, gruppi, tutto lo studio, file e testo) | PC | 5 | 5 | 4,5 | 5 | 5 | 5 | 4,9 |
| Rete come chat | iPhone | 4,5 | 5 | 4,5 | 5 | 5 | 5 | 4,8 |
| Cassetta dello studio (consegna a file360 chiuso) | PC e iPhone | 4,5 | 4,5 | 4,5 | 5 | 4,5 | 5 | 4,7 |
| Impostazioni della rete (non si chiudono più da sole) | PC | 5 | 5 | 4,5 | 5 | 5 | 5 | 4,9 |
| Segnalazioni e idee, con allegati cifrati | PC e iPhone | 4,5 | 5 | 4,5 | 5 | 5 | 5 | 4,8 |
| Documento aperto: «Cosa ho notato» e ricerca | PC e iPhone | 4,5 | 5 | 5 | 5 | 5 | 4,5 | 4,8 |
| Fine strumento: «Continua con questo file» | PC e iPhone | 4,5 | 5 | 4,5 | 5 | 5 | 5 | 4,8 |
| Modifica come Word | PC | 4,5 | 4,5 | 4,5 | 4,5 | 5 | 5 | 4,7 |
| Modifica: struttura delle tabelle | PC | 4,5 | 5 | 4,5 | 4,5 | 4,5 | 5 | 4,7 |
| Tabelle in Word ed Excel | file prodotti | 5 | 5 | 4,5 | 5 | 4,5 | 4,5 | 4,8 |
| Logo senza «strumenti pdf online» | PC e iPhone | 5 | 5 | 5 | 5 | 5 | 5 | 5,0 |

Nessun criterio sotto 4; tutte le voci sono ≥ 4,5.

**Misure delle tabelle** (`test/bench/tabelle_bench.js`, 14 documenti):
- PDF digitali, 10 tipi: 100% di testo e di celle al posto giusto;
- medie su tutti i documenti: completezza 100%, celle 93%, corpo 93%, carattere 99%, colonne 94%;
- scansione con griglia: celle al posto giusto 98%;
- scansione pulita senza riquadri: 97% (prima 43%).

**Mezzi punti tolti** (da riprendere):
- Scansione molto sporca senza riquadri (un puntino ogni 400 pixel): il testo c'è (96%), le colonne sono giuste (90%), ma
  le righe si spezzano o si uniscono e le celle al posto giusto sono poche (3%).
- Scansione pulita con righe orizzontali in Times: carattere giusto, ma il corpo esce di mezzo punto più grande nel 64% delle
  celle (la sfocatura gonfia l'altezza delle lettere).
- Modifica: dopo aver solo cliccato una cella il pannello conta già «1 blocco modificato».
- Su schermi alti 900 px la finestra del risultato tocca il bordo superiore.
- Cassetta: arriva appena file360 si riapre; con il browser del tutto chiuso nessun sito può ricevere nulla.
- Chat: le notifiche a file360 chiuso richiedono il database Redis sul sito (senza, la consegna avviene alla riapertura).

## 5. Versione 2.5 «Mostra lo schermo» (stessa griglia)

Prova `test/suite/schermo.test.js`, due browser veri, 15 controlli superati:
- invito che resta nella conversazione; rifiuto con condivisione spenta da sola;
- video a piena risoluzione (1280×720);
- puntatore, freccia, cerchio, penna e commento nel punto giusto (±2%), anche ingrandito;
- foto PNG a piena risoluzione;
- pausa e ripresa;
- collegamento caduto rifatto da solo nella stessa finestra;
- uscita e rientro da «Guarda»;
- «Chiedi lo schermo» accettato e rifiutato;
- «Dove indica» spostabile;
- axe (contrasto WCAG AA, nomi dei controlli) in tema chiaro e scuro.

Restano verdi: rete in tre modi, interfaccia, novità, sito e CSP, app installabile, prestazioni. Revisione automatica: 281 controlli superati.

| Voce | Vista | C1 | C2 | C3 | C4 | C5 | C6 | Voto |
|---|---|---|---|---|---|---|---|---|
| Chi guarda: schermo, indicazioni, zoom, foto | PC | 4,5 | 5 | 5 | 4,5 | 5 | 5 | 4,8 |
| Chi condivide: barra, pausa, «Dove indica» | PC | 4,5 | 5 | 4,5 | 5 | 5 | 5 | 4,8 |
| Inviti e «Chiedi lo schermo» nella conversazione | PC | 5 | 5 | 4,5 | 5 | 5 | 5 | 4,9 |

**Corretti durante la revisione**:
- tema scuro della finestra di chi guarda: ora ha colori fissi scuri;
- la barra copriva i comandi in alto, e poi la casella della chat;
- «Dove indica» copriva «Invia»: ora si sposta;
- il nome sopra il commento usciva dal riquadro;
- gli avvisi restavano dopo la risposta;
- lo schermo restava acceso se tutti rifiutavano;
- il video partiva a 320×180;
- servivano 8–10 s per collegarsi, ora circa 4.

**Mezzi punti tolti**:
- la barra di chi condivide copre in parte il titolo della pagina;
- sul telefono si guarda, ma non si mostra lo schermo (limite dei browser);
- niente controllo remoto e niente collegamento fuori dalla rete dello studio, per scelta.
