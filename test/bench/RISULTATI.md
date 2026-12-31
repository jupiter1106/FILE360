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

Come rifarle: `node test/bench/veri_bench.js --controlla`. Dopo un miglioramento voluto il riferimento si aggiorna con
`python3 test/bench/veri/misura.py ~/.cache/file360-veri/esiti --riferimento`.
