import { tick } from './attrezzi-pdf.js';
import { Moduli, fmtSize, pdfSafe, plural } from './avvio.js';
import { JSZip, PDFDocument, pdfCondiviso, rgb } from './librerie.js';
import { Brand } from './marchio.js';
import { PageOrient } from './ocr-motore.js';
import { PiiKit } from './pii.js';
import { TOOLS } from './strumenti-elenco.js';
/* Tipo di documento, riconoscimento al caricamento e rapporti */
/* =====================================================================
   Che documento è? Tipo, data, numero, controparte e oggetto, letti dal testo.
   Serve a: riconoscimento al caricamento, nomi dei file presi dal contenuto, estrazione dei dati chiave.
   Solo regole sul testo (nessun servizio esterno): ogni tipo ha indizi forti e deboli; vince il punteggio
   più alto, e sotto una soglia minima il tipo resta «documento» (meglio nessun nome che un nome sbagliato).
   ===================================================================== */
export const DocKind = (() => {
  // [tipo, etichetta, articolo, indizi forti (3 punti), indizi deboli (1 punto)]
  const TYPES = [
    [
      'fattura',
      'fattura',
      'una',
      [
        /^\s*invoice\b|\binvoice\s+(?:no\.?|number|date)\b/im,
        /\bfattura\s*(?:di\s+\w+\s*)?(?:n\.?|nr\.?|num(?:ero)?\.?)\s*[:°]?\s*\w/i,
        /\bimponibile\b/i,
        /\btotale\s+(?:documento|fattura|bolletta)\b/i,
        /\bnumero\s+bolletta\b|\bbolletta\s+(?:dell['’]\s?|del\s+|della\s+)?(?:gas|luce|acqua|energia|idrica|telefon)/i,
        /\b(?:bolletta|parcella)\s*(?:n\.?|nr\.?|num(?:ero)?\.?)\s*[:°]?\s*\w/i,
        /\bfattura\s+(?:elettronica|immediata|differita)\b/i,
        /\bcedente\s*\/?\s*prestatore\b/i,
      ],
      [/\bfattura\b/i, /\bi\.?v\.?a\.?\b/i, /\bpartita\s+iva\b|\bp\.?\s?iva\b/i, /\baliquota\b/i],
    ],
    [
      'mandato',
      'mandato di pagamento',
      'un',
      [/\bmandato\s+di\s+pagamento\b/i, /\breversale\s+di\s+incasso\b/i],
      [/\bbeneficiario\b/i, /\bcapitolo\b/i, /\besercizio\b/i],
    ],
    ['notacredito', 'nota di credito', 'una', [/\bnota\s+di\s+credito\s*(?:n\.?|nr\.?)/i, /\bTD04\b/], [/\bnota\s+di\s+credito\b/i]],
    [
      'preventivo',
      'preventivo',
      'un',
      // («Rif. preventivo n. 210»: il documento è un altro)
      [/(?<!\b(?:rif\.?|riferimento|come\s+da|vostro|vs\.?|ns\.?)\s*)\bpreventivo\s*(?:n\.?|nr\.?|num)/i, /\boffert[ao]\s+(?:economica|n\.?)/i],
      [/\bpreventivo\b/i, /\bvalidit[àa]\s+(?:dell'?\s*offerta|del\s+preventivo)/i],
    ],
    ['ricevuta', 'ricevuta', 'una', [/\bricevuta\s+(?:di\s+pagamento|n\.?|fiscale)/i, /\bquietanza\b/i], [/\bricevut[ao]\b/i, /\bpagat[oa]\b/i]],
    [
      'f24',
      'modello F24',
      'un',
      [/\bmodello\s+f\s?24\b|\bdelega\s+irrevocabile\b/i, /\bcodice\s+tributo\b/i, /\bsezione\s+erario\b/i],
      [/\bf\s?24\b/i, /\banno\s+di\s+riferimento\b/i],
    ],
    [
      'cartella',
      'cartella di pagamento',
      'una',
      [/\bcartella\s+di\s+pagamento\b/i, /\bagenzia\s+(?:delle\s+)?entrate[\s-]+riscossione\b/i, /\bavviso\s+di\s+(?:accertamento|addebito)\b/i],
      [/\bruolo\b/i, /\bintimazione\b/i],
    ],
    ['cu', 'Certificazione Unica', 'una', [/\bcertificazione\s+unica\b/i, /\bCU\s+20\d\d\b/], [/\bsostituto\s+d'?imposta\b/i, /\bredditi\s+di\s+lavoro\b/i]],
    [
      'cedolino',
      'busta paga',
      'una',
      [/\bcedolino\b|\bbusta\s+paga\b|\blibro\s+unico\s+del\s+lavoro\b/i, /\bnetto\s+in\s+busta\b/i],
      [/\bretribuzione\b/i, /\btrattenute\b/i, /\bcontributi\b/i],
    ],
    [
      'estratto',
      'estratto conto',
      'un',
      [/\bestratto\s+(?:di\s+)?conto\b/i, /\bsaldo\s+(?:iniziale|finale|contabile|disponibile)\b/i],
      [/\bmovimenti\b/i, /\bdare\b.*\bavere\b/i, /\bvaluta\b/i],
    ],
    [
      'bilancio',
      'bilancio',
      'un',
      [/\bstato\s+patrimoniale\b/i, /\bconto\s+economico\b/i, /\bnota\s+integrativa\b/i],
      [/\besercizio\b/i, /\btotale\s+attivo\b/i],
    ],
    [
      'visuracat',
      'visura catastale',
      'una',
      [
        /\bvisura\s+(?:attuale\s+)?(?:per\s+(?:soggetto|immobile)|catastale|storica\s+per\s+immobile)\b/i,
        /\bcatasto\s+(?:fabbricati|terreni)\b/i,
        /\bservizi\s+catastali\b|\bufficio\s+provinciale\s*-\s*territorio\b/i,
      ],
      [/\brendita\b/i, /\bparticella\b/i, /\bsubalterno\b/i, /\bfoglio\b/i],
    ],
    [
      'referto',
      'referto di laboratorio',
      'un',
      [/\bvalori\s+di\s+riferimento\b|\bintervallo\s+di\s+riferimento\b/i, /\bdata\s+(?:del\s+)?prelievo\b|\blaboratorio\s+(?:di\s+)?analisi\b/i],
      [/\bmg\/dl\b|\bg\/dl\b|\bu\/l\b/i, /\bemocromo\b|\bglucosio\b|\bcolesterolo\b|\bcreatinina\b/i],
    ],
    [
      'visura',
      'visura camerale',
      'una',
      [/\bvisura\b/i, /\bregistro\s+(?:delle\s+)?imprese\b/i, /\bnumero\s+rea\b|\bREA\b/],
      [/\bcamera\s+di\s+commercio\b/i, /\bcodice\s+ateco\b/i],
    ],
    ['durc', 'DURC', 'un', [/\bDURC\b|\bdocumento\s+unico\s+di\s+regolarit[àa]\s+contributiva\b/i], [/\bINPS\b/, /\bINAIL\b/]],
    [
      'determina',
      'determina',
      'una',
      [
        /\bdetermin(?:a|azione)\s+(?:dirigenziale|del\s+(?:responsabile|dirigente)|n\.?|nr\.?)/i,
        /\bil\s+responsabile\s+del\s+(?:settore|servizio|procedimento)\b[\s\S]{0,400}\bdetermina\b/i,
      ],
      [/\bdetermina\b/i, /\bvisto\s+il\b|\bvista\s+la\b/i, /\bd\.?\s?lgs\.?\s*n?\.?\s*267\/2000\b|\bTUEL\b/i],
    ],
    [
      'delibera',
      'delibera',
      'una',
      [
        /\bdeliberazione\s+(?:del(?:la)?\s+)?(?:giunta|consiglio)\b|\bdelibera\s+(?:di\s+|del(?:la)?\s+)?(?:giunta|consiglio)\b/i,
        /\bverbale\s+di\s+deliberazione\b/i,
      ],
      [/\bdelibera\b/i, /\bla\s+giunta\b|\bil\s+consiglio\b/i],
    ],
    ['ordinanza', 'ordinanza', "un'", [/\bordinanza\s+(?:sindacale|n\.?|nr\.?|dirigenziale)\b/i], [/\bordina\b/i]],
    ['decreto', 'decreto', 'un', [/\bdecreto\s+(?:sindacale|dirigenziale|n\.?|nr\.?|del\s+presidente|ingiuntivo)\b/i], [/\bdecret[ao]\b/i]],
    [
      'bando',
      'avviso pubblico',
      'un',
      [/\bavviso\s+pubblico\b|\bbando\s+(?:di|per)\b/i, /\bscadenza\s+(?:per\s+la\s+)?presentazione\s+delle\s+domande\b/i],
      [/\brequisiti\s+di\s+ammissione\b/i, /\bgraduatoria\b/i],
    ],
    [
      'verbale',
      'verbale',
      'un',
      [/\bverbale\s+(?:di|n\.?|della\s+seduta)\b/i, /\bl'?anno\s+(?:duemila\w*|\d{4})[,\s]+(?:il\s+giorno|addì)\b/i],
      [/\bverbale\b/i, /\bsono\s+presenti\b/i],
    ],
    [
      'contratto',
      'contratto',
      'un',
      [
        /\bcontratto\s+(?:preliminare\b|di\b|n\.?\b|per\b)|\baccordo\s+quadro\b|\bcondizioni\s+generali\b/i,
        /\b(?:tra|fra)\s+(?:le\s+parti|il\s+sig|la\s+societ[àa])[\s\S]{0,300}\b(?:premesso|si\s+conviene|si\s+stipula)\b/i,
        /\bsi\s+(?:conviene\s+e\s+si\s+stipula|conviene\s+quanto\s+segue)\b/i,
        /\b(?:accordo\s+di\s+(?!programma)|incarico\s+(?:di\s+mediazione|professionale)|scrittura\s+privata)/i,
        /^\s*oggetto\s*:\s*(?:contratto|(?:lettera\s+(?:di|d['’])\s*)?(?:incarico|assunzione))\b/im,
        // le due parti, ciascuna col suo ruolo
        /\b(?:di|nel|in)\s+seguito\b[\s\S]{20,900}\b(?:di|nel|in)\s+seguito\b/i,
      ],
      [/\bcontratto\b/i, /\bart\.\s*1\b/i, /\bclausol[ae]\b/i],
    ],
    [
      'dichiarazione',
      'dichiarazione sostitutiva',
      'una',
      [/\bdichiarazione\s+sostitutiva\b|\bautocertificazione\b/i, /\bD\.?P\.?R\.?\s*(?:n\.?\s*)?445\/2000\b/i],
      [/\bil\/la\s+sottoscritt[oa]\b|\bil\s+sottoscritto\b/i, /\bdichiara\b/i],
    ],
    [
      'domanda',
      'domanda',
      'una',
      [/\b(?:il|la|il\/la)\s+sottoscritt[oa][\s\S]{0,600}\bchiede\b/i, /\bistanza\s+(?:di|per)\b/i],
      [/\bchiede\b/i, /\ballega\b/i],
    ],
    [
      'sentenza',
      'sentenza',
      'una',
      [/\bin\s+nome\s+del\s+popolo\s+italiano\b/i, /\bsentenza\s+n\.?\b/i],
      [/\btribunale\b|\bcorte\b|\bT\.?A\.?R\.?\b/i, /\bP\.?Q\.?M\.?\b/],
    ],
    [
      'cv',
      'curriculum vitae',
      'un',
      [/\bcurriculum\s+vitae\b|\bformato\s+europeo\b|\bEuropass\b/i],
      [/\besperienz[ae]\s+lavorativ[ae]\b/i, /\bistruzione\s+e\s+formazione\b/i],
    ],
    ['pec', 'ricevuta PEC', 'una', [/\bricevuta\s+di\s+(?:accettazione|avvenuta\s+consegna)\b/i, /\bposta\s+certificata\b/i], [/\bPEC\b/]],
    ['relazione', 'relazione', 'una', [/\brelazione\s+(?:tecnica|illustrativa|annuale|finale|sull'?attivit[àa])\b/i], [/\brelazione\b/i]],
    ['lettera', 'lettera', 'una', [/^\s*oggetto\s*:/im, /\b(?:distinti|cordiali)\s+saluti\b/i, /\bspett(?:\.le|abile)\b/i], [/\begregi[oa]\b|\bgentile\b/i]],
  ];
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const pad = x => String(x).padStart(2, '0');
  // tutte le date del testo (con la posizione), in formato ISO
  function dates(text) {
    const out = [];
    const ok = (d, m, y) => {
      if (y < 100) y += y > 50 ? 1900 : 2000;
      return d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1950 && y <= 2100 ? `${y}-${pad(m)}-${pad(d)}` : null;
    };
    let re = /\b(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4}|\d{2})\b/g,
      m;
    while ((m = re.exec(text))) {
      const iso = ok(+m[1], +m[2], +m[3]);
      if (iso) out.push({ iso, at: m.index, raw: m[0] });
    }
    re = new RegExp(`\\b(\\d{1,2})(?:°|º)?\\s+(${MESI.join('|')})\\s+(\\d{4})\\b`, 'gi');
    while ((m = re.exec(text))) {
      const iso = ok(+m[1], MESI.indexOf(m[2].toLowerCase()) + 1, +m[3]);
      if (iso) out.push({ iso, at: m.index, raw: m[0] });
    }
    re = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
    while ((m = re.exec(text))) {
      const iso = ok(+m[3], +m[2], +m[1]);
      if (iso) out.push({ iso, at: m.index, raw: m[0] });
    }
    return out.sort((a, b) => a.at - b.at);
  }
  // la data del documento: quella dopo «data», «del», «lì», nelle prime righe; mai una data di nascita o una scadenza
  function mainDate(text, type) {
    const all = dates(text).filter(
      d =>
        !/nat[oa]\s+(?:a\s+\S+\s+)?il\s*$|nascita\s*:?\s*$|scadenz\w*\s*:?\s*$|valid\w*\s+(?:fino\s+)?al\s*$|entro\s+il\s*$/i.test(
          text.slice(Math.max(0, d.at - 40), d.at),
        ),
    );
    if (!all.length) return null;
    const near = re => all.find(d => re.test(text.slice(Math.max(0, d.at - 60), d.at)));
    const pref =
      type === 'fattura' || type === 'notacredito'
        ? near(/(?:data\s+(?:documento|fattura|emissione)|del)\s*:?\s*$/i)
        : near(/(?:data|del|lì|li|addì|in\s+data)\s*[,:]?\s*$/i);
    return (pref || all.find(d => d.at < 3000) || all[0]).iso;
  }
  function number(text, type) {
    const pats =
      {
        fattura: [
          /\bfattura\s*(?:elettronica\s*)?(?:n\.?|nr\.?|num(?:ero)?\.?|#)\s*[:°]?\s*([A-Z0-9][\w\/\-.]{0,20})/i,
          /\bnumero\s+(?:documento|fattura)\s*[:.]?\s*([A-Z0-9][\w\/\-.]{0,20})/i,
          /\bdoc(?:umento)?\.?\s*n\.?\s*[:°]?\s*([A-Z0-9][\w\/\-.]{0,20})/i,
        ],
        notacredito: [/\bnota\s+di\s+credito\s*(?:n\.?|nr\.?)\s*[:°]?\s*([A-Z0-9][\w\/\-.]{0,20})/i],
        determina: [
          /\bdetermin(?:a|azione)\s+(?:dirigenziale\s+)?(?:n\.?|nr\.?|numero)\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i,
          /\bregistro\s+generale\s*(?:n\.?)?\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i,
        ],
        delibera: [/\bdelibera(?:zione)?\s+(?:di\s+\w+\s+)?(?:n\.?|nr\.?|numero)\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i],
        ordinanza: [/\bordinanza\s+(?:sindacale\s+|dirigenziale\s+)?(?:n\.?|nr\.?)\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i],
        decreto: [/\bdecreto\s+(?:\w+\s+)?(?:n\.?|nr\.?)\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i],
        sentenza: [/\bsentenza\s+n\.?\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i],
        preventivo: [/\b(?:preventivo|offerta)\s*(?:n\.?|nr\.?|num)\s*[:°]?\s*([A-Z0-9][\w\/\-.]{0,20})/i],
        contratto: [
          /\bcontratto\s+(?:(?:di|per)\s+[\wÀ-ÿ']+(?:\s+[\wÀ-ÿ']+)?\s+)?(?:rep\.?\s*)?(?:n\.?|nr\.?)\s*[:°]?\s*([A-Z0-9][\w\/\-.]{0,20})/i,
          /\brep(?:ertorio)?\.?\s*n\.?\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i,
        ],
        verbale: [/\bverbale\s+(?:n\.?|nr\.?)\s*[:°]?\s*(\d[\w\/\-.]{0,15})/i],
      }[type] || [];
    for (const re of [...pats, /\bprot(?:ocollo)?\.?\s*(?:n\.?|nr\.?|gen\.?)?\s*[:°]?\s*(\d[\w\/\-.]{2,20})/i]) {
      const m = text.match(re);
      if (m && /\d/.test(m[1])) return m[1].replace(/[.\-\/]+$/, '');
    }
    return null;
  }
  const COMPANY =
    /\b([A-ZÀ-Ý][\wÀ-ÿ&'’.\- ]{1,60}?\s(?:S\.?\s?R\.?\s?L\.?(?:\s?S\.?)?|S\.?\s?P\.?\s?A\.?|S\.?\s?N\.?\s?C\.?|S\.?\s?A\.?\s?S\.?|S\.?\s?C\.?\s?A\.?\s?R\.?\s?L\.?|S\.?\s?C\.?\s?(?:P\.?\s?A\.?)?|ONLUS|A\.?P\.?S\.?|SOCIET[ÀA]\s+(?:COOPERATIVA|AGRICOLA|SEMPLICE)))(?![A-Za-z])/;
  function party(text, type) {
    const tidy = s =>
      s
        .replace(/\s+/g, ' ')
        .replace(/^(?:spett\.?le|spettabile|ditta|societ[àa]|soc\.)\s+/i, '')
        .trim()
        .slice(0, 60);
    if (type === 'fattura' || type === 'notacredito' || type === 'preventivo' || type === 'ricevuta') {
      const zone = text.match(/(?:cedente|prestatore|fornitore|emittente|venditore)[\s\S]{0,400}/i);
      // chi emette: prima società nell'intestazione, ma mai quella dopo «cessionario», «committente», «spett.le»
      const buyer = text.search(/\b(?:cessionario|committente|destinatario|spett(?:\.le|abile)|cliente)\b/i);
      const headZone = text.slice(0, buyer > 0 ? Math.min(buyer, 1500) : 1500);
      const m = (zone && zone[0].match(COMPANY)) || headZone.match(COMPANY);
      if (m) return tidy(m[1]);
      // un'intestazione in maiuscolo come prima riga (spesso è il fornitore)
      const first = headZone
        .split('\n')
        .map(l => l.trim())
        .find(l => l.length > 3);
      if (first && /^[A-Z0-9À-Ý&'’.\- ]{4,60}$/.test(first.split(/\s[-–]\s/)[0]) && !/\b(?:FATTURA|DOCUMENTO|PAGINA)\b/.test(first))
        return tidy(first.split(/\s[-–]\s/)[0]);
      // l'ente si cerca solo nell'intestazione (dopo «cessionario» è il cliente, non chi emette)
      const e2 = headZone.match(
        /\b((?:Comune|Provincia|Regione|Azienda\s+Sanitaria|Universit[àa]|Ministero|Agenzia)[ \t]+(?:di|del|della|delle|degli|dell')[ \t]+[A-Za-zÀ-ÿ][\wÀ-ÿ'’]+(?:[ \t]+[A-ZÀ-Ý][\wÀ-ÿ'’]+){0,3})/i,
      );
      return e2 ? tidy(e2[1]) : null;
    }
    const ente = text
      .slice(0, 3000)
      .match(
        /\b((?:Comune|Citt[àa]\s+(?:metropolitana|di)|Provincia|Regione|Libero\s+Consorzio|Azienda\s+Sanitaria|ASP|ASL|Universit[àa]|Ministero|Agenzia|Camera\s+di\s+Commercio|Tribunale|Corte\s+d'?\s?\w+|T\.?A\.?R\.?|INPS|INAIL)(?:[ \t]+(?:di|del|della|degli|dell'|per[ \t]+il|delle)[ \t]+[A-Za-zÀ-ÿ][\wÀ-ÿ'’]+(?:[ \t]+[A-ZÀ-Ý][\wÀ-ÿ'’]+){0,3})?)/i,
      );
    if (ente && !/^(?:Agenzia|Ministero)$/i.test(ente[1].trim())) {
      // «COMUNE DI CARINI» → «Comune di Carini»
      const e = ente[1].trim();
      return tidy(
        e === e.toUpperCase()
          ? e
              .toLowerCase()
              .replace(/(^|[\s'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase())
              .replace(/\b(Di|Del|Della|Degli|Delle|Dell'|Per|Il)\b/g, w => w.toLowerCase())
          : e,
      );
    }
    const m = text.slice(0, 2500).match(COMPANY);
    return m ? tidy(m[1]) : null;
  }
  function subject(text) {
    const m = text.match(/^\s*oggetto\s*[:.\-]\s*(.{6,220}?)(?:\n\s*\n|\n(?=[A-Z][a-z]+\s*[:,])|$)/im) || text.match(/\boggetto\s*[:.\-]\s*([^\n]{6,160})/i);
    if (!m) return null;
    return m[1]
      .replace(/\s+/g, ' ')
      .replace(/[.;,:\s]+$/, '')
      .trim()
      .slice(0, 160);
  }
  // errori tipici dell'OCR nelle forme societarie («S$.R.L.», «5.R.L.», «S.R.I.», «S.p.A»)
  const ocrFix = t => t.replace(/\b[S5$][\$]?\s?\.?\s?R\s?\.?\s?[LlI1]\b\.?/g, 'S.R.L.').replace(/\bS\$/g, 'S');
  function classify(text, { title = '' } = {}) {
    const t = ocrFix((title ? title + '\n' : '') + String(text || '').slice(0, 30000));
    if (t.replace(/\s/g, '').length < 40) return { type: null, label: null };
    let best = null;
    for (const [type, label, article, strong, weak] of TYPES) {
      if (type === 'fattura' && /^\s*nota\s+di\s+credito\b/i.test(title)) continue; // cita la fattura che corregge
      let s = 0;
      for (const re of strong) if (re.test(t)) s += 3;
      for (const re of weak) if (re.test(t)) s += 1;
      // indizi nelle prime righe contano di più (è l'intestazione); il titolo del documento più di tutto
      const head = t.slice(0, 600);
      if (strong.some(re => re.test(head))) s += 2;
      if (title && (strong.some(re => re.test(title)) || weak.some(re => re.test(title)))) s += 6;
      if (!best || s > best.score) best = { type, label, article, score: s };
    }
    if (!best || best.score < 4) best = { type: null, label: null, article: '', score: best?.score || 0 };
    return { ...best, date: mainDate(t, best.type), number: best.type ? number(t, best.type) : number(t, ''), party: party(t, best.type), subject: subject(t) };
  }
  return { classify, dates, mainDate, number, party, subject, TYPES };
})();

/* =====================================================================
   Riconoscimento al caricamento: appena apri un documento, file360 guarda com'è fatto
   (scansione o testo, peso, pagine capovolte, campi da compilare, firme, fattura allegata,
   bilancio, tabelle, dati personali, protezioni, formati diversi) e propone cosa fare, con il perché.
   L'analisi è progressiva (i risultati compaiono man mano), non blocca la pagina e si ferma
   presto sui documenti grandi (si guardano al massimo 60 pagine, scelte su tutto il documento).
   I fatti raccolti servono anche all'assistente (ricette intelligenti).
   ===================================================================== */
export const DocInsight = (() => {
  const cache = new WeakMap(); // bytes della versione → analisi (promessa)
  const SAMPLE = 60;
  const money = /(?:€\s?)?\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g;
  // segni nel file grezzo (senza aprirlo): firme, cifratura, moduli XFA. Si salta da una «/» all'altra: trasformare in testo un
  // file da 18 MB fermava la pagina 0,15 secondi a ogni modifica, proprio mentre si aspettava di vederla
  function rawMarks(bytes) {
    const r = { sigs: 0, encrypt: false, xfa: false },
      spazio = c => c === 32 || (c >= 9 && c <= 13) || c === 160,
      dice = (p, parola) => {
        for (let k = 0; k < parola.length; k++) if (bytes[p + k] !== parola.charCodeAt(k)) return 0;
        return p + parola.length;
      };
    for (let i = bytes.indexOf(47); i >= 0; i = bytes.indexOf(47, i + 1)) {
      const c = bytes[i + 1];
      if (c === 66) {
        let q = dice(i + 1, 'ByteRange');
        if (!q) continue;
        while (spazio(bytes[q])) q++;
        if (bytes[q] === 91) r.sigs++;
      } else if (c === 69 && !r.encrypt) {
        const q = dice(i + 1, 'Encrypt');
        r.encrypt = !!q && spazio(bytes[q]);
      } else if (c === 88 && !r.xfa) {
        const q = dice(i + 1, 'XFA');
        r.xfa = !!q && spazio(bytes[q]);
      }
    }
    return r;
  }
  // pagine da guardare: tutte fino a 60, altrimenti le prime, le ultime e alcune in mezzo
  function sample(n) {
    if (n <= SAMPLE) return Array.from({ length: n }, (_, i) => i + 1);
    const s = new Set();
    for (let p = 1; p <= 25; p++) s.add(p);
    for (let p = n - 9; p <= n; p++) s.add(p);
    const step = (n - 35) / 25;
    for (let k = 0; k < 25; k++) s.add(26 + Math.round(k * step));
    return [...s].filter(p => p >= 1 && p <= n).sort((a, b) => a - b);
  }
  const sizeKey = v => {
    const w = Math.round((Math.abs(v[2] - v[0]) * 25.4) / 72),
      hh = Math.round((Math.abs(v[3] - v[1]) * 25.4) / 72);
    return w < hh ? `${w}x${hh}` : `${hh}x${w}`;
  };

  async function analyze(bytes, onUpdate = () => {}) {
    const f = {
      size: bytes.length,
      pages: 0,
      sampled: 0,
      scanned: [],
      textPages: 0,
      upside: [],
      sideways: [],
      fields: 0,
      sigFields: 0,
      signed: false,
      encrypted: false,
      needsPassword: false,
      restricted: false,
      attachments: [],
      fatturaXml: false,
      pdfa: null,
      formats: {},
      pii: {},
      bilancio: false,
      moneyLines: 0,
      text: '',
      title: '',
      done: false,
    };
    try {
      const m = rawMarks(bytes);
      f.signed = m.sigs > 0;
      f.encrypted = m.encrypt;
      f.xfa = m.xfa;
    } catch {}
    onUpdate(f);
    let doc;
    try {
      doc = await pdfCondiviso(bytes);
    } catch (e) {
      if (e?.name === 'PasswordException') f.needsPassword = true;
      f.done = true;
      onUpdate(f);
      return f;
    }
    try {
      f.pages = doc.numPages;
      try {
        const md = await doc.getMetadata();
        f.title = (md?.info?.Title || '').trim();
        const part = md?.metadata?.get?.('pdfaid:part');
        f.pdfa = part ? String(part) : null;
      } catch {}
      try {
        const perms = await doc.getPermissions();
        f.restricted = Array.isArray(perms) && perms.length < 8;
      } catch {}
      try {
        const fo = await doc.getFieldObjects();
        if (fo)
          for (const arr of Object.values(fo))
            for (const x of arr) {
              if (x.type === 'signature') f.sigFields++;
              else if (x.editable !== false && x.type) f.fields++;
            }
        if (f.sigFields) f.signed = true;
      } catch {}
      try {
        const att = await doc.getAttachments();
        if (att)
          for (const a of Object.values(att)) {
            const name = a.filename || '';
            f.attachments.push(name);
            if (/\.xml(\.p7m)?$/i.test(name) && a.content) {
              const head = new TextDecoder('latin1').decode(a.content.subarray(0, 4096));
              if (/FatturaElettronica|p:FatturaElettronica|<FatturaElettronicaHeader/i.test(head) || /\.p7m$/i.test(name)) f.fatturaXml = true;
            }
          }
      } catch {}
      onUpdate(f);
      const pages = sample(f.pages);
      let k = 0;
      for (const p of pages) {
        const page = await doc.getPage(p);
        const key = sizeKey(page.view);
        f.formats[key] = (f.formats[key] || 0) + 1;
        const tc = await page.getTextContent();
        const chars = tc.items.reduce((s, it) => s + (it.str ? it.str.replace(/\s/g, '').length : 0), 0);
        if (chars < 20) f.scanned.push(p);
        else {
          f.textPages++;
          try {
            const o = await PageOrient.fromText(page);
            if (o && o.rot === 180) f.upside.push(p);
            else if (o && o.rot) f.sideways.push(p);
          } catch {}
          if (f.text.length < 120000) {
            const t = tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('');
            f.text += '\n' + t;
            f.moneyLines += t.split('\n').filter(l => (l.match(money) || []).length >= 2).length;
          }
        }
        page.cleanup();
        f.sampled++;
        if (++k % 8 === 0) {
          onUpdate(f);
          await tick();
        }
      }
      // proporzione sul documento intero (se si è guardato un campione)
      if (f.sampled < f.pages) f.scannedShare = f.scanned.length / f.sampled;
      const sample2 = f.text.slice(0, 60000);
      if (Moduli.BilancioKit) f.bilancio = Moduli.BilancioKit.looksLike(sample2); // solo se il suo codice c'è già: è un'analisi in sottofondo
      if (typeof PiiKit !== 'undefined' && sample2.trim()) {
        try {
          for (const x of PiiKit.detect(sample2, { cfs: PiiKit.cfsOf(sample2) })) if (x.sure) f.pii[x.cat] = (f.pii[x.cat] || 0) + 1;
        } catch (e) {
          console.warn(e);
        }
      }
      if (typeof DocKind !== 'undefined') {
        try {
          f.kind = DocKind.classify(f.text, { title: f.title });
        } catch (e) {
          console.warn(e);
        }
      }
    } finally {
      try {
        doc.destroy();
      } catch {}
    }
    f.done = true;
    onUpdate(f);
    return f;
  }
  // analisi della versione (una volta sola per gli stessi byte)
  function of(bytes, onUpdate) {
    let e = cache.get(bytes);
    if (!e) {
      e = { last: null, subs: new Set(), pr: null };
      cache.set(bytes, e);
      e.pr = analyze(bytes, f => {
        e.last = f;
        e.subs.forEach(fn => {
          try {
            fn(f);
          } catch {}
        });
      });
    }
    if (onUpdate) {
      e.subs.add(onUpdate);
      if (e.last) onUpdate(e.last);
    }
    return { promise: e.pr, off: () => onUpdate && e.subs.delete(onUpdate) };
  }

  /* —— consigli: cosa fare, perché, in ordine di utilità —— */
  const n = (k, a, b) => plural(k, a, b);
  function advise(f) {
    const out = [];
    const add = (tool, prio, text, cta) => {
      if (TOOLS[tool] && !out.some(x => x.tool === tool)) out.push({ tool, prio, text, cta });
    };
    if (f.needsPassword) add('proteggi', 100, 'È protetto da password: per lavorarci va prima sbloccato.', 'Sblocca');
    if (f.fatturaXml) add('fatture', 96, 'Contiene la fattura elettronica originale (XML allegato).', 'Apri la fattura');
    const scanAll = f.sampled && f.scanned.length === f.sampled;
    if (scanAll)
      add('ocr', 95, `È una scansione: ${f.pages === 1 ? 'la pagina non ha' : 'le pagine non hanno'} testo da cercare o copiare.`, 'Rendi ricercabile');
    else if (f.scanned.length)
      add(
        'ocr',
        80,
        `${f.scannedShare ? 'Circa ' + Math.round(f.scannedShare * f.pages) : f.scanned.length} ${f.scanned.length === 1 && !f.scannedShare ? 'pagina è una scansione' : 'pagine sono scansioni'} senza testo.`,
        'Rendi ricercabile',
      );
    const rot = f.upside.length + f.sideways.length;
    if (rot)
      add(
        'ruota',
        92,
        [
          f.upside.length ? n(f.upside.length, 'pagina capovolta', 'pagine capovolte') : '',
          f.sideways.length ? n(f.sideways.length, 'pagina di lato', 'pagine di lato') : '',
        ]
          .filter(Boolean)
          .join(' e ') +
          ` (p. ${[...f.upside, ...f.sideways]
            .sort((a, b) => a - b)
            .slice(0, 6)
            .join(', ')}).`,
        'Raddrizza',
      );
    if (f.fields) add('moduli', 90, `È un modulo con ${n(f.fields, 'campo', 'campi')} da compilare.`, 'Compila');
    const mb = f.size / 1048576;
    if (mb > 10) add('comprimi', 88, `Pesa ${fmtSize(f.size)}: per email, PEC e portali conviene alleggerirlo.`, 'Comprimi');
    else if (mb > 2.5 && f.pages && f.size / f.pages > 600e3)
      add('comprimi', 60, `Pesa ${fmtSize(f.size)} (${fmtSize(f.size / f.pages)} a pagina): si può alleggerire.`, 'Comprimi');
    if (f.signed) add('firme', 78, 'È firmato digitalmente: puoi verificare chi ha firmato e se il documento è integro.', 'Verifica la firma');
    if (f.pdfa) add('verificapdfa', 70, `Dichiara di essere PDF/A-${f.pdfa}: verifico se lo è davvero, regola per regola.`, 'Verifica');
    if (f.bilancio) add('analisi', 77, 'È un bilancio: indici, flussi di cassa, rischio e valutazione dell’azienda in un’analisi completa.', 'Analizza');
    if (f.bilancio) add('excel', 76, 'È un bilancio: in Excel con voci ed esercizi affiancati, pronti per i calcoli.', 'In Excel');
    else if (f.moneyLines >= 8) add('excel', 55, 'Ha tabelle con importi: in Excel diventano numeri da sommare e ordinare.', 'In Excel');
    const pii = Object.entries(f.pii).filter(([, c]) => c);
    if (pii.length) {
      const order = typeof PiiKit !== 'undefined' ? PiiKit.ORDER : [];
      const lbl = {
        cf: ['codice fiscale', 'codici fiscali'],
        iban: ['IBAN', 'IBAN'],
        email: ['email', 'email'],
        tel: ['telefono', 'telefoni'],
        piva: ['partita IVA', 'partite IVA'],
        doc: ['documento d’identità', 'documenti d’identità'],
        targa: ['targa', 'targhe'],
        nascita: ['data di nascita', 'date di nascita'],
        indirizzo: ['indirizzo', 'indirizzi'],
        nome: ['nome', 'nomi'],
        carta: ['carta di pagamento', 'carte di pagamento'],
        utenza: ['codice di utenza', 'codici di utenza'],
        web: ['indirizzo web', 'indirizzi web'],
        catasto: ['dato catastale', 'dati catastali'],
        ente: ['società o ente', 'società o enti'],
        luogo: ['luogo', 'luoghi'],
        sanita: ['dato sanitario', 'dati sanitari'],
        giudiziari: ['dato giudiziario', 'dati giudiziari'],
        particolari: ['dato particolare', 'dati particolari'],
        segno: ['segno particolare', 'segni particolari'],
        importo: ['importo', 'importi'],
        data: ['data', 'date'],
      };
      const parts = pii
        .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
        .slice(0, 3)
        .map(([c, k]) => `${k} ${(lbl[c] || ['dato personale', 'dati personali'])[k === 1 ? 0 : 1]}`);
      add(
        'oscura',
        62,
        `Contiene dati personali (${parts.join(', ')}${pii.length > 3 ? '…' : ''}): prima di pubblicarlo o inoltrarlo puoi oscurarli.`,
        'Oscura',
      );
    }
    if (f.restricted && !f.needsPassword) add('proteggi', 45, 'Ha limitazioni (stampa, copia o modifica bloccate).', 'Togli le limitazioni');
    const formats = Object.keys(f.formats);
    if (formats.length > 1) add('impagina', 40, `Ha pagine di ${formats.length} formati diversi: puoi portarle tutte in A4.`, 'Uniforma');
    if (f.xfa) add('moduli', 50, 'È un modulo XFA (Adobe): alcuni campi potrebbero non vedersi fuori da Acrobat.', 'Prova a compilarlo');
    {
      const K = f.kind?.id || f.kind?.type || f.kind?.key;
      const DED = {
        estratto: ['estrattoconto', 'I movimenti in Excel, con la verifica dei saldi', 'Movimenti in Excel'],
        f24: ['f24', 'Codici tributo, debiti e crediti in Excel, con la verifica del saldo', 'F24 in Excel'],
        cu: ['f24', 'I punti della CU in Excel', 'CU in Excel'],
        visuracat: ['visure', 'Immobili, rendite, intestati e valore IMU in Excel', 'Leggi la visura'],
        visura: ['visure', 'Denominazione, codici, PEC, ATECO e cariche in Excel', 'Leggi la visura'],
        referto: ['laboratorio', 'I valori in tabella, quelli fuori intervallo evidenziati', 'Esami in tabella'],
      };
      const d = K && DED[K];
      if (d && TOOLS[d[0]]) add(d[0], 84, `Sembra ${f.kind.article} ${f.kind.label}. ${d[1]}.`, d[2]);
    }
    if (f.kind && f.kind.label && typeof TOOLS.estrai !== 'undefined')
      add('estrai', 58, `Sembra ${f.kind.article} ${f.kind.label}: posso estrarne i dati principali.`, 'Estrai i dati');
    return out.sort((a, b) => b.prio - a.prio);
  }
  // riassunto in una riga (tipo, pagine, testo/scansione)
  function summary(f) {
    const bits = [];
    if (f.kind?.label) bits.push(f.kind.label[0].toUpperCase() + f.kind.label.slice(1));
    if (f.sampled) bits.push(f.scanned.length === f.sampled ? 'scansione' : f.scanned.length ? 'testo e scansioni' : 'con testo');
    if (f.pdfa) bits.push('PDF/A-' + f.pdfa);
    return bits.join(' · ');
  }
  return { of, analyze, advise, summary };
})();

/* —— elenco dei file di uno ZIP senza aprirlo tutto (solo l'indice in fondo all'archivio) —— */
export async function zipNames(file) {
  const tailLen = Math.min(file.size, 66000 + 22);
  const tail = new Uint8Array(await file.slice(file.size - tailLen).arrayBuffer());
  const dv = new DataView(tail.buffer);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      e = i;
      break;
    }
  if (e < 0) return null;
  let count = dv.getUint16(e + 10, true),
    size = dv.getUint32(e + 12, true),
    off = dv.getUint32(e + 16, true);
  if (off === 0xffffffff || size === 0xffffffff) return null; // ZIP64: si legge tutto
  const cd = new Uint8Array(await file.slice(off, off + size).arrayBuffer());
  const cv = new DataView(cd.buffer),
    names = [];
  let q = 0;
  while (q + 46 <= cd.length && names.length < count) {
    if (cv.getUint32(q, true) !== 0x02014b50) break;
    const nl = cv.getUint16(q + 28, true),
      el = cv.getUint16(q + 30, true),
      cl = cv.getUint16(q + 32, true);
    names.push(new TextDecoder().decode(cd.subarray(q + 46, q + 46 + nl)));
    q += 46 + nl + el + cl;
  }
  return names;
}

/* =====================================================================
   Rapporti: lo stesso contenuto (titoli, testo, coppie voce/valore, tabelle) in PDF e in Word.
   Usati da «Estrai i dati», «Confronta PDF», analisi di bilancio. Stile di Officina (Manrope, accento rosso).
   blocchi: { h: 'Titolo' } · { h2: 'Sottotitolo' } · { p: 'testo', muted? } · { kv: [[voce, valore], …] }
            { table: { head: [...], rows: [[...]], widths?: [frazioni], align?: ['l'|'r'|'c'], marks?: [riga → 'add'|'del'|'mod'] } }
            { box: 'testo', tone: 'ok'|'warn'|'bad' } · { br: true } (nuova pagina)
   ===================================================================== */
export const Report = (() => {
  const toneC = {
    ok: [0.09, 0.55, 0.35],
    warn: [0.72, 0.45, 0.05],
    bad: [0.78, 0.16, 0.16],
    add: [0.09, 0.55, 0.35],
    del: [0.78, 0.16, 0.16],
    mod: [0.72, 0.45, 0.05],
  };
  async function pdf({ title, subtitle = '', blocks = [], landscape = false, label = '' }) {
    const doc = await PDFDocument.create();
    const BF = await Brand.pdfFonts(doc);
    const F = BF.r,
      FB = BF.b,
      FX = BF.x || BF.b;
    const [W, H] = landscape ? [841.89, 595.28] : [595.28, 841.89],
      M = 44;
    const ink = Brand.rgbHex(Brand.C.ink),
      mute = Brand.rgbHex(Brand.C.muted),
      line = Brand.rgbHex(Brand.C.line2 || Brand.C.line),
      acc = Brand.rgbHex(Brand.C.accent);
    let page, y;
    const newPage = () => {
      page = doc.addPage([W, H]);
      y = H - M - 8;
    };
    const need = hh => {
      if (y - hh < M + 22) {
        newPage();
        return true;
      }
      return false;
    };
    const safe = (f, t) => pdfSafe(f, String(t ?? ''));
    const wrap = (t, font, size, width) => {
      const out = [];
      for (const para of String(t ?? '').split('\n')) {
        let ln = '';
        for (const w of para.split(' ')) {
          const tryL = ln ? ln + ' ' + w : w;
          if (font.widthOfTextAtSize(safe(font, tryL), size) > width && ln) {
            out.push(ln);
            ln = w;
          } else ln = tryL;
          // parola più lunga della colonna: si spezza
          while (font.widthOfTextAtSize(safe(font, ln), size) > width && ln.length > 1) {
            let k = ln.length - 1;
            while (k > 1 && font.widthOfTextAtSize(safe(font, ln.slice(0, k)), size) > width) k--;
            out.push(ln.slice(0, k));
            ln = ln.slice(k);
          }
        }
        out.push(ln);
      }
      return out;
    };
    const text = (t, { font = F, size = 10, color = ink, x = M, width = W - 2 * M, gap = 3.2 } = {}) => {
      for (const l of wrap(t, font, size, width)) {
        need(size + gap);
        page.drawText(safe(font, l), { x, y: y - size, size, font, color });
        y -= size + gap;
      }
    };
    newPage();
    page.drawRectangle({ x: M, y: y - 3, width: 28, height: 3, color: acc });
    y -= 14;
    for (const l of wrap(title, FX, 19, W - 2 * M)) {
      page.drawText(safe(FX, l), { x: M, y: y - 19, size: 19, font: FX, color: ink });
      y -= 25;
    }
    if (subtitle) {
      text(subtitle, { size: 9.5, color: mute });
    }
    y -= 8;
    for (const b of blocks) {
      if (b.br) {
        newPage();
        continue;
      }
      if (b.h) {
        need(72);
        y -= 6;
        page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: line });
        y -= 8;
        text(b.h, { font: FB, size: 12.5, gap: 5 });
        continue;
      }
      if (b.h2) {
        need(28);
        y -= 2;
        text(b.h2, { font: FB, size: 10.5, gap: 4 });
        continue;
      }
      if (b.p != null) {
        text(b.p, { size: 9.6, color: b.muted ? mute : ink });
        y -= 3;
        continue;
      }
      if (b.box) {
        const c = rgb(...(toneC[b.tone] || toneC.ok)),
          lines = wrap(b.box, FB, 10, W - 2 * M - 20);
        need(lines.length * 13 + 14);
        page.drawRectangle({ x: M, y: y - lines.length * 13 - 10, width: W - 2 * M, height: lines.length * 13 + 10, color: c, opacity: 0.1 });
        lines.forEach((l, i) => page.drawText(safe(FB, l), { x: M + 10, y: y - 15 - i * 13, size: 10, font: FB, color: c }));
        y -= lines.length * 13 + 18;
        continue;
      }
      if (b.kv) {
        const kw = Math.min(190, (W - 2 * M) * 0.36);
        for (const [k, v] of b.kv) {
          const lines = wrap(v, F, 9.5, W - 2 * M - kw - 8);
          need(lines.length * 12.5 + 3);
          page.drawText(safe(F, k), { x: M, y: y - 9.5, size: 8.8, font: F, color: mute });
          lines.forEach((l, i) => page.drawText(safe(F, l), { x: M + kw, y: y - 9.5 - i * 12.5, size: 9.5, font: F, color: ink }));
          y -= lines.length * 12.5 + 3;
        }
        y -= 4;
        continue;
      }
      if (b.table) {
        const { head = [], rows = [], align = [], marks = [] } = b.table;
        const nC = Math.max(head.length, ...rows.map(r => r.length));
        const fr = b.table.widths || Array(nC).fill(1 / nC),
          tot = fr.reduce((a, c) => a + c, 0);
        const ws = fr.map(f => ((W - 2 * M) * f) / tot),
          xs = ws.reduce((a, w, i) => (a.push(i ? a[i - 1] + ws[i - 1] : M), a), []);
        const size = b.table.size || 8.6,
          lh = size + 3;
        const drawRow = (cells, { bold = false, bg = null, color = ink } = {}) => {
          const font = bold ? FB : F;
          const wr = cells.map((c, i) => wrap(c, font, size, ws[i] - 8));
          const hh = Math.max(1, ...wr.map(l => l.length)) * lh + 6;
          if (need(hh) && head.length && !bold) drawRow(head, { bold: true, bg: Brand.rgbHex('#F2F1EE') });
          if (bg) page.drawRectangle({ x: M, y: y - hh, width: W - 2 * M, height: hh, color: bg, opacity: bg.__op || 1 });
          wr.forEach((lines, i) =>
            lines.forEach((l, k) => {
              const tw = font.widthOfTextAtSize(safe(font, l), size);
              const x = align[i] === 'r' ? xs[i] + ws[i] - 4 - tw : align[i] === 'c' ? xs[i] + (ws[i] - tw) / 2 : xs[i] + 4;
              page.drawText(safe(font, l), { x, y: y - 3 - size - k * lh, size, font, color });
            }),
          );
          y -= hh;
          page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: line });
        };
        if (head.length) {
          need(lh * 3);
          drawRow(head, { bold: true, bg: Brand.rgbHex('#F2F1EE') });
        }
        rows.forEach((r, i) => {
          const mk = marks[i];
          drawRow(
            r.map(c => c ?? ''),
            mk ? { color: rgb(...toneC[mk]) } : {},
          );
        });
        y -= 8;
        continue;
      }
    }
    Brand.decorate(doc, BF, { label: label || title, ml: M, mr: M, foot: 24 });
    doc.setTitle(title);
    doc.setProducer('file360');
    doc.setCreationDate(new Date());
    return doc.save();
  }

  // Word (.docx): stessi blocchi, con stili veri (Titolo 1/2) e tabelle con intestazione ripetuta
  async function docx({ title, subtitle = '', blocks = [], landscape = false }) {
    const esc = s =>
      String(s ?? '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
        .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const run = (t, { b = false, color = null, size = null } = {}) =>
      String(t ?? '')
        .split('\n')
        .map(
          (l, i) =>
            `${i ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr>${b ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${size ? `<w:sz w:val="${size}"/>` : ''}</w:rPr><w:t ` +
            `xml:space="preserve">${esc(l)}</w:t></w:r>`,
        )
        .join('');
    const para = (t, { style = null, b = false, color = null, size = null, keep = false } = {}) =>
      `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keep ? '<w:keepNext/>' : ''}</w:pPr>${run(t, { b, color, size })}</w:p>`;
    const tone = { ok: '178C59', warn: 'B87307', bad: 'C72929', add: '178C59', del: 'C72929', mod: 'B87307' };
    const pageW = landscape ? 16838 : 11906,
      pageH = landscape ? 11906 : 16838,
      mar = 1000,
      inner = pageW - 2 * mar;
    const table = (head, rows, widths, align = [], marks = []) => {
      const nC = Math.max(head.length, ...rows.map(r => r.length));
      const fr = widths || Array(nC).fill(1 / nC),
        tot = fr.reduce((a, c) => a + c, 0);
      const tw = fr.map(f => Math.round((inner * f) / tot));
      const cell = (t, i, { b = false, shade = null, color = null } = {}) =>
        `<w:tc><w:tcPr><w:tcW w:w="${tw[i]}" w:type="dxa"/>${shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ''}</w:tcPr><w:p><w:pPr><w:spacing ` +
        `w:before="20" w:after="20"/>${align[i] === 'r' ? '<w:jc w:val="right"/>' : align[i] === 'c' ? '<w:jc w:val="center"/>' : ''}</w:pPr>${run(t, { b, color, size: 18 })}</w:p></w:tc>`;
      const border = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="D9D7D2"/>`).join('')}</w:tblBorders>`;
      return (
        `<w:tbl><w:tblPr><w:tblW w:w="${inner}" w:type="dxa"/>${border}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${tw.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
        (head.length ? `<w:tr><w:trPr><w:tblHeader/></w:trPr>${head.map((h2, i) => cell(h2, i, { b: true, shade: 'F2F1EE' })).join('')}</w:tr>` : '') +
        rows
          .map(
            (r, k) =>
              `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({ length: nC }, (_, i) => cell(r[i] ?? '', i, { color: marks[k] ? tone[marks[k]] : null })).join('')}</w:tr>`,
          )
          .join('') +
        '</w:tbl><w:p/>'
      );
    };
    let body = para(title, { style: 'Title' }) + (subtitle ? para(subtitle, { color: '6F727C', size: 19 }) : '');
    for (const b of blocks) {
      if (b.br) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      else if (b.h) body += para(b.h, { style: 'Heading1', keep: true });
      else if (b.h2) body += para(b.h2, { style: 'Heading2', keep: true });
      else if (b.p != null) body += para(b.p, { color: b.muted ? '6F727C' : null });
      else if (b.box) body += para(b.box, { b: true, color: tone[b.tone] || tone.ok });
      else if (b.kv)
        body += table(
          [],
          b.kv.map(([k, v]) => [k, v]),
          [0.34, 0.66],
        );
      else if (b.table) body += table(b.table.head || [], b.table.rows || [], b.table.widths, b.table.align, b.table.marks);
    }
    const sect =
      `<w:sectPr><w:pgSz w:w="${pageW}" w:h="${pageH}"${landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${mar}" w:right="${mar}" w:bottom="${mar}" w:left="${mar}" ` +
      `w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>`;
    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const styles =
      `${head}<w:styles ${W_NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" ` +
      `w:cs="Calibri"/><w:sz w:val="21"/><w:lang w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing ` +
      `w:after="100" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
      (`<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing ` +
        `w:after="80"/><w:pBdr><w:top w:val="single" w:sz="24" w:space="6" w:color="E0453A"/></w:pBdr></w:pPr><w:rPr><w:b/><w:sz ` +
        `w:val="38"/><w:color w:val="17181C"/></w:rPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next ` +
        `w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl ` +
        `w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="27"/><w:color w:val="17181C"/></w:rPr></w:style>`) +
      (`<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next ` +
        `w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="60"/><w:outlineLvl ` +
        `w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/><w:color w:val="3A3C42"/></w:rPr></w:style></w:styles>`);
    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ` +
        `ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ` +
        `ContentType="application/xml"/><Override PartName="/word/document.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override ` +
        `PartName="/word/styles.xml" ` +
        `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override ` +
        `PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    );
    zip.file(
      '_rels/.rels',
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship ` +
        `Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ` +
        `Target="word/document.xml"/><Relationship Id="rId2" ` +
        `Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" ` +
        `Target="docProps/core.xml"/></Relationships>`,
    );
    zip.file(
      'word/_rels/document.xml.rels',
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship ` +
        `Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" ` +
        `Target="styles.xml"/></Relationships>`,
    );
    zip.file('word/styles.xml', styles);
    zip.file('word/document.xml', `${head}<w:document ${W_NS}><w:body>${body}${sect}</w:body></w:document>`);
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    zip.file(
      'docProps/core.xml',
      `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
        `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
        `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>file360</dc:creator><dcterms:created ` +
        `xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`,
    );
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
  return { pdf, docx, DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
})();
