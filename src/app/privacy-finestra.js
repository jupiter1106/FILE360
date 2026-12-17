import { Store } from './archivio.js';
import { Moduli, checkbox, modal, seg, toast } from './avvio.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Privacy } from './privacy.js';
import STILE_DEL_MODULO from '../stile/moduli/app-privacy-finestra.css';
aggiungiStile(STILE_DEL_MODULO, 'app-privacy-finestra');
/* file360 · Privacy: la finestra «Privacy e dati sul dispositivo» (nel nucleo restano la cassaforte dei dati personali, le cancellazioni e la scadenza) */
export const PrivacyFinestra = (() => {
  const { cfg, setCfg, vaultOn, isLocked, protect, unlock, lock, unprotect, clearAll, clearProjects, clearLog, clearPersonal, clearPrefs, memClear } = Privacy;
  const { raw, OURS, KEEP, PERSONAL } = Privacy.chiavi;
  async function sizes() {
    const n = async s => {
      try {
        return (await Store.keys(s)).length;
      } catch {
        return 0;
      }
    };
    let blobBytes = 0;
    try {
      for (const b of await Store.all('blobs')) blobBytes += b?.size || 0;
    } catch {}
    let personal = 0,
      prefs = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !OURS(k) || KEEP(k)) continue;
        const len = (raw.get(k) || '').length * 2;
        if (PERSONAL(k)) personal += len;
        else prefs += len;
      }
    } catch {}
    return {
      projects: await n('progetti'),
      blobBytes,
      log: await n('attivita'),
      personal,
      prefs,
      mem: (() => {
        try {
          return Moduli.SharedRead?.size() || 0;
        } catch {
          return 0;
        }
      })(),
    };
  }
  async function askPass(title, { confirm = false } = {}) {
    return new Promise(res => {
      let done = false;
      const p1 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', placeholder: 'Frase segreta' }),
        p2 = confirm
          ? h('input', { class: 'input', type: 'password', autocomplete: 'new-password', placeholder: 'Ripeti la frase', style: { marginTop: '8px' } })
          : null;
      const msg = h('div', { class: 'small', style: { color: 'var(--danger, #c00)', minHeight: '18px', marginTop: '6px' } });
      const fin = v => {
        if (done) return;
        if (v != null && confirm) {
          if (v.length < 8) {
            msg.textContent = 'Almeno 8 caratteri.';
            return;
          }
          if (v !== p2.value) {
            msg.textContent = 'Le due frasi non coincidono.';
            return;
          }
        }
        done = true;
        m.close();
        res(v);
      };
      [p1, p2].filter(Boolean).forEach(i =>
        i.addEventListener('keydown', e => {
          if (e.key === 'Enter') fin(p1.value);
        }),
      );
      const m = modal(
        [
          h('h3', {}, title),
          p1,
          p2,
          msg,
          h(
            'div',
            { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '8px' } },
            h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
            h('button', { class: 'btn primary', onclick: () => fin(p1.value) }, 'Conferma'),
          ),
        ],
        {
          width: 420,
          onClose: () => {
            if (!done) {
              done = true;
              res(null);
            }
          },
        },
      );
      setTimeout(() => p1.focus(), 30);
    });
  }
  async function open() {
    // tre parti: in alto titolo e chiusura, al centro l'elenco che scorre, in basso le due azioni sempre visibili
    const body = h('div', { class: 'pd-scroll' }),
      foot = h('div', { class: 'pd-foot' });
    let m = null;
    const head = h(
      'div',
      { class: 'pd-head' },
      h('span', { class: 'pd-mark', 'aria-hidden': 'true' }, ic('shield', 20)),
      h(
        'div',
        { class: 'pd-ht' },
        h('h3', {}, 'Privacy e dati sul dispositivo'),
        h('p', {}, 'I documenti non vengono mai caricati su internet. Qui sotto trovi quello che resta in questo browser: puoi cancellarlo quando vuoi.'),
      ),
      h('button', { type: 'button', class: 'icon-btn pd-x', title: 'Chiudi', 'aria-label': 'Chiudi', onclick: () => m?.close() }, ic('x', 18)),
    );
    m = modal([head, body, foot], { width: 600, cls: 'pd-modal' });
    const kb = b => (b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
    async function draw() {
      const z = await sizes(),
        c = cfg(),
        locked = isLocked();
      const item = (icon, title, desc, info, label, fn, ok) =>
        h(
          'div',
          { class: 'pd-item' + (info ? '' : ' is-empty') },
          h('span', { class: 'pd-ic', 'aria-hidden': 'true' }, ic(icon, 17)),
          h('div', { class: 'pd-txt' }, h('b', {}, title), h('span', {}, desc)),
          h(
            'div',
            { class: 'pd-side' },
            h('span', { class: 'pd-size' }, info || 'Vuoto'),
            info
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm ghost pd-del',
                    'aria-label': `${label}: ${title}`,
                    onclick: async () => {
                      await fn();
                      toast(ok);
                      draw();
                    },
                  },
                  label,
                )
              : null,
          ),
        );
      const sec = (title, ...kids) => h('section', { class: 'pd-sec' }, h('h4', {}, title), ...kids);
      body.replaceChildren(
        sec(
          'Cosa resta su questo dispositivo',
          h(
            'div',
            { class: 'pd-list' },
            item(
              'project',
              'Progetti e versioni',
              'File aperti, versioni e risultati, per riprendere il lavoro.',
              z.projects ? `${z.projects} · ${kb(z.blobBytes)}` : '',
              'Cancella',
              clearProjects,
              'Progetti cancellati',
            ),
            item(
              'activity',
              'Registro delle attività',
              'Le operazioni fatte, con l’impronta dei file (mai il contenuto).',
              z.log ? `${z.log} voci` : '',
              'Cancella',
              clearLog,
              'Registro cancellato',
            ),
            item(
              'form',
              'Dati personali per i moduli',
              'Profilo, valori ricordati, firme e timbri, bozza del contratto.' + (vaultOn() ? (locked ? ' Protetti e bloccati.' : ' Protetti.') : ''),
              z.personal ? kb(z.personal) : '',
              'Cancella',
              async () => clearPersonal(),
              'Dati personali cancellati',
            ),
            item(
              'star',
              'Preferenze',
              'Preferiti, ricette e scelte degli strumenti.',
              z.prefs ? kb(z.prefs) : '',
              'Cancella',
              async () => clearPrefs(),
              'Preferenze cancellate',
            ),
            item(
              'ocr',
              'Letture in memoria',
              'Testo letto dalle scansioni in questa scheda: sparisce chiudendola.',
              z.mem ? `${z.mem} pagine` : '',
              'Svuota',
              async () => memClear(),
              'Memoria svuotata',
            ),
          ),
        ),
        sec(
          'Cancellazione automatica',
          h('p', { class: 'pd-note' }, 'Progetti e registro più vecchi di così si cancellano da soli all’apertura.'),
          seg(
            [
              [7, '7 giorni'],
              [30, '30 giorni'],
              [90, '90 giorni'],
              [0, 'Mai'],
            ],
            c.days ?? 90,
            v => {
              setCfg({ ...cfg(), days: +v });
              toast(+v ? `Cancellazione dopo ${v} giorni` : 'Cancellazione automatica spenta');
            },
          ),
          h(
            'div',
            { class: 'pd-check' },
            checkbox(
              'Nessuna traccia',
              !!c.temp,
              v => {
                setCfg({ ...cfg(), temp: !!v });
                toast(v ? 'Nessuna traccia: tutto si cancella alla chiusura della scheda' : 'I progetti si conservano di nuovo');
              },
              'Per i computer condivisi: tutto si cancella quando chiudi la scheda.',
            ),
          ),
        ),
        typeof crypto !== 'undefined' && crypto.subtle
          ? sec(
              'Frase segreta per i dati personali',
              h(
                'p',
                { class: 'pd-note' },
                vaultOn()
                  ? 'I dati personali sono cifrati (AES-GCM 256). Se dimentichi la frase, quei dati vanno persi; il resto no.'
                  : 'Cifra i dati personali salvati (AES-GCM 256): senza la frase restano illeggibili.',
              ),
              h(
                'div',
                { class: 'pd-acts' },
                ...(vaultOn()
                  ? [
                      locked
                        ? h(
                            'button',
                            {
                              class: 'btn sm primary',
                              onclick: async () => {
                                const p = await askPass('Sblocca i dati personali');
                                if (p == null) return;
                                if (await unlock(p)) {
                                  toast('Dati personali sbloccati');
                                  draw();
                                } else toast('Frase non corretta', 'error');
                              },
                            },
                            ic('key', 15),
                            'Sblocca',
                          )
                        : h(
                            'button',
                            {
                              class: 'btn sm',
                              onclick: () => {
                                lock();
                                toast('Dati personali bloccati');
                                draw();
                              },
                            },
                            ic('key', 15),
                            'Blocca',
                          ),
                      h(
                        'button',
                        {
                          class: 'btn sm ghost',
                          onclick: async () => {
                            const p = locked ? await askPass('Frase segreta attuale') : '';
                            if (p == null) return;
                            if (await unprotect(p)) {
                              toast('Protezione tolta');
                              draw();
                            } else toast('Frase non corretta', 'error');
                          },
                        },
                        'Togli la protezione',
                      ),
                    ]
                  : [
                      h(
                        'button',
                        {
                          class: 'btn sm',
                          onclick: async () => {
                            const p = await askPass('Scegli una frase segreta', { confirm: true });
                            if (p == null) return;
                            await protect(p);
                            toast('Dati personali protetti');
                            draw();
                          },
                        },
                        ic('key', 15),
                        'Proteggi con una frase segreta',
                      ),
                    ]),
              ),
            )
          : null,
      );
      foot.replaceChildren(
        h(
          'button',
          {
            class: 'btn ghost pd-all',
            onclick: async () => {
              if (
                !confirm(
                  'Cancellare tutto ciò che file360 tiene in questo browser? Progetti, registro, dati personali e preferenze non si potranno recuperare.',
                )
              )
                return;
              await clearAll();
              toast('Tutto cancellato');
              draw();
            },
          },
          ic('trash', 16),
          'Cancella tutto',
        ),
        h('button', { class: 'btn primary', onclick: () => m.close() }, 'Fatto'),
      );
    }
    draw();
  }
  return { open };
})();
