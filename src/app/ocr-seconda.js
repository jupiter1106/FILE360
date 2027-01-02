import { parallelSlots } from './attrezzi-pdf.js';
import { IS_SITE, SITE_BASE } from './fondamenta.js';
import { Busy } from './lavori.js';
import { dateInOrdine } from './ocr-date.js';
import { numeriDubbi } from './ocr-dubbi.js';
import { ibanDubbi, ibanRiletto, ibanSomiglia } from './ocr-iban.js';
import {
  MODI,
  accordo,
  altroTesto,
  casellaDelTratto,
  casellaStretta,
  confermata,
  forseDate,
  importiDaRileggere,
  mettiImporto,
  proponibile,
  ritaglioCasella,
  rivediFormato,
  scegliImporto,
  segniPersi,
  sonoDate,
  stessoSegno,
} from './ocr-importi.js';
import { allinea, diverse, pezziRiga, scegliLettura, tratti } from './ocr-seconda-scelta.js';
/* file360 · Seconda lettura dell'OCR (2.46): le righe con parole incerte (fax, scansioni sgranate, cifre rovinate) si
   rileggono con un secondo motore, diverso dal primo, e si tiene la lettura migliore parola per parola.
   Solo sul sito: motore e modello (circa 9 MB) stanno in /tess/seconda-1/, si scaricano la prima volta che servono e poi
   restano sul dispositivo. Se non arrivano, o il browser non può, resta la prima lettura, come sempre. */
const ATTESA = 12000; // con la rete lenta la pagina non aspetta: la seconda lettura entra dalle pagine dopo
let lavoratori = [],
  seq = 0,
  spegni = 0,
  riprova = 0;

function nuovo() {
  const o = { w: new Worker(new URL('tess/seconda-1/lavoratore.mjs', SITE_BASE), { type: 'module' }), attesi: new Map(), rotto: false };
  o.w.onmessage = ({ data }) => {
    const f = o.attesi.get(data.id);
    o.attesi.delete(data.id);
    f?.(data);
  };
  o.w.onerror = () => chiudi(o, 'lavoratore non disponibile');
  return o;
}
function chiudi(o, err) {
  o.rotto = true;
  o.w.terminate();
  lavoratori = lavoratori.filter(x => x !== o);
  for (const f of o.attesi.values()) f({ ok: false, err });
  o.attesi.clear();
}
const chiedi = (o, ritaglio) =>
  new Promise((si, no) => {
    if (o.rotto) return no(new Error('lavoratore non disponibile'));
    const id = ++seq;
    o.attesi.set(id, m => (m.ok ? si(m.res) : no(new Error(m.err))));
    o.w.postMessage({ id, ritaglio }, ritaglio ? [ritaglio.g.buffer] : []);
  });
// inattivi da un minuto: si chiudono (memoria)
function riposo() {
  clearTimeout(spegni);
  spegni = setTimeout(() => {
    if (lavoratori.some(o => o.attesi.size)) return riposo();
    for (const o of [...lavoratori]) chiudi(o, 'chiuso');
  }, 60000);
}
// i lavoratori pronti: uno, o due se il dispositivo ha processori liberi e la pagina ha molto da rileggere
async function prendi(quanti) {
  while (lavoratori.length < Math.min(quanti, 2, parallelSlots())) lavoratori.push(nuovo());
  const miei = lavoratori.slice(0, quanti);
  let t;
  const scade = new Promise((_, no) => (t = setTimeout(() => no(new Error('ancora in arrivo')), ATTESA)));
  scade.catch(() => {});
  try {
    for (const o of miei) await Promise.race([(o.pronto ||= chiedi(o)), scade]);
  } catch (e) {
    // in arrivo: si lascia finire; se è fallito si riprova fra un minuto
    if (e.message !== 'ancora in arrivo') {
      riprova = Date.now() + 60000;
      for (const o of miei) if (!o.rotto) chiudi(o, e.message);
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
  return miei;
}

function ritaglia(img, ws) {
  const y0 = Math.min(...ws.map(w => w.bbox.y0)),
    y1 = Math.max(...ws.map(w => w.bbox.y1)),
    m = Math.round((y1 - y0) * 0.18) + 1;
  const x0 = Math.max(0, Math.round(ws[0].bbox.x0 - m * 2)),
    x1 = Math.min(img.w, Math.round(Math.max(...ws.map(w => w.bbox.x1)) + m * 2)),
    sopra = Math.max(0, Math.round(y0 - m)),
    sotto = Math.min(img.h, Math.round(y1 + m));
  const w = x1 - x0,
    h = sotto - sopra;
  if (w < 4 || h < 4) return null;
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) g.set(img.g.subarray((sopra + y) * img.w + x0, (sopra + y) * img.w + x1), y * w);
  return { w, h, g };
}

const LARGHEZZA = 30000; // quanto si rilegge al massimo in una pagina (punti, con le righe alte 48): 4-8 secondi
const lungo = r => (r.w * 48) / r.h;

// ogni lavoratore libero prende il prossimo della coda
const aTurno = (miei, coda, fai) =>
  Promise.all(
    miei.map(async o => {
      for (let x; (x = coda.shift());) {
        Busy.check();
        await fai(o, x);
      }
    }),
  );
const letto = (o, r) =>
  Busy.until(chiedi(o, r)).then(cs => ({
    t: cs
      .map(c => c[0])
      .join('')
      .trim(),
    p: cs.length ? Math.min(...cs.map(c => c[1])) : 0,
  }));

// un tratto con parole incerte, riletto insieme alle vicine: torna quante parole cambiano
async function rileggiTratto(o, { ws, r }, { isWord, log, page }) {
  const cs = await Busy.until(chiedi(o, r));
  if (!cs.length) return 0;
  let n = 0;
  const altre = allinea(
    ws.map(w => w.text.trim()),
    cs,
  );
  ws.forEach((w, k) => {
    if (w.letture) return;
    const { t, p } = altre[k],
      prima = w.text.trim(),
      tenuta = scegliLettura(prima, w.confidence ?? 0, t, p, isWord);
    if (tenuta != null) {
      log.push({ page, from: prima, to: tenuta });
      w.text = tenuta;
      // resta sotto la soglia delle parole certe: chi rivede il testo la trova fra quelle da controllare
      w.confidence = Math.min(89, Math.round(p * 100));
      n++;
    } else if (t === prima && p >= 0.9) w.confidence = Math.max(w.confidence ?? 0, 90); // due motori diversi, stessa parola
    // un numero letto in due modi: si ricorda anche l'altra lettura, da mostrare a chi rivede (ocr-dubbi.js)
    if (t && !/\s/.test(t) && /\d/.test(w.text + t) && diverse(w.text, t)) w.altra = t;
  });
  return n;
}

/* le colonne di importi e di date, una casella alla volta (ocr-importi.js): una lettura se dice come la prima, sennò da due a cinque */
async function rileggiImporti(miei, img, data, { log, page }) {
  let resto = LARGHEZZA * 1.5;
  const scelte = [],
    date = [],
    forse = forseDate(img, data.lines),
    trovate = [];
  // colonne di date illeggibili per il primo motore: qualche casella di prova dice se lo sono
  await aTurno(miei, forse, async (o, { c, prova }) => {
    const lette = [];
    for (const k of prova) {
      const r = ritaglioCasella(img, k);
      if (r) lette.push(await letto(o, r));
    }
    if (sonoDate(c, lette)) trovate.push(c);
  });
  const coda = importiDaRileggere(img, data.lines, trovate);
  if (trovate.length) resto += LARGHEZZA / 2;
  await aTurno(miei, coda, async (o, k) => {
    const rileggi = async (sfoca, stretta) => {
      const r = ritaglioCasella(img, k, sfoca, stretta);
      resto -= r ? lungo(r) : 0;
      return r ? letto(o, r) : { t: '', p: 0 };
    };
    if (resto < 0) return;
    const lette = [await rileggi(...MODI[0])];
    if (confermata(k, lette[0])) {
      k.ws[0].confidence = Math.max(90, k.ws[0].confidence ?? 0);
      k.ws[0].letture = [];
      if (k.c.date) date.push({ k, lette, scelta: { testo: k.ws[0].text.trim(), altre: [], dubbia: false }, certa: true });
      return;
    }
    let s;
    // una data si sceglie con le righe vicine (ocr-date.js): bastano tre letture
    for (const m of MODI.slice(1, k.c.date ? 3 : 5)) {
      lette.push(await rileggi(...m));
      s = scegliImporto(k, lette);
      if (s ? !s.dubbia : k.fuori || altroTesto(lette)) break; // sopra e sotto la colonna c'è spesso altro testo
    }
    if (k.c.date) date.push({ k, lette, scelta: s });
    else if (s) scelte.push([k, s]);
  });
  segniPersi(scelte);
  rivediFormato(date);
  for (const { k, scelta } of dateInOrdine(date)) scelte.push([k, scelta]);
  let n = 0;
  for (const [k, s] of scelte) {
    const prima = k.ws.map(w => w.text.trim()).join(' '),
      { tolte, messa } = mettiImporto(data.lines, k, s);
    if (!messa) continue;
    if (!k.ws.length) data.words?.push(messa);
    togli(data, tolte);
    if (prima !== s.testo) log.push({ page, from: prima, to: messa.text }) && n++;
  }
  return n;
}
const togli = (data, tolte) => tolte.length && data.words && (data.words = data.words.filter(w => !tolte.includes(w)));

/* gli IBAN che non tornano, riletti interi finché una lettura passa i due controlli */
const pezziDi = data => data.lines.flatMap(l => pezziRiga(l.words || []));
// la prima parola prende il testo nuovo e il posto di tutte, le altre escono
function unisci(data, ws, nuova) {
  const [w, ...tolte] = ws;
  Object.assign(w, nuova, { bbox: { ...w.bbox, x1: Math.max(...ws.map(x => x.bbox.x1)) } });
  delete w.altra;
  for (const l of data.lines)
    if (l.words?.some(x => ws.includes(x))) {
      l.words = l.words.filter(x => !tolte.includes(x));
      l.text = l.words.map(x => x.text).join(' ');
    }
  togli(data, tolte);
}
async function rileggiIban(miei, img, data, { log, page }) {
  let n = 0;
  const coda = ibanDubbi(pezziDi(data)).dubbi.slice(0, 12);
  await aTurno(miei, coda, async (o, { ws }) => {
    const prima = ws.map(w => w.text.trim()).join(' '),
      k = casellaDelTratto(ws, Math.max(0, 27 - prima.replace(/\W/g, '').length)),
      lette = [];
    let giusto = null;
    for (const [sfoca, stretta] of MODI) {
      const r = ritaglioCasella(img, k, sfoca, stretta);
      if (!r) return;
      lette.push((await letto(o, r)).t);
      if ((giusto = ibanRiletto(lette, ws))) break;
    }
    const quasi = giusto ? { testo: giusto } : ibanSomiglia(lette, ws);
    if (!quasi) return;
    const { testo, dubbia } = quasi,
      unito = testo.replace(/ /g, ''),
      tutte = data.lines.flatMap(l => l.words || []),
      // un gruppo rimasto fuori («… 0244» e «872») ora è già nel testo nuovo
      sua = w => w.bbox && w.bbox.x0 > k.b.x0 && w.bbox.x1 < k.b.x1 + k.c.alta && w.bbox.y0 < k.b.y1 - k.c.alta * 0.4 && w.bbox.y1 > k.b.y0 + k.c.alta * 0.4,
      fuori = tutte.filter(w => !ws.includes(w) && sua(w) && /\d/.test(w.text) && unito.includes(w.text.replace(/\W/g, '')));
    unisci(data, [...ws, ...fuori], { text: testo, confidence: giusto ? 90 : 60, letture: [], dubbia });
    log.push({ page, from: prima, to: testo });
    n++;
  });
  return n;
}

/* i numeri ancora dubbi, riletti in tutti i modi: se quattro letture su cinque concordano vale quella, se sono tre si propone a chi
   rivede, se dicono ciò che c'era già il dubbio è tolto */
const IN_FORMA = /^[+-]?\d{1,3}(\.\d{3})*,\d{2}-?$|^(0[1-9]|[12]\d|3[01])([/.])(0[1-9]|1[0-2])\2(19|20)\d{2}$/;
async function rileggiDubbi(miei, img, data, { isWord, log, page }) {
  let n = 0;
  const parole = data.lines.flatMap(l => l.words || []),
    sigle = new Set(parole.filter(w => w.confidence > 89 && /^\p{Lu}{2,4}$/u.test(w.text)).map(w => w.text)),
    segni = parole.map(w => w.text.match(/^\d\d([/.-])\d\d\1\d{4}$/)?.[1]).filter(Boolean),
    anni = new Set(parole.map(w => w.text.match(/^\d\d([/.-])\d\d\1(\d{4})$/)?.[2]).filter(Boolean)),
    fra = ['/', '.', '-'].sort((a, b) => segni.filter(x => x === b).length - segni.filter(x => x === a).length)[0];
  const coda = numeriDubbi(pezziDi(data))
    .filter(d => d.perche !== 'controllo' && !d.ws.some(w => w.letture))
    .slice(0, 40);
  await aTurno(miei, coda, async (o, { ws }) => {
    const prima = ws.map(w => w.text.trim()).join(' '),
      k = casellaStretta(ws),
      lette = [];
    for (const [sfoca, stretta] of MODI) {
      const r = ritaglioCasella(img, k, sfoca, stretta);
      if (!r) return;
      lette.push(await letto(o, r));
    }
    const s = accordo(lette),
      [w] = ws;
    if (!s) {
      // cinque letture e nessun accordo: si segnala senza proporre
      if (w.altra) ((w.dubbia = true), delete w.altra);
    } else if (stessoSegno(s.testo, prima) && ws.length === 1) {
      w.letture = [];
      delete w.altra;
    } else if (IN_FORMA.test(s.testo) && (s.voti > 3 || stessoSegno(s.testo, prima))) {
      unisci(data, ws, { text: s.testo, confidence: 89, letture: [] });
      log.push({ page, from: prima, to: s.testo });
      n++;
    } else if (ws.length === 1) {
      w.altra = proponibile(s.testo, prima, { isWord, sigle, fra: prima.match(/\d([/.-])\d\d\1/)?.[1] || fra, anni, voti: s.voti });
      w.dubbia = true;
    }
  });
  return n;
}

// le parole incerte che restano, con le vicine: le meno sicure per prime, fino alla larghezza massima
function codaTratti(img, data) {
  const peggio = ws => Math.min(...ws.map(w => w.confidence ?? 0));
  let resto = LARGHEZZA;
  return (data.lines || [])
    .flatMap(l => tratti(l.words || []))
    .sort((a, b) => peggio(a) - peggio(b))
    .map(ws => ({ ws, r: ritaglia(img, ws) }))
    .filter(({ r }) => r && (resto -= lungo(r)) > 0);
}

/* rilegge gli importi, le parole incerte e gli IBAN di una pagina e corregge data.lines sul posto. img = la pagina preparata, in grigi.
   Restituisce quante parole sono cambiate (null: seconda lettura non disponibile o non necessaria). */
export async function secondaLettura(img, data, { isWord, log = [], page = 0 } = {}) {
  if (!IS_SITE || Date.now() < riprova || typeof OffscreenCanvas === 'undefined' || navigator.connection?.saveData) return null;
  const quante = codaTratti(img, data).length;
  if (!quante) return null;
  const come = { isWord, log, page };
  let n = 0;
  try {
    const miei = await prendi(quante > 6 ? 2 : 1);
    n += await rileggiImporti(miei, img, data, come);
    await aTurno(miei, codaTratti(img, data), async (o, x) => {
      const m = await rileggiTratto(o, x, come); // «n += await» perderebbe quelli dell'altro lavoratore
      n += m;
    });
    n += await rileggiIban(miei, img, data, come);
    n += await rileggiDubbi(miei, img, data, come);
  } finally {
    riposo();
  }
  return n;
}
