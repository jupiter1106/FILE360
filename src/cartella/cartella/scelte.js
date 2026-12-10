/* Cartella ZIP: «Estrai…», le scelte */
export function cartellaScelte(ca) {
  /* ---------- «Estrai…»: scelte ---------- */
  function pannelloEstrai({ soloSel = false } = {}) {
    if (ca.st.lavoro) return;
    const a = ca.corr(),
      sel = [...ca.st.sel];
    const o = {
      cosa: soloSel && sel.length ? 'sel' : 'tutto',
      dove: 'cartella',
      struttura: 'mantieni',
      conflitto: 'rinomina',
      gruppi: new Set(),
      min: '',
      max: '',
      nome: '',
      sistema: ca.st.sistema,
    };
    const tutti = ca.fileSotto(a.radice),
      utente = tutti.filter(n => !n.sistema);
    const presenti = new Map();
    for (const n of tutti) {
      if (!o.sistema && n.sistema) continue;
      const g = ca.tipo(n).g;
      presenti.set(g, (presenti.get(g) || 0) + 1);
    }
    const radio = (nome, k, v, l, sub) =>
      ca.h(
        'label',
        { class: 'cz-op' },
        ca.h('input', {
          type: 'radio',
          name: nome,
          checked: o[k] === v,
          onchange: () => {
            o[k] = v;
            agg();
          },
        }),
        ca.h('span', {}, ca.h('b', {}, l), sub ? ca.h('span', {}, sub) : null),
      );
    const chips = ca.h(
      'div',
      { class: 'cz-chips' },
      [...presenti]
        .sort((x, y) => y[1] - x[1])
        .map(([g, n]) =>
          ca.h(
            'button',
            {
              type: 'button',
              class: 'chip',
              'aria-pressed': 'false',
              onclick: e => {
                o.gruppi.has(g) ? o.gruppi.delete(g) : o.gruppi.add(g);
                e.currentTarget.setAttribute('aria-pressed', String(o.gruppi.has(g)));
                e.currentTarget.classList.toggle('on', o.gruppi.has(g));
                agg();
              },
            },
            `${ca.GRUPPI[g]} · ${n}`,
          ),
        ),
    );
    const num = (k, ph) =>
      ca.h('input', {
        class: 'input cz-mb',
        type: 'number',
        min: '0',
        step: 'any',
        inputmode: 'decimal',
        placeholder: ph,
        oninput: e => {
          o[k] = e.target.value;
          agg();
        },
      });
    const veloci = ca.h(
      'div',
      { class: 'cz-chips' },
      [
        ['sotto 1 MB', '', '1'],
        ['1–10 MB', '1', '10'],
        ['10–100 MB', '10', '100'],
        ['sopra 100 MB', '100', ''],
      ].map(([l, mi, ma]) =>
        ca.h(
          'button',
          {
            type: 'button',
            class: 'chip',
            onclick: () => {
              o.min = mi;
              o.max = ma;
              const [i1, i2] = scatola.querySelectorAll('.cz-mb');
              i1.value = mi;
              i2.value = ma;
              agg();
            },
          },
          l,
        ),
      ),
    );
    const riass = ca.h('p', { class: 'cz-riass', 'aria-live': 'polite' }),
      via = ca.h('button', { type: 'button', class: 'btn primary' }, ca.ic('extract', 17), 'Estrai');
    const filtro = () => {
      const mi = o.min === '' ? null : +o.min * 1e6,
        ma = o.max === '' ? null : +o.max * 1e6,
        q = o.nome.trim().toLocaleLowerCase('it');
      if (!o.gruppi.size && mi == null && ma == null && !q) return null;
      return n =>
        (!o.gruppi.size || o.gruppi.has(ca.tipo(n).g)) &&
        (mi == null || n.size >= mi) &&
        (ma == null || n.size <= ma) &&
        (!q || n.nome.toLocaleLowerCase('it').includes(q));
    };
    const scelti = () => {
      const nodi = o.cosa === 'sel' ? sel : [a.radice];
      let fs = nodi.flatMap(n => ca.fileSotto(n)).filter(n => o.sistema || !n.sistema);
      const f = filtro();
      if (f) fs = fs.filter(f);
      return { nodi, fs, f };
    };
    function agg() {
      const { fs } = scelti(),
        dim = fs.reduce((x, n) => x + n.size, 0);
      const dove = !ca.FS
        ? 'nei download, uno per uno'
        : o.dove === 'qui'
          ? 'nella cartella dello ZIP'
          : o.dove === 'cartella'
            ? `nella nuova cartella «${ca.stem(ca.st.a.pila.length ? a.nome : ca.st.a.nome)}», accanto allo ZIP`
            : 'nella cartella che scegli';
      riass.replaceChildren(
        fs.length
          ? ca.h(
              'span',
              {},
              'Estraggo ',
              ca.h('b', {}, ca.plur(fs.length, 'file', 'file')),
              ` (${ca.peso(dim)}) ${dove}` + (o.struttura === 'piatta' ? ', tutti insieme senza sottocartelle.' : '.'),
            )
          : ca.h('span', { class: 'cz-no' }, 'Nessun file corrisponde a queste scelte.'),
      );
      via.disabled = !fs.length;
    }
    const scatola = ca.h(
      'div',
      { class: 'cz-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Estrai con le tue scelte' },
      ca.h(
        'div',
        { class: 'cz-dlg-h' },
        ca.h('h2', {}, ca.FS ? 'Estrai con le tue scelte' : 'Salva i file con le tue scelte'),
        ca.h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => chiudi() }, ca.ic('x', 18)),
      ),
      ca.h(
        'div',
        { class: 'cz-dlg-b' },
        ca.h(
          'section',
          {},
          ca.h('h3', {}, 'Cosa'),
          ca.h(
            'div',
            { class: 'cz-ops' },
            radio('cosa', 'cosa', 'tutto', 'Tutto l’archivio', `${ca.plur(utente.length, 'file', 'file')} · ${ca.peso(a.radice.size)}`),
            sel.length
              ? radio(
                  'cosa',
                  'cosa',
                  'sel',
                  'Solo gli elementi scelti',
                  `${ca.plur(sel.length, 'elemento', 'elementi')} · ${ca.peso(sel.reduce((x, n) => x + n.size, 0))}`,
                )
              : null,
          ),
        ),
        ca.h('section', {}, ca.h('h3', {}, 'Solo alcuni tipi', ca.h('span', {}, ' · facoltativo')), chips),
        ca.h(
          'section',
          {},
          ca.h('h3', {}, 'Per dimensione', ca.h('span', {}, ' · facoltativo')),
          veloci,
          ca.h('div', { class: 'cz-range' }, ca.h('label', {}, 'da', num('min', '0'), 'MB'), ca.h('label', {}, 'a', num('max', 'senza limite'), 'MB')),
        ),
        ca.h(
          'section',
          {},
          ca.h('h3', {}, 'Nel nome', ca.h('span', {}, ' · facoltativo')),
          ca.h('input', {
            class: 'input',
            type: 'search',
            placeholder: 'es. fattura, 2024, .pdf',
            oninput: e => {
              o.nome = e.target.value;
              agg();
            },
          }),
        ),
        ca.FS
          ? ca.h(
              'section',
              {},
              ca.h('h3', {}, 'Dove'),
              ca.h(
                'div',
                { class: 'cz-ops' },
                radio(
                  'dove',
                  'dove',
                  'cartella',
                  `In una nuova cartella «${ca.stem(ca.st.a.nome)}»`,
                  'accanto allo ZIP: niente si mescola con i file che ci sono già',
                ),
                radio('dove', 'dove', 'qui', 'Nella cartella dello ZIP', 'dove si trova l’archivio'),
                radio('dove', 'dove', 'scegli', 'In un’altra cartella…', 'la scegli tu'),
              ),
            )
          : null,
        ca.h(
          'section',
          {},
          ca.h('h3', {}, 'Cartelle'),
          ca.h(
            'div',
            { class: 'cz-ops' },
            radio('str', 'struttura', 'mantieni', 'Mantieni le cartelle dell’archivio', null),
            radio('str', 'struttura', 'piatta', 'Tutti i file in una cartella sola', 'i nomi uguali diventano «nome (2)»'),
          ),
        ),
        ca.FS
          ? ca.h(
              'section',
              {},
              ca.h('h3', {}, 'Se un file c’è già'),
              ca.h(
                'div',
                { class: 'cz-ops' },
                radio('conf', 'conflitto', 'rinomina', 'Tieni tutti e due', 'il nuovo diventa «nome (2)»'),
                radio('conf', 'conflitto', 'sostituisci', 'Sostituisci', 'con quello dell’archivio'),
                radio('conf', 'conflitto', 'salta', 'Salta', 'resta quello che c’è'),
              ),
            )
          : null,
        ca.h(
          'label',
          { class: 'cz-op cz-sys' },
          ca.h('input', {
            type: 'checkbox',
            checked: o.sistema,
            onchange: e => {
              o.sistema = e.target.checked;
              agg();
            },
          }),
          ca.h('span', {}, ca.h('b', {}, 'Includi i file di sistema'), ca.h('span', {}, '__MACOSX, .DS_Store, Thumbs.db: di solito non servono')),
        ),
      ),
      ca.h(
        'div',
        { class: 'cz-dlg-f' },
        riass,
        ca.h('div', { class: 'cz-dlg-bt' }, ca.h('button', { type: 'button', class: 'btn ghost', onclick: () => chiudi() }, 'Annulla'), via),
      ),
    );
    const velo = ca.h(
      'div',
      {
        class: 'cz-velo',
        onmousedown: e => {
          if (e.target === velo) chiudi();
        },
      },
      scatola,
    );
    function chiudi() {
      velo.remove();
      document.removeEventListener('keydown', esc, true);
      ca.lista?.focus();
    }
    const esc = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        chiudi();
      }
    };
    document.addEventListener('keydown', esc, true);
    via.onclick = () => {
      const { nodi, f } = scelti();
      chiudi();
      ca.estrai({
        nodi,
        base: o.cosa === 'sel' ? ca.st.cwd : a.radice,
        dove: o.dove,
        struttura: o.struttura,
        conflitto: o.conflitto,
        filtro: f,
        sistema: o.sistema,
      });
    };
    document.body.append(velo);
    agg();
    via.focus();
  }

  Object.assign(ca, { pannelloEstrai });
}
