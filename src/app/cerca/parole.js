/* La ricerca (cerca.js): le parole di una frase, senza accenti né parole comuni, e il loro confronto (radice, un errore di battitura) */
const STOP = new Set(
  (
    'a ad al alla alle allo ai agli all agli con da dal dalla dalle dei degli del della delle di e ed il lo la i gli le ' +
    'un uno una per tra fra in su sul sulla sulle negli nelle nei degli delle che come cosa nel nello se due tre piu ogni ' +
    'questo questa quello quella non ho posso puo dove quando fare fai voglio vorrei devo mi mio mia miei tue tuoi tuo file ' +
    'files documento documenti pdf strumento strumenti'
  ).split(' '),
);
export const normalize = value =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('it-IT')
    .replace(/\bpdf\s*[\/-]\s*a\b|\bpdf\s*a(?=\s*(?:[123]\s*[abu]?\b|$))/g, 'pdfa')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// radice delle parole italiane (leggera): «eliminare», «elimina», «eliminazione» → «elimin»; «separare», «separa» → «separ»
export const stem = w => {
  if (w.length < 5) return w;
  const r = w.replace(/(azioni|azione|amento|imento|mente|ando|endo|ato|ata|ati|ate|ito|ita|iti|ite|uto|are|ere|ire|isci|isce|iamo|ione|ioni)$/, '');
  const t = (r.length >= 4 ? r : w).replace(/[aeiou]$/, '');
  return t.length >= 4 ? t : w;
};
export const words = value =>
  normalize(value)
    .split(/\s+/)
    .filter(x => x && !STOP.has(x));
export const oneEditAway = (a, b) => {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0,
    j = 0,
    edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length === b.length) {
      i++;
      j++;
    } else if (a.length > b.length) i++;
    else j++;
  }
  return edits + (i < a.length || j < b.length ? 1 : 0) <= 1;
};
