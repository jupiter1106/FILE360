import { openPdf, parallelSlots, parseRanges, rangesText } from '../attrezzi-pdf.js';
import { carica, fmtSize, plural, stripExt } from '../avvio.js';
import { Busy } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { OCR_QUALITY, makeOcrWorker } from '../ocr-motore.js';
/* Stessi passaggi su altri file › che cosa si può ripetere. Un passaggio si ripete se dipende dalle scelte e non dal contenuto di
   questo documento: numeri, filigrana, compressione, PDF/A, OCR, Impagina, Migliora, Oscura, pagine girate o tolte.
   Ognuno: { v, che: due parole su come si ripete, fai(f, motori) → { bytes } | { niente: perché non serviva } } */

const comandi = () => carica('Comandi').then(m => m.Comandi);
const fileDi = f => new File([f.bytes], f.nome, { type: 'application/pdf' });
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
const quante = f => conPdf(f, d => d.numPages);
const NON_CI_SONO = 'non ha le pagine scelte';

/* ---------- numeri, filigrana, compressione, PDF/A: si rifanno come nella pila ---------- */
function conScelte(v, N) {
  const { passo } = v,
    o = passo.opz,
    campo = o && ('rangeText' in o ? o.range === 'range' && 'rangeText' : o.pages === 'range' && 'range'),
    nomeQui = stripExt(v.name);
  return {
    che: campo ? pagineDette(o[campo], N) : passo.limite ? `ognuno sotto ${fmtSize(passo.limite)}, se si può` : '',
    async fai(f) {
      let p = passo;
      if (campo) {
        const l = pagineSu(o[campo], N, await quante(f));
        if (!l) return { niente: NON_CI_SONO };
        p = { ...p, opz: { ...o, [campo]: l } };
      }
      // il nome del documento in testa alle pagine è quello di ogni file
      if (o?.header && o.hText === nomeQui) p = { ...p, opz: { ...p.opz, hText: f.base } };
      return (await comandi()).rifai(f.bytes, p, f.nome);
    },
  };
}

/* ---------- OCR, Impagina, Migliora ---------- */
const ocr = (v, N) => {
  const { langs, migliora, corrette, ...s } = JSON.parse(v.stato.state);
  if (!s.quality) return { che: '', fai: async f => (await comandi()).rifai(f.bytes, { fai: 'ocr' }, f.nome) }; // chiesto da Ctrl+K
  const st = { ...s, langs: new Set(langs?.length ? langs : ['ita']), word: false };
  return {
    che: s.range === 'range' ? pagineDette(s.rangeText, N) : '',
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
const impagina = (v, N) => {
  const { seq, ...st } = JSON.parse(v.stato.state);
  return {
    che: '',
    async fai(f) {
      const { rifaiImpagina } = await carica('rifaiImpagina'),
        // le pagine tolte o spostate dentro «Impagina», e poi quelle che qui non c'erano
        M = await quante(f),
        l = seq && [...seq.filter(p => p < M), ...Array.from({ length: Math.max(0, M - N) }, (_, i) => N + i)],
        r = await rifaiImpagina(f.bytes, l ? { ...st, seq: l } : st, { avanza: x => Busy.set(x) });
      return r.bytes ? { bytes: r.bytes } : { niente: 'le pagine erano già così' };
    },
  };
};
const migliora = v => {
  const st = JSON.parse(v.stato.state);
  return {
    che: st.pagine?.some(p => p?.crop) ? 'ritaglio automatico: quello fatto a mano vale solo qui' : '',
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
  };
};

/* ---------- Oscura: gli stessi tipi di dati e le stesse parole, poi si ricontrolla ---------- */
function oscura(v) {
  const { aree, st } = JSON.parse(v.stato.state);
  // il documento di allora: serve a sapere che parole stavano sotto le aree disegnate a mano
  let era = null;
  const allora = async i => {
    const { RedactKit } = await carica('RedactKit');
    era ||= (async () => {
      const { padre } = v;
      await padre.letta;
      return pdfDocument({ data: (padre.testo || padre.bytes).slice(), isEvalSupported: false }).promise;
    })();
    const idx = await RedactKit.nativeIndex(await era, i + 1);
    return idx.text.trim() ? idx : null;
  };
  // con le pagine girate dopo, i punti della pagina non sono più quelli: valgono i tipi di dati e le parole
  const punti = v.stato.vista ? aree.map((l, i) => (v.stato.vista[i] ? l.filter(b => b.cat) : l)) : aree;
  const oscurato = (f, r, prima) =>
    (f.oscurato = {
      prima, // il file prima di oscurare, con i dati che si vedono
      aree: r.com.aree,
      st: r.com.st,
      fatto: r.outs[0]?.bytes || null,
      avviso: r.warn ? r.note : '',
      visto: false,
      corretto: false,
    });
  return {
    che: 'gli stessi tipi di dati e le stesse parole; ricontrolli le pagine prima di scaricare',
    async fai(f) {
      const { startRedact } = await carica('startRedact'),
        r = await startRedact(null, [fileDi(f)], null, { st: structuredClone(st), simili: { aree: structuredClone(punti), allora } });
      oscurato(f, r, f.bytes);
      return r.none ? { niente: 'nessun dato da oscurare' } : { bytes: r.outs[0].bytes };
    },
    // le aree cambiate nella finestra di controllo: solo quelle pagine
    async correggi(f) {
      const { startRedact } = await carica('startRedact'),
        { prima, aree, st: scelte, fatto, corretto } = f.oscurato,
        ok = new Map(fatto ? aree.flatMap((l, i) => (l.length && !corretto.has(i) ? [[i, i]] : [])) : []);
      if (aree.some(l => l.length)) {
        const r = await startRedact(null, [new File([prima], f.nome, { type: 'application/pdf' })], null, {
          st: structuredClone(scelte),
          rifai: { aree: structuredClone(aree), tenute: ok, fatto, allora: null },
        });
        f.bytes = r.outs[0].bytes;
        f.oscurato.avviso = r.warn ? r.note : '';
      } else {
        f.bytes = prima;
        f.oscurato.avviso = '';
      }
      f.oscurato.corretto = false;
    },
  };
}

/* ---------- pagine girate, tolte, al contrario ---------- */
const lista = t => ({ k: 'lista', t: t.replaceAll(' ', '') });
const pagineN = l => (l.includes('-') || l.includes(',') ? `le pagine ${l}` : `la pagina ${l}`);
async function pagine(v, N) {
  if (v.comando) {
    const { titolo, ...c } = v.comando;
    return {
      che: titolo,
      fai: async f => (await comandi()).rifai(f.bytes, c, f.nome),
    };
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
    che: [
      prime.length ? `via ${pagineN(rangesText(prime))}` : '',
      coda ? `via ${coda === 1 ? 'l’ultima pagina' : `le ultime ${coda} pagine`}` : '',
      contrario ? 'pagine in ordine inverso' : '',
      uguale ? `tutte le pagine girate ${verso(uguale)}` : '',
      girate.length ? `${girate.length === 1 ? 'girata' : 'girate'} ${pagineN(rangesText(girate.map(([n]) => n)))}` : '',
    ]
      .filter(Boolean)
      .join(', '),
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
  };
}

const CON_STATO = { ocr, impagina, migliora, oscura };
const PERCHE = {
  modifica: 'testo, firme e immagini stanno in un punto di questo documento',
  moduli: 'i campi stanno in un punto di questo documento',
  annota: 'i commenti sono di questo documento',
  immagini: 'viene da queste immagini',
  filigrana: 'l’immagine non c’è più: rimettila e riprova',
};
/* l: la pila dei passaggi (il primo è l'originale) → { si: [passi da ripetere], no: [{ v, perche }] } */
export async function preparaPassi(l) {
  const si = [],
    no = [];
  for (const v of l.slice(1)) {
    await v.padre.letta;
    const N = v.padre.pages || 1;
    let p = null;
    try {
      if (v.passo) p = conScelte(v, N);
      else if (v.comando || ['ordina', 'ruota', 'unisci', 'dividi'].includes(v.tool)) p = await pagine(v, N);
      else if (CON_STATO[v.tool] && v.stato?.state) {
        const st = JSON.parse(v.stato.state);
        // Oscura fatto prima che il passaggio ricordasse le scelte
        if (v.tool !== 'oscura' || st.st) p = CON_STATO[v.tool](v, N);
      }
    } catch (e) {
      console.warn('passaggio da ripetere', v.label, e);
    }
    if (p?.fai) si.push({ v, ...p });
    else no.push({ v, perche: p?.perche || PERCHE[v.tool] || 'non ricordo più le scelte: rifallo e riprova' });
  }
  return { si, no };
}
