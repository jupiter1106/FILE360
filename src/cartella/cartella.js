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
import { cartellaDisegno } from './cartella/disegno.js';
import { cartellaEstrai } from './cartella/estrai.js';
import { cartellaScelte } from './cartella/scelte.js';
import { statoCartella } from './cartella/stato.js';
import { Consegne } from './consegne.js';

const Cartella = creaCartella();
function creaCartella() {
  // lo stato della finestra, condiviso con le parti della cartella cartella/ (stato.js e le fabbriche)
  const ca = statoCartella();
  ca.h = h;
  ca.apri = apri;
  ca.mostra = mostra;
  ca.annidato = annidato;
  ca.vai = vai;
  ca.su = su;
  ca.indietro = indietro;
  ca.avanti = avanti;
  ca.elenco = elenco;
  ca.avviso = avviso;
  ca.esito = esito;
  ca.progresso = progresso;
  ca.vuoto = vuoto;
  ca.barraProposta = barraProposta;
  ca.barraIdee = barraIdee;
  cartellaDisegno(ca);
  cartellaEstrai(ca);
  cartellaScelte(ca);

  const Z = ZipDivisa;
  ca.Z = Z;
  const $ = s => document.querySelector(s);
  ca.$ = $;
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
      html:
        `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${sw}" ` +
        `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`,
    });
  ca.ic = ic;
  const peso = n =>
    n >= 1e9
      ? (n / 1e9).toFixed(2).replace('.', ',') + ' GB'
      : n >= 1e6
        ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB'
        : n >= 1e3
          ? Math.round(n / 1e3) + ' kB'
          : n + ' byte';
  ca.peso = peso;
  const plur = (n, a, b) => `${n.toLocaleString('it-IT')} ${n === 1 ? a : b}`;
  ca.plur = plur;
  const ext = n => (String(n).match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toLowerCase();
  ca.ext = ext;
  const stem = n => String(n).replace(/\.[^.]+$/, '') || n;
  ca.stem = stem;
  const pausa = () => new Promise(r => setTimeout(r, 0));
  ca.pausa = pausa;
  // quanto lo ZIP fa risparmiare (come la colonna «Rapporto» di Esplora file); niente se il file non si è ridotto
  const risp = (n, pre) => {
    if (!n.size) return '';
    const r = Math.round((1 - n.csize / n.size) * 100);
    return r >= 1 ? pre + r + '%' : '';
  };
  ca.risp = risp;
  const FS = typeof window.showDirectoryPicker === 'function';
  ca.FS = FS;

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
  ca.GRUPPI = GRUPPI;
  const tipo = n =>
    n.dir
      ? { c: 'dir', l: 'Cartella', g: 'dir' }
      : PER_EXT.get(ext(n.nome)) || { c: 'altro', l: ext(n.nome) ? 'File ' + ext(n.nome).toUpperCase() : 'File', g: 'altro' };
  ca.tipo = tipo;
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
  ca.mime = mime;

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
  ca.fileSotto = fileSotto;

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
  ca.st = st;
  const corr = () => (st.a?.pila.length ? st.a.pila[st.a.pila.length - 1] : st.a);
  ca.corr = corr;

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
    ca.disegna();
  }
  async function annidato(n) {
    const b = await ca.blobDi(n);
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
    ca.disegna();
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
    ca.disegna();
  }
  function su() {
    if (st.cwd.padre) return vai(st.cwd.padre);
    if (st.a.pila.length) {
      const p = st.a.pila.pop();
      st.cwd = p.da;
      st.sel.clear();
      st.fuoco = -1;
      ca.disegna();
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
    ca.disegna();
  }
  function avanti() {
    const n = st.avanti.pop();
    if (!n) return;
    st.dietro.push(st.cwd);
    st.cwd = n;
    st.sel.clear();
    ca.disegna();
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
  ca.RH = RH;
  ca.LISTA = [];
  ca.lista = null;
  ca.corpo = null;
  ca.spaz = null;
  ca.righeDa = -1;
  ca.righeA = -1;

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
      ca.chiudiMenu();
    }
  });

  // trascinare un file fuori dalla finestra (Chrome ed Edge: sul desktop o in una cartella): si prepara al primo movimento
  const pronti = new Map();
  ca.pronti = pronti;

  /* ---------- anteprima ---------- */
  ca.latoGen = 0;

  /* ---------- menù ---------- */
  ca.menuAperto = null;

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
  ca.Ricordo = Ricordo;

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
        h('button', { type: 'button', class: 'btn', onclick: ca.scegliArchivio }, 'Apri un altro archivio'),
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
        h('button', { type: 'button', class: 'btn primary', onclick: ca.scegliArchivio }, ic('upload', 17), 'Scegli un archivio'),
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
      ca.pannelloEstrai();
      return;
    }
    // senza un clic il browser non apre la scelta della cartella: se la cartella dello ZIP è già ricordata (con il permesso)
    // si estrae subito, altrimenti un solo pulsante grande conferma
    const dir = await ca.cartellaRicordata(false);
    if (dir) {
      ca.estraiRapido(azione);
      return;
    }
    proponi(azione);
  }
  function proponi(azione) {
    st.proposta = azione;
    ca.disegna();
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
            ca.estraiRapido(azione);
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
        const b = await ca.blobDi(n, { zitto: true });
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
        btn('invoice', I.fatture.length > 1 ? 'Apri le fatture' : 'Apri la fattura', () => ca.apriInFile360(I.fatture, 'fatture'), true),
      ]);
    if (I.xbrl.length)
      voci.push([
        plur(I.xbrl.length, 'bilancio XBRL', 'bilanci XBRL'),
        btn('xbrl', 'Leggi il bilancio', () => ca.apriInFile360(I.xbrl.slice(0, 1), 'xbrl'), !I.fatture.length),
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
        btn('grid', troppi ? 'Vedi i primi 200' : 'Vedi tutti', () => ca.apriInFile360(vedibili.slice(0, 200), 'galleria'), !voci.length),
        I.pdf.length > 1 ? btn('merge', `Unisci i ${I.pdf.length} PDF`, () => ca.apriInFile360(I.pdf, 'unisci')) : null,
        I.img.length > 1 && !I.pdf.length ? btn('photo', 'Foto in un PDF', () => ca.apriInFile360(I.img, 'immagini')) : null,
      ]);
    }
    if (I.firmati.length)
      voci.push([plur(I.firmati.length, 'file firmato', 'file firmati'), btn('seal', 'Verifica le firme', () => ca.apriInFile360(I.firmati, 'firme'))]);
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
    addEventListener('resize', () => ca.disegnaRighe(true));
    Consegne.pulisci();
  }
  return { avvia, apri, _arrivo: arrivo, _stato: () => st, _estrai: ca.estrai, _Ricordo: Ricordo };
}

// superficie per le prove automatiche (come window.file360 nella pagina principale)
window.file360 = { Cartella };
Cartella.avvia();
