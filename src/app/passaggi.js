import { Scelte, pdfWithPages } from './attrezzi-pdf.js';
import { Moduli, Stato, carica, download, fmtSize, modal, plural, stampa, stripExt, toast } from './avvio.js';
import { Flow, Preview, changed, docAttivo } from './documento-attivo.js';
import { h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { handoff } from './navigazione.js';
import { confronta, cosaCambia } from './passaggi/confronto.js';
import { ricontrolla } from './passaggi/ricontrolla.js';
import { rifatto, siRifa } from './passaggi/rifatti.js';
import { metti, paginePortate, portaStato, rimetti } from './passaggi/stati.js';
import { DI_PAGINE, mappaPagine, unisci } from './passaggi/unione.js';
import { fermaVicini, lasciaVicini, preparaVicini, teleDi } from './passaggi/vicini.js';
import { Ricette } from './ricette-cloud-attivita.js';
/* =====================================================================
   I passaggi del documento (fase 5 della fusione degli strumenti).
   Ogni modifica applicata è un gradino: ci si torna, se ne toglie uno in mezzo o lo si cambia, e quelli dopo restano.
   Togliere un gradino in mezzo vuol dire rifare quelli dopo su una base diversa. Numeri, filigrana, compressione e PDF/A si
   rifanno da capo con le stesse scelte (v.passo), e così Impagina e Oscura (passaggi/rifatti.js); per gli altri si riportano i cambiamenti nel lavoro già fatto
   (passaggi/unione.js). Dove due passaggi hanno toccato la stessa cosa lo si dice e si sceglie.
   I gradini di prima non si perdono: restano fra le versioni, e «Annulla» li rimette.
   ===================================================================== */
const S = () => docAttivo.S;
const spazio = () => carica('SpazioLavoro').then(m => m.SpazioLavoro);
const quali = l => (l.length > 6 ? plural(l.length, 'pagina', 'pagine') : (l.length === 1 ? 'pagina ' : 'pagine ') + l.join(', '));

// per ogni pagina di «dopo», quale pagina di «prima» è. Uno strumento che lavora dentro le pagine le lascia dove sono: se il
// numero è lo stesso non serve aprire i due documenti
async function mappa(prima, dopo, letti) {
  if (prima === dopo || !DI_PAGINE.has(dopo.tool)) {
    const [a, b] = await Promise.all([prima, dopo].map(async v => (await v.letta, v.pages)));
    if (a && a === b) return Array.from({ length: a }, (_, i) => i);
  }
  return mappaPagine(prima.bytes, dopo.bytes, dopo.tool, letti);
}
// per ogni pagina di «prima», dov'è finita (la prima volta) in «dopo»
async function finita(prima, dopo, letti) {
  const m = await mappa(prima, dopo, letti);
  return b => {
    const i = m.indexOf(b);
    return i < 0 ? null : i;
  };
}

// numeri e filigrana su pagine scelte: le stesse pagine, dove sono adesso. null: non ce n'è più nessuna
function scelteOra(passo, corr) {
  const o = passo.opz,
    campo = o && ('rangeText' in o ? o.range === 'range' && 'rangeText' : o.pages === 'range' && 'range');
  if (!campo) return passo;
  const l = paginePortate(o[campo], corr);
  return l ? { ...passo, opz: { ...o, [campo]: l } } : null;
}

// lo stesso passaggio con altri byte (le pagine rimesse com'è il documento)
function rimpiazza(v, bytes, stato) {
  const n = { ...v, bytes, stato, testo: null, conv: null };
  S().versions[S().versions.indexOf(v)] = n;
  if (S().cima === v) S().cima = n;
  n.letta = Flow.countPages(bytes, n).then(k => {
    n.pages = k;
    changed();
  });
  changed();
  return n;
}

/* rifà la pila saltando i passaggi in «via», oppure con «nuovo» al posto di «vecchio».
   → { base, fatte: [{ di, bytes, passo, stato }], conflitti: [{ di, pagine, tutto }] } */
async function rifai(l, { via = new Set(), vecchio = null, nuovo = null }) {
  const { Comandi } = await carica('Comandi');
  const k = vecchio ? l.indexOf(vecchio) : l.findIndex(v => via.has(v)),
    base = nuovo || l[k - 1],
    fatte = [],
    conflitti = [],
    letti = new Map();
  let nostro = base.bytes,
    prima = l[vecchio ? k : k - 1],
    corr;
  if (vecchio) {
    const dov = await finita(l[k - 1], prima, letti),
      m = await mappa(l[k - 1], nuovo, letti),
      stesse = m.includes(null) ? await mappaPagine(prima.bytes, nostro, 'ordina', letti) : [];
    // una pagina duplicata: la prima copia porta avanti i passaggi dopo, le altre sono pagine nuove
    corr = m.map((b, i) => (b == null ? stesse[i] : dov(b))).map((b, i, l) => (l.indexOf(b) < i ? null : b));
  } else corr = await mappa(prima, prima);
  for (let j = vecchio ? k + 1 : k; j < l.length; j++) {
    const v = l[j];
    Busy.set((j - k) / (l.length - k), v.label);
    if (via.has(v)) {
      const dov = await finita(prima, v, letti);
      corr = corr.map(b => (b == null ? null : dov(b)));
    } else if (v.passo) {
      const passo = scelteOra(v.passo, corr),
        r = passo && (await Comandi.rifai(nostro, passo));
      if (r?.bytes) fatte.push({ di: v, bytes: (nostro = r.bytes), passo });
    } else {
      // com'era lo strumento, sulle pagine di adesso: con la matita si riapre così
      const stato = await portaStato(v, corr, { prima: prima.bytes, adesso: nostro, letti }),
        // Impagina e Oscura si rifanno da capo; le pagine che si dovevano ancora ricontrollare restano da ricontrollare
        n = stato && siRifa(v) && (await rifatto({ v, stato, prima, nostro, corr, letti }));
      if (n) {
        const controlla = [...new Set([...(n.controlla || []), ...n.corr.flatMap((b, i) => (v.controlla?.includes(b + 1) ? [i + 1] : []))])].sort(
          (a, b) => a - b,
        );
        if (n.bytes) fatte.push({ di: v, bytes: (nostro = n.bytes), passo: null, stato: n.stato, controlla, avviso: n.avviso });
        corr = n.corr;
        prima = v;
        continue;
      }
      const r = await unisci({ prima: prima.bytes, nostro, loro: v.bytes, corr, tool: v.tool, letti });
      if (r.conflitti.length) conflitti.push({ di: v, pagine: r.conflitti, tutto: r.tutto });
      if (r.tutto) return { base, fatte, conflitti };
      fatte.push({ di: v, bytes: (nostro = r.bytes), passo: null, stato });
      corr = r.corr;
    }
    prima = v;
  }
  return { base, fatte, conflitti };
}

// due passaggi hanno toccato la stessa cosa: 'tutti' toglie anche quello dopo, 'dove' solo dove si può, null lascia com'è
function chiedi(nome, c, cambiato) {
  return new Promise(res => {
    const riga = (icona, t, d, r) =>
      h(
        'button',
        {
          type: 'button',
          class: 'pm-a',
          style: { height: 'auto', padding: '10px 12px', textAlign: 'left' },
          onclick: () => (res(r), m.close()),
        },
        ic(icona, 18),
        h('span', { style: { display: 'grid', whiteSpace: 'normal' } }, h('b', {}, t), h('span', { class: 'muted small' }, d)),
      );
    const dove = c.tutto ? 'le stesse pagine' : `lo stesso punto (${quali(c.pagine)})`;
    const m = modal(
      [
        h('h3', {}, 'Due passaggi sullo stesso punto'),
        h('p', { class: 'muted small', style: { margin: '4px 0 14px' } }, `«${c.di.label}», fatto dopo, ha cambiato ${dove} di «${nome}».`),
        h(
          'div',
          { class: 'pm-list' },
          c.tutto
            ? null
            : riga(
                'check',
                cambiato ? 'Cambialo dove si può' : 'Toglilo dove si può',
                `${quali(c.pagine).replace(/^p/, 'P')}: ${c.pagine.length === 1 ? 'resta' : 'restano'} come ora; le altre si aggiornano.`,
                'dove',
              ),
          riga('trash', cambiato ? `Cambia questo e togli «${c.di.label}»` : 'Togli tutti e due', `Se ne va anche «${c.di.label}».`, 'tutti'),
          riga('undo', 'Lascia com’è', 'Il documento non cambia.', null),
        ),
      ],
      { width: 460, onClose: () => res(null) },
    );
  });
}

/* chi si ferma sulla × di solito sta per premerla: intanto si prepara il documento senza quel passaggio. Solo se è un lavoro
   breve (documento leggero, niente da comprimere); vale finché la pila resta quella */
let pronto = null;
const vale = (l, via) => pronto && via.size === 1 && via.has(pronto.v) && pronto.l.length === l.length && pronto.l.every((x, i) => x === l[i]);
function anticipa(v) {
  const l = Flow.pila(),
    k = l.indexOf(v),
    via = new Set([v]);
  if (k < 1 || alLavoro || vale(l, via) || S().rifare) return;
  if (l.some(x => x.bytes.length > 3e6) || l.slice(k + 1).some(x => ['comprimi', 'pdfa'].includes(x.passo?.fai) || x.tool === 'oscura')) return;
  const p = (pronto = { v, l, r: rifai(l, { via }).catch(() => null) });
  setTimeout(() => pronto === p && (pronto = null), 20000);
}
let alLavoro = false; // la finestra d'attesa si vede solo se serve: intanto un secondo clic non conta
// rifà e mette nella pila; true se è andata, false se si è scelto di lasciare com'era
async function applica(l, nome, opz) {
  const via = new Set(opz.via),
    accettati = new Set();
  let r;
  if (alLavoro) return null;
  for (;;) {
    alLavoro = true;
    r = await withBusy(
      opz.nuovo ? 'Rifaccio i passaggi dopo…' : 'Tolgo il passaggio…',
      async () => (!opz.nuovo && vale(l, via) && (await pronto.r)) || rifai(l, { ...opz, via }),
      { dopo: 300 },
    );
    alLavoro = false;
    pronto = null;
    if (!r) return null;
    const c = r.conflitti.find(x => !accettati.has(x.di));
    if (!c) break;
    const s = await chiedi(nome, c, !!opz.nuovo);
    if (!s) return null;
    if (s === 'tutti') via.add(c.di);
    else accettati.add(c.di);
  }
  const s = S(),
    qui = Flow.current(),
    nuove = new Map();
  s.cur = s.versions.indexOf(r.base);
  s.cima = r.base;
  for (const x of r.fatte) {
    Flow.push(x.bytes, x.di.name, x.di.tool, x.di.label, { passo: x.passo, stato: x.stato, comando: x.di.comando });
    if (x.controlla?.length) Flow.current().controlla = x.controlla;
    nuove.set(x.di, Flow.current());
  }
  // chi stava guardando un passaggio in mezzo ci resta
  const i = l.indexOf(qui),
    dove = i < 0 ? null : l.slice(0, i + 1).findLast(v => nuove.has(v) || (v !== qui && s.versions.includes(v) && l.indexOf(v) < l.indexOf(r.fatte[0]?.di)));
  if (dove && !opz.nuovo) s.cur = s.versions.indexOf(nuove.get(dove) || dove);
  changed();
  const persi = l.filter(v => l.indexOf(v) > l.indexOf(opz.vecchio || opz.via[0]) && !nuove.has(v) && !via.has(v));
  return {
    via,
    persi,
    tolti: [...via].filter(v => !opz.via?.includes(v)),
    controllare: [...nuove.values()].filter(v => v.controlla),
    avviso: r.fatte.map(x => x.avviso).find(Boolean),
  };
}
// nella riga dei passaggi, quando lo strumento o Visualizza ha finito di ridisegnarsi
const dillo = (testo, azioni, fra, icona) => setTimeout(async () => S() && (await spazio()).annuncia(testo, azioni, 9000, icona), fra);
function avvisa(testo, r, cima, cur, indietro = 'Rimettilo') {
  const extra = [
    r.tolti.length ? `Tolto anche ${r.tolti.map(v => `«${v.label}»`).join(', ')}` : '',
    r.persi.length ? `${r.persi.map(v => `«${v.label}»`).join(', ')} non serviva più` : '',
    r.controllare?.length ? `Oscurate di nuovo ${quali(r.controllare.flatMap(v => v.controlla))}: ricontrollale` : '',
  ].filter(Boolean);
  // un dato oscurato si legge ancora: si mostra subito
  if (r.avviso && r.controllare?.length) setTimeout(() => guardaOscurate(r.controllare[0], r.avviso), 400);
  const annulla = async () => {
    if (!S()?.versions.includes(cima)) return;
    Flow.mettiSu(cima);
    S().cur = S().versions.indexOf(S().versions.includes(cur) ? cur : cima);
    changed();
    (await spazio()).ridisegna();
  };
  dillo(
    [testo, ...extra].join('. '),
    [r.controllare?.length ? { t: 'Ricontrolla', f: () => guardaOscurate(r.controllare[0]) } : null, { t: indietro, f: annulla }].filter(Boolean),
    60,
  );
}
const guardaOscurate = (v, avviso) =>
  ricontrolla(
    v,
    n => {
      cambia(v);
      Scelte.metti([n], v.pages);
    },
    avviso,
  );
const prontoAFare = async () => !!S() && (!(Stato.strumento && Flow.dirty()) || (await Flow.applyPending(null)));

/* toglie un passaggio, anche in mezzo: quelli dopo restano */
async function togli(v) {
  if (!(await prontoAFare())) return;
  const l = Flow.pila(),
    cima = S().cima,
    cur = Flow.current();
  if (l.indexOf(v) < 1) return;
  const dopo = l.slice(l.indexOf(v) + 1),
    r = await applica(l, v.label, { via: [v] });
  if (!r) return;
  (await spazio()).ridisegna();
  const oscurato = dopo.some(x => x.tool === 'oscura' && !r.tolti.includes(x)) && ['ordina', 'unisci', 'dividi'].includes(v.tool);
  avvisa(`Tolto «${v.label}»` + (oscurato ? '. Se sono tornate delle pagine, controllale: non sono oscurate' : ''), r, cima, cur);
}

/* riapre lo strumento com'era quando il passaggio è stato fatto: applicando si rifanno anche quelli dopo */
// le pagine com'erano dopo quel passaggio, per riaprire «Pagine» così: si ricava dal documento, chiunque l'abbia fatto (tasto
// destro, comandi, «Pagine»). Quelle aggiunte da un altro file si prendono dal risultato
async function pagineCom(v) {
  const { era, giri } = await cosaCambia(v),
    nuove = era.flatMap((da, i) => (da == null ? [i] : [])),
    nome = /^Pagina bianca/.test(v.label) ? 'Pagina bianca' : /^Aggiunto /.test(v.label) ? v.label.replace(/^Aggiunto «?|»$/g, '') : 'Pagine aggiunte';
  return {
    state: JSON.stringify(era.map((da, i) => (da == null ? [nuove.indexOf(i), null, 0, 1] : [da - 1, null, giri[i]]))),
    vivo: nuove.length ? new File([await pdfWithPages(v.bytes, nuove)], stripExt(nome) + '.pdf', { type: 'application/pdf' }) : null,
  };
}
async function cambia(v) {
  if (!(await prontoAFare())) return;
  const l = Flow.pila(),
    k = l.indexOf(v);
  if (k < 1 || !Flow.siCambia(v)) return;
  const dopo = l.slice(k + 1),
    stato = v.stato || (DI_PAGINE.has(v.tool) ? await pagineCom(v).catch(() => null) : null);
  // fatto quando le pagine erano girate in un altro modo: lo strumento si riapre con le pagine messe così
  const bytes = stato?.vista && (await metti(v.padre.testo && v.tool !== 'moduli' ? v.padre.testo : v.padre.bytes, stato.vista));
  Flow.riapri(v, dopo, stato, bytes);
  handoff(v.tool, Flow.sessionFiles(v.tool));
  dillo(
    `${stato || v.passo ? `Cambi «${v.label}»: ritocca` : `«${v.label}» si rifà da capo: scegli`} e applica${dopo.length ? `, rifaccio io ${dopo.length === 1 ? 'il passaggio dopo' : `i ${dopo.length} passaggi dopo`}` : ''}`,
    [{ t: 'Lascia com’era', f: lascia }],
    350,
    'edit',
  );
}
async function lascia() {
  if (!S()?.rifare) return;
  Flow.mettiSu(S().cima);
  Flow.markClean();
  changed();
  (await spazio()).ridisegna();
}
// dopo «Applica» su un passaggio che si stava cambiando (chiamata da chi usa la versione nuova)
async function riporta() {
  const { di, dopo, vista } = S().riportare,
    l = [];
  let { nuovo } = S().riportare;
  S().riportare = null;
  // lo strumento ha lavorato con le pagine messe come allora: tornano com'è il documento adesso
  if (vista) nuovo = rimpiazza(nuovo, await rimetti(nuovo.bytes, vista, nuovo.padre.bytes), nuovo.stato && { ...nuovo.stato, vista });
  for (let v = dopo.at(-1) || di; v; v = v.padre) l.unshift(v);
  const cima = l.at(-1);
  if (dopo.length) {
    const r = await applica(l, di.label, { vecchio: di, nuovo });
    if (!r) {
      Flow.mettiSu(cima);
      changed();
      toast('Lasciato com’era');
      return true;
    }
    avvisa(`Cambiato «${di.label}»`, r, cima, cima, 'Com’era prima');
  } else avvisa(`Cambiato «${di.label}»`, { tolti: [], persi: [] }, cima, cima, 'Com’era prima');
  return true;
}

/* ---------- l'elenco, con quello che si può fare su ognuno ---------- */
// i passaggi che una ricetta sa ripetere
const RICETTA = {
  comprimi: ['compress', { mode: 'media' }],
  ocr: ['ocr', {}],
  pdfa: ['pdfa', { part: 1 }],
  numeri: ['numbers', {}],
  impagina: ['a4', {}],
};
const nomeDi = v => (S().versions[0] === v ? v.name : `${stripExt(v.name)}-v${Flow.numero(v)}.pdf`);
async function elenco() {
  await Ricette.corpo().catch(() => {});
  if (!S()) return;
  const R = Moduli.RicetteCorpo,
    l = Flow.pila(),
    qui = Flow.current(),
    altre = S().versions.filter(v => !l.includes(v));
  let m;
  const bt = (icona, t, f) =>
    h('button', { type: 'button', class: 'icon-btn', title: t, 'aria-label': t, style: { width: '40px', minWidth: 0 }, onclick: f }, ic(icona, 16));
  const poi = f => () => (m.close(), f());
  const riga = (v, n) =>
    h(
      'div',
      { class: 'ver' + (v === qui ? ' on' : ''), style: n != null && n > l.indexOf(qui) && l.includes(qui) ? { opacity: 0.86, borderStyle: 'dashed' } : {} },
      h('span', { class: 'ver-n' }, n == null ? '·' : String(n + 1)),
      h(
        'div',
        { class: 'ver-t' },
        h('b', {}, v.label),
        h(
          'span',
          { class: 'small muted' },
          `${v.at.toLocaleTimeString('it-IT', { timeStyle: 'short' })}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`,
        ),
      ),
      h(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: '4px', marginLeft: 'auto' } },
        v === qui
          ? h('span', { class: 'ver-cur' }, 'In uso')
          : h('button', { type: 'button', class: 'btn sm', onclick: poi(() => Flow.resumeVersion(S().versions.indexOf(v))) }, 'Riprendi'),
        h(
          'div',
          { style: { display: 'flex' } },
          n && Flow.siCambia(v)
            ? bt(
                'edit',
                'Cambia questo passaggio',
                poi(() => cambia(v)),
              )
            : null,
          n
            ? bt(
                'trash',
                'Togli questo passaggio',
                poi(() => togli(v)),
              )
            : null,
          bt('eye', 'Anteprima di questa versione', () => Preview.open({ bytes: v.bytes, name: nomeDi(v) })),
          bt('download', 'Scarica questa versione', () => download(v.bytes, nomeDi(v), 'application/pdf')),
          bt('print', 'Stampa questa versione', () => stampa({ bytes: v.bytes, name: nomeDi(v) })),
        ),
      ),
    );
  const passi = l
    .map(v => RICETTA[v.tool])
    .filter(x => x && R)
    .map(([id, p]) => ({ id, p: { ...R.STEPS[id]?.def, ...p } }));
  m = modal(
    [
      h('h3', {}, 'Passaggi del documento'),
      h(
        'p',
        { class: 'muted small', style: { marginTop: '4px' } },
        'Torna a un passaggio, cambialo o toglilo anche se è in mezzo: quelli dopo restano. Ognuno si può anche scaricare o stampare.',
      ),
      h('div', { class: 'ver-list' }, l.map(riga).reverse()),
      altre.length
        ? h(
            'details',
            { style: { marginTop: '12px' } },
            h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, `Versioni lasciate da parte (${altre.length})`),
            h('div', { class: 'ver-list' }, altre.map(v => riga(v)).reverse()),
          )
        : null,
      l.length > 1
        ? h(
            'div',
            { class: 'ver-rec' },
            h('span', { class: 'muted small' }, 'Ti servono gli stessi passaggi su altri file, con le stesse scelte?'),
            h(
              'button',
              { type: 'button', class: 'btn sm', onclick: poi(() => carica('altriFile').then(M => M.altriFile())) },
              ic('layers', 15),
              'Rifai su altri PDF',
            ),
          )
        : null,
      passi.length
        ? h(
            'div',
            { class: 'ver-rec' },
            h('span', { class: 'muted small' }, `Rifai spesso questi passaggi (${passi.map(x => R.STEPS[x.id].label.toLowerCase()).join(', ')})?`),
            h(
              'button',
              { class: 'btn sm', onclick: poi(() => Ricette.editor({ name: '', steps: passi }, () => toast('La trovi in «Ricette»'))) },
              ic('recipe', 15),
              'Salvali come ricetta',
            ),
          )
        : null,
    ],
    { width: 600 },
  );
}

// il passaggio cambiato ha fatto più file (OCR, Oscura): prima quelli dopo, poi la finestra col documento finito
async function finestra(file, mostra) {
  const fatto = Flow.current().bytes;
  await riporta();
  mostra(file.map(o => (o.bytes === fatto ? { ...o, bytes: Flow.current().bytes } : o)));
}

export const Passaggi = {
  finestra,
  togli,
  preparaVicini,
  fermaVicini,
  lasciaVicini,
  teleDi,
  anticipa,
  confronta,
  cosaCambia,
  cambia,
  lascia,
  riporta,
  elenco,
  guardaOscurate,
  _unisci: unisci,
  _mappa: mappaPagine,
};
