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
| `dati/` | dati della mappa stradale: `dati/mappa/mappa.json` elenca i 715 file (1,8 GB) che stanno nella release di GitHub `mappa-2026-12`, fuori da git |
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

1. Batteria completa verde.
2. `rm -rf sito && cp -r dist/sito sito && python3 tools/vercel_json.py`
3. Richiesta di unione verso `main`; all'unione Vercel scarica la mappa in `sito/mappa` (`node tools/mappa.mjs scarica
   sito/mappa`, controllando l'impronta di ogni file) e pubblica `sito/`. Se la mappa non arriva intera la build
   fallisce e resta online la versione precedente.
4. `python3 tools/verifica_live.py` deve rispondere «sito allineato» (pagina, codice, CSP e 30 file della mappa a caso).

### Mappa stradale fuori da git

Le tessere di strade ed edifici e gli indirizzi per provincia non stanno nel repository ma nei file della release
indicata in `dati/mappa/mappa.json`, con byte e impronta SHA-256 di ciascuno. Per aggiornarli (raro): rifare le
tessere con `tools/mappa_dati.py`, compilare, poi `node tools/mappa.mjs elenco mappa-AAAA-MM` (nuova release, nuovo
elenco) e `GITHUB_TOKEN=… node tools/mappa.mjs carica`; l'elenco nuovo entra con la richiesta di unione.

## Regole del codice

- Nel JavaScript non compaiono mai le sequenze `<!--` e `</script` (la build e la batteria lo controllano).
- I file di prova con dati personali non si copiano mai in report, schermate o commit.
- Testi, commenti e messaggi sono in italiano.
