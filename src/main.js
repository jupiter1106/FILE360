// file360: il punto d'ingresso. Qui c'è il nucleo, cioè ciò che serve per mostrare la home e aprire gli strumenti, nell'ordine
// in cui parte. Tutto il resto (i moduli dei singoli strumenti, i servizi per professione, Office…) arriva quando serve con
// carica(nome) (src/app/00-avvio.js): la build ne fa pezzi separati, scaricati o decompressi solo quando servono.
// Import ed export fra i file li scrive e li controlla tools/build/moduli-es.js.
import * as icone from './app/icone.js';
import * as fondamenta from './app/fondamenta.js';
import * as librerie from './app/librerie.js';
import * as avvio from './app/00-avvio.js';
import * as privacy from './app/privacy.js';
import * as errori from './app/errori.js';
import * as lavori from './app/lavori.js';
import * as archivio from './app/archivio.js';
import * as marchio from './app/marchio.js';
import * as motore from './app/01-motore-testo-pdf.js';
import * as strumentiElenco from './app/strumenti-elenco.js';
import * as sitoPagine from './app/sito-pagine.js';
import * as home from './app/home.js';
import * as preferiti from './app/02-preferiti-recenti-e-command.js';
import * as installa from './app/02b-installa.js';
import * as anteprima from './app/15-anteprima-documento-attivo-progetti.js';
import * as progetti from './app/progetti.js';
import * as firme from './app/16-firma-digitale-pades-con.js';
import * as novita from './app/17-novita.js';
import * as scoperta from './app/17b-scoperta.js';
import * as orbita from './app/18-orbita.js';
import * as segnalazioni from './app/20-segnalazioni.js';
import * as compiti from './app/21-compiti.js';
import * as apri from './app/22-apri.js';
import * as ux from './ux.js';

// la partenza, quando tutti i moduli del nucleo si sono eseguiti: i loro nomi entrano in Moduli (window.file360 per le prove),
// il cloud legge la sua configurazione, l'interfaccia parte
avvio.registraNucleo([
  icone,
  fondamenta,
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
  novita,
  scoperta,
  orbita,
  segnalazioni,
  compiti,
  apri,
  ux,
]);
firme.Cloud.init();
ux.parti();
