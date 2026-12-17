import { download, modal, toast } from './avvio.js';
import { IS_IOS, aggiungiStile, h, ic } from './fondamenta.js';
import { Installa } from './installa.js';
import STILE_DEL_MODULO from '../stile/moduli/app-installa-guida.css';
aggiungiStile(STILE_DEL_MODULO, 'app-installa-guida');
/* file360 · Installa: le istruzioni passo passo e lo script del tasto destro sugli ZIP (nel nucleo resta la facciata Installa) */
export const InstallaGuida = (() => {
  // istruzioni dove il browser non ha un pulsante da chiamare (iPhone, iPad, Safari su Mac)
  function istruzioni() {
    const passi = IS_IOS
      ? [
          ['share', 'Tocca Condividi', 'il quadrato con la freccia in su, in basso (su iPad in alto)'],
          ['plus', 'Scegli «Aggiungi alla schermata Home»', 'scorri l’elenco se non lo vedi subito'],
          ['check', 'Tocca «Aggiungi»', 'file360 compare tra le tue app'],
        ]
      : [
          ['share', 'Apri il menu «File» di Safari', 'oppure il pulsante Condividi nella barra'],
          ['plus', 'Scegli «Aggiungi al Dock»', ''],
          ['check', 'Conferma con «Aggiungi»', 'file360 si apre dal Dock, come le altre app'],
        ];
    const m = modal(
      [
        h('h3', {}, 'Installa file360'),
        h('p', { class: 'muted small' }, 'Tre passaggi, una volta sola. Poi file360 si apre come un’app, a tutto schermo, e funziona anche senza internet.'),
        h(
          'ol',
          { class: 'inst-passi' },
          passi.map(([i, t, s]) =>
            h('li', {}, h('span', { class: 'inst-pi' }, ic(i, 18)), h('span', {}, h('b', {}, t), s ? h('span', { class: 'muted small' }, s) : null)),
          ),
        ),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: 'var(--s-2)', marginTop: 'var(--s-4)' } },
          h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Più tardi'),
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                m.close();
                Installa.segna(IS_IOS ? 'ios' : 'safari');
                toast('Fatto: da ora il pulsante «Installa» non compare più su questo dispositivo');
              },
            },
            'L’ho aggiunta',
          ),
        ),
      ],
      { label: 'Installa file360', width: 460 },
    );
  }
  // lo script riconosce file360 dall'indirizzo del sito: se questa pagina viene da un altro indirizzo (un dominio proprio)
  // lo si aggiunge, così sceglie proprio questa installazione e non un'altra file360 rimasta sul computer
  function scriptTastoDestro() {
    return fetch('/windows/file360-tasto-destro.cmd')
      .then(r => {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      })
      .then(t => {
        const o = location.origin + '/',
          riga = "$SITI = @('https://file360.vercel.app/')";
        if (/^https:\/\/[\x21-\x7e]+\/$/.test(o) && !t.includes("'" + o + "'") && t.includes(riga))
          t = t.replace(riga, riga.slice(0, -1) + ", '" + o.replace(/'/g, '') + "')");
        return new Blob([t], { type: 'application/octet-stream' });
      });
  }
  // Windows: «file360 ›» nel menu del tasto destro sugli ZIP (Estrai qui, in una cartella, con le tue scelte, Visualizza).
  // Una pagina web non può scrivere nel menu di Esplora file: lo fa un piccolo script leggibile (windows/file360-tasto-destro.cmd)
  // che si avvia una volta, scrive solo nel registro dell'utente e si toglie avviandolo di nuovo
  function tastoDestro() {
    const passi = [
      ['download', 'Scarica «file360-tasto-destro.cmd»', 'un file di testo: puoi leggerlo con il Blocco note'],
      [
        'play',
        'Aprilo con un doppio clic',
        'se Windows dice «PC protetto»: «Ulteriori informazioni» › «Esegui comunque». Non servono permessi di amministratore',
      ],
      [
        'zip',
        'Clic destro su un file .zip › file360',
        'Estrai qui, in una cartella con il nome dello ZIP, con le tue scelte, o Visualizza il contenuto. Su Windows 11 la voce è in «Mostra altre opzioni»',
      ],
    ];
    const m = modal(
      [
        h('h3', {}, 'file360 nel tasto destro sugli ZIP'),
        h(
          'p',
          { class: 'muted small' },
          'Serve file360 installata e scelta almeno una volta in «Apri con» su un file .zip. Lo script scrive solo nel registro del tuo utente; per togliere la voce lo riavvii e scegli 2.',
        ),
        h(
          'ol',
          { class: 'inst-passi' },
          passi.map(([i, t, x]) =>
            h('li', {}, h('span', { class: 'inst-pi' }, ic(i, 18)), h('span', {}, h('b', {}, t), h('span', { class: 'muted small' }, x))),
          ),
        ),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: 'var(--s-2)', marginTop: 'var(--s-4)' } },
          h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Chiudi'),
          h(
            'a',
            {
              class: 'btn primary',
              href: '/windows/file360-tasto-destro.cmd',
              download: 'file360-tasto-destro.cmd',
              onclick: e => {
                e.preventDefault();
                scriptTastoDestro()
                  .then(b => download(b, 'file360-tasto-destro.cmd'))
                  .catch(() => {
                    location.href = '/windows/file360-tasto-destro.cmd';
                  });
                setTimeout(() => toast('Scaricato: aprilo dalla cartella Download con un doppio clic'), 300);
              },
            },
            ic('download', 17),
            'Scarica lo script',
          ),
        ),
      ],
      { label: 'file360 nel tasto destro sugli ZIP', width: 500 },
    );
  }
  return { istruzioni, tastoDestro };
})();
