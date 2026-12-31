import { Scelte, openPdf, pdfWithPages, showExtracted } from './attrezzi-pdf.js';
import {
  Moduli,
  Stato,
  carica,
  clamp,
  iconBtn,
  isImage,
  loadLib,
  plural,
  renderPageCanvas,
  saveDoc,
  siApre,
  stampa,
  stripExt,
  toast,
  toastActions,
} from './avvio.js';
import { Flow, docAttivo, takesPdf } from './documento-attivo.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { imagesToPdfFile } from './immagini.js';
import { Incolla } from './incolla.js';
import { withBusy } from './lavori.js';
import { handoff } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
const { applyPending, dirty, push, sessionFiles, vediPagina } = Flow;
const cur = () => Flow.current();
import STILE_DEL_MODULO from '../stile/moduli/app-menu-pagina.css';
aggiungiStile(STILE_DEL_MODULO, 'app-menu-pagina');
/* =====================================================================
   Le azioni vengono dalle pagine (fase 3 della fusione degli strumenti).
   Tasto destro (o pressione lunga sul telefono) su una pagina, in qualunque strumento che la mostra (Visualizza, Pagine,
   Modifica, Oscura, Compila, Numeri…): ruota, duplica, pagina bianca, elimina, estrai, copia come immagine, e gli
   strumenti che lavorano su una pagina («Modifica testo qui», «Firma qui», «Oscura qui», «Rendi ricercabile») si aprono
   già su quella pagina. Le modifiche in sospeso dello strumento aperto si applicano prima, come cambiando strumento.
   E i file trascinati o incollati sul documento diventano pagine dove li lasci, qualunque sia il tipo: PDF, foto, Word,
   Excel, fatture elettroniche, file firmati (.p7m)… (accogli, chiamata da incolla-corpo.js).
   ===================================================================== */

// strumento da aprire «qui» e cosa fare appena aperto (Firma qui: la finestra della firma in Modifica)
const intento = { id: null, cosa: null, fn: new Map() };
export function prendiIntento(id) {
  const c = intento.id === id ? intento.cosa : null;
  intento.id = intento.cosa = null;
  return c;
}
// lo strumento aperto sa fare subito una cosa (Modifica: la firma) senza ripartire: torna la funzione per smettere
export function sapFare(cosa, fn) {
  intento.fn.set(cosa, fn);
  return () => intento.fn.get(cosa) === fn && intento.fn.delete(cosa);
}

const inVisualizza = () => !Stato.strumento && !!document.querySelector('.sl-vedi');
// il documento è quello aperto (non un PDF di passaggio, come il bilancio impaginato)
const suDocumento = () => Flow.active() && (Stato.strumento ? takesPdf(Stato.strumento) : inVisualizza());
// dopo una versione nuova: lo strumento riparte sulla versione nuova (Visualizza si ridisegna)
function riparti() {
  if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, sessionFiles(Stato.strumento));
  else if (inVisualizza()) carica('SpazioLavoro').then(m => m.SpazioLavoro.vedi());
}
const applicaPrima = async () => !(Stato.strumento && dirty()) || applyPending(null);
async function annullaA(i) {
  if (!docAttivo.S || i < 0) return;
  await Flow.resumeVersion(i);
}

/* ---------- gli strumenti che si aprono su una pagina ---------- */
export function apriSu(id, n, N, cosa = null) {
  if (id === Stato.strumento) {
    const V = Moduli.Viewer?.current;
    if (V?.el?.isConnected) V.go(n);
    intento.fn.get(cosa)?.();
    return;
  }
  vediPagina(n);
  // le pagine scelte valgono per gli strumenti che lavorano su un intervallo (OCR, Pagine, Numeri…)
  if (N > 1) Scelte.metti([n], N);
  intento.id = cosa ? id : null;
  intento.cosa = cosa;
  Flow.go(id);
}

/* uno strumento sul documento intero con una cosa da fare appena aperto ({ fai, … }): «oscura codici fiscali» */
export function apriCon(id, cosa) {
  if (id === Stato.strumento && intento.fn.has(cosa.fai)) return intento.fn.get(cosa.fai)(cosa);
  intento.id = id;
  intento.cosa = cosa;
  return Flow.go(id);
}

/* ---------- la pagina come immagine negli appunti (Word, chat, email) ---------- */
export function copiaImmagine(pdfjsDi, n, rot = 0) {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    toast('Questo browser non permette di copiare immagini: prova con Chrome o Edge', 'error');
    return;
  }
  // la promessa va data subito, mentre il clic vale ancora come gesto (Safari)
  const png = Promise.resolve(pdfjsDi())
    .then(pdfjs => renderPageCanvas(pdfjs, n, 150))
    .then(
      ({ canvas: c }) =>
        new Promise(ok => {
          if (rot % 360) {
            const g = h('canvas', { width: rot % 180 ? c.height : c.width, height: rot % 180 ? c.width : c.height }),
              x = g.getContext('2d');
            x.translate(g.width / 2, g.height / 2);
            x.rotate((rot * Math.PI) / 180);
            x.drawImage(c, -c.width / 2, -c.height / 2);
            c = g;
          }
          c.toBlob(ok, 'image/png');
        }),
    );
  navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(
    () => toast('Pagina copiata come immagine: incollala in Word, in una chat o in un’email'),
    () => toast('Il browser non ha permesso di copiare l’immagine', 'error'),
  );
}

/* ---------- le azioni sul documento aperto, per una pagina (dai visori degli strumenti) ---------- */
export function azioniDocumento(n, doc) {
  const rapida = k => () => Flow.pageAction(k, n);
  return {
    ruota: d => rapida(d > 0 ? 'rotr' : 'rotl')(),
    duplica: rapida('dup'),
    bianca: rapida('blank'),
    elimina: rapida('del'),
    async estrai() {
      if (!(await applicaPrima())) return;
      const v = cur(),
        bytes = await withBusy('Estrazione della pagina…', () => pdfWithPages(v.bytes, [n - 1]));
      if (bytes) showExtracted({ base: stripExt(v.name), positions: [n], extracted: bytes });
    },
    async stampa() {
      if (!(await applicaPrima())) return;
      const v = cur(),
        bytes = await withBusy('Preparo la stampa…', () => pdfWithPages(v.bytes, [n - 1]));
      if (bytes) stampa({ bytes, name: v.name });
    },
    immagine: () =>
      copiaImmagine(async () => {
        // con modifiche in sospeso (Modifica, Oscura…) la pagina si copia com'è dopo averle applicate
        if (Stato.strumento && dirty()) {
          await applyPending(null);
          return (await openPdf(Flow.fileAperto(cur().bytes, 'pagina.pdf'))).pdfjs;
        }
        return doc.pdfjs;
      }, n),
  };
}

/* ---------- il menu ---------- */
const TELEFONO = matchMedia('(pointer: coarse) and (max-width: 760px)');
let aperto = null;
function chiudi() {
  aperto?.();
  aperto = null;
}
/* p: { n, N, doc (visore) oppure azioni (Pagine), quante (pagine selezionate su cui agisce) } */
export function menuPagina(p, x, y) {
  chiudi();
  const doc = suDocumento();
  const A = p.azioni || (doc ? azioniDocumento(p.n, p.doc) : { immagine: () => copiaImmagine(() => p.doc.pdfjs, p.n) });
  const tante = (p.quante || 1) > 1,
    k = t => (p.azioni && !IS_TOUCH ? t : null); // le scorciatoie da tastiera valgono fra le pagine (Pagine)
  const voce = (icn, label, tasti, f, { on = true, danger = false } = {}) =>
    h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        class: 'ed-cm-i',
        // al tocco voci alte un dito (44 px)
        style: { color: danger ? 'var(--danger)' : null, minHeight: IS_TOUCH ? '44px' : null },
        disabled: !on,
        onclick: () => {
          chiudi();
          f();
        },
      },
      ic(icn, 16),
      h('span', { style: { flex: '1', textAlign: 'left' } }, label),
      tasti ? h('kbd', { style: { font: '500 11px/1 var(--font)', color: 'var(--muted)', background: 'none', border: '0', padding: '0' } }, tasti) : null,
    );
  const qui = (id, label, icn, cosa = null) =>
    id === Stato.strumento && !cosa ? null : voce(icn || TOOLS[id].icon, label, null, () => apriSu(id, p.n, p.N, cosa));
  const voci = [
    h(
      'div',
      { style: { padding: '6px 10px 4px', color: 'var(--muted)', font: '600 12px/16px var(--font)' } },
      tante ? `${plural(p.quante, 'pagina selezionata', 'pagine selezionate')}` : p.N > 1 ? `Pagina ${p.n} di ${p.N}` : 'Pagina',
    ),
    A.ruota ? voce('rotate', 'Ruota a destra', k('R'), () => A.ruota(90)) : null,
    A.ruota ? voce('rotl', 'Ruota a sinistra', k('Maiusc+R'), () => A.ruota(-90)) : null,
    A.sposta && p.n > 1 ? voce('left', 'Sposta all’inizio', null, () => A.sposta(-1)) : null,
    A.sposta && p.n < p.N ? voce('right', 'Sposta in fondo', null, () => A.sposta(1)) : null,
    A.duplica ? voce('copy', tante ? 'Duplica le pagine' : 'Duplica', null, A.duplica) : null,
    A.bianca && !tante ? voce('blank', 'Pagina bianca dopo', null, A.bianca) : null,
    A.elimina ? voce('trash', tante ? 'Elimina le pagine' : 'Elimina', k('Canc'), A.elimina, { on: p.N > (p.quante || 1), danger: true }) : null,
    h('hr'),
    A.estrai ? voce('extract', 'Estrai in un PDF a sé', null, A.estrai) : null,
    A.stampa ? voce('print', tante ? 'Stampa le pagine' : 'Stampa la pagina', null, A.stampa) : null,
    A.immagine && !tante ? voce('image', 'Copia come immagine', null, A.immagine) : null,
    ...(doc && !tante
      ? [
          h('hr'),
          qui('modifica', 'Modifica il testo qui', 'textedit'),
          qui('modifica', 'Firma qui', 'sign', 'firma'),
          qui('oscura', 'Oscura dati qui'),
          qui('ocr', 'Rendi ricercabile (OCR)'),
          p.azioni ? null : qui('ordina', 'Mostra fra le pagine'),
        ]
      : []),
  ].filter(Boolean);
  // niente separatori in cima, in fondo o doppi
  const pulite = voci.filter((v, i) => v.tagName !== 'HR' || (i > 1 && voci[i - 1].tagName !== 'HR' && i < voci.length - 1));
  const m = h(
    'div',
    { class: 'rpop ed-cm-pop', role: 'menu', tabindex: '-1', style: { outline: '0' }, 'aria-label': 'Azioni sulla pagina' },
    h('div', { class: 'ed-cm' }, pulite),
  );
  const sotto = document.elementFromPoint(x, y),
    era = sotto?.getBoundingClientRect();
  // al telefono il menu sale dal basso, a tutta larghezza, sopra un velo: voci grandi, raggiungibili col pollice
  const foglio = TELEFONO.matches,
    velo = foglio ? h('div', { class: 'ed-cm-velo', onclick: () => chiudi() }) : null;
  if (foglio) {
    m.classList.add('foglio');
    document.body.append(velo);
  }
  document.body.append(m);
  if (!foglio) {
    // sul computer i menu sono ingranditi (zoom 1.1): la posizione si divide per lo zoom, così l'angolo resta sul puntatore
    const r = m.getBoundingClientRect(),
      z = parseFloat(getComputedStyle(m).zoom) || 1;
    m.style.left = Math.max(8, Math.min(x + 2, innerWidth - r.width - 8)) / z + 'px';
    m.style.top = Math.max(8, y + 2 + r.height > innerHeight - 8 ? y - r.height - 2 : y + 2) / z + 'px';
  }
  // il fuoco sul menu (le frecce scorrono le voci, Esc chiude), non su una voce: niente voce evidenziata col mouse
  m.focus({ preventScroll: true });
  // (il velo chiude al clic, non alla pressione: il tocco non deve arrivare a ciò che c'è sotto)
  const fuori = e => {
    if (!m.contains(e.target) && e.target !== velo) chiudi();
  };
  // scorrere la pagina chiude il menu; scorrere le voci del menu (al telefono, se non ci stanno) no
  // (l'avviso di uno scorrimento già finito può arrivare a menu aperto: conta solo se si muove ciò che c'è sotto il puntatore)
  const scorre = e => {
    if (m.contains(e.target)) return;
    const r = sotto?.isConnected && sotto.getBoundingClientRect();
    if (!r || Math.abs(r.top - era.top) + Math.abs(r.left - era.left) > 3) chiudi();
  };
  const tasti = e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      chiudi();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const b = [...m.querySelectorAll('button:not(:disabled)')],
      i = b.indexOf(document.activeElement);
    b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus();
  };
  setTimeout(() => {
    if (!m.isConnected) return;
    addEventListener('pointerdown', fuori, true);
    addEventListener('scroll', scorre, { capture: true, passive: true });
    addEventListener('resize', chiudi, { once: true });
  }, 0);
  m.addEventListener('keydown', tasti);
  aperto = () => {
    m.remove();
    velo?.remove();
    removeEventListener('pointerdown', fuori, true);
    removeEventListener('scroll', scorre, true);
    removeEventListener('resize', chiudi);
  };
  siApre(chiudi, () => m.isConnected);
}

/* ---------- tasto destro e pressione lunga su un elemento con delle pagine ----------
   trova(ev) dice di quale pagina si tratta ({ n, N, doc | azioni, quante }) o null (resta il menu del browser).
   Al tocco: tenendo premuto mezzo secondo senza muoversi, come il tasto destro. Chi ha già un uso del tasto destro sullo
   stesso punto (Modifica: la parola) lo fa prima e chiama preventDefault: allora qui non si apre nulla.
   tocco: false per chi usa già la pressione lunga (Pagine: tenere premuto sposta la pagina; lasciandola ferma, il menu). */
export function suPagine(el, trova, { tocco = true } = {}) {
  let press = null,
    finto = 0;
  const ferma = () => {
    clearTimeout(press?.t);
    press = null;
  };
  // Android manda anche il suo tasto destro dopo la pressione lunga: se il menu è già partito da qui, si ignora
  el.addEventListener(
    'contextmenu',
    ev => {
      if (ev.isTrusted && Date.now() - finto < 1500) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true,
  );
  el.addEventListener('contextmenu', ev => {
    ferma();
    if (ev.defaultPrevented || Incolla.scrivendo(ev.target) || (!tocco && ev.pointerType === 'touch')) return;
    const p = trova(ev);
    if (!p) return;
    ev.preventDefault();
    // dalla tastiera (tasto Menu, Maiusc+F10) il punto è 0,0: il menu si apre al centro di ciò che ha il fuoco
    const r = !ev.clientX && !ev.clientY ? ev.target.getBoundingClientRect() : null;
    menuPagina(p, r ? r.left + r.width / 2 : ev.clientX, r ? r.top + Math.min(r.height / 2, 120) : ev.clientY);
  });
  if (!tocco) return;
  el.addEventListener('pointerdown', ev => {
    ferma();
    if (ev.pointerType !== 'touch' || Incolla.scrivendo(ev.target)) return;
    const { clientX: x, clientY: y, target } = ev;
    press = {
      x,
      y,
      t: setTimeout(() => {
        press = null;
        finto = Date.now();
        try {
          navigator.vibrate?.(10);
        } catch {}
        // come il tasto destro di Android: un evento «al tocco», così chi tiene già la pressione lunga (Modifica sul testo) lo
        // riconosce e non la conta due volte
        target.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch' }));
      }, 520),
    };
  });
  el.addEventListener(
    'pointermove',
    ev => {
      if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 10) ferma();
    },
    { passive: true },
  );
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, ferma, { passive: true });
}

/* le griglie di schede pagina degli strumenti (OCR, Estrai…): la scheda k-esima è la pagina k del documento doc */
export function suSchede(grid, doc) {
  const pagina = c => (c && c.parentNode === grid ? [...grid.children].indexOf(c) + 1 : 0);
  suPagine(grid, ev => {
    const n = pagina(ev.target.closest?.('.card'));
    return n ? { n, N: doc.numPages, doc } : null;
  });
  // un tasto per le azioni di ogni pagina: al tocco sotto la pagina, come nelle schede di Pagine; col mouse nell'angolo
  // della miniatura, quando ci si passa sopra (menu-pagina.css)
  for (const c of grid.children) {
    const b = iconBtn(
      'more',
      'Azioni sulla pagina',
      ev => {
        ev.stopPropagation();
        const r = ev.currentTarget.getBoundingClientRect();
        menuPagina({ n: pagina(c), N: doc.numPages, doc }, r.left, r.bottom);
      },
      IS_TOUCH ? 'icon-btn' : 'icon-btn card-altro card-altro-t',
    );
    if (IS_TOUCH) c.append(h('div', { class: 'card-acts' }, b));
    else (c.querySelector('.thumb') || c).append(b);
  }
}

/* ---------- file dentro il documento aperto ----------
   Ogni file che può diventare pagine ci diventa: PDF (anche protetti o firmati), immagini, e con il visore universale
   (apri-visore.js) Word, Excel, PowerPoint, testi, fatture elettroniche, bilanci XBRL, XML. Gli altri restano fuori. */
export async function comePagine(files) {
  const pagine = [],
    fuori = [];
  for (const f of files) {
    if (isImage(f) || /\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      pagine.push(f);
      continue;
    }
    let pdf = null;
    try {
      pdf = await (await carica('comePdf')).comePdf(f);
    } catch (e) {
      console.warn('file in pagine', e);
    }
    (pdf ? pagine : fuori).push(pdf || f);
  }
  return { pagine, fuori };
}

// le pagine dei file dopo la pagina «dopo» (0: in cima) del documento aperto: una versione nuova, che si annulla
export async function inserisci(files, dopo, altre = []) {
  if (!docAttivo.S || !(await applicaPrima())) return false;
  const prima = docAttivo.S.cur;
  const res = await withBusy(files.length > 1 ? 'Aggiunta dei file…' : 'Aggiunta del file…', async () => {
    const out = await loadLib(cur().bytes),
      N = out.getPageCount();
    let at = clamp(dopo ?? N, 0, N);
    const da = at;
    for (const f of files) {
      const pdf = isImage(f) ? await imagesToPdfFile([f], stripExt(f.name) + '.pdf') : f;
      const aperto = await openPdf(pdf);
      aperto.pdfjs.destroy?.();
      const src = await loadLib(aperto.bytes);
      for (const pg of await out.copyPages(src, src.getPageIndices())) out.insertPage(at++, pg);
    }
    return { bytes: await saveDoc(out), da, n: at - da, N };
  });
  if (!res) return false;
  const nome = files.length === 1 ? `«${files[0].name}»` : plural(files.length, 'file', 'file');
  const dove = res.da >= res.N ? 'in fondo' : res.da ? `dopo la pagina ${res.da}` : 'in cima';
  push(res.bytes, cur().name, 'ordina', `Aggiunto ${files.length === 1 ? files[0].name : plural(files.length, 'file', 'file')}`);
  vediPagina(res.da + 1);
  riparti();
  setTimeout(
    () =>
      Moduli.SpazioLavoro.annuncia(
        `${plural(res.n, 'pagina aggiunta', 'pagine aggiunte')} ${dove} da ${nome}`,
        [{ t: 'Annulla', f: () => annullaA(prima), icona: 'undo', gia: true }, ...altre.map(([t, f]) => ({ t, f }))],
        9000,
        'plus',
      ),
    60,
  );
  return true;
}

/* un file lasciato o incollato con un documento aperto, dove lo strumento non lo prende da sé:
   lasciato su una pagina (o sulla sua miniatura) entra subito dopo quella pagina; incollato, o lasciato altrove,
   si sceglie: dopo la pagina che stai guardando, in fondo, oppure aperto a parte */
export async function accogli(files, ev, apriNuovo) {
  const V = Moduli.Viewer?.current?.el?.isConnected ? Moduli.Viewer.current : null;
  let su = null;
  if (ev && V) {
    const t = document.elementFromPoint(ev.clientX, ev.clientY);
    const th = t?.closest('.v-th');
    if (th && V.el.contains(th)) su = V.thumbBtns.indexOf(th) + 1;
    else if (t?.closest('.v-page') && V.el.contains(t)) su = V.page;
  }
  const { pagine, fuori } = await comePagine(files);
  const aParte = ['Apri a parte', () => apriNuovo(files)];
  if (!pagine.length || !suDocumento()) {
    toastActions(`${files.length === 1 ? `«${files[0].name}»` : `${files.length} file`}: cosa ne faccio?`, [aParte], 10000, 'plus');
    return true;
  }
  if (fuori.length) toast(`${fuori.map(f => '«' + f.name + '»').join(', ')}: non diventa pagine, resta fuori`);
  if (su) return inserisci(pagine, su);
  const N = cur().pages || V?.doc.numPages || 0,
    dopo = V && V.page < N ? V.page : null;
  const scelte = {
    dopo: dopo ? [`Dopo la pagina ${dopo}`, x => inserisci(pagine, dopo, x)] : null,
    fondo: ['In fondo', x => inserisci(pagine, null, x)],
    parte: aParte,
  };
  // la scelta dell'ultima volta vale ancora (per questa sessione): si fa subito, e l'avviso permette di tornare a chiedere
  const g = scelte[ricordo()] || (ricordo() === 'dopo' && scelte.fondo);
  if (g) {
    const ancora = ['Chiedimelo di nuovo', () => ricordo(null)];
    g[1]([ancora]);
    if (g === aParte) setTimeout(() => toastActions('Aperto a parte, come l’ultima volta', [ancora], 7000, 'plus'), 120);
    return true;
  }
  const voci = Object.entries(scelte)
    .filter(([, v]) => v)
    .map(([k, [l, f]]) => [
      l,
      () => {
        ricordo(k);
        f();
      },
    ]);
  toastActions(`${pagine.length === 1 ? `«${pagine[0].name}»` : `${pagine.length} file`}: dove lo metto?`, voci, 12000, 'plus');
  return true;
}
// dove vanno i file incollati fuori da una pagina: l'ultima scelta, finché la scheda del browser resta aperta
function ricordo(v) {
  try {
    if (v === undefined) return sessionStorage.getItem('f360-incolla-dove');
    v ? sessionStorage.setItem('f360-incolla-dove', v) : sessionStorage.removeItem('f360-incolla-dove');
  } catch {}
  return null;
}

export const MenuPagina = { menuPagina, suPagine, suSchede, apriSu, copiaImmagine, comePagine, inserisci, accogli, prendiIntento, sapFare, apriCon };
