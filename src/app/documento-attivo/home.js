import { Apri } from '../apri.js';
import { Moduli, cameraButton, carica, fmtSize, iconBtn, isImage, isPdf, osservaDoc, plural, toast } from '../avvio.js';
import { Counter, KIND_COLOR, KIND_LABEL, attivo, kindOf, listeners, sniff, takesPdf } from '../documento-attivo.js';
import { downloadCurrent, printCurrent } from './barra.js';
import { closeDoc, confirmReplace, cur, dirty, end, go, numero, start } from './versioni.js';
import { Finestre } from '../finestre.js';
import { IS_SITE, IS_TOUCH, h, ic } from '../fondamenta.js';
import { CAT_STYLE, InstallTip, dropOpens, starWrap } from '../home.js';
import { pdfDocument } from '../librerie.js';
import { handoff, nav, onLeave } from '../navigazione.js';
import { Orbita } from '../orbita.js';
import { Favs } from '../preferiti-comandi.js';
import { Projects, Resume } from '../progetti.js';
import { Cloud } from '../ricette-cloud-attivita.js';
import { urlFor } from '../sito-pagine.js';
import { FISCAL_GROUP, GROUPS, SHORT_DESC, TOOLS } from '../strumenti-elenco.js';
/* Flow: la home (carica e scegli, file lasciati sull'orbita) */
/* —— home: carica e scegli —— */
export function suggest(files) {
  const ks = files.map(kindOf),
    has = k => ks.includes(k);
  const pdfs = ks.filter(k => k === 'pdf' || k === 'p7m').length,
    imgs = ks.filter(k => k === 'img').length;
  const out = [];
  const add = (...ids) =>
    ids.forEach(id => {
      if (TOOLS[id] && !out.includes(id)) out.push(id);
    });
  if (has('fattura')) add('fatture');
  if (has('xbrl') || files.some(f => /\.xbrl\.p7m$/i.test(f.name))) add('analisi', 'xbrl');
  if (has('zip')) add('dividizip', 'xbrl');
  if (has('p7m')) add('firme');
  if (pdfs + imgs > 1) add('unisci');
  if (imgs && !pdfs) add('immagini', 'ocr', 'excel', 'word');
  if (pdfs) add('comprimi', 'pdfa', 'modifica', 'excel', 'word', 'ocr', 'ordina');
  if (imgs && pdfs) add('immagini');
  // file di ogni tipo (o tanti file): metterli in uno ZIP
  if (files.length > 1 || ks.some(k => !['pdf', 'p7m', 'img', 'fattura', 'xbrl'].includes(k))) add('dividizip');
  return out;
}

/* tutte le funzioni che accettano questi file (per tipo riconosciuto, poi per estensione) */
const NON_SUL_FILE = new Set(['passa', 'contratto']);

const PER_TIPO = {
  fattura: ['fatture', 'vendite', 'incassi', 'qrsepa'],
  xbrl: ['analisi', 'xbrl'],
  zip: ['dividizip', 'xbrl', 'analisi'],
  p7m: ['firme'],
  rcc: [],
};

export function accetta(id, f) {
  const t = TOOLS[id];
  if (!t || NON_SUL_FILE.has(id)) return false;
  const k = kindOf(f),
    n = (f.name || '').toLowerCase();
  if (PER_TIPO[k]) return PER_TIPO[k].includes(id) || (id === 'firme' && /\.p7m$/.test(n));
  if (k === 'pdf' && (id === 'firme' || !takesPdf(id))) return id === 'firme';
  return (t.accept || '')
    .split(',')
    .map(x => x.trim().toLowerCase())
    .filter(Boolean)
    .some(x => (x === 'image/*' ? isImage(f) : x.startsWith('.') ? n.endsWith(x) : (f.type || '').toLowerCase() === x));
}

export const compatibili = files => Object.keys(TOOLS).filter(id => files.some(f => accetta(id, f)));

function toolCard(id, onClick) {
  const t = TOOLS[id];
  const b = h(
    'button',
    { class: 'wb-tool', style: { '--hue': t.hue }, onclick: onClick },
    h('span', { class: 'led', 'aria-hidden': 'true' }),
    h('span', { class: 't-ic' }, ic(t.icon, 20)),
    h('span', { class: 'wb-tt' }, h('b', {}, t.title), h('span', { class: 'small muted' }, SHORT_DESC[id] || t.desc)),
    h('span', { class: 'wb-go' }, ic('arrow', 16)),
  );
  return typeof starWrap === 'function' && typeof Favs !== 'undefined' ? starWrap(b, id) : b;
}

// i file scelti o lasciati sull'orbita della home arrivano al riquadro del file, come se li avessi messi lì
export let homeAddFn = null;

export function homePanel() {
  const box = h('section', { class: 'wb', 'aria-label': 'Carica un file' });
  const input = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    class: 'wb-input',
    onchange: () => {
      addFiles([...input.files]);
      input.value = '';
    },
  });
  async function addFiles(list) {
    if (!list.length) return;
    // un solo PDF: diventa il documento attivo; altrimenti restano sul banco finché non scegli lo strumento
    // app installata con un documento già aperto: il file nuovo può aprirsi in una finestra sua (i due lavori restano distinti)
    if (attivo.S && Finestre.puoAprire()) {
      const nuovo = list.length === 1 ? list[0].name : plural(list.length, 'file', 'file');
      const { FinestreMenu } = await carica('FinestreMenu');
      const dove = await FinestreMenu.dove(nuovo, cur().name, attivo.S.versions.length);
      if (!dove) return;
      if (dove === 'finestra') {
        if (await FinestreMenu.nuova(list)) return;
        toast('Il browser non ha aperto la finestra nuova: il file si apre qui.', 'warn');
      }
      if (dirty() && !(await confirmReplace())) return;
    } else if (attivo.S && !(await confirmReplace())) return;
    if (typeof Counter !== 'undefined') Counter.files(list);
    await Promise.all(list.map(sniff));
    if (list.length === 1 && kindOf(list[0]) === 'pdf') {
      // un PDF si apre subito in visualizzazione, nello spazio di lavoro: gli strumenti a lato, il documento al centro
      attivo.WB = [];
      await start(list[0]);
      nav('documento');
      return;
    }
    if (list.length === 1 && typeof Apri !== 'undefined') {
      // un file di un altro tipo (foto, fattura, bilancio, Word, ZIP…): si apre nel visore, con «Lavora sul file» a lato
      end();
      attivo.WB = [];
      Apri.mostra(list);
      return;
    }
    {
      end();
      if (typeof Projects !== 'undefined') {
        if (!attivo.WB.length) await Projects.close();
        Projects.addFiles(list);
      }
      attivo.WB = [...attivo.WB, ...list];
    }
    draw();
    requestAnimationFrame(() => (box.closest('.orb-hero') || box).scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }
  homeAddFn = addFiles;
  box.addEventListener('dragover', e => {
    e.preventDefault();
    box.classList.add('over');
  });
  box.addEventListener('dragleave', e => {
    if (!box.contains(e.relatedTarget)) box.classList.remove('over');
  });
  box.addEventListener('drop', e => {
    e.preventDefault();
    box.classList.remove('over');
    addFiles([...e.dataTransfer.files]);
  });
  const thumb = async (cv, bytes) => {
    try {
      const d = await pdfDocument({ data: bytes.slice() }).promise;
      const p = await d.getPage(1);
      const v0 = p.getViewport({ scale: 1 });
      const v = p.getViewport({ scale: (132 / v0.width) * (window.devicePixelRatio || 1) });
      cv.width = v.width;
      cv.height = v.height;
      await p.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
      d.destroy();
    } catch (e) {
      console.warn(e);
    }
  };
  function grouped(onPick, only = null) {
    const favs = typeof Favs !== 'undefined' ? Favs.list().filter(id => !only || only.includes(id)) : [];
    const fav = favs.length
      ? h(
          'div',
          { class: 'wb-group favs', style: { '--cat': '#D98A00' } },
          h('div', { class: 'wb-gt' }, ic('star', 13), 'Preferiti'),
          h(
            'div',
            { class: 'wb-tools' },
            favs.map(id => toolCard(id, () => onPick(id))),
          ),
        )
      : null;
    return [
      fav,
      ...GROUPS.map(([label, ids, sub]) => {
        const list = ids.filter(id => (!only || only.includes(id)) && !favs.includes(id));
        if (!list.length) return null;
        const cs = typeof CAT_STYLE !== 'undefined' ? CAT_STYLE[label] : null;
        return h(
          'div',
          { class: 'wb-group' + (label === FISCAL_GROUP ? ' fiscal' : '') + (cs ? '' : ' plain'), style: cs ? { '--cat': cs[0] } : null },
          h(
            'div',
            { class: 'wb-gt' },
            cs ? h('i', { class: 'tcat-dot', 'aria-hidden': 'true' }) : null,
            cs ? cs[1] : label,
            sub && !cs ? h('span', {}, sub) : null,
          ),
          h(
            'div',
            { class: 'wb-tools' },
            list.map(id => toolCard(id, () => onPick(id))),
          ),
        );
      }),
    ].filter(Boolean);
  }
  function funzioni(ids, onPick, cosa, primi = []) {
    if (!ids.length) return h('p', { class: 'wb-none' }, 'Nessuno strumento lavora su questo tipo di file. Cerca tra tutti i servizi qui sotto.');
    if (typeof Orbita !== 'undefined' && Orbita.funzioni) return Orbita.funzioni(ids, onPick, cosa, primi);
    return h('div', {}, h('div', { class: 'wb-q' }, 'Cosa vuoi fare?'), ...grouped(onPick, ids));
  }
  function draw() {
    if (attivo.S) {
      const v = cur();
      const cv = h('canvas', { class: 'wb-thumb' });
      thumb(cv, v.bytes);
      box.replaceChildren(
        h(
          'div',
          { class: 'wb-doc' },
          h('div', { class: 'wb-thumbw' }, cv),
          h(
            'div',
            { class: 'wb-docinfo' },
            h('span', { class: 'wb-k' }, 'Documento aperto'),
            h('h2', { title: v.name }, v.name),
            h(
              'p',
              { class: 'muted small' },
              [
                v.pages ? plural(v.pages, 'pagina', 'pagine') : null,
                fmtSize(v.bytes.length),
                attivo.S.versions.length > 1 ? `versione ${numero(v)} (${v.label})` : null,
              ]
                .filter(Boolean)
                .join(' · '),
            ),
            h('p', { class: 'wb-hint' }, 'Il documento resta aperto: passi da uno strumento all’altro e le modifiche si sommano.'),
            h(
              'div',
              { class: 'row wb-docacts' },
              h(
                'button',
                { class: 'btn sm primary wb-riprendi', style: { gridColumn: '1/-1' }, onclick: () => nav('documento') },
                ic('eye', 15),
                'Riprendi il lavoro',
              ),
              h('button', { class: 'btn sm', onclick: downloadCurrent }, ic('download', 15), 'Scarica'),
              h('button', { class: 'btn sm', onclick: printCurrent }, ic('print', 15), 'Stampa'),
              h('button', { class: 'btn sm ghost', onclick: () => input.click() }, ic('upload', 15), 'Apri un altro file'),
              h(
                'button',
                {
                  class: 'btn sm ghost',
                  onclick: async () => {
                    if (await closeDoc()) {
                      attivo.WB = [];
                      draw();
                    }
                  },
                },
                ic('x', 15),
                'Chiudi',
              ),
              input,
            ),
          ),
        ),
        insightBox(v),
        funzioni(compatibili([{ name: v.name, type: 'application/pdf' }]), id => go(id), 'questo PDF'),
      );
      return;
    }
    if (attivo.WB.length) {
      const kinds = attivo.WB.map(kindOf);
      const sug = suggest(attivo.WB);
      box.replaceChildren(
        h(
          'div',
          { class: 'wb-head' },
          h(
            'div',
            {},
            h('span', { class: 'wb-k' }, 'File caricati'),
            h('h2', {}, `Cosa vuoi fare con ${attivo.WB.length === 1 ? 'questo file' : `questi ${attivo.WB.length} file`}?`),
          ),
          h(
            'button',
            {
              class: 'btn ghost sm',
              onclick: () => {
                attivo.WB = [];
                if (typeof Projects !== 'undefined') Projects.close();
                draw();
              },
            },
            ic('x', 15),
            'Ricomincia',
          ),
        ),
        h(
          'div',
          { class: 'wb-files' },
          attivo.WB.map((f, i) =>
            h(
              'div',
              { class: 'wb-file' },
              h('i', { class: 'wb-ext', style: { background: KIND_COLOR[kinds[i]] } }, (f.name.match(/\.([a-z0-9]{2,4})$/i)?.[1] || '?').toUpperCase()),
              h(
                'div',
                { class: 'wb-fn' },
                h('b', { title: f.name }, f.name),
                h('span', { class: 'small muted' }, `${KIND_LABEL[kinds[i]]} · ${fmtSize(f.size)}`),
              ),
              iconBtn('x', 'Togli', () => {
                attivo.WB.splice(i, 1);
                draw();
              }),
            ),
          ),
          h('button', { class: 'wb-add', onclick: () => input.click() }, ic('plus', 16), 'Aggiungi file'),
          input,
        ),
        funzioni(compatibili(attivo.WB), id => openWith(id), attivo.WB.length === 1 ? 'questo file' : 'questi file', sug),
      );
      return;
    }
    const dz = h(
      'div',
      { class: 'wb-drop', onclick: () => input.click() },
      h('div', { class: 'dz-ic' }, ic('upload', 30)),
      h(
        'div',
        {},
        h('h2', { class: 'dz-t' }, h('span', { class: 'dz-mouse' }, 'Trascina qui il tuo file'), h('span', { class: 'dz-touch' }, 'Apri un documento')),
        h(
          'p',
          {},
          'PDF, foto, bilanci XBRL, file firmati .p7m. Poi scegli cosa farci, uno strumento alla volta.',
          IS_TOUCH
            ? null
            : h(
                'span',
                { class: 'dz-kbd' },
                ' Premi ',
                h('kbd', {}, /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K'),
                ' per cercare uno strumento.',
              ),
        ),
      ),
      h('button', { type: 'button', class: 'btn primary dz-pick' }, ic('file', 18), 'Scegli il file'),
      cameraButton(f => addFiles(f), { label: 'Fotografa un documento' }),
      typeof Cloud !== 'undefined'
        ? h(
            'button',
            {
              class: 'btn sm ghost dz-cloud cloud-btn',
              title: 'Apri dal cloud',
              onclick: async e => {
                e.stopPropagation();
                const f = await Cloud.pick({ multiple: true });
                if (f?.length) addFiles(f);
              },
            },
            ic('cloud', 15),
            'Apri dal cloud',
          )
        : null,
      h(
        'span',
        { class: 'dz-note' },
        ic('shield', 14),
        IS_SITE ? 'Elaborato nel browser, senza caricamenti su un server' : 'Resta sul tuo dispositivo: nessun caricamento online',
      ),
      input,
    );
    // l'animazione arriva col suo modulo (fuori dall'avvio): se non c'è ancora, la pagina si ridisegna appena arriva
    if (!Moduli.Promo)
      carica('Promo')
        .then(() => {
          if (box.isConnected && !box.querySelector('.wb-start.with-pv')) draw();
        })
        .catch(() => {});
    // l'anteprima «Come funziona» (56 nodi e le sue animazioni) si costruisce la prima volta che il riquadro si vede: nella
    // home a orbita resta nascosto finché non si apre. Il ResizeObserver risponde dopo l'impaginazione e prima del disegno,
    // quindi il riquadro non compare mai senza (fase 3.6)
    const conPv = !!Moduli.Promo;
    const rs = typeof Resume !== 'undefined' ? Resume.card(() => draw()) : null;
    const quick = quickChips();
    const start = h('div', { class: 'wb-start' + (conPv ? ' with-pv' : '') }, dz);
    box.replaceChildren(...[typeof InstallTip !== 'undefined' ? InstallTip.el() : null, rs, quick, start].filter(Boolean));
    if (conPv) {
      const metti = () => {
        const pv = Moduli.Promo.card('flow', { hue: 'var(--accent)', title: 'file360' });
        if (pv) start.append(pv);
      };
      if (typeof ResizeObserver === 'undefined') metti();
      else {
        const ro = new ResizeObserver(es => {
          if (!es.some(e => e.contentRect.width > 0)) return;
          ro.disconnect();
          if (start.isConnected) metti();
        });
        ro.observe(start);
      }
    }
  }
  // i preferiti sopra il riquadro: la sezione c'è solo quando hai messo almeno una stellina
  function quickChips() {
    const favs = (typeof Favs !== 'undefined' ? Favs.list() : []).filter(id => TOOLS[id]);
    if (!favs.length) return null;
    return h(
      'section',
      { class: 'home-favs', 'aria-labelledby': 'hf-h' },
      h(
        'div',
        { class: 'hf-head' },
        h('h2', { id: 'hf-h' }, ic('star', 14), 'I tuoi preferiti'),
        h('span', { class: 'hf-sub' }, plural(favs.length, 'strumento', 'strumenti') + ' · la stellina nell’elenco li toglie'),
      ),
      h(
        'div',
        { class: 'hf-l' },
        favs.map(id => {
          const t = TOOLS[id];
          const a = h(
            'a',
            {
              class: 'hf-t',
              href: urlFor(id),
              draggable: 'false',
              dataset: { id },
              style: { '--hue': t.hue },
              title: t.desc,
              onclick: e => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
                e.preventDefault();
                go(id);
              },
            },
            h('span', { class: 'led', 'aria-hidden': 'true' }),
            h('span', { class: 't-ic', 'aria-hidden': 'true' }, ic(t.icon, 18)),
            h('span', { class: 'hf-n' }, t.title),
          );
          if (typeof dropOpens === 'function') dropOpens(a, id);
          return a;
        }),
      ),
    );
  }
  /* —— riconoscimento al caricamento: cosa ho notato e cosa conviene fare —— */
  let insOff = null;
  function insightBox(v) {
    insOff?.();
    insOff = null;
    const box2 = h('div', { class: 'wb-ins', 'aria-live': 'polite' });
    // l'analisi già pronta (versione già vista) arriva subito, prima che il riquadro sia sulla pagina: si aspetta che
    // ci sia, invece di perderla (era il riquadro vuoto dopo Ruota, Proteggi, Oscura…); un riquadro già tolto si ignora
    let visto = false,
      attese = 0;
    const paint = (f, DocInsight) => {
      if (box2.isConnected) visto = true;
      else {
        if (!visto && attese++ < 120) requestAnimationFrame(() => paint(f, DocInsight));
        return;
      }
      const adv = DocInsight.advise(f),
        sum = DocInsight.summary(f);
      box2.replaceChildren(
        h(
          'div',
          { class: 'wb-ins-h' },
          f.done ? ic('check', 15, 2.6) : h('span', { class: 'jp-spin' }),
          h('b', {}, f.done ? (adv.length ? 'Cosa ho notato' : 'Nessun intervento necessario') : 'Analisi del documento…'),
          sum ? h('span', { class: 'muted small' }, sum) : null,
        ),
        ...adv
          .slice(0, 6)
          .map(a =>
            h(
              'div',
              { class: 'wb-ins-row', style: { '--hue': TOOLS[a.tool].hue } },
              h('span', { class: 't-ic' }, ic(TOOLS[a.tool].icon, 17)),
              h('span', { class: 'wb-ins-t' }, a.text),
              h('button', { class: 'btn sm', onclick: () => go(a.tool) }, a.cta, ic('arrow', 14)),
            ),
          ),
        ...(f.done && !adv.length
          ? [
              h(
                'div',
                { class: 'muted small', style: { padding: '2px 4px 4px' } },
                'Il documento ha già il testo, nessuna pagina storta, un peso contenuto: scegli tu cosa fare.',
              ),
            ]
          : []),
      );
    };
    const sub = osservaDoc(v.bytes, paint);
    insOff = sub.off;
    return box2;
  }
  function openWith(id) {
    const t = TOOLS[id];
    const usable = attivo.WB.filter(f => t.anyFile || isPdf(f) || (/image/.test(t.accept) && isImage(f)));
    if (!usable.length) return toast(`${t.title} non lavora con questi file.`, 'error');
    if (!t.multiple && usable.length > 1) toast(`${t.short} lavora su un file alla volta: apro «${usable[0].name}».`);
    attivo.WB = [];
    handoff(id, t.multiple ? usable : [usable[0]]);
  }
  draw();
  const redraw = () => {
    if (box.isConnected) draw();
  };
  listeners.add(redraw);
  onLeave(() => listeners.delete(redraw));
  // preferiti cambiati: si riordinano le schede (con il documento aperto) o l'accesso rapido
  const favRedraw = () => {
    if (!box.isConnected) return;
    if (attivo.S || attivo.WB.length) draw();
    else {
      const q = box.querySelector('.home-favs'),
        n = quickChips();
      if (q && n) q.replaceWith(n);
      else if (q) q.remove();
      else if (n) box.querySelector('.wb-start')?.before(n);
    }
  };
  if (typeof Favs !== 'undefined') {
    Favs.on(favRedraw);
    onLeave(() => Favs.off(favRedraw));
  }
  return box;
}
