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
| `src/app/20-segnalazioni.js` | La pagina nascosta `#segnalazioni` |
| `api/segnala.mjs`, `api/_segnala.mjs` | Il servizio su Vercel e la sua logica |
| `api/_blob.mjs` | Vercel Blob senza dipendenze: le quattro chiamate dell'API versione 13 |
| `test/suite/segnala.test.js` | La prova completa: usa la funzione vera e un finto Vercel Blob in `test/rete_server.mjs` |
