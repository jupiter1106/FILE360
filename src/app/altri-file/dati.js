import { carica } from '../avvio.js';
import { pdfDocument } from '../librerie.js';
/* Stessi passaggi su altri file › che cosa c'è scritto nel documento: di che tipo è, chi l'ha emesso, a chi è diretto, numero, data e
   importo. Servono ai nomi dei PDF («{cliente} fattura {numero}») e alla cartella che sceglie la ricetta. Si legge tutto nel browser:
   il testo del PDF, o con l'OCR se è una scansione. Un dato di cui non si è certi non si inventa: sta in dubbi. */
// si legge l'inizio e l'ultima pagina (i totali); con l'OCR bastano due pagine
const PAGINE = 12,
  CON_OCR = 2;
const lette = new WeakMap(); // bytes → promessa dei dati
export const leggiDati = (bytes, motori) => {
  if (!lette.has(bytes)) {
    const l = leggi(bytes, motori);
    lette.set(bytes, l);
    l.catch(() => lette.delete(bytes));
  }
  return lette.get(bytes);
};

async function pagineDi(bytes, motori) {
  const { DocFields } = await carica('DocFields'),
    d = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise,
    pagine = [];
  try {
    const n = d.numPages,
      quali = n <= PAGINE ? Array.from({ length: n }, (_, i) => i + 1) : [...Array.from({ length: PAGINE - 1 }, (_, i) => i + 1), n];
    let ocr = 0;
    for (const p of quali) {
      const pg = await d.getPage(p),
        tc = await pg.getTextContent();
      let items = DocFields.itemsFromPdf(tc, pg.getViewport({ scale: 1 })),
        testo = tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('');
      if (testo.replace(/\s/g, '').length < 20 && motori && ocr < CON_OCR) {
        ocr++;
        const { ocrRecognizePage } = await carica('ocrRecognizePage'),
          r = await ocrRecognizePage(motori.di(['ita'], 300)(0), d, p, { dpi: 300, auto: true, fix: true, langs: new Set(['ita']) });
        testo = r.data.text || '';
        items = (r.data.lines || []).flatMap(l =>
          (l.words || [])
            .filter(w => w.text?.trim() && w.bbox && (w.confidence ?? 100) >= 30)
            .map(w => ({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1 })),
        );
        r.r.canvas.width = 0;
        r.prep.release?.();
      }
      // nelle scansioni i bordi delle tabelle si leggono come «|»: da soli, o attaccati alla prima parola
      const senzaBordi = t => t.replace(/(^|\s)[|¦]+\s?/gm, '$1');
      items = items.map(x => ('str' in x ? { ...x, str: senzaBordi(x.str) } : { ...x, text: senzaBordi(x.text) })).filter(x => (x.str ?? x.text).trim());
      pagine.push({ p, items, testo: senzaBordi(testo) });
    }
    return { pagine, ocr };
  } finally {
    d.destroy();
  }
}

/* ---------- i dati ---------- */
// nei contratti le parti hanno un ruolo: chi compra, prende in affitto o affida il lavoro è il cliente
const CLIENTE =
    /client|committent|acquirent|compratr|compratore|conduttor|conduttric|comodatari|mandant|preponent|utilizzator|licenziatari|affiliato|mutuatari|appaltant|assicurat[oa]|sponsor$|noleggiator|\bente\b|istituto|amministrazione|\bcomune\b|datore|fondazione|^centro|^scuola/i,
  FORNITORE =
    /fornitor|fornitric|venditor|venditric|locator|locatric|appaltator|prestator|prestatric|consulent|professionist|agent|comodant|mandatari|licenziant|affiliant|mutuant|finanziator|concedent|lavorator|lavoratric|dipendent|collaborator|collaboratric|assicurator|sponsee|noleggiante|incaricat|affidatari|aggiudicatari|operatore|docent|^espert|relator|^tutor|vettore|artista|^contraente|\bo\.?e\.?$/i;
async function daContratto(pagine) {
  const { DatiContratto } = await carica('DatiContratto'),
    { voci } = DatiContratto.estrai(pagine.map(x => ({ p: x.p, testo: x.testo }))),
    una = k => voci.find(v => v.k === k),
    parti = voci.filter(v => v.k === 'parte'),
    di = re => parti.filter(v => re.test(v.l)),
    // in una mediazione il cliente dell'agenzia è chi vende: l'agenzia è comunque chi presta il servizio
    // e in un subappalto il cliente è l'appaltatore principale
    DI_SERVIZIO = /^(?:l['’]\s*)?(?:agenzia|mediator|subappalt|subfornit)/i,
    servizio = parti.filter(v => DI_SERVIZIO.test(v.l)),
    agenzia = parti.length === 2 && servizio.length === 1 && servizio[0],
    // un ruolo per lato; con due soli nomi, tolto uno resta l'altro
    chi = (re, altro) =>
      agenzia
        ? re === FORNITORE
          ? agenzia
          : parti.find(v => v !== agenzia)
        : (new Set(di(re).map(v => v.v)).size === 1 && di(re)[0]) || (parti.length === 2 && di(altro).length === 1 ? parti.find(v => !altro.test(v.l)) : null),
    prezzi = voci.filter(v => v.k === 'importo' && v.ruolo === 'corrispettivo' && v.n != null),
    primo = prezzi.find(v => v.forte) || prezzi[0],
    // «€ 35,00 l'ora, per un totale di € 1.050,00»: conta il totale
    prezzo = prezzi.find(v => v.totale && v.f?.i === primo.f?.i) || primo,
    numero = una('numero'),
    firma = una('firma'),
    parte = v => [v?.v, v && v.vicino >= 0 && v.vicino < 60];
  // [valore, se ci si può fidare]
  return {
    cliente: parte(chi(CLIENTE, FORNITORE)),
    emesso: parte(chi(FORNITORE, CLIENTE)),
    numero: [numero?.v, !numero?.f || !/premess|stipulat|con rep/i.test(numero.f.t)],
    // «prezzo richiesto» per l'immobile: non è quanto costa l'incarico
    importo: [prezzo?.n, prezzo && !(agenzia && /mediazion/i.test(una('titolo')?.v || '')) && (prezzo.forte || new Set(prezzi.map(v => v.n)).size === 1)],
    data: [firma?.iso, true],
  };
}

// senza l'articolo, il titolo di studio, il mestiere, la città o l'indirizzo che a volte stanno sulla stessa riga: «Libreria Zenit, Modena»
const nome = t =>
  t
    .replace(/,\s+(?:via|viale|piazza|corso|largo|con\s+sede)\b.*$/i, '')
    .replace(/,\s+[A-ZÀ-Ý][\wÀ-ÿ'’]*(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'’]*){0,2}(?:\s*\([A-Z]{2}\))?$/, '')
    .replace(/,\s+[a-zà-ù]{4,}(?:\s+[a-zà-ù]+){0,4}$/, '')
    .replace(/^(?:(?:il|lo|la)\s+|l['’]\s*)/, '')
    .replace(/^(?:(?:sig|dott|dr|avv|ing|arch|geom|rag|prof)(?:\.\s?(?:ssa|ra)\.?|\.)\s*)+/i, '')
    // l'OCR legge la «l» di S.r.l. come una parentesi o un uno
    .replace(/\b(S\.\s?r\.\s?)[\]|1I!]\.?$/i, '$1l.')
    .replace(/\b(S\.\s?[rpnac]\.\s?[lacs])$/i, '$1.')
    .trim();
// «ROSSI MARIO» e «EDIL TRENTINI S.R.L.» nel nome di un file si leggono meglio così: «Rossi Mario», «Edil Trentini S.r.l.»
const inMinuscolo = t =>
  t !== t.toUpperCase() || !/[A-ZÀ-Ý]{4}/.test(t)
    ? t
    : t
        .toLowerCase()
        .replace(/(^|[\s'’(.&-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase())
        .replace(/\bS\.\s?[RPNAC]\.\s?[A-Z]\.?(?:[A-Z]\.?)?/g, x => x[0] + x.slice(1).toLowerCase())
        .replace(/\s(?:Di|Del|Della|Degli|Delle|Dei|E|Ed|Per)(?=\s)/g, x => x.toLowerCase());
// un pezzo di frase non è un nome: «PRIVATI Tra Giulia Sartori», «conclusione dell'affare è dovuta»
const daNome = t => {
  const minuscole = t.split(/\s+/).filter(x => /^[a-zà-ù]{3,}/.test(x) && !/^(?:del|della|dello|dei|degli|delle|per|snc|srl|spa|sas)$/.test(x));
  return /^[A-ZÀ-Ý\d«“"]/.test(t) && t.length <= 110 && minuscole.length <= 2 && !/[%€:;]|\b(?:tra|fra|iva|contratto|fattura|scrittura)\b/i.test(t);
};
// i tipi che la cartella sa distinguere: [id, come si chiama, quali riconosce DocKind]
export const FAMIGLIE = [
  ['fattura', 'Fatture e bollette', ['fattura', 'notacredito']],
  ['contratto', 'Contratti', ['contratto']],
  ['preventivo', 'Preventivi e offerte', ['preventivo']],
  ['ricevuta', 'Ricevute', ['ricevuta']],
  ['f24', 'F24', ['f24']],
  ['cedolino', 'Buste paga', ['cedolino', 'cu']],
  ['estratto', 'Estratti conto', ['estratto']],
  ['visura', 'Visure', ['visura', 'visuracat']],
  ['atto', 'Atti e avvisi pubblici', ['determina', 'delibera', 'ordinanza', 'decreto', 'bando', 'verbale', 'mandato', 'cartella', 'sentenza']],
  ['lettera', 'Lettere e domande', ['lettera', 'domanda', 'dichiarazione', 'pec']],
  ['referto', 'Referti', ['referto']],
];

async function leggi(bytes, motori) {
  const [{ DocFields }, { pagine, ocr }] = [await carica('DocFields'), await pagineDi(bytes, motori)];
  await carica('COMUNI_IT').catch(() => {});
  const testo = pagine.map(x => x.testo).join('\n');
  if (testo.replace(/\s/g, '').length < 40) return { tipo: null, famiglia: null, etichetta: '', valori: {}, dubbi: [], ocr };
  const F = DocFields.analyze(pagine),
    { kind, amounts } = F;
  let v = { cliente: F.recipient, emesso: F.issuer, numero: F.number, 'data documento': F.date, importo: amounts.totale };
  const certi = new Set([...F.sicuri].map(k => ({ recipient: 'cliente', issuer: 'emesso', number: 'numero', date: 'data documento', amount: 'importo' })[k]));
  // un contratto si legge articolo per articolo
  if (kind.type === 'contratto') {
    const righe = pagine.map(x => ({
        p: x.p,
        testo: DocFields.layout(x)
          .map(L => L.cells.map(c => c.text).join(' '))
          .join('\n'),
      })),
      c = await daContratto(righe);
    // le parti in due riquadri affiancati: «Committente» e «Fornitore», con il nome sotto
    if (!c.cliente[1] || !c.emesso[1]) {
      const sotto = re =>
          DocFields.pairs(F.lines, re, s => (daNome(s) && !CLIENTE.test(s.split(' ')[0]) && !FORNITORE.test(s.split(' ')[0]) ? s : null), {
            below: 1,
            right: 0,
          })[0]?.v,
        a = sotto(/^(?:il\s+|la\s+)?(?:committente|cliente|acquirente|conduttore|comodatario|licenziatario)\s*:?$/gi),
        b = sotto(/^(?:il\s+|la\s+)?(?:fornitore|appaltatore|prestatore|venditore|locatore|comodante|licenziante|consulente|professionista)\s*:?$/gi);
      if (a && b) ((c.cliente = [a, true]), (c.emesso = [b, true]));
    }
    // una lettera d'incarico o di assunzione: chi la scrive è il cliente, chi la riceve presta il lavoro
    if (
      !c.cliente[0] &&
      !c.emesso[0] &&
      F.issuer &&
      F.recipient &&
      /\b(?:le|ti)\s+(?:conferiamo|affidiamo|comunichiamo|proponiamo)|\bassunzione\b/i.test(testo)
    )
      [c.cliente, c.emesso] = [
        [F.issuer, F.sicuri.has('issuer')],
        [F.recipient, F.sicuri.has('recipient')],
      ];
    for (const [k, [x, certo]] of Object.entries({ cliente: c.cliente, emesso: c.emesso, numero: c.numero, 'data documento': c.data, importo: c.importo })) {
      // numero e data si cercano anche nel titolo, ma le date citate nel testo di un contratto sono quasi sempre di altri atti
      if (x != null) v[k] = x;
      // un modulo con il solo cliente nella tabella: chi lo emette è nell'intestazione in alto
      else if (k === 'emesso' && certi.has('emesso') && c.cliente[1] && F.issuer !== c.cliente[0]) continue;
      else if (k !== 'numero' && k !== 'data documento') v[k] = null;
      else continue;
      if (x != null && certo) certi.add(k);
      else certi.delete(k);
    }
  }
  for (const k of ['cliente', 'emesso']) v[k] = v[k] && inMinuscolo(nome(v[k]));
  for (const k of ['cliente', 'emesso']) if (v[k] && !daNome(v[k])) certi.delete(k);
  const dubbi = Object.keys(v).filter(k => v[k] != null && !certi.has(k));
  return {
    tipo: kind.type,
    famiglia: FAMIGLIE.find(t => t[2].includes(kind.type))?.[0] || null,
    etichetta: kind.label || '',
    valori: v,
    dubbi,
    ocr,
  };
}
