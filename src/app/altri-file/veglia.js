import { nomiDeiFile } from './nomi.js';
import { passiCon, primaDiPartire } from './parole.js';
import { aprine, nuoviMotori } from './passi.js';
import { Store } from '../archivio.js';
import { carica, checkbox, modal, plural, toast, toastActions } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { Busy, Jobs } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { Activity, Ricette } from '../ricette-cloud-attivita.js';
/* Ricette › una cartella tenuta d'occhio: finché file360 è aperto, ogni PDF nuovo si lavora con la ricetta e il risultato si salva
   lì accanto, con il nome che la ricetta dà ai file. Gli originali non si toccano e niente si sovrascrive. Si lavora un file alla
   volta e solo quando non si sta facendo altro; con Oscura i file aspettano, e si parte solo quando chi lavora li guarda.
   Chrome ed Edge sul computer (gli altri non fanno scrivere in una cartella). In «ripresa», chiave veglia:<id della ricetta>:
   { dir, visti: i nomi già visti, usciti: i nomi scritti qui, risposte, attesa: i nomi da controllare, fatti, ultimi } */
const SEGNO = 'file360.veglia', // gli id delle ricette con una cartella: all'avvio si guarda solo qui
  OGNI = 4000,
  chiave = id => 'veglia:' + id,
  aperte = new Map(), // id → { r, s: ciò che si tiene, stato, … }
  ascolta = new Set();
const cambiata = () => ascolta.forEach(f => f());
// una cartella in più o in meno: cambiano anche i pulsanti della ricetta
const ridisegna = () => Ricette.corpo().then(R => R.ridisegna());
const attesa = ms => new Promise(r => setTimeout(r, ms));
const segnate = () => {
  try {
    return JSON.parse(localStorage.getItem(SEGNO)) || [];
  } catch {
    return [];
  }
};
const segna = (id, si) => {
  const l = segnate().filter(x => x !== id);
  if (si) l.push(id);
  if (l.length) localStorage.setItem(SEGNO, JSON.stringify(l));
  else localStorage.removeItem(SEGNO);
};
const libero = () => !Busy.el && !Jobs.running;

/* ---------- la cartella ---------- */
async function pdfDi(dir) {
  const l = new Map();
  for await (const [nome, x] of dir.entries()) if (x.kind === 'file' && /\.pdf$/i.test(nome) && !/^[.~]/.test(nome)) l.set(nome, x);
  return l;
}
const permesso = async (dir, chiedi) => {
  const o = { mode: 'readwrite' };
  try {
    return (await dir.queryPermission(o)) === 'granted' || (chiedi && (await dir.requestPermission(o)) === 'granted');
  } catch {
    return false;
  }
};
// scrive accanto agli originali, con un nome che lì non c'è ancora → il nome. Il file si vede solo quando è intero
async function accanto(V, nome, bytes) {
  const { dir, usciti } = V.s,
    base = nome.replace(/\.pdf$/i, '');
  let n = nome;
  for (
    let k = 2;
    await dir.getFileHandle(n).then(
      () => true,
      e => e.name !== 'NotFoundError',
    );
    k++
  )
    n = `${base} (${k}).pdf`;
  // prima di scriverlo: chiudendo a metà non si prende per un file nuovo
  usciti.push(n);
  await tieni(V);
  const w = await (await dir.getFileHandle(n, { create: true })).createWritable();
  await w.write(bytes);
  await w.close();
  return n;
}

/* ---------- lo stato ---------- */
// ciò che si tiene non c'è più (dati cancellati dalla pagina della privacy, ricetta tolta): ci si ferma
async function tieni(V) {
  if (V.stato === 'via') return;
  if (!(await Store.get('ripresa', chiave(V.r.id)))) return ferma(V.r.id);
  await Store.put('ripresa', V.s, chiave(V.r.id));
}
function scritto(V, testo) {
  V.s.ultimi = [{ testo, at: Date.now() }, ...V.s.ultimi].slice(0, 5);
  cambiata();
}
export async function ferma(id) {
  const V = aperte.get(id);
  aperte.delete(id);
  segna(id, false);
  await Store.del('ripresa', chiave(id)).catch(() => {});
  if (V) {
    V.stato = 'via';
    V.sveglia?.();
    V.lascia?.();
    V.occhio?.disconnect();
  }
  cambiata();
  if (V) ridisegna();
}
function inPausa(V, perche) {
  V.stato = 'pausa';
  V.perche = perche;
  V.occhio?.disconnect();
  V.lascia?.();
  cambiata();
}

/* ---------- un file ---------- */
async function lavora(V, nome, file) {
  const { passi, nomi } = await passiCon(V.r, V.s.risposte),
    motori = nuoviMotori(),
    t0 = Date.now(),
    titolo = `Ricetta «${V.r.name}» nella cartella «${V.s.dir.name}»`;
  Busy.cancelled = false; // (un «Annulla» di prima)
  try {
    // con una password la finestra che la chiede spunterebbe da sola
    await pdfDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise.then(
      d => d.destroy(),
      e => {
        throw new Error(e.name === 'PasswordException' ? 'è protetto da una password' : 'non si riesce ad aprire');
      },
    );
    const f = await aprine(file),
      prima = f.bytes;
    for (const p of passi) {
      const r = await p.fai(f, motori);
      if (r.bytes && r.bytes !== f.bytes) {
        f.bytes = r.bytes;
        f.fatti.push(p.label);
      }
      while (!libero()) await attesa(500); // si sta facendo altro: dopo
      if (V.stato !== 'attiva') return;
    }
    if (f.bytes === prima) return scritto(V, `«${nome}»: niente da cambiare`);
    const [come] = await nomiDeiFile([f], nomi, V.r.name, V.s.fatti),
      n = await accanto(V, come, f.bytes);
    V.s.fatti++;
    V.nuovi++;
    scritto(V, `«${nome}» → «${n}»`);
    Activity.record({ title: titolo, inputs: [file], outputs: [{ name: n, bytes: f.bytes }], outcome: 'completato', ms: Date.now() - t0 });
  } catch (e) {
    if (e?.cancel) throw e;
    console.warn('cartella tenuta d’occhio', e);
    const perche = Errors.explain(e).text || e.message;
    scritto(V, `«${nome}» non riuscito: ${e.message && e.message.length < 80 ? e.message : perche}`);
    V.male++;
    Activity.record({ title: titolo, inputs: [file], outcome: 'errore', ms: Date.now() - t0, error: perche });
  } finally {
    motori.chiudi();
  }
}

/* ---------- il giro ---------- */
// la ricetta può essere cambiata, o tolta. → false: ci si è fermati
async function comeAdesso(V) {
  const r = (await Ricette.corpo()).get(V.r.id);
  if (!r) return (await ferma(V.r.id), false);
  if (r.upd === V.r.upd) return true;
  V.r = r;
  const { passi, fuori } = await passiCon(r, V.s.risposte);
  V.guarda = passi.some(p => p.oscura);
  if (fuori.length) return (inPausa(V, fuori[0]), false);
  return true;
}
// quelli nuovi e fermi: un file che si sta ancora copiando cambia peso fra una lettura e l'altra
async function giro(V) {
  const { s } = V,
    l = await pdfDi(s.dir);
  if (!(await comeAdesso(V))) return;
  if (!V.scrivo) s.usciti = s.usciti.filter(n => l.has(n));
  // un nome sparito per due giri può tornare come file nuovo
  for (const nome of s.visti.filter(n => !l.has(n))) {
    if (!V.spariti.delete(nome)) V.spariti.add(nome);
    else s.visti.splice(s.visti.indexOf(nome), 1);
  }
  s.attesa = s.attesa.filter(n => l.has(n));
  const pronti = [];
  for (const [nome, x] of l) {
    if (s.visti.includes(nome) || s.usciti.includes(nome)) continue;
    const f = await x.getFile().catch(() => null),
      peso = f && `${f.size}|${f.lastModified}`;
    if (f?.size && V.pesi.get(nome) === peso) pronti.push([nome, f]);
    else V.pesi.set(nome, peso);
  }
  for (const [nome, f] of pronti) {
    if (V.stato !== 'attiva' || !libero()) break;
    if (V.guarda) s.attesa.push(nome);
    else {
      V.adesso = nome;
      cambiata();
      try {
        await lavora(V, nome, f);
      } catch {
        break; // annullato per un altro lavoro: si riprova al prossimo giro
      } finally {
        V.adesso = '';
      }
      if (V.stato !== 'attiva') return;
    }
    s.visti.push(nome);
    V.pesi.delete(nome);
    V.cambiato = true;
  }
  if (!V.cambiato) return;
  V.cambiato = false;
  await tieni(V);
  cambiata();
  avvisa(V);
}
function avvisa(V) {
  const { s } = V,
    dove = `nella cartella «${s.dir.name}»`;
  if (V.guarda)
    toastActions(`${plural(s.attesa.length, 'PDF aspetta', 'PDF aspettano')} il tuo controllo ${dove}`, [['Controlla', () => controllali(V)]], 12000, 'eye');
  else if (V.nuovi) toast(`${plural(V.nuovi, 'PDF pronto', 'PDF pronti')} ${dove}${V.male ? `, ${plural(V.male, 'non riuscito', 'non riusciti')}` : ''}`);
  else if (V.male) toast(`${s.ultimi[0].testo} (${dove})`, 'error');
  V.nuovi = V.male = 0;
}
async function veglia(V) {
  let errori = 0;
  while (V.stato === 'attiva') {
    try {
      if (libero()) await giro(V);
      errori = 0;
    } catch (e) {
      console.warn('cartella tenuta d’occhio', e);
      // tolta, spostata, o il permesso non c'è più
      if (!(await permesso(V.s.dir)) || ++errori > 3) return inPausa(V, (await permesso(V.s.dir)) ? 'non riesco più a leggerla' : 'serve di nuovo il permesso');
    }
    await new Promise(r => {
      V.sveglia = r;
      setTimeout(r, OGNI);
    });
  }
}
// una finestra sola alla volta: le altre aspettano che quella si chiuda
async function parti(V) {
  const nome = 'file360-' + chiave(V.r.id),
    si = async () => {
      if (V.stato === 'via') return;
      // (intanto l'altra finestra può averne lavorati)
      V.s = (await Store.get('ripresa', chiave(V.r.id))) || V.s;
      V.stato = 'attiva';
      cambiata();
      try {
        // dove c'è, avvisa subito; il giro a tempo resta
        V.occhio = new FileSystemObserver(() => V.sveglia?.());
        await V.occhio.observe(V.s.dir);
      } catch {}
      const fine = new Promise(r => (V.lascia = r));
      veglia(V);
      await fine;
    };
  if (!navigator.locks) return si();
  if ((await navigator.locks.query()).held.some(x => x.name === nome)) {
    V.stato = 'altrove';
    cambiata();
  }
  navigator.locks.request(nome, si).catch(e => console.warn('cartella tenuta d’occhio', e));
}
const nuova = async (r, s) => {
  const { passi } = await passiCon(r, s.risposte),
    V = {
      r,
      s,
      stato: '',
      guarda: passi.some(p => p.oscura),
      pesi: new Map(),
      spariti: new Set(),
      nuovi: 0,
      male: 0,
      adesso: '',
      cambiato: false,
      scrivo: false,
    };
  aperte.set(r.id, V);
  return V;
};

/* ---------- quelli da oscurare: li si guarda, e si salvano accanto ---------- */
async function controllali(V) {
  const { s } = V;
  if (!s.attesa.length) return;
  try {
    const l = await pdfDi(s.dir),
      nomi = s.attesa.slice(0, 20).filter(n => l.has(n)),
      file = await Promise.all(nomi.map(n => l.get(n).getFile())),
      { passi, nomi: come } = await passiCon(V.r, s.risposte),
      { rifaiSu } = await carica('rifaiSu'),
      fatti = await rifaiSu(file, Object.assign(passi, { ricetta: V.r.name, nomi: come, da: s.fatti }), {
        async scrivi(outs) {
          V.scrivo = true;
          try {
            for (const o of outs) o.name = await accanto(V, o.name, o.bytes);
          } finally {
            V.scrivo = false;
          }
          return `Salvati nella cartella «${s.dir.name}», accanto agli originali.`;
        },
      });
    if (!fatti) return;
    s.attesa = s.attesa.filter(n => !nomi.includes(n));
    s.fatti += fatti.length;
    scritto(V, `${plural(fatti.length, 'PDF controllato', 'PDF controllati')}: ${fatti.map(o => `«${o.name}»`).join(', ')}`);
    await tieni(V);
    cambiata();
  } catch (e) {
    Errors.show(e);
  }
}

/* ---------- si comincia ---------- */
export async function comincia(r) {
  let dir;
  try {
    const prove = await passiCon(r, []);
    if (prove.fuori.length || !prove.passi.length)
      return toast(`«${r.name}» non può lavorare da sola: ${prove.fuori.join('; ') || 'non ha passaggi'}`, 'error');
    dir = await window.showDirectoryPicker({ id: 'f360-veglia', mode: 'readwrite' });
    if (!(await permesso(dir, true))) return toast('Senza il permesso sulla cartella non posso leggerla', 'error');
    for (const V of aperte.values())
      if (V.r.id !== r.id && (await V.s.dir.isSameEntry(dir))) return toast(`La cartella «${dir.name}» la tiene già d’occhio «${V.r.name}»`, 'error');
    const gia = [...(await pdfDi(dir)).keys()],
      guarda = prove.passi.some(p => p.oscura),
      [come] = await nomiDeiFile([{ base: 'Contratto', fatti: [1] }], prove.nomi, r.name);
    let anche = false;
    const m = modal(
      [
        h('h3', {}, `Tengo d’occhio «${dir.name}»`),
        h(
          'p',
          { style: { margin: '8px 0 12px' } },
          guarda
            ? `Finché file360 è aperto, ogni PDF nuovo in questa cartella aspetta il tuo controllo per «${r.name}»: quando dici di sì si oscura e si salva lì accanto.`
            : `Finché file360 è aperto, ogni PDF nuovo in questa cartella viene lavorato con «${r.name}» e salvato lì accanto.`,
        ),
        h('p', { class: 'muted small', style: { margin: '0 0 12px' } }, `Gli originali non si toccano. «Contratto.pdf» diventa «${come}».`),
        gia.length ? checkbox(`Anche ${gia.length === 1 ? 'il PDF che c’è già' : `i ${gia.length} PDF che ci sono già`}`, false, x => (anche = x)) : null,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '16px' } },
          h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary rc-veglia-go',
              onclick: async () => {
                m.close();
                const risposta = await primaDiPartire(r, { vai: 'Comincia', nota: 'Vale per tutti i file della cartella, finché non fermi la ricetta.' });
                if (!risposta) return;
                const s = { dir, visti: anche ? [] : gia, usciti: [], risposte: risposta.risposte, attesa: [], fatti: 0, ultimi: [] };
                await ferma(r.id);
                await Store.put('ripresa', s, chiave(r.id));
                Store.persist();
                segna(r.id, true);
                await parti(await nuova(r, s));
                ridisegna();
                toast(`Tengo d’occhio «${dir.name}»: metti lì i PDF, al resto penso io`);
              },
            },
            'Comincia',
          ),
        ),
      ],
      { width: 480 },
    );
  } catch (e) {
    if (e.name !== 'AbortError') Errors.show(e);
  }
}

// all'avvio: le cartelle dell'ultima volta. Il permesso può essere da ridare, e quello si chiede solo con un clic
export async function riprendi() {
  const R = await Ricette.corpo();
  for (const id of segnate()) {
    const s = await Store.get('ripresa', chiave(id)).catch(() => null),
      r = R.get(id);
    if (!s || !r) {
      await ferma(id);
      continue;
    }
    if (aperte.has(id)) continue;
    try {
      const V = await nuova(r, s);
      if (await permesso(s.dir)) await parti(V);
      else {
        inPausa(V, 'serve di nuovo il permesso');
        toastActions(`«${r.name}» teneva d’occhio la cartella «${s.dir.name}»: la riprendo?`, [['Riprendi', () => daCapo(V)]], 12000, 'folder');
      }
    } catch (e) {
      console.warn('cartella tenuta d’occhio', e);
    }
  }
  ridisegna();
}
async function daCapo(V) {
  if (!(await permesso(V.s.dir, true))) return toast('Senza il permesso sulla cartella non posso leggerla', 'error');
  await parti(V);
}

/* ---------- nella pagina delle ricette ---------- */
// che cosa sta succedendo nella cartella di questa ricetta, con i suoi comandi; vuota se non ce n'è una
export function riga(r) {
  const el = h('div', { class: 'rc-veglia', role: 'status' });
  const disegna = () => {
    if (el.dataset.su && !el.isConnected) return ascolta.delete(disegna);
    const V = aperte.get(r.id);
    el.hidden = !V;
    if (!V) return el.replaceChildren();
    const { s, stato } = V,
      detto =
        stato === 'pausa'
          ? `In pausa: ${V.perche}`
          : stato === 'altrove'
            ? 'Ci pensa un’altra finestra di file360'
            : V.adesso
              ? `Lavoro «${V.adesso}»…`
              : `${s.fatti ? plural(s.fatti, 'PDF fatto', 'PDF fatti') : s.attesa.length ? 'Aspetto il tuo controllo' : 'Aspetto il primo PDF'}${s.risposte.length ? ` · ${s.risposte.map(x => `«${x.valore}»`).join(', ')}` : ''}`,
      btn = (cls, icona, t, f) => h('button', { type: 'button', class: `btn ${cls}sm`, onclick: f }, ic(icona, 15), t);
    el.replaceChildren(
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px 12px',
            padding: '10px 12px',
            borderRadius: '12px',
            background: 'var(--accent-soft)',
          },
        },
        h('span', { class: 'rc-veglia-ic', style: { display: 'inline-flex', color: 'var(--accent)' } }, ic(stato === 'pausa' ? 'folder' : 'eye', 18)),
        h(
          'div',
          { style: { flex: '1 1 200px', minWidth: 0, display: 'grid', overflowWrap: 'anywhere' } },
          h('b', {}, `Tengo d’occhio «${s.dir.name}»`),
          h('span', { class: 'small rc-veglia-s' }, detto),
        ),
        s.attesa.length && stato === 'attiva' ? btn('primary ', 'eye', `Controlla ${plural(s.attesa.length, 'PDF', 'PDF')}`, () => controllali(V)) : null,
        stato === 'pausa' ? btn('primary ', 'folder', 'Riprendi', () => daCapo(V)) : null,
        btn('', 'x', 'Ferma', () => ferma(r.id).then(() => toast(`Non tengo più d’occhio «${s.dir.name}»`))),
      ),
      s.ultimi.length
        ? h(
            'ul',
            { class: 'muted small rc-veglia-u', style: { margin: '6px 0 0', paddingLeft: '18px', overflowWrap: 'anywhere' } },
            s.ultimi.slice(0, 3).map(u => h('li', {}, `${new Date(u.at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} ${u.testo}`)),
          )
        : '',
    );
    requestAnimationFrame(() => (el.dataset.su = el.isConnected ? 1 : ''));
  };
  ascolta.add(disegna);
  disegna();
  return el;
}
