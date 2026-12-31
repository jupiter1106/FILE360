import { Moduli, cameraButton, carica, plural } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { IS_SITE, IS_TOUCH, h, ic } from './fondamenta.js';
import { INTENTS, PROFILES, Prefs, dropOpens, favStar, foldText, homeSearch } from './home.js';
import { nav, onLeave } from './navigazione.js';
import { Cmd, Favs, Recents } from './preferiti-comandi.js';
import { Scoperta } from './scoperta.js';
import { urlFor } from './sito-pagine.js';
import { TOOLS } from './strumenti-elenco.js';
import { BgFlow } from '../ux.js';
/* ---------- Home «Orbita» ----------
   In alto il file al centro e gli strumenti che gli girano intorno (ognuno si apre con un clic); sotto «I più usati» e
   «Tutti i servizi», per categoria o per attività, ognuno con la sua illustrazione animata. Le illustrazioni (testo
   fisso, nessun dato dell'utente) entrano solo quando il riquadro si avvicina allo schermo: l'avvio resta leggero.
   Con «Animazioni: No» o «riduci movimento» ogni scena si ferma sul risultato e l'orbita sta ferma. */
export const Orbita = (() => {
  const CAT = [
    [
      'converti',
      'Converti e ottimizza',
      'CONVERTI',
      'gold',
      'swap',
      ['comprimi', 'word', 'excel', 'ocr', 'pdfa', 'migliora', 'pdfppt', 'pdftesto', 'immagini', 'immaginipdf', 'officepdf', 'vettoriale'],
    ],
    ['modifica', 'Modifica e proteggi', 'MODIFICA', 'violet', 'edit', ['modifica', 'moduli', 'oscura', 'annota', 'proteggi', 'filigrana']],
    ['pagine', 'Pagine', 'PAGINE', 'rose', 'order', ['unisci', 'dividi', 'ordina', 'ruota', 'impagina', 'numeri', 'tavola']],
    [
      'dati',
      'Leggi i dati',
      'DATI',
      'teal',
      'table',
      ['raccogli', 'estrattoconto', 'estrai', 'daticontratto', 'f24', 'visure', 'laboratorio', 'conta', 'tesi'],
    ],
    ['fisco', 'Fisco e studio', 'FISCO', 'blue', 'invoice', ['vendite', 'fatture', 'incassi', 'analisi', 'xbrl', 'firme', 'conforme', 'qrsepa', 'contratto']],
    ['controlla', 'Controlla', 'CONTROLLA', 'magenta', 'search', ['leggicontratto', 'confronta', 'autentica', 'rilevaai', 'verificapdfa', 'misure']],
    ['veloce', 'Lavora più veloce', 'FLUSSI', 'sky', 'spark', ['assistente', 'passa', 'dividizip']],
  ];
  const T = {
    comprimi: ['Comprimi PDF', 'Il peso giusto per PEC, email e portali.'],
    word: ['PDF in Word', 'Titoli, elenchi e tabelle veri, da modificare subito.'],
    excel: ['PDF in Excel', 'Tabelle con numeri veri, anche da una scansione.'],
    ocr: ['PDF OCR', 'La scansione diventa testo da cercare e copiare.'],
    pdfa: ['Converti in PDF/A', 'Il formato per PEC, Agenzia e conservazione.'],
    migliora: ['Migliora scansioni e foto', 'Ritaglia, raddrizza e schiarisce le foto dei fogli.'],
    pdfppt: ['PDF in PowerPoint', 'Una diapositiva per pagina, testo modificabile.'],
    pdftesto: ['PDF in testo e HTML', 'Il testo nell’ordine giusto di lettura.'],
    immagini: ['Immagini in PDF', 'Foto e scansioni in un unico PDF ordinato.'],
    immaginipdf: ['PDF in immagini', 'Ogni pagina in JPG o PNG, fino a 600 dpi.'],
    officepdf: ['Word, Excel, PowerPoint in PDF', 'Documenti Office in PDF accessibile.'],
    vettoriale: ['Immagine in SVG', 'Timbri, loghi e firme nitidi a ogni dimensione.'],
    modifica: ['Modifica PDF', 'Clicchi sulla parola e scrivi, anche sulle scansioni.'],
    moduli: ['Compila PDF', 'Gli spazi da riempire li trova da solo.'],
    oscura: ['Oscura PDF', 'Nomi, codici fiscali e IBAN tolti dal file.'],
    raccogli: ['Evidenzia e raccogli', 'Evidenzi e accanto nasce il tuo documento.'],
    annota: ['Commenti e note', 'Evidenzia, sottolinea, barra, lascia note.'],
    proteggi: ['Proteggi e sblocca', 'Password e permessi di stampa e copia.'],
    filigrana: ['Filigrana', '«BOZZA», «COPIA» o un logo su ogni pagina.'],
    unisci: ['Unisci PDF', 'PDF e immagini in un solo file, nell’ordine che scegli.'],
    dividi: ['Dividi PDF', 'Per intervalli, ogni N pagine o per documento.'],
    ordina: ['Organizza pagine', 'Sposta, togli, duplica, aggiungi pagine bianche.'],
    ruota: ['Ruota PDF', 'Pagine girate o storte, dritte in un clic.'],
    impagina: ['Impagina PDF', 'Ricevute e fogli di ogni misura, tutti in A4.'],
    numeri: ['Numeri di pagina', 'Numerazione, intestazione e piè di pagina.'],
    tavola: ['Stampa una tavola grande', 'A0, A1, A2 in scala reale su fogli A4 o A3.'],
    estrattoconto: ['Estratto conto in Excel', 'I movimenti in colonne, con il controllo dei saldi.'],
    estrai: ['Estrai i dati', 'Codici fiscali, importi e date in Excel.'],
    f24: ['F24 e dichiarazioni', 'Codici tributo e totali, da tanti F24 insieme.'],
    visure: ['Visure in dati', 'Camerali e catastali, campo per campo.'],
    laboratorio: ['Esami di laboratorio', 'Valori e intervalli di riferimento in tabella.'],
    conta: ['Conta parole e caratteri', 'Parole, caratteri, cartelle editoriali.'],
    tesi: ['Tesi', 'Il modello Word e il controllo del PDF finale.'],
    vendite: ['Vendite e acquisti', 'Dalle fatture: clienti, fornitori, margini e mappa.'],
    fatture: ['Fatture elettroniche', 'XML e P7M in PDF leggibili, anche a centinaia.'],
    incassi: ['Fatture pagate', 'Quali fatture sono state davvero pagate.'],
    analisi: ['Analisi di bilancio', 'Indici, flussi e diagnosi, pronti per il cliente.'],
    xbrl: ['XBRL in PDF ed Excel', 'Il bilancio depositato, leggibile.'],
    firme: ['Firme digitali e P7M', 'Apri il file firmato e verifica chi ha firmato.'],
    conforme: ['Copia conforme', 'La dicitura di conformità, firmata.'],
    qrsepa: ['QR di pagamento', 'Il QR per il bonifico, letto dall’app della banca.'],
    contratto: ['Contratto di affitto e comodato', 'Locazioni e comodati guidati, nei limiti di legge.'],
    leggicontratto: ['Controlla un contratto', 'Le clausole nulle o a rischio, con la norma.'],
    daticontratto: ['Dati del contratto', 'Parti, date, importi, scadenze.'],
    confronta: ['Confronta PDF', 'Cosa è cambiato tra due versioni.'],
    autentica: ['PDF modificato?', 'Controlla se è stato cambiato dopo la firma.'],
    dividizip: ['ZIP: crea, dividi, estrai', 'Cartelle in ZIP, anche divise e con password.'],
    rilevaai: ['Testo scritto con l’AI?', 'Prove nel file e indizi di stile.'],
    verificapdfa: ['Verifica PDF/A', 'È davvero valido per la conservazione?'],
    misure: ['Misure in scala', 'Distanze e superfici sulle tavole.'],
    assistente: ['Prepara il file', 'Dici a cosa serve il file, file360 fa i passaggi giusti.'],
    passa: ['Invia file', 'La chat dello studio: file ai colleghi, cifrati.'],
  };
  const TOP = [
    ['modifica', 'w2 h2'],
    ['comprimi', ''],
    ['oscura', ''],
    ['word', ''],
    ['unisci', ''],
    ['excel', 'w2'],
    ['firme', ''],
    ['migliora', ''],
  ];
  // in orbita: i lavori di tutti i giorni nell'anello interno, studio e fisco in quello esterno
  const RING1 = ['modifica', 'comprimi', 'word', 'unisci', 'oscura', 'moduli', 'ocr', 'pdfa', 'migliora'];
  const RING2 = ['fatture', 'analisi', 'numeri', 'vendite', 'conta', 'ordina', 'contratto', 'confronta', 'xbrl', 'excel', 'firme', 'passa'];
  const CORTO = {
    modifica: 'Modifica PDF',
    moduli: 'Compila PDF',
    oscura: 'Oscura PDF',
    numeri: 'Numeri di pagina',
    ordina: 'Organizza pagine',
    unisci: 'Unisci PDF',
    word: 'PDF in Word',
    pdfa: 'PDF/A',
    migliora: 'Migliora',
    comprimi: 'Comprimi',
    ocr: 'PDF OCR',
    analisi: 'Analisi di bilancio',
    xbrl: 'XBRL in PDF',
    conta: 'Conta parole',
    confronta: 'Confronta PDF',
    fatture: 'XML in PDF',
    vendite: 'Vendite e acquisti',
    contratto: 'Contratto di affitto',
    excel: 'PDF in Excel',
    firme: 'Firme P7M',
    passa: 'Invia file',
  };
  // sul telefono le icone dell'orbita hanno sotto una parola sola (valutazione del 31/12, gruppo C)
  const PAROLA = { modifica: 'Modifica', moduli: 'Compila', oscura: 'Oscura', unisci: 'Unisci', word: 'Word', pdfa: 'PDF/A', ocr: 'OCR' };
  const HUE = {
    gold: 'oklch(.68 .16 62)',
    violet: 'oklch(.56 .25 285)',
    rose: 'oklch(.62 .22 5)',
    teal: 'oklch(.58 .12 175)',
    blue: 'oklch(.55 .17 255)',
    magenta: 'oklch(.58 .2 335)',
    sky: 'oklch(.62 .13 225)',
  };
  const catOf = {};
  CAT.forEach(c =>
    c[5].forEach(id => {
      catOf[id] = c;
    }),
  );
  const esiste = id => !!TOOLS[id] && !!T[id];
  const vai = id => e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    // il riquadro si vede premuto nel fotogramma prima dello strumento (vedi navHandler)
    const r = e.currentTarget;
    r?.classList.add('apre');
    setTimeout(() => r?.classList.remove('apre'), 700);
    Flow.go(id);
  };
  const qOf = id =>
    foldText(
      [
        T[id][0],
        T[id][1],
        TOOLS[id].title,
        TOOLS[id].short,
        TOOLS[id].desc,
        (typeof INTENTS !== 'undefined' && INTENTS.find(y => y[0] === id)?.[1]) || '',
        Moduli.CMD_SYNONYMS?.[id] || '',
      ].join(' '),
    );

  /* ---------- le illustrazioni: entrano quando il riquadro si avvicina ---------- */
  let io = null,
    vista = null,
    fuori = null;
  const osservate = new WeakSet();
  // con le animazioni spente ogni scena si ferma sul suo istante più chiaro (secondi dall'inizio del ciclo di 4,4 s):
  // scelti guardando ogni scena in sei istanti; quasi sempre 2,9 s, quando il risultato è completo e si legge tutto
  const FERMO = { ordina: 4.0 };
  // ogni scena è disegnata su 260×120, ma il disegno vero può essere più stretto o sporgere: data-b del .o-ic dice dove
  // arriva in tutto il ciclo (sinistra, alto, destra, basso; lo controlla la prova «scene»). La scala lo fa stare intero nel
  // riquadro, in larghezza E in altezza, e --x/--y lo centrano. Nessuna scala minima: sul telefono tagliava le scene
  const MARGINE = 16;
  // la misura arriva da ResizeObserver (borderBoxSize): getBoundingClientRect dopo una scrittura di --s faceva
  // ricalcolare lo stile a ogni scena (12 volte di fila al ritorno alla home)
  const scala = (el, b) => {
    const w = b ? b.inlineSize : el.offsetWidth,
      h = b ? b.blockSize : el.offsetHeight;
    if (w < 10 || h < 10) return;
    const [x0, y0, x1, y1] = (el.firstElementChild?.dataset.b || '0,0,260,120').split(',');
    const v = Math.min(1.7, (w - MARGINE) / (x1 - x0), (h - MARGINE) / (y1 - y0)).toFixed(3);
    if (el.style.getPropertyValue('--s') === v) return;
    el.style.setProperty('--s', v);
    el.style.setProperty('--x', 130 - (+x0 + +x1) / 2 + 'px');
    el.style.setProperty('--y', 60 - (+y0 + +y1) / 2 + 'px');
  };
  const ro = 'ResizeObserver' in window ? new ResizeObserver(es => es.forEach(e => scala(e.target, e.borderBoxSize?.[0]))) : null;
  function riempi(el) {
    if (el.dataset.ill === '1') return;
    el.dataset.ill = '1';
    // le scene arrivano col loro modulo (dati, fuori dall'avvio): a pagina ferma sono già lì, si riempiono quando la scheda si avvicina
    const metti = ill => {
      const html = ill[el.dataset.id];
      if (!html) return;
      el.innerHTML = html;
      // con ResizeObserver la prima misura arriva dopo l'impaginazione del fotogramma (nessuna impaginazione in più)
      if (ro) ro.observe(el);
      else scala(el);
    }; // testo fisso del programma, nessun dato dell'utente
    if (Moduli.ORBITA_ILL) metti(Moduli.ORBITA_ILL);
    else
      carica('ORBITA_ILL')
        .then(m => metti(m.ORBITA_ILL))
        .catch(() => {});
    el.style.setProperty('--fermo', (FERMO[el.dataset.id] ?? 2.9) + 's'); // il fotogramma da mostrare se le animazioni sono spente
  }
  function osserva(root) {
    const els = root.querySelectorAll('.orb-il:not([data-ill="1"])');
    if (!('IntersectionObserver' in window)) {
      els.forEach(riempi);
      return;
    }
    io =
      io ||
      new IntersectionObserver(
        es =>
          es.forEach(e => {
            if (e.isIntersecting) {
              io.unobserve(e.target);
              riempi(e.target);
            }
          }),
        { rootMargin: '600px 0px' },
      );
    els.forEach(el => io.observe(el));
    // le scene si muovono solo quando si vedono: fuori dallo schermo restano ferme (meno lavoro per il computer)
    vista = vista || new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('in-vista', e.isIntersecting)), { rootMargin: '80px 0px' });
    root.querySelectorAll('.orb-persp').forEach(el => vista.observe(el));
    // anche le scene dei riquadri: una scena fuori dallo schermo che si muove (dentro content-visibility, che non la
    // disegna) costringe Chrome a ricalcolare a ogni fotogramma tutte le animazioni della pagina, anche mentre si scorre.
    // Classe o-fuori e non in-vista: chi la riceve fa ricalcolare tutta la sua scena, e solo quella
    // Mentre si scorre, una scena che entra resta ferma e parte quando ci si ferma (250 ms senza scorrere): farle partire
    // tutte durante lo scorrimento faceva ricalcolare lo stile di ogni loro pezzo a ogni fotogramma
    if (!fuori) {
      let ultimo = 0,
        t = 0;
      const viste = new Set();
      const parti = () => {
        t = 0;
        if (performance.now() - ultimo < 240) return void (t = setTimeout(parti, 250));
        viste.forEach(el => el.classList.remove('o-fuori'));
      };
      addEventListener('scroll', () => (ultimo = performance.now()), { passive: true, capture: true });
      fuori = new IntersectionObserver(
        es =>
          es.forEach(e => {
            const el = e.target;
            if (!e.isIntersecting) {
              viste.delete(el);
              el.classList.add('o-fuori');
              return;
            }
            viste.add(el);
            if (performance.now() - ultimo >= 240) return el.classList.remove('o-fuori');
            el.classList.add('o-fuori');
            t = t || setTimeout(parti, 250);
          }),
        { rootMargin: '40px 0px' },
      );
    }
    // ferme fin dall'inizio: content-visibility le disegna prima che l'osservatore dica che si vedono
    root.querySelectorAll('.orb-il').forEach(el => osservate.has(el) || (osservate.add(el), el.classList.add('o-fuori'), fuori.observe(el)));
  }

  /* ---------- un riquadro ---------- */
  function riquadro(id, sz, { lista = false } = {}) {
    const c = catOf[id],
      [n, d] = T[id];
    const nuovo = typeof Scoperta !== 'undefined' ? Scoperta.bollino(id) : null;
    const a = h(
      'a',
      {
        class: (lista ? 'intent tl ' : 'orb-pop ') + 'orb-bx' + (sz ? ' ' + sz : ''),
        href: urlFor(id),
        draggable: 'false',
        dataset: { id },
        title: TOOLS[id].desc,
        style: { '--c': HUE[c[3]] },
        onclick: vai(id),
      },
      h(
        'span',
        { class: 'orb-tx' },
        h(
          'span',
          { class: 'orb-tgr' },
          h('span', { class: 'orb-tg' }, h('span', { class: 't-ic', 'aria-hidden': 'true' }, ic(TOOLS[id].icon, 13)), c[2]),
          nuovo,
        ),
        h('span', { class: 'orb-bt' }, n),
        h('span', { class: 'orb-bd' }, d),
      ),
      h('span', { class: 'orb-ar', 'aria-hidden': 'true' }, ic('arrow', 16)),
      h('span', { class: 'orb-il', dataset: { id }, 'aria-hidden': 'true' }),
      h('span', { class: 'led', 'aria-hidden': 'true' }),
    );
    dropOpens(a, id);
    if (!lista) return a;
    const w = h('div', { class: 'tl-w orb-w' + (sz ? ' ' + sz : '') + (typeof Favs !== 'undefined' && Favs.has(id) ? ' fav' : ''), dataset: { id } }, a);
    if (typeof Favs !== 'undefined') w.append(favStar(id));
    return w;
  }
  // mosaico senza buchi su 4 colonne: il primo grande, gli altri piccoli, quanti basta allargati per chiudere le righe
  function mosaico(ids) {
    const n = ids.length;
    if (n <= 2) return ids.map(id => [id, 'w2']);
    const larghi = (4 - ((4 + n - 1) % 4)) % 4;
    return ids.map((id, i) => [id, i === 0 ? 'w2 h2' : i >= n - larghi ? 'w2' : '']);
  }

  /* ---------- l'orbita ---------- */
  // il file entra nel disco: gli anelli vengono risucchiati, poi il file si apre al centro (senza animazioni: subito)
  const fermo = () => document.documentElement.dataset.anim === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function assorbi(files) {
    if (!files.length) return;
    const hero = document.querySelector('.orb-hero');
    if (!hero || fermo() || hero.classList.contains('orb-open')) return Flow.homeAdd(files);
    hero.classList.add('orb-absorb');
    setTimeout(() => {
      Flow.homeAdd(files);
      setTimeout(() => hero.classList.remove('orb-absorb'), 2500);
    }, 640);
  }
  function hero() {
    const pick = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      class: 'orb-input',
      onchange: () => {
        const f = [...pick.files];
        pick.value = '';
        if (f.length) assorbi(f);
      },
    });
    // posizione ferma (animazioni spente): le funzioni stanno sull'arco davanti e ai lati, mai dietro al disco, e la
    // disposizione è speculare. Sul computer l'anello interno tiene 8 funzioni in quattro coppie; la nona scende
    // sull'anello esterno, nel punto più basso davanti a tutto. Sul telefono (un solo anello) 6 icone simmetriche.
    // sul telefono (un solo anello) sei funzioni invece di nove: ognuna ha sotto il suo nome, e nove nomi si coprivano ai lati
    const tel = typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches;
    const L1 = RING1.filter(esiste).slice(0, tel ? 6 : undefined),
      L2 = RING2.filter(esiste),
      giro = (da, arco, n, k) => (da + (arco / n) * (k + 0.5)) % 360;
    const POS = {},
      n2 = L2.length + 1,
      mezzo = Math.floor(n2 / 2),
      sesta = L1[L1.length - 1];
    L1.slice(0, -1).forEach((id, i) => {
      POS[id] = { a: giro(325, 250, L1.length - 1, i) };
    });
    L2.forEach((id, j) => {
      POS[id] = { a: giro(290, 320, n2, j < mezzo ? j : j + 1) };
    });
    POS[sesta] = { a: giro(290, 320, n2, mezzo), fuori: true };
    L1.forEach((id, i) => {
      POS[id].m = giro(315, 270, L1.length, i);
    });
    const chip = (id, i, n, cls) => {
      const c = catOf[id],
        f = POS[id] || { a: 0, m: 0 };
      return h(
        'div',
        {
          class: 'orb-slot',
          style: {
            '--a': (360 / n) * i + 'deg',
            '--as': f.a.toFixed(1) + 'deg',
            '--asm': (f.m ?? f.a).toFixed(1) + 'deg',
            ...(f.fuori ? { '--rs': 'var(--r2s)' } : {}),
          },
        },
        h(
          'div',
          { class: 'orb-face' },
          h(
            'a',
            {
              class: 'orb-pill',
              href: urlFor(id),
              draggable: 'false',
              dataset: { id, n: PAROLA[id] || (CORTO[id] || T[id][0]).split(' ')[0] },
              style: { '--c': HUE[c[3]] },
              title: 'Apri ' + T[id][0],
              onclick: vai(id),
            },
            h('i', { 'aria-hidden': 'true' }, ic(TOOLS[id].icon, 14)),
            CORTO[id] || T[id][0],
            h('em', {}, '· apri'),
          ),
        ),
      );
    };
    const ringPill = el => {
      el.querySelectorAll('.orb-pill').forEach(p => dropOpens(p, p.dataset.id));
      return el;
    };
    const ring = (ids, cls) => {
      const L = ids.filter(esiste);
      return h(
        'div',
        { class: 'orb-ring ' + cls },
        L.map((id, i) => chip(id, i, L.length, cls)),
      );
    };
    const disc = h(
      'div',
      { class: 'orb-disc' },
      h(
        'div',
        { class: 'orb-disc-in' },
        h('span', { class: 'orb-pulse', 'aria-hidden': 'true' }),
        ic('upload', 34),
        h('b', { class: 'orb-disc-t' }, h('span', { class: 'dz-mouse' }, 'Trascina qui il tuo file'), h('span', { class: 'dz-touch' }, 'Apri un documento')),
        h('button', { type: 'button', class: 'orb-pick', onclick: () => pick.click() }, IS_TOUCH ? 'Scegli il file' : 'Scegli dal computer'),
        typeof cameraButton === 'function' && IS_TOUCH ? cameraButton(f => assorbi(f), { label: 'Fotografa', cls: 'orb-cam' }) : null,
      ),
      pick,
    );
    // tutta la sfera sceglie il file, non solo il pulsante bianco (il pulsante resta per la tastiera e i lettori di schermo;
    // «Fotografa» fa la sua parte). Il selettore nascosto sta accanto alla sfera, non dentro: un clic su un contenitore
    // che «riclicca» un proprio discendente non apre la finestra dei file in Chrome
    disc.firstChild.addEventListener('click', e => {
      if (!e.target.closest('button,a,input,label')) pick.click();
    });
    const stage = h(
      'div',
      { class: 'orb-persp' },
      h(
        'div',
        { class: 'orb-stage' },
        h('div', { class: 'orb-track t1' }),
        h('div', { class: 'orb-track t2' }),
        ringPill(ring(L1, 'r1')),
        ringPill(ring(RING2, 'r2')),
        disc,
      ),
    );
    // al passaggio del mouse (o con Tab) l'orbita rallenta dolcemente fino a fermarsi, e riparte allo stesso modo
    const giri = () => stage.getAnimations({ subtree: true }).filter(a => /orb-spin|orb-counter/.test(a.animationName || ''));
    let vel = 1,
      raf = 0,
      inVista = true,
      fermo = false;
    // fuori dallo schermo l'orbita si ferma (nessun lavoro per ciò che non si vede) e riparte dov'era quando torna
    if (typeof IntersectionObserver !== 'undefined')
      (stage.io = new IntersectionObserver(([e]) => {
        inVista = e.isIntersecting;
        giri().forEach(a => {
          if (!inVista || fermo) a.pause();
          else if (vel > 0.002) {
            a.playbackRate = vel;
            a.play();
          }
        });
      })).observe(stage);
    // ferma o fa ripartire i giri da fuori (la ricerca, mentre si scrive): il CSS non basta, perché dopo play() le
    // animazioni non ascoltano più animation-play-state
    stage.fermo = si => {
      fermo = si;
      giri().forEach(a => {
        if (si) a.pause();
        else if (inVista && vel > 0.002) {
          a.playbackRate = vel;
          a.play();
        }
      });
    };
    function verso(meta, durata) {
      cancelAnimationFrame(raf);
      const da = vel,
        t0 = performance.now(),
        L = giri();
      if (!L.length) {
        vel = meta;
        return;
      }
      if (meta > 0 && inVista && !fermo)
        L.forEach(a => {
          if (a.playState === 'paused') {
            a.playbackRate = Math.max(vel, 0.001);
            a.play();
          }
        });
      const passo = now => {
        const x = Math.min(1, (now - t0) / durata),
          e = meta < da ? 1 - Math.pow(1 - x, 3) : x * x * (3 - 2 * x); // frenata morbida, ripartenza dolce
        vel = da + (meta - da) * e;
        L.forEach(a => {
          if (vel <= 0.002 && meta === 0 && x === 1) a.pause();
          else a.playbackRate = Math.max(vel, 0.001);
        });
        if (x < 1) raf = requestAnimationFrame(passo);
      };
      raf = requestAnimationFrame(passo);
    }
    const suPill = e => !!e.target.closest?.('.orb-pill'),
      versoPill = e => !!e.relatedTarget?.closest?.('.orb-pill');
    stage.addEventListener('pointerover', e => {
      if (suPill(e) && e.pointerType !== 'touch') verso(0, 700);
    });
    stage.addEventListener('pointerout', e => {
      if (suPill(e) && !versoPill(e)) verso(1, 1100);
    });
    stage.addEventListener('focusin', e => {
      if (suPill(e)) verso(0, 500);
    });
    stage.addEventListener('focusout', e => {
      if (suPill(e) && !versoPill(e)) verso(1, 1100);
    });
    // il file lasciato sul disco (o sull'orbita) va al riquadro del file, come sempre
    stage.addEventListener('dragover', e => {
      if ([...(e.dataTransfer?.types || [])].includes('Files')) {
        e.preventDefault();
        stage.classList.add('over');
      }
    });
    stage.addEventListener('dragleave', e => {
      if (!stage.contains(e.relatedTarget)) stage.classList.remove('over');
    });
    stage.addEventListener('drop', e => {
      e.preventDefault();
      stage.classList.remove('over');
      assorbi([...(e.dataTransfer?.files || [])]);
    });
    const guide = TOOLS.assistente
      ? h(
          'a',
          { class: 'intent guide orb-guide', href: urlFor('assistente'), draggable: 'false', dataset: { id: 'assistente' }, onclick: vai('assistente') },
          h('span', { class: 't-ic', 'aria-hidden': 'true' }, ic('spark', 14)),
          h('span', {}, 'Non sai cosa ti serve? Ti guido io'),
          ic('arrow', 14),
        )
      : null;
    if (guide) dropOpens(guide, 'assistente');
    // il numero dei servizi si conta: cresce da solo a ogni strumento nuovo
    const N = new Set(CAT.flatMap(c => c[5]).filter(esiste)).size;
    return h(
      'section',
      { class: 'hero orb-hero' },
      h('span', { class: 'orb-blob b1', 'aria-hidden': 'true' }),
      h('span', { class: 'orb-blob b2', 'aria-hidden': 'true' }),
      h('span', { class: 'orb-blob b3', 'aria-hidden': 'true' }),
      h('h1', {}, 'Ogni documento, ', h('em', {}, 'a 360°.')),
      h(
        'p',
        { class: 'orb-sub' },
        IS_SITE
          ? `PDF, scansioni, fatture, bilanci e contratti: ${N} strumenti nel browser, senza caricare i file.`
          : `PDF, scansioni, fatture, bilanci e contratti: ${N} strumenti su questo dispositivo.`,
      ),
      stage,
      h('div', { class: 'orb-find' }, homeSearch(), guide),
      h(
        'nav',
        { class: 'orb-jump', 'aria-label': 'Vai ai servizi' },
        h(
          'a',
          {
            href: '#orb-top',
            onclick: e => {
              e.preventDefault();
              document.getElementById('orb-top')?.scrollIntoView({ behavior: 'smooth' });
            },
          },
          titoloTop(primi().miei),
        ),
        h('span', { 'aria-hidden': 'true' }, '·'),
        h(
          'a',
          {
            href: '#orb-tutti',
            onclick: e => {
              e.preventDefault();
              document.getElementById('orb-tutti')?.scrollIntoView({ behavior: 'smooth' });
            },
          },
          `Tutti i ${N} servizi, per categoria o per attività`,
        ),
      ),
    );
  }

  /* ---------- passa i file sulla tua rete: la chat dello studio (il telefono entra dalla chat, col QR dello studio) ---------- */
  function rete() {
    if (!TOOLS.passa) return null;
    const card = (k, tag, titolo, testo, azione, apri) => {
      const a = h(
        'a',
        {
          class: 'orb-net-c',
          href: urlFor('passa') + '#rete',
          draggable: 'false',
          onclick: e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
            e.preventDefault();
            apri();
          },
        },
        h('span', { class: 'orb-il orb-net-il', dataset: { id: 'net_' + k }, 'aria-hidden': 'true' }),
        h(
          'span',
          { class: 'orb-net-t' },
          h('span', { class: 'orb-net-k' }, tag),
          h('b', {}, titolo),
          h('span', {}, testo),
          h('span', { class: 'orb-net-go' }, azione, ic('arrow', 15)),
        ),
      );
      return a;
    };
    return h(
      'section',
      { class: 'orb-net', 'aria-labelledby': 'orb-net-h' },
      h(
        'div',
        { class: 'orb-net-h' },
        h('h2', { id: 'orb-net-h' }, 'Passa i file sulla tua rete'),
        h('p', {}, 'Diretti da un dispositivo all’altro, cifrati. Niente cloud, niente cavi, niente account.'),
      ),
      h(
        'div',
        { class: 'orb-net-l' },
        card(
          'pc',
          'TRA COLLEGHI',
          'Chat e file con i colleghi',
          'La chat dello studio: messaggi e file ai colleghi (anche a chi ha il computer spento), schermo condiviso e compiti.',
          'Apri la chat dello studio',
          () => {
            location.hash = 'rete';
          },
        ),
      ),
    );
  }

  /* ---------- i più usati ----------
     Chi torna trova per primi i suoi: i preferiti, poi quelli aperti di recente, e i più usati da tutti a riempire. L'ordine
     dei recenti è quello fisso delle categorie, non quello d'uso: le schede non si spostano a ogni ritorno. */
  const TUOI = 3; // da quanti strumenti suoi il titolo dice «I tuoi strumenti»
  function primi() {
    const pref = typeof Favs !== 'undefined' ? Favs.list().filter(esiste) : [];
    const ordine = CAT.flatMap(c => c[5]);
    const rec = (typeof Recents !== 'undefined' ? Recents.get() : []).filter(id => esiste(id) && !pref.includes(id));
    const suoi = [...pref, ...rec.slice(0, Math.max(0, TOP.length - pref.length)).sort((a, b) => ordine.indexOf(a) - ordine.indexOf(b))];
    const comuni = TOP.map(([id]) => id).filter(id => esiste(id) && !suoi.includes(id));
    return { ids: [...suoi, ...comuni].slice(0, TOP.length), miei: suoi.length >= TUOI };
  }
  const titoloTop = miei => (miei ? 'I tuoi strumenti' : 'I più usati');
  function top() {
    const { ids, miei } = primi();
    const box = h(
      'section',
      { class: 'orb-sec', id: 'orb-top', 'aria-labelledby': 'orb-top-h', dataset: { ids: ids.join() + (miei ? '+' : '') } },
      h(
        'div',
        { class: 'orb-sec-h' },
        h('h2', { id: 'orb-top-h' }, titoloTop(miei)),
        h('p', {}, 'Ogni riquadro mostra cosa succede al tuo file. Clicca per aprire lo strumento, oppure trascinaci sopra il file.'),
      ),
      h(
        'div',
        { class: 'orb-bento' },
        ids.map((id, i) => riquadro(id, TOP[i][1])),
      ),
    );
    return box;
  }

  /* ---------- tutti i servizi: per categoria o per attività ---------- */
  const VISTA = { modo: null, cat: 'converti', att: null };
  function tutti() {
    const prof = typeof Prefs !== 'undefined' ? Prefs.profile() : null;
    const atts = (typeof PROFILES !== 'undefined' ? PROFILES : []).filter(p => p[3] && p[3].length);
    if (prof && prof[3]?.length && (VISTA.modo === null || VISTA.prof !== prof[0])) {
      VISTA.modo = 'att';
      VISTA.att = prof[0];
      VISTA.prof = prof[0];
    }
    if (!VISTA.modo) VISTA.modo = 'cat';
    if (!VISTA.att) VISTA.att = atts[0]?.[0];
    const cats = CAT.map(c => [c, c[5].filter(esiste)]).filter(([, L]) => L.length);
    // una sezione per categoria e una per attività: si mostra quella scelta; con la ricerca, tutte quelle che trovano qualcosa.
    // Le schede (il lavoro più grande della home) si costruiscono quando servono: subito quelle della sezione che si vede, le
    // altre quando la si sceglie (già col mouse sopra) o quando si cerca. Costruite tutte e nascoste, erano 2.600 elementi su
    // 4.300 e a ogni ritorno alla home il browser ne ricalcolava lo stile
    const gruppi = [
      ...cats.map(([c, L]) => ({ k: 'cat:' + c[0], nome: c[1], L, lista: true })),
      ...atts.map(p => ({ k: 'att:' + p[0], nome: p[1], L: p[3].filter(esiste), lista: false })),
    ];
    gruppi.forEach(g => {
      g.bento = h('div', { class: 'orb-bento' });
      g.sec = h('section', { class: g.lista ? 'tcat orb-grp' : 'orb-grp orb-att', dataset: { k: g.k }, 'aria-label': g.nome, hidden: true }, g.bento);
    });
    // le schede di una sezione si preparano fuori dalla pagina (nessun ricalcolo dello stile) e vi entrano tutte insieme
    const prepara = g => {
      if (g.fatto || g.frag) return;
      g.frag = document.createDocumentFragment();
      g.frag.append(...mosaico(g.L).map(([id, sz]) => riquadro(id, sz, { lista: g.lista })));
    };
    const riempiGruppo = g => {
      if (!g || g.fatto) return;
      prepara(g);
      g.fatto = true;
      // preferiti cambiati mentre le schede aspettavano fuori dalla pagina
      if (typeof Favs !== 'undefined')
        g.frag.querySelectorAll('.tl-w').forEach(w => {
          const on = Favs.has(w.dataset.id);
          if (w.classList.contains('fav') !== on) {
            w.classList.toggle('fav', on);
            w.querySelector('.fav-star')?.replaceWith(favStar(w.dataset.id));
          }
        });
      g.bento.append(g.frag);
      g.frag = null;
    };
    const titolo = h('h3', {}),
      conta = h('span', {});
    const none = h('p', { class: 'tcat-none', hidden: true });
    const modo = h('div', { class: 'orb-mode', role: 'tablist', 'aria-label': 'Come vuoi vederli' });
    const scelte = h('div', { class: 'orb-choices' });
    const box = h(
      'section',
      { class: 'intents orb-sec orb-tutti', id: 'orb-tutti', 'aria-labelledby': 'intents-h' },
      h('div', { class: 'orb-sec-h' }, h('h2', { id: 'intents-h' }, 'Tutti i servizi'), modo),
      scelte,
      h('div', { class: 'orb-sel-h' }, titolo, conta),
      none,
      h(
        'div',
        { class: 'tcats' },
        gruppi.map(g => g.sec),
      ),
    );
    let gia = false;
    function mostra() {
      // dalla seconda volta (scelta di una categoria o di un'attività) i riquadri entrano uno dopo l'altro; all'apertura no:
      // sono sotto la piega e la loro animazione raddoppiava il lavoro di stile dell'avvio sul telefono
      if (gia) box.classList.add('orb-scelta');
      gia = true;
      // le schede si ridisegnano: chi le usa con la tastiera resta sulla scheda che ha scelto
      const f = document.activeElement,
        chi = f && (scelte.contains(f) || modo.contains(f)) ? f.dataset.k : null;
      const k = VISTA.modo === 'cat' ? 'cat:' + VISTA.cat : 'att:' + VISTA.att;
      riempiGruppo(gruppi.find(g => g.k === k));
      box.querySelectorAll('.orb-grp').forEach(s => {
        s.hidden = s.dataset.k !== k;
      });
      box.querySelectorAll('.tl-w').forEach(w => {
        w.hidden = false;
      });
      const c = cats.find(([x]) => x[0] === VISTA.cat),
        p = atts.find(x => x[0] === VISTA.att);
      titolo.textContent = VISTA.modo === 'cat' ? c?.[0][1] || '' : p?.[1] || '';
      conta.textContent =
        VISTA.modo === 'cat'
          ? plural(c?.[1].length || 0, 'servizio', 'servizi')
          : plural(p?.[3].filter(esiste).length || 0, 'servizio', 'servizi') + ' per chi fa questo lavoro';
      modo.replaceChildren(
        ...[
          ['cat', 'Per categoria'],
          ['att', 'Per attività'],
        ].map(([m, t]) =>
          h(
            'button',
            {
              type: 'button',
              role: 'tab',
              dataset: { k: 'm:' + m },
              class: VISTA.modo === m ? 'on' : '',
              'aria-selected': String(VISTA.modo === m),
              onclick: () => {
                VISTA.modo = m;
                mostra();
              },
            },
            t,
          ),
        ),
      );
      scelte.replaceChildren(
        VISTA.modo === 'cat'
          ? h(
              'div',
              { class: 'orb-cats', role: 'tablist', 'aria-label': 'Categorie' },
              cats.map(([c, L]) =>
                h(
                  'button',
                  {
                    type: 'button',
                    role: 'tab',
                    dataset: { k: 'c:' + c[0] },
                    class: 'orb-cat' + (c[0] === VISTA.cat ? ' on' : ''),
                    style: { '--c': HUE[c[3]] },
                    'aria-selected': String(c[0] === VISTA.cat),
                    onpointerenter: () => prepara(gruppi.find(g => g.k === 'cat:' + c[0])),
                    onclick: () => {
                      VISTA.cat = c[0];
                      mostra();
                    },
                  },
                  h('i', { 'aria-hidden': 'true' }, ic(c[4], 18)),
                  h('b', {}, c[1]),
                  h('small', {}, plural(L.length, 'servizio', 'servizi')),
                ),
              ),
            )
          : h(
              'div',
              { class: 'orb-acts', role: 'tablist', 'aria-label': 'Attività' },
              atts.map(p =>
                h(
                  'button',
                  {
                    type: 'button',
                    role: 'tab',
                    dataset: { k: 'a:' + p[0] },
                    class: 'orb-act' + (p[0] === VISTA.att ? ' on' : ''),
                    'aria-selected': String(p[0] === VISTA.att),
                    onpointerenter: () => prepara(gruppi.find(g => g.k === 'att:' + p[0])),
                    onclick: () => {
                      VISTA.att = p[0];
                      mostra();
                    },
                  },
                  ic(p[2], 16),
                  p[1],
                  h('small', {}, String(p[3].filter(esiste).length)),
                ),
              ),
            ),
      );
      if (chi) box.querySelector(`[data-k="${chi}"]`)?.focus({ preventScroll: true });
      if (box.isConnected) osserva(box);
    }
    mostra();
    box.dataset.pieno = '1'; // pronta: lo aspettano le prove
    // la pagina già scritta per i motori di ricerca (tools/prerender.js) porta i collegamenti a tutti gli strumenti
    box.addEventListener('completa', () => gruppi.forEach(g => g.lista && riempiGruppo(g)));
    // ricerca dal vivo (la casella è nell'orbita): le parole restringono l'elenco su tutte le categorie
    queueMicrotask(() => {
      const input = document.querySelector('.orb-hero .home-search-input');
      // i sinonimi della ricerca arrivano col loro modulo: si chiedono appena si mette il cursore nella casella e, se
      // si scrive prima che ci siano, la ricerca si ripete da sola quando arrivano (stessi risultati di sempre)
      const sinonimi = () =>
        Moduli.CMD_SYNONYMS
          ? null
          : carica('CMD_SYNONYMS').then(
              () => {
                if (input.value.trim()) input.dispatchEvent(new Event('input'));
              },
              () => {},
            );
      input?.addEventListener('focus', sinonimi, { once: true });
      // mentre si scrive orbita e logo si fermano: ogni tasto ricalcola lo stile e con loro in moto Chrome ricalcolava
      // anche le loro animazioni a ogni ricalcolo; ripartono un secondo dopo l'ultimo tasto
      let ferma = 0;
      const fermi = si => {
        const persp = input.closest('.orb-hero')?.querySelector('.orb-persp');
        // sul logo e non su tutta la barra: «.barra.x .logo-live *» ricalcolava ogni elemento della barra a ogni cambio
        // (classe diversa da quella dell'orbita: con lo stesso nome, la regola del logo con «*» ricalcolava tutta l'orbita)
        persp?.classList.toggle('o-ferma', si);
        document.querySelector('.topbar .logo-live')?.classList.toggle('l-ferma', si);
        persp?.fermo?.(si); // fermo è di .orb-persp (la «stage» di hero())
      };
      // l'elenco si restringe subito al primo tasto e poi al massimo ogni 150 ms, più una volta alla fine: chi scrive veloce
      // non rifà gruppi e schede a ogni lettera (ogni passata ricalcola lo stile dei risultati), chi scrive piano li vede
      // cambiare a ogni tasto come prima
      let ultimo = -1e9,
        dopo = 0;
      input?.addEventListener('input', () => {
        if (!ferma) fermi(true);
        clearTimeout(ferma);
        ferma = setTimeout(() => {
          ferma = 0;
          fermi(false);
        }, 1000);
        clearTimeout(dopo);
        const ora = performance.now();
        if (ora - ultimo > 150) filtra(ora);
        else dopo = setTimeout(() => filtra(performance.now()), 120);
      });
      const filtra = ora => {
        ultimo = ora;
        const words = foldText(input.value)
          .split(/\s+/)
          .filter(w => w.length > 1);
        if (words.length && !Moduli.CMD_SYNONYMS) sinonimi();
        const qDi = w => w.dataset.q || (Moduli.CMD_SYNONYMS ? (w.dataset.q = qOf(w.dataset.id)) : qOf(w.dataset.id));
        if (!words.length) {
          // la prima lettera non cerca ancora (servono due lettere): se non si stava cercando non c'è niente da rifare
          if (!box.classList.contains('cerca')) return;
          box.classList.remove('cerca');
          none.hidden = true;
          mostra();
          return;
        }
        gruppi.forEach(g => g.lista && riempiGruppo(g));
        box.classList.add('cerca');
        let shown = 0;
        box.querySelectorAll('.tl-w').forEach(w => {
          const q = qDi(w),
            ok = words.every(x => q.includes(x));
          if (w.hidden === ok) w.hidden = !ok; // solo ciò che cambia: un attributo riscritto uguale ricalcola lo stesso
          if (ok) shown++;
        });
        box.querySelectorAll('.orb-grp').forEach(s => {
          const via = !s.classList.contains('tcat') || !s.querySelector('.tl-w:not([hidden])');
          if (s.hidden !== via) s.hidden = via;
        });
        const quanti = plural(shown, 'servizio', 'servizi');
        if (titolo.textContent !== 'Risultati') titolo.textContent = 'Risultati';
        if (conta.textContent !== quanti) conta.textContent = quanti;
        if (none.hidden !== !!shown) none.hidden = !!shown;
        if (!shown)
          none.replaceChildren(
            'Nessuno strumento con queste parole. ',
            h('button', { type: 'button', class: 'linklike', onclick: () => Cmd.show(input.value) }, 'Cerca anche nelle funzioni', ic('arrow', 14)),
          );
        osserva(box);
      };
    });
    return box;
  }
  // modalità leggera per i computer meno potenti: tutto resta (orbita, scene, colori), ma senza gli effetti più cari
  // (nuvole che si spostano, sfondo di documenti in movimento). Si decide da sola: pochi core o poca memoria, oppure
  // fotogrammi lenti nei primi secondi. Non cambia nulla se le animazioni sono spente.
  function leggera() {
    const d = document.documentElement;
    if (d.dataset.leggero) return;
    const nav = navigator,
      poco = (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) || (nav.deviceMemory && nav.deviceMemory <= 4);
    if (poco) {
      d.dataset.leggero = '1';
      if (typeof BgFlow !== 'undefined') BgFlow.apply();
      return;
    }
    let n = 0,
      t0 = 0,
      lenti = 0,
      prev = 0;
    const f = now => {
      if (!t0) t0 = prev = now;
      else {
        if (now - prev > 34) lenti++;
        prev = now;
        n++;
      }
      if (now - t0 < 2000) requestAnimationFrame(f);
      else if (n > 10 && lenti / n > 0.3) {
        d.dataset.leggero = '1';
        if (typeof BgFlow !== 'undefined') BgFlow.apply();
      }
    };
    setTimeout(() => requestAnimationFrame(f), 1200);
  }
  let gia = false;
  function home() {
    leggera();
    // la prima volta «Tutti i servizi» (sotto la piega) si costruisce subito dopo, in un passo a sé: sui telefoni lenti
    // l'apertura non diventa un'attesa lunga, e il primo schermo è identico. Ai ritorni entra insieme al resto: la pagina ha
    // subito la sua altezza, il browser torna una volta sola al punto di prima e le scene in alto non si preparano per niente
    const ritorno = gia;
    gia = true;
    const posto = ritorno ? tutti() : h('div', { class: 'orb-tutti-posto' });
    const parts = [hero(), rete(), top(), posto].filter(Boolean);
    const guarda = () => parts.forEach(p => p.isConnected && osserva(p));
    if (ritorno) {
      requestAnimationFrame(() => requestAnimationFrame(guarda));
      return parts;
    }
    requestAnimationFrame(guarda);
    setTimeout(() => {
      if (!posto.isConnected) return;
      const t = tutti();
      posto.replaceWith(t);
      requestAnimationFrame(() => t.isConnected && osserva(t));
    }, 0);
    return parts;
  }
  // la barra in alto prende il colore dell'orbita finché l'orbita è sullo schermo
  let barra = null;
  // si chiama appena la home è pronta, il cielo si misura al fotogramma dopo: chi intanto apre uno strumento ha già lasciato
  // la home, e la barra non deve prendere le scritte bianche del cielo su una pagina chiara
  function scura(hero) {
    barra?.();
    barra = null;
    const parte = requestAnimationFrame(() => cielo(hero));
    onLeave(() => {
      cancelAnimationFrame(parte);
      barra?.();
      barra = null;
      document.querySelector('.topbar')?.classList.remove('orb-dark', 'orb-cima', 'orb-viva');
      document.querySelector('.topbar .logo-live')?.classList.remove('orb-via');
    });
  }
  function cielo(hero) {
    // in cima la barra è trasparente sul cielo; scorrendo diventa di vetro; finito il cielo (non la sua sfumatura
    // verso la pagina) torna quella di sempre
    // le classi stanno sulla barra: su <body> ricalcolavano lo stile di ogni link e pulsante della pagina
    const tb = document.querySelector('.topbar');
    if (!tb) return;
    let raf = 0;
    const misura = () => {
      raf = 0;
      // la home tenuta da parte non si misura: chiederle lo stile la ricalcolava tutta, nascosta, appena aperto lo strumento
      if (!hero.isConnected || hero.closest('.riposo')) return;
      const r = hero.getBoundingClientRect(),
        sfuma = parseFloat(getComputedStyle(hero, '::before').height) || 0;
      tb.classList.toggle('orb-cima', r.top > -6);
      tb.querySelector('.logo-live')?.classList.toggle('orb-via', tb.getBoundingClientRect().bottom < 0); // barra fuori dallo schermo: il logo si ferma
      tb.classList.toggle('orb-dark', r.bottom - sfuma * 0.6 > 70);
    };
    const cima = () => {
      if (!raf) raf = requestAnimationFrame(misura);
    };
    // tornando in mezzo alla pagina il cielo non c'è: metterlo e toglierlo subito ricalcolava due volte lo stile di tutto
    if (hero.isConnected && hero.getBoundingClientRect().bottom <= 0) misura();
    else {
      tb.classList.add('orb-dark', 'orb-cima');
      cima();
    }
    document.addEventListener('scroll', cima, { capture: true, passive: true });
    addEventListener('resize', cima);
    // le transizioni della barra partono solo dopo il primo disegno: aprendo la home non c'è il lampo chiaro
    let viva = requestAnimationFrame(() => (viva = requestAnimationFrame(() => tb.classList.add('orb-viva'))));
    const ro2 = 'ResizeObserver' in window ? new ResizeObserver(cima) : null;
    ro2?.observe(hero);
    barra = () => {
      // la home resta nella pagina, nascosta: una misura già in coda ridarebbe alla barra le scritte bianche del cielo
      cancelAnimationFrame(raf);
      cancelAnimationFrame(viva);
      document.removeEventListener('scroll', cima, { capture: true });
      removeEventListener('resize', cima);
      ro2?.disconnect();
    };
  }

  /* ---------- il file è sul disco: tutte le funzioni che lo accettano, per categoria ---------- */
  const ETI = { converti: 'Converti', modifica: 'Modifica', pagine: 'Pagine', dati: 'Dati', fisco: 'Fisco', controlla: 'Controlla', veloce: 'Flussi' };
  function funzioni(ids, onPick, cosa, primi = []) {
    const ok = new Set(ids.filter(id => TOOLS[id]));
    const gruppi = CAT.map(c => [c, c[5].filter(id => ok.has(id))]).filter(([, L]) => L.length);
    const altri = [...ok].filter(id => !catOf[id]);
    if (altri.length) gruppi.push([['altri', 'Altri', 'ALTRI', 'violet'], altri]);
    const su = primi.filter(id => ok.has(id));
    let sel = 'tutte',
      n = 0;
    const tile = id => {
      const c = catOf[id] || ['', '', '', 'violet'],
        [t, d] = T[id] || [TOOLS[id].title, TOOLS[id].desc];
      return h(
        'button',
        {
          type: 'button',
          class: 'wb-f',
          dataset: { id },
          style: { '--c': HUE[c[3]], '--i': Math.min(n++, 28) },
          title: TOOLS[id].desc,
          onclick: () => onPick(id),
        },
        h('span', { class: 'wb-f-ic', 'aria-hidden': 'true' }, ic(TOOLS[id].icon, 18)),
        h('span', { class: 'wb-f-t' }, h('b', {}, t), h('span', {}, d)),
        h('span', { class: 'wb-f-go', 'aria-hidden': 'true' }, ic('arrow', 15)),
        h('span', { class: 'led', 'aria-hidden': 'true' }),
      );
    };
    const gruppo = (k, nome, hue, L, testa) =>
      h(
        'section',
        { class: 'wb-f-g', dataset: { k }, style: { '--c': HUE[hue] }, 'aria-label': nome },
        testa ? h('h4', { 'aria-level': '3' }, h('i', { 'aria-hidden': 'true' }), nome, h('span', {}, String(L.length))) : null,
        h('div', { class: 'wb-f-gl' }, L.map(tile)),
      );
    const lista = h('div', { class: 'wb-f-l' });
    // la ricerca: le stesse parole della ricerca generale (Ctrl K), prima le funzioni che lavorano su questo file, poi —
    // a parte — i servizi che chiedono un altro tipo di file (si aprono lo stesso, senza il documento)
    let q = '';
    const cerca = () => {
      n = 0;
      // la classifica della ricerca generale: se non è ancora arrivata, la ricerca si ripete appena c'è
      if (!Moduli.CmdPalette)
        Cmd.prepara().then(
          () => {
            if (q && lista.isConnected) cerca();
          },
          () => {},
        );
      const r = Cmd.rank(q);
      const qui = r.filter(id => ok.has(id)),
        fuori = r.filter(id => !ok.has(id) && TOOLS[id]).slice(0, 6);
      const altro = id =>
        h(
          'a',
          {
            class: 'wb-f-x',
            href: urlFor(id),
            dataset: { id },
            onclick: e => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
              e.preventDefault();
              nav(id);
            },
          },
          h('span', { class: 'wb-f-xi', 'aria-hidden': 'true' }, ic(TOOLS[id].icon, 15)),
          (T[id] || [TOOLS[id].title])[0],
        );
      lista.replaceChildren(
        qui.length ? gruppo('cerca', `Per «${q}»`, 'violet', qui, true) : h('p', { class: 'wb-f-none' }, `Nessuna funzione per «${q}» su ${cosa}.`),
        fuori.length
          ? h(
              'section',
              { class: 'wb-f-g wb-f-altri', 'aria-label': 'Altri servizi' },
              h('h4', { 'aria-level': '3' }, 'Altri servizi, con un altro tipo di file'),
              h('div', { class: 'wb-f-xl' }, fuori.map(altro)),
            )
          : null,
      );
      schede.hidden = true;
    };
    const campo = h('input', {
      type: 'search',
      class: 'wb-f-q',
      placeholder: matchMedia('(max-width: 520px)').matches
        ? 'Cerca cosa fare, es. «comprimere»'
        : 'Cerca cosa fare: «ridurre il peso», «firma», «tabella in Excel»…',
      'aria-label': `Cerca un servizio per ${cosa}`,
      autocomplete: 'off',
      enterkeyhint: 'go',
      oninput: () => {
        q = campo.value.trim();
        if (q) cerca();
        else {
          schede.hidden = false;
          disegna();
        }
      },
      onkeydown: e => {
        if (e.key === 'Escape' && campo.value) {
          e.preventDefault();
          e.stopPropagation();
          campo.value = '';
          q = '';
          schede.hidden = false;
          disegna();
        }
        if (e.key === 'Enter' && q) {
          e.preventDefault();
          lista.querySelector('.wb-f, .wb-f-x')?.click();
        }
      },
    });
    const disegna = () => {
      n = 0;
      const vis = sel === 'tutte' ? gruppi : gruppi.filter(([c]) => c[0] === sel);
      lista.replaceChildren(
        ...(sel === 'tutte' && su.length ? [gruppo('su', 'Consigliati per questo file', 'violet', su, true)] : []),
        ...vis.map(([c, L]) => gruppo(c[0], c[1], c[3], L, sel === 'tutte')),
      );
      schede.querySelectorAll('button').forEach(b => {
        const on = b.dataset.k === sel;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
    };
    const scheda = (k, nome, num, hue) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'wb-f-tab',
          dataset: { k },
          style: hue ? { '--c': HUE[hue] } : null,
          onclick: () => {
            sel = k;
            disegna();
          },
        },
        hue ? h('i', { 'aria-hidden': 'true' }) : null,
        nome,
        h('span', {}, String(num)),
      );
    const schede = h(
      'div',
      { class: 'wb-f-tabs', role: 'tablist', 'aria-label': 'Categorie' },
      scheda('tutte', 'Tutte', ok.size),
      ...(gruppi.length > 1 ? gruppi.map(([c, L]) => scheda(c[0], ETI[c[0]] || c[1], L.length, c[3])) : []),
    );
    disegna();
    return h(
      'section',
      { class: 'wb-fun', 'aria-labelledby': 'wb-fun-h' },
      h(
        'div',
        { class: 'wb-fun-h' },
        h('h3', { id: 'wb-fun-h', 'aria-level': '2' }, `Con ${cosa} puoi`),
        h('span', {}, ok.size === 1 ? '1 funzione' : `${ok.size} funzioni`),
        h('label', { class: 'wb-f-qw' }, ic('search', 18), campo),
      ),
      schede,
      lista,
    );
  }
  // con un file aperto l'orbita lascia il posto al file e alle sue funzioni, nello stesso spazio
  function posa(hero, work) {
    const wb = work.querySelector('.wb');
    if (!wb) return false;
    const aperto = () => !!wb.querySelector(':scope > .wb-doc, :scope > .wb-head');
    const metti = () => {
      const a = aperto();
      if (a && work.parentNode !== hero) hero.insertBefore(work, hero.querySelector('.orb-find'));
      else if (!a && work.parentNode === hero && hero.isConnected) hero.after(work);
      if (a && !hero.classList.contains('orb-open') && hero.classList.contains('orb-absorb')) {
        hero.classList.remove('orb-absorb');
        hero.classList.add('orb-burst');
        setTimeout(() => hero.classList.remove('orb-burst'), 1100);
      }
      hero.classList.toggle('orb-open', a);
    };
    metti();
    const mo = new MutationObserver(metti);
    mo.observe(wb, { childList: true });
    onLeave(() => mo.disconnect());
    return work.parentNode === hero;
  }
  // la home va da parte (mettiInMain): nessun osservatore la guarda mentre è nascosta (le loro misure e getAnimations
  // costringevano il browser a ricalcolarne lo stile, 1.100 elementi)
  function riposa(casa) {
    casa.querySelectorAll('.orb-il').forEach(el => {
      io?.unobserve(el);
      ro?.unobserve(el);
      fuori?.unobserve(el); // e le scene restano come sono: cambiarle adesso rifaceva lo stile di tutte all'apertura
    });
    casa.querySelectorAll('.orb-persp').forEach(el => {
      vista?.unobserve(el);
      el.io?.unobserve(el);
    });
  }
  // ritorno alla home tenuta da parte (showHome): si rifà solo «I più usati» se è cambiato (preferiti, aperti di recente) e
  // si tolgono i bollini «Nuovo» degli strumenti visti nel frattempo
  function ritorna(casa) {
    requestAnimationFrame(() => {
      osserva(casa);
      casa.querySelectorAll('.orb-il[data-ill="1"]').forEach(el => (ro?.observe(el), fuori?.observe(el)));
      casa.querySelectorAll('.orb-persp').forEach(el => el.io?.observe(el));
    });
    const vecchio = casa.querySelector('#orb-top'),
      { ids, miei } = primi();
    if (vecchio && vecchio.dataset.ids !== ids.join() + (miei ? '+' : '')) {
      const n = top();
      vecchio.replaceWith(n);
      requestAnimationFrame(() => n.isConnected && osserva(n));
    }
    if (typeof Scoperta !== 'undefined')
      casa.querySelectorAll('.nuovo-b').forEach(b => Scoperta.nuovo(b.dataset.id) || Scoperta.aggiornato(b.dataset.id) || b.remove());
  }
  return { home, hero, rete, top, tutti, riempi, scura, posa, funzioni, riposa, ritorna, vista: VISTA };
})();
