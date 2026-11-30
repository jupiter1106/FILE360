# Revisione di file360 2.0 «Orbita» prima della pubblicazione

Il sistema di voto è fissato **prima** di guardare le schermate e non cambia durante la revisione.
Si pubblica solo se **ogni schermata e ogni animazione** supera i cancelli automatici e ottiene **almeno 4,5 su 5**,
con **nessun criterio sotto 4**.

## 1. Cancelli automatici (passa / non passa)
Li misura `test/revisione_orbita.js` su PC (1440×900), iPhone 13 (390×844) e iPhone SE (320×568).

| Cancello | Cosa misura | Soglia |
|---|---|---|
| G1 Larghezza | scorrimento orizzontale della pagina | nessuno |
| G2 Testo intero | testi tagliati: contenuto più largo del contenitore, nei controlli e nei riquadri | nessuno |
| G3 Sovrapposizioni | testi di interfaccia che si coprono tra loro (titoli, descrizioni, etichette, pulsanti) | nessuna |
| G4 Contrasto | axe-core, regola `color-contrast` (WCAG AA), tema chiaro e scuro | nessuna violazione |
| G5 Tocco | controlli principali sul telefono (pulsanti, schede, riquadri) | almeno 44×44 px |
| G6 Errori | errori nella console o della pagina | nessuno |
| G7 Illustrazioni | in ognuna delle 51 scene, al fotogramma del risultato: testi dentro il riquadro e non sovrapposti tra loro | tutte |
| G8 Movimento | con «Animazioni: No» e con «riduci movimento»: orbita e scene ferme sul risultato | sì |

## 2. Criteri a voto (1–5), con le ancore
| Criterio | 5 | 4 | 3 | 2–1 |
|---|---|---|---|---|
| C1 Impaginazione e ritmo | allineamenti su una griglia, spazi coerenti, nessun vuoto o affollamento | un difetto minore (uno spazio fuori misura) | più difetti visibili | disordine |
| C2 Gerarchia e chiarezza | in 3 secondi si capisce cosa fare; l'azione principale è evidente nel primo schermo | chiaro, con un elemento che distrae | bisogna cercare | confuso |
| C3 Estetica e coerenza | colori, caratteri, raggi e ombre del sistema; cura da prodotto di riferimento | curato, con un dettaglio grezzo | ordinario | trascurato |
| C4 Movimento | fluido, con uno scopo, leggibile, si ferma sul risultato; nulla salta o si copre (N/D se statico) | un'animazione poco leggibile | movimento senza scopo o a scatti | disturba |
| C5 Accessibilità e tocco | cancelli superati, focus visibile, etichette chiare, si usa anche con la tastiera | un'etichetta migliorabile | un controllo difficile da usare | inutilizzabile per qualcuno |

**Voto della schermata** = media dei criteri applicabili. **Soglia**: ≥ 4,5 e nessun criterio < 4.

## 3. Schermate e animazioni in revisione
Su PC e su iPhone:
- Home, primo schermo: titolo, orbita, disco del file, ricerca, guida.
- Home: fascia «Passa i file sulla tua rete».
- Home: «I più usati».
- Home: «Tutti i servizi» in ognuna delle 7 categorie e in ognuna delle 13 attività.
- Home con un documento aperto: assorbimento nel disco, poi il file e tutte le funzioni che lo accettano, per categoria.
- Home in tema scuro.
- Scheda delle novità e cronologia delle versioni.
- Passa file: «Telefono e computer» e «Computer dello studio» (prima volta e con la rete).
- Le 51 animazioni (49 servizi più le 2 della fascia rete) e l'orbita, su PC e su telefono.

Le schermate degli strumenti non cambiano in questa versione: si controllano solo con i cancelli G1, G2 e G6, per
escludere regressioni.

## 4. Esito
Il voto di ogni schermata e di ogni animazione è nella sezione «Esito» qui sotto, compilata dopo la revisione.

### Esito (30 novembre 2026)

**Cancelli automatici**: tutti i 352 superati (PC 1440×900, iPhone 13, iPhone SE), dopo quattro giri di correzioni:
- illustrazioni fuori dal riquadro: la scala segue la larghezza vera, dalla più larga alla più stretta;
- sfondo del tema scuro sul telefono;
- testi e timbri delle scene Excel, Firme, Compila e Modifica;
- pulsanti del pannello del file a 44 px sul telefono.

Controllati a parte anche i portatili con lo schermo basso (1280×720, 1366×768, 1536×864): ricerca e guida restano nel primo schermo e le funzioni in orbita non si sovrappongono.

| Schermata o animazione | Vista | C1 | C2 | C3 | C4 | C5 | Voto |
|---|---|---|---|---|---|---|---|
| Home, primo schermo (orbita, disco, ricerca, guida) | PC | 4,5 | 5 | 5 | 5 | 5 | 4,9 |
| Home, primo schermo (barra trasparente, orbita solo estetica) | iPhone | 5 | 5 | 5 | 4,5 | 5 | 4,9 |
| Fascia «Passa i file sulla tua rete» | PC | 5 | 5 | 4,5 | 5 | 5 | 4,9 |
| Fascia «Passa i file sulla tua rete» | iPhone | 5 | 5 | 4,5 | 4,5 | 5 | 4,8 |
| «I più usati» | PC | 5 | 5 | 5 | 5 | 5 | 5,0 |
| «I più usati» | iPhone | 4,5 | 5 | 5 | 4,5 | 5 | 4,8 |
| «Tutti i servizi»: 7 categorie e 13 attività | PC | 4,5 | 5 | 5 | 4,5 | 5 | 4,8 |
| «Tutti i servizi»: 7 categorie e 13 attività | iPhone | 4,5 | 5 | 4,5 | 4,5 | 5 | 4,7 |
| File nel disco: assorbimento, onda, file e funzioni | PC | 5 | 5 | 5 | 5 | 5 | 5,0 |
| File nel disco: assorbimento, onda, file e funzioni | iPhone | 4,5 | 5 | 4,5 | 4,5 | 5 | 4,7 |
| Tema scuro (cielo con gli stessi colori del chiaro) | PC e iPhone | 4,5 | 5 | 4,5 | 5 | 5 | 4,8 |
| Scheda delle novità | PC e iPhone | 4,5 | 5 | 4,5 | 4,5 | 5 | 4,7 |
| Cronologia delle versioni | PC e iPhone | 5 | 5 | 4,5 | N/D | 5 | 4,9 |
| Passa file: «Telefono e computer» e «Computer dello studio» | PC e iPhone | 4,5 | 4,5 | 4,5 | N/D | 5 | 4,6 |
| Le 51 animazioni dei servizi | PC e iPhone | 4,5 | 5 | 4,5 | 4,5 | 5 | 4,7 |
| L'orbita (giro, pausa al passaggio, lampo, tremolio) | PC | 5 | 5 | 5 | 5 | 5 | 5,0 |

Nessun criterio sotto 4; tutte le voci sono ≥ 4,5.

**Mezzi punti tolti** (da riprendere nelle prossime versioni):
- Sul telefono il titolo del documento compare un attimo dopo le funzioni.
- Su schermi da 1280 px le pillole dell'orbita sono vicine tra loro.
- In Passa file, nelle prove senza rete, il riquadro del QR resta grigio.

**Corretti durante la revisione**:
- Il fuoco della tastiera tornava in cima alla pagina dopo il clic su una categoria.
- Nel tema scuro, «Scegli dal computer» era lilla chiaro su bianco.
- L'ombra del disco veniva tagliata a quadrato.
- L'anello del disco sul telefono era tagliato.
