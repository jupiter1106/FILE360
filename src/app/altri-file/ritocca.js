import { aprine, comeFatto, nuoviMotori, pagineCheServono, preparaPassi, pronto, quante } from './passi.js';
import { daTenere } from './salvate.js';
import { Stato, carica, modal, plural, toast } from '../avvio.js';
import { Flow, docAttivo } from '../documento-attivo.js';
import { Errors } from '../errori.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { Busy, withBusy } from '../lavori.js';
import { nav } from '../navigazione.js';
/* Ricette › ritoccare un passaggio, o aggiungerne uno: si sceglie un PDF, lo si porta fin lì con i passaggi di prima e si
   riapre lo strumento con le scelte della ricetta, come con la matita su un documento. «Metti nella ricetta» torna
   all'editor con le scelte nuove; gli altri passaggi restano quelli salvati. Il documento di prova non è un lavoro: non
   diventa un progetto, si chiude da solo, e torna quello che era aperto.
   La bozza è { r: la ricetta com'è salvata, nome, nomi, l: i passaggi con i loro dati }. */

let ultimo = null; // il PDF usato l'ultima volta, per ritoccare più passaggi di fila

const PAGINE = new Set(['ordina', 'ruota', 'unisci', 'dividi']);
export const siRitocca = p => !!p.tool && p.dati.passo?.fai !== 'viaFiligrana';

// k: il passaggio da ritoccare; null: se ne aggiunge uno in fondo. prima(): si parte davvero (si chiude l'editor)
export function ritocca(bozza, k, prima) {
  const p = k == null ? null : bozza.l[k],
    campo = h('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true, onchange: () => campo.files[0] && via(campo.files[0]) }),
    aperto = Flow.current(),
    via = async file => {
      m.close();
      try {
        if (await apri(bozza, k, file, prima)) ultimo = file;
      } catch (e) {
        Errors.show(e);
      }
    },
    gia = ultimo || (aperto && Flow.fileAperto(aperto.bytes, aperto.name));
  const m = modal(
    [
      h('h3', {}, p ? `Ritocca «${p.label}»` : 'Aggiungi un passaggio'),
      h(
        'p',
        { class: 'muted small', style: { margin: '4px 0 0' } },
        `${p ? 'Lo strumento si riapre con le scelte della ricetta' : 'Apri un PDF, usa gli strumenti che vuoi e mettili nella ricetta'}. Scegli un PDF simile a quelli su cui la userai: serve solo per vedere il risultato, e non cambia.`,
      ),
      campo,
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: '16px' } },
        IS_TOUCH ? null : h('span', { class: 'muted small', style: { marginRight: 'auto' } }, 'Puoi anche trascinarlo qui'),
        gia
          ? h(
              'button',
              { type: 'button', class: 'btn', style: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }, onclick: () => via(gia) },
              `Usa «${gia.name}»`,
            )
          : null,
        h('button', { type: 'button', class: 'btn primary', onclick: () => campo.click() }, ic('file', 16), 'Scegli il PDF'),
      ),
    ],
    { width: 520 },
  );
  const box = campo.closest('.modal');
  for (const t of ['dragover', 'drop'])
    box?.addEventListener(t, e => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      if (t === 'drop' && e.dataTransfer.files[0]) via(e.dataTransfer.files[0]);
    });
}

// un passaggio su f, senza fermarsi alle pagine da ricontrollare (è un documento di prova)
async function fai(p, f, motori) {
  Busy.check();
  Busy.set(0, p.label);
  f.oscurato = null;
  const r = await p.fai(f, motori);
  if (f.oscurato?.daFare) await p.oscura(f);
  if (r.bytes) f.bytes = r.bytes;
}
async function apri(bozza, k, file, prima) {
  const p = k == null ? null : pronto(bozza.l[k]),
    motori = nuoviMotori();
  let base, bytes, come;
  const f = await withBusy(
    'Preparo il documento…',
    async () => {
      try {
        const f = await aprine(file);
        for (const x of bozza.l.slice(0, k ?? undefined)) await fai(pronto(x), f, motori);
        base = f.bytes;
        if (p) {
          const M = await quante(f),
            servono = pagineCheServono(p);
          if (M < servono)
            throw new Error(
              `Per ritoccare «${p.label}» serve un PDF con almeno ${plural(servono, 'pagina', 'pagine')}${k ? ' dopo i passaggi di prima' : ''}: «${f.nome}» ne ha ${M}.`,
            );
          const era = f.bytes;
          await fai(p, f, motori);
          bytes = f.bytes === era ? f.bytes.slice() : f.bytes; // (non serviva: il passaggio c'è lo stesso)
          come = await comeFatto(p, { ...f, bytes: era }, M);
          f.M = M;
        }
        return f;
      } finally {
        motori.chiudi();
      }
    },
    { cancellable: true, onCancel: () => motori.chiudi(), dopo: 300 },
  );
  if (!f) {
    if (withBusy.last && !withBusy.last.cancel) throw withBusy.last;
    return false;
  }
  // il documento aperto si mette da parte, e torna alla fine
  const { S: lasciato, affianco } = docAttivo.S?.ricetta ? docAttivo.S.ricetta.fuori : docAttivo;
  docAttivo.S = docAttivo.affianco = null;
  prima();
  const pieno = k == null ? bozza.l.length : k;
  Flow.push(base, f.nome, null, pieno ? 'Con i passaggi di prima' : 'Originale');
  const S = docAttivo.S;
  S.ricetta = { bozza, k, p, M: f.M, fuori: { S: lasciato, affianco } };
  await S.versions[0].letta;
  docAttivo.skipGuard = true;
  if (!p) {
    nav('documento');
    setTimeout(() => toast('Scegli uno strumento e applicalo: poi «Metti nella ricetta»'), 900);
    return true;
  }
  Flow.push(bytes, f.nome, p.tool, p.label, come);
  const v = Flow.current();
  v.daRicetta = true;
  S.ricetta.v = v;
  S.ricetta.zone = zone(come.stato, p);
  await v.letta;
  (await carica('Passaggi')).Passaggi.cambia(v);
  return true;
}

/* ---------- dallo strumento all'editor ---------- */
// le zone di Oscura che non vengono dai tipi di dati: se non si toccano, restano quelle della ricetta e non quelle di prova
const zone = (stato, { tipo }) =>
  tipo === 'oscura' && stato
    ? JSON.stringify(JSON.parse(stato.state).aree.map(l => l.filter(b => !b.cat).map(b => [b.t || '', ...[b.x, b.y, b.w, b.h].map(Math.round)])))
    : null;
function conZone({ p, M, zone: prima }, nuovo) {
  if (p.tipo !== 'oscura' || nuovo.tipo !== 'oscura') return nuovo;
  const era = p.dati,
    { dati } = nuovo;
  // non si sono toccate
  if (zone({ state: JSON.stringify({ aree: dati.aree }) }, nuovo) === prima) return { ...nuovo, dati: { ...dati, aree: era.aree, parole: era.parole } };
  // sulle pagine che il documento di prova non aveva restano tutte; sulle altre, le parole che lì non c'erano
  const viste = new Set(
      JSON.parse(prima)
        .flat()
        .map(([t]) => t),
    ),
    aree = Array.from({ length: Math.max(dati.aree.length, era.aree.length) }, (_, i) => [
      ...(dati.aree[i] || []),
      ...(era.aree[i] || []).filter(b => i >= M || (b.t && !viste.has(b.t))),
    ]);
  return { ...nuovo, dati: { ...dati, aree, parole: [...new Set([...dati.parole, ...era.parole.filter(t => !viste.has(t))])] } };
}
// pagine rimesse com'erano: «le pari» restano le pari, e non quelle di questo documento
async function stesse(era, v) {
  if (!PAGINE.has(era.tool) || !PAGINE.has(v.tool)) return false;
  const { Passaggi } = await carica('Passaggi'),
    [a, b] = await Promise.all([era, v].map(x => Passaggi.cosaCambia(x)));
  return !a.era.includes(null) && JSON.stringify([a.era, a.giri]) === JSON.stringify([b.era, b.giri]);
}
// si torna all'editor. metti: con ciò che si è fatto qui; no: com'era
export async function torna(metti) {
  const { ricetta } = docAttivo.S || {};
  if (!ricetta) return;
  const { k, p } = ricetta,
    { bozza } = ricetta;
  let { l } = bozza,
    fuori = '';
  if (metti) {
    if (Stato.strumento && Flow.dirty() && !(await Flow.applyPending(null))) return;
    const pila = Flow.pila().slice(1),
      fatti = pila.filter(v => !v.daRicetta),
      { si, no } = (await withBusy('Guardo i passaggi…', () => preparaPassi([null, ...fatti]), { dopo: 300 })) || { si: [], no: [] },
      primo = pila[0],
      uguale = p && primo && !primo.daRicetta && (await stesse(ricetta.v, primo)),
      nuovi = pila.flatMap(v => {
        if (v.daRicetta || (v === primo && uguale)) return [l[k]];
        const s = si.find(x => x.di === v);
        if (s) return [daTenere(v === primo && p ? conZone(ricetta, s) : s)];
        // il passaggio ritoccato non si può ripetere: resta com'era
        return v === primo && p ? [l[k]] : [];
      });
    if (!p && !nuovi.length && !no.length) return toast('Non c’è ancora nessun passaggio: scegli uno strumento e applicalo', 'error');
    if (no.length) fuori = `Fuori dalla ricetta: ${no.map(x => `${x.label} (${x.perche})`).join('; ')}`;
    if (!p && !nuovi.length) return toast(fuori, 'error');
    l = k == null ? [...l, ...nuovi] : [...l.slice(0, k), ...nuovi, ...l.slice(k + 1)];
    if (!l.length) return toast('È l’unico passaggio: una ricetta ne ha almeno uno', 'error');
  }
  const { S, affianco } = ricetta.fuori;
  Flow.close();
  Object.assign(docAttivo, { S, affianco });
  docAttivo.skipGuard = true;
  nav('ricette');
  // la pagina delle ricette, poi la finestra con la bozza
  for (let i = 0; i < 200 && !document.querySelector('.rc .rc-list')?.isConnected; i++) await new Promise(r => setTimeout(r, 30));
  (await carica('editorFatti')).editorFatti(bozza.r, { ...bozza, l });
  if (fuori) toast(fuori, 'error'); // (dopo: una finestra che si apre porta via gli avvisi)
}
