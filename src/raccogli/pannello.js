import { sec } from '../app/attrezzi-pdf.js';
import { checkbox, modal, plural } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { MODI, daPdf, fonte } from './fonti.js';
import { COLORI } from './parti.js';
import { DATI, semplice } from './trova.js';
/* Evidenzia e raccogli · il pannello: cerca, proponi, citazioni, aspetto, file */

const pallino = c => h('i', { class: 'rg-pt', style: { '--c': COLORI[c].tinta }, 'aria-hidden': 'true' });

/* le frasi trovate, da scegliere: tutte segnate, un tocco toglie quelle che non servono. → le scelte e il colore, o null */
export function scegliFrasi({ titolo, frasi, evidenzia, S, dove }) {
  return new Promise(res => {
    const si = new Set(frasi.map((_, i) => i));
    let colore = S.colore,
      fatto = false;
    const conto = () => {
      vai.disabled = !si.size;
      vai.replaceChildren(ic('plus', 16), si.size === 1 ? 'Raccogli la frase' : `Raccogli le ${si.size} frasi`);
      tutte.checked = si.size === frasi.length;
      tutte.indeterminate = si.size > 0 && si.size < frasi.length;
    };
    const righe = frasi.map((f, i) => {
      const c = h('input', { type: 'checkbox', checked: true, onchange: () => (c.checked ? si.add(i) : si.delete(i), conto()) }),
        t = h('span', { class: 'rg-frase' });
      const [a, z] = evidenzia(f.t);
      t.append(z > a ? [f.t.slice(0, a)] : f.t);
      if (z > a) t.append(h('mark', {}, f.t.slice(a, z)), f.t.slice(z));
      return h('label', { class: 'rg-trovata' }, c, t, h('span', { class: 'muted small' }, dove(f)));
    });
    const tutte = h('input', {
      type: 'checkbox',
      checked: true,
      onchange: () => {
        frasi.forEach((_, i) => (tutte.checked ? si.add(i) : si.delete(i)));
        righe.forEach(r => (r.firstChild.checked = tutte.checked));
        conto();
      },
    });
    const colori = h('div', { class: 'rg-colori', role: 'group', 'aria-label': 'Colore' });
    const disegnaColori = () =>
      colori.replaceChildren(
        ...COLORI.map((_, c) =>
          h('button', { type: 'button', 'aria-pressed': String(c === colore), onclick: () => ((colore = c), disegnaColori()) }, pallino(c), S.nomi[c]),
        ),
      );
    disegnaColori();
    const vai = h('button', {
      type: 'button',
      class: 'btn primary',
      onclick: () => {
        fatto = true;
        res({ scelte: frasi.filter((_, i) => si.has(i)), colore });
        m.close();
      },
    });
    const m = modal(
      [
        h('h3', {}, titolo),
        h('label', { class: 'rg-tutte' }, tutte, `Tutte (${frasi.length})`),
        h('div', { class: 'rg-elenco' }, righe),
        colori,
        h('div', { class: 'rg-azioni' }, h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'), vai),
      ],
      { width: 640, cls: 'rg-finestra', onClose: () => fatto || res(null) },
    );
    conto();
  });
}

/* A: ciò che il pannello sa fare fare allo strumento (raccogli.js) */
export function creaPannello({ S, A }) {
  const cerca = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Una parola o un nome',
    'aria-label': 'Cerca nel documento',
    enterkeyhint: 'search',
  });
  const sezCerca = sec(
    'Raccogli tutte le frasi con una parola',
    h(
      'form',
      {
        class: 'rg-cerca',
        onsubmit: e => {
          e.preventDefault();
          const q = semplice(cerca.value).trim();
          if (q.length < 2) return cerca.focus();
          A.cerca(cerca.value.trim(), q);
        },
      },
      cerca,
      h('button', { class: 'btn' }, ic('search', 16), 'Cerca'),
    ),
  );
  const sezDati = sec(
    'Trova i dati per me',
    h('p', { class: 'muted small' }, 'Mostro le frasi che li contengono: raccogli solo quelle che ti servono.'),
    h(
      'div',
      { class: 'rg-dati' },
      DATI.map(d => h('button', { type: 'button', class: 'btn sm', onclick: () => A.dati(d) }, d.nome)),
    ),
  );

  const nomi = h('div', { class: 'rg-nomi' });
  const disegnaNomi = () =>
    nomi.replaceChildren(
      ...COLORI.map((_, c) => {
        const i = h('input', {
          class: 'input',
          value: S.nomi[c],
          maxlength: 24,
          'aria-label': `Che cosa vuol dire il colore ${c + 1}`,
          onchange: () => {
            i.value = i.value.trim() || COLORI[c].nome;
            A.nomeColore(c, i.value);
          },
        });
        return h('label', {}, pallino(c), i);
      }),
    );
  const scelta = (chiave, voci, nome) => {
    const s = h(
      'select',
      { class: 'input', 'aria-label': nome, onchange: () => A.opzione(chiave, s.value) },
      voci.map(([v, t]) => h('option', { value: v, selected: S.opz[chiave] === v }, t)),
    );
    return h('label', { class: 'rg-scelta' }, h('span', {}, nome), s);
  };
  const aspetto = h('div', { class: 'rg-aspetto' });
  const disegnaAspetto = () =>
    aspetto.replaceChildren(
      checkbox('Vedi il documento mentre si forma', S.vedo, v => A.vedo(v)),
      scelta(
        'ordine',
        [
          ['testo', 'Come nel documento'],
          ['colore', 'Per colore'],
          ['preso', 'Come le hai raccolte'],
        ],
        'Ordine',
      ),
      checkbox('Titoli dei capitoli da soli', S.opz.titoli, v => A.opzione('titoli', v)),
      checkbox('Pagina accanto a ogni parte', S.opz.fonti, v => A.opzione('fonti', v)),
      checkbox('Riga del colore a sinistra', S.opz.bordi, v => A.opzione('bordi', v)),
      checkbox('Note a piè di pagina con la loro frase', S.opz.note, v => A.opzione('note', v)),
      checkbox('Fonti citate e note finali con la loro frase', S.opz.citate, v => A.opzione('citate', v)),
      checkbox('Testo dentro le figure, sotto l’immagine', S.opz.scritte, v => A.opzione('scritte', v)),
      checkbox('Segna i tagli con […]', S.opz.tagli, v => A.opzione('tagli', v)),
    );

  const citazioni = h('div', { class: 'rg-cit' });
  const CAMPI = [
    ['autore', 'Autore', 'Mario Rossi'],
    ['titolo', 'Titolo', ''],
    ['anno', 'Anno', '2024'],
    ['editore', 'Editore o rivista', ''],
    ['luogo', 'Luogo', ''],
    ['inizio', 'La prima pagina è la numero', '1'],
  ];
  function disegnaCitazioni() {
    const d = A.corrente();
    if (!d) return;
    const esempio = h('p', { class: 'muted small rg-esempio' });
    const prova = () => (esempio.textContent = 'Così: ' + fonte(d.cit, [A.paginaOra()], S.opz.modo));
    const mod = h(
      'select',
      { class: 'input', 'aria-label': 'Come citare', onchange: () => (A.opzione('modo', mod.value), disegnaCitazioni()) },
      MODI.map(([v, t]) => h('option', { value: v, selected: S.opz.modo === v }, t)),
    );
    citazioni.replaceChildren(
      h('label', { class: 'rg-scelta' }, h('span', {}, 'Accanto a ogni parte'), mod),
      S.docs.length > 1 ? h('p', { class: 'small' }, h('b', {}, d.nome)) : '',
      h(
        'div',
        { class: 'rg-campi' },
        (S.opz.modo === 'pagina' ? CAMPI.slice(-1) : CAMPI).map(([k, t, ph]) =>
          h(
            'label',
            { class: k === 'autore' || k === 'titolo' || k === 'inizio' ? 'intero' : '' },
            t,
            h('input', {
              class: 'input',
              value: d.cit[k] || '',
              placeholder: ph,
              inputmode: k === 'inizio' || k === 'anno' ? 'numeric' : null,
              onchange: e => {
                d.cit[k] = e.target.value.trim();
                prova();
                A.citazione();
              },
            }),
          ),
        ),
      ),
      esempio,
    );
    prova();
  }
  const file = h('div', { class: 'rg-file' });
  function disegnaFile() {
    file.replaceChildren(
      ...S.docs.map(d =>
        h(
          'button',
          { type: 'button', class: 'rg-doc', 'aria-pressed': String(d.id === S.d), disabled: !d.doc, onclick: () => A.apri(d.id) },
          ic('file', 16),
          h('span', {}, d.nome),
          h('span', { class: 'muted small' }, d.doc ? plural(S.it.filter(x => x.d === d.id && !x.nota).length, 'parte', 'parti') : 'da riaprire'),
        ),
      ),
      h('button', { type: 'button', class: 'btn sm', onclick: () => A.aggiungiFile() }, ic('plus', 15), 'Aggiungi un file'),
    );
  }
  const gia = h('div', { hidden: true });
  const parola = h('div', { class: 'rg-quanto', role: 'status' });
  const uscite = h(
    'div',
    { class: 'rg-uscite' },
    h('button', { type: 'button', class: 'btn sm', onclick: () => A.esci('pdf') }, ic('download', 15), 'PDF'),
    h('button', { type: 'button', class: 'btn sm', onclick: () => A.esci('stampa') }, ic('print', 15), 'Stampa'),
    h('button', { type: 'button', class: 'btn sm', onclick: () => A.esci('copia') }, ic('copy', 15), 'Copia'),
    h('button', { type: 'button', class: 'btn sm rg-orig', onclick: () => A.esci('originale') }, ic('highlight', 15), 'Originale evidenziato'),
  );
  const scarica = h('button', { type: 'button', class: 'btn primary big rg-word', onclick: () => A.esci('word') }, ic('download', 18), 'Scarica in Word');
  // sul telefono un pulsante solo, che apre l'elenco delle uscite: la pagina tiene il suo spazio
  const tutte = h(
    'button',
    { type: 'button', class: 'btn primary big rg-tutte-uscite', 'aria-haspopup': 'true', onclick: A.menuScarica },
    ic('download', 18),
    'Scarica il documento',
  );
  function disegna() {
    disegnaNomi();
    disegnaAspetto();
    disegnaCitazioni();
    disegnaFile();
  }
  return {
    lato: [
      parola,
      gia,
      sezCerca,
      sezDati,
      sec('File', file),
      sec('Che cosa vogliono dire i colori', nomi),
      sec('Aspetto del documento', aspetto),
      sec('Citazioni', citazioni),
    ],
    piede: [scarica, uscite, tutte],
    disegna,
    disegnaFile,
    disegnaCitazioni,
    disegnaAspetto,
    cercaQui: () => cerca.focus(),
    quanto(testo) {
      if (parola.textContent !== testo) parola.textContent = testo;
    },
    esistenti(n, fai) {
      gia.hidden = !n;
      gia.replaceChildren(
        n
          ? h(
              'button',
              { type: 'button', class: 'btn rg-gia', onclick: fai },
              ic('highlight', 16),
              n === 1 ? 'Raccogli l’evidenziatura che c’è già nel file' : `Raccogli le ${n} evidenziature già nel file`,
            )
          : '',
      );
    },
    async compilaCitazione(d) {
      const v = await daPdf(d.doc.pdfjs);
      d.cit = { ...v, ...d.cit };
      if (A.corrente() === d) disegnaCitazioni();
    },
  };
}
