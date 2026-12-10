import { checkbox, download, fmtSize, modal, plural, seg, toast } from './app/00-avvio.js';
import { handoff } from './app/01-motore-testo-pdf.js';
import { Flow, Preview } from './app/15-anteprima-documento-attivo-progetti.js';
import { workspace } from './app/attrezzi-pdf.js';
import { codedError } from './app/errori.js';
import { IS_ARTIFACT, h, ic } from './app/fondamenta.js';
import { Busy, withBusy } from './app/lavori.js';
import { canShareFiles } from './app/risultato.js';
import { TOOLS } from './app/strumenti-elenco.js';
import { ZipCifra } from './zipcifra.js';
import { ZipDivisa } from './zipdivisa.js';
/* =====================================================================
   Lo strumento «ZIP: crea, dividi, estrai»
   - file sciolti o una cartella → un solo ZIP, o più ZIP sotto un peso, o in N parti («Crea ZIP»);
   - uno ZIP → più ZIP, ognuno apribile da solo («Dividi ZIP»), oppure si sfoglia e si estraggono i file
     («Estrai i file»), anche quelli con password che Windows e Mac non aprono (AES);
   - password facoltativa sugli ZIP creati o divisi: AES-256 o «compatibile».
   La password non si salva da nessuna parte: resta in memoria finché la pagina è aperta.
   ===================================================================== */
export async function startDividiZip(stage, files = []) {
  const Z = ZipDivisa,
    KEY = 'file360.zip',
    MB = 1e6;
  let pref = {};
  try {
    pref = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {}
  const isZip = f => /\.zip$/i.test(f.name || '') || /^application\/(x-)?zip(-compressed)?$/i.test(f.type || '');
  const soloZip = files.length > 0 && files.every(isZip);
  const st = {
    azione: 'crea',
    modoC: ['uno', 'peso', 'parti'].includes(pref.modoC) ? pref.modoC : 'uno',
    modoD: pref.modoD === 'parti' ? 'parti' : 'peso',
    mb: pref.mb > 0 ? pref.mb : 30,
    partiC: 2,
    partiD: 3,
    dividiPdf: pref.dividiPdf !== false,
    prot: false,
    pw: '',
    vedi: false,
    tipoP: pref.tipoP === 'compatibile' ? 'compatibile' : 'aes',
    sistema: pref.sistema !== false,
    nome: '',
    pwE: '',
    pwOk: null,
  };
  const salvaPref = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ modoC: st.modoC, modoD: st.modoD, mb: st.mb, dividiPdf: st.dividiPdf, tipoP: st.tipoP, sistema: st.sistema }));
    } catch {}
  };
  const mb = b => (b / MB).toLocaleString('it-IT', { maximumFractionDigits: b < 10 * MB ? 1 : 0 }) + ' MB';
  const peso = b => (b < MB ? fmtSize(b) : mb(b));
  const num = n => n.toLocaleString('it-IT');
  const stem = n =>
    String(n || '')
      .replace(/\.zip$/i, '')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim() || 'Archivio';
  const nomeFile = n =>
    String(n || '')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\.zip$/i, '')
      .trim();
  const annullato = () => !!Busy.cancelled;
  const MIME = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    txt: 'text/plain',
    csv: 'text/csv',
    xml: 'application/xml',
    json: 'application/json',
    html: 'text/html',
    zip: 'application/zip',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    p7m: 'application/pkcs7-mime',
  };
  const mimeDi = n => MIME[(String(n).match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase()] || 'application/octet-stream';

  /* ---------- lettura: gli ZIP si leggono (solo l'indice), i file sciolti si comprimono ---------- */
  const lavori = [];
  Busy.show(soloZip ? (files.length > 1 ? 'Lettura degli archivi…' : 'Lettura dell’archivio…') : 'Preparo i file…', { cancellable: true });
  try {
    if (soloZip) {
      for (const [i, f] of files.entries()) {
        Busy.set(i / files.length, f.name);
        let arch;
        try {
          arch = await Z.leggi(f, { onProg: p => Busy.set((i + p) / files.length, f.name) });
        } catch (e) {
          throw Object.assign(codedError(`«${f.name}»: ${e.message}.`, 'INVALID'), { file: f });
        }
        lavori.push({ tipo: 'zip', file: f, base: stem(f.name), arch });
      }
    } else {
      const rel = f => f._rel || f.webkitRelativePath || f.name;
      const radici = new Set(files.map(f => rel(f).split('/')[0]));
      const cartella = radici.size === 1 && files.some(f => /\//.test(rel(f)));
      const base = cartella ? stem([...radici][0]) : files.length === 1 ? stem(files[0].name.replace(/\.[^.]+$/, '')) : 'Archivio';
      const arch = await Z.daFile(files, { percorso: rel, annullato, escludiSistema: st.sistema, onProg: (p, n) => Busy.set(p, n.split('/').pop()) });
      lavori.push({ tipo: 'file', base, cartella, arch, nFile: files.length - arch.esclusi.length, peso: files.reduce((a, f) => a + f.size, 0) });
      st.nome = base;
    }
  } catch (e) {
    if (annullato() || e?.codice === 'annullato') throw Object.assign(new Error('annullato'), { name: 'AbortError' });
    throw e;
  } finally {
    Busy.hide();
  }

  // con soli ZIP: dividere quelli più pesanti del limite, altrimenti sfogliarli
  if (soloZip) st.azione = lavori.some(L => L.arch.size > st.mb * MB) ? 'dividi' : 'estrai';
  const cifratiIn = L => L.arch.voci.filter(Z.serveP);
  const conPassword = () => lavori.some(L => cifratiIn(L).length);

  /* ---------- schermata ---------- */
  const main = h('div', { class: 'ws-main zd-main' });
  const lato = h('div', { class: 'zd-lato' }),
    riass = h('div', { class: 'hint zd-riass', 'aria-live': 'polite' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: () => avvia() });
  const limite = () => Math.round(st.mb * MB);
  const modo = () => (st.azione === 'crea' ? st.modoC : st.modoD);
  const opzioni = () =>
    modo() === 'peso' ? { modo: 'peso', limite: limite() } : { modo: 'parti', parti: modo() === 'uno' ? 1 : st.azione === 'crea' ? st.partiC : st.partiD };
  // la password scelta, se è valida (altrimenti il motivo)
  const problemaPw = () =>
    !st.prot
      ? ''
      : !st.pw
        ? 'Scrivi la password, o togli «Proteggi con una password».'
        : !ZipCifra.passwordValida(st.pw)
          ? 'Nella password usa lettere senza accenti, numeri e simboli comuni: le lettere accentate non si leggono allo stesso modo in tutti i programmi.'
          : '';
  const cif = () => (st.prot && !problemaPw() ? { tipo: st.tipoP, password: st.pw } : null);

  function disegna() {
    runBtn.hidden = false;
    if (st.azione === 'estrai') {
      disegnaLatoEstrai();
      Estrai.disegna();
      return;
    }
    disegnaLatoDividi();
    aggiorna();
  }

  /* ---------- colonna laterale: Crea / Dividi ---------- */
  function disegnaLatoDividi() {
    const crea = st.azione === 'crea';
    const sezAzione = soloZip ? sezioneAzione() : null;
    const nomeIn = crea
      ? h('input', {
          class: 'input',
          value: st.nome,
          maxlength: '120',
          'aria-label': 'Nome dello ZIP',
          oninput: () => {
            st.nome = nomeFile(nomeIn.value);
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
      value: String(st.mb),
      'aria-label': 'Peso massimo di ogni ZIP, in MB',
      oninput: () => {
        const v = parseFloat(String(inMb.value).replace(',', '.'));
        if (v > 0) {
          st.mb = v;
          salvaPref();
          aggiorna();
          chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', +c.dataset.v === st.mb));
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
            class: 'chip' + (v === st.mb ? ' on' : ''),
            'data-v': String(v),
            onclick: () => {
              st.mb = v;
              salvaPref();
              disegnaLatoDividi();
              aggiorna();
            },
          },
          v + ' MB',
        ),
      ),
    );
    const nParti = crea ? st.partiC : st.partiD;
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
          if (crea) st.partiC = v;
          else st.partiD = v;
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
    const pdfGrandi = modo() === 'peso' && lavori.some(L => grandi(L).some(v => /\.pdf$/i.test(v.nome) && !v.cifrato));
    const sezDiv = h(
      'div',
      { class: 'sec zd-opts' },
      h('div', { class: 'sec-t' }, crea ? 'Quanti ZIP' : 'Come dividere'),
      seg(modi, modo(), v => {
        if (crea) st.modoC = v;
        else st.modoD = v;
        salvaPref();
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
            st.dividiPdf,
            v => {
              st.dividiPdf = v;
              salvaPref();
              aggiorna();
            },
            'Un PDF che da solo supera il peso diventa più PDF di pagine consecutive, ognuno sotto il limite.',
          )
        : null,
    );
    const esclusi = lavori[0]?.arch.esclusi || [];
    lato.replaceChildren(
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
        st.azione,
        v => {
          st.azione = v;
          disegna();
        },
      ),
    );
  }
  function sezionePassword() {
    const crea = st.azione === 'crea';
    const gia = lavori.reduce((a, L) => a + cifratiIn(L).length, 0);
    const pwIn = h('input', {
      class: 'input zd-pw',
      type: st.vedi ? 'text' : 'password',
      value: st.pw,
      autocomplete: 'new-password',
      spellcheck: 'false',
      'aria-label': 'Password',
      placeholder: 'Scrivi una password',
      oninput: () => {
        st.pw = pwIn.value;
        avviso();
        aggiorna();
      },
    });
    const vedi = h(
      'button',
      {
        type: 'button',
        class: 'btn sm ghost',
        'aria-pressed': String(st.vedi),
        onclick: () => {
          st.vedi = !st.vedi;
          pwIn.type = st.vedi ? 'text' : 'password';
          vedi.setAttribute('aria-pressed', String(st.vedi));
          vedi.lastChild.textContent = st.vedi ? 'Nascondi' : 'Mostra';
        },
      },
      ic('eye', 15),
      h('span', {}, st.vedi ? 'Nascondi' : 'Mostra'),
    );
    const genera = h(
      'button',
      {
        type: 'button',
        class: 'btn sm ghost',
        onclick: () => {
          st.pw = nuovaPassword();
          pwIn.value = st.pw;
          st.vedi = true;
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
      msg.className = 'small zd-pwmsg' + (p && st.pw ? ' err' : '');
      msg.textContent = st.pw && p ? p : st.pw && st.pw.length < 8 ? 'Password corta: con almeno 8 caratteri è molto più difficile da indovinare.' : '';
    };
    avviso();
    const tipo = seg(
      [
        ['aes', 'AES-256 (consigliata)'],
        ['compatibile', 'Compatibile'],
      ],
      st.tipoP,
      v => {
        st.tipoP = v;
        salvaPref();
        disegnaLatoDividi();
        aggiorna();
      },
    );
    const spiega =
      st.tipoP === 'aes'
        ? 'Protezione forte. Si apre con 7-Zip, WinRAR, WinZip, Keka (Mac) o con file360 («Estrai i file»). Esplora file di Windows e Utility Archivio del Mac non la aprono.'
        : 'Si apre con un doppio clic su Windows e Mac, ma la protezione è debole: ferma i curiosi, non chi vuole davvero leggere i file. Per dati personali o riservati scegli AES-256.';
    return h(
      'div',
      { class: 'sec zd-prot' },
      h('div', { class: 'sec-t' }, 'Password'),
      checkbox(
        'Proteggi con una password',
        st.prot,
        v => {
          st.prot = v;
          disegnaLatoDividi();
          aggiorna();
          if (v) setTimeout(() => lato.querySelector('.zd-pw')?.focus(), 30);
        },
        crea
          ? 'Chi riceve lo ZIP vede i nomi dei file, ma per aprirli serve la password.'
          : 'Si applica ai file dell’archivio; chi riceve vede i nomi, ma per aprirli serve la password.',
      ),
      st.prot
        ? h(
            'div',
            { class: 'zd-pwbox' },
            h('div', { class: 'zd-pwrow' }, pwIn, vedi),
            h('div', { class: 'row zd-pwact' }, genera, copia),
            msg,
            tipo,
            // la scelta e le sue conseguenze restano sempre in vista (non sono un aiuto facoltativo)
            h('div', { class: 'hint small zd-spiega' + (st.tipoP === 'compatibile' ? ' warn' : '') }, spiega),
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
      await navigator.clipboard.writeText(st.pw);
      toast('Password copiata');
    } catch {
      toast('Non riesco a copiare: selezionala e copiala a mano', 'error');
    }
  }
  // file che da soli superano il peso (con la loro cartella): per l'avviso e la casella dei PDF
  const grandi = L => {
    if (modo() !== 'peso') return [];
    const P = Z.piano(Z.proteggi(L.arch, cif()), { modo: 'peso', limite: limite() });
    return P.fuori;
  };

  /* ---------- anteprima: quali file in quale ZIP ---------- */
  function nomiDi(L, n) {
    const base = st.azione === 'crea' ? st.nome || L.base : L.base;
    return i => (n === 1 ? `${base}.zip` : Z.nomeParte(base, i, n));
  }
  function aggiorna() {
    if (st.azione === 'estrai') return;
    const blocchi = [];
    let nTot = 0,
      errore = problemaPw();
    if (modo() === 'peso' && !(st.mb >= 0.05)) errore = 'Scrivi un peso di almeno 0,05 MB.';
    if (st.azione === 'crea' && !st.nome) errore = 'Scrivi il nome dello ZIP.';
    for (const L of lavori) {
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
              peso(pesoIn),
              plural(fileV.length, 'file', 'file'),
              voci.length - fileV.length ? plural(voci.length - fileV.length, 'cartella', 'cartelle') : null,
              L.tipo === 'file'
                ? `compressi ${peso(compresso)}${pesoIn > 0 && compresso < pesoIn * 0.97 ? ` (−${Math.round((1 - compresso / pesoIn) * 100)}%)` : ''}`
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
      const A = Z.proteggi(L.arch, cif()),
        P = Z.piano(A, opzioni());
      L.anteprima = P;
      nTot += P.parti.length;
      const G = new Set(P.fuori),
        nomeI = nomiDi(L, P.parti.length);
      const righe = P.parti.map((q, i) => {
        const big = q.voci.filter(v => G.has(v)),
          soloFile = q.voci.filter(v => !v.dir);
        const sotto = big.map(v => {
          const cmp = v.method === 0 && !v.cifrato,
            pdf = /\.pdf$/i.test(v.nome) && !v.cifrato && st.dividiPdf;
          return h(
            'div',
            { class: 'zd-warn small' },
            ic('alert', 14),
            `«${v.nome.split('/').pop()}» (${peso(v.csize)}) da solo supera ${num(st.mb)} MB: ` +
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
          soloFile.length > 8 ? h('li', { class: 'muted' }, `e altri ${num(soloFile.length - 8)}`) : null,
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
                `${peso(q.size)} · ${plural(q.nFile, 'file', 'file')}${st.prot && cif() ? ' · con password' : ''}${q.oltre ? ' · oltre il limite' : ''}`,
              ),
            ),
            h('span', { class: 'zd-bar', 'aria-hidden': 'true' }, h('i', { style: { width: (frac * 100).toFixed(1) + '%' } })),
          ),
          ...sotto,
          elenco,
        );
      });
      const unica = st.azione === 'dividi' && P.parti.length === 1 && !P.fuori.length;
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
                  ? `Pesa già meno di ${num(st.mb)} MB: sta in uno ZIP solo, non c’è niente da dividere.`
                  : 'Con un solo file dentro non si può dividere in più ZIP.',
              )
            : h('div', { class: 'zd-parti' }, ...righe),
        ),
      );
    }
    const titolo = st.azione === 'crea' ? 'Crea ZIP' : lavori.length > 1 ? `Dividi ${lavori.length} archivi ZIP` : `Dividi «${lavori[0].file.name}»`;
    main.replaceChildren(
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, titolo),
        h('span', { class: 'muted small' }, 'Apri uno ZIP per vedere i file che contiene'),
      ),
      h('div', { class: 'zd-scroll' }, ...blocchi),
    );
    const daFare = lavori.filter(L => L.anteprima && !(st.azione === 'dividi' && L.anteprima.parti.length === 1 && !L.anteprima.fuori.length));
    runBtn.disabled = !!errore || !daFare.length;
    runBtn.replaceChildren(ic('zip', 18), st.azione === 'dividi' ? 'Dividi ZIP' : nTot > 1 ? `Crea ${num(nTot)} ZIP` : 'Crea lo ZIP');
    riass.hidden = false;
    riass.className = 'hint zd-riass' + (errore ? ' warn' : '');
    riass.textContent =
      errore ||
      (!daFare.length
        ? 'Niente da dividere con queste impostazioni.'
        : nTot === 1
          ? 'Verrà creato 1 ZIP, controllato prima di consegnartelo.'
          : `Verranno creati circa ${num(nTot)} ZIP, controllati uno per uno.`);
  }

  function avvia() {
    if (st.azione === 'estrai') Estrai.avvia();
    else esegui();
  }

  /* ---------- creare o dividere davvero: file troppo grandi, ZIP, password, controllo di ognuno ---------- */
  async function esegui() {
    const risultati = [],
      C = cif();
    const fatto = await withBusy(
      st.azione === 'crea' ? 'Creazione dello ZIP…' : 'Divisione in corso…',
      async () => {
        const daFare = lavori.filter(L => !(st.azione === 'dividi' && L.anteprima?.parti.length === 1 && !L.anteprima.fuori.length));
        for (const [k, L] of daFare.entries()) {
          const quota = f => (k + f) / daFare.length;
          let arch = L.arch,
            esiti = [];
          if (modo() === 'peso') {
            Busy.set?.(quota(0), 'Controllo i file più grandi…');
            ({ arch, esiti } = await Z.sistemaGrandi(L.arch, {
              limite: limite(),
              dividiPdf: st.dividiPdf,
              annullato,
              oltre: C ? Z.OLTRE[C.tipo] : 0,
              onProg: (f, n) => Busy.set?.(quota(f * 0.3), `Sistemo «${n.split('/').pop()}»…`),
            }));
          }
          if (annullato()) return null;
          const A = Z.proteggi(arch, C),
            P = Z.piano(A, opzioni()),
            n = P.parti.length,
            parti = [],
            nomeI = nomiDi(L, n);
          for (const [i, q] of P.parti.entries()) {
            const msg = n > 1 ? `ZIP ${i + 1} di ${n}` : 'lo ZIP';
            Busy.set?.(quota(0.3 + (0.7 * i) / n), C ? `Proteggo con la password ${msg}…` : `Scrivo ${msg}…`);
            const blob = await Z.scrivi(q.voci, A.commento, P.z64, {
              annullato,
              onProg: f => Busy.set?.(quota(0.3 + (0.7 * (i + f * 0.5)) / n), `Proteggo con la password ${msg}…`),
            });
            if (blob.size !== q.size) console.warn('zip: peso previsto', q.size, 'reale', blob.size);
            Busy.set?.(quota(0.3 + (0.7 * (i + 0.5)) / n), `Controllo ${msg}…`);
            const ver = await Z.verifica(blob, {
              annullato,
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
      canShareFiles() && tutte.reduce((a, p) => a + p.blob.size, 0) < 200 * MB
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
          note.push(`«${nome}» era salvato senza compressione: compresso, ora pesa ${peso(e.nuove[0].csize)} (prima ${peso(e.voce.csize)}).`);
        else if (e.come === 'pdf')
          note.push(
            `«${nome}» (${peso(e.voce.csize)}) è diviso in ${e.nuove.length} PDF di pagine consecutive: ${e.nuove.map(v => `pagine ${v.daPdf.da}–${v.daPdf.a}`).join(', ')}.`,
          );
        else note.push(`«${nome}» (${peso(e.voce.csize)}) da solo supera ${num(st.mb)} MB: è intero in uno ZIP più pesante del limite.`);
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
                h('span', { class: 'muted small' }, `${peso(p.blob.size)} · ${plural(p.nFile, 'file', 'file')}${p.oltre ? ' · oltre il limite' : ''}`),
              ),
              h('button', { class: 'btn sm res-dl', onclick: () => scarica(p) }, ic('download', 16), 'Scarica'),
            ),
          ),
        ),
      ),
    );
    main.replaceChildren(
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
    riass.hidden = true;
    if (!errori.length) toast(tutte.length === 1 ? 'ZIP pronto e controllato' : `${tutte.length} ZIP pronti e controllati`);
  }

  /* =====================================================================
     Estrai i file: si sfoglia l'archivio come una cartella, si cerca, si sceglie, si estrae
     ===================================================================== */
  const Estrai = (() => {
    const E = { L: lavori.length === 1 ? lavori[0] : null, nodo: null, cerca: '', sel: new Set(), mostra: 300, esito: null, alberi: new Map() };
    const nomeOrd = (a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' });
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    function albero(L) {
      const k = L.arch;
      if (E.alberi.has(k) && E.alberi.get(k).sistema === st.sistema) return E.alberi.get(k).rad;
      const rad = { nome: L.file.name, cartelle: new Map(), file: [], n: 0, size: 0, padre: null, L };
      const nodo = parti => {
        let c = rad;
        for (const x of parti) {
          if (!c.cartelle.has(x)) c.cartelle.set(x, { nome: x, cartelle: new Map(), file: [], n: 0, size: 0, padre: c, L });
          c = c.cartelle.get(x);
        }
        return c;
      };
      for (const v of L.arch.voci) {
        if (st.sistema && Z.diSistema(v.nome)) continue;
        const parti = v.nome
          .replace(/\\/g, '/')
          .split('/')
          .filter(x => x && x !== '.' && x !== '..');
        if (v.dir) {
          if (parti.length) nodo(parti);
          continue;
        }
        const nome = parti.pop();
        if (!nome) continue;
        const c = nodo(parti);
        c.file.push(v);
        v._base = nome;
        for (let q = c; q; q = q.padre) {
          q.n++;
          q.size += v.usize;
        }
      }
      E.alberi.set(k, { sistema: st.sistema, rad });
      return rad;
    }
    function* tutti(n) {
      yield* n.file;
      for (const c of n.cartelle.values()) yield* tutti(c);
    }
    const radici = () => lavori.map(albero);
    const visibili = () => (E.L ? [...tutti(albero(E.L))] : radici().flatMap(r => [...tutti(r)]));
    const percorso = n => {
      const p = [];
      for (let q = n; q?.padre; q = q.padre) p.unshift(q.nome);
      return p.join('/');
    };

    // la password dell'archivio: si prova subito (sul primo file protetto) e si dice se è giusta
    let prova = 0;
    async function provaPw() {
      const mio = ++prova,
        v = lavori.flatMap(cifratiIn)[0];
      if (!v || !st.pwE) {
        st.pwOk = null;
        statoPw();
        return;
      }
      const ok = await Z.provaPassword(v, st.pwE);
      if (mio !== prova) return;
      st.pwOk = ok;
      statoPw();
    }
    let pwMsg = null;
    const statoPw = () => {
      if (!pwMsg) return;
      pwMsg.className = 'small zd-pwmsg' + (st.pwOk === false ? ' err' : st.pwOk ? ' ok' : '');
      pwMsg.replaceChildren(
        ...(st.pwOk === true
          ? [ic('check', 14), ' La password è giusta.']
          : st.pwOk === false
            ? ['La password non è giusta. Controlla maiuscole e minuscole.']
            : []),
      );
    };

    function disegnaLatoEstrai() {
      const n = lavori.flatMap(cifratiIn).length;
      let sezPw = null;
      if (n) {
        const pwIn = h('input', {
          class: 'input zd-pw',
          type: st.vedi ? 'text' : 'password',
          value: st.pwE,
          autocomplete: 'off',
          spellcheck: 'false',
          'aria-label': 'Password dell’archivio',
          placeholder: 'Password dell’archivio',
          oninput: () => {
            st.pwE = pwIn.value;
            st.pwOk = null;
            statoPw();
            clearTimeout(pwIn._t);
            pwIn._t = setTimeout(provaPw, 250);
          },
          onkeydown: e => {
            if (e.key === 'Enter') provaPw();
          },
        });
        const vedi = h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost',
            'aria-pressed': String(st.vedi),
            onclick: () => {
              st.vedi = !st.vedi;
              pwIn.type = st.vedi ? 'text' : 'password';
              vedi.setAttribute('aria-pressed', String(st.vedi));
              vedi.lastChild.textContent = st.vedi ? 'Nascondi' : 'Mostra';
            },
          },
          ic('eye', 15),
          h('span', {}, st.vedi ? 'Nascondi' : 'Mostra'),
        );
        pwMsg = h('div', { class: 'small zd-pwmsg', 'aria-live': 'polite' });
        sezPw = h(
          'div',
          { class: 'sec zd-prot' },
          h('div', { class: 'sec-t' }, 'Password'),
          h(
            'div',
            { class: 'hint small zd-nota' },
            n === lavori.reduce((a, L) => a + L.arch.voci.filter(v => !v.dir).length, 0)
              ? 'I file di questo archivio sono protetti da una password: scrivila per estrarli.'
              : `${plural(n, 'file è protetto', 'file sono protetti')} da una password: scrivila per estrarli.`,
          ),
          h('div', { class: 'zd-pwrow' }, pwIn, vedi),
          pwMsg,
        );
        statoPw();
      }
      lato.replaceChildren(
        ...[
          soloZip ? sezioneAzione() : null,
          sezPw,
          h(
            'div',
            { class: 'sec' },
            h('div', { class: 'sec-t' }, 'Opzioni'),
            checkbox(
              'Nascondi i file di sistema',
              st.sistema,
              v => {
                st.sistema = v;
                salvaPref();
                E.sel.clear();
                E.nodo = null;
                disegna();
              },
              '__MACOSX, .DS_Store, Thumbs.db: li creano Mac e Windows da soli e non servono a nessuno.',
            ),
          ),
        ].filter(Boolean),
      );
    }

    function riga(v) {
      const sel = E.sel.has(v);
      const cb = h('input', {
        type: 'checkbox',
        checked: sel,
        'aria-label': 'Seleziona ' + v._base,
        onchange: () => {
          if (cb.checked) E.sel.add(v);
          else E.sel.delete(v);
          piede();
        },
      });
      const anteprima = typeof Preview !== 'undefined' && v.usize < 200 * MB && Preview.can({ bytes: new Uint8Array(1), name: v._base });
      const conChi = typeof Flow !== 'undefined' ? Flow.compatibili([{ name: v._base, type: mimeDi(v._base) }]).filter(id => id !== 'passa') : [];
      return h(
        'div',
        { class: 'zd-riga' },
        h('label', { class: 'zd-cb' }, cb),
        h('span', { class: 'zd-ic', 'aria-hidden': 'true' }, ic(/\.pdf$/i.test(v._base) ? 'pdf' : /\.zip$/i.test(v._base) ? 'zip' : 'file', 18)),
        h(
          'span',
          { class: 'zd-nm' },
          h('b', { title: v.nome }, v._base),
          h(
            'span',
            { class: 'muted small' },
            [E.cerca ? v.nome.split('/').slice(0, -1).join('/') || null : null, fmtSize(v.usize), dataDi(v), v.cifrato ? 'con password' : null]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
        h(
          'span',
          { class: 'zd-act' },
          anteprima
            ? h(
                'button',
                { type: 'button', class: 'btn sm ghost', title: 'Anteprima', 'aria-label': 'Anteprima di ' + v._base, onclick: () => apriAnteprima(v) },
                ic('eye', 16),
              )
            : null,
          conChi.length
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm ghost',
                  title: 'Apri con uno strumento di file360',
                  'aria-label': 'Apri ' + v._base + ' con…',
                  onclick: () => apriCon(v, conChi),
                },
                ic('arrow', 16),
                h('span', { class: 'zd-lbl' }, 'Apri con…'),
              )
            : null,
          h(
            'button',
            { type: 'button', class: 'btn sm', title: 'Scarica questo file', 'aria-label': 'Scarica ' + v._base, onclick: () => scaricaUno(v) },
            ic('download', 16),
            h('span', { class: 'zd-lbl' }, 'Scarica'),
          ),
        ),
      );
    }
    function rigaCartella(c) {
      const fs = [...tutti(c)],
        nSel = fs.filter(v => E.sel.has(v)).length;
      const cb = h('input', {
        type: 'checkbox',
        checked: fs.length > 0 && nSel === fs.length,
        'aria-label': 'Seleziona la cartella ' + c.nome,
        onchange: () => {
          for (const v of fs) {
            if (cb.checked) E.sel.add(v);
            else E.sel.delete(v);
          }
          piede();
        },
      });
      cb.indeterminate = nSel > 0 && nSel < fs.length;
      return h(
        'div',
        { class: 'zd-riga dir' },
        h('label', { class: 'zd-cb' }, cb),
        h(
          'button',
          {
            type: 'button',
            class: 'zd-apri',
            onclick: () => {
              E.nodo = c;
              E.mostra = 300;
              disegnaElenco();
            },
          },
          h('span', { class: 'zd-ic', 'aria-hidden': 'true' }, ic(c.padre ? 'folder' : 'zip', 18)),
          h('span', { class: 'zd-nm' }, h('b', {}, c.nome), h('span', { class: 'muted small' }, `${plural(c.n, 'file', 'file')} · ${fmtSize(c.size)}`)),
          ic('chevron', 16),
        ),
      );
    }
    const dataDi = v => {
      const g = v.date & 31,
        m = (v.date >> 5) & 15,
        a = (v.date >> 9) + 1980;
      return g && m ? `${String(g).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}` : '';
    };

    const elenco = h('div', { class: 'zd-elenco-f', role: 'list' });
    const briciole = h('nav', { class: 'zd-bric', 'aria-label': 'Percorso nell’archivio' });
    const piedeEl = h('div', { class: 'zd-piede small' });
    const cercaIn = h('input', {
      class: 'input zd-cerca',
      type: 'search',
      placeholder: 'Cerca nell’archivio',
      'aria-label': 'Cerca un file nell’archivio',
      oninput: () => {
        E.cerca = cercaIn.value.trim();
        E.mostra = 300;
        disegnaElenco();
      },
    });
    const tuttiCb = h('input', {
      type: 'checkbox',
      'aria-label': 'Seleziona tutti i file mostrati',
      onchange: () => {
        for (const v of mostrati()) {
          if (tuttiCb.checked) E.sel.add(v);
          else E.sel.delete(v);
        }
        disegnaElenco();
      },
    });
    // i file dell'elenco attuale (cartella o ricerca), per «Seleziona tutto»
    function mostrati() {
      if (E.cerca) {
        const q = norm(E.cerca);
        return visibili().filter(v => norm(v.nome).includes(q));
      }
      const n = E.nodo || (E.L ? albero(E.L) : null);
      return n ? [...tutti(n)] : visibili();
    }
    function disegnaElenco() {
      const righe = [];
      let n = E.nodo || (E.L ? albero(E.L) : null);
      // archivio con una sola cartella in cima (il caso più comune): si apre direttamente lì, senza un clic in più
      if (!E.nodo && n) while (!n.file.length && n.cartelle.size === 1) n = n.cartelle.values().next().value;
      if (E.cerca) {
        const trovati = mostrati().sort((a, b) => nomeOrd(a.nome, b.nome));
        righe.push(...trovati.slice(0, E.mostra).map(riga));
        if (!trovati.length) righe.push(h('div', { class: 'zd-vuoto muted' }, `Nessun file contiene «${E.cerca}» nel nome.`));
        if (trovati.length > E.mostra)
          righe.push(
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm ghost zd-altri',
                onclick: () => {
                  E.mostra += 300;
                  disegnaElenco();
                },
              },
              `Mostra altri ${num(Math.min(300, trovati.length - E.mostra))} di ${num(trovati.length - E.mostra)}`,
            ),
          );
        briciole.replaceChildren(h('span', {}, `${plural(trovati.length, 'file trovato', 'file trovati')}`));
      } else if (!n) {
        righe.push(...radici().map(rigaCartella));
        briciole.replaceChildren(h('span', {}, `${lavori.length} archivi`));
      } else {
        const cartelle = [...n.cartelle.values()].sort((a, b) => nomeOrd(a.nome, b.nome)),
          fl = [...n.file].sort((a, b) => nomeOrd(a._base, b._base));
        const tutte = [...cartelle.map(c => ['c', c]), ...fl.map(v => ['f', v])];
        righe.push(...tutte.slice(0, E.mostra).map(([t, x]) => (t === 'c' ? rigaCartella(x) : riga(x))));
        if (!tutte.length) righe.push(h('div', { class: 'zd-vuoto muted' }, 'Questa cartella è vuota.'));
        if (tutte.length > E.mostra)
          righe.push(
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm ghost zd-altri',
                onclick: () => {
                  E.mostra += 300;
                  disegnaElenco();
                },
              },
              `Mostra altri ${num(Math.min(300, tutte.length - E.mostra))} di ${num(tutte.length - E.mostra)}`,
            ),
          );
        // briciole: archivio › cartella › sottocartella
        const catena = [];
        for (let q = n; q; q = q.padre) catena.unshift(q);
        const pezzi = [];
        if (!E.L)
          pezzi.push(
            h(
              'button',
              {
                type: 'button',
                class: 'zd-b',
                onclick: () => {
                  E.nodo = null;
                  disegnaElenco();
                },
              },
              'Archivi',
            ),
          );
        catena.forEach((q, i) => {
          if (pezzi.length) pezzi.push(h('span', { class: 'zd-sep', 'aria-hidden': 'true' }, '›'));
          pezzi.push(
            i === catena.length - 1
              ? h('span', { class: 'zd-b on', 'aria-current': 'location' }, q.nome)
              : h(
                  'button',
                  {
                    type: 'button',
                    class: 'zd-b',
                    onclick: () => {
                      E.nodo = q;
                      E.mostra = 300;
                      disegnaElenco();
                    },
                  },
                  q.nome,
                ),
          );
        });
        briciole.replaceChildren(...pezzi);
      }
      elenco.replaceChildren(...righe);
      piede();
    }
    function piede() {
      const m = mostrati(),
        nSelM = m.filter(v => E.sel.has(v)).length;
      tuttiCb.checked = m.length > 0 && nSelM === m.length;
      tuttiCb.indeterminate = nSelM > 0 && nSelM < m.length;
      const sel = [...E.sel],
        tot = visibili().length;
      piedeEl.textContent = sel.length
        ? `${plural(sel.length, 'file selezionato', 'file selezionati')} · ${fmtSize(sel.reduce((a, v) => a + v.usize, 0))}`
        : `${plural(tot, 'file', 'file')} · ${fmtSize(visibili().reduce((a, v) => a + v.usize, 0))} da estrarre`;
      const cartella = typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT;
      const n = sel.length || tot;
      runBtn.disabled = !tot;
      runBtn.replaceChildren(
        ic(cartella ? 'folder' : 'download', 18),
        cartella
          ? sel.length && sel.length < tot
            ? `Estrai i selezionati (${num(sel.length)})`
            : 'Estrai tutto in una cartella'
          : n === 1
            ? 'Scarica il file'
            : sel.length && sel.length < tot
              ? `Scarica i selezionati (${num(sel.length)})`
              : `Scarica tutti i file (${num(n)})`,
      );
      riass.hidden = false;
      riass.className = 'hint zd-riass';
      riass.textContent = cartella
        ? 'Scegli dove estrarre: dentro creo una cartella con il nome dell’archivio, con le sottocartelle così come sono.'
        : n > 1
          ? 'Ogni file si scarica a parte: se il browser lo chiede, consenti i download multipli.'
          : '';
      if (!riass.textContent) riass.hidden = true;
    }
    function disegna() {
      const sorg = E.L ? E.L.file.name : `${lavori.length} archivi ZIP`;
      main.replaceChildren(
        h('div', { class: 'toolbar zd-tb' }, h('div', { class: 'tb-title' }, `Estrai da «${sorg}»`), cercaIn),
        h(
          'div',
          { class: 'zd-scroll zd-sfoglia' },
          E.esito,
          h('div', { class: 'zd-testa' }, h('label', { class: 'zd-cb', title: 'Seleziona tutto' }, tuttiCb), briciole),
          elenco,
          piedeEl,
          h('p', { class: 'muted small zd-priv' }, ic('shield', 13), ' I file si aprono sul tuo dispositivo: l’archivio non viene caricato online.'),
        ),
      );
      disegnaElenco();
    }

    // un file in chiaro (decifrato, decompresso e controllato)
    async function inChiaro(v) {
      if (v.cifrato && !st.pwE) throw Object.assign(new Error('serve la password'), { codice: 'password' });
      return new Response(await Z.apri(v, { password: st.pwE })).blob();
    }
    function spiega(e, v) {
      if (e?.codice === 'password') {
        toast(st.pwE ? 'La password non è giusta' : 'Serve la password dell’archivio', 'error');
        const p = lato.querySelector('.zd-pw');
        p?.focus();
        p?.select?.();
        return;
      }
      toast(`«${v._base}» ${e?.message || 'non si è potuto aprire'}`, 'error');
    }
    async function conAttesa(v, fn) {
      if (v.usize < 8 * MB) {
        try {
          return await fn();
        } catch (e) {
          spiega(e, v);
          return null;
        }
      }
      let err = null;
      const r = await withBusy(`Apro «${v._base}»…`, async () => {
        try {
          return await fn();
        } catch (e) {
          err = e;
          return null;
        }
      });
      if (err) spiega(err, v);
      return r;
    }
    async function scaricaUno(v) {
      const b = await conAttesa(v, () => inChiaro(v));
      if (b) download(b, Z.percorsoSicuro(v._base) || 'file', mimeDi(v._base));
    }
    async function apriAnteprima(v) {
      const b = await conAttesa(v, () => inChiaro(v));
      if (b) Preview.open({ bytes: new Uint8Array(await b.arrayBuffer()), name: v._base });
    }
    async function apriCon(v, ids) {
      const b = await conAttesa(v, () => inChiaro(v));
      if (!b) return;
      const f = new File([b], v._base, { type: mimeDi(v._base), lastModified: Date.now() });
      const m = modal(
        [
          h('h3', {}, `Apri «${v._base}» con…`),
          h('p', { class: 'muted small' }, 'Il file estratto passa allo strumento che scegli, senza scaricarlo.'),
          h(
            'div',
            { class: 'chips zd-con' },
            ids.map(id =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'chip',
                  style: { '--hue': TOOLS[id].hue },
                  onclick: () => {
                    m.close();
                    handoff(id, f);
                  },
                },
                ic(TOOLS[id].icon, 14),
                TOOLS[id].short,
              ),
            ),
          ),
          h(
            'div',
            { class: 'row', style: { justifyContent: 'flex-end', marginTop: 'var(--s-4)' } },
            h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Chiudi'),
          ),
        ],
        { label: 'Apri con' },
      );
    }

    // estrarre: in una cartella scelta (con la struttura) o, dove non si può, scaricando i file uno per uno
    async function avvia() {
      const sel = E.sel.size ? [...E.sel] : visibili();
      if (!sel.length) return;
      const servePw = sel.some(v => v.cifrato);
      if (servePw && (!st.pwE || st.pwOk === false)) {
        spiega({ codice: 'password' });
        return;
      }
      const cartella = typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT;
      if (cartella) return inCartella(sel);
      const errori = [];
      const ok = await withBusy(
        sel.length > 1 ? 'Estraggo i file…' : 'Estraggo il file…',
        async () => {
          for (const [i, v] of sel.entries()) {
            if (annullato()) return null;
            Busy.set?.(i / sel.length, v._base);
            try {
              const b = await inChiaro(v);
              download(b, Z.percorsoSicuro(v._base) || 'file', mimeDi(v._base));
            } catch (e) {
              errori.push([v, e]);
            }
            if (sel.length > 1) await new Promise(r => setTimeout(r, 450));
          }
          return true;
        },
        { cancellable: true },
      );
      if (ok) esito(sel.length - errori.length, errori, null);
    }
    async function inCartella(sel) {
      let dir;
      try {
        dir = await window.showDirectoryPicker({ id: 'file360-estrai', mode: 'readwrite' });
      } catch (e) {
        if (e?.name !== 'AbortError') toast('Non riesco ad aprire la cartella: ' + (e?.message || 'il browser non lo permette'), 'error');
        return;
      }
      const errori = [];
      let fatti = 0;
      const dove = [];
      const tot = sel.reduce((a, v) => a + v.usize, 0) || 1;
      let fatto = 0;
      const ok = await withBusy(
        'Estrazione in corso…',
        async () => {
          // un archivio alla volta, ognuno nella sua cartella (mai sopra file che esistono già)
          for (const L of lavori) {
            const suoi = sel.filter(v => L.arch.voci.includes(v));
            if (!suoi.length) continue;
            const radice = await cartellaNuova(dir, stem(L.file.name));
            dove.push(radice.name);
            const cache = new Map([['', radice]]),
              usati = new Set();
            const sotto = async p => {
              if (cache.has(p)) return cache.get(p);
              const i = p.lastIndexOf('/'),
                pa = await sotto(i < 0 ? '' : p.slice(0, i));
              const d = await pa.getDirectoryHandle(p.slice(i + 1), { create: true });
              cache.set(p, d);
              return d;
            };
            // cartelle vuote dell'archivio (solo estraendo tutto)
            if (!E.sel.size)
              for (const v of L.arch.voci)
                if (v.dir && !(st.sistema && Z.diSistema(v.nome))) {
                  const p = Z.percorsoSicuro(v.nome);
                  if (p) await sotto(p);
                }
            for (const v of suoi) {
              if (annullato()) return null;
              Busy.set?.(fatto / tot, v._base);
              // due nomi che diventano uguali (maiuscole, caratteri non validi): «nome (2).ext»
              const p0 = Z.percorsoSicuro(v.nome) || 'file';
              let p = p0;
              for (let k = 2; usati.has(p.toLowerCase()); k++) p = p0.replace(/(\.[^./]+)?$/, m => ` (${k})${m}`);
              usati.add(p.toLowerCase());
              const i = p.lastIndexOf('/'),
                d = await sotto(i < 0 ? '' : p.slice(0, i)),
                nome = p.slice(i + 1);
              let fh = null;
              try {
                const s = await Z.apri(v, { password: st.pwE });
                fh = await d.getFileHandle(nome, { create: true });
                const w = await fh.createWritable();
                let parz = 0;
                await s
                  .pipeThrough(
                    new TransformStream({
                      transform(c, ctl) {
                        parz += c.length;
                        if (parz % (4 * MB) < c.length) Busy.set?.((fatto + parz) / tot, v._base);
                        ctl.enqueue(c);
                      },
                    }),
                  )
                  .pipeTo(w);
                fatti++;
              } catch (e) {
                errori.push([v, e]);
                if (fh)
                  try {
                    await d.removeEntry(nome);
                  } catch {} // niente file a metà
                if (annullato()) return null;
              }
              fatto += v.usize;
            }
          }
          return true;
        },
        { cancellable: true },
      );
      if (ok) esito(fatti, errori, `${dir.name}/${dove.join(', ')}`);
    }
    async function cartellaNuova(dir, nome) {
      nome = Z.percorsoSicuro(nome).replace(/\//g, '-') || 'Archivio';
      for (let k = 1; k < 1000; k++) {
        const n = k === 1 ? nome : `${nome} (${k})`;
        try {
          await dir.getDirectoryHandle(n);
        } catch (e) {
          if (e?.name === 'NotFoundError') return dir.getDirectoryHandle(n, { create: true });
          if (e?.name === 'TypeMismatchError') continue;
          throw e;
        }
      }
      return dir.getDirectoryHandle(`${nome} (${Date.now()})`, { create: true });
    }
    function esito(fatti, errori, dove) {
      const motivi = errori.slice(0, 4).map(([v, e]) => `«${v._base}»: ${e?.codice === 'password' ? 'password non giusta' : e?.message || 'errore'}`);
      E.esito = h(
        'div',
        { class: 'hint ' + (errori.length ? 'warn' : 'ok') + ' zd-esito' },
        ic(errori.length ? 'alert' : 'check', 16),
        h(
          'span',
          {},
          dove
            ? `${plural(fatti, 'file estratto', 'file estratti')} nella cartella «${dove}», ognuno controllato.`
            : `${plural(fatti, 'file estratto', 'file estratti')} e ${fatti === 1 ? 'controllato' : 'controllati'}.`,
          errori.length ? ` ${plural(errori.length, 'file non estratto', 'file non estratti')}: ${motivi.join('; ')}${errori.length > 4 ? '…' : ''}` : '',
        ),
      );
      disegna();
      toast(
        errori.length
          ? `${plural(fatti, 'file estratto', 'file estratti')}, ${errori.length} con problemi`
          : `${plural(fatti, 'file estratto', 'file estratti')}`,
        errori.length ? 'error' : '',
      );
    }
    return { disegna, avvia, disegnaLato: disegnaLatoEstrai };
  })();
  const disegnaLatoEstrai = () => Estrai.disegnaLato();

  workspace(stage, main, [lato, riass], [runBtn]);
  disegna();
}
