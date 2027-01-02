import { Stato, canvasToBytes, carica, closeAllModals, copyText, modal, renderPageCanvas, saltato, segnala, stripExt, toast } from './avvio.js';
import { $, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, librerie, pdfDocument } from './librerie.js';
import { handoff, nav, openTool } from './navigazione.js';
import { Activity } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
/* Errori spiegati in parole semplici e riparazione dei PDF danneggiati */
export function codedError(msg, code) {
  const e = new Error(msg);
  e.code = code;
  return e;
}

/* ---------- errori spiegati, con un'azione accanto ----------
   ogni errore diventa: che cosa è successo (in italiano), cosa si può fare (pulsanti) e il dettaglio tecnico (a richiesta) */
export const Errors = (() => {
  const FORMATS = [
    ['PDF', '.pdf, anche firmati .p7m, .tsd, .m7m'],
    ['Immagini', 'JPG, PNG, HEIC, TIFF, WebP, GIF, BMP, AVIF'],
    ['Fatture elettroniche', 'XML FatturaPA, P7M, ZIP del cassetto fiscale'],
    ['Bilanci', 'XBRL (.xbrl, .xml) anche firmati'],
    ['Archivi', 'ZIP (per fatture)'],
  ];
  function showFormats() {
    modal(
      [
        h('h3', {}, 'Formati supportati'),
        h(
          'div',
          { class: 'err-formats' },
          FORMATS.map(([k, v]) => h('div', {}, h('b', {}, k), h('span', { class: 'muted small' }, v))),
        ),
        h(
          'p',
          { class: 'muted small', style: { marginTop: '12px' } },
          'Documenti Word, Excel o pagine web vanno prima salvati in PDF dal programma che li apre (File › Salva come › PDF).',
        ),
      ],
      { width: 460 },
    );
  }
  const curFile = ctx => ctx.file || (Stato.input.length === 1 ? Stato.input[0] : null);
  const userText = m => /[àèéìòù]|\b(il|la|non|del|della|file|pagina|prova)\b/i.test(m) && m.length < 400;
  function explain(e, ctx = {}) {
    const name = e?.name || '',
      msg = String(e?.message || e || ''),
      code = e?.code;
    const file = curFile(ctx),
      tool = ctx.tool || Stato.strumento;
    const retry = ctx.retry ? ['Riprova', ctx.retry] : null;
    const go = (id, f) => () => {
      if (f && TOOLS[id]) handoff(id, f);
      else if (TOOLS[id]) nav(id);
    };
    const tech =
      [name && name !== 'Error' ? name : null, code ? 'codice ' + code : null, msg].filter(Boolean).join(' · ') +
      (e?.stack ? '\n\n' + String(e.stack).split('\n').slice(0, 8).join('\n') : '');
    const r = (kind, title, text, actions) => ({ kind, title, text, actions: actions.filter(Boolean), tech });
    if (e?.cancel || name === 'AbortError' || name === 'AbortException') return r('abort', 'Operazione annullata', 'Operazione annullata.', []);
    if (
      name === 'PasswordException' ||
      code === 'PASSWORD' ||
      code === 'WRONG' ||
      /protett[oa] da password|password (errata|sbagliata|non corretta)/i.test(msg)
    )
      return r('password', 'PDF protetto da password', 'Il PDF è protetto da password: inseriscila per aprirlo (la protezione non resta nel file che salvi).', [
        file
          ? [
              'Inserisci la password',
              async () => {
                try {
                  const b = new Uint8Array(await file.arrayBuffer());
                  const u = await (await carica('unlockForOpen')).unlockForOpen(b, file.name);
                  handoff(tool || 'proteggi', new File([u.bytes], file.name, { type: 'application/pdf' }));
                } catch (er) {
                  show(er);
                }
              },
            ]
          : ['Apri «Proteggi e sblocca»', go('proteggi', file)],
      ]);
    if (
      name === 'InvalidPDFException' ||
      code === 'INVALID' ||
      /non sembra un PDF valido|danneggiat|corrott|Invalid PDF|No PDF header|Failed to parse|Invalid object ref|Expected instance of PDF/i.test(msg)
    )
      return r(
        'invalid',
        'File non valido',
        userText(msg) && !/^Invalid|Failed|Expected/i.test(msg) ? msg.replace(/^Error:\s*/, '') : 'Il file non è un PDF valido o è danneggiato.',
        [file ? ['Prova a ripararlo', () => Repair.run(file, tool)] : null, ['Formati supportati', showFormats]],
      );
    if (name === 'MissingPDFException' || name === 'NotFoundError' || name === 'NotReadableError' || code === 'MISSING')
      return r('missing', 'File non trovato', 'Il file non è più disponibile: forse è stato spostato, rinominato o cancellato dopo averlo scelto.', [
        tool ? ['Ricarica il file', () => openTool(tool, null, { fresh: true })] : ['Ricarica il file', () => nav('')],
      ]);
    if (
      name === 'FormatError' ||
      name === 'UnknownErrorException' ||
      code === 'FORMAT' ||
      /formato non supportato|non è supportat|unsupported (format|image)/i.test(msg)
    )
      return r('format', 'Formato non adatto', userText(msg) ? msg.replace(/^Error:\s*/, '') : 'Formato non supportato.', [
        ['Formati supportati', showFormats],
      ]);
    // il file si apre ma non contiene ciò che lo strumento cerca (un bilancio, un estratto conto…): non è un guasto
    if (code === 'CONTENT') return r('content', 'Contenuto non riconosciuto', msg.replace(/^Error:\s*/, ''), [retry]);
    if (name === 'QuotaExceededError' || /quota/i.test(msg))
      return r(
        'space',
        'Spazio esaurito',
        'Lo spazio che il browser concede a file360 è pieno: elimina qualche progetto vecchio o una versione che non ti serve.',
        [['Apri i progetti', () => nav('progetti')]],
      );
    if (
      name === 'RangeError' ||
      /out of memory|memoria insufficiente|allocation failed|Array buffer allocation|Invalid array length|Invalid typed array length/i.test(msg)
    )
      return r(
        'memory',
        'Memoria insufficiente',
        'Memoria insufficiente per questo file. Prova con un file più piccolo: puoi comprimerlo o dividerlo in parti, poi riprovare. Chiudere altre schede aiuta.',
        [
          file && tool !== 'comprimi' ? ['Comprimi', go('comprimi', file)] : null,
          file && tool !== 'dividi' ? ['Dividi in parti', go('dividi', file)] : null,
          retry,
        ],
      );
    if (name === 'TimeoutError' || code === 'TIMEOUT' || /timeout|tempo scaduto|troppo tempo/i.test(msg))
      return r(
        'timeout',
        'Operazione troppo lunga',
        'Operazione troppo lunga: il dispositivo non ha risposto in tempo. Riprova, oppure dividi il file in parti più piccole.',
        [retry, file && tool !== 'dividi' ? ['Dividi in parti', go('dividi', file)] : null],
      );
    if (name === 'TypeError' && /Failed to fetch|NetworkError|Load failed|network/i.test(msg))
      return r('network', 'Connessione non riuscita', 'Connessione non riuscita: controlla di essere online e riprova.', [retry]);
    return r(
      'other',
      'Qualcosa non ha funzionato',
      userText(msg) ? msg : 'Si è verificato un errore imprevisto. Riprova; se succede ancora, il dettaglio tecnico aiuta a capire.',
      [retry],
    );
  }
  function details(info) {
    modal(
      [
        h('h3', {}, info.title),
        h('p', {}, info.text),
        info.actions.length
          ? h(
              'div',
              { class: 'row', style: { flexWrap: 'wrap', gap: '8px', margin: '10px 0' } },
              info.actions.map(([l, f]) =>
                h(
                  'button',
                  {
                    class: 'btn sm',
                    onclick: () => {
                      closeAllModals();
                      f();
                    },
                  },
                  l,
                ),
              ),
            )
          : null,
        h('details', { class: 'err-tech' }, h('summary', {}, 'Dettaglio tecnico'), h('pre', {}, info.tech)),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px', gap: '8px', flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'btn',
              onclick: async () => {
                await copyText(info.tech);
              },
            },
            'Copia il dettaglio',
          ),
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                closeAllModals();
                segnala({ tipo: 'problema', testo: info.title + ': ' + info.text + '\n\n', extra: { errore: info.tech.slice(0, 1500) } });
              },
            },
            ic('send', 15),
            'Segnala il problema',
          ),
        ),
      ],
      { width: 520 },
    );
  }
  // mostra l'errore: avviso con le azioni + «Dettagli»; lo registra nelle attività
  let last = null;
  function show(e, ctx = {}) {
    const info = explain(e, ctx);
    if (info.kind === 'abort') {
      toast('Operazione annullata');
      return info;
    }
    // «Nessun PDF valido» subito dopo l'errore vero del file: resta quello, più utile
    if (/^Nessun (PDF|file) (valid|leggibil|utilizzabil)/i.test(String(e?.message || '')) && last && Date.now() - last.at < 6000) return last.info;
    last = { at: Date.now(), info };
    if (!ctx.quiet) console.error(e);
    if (ctx.inline) {
      if (!ctx.noLog && typeof Activity !== 'undefined') Activity.error(info, ctx);
      return info;
    } // lo mostra chi chiama, nel suo riquadro
    // un errore imprevisto o un file che non si apre: si può segnalare con un clic (il file si allega solo se lo scegli)
    const acts = [
      ...info.actions,
      ['Dettagli', () => details(info)],
      ...(['other', 'invalid'].includes(info.kind)
        ? [['Segnala', () => segnala({ tipo: 'problema', testo: info.title + ': ' + info.text + '\n\n', extra: { errore: info.tech.slice(0, 1500) } })]]
        : []),
    ];
    // un errore con le sue azioni resta finché non lo si chiude o non si sceglie cosa fare: niente conto alla rovescia
    if (ctx.skipped && ctx.file) saltato(ctx.file.name);
    const text = ctx.skipped && ctx.file ? `«${ctx.file.name}» non è stato aggiunto. ${info.text}` : info.text;
    const t = h(
      'div',
      { class: 'toast error act err-toast', role: 'alert' },
      ic('alert', 16, 2.4),
      h('span', { class: 'toast-m', title: text }, text),
      ...acts.map(([label, fn]) =>
        h(
          'button',
          {
            class: 'toast-b',
            onclick: () => {
              t.remove();
              fn();
            },
          },
          label,
        ),
      ),
      h('button', { class: 'toast-x', 'aria-label': 'Chiudi l’avviso', title: 'Chiudi', onclick: () => t.remove() }, ic('x', 15, 2.2)),
    );
    $('#toasts').replaceChildren(t);
    if (!ctx.noLog && typeof Activity !== 'undefined') Activity.error(info, ctx);
    return info;
  }
  return { explain, show, details, showFormats };
})();

/* ---------- riparazione di un PDF danneggiato ----------
   1) intestazione spostata o dati in coda: si taglia; 2) tabella degli oggetti rifatta (pdf-lib);
   3) ultima strada: le pagine che pdf.js riesce ancora a leggere diventano immagini in un PDF nuovo */
const Repair = {
  async fix(bytes) {
    let b = bytes;
    const head = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 1 << 16)));
    const at = head.indexOf('%PDF-');
    if (at > 0) b = b.subarray(at);
    if (at < 0) throw codedError('Nel file non c’è un PDF da recuperare.', 'FORMAT');
    const tail = new TextDecoder('latin1').decode(b.subarray(Math.max(0, b.length - 4096)));
    const eof = tail.lastIndexOf('%%EOF');
    if (eof >= 0) b = b.subarray(0, b.length - tail.length + eof + 5);
    await librerie('pdflib');
    try {
      const d = await PDFDocument.load(b, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
      if (d.getPageCount() > 0) {
        const out = await d.save({ useObjectStreams: true });
        await (await pdfDocument({ data: out.slice() }).promise).destroy();
        return { bytes: out, how: 'struttura' };
      }
    } catch (e) {
      console.warn('riparazione con pdf-lib non riuscita', e);
    }
    const src = await pdfDocument({ data: b.slice(), stopAtErrors: false }).promise;
    try {
      const out = await PDFDocument.create();
      let ok = 0;
      for (let p = 1; p <= src.numPages; p++) {
        Busy.set((p - 1) / src.numPages, `Recupero della pagina ${p} di ${src.numPages}`);
        try {
          const page = await src.getPage(p),
            vp0 = page.getViewport({ scale: 1 });
          const c = await renderPageCanvas(src, p, 150),
            jpg = await canvasToBytes(c, 'image/jpeg', 0.88);
          c.width = c.height = 0;
          const img = await out.embedJpg(jpg);
          out.addPage([vp0.width, vp0.height]).drawImage(img, { x: 0, y: 0, width: vp0.width, height: vp0.height });
          ok++;
        } catch (e) {
          console.warn('pagina non recuperata', p, e);
        }
      }
      if (!ok) throw codedError('Nessuna pagina recuperabile.', 'INVALID');
      return { bytes: await out.save(), how: 'immagini', pages: ok, of: src.numPages };
    } finally {
      src.destroy();
    }
  },
  async run(file, tool) {
    const r = await withBusy('Riparazione del PDF…', async () => this.fix(new Uint8Array(await file.arrayBuffer())), { noErrorUi: true });
    if (!r) return;
    const name = stripExt(file.name) + ' - riparato.pdf';
    toast(
      r.how === 'struttura'
        ? 'PDF riparato: la struttura del file è stata ricostruita'
        : `PDF recuperato come immagini: ${r.pages} pagine su ${r.of} (il testo non si può più selezionare)`,
    );
    handoff(tool && TOOLS[tool] ? tool : 'comprimi', new File([r.bytes], name, { type: 'application/pdf' }));
  },
};
