import { scorriAiBordi } from '../app/attrezzi-pdf.js';
import { h } from '../app/fondamenta.js';
import { bloccoA, parolaA, strisce, testo } from './lettura.js';
import { COLORI, intere } from './parti.js';
/* Evidenzia e raccogli · la pagina da evidenziare
   Con il mouse: un clic prende il capoverso, la tabella o la figura; trascinando si prendono le parole. Al tocco lo stesso con un
   dito, e per poche parole si tiene premuto e si trascina (così lo scorrimento della pagina resta libero). In «Ritaglia» si
   disegna un riquadro. Con la tastiera ogni blocco è un pulsante: Tab per sceglierlo, Invio per raccoglierlo. */
const SOGLIA = 5,
  TENUTA = 380;
const DIDASCALIA = /^(fig(ura|\.)|grafico|schema|immagine|foto|tavola|mappa)\s/i;
const NOMI = { par: 'Capoverso', tit: 'Titolo', voce: 'Voce di elenco', tabella: 'Tabella', figura: 'Figura' };

// i riquadri da colorare per le parole a…z: righe di testo, o righe intere di tabella
export function riquadri(m, a, z) {
  const out = [];
  for (let i = a; i <= z;) {
    const b = m.blocchi[m.parole[i].bl],
      fine = Math.min(z, b.z);
    if (b.tipo === 'tabella' && m.parole[i].cella !== m.parole[fine].cella) {
      const r0 = b.celle[m.parole[i].cella].r0,
        r1 = b.celle[m.parole[fine].cella].r1;
      for (let r = r0; r <= r1; r++) {
        const c = b.celle.filter(x => x.r0 <= r && x.r1 >= r && x.r1 - x.r0 < 1);
        if (c.length)
          out.push([Math.min(...c.map(x => x.q[0])), Math.min(...c.map(x => x.q[1])), Math.max(...c.map(x => x.q[2])), Math.max(...c.map(x => x.q[3]))]);
      }
    } else out.push(...strisce(m, i, fine));
    i = fine + 1;
  }
  return out;
}

export function creaPagina({ viewer, S, parti, modello, prendi, menu, ritaglia }) {
  const ov = viewer.overlay;
  let gesto = null,
    sopra = -1,
    prova = null,
    attesa = 0,
    chiaveBlocchi = '',
    ultimoTocco = 0;
  const strato = h('div', { class: 'rg-strato' }),
    blocchi = h('div', { class: 'rg-blocchi' }),
    bordi = scorriAiBordi();
  const M = () => modello(viewer.page);
  const posto = ([x0, y0, x1, y1], k, piu = 0) => ({
    left: x0 * k - piu + 'px',
    top: y0 * k - piu + 'px',
    width: (x1 - x0) * k + piu * 2 + 'px',
    height: (y1 - y0) * k + piu * 2 + 'px',
  });
  const segno = (q, c, k, cls = '') => h('div', { class: 'rg-segno ' + cls, style: { ...posto(q, k), '--c': COLORI[c].tinta } });
  function disegna() {
    const k = viewer.cur,
      m = M(),
      p = viewer.page;
    if (strato.parentNode !== ov) {
      ov.replaceChildren(strato, blocchi);
      ov.classList.add('rg-ov');
    }
    ov.classList.toggle('rg-ritaglia', S.modo === 'ritaglio');
    const figli = [];
    if (m && sopra >= 0 && !gesto?.mosso && !S.modo) figli.push(h('div', { class: 'rg-sopra', style: posto(m.blocchi[sopra].q, k, 3) }));
    for (const x of parti())
      for (const z of x.pz)
        if (z.p === p) {
          if (x.k === 'r') figli.push(h('div', { class: 'rg-taglio', dataset: { r: x.id }, style: { ...posto(z.q, k), '--c': COLORI[x.c].tinta } }));
          else for (const q of z.qs) figli.push(segno(q, x.c, k, S.lampo === x.id ? 'rg-lampo' : ''));
        }
    if (prova) {
      if (prova.q) figli.push(h('div', { class: 'rg-prova', style: posto(prova.q, k) }));
      else for (const q of riquadri(m, prova.a, prova.z)) figli.push(segno(q, S.colore, k));
    }
    strato.replaceChildren(...figli);
    const ch = [S.d, p, k.toFixed(4), !!m && m.blocchi.length].join();
    if (ch !== chiaveBlocchi) {
      chiaveBlocchi = ch;
      blocchi.replaceChildren(
        ...(m?.blocchi || []).map((b, i) =>
          h('button', {
            type: 'button',
            class: 'rg-blocco',
            style: posto(b.q, k, 2),
            'aria-label': `${NOMI[b.tipo]}: ${b.a == null ? 'raccogli l’immagine' : testo(m, b.a, Math.min(b.z, b.a + 18))}`,
            onclick: e => e.detail === 0 && blocco(i, e),
          }),
        ),
      );
    }
  }
  // la parte che contiene una parola o un punto della pagina
  const parteDi = (i, x, y) =>
    parti().find(t =>
      t.pz.some(z => z.p === viewer.page && (t.k === 't' ? i >= 0 && z.a <= i && z.z >= i : x > z.q[0] && x < z.q[2] && y > z.q[1] && y < z.q[3])),
    );
  function blocco(i, e) {
    const m = M(),
      b = m?.blocchi[i];
    if (!b) return;
    const gia = b.a == null ? parteDi(-1, (b.q[0] + b.q[2]) / 2, (b.q[1] + b.q[3]) / 2) : parteDi(b.a);
    if (gia) return menu(gia, e);
    if (b.a == null) {
      // la didascalia sotto (o sopra) la figura viene con lei
      const d = [m.blocchi[i + 1], m.blocchi[i - 1]].find(
        v => v?.tipo === 'par' && DIDASCALIA.test(testo(m, v.a, Math.min(v.z, v.a + 3))) && Math.min(Math.abs(v.q[1] - b.q[3]), Math.abs(b.q[1] - v.q[3])) < 30,
      );
      ritaglia(viewer.page, b.q, b.nome, d ? testo(m, d.a, d.z) : '');
    }
    if (b.a != null) prendi(viewer.page, b.a, b.z);
  }
  const dentro = p => ({ x: Math.max(0, Math.min(viewer.vw, p.x)), y: Math.max(0, Math.min(viewer.vh, p.y)) });

  ov.addEventListener('pointerdown', e => {
    if (e.button !== 0 || (gesto && e.pointerId !== gesto.id)) return;
    const p = viewer.toPt(e),
      m = M();
    if (e.pointerType === 'mouse') e.preventDefault();
    if (S.modo === 'ritaglio') {
      gesto = { id: e.pointerId, taglio: true, da: p, mosso: true };
      ov.setPointerCapture(e.pointerId);
      return;
    }
    if (!m) return;
    gesto = { id: e.pointerId, da: p, cx: e.clientX, cy: e.clientY, a: parolaA(m, p.x, p.y), libero: e.pointerType === 'mouse', t: e.timeStamp };
    if (gesto.libero) return ov.setPointerCapture(e.pointerId);
    const g = gesto;
    clearTimeout(attesa);
    attesa = setTimeout(() => {
      if (gesto !== g || g.a < 0) return;
      g.libero = g.mosso = g.tenuto = true;
      g.z = g.a;
      try {
        ov.setPointerCapture(g.id);
        navigator.vibrate?.(10);
      } catch {}
      prova = { a: g.a, z: g.a };
      disegna();
    }, TENUTA);
  });
  ov.addEventListener('pointermove', e => {
    const p = viewer.toPt(e),
      g = gesto;
    if (!g) {
      if (e.pointerType !== 'mouse' || S.modo) return;
      const m = M(),
        b = m ? bloccoA(m, p.x, p.y) : -1;
      ov.classList.toggle('rg-su', b >= 0);
      if (b !== sopra) {
        sopra = b;
        disegna();
      }
      return;
    }
    if (g.id !== e.pointerId) return;
    if (g.taglio) {
      const a = dentro(g.da),
        b = dentro(p);
      prova = { q: [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)] };
      bordi.muovi(e, ov);
      return disegna();
    }
    const lontano = Math.hypot(e.clientX - g.cx, e.clientY - g.cy);
    if (!g.libero) {
      if (lontano > 9) {
        clearTimeout(attesa);
        gesto = null;
      }
      return;
    }
    if (!g.mosso && lontano < SOGLIA) return;
    const m = M();
    if (!m) return;
    if (!g.mosso) {
      g.mosso = true;
      if (g.a < 0) g.a = parolaA(m, g.da.x, g.da.y, true);
    }
    const z = parolaA(m, p.x, p.y, true);
    bordi.muovi(e, ov);
    if (z < 0 || g.a < 0 || z === g.z) return;
    g.z = z;
    const [a, b] = intere(m, Math.min(g.a, z), Math.max(g.a, z));
    prova = { a, z: b };
    disegna();
  });
  const fine = e => {
    const g = gesto;
    if (!g || g.id !== e.pointerId) return;
    clearTimeout(attesa);
    bordi.ferma();
    gesto = null;
    const v = prova;
    prova = null;
    if (e.type === 'pointercancel') return disegna();
    if (g.taglio) {
      if (v?.q && v.q[2] - v.q[0] > 8 && v.q[3] - v.q[1] > 8) ritaglia(viewer.page, v.q, 'Ritaglio');
      disegna();
      return;
    }
    if (g.mosso) {
      if (v && v.a != null) prendi(viewer.page, v.a, v.z);
      else disegna();
      return;
    }
    // un clic (o un tocco) fermo
    ultimoTocco = e.timeStamp;
    const m = M();
    if (!m) return;
    const i = parolaA(m, g.da.x, g.da.y),
      gia = parteDi(i, g.da.x, g.da.y);
    if (gia) return menu(gia, e);
    const b = bloccoA(m, g.da.x, g.da.y);
    if (b >= 0) blocco(b, e);
  };
  ov.addEventListener('pointerup', fine);
  ov.addEventListener('pointercancel', fine);
  ov.addEventListener('pointerleave', () => {
    if (sopra >= 0) {
      sopra = -1;
      disegna();
    }
  });
  // mentre si evidenzia o si ritaglia col dito la pagina non scorre
  const fermo = e => {
    if (gesto && (gesto.tenuto || gesto.taglio)) e.preventDefault();
  };
  ov.addEventListener('touchstart', e => S.modo === 'ritaglio' && e.cancelable && e.touches.length === 1 && e.preventDefault(), { passive: false });
  ov.addEventListener('touchmove', fermo, { passive: false });
  // la pressione lunga serve a evidenziare: niente menu della pagina
  ov.addEventListener(
    'contextmenu',
    e => {
      if (e.pointerType === 'touch' || gesto?.tenuto || performance.now() - ultimoTocco < 600) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  return {
    disegna,
    annulla() {
      gesto = prova = null;
      clearTimeout(attesa);
      disegna();
    },
    // il modello della pagina è cambiato sotto il mouse: le parole si ritrovano dal punto
    riletta() {
      sopra = -1;
      prova = null;
      chiaveBlocchi = '';
      if (gesto && !gesto.taglio) Object.assign(gesto, { a: parolaA(M(), gesto.da.x, gesto.da.y, gesto.mosso), z: null });
      disegna();
    },
    cambiata() {
      sopra = -1;
      chiaveBlocchi = '';
    },
  };
}
