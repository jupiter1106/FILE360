/* ZIP: crea, dividi, estrai — lo stato di un'apertura dello strumento, condiviso fra le sue parti */
// tutti i campi fin dall'inizio: così V8 tiene l'oggetto in modalità veloce (aggiunti uno alla volta, tanti campi lo
// renderebbero un dizionario, molto più lento da leggere)
export const statoZip = () => ({
  Z: undefined,
  MB: undefined,
  soloZip: undefined,
  st: undefined,
  salvaPref: undefined,
  peso: undefined,
  num: undefined,
  nomeFile: undefined,
  annullato: undefined,
  lavori: undefined,
  cifratiIn: undefined,
  main: undefined,
  lato: undefined,
  riass: undefined,
  runBtn: undefined,
  disegna: undefined,
  sezioneAzione: undefined,
  avvia: undefined,
  Estrai: undefined,
  disegnaLatoEstrai: undefined,
});
