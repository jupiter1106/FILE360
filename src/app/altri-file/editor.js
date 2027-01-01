import { campoNomi } from './nomi.js';
import { campoDomande, scritteDi } from './parole.js';
import { ritocca, siRitocca } from './ritocca.js';
import { Salvate } from './salvate.js';
import { carica, iconBtn, modal, toast } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Ricette › la finestra di una ricetta con le proprie scelte: nome, nome dei PDF, e i passaggi da ritoccare, spostare, togliere o
   aggiungere (ritocca.js). Niente cambia finché non si salva.
   bozza: { nome, nomi, chiedi, l }, quando si torna da un ritocco */
export async function finestraRicetta(r, bozza = null) {
  let l = bozza?.l || (await Salvate.leggi(r.id).catch(() => null));
  if (!l?.length)
    return Errors.show(new Error(`Le scelte di «${r.name}» non sono più in questo browser: rifai i passaggi su un documento e salvala di nuovo.`));
  let domande = null;
  const nome = h('input', { class: 'input rc-name', value: bozza?.nome ?? r.name, maxlength: 60 }),
    nomi = campoNomi(
      bozza?.nomi ?? r.nomi,
      'Contratto Rossi',
      () => nome.value.trim(),
      () => domande?.aggiorna(),
    ),
    passi = h('div', { class: 'rc-steps', role: 'list' }),
    adesso = () => ({ r, nome: nome.value, nomi: nomi.valore(), chiedi: domande.scritte(), l }),
    apri = k => ritocca(adesso(), k, () => m.close()),
    // scambia due vicini, e il cursore resta sul pulsante premuto
    sposta = (k, verso) => {
      const n = l.slice();
      [n[k], n[k + verso]] = [n[k + verso], n[k]];
      l = n;
      disegna();
      const riga = passi.children[k + verso];
      (
        riga.querySelector(verso < 0 ? '.rc-up:not(:disabled)' : '.rc-down:not(:disabled)') ||
        riga.querySelector('.rc-up:not(:disabled), .rc-down:not(:disabled)')
      )?.focus();
    },
    freccia = (k, verso, p) => {
      const b = iconBtn('chevron', `Sposta ${verso < 0 ? 'su' : 'giù'}: ${p.label}`, () => sposta(k, verso), `icon-btn ${verso < 0 ? 'rc-up' : 'rc-down'}`);
      b.disabled = verso < 0 ? !k : k === l.length - 1;
      return b;
    },
    disegna = () => {
      domande.aggiorna();
      passi.replaceChildren(
        ...l.map((p, k) =>
          h(
            'div',
            { class: 'rc-step', role: 'listitem' },
            h(
              'div',
              { class: 'rc-sh', style: { flexWrap: 'wrap' } },
              h('span', { class: 'as-n' }, k + 1),
              h('span', { class: 'as-si' }, ic(TOOLS[p.tool]?.icon || 'file', 16)),
              h('span', { class: 'rc-ct', style: { flex: '1 1 150px' } }, h('b', {}, p.label), p.che ? h('span', { class: 'muted small' }, p.che) : null),
              h(
                'span',
                { class: 'rc-sa', style: { marginLeft: 'auto' } },
                siRitocca(p) ? iconBtn('edit', `Ritocca: ${p.label}`, () => apri(k)) : null,
                l.length > 1 ? freccia(k, -1, p) : null,
                l.length > 1 ? freccia(k, 1, p) : null,
                l.length > 1
                  ? iconBtn('x', `Togli il passaggio: ${p.label}`, () => {
                      l = l.filter(x => x !== p);
                      disegna();
                    })
                  : null,
              ),
            ),
          ),
        ),
      );
    };
  domande = campoDomande(bozza?.chiedi ?? r.chiedi, () => scritteDi({ nomi: nomi.valore(), fatti: true }, l, {}));
  async function salva() {
    const n = nome.value.trim();
    if (!n) {
      nome.focus();
      return toast('Dai un nome alla ricetta', 'error');
    }
    const chiedi = domande.valore();
    if (!chiedi) return;
    try {
      const { salvaRicetta } = await carica('salvaRicetta'),
        c = await salvaRicetta({ ...r, name: n, nomi: nomi.valore(), chiedi }, l);
      m.close();
      toast(`Ricetta «${c.name}» salvata`);
    } catch (e) {
      Errors.show(e);
    }
  }
  const m = modal(
    [
      h('h3', { style: { marginBottom: '14px' } }, 'Modifica la ricetta'),
      h('label', { style: { display: 'grid', gap: '6px', fontWeight: 600 } }, 'Nome', nome),
      h('div', { class: 'sec-t', style: { marginTop: '16px' } }, 'Passaggi'),
      passi,
      h(
        'button',
        { type: 'button', class: 'btn sm rc-piu', style: { margin: '4px 0 16px' }, onclick: () => apri(null) },
        ic('plus', 15),
        'Aggiungi un passaggio',
      ),
      nomi.el,
      domande.el,
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '16px' } },
        h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'),
        h('button', { type: 'button', class: 'btn primary rc-save', onclick: salva }, 'Salva la ricetta'),
      ),
    ],
    { width: 600 },
  );
  disegna();
}
