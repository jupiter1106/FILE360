import { DI_SOLITO } from './nomi.js';
import { TIPI, pagineCheServono, pronto } from './passi.js';
import { Salvate, daTenere, nomiDi } from './salvate.js';
import { carica, download, isImage, modal, plural, toast } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Ricette › una ricetta in un file («Nome.ricetta»), da aprire su un altro computer: gli stessi PDF. Prima di salvarla si vede
   quali parole e immagini di chi l'ha fatta ci sono dentro. Il file è JSON; i dati binari (l'immagine della filigrana, le
   aggiunte di Modifica) ci stanno in base64. Aprendolo si controlla tutto: viene da qualcun altro. */
const VERSIONE = 1,
  MASSIMO = 60e6;

/* ---------- da e verso il testo ---------- */
const inBase64 = b =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });
const daBase64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
async function scrivi(v) {
  if (v instanceof Blob) return { $file: await inBase64(v), nome: v.name || '', tipo: v.type };
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return { $byte: await inBase64(new Blob([v])) };
  if (Array.isArray(v)) return Promise.all(v.map(scrivi));
  if (!v || typeof v !== 'object') return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = await scrivi(x);
  return o;
}
/* le scritte libere possono contenere di tutto; le altre stringhe (colori, caratteri, posizioni) finiscono nei disegni della pagina:
   niente segni di HTML né indirizzi */
const LIBERE = new Set(['text', 't', 'hText', 'fText', 'nome', 'name', 'label', 'che', 'parole', 'titolo', 'format', 'pattern', 'prefix', 'suffix']);
function leggi(v, k = '') {
  if (typeof v === 'string') {
    if (k === 'its') return JSON.stringify(leggi(JSON.parse(v)));
    if (!LIBERE.has(k) && /["<>]|url\(/i.test(v)) throw new Error(`valore non ammesso in «${k}»`);
    return v;
  }
  if (Array.isArray(v)) return v.map(x => leggi(x, k));
  if (!v || typeof v !== 'object') return v;
  if (typeof v.$byte === 'string') return daBase64(v.$byte);
  if (typeof v.$file === 'string') {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(v.tipo)) throw new Error('immagine di un tipo non ammesso');
    return new File([daBase64(v.$file)], String(v.nome), { type: v.tipo });
  }
  const o = {};
  for (const [x, y] of Object.entries(v)) if (x !== '__proto__') o[x] = leggi(y, x);
  return o;
}

/* ---------- che cosa c'è dentro di chi l'ha fatta ---------- */
const breve = t => (t.length > 60 ? t.slice(0, 58) + '…' : t).replace(/\s+/g, ' ').trim();
// intere: senza accorciare quelle lunghe
export function parole(r, l, STEPS, intere = false) {
  const out = [],
    corta = t => (intere ? t : breve(t)),
    metti = (dove, t) => {
      t = String(t ?? '');
      // (i segnaposto non sono parole)
      if (/[\p{L}\d]/u.test(t.replace(/\{\w*\}/g, '')) && !out.some(x => x.t === corta(t) && x.dove === dove)) out.push({ dove, t: corta(t) });
    },
    immagini = (dove, n) => n && out.push({ dove, t: plural(n, 'immagine', 'immagini'), immagine: true });
  if (r.nomi && r.nomi !== DI_SOLITO) metti('Nome dei PDF', r.nomi);
  if (!intere) for (const c of r.chiedi || []) if (c.nome) metti('La domanda prima di partire', c.nome);
  for (const { id, p } of r.fatti ? [] : r.steps)
    for (const k of ['text', 'pattern', 'format', 'name'])
      if (typeof p?.[k] === 'string' && (intere || p[k] !== STEPS[id]?.def[k])) metti(STEPS[id].label, p[k]);
  for (const { tipo, label, dati } of l || []) {
    if (tipo === 'oscura') for (const t of dati.parole) metti('Oscura', t);
    else if (tipo === 'scelte') {
      const o = dati.passo.opz || {},
        attive = { hText: o.header !== false, fText: o.footer !== false };
      for (const [k, x] of Object.entries(o)) {
        if (x instanceof Blob || ArrayBuffer.isView(x) || x?.bytes) immagini(label, 1);
        else if (LIBERE.has(k) && typeof x === 'string' && attive[k] !== false) metti(label, x);
      }
    } else if (tipo === 'aggiunte') {
      const its = dati.its ? JSON.parse(dati.its).flat() : [];
      for (const it of its) if (it.type === 'text') metti('Modifica', (it.runs || []).map(x => x.t ?? x.text ?? '').join(''));
      if (!dati.its && dati.conta?.testi) out.push({ dove: 'Modifica', t: plural(dati.conta.testi, 'scritta', 'scritte'), immagine: true });
      immagini('Modifica', dati.conta?.immagini);
    }
  }
  return out;
}

const nomeFile = n => `${n.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Ricetta'}.ricetta`;
export async function esporta(r) {
  const { RicetteCorpo: R } = await carica('RicetteCorpo'),
    l = r.fatti ? await Salvate.leggi(r.id) : null;
  if (r.fatti && !l?.length)
    return Errors.show(new Error(`Le scelte di «${r.name}» non sono più in questo browser: rifai i passaggi su un documento e salvala di nuovo.`));
  const sue = parole(r, l, R.STEPS);
  const m = modal(
    [
      h('h3', {}, `«${r.name}» in un file`),
      h(
        'p',
        { class: 'muted small', style: { margin: '4px 0 14px' } },
        'Sull’altro computer si apre da «Ricette», con «Apri una ricetta», e dà gli stessi PDF. I tuoi documenti non ci sono.',
      ),
      sue.length
        ? h(
            'div',
            { class: 'hint rc-sue' },
            h('b', {}, 'Chi riceve il file legge anche queste cose tue:'),
            h(
              'ul',
              {
                style: { margin: '6px 0 0', paddingLeft: '18px', maxHeight: '32vh', overflowY: 'auto', overflowWrap: 'anywhere' },
                tabindex: sue.length > 8 ? 0 : null,
              },
              sue.map(x => h('li', {}, x.immagine ? x.t : `«${x.t}»`, h('span', { class: 'muted small' }, ` · ${x.dove}`))),
            ),
          )
        : h('p', { class: 'hint rc-sue' }, 'Non contiene parole o immagini tue: solo le scelte degli strumenti.'),
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', marginTop: '16px' } },
        h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary',
            onclick: async () => {
              try {
                const dati = {
                  file360: 'ricetta',
                  v: VERSIONE,
                  name: r.name,
                  nomi: r.nomi,
                  chiedi: r.chiedi?.map(({ parola, nome }) => ({ parola, nome })),
                  ...(l ? { passi: await scrivi(l) } : { steps: r.steps }),
                };
                await download(new TextEncoder().encode(JSON.stringify(dati)), nomeFile(r.name), 'application/octet-stream');
                m.close();
              } catch (e) {
                Errors.show(e);
              }
            },
          },
          ic('download', 16),
          'Salva il file',
        ),
      ),
    ],
    { width: 520 },
  );
}

/* ---------- aprire quella di un altro ---------- */
const AZIONI = new Set(['numeri', 'filigrana', 'viaFiligrana', 'comprimi', 'pdfa', 'ocr', 'ruota', 'raddrizza', 'elimina', 'tieni', 'inverti', 'bianca']),
  mia = (o, k) => Object.hasOwn(o, k);
function passoBuono(p) {
  const { tipo, label, tool, che, dati } = p || {};
  if (!TIPI.includes(tipo) || !mia(TOOLS, tool) || typeof label !== 'string' || !label || !dati || typeof dati !== 'object')
    throw new Error('passaggio sconosciuto');
  if (tipo === 'scelte' && !AZIONI.has(dati.passo?.fai)) throw new Error('passaggio sconosciuto');
  if ('N' in dati && !(Number.isInteger(dati.N) && dati.N > 0 && dati.N < 20000)) throw new Error('numero di pagine');
  if (tipo === 'aggiunte' && !(dati.pdf instanceof Uint8Array && Array.isArray(dati.gruppi))) throw new Error('aggiunte');
  if (tipo === 'aggiunte')
    for (const x of Object.values(dati.img || {})) if (!(x.bytes instanceof Uint8Array) || !isImage({ name: '', type: x.type })) throw new Error('immagine');
  if (tipo === 'oscura' && !(Array.isArray(dati.aree) && Array.isArray(dati.parole) && dati.st)) throw new Error('oscura');
  const buono = { tipo, label: label.slice(0, 200), tool, che: String(che || '').slice(0, 400), dati };
  pagineCheServono(pronto(buono));
  return daTenere(buono);
}
export async function importa(file) {
  const male = motivo => new Error(`«${file.name}» non è una ricetta di file360${motivo ? ` (${motivo})` : ''}.`);
  try {
    const { RicetteCorpo: R } = await carica('RicetteCorpo');
    if (file.size > MASSIMO) throw male('è troppo grande');
    let d;
    try {
      d = JSON.parse(await file.text());
    } catch {
      throw male('');
    }
    if (d?.file360 !== 'ricetta' || typeof d.name !== 'string') throw male('');
    if (d.v > VERSIONE) throw new Error(`«${file.name}» viene da una versione più nuova di file360: ricarica la pagina e riprova.`);
    let l = null,
      steps = [];
    try {
      if (d.passi) {
        l = leggi(d.passi).map(passoBuono);
        if (!l.length || l.length > 40) throw new Error('nessun passaggio');
      } else {
        // solo i campi che il passaggio ha, dello stesso tipo
        steps = d.steps.map(({ id, p }) => {
          if (!mia(R.STEPS, id)) throw new Error('passaggio sconosciuto');
          const { def } = R.STEPS[id];
          return { id, p: Object.fromEntries(Object.entries(def).map(([k, x]) => [k, typeof p?.[k] === typeof x ? p[k] : x])) };
        });
        if (!steps.length || steps.length > 40) throw new Error('nessun passaggio');
      }
    } catch (e) {
      console.warn('ricetta', e);
      throw male('il contenuto è rovinato o modificato');
    }
    const nomi = R.list().map(r => r.name),
      base = d.name.trim().slice(0, 60) || 'Ricetta',
      modello = typeof d.nomi === 'string' ? d.nomi.slice(0, 120) : undefined,
      chiedi = (Array.isArray(d.chiedi) ? d.chiedi : [])
        .filter(c => typeof c?.parola === 'string' && c.parola.trim())
        .slice(0, 5)
        .map(c => ({ parola: c.parola.slice(0, 120), nome: String(c.nome || '').slice(0, 60) }));
    let name = base;
    for (let n = 2; nomi.includes(name); n++) name = `${base.slice(0, 55)} (${n})`;
    let r;
    if (l) {
      const { salvaRicetta } = await carica('salvaRicetta');
      r = await salvaRicetta({ name, nomi: modello, chiedi, fatti: nomiDi(l) }, l);
    } else r = R.save({ name, steps, chiedi });
    toast(`Ricetta «${r.name}» aggiunta: è pronta per i tuoi file`);
    return r;
  } catch (e) {
    Errors.show(e);
    return null;
  }
}
