# Rete dello studio

I computer dello stesso studio si mandano file come in una cartella condivisa: si sceglie il computer e si
trascinano i file sul suo riquadro. La rete si prepara una volta sola, con un codice.

## Come si usa
1. Sul primo computer: **Passa file › Computer dello studio › Crea la rete dello studio**. Compare il codice
   dello studio (16 caratteri, es. `7K2Q-M9XD-4RTB-H1PZ`).
2. Su ogni altro computer: **Passa file › Computer dello studio**, scrivi il codice e premi **Entra**. Basta farlo
   una volta: il computer lo ricorda.
3. La rete è una **chat dello studio**, come una chat aziendale.
   - **A sinistra le conversazioni:**
     - «Tutto lo studio», per scrivere a tutti;
     - le persone, con il pallino verde se hanno file360 aperto;
     - i gruppi.
   - **«Nuovo messaggio»:**
     - scegliendo una persona si apre la sua conversazione;
     - scegliendo più persone si crea un gruppo, con un nome se vuoi (es. «Segreteria»). Il nome lo vedono tutti.
   - **Scrivere e mandare file:** si scrive in basso (Invio per mandare). I file si allegano con la graffetta, si
     trascinano sulla conversazione o si incollano. Testo e file arrivano a ognuno dei partecipanti.
   - **Stato di ogni messaggio:**
     - «consegnato»;
     - «consegnato a 2 di 3»;
     - «nella cassetta dello studio»;
     - «in coda».
   - **Un messaggio non si perde:** testo e file fino a 40 MB entrano in coda *prima* di partire (`src/rete/coda.js`) e ne
     escono solo quando l'altro computer conferma di averli **salvati**. Se la conferma non arriva si rimandano, a intervalli
     che crescono da 8 secondi a 5 minuti; chi riceve due volte lo stesso messaggio lo tiene una volta sola. Vale anche se
     chi scrive chiude subito file360 (riparte alla riapertura) o ha più finestre aperte (ne manda una sola). In coda il
     testo resta 60 giorni, i file 48 ore.
   - **Compiti:** finché il computer del collega non ha confermato, sul compito si legge «In attesa di conferma».
   - **Fuori dalla chat:** un pulsante in basso a sinistra conta i messaggi da leggere.
   - **Dagli strumenti:** dal risultato di qualsiasi strumento c'è anche **Manda a…**.

Chi riceve trova i file in Download, oppure in una cartella scelta in *Impostazioni della rete* (Chrome ed Edge).
Basta che file360 sia aperto, anche ridotto a icona: la rete parte da sola su ogni pagina di file360.
- **Avvisami anche a file360 chiuso**: una notifica del browser chiama il computer quando un collega manda file.
- **Computer spento o file360 chiuso: la cassetta dello studio.** Se il sito ha lo spazio Vercel Blob (lo stesso
  delle segnalazioni), messaggi e file per un computer spento vanno nella cassetta.
  - **Protezione:** sono cifrati con la chiave dello studio e firmati da chi manda. Il servizio non li può leggere.
  - **Chi manda** può spegnere subito.
  - **Chi riceve**, appena apre una qualsiasi pagina di file360, li ritira da soli: i file vanno in Download o nella
    cartella scelta, i messaggi nella conversazione. Poi li cancella dalla cassetta e manda la ricevuta
    («consegnato»).
  - **Durata:** al massimo 7 giorni e 40 MB per invio.
  - **Costi:** ogni computer controlla la cassetta con una sola lettura, all'avvio e poi ogni ora. Così resta dentro il
    piano gratuito di Vercel (2000 operazioni «avanzate» al mese: un invio ne usa circa 2 più una ogni 3,5 MB).
- **Senza la cassetta** (sito senza Blob, o invio oltre i 40 MB) i file restano in coda sul computer di chi manda.
  La coda dura 48 ore e i file partono da soli quando tutti e due hanno file360 aperto.
- **Con file360 completamente chiuso** nessuna pagina web può scrivere sul disco: i file arrivano alla prima
  apertura di file360. Su un computer che ha file360 installato come app e il browser attivo in sottofondo, la
  notifica può svegliarlo anche a pagina chiusa, ma solo con il servizio con database (Redis). Lo fa anche un compito, una
  volta ogni 12 ore al massimo.

## Mostra lo schermo (assistenza tra colleghi)
Nella conversazione con un collega, con un gruppo o con tutto lo studio ci sono due pulsanti.
- **«Mostra lo schermo»**: si sceglie cosa mostrare (tutto lo schermo, una finestra o una scheda). Lo sceglie il browser, e solo dopo il clic.
- **«Chiedi lo schermo»** (con una persona): il collega riceve la richiesta e con «Mostra» la accetta. Lo schermo si apre da solo a chi l'ha chiesto.

L'invito arriva come avviso e **resta in cima alla conversazione** («Marco sta mostrando lo schermo · Guarda») finché la condivisione è attiva. Così si entra anche dopo, o si rientra dopo aver chiuso.

**Chi guarda** ha una finestra scura a tutto schermo con lo schermo del collega, a piena risoluzione:
- Per dare indicazioni:
  - **Indica**: il collega vede il puntatore;
  - **Freccia**, **Cerchia**, **Penna**: segni che restano 10 secondi;
  - **Commento**: si clicca un punto e si scrive un'indicazione breve, che resta 16 secondi su tutti e due gli schermi;
  - **Pulisci** toglie tutto.
- **Zoom**:
  - rotellina, pizzico sul telefono, o i tasti + e −;
  - «Adatta» o 0 torna a tutto lo schermo;
  - doppio clic ingrandisce in quel punto;
  - da ingrandito si trascina per spostarsi.
- **Foto**: salva il fotogramma a piena risoluzione, con i segni di quel momento.
- Se il collegamento cade, si rifà da solo nella stessa finestra (fino a quattro volte), con «Riprova» se serve.

**Chi condivide** ha:
- una barra sempre visibile in alto, con a chi sta mostrando lo schermo e i pulsanti **Pausa** e **Interrompi**. In pausa chi guarda vede «in pausa», non lo schermo: si usa per aprire dati riservati;
- il riquadro **«Dove indica»**, che mostra il proprio schermo in piccolo con tutti i segni e i commenti di chi guarda. Si sposta trascinandolo e si nasconde. Nei browser che lo permettono (Chrome, Edge), «Tienilo sopra le altre finestre» lo porta in una finestrella sempre in primo piano, utile quando si lavora in un altro programma.

**Come passa**
- Inviti e richieste viaggiano nella posta della rete, cifrati con la chiave dello studio. Durante il collegamento la posta si controlla ogni mezzo secondo, per rispondere subito.
- Il video va diretto da computer a computer (WebRTC, cifrato): niente server in mezzo, niente audio, niente registrazioni.
- La qualità privilegia la nitidezza, perché lo schermo si deve leggere: 15 fotogrammi al secondo e il cursore sempre visibile.
- Si ferma da entrambe le parti, anche dalla barra del browser. Se tutti rifiutano, la condivisione si spegne da sola.

**Limiti**
- Si vede, ma non si comanda: muovere il mouse e la tastiera dell'altro richiede un programma installato.
- Si può mostrare lo schermo solo da un computer: i browser dei telefoni non lo permettono. Si può invece guardare dal telefono.
- Serve che il collega abbia file360 aperto.
- Passa nella rete dello studio: computer in reti diverse non si collegano (scelta voluta, niente server esterni).

## Cosa passa e da dove
- **I file** vanno diretti da computer a computer sulla rete dello studio (WebRTC, cifrati con DTLS). Non passano
  da nessun server, nemmeno per un momento. Non si usano server esterni (STUN o TURN), quindi i due computer devono
  essere sulla stessa rete. Se non si raggiungono, file360 lo dice.
- **Il servizio di appuntamento** (`/api/rete`, una Netlify Function) porta solo i messaggi che servono ad aprire il
  collegamento diretto: circa 2 messaggi per ogni invio, cifrati con la chiave dello studio.
  - Vede: identificativi casuali, l'ora dell'ultimo contatto di ogni computer e testo cifrato.
  - Non vede: nomi, nomi dei file, indirizzi di rete e il codice dello studio.
- **La chiave dello studio** nasce dal codice, solo sui computer (HKDF → AES-GCM 256). L'identificativo del gruppo
  è un'altra derivazione del codice, da cui non si risale al codice.
- **Ogni computer** ha una sua chiave ECDSA P-256, non esportabile e salvata nel browser, con cui firma ogni
  richiesta. La firma vale 5 minuti. Nessuno può parlare a nome di un altro computer, leggerne la posta o
  cancellarne la scheda.
- **La notifica** (Web Push) è vuota: dice solo «controlla la posta». Il servizio la manda solo ai servizi di
  notifica dei browser (Google, Mozilla, Apple, Microsoft), mai a indirizzi scelti da altri.
- **Limiti**:
  - scheda ≤ 4 kB, messaggio ≤ 48 kB, al massimo 120 messaggi in attesa per computer e 60 computer per studio;
  - la posta non ritirata scade dopo 10 minuti;
  - i computer che non si fanno vivi da 180 giorni spariscono dall'elenco.
- **Chi ha il codice entra nella rete.** Se una persona lascia lo studio: create una rete nuova e scrivete il nuovo
  codice sugli altri computer.

## Senza database: il ponte gratuito (predefinito su Vercel)
Se il sito non ha un servizio di appuntamento attivo (su Vercel senza database), file360 non si ferma. I computer si
incontrano su tre servizi pubblici e gratuiti di messaggistica (MQTT su WebSocket cifrato), usati insieme:
HiveMQ, EMQX e shiftr.io. Quest'ultimo è sulla porta 443, che passa anche dalle reti d'ufficio più chiuse.
- **Cosa passa**: la scheda di ogni computer (nome cifrato con la chiave dello studio, chiave pubblica, firma) e i
  messaggi per aprire il collegamento, cifrati e firmati. **I file non passano mai di qui**: vanno diretti da computer
  a computer.
- **Cosa vede il servizio pubblico**: un argomento che è un'impronta del gruppo (non si risale al codice), testo
  cifrato e l'indirizzo internet di chi si collega. Non vede nomi, file né il codice.
- **Firme**: ogni scheda e ogni messaggio sono firmati dal computer che li manda. Chi li riceve li controlla e scarta
  tutto ciò che non viene da un computer dello studio.
- **Ridondanza**: si parte con il primo servizio che risponde; gli altri si aggiungono appena pronti. Se uno è giù,
  bastano gli altri.
- **Limiti rispetto al database**: niente avvisi a file360 chiuso. I file per un computer spento restano in coda sul
  computer che li manda e partono quando tutti e due hanno file360 aperto.
- **Velocità**: la posta arriva all'istante, quindi il collegamento si apre prima che con il servizio sul sito.
- Se in futuro si collega un database (sotto), file360 torna da solo al servizio sul sito, con gli avvisi.

Prove: `PONTE=1 node test/suite/rete.test.js` rifà tutto il giro senza servizio sul sito, con un servizio MQTT locale.
Con Mosquitto si prova anche un servizio vero, con e senza password e con un servizio irraggiungibile:
`PONTI_PROVA='[{"url":"ws://127.0.0.1:9001"}]' PONTE_CSP=ws://127.0.0.1:9001 PONTE=1 node test/suite/rete.test.js`.

## Pubblicazione (Vercel)
Facoltativa: serve solo per gli avvisi a file360 chiuso.
Una sola cosa da fare, una volta: collegare un piccolo database Redis al progetto.
1. Su vercel.com apri il progetto file360 → **Storage** → **Create Database** → **Upstash for Redis** (piano gratuito).
2. Collegalo al progetto (ambienti Production e Preview) e ripubblica l'ultima versione.

Vercel aggiunge da solo le variabili del database. La funzione le riconosce con qualunque prefisso scelto nel pannello:
- Upstash, con le variabili `…REST_API_URL` e `…REST_API_TOKEN` (anche `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`);
- un Redis classico, con il solo indirizzo `redis://` o `rediss://` (`REDIS_URL` o `…KV_URL`).

Le variabili valgono solo per le pubblicazioni fatte dopo il collegamento: per questo serve **Redeploy**. Se manca
qualcosa, la sezione «Computer dello studio» dice quali variabili vede (solo i nomi, mai i valori) e cosa fare. Il resto
si crea da solo alla prima richiesta, compresa la chiave per le notifiche (VAPID).
- La funzione è `api/rete.mjs`: usa lo stesso cuore del servizio (`api/_rete-core.mjs`) e il magazzino Redis in
  `api/_redis.mjs`, che parla con Upstash via REST, senza dipendenze.
- Finché il database non è collegato, la sezione «Computer dello studio» lo dice chiaramente. Il resto di file360
  funziona come prima.
- Le prove locali (`test/rete_server.mjs`) usano lo stesso cuore con un magazzino in memoria.

**Consumi.** Ogni controllo («ciao») costa circa 4 operazioni sul database, qualunque sia il numero di computer.
- Piano gratuito di Upstash: 500.000 operazioni al mese.
- Esempio: 3 computer con gli avvisi attivi, 9 ore al giorno per 22 giorni, fanno circa 300.000 operazioni al mese.
- Oltre il piano gratuito, Upstash costa a consumo.

Quante chiamate fa ogni computer acceso (ogni chiamata è un'esecuzione della funzione):

| Situazione | Avvisi attivi | Senza avvisi |
|---|---|---|
| file360 in primo piano | 1 ogni 30 s | 1 ogni 6 s |
| file360 in secondo piano | 1 ogni 90 s | 1 ogni 20 s |

Durante un invio si aggiunge 1 chiamata al secondo, solo per i primi 25 secondi. Con gli avvisi attivi si
consuma molto meno.

## Prove
- `node --test test/rete_vercel.test.mjs`: il magazzino Redis di Vercel con un Upstash finto (messaggi, uscita, chiave VAPID creata una volta sola, quante operazioni costa un «ciao») e la funzione senza database collegato.
- `node --test test/rete_core.test.mjs`: il servizio.
  - Due computer che si scambiano un messaggio.
  - Firme sbagliate, chiavi altrui, richieste vecchie o alterate.
  - Limiti, posta scaduta, uscita dalla rete.
  - Notifica con firma VAPID valida, senza contenuto e solo verso i servizi ammessi.
- `node test/suite/chat.test.js` e `node test/suite/compiti.test.js`: i guasti (l'altro non riesce a salvare, la conferma si
  perde, chi scrive chiude subito, file interrotto, due finestre). Con `PONTE=1` la chat gira senza il servizio sul sito.
- `node test/suite/rete.test.js`: due browser separati. Usa il sito compilato e la vera funzione Netlify, su un
  magazzino Blobs locale.
  - Codice sbagliato rifiutato.
  - Ingresso con il codice scritto in minuscolo e senza trattini.
  - Tre file (fino a 24 MB) arrivati identici in Download.
  - Un file in coda che parte da solo quando l'altro computer riapre file360.
  - Il pulsante «Manda a…» nei risultati.
