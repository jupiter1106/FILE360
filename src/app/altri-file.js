import { controlla } from './altri-file/controlla.js';
import { nuoviMotori, preparaPassi } from './altri-file/passi.js';
import { openPdf, tick } from './attrezzi-pdf.js';
import { OPEN_MODALS, Stato, carica, checkbox, modal, plural, showResult, stripExt, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_TOUCH, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { uniqueNames } from './ocr-strumento.js';
/* =====================================================================
   Gli stessi passaggi su altri PDF: dai passaggi del documento aperto si scelgono fino a 20 file, e ognuno esce come se lo si
   fosse fatto a mano, con le stesse scelte. I file scelti e il documento aperto non cambiano.
   passi.js: che cosa si può ripetere e come; controlla.js: le pagine oscurate da guardare prima di scaricare.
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
          const d = await openPdf(f);
          d.pdfjs.destroy();
          // ciò che è scritto nei campi del modulo sta nella pagina, come per gli strumenti
          const { campiInTesto } = await carica('campiInTesto'),
            r = await campiInTesto(d.bytes).catch(() => null);
          file.push({ nome: d.name || f.name, base: stripExt(f.name), bytes: r?.bytes || d.bytes, k: 0, fatti: [], note: [], oscurato: null });
        } catch (e) {
          errori.push(`${f.name} (${e.message})`);
        }
      }
    },
    { dopo: 300 },
  );
  return { file, errori };
}

/* porta avanti i file fino alla fine, o fino a un oscuramento da ricontrollare. false: annullato */
async function avanti(file, passi, errori) {
  const daFare = file.filter(f => !f.errore && (f.k < passi.length || f.oscurato?.corretto)),
    motori = nuoviMotori();
  if (!daFare.length) return true;
  let bene = false;
  await withBusy(
    `Gli stessi passaggi su ${plural(file.length, 'PDF', 'PDF')}…`,
    async () => {
      try {
        for (const [i, f] of daFare.entries()) {
          const da = f.k;
          try {
            while (f.k < passi.length || f.oscurato?.corretto) {
              Busy.check();
              const corregge = f.oscurato?.corretto,
                p = passi[corregge ? f.k - 1 : f.k],
                fatto = (f.k - da) / Math.max(1, passi.length - da);
              Busy.tappa = (x, m) => [
                (i + fatto + (x || 0) / Math.max(1, passi.length - da)) / daFare.length,
                `${daFare.length > 1 ? `${i + 1} di ${daFare.length} · ` : ''}${f.nome} · ${p.v.label}${m ? ` · ${m}` : ''}`,
              ];
              Busy.set(0, '');
              if (corregge) await p.correggi(f);
              else {
                const r = await p.fai(f, motori);
                f.k++;
                if (r.niente) f.note.push(r.niente === true ? `«${p.v.label}» non serviva` : r.niente);
                if (r.bytes) {
                  f.bytes = r.bytes;
                  f.fatti.push(p.v.label);
                }
                if (r.nota) f.note.push(r.nota);
                if (f.oscurato && !f.oscurato.visto) break; // si guarda, poi si va avanti
              }
              await tick();
            }
          } catch (e) {
            if (e?.cancel || Busy.cancelled) throw e;
            console.warn('stessi passaggi', f.nome, e);
            f.errore = e.message || 'non riuscito';
            errori.push(`${f.nome} (${passi[Math.min(f.k, passi.length - 1)].v.label}: ${f.errore})`);
          }
        }
        bene = true;
      } finally {
        Busy.tappa = null;
        motori.chiudi();
      }
    },
    { cancellable: true, tool: passi[0].v.tool, subject: plural(file.length, 'PDF', 'PDF'), onCancel: () => motori.chiudi() },
  );
  return bene;
}

// il lavoro può essere finito mentre si faceva altro: la finestra si apre quando non copre niente
async function quandoLibero() {
  while (OPEN_MODALS.size || Busy.el) await new Promise(r => setTimeout(r, 400));
}

export async function rifaiSu(scelti, passi) {
  const troppi = scelti.length - MASSIMO,
    { file, errori } = await apriTutti([...scelti].slice(0, MASSIMO));
  while (file.some(f => !f.errore)) {
    if (!(await avanti(file, passi, errori))) return null;
    await quandoLibero();
    const daVedere = file.filter(f => !f.errore && f.oscurato && !f.oscurato.visto);
    if (daVedere.length && !(await controlla(daVedere))) return null;
    if (!file.some(f => !f.errore && (f.k < passi.length || f.oscurato?.corretto))) break;
  }
  const buoni = file.filter(f => !f.errore);
  if (!buoni.length) {
    Errors.show(new Error(`Nessun file elaborato: ${errori.join('; ')}`));
    return null;
  }
  const nomi = uniqueNames(buoni.map(f => `${f.base}${f.fatti.length ? '-modificato' : ''}.pdf`)),
    outs = buoni.map((f, i) => ({
      name: nomi[i],
      bytes: f.bytes,
      info: [f.fatti.length ? '' : 'niente da cambiare', ...f.note, f.oscurato?.avviso].filter(Boolean).join(' · '),
    })),
    avvisi = buoni.filter(f => f.oscurato?.avviso);
  showResult(outs, {
    title: buoni.length === 1 ? 'PDF pronto' : `${buoni.length} PDF pronti`,
    zipName: 'stessi-passaggi.zip',
    note: [
      `Stessi passaggi di «${passi.nome}»: ${passi.map(p => p.v.label.replace(/^[A-Z](?=[a-zà-ù])/, c => c.toLowerCase())).join(', ')}.`,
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

/* la finestra: che cosa si ripete, che cosa no e perché, poi i file (scelti o trascinati) */
export async function altriFile() {
  if (Stato.strumento && Flow.dirty() && !(await Flow.applyPending(null))) return;
  const { si, no } = (await withBusy('Guardo i passaggi…', () => preparaPassi(Flow.pila()), { dopo: 300 })) || { si: [], no: [] };
  if (!Flow.active()) return;
  const via = new Set(),
    campo = h('input', { type: 'file', accept: '.pdf,.p7m,application/pdf', multiple: true, hidden: true, onchange: () => parti(campo.files) }),
    scegli = h('button', { type: 'button', class: 'btn primary', onclick: () => campo.click() }, ic('file', 16), 'Scegli i PDF'),
    parti = scelti => {
      const l = [...scelti].filter(f => /\.(pdf|p7m)$/i.test(f.name) || f.type === 'application/pdf'),
        passi = si.filter(p => !via.has(p));
      if (!passi.length || !scelti.length) return;
      if (!l.length) return toast('Servono file PDF', 'error');
      m.close();
      rifaiSu(l, Object.assign(passi, { nome: Flow.current().name })).catch(e => Errors.show(e));
    };
  const m = modal(
    [
      h('h3', {}, 'Stessi passaggi su altri PDF'),
      h(
        'p',
        { class: 'muted small', style: { margin: '4px 0 14px' } },
        si.length
          ? `Scegli fino a ${MASSIMO} file: ognuno esce come se l’avessi fatto a mano, con le tue scelte. Il documento aperto e i file scelti non cambiano.`
          : 'I passaggi fatti finora valgono solo per questo documento. Si possono ripetere numeri di pagina, filigrana, compressione, PDF/A, OCR, Impagina, Migliora, Oscura e le pagine girate o tolte.',
      ),
      si.length
        ? h(
            'div',
            { style: { display: 'grid', gap: '10px' }, role: 'group', 'aria-label': 'Passaggi da ripetere' },
            si.map(p =>
              checkbox(
                p.v.label,
                true,
                on => {
                  on ? via.delete(p) : via.add(p);
                  scegli.disabled = via.size === si.length;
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
            no.map(p => h('div', {}, `${p.v.label}: ${p.perche}`)),
          )
        : null,
      campo,
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: '16px' } },
        si.length && !IS_TOUCH ? h('span', { class: 'muted small', style: { marginRight: 'auto' } }, 'Puoi anche trascinarli qui') : null,
        si.length ? scegli : h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Ho capito'),
      ),
    ],
    { width: 520 },
  );
  const box = scegli.closest('.modal');
  if (!box) return;
  for (const t of ['dragover', 'drop'])
    box.addEventListener(t, e => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      if (t === 'drop') parti(e.dataTransfer.files);
    });
  requestAnimationFrame(() => scegli.focus());
}
