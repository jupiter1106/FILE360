import { Ads } from './documento-attivo.js';
import { SITE_BASE, aggiungiStile, h, ic } from './fondamenta.js';
import STILE_DEL_MODULO from '../stile/moduli/app-pubblicita.css';
aggiungiStile(STILE_DEL_MODULO, 'app-pubblicita');
/* file360 · Spazi pubblicitari: sponsor, AdSense e anteprima (nel nucleo resta la facciata Ads, che li accende solo se configurati) */
export const AdsCorpo = (() => {
  const { C, FORMAT } = Ads,
    mode = Ads.mode();
  const FISCAL = new Set(['fatture', 'xbrl', 'firme']);
  // sponsor diretti: scelti per posizione e (se indicato) per strumento; i fiscali vanno sulle pagine fiscali
  const sponsorFor = (where, tool) => {
    const list = (C.sponsors || []).filter(
      s => (!s.where || s.where.includes(where)) && (!s.tools || (tool && s.tools.includes(tool)) || (s.tools.includes('fisco') && FISCAL.has(tool))),
    );
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  };
  const label = (t, why = true) =>
    h(
      'div',
      { class: 'ad-l' },
      h('span', {}, t),
      why ? h('a', { href: new URL('contatti/#pubblicita', SITE_BASE).pathname }, 'Perché vedo questo spazio?') : null,
    );
  function native(sp) {
    return h(
      'a',
      { class: 'ad-native', href: sp.url, target: '_blank', rel: 'sponsored noopener' },
      h('span', { class: 'lg' }, sp.logo ? h('img', { src: sp.logo, alt: '', loading: 'lazy' }) : ic('seal', 20)),
      h('span', { class: 'tx' }, h('b', {}, sp.title), h('span', {}, sp.text || '')),
      h('span', { class: 'go' }, sp.cta || 'Scopri'),
    );
  }
  let adsenseLoaded = false;
  function adsense(box, where) {
    const slotId = C.adsense && C.adsense.slots && C.adsense.slots[where];
    if (!slotId || !C.adsense.client) return false;
    if (!adsenseLoaded) {
      adsenseLoaded = true;
      const s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(C.adsense.client);
      document.head.append(s);
    }
    const ins = h('ins', {
      class: 'adsbygoogle',
      style: { display: 'block', width: '100%', height: '100%' },
      'data-ad-client': C.adsense.client,
      'data-ad-slot': slotId,
      'data-ad-format': FORMAT[where] === 'rect' ? 'rectangle' : 'horizontal',
      'data-full-width-responsive': 'false',
    });
    box.append(ins);
    // caricato solo quando lo spazio sta per entrare nello schermo
    const io = new IntersectionObserver(
      es => {
        if (es.some(e => e.isIntersecting)) {
          io.disconnect();
          try {
            (window.adsbygoogle = window.adsbygoogle || []).push({});
          } catch (e) {
            console.warn(e);
          }
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(box);
    return true;
  }
  function slot(where, tool = null) {
    if (!Ads.on(where)) return null;
    const fmt = FORMAT[where];
    if (fmt === 'native') {
      const sp =
        mode === 'preview'
          ? { title: 'Spazio sponsor', text: 'Qui compare la scheda di uno sponsor: logo, una riga di testo e il collegamento.', url: '#', cta: 'Scopri' }
          : sponsorFor(where, tool);
      if (!sp) return null;
      return h('div', { class: 'ad res-ad' }, label('Sponsor'), native(sp));
    }
    const box = h('div', { class: 'ad-box' });
    const wrap = h('aside', { class: `ad ${fmt}`, 'aria-label': 'Spazio pubblicitario' }, label(mode === 'sponsor' ? 'Sponsor' : 'Pubblicità'), box);
    if (mode === 'preview') box.append(h('span', { class: 'ad-ph' }, fmt === 'rect' ? '300 × 250' : innerWidth < 760 ? '320 × 100' : '728 × 90'));
    else if (mode === 'sponsor') {
      const sp = sponsorFor(where, tool);
      if (!sp) return null;
      box.classList.add('has-native');
      box.append(native(sp));
    } else if (mode === 'adsense') {
      if (!adsense(box, where)) return null;
    }
    return wrap;
  }
  // preferenze sul consenso (il messaggio di consenso di Google, se attivo)
  // preferenze sul consenso (il messaggio di consenso di Google, se attivo)
  const consenso = () => {
    try {
      (window.googlefc = window.googlefc || {}).callbackQueue = window.googlefc.callbackQueue || [];
      window.googlefc.callbackQueue.push(() => window.googlefc.showRevocationMessage());
    } catch (er) {
      console.warn(er);
    }
  };
  return { slot, consenso };
})();
