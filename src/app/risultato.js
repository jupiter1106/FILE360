import {
  Moduli,
  Stato,
  canvasToBytes,
  carica,
  closeAllModals,
  download,
  fmtSize,
  loadImage,
  modal,
  plural,
  seg,
  segnala,
  stampa,
  stampabile,
  stripExt,
  toast,
} from './avvio.js';
import { Ads, Flow, Preview, docAttivo } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_ARTIFACT, IS_SITE, IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { JSZip, librerie, pdfDocument } from './librerie.js';
import { nav } from './navigazione.js';
import { Projects } from './progetti.js';
import { Cloud } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
import STILE_DEL_MODULO from '../stile/moduli/app-risultato.css';
aggiungiStile(STILE_DEL_MODULO, 'app-risultato');

/* «Segnala questo risultato»: il file di partenza e quello prodotto sono già allegati (si possono togliere) con i dati che
   servono a rifare la prova; nulla parte senza il consenso esplicito nella finestra */
function segnalaRisultato(outputs, fr = {}, note = '') {
  const tipoDi = n => (/\.pdf$/i.test(n) ? 'application/pdf' : '');
  const src = [];
  try {
    if (fr.pushed && typeof Flow.prevBytes === 'function') {
      const pb = Flow.prevBytes();
      if (pb) src.push(new File([pb], outputs[0]?.name || 'documento.pdf', { type: 'application/pdf' }));
    }
  } catch {}
  if (!src.length) for (const f of Stato.input) if (f && f.size != null && !outputs.some(o => o.bytes?.length === f.size && o.name === f.name)) src.push(f);
  if (!src.length)
    try {
      const st = typeof Flow !== 'undefined' && Flow.active() ? Flow.exportSession?.() : null;
      const v = st?.versions?.[st.cur ?? st.versions.length - 1];
      if (v?.bytes) src.push(new File([v.bytes], v.name || 'documento.pdf', { type: 'application/pdf' }));
    } catch {}
  const tag = (f, ruolo) => {
    try {
      f.ruolo = ruolo;
    } catch {}
    return f;
  };
  const files = [
    ...src.slice(0, 4).map(f => tag(f, 'di partenza')),
    ...outputs.slice(0, 4).map(o => tag(new File([o.bytes], o.name, { type: o.type || tipoDi(o.name) }), 'prodotto')),
  ];
  const desc = L => L.map(f => `${f.name} (${fmtSize(f.size)})`).join(', ');
  segnala({
    risultato: true,
    files,
    extra: {
      segnalato: 'dal risultato',
      origine: desc(src) || '—',
      risultato: desc(files.filter(f => f.ruolo === 'prodotto')),
      nota: note ? String(typeof note === 'string' ? note : note.textContent || '').slice(0, 280) : '',
    },
  });
}

/* native share sheet (phones): WhatsApp, Mail, PEC apps… */
export function canShareFiles() {
  if (IS_ARTIFACT || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
}

async function shareFile(data, name, type = 'application/pdf') {
  try {
    await navigator.share({ files: [new File([data], name, { type })], title: name });
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Condivisione non riuscita', 'error');
  }
}

export async function zipOutputs(outputs) {
  await librerie('jszip');
  const zip = new JSZip();
  const used = new Set();
  for (const o of outputs) {
    let n = o.name,
      k = 2;
    while (used.has(n)) n = stripExt(o.name) + ` (${k++})` + (o.name.match(/\.[^.]+$/)?.[0] || '');
    used.add(n);
    zip.file(n, o.bytes);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

export function reteBtn(outs, size) {
  const Rete = Moduli.Rete;
  if (!Rete?.attiva) return null; // rete dello studio non attiva (o mai aperta): niente pulsante
  const altri = Rete.altri();
  if (!altri.length) return null;
  const files = () => outs.map(o => new File([o.bytes], o.name, { type: o.type || 'application/pdf' }));
  const vai = async m => {
    toast(`Mando a ${m.nome}…`);
    // come dalla chat: diretto se si raggiunge, altrimenti dalla cassetta dello studio (spento o su un'altra rete)
    let st = '';
    try {
      st = (await Rete.scrivi([m.d], { files: files() }))?.stati?.[m.d] || '';
    } catch (e) {
      console.warn(e);
    }
    const bene = ['consegnato', 'invio', 'in cassetta', 'in coda'].includes(st);
    toast(
      st === 'in cassetta'
        ? `Mandato a ${m.nome}: lo riceve dalla cassetta dello studio`
        : st === 'in coda'
          ? `${m.nome} non si raggiunge ora: parte da solo appena possibile`
          : bene
            ? `Mandato a ${m.nome}`
            : `${m.nome} non risponde: riprova da Invia file › Chat dello studio`,
      bene ? '' : 'error',
    );
  };
  const label = altri.length === 1 ? 'Manda a ' + altri[0].nome : 'Manda a un computer';
  return h(
    'button',
    {
      class: 'btn ' + size + ' res-rete',
      title: label,
      'aria-label': label,
      onclick: e => {
        if (altri.length === 1) {
          vai(altri[0]);
          e.currentTarget.disabled = true;
          return;
        }
        let mref = null;
        mref = modal(
          h(
            'div',
            { class: 'rt-scegli' },
            h('h3', {}, 'A quale computer?'),
            ...altri.map(m =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn rt-scegli-b',
                  onclick: () => {
                    mref.close();
                    vai(m);
                  },
                },
                ic(m.tipo === 'telefono' ? 'phone' : 'pcs', 18),
                h('span', {}, m.nome),
                h('span', { class: 'small muted' }, { acceso: 'disponibile', avviso: 'riceve con un avviso', spento: 'spento: va in coda' }[Rete.statoDi(m)]),
              ),
            ),
          ),
          { width: 420, label: 'Manda a un computer dello studio' },
        );
      },
    },
    ic('pcs', size === 'big' ? 18 : 16),
    size === 'sm' ? null : label,
  );
}

/* «Stampa»: il file prodotto va alla stampante senza scaricarlo (PDF vettoriale sul computer, pagine come immagini
   sul telefono; le immagini una per foglio). Word, Excel, ZIP… non hanno il pulsante. */
function stampaBtn(o, size) {
  if (!stampabile(o)) return null;
  return h(
    'button',
    { class: size === 'sm' ? 'btn sm res-print' : 'btn res-print', title: 'Stampa (Ctrl+P)', 'aria-label': 'Stampa ' + o.name, onclick: () => stampa(o) },
    ic('print', 16),
    size === 'sm' ? null : 'Stampa',
  );
}

// «Stampa tutto»: più file prodotti insieme (un documento diviso) vanno alla stampante con un clic solo
function stampaTuttoBtn(outs) {
  const n = outs.filter(stampabile).length;
  if (n < 2) return null;
  const tutti = n === outs.length;
  return h(
    'button',
    {
      class: 'btn res-print res-print-all',
      title: `Stampa ${tutti ? 'tutti' : ''} i ${n} file uno dietro l’altro (Ctrl+P)`.replace('  ', ' '),
      onclick: () => stampa(outs),
    },
    ic('print', 16),
    tutti ? 'Stampa tutto' : `Stampa i ${n} PDF e immagini`,
  );
}

export function showResultNow(
  outputs,
  { note, title, zipName, extra, primary = null, version = null, noNext = false, reloadAfter = false, _fromJob = false, _riportato = null, saltati = [] } = {},
) {
  // documento attivo: un PDF prodotto diventa la nuova versione; durante il cambio di strumento niente finestra
  const fr =
    _riportato || (typeof Flow !== 'undefined' && !_fromJob ? Flow.onResult(outputs, { primary: version ?? primary }) : { captured: false, pushed: false });
  if (fr.captured) return;
  // nel progetto: i risultati (il PDF che è diventato una nuova versione del documento c'è già, tra le versioni)
  if (typeof Projects !== 'undefined' && !_riportato)
    try {
      const vb = fr.pushed && Flow.exportSession()?.versions;
      const curLen = vb ? vb[vb.length - 1].bytes.length : -1;
      Projects.addResults(
        outputs.filter(o => !(fr.pushed && /\.pdf$/i.test(o.name) && o.bytes?.length === curLen)),
        Stato.strumento,
      );
    } catch (e) {
      console.warn(e);
    }
  // spazio di lavoro: la nuova versione non ferma il lavoro con una finestra; un avviso (Anteprima, Scarica, Annulla) e si
  // continua dal menu degli strumenti. Lo stesso se il documento era già a posto. Il primo risultato nella pagina di uno
  // strumento resta nella finestra di sempre (Flow.primaFinestra). Ritoccando una ricetta il file è di prova: mai la finestra
  const SL = Moduli.SpazioLavoro;
  if (
    (fr.pushed || fr.unchanged) &&
    (outputs.length === 1 || docAttivo.S?.ricetta) &&
    !Flow.primaFinestra() &&
    SL &&
    SL.dentro(Stato.strumento) &&
    document.querySelector('#main > .tool[data-spazio]')
  ) {
    if (fr.pushed) SL.nuovaVersione();
    else toast('Il documento era già a posto: nessuna nuova versione');
    return;
  }
  // si stava cambiando un passaggio: prima si rifanno quelli dopo, e la finestra mostra il documento finito
  if (fr.pushed && docAttivo.S?.riportare) {
    const poi = o => showResultNow(o, { note, title, zipName, extra, primary, version, noNext, saltati, _riportato: { ...fr, riportato: true } });
    carica('Passaggi')
      .then(m => m.Passaggi.finestra(outputs, poi))
      .catch(e => Errors.show(e));
    return;
  }
  // prima/dopo: il PDF prodotto confrontato con quello di partenza (strumenti che cambiano l'aspetto delle pagine)
  const COMPARE = new Set(['comprimi', 'pdfa', 'oscura', 'numeri', 'ocr', 'modifica', 'moduli', 'ruota']);
  if (fr.pushed && COMPARE.has(Stato.strumento) && outputs.length === 1 && !outputs[0].from && typeof Flow.prevBytes === 'function') {
    const pb = Flow.prevBytes();
    if (pb) outputs[0].from = pb;
  }
  const cmpBtn = (o, big) =>
    o.from && /\.pdf$/i.test(o.name)
      ? h(
          'button',
          {
            class: big ? 'btn big res-cmp' : 'btn sm res-cmp',
            title: 'Confronta con l’originale',
            'aria-label': 'Confronta con l’originale',
            onclick: () =>
              carica('compareModal').then(
                ({ compareModal }) => compareModal(o.from, o.bytes),
                e => Errors.show(e),
              ),
          },
          ic('swap', big ? 18 : 16),
          big ? 'Confronta' : null,
        )
      : null;
  // ritocco del documento aperto: niente finestra, solo un avviso con «Scarica» e «Annulla»
  // ritocco del documento aperto: si vede sempre il risultato (anteprima e download); chiusa la finestra si continua sulla nuova versione
  const reload = fr.quick || fr.riportato || (reloadAfter && fr.pushed) ? Flow.reloader(reloadAfter || fr.riportato) : null;
  if (fr.unchanged && !title) title = 'Il file era già a posto';
  const multi = outputs.length > 1 && primary == null;
  // nomi: quelli di sempre, oppure letti dal contenuto; ognuno si può correggere con un clic
  const nameEls = [];
  const refreshNames = () =>
    nameEls.forEach(([o, el, sub]) => {
      el.textContent = o.name;
      el.title = o.name + ' — clicca per rinominare';
      if (sub) sub.textContent = o.name !== o._orig ? `era «${o._orig}»` : '';
    });
  const namesBar = resultNames(outputs, refreshNames);
  const list = h(
    'div',
    { class: 'res-list' },
    outputs.map(o =>
      h(
        'div',
        { class: 'res-row' },
        h('span', { class: 'muted' }, ic(/\.txt$/.test(o.name) ? 'type' : /\.docx$/.test(o.name) ? 'textedit' : 'file', 22)),
        h(
          'div',
          { class: 'rn' },
          (() => {
            const b = h('b', { title: o.name }, o.name),
              was = h('span', { class: 'rn-was muted small' });
            nameEls.push([o, b, was]);
            editableName(o, b, refreshNames);
            return h('div', { class: 'rn-name' }, b, was);
          })(),
          h('span', { class: 'muted small' }, fmtSize(o.bytes.length) + (o.info ? ' · ' + o.info : '')),
        ),
        canShareFiles()
          ? h(
              'button',
              { class: 'btn sm', title: 'Condividi', 'aria-label': 'Condividi', onclick: () => shareFile(o.bytes, o.name, o.type || 'application/pdf') },
              ic('share', 16),
            )
          : null,
        reteBtn([o], 'sm'),
        multi ? cmpBtn(o, false) : null,
        typeof Preview !== 'undefined' && Preview.can(o)
          ? h(
              'button',
              { class: 'btn sm res-pv', title: 'Anteprima', 'aria-label': 'Anteprima di ' + o.name, onclick: () => Preview.open(o) },
              ic('eye', 16),
              h('span', { class: 'res-pv-l' }, 'Anteprima'),
            )
          : null,
        stampaBtn(o, 'sm'),
        h('button', { class: 'btn sm res-dl', onclick: () => download(o.bytes, o.name, o.type || 'application/pdf') }, ic('download', 16), 'Scarica'),
      ),
    ),
  );
  const pdfOut = outputs.find(o => /\.pdf$/i.test(o.name));
  let navigating = false;
  // «Continua con questo file»: sul documento aggiornato (versione nuova) o con i file appena prodotti
  const next = noNext
    ? null
    : fr.pushed
      ? Flow.continua(() => {
          navigating = true;
          mref?.close();
        })
      : Flow.continua(
          () => {
            navigating = true;
            mref?.close();
          },
          pdfOut && outputs.filter(o => /\.pdf$/i.test(o.name)).length === 1 && !multi ? [pdfOut] : outputs,
        );
  const o0 = outputs[primary ?? 0];
  const main = multi
    ? h(
        'button',
        { class: 'btn primary big', 'data-autofocus': '', onclick: async () => download(await zipOutputs(outputs), zipName || 'file.zip', 'application/zip') },
        ic('zip', 18),
        `Scarica tutto (ZIP, ${outputs.length} file)`,
      )
    : h(
        'button',
        { class: 'btn primary big res-main', 'data-autofocus': '', onclick: () => download(o0.bytes, o0.name, o0.type || 'application/pdf') },
        ic('download', 18),
        primary != null
          ? /\.docx$/i.test(o0.name)
            ? 'Scarica il documento Word'
            : /\.pdf$/i.test(o0.name)
              ? 'Scarica il PDF'
              : 'Scarica il file'
          : 'Scarica il file',
      );
  const wordOut = primary != null && !/\.docx$/i.test(o0.name) ? outputs.find(o => /\.docx$/i.test(o.name)) : null;
  const share =
    !multi && canShareFiles()
      ? h('button', { class: 'btn big res-share', onclick: () => shareFile(o0.bytes, o0.name, o0.type || 'application/pdf') }, ic('share', 18), 'Condividi')
      : null;
  // azioni secondarie, tutte sulla stessa riga: guardare, confrontare, altri formati, cloud
  const more = [
    !multi && typeof Preview !== 'undefined' && Preview.can(o0)
      ? h('button', { class: 'btn res-preview', onclick: () => Preview.open(o0) }, ic('eye', 16), 'Anteprima')
      : null,
    multi ? stampaTuttoBtn(outputs) : stampaBtn(o0, ''),
    !multi ? cmpBtn(o0, true) : null,
    reteBtn(multi ? outputs : [o0], ''),
    wordOut
      ? h('button', { class: 'btn res-word', onclick: () => download(wordOut.bytes, wordOut.name, wordOut.type) }, ic('textedit', 16), 'Scarica in Word')
      : null,
    typeof Cloud !== 'undefined'
      ? h(
          'button',
          { class: 'btn res-cloud cloud-btn', title: 'Salva sul cloud', onclick: () => Cloud.saveOutputs(multi ? outputs : [o0]) },
          ic('cloud', 16),
          multi ? 'Salva tutti sul cloud' : 'Salva sul cloud',
        )
      : null,
  ].filter(Boolean);
  more.forEach(bn => bn.classList.remove('big'));
  let mref = null;
  const flowEl = fr.pushed ? Flow.resultNote(true) : null;
  const where = IS_SITE
    ? 'Elaborato nel browser, senza caricare il file su un server'
    : IS_TOUCH
      ? 'Elaborato sul tuo dispositivo, nessun caricamento online'
      : 'Elaborato sul tuo computer, nessun caricamento online';
  const stat = resStat(outputs, { multi, primary });
  const head = h(
    'div',
    { class: 'res-head' },
    h('div', { class: 'res-art' }, resThumb(o0, multi ? outputs.length : 0), h('div', { class: 'res-ok', 'aria-hidden': 'true' }, ic('check', 18, 3))),
    h(
      'div',
      {},
      h('h3', {}, title || (multi ? 'I tuoi file sono pronti' : 'Il tuo file è pronto')),
      stat ? stat.el : null,
      h('div', { class: 'res-sub' }, ic('shield', 13, 2.2), where),
    ),
  );
  const body = h(
    'div',
    { class: 'res-scroll' },
    head,
    // il risparmio di peso è già il numero in alto: la nota si mostra solo se dice altro
    saltati?.length
      ? h(
          'div',
          { class: 'hint warn res-note' },
          `${saltati.length === 1 ? 'Manca un file, che non si è potuto aprire' : `Mancano ${saltati.length} file, che non si sono potuti aprire`}: `,
          saltati.slice(0, 5).join(', ') + (saltati.length > 5 ? `… e altri ${saltati.length - 5}` : ''),
        )
      : null,
    note && !(stat && stat.saving && /^Peso ridotto/.test(String(note))) ? h('div', { class: 'hint ok res-note' }, note) : null,
    // prima l'azione, poi i dettagli (testo letto, correzioni, elenchi): il pulsante principale resta nel primo sguardo
    h('div', { class: 'res-cta' + (share ? ' two' : '') }, main, share),
    more.length ? h('div', { class: 'res-more' }, more) : null,
    extra || null,
    namesBar,
    outputs.length > 1 || outputs[0].info
      ? list
      : (() => {
          const o = outputs[0],
            bN = h('b', {}, o.name),
            was = h('span', { class: 'rn-was muted small' });
          nameEls.push([o, bN, was]);
          editableName(o, bN, refreshNames);
          return h('div', { class: 'res-single-name' }, ic('file', 16), bN, was);
        })(),
    next,
    h(
      'p',
      { class: 'res-sg small muted' },
      'Il risultato non ti convince? ',
      h('button', { type: 'button', class: 'linkish res-sg-b', onclick: () => segnalaRisultato(outputs, fr, note) }, 'Segnala questo risultato'),
      ': con il file di partenza e quello prodotto lo esaminiamo e lo miglioriamo.',
    ),
    typeof Ads !== 'undefined' ? Ads.slot('result', Stato.strumento) : null,
  );
  const m = (mref = modal(
    [
      body,
      h(
        'div',
        { class: 'res-foot' },
        (() => {
          const st = fr.pushed && Flow.state ? Flow.state() : null;
          if (!st || st.prima < 0)
            return h('span', { class: 'muted' }, fr.pushed ? 'Chiudendo resti sul documento aggiornato.' : 'Puoi chiudere: il file resta nel progetto.');
          return h(
            'span',
            { class: 'res-ver' },
            h(
              'button',
              {
                class: 'btn sm ghost flow-undo',
                onclick: () => {
                  closeAllModals();
                  Flow.resumeVersion(st.prima);
                  toast(`Tornato a «${st.labels[st.prima]}»`);
                },
              },
              ic('undo', 15),
              `Torna a «${st.labels[st.prima]}»`,
            ),
          );
        })(),
        h(
          'div',
          { class: 'res-fa' },
          h(
            'button',
            { class: 'btn ghost res-done', onclick: () => m.close() },
            TOOLS[Stato.strumento] ? `Resta in ${TOOLS[Stato.strumento].short}` : 'Chiudi',
          ),
          fr.pushed
            ? h(
                'button',
                {
                  class: 'btn res-doc',
                  onclick: () => {
                    navigating = true;
                    m.close();
                    nav('');
                  },
                },
                ic('layers', 15),
                'Torna al documento',
              )
            : null,
        ),
      ),
    ],
    { width: 560, cls: 'res', onClose: () => reload && !navigating && reload() },
  ));
  // Ctrl+P stampa il file prodotto (o tutti), non la finestra di file360
  if (multi ? outputs.some(stampabile) : stampabile(o0))
    m.box.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        stampa(multi ? outputs : o0);
      }
    });
  if (stat && stat.celebrate) resConfetti(m.box);
  resFly(m.box);
}

// niente movimenti decorativi: «riduci movimento» del dispositivo o «Animazioni: No» nel menu
const senzaMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off';

/* la miniatura del risultato parte da dove si vedeva il documento (l'anteprima dello strumento) e si posa nella finestra */
function resFly(box) {
  const art = box.querySelector('.res-art');
  if (!art || senzaMoto()) return;
  const src = [...document.querySelectorAll('.tool .v-page, .tool .thumb canvas, .tool .ws canvas, .tool .ws img')].find(e => {
    const r = e.getBoundingClientRect();
    return r.width > 60 && r.height > 60 && r.bottom > 0 && r.top < innerHeight;
  });
  if (!src) return;
  requestAnimationFrame(() => {
    const a = src.getBoundingClientRect(),
      b = art.getBoundingClientRect();
    if (!b.width) return;
    const sc = Math.min(3, Math.max(a.width / b.width, 0.3)),
      dx = a.left + a.width / 2 - (b.left + b.width / 2),
      dy = a.top + a.height / 2 - (b.top + b.height / 2);
    try {
      art.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 0.35 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 420, easing: getComputedStyle(document.documentElement).getPropertyValue('--e-spring').trim() || 'cubic-bezier(.3,1.5,.5,1)' },
      );
    } catch {}
  });
}

/* la miniatura del risultato: la prima pagina del PDF (o l'immagine), altrimenti la sigla del formato */
function resThumb(o, many) {
  const ext = (o.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'file').toUpperCase();
  const box = h('div', { class: 'res-thumb sk' }, h('span', { class: 'ext' }, many ? `${many} file` : ext));
  (async () => {
    try {
      if (/\.pdf$/i.test(o.name) && o.bytes?.length && o.bytes.length < 60e6) {
        const d = await pdfDocument({ data: o.bytes.slice() }).promise;
        try {
          const pg = await d.getPage(1),
            v0 = pg.getViewport({ scale: 1 }),
            v = pg.getViewport({ scale: 168 / v0.width });
          const cv = h('canvas', { width: Math.round(v.width), height: Math.round(v.height) });
          await pg.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
          if (box.isConnected) {
            box.replaceChildren(cv);
            box.classList.remove('sk');
          }
        } finally {
          d.destroy();
        }
      } else if (/\.(jpe?g|png|webp|gif)$/i.test(o.name) && o.bytes?.length < 30e6) {
        const url = URL.createObjectURL(new Blob([o.bytes]));
        const im = h('img', {
          alt: '',
          onload: () => {
            URL.revokeObjectURL(url);
            box.classList.remove('sk');
          },
        });
        im.src = url;
        box.replaceChildren(im);
      }
    } catch (e) {
      /* resta la sigla */
    }
    if (!box.querySelector('img')) box.classList.remove('sk');
  })();
  return box;
}

/* il numero che conta: quanto peso in meno (quando c'è), altrimenti cosa è stato prodotto */
function resStat(outputs, { multi, primary }) {
  const o = outputs[primary ?? 0],
    inB = Stato.input.reduce((a, f) => a + (f?.size || 0), 0),
    outB = multi ? outputs.reduce((a, x) => a + (x.bytes?.length || 0), 0) : o.bytes?.length || 0;
  const samePdf = !multi && /\.pdf$/i.test(o.name) && Stato.input.length === 1 && /\.pdf$/i.test(Stato.input[0]?.name || '');
  if (samePdf && inB > 0 && outB < inB * 0.95) {
    const pct = Math.round((1 - outB / inB) * 100),
      big = h('b', { class: 'tnum' }, `−${pct}%`);
    // il numero sale da zero (in un attimo): si vede il risparmio «accadere»
    if (!senzaMoto()) {
      const t0 = performance.now(),
        step = t => {
          const k = Math.min(1, (t - t0) / 700),
            e = 1 - (1 - k) ** 3;
          big.textContent = `−${Math.round(pct * e)}%`;
          if (k < 1 && big.isConnected) requestAnimationFrame(step);
        };
      big.textContent = '−0%';
      requestAnimationFrame(step);
    }
    const el = h(
      'div',
      {},
      h(
        'div',
        { class: 'res-stat', role: 'img', 'aria-label': `Peso ridotto del ${pct} per cento: da ${fmtSize(inB)} a ${fmtSize(outB)}` },
        big,
        h('span', {}, `da ${fmtSize(inB)} a ${fmtSize(outB)}`),
      ),
      h('div', { class: 'res-meter', 'aria-hidden': 'true' }, h('i', { style: { '--to': String(Math.max(0.03, outB / inB)) } })),
    );
    return { el, celebrate: pct >= 60, saving: true };
  }
  // OCR e conversioni: il numero che conta è quanto testo è stato letto
  const allInfo = outputs.map(x => x.info || '').join(' '),
    words = allInfo.match(/([\d.]+)\s+parole/),
    pages = allInfo.match(/(\d+)\s+pagin[ae]\s+riconosciut/);
  if (words) {
    const n = parseInt(words[1].replace(/\./g, ''), 10);
    if (n > 0)
      return {
        el: h(
          'div',
          {},
          h(
            'div',
            { class: 'res-stat', role: 'img', 'aria-label': `${n} parole lette${pages ? ' in ' + pages[1] + ' pagine' : ''}` },
            h('b', { class: 'tnum' }, n.toLocaleString('it-IT')),
            h('span', {}, `parole lette${pages ? ` in ${plural(+pages[1], 'pagina', 'pagine')}` : ''}: ora il testo si cerca e si copia`),
          ),
        ),
        celebrate: false,
      };
  }
  const txt = multi ? `${outputs.length} file · ${fmtSize(outB)} in tutto` : [fmtSize(outB), o.info].filter(Boolean).join(' · ');
  return { el: h('div', { class: 'res-stat' }, h('span', {}, txt)), celebrate: false };
}

/* coriandoli di carta: pochi, una volta, solo quando il risultato lo merita (peso più che dimezzato) */
function resConfetti(box) {
  if (senzaMoto()) return;
  const art = box.querySelector('.res-art');
  if (!art) return;
  const cols = ['var(--accent)', 'var(--gold)', 'var(--ok)', 'var(--sel)', 'var(--line-3)'],
    wrap = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  // a ventaglio verso l'alto e a sinistra del timbro: il testo, a destra, resta pulito
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * (0.55 + (0.75 * i) / 13),
      d = 34 + ((i * 23) % 36);
    wrap.append(
      h('i', {
        style: {
          '--c': cols[i % cols.length],
          '--dx': Math.round(Math.cos(a) * d) + 'px',
          '--dy': Math.round(-Math.abs(Math.sin(a)) * d - 30) + 'px',
          '--rot': (i % 2 ? 1 : -1) * (160 + i * 37) + 'deg',
          '--dl': i * 22 + 'ms',
        },
      }),
    );
  }
  art.append(wrap);
  setTimeout(() => wrap.remove(), 1700);
}

/* ---------- nomi dei file presi dal contenuto ----------
   «scan0001.pdf» diventa «2026-03-12 Fattura n. 145-2026 - ALFA SERVIZI SRL.pdf»: tipo, data, numero, controparte e
   oggetto letti dal documento prodotto (anche da una scansione appena resa ricercabile). Non si rinomina mai di
   nascosto: nella finestra del risultato si sceglie «Come prima» o «Dal contenuto» (proposto da solo quando i nomi
   sono generici) e ogni nome si può correggere a mano. La scelta si ricorda. */
export const AutoName = (() => {
  const GENERIC =
    /^(?:scan|scansion[ei]|scanned|img|image|immagine|foto|photo|dsc|dcim|pxl|cam|doc|documento|document|file|senza[\s_-]*titolo|untitled|nuovo[\s_-]*documento|stampa|print|whatsapp|wa|download|allegato|attachment|pdf|output|copia|copy|nuovo|new|cattura|screenshot)(?=[\s_\-().\d]|$)[\w\s\-().]*$/i;
  const TECH = /[-_ ](?:ocr|compresso|ruotato|unito|diviso|pdfa|testo|raddrizzato|pagine?[\s_-]*\d+(?:[-–]\d+)?|parte[\s_-]*\d+|\d+)$/i;
  const core = name => {
    let b = stripExt(name);
    for (let i = 0; i < 3 && TECH.test(b); i++) b = b.replace(TECH, '');
    return b.trim();
  };
  const isGeneric = name => {
    const b = core(name);
    return (
      !b || GENERIC.test(b) || /^[\d\s_\-.()]+$/.test(b) || /^[a-f0-9\-]{12,}$/i.test(b) || (/^\d{6,}[_-]/.test(b) && b.replace(/^\d+[_-]/, '').length < 4)
    );
  };
  const clean = s =>
    String(s)
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s-]+|[.\s-]+$/g, '')
      .trim();
  const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
  function fromKind(k) {
    if (!k || (!k.type && !k.subject)) return null;
    const label = k.type ? cap(k.label) : 'Documento';
    const parts = [k.date || null, label + (k.number ? ` n. ${String(k.number).replace(/[\/\\]+/g, '-')}` : '')].filter(Boolean).join(' ');
    let name = parts;
    // forme societarie scritte in breve nei nomi dei file («S.R.L.» → «Srl»)
    const party =
      k.party &&
      k.party
        .replace(/\bS\.?\s?R\.?\s?L\.?(\s?S\.?)?$/i, (m, s2) => (s2 ? 'Srls' : 'Srl'))
        .replace(/\bS\.?\s?P\.?\s?A\.?$/i, 'Spa')
        .replace(/\bS\.?\s?N\.?\s?C\.?$/i, 'Snc')
        .replace(/\bS\.?\s?A\.?\s?S\.?$/i, 'Sas')
        .trim();
    if (party && !new RegExp(party.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(name)) name += ' - ' + party;
    if (k.subject && name.length < 70) name += ' - ' + k.subject.split(/\s+/).slice(0, 9).join(' ');
    name = clean(name);
    if (name.length > 110) name = name.slice(0, 110).replace(/\s+\S*$/, '');
    // solo tipo senza altro: troppo vago per un nome utile
    if (!k.date && !k.number && !k.party && !k.subject) return null;
    return name || null;
  }
  async function textOf(bytes) {
    const d = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    try {
      let t = '';
      for (let p = 1; p <= Math.min(2, d.numPages); p++) {
        const tc = await (await d.getPage(p)).getTextContent();
        t += tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
      }
      const md = await d.getMetadata().catch(() => null);
      return { text: t, title: (md?.info?.Title || '').trim() };
    } finally {
      d.destroy();
    }
  }
  // nome proposto per un PDF (senza estensione), o null se il contenuto non basta
  async function propose(bytes) {
    if (!bytes || bytes.length > 150e6) return null;
    const DocKind = (await carica('DocKind').catch(() => null))?.DocKind;
    if (!DocKind) return null;
    const { text, title } = await textOf(bytes);
    if (text.replace(/\s/g, '').length < 40) return null;
    return fromKind(DocKind.classify(text, { title: /^(untitled|senza titolo|microsoft word|documento\d*)/i.test(title) ? '' : title }));
  }
  const PREF = 'officina.nomi';
  const pref = () => {
    try {
      return localStorage.getItem(PREF);
    } catch {
      return null;
    }
  };
  const setPref = v => {
    try {
      localStorage.setItem(PREF, v);
    } catch {}
  };
  return { propose, isGeneric, core, clean, fromKind, pref, setPref };
})();

// rende univoci i nomi di un elenco (« (2)», « (3)»…)
function dedupeNames(outputs) {
  const seen = new Map();
  for (const o of outputs) {
    const k = o.name.toLowerCase();
    const c = seen.get(k) || 0;
    seen.set(k, c + 1);
    if (c) o.name = o.name.replace(/(\.[^.]+)?$/, m => ` (${c + 1})${m}`);
  }
}

// la barra dei nomi nella finestra del risultato (proposte dal contenuto, scelta, modifica a mano)
function resultNames(outputs, onChange) {
  const bar = h('div', { class: 'res-names', hidden: true });
  outputs.forEach(o => {
    o._orig ||= o.name;
  });
  (async () => {
    const pdfs = outputs.filter(o => /\.pdf$/i.test(o.name) && o.bytes?.length).slice(0, 40);
    if (!pdfs.length || typeof AutoName === 'undefined') return;
    const byBase = new Map();
    for (const o of pdfs) {
      try {
        const n = await AutoName.propose(o.bytes);
        if (n) byBase.set(AutoName.core(o._orig).toLowerCase(), n);
        o._auto = n;
      } catch (e) {
        console.warn('nome dal contenuto', e);
      }
    }
    // gli altri file (Word, testo, Excel) dello stesso documento prendono lo stesso nome
    for (const o of outputs)
      if (!o._auto) {
        const n = byBase.get(AutoName.core(o._orig).toLowerCase());
        if (n) o._auto = n;
      }
    const withAuto = outputs.filter(o => o._auto && o._auto + o._orig.match(/\.[^.]+$/)?.[0] !== o._orig);
    if (!withAuto.length || (!bar.isConnected && !document.body.contains(bar))) return;
    const generic = withAuto.filter(o => AutoName.isGeneric(o._orig)).length;
    const p = AutoName.pref();
    let mode = p === 'contenuto' || p === 'originali' ? p : generic >= withAuto.length / 2 ? 'contenuto' : 'originali';
    const apply = () => {
      for (const o of outputs) {
        const ext = o._orig.match(/\.[^.]+$/)?.[0] || '';
        o.name = o._manual || (mode === 'contenuto' && o._auto ? o._auto + ext : o._orig);
      }
      dedupeNames(outputs);
      onChange();
    };
    const segEl = seg(
      [
        ['originali', 'Come prima'],
        ['contenuto', 'Dal contenuto'],
      ],
      mode,
      v => {
        mode = v;
        AutoName.setPref(v);
        apply();
      },
    );
    bar.replaceChildren(
      h('span', { class: 'res-names-l' }, ic('textedit', 15), 'Nomi dei file'),
      segEl,
      h(
        'span',
        { class: 'muted small', title: withAuto.length === 1 ? withAuto[0]._auto : '' },
        withAuto.length === 1 ? `es. «${withAuto[0]._auto}»` : `${withAuto.length} nomi letti dal contenuto`,
      ),
    );
    bar.hidden = false;
    apply();
  })().catch(e => console.warn(e));
  return bar;
}

// nome modificabile con un clic
function editableName(o, el, onChange) {
  el.title = o.name + ' — clicca per rinominare';
  el.classList.add('rn-edit');
  el.onclick = () => {
    const ext = o.name.match(/\.[^.]+$/)?.[0] || '';
    const inp = h('input', { class: 'input rn-in', value: stripExt(o.name) });
    let closed = false;
    const done = ok => {
      if (closed) return;
      closed = true;
      if (ok) {
        const v = AutoName.clean(inp.value);
        if (v) {
          o._manual = v + ext;
          o.name = o._manual;
        }
      }
      if (inp.isConnected) inp.replaceWith(el);
      onChange();
    };
    inp.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        done(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      }
    };
    inp.onblur = () => done(true);
    el.replaceWith(inp);
    inp.focus();
    inp.select();
  };
}

export async function embedImageFile(pdf, file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const n = file.name.toLowerCase(),
    t = (file.type || '').toLowerCase();
  if (t === 'image/jpeg' || /\.jpe?g$/.test(n)) {
    try {
      return await pdf.embedJpg(buf);
    } catch {}
  }
  if (t === 'image/png' || /\.png$/.test(n)) {
    try {
      return await pdf.embedPng(buf);
    } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
    c.getContext('2d').drawImage(img, 0, 0);
    return pdf.embedPng(await canvasToBytes(c, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
