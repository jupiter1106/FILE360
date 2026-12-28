import { pdfCifrato, pdfWithPages, showExtracted } from '../attrezzi-pdf.js';
import { Moduli, Stato, carica, loadLib, plural, saveDoc, showResult, stripExt, toast } from '../avvio.js';
import { contesto, risolvi } from '../comandi.js';
import { comprimiSotto, notaPeso } from '../comprimi.js';
import { Flow, changed, docAttivo } from '../documento-attivo.js';
import { h } from '../fondamenta.js';
import { Busy, withBusy } from '../lavori.js';
import { degrees } from '../librerie.js';
import { apriCon, apriSu, comePagine, inserisci } from '../menu-pagina.js';
import { nav } from '../navigazione.js';
import { riordinaPagine, spazza } from '../pdf-pagine.js';
/* Comandi di Ctrl+K: l'esecuzione. Ogni passo che cambia il documento prende i byte e restituisce { bytes, label, vai },
   senza toccare la pagina: così più passi si concatenano, e quelli pesanti girano in sottofondo mentre si lavora. */

// il nome del documento: quello aperto, o quello del file su cui si rifanno i passaggi (altri-file.js)
const nome = ctx => ctx?.nome || Flow.current()?.name || 'documento.pdf';
const detteBrevi = l => (l.length === 1 ? `Pagina ${l[0]}` : plural(l.length, 'pagina', 'pagine'));
const concorda = (l, una, tante) => (l.length === 1 ? una : tante);

const riordina = (pdf, ordine) =>
  riordinaPagine(
    pdf,
    ordine.map(i => pdf.getPage(i)),
  );
// via dal file, non solo dall'elenco (l: numeri dal più grande)
function togliPagine(pdf, l) {
  const via = l.map(n => pdf.getPage(n - 1));
  l.forEach(n => pdf.removePage(n - 1));
  spazza(pdf, via);
}
const suPdf = fa => async (bytes, c, ctx) => {
  const pdf = await loadLib(bytes),
    N = pdf.getPageCount();
  const r = await fa(pdf, c, { ...ctx, N }, N);
  return { bytes: await saveDoc(pdf), ...r };
};
const PASSI = {
  ruota: suPdf((pdf, c, ctx, N) => {
    const l = risolvi(c.pagine, N, ctx);
    for (const n of l) {
      const p = pdf.getPage(n - 1);
      p.setRotation(degrees((((p.getRotation().angle + c.gradi) % 360) + 360) % 360));
    }
    return { label: `${detteBrevi(l)} ${concorda(l, 'ruotata', 'ruotate')}`, vai: l.includes(ctx.pagina) ? ctx.pagina : l[0] };
  }),
  elimina: suPdf((pdf, c, ctx, N) => {
    const l = risolvi(c.pagine, N, ctx).sort((a, b) => b - a);
    if (l.length >= N) throw new Error('Il documento non può restare senza pagine');
    togliPagine(pdf, l);
    return { label: `${detteBrevi(l)} ${concorda(l, 'eliminata', 'eliminate')}`, vai: Math.min(l.at(-1), N - l.length) };
  }),
  tieni: suPdf((pdf, c, ctx, N) => {
    const l = new Set(risolvi(c.pagine, N, ctx));
    togliPagine(
      pdf,
      Array.from({ length: N }, (_, i) => N - i).filter(n => !l.has(n)),
    );
    return { label: `Tenute solo ${plural(l.size, 'pagina', 'pagine')}`, vai: 1 };
  }),
  duplica: suPdf(async (pdf, c, ctx, N) => {
    const l = risolvi(c.pagine, N, ctx).sort((a, b) => b - a);
    for (const n of l) pdf.insertPage(n, (await pdf.copyPages(pdf, [n - 1]))[0]);
    return { label: `${detteBrevi(l)} ${concorda(l, 'duplicata', 'duplicate')}`, vai: l.at(-1) + 1 };
  }),
  sposta: suPdf((pdf, c, ctx, N) => {
    const l = risolvi(c.pagine, N, ctx),
      altre = Array.from({ length: N }, (_, i) => i + 1).filter(n => !l.includes(n));
    let i = c.dove.inizio ? 0 : altre.length;
    if (c.dove.spec) {
      const q = risolvi(c.dove.spec, N, ctx),
        k = altre.indexOf(c.dove.dopo ? q.at(-1) : q[0]);
      if (k < 0) throw new Error('Le pagine da spostare e il punto dove metterle sono gli stessi');
      i = k + (c.dove.dopo ? 1 : 0);
    }
    altre.splice(i, 0, ...l);
    riordina(
      pdf,
      altre.map(n => n - 1),
    );
    return { label: `${detteBrevi(l)} ${concorda(l, 'spostata', 'spostate')}`, vai: i + 1 };
  }),
  inverti: suPdf((pdf, c, ctx, N) => {
    riordina(
      pdf,
      Array.from({ length: N }, (_, i) => N - 1 - i),
    );
    return { label: 'Ordine invertito', vai: 1 };
  }),
  bianca: suPdf((pdf, c, ctx, N) => {
    const n = c.dove === 'inizio' ? 0 : c.dove === 'fondo' ? N : risolvi(c.pagine, N, ctx).at(-1),
      p = pdf.getPage(Math.max(0, n - 1)),
      { width, height } = p.getSize();
    pdf.insertPage(n, p.getRotation().angle % 180 ? [height, width] : [width, height]);
    return { label: 'Pagina bianca aggiunta', vai: n + 1 };
  }),
  async numeri(bytes, c, ctx) {
    const { numeraPdf } = await carica('numeraPdf');
    return { bytes: await numeraPdf(bytes, c.opz, stripExt(nome(ctx))), tool: 'numeri' };
  },
  async filigrana(bytes, c) {
    const { Filigrana } = await carica('Filigrana');
    return { bytes: (await Filigrana.apply(bytes, c.opz)).bytes, tool: 'filigrana' };
  },
  async viaFiligrana(bytes) {
    const { Filigrana } = await carica('Filigrana');
    const r = await Filigrana.togli(bytes);
    return r.n
      ? { bytes: r.bytes, tool: 'filigrana', label: `Filigrana tolta da ${plural(r.n, 'pagina', 'pagine')}` }
      : { niente: 'Non trovo una filigrana che si possa togliere: se si vede, fa parte del disegno della pagina' };
  },
  async raddrizza(bytes, c, ctx, avanza) {
    const { Pipeline } = await carica('Pipeline');
    const r = await conMotore(w => Pipeline.orient(bytes, w, avanza));
    return r.n
      ? { bytes: r.bytes, label: `${plural(r.n, 'pagina raddrizzata', 'pagine raddrizzate')}`, tool: 'ruota' }
      : { niente: 'Le pagine sono già dritte' };
  },
  async comprimi(bytes, c, ctx, avanza) {
    const { openPdf } = await carica('openPdf');
    const d = await openPdf(Flow.fileAperto(bytes, nome(ctx)));
    try {
      if (c.limite && d.size <= c.limite) return { niente: 'Pesa già meno del limite: puoi inviarlo così' };
      const r = await comprimiSotto([d], c.limite, { da: c.da, gray: c.gray, avanza });
      if (r.esiti[0].invariato) return { niente: 'Il file è già alleggerito al massimo per questo livello' };
      return { bytes: r.esiti[0].bytes, tool: 'comprimi', nota: r.oltre ? notaPeso(r, c.limite) : '' };
    } finally {
      d.pdfjs.destroy?.();
    }
  },
  async ocr(bytes, c, ctx, avanza) {
    const { Pipeline } = await carica('Pipeline');
    const r = await conMotore(w => Pipeline.ocr(bytes, nome(ctx), w, avanza));
    return r.n ? { bytes: r.bytes, tool: 'ocr' } : { niente: 'Il testo c’è già in tutte le pagine: è già ricercabile' };
  },
  async pdfa(bytes, c, ctx, avanza) {
    const { Pipeline } = await carica('Pipeline');
    const r = await Pipeline.pdfa(bytes, nome(ctx), c.parte, avanza, c.opz);
    return r.already ? { niente: 'È già un PDF/A valido' } : { bytes: r.bytes, tool: 'pdfa', label: `Convertito in PDF/A-${c.parte}` };
  },
};
/* i passi che si rifanno da capo se cambia ciò che c'era prima (passaggi.js); gli altri si riportano sul lavoro già fatto */
const SI_RIFA = new Set(['numeri', 'filigrana', 'viaFiligrana', 'comprimi', 'pdfa']);
export const rifai = (bytes, passo, nomeFile) => PASSI[passo.fai](bytes, passo, nomeFile ? { nome: nomeFile } : null, (f, m) => Busy.set(f, m));
/* un comando sulle pagine, come lo si potrà rifare su un altro file: «le pari» restano le pari, «questa» e «le selezionate»
   diventano i loro numeri. Copiare e spostare pagine vale solo per il documento in cui lo si è chiesto */
const DI_NUOVO = new Set(['ruota', 'raddrizza', 'elimina', 'tieni', 'inverti', 'bianca']);
function daRifare({ fai, titolo, pagine, gradi, dove }, ctx) {
  if (!DI_NUOVO.has(fai)) return null;
  const qui = ['questa', 'scelte'].includes(pagine?.k);
  return { fai, titolo, gradi, dove, pagine: qui ? { k: 'lista', t: risolvi(pagine, Infinity, ctx).join() } : pagine };
}
// il motore dell'OCR parte solo se serve e si chiude alla fine
async function conMotore(fa) {
  const { makeOcrWorker } = await carica('makeOcrWorker');
  let w = null;
  try {
    return await fa(() => (w ||= makeOcrWorker(new Set(['ita']), 300)));
  } finally {
    w?.then(x => x.terminate()).catch(() => {});
  }
}

/* ---------- i passi che portano fuori dal documento ---------- */
const FUORI = {
  async estrai(c, ctx) {
    const v = Flow.current(),
      l = risolvi(c.pagine, ctx.N, ctx);
    const bytes = await withBusy('Estrazione delle pagine…', () =>
      pdfWithPages(
        v.bytes,
        l.map(n => n - 1),
      ),
    );
    if (bytes) showExtracted({ base: stripExt(v.name), positions: l, extracted: bytes });
  },
  async dividi(c, ctx) {
    const v = Flow.current(),
      N = ctx.N,
      { modo } = c;
    if (modo.parti > N) return toast(`Il documento ha solo ${plural(N, 'pagina', 'pagine')}`, 'error');
    const tagli = [];
    if (modo.dopo) tagli.push(0, modo.dopo);
    else if (modo.parti) for (let k = 0; k < modo.parti; k++) tagli.push(Math.round((k * N) / modo.parti));
    else for (let i = 0; i < N; i += modo.ogni) tagli.push(i);
    if (tagli.length < 2) return toast(`Il documento ha ${plural(N, 'pagina', 'pagine')}: resterebbe un file solo`, 'error');
    const outs = await withBusy('Divisione in corso…', async () => {
      const r = [];
      for (const [k, da] of tagli.entries()) {
        const idx = Array.from({ length: (tagli[k + 1] ?? N) - da }, (_, i) => da + i);
        r.push({ name: `${stripExt(v.name)}-${k + 1}.pdf`, bytes: await pdfWithPages(v.bytes, idx), info: plural(idx.length, 'pagina', 'pagine') });
        Busy.set((k + 1) / tagli.length, `File ${k + 1} di ${tagli.length}`);
      }
      return r;
    });
    if (outs)
      showResult(outs, { zipName: `${stripExt(v.name)}-diviso.zip`, title: 'Documento diviso', note: 'Il documento aperto resta com’è.', _fromJob: true });
  },
  firma: (c, ctx) => apriSu('modifica', risolvi(c.pagine, ctx.N, ctx).at(-1), ctx.N, 'firma'),
  async password() {
    await Flow.go('proteggi');
    // il cursore nel campo, finché ci resta: chiudendosi la ricerca restituisce il cursore a chi l'aveva prima
    for (let i = 0, fermo = 0; i < 100 && fermo < 4 && (Stato.strumento === 'proteggi' || i < 40); i++) {
      const campo = document.querySelector('.stage .pw-row input');
      if (campo && document.activeElement === campo) fermo++;
      else campo?.focus();
      await new Promise(r => setTimeout(r, 50));
    }
  },
  sblocca: () =>
    pdfCifrato(Flow.current().bytes)
      ? Flow.go('proteggi')
      : toast('Il documento aperto è già senza password: quello che scarichi o condividi da qui si apre senza chiederla'),
  unisci(c, ctx) {
    const dopo = c.dove === 'inizio' ? 0 : c.pagine ? risolvi(c.pagine, ctx.N, ctx).at(-1) : ctx.N;
    const campo = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      'aria-label': 'File da unire',
      onchange: async () => {
        const scelti = [...campo.files];
        campo.remove();
        if (!scelti.length) return;
        const { pagine, fuori } = await comePagine(scelti);
        if (fuori.length) toast(`«${fuori[0].name}» non può diventare pagine di un PDF`, 'error');
        if (pagine.length) await inserisci(pagine, dopo);
      },
    });
    campo.addEventListener('cancel', () => campo.remove());
    document.body.append(campo);
    campo.click();
  },
  async affianca() {
    await Flow.go('ordina');
    for (let i = 0; i < 60 && Stato.strumento === 'ordina'; i++) {
      const b = document.querySelector('.stage .pg-affianca');
      if (b) return b.click();
      await new Promise(r => setTimeout(r, 50));
    }
  },
  oscura: c => apriCon('oscura', { fai: 'trova', cats: c.cats, testo: c.testo }),
  async converti(c) {
    await Flow.go(c.tool);
    // lo strumento legge il documento, poi parte da solo
    for (let i = 0; i < 100 && Stato.strumento === c.tool; i++) {
      const b = document.querySelector('.stage .btn-run');
      if (b && !b.disabled && !Busy.el) return b.click();
      await new Promise(r => setTimeout(r, 100));
    }
  },
  rinomina(c) {
    docAttivo.S.versions.forEach(x => (x.name = c.nome + '.pdf'));
    changed();
    toast(`Il documento ora si chiama «${c.nome}.pdf»`);
  },
  vai(c, ctx) {
    const n = risolvi(c.pagine, ctx.N, ctx)[0],
      V = Moduli.Viewer?.current;
    if (V?.el?.isConnected) return V.go(n);
    Flow.vediPagina(n);
    docAttivo.skipGuard = true;
    nav('documento');
  },
  scarica: () => Flow.downloadCurrent(),
  stampa: () => Flow.printCurrent(),
  condividi: () => carica('SpazioLavoro').then(m => m.SpazioLavoro.condividi()),
  annulla: () => (Flow.vicino(-1) ? tornaA(Flow.vicino(-1)) : toast('Non c’è niente da annullare')),
  versioni: () => Flow.showHistory(),
  altri: () => carica('altriFile').then(m => m.altriFile()),
  async chiudi() {
    if (!(await Flow.closeDoc())) return;
    docAttivo.skipGuard = true;
    nav('');
  },
};
const tornaA = v => carica('SpazioLavoro').then(m => m.SpazioLavoro.tornaA(v));

/* esegue un comando capito da capisci() */
export async function esegui(cmd) {
  if (cmd.ko || !Flow.active()) return;
  // le modifiche in sospeso nello strumento aperto si applicano prima, come cambiando strumento
  if (Stato.strumento && Flow.dirty() && !(await Flow.applyPending(null))) return;
  const dentro = cmd.passi.filter(p => !p.fuori),
    fuori = cmd.passi.find(p => p.fuori);
  if (dentro.length) {
    const fatto = await sulDocumento(cmd, dentro);
    if (!fatto) return;
  }
  if (fuori) {
    const v = Flow.current();
    await v.letta;
    await FUORI[fuori.fai](fuori, { ...contesto(), N: v.pages || 1 });
  }
}
async function sulDocumento(cmd, passi) {
  const { SpazioLavoro } = await carica('SpazioLavoro');
  const giro = async () => {
    const v = Flow.current(),
      ctx = contesto(),
      versioni = [],
      note = [];
    let bytes = v.bytes;
    for (const [i, p] of passi.entries()) {
      Busy.check();
      const comando = SI_RIFA.has(p.fai) ? null : daRifare(p, ctx),
        r = await PASSI[p.fai](bytes, p, ctx, (f, m) => Busy.set(f == null ? null : (i + f) / passi.length, m));
      if (r.nota || r.niente) note.push(r.nota || r.niente);
      if (r.niente) continue;
      bytes = r.bytes;
      if (r.vai) ctx.pagina = r.vai;
      versioni.push({
        bytes,
        tool: r.tool || p.tool,
        label: r.label,
        passo: SI_RIFA.has(p.fai) ? p : null,
        comando,
        stato: p.fai === 'ocr' ? { state: '{}', vivo: null } : null,
      });
    }
    const nota = note.join('. ');
    if (!versioni.length) {
      toast(nota || 'Niente da cambiare');
      return null;
    }
    // anche come file, se quando il lavoro finisce il documento è stato chiuso
    return { versioni, vai: ctx.pagina, nota, outputs: [{ name: `${stripExt(v.name)}-nuovo.pdf`, bytes }], opts: { title: cmd.titolo } };
  };
  if (!cmd.pesante) {
    const r = await withBusy(cmd.titolo + '…', giro);
    return !!r && SpazioLavoro.usa(r);
  }
  // pesante: in sottofondo, con il pallino nel menu; il risultato entra da solo se nel frattempo il documento non è cambiato
  const seguito = cmd.passi.length > passi.length;
  if (!seguito) toast(`${cmd.titolo}: ci penso in sottofondo, tu continua pure`);
  let esito = null; // con un passo dopo (scarica, estrai…) si aspetta il risultato
  await withBusy(cmd.titolo + '…', giro, {
    cancellable: true,
    sfondo: !seguito,
    tool: passi.find(p => p.pesante).tool,
    subject: Flow.current().name,
    bytes: Flow.current().bytes.length,
    comando: () => esegui(cmd),
    ...(seguito ? { fatto: r => (esito = r) } : {}),
  });
  return !!esito && SpazioLavoro.usa(esito);
}
