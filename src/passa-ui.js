import { Stato, download, iconBtn, toast } from './app/avvio.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './app/fondamenta.js';
import { handoff, onLeave } from './app/navigazione.js';
import { TOOLS } from './app/strumenti-elenco.js';
import { Passa, PassaSessione } from './passa.js';
import { QR } from './pro/qr.js';
import { vistaRete } from './rete-vista.js';
import { Rete } from './rete.js';
import { Telefono } from './telefono.js';
import STILE_DEL_MODULO from './stile/moduli/passa-ui.css';
aggiungiStile(STILE_DEL_MODULO, 'passa-ui');
/* Passa file: interfaccia (computer e telefono) */
/* ---------- lo strumento ---------- */
export async function startPassa(stage) {
  const main = h('div', { class: 'pa-main' });
  /* Invia file si apre sulla chat dello studio: telefoni e computer entrano una volta (col codice o inquadrando il QR dello
     studio) e da lì si mandano i file a chiunque. Il collegamento diretto con un QR, senza studio, resta a un clic (e lo
     usano «Dal telefono», scanner e firma); da lì si torna alla chat con «‹ Chat dello studio». */
  const telefono = () => IS_TOUCH && Math.min(screen.width, screen.height) < 820;
  const torna = h(
    'div',
    { class: 'pa-tabs pa-torna' },
    h('button', { type: 'button', class: 'btn sm ghost pa-torna-b', onclick: () => cambiaRuolo('studio') }, ic('back', 15), 'Chat dello studio'),
  );
  const diretto = h(
    'p',
    { class: 'small muted pa-diretto' },
    ic('phone', 14),
    ' Senza studio? ',
    h(
      'button',
      { type: 'button', class: 'linkish pa-diretto-b', onclick: () => cambiaRuolo(telefono() ? 'telefono' : 'computer') },
      'Collega il telefono direttamente con un QR',
    ),
  );
  stage.replaceChildren(h('div', { class: 'pa-wrap' }, torna, main, diretto));
  const ingresso = Stato.passaIngresso || '';
  Stato.passaIngresso = '';
  const io = await Passa.identita();
  // il codice dello studio arrivato dal QR dello studio («#studio=…»): si propone, si entra con «Entra»
  let codiceQR = (/^#studio=([A-Za-z0-9-]{8,40})$/.exec(ingresso) || [])[1] || '';
  let ruolo = /[#&]c=/.test(ingresso)
    ? 'telefono'
    : /abbina=/.test(ingresso)
      ? 'computer'
      : PassaSessione.canale && !(ingresso === '#rete' || codiceQR || Rete.apriConv)
        ? PassaSessione.canale.lato === 'pc'
          ? 'computer'
          : 'telefono'
        : // senza il sito (il file scaricato) la chat dello studio non c'è: si resta sul collegamento diretto
          Rete.disponibile || ingresso === '#rete' || codiceQR || Rete.apriConv
          ? 'studio'
          : telefono()
            ? 'telefono'
            : 'computer';
  let sessione = null,
    fermaCam = null,
    vivo = true,
    timer = null;
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('file360-passa') : null;
  onLeave(() => {
    vivo = false;
    fermaCam?.();
    sessione?.chiudi();
    clearTimeout(timer);
    bc?.close();
    setTimeout(() => PassaSessione.aggiornaPill(), 50);
  });
  setTimeout(() => PassaSessione.aggiornaPill(), 0);
  const eur = n =>
    n >= 1e9
      ? (n / 1e9).toFixed(2).replace('.', ',') + ' GB'
      : n >= 1e6
        ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB'
        : n >= 1e3
          ? Math.round(n / 1e3) + ' kB'
          : n + ' byte';
  const chip = (cls, t) => h('span', { class: 'au-chip ' + cls }, t);
  const cambiaRuolo = r => {
    ruolo = r;
    try {
      localStorage.setItem('passa-ruolo', r);
    } catch {}
    fermaCam?.();
    sessione?.chiudi();
    sessione = null;
    disegna();
  };
  const testa = (t, s) =>
    h('div', { class: 'pa-head' }, h('span', { class: 'pa-logo' }, ic('phone', 26)), h('div', {}, h('h2', {}, t), h('p', { class: 'muted' }, s)));
  const garanzia = () =>
    h(
      'p',
      { class: 'pa-priv small muted' },
      ic('shield', 14),
      ' Diretto da dispositivo a dispositivo sulla tua rete, cifrato. I file non passano da nessun server; nessun account, nessun cloud.',
    );

  /* --- collegato: la stessa schermata sui due lati --- */
  function vistaCollegato(can) {
    PassaSessione.imposta(can);
    const lista = h('ul', { class: 'pa-list' }),
      stato = h('div', { class: 'pa-stato' });
    const pick = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      onchange: () => {
        if (pick.files.length) can.invia([...pick.files]);
        pick.value = '';
      },
    });
    const foto = h('input', {
      type: 'file',
      accept: 'image/*',
      capture: 'environment',
      hidden: true,
      onchange: () => {
        if (foto.files.length) can.invia([...foto.files]);
        foto.value = '';
      },
    });
    const area = h(
      'div',
      {
        class: 'pa-drop',
        tabindex: '0',
        role: 'button',
        'aria-label': 'Scegli i file da mandare',
        onclick: () => pick.click(),
        onkeydown: e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pick.click();
          }
        },
      },
      ic('upload', 30),
      h('b', {}, ruolo === 'computer' ? 'Trascina qui i file per il telefono' : 'Scegli i file da mandare'),
      h('span', { class: 'small muted' }, 'Qualsiasi file, anche molto grande: arriva identico.'),
    );
    area.addEventListener('dragover', e => {
      e.preventDefault();
      area.classList.add('over');
    });
    area.addEventListener('dragleave', () => area.classList.remove('over'));
    area.addEventListener('drop', e => {
      e.preventDefault();
      area.classList.remove('over');
      const f = [...(e.dataTransfer?.files || [])];
      if (f.length) can.invia(f);
    });
    const ta = h('textarea', { class: 'input', rows: 3, placeholder: 'Un link, un indirizzo, un codice…', 'aria-label': 'Testo da mandare' });
    const testoBox = h(
      'div',
      { class: 'pa-testobox', hidden: true },
      ta,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary sm',
            onclick: () => {
              const v = ta.value.trim();
              if (!v) return;
              can.testo(v);
              ta.value = '';
              testoBox.hidden = true;
            },
          },
          ic('upload', 14),
          'Manda',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              testoBox.hidden = true;
            },
          },
          'Annulla',
        ),
      ),
    );
    const testoBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn',
        onclick: () => {
          testoBox.hidden = !testoBox.hidden;
          if (!testoBox.hidden) ta.focus();
        },
      },
      ic('type', 16),
      'Testo',
    );
    const azioni =
      ruolo === 'telefono'
        ? h(
            'div',
            { class: 'pa-acts' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn primary big pa-scan',
                onclick: () => {
                  if (typeof Telefono !== 'undefined' && navigator.mediaDevices?.getUserMedia) Telefono.scanner(can, { rid: 0 });
                  else foto.click();
                },
              },
              ic('camera', 20),
              'Scansiona documenti',
            ),
            h('button', { type: 'button', class: 'btn big', onclick: () => pick.click() }, ic('file', 20), 'Foto e file'),
            testoBtn,
          )
        : h('div', { class: 'pa-acts' }, area, testoBtn);
    const scollega = h(
      'button',
      {
        type: 'button',
        class: 'btn sm',
        onclick: () => {
          can.chiudi();
        },
      },
      ic('x', 15),
      'Scollega',
    );
    const SUGG = f => {
      const n = (f.name || '').toLowerCase(),
        t = f.type || '';
      if (/pdf/.test(t) || n.endsWith('.pdf')) return ['modifica', 'oscura', 'comprimi', 'firma', 'unisci'];
      if (/^image\//.test(t) || /\.(jpe?g|png|heic|webp)$/.test(n)) return ['immagini', 'migliora', 'ocr'];
      if (/\.(xml|p7m)$/.test(n)) return ['fatture'];
      if (/\.(docx?|xlsx?|pptx?|odt)$/.test(n)) return ['officepdf'];
      return [];
    };
    const salva = async x => {
      if (IS_TOUCH && navigator.canShare?.({ files: [x.file] })) {
        try {
          await navigator.share({ files: [x.file] });
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;
        }
      }
      download(x.file, x.nome, x.tipo || 'application/octet-stream');
    };
    const riga = x => {
      if (x.testo != null)
        return h(
          'li',
          { class: 'pa-it' },
          h('span', { class: 'pa-ic' }, ic('type', 18)),
          h('div', { class: 'pa-tx' }, h('b', {}, x.dir === 'in' ? 'Testo ricevuto' : 'Testo inviato'), h('span', { class: 'pa-testo' }, x.testo)),
          x.dir === 'in'
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm',
                  onclick: async () => {
                    try {
                      await navigator.clipboard.writeText(x.testo);
                      toast('Copiato');
                    } catch {
                      toast('Seleziona il testo e copialo', 'error');
                    }
                  },
                },
                ic('copy', 14),
                'Copia',
              )
            : null,
        );
      const pct = x.size ? Math.min(100, Math.round((x.fatti / x.size) * 100)) : 100,
        sec = ((x.t1 || performance.now()) - (x.t0 || performance.now())) / 1000,
        vel = sec > 0.2 ? x.fatti / sec : 0;
      const st = {
        'in coda': ['', 'in coda'],
        invio: ['', `${pct}% · ${eur(vel)}/s`],
        arrivo: ['', `${pct}% · ${eur(vel)}/s`],
        attesa: ['', 'controllo…'],
        consegnato: ['ok', 'consegnato, identico'],
        arrivato: ['ok', 'arrivato, identico'],
        diverso: ['bad', 'arrivato diverso: rimandalo'],
        annullato: ['', 'annullato'],
        interrotto: ['bad', 'interrotto'],
        errore: ['bad', x.errore || 'errore'],
      }[x.stato] || ['', x.stato];
      const fine = x.stato === 'arrivato' && x.file;
      return h(
        'li',
        { class: 'pa-it' + (x.dir === 'in' ? ' in' : '') },
        h('span', { class: 'pa-ic' }, ic(x.dir === 'in' ? 'download' : 'upload', 18)),
        h(
          'div',
          { class: 'pa-tx' },
          h('b', { title: x.nome }, x.nome),
          h('span', { class: 'small muted' }, `${eur(x.size)} · `, chip(st[0], st[1])),
          ['invio', 'arrivo'].includes(x.stato) ? h('div', { class: 'pa-bar' }, h('i', { style: { width: pct + '%' } })) : null,
          fine
            ? h(
                'div',
                { class: 'pa-open' },
                h('button', { type: 'button', class: 'btn sm primary', onclick: () => salva(x) }, ic('download', 14), IS_TOUCH ? 'Salva' : 'Scarica'),
                ...SUGG(x.file)
                  .filter(k => TOOLS[k])
                  .slice(0, 3)
                  .map(k => h('button', { type: 'button', class: 'btn sm', onclick: () => handoff(k, [x.file]) }, ic(TOOLS[k].icon, 14), TOOLS[k].short)),
              )
            : null,
        ),
        ['in coda', 'invio', 'arrivo'].includes(x.stato) ? iconBtn('x', 'Annulla', () => can.annulla(x)) : null,
      );
    };
    const visibili = () => can.file.filter(x => !x.interno);
    const ridisegnaLista = () => {
      const L = visibili();
      if (!L.length) return vuoto();
      lista.replaceChildren(...L.slice().reverse().map(riga));
    };
    const vuoto = () =>
      lista.replaceChildren(
        h(
          'li',
          { class: 'pa-vuoto muted small' },
          ruolo === 'computer'
            ? 'I file mandati dal telefono compaiono qui, pronti da aprire in file360 o da scaricare.'
            : 'I file mandati dal computer compaiono qui, pronti da salvare.',
        ),
      );
    const ridisegnaStato = () =>
      stato.replaceChildren(
        h('span', { class: 'pa-dot' }),
        h(
          'div',
          {},
          h('b', {}, `Collegato a ${can.nomeAltro || '…'}`),
          h('span', { class: 'small muted' }, `Controllo ${can.sas || '…'} · diretto sulla rete, cifrato`),
        ),
        scollega,
      );
    let conferma = null;
    if (ruolo === 'computer')
      Passa.dispositivi().then(L => {
        const d = L.find(x => x.fp === can.fpAltro);
        if (d && !d.confermato) {
          conferma = h(
            'div',
            { class: 'pa-conf' },
            h('b', {}, `Sul telefono compare ${can.sas}?`),
            h('span', { class: 'small' }, 'Se il numero è lo stesso, il collegamento è proprio con il tuo telefono.'),
            h(
              'div',
              { class: 'row' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn primary sm',
                  onclick: async () => {
                    await Passa.aggiornaDispositivo(can.fpAltro, { confermato: true });
                    conferma.remove();
                  },
                },
                ic('check', 14),
                'Sì, coincide',
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm',
                  onclick: async () => {
                    await Passa.togli(can.fpAltro);
                    can.chiudi();
                    toast('Telefono tolto: abbinalo di nuovo con il suo link');
                  },
                },
                'No',
              ),
            ),
          );
          main.querySelector('.pa-stato')?.after(conferma);
        }
        if (d) Passa.aggiornaDispositivo(d.fp, { ultimo: Date.now(), nome: can.nomeAltro || d.nome });
      });
    let raf = 0;
    const tick = () => {
      raf = 0;
      ridisegnaLista();
    };
    can.on((tipo, x) => {
      if (!vivo) return;
      if (tipo === 'progresso') {
        if (!raf && !x?.interno) raf = requestAnimationFrame(tick);
      } else if (tipo === 'file') {
        if (!x?.interno) ridisegnaLista();
      } else if (tipo === 'ciao') {
        ridisegnaStato();
        if (ruolo === 'computer') Passa.aggiornaDispositivo(can.fpAltro, { nome: can.nomeAltro });
      } else if (tipo === 'chiuso') {
        toast('Collegamento chiuso');
        disegna();
      }
    });
    // il telefono con il certificato in scadenza manda il nuovo al computer; il computer lo memorizza
    can.on(async (tipo, m) => {
      if (tipo === 'rinnova' && ruolo === 'computer') {
        const L = await Passa.dispositivi(),
          d = L.find(x => x.fp === can.fpAltro);
        if (d) {
          await Passa.abbina({ fp: m.fp, nome: d.nome });
          await Passa.aggiornaDispositivo(m.fp, { confermato: true });
          await Passa.togli(d.fp);
          can.manda({ t: 'rinnovato' });
        }
      }
      if (tipo === 'rinnovato' && ruolo === 'telefono') Passa.usaCertNuovo();
    });
    if (ruolo === 'telefono')
      Passa.certNuovo().then(c => {
        if (c)
          can.manda({
            t: 'rinnova',
            fp: c
              .getFingerprints()
              .find(f => /sha-256/i.test(f.algorithm))
              .value.toUpperCase(),
          });
      });
    if (ruolo === 'telefono' && 'wakeLock' in navigator) {
      let wl = null;
      const prendi = async () => {
        try {
          wl = await navigator.wakeLock.request('screen');
        } catch {}
      };
      prendi();
      can.on(t => {
        if (t === 'chiuso') wl?.release?.();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && !can.chiuso) prendi();
      });
    }
    main.replaceChildren(stato, azioni, testoBox, h('section', { class: 'pa-sec' }, h('h3', {}, 'File'), lista), garanzia(), pick, foto);
    ridisegnaStato();
    ridisegnaLista();
  }

  /* --- computer: il QR --- */
  async function vistaComputer() {
    const qrBox = h('div', { class: 'pa-qr', 'aria-live': 'polite' }, h('div', { class: 'pa-qr-load' }, 'Preparo il collegamento…'));
    const listaTel = h('div', { class: 'pa-tel' });
    const campo = h('input', {
      class: 'input pa-in-abb',
      placeholder: 'Incolla il link o il codice del telefono',
      'aria-label': 'Link o codice di abbinamento',
    });
    const pickImg = h('input', {
      type: 'file',
      accept: 'image/*',
      hidden: true,
      onchange: () => {
        if (pickImg.files[0]) daImmagine(pickImg.files[0]);
        pickImg.value = '';
      },
    });
    const campoRete = h('input', {
      class: 'input pa-in-rete',
      placeholder: 'Es. K7QF-9XMB-2PQ4',
      'aria-label': 'Codice di rete del telefono',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const reteBox = h(
      'div',
      { class: 'pa-abb' },
      h('b', {}, 'Il telefono non si collega?'),
      h('p', { class: 'small muted' }, 'Il telefono mostra un codice di rete di 12 caratteri: scrivilo qui e sarà il computer a chiamarlo.'),
      h('div', { class: 'row pa-abb-in' }, campoRete, h('button', { type: 'button', class: 'btn', onclick: () => daRete(campoRete.value) }, 'Collega')),
    );
    campoRete.addEventListener('keydown', e => {
      if (e.key === 'Enter') daRete(campoRete.value);
    });
    async function daRete(v) {
      const c = Passa.leggiCodiceRete(v);
      if (!c) return toast('Codice di rete non valido: controlla i 12 caratteri', 'error');
      if (!sessione || !(await sessione.bussa(c).catch(() => false)))
        return toast('Il codice non corrisponde a questo QR: sul telefono premi «Inquadra di nuovo»', 'error');
      toast('Chiamo il telefono…');
      // dopo un collegamento con il codice: si propone di scrivere l'indirizzo del computer, così la prossima volta basta il QR
      try {
        if (!(await Passa.ipComputer()))
          setTimeout(
            () => toast('Per non usare più il codice: in «Il telefono chiede sempre il codice?» scrivi una volta l’indirizzo IP di questo computer', 'info'),
            1500,
          );
      } catch {}
    }
    const abbinaBox = h(
      'div',
      { class: 'pa-abb' },
      h('b', {}, 'Prima volta con un telefono?'),
      h(
        'ol',
        { class: 'small' },
        h('li', {}, 'Inquadra il QR con il telefono: si presenta da solo, il collegamento parte e qui compare un codice di controllo da confrontare.'),
        h(
          'li',
          {},
          'Se dopo qualche secondo non succede (reti che bloccano il servizio di presentazione), il telefono ti propone un link: aprilo qui, trascina l’immagine o incolla il codice.',
        ),
      ),
      h(
        'div',
        { class: 'row pa-abb-in' },
        campo,
        h('button', { type: 'button', class: 'btn', onclick: () => daTesto(campo.value) }, 'Abbina'),
        h('button', { type: 'button', class: 'btn', onclick: () => pickImg.click() }, ic('photo', 15), 'Immagine'),
      ),
      pickImg,
    );
    main.replaceChildren(
      h('div', { class: 'pa-grid' }, qrBox, h('div', { class: 'pa-side' }, listaTel, reteBox, abbinaBox)),
      garanzia(),
      h(
        'p',
        { class: 'small muted pa-switch' },
        'Questo dispositivo è un telefono? ',
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => cambiaRuolo('telefono') }, 'Usalo come telefono'),
      ),
    );
    main.addEventListener('dragover', e => e.preventDefault());
    main.addEventListener('drop', e => {
      const f = e.dataTransfer?.files?.[0];
      if (f && /^image\//.test(f.type)) {
        e.preventDefault();
        daImmagine(f);
      }
    });
    campo.addEventListener('paste', () => setTimeout(() => daTesto(campo.value), 0));
    document.addEventListener('paste', incolla);
    onLeave(() => document.removeEventListener('paste', incolla));
    function incolla(e) {
      if (!main.isConnected || e.target === campo) return;
      const it = [...(e.clipboardData?.items || [])].find(i => /^image\//.test(i.type));
      if (it) {
        const f = it.getAsFile();
        if (f) daImmagine(f);
      } else {
        const t = e.clipboardData?.getData('text');
        if (t && Passa.leggiAbbinamento(t)) daTesto(t);
      }
    }
    async function disegnaTel() {
      const L = await Passa.dispositivi();
      const nomePc = h('input', {
        class: 'input',
        value: io.nome,
        'aria-label': 'Nome di questo computer',
        onchange: async () => {
          nomePc.value = await Passa.rinomina(nomePc.value);
          io.nome = nomePc.value;
          nuovaSessione();
        },
      });
      const ipNow = await Passa.ipComputer();
      const ipPc = h('input', {
        class: 'input pa-in-ip',
        value: ipNow,
        placeholder: 'es. 192.168.1.117',
        inputmode: 'decimal',
        'aria-label': 'Indirizzo IP di questo computer',
        onchange: async () => {
          if (!(await Passa.salvaIpComputer(ipPc.value))) {
            toast('Indirizzo non valido: quattro numeri separati da punti, es. 192.168.1.117', 'error');
            return;
          }
          toast(ipPc.value.trim() ? 'Indirizzo salvato: il QR lo contiene' : 'Indirizzo tolto');
          nuovaSessione();
        },
      });
      const ipBox = h(
        'details',
        { class: 'pa-ip small', open: !!ipNow || null },
        h('summary', {}, ipNow ? `Indirizzo di questo computer: ${ipNow}` : 'Il telefono chiede sempre il codice?'),
        h(
          'p',
          { class: 'muted' },
          'Scrivi una volta l’indirizzo IP di questo computer: il QR lo conterrà e al telefono basterà inquadrare. Su Windows lo trovi in Impostazioni › Rete e Internet › Proprietà › «Indirizzo IPv4» (va bene se è fisso o se il router lo assegna sempre uguale).',
        ),
        ipPc,
      );
      listaTel.replaceChildren(
        h('label', { class: 'pa-nome small' }, h('span', {}, 'Nome di questo computer (lo vede il telefono)'), nomePc),
        ipBox,
        h('b', {}, L.length ? 'Telefoni abbinati' : 'Nessun telefono abbinato'),
        L.length
          ? h(
              'ul',
              { class: 'pa-tl' },
              L.map(d =>
                h(
                  'li',
                  {},
                  ic('phone', 15),
                  h('span', {}, d.nome),
                  h('span', { class: 'small muted' }, d.ultimo ? 'ultimo uso ' + new Date(d.ultimo).toLocaleDateString('it-IT') : 'mai collegato'),
                  iconBtn('x', 'Togli ' + d.nome, async () => {
                    await Passa.togli(d.fp);
                    nuovaSessione();
                  }),
                ),
              ),
            )
          : h('p', { class: 'small muted' }, 'Dopo il primo abbinamento basta inquadrare il QR, senza scrivere niente.'),
      );
    }
    async function nuovoTelefono(t, { fonte = '' } = {}) {
      if (!t) return toast('Non trovo un link o un codice di abbinamento valido', 'error');
      if (t.fp === io.fp) return toast('Questo è il codice di questo stesso dispositivo', 'error');
      const gia = (await Passa.dispositivi()).some(d => d.fp === t.fp);
      if (!gia) await Passa.abbina(t);
      disegnaTel();
      toast(gia ? `${t.nome}: collegamento in corso…` : `${t.nome} abbinato${fonte}`);
      if (!(sessione && (await sessione.attivaNuovo(t)))) await nuovaSessione();
    }
    const daTesto = v => nuovoTelefono(Passa.leggiAbbinamento(v));
    async function daImmagine(f) {
      const t = await Passa.qrDaImmagine(f).catch(() => null);
      nuovoTelefono(t ? Passa.leggiAbbinamento(t) : null, { fonte: ' dall’immagine' });
    }
    // il link di abbinamento aperto in un'altra scheda del browser: questa scheda, che mostra il QR, lo riceve
    if (bc)
      bc.onmessage = e => {
        const m = e.data || {};
        if (m.t === 'abbinato' && vivo && ruolo === 'computer') {
          bc.postMessage({ t: 'preso' });
          Passa.dispositivi().then(() => {
            disegnaTel();
            toast(`${m.nome} abbinato`);
            sessione?.attivaNuovo({ fp: m.fp, nome: m.nome }).then(ok => {
              if (!ok) nuovaSessione();
            });
          });
        }
      };
    let fermaPonte = null;
    onLeave(() => fermaPonte?.());
    async function nuovaSessione() {
      sessione?.chiudi();
      sessione = null;
      clearTimeout(timer);
      fermaPonte?.();
      fermaPonte = null;
      try {
        const s = await Passa.ospita({
          onCanale: can => {
            if (!vivo || s !== sessione) return;
            sessione = null;
            s.chiudi();
            fermaPonte?.();
            fermaPonte = null;
            vistaCollegato(can);
          },
        });
        if (!vivo) {
          s.chiudi();
          return;
        }
        sessione = s;
        // un telefono nuovo che ha inquadrato questo QR si presenta sul ponte: niente link da mandarsi
        fermaPonte?.();
        fermaPonte =
          typeof Telefono !== 'undefined'
            ? Telefono.ascoltaAbbinamenti(Passa.leggiQR(s.url).seme, t => {
                if (vivo && sessione === s) nuovoTelefono(t);
              })
            : null;
        const q = QR.encode(s.url, { ecl: 'L' });
        qrBox.replaceChildren(
          h('div', {
            class: 'pa-qr-img',
            role: 'img',
            'aria-label': 'Codice QR per collegare il telefono',
            dataset: { url: s.url },
            html: QR.svg(q, { border: 3 }),
          }),
          h(
            'p',
            { class: 'pa-qr-cap' },
            h('b', {}, 'Inquadra con il telefono'),
            h('span', { class: 'small muted' }, 'Con la fotocamera del sistema o da file360 › Invia file'),
          ),
        );
        // il QR si rinnova ogni 10 minuti (le connessioni in attesa non restano aperte per sempre)
        timer = setTimeout(() => {
          if (vivo && sessione === s) nuovaSessione();
        }, 10 * 60e3);
      } catch (e) {
        qrBox.replaceChildren(
          h(
            'div',
            { class: 'pa-err' },
            ic('alert', 22),
            h('p', {}, e.message || 'Non riesco a preparare il collegamento.'),
            h('button', { type: 'button', class: 'btn sm', onclick: nuovaSessione }, 'Riprova'),
          ),
        );
      }
    }
    disegnaTel();
    await nuovaSessione();
  }

  /* --- telefono: inquadra --- */
  async function vistaTelefono(qrTesto = '') {
    const nome = h('input', {
      class: 'input',
      value: io.nome,
      'aria-label': 'Nome di questo telefono',
      onchange: async () => {
        nome.value = await Passa.rinomina(nome.value);
        io.nome = nome.value;
      },
    });
    const msg = h('div', { class: 'pa-msg', 'aria-live': 'polite' });
    const cell = navigator.connection?.type === 'cellular';
    const avvisoRete = cell
      ? h(
          'div',
          { class: 'pa-warn' },
          ic('wifi0', 18),
          h('span', {}, 'Il telefono è sulla rete mobile: collegalo alla Wi-Fi dello stesso router del computer (il computer può essere col cavo).'),
        )
      : null;
    const inquadra = h(
      'button',
      { type: 'button', class: 'btn primary big pa-big', onclick: () => apriCamera() },
      ic('camera', 22),
      'Inquadra il QR del computer',
    );
    const condividi = h('button', { type: 'button', class: 'btn big', onclick: () => mandaAbbinamento() }, ic('share', 20), 'Abbina a un computer');
    main.replaceChildren(
      ...[
        h(
          'p',
          { class: 'pa-intro' },
          'Sul computer apri file360 › Invia file › «Collega il telefono direttamente con un QR» e inquadralo. Va bene anche la fotocamera del telefono.',
        ),
        avvisoRete,
        h('div', { class: 'pa-acts' }, inquadra, condividi),
        msg,
        h('label', { class: 'pa-nome small' }, h('span', {}, 'Nome di questo telefono'), nome),
        io.temporanea
          ? h(
              'p',
              { class: 'pa-warn small' },
              'Questo browser non conserva l’abbinamento: su iPhone aggiungi file360 alla schermata Home (Condividi › Aggiungi alla schermata Home) e usalo da lì.',
            )
          : null,
        garanzia(),
        h(
          'p',
          { class: 'small muted pa-switch' },
          'È un computer? ',
          h('button', { type: 'button', class: 'btn sm ghost', onclick: () => cambiaRuolo('computer') }, 'Mostra il QR qui'),
        ),
      ].filter(Boolean),
    );
    async function mandaAbbinamento() {
      const link = await Passa.linkAbbinamento(),
        img = await Passa.immagineAbbinamento(),
        cod = Passa.codice((await Passa.identita()).fpb);
      const testo = `Abbina «${io.nome}» a file360 su questo computer: apri questo link qui sul computer (oppure trascina l'immagine in Invia file).\n\nCodice: ${cod}`;
      if (navigator.share) {
        try {
          const d = { title: 'Abbina il telefono a file360', text: testo, url: link };
          if (navigator.canShare?.({ files: [img] })) {
            try {
              await navigator.share({ ...d, files: [img] });
              return;
            } catch (e) {
              if (e.name === 'AbortError') return;
            }
          }
          await navigator.share(d);
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(testo + '\n' + link);
        toast('Link copiato: incollalo in una mail a te stesso');
      } catch {}
      msg.replaceChildren(
        h(
          'div',
          { class: 'pa-abb' },
          h('b', {}, 'Manda al computer questo link'),
          h('a', { href: link, class: 'small pa-link' }, link),
          h('p', { class: 'small muted' }, 'Oppure scrivi il codice nel computer:'),
          h('code', { class: 'pa-code' }, cod),
          h('button', { type: 'button', class: 'btn sm', onclick: () => download(img, img.name, 'image/png') }, ic('download', 14), 'Scarica l’immagine'),
        ),
      );
    }
    async function apriCamera() {
      const video = h('video', { class: 'pa-video', playsinline: '', muted: '' }),
        box = h(
          'div',
          { class: 'pa-cam' },
          video,
          h('div', { class: 'pa-mirino' }),
          h('p', { class: 'pa-cam-t' }, 'Inquadra il QR sullo schermo del computer'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              onclick: () => {
                fermaCam?.();
                box.remove();
              },
            },
            ic('x', 16),
            'Chiudi',
          ),
        );
      document.body.append(box);
      try {
        fermaCam = await Passa.scansiona(video, {
          filtro: t => !!Passa.leggiQR(t) || !!Passa.leggiAbbinamento(t) || /#studio=[A-Za-z0-9-]{8,40}$/.test(t),
          onTrovato: t => {
            box.remove();
            fermaCam = null;
            const st = /#studio=([A-Za-z0-9-]{8,40})$/.exec(t);
            // il QR dello studio inquadrato da qui: si passa alla chat con il codice già scritto
            if (st) {
              codiceQR = st[1];
              cambiaRuolo('studio');
            } else if (Passa.leggiQR(t)) collega(t);
            else toast('Questo è il QR di abbinamento di un telefono: va aperto sul computer', 'error');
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
    let tentativi = 0;
    async function collega(t) {
      const q = Passa.leggiQR(t);
      if (!q) return toast('QR non valido', 'error');
      msg.replaceChildren(h('div', { class: 'pa-wait' }, h('span', { class: 'pa-spin' }), h('span', {}, 'Mi collego al computer…')));
      let fatto = false;
      try {
        const r = await Passa.collegati(q, {
          onCanale: can => {
            fatto = true;
            if (vivo) vistaCollegato(can);
          },
        });
        if (r.nuovo) {
          // primo collegamento con questo computer: il telefono si presenta da solo (cifrato, sul ponte, con la chiave del QR);
          // se il ponte non risponde (rete che lo blocca) resta il link di abbinamento da mandarsi
          // (se nessun servizio di presentazione risponde, il link compare subito invece che dopo 12 secondi)
          const fermaAnnuncio =
            typeof Telefono !== 'undefined'
              ? Telefono.annuncia(q, {
                  finito: () => fatto || !vivo,
                  esito: ok => {
                    if (!ok && !fatto && vivo) conLink.hidden = false;
                  },
                })
              : null;
          if (fermaAnnuncio) onLeave(fermaAnnuncio);
          const conLink = h(
            'div',
            { class: 'pa-abb-link', hidden: !!fermaAnnuncio },
            h('p', { class: 'small' }, 'Se il computer non lo riconosce da solo: manda al computer il link di abbinamento (per mail, WhatsApp…) e aprilo lì.'),
            h('button', { type: 'button', class: 'btn primary', onclick: () => mandaAbbinamento() }, ic('share', 16), 'Manda il link al computer'),
          );
          msg.replaceChildren(
            h(
              'div',
              { class: 'pa-abb' },
              h('b', {}, 'Primo collegamento con questo computer'),
              h(
                'p',
                { class: 'small' },
                fermaAnnuncio
                  ? 'Il telefono si presenta al computer: tra pochi secondi il collegamento parte e sul computer compare un codice di controllo.'
                  : 'Manda al computer il link di abbinamento (per mail, WhatsApp…) e aprilo lì: il collegamento parte da solo, senza inquadrare di nuovo.',
              ),
              conLink,
              h('div', { class: 'pa-wait small' }, h('span', { class: 'pa-spin' }), 'In attesa del computer…'),
            ),
          );
          if (fermaAnnuncio)
            setTimeout(() => {
              if (!fatto && vivo) conLink.hidden = false;
            }, 12000);
          const fino = Date.now() + 5 * 60e3;
          // se dopo 25 secondi non si è ancora collegato (computer già abbinato ma irraggiungibile), si offre il codice di rete
          setTimeout(async () => {
            if (fatto || !vivo) return;
            const d = msg.querySelector('.pa-abb');
            if (!d) return;
            const vai = h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                onclick: () => {
                  fatto = true;
                  nonArriva(q, r);
                },
              },
              'Il computer ha il link ma non si collega',
            );
            d.append(vai);
          }, 25000);
          const prova = () =>
            setTimeout(async () => {
              if (fatto || !vivo) return;
              if (r.pc.connectionState === 'failed' && Date.now() < fino) {
                try {
                  r.pc.close();
                } catch {}
                const r2 = await Passa.collegati(q, {
                  onCanale: can => {
                    fatto = true;
                    if (vivo) vistaCollegato(can);
                  },
                });
                r.pc = r2.pc;
              }
              if (Date.now() < fino) prova();
            }, 4000);
          prova();
          return;
        }
        setTimeout(() => {
          if (!fatto && vivo) nonArriva(q, r);
        }, 12000);
      } catch (e) {
        msg.replaceChildren(h('div', { class: 'pa-err' }, ic('alert', 22), h('p', {}, e.message || 'Collegamento non riuscito')));
      }
    }
    // il telefono non raggiunge il computer: la causa precisa e il codice di rete (con cui è il computer a bussare)
    async function nonArriva(q, r) {
      tentativi++;
      const d = await Passa.diagnosi(r.pc).catch(() => ({ causa: 'indirizzo' }));
      const CAUSA = {
        indirizzo: [
          'Il telefono non trova il computer sulla rete',
          'Il computer si presenta con un nome «.local» che questo telefono non riesce a risolvere, oppure i due dispositivi non sono sulla stessa rete.',
        ],
        risposta: [
          'Il computer non risponde',
          'Il telefono ha bussato ma il computer non ha risposto: di solito è il firewall del computer (su Windows con la rete impostata come «pubblica») o una Wi-Fi che isola i dispositivi.',
        ],
        cifratura: [
          'Il computer non riconosce questo telefono',
          'La rete funziona ma l’abbinamento non coincide: sul computer togli questo telefono e abbinalo di nuovo.',
        ],
      }[d.causa];
      const box = h(
        'div',
        { class: 'pa-err pa-diag' },
        ic('alert', 22),
        h(
          'div',
          {},
          h('b', {}, CAUSA[0]),
          h('p', { class: 'small' }, CAUSA[1]),
          h('div', { class: 'pa-codebox' }, h('span', { class: 'pa-wait small' }, h('span', { class: 'pa-spin' }), 'Preparo il codice di rete…')),
        ),
      );
      msg.replaceChildren(box);
      if (d.causa === 'cifratura') {
        box
          .querySelector('.pa-codebox')
          .replaceChildren(
            h('button', { type: 'button', class: 'btn sm', onclick: () => mandaAbbinamento() }, ic('share', 14), 'Manda di nuovo il link al computer'),
          );
        return;
      }
      // un nuovo collegamento del telefono, con l'indirizzo vero (il permesso della fotocamera lo rende visibile)
      let cam = null;
      try {
        cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } catch {}
      let r2 = null,
        ind = null;
      try {
        r2 = await Passa.collegati(q, {
          onCanale: can => {
            if (vivo) vistaCollegato(can);
          },
        });
        ind = await Passa.indirizzoTelefono(r2.pc);
      } catch (e) {
        console.warn(e);
      }
      cam?.getTracks().forEach(t => t.stop());
      try {
        r.pc.close();
      } catch {}
      const cb = box.querySelector('.pa-codebox');
      if (!ind) {
        cb.replaceChildren(
          h('p', { class: 'small' }, 'Non riesco a leggere l’indirizzo di questo telefono: concedi la fotocamera a file360 e premi «Inquadra di nuovo».'),
          h('button', { type: 'button', class: 'btn sm', onclick: () => apriCamera() }, 'Inquadra di nuovo'),
        );
        return;
      }
      cb.replaceChildren(
        h('b', {}, 'Scrivi questo codice sul computer'),
        h('code', { class: 'pa-netcode' }, Passa.codiceRete(ind, r2.k)),
        h('span', { class: 'small muted' }, 'Sotto il QR: «Il telefono non si collega?». Con il codice è il computer a chiamare il telefono.'),
        h(
          'details',
          { class: 'small' },
          h('summary', {}, 'Altre cose da controllare'),
          h(
            'ul',
            {},
            h('li', {}, 'Telefono e computer sulla stessa Wi-Fi (il computer può essere col cavo allo stesso router). Le reti «ospiti» isolano i dispositivi.'),
            h('li', {}, 'Se usi Chrome su iPhone: Impostazioni › Chrome › Rete locale attiva.'),
            h('li', {}, 'Per non usare più il codice: sul computer, in «Il telefono chiede sempre il codice?», scrivi una volta il suo indirizzo IP.'),
            h('li', {}, 'Computer Windows: imposta la rete come «privata» (Impostazioni › Rete › Proprietà).'),
            h('li', {}, 'In 4G/5G il collegamento diretto non è possibile; senza Wi-Fi usa l’hotspot del telefono.'),
          ),
        ),
        h('button', { type: 'button', class: 'btn sm', onclick: () => apriCamera() }, 'Inquadra di nuovo'),
      );
    }
    if (qrTesto) collega(qrTesto);
    // permesso della fotocamera già dato: la fotocamera parte da sola (resta solo da inquadrare)
    else {
      try {
        navigator.permissions
          ?.query({ name: 'camera' })
          .then(p => {
            if (p.state === 'granted' && vivo && !PassaSessione.canale && main.isConnected && !document.querySelector('.pa-cam')) apriCamera();
          })
          .catch(() => {});
      } catch {}
    }
  }

  /* --- link di abbinamento aperto sul computer --- */
  async function daLinkAbbinamento(t) {
    const d = Passa.leggiAbbinamento(t);
    if (!d) {
      toast('Link di abbinamento non valido', 'error');
      return vistaComputer();
    }
    if (d.fp === io.fp) {
      toast('Questo link va aperto sul computer, non sul telefono stesso', 'error');
      return vistaTelefono();
    }
    await Passa.abbina(d);
    // se un'altra scheda mostra già il QR, è lei a collegarsi
    let preso = false;
    if (bc) {
      const f = e => {
        if (e.data?.t === 'preso') preso = true;
      };
      bc.addEventListener('message', f);
      bc.postMessage({ t: 'abbinato', fp: d.fp, nome: d.nome });
      await new Promise(r => setTimeout(r, 500));
      bc.removeEventListener('message', f);
    }
    if (preso) {
      main.replaceChildren(testa(`${d.nome} abbinato`, 'Torna alla scheda di file360 con il QR: il collegamento parte da solo.'), garanzia());
      return;
    }
    toast(`${d.nome} abbinato: ora inquadra il QR con il telefono`);
    vistaComputer();
  }

  function disegna() {
    fermaCam?.();
    fermaCam = null;
    torna.hidden = ruolo === 'studio';
    diretto.hidden = ruolo !== 'studio';
    main._vista = null;
    if (ruolo === 'studio') return vistaRete(main, { codice: codiceQR });
    const c = PassaSessione.canale;
    if (c) return vistaCollegato(c);
    if (ruolo === 'computer') return vistaComputer();
    return vistaTelefono();
  }
  if (/abbina=/.test(ingresso)) return daLinkAbbinamento(ingresso);
  if (/[#&]c=/.test(ingresso) && !PassaSessione.canale) {
    ruolo = 'telefono';
    return vistaTelefono(ingresso);
  }
  disegna();
}
