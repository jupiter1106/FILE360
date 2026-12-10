/* =====================================================================
   file360 · Cartella ZIP: la finestra che si apre con «Apri con file360» su un archivio .zip.
   Leggera (non carica tutto file360): l'archivio si sfoglia come una cartella del computer, con colonne, ordinamento,
   ricerca, anteprima e archivi dentro archivi; da qui si estrae:
   - «Estrai qui»: nella cartella dove sta lo ZIP;
   - «Estrai in “Nome”»: in una nuova cartella con il nome dell'archivio, accanto allo ZIP;
   - «Estrai…»: scegli cosa (tutto, i selezionati, per tipo, per dimensione, per nome), dove, se tenere le cartelle e
     cosa fare dei file che esistono già.
   Il browser non dice a una pagina in che cartella sta un file: la prima volta in una cartella la finestra di scelta si
   apre già lì e basta confermare; la cartella poi si ricorda (con il permesso dato), e le volte dopo «Estrai qui» parte
   subito. Ogni file si estrae in streaming (anche archivi di più GB) e si controlla con il suo CRC; un file non riuscito
   non resta a metà. Nessun file lascia il computer.
   Usa il motore ZIP di file360 (zipdivisa.js, zipcifra.js), le icone (ICONS) e lo stile del sito.
   ===================================================================== */
import { ICONS } from '../app/icone.js';
import { ZipCifra } from '../zipcifra.js';
import { ZipDivisa } from '../zipdivisa.js';

const Cartella = (() => {
  const Z = ZipDivisa;
  const $ = s => document.querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  const ic = (n, s = 18, sw = 1.9) =>
    h('span', {
      class: 'ic',
      html: `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`,
    });
  const peso = n =>
    n >= 1e9
      ? (n / 1e9).toFixed(2).replace('.', ',') + ' GB'
      : n >= 1e6
        ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB'
        : n >= 1e3
          ? Math.round(n / 1e3) + ' kB'
          : n + ' byte';
  const plur = (n, a, b) => `${n.toLocaleString('it-IT')} ${n === 1 ? a : b}`;
  const ext = n => (String(n).match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toLowerCase();
  const stem = n => String(n).replace(/\.[^.]+$/, '') || n;
  const pausa = () => new Promise(r => setTimeout(r, 0));
  // quanto lo ZIP fa risparmiare (come la colonna «Rapporto» di Esplora file); niente se il file non si è ridotto
  const risp = (n, pre) => {
    if (!n.size) return '';
    const r = Math.round((1 - n.csize / n.size) * 100);
    return r >= 1 ? pre + r + '%' : '';
  };
  const FS = typeof window.showDirectoryPicker === 'function';

  /* ---------- tipi: etichetta, gruppo per i filtri, colore ---------- */
  const TIPI = [
    ['pdf', 'Documento PDF', 'pdf', ['pdf']],
    ['img', 'Immagine', 'img', ['jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif', 'svg']],
    ['doc', 'Documento Word', 'doc', ['docx', 'doc', 'odt', 'rtf', 'pages']],
    ['xls', 'Foglio di calcolo', 'xls', ['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'numbers']],
    ['ppt', 'Presentazione', 'ppt', ['pptx', 'ppt', 'odp', 'key']],
    ['txt', 'Testo', 'txt', ['txt', 'md', 'log', 'json', 'xml', 'html', 'htm', 'css', 'js', 'ini', 'cfg', 'yml', 'yaml']],
    ['xml', 'Fattura o dati XML', 'txt', ['xbrl']],
    ['firma', 'File firmato', 'firma', ['p7m', 'p7s', 'tsd', 'm7m']],
    ['media', 'Audio', 'media', ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac']],
    ['media', 'Video', 'media', ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi']],
    ['arch', 'Archivio', 'arch', ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz']],
    ['exe', 'Programma', 'altro', ['exe', 'msi', 'bat', 'cmd', 'ps1', 'dmg', 'apk']],
  ];
  const PER_EXT = new Map();
  for (const [c, l, g, es] of TIPI) for (const e of es) PER_EXT.set(e, { c, l, g });
  const GRUPPI = {
    pdf: 'PDF',
    img: 'Immagini',
    doc: 'Word',
    xls: 'Fogli di calcolo',
    ppt: 'Presentazioni',
    txt: 'Testo e dati',
    firma: 'Firmati',
    media: 'Audio e video',
    arch: 'Archivi',
    altro: 'Altri',
  };
  const tipo = n =>
    n.dir
      ? { c: 'dir', l: 'Cartella', g: 'dir' }
      : PER_EXT.get(ext(n.nome)) || { c: 'altro', l: ext(n.nome) ? 'File ' + ext(n.nome).toUpperCase() : 'File', g: 'altro' };
  const MIME = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    jfif: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    avif: 'image/avif',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    json: 'application/json',
    xml: 'application/xml',
    html: 'text/html',
    htm: 'text/html',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    zip: 'application/zip',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };
  const mime = n => MIME[ext(n)] || 'application/octet-stream';

  /* ---------- l'archivio come albero ---------- */
  const dosData = v => {
    const d = v.date,
      t = v.time;
    if (!d) return null;
    const x = new Date(1980 + (d >> 9), ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2);
    return isNaN(x) ? null : x;
  };
  function nodo(nome, path, dir, padre) {
    return { nome, path, dir, padre, figli: dir ? new Map() : null, v: null, size: 0, csize: 0, t: null, nFile: 0, sistema: false };
  }
  function albero(voci) {
    const root = nodo('', '', true, null);
    for (const v of voci) {
      const parti = String(v.nome)
        .replace(/\\/g, '/')
        .split('/')
        .filter(x => x && x !== '.' && x !== '..');
      if (!parti.length) continue;
      let n = root;
      parti.forEach((p, i) => {
        const ultimo = i === parti.length - 1;
        let c = n.figli.get(p);
        if (!c || (!c.dir && !ultimo)) {
          c = nodo(p, (n.path ? n.path + '/' : '') + p, !ultimo || v.dir, n);
          n.figli.set(p, c);
        }
        if (ultimo) {
          if (v.dir) c.t = dosData(v);
          else {
            c.v = v;
            c.size = v.usize;
            c.csize = v.csize;
            c.t = dosData(v);
          }
        }
        n = c;
      });
    }
    const marca = n => {
      n.sistema = !!n.path && Z.diSistema(n.path + (n.dir ? '/' : ''));
      if (n.dir) for (const c of n.figli.values()) marca(c);
    };
    marca(root);
    // i conteggi e i pesi delle cartelle non contano i file di sistema (__MACOSX, .DS_Store…): non sono file dell'utente
    const somma = n => {
      if (!n.dir) {
        n.nFile = n.sistema ? 0 : 1;
        return;
      }
      n.size = 0;
      n.csize = 0;
      n.nFile = 0;
      for (const c of n.figli.values()) {
        somma(c);
        if (c.sistema) continue;
        n.size += c.size;
        n.csize += c.csize;
        n.nFile += c.nFile;
        if (!n.t || (c.t && c.t > n.t)) n.t = c.t || n.t;
      }
    };
    somma(root);
    return root;
  }
  const fileSotto = (n, out = []) => {
    if (!n.dir) out.push(n);
    else for (const c of n.figli.values()) fileSotto(c, out);
    return out;
  };

  /* ---------- stato ---------- */
  const st = {
    archivi: [], // { nome, file, handle, radice, voci, cifrati, pila: [{ nome, radice, voci, file }] }
    a: null, // l'archivio mostrato
    cwd: null,
    dietro: [],
    avanti: [],
    sel: new Set(),
    ancora: -1,
    fuoco: -1,
    ordine: { k: 'nome', dir: 1 },
    cerca: '',
    sistema: false,
    lato: false,
    pw: '',
    pwOk: null,
    lavoro: null,
    proposta: null,
  };
  const corr = () => (st.a?.pila.length ? st.a.pila[st.a.pila.length - 1] : st.a);

  /* ---------- aprire ---------- */
  async function apri(fonte, { handle = null, aggiungi = false } = {}) {
    const file = fonte instanceof Blob ? fonte : await fonte.getFile();
    stato(`Apro «${file.name}»…`);
    let arch;
    try {
      arch = await Z.leggi(file);
    } catch (e) {
      errore(`«${file.name}» non si apre: ${e.message}`);
      return;
    }
    const a = {
      nome: file.name,
      file,
      handle: handle || (fonte instanceof Blob ? null : fonte),
      voci: arch.voci,
      radice: albero(arch.voci),
      cifrati: arch.voci.some(v => Z.serveP(v)),
      pila: [],
    };
    if (!aggiungi) st.archivi = [];
    st.archivi.push(a);
    mostra(a);
  }
  function mostra(a) {
    st.a = a;
    st.cwd = corr().radice;
    st.dietro = [];
    st.avanti = [];
    st.sel.clear();
    st.ancora = -1;
    st.fuoco = -1;
    st.cerca = '';
    st.pw = '';
    st.pwOk = null;
    document.title = a.nome + ' · file360';
    disegna();
  }
  async function annidato(n) {
    const b = await blobDi(n);
    if (!b) return;
    let arch;
    try {
      arch = await Z.leggi(new File([b], n.nome));
    } catch (e) {
      avviso(`«${n.nome}» non si apre: ${e.message}`, 'bad');
      return;
    }
    st.a.pila.push({
      nome: n.nome,
      file: new File([b], n.nome),
      voci: arch.voci,
      radice: albero(arch.voci),
      cifrati: arch.voci.some(v => Z.serveP(v)),
      da: st.cwd,
    });
    st.dietro.push(st.cwd);
    st.avanti = [];
    st.cwd = corr().radice;
    st.sel.clear();
    st.fuoco = -1;
    disegna();
  }

  /* ---------- navigazione ---------- */
  function vai(n, { storia = true } = {}) {
    if (!n || !n.dir) return;
    if (storia && n !== st.cwd) {
      st.dietro.push(st.cwd);
      st.avanti = [];
    }
    st.cwd = n;
    st.sel.clear();
    st.ancora = -1;
    st.fuoco = -1;
    st.cerca = '';
    disegna();
  }
  function su() {
    if (st.cwd.padre) return vai(st.cwd.padre);
    if (st.a.pila.length) {
      const p = st.a.pila.pop();
      st.cwd = p.da;
      st.sel.clear();
      st.fuoco = -1;
      disegna();
    }
  }
  const radiceDi = n => {
    while (n.padre) n = n.padre;
    return n;
  };
  function indietro() {
    const n = st.dietro.pop();
    if (!n) return;
    st.avanti.push(st.cwd);
    fuoriPila(n);
    st.cwd = n;
    st.sel.clear();
    disegna();
  }
  function avanti() {
    const n = st.avanti.pop();
    if (!n) return;
    st.dietro.push(st.cwd);
    st.cwd = n;
    st.sel.clear();
    disegna();
  }
  // tornando indietro da un archivio annidato, se il nodo è dell'archivio di fuori si chiude quello di dentro
  function fuoriPila(n) {
    const r = radiceDi(n);
    while (st.a.pila.length && corr().radice !== r) st.a.pila.pop();
  }

  /* ---------- elenco mostrato ---------- */
  function elenco() {
    let L;
    if (st.cerca) {
      const q = st.cerca.toLocaleLowerCase('it');
      L = [];
      const giro = n => {
        for (const c of n.figli.values()) {
          if (!st.sistema && c.sistema) continue;
          if (c.nome.toLocaleLowerCase('it').includes(q)) L.push(c);
          if (c.dir) giro(c);
        }
      };
      giro(st.cwd);
    } else L = [...st.cwd.figli.values()].filter(c => st.sistema || !c.sistema);
    const { k, dir } = st.ordine,
      coll = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
    const val = n =>
      k === 'size' ? n.size : k === 'csize' ? (n.size ? 1 - n.csize / n.size : 0) : k === 't' ? +(n.t || 0) : k === 'tipo' ? tipo(n).l : n.nome;
    L.sort((a, b) => b.dir - a.dir || (typeof val(a) === 'string' ? coll.compare(val(a), val(b)) : val(a) - val(b)) * dir || coll.compare(a.nome, b.nome));
    return L;
  }

  /* ---------- disegno ---------- */
  const RH = 36;
  let LISTA = [],
    lista = null,
    corpo = null,
    spaz = null;
  function disegna() {
    const app = $('#cz');
    if (!st.a) return vuoto();
    const c = corr(),
      tot = st.a.radice;
    LISTA = elenco();
    const nomeCart = stem(st.a.nome);
    // barra del titolo: archivio, numeri, azioni principali
    const testa = h(
      'header',
      { class: 'cz-testa' },
      h(
        'div',
        { class: 'cz-id' },
        h('span', { class: 'cz-zip' }, ic('zip', 22)),
        h(
          'div',
          { class: 'cz-tt' },
          h('h1', { title: st.a.nome }, st.a.nome),
          h(
            'span',
            { class: 'cz-meta' },
            `${plur(tot.nFile, 'file', 'file')} · ${peso(tot.size)}` + risp(tot, ' · ridotto del '),
            st.a.cifrati ? h('span', { class: 'cz-lock', title: 'Ci sono file protetti da password' }, ic('key', 13), 'con password') : null,
          ),
        ),
      ),
      h(
        'div',
        { class: 'cz-az' },
        FS
          ? h(
              'button',
              { type: 'button', class: 'btn primary cz-qui', title: 'Estrae nella cartella dove si trova lo ZIP', onclick: () => estraiRapido('qui') },
              ic('extract', 17),
              'Estrai qui',
            )
          : null,
        FS
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn cz-incart',
                title: `Crea la cartella «${nomeCart}» accanto allo ZIP ed estrae lì`,
                onclick: () => estraiRapido('cartella'),
              },
              ic('folder', 17),
              h('span', { class: 'cz-lbl' }, 'Estrai in «', h('b', {}, nomeCart), '»'),
            )
          : null,
        h('button', { type: 'button', class: 'btn cz-pers', onclick: () => pannelloEstrai() }, ic('settings', 17), FS ? 'Estrai…' : 'Salva i file…'),
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn cz-altro',
            title: 'Altro',
            'aria-label': 'Altro',
            'aria-haspopup': 'menu',
            onclick: e => menuAltro(e.currentTarget),
          },
          ic('more', 20),
        ),
      ),
    );
    const schede =
      st.archivi.length > 1
        ? h(
            'nav',
            { class: 'cz-schede', 'aria-label': 'Archivi aperti' },
            st.archivi.map(a =>
              h('button', { type: 'button', class: 'cz-scheda' + (a === st.a ? ' on' : ''), onclick: () => mostra(a) }, ic('zip', 14), a.nome),
            ),
          )
        : null;
    // percorso e ricerca
    const briciole = [];
    const tappe = [];
    for (let n = st.cwd; n; n = n.padre) tappe.unshift(n);
    const pilaN = [st.a, ...st.a.pila];
    pilaN.forEach((p, i) => {
      const ultima = i === pilaN.length - 1;
      if (i) briciole.push(h('span', { class: 'cz-sep' }, ic('right', 14)));
      const rad = p.radice;
      briciole.push(
        h(
          'button',
          {
            type: 'button',
            class: 'cz-bc' + (ultima && st.cwd === rad ? ' on' : ''),
            onclick: () => {
              while (st.a.pila.length > i) st.a.pila.pop();
              vai(rad);
            },
          },
          ic('zip', 14),
          p.nome,
        ),
      );
      if (ultima)
        for (const n of tappe.slice(1)) {
          briciole.push(h('span', { class: 'cz-sep' }, ic('right', 14)));
          briciole.push(h('button', { type: 'button', class: 'cz-bc' + (n === st.cwd ? ' on' : ''), onclick: () => vai(n) }, n.nome));
        }
    });
    const cerca = h('input', {
      class: 'input cz-cerca',
      type: 'search',
      placeholder: `Cerca in ${st.cwd === c.radice ? c.nome : st.cwd.nome}`,
      value: st.cerca,
      'aria-label': 'Cerca nell’archivio',
      oninput: e => {
        st.cerca = e.target.value.trim();
        st.sel.clear();
        st.fuoco = -1;
        LISTA = elenco();
        disegnaLista();
        piede();
      },
    });
    const nav = h(
      'div',
      { class: 'cz-nav' },
      h(
        'button',
        { type: 'button', class: 'icon-btn', title: 'Indietro (Alt+←)', 'aria-label': 'Indietro', disabled: !st.dietro.length, onclick: indietro },
        ic('back', 18),
      ),
      h(
        'button',
        { type: 'button', class: 'icon-btn cz-fw', title: 'Avanti (Alt+→)', 'aria-label': 'Avanti', disabled: !st.avanti.length, onclick: avanti },
        ic('arrow', 18),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn cz-up',
          title: 'Cartella superiore (Backspace)',
          'aria-label': 'Cartella superiore',
          disabled: !st.cwd.padre && !st.a.pila.length,
          onclick: su,
        },
        ic('back', 18),
      ),
      h('div', { class: 'cz-briciole' }, briciole),
      h('label', { class: 'cz-cw' }, ic('search', 16), cerca),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn' + (st.lato ? ' on' : ''),
          title: 'Anteprima (barra spaziatrice)',
          'aria-label': 'Anteprima',
          'aria-pressed': String(st.lato),
          onclick: () => {
            st.lato = !st.lato;
            disegna();
          },
        },
        ic('eye', 18),
      ),
    );
    // password
    const pw =
      c.cifrati && st.pwOk !== true
        ? h(
            'div',
            { class: 'cz-pw' },
            ic('key', 16),
            h('span', {}, 'Alcuni file sono protetti da password.'),
            h('input', {
              class: 'input',
              type: 'password',
              placeholder: 'Password',
              value: st.pw,
              autocomplete: 'off',
              'aria-label': 'Password dell’archivio',
              onkeydown: e => {
                if (e.key === 'Enter') provaPw(e.target.value);
              },
            }),
            h('button', { type: 'button', class: 'btn sm', onclick: e => provaPw(e.currentTarget.previousElementSibling.value) }, 'Sblocca'),
            st.pwOk === false ? h('span', { class: 'cz-pw-no' }, 'Password non giusta') : null,
          )
        : null;
    // intestazione delle colonne
    const col = (k, l, cls = '') =>
      h(
        'button',
        {
          type: 'button',
          class: 'cz-col ' + cls + (st.ordine.k === k ? ' on' : ''),
          'aria-sort': st.ordine.k === k ? (st.ordine.dir > 0 ? 'ascending' : 'descending') : 'none',
          onclick: () => {
            st.ordine = { k, dir: st.ordine.k === k ? -st.ordine.dir : 1 };
            LISTA = elenco();
            disegnaLista();
            intest();
          },
        },
        l,
        st.ordine.k === k ? ic('chevron', 13) : null,
      );
    const testaL = h('div', { class: 'cz-riga cz-th', role: 'row' });
    const intest = () =>
      testaL.replaceChildren(
        col('nome', 'Nome', 'c-nome'),
        col('t', 'Ultima modifica', 'c-t'),
        col('tipo', 'Tipo', 'c-tipo'),
        col('size', 'Dimensione', 'c-size'),
        col('csize', 'Risparmio', 'c-csize'),
      );
    intest();
    spaz = h('div', { class: 'cz-spaz' });
    lista = h(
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
          if (e.target === lista || e.target === spaz) {
            e.preventDefault();
            st.sel.clear();
            disegnaRighe();
            menuContesto(e, null);
          }
        },
      },
      spaz,
    );
    corpo = h(
      'div',
      { class: 'cz-corpo' + (st.lato ? ' lato' : '') },
      h('div', { class: 'cz-tab' }, testaL, lista),
      st.lato ? h('aside', { class: 'cz-lato', 'aria-label': 'Anteprima' }) : null,
    );
    app.replaceChildren(
      ...[testa, barraProposta(), barraIdee(), schede, nav, pw, corpo].filter(Boolean),
      h('footer', { class: 'cz-piede', 'aria-live': 'polite' }),
      $('#cz-prog') || h('div', { id: 'cz-prog', hidden: true }),
    );
    disegnaLista();
    piede();
    lato();
  }
  function disegnaLista() {
    if (!lista) return;
    spaz.style.height = LISTA.length * RH + 'px';
    if (!LISTA.length) spaz.replaceChildren(h('div', { class: 'cz-vuota' }, st.cerca ? `Nessun file con «${st.cerca}»` : 'Questa cartella è vuota'));
    disegnaRighe(true);
  }
  let righeDa = -1,
    righeA = -1;
  function disegnaRighe(forza) {
    if (!lista || !LISTA.length) return;
    const da = Math.max(0, Math.floor(lista.scrollTop / RH) - 8),
      a = Math.min(LISTA.length, Math.ceil((lista.scrollTop + lista.clientHeight) / RH) + 8);
    if (!forza && da === righeDa && a === righeA) return;
    righeDa = da;
    righeA = a;
    const out = [];
    for (let i = da; i < a; i++) out.push(riga(LISTA[i], i));
    spaz.replaceChildren(...out);
  }
  function riga(n, i) {
    const t = tipo(n),
      on = st.sel.has(n);
    const nomeCel = h(
      'span',
      { class: 'cz-c c-nome' },
      h(
        'span',
        { class: 'cz-ti t-' + t.c, 'aria-hidden': 'true' },
        n.dir ? ic('folder', 17) : ext(n.nome) === 'zip' ? ic('zip', 17) : h('b', {}, (ext(n.nome) || '·').slice(0, 4).toUpperCase()),
      ),
      h(
        'span',
        { class: 'cz-nm' },
        h('span', { class: 'cz-n', title: n.nome }, n.nome),
        st.cerca && n.padre && n.padre !== st.cwd ? h('span', { class: 'cz-dove' }, n.padre.path.slice(st.cwd.path ? st.cwd.path.length + 1 : 0)) : null,
      ),
      n.v && Z.serveP(n.v) ? h('span', { class: 'cz-l', title: 'Protetto da password' }, ic('key', 13)) : null,
    );
    const r = h(
      'div',
      {
        class: 'cz-riga' + (on ? ' sel' : '') + (i === st.fuoco ? ' fuoco' : ''),
        role: 'row',
        'aria-selected': String(on),
        style: { top: i * RH + 'px' },
        dataset: { i },
        onmousedown: e => {
          if (e.button === 2 && st.sel.has(n)) return;
          scegli(i, e);
        },
        ondblclick: () => attiva(n),
        oncontextmenu: e => {
          e.preventDefault();
          if (!st.sel.has(n)) scegli(i, {});
          menuContesto(e, n);
        },
      },
      nomeCel,
      h(
        'span',
        { class: 'cz-c c-t' },
        n.t ? n.t.toLocaleDateString('it-IT') + ' ' + n.t.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '',
      ),
      h('span', { class: 'cz-c c-tipo' }, t.l),
      h('span', { class: 'cz-c c-size' }, n.dir ? (n.nFile ? plur(n.nFile, 'file', 'file') : 'vuota') : peso(n.size)),
      h('span', { class: 'cz-c c-csize' }, n.dir ? '' : risp(n, '') || '—'),
    );
    if (!n.dir && n.size <= 50e6 && !(n.v && Z.serveP(n.v) && !st.pw)) {
      r.draggable = true;
      r.addEventListener('dragstart', e => trascina(e, n));
    }
    return r;
  }
  function piede() {
    const p = $('.cz-piede');
    if (!p) return;
    const sel = [...st.sel],
      fs = sel.flatMap(n => fileSotto(n)),
      dim = fs.reduce((a, n) => a + n.size, 0);
    p.replaceChildren(
      ...[
        h('span', {}, plur(LISTA.length, 'elemento', 'elementi')),
        sel.length
          ? h('span', { class: 'cz-psel' }, `${plur(sel.length, 'selezionato', 'selezionati')} · ${plur(fs.length, 'file', 'file')} · ${peso(dim)}`)
          : null,
        h('span', { class: 'cz-grow' }),
        h('span', { class: 'cz-priv' }, ic('check', 13), 'Tutto avviene su questo computer'),
      ].filter(Boolean),
    );
  }

  /* ---------- selezione e tastiera ---------- */
  function scegli(i, e) {
    const n = LISTA[i];
    if (!n) return;
    if (e.shiftKey && st.ancora >= 0) {
      if (!e.ctrlKey && !e.metaKey) st.sel.clear();
      const [a, b] = [Math.min(st.ancora, i), Math.max(st.ancora, i)];
      for (let k = a; k <= b; k++) st.sel.add(LISTA[k]);
    } else if (e.ctrlKey || e.metaKey) {
      st.sel.has(n) ? st.sel.delete(n) : st.sel.add(n);
      st.ancora = i;
    } else {
      st.sel.clear();
      st.sel.add(n);
      st.ancora = i;
    }
    st.fuoco = i;
    ritocca();
    piede();
    lato();
  }
  // la selezione cambia sulle righe che ci sono (non si ridisegnano: il doppio clic resta sulla stessa riga)
  function ritocca() {
    if (!spaz) return;
    for (const r of spaz.children) {
      const i = +r.dataset.i,
        n = LISTA[i];
      if (!n) continue;
      const on = st.sel.has(n);
      r.classList.toggle('sel', on);
      r.classList.toggle('fuoco', i === st.fuoco);
      r.setAttribute('aria-selected', String(on));
    }
  }
  function vedi(i) {
    if (i * RH < lista.scrollTop) lista.scrollTop = i * RH;
    else if ((i + 1) * RH > lista.scrollTop + lista.clientHeight) lista.scrollTop = (i + 1) * RH - lista.clientHeight;
  }
  function tasti(e) {
    const n = LISTA.length;
    if (!n && !['Backspace'].includes(e.key)) return;
    const muovi = i => {
      i = Math.max(0, Math.min(n - 1, i));
      scegli(i, e.shiftKey ? { shiftKey: true } : {});
      vedi(i);
    };
    const passo = Math.max(1, Math.floor(lista.clientHeight / RH) - 1);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      muovi(st.fuoco + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      muovi(st.fuoco < 0 ? 0 : st.fuoco - 1);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      muovi(st.fuoco + passo);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      muovi(st.fuoco - passo);
    } else if (e.key === 'Home') {
      e.preventDefault();
      muovi(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      muovi(n - 1);
    } else if (e.key === 'Enter' && st.fuoco >= 0) {
      e.preventDefault();
      attiva(LISTA[st.fuoco]);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      su();
    } else if (e.key === ' ') {
      e.preventDefault();
      st.lato = !st.lato;
      disegna();
      lista.focus();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      LISTA.forEach(x => st.sel.add(x));
      ritocca();
      piede();
      lato();
    } else if (e.key === 'Escape') {
      if (st.sel.size) {
        st.sel.clear();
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
      const i = LISTA.findIndex(x => x.nome.toLowerCase().startsWith(tasti.q));
      if (i >= 0) muovi(i);
    }
  }
  document.addEventListener('keydown', e => {
    if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      indietro();
    } else if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      avanti();
    } else if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault();
      su();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && st.a) {
      e.preventDefault();
      $('.cz-cerca')?.focus();
    } else if (e.key === 'Escape') {
      chiudiMenu();
    }
  });

  /* ---------- aprire un elemento ---------- */
  function attiva(n) {
    if (n.dir) return vai(n);
    if (ext(n.nome) === 'zip') return annidato(n);
    apriInFile360([n]);
  }
  async function provaPw(p) {
    const v = corr().voci.find(x => Z.serveP(x));
    if (!v) return;
    const ok = await Z.provaPassword(v, p);
    st.pw = ok ? p : '';
    st.pwOk = ok;
    disegna();
    if (ok) avviso('Archivio sbloccato', 'ok');
  }
  // i byte in chiaro di un file (in memoria: per l'anteprima, per aprirlo in file360, per trascinarlo fuori)
  async function blobDi(n, { zitto = false } = {}) {
    if (Z.serveP(n.v) && !st.pw) {
      if (!zitto) avviso('Questo file è protetto: scrivi la password in alto', 'bad');
      return null;
    }
    try {
      return await new Response(await Z.apri(n.v, { password: st.pw })).blob();
    } catch (e) {
      if (!zitto) avviso(`«${n.nome}»: ${e.codice === 'password' ? 'password non giusta' : e.message}`, 'bad');
      return null;
    }
  }
  // un file passa a file360 (finestra nuova): si lascia nell'archivio del browser, la finestra lo prende e lo cancella
  async function apriInFile360(nodi, strumento) {
    const files = [];
    if (nodi.length > 5) avviso(`Preparo ${plur(nodi.length, 'file', 'file')} per file360…`, 'ok');
    for (const n of nodi) {
      const b = await blobDi(n);
      if (!b) return;
      files.push(new File([b], n.nome, { type: mime(n.nome), lastModified: +(n.t || Date.now()) }));
    }
    await consegna(files, strumento);
  }
  async function consegna(files, strumento) {
    try {
      const id = await Consegne.metti({ files, strumento: strumento || null, t: Date.now() });
      const u = '/?' + (strumento && strumento !== 'galleria' ? '' : 'apri&') + 'consegna=' + id;
      if (!window.open(u, '_blank')) location.href = u;
    } catch (e) {
      avviso('Non riesco a passare il file a file360: ' + e.message, 'bad');
    }
  }
  // trascinare un file fuori dalla finestra (Chrome ed Edge: sul desktop o in una cartella): si prepara al primo movimento
  const pronti = new Map();
  function trascina(e, n) {
    const u = pronti.get(n);
    if (u) {
      e.dataTransfer.setData('DownloadURL', `${mime(n.nome)}:${n.nome}:${u}`);
      e.dataTransfer.effectAllowed = 'copy';
      return;
    }
    e.dataTransfer.setData('text/plain', n.nome);
    blobDi(n, { zitto: true }).then(b => {
      if (b) pronti.set(n, URL.createObjectURL(b));
    });
  }

  /* ---------- anteprima ---------- */
  let latoGen = 0;
  async function lato() {
    const el = $('.cz-lato');
    if (!el) return;
    const g = ++latoGen,
      sel = [...st.sel];
    if (sel.length !== 1) {
      const fs = sel.flatMap(n => fileSotto(n)),
        a = corr();
      el.replaceChildren(
        h(
          'div',
          { class: 'cz-lv' },
          h('span', { class: 'cz-lv-ic' }, ic('zip', 40, 1.5)),
          h('b', {}, sel.length ? plur(sel.length, 'elemento scelto', 'elementi scelti') : a.nome),
          h(
            'span',
            { class: 'cz-lv-m' },
            sel.length
              ? `${plur(fs.length, 'file', 'file')} · ${peso(fs.reduce((x, n) => x + n.size, 0))}`
              : `${plur(a.radice.nFile, 'file', 'file')} · ${peso(a.radice.size)}`,
          ),
          h('span', { class: 'cz-lv-m' }, 'Scegli un file per vederlo qui.'),
        ),
      );
      return;
    }
    const n = sel[0],
      t = tipo(n);
    const info = h(
      'dl',
      { class: 'cz-info' },
      ...[
        ['Tipo', t.l],
        ['Dimensione', n.dir ? `${plur(n.nFile, 'file', 'file')} · ${peso(n.size)}` : peso(n.size)],
        !n.dir ? ['Nello ZIP', peso(n.csize) + (risp(n, ', ridotto del ') ? risp(n, ', ridotto del ') : ', non compresso')] : null,
        n.t ? ['Ultima modifica', n.t.toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' })] : null,
        ['Percorso', n.path],
        n.v && Z.serveP(n.v) ? ['Protezione', 'con password'] : null,
      ]
        .filter(Boolean)
        .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
    );
    const vista = h(
      'div',
      { class: 'cz-lv' },
      h('span', { class: 'cz-lv-ic t-' + t.c }, n.dir ? ic('folder', 40, 1.5) : ic(t.c === 'img' ? 'image' : t.c === 'pdf' ? 'pdf' : 'file', 40, 1.5)),
      h('b', { class: 'cz-lv-n' }, n.nome),
    );
    const az = h(
      'div',
      { class: 'cz-lv-az' },
      n.dir
        ? h('button', { type: 'button', class: 'btn sm', onclick: () => vai(n) }, 'Apri la cartella')
        : h('button', { type: 'button', class: 'btn sm primary', onclick: () => attiva(n) }, ext(n.nome) === 'zip' ? 'Apri l’archivio' : 'Apri in file360'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => pannelloEstrai({ soloSel: true }) }, FS ? 'Estrai…' : 'Salva…'),
    );
    el.replaceChildren(vista, az, info);
    if (n.dir || n.size > 30e6) return;
    const g2 =
      t.c === 'img' && !/^(tif|tiff|heic|heif)$/.test(ext(n.nome))
        ? 'img'
        : t.c === 'txt' || /^(csv|xml)$/.test(ext(n.nome))
          ? 'txt'
          : t.g === 'media'
            ? t.l === 'Video'
              ? 'video'
              : 'audio'
            : null;
    if (!g2) return;
    const b = await blobDi(n, { zitto: true });
    if (!b || g !== latoGen) return;
    if (g2 === 'txt') {
      const s = await b.slice(0, 64e3).text();
      vista.replaceChildren(h('pre', { class: 'cz-pre' }, s + (b.size > 64e3 ? '\n…' : '')));
      return;
    }
    const u = URL.createObjectURL(b);
    vista.replaceChildren(g2 === 'img' ? h('img', { class: 'cz-img', src: u, alt: n.nome }) : h(g2, { class: 'cz-media', src: u, controls: true }));
    const vecchio = lato.u;
    lato.u = u;
    if (vecchio) setTimeout(() => URL.revokeObjectURL(vecchio), 2000);
  }

  /* ---------- menù ---------- */
  let menuAperto = null;
  function chiudiMenu() {
    menuAperto?.remove();
    menuAperto = null;
  }
  function menu(x, y, voci) {
    chiudiMenu();
    const m = h(
      'div',
      { class: 'cz-menu', role: 'menu' },
      voci.filter(Boolean).map(v =>
        v === '-'
          ? h('hr', {})
          : h(
              'button',
              {
                type: 'button',
                role: 'menuitem',
                class: 'cz-mi',
                disabled: v[3] === false,
                onclick: () => {
                  chiudiMenu();
                  v[2]();
                },
              },
              ic(v[0], 16),
              h('span', {}, v[1]),
            ),
      ),
    );
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    menuAperto = m;
    m.querySelector('button:not([disabled])')?.focus();
    m.addEventListener('keydown', e => {
      const bs = [...m.querySelectorAll('button:not([disabled])')],
        i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        bs[(i + 1) % bs.length]?.focus();
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        bs[(i - 1 + bs.length) % bs.length]?.focus();
      }
    });
    setTimeout(
      () =>
        document.addEventListener('mousedown', function f(e) {
          if (!m.contains(e.target)) {
            chiudiMenu();
            document.removeEventListener('mousedown', f);
          }
        }),
      0,
    );
  }
  function menuContesto(e, n) {
    const sel = [...st.sel],
      uno = sel.length === 1 ? sel[0] : null;
    menu(e.clientX, e.clientY, [
      uno ? ['eye', uno.dir ? 'Apri' : ext(uno.nome) === 'zip' ? 'Apri l’archivio' : 'Apri in file360', () => attiva(uno)] : null,
      sel.length > 1 && sel.every(x => !x.dir) ? ['eye', `Apri i ${sel.length} file in file360`, () => apriInFile360(sel)] : null,
      sel.length ? '-' : null,
      FS && sel.length ? ['extract', 'Estrai qui', () => estraiRapido('qui', sel)] : null,
      FS && sel.length ? ['folder', `Estrai in «${stem(st.a.nome)}»`, () => estraiRapido('cartella', sel)] : null,
      sel.length ? ['settings', FS ? 'Estrai…' : 'Salva…', () => pannelloEstrai({ soloSel: true })] : null,
      uno && !uno.dir ? ['download', 'Salva con nome…', () => salvaUno(uno)] : null,
      '-',
      uno ? ['copy', 'Copia il nome', () => navigator.clipboard?.writeText(uno.nome).then(() => avviso('Nome copiato', 'ok'))] : null,
      [
        'check',
        'Seleziona tutto',
        () => {
          LISTA.forEach(x => st.sel.add(x));
          ritocca();
          piede();
          lato();
        },
      ],
    ]);
  }
  function menuAltro(btn) {
    const r = btn.getBoundingClientRect();
    menu(r.right - 260, r.bottom + 6, [
      ['zip', 'Apri nello strumento ZIP di file360', () => consegnaArchivio('dividizip')],
      ['upload', 'Apri un altro archivio…', () => scegliArchivio()],
      '-',
      [
        st.sistema ? 'eye' : 'eye',
        st.sistema ? 'Nascondi i file di sistema' : 'Mostra i file di sistema (__MACOSX, Thumbs.db…)',
        () => {
          st.sistema = !st.sistema;
          disegna();
        },
      ],
      /Windows NT/.test(navigator.userAgent)
        ? [
            'download',
            'Aggiungi file360 al tasto destro di Windows…',
            () => {
              scriptTastoDestro()
                .then(b => scarica(b, 'file360-tasto-destro.cmd'))
                .catch(() => scaricaUrl('/windows/file360-tasto-destro.cmd', 'file360-tasto-destro.cmd'));
              avviso('Apri «file360-tasto-destro.cmd» dalla cartella Download: poi clic destro su uno ZIP › file360', 'ok');
            },
          ]
        : null,
      FS
        ? [
            'folder',
            'Dimentica le cartelle ricordate',
            async () => {
              await Ricordo.svuota();
              avviso('Le cartelle non sono più ricordate: la prossima volta te le chiedo di nuovo', 'ok');
            },
          ]
        : null,
    ]);
  }
  async function consegnaArchivio(strumento) {
    const a = corr();
    const f = a.file instanceof File ? a.file : new File([a.file], a.nome, { type: 'application/zip' });
    await consegna([f], strumento);
  }
  async function scegliArchivio() {
    if (window.showOpenFilePicker) {
      try {
        const hs = await showOpenFilePicker({
          id: 'f360-cartella-apri',
          multiple: true,
          types: [{ description: 'Archivi ZIP', accept: { 'application/zip': ['.zip'] } }],
        });
        hs.forEach((x, i) => apri(x, { aggiungi: i > 0 || !!st.a }));
      } catch (e) {
        if (e.name !== 'AbortError') avviso(e.message, 'bad');
      }
      return;
    }
    const inp = h('input', {
      type: 'file',
      accept: '.zip,application/zip',
      multiple: true,
      onchange: () => [...inp.files].forEach((f, i) => apri(f, { aggiungi: i > 0 || !!st.a })),
    });
    inp.click();
  }
  async function salvaUno(n) {
    const b = await blobDi(n);
    if (!b) return;
    if (window.showSaveFilePicker) {
      try {
        const fh = await showSaveFilePicker({ suggestedName: n.nome, startIn: st.a.handle || 'downloads' });
        const w = await fh.createWritable();
        await w.write(b);
        await w.close();
        avviso(`«${n.nome}» salvato`, 'ok');
      } catch (e) {
        if (e.name !== 'AbortError') avviso(e.message, 'bad');
      }
      return;
    }
    scarica(b, n.nome);
  }
  // come nella pagina principale: lo script riconosce file360 anche dall'indirizzo di questo sito
  function scriptTastoDestro() {
    return fetch('/windows/file360-tasto-destro.cmd')
      .then(r => {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      })
      .then(t => {
        const o = location.origin + '/',
          riga = "$SITI = @('https://file360.vercel.app/')";
        if (/^https:\/\/[\x21-\x7e]+\/$/.test(o) && !t.includes("'" + o + "'") && t.includes(riga))
          t = t.replace(riga, riga.slice(0, -1) + ", '" + o.replace(/'/g, '') + "')");
        return new Blob([t], { type: 'application/octet-stream' });
      });
  }
  function scaricaUrl(u, nome) {
    const a = h('a', { href: u, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
  }
  function scarica(b, nome) {
    const u = URL.createObjectURL(b);
    const a = h('a', { href: u, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  /* ---------- cartelle ricordate (handle con permesso: «Estrai qui» senza chiedere di nuovo) ---------- */
  const Ricordo = (() => {
    let p = null;
    const db = () =>
      (p ||= new Promise((ok, ko) => {
        const r = indexedDB.open('file360-cartella', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      }));
    const op = async (m, f) => {
      const d = await db();
      return new Promise((ok, ko) => {
        const t = d.transaction('kv', m),
          q = f(t.objectStore('kv'));
        t.oncomplete = () => ok(q?.result);
        t.onerror = () => ko(t.error);
      });
    };
    // in memoria per la sessione; nel browser per le volte dopo (le prove automatiche usano solo la memoria: le loro
    // cartelle finte non si possono salvare)
    let mem = null;
    const persiste = !window.__f360SoloMemoria;
    const lista = async () => (mem ||= (persiste && (await op('readonly', s => s.get('cartelle')).catch(() => null))) || []);
    return {
      lista,
      async metti(dir) {
        const L = await lista();
        const out = [dir];
        for (const d of L) {
          try {
            if (!(await d.isSameEntry(dir))) out.push(d);
          } catch {}
        }
        mem = out.slice(0, 24);
        if (persiste) await op('readwrite', s => s.put(mem, 'cartelle'));
      },
      async svuota() {
        mem = [];
        if (persiste) await op('readwrite', s => s.delete('cartelle'));
      },
    };
  })();
  async function permesso(dir, chiedi = true) {
    try {
      if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
      return chiedi && (await dir.requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      return false;
    }
  }
  // la cartella dello ZIP: tra quelle ricordate (che la contengono), altrimenti scelta (la finestra si apre già lì)
  async function cartellaRicordata(chiedi = true) {
    const hz = st.a.handle;
    if (hz && hz.kind === 'file')
      for (const d of await Ricordo.lista()) {
        try {
          const p = await d.resolve(hz);
          if (!p) continue;
          let dir = d;
          for (const s of p.slice(0, -1)) dir = await dir.getDirectoryHandle(s);
          if (await permesso(d, chiedi)) return dir;
        } catch {}
      }
    return null;
  }
  async function cartellaDelloZip() {
    const hz = st.a.handle,
      ric = await cartellaRicordata();
    if (ric) return ric;
    const dir = await window.showDirectoryPicker({ id: 'f360-cartella', mode: 'readwrite', startIn: hz || 'downloads' });
    Ricordo.metti(dir).catch(() => {});
    return dir;
  }
  async function cartellaScelta() {
    const dir = await window.showDirectoryPicker({ id: 'f360-cartella-scelta', mode: 'readwrite', startIn: st.a.handle || 'downloads' });
    Ricordo.metti(dir).catch(() => {});
    return dir;
  }

  /* ---------- estrarre ---------- */
  async function esiste(dir, nome) {
    try {
      await dir.getFileHandle(nome);
      return 'file';
    } catch (e) {
      if (e.name === 'TypeMismatchError') return 'cartella';
      return false;
    }
  }
  async function esisteDir(dir, nome) {
    try {
      await dir.getDirectoryHandle(nome);
      return true;
    } catch (e) {
      return e.name === 'TypeMismatchError' ? 'file' : false;
    }
  }
  const conNumero = (nome, k) => nome.replace(/(\.[^./]+)?$/, m => ` (${k})${m}`);
  async function cartellaNuova(dir, nome) {
    nome = Z.percorsoSicuro(nome).replace(/\//g, '-') || 'Archivio';
    for (let k = 1; k < 1000; k++) {
      const n = k === 1 ? nome : `${nome} (${k})`;
      if (!(await esisteDir(dir, n)) && !(await esiste(dir, n))) return dir.getDirectoryHandle(n, { create: true });
    }
    return dir.getDirectoryHandle(`${nome} (${Date.now()})`, { create: true });
  }
  // «Estrai qui» e «Estrai in “Nome”»: tutto (o i selezionati), cartelle mantenute, file esistenti tenuti (copia numerata)
  async function estraiRapido(dove, sel = st.sel.size ? [...st.sel] : null) {
    if (st.lavoro) return;
    const base = st.cwd;
    const nodi = sel || [corr().radice];
    await estrai({ nodi, base: sel ? base : corr().radice, dove, struttura: 'mantieni', conflitto: 'rinomina', sistema: st.sistema });
  }
  async function estrai(o) {
    let files = o.nodi.flatMap(n => fileSotto(n)).filter(n => o.sistema || !n.sistema);
    if (o.filtro) files = files.filter(o.filtro);
    if (!files.length) {
      avviso('Nessun file da estrarre con queste scelte', 'bad');
      return;
    }
    if (files.some(n => Z.serveP(n.v)) && !st.pw) {
      avviso('Ci sono file protetti: scrivi la password in alto, poi estrai', 'bad');
      $('.cz-pw input')?.focus();
      return;
    }
    // le cartelle vuote dell'archivio (solo estraendo tutto, mantenendo le cartelle)
    const vuote =
      o.struttura === 'mantieni' && !o.filtro
        ? o.nodi
            .flatMap(function giu(n) {
              return n.dir ? (n.figli.size ? [...n.figli.values()].flatMap(giu) : [n]) : [];
            })
            .filter(n => o.sistema || !n.sistema)
        : [];
    let radice;
    try {
      if (!FS) return scaricaTutti(files);
      radice = o.dove === 'scegli' ? await cartellaScelta() : await cartellaDelloZip();
      if (o.dove === 'cartella') radice = await cartellaNuova(radice, stem(st.a.pila.length ? corr().nome : st.a.nome));
    } catch (e) {
      if (e.name !== 'AbortError') avviso('Non riesco ad aprire la cartella: ' + (e.message || 'il browser non lo permette'), 'bad');
      return;
    }
    const rel = n => {
      const p = o.base.path,
        x = n.path;
      return p && x.startsWith(p + '/') ? x.slice(p.length + 1) : x;
    };
    const tot = files.reduce((a, n) => a + n.size, 0) || 1;
    const L = (st.lavoro = { annullato: false, fatto: 0, n: 0, errori: [], saltati: 0, t0: performance.now() });
    progresso(L, files.length, tot, '');
    const cache = new Map([['', radice]]),
      usati = new Set();
    const sotto = async p => {
      if (cache.has(p)) return cache.get(p);
      const i = p.lastIndexOf('/'),
        pa = await sotto(i < 0 ? '' : p.slice(0, i));
      const nome = p.slice(i + 1);
      let d;
      try {
        d = await pa.getDirectoryHandle(nome, { create: true });
      } catch (e) {
        if (e.name !== 'TypeMismatchError') throw e;
        d = await pa.getDirectoryHandle(conNumero(nome, 2), { create: true });
      }
      cache.set(p, d);
      return d;
    };
    try {
      for (const n of vuote) {
        const p = Z.percorsoSicuro(rel(n));
        if (p) await sotto(p);
      }
      for (const n of files) {
        if (L.annullato) break;
        let p = Z.percorsoSicuro(o.struttura === 'piatta' ? n.nome : rel(n)) || 'file';
        // due nomi che diventano uguali (maiuscole, caratteri non validi su Windows): «nome (2).ext»
        for (let k = 2; usati.has(p.toLowerCase()); k++) p = conNumero(Z.percorsoSicuro(o.struttura === 'piatta' ? n.nome : rel(n)) || 'file', k);
        usati.add(p.toLowerCase());
        const i = p.lastIndexOf('/');
        let d,
          nome = p.slice(i + 1);
        try {
          d = await sotto(i < 0 ? '' : p.slice(0, i));
        } catch (e) {
          L.errori.push([n, e]);
          L.fatto += n.size;
          continue;
        }
        const c = await esiste(d, nome);
        if (c && o.conflitto === 'salta') {
          L.saltati++;
          L.fatto += n.size;
          continue;
        }
        if (c === 'cartella' || (c && o.conflitto === 'rinomina')) {
          let k = 2;
          while (await esiste(d, conNumero(nome, k))) k++;
          nome = conNumero(nome, k);
        }
        const nuovo = !(await esiste(d, nome));
        let fh = null;
        try {
          const s = await Z.apri(n.v, { password: st.pw });
          fh = await d.getFileHandle(nome, { create: true });
          const w = await fh.createWritable();
          let parz = 0,
            ult = 0;
          await s
            .pipeThrough(
              new TransformStream({
                transform(ch, ctl) {
                  if (L.annullato) {
                    ctl.error(Object.assign(new Error('annullato'), { codice: 'annullato' }));
                    return;
                  }
                  parz += ch.length;
                  const t = performance.now();
                  if (t - ult > 120) {
                    ult = t;
                    progresso(L, files.length, tot, n.nome, parz);
                  }
                  ctl.enqueue(ch);
                },
              }),
            )
            .pipeTo(w);
          L.n++;
        } catch (e) {
          if (e?.codice !== 'annullato') L.errori.push([n, e]);
          if (fh && nuovo)
            try {
              await d.removeEntry(nome);
            } catch {} // niente file a metà
        }
        L.fatto += n.size;
        progresso(L, files.length, tot, n.nome);
        await pausa();
      }
    } finally {
      st.lavoro = null;
      progresso(null);
    }
    const dove = radice.name;
    if (L.annullato) avviso(`Estrazione annullata: ${plur(L.n, 'file estratto', 'file estratti')} in «${dove}»`, '');
    else if (L.errori.length) esito(`${plur(L.n, 'file estratto', 'file estratti')} in «${dove}», ${L.errori.length} con problemi`, 'bad', L.errori);
    else
      esito(
        `${plur(L.n, 'file estratto', 'file estratti')} in «${dove}» e controllati uno per uno${L.saltati ? ` · ${plur(L.saltati, 'già presente saltato', 'già presenti saltati')}` : ''}`,
        'ok',
      );
  }
  async function scaricaTutti(files) {
    if (
      files.length > 1 &&
      !confirm(`Il browser non permette di scrivere in una cartella: scarico i ${files.length} file uno per uno nella cartella dei download?`)
    )
      return;
    let n = 0;
    for (const f of files) {
      const b = await blobDi(f);
      if (b) {
        scarica(b, f.nome);
        n++;
      }
      if (files.length > 1) await new Promise(r => setTimeout(r, 400));
    }
    avviso(`${plur(n, 'file salvato', 'file salvati')} nei download`, 'ok');
  }

  /* ---------- «Estrai…»: scelte ---------- */
  function pannelloEstrai({ soloSel = false } = {}) {
    if (st.lavoro) return;
    const a = corr(),
      sel = [...st.sel];
    const o = {
      cosa: soloSel && sel.length ? 'sel' : 'tutto',
      dove: 'cartella',
      struttura: 'mantieni',
      conflitto: 'rinomina',
      gruppi: new Set(),
      min: '',
      max: '',
      nome: '',
      sistema: st.sistema,
    };
    const tutti = fileSotto(a.radice),
      utente = tutti.filter(n => !n.sistema);
    const presenti = new Map();
    for (const n of tutti) {
      if (!o.sistema && n.sistema) continue;
      const g = tipo(n).g;
      presenti.set(g, (presenti.get(g) || 0) + 1);
    }
    const radio = (nome, k, v, l, sub) =>
      h(
        'label',
        { class: 'cz-op' },
        h('input', {
          type: 'radio',
          name: nome,
          checked: o[k] === v,
          onchange: () => {
            o[k] = v;
            agg();
          },
        }),
        h('span', {}, h('b', {}, l), sub ? h('span', {}, sub) : null),
      );
    const chips = h(
      'div',
      { class: 'cz-chips' },
      [...presenti]
        .sort((x, y) => y[1] - x[1])
        .map(([g, n]) =>
          h(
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
            `${GRUPPI[g]} · ${n}`,
          ),
        ),
    );
    const num = (k, ph) =>
      h('input', {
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
    const veloci = h(
      'div',
      { class: 'cz-chips' },
      [
        ['sotto 1 MB', '', '1'],
        ['1–10 MB', '1', '10'],
        ['10–100 MB', '10', '100'],
        ['sopra 100 MB', '100', ''],
      ].map(([l, mi, ma]) =>
        h(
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
    const riass = h('p', { class: 'cz-riass', 'aria-live': 'polite' }),
      via = h('button', { type: 'button', class: 'btn primary' }, ic('extract', 17), 'Estrai');
    const filtro = () => {
      const mi = o.min === '' ? null : +o.min * 1e6,
        ma = o.max === '' ? null : +o.max * 1e6,
        q = o.nome.trim().toLocaleLowerCase('it');
      if (!o.gruppi.size && mi == null && ma == null && !q) return null;
      return n =>
        (!o.gruppi.size || o.gruppi.has(tipo(n).g)) &&
        (mi == null || n.size >= mi) &&
        (ma == null || n.size <= ma) &&
        (!q || n.nome.toLocaleLowerCase('it').includes(q));
    };
    const scelti = () => {
      const nodi = o.cosa === 'sel' ? sel : [a.radice];
      let fs = nodi.flatMap(n => fileSotto(n)).filter(n => o.sistema || !n.sistema);
      const f = filtro();
      if (f) fs = fs.filter(f);
      return { nodi, fs, f };
    };
    function agg() {
      const { fs } = scelti(),
        dim = fs.reduce((x, n) => x + n.size, 0);
      const dove = !FS
        ? 'nei download, uno per uno'
        : o.dove === 'qui'
          ? 'nella cartella dello ZIP'
          : o.dove === 'cartella'
            ? `nella nuova cartella «${stem(st.a.pila.length ? a.nome : st.a.nome)}», accanto allo ZIP`
            : 'nella cartella che scegli';
      riass.replaceChildren(
        fs.length
          ? h(
              'span',
              {},
              'Estraggo ',
              h('b', {}, plur(fs.length, 'file', 'file')),
              ` (${peso(dim)}) ${dove}` + (o.struttura === 'piatta' ? ', tutti insieme senza sottocartelle.' : '.'),
            )
          : h('span', { class: 'cz-no' }, 'Nessun file corrisponde a queste scelte.'),
      );
      via.disabled = !fs.length;
    }
    const scatola = h(
      'div',
      { class: 'cz-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Estrai con le tue scelte' },
      h(
        'div',
        { class: 'cz-dlg-h' },
        h('h2', {}, FS ? 'Estrai con le tue scelte' : 'Salva i file con le tue scelte'),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => chiudi() }, ic('x', 18)),
      ),
      h(
        'div',
        { class: 'cz-dlg-b' },
        h(
          'section',
          {},
          h('h3', {}, 'Cosa'),
          h(
            'div',
            { class: 'cz-ops' },
            radio('cosa', 'cosa', 'tutto', 'Tutto l’archivio', `${plur(utente.length, 'file', 'file')} · ${peso(a.radice.size)}`),
            sel.length
              ? radio(
                  'cosa',
                  'cosa',
                  'sel',
                  'Solo gli elementi scelti',
                  `${plur(sel.length, 'elemento', 'elementi')} · ${peso(sel.reduce((x, n) => x + n.size, 0))}`,
                )
              : null,
          ),
        ),
        h('section', {}, h('h3', {}, 'Solo alcuni tipi', h('span', {}, ' · facoltativo')), chips),
        h(
          'section',
          {},
          h('h3', {}, 'Per dimensione', h('span', {}, ' · facoltativo')),
          veloci,
          h('div', { class: 'cz-range' }, h('label', {}, 'da', num('min', '0'), 'MB'), h('label', {}, 'a', num('max', 'senza limite'), 'MB')),
        ),
        h(
          'section',
          {},
          h('h3', {}, 'Nel nome', h('span', {}, ' · facoltativo')),
          h('input', {
            class: 'input',
            type: 'search',
            placeholder: 'es. fattura, 2024, .pdf',
            oninput: e => {
              o.nome = e.target.value;
              agg();
            },
          }),
        ),
        FS
          ? h(
              'section',
              {},
              h('h3', {}, 'Dove'),
              h(
                'div',
                { class: 'cz-ops' },
                radio(
                  'dove',
                  'dove',
                  'cartella',
                  `In una nuova cartella «${stem(st.a.nome)}»`,
                  'accanto allo ZIP: niente si mescola con i file che ci sono già',
                ),
                radio('dove', 'dove', 'qui', 'Nella cartella dello ZIP', 'dove si trova l’archivio'),
                radio('dove', 'dove', 'scegli', 'In un’altra cartella…', 'la scegli tu'),
              ),
            )
          : null,
        h(
          'section',
          {},
          h('h3', {}, 'Cartelle'),
          h(
            'div',
            { class: 'cz-ops' },
            radio('str', 'struttura', 'mantieni', 'Mantieni le cartelle dell’archivio', null),
            radio('str', 'struttura', 'piatta', 'Tutti i file in una cartella sola', 'i nomi uguali diventano «nome (2)»'),
          ),
        ),
        FS
          ? h(
              'section',
              {},
              h('h3', {}, 'Se un file c’è già'),
              h(
                'div',
                { class: 'cz-ops' },
                radio('conf', 'conflitto', 'rinomina', 'Tieni tutti e due', 'il nuovo diventa «nome (2)»'),
                radio('conf', 'conflitto', 'sostituisci', 'Sostituisci', 'con quello dell’archivio'),
                radio('conf', 'conflitto', 'salta', 'Salta', 'resta quello che c’è'),
              ),
            )
          : null,
        h(
          'label',
          { class: 'cz-op cz-sys' },
          h('input', {
            type: 'checkbox',
            checked: o.sistema,
            onchange: e => {
              o.sistema = e.target.checked;
              agg();
            },
          }),
          h('span', {}, h('b', {}, 'Includi i file di sistema'), h('span', {}, '__MACOSX, .DS_Store, Thumbs.db: di solito non servono')),
        ),
      ),
      h(
        'div',
        { class: 'cz-dlg-f' },
        riass,
        h('div', { class: 'cz-dlg-bt' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => chiudi() }, 'Annulla'), via),
      ),
    );
    const velo = h(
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
      lista?.focus();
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
      estrai({ nodi, base: o.cosa === 'sel' ? st.cwd : a.radice, dove: o.dove, struttura: o.struttura, conflitto: o.conflitto, filtro: f, sistema: o.sistema });
    };
    document.body.append(velo);
    agg();
    via.focus();
  }

  /* ---------- avvisi, progresso, stato vuoto ---------- */
  function avviso(t, k = '') {
    const box = $('#cz-avvisi') || document.body.appendChild(h('div', { id: 'cz-avvisi', 'aria-live': 'polite' }));
    const el = h('div', { class: 'cz-av ' + k }, ic(k === 'bad' ? 'alert' : 'check', 16), h('span', {}, t));
    box.append(el);
    setTimeout(
      () => {
        el.classList.add('via');
        setTimeout(() => el.remove(), 300);
      },
      k === 'bad' ? 6000 : 3500,
    );
  }
  function esito(t, k, errori = []) {
    const box = $('#cz-avvisi') || document.body.appendChild(h('div', { id: 'cz-avvisi', 'aria-live': 'polite' }));
    const el = h(
      'div',
      { class: 'cz-av cz-esito ' + k },
      ic(k === 'bad' ? 'alert' : 'check', 18),
      h(
        'div',
        {},
        h('b', {}, t),
        errori.length
          ? h(
              'ul',
              {},
              errori.slice(0, 6).map(([n, e]) => h('li', {}, `${n.nome}: ${e?.codice === 'password' ? 'password non giusta' : e?.message || 'errore'}`)),
            )
          : null,
      ),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => el.remove() }, ic('x', 16)),
    );
    box.append(el);
    if (k === 'ok')
      setTimeout(() => {
        el.classList.add('via');
        setTimeout(() => el.remove(), 300);
      }, 9000);
  }
  function progresso(L, nTot, tot, nome, parz = 0) {
    const el = $('#cz-prog');
    if (!el) return;
    if (!L) {
      el.hidden = true;
      el.replaceChildren();
      return;
    }
    const fatto = L.fatto + parz,
      p = Math.min(1, fatto / tot),
      sec = (performance.now() - L.t0) / 1000,
      vel = sec > 0.5 ? fatto / sec : 0;
    el.hidden = false;
    el.className = 'cz-prog';
    el.replaceChildren(
      h(
        'div',
        { class: 'cz-prog-t' },
        h('b', {}, `Estraggo ${Math.min(L.n + 1, nTot).toLocaleString('it-IT')} di ${nTot.toLocaleString('it-IT')}`),
        h('span', { class: 'cz-prog-n' }, nome),
        h('span', { class: 'cz-grow' }),
        h('span', {}, `${Math.round(p * 100)}%` + (vel ? ` · ${peso(vel)}/s` : '')),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost',
            onclick: () => {
              L.annullato = true;
            },
          },
          'Annulla',
        ),
      ),
      h('div', { class: 'cz-bar' }, h('i', { style: { width: (p * 100).toFixed(1) + '%' } })),
    );
  }
  function stato(t) {
    const app = $('#cz');
    app.replaceChildren(h('div', { class: 'cz-attesa' }, h('span', { class: 'cz-spin' }), h('span', {}, t)));
  }
  function errore(t) {
    const app = $('#cz');
    app.replaceChildren(
      h(
        'div',
        { class: 'cz-attesa bad' },
        ic('alert', 22),
        h('span', {}, t),
        h('button', { type: 'button', class: 'btn', onclick: scegliArchivio }, 'Apri un altro archivio'),
      ),
    );
  }
  function vuoto() {
    const app = $('#cz');
    app.replaceChildren(
      h(
        'div',
        { class: 'cz-vuoto' },
        h('span', { class: 'cz-zip big' }, ic('zip', 40, 1.6)),
        h('h1', {}, 'Apri un archivio ZIP'),
        h('p', {}, 'Lo sfogli come una cartella, ne vedi i file ed estrai tutto o solo ciò che ti serve. Niente esce dal computer.'),
        h('button', { type: 'button', class: 'btn primary', onclick: scegliArchivio }, ic('upload', 17), 'Scegli un archivio'),
        h('p', { class: 'cz-dica' }, 'Oppure trascinalo qui. Con file360 installato puoi anche fare clic destro su uno ZIP › Apri con › file360.'),
      ),
    );
  }

  /* ---------- avvio ---------- */
  // dal tasto destro di Windows («file360 › Estrai qui…», vedi windows/file360-tasto-destro.cmd): insieme allo ZIP arriva
  // un piccolo file-segnale con l'azione scelta: «qui.f360.zip» (estensione .zip, così Chrome lo passa sempre insieme allo
  // ZIP, qualunque versione del manifest abbia in memoria) o, dagli script della prima versione, «qui.f360op»
  const AZIONI = { qui: 'Estrai qui', cartella: 'Estrai in una cartella', scegli: 'Estrai con le tue scelte', vedi: '' };
  const SEGNALE = /\.f360(op|\.zip)$/i;
  // il file-segnale: nome riconosciuto, pochi byte, un oggetto JSON con l'azione (un vero ZIP con quel nome resta uno ZIP)
  async function azioneDi(f) {
    if (!SEGNALE.test(f.name) || f.size > 512) return null;
    try {
      const a = JSON.parse(await f.text()).azione;
      return a in AZIONI ? a : null;
    } catch {
      return null;
    }
  }
  // voci: handle (dalla launchQueue) oppure { file, handle } (passati dalla pagina principale di file360)
  async function arrivo(voci) {
    let azione = 'vedi';
    const zip = [];
    for (const v of voci) {
      let file = null,
        handle = null;
      try {
        if (v instanceof Blob) file = v;
        else if (v?.file instanceof Blob) {
          file = v.file;
          handle = v.handle || null;
        } else {
          handle = v;
          file = await v.getFile();
        }
      } catch (e) {
        console.warn('file non leggibile', e);
        continue;
      }
      const a = await azioneDi(file);
      if (a) azione = a;
      else zip.push({ file, handle });
    }
    if (!zip.length) {
      vuoto();
      return;
    }
    for (let i = 0; i < zip.length; i++) await apri(zip[i].file, { handle: zip[i].handle, aggiungi: i > 0 });
    if (!st.a || azione === 'vedi') return;
    if (azione === 'scegli') {
      pannelloEstrai();
      return;
    }
    // senza un clic il browser non apre la scelta della cartella: se la cartella dello ZIP è già ricordata (con il permesso)
    // si estrae subito, altrimenti un solo pulsante grande conferma
    const dir = await cartellaRicordata(false);
    if (dir) {
      estraiRapido(azione);
      return;
    }
    proponi(azione);
  }
  function proponi(azione) {
    st.proposta = azione;
    disegna();
    $('#cz-proponi .btn.primary')?.focus();
  }
  function barraProposta() {
    const azione = st.proposta;
    if (!azione || !st.a) return null;
    const chiudi = () => {
      st.proposta = null;
      $('#cz-proponi')?.remove();
    };
    const dove = azione === 'qui' ? 'nella cartella dello ZIP' : `nella nuova cartella «${stem(st.a.nome)}», accanto allo ZIP`;
    return h(
      'div',
      { id: 'cz-proponi', class: 'cz-proponi', role: 'region', 'aria-label': 'Estrazione chiesta dal tasto destro' },
      ic('folder', 20),
      h(
        'div',
        { class: 'cz-pr-t' },
        h('b', {}, `${AZIONI[azione]}: ${plur(st.a.radice.nFile, 'file', 'file')} ${dove}`),
        h(
          'span',
          {},
          st.a.handle
            ? 'Conferma con il pulsante: la prima volta scegli la cartella dello ZIP (la finestra si apre già lì), poi file360 la ricorda.'
            : 'Conferma con il pulsante e scegli la cartella dove si trova lo ZIP: file360 la ricorda per le prossime volte.',
        ),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: () => {
            chiudi();
            estraiRapido(azione);
          },
        },
        ic('extract', 17),
        AZIONI[azione],
      ),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: chiudi }, ic('x', 18)),
    );
  }
  /* ---------- che cosa c'è nell'archivio, e cosa farne con file360 ----------
     Dai nomi subito, poi (per gli XML) da un'occhiata all'inizio del file: fatture elettroniche → «Fatture»; bilanci
     XBRL → «XBRL»; più PDF o foto → «Vedi tutti» (le anteprime da scorrere nel visore di file360) e «Unisci»; file
     firmati → «Firme». Un clic passa a file360 solo i file che servono, sempre sul computer. */
  const FATTURA_NOME = /^[A-Z]{2}[A-Z0-9]{2,28}_[A-Z0-9]{1,5}(_[A-Z]{2}_[0-9]{3})?\.xml(\.p7m)?$/i;
  function idee(a) {
    if (a.idee) return a.idee;
    const tutti = fileSotto(a.radice).filter(n => !n.sistema);
    const I = (a.idee = { fatture: [], xbrl: [], pdf: [], img: [], firmati: [], letti: false });
    const xml = [];
    for (const n of tutti) {
      const e = ext(n.nome),
        nm = n.nome;
      if (FATTURA_NOME.test(nm)) I.fatture.push(n);
      else if (e === 'xbrl') I.xbrl.push(n);
      else if (e === 'xml') xml.push(n);
      else if (e === 'pdf') I.pdf.push(n);
      else if (/^(jpg|jpeg|jfif|png|webp|gif|bmp|heic|heif|tif|tiff|avif)$/.test(e)) I.img.push(n);
      else if (/^(p7m|tsd|m7m)$/.test(e)) I.firmati.push(n);
    }
    // gli XML con un nome qualsiasi: si guarda l'inizio (al massimo 60 file piccoli)
    (async () => {
      for (const n of xml.slice(0, 60)) {
        if (n.size > 8e6 || (Z.serveP(n.v) && !st.pw)) continue;
        const b = await blobDi(n, { zitto: true });
        if (!b) continue;
        const t = await b.slice(0, 6000).text();
        if (/FatturaElettronica/.test(t)) I.fatture.push(n);
        else if (/xbrl/i.test(t)) I.xbrl.push(n);
      }
      I.letti = true;
      if (st.a && corr() === a) {
        const v = $('#cz-idee'),
          nuovo = barraIdee();
        if (v && nuovo) v.replaceWith(nuovo);
        else if (!v && nuovo) ($('#cz-proponi') || $('#cz .cz-testa'))?.after(nuovo);
      }
    })();
    return I;
  }
  function barraIdee() {
    const a = corr();
    if (!a) return null;
    const I = idee(a),
      voci = [];
    const btn = (icona, testo, fn, primo = false) =>
      h('button', { type: 'button', class: 'btn sm' + (primo ? ' primary' : ''), onclick: fn }, ic(icona, 15), testo);
    const vedibili = [...I.pdf, ...I.img];
    if (I.fatture.length)
      voci.push([
        plur(I.fatture.length, 'fattura elettronica', 'fatture elettroniche'),
        btn('invoice', I.fatture.length > 1 ? 'Apri le fatture' : 'Apri la fattura', () => apriInFile360(I.fatture, 'fatture'), true),
      ]);
    if (I.xbrl.length)
      voci.push([
        plur(I.xbrl.length, 'bilancio XBRL', 'bilanci XBRL'),
        btn('xbrl', 'Leggi il bilancio', () => apriInFile360(I.xbrl.slice(0, 1), 'xbrl'), !I.fatture.length),
      ]);
    if (vedibili.length > 1) {
      const lab =
        I.pdf.length && I.img.length
          ? `${plur(I.pdf.length, 'PDF', 'PDF')} e ${plur(I.img.length, 'foto', 'foto')}`
          : I.pdf.length
            ? plur(I.pdf.length, 'PDF', 'PDF')
            : plur(I.img.length, 'foto', 'foto');
      const troppi = vedibili.length > 200;
      voci.push([
        lab,
        btn('grid', troppi ? 'Vedi i primi 200' : 'Vedi tutti', () => apriInFile360(vedibili.slice(0, 200), 'galleria'), !voci.length),
        I.pdf.length > 1 ? btn('merge', `Unisci i ${I.pdf.length} PDF`, () => apriInFile360(I.pdf, 'unisci')) : null,
        I.img.length > 1 && !I.pdf.length ? btn('photo', 'Foto in un PDF', () => apriInFile360(I.img, 'immagini')) : null,
      ]);
    }
    if (I.firmati.length)
      voci.push([plur(I.firmati.length, 'file firmato', 'file firmati'), btn('seal', 'Verifica le firme', () => apriInFile360(I.firmati, 'firme'))]);
    if (!voci.length) return null;
    return h(
      'div',
      { id: 'cz-idee', class: 'cz-idee', role: 'region', 'aria-label': 'Cosa fare con questi file' },
      h('span', { class: 'cz-id-t' }, ic('wand', 16), 'Nell’archivio'),
      voci.map(([t, ...bs]) => h('div', { class: 'cz-idea' }, h('span', { class: 'cz-idea-t' }, t), bs)),
    );
  }
  function avvia() {
    const attende = (/[?&]apri(=|&|$)/.test(location.search) && 'launchQueue' in window) || /[?&]consegna=/.test(location.search);
    if (attende) stato('Apro l’archivio…');
    else vuoto();
    if ('launchQueue' in window) launchQueue.setConsumer(p => arrivo(p.files || []));
    // passati dalla pagina principale di file360 (tasto destro con l'app che ha ancora il manifest di prima)
    const cid = location.search.match(/[?&]consegna=([a-z0-9]{6,24})/)?.[1];
    if (cid) {
      Consegne.prendi(cid).then(
        v => {
          try {
            history.replaceState(null, '', location.pathname);
          } catch {}
          if (v?.voci?.length) arrivo(v.voci);
          else vuoto();
        },
        () => vuoto(),
      );
    }
    if (attende)
      setTimeout(() => {
        if (!st.a) vuoto();
      }, 4000);
    // trascinare uno ZIP nella finestra
    addEventListener('dragover', e => {
      if ([...(e.dataTransfer?.types || [])].includes('Files')) {
        e.preventDefault();
        document.body.classList.add('cz-drop');
      }
    });
    addEventListener('dragleave', e => {
      if (!e.relatedTarget) document.body.classList.remove('cz-drop');
    });
    addEventListener('drop', async e => {
      document.body.classList.remove('cz-drop');
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      const items = [...e.dataTransfer.items].filter(x => x.kind === 'file');
      const hs = await Promise.all(items.map(x => x.getAsFileSystemHandle?.().catch(() => null) || null));
      [...e.dataTransfer.files].forEach((f, i) => apri(hs[i] && hs[i].kind === 'file' ? hs[i] : f, { aggiungi: i > 0 || !!st.a }));
    });
    addEventListener('resize', () => disegnaRighe(true));
    Consegne.pulisci();
  }
  return { avvia, apri, _arrivo: arrivo, _stato: () => st, _estrai: estrai, _Ricordo: Ricordo };
})();

/* lo scambio con le altre finestre di file360: i file restano nel browser (IndexedDB) giusto il tempo di passare */
const Consegne = (() => {
  let p = null;
  const db = () =>
    (p ||= new Promise((ok, ko) => {
      const r = indexedDB.open('file360-consegne', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    }));
  const op = async (m, f) => {
    const d = await db();
    return new Promise((ok, ko) => {
      const t = d.transaction('kv', m),
        q = f(t.objectStore('kv'));
      t.oncomplete = () => ok(q?.result);
      t.onerror = () => ko(t.error);
    });
  };
  return {
    async prendi(id) {
      let v;
      await op('readwrite', s => {
        const q = s.get(id);
        q.onsuccess = () => {
          v = q.result;
          s.delete(id);
        };
        return q;
      });
      return v;
    },
    async metti(v) {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      await op('readwrite', s => s.put(v, id));
      return id;
    },
    async pulisci() {
      try {
        const ks = await op('readonly', s => s.getAllKeys());
        const vecchi = ks.filter(k => Date.now() - parseInt(String(k).slice(0, 8), 36) > 3600e3);
        if (vecchi.length) await op('readwrite', s => vecchi.forEach(k => s.delete(k)));
      } catch {}
    },
  };
})();

// superficie per le prove automatiche (come window.file360 nella pagina principale)
window.file360 = { Cartella };
Cartella.avvia();
