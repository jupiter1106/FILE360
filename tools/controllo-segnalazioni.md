# Controllo programmato delle segnalazioni

Questa è la procedura che il controllo programmato segue due volte al giorno (17:26 per le segnalazioni della mattina, 1:26 per quelle del pomeriggio). La segue chi esegue il controllo (Claude in una sessione nuova).
L'ha chiesta il titolare: «ogni volta che arriva una segnalazione (o file che creano problemi) peschi la segnalazione e i doc, valuti cosa viene segnalato, verifichi ed eventualmente procedi automaticamente con il fix». Le idee restano a lui, salvo quelle firmate da lui (vedi «Segnalazioni del titolare»).
Per la pubblicazione ha scelto «Pubblica sempre»: se tutte le prove passano, si pubblica.

## Regole che non si toccano
- **Dati personali.** Le segnalazioni e i loro allegati sono dati personali di chi li manda.
  - Non copiarne mai il testo, il contatto o il contenuto dei file in commit, PR, nomi di file, test, registro o messaggi.
  - Per descrivere il problema usa parole tue e generiche, per esempio «una fattura XML con sconto in riga dava un totale sbagliato».
  - I file allegati si scaricano **solo** in una cartella temporanea fuori dal repository: `/tmp/segnalazioni/<codice>/`. Alla fine si cancellano.
  - Per riprodurre il problema nei test si costruisce un **file sintetico** con la stessa struttura e dati inventati. Il file vero non entra mai nel repository.
- **Privacy del prodotto.** Nessun file esce dal dispositivo dell'utente. Una correzione non deve mai aggiungere invii a server, servizi esterni o AI: tutto resta HTML/JS eseguito nel browser.
- **Nessuna regressione.** Si pubblica solo con `bash tools/batteria.sh` che finisce con «BATTERIA VERDE». Un test che fallisce non si «aggiusta» indebolendolo.
- **Nel JS non devono mai comparire le sequenze `<!--` e `</script`.** La batteria lo controlla.
- **Correzioni vere.** Ogni correzione deve risolvere davvero il caso segnalato e restare dentro quello che il prodotto fa già. Niente funzioni nuove: quelle le decide il titolare (le segnalazioni firmate «Giulio» sono sue: lì si realizzano anche migliorie e idee).
- Lingua: italiano, semplice e pratico.

## Passi
1. **Repository.**
   - Lavora in `/home/user/file360`. Se manca, aggiungi `jupiter1106/file360` e clonalo lì.
   - `git fetch origin main registro-segnalazioni`, poi parti da `main` aggiornato.
2. **Registro.**
   - Leggi `git show origin/registro-segnalazioni:gestite.tsv`: le segnalazioni elencate lì sono già state esaminate.
   - Per aggiornarlo, lavora in un worktree del ramo `registro-segnalazioni`, aggiungi le righe (codice, data ISO, esito, riferimento), fai commit e push. Il ramo non va mai unito a `main`.
3. **Foglio.**
   - Con il connettore Google Drive cerca il foglio di calcolo del titolare il cui titolo contiene sia «file360» sia «segnalazioni» (oggi si chiama «file360_segnalazioni»): `mimeType = 'application/vnd.google-apps.spreadsheet' and title contains 'file360' and title contains 'segnalazioni'`.
   - Leggilo. Le segnalazioni sono nella scheda «Segnalazioni»; le altre schede, per esempio «Foglio1», si ignorano.
   - Se non esiste ancora, chiudi qui senza avvisi: il titolare non l'ha ancora attivato.
   - Colonne: Data, Codice, Tipo, Testo, Contatto, Allegati, Cartella degli allegati, Pagina, Strumento, Versione, Browser, Schermo, Lingua, Stato, Dettagli.
4. **Scelta.**
   - Esamina le righe il cui **Codice** non è nel registro.
   - **Segnalazioni del titolare (firmate «Giulio»).** Se la colonna Contatto o il Testo contengono il nome «Giulio» (maiuscole o minuscole non contano), la segnalazione è del titolare: si valuta e si sviluppa **di qualunque tipo**, migliorie e idee nuove comprese, con gli stessi passi (riproduzione o prova, correzione o realizzazione, test, batteria, pubblicazione). Regola chiesta dal titolare il 17/12/2026. Le regole sui dati personali restano.
   - **Tipo «Un'idea» (non del titolare):** non la tocchi. Scrivi nel registro l'esito `idea`, poi nel riepilogo finale indica solo quante idee nuove ci sono.
   - **Tipi «Un problema», «Un risultato venuto male», «Una miglioria», «Altro»:** valutali tutti. Una miglioria o un'idea del titolare si realizza anche se aggiunge una funzione (la regola «niente funzioni nuove» qui non vale: le ha chieste lui).
   - Se una riga ha Stato «Scartata» o «Risolta» (messo a mano dal titolare), registrala con quell'esito e non la toccare.
5. **Per ogni segnalazione da valutare:**
   1. Leggi testo, strumento, versione, browser e dettagli. I dettagli contengono il file di partenza, il risultato e la nota.
   2. Scarica gli allegati elencati nella colonna Allegati (link Drive) in `/tmp/segnalazioni/<codice>/`.
   3. **Riproduci** il problema sulla build attuale: `python3 build.py`, poi Playwright su `dist/file360.html` con il file allegato, come fanno i test in `test/`.
      - Se la versione segnalata è più vecchia e sulla build attuale il problema non c'è più, l'esito è `gia-risolta`.
      - Se non riesci a riprodurlo, l'esito è `non-riprodotta`, con una riga sul perché.
      - Se la segnalazione non descrive un difetto del prodotto, l'esito è `scartata`.
   4. **Trova la causa e correggila** nei sorgenti (`src/`).
   5. Aggiungi un **test di non regressione** con un file sintetico che riproduce il caso: prima deve fallire, dopo la correzione deve passare. Mettilo nella suite o nel banco dello strumento.
   6. Se le correzioni sono più di una, falle tutte sullo stesso ramo `segnalazioni-AAAA-MM-GG`, un commit per segnalazione. Nel messaggio di commit scrivi il codice della segnalazione e la descrizione generica.
6. **Pubblicazione** (solo se c'è almeno una correzione):
   1. `bash tools/batteria.sh /tmp/batteria`. Deve finire con «BATTERIA VERDE».
      - Mentre correggi usa la batteria mirata, solo sulle prove toccate: `bash tools/batteria.sh /tmp/mirata --mirata ui:<parte del nome> <suite>`. La batteria completa si fa una volta, qui, alla fine.
      - «verdi solo da sole» nella riga finale vuol dire che una prova è caduta mentre le altre giravano ed è passata rifatta da sola. Conta come verde, ma riportalo nel registro.
      - Se è rossa per colpa della correzione, sistemala e ripeti, al massimo due volte.
      - Se resta rossa, non pubblicare. Apri la PR senza unirla, scrivi nel registro l'esito `pr-in-attesa` e avvisa.
   2. Scrivi la nota di versione in un file nuovo di `src/note/` (`node tools/build/note.js nuova <nome-file>`, con `"piccola": true` per una correzione; regole in `src/note/LEGGIMI.md`), con una frase semplice su cosa ora funziona.
   3. Dopo `python3 build.py --sito`, rigenera `python3 tools/vercel_json.py` (il sito compilato non va più in git: lo compila Vercel).
      - Se `python3 tools/vercel_json.py` cambia `vercel.json` (succede solo toccando la CSP, i rinvii o gli script in linea) va nel commit: se è vecchio la build di Vercel fallisce.
   4. Fai commit e push del ramo, apri la PR verso `main` e uniscila.
      - Alla fine del corpo della PR metti la riga «🤖 Generated with [Claude Code](https://claude.com/claude-code)».
      - Nel corpo non mettere mai testi o dati delle segnalazioni.
   5. Aspetta lo stato Vercel del commit di merge. Poi `python3 tools/verifica_live.py`: deve dire «sito allineato» (pagina, ogni file e CSP identici a `dist/sito` dello stesso commit).
   6. Nel registro scrivi l'esito `pubblicata` con il link alla PR.
7. **Pulizia:** `rm -rf /tmp/segnalazioni`.
8. **Riepilogo finale.** Scrivilo in poche righe in italiano.
   - Elenca:
     - le segnalazioni nuove esaminate, per codice ed esito;
     - cosa è stato corretto, in parole semplici;
     - cosa è stato pubblicato;
     - cosa aspetta il titolare (PR in attesa, idee nuove).
   - Se non c'era niente di nuovo, scrivi solo «Nessuna segnalazione nuova».
