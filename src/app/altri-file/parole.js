import { parole } from './in-file.js';
import { classici, pronto } from './passi.js';
import { Salvate } from './salvate.js';
import { carica, iconBtn, modal, toast } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
/* Ricette › una parola da chiedere ogni volta: il nome del cliente nella filigrana, nell'intestazione e nel nome del file. Nella
   ricetta resta la parola di quando la si è fatta; r.chiedi = [{ parola, nome: come chiederla, ultima: l'ultima risposta }].
   A ogni uso la si chiede (primaDiPartire) e la risposta ne prende il posto dappertutto (conRisposte), anche nel testo messo con
   Modifica e fra le parole di Oscura. */
export const MASSIMO_PAROLE = 5;
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
// la parola intera, maiuscole o no: «Rossi» non è in «Rossini»
const cerca = l => new RegExp(`(?<![\\p{L}\\p{N}])(?:${l.map(p => esc(p.trim())).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const uguale = t => t.replace(/\s+/g, ' ').trim().toLowerCase();
const tutteMaiuscole = t => t !== t.toLowerCase() && t === t.toUpperCase();

/* risposte: [{ parola, valore }] → testo con i valori al posto delle parole. Dov'era scritta tutta maiuscola resta così */
export function conValori(testo, risposte) {
  const l = risposte.filter(r => r.parola.trim()).sort((a, b) => b.parola.length - a.parola.length);
  if (!l.length || !testo) return testo;
  return testo.replace(cerca(l.map(r => r.parola)), t => {
    const { parola, valore } = l.find(r => uguale(r.parola) === uguale(t));
    return tutteMaiuscole(t) && !tutteMaiuscole(parola) ? valore.toUpperCase() : valore;
  });
}
// le stringhe che ha scritto chi ha fatto la ricetta; le altre (colori, caratteri, posizioni) non si toccano
const SCRITTE = new Set(['text', 't', 'hText', 'fText', 'label', 'che', 'parole', 'titolo', 'format', 'pattern', 'prefix', 'suffix', 'name']);
function dentro(v, risposte, k = '') {
  if (typeof v === 'string') return SCRITTE.has(k) ? conValori(v, risposte) : v;
  if (Array.isArray(v)) return v.map(x => dentro(x, risposte, k));
  if (!v || typeof v !== 'object' || v instanceof Blob || ArrayBuffer.isView(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([x, y]) => [x, dentro(y, risposte, x)]));
}
/* il testo messo con Modifica può essere a pezzi (una lettera in grassetto): la parola si cerca nel testo intero, e la risposta
   prende lo stile della sua prima lettera */
function scritta(it, risposte) {
  const runs = it.runs.map(r => ({ ...r })),
    k = 't' in (runs[0] || {}) ? 't' : 'text',
    tutto = runs.map(r => r[k]).join(''),
    nuovo = conValori(tutto, risposte);
  if (nuovo === tutto) return it;
  const re = cerca(risposte.map(r => r.parola)),
    dove = [...tutto.matchAll(re)].map(m => [m.index, m.index + m[0].length, conValori(m[0], risposte)]).reverse();
  for (const [a, b, valore] of dove) {
    let p = 0;
    runs.forEach(r => {
      const t = r[k],
        da = Math.max(0, a - p),
        fino = Math.min(t.length, b - p);
      if (fino > da) r[k] = t.slice(0, da) + (a >= p ? valore : '') + t.slice(fino);
      p += t.length;
    });
  }
  const { layout, ...resto } = it;
  return { ...resto, runs: runs.filter(r => r[k]) };
}

// i passaggi con le risposte al posto delle parole
export async function conRisposte(l, risposte) {
  if (!risposte?.length) return l;
  const out = [];
  for (const p of l) {
    const { its, ...dati } = p.dati,
      n = { ...p, label: conValori(p.label, risposte), che: conValori(p.che || '', risposte), dati: dentro(dati, risposte) };
    if (its) {
      const prima = JSON.parse(its),
        dopo = prima.map(g => g.map(it => (it.type === 'text' && it.runs ? scritta(it, risposte) : it))),
        cambiati = dopo.flatMap((g, k) => (g.some((it, i) => it !== prima[k][i]) ? [k] : []));
      n.dati.its = JSON.stringify(dopo);
      // il disegno di quelle scritte va rifatto
      if (cambiati.length) Object.assign(n.dati, await (await carica('riscriviAggiunte')).riscriviAggiunte(n.dati, cambiati));
    }
    out.push(n);
  }
  return out;
}
/* una ricetta, di tutti e due i tipi, pronta da fare con queste risposte → { passi, fuori: ciò che non si può fare e perché, nomi } */
export async function passiCon(r, risposte) {
  if (!r.fatti) return classici(ricettaRisposta(r, risposte));
  const l = await Salvate.leggi(r.id);
  if (!l?.length) throw new Error(`Le scelte di «${r.name}» non sono più in questo browser: rifai i passaggi su un documento e salvala di nuovo.`);
  return { passi: (await conRisposte(l, risposte)).map(pronto), fuori: [], nomi: conValori(r.nomi, risposte) };
}
// una ricetta fatta nell'editor delle ricette: i passaggi e i nomi
export const ricettaRisposta = (r, risposte) =>
  risposte?.length ? { ...r, nomi: r.nomi && conValori(r.nomi, risposte), steps: r.steps.map(s => ({ ...s, p: dentro(s.p || {}, risposte) })) } : r;

/* ---------- nell'editor: quali parole chiedere ---------- */
/* dette(): le scritte della ricetta com'è adesso [{ dove, t }] → { el, valore(): null se una parola non c'è, aggiorna() } */
export function campoDomande(iniziali, dette) {
  const righe = [],
    lista = h('div', { style: { display: 'grid', gap: '10px' } }),
    piu = h('button', {
      type: 'button',
      class: 'btn sm rc-chiedi-piu',
      style: { justifySelf: 'start' },
      onclick: () => (nuova(), righe.at(-1).parola.focus()),
    }),
    el = h(
      'div',
      { class: 'rc-chiedi', role: 'group', 'aria-label': 'Parole da chiedere ogni volta', style: { display: 'grid', gap: '8px', marginTop: '16px' } },
      h('b', {}, 'Parole da chiedere ogni volta'),
      h(
        'span',
        { class: 'muted small' },
        'Per esempio il nome del cliente: a ogni uso la ricetta te lo chiede, e lo mette in tutti i punti dove ora c’è la parola che indichi.',
      ),
      lista,
      piu,
    );
  function nuova({ parola = '', nome = '', ultima } = {}) {
    const r = {
      ultima,
      parola: h('input', {
        class: 'input rc-chiedi-p',
        value: parola,
        maxlength: 120,
        autocomplete: 'off',
        placeholder: 'Rossi S.r.l.',
        oninput: () => aggiorna(),
      }),
      nome: h('input', { class: 'input rc-chiedi-n', value: nome, maxlength: 60, autocomplete: 'off', placeholder: 'Nome del cliente' }),
      dove: h('span', { class: 'muted small rc-chiedi-d', role: 'status', style: { gridColumn: '1 / -1', overflowWrap: 'anywhere' } }),
    };
    const campo = (t, x) => h('label', { style: { display: 'grid', gap: '4px', minWidth: 0 } }, h('span', { class: 'small' }, t), x);
    r.el = h(
      'div',
      { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) auto', gap: '4px 8px', alignItems: 'end' } },
      campo('La parola di adesso', r.parola),
      campo('Come chiederla', r.nome),
      iconBtn('x', 'Non chiederla più', () => {
        righe.splice(righe.indexOf(r), 1);
        r.el.remove();
        aggiorna();
        piu.focus();
      }),
      r.dove,
    );
    righe.push(r);
    lista.append(r.el);
    aggiorna();
  }
  // dove compare
  const punti = parola => {
    const re = cerca([parola]),
      l = [...new Set(dette().flatMap(x => (!x.immagine && x.t.match(re) ? [x.dove] : [])))];
    return l;
  };
  function aggiorna() {
    for (const r of righe) {
      const t = r.parola.value.trim(),
        l = t ? punti(t) : [];
      r.dove.textContent = !t ? 'Scrivila com’è nella ricetta adesso.' : l.length ? `C’è in: ${l.join(', ')}.` : 'Nella ricetta questa parola non c’è.';
      r.ok = !!l.length;
      r.parola.setAttribute('aria-invalid', String(!!t && !l.length));
    }
    piu.replaceChildren(ic('plus', 15), righe.length ? 'Un’altra parola' : 'Scegli una parola');
    piu.hidden = righe.length >= MASSIMO_PAROLE;
    // senza niente di scritto non c'è niente da chiedere
    el.hidden = !righe.length && !dette().some(x => !x.immagine);
    el.style.display = el.hidden ? 'none' : 'grid';
  }
  (iniziali || []).forEach(nuova);
  aggiorna();
  return {
    el,
    aggiorna,
    // com'è adesso, anche a metà
    scritte: () => righe.map(r => ({ parola: r.parola.value, nome: r.nome.value, ultima: r.ultima })),
    valore() {
      aggiorna();
      const piene = righe.filter(r => r.parola.value.trim()),
        male = piene.find(r => !r.ok);
      if (male) {
        male.parola.focus();
        toast(`«${male.parola.value.trim()}» non c’è nella ricetta: correggila o toglila`, 'error');
        return null;
      }
      return piene.map(r => ({ parola: r.parola.value.trim(), nome: r.nome.value.trim(), ...(r.ultima ? { ultima: r.ultima } : {}) }));
    },
  };
}

/* ---------- prima di partire ---------- */
/* chiede le parole e, se la ricetta protegge i file, la password (mai salvata). pw: serve la password; vai: il testo del pulsante
   → null: lasciato perdere; { risposte, pw } */
export async function primaDiPartire(r, { pw = false, vai = 'Continua', nota = '' } = {}) {
  const chiedi = r.chiedi || [];
  if (!pw && !chiedi.length) return { risposte: [] };
  const campi = chiedi.map(c => ({ c, el: h('input', { class: 'input rc-risposta', maxlength: 120, autocomplete: 'off', 'aria-required': 'true' }) })),
    password = h('input', { class: 'input rc-pw', type: 'text', autocomplete: 'off', placeholder: 'La password che servirà per aprirli' }),
    err = h('div', { class: 'err-text', role: 'alert' });
  const risposta = await new Promise(res => {
    const pronto = () => {
      const vuoto = campi.find(x => !x.el.value.trim());
      if (vuoto) {
        err.textContent = `Manca «${vuoto.c.nome || vuoto.c.parola}».`;
        return vuoto.el.focus();
      }
      if (pw && !password.value) {
        err.textContent = 'Scegli la password per proteggere i file.';
        return password.focus();
      }
      res({ risposte: campi.map(({ c, el }) => ({ parola: c.parola, valore: el.value.trim() })), ...(pw ? { pw: password.value } : {}) });
      m.close();
    };
    const invio = e => e.key === 'Enter' && (e.preventDefault(), pronto());
    for (const x of [...campi.map(x => x.el), password]) x.addEventListener('keydown', invio);
    const m = modal(
      [
        h('h3', { style: { marginBottom: '14px' } }, `Ricetta «${r.name}»`),
        campi.map(({ c, el }) =>
          h(
            'div',
            { style: { display: 'grid', gap: '6px', marginBottom: '14px' } },
            h('label', { style: { display: 'grid', gap: '6px', fontWeight: 600 } }, c.nome || `Al posto di «${c.parola}»`, el),
            c.ultima
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'chip',
                    style: { justifySelf: 'start', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' },
                    onclick: () => ((el.value = c.ultima), el.focus()),
                  },
                  `Come l’ultima volta: ${c.ultima}`,
                )
              : null,
          ),
        ),
        pw ? h('label', { class: 'field' }, 'Password da mettere ai file prodotti', password) : null,
        nota ? h('p', { class: 'muted small' }, nota) : null,
        err,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
          h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'),
          h('button', { type: 'button', class: 'btn primary rc-go', onclick: pronto }, vai),
        ),
      ],
      { width: 460, onClose: () => res(null) },
    );
    requestAnimationFrame(() => (campi[0]?.el || password).focus());
  });
  if (risposta && chiedi.length && r.id) {
    const { RicetteCorpo } = await carica('RicetteCorpo');
    RicetteCorpo.segna(r.id, x => (x.chiedi = x.chiedi?.map((c, i) => ({ ...c, ultima: risposta.risposte[i].valore }))));
  }
  return risposta;
}
// le scritte di una ricetta, per cercarci dentro una parola
export const scritteDi = (r, l, STEPS) => parole(r, l, STEPS, true);
