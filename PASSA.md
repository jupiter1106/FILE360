# Invia file e Dal telefono

Passaggio di file tra telefono e computer, diretto e cifrato: i file non passano da nessun server. Codice: `src/passa.js` (motore e interfaccia), `src/telefono.js` (scanner dal telefono, abbinamento e chiamata sul ponte) e `src/vendor/jsqr-1.4.0.txt` (lettore di QR jsQR 1.4.0, Apache 2.0), caricati solo quando servono.

## Come si collegano

1. **Computer.** Prepara una connessione WebRTC per ciascuno dei 3 telefoni abbinati più recenti, più una libera per chi si abbina adesso. Le credenziali di collegamento derivano da un seme casuale. Il QR è `https://…/passa-file/#c=…` e contiene versione, impronta del certificato del computer, seme, indirizzi locali (nome «.local» o IPv4) e, per ogni voce, l'inizio dell'impronta del telefono e le porte. In tutto circa 100 byte: 128 caratteri.
2. **Telefono.** Inquadra il QR, dall'app o con la fotocamera del sistema. Ricostruisce l'offerta del computer e risponde con le credenziali derivate dal seme e con il proprio certificato persistente.
3. **Computer.** Conosce già l'impronta del telefono dall'abbinamento: la risposta del telefono l'ha costruita in anticipo. Impara l'indirizzo del telefono da chi bussa (candidato «peer-reflexive»), quindi nessuno scambio torna indietro.
4. **Primo collegamento.** Il telefono usa la voce libera e intanto resta in attesa. Il computer riceve l'impronta dal ponte (sotto), oppure dal link di abbinamento (aperto anche in un'altra scheda: arriva con BroadcastChannel), dall'immagine con il QR o dal codice di 52 caratteri. A quel punto completa la connessione già aperta: il collegamento riesce anche con 40 secondi di ritardo.

L'impronta non è segreta: chi la legge non può né leggere i file né fingersi il telefono. Il codice di controllo a 4 cifre (derivato dalle due impronte) rivela una sostituzione. Il certificato del telefono vale 360 giorni. Negli ultimi 30 se ne prepara uno nuovo, comunicato al computer sul canale già cifrato.

### Abbinamento senza link: il ponte

Per non chiedere di copiare un link, al primo collegamento il telefono pubblica la propria impronta su un servizio MQTT pubblico (HiveMQ, EMQX, shiftr: il primo che risponde; si cambiano con `window.FILE360_RETE_PONTI`). Il messaggio è cifrato AES-GCM con una chiave derivata dal seme del QR (HKDF, «abbina») e sta su un argomento che dal seme deriva con SHA-256: chi non ha visto il QR non sa né dove guardare né come leggere. Contiene impronta, nome del telefono e ora. Il computer ascolta finché il QR è a schermo, abbina e cancella il messaggio conservato. Se il ponte non risponde, dopo 12 secondi (o subito, se fallisce) torna il link: il collegamento non dipende dal ponte.

## Dal telefono: lo scanner

Negli strumenti che prendono PDF o immagini, sul computer, «Scansiona col telefono» (anche dalla ricerca rapida). Se il telefono è già collegato la richiesta arriva subito sul canale aperto; altrimenti si mostra il QR, e intanto il computer chiama i telefoni abbinati.

- **Sul telefono.** Fotocamera posteriore a piena risoluzione; il riconoscimento del foglio lavora su un'immagine grigia di 192 px (chiusura morfologica, soglia di Otsu, riempimento dal centro, involucro convesso ridotto a 4 angoli, controlli su angoli, lati e area) in circa 5 ms anche su telefoni lenti. Scatta da solo quando il foglio è fermo per 650 ms e a fuoco (varianza del laplaciano a risoluzione piena), e si riarma quando il foglio cambia. Modi: Pagine, Libro, Documento (fronte e retro), Scontrino, Foto.
- **Sul canale.** Ogni scatto è un JPEG intero (non ritagliato), con gli angoli visti dal telefono come riserva; arriva come file interno, che non compare nell'elenco di Invia file.
- **Sul computer.** Ritaglio, raddrizzamento e pulizia con il motore delle scansioni a piena risoluzione (2480 px, 3200 per gli scontrini), Colori, Grigi o Bianco e nero. Libro divide in due; Documento mette fronte e retro su un A4 a 85,6 mm di larghezza; Scontrino è alla sua misura; Foto resta identica. Le pagine si girano o si tolgono prima di usarle, poi il PDF (o le immagini) entra nello strumento.

### La chiamata

Al primo collegamento il computer manda al telefono, sul canale cifrato, una chiave casuale di 32 byte, conservata da tutti e due. Quando serve il telefono, il computer pubblica sul ponte un messaggio cifrato con quella chiave (indirizzo del QR, cosa serve, nome del computer), su un argomento derivato dalla chiave. Il telefono con file360 aperto lo sente e si collega da solo (in Invia file) oppure mostra «Apri». Il messaggio si cancella alla fine o dopo 10 minuti.

Dal ponte passano solo questi messaggi cifrati, di poche centinaia di byte: mai una foto, mai un indirizzo in chiaro.

## Dal telefono: la firma

Nella finestra «La tua firma» (Modifica, Compila e ogni strumento che chiede una firma), solo dal computer, la scheda «Col telefono». L'attesa del telefono è la stessa della scansione (QR, ponte, chiamata); poi il computer manda `chiedi` con `cosa: 'firma'`.

- **Sul telefono.** Un foglio bianco a proporzione fissa 2:1, grande quanto lo schermo permette (girando il telefono cambia la grandezza, non la forma). I tratti si registrano in coordinate del foglio (larghezza = 1), con gli eventi del puntatore raggruppati (se il dito esce dal foglio, il tratto si ferma al bordo); lo spessore segue la velocità del dito. «Togli l'ultimo tratto», «Cancella», «Fatto».
- **Sul canale.** Mentre si firma, il telefono manda i tratti interi al massimo ~16 volte al secondo e subito a ogni tratto finito (`firma`); con «Fatto» li manda un'ultima volta (`firma-fine`). Il computer accetta solo liste di numeri entro i limiti del foglio (al massimo 400 tratti da 2000 punti).
- **Sul computer.** L'anteprima si ridisegna dal vivo con lo stesso algoritmo del telefono; la firma finale si disegna a 1600 × 800 px nell'inchiostro scelto, si ritaglia e diventa un PNG trasparente, come quelle disegnate a mano o prese da foto (e con «Ricorda» resta tra le salvate).
- Se il telefono si scollega, la firma già arrivata resta utilizzabile e «Collega di nuovo» rimostra il QR.
- Una firma disegnata è una firma elettronica semplice (firma grafica sul documento): la finestra lo dice.

## Quando il telefono non raggiunge il computer

Nello schema base è solo il telefono a bussare. Ci sono due casi in cui non basta:
- il firewall del computer, per esempio Windows con la rete «pubblica», scarta i pacchetti in arrivo non richiesti;
- il telefono non risolve il nome «.local» del computer.

Dopo 12 secondi il telefono legge le statistiche del collegamento e dice la causa:
- **nessun indirizzo raggiunto:** «Il telefono non trova il computer sulla rete»;
- **richieste senza risposta:** «Il computer non risponde» (firewall o rete che isola i dispositivi);
- **risposte ma cifratura fallita:** abbinamento da rifare.

Nei primi due casi il telefono mostra un **codice di rete di 12 caratteri** (IPv4, porta e voce del QR, con un controllo). Per renderlo visibile, l'indirizzo vero si legge con il permesso della fotocamera attivo. Scritto sul computer in «Il telefono non si collega?», il codice fa bussare il computer per primo verso il telefono. L'uscita del computer apre la strada anche nel suo firewall, e il telefono impara l'indirizzo del computer da chi bussa, senza bisogno del nome «.local». Lo stesso codice compare, su richiesta, anche al primo collegamento.

### Indirizzo del computer scritto una volta

I browser nascondono l'indirizzo locale dietro un nome «.local» e non lo rivelano nemmeno dopo il collegamento: le statistiche mostrano l'indirizzo dell'altra parte come «redacted-ip.invalid». Se la rete non lascia risolvere quei nomi (capita nelle reti d'ufficio), il codice di rete servirebbe a ogni collegamento.

Per evitarlo, nel riquadro «Il telefono chiede sempre il codice?» si scrive una volta l'indirizzo IP del computer. Il QR lo aggiunge agli indirizzi, con le porte dei candidati (al massimo due), e il telefono lo prova insieme agli altri. Dopo un collegamento fatto con il codice, il programma suggerisce questa impostazione. Prova: telefono che non risolve «.local», collegato solo inquadrando in meno di 100 ms.

## Trasferimento

Canale dati negoziato (id 0). Ogni file viaggia così:
- messaggio di apertura;
- pezzi fino a 256 KB (o il massimo del canale), con controllo del flusso: buffer fino a 8 MB, ripresa a 2 MB;
- messaggio di chiusura con l'impronta SHA-256, calcolata a pezzi.

Chi riceve ricalcola l'impronta e la conferma. Ogni 64 MB i pezzi ricevuti passano in un Blob, così i file da gigabyte non restano in memoria.

## Limiti dichiarati

- Stessa rete: Wi-Fi dello stesso router, con il computer anche col cavo, oppure l'hotspot del telefono. Le reti «ospiti» isolate e il 4G/5G non funzionano: il programma lo dice.
- Pagina aperta su tutti e due i dispositivi (per la chiamata: file360 aperto sul telefono, anche in un'altra pagina).
- Su iPhone l'abbinamento resta solo se file360 è aggiunto alla schermata Home: Safari cancella i dati dei siti non usati da 7 giorni.

Da verificare sui dispositivi:
- la risoluzione dei nomi «.local» del computer su alcuni Android;
- la velocità reale sulla Wi-Fi.

## Prove

- `test/suite/ui.test.js`, due prove:
  - abbinamento con il link, file identici nei due sensi, risultato mandato al telefono, apertura in un altro strumento con il collegamento attivo, secondo collegamento con il solo QR, controllo a 4 cifre uguale;
  - fotocamera simulata in un secondo browser e immagine di abbinamento sul computer.
- Una terza prova d'interfaccia: computer irraggiungibile dal telefono, causa spiegata, codice di rete, collegamento chiamato dal computer.
- `test/suite/telefono.test.js`: riconoscimento del foglio e nitidezza; firma col telefono (anteprima dal vivo, togli tratto, foglio 2:1 anche in orizzontale, PNG trasparente salvato, «Riapri sul telefono», chiusura dal computer); Libro, Foto, Documento, Scontrino e rotazione; in due browser con fotocamera finta, abbinamento senza link, scatto automatico e PDF in Unisci, Documento su un A4, richiesta col collegamento aperto, «Non ora», chiamata dopo il ricaricamento; dal ponte locale solo pochi byte cifrati e nessun messaggio conservato alla fine.
- `test/bench/passa_bench.js`: QR ≤ 200 caratteri; 1 GB identico a ≥ 20 MB/s; secondo collegamento in meno di 2 s; nessuna richiesta di rete.
