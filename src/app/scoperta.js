import { Stato, carica, iconBtn, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { h, ic } from './fondamenta.js';
import { Prefs } from './home.js';
import { Favs, Recents } from './preferiti-comandi.js';
import { Activity } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
import { GIORNI_BOLLINO, VERSIONI } from 'file360:versioni';
/* ---------- Scoperta: far trovare tutto ciò che file360 sa fare ----------
   Niente tutorial e niente sezioni da andare a cercare. Tre segnali discreti, tutti calcolati su questo dispositivo:
   - i bollini «Nuovo» (strumento arrivato dopo la tua ultima visita, negli ultimi 30 giorni, mai aperto: sparisce al
     primo uso) e «Aggiornato» (strumento che hai già usato e che da allora è cambiato: sparisce quando leggi cosa è
     cambiato). Chi arriva per la prima volta non vede bollini: tutto è nuovo, e i bollini non direbbero nulla;
   - aprendo uno strumento aggiornato, una riga sotto il titolo dice cosa è cambiato e cosa puoi fare ora (una volta);
   - fuori dagli strumenti (home, Progetti, Attività…), a intervalli regolari e mai mentre lavori, «Lo sapevi?»: in un angolo, uno strumento che non hai mai
     usato, o che hai aperto senza arrivare al risultato, scelto in base a come lavori, con il pulsante per provarlo.
     Si chiude con ×, si spegne con «Non mostrarli più» (e si riaccende dal menu); ignorato tre volte, rallenta.
   I testi degli aggiornamenti sono i punti delle note di rilascio (VERSIONI): un punto con lo strumento indicato fa da
   solo il bollino e la riga (tranne nella versione in cui lo strumento è nato, che dà il bollino «Nuovo»).
   Si conta solo, in questo browser, quali strumenti apri, a quali dai un file e con quali arrivi a un risultato:
   nessun dato esce dal dispositivo. */
export const Scoperta = (() => {
  const KEY = 'file360.scoperta',
    GIORNO = 864e5;
  // strumenti che lavorano bene insieme: chi usa il primo spesso ha bisogno anche degli altri (vale nei due sensi)
  const INSIEME = {
    comprimi: ['dividizip', 'pdfa', 'unisci'],
    unisci: ['ordina', 'numeri', 'dividizip'],
    dividi: ['dividizip', 'ordina'],
    word: ['pdfppt', 'pdftesto', 'officepdf', 'excel'],
    excel: ['estrattoconto', 'estrai'],
    ocr: ['migliora', 'excel', 'pdftesto'],
    migliora: ['ocr', 'immagini'],
    immagini: ['migliora', 'comprimi'],
    modifica: ['annota', 'moduli', 'oscura', 'confronta'],
    oscura: ['autentica', 'proteggi', 'pdfa'],
    moduli: ['firme'],
    firme: ['autentica', 'conforme', 'pdfa'],
    fatture: ['incassi', 'vendite', 'qrsepa'],
    vendite: ['incassi'],
    estrattoconto: ['incassi', 'f24'],
    f24: ['visure'],
    analisi: ['xbrl'],
    contratto: ['leggicontratto', 'daticontratto'],
    raccogli: ['annota', 'word', 'tesi'],
    leggicontratto: ['daticontratto'],
    confronta: ['autentica'],
    passa: ['dividizip'],
    pdfa: ['verificapdfa'],
  };
  const vicini = {};
  for (const [a, L] of Object.entries(INSIEME))
    for (const b of L) {
      (vicini[a] ||= new Set()).add(b);
      (vicini[b] ||= new Set()).add(a);
    }

  /* «Lo sapevi?»: una frase per ogni strumento, che dice cosa puoi farci (si apre con «Prova»). */
  const SAPEVI = {
    comprimi: 'Puoi ridurre il peso di un PDF per la PEC o un portale, scegliendo la dimensione massima: il testo resta selezionabile.',
    word: 'Puoi trasformare un PDF, anche scansionato, in un Word con titoli, elenchi e tabelle veri, pronto da modificare.',
    excel: 'Puoi portare le tabelle di un PDF in Excel con numeri veri, che si sommano, anche da una scansione.',
    ocr: 'Puoi trasformare una scansione in un PDF in cui si cerca e si copia il testo.',
    pdfa: 'Puoi convertire un PDF in PDF/A, il formato richiesto per PEC, processo telematico e conservazione.',
    migliora: 'Puoi raddrizzare, ritagliare e schiarire le foto dei fogli fatte col telefono: diventano come una scansione.',
    pdfppt: 'Puoi trasformare un PDF in una presentazione PowerPoint con il testo modificabile.',
    pdftesto: 'Puoi estrarre il testo di un PDF nell’ordine giusto di lettura, come testo semplice o pagina web.',
    immagini: 'Puoi mettere foto e scansioni in un unico PDF ordinato, anche scattandole col telefono.',
    immaginipdf: 'Puoi salvare ogni pagina di un PDF come immagine JPG o PNG, fino a 600 dpi.',
    officepdf: 'Puoi trasformare documenti Word, Excel e PowerPoint in PDF, senza avere Office.',
    vettoriale: 'Puoi trasformare un timbro, un logo o una firma in un’immagine SVG, nitida a qualsiasi grandezza.',
    modifica: 'Puoi correggere il testo di un PDF cliccando sulla parola: carattere e colore restano quelli della pagina, anche sulle scansioni.',
    moduli: 'Puoi compilare un PDF anche se non ha campi: file360 trova da solo gli spazi da riempire, e ci aggiungi la firma.',
    oscura: 'Puoi togliere davvero nomi, codici fiscali e IBAN da un PDF: non si possono più recuperare.',
    raccogli: 'Puoi evidenziare un documento e trovarti accanto, già scritto, un documento con le sole parti che ti servono.',
    annota: 'Puoi evidenziare, sottolineare e lasciare note su un PDF, come sulla carta.',
    proteggi: 'Puoi mettere o togliere la password a un PDF e decidere se si può stampare o copiare.',
    filigrana: 'Puoi scrivere «BOZZA» o «COPIA», o mettere un logo, su ogni pagina di un PDF.',
    unisci: 'Puoi unire PDF e immagini in un solo file, nell’ordine che vuoi.',
    dividi: 'Puoi dividere un PDF in più file: per pagine, ogni N pagine o in un numero di parti.',
    ordina: 'Puoi spostare, togliere o duplicare le pagine di un PDF, e aggiungerne di bianche, trascinandole.',
    ruota: 'Puoi raddrizzare con un clic le pagine girate di un PDF, anche tutte insieme.',
    impagina: 'Puoi portare ricevute e fogli di misure diverse tutti in A4, anche più d’uno per foglio.',
    numeri: 'Puoi aggiungere i numeri di pagina, un’intestazione e un piè di pagina a un PDF.',
    tavola: 'Puoi stampare una tavola grande su più fogli A4, con i segni per unirli.',
    estrattoconto: 'Puoi portare i movimenti di un estratto conto in Excel, con il controllo che i saldi tornino.',
    estrai: 'Puoi raccogliere codici fiscali, importi, date e IBAN da tanti documenti in un unico Excel.',
    f24: 'Puoi leggere tanti F24 insieme e avere il riepilogo per codice tributo in Excel.',
    visure: 'Puoi trasformare visure camerali e catastali in dati, campo per campo, in Excel.',
    laboratorio: 'Puoi mettere i valori degli esami di laboratorio in una tabella, con gli intervalli di riferimento.',
    conta: 'Puoi contare parole, caratteri e cartelle editoriali di un documento.',
    tesi: 'Puoi controllare margini, carattere e interlinea della tesi, o partire da un modello già impostato.',
    vendite: 'Puoi vedere clienti, fornitori, margini e la mappa delle vendite partendo dalle fatture elettroniche.',
    fatture: 'Puoi trasformare fatture elettroniche XML e P7M in PDF leggibili, anche centinaia insieme.',
    incassi: 'Puoi confrontare l’estratto conto con le fatture e scoprire quali sono state pagate davvero.',
    analisi: 'Puoi avere indici, flussi e una diagnosi di un bilancio, pronti da dare al cliente.',
    xbrl: 'Puoi aprire il bilancio XBRL depositato e averlo in PDF ed Excel leggibili.',
    firme: 'Puoi aprire un file firmato P7M e vedere chi l’ha firmato e se la firma è valida.',
    conforme: 'Puoi aggiungere a un documento la dicitura di copia conforme, pronta da firmare.',
    qrsepa: 'Puoi creare il QR per pagare una fattura con un bonifico: si legge con l’app della banca.',
    contratto: 'Puoi preparare un contratto di affitto o comodato passo passo, nei limiti di legge, in PDF e Word.',
    leggicontratto: 'Puoi controllare un contratto che ti hanno mandato: file360 trova le clausole nulle o a rischio, con la norma.',
    daticontratto: 'Puoi leggere tutti i dati di un contratto.',
    confronta: 'Puoi vedere cosa è cambiato tra due versioni di un PDF, parola per parola.',
    autentica: 'Puoi controllare se un PDF è stato modificato dopo la firma o dopo la creazione.',
    rilevaai: 'Puoi controllare se un testo è stato scritto con l’intelligenza artificiale, con le prove e gli indizi.',
    verificapdfa: 'Puoi verificare se un PDF/A è davvero valido per la conservazione.',
    misure: 'Puoi misurare distanze e superfici su una tavola in PDF, nella sua scala.',
    assistente: 'Puoi dire a cosa ti serve un file («per la PEC», «da archiviare») e file360 fa da solo i passaggi giusti.',
    passa: 'Puoi mandare file a un collega dello studio o al tuo telefono, cifrati, senza cloud.',
    dividizip: 'Puoi trasformare una cartella in uno o più ZIP sotto i 30 MB per la PEC, anche con una password.',
  };
  // al telefono, nella striscia in alto: dopo il nome dello strumento, una frase breve che sta tutta (niente puntini)
  const BREVE = {
    comprimi: 'Riduci il peso per PEC e portali, scegliendo i MB.',
    word: 'Anche da scansione, con titoli e tabelle veri.',
    excel: 'Tabelle con numeri veri, che si sommano.',
    ocr: 'Una scansione in cui cerchi e copi il testo.',
    pdfa: 'Il formato per PEC, processo telematico e archivio.',
    migliora: 'Le foto dei fogli diventano scansioni pulite.',
    pdfppt: 'Una presentazione con il testo modificabile.',
    pdftesto: 'Il testo nell’ordine giusto di lettura.',
    immagini: 'Foto e scansioni in un unico PDF ordinato.',
    immaginipdf: 'Ogni pagina come immagine JPG o PNG.',
    officepdf: 'Senza avere Office installato.',
    vettoriale: 'Nitidi a qualsiasi grandezza.',
    modifica: 'Tocca una parola e correggila, anche sulle scansioni.',
    moduli: 'Riempi e firma qualsiasi PDF, anche senza campi.',
    oscura: 'Togli per sempre nomi, codici fiscali e IBAN.',
    raccogli: 'Evidenzi, e accanto nasce il tuo riassunto.',
    annota: 'Evidenzia, sottolinea e lascia note sul PDF.',
    proteggi: 'Metti o togli la password a un PDF.',
    filigrana: '«BOZZA», «COPIA» o il tuo logo su ogni pagina.',
    unisci: 'Più PDF e immagini in un solo file.',
    dividi: 'Un PDF in più file, per pagine o in parti.',
    ordina: 'Sposta, togli o aggiungi pagine trascinandole.',
    ruota: 'Raddrizza le pagine girate con un tocco.',
    impagina: 'Fogli di misure diverse, tutti in A4.',
    numeri: 'Anche «pagina 3 di 10», in alto o in basso.',
    tavola: 'Una tavola grande su più fogli A4 da unire.',
    estrattoconto: 'I movimenti, con il controllo che i saldi tornino.',
    estrai: 'Codici fiscali, importi e IBAN in un Excel.',
    f24: 'Il riepilogo per codice tributo di tanti F24.',
    visure: 'Ogni campo pronto in Excel, anche da tante.',
    laboratorio: 'I valori con gli intervalli di riferimento.',
    conta: 'Anche le cartelle editoriali, da un file.',
    tesi: 'Margini, carattere e interlinea a posto.',
    vendite: 'Clienti, margini e mappa dalle fatture XML.',
    fatture: 'XML e P7M in PDF leggibili, anche a centinaia.',
    incassi: 'Confronta l’estratto conto con le fatture.',
    analisi: 'Indici, flussi e diagnosi pronti per il cliente.',
    xbrl: 'Il bilancio depositato, finalmente leggibile.',
    firme: 'Apri un P7M e scopri chi l’ha firmato.',
    conforme: 'La dicitura sul documento, pronta da firmare.',
    qrsepa: 'Il QR del bonifico, letto dall’app della banca.',
    contratto: 'Pronto in PDF e Word, nei limiti di legge.',
    leggicontratto: 'Clausole nulle o a rischio, con la norma.',
    daticontratto: 'Parti, date, importi, scadenze.',
    confronta: 'Cosa è cambiato tra due versioni, parola per parola.',
    autentica: 'Scoprilo: modifiche dopo la firma o la creazione.',
    rilevaai: 'Verifica un testo, con prove e indizi.',
    verificapdfa: 'Valido per la conservazione? Lo controlli qui.',
    misure: 'Distanze e superfici di una tavola, in scala.',
    assistente: 'Dici a cosa serve, file360 fa i passaggi giusti.',
    passa: 'Diretti e cifrati, senza cloud.',
    dividizip: 'Una cartella in ZIP sotto i 30 MB per la PEC.',
  };

  // date delle versioni: quando è arrivato ogni strumento e quando è cambiato (dalle note di rilascio)
  const V = VERSIONI;
  const quando = x => (x.data ? new Date(x.data + 'T12:00:00').getTime() : 0);
  const ARRIVO = {};
  for (const x of V.slice().reverse()) for (const id of x.strumenti || []) if (quando(x)) ARRIVO[id] = x;
  const recente = t => t && Date.now() - t < GIORNI_BOLLINO * GIORNO;
  // l'ultima versione vista prima di questa visita (letta subito, prima che le novità la aggiornino)
  const VISTA0 = (() => {
    try {
      return localStorage.getItem('file360.versioneVista');
    } catch {
      return null;
    }
  })();
  // conta solo ciò che è arrivato dopo la versione da cui parti: chi torna dopo una settimana non vede
  // bollini su cose che conosceva già, chi arriva ora non vede tutto «Nuovo»
  const dopoBase = x => {
    const b = memoria().base,
      i = b ? V.findIndex(y => y.v === b) : -1;
    return i < 0 || V.indexOf(x) < i;
  };
  // le versioni recenti che cambiano uno strumento (dalla più nuova): quelle con un punto che lo nomina, fino alla
  // versione in cui è nato (esclusa). L'indice dice solo quali strumenti cita ogni versione: i punti sono nelle note
  function cambi(id) {
    const L = [];
    for (const x of V) {
      if (!dopoBase(x)) break;
      if (!recente(quando(x))) continue;
      if ((x.strumenti || []).includes(id)) break;
      if (x.cita.includes(id)) L.push({ v: x.v, data: x.data });
    }
    return L;
  }

  /* stato, solo in questo browser: u = quante volte hai aperto ogni strumento, f = strumenti a cui hai dato un file,
     c = strumenti con cui sei arrivato a un risultato, r = strumenti che hanno un pulsante per avviare il lavoro
     (per gli altri, dare il file è già usarli), a = ultimo aggiornamento letto, s = quando è stato suggerito ognuno,
     t = ultimo suggerimento, ig = suggerimenti ignorati di fila, basta = suggerimenti spenti, base = versione di partenza */
  let st = null,
    primaVolta = false;
  const memoria = () => {
    if (st) return st;
    st = { u: {}, f: {}, c: {}, r: {}, a: {}, s: {}, t: 0, ig: 0, basta: false, base: null };
    try {
      const x = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (x && typeof x === 'object') {
        Object.assign(st, x);
        for (const k of ['u', 'f', 'c', 'r', 'a', 's']) if (!st[k] || typeof st[k] !== 'object') st[k] = {};
      }
      // la prima volta: chi usava già file360 parte dai suoi recenti e preferiti, e dal registro delle attività
      // (ogni risultato che hai già ottenuto conta), non da zero
      else {
        const usati = [...(typeof Recents !== 'undefined' ? Recents.get() : []), ...(typeof Favs !== 'undefined' ? Favs.list() : [])];
        for (const id of usati) st.u[id] = Math.max(st.u[id] || 0, 1);
        st.base = VISTA0 || (usati.length || !V.length ? null : V[0].v);
        salva();
        if (typeof Activity !== 'undefined')
          Activity.list()
            .then(rows => {
              for (const e of rows)
                if (e.tool && TOOLS[e.tool]) {
                  st.u[e.tool] = Math.max(st.u[e.tool] || 0, 1);
                  st.f[e.tool] = 1;
                  if (e.outcome === 'completato') st.c[e.tool] = 1;
                }
              salva();
            })
            .catch(() => {});
      }
    } catch {}
    return st;
  };
  const salva = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {}
  };

  function apri(id) {
    if (!TOOLS[id]) return;
    memoria();
    primaVolta = !st.u[id];
    st.u[id] = Math.min(1e6, (st.u[id] || 0) + 1);
    // la prima volta lo strumento si vede com'è oggi: i cambiamenti già usciti non sono «Aggiornato» per te
    if (primaVolta) {
      const c = cambi(id);
      if (c.length) st.a[id] = c[0].v;
    }
    salva();
    if (primaVolta) document.querySelectorAll(`.nuovo-b[data-id="${id}"]:not(.agg)`).forEach(b => b.remove());
  }
  const aperto = id => !!memoria().u[id];
  // hai dato un file allo strumento: se non ha un pulsante per avviare il lavoro (lettori, verifiche, analisi), è già usarlo
  function file(id) {
    if (!TOOLS[id]) return;
    memoria();
    st.f[id] = 1;
    salva();
    // lo strumento può metterci un po' a comparire (file grande, dispositivo lento): si guarda più volte, aspettando
    // finché c'è un lavoro in corso, e solo alla fine si conclude che il pulsante non c'è
    let n = 0,
      m = 0;
    const guarda = () => {
      if (Stato.strumento !== id) return;
      if (document.querySelector('#main .tool .btn-run')) {
        st.r[id] = 1;
        return salva();
      }
      if (document.querySelector('.scrim.busy') ? ++m < 60 : ++n < 4) return void setTimeout(guarda, 500);
      st.r[id] = 0;
      salva();
    };
    setTimeout(guarda, 1000);
  }
  // sei arrivato a un risultato (dal registro delle attività o da un file salvato)
  function fatto(id) {
    if (!TOOLS[id]) return;
    memoria();
    if (st.c[id] && st.f[id]) return;
    st.c[id] = 1;
    st.f[id] = 1;
    st.u[id] = Math.max(st.u[id] || 0, 1);
    salva();
  }
  // 'mai' (mai aperto), 'aperto' (aperto senza dargli un file), 'provato' (file dato, mai arrivato al risultato), 'usato'
  const stato = id => {
    memoria();
    return !st.u[id] ? 'mai' : st.c[id] || (st.f[id] && st.r[id] === 0) ? 'usato' : st.f[id] ? 'provato' : 'aperto';
  };
  const nuovo = id => !!ARRIVO[id] && recente(quando(ARRIVO[id])) && dopoBase(ARRIVO[id]) && !aperto(id);
  const aggiornato = id => {
    if (!aperto(id)) return false;
    const c = cambi(id);
    return !!c.length && memoria().a[id] !== c[0].v;
  };
  // il bollino (testo vero, letto anche dai lettori di schermo)
  function bollino(id, cls = '') {
    const n = nuovo(id),
      a = !n && aggiornato(id);
    if (!n && !a) return null;
    return h('span', { class: 'nuovo-b' + (a ? ' agg' : '') + (cls ? ' ' + cls : ''), dataset: { id } }, n ? 'Nuovo' : 'Aggiornato');
  }

  // la riga sotto il titolo di uno strumento aggiornato: cosa è cambiato e cosa puoi fare ora (una volta sola)
  function riga(id) {
    if (primaVolta || !aggiornato(id)) return null;
    const c = cambi(id),
      d = new Date(c[0].data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    memoria().a[id] = c[0].v;
    salva();
    document.querySelectorAll(`.nuovo-b.agg[data-id="${id}"]`).forEach(b => b.remove());
    const TIPO = { nuovo: 'Nuovo', meglio: 'Migliorato', corretto: 'Corretto' };
    let lista;
    const el = h(
      'div',
      { class: 'sc-agg', role: 'note', 'aria-label': `${TOOLS[id].title} è stato aggiornato` },
      h('span', { class: 'sc-agg-ic', 'aria-hidden': 'true' }, ic('spark', 16)),
      h('div', { class: 'sc-agg-t' }, h('b', {}, `Aggiornato il ${d}: ecco cosa puoi fare ora`), (lista = h('ul', {}))),
      iconBtn('x', 'Ho letto, chiudi', () => el.remove()),
    );
    // i testi dei punti arrivano con le note complete (NovitaCorpo, fuori dal nucleo): un attimo dopo il titolo
    carica('NovitaCorpo')
      .then(M => {
        const punti = M.NovitaCorpo.punti(
          id,
          c.map(x => x.v),
        );
        for (const [tipo, testo] of punti.slice(0, 3)) lista.append(h('li', {}, h('span', { class: 'sc-agg-k ' + tipo }, TIPO[tipo]), testo));
      })
      .catch(() => {});
    return el;
  }

  /* ---------- «Lo sapevi?» ----------
     A intervalli regolari (ogni 10 minuti di file360 aperto; ogni 30 se gli ultimi tre sono stati ignorati), in ogni
     sezione che non sia uno strumento (home, Progetti, Attività, Compiti, Ricette…) e a mani libere: uno strumento che non hai mai usato, o che hai aperto senza arrivare fino in fondo. */
  const INTERVALLO = 10 * 6e4,
    INTERVALLO_LENTO = 30 * 6e4,
    RIPOSO = 2 * GIORNO;
  const caso = s => {
    let x = 2166136261;
    for (let i = 0; i < s.length; i++) {
      x ^= s.charCodeAt(i);
      x = Math.imul(x, 16777619);
    }
    return (x >>> 0) / 4294967296;
  };
  // il prossimo strumento da suggerire: mai usato o usato a metà, non suggerito negli ultimi due giorni; prima quelli
  // mai suggeriti, poi i più utili per come lavori (vicini a ciò che usi, del tuo lavoro, nuovi, già cominciati)
  function scegli() {
    memoria();
    const usati = Object.entries(st.u)
      .filter(([id]) => TOOLS[id])
      .sort((a, b) => b[1] - a[1]);
    const prof = typeof Prefs !== 'undefined' ? Prefs.profile() : null,
      delLavoro = new Set(prof?.[3] || []);
    const ora = Date.now(),
      seme = String(Math.floor(ora / INTERVALLO)),
      L = [];
    for (const id of Object.keys(SAPEVI)) {
      const s0 = stato(id);
      if (!TOOLS[id] || s0 === 'usato' || (st.s[id] && ora - st.s[id] < RIPOSO)) continue;
      const con = usati.find(([u]) => u !== id && vicini[u]?.has(id));
      let p = caso(id + seme) + (st.s[id] ? 0 : 6);
      if (delLavoro.has(id)) p += 3;
      if (con) p += 3.5 + Math.min(2, Math.log2(1 + con[1]) / 3);
      if (nuovo(id)) p += 4;
      if (s0 !== 'mai') p += 2;
      L.push({ k: id, p });
    }
    return L.sort((a, b) => b.p - a.p)[0]?.k || null;
  }
  // si mostra? Fuori dagli strumenti, a mani libere (nessun file aperto, nessuna finestra, non mentre scrivi), passato
  // l'intervallo dall'ultimo, e solo a chi ha già aperto almeno uno strumento
  function puo() {
    memoria();
    if (st.basta || !Object.keys(st.u).length || document.visibilityState === 'hidden') return false;
    if (Date.now() - (st.t || 0) < (st.ig >= 3 ? INTERVALLO_LENTO : INTERVALLO)) return false;
    // le sezioni (Progetti, Attività…) usano lo stesso contenitore degli strumenti: conta quale strumento è aperto
    if (Stato.strumento || !document.querySelector('#main > *')) return false;
    if (document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]')) return false;
    return !document.querySelector('.orb-work .wb-doc, .orb-work .wb-head, .scrim, .drawer.open, .nv-pop, .sc-pop, #cmd-dialog, #main .av');
  }
  function mostra(k = scegli()) {
    if (!k || !SAPEVI[k] || !TOOLS[k]) return null;
    const s0 = stato(k),
      nome = TOOLS[k].title;
    memoria();
    st.s[k] = Date.now();
    st.t = Date.now();
    st.ig = (st.ig || 0) + 1;
    salva();
    document.querySelector('.sc-pop')?.remove();
    const chiudi = () => {
      el.classList.add('via');
      setTimeout(() => el.remove(), 260);
    };
    // chi l'ha già aperto se lo sente ricordare per quello che è: un lavoro lasciato a metà
    const pre =
      s0 === 'aperto'
        ? `Hai aperto «${nome}» ma non ci hai ancora lavorato un file.`
        : s0 === 'provato'
          ? `Hai provato «${nome}» ma non sei arrivato al risultato.`
          : null;
    const el = h(
      'aside',
      { class: 'nv-pop sc-pop', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Lo sapevi?', dataset: { id: k, stato: s0 } },
      h(
        'div',
        { class: 'nv-pop-t' },
        h('span', { class: 'nv-kick' }, ic('spark', 14), h('span', { class: 'sc-k-t' }, ' Lo sapevi?')),
        iconBtn('x', 'Chiudi il suggerimento', chiudi),
      ),
      pre ? h('p', { class: 'sc-pop-pre' }, pre) : null,
      // al telefono, al posto della frase lunga, il nome e la frase breve: toccarla apre lo strumento
      h('p', { class: 'sc-pop-p' }, SAPEVI[k]),
      h(
        'p',
        {
          class: 'sc-pop-b',
          onclick: () => {
            st.ig = 0;
            salva();
            chiudi();
            Flow.go(k);
          },
        },
        h('b', {}, nome),
        ' · ',
        BREVE[k] || SAPEVI[k],
      ),
      h(
        'div',
        { class: 'row nv-az sc-pop-az' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost sc-basta',
            onclick: () => {
              st.basta = true;
              salva();
              chiudi();
              toast('Non ti mostro più i suggerimenti. Puoi riattivarli dal menu, in Impostazioni.');
            },
          },
          'Non mostrarli più',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm primary',
            'aria-label': (s0 === 'mai' ? 'Prova «' : 'Riprendi «') + nome + '»',
            onclick: () => {
              st.ig = 0;
              salva();
              chiudi();
              Flow.go(k);
            },
          },
          h('span', { class: 'sc-az-v' }, s0 === 'mai' ? 'Prova' : 'Riprendi'),
          h('span', { class: 'sc-az-n' }, ' «' + nome + '»'),
          ic('arrow', 14),
        ),
      ),
    );
    el._chiudi = chiudi;
    document.body.append(el);
    // al telefono è una striscia sottile in fondo (il titolo della pagina resta leggibile): se scorri per leggere, si toglie
    if (matchMedia('(max-width: 640px)').matches) {
      const y0 = scrollY,
        via = () => {
          if (el.isConnected && Math.abs(scrollY - y0) < 80) return;
          removeEventListener('scroll', via);
          if (el.isConnected && !el.classList.contains('via')) chiudi();
        };
      addEventListener('scroll', via, { passive: true });
    }
    return el;
  }
  // a ogni cambio di sezione: in uno strumento il suggerimento si chiude; altrove, dopo qualche secondo di calma (e poi
  // ogni mezzo minuto), se è il momento, arriva
  function pagina(id) {
    if (TOOLS[id] || id === 'apri') {
      const el = document.querySelector('.sc-pop');
      if (el && !el.classList.contains('via')) el._chiudi();
      clearTimeout(timer);
      return;
    }
    forse();
  }
  let timer = 0,
    giro = 0;
  function forse(ms = 6000) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (puo()) mostra();
    }, ms);
    if (!giro)
      giro = setInterval(() => {
        if (puo()) mostra();
      }, 30000);
  }
  // le novità contano come un suggerimento: il prossimo «Lo sapevi?» arriva un intervallo dopo
  const segnaNovita = () => {
    memoria();
    st.t = Date.now();
    salva();
  };

  const attivi = () => !memoria().basta,
    attiva = v => {
      memoria().basta = !v;
      if (v) st.ig = 0;
      salva();
    };
  return {
    BREVE,
    pagina,
    attivi,
    attiva,
    apri,
    file,
    fatto,
    stato,
    aperto,
    nuovo,
    aggiornato,
    bollino,
    riga,
    cambi,
    forse,
    mostra,
    scegli,
    segnaNovita,
    SAPEVI,
  };
})();
