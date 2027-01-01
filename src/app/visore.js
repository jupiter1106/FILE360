import { DPR, clamp, iconBtn, lazyThumb } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { aggiungiStile, h } from './fondamenta.js';
import { librerie, pdfjsLib } from './librerie.js';
import { azioniDocumento, menuPagina, suPagine } from './menu-pagina.js';
import STILE_DEL_MODULO from '../stile/moduli/app-visore.css';
aggiungiStile(STILE_DEL_MODULO, 'app-visore');
/* su telefono e tablet (stile: data-ferma) l'anteprima resta in vista mentre sotto scorrono le opzioni; sul telefono è larga.
   Vale per il visore e per le anteprime degli altri strumenti (Migliora, Impagina). Rende la funzione che la toglie */
export function anteprimaFerma(ws) {
  const main = document.querySelector('#main'),
    vv = window.visualViewport;
  ws.dataset.ferma = main.dataset.ferma = '';
  // con la tastiera aperta l'anteprima si accorcia, così il campo dove si scrive resta in vista
  const tastiera = () => {
    const su = innerHeight - vv.height > 120 && vv.scale === 1;
    if (su) ws.style.setProperty('--ferma', Math.max(140, Math.round(vv.height * 0.42)) + 'px');
    else ws.style.removeProperty('--ferma');
  };
  vv?.addEventListener('resize', tastiera);
  return () => {
    vv?.removeEventListener('resize', tastiera);
    delete main.dataset.ferma;
  };
}
// telefono di traverso: la pagina intera sarebbe larga un sesto dello schermo, si parte dalla larghezza
const diTraverso = () => (innerWidth <= 980 && innerHeight <= 480) || tablet() || inPiedi();
/* tablet di traverso: si tocca con le dita e lo schermo è largo come un portatile piccolo. La barra del sito, il titolo e i
   comandi dello strumento si stringono (spazio-lavoro.css) e la pagina parte larga, senza miniature. Il computer non c'entra */
export const TABLET = '(min-width:981px) and (max-width:1400px) and (pointer:coarse)';
const tablet = () => matchMedia(TABLET).matches;
// tablet in piedi: anche qui la pagina parte larga quanto lo schermo, e Word, Excel e PowerPoint si guardano uno per volta
export const inPiedi = () => matchMedia('(min-width:641px) and (max-width:980px) and (min-height:700px) and (pointer:coarse)').matches;
// il telefono in verticale: l'anteprima è larga quanto lo schermo (le stesse misure dello stile)
export const anteprimaLarga = () => innerWidth <= 640 && innerHeight >= 500;
/* un elenco lungo è una tappa sola per il tasto Tab (tabindex 0 su una voce, -1 sulle altre): dentro si va con le frecce, Inizio
   e Fine. Dalla voce n di quante rende quella dove andare, o -1 se il tasto non c'entra */
export function conFrecce(e, n, quante) {
  const a = { ArrowDown: n + 1, ArrowUp: n - 1, Home: 0, End: quante - 1 }[e.key];
  if (a == null || !quante || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return -1;
  e.preventDefault();
  e.stopPropagation();
  return (a + quante) % quante;
}
/* Viewer: il visore delle pagine dentro gli strumenti (zoom, sovrapposizioni, miniature) */
/* ---------- viewer (single page with thumbnails, zoom, overlay) ---------- */
export class Viewer {
  constructor(
    doc,
    {
      tools = null,
      onOverlay = null,
      beforeChange = null,
      onChange = null,
      fit = 'page',
      pageSource = null,
      noForms = false,
      menu = true,
      miniature = false,
      azioni = false, // ruota e pagina bianca a vista nella barra della pagina (Modifica)
    } = {},
  ) {
    this.fitMode = fit;
    this.pageSource = pageSource;
    this.noForms = noForms;
    this.doc = doc;
    this.page = 1;
    this.zoom = null;
    this.cur = 1;
    this.k = 1;
    this.rgen = 0;
    Viewer.current = this;
    {
      const wp = typeof Flow !== 'undefined' ? Flow.takeWantPage() : null;
      if (wp) this.page = clamp(wp, 1, doc.numPages);
    }
    this.onOverlay = onOverlay;
    this.accanto = null; // disegna(visore): una seconda pagina accanto, alla stessa misura (passaggi/confronto.js)
    // miniature: la stessa sovrapposizione (numeri, filigrana…) disegnata anche sulle miniature che si vedono
    this.veli = new Map(); // elemento → { i, W, H, k }
    if (miniature) this.vo = new IntersectionObserver(es => es.forEach(e => this.veloInVista(e.target, e.isIntersecting)), { root: null, rootMargin: '200px' });
    this.beforeChange = beforeChange;
    this.onChange = onChange;
    this.canvas = h('canvas', { class: 'v-canvas' });
    this.overlay = h('div', { class: 'v-overlay' });
    this.pageEl = h('div', { class: 'v-page' }, this.canvas, this.overlay);
    this.scroll = h('div', { class: 'v-scroll', tabindex: '0', role: 'region', 'aria-label': 'Pagina del documento' }, this.pageEl);
    // sul tablet di traverso le miniature si aprono e si chiudono toccando il numero della pagina
    const tocca = e => tablet() && (e.type === 'click' || e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), this.conMiniature());
    this.pageLabel = h('span', { class: 'v-pageno', onclick: tocca, onkeydown: tocca });
    this.zoomLabel = h('span', { class: 'v-zoom' });
    this.prevBtn = iconBtn('left', 'Pagina precedente (PagSu)', () => this.go(this.page - 1));
    this.nextBtn = iconBtn('right', 'Pagina successiva (PagGiù)', () => this.go(this.page + 1));
    const nav = h('div', { class: 'v-nav' }, this.prevBtn, this.pageLabel, this.nextBtn);
    const zoom = h(
      'div',
      { class: 'v-zoomctl' },
      iconBtn('zoomout', 'Riduci', () => this.setZoom(this.cur / 1.25)),
      this.zoomLabel,
      iconBtn('zoomin', 'Ingrandisci', () => this.setZoom(this.cur * 1.25)),
      iconBtn('fit', 'Adatta: larghezza o pagina intera', () => this.adatta()),
    );
    this.bar = tools ? h('div', { class: 'v-bar' }, h('div', { class: 'v-tools' }, tools)) : null;
    // un tasto per le azioni sulla pagina, che il tasto destro o la pressione lunga non fanno scoprire da soli:
    // al tocco sempre, col mouse compare passando sul visore (menu-pagina.css)
    const altro = menu
      ? [
          h(
            'span',
            { class: 'v-altro' },
            h('span', { class: 'vsep' }),
            iconBtn('more', 'Azioni sulla pagina (anche col tasto destro)', ev => {
              const r = ev.currentTarget.getBoundingClientRect();
              menuPagina({ n: this.page, N: this.doc.numPages, doc: this.doc }, r.left, r.top);
            }),
          ),
        ]
      : [];
    const fai = f => () => f(azioniDocumento(this.page, this.doc));
    const rapide = azioni
      ? h(
          'div',
          { class: 'v-rapide', role: 'group', 'aria-label': 'Pagina che stai guardando' },
          h('span', { class: 'vsep' }),
          iconBtn(
            'rotl',
            'Ruota la pagina a sinistra',
            fai(A => A.ruota(-90)),
          ),
          iconBtn(
            'rotate',
            'Ruota la pagina a destra',
            fai(A => A.ruota(90)),
          ),
          iconBtn(
            'blank',
            'Aggiungi una pagina bianca dopo questa',
            fai(A => A.bianca()),
          ),
        )
      : null;
    this.float = h('div', { class: 'v-float' }, nav, h('span', { class: 'vsep' }), zoom, rapide, ...altro);
    this.thumbs = h('div', {
      class: 'v-thumbs',
      onkeydown: e => {
        const n = this.thumbBtns.indexOf(e.target),
          a = n < 0 ? -1 : conFrecce(e, n, this.thumbBtns.length);
        if (a < 0) return;
        this.go(a + 1);
        this.thumbBtns[a].focus();
      },
    });
    this.thumbBtns = [];
    this.velate = miniature;
    this.fascia(false);
    this.daFare = true; // le miniature si disegnano dopo la prima pagina (render)
    this.el = h('div', { class: 'viewer' }, this.thumbs, h('div', { class: 'v-main' }, this.bar, this.scroll, this.float));
    // tasto destro (o pressione lunga) sulla pagina o su una miniatura: le azioni sulla pagina (menu-pagina.js)
    if (menu)
      suPagine(this.el, ev => {
        const th = ev.target.closest?.('.v-th'),
          n = th ? this.thumbBtns.indexOf(th) + 1 : ev.target.closest?.('.v-page, .v-scroll') ? this.page : 0;
        return n ? { n, N: this.doc.numPages, doc: this.doc } : null;
      });
    this.rt = 0;
    this.ro = new ResizeObserver(() => {
      this.posto();
      if (this.zoom == null) {
        clearTimeout(this.rt);
        // il primo avviso arriva appena montato: se il posto è quello della pagina già disegnata (o che si sta disegnando) non si rifà
        this.rt = setTimeout(() => this.spazio() !== this.mis && this.render(), 120);
      }
    });
    this.ro.observe(this.scroll);
  }
  // le miniature, una per pagina: quelle che ci sono già si ridisegnano al loro posto (disegna: subito, o quando si richiama)
  fascia(disegna = true) {
    const N = this.doc.numPages;
    while (this.thumbBtns.length > N) this.thumbBtns.pop().remove();
    for (let i = 1; i <= N; i++) {
      let b = this.thumbBtns[i - 1];
      if (!b) {
        const c = h('canvas');
        b = h('button', { class: 'v-th', tabindex: i === this.page ? 0 : -1, onclick: () => this.go(i) }, this.velate ? this.conVelo(c, i) : c, String(i));
        this.thumbBtns.push(b);
        this.thumbs.append(b);
      }
      if (disegna) lazyThumb(this.doc.pdfjs, i, b.querySelector('canvas'), 96, 128);
    }
    // chi le cambia (Modifica: le pagine con le modifiche) rifà le sue dopo
    if (disegna) this.dopoFascia?.();
  }
  // lo stesso documento dopo un passaggio: si cambia sotto gli occhi, senza rifare il visore (chi chiama chiude quello di prima)
  // prima la pagina che si guarda; le miniature, che impegnano lo stesso motore, subito dopo
  // prima: che cosa mettere intorno alla pagina prima di disegnarla (il confronto: così si disegna una volta sola)
  cambia(doc, prima) {
    this.doc = doc;
    this.page = clamp(Flow.takeWantPage() || this.page, 1, doc.numPages);
    this.fascia(false);
    this.daFare = true;
    prima?.();
    const pagina = this.render();
    this.thumbBtns[this.page - 1].scrollIntoView({ block: 'nearest' });
    return pagina;
  }
  toPt(e) {
    const r = this.overlay.getBoundingClientRect();
    return { x: (e.clientX - r.left) / this.cur, y: (e.clientY - r.top) / this.cur };
  }
  go(n) {
    n = clamp(n, 1, this.doc.numPages);
    if (n === this.page) return;
    this.beforeChange?.();
    this.page = n;
    this.render();
    if (!this.qui()) this.scroll.scrollTop = 0;
    this.thumbBtns[n - 1]?.scrollIntoView({ block: 'nearest' });
  }
  /* l'anteprima ferma in alto (anteprimaFerma); mostra(0…1) porta in vista il punto della pagina che si sta cambiando
     (0 in alto, 1 in fondo) */
  ferma(ws) {
    this.lascia = anteprimaFerma(ws);
  }
  qui() {
    return !!this.lascia && (anteprimaLarga() || inPiedi());
  }
  mostra(punto, subito = false) {
    this.punto = punto;
    if (this.qui() && this.vw) this.centra(punto * this.pageEl.offsetHeight, subito);
  }
  // un dato trovato: la pagina n, con il punto y (in punti) in vista
  vedi(n, y) {
    if (n === this.page && this.vw) return this.centra(y * this.cur);
    this.vai = y;
    this.go(n);
  }
  centra(y, subito = false) {
    const s = this.scroll,
      alta = s.clientHeight - parseFloat(getComputedStyle(s).paddingBottom);
    s.scrollTo({
      top: this.pageEl.offsetTop + y - alta / 2,
      behavior: subito || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  spazio() {
    return this.scroll.clientWidth + 'x' + this.scroll.clientHeight;
  }
  // poco posto (portatile con menu e pannello aperti): via le miniature, e le barre della pagina e dello strumento
  // diventano piccole; con pochissimo (PDF in Excel) restano solo le pagine. Si ricava dalla larghezza di tutto il visore,
  // che non cambia nascondendo le miniature
  posto() {
    const w = this.el.clientWidth;
    if (!w) return;
    const tab = tablet(),
      senza = w < 450 || (tab && !this.minime),
      n = this.pageLabel;
    n.style.lineHeight = tab ? '44px' : '';
    for (const [k, v] of Object.entries({ role: 'button', tabindex: '0', title: 'Mostra o nascondi le pagine in piccolo', 'aria-expanded': String(!senza) }))
      tab ? n.setAttribute(k, v) : n.removeAttribute(k);
    this.el.toggleAttribute('data-senza-min', senza);
    const resta = senza || !this.thumbs.offsetWidth ? w : w - this.thumbs.offsetWidth;
    this.el.toggleAttribute('data-corta', resta < 410);
    this.el.toggleAttribute('data-senza-rapide', resta < 550);
    this.el.dataset.minima = resta < 265 ? 'pagine' : resta < 320 ? 'zoom' : '';
  }
  conMiniature() {
    this.minime = !this.minime;
    this.posto();
    this.render();
  }
  // la pagina riempie la larghezza se lo strumento lo chiede o se il pannello di destra è chiuso (spazio-lavoro/pannello.js)
  larga(due = !!this.accanto, solo = this.solo()) {
    if (due && !this.modo) return false;
    return this.modo ? this.modo === 'larga' : this.fitMode === 'width' || this.qui() || solo || diTraverso();
  }
  solo() {
    return innerWidth > 980 && !!this.el.closest('.ws[data-solo]');
  }
  // «Adatta»: dallo zoom a mano torna alla misura della finestra; già adattata, passa da pagina intera a larghezza e viceversa
  adatta() {
    if (this.zoom == null) this.modo = this.larga() ? 'intera' : 'larga';
    this.setZoom(null);
  }
  setZoom(z) {
    this.beforeChange?.();
    this.zoom = z == null ? null : clamp(z, 0.2, 6);
    this.render();
  }
  // onOverlay(pagina da 0, dove, scala, larghezza e altezza in punti, è una miniatura)
  refresh() {
    // con le miniature chi disegna usa le misure della pagina: prima del primo disegno non ci sono ancora
    if (this.vw || !this.vo) this.onOverlay?.(this.page - 1, this.overlay, this.cur, this.vw, this.vh, false);
    if (this.veli.size && !this.rv) this.rv = requestAnimationFrame(() => ((this.rv = 0), this.veli.forEach((v, el) => this.disegnaVelo(el, v))));
  }
  conVelo(c, i) {
    const velo = h('span', { style: { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none' }, 'aria-hidden': 'true' });
    velo._i = i;
    this.vo.observe(velo);
    return h('span', { style: { position: 'relative', display: 'grid' } }, c, velo);
  }
  async veloInVista(el, si) {
    if (!si) return void this.veli.delete(el);
    const v = {};
    this.veli.set(el, v);
    try {
      const p = (await this.doc.pdfjs.getPage(el._i)).getViewport({ scale: 1 });
      Object.assign(v, { W: p.width, H: p.height, k: Math.min(96 / p.width, 128 / p.height) });
    } catch {
      return; // documento chiuso nel frattempo
    }
    if (this.veli.get(el) === v) this.disegnaVelo(el, v);
  }
  disegnaVelo(el, v) {
    if (v.k && !this.morto) this.onOverlay?.(el._i - 1, el, v.k, v.W, v.H, true);
  }
  // la misura di una pagina larga w e alta h (due: con un'altra accanto; il riquadro, se non è quello di adesso); sugli
  // schermi grandi non oltre una comoda da leggere
  scala(w, h, due = !!this.accanto, { clientWidth, clientHeight, solo } = this.scroll) {
    const larga = this.larga(due, solo),
      // ai lati 24 punti, la metà quando sul computer il posto è poco (data-corta, posto()); 20 fra le due pagine affiancate
      largo = clientWidth - (innerWidth <= 640 || (innerWidth > 980 && this.el.hasAttribute('data-corta')) ? 24 : 48),
      sw = due ? (largo - 20) / 2 : largo,
      sh = clientHeight - 110,
      intera = Math.max(0.15, Math.min(sw / w, (sh > 120 ? sh : 900) / h));
    return this.zoom ?? (larga ? Math.max(this.fitMode === 'width' ? 0.15 : intera, Math.min(sw / w, this.fitMode === 'width' ? 1.6 : 1.3)) : intera);
  }
  // la pagina, poi (la prima volta o cambiato il documento) le miniature; se un altro disegno l'ha superata ci pensa quello
  async render() {
    let fatto = true;
    try {
      fatto = await this.disegna();
    } finally {
      if (fatto && this.daFare && !this.morto) {
        this.daFare = false;
        // il tempo di vedere la pagina: con centinaia di miniature si farebbe aspettare
        setTimeout(() => this.morto || this.fascia(), 30);
      }
    }
  }
  // false se non serve più: visore chiuso o superata da un altro disegno
  async disegna() {
    // un visore chiuso non disegna più: il documento può essere già stato distrutto (cambio di strumento)
    if (this.morto) return false;
    await librerie('pdfjs');
    if (this.morto || this.doc.pdfjs?._transport?.destroyed) return false;
    const gen = ++this.rgen;
    const src = this.pageSource ? this.pageSource(this.page) : null;
    let page;
    try {
      page = src ? await src.doc.getPage(src.n || 1) : await this.doc.pdfjs.getPage(this.page);
    } catch (e) {
      page = await this.doc.pdfjs.getPage(this.page);
    }
    const srcKey = src ? src.key : 'orig';
    if (gen !== this.rgen) return false;
    const v1 = page.getViewport({ scale: 1 });
    this.vw = v1.width;
    this.vh = v1.height;
    this.posto();
    const larga = this.larga();
    // alla larghezza la pagina scorre: il posto della barra di scorrimento è fisso, sennò comparendo la rimpicciolirebbe
    this.scroll.style.scrollbarGutter = larga ? 'stable' : '';
    this.mis = this.spazio();
    this.cur = this.scala(v1.width, v1.height);
    const k = this.cur * DPR();
    const vp = page.getViewport({ scale: k });
    const c = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    try {
      this.task?.cancel();
    } catch {}
    // set geometry immediately so the overlay is usable while rendering
    this.pageEl.style.width = v1.width * this.cur + 'px';
    this.pageEl.style.height = v1.height * this.cur + 'px';
    if (this.punto != null) this.mostra(this.punto, true);
    if (this.vai != null) this.centra(this.vai * this.cur, true);
    this.vai = null;
    this.pageLabel.textContent = `${this.page} / ${this.doc.numPages}`;
    this.zoomLabel.textContent = Math.round(this.cur * 100) + '%';
    this.prevBtn.disabled = this.page <= 1;
    this.nextBtn.disabled = this.page >= this.doc.numPages;
    this.thumbBtns.forEach((b, i) => {
      b.classList.toggle('on', i === this.page - 1);
      b.tabIndex = i === this.page - 1 ? 0 : -1;
    });
    this.refresh();
    this.accanto?.(this);
    const come = this.noForms ? 'ENABLE_FORMS' : this.note; // note: chi sceglie quali annotazioni si vedono (office/commenti.js)
    const mostra = (c, k) => {
      this.canvas.width = c.width;
      this.canvas.height = c.height;
      this.k = c.width / v1.width;
      this.canvas.getContext('2d').drawImage(c, 0, 0);
      this.rendered = this.page;
      this.renderedKey = srcKey;
      this.onChange?.(this.page);
      if (!src && !come) this.tele?.tieni(this.page, k, c);
      return true;
    };
    // la pagina già disegnata prima (passaggi/vicini.js): si vede subito; se era di un'altra misura si rifà nitida
    const gia = !src && !come && this.tele?.di(this.page, k);
    if (gia) {
      if (gia.giusta) return mostra(gia.c, k);
      this.canvas.width = gia.c.width;
      this.canvas.height = gia.c.height;
      this.canvas.getContext('2d').drawImage(gia.c, 0, 0);
    }
    this.task = page.render({ canvasContext: ctx, viewport: vp, ...(come ? { annotationMode: pdfjsLib.AnnotationMode[come] } : {}) });
    try {
      await this.task.promise;
    } catch (e) {
      if (e?.name === 'RenderingCancelledException') return false;
      throw e;
    }
    if (gen !== this.rgen) return false;
    return mostra(c, k);
  }
  destroy() {
    this.morto = true;
    this.lascia?.();
    this.task?.cancel();
    clearTimeout(this.rt);
    this.ro.disconnect();
    this.vo?.disconnect();
    cancelAnimationFrame(this.rv);
    this.veli.clear();
  }
}
