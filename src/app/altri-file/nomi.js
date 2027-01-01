import { carica } from '../avvio.js';
import { h } from '../fondamenta.js';
import { uniqueNames } from '../ocr-strumento.js';
import { AutoName } from '../risultato.js';
/* Stessi passaggi su altri file › come si chiamano i PDF che escono: si scrive il nome, e {nome}, {data}, {n} (e {mese}, {anno},
   come in «Rinomina») prendono il loro posto in ogni file. */
export const DI_SOLITO = '{nome}-modificato';
const PEZZI = [
  ['{nome}', 'Nome del file'],
  ['{data}', 'Data di oggi'],
  ['{n}', 'Numero'],
];
// (un punto in fondo, di «S.r.l.», farebbe «S.r.l..pdf»)
const scrivi = async (modello, o) => (await carica('RicetteCorpo')).RicetteCorpo.fill(modello.replace(/\.pdf$/i, ''), o).replace(/[. ]+$/, '');
// {contenuto}: il nome che propone il documento stesso (data, mittente, numero)
const contenuto = async (m, bytes) => (bytes && /\{contenuto\}/.test(m) ? AutoName.propose(bytes).catch(() => '') : '');

// i nomi dei file usciti: { base, fatti }, numerati dopo «da»; uno in cui non è cambiato niente tiene il suo, se il nome non l'ha scelto chi li fa
export async function nomiDeiFile(file, modello, ricetta = '', da = 0) {
  const m = modello?.trim() || DI_SOLITO,
    l = [];
  for (const [i, f] of file.entries())
    l.push(
      `${m === DI_SOLITO ? f.base + (f.fatti.length ? '-modificato' : '') : await scrivi(m, { nome: f.base, ricetta, n: da + i + 1, contenuto: await contenuto(m, f.bytes) })}.pdf`,
    );
  return uniqueNames(l);
}

/* il campo con i pezzi da aggiungere e un esempio che cambia mentre si scrive. esempio: il nome di un file, senza estensione; cambia(): si è scritto qualcosa
   → { el, valore() } */
export function campoNomi(modello, esempio, ricetta = () => '', cambia = () => {}) {
  const campo = h('input', {
      class: 'input rc-nomi',
      value: modello?.trim() || DI_SOLITO,
      maxlength: 120,
      spellcheck: 'false',
      autocomplete: 'off',
      oninput: () => mostra(),
    }),
    come = h('span', { class: 'muted small rc-nomi-es', style: { overflowWrap: 'anywhere' } });
  let giro = 0;
  async function mostra() {
    cambia();
    const g = ++giro,
      t = await scrivi(campo.value.trim() || DI_SOLITO, { nome: esempio, ricetta: ricetta(), n: 1 });
    if (g === giro) come.textContent = `Per esempio: ${t}.pdf`;
  }
  const aggiungi = p => {
    const a = campo.selectionStart ?? campo.value.length,
      b = campo.selectionEnd ?? a,
      prima = campo.value.slice(0, a),
      dopo = campo.value.slice(b),
      testo = `${prima && !/[\s\-_(]$/.test(prima) ? ' ' : ''}${p}${dopo && !/^[\s\-_).]/.test(dopo) ? ' ' : ''}`;
    campo.setRangeText(testo, a, b, 'end');
    campo.focus();
    mostra();
  };
  campo.setSelectionRange(campo.value.length, campo.value.length);
  mostra();
  return {
    valore: () => campo.value.trim() || DI_SOLITO,
    el: h(
      'div',
      { style: { display: 'grid', gap: '6px' } },
      h('label', { style: { display: 'grid', gap: '6px', fontWeight: 600 } }, 'Nome dei PDF', campo),
      h(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }, role: 'group', 'aria-label': 'Aggiungi al nome' },
        PEZZI.map(([p, t]) => h('button', { type: 'button', class: 'chip', onclick: () => aggiungi(p) }, '+ ' + t)),
      ),
      come,
    ),
  };
}
