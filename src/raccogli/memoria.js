import { Sha256, Store } from '../app/archivio.js';
/* Evidenzia e raccogli · il lavoro si ritrova il giorno dopo
   Un documento per volta, sul dispositivo (archivio «ripresa», che il Centro privacy svuota): le parti, il foglio, le immagini,
   il ripasso e le citazioni. Mai il file di partenza: riaprendolo si riconosce dalla sua impronta. */
const QUANTI = 8,
  TESTA = 'raccogli:';
export const impronta = bytes => Sha256.of(bytes);
export const Memoria = {
  leggi: fp => Store.get('ripresa', TESTA + fp).catch(() => null),
  async salva(fp, dati) {
    try {
      await Store.put('ripresa', { ...dati, quando: Date.now() }, TESTA + fp);
      const chiavi = (await Store.keys('ripresa')).filter(k => String(k).startsWith(TESTA));
      if (chiavi.length <= QUANTI) return true;
      const tutti = await Promise.all(chiavi.map(async k => [k, (await Store.get('ripresa', k))?.quando || 0]));
      for (const [k] of tutti.sort((a, b) => b[1] - a[1]).slice(QUANTI)) await Store.del('ripresa', k);
      return true;
    } catch (e) {
      console.warn('raccogli: salvataggio', e);
      return false;
    }
  },
  togli: fp => Store.del('ripresa', TESTA + fp).catch(() => {}),
};
