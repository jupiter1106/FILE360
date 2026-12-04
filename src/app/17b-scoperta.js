/* ---------- Scoperta: far trovare tutto ciò che file360 sa fare ----------
   Niente tutorial e niente sezioni da andare a cercare. Tre segnali discreti, tutti calcolati su questo dispositivo:
   - i bollini «Nuovo» (strumento arrivato dopo la tua ultima visita, negli ultimi 30 giorni, mai aperto: sparisce al
     primo uso) e «Aggiornato» (strumento che hai già usato e che da allora è cambiato: sparisce quando leggi cosa è
     cambiato). Chi arriva per la prima volta non vede bollini: per lui è tutto nuovo, e i bollini non direbbero nulla;
   - aprendo uno strumento aggiornato, una riga sotto il titolo dice cosa è cambiato e cosa puoi fare ora (una volta);
   - in home, al massimo una volta al giorno e mai mentre lavori, «Lo sapevi?»: in un angolo, una cosa che file360 sa
     fare e che non usi ancora, scelta in base a come lavori, con il pulsante per provarla. Si chiude con × e si spegne
     con «Non mostrarli più»; se la ignori tre volte di fila torna solo dopo una settimana.
   I testi degli aggiornamenti sono i punti delle note di rilascio (VERSIONI): un punto con lo strumento indicato fa da
   solo il bollino e la riga (tranne nella versione in cui lo strumento è nato, che dà il bollino «Nuovo»). Si conta solo quante volte apri ogni strumento, in questo
   browser: nessun dato esce dal dispositivo. */
const Scoperta = (() => {
  const KEY = 'file360.scoperta', GIORNI = 30, GIORNO = 864e5;
  // strumenti che lavorano bene insieme: chi usa il primo spesso ha bisogno anche degli altri (vale nei due sensi)
  const INSIEME = {
    comprimi: ['dividizip', 'pdfa', 'unisci'], unisci: ['ordina', 'numeri', 'dividizip'], dividi: ['dividizip', 'ordina'],
    word: ['pdfppt', 'pdftesto', 'officepdf', 'excel'], excel: ['estrattoconto', 'estrai'], ocr: ['migliora', 'excel', 'pdftesto'],
    migliora: ['ocr', 'immagini'], immagini: ['migliora', 'comprimi'], modifica: ['annota', 'moduli', 'oscura', 'confronta'],
    oscura: ['autentica', 'proteggi', 'pdfa'], moduli: ['firme'], firme: ['autentica', 'conforme', 'pdfa'],
    fatture: ['incassi', 'vendite', 'qrsepa'], vendite: ['incassi'], estrattoconto: ['incassi', 'f24'], f24: ['visure'],
    analisi: ['xbrl'], contratto: ['leggicontratto'], confronta: ['autentica'], passa: ['dividizip'], pdfa: ['verificapdfa'],
  };
  const vicini = {};
  for (const [a, L] of Object.entries(INSIEME)) for (const b of L) { (vicini[a] ||= new Set()).add(b); (vicini[b] ||= new Set()).add(a); }

  /* «Lo sapevi?»: una frase per ogni cosa che file360 sa fare. Gli strumenti si aprono con «Prova»; le funzioni
     (f:…) hanno la loro azione, o nessuna se basta saperlo. */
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
    confronta: 'Puoi vedere cosa è cambiato tra due versioni di un PDF, parola per parola.',
    autentica: 'Puoi controllare se un PDF è stato modificato dopo la firma o dopo la creazione.',
    rilevaai: 'Puoi controllare se un testo è stato scritto con l’intelligenza artificiale, con le prove e gli indizi.',
    verificapdfa: 'Puoi verificare se un PDF/A è davvero valido per la conservazione.',
    misure: 'Puoi misurare distanze e superfici su una tavola in PDF, nella sua scala.',
    assistente: 'Puoi dire a cosa ti serve un file («per la PEC», «da archiviare») e file360 fa da solo i passaggi giusti.',
    passa: 'Puoi mandare file dal telefono al computer, o a un collega dello studio, diretti e cifrati, senza cloud.',
    dividizip: 'Puoi trasformare una cartella in uno o più ZIP sotto i 30 MB per la PEC, anche con una password.',
  };
  const mac = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '');
  const FUNZIONI = {
    'f:telefono': { solo: 'pc', t: 'Puoi usare il telefono come scanner: i fogli arrivano sul computer già raddrizzati e puliti.', az: 'Scansiona col telefono', fa: () => Cmd.show('scansiona col telefono') },
    'f:cerca': { solo: 'pc', t: `Puoi aprire qualsiasi strumento dalla tastiera: premi ${mac ? '⌘K' : 'Ctrl+K'} e scrivi cosa devi fare, con parole tue.`, az: 'Prova la ricerca', fa: () => Cmd.show('') },
    'f:trascina': { solo: 'pc', t: 'Puoi trascinare un file direttamente su un riquadro della home: lo strumento si apre già con il file.' },
    'f:preferiti': { t: 'Puoi segnare con la stella ★ gli strumenti che usi di più: li trovi sempre in cima.', se: () => !(typeof Favs !== 'undefined' && Favs.list().length) },
    'f:ricette': { t: 'Puoi salvare una serie di passaggi come ricetta (per esempio «Pronto per la PEC») e ripeterla con un clic.', az: 'Apri Ricette', fa: () => nav('ricette'), se: () => !!PAGES.ricette && !(typeof Ricette !== 'undefined' && Ricette.list().length) },
    'f:progetti': { t: 'Ogni file che apri diventa un progetto con le sue versioni: puoi sempre tornare a una versione precedente.', az: 'Apri Progetti', fa: () => nav('progetti'), se: () => !!PAGES.progetti },
    'f:compiti': { t: 'Puoi segnare le cose da fare in Compiti: scrivi «F24 a Rossi venerdì» e la scadenza si capisce da sola.', az: 'Apri Compiti', fa: () => nav('compiti'), se: () => !!PAGES.compiti },
    'f:firmatel': { solo: 'pc', t: 'Puoi firmare con il dito sul telefono: nella finestra «La tua firma» scegli «Col telefono».', az: 'Prova in Compila PDF', fa: () => Flow.go('moduli'), se: () => !!TOOLS.moduli },
  };

  // date delle versioni: quando è arrivato ogni strumento e quando è cambiato (dalle note di rilascio)
  const V = typeof VERSIONI !== 'undefined' ? VERSIONI : [];
  const quando = x => x.data ? new Date(x.data + 'T12:00:00').getTime() : 0;
  const ARRIVO = {};
  for (const x of V.slice().reverse()) for (const id of x.strumenti || []) if (quando(x)) ARRIVO[id] = x;
  const recente = t => t && Date.now() - t < GIORNI * GIORNO;
  // l'ultima versione vista prima di questa visita (letta subito, prima che le novità la aggiornino)
  const VISTA0 = (() => { try { return localStorage.getItem('file360.versioneVista'); } catch { return null; } })();
  // conta solo ciò che è arrivato dopo la versione da cui parti: chi torna dopo una settimana non vede
  // bollini su cose che conosceva già, chi arriva ora non vede tutto «Nuovo»
  const dopoBase = x => { const b = carica().base, i = b ? V.findIndex(y => y.v === b) : -1; return i < 0 || V.indexOf(x) < i; };
  // i cambiamenti recenti di uno strumento (dal più nuovo): i punti che lo nominano, tranne la versione in cui è nato
  function cambi(id) {
    const L = [];
    for (const x of V) {
      if (!dopoBase(x)) break;
      if (!recente(quando(x))) continue;
      if ((x.strumenti || []).includes(id)) break;
      for (const p of x.punti) { const ids = Array.isArray(p[2]) ? p[2] : p[2] ? [p[2]] : []; if (ids.includes(id)) L.push({ v: x.v, data: x.data, tipo: p[0], testo: p[1] }); }
    }
    return L;
  }

  let st = null, primaVolta = false, novitaOra = false;
  const carica = () => {
    if (st) return st;
    st = { u: {}, a: {}, s: {}, t: 0, ig: 0, basta: false, base: null };
    try {
      const x = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (x && typeof x === 'object') Object.assign(st, x, { u: x.u || {}, a: x.a || {}, s: x.s || {} });
      // la prima volta: chi usava già file360 parte dai suoi recenti e preferiti (non da zero)
      else {
        const usati = [...(typeof Recents !== 'undefined' ? Recents.get() : []), ...(typeof Favs !== 'undefined' ? Favs.list() : [])];
        for (const id of usati) st.u[id] = Math.max(st.u[id] || 0, 1);
        st.base = VISTA0 || (usati.length || !V.length ? null : V[0].v);
        salva();
      }
    } catch { }
    return st;
  };
  const salva = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { } };

  function apri(id) {
    if (!TOOLS[id]) return; carica();
    primaVolta = !st.u[id];
    st.u[id] = Math.min(1e6, (st.u[id] || 0) + 1); salva();
    if (primaVolta) document.querySelectorAll(`.nuovo-b[data-id="${id}"]:not(.agg)`).forEach(b => b.remove());
  }
  const aperto = id => !!carica().u[id];
  const nuovo = id => !!ARRIVO[id] && recente(quando(ARRIVO[id])) && dopoBase(ARRIVO[id]) && !aperto(id);
  const aggiornato = id => { if (!aperto(id)) return false; const c = cambi(id); return !!c.length && carica().a[id] !== c[0].v; };
  // il bollino (testo vero, letto anche dai lettori di schermo)
  function bollino(id, cls = '') {
    const n = nuovo(id), a = !n && aggiornato(id); if (!n && !a) return null;
    return h('span', { class: 'nuovo-b' + (a ? ' agg' : '') + (cls ? ' ' + cls : ''), dataset: { id } }, n ? 'Nuovo' : 'Aggiornato');
  }

  // la riga sotto il titolo di uno strumento aggiornato: cosa è cambiato e cosa puoi fare ora (una volta sola)
  function riga(id) {
    if (primaVolta || !aggiornato(id)) return null;
    const c = cambi(id), d = new Date(c[0].data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    carica().a[id] = c[0].v; salva();
    document.querySelectorAll(`.nuovo-b.agg[data-id="${id}"]`).forEach(b => b.remove());
    const TIPO = { nuovo: 'Nuovo', meglio: 'Migliorato', corretto: 'Corretto' };
    const el = h('div', { class: 'sc-agg', role: 'note', 'aria-label': `${TOOLS[id].title} è stato aggiornato` },
      h('span', { class: 'sc-agg-ic', 'aria-hidden': 'true' }, ic('spark', 16)),
      h('div', { class: 'sc-agg-t' }, h('b', {}, `Aggiornato il ${d}: ecco cosa puoi fare ora`),
        h('ul', {}, c.slice(0, 3).map(p => h('li', {}, h('span', { class: 'sc-agg-k ' + p.tipo }, TIPO[p.tipo]), p.testo)))),
      iconBtn('x', 'Ho letto, chiudi', () => el.remove()));
    return el;
  }

  /* ---------- «Lo sapevi?» ---------- */
  const giorno = () => new Date().toISOString().slice(0, 10);
  const caso = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; };
  // la cosa da suggerire oggi: tra quelle mai suggerite, la più utile per come lavori
  function scegli() {
    carica();
    const usati = Object.entries(st.u).filter(([id]) => TOOLS[id]).sort((a, b) => b[1] - a[1]);
    const prof = typeof Prefs !== 'undefined' ? Prefs.profile() : null, delLavoro = new Set(prof?.[3] || []);
    const d = giorno(), touch = typeof IS_TOUCH !== 'undefined' && IS_TOUCH, L = [];
    for (const id of Object.keys(SAPEVI)) {
      if (!TOOLS[id] || aperto(id) || st.s[id]) continue;
      const con = usati.find(([u]) => vicini[u]?.has(id));
      let p = caso(id + d);
      if (delLavoro.has(id)) p += 3;
      if (con) p += 3.5 + Math.min(2, Math.log2(1 + con[1]) / 3);
      if (nuovo(id)) p += 4;
      L.push({ k: id, p });
    }
    for (const [k, f] of Object.entries(FUNZIONI)) {
      if (st.s[k] || (f.solo === 'pc' && touch) || (f.se && !f.se())) continue;
      // chi è all'inizio scopre prima i gesti che fanno risparmiare tempo ovunque
      L.push({ k, p: 2 + caso(k + d) + (usati.length < 3 && (k === 'f:trascina' || k === 'f:cerca') ? 2 : 0) });
    }
    return L.sort((a, b) => b.p - a.p)[0]?.k || null;
  }
  // si mostra? Solo in home, a mano libera (nessun file aperto, nessuna finestra), al massimo una volta al giorno,
  // mai lo stesso giorno delle novità, e solo a chi ha già usato almeno uno strumento
  function puo() {
    carica();
    if (st.basta || novitaOra || !Object.keys(st.u).length || document.visibilityState === 'hidden') return false;
    if (Date.now() - (st.t || 0) < (st.ig >= 3 ? 7 : 0.83) * GIORNO) return false;
    if (!document.querySelector('#main .orb-hero') || document.querySelector('#main .tool')) return false;
    return !document.querySelector('.orb-work .wb-doc, .orb-work .wb-head, .scrim, .drawer.open, .nv-pop, .sc-pop, #cmd-dialog');
  }
  function mostra(k = scegli()) {
    if (!k) return null;
    const f = FUNZIONI[k], t = f ? f.t : SAPEVI[k];
    if (!t) return null;
    carica(); st.s[k] = Date.now(); st.t = Date.now(); st.ig = (st.ig || 0) + 1; salva();
    document.querySelector('.sc-pop')?.remove();
    const chiudi = () => { el.classList.add('via'); setTimeout(() => el.remove(), 260); removeEventListener('hashchange', via); };
    const via = () => { if (el.isConnected && !el.classList.contains('via')) chiudi(); };
    const vai = f ? f.fa : () => Flow.go(k);
    const az = f ? f.az : `Prova «${TOOLS[k].title}»`;
    const el = h('aside', { class: 'nv-pop sc-pop', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Lo sapevi?' },
      h('div', { class: 'nv-pop-t' }, h('span', { class: 'nv-kick' }, ic('spark', 14), ' Lo sapevi?'), iconBtn('x', 'Chiudi il suggerimento', chiudi)),
      h('p', { class: 'sc-pop-p' }, t),
      h('div', { class: 'row nv-az sc-pop-az' },
        h('button', { type: 'button', class: 'btn sm ghost sc-basta', onclick: () => { st.basta = true; salva(); chiudi(); toast('Non ti mostro più i suggerimenti. Puoi riattivarli dal menu, in Impostazioni.'); } }, 'Non mostrarli più'),
        vai ? h('button', { type: 'button', class: 'btn sm primary', onclick: () => { st.ig = 0; salva(); chiudi(); vai(); } }, az, ic('arrow', 14))
          : h('button', { type: 'button', class: 'btn sm primary', onclick: () => { st.ig = 0; salva(); chiudi(); } }, 'Ho capito')));
    document.body.append(el);
    addEventListener('hashchange', via);
    return el;
  }
  // chiamata quando si torna in home: dopo qualche secondo di calma, se è il momento, un suggerimento
  let timer = 0;
  function forse(ms = 6000) { clearTimeout(timer); timer = setTimeout(() => { if (puo()) mostra(); }, ms); }

  const attivi = () => !carica().basta, attiva = v => { carica().basta = !v; if (v) st.ig = 0; salva(); };
  return { attivi, attiva, apri, aperto, nuovo, aggiornato, bollino, riga, cambi, forse, mostra, scegli, segnaNovita: () => { novitaOra = true; }, SAPEVI, FUNZIONI };
})();
