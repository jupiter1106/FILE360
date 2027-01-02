import { h, ic } from './fondamenta.js';
/* file360 · Le pagine quasi illeggibili (fax sgranati, fotocopie di fotocopie): meglio saperlo subito che ricontrollare cinquanta
   numeri. Il segnale è la quota di parole che nessuno dei due motori ha letto con sicurezza, a letture finite (le date ricostruite dalle
   righe vicine contano per com'erano: parola.era). Misurata su 45 fax di estratti conto: dal 19% in su nelle cinque pagine dove resta
   sbagliato almeno un importo su quattro, sotto il 18% in tutte le altre tranne una (test/bench/seconda_bench.js) */
const INCERTA = 50; // sicurezza sotto la quale una parola di solito è sbagliata
const TROPPE = 0.185;

export function quasiIlleggibile(righe) {
  const ws = righe.flatMap(l => l.words || []).filter(w => (w.text || '').match(/[\p{L}\d]/gu)?.length > 1);
  return ws.length > 11 && ws.filter(w => (w.era ?? w.confidence ?? 100) < INCERTA).length > ws.length * TROPPE;
}

const elenco = L => (L.length < 2 ? `${L}` : `${L.slice(0, -1).join(', ')} e ${L[L.length - 1]}`);
// «La pagina è quasi illeggibile», «La pagina 3 è…», «Le pagine 3, 5 e 8 sono…»
export const frasePagine = (pagine, tutte) =>
  pagine.length > 1 ? `Le pagine ${elenco(pagine)} sono quasi illeggibili` : `La pagina${tutte > 1 ? ' ' + pagine[0] : ''} è quasi illeggibile`;

/* in cima al risultato: quali pagine rifare, e come. null se non ce ne sono */
export const avvisoPagine = (pagine, tutte) =>
  pagine?.length
    ? h(
        'div',
        { class: 'rv-cta', role: 'note', style: { '--accent': 'var(--warn)' } },
        ic('alert', 18),
        h(
          'div',
          { class: 'grow' },
          h('b', {}, frasePagine(pagine, tutte)),
          h(
            'div',
            { class: 'muted small' },
            'Il testo letto non è affidabile. Conviene rifare la scansione a 300 dpi dal foglio originale, oppure fotografarlo con buona luce.',
          ),
        ),
      )
    : null;

// più file insieme: una frase sola nella nota del risultato
export function pagineDaRifare(esiti, docs) {
  const L = esiti.flatMap((r, i) => (r?.illeggibili?.length ? [`${docs[i].name}${docs[i].numPages > 1 ? ` (pag. ${elenco(r.illeggibili)})` : ''}`] : []));
  return L.length ? `Quasi illeggibile, conviene rifare la scansione: ${L.join('; ')}.` : '';
}
