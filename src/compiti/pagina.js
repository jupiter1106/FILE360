import { modal } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { APERTI, LISTA, STATI, altri, avvia, dato, descriviRic, evento, io, lista, mio, nomeDi, quando, rete, stato, urgenza } from '../compiti.js';
import { dettaglio, moduloNuovo } from './modulo-dettaglio.js';
import { Rete } from '../rete.js';
/* Compiti: finestre di domanda e la pagina */
/* ---------- finestre di domanda (al posto di prompt e confirm del browser: stesso stile, tastiera, telefono) ---------- */
export function chiedi(titolo, { sotto = '', valore = '', segnaposto = '', ok = 'Salva', obbligatorio = false } = {}) {
  return new Promise(res => {
    let fatto = false,
      m = null;
    const inp = h('textarea', { class: 'input cp-ask-t', rows: 2, maxlength: 300, placeholder: segnaposto, 'aria-label': titolo });
    inp.value = valore;
    const fine = v => {
      if (fatto) return;
      if (v != null && obbligatorio && !v.trim()) {
        inp.focus();
        inp.classList.add('err');
        return;
      }
      fatto = true;
      m.close();
      res(v == null ? null : v.trim());
    };
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        fine(inp.value);
      }
    });
    m = modal(
      h(
        'div',
        { class: 'cp-mod cp-ask' },
        h('h3', {}, titolo),
        sotto ? h('p', { class: 'small muted' }, sotto) : null,
        inp,
        h(
          'div',
          { class: 'row cp-az' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => fine(null) }, 'Annulla'),
          h('button', { type: 'button', class: 'btn primary', onclick: () => fine(inp.value) }, ok),
        ),
      ),
      { width: 460, label: titolo, onClose: () => fine(null) },
    );
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 40);
  });
}

export function conferma(titolo, sotto, ok, pericolo = false) {
  return new Promise(res => {
    let fatto = false,
      m = null;
    const fine = v => {
      if (fatto) return;
      fatto = true;
      m.close();
      res(v);
    };
    m = modal(
      h(
        'div',
        { class: 'cp-mod cp-ask' },
        h('h3', {}, titolo),
        sotto ? h('p', { class: 'small muted' }, sotto) : null,
        h(
          'div',
          { class: 'row cp-az' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => fine(false) }, 'Annulla'),
          h('button', { type: 'button', class: 'btn ' + (pericolo ? 'danger' : 'primary'), 'data-autofocus': '', onclick: () => fine(true) }, ok),
        ),
      ),
      { width: 420, label: titolo, onClose: () => fine(false) },
    );
  });
}

/* ---------- la pagina ---------- */
export let V = null; // { box, filtro, vista, cerca }

export const avv = (d, cls = '') => {
  const n = nomeDi(d);
  return h(
    'span',
    { class: 'cp-av ' + cls, title: n, 'aria-label': n },
    n === 'Tu'
      ? 'Tu'
      : n
          .split(/\s+/)
          .map(w => w[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),
  );
};

const chipStato = c => h('span', { class: 'cp-st ' + (STATI[c.stato]?.c || '') }, STATI[c.stato]?.t || c.stato);

/* ---------- «in attesa di conferma»: il collega non ha ancora ricevuto l'ultimo aggiornamento di questo compito ----------
     Lo sa la coda della rete (rete/chat.js). Si mostra dopo qualche secondo: di solito la conferma arriva subito. */
const ATTESA_VISIBILE = 4000;
let attese = new Map(),
  attesaT = 0;

export const inAttesaDi = (c, d) => {
  const x = attese.get(c.id)?.get(d);
  return x && Date.now() - x.t >= ATTESA_VISIBILE ? x : null;
};

export const testoAttesa = (d, x) =>
  x.cassetta
    ? `${nomeDi(d)} lo riceve appena apre file360: è nella cassetta dello studio`
    : `${nomeDi(d)} non l'ha ancora ricevuto: file360 lo rimanda da solo, quando è aperto su tutti e due i computer`;

export async function aggiornaAttese() {
  if (!rete()) return;
  attese = await Rete.compitiInAttesa();
  clearTimeout(attesaT);
  const mancano = [...attese.values()].flatMap(M => [...M.values()].map(x => ATTESA_VISIBILE - (Date.now() - x.t))).filter(ms => ms > 0);
  if (mancano.length) attesaT = setTimeout(aggiornaAttese, Math.min(...mancano) + 50);
  const ora = visibili();
  if (ora === viste) return;
  viste = ora;
  disegnaElenco();
  evento('attese');
}

let viste = '';

const visibili = () =>
  [...attese]
    .flatMap(([id, M]) => [...M].filter(([d]) => inAttesaDi({ id }, d)).map(([d, x]) => id + d + x.cassetta))
    .sort()
    .join();

function chipAttesa(c) {
  const chi = [...(attese.get(c.id)?.keys() || [])].filter(d => inAttesaDi(c, d));
  if (!chi.length) return null;
  return h('span', { class: 'cp-st wait cp-att', title: chi.map(d => testoAttesa(d, inAttesaDi(c, d))).join('\n') }, 'In attesa di conferma');
}

const nRimod = c => (c.storia || []).filter(v => v.cosa === 'rimodulato').length;

function scheda(c) {
  const u = APERTI.includes(c.stato) ? urgenza(c) : '';
  const fatti = c.passi.filter(p => p.fatto).length;
  const daAccettare = mio(c) && c.da !== io() && !c.risposte?.[io()] && APERTI.includes(c.stato);
  const el = h(
    'article',
    {
      class: 'cp-card prio-' + c.priorita + (c.nuovo ? ' nuovo' : ''),
      tabindex: '0',
      draggable: 'true',
      dataset: { id: c.id },
      'aria-label': c.titolo,
      onclick: () => dettaglio(c.id),
      onkeydown: e => {
        if (e.key === 'Enter') dettaglio(c.id);
      },
    },
    h(
      'div',
      { class: 'cp-card-t' },
      h(
        'button',
        {
          type: 'button',
          class: 'cp-fatto' + (c.stato === 'completato' ? ' on' : ''),
          'aria-label': c.stato === 'completato' ? 'Riapri' : 'Segna fatto',
          title: c.stato === 'completato' ? 'Riapri' : c.da !== io() ? "Segna fatto (poi lo verifica chi te l'ha dato)" : 'Segna fatto',
          onclick: e => {
            e.stopPropagation();
            stato(c.id, c.stato === 'completato' ? 'in corso' : 'completato');
          },
        },
        ic('check', 13, 3),
      ),
      h('b', {}, c.titolo),
    ),
    h(
      'div',
      { class: 'cp-card-m' },
      c.scadenza ? h('span', { class: 'cp-q ' + u }, ic('cal', 13), quando(c)) : null,
      c.stato !== 'da fare' ? chipStato(c) : null,
      chipAttesa(c),
      daAccettare ? h('span', { class: 'cp-st review' }, 'Da accettare') : null,
      c.ricorrenza ? h('span', { class: 'cp-i', title: descriviRic(c.ricorrenza) }, ic('reset', 13)) : null,
      c.passi.length ? h('span', { class: 'cp-i' }, ic('check', 13), `${fatti}/${c.passi.length}`) : null,
      c.allegati.length ? h('span', { class: 'cp-i' }, ic('clip', 13), String(c.allegati.length)) : null,
      c.commenti.length ? h('span', { class: 'cp-i' }, ic('comment', 13), String(c.commenti.length)) : null,
      nRimod(c)
        ? h('span', { class: 'cp-i cp-rim', title: 'Scadenza cambiata ' + nRimod(c) + ' volte' }, 'rimodulato' + (nRimod(c) > 1 ? ' ×' + nRimod(c) : ''))
        : null,
      ...c.tag.map(t => h('span', { class: 'cp-tag' }, '#' + t)),
      altri(c).length ? h('span', { class: 'cp-chi' }, ...((c.a || []).length ? c.a.slice(0, 3).map(d => avv(d)) : [avv(c.da)])) : null,
    ),
  );
  el.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/plain', c.id);
    el.classList.add('trascino');
  });
  el.addEventListener('dragend', () => el.classList.remove('trascino'));
  return el;
}

const FILTRI = [
  ['mio', 'Il mio lavoro'],
  ['dati', 'Ho assegnato'],
  ['bacheca', 'Bacheca'],
  ['archivio', 'Archivio'],
];

const GRUPPI = [
  ['ritardo', 'In ritardo'],
  ['oggi', 'Oggi'],
  ['domani', 'Domani'],
  ['settimana', 'Questa settimana'],
  ['dopo', 'Più avanti'],
  ['senza', 'Senza scadenza'],
];

const COLONNE = [
  ['da fare', 'Da fare'],
  ['in corso', 'In corso'],
  ['in attesa', 'In attesa / sospesi'],
  ['da verificare', 'Da verificare'],
  ['completato', 'Completati'],
];

export async function vista(body) {
  avvia();
  const box = h('div', { class: 'cp' });
  body.replaceChildren(box);
  V = { box, filtro: sessionStorage.getItem('f360-cp-filtro') || 'mio', cerca: '' };
  await disegna();
  aggiornaAttese();
  const da = sessionStorage.getItem('f360-cp-apri');
  if (da) {
    sessionStorage.removeItem('f360-cp-apri');
    dettaglio(da);
  }
}

export async function disegna() {
  if (!V || !V.box.isConnected) {
    V = null;
    return;
  }
  const L = await lista();
  const membri = rete() ? Rete.altri() : [];
  // il modulo di un compito nuovo, completo e sempre aperto: il titolo capisce anche data, @persona, !priorità e #etichetta
  const F = moduloNuovo(membri);
  const campo = F.titolo;

  const cerca = h('input', { type: 'search', class: 'input cp-cerca', placeholder: 'Cerca nei compiti', 'aria-label': 'Cerca nei compiti', value: V.cerca });
  cerca.addEventListener('input', () => {
    V.cerca = cerca.value;
    clearTimeout(cerca._t);
    cerca._t = setTimeout(() => disegnaElenco(), 150);
  });
  const tabs = h(
    'div',
    { class: 'cp-tabs', role: 'tablist' },
    FILTRI.map(([id, t]) => {
      const n =
        id === 'mio'
          ? L.filter(c => mio(c) && APERTI.includes(c.stato)).length
          : id === 'dati'
            ? L.filter(c => dato(c) && APERTI.includes(c.stato)).length
            : null;
      return h(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'cp-tab',
          'aria-selected': String(V.filtro === id),
          onclick: () => {
            V.filtro = id;
            try {
              sessionStorage.setItem('f360-cp-filtro', id);
            } catch {}
            disegna();
          },
        },
        t,
        n ? h('span', { class: 'cp-n' }, String(n)) : null,
      );
    }),
  );
  const elenco = h('div', { class: 'cp-elenco' });
  V.elenco = elenco;
  V.box.replaceChildren(
    h(
      'div',
      { class: 'cp-nuovo' },
      F.el,
      !rete()
        ? h(
            'p',
            { class: 'small muted cp-solo' },
            ic('pcs', 14),
            ' Per assegnare compiti ai colleghi entra nella rete dello studio (Invia file → Chat dello studio). I tuoi compiti funzionano anche così.',
          )
        : null,
    ),
    h('div', { class: 'cp-barra' }, tabs, cerca),
    elenco,
  );
  disegnaElenco();
}

function disegnaElenco() {
  if (!V?.elenco) return;
  const L = LISTA || [];
  const q = V.cerca.trim().toLowerCase();
  const ok = c => !q || [c.titolo, c.descr, ...c.tag, ...(c.a || []).map(nomeDi), nomeDi(c.da)].join(' ').toLowerCase().includes(q);
  const ord = (a, b) =>
    (a.scadenza || '9999').localeCompare(b.scadenza || '9999') ||
    (a.ora || '99').localeCompare(b.ora || '99') ||
    { alta: 0, media: 1, bassa: 2 }[a.priorita] - { alta: 0, media: 1, bassa: 2 }[b.priorita];
  let parti = [];
  if (V.filtro === 'mio' || V.filtro === 'dati') {
    const S = L.filter(c => (V.filtro === 'mio' ? mio(c) : dato(c)) && APERTI.includes(c.stato) && ok(c)).sort(ord);
    if (V.filtro === 'mio') {
      const acc = S.filter(c => c.da !== io() && !c.risposte?.[io()]);
      if (acc.length) parti.push(gruppo('Da accettare', acc, 'acc'));
    }
    for (const [k, t] of GRUPPI) {
      const G = S.filter(c => urgenza(c) === k && !(V.filtro === 'mio' && c.da !== io() && !c.risposte?.[io()]));
      if (G.length) parti.push(gruppo(t, G, k));
    }
    if (!parti.length)
      parti.push(
        h(
          'div',
          { class: 'cp-vuoto' },
          h('b', {}, V.filtro === 'mio' ? 'Niente da fare: tutto in ordine' : 'Non hai compiti assegnati ai colleghi'),
          h(
            'p',
            { class: 'small muted' },
            V.filtro === 'mio'
              ? 'Scrivi un compito qui sopra: data, @persona e #etichetta si capiscono da soli.'
              : 'Scrivi un compito con @ e il nome di un collega: gli arriva subito, e qui segui come procede.',
          ),
        ),
      );
  } else if (V.filtro === 'bacheca') {
    const S = L.filter(c => c.stato !== 'annullato' && ok(c) && (c.stato !== 'completato' || Date.now() - c.aggiornato < 14 * 864e5));
    parti.push(
      h(
        'div',
        { class: 'cp-bacheca' },
        COLONNE.map(([st, t]) => {
          const G = S.filter(c => (st === 'in attesa' ? ['in attesa', 'sospeso'].includes(c.stato) : c.stato === st)).sort(ord);
          const col = h(
            'section',
            { class: 'cp-col', dataset: { st }, 'aria-label': t },
            h('h3', {}, t, h('span', { class: 'cp-n' }, String(G.length))),
            h('div', { class: 'cp-col-c' }, schede(G)),
          );
          col.addEventListener('dragover', e => {
            e.preventDefault();
            col.classList.add('sopra');
          });
          col.addEventListener('dragleave', () => col.classList.remove('sopra'));
          col.addEventListener('drop', e => {
            e.preventDefault();
            col.classList.remove('sopra');
            const id = e.dataTransfer.getData('text/plain');
            if (id) stato(id, st).then(disegna);
          });
          return col;
        }),
      ),
    );
  } else {
    const S = L.filter(c => ['completato', 'annullato'].includes(c.stato) && ok(c)).sort((a, b) => b.aggiornato - a.aggiornato);
    parti.push(S.length ? gruppo('Completati e annullati', S, 'arch') : h('div', { class: 'cp-vuoto' }, h('b', {}, 'Ancora niente in archivio')));
  }
  V.elenco.replaceChildren(...parti);
}

// schede a blocchi: con migliaia di compiti la pagina resta pronta subito; «Mostra altri» aggiunge il blocco seguente
const BLOCCO = 60;

function schede(L, da = 0) {
  const fine = Math.min(L.length, da + (da ? 200 : BLOCCO)),
    out = L.slice(da, fine).map(scheda);
  if (fine < L.length) {
    const b = h(
      'button',
      {
        type: 'button',
        class: 'btn sm ghost cp-altri',
        onclick: () => {
          const nuovi = schede(L, fine);
          b.replaceWith(...nuovi);
          nuovi[0]?.focus?.({ preventScroll: true });
        },
      },
      `Mostra altri ${Math.min(200, L.length - fine)} di ${L.length - fine}`,
    );
    out.push(b);
  }
  return out;
}

const gruppo = (t, L, k) =>
  h('section', { class: 'cp-gr ' + k }, h('h3', {}, t, h('span', { class: 'cp-n' }, String(L.length))), h('div', { class: 'cp-gr-c' }, schede(L)));
