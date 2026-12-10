import { checkbox, download, plural, seg, toast } from '../app/avvio.js';
import { IS_ARTIFACT, h, ic } from '../app/fondamenta.js';
import { Busy, withBusy } from '../app/lavori.js';
import { canShareFiles } from '../app/risultato.js';
import { ZipCifra } from '../zipcifra.js';
/* ZIP: crea, dividi, estrai — lettura, colonna laterale, file troppo pesanti, creare o dividere davvero */
export function zipCreaDividi(zp) {
  const cifratiIn = L => L.arch.voci.filter(zp.Z.serveP);
  const conPassword = () => zp.lavori.some(L => cifratiIn(L).length);

  const limite = () => Math.round(zp.st.mb * zp.MB);
  const modo = () => (zp.st.azione === 'crea' ? zp.st.modoC : zp.st.modoD);
  const opzioni = () =>
    modo() === 'peso'
      ? { modo: 'peso', limite: limite() }
      : { modo: 'parti', parti: modo() === 'uno' ? 1 : zp.st.azione === 'crea' ? zp.st.partiC : zp.st.partiD };
  // la password scelta, se è valida (altrimenti il motivo)
  const problemaPw = () =>
    !zp.st.prot
      ? ''
      : !zp.st.pw
        ? 'Scrivi la password, o togli «Proteggi con una password».'
        : !ZipCifra.passwordValida(zp.st.pw)
          ? 'Nella password usa lettere senza accenti, numeri e simboli comuni: le lettere accentate non si leggono allo stesso modo in tutti i programmi.'
          : '';
  const cif = () => (zp.st.prot && !problemaPw() ? { tipo: zp.st.tipoP, password: zp.st.pw } : null);

  function disegna() {
    zp.runBtn.hidden = false;
    if (zp.st.azione === 'estrai') {
      zp.disegnaLatoEstrai();
      zp.Estrai.disegna();
      return;
    }
    disegnaLatoDividi();
    aggiorna();
  }

  /* ---------- colonna laterale: Crea / Dividi ---------- */
  function disegnaLatoDividi() {
    const crea = zp.st.azione === 'crea';
    const sezAzione = zp.soloZip ? sezioneAzione() : null;
    const nomeIn = crea
      ? h('input', {
          class: 'input',
          value: zp.st.nome,
          maxlength: '120',
          'aria-label': 'Nome dello ZIP',
          oninput: () => {
            zp.st.nome = zp.nomeFile(nomeIn.value);
            aggiorna();
          },
        })
      : null;
    const inMb = h('input', {
      class: 'input zd-mb',
      type: 'number',
      min: '1',
      step: '1',
      inputmode: 'decimal',
      value: String(zp.st.mb),
      'aria-label': 'Peso massimo di ogni ZIP, in MB',
      oninput: () => {
        const v = parseFloat(String(inMb.value).replace(',', '.'));
        if (v > 0) {
          zp.st.mb = v;
          zp.salvaPref();
          aggiorna();
          chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', +c.dataset.v === zp.st.mb));
        }
      },
    });
    const chips = h(
      'div',
      { class: 'chips zd-chips', role: 'group', 'aria-label': 'Pesi frequenti' },
      ...[10, 20, 25, 30, 50, 100].map(v =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip' + (v === zp.st.mb ? ' on' : ''),
            'data-v': String(v),
            onclick: () => {
              zp.st.mb = v;
              zp.salvaPref();
              disegnaLatoDividi();
              aggiorna();
            },
          },
          v + ' MB',
        ),
      ),
    );
    const nParti = crea ? zp.st.partiC : zp.st.partiD;
    const inN = h('input', {
      class: 'input zd-n',
      type: 'number',
      min: '2',
      step: '1',
      inputmode: 'numeric',
      value: String(nParti),
      'aria-label': 'Numero di ZIP',
      oninput: () => {
        const v = parseInt(inN.value, 10);
        if (v >= 2) {
          if (crea) zp.st.partiC = v;
          else zp.st.partiD = v;
          aggiorna();
        }
      },
    });
    const modi = crea
      ? [
          ['uno', 'Un solo ZIP'],
          ['peso', 'Peso massimo'],
          ['parti', 'Numero di ZIP'],
        ]
      : [
          ['peso', 'Peso massimo'],
          ['parti', 'Numero di ZIP'],
        ];
    const pdfGrandi = modo() === 'peso' && zp.lavori.some(L => grandi(L).some(v => /\.pdf$/i.test(v.nome) && !v.cifrato));
    const sezDiv = h(
      'div',
      { class: 'sec zd-opts' },
      h('div', { class: 'sec-t' }, crea ? 'Quanti ZIP' : 'Come dividere'),
      seg(modi, modo(), v => {
        if (crea) zp.st.modoC = v;
        else zp.st.modoD = v;
        zp.salvaPref();
        disegnaLatoDividi();
        aggiorna();
      }),
      modo() === 'uno'
        ? h('div', { class: 'muted small' }, 'Tutti i file in un unico ZIP, con le cartelle così come sono.')
        : modo() === 'peso'
          ? h(
              'div',
              { class: 'zd-campo' },
              h('label', { class: 'field' }, 'Ogni ZIP al massimo', h('div', { class: 'zd-mbrow' }, inMb, h('span', { class: 'zd-unit' }, 'MB'))),
              chips,
              h(
                'div',
                { class: 'muted small' },
                'Ogni ZIP resta sotto questo peso, comunque lo conti il programma di posta (1 MB = 1.000.000 byte). Ognuno si apre da solo: chi lo riceve non deve ricomporre niente.',
              ),
            )
          : h(
              'div',
              { class: 'zd-campo' },
              h('label', { class: 'field' }, 'In quanti ZIP', inN),
              h('div', { class: 'muted small' }, 'ZIP di peso simile. Ogni file resta intero.'),
            ),
      pdfGrandi
        ? checkbox(
            'Dividi in più PDF quelli troppo grandi',
            zp.st.dividiPdf,
            v => {
              zp.st.dividiPdf = v;
              zp.salvaPref();
              aggiorna();
            },
            'Un PDF che da solo supera il peso diventa più PDF di pagine consecutive, ognuno sotto il limite.',
          )
        : null,
    );
    const esclusi = zp.lavori[0]?.arch.esclusi || [];
    zp.lato.replaceChildren(
      ...[
        sezAzione,
        crea
          ? h(
              'div',
              { class: 'sec' },
              h('div', { class: 'sec-t' }, 'Nome dello ZIP'),
              h('div', { class: 'zd-mbrow' }, nomeIn, h('span', { class: 'zd-unit' }, '.zip')),
              esclusi.length
                ? h(
                    'div',
                    { class: 'hint small zd-nota' },
                    `${plural(esclusi.length, 'file di sistema lasciato fuori', 'file di sistema lasciati fuori')} (${[
                      ...new Set(
                        esclusi.map(n =>
                          n
                            .split('/')
                            .pop()
                            .replace(/^\._.*/, '._*'),
                        ),
                      ),
                    ]
                      .slice(0, 3)
                      .join(', ')}): li creano Windows e Mac da soli e a chi riceve non servono.`,
                  )
                : null,
            )
          : null,
        sezDiv,
        sezionePassword(),
      ].filter(Boolean),
    );
  }
  function sezioneAzione() {
    return h(
      'div',
      { class: 'sec zd-azione' },
      h('div', { class: 'sec-t' }, 'Cosa vuoi fare'),
      seg(
        [
          ['dividi', 'Dividi ZIP'],
          ['estrai', 'Estrai i file'],
        ],
        zp.st.azione,
        v => {
          zp.st.azione = v;
          disegna();
        },
      ),
    );
  }
  function sezionePassword() {
    const crea = zp.st.azione === 'crea';
    const gia = zp.lavori.reduce((a, L) => a + cifratiIn(L).length, 0);
    const pwIn = h('input', {
      class: 'input zd-pw',
      type: zp.st.vedi ? 'text' : 'password',
      value: zp.st.pw,
      autocomplete: 'new-password',
      spellcheck: 'false',
      'aria-label': 'Password',
      placeholder: 'Scrivi una password',
      oninput: () => {
        zp.st.pw = pwIn.value;
        avviso();
        aggiorna();
      },
    });
    const vedi = h(
      'button',
      {
        type: 'button',
        class: 'btn sm ghost',
        'aria-pressed': String(zp.st.vedi),
        onclick: () => {
          zp.st.vedi = !zp.st.vedi;
          pwIn.type = zp.st.vedi ? 'text' : 'password';
          vedi.setAttribute('aria-pressed', String(zp.st.vedi));
          vedi.lastChild.textContent = zp.st.vedi ? 'Nascondi' : 'Mostra';
        },
      },
      ic('eye', 15),
      h('span', {}, zp.st.vedi ? 'Nascondi' : 'Mostra'),
    );
    const genera = h(
      'button',
      {
        type: 'button',
        class: 'btn sm ghost',
        onclick: () => {
          zp.st.pw = nuovaPassword();
          pwIn.value = zp.st.pw;
          zp.st.vedi = true;
          pwIn.type = 'text';
          vedi.setAttribute('aria-pressed', 'true');
          vedi.lastChild.textContent = 'Nascondi';
          avviso();
          aggiorna();
        },
      },
      ic('key', 15),
      'Genera',
    );
    const copia = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copiaPw() }, ic('copy', 15), 'Copia');
    const msg = h('div', { class: 'small zd-pwmsg', 'aria-live': 'polite' });
    const avviso = () => {
      const p = problemaPw();
      msg.className = 'small zd-pwmsg' + (p && zp.st.pw ? ' err' : '');
      msg.textContent =
        zp.st.pw && p ? p : zp.st.pw && zp.st.pw.length < 8 ? 'Password corta: con almeno 8 caratteri è molto più difficile da indovinare.' : '';
    };
    avviso();
    const tipo = seg(
      [
        ['aes', 'AES-256 (consigliata)'],
        ['compatibile', 'Compatibile'],
      ],
      zp.st.tipoP,
      v => {
        zp.st.tipoP = v;
        zp.salvaPref();
        disegnaLatoDividi();
        aggiorna();
      },
    );
    const spiega =
      zp.st.tipoP === 'aes'
        ? 'Protezione forte. Si apre con 7-Zip, WinRAR, WinZip, Keka (Mac) o con file360 («Estrai i file»). Esplora file di Windows e Utility Archivio del Mac non la aprono.'
        : 'Si apre con un doppio clic su Windows e Mac, ma la protezione è debole: ferma i curiosi, non chi vuole davvero leggere i file. Per dati personali o riservati scegli AES-256.';
    return h(
      'div',
      { class: 'sec zd-prot' },
      h('div', { class: 'sec-t' }, 'Password'),
      checkbox(
        'Proteggi con una password',
        zp.st.prot,
        v => {
          zp.st.prot = v;
          disegnaLatoDividi();
          aggiorna();
          if (v) setTimeout(() => zp.lato.querySelector('.zd-pw')?.focus(), 30);
        },
        crea
          ? 'Chi riceve lo ZIP vede i nomi dei file, ma per aprirli serve la password.'
          : 'Si applica ai file dell’archivio; chi riceve vede i nomi, ma per aprirli serve la password.',
      ),
      zp.st.prot
        ? h(
            'div',
            { class: 'zd-pwbox' },
            h('div', { class: 'zd-pwrow' }, pwIn, vedi),
            h('div', { class: 'row zd-pwact' }, genera, copia),
            msg,
            tipo,
            // la scelta e le sue conseguenze restano sempre in vista (non sono un aiuto facoltativo)
            h('div', { class: 'hint small zd-spiega' + (zp.st.tipoP === 'compatibile' ? ' warn' : '') }, spiega),
            h(
              'div',
              { class: 'muted small' },
              'Comunica la password per un’altra strada (telefono, messaggio), non nella stessa email dello ZIP. file360 non la salva da nessuna parte: annotala.',
            ),
            gia && !crea
              ? h(
                  'div',
                  { class: 'hint small zd-nota' },
                  `${plural(gia, 'file era già protetto', 'file erano già protetti')}: ${gia === 1 ? 'resta' : 'restano'} con la password di prima.`,
                )
              : null,
          )
        : null,
    );
  }
  function nuovaPassword() {
    const A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789',
      out = [];
    while (out.length < 16) {
      const b = crypto.getRandomValues(new Uint8Array(32));
      for (const x of b) if (x < 248 && out.length < 16) out.push(A[x % A.length]);
    }
    return out.join('').replace(/(.{4})(?=.)/g, '$1-');
  }
  async function copiaPw() {
    try {
      await navigator.clipboard.writeText(zp.st.pw);
      toast('Password copiata');
    } catch {
      toast('Non riesco a copiare: selezionala e copiala a mano', 'error');
    }
  }
  // file che da soli superano il peso (con la loro cartella): per l'avviso e la casella dei PDF
  const grandi = L => {
    if (modo() !== 'peso') return [];
    const P = zp.Z.piano(zp.Z.proteggi(L.arch, cif()), { modo: 'peso', limite: limite() });
    return P.fuori;
  };

  /* ---------- anteprima: quali file in quale ZIP ---------- */
  function nomiDi(L, n) {
    const base = zp.st.azione === 'crea' ? zp.st.nome || L.base : L.base;
    return i => (n === 1 ? `${base}.zip` : zp.Z.nomeParte(base, i, n));
  }
  function aggiorna() {
    if (zp.st.azione === 'estrai') return;
    const blocchi = [];
    let nTot = 0,
      errore = problemaPw();
    if (modo() === 'peso' && !(zp.st.mb >= 0.05)) errore = 'Scrivi un peso di almeno 0,05 MB.';
    if (zp.st.azione === 'crea' && !zp.st.nome) errore = 'Scrivi il nome dello ZIP.';
    for (const L of zp.lavori) {
      const voci = L.arch.voci,
        fileV = voci.filter(v => !v.dir),
        pesoIn = L.tipo === 'zip' ? L.arch.size : L.peso;
      const compresso = voci.reduce((a, v) => a + v.csize, 0);
      const testa = h(
        'div',
        { class: 'zd-src' },
        h('span', { class: 'zd-src-ic', 'aria-hidden': 'true' }, ic(L.tipo === 'zip' ? 'zip' : L.cartella ? 'folder' : 'layers', 22)),
        h(
          'div',
          {},
          h('b', {}, L.tipo === 'zip' ? L.file.name : L.cartella ? `Cartella «${L.base}»` : plural(L.nFile, 'file', 'file')),
          h(
            'span',
            { class: 'muted small' },
            [
              zp.peso(pesoIn),
              plural(fileV.length, 'file', 'file'),
              voci.length - fileV.length ? plural(voci.length - fileV.length, 'cartella', 'cartelle') : null,
              L.tipo === 'file'
                ? `compressi ${zp.peso(compresso)}${pesoIn > 0 && compresso < pesoIn * 0.97 ? ` (−${Math.round((1 - compresso / pesoIn) * 100)}%)` : ''}`
                : null,
              cifratiIn(L).length ? 'con password' : null,
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
      );
      if (errore) {
        blocchi.push(h('div', { class: 'zd-blocco' }, testa));
        continue;
      }
      const A = zp.Z.proteggi(L.arch, cif()),
        P = zp.Z.piano(A, opzioni());
      L.anteprima = P;
      nTot += P.parti.length;
      const G = new Set(P.fuori),
        nomeI = nomiDi(L, P.parti.length);
      const righe = P.parti.map((q, i) => {
        const big = q.voci.filter(v => G.has(v)),
          soloFile = q.voci.filter(v => !v.dir);
        const sotto = big.map(v => {
          const cmp = v.method === 0 && !v.cifrato,
            pdf = /\.pdf$/i.test(v.nome) && !v.cifrato && zp.st.dividiPdf;
          return h(
            'div',
            { class: 'zd-warn small' },
            ic('alert', 14),
            `«${v.nome.split('/').pop()}» (${zp.peso(v.csize)}) da solo supera ${zp.num(zp.st.mb)} MB: ` +
              (cmp
                ? 'è salvato senza compressione, provo a comprimerlo' + (pdf ? ' (o lo divido in più PDF)' : '') + '.'
                : pdf
                  ? `lo divido in circa ${Math.ceil(v.csize / (limite() * 0.95))} PDF.`
                  : 'resta intero, in uno ZIP più pesante del limite.'),
          );
        });
        const elenco = h(
          'ul',
          { class: 'zd-elenco small' },
          ...soloFile.slice(0, 8).map(v => h('li', {}, v.nome)),
          soloFile.length > 8 ? h('li', { class: 'muted' }, `e altri ${zp.num(soloFile.length - 8)}`) : null,
        );
        const frac = modo() === 'peso' ? Math.min(1, q.size / limite()) : q.size / Math.max(...P.parti.map(x => x.size));
        return h(
          'details',
          { class: 'zd-parte' + (q.oltre ? ' oltre' : ''), open: P.parti.length === 1 },
          h(
            'summary',
            {},
            h('span', { class: 'zd-num' }, String(i + 1)),
            h(
              'span',
              { class: 'zd-pt' },
              h('b', {}, nomeI(i + 1)),
              h(
                'span',
                { class: 'muted small' },
                `${zp.peso(q.size)} · ${plural(q.nFile, 'file', 'file')}${zp.st.prot && cif() ? ' · con password' : ''}${q.oltre ? ' · oltre il limite' : ''}`,
              ),
            ),
            h('span', { class: 'zd-bar', 'aria-hidden': 'true' }, h('i', { style: { width: (frac * 100).toFixed(1) + '%' } })),
          ),
          ...sotto,
          elenco,
        );
      });
      const unica = zp.st.azione === 'dividi' && P.parti.length === 1 && !P.fuori.length;
      blocchi.push(
        h(
          'div',
          { class: 'zd-blocco' },
          testa,
          unica
            ? h(
                'div',
                { class: 'hint ok' },
                modo() === 'peso'
                  ? `Pesa già meno di ${zp.num(zp.st.mb)} MB: sta in uno ZIP solo, non c’è niente da dividere.`
                  : 'Con un solo file dentro non si può dividere in più ZIP.',
              )
            : h('div', { class: 'zd-parti' }, ...righe),
        ),
      );
    }
    const titolo =
      zp.st.azione === 'crea' ? 'Crea ZIP' : zp.lavori.length > 1 ? `Dividi ${zp.lavori.length} archivi ZIP` : `Dividi «${zp.lavori[0].file.name}»`;
    zp.main.replaceChildren(
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, titolo),
        h('span', { class: 'muted small' }, 'Apri uno ZIP per vedere i file che contiene'),
      ),
      h('div', { class: 'zd-scroll' }, ...blocchi),
    );
    const daFare = zp.lavori.filter(L => L.anteprima && !(zp.st.azione === 'dividi' && L.anteprima.parti.length === 1 && !L.anteprima.fuori.length));
    zp.runBtn.disabled = !!errore || !daFare.length;
    zp.runBtn.replaceChildren(ic('zip', 18), zp.st.azione === 'dividi' ? 'Dividi ZIP' : nTot > 1 ? `Crea ${zp.num(nTot)} ZIP` : 'Crea lo ZIP');
    zp.riass.hidden = false;
    zp.riass.className = 'hint zd-riass' + (errore ? ' warn' : '');
    zp.riass.textContent =
      errore ||
      (!daFare.length
        ? 'Niente da dividere con queste impostazioni.'
        : nTot === 1
          ? 'Verrà creato 1 ZIP, controllato prima di consegnartelo.'
          : `Verranno creati circa ${zp.num(nTot)} ZIP, controllati uno per uno.`);
  }

  function avvia() {
    if (zp.st.azione === 'estrai') zp.Estrai.avvia();
    else esegui();
  }

  /* ---------- creare o dividere davvero: file troppo grandi, ZIP, password, controllo di ognuno ---------- */
  async function esegui() {
    const risultati = [],
      C = cif();
    const fatto = await withBusy(
      zp.st.azione === 'crea' ? 'Creazione dello ZIP…' : 'Divisione in corso…',
      async () => {
        const daFare = zp.lavori.filter(L => !(zp.st.azione === 'dividi' && L.anteprima?.parti.length === 1 && !L.anteprima.fuori.length));
        for (const [k, L] of daFare.entries()) {
          const quota = f => (k + f) / daFare.length;
          let arch = L.arch,
            esiti = [];
          if (modo() === 'peso') {
            Busy.set?.(quota(0), 'Controllo i file più grandi…');
            ({ arch, esiti } = await zp.Z.sistemaGrandi(L.arch, {
              limite: limite(),
              dividiPdf: zp.st.dividiPdf,
              annullato: zp.annullato,
              oltre: C ? zp.Z.OLTRE[C.tipo] : 0,
              onProg: (f, n) => Busy.set?.(quota(f * 0.3), `Sistemo «${n.split('/').pop()}»…`),
            }));
          }
          if (zp.annullato()) return null;
          const A = zp.Z.proteggi(arch, C),
            P = zp.Z.piano(A, opzioni()),
            n = P.parti.length,
            parti = [],
            nomeI = nomiDi(L, n);
          for (const [i, q] of P.parti.entries()) {
            const msg = n > 1 ? `ZIP ${i + 1} di ${n}` : 'lo ZIP';
            Busy.set?.(quota(0.3 + (0.7 * i) / n), C ? `Proteggo con la password ${msg}…` : `Scrivo ${msg}…`);
            const blob = await zp.Z.scrivi(q.voci, A.commento, P.z64, {
              annullato: zp.annullato,
              onProg: f => Busy.set?.(quota(0.3 + (0.7 * (i + f * 0.5)) / n), `Proteggo con la password ${msg}…`),
            });
            if (blob.size !== q.size) console.warn('zip: peso previsto', q.size, 'reale', blob.size);
            Busy.set?.(quota(0.3 + (0.7 * (i + 0.5)) / n), `Controllo ${msg}…`);
            const ver = await zp.Z.verifica(blob, {
              annullato: zp.annullato,
              password: C?.password || '',
              nostri: q.voci.map(v => !!v._cif),
              onProg: f => Busy.set?.(quota(0.3 + (0.7 * (i + 0.5 + f * 0.5)) / n), `Controllo ${msg}…`),
            });
            parti.push({ nome: nomeI(i + 1), blob, nFile: q.nFile, oltre: modo() === 'peso' && blob.size > limite(), ver });
          }
          risultati.push({ L, parti, esiti });
        }
        return true;
      },
      { cancellable: true },
    );
    if (fatto) mostraRisultato(risultati, C);
  }

  function mostraRisultato(risultati, C) {
    const tutte = risultati.flatMap(r => r.parti);
    const errori = tutte.flatMap(p => p.ver.errori.map(n => `${p.nome}: ${n}`));
    const controllati = tutte.reduce((a, p) => a + p.ver.controllati, 0),
      cifrati = tutte.reduce((a, p) => a + p.ver.cifrati, 0),
      altri = tutte.reduce((a, p) => a + p.ver.altri, 0);
    const scarica = p => download(p.blob, p.nome, 'application/zip');
    const tutteBtn = h(
      'button',
      {
        class: 'btn primary big',
        onclick: async e => {
          const b = e.currentTarget;
          b.disabled = true;
          for (const p of tutte) {
            scarica(p);
            await new Promise(r => setTimeout(r, 450));
          }
          b.disabled = false;
          toast(tutte.length > 1 ? 'Se il browser chiede di scaricare più file, rispondi «Consenti»' : 'Scaricato');
        },
      },
      ic('download', 18),
      tutte.length > 1 ? `Scarica tutti (${tutte.length})` : 'Scarica lo ZIP',
    );
    const cartellaBtn =
      typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT && tutte.length > 1
        ? h(
            'button',
            {
              class: 'btn big',
              onclick: async () => {
                let dir;
                try {
                  dir = await window.showDirectoryPicker({ id: 'file360-zip', mode: 'readwrite' });
                } catch (e) {
                  if (e?.name !== 'AbortError') toast('Non riesco ad aprire la cartella: ' + (e?.message || 'il browser non lo permette'), 'error');
                  return;
                }
                const ok = await withBusy('Salvataggio nella cartella…', async () => {
                  for (const [i, p] of tutte.entries()) {
                    Busy.set?.(i / tutte.length, p.nome);
                    const fh = await dir.getFileHandle(p.nome, { create: true });
                    const w = await fh.createWritable();
                    await p.blob.stream().pipeTo(w);
                  }
                  return true;
                });
                if (ok) toast(`${plural(tutte.length, 'ZIP salvato', 'ZIP salvati')} nella cartella «${dir.name}»`);
              },
            },
            ic('folder', 18),
            'Salva in una cartella',
          )
        : null;
    const condividi =
      canShareFiles() && tutte.reduce((a, p) => a + p.blob.size, 0) < 200 * zp.MB
        ? h(
            'button',
            {
              class: 'btn big',
              onclick: async () => {
                try {
                  await navigator.share({ files: tutte.map(p => new File([p.blob], p.nome, { type: 'application/zip' })) });
                } catch (e) {
                  if (e?.name !== 'AbortError') toast('Condivisione non riuscita', 'error');
                }
              },
            },
            ic('share', 18),
            'Condividi',
          )
        : null;
    const note = [];
    for (const r of risultati)
      for (const e of r.esiti) {
        const nome = e.voce.nome.split('/').pop();
        if (e.come === 'ricompresso')
          note.push(`«${nome}» era salvato senza compressione: compresso, ora pesa ${zp.peso(e.nuove[0].csize)} (prima ${zp.peso(e.voce.csize)}).`);
        else if (e.come === 'pdf')
          note.push(
            `«${nome}» (${zp.peso(e.voce.csize)}) è diviso in ${e.nuove.length} PDF di pagine consecutive: ${e.nuove.map(v => `pagine ${v.daPdf.da}–${v.daPdf.a}`).join(', ')}.`,
          );
        else note.push(`«${nome}» (${zp.peso(e.voce.csize)}) da solo supera ${zp.num(zp.st.mb)} MB: è intero in uno ZIP più pesante del limite.`);
      }
    const esitoTesto = errori.length
      ? `Attenzione: ${plural(errori.length, 'file non torna', 'file non tornano')} uguale all’originale. Non usare questi ZIP: ${errori.slice(0, 3).join('; ')}${errori.length > 3 ? '…' : ''}`
      : `Controllati: ${plural(controllati, 'file si apre ed è identico', 'file si aprono e sono identici')} all’originale` +
        (C ? ', con la password' : '') +
        (cifrati ? `; ${plural(cifrati, 'file con password copiato', 'file con password copiati')} così com’è (si apre con la password di prima)` : '') +
        (altri ? `; ${plural(altri, 'file', 'file')} con una compressione rara copiati così come sono` : '') +
        '.';
    const pwBox = C
      ? (() => {
          const val = h('code', { class: 'zd-pwval' }, '•'.repeat(Math.min(16, C.password.length)));
          let vis = false;
          return h(
            'div',
            { class: 'hint zd-pwres' },
            ic('key', 16),
            h(
              'div',
              {},
              h('b', {}, C.tipo === 'aes' ? 'Protetti con password (AES-256)' : 'Protetti con password (compatibile)'),
              h(
                'div',
                { class: 'zd-pwriga' },
                val,
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm ghost',
                    onclick: e => {
                      vis = !vis;
                      val.textContent = vis ? C.password : '•'.repeat(Math.min(16, C.password.length));
                      e.currentTarget.lastChild.textContent = vis ? 'Nascondi' : 'Mostra';
                    },
                  },
                  ic('eye', 14),
                  h('span', {}, 'Mostra'),
                ),
                h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copiaPw() }, ic('copy', 14), 'Copia'),
              ),
              h(
                'div',
                { class: 'small' },
                C.tipo === 'aes'
                  ? 'Chi riceve li apre con 7-Zip, WinRAR, WinZip, Keka o con file360. Invia la password per un’altra strada.'
                  : 'Chi riceve li apre con un doppio clic su Windows e Mac. Invia la password per un’altra strada.',
              ),
            ),
          );
        })()
      : null;
    const blocchi = risultati.map(r =>
      h(
        'div',
        { class: 'zd-blocco' },
        risultati.length > 1 ? h('div', { class: 'sec-t' }, r.L.file?.name || r.L.base) : null,
        h(
          'div',
          { class: 'res-list zd-res' },
          ...r.parti.map(p =>
            h(
              'div',
              { class: 'res-row' + (p.oltre ? ' zd-oltre' : '') },
              h('span', { class: 'muted' }, ic('zip', 22)),
              h(
                'div',
                { class: 'rn' },
                h('b', { title: p.nome }, p.nome),
                h('span', { class: 'muted small' }, `${zp.peso(p.blob.size)} · ${plural(p.nFile, 'file', 'file')}${p.oltre ? ' · oltre il limite' : ''}`),
              ),
              h('button', { class: 'btn sm res-dl', onclick: () => scarica(p) }, ic('download', 16), 'Scarica'),
            ),
          ),
        ),
      ),
    );
    zp.main.replaceChildren(
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, tutte.length === 1 ? 'Lo ZIP è pronto' : `${tutte.length} ZIP pronti`),
        h('button', { class: 'btn sm ghost', onclick: () => disegna() }, ic('undo', 15), 'Cambia impostazioni'),
      ),
      h(
        'div',
        { class: 'zd-scroll' },
        h('div', { class: 'hint zd-ver ' + (errori.length ? 'err' : 'ok') }, ic(errori.length ? 'alert' : 'shield', 16), h('span', {}, esitoTesto)),
        pwBox,
        ...note.map(t => h('div', { class: 'hint zd-nota' }, t)),
        h('div', { class: 'res-cta' + (cartellaBtn || condividi ? ' two' : '') }, tutteBtn, cartellaBtn || condividi),
        ...blocchi,
        h('p', { class: 'muted small zd-priv' }, ic('shield', 13), ' Tutto è avvenuto sul tuo dispositivo: nessun file è stato caricato online.'),
      ),
    );
    zp.riass.hidden = true;
    if (!errori.length) toast(tutte.length === 1 ? 'ZIP pronto e controllato' : `${tutte.length} ZIP pronti e controllati`);
  }

  Object.assign(zp, { cifratiIn, disegna, sezioneAzione, avvia });
}
