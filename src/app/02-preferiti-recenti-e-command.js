import { Brand, MAX_CANVAS_PX, Privacy, Stato, canvasToBytes, carica, iconBtn, loadImage, modal, need, showResult, toast, warmLibs } from './00-avvio.js';
import { Drawer, PATH_MODE, Prefs, RAIL_ON, SHORT_DESC, TOOLS, buildRail, handoff, markRail, nav, route } from './01-motore-testo-pdf.js';
import { Installa } from './02b-installa.js';
import { Flow } from './15-anteprima-documento-attivo-progetti.js';
import { Ricette } from './16-firma-digitale-pades-con.js';
import { Apri } from './22-apri.js';
import { $, IS_ARTIFACT, IS_SITE, IS_TOUCH, PAGES, SITE_BASE, h, ic } from './fondamenta.js';
/* =====================================================================
   Preferiti, Recenti e Command Palette — il cuore dell’efficienza
   Pensati per chi apre lo stesso strumento 20 volte al giorno e per
   chi cerca “oscurare” o “unire” senza ricordare il nome esatto.
   ===================================================================== */
export const Favs = (() => {
  const KEY = 'officina-favs';
  let set = new Set();
  try { set = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...set])); } catch { } };
  const has = id => set.has(id);
  const toggle = id => {
    if (set.has(id)) set.delete(id); else set.add(id);
    save();
    // aggiorna subito i puntini oro nella rail
    try { if (typeof buildRail === 'function') buildRail(); if (typeof markRail === 'function') markRail(typeof RAIL_ON !== 'undefined' ? RAIL_ON : ''); } catch {}
    listeners.forEach(f => { try { f(id); } catch (e) { console.warn(e); } });
    return set.has(id);
  };
  const listeners = new Set();
  const on = f => listeners.add(f), off = f => listeners.delete(f);
  const list = () => [...set].filter(id => TOOLS[id]);
  return { has, toggle, list, on, off };
})();

export const Recents = (() => {
  const KEY = 'officina-recents', MAX = 8;
  // al caricamento la lista si legge com'è: il filtro sugli strumenti esistenti lo fa get() (TOOLS si esegue dopo questo file)
  let list = [];
  try { const x = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(x)) list = x.filter(id => typeof id === 'string'); } catch { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { } };
  const push = id => {
    if (!TOOLS[id]) return;
    list = [id, ...list.filter(x => x !== id)].slice(0, MAX);
    save();
  };
  const get = () => list.filter(id => TOOLS[id]);
  return { push, get };
})();

/* sinonimi e parole che un utente italiano digita davvero */
export const CMD_SYNONYMS = {
  rilevaai: ['rilevatore ai', 'rilevatore di intelligenza artificiale', 'testo scritto con l’ai', 'scritto con chatgpt', 'scritto con claude', 'testo generato dall’intelligenza artificiale', 'ai detector', 'gpt detector', 'compilatio', 'antiplagio', 'plagio', 'copiato', 'compito copiato', 'tesina copiata', 'verificare se un testo è stato scritto dall’ai', 'chatgpt', 'claude', 'gemini', 'intelligenza artificiale'],
  passa: ['passare file dal telefono al computer', 'trasferire foto dal telefono al pc', 'mandare file al telefono', 'airdrop', 'condividere file senza cavo', 'telefono computer', 'qr code collegare', 'foto dal cellulare al computer', 'inviare file iphone windows', 'senza whatsapp', 'trasferimento file wifi', 'scansionare con il telefono'],
  leggicontratto: ['clausole vessatorie', 'controllare contratto', 'analisi contratto', 'contratto di affitto da firmare', 'clausole nulle', 'deposito cauzionale massimo', 'foro competente', 'rinnovo tacito', 'penale contratto', 'recesso inquilino', 'contratto da firmare', 'revisione contratto', 'clausole illegittime', 'doppia firma 1341'],
  dividizip: ['creare zip', 'crea zip', 'fare uno zip', 'comprimere cartella', 'comprimere una cartella', 'cartella in zip', 'zippare', 'zippare cartella', 'mettere in zip', 'file in zip', 'archivio zip', 'dividere zip', 'dividi zip', 'zip in più parti', 'spezzare zip', 'splittare zip', 'split zip', 'zip troppo grande', 'archivio troppo grande', 'dividere archivio', 'zip pec', 'allegato troppo grande per la pec', 'limite pec', 'limite allegati', '30 mb', 'zip a pezzi', 'estrarre zip', 'estrai zip', 'aprire zip', 'apri zip', 'decomprimere', 'scompattare', 'unzip', 'zip con password', 'password zip', 'proteggere con password', 'cartella con password', 'zip protetto', 'aprire zip protetto', 'zip aes', 'zip'],
  autentica: ['pdf modificato', 'pdf falso', 'documento falso', 'fattura falsa', 'certificato falso', 'pdf contraffatto', 'pdf alterato', 'verificare autenticità', 'autenticità documento', 'controllare se un pdf è originale', 'versioni precedenti pdf', 'modificato dopo la firma', 'metadati pdf', 'data creazione pdf', 'chi ha modificato il pdf', 'manomissione', 'falsificazione'],
  incassi: ['riconciliazione bancaria', 'riconciliazione banca fatture', 'fatture incassate', 'fatture non pagate', 'fatture scadute', 'clienti che non pagano', 'sollecito di pagamento', 'solleciti', 'scadenzario incassi', 'crediti scaduti', 'chi non mi ha pagato', 'estratto conto e fatture', 'abbinare bonifici alle fatture', 'insoluti'],
  vendite: ['analisi acquisti', 'analisi fornitori', 'fornitori', 'fatture passive', 'fatture di acquisto', 'spese per fornitore', 'rincari fornitori', 'cassa prevista', 'iva da versare', 'vendite e acquisti', 'analisi vendite', 'analisi delle vendite', 'statistiche vendite', 'statistiche fatture', 'fatturato', 'analisi fatturato', 'fatturato per cliente', 'mappa clienti', 'mappa dei clienti', 'dove sono i clienti', 'clienti migliori', 'clienti persi', 'clienti che non comprano più', 'clienti da ricontattare', 'clienti inattivi', 'prodotti più venduti', 'stagionalità vendite', 'andamento vendite', 'previsione vendite', 'business intelligence', 'cruscotto vendite', 'dashboard fatture', 'fatture attive', 'fatture emesse', 'curva abc clienti', 'pareto clienti'],
  contratto: ['contratto di affitto', 'contratto di locazione', 'affitto', 'affittare', 'locazione', 'affittare casa', 'contratto 4+4', 'contratto 3+2', 'canone concordato', 'contratto transitorio', 'affitto studenti', 'contratto studenti', 'comodato', 'comodato d’uso', 'comodato gratuito', 'comodato a un figlio', 'affitto negozio', 'locazione commerciale', 'affitto ufficio', 'inquilino', 'cedolare secca', 'contratto casa'],
  annota: ['commenti', 'commentare', 'annotare', 'annotazioni', 'note', 'evidenziare', 'evidenziatore', 'sottolineare', 'barrare', 'revisione', 'correzioni', 'osservazioni', 'post-it', 'nota adesiva'],
  pdftesto: ['pdf in testo', 'pdf in txt', 'pdf in html', 'estrarre il testo', 'copiare il testo', 'solo testo', 'testo semplice', 'pagina web', 'txt', 'html'],
  pdfppt: ['pdf in powerpoint', 'pdf in pptx', 'pdf in presentazione', 'pdf in diapositive', 'slide', 'presentazione dal pdf', 'pptx', 'proiettare'],
  filigrana: ['filigrana', 'watermark', 'scritta copia', 'bozza', 'riservato', 'timbro su tutte le pagine', 'logo su tutte le pagine', 'marchio', 'copia conforme scritta', 'scritta in diagonale', 'proteggere da copia scritta'],
  officepdf: ['powerpoint in pdf', 'pptx in pdf', 'presentazione in pdf', 'slide in pdf', 'diapositive in pdf', 'word in pdf', 'docx in pdf', 'excel in pdf', 'xlsx in pdf', 'foglio excel in pdf', 'documento in pdf', 'testo in pdf', 'html in pdf', 'pagina web in pdf', 'markdown in pdf', 'csv in pdf', 'stampare in pdf', 'office in pdf', 'docx', 'xlsx'],
  estrattoconto: ['estratto conto', 'movimenti bancari', 'conto corrente in excel', 'riconciliazione', 'movimenti banca excel', 'lista movimenti', 'banca', 'conto corrente', 'movimenti', 'home banking', 'saldo'],
  f24: ['f24', 'modello f24', 'codici tributo', 'cu', 'certificazione unica', '730', 'redditi pf', 'unico', 'irap', 'dichiarazione iva', 'quadri dichiarazione', 'righi dichiarazione', 'dichiarazione dei redditi', 'modello 730', 'tributi', 'versamenti', 'imposte'],
  visure: ['visura camerale', 'visura catastale', 'catasto', 'rendita catastale', 'registro imprese', 'camera di commercio', 'valore imu', 'foglio particella', 'visura', 'catastale', 'camerale', 'immobile', 'rendita'],
  laboratorio: ['analisi del sangue', 'esami del sangue', 'referto', 'valori di laboratorio', 'emocromo', 'colesterolo', 'glicemia', 'analisi', 'referti', 'valori sangue', 'esami clinici', 'andamento esami'],
  qrsepa: ['qr code pagamento', 'qr bonifico', 'codice qr iban', 'epc qr', 'pagamento con qr', 'qr fattura', 'qr code', 'codice qr', 'bonifico', 'iban qr', 'pagare con qr'],
  conforme: ['copia conforme', 'attestazione di conformità', 'conforme all\'originale', 'dichiarazione di conformità', 'pct', 'copia autentica', 'conformità', 'autentica', 'attestare', 'attestazione', 'copia uso legale'],
  misure: ['misurare', 'scala', 'quote', 'distanza', 'superficie', 'area', 'metri quadri', 'planimetria', 'tavola cad', 'misurazione', 'metri', 'calcolare area', 'distanze', 'scala grafica'],
  conta: ['contare parole', 'numero di parole', 'caratteri', 'battute', 'cartelle editoriali', 'conteggio caratteri', 'word count', 'conteggio', 'quante parole', 'quanti caratteri', 'lunghezza testo', 'battute spazi inclusi'],
  tesi: ['tesi di laurea', 'frontespizio', 'formato tesi', 'modello tesi', 'margini tesi', 'tesina', 'elaborato finale', 'laurea', 'università', 'relatore', 'impaginare tesi', 'controllo tesi'],
  vettoriale: ['svg', 'vettorializzare', 'vettoriale', 'timbro', 'logo', 'png trasparente', 'togliere sfondo', 'scontornare', 'firma scansionata', 'sfondo trasparente', 'scontornare logo', 'vettorizzare', 'trasformare in vettoriale', 'timbro digitale'],
  tavola: ['stampa tavola', 'poster', 'a0 su a4', 'a1 su a3', 'stampa in scala', 'affianca fogli', 'stampare grande', 'tavola grande', 'plotter', 'a0', 'a1', 'tassellare', 'stampa su più fogli', 'più fogli'],
  unisci: ['unire', 'merge', 'combina', 'unisci pdf', 'metti insieme', 'accorpa documenti', 'unisci file', 'accorpare', 'unico file', 'combinare', 'fondere', 'fusione', 'raggruppare', 'assemblare', 'allegare insieme', 'tanti file in uno', 'più file in uno', 'concatenare', 'attaccare', 'un solo pdf'],
  dividi: ['dividere', 'split', 'separa', 'spezza', 'estrai pagine', 'separa le pagine', 'crea pdf separati', 'separare', 'estrarre pagina', 'spezzare', 'suddividere', 'frazionare', 'capitoli', 'parti', 'singole pagine', 'alcune pagine', 'salvare pagine', 'tagliare il pdf', 'dividere per'],
  comprimi: ['comprimere', 'riduci', 'ridurre peso', 'riduci dimensioni', 'alleggerisci', 'file troppo grande', 'limite allegati', 'ottimizza peso', 'size', 'pesante', 'pesa troppo', 'compressione', 'dimensione file', 'megabyte', 'mb', 'alleggerire', 'allegato troppo grande', 'ridurre dimensione', 'invio email'],
  modifica: ['modificare', 'editare', 'testo', 'riscrivere', 'cambiare testo', 'aggiungere testo', 'scrivere sul pdf', 'inserire firma', 'aggiungere immagine', 'correggere', 'errore nel testo', 'cambiare parola', 'sostituire parola', 'trova e sostituisci', 'editor', 'firma', 'firmare', 'logo', 'immagine nel pdf', 'evidenziare', 'sottolineare', 'annotare', 'note', 'cancellare testo', 'timbro sul pdf', 'scrivere'],
  ocr: ['riconoscere', 'riconoscimento caratteri', 'scansione', 'scansioni', 'scanner', 'foto a testo', 'immagine in testo', 'ricercabile', 'ocr pdf', 'copiare testo', 'scansionato', 'testo selezionabile', 'leggere testo', 'trascrivere', 'testo da immagine', 'testo da foto', 'cercare nel pdf', 'rendere ricercabile', 'digitalizzare', 'convertire scansione'],
  excel: ['tabella', 'tabelle', 'foglio', 'xlsx', 'estrai tabella', 'converti tabella', 'esporta excel', 'estrarre tabella', 'xls', 'foglio di calcolo', 'fogli di calcolo', 'csv', 'colonne', 'righe e colonne', 'dati in tabella'],
  word: ['docx', 'documento word', 'modificabile', 'converti in word', 'modificare in word', 'doc', 'in word', 'editabile', 'convertire in documento', 'testo modificabile', 'word'],
  oscura: ['oscurare', 'redact', 'cancellare dati', 'nascondere', 'blackout', 'privacy', 'iban', 'codice fiscale', 'dati personali', 'anonimizzare', 'rimuovi dati sensibili', 'censurare', 'censura', 'coprire', 'annerire', 'nascondere nomi', 'togliere dati', 'gdpr', 'dati sensibili', 'pubblicare atto', 'omissis'],
  fatture: ['fattura', 'xml', 'p7m', 'fe', 'fattura elettronica', 'cassetto', 'fatturazione elettronica', 'leggere fattura', 'fatturapa', 'fattura pa', 'sdi', 'sistema di interscambio', 'fatture xml', 'stampare fattura', 'fattura leggibile', 'zip fatture', 'ricevute'],
  xbrl: ['bilancio', 'xbrl', 'nota integrativa', 'bilancio depositato', 'bilancio xbrl', 'bilancio europeo', 'camera di commercio bilancio', 'bilancio in excel'],
  firme: ['verifica firma', 'p7m', 'firmato', 'cades', 'pades', 'verificare certificato', 'busta crittografica', 'aprire p7m', 'estrarre', 'firma digitale', 'file firmato', 'verificare firma', 'estrarre pdf da p7m', '.p7m', 'certificato firma', 'firma valida'],
  pdfa: ['pdf/a', 'conservazione', 'pec', 'archiviazione', 'formato archivio', 'processo telematico', 'deposito telematico', 'conservazione sostitutiva', 'pubblica amministrazione', 'pa', 'agenzia delle entrate', 'comunica', 'pdf a', 'pdfa', 'archivio', 'tribunale', 'deposito', 'formato pec'],
  verificapdfa: ['controlla pdf/a', 'validare pdf/a', 'verifica conformità', 'controllo conformità pdfa', 'controllare pdf/a', 'verificare pdf/a', 'validazione pdf/a', 'conforme pdf/a', 'è pdf/a', 'verificare conformità', 'validatore', 'controllo pdf/a'],
  ruota: ['ruotare', 'raddrizzare', 'orientamento', 'gira', 'pagina capovolta', 'metti dritto', 'girare', 'capovolgere', 'capovolta', 'rotazione', 'al contrario', 'sottosopra', 'orizzontale', 'verticale', 'storta pagina', '90 gradi', 'girata'],
  ordina: ['riordinare', 'organizza', 'pagine', 'sposta pagine', 'elimina pagina', 'duplica pagina', 'riordina pagine', 'eliminare pagina', 'togliere pagina', 'pagina bianca', 'aggiungere pagina', 'cambiare ordine', 'spostare pagina', 'riordino', 'ordine pagine', 'cancellare pagina', 'rimuovere pagina', 'pagina vuota', 'inserire pagina', 'duplicare'],
  numeri: ['numerazione', 'intestazione', 'piè di pagina', 'header', 'footer', 'numero pagina', 'numerare', 'numeri pagina', 'paginazione', 'intestazione e piè di pagina', 'data in fondo', 'titolo in alto'],
  proteggi: ['password', 'blocca', 'sblocca', 'cripta', 'proteggi pdf', 'togli password', 'rimuovi password', 'metti password', 'impedisci copia', 'togliere password', 'rimuovere password', 'proteggere', 'sicurezza', 'cifrare', 'crittografare', 'bloccare', 'sbloccare', 'aprire pdf protetto', 'permessi', 'impedire stampa'],
  migliora: ['nitidezza', 'scansione storta', 'deskew', 'pulisci', 'togli ombre', 'raddrizza foto', 'bianco e nero', 'schiarire', 'contrasto', 'pulire scansione', 'ombre', 'foto storta', 'raddrizzare documento', 'migliorare leggibilità', 'sbiadita', 'macchie'],
  immagini: ['foto in pdf', 'jpg in pdf', 'png in pdf', 'scansioni in pdf', 'crea pdf da immagini', 'immagine in pdf', 'immagini in pdf', 'fotografie', 'heic', 'scatti', 'galleria', 'da foto a pdf', 'png', 'jpeg'],
  immaginipdf: ['pdf in jpg', 'esporta immagini', 'estrai immagini', 'salva pagina come immagine', 'in immagini', 'pdf in png', 'come immagine', 'come png', 'come jpg', 'esportare pagine', 'convertire in foto', 'jpg'],
  confronta: ['differenze', 'confronto', 'versioni', 'confronta documenti', 'trova modifiche', 'confrontare', 'differenza', 'paragonare', 'cosa è cambiato', 'modifiche tra', 'due versioni', 'vecchia e nuova versione', 'revisione'],
  estrai: ['estrazione', 'dati', 'importi', 'codici', 'iban', 'partita iva', 'codice fiscale', 'estrai informazioni', 'estrarre dati', 'leggere dati', 'informazioni dal documento', 'campi dal documento'],
  analisi: ['indici', 'bilancio', 'flussi', 'valutazione', 'analisi aziendale', 'situazione economica', 'stato patrimoniale', 'analisi di bilancio', 'indici di bilancio', 'redditività', 'liquidità', 'rating'],
  moduli: ['compila', 'form', 'campi', 'compilabile', 'modulo pdf', 'compilare modulo', 'riempire', 'modulo', 'modulistica', 'domanda', 'campi da compilare', 'compilare', 'spuntare caselle'],
  assistente: ['aiuto', 'pec', 'portali', 'guida', 'fai tu', 'come faccio', 'procedura', 'prepara per invio', 'non so', 'aiutami', 'consiglio', 'cosa fare', 'automatico'],
  impagina: ['libretto', 'a4', 'n-up', 'più pagine', 'due pagine per foglio', 'stampa fronte retro', 'adatta formato', 'opuscolo', 'booklet', 'stampa a libretto', 'più pagine per foglio', 'ridimensionare pagine', 'formato pagina', 'margini'],
};

export const Cmd = (() => {
  let open = false, el = null, items = [], idx = 0, q = '';
  let inputEl = null, statusEl = null, clearEl = null, returnFocus = null;
  const STOP = new Set('a ad al alla alle allo ai agli all agli con da dal dalla dalle dei degli del della delle di e ed il lo la i gli le un uno una per tra fra in su sul sulla sulle negli nelle nei degli delle che come cosa nel nello se due tre piu ogni questo questa quello quella non ho posso puo dove quando fare fai voglio vorrei devo mi mio mia miei tue tuoi tuo file files documento documenti pdf strumento strumenti'.split(' '));
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('it-IT')
    .replace(/\bpdf\s*[\/-]\s*a\b|\bpdf\s*a(?=\s*(?:[123]\s*[abu]?\b|$))/g, 'pdfa').replace(/[^a-z0-9]+/g, ' ').trim();
  // radice delle parole italiane (leggera): «eliminare», «elimina», «eliminazione» → «elimin»; «separare», «separa» → «separ»
  const stem = w => { if (w.length < 5) return w; const r = w.replace(/(azioni|azione|amento|imento|mente|ando|endo|ato|ata|ati|ate|ito|ita|iti|ite|uto|are|ere|ire|isci|isce|iamo|ione|ioni)$/, ''); const t = (r.length >= 4 ? r : w).replace(/[aeiou]$/, ''); return t.length >= 4 ? t : w; };
  const words = value => normalize(value).split(/\s+/).filter(x => x && !STOP.has(x));
  const oneEditAway = (a, b) => {
    if (Math.abs(a.length - b.length) > 1 || a === b) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length === b.length) { i++; j++; }
      else if (a.length > b.length) i++;
      else j++;
    }
    return edits + (i < a.length || j < b.length ? 1 : 0) <= 1;
  };

  const setExpanded = value => {
    const b = document.querySelector('#search-btn');
    if (b) b.setAttribute('aria-expanded', String(!!value));
  };
  const close = ({ restoreFocus = true } = {}) => {
    if (!open) return;
    open = false;
    setExpanded(false);
    const focusBack = returnFocus;
    returnFocus = null;
    if (el) {
      el.classList.remove('open');
      const node = el;
      setTimeout(() => { if (node.parentNode) node.remove(); }, 180);
      el = null;
    }
    inputEl = null; statusEl = null; clearEl = null;
    document.removeEventListener('keydown', onKey, true);
    if (restoreFocus && focusBack && focusBack.isConnected && typeof focusBack.focus === 'function') {
      requestAnimationFrame(() => { try { focusBack.focus({ preventScroll: true }); } catch { focusBack.focus(); } });
    }
  };

  // oltre agli strumenti: le pagine del tuo lavoro (progetti, ricette, attività) e le ricette salvate
  const extraIds = () => [...Object.keys(PAGES).map(k => 'page:' + k), ...(typeof Ricette !== 'undefined' ? Ricette.list().map(r => 'recipe:' + r.id) : []), ...(IS_TOUCH ? [] : ['act:telefono'])];
  const info = id => {
    if (id.startsWith('page:')) { const P = PAGES[id.slice(5)]; return P && { title: P.title, desc: P.desc, hue: P.hue, icon: P.icon, words: { progetti: 'progetto progetti lavoro salvati versioni cronologia riprendi workspace', ricette: 'ricetta ricette automazione sequenza passaggi chiusura mensile cartella batch', attivita: 'attività registro log storico operazioni audit csv json sha' }[id.slice(5)] || '' }; }
    if (id === 'act:telefono') return { title: 'Scansiona col telefono', desc: 'Il telefono fa da scanner: inquadri i fogli, arriva un PDF raddrizzato e pulito', hue: '#0EA5E9', icon: 'phone', words: 'scansione scansiona scanner scannerizza telefono cellulare smartphone fotocamera foto documento fogli acquisisci digitalizza' };
    if (id.startsWith('recipe:')) { const r = typeof Ricette !== 'undefined' && Ricette.get(id.slice(7)); return r && { title: 'Ricetta «' + r.name + '»', desc: Ricette.stepsText(r), hue: '#7C3AED', icon: 'recipe', words: 'ricetta esegui ' + r.name }; }
    const t = TOOLS[id]; return t && { title: t.title, desc: SHORT_DESC[id] || t.desc || '', hue: t.hue, icon: t.icon };
  };
  const scoreExtra = (id, query) => {
    const x = info(id); if (!x) return 0;
    const hay = normalize(x.title + ' ' + x.desc + ' ' + x.words), parts = words(query);
    let n = 0; for (const w of parts) if (hay.split(' ').some(h2 => h2.startsWith(w) || (w.length >= 4 && oneEditAway(w, h2)))) n++;
    return parts.length && n === parts.length ? 20 + n * 6 : n ? 4 * n - (parts.length - n) * 6 : 0;
  };
  let DF = null;
  const rarity = st => {
    if (!DF) { DF = new Map(); for (const id of Object.keys(TOOLS)) { const t = TOOLS[id]; for (const w of new Set(words(t.title + ' ' + (t.short || '') + ' ' + (CMD_SYNONYMS[id] || []).join(' ')).map(stem))) DF.set(w, (DF.get(w) || 0) + 1); } }
    const n = DF.get(st) || 1; return n <= 1 ? 1 : n === 2 ? .85 : n <= 4 ? .65 : .45;
  };
  const score = (id, query) => {
    if (id.startsWith('page:') || id.startsWith('recipe:') || id.startsWith('act:')) return scoreExtra(id, query);
    const t = TOOLS[id]; if (!t) return 0;
    const title = normalize(t.title || ''), short = normalize(t.short || ''),
      desc = normalize((SHORT_DESC[id] || t.desc || '') + ' ' + id),
      aliases = (CMD_SYNONYMS[id] || []).map(x => words(x).join(' '));
    const phrase = words(query).join(' ');
    const parts = words(query);
    const titleWords = new Set(words((t.title || '') + ' ' + (t.short || '') + ' ' + id));
    const aliasWords = new Set(aliases.flatMap(words));
    const descWords = new Set(words((SHORT_DESC[id] || t.desc || '') + ' ' + id));
    const fuzzyWords = [...titleWords, ...aliasWords];
    const titleStems = new Set([...titleWords].map(stem)), aliasStems = new Set([...aliasWords].map(stem));
    let total = 0, matched = 0;

    for (const p of parts) {
      let best = 0; const ps = stem(p);
      if (titleWords.has(p)) best = 46;
      else if ([...titleWords].some(w => w.startsWith(p))) best = 32;
      else if (titleStems.has(ps)) best = 30;
      else if (aliasWords.has(p)) best = 29;
      else if (aliasStems.has(ps)) best = 25;
      else if ([...titleWords].some(w => w.includes(p))) best = 22;
      else if ([...aliasWords].some(w => w.startsWith(p))) best = 21;
      else if (descWords.has(p)) best = 13;
      else if ([...descWords].some(w => w.startsWith(p))) best = 9;
      else if (p.length >= 4 && fuzzyWords.some(w => oneEditAway(p, w))) best = 5;
      // una parola presente in molti strumenti («pagine», «testo», «dati») dice poco su quale serve
      if (best) { total += best * rarity(ps); matched++; }
    }

    let phraseBoost = 0;
    if (phrase.length >= 3 && title.includes(phrase)) phraseBoost = 28;
    else if (phrase.length >= 3 && aliases.some(a => a.includes(phrase))) phraseBoost = 23;
    else if (phrase.length >= 3 && desc.includes(phrase)) phraseBoost = 10;
    if (!matched && !phraseBoost) return 0;
    total += phraseBoost;
    // direzione della conversione: «pdf in jpg» cerca un «PDF in …», «jpg in pdf» un «… in PDF» (le parole sono le stesse)
    const raw = normalize(query);
    const fromPdf = /\bpdf (?:in|a|to|come) [a-z]/.test(raw), toPdf = /[a-z] (?:in|a|to) pdf\b/.test(raw);
    if (fromPdf && !toPdf) total += /^pdf in /i.test(t.title) ? 18 : / in pdf$/i.test(t.title) ? -18 : 0;      // e la direzione contraria pesa contro
    else if (toPdf && !fromPdf) total += / in pdf$/i.test(t.title) ? 18 : /^pdf in /i.test(t.title) ? -18 : 0;
    total -= Math.max(0, parts.length - matched) * 13; // le ricerche composte possono mostrare più azioni pertinenti
    if (Favs.has(id)) total += 6;
    const ri = Recents.get().indexOf(id);
    if (ri >= 0) total += Math.max(0, 5 - ri);
    return total;
  };

  const pick = id => {
    close({ restoreFocus: false });
    if (id && id.startsWith('page:')) { nav(id.slice(5)); return; }
    if (id === 'act:telefono') { carica('Telefono').then(({ Telefono }) => Telefono.chiedi('scan', { per: '' })).then(async f => { if (f?.length) showResult(await Promise.all(f.map(async x => ({ name: x.name, bytes: new Uint8Array(await x.arrayBuffer()), type: x.type }))), { title: 'Scansione pronta' }); }); return; }
    if (id && id.startsWith('recipe:')) { nav('ricette'); setTimeout(() => { const c = document.querySelector(`.rc-card[data-id="${id.slice(7)}"]`); if (c) { c.scrollIntoView({ block: 'center' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600); } }, 300); return; }
    if (id && TOOLS[id]) {
      Recents.push(id);
      Flow.go(id);
    }
  };

  const setQuery = value => {
    q = String(value || ''); idx = 0;
    if (inputEl) { inputEl.value = q; inputEl.focus(); }
    render();
  };

  const render = () => {
    if (!el) return;
    const listEl = el.querySelector('.cmd-list');
    const query = q.trim();
    const ordered = !query
      ? (() => {
          const favs = Favs.list();
          const rec = Recents.get().filter(id => !favs.includes(id));
          const rest = Object.keys(TOOLS).filter(id => !favs.includes(id) && !rec.includes(id))
            .sort((a, b) => TOOLS[a].title.localeCompare(TOOLS[b].title, 'it'));
          return [...favs, ...rec, ...rest, ...extraIds().filter(x => x.startsWith('page:'))];
        })()
      : [...Object.keys(TOOLS), ...extraIds()]
          .map(id => ({ id, s: score(id, query) }))
          .filter(x => x.s > 0)
          .sort((a, b) => b.s - a.s || info(a.id).title.localeCompare(info(b.id).title, 'it'))
          .map(x => x.id);

    items = ordered;
    if (idx >= items.length) idx = Math.max(0, items.length - 1);
    if (clearEl) clearEl.hidden = !query;

    if (!items.length) {
      listEl.replaceChildren(
        h('div', { class: 'cmd-empty' },
          h('b', {}, 'Non ho trovato uno strumento con queste parole.'),
          'Prova un termine più semplice oppure scegli uno di questi esempi:'),
        h('div', { class: 'cmd-empty-tags' },
          ...['peso', 'scansione', 'firma', 'fattura', 'IBAN', 'bilancio'].map(term =>
            h('button', { type: 'button', onclick: () => setQuery(term) }, term))));
      if (inputEl) inputEl.removeAttribute('aria-activedescendant');
      if (statusEl) statusEl.textContent = 'Nessun risultato';
      return;
    }

    const nodes = [];
    const seen = new Set();
    const section = (label, ids) => {
      const usable = ids.filter(id => items.includes(id) && !seen.has(id));
      if (!usable.length) return;
      const group = h('div', { class: 'cmd-results-group', role: 'group', 'aria-label': label });
      if (!query) group.append(h('div', { class: 'cmd-group', role: 'presentation' }, label));
      usable.forEach(id => {
        seen.add(id);
        const i = items.indexOf(id);
        const t = info(id); if (!t) return;
        const isTool = !!TOOLS[id];
        const isOn = i === idx;
        const option = h('button', {
          id: 'cmd-option-' + id,
          class: 'cmd-item' + (isOn ? ' on' : ''),
          type: 'button',
          style: { '--hue': t.hue },
          role: 'option',
          'aria-selected': String(isOn),
          'aria-posinset': i + 1,
          'aria-setsize': items.length,
          tabindex: -1,
          onclick: () => pick(id)
        },
          h('span', { class: 't-ic', 'aria-hidden': 'true' }, ic(t.icon, 18)),
          h('span', { class: 'grow' },
            h('b', {}, t.title), ' ',
            h('span', { class: 'muted small' }, t.desc)));
        const starBtn = !isTool ? h('span', { class: 'fav-star', 'aria-hidden': 'true' }) : h('button', {
          class: 'fav-star' + (Favs.has(id) ? ' on' : ''),
          type: 'button', tabindex: -1, 'aria-hidden': 'true',
          title: Favs.has(id) ? 'Togli dai preferiti' : 'Aggiungi ai preferiti',
          'aria-label': (Favs.has(id) ? 'Togli dai preferiti: ' : 'Aggiungi ai preferiti: ') + t.title,
          'aria-pressed': String(Favs.has(id)),
          onclick: e => {
            e.preventDefault(); e.stopPropagation();
            Favs.toggle(id);
            render();
            if (inputEl) inputEl.focus();
          }
        }, ic(Favs.has(id) ? 'star' : 'star-o', 15));
        group.append(h('div', { class: 'cmd-result-row', role: 'none' }, option, starBtn));
      });
      nodes.push(group);
    };

    if (!query) {
      const favs = Favs.list();
      section('Preferiti', favs);
      section('Recenti', Recents.get());
      section('Tutti gli strumenti', Object.keys(TOOLS));
      section('Il tuo lavoro', extraIds().filter(x => x.startsWith('page:')));
    } else section('Risultati', items);

    listEl.replaceChildren(...nodes);
    const activeId = items[idx] ? 'cmd-option-' + items[idx] : null;
    if (inputEl) {
      if (activeId && listEl.querySelector('#' + CSS.escape(activeId))) inputEl.setAttribute('aria-activedescendant', activeId);
      else inputEl.removeAttribute('aria-activedescendant');
    }
    if (statusEl) statusEl.textContent = query ? `${items.length} ${items.length === 1 ? 'risultato' : 'risultati'}` : `${items.length} strumenti · preferiti e recenti in cima`;
    const on = listEl.querySelector('.cmd-item.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  };

  const onKey = e => {
    if (!open || !el) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') {
      const focusables = [...el.querySelectorAll('input:not([disabled]),button:not([disabled]):not([hidden])')]
        .filter(x => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden');
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.target !== inputEl) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) idx = Math.min(items.length - 1, idx + 1); render(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) idx = Math.max(0, idx - 1); render(); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (items[idx]) pick(items[idx]); return; }
  };

  const show = (initialQuery = null) => {
    if (open) {
      if (initialQuery === null) { close(); return; }
      setQuery(initialQuery); return;
    }
    open = true; q = initialQuery == null ? '' : String(initialQuery); idx = 0;
    returnFocus = document.activeElement;
    const isMac = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '');
    const inp = h('input', {
      class: 'cmd-input', type: 'search', role: 'combobox',
      'aria-label': 'Cerca uno strumento o un’operazione',
      'aria-autocomplete': 'list', 'aria-haspopup': 'listbox',
      'aria-controls': 'cmd-list', 'aria-expanded': 'true',
      placeholder: 'Cerca per nome o descrivi cosa devi fare…',
      autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', value: q
    });
    const clear = h('button', { class: 'cmd-clear', type: 'button', title: 'Svuota ricerca', 'aria-label': 'Svuota ricerca', hidden: !q,
      onclick: () => setQuery('') }, ic('x', 16));
    const closeBtn = h('button', { class: 'cmd-close', type: 'button', title: 'Chiudi ricerca (Esc)', 'aria-label': 'Chiudi ricerca', onclick: () => close() }, 'Esc');
    statusEl = h('span', { class: 'cmd-status', role: 'status', 'aria-live': 'polite' }, '');
    inputEl = inp; clearEl = clear;
    el = h('div', { id: 'cmd-dialog', class: 'cmd-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cerca uno strumento' },
      h('div', { class: 'cmd' },
        h('div', { class: 'cmd-head' }, ic('search', 18), inp, clear, closeBtn),
        h('div', { class: 'cmd-list', id: 'cmd-list', role: 'listbox', 'aria-label': 'Strumenti disponibili' }),
        h('div', { class: 'cmd-footer' }, statusEl,
          h('span', { class: 'cmd-help' }, h('kbd', {}, '↑'), ' ', h('kbd', {}, '↓'), ' sposta · ', h('kbd', {}, 'Invio'), ' apri · ', h('kbd', {}, isMac ? '⌘ K' : 'Ctrl K'), ' cerca'))));
    document.body.append(el);
    inp.addEventListener('input', () => { q = inp.value; idx = 0; render(); });
    el.addEventListener('mousedown', e => { if (e.target === el) close(); });
    document.addEventListener('keydown', onKey, true);
    setExpanded(true);
    render();
    requestAnimationFrame(() => {
      if (!el) return;
      el.classList.add('open');
      inp.focus();
      if (q) inp.setSelectionRange(q.length, q.length);
    });
  };

  // Scorciatoie globali: Ctrl/Cmd+K cerca, / apre la ricerca, Ctrl/Cmd+S scarica il PDF attivo.
  addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); show(); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      if (typeof Flow !== 'undefined' && Flow.active()) { e.preventDefault(); Flow.downloadCurrent(); return; }
    }
    if (!typing && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); show();
    }
  });

  // classifica degli strumenti per una ricerca (la stessa dell'elenco): serve anche alla prova di precisione della ricerca
  const rank = query => [...Object.keys(TOOLS)].map(id => ({ id, s: score(id, query) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || TOOLS[a.id].title.localeCompare(TOOLS[b.id].title, 'it')).map(x => x.id);
  return { show, close, toggle: show, rank, score };
})();

export function initApp() {
  if (window.__oauthPopup) return;   // finestra di ritorno dall'accesso a un servizio cloud
  Prefs.apply();
  // logo nella barra in alto e come icona della scheda
  $('#brand-logo').innerHTML = Brand.logoSvg(46, { live: true });
  let link = document.querySelector('link[rel=icon]');
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.append(link); }
  if (!link.dataset.static) link.href = Brand.favicon();
  // icona per «Aggiungi alla schermata Home» (iPhone, iPad, Android)
  try {
    if (!document.querySelector('link[rel=apple-touch-icon]')) {
      const img = new Image(); img.onload = () => { const c = h('canvas', { width: 180, height: 180 }), x = c.getContext('2d'); x.fillStyle = '#F4F2ED'; x.fillRect(0, 0, 180, 180); x.drawImage(img, 26, 26, 128, 128); document.head.append(h('link', { rel: 'apple-touch-icon', href: c.toDataURL('image/png') })); };
      img.src = 'data:image/svg+xml,' + encodeURIComponent(Brand.logoSvg(128));
    }
  } catch { }
  $('#shield-ic').replaceChildren(ic('shield', 15, 2.2));
  if (IS_ARTIFACT || IS_TOUCH) { const sp = $('#shield-ic').nextElementSibling; if (sp) sp.textContent = 'I file restano sul tuo dispositivo'; }
  if (IS_SITE) {   // sito online: niente «sul tuo computer», si dice che i file non vengono caricati
    const sp = $('#shield-ic').nextElementSibling; if (sp) sp.textContent = 'Nessun caricamento dei file';
    // (accanto al logo solo il nome: la frase descrittiva è stata tolta)
    const pr = document.querySelector('.privacy'); if (pr) pr.title = 'I documenti vengono elaborati nel browser: non vengono caricati su nessun server.';
  }
  // il bollino della privacy apre il centro privacy (cosa resta sul dispositivo, cancellazione, protezione)
  { const pr = document.querySelector('.privacy'); if (pr) { pr.title += ' Clicca per vedere e cancellare ciò che resta sul dispositivo.'; pr.setAttribute('role', 'button'); pr.tabIndex = 0; pr.style.cursor = 'pointer'; pr.addEventListener('click', () => Privacy.open()); pr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); Privacy.open(); } }); } }
  const menuBtn = $('#menu-btn');
  if (menuBtn) { menuBtn.replaceChildren(ic('menu', 22)); menuBtn.onclick = () => Drawer.toggle(); }
  const searchBtn = $('#search-btn');
  if (searchBtn) {
    const sic = $('#search-ic'); if (sic) sic.replaceChildren(ic('search', 18));
    searchBtn.onclick = () => Cmd.show();
  }
  const themeBtn = $('#theme-btn');
  if (IS_ARTIFACT) {
    // the viewer chooses the theme (light/dark/system); the page follows it
    themeBtn.hidden = true;
  } else {
    /* tema: segue il dispositivo (e cambia con lui); se il dispositivo non ne indica uno, si regola sull'ora:
       scuro dalle 15:00 alle 7:00. Una scelta fatta col pulsante resta finché non si torna ad «Automatico» dal menu. */
    const KEY = 'file360-theme', mqD = matchMedia('(prefers-color-scheme: dark)'), mqL = matchMedia('(prefers-color-scheme: light)');
    let clock = 0;
    const choice = () => { try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : 'auto'; } catch { return 'auto'; } };
    const byClock = () => { const hr = new Date().getHours(); return hr >= 15 || hr < 7 ? 'dark' : 'light'; };
    const apply = () => {
      const c = choice(), t = c !== 'auto' ? c : mqD.matches ? 'dark' : mqL.matches ? 'light' : byClock();
      document.documentElement.dataset.theme = t;
      themeBtn.replaceChildren(ic(t === 'dark' ? 'sun' : 'moon', 18));
      const lab = t === 'dark' ? 'Attiva il tema chiaro' : 'Attiva il tema scuro';
      themeBtn.setAttribute('aria-label', lab); themeBtn.title = lab; themeBtn.setAttribute('aria-pressed', String(t === 'dark'));
      clearInterval(clock); if (c === 'auto' && !mqD.matches && !mqL.matches) clock = setInterval(apply, 60000);
      if (typeof Drawer !== 'undefined') Drawer.refresh();
    };
    window.Theme = { choice, set: c => { try { c === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, c); } catch { } apply(); }, apply };
    try { localStorage.removeItem('officina-theme'); } catch { }   // la vecchia chiave salvava il tema a ogni avvio: non era una scelta
    mqD.addEventListener?.('change', apply); mqL.addEventListener?.('change', apply);
    apply();
    themeBtn.onclick = () => Theme.set(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }
  if (typeof Installa !== 'undefined') { Installa.init(); Installa.onCambio(() => { Drawer.refresh(); document.querySelectorAll('.inst-tip').forEach(t => { if (!Installa.proponibile()) t.remove(); }); }); }
  $('#brand').onclick = () => nav('');
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  // cambio di pagina (anche con «indietro» del browser): prima si applicano le modifiche in sospeso
  let lastUrl = location.href;
  Stato.navHandler = async () => {
    if (location.href === lastUrl) return;
    const ok = await Flow.beforeRoute();
    if (!ok) { history.replaceState(null, '', lastUrl); return; }
    route(); lastUrl = location.href;
  };
  window.addEventListener('hashchange', Stato.navHandler);
  // sito installato come app: funziona anche senza rete (service worker) e apre i PDF scelti con «Apri con»
  if (window.OFFICINA_PWA && 'serviceWorker' in navigator && /^https:$|^http:$/.test(location.protocol)) {
    // (dalla radice del sito, anche se la pagina aperta è quella di uno strumento; subito se la pagina è già caricata)
    // il resto del codice (strumenti, pagine, finestra ZIP) si conserva in un secondo tempo: subito se file360 è installato
    // come app, altrimenti appena la pagina è ferma e solo se la rete non è a risparmio o lenta (lì arriva strumento per strumento)
    const completa = () => navigator.serviceWorker.ready.then(r => r.active?.postMessage({ t: 'completa' })).catch(() => { });
    const comeApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const reteLibera = () => { const c = navigator.connection; return !c || (!c.saveData && !/(^|-)(2g|3g)$/.test(c.effectiveType || '')); };
    const reg = () => {
      navigator.serviceWorker.register(new URL('sw.js', SITE_BASE).href, { scope: new URL(SITE_BASE).pathname }).catch(e => console.warn('app senza rete non disponibile', e));
      if (comeApp()) completa(); else navigator.serviceWorker.ready.then(() => (window.requestIdleCallback || (f => setTimeout(f, 200)))(() => { if (reteLibera()) completa(); }, { timeout: 4000 }));
    };
    addEventListener('appinstalled', completa);
    if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
  }
  // «Apri con file360» dal computer (app installata): ogni file si apre nel visore, il file al centro
  if ('launchQueue' in window) launchQueue.setConsumer(async p => {
    const hs = p.files || [];
    const files = (await Promise.all(hs.map(fh => fh.getFile().catch(() => null)))); if (!files.some(Boolean)) return;
    // tasto destro di Windows sugli ZIP («file360 › Estrai qui…»): se Chrome ha ancora in memoria il manifest di prima,
    // lo ZIP e il file-segnale arrivano qui invece che alla finestra ZIP: glieli si passa con l'azione scelta (solo il
    // contenuto: un handle salvato in IndexedDB e riletto da un'altra pagina può far chiudere il browser)
    if (window.OFFICINA_PWA && hs.some(fh => /\.f360(op|\.zip)$/i.test(fh.name))) {
      try {
        const voci = files.filter(Boolean).map(file => ({ file }));
        const d = await new Promise((ok, ko) => { const r = indexedDB.open('file360-consegne', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        await new Promise((ok, ko) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put({ voci }, id); t.oncomplete = ok; t.onerror = () => ko(t.error); }); d.close();
        location.replace(new URL('cartella/?consegna=' + id, SITE_BASE).href); return;
      } catch (e) { console.warn('passaggio alla finestra ZIP', e); }
    }
    Apri.mostra(files.filter(Boolean));
  });
  // file passati dalla finestra della cartella ZIP: restano nel browser (IndexedDB) solo il tempo del passaggio
  { const cid = location.search.match(/[?&]consegna=([a-z0-9]{6,24})/)?.[1]; if (cid) (async () => {
    let v = null;
    try {
      const d = await new Promise((ok, ko) => { const r = indexedDB.open('file360-consegne', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
      v = await new Promise((ok, ko) => { const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get(cid); s.delete(cid); t.oncomplete = () => ok(q.result); t.onerror = () => ko(t.error); });
      d.close();
    } catch (e) { console.warn('consegna', e); }
    const files = (v?.files || []).filter(f => f instanceof Blob);
    try { history.replaceState(null, '', location.pathname); } catch { }
    if (!files.length) { if (Apri.inArrivo()) { Apri.annullaArrivo(); route(); } toast('I file non sono più disponibili: riaprili dalla cartella.', 'warn'); return; }
    if (v.strumento && TOOLS[v.strumento]) handoff(v.strumento, files.length > 1 ? files : files[0]); else Apri.mostra(files, { galleria: v.strumento === 'galleria' });
  })(); }
  if (PATH_MODE) window.addEventListener('popstate', Stato.navHandler);
  buildRail();
  route(); lastUrl = location.href;
  warmLibs();
}

/* =====================================================================
   Immagini: decodifica (JPG, PNG, HEIC, TIFF, WebP, GIF, BMP, AVIF),
   orientamento EXIF, impaginazione e strumento "Immagini in PDF"
   ===================================================================== */

export function sniffImage(b) {
  if (b[0] === 0xFF && b[1] === 0xD8) return 'jpg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'png';
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2A && b[3] === 0) || (b[0] === 0x4D && b[1] === 0x4D && b[2] === 0 && b[3] === 0x2A)) return 'tiff';
  const s = String.fromCharCode(...b.subarray(0, 16));
  if (s.slice(4, 8) === 'ftyp') {
    const brand = s.slice(8, 12);
    if (/^avi[fs]/.test(brand)) return 'avif';
    if (/^(hei[cxms]|hev[cxms]|mif1|msf1)/.test(brand)) return 'heic';
  }
  if (s.startsWith('GIF8')) return 'gif';
  if (s.startsWith('BM')) return 'bmp';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'webp';
  return 'other';
}
/* EXIF orientation of a JPEG (1 = normal) */
function exifOrientation(b) {
  try {
    let i = 2;
    while (i + 4 < b.length) {
      if (b[i] !== 0xFF) return 1;
      const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (marker === 0xE1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
        const t = i + 10, le = b[t] === 0x49;
        const u16 = o => le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
        const u32 = o => le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
        const ifd = t + u32(t + 4), n = u16(ifd);
        for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (u16(e) === 0x0112) return u16(e + 8) || 1; }
        return 1;
      }
      if (marker === 0xDA) return 1;
      i += 2 + len;
    }
  } catch { }
  return 1;
}
const EXIF_ROT = { 1: 0, 3: 180, 6: 90, 8: 270 };

/* --- HEIC: heic2any decodes in a background worker; when the browser blocks it we run the same decoder in the page --- */
const TIMEOUT = Symbol('timeout');
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(TIMEOUT), ms))]);
let _workerProbe = null;
function workersUsable() {
  return _workerProbe || (_workerProbe = new Promise(res => {
    try {
      if (window.__heic2any__worker && window.__heic2any__worker.__broken) return res(false);
      const w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' })));
      const t = setTimeout(() => { try { w.terminate(); } catch { } res(false); }, 2500);
      w.onmessage = () => { clearTimeout(t); w.terminate(); res(true); };
      w.onerror = () => { clearTimeout(t); res(false); };
    } catch { res(false); }
  }));
}
async function heicInPage() {
  if (window.__heicFake) return;
  const err = new Error('la conversione HEIC è bloccata da questo ambiente: apri file360 direttamente in Chrome, Edge o Firefox.'); err.inPage = true;
  if (!window.__heicWorkerBlob) throw err;
  const code = await window.__heicWorkerBlob.text();
  const listeners = [];
  window.__heicPost = d => listeners.slice().forEach(fn => { try { fn({ data: d }); } catch (e) { console.error(e); } });
  const s = document.createElement('script');
  s.textContent = 'window.__heicInit=function(){var onmessage;var postMessage=function(d){window.__heicPost(d)};var importScripts;\n' + code + '\n;return onmessage};';
  document.head.append(s); s.remove();
  if (typeof window.__heicInit !== 'function') throw err;
  let handler; try { handler = window.__heicInit(); } catch (e) { console.error(e); throw err; }
  if (typeof handler !== 'function') throw err;
  window.__heicFake = true;
  window.__heic2any__worker = {
    postMessage(data) { setTimeout(() => { try { handler({ data }); } catch (e) { window.__heicPost({ id: data.id, imageDataArr: [], error: String(e) }); } }, 30); },
    addEventListener(t, fn) { if (t === 'message') listeners.push(fn); },
    removeEventListener() { }, terminate() { },
  };
  console.info('file360: HEIC convertito nella pagina (worker bloccato)');
}

async function frameFromBlob(blob, type, exif = 1) {
  const url = URL.createObjectURL(blob);
  try {
    const im = await loadImage(url);
    return { blob, type, exif, url, w: im.naturalWidth, h: im.naturalHeight };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}
/* returns an array of frames (multi-page TIFF / HEIC sequences give more than one) */
export async function decodeImageFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new Error(`«${file.name}» è vuoto.`);
  const kind = sniffImage(bytes);
  const fail = what => new Error(`«${file.name}»: ${what}`);
  if (kind === 'heic') {
    try { return [await frameFromBlob(new Blob([bytes], { type: 'image/heic' }), 'other')]; } catch { /* browser senza HEIC nativo */ }
    try { await need('heic'); } catch (e) { throw fail(e.message); }
    if (typeof heic2any !== 'function') throw fail('formato HEIC non supportato in questo browser.');
    const conv = () => heic2any({ blob: new Blob([bytes], { type: 'image/heic' }), toType: 'image/jpeg', quality: 0.92, multiple: true });
    let out;
    try {
      if (!(await workersUsable())) await heicInPage();
      try { out = await withTimeout(conv(), 60000); }
      catch (e) { if (e !== TIMEOUT || window.__heicFake) throw e; await heicInPage(); out = await conv(); }
    } catch (e) {
      console.error(e);
      throw fail(e && e.inPage ? e.message : 'impossibile leggere la foto HEIC (file danneggiato o variante non supportata).');
    }
    const list = Array.isArray(out) ? out : [out];
    const frames = [];
    for (const b of list) frames.push(await frameFromBlob(b, 'jpg', 1));
    return frames;
  }
  if (kind === 'tiff') {
    try { await need('utif'); } catch (e) { throw fail(e.message); }
    if (typeof UTIF === 'undefined') throw fail('formato TIFF non supportato.');
    let ifds;
    try { ifds = UTIF.decode(bytes.buffer); } catch (e) { console.error(e); throw fail('TIFF non leggibile.'); }
    const frames = [];
    for (const ifd of ifds) {
      try {
        UTIF.decodeImage(bytes.buffer, ifd, ifds);
        if (!ifd.width || !ifd.height) continue;
        const rgba = UTIF.toRGBA8(ifd);
        const c = h('canvas', { width: ifd.width, height: ifd.height });
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        const tmp = h('canvas', { width: ifd.width, height: ifd.height });
        tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, ifd.width * ifd.height * 4), ifd.width, ifd.height), 0, 0);
        ctx.drawImage(tmp, 0, 0);
        const bw = (ifd.t258 && ifd.t258[0] === 1);
        const out = await canvasToBytes(c, bw ? 'image/png' : 'image/jpeg', 0.92);
        frames.push(await frameFromBlob(new Blob([out], { type: bw ? 'image/png' : 'image/jpeg' }), bw ? 'png' : 'jpg', 1));
        c.width = c.height = tmp.width = tmp.height = 0;
      } catch (e) { console.warn('pagina TIFF saltata', e); }
    }
    if (!frames.length) throw fail('TIFF senza immagini leggibili.');
    return frames;
  }
  const mime = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', avif: 'image/avif' }[kind] || file.type || 'application/octet-stream';
  const blob = new Blob([bytes], { type: mime });
  try {
    return [await frameFromBlob(blob, kind === 'jpg' || kind === 'png' ? kind : 'other', kind === 'jpg' ? exifOrientation(bytes) : 1)];
  } catch { throw fail('formato immagine non riconosciuto o non supportato da questo browser.'); }
}

/* Embeds a frame. rot = extra clockwise rotation chosen by the user.
   Returns { img, vw, vh, theta }: visual (upright) size and the pdf-lib rotation to apply. */
async function embedFrame(pdf, fr, { rot = 0, quality = 'orig' } = {}) {
  const cwExif = EXIF_ROT[fr.exif];
  if (quality === 'orig' && (fr.type === 'png' || (fr.type === 'jpg' && cwExif != null))) {
    try {
      const raw = new Uint8Array(await fr.blob.arrayBuffer());
      const img = fr.type === 'jpg' ? await pdf.embedJpg(raw) : await pdf.embedPng(raw);
      const cw = ((fr.type === 'jpg' ? cwExif : 0) + rot) % 360;
      return { img, vw: cw % 180 ? img.height : img.width, vh: cw % 180 ? img.width : img.height, theta: (360 - cw) % 360 };
    } catch (e) { console.warn('incorporamento diretto non riuscito, uso la conversione', e); }
  }
  // canvas path: the browser applies EXIF orientation when drawing
  const im = await loadImage(fr.url);
  let nw = im.naturalWidth, nh = im.naturalHeight;
  let k = 1;
  if (quality === 'small') k = Math.min(1, 2000 / Math.max(nw, nh));
  if (nw * nh * k * k > 40e6) k = Math.sqrt(40e6 / (nw * nh));
  const w = Math.max(1, Math.round(nw * k)), hh = Math.max(1, Math.round(nh * k));
  const c = h('canvas', { width: rot % 180 ? hh : w, height: rot % 180 ? w : hh });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rot * Math.PI / 180);
  ctx.drawImage(im, -w / 2, -hh / 2, w, hh);
  const lossless = quality === 'orig' && (fr.type === 'png' || /gif|bmp/.test(fr.blob.type));
  const out = await canvasToBytes(c, lossless ? 'image/png' : 'image/jpeg', quality === 'small' ? 0.8 : 0.92);
  const img = lossless ? await pdf.embedPng(out) : await pdf.embedJpg(out);
  const res = { img, vw: c.width, vh: c.height, theta: 0 };
  c.width = c.height = 0;
  return res;
}
const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55] };
const MARGINS = { none: 0, small: 20, large: 50 };
/* page geometry for a visual image size; returns page size + image box (PDF coords, origin bottom-left) */
export function layoutImage(vw, vh, { size = 'a4', orient = 'auto', margin = 'small' } = {}) {
  const m = typeof margin === 'number' ? margin : MARGINS[margin] ?? 0;
  let pw, ph;
  if (size === 'fit') {
    const L = Math.min(842, Math.max(vw, vh) * 0.75), s = L / Math.max(vw, vh);
    pw = vw * s + 2 * m; ph = vh * s + 2 * m;
  } else {
    [pw, ph] = PAGE_SIZES[size] || PAGE_SIZES.a4;
    const land = orient === 'landscape' || (orient === 'auto' && vw > vh);
    if (land) [pw, ph] = [ph, pw];
  }
  const s = Math.min((pw - 2 * m) / vw, (ph - 2 * m) / vh);
  const dw = vw * s, dh = vh * s;
  return { pw, ph, bx: (pw - dw) / 2, by: (ph - dh) / 2, dw, dh };
}
function drawEmbedded(page, e, L) {
  const W = e.theta % 180 ? L.dh : L.dw, H = e.theta % 180 ? L.dw : L.dh;
  const pos = { 0: [L.bx, L.by], 90: [L.bx + H, L.by], 180: [L.bx + W, L.by + H], 270: [L.bx, L.by + W] }[e.theta];
  page.drawImage(e.img, { x: pos[0], y: pos[1], width: W, height: H, rotate: degrees(e.theta) });
}
export async function addFramePage(pdf, fr, opts = {}) {
  const e = await embedFrame(pdf, fr, opts);
  const L = layoutImage(e.vw, e.vh, opts);
  const page = pdf.addPage([L.pw, L.ph]);
  drawEmbedded(page, e, L);
  return page;
}
export async function imagesToPdfFile(files, name) {
  const pdf = await PDFDocument.create();
  for (const f of files) for (const fr of await decodeImageFile(f)) await addFramePage(pdf, fr, { size: 'fit', margin: 'none' });
  return new File([await pdf.save()], name, { type: 'application/pdf' });
}

/* =====================================================================
   Unisci · Dividi · Comprimi · Ruota · Ordina · Numerazione
   ===================================================================== */

/* ---------- anteprima grande di una pagina ----------
   frecce ← → (o i pulsanti) per passare alle altre, + e − per ingrandire, Esc per chiudere; al telefono si scorre col dito quando è ingrandita */
export const PageLook = {
  open(list, start = 0) {
    if (!list.length) return;
    let i = start, zoom = 1, gen = 0;
    const view = h('div', { class: 'pl-view', tabindex: 0, 'aria-label': 'Pagina ingrandita' });
    const title = h('h3', { class: 'pl-t' }), pos = h('span', { class: 'muted small pl-pos', 'aria-live': 'polite' });
    const prev = iconBtn('left', 'Pagina precedente', () => go(-1)), next = iconBtn('right', 'Pagina successiva', () => go(1));
    const zLbl = h('span', { class: 'pl-z small' });
    const zout = iconBtn('zoomout', 'Riduci', () => setZoom(zoom / 1.5)), zin = iconBtn('zoomin', 'Ingrandisci', () => setZoom(zoom * 1.5)), zfit = iconBtn('fit', 'Adatta alla finestra', () => setZoom(1));
    const close = iconBtn('x', 'Chiudi', () => m.close());
    const m = modal([h('div', { class: 'pl-head' }, title, pos, h('span', { class: 'grow' }), zout, zLbl, zin, zfit, close),
      h('div', { class: 'pl-body' }, prev, view, next)], { cls: 'pl-modal' });
    m.box.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowLeft' && zoom === 1) { e.preventDefault(); go(-1); }
      else if (e.key === 'ArrowRight' && zoom === 1) { e.preventDefault(); go(1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(zoom * 1.5); }
      else if (e.key === '-') { e.preventDefault(); setZoom(zoom / 1.5); }
      else if (e.key === '0') { e.preventDefault(); setZoom(1); }
    });
    // al tocco: scorrimento orizzontale veloce a zoom 1 = pagina accanto
    let sx = null;
    view.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && zoom === 1) sx = [e.clientX, e.clientY]; });
    view.addEventListener('pointerup', e => { if (!sx) return; const dx = e.clientX - sx[0], dy = e.clientY - sx[1]; sx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? 1 : -1); });
    view.addEventListener('dblclick', () => setZoom(zoom === 1 ? 2.25 : 1));
    function go(d) { const j = Math.max(0, Math.min(list.length - 1, i + d)); if (j === i) return; i = j; zoom = 1; draw(); }
    function setZoom(z) { zoom = Math.max(1, Math.min(6, z)); draw(); }
    async function draw() {
      const g = ++gen, e = list[i];
      title.textContent = typeof e.label === 'function' ? e.label(e.p) : e.label;
      pos.textContent = list.length > 1 ? `${i + 1} di ${list.length}` : '';
      prev.disabled = i === 0; next.disabled = i === list.length - 1; prev.hidden = next.hidden = list.length < 2;
      zLbl.textContent = Math.round(zoom * 100) + '%'; zout.disabled = zfit.disabled = zoom === 1; zin.disabled = zoom >= 6;
      try {
        const W = Math.max(200, view.clientWidth - 16), H = Math.max(200, view.clientHeight - 16);
        const xrot = ((typeof e.rot === 'function' ? e.rot() : e.rot || 0) % 360 + 360) % 360;
        if (e.urls) {   // immagini (Unisci, Immagini in PDF): si disegnano girate come nella miniatura
          const im = new Image(); im.src = e.urls[e.p - 1]; await im.decode(); if (g !== gen) return;
          const sw = xrot % 180 ? im.naturalHeight : im.naturalWidth, sh = xrot % 180 ? im.naturalWidth : im.naturalHeight;
          const css = Math.min(W / sw, H / sh, 4) * zoom, k = Math.min(1, Math.sqrt(MAX_CANVAS_PX / (sw * sh)));
          const c = h('canvas', { class: 'pl-cv', width: Math.round(sw * k), height: Math.round(sh * k), style: { width: Math.round(sw * css) + 'px', height: Math.round(sh * css) + 'px' }, role: 'img', 'aria-label': title.textContent });
          const ctx = c.getContext('2d'); ctx.translate(c.width / 2, c.height / 2); ctx.rotate(xrot * Math.PI / 180); ctx.scale(k, k); ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
          view.replaceChildren(c); view.classList.toggle('zoomed', zoom > 1); return;
        }
        const page = await e.pdfjs.getPage(e.p); if (g !== gen) return;
        const rot = (page.rotate + xrot) % 360;
        const v1 = page.getViewport({ scale: 1, rotation: rot });
        const fit = Math.min(W / v1.width, H / v1.height), css = fit * zoom, dpr = Math.min(2, devicePixelRatio || 1);
        let sc = css * dpr; const px = v1.width * v1.height * sc * sc; if (px > MAX_CANVAS_PX) sc *= Math.sqrt(MAX_CANVAS_PX / px);
        const vp = page.getViewport({ scale: sc, rotation: rot });
        const c = h('canvas', { class: 'pl-cv', width: Math.round(vp.width), height: Math.round(vp.height), style: { width: Math.round(v1.width * css) + 'px', height: Math.round(v1.height * css) + 'px' }, role: 'img', 'aria-label': title.textContent });
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise; if (g !== gen) return;
        // si tiene il centro della vista quando si ingrandisce
        const cx = view.scrollWidth ? (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth : .5, cy = view.scrollHeight ? (view.scrollTop + view.clientHeight / 2) / view.scrollHeight : .5;
        view.replaceChildren(c); view.classList.toggle('zoomed', zoom > 1);
        view.scrollLeft = cx * view.scrollWidth - view.clientWidth / 2; view.scrollTop = cy * view.scrollHeight - view.clientHeight / 2;
      } catch (err) { if (g === gen) view.replaceChildren(h('div', { class: 'muted pl-err' }, 'Anteprima non disponibile per questa pagina.')); }
    }
    requestAnimationFrame(() => { draw(); view.focus({ preventScroll: true }); });
    return m;
  },
};

