import { leggiDati } from './dati.js';
import { FOTO, fotoInPdf } from './foto.js';
import { mancaNelNome, nomiDeiFile } from './nomi.js';
import { passiCon, primaDiPartire } from './parole.js';
import { aprine, nuoviMotori } from './passi.js';
import { chiediQuale, chiediRegole, tipoDetto } from './regole.js';
import { Store } from '../archivio.js';
import { carica, plural, toast, toastActions } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { Busy, Jobs, withBusy } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { Activity, Ricette } from '../ricette-cloud-attivita.js';
/* Ricette › una cartella tenuta d'occhio: finché file360 è aperto, ogni PDF nuovo si lavora con la ricetta (una per tutti, o quella del
   suo tipo di documento: regole.js) e il risultato si salva
   lì accanto, con il nome che la ricetta dà ai file. Gli originali non si toccano e niente si sovrascrive. Si lavora un file alla
   volta e solo quando non si sta facendo altro; con Oscura i file aspettano, e si parte solo quando chi lavora li guarda.
   Chrome ed Edge sul computer (gli altri non fanno scrivere in una cartella). In «ripresa», chiave veglia:<id della ricetta>:
   { dir, visti: i nomi già visti, usciti: i nomi scritti qui, risposte, attesa: i nomi che aspettano la persona, fatti, ultimi,
     regole: [[tipo, id della ricetta]] o null, altri: la ricetta degli altri tipi o '', altre: { id: risposte } delle altre ricette,
     con: { nome: id della ricetta } e tipi: { nome: tipo } di quelli che aspettano, foto: anche le immagini } */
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
async function fileDi(dir, foto = true) {
  const l = new Map();
  for await (const [nome, x] of dir.entries())
    if (x.kind === 'file' && !/^[.~]/.test(nome) && (/\.pdf$/i.test(nome) || (foto && FOTO.test(nome)))) l.set(nome, x);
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

/* ---------- le ricette della cartella ---------- */
const usate = s => [...new Set([...s.regole.map(x => x[1]), s.altri])].filter(Boolean),
  ricetteDi = V => (V.s.regole ? usate(V.s) : [V.r.id]),
  risposteA = (V, id) => (id === V.r.id ? V.s.risposte : V.s.altre?.[id]) || [];
// le ricette possono essere cambiate, o tolte. → false: ci si è fermati
async function comeAdesso(V) {
  const R = await Ricette.corpo();
  if (!R.get(V.r.id)) return (await ferma(V.r.id), false);
  V.r = R.get(V.r.id);
  for (const id of ricetteDi(V)) {
    const r = R.get(id);
    if (!r) return (inPausa(V, 'una delle sue ricette non c’è più: cambia le regole'), false);
    if (V.sa.get(id)?.upd === r.upd && V.sa.has(id)) continue;
    const { passi, fuori } = await passiCon(r, risposteA(V, id));
    if (fuori.length) return (inPausa(V, `«${r.name}»: ${fuori[0]}`), false);
    V.sa.set(id, { r, upd: r.upd, guarda: passi.some(p => p.oscura) });
  }
  return true;
}

/* ---------- un file ---------- */
const nonAperto = e => new Error(e.name === 'PasswordException' ? 'è protetto da una password' : 'non si riesce ad aprire');
// «fattura», «contratto»…, o '' se non si riconosce
const tipoDi = (bytes, motori) =>
  leggiDati(bytes, motori).then(
    d => d.famiglia || '',
    () => '',
  );
// ric: la ricetta, se l'ha scelta la persona. → true: aspetta la persona
async function lavora(V, nome, file, ric = null) {
  const motori = nuoviMotori(),
    t0 = Date.now(),
    { s } = V,
    foto = FOTO.test(nome);
  let titolo = `Cartella «${s.dir.name}»`;
  Busy.cancelled = false; // (un «Annulla» di prima)
  try {
    // con una password la finestra che la chiede spunterebbe da sola
    const pdf = foto ? await fotoInPdf(file, motori) : file;
    await pdfDocument({ data: new Uint8Array(await pdf.arrayBuffer()) }).promise.then(
      d => d.destroy(),
      e => {
        throw nonAperto(e);
      },
    );
    const f = await aprine(pdf),
      prima = f.bytes,
      tipo = s.regole ? await tipoDi(prima, motori) : '',
      id = ric || (s.regole ? s.regole.find(x => x[0] === tipo)?.[1] || s.altri : V.r.id);
    f.foto = foto;
    // non si sa con quale, o c'è Oscura: la persona
    if (!id || (!ric && V.sa.get(id).guarda)) {
      (((s.con ||= {})[nome] = id), ((s.tipi ||= {})[nome] = tipo));
      s.attesa.push(nome);
      return true;
    }
    const r = V.sa.get(id)?.r || (await Ricette.corpo()).get(id);
    titolo = `Ricetta «${r.name}» nella cartella «${s.dir.name}»`;
    const { passi, nomi } = await passiCon(r, risposteA(V, id)),
      detto = `«${nome}»${s.regole && tipo ? ` (${tipoDetto(tipo).toLowerCase()})` : ''}`;
    for (const p of passi) {
      const x = await p.fai(f, motori);
      if (x.bytes && x.bytes !== f.bytes) {
        f.bytes = x.bytes;
        f.fatti.push(p.label);
      }
      while (!ric && !libero()) await attesa(500); // si sta facendo altro: dopo
      if (V.stato !== 'attiva') return;
    }
    if (f.bytes === prima && !foto) return scritto(V, `${detto}: niente da cambiare`);
    const [come] = await nomiDeiFile([f], nomi, { ricetta: r.name, da: s.fatti, motori }),
      n = await accanto(V, come.nome, f.bytes);
    s.fatti++;
    V.nuovi++;
    scritto(V, `${detto} → «${n}»${come.manca.length ? ` (${mancaNelNome(come.manca)})` : ''}`);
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
// quelli nuovi e fermi: un file che si sta ancora copiando cambia peso fra una lettura e l'altra
async function giro(V) {
  const { s } = V,
    l = await fileDi(s.dir, s.foto !== false);
  if (!(await comeAdesso(V))) return;
  // una cartella di prima che si guardassero le foto: quelle che ci sono già restano come sono
  if (s.foto == null) {
    s.foto = V.cambiato = true;
    s.visti.push(...[...l.keys()].filter(n => FOTO.test(n) && !s.visti.includes(n)));
  }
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
    V.adesso = nome;
    cambiata();
    try {
      // quando tutto passa dal controllo non serve aprire il file adesso
      if (!s.regole && V.sa.get(V.r.id).guarda) (s.attesa.push(nome), V.aspettano++);
      else if (await lavora(V, nome, f)) V.aspettano++;
    } catch {
      break; // annullato per un altro lavoro: si riprova al prossimo giro
    } finally {
      V.adesso = '';
    }
    if (V.stato !== 'attiva') return;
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
  if (V.aspettano)
    toastActions(
      `${plural(s.attesa.length, 'file aspetta', 'file aspettano')} ${senzaRicetta(V).length ? 'che tu scelga la ricetta' : 'il tuo controllo'} ${dove}`,
      [[senzaRicetta(V).length ? 'Scegli' : 'Controlla', () => controllali(V)]],
      12000,
      'eye',
    );
  else if (V.nuovi) toast(`${plural(V.nuovi, 'PDF pronto', 'PDF pronti')} ${dove}${V.male ? `, ${plural(V.male, 'non riuscito', 'non riusciti')}` : ''}`);
  else if (V.male) toast(`${s.ultimi[0].testo} (${dove})`, 'error');
  V.nuovi = V.male = V.aspettano = 0;
}
// quelli che aspettano perché non si sa con quale ricetta
const senzaRicetta = V => (V.s.regole ? V.s.attesa.filter(n => !V.s.con?.[n]) : []);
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
const nuova = (r, s) => {
  const V = {
    r,
    s,
    stato: '',
    sa: new Map(), // id → la ricetta com'è adesso (comeAdesso)
    pesi: new Map(),
    spariti: new Set(),
    nuovi: 0,
    male: 0,
    aspettano: 0,
    adesso: '',
    cambiato: false,
    scrivo: false,
  };
  aperte.set(r.id, V);
  return V;
};

/* ---------- quelli che aspettano: si sceglie la ricetta, o li si guarda prima di oscurarli; si salvano accanto ---------- */
async function controllali(V) {
  const { s } = V;
  if (!s.attesa.length) return;
  const via = nomi => (s.attesa = s.attesa.filter(n => !nomi.includes(n))),
    scrivendo = async f => {
      V.scrivo = true;
      try {
        return await f();
      } finally {
        V.scrivo = false;
      }
    };
  try {
    const l = await fileDi(s.dir),
      senza = senzaRicetta(V).filter(n => l.has(n));
    if (senza.length) {
      const scelte = await chiediQuale(senza.map(nome => ({ nome, tipo: tipoDetto(s.tipi?.[nome]) })));
      if (!scelte) return;
      const R = await Ricette.corpo(),
        subito = [];
      for (const [nome, id] of Object.entries(scelte)) {
        if (!id) {
          via([nome]);
          scritto(V, `«${nome}»: lasciato com’è`);
          continue;
        }
        if (id !== V.r.id && !s.altre?.[id]) {
          const x = await primaDiPartire(R.get(id), { nota: 'Vale per tutti i file della cartella, finché non fermi la ricetta.' });
          if (!x) return;
          (s.altre ||= {})[id] = x.risposte;
        }
        (s.con ||= {})[nome] = id;
        if (!(await passiCon(R.get(id), risposteA(V, id))).passi.some(p => p.oscura)) subito.push(nome);
      }
      if (subito.length)
        await scrivendo(() =>
          withBusy(`Lavoro ${plural(subito.length, 'file', 'file')}…`, async () => {
            for (const [i, nome] of subito.entries()) {
              Busy.set(i / subito.length, `«${nome}»`);
              await lavora(V, nome, await l.get(nome).getFile(), s.con[nome]);
              via([nome]);
            }
          }),
        );
      await tieni(V);
      cambiata();
      if (V.nuovi || V.male) avvisa(V);
    }
    // quelli con Oscura, una ricetta alla volta
    const daVedere = s.attesa.filter(n => l.has(n) && (!s.regole || s.con?.[n]));
    for (const id of new Set(daVedere.map(n => s.con?.[n] || V.r.id))) {
      const nomi = daVedere.filter(n => (s.con?.[n] || V.r.id) === id).slice(0, 20),
        r = (await Ricette.corpo()).get(id);
      if (!r) throw new Error('La ricetta di questi file non c’è più: con «Cambia» ne scegli un’altra.');
      const file = [],
        motori = nuoviMotori();
      try {
        for (const n of nomi) {
          const f = await l.get(n).getFile();
          file.push(FOTO.test(n) ? await withBusy('Trasformo le foto in PDF…', () => fotoInPdf(f, motori)) : f);
        }
      } finally {
        motori.chiudi();
      }
      if (file.some(f => !f)) return;
      const { passi, nomi: come } = await passiCon(r, risposteA(V, id)),
        { rifaiSu } = await carica('rifaiSu'),
        fatti = await rifaiSu(file, Object.assign(passi, { ricetta: r.name, nomi: come, da: s.fatti }), {
          scrivi: outs =>
            scrivendo(async () => {
              for (const o of outs) o.name = await accanto(V, o.name, o.bytes);
              return `Salvati nella cartella «${s.dir.name}», accanto agli originali.`;
            }),
        });
      if (!fatti) return;
      via(nomi);
      s.fatti += fatti.length;
      scritto(V, `${plural(fatti.length, 'PDF controllato', 'PDF controllati')}: ${fatti.map(o => `«${o.name}»`).join(', ')}`);
      await tieni(V);
      cambiata();
    }
  } catch (e) {
    if (!e?.cancel) Errors.show(e);
  }
}

/* ---------- si comincia ---------- */
// le scelte della finestra in quello che si tiene
const conScelte = (s, r, x) => {
  const { [r.id]: mie = s.risposte || [], ...altre } = x.risposte;
  return Object.assign(s, { regole: x.regole, altri: x.altri, foto: x.foto, risposte: mie, altre });
};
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
    const gia = [...(await fileDi(dir)).keys()],
      immagini = gia.filter(n => FOTO.test(n)).length,
      x = await chiediRegole(r, dir, { gia: gia.length - immagini, foto: immagini });
    if (!x) return;
    const s = conScelte({ dir, visti: x.anche ? [] : gia, usciti: [], attesa: [], fatti: 0, ultimi: [] }, r, x);
    await ferma(r.id);
    await Store.put('ripresa', s, chiave(r.id));
    Store.persist();
    segna(r.id, true);
    await parti(nuova(r, s));
    ridisegna();
    toast(`Tengo d’occhio «${dir.name}»: metti lì ${s.foto ? 'PDF e foto' : 'i PDF'}, al resto penso io`);
  } catch (e) {
    if (e.name !== 'AbortError') Errors.show(e);
  }
}
// le regole di una cartella già tenuta d'occhio. Quelli che aspettavano si riguardano con le regole nuove
async function cambia(V) {
  try {
    const x = await chiediRegole(V.r, V.s.dir, { s: V.s });
    if (!x || V.stato === 'via') return;
    const { s } = V,
      fotoNuove = x.foto && s.foto === false;
    conScelte(s, V.r, x);
    V.sa.clear();
    s.visti = s.visti.filter(n => !s.attesa.includes(n));
    s.attesa = [];
    s.con = s.tipi = null;
    if (fotoNuove) for (const n of (await fileDi(s.dir)).keys()) if (FOTO.test(n) && !s.visti.includes(n)) s.visti.push(n);
    await tieni(V);
    if (V.stato === 'pausa') await daCapo(V);
    else V.sveglia?.();
    cambiata();
    toast('Regole salvate: valgono dal prossimo file');
  } catch (e) {
    Errors.show(e);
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
      const V = nuova(r, s);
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
  // come si dividono i documenti: lo dicono i nomi delle ricette di adesso
  let nomi = {};
  const regoleDette = s =>
    [
      ...s.regole.map(([tipo, id]) => `${tipoDetto(tipo)}: «${nomi[id] || 'ricetta tolta'}»`),
      `Altri documenti: ${s.altri ? `«${nomi[s.altri] || 'ricetta tolta'}»` : 'aspettano te'}`,
    ].join(' · ');
  Ricette.corpo().then(R => {
    nomi = Object.fromEntries(R.list().map(x => [x.id, x.name]));
    disegna();
  });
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
              : `${s.fatti ? plural(s.fatti, 'PDF fatto', 'PDF fatti') : s.attesa.length ? (senzaRicetta(V).length ? 'Aspetto che tu scelga' : 'Aspetto il tuo controllo') : 'Aspetto il primo PDF'}${s.risposte.length ? ` · ${s.risposte.map(x => `«${x.valore}»`).join(', ')}` : ''}`,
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
          s.regole ? h('span', { class: 'small rc-veglia-r' }, regoleDette(s)) : null,
        ),
        s.attesa.length && stato === 'attiva'
          ? btn('primary ', 'eye', `${senzaRicetta(V).length ? 'Scegli per' : 'Controlla'} ${plural(s.attesa.length, 'file', 'file')}`, () => controllali(V))
          : null,
        stato === 'pausa' ? btn('primary ', 'folder', 'Riprendi', () => daCapo(V)) : null,
        stato === 'altrove' ? null : btn('', 'settings', 'Cambia', () => cambia(V)),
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
