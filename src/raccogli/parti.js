import { h } from '../app/fondamenta.js';
import { testo } from './lettura.js';
/* Evidenzia e raccogli · dalle parole evidenziate ai blocchi del documento (capoversi, elenchi, tabelle, figure)
   Una parte raccolta: { id, d, c, k: 't' testo | 'r' ritaglio, pz: [{ p, a, z, qs }] | [{ p, q, img }], sez }
   d è il file (1, 2…), c il colore; un testo che continua nella pagina dopo ha due pezzi.
   scritte: le parole che stanno dentro un ritaglio; con conTesto si vedono sotto l'immagine.
   nota: la parte è la nota a piè di pagina della parte con questo numero. */
export const COLORI = [
  { nome: 'Importante', tinta: '#FFE14D' },
  { nome: 'Definizione', tinta: '#9CCBFF' },
  { nome: 'Da chiarire', tinta: '#FFA3BB' },
  { nome: 'Dato', tinta: '#9BE3A5' },
];
// la frase è finita prima della parola i, o con lei: i richiami delle note in coda non contano
const finita = (m, i) => {
  while (i > 0 && ((m.parole[i].ap && m.parole[i].sp === '') || m.note.some(n => i >= n.da && i <= n.di))) i--;
  return FINITA.test(m.parole[i].t);
};
const FINITA = /[.!?…:;][)»”"’'\]]*$/;

// le parole che si prendono davvero: in una tabella più celle vogliono dire righe intere
export function intere(m, a, z) {
  const allarga = (i, verso) => {
    const b = m.blocchi[m.parole[i].bl];
    if (b.tipo !== 'tabella') return i;
    const da = Math.max(a, b.a),
      fino = Math.min(z, b.z);
    if (m.parole[da].cella === m.parole[fino].cella) return i;
    const riga = b.celle[m.parole[i].cella];
    let k = i;
    for (;;) {
      const v = m.parole[k + verso];
      if (!v || k + verso < b.a || k + verso > b.z) return k;
      const c = b.celle[v.cella];
      if (verso < 0 ? c.r1 < riga.r0 : c.r0 > riga.r1) return k;
      k += verso;
    }
  };
  return [allarga(a, -1), allarga(z, 1)];
}
// il richiamo di una nota attaccato alla fine («anni.¹», «commerciali (4)») si prende insieme
export function colRichiamo(m, z) {
  for (;;) {
    const w = m.parole[z + 1],
      n = m.note.find(n => n.da === z + 1);
    if (!w || w.bl !== m.parole[z].bl || !(n || (w.ap && w.sp === ''))) return z;
    z = n ? n.di : z + 1;
  }
}

// un tratto di parole di uno stesso blocco → nodi con grassetto, corsivo, sottolineato, apice
function scritte(m, a, z, { grassetto = true } = {}) {
  const out = [];
  let corrente = null,
    chiave = '';
  const nodo = (k, t) => {
    let n = document.createTextNode(t);
    for (const [c, tag] of [
      ['p', 'sup'],
      ['u', 'u'],
      ['i', 'i'],
      ['b', 'b'],
    ])
      if (k.includes(c)) n = h(tag, {}, n);
    return n;
  };
  const chiudi = () => corrente != null && corrente !== '' && out.push(nodo(chiave, corrente));
  for (let i = a; i <= z; i++) {
    const w = m.parole[i],
      k = (w.b && grassetto ? 'b' : '') + (w.i ? 'i' : '') + (w.u ? 'u' : '') + (w.ap ? 'p' : '');
    const sp = i > a ? w.sp : '';
    if (sp === '\n') {
      chiudi();
      out.push(h('br'));
      corrente = null;
    } else if (sp === '-' && corrente) corrente = corrente.slice(0, -1);
    if (corrente == null || k !== chiave) {
      if (corrente != null) {
        // lo spazio fra due scritte diverse sta fuori dal grassetto e dal sottolineato
        chiudi();
        if (sp === ' ') out.push(document.createTextNode(' '));
      }
      corrente = '';
      chiave = k;
    } else if (sp === ' ') corrente += ' ';
    if (w.dubbio) {
      chiudi();
      out.push(h('span', { class: 'rg-dubbio', title: 'Parola letta con poca sicurezza: controllala sulla pagina' }, nodo(chiave, w.t)));
      corrente = '';
    } else corrente += w.t;
  }
  chiudi();
  return out;
}

function tabella(m, b, a, z) {
  const prima = b.celle[m.parole[a].cella].r0,
    ultima = b.celle[m.parole[z].cella].r1;
  const per = new Map();
  for (let i = a; i <= z; i++) {
    const c = m.parole[i].cella;
    if (!per.has(c)) per.set(c, [i, i]);
    per.get(c)[1] = i;
  }
  const righe = [];
  for (let r = prima; r <= ultima; r++) {
    const tr = h('tr');
    b.celle.forEach((c, k) => {
      if (Math.max(c.r0, prima) !== r || c.r1 < prima) return;
      const x = per.get(k),
        testata = r === 0 && b.R > 1 && (!!c.fondo || (x && m.parole.slice(x[0], x[1] + 1).every(w => w.b)));
      const td = h(testata ? 'th' : 'td', {}, x ? scritte(m, x[0], x[1], { grassetto: !testata }) : h('br'));
      const larga = c.c1 - c.c0 + 1,
        alta = Math.min(c.r1, ultima) - r + 1;
      if (larga > 1) td.colSpan = larga;
      if (alta > 1) td.rowSpan = alta;
      tr.append(td);
    });
    righe.push(tr);
  }
  return h('table', {}, h('tbody', {}, righe));
}

/* i blocchi di una parte: elementi con data-id, senza ancora l'etichetta della pagina. modello(p) dà la pagina già letta */
export function blocchiDi(x, modello, { tagli = true } = {}) {
  if (x.k === 'r' && x.righe) {
    const riga = (r, i) =>
      h(
        'tr',
        {},
        r.map(c => h(i ? 'td' : 'th', {}, c || h('br'))),
      );
    return [h('figure', {}, h('table', {}, h('tbody', {}, x.righe.map(riga))))];
  }
  if (x.k === 'r')
    return [
      h(
        'figure',
        {},
        h('img', { 'data-img': x.pz[0].img, alt: x.nome || 'Ritaglio della pagina', draggable: false }),
        x.did ? h('figcaption', {}, x.did) : null,
      ),
      ...(x.conTesto ? x.scritte : []).map(t => h('p', { 'data-nota': '' }, t)),
    ];
  const out = [],
    parole = x.pz.reduce((n, z) => n + z.z - z.a + 1, 0);
  let aperto = null; // capoverso che continua nella pagina dopo
  x.pz.forEach((pz, np) => {
    const m = modello(pz.p);
    for (let a = pz.a; a <= pz.z;) {
      const k = m.parole[a].bl,
        b = m.blocchi[k],
        z = Math.min(pz.z, b.z);
      const ini = m.parole[a].segno && z > a ? a + 1 : a;
      if (!x.fonte && b.tipo === 'tabella' && m.parole[a].cella !== m.parole[z].cella) {
        const [ta, tz] = intere(m, a, z);
        out.push(h('figure', {}, tabella(m, b, ta, tz)));
        aperto = null;
      } else {
        const pezzi = scritte(m, ini, z, { grassetto: b.tipo !== 'tit' && !x.fonte });
        if (x.fonte && ini > a) pezzi.unshift(m.parole[a].t + ' '); // il numero della fonte fa parte della voce
        if (aperto && np && a === pz.a) {
          const fine = aperto.textContent;
          if (/\p{L}[-\u00AD]$/u.test(fine) && /^\p{Ll}/u.test(m.parole[a].t)) {
            aperto.normalize();
            const t = [...aperto.childNodes].findLast(n => n.nodeType === 3);
            if (t) t.data = t.data.replace(/[-\u00AD]$/, '');
          } else aperto.append(' ');
          aperto.append(...pezzi);
        } else if (b.tipo === 'voce' && a === b.a && !x.fonte) {
          const n = /^\(?\d/.test(b.numero || '') ? parseInt(b.numero.replace(/\D/g, ''), 10) : 0,
            ultimo = out.at(-1);
          if (b.numero && !n) out.push(h('p', {}, b.numero + ' ', pezzi));
          else if (ultimo?.tagName === (n ? 'OL' : 'UL')) ultimo.append(h('li', {}, pezzi));
          else out.push(h(n ? 'ol' : 'ul', n > 1 ? { start: String(n) } : {}, h('li', {}, pezzi)));
        } else out.push(h(!x.fonte && b.tipo === 'tit' && a === b.a && z === b.z ? 'h3' : 'p', {}, pezzi));
        aperto = (x.fonte || z === b.z) && out.at(-1)?.tagName === 'P' ? out.at(-1) : null;
        // il punto in cui si è tagliata una frase si vede, come nelle citazioni; non per due o tre parole prese da sole
        if (tagli && parole >= 8 && b.tipo !== 'tit') {
          const el = out.at(-1).tagName.length === 2 && out.at(-1).lastElementChild?.tagName === 'LI' ? out.at(-1).lastElementChild : out.at(-1);
          if (!np && a === pz.a && a > b.a && !m.parole[a - 1].segno && !finita(m, a - 1)) el.prepend('[…] ');
          if (np === x.pz.length - 1 && z === pz.z && z < b.z && !finita(m, z)) el.append(' […]');
        }
      }
      a = z + 1;
    }
  });
  return out;
}
export const testoDi = (x, modello) => (x.k === 'r' ? '' : x.pz.map(z => testo(modello(z.p), z.a, z.z)).join(' '));
