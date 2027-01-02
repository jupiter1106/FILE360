/* file360 · Le colonne di importi e di date di una scansione, rilette una casella alla volta. Nei fax il primo motore divide male le righe
   («1454,44-» al posto di «145,43-»), e chi rilegge le sue parole rilegge ritagli sbagliati. Qui le caselle si cercano
   nell'inchiostro: la colonna la danno gli importi già letti bene, le righe i vuoti bianchi fra un numero e l'altro. Ogni casella si
   legge in due modi (sfocata quanto basta a chiudere le lettere sgranate; un po' più stretta): se concordano vale quella lettura, sennò si
   tengono tutte, e a scegliere è il conto che torna (ocr-saldi.js) o chi rivede.
   Solo immagini e testo: il motore è quello di ocr-seconda.js. */
const PULITO = /^[+-]?\d{1,3}(\.\d{3})*,\d{2}-?$/;
const QUASI = /\d[.,]\d{2}-?$/;
const DATA = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})$/;
const SIMILI = { A: 8, O: 0, o: 0, D: 0, Q: 0, I: 1, l: 1, i: 1, Z: 2, z: 2, S: 5, s: 5, G: 6, b: 6, T: 7, B: 8, H: 8, g: 9, q: 9 };
const cifre = s => s.replace(/\D/g, '');

/* ciò che si è letto come importo scritto per bene, o null. simili = anche le lettere che somigliano a una cifra */
export function importoLetto(s, simili = false) {
  let t = s
    .replace(/[–—−]/g, '-')
    .replace(/[\s'‘’"“”«»*~_|]/g, '')
    .replace(/[.,;:]+$/, '');
  if (simili) t = [...t].map(c => SIMILI[c] ?? c).join('');
  const m = t.match(/^([+-]?)[.,]?(\d{1,3}(?:[.,]?\d{3})*)[.,](\d{2})(-?)$/);
  if (!m || (m[1] && m[4])) return null;
  const intero = m[2].replace(/[.,]/g, '');
  if (intero.length > 1 && intero[0] === '0') return null;
  return m[1] + intero.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + m[3] + m[4];
}

/* ciò che si è letto come data vera («07,05.2026» → «07.05.2026»), o null. c = la colonna: il segno che usa e i suoi anni */
function dataLetta(s, c) {
  const t = s.replace(/[\s'‘’"“”«»*~_|]/g, '').replace(/[.,;:]+$/, ''),
    m = t.match(/^(\d{2})[/.,:-]?(\d{2})[/.,:-]?((?:19|20)\d{2}|\d{2})$/);
  if (!m || !+m[1] || +m[1] > 31 || !+m[2] || +m[2] > 12 || m[3].length !== c.anno.length || Math.abs(m[3] - c.anno) > 1) return null;
  // un anno che in quella colonna non ha nessun'altra data: l'ultima cifra è letta male («05/05/2025» fra date del 2026)
  const anno = c.anni.length > 5 && c.anni.filter(x => x === m[3]).length < 2 ? c.anno : m[3];
  return m[1] + c.fra + m[2] + c.fra + anno;
}

const piuComune = v => [...v].sort((a, b) => v.filter(x => x === b).length - v.filter(x => x === a).length)[0];
const mediana = v => [...v].sort((a, b) => a - b)[v.length >> 1];

/* le colonne: importi (o date) con lo stesso bordo destro. Restituisce [{x0, x1, da, a}] in pixel (da-a: dove si cerca) */
function colonneDi(parole, altre, alta, date) {
  const col = [];
  for (const w of parole) {
    const c = col.find(k => Math.abs(k.x1 - w.bbox.x1) < alta * 0.9);
    if (c) {
      c.x1 += (w.bbox.x1 - c.x1) / ++c.n;
      c.x0 = Math.min(c.x0, w.bbox.x0);
      c.y0 = Math.min(c.y0, w.bbox.y0);
      c.y1 = Math.max(c.y1, w.bbox.y1);
      c.sx.push(w.bbox.x0);
      c.testi.push(w.text.trim());
    } else col.push({ testi: [w.text.trim()], x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, n: 1, sx: [w.bbox.x0] });
  }
  // in un fax quasi illeggibile di importi interi ne restano uno o due: bastano, se altri numeri finiscono sulla stessa linea
  const fila = c => altre.filter(w => Math.abs(w.bbox.x1 - c.x1) < alta * 0.9).length;
  const buone = col.filter(c => c.n > 2 || (!date && fila(c) > 4)).sort((a, b) => a.x1 - b.x1);
  buone.forEach((c, i) => {
    // le date sono tutte larghe uguali, un importo può essere più lungo di quelli letti
    c.da = Math.round(Math.max(0, date ? mediana(c.sx) - alta * 0.5 : Math.min(c.x0 - alta * 1.7, c.x1 - alta * 8), i ? buone[i - 1].x1 + alta * 0.6 : 0));
    c.a = Math.round(c.x1 + alta * (date ? 0.6 : 1.1));
    c.date = date;
  });
  return buone.filter(c => c.a - c.da > alta * 2);
}

// le righe di inchiostro di una colonna: [{y0, y1, x0, x1}]; le linee verticali della tabella non contano
function caselleDi(img, c, alta, da, a) {
  const { w, g } = img,
    x1 = Math.min(w, c.a),
    larga = x1 - c.da,
    scuro = new Uint32Array(larga),
    nero = (x, y) => g[y * w + x] < 128;
  for (let y = da; y < a; y++) for (let x = 0; x < larga; x++) if (nero(c.da + x, y)) scuro[x]++;
  const linea = Array.from(scuro, n => n > (a - da) * 0.5);
  const out = [];
  let u = null,
    vuote = 0;
  const chiudi = () => {
    if (u && u.y1 - u.y0 > alta * 0.45 && u.y1 - u.y0 < alta * 2.2) out.push(u);
    u = null;
  };
  for (let y = da; y < a; y++) {
    let n = 0,
      s = -1,
      d = -1;
    for (let x = 0; x < larga; x++)
      if (!linea[x] && nero(c.da + x, y)) {
        n++;
        if (s < 0) s = x;
        d = x;
      }
    if (n > 1 && n < larga * 0.8) {
      u ||= { y0: y, y1: y, x0: s, x1: d };
      u.y1 = y + 1;
      u.x0 = Math.min(u.x0, s);
      u.x1 = Math.max(u.x1, d + 1);
      vuote = 0;
    } else if (u && ++vuote > alta * 0.14) chiudi();
  }
  chiudi();
  // a sinistra può arrivare la fine della descrizione: conta ciò che sta prima del primo vuoto largo, da destra
  for (const k of out) {
    let vuoto = 0;
    for (let x = k.x1 - 1; x >= k.x0 && vuoto < alta * 1.3; x--) {
      let n = 0;
      if (!linea[x]) for (let y = k.y0; y < k.y1; y++) if (nero(c.da + x, y)) n++;
      if (n > 1) ((vuoto = 0), (k.sx = x));
      else vuoto++;
    }
    k.x0 = k.sx ?? k.x0;
  }
  return out.map(k => ({ y0: k.y0, y1: k.y1, x0: k.x0 + c.da, x1: k.x1 + c.da }));
}

// come sono scritte le date: il segno fra giorno, mese e anno, e gli anni
function formato(testi) {
  const pezzi = testi.map(t => t.match(DATA)),
    anni = pezzi.map(m => m[4]);
  return { fra: piuComune(pezzi.map(m => m[2])), anni, anno: piuComune(anni) };
}

/* «5a, 28», «12.636, 18», «20/94 2026»: un importo o una data spezzati in due contano per trovare la colonna */
function spezzati(righe) {
  const out = [];
  for (const l of righe) {
    const ws = (l.words || []).filter(w => w.bbox && (w.text || '').trim());
    ws.forEach((w, i) => {
      let t = w.text.trim();
      for (let j = i + 1; j < ws.length && j < i + 4; j++) {
        const d = ws[j].text.trim(),
          b = ws[j].bbox,
          prima = ws[j - 1];
        if (b.x0 - prima.bbox.x1 > (b.y1 - b.y0) * 1.3) break;
        let text = '';
        if (j === i + 1 && /\d/.test(t + d) && /[.,]$/.test(t) && /^\w{2}-?$/.test(d) && !/^\d\d[/.-]\d\d[.,]$/.test(t)) text = t + d;
        // «09. 04. 26», «05,04 26», «20/94 2026»
        t += (/^\d\d$/.test(d) || /^(19|20)\d\d$/.test(d)) && /\d$/.test(t) ? '.' + d : d;
        const data = t.replace(/[,:]/g, '.').match(/^(\d\d)([/.-])(\d\d)[/.-]+(\d\d|(?:19|20)\d\d)$/);
        if (data) text = data[1] + data[2] + data[3] + data[2] + data[4];
        if (text) out.push({ text, bbox: { x0: w.bbox.x0, y0: Math.min(w.bbox.y0, b.y0), x1: b.x1, y1: Math.max(w.bbox.y1, b.y1) } });
      }
    });
  }
  return out;
}

/* colonne che forse sono di date, quando il primo motore non ne ha letta quasi nessuna («H#A026», «LETI»): pezzi larghi uguali che
   cominciano tutti alla stessa altezza. Restituisce [{c: la colonna, prova: qualche casella da leggere per saperlo}] */
export function forseDate(img, righe) {
  const parole = righe.flatMap(l => (l.words || []).filter(w => w.bbox && (w.text || '').trim())),
    lette = parole.filter(w => DATA.test(w.text.trim())),
    alte = parole.filter(w => (w.confidence ?? 0) > 80).map(w => w.bbox.y1 - w.bbox.y0);
  if (alte.length < 5) return [];
  const alta = mediana(alte),
    gruppi = [];
  // un importo letto bene non è una data rovinata: «2.288,27» e «2.010,89» cominciano alla stessa altezza anche loro
  const importo = w => PULITO.test(w.text.trim()) && (w.confidence ?? 0) > 60;
  const forse = parole.filter(w => (/\d/.test(w.text) && !importo(w)) || (w.confidence ?? 0) <= 60).map(w => w.bbox);
  for (const b of [...forse, ...nonLetti(img, parole, alta)]) {
    const g = gruppi.find(k => Math.abs(k.x0 - b.x0) < alta * 0.4);
    if (g) {
      g.ws.push(b);
      g.x0 += (b.x0 - g.x0) / g.ws.length;
    } else gruppi.push({ x0: b.x0, ws: [b] });
  }
  const out = [];
  for (const { x0, ws } of gruppi) {
    if (ws.length < 5) continue;
    const pezzi = ws
      .map(b => ({
        y0: Math.round((b.y0 + b.y1) / 2 - alta * 0.6),
        y1: Math.round((b.y0 + b.y1) / 2 + alta * 0.6),
        x0: b.x0,
        x1: fineInchiostro(img, b, alta),
      }))
      .sort((a, b) => a.y0 - b.y0);
    const largo = mediana(pezzi.map(k => k.x1 - k.x0)),
      uguali = pezzi.filter(k => Math.abs(k.x1 - k.x0 - largo) < alta * 0.7);
    if (largo < alta * 4 || largo > alta * 11 || uguali.length < 5 || uguali.length < pezzi.length * 0.4) continue;
    const c = { x0, x1: x0 + largo, da: Math.max(0, Math.round(x0 - alta * 0.5)), a: Math.round(x0 + largo + alta * 0.6), alta, date: true, nuova: true };
    c.y0 = pezzi[0].y0;
    c.y1 = pezzi[pezzi.length - 1].y1;
    // dove le date si leggono già la colonna si trova da sola
    if (lette.filter(w => Math.abs(w.bbox.x1 - c.x1) < alta * 0.9).length > 2 || out.some(o => o.c.da < c.a && o.c.a > c.da)) continue;
    out.push({ c, prova: uguali.filter((_, i) => i % Math.ceil(uguali.length / 6) === 0).map(b => ({ b, c, ws: [] })) });
  }
  return out;
}
/* l'inchiostro che il primo motore non ha letto affatto, accanto alle righe che ha letto: a volte salta una colonna intera */
function nonLetti({ w, h, g }, parole, alta) {
  const centri = parole
      .filter(p => p.bbox.y1 - p.bbox.y0 < alta * 1.6)
      .map(p => (p.bbox.y0 + p.bbox.y1) / 2)
      .sort((a, b) => a - b),
    righe = [];
  for (const y of centri) if (!righe.length || y - righe[righe.length - 1] > alta * 0.6) righe.push(y);
  const nero = righe.map(y => {
      const n = new Uint16Array(w);
      for (let j = Math.max(0, Math.round(y - alta * 0.5)); j < Math.min(h, y + alta * 0.5); j++) for (let x = 0; x < w; x++) if (g[j * w + x] < 128) n[x]++;
      return n;
    }),
    // le linee verticali di una tabella
    linea = Array.from({ length: w }, (_, x) => nero.filter(n => n[x] > alta * 0.9).length > righe.length * 0.5),
    out = [];
  righe.forEach((y, i) => {
    const mie = parole.filter(p => p.bbox.y0 < y && p.bbox.y1 > y);
    let da = -1,
      a = -1;
    for (let x = 0; x <= w; x++) {
      const qui = x < w && nero[i][x] > 1 && !linea[x];
      if (qui && da < 0) da = x;
      if (qui) a = x;
      else if (da >= 0 && (x === w || x - a > alta * 0.9)) {
        if (a - da > alta * 2 && !mie.some(p => p.bbox.x0 < a && p.bbox.x1 > da)) out.push({ x0: da, x1: a + 1, y0: y - alta / 2, y1: y + alta / 2 });
        da = -1;
      }
    }
  });
  return out;
}
// fin dove arriva l'inchiostro che comincia lì, prima di uno spazio largo
function fineInchiostro({ w, h, g }, b, alta) {
  const y0 = Math.max(0, Math.round(b.y0)),
    y1 = Math.min(h, Math.round(b.y1));
  let fine = Math.round(b.x0);
  for (let x = fine; x < w && x - fine < alta * 1.1; x++) {
    let n = 0;
    for (let y = y0; y < y1; y++) if (g[y * w + x] < 128) n++;
    if (n > 1) fine = x + 1;
  }
  return fine;
}
/* sono date? lette = ciò che si è letto nelle caselle di prova. Se sì, come sono scritte */
export function sonoDate(c, lette) {
  const segno = x => (x === ',' ? '.' : /[/.-]/.test(x) ? x : '/');
  const buone = lette.flatMap(({ t }) => {
    const m = t.replace(/\s/g, '').match(/^(\d{2})([/.,:-]?)(\d{2})[/.,:-]?((?:19|20)\d{2}|\d{2})$/);
    if (!m || (!m[2] && /^\d{4}\D\d\d$/.test(m[0]))) return []; // «2010,89» è un importo
    return +m[1] && +m[1] < 32 && +m[3] && +m[3] < 13 ? [m[1] + segno(m[2]) + m[3] + segno(m[2]) + m[4]] : [];
  });
  return buone.length > 1 && buone.length >= lette.length * 0.3 ? Object.assign(c, formato(buone)) : null;
}

/* il segno fra giorno, mese e anno, e l'anno, come si leggono nella rilettura: la prima volta («01.01.2626», «05/04/26») potevano
   essere sbagliati, e allora non tornava nessuna data. date = [{k, lette, scelta, certa}] */
export function rivediFormato(date) {
  for (const c of new Set(date.map(x => x.k.c))) {
    const mie = date.filter(x => x.k.c === c),
      buone = mie
        .flatMap(x => x.lette.map(l => l.t.replace(/\s/g, '').replace(/,/g, '.')))
        .filter(t => DATA.test(t) && +t.slice(0, 2) < 32 && +t.slice(3, 5) < 13);
    if (buone.length < 4) continue;
    const { fra, anni, anno } = formato(buone);
    if (fra === c.fra && anno === c.anno) continue;
    Object.assign(c, { fra, anni, anno });
    for (const x of mie) {
      if (x.certa && dataLetta(x.scelta.testo, c) === x.scelta.testo) continue;
      x.certa = false;
      x.scelta = scegliImporto(x.k, x.lette);
    }
  }
}

/* le caselle da rileggere di una pagina: [{b: dove sta, c: la sua colonna, ws: le parole lette lì, righe: a cui appartengono}] */
export function importiDaRileggere(img, righe, trovate = []) {
  const parole = righe.flatMap(l => (l.words || []).filter(w => w.bbox && (w.text || '').trim()).map(w => ({ w, l }))),
    testo = w => w.text.trim(),
    tutti = [...parole.map(x => x.w), ...spezzati(righe)],
    date = tutti.filter(w => DATA.test(testo(w))),
    importi = tutti.filter(w => (QUASI.test(testo(w)) || /\d.*[.,]\w\w-?$/.test(testo(w))) && !DATA.test(testo(w))),
    numeri = parole.map(x => x.w).filter(w => /\d/.test(testo(w)) && !DATA.test(testo(w))),
    gruppi = [],
    out = [];
  for (const [tipo, lista] of [
    [false, importi],
    [true, date],
  ]) {
    if (lista.length < 3 || (!tipo && !lista.some(w => PULITO.test(testo(w))))) continue;
    const alta = mediana(lista.map(w => w.bbox.y1 - w.bbox.y0));
    gruppi.push({ tipo, alta, col: colonneDi(lista, numeri, alta, tipo) });
  }
  if (trovate.length) {
    const g = gruppi.find(x => x.tipo);
    if (g) g.col.push(...trovate);
    else gruppi.push({ tipo: true, alta: trovate[0].alta, col: trovate });
  }
  // «05,04 26»: i pezzi di una colonna di date non sono importi
  const diDate = gruppi.filter(g => g.tipo).flatMap(g => g.col);
  for (const g of gruppi) if (!g.tipo) g.col = g.col.filter(c => !diDate.some(d => c.x1 > d.da && c.x1 < d.a + g.alta));
  // le colonne di una tabella cominciano e finiscono insieme: dove una si è persa, le altre dicono fin dove cercare
  const su = Math.min(...gruppi.flatMap(g => g.col.map(c => c.y0 - g.alta * 6))),
    giu = Math.max(...gruppi.flatMap(g => g.col.map(c => c.y1 + g.alta * 6)));
  for (const { tipo, alta, col } of gruppi) {
    const bene = (w, c) => (tipo ? DATA.test(testo(w)) && dataLetta(testo(w), c) === testo(w) : PULITO.test(testo(w))) && (w.confidence ?? 0) >= 85 && !w.altra;
    for (const c of col) {
      c.alta = alta;
      if (tipo && c.testi) Object.assign(c, formato(c.testi));
      else if (tipo) c.anni ||= [];
      else if (date.length) c.comeDate = formato(date.map(testo));
      const caselle = caselleDi(img, c, alta, Math.max(0, Math.round(su)), Math.min(img.h, Math.round(giu)))
        .map(b => {
          const miei = parole.filter(({ w }) => {
            const x = (w.bbox.x0 + w.bbox.x1) / 2,
              y = (w.bbox.y0 + w.bbox.y1) / 2;
            return x > (tipo ? c.da : b.x0 - alta) && x < c.a && y > b.y0 - alta * 0.3 && y < b.y1 + alta * 0.3;
          });
          return { b, c, fuori: b.y1 < c.y0 || b.y0 > c.y1, ws: miei.map(x => x.w).sort((p, q) => p.bbox.x0 - q.bbox.x0), righe: miei.map(x => x.l) };
        })
        // un IBAN o un codice lungo che passa sopra la colonna non è una data
        .filter(k => !tipo || !k.ws.some(w => w.bbox.x1 - w.bbox.x0 > (c.x1 - c.x0) * 1.5))
        // le intestazioni sopra la colonna non contano; «03.04.», senza l'anno, sì
        .filter(
          k =>
            !k.ws.length ||
            k.ws.some(w => (w.confidence ?? 0) < 92 || (tipo ? DATA : PULITO).test(testo(w))) ||
            (tipo && (dataLetta(k.ws.map(testo).join(''), c) || k.ws.some(w => /^\d\d[/.-]\d\d[/.-]?$/.test(testo(w))))),
        )
        .filter(k => !k.ws.length || (k.b.y0 > c.y0 && k.b.y1 < c.y1) || k.ws.some(w => /\d/.test(w.text)));
      const male = k => k.ws.length !== 1 || !bene(k.ws[0], c),
        tutte = caselle.filter(male).length > caselle.length * 0.15;
      for (const k of caselle) if (tutte || male(k)) out.push({ ...k, male: male(k) });
    }
  }
  return out.sort((a, b) => b.male - a.male);
}

/* la casella di un tratto già letto (un IBAN): la sua riga, con un po' di spazio ai lati se mancano caratteri */
export function casellaDelTratto(ws, mancano = 0) {
  const y0 = Math.round(mediana(ws.map(w => w.bbox.y0))),
    y1 = Math.round(mediana(ws.map(w => w.bbox.y1))),
    x0 = Math.min(...ws.map(w => w.bbox.x0)),
    x1 = Math.max(...ws.map(w => w.bbox.x1)),
    alta = Math.max(8, y1 - y0),
    largo = alta * (1 + 0.7 * mancano);
  return { b: { x0: x0 - largo, x1: x1 + largo, y0, y1 }, c: { da: 0, a: Infinity, alta } };
}
// lo stesso per un numero in mezzo ad altre parole: le vicine devono restare fuori
export function casellaStretta(ws) {
  const { b, c } = casellaDelTratto(ws);
  return { b, c: { ...c, da: b.x0 + c.alta * 0.8, a: b.x1 - c.alta } };
}

// due letture uguali e sicure che non sono né un importo né una data: lì c'è altro testo
export const altroTesto = ([a, b]) => !!b && a.t === b.t && a.p >= 0.9 && b.p >= 0.9;
// due motori diversi, la stessa lettura: basta questa
export const confermata = ({ c, ws }, { t, p }) => {
  const leggi = c.date ? s => dataLetta(s, c) : importoLetto,
    a = p >= 0.9 && ws.length === 1 && ws[0].text.trim();
  return !!a && leggi(a) === a && leggi(t) === a;
};

/* un numero dubbio riletto in tutti i MODI: la lettura su cui almeno tre sono d'accordo, {testo, voti}, o null */
const segno = s =>
  s
    .replace(/[–—−]/g, '-')
    .replace(/^[^\p{L}\p{N}+-]+|[^\p{L}\p{N}%-]+$/gu, '')
    .replace(/\s+/g, ' ');
export const stessoSegno = (a, b) => segno(a).replace(/[\s.,]/g, '') === segno(b).replace(/[\s.,]/g, '');
export function accordo(lette) {
  const t = lette.map(x => segno(x.t)).filter(Boolean),
    v = t.map(x => t.filter(y => stessoSegno(x, y)).length),
    n = Math.max(0, ...v);
  return n > 2 ? { testo: piuComune(t.filter((_, i) => v[i] === n)), voti: n } : null;
}

/* i modi di leggere una casella, [sfoca, stretta]: i primi due sempre, gli altri finché il risultato non è sicuro */
export const MODI = [
  [1, 1],
  [1, 0.85],
  [0, 1],
  [1.4, 1],
  [0.6, 1.15],
];
/* il ritaglio della casella in grigi: sfoca = quanto (1: chiude i puntini di un fax), stretta = quanto si restringe */
export function ritaglioCasella(img, { b, c }, sfoca = 1, stretta = 1) {
  const alta = c.alta,
    m = Math.round((b.y1 - b.y0) * 0.22) + 1,
    x0 = Math.max(0, Math.round(Math.max(c.da, b.x0 - alta * 0.5))),
    x1 = Math.min(img.w, Math.round(Math.min(c.a + alta * 0.2, b.x1 + alta * 0.5))),
    y0 = Math.max(0, b.y0 - m),
    y1 = Math.min(img.h, b.y1 + m),
    w = x1 - x0,
    h = y1 - y0;
  if (w < 6 || h < 6) return null;
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) g.set(img.g.subarray((y0 + y) * img.w + x0, (y0 + y) * img.w + x1), y * w);
  const s = (sfoca * alta * 2) / 27;
  return ristretto({ w, h, g: s > 0.3 ? sfocato(g, w, h, s) : g }, stretta);
}
function ristretto(r, quanto) {
  if (quanto === 1) return r;
  const w = Math.round(r.w * quanto),
    g = new Uint8Array(w * r.h);
  for (let x = 0; x < w; x++) {
    const a = Math.min(r.w - 1, Math.max(0, (x + 0.5) / quanto - 0.5)),
      i = Math.floor(a),
      j = Math.min(r.w - 1, i + 1);
    for (let y = 0; y < r.h; y++) g[y * w + x] = Math.round(r.g[y * r.w + i] * (1 - a + i) + r.g[y * r.w + j] * (a - i));
  }
  return { w, h: r.h, g };
}
function sfocato(g, w, h, s) {
  const r = Math.ceil(s * 2.5),
    k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))),
    tot = k.reduce((a, b) => a + b, 0),
    passa = (da, lunga, alta, passo, altro) => {
      const out = new Float32Array(da.length);
      for (let y = 0; y < alta; y++)
        for (let x = 0; x < lunga; x++) {
          let t = 0;
          for (let i = -r; i <= r; i++) t += k[i + r] * da[y * altro + Math.min(lunga - 1, Math.max(0, x + i)) * passo];
          out[y * altro + x * passo] = t / tot;
        }
      return out;
    };
  return Uint8Array.from(passa(passa(g, w, h, 1, w), h, w, w, 1), Math.round);
}

/* le letture di una casella messe insieme: nuove = [{t, p}], oltre a ciò che c'era.
   Restituisce {testo, altre: le altre letture possibili, conf, voti, forse: davanti c'è una macchia che può essere un meno}, o null */
export function scegliImporto({ c, ws }, nuove) {
  // una colonna di date di cui il primo motore non ne ha letta nessuna
  if (!c.date && c.comeDate && !nuove.some(x => importoLetto(x.t)) && nuove.some(x => dataLetta(x.t, c.comeDate)))
    return scegliImporto({ c: { ...c, ...c.comeDate, date: true }, ws }, nuove);
  const leggi = c.date ? s => dataLetta(s, c) : importoLetto,
    conf = Math.min(100, ...ws.map(w => w.confidence ?? 0)),
    prima = ws.length ? leggi(ws.map(w => w.text.trim()).join(' ')) : null,
    lette = nuove.map(({ t, p }) => ({ v: leggi(t), p, t })),
    buone = lette.filter(x => x.v),
    uguali = (a, b) => cifre(a) === cifre(b);
  // «1.94B,31»: se nessuna lettura è pulita vale quella con la cifra che somiglia alla lettera, da rivedere
  const quasi = c.date ? [] : lette.filter(x => !x.v).flatMap(x => importoLetto(x.t, true) || []);
  if (!buone.length && !quasi.length) return null;
  // ogni valore con i suoi voti: quello letto in più modi, a pari merito il più sicuro
  const voti = [];
  const vota = (v, p, peso) => {
    const x = voti.find(y => uguali(y.v, v));
    if (x) {
      x.n += peso;
      x.p = Math.max(x.p, p);
      if (SEGNO.test(v)) x.v = v; // il segno si perde facilmente: basta che l'abbia visto una lettura
    } else voti.push({ v, p, n: peso });
  };
  buone.forEach(x => vota(x.v, x.p, 1));
  if (prima) vota(prima, conf / 100, 0.9);
  quasi.forEach(v => vota(v, 0.4, 0.3));
  voti.sort((a, b) => b.n - a.n || b.p - a.p);
  const { v: testo, n, p } = voti[0],
    pari = voti.length > 1 && voti[1].n > n - 0.8; // due letture diverse con gli stessi voti
  return {
    testo,
    altre: voti.slice(1).map(x => x.v),
    conf: Math.round(Math.min(n > 1.5 ? 90 : 60, p * 100)),
    voti: n,
    dubbia: n < 1.5 || pari || (n < 2.5 && p < 0.7),
    forse: !c.date && !SEGNO.test(testo) && buone.some(x => uguali(x.v, testo) && /^[^\p{L}\d+]/u.test(x.t)),
  };
}
const SEGNO = /^-|-$/;

/* «.3.067,42»: in una colonna dove gli altri importi hanno il meno davanti, la macchia è un meno. scelte = [[casella, scelta]…] */
export function segniPersi(scelte) {
  for (const c of new Set(scelte.map(([k]) => k.c))) {
    const mie = scelte.filter(([k, s]) => k.c === c && s).map(x => x[1]);
    if (mie.filter(s => s.testo.startsWith('-')).length < 3) continue;
    for (const s of mie) if (s.forse) s.testo = '-' + s.testo;
  }
}

/* l'accordo sulla rilettura di prima («500» → «SDD») si può proporre? Una parola deve esistere, o essere una sigla che in quella pagina si
   legge anche altrove; un numero deve avere la forma di un importo, di una data vera o di un numero lungo come quello letto.
   {isWord, sigle: quelle lette bene nella pagina, fra: il segno fra giorno, mese e anno, anni: quelli della pagina} */
const SIGLE = new Set(['SDD', 'POS', 'ATM', 'F24', 'VS', 'IVA', 'SRL', 'SPA', 'SEPA', 'CBI', 'ABI', 'CAB', 'CRO', 'TRN', 'RID', 'MAV', 'RAV', 'PEC', 'BIC']);
export function proponibile(testo, prima, { isWord, sigle = new Set(), fra = '/', anni = new Set(), voti = 5 }) {
  if (/\p{L}/u.test(testo)) {
    // «SOD», «5DD»: una sigla nota con una O al posto di una D
    const nota = [...sigle, ...SIGLE].find(x => x.replace(/[O0Q]/g, 'D') === testo.replace(/[O0Q]/g, 'D').replace(/5/g, 'S'));
    if (/^(F24|[\p{Lu}05]{2,4})$/u.test(testo)) return nota || null;
    return /^\p{L}{3,}$/u.test(testo) && isWord(testo.toLowerCase()) ? testo : null;
  }
  const d = testo.match(/^(\d{2})[/.:,-]?(\d{2})[/.:,-]?((?:19|20)\d{2})$/);
  if (d && anni.size && !anni.has(d[3])) return null; // un anno che nella pagina non c'è
  if (d) return +d[1] && +d[1] < 32 && +d[2] && +d[2] < 13 ? d[1] + fra + d[2] + fra + d[3] : null;
  const perc = testo.replace(/^(\d{1,2})[.,](\d+)%+$/, '$1,$2%');
  if (perc.endsWith('%')) return perc;
  if (PULITO.test(testo)) {
    if (Math.abs(cifre(testo).length - cifre(prima).length) > 1) return null;
    return /^-/.test(prima) && !testo.includes('-') ? '-' + testo : testo; // il meno si perde, non si inventa
  }
  // «00320203» → «800320203»: un numero lungo può aver perso la prima cifra
  const lungo = prima.replace(/^\W+|\W+$/g, '').length;
  return /^\d{3,}$/.test(testo) && voti > (testo.length > 7 ? 3 : 4) && (testo.length === lungo || (testo.length > 7 && testo.length === lungo + 1))
    ? testo
    : null;
}

/* mette la lettura scelta nella riga: la prima parola della casella diventa l'importo, le altre escono; se lì non si era letto niente
   l'importo entra nella riga più vicina. Restituisce le parole tolte e quella messa */
export function mettiImporto(righe, { b, c, ws, righe: sue }, { testo, altre, conf, dubbia, daVicine }) {
  const alta = c.alta,
    bbox = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
  let w = ws[0],
    l = sue[0];
  if (!w) {
    const cy = (b.y0 + b.y1) / 2,
      lontana = x => Math.abs((x.bbox.y0 + x.bbox.y1) / 2 - cy);
    l = righe.filter(x => x.bbox && x.words?.length).sort((p, q) => lontana(p) - lontana(q))[0];
    if (!l || lontana(l) > alta * 1.2) return { tolte: [] };
    w = { text: '' };
    const i = l.words.findIndex(x => x.bbox.x0 > b.x0);
    l.words.splice(i < 0 ? l.words.length : i, 0, w);
  }
  // com'era la prima lettura: se la pagina è quasi illeggibile lo resta anche con le date ricostruite (ocr-pagina.js)
  if (daVicine && ws.length) w.era = Math.min(...ws.map(x => x.confidence ?? 0));
  Object.assign(w, { text: testo, confidence: conf, bbox, letture: altre });
  delete w.altra;
  if (dubbia && altre.length) w.altra = altre[0];
  else if (dubbia) w.dubbia = true;
  const tolte = ws.slice(1);
  for (const r of new Set([l, ...sue])) {
    r.words = r.words.filter(x => !tolte.includes(x));
    r.text = r.words.map(x => x.text).join(' ');
  }
  return { tolte, messa: w };
}
