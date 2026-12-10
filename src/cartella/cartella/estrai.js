/* Cartella ZIP: menù, cartelle ricordate, estrazione */
export function cartellaEstrai(ca) {
  function chiudiMenu() {
    ca.menuAperto?.remove();
    ca.menuAperto = null;
  }
  function menu(x, y, voci) {
    chiudiMenu();
    const m = ca.h(
      'div',
      { class: 'cz-menu', role: 'menu' },
      voci.filter(Boolean).map(v =>
        v === '-'
          ? ca.h('hr', {})
          : ca.h(
              'button',
              {
                type: 'button',
                role: 'menuitem',
                class: 'cz-mi',
                disabled: v[3] === false,
                onclick: () => {
                  chiudiMenu();
                  v[2]();
                },
              },
              ca.ic(v[0], 16),
              ca.h('span', {}, v[1]),
            ),
      ),
    );
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    ca.menuAperto = m;
    m.querySelector('button:not([disabled])')?.focus();
    m.addEventListener('keydown', e => {
      const bs = [...m.querySelectorAll('button:not([disabled])')],
        i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        bs[(i + 1) % bs.length]?.focus();
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        bs[(i - 1 + bs.length) % bs.length]?.focus();
      }
    });
    setTimeout(
      () =>
        document.addEventListener('mousedown', function f(e) {
          if (!m.contains(e.target)) {
            chiudiMenu();
            document.removeEventListener('mousedown', f);
          }
        }),
      0,
    );
  }
  function menuContesto(e, n) {
    const sel = [...ca.st.sel],
      uno = sel.length === 1 ? sel[0] : null;
    menu(e.clientX, e.clientY, [
      uno ? ['eye', uno.dir ? 'Apri' : ca.ext(uno.nome) === 'zip' ? 'Apri l’archivio' : 'Apri in file360', () => ca.attiva(uno)] : null,
      sel.length > 1 && sel.every(x => !x.dir) ? ['eye', `Apri i ${sel.length} file in file360`, () => ca.apriInFile360(sel)] : null,
      sel.length ? '-' : null,
      ca.FS && sel.length ? ['extract', 'Estrai qui', () => estraiRapido('qui', sel)] : null,
      ca.FS && sel.length ? ['folder', `Estrai in «${ca.stem(ca.st.a.nome)}»`, () => estraiRapido('cartella', sel)] : null,
      sel.length ? ['settings', ca.FS ? 'Estrai…' : 'Salva…', () => ca.pannelloEstrai({ soloSel: true })] : null,
      uno && !uno.dir ? ['download', 'Salva con nome…', () => salvaUno(uno)] : null,
      '-',
      uno ? ['copy', 'Copia il nome', () => navigator.clipboard?.writeText(uno.nome).then(() => ca.avviso('Nome copiato', 'ok'))] : null,
      [
        'check',
        'Seleziona tutto',
        () => {
          ca.LISTA.forEach(x => ca.st.sel.add(x));
          ca.ritocca();
          ca.piede();
          ca.lato();
        },
      ],
    ]);
  }
  function menuAltro(btn) {
    const r = btn.getBoundingClientRect();
    menu(r.right - 260, r.bottom + 6, [
      ['zip', 'Apri nello strumento ZIP di file360', () => consegnaArchivio('dividizip')],
      ['upload', 'Apri un altro archivio…', () => scegliArchivio()],
      '-',
      [
        ca.st.sistema ? 'eye' : 'eye',
        ca.st.sistema ? 'Nascondi i file di sistema' : 'Mostra i file di sistema (__MACOSX, Thumbs.db…)',
        () => {
          ca.st.sistema = !ca.st.sistema;
          ca.disegna();
        },
      ],
      /Windows NT/.test(navigator.userAgent)
        ? [
            'download',
            'Aggiungi file360 al tasto destro di Windows…',
            () => {
              scriptTastoDestro()
                .then(b => scarica(b, 'file360-tasto-destro.cmd'))
                .catch(() => scaricaUrl('/windows/file360-tasto-destro.cmd', 'file360-tasto-destro.cmd'));
              ca.avviso('Apri «file360-tasto-destro.cmd» dalla cartella Download: poi clic destro su uno ZIP › file360', 'ok');
            },
          ]
        : null,
      ca.FS
        ? [
            'folder',
            'Dimentica le cartelle ricordate',
            async () => {
              await ca.Ricordo.svuota();
              ca.avviso('Le cartelle non sono più ricordate: la prossima volta te le chiedo di nuovo', 'ok');
            },
          ]
        : null,
    ]);
  }
  async function consegnaArchivio(strumento) {
    const a = ca.corr();
    const f = a.file instanceof File ? a.file : new File([a.file], a.nome, { type: 'application/zip' });
    await ca.consegna([f], strumento);
  }
  async function scegliArchivio() {
    if (window.showOpenFilePicker) {
      try {
        const hs = await showOpenFilePicker({
          id: 'f360-cartella-apri',
          multiple: true,
          types: [{ description: 'Archivi ZIP', accept: { 'application/zip': ['.zip'] } }],
        });
        hs.forEach((x, i) => ca.apri(x, { aggiungi: i > 0 || !!ca.st.a }));
      } catch (e) {
        if (e.name !== 'AbortError') ca.avviso(e.message, 'bad');
      }
      return;
    }
    const inp = ca.h('input', {
      type: 'file',
      accept: '.zip,application/zip',
      multiple: true,
      onchange: () => [...inp.files].forEach((f, i) => ca.apri(f, { aggiungi: i > 0 || !!ca.st.a })),
    });
    inp.click();
  }
  async function salvaUno(n) {
    const b = await ca.blobDi(n);
    if (!b) return;
    if (window.showSaveFilePicker) {
      try {
        const fh = await showSaveFilePicker({ suggestedName: n.nome, startIn: ca.st.a.handle || 'downloads' });
        const w = await fh.createWritable();
        await w.write(b);
        await w.close();
        ca.avviso(`«${n.nome}» salvato`, 'ok');
      } catch (e) {
        if (e.name !== 'AbortError') ca.avviso(e.message, 'bad');
      }
      return;
    }
    scarica(b, n.nome);
  }
  // come nella pagina principale: lo script riconosce file360 anche dall'indirizzo di questo sito
  function scriptTastoDestro() {
    return fetch('/windows/file360-tasto-destro.cmd')
      .then(r => {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      })
      .then(t => {
        const o = location.origin + '/',
          riga = "$SITI = @('https://file360.vercel.app/')";
        if (/^https:\/\/[\x21-\x7e]+\/$/.test(o) && !t.includes("'" + o + "'") && t.includes(riga))
          t = t.replace(riga, riga.slice(0, -1) + ", '" + o.replace(/'/g, '') + "')");
        return new Blob([t], { type: 'application/octet-stream' });
      });
  }
  function scaricaUrl(u, nome) {
    const a = ca.h('a', { href: u, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
  }
  function scarica(b, nome) {
    const u = URL.createObjectURL(b);
    const a = ca.h('a', { href: u, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  async function permesso(dir, chiedi = true) {
    try {
      if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
      return chiedi && (await dir.requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      return false;
    }
  }
  // la cartella dello ZIP: tra quelle ricordate (che la contengono), altrimenti scelta (la finestra si apre già lì)
  async function cartellaRicordata(chiedi = true) {
    const hz = ca.st.a.handle;
    if (hz && hz.kind === 'file')
      for (const d of await ca.Ricordo.lista()) {
        try {
          const p = await d.resolve(hz);
          if (!p) continue;
          let dir = d;
          for (const s of p.slice(0, -1)) dir = await dir.getDirectoryHandle(s);
          if (await permesso(d, chiedi)) return dir;
        } catch {}
      }
    return null;
  }
  async function cartellaDelloZip() {
    const hz = ca.st.a.handle,
      ric = await cartellaRicordata();
    if (ric) return ric;
    const dir = await window.showDirectoryPicker({ id: 'f360-cartella', mode: 'readwrite', startIn: hz || 'downloads' });
    ca.Ricordo.metti(dir).catch(() => {});
    return dir;
  }
  async function cartellaScelta() {
    const dir = await window.showDirectoryPicker({ id: 'f360-cartella-scelta', mode: 'readwrite', startIn: ca.st.a.handle || 'downloads' });
    ca.Ricordo.metti(dir).catch(() => {});
    return dir;
  }

  /* ---------- estrarre ---------- */
  async function esiste(dir, nome) {
    try {
      await dir.getFileHandle(nome);
      return 'file';
    } catch (e) {
      if (e.name === 'TypeMismatchError') return 'cartella';
      return false;
    }
  }
  async function esisteDir(dir, nome) {
    try {
      await dir.getDirectoryHandle(nome);
      return true;
    } catch (e) {
      return e.name === 'TypeMismatchError' ? 'file' : false;
    }
  }
  const conNumero = (nome, k) => nome.replace(/(\.[^./]+)?$/, m => ` (${k})${m}`);
  async function cartellaNuova(dir, nome) {
    nome = ca.Z.percorsoSicuro(nome).replace(/\//g, '-') || 'Archivio';
    for (let k = 1; k < 1000; k++) {
      const n = k === 1 ? nome : `${nome} (${k})`;
      if (!(await esisteDir(dir, n)) && !(await esiste(dir, n))) return dir.getDirectoryHandle(n, { create: true });
    }
    return dir.getDirectoryHandle(`${nome} (${Date.now()})`, { create: true });
  }
  // «Estrai qui» e «Estrai in “Nome”»: tutto (o i selezionati), cartelle mantenute, file esistenti tenuti (copia numerata)
  async function estraiRapido(dove, sel = ca.st.sel.size ? [...ca.st.sel] : null) {
    if (ca.st.lavoro) return;
    const base = ca.st.cwd;
    const nodi = sel || [ca.corr().radice];
    await estrai({ nodi, base: sel ? base : ca.corr().radice, dove, struttura: 'mantieni', conflitto: 'rinomina', sistema: ca.st.sistema });
  }
  async function estrai(o) {
    let files = o.nodi.flatMap(n => ca.fileSotto(n)).filter(n => o.sistema || !n.sistema);
    if (o.filtro) files = files.filter(o.filtro);
    if (!files.length) {
      ca.avviso('Nessun file da estrarre con queste scelte', 'bad');
      return;
    }
    if (files.some(n => ca.Z.serveP(n.v)) && !ca.st.pw) {
      ca.avviso('Ci sono file protetti: scrivi la password in alto, poi estrai', 'bad');
      ca.$('.cz-pw input')?.focus();
      return;
    }
    // le cartelle vuote dell'archivio (solo estraendo tutto, mantenendo le cartelle)
    const vuote =
      o.struttura === 'mantieni' && !o.filtro
        ? o.nodi
            .flatMap(function giu(n) {
              return n.dir ? (n.figli.size ? [...n.figli.values()].flatMap(giu) : [n]) : [];
            })
            .filter(n => o.sistema || !n.sistema)
        : [];
    let radice;
    try {
      if (!ca.FS) return scaricaTutti(files);
      radice = o.dove === 'scegli' ? await cartellaScelta() : await cartellaDelloZip();
      if (o.dove === 'cartella') radice = await cartellaNuova(radice, ca.stem(ca.st.a.pila.length ? ca.corr().nome : ca.st.a.nome));
    } catch (e) {
      if (e.name !== 'AbortError') ca.avviso('Non riesco ad aprire la cartella: ' + (e.message || 'il browser non lo permette'), 'bad');
      return;
    }
    const rel = n => {
      const p = o.base.path,
        x = n.path;
      return p && x.startsWith(p + '/') ? x.slice(p.length + 1) : x;
    };
    const tot = files.reduce((a, n) => a + n.size, 0) || 1;
    const L = (ca.st.lavoro = { annullato: false, fatto: 0, n: 0, errori: [], saltati: 0, t0: performance.now() });
    ca.progresso(L, files.length, tot, '');
    const cache = new Map([['', radice]]),
      usati = new Set();
    const sotto = async p => {
      if (cache.has(p)) return cache.get(p);
      const i = p.lastIndexOf('/'),
        pa = await sotto(i < 0 ? '' : p.slice(0, i));
      const nome = p.slice(i + 1);
      let d;
      try {
        d = await pa.getDirectoryHandle(nome, { create: true });
      } catch (e) {
        if (e.name !== 'TypeMismatchError') throw e;
        d = await pa.getDirectoryHandle(conNumero(nome, 2), { create: true });
      }
      cache.set(p, d);
      return d;
    };
    try {
      for (const n of vuote) {
        const p = ca.Z.percorsoSicuro(rel(n));
        if (p) await sotto(p);
      }
      for (const n of files) {
        if (L.annullato) break;
        let p = ca.Z.percorsoSicuro(o.struttura === 'piatta' ? n.nome : rel(n)) || 'file';
        // due nomi che diventano uguali (maiuscole, caratteri non validi su Windows): «nome (2).ext»
        for (let k = 2; usati.has(p.toLowerCase()); k++) p = conNumero(ca.Z.percorsoSicuro(o.struttura === 'piatta' ? n.nome : rel(n)) || 'file', k);
        usati.add(p.toLowerCase());
        const i = p.lastIndexOf('/');
        let d,
          nome = p.slice(i + 1);
        try {
          d = await sotto(i < 0 ? '' : p.slice(0, i));
        } catch (e) {
          L.errori.push([n, e]);
          L.fatto += n.size;
          continue;
        }
        const c = await esiste(d, nome);
        if (c && o.conflitto === 'salta') {
          L.saltati++;
          L.fatto += n.size;
          continue;
        }
        if (c === 'cartella' || (c && o.conflitto === 'rinomina')) {
          let k = 2;
          while (await esiste(d, conNumero(nome, k))) k++;
          nome = conNumero(nome, k);
        }
        const nuovo = !(await esiste(d, nome));
        let fh = null;
        try {
          const s = await ca.Z.apri(n.v, { password: ca.st.pw });
          fh = await d.getFileHandle(nome, { create: true });
          const w = await fh.createWritable();
          let parz = 0,
            ult = 0;
          await s
            .pipeThrough(
              new TransformStream({
                transform(ch, ctl) {
                  if (L.annullato) {
                    ctl.error(Object.assign(new Error('annullato'), { codice: 'annullato' }));
                    return;
                  }
                  parz += ch.length;
                  const t = performance.now();
                  if (t - ult > 120) {
                    ult = t;
                    ca.progresso(L, files.length, tot, n.nome, parz);
                  }
                  ctl.enqueue(ch);
                },
              }),
            )
            .pipeTo(w);
          L.n++;
        } catch (e) {
          if (e?.codice !== 'annullato') L.errori.push([n, e]);
          if (fh && nuovo)
            try {
              await d.removeEntry(nome);
            } catch {} // niente file a metà
        }
        L.fatto += n.size;
        ca.progresso(L, files.length, tot, n.nome);
        await ca.pausa();
      }
    } finally {
      ca.st.lavoro = null;
      ca.progresso(null);
    }
    const dove = radice.name;
    if (L.annullato) ca.avviso(`Estrazione annullata: ${ca.plur(L.n, 'file estratto', 'file estratti')} in «${dove}»`, '');
    else if (L.errori.length) ca.esito(`${ca.plur(L.n, 'file estratto', 'file estratti')} in «${dove}», ${L.errori.length} con problemi`, 'bad', L.errori);
    else
      ca.esito(
        `${ca.plur(L.n, 'file estratto', 'file estratti')} in «${dove}» e controllati uno per uno${L.saltati ? ` · ${ca.plur(L.saltati, 'già presente saltato', 'già presenti saltati')}` : ''}`,
        'ok',
      );
  }
  async function scaricaTutti(files) {
    if (
      files.length > 1 &&
      !confirm(`Il browser non permette di scrivere in una cartella: scarico i ${files.length} file uno per uno nella cartella dei download?`)
    )
      return;
    let n = 0;
    for (const f of files) {
      const b = await ca.blobDi(f);
      if (b) {
        scarica(b, f.nome);
        n++;
      }
      if (files.length > 1) await new Promise(r => setTimeout(r, 400));
    }
    ca.avviso(`${ca.plur(n, 'file salvato', 'file salvati')} nei download`, 'ok');
  }

  Object.assign(ca, { chiudiMenu, menuContesto, menuAltro, scegliArchivio, cartellaRicordata, estraiRapido, estrai });
}
