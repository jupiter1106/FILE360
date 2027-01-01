import { TESTO_MAX, fileDi, items, prepara, stato, visore } from '../apri-visore.js';
import { vistaFoto, vistaPdf, vistaZip } from './contenuti.js';
import { aggiornaBarra, barra, latoEl, scegli, suggeriti } from './pagina.js';
import { carica, download, fmtSize, iconBtn, osservaDoc, stripExt, toast } from '../avvio.js';
import { Flow } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { imagesToPdfFile } from '../immagini.js';
import { handoff } from '../navigazione.js';
import { Orbita } from '../orbita.js';
import { pulsanteRifai } from '../pulsante-rifai.js';
import { TOOLS } from '../strumenti-elenco.js';
import { giaFatto, ultimiLavori } from '../ultimi-lavori.js';
/* Apri con file360: «Lavora sul file» (funzioni adatte, pannello, cosa ho notato, analisi del PDF) */
// le funzioni che accettano il file: quelle per l'originale più quelle per il PDF che si vede
export function compatibili(it) {
  if (it._comp) return it._comp;
  const ids = new Set(Flow.compatibili([it.file]));
  if (it.dentro) Flow.compatibili([it.dentro]).forEach(x => ids.add(x));
  if (it.pdf) Flow.compatibili([{ name: 'documento.pdf', type: 'application/pdf' }]).forEach(x => ids.add(x));
  ids.delete('passa');
  if (TOOLS.dividizip) ids.add('dividizip'); // uno ZIP accetta file di ogni tipo
  const out = [...ids].filter(id => TOOLS[id]);
  if (it.stato === 'pronto' || it.stato === 'errore' || it.stato === 'tassonomia') it._comp = out;
  return out;
}

// una funzione scelta: riceve l'originale se lo accetta, altrimenti il PDF (convertito o estratto)
function fileFor(it, id) {
  if (Flow.compatibili([it.file]).includes(id)) return it.file;
  if (it.dentro && Flow.compatibili([it.dentro]).includes(id)) return it.dentro;
  if (it.pdf) return (it._pdfFile ||= fileDi(it.pdf, it.pdfNome || stripExt((it.dentro || it.file).name) + '.pdf'));
  return it.file;
}

/* «Rifai» sul file aperto: il lavoro fissato, poi l'ultimo che lavora proprio su questo tipo di file (una fattura: «Fatture»),
   poi l'ultimo che va bene per il PDF che si vede. Niente se è già stato fatto qui */
export function rifaiQui(it) {
  const { adatto, suo, files } = suQuesto(it),
    primo = () => {
      const l = ultimiLavori(adatto);
      return l.find(x => x.fissato) || l.find(x => suo(x.id)) || l[0];
    };
  if (it.stato !== 'pronto' || !primo() || [it.file, it.dentro, it._pdfFile].some(f => f && giaFatto(f))) return null;
  return {
    id: primo().id,
    el: pulsanteRifai({ primo, adatto, files }),
  };
}
// il file che si guarda, per «Rifai» e per la ricerca (comandi/su-file.js); tutti insieme nella galleria
const suQuesto = it => ({
  n: 1,
  adatto: id => compatibili(it).includes(id),
  suo: id => Flow.compatibili([it.file]).includes(id),
  files(id) {
    salvaPos();
    return [id ? fileFor(it, id) : it.file];
  },
});
export const suFileAperto = () => (visore.tutti && items.length > 1 ? items.map(x => x.file) : items.length ? suQuesto(items[visore.cur]) : null);

export function usa(id, tutti = false) {
  const it = items[visore.cur];
  if (!it || !TOOLS[id]) return;
  salvaPos();
  const t = TOOLS[id];
  let files = tutti ? items.filter(x => compatibili(x).includes(id)).map(x => fileFor(x, id)) : [fileFor(it, id)];
  if (!t.multiple) files = files.slice(0, 1);
  handoff(id, files);
}

/* ---------- il pannello «Lavora sul file» ---------- */
export function apriLato(on) {
  visore.lato = on;
  if (!visore.V) return;
  visore.V.root.classList.toggle('lato', on);
  latoEl.hidden = !on;
  barra.querySelector('.av-lav')?.setAttribute('aria-expanded', String(on));
  if (on) {
    disegnaLato();
    requestAnimationFrame(() => latoEl?.querySelector('.av-lh .icon-btn')?.focus({ preventScroll: true }));
  } else {
    latoEl.replaceChildren();
    visore.insOff?.();
    visore.insOff = null;
    barra.querySelector('.av-lav')?.focus({ preventScroll: true });
  }
  if (visore.V.it.foto && visore.zoom === 1) requestAnimationFrame(() => visore.V?.it?.foto && vistaFoto(visore.V.it));
}

export function disegnaLato() {
  const it = items[visore.cur];
  if (!it || !latoEl) return;
  latoEl.id = 'av-lato';
  const ids = compatibili(it),
    primi = suggeriti(it);
  const altri =
    items.length > 1
      ? (() => {
          const tutti = items.map(x => x.file),
            sug = Flow.suggest(tutti)
              .filter(id => TOOLS[id]?.multiple)
              .slice(0, 4);
          return sug.length
            ? h(
                'section',
                { class: 'av-sez' },
                h('h3', {}, `Con tutti i ${items.length} file`),
                h(
                  'div',
                  { class: 'av-chips' },
                  sug.map(id =>
                    h(
                      'button',
                      { type: 'button', class: 'btn sm ghost av-sg', style: { '--hue': TOOLS[id].hue }, onclick: () => usa(id, true) },
                      ic(TOOLS[id].icon, 15),
                      TOOLS[id].short || TOOLS[id].title,
                    ),
                  ),
                ),
              )
            : null;
        })()
      : null;
  const firma = it.firma
    ? h(
        'section',
        { class: 'av-sez av-firma' },
        h('div', { class: 'av-fh' }, ic('seal', 17), h('b', {}, 'File firmato digitalmente')),
        it.firma.chi.length ? h('p', { class: 'small' }, it.firma.chi.map(c => c.nome + (c.quando ? ' · ' + c.quando : '')).join('; ')) : null,
        h('button', { type: 'button', class: 'btn sm', onclick: () => handoff('firme', [it.file]) }, ic('shield', 15), 'Verifica la firma'),
      )
    : null;
  const ins = it.pdf ? insight(it) : null;
  const salvaPdf =
    it.foto && !it.pdf
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost',
            onclick: async () => {
              try {
                const pf = await imagesToPdfFile([it.file], stripExt(it.file.name) + '.pdf');
                download(new Uint8Array(await pf.arrayBuffer()), pf.name);
              } catch (e) {
                toast(e.message, 'error');
              }
            },
          },
          ic('pdf', 15),
          'Salva come PDF',
        )
      : null;
  latoEl.replaceChildren(
    h(
      'div',
      { class: 'av-lh' },
      h('h2', {}, 'Lavora sul file'),
      iconBtn('x', 'Chiudi il pannello (Esc)', () => apriLato(false)),
    ),
    firma,
    ins,
    altri,
    h(
      'section',
      { class: 'av-sez av-fun' },
      ids.length
        ? typeof Orbita !== 'undefined' && Orbita.funzioni
          ? Orbita.funzioni(ids, id => usa(id), 'questo file', primi)
          : h(
              'div',
              { class: 'av-chips' },
              ids.map(id => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => usa(id) }, TOOLS[id].title)),
            )
        : h('p', { class: 'muted small' }, 'Nessuno strumento lavora su questo tipo di file: puoi metterlo in uno ZIP o mandarlo al telefono.'),
    ),
    h(
      'div',
      { class: 'av-lf' },
      h(
        'button',
        { type: 'button', class: 'btn sm ghost', onclick: () => download(it.file, it.file.name, it.file.type || 'application/octet-stream') },
        ic('download', 15),
        'Salva l’originale',
      ),
      salvaPdf,
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => scegli.click() }, ic('upload', 15), 'Apri un altro file'),
      TOOLS.passa
        ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => handoff('passa', [it.file]) }, ic('send', 15), 'Manda al telefono')
        : null,
    ),
  );
}

// «cosa ho notato» sul PDF: lo stesso riconoscimento del documento aperto in home
function insight(it) {
  visore.insOff?.();
  visore.insOff = null;
  const box = h('section', { class: 'av-sez wb-ins', 'aria-live': 'polite' });
  const paint = (f, DocInsight) => {
    if (!box.isConnected) return;
    const adv = DocInsight.advise(f),
      sum = DocInsight.summary(f);
    box.replaceChildren(
      h(
        'div',
        { class: 'wb-ins-h' },
        f.done ? ic('check', 15, 2.6) : h('span', { class: 'jp-spin' }),
        h('b', {}, f.done ? (adv.length ? 'Cosa ho notato' : 'Nessun intervento necessario') : 'Analisi del documento…'),
        sum ? h('span', { class: 'muted small' }, sum) : null,
      ),
      ...adv
        .slice(0, 4)
        .map(a =>
          h(
            'div',
            { class: 'wb-ins-row', style: { '--hue': TOOLS[a.tool].hue } },
            h('span', { class: 't-ic' }, ic(TOOLS[a.tool].icon, 17)),
            h('span', { class: 'wb-ins-t' }, a.text),
            h('button', { class: 'btn sm', onclick: () => usa(a.tool) }, a.cta, ic('arrow', 14)),
          ),
        ),
    );
  };
  visore.insOff = osservaDoc(it.pdf, (f, DI) => {
    requestAnimationFrame(() => paint(f, DI));
  }).off;
  return box;
}

// l'analisi del PDF anche a pannello chiuso: i suggerimenti della barra seguono ciò che il documento chiede
export function consigli(it) {
  if (it._cons || !it.pdf) return;
  it._cons = true;
  const sub = osservaDoc(it.pdf, (f, DocInsight) => {
    if (!f.done) return;
    it.consigli = DocInsight.advise(f);
    if (items[visore.cur] === it) aggiornaBarra();
    setTimeout(() => sub?.off?.(), 0);
  });
}

/* ---------- la vista del file ---------- */
export function scheda(icona, titolo, testo, azioni = []) {
  return h(
    'div',
    { class: 'av-scheda' },
    h('div', { class: 'av-si', 'aria-hidden': 'true' }, ic(icona, 26)),
    h('h2', {}, titolo),
    testo ? h('p', {}, testo) : null,
    azioni.length ? h('div', { class: 'row av-az' }, azioni) : null,
  );
}

export function disegnaVista() {
  if (!visore.V || !visore.V.box.isConnected) return;
  const it = visore.V.it,
    box = visore.V.box;
  if (it.stato === 'attesa' || it.stato === 'lavoro') {
    chiudiVista();
    box.replaceChildren(
      h('div', { class: 'av-stato', role: 'status' }, h('span', { class: 'av-spin', 'aria-hidden': 'true' }), h('p', {}, it.msg || 'Apro il file…')),
    );
    return;
  }
  const lavora = h('button', { type: 'button', class: 'btn sm primary', onclick: () => apriLato(true) }, ic('wand', 15), 'Lavora sul file');
  const orig = h(
    'button',
    { type: 'button', class: 'btn sm ghost', onclick: () => download(it.file, it.file.name, it.file.type || 'application/octet-stream') },
    ic('download', 15),
    'Salva l’originale',
  );
  if (it.stato === 'errore') {
    chiudiVista();
    box.replaceChildren(scheda('alert', 'Non riesco a mostrare questo file', (it.err && it.err.message) || String(it.err || ''), [lavora, orig]));
    return;
  }
  if (it.stato === 'tassonomia') {
    chiudiVista();
    box.replaceChildren(
      scheda('xbrl', 'Serve la tassonomia del bilancio', it.tassonomia.message, [
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm primary',
            onclick: async () => {
              try {
                const { xbrlAskTaxonomy } = await carica('xbrlAskTaxonomy');
                await xbrlAskTaxonomy(it.tassonomia);
                it.prep = null;
                it.tassonomia = null;
                it._comp = null;
                stato(it, 'lavoro');
                prepara(it);
              } catch {}
            },
          },
          ic('upload', 15),
          'Scegli lo zip della tassonomia',
        ),
        orig,
      ]),
    );
    return;
  }
  if (it.pdf) {
    if (visore.V.pdfDi !== it) vistaPdf(it);
    return;
  }
  chiudiVista();
  if (it.foto) {
    vistaFoto(it);
    return;
  }
  if (it.testo != null) {
    box.replaceChildren(
      h(
        'div',
        { class: 'av-testo' },
        it.testo.length >= TESTO_MAX * 2 - 4 ? h('p', { class: 'muted small' }, 'Il file è molto grande: qui ne vedi l’inizio.') : null,
        h('pre', {}, it.testo.slice(0, TESTO_MAX)),
      ),
    );
    return;
  }
  if (it.voci) {
    vistaZip(it);
    return;
  }
  if (it.url && it.tipo === 'audio') {
    box.replaceChildren(
      h(
        'div',
        { class: 'av-media' },
        h('audio', {
          controls: true,
          src: it.url,
          preload: 'metadata',
          onerror: () =>
            box.replaceChildren(
              scheda('alert', 'Questo audio non si riproduce nel browser', 'Il formato non è supportato. Puoi salvarlo o mandarlo al telefono.', [
                lavora,
                orig,
              ]),
            ),
        }),
      ),
    );
    return;
  }
  if (it.url && it.tipo === 'video') {
    box.replaceChildren(
      h(
        'div',
        { class: 'av-media' },
        h('video', {
          controls: true,
          src: it.url,
          preload: 'metadata',
          playsinline: true,
          onerror: () =>
            box.replaceChildren(
              scheda(
                'alert',
                'Questo video non si riproduce nel browser',
                'Il formato o la codifica non sono supportati. Puoi salvarlo o mandarlo al telefono.',
                [lavora, orig],
              ),
            ),
        }),
      ),
    );
    return;
  }
  if (it.tipo === 'vecchio') {
    box.replaceChildren(
      scheda(
        'file',
        'Formato che il browser non sa leggere',
        `«${it.file.name}» è in un formato di Office o di OpenOffice più vecchio: aprilo con il suo programma e salvalo come .docx, .xlsx, .pptx o PDF (File › Salva con nome), poi aprilo qui.`,
        [lavora, orig],
      ),
    );
    return;
  }
  box.replaceChildren(
    scheda(
      'file',
      it.vuoto ? 'Il file è vuoto' : 'Nessuna anteprima per questo tipo di file',
      it.vuoto
        ? `«${it.file.name}» non contiene dati (0 byte).`
        : `«${it.file.name}» (${fmtSize(it.file.size)}) non è un documento, un’immagine o un archivio che file360 sa ` +
            `mostrare. Puoi comunque metterlo in uno ZIP, proteggerlo con una password o mandarlo al telefono.`,
      [lavora, orig],
    ),
  );
}

export function chiudiVista() {
  if (!visore.V) return;
  visore.V.io?.disconnect();
  visore.V.ro?.disconnect();
  visore.V.sc && removeEventListener('scroll', visore.V.sc, true);
  if (visore.V.doc) {
    const d = visore.V.doc;
    visore.V.doc = null;
    try {
      d.destroy();
    } catch {}
  }
  visore.V.pdfDi = null;
  visore.V.pg = null;
  visore.V.scala = 0;
  visore.V.pn = '';
}

export function salvaPos() {
  if (!visore.V || !visore.V.pg || !visore.V.it) return;
  const P = visore.V.pg[visore.V.cor || 0];
  if (!P) return;
  const r = P.el.getBoundingClientRect();
  visore.V.it.pos = { n: P.n, f: r.height ? Math.max(0, Math.min(1, -r.top / r.height)) : 0, zoom: visore.zoom };
}
