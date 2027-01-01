import { controlla } from './controlla.js';
import { DI_SOLITO, nomiDeiFile } from './nomi.js';
import { conRisposte, conValori, primaDiPartire, ricettaRisposta } from './parole.js';
import { classici, comeFatto, nuoviMotori, pronto } from './passi.js';
import { Salvate } from './salvate.js';
import { Stato, carica, modal, plural, stripExt, toast } from '../avvio.js';
import { Flow, docAttivo } from '../documento-attivo.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { Busy, withBusy } from '../lavori.js';
import { nav } from '../navigazione.js';
import { Ricette } from '../ricette-cloud-attivita.js';
/* Ricette › una ricetta sul documento aperto: i suoi passaggi entrano nella riga uno per uno, come se li si fosse appena fatti.
   Ognuno si ritocca con la matita o si toglie con la ×, e «Annulla» li toglie tutti insieme. A Oscura ci si ferma: si guardano
   le pagine, poi si va avanti. Se si annulla a metà, il documento torna com'era. */
const spazio = () => carica('SpazioLavoro').then(m => m.SpazioLavoro);
const persa = r => new Error(`Le scelte di «${r.name}» non sono più in questo browser: rifai i passaggi su un documento e salvala di nuovo.`);

export async function suQuesto(r) {
  if (!Flow.active()) return;
  if (docAttivo.S.ricetta) return toast('Stai ritoccando una ricetta: finisci quella, poi applichi questa', 'error');
  if (Stato.strumento && Flow.dirty() && !(await Flow.applyPending(null))) return;
  try {
    const R = await Ricette.corpo();
    r = R.get(r.id) || r;
    const l = r.fatti ? await Salvate.leggi(r.id) : null;
    if (r.fatti && !l?.length) throw persa(r);
    const risposta = await primaDiPartire(r, { vai: 'Applica al documento' });
    if (!risposta) return;
    const { passi, fuori, nomi } = l
      ? { passi: (await conRisposte(l, risposta.risposte)).map(pronto), fuori: [], nomi: conValori(r.nomi, risposta.risposte) }
      : await classici(ricettaRisposta(r, risposta.risposte));
    if (!passi.length) return toast(`«${r.name}» non si può applicare a un documento aperto: ${fuori.join('; ')}`, 'error');
    await applica(r, passi, fuori, nomi);
  } catch (e) {
    Errors.show(e);
  }
}

async function applica(r, passi, fuori, nomi) {
  const { S } = docAttivo,
    prima = Flow.current(),
    cima = S.cima,
    motori = nuoviMotori(),
    note = fuori.map(t => t[0].toUpperCase() + t.slice(1)),
    messi = new Set(),
    SL = await spazio();
  let qui = prima, // l'ultimo passaggio messo: se il documento intanto cambia ci si ferma
    k = 0,
    da = null; // Oscura da guardare: { f, M, era }
  const stesso = () => docAttivo.S === S && Flow.current() === qui,
    // di nuovo com'era prima della ricetta
    indietro = () => {
      if (!stesso() || qui === prima) return;
      S.versions = S.versions.filter(v => !messi.has(v));
      S.cima = cima;
      Flow.mettiSu(prima);
      SL.ridisegna();
    },
    metti = async (p, f, era, M) => {
      const come = await comeFatto(p, { ...f, bytes: era }, M);
      if (!stesso()) throw new Error(`il documento è cambiato: mi sono fermato prima di «${p.label}»`);
      Flow.push(f.bytes, prima.name, p.tool, p.label, { ...come, ...(p.tipo === 'aggiunte' ? { aggiunte: p.dati } : {}) });
      qui = Flow.current();
      messi.add(qui);
      await qui.letta;
      if (!Stato.strumento) SL.ridisegna();
    };
  // fino alla fine, o fino a un oscuramento da guardare. → true: si va avanti
  const giro = () =>
    withBusy(
      `Ricetta «${r.name}»…`,
      async () => {
        try {
          if (da) {
            const { f, era, M } = da,
              p = passi[k];
            Busy.set(k / passi.length, `${p.label}: oscuro e rileggo`);
            await p.oscura(f);
            const o = f.oscurato;
            // si legge ancora un dato coperto: si torna a guardare, una volta
            if (o.avviso && !o.riguardato) {
              Object.assign(o, { riguardato: true, visto: false });
              return true;
            }
            if (o.avviso) note.push(o.avviso);
            if (f.bytes === o.prima) note.push('nessun dato da oscurare');
            else await metti(p, f, era, M);
            da = null;
            k++;
          }
          for (; k < passi.length; k++) {
            Busy.check();
            const p = passi[k],
              K = k;
            Busy.tappa = (x, m) => [
              (K + (x || 0)) / passi.length,
              `${passi.length > 1 ? `${K + 1} di ${passi.length} · ` : ''}${p.label}${m ? ` · ${m}` : ''}`,
            ];
            Busy.set(0, '');
            await qui.letta;
            const era = qui.testo || qui.bytes,
              f = { nome: prima.name, base: stripExt(prima.name), bytes: era, oscurato: null },
              M = qui.pages,
              fatto = await p.fai(f, motori);
            if (f.oscurato?.daFare) {
              da = { f, era, M };
              return true;
            }
            if (fatto.niente) note.push(fatto.niente === true ? `«${p.label}» non serviva` : `${p.label}: ${fatto.niente}`);
            if (fatto.nota) note.push(fatto.nota);
            if (!fatto.bytes || fatto.bytes === era) continue;
            f.bytes = fatto.bytes;
            await metti(p, f, era, M);
          }
          return true;
        } finally {
          Busy.tappa = null;
        }
      },
      { cancellable: true, tool: passi[Math.min(k, passi.length - 1)].tool, subject: prima.name, onCancel: () => motori.chiudi() },
    );
  // i passaggi si vedono arrivare sul documento
  if (Stato.strumento) {
    docAttivo.skipGuard = true;
    nav('documento');
  }
  try {
    do {
      if (!(await giro())) return indietro();
      if (da && !(await controlla([da.f], { qui: true }))) return (indietro(), toast('Ricetta lasciata: il documento è com’era'));
    } while (da || k < passi.length);
  } finally {
    motori.chiudi();
  }
  const { RicetteCorpo } = await carica('RicetteCorpo');
  RicetteCorpo.contata(r.id);
  if (!stesso()) return;
  // il nome che la ricetta dà ai PDF
  if (qui !== prima && nomi && nomi !== DI_SOLITO && nomi !== '{nome}') {
    [qui.file] = await nomiDeiFile([{ base: stripExt(prima.name), fatti: [1], bytes: qui.bytes }], nomi, r.name);
    note.push(`Scaricandolo si chiama «${qui.file}»`);
  }
  const fatti = S.versions.slice(S.versions.indexOf(prima) + 1).filter(v => Flow.pila().includes(v)).length,
    nota = note.length ? `. ${note.join('. ')}` : '';
  if (qui === prima) return toast(`«${r.name}» non ha cambiato niente${nota}`);
  setTimeout(
    () =>
      stesso() &&
      SL.annuncia(
        `«${r.name}»: ${plural(fatti, 'passaggio fatto', 'passaggi fatti')}${nota}`,
        [
          { t: 'Scarica', f: Flow.downloadCurrent, icona: 'download' },
          { t: 'Stampa', f: Flow.printCurrent, icona: 'print' },
          { t: fatti > 1 ? 'Toglili tutti' : 'Annulla', f: () => SL.tornaA(prima), icona: 'undo', gia: fatti === 1 },
        ],
        nota ? 16000 : 10000,
      ),
    60,
  );
}

/* l'elenco da cui sceglierne una (dal menu «⋯» del documento) */
export async function elencoQui() {
  const R = await Ricette.corpo(),
    l = R.list(),
    m = modal(
      [
        h('h3', {}, 'Applica una ricetta'),
        h(
          'p',
          { class: 'muted small', style: { margin: '4px 0 14px' } },
          'I suoi passaggi si aggiungono a questo documento, e ognuno si può ritoccare o togliere.',
        ),
        h(
          'div',
          { class: 'pm-list' },
          l.map(r =>
            h(
              'button',
              { type: 'button', class: 'pm-a', style: { height: 'auto', padding: '10px 12px', textAlign: 'left' }, onclick: () => (m.close(), suQuesto(r)) },
              ic('recipe', 18),
              h(
                'span',
                { style: { display: 'grid', whiteSpace: 'normal', minWidth: 0 } },
                h('b', {}, r.name),
                h('span', { class: 'muted small' }, R.stepsText(r)),
              ),
            ),
          ),
        ),
      ],
      { width: 480 },
    );
}
