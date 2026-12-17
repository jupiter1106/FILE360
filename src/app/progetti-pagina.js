import { Store } from './archivio.js';
import { carica, download, fmtSize, iconBtn, isPdf, modal, plural, stripExt, toast } from './avvio.js';
import { Preview } from './documento-attivo.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { handoff, nav, onLeave } from './navigazione.js';
import { Projects } from './progetti.js';
import { Cloud } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
import STILE_DEL_MODULO from '../stile/moduli/app-progetti-pagina.css';
aggiungiStile(STILE_DEL_MODULO, 'app-progetti-pagina');
/* file360 · Progetti: la pagina (nel nucleo restano il salvataggio, «Riprendi» e la facciata Projects) */
export const ProgettiPagina = (() => {
  const { getBytes, openProject, remove, rename, list, gc, ST, ago, counts } = Projects;
  function render(body) {
    const st = { q: '', open: null };
    const search = h('input', {
      class: 'input pj-q',
      type: 'search',
      placeholder: 'Cerca un progetto o un file',
      oninput: () => {
        st.q = search.value.trim().toLowerCase();
        draw();
      },
    });
    const space = h('span', { class: 'muted small pj-space' });
    const grid = h('div', { class: 'pj-grid' });
    const detail = h('div', { class: 'pj-detail' });
    let all = [];
    const dlBlob = async (k, name, type) => {
      const b = await getBytes(k);
      if (b) download(b, name, type || (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream'));
      else toast('File non più disponibile', 'error');
    };
    const pvBlob = async (k, name) => {
      const b = await getBytes(k);
      if (b && typeof Preview !== 'undefined') Preview.open({ bytes: b, name });
    };
    const openIn = async (k, name, type) => {
      const b = await getBytes(k);
      if (!b) return;
      const f = new File([b], name, { type: type || (/\.pdf$/i.test(name) ? 'application/pdf' : '') });
      const choose = Object.entries(TOOLS).filter(([id, t]) => t.pdfIn !== false && (isPdf(f) || /image/.test(t.accept || '')) && t.chain !== false);
      const m = modal(
        [
          h('h3', {}, `Apri «${name}» con…`),
          h(
            'div',
            { class: 'chips', style: { marginTop: '10px' } },
            choose.map(([id, t]) =>
              h(
                'button',
                {
                  class: 'chip',
                  style: { '--hue': t.hue },
                  onclick: () => {
                    m.close();
                    handoff(id, f);
                  },
                },
                ic(t.icon, 14),
                t.short,
              ),
            ),
          ),
        ],
        { width: 520 },
      );
    };
    function card(p) {
      const isCur = Projects.current()?.id === p.id;
      return h(
        'div',
        { class: 'pj-card' + (st.open === p.id ? ' on' : ''), dataset: { id: p.id } },
        h(
          'button',
          { class: 'pj-thumb', title: 'Apri il progetto', onclick: () => openProject(p.id) },
          p.thumb ? h('img', { src: p.thumb, alt: '' }) : ic('project', 34),
        ),
        h(
          'div',
          { class: 'pj-info' },
          h('b', { class: 'pj-name', title: p.name }, p.name, isCur ? h('span', { class: 'pj-cur' }, 'aperto') : null),
          h('span', { class: 'muted small' }, `Modificato ${ago(p.updated)}`),
          h('span', { class: 'muted small' }, counts(p) || 'vuoto'),
          p.draft && TOOLS[p.draft.tool] ? h('span', { class: 'pj-pend small' }, `Modifiche in «${TOOLS[p.draft.tool].short}» da applicare`) : null,
        ),
        h(
          'div',
          { class: 'pj-acts' },
          h('button', { class: 'btn sm primary pj-open', onclick: () => openProject(p.id) }, 'Apri'),
          h(
            'button',
            {
              class: 'btn sm pj-more',
              onclick: () => {
                st.open = st.open === p.id ? null : p.id;
                draw();
              },
            },
            st.open === p.id ? 'Chiudi' : 'Contenuto',
          ),
          iconBtn('edit', 'Rinomina', async () => {
            const n = await (await carica('askText')).askText('Nome del progetto', p.name);
            if (n) {
              await rename(p.id, n);
              load();
            }
          }),
          iconBtn('trash', 'Elimina il progetto', () => {
            const m = modal(
              [
                h('h3', {}, 'Eliminare il progetto?'),
                h(
                  'p',
                  {},
                  `«${p.name}»: file, versioni e risultati vengono cancellati da questo browser. I file che hai già scaricato restano dove li hai salvati.`,
                ),
                h(
                  'div',
                  { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
                  h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
                  h(
                    'button',
                    {
                      class: 'btn danger pj-del-ok',
                      onclick: async () => {
                        m.close();
                        await remove(p.id);
                        if (st.open === p.id) st.open = null;
                        load();
                      },
                    },
                    'Elimina',
                  ),
                ),
              ],
              { width: 440 },
            );
          }),
        ),
      );
    }
    function contents(p) {
      const sec2 = (t, rows, empty) =>
        h(
          'div',
          { class: 'pj-sec' },
          h('div', { class: 'sec-t' }, t),
          rows.length ? h('div', { class: 'pj-rows' }, rows) : h('div', { class: 'muted small' }, empty),
        );
      const row = (icn, name, sub, acts) =>
        h(
          'div',
          { class: 'pj-row' },
          ic(icn, 17),
          h('div', { class: 'pj-rt' }, h('b', { title: name }, name), h('span', { class: 'muted small' }, sub)),
          h('div', { class: 'pj-ra' }, acts),
        );
      const vers = p.versions
        .map((v, i) => ({ v, i }))
        .reverse()
        .map(({ v, i }) =>
          row('layers', `v${i + 1} · ${v.label}`, `${new Date(v.at).toLocaleString('it-IT')} · ${fmtSize(v.size)}${i === p.cur ? ' · in uso' : ''}`, [
            h('button', { class: 'btn sm pj-restore', onclick: () => openProject(p.id, { version: i }) }, i === p.cur ? 'Apri' : 'Riprendi questa'),
            iconBtn('eye', 'Anteprima', () => pvBlob(v.key, v.name)),
            iconBtn('download', 'Scarica', () => dlBlob(v.key, i ? `${stripExt(v.name)}-v${i + 1}.pdf` : v.name, 'application/pdf')),
          ]),
        );
      const files = p.files.map(f =>
        row('file', f.name, `${fmtSize(f.size)} · caricato ${ago(f.at)}`, [
          h('button', { class: 'btn sm', onclick: () => openIn(f.key, f.name, f.type) }, 'Apri con…'),
          iconBtn('download', 'Scarica', () => dlBlob(f.key, f.name, f.type)),
        ]),
      );
      const res = p.results
        .slice()
        .reverse()
        .map(r =>
          row('check', r.name, `${fmtSize(r.size)} · ${r.tool && TOOLS[r.tool] ? TOOLS[r.tool].short + ' · ' : ''}${ago(r.at)}`, [
            typeof Preview !== 'undefined' && Preview.can({ name: r.name, bytes: new Uint8Array(1) })
              ? iconBtn('eye', 'Anteprima', () => pvBlob(r.key, r.name))
              : null,
            /\.pdf$/i.test(r.name) ? h('button', { class: 'btn sm', onclick: () => openIn(r.key, r.name, r.type) }, 'Apri con…') : null,
            typeof Cloud !== 'undefined'
              ? iconBtn(
                  'cloud',
                  'Salva sul cloud',
                  async () => {
                    const b = await getBytes(r.key);
                    if (b) Cloud.saveOutputs([{ name: r.name, bytes: b, type: r.type }]);
                  },
                  'icon-btn cloud-btn',
                )
              : null,
            iconBtn('download', 'Scarica', () => dlBlob(r.key, r.name, r.type)),
          ]),
        );
      return h(
        'div',
        { class: 'pj-content' },
        sec2('Versioni del documento', vers, 'Nessun documento PDF aperto in questo progetto.'),
        sec2('File caricati', files, 'Nessun altro file.'),
        sec2('Risultati', res, 'Ancora nessun risultato.'),
        h('p', { class: 'muted small' }, 'Puoi tornare a qualsiasi versione: le successive restano nella cronologia.'),
      );
    }
    function draw() {
      const rows = all.filter(
        p =>
          !st.q || [p.name, ...p.files.map(f => f.name), ...p.results.map(r => r.name), ...p.versions.map(v => v.name)].join(' ').toLowerCase().includes(st.q),
      );
      if (!all.length) {
        grid.replaceChildren(
          h(
            'div',
            { class: 'act-empty' },
            ic('project', 26),
            h('b', {}, 'Ancora nessun progetto'),
            h('span', { class: 'muted small' }, 'Apri un file da qualunque strumento: nasce un progetto che si salva da solo, con versioni e risultati.'),
            h('button', { class: 'btn primary sm', onclick: () => nav('') }, 'Apri un file'),
          ),
        );
        detail.replaceChildren();
        return;
      }
      grid.replaceChildren(...rows.map(card));
      const sel = all.find(p => p.id === st.open);
      detail.replaceChildren(...(sel ? [h('div', { class: 'pj-dh' }, h('b', {}, sel.name)), contents(sel)] : []));
      if (sel) {
        const c = grid.querySelector(`.pj-card[data-id="${sel.id}"]`);
        c?.after(detail);
      }
    }
    async function load() {
      all = await list();
      draw();
      const est = await Store.estimate();
      space.textContent = est?.quota ? `Spazio usato: ${fmtSize(est.usage || 0)} di ${fmtSize(est.quota)}` : '';
    }
    const old = h(
      'button',
      {
        class: 'btn sm ghost',
        onclick: async () => {
          const lim = Date.now() - 30 * 86400e3,
            olds = all.filter(p => p.updated < lim && Projects.current()?.id !== p.id);
          if (!olds.length) return toast('Nessun progetto più vecchio di 30 giorni');
          const m = modal(
            [
              h('h3', {}, `Eliminare ${plural(olds.length, 'progetto', 'progetti')}?`),
              h('p', {}, 'Quelli non modificati negli ultimi 30 giorni.'),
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
                      for (const p of olds) await Store.del(ST, p.id);
                      await gc();
                      load();
                    },
                  },
                  'Elimina',
                ),
              ),
            ],
            { width: 420 },
          );
        },
      },
      ic('trash', 15),
      'Più vecchi di 30 giorni',
    );
    body.replaceChildren(h('div', { class: 'pj' }, h('div', { class: 'act-bar' }, search, h('span', { style: { flex: 1 } }), space, old), grid));
    load();
    onLeave(Projects.ascolta(load));
  }
  return { render };
})();
