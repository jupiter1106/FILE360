# Invia file

Invia file è la chat dello studio ([RETE.md](RETE.md)): computer e telefoni entrano una volta nella rete dello studio e da lì
si mandano messaggi e file. Codice: `src/passa-ui.js` (l'ingresso dello strumento), `src/rete-vista.js` (la vista) e
`src/passa.js` (il canale su cui viaggiano i file, l'identità del dispositivo e il lettore di QR).

Il collegamento diretto telefono–computer con un QR, senza studio, è stato tolto nella 2.17 (segnalazioni ITAOFK e
2C9XES), e con lui «Scansiona col telefono» e la firma «Col telefono»: scansione e firma si fanno sul dispositivo che si
sta usando. I vecchi link (`#c=…`, `#abbina=…`) aprono la chat dello studio.

## Il telefono nello studio

- Sul computer, il codice dello studio si mostra con il suo QR: `https://…/passa-file/#studio=CODICE`. Il codice resta
  dopo «#» e non arriva al server.
- Il telefono inquadra il QR con la fotocamera del sistema (si apre file360 con il codice già scritto) oppure, già dentro
  Invia file, con «Inquadra il QR dello studio» (solo sui dispositivi touch: `Passa.scansiona`, BarcodeDetector o jsQR
  1.4.0, Apache 2.0). Poi si tocca «Entra».
- I file tra telefono e computer passano come tra due computer dello studio: diretti sulla stessa rete, altrimenti cifrati
  dalla cassetta dello studio.

## Il canale (`Passa.Canale`)

Canale dati WebRTC negoziato (id 0), cifrato DTLS. Ogni file viaggia così:
- messaggio di apertura;
- pezzi fino a 256 KB (o il massimo del canale), con controllo del flusso: buffer fino a 8 MB, ripresa a 2 MB;
- messaggio di chiusura con l'impronta SHA-256, calcolata a pezzi.

Chi riceve ricalcola l'impronta e la conferma. Ogni 64 MB i pezzi ricevuti passano in un Blob, così i file da gigabyte
non restano in memoria. Gli altri messaggi (lo schermo condiviso) restano in `posta` per chi si mette in ascolto dopo.

## Prove

`test/suite/rete.test.js`: Invia file è solo la chat dello studio (anche dai vecchi link); il QR dello studio scrive il
codice; dal telefono «Inquadra il QR dello studio» legge con la fotocamera il QR mostrato dal computer; file identici
tra due browser, anche in coda e dalla cassetta.
