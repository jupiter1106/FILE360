// file360: il punto d'ingresso. Qui c'è il nucleo, cioè ciò che serve per mostrare la home e aprire gli strumenti, nell'ordine
// in cui parte. Tutto il resto (i moduli dei singoli strumenti, i servizi per professione, Office…) arriva quando serve con
// carica(nome) (src/app/avvio.js): la build ne fa pezzi separati, scaricati o decompressi solo quando servono.
// Import ed export fra i file li scrive e li controlla tools/build/moduli-es.js.
import * as icone from './app/icone.js';
import * as fondamenta from './app/fondamenta.js';
import * as stati from './app/stati.js';
import * as librerie from './app/librerie.js';
import * as avvio from './app/avvio.js';
import * as privacy from './app/privacy.js';
import * as errori from './app/errori.js';
import * as lavori from './app/lavori.js';
import * as archivio from './app/archivio.js';
import * as marchio from './app/marchio.js';
import * as motore from './app/navigazione.js';
import * as strumentiElenco from './app/strumenti-elenco.js';
import * as sitoPagine from './app/sito-pagine.js';
import * as home from './app/home.js';
import * as preferiti from './app/preferiti-comandi.js';
import * as installa from './app/installa.js';
import * as anteprima from './app/documento-attivo.js';
import * as progetti from './app/progetti.js';
import * as firme from './app/ricette-cloud-attivita.js';
import * as versioni from './app/versioni.js';
import * as novita from './app/novita.js';
import * as scoperta from './app/scoperta.js';
import * as orbita from './app/orbita.js';
import * as segnalazioni from './app/segnalazioni-pagina.js';
import * as compiti from './app/compiti-pagina.js';
import * as apri from './app/apri.js';
import * as incolla from './app/incolla.js';
import * as finestre from './app/finestre.js';
import * as ux from './ux.js';

// la partenza, quando tutti i moduli del nucleo si sono eseguiti: i loro nomi entrano in Moduli (window.file360 per le prove),
// il cloud legge la sua configurazione, l'interfaccia parte
avvio.registraNucleo([
  icone,
  fondamenta,
  stati,
  librerie,
  avvio,
  privacy,
  errori,
  lavori,
  archivio,
  marchio,
  motore,
  strumentiElenco,
  sitoPagine,
  home,
  preferiti,
  installa,
  anteprima,
  progetti,
  firme,
  versioni,
  novita,
  scoperta,
  orbita,
  segnalazioni,
  compiti,
  apri,
  incolla,
  finestre,
  ux,
]);
firme.Cloud.init();
ux.parti();
