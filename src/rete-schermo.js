import { download, iconBtn, toast, toastActions } from './app/avvio.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { Rete } from './rete.js';
import STILE_DEL_MODULO from './stile/moduli/rete-schermo.css';
aggiungiStile(STILE_DEL_MODULO, 'rete-schermo');
/* Rete dello studio: Mostra lo schermo */
/* ---------- la vista «Chat dello studio» (dentro Invia file) ---------- */
/* ---------- «Mostra lo schermo»: le due facce, da qualunque pagina di file360 ----------
   Chi guarda: finestra a tutto schermo con lo schermo del collega, zoom e spostamento, e cinque modi di dare indicazioni:
   Indica (il puntatore), Freccia, Cerchia, Penna e Commento (una nota scritta che resta qualche secondo). Foto: salva
   l'istantanea con i segni. Chi condivide: una barra sempre visibile (Pausa, Dove indica, Interrompi) e il riquadro «Dove
   indica», con il proprio schermo e i segni di chi guarda; se il browser lo permette resta sopra le altre finestre. */
export const SchermoUI = (() => {
  const DURA = { cerchio: 10000, freccia: 10000, penna: 10000, commento: Infinity },
    ROSSO = '#E5484D'; // i commenti restano finché qualcuno li elimina
  const segniVuoti = () => ({ cerchi: [], frecce: [], penne: [], commenti: [], punti: {} });
  // il rettangolo (coordinate dello schermo) dove il video mostra davvero il contenuto: object-fit contain + zoom
  function contenuto(video) {
    const r = video.getBoundingClientRect(),
      vw = video.videoWidth || 16,
      vh = video.videoHeight || 9,
      k = Math.min(r.width / vw, r.height / vh),
      w = vw * k,
      h = vh * k;
    return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
  }
  // per le prove: il contenuto relativo al riquadro del video, senza zoom
  const area = video => {
    const r = video.getBoundingClientRect(),
      c = contenuto(video);
    return { x: c.x - r.left, y: c.y - r.top, w: c.w, h: c.h };
  };
  const svanisce = (t, dura) => Math.max(0, Math.min(1, 1 - (Date.now() - t - dura + 1500) / 1500));
  function disegna(cv, video, st, scala = 1) {
    const c = cv.getContext('2d'),
      r = cv.getBoundingClientRect(),
      dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) {
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, r.width, r.height);
    const b = contenuto(video);
    b.x -= r.left;
    b.y -= r.top;
    segni(c, b, st, scala);
  }
  // i segni su un contesto 2D, nel rettangolo b (usato anche per la foto, a piena risoluzione)
  function segni(c, b, st, scala = 1) {
    const X = v => b.x + v * b.w,
      Y = v => b.y + v * b.h,
      now = Date.now(),
      L = 3.5 * scala;
    const tratto = (a, f) => {
      if (a <= 0) return;
      c.save();
      c.globalAlpha = a;
      c.strokeStyle = ROSSO;
      c.fillStyle = ROSSO;
      c.lineWidth = L;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.shadowColor = 'rgba(0,0,0,.35)';
      c.shadowBlur = 4 * scala;
      f();
      c.restore();
    };
    for (const k of st.cerchi)
      tratto(svanisce(k.t, DURA.cerchio), () => {
        c.beginPath();
        c.ellipse(
          (X(k.x0) + X(k.x1)) / 2,
          (Y(k.y0) + Y(k.y1)) / 2,
          Math.max(8 * scala, Math.abs(X(k.x1) - X(k.x0)) / 2),
          Math.max(8 * scala, Math.abs(Y(k.y1) - Y(k.y0)) / 2),
          0,
          0,
          Math.PI * 2,
        );
        c.stroke();
      });
    for (const k of st.frecce)
      tratto(svanisce(k.t, DURA.freccia), () => {
        const x0 = X(k.x0),
          y0 = Y(k.y0),
          x1 = X(k.x1),
          y1 = Y(k.y1),
          a = Math.atan2(y1 - y0, x1 - x0),
          p = 16 * scala;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x1 - p * Math.cos(a - 0.45), y1 - p * Math.sin(a - 0.45));
        c.lineTo(x1 - p * Math.cos(a + 0.45), y1 - p * Math.sin(a + 0.45));
        c.closePath();
        c.fill();
      });
    for (const k of st.penne)
      tratto(svanisce(k.t, DURA.penna), () => {
        const p = k.p;
        if (p.length < 4) return;
        c.beginPath();
        c.moveTo(X(p[0]), Y(p[1]));
        for (let i = 2; i < p.length; i += 2) c.lineTo(X(p[i]), Y(p[i + 1]));
        c.stroke();
      });
    for (const k of st.commenti) {
      const a = svanisce(k.t, DURA.commento);
      if (a <= 0) continue;
      const x = X(k.x),
        y = Y(k.y),
        fs = 14 * scala,
        pad = 8 * scala,
        maxW = 260 * scala;
      c.save();
      c.globalAlpha = a;
      c.font = `600 ${fs}px system-ui, sans-serif`;
      const parole = String(k.testo).split(/\s+/),
        righe = [];
      let riga = '';
      for (const w of parole) {
        const prova = riga ? riga + ' ' + w : w;
        if (c.measureText(prova).width > maxW && riga) {
          righe.push(riga);
          riga = w;
        } else riga = prova;
      }
      if (riga) righe.push(riga);
      const nf = 11 * scala,
        nh = k.nome ? nf * 1.4 : 0;
      const w =
          Math.max(
            ...righe.map(t => c.measureText(t).width),
            k.nome ? (c.save(), (c.font = `500 ${nf}px system-ui, sans-serif`), c.measureText(k.nome).width + (c.restore(), 0)) : 0,
          ) +
          pad * 2,
        h = righe.length * fs * 1.3 + pad * 2 + nh;
      const bx = Math.min(x + 14 * scala, b.x + b.w - w - 4),
        by = Math.max(b.y + 4, y - h - 12 * scala);
      c.fillStyle = ROSSO;
      c.beginPath();
      c.arc(x, y, 9 * scala, 0, Math.PI * 2);
      c.fill();
      if (k.n) {
        c.save();
        c.fillStyle = '#fff';
        c.font = `700 ${11 * scala}px system-ui, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(k.n), x, y + 0.5 * scala);
        c.restore();
      }
      c.shadowColor = 'rgba(0,0,0,.3)';
      c.shadowBlur = 8 * scala;
      c.beginPath();
      c.roundRect(bx, by, w, h, 8 * scala);
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#fff';
      righe.forEach((t, i) => c.fillText(t, bx + pad, by + pad + nh + fs * (i + 0.95) * 1.3 - fs * 0.3));
      if (k.nome) {
        c.font = `500 ${nf}px system-ui, sans-serif`;
        c.globalAlpha = a * 0.85;
        c.fillText(k.nome, bx + pad, by + pad + nf);
      }
      c.restore();
    }
    for (const p of Object.values(st.punti)) {
      if (now - p.t > 4000) continue;
      const x = X(p.x),
        y = Y(p.y);
      c.save();
      c.fillStyle = 'rgba(229,72,77,.22)';
      c.beginPath();
      c.arc(x, y, 18 * scala, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = ROSSO;
      c.strokeStyle = '#fff';
      c.lineWidth = 2.5 * scala;
      c.beginPath();
      c.arc(x, y, 7 * scala, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      if (p.nome) {
        c.font = `600 ${12 * scala}px system-ui, sans-serif`;
        const w = c.measureText(p.nome).width + 12 * scala;
        c.fillStyle = ROSSO;
        c.beginPath();
        c.roundRect(x + 12 * scala, y + 10 * scala, w, 20 * scala, 6 * scala);
        c.fill();
        c.fillStyle = '#fff';
        c.fillText(p.nome, x + 18 * scala, y + 24 * scala);
      }
      c.restore();
    }
    for (const k of ['cerchi', 'frecce', 'penne'])
      st[k] = st[k].filter(z => z.vivo || now - z.t < DURA[k === 'cerchi' ? 'cerchio' : k === 'frecce' ? 'freccia' : 'penna']);
  }
  const ciclo = (cv, video, st, vivo) => {
    const f = () => {
      if (!vivo()) return;
      disegna(cv, video, st);
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  };
  const MODI = [
    ['indica', 'indica', 'Indica', 'Il collega vede dove punti'],
    ['freccia', 'freccia', 'Freccia', 'Trascina per disegnare una freccia'],
    ['cerchia', 'cerchia', 'Cerchia', 'Trascina per cerchiare'],
    ['penna', 'penna', 'Penna', 'Disegna a mano libera'],
    ['commento', 'commento', 'Commento', "Clicca un punto e scrivi un'indicazione"],
  ];
  const n4 = v => +Math.max(0, Math.min(1, v)).toFixed(4);

  /* ----- chi guarda ----- */
  let V = null;
  function apriVista(x) {
    if (V && V.tid === x.tid) {
      V.x = x;
      return;
    }
    chiudiVista();
    const video = h('video', { class: 'sc-video', autoplay: true, playsinline: true, muted: true, 'aria-label': 'Schermo di ' + x.nome });
    const zoom = h('div', { class: 'sc-zoom' }, video),
      cv = h('canvas', { class: 'sc-segni', 'aria-hidden': 'true' });
    const stato = h('span', { class: 'sc-stato' }, 'Collegamento…');
    const velo = h('div', { class: 'sc-velo', hidden: true });
    const st = segniVuoti();
    let modo = 'indica';
    const tasti = MODI.map(([id, icona, testo, aiuto]) =>
      h(
        'button',
        { type: 'button', class: 'sc-t', dataset: { id }, 'aria-label': testo, title: aiuto, 'aria-pressed': String(id === modo), onclick: () => scegli(id) },
        ic(icona, 16),
        h('span', {}, testo),
      ),
    );
    const scegli = id => {
      modo = id;
      scena.dataset.modo = id;
      for (const b of tasti) b.setAttribute('aria-pressed', String(b.dataset.id === id));
      chiudiNota();
    };
    const pulisci = h(
      'button',
      {
        type: 'button',
        class: 'sc-t',
        'aria-label': 'Pulisci',
        title: 'Togli tutti i segni e i commenti',
        onclick: () => {
          Object.assign(st, segniVuoti());
          Rete.segnoSchermo(V.x.s, { k: 'pulisci' });
          elencoCom();
        },
      },
      ic('x', 16),
      h('span', {}, 'Pulisci'),
    );
    const listaCom = h('div', { class: 'sc-com', 'aria-label': 'Commenti', hidden: true });
    // i commenti restano finché qualcuno li elimina: l'elenco in basso a sinistra, ognuno con la sua ×
    function elencoCom() {
      listaCom.hidden = !st.commenti.length;
      listaCom.replaceChildren(
        ...st.commenti.map(k =>
          h(
            'div',
            { class: 'sc-com-r' },
            h('span', { class: 'sc-com-n' }, String(k.n || '')),
            h('span', { class: 'sc-com-t' }, k.testo),
            h(
              'button',
              {
                type: 'button',
                class: 'icon-btn',
                'aria-label': `Elimina il commento ${k.n || ''}`,
                title: 'Elimina il commento (anche dal suo schermo)',
                onclick: () => {
                  st.commenti = st.commenti.filter(z => z !== k);
                  Rete.segnoSchermo(V.x.s, { k: 'togli-commento', id: k.id });
                  elencoCom();
                },
              },
              ic('x', 14),
            ),
          ),
        ),
      );
    }
    const strumenti = h('div', { class: 'sc-strumenti', role: 'toolbar', 'aria-label': 'Indicazioni sullo schermo del collega' }, ...tasti, pulisci);
    const zLab = h('span', { class: 'sc-zl' }, '100%');
    const zoomBar = h(
      'div',
      { class: 'sc-zb', role: 'group', 'aria-label': 'Ingrandimento' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Riduci', title: 'Riduci (−)', onclick: () => zoomA(Z.k / 1.25) }, ic('zoomout', 18)),
      zLab,
      h(
        'button',
        { type: 'button', class: 'icon-btn', 'aria-label': 'Ingrandisci', title: 'Ingrandisci (+)', onclick: () => zoomA(Z.k * 1.25) },
        ic('zoomin', 18),
      ),
      h('button', { type: 'button', class: 'sc-t sc-adatta', title: 'Tutto lo schermo nella finestra (0)', onclick: () => zoomA(1) }, 'Adatta'),
    );
    const scena = h('div', { class: 'sc-scena', dataset: { modo } }, zoom, cv, velo, listaCom);
    const chiudi = h(
      'button',
      {
        type: 'button',
        class: 'btn sc-chiudi',
        onclick: () => {
          Rete.smettiDiGuardare(V.x.s);
          chiudiVista();
        },
      },
      'Chiudi',
    );
    const el = h(
      'div',
      { class: 'sc', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Schermo di ' + x.nome, tabindex: '-1' },
      h(
        'div',
        { class: 'sc-testa' },
        h('div', { class: 'sc-chi' }, h('b', {}, 'Schermo di ' + x.nome), stato),
        strumenti,
        zoomBar,
        h(
          'button',
          { type: 'button', class: 'icon-btn', 'aria-label': 'Foto dello schermo', title: 'Salva una foto dello schermo, con i segni', onclick: () => foto() },
          ic('camera', 18),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn',
            'aria-label': 'Schermo intero',
            title: 'Schermo intero',
            onclick: () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.())?.catch?.(() => {}),
          },
          ic('expand', 18),
        ),
        chiudi,
      ),
      scena,
      h(
        'p',
        { class: 'sc-nota small' },
        'Il collega vede in diretta dove indichi, le frecce, i cerchi e i commenti. Rotellina o pizzico per ingrandire. Lo schermo arriva diretto dal suo computer: niente registrazioni.',
      ),
    );
    // zoom e spostamento: trasformazione del video; i segni restano agganciati al contenuto
    const Z = { k: 1, x: 0, y: 0 };
    const applica = () => {
      const r = scena.getBoundingClientRect(),
        mx = (r.width * (Z.k - 1)) / 2,
        my = (r.height * (Z.k - 1)) / 2;
      Z.x = Math.max(-mx, Math.min(mx, Z.x));
      Z.y = Math.max(-my, Math.min(my, Z.y));
      zoom.style.transform = Z.k === 1 ? '' : `translate(${Z.x}px,${Z.y}px) scale(${Z.k})`;
      zLab.textContent = Math.round(Z.k * 100) + '%';
      scena.classList.toggle('zoom', Z.k > 1);
    };
    function zoomA(k, cx, cy) {
      const r = scena.getBoundingClientRect();
      k = Math.max(1, Math.min(6, k));
      if (cx == null) {
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
      }
      const ox = cx - (r.left + r.width / 2),
        oy = cy - (r.top + r.height / 2);
      Z.x = ox - ((ox - Z.x) * k) / Z.k;
      Z.y = oy - ((oy - Z.y) * k) / Z.k;
      Z.k = k;
      if (k === 1) Z.x = Z.y = 0;
      applica();
    }
    scena.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        zoomA(Z.k * Math.pow(1.0018, -e.deltaY), e.clientX, e.clientY);
      },
      { passive: false },
    );
    scena.addEventListener('dblclick', e => {
      if (modo === 'indica') zoomA(Z.k > 1.05 ? 1 : 2.5, e.clientX, e.clientY);
    });
    // posizione sul contenuto (0..1)
    const pos = e => {
      const b = contenuto(video);
      return { x: (e.clientX - b.x) / b.w, y: (e.clientY - b.y) / b.h };
    };
    const dentro = p => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
    let ultimo = 0,
      disegno = null,
      trascina = null;
    const tocchi = new Map();
    let pizzico = null;
    scena.addEventListener('pointermove', e => {
      if (tocchi.has(e.pointerId)) tocchi.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pizzico && tocchi.size === 2) {
        const [a, b] = [...tocchi.values()],
          d = Math.hypot(a.x - b.x, a.y - b.y);
        zoomA((pizzico.k * d) / pizzico.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      if (trascina) {
        Z.x = trascina.zx + e.clientX - trascina.x;
        Z.y = trascina.zy + e.clientY - trascina.y;
        applica();
        return;
      }
      const p = pos(e);
      if (disegno) {
        const q = { x: n4(p.x), y: n4(p.y) };
        if (disegno.tipo === 'penna') {
          const pp = disegno.k.p,
            lx = pp[pp.length - 2],
            ly = pp[pp.length - 1];
          if (Math.hypot((q.x - lx) * 16, (q.y - ly) * 9) > 0.04) pp.push(q.x, q.y);
        } else {
          disegno.k.x1 = q.x;
          disegno.k.y1 = q.y;
        }
        disegno.k.t = Date.now();
        return;
      }
      if (modo !== 'indica' || !dentro(p) || Date.now() - ultimo < 40) return;
      ultimo = Date.now();
      st.punti.io = { ...p, t: Date.now() };
      Rete.segnoSchermo(V.x.s, { k: 'punto', x: n4(p.x), y: n4(p.y) });
    });
    scena.addEventListener('pointerleave', () => {
      if (modo === 'indica') {
        delete st.punti.io;
        Rete.segnoSchermo(V.x.s, { k: 'via' });
      }
    });
    scena.addEventListener('pointerdown', e => {
      if (e.target.closest('.sc-nota-in, .sc-com')) return;
      tocchi.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tocchi.size === 2) {
        disegno = null;
        trascina = null;
        const [a, b] = [...tocchi.values()];
        pizzico = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: Z.k };
        return;
      }
      const p = pos(e);
      scena.setPointerCapture(e.pointerId);
      if (modo === 'indica') {
        if (Z.k > 1) {
          trascina = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y };
          scena.classList.add('sposto');
        }
        return;
      }
      if (!dentro(p)) return;
      e.preventDefault();
      if (modo === 'commento') return apriNota(p, e);
      const q = { x: n4(p.x), y: n4(p.y) },
        t = Date.now();
      const k = modo === 'penna' ? { p: [q.x, q.y], t, vivo: true } : { x0: q.x, y0: q.y, x1: q.x, y1: q.y, t, vivo: true };
      (modo === 'penna' ? st.penne : modo === 'freccia' ? st.frecce : st.cerchi).push(k);
      disegno = { tipo: modo, k };
    });
    const fine = e => {
      tocchi.delete(e.pointerId);
      if (tocchi.size < 2) pizzico = null;
      if (trascina) {
        trascina = null;
        scena.classList.remove('sposto');
      }
      if (!disegno) return;
      const { tipo, k } = disegno;
      disegno = null;
      delete k.vivo;
      k.t = Date.now();
      if (tipo === 'penna') {
        if (k.p.length < 4) k.p.push(k.p[0] + 0.004, k.p[1] + 0.004);
        if (k.p.length > 400) k.p = k.p.filter((_, i) => (i >> 1) % Math.ceil(k.p.length / 400) === 0 || i >= k.p.length - 2);
        return Rete.segnoSchermo(V.x.s, { k: 'penna', p: k.p });
      }
      if (tipo === 'cerchia' && Math.abs(k.x1 - k.x0) < 0.01 && Math.abs(k.y1 - k.y0) < 0.01) {
        k.x0 = n4(k.x0 - 0.03);
        k.x1 = n4(k.x1 + 0.03);
        k.y0 = n4(k.y0 - 0.04);
        k.y1 = n4(k.y1 + 0.04);
      }
      if (tipo === 'freccia' && Math.hypot(k.x1 - k.x0, k.y1 - k.y0) < 0.01) {
        k.x0 = n4(k.x1 - 0.06);
        k.y0 = n4(k.y1 - 0.08);
      }
      Rete.segnoSchermo(V.x.s, { k: tipo === 'cerchia' ? 'cerchio' : 'freccia', x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 });
    };
    scena.addEventListener('pointerup', fine);
    scena.addEventListener('pointercancel', fine);
    // il commento: una nota breve nel punto cliccato, che resta qualche secondo sui due schermi
    let nota = null;
    function apriNota(p, e) {
      chiudiNota();
      const campo = h('input', {
        class: 'input sc-nota-campo',
        maxlength: 120,
        placeholder: "Scrivi un'indicazione e premi Invio",
        'aria-label': 'Commento per il collega',
      });
      const r = scena.getBoundingClientRect();
      nota = h(
        'div',
        {
          class: 'sc-nota-in',
          style: { left: Math.min(e.clientX - r.left, r.width - 300) + 'px', top: Math.min(e.clientY - r.top + 12, r.height - 60) + 'px' },
        },
        campo,
        h('button', { type: 'button', class: 'btn sm primary', onclick: () => manda() }, 'Mostra'),
      );
      const manda = () => {
        const t = campo.value.trim();
        if (t) {
          const k = { id: Math.random().toString(36).slice(2, 10), n: ++V.nCom, x: n4(p.x), y: n4(p.y), testo: t, t: Date.now() };
          st.commenti.push(k);
          Rete.segnoSchermo(V.x.s, { k: 'commento', ...k });
          elencoCom();
        }
        chiudiNota();
      };
      campo.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          manda();
        }
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          chiudiNota();
        }
      });
      scena.append(nota);
      setTimeout(() => campo.focus(), 0);
    }
    function chiudiNota() {
      nota?.remove();
      nota = null;
    }
    // la foto: il fotogramma a piena risoluzione con i segni di questo momento
    function foto() {
      const vw = video.videoWidth,
        vh = video.videoHeight;
      if (!vw) return toast('Lo schermo non è ancora arrivato', 'error');
      const c = h('canvas', { width: vw, height: vh }),
        x2 = c.getContext('2d');
      x2.drawImage(video, 0, 0, vw, vh);
      segni(x2, { x: 0, y: 0, w: vw, h: vh }, { ...st, punti: { ...st.punti } }, vw / 1280);
      c.toBlob(b => {
        const nome = `schermo ${V?.x.nome || ''} ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}.png`
          .replace(/\s+/g, ' ')
          .trim();
        download(b, nome);
        toast('Foto salvata: ' + nome);
      }, 'image/png');
    }
    el.addEventListener('keydown', e => {
      if (e.target.closest('input')) return;
      if (e.key === 'Escape' && !document.fullscreenElement) {
        e.preventDefault();
        chiudi.click();
      }
      if (e.key === '+' || e.key === '=') zoomA(Z.k * 1.25);
      if (e.key === '-') zoomA(Z.k / 1.25);
      if (e.key === '0') zoomA(1);
    });
    document.body.append(el);
    document.body.classList.add('sc-aperta');
    el.focus();
    V = { tid: x.tid, x, el, video, stato, st, velo, nCom: 0, elencoCom };
    ciclo(cv, video, st, () => V && V.el === el);
    new ResizeObserver(() => applica()).observe(scena);
    aggiornaVista(x);
  }
  function aggiornaVista(x) {
    if (!V || V.tid !== x.tid) return;
    V.x = x;
    if (x.stream && V.video.srcObject !== x.stream) {
      V.video.srcObject = x.stream;
      V.video.play().catch(() => {});
    }
    const testo =
      x.stato === 'in onda'
        ? x.pausa
          ? 'In pausa'
          : 'In diretta'
        : x.stato === 'riconnetto'
          ? 'Riconnessione…'
          : x.stato === 'finito'
            ? ['fermato', 'chiuso'].includes(x.perche)
              ? 'Ha smesso di mostrare lo schermo'
              : 'Collegamento interrotto'
            : 'Collegamento…';
    V.stato.textContent = testo;
    V.el.classList.toggle('diretta', x.stato === 'in onda' && !x.pausa);
    // velo: pausa, riconnessione o fine, con un'azione chiara
    const velo = V.velo;
    velo.hidden = !(x.pausa || x.stato === 'riconnetto' || x.stato === 'finito');
    if (!velo.hidden)
      velo.replaceChildren(
        h('b', {}, x.stato === 'finito' ? testo : x.pausa ? `${x.nome} ha messo in pausa lo schermo` : 'Riconnessione…'),
        h(
          'span',
          { class: 'small' },
          x.stato === 'finito' ? '' : x.pausa ? 'Riprende appena toglie la pausa.' : 'Il collegamento è caduto: lo sto rifacendo da solo.',
        ),
        x.stato === 'riconnetto'
          ? h('button', { type: 'button', class: 'btn sm', onclick: () => Rete.guardaSchermo(x.tid).catch(e => toast(e.message, 'error')) }, 'Riprova')
          : null,
      );
    if (x.stato === 'finito') {
      V.el.classList.add('finito');
      const el = V.el;
      setTimeout(() => {
        if (V && V.el === el) chiudiVista();
      }, 2500);
    }
  }
  function chiudiVista() {
    if (!V) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    V.video.srcObject = null;
    V.el.remove();
    V = null;
    document.body.classList.remove('sc-aperta');
  }

  /* ----- chi condivide ----- */
  let B = null;
  function barra() {
    const tx = Rete.trasmissioni[0];
    if (!tx) {
      if (B) for (const k of B.st.commenti) chiudiAvvisoCom(k.id);
      B?.el.remove();
      B?.mini?.remove();
      try {
        B?.pip?.close();
      } catch {}
      B = null;
      return;
    }
    if (!B) {
      const testo = h('span', { class: 'sc-b-t' });
      const pausa = h('button', { type: 'button', class: 'btn sm sc-b-pausa', onclick: () => Rete.pausaSchermo(B.tx.tid, !B.tx.pausa) });
      const el = h(
        'div',
        { class: 'sc-barra', role: 'status' },
        h('i', { class: 'sc-rec', 'aria-hidden': 'true' }),
        testo,
        pausa,
        h('button', { type: 'button', class: 'btn sm sc-b-dove', onclick: () => apriMini() }, ic('indica', 14), 'Dove indica'),
        h('button', { type: 'button', class: 'btn sm danger sc-b-stop', onclick: () => Rete.fineTrasmissione(B.tx.tid, 'fermato') }, 'Interrompi'),
      );
      document.body.append(el);
      B = { el, testo, pausa, tx, st: segniVuoti(), mini: null, pip: null };
    }
    B.tx = tx;
    const xs = Rete.schermi.filter(x => x.tid === tx.tid && x.dir === 'out');
    const guardano = [...new Set(xs.filter(x => x.stato === 'in onda').map(x => x.nome))],
      attesa = [...new Set(xs.filter(x => x.stato === 'invito' || x.stato === 'collego').map(x => x.nome))];
    B.testo.textContent = tx.pausa
      ? 'Schermo in pausa: nessuno vede cosa fai'
      : guardano.length
        ? `Stai mostrando lo schermo a ${guardano.join(', ')}` + (attesa.length ? ` · in attesa: ${attesa.join(', ')}` : '')
        : `Aspetto che ${attesa.join(', ') || 'qualcuno'} accett${attesa.length > 1 ? 'ino' : 'i'}…`;
    B.pausa.replaceChildren(ic(tx.pausa ? 'play' : 'pause', 14), tx.pausa ? 'Riprendi' : 'Pausa');
    B.el.classList.toggle('in-pausa', !!tx.pausa);
    if (guardano.length && !B.mini && !B.chiusoMini) apriMini();
  }
  function apriMini() {
    if (!B) return;
    B.chiusoMini = false;
    if (B.mini) {
      B.mini.classList.add('lampo');
      setTimeout(() => B?.mini?.classList.remove('lampo'), 600);
      return;
    }
    const video = h('video', { autoplay: true, playsinline: true, muted: true, class: 'sc-mv', 'aria-hidden': 'true' });
    video.srcObject = B.tx.stream;
    video.play().catch(() => {});
    const cv = h('canvas', { class: 'sc-segni', 'aria-hidden': 'true' });
    const pip =
      'documentPictureInPicture' in window ? h('button', { type: 'button', class: 'btn sm', onclick: () => sopra() }, 'Tienilo sopra le altre finestre') : null;
    const mini = h(
      'div',
      { class: 'sc-mini', role: 'region', 'aria-label': 'Dove indica chi guarda' },
      h(
        'div',
        { class: 'sc-mini-t' },
        h('b', {}, 'Dove indica'),
        h(
          'div',
          { class: 'row' },
          iconBtn('expand', 'Ingrandisci', e => {
            const g = mini.classList.toggle('grande');
            e.currentTarget.setAttribute('aria-label', g ? 'Rimpicciolisci' : 'Ingrandisci');
            e.currentTarget.title = g ? 'Rimpicciolisci' : 'Ingrandisci';
            if (g) {
              mini.style.left = mini.style.top = mini.style.right = '';
            }
          }),
          iconBtn('x', 'Nascondi', () => {
            B.chiusoMini = true;
            mini.remove();
            B.mini = null;
          }),
        ),
      ),
      h('div', { class: 'sc-mini-v' }, video, cv),
      h('div', { class: 'sc-mini-com', 'aria-label': 'Commenti di chi guarda', hidden: true }),
      pip,
    );
    document.body.append(mini);
    B.mini = mini;
    elencoMini();
    // si sposta trascinandolo dall'intestazione (resta sempre dentro la finestra)
    const testa = mini.querySelector('.sc-mini-t');
    testa.title = 'Trascina per spostare';
    testa.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || mini.classList.contains('in-pip')) return;
      const r = mini.getBoundingClientRect(),
        dx = e.clientX - r.left,
        dy = e.clientY - r.top;
      testa.setPointerCapture(e.pointerId);
      const muovi = ev => {
        mini.style.left = Math.max(4, Math.min(innerWidth - r.width - 4, ev.clientX - dx)) + 'px';
        mini.style.top = Math.max(4, Math.min(innerHeight - r.height - 4, ev.clientY - dy)) + 'px';
        mini.style.right = 'auto';
      };
      const su = () => {
        testa.removeEventListener('pointermove', muovi);
        testa.removeEventListener('pointerup', su);
      };
      testa.addEventListener('pointermove', muovi);
      testa.addEventListener('pointerup', su);
    });
    ciclo(cv, video, B.st, () => B && B.mini === mini && mini.isConnected);
  }
  async function sopra() {
    if (!B?.mini || !window.documentPictureInPicture) return;
    try {
      const w = await documentPictureInPicture.requestWindow({ width: 440, height: 300 });
      for (const s of document.querySelectorAll('style, link[rel=stylesheet]')) w.document.head.append(s.cloneNode(true));
      if (document.documentElement.dataset.theme) w.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
      w.document.body.classList.add('sc-pip');
      w.document.body.append(B.mini);
      B.pip = w;
      B.mini.classList.add('in-pip');
      w.addEventListener('pagehide', () => {
        if (B?.mini) {
          B.mini.classList.remove('in-pip');
          document.body.append(B.mini);
        }
        if (B) B.pip = null;
      });
    } catch {
      toast('Il riquadro sopra le altre finestre non è disponibile in questo browser', 'error');
    }
  }
  function segno(v) {
    if (!B) return;
    const st = B.st,
      t = Date.now();
    if (v.k === 'punto') st.punti[v.d] = { x: v.x, y: v.y, nome: v.nome, t };
    if (v.k === 'via') delete st.punti[v.d];
    if (v.k === 'cerchio') st.cerchi.push({ x0: v.x0, y0: v.y0, x1: v.x1, y1: v.y1, t });
    if (v.k === 'freccia') st.frecce.push({ x0: v.x0, y0: v.y0, x1: v.x1, y1: v.y1, t });
    if (v.k === 'penna' && Array.isArray(v.p)) st.penne.push({ p: v.p.slice(0, 800).map(Number), t });
    if (v.k === 'commento') {
      const k = {
        id: String(v.id || Math.random().toString(36).slice(2, 10)),
        n: +v.n || st.commenti.length + 1,
        s: v.s,
        x: v.x,
        y: v.y,
        testo: String(v.testo || '').slice(0, 120),
        nome: v.nome,
        t,
      };
      st.commenti.push(k);
      avvisoCommento(k);
    }
    if (v.k === 'togli-commento') togliCommento(v.id, false);
    if (v.k === 'pulisci') {
      for (const k of st.commenti) chiudiAvvisoCom(k.id);
      Object.assign(st, segniVuoti(), { punti: st.punti });
    }
    elencoMini();
    if (['cerchio', 'freccia', 'penna', 'commento'].includes(v.k)) {
      if (!B.mini) apriMini();
      else if (!B.pip) {
        B.mini.classList.add('lampo');
        setTimeout(() => B?.mini?.classList.remove('lampo'), 600);
      }
    }
    B.ultimo = v;
  }
  // ogni commento di chi guarda arriva anche come avviso del computer, sopra qualunque programma, e resta finché non lo
  // chiudi o lo elimini (il commento eliminato sparisce anche da lì)
  const avvisiCom = new Map();
  async function avvisoCommento(k) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opz = {
        body: k.testo,
        tag: 'f360-com-' + k.id,
        requireInteraction: true,
        renotify: true,
        icon: '/icons/icon-192.png',
        data: { url: '/passa-file/' },
      },
      titolo = `Indicazione ${k.n ? k.n + ' ' : ''}di ${k.nome || 'chi guarda'}`;
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.showNotification(titolo, opz);
        return;
      }
    } catch {}
    try {
      const n = new Notification(titolo, opz);
      n.onclick = () => {
        window.focus();
        apriMini();
      };
      avvisiCom.set(k.id, n);
    } catch {}
  }
  async function chiudiAvvisoCom(id) {
    avvisiCom.get(id)?.close();
    avvisiCom.delete(id);
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      for (const n of (await reg?.getNotifications({ tag: 'f360-com-' + id })) || []) n.close();
    } catch {}
  }
  function togliCommento(id, avvisa = true) {
    if (!B) return;
    const k = B.st.commenti.find(z => z.id === id);
    if (!k) return;
    B.st.commenti = B.st.commenti.filter(z => z !== k);
    chiudiAvvisoCom(id);
    if (avvisa && k.s) Rete.segnoSchermo(k.s, { k: 'togli-commento', id });
    elencoMini();
  }
  function elencoMini() {
    const L = B?.mini?.querySelector('.sc-mini-com');
    if (!L) return;
    L.hidden = !B.st.commenti.length;
    L.replaceChildren(
      ...B.st.commenti.map(k =>
        h(
          'div',
          { class: 'sc-com-r' },
          h('span', { class: 'sc-com-n' }, String(k.n || '')),
          h('span', { class: 'sc-com-t' }, k.testo),
          h(
            'button',
            {
              type: 'button',
              class: 'icon-btn',
              'aria-label': `Elimina il commento ${k.n || ''}`,
              title: 'Elimina il commento (anche dal suo schermo)',
              onclick: () => togliCommento(k.id),
            },
            ic('x', 14),
          ),
        ),
      ),
    );
  }
  // chi condivide, dalla pagina: lo schermo si sceglie qui (il browser lo chiede solo dopo un clic)
  async function condividi(dests, opz = {}) {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast('Questo browser non può mostrare lo schermo: usa Chrome, Edge, Firefox o Safari su un computer', 'error');
      return null;
    }
    if (Rete.trasmissioni.length) {
      toast('Stai già mostrando lo schermo: interrompi prima di ricominciare');
      apriMini();
      return null;
    }
    const accesi = dests.filter(d => {
      const m = Rete.membri.find(x => x.d === d);
      return m && Rete.statoDi(m) === 'acceso';
    });
    if (!accesi.length) {
      toast('Nessuno di loro ha file360 aperto adesso: lo schermo si può mostrare solo a chi è collegato', 'error');
      return null;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 }, cursor: 'always' },
        audio: false,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'include',
      });
    } catch (e) {
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') toast('Non è stato possibile mostrare lo schermo: ' + (e.message || e), 'error');
      return null;
    }
    await Rete.mostraSchermo(accesi, stream, opz);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); // per i commenti sopra gli altri programmi
    if (accesi.length < dests.length) toast(`Lo vedono solo i computer con file360 aperto (${accesi.length} di ${dests.length})`);
    return stream;
  }
  async function chiedi(d, opz = {}) {
    const m = Rete.membri.find(x => x.d === d);
    if (!m) return;
    if (Rete.statoDi(m) !== 'acceso') return toast(`${m.nome} non ha file360 aperto adesso`, 'error');
    try {
      await Rete.chiediSchermo(d, opz);
      toast(`Richiesta mandata a ${m.nome}: quando accetta, il suo schermo si apre qui da solo`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  const avvisi = new Map(),
    avviso = (k, f) => {
      avvisi.get(k)?.remove();
      const t = f();
      if (t) avvisi.set(k, t);
    };
  Rete.on((tp, x) => {
    if (tp === 'schermo') {
      if (x.dir === 'in') {
        if (x.stato !== 'finito') apriVista(x);
        aggiornaVista(x);
      } else barra();
    }
    if (tp === 'trasmissione') barra();
    if (tp === 'schermo-segno') segno(x);
    if (tp === 'schermo-segno-in' && V && V.x.s === x.s) {
      if (x.k === 'togli-commento') V.st.commenti = V.st.commenti.filter(z => z.id !== x.id);
      if (x.k === 'pulisci') Object.assign(V.st, segniVuoti());
      V.elencoCom();
    }
    if (tp === 'schermo-invito' && (x.scaduto || x.chiesto || x.silenzioso)) {
      avvisi.get('i' + x.tid)?.remove();
      avvisi.delete('i' + x.tid);
    }
    if (tp === 'schermo' && x.dir === 'in') {
      avvisi.get('i' + x.tid)?.remove();
      avvisi.delete('i' + x.tid);
    }
    if (tp === 'schermo-richiesta' && x.chiusa) {
      avvisi.get('r' + x.da)?.remove();
      avvisi.delete('r' + x.da);
    }
    if (tp === 'schermo-invito' && !x.scaduto && !x.chiesto && !x.silenzioso)
      avviso('i' + x.tid, () =>
        toastActions(
          `${x.nome} vuole mostrarti il suo schermo`,
          [
            ['Guarda', () => Rete.guardaSchermo(x.tid).catch(e => toast(e.message, 'error'))],
            ['No', () => Rete.rifiutaSchermo(x.tid)],
          ],
          60000,
        ),
      );
    if (tp === 'schermo-invito' && x.perso) toast(`${x.nome} non sta più mostrando lo schermo`);
    if (tp === 'schermo-richiesta' && !x.chiusa)
      avviso('r' + x.da, () =>
        toastActions(
          `${x.nome} ti chiede di vedere il tuo schermo`,
          [
            [
              'Mostra',
              () => {
                Rete.rispostaRichiesta(x.da, true);
                condividi([x.da], { g: x.g });
              },
            ],
            ['No', () => Rete.rispostaRichiesta(x.da, false)],
          ],
          60000,
        ),
      );
    if (tp === 'schermo-rifiuto') toast(`${x.nome} non può mostrarti lo schermo adesso`);
  });
  return {
    condividi,
    chiedi,
    get vista() {
      return V;
    },
    get barra() {
      return B;
    },
    _area: area,
  };
})();
