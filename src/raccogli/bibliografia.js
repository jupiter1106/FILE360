import { compatta, testo } from './lettura.js';
/* Evidenzia e raccogli · le fonti citate
   In fondo a un articolo o a un capitolo c'è l'elenco delle fonti (o delle note finali). Qui lo si legge una volta sola, quando serve,
   e si trova a quale voce rimanda ogni richiamo del testo: un numero in alto (¹², 3-5), fra parentesi quadre ([12], [3, 5]) o tonde,
   oppure autore e anno (Rossi, 2019). Se un richiamo può andare a più voci diverse non si collega: meglio niente che sbagliato.
   voce: { n, pz: [{ p, a, z }], anni, nomi, altri }; pz è una lista di pezzi, ognuno dentro un blocco solo della sua pagina. */
const TITOLO =
  /^(?:(?:\d{1,2}|[IVX]{1,4})[.)]?\s*)?(?:bibliografia(?: e (?:note|sitografia)| essenziale| citata)?|(?:riferimenti|note) bibliografic(?:i|he)|note(?: finali)?|riferimenti|fonti|opere citate|references|works cited|literature cited|bibliography|endnotes|notes)(?:\s*\/\s*\p{L}+)?\s*:?$/iu;
const alta = w => w.q[3] - w.q[1];
// 12 → [12] · 3-5 → [3, 4, 5] · 8,9 → [8, 9]; niente se non sono numeri di fonti: «0,53–0,81» è un intervallo di confidenza
const numeri = (s, quanti) => {
  const out = s.split(/[,;]/).flatMap(x => {
    const [a, b] = (x.match(/\d+/g) || []).map(Number);
    return b == null ? [a] : b > a ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [0];
  });
  return /(?<!\d)0/.test(s) || out.includes(0) ? [] : out.filter(n => n <= quanti);
};
const SERIE = '\\d{1,3}(?:\\s*[-–,;]\\s*\\d{1,3})*';
const ANNO = /(?<![\d/.-])(?:1[89]|20)\d{2}(?:-?[a-z](?!\p{L}))?(?![\d/])/gu;
const pulito = a => a.replace('-', '');
const DIDASCALIA = /^(?:fig(?:ura|ure)?|tav(?:ola)?|tab(?:ella|le)?|fonte|source|grafico|nota)\b[.:\s]/i;
const SOLO_NUMERO = /^[[(]?\d{1,3}[\].)]+$/;
const INIZIALE = /^(?:\p{Lu}\.?-?){1,3}$/u;

/* ---------- l'elenco ---------- */
/* in qualche articolo a due colonne le righe di sinistra e di destra si leggono insieme, perché non stanno alla stessa altezza. Se
   succede, qui la pagina si rimette in ordine guardando solo dove stanno le parole: [[parola, parola…] per ogni riga], o null */
function colonne(m) {
  const W = m.parole.map((w, i) => ({ i, q: w.q, bl: w.bl, v: w.v, c: (w.q[1] + w.q[3]) / 2 })).filter(w => !w.v && w.c > m.h * 0.05 && w.c < m.h * 0.945);
  let da = 0,
    best = null;
  for (let x = m.w * 0.35; x < m.w * 0.65; x += 2) {
    const libera = W.filter(w => w.q[0] < x + 1 && w.q[2] > x - 1).length <= W.length * 0.01;
    if (!libera) da = 0;
    else {
      da ||= x;
      if (!best || x - da > best[1] - best[0]) best = [da, x];
    }
  }
  if (!best || best[1] - best[0] < 6) return null;
  const mezzo = (best[0] + best[1]) / 2,
    lato = w => ((w.q[0] + w.q[2]) / 2 > mezzo ? 1 : 0),
    righe = [[], []];
  for (const w of W.sort((a, b) => a.c - b.c)) {
    const L = righe[lato(w)],
      r = L.at(-1);
    if (r && w.c - r.c < (w.q[3] - w.q[1]) * 0.5) r.w.push(w);
    else L.push({ c: w.c, w: [w] });
  }
  for (const r of righe.flat()) r.w.sort((a, b) => a.q[0] - b.q[0]);
  // mescolate davvero: blocchi con parole di tutte e due le colonne, una accanto all'altra
  const lati = new Map();
  for (const w of W) if (m.blocchi[w.bl].tipo !== 'tabella') lati.set(w.bl, (lati.get(w.bl) || new Set()).add(lato(w)));
  if ([...lati.values()].filter(x => x.size > 1).length < 2) return null;
  return righe.flat().map(r => r.w.map(w => w.i));
}
// le parole dell'elenco, pagina dopo pagina, senza testatine, piè di pagina e figure: [{ p, i, w, riga, m }]
function paroleDi(pagine, indice, da) {
  const tutte = [];
  for (const m of pagine) {
    const out = [];
    const fuori = b => {
      const c = (b.q[1] + b.q[3]) / 2 / m.h;
      return (
        c < 0.05 ||
        c > 0.945 ||
        ((c < 0.12 || c > 0.9) &&
          ((b.z - b.a < 2 && !SOLO_NUMERO.test(m.parole[b.a].t)) || indice.ripetute.has(compatta(testo(m, b.a, b.z).replace(/\d+/g, '')))))
      );
    };
    const R = colonne(m);
    if (R) {
      for (const ii of R.slice(m.p === da.p ? da.riga + 1 : 0))
        ii.forEach((i, n) => out.push({ p: m.p, i, w: m.parole[i], m, b: m.blocchi[m.parole[i].bl], riga: !n }));
      tutte.push(...out);
      continue;
    }
    const gruppi = [];
    m.blocchi.forEach((b, k) => {
      if (b.a == null || b.v || (m.p === da.p && k < da.k) || fuori(b)) return;
      const ii = [];
      for (let i = b.a + (m.p === da.p && k === da.k ? da.salta : 0); i <= b.z; i++) ii.push(i);
      if (b.tipo !== 'tabella') return gruppi.push({ b, ii });
      // in un elenco non ci sono tabelle: sono le ultime righe di due colonne affiancate, e quella di destra si legge dopo
      const destra = i => m.parole[i].q[0] > (b.q[0] + b.q[2]) / 2 - 10;
      gruppi.push({ b, ii: ii.filter(i => !destra(i)) }, { b, ii: ii.filter(destra), dopo: true });
    });
    for (const g of gruppi.filter(g => g.dopo && g.ii.length)) {
      gruppi.splice(gruppi.indexOf(g), 1);
      const x = m.parole[g.ii[0]].q[0];
      gruppi.splice(gruppi.findLastIndex(y => y.b === g.b || (y.b.q[0] > x - 30 && y.b.q[3] < g.b.q[1] + 8)) + 1, 0, g);
    }
    for (const { b, ii } of gruppi)
      ii.forEach((i, n) => {
        const w = m.parole[i],
          u = m.parole[ii[n - 1]];
        out.push({ p: m.p, i, w, m, b, riga: !n || w.q[1] > u.q[3] - alta(u) * 0.4 || w.q[2] < u.q[0] });
      });
    // i numeri letti come una colonna a sé tornano davanti alla riga che introducono
    const soli = out.filter((x, j) => x.riga && SOLO_NUMERO.test(x.w.t) && (!out[j + 1] || out[j + 1].riga));
    if (soli.length > 1)
      for (const x of soli) {
        const c = y => (y.w.q[1] + y.w.q[3]) / 2,
          y = out.find(y => y.riga && !soli.includes(y) && Math.abs(c(y) - c(x)) < alta(x.w) * 0.4 && y.w.q[0] > x.w.q[0] && y.w.q[0] - x.w.q[2] < 50);
        if (!y) continue;
        out.splice(out.indexOf(x), 1);
        out.splice(out.indexOf(y), 0, x);
        y.riga = false;
      }
    tutte.push(...out);
  }
  return tutte;
}
// un nuovo capitolo dopo l'elenco: un titolo più grande del testo delle voci
const altroTitolo = (L, j, misura) => L[j].b.tipo === 'tit' && L[j].i === L[j].b.a && alta(L[j].w) > misura * 1.08;

function numerate(L) {
  const segno = x => x.w.t.match(/^([[(]?)(\d{1,3})([\]).]*)(.*)$/u),
    stile = m => m && m[1] + '#' + m[3],
    primo = L.slice(0, 40).findIndex(x => x.riga && segno(x)?.[2] === '1' && (segno(x)[3] || !segno(x)[4]));
  if (primo < 0) return null;
  const s = stile(segno(L[primo])),
    inizi = [primo];
  for (let j = primo + 1; j < L.length; j++) {
    const m = L[j].riga && segno(L[j]);
    if (m && +m[2] === inizi.length + 1 && stile(m) === s && (s !== '#' || !m[4])) inizi.push(j);
  }
  return inizi.length >= 3 ? inizi : null;
}
function perAutore(L) {
  const righe = L.map((x, j) => j).filter(j => L[j].riga),
    sinistra = j => L[j].w.q[0],
    // il margine della colonna: la riga più a sinistra fra quelle della stessa pagina, non troppo lontana
    margine = j => Math.min(...righe.filter(k => L[k].p === L[j].p && sinistra(k) <= sinistra(j) && sinistra(j) - sinistra(k) < 60).map(sinistra)),
    rientri = righe.map(j => sinistra(j) - margine(j) > 4),
    quanti = rientri.filter(Boolean).length / righe.length,
    grande = j => /^[«"“(]?\p{Lu}/u.test(L[j].w.t) || /^(?:d[ei’']|von|van)$/i.test(L[j].w.t);
  const inizi =
    quanti > 0.2 && quanti < 0.92
      ? righe.filter((j, k) => !rientri[k] && grande(j))
      : righe.filter(j => grande(j) && (!j || (L[j].i === L[j].b.a && /[.)\]”»\d/]$/.test(L[j - 1].w.t))));
  return inizi.length >= 3 ? inizi : null;
}
// chi ha scritto la fonte: i nomi con cui può essere citata e gli altri autori
function autori(t) {
  const anno = t.match(/\(?(?:1[89]|20)\d{2}[a-z]?\b/),
    fino = anno && anno.index < 320 ? anno.index : 0,
    punto = t.slice(0, 320).search(/(?<=\p{Ll}{2}|\set al)\.\s/u),
    zona = t.slice(0, punto > 0 && (!fino || punto < fino) ? punto : fino || 90);
  const primo = zona.split(/,|;|\s(?:e|and|&|et)\s/)[0].trim(),
    parole = primo.split(/\s+/);
  while (parole.length > 1 && INIZIALE.test(parole.at(-1))) parole.pop();
  while (parole.length > 1 && /^\p{Lu}\.$/u.test(parole[0])) parole.shift();
  const intero = parole
      .join(' ')
      .replace(/[.:(]+$/, '')
      .trim(),
    nomi = [intero];
  if (parole.length > 1 && parole.length < 7 && !/^(?:van|von|de|di|del|della|la|le|lo|d[’'].*)$/i.test(parole.at(-2)))
    nomi.push(parole.at(-1).replace(/[.:(]+$/, ''));
  const sigla = (intero.match(/(?<![\p{L}])\p{Lu}/gu) || []).join('');
  if (sigla.length >= 3 && parole.length >= 3) nomi.push(sigla);
  const resto = zona.slice(primo.length),
    altri = (resto.match(/\p{Lu}[\p{L}’'-]+/gu) || []).filter(x => x.length > 1);
  return { nomi: nomi.filter(x => x.length > 1), altri, tanti: altri.length > 1 || /et al/i.test(zona) };
}

// i pezzi di una voce di fila, con le parole divise a fine riga ricucite e lo spazio dopo il numero
const unito = pezzi =>
  pezzi
    .reduce((s, x) => (/\p{L}[-\u00AD]$/u.test(s) && /^\p{Ll}/u.test(x) ? s.slice(0, -1) + x : s + ' ' + x))
    .replace(/\s+/g, ' ')
    .replace(/^([[(]?\d{1,3}[\].)]+)(?=\S)/, '$1 ');

function elenco(pagine, indice, da) {
  const L = paroleDi(pagine, indice, da);
  if (!L.length) return null;
  const conNumeri = numerate(L),
    inizi = conNumeri || perAutore(L);
  if (!inizi) return null;
  const misura = [...inizi].map(j => alta(L[Math.min(j + 1, L.length - 1)].w)).sort((a, b) => a - b)[inizi.length >> 1];
  let fine = L.length;
  for (let j = inizi[0] + 1; j < L.length; j++)
    if (altroTitolo(L, j, misura) && !(conNumeri && j < conNumeri.at(-1))) {
      fine = j;
      break;
    }
  const voci = [];
  inizi.forEach((j, k) => {
    if (j >= fine) return;
    let z = Math.min(inizi[k + 1] ?? L.length, fine) - 1;
    // l'ultima voce finisce dove c'è uno spazio, cambiano i caratteri o comincia un'altra colonna
    if (k === inizi.length - 1)
      for (let i = j + 1; i <= z; i++) {
        const [u, x] = [L[i - 1], L[i]];
        if (x.b !== u.b && (x.p !== u.p || x.w.q[1] - u.w.q[3] > misura * 0.7 || x.w.q[1] < u.w.q[1] || Math.abs(alta(x.w) - misura) > misura * 0.08))
          z = i - 1;
      }
    const pz = [];
    for (let i = j; i <= z; i++) {
      const x = L[i],
        u = pz.at(-1);
      if (u && u.p === x.p && u.b === x.b && u.z === x.i - 1) u.z = x.i;
      else pz.push({ p: x.p, a: x.i, z: x.i, b: x.b });
    }
    const m = p => pagine.find(m => m.p === p),
      t = unito(pz.map(q => testo(m(q.p), q.a, q.z)));
    pz.forEach(q => delete q.b);
    voci.push({ n: conNumeri ? k + 1 : 0, pz, t, ...(conNumeri ? {} : { anni: (t.match(ANNO) || []).map(pulito), ...autori(t) }) });
  });
  // un elenco per autore finisce dove smettono gli anni: poi vengono figure, tavole, appendici
  if (!conNumeri) {
    const via = voci.findIndex((v, k) => DIDASCALIA.test(v.t) || (k && !voci.slice(k, k + 3).some(v => v.anni.length)));
    if (via >= 0) voci.length = via;
    if (voci.length < 3) return null;
  }
  const ult = voci.at(-1).pz.at(-1);
  return { numerate: !!conNumeri, voci, da: [da.p, L[inizi[0]].i], a: [ult.p, ult.z] };
}

/* ---------- i richiami ---------- */
const prima = (x, y) => x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
function perNumero(m, a, z, E, modo) {
  const out = [],
    metti = (i, s) => numeri(s, E.voci.length).forEach(n => out.push({ i, voce: E.voci[n - 1] }));
  const nota = i => m.note.some(n => i >= n.da && i <= n.di);
  if (modo !== 'quadre')
    for (let i = a; i <= z; i++) {
      const w = m.parole[i],
        u = m.parole[i - 1],
        s = w.ap && !nota(i) && w.t.match(new RegExp(`^[([]?(${SERIE})[)\\],;.]*$`))?.[1];
      if (s && !(u && /^(?:\d.*)?[kcdm]?m$/.test(u.t)) && !/^(?!(?:1[89]|20)\d\d$)[\d.,]*\d$/.test(u?.t || '')) metti(i, s);
    }
  if (modo === 'alto') return out;
  // le parentesi possono stare in più parole: si cerca nel testo di fila, ricordando da che parola viene ogni lettera
  const { t, dove } = diFila(m, a, z);
  for (const r of t.matchAll(new RegExp(modo === 'quadre' ? `\\[\\s*(${SERIE})\\s*\\]` : `\\(\\s*(${SERIE})\\s*\\)`, 'g')))
    if (/,.*[-–]/.test(r[1]) && /\d[.,]\d+\s*$/.test(t.slice(0, r.index)))
      continue; // «1,37 [1,2-3,4]»: un intervallo
    else if (modo === 'quadre' || (r.index && !m.parole[dove[r.index]].segno)) metti(dove[r.index + r[0].length - 1], r[1]);
  return out;
}
function diFila(m, a, z) {
  let t = '';
  const dove = [];
  for (let i = a; i <= z; i++) {
    const w = m.parole[i];
    if (i > a && w.sp === '-' && w.bl === m.parole[i - 1].bl) {
      t = t.slice(0, -1);
      dove.pop();
    } else if (i > a && (w.sp || w.bl !== m.parole[i - 1].bl)) {
      t += ' ';
      dove.push(i);
    }
    t += w.t;
    for (let k = 0; k < w.t.length; k++) dove.push(i);
  }
  return { t, dove };
}
// fra il nome e l'anno ci stanno solo altri nomi, «et al.» e altri anni
const IN_MEZZO =
  /^(?:[\s,.;:()&]|e|ed|et|and|al|altri|colleghi|coll|di|de|del|della|van|von|der|den|a cura|p|pp|cit|\p{Lu}[\p{L}’'.-]*|(?:1[89]|20)\d{2}(?:-?[a-z])?)*$/u;
const fuggi = s =>
  s
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/[’']/g, "[’']")
    .replace(/\s+/g, '\\s+');
function perNome(m, a, z, E) {
  const { t, dove } = diFila(m, a, z),
    out = [];
  // «2019b,a» sono due anni
  const anni = [...t.matchAll(ANNO)].flatMap(y => {
    const piu = /[a-z]$/.test(y[0]) ? t.slice(y.index + y[0].length).match(/^(?:,\s?[a-z](?![\p{L}.]))+/u) : null;
    return [y[0], ...(piu?.[0].match(/[a-z]/g) || []).map(c => y[0].slice(0, 4) + c)].map(anno => ({ index: y.index, anno: pulito(anno) }));
  });
  for (const y of anni) {
    const qui = Math.max(0, y.index - 170),
      dietro = t.slice(qui, y.index),
      buone = [];
    for (const v of E.voci) {
      if (!v.anni.includes(y.anno)) continue;
      for (const [k, nome] of v.nomi.entries()) {
        const r = [...dietro.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${fuggi(nome)}(?![\\p{L}\\p{N}])`, 'gu'))].at(-1);
        if (!r) continue;
        const dopo = dietro.slice(r.index + r[0].length),
          davanti = dietro.slice(0, r.index);
        // un punto e virgola chiude la fonte di prima; una parentesi chiusa anche
        if (/;|\)/.test(dopo) || !dopo.split(/\s+/).every(x => IN_MEZZO.test(x))) continue;
        // non è il primo autore: «Puri, Qian e Zheng (2024)» non è la voce di Zheng
        const legato = davanti.match(/(\p{Lu}[\p{L}’'-]+),?\s(?:e|and|&|et)\s(?:\p{Lu}\.\s?)*$/u) || davanti.match(/(\p{Lu}[\p{L}’'-]+),\s(?:\p{Lu}\.\s?)*$/u);
        if (legato && !/^(?:In|Cfr|Vedi|Si|Il|La|Per|Come|Secondo|See|Cf)$/.test(legato[1])) continue;
        const vicino = davanti.match(/(\p{Lu}[\p{L}’'-]+)\s$/u)?.[1];
        if (k && vicino && !v.nomi[0].includes(vicino) && !/^(?:In|Cfr|Vedi|Secondo|Per|See)\s$/.test(davanti.match(/\S+\s$/)[0])) continue;
        // con due autori devono esserci tutti e due; con tre o più basta «et al.»
        const eAltri = /(?:\bal\b|altri|coll)/.test(dopo),
          altro = v.altri.some(x => dopo.split(/[^\p{L}’'-]+/u).includes(x));
        if (v.altri.length && nome.length > 1 && k < 2 && !eAltri && !altro) continue;
        if (!v.altri.length && !v.tanti && (eAltri || /\b(?:e|and|&)\s+\p{Lu}/u.test(dopo))) continue;
        buone.push({ v, lungo: dietro.length - r.index });
        break;
      }
    }
    const lungo = Math.max(...buone.map(x => x.lungo)),
      // due voci possibili: con «et al.» quella con più autori, altrimenti quella con meno; se sono pari, nessuna
      molti = /\bal\b|altri/.test(dietro.slice(-lungo)) ? -1 : 1,
      [x, altra] = buone.filter(x => x.lungo === lungo).sort((a, b) => molti * (a.v.altri.length - b.v.altri.length));
    if (x && x.v.altri.length !== altra?.v.altri.length) out.push({ i: dove[y.index], voce: x.v });
  }
  return out;
}

/* ---------- per un documento ---------- */
export function creaFonti(L, quante) {
  const indice = L.indice,
    letti = new Map(); // pagina del titolo → elenco
  let titoli = null,
    modo = '';
  async function prepara() {
    await indice.attesa;
    titoli = [];
    const tutto = indice.pagine.join('\n'),
      conta = r => (tutto.match(r) || []).length;
    modo =
      conta(/\[\d{1,3}(?:\s*[-–,;]\s*\d{1,3})*\]/g) >= 3
        ? 'quadre'
        : conta(/\p{L}[\p{L}»”.,]*\s?\(\d{1,3}(?:\s*[-–,;]\s*\d{1,3})*\)/gu) >= 5
          ? 'tonde'
          : 'alto';
    for (let p = 1; p <= quante; p++) if ((indice.pagine[p] || '').split('\n').some(r => TITOLO.test(r.trim()))) titoli.push(p);
  }
  async function leggi(p) {
    const pagine = [await L.completa(p)],
      m = pagine[0];
    let da = null;
    const R = colonne(m),
      riga = R ? R.findLastIndex(ii => TITOLO.test(ii.map(i => m.parole[i].t).join(' '))) : -1;
    if (riga >= 0) da = { p, riga };
    (R ? [] : m.blocchi).forEach((b, k) => {
      if (b.a == null || b.v) return;
      // il titolo sta da solo, o è la prima riga di un blocco
      for (let n = Math.min(5, b.z - b.a + 1); n > 0; n--)
        if (TITOLO.test(testo(m, b.a, b.a + n - 1)) && (b.a + n > b.z || m.parole[b.a + n].q[1] > m.parole[b.a].q[3] - alta(m.parole[b.a]) * 0.4)) {
          da = { p, k, salta: n };
          break;
        }
    });
    if (!da) return null;
    const dopo = titoli.find(x => x > p) || quante + 1;
    let E = null;
    for (let n = p + 1; ; n++) {
      // si continua finché l'elenco arriva in fondo all'ultima pagina letta
      E = elenco(pagine, indice, da);
      if (n > quante || n > dopo || (E && E.a[0] < n - 1) || (!E && n > p + 2)) break;
      pagine.push(await L.completa(n));
    }
    return E;
  }
  const elencoA = p =>
    letti.get(p) ||
    letti
      .set(
        p,
        leggi(p).catch(e => (console.warn('raccogli: fonti', e), null)),
      )
      .get(p);
  return {
    // le voci citate dalla parola a alla parola z della pagina p: [{ i, voce }], in ordine e senza doppioni
    async citate(m, a, z) {
      if (!/\d/.test(testo(m, a, z))) return [];
      if (!titoli) await prepara();
      const E = await (async () => {
        let ultimo = null;
        for (const p of titoli) {
          const e = p >= m.p || titoli.length < 3 ? await elencoA(p) : null;
          if (!e) continue;
          if (prima([m.p, a], e.da)) return e;
          if (!prima(e.a, [m.p, a])) return null; // dentro l'elenco stesso
          ultimo = e;
        }
        return ultimo;
      })();
      if (!E) return [];
      const visti = new Set();
      return (E.numerate ? perNumero(m, a, z, E, modo) : perNome(m, a, z, E)).sort((x, y) => x.i - y.i).filter(x => !visti.has(x.voce) && visti.add(x.voce));
    },
    elenco: async p => (titoli || (await prepara()), elencoA(p)),
    titoli: () => titoli,
  };
}
