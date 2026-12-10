import { Consegne } from '../consegne.js';
/* Cartella ZIP: disegno dell'elenco, selezione e tastiera, apertura di un elemento, anteprima */
export function cartellaDisegno(ca) {
  function disegna() {
    const app = ca.$('#cz');
    if (!ca.st.a) return ca.vuoto();
    const c = ca.corr(),
      tot = ca.st.a.radice;
    ca.LISTA = ca.elenco();
    const nomeCart = ca.stem(ca.st.a.nome);
    // barra del titolo: archivio, numeri, azioni principali
    const testa = ca.h(
      'header',
      { class: 'cz-testa' },
      ca.h(
        'div',
        { class: 'cz-id' },
        ca.h('span', { class: 'cz-zip' }, ca.ic('zip', 22)),
        ca.h(
          'div',
          { class: 'cz-tt' },
          ca.h('h1', { title: ca.st.a.nome }, ca.st.a.nome),
          ca.h(
            'span',
            { class: 'cz-meta' },
            `${ca.plur(tot.nFile, 'file', 'file')} · ${ca.peso(tot.size)}` + ca.risp(tot, ' · ridotto del '),
            ca.st.a.cifrati ? ca.h('span', { class: 'cz-lock', title: 'Ci sono file protetti da password' }, ca.ic('key', 13), 'con password') : null,
          ),
        ),
      ),
      ca.h(
        'div',
        { class: 'cz-az' },
        ca.FS
          ? ca.h(
              'button',
              { type: 'button', class: 'btn primary cz-qui', title: 'Estrae nella cartella dove si trova lo ZIP', onclick: () => ca.estraiRapido('qui') },
              ca.ic('extract', 17),
              'Estrai qui',
            )
          : null,
        ca.FS
          ? ca.h(
              'button',
              {
                type: 'button',
                class: 'btn cz-incart',
                title: `Crea la cartella «${nomeCart}» accanto allo ZIP ed estrae lì`,
                onclick: () => ca.estraiRapido('cartella'),
              },
              ca.ic('folder', 17),
              ca.h('span', { class: 'cz-lbl' }, 'Estrai in «', ca.h('b', {}, nomeCart), '»'),
            )
          : null,
        ca.h(
          'button',
          { type: 'button', class: 'btn cz-pers', onclick: () => ca.pannelloEstrai() },
          ca.ic('settings', 17),
          ca.FS ? 'Estrai…' : 'Salva i file…',
        ),
        ca.h(
          'button',
          {
            type: 'button',
            class: 'icon-btn cz-altro',
            title: 'Altro',
            'aria-label': 'Altro',
            'aria-haspopup': 'menu',
            onclick: e => ca.menuAltro(e.currentTarget),
          },
          ca.ic('more', 20),
        ),
      ),
    );
    const schede =
      ca.st.archivi.length > 1
        ? ca.h(
            'nav',
            { class: 'cz-schede', 'aria-label': 'Archivi aperti' },
            ca.st.archivi.map(a =>
              ca.h('button', { type: 'button', class: 'cz-scheda' + (a === ca.st.a ? ' on' : ''), onclick: () => ca.mostra(a) }, ca.ic('zip', 14), a.nome),
            ),
          )
        : null;
    // percorso e ricerca
    const briciole = [];
    const tappe = [];
    for (let n = ca.st.cwd; n; n = n.padre) tappe.unshift(n);
    const pilaN = [ca.st.a, ...ca.st.a.pila];
    pilaN.forEach((p, i) => {
      const ultima = i === pilaN.length - 1;
      if (i) briciole.push(ca.h('span', { class: 'cz-sep' }, ca.ic('right', 14)));
      const rad = p.radice;
      briciole.push(
        ca.h(
          'button',
          {
            type: 'button',
            class: 'cz-bc' + (ultima && ca.st.cwd === rad ? ' on' : ''),
            onclick: () => {
              while (ca.st.a.pila.length > i) ca.st.a.pila.pop();
              ca.vai(rad);
            },
          },
          ca.ic('zip', 14),
          p.nome,
        ),
      );
      if (ultima)
        for (const n of tappe.slice(1)) {
          briciole.push(ca.h('span', { class: 'cz-sep' }, ca.ic('right', 14)));
          briciole.push(ca.h('button', { type: 'button', class: 'cz-bc' + (n === ca.st.cwd ? ' on' : ''), onclick: () => ca.vai(n) }, n.nome));
        }
    });
    const cerca = ca.h('input', {
      class: 'input cz-cerca',
      type: 'search',
      placeholder: `Cerca in ${ca.st.cwd === c.radice ? c.nome : ca.st.cwd.nome}`,
      value: ca.st.cerca,
      'aria-label': 'Cerca nell’archivio',
      oninput: e => {
        ca.st.cerca = e.target.value.trim();
        ca.st.sel.clear();
        ca.st.fuoco = -1;
        ca.LISTA = ca.elenco();
        disegnaLista();
        piede();
      },
    });
    const nav = ca.h(
      'div',
      { class: 'cz-nav' },
      ca.h(
        'button',
        { type: 'button', class: 'icon-btn', title: 'Indietro (Alt+←)', 'aria-label': 'Indietro', disabled: !ca.st.dietro.length, onclick: ca.indietro },
        ca.ic('back', 18),
      ),
      ca.h(
        'button',
        { type: 'button', class: 'icon-btn cz-fw', title: 'Avanti (Alt+→)', 'aria-label': 'Avanti', disabled: !ca.st.avanti.length, onclick: ca.avanti },
        ca.ic('arrow', 18),
      ),
      ca.h(
        'button',
        {
          type: 'button',
          class: 'icon-btn cz-up',
          title: 'Cartella superiore (Backspace)',
          'aria-label': 'Cartella superiore',
          disabled: !ca.st.cwd.padre && !ca.st.a.pila.length,
          onclick: ca.su,
        },
        ca.ic('back', 18),
      ),
      ca.h('div', { class: 'cz-briciole' }, briciole),
      ca.h('label', { class: 'cz-cw' }, ca.ic('search', 16), cerca),
      ca.h(
        'button',
        {
          type: 'button',
          class: 'icon-btn' + (ca.st.lato ? ' on' : ''),
          title: 'Anteprima (barra spaziatrice)',
          'aria-label': 'Anteprima',
          'aria-pressed': String(ca.st.lato),
          onclick: () => {
            ca.st.lato = !ca.st.lato;
            disegna();
          },
        },
        ca.ic('eye', 18),
      ),
    );
    // password
    const pw =
      c.cifrati && ca.st.pwOk !== true
        ? ca.h(
            'div',
            { class: 'cz-pw' },
            ca.ic('key', 16),
            ca.h('span', {}, 'Alcuni file sono protetti da password.'),
            ca.h('input', {
              class: 'input',
              type: 'password',
              placeholder: 'Password',
              value: ca.st.pw,
              autocomplete: 'off',
              'aria-label': 'Password dell’archivio',
              onkeydown: e => {
                if (e.key === 'Enter') provaPw(e.target.value);
              },
            }),
            ca.h('button', { type: 'button', class: 'btn sm', onclick: e => provaPw(e.currentTarget.previousElementSibling.value) }, 'Sblocca'),
            ca.st.pwOk === false ? ca.h('span', { class: 'cz-pw-no' }, 'Password non giusta') : null,
          )
        : null;
    // intestazione delle colonne
    const col = (k, l, cls = '') =>
      ca.h(
        'button',
        {
          type: 'button',
          class: 'cz-col ' + cls + (ca.st.ordine.k === k ? ' on' : ''),
          'aria-sort': ca.st.ordine.k === k ? (ca.st.ordine.dir > 0 ? 'ascending' : 'descending') : 'none',
          onclick: () => {
            ca.st.ordine = { k, dir: ca.st.ordine.k === k ? -ca.st.ordine.dir : 1 };
            ca.LISTA = ca.elenco();
            disegnaLista();
            intest();
          },
        },
        l,
        ca.st.ordine.k === k ? ca.ic('chevron', 13) : null,
      );
    const testaL = ca.h('div', { class: 'cz-riga cz-th', role: 'row' });
    const intest = () =>
      testaL.replaceChildren(
        col('nome', 'Nome', 'c-nome'),
        col('t', 'Ultima modifica', 'c-t'),
        col('tipo', 'Tipo', 'c-tipo'),
        col('size', 'Dimensione', 'c-size'),
        col('csize', 'Risparmio', 'c-csize'),
      );
    intest();
    ca.spaz = ca.h('div', { class: 'cz-spaz' });
    ca.lista = ca.h(
      'div',
      {
        class: 'cz-lista',
        role: 'grid',
        tabindex: '0',
        'aria-label': 'Contenuto dell’archivio',
        'aria-multiselectable': 'true',
        onscroll: () => disegnaRighe(),
        onkeydown: tasti,
        oncontextmenu: e => {
          if (e.target === ca.lista || e.target === ca.spaz) {
            e.preventDefault();
            ca.st.sel.clear();
            disegnaRighe();
            ca.menuContesto(e, null);
          }
        },
      },
      ca.spaz,
    );
    ca.corpo = ca.h(
      'div',
      { class: 'cz-corpo' + (ca.st.lato ? ' lato' : '') },
      ca.h('div', { class: 'cz-tab' }, testaL, ca.lista),
      ca.st.lato ? ca.h('aside', { class: 'cz-lato', 'aria-label': 'Anteprima' }) : null,
    );
    app.replaceChildren(
      ...[testa, ca.barraProposta(), ca.barraIdee(), schede, nav, pw, ca.corpo].filter(Boolean),
      ca.h('footer', { class: 'cz-piede', 'aria-live': 'polite' }),
      ca.$('#cz-prog') || ca.h('div', { id: 'cz-prog', hidden: true }),
    );
    disegnaLista();
    piede();
    lato();
  }
  function disegnaLista() {
    if (!ca.lista) return;
    ca.spaz.style.height = ca.LISTA.length * ca.RH + 'px';
    if (!ca.LISTA.length)
      ca.spaz.replaceChildren(ca.h('div', { class: 'cz-vuota' }, ca.st.cerca ? `Nessun file con «${ca.st.cerca}»` : 'Questa cartella è vuota'));
    disegnaRighe(true);
  }

  function disegnaRighe(forza) {
    if (!ca.lista || !ca.LISTA.length) return;
    const da = Math.max(0, Math.floor(ca.lista.scrollTop / ca.RH) - 8),
      a = Math.min(ca.LISTA.length, Math.ceil((ca.lista.scrollTop + ca.lista.clientHeight) / ca.RH) + 8);
    if (!forza && da === ca.righeDa && a === ca.righeA) return;
    ca.righeDa = da;
    ca.righeA = a;
    const out = [];
    for (let i = da; i < a; i++) out.push(riga(ca.LISTA[i], i));
    ca.spaz.replaceChildren(...out);
  }
  function riga(n, i) {
    const t = ca.tipo(n),
      on = ca.st.sel.has(n);
    const nomeCel = ca.h(
      'span',
      { class: 'cz-c c-nome' },
      ca.h(
        'span',
        { class: 'cz-ti t-' + t.c, 'aria-hidden': 'true' },
        n.dir ? ca.ic('folder', 17) : ca.ext(n.nome) === 'zip' ? ca.ic('zip', 17) : ca.h('b', {}, (ca.ext(n.nome) || '·').slice(0, 4).toUpperCase()),
      ),
      ca.h(
        'span',
        { class: 'cz-nm' },
        ca.h('span', { class: 'cz-n', title: n.nome }, n.nome),
        ca.st.cerca && n.padre && n.padre !== ca.st.cwd
          ? ca.h('span', { class: 'cz-dove' }, n.padre.path.slice(ca.st.cwd.path ? ca.st.cwd.path.length + 1 : 0))
          : null,
      ),
      n.v && ca.Z.serveP(n.v) ? ca.h('span', { class: 'cz-l', title: 'Protetto da password' }, ca.ic('key', 13)) : null,
    );
    const r = ca.h(
      'div',
      {
        class: 'cz-riga' + (on ? ' sel' : '') + (i === ca.st.fuoco ? ' fuoco' : ''),
        role: 'row',
        'aria-selected': String(on),
        style: { top: i * ca.RH + 'px' },
        dataset: { i },
        onmousedown: e => {
          if (e.button === 2 && ca.st.sel.has(n)) return;
          scegli(i, e);
        },
        ondblclick: () => attiva(n),
        oncontextmenu: e => {
          e.preventDefault();
          if (!ca.st.sel.has(n)) scegli(i, {});
          ca.menuContesto(e, n);
        },
      },
      nomeCel,
      ca.h(
        'span',
        { class: 'cz-c c-t' },
        n.t ? n.t.toLocaleDateString('it-IT') + ' ' + n.t.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '',
      ),
      ca.h('span', { class: 'cz-c c-tipo' }, t.l),
      ca.h('span', { class: 'cz-c c-size' }, n.dir ? (n.nFile ? ca.plur(n.nFile, 'file', 'file') : 'vuota') : ca.peso(n.size)),
      ca.h('span', { class: 'cz-c c-csize' }, n.dir ? '' : ca.risp(n, '') || '—'),
    );
    if (!n.dir && n.size <= 50e6 && !(n.v && ca.Z.serveP(n.v) && !ca.st.pw)) {
      r.draggable = true;
      r.addEventListener('dragstart', e => trascina(e, n));
    }
    return r;
  }
  function piede() {
    const p = ca.$('.cz-piede');
    if (!p) return;
    const sel = [...ca.st.sel],
      fs = sel.flatMap(n => ca.fileSotto(n)),
      dim = fs.reduce((a, n) => a + n.size, 0);
    p.replaceChildren(
      ...[
        ca.h('span', {}, ca.plur(ca.LISTA.length, 'elemento', 'elementi')),
        sel.length
          ? ca.h('span', { class: 'cz-psel' }, `${ca.plur(sel.length, 'selezionato', 'selezionati')} · ${ca.plur(fs.length, 'file', 'file')} · ${ca.peso(dim)}`)
          : null,
        ca.h('span', { class: 'cz-grow' }),
        ca.h('span', { class: 'cz-priv' }, ca.ic('check', 13), 'Tutto avviene su questo computer'),
      ].filter(Boolean),
    );
  }

  /* ---------- selezione e tastiera ---------- */
  function scegli(i, e) {
    const n = ca.LISTA[i];
    if (!n) return;
    if (e.shiftKey && ca.st.ancora >= 0) {
      if (!e.ctrlKey && !e.metaKey) ca.st.sel.clear();
      const [a, b] = [Math.min(ca.st.ancora, i), Math.max(ca.st.ancora, i)];
      for (let k = a; k <= b; k++) ca.st.sel.add(ca.LISTA[k]);
    } else if (e.ctrlKey || e.metaKey) {
      ca.st.sel.has(n) ? ca.st.sel.delete(n) : ca.st.sel.add(n);
      ca.st.ancora = i;
    } else {
      ca.st.sel.clear();
      ca.st.sel.add(n);
      ca.st.ancora = i;
    }
    ca.st.fuoco = i;
    ritocca();
    piede();
    lato();
  }
  // la selezione cambia sulle righe che ci sono (non si ridisegnano: il doppio clic resta sulla stessa riga)
  function ritocca() {
    if (!ca.spaz) return;
    for (const r of ca.spaz.children) {
      const i = +r.dataset.i,
        n = ca.LISTA[i];
      if (!n) continue;
      const on = ca.st.sel.has(n);
      r.classList.toggle('sel', on);
      r.classList.toggle('fuoco', i === ca.st.fuoco);
      r.setAttribute('aria-selected', String(on));
    }
  }
  function vedi(i) {
    if (i * ca.RH < ca.lista.scrollTop) ca.lista.scrollTop = i * ca.RH;
    else if ((i + 1) * ca.RH > ca.lista.scrollTop + ca.lista.clientHeight) ca.lista.scrollTop = (i + 1) * ca.RH - ca.lista.clientHeight;
  }
  function tasti(e) {
    const n = ca.LISTA.length;
    if (!n && !['Backspace'].includes(e.key)) return;
    const muovi = i => {
      i = Math.max(0, Math.min(n - 1, i));
      scegli(i, e.shiftKey ? { shiftKey: true } : {});
      vedi(i);
    };
    const passo = Math.max(1, Math.floor(ca.lista.clientHeight / ca.RH) - 1);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      muovi(ca.st.fuoco + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      muovi(ca.st.fuoco < 0 ? 0 : ca.st.fuoco - 1);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      muovi(ca.st.fuoco + passo);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      muovi(ca.st.fuoco - passo);
    } else if (e.key === 'Home') {
      e.preventDefault();
      muovi(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      muovi(n - 1);
    } else if (e.key === 'Enter' && ca.st.fuoco >= 0) {
      e.preventDefault();
      attiva(ca.LISTA[ca.st.fuoco]);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      ca.su();
    } else if (e.key === ' ') {
      e.preventDefault();
      ca.st.lato = !ca.st.lato;
      disegna();
      ca.lista.focus();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      ca.LISTA.forEach(x => ca.st.sel.add(x));
      ritocca();
      piede();
      lato();
    } else if (e.key === 'Escape') {
      if (ca.st.sel.size) {
        ca.st.sel.clear();
        ritocca();
        piede();
        lato();
      }
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // scrivendo si va al primo nome che comincia così
      clearTimeout(tasti.t);
      tasti.q = (tasti.q || '') + e.key.toLowerCase();
      tasti.t = setTimeout(() => {
        tasti.q = '';
      }, 800);
      const i = ca.LISTA.findIndex(x => x.nome.toLowerCase().startsWith(tasti.q));
      if (i >= 0) muovi(i);
    }
  }

  /* ---------- aprire un elemento ---------- */
  function attiva(n) {
    if (n.dir) return ca.vai(n);
    if (ca.ext(n.nome) === 'zip') return ca.annidato(n);
    apriInFile360([n]);
  }
  async function provaPw(p) {
    const v = ca.corr().voci.find(x => ca.Z.serveP(x));
    if (!v) return;
    const ok = await ca.Z.provaPassword(v, p);
    ca.st.pw = ok ? p : '';
    ca.st.pwOk = ok;
    disegna();
    if (ok) ca.avviso('Archivio sbloccato', 'ok');
  }
  // i byte in chiaro di un file (in memoria: per l'anteprima, per aprirlo in file360, per trascinarlo fuori)
  async function blobDi(n, { zitto = false } = {}) {
    if (ca.Z.serveP(n.v) && !ca.st.pw) {
      if (!zitto) ca.avviso('Questo file è protetto: scrivi la password in alto', 'bad');
      return null;
    }
    try {
      return await new Response(await ca.Z.apri(n.v, { password: ca.st.pw })).blob();
    } catch (e) {
      if (!zitto) ca.avviso(`«${n.nome}»: ${e.codice === 'password' ? 'password non giusta' : e.message}`, 'bad');
      return null;
    }
  }
  // un file passa a file360 (finestra nuova): si lascia nell'archivio del browser, la finestra lo prende e lo cancella
  async function apriInFile360(nodi, strumento) {
    const files = [];
    if (nodi.length > 5) ca.avviso(`Preparo ${ca.plur(nodi.length, 'file', 'file')} per file360…`, 'ok');
    for (const n of nodi) {
      const b = await blobDi(n);
      if (!b) return;
      files.push(new File([b], n.nome, { type: ca.mime(n.nome), lastModified: +(n.t || Date.now()) }));
    }
    await consegna(files, strumento);
  }
  async function consegna(files, strumento) {
    try {
      const id = await Consegne.metti({ files, strumento: strumento || null, t: Date.now() });
      const u = '/?' + (strumento && strumento !== 'galleria' ? '' : 'apri&') + 'consegna=' + id;
      if (!window.open(u, '_blank')) location.href = u;
    } catch (e) {
      ca.avviso('Non riesco a passare il file a file360: ' + e.message, 'bad');
    }
  }

  function trascina(e, n) {
    const u = ca.pronti.get(n);
    if (u) {
      e.dataTransfer.setData('DownloadURL', `${ca.mime(n.nome)}:${n.nome}:${u}`);
      e.dataTransfer.effectAllowed = 'copy';
      return;
    }
    e.dataTransfer.setData('text/plain', n.nome);
    blobDi(n, { zitto: true }).then(b => {
      if (b) ca.pronti.set(n, URL.createObjectURL(b));
    });
  }

  async function lato() {
    const el = ca.$('.cz-lato');
    if (!el) return;
    const g = ++ca.latoGen,
      sel = [...ca.st.sel];
    if (sel.length !== 1) {
      const fs = sel.flatMap(n => ca.fileSotto(n)),
        a = ca.corr();
      el.replaceChildren(
        ca.h(
          'div',
          { class: 'cz-lv' },
          ca.h('span', { class: 'cz-lv-ic' }, ca.ic('zip', 40, 1.5)),
          ca.h('b', {}, sel.length ? ca.plur(sel.length, 'elemento scelto', 'elementi scelti') : a.nome),
          ca.h(
            'span',
            { class: 'cz-lv-m' },
            sel.length
              ? `${ca.plur(fs.length, 'file', 'file')} · ${ca.peso(fs.reduce((x, n) => x + n.size, 0))}`
              : `${ca.plur(a.radice.nFile, 'file', 'file')} · ${ca.peso(a.radice.size)}`,
          ),
          ca.h('span', { class: 'cz-lv-m' }, 'Scegli un file per vederlo qui.'),
        ),
      );
      return;
    }
    const n = sel[0],
      t = ca.tipo(n);
    const info = ca.h(
      'dl',
      { class: 'cz-info' },
      ...[
        ['Tipo', t.l],
        ['Dimensione', n.dir ? `${ca.plur(n.nFile, 'file', 'file')} · ${ca.peso(n.size)}` : ca.peso(n.size)],
        !n.dir ? ['Nello ZIP', ca.peso(n.csize) + (ca.risp(n, ', ridotto del ') ? ca.risp(n, ', ridotto del ') : ', non compresso')] : null,
        n.t ? ['Ultima modifica', n.t.toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' })] : null,
        ['Percorso', n.path],
        n.v && ca.Z.serveP(n.v) ? ['Protezione', 'con password'] : null,
      ]
        .filter(Boolean)
        .flatMap(([k, v]) => [ca.h('dt', {}, k), ca.h('dd', {}, v)]),
    );
    const vista = ca.h(
      'div',
      { class: 'cz-lv' },
      ca.h('span', { class: 'cz-lv-ic t-' + t.c }, n.dir ? ca.ic('folder', 40, 1.5) : ca.ic(t.c === 'img' ? 'image' : t.c === 'pdf' ? 'pdf' : 'file', 40, 1.5)),
      ca.h('b', { class: 'cz-lv-n' }, n.nome),
    );
    const az = ca.h(
      'div',
      { class: 'cz-lv-az' },
      n.dir
        ? ca.h('button', { type: 'button', class: 'btn sm', onclick: () => ca.vai(n) }, 'Apri la cartella')
        : ca.h(
            'button',
            { type: 'button', class: 'btn sm primary', onclick: () => attiva(n) },
            ca.ext(n.nome) === 'zip' ? 'Apri l’archivio' : 'Apri in file360',
          ),
      ca.h('button', { type: 'button', class: 'btn sm', onclick: () => ca.pannelloEstrai({ soloSel: true }) }, ca.FS ? 'Estrai…' : 'Salva…'),
    );
    el.replaceChildren(vista, az, info);
    if (n.dir || n.size > 30e6) return;
    const g2 =
      t.c === 'img' && !/^(tif|tiff|heic|heif)$/.test(ca.ext(n.nome))
        ? 'img'
        : t.c === 'txt' || /^(csv|xml)$/.test(ca.ext(n.nome))
          ? 'txt'
          : t.g === 'media'
            ? t.l === 'Video'
              ? 'video'
              : 'audio'
            : null;
    if (!g2) return;
    const b = await blobDi(n, { zitto: true });
    if (!b || g !== ca.latoGen) return;
    if (g2 === 'txt') {
      const s = await b.slice(0, 64e3).text();
      vista.replaceChildren(ca.h('pre', { class: 'cz-pre' }, s + (b.size > 64e3 ? '\n…' : '')));
      return;
    }
    const u = URL.createObjectURL(b);
    vista.replaceChildren(g2 === 'img' ? ca.h('img', { class: 'cz-img', src: u, alt: n.nome }) : ca.h(g2, { class: 'cz-media', src: u, controls: true }));
    const vecchio = lato.u;
    lato.u = u;
    if (vecchio) setTimeout(() => URL.revokeObjectURL(vecchio), 2000);
  }

  Object.assign(ca, { disegna, disegnaRighe, piede, ritocca, attiva, blobDi, apriInFile360, consegna, lato });
}
