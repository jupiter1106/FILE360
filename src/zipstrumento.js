import { workspace } from './app/attrezzi-pdf.js';
import { checkbox, download, fmtSize, modal, plural, toast } from './app/avvio.js';
import { Flow, Preview } from './app/documento-attivo.js';
import { codedError } from './app/errori.js';
import { IS_ARTIFACT, aggiungiStile, h, ic } from './app/fondamenta.js';
import { Busy, withBusy } from './app/lavori.js';
import { handoff } from './app/navigazione.js';
import { TOOLS } from './app/strumenti-elenco.js';
import { ZipDivisa } from './zipdivisa.js';
import { zipCreaDividi } from './zipstrumento/crea-dividi.js';
import { statoZip } from './zipstrumento/stato.js';
import STILE_DEL_MODULO from './stile/moduli/zipstrumento.css';
aggiungiStile(STILE_DEL_MODULO, 'zipstrumento');
/* =====================================================================
   Lo strumento «ZIP: crea, dividi, estrai»
   - file sciolti o una cartella → un solo ZIP, o più ZIP sotto un peso, o in N parti («Crea ZIP»);
   - uno ZIP → più ZIP, ognuno apribile da solo («Dividi ZIP»), oppure si sfoglia e si estraggono i file
     («Estrai i file»), anche quelli con password che Windows e Mac non aprono (AES);
   - password facoltativa sugli ZIP creati o divisi: AES-256 o «compatibile».
   La password non si salva da nessuna parte: resta in memoria finché la pagina è aperta.
   ===================================================================== */
export async function startDividiZip(stage, files = []) {
  // lo stato di questa apertura, condiviso con le parti della cartella zipstrumento/ (stato.js e le fabbriche)
  const zp = statoZip();
  zipCreaDividi(zp);

  const Z = ZipDivisa;
  zp.Z = Z;
  const KEY = 'file360.zip';
  const MB = 1e6;
  zp.MB = MB;
  let pref = {};
  try {
    pref = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {}
  const isZip = f => /\.zip$/i.test(f.name || '') || /^application\/(x-)?zip(-compressed)?$/i.test(f.type || '');
  const soloZip = files.length > 0 && files.every(isZip);
  zp.soloZip = soloZip;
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
  zp.st = st;
  const salvaPref = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ modoC: st.modoC, modoD: st.modoD, mb: st.mb, dividiPdf: st.dividiPdf, tipoP: st.tipoP, sistema: st.sistema }));
    } catch {}
  };
  zp.salvaPref = salvaPref;
  const mb = b => (b / MB).toLocaleString('it-IT', { maximumFractionDigits: b < 10 * MB ? 1 : 0 }) + ' MB';
  const peso = b => (b < MB ? fmtSize(b) : mb(b));
  zp.peso = peso;
  const num = n => n.toLocaleString('it-IT');
  zp.num = num;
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
  zp.nomeFile = nomeFile;
  const annullato = () => !!Busy.cancelled;
  zp.annullato = annullato;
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
  zp.lavori = lavori;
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

  /* ---------- schermata ---------- */
  const main = h('div', { class: 'ws-main zd-main' });
  zp.main = main;
  const lato = h('div', { class: 'zd-lato' });
  zp.lato = lato;
  const riass = h('div', { class: 'hint zd-riass', 'aria-live': 'polite' });
  zp.riass = riass;
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: () => zp.avvia() });
  zp.runBtn = runBtn;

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
        v = lavori.flatMap(zp.cifratiIn)[0];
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
      const n = lavori.flatMap(zp.cifratiIn).length;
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
          soloZip ? zp.sezioneAzione() : null,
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
  zp.Estrai = Estrai;
  const disegnaLatoEstrai = () => Estrai.disegnaLato();
  zp.disegnaLatoEstrai = disegnaLatoEstrai;

  workspace(stage, main, [lato, riass], [runBtn]);
  zp.disegna();
}
