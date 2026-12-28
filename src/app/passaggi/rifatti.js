import { carica } from '../avvio.js';
import { Busy } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { metti, rimetti } from './stati.js';
import { cheCosaResta } from './unione.js';
/* Passaggi › Impagina e Oscura rifatti da capo, con le stesse scelte, quando cambia ciò che c'era prima. Producono pagine nuove
   (fogli con più pagine, pagine-immagine): riportarci sopra un cambiamento non si può, rifarle sì, ed è come farlo a mano.
   Ognuno riceve { v: il passaggio, stato: le sue scelte portate sulle pagine di adesso, prima: la versione su cui era stato fatto,
   nostro: i byte di adesso, corr: per ogni pagina di adesso quale di «prima» è, letti } e dà { bytes (null: non serve più),
   corr: per ogni pagina fatta quale pagina di «v» era, stato, controlla: pagine da ricontrollare, avviso } */

// come li riceve lo strumento: ciò che è scritto nei campi del modulo sta nella pagina
async function conCampi(bytes) {
  const { campiInTesto } = await carica('campiInTesto');
  return (await campiInTesto(bytes).catch(() => null))?.bytes || bytes;
}
const conCampiPrima = async v => (await v.letta, v.testo || v.bytes);

/* per ogni foglio di adesso, quale foglio di allora era: quello con le stesse pagine, o quello che ne ha di più in comune */
function stessiFogli(ora, allora, corr) {
  const chiave = (sh, m) => `${sh.items.map(it => m(it.p)).join()}|${sh.half || ''}|${sh.poster?.label || ''}`,
    pagine = allora.map(sh => new Set(sh.items.map(it => it.p))),
    chi = new Map(allora.map((sh, i) => [chiave(sh, p => p), i])),
    out = ora.map(sh => chi.get(chiave(sh, p => corr[p])) ?? null),
    presi = new Set(out);
  return out.map((x, i) => {
    if (x != null) return x;
    let meglio = null,
      n = 0;
    pagine.forEach((l, j) => {
      const k = presi.has(j) ? 0 : ora[i].items.filter(it => l.has(corr[it.p])).length;
      if (k > n) [meglio, n] = [j, k];
    });
    if (meglio != null) presi.add(meglio);
    return meglio;
  });
}
async function impagina({ v, stato, prima, nostro, corr }) {
  const { rifaiImpagina } = await carica('rifaiImpagina'),
    allora = await rifaiImpagina(await conCampiPrima(prima), JSON.parse(v.stato.state), { solo: true }),
    r = await rifaiImpagina(await conCampi(nostro), JSON.parse(stato.state), { avanza: f => Busy.set(f, v.label) });
  return { bytes: r.bytes, corr: stessiFogli(r.sheets, allora.sheets, corr), stato };
}

async function oscura({ v, stato, prima, nostro, corr, letti }) {
  const { aree, st } = JSON.parse(stato.state);
  if (!st) return null; // fatto prima che il passaggio ricordasse le scelte
  const { startRedact } = await carica('startRedact'),
    { vista } = stato,
    { ferme, gemella } = await cheCosaResta(prima.bytes, nostro, corr, letti),
    tenute = new Map();
  // la copia di una pagina oscurata si oscura allo stesso modo
  gemella.forEach((g, i) => g != null && (aree[i] = (aree[g] || []).map(b => ({ ...b }))));
  aree.forEach((l, i) => l.length && ferme.has(i) && !vista?.[i] && tenute.set(i, corr[i]));
  let era = null; // il documento di allora, aperto solo se serve il suo testo
  const allora = async i => {
    if (corr[i] == null) return null;
    const { RedactKit } = await carica('RedactKit');
    era ||= conCampiPrima(prima)
      .then(b => (v.stato.vista ? metti(b, v.stato.vista) : b))
      .then(b => pdfDocument({ data: b.slice(), isEvalSupported: false }).promise);
    const idx = await RedactKit.nativeIndex(await era, corr[i] + 1);
    return idx.text.trim() ? idx : null;
  };
  try {
    const base = await conCampi(nostro),
      file = new File([vista ? await metti(base, vista) : base], v.name, { type: 'application/pdf' }),
      r = await startRedact(null, [file], null, { st, rifai: { aree, tenute, fatto: v.bytes, allora } }),
      { bytes } = r.outs[0];
    return {
      bytes: vista ? await rimetti(bytes, vista, nostro) : bytes,
      corr,
      stato: { ...stato, state: JSON.stringify(r.com) },
      controlla: corr.flatMap((b, i) => (b == null || (r.com.aree[i].length && !tenute.has(i)) ? [i + 1] : [])),
      avviso: r.warn ? r.note : '',
    };
  } finally {
    (await era?.catch(() => null))?.destroy();
  }
}

const RIFATTI = { impagina, oscura };
export const siRifa = v => !!RIFATTI[v.tool] && !!v.stato?.state;
export async function rifatto(o) {
  try {
    return await RIFATTI[o.v.tool](o);
  } catch (e) {
    if (e?.name === 'AbortError' || /annull/i.test(e?.message || '')) throw e;
    console.warn('passaggio da rifare', o.v.label, e); // si prova a riportare il cambiamento sul lavoro già fatto
    return null;
  }
}
