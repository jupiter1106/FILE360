/* Il disegno di una pagina PDF letto parola per parola: serve a togliere una filigrana e a unire i passaggi */
const BIANCO = /[\0\t\n\f\r ]/,
  FINE = /[\0\t\n\f\r ()<>[\]{}/%]/;
// le parole di un flusso di disegno, con la posizione: { t, da, a }. Stringhe, commenti e immagini in linea non ingannano
export function* parole(s) {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (BIANCO.test(c)) {
      i++;
      continue;
    }
    const da = i;
    if (c === '%') {
      while (i < n && s[i] !== '\n' && s[i] !== '\r') i++;
      continue;
    }
    if (c === '(') {
      let liv = 0;
      do {
        if (s[i] === '\\') i++;
        else if (s[i] === '(') liv++;
        else if (s[i] === ')') liv--;
        i++;
      } while (i < n && liv);
    } else if (s.startsWith('<<', i) || s.startsWith('>>', i)) i += 2;
    else if (c === '<') {
      while (i < n && s[i] !== '>') i++;
      i++;
    } else if ('[]{}>)'.includes(c)) i++;
    else {
      i++;
      while (i < n && !FINE.test(s[i])) i++;
    }
    const t = s.slice(da, i);
    if (t === 'ID') {
      // immagine in linea: i suoi byte arrivano fino a «EI» fra due spazi
      const m = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
      m.lastIndex = i;
      const x = m.exec(s);
      i = x ? x.index + 3 : n;
    }
    yield { t, da, a: i };
  }
}
