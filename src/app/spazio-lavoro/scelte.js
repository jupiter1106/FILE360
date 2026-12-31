import { h, ic } from '../fondamenta.js';

/* ---------- le scelte attive, in una riga sopra il pulsante principale (telefono) ----------
   «Italiano · Accurata · tutte le pagine»: si legge che cosa succederà prima di premere, senza aprire «Opzioni».
   Le scelte si leggono dalle opzioni stesse (il titolo della sezione dice quale): una sola fonte, sempre aggiornata.
   Per ogni strumento che converte: [inizio del titolo della sezione, come si scrive il valore]. */
const come = t => v => t.replace('*', v.toLowerCase());
const PAGINE = ['Pagine', v => (v === 'Tutte' ? 'tutte le pagine' : /^pag/.test(v) ? v : 'solo alcune pagine')];
const OCR = [['Lingua'], ['Precisione'], PAGINE];
const RIGA = {
  ocr: OCR,
  word: OCR,
  excel: [['Fogli di Excel', v => v.replace('Un foglio per', 'Foglio per')], ['Cosa riportare', v => (v === 'Tutta la pagina' ? '' : v.toLowerCase())], PAGINE],
  immagini: [['Formato pagina'], ['Orientamento', v => (v === 'Automatico' ? '' : v.toLowerCase())], ['Qualità', come('qualità *')]],
  immaginipdf: [['Cosa vuoi', v => (/^pagine/i.test(v) ? '' : v)], ['Formato'], ['Risoluzione'], PAGINE],
  comprimi: [
    ['Deve stare', v => (v === 'Libero' ? '' : 'peso per ' + v)],
    ['Livello', come('compressione *')],
  ],
  pdfa: [['Standard'], ['Modalità', come('modalità *')]],
  pdfppt: [['Diapositive'], ['Qualità', come('qualità *')]],
  pdftesto: [['Cosa ottenere']],
  vettoriale: [['Colori']],
  estrai: [['Dati', null, 'tipi di dati'], ['Formato']],
  estrattoconto: [['Formato']],
  visure: [['Formato']],
  fatture: [['Cosa vuoi'], ['Fatture da'], ['Layout', come('layout *')]],
};

const visto = e => !e.closest('[hidden], [style*="display: none"]');
// il nome breve di una voce: il titolo in grassetto se c'è, altrimenti il testo senza le spiegazioni né le parentesi
function nome(e) {
  const t = e.querySelector('b') || [...e.childNodes].find(n => n.textContent.trim()) || e;
  const primo = t.nodeType === 1 && t.tagName === 'SPAN' ? t.firstChild || t : t;
  return primo.textContent.replace(/\s*\(.*/, '').trim();
}
function valore(sez, piu) {
  const campo = [...sez.querySelectorAll('input.input')].find(x => visto(x) && x.value.trim());
  if (campo && /^Pagine/.test(sez.textContent)) return 'pag. ' + campo.value.trim();
  const su = [...sez.querySelectorAll('.seg .on, .chip.on, [aria-pressed="true"], select')].filter(visto);
  const v = su.length
    ? su.map(e => (e.tagName === 'SELECT' ? e.selectedOptions[0]?.text || '' : nome(e)))
    : [...sez.querySelectorAll('.check input:checked')].filter(visto).map(e => nome(e.parentElement.querySelector('span')));
  return v.length > 2 ? `${v.length} ${piu || (/^Lingua/.test(sez.textContent) ? 'lingue' : 'scelte')}` : v.join(', ');
}
function leggi(foglio, id) {
  const sezioni = [...foglio.querySelectorAll('.sec')].filter(visto);
  const t = RIGA[id]
    .map(([titolo, scrivi, piu]) => {
      const s = sezioni.find(x => x.querySelector('.sec-t')?.textContent.trim().startsWith(titolo));
      const v = s ? valore(s, piu) : '';
      return v && scrivi ? scrivi(v) : v;
    })
    .filter(Boolean)
    .join(' · ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function rigaScelte(ws, id, foglio, piede, apri) {
  if (!RIGA[id]) return;
  const testo = h('span', {}),
    nota = h('small', { hidden: true });
  const riga = h('button', { type: 'button', class: 'sl-scelte', hidden: true, onclick: apri }, testo, ' ', nota, ic('right', 14));
  let atteso = 0;
  const scrivi = () => {
    atteso = 0;
    const t = leggi(foglio, id);
    riga.hidden = !t;
    ws.toggleAttribute('data-scelte', !!t);
    const lettura = piede.querySelector('.spec-note:not([hidden])'),
      breve = lettura?.dataset.breve || '';
    if (t === testo.textContent && breve === nota.textContent) return;
    testo.textContent = t;
    // la lettura anticipata delle scansioni sta qui, in due parole: il suo avviso alzava il piede di 74 px
    nota.replaceChildren(...(breve ? [lettura.matches('.ok') ? ic('check', 14, 2.6) : h('span', { class: 'jp-spin' }), breve] : []));
    nota.hidden = !breve;
    riga.setAttribute('aria-label', `Scelte attive: ${t}${breve ? ` ${breve}` : ''}. Apri le opzioni${breve ? `. ${lettura.textContent}` : ''}`);
  };
  const poi = () => (atteso ||= requestAnimationFrame(scrivi));
  // le scelte cambiano con un tocco (anche sulle pagine), scrivendo o quando lo strumento ridisegna le sue opzioni
  for (const ev of ['input', 'change', 'click']) ws.addEventListener(ev, poi);
  new MutationObserver(poi).observe(foglio, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'hidden'] });
  piede.prepend(riga);
  new MutationObserver(poi).observe(piede, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-breve', 'hidden'] });
  scrivi();
}
