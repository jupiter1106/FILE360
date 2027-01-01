# Misure prima/dopo (build originale intatta contro build nuova)

| Prova | Originale | Nuova |
|---|---|---|
| Foglio nelle foto reali (10 scatti di un contratto, piano chiaro): trovato e ritagliato senza tagliare testo | 1 su 10 (4 non trovati, 5 tagliati male) | 10 su 10 |
| Foglio nelle foto sintetiche con angoli noti (54 scene): errore < 1,5% della diagonale | 43 su 54 | 49 su 54 |
| Righe dritte dopo il ritaglio (pendenza mediana delle righe, foto reali) | 0,5°–2,2° | 0,05°–0,38° |
| OCR su fogli non piatti, testo noto (8 pagine): errore sui caratteri medio / peggiore | 6,42% / 30,93% | 0,22% / 0,85% |
| OCR, errore sulle parole medio | 10,58% | 0,85% |
| Modifica: resto della riga identico al pixel dopo aver cambiato una parola (20 righe, 9 caratteri diversi) | 1 su 20 | 20 su 20 |

Come rifarle: `python3 test/bench/make_scans.py && node test/bench/scan_bench.js <build>`,
`python3 test/bench/make_warps.py && node test/bench/ocr_bench.js <build>`,
`python3 test/bench/make_edit.py && python3 test/bench/make_edit2.py && node test/bench/edit_bench.js <build> [--pdf prova2]`.
Le foto reali (private) non fanno parte della consegna.

## Documenti veri e pubblici (2.55)

38 documenti di Camera, INPS, ISTAT, Banca d'Italia, Comuni, banche e altri enti, 52 prove. Nel repository ci sono solo gli
indirizzi (`veri/elenco.json`) e le trascrizioni delle scansioni; i documenti si scaricano in `~/.cache/file360-veri`.
La batteria rifà tutto a ogni versione e diventa rossa se una media scende di oltre 1 punto, o una prova di oltre 6.

| Misura (media) | 2.51 | 2.55 | 2.64 | 2.73 |
|---|---|---|---|---|
| Excel: numeri da soli nella loro cella | 66,8% | 93,7% | 93,7% | 93,7% |
| Excel: numeri vicini rimasti nella stessa riga / colonna | 66,8% / 64,3% | 97,8% / 93,0% | 97,8% / 93,0% | 97,8% / 93,0% |
| Word: capoversi spezzati a metà frase | 10,0% | 6,5% | 5,5% | 0,7% (*) |
| Word: documenti con pagine in più del PDF (pagine in più) | — | 8 su 26 (15) | 2 su 26 (3) | 0 su 26 |
| Word: parole ritrovate / parole in più | 98,8% / 0,7% | 99,0% / 0,3% | 99,3% / 0,2% | 99,4% / 0,2% |
| OCR: parole giuste / parole di troppo | 91,7% / 11,8% | 93,9% / 9,1% | 93,9% / 9,1% | 93,6% / 4,8% |
| OCR: ordine di lettura | 81,9% | 87,9% | 87,9% | 88,3% |

(*) Dalla 2.73 non conta come spezzato un a capo che c'è anche nel PDF (la parola dopo sarebbe stata nella riga, o sotto c'è una riga
vuota): con questa misura la 2.64 era al 2,8%, non al 5,5%. Le parole di troppo dell'OCR scendono togliendo macchie, timbri e bordi letti
come lettere (`src/app/ocr-rumore.js`).

Dalla 2.64 intestazioni e piè di pagina si contano in ogni pagina in cui si vedono (nel file sono scritti una volta sola) e le scritte
dentro i grafici, che nel Word stanno nell'immagine, non si cercano nel testo (`grafici` in `veri/elenco.json`).

### Venti documenti mai visti (31 dicembre 2026)

Da allora i documenti sono 58 e le prove 72: venti nuovi, scelti prima di misurare e mai usati per scrivere il codice (Corte
costituzionale, INPS, MIT, Comuni, assicurazioni, bollette, un listino, una rivista medica, scansioni degli anni Sessanta e Settanta).
«Prima» è la 2.75 com'era online: dice quanto vale file360 su un documento qualunque. «Dopo» è la versione «Alla prova del nuovo», corretta guardando quei documenti.

| Misura (media) | 38 vecchi | 20 nuovi, prima | 20 nuovi, dopo |
|---|---|---|---|
| Excel: numeri da soli nella loro cella | 93,7% | 63,2% | 100% |
| Excel: numeri vicini rimasti nella stessa riga / colonna | 97,8% / 93,0% | 50,7% / 63,4% | 100% / 100% |
| Word: parole ritrovate / ordine | 99,4% / 98,6% | 99,0% / 97,1% | 99,6% / 98,9% |
| Word: capoversi spezzati a metà frase | 0,7% | 10,6% | 4,3% |
| Word: documenti con pagine in più del PDF (pagine in più) | 0 su 26 | 3 su 11 (7) | 0 su 11 |
| OCR: parole giuste / parole di troppo | 93,8% / 4,6% | 92,6% / 5,8% | 93,4% / 4,4% |
| OCR: numeri giusti / ordine di lettura | 81,2% / 88,3% | 90,7% / 82,4% | 93,3% / 83,3% |

Un orario scritto col punto («17.40») fra migliaia scritte «52.948» è giusto anche come testo, non come numero (`misura.py`).

### Linee e colori in Word (1 gennaio 2027)

`veri/aspetto.py` confronta le pagine del PDF con quelle del Word (LibreOffice): quante linee del PDF (testate, titoli, note, bordi)
ci sono ancora a meno di 6 punti, e quanta parte dei fondi colorati ha ancora lo stesso colore. Il testo sottolineato non conta.

| Misura (media sui documenti che le hanno) | Prima | Dopo |
|---|---|---|
| Word: linee ritrovate (21 documenti) | 65,7%, 13 sotto il 90% | 98,9%, nessuno sotto il 90% |
| Word: colori ritrovati (16 documenti) | 82,3%, 7 sotto il 90% | 98,6%, 1 sotto il 90% (86%) |
| Word: parole / ordine / capoversi spezzati / pagine in più | 99,5% / 98,7% / 1,8% / 0 | uguali |

Controprova su 31 estratti di due pagine mai usati per scrivere le regole: nessuno ha più pagine di prima.

Come rifarle: `node test/bench/veri_bench.js --controlla`. Dopo un miglioramento voluto il riferimento si aggiorna con
`python3 test/bench/veri/misura.py ~/.cache/file360-veri/esiti --riferimento`.
