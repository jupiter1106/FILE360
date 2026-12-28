import { download, iconBtn, modal, toast } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { handoff } from '../app/navigazione.js';
import {
  APERTI,
  PRIO,
  STATI,
  allega,
  altri,
  ascolta,
  badge,
  cambia,
  commenta,
  crea,
  daISO,
  dato,
  decidi,
  descriviRic,
  elimina,
  file,
  io,
  leggi,
  lista,
  mio,
  nomeDi,
  partecipanti,
  passo,
  quando,
  rete,
  rispondi,
  salva,
  spunta,
  stato,
  togliPasso,
  trova,
} from '../compiti.js';
import { avv, chiedi, conferma, disegna, inAttesaDi, testoAttesa } from './pagina.js';
import { Rete } from '../rete.js';
/* Compiti: il modulo del compito nuovo e il dettaglio */
// il modulo del compito nuovo, nel pannello e sempre completo: titolo, scadenza, ora, priorità, ripetizione,
// persone, etichette, descrizione e allegati. Quello che si scrive nel titolo («venerdì alle 15 @Marco !alta #fisco»)
// vale se il campo corrispondente è rimasto vuoto; un campo compilato a mano vince sempre.
export function moduloNuovo(membri) {
  const titolo = h('input', {
    class: 'input cp-q-in',
    placeholder: 'Che cosa va fatto (es. «Mandare F24 a Rossi venerdì alle 15»)',
    'aria-label': 'Titolo del compito nuovo',
    maxlength: 300,
  });
  const anteprima = h('div', { class: 'cp-ant', 'aria-live': 'polite' });
  const descr = h('textarea', {
    class: 'input cp-nf-descr',
    rows: 2,
    maxlength: 8000,
    placeholder: 'Istruzioni, link, note (facoltativo)',
    'aria-label': 'Descrizione',
  });
  const data = h('input', { type: 'date', class: 'input', 'aria-label': 'Scadenza' }),
    ora = h('input', { type: 'time', class: 'input', 'aria-label': 'Ora della scadenza' });
  const prio = h(
    'select',
    { class: 'input', 'aria-label': 'Priorità' },
    Object.entries(PRIO).map(([k, t]) => h('option', { value: k, selected: k === 'media' }, t)),
  );
  const ric = h(
    'select',
    { class: 'input', 'aria-label': 'Si ripete' },
    [
      ['', 'No'],
      ['settimana', 'Ogni settimana'],
      ['mese', 'Ogni mese'],
      ['anno', 'Ogni anno'],
    ].map(([v, t]) => h('option', { value: v }, t)),
  );
  const tag = h('input', { class: 'input', placeholder: 'es. fisco, clienti', 'aria-label': 'Etichette' });
  const chi = membri.map(m => h('label', { class: 'cp-chk' }, h('input', { type: 'checkbox', value: m.d }), avv(m.d), m.nome));
  let files = [];
  const nomiF = h('span', { class: 'small muted cp-nf-file' });
  const pick = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    onchange: () => {
      files = [...files, ...pick.files];
      nomiF.textContent = files.map(f => f.name).join(', ');
      pick.value = '';
    },
  });
  let toccati = new Set();
  for (const [k, el] of [
    ['data', data],
    ['ora', ora],
    ['prio', prio],
    ['ric', ric],
    ['tag', tag],
  ])
    el.addEventListener('input', () => toccati.add(k));
  // quello che il titolo dice da solo, mostrato sotto: si vede subito che cosa verrà salvato
  const mostra = () => {
    const v = titolo.value;
    const x = leggi(v, membri);
    anteprima.replaceChildren(
      ...(v.trim()
        ? [
            x.scadenza && !toccati.has('data')
              ? h('span', { class: 'cp-q' }, ic('cal', 13), quando(x))
              : x.ora && !toccati.has('ora')
                ? h('span', { class: 'cp-q' }, ic('clock', 13), 'alle ' + x.ora + ' (oggi)')
                : null,
            x.ricorrenza && !toccati.has('ric') ? h('span', { class: 'cp-i' }, ic('reset', 13), descriviRic(x.ricorrenza)) : null,
            ...x.a.map(d => h('span', { class: 'cp-i' }, ic('user', 13), nomeDi(d === 'io' ? io() : d))),
            x.priorita !== 'media' && !toccati.has('prio') ? h('span', { class: 'cp-i prio-' + x.priorita }, 'priorità ' + x.priorita) : null,
            ...x.tag.map(t => h('span', { class: 'cp-tag' }, '#' + t)),
          ].filter(Boolean)
        : []),
    );
  };
  titolo.addEventListener('input', mostra);
  const svuota = () => {
    titolo.value = '';
    descr.value = '';
    data.value = '';
    ora.value = '';
    prio.value = 'media';
    ric.value = '';
    tag.value = '';
    chi.forEach(l => {
      l.querySelector('input').checked = false;
    });
    files = [];
    nomiF.textContent = '';
    toccati = new Set();
    mostra();
  };
  const salva = async () => {
    const v = titolo.value.trim();
    if (!v) {
      toast('Scrivi che cosa va fatto');
      return titolo.focus();
    }
    const x = leggi(v, membri);
    if (!x.titolo) {
      toast('Scrivi il titolo del compito');
      return titolo.focus();
    }
    const scelti = chi
      .map(l => l.querySelector('input'))
      .filter(i => i.checked)
      .map(i => i.value);
    const giorno = data.value || x.scadenza || null;
    const r = ric.value
      ? {
          ogni: ric.value,
          ...(ric.value === 'mese' && giorno ? { giorno: daISO(giorno).getDate() } : {}),
          ...(ric.value === 'settimana' && giorno ? { gs: daISO(giorno).getDay() } : {}),
        }
      : toccati.has('ric')
        ? null
        : x.ricorrenza || null;
    const etichette = [
      ...new Set([
        ...x.tag,
        ...tag.value
          .split(/[,\s]+/)
          .map(t => t.replace(/^#/, '').toLowerCase())
          .filter(Boolean),
      ]),
    ];
    const dati = {
      ...x,
      descr: descr.value,
      scadenza: giorno,
      ora: ora.value || x.ora || null,
      priorita: toccati.has('prio') ? prio.value : x.priorita !== 'media' ? x.priorita : prio.value,
      a: [...new Set([...x.a, ...scelti])],
      tag: etichette,
      ricorrenza: r,
    };
    const c = await crea(dati, files);
    svuota();
    const altri = c.a.filter(d => d !== io());
    toast(altri.length ? `Compito assegnato a ${altri.map(nomeDi).join(', ')}` : 'Compito aggiunto');
    disegna();
  };
  titolo.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      salva();
    }
  });
  const f = (t, el, cls = '') => h('label', { class: 'cp-f ' + cls }, h('span', {}, t), el);
  const el = h(
    'div',
    { class: 'cp-nf' },
    h('div', { class: 'cp-nuovo-r' }, ic('plus', 18), titolo),
    anteprima,
    h('div', { class: 'cp-nf-g' }, f('Scadenza', data), f('Ora', ora), f('Priorità', prio), f('Si ripete', ric)),
    membri.length ? h('div', { class: 'cp-f' }, h('span', {}, 'Assegna a (nessuno: è un tuo compito)'), h('div', { class: 'cp-chi-l' }, chi)) : null,
    h('div', { class: 'cp-nf-g2' }, f('Etichette', tag), f('Descrizione', descr, 'cp-nf-d')),
    h(
      'div',
      { class: 'row cp-nf-az' },
      h('button', { type: 'button', class: 'btn sm', onclick: () => pick.click() }, ic('clip', 14), 'Allega file'),
      nomiF,
      pick,
      h('button', { type: 'button', class: 'btn primary cp-nf-ok', onclick: salva }, 'Aggiungi il compito'),
    ),
  );
  return { el, titolo };
}

// il dettaglio: tutto modificabile al suo posto, con le azioni giuste per chi guarda
export async function dettaglio(id) {
  await lista();
  const c = trova(id);
  if (!c) return toast("Questo compito non c'è più", 'error');
  if (c.nuovo) {
    delete c.nuovo;
    salva();
  }
  let mref = null;
  const corpo = h('div', { class: 'cp-det' });
  // chi non ha ancora confermato: si aggiorna da solo, senza ridisegnare il resto (potresti star scrivendo un commento)
  const attesa = h('div', { class: 'cp-att-det small', role: 'status' });
  const disegnaAttesa = c => {
    const chi = altri(c).filter(d => inAttesaDi(c, d));
    attesa.replaceChildren(...chi.map(d => h('p', {}, h('b', {}, 'In attesa di conferma: '), testoAttesa(d, inAttesaDi(c, d)) + '.')));
    return attesa;
  };
  const ridisegna = () => {
    const x = trova(id);
    if (!x) {
      mref?.close();
      return;
    }
    corpo.replaceChildren(...contenuto(x).filter(Boolean));
  };
  const off = (() => {
    const f = (t, x) => {
      if (t === 'cambiato' && (!x || x.id === id)) ridisegna();
      if (t === 'attese' && trova(id)) disegnaAttesa(trova(id));
    };
    ascolta.add(f);
    return () => ascolta.delete(f);
  })();
  function contenuto(c) {
    const sonoA = mio(c) && c.da !== io(),
      sonoDa = c.da === io(),
      r = c.risposte?.[io()];
    const banner = [];
    if (sonoA && !r && APERTI.includes(c.stato))
      banner.push(
        h(
          'div',
          { class: 'cp-ban' },
          h('span', {}, h('b', {}, nomeDi(c.da)), ' ti ha assegnato questo compito' + (c.scadenza ? ` per ${quando(c)}` : '') + '.'),
          h('button', { type: 'button', class: 'btn sm primary', onclick: () => rispondi(c.id, 'accetto') }, 'Accetto'),
          h('button', { type: 'button', class: 'btn sm', onclick: () => proponi(c) }, "Proponi un'altra scadenza"),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm ghost',
              onclick: async () => {
                const m = await chiedi('Perché non puoi farlo?', {
                  sotto: `Lo legge ${nomeDi(c.da)}, che potrà darlo a qualcun altro.`,
                  segnaposto: 'es. «sono fuori sede fino a giovedì»',
                  ok: 'Manda',
                  obbligatorio: true,
                });
                if (m != null) rispondi(c.id, 'rifiuto', { motivo: m });
              },
            },
            'Non posso',
          ),
        ),
      );
    if (sonoDa)
      for (const [d, x] of Object.entries(c.risposte || {})) {
        if (x.tipo === 'proposta')
          banner.push(
            h(
              'div',
              { class: 'cp-ban' },
              h(
                'span',
                {},
                h('b', {}, nomeDi(d)),
                ` propone ${x.scadenza ? daISO(x.scadenza).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }) : "un'altra data"}${x.ora ? ' alle ' + x.ora : ''}${x.motivo ? ': «' + x.motivo + '»' : ''}.`,
              ),
              h('button', { type: 'button', class: 'btn sm primary', onclick: () => decidi(c.id, d, true) }, 'Va bene'),
              h('button', { type: 'button', class: 'btn sm', onclick: () => decidi(c.id, d, false) }, 'Resta la data'),
            ),
          );
        if (x.tipo === 'rifiuto')
          banner.push(
            h(
              'div',
              { class: 'cp-ban warn' },
              h('span', {}, h('b', {}, nomeDi(d)), ` non può farlo${x.motivo ? ': «' + x.motivo + '»' : ''}.`),
              h('button', { type: 'button', class: 'btn sm', onclick: () => riassegna(c) }, 'Assegna a qualcun altro'),
            ),
          );
      }
    if (sonoDa && c.stato === 'da verificare')
      banner.push(
        h(
          'div',
          { class: 'cp-ban ok' },
          h('span', {}, 'Segnato come fatto. Va bene così?'),
          h('button', { type: 'button', class: 'btn sm primary', onclick: () => stato(c.id, 'completato') }, 'Approva'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm',
              onclick: async () => {
                const m = await chiedi('Cosa manca?', { sotto: 'Lo legge chi l’ha fatto, e il compito torna «In corso».', ok: 'Riapri', obbligatorio: true });
                if (m != null) {
                  commenta(c.id, 'Riaperto: ' + m);
                  stato(c.id, 'in corso', m);
                }
              },
            },
            'Riapri',
          ),
        ),
      );
    // titolo su più righe se serve (al telefono non si taglia), Invio conferma
    const tit = h('textarea', { class: 'cp-det-tit', rows: 1, maxlength: 200, 'aria-label': 'Titolo del compito' });
    tit.value = c.titolo;
    const alto = () => {
      tit.style.height = 'auto';
      tit.style.height = tit.scrollHeight + 'px';
    };
    tit.addEventListener('input', alto);
    requestAnimationFrame(alto);
    tit.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        tit.blur();
      }
    });
    tit.addEventListener('change', () => cambia(c.id, { titolo: tit.value.replace(/\s+/g, ' ').trim() || c.titolo }));
    const statoBtns = h(
      'div',
      { class: 'cp-stati', role: 'group', 'aria-label': 'Stato' },
      ['da fare', 'in corso', 'in attesa', 'sospeso', 'completato', 'annullato'].map(s =>
        h(
          'button',
          {
            type: 'button',
            class: 'cp-sb ' + STATI[s].c,
            'aria-pressed': String(c.stato === s || (s === 'completato' && c.stato === 'da verificare')),
            onclick: async () => {
              if (s === 'in attesa') {
                const m = await chiedi('In attesa di cosa?', { valore: c.attesa || '', segnaposto: 'es. «documenti del cliente»', ok: 'Metti in attesa' });
                if (m == null) return;
                stato(c.id, s, m);
              } else if (s === 'annullato' || s === 'sospeso') {
                const m = await chiedi(s === 'annullato' ? 'Perché si annulla?' : 'Perché si sospende?', {
                  sotto: 'Facoltativo: resta nella cronologia.',
                  ok: s === 'annullato' ? 'Annulla il compito' : 'Sospendi',
                });
                if (m == null) return;
                stato(c.id, s, m);
              } else stato(c.id, s);
            },
          },
          s === 'completato' && c.da !== io() ? 'Fatto' : STATI[s].t,
        ),
      ),
    );
    const data = h('input', { type: 'date', class: 'input', value: c.scadenza || '', 'aria-label': 'Scadenza' }),
      ora = h('input', { type: 'time', class: 'input', value: c.ora || '', 'aria-label': 'Ora' });
    const cambiaData = async () => {
      if ((data.value || null) === (c.scadenza || null) && (ora.value || null) === (c.ora || null)) return;
      const m = c.scadenza
        ? await chiedi('Perché cambia la scadenza?', {
            sotto: 'Facoltativo: resta nella cronologia, così si sa perché è stata rimodulata.',
            segnaposto: 'es. «il cliente manda i documenti lunedì»',
            ok: 'Cambia la scadenza',
          })
        : '';
      if (m == null) {
        data.value = c.scadenza || '';
        ora.value = c.ora || '';
        return;
      }
      cambia(c.id, { scadenza: data.value || null, ora: ora.value || null }, { motivo: m });
    };
    data.addEventListener('change', cambiaData);
    ora.addEventListener('change', cambiaData);
    const prio = h(
      'select',
      { class: 'input', 'aria-label': 'Priorità' },
      Object.entries(PRIO).map(([k, t]) => h('option', { value: k, selected: c.priorita === k }, t)),
    );
    prio.addEventListener('change', () => cambia(c.id, { priorita: prio.value }));
    const descr = h('textarea', { class: 'input cp-descr', rows: 4, maxlength: 8000, placeholder: 'Aggiungi i dettagli…', 'aria-label': 'Descrizione' });
    descr.value = c.descr || '';
    descr.addEventListener('change', () => cambia(c.id, { descr: descr.value }));
    const nuovoPasso = h('input', { class: 'input', placeholder: 'Aggiungi un passo e premi Invio', 'aria-label': 'Nuovo passo' });
    nuovoPasso.addEventListener('keydown', e => {
      if (e.key === 'Enter' && nuovoPasso.value.trim()) {
        passo(c.id, nuovoPasso.value);
        nuovoPasso.value = '';
      }
    });
    const pick = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      onchange: () => {
        allega(c.id, [...pick.files]);
        pick.value = '';
      },
    });
    const com = h('textarea', { class: 'input', rows: 2, maxlength: 4000, placeholder: 'Scrivi un commento (Invio per mandare)', 'aria-label': 'Commento' });
    com.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (com.value.trim()) {
          commenta(c.id, com.value);
          com.value = '';
        }
      }
    });
    const persone = (c.a || []).length ? c.a : [c.da];
    return [
      ...banner,
      h('div', { class: 'cp-det-h' }, tit),
      statoBtns,
      disegnaAttesa(c),
      c.stato === 'in attesa' && c.attesa ? h('p', { class: 'small muted' }, 'In attesa di: ' + c.attesa) : null,
      h(
        'div',
        { class: 'cp-det-g' },
        h('label', { class: 'cp-f' }, h('span', {}, 'Scadenza'), h('div', { class: 'row' }, data, ora)),
        h('label', { class: 'cp-f' }, h('span', {}, 'Priorità'), prio),
        h(
          'div',
          { class: 'cp-f' },
          h('span', {}, 'Chi lo fa'),
          h(
            'div',
            { class: 'row cp-pers' },
            ...persone.map(d =>
              h(
                'span',
                { class: 'cp-pchip' },
                avv(d),
                nomeDi(d),
                c.risposte?.[d]
                  ? h(
                      'small',
                      { class: 'muted' },
                      ' · ' +
                        ({ accetto: 'ha accettato', proposta: "propone un'altra data", rifiuto: 'non può', respinta: 'proposta respinta' }[
                          c.risposte[d].tipo
                        ] || ''),
                    )
                  : null,
              ),
            ),
            c.da === io() && rete() && Rete.altri().length
              ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => riassegna(c) }, altri(c).length ? 'Cambia' : 'Assegna a un collega')
              : null,
          ),
        ),
        h(
          'div',
          { class: 'cp-f' },
          h('span', {}, altri(c).length ? 'Dato da' : 'Creato'),
          h(
            'div',
            { class: 'row cp-pers' },
            altri(c).length ? h('span', { class: 'cp-pchip' }, avv(c.da), nomeDi(c.da)) : null,
            h('small', { class: 'muted' }, new Date(c.creato).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })),
          ),
        ),
        c.ricorrenza ? h('div', { class: 'cp-f' }, h('span', {}, 'Si ripete'), h('span', {}, descriviRic(c.ricorrenza))) : null,
      ),
      h('div', { class: 'cp-f' }, h('span', {}, 'Descrizione'), descr),
      h(
        'div',
        { class: 'cp-f' },
        h('span', {}, `Passi${c.passi.length ? ` (${c.passi.filter(p => p.fatto).length} di ${c.passi.length})` : ''}`),
        h(
          'div',
          { class: 'cp-passi' },
          c.passi.map(p =>
            h(
              'div',
              { class: 'cp-passo' + (p.fatto ? ' fatto' : '') },
              h('label', {}, h('input', { type: 'checkbox', checked: p.fatto, onchange: () => spunta(c.id, p.id) }), h('span', {}, p.t)),
              iconBtn('x', 'Togli il passo', () => togliPasso(c.id, p.id)),
            ),
          ),
        ),
        nuovoPasso,
      ),
      h(
        'div',
        { class: 'cp-f' },
        h('span', {}, 'Allegati'),
        h(
          'div',
          { class: 'cp-all' },
          c.allegati.map(a =>
            h(
              'div',
              { class: 'cp-alleg' },
              ic('file', 16),
              h('span', { class: 'cp-alleg-n', title: a.nome }, a.nome),
              h('small', { class: 'muted' }, Rete?.peso ? Rete.peso(a.size) : ''),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm',
                  'aria-label': 'Scarica ' + a.nome,
                  onclick: async () => {
                    const f = await file(c, a);
                    if (!f) return toast('Il file non è ancora arrivato su questo computer: riprova tra poco', 'error');
                    download(f, a.nome, a.tipo || f.type || 'application/octet-stream');
                  },
                },
                ic('download', 14),
              ),
              /\.pdf$/i.test(a.nome)
                ? h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn sm',
                      'aria-label': 'Apri ' + a.nome + ' in file360',
                      onclick: async () => {
                        const f = await file(c, a);
                        if (!f) return toast('Il file non è ancora arrivato su questo computer', 'error');
                        mref.close();
                        handoff('modifica', [f instanceof File ? f : new File([f], a.nome, { type: 'application/pdf' })]);
                      },
                    },
                    'Apri',
                  )
                : null,
            ),
          ),
        ),
        h('button', { type: 'button', class: 'btn sm', onclick: () => pick.click() }, ic('clip', 14), 'Allega file'),
        pick,
      ),
      h(
        'div',
        { class: 'cp-f' },
        h('span', {}, 'Commenti'),
        h(
          'div',
          { class: 'cp-com' },
          c.commenti.map(k =>
            h(
              'div',
              { class: 'cp-c' },
              avv(k.chi),
              h(
                'div',
                {},
                h('b', {}, nomeDi(k.chi)),
                h(
                  'small',
                  { class: 'muted' },
                  ' ' + new Date(k.t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
                ),
                h('p', {}, k.testo),
              ),
            ),
          ),
        ),
        com,
      ),
      h(
        'details',
        { class: 'cp-storia' },
        h('summary', {}, `Cronologia (${c.storia.length})`),
        h(
          'ol',
          {},
          [...c.storia]
            .reverse()
            .map(v =>
              h(
                'li',
                {},
                h(
                  'small',
                  { class: 'muted' },
                  new Date(v.t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ',
                ),
                racconta(v),
              ),
            ),
        ),
      ),
      h(
        'div',
        { class: 'row cp-az' },
        dato(c) && APERTI.includes(c.stato)
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                onclick: () => {
                  commenta(c.id, '⏰ Promemoria: come procede?');
                  toast('Promemoria mandato');
                },
              },
              ic('bell', 14),
              'Sollecita',
            )
          : null,
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copia(c) }, ic('copy', 14), 'Copia'),
        c.da === io() || !altri(c).length
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn sm danger-ghost',
                onclick: async () => {
                  if (
                    !(await conferma(
                      'Eliminare il compito?',
                      altri(c).length
                        ? 'Sparisce anche per i colleghi a cui l’hai assegnato. Se è solo da chiudere, segnalo fatto o annullato.'
                        : 'Non si può annullare.',
                      'Elimina',
                      true,
                    ))
                  )
                    return;
                  try {
                    await elimina(c.id);
                  } catch (e) {
                    return toast(e.message, 'error');
                  }
                  mref.close();
                  disegna();
                },
              },
              'Elimina',
            )
          : null,
        h('button', { type: 'button', class: 'btn sm primary', 'data-autofocus': '', onclick: () => mref.close() }, 'Chiudi'),
      ),
    ];
  }
  ridisegna();
  mref = modal(corpo, {
    width: 760,
    label: 'Compito',
    onClose: () => {
      off();
      disegna();
      badge();
    },
  });
}

function racconta(v) {
  const chi = nomeDi(v.chi),
    dd = x => (x && x[0] ? daISO(x[0]).toLocaleDateString('it-IT') + (x[1] ? ' ' + x[1] : '') : 'nessuna');
  switch (v.cosa) {
    case 'creato':
      return `${chi} ha creato il compito` + ((v.a || []).length ? ` per ${(v.a || []).map(nomeDi).join(', ')}` : '');
    case 'rimodulato':
      return `${chi} ha rimodulato la scadenza: da ${dd(v.da)} a ${dd(v.a)}` + (v.motivo ? ` — «${v.motivo}»` : '');
    case 'stato':
      return `${chi}: da «${STATI[v.da]?.t || v.da}» a «${STATI[v.a]?.t || v.a}»` + (v.motivo ? ` — «${v.motivo}»` : '');
    case 'modificato':
      return `${chi} ha modificato ${(v.campi || []).map(k => ({ titolo: 'il titolo', descr: 'la descrizione', priorita: 'la priorità', tag: 'le etichette', ricorrenza: 'la ripetizione' })[k] || k).join(', ')}`;
    case 'assegnato':
      return `${chi} l'ha assegnato a ${(v.a || []).map(nomeDi).join(', ') || 'sé'}`;
    case 'accettato':
      return `${chi} ha accettato`;
    case 'proposta':
      return `${chi} ha proposto ${v.scadenza ? daISO(v.scadenza).toLocaleDateString('it-IT') : "un'altra data"}` + (v.motivo ? ` — «${v.motivo}»` : '');
    case 'proposta respinta':
      return `${chi} ha tenuto la scadenza`;
    case 'rifiutato':
      return `${chi} non può farlo` + (v.motivo ? ` — «${v.motivo}»` : '');
    case 'allegato':
      return `${chi} ha allegato ${(v.nomi || []).join(', ')}`;
    default:
      return `${chi}: ${v.cosa}`;
  }
}

function proponi(c) {
  let mref = null;
  const data = h('input', { type: 'date', class: 'input', value: c.scadenza || '', 'aria-label': 'Nuova scadenza' }),
    ora = h('input', { type: 'time', class: 'input', value: c.ora || '', 'aria-label': 'Ora' }),
    mot = h('input', { class: 'input', maxlength: 300, placeholder: 'Perché (es. «aspetto i documenti dal cliente»)', 'aria-label': 'Motivo' });
  mref = modal(
    h(
      'div',
      { class: 'cp-mod' },
      h('h3', {}, "Proponi un'altra scadenza"),
      h('p', { class: 'small muted' }, `La vede ${nomeDi(c.da)}, che può accettarla o tenere la data.`),
      h('div', { class: 'cp-f2' }, h('label', { class: 'cp-f' }, h('span', {}, 'Scadenza'), data), h('label', { class: 'cp-f' }, h('span', {}, 'Ora'), ora)),
      h('label', { class: 'cp-f' }, h('span', {}, 'Motivo'), mot),
      h(
        'div',
        { class: 'row cp-az' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary',
            onclick: async () => {
              if (!data.value) return data.focus();
              await rispondi(c.id, 'proposta', { scadenza: data.value, ora: ora.value || null, motivo: mot.value });
              mref.close();
              toast('Proposta mandata a ' + nomeDi(c.da));
            },
          },
          'Manda la proposta',
        ),
      ),
    ),
    { width: 460, label: "Proponi un'altra scadenza" },
  );
}

function riassegna(c) {
  let mref = null;
  const membri = rete() ? Rete.altri() : [];
  const chi = membri.map(m =>
    h('label', { class: 'cp-chk' }, h('input', { type: 'checkbox', value: m.d, checked: (c.a || []).includes(m.d) }), avv(m.d), m.nome),
  );
  mref = modal(
    h(
      'div',
      { class: 'cp-mod' },
      h('h3', {}, 'Chi lo fa'),
      h(
        'div',
        { class: 'cp-chi-l' },
        h('label', { class: 'cp-chk' }, h('input', { type: 'checkbox', value: io(), checked: (c.a || []).includes(io()) }), avv(io()), 'Io'),
        chi,
      ),
      h(
        'div',
        { class: 'row cp-az' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary',
            onclick: async () => {
              const a = [...mref.box.querySelectorAll('input:checked')].map(i => i.value),
                prima = altri(c);
              const nuovoA = a.filter(d => d !== io());
              c.risposte = Object.fromEntries(Object.entries(c.risposte || {}).filter(([d]) => a.includes(d) && !['rifiuto'].includes(c.risposte[d].tipo)));
              await cambia(c.id, { a });
              const tolti = prima.filter(d => !partecipanti(c).includes(d));
              for (const d of tolti) Rete.mandaCompito(d, { compito: { ...c } }).catch(() => {}); // chi è stato tolto lo sa (e lo toglie dalla sua lista)
              mref.close();
              toast(nuovoA.length ? 'Assegnato a ' + nuovoA.map(nomeDi).join(', ') : 'Ora è un tuo compito');
            },
          },
          'Salva',
        ),
      ),
    ),
    { width: 460, label: 'Chi lo fa' },
  );
}

async function copia(c) {
  const t = [
    `${c.titolo}`,
    c.scadenza ? `Scadenza: ${daISO(c.scadenza).toLocaleDateString('it-IT')}${c.ora ? ' ' + c.ora : ''}` : null,
    `Stato: ${STATI[c.stato]?.t}`,
    (c.a || []).length ? `Lo fa: ${c.a.map(nomeDi).join(', ')}` : null,
    c.descr ? '\n' + c.descr : null,
    c.passi.length ? '\n' + c.passi.map(p => (p.fatto ? '☑ ' : '☐ ') + p.t).join('\n') : null,
  ]
    .filter(Boolean)
    .join('\n');
  try {
    await navigator.clipboard.writeText(t);
  } catch {
    const x = h('textarea');
    x.value = t;
    document.body.append(x);
    x.select();
    try {
      document.execCommand('copy');
    } finally {
      x.remove();
    }
  }
  toast('Compito copiato');
}

export const on = f => (ascolta.add(f), () => ascolta.delete(f));
