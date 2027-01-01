# file360

Strumenti per PDF, scansioni e documenti di lavoro che funzionano **interamente nel browser**: i file dell'utente
non lasciano mai il dispositivo, non ci sono server che li ricevono e nessun servizio di intelligenza artificiale
esterno. Il sito è pubblicato su Vercel dalla cartella `sito/` del ramo `main`.

## Principi che non si negoziano

- **Privacy**: nessun file esce dal dispositivo. La CSP del sito lo impedisce anche tecnicamente.
- **Nessuna regressione**: ogni modifica passa la batteria completa prima di essere pubblicata.
- **Risultati affidabili**: ciò che file360 ricava dai documenti mostra sempre i controlli fatti.
- **Misurabile**: le prestazioni e la qualità del codice hanno numeri, un riferimento e degli obiettivi
  (`test/misure/`, [roadmap](docs/ROADMAP-STRUTTURA.md)).

## Struttura

| Cartella | Contenuto |
|---|---|
| `src/` | il codice e lo stile dell'app (`src/app/` i moduli principali, gli altri file i moduli di un solo strumento) |
| `src/vendor/`, `src/*.html` | librerie esterne (pdf.js, pdf-lib, JSZip, Tesseract, MapLibre…) e dati incorporati |
| `build.py`, `tools/` | la build (`build.py`, `tools/sitegen.py`, `tools/prerender.js`) e gli strumenti di servizio |
| `api/` | le funzioni del server su Vercel: segnalazioni, rete dello studio, cassetta (`api/_*.mjs` sono moduli, non funzioni) |
| `test/` | suite, banchi, stress test, banco di misura (`test/misure/`) e file di prova |
| `sito/` | il sito compilato, pubblicato da Vercel (non si modifica a mano); senza la mappa stradale, che Vercel scarica a ogni pubblicazione |
| `dati/` | `dati/ocr-seconda/`: il modello della seconda lettura dell'OCR (lo rifà `tools/ocr_modello.py`); dati della mappa stradale: `dati/mappa/mappa.json` elenca i 715 file (1,8 GB) che stanno nella release di GitHub `mappa-2026-12`, fuori da git |
| `docs/` | [roadmap](docs/ROADMAP-STRUTTURA.md); `docs/progetti/` (Contratti, Invia file, Rete, Vendite, Rileva AI, Segnalazioni, Analisi dello studio), `docs/revisioni/`, `docs/valutazioni/`, esempio delle chiavi del cloud |

## Comandi

```bash
node tools/mappa.mjs scarica           # una volta sola: i dati della mappa stradale (1,8 GB) in dati/mappa
python3 build.py --sito                # compila: dist/file360.html e il sito in dist/sito
```

```bash
bash tools/batteria.sh /tmp/batteria      # batteria completa (prima di ogni pubblicazione)
```

```bash
bash tools/batteria.sh /tmp/batteria --mirata ui:Privacy misure   # solo le prove indicate
```

La batteria riprende da sola: se la macchina si ferma, o una prova è rossa, lo stesso comando rifà solo le prove che non sono già
verdi con lo stesso codice. `--da-capo` le rifà tutte. `SENZA_SOTTOFONDO=1 node test/suite/pro.test.js` tiene fermo il codice che
arriva in sottofondo: mostra se a uno strumento manca un modulo che dovrebbe chiedere da sé.

```bash
node test/misure/misura.js                # banco di misura: tabella con valore, riferimento e obiettivo
```

```bash
node test/misure/misura.js --solo statiche --controlla   # le misure deterministiche, in pochi secondi
```

Il banco confronta ogni misura con `test/misure/riferimento.json`: se una misura peggiora oltre la tolleranza
(`test/misure/metriche.js`) la batteria e il controllo su GitHub diventano rossi. Quando un miglioramento è
confermato, il riferimento si aggiorna con `--aggiorna --motivo "…"`.

## Pubblicazione

Il sito compilato non sta in git: lo compila Vercel a ogni pubblicazione (`tools/vercel-build.sh`: pacchetti Python di
`tools/requisiti-build.txt`, `python3 build.py --sito`, controllo di `vercel.json`, mappa scaricata in `dist/sito/mappa`)
e pubblica `dist/sito`. La build è riproducibile: lo stesso commit dà gli stessi file qui e su Vercel.

1. La nota di versione in un file suo, `src/note/<lavoro>.json`: il numero lo dà la build (`src/note/LEGGIMI.md`).
   Subito prima di unire, `node tools/build/note.js pronta <lavoro>` e `node tools/build/note.js --controlla`.
2. Batteria completa verde. `vercel.json` cambia solo se cambiano la CSP, i rinvii o gli script in linea: allora
   `python3 tools/vercel_json.py` e nel commit, perché Vercel lo legge prima di compilare. Se è vecchio, la build di
   Vercel e il controllo su GitHub falliscono (`--controlla`) e resta online la versione precedente.
3. Richiesta di unione verso `main`. Ogni ramo ha già un'anteprima di Vercel compilata nello stesso modo (stato del
   commit su GitHub): se l'anteprima è verde, anche la pubblicazione lo sarà. Se la build o la mappa non arrivano
   intere, la build fallisce e resta online la versione precedente.
4. `python3 tools/verifica_live.py` deve rispondere «sito allineato» (pagina, codice, CSP identici a `dist/sito` dello
   stesso commit e 30 file della mappa a caso).

### Mappa stradale fuori da git

Le tessere di strade ed edifici e gli indirizzi per provincia non stanno nel repository ma nei file della release
indicata in `dati/mappa/mappa.json`, con byte e impronta SHA-256 di ciascuno. Per aggiornarli (raro): rifare le
tessere con `tools/mappa_dati.py`, compilare, poi `node tools/mappa.mjs elenco mappa-AAAA-MM` (nuova release, nuovo
elenco) e `GITHUB_TOKEN=… node tools/mappa.mjs carica`; l'elenco nuovo entra con la richiesta di unione.

## Regole del codice

- Nel JavaScript non compaiono mai le sequenze `<!--` e `</script` (la build e la batteria lo controllano).
- I file di prova con dati personali non si copiano mai in report, schermate o commit.
- Testi, commenti e messaggi sono in italiano.
