import { Stato, closeAllModals, osservaDoc, toast } from '../avvio.js';
import { BAR, attivo } from '../documento-attivo.js';
import { resume, showHistory } from './barra.js';
import { accetta, compatibili } from './home.js';
import { cur, go } from './versioni.js';
import { h, ic } from '../fondamenta.js';
import { handoff, nav, onLeave } from '../navigazione.js';
import { SEO, TOOLS } from '../strumenti-elenco.js';
/* Flow: la finestra del risultato e «Continua con questo file» */
/* —— risultato: cosa dice la finestra —— */
export function resultNote(pushed) {
  if (!pushed || !attivo.S) return null;
  const n = attivo.S.versions.length;
  return h(
    'div',
    { class: 'flow-res' },
    ic('layers', 17),
    h(
      'div',
      { class: 'flow-res-t' },
      h('b', {}, `Documento aggiornato · versione ${n}`),
      h('div', { class: 'small muted' }, 'Puoi continuare con un altro strumento: lavora su questa versione. Tutte le versioni restano nel progetto.'),
    ),
    n > 1
      ? h(
          'div',
          { class: 'flow-res-a' },
          h(
            'button',
            {
              class: 'btn sm flow-undo',
              title: `Non ti piace? Torna a «${attivo.S.versions[n - 2].label}»`,
              onclick: () => {
                closeAllModals();
                resume(n - 2);
                toast(`Tornato alla versione ${n - 1} · ${attivo.S.versions[n - 2].label}`);
              },
            },
            ic('undo', 15),
            `Torna alla v${n - 1}`,
          ),
          n > 2
            ? h(
                'button',
                {
                  class: 'linkish small',
                  onclick: () => {
                    closeAllModals();
                    showHistory();
                  },
                },
                'Tutte le versioni',
              )
            : null,
        )
      : null,
  );
}

/* —— «Continua con questo file»: dopo uno strumento, si prosegue sul documento aggiornato ——
     cosa noto nella nuova versione (con il suo strumento), i passi più utili, e tutte le funzioni del documento aperto
     (con la ricerca) a un clic. Per i file che non diventano una versione (Word, Excel, più file) le funzioni che li
     accettano, tutte. */
export function continua(closeModal, outputs = null) {
  const chip = (id, fn) =>
    h('button', { type: 'button', class: 'chip', dataset: { id }, style: { '--hue': TOOLS[id].hue }, onclick: fn }, ic(TOOLS[id].icon, 14), TOOLS[id].short);
  const rel = (typeof SEO !== 'undefined' && SEO.P[Stato.strumento]?.rel) || [];
  if (attivo.S && !outputs) {
    const v = cur(),
      tutte = compatibili([{ name: v.name, type: 'application/pdf' }]).filter(t => t !== Stato.strumento);
    const first = [...new Set([...rel, 'comprimi', 'modifica', 'pdfa', 'unisci', 'word', 'oscura'])].filter(t => tutte.includes(t)).slice(0, 6);
    const noto = h('div', { class: 'cf-noto', 'aria-live': 'polite' });
    {
      let visto = false,
        attese = 0;
      const paint = (f, DocInsight) => {
        if (noto.isConnected) visto = true;
        else {
          if (!visto && attese++ < 120) requestAnimationFrame(() => paint(f, DocInsight));
          return;
        }
        const adv = DocInsight.advise(f)
          .filter(a => a.tool !== Stato.strumento && TOOLS[a.tool])
          .slice(0, 3);
        noto.replaceChildren(
          ...(!f.done
            ? [h('div', { class: 'cf-wait small muted' }, h('span', { class: 'jp-spin' }), 'Guardo la nuova versione…')]
            : adv.map(a =>
                h(
                  'div',
                  { class: 'cf-row', style: { '--hue': TOOLS[a.tool].hue } },
                  h('span', { class: 't-ic' }, ic(TOOLS[a.tool].icon, 15)),
                  h('span', { class: 'cf-t' }, a.text),
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn sm',
                      onclick: () => {
                        closeModal();
                        go(a.tool);
                      },
                    },
                    a.cta,
                    ic('arrow', 14),
                  ),
                ),
              )),
        );
      };
      const sub = osservaDoc(v.bytes, paint);
      onLeave(() => sub.off());
    }
    return h(
      'section',
      { class: 'res-next cf', 'aria-labelledby': 'cf-h' },
      h(
        'div',
        { class: 'cf-head' },
        h('h4', { id: 'cf-h' }, ic('layers', 16), 'Continua con questo file'),
        h('span', { class: 'small muted' }, `il documento aggiornato, versione ${attivo.S.versions.length}`),
      ),
      noto,
      h(
        'div',
        { class: 'chips' },
        first.map(id =>
          chip(id, () => {
            closeModal();
            go(id);
          }),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'chip cf-all',
            onclick: () => {
              closeModal();
              attivo.skipGuard = true;
              nav('');
            },
          },
          ic('grid', 14),
          `Tutte le ${tutte.length} funzioni`,
          ic('arrow', 13),
        ),
      ),
    );
  }
  // file prodotti che non sono una versione del documento: ogni funzione che li accetta, con quel file
  const L = (outputs || []).filter(o => o?.bytes?.length);
  if (!L.length) return null;
  const files = L.map(o => new File([o.bytes], o.name, { type: o.type || (/\.pdf$/i.test(o.name) ? 'application/pdf' : '') }));
  const tutte = compatibili(files).filter(t => t !== Stato.strumento && t !== 'passa');
  if (!tutte.length) return null;
  const first = [...new Set([...rel, 'comprimi', 'unisci', 'modifica', 'pdfa', 'oscura', 'officepdf'])].filter(t => tutte.includes(t)).slice(0, 6),
    rest = tutte.filter(t => !first.includes(t));
  const usa = id => {
    closeModal();
    const t = TOOLS[id],
      ok = files.filter(f => accetta(id, f));
    handoff(id, t.multiple ? ok : ok[0]);
  };
  const box = h(
    'div',
    { class: 'chips' },
    (first.length ? first : tutte.slice(0, 6)).map(id => chip(id, () => usa(id))),
  );
  const resto = first.length ? rest : tutte.slice(6);
  if (resto.length)
    box.append(
      h(
        'button',
        {
          type: 'button',
          class: 'chip more',
          onclick: e => {
            e.currentTarget.replaceWith(...resto.map(id => chip(id, () => usa(id))));
          },
        },
        `Tutte le altre ${resto.length}…`,
      ),
    );
  return h(
    'section',
    { class: 'res-next cf', 'aria-labelledby': 'cf-h' },
    h(
      'div',
      { class: 'cf-head' },
      h('h4', { id: 'cf-h' }, ic('layers', 16), L.length === 1 ? 'Continua con questo file' : 'Continua con questi file'),
      h('span', { class: 'small muted' }, L.length === 1 ? L[0].name : `${L.length} file`),
    ),
    box,
  );
}

export function nextChips(closeModal) {
  if (!attivo.S) return null;
  return h(
    'div',
    { class: 'res-next' },
    h('div', { class: 'sec-t' }, 'Cosa fare dopo'),
    (() => {
      // prima i passi successivi più utili per questo strumento, poi gli altri a richiesta
      const all = BAR.flatMap(g => g[1]).filter(t => t !== Stato.strumento);
      const rel = ((typeof SEO !== 'undefined' && SEO.P[Stato.strumento]?.rel) || []).filter(t => all.includes(t));
      const first = [...new Set([...rel, ...['comprimi', 'modifica', 'pdfa', 'unisci', 'word', 'oscura'].filter(t => all.includes(t))])].slice(0, 6);
      const chip = t =>
        h(
          'button',
          {
            class: 'chip',
            style: { '--hue': TOOLS[t].hue },
            onclick: () => {
              closeModal();
              go(t);
            },
          },
          ic(TOOLS[t].icon, 14),
          TOOLS[t].short,
        );
      const rest = all.filter(t => !first.includes(t));
      const box = h('div', { class: 'chips' }, first.map(chip));
      if (rest.length)
        box.append(
          h(
            'button',
            {
              class: 'chip more',
              onclick: e => {
                e.currentTarget.replaceWith(...rest.map(chip));
              },
            },
            `Altri ${rest.length}…`,
          ),
        );
      return box;
    })(),
  );
}
