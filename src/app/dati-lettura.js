import { carica } from './avvio.js';
import { KeyData } from './docfields.js';
/* I dati principali di un documento già letto pagina per pagina ({ p, text, items }): tipo, data, chi emette, destinatario…
   Per un contratto «chi emette» non ha senso: contano le due parti e la data della firma, che legge il motore di
   «Dati del contratto». Ciò che resta incerto resta vuoto: un nome sbagliato fa più danno di una casella vuota. */
export async function datiDaPagine(pages) {
  await carica('COMUNI_IT').catch(() => {}); // città e province: il risultato non dipende da quando si apre lo strumento
  const r = KeyData.extractLayout(pages);
  if (r.summary.tipoId === 'contratto') await parti(r, pages);
  return r;
}
async function parti(r, pages) {
  const { DatiContratto } = await carica('DatiContratto').catch(() => ({}));
  if (!DatiContratto) return;
  const D = DatiContratto.estrai(pages.map(p => ({ p: p.p, testo: p.text }))),
    voce = k => D.voci.filter(v => v.k === k),
    firma = voce('firma')[0]?.iso,
    // «il Condominio Le Querce», «la ditta Tetti Sicuri» → il nome; «il consumatore che acquista…» non è un nome
    nome = v =>
      v.replace(/^(?:il|la|lo|l['’]|gli|le|i)\s*(?:(?:spett\.le\s+)?(?:ditta|societ[àa]|impresa)\s+)?(?=[A-ZÀ-Ý])/i, (m, i, t) =>
        /^[A-ZÀ-Ý]/.test(t.slice(m.length)) ? '' : m,
      ),
    P = voce('parte')
      .map(v => ({ nome: nome(v.v), ruolo: v.l }))
      .filter(v => /^["«“]?[A-ZÀ-Ý0-9]/.test(v.nome) && !/^(?:il|la|lo|gli|le|i|chi|ogni)\s|\b(?:consumatore|utente)\b/i.test(v.nome));
  const s = r.summary;
  if (firma) {
    s.dataISO = firma;
    s.data = firma.split('-').reverse().join('/');
  }
  if (P.length) {
    s.parti = P;
    s.controparte = P[0].nome;
    s.destinatario = P[1]?.nome || '';
  }
  KeyData.testa(r);
}
