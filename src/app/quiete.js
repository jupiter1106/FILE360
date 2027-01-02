import { Moduli } from './avvio.js';
import { BgFlow } from '../ux.js';
/* ---------- Pagina ferma, computer fermo ----------
   Dopo un po' che nessuno tocca niente si fermano logo, orbita, scene, sfondo e filmato «Come funziona»: una pagina lasciata
   aperta non consuma quasi niente. Al primo movimento tutto riparte da dove era. Il segno «sto lavorando» non si ferma mai.
   Le classi vanno sui singoli elementi: una sola sulla pagina ne ricalcolerebbe tutto lo stile al primo tocco. */
export const Quiete = (() => {
  const DOPO = 10000, // logo, orbita, scene e sfondo
    FILMATO = 30000, // il filmato si guarda senza toccare niente: quattro giri interi
    BELLO = 5000, // e si ferma sul suo istante più chiaro (POSTER in promo.js)
    RICONTROLLO = 30000; // ciò che è entrato nella pagina mentre era ferma (un risultato, un altro logo)
  let ultimo = performance.now(),
    quieta = false,
    attesa = 0,
    risveglio = 0;
  const fermi = new Set(), // gli elementi con la loro classe, da ridare al risveglio
    tutti = (q, f) => document.querySelectorAll(q).forEach(el => !el.closest('.riposo') && f(el));
  const segna = (el, c) => {
    el.classList.add(c);
    fermi.add(el);
  };
  const CLASSI = ['l-ferma', 'o-ferma', 'pv-quieta'];
  function fermaTutto() {
    if (!quieta) {
      quieta = true;
      BgFlow.pausa(true);
      Moduli.scenePausa?.(true); // orbita-ill.js, se la home l'ha già chiesto
    }
    tutti('.logo-live:not(.l-ferma)', el => {
      segna(el, 'l-ferma');
      // quello in fondo alla pagina, non disegnato (content-visibility), non si accorgerebbe della classe: lo stile si chiede
      const giro = el.querySelector('.lg-a');
      if (giro) getComputedStyle(giro).animationPlayState;
    });
    tutti('.orb-blob:not(.o-ferma)', el => segna(el, 'o-ferma'));
    tutti('.orb-persp:not(.o-ferma)', el => {
      el.fermo?.(true); // in un colpo: frenare piano rifaceva lo stile a ogni fotogramma (264 ms di lavoro), e gira così lenta che non si nota
      segna(el, 'o-ferma');
    });
  }
  function fermaFilmati() {
    tutti('.pv:not(.pv-quieta)', el => {
      const t = el.querySelector('.pv-scene')?.getAnimations()[0];
      const giro = +t?.effect?.getTiming().duration || 0,
        manca = giro ? (((BELLO - (t.currentTime || 0)) % giro) + giro) % giro : 0;
      setTimeout(() => quieta && el.isConnected && segna(el, 'pv-quieta'), manca);
    });
  }
  function guarda() {
    attesa = 0;
    const da = performance.now() - ultimo;
    if (da >= DOPO) fermaTutto();
    if (da >= FILMATO) fermaFilmati();
    attesa = setTimeout(guarda, da < DOPO ? DOPO - da : da < FILMATO ? FILMATO - da : RICONTROLLO);
  }
  function riparti() {
    risveglio = 0;
    if (quieta) {
      quieta = false;
      BgFlow.pausa(false);
      Moduli.scenePausa?.(false);
    }
    for (const el of fermi) {
      if (el.closest('.riposo')) continue; // la home messa da parte: riparte quando torna
      fermi.delete(el);
      el.classList.remove(...CLASSI);
      el.fermo?.(false); // (con il mouse su una voce resta ferma: riparte quando se ne va)
    }
  }
  // il movimento del mouse fa ripartire subito; un tocco o un tasto poco dopo, così la risposta al gesto non aspetta
  const mosso = e => {
    ultimo = performance.now();
    if (!quieta && !fermi.size) return;
    const poi = e.type === 'pointermove' && e.pointerType === 'mouse' ? 0 : e.type === 'keydown' ? 1000 : 400;
    if (risveglio && (poi !== 1000 || !quieta)) return;
    clearTimeout(risveglio);
    risveglio = setTimeout(riparti, poi);
    clearTimeout(attesa);
    attesa = setTimeout(guarda, DOPO);
  };
  for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'popstate', 'hashchange', 'focus'])
    addEventListener(t, mosso, { passive: true, capture: true });
  attesa = setTimeout(guarda, DOPO);
  return {
    get ferma() {
      return quieta;
    },
  };
})();
