import { toast } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { vibra } from '../telefono.js';
/* Dal telefono: la firma (tratti in coordinate del foglio, stessa resa sul telefono e sul computer) */
/* ---------- la firma: tratti in coordinate del foglio (larghezza = 1), stessa resa sul telefono e sul computer ----------
     Il foglio ha sempre proporzione 2:1 (girando il telefono cambia solo la grandezza, non la forma). Lo spessore
     segue la velocità del dito, come una penna vera; il computer ridisegna i tratti a 1600 px, quindi la firma è
     nitida a qualsiasi grandezza e ha lo sfondo trasparente. */
export const FIRMA_AR = 2;

export function disegnaTratti(g, tratti, W, colore) {
  g.strokeStyle = g.fillStyle = colore;
  g.lineCap = g.lineJoin = 'round';
  for (const s of tratti) {
    if (s.length < 2) continue;
    if (s.length === 2) {
      g.beginPath();
      g.arc(s[0] * W, s[1] * W, 0.0045 * W, 0, 7);
      g.fill();
      continue;
    }
    for (let i = 2; i < s.length; i += 2) disegnaPezzo(g, s, i, W);
  }
}

// il pezzo che finisce nel punto i (indici pari): curva tra i punti medi, spessore dalla velocità
function disegnaPezzo(g, s, i, W) {
  const qx = s[i - 2],
    qy = s[i - 1],
    px = s[i],
    py = s[i + 1],
    v = Math.hypot(px - qx, py - qy);
  g.lineWidth = Math.min(0.0089, Math.max(0.0039, 0.0089 - v * 0.06)) * W;
  g.beginPath();
  if (i >= 4) {
    const ox = s[i - 4],
      oy = s[i - 3];
    g.moveTo(((ox + qx) / 2) * W, ((oy + qy) / 2) * W);
    g.quadraticCurveTo(qx * W, qy * W, ((qx + px) / 2) * W, ((qy + py) / 2) * W);
  } else {
    g.moveTo(qx * W, qy * W);
    g.lineTo(px * W, py * W);
  }
  g.stroke();
}

export const trattiValidi = x =>
  Array.isArray(x) && x.length <= 400 && x.every(s => Array.isArray(s) && s.length <= 4000 && s.every(n => typeof n === 'number' && n >= -0.2 && n <= 1.2));

export const Firma = (() => {
  let st = null;
  function apri(can, m) {
    if (st) chiudi({ muto: true });
    const tela = h('canvas', { class: 'tf-firma-tela', role: 'img', 'aria-label': 'Spazio per la firma: firma con il dito' });
    const foglio = h(
      'div',
      { class: 'sig-foglio tf-firma-foglio' },
      tela,
      h('span', { class: 'sig-x', 'aria-hidden': 'true' }, '×'),
      h('span', { class: 'sig-riga', 'aria-hidden': 'true' }),
    );
    const indietro = h(
      'button',
      {
        type: 'button',
        class: 'tf-tb',
        disabled: true,
        'aria-label': 'Togli l’ultimo tratto',
        title: 'Togli l’ultimo tratto',
        onclick: () => {
          st.tratti.pop();
          ridisegna();
          manda(true);
        },
      },
      ic('undo', 20),
    );
    const cancella = h(
      'button',
      {
        type: 'button',
        class: 'btn big tf-firma-canc',
        disabled: true,
        onclick: () => {
          st.tratti = [];
          ridisegna();
          manda(true);
        },
      },
      'Cancella',
    );
    const fatto = h('button', { type: 'button', class: 'btn primary big tf-firma-ok', disabled: true, onclick: () => fine() }, ic('check', 18), 'Fatto');
    const box = h(
      'div',
      { class: 'tf-firma', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tf-firma-t' },
      h(
        'div',
        { class: 'tf-alto' },
        h(
          'button',
          { type: 'button', class: 'tf-tb', 'aria-label': 'Chiudi senza firmare', title: 'Chiudi', onclick: () => chiudi({ no: true }) },
          ic('x', 22),
        ),
        h('div', { class: 'tf-firma-testa' }, h('b', { id: 'tf-firma-t' }, 'Firma qui'), h('span', {}, 'La vedi subito sul computer')),
        indietro,
      ),
      h('div', { class: 'tf-firma-area' }, foglio),
      h('p', { class: 'tf-firma-aiuto' }, 'Firma con il dito, come su carta. Gira il telefono in orizzontale per avere più spazio.'),
      h('div', { class: 'tf-firma-basso' }, cancella, fatto),
    );
    st = { can, rid: m.id, tratti: [], box, tela, foglio, indietro, cancella, fatto, inviato: 0, attesa: 0 };
    document.body.append(box);
    document.documentElement.classList.add('tf-aperto');
    const s = st;
    s.misura = () => {
      const ar = box.querySelector('.tf-firma-area'),
        cs = getComputedStyle(ar);
      const aw = ar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        ah = ar.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const W = Math.max(120, Math.min(aw, ah * FIRMA_AR)),
        H = W / FIRMA_AR,
        dpr = Math.min(3, devicePixelRatio || 1);
      foglio.style.width = W + 'px';
      foglio.style.height = H + 'px';
      tela.width = Math.round(W * dpr);
      tela.height = Math.round(H * dpr);
      s.W = W;
      s.dpr = dpr;
      ridisegna();
    };
    s.ro = new ResizeObserver(() => s.misura());
    s.ro.observe(box.querySelector('.tf-firma-area'));
    let cur = null;
    // il dito può uscire dal foglio (il puntatore resta catturato): il tratto si ferma al bordo, così il computer lo accetta sempre
    const dentro = (v, max) => Math.min(max + 0.02, Math.max(-0.02, v));
    const punto = e => {
      const r = tela.getBoundingClientRect();
      return [Math.round(dentro((e.clientX - r.left) / s.W, 1) * 1e4) / 1e4, Math.round(dentro((e.clientY - r.top) / s.W, 1 / FIRMA_AR) * 1e4) / 1e4];
    };
    tela.addEventListener('pointerdown', e => {
      if (cur || s.tratti.length >= 400) return;
      tela.setPointerCapture(e.pointerId);
      cur = { id: e.pointerId, s: punto(e) };
      s.tratti.push(cur.s);
      ridisegna();
      manda();
      e.preventDefault();
    });
    tela.addEventListener('pointermove', e => {
      if (!cur || e.pointerId !== cur.id) return;
      for (const ev of e.getCoalescedEvents?.() || [e]) {
        const [x, y] = punto(ev),
          q = cur.s;
        if (q.length >= 4000 || Math.hypot(x - q[q.length - 2], y - q[q.length - 1]) < 0.002) continue; // gli stessi limiti che il computer accetta
        q.push(x, y);
        const g = tela.getContext('2d');
        g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
        g.strokeStyle = '#0B1F66';
        g.lineCap = g.lineJoin = 'round';
        disegnaPezzo(g, q, q.length - 2, s.W);
      }
      manda();
    });
    const su = e => {
      if (!cur || e.pointerId !== cur.id) return;
      cur = null;
      ridisegna();
      manda(true);
    };
    tela.addEventListener('pointerup', su);
    tela.addEventListener('pointercancel', su);
    s.offCan = can.on(t => {
      if (t === 'chiuso') {
        toast('Collegamento con il computer interrotto', 'error');
        chiudi({ muto: true });
      }
    });
    s.tasto = e => {
      if (e.key === 'Escape') chiudi({ no: true });
    };
    document.addEventListener('keydown', s.tasto);
    requestAnimationFrame(() => s.misura());
    vibra(30);
  }
  function ridisegna() {
    const s = st;
    if (!s || !s.W) return;
    const g = s.tela.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, s.tela.width, s.tela.height);
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    disegnaTratti(g, s.tratti, s.W, '#0B1F66');
    const vuoto = !s.tratti.length;
    s.indietro.disabled = s.cancella.disabled = s.fatto.disabled = vuoto;
  }
  // al computer i tratti interi, al massimo ~16 volte al secondo mentre si firma (e subito a ogni tratto finito)
  function manda(subito = false) {
    const s = st;
    if (!s) return;
    const via = () => {
      s.attesa = 0;
      s.inviato = performance.now();
      s.can.manda({ t: 'firma', id: s.rid, tratti: s.tratti });
    };
    if (subito) {
      clearTimeout(s.attesa);
      via();
      return;
    }
    if (s.attesa) return;
    const dopo = Math.max(0, 60 - (performance.now() - s.inviato));
    s.attesa = setTimeout(via, dopo);
  }
  function fine() {
    const s = st;
    if (!s || !s.tratti.length) return;
    clearTimeout(s.attesa);
    s.can.manda({ t: 'firma-fine', id: s.rid, tratti: s.tratti });
    const ok = h(
      'div',
      { class: 'tf-fatto' },
      h('span', { class: 'tf-fatto-ic' }, ic('check', 34, 2.6)),
      h('h2', {}, 'Firma mandata'),
      h('p', { class: 'tf-fatto-s' }, `È su ${s.can.nomeAltro || 'il computer'}, pronta da mettere nel documento.`),
      h('div', { class: 'tf-fatto-b' }, h('button', { type: 'button', class: 'btn primary big', onclick: () => chiudi({ muto: true }) }, 'Chiudi')),
    );
    s.box.replaceChildren(ok);
    s.ro.disconnect();
    s.finita = true;
    setTimeout(() => {
      if (st === s) chiudi({ muto: true });
    }, 2500);
  }
  function chiudi({ no = false, muto = false } = {}) {
    const s = st;
    if (!s) return;
    st = null;
    clearTimeout(s.attesa);
    s.ro.disconnect();
    s.offCan?.();
    document.removeEventListener('keydown', s.tasto);
    s.box.remove();
    document.documentElement.classList.remove('tf-aperto');
    if (no && !s.finita) s.can.manda({ t: 'chiedi-no', id: s.rid });
    void muto;
  }
  function chiusoDalComputer(m) {
    if (st && (!m.id || st.rid === m.id) && !st.finita) {
      chiudi({ muto: true });
      toast(m.esito === 'fatto' ? 'Fatto: la firma è sul computer' : 'Il computer ha chiuso la richiesta');
    }
  }
  return {
    apri,
    chiusoDalComputer,
    get aperto() {
      return !!st;
    },
  };
})();
