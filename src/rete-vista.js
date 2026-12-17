import { download, iconBtn, modal, toast } from './app/avvio.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './app/fondamenta.js';
import { handoff, onLeave } from './app/navigazione.js';
import { pagePath } from './app/sito-pagine.js';
import { Passa } from './passa.js';
import { QR } from './pro/qr.js';
import { SchermoUI } from './rete-schermo.js';
import { Rete } from './rete.js';
import STILE_DEL_MODULO from './stile/moduli/rete-vista.css';
aggiungiStile(STILE_DEL_MODULO, 'rete-vista');
/* Rete dello studio: la vista (chat, persone, file) */
// opz.codice: il codice dello studio arrivato dal QR dello studio (si propone nel campo, si entra con «Entra»)
export function vistaRete(main, opz = {}) {
  let codiceQR = opz.codice || '';
  const tok = {};
  main._vista = tok;
  const vivo = { v: true };
  onLeave(() => {
    vivo.v = false;
    off();
    Rete.chat = false;
    Rete.convAperta = null;
    setTimeout(() => Rete.pillola(), 300);
  });
  const mio = () => vivo.v && main._vista === tok && main.isConnected;
  const metti = (...els) => {
    if (mio()) main.replaceChildren(...els);
  };
  const peso = Rete.peso;
  const stato = { acceso: ['ok', 'Disponibile'], avviso: ['', 'Riceve con un avviso'], spento: ['bad', 'Spento o file360 chiuso'] };
  const ora = t => {
    const d = new Date(t),
      oggi = new Date();
    return d.toDateString() === oggi.toDateString()
      ? d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  };
  const off = Rete.on(t => {
    if (!mio()) {
      if (main._vista !== tok) off();
      return;
    }
    if (/^schermo|^trasmissione/.test(t)) {
      if (t !== 'schermo-segno') disegnaLive();
      return;
    }
    if (t === 'progresso' || t === 'sessione' || t === 'arrivo') {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          disegnaLog();
        });
      return;
    }
    if (t === 'chat' || t === 'letto' || t === 'messaggio') {
      if (conv && t === 'messaggio' && document.visibilityState === 'visible' && aperta) Rete.leggi(conv);
      clearTimeout(rif);
      rif = setTimeout(() => {
        disegnaLato();
        disegnaLog();
      }, 60);
      return;
    }
    disegna();
  });
  let rif = 0;
  let raf = 0,
    inviando = null;
  const garanzia = h(
    'p',
    { class: 'pa-priv small muted' },
    ic('shield', 14),
    ' I file vanno diretti da computer a computer sulla rete dello studio, cifrati. Dal servizio di appuntamento passano solo messaggi cifrati, mai i file.',
  );

  function primaVolta() {
    const campo = h('input', {
      class: 'input rt-in-cod',
      placeholder: 'XXXX-XXXX-XXXX-XXXX',
      'aria-label': 'Codice dello studio',
      autocomplete: 'off',
      spellcheck: 'false',
      maxlength: 24,
    });
    if (codiceQR) campo.value = codiceQR;
    const vai = async () => {
      try {
        busyBtn(bEntra, true);
        await Rete.entra(campo.value);
        toast('Sei nella rete dello studio');
        disegna();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        busyBtn(bEntra, false);
      }
    };
    const bEntra = h('button', { type: 'button', class: 'btn primary', onclick: vai }, 'Entra');
    // dal telefono: il QR dello studio inquadrato da qui scrive il codice nel campo
    async function inquadra() {
      let ferma = null;
      const video = h('video', { class: 'pa-video', playsinline: '', muted: '' }),
        box = h(
          'div',
          { class: 'pa-cam' },
          video,
          h('div', { class: 'pa-mirino' }),
          h('p', { class: 'pa-cam-t' }, 'Inquadra il QR dello studio sullo schermo del computer'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              onclick: () => {
                ferma?.();
                box.remove();
              },
            },
            ic('x', 16),
            'Chiudi',
          ),
        );
      document.body.append(box);
      onLeave(() => {
        ferma?.();
        box.remove();
      });
      try {
        ferma = await Passa.scansiona(video, {
          filtro: t => /#studio=[A-Za-z0-9-]{8,40}$/.test(t),
          onTrovato: t => {
            box.remove();
            campo.value = /#studio=([A-Za-z0-9-]{8,40})$/.exec(t)[1];
            bEntra.focus();
            toast('Codice dello studio letto dal QR: tocca «Entra»');
          },
        });
      } catch (e) {
        box.remove();
        toast(
          e.name === 'NotAllowedError'
            ? 'Permesso fotocamera negato: concedilo nelle impostazioni del browser, oppure inquadra il QR con la fotocamera del telefono'
            : 'Fotocamera non disponibile: inquadra il QR con la fotocamera del telefono',
          'error',
        );
      }
    }
    campo.addEventListener('keydown', e => {
      if (e.key === 'Enter') vai();
    });
    const bCrea = h(
      'button',
      {
        type: 'button',
        class: 'btn primary big rt-crea',
        onclick: async () => {
          try {
            busyBtn(bCrea, true);
            const c = await Rete.crea();
            disegna();
            mostraCodice(c, true);
          } catch (e) {
            toast(e.message, 'error');
          } finally {
            busyBtn(bCrea, false);
          }
        },
      },
      ic('pcs', 18),
      'Crea la rete dello studio',
    );
    metti(
      h(
        'div',
        { class: 'pa-head' },
        h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)),
        h(
          'div',
          {},
          h('h2', {}, 'Chat dello studio'),
          h(
            'p',
            { class: 'muted' },
            'Mandi un file a un collega o al tuo telefono come in una cartella condivisa: scegli a chi e trascini. Si prepara una volta sola.',
          ),
        ),
      ),
      h(
        'div',
        { class: 'rt-start' },
        h(
          'div',
          { class: 'rt-card' },
          h('b', {}, 'È il primo computer dello studio?'),
          h('p', { class: 'small muted' }, 'Crea la rete: ottieni un codice da scrivere una volta sugli altri computer.'),
          bCrea,
        ),
        h(
          'div',
          { class: 'rt-card' },
          h('b', {}, 'Hai già il codice dello studio?'),
          h('p', { class: 'small muted' }, 'Scrivilo qui (dal telefono basta inquadrare il QR dello studio): da ora vedi gli altri e ricevi i loro file.'),
          h('div', { class: 'row rt-row' }, campo, bEntra),
          IS_TOUCH
            ? h('button', { type: 'button', class: 'btn sm ghost rt-inquadra', onclick: inquadra }, ic('camera', 15), 'Inquadra il QR dello studio')
            : null,
        ),
      ),
      ...(() => {
        // archivio nuovo per un altro studio: si torna agli studi che ci sono già
        const altri = Rete.studi().filter(o => o.codice && o.db !== Rete.studio?.db);
        return altri.length
          ? [
              h(
                'div',
                { class: 'row ch-studi-torna' },
                h('span', { class: 'small muted' }, 'I tuoi studi:'),
                ...altri.map(o =>
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn sm ghost',
                      onclick: () => {
                        if (Rete.passaAStudio(o.db)) setTimeout(() => location.reload(), 200);
                      },
                    },
                    ic('back', 14),
                    'Torna a «' + o.nome + '»',
                  ),
                ),
              ),
            ]
          : [];
      })(),
      garanzia,
    );
    if (codiceQR) {
      codiceQR = '';
      setTimeout(() => bEntra.focus(), 50);
      toast('Codice dello studio letto dal QR: tocca «Entra»');
    }
  }
  function mostraCodice(c, nuovo) {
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
  /* ---------- la chat dello studio ----------
     A sinistra le conversazioni (tutto lo studio, le persone con il pallino di presenza, i gruppi), a destra i messaggi
     e la casella per scrivere, allegare o trascinare file. Si ridisegna solo la parte che cambia: quello che stai
     scrivendo non si perde mai. */
  let conv = null,
    staged = [],
    aperta = false;
  const membriG = g =>
    g
      .split(',')
      .filter(d => d !== Rete.io)
      .map(d => (Rete.membri.find(m => m.d === d) || { nome: 'Computer uscito' }).nome)
      .join(', ');
  const NOMEG = g => (g === '*' ? 'Tutto lo studio' : Rete.nomeGruppo(g) || membriG(g));
  const destsDi = g => (g === '*' ? Rete.altri().map(m => m.d) : g.split(',').filter(d => d !== Rete.io));
  const sigla = n =>
    (
      String(n)
        .trim()
        .split(/\s+/)
        .map(w => w[0])
        .join('')
        .slice(0, 2) || '?'
    ).toUpperCase();
  const tinta = d => {
    let x = 0;
    for (const c of String(d)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
    return x % 360;
  };
  const avatar = (d, nome, cls = '') =>
    h('span', { class: 'ch-av ' + cls, style: { '--av': `oklch(.5 .14 ${tinta(d)})` }, 'aria-hidden': 'true' }, sigla(nome));
  const presenza = m =>
    !m
      ? ['spento', 'uscito']
      : {
          acceso: ['acceso', 'disponibile'],
          avviso: ['avviso', 'riceve con un avviso'],
          spento: ['spento', 'file360 chiuso: i messaggi partono quando torna'],
        }[Rete.statoDi(m)];
  const giorno = t => {
    const d = new Date(t),
      o = new Date(),
      ieri = new Date(Date.now() - 864e5);
    return d.toDateString() === o.toDateString()
      ? 'Oggi'
      : d.toDateString() === ieri.toDateString()
        ? 'Ieri'
        : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  };
  const oraHM = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  // copia del testo della chat: un messaggio, quelli scelti o tutta la conversazione, con data, ora e chi l'ha scritto
  let scelti = null; // null: niente selezione; Set di id: modalità «Seleziona»
  const nomeDi = x => (x.dir === 'out' ? 'Tu' : x.nome || (Rete.membri.find(m => m.d === x.da) || {}).nome || 'Collega');
  const testoDi = x =>
    `[${new Date(x.t).toLocaleDateString('it-IT')} ${oraHM(x.t)}] ${nomeDi(x)}: ${x.testo || ''}` +
    (x.files || []).map(f => `${x.testo ? '\n' : ''}📎 ${f.nome} (${peso(f.size)})`).join('');
  async function copia(testo, cosa) {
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
  const copiaScelti = async () => {
    const S = (await Rete.storia()).filter(x => x.g === conv && scelti?.has(x.id));
    if (!S.length) return toast('Scegli almeno un messaggio');
    await copia(S.map(testoDi).join('\n'), S.length === 1 ? 'Il messaggio' : `${S.length} messaggi`);
    fineScelta();
  };
  const copiaTutto = async () => {
    const S = (await Rete.storia()).filter(x => x.g === conv);
    if (!S.length) return toast('La conversazione è vuota');
    await copia(S.map(testoDi).join('\n'), 'La conversazione');
    fineScelta();
  };
  function inizioScelta() {
    scelti = new Set();
    chat.classList.add('scelta');
    disegnaScelta();
    disegnaLog();
  }
  function fineScelta() {
    scelti = null;
    chat.classList.remove('scelta');
    disegnaScelta();
    disegnaLog();
  }
  function disegnaScelta() {
    barraScelta.hidden = !scelti;
    if (!scelti) return;
    barraScelta.replaceChildren(
      h(
        'span',
        { class: 'ch-sb-n' },
        scelti.size ? `${scelti.size} ${scelti.size === 1 ? 'messaggio scelto' : 'messaggi scelti'}` : 'Tocca i messaggi da copiare',
      ),
      h('button', { type: 'button', class: 'btn sm primary', disabled: !scelti.size, onclick: copiaScelti }, ic('copy', 14), 'Copia'),
      h('button', { type: 'button', class: 'btn sm', onclick: copiaTutto }, 'Copia tutta la conversazione'),
      h('button', { type: 'button', class: 'btn sm ghost', onclick: fineScelta }, 'Annulla'),
    );
  }

  const lato = h('aside', { class: 'ch-side', 'aria-label': 'Conversazioni' });
  const testaConv = h('header', { class: 'ch-h' });
  const log = h('div', { class: 'ch-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Messaggi' });
  const allegati = h('div', { class: 'ch-att' });
  const area = h('textarea', { class: 'ch-in', rows: 1, maxlength: 8000, placeholder: 'Scrivi un messaggio…', 'aria-label': 'Messaggio' });
  const pick = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    onchange: () => {
      aggiungi([...pick.files]);
      pick.value = '';
    },
  });
  const bInvia = h(
    'button',
    { type: 'button', class: 'btn primary ch-send', 'aria-label': 'Invia', title: 'Invia (Invio)', onclick: () => invia() },
    ic('send', 18),
  );
  const comp = h(
    'div',
    { class: 'ch-comp' },
    allegati,
    h(
      'div',
      { class: 'ch-row' },
      h(
        'button',
        { type: 'button', class: 'icon-btn ch-clip', 'aria-label': 'Allega file', title: 'Allega file (o trascinali qui)', onclick: () => pick.click() },
        ic('clip', 19),
      ),
      area,
      bInvia,
      pick,
    ),
    h('p', { class: 'ch-help small muted' }, 'Invio per mandare, Maiusc+Invio per andare a capo. Trascina i file qui o incollali.'),
  );
  const velo = h('div', { class: 'ch-drop', 'aria-hidden': 'true' }, ic('upload', 30), h('b', {}, 'Lascia i file per mandarli'));
  const live = h('div', { class: 'ch-live', role: 'status' });
  const barraScelta = h('div', { class: 'ch-sb', role: 'toolbar', 'aria-label': 'Copia dei messaggi', hidden: true });
  const corpo = h('section', { class: 'ch-main', 'aria-label': 'Conversazione' }, testaConv, live, log, barraScelta, comp, velo);
  const chat = h('div', { class: 'ch' }, lato, corpo);

  const altezza = () => {
    area.style.height = 'auto';
    area.style.height = Math.min(area.scrollHeight, 180) + 'px';
  };
  area.addEventListener('input', altezza);
  area.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      invia();
    }
  });
  area.addEventListener('paste', e => {
    const f = [...(e.clipboardData?.files || [])];
    if (f.length) {
      e.preventDefault();
      aggiungi(f);
    }
  });
  let dragN = 0;
  corpo.addEventListener('dragenter', e => {
    if ([...(e.dataTransfer?.types || [])].includes('Files')) {
      dragN++;
      corpo.classList.add('over');
    }
  });
  corpo.addEventListener('dragleave', () => {
    if (--dragN <= 0) {
      dragN = 0;
      corpo.classList.remove('over');
    }
  });
  corpo.addEventListener('dragover', e => {
    if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault();
  });
  corpo.addEventListener('drop', e => {
    e.preventDefault();
    dragN = 0;
    corpo.classList.remove('over');
    const f = [...(e.dataTransfer?.files || [])];
    if (f.length) aggiungi(f);
  });

  function aggiungi(files) {
    staged = [...staged, ...files.filter(f => f && f.size != null)];
    disegnaAllegati();
    area.focus();
  }
  function disegnaAllegati() {
    allegati.replaceChildren(
      ...staged.map((f, i) =>
        h(
          'span',
          { class: 'ch-a' },
          ic(/pdf/i.test(f.type) || /\.pdf$/i.test(f.name) ? 'file' : 'clip', 14),
          h('span', { class: 'ch-a-n', title: f.name }, f.name),
          h('span', { class: 'muted' }, peso(f.size)),
          h(
            'button',
            {
              type: 'button',
              class: 'ch-a-x',
              'aria-label': 'Togli ' + f.name,
              onclick: () => {
                staged.splice(i, 1);
                disegnaAllegati();
              },
            },
            ic('x', 13),
          ),
        ),
      ),
    );
  }
  async function invia() {
    if (!conv) return;
    const testo = area.value.trim(),
      files = staged.slice();
    if (!testo && !files.length) return area.focus();
    const dests = destsDi(conv);
    if (!dests.length) return toast('In questa conversazione non c’è nessun altro computer', 'error');
    area.value = '';
    staged = [];
    disegnaAllegati();
    altezza();
    try {
      await Rete.scrivi(dests, { testo, files }, conv === '*');
    } catch (e) {
      toast(e.message, 'error');
      area.value = testo;
      staged = files;
      disegnaAllegati();
    }
  }

  // le conversazioni: tutto lo studio, ogni persona, i gruppi che esistono già nella storia
  async function conversazioni() {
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
  function anteprima(x) {
    if (!x) return '';
    const chi = x.dir === 'out' ? 'Tu: ' : '';
    return (
      chi + (x.testo ? x.testo.replace(/\s+/g, ' ') : x.files?.length === 1 ? '📎 ' + x.files[0].nome : x.files?.length ? `📎 ${x.files.length} file` : '')
    );
  }
  async function disegnaLato() {
    const C = await conversazioni();
    const voce = (g, titolo, sotto, av, extra = '') => {
      const n = C.nonLetti(g),
        u = C.ultimo(g);
      return h(
        'button',
        {
          type: 'button',
          class: 'ch-c' + (g === conv ? ' on' : '') + (n ? ' nuovo' : '') + extra,
          dataset: { g },
          'aria-current': g === conv ? 'true' : null,
          onclick: () => apri(g),
        },
        av,
        h('span', { class: 'ch-c-t' }, h('b', {}, titolo), h('span', { class: 'ch-c-s' }, anteprima(u) || sotto)),
        h(
          'span',
          { class: 'ch-c-r' },
          u ? h('span', { class: 'ch-c-o' }, oraHM(u.t)) : null,
          n ? h('span', { class: 'ch-badge', 'aria-label': n + ' da leggere' }, String(n)) : null,
        ),
      );
    };
    lato.replaceChildren(
      h(
        'div',
        { class: 'ch-side-h' },
        h(
          'div',
          {},
          h(
            'button',
            { type: 'button', class: 'ch-studio-b', title: 'Cambia, rinomina o aggiungi uno studio', 'aria-haspopup': 'dialog', onclick: () => scegliStudio() },
            h('h2', {}, Rete.studio?.nome || 'Studio'),
            ic('chevron', 16),
          ),
          h(
            'span',
            { class: 'small muted' },
            Rete.errore
              ? 'riprovo a collegarmi…'
              : `${Rete.altri().filter(m => Rete.statoDi(m) === 'acceso').length + 1} di ${Rete.altri().length + 1} connessi`,
          ),
        ),
        h(
          'div',
          { class: 'row' },
          iconBtn('pcs', 'Aggiungi un computer (codice dello studio)', () => mostraCodice(Rete.codice)),
          iconBtn('settings', 'Impostazioni della rete', () => apriImpostazioni()),
        ),
      ),
      ...(Rete.altri().length
        ? [h('button', { type: 'button', class: 'btn primary ch-nuovo', onclick: () => nuovoMessaggio() }, ic('edit', 16), 'Nuovo messaggio')]
        : []),
      h(
        'nav',
        { class: 'ch-list' },
        h('div', { class: 'ch-sez' }, 'Canali'),
        voce('*', 'Tutto lo studio', 'Un messaggio a tutti i computer', h('span', { class: 'ch-av ch-av-g', 'aria-hidden': 'true' }, '#')),
        h('div', { class: 'ch-sez' }, 'Persone'),
        ...(C.persone.length
          ? C.persone.map(({ g, m }) =>
              voce(
                g,
                m.nome,
                presenza(m)[1],
                h('span', { class: 'ch-avw' }, avatar(m.d, m.nome), h('i', { class: 'ch-dot ' + presenza(m)[0], 'aria-label': presenza(m)[1] })),
              ),
            )
          : [h('p', { class: 'ch-vuoto small muted' }, 'Nessun altro computer. Con «+» vedi il codice dello studio da scrivere sugli altri.')]),
        C.gruppi.length ? h('div', { class: 'ch-sez' }, 'Gruppi') : null,
        ...C.gruppi.map(g => voce(g, NOMEG(g), membriG(g), h('span', { class: 'ch-av ch-av-g', 'aria-hidden': 'true' }, String(g.split(',').length - 1)))),
        Rete.altri().length > 1
          ? h('button', { type: 'button', class: 'ch-gruppo', onclick: () => nuovoMessaggio({ gruppo: true }) }, ic('plus', 15), 'Crea un gruppo')
          : null,
      ),
      h('p', { class: 'ch-priv small muted' }, ic('shield', 13), ' Messaggi cifrati con la chiave dello studio; i file vanno diretti da computer a computer.'),
    );
  }
  // «Nuovo messaggio»: scegli una persona (la sua conversazione) o più persone (un gruppo, con un nome se vuoi)
  function nuovoMessaggio(opz = {}) {
    let mref = null;
    const sel = new Set();
    const nome = h('input', { class: 'input', maxlength: 60, placeholder: 'Nome del gruppo (facoltativo), es. «Segreteria»', 'aria-label': 'Nome del gruppo' });
    const campoNome = h('label', { class: 'ch-grp-nome', hidden: true }, h('span', { class: 'small muted' }, 'Nome del gruppo'), nome);
    const ok = h(
      'button',
      {
        type: 'button',
        class: 'btn primary',
        disabled: true,
        onclick: async () => {
          mref.close();
          const g = [Rete.io, ...sel].sort().join(',');
          if (sel.size > 1 && nome.value.trim()) await Rete.rinominaGruppo(g, nome.value);
          apri(g);
        },
      },
      'Scegli almeno una persona',
    );
    const agg = () => {
      ok.disabled = !sel.size;
      campoNome.hidden = sel.size < 2;
      const nomi = [...sel].map(d => Rete.membri.find(m => m.d === d)?.nome).filter(Boolean);
      ok.textContent = !sel.size
        ? 'Scegli almeno una persona'
        : sel.size === 1
          ? `Scrivi a ${nomi[0]}`
          : `Crea il gruppo (${sel.size + 1} persone, tu compreso)`;
      const g = [Rete.io, ...sel].sort().join(',');
      if (sel.size > 1 && !nome.value)
        nome.placeholder = Rete.nomeGruppo(g) ? `Già esiste: «${Rete.nomeGruppo(g)}»` : 'Nome del gruppo (facoltativo), es. «Segreteria»';
    };
    mref = modal(
      h(
        'div',
        { class: 'ch-grp' },
        h('h3', {}, opz.gruppo ? 'Crea un gruppo' : 'Nuovo messaggio'),
        h(
          'p',
          { class: 'small muted' },
          'Scegli una persona per scriverle, o più persone per un gruppo: messaggi e file arrivano a ognuno e la conversazione resta comune.',
        ),
        h(
          'div',
          { class: 'ch-grp-l' },
          Rete.altri().map(m =>
            h(
              'label',
              { class: 'ch-grp-p' },
              h('input', {
                type: 'checkbox',
                onchange: e => {
                  e.target.checked ? sel.add(m.d) : sel.delete(m.d);
                  agg();
                },
              }),
              h('span', { class: 'ch-avw' }, avatar(m.d, m.nome), h('i', { class: 'ch-dot ' + presenza(m)[0] })),
              h('span', {}, h('b', {}, m.nome), h('span', { class: 'small muted' }, presenza(m)[1])),
            ),
          ),
        ),
        campoNome,
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn ghost',
              onclick: () => {
                mref.close();
                apri('*');
              },
            },
            '#',
            ' Tutto lo studio',
          ),
          h('span', { style: { flex: '1' } }),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'),
          ok,
        ),
      ),
      { width: 480, label: opz.gruppo ? 'Crea un gruppo' : 'Nuovo messaggio' },
    );
  }
  // più studi sullo stesso dispositivo (lo studio e il coworking, due sedi…): uno aperto alla volta
  const ricarica = () => setTimeout(() => location.reload(), 350);
  function scegliStudio() {
    let mref = null;
    const att = Rete.studio,
      nome = h('input', { class: 'input', maxlength: 40, value: att?.nome || 'Studio', 'aria-label': 'Nome di questo studio' });
    const salvaNome = () => {
      if (Rete.rinominaStudio(nome.value)) {
        toast('Nome dello studio salvato');
        mref.close();
        disegnaLato();
      }
    };
    nome.addEventListener('keydown', e => {
      if (e.key === 'Enter') salvaNome();
    });
    const altri = Rete.studi().filter(o => o !== att && o.db !== att?.db);
    mref = modal(
      h(
        'div',
        { class: 'ch-grp ch-studi' },
        h('h3', {}, 'I tuoi studi'),
        h('p', { class: 'small muted' }, 'Questo dispositivo può far parte di più studi. Ne usi uno alla volta: gli altri ti aspettano con i loro messaggi.'),
        h('b', { class: 'ch-studi-t small' }, 'Questo studio'),
        h('div', { class: 'row ch-studi-nome' }, nome, h('button', { type: 'button', class: 'btn sm', onclick: salvaNome }, 'Rinomina')),
        altri.length ? h('b', { class: 'ch-studi-t small' }, 'Gli altri tuoi studi') : null,
        altri.length
          ? h(
              'div',
              { class: 'ch-studi-l', role: 'list' },
              ...altri.map(o =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn ghost ch-studi-v',
                    role: 'listitem',
                    onclick: () => {
                      if (Rete.passaAStudio(o.db)) {
                        toast('Apro «' + o.nome + '»…');
                        mref.close();
                        ricarica();
                      }
                    },
                  },
                  ic('pcs', 16),
                  h('span', {}, o.nome),
                  h('span', { class: 'small muted' }, 'Apri'),
                ),
              ),
            )
          : null,
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary ch-studi-nuovo',
              onclick: () => {
                Rete.nuovoStudio();
                mref.close();
                ricarica();
              },
            },
            ic('plus', 16),
            'Aggiungi un altro studio',
          ),
        ),
      ),
      { width: 440, label: 'I tuoi studi' },
    );
  }
  function rinomina(g) {
    let mref = null;
    const nome = h('input', { class: 'input', maxlength: 60, value: Rete.nomeGruppo(g), placeholder: membriG(g), 'aria-label': 'Nome del gruppo' });
    const salva = async () => {
      await Rete.rinominaGruppo(g, nome.value);
      mref.close();
      disegnaTesta();
      disegnaLato();
    };
    nome.addEventListener('keydown', e => {
      if (e.key === 'Enter') salva();
    });
    mref = modal(
      h(
        'div',
        { class: 'ch-grp' },
        h('h3', {}, 'Nome del gruppo'),
        h('p', { class: 'small muted' }, 'Lo vedono tutti i partecipanti, dal prossimo messaggio.'),
        nome,
        h(
          'div',
          { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'),
          h('button', { type: 'button', class: 'btn primary', onclick: salva }, 'Salva'),
        ),
      ),
      { width: 420, label: 'Nome del gruppo' },
    );
    setTimeout(() => nome.focus(), 50);
  }
  async function apriImpostazioni() {
    impAperte = true;
    const pannello = await impostazioni();
    pannello.open = true;
    pannello.classList.add('ch-imp');
    modal(h('div', { class: 'ch-imp-w' }, h('h3', {}, 'Impostazioni della rete'), pannello), { width: 560, label: 'Impostazioni della rete' });
  }

  function disegnaTesta() {
    if (!conv) return testaConv.replaceChildren();
    const ds = destsDi(conv),
      uno = conv !== '*' && ds.length === 1 ? Rete.membri.find(m => m.d === ds[0]) : null;
    const sotto =
      conv === '*'
        ? `${Rete.altri().length} computer`
        : uno
          ? presenza(uno)[1]
          : ds
              .map(d => Rete.membri.find(m => m.d === d))
              .filter(Boolean)
              .map(m => m.nome + (Rete.statoDi(m) === 'acceso' ? '' : ' (chiuso)'))
              .join(' · ');
    testaConv.replaceChildren(
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn ch-back',
          'aria-label': 'Torna alle conversazioni',
          onclick: () => {
            aperta = false;
            chat.classList.remove('aperta');
            Rete.convAperta = null;
          },
        },
        ic('back', 18),
      ),
      conv === '*'
        ? h('span', { class: 'ch-av ch-av-g', 'aria-hidden': 'true' }, '#')
        : uno
          ? h('span', { class: 'ch-avw' }, avatar(uno.d, uno.nome), h('i', { class: 'ch-dot ' + presenza(uno)[0] }))
          : h('span', { class: 'ch-av ch-av-g', 'aria-hidden': 'true' }, String(ds.length)),
      h(
        'div',
        { class: 'ch-h-t' },
        h('h3', {}, NOMEG(conv)),
        h('span', { class: 'small muted' }, conv !== '*' && !uno && Rete.nomeGruppo(conv) ? membriG(conv) : sotto),
      ),
      ...(conv !== '*' && !uno ? [iconBtn('edit', 'Dai un nome al gruppo', () => rinomina(conv))] : []),
      // mostra lo schermo a chi è in questa conversazione (solo dove il browser lo permette: computer)
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn ch-piu',
          'aria-label': 'Altri comandi della conversazione',
          title: 'Altri comandi',
          'aria-expanded': 'false',
          onclick: e => {
            const m = e.currentTarget.nextElementSibling,
              ap = !m.classList.contains('open');
            m.classList.toggle('open', ap);
            e.currentTarget.setAttribute('aria-expanded', String(ap));
            if (ap) {
              const via = ev => {
                if (!m.contains(ev.target) && !ev.target.closest('.ch-piu')) {
                  m.classList.remove('open');
                  document.querySelector('.ch-piu')?.setAttribute('aria-expanded', 'false');
                  document.removeEventListener('pointerdown', via, true);
                }
              };
              document.addEventListener('pointerdown', via, true);
            }
          },
        },
        ic('more', 20),
      ),
      h(
        'div',
        {
          class: 'ch-h-az',
          onclick: e => {
            if (e.target.closest('button')) {
              e.currentTarget.classList.remove('open');
              document.querySelector('.ch-piu')?.setAttribute('aria-expanded', 'false');
            }
          },
        },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm ch-sel',
            title: 'Scegli i messaggi da copiare, o copia tutta la conversazione',
            'aria-pressed': String(!!scelti),
            onclick: () => (scelti ? fineScelta() : inizioScelta()),
          },
          ic('copy', 16),
          h('span', {}, 'Copia'),
        ),
        navigator.mediaDevices?.getDisplayMedia
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn sm ch-schermo',
                title: 'Mostra il tuo schermo: chi guarda ti indica dove cliccare',
                onclick: () => SchermoUI.condividi(destsDi(conv), { g: conv === '*' ? '*' : destsDi(conv) }),
              },
              ic('schermo', 16),
              h('span', {}, 'Mostra lo schermo'),
            )
          : null,
        uno
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn sm ch-chiedi',
                title: `Chiedi a ${uno.nome} di mostrarti il suo schermo`,
                onclick: () => SchermoUI.chiedi(uno.d, { g: destsDi(conv) }),
              },
              ic('eye', 16),
              h('span', {}, 'Chiedi lo schermo'),
            )
          : null,
      ),
    );
    disegnaLive();
  }
  // in cima alla conversazione: chi sta mostrando lo schermo (si entra anche dopo) e chi chiede di vedere il mio
  function disegnaLive() {
    if (!conv) return live.replaceChildren();
    const ds = conv === '*' ? Rete.altri().map(m => m.d) : destsDi(conv),
      dentro = d => ds.includes(d);
    const righe = [];
    for (const inv of Rete.inviti.filter(i => dentro(i.da))) {
      const guardo = Rete.schermi.some(x => x.tid === inv.tid && x.dir === 'in' && x.stato !== 'finito');
      righe.push(
        h(
          'div',
          { class: 'ch-live-r' },
          h('i', { class: 'sc-rec', 'aria-hidden': 'true' }),
          h('span', {}, h('b', {}, inv.nome), ' sta mostrando lo schermo'),
          guardo
            ? h('span', { class: 'small muted' }, 'lo stai guardando')
            : h(
                'button',
                { type: 'button', class: 'btn sm primary', onclick: () => Rete.guardaSchermo(inv.tid).catch(e => toast(e.message, 'error')) },
                inv.chiesto ? 'Collegamento…' : 'Guarda',
              ),
        ),
      );
    }
    for (const r of Rete.richiesteSchermo.filter(r => dentro(r.da)))
      righe.push(
        h(
          'div',
          { class: 'ch-live-r' },
          ic('eye', 16),
          h('span', {}, h('b', {}, r.nome), ' vuole vedere il tuo schermo'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm primary',
              onclick: () => {
                Rete.rispostaRichiesta(r.da, true);
                SchermoUI.condividi([r.da], { g: r.g });
              },
            },
            'Mostra',
          ),
          h('button', { type: 'button', class: 'btn sm ghost', onclick: () => Rete.rispostaRichiesta(r.da, false) }, 'Non ora'),
        ),
      );
    // gli avvisi sul computer: un invito finché non si sceglie (servono per i messaggi mentre si usano altri programmi)
    if ('Notification' in window && Notification.permission === 'default' && !sessionStorage.getItem('f360-avvisi-dopo'))
      righe.unshift(
        h(
          'div',
          { class: 'ch-live-r ch-live-av' },
          ic('bell', 16),
          h('span', {}, 'Vuoi gli avvisi dei messaggi sul computer, anche mentre lavori in altri siti o programmi?'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm primary',
              onclick: async () => {
                const p = await Rete.chiediAvvisi();
                toast(
                  p === 'granted'
                    ? 'Avvisi attivi: basta tenere aperta una scheda di file360'
                    : "Avvisi non attivati: puoi riattivarli dal lucchetto accanto all'indirizzo",
                );
                disegnaLive();
              },
            },
            'Attiva gli avvisi',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm ghost',
              onclick: () => {
                try {
                  sessionStorage.setItem('f360-avvisi-dopo', '1');
                } catch {}
                disegnaLive();
              },
            },
            'Più tardi',
          ),
        ),
      );
    live.replaceChildren(...righe);
  }
  const ST_TXT = {
    invio: 'invio…',
    consegnato: 'consegnato',
    'in coda': 'in coda su questo computer: parte quando torna',
    'in cassetta': 'nella cassetta dello studio: arriva quando apre file360',
    errore: 'non consegnato',
    rifiutato: 'rifiutato',
    annullato: 'annullato',
  };
  // le spunte: una (partito o in attesa), due grigie (consegnato), due colorate (visualizzato); passando sopra, chi e quando
  const SPUNTA1 =
    '<svg viewBox="0 0 18 12" width="17" height="12" aria-hidden="true"><path d="M2.5 6.4l3.2 3.1L12.4 2.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SPUNTA2 =
    '<svg viewBox="0 0 18 12" width="17" height="12" aria-hidden="true"><path d="M1.5 6.4l3.2 3.1L11.4 2.6M7.6 9.1l.4.4 6.7-6.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const quando = t => {
    const d = new Date(t),
      oggi = new Date();
    return d.toDateString() === oggi.toDateString()
      ? 'alle ' + oraHM(t)
      : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) + ' alle ' + oraHM(t);
  };
  function statoOut(x) {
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
  function schedaFile(x, f, sess) {
    const mem = Rete.file(x.id, f.nome),
      pdf = /\.pdf$/i.test(f.nome);
    const fz = sess?.can ? sess.can.file.find(y => y.nome === f.nome) : null,
      pct = fz && f.size ? Math.min(100, Math.round(((fz.fatti || 0) / f.size) * 100)) : null;
    const corso = sess && ['invio', 'ricevo'].includes(sess.stato) && pct != null && pct < 100;
    const arrivato = x.dir === 'in' && f.stato === 'arrivato';
    const st =
      x.dir === 'in'
        ? arrivato
          ? mem?.salvato
            ? 'salvato in ' + mem.salvato
            : 'arrivato · da scaricare'
          : f.stato === 'diverso'
            ? 'arrivato diverso: scartato'
            : x.stato === 'da accettare'
              ? 'da accettare'
              : x.stato === 'rifiutato'
                ? 'rifiutato'
                : corso
                  ? `ricevo ${pct}%`
                  : 'in arrivo…'
        : corso
          ? `invio ${pct}%`
          : '';
    // il file si prende quando serve (in memoria o conservato in file360): niente finisce sul computer senza un clic
    const prendi = async () => {
      const m = await Rete.fileDa(x.id, f.nome);
      if (!m?.file) {
        toast('Questo file non è più su questo computer: chiedi di rimandarlo', 'error');
        return null;
      }
      return m;
    };
    const scarica = async () => {
      const m = await prendi();
      if (!m) return;
      download(m.file, f.nome, m.tipo || m.file.type || 'application/octet-stream');
      m.salvato = 'Download';
      disegnaLog();
    };
    const apri = async () => {
      const m = await prendi();
      if (m) handoff('modifica', [m.file instanceof File ? m.file : new File([m.file], f.nome, { type: 'application/pdf' })]);
    };
    return h(
      'div',
      { class: 'ch-f' + (arrivato && !mem?.salvato ? ' nuovo' : '') },
      h('span', { class: 'ch-f-ic' + (pdf ? ' pdf' : '') }, (f.nome.match(/\.([a-z0-9]{1,4})$/i)?.[1] || 'file').toUpperCase()),
      h(
        'div',
        { class: 'ch-f-t' },
        h('b', { title: f.nome }, f.nome),
        h('span', { class: 'small muted' }, peso(f.size) + (st ? ' · ' + st : '')),
        corso ? h('div', { class: 'pa-bar' }, h('i', { style: { width: pct + '%' } })) : null,
      ),
      mem?.file || arrivato
        ? h(
            'div',
            { class: 'ch-f-a' },
            h(
              'button',
              { type: 'button', class: 'btn sm ch-f-dl', title: 'Scarica sul computer', 'aria-label': 'Scarica ' + f.nome, onclick: scarica },
              ic('download', 14),
              h('span', { class: 'ch-f-l' }, 'Scarica'),
            ),
            pdf
              ? h(
                  'button',
                  { type: 'button', class: 'btn sm', title: 'Apri in file360', 'aria-label': 'Apri ' + f.nome + ' in file360', onclick: apri },
                  ic('textedit', 14),
                  h('span', { class: 'ch-f-l' }, 'Apri'),
                )
              : null,
          )
        : null,
    );
  }
  async function disegnaLog() {
    if (!conv) return log.replaceChildren();
    const S = (await Rete.storia()).filter(x => x.g === conv),
      giu = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const sess = Rete.sessioni;
    const els = [];
    let gPrec = '',
      prec = null;
    if (!S.length)
      els.push(
        h(
          'div',
          { class: 'ch-inizio' },
          h('b', {}, conv === '*' ? 'Il canale di tutto lo studio' : 'Inizio della conversazione'),
          h(
            'p',
            { class: 'small muted' },
            conv === '*'
              ? 'Quello che scrivi qui arriva a tutti i computer dello studio, file compresi.'
              : 'Scrivi un messaggio o trascina qui un documento: arriva diretto sul suo computer.',
          ),
        ),
      );
    for (const x of S) {
      const gg = giorno(x.t);
      if (gg !== gPrec) {
        els.push(h('div', { class: 'ch-day' }, h('span', {}, gg)));
        gPrec = gg;
        prec = null;
      }
      const seguito = prec && prec.da === x.da && x.t - prec.t < 5 * 60e3;
      const nome = x.dir === 'out' ? 'Tu' : x.nome || (Rete.membri.find(m => m.d === x.da) || {}).nome || 'Collega';
      const sIn = x.s ? sess.find(z => z.s === x.s) : null,
        sOut = x.dir === 'out' ? sess.filter(z => z.mid === x.id) : [];
      const sc = scelti?.has(x.id);
      els.push(
        h(
          'div',
          {
            class: 'ch-m ' + x.dir + (seguito ? ' seg' : '') + (sc ? ' scelto' : ''),
            dataset: { id: x.id },
            onclick: scelti
              ? e => {
                  if (e.target.closest('button')) return;
                  scelti.has(x.id) ? scelti.delete(x.id) : scelti.add(x.id);
                  disegnaScelta();
                  disegnaLog();
                }
              : null,
          },
          scelti
            ? h(
                'span',
                {
                  class: 'ch-m-sc' + (sc ? ' on' : ''),
                  role: 'checkbox',
                  'aria-checked': String(!!sc),
                  'aria-label': 'Scegli il messaggio',
                  tabindex: '0',
                  onkeydown: e => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  },
                },
                sc ? ic('check', 13, 3) : null,
              )
            : null,
          x.testo || x.files?.length
            ? h(
                'div',
                { class: 'ch-m-az' },
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'icon-btn',
                    'aria-label': 'Copia il messaggio',
                    title: 'Copia il messaggio',
                    onclick: () => copia(testoDi(x), 'Il messaggio'),
                  },
                  ic('copy', 15),
                ),
              )
            : null,
          seguito ? h('span', { class: 'ch-m-o', 'aria-hidden': 'true' }, oraHM(x.t)) : avatar(x.da, nome, x.dir === 'out' ? 'io' : ''),
          h(
            'div',
            { class: 'ch-m-b' },
            seguito ? null : h('div', { class: 'ch-m-h' }, h('b', {}, nome), h('span', { class: 'small muted' }, oraHM(x.t))),
            x.testo ? h('div', { class: 'ch-m-t' }, x.testo) : null,
            ...(x.files || []).map(f =>
              schedaFile(x, f, x.dir === 'in' ? sIn : sOut.find(z => z.files.some(y => y.nome === f.nome) && ['invio', 'collego'].includes(z.stato)) || null),
            ),
            x.dir === 'in' && x.stato === 'da accettare'
              ? h(
                  'div',
                  { class: 'row ch-acc' },
                  h('button', { type: 'button', class: 'btn sm primary', onclick: () => Rete.accettaRichiesta(x.id) }, 'Accetta i file'),
                  h('button', { type: 'button', class: 'btn sm ghost', onclick: () => Rete.rifiutaRichiesta(x.id) }, 'Rifiuta'),
                )
              : null,
            x.dir === 'out' ? statoOut(x) : null,
          ),
        ),
      );
      prec = x;
    }
    log.replaceChildren(...els);
    if (giu || !log._fatto) {
      log.scrollTop = log.scrollHeight;
      log._fatto = true;
    }
  }
  async function apri(g) {
    if (conv !== g) log._fatto = false;
    if (conv !== g && scelti) {
      scelti = null;
      chat.classList.remove('scelta');
      disegnaScelta();
    }
    conv = g;
    aperta = true;
    chat.classList.add('aperta');
    Rete.convAperta = g;
    try {
      sessionStorage.setItem('file360-rete-conv', g);
    } catch {}
    await Rete.leggi(g);
    disegnaTesta();
    await disegnaLato();
    await disegnaLog();
    area.placeholder = g === '*' ? 'Scrivi a tutto lo studio…' : `Scrivi a ${NOMEG(g)}…`;
    if (!IS_TOUCH) area.focus();
    if (matchMedia('(max-width: 720px)').matches) chat.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  let impAperte = false;
  async function impostazioni() {
    const I = Rete.impostazioni,
      cart = await Rete.cartella();
    const sw = (lab, val, fn, desc) =>
      h(
        'label',
        { class: 'rt-opt' },
        h('input', { type: 'checkbox', checked: val, onchange: e => fn(e.target.checked) }),
        h('span', {}, h('b', {}, lab), desc ? h('span', { class: 'small muted' }, desc) : null),
      );
    const nome = h('input', { class: 'input rt-nome', value: (await Passa.identita()).nome, maxlength: 40, 'aria-label': 'Nome di questo computer' });
    nome.addEventListener('change', async () => {
      await Passa.rinomina(nome.value);
      Rete.ciaoOra();
      toast('Nome salvato');
    });
    // la schermata si ridisegna da sola quando cambia lo stato dei colleghi: le impostazioni aperte restano aperte
    // (prima si richiudevano dopo pochi secondi), e il nome che si sta scrivendo non si perde
    const d = h(
      'details',
      {
        class: 'rt-imp',
        open: impAperte,
        ontoggle: () => {
          impAperte = d.open;
        },
      },
      h('summary', {}, ic('key', 15), ' Impostazioni della rete'),
      h(
        'label',
        { class: 'rt-opt' },
        h('span', {}, h('b', {}, 'Nome di questo computer'), h('span', { class: 'small muted' }, 'Così lo vedono i colleghi.')),
        nome,
      ),
      sw('Ricevi senza chiedere', I.auto, v => Rete.imposta({ auto: v }), 'I file dai computer dello studio arrivano da soli, come in una cartella condivisa.'),
      Rete.modo === 'ponte'
        ? h(
            'p',
            { class: 'rt-opt small muted rt-ponte' },
            ic('shield', 14),
            ' Appuntamento gratuito su servizi pubblici (HiveMQ, EMQX, shiftr.io): passano solo messaggi cifrati con la chiave dello studio, mai i file. Senza database sul sito, gli avvisi a file360 chiuso non ci sono: i file partono quando file360 è aperto su tutti e due i computer.',
          )
        : null,
      Rete.modo === 'ponte'
        ? null
        : sw(
            'Avvisami anche a file360 chiuso',
            Rete.avvisi,
            async v => {
              try {
                v ? await Rete.attivaAvvisi() : await Rete.togliAvvisi();
                toast(v ? 'Avvisi attivi: i colleghi ti raggiungono anche a file360 chiuso' : 'Avvisi disattivati');
              } catch (e) {
                toast(e.message, 'error');
              }
              disegna();
            },
            'Una notifica del browser ti chiama quando un collega ti manda file.',
          ),
      'Notification' in window
        ? h(
            'div',
            { class: 'rt-opt' },
            h(
              'span',
              {},
              h('b', {}, 'Avvisi sul computer'),
              h(
                'span',
                { class: 'small muted' },
                Notification.permission === 'granted'
                  ? 'Attivi: i messaggi compaiono sul computer anche mentre lavori in altri siti o programmi. Basta tenere aperta una scheda di file360.'
                  : Notification.permission === 'denied'
                    ? "Bloccati da Chrome: clicca il lucchetto accanto all'indirizzo, poi Notifiche → Consenti."
                    : 'Per vedere i messaggi anche mentre lavori in altri siti o programmi.',
              ),
            ),
            Notification.permission === 'default'
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm',
                    onclick: async () => {
                      await Rete.chiediAvvisi();
                      disegna();
                    },
                  },
                  'Attiva',
                )
              : null,
          )
        : null,
      sw(
        'Conferme di lettura',
        I.visti !== false,
        v => Rete.imposta({ visti: v }),
        'Le spunte colorate dicono a chi scrive che hai letto il messaggio. Se le spegni non le mandi e non vedi quelle degli altri.',
      ),
      sw(
        'Suono dei messaggi',
        I.suono !== false,
        v => Rete.imposta({ suono: v }),
        'Un suono breve quando arriva un messaggio, in qualunque schermata di file360.',
      ),
      sw(
        'Salva da solo i file arrivati',
        I.salva,
        async v => {
          await Rete.imposta({ salva: v });
          disegna();
        },
        'Spento: i file restano nella chat e si salvano sul computer solo con «Scarica». Acceso: finiscono da soli in Download, come in una cartella condivisa.',
      ),
      I.salva && window.showDirectoryPicker
        ? h(
            'div',
            { class: 'rt-opt' },
            h(
              'span',
              {},
              h('b', {}, 'Cartella dei file in arrivo'),
              h(
                'span',
                { class: 'small muted' },
                cart
                  ? cart.ok
                    ? `I file finiscono in «${cart.nome}».`
                    : `«${cart.nome}»: il browser chiede di nuovo il permesso.`
                  : 'Ora finiscono in Download.',
              ),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                onclick: async () => {
                  try {
                    if (cart && !cart.ok) await cart.dir.requestPermission({ mode: 'readwrite' });
                    else await Rete.scegliCartella();
                    disegna();
                  } catch (e) {
                    if (e.name !== 'AbortError') toast(e.message, 'error');
                  }
                },
              },
              cart && !cart.ok ? 'Consenti' : 'Scegli…',
            ),
          )
        : null,
      h(
        'div',
        { class: 'row rt-azioni' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => mostraCodice(Rete.codice) }, ic('key', 14), 'Mostra il codice dello studio'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost',
            onclick: async () => {
              if (!confirm('Uscire dalla rete dello studio su questo computer?')) return;
              const altro = await Rete.esci();
              if (altro) {
                toast('Torno a «' + altro.nome + '»');
                ricarica();
              } else disegna();
            },
          },
          'Esci dalla rete',
        ),
      ),
    );
    return d;
  }
  async function disegna() {
    if (!mio()) return;
    if (!Rete.disponibile)
      return metti(
        h(
          'div',
          { class: 'pa-head' },
          h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)),
          h(
            'div',
            {},
            h('h2', {}, 'Chat dello studio'),
            h('p', { class: 'muted' }, 'La rete dello studio funziona dal sito di file360 (anche installato come app), non dal file scaricato.'),
          ),
        ),
      );
    if (!Rete.attiva) {
      await Rete.avvia();
      if (!Rete.attiva) {
        if (Rete.servizio == null) await Rete.verifica();
        if (Rete.servizio === false)
          return metti(
            h(
              'div',
              { class: 'pa-head' },
              h('span', { class: 'pa-logo rt-logo' }, ic('pcs', 26)),
              h(
                'div',
                {},
                h('h2', {}, 'Chat dello studio'),
                h('p', { class: 'muted' }, Rete.motivo || 'Il servizio della rete dello studio non risponde su questo sito. Riprova tra poco.'),
              ),
            ),
          );
        return primaVolta();
      }
    }
    if (chat.parentNode !== main) {
      metti(chat);
      Rete.chat = true;
      let g0 = Rete.apriConv || null;
      Rete.apriConv = null;
      try {
        g0 = g0 || sessionStorage.getItem('file360-rete-conv');
      } catch {}
      const altri = Rete.altri();
      if (!g0 || (g0 !== '*' && !g0.split(',').every(d => d === Rete.io || Rete.membri.some(m => m.d === d))))
        g0 = altri.length === 1 ? [Rete.io, altri[0].d].sort().join(',') : '*';
      await apri(g0);
      if (matchMedia('(max-width: 720px)').matches) {
        aperta = false;
        chat.classList.remove('aperta');
      }
      return;
    }
    disegnaTesta();
    await disegnaLato();
    await disegnaLog();
  }
  disegna();
}

function chip(cls, t) {
  return h('span', { class: 'au-chip ' + cls }, t);
}

function busyBtn(b, on) {
  if (b) {
    b.disabled = on;
    b.classList.toggle('busy', on);
  }
}
