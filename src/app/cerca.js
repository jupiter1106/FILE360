import { Moduli, Stato, carica, siApre, toast } from './avvio.js';
import { normalize, oneEditAway, stem, words } from './cerca/parole.js';
import { Flow, docAttivo } from './documento-attivo.js';
import { IS_TOUCH, PAGES, aggiungiStile, h, ic } from './fondamenta.js';
import { handoff, nav, routeId } from './navigazione.js';
import { Favs, Recents } from './preferiti-comandi.js';
import { RicetteCorpo } from './ricette.js';
import { SHORT_DESC, TOOLS } from './strumenti-elenco.js';
import STILE_DEL_MODULO from '../stile/moduli/app-cerca.css';
aggiungiStile(STILE_DEL_MODULO, 'app-cerca');
/* file360 · la ricerca (Ctrl K): finestra, classifica e sinonimi. Arriva alla prima ricerca; nel nucleo restano la facciata Cmd e le scorciatoie */
/* sinonimi e parole che un utente italiano digita davvero */
export const CMD_SYNONYMS = {
  rilevaai: [
    'rilevatore ai',
    'rilevatore di intelligenza artificiale',
    'testo scritto con l’ai',
    'scritto con chatgpt',
    'scritto con claude',
    'testo generato dall’intelligenza artificiale',
    'ai detector',
    'gpt detector',
    'compilatio',
    'antiplagio',
    'plagio',
    'copiato',
    'compito copiato',
    'tesina copiata',
    'verificare se un testo è stato scritto dall’ai',
    'chatgpt',
    'claude',
    'gemini',
    'intelligenza artificiale',
  ],
  passa: [
    'passare file dal telefono al computer',
    'trasferire foto dal telefono al pc',
    'mandare file al telefono',
    'airdrop',
    'condividere file senza cavo',
    'telefono computer',
    'qr code collegare',
    'foto dal cellulare al computer',
    'inviare file iphone windows',
    'senza whatsapp',
    'trasferimento file wifi',
  ],
  daticontratto: [
    'leggere contratto',
    'dati del contratto',
    'estrarre dati contratto',
    'scadenza contratto',
    'durata contratto',
    'parti del contratto',
    'riassunto contratto',
    'scheda contratto',
    'rinnovo tacito',
    'disdetta contratto',
    'preavviso recesso',
    'canone corrispettivo',
    'penali contratto',
    'foro competente',
    'scadenzario contratti',
    'contratti in excel',
  ],
  leggicontratto: [
    'clausole vessatorie',
    'controllare contratto',
    'analisi contratto',
    'contratto di affitto da firmare',
    'clausole nulle',
    'deposito cauzionale massimo',
    'foro competente',
    'rinnovo tacito',
    'penale contratto',
    'recesso inquilino',
    'contratto da firmare',
    'revisione contratto',
    'clausole illegittime',
    'doppia firma 1341',
  ],
  dividizip: [
    'creare zip',
    'crea zip',
    'fare uno zip',
    'comprimere cartella',
    'comprimere una cartella',
    'cartella in zip',
    'zippare',
    'zippare cartella',
    'mettere in zip',
    'file in zip',
    'archivio zip',
    'dividere zip',
    'dividi zip',
    'zip in più parti',
    'spezzare zip',
    'splittare zip',
    'split zip',
    'zip troppo grande',
    'archivio troppo grande',
    'dividere archivio',
    'zip pec',
    'allegato troppo grande per la pec',
    'limite pec',
    'limite allegati',
    '30 mb',
    'zip a pezzi',
    'estrarre zip',
    'estrai zip',
    'aprire zip',
    'apri zip',
    'decomprimere',
    'scompattare',
    'unzip',
    'zip con password',
    'password zip',
    'proteggere con password',
    'cartella con password',
    'zip protetto',
    'aprire zip protetto',
    'zip aes',
    'zip',
  ],
  autentica: [
    'pdf modificato',
    'pdf falso',
    'documento falso',
    'fattura falsa',
    'certificato falso',
    'pdf contraffatto',
    'pdf alterato',
    'verificare autenticità',
    'autenticità documento',
    'controllare se un pdf è originale',
    'versioni precedenti pdf',
    'modificato dopo la firma',
    'metadati pdf',
    'data creazione pdf',
    'chi ha modificato il pdf',
    'manomissione',
    'falsificazione',
  ],
  incassi: [
    'riconciliazione bancaria',
    'riconciliazione banca fatture',
    'fatture incassate',
    'fatture non pagate',
    'fatture scadute',
    'clienti che non pagano',
    'sollecito di pagamento',
    'solleciti',
    'scadenzario incassi',
    'crediti scaduti',
    'chi non mi ha pagato',
    'estratto conto e fatture',
    'abbinare bonifici alle fatture',
    'insoluti',
  ],
  vendite: [
    'analisi acquisti',
    'analisi fornitori',
    'fornitori',
    'fatture passive',
    'fatture di acquisto',
    'spese per fornitore',
    'rincari fornitori',
    'cassa prevista',
    'iva da versare',
    'vendite e acquisti',
    'analisi vendite',
    'analisi delle vendite',
    'statistiche vendite',
    'statistiche fatture',
    'fatturato',
    'analisi fatturato',
    'fatturato per cliente',
    'mappa clienti',
    'mappa dei clienti',
    'dove sono i clienti',
    'clienti migliori',
    'clienti persi',
    'clienti che non comprano più',
    'clienti da ricontattare',
    'clienti inattivi',
    'prodotti più venduti',
    'stagionalità vendite',
    'andamento vendite',
    'previsione vendite',
    'business intelligence',
    'cruscotto vendite',
    'dashboard fatture',
    'fatture attive',
    'fatture emesse',
    'curva abc clienti',
    'pareto clienti',
  ],
  contratto: [
    'contratto di affitto',
    'contratto di locazione',
    'affitto',
    'affittare',
    'locazione',
    'affittare casa',
    'contratto 4+4',
    'contratto 3+2',
    'canone concordato',
    'contratto transitorio',
    'affitto studenti',
    'contratto studenti',
    'comodato',
    'comodato d’uso',
    'comodato gratuito',
    'comodato a un figlio',
    'affitto negozio',
    'locazione commerciale',
    'affitto ufficio',
    'inquilino',
    'cedolare secca',
    'contratto casa',
  ],
  raccogli: [
    'evidenzia e raccogli',
    'evidenziare e copiare',
    'riassunto',
    'riassumere',
    'appunti',
    'schema',
    'studiare',
    'studio',
    'ripasso',
    'ripassare',
    'flashcard',
    'anki',
    'schede',
    'estrarre evidenziature',
    'parti importanti',
    'ritaglio',
    'screenshot',
    'citazioni',
    'bibliografia',
    'ricerca',
    'sintesi',
  ],
  annota: [
    'commenti',
    'commentare',
    'annotare',
    'annotazioni',
    'note',
    'evidenziare',
    'evidenziatore',
    'sottolineare',
    'barrare',
    'revisione',
    'correzioni',
    'osservazioni',
    'post-it',
    'nota adesiva',
  ],
  pdftesto: ['pdf in testo', 'pdf in txt', 'pdf in html', 'estrarre il testo', 'copiare il testo', 'solo testo', 'testo semplice', 'pagina web', 'txt', 'html'],
  pdfppt: ['pdf in powerpoint', 'pdf in pptx', 'pdf in presentazione', 'pdf in diapositive', 'slide', 'presentazione dal pdf', 'pptx', 'proiettare'],
  filigrana: [
    'filigrana',
    'watermark',
    'scritta copia',
    'bozza',
    'riservato',
    'timbro su tutte le pagine',
    'logo su tutte le pagine',
    'marchio',
    'copia conforme scritta',
    'scritta in diagonale',
    'proteggere da copia scritta',
  ],
  officepdf: [
    'powerpoint in pdf',
    'pptx in pdf',
    'presentazione in pdf',
    'slide in pdf',
    'diapositive in pdf',
    'word in pdf',
    'docx in pdf',
    'excel in pdf',
    'xlsx in pdf',
    'foglio excel in pdf',
    'documento in pdf',
    'testo in pdf',
    'html in pdf',
    'pagina web in pdf',
    'markdown in pdf',
    'csv in pdf',
    'stampare in pdf',
    'office in pdf',
    'docx',
    'xlsx',
  ],
  estrattoconto: [
    'estratto conto',
    'movimenti bancari',
    'conto corrente in excel',
    'riconciliazione',
    'movimenti banca excel',
    'lista movimenti',
    'banca',
    'conto corrente',
    'movimenti',
    'home banking',
    'saldo',
  ],
  f24: [
    'f24',
    'modello f24',
    'codici tributo',
    'cu',
    'certificazione unica',
    '730',
    'redditi pf',
    'unico',
    'irap',
    'dichiarazione iva',
    'quadri dichiarazione',
    'righi dichiarazione',
    'dichiarazione dei redditi',
    'modello 730',
    'tributi',
    'versamenti',
    'imposte',
  ],
  visure: [
    'visura camerale',
    'visura catastale',
    'catasto',
    'rendita catastale',
    'registro imprese',
    'camera di commercio',
    'valore imu',
    'foglio particella',
    'visura',
    'catastale',
    'camerale',
    'immobile',
    'rendita',
  ],
  laboratorio: [
    'analisi del sangue',
    'esami del sangue',
    'referto',
    'valori di laboratorio',
    'emocromo',
    'colesterolo',
    'glicemia',
    'analisi',
    'referti',
    'valori sangue',
    'esami clinici',
    'andamento esami',
  ],
  qrsepa: [
    'qr code pagamento',
    'qr bonifico',
    'codice qr iban',
    'epc qr',
    'pagamento con qr',
    'qr fattura',
    'qr code',
    'codice qr',
    'bonifico',
    'iban qr',
    'pagare con qr',
  ],
  conforme: [
    'copia conforme',
    'attestazione di conformità',
    "conforme all'originale",
    'dichiarazione di conformità',
    'pct',
    'copia autentica',
    'conformità',
    'autentica',
    'attestare',
    'attestazione',
    'copia uso legale',
  ],
  misure: [
    'misurare',
    'scala',
    'quote',
    'distanza',
    'superficie',
    'area',
    'metri quadri',
    'planimetria',
    'tavola cad',
    'misurazione',
    'metri',
    'calcolare area',
    'distanze',
    'scala grafica',
  ],
  conta: [
    'contare parole',
    'numero di parole',
    'caratteri',
    'battute',
    'cartelle editoriali',
    'conteggio caratteri',
    'word count',
    'conteggio',
    'quante parole',
    'quanti caratteri',
    'lunghezza testo',
    'battute spazi inclusi',
  ],
  tesi: [
    'tesi di laurea',
    'frontespizio',
    'formato tesi',
    'modello tesi',
    'margini tesi',
    'tesina',
    'elaborato finale',
    'laurea',
    'università',
    'relatore',
    'impaginare tesi',
    'controllo tesi',
  ],
  vettoriale: [
    'svg',
    'vettorializzare',
    'vettoriale',
    'timbro',
    'logo',
    'png trasparente',
    'togliere sfondo',
    'scontornare',
    'firma scansionata',
    'sfondo trasparente',
    'scontornare logo',
    'vettorizzare',
    'trasformare in vettoriale',
    'timbro digitale',
  ],
  tavola: [
    'stampa tavola',
    'poster',
    'a0 su a4',
    'a1 su a3',
    'stampa in scala',
    'affianca fogli',
    'stampare grande',
    'tavola grande',
    'plotter',
    'a0',
    'a1',
    'tassellare',
    'stampa su più fogli',
    'più fogli',
  ],
  unisci: [
    'unire',
    'merge',
    'combina',
    'unisci pdf',
    'metti insieme',
    'accorpa documenti',
    'unisci file',
    'accorpare',
    'unico file',
    'combinare',
    'fondere',
    'fusione',
    'raggruppare',
    'assemblare',
    'allegare insieme',
    'tanti file in uno',
    'più file in uno',
    'concatenare',
    'attaccare',
    'un solo pdf',
  ],
  dividi: [
    'dividere',
    'split',
    'separa',
    'spezza',
    'estrai pagine',
    'separa le pagine',
    'crea pdf separati',
    'separare',
    'estrarre pagina',
    'spezzare',
    'suddividere',
    'frazionare',
    'capitoli',
    'parti',
    'singole pagine',
    'alcune pagine',
    'salvare pagine',
    'tagliare il pdf',
    'dividere per',
  ],
  comprimi: [
    'comprimere',
    'riduci',
    'ridurre peso',
    'riduci dimensioni',
    'alleggerisci',
    'file troppo grande',
    'limite allegati',
    'ottimizza peso',
    'size',
    'pesante',
    'pesa troppo',
    'compressione',
    'dimensione file',
    'megabyte',
    'mb',
    'alleggerire',
    'allegato troppo grande',
    'ridurre dimensione',
    'invio email',
  ],
  modifica: [
    'modificare',
    'editare',
    'testo',
    'riscrivere',
    'cambiare testo',
    'aggiungere testo',
    'scrivere sul pdf',
    'inserire firma',
    'aggiungere immagine',
    'correggere',
    'errore nel testo',
    'cambiare parola',
    'sostituire parola',
    'trova e sostituisci',
    'editor',
    'firma',
    'firmare',
    'logo',
    'immagine nel pdf',
    'evidenziare',
    'sottolineare',
    'annotare',
    'note',
    'cancellare testo',
    'timbro sul pdf',
    'scrivere',
  ],
  ocr: [
    'riconoscere',
    'riconoscimento caratteri',
    'scansione',
    'scansioni',
    'scanner',
    'foto a testo',
    'immagine in testo',
    'ricercabile',
    'ocr pdf',
    'copiare testo',
    'scansionato',
    'testo selezionabile',
    'leggere testo',
    'trascrivere',
    'testo da immagine',
    'testo da foto',
    'cercare nel pdf',
    'rendere ricercabile',
    'digitalizzare',
    'convertire scansione',
  ],
  excel: [
    'tabella',
    'tabelle',
    'foglio',
    'xlsx',
    'estrai tabella',
    'converti tabella',
    'esporta excel',
    'estrarre tabella',
    'xls',
    'foglio di calcolo',
    'fogli di calcolo',
    'csv',
    'colonne',
    'righe e colonne',
    'dati in tabella',
  ],
  word: [
    'docx',
    'documento word',
    'modificabile',
    'converti in word',
    'modificare in word',
    'doc',
    'in word',
    'editabile',
    'convertire in documento',
    'testo modificabile',
    'word',
  ],
  oscura: [
    'oscurare',
    'redact',
    'cancellare dati',
    'nascondere',
    'blackout',
    'privacy',
    'iban',
    'codice fiscale',
    'dati personali',
    'anonimizzare',
    'rimuovi dati sensibili',
    'censurare',
    'censura',
    'coprire',
    'annerire',
    'nascondere nomi',
    'togliere dati',
    'gdpr',
    'dati sensibili',
    'pubblicare atto',
    'omissis',
  ],
  fatture: [
    'fattura',
    'xml',
    'p7m',
    'fe',
    'fattura elettronica',
    'cassetto',
    'fatturazione elettronica',
    'leggere fattura',
    'fatturapa',
    'fattura pa',
    'sdi',
    'sistema di interscambio',
    'fatture xml',
    'stampare fattura',
    'fattura leggibile',
    'zip fatture',
    'ricevute',
  ],
  xbrl: [
    'bilancio',
    'xbrl',
    'nota integrativa',
    'bilancio depositato',
    'bilancio xbrl',
    'bilancio europeo',
    'camera di commercio bilancio',
    'bilancio in excel',
  ],
  firme: [
    'verifica firma',
    'p7m',
    'firmato',
    'cades',
    'pades',
    'verificare certificato',
    'busta crittografica',
    'aprire p7m',
    'estrarre',
    'firma digitale',
    'file firmato',
    'verificare firma',
    'estrarre pdf da p7m',
    '.p7m',
    'certificato firma',
    'firma valida',
  ],
  pdfa: [
    'pdf/a',
    'conservazione',
    'pec',
    'archiviazione',
    'formato archivio',
    'processo telematico',
    'deposito telematico',
    'conservazione sostitutiva',
    'pubblica amministrazione',
    'pa',
    'agenzia delle entrate',
    'comunica',
    'pdf a',
    'pdfa',
    'archivio',
    'tribunale',
    'deposito',
    'formato pec',
  ],
  verificapdfa: [
    'controlla pdf/a',
    'validare pdf/a',
    'verifica conformità',
    'controllo conformità pdfa',
    'controllare pdf/a',
    'verificare pdf/a',
    'validazione pdf/a',
    'conforme pdf/a',
    'è pdf/a',
    'verificare conformità',
    'validatore',
    'controllo pdf/a',
  ],
  ruota: [
    'ruotare',
    'raddrizzare',
    'orientamento',
    'gira',
    'pagina capovolta',
    'metti dritto',
    'girare',
    'capovolgere',
    'capovolta',
    'rotazione',
    'al contrario',
    'sottosopra',
    'orizzontale',
    'verticale',
    'storta pagina',
    '90 gradi',
    'girata',
  ],
  ordina: [
    'riordinare',
    'organizza',
    'pagine',
    'sposta pagine',
    'elimina pagina',
    'duplica pagina',
    'riordina pagine',
    'eliminare pagina',
    'togliere pagina',
    'pagina bianca',
    'aggiungere pagina',
    'cambiare ordine',
    'spostare pagina',
    'riordino',
    'ordine pagine',
    'cancellare pagina',
    'rimuovere pagina',
    'pagina vuota',
    'inserire pagina',
    'duplicare',
  ],
  numeri: [
    'numerazione',
    'intestazione',
    'piè di pagina',
    'header',
    'footer',
    'numero pagina',
    'numerare',
    'numeri pagina',
    'paginazione',
    'intestazione e piè di pagina',
    'data in fondo',
    'titolo in alto',
  ],
  proteggi: [
    'password',
    'blocca',
    'sblocca',
    'cripta',
    'proteggi pdf',
    'togli password',
    'rimuovi password',
    'metti password',
    'impedisci copia',
    'togliere password',
    'rimuovere password',
    'proteggere',
    'sicurezza',
    'cifrare',
    'crittografare',
    'bloccare',
    'sbloccare',
    'aprire pdf protetto',
    'permessi',
    'impedire stampa',
  ],
  migliora: [
    'nitidezza',
    'scansione storta',
    'deskew',
    'pulisci',
    'togli ombre',
    'raddrizza foto',
    'bianco e nero',
    'schiarire',
    'contrasto',
    'pulire scansione',
    'ombre',
    'foto storta',
    'raddrizzare documento',
    'migliorare leggibilità',
    'sbiadita',
    'macchie',
  ],
  immagini: [
    'foto in pdf',
    'jpg in pdf',
    'png in pdf',
    'scansioni in pdf',
    'crea pdf da immagini',
    'immagine in pdf',
    'immagini in pdf',
    'fotografie',
    'heic',
    'scatti',
    'galleria',
    'da foto a pdf',
    'png',
    'jpeg',
  ],
  immaginipdf: [
    'pdf in jpg',
    'esporta immagini',
    'estrai immagini',
    'salva pagina come immagine',
    'in immagini',
    'pdf in png',
    'come immagine',
    'come png',
    'come jpg',
    'esportare pagine',
    'convertire in foto',
    'jpg',
  ],
  confronta: [
    'differenze',
    'confronto',
    'versioni',
    'confronta documenti',
    'trova modifiche',
    'confrontare',
    'differenza',
    'paragonare',
    'cosa è cambiato',
    'modifiche tra',
    'due versioni',
    'vecchia e nuova versione',
    'revisione',
  ],
  estrai: [
    'estrazione',
    'dati',
    'importi',
    'codici',
    'iban',
    'partita iva',
    'codice fiscale',
    'estrai informazioni',
    'estrarre dati',
    'leggere dati',
    'informazioni dal documento',
    'campi dal documento',
  ],
  analisi: [
    'indici',
    'bilancio',
    'flussi',
    'valutazione',
    'analisi aziendale',
    'situazione economica',
    'stato patrimoniale',
    'analisi di bilancio',
    'indici di bilancio',
    'redditività',
    'liquidità',
    'rating',
  ],
  moduli: [
    'compila',
    'form',
    'campi',
    'compilabile',
    'modulo pdf',
    'compilare modulo',
    'riempire',
    'modulo',
    'modulistica',
    'domanda',
    'campi da compilare',
    'compilare',
    'spuntare caselle',
  ],
  assistente: [
    'aiuto',
    'pec',
    'portali',
    'guida',
    'fai tu',
    'come faccio',
    'procedura',
    'prepara per invio',
    'non so',
    'aiutami',
    'consiglio',
    'cosa fare',
    'automatico',
  ],
  impagina: [
    'libretto',
    'a4',
    'n-up',
    'più pagine',
    'due pagine per foglio',
    'stampa fronte retro',
    'adatta formato',
    'opuscolo',
    'booklet',
    'stampa a libretto',
    'più pagine per foglio',
    'ridimensionare pagine',
    'formato pagina',
    'margini',
  ],
};

export const CmdPalette = (() => {
  let open = false,
    el = null,
    items = [],
    idx = 0,
    mosso = false, // si è scelto con le frecce: ridisegnando resta la stessa voce
    voci = {}, // le voci che non sono strumenti: ultimi lavori, frasi da provare, «Scegli tu» → { testo, icona, fai }
    q = '';
  let inputEl = null,
    statusEl = null,
    clearEl = null,
    returnFocus = null;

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
      setTimeout(() => {
        if (node.parentNode) node.remove();
      }, 180);
      el = null;
    }
    inputEl = null;
    statusEl = null;
    clearEl = null;
    document.removeEventListener('keydown', onKey, true);
    if (restoreFocus && focusBack && focusBack.isConnected && typeof focusBack.focus === 'function') {
      requestAnimationFrame(() => {
        try {
          focusBack.focus({ preventScroll: true });
        } catch {
          focusBack.focus();
        }
      });
    }
  };

  // oltre agli strumenti: le pagine del tuo lavoro (progetti, ricette, attività) e le ricette salvate
  // con un documento aperto la ricerca capisce anche i comandi («ruota 3-5 a destra», «comprimi per PEC»): comandi.js
  let comando = null;
  // (su una foto, una fattura o più file: comandi/su-file.js)
  const leggiComando = () => (comando = (q.trim() && Moduli.Comandi?.capisci(q)) || null);
  const siScrive = () => Flow.active() || (!Stato.strumento && (docAttivo.WB.length > 0 || routeId() === 'apri'));
  const extraIds = () => [...Object.keys(PAGES).map(k => 'page:' + k), ...RicetteCorpo.list().map(r => 'recipe:' + r.id)];
  const info = id => {
    if (id === 'cmd:0') return comando && { title: comando.titolo, desc: comando.desc, hue: TOOLS[comando.tool]?.hue || 'var(--accent)', icon: comando.icona };
    if (id.startsWith('page:')) {
      const P = PAGES[id.slice(5)];
      return (
        P && {
          title: P.title,
          desc: P.desc,
          hue: P.hue,
          icon: P.icon,
          words:
            {
              progetti: 'progetto progetti lavoro salvati versioni cronologia riprendi workspace',
              ricette: 'ricetta ricette automazione sequenza passaggi chiusura mensile cartella batch',
              attivita: 'attività registro log storico operazioni audit csv json sha',
            }[id.slice(5)] || '',
        }
      );
    }
    if (id.startsWith('recipe:')) {
      const r = RicetteCorpo.get(id.slice(7));
      return (
        r && {
          title: Flow.active() ? `Applica la ricetta «${r.name}»` : `Ricetta «${r.name}»`,
          desc: RicetteCorpo.stepsText(r),
          hue: '#7C3AED',
          icon: 'recipe',
          words: 'ricetta esegui applica ' + r.name,
        }
      );
    }
    const t = TOOLS[id];
    return t && { title: t.title, desc: SHORT_DESC[id] || t.desc || '', hue: t.hue, icon: t.icon };
  };
  const scoreExtra = (id, query) => {
    const x = info(id);
    if (!x) return 0;
    const hay = normalize(x.title + ' ' + x.desc + ' ' + x.words),
      parts = words(query);
    let n = 0;
    for (const w of parts) if (hay.split(' ').some(h2 => h2.startsWith(w) || (w.length >= 4 && oneEditAway(w, h2)))) n++;
    return parts.length && n === parts.length ? 20 + n * 6 : n ? 4 * n - (parts.length - n) * 6 : 0;
  };
  let DF = null;
  const rarity = st => {
    if (!DF) {
      DF = new Map();
      for (const id of Object.keys(TOOLS)) {
        const t = TOOLS[id];
        for (const w of new Set(words(t.title + ' ' + (t.short || '') + ' ' + (CMD_SYNONYMS[id] || []).join(' ')).map(stem))) DF.set(w, (DF.get(w) || 0) + 1);
      }
    }
    const n = DF.get(st) || 1;
    return n <= 1 ? 1 : n === 2 ? 0.85 : n <= 4 ? 0.65 : 0.45;
  };
  const score = (id, query) => {
    if (id.startsWith('page:') || id.startsWith('recipe:')) return scoreExtra(id, query);
    const t = TOOLS[id];
    if (!t) return 0;
    const title = normalize(t.title || ''),
      short = normalize(t.short || ''),
      desc = normalize((SHORT_DESC[id] || t.desc || '') + ' ' + id),
      aliases = (CMD_SYNONYMS[id] || []).map(x => words(x).join(' '));
    const phrase = words(query).join(' ');
    const parts = words(query);
    const titleWords = new Set(words((t.title || '') + ' ' + (t.short || '') + ' ' + id));
    const aliasWords = new Set(aliases.flatMap(words));
    const descWords = new Set(words((SHORT_DESC[id] || t.desc || '') + ' ' + id));
    const fuzzyWords = [...titleWords, ...aliasWords];
    const titleStems = new Set([...titleWords].map(stem)),
      aliasStems = new Set([...aliasWords].map(stem));
    let total = 0,
      matched = 0;

    for (const p of parts) {
      let best = 0;
      const ps = stem(p);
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
      if (best) {
        total += best * rarity(ps);
        matched++;
      }
    }

    let phraseBoost = 0;
    if (phrase.length >= 3 && title.includes(phrase)) phraseBoost = 28;
    else if (phrase.length >= 3 && aliases.some(a => a.includes(phrase))) phraseBoost = 23;
    else if (phrase.length >= 3 && desc.includes(phrase)) phraseBoost = 10;
    if (!matched && !phraseBoost) return 0;
    total += phraseBoost;
    // direzione della conversione: «pdf in jpg» cerca un «PDF in …», «jpg in pdf» un «… in PDF» (le parole sono le stesse)
    const raw = normalize(query);
    const fromPdf = /\bpdf (?:in|a|to|come) [a-z]/.test(raw),
      toPdf = /[a-z] (?:in|a|to) pdf\b/.test(raw);
    if (fromPdf && !toPdf)
      total += /^pdf in /i.test(t.title) ? 18 : / in pdf$/i.test(t.title) ? -18 : 0; // e la direzione contraria pesa contro
    else if (toPdf && !fromPdf) total += / in pdf$/i.test(t.title) ? 18 : /^pdf in /i.test(t.title) ? -18 : 0;
    total -= Math.max(0, parts.length - matched) * 13; // le ricerche composte possono mostrare più azioni pertinenti
    if (Favs.has(id)) total += 6;
    const ri = Recents.get().indexOf(id);
    if (ri >= 0) total += Math.max(0, 5 - ri);
    return total;
  };

  const pick = id => {
    if (voci[id]) return voci[id].fai();
    if (id === 'cmd:0') {
      const c = comando;
      if (c.ko) return toast(c.ko, 'error');
      close();
      return Moduli.Comandi.esegui(c);
    }
    close({ restoreFocus: false });
    if (id && id.startsWith('page:')) {
      nav(id.slice(5));
      return;
    }
    if (id && id.startsWith('recipe:')) {
      // con un documento aperto si applica a quello
      if (Flow.active()) return carica('ricettaQui').then(m => m.ricettaQui(RicetteCorpo.get(id.slice(7))));
      nav('ricette');
      setTimeout(() => {
        const c = document.querySelector(`.rc-card[data-id="${id.slice(7)}"]`);
        if (c) {
          c.scrollIntoView({ block: 'center' });
          c.classList.add('flash');
          setTimeout(() => c.classList.remove('flash'), 1600);
        }
      }, 300);
      return;
    }
    if (id && TOOLS[id]) {
      Recents.push(id);
      const su = Moduli.Comandi?.suFile();
      if (su?.adatto(id)) handoff(id, su.files(id));
      else Flow.go(id);
    }
  };

  const setQuery = value => {
    q = String(value || '');
    mosso = false;
    if (inputEl) {
      inputEl.value = q;
      inputEl.focus();
    }
    render();
  };

  const render = () => {
    if (!el) return;
    const listEl = el.querySelector('.cmd-list');
    const query = q.trim();
    const era = mosso ? items[idx] : null;
    voci = {};
    const ordered = !query
      ? (() => {
          const favs = Favs.list();
          const rec = Recents.get().filter(id => !favs.includes(id));
          const rest = Object.keys(TOOLS)
            .filter(id => !favs.includes(id) && !rec.includes(id))
            .sort((a, b) => TOOLS[a].title.localeCompare(TOOLS[b].title, 'it'));
          return [...favs, ...rec, ...rest, ...extraIds().filter(x => x.startsWith('page:'))];
        })()
      : [...Object.keys(TOOLS), ...extraIds()]
          .map(id => ({ id, s: score(id, query) }))
          .filter(x => x.s > 0)
          .sort((a, b) => b.s - a.s || info(a.id).title.localeCompare(info(b.id).title, 'it'))
          // chi c'entra molto meno del primo è rumore: «ZIP» per «comprimi», «Filigrana» per «proteggi pdf»
          .filter((x, i, l) => x.s >= 0.4 * l[0].s)
          .map(x => x.id);
    // il comando capito: in cima se la frase dice tutto, dopo lo strumento se è solo un verbo («comprimi»)
    // capita la frase intera si vede solo il comando: gli strumenti trovati per una parola in comune («ZIP» sotto «ruota tutto
    // e comprimi per PEC») sarebbero solo d'intralcio
    items = ordered;
    if (leggiComando())
      if (comando.sicuro) items = ['cmd:0'];
      else ordered.splice(1, 0, 'cmd:0');
    /* sopra gli strumenti, con un documento aperto: i lavori già fatti (al posto di altrettante frasi) e le frasi da provare.
       Sono voci dell'elenco come le altre: ci arrivano le frecce, Invio e il lettore di schermo */
    const metti = (tipo, l) => l.map((x, i) => ((voci[`${tipo}:${i}`] = x), `${tipo}:${i}`));
    let lavori = [],
      frasi = [];
    if (!query && Moduli.Comandi && siScrive()) {
      const suoi = Moduli.Comandi.ultimi(() => close({ restoreFocus: false }));
      lavori = metti('lavoro', suoi);
      frasi = metti(
        'frase',
        Moduli.Comandi.esempi(suoi.map(x => x.id)).map(x => ({ testo: x, fai: () => setQuery(x) })),
      );
    }
    // chi vuole scegliere da sé (un’altra posizione, un altro livello) apre lo strumento di quel comando
    const suo = items[0] === 'cmd:0' && comando.passi.length === 1 && !comando.passi[0].fuori && comando.tool;
    const scegliTu = suo ? metti('scegli', [{ testo: `Scegli tu in «${TOOLS[suo].short || TOOLS[suo].title}»`, fai: () => pick(suo) }]) : [];
    const quanti = items.length;
    if (!quanti)
      frasi = metti(
        'frase',
        ['peso', 'scansione', 'firma', 'fattura', 'IBAN', 'bilancio'].map(x => ({ testo: x, fai: () => setQuery(x) })),
      );
    items = [...lavori, ...frasi, ...items, ...scegliTu];
    // si parte dal primo lavoro da rifare, altrimenti dal primo strumento: una frase d'esempio si sceglie, non parte da sola
    const prima = !lavori.length && quanti ? frasi.length : 0;
    if (!mosso || !items.includes(era)) idx = prima;
    else idx = items.indexOf(era);
    const opzione = id => {
      const i = items.indexOf(id);
      return {
        id: 'cmd-option-' + id,
        type: 'button',
        role: 'option',
        'aria-selected': String(i === idx),
        'aria-posinset': i + 1,
        'aria-setsize': items.length,
        tabindex: -1,
        onclick: () => pick(id),
      };
    };
    const etichette = (titolo, ids, classe = '', stile = null) =>
      h(
        'div',
        { class: 'cmd-empty-tags' + classe, role: 'group', 'aria-label': titolo, style: stile },
        ids.map(id => h('button', { ...opzione(id), class: id === items[idx] ? 'on' : null, title: voci[id].title }, voci[id].icona, voci[id].testo)),
      );
    const indica = () => {
      const on = items[idx] && listEl.querySelector('#' + CSS.escape('cmd-option-' + items[idx]));
      if (on) inputEl?.setAttribute('aria-activedescendant', on.id);
      else inputEl?.removeAttribute('aria-activedescendant');
      // in cima si vede anche il titolo del gruppo
      if (!mosso || idx < lavori.length + frasi.length) listEl.scrollTop = 0;
      else on?.scrollIntoView({ block: 'nearest' });
    };
    if (clearEl) clearEl.hidden = !query;

    if (!quanti) {
      listEl.replaceChildren(
        h(
          'div',
          { class: 'cmd-empty', role: 'presentation' },
          h('b', {}, 'Non ho trovato uno strumento con queste parole.'),
          'Prova un termine più semplice oppure scegli uno di questi esempi:',
        ),
        etichette('Esempi', frasi, '', { justifyContent: 'center' }),
      );
      indica();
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
        const t = info(id);
        if (!t) return;
        const isTool = !!TOOLS[id];
        const isOn = id === items[idx];
        const option = h(
          'button',
          {
            ...opzione(id),
            class: 'cmd-item' + (isOn ? ' on' : ''),
            style: { '--hue': t.hue },
            'aria-disabled': id === 'cmd:0' && comando.ko ? 'true' : null,
          },
          h('span', { class: 't-ic', 'aria-hidden': 'true' }, ic(t.icon, 18)),
          id === 'cmd:0' && comando.passi.length > 1 && !comando.ko
            ? h(
                'span',
                { class: 'grow' },
                comando.passi.map((p, i) =>
                  h(
                    'span',
                    { style: { display: 'block' } },
                    h('b', {}, p.titolo),
                    ' ',
                    h('span', { class: 'muted small', style: { display: 'inline-block' } }, comando.toccate[i]),
                  ),
                ),
              )
            : h('span', { class: 'grow' }, h('b', {}, t.title), ' ', h('span', { class: 'muted small' }, t.desc)),
          id === 'cmd:0' && !comando.ko ? h('span', { class: 'cmd-fai small' }, isOn ? (IS_TOUCH ? 'Esegui' : 'Invio ↵') : 'Fai subito') : null,
        );
        const starBtn = !isTool
          ? null
          : h(
              'button',
              {
                class: 'fav-star' + (Favs.has(id) ? ' on' : ''),
                type: 'button',
                tabindex: -1,
                'aria-hidden': 'true',
                title: Favs.has(id) ? 'Togli dai preferiti' : 'Aggiungi ai preferiti',
                'aria-label': (Favs.has(id) ? 'Togli dai preferiti: ' : 'Aggiungi ai preferiti: ') + t.title,
                'aria-pressed': String(Favs.has(id)),
                onclick: e => {
                  e.preventDefault();
                  e.stopPropagation();
                  Favs.toggle(id);
                  render();
                  if (inputEl) inputEl.focus();
                },
              },
              ic(Favs.has(id) ? 'star' : 'star-o', 15),
            );
        group.append(h('div', { class: 'cmd-result-row', role: 'none', style: { display: 'flex', alignItems: 'center' } }, option, starBtn));
      });
      nodes.push(group);
    };

    if (!query) {
      const favs = Favs.list();
      section('Preferiti', favs);
      section('Recenti', Recents.get());
      // nell'ordine in cui le frecce li scorrono: il primo evidenziato è il primo della lista
      section(
        'Tutti gli strumenti',
        items.filter(id => TOOLS[id]),
      );
      section(
        'Il tuo lavoro',
        extraIds().filter(x => x.startsWith('page:')),
      );
    } else
      section(
        items[0] === 'cmd:0' ? 'Comando' : 'Risultati',
        items.filter(id => !voci[id]),
      );
    if (suo) nodes.push(etichette('Altre scelte', scegliTu, '', { paddingLeft: '56px' }));
    if (frasi.length)
      nodes.unshift(
        ...(lavori.length
          ? [h('div', { class: 'cmd-group', role: 'presentation' }, `Rifai su ${Moduli.Comandi.suCosa()}`), etichette('Rifai', lavori, ' cmd-ultimi')]
          : []),
        h('div', { class: 'cmd-group', role: 'presentation' }, `Scrivi cosa fare su ${Moduli.Comandi.suCosa()}`),
        etichette('Scrivi cosa fare', frasi, ' cmd-frasi'),
      );

    listEl.replaceChildren(...nodes);
    if (statusEl)
      statusEl.textContent =
        items[0] === 'cmd:0'
          ? comando.ko
            ? 'Così non si può fare'
            : 'Comando capito'
          : query
            ? `${quanti} ${quanti === 1 ? 'risultato' : 'risultati'}`
            : `${quanti} strumenti · preferiti e recenti in cima`;
    indica();
  };

  const onKey = e => {
    if (!open || !el) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = [...el.querySelectorAll('input:not([disabled]),button:not([disabled],[hidden],[tabindex="-1"])')].filter(
        x => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden',
      );
      if (!focusables.length) return;
      const first = focusables[0],
        last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if (e.target !== inputEl) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length) idx = Math.min(items.length - 1, idx + 1);
      mosso = true;
      render();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length) idx = Math.max(0, idx - 1);
      mosso = true;
      render();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (items[idx]) pick(items[idx]);
      return;
    }
  };

  const show = (initialQuery = null) => {
    if (open) {
      if (initialQuery === null) {
        close();
        return;
      }
      setQuery(initialQuery);
      return;
    }
    open = true;
    q = initialQuery == null ? '' : String(initialQuery);
    mosso = false;
    returnFocus = document.activeElement;
    const isMac = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '');
    const inp = h('input', {
      class: 'cmd-input',
      type: 'search',
      role: 'combobox',
      'aria-label': 'Cerca uno strumento o un’operazione',
      'aria-autocomplete': 'list',
      'aria-haspopup': 'listbox',
      'aria-controls': 'cmd-list',
      'aria-expanded': 'true',
      placeholder: siScrive()
        ? innerWidth <= 640
          ? 'Scrivi cosa fare, o cerca'
          : 'Cerca, o scrivi cosa fare' + (Flow.active() ? ': «ruota 3-5 a destra»' : '')
        : 'Cerca per nome o descrivi cosa devi fare…',
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'search',
      value: q,
    });
    const clear = h(
      'button',
      { class: 'cmd-clear', type: 'button', title: 'Svuota ricerca', 'aria-label': 'Svuota ricerca', hidden: !q, onclick: () => setQuery('') },
      ic('x', 16),
    );
    const closeBtn = h(
      'button',
      { class: 'cmd-close', type: 'button', title: 'Chiudi ricerca (Esc)', 'aria-label': 'Chiudi ricerca', onclick: () => close() },
      IS_TOUCH ? 'Chiudi' : 'Esc',
    );
    statusEl = h('span', { class: 'cmd-status', role: 'status', 'aria-live': 'polite' }, '');
    inputEl = inp;
    clearEl = clear;
    el = h(
      'div',
      { id: 'cmd-dialog', class: 'cmd-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cerca uno strumento' },
      h(
        'div',
        { class: 'cmd' },
        h('div', { class: 'cmd-head' }, ic('search', 18), inp, clear, closeBtn),
        h('div', { class: 'cmd-list', id: 'cmd-list', role: 'listbox', 'aria-label': 'Strumenti disponibili' }),
        h(
          'div',
          { class: 'cmd-footer' },
          statusEl,
          h(
            'span',
            { class: 'cmd-help' },
            h('kbd', {}, '↑'),
            ' ',
            h('kbd', {}, '↓'),
            ' sposta · ',
            h('kbd', {}, 'Invio'),
            siScrive() ? ' apri o esegui · ' : ' apri · ',
            h('kbd', {}, isMac ? '⌘ K' : 'Ctrl K'),
            ' cerca',
          ),
        ),
      ),
    );
    document.body.append(el);
    inp.addEventListener('input', () => {
      q = inp.value;
      mosso = false;
      render();
    });
    el.addEventListener('mousedown', e => {
      if (e.target === el) close();
    });
    document.addEventListener('keydown', onKey, true);
    setExpanded(true);
    render();
    siApre(close, () => open);
    if (siScrive() && !Moduli.Comandi) carica('Comandi').then(render, () => {});
    requestAnimationFrame(() => {
      if (!el) return;
      el.classList.add('open');
      inp.focus();
      if (q) inp.setSelectionRange(q.length, q.length);
    });
  };

  // classifica degli strumenti per una ricerca (la stessa dell'elenco): serve anche alla prova di precisione della ricerca
  const rank = query =>
    [...Object.keys(TOOLS)]
      .map(id => ({ id, s: score(id, query) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s || TOOLS[a.id].title.localeCompare(TOOLS[b.id].title, 'it'))
      .map(x => x.id);
  return { show, close, toggle: show, rank, score };
})();
