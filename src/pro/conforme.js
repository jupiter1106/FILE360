import { openPdf, sec, workspace } from '../app/attrezzi-pdf.js';
import { checkbox, pdfSafe, saveDoc, seg, showResult, toast } from '../app/avvio.js';
import { aggiungiStile, h, ic } from '../app/fondamenta.js';
import { Impose, MMPT } from '../app/impose.js';
import { withBusy } from '../app/lavori.js';
import { PDFDocument, PDFLib, StandardFonts } from '../app/librerie.js';
import { onLeave } from '../app/navigazione.js';
import { Viewer } from '../app/visore.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-conforme.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-conforme');
/* Copia conforme e timbri */
/* ---------- i miei timbri: immagini PNG trasparenti salvate in questo browser (da «Immagine in SVG»), per Copia conforme e Modifica ---------- */
export const Stamps = (() => {
  const K = 'file360.stamps';
  const list = () => {
    try {
      return JSON.parse(localStorage.getItem(K) || '[]');
    } catch {
      return [];
    }
  };
  const save = l => {
    try {
      localStorage.setItem(K, JSON.stringify(l));
      return true;
    } catch {
      toast('Spazio del browser pieno: togli un timbro prima di salvarne un altro.', 'error');
      return false;
    }
  };
  const add = s => {
    const l = list();
    l.unshift({ id: Date.now().toString(36), at: Date.now(), ...s });
    return save(l.slice(0, 12));
  };
  const remove = id => save(list().filter(x => x.id !== id));
  return { list, add, remove };
})();

/* ---------- copia conforme: dicitura di conformità con luogo, data, nome, impronta del file; poi la firma ---------- */
// {nome} comprende il titolo scelto da chi attesta (Avv., Dott., …): nessun titolo è scritto da solo
const CONFORME = [
  [
    'avv',
    'Avvocato',
    'Il sottoscritto {nome} attesta, ai sensi dell’art. 196-octies delle disposizioni di attuazione del codice di ' +
      'procedura civile, che la presente copia {copia}, composta da {pagine}, è conforme all’originale {orig} dal quale è stata estratta.',
  ],
  [
    'not',
    'Notaio',
    'Copia {copia} conforme all’originale {orig}, composta da {pagine}, che si rilascia per gli usi consentiti dalla legge (art. 22 e 23 del D.Lgs. 82/2005, Codice dell’amministrazione digitale).',
  ],
  [
    'pa',
    'Pubblica amministrazione',
    'Si attesta che la presente copia {copia}, composta da {pagine}, è conforme all’originale {orig} conservato agli atti ' +
      'di questo ufficio (art. 18 del D.P.R. 445/2000 e art. 22 e 23 del D.Lgs. 82/2005).',
  ],
  [
    'dsan',
    'Dichiarazione del privato',
    'Il/la sottoscritto/a {nome}, consapevole delle sanzioni penali previste dall’art. 76 del D.P.R. 445/2000 per le ' +
      'dichiarazioni false, dichiara ai sensi degli artt. 19 e 47 del medesimo decreto che la presente copia, composta da ' +
      '{pagine}, è conforme all’originale in suo possesso.',
  ],
  ['lib', 'Testo libero', 'Copia conforme all’originale.'],
];

const TITOLI = ['Avv.', 'Dott.', 'Dott.ssa', 'Ing.', 'Arch.', 'Geom.', 'Rag.', 'Notaio'];

async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// testo a capo nella larghezza (pdf-lib)
function wrapPdf(font, text, size, width) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      const t = line ? line + ' ' + w : w;
      if (font.widthOfTextAtSize(t, size) > width && line) {
        out.push(line);
        line = w;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

export async function startConforme(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]), { apre: true });
  if (!doc) throw new Error('Impossibile aprire il file');
  const N = doc.numPages,
    hash = await sha256Hex(doc.bytes);
  let mem = {};
  try {
    mem = JSON.parse(localStorage.getItem('file360.conforme') || '{}');
  } catch {}
  const st = {
    tpl: mem.tpl || 'avv',
    nome: mem.nome || '',
    titolo: mem.titolo || '',
    luogo: mem.luogo || '',
    data: new Date().toLocaleDateString('it-IT'),
    copia: 'informatica',
    orig: 'analogico',
    where: mem.where || 'last',
    sign: mem.sign ?? true,
    hashOn: mem.hashOn ?? true,
    stamp: '',
    text: '',
  };
  const pagine = () => (N === 1 ? '1 pagina' : `${N} pagine`);
  const fill = t =>
    t
      .replace(/\{nome\}/g, [st.titolo.trim(), st.nome || '……………'].filter(Boolean).join(' '))
      .replace(/\{copia\}/g, st.copia)
      .replace(/\{orig\}/g, st.orig)
      .replace(/\{pagine\}/g, pagine());
  const tplText = () => (CONFORME.find(x => x[0] === st.tpl) || CONFORME[0])[2];
  st.text = mem.text && mem.tpl === st.tpl ? mem.text : fill(tplText());
  const ta = h(
    'textarea',
    {
      class: 'input conf-text',
      rows: 7,
      oninput: () => {
        st.text = ta.value;
        st.custom = true;
        draw();
      },
    },
    st.text,
  );
  const refill = () => {
    if (!st.custom) {
      st.text = fill(tplText());
      ta.value = st.text;
    }
    draw();
  };
  const inp = (label, key, attrs = {}) =>
    h(
      'label',
      { class: 'field' },
      label,
      h('input', {
        class: 'input',
        value: st[key],
        ...attrs,
        oninput: e => {
          st[key] = e.target.value;
          refill();
        },
      }),
    );
  // il titolo serve solo alle diciture che riportano il nome di chi attesta
  const conNome = () => tplText().includes('{nome}');
  const titolo = inp('Titolo davanti al nome (facoltativo)', 'titolo', { list: 'conf-titoli', placeholder: 'es. Avv., Dott., Geom.', autocomplete: 'off' });
  titolo.append(
    h(
      'datalist',
      { id: 'conf-titoli' },
      TITOLI.map(t => h('option', { value: t })),
    ),
  );
  titolo.hidden = !conNome();
  // scelte con etichette lunghe: su due colonne, così stanno tutte nel pannello
  const griglia = el => {
    el.classList.add('conf-scelte');
    return el;
  };
  const footer = () => [st.luogo && st.data ? `${st.luogo}, ${st.data}` : st.data, st.nome].filter(Boolean);
  const viewer = new Viewer(doc, { onOverlay: drawPreview, fit: innerWidth <= 640 ? 'width' : 'page' });
  onLeave(() => viewer.destroy());
  function drawPreview(idx, ov, k) {
    ov.replaceChildren();
    const show = st.where === 'every' || (st.where === 'last' && idx === N - 1) || (st.where === 'first' && idx === 0);
    if (st.where === 'every')
      ov.append(
        h(
          'div',
          { class: 'conf-mini', style: { right: 12 * MMPT * k + 'px', bottom: 8 * MMPT * k + 'px', fontSize: 7 * k + 'px' } },
          `Copia conforme all’originale · pag. ${idx + 1} di ${N}`,
        ),
      );
    if ((show && st.where !== 'every') || (st.where === 'every' && idx === N - 1))
      ov.append(
        h(
          'div',
          { class: 'conf-box', style: { left: 15 * MMPT * k + 'px', right: 15 * MMPT * k + 'px', bottom: 14 * MMPT * k + 'px', fontSize: 8.5 * k + 'px' } },
          h('div', {}, st.text),
          h('div', { class: 'conf-f' }, footer().join(' · ')),
          st.sign ? h('div', { class: 'conf-s' }, 'Firma') : null,
        ),
      );
    if (st.where === 'page' && idx === N - 1)
      ov.append(h('div', { class: 'conf-note', style: { fontSize: 11 * k + 'px' } }, 'La dicitura va in una pagina in più, in fondo'));
    if (st.where === 'separate' && idx === 0)
      ov.append(
        h(
          'div',
          { class: 'conf-note', style: { fontSize: 11 * k + 'px' } },
          'Il PDF resta com’è: l’attestazione è un file a parte, con l’impronta di questo file',
        ),
      );
  }
  const draw = () => viewer.refresh();
  const stamps = Stamps.list();
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('stamp', 18), 'Crea la copia conforme');
  workspace(
    stage,
    h('div', { class: 'ws-main vw' }, viewer.el),
    [
      sec(
        'Chi attesta',
        griglia(
          seg(
            CONFORME.map(([id, l]) => [id, l]),
            st.tpl,
            v => {
              st.tpl = v;
              st.custom = false;
              titolo.hidden = !conNome();
              refill();
            },
          ),
        ),
      ),
      inp(st.tpl === 'not' ? 'Notaio (nome e cognome)' : st.tpl === 'pa' ? 'Funzionario (nome, cognome e qualifica)' : 'Nome e cognome', 'nome', {
        autocomplete: 'name',
      }),
      titolo,
      h('div', { class: 'row' }, inp('Luogo', 'luogo', { autocomplete: 'address-level2' }), inp('Data', 'data')),
      sec(
        'La copia',
        seg(
          [
            ['informatica', 'Copia informatica'],
            ['analogica', 'Copia cartacea'],
          ],
          st.copia,
          v => {
            st.copia = v;
            refill();
          },
        ),
        seg(
          [
            ['analogico', 'Originale cartaceo'],
            ['informatico', 'Originale informatico'],
          ],
          st.orig,
          v => {
            st.orig = v;
            refill();
          },
        ),
      ),
      sec(
        'Dicitura (puoi correggerla)',
        ta,
        h(
          'div',
          { class: 'muted small' },
          'Controlla sempre il riferimento normativo per il tuo caso: il testo è un modello, la responsabilità della dichiarazione resta di chi firma.',
        ),
      ),
      sec(
        'Dove',
        griglia(
          seg(
            [
              ['last', 'In calce all’ultima pagina'],
              ['every', 'Su ogni pagina'],
              ['page', 'Pagina in più'],
              ['separate', 'Documento separato'],
            ],
            st.where,
            v => {
              st.where = v;
              draw();
            },
          ),
        ),
        h(
          'div',
          { class: 'muted small' },
          'Su ogni pagina: una riga breve su ciascuna e la dicitura completa sull’ultima. Documento separato: il PDF non cambia; l’attestazione cita il nome del file e la sua impronta.',
        ),
      ),
      sec(
        '',
        checkbox(
          'Impronta del file (SHA-256)',
          st.hashOn,
          v => {
            st.hashOn = v;
          },
          hash.slice(0, 16) + '…' + hash.slice(-8),
        ),
        checkbox(
          'Spazio per la firma autografa',
          st.sign,
          v => {
            st.sign = v;
            draw();
          },
          'Spegnilo se firmerai digitalmente.',
        ),
        stamps.length
          ? h(
              'label',
              { class: 'field' },
              'Timbro',
              h(
                'select',
                {
                  class: 'input',
                  onchange: e => {
                    st.stamp = e.target.value;
                  },
                },
                h('option', { value: '' }, 'Nessuno'),
                stamps.map(s => h('option', { value: s.id }, s.name || 'Timbro')),
              ),
            )
          : h('div', { class: 'muted small' }, 'Puoi aggiungere il tuo timbro: crealo da una foto con «Immagine in SVG» e salvalo tra i tuoi timbri.'),
      ),
    ],
    [runBtn],
  );
  requestAnimationFrame(() => viewer.render());
  async function run() {
    if (!st.nome.trim() && st.tpl !== 'lib' && st.tpl !== 'not' && st.tpl !== 'pa') return toast('Scrivi il nome di chi attesta', 'error');
    try {
      localStorage.setItem(
        'file360.conforme',
        JSON.stringify({
          tpl: st.tpl,
          nome: st.nome,
          titolo: st.titolo,
          luogo: st.luogo,
          where: st.where,
          sign: st.sign,
          hashOn: st.hashOn,
          text: st.custom ? st.text : '',
        }),
      );
    } catch {}
    await withBusy(
      'Preparazione della copia conforme…',
      async () => {
        const separate = st.where === 'separate';
        const pdf = separate ? await PDFDocument.create() : await PDFDocument.load(doc.bytes, { ignoreEncryption: true, updateMetadata: false });
        const font = await pdf.embedFont(StandardFonts.Helvetica),
          bold = await pdf.embedFont(StandardFonts.HelveticaBold),
          safe = s => pdfSafe(font, s);
        let stampImg = null;
        const sObj = stamps.find(s => s.id === st.stamp);
        if (sObj) stampImg = await pdf.embedPng(sObj.png);
        const block = async (pg, x, y, w, { title = null } = {}) => {
          const L = wrapPdf(font, st.text, 9, w - 16),
            f = footer(),
            extra = st.hashOn ? wrapPdf(font, `Impronta SHA-256 del file «${doc.name}»: ${hash}`, 6.5, w - 16) : [];
          const hh = (title ? 18 : 0) + L.length * 12 + 10 + (f.length ? 13 : 0) + extra.length * 8.5 + (st.sign || stampImg ? 34 : 0) + 14;
          pg.drawRectangle({ x, y, width: w, height: hh, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0.35, 0.35, 0.42), borderWidth: 0.7 });
          let ty = y + hh - 16;
          if (title) {
            pg.drawText(safe(title), { x: x + 8, y: ty, size: 10, font: bold });
            ty -= 18;
          }
          for (const l of L) {
            pg.drawText(safe(l), { x: x + 8, y: ty, size: 9, font });
            ty -= 12;
          }
          ty -= 4;
          if (f.length) {
            pg.drawText(safe(f.join(' · ')), { x: x + 8, y: ty, size: 9, font: bold });
            ty -= 13;
          }
          for (const l of extra) {
            pg.drawText(safe(l), { x: x + 8, y: ty, size: 6.5, font, color: PDFLib.rgb(0.35, 0.35, 0.4) });
            ty -= 8.5;
          }
          if (stampImg) {
            const sh = 30,
              sw = (stampImg.width / stampImg.height) * sh;
            pg.drawImage(stampImg, { x: x + w - 8 - sw - (st.sign ? 130 : 0), y: y + 8, width: sw, height: sh });
          }
          if (st.sign) {
            pg.drawLine({ start: { x: x + w - 128, y: y + 14 }, end: { x: x + w - 10, y: y + 14 }, thickness: 0.6, color: PDFLib.rgb(0.3, 0.3, 0.3) });
            pg.drawText(safe('Firma'), { x: x + w - 128, y: y + 4, size: 6.5, font, color: PDFLib.rgb(0.45, 0.45, 0.5) });
          }
          return hh;
        };
        if (separate) {
          const pg = pdf.addPage([595.28, 841.89]);
          const m = 56;
          pg.drawText(safe('Attestazione di conformità'), { x: m, y: 770, size: 16, font: bold });
          pg.drawText(safe(`Documento: ${doc.name} (${pagine()})`), { x: m, y: 744, size: 10, font });
          await block(pg, m, 520, 595.28 - 2 * m);
        } else {
          const pages = pdf.getPages();
          if (st.where === 'every')
            pages.forEach((pg, i) => {
              const { width: W } = pg.getSize();
              const t = safe(`Copia conforme all’originale · pag. ${i + 1} di ${N}${st.nome ? ' · ' + st.nome : ''}`);
              pg.drawText(t, { x: W - 12 * MMPT - font.widthOfTextAtSize(t, 7), y: 8 * MMPT, size: 7, font, color: PDFLib.rgb(0.25, 0.25, 0.3) });
            });
          if (st.where === 'page') {
            const last = pages[N - 1].getSize();
            const pg = pdf.addPage([last.width, last.height]);
            pg.drawText(safe('Attestazione di conformità'), { x: 56, y: last.height - 70, size: 15, font: bold });
            await block(pg, 56, last.height - 330, last.width - 112);
          } else {
            const idx = N - 1,
              pg = pages[idx],
              { width: W, height: H } = pg.getSize(),
              w = Math.min(W - 30 * MMPT, 150 * MMPT);
            // spazio libero in fondo all'ultima pagina, altrimenti una pagina in più
            let free = 0;
            try {
              const cb = await Impose.contentBox(doc.pdfjs, idx + 1);
              free = cb ? H - (cb.y + cb.h) : H;
            } catch {}
            const need = 34 + wrapPdf(font, st.text, 9, w - 16).length * 12 + (st.hashOn ? 26 : 0) + (st.sign ? 34 : 0) + 30;
            if (free > need + 14 * MMPT) await block(pg, (W - w) / 2, 12 * MMPT, w);
            else {
              const p2 = pdf.addPage([W, H]);
              await block(p2, (W - w) / 2, H - 20 * MMPT - need, w);
            }
          }
        }
        const out = await saveDoc(pdf),
          name = separate ? `${doc.base} - attestazione di conformità.pdf` : `${doc.base} - copia conforme.pdf`;
        const file = new File([out], name, { type: 'application/pdf' });
        showResult(
          [
            {
              name,
              bytes: out,
              info: separate ? 'Attestazione su documento separato' : st.where === 'every' ? 'Dicitura su ogni pagina' : 'Dicitura di conformità',
            },
          ],
          {
            title: 'Copia conforme pronta',
            note: separate
              ? 'Allega l’attestazione insieme al file originale, senza modificarlo: l’impronta li collega.'
              : 'Per il deposito telematico firma digitalmente il file (PAdES o CAdES).',
          },
        );
      },
      { job: true },
    );
  }
}
