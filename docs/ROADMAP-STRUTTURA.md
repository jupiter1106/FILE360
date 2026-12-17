# Roadmap della struttura di file360

Come portare il codice e il repository di file360 a una struttura da professionisti, misurabile e difendibile, senza
perdere nulla di ciò che il prodotto fa oggi.

Questo documento ha tre parti, nell'ordine in cui vanno lette:

1. **Dove siamo**: la misura di riferimento presa dal banco `test/misure` (fase 0), con i numeri che contano.
2. **Dove arriviamo**: gli obiettivi, uno per misura, con la fase in cui vanno raggiunti. Sono scritti in
   `test/misure/metriche.js` e il banco li controlla a ogni esecuzione: non sono intenzioni, sono soglie.
3. **Come ci arriviamo**: le fasi (da 0 a 4) e, per **ogni elemento del repository**, la sua destinazione, la fase
   in cui ci arriva e il criterio misurabile che dice che il lavoro è finito.

## Le regole che valgono per tutte le fasi

Queste regole vengono prima di qualunque obiettivo. Se un intervento le viola, non si fa, anche se migliora i numeri.

- **Privacy.** Nessun file dell'utente esce dal dispositivo. Nessuna fase aggiunge richieste di rete con dati
  dell'utente. Il banco lo verifica (scenario «primo tocco» e le prove di `test/suite/csp.test.js`).
- **Nessuna regressione.** Ogni strumento continua a fare ciò che fa oggi, con gli stessi risultati. La batteria
  completa (`bash tools/batteria.sh`) resta il cancello di ogni pubblicazione; le fasi 2 e 3 aggiungono un confronto a
  pixel prima/dopo (`test/pixdiff.js`) sugli stati principali di ogni strumento.
- **Affidabilità dei risultati.** I motori (OCR, PDF/A, firme, fatture, bilancio, Oscura) si spostano ma non si
  riscrivono. I banchi in `test/bench` con le loro soglie restano identici prima e dopo ogni spostamento.
- **Nessuna AI.** Tutto resta eseguibile nel browser, in HTML e JavaScript.
- **Qualità percepita.** Nessuna animazione, nessun dettaglio grafico e nessun testo cambia per far tornare un numero.
  Dove un obiettivo di peso o di DOM chiede di togliere qualcosa che si vede, l'obiettivo si rivede, non il prodotto.
- **Il JS non contiene mai `<!--` né `</script`.** Il controllo resta nella build.
- **Dati reali.** I file di prova con dati personali non finiscono mai in report, schermate o commit.
- **Ogni passo si misura due volte.** Prima di cominciare (riferimento) e alla fine (`node test/misure/misura.js
  --controlla`). Un passo è finito quando le sue misure raggiungono l'obiettivo e nessun'altra peggiora oltre la
  tolleranza. Solo allora si aggiorna il riferimento con `--aggiorna --motivo "…"`.

## Il banco di misura (fase 0, fatta)

`node test/misure/misura.js` misura il sito compilato (`dist/sito`, oppure `sito/`) in 12 gruppi e confronta ogni
numero con il riferimento salvato in `test/misure/riferimento.json` e con l'obiettivo scritto in
`test/misure/metriche.js`.

| Gruppo | Cosa misura | Come |
|---|---|---|
| Peso | HTML, codice principale, stile, byte compressi dell'avvio, blocchi rimandati, memoria del service worker, impronte CSP | lettura dei file del sito e compressione brotli |
| Codice | file e righe, file troppo lunghi, righe illeggibili, nomi globali, dipendenze tra file, moduli ES, XHR sincrone, modifiche ai prototipi, getter su `window`, `innerHTML`, animazioni infinite, CSS dentro il JS | analisi dei sorgenti in `src/` |
| Stile | dimensione, regole, `:has`, `!important`, selettori ripetuti in due sistemi, numero di sistemi | analisi di `style.css`, `ds.css`, `ds-hue.css` |
| Repository | peso tracciato, build e mappa dentro git, file alla radice, documenti alla radice, README, CI, resti di Netlify | `git ls-files` |
| Avvio | primo disegno (FCP), home usabile, blocco più lungo, TBT, tempo di script e di stile, byte scaricati | Chromium vero: telefono (Pixel 5, CPU 4× più lenta, rete 1,6 Mbit/s) alla prima visita e al ritorno, computer |
| Reattività | INP e ricalcolo dello stile in ricerca, apertura di uno strumento, ritorno alla home, scorrimento | Event Timing e tracciamento del browser |
| Memoria | nodi, ascoltatori e heap trattenuti per ogni andata e ritorno home ↔ strumento | 10 giri con raccolta forzata della memoria |
| Primo tocco | tempo e blocchi quando si tocca uno strumento sul telefono con la rete lenta | lunghi compiti e XHR sincrone |
| Copertura | quanto del codice e dello stile caricati all'avvio serve davvero alla home | copertura di Chromium |
| Riposo | lavoro del processore e ricalcoli con la home ferma | 5 s di osservazione |
| DOM | nodi, SVG, animazioni infinite fuori vista, ascoltatori nella home | conteggio diretto |

Come si usa:

```bash
node test/misure/misura.js
```

```bash
node test/misure/misura.js --solo statiche --controlla
```

```bash
node test/misure/misura.js --giri 3 --aggiorna --motivo "Fase 1: animazioni annullate"
```

La batteria lo esegue due volte (misure statiche subito, misure nel browser da sole alla fine, così i tempi non sono
disturbati dalle altre prove). La CI di GitHub (`.github/workflows/controlli.yml`) compila il sito e lo misura a ogni
push e a ogni pull request. Le misure che dipendono dalla macchina (tempi) in CI sono solo informative: bloccano solo
in locale, dove il riferimento è stato preso. Peso, codice, stile, memoria e DOM bloccano sempre.

## Dove siamo: la misura di riferimento

Misura del 9 dicembre 2026 sul sito 2.15 (main `cb35cbc`), mediana di 3 giri nel browser, salvata in
`test/misure/riferimento.json`. Telefono = Pixel 5 con processore 4 volte più lento e rete 1,6 Mbit/s (un telefono
medio in 4G scarso), come fanno Lighthouse e i test di Google.

Cosa dicono i numeri, in ordine di peso per chi usa file360:

1. **La home trattiene la memoria.** Ogni andata e ritorno home ↔ strumento lascia in memoria 5.155 nodi e 974
   ascoltatori: dopo 10 ritorni la pagina ne tiene 72.040 vivi invece di circa 4.000. La causa è una sola, trovata
   seguendo i riferimenti nella memoria: le animazioni infinite delle scene «Come funziona» restano nella timeline del
   documento e tengono vive le vecchie home. Con un uso lungo la pagina rallenta sempre di più.
2. **Il primo tocco su uno strumento blocca il telefono per 2,7 secondi** (3,4 s in tutto), per 4 scaricamenti
   sincroni dei blocchi di codice rimandati. Lo strumento compare in fretta (325 ms), ma poi la pagina non risponde.
3. **Lo stile costa più del codice.** Sul telefono la ricerca nella home ricalcola lo stile per 665 ms, il ritorno alla
   home per 591 ms, lo scorrimento per 647 ms. Due sistemi di stile sovrapposti (5.749 regole, 104 `:has`, 98
   `!important`, 255 selettori ripetuti) vengono valutati su una home di 4.110 nodi, 1.550 dei quali sono SVG.
4. **L'avvio carica 3 volte il necessario.** Il codice d'avvio pesa 1.189 KB (380 KB compressi) e la home ne usa il
   28,7 %; dello stile ne usa il 41,5 %. Alla prima visita sul telefono la home è usabile dopo 4,1 s.
5. **Il service worker scarica 10 MB (3,4 MB compressi) subito dopo la prima visita**, anche sul telefono con la rete
   a consumo, in concorrenza con ciò che la persona sta facendo.
6. **Il codice non ha confini.** 44 file, 57.243 righe, 0 % moduli: i file condividono 514 nomi globali e dipendono gli
   uni dagli altri in 347 punti nascosti. 18 file superano le 1.500 righe; 4.627 righe superano i 200 caratteri.
   Il caricamento è fatto in casa (`Later`, `LibPigre`, `pigro`, 6 getter su `window`, 2 modifiche ai prototipi del
   DOM) e i blocchi rimandati si eseguono come testo, senza la cache del codice del browser, con 43 impronte nella CSP.
7. **Il repository pesa 1.959 MB, il 93 % dei quali sono tessere della mappa**, tracciate in git insieme alla build.
   Alla radice c'erano 21 file, 15 dei quali documenti, e mancavano README e controlli automatici (con la fase 0
   i file sono 22 e i documenti 16, README compreso).

Ciò che va già bene e va difeso: ritorno sul telefono con il primo contenuto in 244 ms (dalla memoria del
dispositivo), computer con il primo contenuto in 200 ms, home ferma che non consuma (2,8 ms di lavoro in 5 s, nessun
ricalcolo).

## Dove arriviamo: gli obiettivi

Ogni obiettivo è un numero scritto in `test/misure/metriche.js`, con la fase in cui va raggiunto. Sono ambiziosi ma
realistici: ognuno è legato a un intervento preciso di questo documento e a un calcolo di quanto quell'intervento
può dare (per esempio: il codice d'avvio usato dalla home oggi è circa 340 KB, quindi 300 KB dopo la divisione per
strumento e la pulizia del nucleo è raggiungibile; 95 KB compressi è il rapporto di compressione di oggi applicato a
quel peso).

Le soglie che il banco fa rispettare a ogni esecuzione sono due: **nessun peggioramento** rispetto al riferimento
oltre la tolleranza (sempre) e **l'obiettivo** della fase in corso (alla fine della fase).

### Peso

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| Pagina iniziale (HTML) | 295 KB | 100 KB | 3 | icone in sprite, niente base64 nell'HTML |
| Codice d'avvio | 1.189 KB | 300 KB | 2 | moduli ES e divisione per strumento |
| Codice d'avvio compresso | 380 KB | 95 KB | 2 | idem |
| Stile | 509 KB | 180 KB | 3 | un solo sistema, stile per strumento |
| Stile compresso | 97 KB | 66 KB (rivisto: era 38; con lo spazio di lavoro) | 3 | stile per strumento |
| Totale obbligatorio alla prima visita (compresso) | 598 KB | 260 KB | 3 | somma dei precedenti |
| Scaricato dal service worker all'installazione | 10.139 KB | 1.500 KB | 1 | memoria in due tempi |
| …compresso | 3.393 KB | 500 KB | 1 | idem |
| Impronte di script nella CSP | 43 | 3 | 2 | tutto il codice in file esterni |

### Codice

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| File oltre 1.500 righe | 18 | 0 | 2 | divisione per dominio |
| Righe del file più lungo | 3.110 | 800 | 2 | idem |
| Righe oltre 200 caratteri | 4.627 | 300 | 2 | formattatore automatico, dati in JSON |
| Nomi globali | 514 | 10 | 2 | moduli ES |
| Dipendenze nascoste tra file | 347 | 0 | 2 | `import` espliciti |
| File in moduli ES | 0 % | 100 % | 2 | conversione dalle foglie al centro |
| Scaricamenti sincroni | 1 | 0 | 1 | caricamento asincrono al tocco |
| Modifiche ai prototipi del DOM | 2 | 0 | 2 | aiuto esplicito |
| Getter su `window` | 6 | 0 | 2 | `import()` |
| Assegnazioni `innerHTML` | 20 | 5 | 2 | composizione con nodi |
| Animazioni JS infinite | 1 | 0 | 1 | animazioni CSS |
| Stile dentro il JS | 6 KB | 0 KB | 3 | file CSS dei componenti |

### Stile

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| Stile sorgente | 668 KB | 655 KB (rivisto: era 220) | 3 | regole morte tolte |
| Regole CSS | 5.749 | 4.716 (rivisto: era 2.200) | 3 | regole morte tolte, ripetizioni unite |
| Regole con `:has()` | 104 | 30 (rivisto: era 10) | 3 | stati espliciti |
| `!important` | 98 | 97 (rivisto: era 10) | 3 | strati CSS |
| Selettori ripetuti tra i due sistemi | 255 | 133 (rivisto: era 0) | 3 | ripetizioni unite |
| Sistemi di stile | 2 | 2 (rivisto: era 1) | 3 | due livelli, lo storico sotto |

Gli obiettivi dello stile «rivisti» sono quelli della fase 3 cambiata il 17/12/2026 (vedi la fase 3): i valori
raggiunti senza cambiare l'aspetto del sito.

### Repository

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| Repository tracciato | 1.960 MB | 130 MB | 4 | mappa fuori da git |
| Build pubblicata dentro git | 1.831 MB | 45 MB | 4 | idem (0 con la decisione B2) |
| Tessere della mappa dentro git | 1.827 MB | 0 MB | 4 | decisione A |
| File alla radice | 22 | 8 | 4 | `docs/`, Netlify tolto |
| Documenti alla radice | 16 (README compreso) | 1 | 4 | `docs/` |
| README / controlli automatici | 1 / 1 | 1 / 1 | 0 | fatto |
| Resti di Netlify | 4 | 0 | 4 | tolti |

### Avvio (nel browser)

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| Telefono, prima visita: primo contenuto | 2.096 ms | 1.500 ms | 3 | meno byte bloccanti (HTML e stile) |
| Telefono, prima visita: home usabile | 4.095 ms | 2.500 ms | 3 | home prerenderizzata riusata, codice diviso |
| Telefono, prima visita: blocco più lungo | 151 ms | 100 ms | 2 | lavoro d'avvio a pezzi |
| Telefono, prima visita: TBT | 340 ms | 150 ms | 2 | idem |
| Telefono, ritorno: primo contenuto | 244 ms | 600 ms (già sotto) | 1 | da difendere |
| Telefono, ritorno: home usabile | 940 ms | 700 ms | 1 | home riusata |
| Telefono, ritorno: blocco più lungo | 105 ms | 100 ms | 2 | |
| Telefono, ritorno: TBT | 189 ms | 100 ms | 2 | cache del codice (file esterni) |
| Computer: primo contenuto | 200 ms | 250 ms (già sotto) | 3 | da difendere |
| Computer: home usabile | 439 ms | 300 ms | 3 | |
| Computer: blocco più lungo | 83 ms | 50 ms | 2 | |
| Computer: TBT | 33 ms | 0 ms | 2 | nessun compito oltre 50 ms |

### Reattività sul telefono

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| Ricerca: risposta al tasto (INP) | 128 ms | 60 ms | 3 | contenitore isolato, meno regole |
| Ricerca: stile e impaginazione | 665 ms | 80 ms | 3 | idem |
| Apri strumento: risposta al tocco (INP) | 280 ms | 120 ms | 3 | stile per strumento |
| Apri strumento: stile e impaginazione | 256 ms | 100 ms | 3 | idem |
| Torna alla home: stile e impaginazione | 591 ms | 120 ms | 3 | home riusata invece che ricostruita |
| Scorrimento della home: stile e impaginazione | 647 ms | 80 ms | 3 | `content-visibility`, sprite |

### Memoria, primo tocco, copertura, riposo, DOM

| Misura | Oggi | Obiettivo | Fase | Leva principale |
|---|---|---|---|---|
| Nodi trattenuti per ritorno alla home | 5.155 | 0 | 1 | animazioni CSS |
| Ascoltatori trattenuti per ritorno | 974 | 0 | 1 | `AbortController` per home |
| Memoria JS trattenuta per ritorno | 101 KB | 10 KB | 1 | idem |
| Nodi vivi dopo 10 ritorni | 72.040 | 4.500 | 1 | idem |
| Primo tocco: strumento a schermo | 325 ms | 400 ms | 1 | da difendere mentre il caricamento diventa asincrono |
| Primo tocco: blocco più lungo | 2.712 ms | 150 ms | 1 | niente XHR sincrone |
| Primo tocco: pagina bloccata in totale | 3.372 ms | 400 ms | 1 | idem |
| Primo tocco: scaricamenti sincroni | 4 | 0 | 1 | idem |
| Codice d'avvio usato dalla home | 28,7 % | 70 % | 2 → 3 | divisione per strumento (2.8: 51,4 %), poi home leggera |
| Stile usato dalla home | 41,5 % | 75 % | 3 | stile per strumento |
| Lavoro a home ferma (5 s) | 2,8 ms | 5 ms (già sotto) | 1 | da difendere |
| Ricalcoli a home ferma (5 s) | 0 | 0 (già) | 1 | da difendere |
| Nodi della home | 4.110 | 2.000 | 3 | sprite, sezioni costruite vicino allo schermo |
| Elementi SVG nella home | 1.550 (458 icone) | 500 | 3 | sprite: 2 nodi per icona |
| Animazioni infinite fuori vista | 27 | 0 | 1 | animazioni CSS in pausa fuori vista |
| Ascoltatori nella home | 1.065 | 150 | 3 | un ascoltatore per contenitore (delega) |

Alla misura di riferimento gli obiettivi raggiunti sono 7 su 69 (README, CI e cinque misure già buone da difendere).
Il conto atteso alla fine di ogni fase: fase 1 → 20, fase 2 → 39, fase 3 → 63, fase 4 → 69.

## Le fasi

Le fasi sono in ordine di rapporto tra beneficio e rischio: prima ciò che l'utente sente subito e costa poco, poi la
ristrutturazione del codice, poi lo stile, infine il repository. Ogni fase termina con la batteria completa verde, il
banco con `--controlla` verde, una revisione severa (≥ 4,5) e una pubblicazione. Nessuna fase lascia il prodotto a
metà: tra una fase e l'altra il sito pubblicato è sempre completo e funzionante.

### Fase 0 — Misura, CI, README (fatta)

- Banco `test/misure` con 12 gruppi di misure, riferimento e obiettivi.
- Batteria: misure statiche subito, misure nel browser alla fine (`--mirata misure` per eseguirle da sole).
- CI su GitHub: build e banco a ogni push e pull request, con il riepilogo nella pagina dell'esecuzione.
- `README.md` alla radice.

**Criterio d'uscita:** `repo.readme = 1`, `repo.ci = 1`, riferimento salvato con 3 giri.

### Fase 1 — Correzioni che si sentono (pochi giorni)

Interventi piccoli e mirati sui difetti misurati, senza toccare l'organizzazione del codice.

| # | Intervento | Dove | Misure che si muovono |
|---|---|---|---|
| 1.1 | Le scene di «Come funziona» smettono di usare `element.animate(…, {iterations: Infinity})`: diventano animazioni CSS (`@keyframes`) con `animation-play-state` legato all'IntersectionObserver che c'è già. Un'animazione CSS di un elemento staccato dal documento non resta nella timeline, quindi la vecchia home viene liberata. Aspetto identico, verificato a pixel. | `src/app/15-…-interfaccia.js` (Promo, `card()`), CSS delle scene in `ds.css` | `memoria.*`, `codice.animate_infinite`, `dom.animazioni_infinite_fuori_vista` |
| 1.2 | Ogni costruzione della home riceve un `AbortController`: tutti gli ascoltatori su `window`, `document` e sugli osservatori si registrano con il suo `signal` e si staccano quando la home viene sostituita. | `src/app/01-…` (home), `18-orbita.js`, `17b-scoperta.js` | `memoria.ascoltatori_per_ritorno`, `dom.ascoltatori_home` |
| 1.3 | Niente più XHR sincrone: `Later.serve` diventa `await Later.carica(...)`. Il blocco serve si scarica appena il dito tocca la scheda (`pointerdown`), mentre parte l'animazione di apertura; lo strumento mostra il suo scheletro e si completa quando il codice è pronto. | `src/app/00-avvio.js` (`Later`), punti di apertura degli strumenti | `tocco.*`, `codice.xhr_sincrone` |
| 1.4 | Memoria del service worker in due tempi: subito solo ciò che serve per aprire la home (pagina, codice principale, stile, caratteri); il resto dopo, quando la pagina è ferma da 30 s, con la rete non a consumo (`saveData` spento, connessione non `2g`/`3g`) oppure appena l'app risulta installata. L'app installata resta completamente disponibile senza rete, come oggi. | `build.py` (`sw.js`), `tools/sitegen.py` | `peso.precache_*`, `avvio.telefono_prima.*` (meno contesa di rete) |
| 1.5 | La home prerenderizzata non si ricostruisce: `initApp` riconosce il DOM già presente e gli attacca soltanto il comportamento. | `src/app/01-…` (shell e home), `tools/prerender.js` | `avvio.*.usabile_ms`, `avvio.*.tbt_ms` |
| 1.6 | Ricerca della home senza ricalcolo dell'intera pagina: prima una traccia del browser per vedere quali regole e quali nodi pesano, poi l'intervento più piccolo che le isola (contenitore con `contain: content`, un attributo sul contenitore invece di classi su ogni scheda). | home, `ds.css` | `interazioni.ricerca.*`, `interazioni.scorrimento.stile_ms` |

**Criterio d'uscita:** obiettivi delle misure di fase 1 raggiunti: XHR sincrone 0, animazioni infinite 0, memoria
trattenuta per ritorno 0 nodi e 0 ascoltatori, precache ≤ 1,5 MB, blocco al primo tocco ≤ 150 ms.

**Esito (fase 1, fatta).** Cosa è stato fatto davvero, misurato col banco (telefono = Pixel 5, CPU 4×):

| # | Fatto | Risultato |
|---|---|---|
| 1.1 | Scene di «Come funziona» in `@keyframes` CSS, ferme fuori vista; anche l'orbita si ferma quando non si vede | nodi trattenuti per ritorno 5.155 → 0, ascoltatori 974 → 0, animazioni infinite fuori vista 27 → 0 |
| 1.2 | Non serviva: con 1.1 la vecchia home viene liberata e gli ascoltatori con lei (misurato: 0 per ritorno) | — |
| 1.3 | `Later` scarica i blocchi in modo asincrono; al primo tocco lo strumento mostra subito la sua cornice con l'attesa | primo tocco: blocco più lungo 2.439 → 144 ms, XHR sincrone al tocco 0. Resta una XHR sincrona di riserva nel codice: sparisce con i moduli ES (obiettivo `codice.xhr_sincrone` spostato in fase 2) |
| 1.4 | Service worker in due tempi: all'installazione solo la home; il resto appena la pagina è ferma (subito se installata come app; mai su rete a risparmio o lenta, dove arriva strumento per strumento) | scaricato all'installazione 10,1 → 2,1 MB (compresso 3,4 → 0,64 MB). L'obiettivo 1,5 MB / 0,5 MB richiede il codice diviso: spostato in fase 2. Prova «senza rete» della suite verde |
| 1.5 | Misurato prima di fare: ricostruire la home costa poco; il tempo se ne andava in **ricalcoli di stile forzati** (lo sfondo animato leggeva le misure dopo aver cambiato la pagina: 3 ricalcoli da ~30 ms; `scrollTop` a fine home). Letture prima delle scritture; «Tutti i servizi» preparato fuori dalla pagina nei momenti liberi ed entrato in un passo solo | TBT telefono prima visita 340 → ~150 ms, ritorno 189 → ~60 ms, blocco più lungo al ritorno 105 → ~85 ms |
| 1.6 | `content-visibility: auto` sulle sezioni di «Tutti i servizi»: fuori dallo schermo non si stilano né si impaginano. Verificato a pixel (differenze solo sub-pixel) | ricerca: risposta al tasto 128 → ~80 ms |
| 1.7 | Senza rete il codice di uno strumento può non arrivare: al posto dell'attesa infinita la cornice dice perché e offre «Riprova» (la Home resta in alto) | provato togliendo la rete: messaggio in italiano, «Riprova» apre lo strumento appena la rete torna |

Riferimento finale (banco, 3 giri): TBT prima visita **148 ms** (era 340), ritorno usabile **590 ms** (940), TBT
ritorno **42 ms** (189), nodi e ascoltatori trattenuti per ritorno **0** (5.155 e 974), memoria per ritorno
**4,5 KB** (101), primo tocco: pagina bloccata in totale **308 ms** (3.372), scaricamenti sincroni **0** (4).
Al limite restano due misure del primo tocco (strumento a schermo 376–427 ms per 400, blocco più lungo 140–172 ms
per 150): il blocco è il ricalcolo dello stile quando la home lascia il posto allo strumento, prima di qualunque
codice dello strumento (misurato: i blocchi di codice durano 4–22 ms l'uno). Lo toglie la fase 3 (sistema di stile).

Il banco è stato corretto in due punti: «home usabile» si registra nella pagina (aspettarla da fuori aggiungeva
~300 ms di latenza di Playwright con la CPU rallentata: misurato col codice di partenza, il ritorno era già 649 ms,
non 940), e le animazioni fuori vista contano anche i contenitori larghi zero con figli visibili. Poi altri due:
il primo tocco si registra anch'esso nella pagina, e la memoria è la pendenza tra il 10° e il 30° ritorno (con 10
ritorni pesavano 3 nodi e ~10 KB «per ritorno» che con 30 sparivano: cose che si riempiono una volta sola, non
perdite; un conteggio diretto degli oggetti su 30 ritorni non trova nessun nodo in più). Nella suite, l'attesa
«tutto in memoria» della prova senza rete passava subito (`waitForFunction` non aspetta una promessa): ora un aiuto
`finche()` in `test/lib.js` aspetta davvero, e la prova non fallisce più a caso.

### Fase 2 — Moduli ES e una build vera (il cuore della ristrutturazione)

Oggi il codice è un unico grande script diviso in 44 file che condividono 514 nomi globali, eseguito a pezzi da un
caricatore fatto in casa (`Later`, `LibPigre`, `pigro`, getter su `window`). La fase 2 lo trasforma in moduli ES con
dipendenze esplicite, raggruppati per dominio, compilati da esbuild con divisione automatica del codice per strumento.

Come si fa senza regressioni:

1. **Mappa delle dipendenze.** Uno script elenca per ogni file i nomi che definisce e quelli che usa (la stessa analisi
   del banco). Diventa la lista di `import`/`export` da scrivere: oggi è `tools/build/moduli-es.js`, che li scrive e li
   controlla.
2. **Dalle foglie al centro.** Si convertono prima i file che non dipendono da nessuno (dati, ZIP, QR, XlsxOut, XBRL,
   FattureKit, BilancioKit, PdfCrypt, FirmaKit), poi i motori condivisi (testo PDF, immagini, OCR), poi gli strumenti,
   per ultimo il nucleo. Durante la transizione un modulo ponte (`src/ponte.js`) espone su `window` i nomi non ancora
   convertiti: si riduce a ogni passo e alla fine sparisce.
3. **Un passo, una prova.** Dopo ogni gruppo di file: batteria mirata sugli strumenti toccati, banchi in `test/bench`
   con le stesse soglie, confronto a pixel. Il banco controlla che `codice.globali` e `codice.accoppiamenti` scendano e
   che il peso non salga.
4. **Caricamento per strumento.** Ogni strumento ha un file d'ingresso in `src/strumenti/<id>/` caricato con
   `import()` alla scelta dello strumento. esbuild produce i pezzi condivisi da solo (`splitting: true`). `Later`,
   `LibPigre`, `pigro` e i getter su `window` spariscono.
5. **Formattatore automatico** (Prettier, larghezza 160) applicato una volta a tutto `src` con la prova dell'albero
   sintattico identico, poi controllato in CI: lo stile del codice smette di essere una scelta di ogni giorno.
6. **Librerie esterne come dipendenze npm** (pdf-lib, JSZip, pdf.js, Tesseract, heic2any, forge, UTIF, fontkit,
   MapLibre, PMTiles) con versioni bloccate in `package-lock.json`, alle stesse versioni di oggi. `src/vendor.html` e
   `src/lazy.html` (5 MB di base64 dentro l'HTML) spariscono.
7. **Il file unico resta.** `dist/file360.html` si ottiene dagli stessi pezzi, messi in linea: chi lo usa senza rete
   non perde nulla.
8. **CSP senza impronte di codice.** Tutto il JavaScript è in file esterni: in `script-src` restano solo `'self'` e le
   poche impronte degli script di dati (JSON-LD) e dell'avvio del tema.
9. **Patch ai prototipi tolte.** `append` e `replaceChildren` che scartano `null` diventano un aiuto esplicito
   (`aggiungi(el, ...figli)`) usato nei punti che ne hanno bisogno; i punti si trovano con una ricerca e con una
   prova che fallisce se un `null` arriva al DOM.
10. **`innerHTML` solo dove serve davvero.** Le 20 occorrenze passano a un aiuto unico `html\`…\`` che compone con
   `textContent` e nodi; restano al massimo 5 casi documentati (SVG statici del marchio, contenuti già sanificati).

**Piano esecutivo** (dalla mappa delle dipendenze del 10/12: 43 file, 517 nomi di primo livello, 260 legami tra
file). Ogni passo si pubblica da solo, dopo la batteria:

| Passo | Cosa | Stato |
|---|---|---|
| 2.1 | `tools/build/dipendenze.js`: per ogni file i nomi definiti e quelli presi da altri file, e gli ostacoli ai moduli (assegnazioni a variabili altrui, usi di nomi altrui mentre un file si carica, ricerche dinamiche) | fatto |
| 2.2 | Le sei variabili riassegnate da più file (`GEN`, `CURRENT_TOOL`, `CURRENT_SUBJECT`, `CURRENT_INPUT`, `PASSA_INGRESSO`, `navHandler`) diventano campi di un solo oggetto `Stato`, con un codemod sull'albero sintattico (173 riferimenti, mai stringhe o commenti) | fatto: assegnazioni tra file 23 → 0 |
| 2.3 | Confini sui file: il codice rimandato cominciava a metà di `05-…` (solo il commento di `DocxOut`, spostato sopra `DocxOut`) e finiva a metà di `15-…`, ora diviso in `14b-fatture-elettroniche-interfaccia.js` e `15-anteprima-documento-attivo-progetti.js`. `confirmDlg` (finestra di conferma generica) passa al nucleo accanto a `modal`: il nucleo non esegue più tutto il codice rimandato solo per chiedere una conferma. Il registro esplicito degli strumenti va col passo 2.4, per toccarlo una volta sola | fatto |
| 2.4 | Ingressi asincroni: un solo `carica(nome)` (prima sopra `Later`, poi `import()`) al posto dei 41 `Later.all`/`Later.serve` sincroni e dei getter su `window` delle librerie; nessuna XHR sincrona | fatto: `const { X } = await carica('X')` è l'unica porta verso il codice rimandato (moduli e librerie), `Moduli.X` per gli usi facoltativi («se è già caricato»); registro degli strumenti dichiarativo (`avvio: 'startX'`, `opz`) al posto di 50 funzioni `start` lette come testo; la build aggiunge a ogni blocco i nomi che il programma chiede e si ferma se ne manca uno. Nomi del codice rimandato usati direttamente dal nucleo 73 → 0, `Later.all`/`Later.serve` fuori dal caricatore 41 → 0. Corretti strada facendo: il motore PDF si preparava con una lettura sincrona all'avvio e a ogni apertura di PDF (370 KB: la pagina restava ferma quanto il download), i file firmati .p7m e le cartelle trascinate funzionavano solo se il codice rimandato era già stato eseguito. Resta una lettura sincrona di riserva solo per i getter delle librerie (`PDFLib`, `JSZip`…): sparisce al passo 2.6 |
| 2.5 | Conversione automatica a moduli ES (`tools/build/moduli-es.js` scrive `export` e `import` dalla mappa) e build con esbuild: sul sito un pezzo per gruppo di strumenti caricato con `import()`, nel file unico gli stessi moduli in blocchi compressi registrati presso `carica`. Sparisce `Later`. I 14 usi di nomi altrui al caricamento diventano import da moduli già eseguiti (lo strumento lo verifica) | fatto: 50 file sono moduli ES (prima 0), nomi globali dell'app 0; `src/main.js` dichiara il nucleo (20 file), gli altri 30 arrivano con `carica()`. `tools/build/moduli-es.js` riscrive import/export ed è anche il controllo: nucleo che importa codice rimandato, ordine di esecuzione (simula quello reale dei moduli ES), nomi chiesti a `carica()` che nessuno esporta. `tools/build/bundle.js` (esbuild) fa il sito in moduli ES nativi minificati con nomi a impronta e `modulepreload`, e il file unico con lo stesso grafo: nucleo in chiaro, moduli rimandati compressi, un caricatore di 40 righe; la build si ferma su ogni import non definito. Prove e strumenti leggono l'app da `window.file360` (386 riferimenti riscritti da un codemod sull'albero sintattico). Le funzioni dei worker ricevono ciò che usano come parametri; costanti d'ambiente, icone e preparazione OCR in moduli foglia; la finestra ZIP importa motore e icone e si costruisce con esbuild. `LibPigre` e `pigro` restano solo per le librerie: spariscono con loro al passo 2.6. Misura: nomi globali 514 → 0, dipendenze implicite 347 → 0, impronte CSP 43 → 8, JavaScript all'avvio sul telefono 552 → 277 ms. La batteria ha trovato e fatto correggere due effetti dell'ordine dei moduli (recenti letti prima di `TOOLS`; moduli importati da un rimandato assenti da `Moduli`): il controllo dell'ordine ora conta anche i callback sincroni (`filter`, `map`…) |
| 2.6 | Librerie come dipendenze npm alle stesse versioni (pdf-lib, JSZip, pdf.js, Tesseract, heic2any, forge, UTIF, fontkit, MapLibre, PMTiles); `vendor.html` e `lazy.html` spariscono | fatto. **2.6a**: `package.json` alla radice con versioni esatte e `package-lock.json`; `build.py` prende le librerie da `node_modules` (confronto con la build precedente: blocchi identici byte per byte, unica differenza voluta la correzione di pdf.js `!document.hidden`, che la build applica e controlla); `vendor.html`, `lazy.html`, `src/vendor/mappa/*.js`, `jsqr` copiato e `tools/node/` tolti; i dati (lessico, caratteri del marchio) in `src/dati/`. **forge 1.3.1 → 1.4.4** (correzioni di sicurezza: firme RSA falsificabili, ricorsione ASN.1): firma PAdES verificata con `openssl cms -verify` e nel browser. **2.6b**: un solo ingresso, `await librerie('pdflib', …)` (`src/app/librerie.js`), che risolve con la libreria; `pronte()` e `disponibile()` per i controlli; i nomi importati sono legami espliciti che, se usati prima della preparazione, danno un errore chiaro invece di bloccare la pagina. Getter su `window` 6 → 0, scaricamenti sincroni 1 → 0; un nome di libreria sbagliato ferma la build. **Regola per gli strumenti** (`LIBRERIE_DEGLI_STRUMENTI` in `app/librerie.js`): pdf-lib, JSZip e pako sono pronte prima che il codice di uno strumento lavori un file, quindi lo strumento le può usare anche in funzioni sincrone. Le si aspetta quando arriva il file, non quando si disegna lo strumento: aspettarle al clic faceva comparire lo strumento dopo 127–135 ms (soglia 100, prova `perf`) e portava l'INP di «Apri strumento» a 440 ms; aspettandole al file, clic → strumento 56 ms e INP 248 ms (rif. 272). Si preparano appena lo strumento è a schermo (`warmLibs`); se non sono ancora pronte quando arriva il file, dopo 150 ms compare «Preparo lo strumento…». Gli altri ingressi che le usano (`carica.tutti`, le prove) le chiedono esplicitamente |
| 2.7a | Prettier 3.10 (larghezza 160, apici singoli, chiavi come scritte) su tutto `src`, controllato in CI e nella batteria. Prova che il programma non cambia: l'albero sintattico di ogni file è identico prima e dopo (`tools/build/ast-uguale.js`; ammesse solo le catene `a \|\| (b \|\| c)` e l'ordine dei flag delle regex). La prova ha già trovato un difetto di Prettier 3.3 (perdeva numeri negli array dentro i template): per questo la versione è fissata | fatto: `prettier` 3.10.2 esatto in `devDependencies`, regole nella chiave `prettier` di `package.json` (nessun file in più alla radice; HTML e CSS dentro i template non si toccano). `tools/build/formatta.js` formatta 73 file e lascia stare i 5 di dati (dizionario, confini, comuni, modello, caratteri), che anche le misure non contano più; `--controlla` gira in CI e nella batteria insieme a `moduli-es.js`, che ora scrive anch'esso codice formattato. Prove: alberi identici 78 su 78; il sito compilato prima e dopo è lo stesso codice (cambiano solo i nomi corti scelti dal minificatore in 11 blocchi su 87, +5 byte). Misure sul codice formattato: 142.500 righe, righe oltre 200 caratteri 4.623 → 669 (testi e tabelle), file più lungo `pro.js` 8.995 righe, file oltre 1.500 righe 30: è il lavoro di 2.7c e 2.9 |
| 2.7b | Piccole regole: `aggiungi()` al posto delle 2 patch ai prototipi, aiuto unico per l'HTML (innerHTML 20 → ≤ 5), CSP 9 → ≤ 3 impronte, superficie `window.file360` dichiarata (oggi espone tutti i nomi esportati) | fatto, con la regola «solo ciò che porta un beneficio misurabile». **CSP 9 → 2 impronte**: sul sito le librerie rimandate (pdf-lib, pdf.js, JSZip, Tesseract, pako, caratteri del marchio, mappa) non si scaricano più come testo da eseguire nella pagina ma partono come `<script src>` della stessa origine (`Blocchi.esegui`); restano solo la configurazione e l'apertura animata. Oltre alla CSP più stretta, il browser può conservare il codice già compilato delle librerie (con il testo eseguito nella pagina non lo fa). Il preriscaldamento nei momenti liberi scarica i file nella cache senza tenerne una copia in memoria. **Riviste e lasciate per scelta**: le 20 assegnazioni `innerHTML` (ognuna controllata: quelle con dati dei documenti passano da `esc()`, le altre sono SVG da numeri o testi fissi; un aiuto unico le avrebbe solo rinominate) e le 2 patch: quella del DOM (`append` & co. saltano `null`/`false`, 638 chiamate: sostituirle a mano rischia la parola «null» a schermo per un guadagno nullo) e quella di pdf-lib (serve a leggere i PDF cifrati con aggiornamenti incrementali; resta limitata ai documenti che apre `05`). Icone con un modello clonato al posto di `innerHTML`: misurato, 1 ms in tutta la home, non fatto. `window.file360` resta com'è: è la superficie delle prove, nessun dato in più per la pagina |
| 2.7c | File divisi per dominio (tabella «Dove va» qui sotto) con `tools/build/sposta.js`: i moduli scritti come IIFE (`const X = (() => {…})()`) diventano file propri, le dichiarazioni di primo livello vanno nelle cartelle `motori/`, `strumenti/`, `shell/`, `nucleo/`. Le righe si contano sul codice formattato: Prettier moltiplica le righe per 2,45 (57.500 → 141.000), quindi gli 800 righe compatte dell'obiettivo valgono circa 1.960 righe formattate; l'obiettivo diventa **≤ 1.500 righe formattate per file**, più severo dell'originale | fatto, in quattro passi, ognuno con la prova `node tools/build/ast-uguale.js --spostamenti` (le 580 istruzioni di primo livello sono le stesse prima e dopo, cambia solo il file in cui stanno; unica eccezione voluta l'elenco di `registraNucleo` in `main.js`). File di codice 72 → 137; i 26 file numerati hanno nomi che dicono cosa contengono (`08-modifica-pdf-editor-come.js` → `modifica.js`, `00-avvio.js` → `avvio.js`…); `pro.js` e `office.js` sono diventati le cartelle `src/pro/` (10 file) e `src/office/` (6 file). **Cartelle**: invece di `motori/`, `strumenti/`, `shell/` la cartella dice *come il codice si carica*, che è ciò che la build usa: `src/app/` nucleo e strumenti PDF preparati in sottofondo, `src/pro/` e `src/office/` servizi preparati in sottofondo, `src/*.js` strumenti a modulo proprio caricati all'apertura; l'elenco dei file lo dà un solo enumeratore (`tools/build/elenco.js`) usato da build, controllo dei moduli e misure. Il nucleo diviso per responsabilità (avvio, privacy, errori, lavori, archivio, marchio, elenco degli strumenti, pagine del sito, home, progetti, versioni) senza crescere: la mappa nome → modulo scritta nell'avvio contiene solo i nomi chiesti per nome (259 → 74 voci), codice d'avvio compresso 94 KB (obiettivo 95 ✔). Le note di rilascio (`VERSIONI`) sono un modulo foglia (`app/versioni.js`): l'ordine novità → scoperta non dipende più dai nomi dei file. **Restano 24 file oltre 1.500 righe e sono tutti una sola dichiarazione** (`startEdit` 7.027, `PDFACheck` 4.325, `FattureKit` 4.281, `DocxOut` 3.379, `startVendite` 3.049, `startForms` 2.941…): non si dividono spostando codice, è il lavoro della 2.9. Trovato e corretto durante il lavoro: `tools/icone.py` (in `test/all.py`) guardava file da cui le icone erano già state spostate e passava a vuoto («0 usate, 0 nel set»); ora legge `app/icone.js` e tutto `src`, e fallisce se uno dei due elenchi è vuoto. **Visita di ritorno sul telefono**: con 86 moduli in sottofondo invece di 41, chiederli tutti insieme (modulepreload) faceva compilare al browser i file già nella cache in un solo blocco lungo (140 ms, TBT 154 ms contro 92 di main). Ora si chiedono 8 passi davanti al modulo che si esegue, e quelli degli strumenti a gruppi di 8 nei momenti liberi: telefono, ritorno: blocco più lungo 77 ms e TBT 42 ms (rif. 72 e 41), home usabile 597 → 493 ms; telefono, prima visita: TBT 73 → 19 ms; computer: home usabile 317 → 208 ms, nessun blocco lungo; scaricati nei primi secondi 1.447 → 463 KB. Il tempo «JavaScript» nella finestra di misura sale (278 → 382 ms alla prima visita) perché la compilazione dei moduli ora è contata come JavaScript e non più dentro un blocco unico: il lavoro sul processo principale (JavaScript + stile) è lo stesso, ma in pezzi brevi |
| 2.9 | Le grandi chiusure per strumento (`startEdit` 7.000 righe formattate, `startForms` 2.900, `startRedact` 1.700, `Rete`, `PDFACheck`): solo il 4–7 % delle loro funzioni interne è indipendente dallo stato (misurato con `eslint-scope`), quindi non si dividono in modo meccanico. Si dividono una alla volta passando a uno stato esplicito dello strumento (`ctx`), con il banco dello strumento (`edit_bench`, `scanedit_bench`, `tools_bench`, `pii_bench`) invariato a ogni passo | fatto, in tre passi, ognuno con una prova che il programma non cambia. **2.9a** build e controlli per le parti: `bundle.js` e `moduli-es.js` riconoscono un modulo diviso (i nomi che esporta solo per le sue parti restano fuori dalla mappa di `carica`). **2.9b** i moduli scritti come IIFE sciolti al primo livello (`tools/build/dividi.js sciogli`, prova: alberi identici) e divisi per sezione: `PDFACheck`, `ScanEdit`, `Telefono`, `Rete`, `PT`, `Contratti`, `FattureKit`, `DocxOut`, `Flow`, `ApriVisore`, `Compiti`, `PDFA`, `Vendite`, `Mappa`, `BilAnalisi`. **2.9c** le chiusure chiamate a ogni apertura (`startEdit`, `startForms`, `startRedact`, `startContratto`, `startVendite`, `startDividiZip`, il controllo della verifica PDF/A, la finestra Cartella ZIP) e i motori dei worker (`makeScanKit`, `makeOCRLayout`) con `tools/build/chiusura.js`: le funzioni vanno in fabbriche per sezione chiamate all'inizio di ogni apertura (ogni apertura ha ancora le sue funzioni), i nomi usati da più file in uno stato esplicito che nasce da un letterale con tutti i campi (`app/modifica/stato.js`…): V8 lo tiene in modalità veloce, mentre 400 campi aggiunti uno alla volta lo rendevano un dizionario 8 volte più lento da leggere (misurato). La prova di `chiusura.js` è indipendente dalla trasformazione: toglie i collegamenti e confronta gli alberi sintattici annotati con il punto in cui si risolve ogni nome (`startEdit`: 137 istruzioni e 214 funzioni identiche). I quattro blocchi di `makeOCRLayout` non usano nulla della chiusura e sono diventati fabbriche esportate, senza stato. I worker ricevono il motore come testo con le parti davanti (`sorgenteScanKit()`, `sorgenteOCRLayout()`), verificato nei worker di Chromium sul file unico e sul sito minificato. Misura: file oltre 1.500 righe 24 → 0 (il più lungo `pro/letture.js`, 1.481), file di codice 134 → 217; banchi `edit`, `scanedit`, `tools`, `pii`, `robust`, `contratti`, `tabelle` identici al riferimento a ogni passo, tempi dei motori di Migliora e dell'analisi OCR uguali (entro il rumore). Batteria completa verde (131 prove ui, 310 di testo sporco, suite e banchi). Il «blocco più lungo» sul computer all'avvio è segnalato a volte oltre i 50 ms anche su `main`: è la valutazione di pdf.js (file identico nelle due build, 43–59 ms) che supera la soglia o no a seconda del giro; con 9 giri per due serie alternate: `main` 0 e 54 ms, questa build 0 e 0 ms |
| 2.8 | Nucleo leggero: la home esegue solo ciò che le serve. Oggi il nucleo è di 20 file (1.150 KB minificati, 30 % usato dalla home): motore di testo PDF, analisi della pagina, lavoro anticipato, impaginazione e anteprima diventano rimandati, caricati con lo strumento o in sottofondo; restano nel nucleo avvio, icone, home, ricerca, novità e scoperta | fatto: codice d'avvio 1.150 → 273 KB (375 → 93 KB compressi), nucleo 20 → 15 file, moduli rimandati 30 → 58; usato dalla home 29,6 → 51,4 %. Ogni parte uscita dal nucleo lascia una facciata con la stessa interfaccia (Cloud, Attività, Novità, Pubblicità, Progetti, Privacy, Installa) e il corpo arriva con `carica()`; pako sul sito diventa una libreria rimandata. Il sottofondo carica prima la base degli strumenti più usati (Unisci, Comprimi, Dividi, Ruota) e solo dopo i motori grandi; Comprimi, Ruota e Dividi per documento chiedono OCR e Pipeline solo quando li usano: primo clic → strumento 50–80 ms (prima 141). Telefono, prima visita: home usabile 3.741 → 2.401 ms (obiettivo 2.500 raggiunto). Il 70 % di copertura non è raggiunto in questa fase: ciò che resta inutilizzato all'avvio è il cuore condiviso degli strumenti (apertura dello strumento, flusso dei file, spiegazione degli errori, pannello dei lavori, finestre), il percorso più usato e più delicato; spezzarlo ancora costerebbe attese al primo clic. Passa alla fase 3 («home leggera»), dove la home costruita vicino allo schermo e lo stile per strumento tolgono il resto |

**Criterio d'uscita:** moduli ES 100 %, globali ≤ 10, accoppiamenti 0, nessun file oltre 1.500 righe formattate (2.7c e 2.9), codice principale
≤ 300 KB (95 KB compressi), impronte CSP ≤ 3. La copertura del JS all'avvio ≥ 70 % passa alla fase 3 (vedi 2.8).

**Fase 2 chiusa (10/12/2026)**, con il banco di misura: moduli ES 100 %, nomi globali 0, dipendenze implicite 0, file oltre
1.500 righe 0 (il più lungo 1.481), codice d'avvio 277 KB (94 KB compressi), impronte CSP 2. Restano fuori dal criterio e passano avanti: righe
oltre 200 caratteri 670 (testi e tabelle; obiettivo 300) e la copertura all'avvio (fase 3).

### Fase 3 — Un solo sistema di stile e una home leggera

Oggi convivono `style.css` (il sistema storico, 5.000+ regole) e `ds.css` (il sistema visivo nuovo), con `ds-hue.css`
che corregge il primo con il secondo. Il browser li valuta tutti a ogni cambiamento: è questo il costo maggiore della
reattività misurata.

1. **Strati CSS** (`@layer reset, token, base, componenti, strumenti, utilita`): l'ordine delle precedenze è scritto,
   non conquistato con `!important` o con selettori sempre più lunghi.
2. **Migrazione per componente.** Ogni regola di `style.css` va nel componente di `ds.css` che la usa o viene tolta
   se non si applica più a nulla (la copertura CSS e `tools/cssgrep.py` lo dicono). Un componente alla volta, con
   confronto a pixel di tutte le schermate di `test/shots_ds.js`.
3. **Stile per strumento** caricato con lo strumento (come il codice in fase 2): la home non paga lo stile di 49
   strumenti.
4. **`:has` sostituiti da stati espliciti** (attributi `data-stato` messi dal codice) dove il selettore fa ricalcolare
   grandi parti della pagina; restano solo dove il costo è nullo.
5. **Icone in uno sprite** (`<symbol>` + `<use>`): ogni icona costa 2 nodi invece di 10-30.
6. **Home più leggera**: le sezioni fuori vista con `content-visibility: auto` e dimensione intrinseca, le anteprime
   «Come funziona» costruite quando arrivano vicino allo schermo. Aspetto e animazioni identici.
7. **CSS fuori dal JS**: i 6 KB di stile scritti nelle stringhe JavaScript passano nei file CSS dei componenti.

**Criterio d'uscita (originale, rivisto il 17/12/2026: vedi sotto):** un solo sistema, ≤ 2.200 regole, ≤ 10 `:has`, ≤ 10 `!important`, 0 selettori ripetuti, stile
dell'avvio ≤ 38 KB compressi, ricalcolo dello stile in ricerca ≤ 80 ms e al ritorno home ≤ 120 ms sul telefono.

**Esito al 17/12/2026: fase chiusa con l'obiettivo rivisto** (scelta di Giulio, 17/12: «si rivede l'obiettivo, non il
prodotto»). Fatti 3.1, 3.3, 3.4, 3.6, 3.7; 3.5 provato e tolto perché peggiorava il tempo di stile; 3.2 fatta fin dove
l'aspetto non cambia. Criterio rivisto (i valori raggiunti, che la batteria e le misure non lasciano peggiorare):
4.716 regole (5.259 alla partenza, contate allo stesso modo), 30 `:has`, 97 `!important`, 133 selettori ripetuti, stile
dell'avvio 66 KB compressi (65 prima dello spazio di lavoro), due livelli (`legacy` sotto, `ds` sopra) con lo storico che può solo calare; stile e
JavaScript all'avvio e in ricerca pari o migliori della partenza sulla stessa macchina. I tempi di stile del criterio
originale (ricerca ≤ 80 ms, ritorno home ≤ 120 ms sul telefono) restano obiettivi aperti nelle misure.
Perché il criterio originale non si raggiunge senza cambiare il prodotto: registrando quali regole usa l'intera batteria
di test, anche togliendo tutte quelle mai usate si resterebbe sopra le 3.000, e fra quelle mai usate ci sono stati veri
(pulsante «in caricamento», campo con errore). Lo stile storico che passa nel sistema nuovo senza cambiare la cascata è
solo il 10% (il resto si sovrappone a regole del sistema nuovo). Un solo sistema e ≤ 2.200 regole chiedono di riscrivere
a mano i componenti, con differenze visibili.

| Passo | Cosa | Stato |
|---|---|---|
| 3.0 | Pulizia senza effetti: via le dichiarazioni che la cascata batte sempre (`tools/build/css-ombre.py`: storico battuto dal design system sullo stesso selettore, ripetute nello stesso file); la batteria controlla che non tornino | fatto (16/12/2026): 613 dichiarazioni e 150 regole in meno, stile pubblicato 510 → 495 KB, selettori ripetuti tra i due sistemi 255 → 198; stile calcolato identico su 75 schermate (home e 24 strumenti, computer, telefono, tema scuro) |
| — | Banco di confronto: `test/stile_uguale.js` (stile calcolato di ogni elemento, anche `::before`/`::after`, prima e dopo) | fatto: due giri della stessa build differiscono solo dove la pagina è ancora al lavoro (Compila che cerca campi, margini della pagina in Firme); il resto deve risultare identico |
| 3.1 | Strati CSS espliciti | fatto (17/12/2026): `@layer legacy, ds;` in testa al foglio; storico, design system, pagine informative, mappa e stili scritti dal codice (`nelLivello()`) stanno ciascuno nel suo strato, e l'ordine delle precedenze è scritto. Restano due strati e non sei: gli altri nomi arrivano con la 3.2. Costo misurato: ~30 ms di stile all'avvio sul computer, recuperati dalla 3.3 |
| 3.2 | Migrazione per componente (un componente alla volta, con `stile_uguale` e `pixdiff` prima e dopo) | in parte (17/12/2026): via le regole che non si applicano a nulla (`tools/build/css-morte.py`), secondo giro di `css-ombre`, regole doppie unite (`tools/build/css-unisci.py`: stesso selettore o stesse dichiarazioni, 394 regole), 166 regole storiche passate nel livello «ds» dove la cascata non cambia (`tools/build/css-storico.py`); la batteria controlla morte, ombre e doppie. 5.259 → 4.716 regole. Il contatore delle misure contava anche i blocchi `@media`/`@layer` come regole: corretto. La fusione in un solo sistema resta da fare a mano |
| 3.3 | Stile per strumento caricato con lo strumento | fatto (17/12/2026): `tools/build/css-strumenti.py` sposta in `src/stile/moduli/` le 2.008 regole usate da un solo modulo rimandato (68 file); il modulo le consegna e la pagina le mette tutte insieme in un solo foglio, quando un modulo si usa, al primo tocco o alla fine del sottofondo (un foglio per modulo costava ~100 ms di stile all'avvio sul computer). Stile dell'avvio 495 → 307 KB (96 → 65 KB compressi) |
| 3.4 | `:has` sostituiti da stati espliciti (99 → ≤ 10) | fatto (17/12/2026): 99 → 34. `tools/build/css-has.py` riscrive il CSS e la tabella di `src/app/stati.js` (attributo `data-ha`, aggiornato da un osservatore che guarda solo ciò che cambia); la batteria controlla che non tornino. Restano i `:has` sugli stati dell'utente (`:hover`, `:focus`…) e quelli della home a orbita: con gli stati le animazioni dell'orbita uscivano dal compositore (~250 ricalcoli in 5 s a riposo invece di 0) |
| 3.5 | Icone in uno sprite | provato e tolto (17/12/2026): con `<symbol>` + `<use>` la home ha 300 nodi in meno, ma il browser calcola lo stile anche delle copie dentro ogni `<use>`, e il tempo di stile all'avvio è salito di ~50 ms sul computer. Le icone restano disegni in linea |
| 3.6 | Home più leggera (`content-visibility`) | fatto (17/12/2026): gruppi dell'orbita e schede avevano già `content-visibility: auto`; l'anteprima «Come funziona» del riquadro di lavoro (56 nodi) si costruisce la prima volta che il riquadro si vede (ResizeObserver: prima del disegno), non all'avvio |
| 3.7 | CSS fuori dal JS (6 KB) | fatto (17/12/2026): lo stile della promozione e dell'attesa è in `src/stile/promo.css` e `attesa.css`, importato come testo (esbuild); CSS nelle stringhe JS 6 → 0 KB |

### Fase 4 — Un repository ordinato

1. **Documenti in `docs/`**, divisi in `docs/progetti/` (CONTRATTI, PASSA, RETE, VENDITE, RILEVATORE-AI,
   SEGNALAZIONI, ANALISI-STUDIO), `docs/revisioni/` (REVISIONE-*), `docs/valutazioni/` (VALUTAZIONE*, STRESS-TEST).
   Alla radice resta solo `README.md`. I collegamenti nei commenti del codice si aggiornano insieme.
2. **Netlify tolto**: `netlify.toml`, `NETLIFY.md`, `netlify/functions/` e la dipendenza `@netlify/blobs`. Il cuore del
   servizio di appuntamento (`api/_rete-core.mjs`), che Vercel usa, diventa `api/_rete-core.mjs`; le prove locali
   (`test/rete_server.mjs`) usano il magazzino in memoria invece di quello di Netlify.
3. **Tessere della mappa fuori da git** (1,8 GB, il 93 % del repository): vedi le decisioni in fondo.
4. **La build pubblicata** resta in `sito/` finché la regola «pubblico da main, cartella sito/» resta in vigore; vedi
   le decisioni in fondo.
5. **Radice con ≤ 8 file**: `README.md`, `build.py`, `package.json`, `package-lock.json`, `vercel.json`, `.gitignore`,
   `.editorconfig`, e la cartella `.github/`. `docs/cloud.example.json` va in `docs/`, `orig/` esce dal repository (resta
   nella storia di git).
6. **Pulizia della storia** (opzionale, solo con il tuo via libera esplicito): `git filter-repo` per togliere dalla
   storia le vecchie tessere e le vecchie build. Riscrive la storia: tutti i cloni vanno rifatti.

**Criterio d'uscita:** repository tracciato ≤ 130 MB, mappa in git 0, file alla radice ≤ 8, documenti alla radice 1,
resti di Netlify 0.

| Passo | Cosa | Stato |
|---|---|---|
| 4.1 | Documenti in `docs/progetti/`, `docs/revisioni/`, `docs/valutazioni/`; riferimenti nel codice, nelle prove e negli strumenti aggiornati | fatto (16/12/2026): documenti alla radice 16 → 1 |
| 4.2 | Netlify tolto: `netlify.toml`, `NETLIFY.md`, `netlify/functions/`, `@netlify/blobs`; il cuore del servizio è `api/_rete-core.mjs`; il server delle prove usa il magazzino in memoria; la build si chiama `python3 build.py --sito` e scrive `dist/sito/` | fatto (16/12/2026): resti di Netlify 4 → 0 |
| 4.3 | Tessere della mappa fuori da git | fatto (17/12/2026), decisione A4: i 715 file della mappa (tessere e indirizzi per provincia, 1.787 MB) sono i file della release di GitHub `mappa-2026-12`, gratuita e senza limiti di spazio o di traffico. In git resta l'elenco `dati/mappa/mappa.json` (nome, byte e SHA-256 di ogni file, configurazione delle province), da cui la build scrive la pagina: la pagina è la stessa con o senza i file sul disco (verificato: `OFFICINA_MAPPA` identica a quella pubblicata). `tools/mappa.mjs` scarica, controlla, elenca e carica; Vercel esegue `node tools/mappa.mjs scarica sito/mappa` come comando di build e, se un file non arriva o ha un'impronta diversa, la build fallisce e resta online la versione precedente. La release l'ha creata il controllo `.github/workflows/mappa.yml` dai file del commit bf5608c. La batteria scarica la mappa come primo passo (in locale la prende da `sito/mappa` se c'è già), `verifica_live.py` controlla 30 file della mappa a caso. Mappa in git 1.827 → 0 MB, repository tracciato 1.949 → 122 MB |
| 4.4 | Build pubblicata in `sito/` | **rivisto il 17/12/2026 (valutazione, gruppo 4.1 approvato da Giulio): B2 senza token.** `sito/` esce da git; Vercel compila lo stesso commit (`tools/vercel-build.sh`, pacchetti Python fissati in `tools/requisiti-build.txt`) e pubblica `dist/sito`; `vercel.json` resta in git e `--controlla` fa fallire la build se non ha la CSP di quella build; `verifica_live.py` confronta il sito servito con `dist/sito` compilato in locale (build riproducibile, verificata byte per byte). Prima: decisione B1: `sito/` resta la cartella pubblicata da `main`, ora senza la mappa (~46 MB). Si può guardare ogni pubblicazione come un commit e `verifica_live.py` la confronta byte per byte; B2 toglierebbe 46 MB in cambio di un token di Vercel nei segreti di GitHub e di una pubblicazione non più visibile in git |
| 4.5 | Radice ordinata: `docs/cloud.example.json`, `orig/` fuori dal repository (resta nella storia), `.editorconfig` | fatto (16/12/2026): file alla radice 23 → 7 |
| 4.6 | Pulizia della storia | non fatta, per scelta (decisione C, 17/12/2026): la storia serve ancora. È l'unica copia di `orig/Officina-PDF.html` (uscito dal repository in 4.5 proprio perché «resta nella storia») e la copia di riserva dei dati della release; i commit sono citati in questo documento, nelle PR e nel ramo `registro-segnalazioni` (mai unito a `main`); riscriverla obbliga a rifare ogni clone, compresi quelli dei lavori in corso in parallelo. Il guadagno sarebbe solo il peso del primo clone (1,9 GB): la CI scarica solo l'ultimo commit (oggi 122 MB) e in locale `git clone --filter=blob:none` scarica solo i file dei commit che si aprono |

**Fase 4 chiusa (17/12/2026)**: repository tracciato 122 MB (obiettivo ≤ 130), mappa in git 0, file alla radice 7,
documenti alla radice 1, resti di Netlify 0.

## Strategia elemento per elemento

Per ogni elemento del repository: cosa è oggi, dove va, in quale fase, e la prova che il lavoro è fatto. «Banchi
invariati» vuol dire che il banco indicato dà gli stessi risultati, con le stesse soglie, prima e dopo.

### La forma di arrivo del codice

Alla fine della fase 2 `src/` ha questa forma. Ogni cartella ha un compito solo e dipende solo da quelle sopra di lei
nell'elenco (il nucleo non importa nulla dagli strumenti; un motore non importa nulla dall'interfaccia).

```
src/
  dati/        dati di riferimento (comuni, coordinate, certificatori, misure dei caratteri, modello del rilevatore)
  nucleo/      ambiente, DOM, icone, avvisi, attese, errori, file, visore, archivio locale, impronta, marchio
  motori/      il lavoro sui documenti, senza interfaccia: testo PDF, immagini, OCR, PDF/A, firme, XBRL,
               fatture, bilancio, Office, ZIP, QR, dati personali, tipo di documento
  servizi/     ciò che vive oltre uno strumento: rete dello studio, Passa file, telefono, cloud, progetti,
               ricette, attività, compiti, segnalazioni
  shell/       registro degli strumenti, indirizzi, menu, preferiti, palette dei comandi, novità, scoperta,
               installazione, scorciatoie
  home/        la home Orbita e le sue illustrazioni
  strumenti/   una cartella per strumento: interfaccia e stile, caricati solo quando lo strumento si apre
  stile/       token, base, componenti (un solo sistema, a strati)
  pagine/      modelli HTML (testa, corpo, coda)
  main.js      l'ingresso: nucleo, shell, home; tutto il resto con import()
```

Regole controllate dal banco: nessun file oltre 800 righe, righe oltre 200 caratteri sotto quota 300 (un formattatore
automatico, Prettier, sistema il codice scritto a mano; i dati passano in JSON), nessun nome globale, nessuna
dipendenza che rompa l'ordine di caricamento (`node tools/build/moduli-es.js`, anche in CI).

### `src/app/` — il codice principale di oggi (25 file, 45.000 righe)

> Stato dopo la 2.7c: le tabelle qui sotto sono il piano di partenza, con i nomi di allora. Com'è andata (nomi nuovi, cartelle per modo di caricamento, cosa resta alla 2.9) è nella riga 2.7c della tabella della fase 2.

| File (righe) | Cosa contiene oggi | Dove va | Fase | Prova che è fatto |
|---|---|---|---|---|
| `00-avvio.js` (2.287) | librerie su richiesta (`pigro`, `LibPigre`), `Later`, pdf.js, ambiente, icone, aiuti DOM, intervalli di pagine, avvisi, attese e coda, Centro privacy, errori spiegati, riparazione PDF, tempo rimanente, titolo e notifiche, finestre, download, nomi dai contenuti, caricamento file, coordinate, caratteri, rendering, griglia ordinabile, visore, pannelli, archivio IndexedDB, impronta SHA-256, marchio | `nucleo/` in 18 file (uno per sezione); `Later`/`LibPigre`/`pigro` tolti (fase 2), XHR sincrone tolte (fase 1) | 1, 2 | `codice.xhr_sincrone = 0`, `codice.getter_su_window = 0`, `codice.patch_prototipi = 0`; `test/suite/ui.test.js`, `apri.test.js` verdi |
| `01-motore-testo-pdf.js` (2.768) | motore del testo PDF; testi SEO; shell (registro, instradamento, home, zona di rilascio); famiglie; indirizzi; menu; primo avvio | `motori/testo-pdf/` (3 file), `shell/` (registro, instradamento, seo, famiglie, menu, primo-avvio) | 2 | `test/bench/shared_read_bench.js` invariato; home prerenderizzata riusata (fase 1.5) |
| `02-preferiti-recenti-e-command.js` (2.834) | preferiti, recenti, palette dei comandi; immagini (decodifica, HEIC); Immagini in PDF; Unisci, Dividi, Comprimi, Ruota, Ordina, Numerazione; griglia delle pagine; anteprima grande; pre-elaborazione OCR | `shell/preferiti.js`, `shell/palette.js`; `motori/immagini/`; `strumenti/{immagini-in-pdf,unisci,dividi,comprimi,ruota,ordina,numera}/`; `nucleo/griglia-pagine.js`; `motori/ocr/pre.js` | 2 | `tools_bench.js` e `robust_bench.js` invariati; `test/suite/search.test.js` verde |
| `02b-installa.js` (134) | installazione come app | `shell/installa.js` | 2 | `test/suite/installa.test.js`, `pwa.test.js` |
| `03-analisi-della-pagina-per.js` (2.824) | regioni della scansione, calcoli sulle immagini, correttore italiano, misura della formattazione, OCR·Oscura, passaggio al motore, worker, verso delle pagine, motore di lettura condiviso | `motori/ocr/` (analisi, regioni, calcoli, correttore, formattazione, passaggio, worker, verso, lettore) | 2 | `ocr_bench.js`, `scan_bench.js`, `ocr_e2e.js`, `lingue_bench.js` invariati |
| `04-lavoro-anticipato.js` (2.608) | lavoro anticipato, revisione rapida, più file insieme, Oscura (rettangoli), PiiKit, tipo di documento, riconoscimento al caricamento, Rapporti, DocFields, Estrai i dati, PDF in immagini | `motori/{pii,tipo-documento,docfields,rapporti}/`, `servizi/anticipo.js`, `strumenti/{estrai-dati,pdf-in-immagini}/` | 2 | `pii_bench.js` invariato (nessun dato sfuggito in più) |
| `05-impaginazione-tutte-le-pagine.js` (2.366) | Impaginazione, PdfCrypt (proteggi/sblocca), Prepara il file, Oscura, Word dal testo | `motori/{impaginazione,pdfcrypt}/`, `strumenti/{impagina,proteggi,prepara,oscura,pdf-in-word}/` | 2 | `tools_bench.js`, `office_bench.js`, `pii_bench.js` |
| `06-migliora-scansioni-e-foto.js` (1.196) | Migliora scansioni, cursore prima/dopo, confronto pagina per pagina | `strumenti/migliora/`, `nucleo/prima-dopo.js` | 2 | `scan_bench.js`, confronto a pixel |
| `07-confronta-pdf-due-o.js` (2.206) | Confronta PDF | `motori/confronto/` + `strumenti/confronta/` | 2 | `tools_bench.js` |
| `08-modifica-pdf-editor-come.js` (2.857) | Modifica PDF (editor come Word) | `strumenti/modifica/` divisa in testo, scansioni, tabelle, oggetti, livelli, annulla | 2 | `edit_bench.js`, `scanedit_bench.js` invariati |
| `09-verifica-pdf-a-iso.js` (2.063) | Verifica PDF/A | `motori/pdfa/verifica/` + `strumenti/verifica-pdfa/` | 2 | `tools_bench.js` e `test/stress/stress.js` (corpus PDF/A) invariati |
| `10-conversione-pdf-a-1b.js` (2.351) | Conversione PDF/A, FillKit, Compila con memoria, Moduli compilabili | `motori/pdfa/conversione/`, `motori/fillkit/`, `strumenti/{pdf-in-pdfa,compila}/` | 2 | conversioni del corpus stress invariate |
| `11-campi-gia-presenti-nel.js` (2.360) | campi AcroForm, FirmaKit, firme e P7M, XbrlTax | `motori/firme/`, `motori/xbrl/tax.js`, `strumenti/{firme,compila}/` | 2 | `test/suite/firme.test.js`, stress firme |
| `12-xbrlkit-dal-file-xbrl.js` (2.486, 365 KB) | XbrlKit, XbrlPdf, XBRL in PDF, XlsxOut, PDF in Excel, BilancioKit, dati di riferimento | `motori/xbrl/`, `motori/xlsx-out.js`, `motori/bilancio/kit.js`, `dati/bilancio.json`, `strumenti/{xbrl-in-pdf,pdf-in-excel}/` | 2 | `tabelle_bench.js`; righe oltre 200 caratteri del file → 0 (i dati vanno in JSON) |
| `13-analisi-di-bilancio-il.js` (2.189) | motore, valutazione, diagnosi, spiegazioni, interfaccia e relazione dell'analisi di bilancio | `motori/bilancio/` (motore, valutazione, diagnosi, spiegazioni, relazione) + `strumenti/analisi-bilancio/` | 2 | `tools_bench.js` e `perf_bench.js` (bilancio) invariati, risultati identici al centesimo |
| `14-fatturekit-il-motore-di.js` (2.655) | FattureKit (Fatture XML v2.5) | `motori/fatture/` (lettura, controlli, impaginazione, esportazioni) | 2 | `tools_bench.js` fatture, stress `corpus2` XML |
| `14b-fatture-elettroniche-interfaccia.js` (489) + `15-anteprima-documento-attivo-progetti.js` (2.103), divisi al confine del codice rimandato (passo 2.3) | interfaccia Fatture XML, anteprima risultati, spazi pubblicitari e contatore, Promo (scene «Come funziona»), Loader, Flow, Progetti, Ricette | `strumenti/fatture/`, `nucleo/anteprima.js`, `servizi/{contatore,progetti,ricette,flow}.js`, `home/promo.js`, `nucleo/loader.js` | 1 (animazioni), 2 | `memoria.*` a 0 (fase 1); `codice.animate_infinite = 0` |
| `16-firma-digitale-pades-con.js` (775) | firma PAdES, Cloud, Attività | `motori/firme/pades.js`, `servizi/{cloud,attivita}.js` | 2 | `firme.test.js` |
| `17-novita.js` (218) | Novità e cronologia | `shell/novita.js` (+ `dati/novita.json`) | 2 | `novita.test.js` |
| `17b-scoperta.js` (307) | Scoperta delle funzioni | `shell/scoperta.js` | 1 (ascoltatori), 2 | `scoperta.test.js` |
| `18-orbita.js` (377) | home Orbita | `home/orbita.js` | 1, 3 | `dom.nodi_home`, `interazioni.*` |
| `19-orbita-ill.js` (58, righe lunghissime) | 49 illustrazioni dei servizi | `home/illustrazioni/` come SVG in uno sprite, caricato quando la sezione si avvicina | 3 | `dom.svg_home`; confronto a pixel della home |
| `20-segnalazioni.js` (9) | pagina delle segnalazioni (ingresso) | `strumenti/segnalazioni/` | 2 | `segnala.test.js` |
| `21-compiti.js` (9) | ingresso dei Compiti | `strumenti/compiti/` | 2 | `ui.test.js`, `scoperta.test.js` |
| `22-apri.js` (783) | visore «Apri con file360» | `strumenti/apri/` | 2 | `apri.test.js`, `cartella.test.js` |

### `src/*.js` — moduli degli strumenti fuori da `src/app` (18 file)

Questi file sono già separati per strumento: la conversione è più semplice (meno nomi condivisi).

| File (righe) | Cosa contiene | Dove va | Fase | Prova |
|---|---|---|---|---|
| `pro.js` (3.110, 304 KB) | QR, QR SEPA, conteggio parole, pagine miste, testo delle scansioni, estratto conto, F24, dichiarazioni, visure, esami, Dividi per documento, timbri, copia conforme, misure in scala, tesi, immagine in SVG | `motori/{qr,sepa,letture/{estratto-conto,f24,dichiarazioni,visure,esami}}/`, `strumenti/{qr-sepa,conta-parole,dividi-per-documento,copia-conforme,misure,tesi,svg,…}/` (circa 15 file) | 2 | `test/suite/pro.test.js`, `tools_bench.js` invariati |
| `office.js` (1.926) | tag di accessibilità, Word/Excel/testo/PowerPoint in PDF, Filigrana, PDF in testo e PowerPoint, Commenti | `motori/office/` (tag, docx, xlsx, testo, pptx, conversione), `strumenti/{office-in-pdf,filigrana,pdf-in-testo,pdf-in-powerpoint,commenti}/` | 2 | `office_bench.js`, `ppt_bench.js` |
| `rete.js` (1.649) | Rete dello studio, chat, Mostra lo schermo | `servizi/rete/` (identità, segnali, WebRTC, coda, chat, schermo) | 2 | `rete.test.js`, `schermo.test.js`, `test/rete_*.test.mjs`, `rete_stress.js` |
| `vendite.js` (1.122) | Analisi delle vendite | `strumenti/vendite/` (motore e interfaccia separati) | 2 | `vendite_bench.js` |
| `contratti.js` (1.385) | Contratti di locazione e comodato | `motori/contratti/` + `strumenti/contratti/` | 2 | `contratti_bench.js`, `contratti_ux.js` |
| `telefono.js` (979) | Dal telefono (scanner, fotocamera, firma) | `servizi/telefono/` | 2 | `telefono.test.js` |
| `passa.js` (624) | Passa file | `servizi/passa/` | 2 | `passa_bench.js` |
| `compiti.js` (587) | Compiti | `strumenti/compiti/` | 2 | `ui.test.js`, `rete.test.js` (sincronizzazione) |
| `mappa.js` (506) | mappa stradale | `strumenti/vendite/mappa.js` | 2, 4 | `vendite_bench.js` (fluidità della mappa ≤ 100 ms) |
| `rilevaai.js` (533) | Rilevatore di testo AI | `strumenti/rileva-ai/` | 2 | `rilevaai_bench.js` (stessi punteggi) |
| `autentica.js` (431) | Verifica di autenticità | `strumenti/autentica/` | 2 | `incassi_autentica_bench.js` |
| `incassi.js` (349) | Incassi e pagamenti | `strumenti/incassi/` | 2 | `incassi_autentica_bench.js` |
| `leggicontratto.js` (320) | Analisi di un contratto ricevuto | `strumenti/leggi-contratto/` | 2 | `leggicontratto_bench.js` |
| `segnala.js` (238) | Segnalazioni e idee | `servizi/segnala.js` | 2 | `segnala.test.js` |
| `ux.js` (236) | scorciatoie, sfondo, apertura animata | `shell/scorciatoie.js`, `home/sfondo.js`, `home/apertura.js` | 2 | `tastodestro.test.js`, confronto a pixel |
| `zipdivisa.js` (466), `zipcifra.js` (188) | motore ZIP | `motori/zip/` | 2 | `zip.test.js`, stress `zip-*` |
| `zipstrumento.js` (531) | strumento ZIP | `strumenti/zip/` | 2 | `zip.test.js` |

### Dati, stile, HTML e librerie in `src/`

| Elemento | Oggi | Dove va | Fase | Prova |
|---|---|---|---|---|
| `comuni-it.js` (242 KB), `geo-it.js` (427 KB) | dati come JavaScript | `src/dati/*.json`, caricati con `import()` dal motore che li usa | 2 | copertura JS all'avvio ≥ 70 % |
| `rilevaai-modello.js` (450 KB) | modello statistico come JS | `src/dati/rilevaai-modello.json` | 2 | `rilevaai_bench.js` |
| `tsl-it.json`, `stdfonts.json` | dati incorporati come blocchi base64 | `src/dati/`, file statici del sito con impronta nel nome, letti con `fetch` | 2 | `peso.blocchi_rimandati` scende; firme e PDF/A invariati |
| `style.css` (339 KB) | il sistema di stile storico | migrato in `stile/componenti/` e `strumenti/*/stile.css`, poi tolto | 3 | `stile.sistemi = 1` |
| `ds.css` (342 KB) | il sistema visivo nuovo | `stile/` a strati: `token.css`, `base.css`, `componenti/*.css` | 3 | `stile.regole ≤ 2.200`, `stile.important ≤ 10` |
| `ds-hue.css` (3 KB, generato) | correzioni di contrasto del vecchio sistema | assorbito nei componenti; `tools/gen_hue.py` tolto | 3 | prova di contrasto (`test/audit.js`) invariata |
| `head.html`, `body.html`, `tail.html` | modello della pagina | `src/pagine/` | 2 | pagine prerenderizzate identiche |
| `vendor.html` (1,1 MB) | librerie principali in linea | dipendenze npm in `package.json` | 2 | stesse versioni, `peso.core_js_kb ≤ 300` |
| `lazy.html` (3,8 MB) | librerie su richiesta come gzip+base64 (HEIC, forge, UTIF, fontkit, lessico, worker pdf.js) | dipendenze npm caricate con `import()`; il lessico in `dati/` | 2 | `peso.html_kb ≤ 100`, nessun base64 dentro l'HTML |
| `vendor/mappa/` | MapLibre, PMTiles, glifi, stile, confini, tessere a bassa risoluzione | MapLibre e PMTiles da npm; glifi, stile e tessere z5/z7 restano come file statici | 2 | `vendite_bench.js` |
| `vendor/jsqr-1.4.0.js` | libreria QR | dipendenza npm `jsqr@1.4.0` | 2 | prove del telefono |
| `cartella/` | finestra «cartella» per gli ZIP aperti dal sistema | resta, diventa `strumenti/cartella/` con il suo HTML | 2 | `cartella.test.js` |
| `icons/` | icone dell'app installabile | `src/icone-app/` | 4 | `pwa.test.js` |
| `windows/file360-tasto-destro.cmd` | menu del tasto destro su Windows | resta | — | `test/windows/tasto_destro.ps1` |

### Build e strumenti (`build.py`, `tools/`)

`build.py` (369 righe, molto dense) fa oggi tutto in un file: unione dei moduli, blocchi rimandati, compressione in base64,
CSP, service worker, sito, pagine, mappa. In fase 2 diventa un ingresso corto che chiama passi separati in
`tools/build/`, ognuno con una responsabilità e una prova.

| Elemento | Oggi | Dove va | Fase | Prova |
|---|---|---|---|---|
| `build.py` | tutta la build | ingresso di 50 righe; passi in `tools/build/` (`bundle.js` con l'API di esbuild, `pagine.py`, `csp.py`, `sw.py`, `mappa.py`, `file_unico.py`) | 2 | build ≤ 60 s (oggi 82 s); stesse pagine; `codice.file_oltre_1500 = 0` anche per la build |
| `tools/sitegen.py` | il sito ricavato dal file unico con espressioni regolari | sostituito: il sito diventa il prodotto principale della build, il file unico è derivato | 2 | nessuna regex sull'HTML compilato |
| `tools/prerender.js` | prerender delle 51 pagine | `tools/build/prerender.js` | 2 | stesse pagine |
| `tools/vercel_json.py` | `vercel.json` da `_headers` e `_redirects` | `tools/build/vercel.py`; `_headers` e `_redirects` non servono più senza Netlify | 4 | `verifica_live.py` «sito allineato» |
| `tools/moduli.py`, `tools/split.py` | servirono a dividere `app.js` una volta | tolti (il lavoro è fatto; restano nella storia) | 2 | fatto |
| `tools/batteria.py`, `batteria.sh` | batteria completa | `tools/prove/`; aggiunge il confronto a pixel automatico in fase 2 | 2 | stessa durata o meno |
| `tools/banco_avvio.js` | banco dell'avvio (P0) | tolto: lo sostituisce `test/misure` | 1 | — |
| `tools/verifica_live.py` | verifica del sito pubblicato | `tools/prove/` | 4 | — |
| `tools/comuni_it.py`, `geo_it.py`, `indirizzi_it.py`, `mappa_dati.py`, `mappa_stile.js`, `tsl.py`, `stdfonts.py` | generatori di dati | `tools/dati/`, ognuno con la sua data di aggiornamento scritta nel file prodotto | 4 | i dati rigenerati sono identici |
| `tools/rilevaai_*.py`, `rilevaai_*.js` | addestramento e misura del rilevatore | `tools/rilevaai/` | 4 | stesso modello |
| `tools/color.py`, `tokens.py`, `gen_hue.py`, `icons.js`, `icone.py`, `icone_tipo.py`, `griglia.py`, `gallery.py`, `cssgrep.py`, `sheet.py` | aiuti per il sistema visivo e le revisioni | `tools/grafica/` (colori, token, icone) e `tools/revisione/` (griglia, galleria, cssgrep, sheet); `gen_hue.py` tolto in fase 3; `icone.py` diventa un controllo della build | 3, 4 | — |
| `tools/segnalazioni-foglio.gs`, `controllo-segnalazioni.md` | script del foglio Google e istruzioni | `docs/segnalazioni/` | 4 | — |
| `tools/node/` | esbuild, tesseract.js, axe-core per la build e le prove | sostituito dal `package.json` alla radice (dipendenze di build e prove in `devDependencies`) | 2 | `npm ci` unico; CI più semplice |

### Prove (`test/`)

| Elemento | Oggi | Dove va | Fase | Prova |
|---|---|---|---|---|
| `test/misure/` | banco di misura (fase 0) | resta; in fase 2 aggiunge la misura delle dipendenze circolari e del tempo di build | — | — |
| `test/suite/` (19 prove) | prove dell'interfaccia | restano; ognuna diventa indipendente dal nome dei file sorgenti | 2 | verdi a ogni passo |
| `test/bench/` (22 banchi, 36 MB) | banchi di qualità con soglie | restano identici: sono il cancello della fase 2. I generatori `make_*.py` vanno in `test/bench/genera/`; i risultati `RISULTATI-*.md` restano fuori da git | 2, 4 | stessi numeri |
| `test/stress/` (61 file tracciati) | stress test e corpus ostili | restano; `corpus/` e `corpus2/` documentati in un indice | 4 | — |
| `test/fixtures/` (24 MB) | file di prova sintetici | restano; quelli rigenerabili da `make-fixtures.js` e `make-pro-fixtures.py` si generano in CI invece di stare in git | 4 | `repo.tracciato_mb` |
| `test/all.py`, `errors.js`, `explore.js`, `flows.js`, `fps.js`, `audit.js`, `record.js`, `shot.js`, `shots_ds.js`, `pixdiff.js`, `novita.js` | prove e schermate | `test/interfaccia/` (all, errors, flows, audit, fps) e `test/schermate/` (explore, record, shot, shots_ds, pixdiff, novita) | 4 | batteria verde |
| `test/revisione_24.js`, `revisione_orbita.js` | cancelli di revisioni passate | `test/revisioni/` (restano eseguibili) | 4 | — |
| `test/make-*.js`, `make_*.py` | generatori dei file di prova | `test/genera/` | 4 | file identici |
| `test/lib.js`, `csp_server.py`, `rete_server.mjs`, `mqtt_ws.mjs` | aiuti e server di prova | `test/aiuti/`; `csp_server.py` sostituito da `test/misure/server.js` (stesse intestazioni) | 4 | — |
| `test/rete_core.test.mjs`, `rete_vercel.test.mjs` | prove del servizio di appuntamento | `test/servizi/` | 4 | — |
| `test/windows/tasto_destro.ps1` | prova del menu di Windows | resta | — | — |

### Servizi sul server (`api/`, `netlify/`)

| Elemento | Oggi | Dove va | Fase | Prova |
|---|---|---|---|---|
| `api/rete.mjs`, `_redis.mjs` | appuntamento della rete dello studio su Vercel | restano | — | `rete_vercel.test.mjs` |
| `api/cassetta.mjs`, `_cassetta.mjs`, `_blob.mjs` | cassetta dello studio (file cifrati per chi è offline) | restano | — | prove della cassetta |
| `api/segnala.mjs`, `_segnala.mjs`, `_foglio.mjs` | segnalazioni | restano | — | `segnala.test.js` |
| `api/_rete-core.mjs` | cuore dell'appuntamento, usato anche da `api/rete.mjs` | `api/_rete-core.mjs` | 4 | `rete_core.test.mjs` |
| `netlify/functions/rete.mjs`, `netlify.toml`, `NETLIFY.md`, `package.json` (`@netlify/blobs`) | resti di Netlify | tolti | 4 | `repo.resti_netlify = 0` |

### Il sito pubblicato e i dati della mappa

| Elemento | Oggi | Dove va | Fase | Prova |
|---|---|---|---|---|
| `sito/` (46 MB senza la mappa) | build pubblicata, tracciata | resta tracciata, pubblicata da `main` (decisione B1); 26 MB sono i modelli dell'OCR (`sito/tess`), che cambiano raramente | 4 | `repo.build_in_git_mb ≤ 45` |
| `sito/mappa/` (715 file, 1,8 GB) | tessere della mappa d'Italia e indici dei civici | fatto: release di GitHub `mappa-2026-12`, scaricata da Vercel a ogni pubblicazione (decisione A4) | 4 | `repo.mappa_in_git_mb = 0` |
| `dati/mappa/civici/` (110 file, 41 MB) | indici dei civici per regione | fatto: nella stessa release; in git l'elenco `dati/mappa/mappa.json` | 4 | `repo.tracciato_mb ≤ 130` |
| `vercel.json` | intestazioni e rinvii | resta, generato | — | `verifica_live.py` |
| `docs/cloud.example.json` | esempio delle chiavi cloud | `docs/` | 4 | — |

### Radice, documenti e configurazione

| Elemento | Oggi | Dove va | Fase | Prova |
|---|---|---|---|---|
| 15 documenti `.md` | progetti, revisioni, valutazioni | `docs/progetti/`, `docs/revisioni/`, `docs/valutazioni/` | 4 | `repo.documenti_alla_radice = 1` |
| `README.md` | presentazione, comandi, regole (fase 0) | resta, aggiornato a ogni fase | — | — |
| `orig/Officina-PDF.html` (7,8 MB) | il prodotto originale da cui è nato file360 | fuori dal repository (resta nella storia; una copia nelle release di GitHub) | 4 | `repo.tracciato_mb` |
| `fonts/` | caratteri dell'interfaccia e dei PDF | `src/caratteri/` | 4 | stesse impronte dei file |
| `.github/workflows/controlli.yml` | CI (fase 0) | resta; in fase 2 aggiunge la batteria veloce | — | CI verde |
| `.gitignore` | esclusioni | resta, aggiornato | — | — |
| `.editorconfig` | non c'è | nuovo: spazi, a capo, codifica | 2 | — |
| `package.json` | dipendenza di Netlify | diventa il manifesto del progetto: dipendenze delle librerie, di build e delle prove, script `build`, `misura`, `batteria` | 2 | `npm ci && npm run build` funziona da zero |

## Decisioni che spettano a te

Servono solo per la fase 4; le fasi 1, 2 e 3 non ne dipendono.

**A. Dove vanno le tessere della mappa (1,8 GB).** Oggi sono in `sito/mappa` e in `dati/mappa`, dentro git.

- **A1 — Git LFS** (consigliata). I file restano nello stesso repository e nella stessa cartella, ma git tiene solo un
  riferimento; Vercel li scarica al momento della pubblicazione (va attivato nelle impostazioni del progetto Vercel).
  Nulla cambia per chi usa il sito. Limite: lo spazio LFS gratuito di GitHub è 1 GB, quindi serve il pacchetto dati a
  pagamento (circa 5 $ al mese per 50 GB).
- **A2 — Un secondo progetto Vercel** solo per le tessere, da un repository separato, con il sito che le chiede a
  quell'indirizzo. Gratuito, ma la CSP si allarga a un secondo dominio e ci sono due pubblicazioni da tenere allineate.
- **A3 — Vercel Blob.** Le tessere caricate una volta nello spazio di Vercel. Costo a consumo, poco adatto a 1,8 GB
  letti a pezzi.
- **A4 — Release di GitHub, scaricata da Vercel a ogni pubblicazione** (scelta il 17/12/2026: gratuita davvero). I
  file di una release non hanno limiti di spazio né di traffico (ciascuno sotto i 2 GiB, al massimo 1.000 per
  release: qui 715 da ≤ 4 MB). Il browser non li legge da GitHub (niente CORS né letture parziali): li scarica la build
  di Vercel, che non ha limiti sulla dimensione dei file prodotti (64 GB di disco, 45 minuti). Stesso dominio, stessa
  CSP, stessi indirizzi `/mappa/...`: nulla cambia per chi usa il sito. Unico costo: ogni pubblicazione scarica
  1,8 GB da GitHub prima di andare online.

**B. La build pubblicata dentro git.** Oggi la regola è «pubblico da main, cartella `sito/`». Scelta: B1.

- **B1 — Resta così** (consigliata per ora): `sito/` tracciato, 45 MB senza la mappa. Semplice e verificabile (la
  verifica dal vivo confronta byte per byte).
- **B2 — Build fatta dalla CI**: GitHub compila e pubblica su Vercel a ogni merge su main, e `sito/` esce da git.
  Il repository scende sotto i 90 MB, ma serve un token di Vercel nei segreti di GitHub e la pubblicazione non è più
  un commit che si può guardare.

**C. Pulizia della storia di git.** Anche con A e B la storia conserva le vecchie tessere e le vecchie build (il clone
resta grande). `git filter-repo` le toglie, ma riscrive tutti i commit: ogni copia del repository va rifatta e i
collegamenti ai vecchi commit non funzionano più. Da fare solo con un tuo via libera esplicito, dopo A. Scelta: non farla, la storia serve ancora (vedi 4.6).

## Come si tiene il risultato

- Il banco gira in CI a ogni push: un peggioramento di peso, codice, stile, memoria o DOM oltre la tolleranza blocca
  la pull request.
- Il riferimento si aggiorna solo alla fine di un passo riuscito, con il motivo scritto (`--motivo`), così la
  storia di `test/misure/riferimento.json` è il diario misurato della ristrutturazione.
- Gli obiettivi si cambiano solo con una ragione scritta in questo documento (per esempio: un obiettivo che
  chiederebbe di togliere qualcosa che si vede).
- Ogni fase si chiude con la batteria completa, la revisione severa e la pubblicazione, come sempre.
