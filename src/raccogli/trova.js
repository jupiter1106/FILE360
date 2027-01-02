import { frasi, testo } from './lettura.js';
/* Evidenzia e raccogli · trovare le frasi: con una parola, o che contengono dati
   Prima si guarda il testo leggero di tutto il documento (lettura.js, indice), poi si leggono davvero solo le pagine che servono. */
export const semplice = s =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[-\u00AD]\n(?=\p{Ll})/gu, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre';
export const DATI = [
  {
    k: 'date',
    nome: 'Date e scadenze',
    re: new RegExp(
      `\\b\\d{1,2}[./-]\\d{1,2}[./-](?:\\d{4}|\\d{2})\\b|\\b\\d{1,2}[°º]?\\s+(?:${MESI})(?:\\s+\\d{4})?\\b|\\b(?:${MESI})\\s+\\d{4}\\b|\\b(?:entro|non ` +
        `oltre|decorr\\w+|scad\\w+)\\b[^.]{0,40}\\b\\d{1,3}\\s+(?:giorni|mesi|anni|ore|settimane)\\b|\\b(?:entro|scadenza|scade|termine)\\b[^.]{0,25}\\b\\d{1,2}\\b[^.]{0,12}\\b(?:${MESI})\\b`,
      'i',
    ),
  },
  {
    k: 'importi',
    nome: 'Importi',
    re: /(?:€|\beur\b|\beuro\b)\s?\d[\d.' ]*(?:,\d+)?|\b\d[\d.' ]*(?:,\d+)?\s?(?:€|euro\b|eur\b)|[$£]\s?\d[\d.,]*|\b\d+(?:,\d+)?\s(?:mila|milioni|miliardi)(?:\sdi)?\s(?:euro|dollari|lire)\b/i,
  },
  {
    k: 'numeri',
    nome: 'Percentuali e misure',
    re: /\b\d+(?:[.,]\d+)?\s?(?:%|‰|per cento\b|km²?\b|m²|mq\b|kg\b|°C|kWh\b|MW\b|litri\b|metri\b|ettari\b|tonnellate\b|abitanti\b)/i,
  },
  {
    k: 'definizioni',
    nome: 'Definizioni',
    re: /\b(?:si (?:chiama(?:no)?|definisc[eo](?:no)?|intend[eo](?:no)?(?: per)?|dic[eo](?:no)?(?: che)?)|(?:è|e'|viene|vengono|sono) (?:dett[oaie]|chiamat[oaie]|definit[oaie])|(?:per|con il termine) [«“"][^»”"]{2,40}[»”"]|(?:consiste|consistono) (?:in|nel|nell|nella|nello)|(?:significa|vuol dire|indica l|rappresenta l))/i,
  },
  {
    k: 'norme',
    nome: 'Norme e articoli',
    re: /\bartt?\.\s?\d+|\barticol[oi]\s\d+|\b(?:d\.?\s?lgs\.?|d\.?p\.?r\.?|d\.?l\.?|d\.?m\.?|legge|l\.)\s(?:n\.\s?)?\d+(?:\/\d{2,4}|\s(?:del|of)\s\d{4})|\breg(?:olamento|\.)\s?\(?(?:ue|ce)\)?\s?(?:n\.\s?)?\d+|\bcass(?:\.|azione)\b[^.]{0,30}\b\d+\/\d{4}/i,
  },
];

/* le frasi per cui giusta(testo) è vero. pagine: quelle da guardare; prima(testo della pagina) scarta in fretta le altre.
   Le frasi uguali (testate ripetute, moduli) si prendono una volta sola */
export async function cercaFrasi(lettura, N, { prima, giusta, avanza = () => {}, vivo = () => true }) {
  await lettura.indice.attesa;
  const out = [],
    viste = new Set(),
    pagine = [];
  for (let p = 1; p <= N; p++) {
    const t = lettura.indice.pagine[p] || '';
    // senza testo è una scansione: si legge ora, e resta letta per le ricerche dopo
    if (lettura.pronta(p)?.scansione || !t.trim() || prima(t)) pagine.push(p);
  }
  for (const [i, p] of pagine.entries()) {
    if (!vivo()) return [];
    avanza(i / pagine.length, lettura.pronta(p) || (lettura.indice.pagine[p] || '').trim() ? '' : `Leggo le pagine scansionate: pagina ${p} di ${N}`);
    const m = await lettura.completa(p).catch(() => null);
    if (!m) continue;
    for (const [a, z] of frasi(m)) {
      const t = testo(m, a, z);
      if (!giusta(t)) continue;
      const k = semplice(t);
      if (viste.has(k)) continue;
      viste.add(k);
      out.push({ p, a, z, t });
    }
  }
  return out;
}
