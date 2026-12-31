import { senzaDati } from './passi.js';
import { Store } from '../archivio.js';
import { stripExt } from '../avvio.js';
/* Ricette con le proprie scelte: i passaggi con i loro dati, in questo browser (nella ricetta ci sono solo i nomi). */
const chiave = id => 'ricetta:' + id;

// un passaggio da tenere: niente funzioni, niente dati riconosciuti nel documento, niente nome del documento
const DEL_FILE = '{nome}'; // al posto del nome del documento in testa alle pagine: ogni file ci mette il suo
export function daTenere({ tipo, label, tool, che, dati }) {
  if (tipo === 'oscura') dati = senzaDati(dati);
  const o = dati.passo?.opz;
  if ('nome' in dati) {
    const suo = o?.header && [dati.nome, stripExt(dati.nome || '')].includes(o.hText);
    dati = { ...dati, nome: suo ? DEL_FILE : '', ...(suo ? { passo: { ...dati.passo, opz: { ...o, hText: DEL_FILE } } } : {}) };
  }
  return { tipo, label, tool, che, dati };
}
export const nomiDi = l => l.map(({ label, tool, che }) => ({ label, tool, che }));

export const Salvate = {
  chiave,
  leggi: id => Store.get('ripresa', chiave(id)),
  async metti(id, l) {
    await Store.put('ripresa', l, chiave(id));
    Store.persist();
  },
  copia: async (da, a) => Store.put('ripresa', await Salvate.leggi(da), chiave(a)),
  via: id => Store.del('ripresa', chiave(id)),
};
