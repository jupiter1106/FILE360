import { affianca } from './app/affiancati.js';
import { confirmDlg, openPdf, say, storiaModifiche, workspace } from './app/attrezzi-pdf.js';
import { Moduli, carica, copyText, download, isImage, isPdf, plural, siApre, stripExt, toast, toastActions } from './app/avvio.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { imagesToPdfFile } from './app/immagini.js';
import { Busy, withBusy } from './app/lavori.js';
import { onLeave } from './app/navigazione.js';
import { Viewer } from './app/visore.js';
import { creaFonti } from './raccogli/bibliografia.js';
import { creaFoglio } from './raccogli/foglio.js';
import { fonte, haCitazione, voce } from './raccogli/fonti.js';
import { compatta, creaLettura, frasi, griglia, testo } from './raccogli/lettura.js';
import { Memoria, impronta } from './raccogli/memoria.js';
import { creaOrdine } from './raccogli/ordine.js';
import { creaPagina, riquadri } from './raccogli/pagina.js';
import { creaPannello, scegliFrasi } from './raccogli/pannello.js';
import { COLORI, blocchiDi, colRichiamo, intere } from './raccogli/parti.js';
import { creaRipasso, perAnki } from './raccogli/ripassa.js';
import { lettoreScansioni } from './raccogli/scansioni.js';
import { cercaFrasi, semplice } from './raccogli/trova.js';
import { creaUscite, daImmagine, giaEvidenziate, ritaglio } from './raccogli/uscite.js';
import STILE_DEL_MODULO from './stile/moduli/raccogli.css';
aggiungiStile(STILE_DEL_MODULO, 'raccogli');
/* =====================================================================
   Evidenzia e raccogli: si evidenzia un documento di qualunque formato (parole, capoversi, tabelle, figure, riquadri) e accanto
   si forma un documento nuovo con le sole cose evidenziate, da scrivere e cambiare come in Word mentre lo si guarda. Il foglio
   si può nascondere e aprire alla fine. Ogni parte sa da che pagina viene. In più: più file insieme, frasi cercate, dati
   proposti, ripasso con le parole coperte, citazioni e bibliografia. Tutto sul dispositivo, niente intelligenza artificiale.
   S.it sono le parti raccolte (raccogli/parti.js), il foglio è la verità di ciò che c'è scritto (raccogli/foglio.js).
   ===================================================================== */
const CHIAVE_COLORI = 'file360.raccogli.colori',
  CHIAVE_OPZ = 'file360.raccogli.scelte';
const segnaScelta = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};
const sceltaSegnata = k => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};
const semplicissimo = s => String(s).replace(/\s+/g, ' ').trim();

// qualunque file → un PDF aperto (Word, Excel, PowerPoint, testi, fatture… li converte il visore universale)
async function comeDocumento(f) {
  let pdf = f;
  if (!isPdf(f)) {
    if (!isImage(f)) pdf = await (await carica('comePdf')).comePdf(f);
    if (!pdf) throw new Error(`«${f.name}» non si può aprire qui: prova a salvarlo come PDF, Word (.docx), Excel (.xlsx) o PowerPoint (.pptx).`);
    if (isImage(pdf)) pdf = await imagesToPdfFile([pdf], stripExt(f.name) + '.pdf');
  }
  return openPdf(pdf);
}

export async function startRaccogli(stage, files) {
  const scelte = sceltaSegnata(CHIAVE_OPZ) || {},
    nomiSuoi = sceltaSegnata(CHIAVE_COLORI);
  const S = {
    docs: [], // { id, nome, fp, doc, L, scan, cit, pagina }
    d: 0,
    it: [],
    seq: 0,
    colore: 0,
    modo: '',
    lampo: 0,
    vedo: scelte.vedo !== false,
    opz: { ordine: 'testo', titoli: true, fonti: true, bordi: true, tagli: true, note: true, citate: true, scritte: false, modo: 'pagina', ...scelte.opz },
    nomi: COLORI.map((c, i) => nomiSuoi?.[i] || c.nome),
    messi: {}, // titoli messi da soli: chiave → testo
    tolti: [], // titoli cancellati dalla persona
    riscritti: {},
    biblio: {},
    ripasso: { parole: {}, voti: {}, carte: [] },
  };
  const figure = new Map();
  let vivo = true,
    seqDoc = 0,
    viewer = null;
  const D = (id = S.d) => S.docs.find(d => d.id === id);
  const modello = (p, d = S.d) => D(d)?.L?.pronta(p);

  /* ---------- i file ---------- */
  async function apriFile(f) {
    const doc = await comeDocumento(f),
      fp = await impronta(doc.bytes),
      scan = lettoreScansioni(doc, () => viewer?.page),
      L = creaLettura(doc, {
        leggiScansione: p => scan.leggi(p),
        cresciuta: p => {
          allinea(L, p, true);
          if (D()?.L !== L || viewer?.page !== p) return;
          pagina?.riletta();
          consigli();
        },
      });
    // un file già in questa raccolta (ripresa dopo giorni) torna al suo posto
    const d = S.docs.find(x => x.fp === fp && !x.doc) || { id: ++seqDoc, cit: {} };
    Object.assign(d, { nome: stripExt(f.name || doc.name), fp, doc, L, scan, fonti: creaFonti(L, doc.numPages), suo: f._aperto !== doc.bytes });
    if (!S.docs.includes(d)) S.docs.push(d);
    return d;
  }
  // un PDF si apre senza aspettare il codice degli altri strumenti; gli altri formati passano prima dalla conversione
  const soloPdf = l => ({ apre: l.every(f => /\.pdf$/i.test(f.name)) });
  const primo = await withBusy(
    files.length > 1 ? 'Apertura dei documenti…' : 'Apertura del documento…',
    async () => {
      const falliti = [];
      for (const [i, f] of files.entries()) {
        if (files.length > 1) Busy.set(i / files.length, f.name);
        try {
          await apriFile(f);
        } catch (e) {
          if (files.length === 1) throw e;
          console.warn(e);
          falliti.push(f.name);
        }
      }
      if (falliti.length && S.docs.length) toast(`Non sono riuscito ad aprire: ${falliti.join(', ')}`, 'error');
      if (!S.docs.length) throw new Error('Nessuno di questi file si può aprire qui.');
      return S.docs[0];
    },
    soloPdf(files),
  );
  if (!primo) throw withBusy.last || new Error('Impossibile aprire il file');
  S.d = primo.id;

  /* ---------- la pagina da evidenziare ---------- */
  const palette = h('div', { class: 'rg-penne', role: 'group', 'aria-label': 'Colore con cui evidenziare' });
  const bottone = (icona, nome, titolo, fai) =>
    h('button', { type: 'button', class: 'rg-bt', title: titolo, 'aria-label': titolo, onclick: fai }, ic(icona, 18), h('span', {}, nome));
  const bRitaglia = bottone('crop', 'Ritaglia', 'Ritaglia: disegna un riquadro sulla pagina, resta com’è', () => modo(S.modo ? '' : 'ritaglio'));
  const bPagina = bottone('file', 'Pagina', 'Pagina: raccoglila tutta come immagine', () => {
    modo('');
    const m = { w: viewer.vw, h: viewer.vh };
    ritaglia(viewer.page, [0, 0, m.w, m.h], `Pagina ${viewer.page}`);
  });
  const bCerca = bottone('search', 'Cerca', 'Cerca: raccogli tutte le frasi con una parola', () => apriLato(() => pannello.cercaQui()));
  const attrezzi = h('div', { class: 'rg-attrezzi' }, bRitaglia, bPagina, bCerca);
  const penne = () =>
    palette.replaceChildren(
      ...COLORI.map((c, i) =>
        h(
          'button',
          {
            type: 'button',
            class: 'rg-penna',
            title: `Evidenzia con «${S.nomi[i]}»`,
            'aria-pressed': String(S.colore === i),
            style: { '--c': c.tinta },
            onclick: () => {
              S.colore = i;
              modo('');
              penne();
            },
          },
          h('i', { class: 'rg-pt', 'aria-hidden': 'true' }),
          h('span', {}, S.nomi[i]),
        ),
      ),
    );
  viewer = new Viewer(primo.doc, { tools: [palette, attrezzi], onOverlay: () => pagina?.disegna(), onChange: p => arriva(p), fit: 'width', menu: false });
  const guida = h('div', { class: 'rg-guida', role: 'status' });
  viewer.scroll.before(guida);
  let guidaDetta = '';
  function diGuida(t, occupato = false) {
    if (t === guidaDetta) return;
    guidaDetta = t;
    guida.hidden = !t;
    guida.replaceChildren(h('p', {}, occupato ? h('span', { class: 'spinner' }) : '', t));
  }
  const alTocco = matchMedia('(pointer: coarse)').matches;
  function consigli() {
    const p = viewer.page,
      m = modello(p);
    if (S.modo) return diGuida('Disegna un riquadro intorno a ciò che ti serve.');
    if (!m) return;
    if (!m.parole.length && !m.blocchi.length) return diGuida('In questa pagina non ci sono parole da evidenziare: usa «Ritaglia» o «Pagina».');
    if (m.cresce) return diGuida('Il testo si può già evidenziare. Leggo anche le scritte nelle foto.', true);
    if (S.it.length) return diGuida('');
    diGuida(
      alTocco
        ? 'Tocca un paragrafo, una tabella o una figura. Per poche parole tieni premuto e trascina.'
        : 'Clicca un paragrafo, una tabella o una figura. Per poche parole, trascina.',
    );
  }
  function modo(v) {
    S.modo = v;
    bRitaglia.setAttribute('aria-pressed', String(v === 'ritaglio'));
    pagina.annulla();
    if (v) main.guarda('pagina');
    consigli();
  }
  let attesaDopo = 0;
  async function arriva(p) {
    const d = D();
    if (!pagina || d.leggo === p) return;
    if (modello(p)) return void (consigli(), pagina.disegna(), prepara(d, p + 1));
    d.leggo = p;
    const lenta = setTimeout(
      () => vivo && d === D() && viewer.page === p && diGuida('Leggo la pagina: se è una scansione può volerci qualche secondo.', true),
      500,
    );
    try {
      await d.L.pagina(p);
      allinea(d.L, p);
    } catch (e) {
      console.warn('raccogli: pagina ' + p, e);
      if (vivo) diGuida('Non riesco a leggere le parole di questa pagina: puoi usare «Ritaglia».');
      return;
    } finally {
      clearTimeout(lenta);
      if (d.leggo === p) d.leggo = 0;
    }
    if (!vivo || d !== D() || viewer.page !== p) return;
    pagina.disegna();
    guidaDetta === '' || (guidaDetta = ' ');
    consigli();
    prepara(d, p + 1);
  }
  // la pagina dopo è già pronta quando si gira pagina, anche nelle scansioni; restando qui anche la seconda, per le pagine molto fitte
  function prepara(d, p, quante = 2) {
    clearTimeout(attesaDopo);
    if (p > d.doc.numPages || !quante) return;
    if (d.L.pronta(p) && !d.L.pronta(p).cresce) return prepara(d, p + 1, quante - 1);
    const qui = viewer.page,
      resta = () => vivo && !document.hidden && d === D() && viewer.page === qui;
    attesaDopo = setTimeout(async () => {
      if (!resta()) return;
      await d.L.completa(p).catch(() => {});
      main.dataset.pronta = p;
      if (resta()) prepara(d, p + 1, quante - 1);
    }, 400);
  }

  /* ---------- il foglio ---------- */
  const foglio = creaFoglio({
    figure,
    colore: () => S.colore,
    vai: id => vai(+id),
    cambia: {
      prima: () => storia.prima(),
      dopo: () => (foglio.vesti(), scritto()),
      scritto: () => {
        clearTimeout(attesaScritto);
        attesaScritto = setTimeout(scritto, 350);
      },
      annulla: () => (chiudiScritto(), storia.undo()),
      ripeti: () => (chiudiScritto(), storia.redo()),
    },
    async quandoIncolla(file, dopo) {
      const f = await daImmagine(file).catch(() => null);
      if (!f) return toast('Questa immagine non si apre', 'error');
      const id = nuovaFigura(f);
      storia.prima();
      dopo.after(h('figure', {}, h('img', { 'data-img': id, alt: 'Immagine aggiunta' })), h('p', {}, h('br')));
      foglio.vesti();
      scritto();
    },
  });
  let attesaScritto = 0;
  const nuovaFigura = f => {
    let n = figure.size + 1;
    while (figure.has('i' + n)) n++;
    figure.set('i' + n, f);
    return 'i' + n;
  };
  const ordine = creaOrdine({ S, foglio });
  const { nodi } = ordine;
  const titoloFoglio = () => foglio.el.querySelector(':scope > [data-titolo]');
  const nuovoFoglio = () => {
    const t = S.docs.length > 1 ? 'I miei appunti' : `Da «${primo.nome}»`;
    foglio.metti('');
    foglio.el.replaceChildren(h('h1', { 'data-titolo': '1' }, t), h('p', {}, h('br')));
  };
  const nome = () => semplicissimo(titoloFoglio()?.textContent || '').replace(/^Da «(.+)»$/, '$1 - raccolta') || primo.nome + ' - raccolta';

  /* ---------- annulla e ripeti ---------- */
  const storia = storiaModifiche({
    get: () => ({ it: S.it, html: foglio.html(), messi: S.messi, tolti: S.tolti, riscritti: S.riscritti, biblio: S.biblio }),
    set: s => {
      const y = scorri.scrollTop;
      Object.assign(S, { it: s.it, messi: s.messi, tolti: s.tolti, riscritti: s.riscritti, biblio: s.biblio });
      foglio.metti(s.html);
      scorri.scrollTop = y;
      aggiorna();
    },
    cosa: 'foglio',
  });
  // ciò che si è scritto nel foglio diventa un passo da annullare, e le parti cancellate lì spariscono anche dalla pagina
  function scritto() {
    clearTimeout(attesaScritto);
    attesaScritto = 0;
    if (!vivo) return;
    const ci = new Set([...foglio.el.querySelectorAll('[data-id]')].map(n => n.dataset.id));
    const via = S.it.filter(x => !ci.has(String(x.id)));
    via.forEach(rinuncia);
    if (via.length) S.it = S.it.filter(x => ci.has(String(x.id)));
    for (const x of S.it) if (x.nota && !S.it.some(y => y.id === x.nota)) delete x.nota; // rimasta senza la sua frase: è una parte come le altre
    for (const k of Object.keys(S.messi))
      if (k !== 'biblio' && !foglio.el.querySelector(`[data-t="${CSS.escape(k)}"]`)) {
        S.tolti.push(k);
        delete S.messi[k];
      }
    storia.registra();
    aggiorna();
  }
  const chiudiScritto = () => attesaScritto && scritto();

  /* ---------- le etichette delle pagine ---------- */
  const corto = t => (t.length > 26 ? t.slice(0, 24).trim() + '…' : t);
  const etichetta = x => {
    const d = D(x.d);
    return fonte(
      d?.cit,
      x.pz.map(z => z.p),
      S.opz.modo,
      S.docs.length > 1 ? corto(d?.nome || '') : '',
    );
  };
  const nuovaFonte = x => h('span', { class: 'rg-fonte', 'data-f': String(x.id), 'data-c': String(x.c) }, etichetta(x));
  function appendiFonte(x, blocchi) {
    if (x.nota) return; // la pagina è già scritta accanto alla frase
    const u = blocchi.at(-1);
    (/^(UL|OL)$/.test(u.tagName) ? u.lastElementChild : u).append(' ', nuovaFonte(x));
  }
  function etichette() {
    const per = new Map(S.it.map(x => [String(x.id), x]));
    for (const f of foglio.el.querySelectorAll('.rg-fonte')) {
      const x = per.get(f.dataset.f);
      if (!x) continue;
      const t = etichetta(x);
      if (f.textContent !== t) f.textContent = t;
      f.dataset.c = x.c;
      for (const n of nodi(x.id)) n.dataset.c = x.c;
    }
    for (const x of S.it) if (x.nota) for (const n of nodi(x.id)) n.dataset.c = x.c;
    bibliografia();
  }
  // in fondo, le fonti citate: una voce per file, in ordine alfabetico; quelle riscritte a mano restano
  function bibliografia() {
    const usati = S.opz.modo === 'pagina' ? [] : S.docs.filter(d => haCitazione(d.cit) && S.it.some(x => x.d === d.id));
    const voci = usati.map(d => ({ d, t: voce(d.cit) })).sort((a, b) => a.t.localeCompare(b.t, 'it'));
    const trova = q => foglio.el.querySelector(q);
    for (const n of foglio.el.querySelectorAll(':scope > [data-bib]'))
      if (!voci.some(v => String(v.d.id) === n.dataset.bib) && n.textContent === S.biblio[n.dataset.bib]) n.remove();
    if (!voci.length) {
      const t = trova(':scope > [data-t="biblio"]');
      if (t && !trova(':scope > [data-bib]')) t.remove();
      return;
    }
    let t = trova(':scope > [data-t="biblio"]');
    if (!t) {
      if (S.biblio.titolo) return; // tolta dalla persona
      foglio.el.append((t = h('h2', { 'data-t': 'biblio' }, 'Bibliografia')));
      S.biblio.titolo = 1;
    }
    let dopo = t;
    for (const v of voci) {
      let n = trova(`:scope > [data-bib="${v.d.id}"]`);
      if (!n) n = h('p', { 'data-bib': String(v.d.id) }, v.t);
      else if (n.textContent === S.biblio[v.d.id]) n.textContent = v.t;
      S.biblio[v.d.id] = v.t;
      dopo.after(n);
      dopo = n;
    }
  }

  /* ---------- raccogliere ---------- */
  const scrittoDi = x =>
    compatta(
      nodi(x.id)
        .map(n => {
          const c = n.cloneNode(true);
          c.querySelectorAll('.rg-fonte').forEach(f => f.remove());
          return c.textContent;
        })
        .join(''),
    );
  const toccata = x => x.t0 != null && nodi(x.id).length > 0 && scrittoDi(x) !== x.t0;
  // dove sta un riquadro fra le parole della pagina, per metterlo al posto giusto
  function postoDi(m, q) {
    if (!m) return q[1] / 1e4;
    const b = m.blocchi.find(b => b.a != null && Math.min(b.q[2], q[2]) - Math.max(b.q[0], q[0]) > 4 && (b.q[1] + b.q[3]) / 2 > q[1]);
    return (b ? b.a : m.parole.length) - 0.5 + q[1] / 1e5;
  }
  const segnaBlocchi = (x, blocchi) => blocchi.forEach(b => Object.assign(b.dataset, { id: x.id, c: x.c, ...(x.nota && { nota: '' }) }));
  function nuova(x, blocchi, { muta = false, eredita = [] } = {}) {
    x.id = ++S.seq;
    for (const y of eredita) Object.assign(y, { nota: x.id, c: x.c });
    S.it.push(x);
    segnaBlocchi(x, blocchi);
    ordine.metti(x, blocchi);
    x.t0 = scrittoDi(x);
    appendiFonte(x, blocchi);
    foglio.vesti();
    sezione(x);
    noteDi(x);
    fontiDi(x);
    if (muta) return;
    storia.registra();
    aggiorna();
    mostraNelFoglio(x.id, blocchi);
    say(x.k === 'r' ? 'Immagine raccolta' : 'Testo raccolto');
  }
  // le note a piè di pagina richiamate nella parte arrivano subito sotto, ognuna come una parte sua (si toglie da sola, se non serve)
  function noteDi(x) {
    if (!S.opz.note || x.k !== 't' || x.nota) return;
    for (const q of x.pz)
      for (const n of modello(q.p, x.d)?.note || []) {
        if (n.di < q.a || n.di > q.z) continue;
        if (S.it.some(y => y.k === 't' && y.d === x.d && y.pz.some(r => r.p === q.p && r.a <= n.z && r.z >= n.a))) continue;
        const m = modello(q.p, x.d),
          y = { d: x.d, c: x.c, k: 't', nota: x.id, pz: [{ p: q.p, a: n.a, z: n.z, qs: riquadri(m, n.a, n.z) }], pos: [q.p, n.di + 0.5] };
        nuova(
          y,
          blocchiDi(y, () => m, { tagli: false }),
          { muta: true },
        );
      }
  }
  /* la bibliografia e le note finali: la voce richiamata (un numero, oppure autore e anno) arriva sotto la frase che la cita. L'elenco
     sta in fondo al documento e si legge una volta sola: le voci arrivano un attimo dopo, nello stesso passo da annullare */
  const TANTE = 10; // oltre, si chiede
  let filaFonti = Promise.resolve();
  const chiaveFonte = v => `${v.pz[0].p}:${v.pz[0].a}`;
  // una fonte tolta dalla persona non torna da sola
  function rinuncia(y) {
    const x = y.fonte && S.it.find(x => x.id === y.nota);
    if (x) (x.senza ||= []).push(chiaveFonte(y));
  }
  function fontiDi(x, tutte = false) {
    if ((!S.opz.citate && !tutte) || x.k !== 't' || x.nota) return;
    filaFonti = filaFonti.then(() => cercaFonti(x, tutte)).catch(e => console.warn('raccogli: fonti', e));
  }
  async function cercaFonti(x, tutte) {
    const d = D(x.d),
      trovate = [];
    for (const q of x.pz) {
      const m = await d?.L?.pagina(q.p).catch(() => null);
      if (!vivo || !m?.parole[q.z] || !S.it.includes(x)) return;
      for (const r of await d.fonti.citate(m, q.a, q.z)) trovate.push({ p: q.p, ...r });
    }
    if (!vivo || !S.it.includes(x)) return;
    const gia = v => S.it.some(y => y.k === 't' && y.d === x.d && y.pz.some(r => r.p === v.pz[0].p && r.a <= v.pz[0].z && r.z >= v.pz[0].a)),
      nuove = trovate.filter((r, k) => !gia(r.voce) && (tutte || !x.senza?.includes(chiaveFonte(r.voce))) && trovate.findIndex(t => t.voce === r.voce) === k);
    x.fonti = trovate.length;
    if (!nuove.length) return;
    if (nuove.length > TANTE && !tutte) {
      if (S.it.at(-1) === x) toastActions(`Qui si citano ${nuove.length} fonti:`, [['Aggiungile sotto', () => S.it.includes(x) && fontiDi(x, true)]], 8000);
      return;
    }
    nuove.forEach(({ p, i, voce }, k) => {
      const pz = voce.pz.map(z => ({ ...z, qs: riquadri(modello(z.p, x.d), z.a, z.z) })),
        y = { d: x.d, c: x.c, k: 't', nota: x.id, fonte: voce.n || true, pz, pos: [p, i + 0.6 + k / 1000] };
      nuova(
        y,
        blocchiDi(y, q => modello(q, x.d), { tagli: false }),
        { muta: true },
      );
    });
    storia.registra(true);
    aggiorna();
  }
  // le note di una parte che nessuno ha ritoccato: seguono la parte quando cambia colore o se ne va
  const sueNote = x => S.it.filter(y => y.nota === x.id);
  function togliNote(x, quali = () => true) {
    for (const y of sueNote(x).filter(quali)) {
      if (toccata(y)) delete y.nota;
      else {
        nodi(y.id).forEach(n => n.remove());
        S.it = S.it.filter(z => z !== y);
      }
    }
  }
  // il titolo sotto cui sta la parte arriva quando le pagine prima sono lette: si aggiunge da solo un attimo dopo
  async function sezione(x) {
    const d = D(x.d),
      p = x.nota ? x.pos[0] : x.pz[0].p;
    const m = await d.L.pagina(p).catch(() => null);
    if (!m) return;
    const k =
      x.k === 't'
        ? m.parole[x.nota ? Math.floor(x.pos[1]) : x.pz[0].a]?.bl
        : Math.max(
            0,
            m.blocchi.findLastIndex(b => b.a != null && b.a <= x.pos[1]),
          );
    const s = await d.L.titolo(p, k ?? 0).catch(() => null);
    if (!vivo || !s || !S.it.includes(x)) return;
    const b = x.k === 't' && !x.nota && m.blocchi[k];
    x.sez = { ...s, proprio: !!b && b.tipo === 'tit' && compatta(testo(m, b.a, b.z)).startsWith(compatta(s.t).slice(0, 60)) };
    clearTimeout(sezione.t);
    sezione.t = setTimeout(() => {
      if (!vivo) return;
      ordine.titoli();
      storia.registra(true);
      salva();
    }, 60);
  }
  /* le parti raccolte ricordano le parole per numero: se la pagina è stata riletta (testo arrivato prima delle immagini, lavoro
     ripreso con una versione nuova) il numero si ritrova dai riquadri colorati. Con la lettura intera (cresciuta) una parte non ritoccata
     prende anche grassetti, elenchi e note */
  function allinea(L, p, cresciuta = false) {
    const d = S.docs.find(d => d.L === L),
      m = L.pronta(p);
    if (!d || !m) return;
    const tondi = qs => qs.map(q => q.map(Math.round).join()).join(';');
    let rifatte = 0;
    const rifa = x => {
      const miei = nodi(x.id);
      if (!x.pz.every(q => L.pronta(q.p)) || !miei.length || toccata(x) || miei.some(n => n.contains(document.getSelection()?.anchorNode))) return;
      rifai(x, miei);
      rifatte++;
    };
    for (const x of S.it.filter(x => x.k === 't' && x.d === d.id))
      for (const z of x.pz.filter(z => z.p === p)) {
        if (m.parole[z.z] && tondi(riquadri(m, z.a, z.z)) === tondi(z.qs)) {
          if (cresciuta && !x.nota) rifa(x);
          continue;
        }
        const dentro = m.parole.flatMap((w, i) => {
          const cx = (w.q[0] + w.q[2]) / 2,
            cy = (w.q[1] + w.q[3]) / 2;
          return z.qs.some(q => cx >= q[0] && cx <= q[2] && cy >= q[1] && cy <= q[3]) ? [i] : [];
        });
        if (!dentro.length) continue; // le scritte di una foto non ancora letta
        const a = dentro[0],
          f = dentro.at(-1);
        if (f - a + 1 > dentro.length * 1.3 + 2) continue; // lette in un altro ordine: meglio non toccare
        const [, ...altri] = x.pz;
        Object.assign(z, { a, z: f, qs: riquadri(m, a, f) });
        if (!altri.length && !x.nota) x.pos = [p, a];
        rifa(x);
      }
    if (rifatte) aggiorna();
  }
  function prendi(p, a, z, opz = {}) {
    const d = opz.d || S.d,
      m = modello(p, d);
    if (!m) return null;
    [a, z] = intere(m, a, z);
    z = colRichiamo(m, z);
    const c = opz.c ?? S.colore;
    // evidenziare sopra a qualcosa di già evidenziato: le due parti diventano una; se il testo era stato cambiato a mano resta, e si
    // aggiunge solo ciò che manca
    const orfane = [];
    for (const y of S.it.filter(y => y.k === 't' && y.d === d)) {
      const q = y.pz.find(q => q.p === p && q.a <= z && q.z >= a);
      if (!q) continue;
      if (q.a <= a && q.z >= z) {
        if (!opz.muta && !opz.d) menu(y);
        return null;
      }
      if (toccata(y) || y.pz.length > 1) {
        if (a < q.a && z > q.z) {
          prendi(p, a, q.a - 1, { ...opz, muta: true });
          a = q.z + 1;
        } else if (a < q.a) z = q.a - 1;
        else a = q.z + 1;
        continue;
      }
      a = Math.min(a, q.a);
      z = Math.max(z, q.z);
      const note = [];
      for (let n = nodi(y.id).at(-1)?.nextElementSibling; n && !n.matches('[data-id],[data-t],[data-bib]'); n = n.nextElementSibling) note.push(n);
      if (note.length) (opz.note ||= []).push(...note);
      nodi(y.id).forEach(n => n.remove());
      S.it.splice(S.it.indexOf(y), 1);
      orfane.push(...sueNote(y));
    }
    const x = { d, c, k: 't', pz: [{ p, a, z, qs: riquadri(m, a, z) }], pos: [p, a] };
    const blocchi = blocchiDi(x, q => modello(q, d), { tagli: S.opz.tagli });
    if (!blocchi.length) return null;
    nuova(x, blocchi, { ...opz, eredita: orfane });
    if (opz.note?.length)
      nodi(x.id)
        .at(-1)
        .after(...opz.note);
    if (!opz.muta) continua(x);
    return x;
  }
  // una frase che finisce nella pagina dopo: si propone il resto
  async function continua(x) {
    const d = D(x.d),
      { p, z } = x.pz[0],
      m = d.L.pronta(p);
    const ultimo = m.blocchi.findLast(b => (b.tipo === 'par' || b.tipo === 'voce') && !b.v && !m.note.some(n => b.a <= n.z && b.z >= n.a));
    if (p >= d.doc.numPages || !ultimo || ultimo.z !== z || /[.!?:;»”")]$/.test(m.parole[z].t) || m.note.some(n => n.di === z)) return;
    const n = await d.L.pagina(p + 1).catch(() => null),
      b = n?.blocchi.find(b => b.tipo === 'par' && !b.v);
    if (!vivo || !b || !/^[\p{Ll}\d«"(]/u.test(n.parole[b.a].t) || !S.it.includes(x)) return;
    const fine = frasi(n).find(f => f[0] === b.a)?.[1] ?? b.z;
    toastActions(`Il paragrafo continua a pagina ${p + 1}`, [
      [
        'Aggiungi il resto',
        () => {
          if (!S.it.includes(x) || toccata(x)) return void prendi(p + 1, b.a, b.z, { d: x.d });
          storia.prima();
          x.pz.push({ p: p + 1, a: b.a, z: Math.max(fine, b.z), qs: riquadri(n, b.a, b.z) });
          rifai(x, nodi(x.id));
          storia.registra();
          aggiorna();
        },
      ],
    ]);
  }
  async function ritaglia(p, q, nomeImg = 'Ritaglio', did = '', { d = D(), c = S.colore, muta = false } = {}) {
    if (S.modo) modo('');
    let f;
    try {
      f = await ritaglio(d.doc.pdfjs, p, q);
    } catch (e) {
      console.warn(e);
      return toast('Non riesco a ritagliare questo punto della pagina', 'error');
    }
    if (!vivo) return;
    const img = nuovaFigura(f),
      intera = q[2] - q[0] > viewer.vw * 0.97 && q[3] - q[1] > viewer.vh * 0.97;
    const x = { d: d.id, c, k: 'r', nome: did || `${nomeImg}, pagina ${p}`, did, pz: [{ p, q, img }], pos: [p, intera ? -1 : postoDi(d.L.pronta(p), q)] };
    nuova(x, blocchiDi(x), { muta });
    await cercaScritte(x);
    if (!vivo || !S.it.includes(x)) return x;
    if (S.opz.scritte && x.scritte.length) conTesto(x, true, muta);
    if (muta) return x;
    const c1 = fn => () => S.it.includes(x) && fn(x, true),
      tab = nomeImg === 'Ritaglio' ? righeDi(x) : x.tavola,
      agg = !!x.scritte.length && !x.conTesto;
    if (tab || agg)
      toastActions(
        tab ? 'Dentro ci sono righe e colonne:' : 'Nell’immagine c’è del testo:',
        [tab && ['Fanne una tabella', c1(comeTabella)], agg && ['Aggiungi il testo', c1(conTesto)]].filter(Boolean),
        8000,
      );
    return x;
  }
  async function togli(x) {
    chiudiScritto();
    if (toccata(x)) {
      const tieni = await confirmDlg('Hai cambiato questo testo nel documento. Vuoi tenerlo lì, senza l’evidenziatura sulla pagina?', {
        ok: 'Tieni il testo',
        cancel: 'Togli tutto',
      });
      if (tieni) {
        const note = sueNote(x);
        for (const n of [x, ...note].flatMap(y => nodi(y.id))) {
          delete n.dataset.id;
          delete n.dataset.c;
        }
        S.it = S.it.filter(y => !note.includes(y));
        foglio.el.querySelectorAll(`.rg-fonte[data-f="${x.id}"]`).forEach(f => f.replaceWith(`(${f.textContent})`));
      }
    }
    nodi(x.id).forEach(n => n.remove());
    rinuncia(x);
    togliNote(x);
    S.it = S.it.filter(y => y !== x);
    if (x.fonti) for (const y of S.it) if (y.fonti && y.d === x.d) fontiDi(y); // una fonte tolta può servire a un'altra frase
    ordine.titoli();
    storia.registra();
    aggiorna();
    say('Tolta dal documento');
  }
  // un ritaglio con righe e colonne può diventare una tabella vera, e tornare immagine
  const righeDi = x => {
    const m = modello(x.pz[0].p, x.d);
    return (m && griglia(m, x.pz[0].q)) || x.tavola;
  };
  function comeTabella(x, si) {
    chiudiScritto();
    x.righe = si ? righeDi(x) : null;
    const vecchi = nodi(x.id);
    if (vecchi[0]) rifai(x, vecchi);
    storia.registra();
    aggiorna();
    mostraNelFoglio(x.id);
  }
  async function cercaScritte(x) {
    if (x.scritte) return;
    const { p, q } = x.pz[0],
      r = await D(x.d)
        .L.scritteIn(p, q)
        .catch(() => null);
    Object.assign(x, { scritte: r?.testi || [], tavola: r?.tavola || null });
  }
  // il testo che sta dentro l'immagine, in piccolo sotto di lei: si cerca, si copia e si corregge come il resto
  async function conTesto(x, si, muta = false) {
    chiudiScritto();
    await cercaScritte(x);
    if (si && !x.scritte.length) return toast('In questa immagine non c’è testo da aggiungere');
    x.conTesto = si;
    const vecchi = nodi(x.id);
    if (vecchi[0]) rifai(x, vecchi);
    if (muta) return;
    storia.registra();
    aggiorna();
    mostraNelFoglio(x.id);
  }
  function rifai(x, vecchi) {
    const blocchi = blocchiDi(x, q => modello(q, x.d), { tagli: S.opz.tagli });
    segnaBlocchi(x, blocchi);
    vecchi[0].before(...blocchi);
    vecchi.forEach(e => e.remove());
    x.t0 = scrittoDi(x);
    appendiFonte(x, blocchi);
    noteDi(x);
    fontiDi(x);
    foglio.vesti();
  }
  function colora(x, c) {
    chiudiScritto();
    x.c = c;
    for (const y of sueNote(x)) y.c = c;
    if (S.opz.ordine === 'colore') ordine.tutto();
    storia.registra();
    aggiorna();
  }

  /* ---------- il menu di una parte già raccolta ---------- */
  let pop = null,
    daDove = null; // con la tastiera, chiuso il menu, si torna al pulsante da cui si veniva
  const chiudiMenu = () => {
    pop?.remove();
    pop = null;
    document.removeEventListener('pointerdown', fuori, true);
    document.removeEventListener('keydown', esci, true);
  };
  const fuori = e => pop && !pop.contains(e.target) && chiudiMenu();
  const esci = e => {
    if (e.key !== 'Escape' || !pop) return;
    e.stopPropagation();
    chiudiMenu();
    (daDove?.isConnected ? daDove : viewer.scroll).focus({ preventScroll: true });
  };
  // un riquadro di pulsanti accanto a un punto dello schermo: si chiude toccando fuori, con Esc o con «Indietro»
  function apriMenu(nome, bottoni, px, py, cls = '') {
    chiudiMenu();
    daDove = document.activeElement?.closest('.rg-blocco,button');
    pop = h('div', { class: 'rg-menu ' + cls, role: 'group', 'aria-label': nome }, bottoni);
    document.body.append(pop);
    pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, px - pop.offsetWidth / 2)) + 'px';
    pop.style.top = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, py)) + 'px';
    pop.querySelector('button').focus({ preventScroll: true });
    document.addEventListener('keydown', esci, true);
    setTimeout(() => pop && document.addEventListener('pointerdown', fuori, true), 0);
    siApre(chiudiMenu, () => !!pop);
  }
  const azione = (fai, ...k) => h('button', { type: 'button', onclick: () => (chiudiMenu(), fai()) }, ...k);
  function menu(x, e) {
    const r = viewer.overlay.getBoundingClientRect(),
      z = x.pz.find(q => q.p === viewer.page) || x.pz[0],
      q = z.q || z.qs.at(-1);
    apriMenu(
      'Parte raccolta',
      [
        ...COLORI.map((c, i) => {
          const b = azione(() => colora(x, i), h('i', { class: 'rg-pt', style: { '--c': c.tinta } }));
          b.title = S.nomi[i];
          b.setAttribute('aria-label', S.nomi[i]);
          b.setAttribute('aria-pressed', String(x.c === i));
          return b;
        }),
        x.k === 'r' && (x.righe || righeDi(x))
          ? azione(() => comeTabella(x, !x.righe), ic(x.righe ? 'image' : 'table', 17), x.righe ? 'Come immagine' : 'Come tabella')
          : null,
        x.k === 'r' && !x.righe && x.scritte?.length !== 0
          ? azione(() => conTesto(x, !x.conTesto), ic('textedit', 17), x.conTesto ? 'Senza il suo testo' : 'Con il suo testo')
          : null,
        azione(() => vaiFoglio(x.id), ic('textedit', 17), 'Nel documento'),
        azione(() => togli(x), ic('trash', 17), 'Togli'),
      ],
      e?.clientX || r.left + ((q[0] + q[2]) / 2) * viewer.cur,
      (e?.clientY || r.top + q[3] * viewer.cur) + 14,
    );
  }
  // «Scarica» sta anche sopra al foglio: con il pannello chiuso è sempre a portata di mano
  function menuScarica(e) {
    const r = e.currentTarget.getBoundingClientRect();
    apriMenu(
      'Scarica il tuo documento',
      [
        ['word', 'download', 'Scarica in Word'],
        ['pdf', 'download', 'Scarica in PDF'],
        ['stampa', 'print', 'Stampa'],
        ['copia', 'copy', 'Copia tutto'],
        ['originale', 'highlight', 'Originale con le evidenziature'],
      ].map(([k, i, t]) => azione(() => A.esci(k), ic(i, 17), t)),
      r.right - Math.min(110, r.width / 2),
      r.bottom + 6,
      'in-colonna',
    );
  }
  const pagina = creaPagina({
    viewer,
    S,
    parti: () => S.it.filter(x => x.d === S.d),
    modello: p => modello(p),
    prendi: (p, a, z) => (chiudiScritto(), prendi(p, a, z)),
    menu,
    ritaglia,
  });

  /* ---------- dal foglio alla pagina e ritorno ---------- */
  function lampo(id) {
    S.lampo = id;
    pagina.disegna();
    clearTimeout(lampo.t);
    lampo.t = setTimeout(() => {
      S.lampo = 0;
      if (vivo) pagina.disegna();
    }, 1600);
  }
  async function vai(id) {
    const x = S.it.find(x => x.id === id);
    if (!x) return;
    const d = D(x.d);
    if (!d?.doc) return toast(`Per vedere la pagina riapri «${d?.nome || 'il file'}» con «Aggiungi un file»`);
    main.guarda('pagina');
    if (x.d !== S.d) apri(x.d, x.pz[0].p);
    const z = x.pz[0],
      q = z.q || z.qs[0];
    viewer.vedi(z.p, (q[1] + Math.min(q[3], q[1] + 120)) / 2);
    lampo(id);
  }
  function mostraNelFoglio(id, blocchi) {
    if (!main.isConnected || scheda !== 'foglio') return;
    const n = blocchi || nodi(id);
    if (!n[0]) return;
    const a = scorri.getBoundingClientRect(),
      b = n[0].getBoundingClientRect(),
      c = n.at(-1).getBoundingClientRect();
    if (b.top < a.top + 8 || c.bottom > a.bottom - 8)
      scorri.scrollTo({
        top: scorri.scrollTop + b.top - a.top - Math.min(a.height * 0.35, 160),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    n.forEach(x => {
      x.classList.remove('rg-arriva');
      void x.offsetWidth;
      x.classList.add('rg-arriva');
      setTimeout(() => x.classList.remove('rg-arriva'), 900);
    });
  }
  function vaiFoglio(id) {
    if (!S.vedo) mettiVedo(true);
    main.guarda('foglio');
    linguetta('foglio');
    requestAnimationFrame(() => mostraNelFoglio(id));
  }
  function apri(id, p = 0) {
    const da = D(),
      a = D(id);
    if (!a?.doc || a === da) return;
    if (da) da.pagina = viewer.page;
    S.d = id;
    viewer.page = p || a.pagina || 1;
    modo('');
    pagina.cambiata();
    viewer.cambia(a.doc);
    arriva(viewer.page);
    pannello.disegnaFile();
    pannello.disegnaCitazioni();
    esistenti(a);
    main.querySelector('.xl-left .xl-head b').textContent = a.nome;
  }

  /* ---------- il lato del documento: foglio o ripasso ---------- */
  const ripasso = creaRipasso({
    parti: () => ordine.inOrdine(),
    blocchi: nodi,
    etichetta,
    dati: S.ripasso,
    cambiato: () => salva(),
    vai: id => vai(id),
    esporta: righe =>
      download(new TextEncoder().encode(perAnki(righe, nome(), S.nomi)), nome() + ' - schede Anki.txt', 'text/plain;charset=utf-8').then(() =>
        toast('Schede salvate: in Anki scegli File, Importa'),
      ),
  });
  const scorri = h('div', { class: 'rg-scorri' }, foglio.el);
  let scheda = 'foglio';
  const linguette = h(
    'div',
    { class: 'seg rg-viste', role: 'group', 'aria-label': 'Che cosa vedere' },
    h('button', { type: 'button', onclick: () => linguetta('foglio') }, 'Documento'),
    h('button', { type: 'button', onclick: () => linguetta('ripasso') }, 'Ripassa'),
  );
  function linguetta(v) {
    chiudiScritto();
    scheda = v;
    [...linguette.children].forEach((b, i) => {
      const on = (i === 1) === (v === 'ripasso');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    scorri.hidden = foglio.barra.hidden = v !== 'foglio';
    ripasso.el.hidden = v !== 'ripasso';
    if (v === 'ripasso') ripasso.disegna();
  }
  const conto = h('span', { class: 'rg-conto-testa muted small' });
  const bNascondi = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      title: 'Nascondi il documento: continua a formarsi e lo vedi alla fine',
      'aria-label': 'Nascondi il documento',
      onclick: () => mettiVedo(false),
    },
    ic('x', 18),
  );
  const bScarica = h(
    'button',
    { type: 'button', class: 'btn primary sm rg-scarica', 'aria-label': 'Scarica', 'aria-haspopup': 'true', onclick: menuScarica },
    ic('download', 16),
    h('span', {}, 'Scarica'),
  );
  const destra = [
    h('div', { class: 'xl-head rg-testa' }, linguette, conto, h('span', { class: 'rg-storia' }, ...storia.bottoni().slice(0, 2)), bScarica, bNascondi),
    foglio.barra,
    scorri,
    ripasso.el,
  ];
  const main = affianca(viewer, destra, ['textedit', 'Documento'], true);
  main.classList.add('rg-main');
  main.querySelector('.xl-left .xl-head b').textContent = primo.nome;
  const pillola = h('button', { type: 'button', class: 'rg-pillola', hidden: true, onclick: () => mettiVedo(true) });
  main.append(pillola);
  function mettiVedo(v) {
    S.vedo = v;
    main.toggleAttribute('data-nascosto', !v);
    if (!v) main.guarda('pagina');
    else if (main.hasAttribute('data-stretto')) main.guarda('foglio');
    segnaScelta(CHIAVE_OPZ, { vedo: S.vedo, opz: S.opz });
    pannello.disegnaAspetto();
    aggiorna();
  }

  /* ---------- tutto ciò che si ricava dalle parti ---------- */
  function percento() {
    const tot = S.docs.reduce((n, d) => n + (d.L?.indice.lettere || 0), 0);
    if (!tot || S.docs.some(d => d.L && !d.L.indice.pronto)) return 0;
    const mie = S.it.reduce(
      (n, x) =>
        n +
        (x.k === 't'
          ? (x.l ?? (x.l = x.pz.reduce((k, z) => k + (modello(z.p, x.d) ? testo(modello(z.p, x.d), z.a, z.z).replace(/\s/g, '').length : 0), 0)))
          : 0),
      0,
    );
    return Math.min(100, (mie / tot) * 100);
  }
  function aggiorna() {
    const n = S.it.filter(x => !x.nota).length, // una nota conta insieme alla sua frase
      p = percento(),
      parti = n === 1 ? '1 parte' : `${n} parti`,
      quanto = p >= 0.5 ? `, ${Math.round(p)}% del testo` : '';
    foglio.el.toggleAttribute(
      'data-vuoto',
      !n && !foglio.el.querySelector('table,img,li') && [...foglio.el.children].every(e => e.hasAttribute('data-titolo') || !e.textContent.trim()),
    );
    conto.textContent = n ? parti : '';
    pannello.quanto(n ? `Hai raccolto ${parti}${quanto}.` : '');
    pillola.hidden = S.vedo || !n;
    pillola.replaceChildren(ic('textedit', 18), `${n === 1 ? '1 parte raccolta' : n + ' parti raccolte'} · Vedi il documento`);
    const l = main.querySelector('.xl-ling[data-k="foglio"]');
    l.lastChild.textContent = n ? `Documento (${n})` : 'Documento';
    pagina.disegna();
    etichette();
    pannello.disegnaFile();
    consigli();
    if (scheda === 'ripasso') ripasso.disegna();
    salva();
  }

  /* ---------- trovare ---------- */
  async function trovate({ titolo, prima, giusta, evidenzia, niente }) {
    const aperti = S.docs.filter(d => d.doc);
    const r = await withBusy(
      'Cerco nel documento…',
      async () => {
        const out = [];
        for (const [i, d] of aperti.entries())
          for (const f of await cercaFrasi(d.L, d.doc.numPages, {
            prima,
            giusta,
            vivo: () => vivo && !Busy.cancelled,
            avanza: (x, t) => Busy.set((i + x) / aperti.length, t || d.nome),
          }))
            out.push({ ...f, d: d.id });
        return out;
      },
      { cancellable: true },
    );
    if (!r) return;
    const gia = f => S.it.some(x => x.k === 't' && x.d === f.d && x.pz.some(z => z.p === f.p && z.a <= f.a && z.z >= f.z)),
      nuove = r.filter(f => !gia(f));
    if (!r.length) return toast(niente, 'error');
    if (!nuove.length) return toast('Le hai già raccolte tutte');
    const s = await scegliFrasi({
      titolo: titolo(nuove.length),
      frasi: nuove,
      S,
      evidenzia,
      dove: f => fonte(D(f.d).cit, [f.p], 'pagina', S.docs.length > 1 ? corto(D(f.d).nome) : ''),
    });
    if (s) raccogliFrasi(s.scelte, s.colore);
  }
  function raccogliFrasi(l, c) {
    chiudiScritto();
    storia.prima();
    // frasi una dopo l'altra nello stesso capoverso: una parte sola
    const unite = [];
    for (const f of l) {
      const u = unite.at(-1),
        m = modello(f.p, f.d);
      if (u && u.d === f.d && u.p === f.p && u.z + 1 === f.a && m?.parole[u.z].bl === m?.parole[f.a].bl) u.z = f.z;
      else unite.push({ ...f });
    }
    const n = unite.filter(f => prendi(f.p, f.a, f.z, { d: f.d, c, muta: true })).length && l.length;
    if (!n) return;
    storia.registra();
    aggiorna();
    toastActions(n === 1 ? 'Frase raccolta' : `${n} frasi raccolte`, [
      ['Annulla', () => storia.undo()],
      ['Vedi il documento', () => (S.vedo || mettiVedo(true), main.guarda('foglio'))],
    ]);
  }
  const sicuraRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /* ---------- evidenziature già nel file ---------- */
  async function esistenti(d) {
    if (d.gia == null) d.gia = await giaEvidenziate(d, { conta: true, vivo: () => vivo }).catch(() => 0);
    if (!vivo || d !== D()) return;
    pannello.esistenti(d.giaPrese ? 0 : d.gia, () => importa(d));
    if (d.gia && !d.giaPrese && !d.detto && !S.it.length) {
      d.detto = true;
      toastActions(
        d.gia === 1 ? 'C’è già un’evidenziatura nel file' : `Ci sono già ${d.gia} evidenziature nel file`,
        [['Raccoglile', () => importa(d)]],
        12000,
      );
    }
  }
  async function importa(d) {
    const l = await withBusy('Raccolgo le evidenziature del file…', () => giaEvidenziate(d, { avanza: x => Busy.set(x), vivo: () => vivo }));
    if (!l) return;
    chiudiScritto();
    storia.prima();
    let n = 0;
    for (const f of l) {
      const x = f.q ? await ritaglia(f.p, f.q, 'Figura', '', { d, c: f.c, muta: true }) : prendi(f.p, f.a, f.z, { d: d.id, c: f.c, muta: true });
      if (!x) continue;
      n++;
      // la nota scritta da file360 («Originale evidenziato») è solo il nome del colore
      if (f.nota && !S.nomi.includes(f.nota) && !COLORI.some(c => c.nome === f.nota))
        nodi(x.id)
          .at(-1)
          .after(h('p', {}, h('i', {}, f.nota)));
    }
    d.giaPrese = true;
    pannello.esistenti(0);
    storia.registra();
    aggiorna();
    toast(n ? plural(n, 'evidenziatura raccolta', 'evidenziature raccolte') : 'Erano già tutte nel documento');
  }

  /* ---------- il pannello ---------- */
  const uscite = creaUscite({ S, foglio, figure, nome, aggiorna: chiudiScritto });
  const daAggiungere = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    onchange: async () => {
      const l = [...daAggiungere.files];
      daAggiungere.value = '';
      await aggiungi(l);
    },
  });
  async function aggiungi(l) {
    if (!l.length) return;
    let ultimo = null;
    await withBusy(
      l.length > 1 ? 'Apertura dei file…' : 'Apertura del file…',
      async () => {
        for (const f of l) ultimo = await apriFile(f);
        return true;
      },
      soloPdf(l),
    );
    if (!ultimo || !vivo) return;
    pannello.compilaCitazione(ultimo);
    ultimo.L.indice.attesa.then(() => vivo && aggiorna());
    if (titoloFoglio()?.textContent === `Da «${primo.nome}»`) titoloFoglio().textContent = 'I miei appunti';
    ordine.titoli();
    storia.registra(true);
    apri(ultimo.id);
    aggiorna();
  }
  const A = {
    corrente: () => D(),
    paginaOra: () => viewer.page,
    apri,
    aggiungiFile: () => daAggiungere.click(),
    cerca(q, sq) {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${sicuraRe(sq)}`, 'u');
      trovate({
        titolo: n => (n === 1 ? `Una frase con «${q}»` : `${n} frasi con «${q}»`),
        prima: t => re.test(semplice(t)),
        giusta: t => re.test(semplice(t)),
        // gli accenti non cambiano la lunghezza (semplice li toglie uno per uno): la posizione si cerca parola per parola
        evidenzia: t => {
          for (let i = 0; i < t.length; i++) {
            if (i && /[\p{L}\p{N}]/u.test(t[i - 1])) continue;
            let j = i + 1;
            while (j < t.length && semplice(t.slice(i, j)).length < sq.length) j++;
            if (semplice(t.slice(i, j)) === sq) return [i, j];
          }
          return [0, 0];
        },
        niente: `Nessuna frase con «${q}»`,
      });
    },
    dati(d) {
      trovate({
        titolo: n => `${d.nome}: ${n === 1 ? 'una frase' : n + ' frasi'}`,
        prima: t => d.re.test(t.replace(/\s+/g, ' ')),
        giusta: t => d.re.test(t),
        evidenzia: t => {
          const m = d.re.exec(t);
          return m ? [m.index, m.index + m[0].length] : [0, 0];
        },
        niente: `Non trovo ${d.nome.toLowerCase()} in questo documento`,
      });
    },
    nomeColore(c, v) {
      S.nomi[c] = v;
      segnaScelta(CHIAVE_COLORI, S.nomi);
      const t = foglio.el.querySelector(`:scope > [data-t="c${c}"]`);
      if (t && t.textContent === S.messi['c' + c]) t.textContent = S.messi['c' + c] = v;
      penne();
      salva();
    },
    vedo: mettiVedo,
    menuScarica,
    opzione(k, v) {
      chiudiScritto();
      S.opz[k] = v;
      segnaScelta(CHIAVE_OPZ, { vedo: S.vedo, opz: S.opz });
      if (k === 'ordine') ordine.tutto();
      if (k === 'note') for (const x of [...S.it]) v ? noteDi(x) : togliNote(x, y => !y.fonte);
      if (k === 'citate') for (const x of [...S.it]) v ? fontiDi(x) : togliNote(x, y => y.fonte);
      if (k === 'titoli') {
        if (v) S.tolti = [];
        ordine.titoli();
      }
      vesteFoglio();
      storia.registra();
      aggiorna();
    },
    citazione() {
      storia.registra(true);
      aggiorna();
    },
    esci(k) {
      chiudiScritto();
      if (k === 'originale') return S.it.some(x => x.d === S.d) ? uscite.originale(D()) : toast('Prima evidenzia qualcosa in questo file', 'error');
      if (foglio.el.hasAttribute('data-vuoto')) return toast('Il documento è vuoto: evidenzia qualcosa nella pagina', 'error');
      if (k === 'copia') return copia();
      return uscite[k]();
    },
  };
  // «Copia»: con il formato, per incollare in Word o in una email; se il browser non può, il testo semplice
  async function copia() {
    const c = h('div', {}, ...foglio.el.cloneNode(true).childNodes);
    c.querySelectorAll('.rg-fonte').forEach(f => f.replaceWith(S.opz.fonti ? `(${f.textContent.replace(/^\(|\)$/g, '')})` : ''));
    c.querySelectorAll('img').forEach(i => i.remove());
    c.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => /^(colspan|rowspan|href|start)$/.test(a.name) || n.removeAttribute(a.name)));
    const piano = [...foglio.el.children]
      .map(n => n.innerText.trim())
      .filter(Boolean)
      .join('\n\n')
      .replace(/\u00a0/g, ' ');
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/html': new Blob([c.innerHTML], { type: 'text/html' }), 'text/plain': new Blob([piano], { type: 'text/plain' }) }),
      ]);
      toast('Copiato: incollalo dove vuoi');
    } catch {
      copyText(piano);
    }
  }
  const pannello = creaPannello({ S, A });
  const vesteFoglio = () => {
    foglio.el.classList.toggle('senza-fonti', !S.opz.fonti);
    foglio.el.classList.toggle('con-bordi', S.opz.bordi);
  };
  const ws = workspace(stage, main, pannello.lato, pannello.piede);
  ws.append(daAggiungere);
  // con la pagina e il foglio affiancati il posto serve a loro: il pannello si apre quando serve
  if (innerWidth < 1560) Moduli.SpazioLavoro?.pannelloPerOra(ws, true);
  function apriLato(poi) {
    if (ws.hasAttribute('data-solo')) Moduli.SpazioLavoro?.pannelloPerOra(ws, false);
    ws.querySelector('.side').scrollIntoView({ block: 'nearest' });
    if (innerWidth <= 980) document.querySelector('.sl-opz[aria-expanded="false"]')?.click();
    requestAnimationFrame(poi);
  }

  /* ---------- il lavoro resta: si salva da solo e si riprende ---------- */
  let attesaSalva = 0,
    pronto = false;
  function salva(subito = false) {
    if (!pronto) return;
    clearTimeout(attesaSalva);
    const fai = () => {
      attesaSalva = 0;
      const html = foglio.html(),
        usate = [...html.matchAll(/data-img="([^"]+)"/g)].map(m => m[1]);
      if (!S.it.length && foglio.el.hasAttribute('data-vuoto') && !S.ripasso.carte.length) return Memoria.togli(primo.fp);
      return Memoria.salva(primo.fp, {
        v: 1,
        nome: primo.nome,
        docs: S.docs.map(d => ({ id: d.id, nome: d.nome, fp: d.fp, cit: d.cit, giaPrese: d.giaPrese })),
        it: S.it,
        seq: S.seq,
        html,
        figure: [...new Set(usate)].filter(k => figure.has(k)).map(k => [k, figure.get(k)]),
        messi: S.messi,
        tolti: S.tolti,
        riscritti: S.riscritti,
        biblio: S.biblio,
        ripasso: S.ripasso,
        ordine: S.opz.ordine,
        pagina: viewer.page,
      });
    };
    if (subito) return fai();
    attesaSalva = setTimeout(fai, 900);
  }
  function riprendi(r) {
    for (const x of r.docs) {
      const d = S.docs.find(d => d.fp === x.fp);
      if (d) Object.assign(d, { vecchio: d.id, id: x.id, cit: x.cit || {}, giaPrese: x.giaPrese });
      else S.docs.push({ ...x });
    }
    // gli altri file aperti adesso prendono numeri liberi
    const presi = new Set(r.docs.map(x => x.id));
    seqDoc = Math.max(0, ...presi);
    for (const d of S.docs) if (d.vecchio == null && d.doc && !r.docs.some(x => x.fp === d.fp)) d.id = ++seqDoc;
    S.docs.sort((a, b) => a.id - b.id);
    S.d = primo.id;
    Object.assign(S, { it: r.it, seq: r.seq, messi: r.messi || {}, tolti: r.tolti || [], riscritti: r.riscritti || {}, biblio: r.biblio || {} });
    Object.assign(S.ripasso, r.ripasso);
    S.opz.ordine = r.ordine || S.opz.ordine;
    for (const [k, f] of r.figure || []) figure.set(k, f);
    foglio.metti(r.html);
  }

  penne();
  nuovoFoglio();
  vesteFoglio();
  linguetta('foglio');
  main.toggleAttribute('data-nascosto', !S.vedo);
  const prec = await Memoria.leggi(primo.fp);
  if (!vivo) return;
  if (prec?.v === 1 && prec.html) riprendi(prec);
  storia.fissa();
  pronto = true;
  pannello.disegna();
  aggiorna();
  if (prec?.it?.length) {
    toastActions(
      `Ho ritrovato il tuo lavoro del ${new Date(prec.quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}: ${plural(prec.it.filter(x => !x.nota).length, 'parte', 'parti')}`,
      [
        [
          'Ricomincia da capo',
          () => {
            storia.prima();
            Object.assign(S, { it: [], messi: {}, tolti: [], riscritti: {}, biblio: {} });
            nuovoFoglio();
            storia.registra();
            aggiorna();
          },
        ],
      ],
      9000,
    );
    if (prec.pagina > 1) viewer.go(prec.pagina);
  }
  S.docs
    .filter(d => d.doc)
    .forEach(d => {
      pannello.compilaCitazione(d);
      d.L.indice.attesa.then(() => vivo && aggiorna());
    });
  arriva(viewer.page);
  esistenti(D());
  const via = () => document.visibilityState === 'hidden' && (chiudiScritto(), attesaSalva && salva(true));
  document.addEventListener('visibilitychange', via);
  const tasti = e => {
    if (e.key === 'Escape' && S.modo) modo('');
  };
  document.addEventListener('keydown', tasti);
  onLeave(() => {
    chiudiScritto();
    if (attesaSalva) salva(true);
    vivo = false;
    clearTimeout(attesaScritto);
    chiudiMenu();
    document.removeEventListener('visibilitychange', via);
    document.removeEventListener('keydown', tasti);
    foglio.chiudi();
    viewer.destroy();
    for (const d of S.docs) {
      d.L?.chiudi();
      d.scan?.chiudi();
      if (d.suo) d.doc?.pdfjs.destroy();
    }
  });
  // per le prove
  return { S, D, foglio, storia, modello, prendi, apri, uscite, ripasso, viewer };
}
