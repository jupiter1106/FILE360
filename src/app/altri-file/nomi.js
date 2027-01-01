import { leggiDati } from './dati.js';
import { nuoviMotori } from './passi.js';
import { carica } from '../avvio.js';
import { h } from '../fondamenta.js';
import { uniqueNames } from '../ocr-strumento.js';
import { AutoName } from '../risultato.js';
/* Stessi passaggi su altri file › come si chiamano i PDF che escono: si scrive il nome, e {nome}, {data}, {n} (e {mese}, {anno},
   come in «Rinomina») prendono il loro posto in ogni file. {cliente}, {numero}, {importo}… si leggono nel documento (dati.js): uno
   che manca, o di cui non si è certi, nel nome non entra e lo si dice. */
export const DI_SOLITO = '{nome}-modificato';
const PEZZI = [
    ['{nome}', 'Nome del file'],
    ['{data}', 'Data di oggi'],
    ['{n}', 'Numero progressivo'],
  ],
  // [pezzo, sul pulsante, che cos'è in leggiDati, nell'esempio, come si dice che manca]
  LETTI = [
    ['{cliente}', 'Cliente', 'cliente', 'Rossi S.r.l.', 'il cliente'],
    ['{numero}', 'Numero', 'numero', '128', 'il numero'],
    ['{data documento}', 'Data', 'data documento', '2026-03-04', 'la data'],
    ['{importo}', 'Importo', 'importo', '1.220,00 €', 'l’importo'],
    ['{emesso da}', 'Chi lo emette', 'emesso', 'Bianchi S.p.A.', 'chi lo emette'],
    ['{tipo}', 'Tipo', 'tipo', 'Fattura', 'il tipo'],
  ],
  nelModello = m => LETTI.filter(([p]) => m.includes(p));
export const siLeggono = m => !!nelModello(m || '').length;
const maiuscola = t => t && t[0].toUpperCase() + t.slice(1);

/* al posto di {cliente}, {numero}… ciò che c'è scritto nel documento → { modello, manca: ciò che non si è letto, letto: qualcosa c'è }.
   dati: quelli di leggiDati, o null per l'esempio */
const VUOTO = '\u0001';
function metti(m, dati) {
  const manca = [];
  let letto = false;
  for (const [p, , k, es, detto] of nelModello(m)) {
    let v = es;
    if (dati) {
      v = k === 'tipo' ? maiuscola(dati.etichetta) : dati.dubbi.includes(k) ? '' : dati.valori[k];
      if (k === 'importo' && v) v = `${v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`;
      if (v) letto = true;
      else manca.push(detto);
    }
    // (le graffe di un nome non sono un pezzo)
    m = m.replaceAll(p, v ? String(v).replace(/[{}]/g, '') : VUOTO);
  }
  // con ciò che manca se ne va anche il trattino, la parentesi o il «del» che lo introduceva
  m = m
    .replace(/(?:[\s\-–_,.(]+(?:del|di|da|n\.?|nr\.?|n°))?[\s\-–_,.(]*\u0001[)]*/gi, VUOTO)
    .replace(/^(?:\u0001|[\s\-–_,.)])+/, '')
    .replaceAll(VUOTO, '');
  return { modello: m, manca, letto };
}
// (un punto in fondo, di «S.r.l.», farebbe «S.r.l..pdf»)
const scrivi = async (modello, o) => (await carica('RicetteCorpo')).RicetteCorpo.fill(modello.replace(/\.pdf$/i, ''), o).replace(/[. ]+$/, '');
// {contenuto}: il nome che propone il documento stesso (data, mittente, numero)
const contenuto = async (m, bytes) => (bytes && /\{contenuto\}/.test(m) ? AutoName.propose(bytes).catch(() => '') : '');

/* un modello con dentro i dati del documento. → { modello, manca } */
export async function conDati(m, bytes, motori = null) {
  if (!siLeggono(m) || !bytes) return { modello: m, manca: [] };
  const suoi = motori || nuoviMotori();
  try {
    const dati = await leggiDati(bytes, suoi).catch(() => null),
      x = metti(m, dati || { etichetta: '', valori: {}, dubbi: [] });
    // di questo documento non si è letto niente: il nome del file dice almeno qual è
    return !x.letto && !/\{nome\}/.test(m) ? { ...x, modello: `${x.modello.trim()} {nome}`.trim() } : x;
  } finally {
    if (!motori) suoi.chiudi();
  }
}
export const mancaNelNome = l =>
  l.length ? `nel nome non ho messo ${l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' : ''}${l.at(-1)}: non ne sono sicuro` : '';

/* i nomi dei file usciti: [{ nome, manca }], numerati dopo «da»; uno in cui non è cambiato niente tiene il suo, se il nome non l'ha scelto
   chi li fa (e una foto si chiama come la foto). prova: un esempio, senza documento. Di un file oscurato si legge ciò che resta: un nome coperto non deve finire nel nome del file */
export async function nomiDeiFile(file, modello, { ricetta = '', da = 0, motori = null, prova = false } = {}) {
  const m = modello?.trim() || DI_SOLITO,
    l = [],
    manca = [];
  for (const [i, f] of file.entries()) {
    const x = prova ? metti(m, null) : await conDati(m, f.oscurato ? f.bytes : f.originale || f.bytes, motori);
    manca.push(x.manca);
    l.push(
      `${m === DI_SOLITO ? f.base + (f.fatti.length && !f.foto ? '-modificato' : '') : await scrivi(x.modello, { nome: f.base, ricetta, n: da + i + 1, contenuto: await contenuto(m, f.bytes) })}.pdf`,
    );
  }
  return uniqueNames(l).map((nome, i) => ({ nome, manca: manca[i] }));
}

/* il campo con i pezzi da aggiungere e un esempio che cambia mentre si scrive. esempio: il nome di un file, senza estensione; bytes: se c'è, l'esempio è quello di questo documento; cambia(): si è scritto qualcosa
   → { el, valore() } */
export function campoNomi(modello, esempio, ricetta = () => '', cambia = () => {}, bytes = null) {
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
      m = campo.value.trim() || DI_SOLITO,
      { modello, manca } = bytes && siLeggono(m) ? await conDati(m, bytes) : metti(m, null),
      t = await scrivi(modello, { nome: esempio, ricetta: ricetta(), n: 1 });
    if (g === giro)
      come.textContent = `${bytes && siLeggono(m) ? 'Questo documento' : 'Per esempio'}: ${t}.pdf${manca.length ? ` (${mancaNelNome(manca)})` : ''}`;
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
  const pulsanti = (titolo, l) =>
    h(
      'div',
      {
        class: 'rc-pezzi',
        style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
        role: 'group',
        'aria-label': titolo || 'Aggiungi al nome',
      },
      titolo ? h('span', { class: 'muted small' }, titolo) : null,
      l.map(([p, t]) => h('button', { type: 'button', class: 'chip', onclick: () => aggiungi(p) }, '+ ' + t)),
    );
  campo.setSelectionRange(campo.value.length, campo.value.length);
  mostra();
  return {
    valore: () => campo.value.trim() || DI_SOLITO,
    el: h(
      'div',
      { style: { display: 'grid', gap: '6px' } },
      h('label', { style: { display: 'grid', gap: '6px', fontWeight: 600 } }, 'Nome dei PDF', campo),
      pulsanti('', PEZZI),
      pulsanti('Letti in ogni documento', LETTI),
      come,
    ),
  };
}
