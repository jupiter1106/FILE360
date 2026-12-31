import { h, ic } from '../app/fondamenta.js';
/* Evidenzia e raccogli · ripassare ciò che si è raccolto
   Ogni parte di testo diventa una scheda con le parole importanti coperte: si prova a ricordarle, si scoprono, si dice se la si
   sapeva. Le parole si scelgono da sole (grassetto, numeri, nomi) e si cambiano toccandole. In più domande scritte dalla persona.
   Le stesse schede escono per Anki come testo: domanda, risposta, mazzo, etichetta del colore. */
const COMUNI = new Set(
  (
    'il lo la i gli le un uno una di a da in con su per tra fra e o ma che non si è sono del dello della dei degli delle al allo alla ai agli alle ' +
    'dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle come più anche questo questa questi queste quello ' +
    'quella quelli quelle suo sua suoi sue loro se quando dove cui essere ha hanno viene vengono può possono deve devono ogni tutti tutte tutto'
  ).split(' '),
);
// una parola coperta sta solo nello stile (data-p): occupa il suo spazio, ma non si cerca, non si copia e non si legge ad alta voce
const coperta = (t, vista = false) => (vista ? t : h('span', { 'data-p': t }));
const nuda = t => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, '');

// i pezzi di testo di una parte, com'è adesso nel foglio: [{ t, b }], t con gli spazi
function pezzi(blocchi) {
  const out = [];
  const giu = (n, b) => {
    if (n.nodeType === 3) {
      for (const t of n.data.match(/\s+|\S+/g) || []) out.push({ t, b, parola: /\S/.test(t) });
      return;
    }
    if (n.nodeType !== 1 || n.classList.contains('rg-fonte')) return;
    if (n.tagName === 'BR') return void out.push({ t: '\n', parola: false });
    const g = b || /^(B|STRONG|TH)$/.test(n.tagName) || (n.tagName === 'MARK' && 'forte');
    n.childNodes.forEach(c => giu(c, g));
    if (/^(P|LI|TR|H\d|BLOCKQUOTE)$/.test(n.tagName)) out.push({ t: '\n', parola: false });
    if (/^(TD|TH)$/.test(n.tagName)) out.push({ t: ' · ', parola: false });
  };
  blocchi.forEach(b => giu(b, /^H\d$/.test(b.tagName)));
  while (out.length && !out.at(-1).parola) out.pop();
  const viste = new Map();
  for (const x of out)
    if (x.parola) {
      const k = nuda(x.t).toLowerCase(),
        n = (viste.get(k) || 0) + 1;
      viste.set(k, n);
      x.k = k && k !== '…' ? `${k}#${n}` : '';
    }
  return out;
}
// le parole da coprire, scelte da sole: grassetto; se non c'è, numeri e nomi propri; se non c'è nulla, le due parole più lunghe
function proposte(P) {
  const parole = P.filter(x => x.k),
    tanto = Math.max(2, Math.ceil(parole.length * 0.3));
  let s = parole.filter(x => x.b && !COMUNI.has(nuda(x.t).toLowerCase()));
  if (!s.length || s.length > parole.length * 0.6) {
    s = parole.filter(
      (x, i) => /\d/.test(x.t) || (/^[«“"('’]*\p{Lu}/u.test(x.t) && i > 0 && !/[.!?:]["»”)]*$/.test(parole[i - 1].t) && !COMUNI.has(nuda(x.t).toLowerCase())),
    );
  }
  if (!s.length)
    s = parole
      .filter(x => nuda(x.t).length > 5 && !COMUNI.has(nuda(x.t).toLowerCase()))
      .sort((a, b) => b.t.length - a.t.length)
      .slice(0, 2);
  return s.slice(0, tanto).map(x => x.k);
}

/* blocchi(id) → gli elementi del foglio di quella parte; parti() in ordine; dati: { parole, voti, carte } (si salvano) */
export function creaRipasso({ parti, blocchi, etichetta, dati, cambiato, vai, esporta }) {
  const el = h('div', { class: 'rg-ripasso' });
  let solo = false, // solo quelle da rivedere
    scegli = null, // la scheda di cui si scelgono le parole
    aperte = new Set(),
    seq = Math.max(0, ...dati.carte.map(c => c.id));
  const coperte = (x, P) => new Set(dati.parole[x.id] || proposte(P));
  // tutte le schede: dalle parti di testo e dalle domande scritte
  function schede() {
    const out = [];
    for (const x of parti()) {
      if (x.k !== 't') continue;
      const P = pezzi(blocchi(x.id));
      if (P.filter(q => q.parola).length < 3) continue;
      out.push({ x, P, su: coperte(x, P), chiave: 'p' + x.id });
    }
    for (const c of dati.carte) out.push({ c, chiave: 'c' + c.id });
    return out;
  }
  const voto = k => dati.voti[k];
  function vota(s, v) {
    dati.voti[s.chiave] = v;
    aperte.delete(s.chiave);
    cambiato();
    const y = el.scrollTop,
      i = [...el.querySelectorAll('.rg-scheda')].findIndex(e => e.dataset.k === s.chiave);
    disegna();
    el.scrollTop = y;
    (el.querySelectorAll('.rg-scheda')[solo ? i : i + 1] || el).querySelector('button')?.focus({ preventScroll: true });
  }
  const pulsanti = s => {
    const v = voto(s.chiave);
    return h(
      'div',
      { class: 'rg-voti' },
      h('button', { type: 'button', class: 'btn sm', 'aria-pressed': String(v === 1), onclick: () => vota(s, 1) }, ic('check', 15), 'La so'),
      h('button', { type: 'button', class: 'btn sm', 'aria-pressed': String(v === 0), onclick: () => vota(s, 0) }, ic('undo', 15), 'Da rivedere'),
      s.x
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn sm ghost',
              onclick: () => {
                scegli = scegli === s.x.id ? null : s.x.id;
                ridisegna(s);
              },
            },
            scegli === s.x.id ? 'Fatto' : 'Scegli le parole',
          )
        : h('button', { type: 'button', class: 'btn sm ghost', onclick: () => togli(s.c) }, 'Elimina'),
    );
  };
  function togli(c) {
    dati.carte.splice(dati.carte.indexOf(c), 1);
    delete dati.voti['c' + c.id];
    cambiato();
    disegna();
  }
  const ridisegna = s => {
    const nuovo = schede().find(q => q.chiave === s.chiave),
      vecchia = [...el.querySelectorAll('.rg-scheda')].find(e => e.dataset.k === s.chiave);
    if (nuovo && vecchia) vecchia.replaceWith(scheda(nuovo));
  };
  function scheda(s) {
    const corpo = h('div', { class: 'rg-testo' }),
      tutto = aperte.has(s.chiave);
    if (s.c)
      corpo.append(
        h('p', { class: 'rg-domanda' }, s.c.d),
        tutto
          ? h('p', {}, s.c.r)
          : h(
              'button',
              { type: 'button', class: 'rg-buco', 'aria-label': 'Mostra la risposta', onclick: () => (aperte.add(s.chiave), ridisegna(s)) },
              coperta(s.c.r),
            ),
      );
    else {
      const sceglie = scegli === s.x.id;
      for (let i = 0; i < s.P.length; i++) {
        const p = s.P[i];
        if (!p.parola) corpo.append(p.t === '\n' ? h('br') : p.t);
        else if (sceglie)
          corpo.append(
            h(
              'button',
              {
                type: 'button',
                class: 'rg-parola',
                'aria-pressed': String(s.su.has(p.k)),
                onclick: () => {
                  s.su.has(p.k) ? s.su.delete(p.k) : s.su.add(p.k);
                  dati.parole[s.x.id] = [...s.su];
                  cambiato();
                  ridisegna(s);
                },
              },
              p.t,
            ),
          );
        else if (s.su.has(p.k)) {
          // più parole coperte di fila sono una risposta sola
          let t = p.t;
          while (!/[.,;:]$/.test(t) && s.P[i + 1]?.t === ' ' && s.P[i + 2] && s.su.has(s.P[i + 2].k)) {
            t += ' ' + s.P[i + 2].t;
            i += 2;
          }
          const coda = t.match(/[.,;:]$/)?.[0] || '',
            b = h(
              'button',
              {
                type: 'button',
                class: 'rg-buco' + (tutto ? ' ok' : ''),
                'aria-label': tutto ? null : 'Parola coperta',
                onclick: () => {
                  b.classList.add('ok');
                  b.removeAttribute('aria-label');
                  b.textContent = coda ? t.slice(0, -1) : t;
                },
              },
              coperta(coda ? t.slice(0, -1) : t, tutto),
            );
          corpo.append(b, coda);
        } else corpo.append(p.t);
      }
    }
    const v = voto(s.chiave);
    return h(
      'article',
      { class: 'rg-scheda' + (v === 1 ? ' so' : v === 0 ? ' no' : ''), dataset: { k: s.chiave } },
      corpo,
      h(
        'div',
        { class: 'rg-sotto' },
        s.x
          ? h('button', { type: 'button', class: 'rg-fonte', onclick: () => vai(s.x.id), title: 'Vai al punto nel documento' }, etichetta(s.x))
          : h('span', { class: 'muted small' }, 'Domanda tua'),
        pulsanti(s),
      ),
    );
  }
  function disegna() {
    const tutte = schede(),
      so = tutte.filter(s => voto(s.chiave) === 1).length,
      no = tutte.filter(s => voto(s.chiave) === 0).length;
    if (solo && !no) solo = false;
    const viste = solo ? tutte.filter(s => voto(s.chiave) === 0) : tutte;
    const d = h('input', { class: 'input', placeholder: 'Domanda', 'aria-label': 'Domanda' }),
      r = h('input', { class: 'input', placeholder: 'Risposta', 'aria-label': 'Risposta' });
    const aggiungi = h(
      'form',
      {
        class: 'rg-nuova',
        onsubmit: e => {
          e.preventDefault();
          if (!d.value.trim() || !r.value.trim()) return (d.value.trim() ? r : d).focus();
          dati.carte.push({ id: ++seq, d: d.value.trim(), r: r.value.trim() });
          cambiato();
          disegna();
          el.querySelector('.rg-nuova input')?.focus();
        },
      },
      h('b', {}, 'Scrivi una domanda tua'),
      d,
      r,
      h('button', { class: 'btn sm' }, ic('plus', 15), 'Aggiungi'),
    );
    el.replaceChildren(
      h(
        'div',
        { class: 'rg-testa-r' },
        h(
          'div',
          {},
          h(
            'p',
            { class: 'muted' },
            tutte.length
              ? 'Prova a ricordare le parole coperte, poi toccale per controllare.'
              : 'Evidenzia qualche frase: qui diventa una scheda con le parole importanti coperte.',
          ),
        ),
        tutte.length
          ? h(
              'div',
              { class: 'rg-conto' },
              h('span', { role: 'status' }, `Ne sai ${so} su ${tutte.length}`),
              no
                ? h(
                    'button',
                    { type: 'button', class: 'btn sm', 'aria-pressed': String(solo), onclick: () => ((solo = !solo), disegna()) },
                    `Solo da rivedere (${no})`,
                  )
                : null,
              so + no
                ? h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn sm ghost',
                      onclick: () => {
                        dati.voti = {};
                        aperte = new Set();
                        cambiato();
                        disegna();
                      },
                    },
                    'Ricomincia',
                  )
                : null,
              h(
                'button',
                { type: 'button', class: 'btn sm', title: 'Un file di testo da importare in Anki, l’app per memorizzare', onclick: () => esporta(anki(tutte)) },
                ic('download', 15),
                'Schede per Anki',
              ),
            )
          : null,
      ),
      ...viste.map(scheda),
      aggiungi,
    );
  }
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\t/g, ' ').replace(/\n+/g, '<br>');
  function anki(tutte) {
    return tutte.map(s => {
      if (s.c) return { fronte: esc(s.c.d), retro: esc(s.c.r), colore: '' };
      let f = '',
        r = '',
        chiuso = true;
      for (const p of s.P) {
        const su = p.parola && s.su.has(p.k),
          coda = su ? p.t.match(/[.,;:]$/)?.[0] || '' : '';
        if (su) {
          f += (chiuso ? '<b>[…]</b>' : '') + coda;
          r += `<b>${esc(coda ? p.t.slice(0, -1) : p.t)}</b>${coda}`;
          chiuso = !!coda;
        } else if (p.t === ' ' && !chiuso) {
          r += ' ';
          f += '\u0001'; // spazio fra due parole coperte: resta solo se dopo c'è una parola scoperta
        } else {
          f += esc(p.t);
          r += esc(p.t);
          chiuso = true;
        }
      }
      return { fronte: f.replace(/\u0001+(?=\S)/g, ' ').replace(/\u0001/g, ''), retro: `${r}<br><small>${esc(etichetta(s.x))}</small>`, colore: s.x.c };
    });
  }
  return { el, disegna, quante: () => schede().length };
}
// il file che Anki importa: domanda, risposta, mazzo, etichetta (docs.ankiweb.net/importing/text-files)
export const perAnki = (righe, mazzo, nomiColori) =>
  ['#separator:tab', '#html:true', '#deck column:3', '#tags column:4']
    .concat(
      righe.map(r =>
        [r.fronte, r.retro, mazzo.replace(/[\t"]/g, ' ').replace(/::/g, ':'), r.colore === '' ? '' : nomiColori[r.colore].trim().replace(/\s+/g, '_')].join(
          '\t',
        ),
      ),
    )
    .join('\n') + '\n';
