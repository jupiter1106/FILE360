import { controlla } from './altri-file/controlla.js';
import { leggiDati } from './altri-file/dati.js';
import { finestraRicetta } from './altri-file/editor.js';
import { fotoInPdf } from './altri-file/foto.js';
import { esporta, importa } from './altri-file/in-file.js';
import { DI_SOLITO, campoNomi, conDati, mancaNelNome, nomiDeiFile, siLeggono } from './altri-file/nomi.js';
import { campoDomande, passiCon, primaDiPartire, ricettaRisposta, scritteDi } from './altri-file/parole.js';
import { aprine, nuoviMotori, preparaPassi } from './altri-file/passi.js';
import { elencoQui, suQuesto } from './altri-file/qui.js';
import { torna } from './altri-file/ritocca.js';
import { Salvate, daTenere, nomiDi } from './altri-file/salvate.js';
import { comincia, ferma, riga, riprendi } from './altri-file/veglia.js';
import { inParallel, parallelSlots, tick } from './attrezzi-pdf.js';
import { OPEN_MODALS, Stato, carica, checkbox, modal, plural, showResult, stripExt, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_TOUCH, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
/* =====================================================================
   Gli stessi passaggi su altri PDF: dai passaggi del documento aperto si scelgono fino a 20 file, e ognuno esce come se lo si
   fosse fatto a mano, con le stesse scelte. I file scelti e il documento aperto non cambiano.
   Gli stessi passaggi si salvano come ricetta, per rifarli un altro giorno senza riaprire il primo documento.
   passi.js: che cosa si può ripetere e come; controlla.js: le pagine oscurate da guardare prima di scaricare; nomi.js: come si
   chiamano i file; salvate.js, editor.js, ritocca.js, in-file.js: le ricette (tenute, cambiate, portate su un altro computer); parole.js: le
   parole che una ricetta chiede ogni volta; qui.js: una ricetta sul documento aperto; veglia.js: una cartella i
   cui PDF nuovi si lavorano da soli.
   ===================================================================== */
export const MASSIMO = 20;

// i file scelti, aperti: { nome, base, bytes, k: a che passaggio è, fatti, note, oscurato }
async function apriTutti(scelti) {
  const file = [],
    errori = [];
  await withBusy(
    'Apertura dei file…',
    async () => {
      for (const [i, f] of scelti.entries()) {
        Busy.set(i / scelti.length, f.name);
        try {
          file.push(await aprine(f));
        } catch (e) {
          errori.push(`${f.name} (${e.message})`);
        }
      }
    },
    { dopo: 300 },
  );
  return { file, errori };
}

// un file che non riesce non ferma gli altri; annullare ferma tutti
async function prova(f, passo, errori, fa) {
  try {
    await fa();
  } catch (e) {
    if (e?.cancel || Busy.cancelled) throw e;
    console.warn('stessi passaggi', f.nome, e);
    f.errore = e.message || 'non riuscito';
    errori.push(`${f.nome} (${passo().label}: ${f.errore})`);
  }
}
/* porta avanti i file fino alla fine, o fino a un oscuramento da ricontrollare. false: annullato */
async function avanti(file, passi, errori) {
  const buoni = file.filter(f => !f.errore),
    daOscurare = buoni.filter(f => f.oscurato?.daFare),
    motori = nuoviMotori();
  if (!daOscurare.length && buoni.every(f => f.k === passi.length)) return true;
  let bene = false;
  await withBusy(
    `Gli stessi passaggi su ${plural(file.length, 'PDF', 'PDF')}…`,
    async () => {
      try {
        // le zone sono state guardate: si oscurano e si rileggono, più file alla volta
        let fatti = 0;
        Busy.tappa = () => [fatti / daOscurare.length, `Oscuro e rileggo ogni file: ${fatti} di ${daOscurare.length}`];
        if (daOscurare.length) Busy.set(0, '');
        await inParallel(daOscurare, parallelSlots(daOscurare.length), async f => {
          const passo = passi[f.k - 1],
            { oscurato: o } = f;
          await prova(
            f,
            () => passo,
            errori,
            () => passo.oscura(f),
          );
          Busy.set(++fatti / daOscurare.length, '');
          if (f.errore) return;
          // si legge ancora un dato coperto: si torna a guardare quel file, una volta
          if (o.avviso && !o.riguardato) Object.assign(o, { riguardato: true, visto: false });
          else fine(f, passo);
        });
        const daFare = buoni.filter(f => !f.errore && f.k < passi.length && f.oscurato?.visto !== false);
        for (const [i, f] of daFare.entries()) {
          const da = f.k;
          await prova(
            f,
            () => passi[Math.min(f.k, passi.length - 1)],
            errori,
            async () => {
              while (f.k < passi.length) {
                Busy.check();
                const p = passi[f.k],
                  fatto = (f.k - da) / (passi.length - da);
                Busy.tappa = (x, m) => [
                  (i + fatto + (x || 0) / (passi.length - da)) / daFare.length,
                  `${daFare.length > 1 ? `${i + 1} di ${daFare.length} · ` : ''}${f.nome} · ${p.label}${m ? ` · ${m}` : ''}`,
                ];
                Busy.set(0, '');
                const r = await p.fai(f, motori);
                f.k++;
                if (f.oscurato?.daFare) break; // si guarda, poi si va avanti
                if (r.niente) f.note.push(r.niente === true ? `«${p.label}» non serviva` : r.niente);
                if (r.bytes) {
                  f.bytes = r.bytes;
                  f.fatti.push(p.label);
                }
                if (r.nota) f.note.push(r.nota);
                await tick();
              }
            },
          );
        }
        bene = true;
      } finally {
        Busy.tappa = null;
        motori.chiudi();
      }
    },
    { cancellable: true, tool: passi[0].tool, subject: plural(file.length, 'PDF', 'PDF'), onCancel: () => motori.chiudi() },
  );
  return bene;
}
// un file oscurato e guardato
function fine(f, passo) {
  const { oscurato: o } = f;
  if (f.bytes === o.prima) f.note.push('nessun dato da oscurare');
  else f.fatti.push(passo.label);
}

// il lavoro può essere finito mentre si faceva altro: la finestra si apre quando non copre niente
async function quandoLibero() {
  while (OPEN_MODALS.size || Busy.el) await new Promise(r => setTimeout(r, 400));
}

/* passi.nome: il documento su cui sono stati fatti, o passi.ricetta: il nome della ricetta; passi.nomi: come si chiamano i file. scrivi(outs) → che cosa dire: i file
   vanno anche nella cartella da cui vengono */
export async function rifaiSu(scelti, passi, { scrivi = null } = {}) {
  const troppi = scelti.length - MASSIMO,
    { file, errori } = await apriTutti([...scelti].slice(0, MASSIMO));
  while (file.some(f => !f.errore)) {
    if (!(await avanti(file, passi, errori))) return null;
    await quandoLibero();
    const daVedere = file.filter(f => !f.errore && f.oscurato && !f.oscurato.visto);
    if (daVedere.length && !(await controlla(daVedere))) return null;
    // riguardato senza cambiare niente: il file oscurato è già pronto
    for (const f of daVedere) if (!f.oscurato.daFare) fine(f, passi[f.k - 1]);
    if (!file.some(f => !f.errore && (f.k < passi.length || f.oscurato?.daFare))) break;
  }
  const buoni = file.filter(f => !f.errore);
  if (!buoni.length) {
    Errors.show(new Error(`Nessun file elaborato: ${errori.join('; ')}`));
    return null;
  }
  const nomi = await withBusy(siLeggono(passi.nomi) ? 'Leggo i dati per i nomi…' : 'Preparo i PDF…', () => nomiDeiFile(buoni, passi.nomi, passi), {
    dopo: 300,
  });
  if (!nomi) return null;
  const outs = buoni.map((f, i) => ({
      name: nomi[i].nome,
      bytes: f.bytes,
      info: [f.fatti.length ? '' : 'niente da cambiare', ...f.note, mancaNelNome(nomi[i].manca), f.oscurato?.avviso].filter(Boolean).join(' · '),
    })),
    avvisi = buoni.filter(f => f.oscurato?.avviso);
  const { ricetta } = passi,
    scritti = await scrivi?.(outs);
  showResult(outs, {
    title: (ricetta ? `${ricetta}: ` : '') + (buoni.length === 1 ? 'PDF pronto' : `${buoni.length} PDF pronti`),
    zipName: ricetta ? `${ricetta.replace(/[\\/:*?"<>|]+/g, '-')}.zip` : 'stessi-passaggi.zip',
    note: [
      scritti,
      `${ricetta ? `Passaggi della ricetta «${ricetta}»` : `Stessi passaggi di «${passi.nome}»`}: ${passi.map(p => p.label.replace(/^[A-Z](?=[a-zà-ù])/, c => c.toLowerCase())).join(', ')}.`,
      troppi > 0 ? `Ho preso i primi ${MASSIMO} file: ${troppi === 1 ? 'ne resta fuori uno' : `ne restano fuori ${troppi}`}.` : '',
      errori.length ? `Non riusciti: ${errori.join('; ')}.` : '',
      avvisi.length ? `Da ricontrollare: in ${avvisi.map(f => `«${f.nome}»`).join(', ')} un dato oscurato si legge ancora.` : '',
    ]
      .filter(Boolean)
      .join(' '),
    ...(avvisi.length ? { warn: true } : {}),
    _fromJob: true, // file a parte: il documento aperto resta com'è
  });
  return outs;
}

/* ---------- ricette con le proprie scelte ---------- */
// → la ricetta salvata. r: quella che c'era, se si cambia
export async function salvaRicetta(r, l) {
  const { RicetteCorpo: R } = await carica('RicetteCorpo'),
    c = R.save({ steps: [], ...r, nomi: r.nomi === DI_SOLITO ? undefined : r.nomi, fatti: nomiDi(l) });
  try {
    await Salvate.metti(c.id, l);
  } catch (e) {
    r.id ? R.save(r) : R.remove(c.id);
    throw e;
  }
  return c;
}
export async function eseguiRicetta(r, file, opz) {
  const risposta = await primaDiPartire(r);
  if (!risposta) return null;
  const pronti = await withBusy('Preparo i passaggi…', () => passiCon(r, risposta.risposte), { dopo: 300 });
  if (!pronti) {
    if (withBusy.last && !withBusy.last.cancel) throw withBusy.last;
    return null;
  }
  return rifaiSu(file, Object.assign(pronti.passi, { ricetta: r.name, nomi: pronti.nomi }), opz);
}
// per la pagina delle ricette e per la riga dei passaggi
export const copiaRicetta = (da, a) => Salvate.copia(da, a);
export const editorFatti = (r, bozza) => finestraRicetta(r, bozza);
export const ritorno = metti => torna(metti);
export const inFile = r => esporta(r);
export const apriRicetta = file => importa(file);
// le parole che una ricetta chiede ogni volta (anche per quelle dell'editor delle ricette)
export const campoChiedi = (iniziali, dette) => campoDomande(iniziali, dette);
export const primaDi = (r, opz) => primaDiPartire(r, opz);
export const ricettaCon = (r, risposte) => ricettaRisposta(r, risposte);
export const leScritte = (r, l, STEPS) => scritteDi(r, l, STEPS);
// che cosa c'è scritto in un PDF: tipo, cliente, numero, data, importo
export const datiDelDocumento = (bytes, motori) => leggiDati(bytes, motori);
export const motoriOcr = () => nuoviMotori();
export const pdfDaFoto = (file, motori) => fotoInPdf(file, motori);
// «{cliente} {numero}» con i dati di un documento (per «Rinomina» nelle ricette) → { modello, manca }
export const nomeConDati = (modello, bytes) => conDati(modello, bytes);
export const nonNelNome = l => mancaNelNome(l);
// una ricetta sul documento aperto
export const ricettaQui = r => suQuesto(r);
export const scegliRicetta = () => elencoQui();
// una cartella tenuta d'occhio
export const vegliaComincia = r => comincia(r);
export const vegliaRiga = r => riga(r);
export const vegliaRiprendi = () => riprendi();
export const vegliaFerma = id => ferma(id);

/* la finestra: che cosa si ripete, che cosa no e perché, poi i file (scelti o trascinati) o il nome della ricetta.
   ricetta: si apre per salvare */
export async function altriFile({ ricetta = false } = {}) {
  if (Stato.strumento && Flow.dirty() && !(await Flow.applyPending(null))) return;
  const { si, no } = (await withBusy('Guardo i passaggi…', () => preparaPassi(Flow.pila()), { dopo: 300 })) || { si: [], no: [] };
  if (!Flow.active()) return;
  const via = new Set(),
    tenuti = () => si.filter(p => !via.has(p)),
    minuscola = t => t.replace(/^[A-Z](?=[a-zà-ù])/, c => c.toLowerCase()),
    campo = h('input', { type: 'file', accept: '.pdf,.p7m,application/pdf', multiple: true, hidden: true, onchange: () => parti(campo.files) }),
    scegli = h('button', { type: 'button', class: 'btn primary', onclick: () => campo.click() }, ic('file', 16), 'Scegli i PDF'),
    parti = scelti => {
      const l = [...scelti].filter(f => /\.(pdf|p7m)$/i.test(f.name) || f.type === 'application/pdf'),
        passi = tenuti();
      if (!passi.length || !scelti.length) return;
      if (!l.length) return toast('Servono file PDF', 'error');
      m.close();
      rifaiSu(l, Object.assign(passi, { nome: Flow.current().name, nomi: nomi.valore() })).catch(e => Errors.show(e));
    };
  // il nome proposto dice i passaggi; se lo si scrive, resta quello
  let scritto = false,
    domande = null;
  const titolo = h('h3', {}),
    testo = h('p', { class: 'muted small', style: { margin: '4px 0 14px' } }),
    nome = h('input', { class: 'input', maxlength: 60, oninput: () => (scritto = true), onkeydown: e => e.key === 'Enter' && salvala() }),
    parole = h('p', { class: 'hint', style: { margin: '10px 0 0' } }),
    nomeBox = h(
      'div',
      { style: { marginTop: '16px' } },
      h('label', { style: { display: 'grid', gap: '6px', fontWeight: 600 } }, 'Nome della ricetta', nome),
      parole,
    ),
    nomi = campoNomi(
      '',
      stripExt(Flow.current().name),
      () => (ricetta ? nome.value.trim() : ''),
      () => domande?.aggiorna(),
      Flow.current().testo || Flow.current().bytes,
    ),
    domandeBox = h('div', {}),
    trascina = IS_TOUCH ? null : h('span', { class: 'muted small', style: { marginRight: 'auto' } }, 'Puoi anche trascinarli qui'),
    inRicetta = h('button', { type: 'button', class: 'btn', onclick: () => (ricetta ? salvala() : modo(true)) }, ic('recipe', 16), h('span'));
  domande = campoDomande([], () => scritteDi({ nomi: nomi.valore(), fatti: true }, tenuti().map(daTenere), {}));
  domandeBox.append(domande.el);
  async function salvala() {
    const n = nome.value.trim();
    if (!n) return (nome.focus(), toast('Dai un nome alla ricetta', 'error'));
    const chiedi = domande.valore();
    if (inRicetta.disabled || !chiedi) return;
    inRicetta.disabled = true;
    try {
      const r = await salvaRicetta({ name: n, nomi: nomi.valore(), chiedi }, tenuti().map(daTenere));
      m.close();
      toast(`Ricetta «${r.name}» salvata: la trovi in «Ricette», pronta per altri file`);
    } catch (e) {
      inRicetta.disabled = false;
      Errors.show(e);
    }
  }
  function modo(si1) {
    ricetta = si1 && !!si.length;
    titolo.textContent = ricetta ? 'Salva come ricetta' : 'Stessi passaggi su altri PDF';
    testo.textContent = !si.length
      ? 'I passaggi fatti finora valgono solo per questo documento. Si possono ripetere numeri di pagina, filigrana, compressione, PDF/A, OCR, Impagina, Migliora, Oscura e le pagine girate o tolte.'
      : ricetta
        ? 'Un altro giorno la applichi ad altri file senza riaprire questo documento. Le scelte restano su questo dispositivo.'
        : `Scegli fino a ${MASSIMO} file: ognuno esce come se l’avessi fatto a mano, con le tue scelte. Il documento aperto e i file scelti non cambiano.`;
    nomeBox.hidden = domandeBox.hidden = !ricetta;
    scegli.hidden = ricetta;
    if (trascina) trascina.hidden = ricetta;
    inRicetta.classList.toggle('primary', ricetta);
    inRicetta.lastChild.textContent = ricetta ? 'Salva la ricetta' : 'Salva come ricetta';
    aggiorna();
    if (ricetta) requestAnimationFrame(() => nome.focus());
  }
  function aggiorna() {
    const l = tenuti(),
      dette = l.flatMap(p => p.dati.parole || []);
    scegli.disabled = inRicetta.disabled = !l.length;
    if (!scritto) {
      // «Aggiunte con Modifica: 1 immagine» → «Aggiunte con Modifica»
      const t = l
        .map(p => p.label.split(':')[0])
        .map((n, i) => (i ? minuscola(n) : n))
        .join(', ');
      nome.value = t.length > 60 ? t.slice(0, 58).replace(/,?\s*\S*$/, '…') : t;
    }
    domande.aggiorna();
    parole.hidden = !dette.length;
    parole.textContent = dette.length
      ? `${dette.length === 1 ? 'La parola scelta' : 'Le parole scelte'} in Oscura (${dette
          .slice(0, 3)
          .map(t => `«${t.length > 30 ? t.slice(0, 28) + '…' : t}»`)
          .join(', ')}${dette.length > 3 ? '…' : ''}) ${dette.length === 1 ? 'resta scritta' : 'restano scritte'} nella ricetta.`
      : '';
  }
  const m = modal(
    [
      titolo,
      testo,
      si.length
        ? h(
            'div',
            { style: { display: 'grid', gap: '10px' }, role: 'group', 'aria-label': 'Passaggi da ripetere' },
            si.map(p =>
              checkbox(
                p.label,
                true,
                on => {
                  on ? via.delete(p) : via.add(p);
                  aggiorna();
                },
                p.che,
              ),
            ),
          )
        : null,
      no.length
        ? h(
            'div',
            { class: 'hint', style: { marginTop: '14px' } },
            h('b', {}, 'Non si ripetono'),
            no.map(p => h('div', {}, `${p.label}: ${p.perche}`)),
          )
        : null,
      nomeBox,
      si.length ? h('div', { style: { marginTop: '16px' } }, nomi.el) : null,
      domandeBox,
      campo,
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: '16px' } },
        ...(si.length ? [trascina, inRicetta, scegli] : [h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Ho capito')]),
      ),
    ],
    { width: 560 },
  );
  modo(ricetta);
  const box = titolo.closest('.modal');
  if (!box || !si.length) return;
  for (const t of ['dragover', 'drop'])
    box.addEventListener(t, e => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      if (t === 'drop') parti(e.dataTransfer.files);
    });
  if (!ricetta) requestAnimationFrame(() => scegli.focus());
}
