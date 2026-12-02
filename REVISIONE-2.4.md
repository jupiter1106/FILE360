# Revisione di file360 2.4 prima della pubblicazione

Il sistema di voto è fissato **prima** di guardare le schermate e non cambia durante la revisione. È lo stesso usato
per «Orbita» (REVISIONE-ORBITA.md), con in più due criteri sul funzionamento, perché questa versione aggiunge soprattutto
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

## 4. Esito
(compilato dopo la revisione)
