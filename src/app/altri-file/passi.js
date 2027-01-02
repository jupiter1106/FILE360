import { aggiunte, conAggiunte, elementiSu } from './aggiunte.js';
import { openPdf, parallelSlots, parseRanges, rangesText } from '../attrezzi-pdf.js';
import { carica, fmtSize, plural, stripExt } from '../avvio.js';
import { Busy } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { OCR_QUALITY, makeOcrWorker } from '../ocr-motore.js';
/* Stessi passaggi su altri file › che cosa si può ripetere. Un passaggio si ripete se dipende dalle scelte e non dal contenuto di
   questo documento: numeri, filigrana, compressione, PDF/A, OCR, Impagina, Migliora, Oscura, pagine girate o tolte.
   Ognuno: { tipo, label, tool, che: due parole su come si ripete, dati: le scelte }. I dati si possono salvare (ricette, salvate.js);
   il lavoro lo fanno le funzioni di FAI, una per tipo: { fai(f, motori) → { bytes } | { niente: perché non serviva } } */

const comandi = () => carica('Comandi').then(m => m.Comandi);
const fileDi = f => new File([f.bytes], f.nome, { type: 'application/pdf' });
// un file scelto, aperto: { nome, base, bytes, … }, com'è per gli strumenti: ciò che è scritto nei campi del modulo sta nella pagina
export async function aprine(file) {
  const d = await openPdf(file);
  d.pdfjs.destroy();
  const { campiInTesto } = await carica('campiInTesto'),
    r = await campiInTesto(d.bytes).catch(() => null);
  return {
    nome: d.name || file.name,
    base: stripExt(file.name),
    bytes: r?.bytes || d.bytes,
    originale: r?.bytes || d.bytes,
    k: 0,
    fatti: [],
    note: [],
    oscurato: null,
  };
}
async function conPdf(f, fa) {
  const d = await openPdf(fileDi(f));
  try {
    return await fa(d);
  } finally {
    d.pdfjs.destroy?.();
  }
}
// i motori dell'OCR si accendono una volta per tutti i file
export function nuoviMotori() {
  const accesi = new Map();
  return {
    di: (langs, dpi) => k => {
      const id = `${[...langs]}|${dpi}|${k || 0}`;
      if (!accesi.has(id)) accesi.set(id, makeOcrWorker(langs, dpi));
      return accesi.get(id);
    },
    chiudi: () => {
      for (const w of accesi.values()) w.then(x => x.terminate()).catch(() => {});
      accesi.clear();
    },
  };
}

/* pagine scritte a mano («2-5») su un documento di N pagine, riportate su uno di M: ciò che arrivava all'ultima arriva
   all'ultima, il resto resta uguale. '' se quelle pagine non ci sono */
export function pagineSu(testo, N, M) {
  let l;
  try {
    l = [...new Set(parseRanges(testo, N).flat())].sort((a, b) => a - b);
  } catch {
    return testo;
  }
  const g = [];
  for (const n of l) g.at(-1)?.[1] === n - 1 ? (g.at(-1)[1] = n) : g.push([n, n]);
  return g
    .map(([a, b]) => (b < N ? [a, Math.min(b, M)] : a === b && N > 1 ? [M, M] : [a, M]))
    .filter(([a, b]) => a <= b)
    .map(([a, b]) => (a === b ? a : `${a}-${b}`))
    .join(', ');
}
const pagineDette = (testo, N) => {
  const l = pagineSu(testo, N, 1e6);
  return l === '1-1000000' ? '' : l === '1000000' ? 'solo l’ultima pagina' : `pagine ${l.replace(/, 1000000$/, ' e ultima').replace(/-1000000$/, '-fine')}`;
};
export const quante = f => conPdf(f, d => d.numPages);
const NON_CI_SONO = 'non ha le pagine scelte';

/* ---------- numeri, filigrana, compressione, PDF/A: si rifanno come nella pila ---------- */
const campoPagine = o => o && ('rangeText' in o ? o.range === 'range' && 'rangeText' : o.pages === 'range' && 'range');
function conScelte(v, N) {
  const { passo } = v,
    campo = campoPagine(passo.opz);
  return {
    tipo: 'scelte',
    che: campo ? pagineDette(passo.opz[campo], N) : passo.limite ? `ognuno sotto ${fmtSize(passo.limite)}, se si può` : '',
    dati: { passo, N, nome: stripExt(v.name) },
  };
}
// le stesse scelte su un file di M pagine; null: non ha quelle pagine
export function passoSu({ passo, N, nome }, f, M) {
  const o = passo.opz,
    campo = campoPagine(o),
    opz = {};
  if (campo && !(opz[campo] = pagineSu(o[campo], N, M))) return null;
  // il nome del documento in testa alle pagine è quello di ogni file
  if (o?.header && o.hText === nome) opz.hText = f.base;
  return Object.keys(opz).length ? { ...passo, opz: { ...o, ...opz } } : passo;
}
const scelte = dati => ({
  async fai(f) {
    const p = passoSu(dati, f, campoPagine(dati.passo.opz) ? await quante(f) : 0);
    return p ? (await comandi()).rifai(f.bytes, p, f.nome) : { niente: NON_CI_SONO };
  },
});
/* quante pagine deve avere un documento perché ritoccandolo il passaggio resti quello (ritocca.js): ci devono essere tutte le
   pagine su cui lavora, e una in più dove «pagina 3» non va confusa con «l'ultima». coda: «dalla 5 in poi» conta come una */
function bastano(l, N, coda) {
  const s = new Set(l);
  let a = N + 1;
  while (s.has(a - 1)) a--;
  if (a === 1) return N > 1 ? 2 : 1;
  const ultima = a <= N,
    prima = coda && ultima ? a : N;
  return Math.max(...l.filter(n => n < prima).map(n => n + 1), coda && a < N ? a + 1 : 1, ultima ? 2 : 1);
}
const numeri = (t, N) => {
  try {
    return parseRanges(t, N).flat();
  } catch {
    return [];
  }
};
const SERVONO = {
  scelte({ passo, N }) {
    const campo = campoPagine(passo.opz);
    if (passo.pagine?.k === 'lista') return Math.max(...(passo.pagine.t.match(/\d+/g) || [1]).map(Number));
    return campo ? bastano(numeri(passo.opz[campo], N), N, true) : 1;
  },
  ocr: ({ st, N }) => (st.range === 'range' ? bastano(numeri(st.rangeText, N), N, true) : 1),
  impagina: ({ st, N }) => (st.seq ? N : 1),
  pagine: ({ prime, coda, girate }) => Math.max(1, ...prime, ...girate.map(([n]) => n)) + coda + (prime.length || coda ? 1 : 0),
  aggiunte: ({ gruppi, N }) =>
    bastano(
      gruppi.map(g => g.i + 1),
      N,
      false,
    ),
};
export const pagineCheServono = p => SERVONO[p.tipo]?.(p.dati) || 1;

/* ---------- OCR, Impagina, Migliora ---------- */
const conOcr = (v, N) => {
  const { langs, migliora, corrette, ...s } = JSON.parse(v.stato.state);
  if (!s.quality) return { tipo: 'scelte', che: '', dati: { passo: { fai: 'ocr' }, N } }; // chiesto da Ctrl+K
  return {
    tipo: 'ocr',
    che: s.range === 'range' ? pagineDette(s.rangeText, N) : '',
    dati: { st: { ...s, langs: langs?.length ? langs : ['ita'], word: false }, N },
  };
};
const ocr = ({ st: s, N }) => {
  const st = { ...s, langs: new Set(s.langs) };
  return {
    fai: (f, motori) =>
      conPdf(f, async d => {
        const { ocrDocument } = await carica('ocrDocument'),
          l = s.range === 'range' ? pagineSu(s.rangeText, N, d.numPages) : `1-${d.numPages}`;
        if (!l) return { niente: NON_CI_SONO };
        const r = await ocrDocument(d, st, {
          pages: parseRanges(l, d.numPages).flat(),
          parallel: parallelSlots(d.numPages),
          getWorker: motori.di(st.langs, OCR_QUALITY[st.quality].dpi),
          progress: (x, m) => Busy.set(x, m),
        });
        return r.nothing || !r.bytes ? { niente: 'il testo c’era già' } : { bytes: r.bytes };
      }),
  };
};
const conImpagina = (v, N) => ({ tipo: 'impagina', che: '', dati: { st: JSON.parse(v.stato.state), N } });
// le pagine tolte o spostate dentro «Impagina», e poi quelle che qui non c'erano
export const impaginaSu = ({ st: { seq, ...st }, N }, M) =>
  seq ? { ...st, seq: [...seq.filter(p => p < M), ...Array.from({ length: Math.max(0, M - N) }, (_, i) => N + i)] } : st;
const impagina = ({ st: { seq, ...st }, N }) => ({
  async fai(f) {
    const { rifaiImpagina } = await carica('rifaiImpagina'),
      r = await rifaiImpagina(f.bytes, impaginaSu({ st: { seq, ...st }, N }, await quante(f)), { avanza: x => Busy.set(x) });
    return r.bytes ? { bytes: r.bytes } : { niente: 'le pagine erano già così' };
  },
});
const conMigliora = v => {
  const st = JSON.parse(v.stato.state);
  return { tipo: 'migliora', che: st.pagine?.some(p => p?.crop) ? 'ritaglio automatico: quello fatto a mano vale solo qui' : '', dati: { st } };
};
const migliora = ({ st }) => ({
  async fai(f) {
    const { ScanWork, rifaiMigliora } = await carica('rifaiMigliora', 'ScanWork');
    try {
      return await conPdf(f, async d => {
        const r = await rifaiMigliora(d, st);
        return r.bytes ? r : { niente: 'niente da migliorare: le pagine sono già nitide' };
      });
    } finally {
      ScanWork.close();
    }
  },
});

/* ---------- Oscura: gli stessi tipi di dati e le stesse parole, poi si ricontrolla ---------- */
function conOscura(v) {
  const { aree, st } = JSON.parse(v.stato.state);
  if (!st) return null; // fatto prima che il passaggio ricordasse le scelte
  // con le pagine girate dopo, i punti della pagina non sono più quelli: valgono i tipi di dati e le parole
  const punti = v.stato.vista ? aree.map((l, i) => (v.stato.vista[i] ? l.filter(b => b.cat) : l)) : aree,
    parole = [...new Set(punti.flat().flatMap(b => (b.t && !b.cat ? [b.t] : [])))];
  let era = null;
  return {
    tipo: 'oscura',
    che: 'gli stessi tipi di dati e le stesse parole; ricontrolli le pagine prima di scaricare',
    dati: { aree: punti, st, parole },
    // il documento di allora: serve a sapere che parole stavano sotto le aree disegnate a mano. Non si salva
    async allora(i) {
      const { RedactKit } = await carica('RedactKit');
      era ||= (async () => {
        const { padre } = v;
        await padre.letta;
        return pdfDocument({ data: (padre.testo || padre.bytes).slice(), isEvalSupported: false }).promise;
      })();
      const idx = await RedactKit.nativeIndex(await era, i + 1);
      return idx.text.trim() ? idx : null;
    },
  };
}
// da salvare: i tipi di dati, le parole scelte a una a una e i punti disegnati; i dati riconosciuti in questo documento no
export function senzaDati({ aree, st, parole }) {
  const cats = [...new Set(aree.flat().flatMap(b => b.cat || []))];
  return { parole, st: { ...st, trovati: st.trovati || { si: cats, no: [], solo: !cats.length } }, aree: aree.map(l => l.filter(b => !b.cat)) };
}
const oscura = ({ aree, st }, { allora = async () => null }) => ({
  // si trova soltanto che cosa coprire: le pagine si guardano subito, si oscura e si rilegge dopo (oscura)
  async fai(f) {
    const { startRedact } = await carica('startRedact'),
      { com, letti, fuori } = await startRedact(null, [fileDi(f)], null, { st: structuredClone(st), simili: { aree: structuredClone(aree), allora } });
    // prima: il file con i dati che si vedono
    f.oscurato = { ...com, prima: f.bytes, letti, fuori, avviso: '', visto: false, daFare: true };
    return {};
  },
  // le zone sono quelle della finestra di controllo: si tolgono dal file, e il risultato si rilegge
  async oscura(f) {
    const { startRedact } = await carica('startRedact'),
      o = f.oscurato;
    if (o.fuori || o.aree.some(l => l.length)) {
      const r = await startRedact(null, [new File([o.prima], f.nome, { type: 'application/pdf' })], null, {
        st: structuredClone(o.st),
        rifai: { aree: structuredClone(o.aree), tenute: new Map(), fatto: null, allora: null, letti: o.letti },
      });
      f.bytes = r.outs[0].bytes;
      o.avviso = r.warn ? r.note : '';
    } else {
      f.bytes = o.prima;
      o.avviso = '';
    }
    o.daFare = false;
  },
});

/* ---------- pagine girate, tolte, al contrario ---------- */
const lista = t => ({ k: 'lista', t: t.replaceAll(' ', '') });
const pagineN = l => (l.includes('-') || l.includes(',') ? `le pagine ${l}` : `la pagina ${l}`);
async function conPagine(v, N) {
  if (v.comando) {
    const { titolo, ...passo } = v.comando;
    return { tipo: 'scelte', label: titolo, che: '', dati: { passo, N } }; // «Elimina l’ultima pagina», non «Pagina 3 eliminata»
  }
  const { Passaggi } = await carica('Passaggi'),
    { era, giri } = await Passaggi.cosaCambia(v);
  if (era.includes(null)) return { perche: 'le pagine aggiunte sono di questo documento' };
  if (new Set(era).size < era.length) return { perche: 'le pagine copiate sono di questo documento' };
  const inFila = era.every((n, i) => !i || n > era[i - 1]),
    contrario = N > 2 && era.length === N && era.every((n, i) => n === N - i);
  if (!inFila && !contrario) return { perche: 'l’ordine scelto vale per queste pagine' };
  // le ultime tolte sono le ultime di ogni file; le altre, quelle con lo stesso numero
  const tolte = Array.from({ length: N }, (_, i) => i + 1).filter(n => !era.includes(n));
  let coda = 0;
  while (tolte.at(-1 - coda) === N - coda) coda++;
  const prime = tolte.slice(0, tolte.length - coda),
    uguale = giri.every(g => g === giri[0]) ? giri[0] : null,
    girate = uguale == null ? era.flatMap((n, i) => (giri[i] ? [[n, giri[i]]] : [])) : [];
  if (!tolte.length && !contrario && !uguale && !girate.length) return { perche: 'non ha cambiato le pagine' };
  const verso = g => (g === 90 ? 'a destra' : g === 270 ? 'a sinistra' : 'sottosopra');
  return {
    tipo: 'pagine',
    che: [
      prime.length ? `via ${pagineN(rangesText(prime))}` : '',
      coda ? `via ${coda === 1 ? 'l’ultima pagina' : `le ultime ${coda} pagine`}` : '',
      contrario ? 'pagine in ordine inverso' : '',
      uguale ? `tutte le pagine girate ${verso(uguale)}` : '',
      girate.length ? `${girate.length === 1 ? 'girata' : 'girate'} ${pagineN(rangesText(girate.map(([n]) => n)))}` : '',
    ]
      .filter(Boolean)
      .join(', '),
    dati: { prime, coda, uguale, girate, contrario },
  };
}
const pagine = ({ prime, coda, uguale, girate, contrario }) => ({
  async fai(f) {
    const { rifai } = await comandi(),
      M = await quante(f),
      via = new Set([...prime, ...Array.from({ length: coda }, (_, i) => M - i)].filter(n => n > 0 && n <= M));
    if (via.size >= M) return { niente: `ha solo ${plural(M, 'pagina', 'pagine')}: non ne ho tolte` };
    let { bytes } = f;
    const fa = async c => (bytes = (await rifai(bytes, c, f.nome)).bytes);
    // prima si girano, coi numeri di partenza
    if (uguale) await fa({ fai: 'ruota', gradi: uguale, pagine: { k: 'tutte' } });
    for (const [n, gradi] of girate) if (n <= M) await fa({ fai: 'ruota', gradi, pagine: lista(String(n)) });
    if (contrario) await fa({ fai: 'inverti' });
    if (via.size) await fa({ fai: 'elimina', pagine: lista([...via].join()) });
    return bytes === f.bytes ? { niente: NON_CI_SONO } : { bytes };
  },
});

const FAI = { scelte, ocr, impagina, migliora, oscura, pagine, aggiunte };
// un passaggio con le sue funzioni, appena preparato o ripreso da una ricetta
export const pronto = p => ({ ...p, ...FAI[p.tipo](p.dati, p) });
export const TIPI = Object.keys(FAI);
const CON_STATO = { ocr: conOcr, impagina: conImpagina, migliora: conMigliora, oscura: conOscura };
/* un passaggio di una ricetta come se lo si fosse fatto adesso su f, che ha M pagine: quello che serve alla matita per riaprirlo
   → { passo } | { stato } | { comando } | {} (le pagine: si guarda che cosa è cambiato) */
export async function comeFatto({ tipo, label, dati, passo }, f, M) {
  const stato = s => ({ stato: { state: JSON.stringify(s), vivo: null } });
  if (tipo === 'scelte') {
    const { fai } = dati.passo;
    if (fai === 'ocr') return stato({});
    return ['numeri', 'filigrana', 'viaFiligrana', 'comprimi', 'pdfa'].includes(fai)
      ? { passo: passoSu(dati, f, M) }
      : { comando: { titolo: label, ...dati.passo } };
  }
  if (tipo === 'classico') return { passo };
  if (tipo === 'ocr') return stato({ ...dati.st, rangeText: dati.st.range === 'range' ? pagineSu(dati.st.rangeText, dati.N, M) : `1-${M}` });
  if (tipo === 'impagina') return stato(impaginaSu(dati, M));
  if (tipo === 'migliora') return stato(dati.st);
  if (tipo === 'oscura') return stato({ aree: f.oscurato.aree, st: f.oscurato.st });
  if (tipo === 'aggiunte') return { stato: await elementiSu(dati, f.bytes) };
  return {};
}
/* i passaggi di una ricetta fatta nell'editor delle ricette, per il documento aperto: fanno lo stesso lavoro che farebbero sui
   file. → { passi, fuori: [ciò che su un documento solo non ha senso, e perché] } */
const STRUMENTO = { compress: 'comprimi', numbers: 'numeri', watermark: 'filigrana', orient: 'ruota', a4: 'impagina', ocr: 'ocr', pdfa: 'pdfa' },
  FUORI = {
    merge: 'unire riguarda più file',
    protect: 'la password si mette alla fine, con «Proteggi»',
  };
const stessi = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export async function classici(r) {
  const { RicetteCorpo: R } = await carica('RicetteCorpo'),
    fuori = [...new Set(r.steps.flatMap(s => FUORI[s.id] || []))],
    passi = r.steps
      .filter(s => !FUORI[s.id] && s.id !== 'name')
      .map(s => {
        const label = R.STEPS[s.id].label.split(' (')[0],
          tool = STRUMENTO[s.id] || null,
          p = { ...R.STEPS[s.id].def, ...s.p },
          // le stesse azioni della pila: si rifanno da sole se cambia ciò che c'è prima
          passo = { pdfa: { fai: 'pdfa', parte: +p.part || 1 }, ocr: { fai: 'ocr' }, orient: { fai: 'raddrizza' } }[s.id];
        if (passo) return pronto({ tipo: 'scelte', label, tool, che: '', dati: { passo, N: 1 } });
        return {
          tipo: 'classico',
          label,
          tool,
          dati: {},
          // dalla pila si rifà con «Comprimi», al livello più vicino
          passo:
            s.id === 'compress' ? { fai: 'comprimi', da: p.mode === 'forte' ? 2 : 1, gray: false, limite: p.mode === 'target' ? p.mb * 1048576 : 0 } : null,
          async fai(f) {
            const [o] = await R.run({ ...r, steps: [s] }, [fileDi(f)], {});
            return stessi(o.bytes, f.bytes) ? { niente: true } : { bytes: o.bytes };
          },
        };
      }),
    nome = r.steps.findLast(s => s.id === 'name');
  return { passi, fuori, nomi: nome ? nome.p.pattern : '' };
}
const PERCHE = {
  modifica: 'i testi cambiati sono di questo documento (si ripete ciò che aggiungi: logo, timbro, scritte)',
  moduli: 'i campi stanno in un punto di questo documento',
  annota: 'i commenti sono di questo documento',
  immagini: 'viene da queste immagini',
  filigrana: 'l’immagine non c’è più: rimettila e riprova',
};
/* l: la pila dei passaggi (il primo è l'originale) → { si: [passi da ripetere], no: [{ label, perche }] } */
export async function preparaPassi(l) {
  const si = [],
    no = [];
  for (const v of l.slice(1)) {
    await v.padre.letta;
    const N = v.padre.pages || 1;
    let p = null;
    try {
      if (v.passo) p = conScelte(v, N);
      else if (v.aggiunte) p = conAggiunte(v);
      else if (v.comando || ['ordina', 'ruota', 'unisci', 'dividi'].includes(v.tool)) p = await conPagine(v, N);
      else if (CON_STATO[v.tool] && v.stato?.state) p = CON_STATO[v.tool](v, N);
    } catch (e) {
      console.warn('passaggio da ripetere', v.label, e);
    }
    if (p?.tipo) si.push(Object.assign(pronto({ label: v.label, tool: v.tool, ...p }), { di: v }));
    else no.push({ label: v.label, perche: p?.perche || PERCHE[v.tool] || 'non ricordo più le scelte: rifallo e riprova' });
  }
  return { si, no };
}
