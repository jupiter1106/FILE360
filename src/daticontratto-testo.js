/* =====================================================================
   Dati del contratto, la lettura del testo: numeri, durate, importi e date scritti in italiano («60 (sessanta) giorni»,
   «euro 1.950,00», «1° gennaio 2027»), le righe di una tabella, e il testo diviso in articoli e frasi con la pagina da cui
   viene ciascuna. Lo usa daticontratto-kit.js, che ne ricava i dati.
   ===================================================================== */
export const TestoContratto = (() => {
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
        // il testo che comincia sulla riga del titolo è testo: «Articolo 2. Per la prestazione è riconosciuto…», «Art. 2 - Prezzo. Il prezzo è…»
        const m =
          /^(art(?:icolo)?\.?\s*\d+[a-z°]*\s*[-–—:.)]*\s*[A-ZÀ-Ú][^.:;]{2,60}[.:])\s+((?:[A-ZÀ-Ú]|l['’])\S*(?:\s+\S+){4,})$/i.exec(x) ||
          /^(art(?:icolo)?\.?\s*\d+[a-z°]*)\s*[-–—:.)]*\s+([A-ZÀ-Ú](?=.*[a-zà-ù])\S*(?:\s+\S+){8,})$/i.exec(x);
        cur = { titolo: (m ? m[1] : x).replace(/\s+/g, ' ').slice(0, 90), righe: m ? [{ t: m[2], p: r.p }] : [], p: r.p };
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
  return {
    PAROLE,
    NUM,
    TRA,
    numero,
    UNITA,
    QTA,
    unita,
    qta,
    SING,
    durataTesto,
    durataMesi,
    IMP,
    importi,
    RIGA,
    RIGA0,
    eur,
    perc,
    MESI,
    DATA,
    utc,
    date,
    gg,
    iso,
    piuMesi,
    piu,
    meno,
    low,
    pulito,
    corto,
    coda,
    maiuscola,
    TESTA,
    segmenta,
  };
})();
