import { h } from '../app/fondamenta.js';
import { COLORI } from './parti.js';
/* Evidenzia e raccogli · ogni parte al suo posto nel foglio
   Una parte nuova entra subito dopo quella che la precede (nel documento, nel colore o nel tempo), dopo le note che la persona ci
   ha scritto sotto: il resto non si muove. Solo cambiando ordine si rifà tutto. I titoli messi da soli hanno data-t: quelli
   riscritti restano riscritti, quelli cancellati non tornano. */
export function creaOrdine({ S, foglio }) {
  const el = foglio.el;
  const nodi = id => [...el.children].filter(n => n.dataset.id === String(id));
  const nomeColore = c => S.nomi[c] || COLORI[c].nome;
  const chiavi = {
    testo: x => [x.d, x.pos[0], x.pos[1], x.id],
    colore: x => [x.c, x.d, x.pos[0], x.pos[1], x.id],
    preso: x => [x.id],
  };
  const confronta = (a, b) => {
    const f = chiavi[S.opz.ordine] || chiavi.testo,
      p = f(a),
      q = f(b);
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] - q[i];
    return 0;
  };
  const inOrdine = () => [...S.it].sort(confronta);
  // i titoli che stanno sopra una parte: [{ k, t, tag }], dal più grande
  const sopra = x => {
    if (S.opz.ordine === 'preso' || !S.opz.titoli) return [];
    if (S.opz.ordine === 'colore') return [{ k: 'c' + x.c, t: nomeColore(x.c), tag: 'h2' }];
    const out = [];
    if (S.docs.length > 1) out.push({ k: 'doc' + x.d, t: S.docs.find(d => d.id === x.d)?.nome || '', tag: 'h1' });
    if (x.sez) out.push({ k: `s${x.d}:${x.sez.chiave}`, t: x.sez.t, tag: 'h2', proprio: x.sez.proprio });
    return out;
  };
  const titolo = k => [...el.children].find(n => n.dataset.t === k);
  const fineGruppo = x => {
    let n = nodi(x.id).at(-1);
    while (n?.nextElementSibling && !n.nextElementSibling.matches('[data-id],[data-t],[data-bib],[data-titolo]')) n = n.nextElementSibling;
    return n;
  };
  const primaDellaFine = () => titolo('biblio') || el.querySelector(':scope > [data-bib]');
  /* i titoli che mancano, prima della prima parte di ogni sezione; via quelli rimasti senza parti */
  function titoli() {
    const L = inOrdine(),
      visti = new Set();
    for (const x of L)
      for (const { k, t, tag, proprio } of sopra(x)) {
        if (visti.has(k)) continue;
        visti.add(k);
        const h0 = titolo(k),
          primo = nodi(x.id)[0];
        if (!primo) continue;
        if (proprio) {
          if (h0 && h0.textContent === S.messi[k]) h0.remove();
          delete S.messi[k];
          continue;
        }
        if (h0) {
          if (h0.compareDocumentPosition(primo) & Node.DOCUMENT_POSITION_PRECEDING) primo.before(h0);
        } else if (!S.tolti.includes(k)) {
          const n = h(tag, { 'data-t': k }, t);
          // il titolo del file sta sopra a quello della sezione che è già stato messo
          let qui = primo;
          if (tag === 'h1') while (qui.previousElementSibling?.dataset.t?.startsWith('s')) qui = qui.previousElementSibling;
          qui.before(n);
          S.messi[k] = t;
        }
      }
    for (const n of [...el.children]) {
      const k = n.dataset.t;
      if (!k || k === 'biblio' || visti.has(k)) continue;
      if (n.textContent === S.messi[k]) {
        n.remove();
        delete S.messi[k];
      } else if (!S.it.length) delete n.dataset.t;
    }
  }
  function metti(x, blocchi) {
    const L = inOrdine(),
      i = L.indexOf(x);
    let k = i - 1;
    while (k >= 0 && !nodi(L[k].id).length) k--;
    if (k >= 0) fineGruppo(L[k]).after(...blocchi);
    else {
      // prima di tutte: davanti alla prima parte che la segue (e ai suoi titoli), altrimenti in fondo
      const dopo = L.slice(i + 1).find(y => nodi(y.id).length);
      let qui = dopo && nodi(dopo.id)[0];
      while (qui?.previousElementSibling?.dataset.t) qui = qui.previousElementSibling;
      qui ||= primaDellaFine();
      const fondo = el.lastElementChild;
      if (qui) qui.before(...blocchi);
      else if (fondo && !fondo.matches('[data-titolo]') && !fondo.textContent.trim() && !fondo.querySelector('img,table')) fondo.replaceWith(...blocchi);
      else el.append(...blocchi);
    }
    titoli();
  }
  function tutto() {
    const gruppi = new Map(),
      testa = [],
      coda = [],
      vivi = new Set(S.it.map(x => String(x.id)));
    let qui = testa;
    for (const n of [...el.children]) {
      if (n.dataset.bib != null || n.dataset.t === 'biblio') {
        qui = coda;
        coda.push(n);
        continue;
      }
      if (n.dataset.t) {
        // un titolo riscritto torna uguale quando si torna a questo ordine
        if (n.textContent !== S.messi[n.dataset.t]) S.riscritti[n.dataset.t] = n.textContent;
        delete S.messi[n.dataset.t];
        continue;
      }
      if (vivi.has(n.dataset.id)) {
        if (!gruppi.has(n.dataset.id)) gruppi.set(n.dataset.id, []);
        qui = gruppi.get(n.dataset.id);
      }
      qui.push(n);
    }
    el.replaceChildren(...testa, ...inOrdine().flatMap(x => gruppi.get(String(x.id)) || []), ...coda);
    titoli();
    for (const n of el.children) if (S.riscritti[n.dataset.t]) n.textContent = S.riscritti[n.dataset.t];
  }
  return { nodi, metti, titoli, tutto, inOrdine, nomeColore };
}
