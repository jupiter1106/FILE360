import { PiiKit } from './app/pii.js';
/* =====================================================================
   Dati del contratto: legge il testo di un contratto di qualsiasi tipo e ne ricava tutti i dati fondamentali (tipo, parti
   con codici e sedi, oggetto, durata, rinnovo, disdetta e recesso, importi, pagamenti, garanzie, penali, vincoli, foro,
   legge applicabile, firme, registrazione, allegati, norme), ognuno con la frase da cui viene, l'articolo e la pagina.
   Regole scritte sul testo, sul dispositivo: nessuna intelligenza artificiale, nessun dato inviato.
   Un dato che il contratto non contiene non si inventa: va fra quelli «non indicati».
   ===================================================================== */
export const DatiContratto = (() => {
  /* ---------- numeri, importi, durate, date ---------- */
  const PAROLE = {
    un: 1,
    uno: 1,
    una: 1,
    due: 2,
    tre: 3,
    quattro: 4,
    cinque: 5,
    sei: 6,
    sette: 7,
    otto: 8,
    nove: 9,
    dieci: 10,
    undici: 11,
    dodici: 12,
    quindici: 15,
    diciotto: 18,
    venti: 20,
    ventiquattro: 24,
    trenta: 30,
    trentasei: 36,
    quarantacinque: 45,
    sessanta: 60,
    novanta: 90,
    centoventi: 120,
    centottanta: 180,
  };
  const NUM = `(\\d{1,3}|${Object.keys(PAROLE).join('|')})`;
  const TRA = '\\s*(?:\\(\\s*[a-zà-ù]+\\s*\\)\\s*)?'; // «60 (sessanta) giorni»
  const numero = s => {
    s = String(s || '')
      .toLowerCase()
      .trim();
    return /^\d+$/.test(s) ? +s : (PAROLE[s] ?? null);
  };
  const UNITA = '(anni|anno|mesi|mese|settimane|settimana|giorni|giorno|ore|ora)';
  const QTA = new RegExp(`${NUM}${TRA}${UNITA}\\b`, 'i');
  const unita = u => (/^ann/.test(u) ? 'anni' : /^mes/.test(u) ? 'mesi' : /^settim/.test(u) ? 'settimane' : /^or/.test(u) ? 'ore' : 'giorni');
  const qta = (s, re = QTA) => {
    const m = re.exec(s || '');
    if (!m) return null;
    const n = numero(m[1]);
    if (n == null) return null;
    const u = unita(m[2].toLowerCase());
    return { n, u, mesi: u === 'anni' ? n * 12 : u === 'mesi' ? n : u === 'settimane' ? n / 4.35 : u === 'giorni' ? n / 30.44 : 0 };
  };
  const SING = { anni: 'anno', mesi: 'mese', settimane: 'settimana', giorni: 'giorno', ore: 'ora' };
  const durataTesto = q => (q ? `${q.n} ${q.n === 1 ? SING[q.u] : q.u}` : '');
  const durataMesi = m => (m % 12 === 0 ? (m === 12 ? '1 anno' : `${m / 12} anni`) : m === 1 ? '1 mese' : `${m} mesi`);

  // importi: «euro 1.500,00», «€ 65», «24.000,00 euro», «EUR 10»; il valore e dove sta nella frase
  const IMP = /(?:€|\beuro\b|\beur\b)\s*([\d.]+(?:,\d{1,2})?)|([\d.]+(?:,\d{1,2})?)\s*(?:€|\beuro\b|\beur\b)/gi;
  const importi = s => {
    const out = [];
    IMP.lastIndex = 0;
    let m;
    while ((m = IMP.exec(s))) {
      const raw = m[1] || m[2];
      if (!/\d/.test(raw)) continue;
      const v = parseFloat(raw.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
      if (isFinite(v) && v > 0) out.push({ v, at: m.index, fine: m.index + m[0].length });
    }
    return out;
  };
  // una riga di tabella: un nome breve e un importo in fondo («Totale lavori euro 28.000,00», «Standard 6,90 €»)
  const RIGA = /^([A-Za-zÀ-ú(][^.;:€]{1,45}?)\s+(?:(?:euro|eur|€)\s?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?\s?(?:€|euro|eur))$/i;
  const RIGA0 = /^([A-Za-zÀ-ú(][^.;:€]{1,45}?)\s+(?:gratuit[oa]|inclus[oa]|compres[oa]|nessuno)$/i;
  // sempre con il separatore delle migliaia (Intl non lo mette nei numeri di quattro cifre: «6000,00 €»)
  const eur = v => (v == null ? '' : new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(v));
  const perc = s => {
    const m = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|per\s?cento)/i.exec(s || '');
    return m ? m[1].replace('.', ',') + '%' : null;
  };

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const DATA = new RegExp(`(\\d{1,2})\\s*[/.-]\\s*(\\d{1,2})\\s*[/.-]\\s*(\\d{4}|\\d{2})\\b|(\\d{1,2})\\s*[°º]?\\s+(${MESI.join('|')})\\s+(\\d{4})`, 'gi');
  const utc = (y, m, d) => {
    const t = Date.UTC(y, m - 1, d);
    const x = new Date(t);
    return x.getUTCDate() === d && x.getUTCMonth() === m - 1 && y > 1900 && y < 2200 ? t : null;
  };
  // tutte le date di una frase, con la posizione
  const date = s => {
    const out = [];
    DATA.lastIndex = 0;
    let m;
    while ((m = DATA.exec(s || ''))) {
      const t = m[1] ? utc(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]) : utc(+m[6], MESI.indexOf(m[5].toLowerCase()) + 1, +m[4]);
      if (t != null) out.push({ t, at: m.index, fine: m.index + m[0].length });
    }
    return out;
  };
  const gg = t => (t == null ? '' : new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }));
  const iso = t => (t == null ? '' : new Date(t).toISOString().slice(0, 10));
  const piuMesi = (t, n) => {
    const d = new Date(t);
    const g = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + Math.trunc(n));
    const fine = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(g, fine));
    return d.getTime();
  };
  const piu = (t, q) => (q.u === 'giorni' ? t + q.n * 864e5 : q.u === 'settimane' ? t + q.n * 7 * 864e5 : piuMesi(t, q.mesi));
  const meno = (t, q) => (q.u === 'giorni' ? t - q.n * 864e5 : q.u === 'settimane' ? t - q.n * 7 * 864e5 : piuMesi(t, -q.mesi));

  const low = s =>
    String(s || '')
      .toLowerCase()
      .replace(/[’`‘]/g, "'")
      .replace(/\s+/g, ' ');
  const pulito = s =>
    String(s || '')
      .replace(/\*\*/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.;:])/g, '$1')
      .trim();
  // una frase lunga si accorcia alla parola
  const corto = (s, n = 220) => {
    s = pulito(s);
    if (s.length <= n) return s;
    const c = s.slice(0, n);
    return c.slice(0, Math.max(c.lastIndexOf(' '), n - 30)).replace(/[,;:\s]+$/, '') + '…';
  };
  // senza le parole vuote in fondo («per ogni giorno di ritardo nell'ultimazione dei» → «… nell'ultimazione»)
  const coda = s => {
    let x = String(s).trim();
    for (let y; (y = x.replace(/\s+(?:di|dei|del|della|delle|degli|dello|nel|nella|nei|al|alla|ai|e|a|da|in|con|per)$/i, '')) !== x;) x = y;
    return x;
  };
  const maiuscola = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

  /* ---------- il testo: articoli e frasi, con la pagina ---------- */
  // un'intestazione d'articolo: «Art. 3», «Articolo 3 -», «3) Durata», «3. DURATA», «ARTICOLO 3»
  const TESTA =
    /^\s*(?:(?:[Aa]rt(?:icolo)?\.?\s*\d+[a-z°]*(?:\s*(?:bis|ter))?)|(?:ARTICOLO\s+\d+)|(?:\d{1,2}\s*[.)]\s+[A-ZÀ-Ú][A-ZÀ-Úa-zà-ù'’ ,]{2,70}(?:[.:–-]|$))|(?:PREMESS[OAE]\b.*))/;
  function segmenta(pagine) {
    const righe = [];
    for (const pg of pagine) {
      const t = String(pg.testo ?? pg.body ?? pg.text ?? '')
        .replace(/\r/g, '')
        .replace(/\*\*/g, '')
        .replace(/([a-zà-ù])-\n([a-zà-ù])/g, '$1$2')
        .replace(/[ \t\u00a0]+/g, ' ');
      // la fine della pagina non chiude il paragrafo: una frase può continuare nella pagina dopo
      for (const r of t.split('\n')) if (r.trim()) righe.push({ t: r, p: pg.p ?? pg.n ?? 1 });
    }
    const art = [];
    let cur = { titolo: 'Premesse', righe: [], p: righe[0]?.p ?? 1 };
    for (const r of righe) {
      const x = r.t.trim();
      if (TESTA.test(x) && x.length < 160 && !/^\d{1,2}\s*[.)]\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+/.test(x)) {
        if (cur.righe.some(y => y.t.trim()) || art.length) art.push(cur);
        cur = { titolo: x.replace(/\s+/g, ' ').slice(0, 90), righe: [], p: r.p };
      } else cur.righe.push(r);
    }
    art.push(cur);
    const frasi = [];
    // le righe di una tabella («Impianto elettrico   euro 7.800,00», «Ritiro in negozio   gratuito»): ognuna è un dato a sé,
    // con il nome scritto nella riga; l'intestazione («Voce   Importo») non è una frase
    const riga = x => x.length <= 70 && !/[.;:]$/.test(x) && (RIGA.test(x) || RIGA0.test(x));
    for (const a of art) {
      const R = a.righe;
      // almeno due righe di fila: una riga di paragrafo che finisce con un importo non è una tabella
      R.forEach((r, j) => {
        if (riga(r.t.trim()) && (riga(R[j - 1]?.t.trim() || '') || riga(R[j + 1]?.t.trim() || ''))) r.riga = true;
      });
    }
    for (const a of art)
      a.righe.forEach((r, j) => {
        const x = r.t.trim();
        if (!r.riga && a.righe[j + 1]?.riga && x.length <= 40 && !/[\d.,;:]/.test(x) && x.split(' ').length <= 4) r.testa = true;
      });
    const articoli = art.map((a, k) => {
      // paragrafi: righe unite, una riga vuota li separa; ogni pezzo ricorda la pagina da cui viene
      let corpo = '';
      const pezzi = [];
      for (const r of a.righe) {
        const x = r.t.trim();
        if (!x) {
          if (corpo && !corpo.endsWith('\n')) corpo += '\n';
          continue;
        }
        const aParte = r.riga || r.testa;
        if (aParte && corpo && !corpo.endsWith('\n')) corpo += '\n';
        pezzi.push([corpo.length + (corpo && !corpo.endsWith('\n') ? 1 : 0), r.p]);
        corpo += (corpo && !corpo.endsWith('\n') ? ' ' : '') + (r.testa ? '\u2063' : '') + x;
        if (aParte) corpo += '\n';
      }
      const paginaA = i => {
        let p = a.p;
        for (const [o, q] of pezzi) if (o <= i) p = q;
        return p;
      };
      let da = 0;
      const fr = corpo
        // non dopo un titolo o un'abbreviazione («Sig. Mario», «art. 3»)
        .split(
          /(?<=[.;:])(?<!\b(?:[Ss]ig|[Ss]igg|[Ss]ig\.ra|[Dd]ott|[Dd]ott\.ssa|[Aa]vv|[Ii]ng|[Aa]rch|[Gg]eom|[Rr]ag|[Pp]rof|[Ss]pett|[Ee]gr|[Gg]ent|n|nr|[Aa]rt|[Aa]rtt|pag|cfr)\.)\s+(?=[A-ZÀ-Ú«"(])|\n+/,
        )
        .map(x => x.trim())
        .filter(Boolean)
        .map(x => {
          const at = corpo.indexOf(x, da);
          if (at >= 0) da = at + x.length;
          const f = { t: x, l: low(x), art: k, i: frasi.length + 0, p: paginaA(Math.max(at, 0)) };
          // la riga di una tabella ricorda il suo nome (il testo prima dell'importo); l'intestazione si segna e si salta
          if (x.startsWith('\u2063')) f.t = f.l = '';
          else {
            const r = a.righe.find(y => y.riga && y.t.trim() === x),
              m = r && (RIGA.exec(x) || RIGA0.exec(x));
            if (m) f.riga = m[1].trim();
          }
          return f;
        })
        .filter(f => f.t);
      fr.forEach(f => {
        f.i = frasi.length;
        frasi.push(f);
      });
      const nome = low(a.titolo)
        .replace(/^(?:art(?:icolo)?\.?\s*\d+[a-z°]*(?:\s*(?:bis|ter))?|articolo\s+\d+|\d{1,2}\s*[.)])\s*[-–—:.)]?\s*/, '')
        .trim();
      const num = (/(\d+)/.exec(a.titolo) || [])[1] || '';
      return { titolo: a.titolo, nome, num: k === 0 && a.titolo === 'Premesse' ? '' : num, frasi: fr, p: a.p };
    });
    return { articoli, frasi, testo: righe.map(r => r.t).join('\n') };
  }

  /* ---------- che contratto è ---------- */
  // prima il titolo (le prime righe), poi il testo intero: il titolo dice il tipo meglio di tutto il resto
  const TIPI = [
    ['consumo', 'Condizioni generali di contratto', /condizioni generali/],
    ['preliminare', 'Contratto preliminare di compravendita', /\bpreliminare\b|\bcompromesso\b/],
    ['azienda', 'Cessione o affitto d’azienda', /(?:cessione|affitto|vendita|trasferimento)\s+(?:di\s+|del(?:l['’])?\s*)?(?:ramo\s+d['’]\s*)?azienda/],
    ['quote', 'Cessione di quote', /cessione\s+(?:di|delle)\s+quote/],
    ['comodato', 'Comodato', /\bcomodat/],
    ['leasing', 'Leasing', /\bleasing\b|locazione finanziaria/],
    ['locazione', 'Locazione', /\blocazione\b|\baffitto\b/],
    ['compravendita', 'Compravendita', /compravendita|\bvendita\b/],
    ['lavoro', 'Contratto di lavoro subordinato', /lavoro subordinato|\bassunzione\b|lettera di assunzione|rapporto di lavoro/],
    ['collaborazione', 'Collaborazione o lavoro autonomo', /collaborazione|lavoro autonomo|prestazione d['’]opera|prestazione occasionale/],
    ['incarico', 'Incarico professionale', /incarico professionale|conferimento (?:dell['’])?incarico|lettera d['’]incarico|mandato professionale/],
    ['appalto', 'Appalto', /\bappalt/],
    ['agenzia', 'Contratto di agenzia', /\bagenzia\b|\bpreponente\b/],
    ['franchising', 'Franchising', /franchising|affiliazione commerciale/],
    ['distribuzione', 'Distribuzione o concessione di vendita', /\bdistribuzione\b|concessione di vendita/],
    ['licenza', 'Licenza d’uso', /\blicenza\b|software as a service|\bsaas\b/],
    ['nda', 'Accordo di riservatezza', /riservatezza|non disclosure|\bnda\b|confidenzialit/],
    ['finanziamento', 'Finanziamento o mutuo', /\bmutuo\b|finanziamento|\bprestito\b/],
    ['noleggio', 'Noleggio', /\bnoleggio\b/],
    ['fornitura', 'Fornitura o somministrazione', /\bfornitura\b|somministrazione/],
    ['servizi', 'Contratto di servizi', /\bservizi?\b|\bassistenza\b|\bmanutenzione\b|\bconsulenza\b/],
    ['sponsorizzazione', 'Sponsorizzazione', /sponsorizzazion/],
    ['transazione', 'Transazione', /\btransazion/],
    ['mandato', 'Mandato', /\bmandato\b/],
    ['assicurazione', 'Polizza assicurativa', /\bpolizza\b|\bassicurativ/],
  ];
  function tipo(S) {
    const L = low(S.testo);
    // il titolo: le righe prima di «tra», «premesso», del primo articolo o del primo a capo lungo
    const righe = S.testo
      .split('\n')
      .map(r => r.trim())
      .filter(Boolean);
    const fino = righe.findIndex((r, i) => i > 0 && (TESTA.test(r) || r.length > 140));
    const testa = low(righe.slice(0, Math.min(fino < 0 ? 4 : fino, 4)).join(' ')).split(/\b(?:tra|fra)\b\s|premesso|con la presente/)[0];
    const loc = () => {
      const has = re => re.test(L);
      if (has(/uso foresteria/)) return 'Locazione a uso foresteria';
      if (has(/uso diverso|uso commerciale|uso ufficio|uso negozio|art(?:t)?\.?\s*27\b/)) return 'Locazione a uso diverso dall’abitazione';
      if (has(/studenti universitari/)) return 'Locazione per studenti universitari';
      if (has(/transitori/)) return 'Locazione abitativa transitoria';
      if (has(/canone concordato|accordo territoriale/)) return 'Locazione abitativa a canone concordato';
      if (has(/fondo rustico|fondi rustici/)) return 'Affitto di fondo rustico';
      if (has(/abitativ|abitazione|appartamento/)) return 'Locazione abitativa';
      return 'Locazione';
    };
    for (const [qui, forte] of [
      [testa, true],
      [L.slice(0, 4000), false],
    ])
      for (const [id, label, re] of TIPI) {
        if (!re.test(qui)) continue;
        // nel testo intero valgono solo le parole che non compaiono in quasi tutti i contratti
        if (!forte && ['servizi', 'licenza', 'nda', 'mandato', 'transazione', 'distribuzione', 'agenzia', 'compravendita', 'consumo'].includes(id)) continue;
        if (id === 'locazione' && !/canone|locator|conduttor|pigione/.test(L)) continue;
        if (id === 'comodato' && /\bcanone\b/.test(L) && !forte) continue;
        return { id, label: id === 'locazione' ? loc() : label, titolo: forte };
      }
    return { id: 'generico', label: 'Contratto', titolo: false };
  }

  /* ---------- le parti ---------- */
  const RUOLO =
    /\(?\s*(?:di seguito|in seguito|qui di seguito|d['’]ora (?:in poi|innanzi)|nel prosieguo|in prosieguo|appresso)\s*(?:anche\s+|per brevità\s+|,\s*)*(?:(?:denominat|definit|indicat|chiamat|nominat|identificat)\w*\s+)?(?:anche\s+|per brevità\s+|solo\s+|semplicemente\s+|come\s+)*(?:(?:il|la|lo|i|gli|le)\s+|l['’]\s*)?[«"“'‘]?\s*([A-Za-zÀ-ú][A-Za-zÀ-ú'’ ]{1,40}?)\s*[»"”'’]?\s*\)?(?=\s*[,;.:)]|\s+e\s|\s*$|\s+(?:da una|dall['’]altra|d['’]altra))/gi;
  const SOCIETA =
    /\b(?:s\.?\s?r\.?\s?l\.?s?|s\.?\s?p\.?\s?a\.?|s\.?\s?a\.?\s?s\.?|s\.?\s?n\.?\s?c\.?|s\.?\s?c\.?\s?a\.?\s?r\.?\s?l\.?|soc(?:ietà|\.)\s|società\b|coop(?:erativa)?\b|onlus\b|associazione\b|fondazione\b|consorzio\b|ente\b|comune di\b|ltd\b|gmbh\b|inc\.?\b|ditta\b|studio\b|azienda\b|istituto\b|universit|banca\b|s\.?\s?s\.?\b)/i;
  const TITOLI =
    /^(?:(?:il|la|lo|l['’]|e|tra|fra|ed)\s+)*(?:(?:sig(?:\.|nor[ae]?)?(?:\s*ra|\.ra)?|sig\.ra|dott(?:\.|ore|oressa)?(?:\s*ssa|\.ssa)?|avv(?:\.|ocato)?|ing(?:\.|egner)?|arch\.?|geom\.?|rag\.?|prof(?:\.|essor)?(?:\.ssa|essa)?|notaio|on\.)(?![a-zà-ù])\s*)+/i;
  const datiParte = (chunk, ruolo) => {
    const c = pulito(chunk)
      .replace(/^[,;:\s]+|[,;:\s]+$/g, '')
      .replace(/^(?:(?:e|ed|tra|fra|da una parte|dall['’]altra(?: parte)?|d['’]altra parte)\s*,?\s+)+/i, '');
    const L = low(c);
    if (!c || c.length < 3) return null;
    const p = { ruolo, nome: '', societa: false, cf: '', piva: '', sede: '', nascita: '', rappresentante: '', pec: '', email: '', rea: '', testo: c };
    // il nome: fino alla prima virgola o a «nato», «con sede», «C.F.»…
    let nome = c.replace(TITOLI, '');
    nome = nome.split(
      /,|\s+(?:nat[oa]\b|con sede|residente|domiciliat|c\.\s?f\.|cod(?:ice)?\.?\s+fisc|p(?:artita)?\.?\s?iva|in persona|rappresentat|iscritt|\()/i,
    )[0];
    p.nome = pulito(nome)
      .replace(/^[«"“]|[»"”]$/g, '')
      .slice(0, 90);
    p.societa = SOCIETA.test(p.nome) || /con sede|partita iva|p\.\s?iva|in persona del|legale rappresentante/i.test(c);
    const nat = new RegExp(`nat[oa]\\s+(?:a|in)\\s+([A-ZÀ-Ú][\\wÀ-ú'’ ]+?)\\s*(?:\\((\\w{2})\\))?\\s*(?:,\\s*)?(?:il|in data)\\s+(${DATA.source})`, 'i').exec(
      c,
    );
    if (nat) p.nascita = `${pulito(nat[1])}${nat[2] ? ' (' + nat[2] + ')' : ''}, ${gg(date(nat[3])[0]?.t) || nat[3]}`;
    const sede =
      /(?:con\s+sede(?:\s+legale)?(?:\s+e\s+amministrativa)?|sede\s+legale|residente|domiciliat[oa])\s+(?:in|a)\s+(.+?)(?=,\s*(?:codice|cod\.|c\.\s?f|p(?:artita)?\.?\s?iva|iscritt|in persona|rappresentat|nella persona|pec\b|e-?mail|tel|cap\s+\d|c\.a\.p|nat[oa]\b)|;|\s+\(di seguito|$)/i.exec(
        c,
      );
    if (sede) p.sede = pulito(sede[1]).replace(/[,.]$/, '');
    const rap =
      /(?:in persona del(?:la)?|in persona dell['’]|rappresentat[oa] da(?:l(?:la)?|ll['’])?|nella persona del(?:la)?|nella persona dell['’]|per mezzo del(?:la)?)\s*(?:suo\s+|sua\s+|proprio\s+|propria\s+)?((?:legale rappresentante|amministratore (?:unico|delegato)|presidente(?: del consiglio di amministrazione)?|procuratore(?: speciale)?|titolare|direttore(?: generale)?|socio amministratore|liquidatore)\s+(?:pro[\s-]tempore\s+)?)?(?:(?:[Ss]ig(?:\.|nor[ae])?(?:\s*ra|\.ra)?|[Dd]ott\.?(?:ssa)?|[Aa]vv\.?|[Ii]ng\.?|[Aa]rch\.?|[Gg]eom\.?|[Rr]ag\.?|[Pp]rof\.?(?:ssa)?)\s*)?([A-ZÀ-Ú][\wÀ-ú'’]+(?:\s+[A-ZÀ-Ú][\wÀ-ú'’]+){1,3})/.exec(
        c,
      );
    if (rap) p.rappresentante = pulito(rap[2]) + (rap[1] ? ` (${pulito(rap[1]).replace(/\s+pro[\s-]tempore$/i, '')})` : '');
    const rea = /\bR\.?\s?E\.?\s?A\.?\s*(?:n\.?|nr\.?|:)?\s*([A-Z]{2}\s?[-–]?\s?\d{4,7})/i.exec(c);
    if (rea) p.rea = rea[1].replace(/\s+/g, '');
    for (const f of PiiKit.detect(c)) {
      const v = f.text.replace(/\s/g, '');
      if (f.cat === 'cf' && !p.cf && PiiKit.cfValid(v.toUpperCase())) p.cf = v.toUpperCase();
      else if (f.cat === 'piva' && f.sure && !p.piva) p.piva = v.replace(/^IT/i, '');
      else if (f.cat === 'email') {
        const pec = /pec|legalmail|postacert|cert\./i.test(v) || /\bpec\b\s*:?\s*$/i.test(c.slice(Math.max(0, f.start - 12), f.start));
        if (pec && !p.pec) p.pec = v.toLowerCase();
        else if (!pec && !p.email) p.email = v.toLowerCase();
      }
    }
    // «codice fiscale e partita IVA 01234567897»: per le società il codice fiscale numerico è la partita IVA
    if (!p.piva && /^\d{11}$/.test(p.cf)) p.piva = p.cf;
    if (!p.cf && p.piva && /codice fiscale e partita iva|c\.f\.\s*e\s*p\.\s?iva|c\.f\.\s*\/\s*p\.\s?iva/.test(L)) p.cf = p.piva;
    if (!p.nome || p.nome.length < 2 || /^(?:le parti|parti|congiuntamente)$/i.test(p.nome)) return null;
    return p;
  };
  const RUOLI_NOTI =
    /\b(locatore|locatrice|conduttore|conduttrice|comodante|comodatario|venditore|venditrice|acquirente|promittente venditore|promissario acquirente|fornitore|cliente|committente|appaltatore|appaltante|prestatore|professionista|datore di lavoro|lavoratore|lavoratrice|dipendente|collaboratore|agente|preponente|mandante|mandatario|licenziante|licenziatario|affiliante|affiliato|concedente|concessionario|cedente|cessionario|mutuante|mutuatario|finanziatore|utilizzatore|noleggiatore|società|contraente|assicurato|assicuratore|sponsor|sponsee)\b/i;
  function parti(S) {
    // il preambolo: dal principio fino a «premesso», «si conviene», «si stipula» o al primo articolo
    const prima = S.articoli[0]?.titolo === 'Premesse' ? S.articoli[0].frasi.map(f => f.t).join(' ') : '';
    let P =
      prima ||
      S.frasi
        .slice(0, 8)
        .map(f => f.t)
        .join(' ');
    // il titolo e il numero non sono parti: si parte da «tra» / «fra»
    const tra = /(?:^|[\s,.:;])(?:tra|fra)\s*(?::|\b)/i.exec(P);
    if (tra) P = P.slice(tra.index + tra[0].length);
    const fine = /\b(?:premesso che|premesso|si conviene|si stipula|convengono|stipulano quanto|hanno convenuto|tutto ci[oò] premesso)\b/i.exec(P);
    if (fine) P = P.slice(0, fine.index);
    const out = [];
    let da = 0;
    RUOLO.lastIndex = 0;
    let m;
    while ((m = RUOLO.exec(P))) {
      const r = pulito(m[1]).replace(/\s+(?:da una parte|dall['’]altra.*)$/i, '');
      const pezzo = P.slice(da, m.index);
      da = m.index + m[0].length;
      if (/^(?:congiuntamente|insieme|singolarmente|anche|parti|le parti|ciascuna)/i.test(r) || /congiuntamente|singolarmente/i.test(m[0])) continue;
      const p = datiParte(pezzo, maiuscola(r.toLowerCase()));
      if (p) out.push(p);
    }
    // senza «di seguito»: «il Sig. X (locatore) e la Sig.ra Y (conduttore)», o solo «tra X e Y»
    if (!out.length && P.trim()) {
      const pezzi = P.split(/\s+e\s+(?=(?:la|il|lo|l['’]|i|le)?\s*(?:sig|dott|avv|ing|arch|geom|rag|prof|societ|soc\.|ditta|[A-ZÀ-Ú]))/).slice(0, 4);
      pezzi.forEach((x, i) => {
        const r = RUOLI_NOTI.exec(x);
        const p = datiParte(x.replace(/\(\s*[^)]{0,40}\)\s*$/, ''), r ? maiuscola(r[1].toLowerCase()) : `Parte ${i + 1}`);
        if (p && (p.cf || p.piva || p.sede || p.nascita || pezzi.length > 1)) out.push(p);
      });
    }
    // condizioni generali senza preambolo: le parti stanno nelle definizioni («Venditore»: Delta Shop S.r.l., con sede…;
    // per «Cliente» si intende il consumatore che…)
    if (!out.length) {
      const F = S.frasi.slice(0, 40);
      for (let j = 0; j < F.length && out.length < 4; j++) {
        const m =
          /^[«"“]\s*([A-ZÀ-Ú][\wÀ-ú'’ ]{1,30}?)\s*[»"”]\s*[:–-]\s*(.*)$/.exec(F[j].t) ||
          /^per\s+[«"“]\s*([A-ZÀ-Ú][\wÀ-ú'’ ]{1,30}?)\s*[»"”]\s+si intende\s+(.+)$/i.exec(F[j].t);
        if (!m || !RUOLI_NOTI.test(m[1])) continue;
        const resto = (m[2].trim() || F[j + 1]?.t || '').replace(/\.$/, '');
        const p = datiParte(resto, maiuscola(m[1].toLowerCase()));
        if (p) out.push({ ...p, nome: maiuscola(p.nome) });
      }
    }
    return out.slice(0, 6);
  }

  /* ---------- tutti i dati ---------- */
  const GRUPPI = [
    ['contratto', 'Il contratto'],
    ['parti', 'Le parti'],
    ['oggetto', 'Oggetto'],
    ['durata', 'Durata, rinnovo e recesso'],
    ['soldi', 'Corrispettivo e pagamenti'],
    ['garanzie', 'Garanzie, penali e responsabilità'],
    ['lavoro', 'Rapporto di lavoro'],
    ['obblighi', 'Obblighi e vincoli'],
    ['fine', 'Risoluzione e controversie'],
    ['formalita', 'Firma, registrazione e allegati'],
  ];
  // i dati che ogni contratto dovrebbe avere: se mancano lo si dice (non vuol dire che il contratto sia sbagliato)
  const ESSENZIALI = {
    tutti: [
      ['parti', 'Le parti'],
      ['oggetto', 'Oggetto'],
      ['durata', 'Durata'],
      ['corrispettivo', 'Corrispettivo o prezzo'],
      ['pagamento', 'Modalità di pagamento'],
      ['recesso', 'Recesso'],
      ['foro', 'Foro competente'],
      ['firma', 'Data e luogo di firma'],
    ],
    lavoro: [
      ['parti', 'Le parti'],
      ['inizio', 'Data di inizio'],
      ['ccnl', 'Contratto collettivo (CCNL)'],
      ['livello', 'Livello'],
      ['mansione', 'Mansione'],
      ['corrispettivo', 'Retribuzione'],
      ['orario', 'Orario'],
      ['firma', 'Data e luogo di firma'],
    ],
    // riservatezza: non ha prezzo né pagamenti; preliminare: il prezzo e il termine per l'atto definitivo
    nda: [
      ['parti', 'Le parti'],
      ['oggetto', 'Oggetto'],
      ['durata', 'Durata'],
      ['foro', 'Foro competente'],
      ['firma', 'Data e luogo di firma'],
    ],
    preliminare: [
      ['parti', 'Le parti'],
      ['oggetto', 'Oggetto'],
      ['corrispettivo', 'Prezzo'],
      ['consegna', 'Termine per l’atto definitivo'],
      ['firma', 'Data e luogo di firma'],
    ],
    consumo: [
      ['oggetto', 'Oggetto'],
      ['durata', 'Durata'],
      ['corrispettivo', 'Corrispettivo o prezzo'],
      ['recesso', 'Recesso'],
      ['foro', 'Foro competente'],
    ],
  };

  function estrai(ingresso) {
    const pagine = typeof ingresso === 'string' ? [{ p: 1, testo: ingresso }] : ingresso;
    const S = segmenta(pagine);
    const F = S.frasi;
    const A = S.articoli;
    const L = low(S.testo);
    const T = tipo(S);
    const voci = [];
    const fatti = new Set();
    const add = (g, k, l, v, f, x = {}) => {
      if (v == null || v === '' || v === false) return null;
      const it = { g, k, l, v: String(v), f: f ? { t: f.t, i: f.i, art: f.art, p: f.p } : null, ...x };
      voci.push(it);
      fatti.add(k);
      return it;
    };
    // le frasi di un argomento: prima quelle degli articoli col titolo giusto, poi le altre
    const artCon = re => new Set(A.map((a, i) => (re && re.test(a.nome) ? i : -1)).filter(i => i >= 0));
    const tutte = (re, { tit = null, not = null } = {}) => {
      const sì = artCon(tit);
      const ok = F.filter(f => re.test(f.l) && !(not && not.test(f.l)));
      return [...ok.filter(f => sì.has(f.art)), ...ok.filter(f => !sì.has(f.art))];
    };
    const una = (re, o) => tutte(re, o)[0] || null;
    const artDi = f => (f ? A[f.art] : null);

    /* il contratto */
    const titolo = S.testo
      .split('\n')
      .map(r => pulito(r))
      .find(r => r.length > 6 && r.length < 140 && /contratt|accordo|scrittura privata|condizioni|convenzione|lettera d['’]|incarico|patto|atto/i.test(r));
    add('contratto', 'tipo', 'Tipo di contratto', T.label, null);
    if (titolo)
      add('contratto', 'titolo', 'Titolo', maiuscola(titolo.toLowerCase() === titolo || titolo.toUpperCase() !== titolo ? titolo : titolo.toLowerCase()), null);
    const fnum = F.slice(0, 12).find(f =>
      /\b(?:contratto|accordo|ordine|repertorio|rep\.|convenzione|pratica)\s*(?:n\.|nr\.?|n°|numero)\s*[\w/.-]+/i.test(f.t),
    );
    if (fnum) {
      const m = /\b(?:contratto|accordo|ordine|repertorio|rep\.|convenzione|pratica)\s*(?:n\.|nr\.?|n°|numero)\s*([\w/.-]*\d[\w/.-]*)/i.exec(fnum.t);
      if (m) add('contratto', 'numero', 'Numero', m[1].replace(/[.,]$/, ''), fnum);
    }
    const fcig = F.find(f => /\bc\.?i\.?g\.?\s*(?:n\.?|:)?\s*[A-Z0-9]{10}\b/i.test(f.t));
    if (fcig) add('contratto', 'cig', 'CIG', /\bc\.?i\.?g\.?\s*(?:n\.?|:)?\s*([A-Z0-9]{10})\b/i.exec(fcig.t)[1], fcig);
    const fcup = F.find(f => /\bc\.?u\.?p\.?\s*(?:n\.?|:)?\s*[A-Z]\d{2}[A-Z]\d{2}[A-Z0-9]{9}\b/i.test(f.t));
    if (fcup) add('contratto', 'cup', 'CUP', /([A-Z]\d{2}[A-Z]\d{2}[A-Z0-9]{9})/.exec(fcup.t)[1], fcup);

    /* le parti */
    const P = parti(S);
    const fParti = A[0]?.frasi[0] || F[0];
    P.forEach((p, n) => {
      const fp = F.find(f => p.nome && f.t.includes(p.nome.slice(0, 20))) || fParti;
      const base = { parte: n };
      add('parti', 'parte', p.ruolo, p.nome + (p.societa ? '' : ''), fp, base);
      if (p.cf && p.cf !== p.piva) add('parti', 'cf', `${p.ruolo} · codice fiscale`, p.cf, fp, { ...base, ok: true });
      if (p.piva) add('parti', 'piva', `${p.ruolo} · ${p.cf === p.piva ? 'codice fiscale e partita IVA' : 'partita IVA'}`, p.piva, fp, { ...base, ok: true });
      if (p.nascita) add('parti', 'nascita', `${p.ruolo} · nascita`, p.nascita, fp, base);
      if (p.sede) add('parti', 'sede', `${p.ruolo} · ${p.societa ? 'sede' : 'residenza'}`, p.sede, fp, base);
      if (p.rappresentante) add('parti', 'rappresentante', `${p.ruolo} · rappresentato da`, p.rappresentante, fp, base);
      if (p.rea) add('parti', 'rea', `${p.ruolo} · REA`, p.rea, fp, base);
      if (p.pec) add('parti', 'pec', `${p.ruolo} · PEC`, p.pec, fp, base);
      if (p.email) add('parti', 'email', `${p.ruolo} · email`, p.email, fp, base);
    });
    if (P.length) fatti.add('parti');
    const ruoli = P.map(p => low(p.ruolo));
    // la parte nominata per prima in un pezzo di testo (fra quelle del contratto, poi fra i ruoli noti)
    const primoRuolo = s => {
      let best = null,
        at = Infinity;
      for (const r of ruoli) {
        const m = r && new RegExp(`\\b${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).exec(s);
        if (m && m.index < at) ((best = r), (at = m.index));
      }
      if (best) return best;
      const m = RUOLI_NOTI.exec(s);
      return m ? m[1].toLowerCase() : null;
    };

    /* oggetto */
    const artOgg = A.find(a => /^oggetto\b/.test(a.nome) && a.frasi.length);
    const fogg =
      artOgg?.frasi[0] ||
      una(/\boggetto\b|si (?:impegna|obbliga) a|concede in (?:locazione|comodato|uso|licenza)|vende\b|promette di vendere|affida|conferisce|è assunt[oa]/, {
        tit: /oggetto|assunzione|incarico|prestazion|servizi|finalit/,
        not: /^(?:art|premess)|non (?:sono|è) oggetto/,
      }) ||
      null;
    if (fogg) add('oggetto', 'oggetto', 'Oggetto', corto(fogg.t, 320), fogg);
    const fimm = una(/\b(?:sit[oa]|ubicat[oa]|situat[oa])\s+(?:in|a|nel comune di)\b|unità immobiliare|immobile sito/);
    if (fimm) {
      const m =
        /(?:sit[oa]|ubicat[oa]|situat[oa])\s+(?:in|a|nel comune di)\s+(.+?)(?=,\s*(?:compost|della superficie|di (?:mq|circa)|identificat|censit|da destinare|al piano|piano|secondo|come|per|con)\b|(?<!\bn)\.\s|;|\.?$)/i.exec(
          fimm.t,
        );
      if (m) add('oggetto', 'immobile', 'Immobile', pulito(m[1]).replace(/[,.]$/, ''), fimm);
    }
    const fcat = F.find(f => /\bfoglio\b/.test(f.l) && /\b(?:particella|mappale|part\.)\b/.test(f.l));
    if (fcat) {
      const pz = [
        ['foglio', /\bfoglio\s*(?:n\.?\s*)?(\d+)/i],
        ['particella', /\b(?:particella|mappale|part\.)\s*(?:n\.?\s*)?([\d/]+)/i],
        ['sub.', /\bsub(?:alterno|\.)?\s*(?:n\.?\s*)?(\d+)/i],
        ['categoria', /\bcategoria\s*(?:catastale\s*)?([A-F]\s?\/\s?\d{1,2})/i],
        ['classe', /\bclasse\s*(\w{1,3})\b/i],
      ]
        .map(([n, re]) => {
          const m = re.exec(fcat.t);
          return m ? `${n} ${m[1].replace(/\s/g, '')}` : null;
        })
        .filter(Boolean);
      const r = importi(fcat.t).find(x => /rendita/i.test(fcat.t.slice(Math.max(0, x.at - 40), x.at)));
      if (pz.length) add('oggetto', 'catasto', 'Dati catastali', pz.join(', ') + (r ? `, rendita ${eur(r.v)}` : ''), fcat);
    }
    const fmq = F.find(f => /(\d+(?:,\d+)?)\s*(?:mq|m²|m2|metri quadr)/.test(f.l) && /superficie|mq|m²|metri/.test(f.l));
    if (fmq) add('oggetto', 'superficie', 'Superficie', /(\d+(?:,\d+)?)\s*(?:mq|m²|m2|metri quadr)/.exec(fmq.l)[1] + ' m²', fmq);
    const fape = F.find(f => /\bape\b|attestato di prestazione energetica|classe energetica/.test(f.l) && /classe\s+(?:energetica\s+)?[a-g]\d?\b/i.test(f.t));
    if (fape) add('oggetto', 'ape', 'Classe energetica', /classe\s+(?:energetica\s+)?([A-G]\d?)\b/i.exec(fape.t)?.[1], fape);
    const fuso = una(
      /destin(?:at\w*|are)\s+(?:esclusivamente\s+)?(?:a|ad)\s+(?:uso|abitazion|uffic|negoz|attivit|sede)|locat\w* per l['’]esercizio|adibit\w* (?:a|ad)\s/,
      { not: /^contratto|ai sensi/ },
    );
    if (fuso && /locazion|comodat|affitto/.test(T.label.toLowerCase())) {
      const m = /(?:destin(?:at\w*|are)|adibit\w*)\s+((?:esclusivamente\s+)?(?:a|ad)\s+[^,.;]+)|locat\w* per (l['’]esercizio[^.;]+)/.exec(fuso.t);
      add('oggetto', 'uso', 'Uso consentito', m ? maiuscola(pulito(m[1] || m[2])) : corto(fuso.t, 200), fuso);
    }
    const fluogo = una(/(?:presso la sede|luogo di (?:esecuzione|consegna|lavoro)|sede di lavoro|consegna\w* (?:presso|a|in)\b)/, {
      tit: /luogo|sede|consegna/,
      not: /foro|tribunale|domicilio/,
    });
    if (fluogo && !/^(?:il|la)\s+(?:locatore|conduttore)/.test(fluogo.l) && T.id !== 'lavoro') {
      const m =
        /(?:presso|sede di lavoro\s*(?:è|:)?|luogo di (?:esecuzione|consegna|lavoro)\s*(?:è|:)?|consegnat\w* (?:presso|a|in)\b)\s+(.+?)(?=\.\s+[A-ZÀ-Ú]|\.$|;|$)/i.exec(
          fluogo.t,
        );
      add('oggetto', 'luogo', 'Luogo di esecuzione', m ? corto(m[1], 140) : corto(fluogo.t, 160), fluogo);
    }

    /* durata */
    const fdurata = una(
      /\bdurata\b|stipulat\w* per|per (?:la durata|il periodo|un periodo) di|valid\w* (?:per|fino)|tempo (?:in)?determinato|ha effetto dal|decorr|a decorrere|con effetto|scad(?:e|rà|enza)|ultimat\w* entro|da ultimare entro|termine (?:per l['’]ultimazione|di esecuzione)/,
      {
        tit: /durata|decorrenza|termine|validit|assunzione|tempi|esecuzione/,
        not: T.id === 'nda' ? /periodo di prova/ : /periodo di prova|garanzi|riservatezz/,
      },
    );
    let inizio = null,
      fine = null,
      qd = null,
      indeterminato = false;
    if (fdurata) {
      indeterminato = /tempo indeterminato|durata indeterminata|senza (?:limiti di |determinazione di )?(?:durata|termine)/.test(fdurata.l);
      const sx = fdurata.l.replace(/rinnov.*$|prorog.*$|disdett.*$/, '');
      qd = indeterminato ? null : qta(sx);
      if (qd && (qd.u === 'ore' || qd.mesi < 0.5)) qd = null;
      const ds = date(fdurata.t);
      const dal = ds.find(d =>
        /(?:dal|decorr\w*|a partire|con effetto|inizio|a far data)\s*(?:dal|il|da)?\s*$/i.test(fdurata.t.slice(Math.max(0, d.at - 30), d.at)),
      );
      const al = ds.find(d => /(?:\bal|fino al|scad\w*\s*(?:il|al)?|termin\w*\s*(?:il|al)?|sino al)\s*$/i.test(fdurata.t.slice(Math.max(0, d.at - 25), d.at)));
      inizio = (dal || (ds.length >= 1 && !al ? ds[0] : null))?.t ?? null;
      fine = al?.t ?? (ds.length >= 2 ? ds[1].t : null);
      if (inizio != null && fine != null && fine < inizio) [inizio, fine] = [null, null];
    }
    // l'inizio può stare in un'altra frase («decorre dal…», «a decorrere dal…»)
    if (inizio == null) {
      const fi = una(/(?:decorr\w*|a partire|con effetto|ha inizio|inizi\w*)\s+(?:dal|da|il)\b/, { not: /prova|garanzi|aggiornament|interessi|canone sar/ });
      const d = fi && date(fi.t)[0];
      if (d) {
        inizio = d.t;
        add('durata', 'inizio', 'Decorrenza', gg(d.t), fi, { iso: iso(d.t) });
      }
    } else add('durata', 'inizio', 'Decorrenza', gg(inizio), fdurata, { iso: iso(inizio) });
    if (indeterminato) add('durata', 'durata', 'Durata', 'A tempo indeterminato', fdurata);
    else if (qd) {
      // «ultimati entro 120 giorni dalla consegna del cantiere»: da quando si contano
      const da =
        /(?:ultimat|ultimare|esecuzione)[^.]*?entro[^.]*?giorni\s+(dall?['’a]\s?(?:data (?:di|della) )?(?:consegna|inizio|firma|sottoscrizione)[^,.;]{0,30})/.exec(
          fdurata.l,
        );
      add('durata', 'durata', 'Durata', durataTesto(qd) + (da ? ' ' + coda(da[1]) : ''), fdurata, { mesi: qd.mesi });
    } else if (inizio != null && fine != null) {
      const m = Math.round((fine + 864e5 - inizio) / (30.44 * 864e5));
      add('durata', 'durata', 'Durata', durataMesi(m), fdurata, { mesi: m });
    }
    if (fine == null && inizio != null && qd && qd.mesi) fine = piu(inizio, qd) - 864e5;
    if (fine != null) add('durata', 'scadenza', 'Scadenza', gg(fine), fdurata, { iso: iso(fine), calcolata: !date(fdurata?.t || '').some(d => d.t === fine) });

    // rinnovo
    const frin = una(/rinnov|prorog|tacitamente|si intende rinnovat|di anno in anno/, {
      tit: /durata|rinnov|scadenza/,
      not: /rinnovo dell['’]iscrizione|rinnovo della polizza/,
    });
    let rinnovoTacito = false;
    if (frin) {
      const no =
        /non (?:è|sarà|si intende|potrà essere)?\s*(?:tacitamente |automaticamente )?rinnov|esclus\w* (?:ogni |il )?(?:tacito )?rinnov|senza (?:alcun )?(?:tacito )?rinnov|non (?:è )?prorogabil|escluso il tacito/.test(
          frin.l,
        );
      const tac =
        !no &&
        /tacit|automatic|di anno in anno|per (?:uguale|pari|un ugual\w*|eguale) (?:periodo|durata)|si intend\w* (?:rinnovat|prorogat)|salvo disdetta|in mancanza di disdetta|se nessuna delle parti/.test(
          frin.l,
        );
      rinnovoTacito = tac;
      const per = /di anno in anno/.test(frin.l)
        ? 'di anno in anno'
        : /per (?:uguale|pari|un ugual\w*|eguale) (?:periodo|durata)/.test(frin.l)
          ? 'per un periodo uguale'
          : (() => {
              const q = qta(frin.l.replace(/^.*?(rinnov|prorog)/, ''));
              return q && q.u !== 'giorni' ? `di ${durataTesto(q)}` : '';
            })();
      add(
        'durata',
        'rinnovo',
        'Rinnovo',
        no ? 'Escluso: alla scadenza il contratto finisce' : tac ? `Tacito${per ? ', ' + per : ''}` : `Previsto${per ? ', ' + per : ''} (leggi la frase)`,
        frin,
        { avviso: tac },
      );
    }
    // preavviso: il numero subito dopo «preavviso di», «almeno», «entro» o prima di «prima»
    const PRE = new RegExp(
      `(?:preavviso\\s+(?:scritto\\s+)?(?:di\\s+)?(?:almeno\\s+)?|almeno\\s+|non oltre\\s+|entro\\s+)${NUM}${TRA}(mesi|mese|giorni|giorno|settimane)|${NUM}${TRA}(mesi|mese|giorni|giorno|settimane)\\s+(?:prima|di preavviso|antecedenti)`,
      'i',
    );
    const preavviso = f => {
      const m = PRE.exec(f.l);
      if (!m) return null;
      const n = numero(m[1] || m[3]);
      return n ? { n, u: unita(m[2] || m[4]), mesi: /mes/.test(m[2] || m[4]) ? n : n / 30.44 } : null;
    };
    const forma = l =>
      [
        [/\bpec\b|posta elettronica certificata/, 'PEC'],
        [/raccomandata/, 'raccomandata A/R'],
        [/per iscritto|forma scritta|comunicazione scritta/, 'per iscritto'],
      ].find(([re]) => re.test(l))?.[1] || '';
    const fdis = tutte(/disdett|disdire|diniego (?:di|del) rinnovo|comunicare .* (?:volontà|intenzione) di non rinnovare/, {
      tit: /durata|rinnov|disdett|recesso/,
    }).find(preavviso);
    let qdis = null;
    if (fdis) {
      qdis = preavviso(fdis);
      const fo = forma(fdis.l);
      add('durata', 'disdetta', 'Disdetta', `${durataTesto(qdis)} prima della scadenza${fo ? ', con ' + fo : ''}`, fdis, { mesi: qdis.mesi });
    }
    // recesso: chi può recedere, con quale preavviso; o se è escluso
    const frec = tutte(/\brecedere\b|\brecesso\b|\bdimission|licenziament/, {
      tit: /recesso|durata|risoluzione|cessazione|preavviso/,
      not: /^(?:art|recesso)\.?\s*\d*\s*[-–]?\s*$/,
    });
    const recessi = [];
    for (const f of frec) {
      if (recessi.length >= 3) break;
      if (recessi.some(r => r.f.i === f.i)) continue;
      const esclusa =
        /rinunci\w* (?:alla facolt[àa] di |al(?:la)? (?:diritto di )?)?recesso|non (?:può|potrà|potranno|possono) recedere|esclus\w* (?:la facolt[àa] di |il diritto di )?recesso|recesso (?:è )?esclus/.test(
          f.l,
        );
      const chi = /ciascuna (?:delle )?parti?|entrambe le parti|le parti potranno|ognuna delle parti|ciascun contraente/.test(f.l)
        ? 'Ciascuna parte'
        : (() => {
            const testa = f.l.split(/\breced|\brecesso|\bdimission|\blicenzi/)[0];
            const r = primoRuolo(testa) || primoRuolo(f.l);
            return r ? maiuscola(r) : '';
          })();
      // «può recedere entro 14 giorni dalla consegna»: un termine per recedere, non un preavviso
      const entro = !/preavvis/.test(f.l) && /entro (\d+|quattordici|trenta|sessanta) giorni\s+(dall?['’a]\s?[^,.;]{3,40})/.exec(f.l);
      if (entro && !esclusa) {
        const v = `${chi ? chi + ': ' : ''}entro ${numero(entro[1])} giorni ${coda(entro[2])}${/senza (?:indicarne|specificarne|dover indicare|alcuna)[^.]{0,12}motiv|senza motivazion/.test(f.l) ? ', senza motivo' : ''}`;
        recessi.push({ f, v });
        add('durata', 'recesso', recessi.length > 1 ? `Recesso (${recessi.length})` : 'Recesso', v, f);
        continue;
      }
      const q = preavviso(f);
      const fo = forma(f.l);
      const gravi = /gravi motivi|giusta causa/.test(f.l);
      const pen = importi(f.t)[0];
      const solo = /\bsolo\b|\bsoltanto\b|esclusivamente/.test(f.l);
      const legge = !q && /preavviso (?:previsto|stabilito|indicato|di legge)[^.]{0,30}?(?:(art\.\s?\d+\w*(?:\s?c\.c\.)?)|$|[,.;])/.exec(f.l);
      if (!q && !esclusa && !gravi && !legge && !/in qualsiasi momento|ad nutum|liberamente/.test(f.l)) continue;
      const v = esclusa
        ? `${chi ? chi + ': ' : ''}escluso`
        : [
            chi || 'Recesso',
            solo ? '(solo questa parte)' : '',
            gravi ? 'per gravi motivi' : /in qualsiasi momento|ad nutum|liberamente/.test(f.l) ? 'in qualsiasi momento' : '',
            q
              ? `con ${durataTesto(q)} di preavviso`
              : legge
                ? `con il preavviso di legge${legge[1] ? ` (${legge[1]})` : ''}`
                : /senza preavviso/.test(f.l)
                  ? 'senza preavviso'
                  : '',
            fo ? `(${fo})` : '',
            pen ? `· pagando ${eur(pen.v)}` : '',
          ]
            .filter(Boolean)
            .join(' ');
      recessi.push({ f, v });
      add('durata', 'recesso', recessi.length > 1 ? `Recesso (${recessi.length})` : 'Recesso', v, f, { avviso: esclusa || solo });
    }
    const fprova = una(/periodo di prova/);
    let qprova = null;
    if (fprova) {
      qprova = qta(fprova.l.replace(/^.*?periodo di prova/, ''));
      add(
        'lavoro',
        'prova',
        'Periodo di prova',
        qprova ? durataTesto(qprova) + (/effettiv\w* (?:lavoro|servizio)|lavorativ/.test(fprova.l) ? ' di lavoro effettivo' : '') : corto(fprova.t, 160),
        fprova,
      );
    }
    const fcond = una(
      /condizione sospensiva|condizione risolutiva|subordinat\w* (?:al|alla|all['’])\s+(?:rilascio|ottenimento|concessione|erogazione|approvazione|verificarsi)/,
    );
    if (fcond) add('durata', 'condizione', /risolutiva/.test(fcond.l) ? 'Condizione risolutiva' : 'Condizione sospensiva', corto(fcond.t, 220), fcond);
    const fcons = una(
      /(?:consegn|ultimazion|completament|esecuzione dei lavori|rogito|atto (?:pubblico|notarile|definitivo)|stipula del (?:contratto )?definitivo)\w*[^.]*\bentro\b/,
      { not: /pagament|fattur|recesso|disdett|reclam|contestaz/ },
    );
    if (fcons) {
      const d = date(fcons.t)[0];
      const q = qta(fcons.l.replace(/^.*?\bentro\b/, ''));
      const cosa = /rogito|atto (?:pubblico|notarile|definitivo)|definitivo/.test(fcons.l)
        ? 'Atto definitivo (rogito)'
        : /ultimazion|completament|esecuzione dei lavori/.test(fcons.l)
          ? 'Fine dei lavori'
          : 'Consegna';
      add('durata', 'consegna', cosa, d ? `entro il ${gg(d.t)}` : q ? `entro ${durataTesto(q)}` : corto(fcons.t, 160), fcons, d ? { iso: iso(d.t) } : {});
    }

    /* soldi: tutti gli importi del contratto, ciascuno con il suo nome */
    const NOMI = [
      [/canone/, 'Canone', 'soldi', 'corrispettivo'],
      [/corrispettiv|importo contrattuale|importo complessivo|valore del contratto|importo dell['’]appalto/, 'Corrispettivo', 'soldi', 'corrispettivo'],
      [/prezzo/, 'Prezzo', 'soldi', 'corrispettivo'],
      [/compens|onorari|parcell/, 'Compenso', 'soldi', 'corrispettivo'],
      [/retribuzion|stipendio|\bral\b|paga|lordo annuo|lorda annua|lorda mensile/, 'Retribuzione', 'lavoro', 'corrispettivo'],
      [/tariffa|all['’]ora|orari[ao]|giornat|per ogni ora di intervento/, 'Tariffa', 'soldi', null],
      [/penal/, 'Penale', 'garanzie', 'penale'],
      [/caparra/, 'Caparra', 'soldi', null],
      [/acconto|anticipo\b|in anticipo|anticipazion/, 'Acconto', 'soldi', null],
      [/deposito|cauzion/, 'Deposito cauzionale', 'garanzie', 'deposito'],
      [/fideiussion|garanzia bancaria|garanzia assicurativa|polizza fideiussoria/, 'Fideiussione', 'garanzie', 'fideiussione'],
      [/massimal/, 'Massimale assicurativo', 'garanzie', 'massimale'],
      [/rendita/, null, null, null],
      [/finanziament|mutuo|capitale|prestito|somma mutuata/, 'Importo finanziato', 'soldi', 'corrispettivo'],
      [/rat[ae]\b/, 'Rata', 'soldi', null],
      [/spes|oneri/, 'Spese', 'soldi', null],
      [/imposta|bollo/, 'Imposte', 'formalita', null],
    ];
    const visti = new Set();
    let corrispettivo = null;
    // il nome più vicino in un testo (l'ultimo che compare)
    const nomeIn = t => {
      let best = null,
        bestAt = -1;
      for (const n of NOMI) {
        const re = new RegExp(n[0].source, 'g');
        let m;
        while ((m = re.exec(t))) if (m.index >= bestAt) ((best = n), (bestAt = m.index));
      }
      return best;
    };
    for (const f of F) {
      // una riga di tabella: il nome della colonna viene dalla frase che la introduce («il prezzo … nella tabella
      // seguente»), la voce dalla riga stessa; il totale è il corrispettivo
      if (f.riga) {
        const intro = F.slice(0, f.i)
          .reverse()
          .find(g => g.art === f.art && !g.riga);
        const n = (intro && nomeIn(intro.l)) || NOMI.find(n => n[0].test(A[f.art]?.nome || '')) || [null, 'Importo', 'soldi', null];
        if (!n[1]) continue;
        const x = importi(f.t)[0];
        const tot = /\btotal|complessiv/i.test(f.riga);
        const iva =
          intro && /oltre (?:l['’])?i\.?v\.?a|pi[uù] i\.?v\.?a|i\.?v\.?a esclusa/.test(intro.l)
            ? 'oltre IVA'
            : intro && /i\.?v\.?a (?:inclusa|compresa)|comprendono l['’]i\.?v\.?a/.test(intro.l)
              ? 'IVA inclusa'
              : '';
        const v = x ? [eur(x.v), iva].filter(Boolean).join(' ') : maiuscola(low(RIGA0.exec(f.t)?.[0].slice(f.riga.length).trim() || ''));
        const it = add(n[2], 'importo', `${n[1]} · ${f.riga}`, v, f, x ? { n: x.v, ruolo: tot ? n[3] : null } : {});
        if (tot && n[3] === 'corrispettivo' && it) corrispettivo = it;
        continue;
      }
      for (const x of importi(f.t)) {
        const prima = low(f.t.slice(Math.max(0, x.at - 90), x.at));
        // il nome più vicino prima dell'importo (o, se non c'è, quello della frase)
        let best = null,
          bestAt = -1;
        for (const n of NOMI) {
          const re = new RegExp(n[0].source, 'g');
          let m;
          while ((m = re.exec(prima))) if (m.index >= bestAt) ((best = n), (bestAt = m.index));
        }
        if (!best) best = NOMI.find(n => n[0].test(A[f.art]?.nome || '')) || NOMI.find(n => n[0].test(f.l)) || [null, 'Importo', 'soldi', null];
        if (!best[1]) continue;
        const chiave = best[1] + x.v + f.i;
        if (visti.has(chiave)) continue;
        visti.add(chiave);
        const dopo = low(f.t.slice(x.fine, x.fine + 70));
        const periodo = c =>
          /mensil(?!it)|al mese|per mese|ogni mese/.test(c)
            ? 'al mese'
            : /annu|all['’]anno|per anno|ogni anno/.test(c)
              ? "all'anno"
              : /trimestral/.test(c)
                ? 'a trimestre'
                : /semestral/.test(c)
                  ? 'a semestre'
                  : /all['’]ora|orari[ao]|per ogni ora|per ora\b/.test(c)
                    ? "all'ora"
                    : /giornalier|al giorno|per ogni giorno|per giorno/.test(c)
                      ? 'al giorno'
                      : '';
        const ctx = prima.slice(-50) + ' ' + dopo;
        const per = periodo(prima.slice(-45)) || periodo(dopo.slice(0, 28));
        const iva = /oltre (?:l['’])?i\.?v\.?a|pi[uù] i\.?v\.?a|i\.?v\.?a esclusa|\+\s?i\.?v\.?a|al netto (?:dell['’])?i\.?v\.?a/.test(dopo)
          ? 'oltre IVA'
          : /i\.?v\.?a (?:inclusa|compresa)|comprensiv\w* (?:di|dell['’]) ?i\.?v\.?a|ivato/.test(dopo)
            ? 'IVA inclusa'
            : '';
        const lordo = best[1] === 'Retribuzione' ? (/lord/.test(ctx) ? 'lordi' : /nett/.test(ctx) ? 'netti' : '') : '';
        const v = [eur(x.v), per, lordo, iva].filter(Boolean).join(' ');
        const nome =
          best[1] === 'Caparra' && /confirmatori/.test(ctx)
            ? 'Caparra confirmatoria'
            : best[1] === 'Caparra' && /penitenzial/.test(ctx)
              ? 'Caparra penitenziale'
              : best[1];
        const it = add(best[2], 'importo', nome, v, f, { n: x.v, ruolo: best[3] });
        if (best[3] === 'corrispettivo' && !corrispettivo) corrispettivo = it;
      }
    }
    // agenzia, mediazione: la provvigione in percentuale
    const fprov = !corrispettivo && una(/provvigion/, { not: /non (?:spetta|è dovuta)/ });
    const pprov = fprov && /(\d{1,2}(?:[.,]\d{1,2})?\s*(?:%|per\s?cento))\s*(su[il]?\w*\s[^,.;]{3,70})?/i.exec(fprov.t);
    if (pprov)
      corrispettivo = add(
        'soldi',
        'importo',
        'Provvigione',
        [pprov[1].replace(/\s|per\s?cento/gi, '').replace(/%?$/, '%'), pprov[2] ? coda(pprov[2]) : ''].filter(Boolean).join(' '),
        fprov,
        { ruolo: 'corrispettivo' },
      );
    if (corrispettivo) fatti.add('corrispettivo');
    else {
      const fg = una(/a titolo gratuito|gratuitamente|senza (?:alcun )?corrispettivo|non è dovuto (?:alcun )?corrispettivo|essenzialmente gratuito/);
      // condizioni generali: «i prezzi sono quelli indicati sul sito»
      const fsito =
        !fg && una(/prezz\w*[^.]{0,40}?(?:indicat|pubblicat|riportat)\w* (?:sul sito|nel(?:l['’]|la |lo )?(?:sito|listino|catalogo|ordine|offerta|scheda))/);
      if (fg) add('soldi', 'corrispettivo', 'Corrispettivo', 'Nessuno: a titolo gratuito', fg);
      else if (fsito) {
        const dove = /(sul sito|nel(?:l['’]|la |lo )?(?:sito|listino|catalogo|ordine|offerta|scheda)\w*)/.exec(fsito.l)[1];
        const iva = /comprend\w* (?:l['’])?i\.?v\.?a|i\.?v\.?a (?:inclusa|compresa)/.test(fsito.l)
          ? ', IVA inclusa'
          : /oltre (?:l['’])?i\.?v\.?a|i\.?v\.?a esclusa/.test(fsito.l)
            ? ', oltre IVA'
            : '';
        add('soldi', 'corrispettivo', 'Prezzo', `Quello indicato ${dove}${iva}`, fsito);
      }
    }
    const fmens = una(/\b(\d{2}|tredici|quattordici|dodici)\s+mensilit/, { tit: /retribuz|compens/ });
    if (fmens && T.id === 'lavoro')
      add(
        'lavoro',
        'mensilita',
        'Mensilità',
        /\b(\d{2}|tredici|quattordici|dodici)\s+mensilit/.exec(fmens.l)[1].replace('tredici', '13').replace('quattordici', '14').replace('dodici', '12'),
        fmens,
      );

    // pagamento: come, quando, dove
    const MODI = [
      [/bonifico/, 'bonifico'],
      [/\brid\b|\bsdd\b|addebito (?:diretto|automatico|in conto)|sepa direct debit/, 'addebito diretto (SDD)'],
      [/ri\.?\s?ba\b|ricevuta bancaria/, 'Ri.Ba.'],
      [/assegn[oi] (?:bancari|circolar|non trasferibil)/, 'assegno'],
      [/carta di credito|carta di debito/, 'carta'],
      [/pagopa/, 'pagoPA'],
      [/in contanti|denaro contante|\bcontanti\b/, 'contanti'],
    ];
    const fpag = tutte(/pagament|pagar|pagat|corrispost|versat|versament|bonifico|saldat|saldo\b|fattur|liquidat|rate\b|rata\b/, {
      tit: /pagament|corrispettiv|canone|prezzo|fattur|compens|retribuz|modalit/,
      not: /contestaz|reclam|decadenza|penal|interess/,
    });
    const modi = [...new Set(fpag.flatMap(f => MODI.filter(([re]) => re.test(f.l)).map(([, n]) => n)))];
    const fmodo = fpag.find(f => MODI.some(([re]) => re.test(f.l)));
    if (modi.length) add('soldi', 'pagamento', 'Modalità di pagamento', maiuscola(modi.join(', ')), fmodo);
    const QUANDO = [
      /entro (?:e non oltre )?(?:il giorno )?(?:\d{1,2}|primo|cinque|dieci|quindici)(?: del mese| di ogni mese| di ciascun mese)/,
      /entro (?:e non oltre )?\d{1,3}(?:\s*\(\w+\))?\s+giorni(?: dalla)?(?: data)?(?: (?:di )?(?:ricevimento (?:della )?)?fattura)?(?: fine mese)?(?: (?:presentazione|ricezione|emissione|consegna|richiesta)(?: (?:della|del|dello|di) \w+)?(?: di \w+)?)?/,
      /a \d{1,3} giorni (?:data fattura|d\.?f\.?)(?: fine mese)?/,
      /\b(?:in )?rate (?:mensili|trimestrali|semestrali|annuali|bimestrali)(?: anticipate| posticipate)?/,
      /(?:fatturazione|fatturat\w*|pagamento|pagabil\w*) (?:in via )?(?:mensile|trimestrale|semestrale|annuale|anticipat\w*|posticipat\w*)(?: anticipat\w*| posticipat\w*)?/,
      /alla (?:firma|sottoscrizione|consegna|stipula|fine dei lavori)/,
      /(?:liquidat\w*|pagat\w*|corrispost\w*|fatturat\w*) (?:mensilmente|trimestralmente|semestralmente|annualmente)/,
      /a stato di avanzamento(?: lavori)?|\bsal\b/,
    ];
    const quando = [];
    let fquando = null;
    for (const f of fpag)
      for (const re of QUANDO) {
        const m = re.exec(f.l);
        if (m && !quando.some(q => q.includes(m[0]) || m[0].includes(q))) {
          quando.push(m[0]);
          fquando ||= f;
        }
      }
    if (quando.length) add('soldi', 'scadenze', 'Termini di pagamento', maiuscola(quando.slice(0, 3).join('; ')), fquando);
    for (const f of PiiKit.detect(S.testo).filter(x => x.cat === 'iban')) {
      const v = f.text.replace(/\s/g, '').toUpperCase();
      if (!PiiKit.ibanValid || PiiKit.ibanValid(v)) {
        const fi = F.find(x => x.t.replace(/\s/g, '').toUpperCase().includes(v));
        if (!voci.some(x => x.k === 'iban' && x.v.replace(/\s/g, '') === v)) {
          add('soldi', 'iban', 'IBAN', v.replace(/(.{4})/g, '$1 ').trim(), fi, { ok: true });
          const int = fi && /intestat\w* a\s+(?:(?:il|la)\s+)?([A-ZÀ-Ú][\wÀ-ú'’.&]+(?:\s+[A-ZÀ-Ú][\wÀ-ú'’.&]+){0,4})/.exec(fi.t);
          if (int) add('soldi', 'intestatario', 'Intestatario del conto', pulito(int[1]), fi);
        }
      }
    }
    const fsdi = F.find(f => /codice (?:destinatario|univoco|sdi)\s*:?\s*[A-Z0-9]{6,7}\b/i.test(f.t));
    if (fsdi) add('soldi', 'sdi', 'Codice destinatario (fatture)', /codice (?:destinatario|univoco|sdi)\s*:?\s*([A-Z0-9]{6,7})\b/i.exec(fsdi.t)[1], fsdi);
    const fsplit = una(/split payment|scissione dei pagamenti|reverse charge|inversione contabile/);
    if (fsplit)
      add(
        'soldi',
        'iva',
        'Regime IVA',
        /split|scissione/.test(fsplit.l) ? 'Scissione dei pagamenti (split payment)' : 'Inversione contabile (reverse charge)',
        fsplit,
      );
    const fmora = una(/interess\w* (?:di mora|moratori|legali|convenzional)|231\/2002|n\.\s*231\b/, { not: /deposito|cauzion/ });
    if (fmora) {
      const p = perc(fmora.t);
      add(
        'soldi',
        'mora',
        'Interessi di ritardo',
        p
          ? `${p}${/annu/.test(fmora.l) ? " all'anno" : ''}`
          : /231/.test(fmora.l)
            ? 'Interessi di mora del D.Lgs. 231/2002'
            : /legal/.test(fmora.l)
              ? 'Interessi legali'
              : corto(fmora.t, 160),
        fmora,
      );
    }
    const fistat = una(
      /\bistat\b|indice dei prezzi|revisione (?:dei |del )?prezz|adeguament\w* (?:del |dei )?(?:canone|prezz|corrispettiv)|aggiornament\w* (?:del |dei )?(?:canone|prezz|corrispettiv)/,
      { tit: /aggiornament|revisione|adeguament|prezz|canone/ },
    );
    if (fistat) {
      const p = perc(fistat.t);
      add(
        'soldi',
        'istat',
        'Aggiornamento del prezzo',
        /\bistat\b|indice dei prezzi/.test(fistat.l)
          ? `ISTAT${p ? ' al ' + p : ''}${/\bfoi\b/.test(fistat.l) ? ' (indice FOI)' : /ipca/.test(fistat.l) ? ' (indice IPCA)' : ''}${/annual|ogni anno/.test(fistat.l) ? ', ogni anno' : ''}`
          : corto(fistat.t, 180),
        fistat,
      );
    }

    /* garanzie, penali, responsabilità */
    const fdep = una(/deposito cauzionale|cauzione/);
    if (fdep) {
      const m = new RegExp(`${NUM}${TRA}mensilit`, 'i').exec(fdep.l);
      if (m)
        add(
          'garanzie',
          'deposito',
          'Deposito in mensilità',
          `${numero(m[1])} mensilità${/infruttifer|senza interess/.test(fdep.l) ? ', senza interessi' : /interessi legali/.test(fdep.l) ? ', con interessi legali' : ''}`,
          fdep,
        );
    }
    for (const f of tutte(/\bpenal[ei]\b/, { not: /codice penale|procedura penale|responsabilità penale|penalmente|1341|1342/ }).slice(0, 4)) {
      const cap = /(?:limite|massim\w*|non (?:potrà|può|potranno) (?:superare|eccedere))[^.]{0,40}?(\d{1,3}(?:[.,]\d+)?\s*%)/.exec(f.l);
      const ogni = /per (?:ogni|ciascun\w*) ((?:(?!il |la |l['’]|potr|sar|è |e |rispetto|oltre|nel |fino)[^,.;\s]+\s*){1,5})/.exec(f.l);
      const imp = importi(f.t)[0];
      const p = !imp && perc(f.t);
      if (!imp && !p && !cap) {
        add('garanzie', 'penale', 'Penale', corto(f.t, 200), f);
        continue;
      }
      const v = [imp ? eur(imp.v) : p ? p : '', ogni ? `per ogni ${coda(ogni[1])}` : '', cap ? `(massimo ${cap[1].replace(/\s/g, '')})` : '']
        .filter(Boolean)
        .join(' ');
      if (!voci.some(x => x.k === 'importo' && x.l === 'Penale' && x.f?.i === f.i)) add('garanzie', 'penale', 'Penale', v, f);
      else {
        const x = voci.find(x => x.k === 'importo' && x.l === 'Penale' && x.f?.i === f.i);
        x.v = v;
      }
      fatti.add('penale');
    }
    const fgar = una(/garantisc\w*|garanzia (?:per|di|della durata|legale|convenzional)|in garanzia/, {
      tit: /garanzi/,
      not: /a garanzia (?:delle|degli|dell['’]|del)|deposito|cauzion|fideiuss|garanzie? (?:bancari|assicurativ)/,
    });
    if (fgar) {
      const q = qta(fgar.l);
      add(
        'garanzie',
        'garanzia',
        'Garanzia',
        q && q.u !== 'ore'
          ? `${durataTesto(q)}${/dalla (?:data di )?(?:consegna|collaudo|ciascun|installazione|ultimazione)/.test(fgar.l) ? ' ' + /dalla (?:data di )?(?:consegna|collaudo|ciascun\w* \w+|installazione|ultimazione)/.exec(fgar.l)[0] : ''}`
          : corto(fgar.t, 180),
        fgar,
      );
    }
    const flim = una(/responsabilit/, {
      tit: /responsabilit|garanzi|limitazion/,
      not: /responsabile del trattamento|responsabilità civile verso terzi|polizza/,
    });
    if (
      flim &&
      /limit|non (?:potrà|può|potranno) (?:in nessun caso )?(?:superare|eccedere)|massim|in nessun caso|esclus|non risponde|non sarà responsabil/.test(flim.l)
    ) {
      const imp = importi(flim.t)[0];
      add(
        'garanzie',
        'responsabilita',
        'Limite di responsabilità',
        imp
          ? `fino a ${eur(imp.v)}`
          : /importo del canone annuo|corrispettivo annuo|canone annuo/.test(flim.l)
            ? "fino all'importo del corrispettivo annuo"
            : /in nessun caso|non risponde|non sarà responsabil|esclus/.test(flim.l)
              ? 'responsabilità esclusa o limitata (leggi la frase)'
              : corto(flim.t, 180),
        flim,
        { avviso: true },
      );
    }
    const fpol = una(/polizza|assicurazion\w*|assicurat\w*/, { not: /fideiussori|previdenz|infortuni sul lavoro inail|contributi/ });
    if (fpol && /responsabilità civile|\brc\b|rct|rco|all risks|incendio|polizza/.test(fpol.l)) {
      const m = importi(fpol.t)[0];
      if (m) voci.splice(0, voci.length, ...voci.filter(v => !(v.k === 'importo' && v.l === 'Massimale assicurativo' && v.f?.i === fpol.i)));
      add(
        'garanzie',
        'polizza',
        'Assicurazione',
        `${/responsabilità civile|\brc/.test(fpol.l) ? 'Responsabilità civile' : 'Polizza'}${m ? `, massimale ${eur(m.v)}` : ''}`,
        fpol,
      );
    }
    const frit = una(/ritenuta (?:di|a) garanzia/);
    if (frit) add('garanzie', 'ritenuta', 'Ritenuta di garanzia', perc(frit.t) || corto(frit.t, 140), frit);

    /* lavoro */
    if (T.id === 'lavoro' || /\bccnl\b|contratto collettivo/.test(L)) {
      const fccnl = una(/\bccnl\b|contratto collettivo/);
      if (fccnl) {
        const m =
          /(?:ccnl|contratto collettivo nazionale(?: di lavoro)?)\s+(?:per (?:i dipendenti (?:del|dei|delle) )?|del |dei |delle )?(.+?)(?=[,.;]|\s+(?:con|nella|al|alla|vigente|applicat|per (?:i|il|la) )\b|$)/i.exec(
            fccnl.t,
          );
        add('lavoro', 'ccnl', 'Contratto collettivo (CCNL)', m ? pulito(m[1]) : corto(fccnl.t, 140), fccnl);
      }
      const fliv = una(/\b(?:livello|categoria|qualifica|mansion|inquadrat)\w*/, { tit: /mansion|inquadrament|assunzione|qualifica/ });
      if (fliv) {
        const liv = /(\d{1,2}|[ivx]{1,4}|primo|secondo|terzo|quarto|quinto|sesto|settimo|quadro)\s*[°º]?\s*livello|livello\s+(\w+)/i.exec(fliv.t);
        const qual = /qualifica di\s+([^,.;]+?)(?=\s+e\s+(?:la|il|l['’])\s|[,.;]|$)/i.exec(fliv.t);
        const mans = /mansion\w* di\s+([^,.;]+)/i.exec(fliv.t);
        if (liv) add('lavoro', 'livello', 'Livello', (liv[1] || liv[2]).replace(/^(\d+)$/, '$1°'), fliv);
        if (qual) add('lavoro', 'qualifica', 'Qualifica', pulito(qual[1]), fliv);
        if (mans) add('lavoro', 'mansione', 'Mansione', pulito(mans[1]), fliv);
      }
      const forario = una(/orario di lavoro|ore settimanali|tempo pieno|part[\s-]?time|tempo parziale/);
      if (forario) {
        const ore = /(\d{1,2}(?:[.,]\d)?)\s*ore (?:settimanali|a settimana|alla settimana|per settimana)/.exec(forario.l);
        add(
          'lavoro',
          'orario',
          'Orario',
          `${/part[\s-]?time|tempo parziale/.test(forario.l) ? 'Tempo parziale' : /tempo pieno|full[\s-]?time/.test(forario.l) ? 'Tempo pieno' : 'Orario'}${ore ? `, ${ore[1]} ore a settimana` : ''}`,
          forario,
        );
      }
      const fsede = una(/sede di lavoro|presso la sede|luogo di lavoro|prestazione sarà svolta/, { tit: /sede|luogo/ });
      if (fsede && !voci.some(v => v.k === 'luogo')) {
        const m = /(?:presso la sede di|sede di lavoro\s*(?:è|:)?|luogo di lavoro\s*(?:è|:)?|svolta (?:presso|a|in))\s*(.+?)(?=\.\s+[A-ZÀ-Ú]|\.$|;|$)/i.exec(
          fsede.t,
        );
        add('lavoro', 'sede', 'Sede di lavoro', m ? pulito(m[1]).replace(/\.$/, '') : corto(fsede.t, 140), fsede);
      }
      const fassunto = una(/assunt[oa] (?:a tempo|con contratto)|tempo (?:in)?determinato/);
      if (fassunto)
        add(
          'lavoro',
          'tipologia',
          'Tipo di rapporto',
          /tempo indeterminato/.test(fassunto.l) ? 'Tempo indeterminato' : /tempo determinato/.test(fassunto.l) ? 'Tempo determinato' : corto(fassunto.t, 120),
          fassunto,
        );
    }

    /* obblighi e vincoli */
    const RIS = [
      /riservat|confidenzial|segreto|non divulg/,
      { tit: /riservatezz|confidenzial|segreto/, not: /riservato il diritto|si riserva|riservata la facoltà/ },
    ];
    const fris = tutte(...RIS).find(f => /durata|per (?:un periodo di )?\d|anni|mesi/.test(f.l) && qta(f.l)) || una(...RIS);
    if (fris) {
      const q = qta(fris.l.replace(/^.*?(?:per|durante)/, ''));
      add(
        'obblighi',
        'riservatezza',
        'Riservatezza',
        `Sì${q && q.u !== 'ore' && q.u !== 'giorni' ? `, per ${durataTesto(q)}${/cessazione|scadenza|termine del|risoluzione/.test(fris.l) ? ' dopo la fine del contratto' : ''}` : ''}`,
        fris,
      );
    }
    const fnc = una(/non concorrenza|attività (?:in )?concorrent|in concorrenza con|concorrenza sleale|astenersi dal(?:lo)? svolgere|patto di non/);
    if (fnc) {
      const q = qta(fnc.l);
      add(
        'obblighi',
        'concorrenza',
        'Non concorrenza',
        `Sì${q && q.u !== 'ore' ? `, per ${durataTesto(q)}` : ''}${/territorio|provinc|regione|italia|comune|zona/.test(fnc.l) ? ' (con limiti di territorio)' : ''}`,
        fnc,
        { avviso: true },
      );
    }
    const fsto = una(/storno|non (?:assumere|sollecitare|stornare)[^.]*(?:dipendent|collaborator|personale)|assumere[^.]*dipendenti dell['’]altra/);
    if (fsto) {
      const q = qta(fsto.l);
      add('obblighi', 'storno', 'Divieto di assumere il personale', `Sì${q && q.u !== 'ore' ? `, ${durataTesto(q)} dopo la fine` : ''}`, fsto);
    }
    const fesc = una(/in esclusiva|diritto di esclusiva|patto di esclusiva|esclusiva (?:di|per|territoriale|di zona)|in via esclusiva (?:per|nel|nella|la)/, {
      not: /foro|competente|tribunale|giurisdizion/,
    });
    if (fesc) {
      const zona = /nella zona (?:delle |della |del |dei |di )?([^,.;]+)/.exec(fesc.t);
      add('obblighi', 'esclusiva', 'Esclusiva', zona ? `Sì, zona: ${coda(zona[1])}` : corto(fesc.t, 200), fesc);
    }
    const vieta = (re, k, l) => {
      const f = una(re);
      if (!f) return;
      const no =
        /vietat|divieto|non (?:può|potrà|possono|potranno|è consentit|è ammess)|esclus|senza (?:il )?(?:previo )?(?:consenso|autorizzazione|accordo)/.test(f.l);
      const cons = /senza (?:il )?(?:previo )?(?:consenso|autorizzazione|assenso|accordo)/.test(f.l);
      add('obblighi', k, l, no ? (cons ? 'Solo con il consenso scritto dell’altra parte' : 'Vietata') : corto(f.t, 160), f);
    };
    vieta(
      /cession\w* (?:del|il) (?:presente )?contratto|cedere (?:a terzi )?(?:in tutto o in parte )?(?:il )?(?:presente )?contratto|cessione a terzi del contratto|cessione del contratto/,
      'cessione',
      'Cessione del contratto',
    );
    vieta(/subappalt/, 'subappalto', 'Subappalto');
    vieta(/sublocazion|sublocare|sublocat|subaffitt/, 'sublocazione', 'Sublocazione');
    const fip = una(/propriet[àa] intellettual|diritti d['’]autore|diritti di utilizzazione|brevett|know[\s-]how|propriet[àa] industrial/);
    if (fip) add('obblighi', 'proprieta', 'Proprietà intellettuale', corto(fip.t, 200), fip);
    const fgdpr = una(/2016\/679|\bgdpr\b|dati personali|196\/2003/);
    if (fgdpr)
      add(
        'obblighi',
        'privacy',
        'Dati personali',
        /responsabile del trattamento|art\.?\s*28/.test(fgdpr.l)
          ? `Nomina a responsabile del trattamento${(() => {
              const r = ruoli.find(r => r && new RegExp(`nomina (?:il |la )?${r}`).test(fgdpr.l));
              return r ? ` (il ${maiuscola(r)})` : '';
            })()} (art. 28 GDPR)`
          : 'Trattamento secondo il Regolamento (UE) 2016/679',
        fgdpr,
      );
    const fsic = una(/81\/2008|duvri|sicurezza (?:sui luoghi|sul lavoro)/);
    if (fsic) add('obblighi', 'sicurezza', 'Sicurezza sul lavoro', /duvri/.test(fsic.l) ? 'DUVRI (D.Lgs. 81/2008)' : 'Obblighi del D.Lgs. 81/2008', fsic);
    const fmod = una(/modific\w*[^.]*(?:per iscritto|forma scritta|scritt\w* (?:di|da) entrambe|a pena di nullità)/);
    if (fmod) add('obblighi', 'modifiche', 'Modifiche al contratto', 'Solo per iscritto', fmod);
    const fmodu = una(/modificare unilateralmente|modifiche unilaterali|si riserva (?:il diritto|la facoltà) di modificare/);
    if (fmodu) add('obblighi', 'modificheUnilaterali', 'Modifiche unilaterali', corto(fmodu.t, 200), fmodu, { avviso: true });
    const fcom = una(
      /comunicazion\w*[^.]*(?:per iscritto|raccomandata|\bpec\b|posta elettronica)|domicili\w* (?:eletto|per le comunicazioni)|elegg\w* domicilio/,
      { tit: /comunicazion|domicili|notific/ },
    );
    if (fcom)
      add(
        'obblighi',
        'comunicazioni',
        'Comunicazioni',
        `${maiuscola(forma(fcom.l) || 'per iscritto')}${/indirizzi?\b[^.]*(?:indicat|in epigrafe|in premessa)/.test(fcom.l) ? ', agli indirizzi indicati nel contratto' : ''}`,
        fcom,
      );

    /* risoluzione e controversie */
    const fcre = una(/1456|risolutiva espressa|si risolver\w* di diritto|risolto di diritto|risoluzione di diritto|si intender\w* risolt/);
    if (fcre) {
      const arts = /artt?\.\s*((?:\d+(?:\s*(?:,|e)\s*)?)+)/i.exec(fcre.t.replace(/art\.?\s*1456\s*c\.\s?c\.?/i, ''));
      add(
        'fine',
        'risolutiva',
        'Clausola risolutiva espressa',
        arts ? `Sì, per gli obblighi degli artt. ${pulito(arts[1]).replace(/[,\s]+$/, '')}` : corto(fcre.t, 200),
        fcre,
        { avviso: true },
      );
    }
    const ffm = una(/forza maggiore|caso fortuito/);
    if (ffm) add('fine', 'forzamaggiore', 'Forza maggiore', 'Prevista', ffm);
    const ffor = una(/\bforo\b|tribunale (?:di|competente)|competen\w* territorial|competente (?:è )?il giudice/, {
      tit: /foro|controversi|competenz|giurisdizion|legge/,
    });
    if (ffor) {
      let m =
        /(?:foro|tribunale)\s+(?:(?:competente|esclusivo|esclusivamente competente)\s+)?(?:è\s+|sarà\s+)?(?:quello\s+)?(?:di|del)\s+([A-ZÀ-Ú][a-zà-ù'’]+(?:\s+(?:di|del|sul|in|nell['’]|d['’])?\s*[A-ZÀ-Ú][a-zà-ù'’]+)?)/.exec(
          ffor.t,
        ) || /\b(?:di|del)\s+([A-ZÀ-Ú][a-zà-ù'’]+)\b/.exec(ffor.t.slice(ffor.l.indexOf('foro')));
      const res = /(?:foro|giudice)[^.]{0,30}?(?:residenza|domicilio)[^.]{0,25}?(?:del|dell['’])\s*(consumatore|cliente|utente|acquirente|committente)/.exec(
        ffor.l,
      );
      if (res) m = null;
      const consumatore = res || /(?:foro|residenza|domicilio) del consumatore/.test(ffor.l);
      const giudice = !m && /giudice (del luogo[^,.(]*)/.exec(ffor.l);
      add(
        'fine',
        'foro',
        'Foro competente',
        m
          ? `${m[1]}${/esclusiv/.test(ffor.l) ? ' (esclusivo)' : ''}`
          : consumatore
            ? res
              ? `Quello della residenza del ${maiuscola(res[1])}`
              : 'Quello del consumatore'
            : giudice
              ? maiuscola('giudice ' + giudice[1].trim())
              : corto(ffor.t, 160),
        ffor,
      );
    }
    const flegge = una(/(?:regolat|disciplinat|soggett|retto|rett)\w* dalla legge|legge applicabile|legge regolatrice|diritto (?:italiano|applicabile)/);
    if (flegge) {
      const m =
        /(?:dalla|la) legge\s+(italiana|francese|tedesca|svizzera|inglese|spagnola|[a-z]+(?:ese|ana|ica))/.exec(flegge.l) ||
        /diritto\s+(italiano|\w+ese)/.exec(flegge.l);
      add('fine', 'legge', 'Legge applicabile', m ? maiuscola(/diritto/.test(m[0]) ? 'diritto ' + m[1] : 'legge ' + m[1]) : corto(flegge.t, 140), flegge);
    }
    const farb = una(/arbitr|mediazion|conciliazion|negoziazione assistita|camera arbitrale/, { not: /^(?:art)/ });
    if (farb) {
      const v =
        /arbitr|collegio arbitrale/.test(farb.l) && !/esclus\w* (?:il ricorso all['’])?arbitr/.test(farb.l)
          ? `Arbitrato${/collegio/.test(farb.l) ? ' (collegio arbitrale)' : /arbitro unico/.test(farb.l) ? ' (arbitro unico)' : ''}`
          : /mediazion/.test(farb.l)
            ? 'Tentativo di mediazione prima della causa'
            : /negoziazione assistita/.test(farb.l)
              ? 'Negoziazione assistita'
              : 'Tentativo di conciliazione';
      add('fine', 'adr', 'Prima del giudice', v, farb, { avviso: /arbitr/.test(farb.l) });
    }

    /* firma, registrazione, allegati */
    // luogo e data: «Torino, 15 dicembre 2026», «Milano, lì 03/03/2026», «Letto, confermato e sottoscritto. Bologna, 15/04/2025»
    const LUOGODATA = new RegExp(
      `(?:^|[.;:]\\s+|\\n|sottoscritto\\.?\\s*)([A-ZÀ-Ú][a-zà-ù'’]+(?:\\s+[A-ZÀ-Ú]?[a-zà-ù'’]+){0,3})\\s*(?:\\(\\w{2}\\))?\\s*,?\\s*(?:lì|li|addì|il|in data)?\\s*,?\\s*(${DATA.source})`,
      'i',
    );
    let firma = null;
    for (let i = F.length - 1; i >= Math.max(0, F.length - 25) && !firma; i--) {
      const m = LUOGODATA.exec(F[i].t);
      if (m && !/^(?:dal|al|il|entro|data|fino|prima|dopo|decorrere)$/i.test(m[1].split(' ')[0])) firma = { f: F[i], luogo: pulito(m[1]), d: date(m[2])[0] };
    }
    if (!firma) {
      const f = F.find(f => /stipulat\w* (?:in|a) [A-ZÀ-Ú]|redatt\w* (?:in|a) [A-ZÀ-Ú]|l['’]anno \w+.*il giorno/.test(f.t) && date(f.t).length);
      if (f) firma = { f, luogo: (/(?:in|a)\s+([A-ZÀ-Ú][a-zà-ù'’]+)/.exec(f.t) || [])[1] || '', d: date(f.t)[0] };
    }
    if (firma?.d) {
      add('formalita', 'firma', 'Data e luogo di firma', `${firma.luogo ? firma.luogo + ', ' : ''}${gg(firma.d.t)}`, firma.f, { iso: iso(firma.d.t) });
    }
    const ffirme = firma
      ? F.slice(firma.f.i, firma.f.i + 8).filter(f => /\b(?:per\s+)?(?:il|la|l['’])\s*[A-ZÀ-Ú]?\w+/i.test(f.t) && RUOLI_NOTI.test(f.l) && f.t.length < 160)
      : [];
    if (ffirme.length)
      add(
        'formalita',
        'firmatari',
        'Spazi per la firma',
        [...new Set(ffirme.flatMap(f => [...f.t.matchAll(new RegExp(RUOLI_NOTI.source, 'gi'))].map(m => maiuscola(m[1].toLowerCase()))))].join(', '),
        ffirme[0],
      );
    const fdig = una(/firmat\w* digitalmente|firma digitale|firma elettronica (?:avanzata|qualificata)/);
    if (fdig) add('formalita', 'firmaDigitale', 'Firma digitale', 'Sì', fdig);
    const f1341 = una(/1341|1342/);
    if (f1341) {
      const arts = /(?:artt?\.|articoli|clausole (?:di cui agli )?(?:artt?\.)?)\s*(.+?)$/.exec(
        f1341.t.replace(/^.*?(?:approv\w*|accett\w*) (?:specificamente|espressamente)/i, ''),
      );
      add(
        'formalita',
        'clausole1341',
        'Clausole approvate con doppia firma',
        arts ? corto(arts[1].replace(/\.$/, ''), 220) : 'Presente (artt. 1341 e 1342 c.c.)',
        f1341,
      );
    }
    const freg = una(/registrazion|registrat\w* (?:presso|all['’]agenzia|a cura)|imposta di registro/);
    if (freg) {
      const v = /in caso d['’]uso/.test(freg.l)
        ? 'Solo in caso d’uso'
        : (() => {
            const q = qta(freg.l);
            return q ? `Entro ${durataTesto(q)}` : /registrazion/.test(freg.l) ? 'Prevista' : 'Imposta di registro';
          })();
      const chi = /in parti uguali|metà|50%|per met[àa]/.test(freg.l)
        ? 'spese divise a metà'
        : /parte che (?:vi )?(?:avrà|abbia) interesse|parte richiedente|chi (?:la )?richiede/.test(freg.l)
          ? 'spese di chi la chiede'
          : (() => {
              const r = ruoli.find(r => r && new RegExp(`(?:carico|cura) (?:del|della|dell['’])\\s*${r}`).test(freg.l));
              return r ? `a carico del ${r}` : '';
            })();
      add('formalita', 'registrazione', 'Registrazione', [v, chi].filter(Boolean).join(', '), freg);
    }
    const fbollo = una(/imposta di bollo|marca da bollo|\bbollo\b/);
    if (fbollo) {
      const r = ruoli.find(r => r && new RegExp(`carico (?:del|della|dell['’])\\s*${r}`).test(fbollo.l));
      add(
        'formalita',
        'bollo',
        'Imposta di bollo',
        r ? `A carico del ${maiuscola(r)}` : /in parti uguali|metà/.test(fbollo.l) ? 'Divisa a metà' : corto(fbollo.t, 140),
        fbollo,
      );
    }
    const fcop = una(/\b(?:duplice|triplice|due|tre|quattro)\s+(?:copie|originali|esemplari)|in (?:doppio|triplice) originale/);
    if (fcop)
      add(
        'formalita',
        'copie',
        'Copie firmate',
        /(duplice|triplice|due|tre|quattro|doppio)/.exec(fcop.l)[1].replace('duplice', 'due').replace('doppio', 'due').replace('triplice', 'tre'),
        fcop,
      );
    const alleg = new Map();
    for (const f of F) {
      const re =
        /\b[Aa]llegat[oi]\s+(?:n\.?\s*|sub\s+)?[«"“]?([A-Z]|\d{1,2})[»"”]?(?![\w'’])(?:\s*(?:[-–:]|\()\s*((?:(?!\s+(?:e|ed)\s+l['’]?\s*[Aa]llegat)[^;.\n()]){2,80}))?/g;
      let m;
      while ((m = re.exec(f.t))) {
        const k = m[1];
        if (alleg.has(k) && alleg.get(k).nome) continue;
        const nome = (m[2] || '')
          .replace(/\s+(?:e|ed)\s+l['’]?\s*allegat.*$/i, '')
          .replace(/^(?:e|ed|al|del)\s+/i, '')
          .trim();
        alleg.set(k, { nome: /^[a-zà-ù]/.test(nome) && nome.split(' ').length < 2 ? '' : nome, f });
      }
    }
    for (const [k, { nome, f }] of [...alleg].slice(0, 12)) add('formalita', 'allegato', `Allegato ${k}`, nome ? maiuscola(nome) : 'citato nel testo', f);
    // norme richiamate (una volta ciascuna)
    const norme = new Map();
    const NORMA =
      /\b(?:art(?:icolo|t)?\.?\s*\d+[\w-]*(?:\s*(?:e|,)\s*\d+[\w-]*)*(?:,?\s*(?:comma|co\.)\s*\d+)?\s*,?\s*(?:del(?:la|l['’])?\s+)?(?:c\.\s?c\.|codice civile|c\.\s?p\.\s?c\.)|(?:D\.?\s?Lgs\.?|D\.?\s?L\.|D\.?\s?P\.?\s?R\.?|D\.?\s?M\.|L\.|[Ll]egge|Reg(?:olamento)?\.?\s*\(?(?:UE|CE)\)?)\s*(?:\d{1,2}\s+\w+\s+\d{4},?\s*)?(?:n\.?\s*)?\d+\s*\/\s*\d{2,4}|(?:D\.?\s?Lgs\.?|L\.|[Ll]egge)\s+\d{1,2}\s+\w+\s+\d{4},?\s*n\.?\s*\d+)/g;
    for (const f of F) {
      let m;
      NORMA.lastIndex = 0;
      while ((m = NORMA.exec(f.t))) {
        const v = pulito(m[0]);
        const k = v.toLowerCase().replace(/[\s.]/g, '');
        if (!norme.has(k)) norme.set(k, { v, f });
      }
    }
    if (norme.size)
      add(
        'formalita',
        'norme',
        'Norme richiamate',
        [...norme.values()]
          .slice(0, 14)
          .map(x => x.v)
          .join('; '),
        [...norme.values()][0].f,
        { n: norme.size },
      );

    /* le date da segnare */
    const scad = [];
    if (inizio != null) scad.push({ t: inizio, cosa: 'Inizio del contratto' });
    if (fine != null) {
      scad.push({ t: fine, cosa: 'Scadenza del contratto' });
      if (qdis) scad.push({ t: meno(fine, qdis), cosa: `Ultimo giorno per la disdetta (${durataTesto(qdis)} prima della scadenza)`, avviso: true });
      else if (rinnovoTacito) scad.push({ t: piuMesi(fine, -3), cosa: 'Rinnovo tacito: decidi se disdire (3 mesi prima della scadenza)', avviso: true });
    }
    if (qprova && inizio != null)
      scad.push({
        t: piu(inizio, qprova) - 864e5,
        cosa: `Fine del periodo di prova (${durataTesto(qprova)}${/effettiv/.test(fprova.l) ? ' di lavoro effettivo: la data esatta dipende dalle presenze' : ''})`,
      });
    const fc = voci.find(v => v.k === 'consegna' && v.iso);
    if (fc) scad.push({ t: Date.parse(fc.iso), cosa: fc.l });
    if (/locazion|comodat|affitto/.test(T.label.toLowerCase()) && (firma?.d || inizio != null)) {
      const base = Math.min(firma?.d?.t ?? Infinity, inizio ?? Infinity);
      scad.push({
        t: base + (/comodat/.test(T.id) ? 20 : 30) * 864e5,
        cosa: `Termine per la registrazione (${/comodat/.test(T.id) ? 20 : 30} giorni dalla firma o dalla decorrenza, se anteriore)`,
      });
    }
    // gli altri termini con una data («entro il 30 giugno 2027»)
    for (const f of F) {
      if (scad.length > 14) break;
      for (const d of date(f.t)) {
        const prima = low(f.t.slice(Math.max(0, d.at - 40), d.at));
        if (!/(?:entro(?: e non oltre)?|non oltre|scad\w*|termine)\s*(?:il|al|del)?\s*$/.test(prima)) continue;
        if (scad.some(s => s.t === d.t)) continue;
        scad.push({ t: d.t, cosa: corto(f.t, 90), f });
      }
    }
    scad.sort((a, b) => a.t - b.t);

    const mancano = (ESSENZIALI[T.id] || ESSENZIALI.tutti)
      .filter(([k]) => !fatti.has(k) && !(k === 'durata' && (fatti.has('inizio') || fatti.has('scadenza'))))
      .map(([, l]) => l);
    const segni = [
      /\b(?:tra|fra)\b/,
      /si conviene|si stipula|convengono|premesso/,
      /\bobblig|si impegna/,
      /\bdurata\b|\bscadenza\b|decorr/,
      /corrispettiv|canone|prezzo|compens|retribuz/,
      /sottoscritt|firma|letto,? confermato/,
      /\bart(?:icolo)?\.?\s*\d/,
      /\bforo\b|controversi/,
      /recesso|risoluzione|inadempiment/,
      /c\.\s?c\.|codice civile/,
    ];
    const nSegni = segni.filter(re => re.test(L)).length;
    return {
      tipo: T,
      parti: P,
      voci,
      date: scad,
      mancano,
      articoli: A,
      frasi: F,
      pagine: new Set(pagine.map(p => p.p)).size || 1,
      parole: S.testo.split(/\s+/).filter(Boolean).length,
      contratto: T.titolo || nSegni >= 5,
    };
  }

  /* ---------- uscite ---------- */
  const fonte = (R, v) =>
    v.f ? [R.articoli[v.f.art]?.num ? `art. ${R.articoli[v.f.art].num}` : '', R.pagine > 1 && v.f.p ? `pag. ${v.f.p}` : ''].filter(Boolean).join(', ') : '';
  // il testo da incollare in un'email o in una pratica
  function testo(R, nome = '') {
    const righe = [`Dati del contratto${nome ? ': ' + nome : ''}`, ''];
    for (const [g, l] of GRUPPI) {
      const vv = R.voci.filter(v => v.g === g);
      if (!vv.length) continue;
      righe.push(l.toUpperCase());
      for (const v of vv) righe.push(`- ${v.l}: ${v.v}${fonte(R, v) ? ` (${fonte(R, v)})` : ''}`);
      righe.push('');
    }
    if (R.date.length) {
      righe.push('DATE DA SEGNARE');
      for (const d of R.date) righe.push(`- ${gg(d.t)}: ${d.cosa}`);
      righe.push('');
    }
    if (R.mancano.length) righe.push(`Non indicati nel contratto: ${R.mancano.join(', ')}.`);
    return righe.join('\n').trim();
  }
  function ics(R, nome) {
    const z = t => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
    const esc = s => String(s).replace(/[\\,;]/g, m => '\\' + m);
    const ev = R.date.flatMap((d, i) => [
      'BEGIN:VEVENT',
      `UID:${z(d.t)}-${i}-dati@file360`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;VALUE=DATE:${z(d.t)}`,
      `SUMMARY:${esc(`${d.cosa} – ${nome}`)}`,
      ...(d.avviso ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(d.cosa)}`, 'TRIGGER:-P30D', 'END:VALARM'] : []),
      'END:VEVENT',
    ]);
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//file360//dati del contratto//IT', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
  }
  return { estrai, testo, ics, fonte, segmenta, tipo, parti, GRUPPI, ESSENZIALI, eur, gg, date, importi };
})();
