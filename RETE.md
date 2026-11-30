# Rete dello studio

I computer dello stesso studio si mandano file come in una cartella condivisa: si sceglie il computer e si
trascinano i file sul suo riquadro. La rete si prepara una volta sola, con un codice.

## Come si usa
1. Sul primo computer: **Passa file › Computer dello studio › Crea la rete dello studio**. Compare il codice
   dello studio (16 caratteri, es. `7K2Q-M9XD-4RTB-H1PZ`).
2. Su ogni altro computer: **Passa file › Computer dello studio**, scrivi il codice e premi **Entra**. Una volta
   sola: il computer lo ricorda.
3. Per mandare: trascina i file sul riquadro del collega, oppure clicca il riquadro e scegli i file. Dal risultato
   di qualsiasi strumento c'è anche **Manda a…**.

Chi riceve trova i file in Download, oppure in una cartella scelta in *Impostazioni della rete* (Chrome ed Edge).
Basta che file360 sia aperto, anche ridotto a icona: la rete parte da sola su ogni pagina di file360.
- **Avvisami anche a file360 chiuso**: una notifica del browser chiama il computer quando un collega manda file.
- **Computer spento**: «Mandalo appena torna» mette i file in coda, e partono da soli quando quel computer
  torna disponibile. La coda dura 48 ore e vive sul computer di chi manda.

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

## Pubblicazione (Netlify)
Non c'è niente da configurare a mano.
- `netlify.toml` indica la cartella delle funzioni (`netlify/functions`) e `package.json` la sola dipendenza
  (`@netlify/blobs`).
- Il magazzino (Netlify Blobs, lettura «strong») e la chiave per le notifiche (VAPID) si creano da soli alla prima
  richiesta.
- Su Vercel o su un hosting senza funzioni, la sezione dice che il servizio non risponde. Il resto di file360
  funziona come prima.

Quante chiamate fa ogni computer acceso (le funzioni Netlify si contano a chiamata):

| Situazione | Avvisi attivi | Senza avvisi |
|---|---|---|
| file360 in primo piano | 1 ogni 30 s | 1 ogni 6 s |
| file360 in secondo piano | 1 ogni 90 s | 1 ogni 20 s |

Durante un invio si aggiunge 1 chiamata al secondo, solo per i primi 25 secondi. Con gli avvisi attivi si
consuma molto meno.

## Prove
- `node --test test/rete_core.test.mjs`: il servizio.
  - Due computer che si scambiano un messaggio.
  - Firme sbagliate, chiavi altrui, richieste vecchie o alterate.
  - Limiti, posta scaduta, uscita dalla rete.
  - Notifica con firma VAPID valida, senza contenuto e solo verso i servizi ammessi.
- `node test/suite/rete.test.js`: due browser separati. Usa il sito compilato e la vera funzione Netlify, su un
  magazzino Blobs locale.
  - Codice sbagliato rifiutato.
  - Ingresso con il codice scritto in minuscolo e senza trattini.
  - Tre file (fino a 24 MB) arrivati identici in Download.
  - Un file in coda che parte da solo quando l'altro computer riapre file360.
  - Il pulsante «Manda a…» nei risultati.
