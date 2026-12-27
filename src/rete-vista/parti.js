import { modal, toast } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { pagePath } from '../app/sito-pagine.js';
import { QR } from '../pro/qr.js';
import { Rete } from '../rete.js';
/* Rete dello studio, parti della vista che non dipendono dalla vista aperta: il codice dello studio, le date dei
   messaggi, lo stato di consegna, la copia negli appunti, l'elenco delle conversazioni */
export function mostraCodice(c, nuovo) {
  let mref = null;
  const copia = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(c);
          toast('Codice copiato');
        } catch {
          toast('Seleziona il codice e copialo', 'error');
        }
      },
    },
    ic('copy', 15),
    'Copia',
  );
  mref = modal(
    h(
      'div',
      { class: 'rt-codice' },
      h('h3', {}, nuovo ? 'Rete creata: ecco il codice dello studio' : 'Codice dello studio'),
      h('p', { class: 'muted small' }, 'Su ogni altro computer dello studio: apri file360 › Invia file e scrivi questo codice. Una volta sola.'),
      h('div', { class: 'rt-cod', 'aria-label': 'Codice ' + c.split('').join(' ') }, c),
      // il telefono entra inquadrando il QR: si apre file360 con il codice già scritto (il codice resta dopo «#», non va al server)
      /^https?:$/.test(location.protocol)
        ? h(
            'div',
            { class: 'rt-qr' },
            h('div', {
              class: 'rt-qr-img',
              role: 'img',
              'aria-label': 'QR per far entrare un telefono nello studio',
              html: QR.svg(QR.encode(new URL(pagePath('passa'), location.origin + '/').href + '#studio=' + c, { ecl: 'M' }), { border: 3 }),
            }),
            h(
              'p',
              { class: 'small muted' },
              h('b', {}, 'Dal telefono: '),
              'inquadra il QR con la fotocamera. Si apre file360 con il codice già scritto: tocca «Entra».',
            ),
          )
        : null,
      h('p', { class: 'small muted' }, 'Tienilo per te: chi ha il codice entra nella rete. Se esce dallo studio, crea una rete nuova.'),
      h('div', { class: 'row' }, copia, h('button', { type: 'button', class: 'btn primary', onclick: () => mref.close() }, 'Fatto')),
    ),
    { width: 520, label: 'Codice dello studio' },
  );
}
export const giorno = t => {
  const d = new Date(t),
    o = new Date(),
    ieri = new Date(Date.now() - 864e5);
  return d.toDateString() === o.toDateString()
    ? 'Oggi'
    : d.toDateString() === ieri.toDateString()
      ? 'Ieri'
      : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
};
export const oraHM = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
export async function copia(testo, cosa) {
  try {
    await navigator.clipboard.writeText(testo);
  } catch {
    const t = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    t.value = testo;
    document.body.append(t);
    t.select();
    try {
      document.execCommand('copy');
    } finally {
      t.remove();
    }
  }
  toast(cosa + ' copiat' + (/messaggi$/.test(cosa) ? 'i' : cosa === 'La conversazione' ? 'a' : 'o'));
}
// le conversazioni: tutto lo studio, ogni persona, i gruppi che esistono già nella storia
export async function conversazioni() {
  const S = await Rete.storia(),
    altri = Rete.altri();
  const ultimo = g => {
    for (let i = S.length - 1; i >= 0; i--) if (S[i].g === g) return S[i];
    return null;
  };
  const nonLetti = g => S.filter(x => x.g === g && x.dir === 'in' && !x.letto).length;
  const uno = m => [Rete.io, m.d].sort().join(',');
  const gruppi = [...new Set(S.map(x => x.g))].filter(g => g !== '*' && g.split(',').length > 2);
  return { ultimo, nonLetti, persone: altri.map(m => ({ g: uno(m), m })), gruppi };
}
export const ST_TXT = {
  invio: 'invio…',
  consegnato: 'consegnato',
  'in coda': 'in coda su questo computer: parte quando torna',
  'in cassetta': 'nella cassetta dello studio: arriva quando apre file360',
  errore: 'non consegnato',
  rifiutato: 'rifiutato',
  annullato: 'annullato',
};
// le spunte: una (partito o in attesa), due grigie (consegnato), due colorate (visualizzato); passando sopra, chi e quando
export const SPUNTA1 =
  '<svg viewBox="0 0 18 12" width="17" height="12" aria-hidden="true"><path d="M2.5 6.4l3.2 3.1L12.4 2.6" fill="none" ' +
  'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const SPUNTA2 =
  '<svg viewBox="0 0 18 12" width="17" height="12" aria-hidden="true"><path d="M1.5 6.4l3.2 3.1L11.4 2.6M7.6 9.1l.4.4 ' +
  '6.7-6.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const quando = t => {
  const d = new Date(t),
    oggi = new Date();
  return d.toDateString() === oggi.toDateString()
    ? 'alle ' + oraHM(t)
    : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) + ' alle ' + oraHM(t);
};
export function statoOut(x) {
  const v = Object.entries(x.stati || {});
  if (!v.length) return null;
  const n = k => v.filter(([, s]) => s === k).length,
    tot = v.length;
  const nome = d => (Rete.membri.find(m => m.d === d) || { nome: '?' }).nome;
  const vis = Rete.impostazioni.visti !== false ? x.visti || {} : {},
    nv = v.filter(([d]) => vis[d]).length;
  let cls = '',
    t = '',
    segno = 'clock';
  if (nv === tot) {
    cls = 'ok visto';
    segno = 2;
    t = tot > 1 ? `visualizzato da tutti (${tot})` : 'visualizzato ' + quando(vis[v[0][0]]);
  } else if (n('consegnato') === tot) {
    cls = 'ok';
    segno = 2;
    t = tot > 1 ? (nv ? `visualizzato da ${nv} di ${tot}` : `consegnato a tutti (${tot})`) : 'consegnato';
  } else if (n('errore') || n('rifiutato')) {
    cls = 'bad';
    segno = 'alert';
    t = v
      .filter(([, s]) => s === 'errore' || s === 'rifiutato')
      .map(([d, s]) => `${nome(d)}: ${ST_TXT[s]}`)
      .join(' · ');
  } else if (n('in coda') || n('in cassetta')) {
    cls = 'wait';
    segno = 1;
    const k = n('in cassetta') && !n('in coda') ? 'in cassetta' : 'in coda';
    t = tot > 1 ? `consegnato a ${n('consegnato')} di ${tot} · gli altri ${k === 'in cassetta' ? 'nella cassetta dello studio' : 'in coda'}` : ST_TXT[k];
  } else {
    segno = n('consegnato') ? 2 : 'clock';
    t = tot > 1 && n('consegnato') ? `consegnato a ${n('consegnato')} di ${tot}` : 'invio…';
  }
  const riprova = n('errore')
    ? h(
        'button',
        {
          type: 'button',
          class: 'linkish small',
          onclick: async () => {
            try {
              await Rete.riprova(x.id);
            } catch (e) {
              toast(e.message, 'error');
            }
          },
        },
        'Riprova',
      )
    : null;
  const det = v.map(([d, s]) => `${nome(d)}: ${vis[d] ? 'visualizzato ' + quando(vis[d]) : ST_TXT[s] || s}`).join('\n');
  const icona = segno === 1 || segno === 2 ? h('span', { class: 'ch-tk', html: segno === 2 ? SPUNTA2 : SPUNTA1 }) : ic(segno, 12);
  return h('span', { class: 'ch-st ' + cls, title: det, 'aria-label': t }, icona, ' ' + t, riprova ? ' · ' : null, riprova);
}
