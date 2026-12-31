/* Evidenzia e raccogli · da dove viene ogni parte: pagina, citazione, bibliografia
   Tre modi: 'pagina' (p. 12), 'autore' (Rossi 2019, p. 12), 'nota' (M. Rossi, Titolo, Editore, Luogo 2019, p. 12). */
export const MODI = [
  ['pagina', 'Pagina', 'p. 12'],
  ['autore', 'Autore, anno', '(Rossi, 2019, p. 12)'],
  ['nota', 'Completa', 'M. Rossi, Titolo, Editore, Luogo 2019, p. 12'],
];
const pulisci = s => String(s || '').trim();
// «Mario Rossi», «Rossi, Mario», «Rossi M.» → { nome, cognome }; più autori divisi da ; e «e» & o a capo
export function autori(t) {
  return pulisci(t)
    .split(/\s*[;&\n]\s*|\s+(?:e|and)\s+/i)
    .filter(Boolean)
    .map(a => {
      if (a.includes(',')) {
        const [cognome, nome = ''] = a.split(',').map(pulisci);
        return { cognome, nome };
      }
      const p = a.split(/\s+/);
      if (p.length < 2) return { cognome: a, nome: '' };
      if (/^(\p{L}\.)+$/u.test(p.at(-1))) return { cognome: p.slice(0, -1).join(' '), nome: p.at(-1) };
      const k = p.findIndex((x, i) => i && /^(de|di|del|della|dello|dei|da|dal|van|von|le|la|lo)$/i.test(x));
      return k > 0 ? { nome: p.slice(0, k).join(' '), cognome: p.slice(k).join(' ') } : { nome: p.slice(0, -1).join(' '), cognome: p.at(-1) };
    });
}
const iniziali = n =>
  n
    .split(/[\s.]+/)
    .filter(Boolean)
    .map(x => x[0].toUpperCase() + '.')
    .join(' ');
const breve = a => (a.length > 2 ? `${a[0].cognome} et al.` : a.map(x => x.cognome).join(' e '));

// i numeri di pagina come nel libro: inizio dice che numero ha la prima pagina del file; etichette quelle scritte nel PDF
export function numeroPagina(cit, p) {
  const n = parseInt(cit?.inizio, 10);
  if (Number.isFinite(n) && String(cit.inizio).trim() !== '') return String(n + p - 1);
  return cit?.etichette?.[p - 1] || String(p);
}
export function pagine(cit, pp) {
  const v = [...new Set(pp)].map(p => numeroPagina(cit, p));
  return v.length > 1 ? `pp. ${v[0]}-${v.at(-1)}` : `p. ${v[0]}`;
}
export function fonte(cit, pp, modo, nomeFile = '') {
  const pag = pagine(cit, pp),
    a = autori(cit?.autore);
  if (modo === 'autore' && (a.length || cit?.titolo))
    return `${[a.length ? breve(a) : pulisci(cit.titolo), pulisci(cit.anno)].filter(Boolean).join(', ')}, ${pag}`;
  if (modo === 'nota' && (a.length || cit?.titolo)) return `${voce(cit, false)}, ${pag}`;
  return nomeFile ? `${nomeFile}, ${pag}` : pag;
}
// la voce della bibliografia: cognome prima (per l'ordine alfabetico) o dopo (nelle note)
export function voce(cit, prima = true) {
  const a = autori(cit?.autore).map(x => (prima ? [x.cognome, iniziali(x.nome)] : [iniziali(x.nome), x.cognome]).filter(Boolean).join(' '));
  return [a.join(', '), pulisci(cit?.titolo), pulisci(cit?.editore), [pulisci(cit?.luogo), pulisci(cit?.anno)].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');
}
export const haCitazione = cit => !!(pulisci(cit?.autore) || pulisci(cit?.titolo));
// ciò che il PDF dice di sé, quando non è il nome di un programma o di un file
export async function daPdf(pdfjs) {
  const out = {};
  try {
    const { info } = await pdfjs.getMetadata(),
      buono = t =>
        t && !/\.(docx?|pdf|indd|xlsx?|pptx?|tex|qxd)$|^(microsoft|untitled|senza titolo|documento\d*$|utente|user|admin|owner)/i.test(t.trim())
          ? t.trim()
          : '';
    out.titolo = buono(info?.Title);
    out.autore = out.titolo ? buono(info?.Author) : '';
    const e = await pdfjs.getPageLabels();
    if (e && e.some((x, i) => x && x !== String(i + 1))) out.etichette = e;
  } catch {}
  return out;
}
