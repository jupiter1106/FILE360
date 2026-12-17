import { Apri } from './apri.js';
import { Moduli, Stato, carica } from './avvio.js';
import { docAttivo, listeners } from './documento-attivo.js';
import { $, IS_SITE, SITE_BASE, h, ic } from './fondamenta.js';
import { TOOLS } from './strumenti-elenco.js';
/* =====================================================================
   Finestre: con l'app installata ogni file aperto ha la sua finestra (manifest: launch_handler navigate-new, e
   launch_type multiple-clients per i documenti, così anche più file scelti insieme si aprono uno per finestra).
   Qui le finestre si conoscono fra loro (BroadcastChannel, nessun dato del file: solo nome, tipo e strumento):
   - il titolo della finestra dice il file (barra delle applicazioni, Alt+Tab), anche dentro uno strumento;
   - in alto compare «Finestre» con il numero, quando ce n'è più di una: l'elenco dei file aperti e il passaggio con un clic;
   - «Nuova finestra» e «Apri in una nuova finestra» (home con un documento già aperto) creano finestre della stessa
     famiglia: fra queste il passaggio porta davvero davanti l'altra finestra (window.open sul nome della finestra).
     Le finestre aperte direttamente da Esplora file sono indipendenti: il browser non lascia portarle davanti da qui,
     quindi il loro titolo lampeggia (●) e l'elenco dice di usare Alt+Tab. Ctrl+Alt+→ / ← passa alla finestra successiva
     o precedente della famiglia. Nel visore, ogni file della galleria si può spostare in una finestra sua.
   Il menu e il suo stile arrivano con finestre-menu.js solo quando le finestre sono almeno due.
   ===================================================================== */
const CANALE = 'file360-finestre';
const rnd = () => Math.random().toString(36).slice(2, 10);
export const comeApp = () =>
  !!window.FILE360_COME_APP ||
  ['standalone', 'window-controls-overlay', 'minimal-ui', 'tabbed'].some(m => matchMedia(`(display-mode: ${m})`).matches) ||
  navigator.standalone === true;

export const Finestre = (() => {
  let bc = null,
    io = null, // { id, fam, n, t0 }
    btn = null,
    ultimo = '',
    lampo = 0;
  const altre = new Map(); // id → { id, fam, nome, tipo, dove, ts, visto }
  const nomeFinestra = (fam, id) => `f360.${fam}.${id}`;

  // che cosa c'è in questa finestra: il documento aperto (spazio di lavoro), il file nel visore, i file sul banco
  function cosa() {
    const v = docAttivo.S && docAttivo.S.versions[docAttivo.S.cur];
    let nome = '',
      tipo = '';
    if (v) {
      nome = v.name;
      tipo = 'pdf';
    } else if (Apri.ha() && !Apri.inArrivo()) {
      const s = Apri._stato(),
        it = s.items[s.cur];
      if (it) {
        nome = s.items.length > 1 ? `${it.nome} (+${s.items.length - 1})` : it.nome;
        tipo = it.tipo || '';
      }
    } else if (docAttivo.WB.length) {
      nome = docAttivo.WB.length === 1 ? docAttivo.WB[0].name : `${docAttivo.WB.length} file`;
      tipo = docAttivo.WB.length === 1 ? docAttivo.WB[0]._kind || '' : 'piu';
    }
    const t = Stato.strumento && TOOLS[Stato.strumento];
    return { nome, tipo, dove: t ? t.short || t.title : '' };
  }
  const scheda = () => ({ t: 'ci', id: io.id, fam: io.fam, n: io.n, t0: io.t0, ts: io.ts, ...cosa() });
  const manda = m => {
    try {
      bc.postMessage(m);
    } catch {}
  };

  // il titolo della finestra dice il file anche dentro uno strumento (la pagina dello strumento mette il suo titolo)
  function titolo(c) {
    if (lampo) return;
    const tt = document.title;
    if (!c.nome || /^(\d+% · |✓ |● )/.test(tt) || tt.startsWith(c.nome + ' · ')) return;
    if (c.dove) document.title = `${c.nome} · ${c.dove} · file360`;
  }
  let pronto = 0;
  function aggiorna() {
    if (pronto) return;
    pronto = setTimeout(() => {
      pronto = 0;
      const c = cosa();
      titolo(c);
      const k = JSON.stringify(c);
      if (k !== ultimo) {
        ultimo = k;
        manda(scheda());
      }
    }, 60);
  }

  function ricevi(e) {
    const m = e.data || {};
    if (m.t === 'chi') manda(scheda());
    else if (m.t === 'ci') {
      if (m.id === io.id) {
        // la stessa finestra due volte (finestra duplicata dal browser): la più giovane prende un nome nuovo
        if (m.n !== io.n && m.t0 <= io.t0) nasci(true);
        return;
      }
      const nuova = !altre.has(m.id);
      altre.set(m.id, { ...m, visto: Date.now() });
      if (nuova) manda(scheda());
      mostra();
    } else if (m.t === 'via') {
      altre.delete(m.id);
      mostra();
    } else if (m.t === 'guarda' && m.id === io.id) segnala();
  }
  // il titolo lampeggia qualche secondo: la finestra si riconosce subito con Alt+Tab o nella barra delle applicazioni
  function segnala() {
    clearInterval(lampo);
    const base = document.title.replace(/^● /, '');
    let i = 0;
    lampo = setInterval(() => {
      document.title = i % 2 ? base : '● ' + base;
      if (++i > 12) {
        clearInterval(lampo);
        lampo = 0;
        document.title = base;
      }
    }, 700);
  }
  function nasci(rinomina) {
    const m = /^f360\.([a-z0-9]+)\.([a-z0-9]+)$/.exec(rinomina ? '' : window.name);
    io = { n: rnd(), t0: performance.timeOrigin + performance.now(), ts: Date.now() };
    if (m) [io.fam, io.id] = [m[1], m[2]];
    else {
      io.id = io.fam = rnd();
      window.name = nomeFinestra(io.fam, io.id);
    }
    if (rinomina) manda(scheda());
  }

  // il pulsante in alto: compare con due finestre o più (prima arriva il menu con il suo stile)
  let menu = null;
  function mostra() {
    const n = altre.size + 1;
    if (n < 2) {
      if (btn) btn.hidden = true;
      Moduli.FinestreMenu?.chiudi(false);
      return;
    }
    if (!menu) {
      menu = carica('FinestreMenu').then(m => m.FinestreMenu);
      menu.then(() => mostra()).catch(() => {});
      return;
    }
    if (!Moduli.FinestreMenu) return;
    if (!btn) crea();
    if (!btn) return;
    btn.hidden = false;
    btn.querySelector('.fn-n').textContent = n;
    btn.setAttribute('aria-label', `Finestre di file360 aperte: ${n}. Passa a un altro file`);
    Moduli.FinestreMenu.ridisegna?.();
  }
  function crea() {
    const top = $('.topbar'),
      dopo = $('#search-btn');
    if (!top) return;
    btn = h(
      'button',
      {
        type: 'button',
        class: 'icon-btn fn-btn',
        id: 'finestre-btn',
        title: 'Finestre aperte: passa a un altro file (Ctrl+Alt+→)',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        onclick: () => Moduli.FinestreMenu?.apri(btn),
      },
      ic('finestre', 19),
      h('span', { class: 'fn-n', 'aria-hidden': 'true' }, '2'),
    );
    top.insertBefore(btn, dopo && dopo.parentNode === top ? dopo : null);
  }
  // l'elenco fresco: chi c'è risponde (una finestra chiusa all'improvviso non resta in elenco)
  function rileggi(ms = 150) {
    const prima = Date.now();
    manda({ t: 'chi' });
    return new Promise(r =>
      setTimeout(() => {
        for (const [k, w] of altre) if (w.visto < prima) altre.delete(k);
        mostra();
        r(elenco());
      }, ms),
    );
  }
  const elenco = () => [
    { ...scheda(), io: true, vicina: true },
    ...[...altre.values()].sort((a, b) => b.ts - a.ts).map(w => ({ ...w, vicina: w.fam === io.fam })),
  ];

  // porta davanti un'altra finestra: possibile solo fra finestre della stessa famiglia (aperte da file360 stessa)
  function vai(w) {
    if (w.fam !== io.fam) {
      manda({ t: 'guarda', id: w.id });
      return 'altrove';
    }
    let x = null;
    try {
      x = window.open('', nomeFinestra(w.fam, w.id));
    } catch {}
    if (!x) return false;
    try {
      // la finestra non c'era più: il browser ne ha aperta una vuota, si chiude subito
      if (x.location.href === 'about:blank') {
        x.close();
        altre.delete(w.id);
        mostra();
        return false;
      }
    } catch {}
    x.focus();
    return true;
  }
  // Ctrl+Alt+→ / ← : la finestra successiva o precedente della famiglia (nell'ordine in cui si sono aperte); se non ce
  // n'è una da portare davanti, l'elenco delle finestre
  function passa(d) {
    const fam = [scheda(), ...[...altre.values()].filter(w => w.fam === io.fam)].sort((a, b) => a.t0 - b.t0);
    if (fam.length > 1) {
      const i = fam.findIndex(w => w.id === io.id);
      if (vai(fam[(i + d + fam.length) % fam.length]) === true) return;
    }
    if (btn && !btn.hidden && !Moduli.FinestreMenu?._aperto()) Moduli.FinestreMenu?.apri(btn);
  }
  const radice = () => (IS_SITE ? new URL('/', SITE_BASE).href : new URL('./', location.href).href.split('#')[0]);
  // una finestra nuova della stessa famiglia (vuota, o con dei file passati come dalla finestra ZIP: ?consegna=)
  function nuova(files) {
    const id = rnd();
    const apri = url => {
      const x = window.open(url, nomeFinestra(io.fam, id));
      if (x) x.focus();
      return !!x;
    };
    if (!files || !files.length) return Promise.resolve(apri(radice()));
    return consegna(files).then(cid => apri(radice() + '?apri&consegna=' + cid));
  }
  async function consegna(files) {
    const d = await new Promise((ok, ko) => {
      const r = indexedDB.open('file360-consegne', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    const cid = rnd() + rnd();
    await new Promise((ok, ko) => {
      const t = d.transaction('kv', 'readwrite');
      t.objectStore('kv').put({ files: [...files] }, cid);
      t.oncomplete = ok;
      t.onerror = () => ko(t.error);
    });
    d.close();
    return cid;
  }

  function avvia() {
    if (bc || !comeApp() || typeof BroadcastChannel === 'undefined') return;
    nasci(false);
    bc = new BroadcastChannel(CANALE);
    bc.onmessage = ricevi;
    addEventListener('keydown', e => {
      if (!e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || !altre.size) return;
      e.preventDefault();
      passa(e.key === 'ArrowRight' ? 1 : -1);
    });
    listeners.add(aggiorna);
    new MutationObserver(aggiorna).observe(document.querySelector('title') || document.head, { childList: true, subtree: true, characterData: true });
    addEventListener('focus', () => {
      io.ts = Date.now();
      ultimo = '';
      aggiorna();
      rileggi();
    });
    addEventListener('pagehide', () => manda({ t: 'via', id: io.id }));
    addEventListener('pageshow', e => e.persisted && (manda(scheda()), rileggi()));
    manda(scheda());
    manda({ t: 'chi' });
    aggiorna();
  }

  return {
    avvia,
    attive: () => !!bc,
    // per la home: con un documento già aperto, il file nuovo può andare in una finestra a sé
    puoAprire: () => !!bc,
    nuova,
    vai,
    rileggi,
    elenco,
    aggiorna,
    // per le prove
    _io: () => io && { ...io },
  };
})();
