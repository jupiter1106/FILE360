import { clamp } from './avvio.js';
import { h, ic } from './fondamenta.js';
import { Eta, TabStatus, fmtDur } from './lavori.js';
import { nav } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
/* Pannello «Lavori» sotto la barra in alto: una riga per ogni lavoro in secondo piano, con avanzamento, «Apri» e «Annulla» */
export const pannelloLavori = (J, items) => {
  const run = items.find(j => j.state === 'running');
  const queued = items.filter(j => j.state === 'queued');
  const rows = items.map(j => {
    const tool = j.tool && TOOLS[j.tool];
    const qn = queued.indexOf(j) + 1;
    const st = {
      running: j.msg || 'In corso…',
      queued: qn > 1 ? `In coda (${qn}° dopo quello in corso)` : 'In coda: parte appena finisce quello in corso',
      ready: `Pronto${j.t1 && j.t0 ? ' · in ' + fmtDur(j.t1 - j.t0) : ''}`,
      error: j.error || 'Errore',
      cancelled: 'Annullato',
      done: 'Fatto',
    }[j.state];
    const jf = j.state === 'running' ? (j.f ?? Eta.guess(j)) : null;
    return h(
      'div',
      { class: 'job s-' + j.state, style: tool ? { '--hue': tool.hue } : null },
      h('div', { class: 'job-ic' }, ic(tool ? tool.icon : 'file', 18)),
      h(
        'div',
        { class: 'job-t' },
        h('b', { title: j.title }, j.subject || j.title.replace(/…$/, '')),
        h(
          'span',
          { class: 'muted small', title: st },
          (tool ? tool.short + ' · ' : '') + (j.subject && j.state === 'running' && !j.msg ? j.title.replace(/…$/, '') : st),
        ),
        j.state === 'running'
          ? h(
              'div',
              { class: 'job-bar' + (jf == null ? ' indet' : '') },
              h('i', { style: { width: (jf == null ? 30 : Math.max(2, Math.round(clamp(jf, 0, 1) * 100))) + '%' } }),
            )
          : null,
        j.state === 'running'
          ? h(
              'span',
              { class: 'job-eta small muted' },
              [jf != null ? Math.round(clamp(jf, 0, 1) * 100) + '%' + (j.f == null ? ' (stima)' : '') : null, Eta.line(j)].filter(Boolean).join(' · '),
            )
          : null,
        j.state === 'error' && j.errInfo
          ? h(
              'div',
              { class: 'job-err' },
              j.errInfo.actions.map(([l, f]) =>
                h(
                  'button',
                  {
                    class: 'linkish',
                    onclick: () => {
                      J.toggle(false);
                      f();
                    },
                  },
                  l,
                ),
              ),
              h('details', {}, h('summary', {}, 'Dettaglio tecnico'), h('pre', {}, j.errInfo.tech)),
            )
          : null,
      ),
      j.state === 'ready' ? h('button', { class: 'btn sm primary', onclick: () => J.open(j) }, 'Apri') : null,
      (j.state === 'running' && j.opts.cancellable) || j.state === 'queued'
        ? h('button', { class: 'btn sm ghost', title: 'Annulla', onclick: () => J.cancel(j) }, ic('x', 15))
        : j.state !== 'running'
          ? h(
              'button',
              {
                class: 'btn sm ghost',
                title: 'Togli dall’elenco',
                onclick: () => {
                  J.list = J.list.filter(x => x !== j);
                  J.render();
                },
              },
              ic('x', 15),
            )
          : null,
    );
  });
  const keepOpen = J.tray.querySelector('details[open]'); // un dettaglio aperto non si richiude a ogni aggiornamento
  if (keepOpen && run) return;
  const notif =
    TabStatus.can() && Notification.permission === 'default'
      ? h('button', { class: 'linkish small jobs-notif', onclick: () => TabStatus.ask() }, ic('bell', 13), 'Avvisami con una notifica quando è pronto')
      : null;
  J.tray.replaceChildren(
    h(
      'div',
      { class: 'jobs-h' },
      h('b', {}, 'Lavori'),
      h('span', { class: 'muted small' }, 'continuano anche mentre usi altri strumenti: puoi aprire un altro file o un altro strumento'),
      notif,
    ),
    h('div', { class: 'jobs-list' }, rows),
    h(
      'button',
      {
        class: 'jobs-all linkish small',
        onclick: () => {
          J.toggle(false);
          nav('attivita');
        },
      },
      'Tutte le attività',
      ic('arrow', 13),
    ),
  );
};
