import { Store } from './archivio.js';
import { copyText, download, fmtSize, modal, plural } from './avvio.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { fmtDur } from './lavori.js';
import { onLeave } from './navigazione.js';
import { Activity } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
import STILE_DEL_MODULO from '../stile/moduli/app-attivita.css';
aggiungiStile(STILE_DEL_MODULO, 'app-attivita');
/* file360 · Attività: la pagina del registro e l'esportazione CSV/JSON (la registrazione resta nel nucleo, facciata Activity in 16-firma) */
export const AttivitaPagina = (() => {
  const { ST, list } = Activity;
  /* —— esportazione —— */
  const when = t =>
    new Date(t).toLocaleString('it-IT', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const iso = t => {
    const d = new Date(t),
      z = -d.getTimezoneOffset(),
      p = n => String(Math.abs(n)).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${z >= 0 ? '+' : '-'}${p(Math.floor(Math.abs(z) / 60))}:${p(Math.abs(z) % 60)}`;
  };
  function csv(rows) {
    const q = v => {
      const s = String(v ?? '');
      return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const head = [
      'data_ora',
      'strumento',
      'operazione',
      'file_input',
      'byte_input',
      'file_output',
      'byte_output',
      'sha256_output',
      'esito',
      'durata_secondi',
      'errore',
    ];
    const lines = rows.map(e =>
      [
        iso(e.at),
        e.toolName,
        e.op,
        e.inputs.map(f => f.name).join(' | '),
        e.inputs.map(f => f.size).join(' | '),
        e.outputs.map(f => f.name).join(' | '),
        e.outputs.map(f => f.size).join(' | '),
        e.outputs.map(f => f.sha256 || '').join(' | '),
        e.outcome,
        (e.ms / 1000).toFixed(1).replace('.', ','),
        e.error || '',
      ]
        .map(q)
        .join(';'),
    );
    return '﻿' + [head.join(';'), ...lines].join('\r\n');
  }
  const json = rows =>
    JSON.stringify(
      {
        generato: iso(Date.now()),
        applicazione: 'file360',
        voci: rows.map(e => ({
          data_ora: iso(e.at),
          strumento: e.toolName,
          operazione: e.op || null,
          input: e.inputs,
          output: e.outputs,
          esito: e.outcome,
          durata_ms: e.ms,
          errore: e.error || null,
        })),
      },
      null,
      2,
    );

  /* —— la pagina —— */
  const OUT = { completato: ['Completato', 'ok'], errore: ['Errore', 'err'], annullato: ['Annullato', 'mute'] };
  function render(body) {
    const st = { q: '', out: 'tutti', rows: [] };
    const search = h('input', {
      class: 'input act-q',
      type: 'search',
      placeholder: 'Cerca per file o strumento',
      oninput: () => {
        st.q = search.value.trim().toLowerCase();
        draw();
      },
    });
    const outSel = h(
      'select',
      {
        class: 'input act-f',
        'aria-label': 'Mostra le attività per esito',
        onchange: () => {
          st.out = outSel.value;
          draw();
        },
      },
      [
        ['tutti', 'Tutti gli esiti'],
        ['completato', 'Completati'],
        ['errore', 'Con errore'],
        ['annullato', 'Annullati'],
      ].map(([v, l]) => h('option', { value: v }, l)),
    );
    const shown = () =>
      st.rows.filter(
        e =>
          (st.out === 'tutti' || e.outcome === st.out) &&
          (!st.q ||
            [e.toolName, e.op, ...e.inputs.map(f => f.name), ...e.outputs.map(f => f.name), e.outputs.map(f => f.sha256 || '').join(' ')]
              .join(' ')
              .toLowerCase()
              .includes(st.q)),
      );
    const stamp = () => new Date().toISOString().slice(0, 10);
    const bar = h(
      'div',
      { class: 'act-bar' },
      search,
      outSel,
      h(
        'button',
        { class: 'btn sm act-csv', onclick: () => download(new TextEncoder().encode(csv(shown())), `attivita-officina-${stamp()}.csv`, 'text/csv') },
        ic('download', 15),
        'CSV',
      ),
      h(
        'button',
        { class: 'btn sm act-json', onclick: () => download(new TextEncoder().encode(json(shown())), `attivita-officina-${stamp()}.json`, 'application/json') },
        ic('download', 15),
        'JSON',
      ),
      h(
        'button',
        {
          class: 'btn sm ghost act-clear',
          onclick: () => {
            const m = modal(
              [
                h('h3', {}, 'Svuotare il registro?'),
                h('p', {}, 'Le voci delle attività vengono cancellate da questo browser. I progetti e i file non vengono toccati.'),
                h(
                  'div',
                  { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
                  h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
                  h(
                    'button',
                    {
                      class: 'btn danger',
                      onclick: async () => {
                        m.close();
                        await Store.clear(ST).catch(() => {});
                        load();
                      },
                    },
                    'Svuota',
                  ),
                ),
              ],
              { width: 420 },
            );
          },
        },
        ic('trash', 15),
        'Svuota',
      ),
    );
    const listEl = h('div', { class: 'act-list' });
    const sum = h('div', { class: 'act-sum muted small' });
    const fl = (arr, sha) =>
      arr.length
        ? h(
            'div',
            { class: 'act-files' },
            arr.map(f =>
              h(
                'div',
                { class: 'act-file' },
                h('span', { class: 'act-fn', title: f.name }, f.name),
                h('span', { class: 'muted' }, fmtSize(f.size)),
                sha && f.sha256
                  ? h(
                      'button',
                      { class: 'act-sha', title: 'SHA-256: ' + f.sha256 + ' — clicca per copiarlo', onclick: () => copyText(f.sha256) },
                      'SHA-256 ' + f.sha256.slice(0, 12) + '…',
                    )
                  : null,
              ),
            ),
          )
        : h('span', { class: 'muted' }, '—');
    function draw() {
      const rows = shown();
      sum.textContent = st.rows.length
        ? `${plural(rows.length, 'attività', 'attività')}${rows.length !== st.rows.length ? ` su ${st.rows.length}` : ''} · il registro resta solo in questo browser`
        : '';
      if (!st.rows.length) {
        listEl.replaceChildren(
          h(
            'div',
            { class: 'act-empty' },
            ic('activity', 26),
            h('b', {}, 'Ancora nessuna attività'),
            h(
              'span',
              { class: 'muted small' },
              'Qui trovi ogni operazione fatta: file di partenza, risultato, esito, durata e impronta SHA-256 del file prodotto.',
            ),
          ),
        );
        return;
      }
      listEl.replaceChildren(
        h(
          'div',
          { class: 'act-row act-head' },
          h('span', {}, 'Quando'),
          h('span', {}, 'Strumento'),
          h('span', {}, 'File di partenza'),
          h('span', {}, 'Risultato'),
          h('span', {}, 'Esito'),
          h('span', {}, 'Durata'),
        ),
        ...rows.slice(0, 500).map(e => {
          const [ol, oc] = OUT[e.outcome] || [e.outcome, 'mute'],
            t = e.tool && TOOLS[e.tool];
          return h(
            'div',
            { class: 'act-row', style: t ? { '--hue': t.hue } : null },
            h('span', { class: 'act-when' }, when(e.at)),
            h(
              'span',
              { class: 'act-tool' },
              t ? ic(t.icon, 15) : null,
              h('span', {}, e.toolName, e.op && e.op !== e.toolName ? h('small', { class: 'muted' }, e.op) : null),
            ),
            fl(e.inputs),
            fl(e.outputs, true),
            h(
              'span',
              { class: 'act-out ' + oc },
              ol,
              e.error ? h('details', {}, h('summary', {}, 'perché'), h('p', {}, e.error), e.tech ? h('pre', {}, e.tech) : null) : null,
            ),
            h('span', { class: 'act-ms' }, e.ms ? fmtDur(e.ms) : '—'),
          );
        }),
        ...(rows.length > 500
          ? [h('div', { class: 'muted small', style: { padding: '10px' } }, `Mostrate le 500 più recenti: l’esportazione le comprende tutte (${rows.length}).`)]
          : []),
      );
    }
    async function load() {
      st.rows = await list();
      draw();
      bar.querySelectorAll('.act-csv, .act-json, .act-clear').forEach(b => {
        b.disabled = !st.rows.length;
      });
    }
    body.replaceChildren(h('div', { class: 'act' }, bar, sum, listEl));
    load();
    onLeave(Activity.ascolta(load));
  }
  return { render, csv, json };
})();
