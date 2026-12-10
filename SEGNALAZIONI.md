# Segnalazioni e idee

Chi usa file360 può mandare un problema, un'idea o una miglioria con un clic. Può farlo:

- dal menu laterale («Aiutaci a migliorare»);
- dal piè di pagina;
- dalla finestra del risultato («Il risultato non ti convince? Segnalacelo»);
- dagli avvisi di errore («Segnala»).

Può allegare file, compreso quello che non viene elaborato bene, che diventa un caso di prova.

## Come funziona

- **Cifratura nel browser.** Testo, contatto, informazioni tecniche e allegati vengono cifrati prima dell'invio, con la
  chiave pubblica di chi sviluppa file360 (ECDH P-256 → AES-GCM 256). Sul sito arrivano solo dati illeggibili.
- **Allegati.** Ogni allegato viaggia in pezzi da 3 MB, con al massimo 25 MB per segnalazione. Lo spazio occupato si
  ferma a 800 MB, prima del limite del piano gratuito.
- **Lettura.** Chi sviluppa legge tutto dalla pagina **Segnalazioni ricevute** (`/#segnalazioni`, o dal menu laterale del
  browser che ha la chiave). Elenco, download e cancellazione sono firmati con la sua chiave privata (ECDSA). Senza la
  firma il servizio non mostra nulla.
- **Banco di prova.** «Scarica tutto» produce uno ZIP con una cartella per segnalazione: dentro ci sono il testo, le
  informazioni tecniche e gli allegati decifrati.
- **Contenuto degli allegati.** Possono contenere dati personali: non vanno copiati in report, screenshot o commit.

## Su un foglio Google (consigliato)
Ogni segnalazione dal sito diventa **una riga di un foglio Google**, come un modulo compilato:
- **Colonne:** data, codice, tipo, testo, contatto, allegati (collegamenti), cartella degli allegati, pagina, strumento, versione, browser, schermo, lingua, e uno stato da aggiornare a mano (Da leggere, Letta, In lavorazione, Risolta, Scartata).
- **Allegati:** finiscono nella cartella **«Segnalazioni file360»** del tuo Drive, privata, con una sottocartella per segnalazione.
- **Limite:** fino a 20 MB di allegati per segnalazione.

**Attivazione (5 minuti, una volta)**
1. Crea un foglio Google vuoto, per esempio «Segnalazioni file360».
2. Menu **Estensioni → Apps Script**. Cancella il codice di esempio, incolla tutto `tools/segnalazioni-foglio.gs` e salva.
3. **Impostazioni del progetto** (ingranaggio) → **Proprietà dello script** → aggiungi `SEGRETO` con una parola lunga a caso.
4. Scegli la funzione **prova** e premi **Esegui**: Google chiede le autorizzazioni (foglio e Drive). Concedile; il foglio prende le intestazioni.
5. **Esegui il deployment → Nuovo deployment → App web**: esegui come «Me», accesso «Chiunque». Copia l'indirizzo che finisce con `/exec`.
6. Su Vercel (progetto → Settings → Environment Variables):
   - `FILE360_SEGNALAZIONI_FOGLIO` = l'indirizzo `/exec`
   - `FILE360_SEGNALAZIONI_SEGRETO` = la parola del punto 3
7. Fai un nuovo deploy. Il modulo del sito dice ora che le segnalazioni arrivano a un foglio Google privato.

**Come passa:** il browser manda la segnalazione a `/api/segnala` sul sito, a pezzi per gli allegati grandi. Il servizio la inoltra allo script con la parola segreta: l'indirizzo dello script e il segreto restano sul server, quindi nessuno può scrivere nel foglio direttamente. Con `FILE360_SEGNALAZIONI_FOGLIO` impostato, il modo cifrato qui sotto non si usa.

## Attivazione su Vercel (una volta)

1. **Spazio Blob.** Nel progetto: Storage → Create → Blob, scegliere «Private», poi Connect Project. Vercel aggiunge da
   solo `BLOB_READ_WRITE_TOKEN`.
2. **Chiave.** Aprire il sito su `/#segnalazioni` e premere «Crea la chiave».
   - Si scarica una copia di sicurezza, `chiave-segnalazioni-file360.json`: va conservata. Serve per leggere le
     segnalazioni da un altro computer («Importa la chiave»).
   - La pagina mostra il valore pubblico da copiare.
3. **Variabile.** Settings → Environment Variables: aggiungere `FILE360_SEGNALAZIONI_CHIAVE` con quel valore.
4. **Ripubblicazione.** Deployments → l'ultimo → Redeploy.

Fino a quando la configurazione non è completa, il modulo dice che le segnalazioni non sono ancora attive e non invia nulla.

## File

| File | Contenuto |
| --- | --- |
| `src/segnala.js` | Modulo di invio, cifratura, pagina di lettura (caricato solo quando serve) |
| `src/app/segnalazioni-pagina.js` | La pagina nascosta `#segnalazioni` |
| `api/segnala.mjs`, `api/_segnala.mjs` | Il servizio su Vercel e la sua logica |
| `api/_blob.mjs` | Vercel Blob senza dipendenze: le quattro chiamate dell'API versione 13 |
| `test/suite/segnala.test.js` | La prova completa: usa la funzione vera e un finto Vercel Blob in `test/rete_server.mjs` |
