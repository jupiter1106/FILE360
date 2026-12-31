# Note di versione

Ogni lavoro scrive **un file suo** in questa cartella. Il numero non si sceglie: lo dà la build, dall'ordine di «quando».
Così due lavori paralleli si uniscono senza conflitti e senza rinumerare.

1. `node tools/build/note.js nuova nome-del-lavoro` crea `src/note/nome-del-lavoro.json`.
2. Si riempiono `nome` (il titolo della versione) e `punti`.
3. Subito prima di unire in main: `node tools/build/note.js pronta nome-del-lavoro` mette l'ora di adesso, poi
   `git fetch origin main` e `node tools/build/note.js --controlla`. Se nel frattempo è uscita un'altra versione basta
   ripetere: cambia solo l'ora della nota, le prove già verdi restano valide.

Una correzione piccola (2.77 → 2.77.1) porta `"piccola": true`. Le versioni fino alla 2.76 restano in
`src/app/versioni.js`, che è chiuso: se si aggiunge una voce lì la build si ferma e lo dice.

## Come si scrivono i punti (lo controlla `test/suite/novita.test.js`)

- Ogni punto è `[tipo, testo, strumento]`: tipo `nuovo` (prima non c'era), `meglio` (c'era e ora funziona meglio) o
  `corretto` (non funzionava come doveva); strumento è l'id dello strumento (o un elenco), se il punto ne riguarda uno.
- Una frase semplice, al massimo 180 caratteri, che dice cosa puoi fare ora, non come è fatto dentro.
- Niente parole tecniche che chi usa file360 non conosce.
- `strumenti`: gli strumenti nuovi della versione (bollino «Nuovo» per 30 giorni e pulsante «Apri» nelle novità).
- `prova`: dove si provano le funzioni nuove.
- Gli strumenti citati nei punti prendono il bollino «Aggiornato» e, all'apertura, una riga che spiega cosa è cambiato:
  il testo di ogni punto deve stare in piedi da solo.
