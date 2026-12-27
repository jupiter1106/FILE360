import { Moduli } from './avvio.js';
/* PiiKit: riconoscimento dei dati personali (Oscura) */
/* =====================================================================
   PiiKit — riconosce i dati personali in un testo (italiano): codici fiscali
   (con il carattere di controllo), partite IVA, IBAN (mod 97), email, telefoni,
   indirizzi, date e luoghi di nascita, documenti d'identità, nomi e cognomi.
   I nomi si trovano in tre modi: dal codice fiscale presente nel documento (le
   consonanti di nome e cognome), dal contesto (Sig., Dott., «il sottoscritto»,
   «Cognome:»…) e da un elenco di nomi propri italiani accanto a un cognome.
   Funzioni pure: detect(text, ctx) → [{ cat, start, end, text, sure }].
   ===================================================================== */
export const PiiKit = (() => {
  const CATS = {
    nome: 'Nomi e cognomi',
    cf: 'Codici fiscali',
    piva: 'Partite IVA',
    iban: 'IBAN',
    email: 'Email',
    tel: 'Telefoni',
    indirizzo: 'Indirizzi',
    nascita: 'Nascita (data e luogo)',
    doc: 'Documenti d’identità',
    targa: 'Targhe',
    carta: 'Carte di pagamento e conti',
    sanita: 'Dati sanitari',
    giudiziari: 'Dati giudiziari',
    particolari: 'Dati particolari (religione, politica, sindacato, origine, vita sessuale)',
    web: 'Indirizzi IP e siti personali',
    utenza: 'Utenze e codici cliente',
    importo: 'Importi in denaro',
    data: 'Altre date',
    segno: 'Firme, timbri e codici QR',
    ente: 'Ditte e società',
    luogo: 'Comuni, province e CAP',
    catasto: 'Dati catastali',
  };
  const ORDER = [
    'email',
    'iban',
    'carta',
    'cf',
    'piva',
    'tel',
    'doc',
    'targa',
    'utenza',
    'web',
    'nascita',
    'indirizzo',
    'catasto',
    'ente',
    'nome',
    'luogo',
    'sanita',
    'giudiziari',
    'particolari',
    'segno',
    'importo',
    'data',
  ];
  // potenzialmente sensibili: si mostrano, ma da scegliere (non oscurati in automatico)
  const SOFT = new Set(['importo', 'data']);

  /* —— codice fiscale —— */
  const ODD = {
    0: 1,
    1: 0,
    2: 5,
    3: 7,
    4: 9,
    5: 13,
    6: 15,
    7: 17,
    8: 19,
    9: 21,
    A: 1,
    B: 0,
    C: 5,
    D: 7,
    E: 9,
    F: 13,
    G: 15,
    H: 17,
    I: 19,
    J: 21,
    K: 2,
    L: 4,
    M: 18,
    N: 20,
    O: 11,
    P: 3,
    Q: 6,
    R: 8,
    S: 12,
    T: 14,
    U: 16,
    V: 10,
    W: 22,
    X: 25,
    Y: 24,
    Z: 23,
  };
  const EVEN = c => (/\d/.test(c) ? +c : c.charCodeAt(0) - 65);
  function cfValid(cf) {
    cf = cf.toUpperCase().replace(/\s/g, '');
    if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(cf)) return false;
    let s = 0;
    for (let i = 0; i < 15; i++) s += i % 2 === 0 ? ODD[cf[i]] : EVEN(cf[i]);
    return String.fromCharCode(65 + (s % 26)) === cf[15];
  }
  const CF_LOOSE = new RegExp(
    '(?<![A-Z0-9])' +
      [
        '[A-Z]',
        '[A-Z]',
        '[A-Z]',
        '[A-Z]',
        '[A-Z]',
        '[A-Z]',
        '[0-9LMNPQRSTUV]',
        '[0-9LMNPQRSTUV]',
        '[ABCDEHLMPRST]',
        '[0-9LMNPQRSTUV]',
        '[0-9LMNPQRSTUV]',
        '[A-Z]',
        '[0-9LMNPQRSTUV]',
        '[0-9LMNPQRSTUV]',
        '[0-9LMNPQRSTUV]',
        '[A-Z]',
      ].join('[ _.|\\-]{0,6}') +
      '(?![A-Z0-9])',
    'gi',
  );
  const V = /[AEIOU]/,
    CONS = s => s.replace(/[^B-DF-HJ-NP-TV-Z]/g, ''),
    VOW = s => s.replace(/[^AEIOU]/g, '');
  const plain = s =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
  function codeSurname(s) {
    s = plain(s);
    return (CONS(s) + VOW(s) + 'XXX').slice(0, 3);
  }
  function codeName(s) {
    s = plain(s);
    const c = CONS(s);
    if (c.length >= 4) return c[0] + c[2] + c[3];
    return (c + VOW(s) + 'XXX').slice(0, 3);
  }

  /* —— partita IVA (cifra di controllo) —— */
  function pivaValid(p) {
    p = p.replace(/\D/g, '');
    if (p.length !== 11 || /^0{11}$/.test(p)) return false;
    let s = 0;
    for (let i = 0; i < 11; i++) {
      let d = +p[i];
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      s += d;
    }
    return s % 10 === 0;
  }
  /* —— IBAN (mod 97, lunghezza per paese) —— */
  const IBAN_LEN = {
    IT: 27,
    SM: 27,
    VA: 22,
    DE: 22,
    FR: 27,
    ES: 24,
    GB: 22,
    CH: 21,
    AT: 20,
    BE: 16,
    NL: 18,
    PT: 25,
    LU: 20,
    IE: 22,
    MT: 31,
    GR: 27,
    PL: 28,
    RO: 24,
    HR: 21,
    SI: 19,
    MC: 27,
    LI: 21,
  };
  function ibanValid(s) {
    s = s.replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
    if (IBAN_LEN[s.slice(0, 2)] && IBAN_LEN[s.slice(0, 2)] !== s.length) return false;
    const r = s.slice(4) + s.slice(0, 4);
    let m = 0;
    for (const ch of r) {
      const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
      for (const d of v) m = (m * 10 + +d) % 97;
    }
    return m === 1;
  }

  /* —— comuni italiani (src/comuni-it.js, elenco ISTAT): insieme dei nomi in minuscolo, sigle, nomi ambigui ——
     l'elenco è un modulo rimandato (240 KB): si usa se c'è (si prepara nei momenti liberi; Oscura lo chiede sempre prima di cercare) */
  let GAZ = null;
  function gaz() {
    if (GAZ) return GAZ;
    const C = Moduli.COMUNI_IT,
      nomi = C.nomi.split('|').map(x => x.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' '));
    GAZ = {
      set: new Set(nomi),
      sig: new Set(C.sigle.split(' ')),
      amb: new Set(C.ambigui.split(' ')),
      max: Math.max(...nomi.map(x => x.split(/[\s'-]+/).length)),
    };
    return GAZ;
  }
  /* —— nomi propri italiani più comuni (per riconoscere «Mario Rossi», «ROSSI MARIO») —— */
  const NAMES = new Set(
    (
      'abele achille ada adele adelaide adriana adriano agata agnese agostino alba alberto alda aldo alessandra alessandro ' +
      'alessia alessio alfonso alfredo alice alida allegra amalia amedeo amelia anastasia andrea angela angelica angelo anita ' +
      'anna annalisa annamaria antonella antonietta antonino antonio arianna armando arturo assunta aurelio aurora barbara ' +
      'bartolomeo beatrice benedetta benedetto beniamino bernardo bianca bruna bruno calogero camilla carla carlo carlotta ' +
      'carmela carmelo carmen carolina caterina cecilia celeste cesare chiara cinzia clara claudia claudio clelia concetta ' +
      'corrado cosimo costanza cristian cristiana cristina cristiano damiano daniela daniele dante dario davide debora denis ' +
      'denise diana diego dino domenico donatella donato dora edoardo elena eleonora elia elisa elisabetta elvira emanuela ' +
      'emanuele emilia emiliano emilio emma enrico enza enzo ermanno ernesto erika ester ettore eugenio eva evelina fabiana ' +
      'fabio fabrizio federica federico felice fernanda fernando filippo fiorella flavia flavio francesca francesco franco ' +
      'gabriele gabriella gaetano gaia gerardo giacomo giada gianfranco giancarlo gianluca gianluigi gianna gianni gilberto ' +
      'gina gino giorgia giorgio giovanna giovanni gisella giulia giuliana giuliano giulio giuseppa giuseppe giuseppina gloria ' +
      'grazia graziella gregorio guglielmo guido ida ignazio ilaria ines ingrid irene iris isabella italo ivan ivana ivano ' +
      'jacopo laura lazzaro lea leonardo letizia lia liliana lino lisa livia lorella lorena lorenzo loredana luana luca lucia ' +
      'luciana luciano lucio luigi luigia luisa maddalena manuel manuela mara marcella marcello marco margherita maria ' +
      'mariagrazia mariangela marianna mariano marika marilena marina marino mario marisa marta martina massimiliano massimo ' +
      'matilde matteo mattia maurizio mauro melissa michela michele milena mirco mirella miriam monica nadia natale natalia ' +
      'nazzareno nicola nicoletta nicolò nicolo nino noemi norma olga oliviero orazio ornella osvaldo ottavio paola paolo ' +
      'pasquale patrizia patrizio pierluigi piero pietro pina pino raffaela raffaele raffaella rebecca renata renato riccardo ' +
      'rita roberta roberto rocco romano rosa rosalba rosalia rosanna rosaria rosario rossana rossella ruggero sabrina ' +
      'salvatore samuele sandra sandro santa santo sara saverio sebastiano serena sergio silvana silvano silvia silvio simona ' +
      'simone sofia sonia stefania stefano susanna tania teresa tiziana tiziano tommaso tullio ugo umberto valentina valentino ' +
      'valeria valerio vanessa vanna veronica vincenza vincenzo viola virginia vito vittoria vittorio walter zaira'
    ).split(' '),
  );
  // parole che sembrano nomi ma sono etichette, titoli o parole comuni dei documenti
  const STOP = new Set(
    (
      'ministero ministeri tribunale corte procura prefettura questura regione regioni agenzia ufficio uffici direzione ' +
      'dipartimento servizio servizi settore ente enti azienda aziende società repubblica stato consiglio giunta presidente ' +
      'presidenza segretario segreteria dirigente responsabile assessorato distretto ambito istituto università scuola camera ' +
      'senato governo decreto legge articolo art allegato contratto cognome nome nomi data luogo nascita codice fiscale partita ' +
      'iva via viale piazza corso residente residenza nato nata comune provincia indirizzo telefono email sesso firma il la lo ' +
      'le gli i di da del della dei delle a al alla e ed o in con per su tra fra se che non anno anni mese giorno spett ' +
      'spettabile oggetto totale importo euro pagina allegato sede sig sig.ra dott avv ing geom rag prof gentile egregio egr ' +
      'cliente fornitore studio società srl spa snc sas srls s.r.l s.p.a ditta ufficio comunicazione richiesta dichiarazione ' +
      'modulo domanda servizio stato repubblica italiana italia regione città tel fax cell pec iban cap n. nr num numero cf c.f ' +
      'p.iva ai sensi art articolo legge decreto dpr dlgs gdpr privacy consenso dati trattamento informativa saldo acconto ' +
      'fattura ricevuta documento carta identità patente passaporto rilasciato scadenza valido esente imposta imu tari tasi ' +
      'irpef inps inail agenzia entrate banca conto corrente intestatario beneficiario causale bonifico versamento rata ' +
      'scadenze dicembre gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre lunedì martedì ' +
      'mercoledì giovedì venerdì sabato domenica'
    ).split(' '),
  );
  const isCap = w =>
    (!/\d/.test(w) && /^[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'’]+$/.test(w)) || /^[A-ZÀ-ÖØ-Ý]{2,}$/.test(w) || /^[A-ZÀ-ÖØ-Ý]['’][A-ZÀ-ÖØ-Ýa-zà-öø-ÿ]+$/.test(w);
  const bare = w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'’]+$/gu, '');
  const PARTICLE = /^(de|di|del|della|dello|dei|degli|da|dal|la|lo|le|van|von|mac|mc|d['’]|De|Di|Del|Della|Dello|Dei|Da|Dal|La|Lo|Le|D['’])$/;

  /* parole della riga con le loro posizioni (non attraversa gli a capo) */
  function tokens(text) {
    const out = [],
      re = /[\p{L}\p{N}'’.]+/gu;
    let m;
    while ((m = re.exec(text))) {
      const raw = m[0];
      const b = bare(raw);
      if (!b) continue;
      const off = raw.indexOf(b[0]);
      out.push({ t: b, s: m.index + off, e: m.index + off + b.length });
    }
    // un token e il successivo sono «vicini» se fra loro c'è solo spazio orizzontale
    for (let i = 0; i < out.length - 1; i++) out[i].near = /^[ \t\u00A0]{1,3}$/.test(text.slice(out[i].e, out[i + 1].s));
    return out;
  }

  /* trova tutto in un testo; ctx: { cfs: [codici fiscali validi del documento], names: Set di parole già riconosciute come nomi } */
  function detect(text, ctx = {}) {
    const found = [];
    const add = (cat, s, e, sure = true) => {
      if (e > s) found.push({ cat, start: s, end: e, text: text.slice(s, e), sure });
    };
    const each = (re, fn) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        if (!m[0]) {
          re.lastIndex++;
          continue;
        }
        fn(m);
      }
    };
    // email
    each(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.?/gu, m => add('email', m.index, m.index + m[0].length, /\.[\p{L}]{2,}$/u.test(m[0]))); // anche se l'OCR ha perso la parte finale
    // IBAN (anche a gruppi separati da spazi); si prova la lunghezza giusta per il paese
    each(/(?:\b|(?<=[0-9|]))(?:[A-Z]{2}|[1lI|]T)\d{2}(?:[ ]?[A-Z0-9]){10,30}/g, m => {
      // (anche con un segno spurio attaccato davanti, come lo legge l'OCR)
      const raw = m[0].replace(/^[1l|]T/, 'IT'); // «1T…»: la I letta come 1 dall'OCR
      for (let L = raw.length; L >= 14; L--) {
        const cand = raw.slice(0, L);
        if (/\s$/.test(cand)) continue;
        if (ibanValid(cand)) {
          add('iban', m.index, m.index + L);
          return;
        }
      }
      // letto da una scansione: lettere e cifre scambiate dall'OCR nella parte numerica (O/0, I/1, S/5, B/8, Z/2, G/6)
      // e l'IBAN italiano (27 caratteri, CIN lettera): valido solo se il controllo matematico torna dopo la correzione
      const fixd = s => s.replace(/[OQD]/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
      const comp = raw.replace(/\s/g, '');
      if (/^IT/.test(comp) && comp.length >= 27) {
        const c = comp.slice(0, 27),
          fixed = 'IT' + fixd(c.slice(2, 4)) + c[4].replace(/0/, 'O').replace(/1/, 'I').replace(/5/, 'S').replace(/8/, 'B') + fixd(c.slice(5));
        if (ibanValid(fixed)) {
          let n = 0,
            e = m.index;
          while (e < m.index + raw.length && n < 27) {
            if (!/\s/.test(text[e])) n++;
            e++;
          }
          add('iban', m.index, e, true);
          return;
        }
      }
    });
    // IBAN italiano letto con più errori dall'OCR (il controllo non torna): forma «IT» + 2 cifre + 23 caratteri, vicino alla parola IBAN
    each(/(?<![A-Z0-9])(?:IT|[1lI|]T)\d{2}[ ]?[A-Z0-9](?:[ ]?[A-Z0-9]){21,23}(?![A-Z0-9])/g, m => {
      if (
        /iban|c\/c|conto|bonifico|banca|coordinate/i.test(
          text.slice(Math.max(0, m.index - 90), m.index) + ' ' + text.slice(m.index + m[0].length, m.index + m[0].length + 40),
        )
      )
        add('iban', m.index, m.index + m[0].length, false);
    });
    // codice fiscale (anche con spazi fra i caratteri, come nelle caselle dei moduli)
    const CFS = '[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]';
    each(/(?<![A-Z0-9])[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z](?![A-Z0-9])/gi, m =>
      add('cf', m.index, m.index + m[0].length, cfValid(m[0])),
    );
    each(
      /(?<![A-Z0-9])(?:[A-Z][ ]){5}[A-Z](?:[ ][0-9LMNPQRSTUV]){2}[ ][ABCDEHLMPRST](?:[ ][0-9LMNPQRSTUV]){2}[ ][A-Z](?:[ ][0-9LMNPQRSTUV]){3}[ ][A-Z](?![A-Z0-9])/gi,
      m => {
        if (new RegExp('^' + CFS + '$', 'i').test(m[0].replace(/ /g, ''))) add('cf', m.index, m.index + m[0].length, cfValid(m[0]));
      },
    );
    // codice fiscale a gruppi irregolari (caselle dei moduli: «CCCGN N 7 3E 2…»): valido solo se torna la cifra di controllo
    each(CF_LOOSE, m => {
      const c = m[0].replace(/[^A-Z0-9]/gi, '');
      if (/[^A-Z0-9]/i.test(m[0]) && cfValid(c)) add('cf', m.index, m.index + m[0].length, true);
    });
    // partita IVA: con la cifra di controllo, oppure dopo «P.IVA», «partita IVA», «VAT», «C.F.»
    each(/(?<![\d.,])(?:IT[ ]?)?\d{11}(?!\d|[.,]\d)/g, m => {
      const ctx0 = text.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
      const kw = /(p\.?\s?iva|partita\s+iva|vat|c\.?\s?f\.?|codice\s+fiscale|cod\.?\s*fisc)/.test(ctx0);
      if (pivaValid(m[0]) || kw) add('piva', m.index, m.index + m[0].length, pivaValid(m[0]));
    });
    // telefoni (italiani e internazionali), non date, non importi, non codici lunghi
    each(
      /(?<![\w.,/+-])(?:(?:\+|00)\s?39[\s.-]?)?(?:3\d{2}|0\d{1,4})(?:[\s./-]?\d){5,8}(?![\w/]|[.,]\d)|(?<![\w.,/])\+\d{1,3}(?:[\s.-]?\d){7,13}(?![\w/]|[.,]\d)/g,
      m => {
        const s = m[0],
          digits = s.replace(/\D/g, '').replace(/^(00)?39(?=[03]\d{5,})/, '');
        if (/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(s.trim())) return;
        const ctx0 = text.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
        const kw = /(tel|cell|telefono|fax|mobile|cellulare|recapito|contatto|whatsapp|☎|📞)/.test(ctx0);
        const mobile = /^3\d{8,9}$/.test(digits),
          land = /^0\d{5,10}$/.test(digits),
          intl = /^\+/.test(s.trim());
        if (/^\d{11}$/.test(digits) && pivaValid(digits) && !kw) return; // è una partita IVA
        if (
          !kw &&
          /(n\.|nr\.?|n°|num\.?|numero|prot\.?|protocollo|fattura|pratica|rif\.?|riferimento|codice|cod\.|matricola|ordine|cig|cup|pos\.?)\s*:?\s*$/.test(ctx0)
        )
          return; // un numero di documento
        if (mobile || (land && (kw || /[\s./-]/.test(s.trim()) || digits.length >= 9)) || (intl && digits.length >= 8))
          add('tel', m.index, m.index + s.length, mobile || kw || intl);
      },
    );
    // documenti d'identità (carta d'identità elettronica e cartacea, passaporto, patente) solo vicino alle parole chiave
    each(/\b(?:[A-Z]{2}[ ]?\d{5}[ ]?[A-Z]{1,2}|[A-Z]{2}\d{7}|[A-Z]{1,2}\d{6,8}[A-Z]?)\b/g, m => {
      const ctx0 = text.slice(Math.max(0, m.index - 60), m.index).toLowerCase();
      if (/(carta\s+d['’]?identit|c\.?\s?i\.?\b|documento|passaporto|patente|n\.\s*doc)/.test(ctx0)) add('doc', m.index, m.index + m[0].length);
    });
    // targhe dei veicoli, vicino a «targa»/«targato»
    // (o da sola sulla sua riga in una pagina con pochissimo testo: la targa fotografata di un'auto, un cartello)
    const fewText = text.replace(/\s/g, '').length < 300;
    each(/\b[A-Z]{2}[ ]?\d{3}[ ]?[A-Z]{2}\b/g, m => {
      const ls = text.lastIndexOf('\n', m.index) + 1,
        le = (text.indexOf('\n', m.index) + 1 || text.length + 1) - 1,
        alone = text.slice(ls, le).trim() === m[0];
      if (/targ/.test(text.slice(Math.max(0, m.index - 30), m.index).toLowerCase()) || (alone && fewText)) add('targa', m.index, m.index + m[0].length);
    });
    // nascita: «nato/a a Città (PR) il 01/02/1980», «data di nascita: …», «luogo di nascita: …»
    const DATE =
      "\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{2,4}|['’]\\d{2})|\\d{1,2}°?\\s+(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\\s+\\d{4}";
    const CITY = "[A-ZÀ-Ü][\\p{L}'’]+(?:[ -](?:[A-ZÀ-Ü][\\p{L}'’]+|di|de|del|della|sul|sull['’]|in|al))*(?:\\s*\\(\\s*[A-Z]{2}\\s*\\))?";
    each(new RegExp(`\\bnat[oaie](?:\\/[oaie])?\\s+(?:(?:a|ad|in)[\\s_.:]+(${CITY}))?(?:[\\s,]+(?:il\\s+)?(${DATE}))?`, 'giu'), m => {
      let p = m.index;
      for (let g = 1; g <= 2; g++)
        if (m[g] && !(g === 1 && /^[a-zà-ÿ]/.test(m[g]))) {
          const v = g === 1 ? m[g].replace(/[\s,]+(?:il|in|al|prov|provincia)$/i, '') : m[g],
            s = text.indexOf(v, p);
          add('nascita', s, s + v.length);
          p = s + v.length;
        }
    });
    // «nato/a a … prov. XX il 01/02/1980»: la data sulla stessa riga, anche con altro in mezzo
    each(new RegExp(`\\bnat[oaie](?:\\/[oaie])?\\b[^\\n]{0,90}?\\bil[\\s_.:]+(${DATE})`, 'giu'), m => {
      const s = m.index + m[0].lastIndexOf(m[1]);
      add('nascita', s, s + m[1].length);
    });
    each(new RegExp(`(?:data\\s+(?:di\\s+)?nascita|nato\\s+il|nata\\s+il)\\s*[:.]?\\s*(${DATE})`, 'giu'), m => {
      const s = m.index + m[0].lastIndexOf(m[1]);
      add('nascita', s, s + m[1].length);
    });
    each(new RegExp(`(?:luogo\\s+di\\s+nascita|comune\\s+di\\s+nascita)\\s*[:.]?\\s*(${CITY})`, 'gu'), m => {
      const s = m.index + m[0].lastIndexOf(m[1]);
      add('nascita', s, s + m[1].length);
    });
    // indirizzi: tipo di strada + nome + numero civico, con CAP e città se seguono
    const STREET =
      '(?:via|viale|v\\.le|piazza|p\\.zza|p\\.za|piazzale|corso|c\\.so|largo|vicolo|vico|contrada|c\\.da|strada|località|loc\\.|borgo|salita|traversa|lungomare|lungotevere|circonvallazione|rotonda|calle|frazione|fraz\\.)';
    each(
      new RegExp(
        `\\b${STREET}[ ` +
          `\\t]+(?:[A-ZÀ-Ü0-9][\\p{L}0-9'’.]*|d[ei]l?l?[aoei]?|de|di|del|della|dei|degli|dello|san|santa|s\\.)(?:[ ` +
          `\\t]+(?:[A-ZÀ-Ü0-9][\\p{L}0-9'’.]*|d[ei]l?l?[aoei]?|de|di|del|della|dei|degli|dello|delle|san|santa|s\\.|e)){0,6}(?:,?[ ` +
          `\\t]*(?:n\\.?|nr\\.?|n°)?[ \\t]*\\d{1,4}(?!\\d)[ \\t]?[A-Za-z]?(?:\\/[A-Za-z0-9]{1,3})?)?(?:[ \\t]*[,–-]?[ ` +
          `\\t]*(?:\\d{5}[ \\t]+)?${CITY.replace(/\\s\*/g, '[ \\t]*')})?`,
        'giu',
      ),
      m => {
        let s = m[0];
        // il nome della via deve cominciare con una maiuscola o un numero (non «via e-mail»)
        if (!/^\S+[ \t]+(?:[A-ZÀ-Ü0-9]|d[ei]|de|san|santa|s\.)/u.test(s) || /^\S+[ \t]+(?:e-?mail|pec|posta|internet|telefono|web|fax)/i.test(s)) return;
        s = s.replace(/[ \t,–-]+$/, '');
        const tail = /^\/[A-Za-z0-9]{1,3}\b/.exec(text.slice(m.index + s.length));
        if (tail) s += tail[0]; // 12/B
        // non oltre l'eventuale etichetta seguente («Tel», «Email», «CF»…)
        const cut = s.search(/[ \t,](?:tel|cell|fax|email|e-mail|pec|c\.?f\.?|p\.?\s?iva|cap|codice|cod\.|partita|nato|nata|residente|di\s+seguito)\b/i);
        if (cut > 6) s = s.slice(0, cut).replace(/[ \t,–-]+$/, '');
        add('indirizzo', m.index, m.index + s.length, /\d/.test(s));
      },
    );
    each(/\b\d{5}[ \t]+(?=[A-ZÀ-Ü])[\p{L}'’]+(?:[ -][A-ZÀ-Ü][\p{L}'’]+)*(?:[ \t]*\([ \t]*[A-Z]{2}[ \t]*\))/gu, m =>
      add('indirizzo', m.index, m.index + m[0].length, false),
    );

    // carte di pagamento (13-19 cifre con il controllo di Luhn, anche a gruppi), BIC/SWIFT e numeri di conto vicino alle parole chiave
    const luhn = d => {
      let s2 = 0,
        alt = false;
      for (let i = d.length - 1; i >= 0; i--) {
        let n = +d[i];
        if (alt) {
          n *= 2;
          if (n > 9) n -= 9;
        }
        s2 += n;
        alt = !alt;
      }
      return s2 % 10 === 0;
    };
    each(/(?<![\d.,])(?:\d[ -]?){12,18}\d(?![\d.,]\d|\d)/g, m => {
      const d = m[0].replace(/\D/g, '');
      if (d.length < 13 || d.length > 19 || !luhn(d) || /^(\d)\1+$/.test(d)) return;
      const ctx0 = text.slice(Math.max(0, m.index - 30), m.index).toLowerCase();
      if (/^[3-6]/.test(d) || /(carta|card|visa|mastercard|amex|bancomat|postepay|pan)/.test(ctx0))
        add('carta', m.index, m.index + m[0].length, /^[3-6]/.test(d));
    });
    each(/\b[A-Z]{4}(?:IT|SM|VA|DE|FR|ES|GB|CH|AT|BE|NL|PT|LU|IE)[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b/g, m => {
      if (/(bic|swift)/i.test(text.slice(Math.max(0, m.index - 24), m.index))) add('carta', m.index, m.index + m[0].length);
    });
    each(/(?:c\/c|conto\s+corrente|conto\s+n\.?|n\.\s*conto|numero\s+di\s+conto|abi|cab|cin)\s*[:.n°]*\s*([A-Z0-9][A-Z0-9 /-]{3,22}[A-Z0-9])/gi, m => {
      if (!/\d{3}/.test(m[1])) return;
      const s0 = m.index + m[0].lastIndexOf(m[1]);
      add('carta', s0, s0 + m[1].length, false);
    });
    // indirizzi IP, profili e siti personali
    each(/(?<![\d.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\d.]\d)/g, m => {
      if (!/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(m[0])) add('web', m.index, m.index + m[0].length);
    });
    each(/\b(?:https?:\/\/)?(?:www\.)?(?:facebook|instagram|linkedin|twitter|x|tiktok)\.com\/[\w.\-\/]+/gi, m => add('web', m.index, m.index + m[0].length));
    // utenze: POD della luce, PDR del gas, codici cliente vicino alle parole chiave
    each(/\bIT\d{3}E\d{8}\b/g, m => add('utenza', m.index, m.index + m[0].length));
    each(
      /(?:pdr|pod|codice\s+cliente|cod\.\s*cliente|n\.\s*cliente|matricola(?:\s+inps|\s+inail)?|codice\s+utente|numero\s+utente)\s*[:.n°]*\s*([A-Z0-9][A-Z0-9-]{4,20})/gi,
      m => {
        if (!/\d{4}/.test(m[1])) return;
        const s0 = m.index + m[0].lastIndexOf(m[1]);
        add('utenza', s0, s0 + m[1].length);
      },
    );
    // tessera sanitaria (numero della carta TEAM, 20 cifre che iniziano con 80380)
    each(/\b80380\d{15}\b/g, m => add('sanita', m.index, m.index + m[0].length));
    // categorie particolari (art. 9 e 10 del GDPR): la frase dopo la parola chiave, da controllare
    const clause = (cat, re) =>
      each(re, m => {
        let e = m.index + m[0].length;
        const rest = text.slice(e, e + 140),
          stop = rest.search(/[.;\n]|\s{3,}/);
        e += stop < 0 ? Math.min(rest.length, 90) : stop;
        add(cat, m.index, e, false);
      });
    clause(
      'sanita',
      /\b(?:diagnosi|patologi[ae]|malatti[ae]|affett[oa]\s+da|terapi[ae]|farmac[oi]|ricover[oi]|invalidit[àa]|disabilit[àa]|handicap|legge\s+104|l\.\s*104|esenzione(?:\s+ticket)?|anamnesi|prognosi|referto|certificato\s+medico|gravidanza|interruzione\s+di\s+gravidanza|oncolog\w*|tumor\w*|neoplasi\w*|diabet\w*|hiv|aids|psichiatr\w*|tossicodipenden\w*|dipendenza\s+da|alcolismo|sieropositiv\w*|asl\s+di|codice\s+esenzione)\b/giu,
    );
    clause(
      'giudiziari',
      /\b(?:condann[ae]t?[oaie]?|reat[oi]|procedimento\s+penale|procedimenti\s+penali|r\.?\s?g\.?\s?n\.?\s?r\.?|casellario\s+giudiziale|carichi\s+pendenti|misure?\s+cautelar\w*|arresti\s+domiciliari|imputat[oaie]|indagat[oaie]|sentenza\s+penale)\b/giu,
    );
    clause(
      'particolari',
      /\b(?:religion[ei]|confessione\s+religiosa|fede\s+religiosa|orientamento\s+sessuale|vita\s+sessuale|origine\s+(?:etnica|razziale)|etnia|opinioni\s+politiche|iscrizione\s+(?:al\s+)?(?:partito|sindacato)|iscritt[oa]\s+al(?:la)?\s+(?:partito|sindacato|cgil|cisl|uil)|tessera\s+sindacale|trattenuta\s+sindacale|dati\s+biometrici|dati\s+genetici)\b/giu,
    );
    // potenzialmente sensibili (da scegliere): importi e date
    each(/(?:€|eur(?:o)?\.?)\s?-?\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?\s?(?:€|euro\b)/gi, m =>
      add('importo', m.index, m.index + m[0].length, false),
    );
    each(new RegExp(`(?<![\\d/.-])(?:${DATE})(?![\\d/.-]\\d)`, 'giu'), m => add('data', m.index, m.index + m[0].length, false));

    // —— codice fiscale letto male dall'OCR (un carattere in più o scambiato: «M11» letto «MI11») ——
    // dopo «C.F.», «cod. fisc.», «codice fiscale» si prende la parola che segue se ha la forma di un codice (lettere e cifre);
    // senza parola chiave, una parola di 16-17 caratteri vale solo se, corretta, torna la cifra di controllo
    each(/(?:\bc\.?\s?f\.?|\b[ct]od(?:ice)?[.,]?\s*f[i1l]s[a-z](?:ale)?[.,]?)[ \t]*[:.n°]*[ \t]*([A-Z0-9][A-Z0-9 ]{12,22}[A-Z0-9])/giu, m => {
      const v = m[1].split(/\s{2,}/)[0],
        c = v.replace(/\s/g, '');
      if (c.length < 14 || c.length > 19 || !/\d{2}/.test(c) || (c.match(/[A-Z]/gi) || []).length < 5) return;
      const s0 = m.index + m[0].lastIndexOf(m[1]);
      add('cf', s0, s0 + v.length, true);
    });
    // «cod.» seguito direttamente dal codice (l'OCR ha perso «fisc.»), anche con uno spazio in mezzo
    each(/\b[ct]od\.[ \t]*([A-Z]{5,6}[ \t]?[A-Z0-9]{2,6}[ \t]?[A-Z0-9]{3,8}[A-Z0-9])(?![A-Z0-9])/g, m => {
      const c = m[1].replace(/\s/g, '');
      if (c.length >= 14 && c.length <= 18 && /\d{2}/.test(c)) {
        const s0 = m.index + m[0].lastIndexOf(m[1]);
        add('cf', s0, s0 + m[1].length, true);
      }
    });
    const ocrFix = (c, pos) =>
      c.replace(/./g, (ch, i) =>
        pos.includes(i)
          ? { O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6', T: '7' }[ch] || ch
          : { 0: 'O', 1: 'I', 5: 'S', 8: 'B', 2: 'Z', 6: 'G' }[ch] || ch,
      );
    each(/(?<![A-Z0-9])(?=(?:[A-Z0-9][ ]?){16,17}(?![A-Z0-9]))[A-Z0-9]{2,}(?:[ ][A-Z0-9]{2,})?(?![A-Z0-9])/g, m => {
      const w = m[0].replace(/ /g, '');
      if (w.length < 16 || w.length > 17) return;
      if (cfValid(w) || !/[A-Z]{3}/.test(w) || !/\d/.test(w)) return;
      const tries = w.length === 17 ? [...Array(17).keys()].map(i => w.slice(0, i) + w.slice(i + 1)) : [w];
      for (const t of tries) {
        const f = ocrFix(t, [6, 7, 9, 10, 12, 13, 14]);
        if (cfValid(f)) {
          add('cf', m.index, m.index + w.length, true);
          return;
        }
      }
    });
    // —— ditte e società: le parole con la maiuscola prima della forma giuridica (S.r.l., S.p.A., snc, sas, soc. coop.) ——
    each(
      /((?:(?:[A-ZÀ-Ü0-9][\p{L}0-9'’&.-]*|&|e|di|de|del|della|dei|delle)[ \t]+){0,6}[A-ZÀ-Ü0-9][\p{L}0-9'’&.-]*)[ \t,]+(S\.?[ \t]?R\.?[ \t]?L\.?(?:[ \t]?S\.?)?|S\.?[ \t]?P\.?[ \t]?A\.?|S\.?[ \t]?N\.?[ \t]?C\.?|S\.?[ \t]?A\.?[ \t]?S\.?|S\.?[ \t]?C\.?[ \t]?(?:A\.?[ \t]?)?R\.?[ \t]?L\.?|SOC\.?[ \t]?COOP\.?(?:[ \t]?A\.?R\.?L\.?)?|SOCIET[AÀ'][ \t]+COOPERATIVA)(?![\p{L}])/giu,
      m => {
        let pre = m[1].split(/[ \t]+/);
        const ok = w => /^[A-ZÀ-Ü0-9&]/u.test(w) || /^(e|di|de|del|della|dei|delle)$/i.test(w);
        {
          let k = pre.length;
          while (k > 0 && ok(pre[k - 1])) k--;
          pre = pre.slice(k);
        } // solo le parole con la maiuscola subito prima della forma giuridica
        while (
          pre.length &&
          (!ok(pre[0]) ||
            STOP.has(pre[0].toLowerCase().replace(/\.$/, '')) ||
            (/^(la|il|lo|le|l['’])$/i.test(pre[0]) && !(/^[A-ZÀ-Ü]+$/u.test(pre[0]) && pre[1] && /^[A-ZÀ-Ü]{2,}$/u.test(pre[1]))))
        )
          pre.shift();
        if (!pre.length) return;
        const s0 = m.index + m[0].indexOf(pre[0], m[0].length - m[1].length - m[2].length - 4 < 0 ? 0 : m[0].length - m[1].length - m[2].length - 4);
        add('ente', s0 >= m.index ? s0 : m.index, m.index + m[0].length, true);
      },
    );
    // —— dati catastali: foglio, particella/mappale, subalterno (identificano l'immobile e quindi il proprietario) ——
    each(
      /\b(?:fogli?o?|fg\.?|f\.)\s*(?:n\.?|nr\.?|n°)?\s*\d{1,4}\b|\b(?:particell[ae]|p\.?[ \t]?lla|mappal[ei]|mapp\.?|numeratore)(?:\s+numeratore)?\s*(?:n\.?|nr\.?|n°)?\s*\d{1,5}(?:[\/-]\d{1,4})?\b|\b(?:subaltern[oi]|sub\.?)\s*(?:n\.?|nr\.?|n°)?\s*\d{1,4}\b/giu,
      m => {
        if (
          /^f\.$/i.test(m[0].split(/\s/)[0]) &&
          !/(catast|ncte?u|n\.c\.e\.u|n\.c\.t|mappal|particell)/i.test(text.slice(Math.max(0, m.index - 60), m.index + 60))
        )
          return;
        add('catasto', m.index, m.index + m[0].length, true);
      },
    );
    // —— interno, scala, piano dell'indirizzo ——
    each(/\b(?:int\.|interno|scala)\s*(?:n\.?\s*)?(?:\d{1,3}[A-Z]?|[A-Z])\b|\bpiano\s+\d{1,2}°?|\b\d{1,2}°\s+piano\b/gu, m =>
      add('indirizzo', m.index, m.index + m[0].length, false),
    );
    // CAP con la parola chiave
    each(/\bc\.?a\.?p\.?[ \t]*[:.]?[ \t]*\d{5}\b/giu, m => add('luogo', m.index, m.index + m[0].length, true));
    // —— comuni e province (elenco ISTAT): i nomi che sono anche parole comuni solo nel contesto ——
    if (Moduli.COMUNI_IT) {
      const G = gaz(),
        sig = G.sig;
      const tw = [];
      {
        const re = /[\p{L}'’]+/gu;
        let q;
        while ((q = re.exec(text))) tw.push({ t: q[0], s: q.index, e: q.index + q[0].length });
      }
      for (let i = 0; i < tw.length; i++) {
        const w0 = tw[i].t;
        if (!/^[A-ZÀ-Ü]/u.test(w0)) continue;
        let hit = 0;
        for (let n = Math.min(G.max, tw.length - i); n >= 1; n--) {
          const span = text.slice(tw[i].s, tw[i + n - 1].e);
          if (n > 1 && /\n/.test(span)) continue;
          const key = span.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ');
          if (!G.set.has(key)) continue;
          const words = span.split(/[\s'-]+/),
            allCap = words.every(x => /^[A-ZÀ-Ü]/u.test(x) || /^(di|de|del|della|dei|delle|sul|sulla|in|al|alla|d|l)$/i.test(x));
          if (!allCap) continue;
          const after = text.slice(tw[i + n - 1].e, tw[i + n - 1].e + 12),
            before = text.slice(Math.max(0, tw[i].s - 22), tw[i].s);
          const sigAfter = /^[ \t]*(?:\([ \t]*([A-Z]{2})[ \t]*\)|[–—-][ \t]*([A-Z]{2})\b|,[ \t]*([A-Z]{2})\b)/.exec(after);
          const ctx =
            /(?:\b(?:a|ad|in|di|da|presso|comune|provincia|citt[àa]|residente|nat[oaie]|sede|sit[oaie]|situat[oaie]|domiciliat[oaie]|ubicat[oaie]|localit[àa])[ \t]*[:.]?[ \t]*|\d{5}[ \t]+)$/i.test(
              before,
            ) ||
            (sigAfter && sig.has(sigAfter[1] || sigAfter[2] || sigAfter[3]));
          if (n === 1 && G.amb.has(key) && !ctx) continue;
          if (n === 1 && !ctx && w0.length < 4) continue;
          // CAP subito prima e sigla della provincia subito dopo fanno parte del luogo
          let s0 = tw[i].s,
            e0 = tw[i + n - 1].e;
          const cap = /(\d{5})[ \t]+$/.exec(text.slice(Math.max(0, s0 - 8), s0));
          if (cap) s0 -= cap[0].length;
          if (sigAfter && sig.has(sigAfter[1] || sigAfter[2] || sigAfter[3])) e0 += sigAfter[0].length;
          add('luogo', s0, e0, ctx || n > 1 || !G.amb.has(key));
          hit = n;
          break;
        }
        if (hit) i += hit - 1;
      }
      // «(PA)», «prov. PA», «provincia di Palermo»: la sigla della provincia da sola
      each(/\(\s*([A-Z]{2})\s*\)|\bprov(?:incia)?\.?[ \t]+(?:di[ \t]+)?([A-Z]{2})\b/g, m => {
        if (sig.has(m[1] || m[2])) add('luogo', m.index, m.index + m[0].length, true);
      });
    }
    // —— nomi e cognomi ——
    const tk = tokens(text);
    const nameRun = (i, max = 4) => {
      // sequenza di parole con la maiuscola (con particelle), sulla stessa riga
      let j = i,
        n = 0;
      while (j < tk.length && n < max) {
        const w = tk[j].t,
          low = w.toLowerCase().replace(/\.$/, '');
        if (STOP.has(low) || (!isCap(w) && !(PARTICLE.test(w) && j + 1 < tk.length && isCap(tk[j + 1].t)))) break;
        if (j > i && !tk[j - 1].near) break;
        j++;
        n++;
      }
      return j;
    };
    const addRun = (i, j, sure) => {
      while (j > i && PARTICLE.test(tk[j - 1].t)) j--;
      if (j > i) add('nome', tk[i].s, tk[j - 1].e, sure);
    };
    // 1) dal contesto: titoli e formule
    const TITLE =
      /^(sig|sig\.ra|sigra|signor|signora|signore|sig\.na|dott|dott\.ssa|dottssa|dottor|dottore|dottoressa|avv|avvocato|ing|geom|rag|prof|prof\.ssa|profssa|arch|notaio|egr|gent|gentile|egregio|caro|cara|on|mr|mrs|ms)\.?$/i;
    for (let i = 0; i < tk.length - 1; i++) {
      // (il punto del titolo, «Sig. Rossi», non separa il titolo dal nome)
      if (TITLE.test(tk[i].t) && /^\.?[ \t\u00A0]{1,3}$/.test(text.slice(tk[i].e, tk[i + 1].s))) {
        const j = nameRun(i + 1, 4);
        if (j > i + 1) addRun(i + 1, j, true);
      }
    }
    // titolo attaccato al nome («Sig.Rossi», «Dott.ssa.Bianchi»)
    each(
      /\b(?:[Ss]ig|[Ss]ig\.ra|[Ss]igra|[Dd]ott|[Dd]ott\.ssa|[Aa]vv|[Ii]ng|[Gg]eom|[Rr]ag|[Pp]rof|[Aa]rch)\.(?=[A-ZÀ-Ü])([A-ZÀ-Ü][\p{L}'’]+(?:[ \t]+(?:de|di|del|della|da|la|lo)?[ \t]*[A-ZÀ-Ü][\p{L}'’]+){0,3})(?![\p{L}])/gu,
      m => {
        const s0 = m.index + m[0].length - m[1].length;
        add('nome', s0, s0 + m[1].length, true);
      },
    );
    each(
      /(?:sottoscritt[oaie]|nominativo|cognome\s+e\s+nome|nome\s+e\s+cognome|intestat[oaie]\s+a|a\s+favore\s+di|beneficiario|titolare|richiedente|dichiarante|ordinante|conferente|delegato|delegante|erede|de\s+cuius|paziente|assistito|cliente\s*:|signor[ae]?)[ \t]*[:.]?[ \t]*/giu,
      m => {
        const at = m.index + m[0].length,
          i = tk.findIndex(t => t.s >= at && t.s - at < 3);
        if (i >= 0 && /\n/.test(text.slice(at, tk[i].s))) return;
        if (i >= 0) {
          const j = nameRun(i, 4);
          if (j > i) addRun(i, j, true);
        }
      },
    );
    each(/(?<![\p{L}])(cognome|nome)[ \t]*:[ \t]*/giu, m => {
      const at = m.index + m[0].length,
        i = tk.findIndex(t => t.s >= at && t.s - at < 3);
      if (i >= 0) {
        const j = nameRun(i, 3);
        if (j > i) addRun(i, j, true);
      }
    });
    // 1b) due-quattro parole con la maiuscola subito prima di «, codice fiscale», «, C.F.», «, nato/a», «, residente»:
    // nei contratti e negli atti è la presentazione di una persona (anche con un nome che non è nell'elenco, anche letto male dall'OCR)
    each(
      /((?:[A-ZÀ-Ü][\p{L}'’]+|de|di|del|della|dei|da|la|lo|d['’])(?:[ \t]+(?:[A-ZÀ-Ü][\p{L}'’]+|de|di|del|della|dei|da|la|lo|d['’])){1,4})[ \t]*[,.]?\s*(?:[ct]od(?:ice)?[.,]?\s*f[i1l]s[a-z]|c\.[ \t]?f\.|nat[oaie]\b|residente\b|domiciliat[oaie]\b)/gu,
      m => {
        const ws = m[1].split(/[ \t]+/);
        let k = 0;
        while (k < ws.length && (STOP.has(ws[k].toLowerCase()) || PARTICLE.test(ws[k]))) k++;
        const keep = ws.slice(k);
        if (keep.filter(w => isCap(w) && !STOP.has(w.toLowerCase())).length < 2 || keep.some(w => STOP.has(w.toLowerCase()))) return;
        const s0 = m.index + m[1].length - keep.join(' ').length;
        add('nome', s0, m.index + m[1].length, true);
      },
    );
    // 2) nome proprio dell'elenco accanto a un cognome (Mario Rossi, ROSSI MARIO, Rossi Mario)
    for (let i = 0; i < tk.length; i++) {
      const low = tk[i].t.toLowerCase();
      if (!NAMES.has(low) || !isCap(tk[i].t)) continue;
      let j = nameRun(i, 4);
      if (j > i + 1) {
        addRun(i, j, true);
        continue;
      }
      // cognome prima del nome
      if (i > 0 && tk[i - 1].near && isCap(tk[i - 1].t) && !STOP.has(tk[i - 1].t.toLowerCase()) && !NAMES.has(tk[i - 1].t.toLowerCase()))
        add('nome', tk[i - 1].s, tk[i].e, true);
    }
    // 3) dalle consonanti dei codici fiscali del documento
    for (const cf of ctx.cfs || []) {
      const sc = cf.slice(0, 3),
        nc = cf.slice(3, 6);
      for (let i = 0; i < tk.length; i++) {
        if (!isCap(tk[i].t) || STOP.has(tk[i].t.toLowerCase()) || tk[i].t.length < 2) continue;
        for (let n = 1; n <= 3 && i + n <= tk.length; n++) {
          if (n > 1 && !tk[i + n - 2].near) break;
          const part = tk.slice(i, i + n),
            str = part.map(t => t.t).join('');
          if (part.some(t => !isCap(t.t) && !PARTICLE.test(t.t))) break;
          if (codeSurname(str) === sc && str.length >= 2) {
            // cognome trovato; il nome può essere subito prima o subito dopo
            let s0 = part[0].s,
              e0 = part[n - 1].e;
            const nx = tk[i + n],
              pv = tk[i - 1];
            if (nx && part[n - 1].near && isCap(nx.t) && codeName(nx.t) === nc) e0 = nx.e;
            else if (pv && pv.near && isCap(pv.t) && codeName(pv.t) === nc) s0 = pv.s;
            add('nome', s0, e0, true);
          }
        }
      }
    }
    // 4) le parole già riconosciute come cognomi altrove nel documento («il Rossi»)
    if (ctx.names && ctx.names.size) for (const t of tk) if (ctx.names.has(t.t.toUpperCase()) && isCap(t.t)) add('nome', t.s, t.e, true);
    return resolve(found);
  }
  /* sovrapposizioni: vince la categoria più specifica, poi la più lunga */
  function resolve(list) {
    const rank = c => ORDER.indexOf(c);
    list.sort((a, b) => rank(a.cat) - rank(b.cat) || b.end - b.start - (a.end - a.start));
    const out = [];
    for (const f of list) {
      const ov = out.find(o => f.start < o.end && o.start < f.end);
      if (!ov) {
        out.push(f);
        continue;
      }
      // stesso tipo: si uniscono (es. nome + cognome trovati in due modi)
      if (ov.cat === f.cat) {
        ov.start = Math.min(ov.start, f.start);
        ov.end = Math.max(ov.end, f.end);
        ov.sure = ov.sure || f.sure;
      }
    }
    return out.sort((a, b) => a.start - b.start);
  }
  /* i codici fiscali validi di un testo (per riconoscere i nomi in tutto il documento) */
  function cfsOf(text) {
    {
      CF_LOOSE.lastIndex = 0;
      let m2;
      const o2 = new Set();
      while ((m2 = CF_LOOSE.exec(text))) {
        const c = m2[0].replace(/[^A-Z0-9]/gi, '').toUpperCase();
        if (cfValid(c)) o2.add(c);
      }
      if (o2.size) return [...o2, ...cfsOf0(text)].filter((v, i, a) => a.indexOf(v) === i);
    }
    return cfsOf0(text);
  }
  function cfsOf0(text) {
    const out = new Set(),
      re = /(?<![A-Z0-9])[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z](?![A-Z0-9])/gi;
    let m;
    while ((m = re.exec(text))) if (cfValid(m[0])) out.add(m[0].toUpperCase());
    const re2 = /(?<![A-Z0-9])(?:[A-Z][ ]){15}[A-Z](?![A-Z0-9])|(?<![A-Z0-9])(?:[A-Z0-9][ ]){15}[A-Z0-9](?![A-Z0-9])/gi;
    while ((m = re2.exec(text))) {
      const c = m[0].replace(/ /g, '');
      if (cfValid(c)) out.add(c.toUpperCase());
    }
    return [...out];
  }
  /* cognomi certi (parole lunghe almeno 3 lettere, non nomi propri comuni) per cercarli in tutto il documento */
  function surnamesOf(found) {
    const out = new Set();
    for (const f of found)
      if (f.cat === 'nome' && f.sure)
        for (const w of f.text.split(/\s+/)) {
          const b = bare(w);
          if (b.length >= 3 && !NAMES.has(b.toLowerCase()) && !STOP.has(b.toLowerCase()) && !PARTICLE.test(b)) out.add(b.toUpperCase());
        }
    return out;
  }
  return { detect, cfValid, pivaValid, ibanValid, codeSurname, codeName, cfsOf, surnamesOf, CATS, ORDER, SOFT };
})();
