// Le metriche del banco: nome, unità, se è meglio meno o più, quanto possono peggiorare prima di bloccare, e l'obiettivo
// della roadmap (docs/ROADMAP-STRUTTURA.md) con la fase in cui va raggiunto.
//
// blocca:  'sempre' → misura deterministica (stesso commit, stesso numero): blocca anche nel controllo su GitHub;
//          'locale' → misura di tempo nel browser: blocca nella batteria (sempre sulla stessa macchina), su GitHub è
//                     solo informativa (le macchine di GitHub cambiano e hanno un altro processore);
//          'mai'    → informativa (cresce con le funzioni: non è un difetto in sé).
// tolleranza: peggioramento ammesso rispetto al riferimento, il maggiore tra rel (frazione) e abs (unità della misura).
//             Il TBT conta solo la parte dei compiti oltre 50 ms: amplifica le variazioni della macchina (con il
//             processore più lento del 20 % sale del 35 % circa), per questo la sua tolleranza è più larga.
'use strict';
const ms = (rel = 0.3, abs = 60) => ({ rel, abs });
const fisso = (abs = 0) => ({ rel: 0, abs });

const M = {
  /* —— peso di ciò che si scarica —— */
  'peso.html_kb': { nome: 'Pagina iniziale (HTML)', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.05, abs: 5 }, obiettivo: 100, fase: 3 },
  'peso.core_js_kb': { nome: 'Codice d’avvio', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 10 }, obiettivo: 300, fase: 2 },
  'peso.core_js_br_kb': { nome: 'Codice d’avvio compresso', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 4 }, obiettivo: 95, fase: 2 },
  // obiettivi dello stile rivisti il 17/12/2026 (fase 3, docs/ROADMAP-STRUTTURA.md): i valori raggiunti senza cambiare l'aspetto;
  // 2.200 regole e un solo sistema chiedevano di riscrivere i componenti a mano
  'peso.css_kb': { nome: 'Stile', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 6 }, obiettivo: 180, fase: 3 },
  'peso.css_br_kb': { nome: 'Stile compresso', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 2 }, obiettivo: 66, fase: 3 },
  'peso.avvio_br_kb': { nome: 'Totale obbligatorio alla prima visita (compresso)', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 8 }, obiettivo: 260, fase: 3 },
  'peso.blocchi_rimandati': { nome: 'Blocchi di codice rimandati', unita: '', meglio: 'mai', blocca: 'mai', tolleranza: fisso(), obiettivo: null, fase: null },
  'peso.precache_kb': { nome: 'Scaricato dal service worker all’installazione', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.05, abs: 50 }, obiettivo: 1500, fase: 2 },
  'peso.precache_br_kb': { nome: '…compresso', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.05, abs: 20 }, obiettivo: 500, fase: 2 },
  'peso.csp_impronte': { nome: 'Impronte di script nella CSP', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(2), obiettivo: 3, fase: 2 },

  /* —— struttura del codice —— */
  'codice.file': { nome: 'File di codice', unita: '', meglio: 'mai', blocca: 'mai', tolleranza: fisso(), obiettivo: null, fase: null },
  'codice.righe': { nome: 'Righe di codice', unita: '', meglio: 'mai', blocca: 'mai', tolleranza: fisso(), obiettivo: null, fase: null },
  'codice.file_oltre_1500_righe': { nome: 'File oltre 1.500 righe', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 0, fase: 2 },
  'codice.righe_max_file': { nome: 'Righe del file più lungo', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.05, abs: 50 }, obiettivo: 1500, fase: 2 },   // righe formattate (Prettier, 2.7a)
  'codice.righe_oltre_200_car': { nome: 'Righe oltre 200 caratteri', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 30 }, obiettivo: 300, fase: 2 },
  'codice.globali': { nome: 'Nomi globali di primo livello', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(5), obiettivo: 10, fase: 2 },
  'codice.accoppiamenti': { nome: 'Dipendenze implicite tra file (nomi globali)', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(5), obiettivo: 0, fase: 2 },
  'codice.moduli_es_pct': { nome: 'File in moduli ES (import/export)', unita: '%', meglio: 'piu', blocca: 'sempre', tolleranza: fisso(), obiettivo: 100, fase: 2 },
  'codice.xhr_sincrone': { nome: 'Scaricamenti sincroni (bloccano la pagina)', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 0, fase: 2 },
  'codice.patch_prototipi': { nome: 'Modifiche ai prototipi del DOM', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 2, fase: 2 },   // 2.7b: le due che restano sono volute (ROADMAP, riga 2.7b)
  'codice.getter_su_window': { nome: 'Getter magici su window', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 0, fase: 2 },
  'codice.innerhtml': { nome: 'Assegnazioni innerHTML', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 20, fase: 2 },   // 2.7b: rivista una per una; conta che non crescano (ROADMAP, riga 2.7b)
  'codice.animate_infinite': { nome: 'Animazioni JS infinite', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 0, fase: 1 },
  'codice.css_nel_js_kb': { nome: 'Stile scritto dentro il JS', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(1), obiettivo: 0, fase: 3 },

  /* —— stile —— */
  'stile.kb_sorgente': { nome: 'Stile sorgente, senza commenti', unita: 'KB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.03, abs: 8 }, obiettivo: 600, fase: 3 },
  'stile.regole': { nome: 'Regole CSS', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.02, abs: 40 }, obiettivo: 4716, fase: 3 },
  'stile.has': { nome: 'Regole con :has()', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(2), obiettivo: 30, fase: 3 },
  'stile.important': { nome: '!important', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(2), obiettivo: 97, fase: 3 },
  'stile.selettori_doppi': { nome: 'Selettori ripetuti tra i due sistemi', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(2), obiettivo: 133, fase: 3 },
  'stile.sistemi': { nome: 'Sistemi di stile sovrapposti', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 2, fase: 3 },

  /* —— repository —— */
  'repo.tracciato_mb': { nome: 'Repository tracciato', unita: 'MB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.02, abs: 20 }, obiettivo: 130, fase: 4 },
  'repo.build_in_git_mb': { nome: 'Build pubblicata dentro git', unita: 'MB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.02, abs: 20 }, obiettivo: 45, fase: 4 },
  'repo.mappa_in_git_mb': { nome: 'Tessere della mappa dentro git', unita: 'MB', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.02, abs: 20 }, obiettivo: 0, fase: 4 },
  'repo.file_tracciati': { nome: 'File tracciati', unita: '', meglio: 'mai', blocca: 'mai', tolleranza: fisso(), obiettivo: null, fase: null },
  'repo.file_alla_radice': { nome: 'File alla radice', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(1), obiettivo: 8, fase: 4 },
  'repo.documenti_alla_radice': { nome: 'Documenti .md alla radice', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 1, fase: 4 },
  'repo.readme': { nome: 'README', unita: 'sì=1', meglio: 'piu', blocca: 'sempre', tolleranza: fisso(), obiettivo: 1, fase: 0 },
  'repo.ci': { nome: 'Controllo automatico su GitHub', unita: 'sì=1', meglio: 'piu', blocca: 'sempre', tolleranza: fisso(), obiettivo: 1, fase: 0 },
  'repo.resti_netlify': { nome: 'File che restano da Netlify', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(), obiettivo: 0, fase: 4 },

  /* —— avvio —— */
  'avvio.telefono_prima.fcp_ms': { nome: 'Telefono, prima visita: primo contenuto', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.2, 250), obiettivo: 1500, fase: 3 },
  'avvio.telefono_prima.usabile_ms': { nome: 'Telefono, prima visita: home usabile', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.2, 300), obiettivo: 2500, fase: 3 },
  'avvio.telefono_prima.blocco_max_ms': { nome: 'Telefono, prima visita: blocco più lungo', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 50), obiettivo: 100, fase: 2 },
  'avvio.telefono_prima.tbt_ms': { nome: 'Telefono, prima visita: tempo bloccato (TBT)', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.5, 150), obiettivo: 150, fase: 2 },
  'avvio.telefono_prima.script_ms': { nome: 'Telefono, prima visita: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 100), obiettivo: null, fase: null },
  'avvio.telefono_prima.stile_ms': { nome: 'Telefono, prima visita: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 100), obiettivo: null, fase: null },
  'avvio.telefono_prima.scaricati_kb': { nome: 'Telefono, prima visita: scaricati in 6 s (tutti)', unita: 'KB', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.1, 50), obiettivo: null, fase: null },
  'avvio.telefono_ritorno.fcp_ms': { nome: 'Telefono, ritorno: primo contenuto', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.25, 150), obiettivo: 600, fase: 1 },
  'avvio.telefono_ritorno.usabile_ms': { nome: 'Telefono, ritorno: home usabile', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.25, 150), obiettivo: 700, fase: 1 },
  'avvio.telefono_ritorno.blocco_max_ms': { nome: 'Telefono, ritorno: blocco più lungo', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 50), obiettivo: 100, fase: 2 },
  'avvio.telefono_ritorno.tbt_ms': { nome: 'Telefono, ritorno: tempo bloccato (TBT)', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.5, 150), obiettivo: 100, fase: 2 },
  'avvio.telefono_ritorno.script_ms': { nome: 'Telefono, ritorno: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'avvio.telefono_ritorno.stile_ms': { nome: 'Telefono, ritorno: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'avvio.telefono_ritorno.scaricati_kb': { nome: 'Telefono, ritorno: scaricati dalla rete', unita: 'KB', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'avvio.computer_prima.fcp_ms': { nome: 'Computer: primo contenuto', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 80), obiettivo: 250, fase: 3 },
  'avvio.computer_prima.usabile_ms': { nome: 'Computer: home usabile', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 80), obiettivo: 300, fase: 3 },
  'avvio.computer_prima.blocco_max_ms': { nome: 'Computer: blocco più lungo', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 40), obiettivo: 50, fase: 2 },
  'avvio.computer_prima.tbt_ms': { nome: 'Computer: tempo bloccato (TBT)', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 40), obiettivo: 0, fase: 2 },
  'avvio.computer_prima.script_ms': { nome: 'Computer: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'avvio.computer_prima.stile_ms': { nome: 'Computer: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'avvio.computer_prima.scaricati_kb': { nome: 'Computer: scaricati in 3 s', unita: 'KB', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },

  /* —— reattività (telefono, processore 4× più lento) —— */
  'reattivita.ricerca.inp_ms': { nome: 'Ricerca: risposta al tasto (INP)', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 40), obiettivo: 60, fase: 3 },
  'reattivita.ricerca.stile_ms': { nome: 'Ricerca: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 60), obiettivo: 80, fase: 3 },
  'reattivita.ricerca.script_ms': { nome: 'Ricerca: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'reattivita.apri_strumento.inp_ms': { nome: 'Apri strumento: risposta al tocco (INP)', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 50), obiettivo: 120, fase: 3 },
  'reattivita.apri_strumento.stile_ms': { nome: 'Apri strumento: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 60), obiettivo: 100, fase: 3 },
  'reattivita.apri_strumento.script_ms': { nome: 'Apri strumento: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'reattivita.torna_home.inp_ms': { nome: 'Torna alla home: risposta (INP)', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'reattivita.torna_home.stile_ms': { nome: 'Torna alla home: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 80), obiettivo: 120, fase: 3 },
  'reattivita.torna_home.script_ms': { nome: 'Torna alla home: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'reattivita.scorrimento.inp_ms': { nome: 'Scorrimento: risposta', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },
  'reattivita.scorrimento.stile_ms': { nome: 'Scorrimento della home: stile e impaginazione', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 60), obiettivo: 80, fase: 3 },
  'reattivita.scorrimento.script_ms': { nome: 'Scorrimento: JavaScript', unita: 'ms', meglio: 'meno', blocca: 'mai', tolleranza: ms(), obiettivo: null, fase: null },

  /* —— memoria —— */
  'memoria.nodi_per_ritorno': { nome: 'Nodi trattenuti per ogni ritorno alla home', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(60), obiettivo: 0, fase: 1 },
  'memoria.ascoltatori_per_ritorno': { nome: 'Ascoltatori trattenuti per ritorno', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(10), obiettivo: 0, fase: 1 },
  'memoria.heap_kb_per_ritorno': { nome: 'Memoria JS trattenuta per ritorno', unita: 'KB', meglio: 'meno', blocca: 'locale', tolleranza: fisso(60), obiettivo: 10, fase: 1 },
  'memoria.nodi_dopo_10_ritorni': { nome: 'Nodi vivi dopo 10 ritorni (testo compreso)', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.1, abs: 300 }, obiettivo: 5000, fase: 3 },

  /* —— primo tocco su rete mobile —— */
  'tocco.strumento_ms': { nome: 'Primo tocco: strumento a schermo', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 300), obiettivo: 400, fase: 1 },
  'tocco.blocco_max_ms': { nome: 'Primo tocco: blocco più lungo della pagina', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 200), obiettivo: 150, fase: 1 },
  'tocco.bloccato_totale_ms': { nome: 'Primo tocco: pagina bloccata in totale', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: ms(0.3, 300), obiettivo: 400, fase: 1 },
  'tocco.xhr_sincrone': { nome: 'Primo tocco: scaricamenti sincroni', unita: '', meglio: 'meno', blocca: 'locale', tolleranza: fisso(1), obiettivo: 0, fase: 1 },

  /* —— copertura —— */
  'copertura.core_js_usato_pct': { nome: 'Codice d’avvio usato dalla home', unita: '%', meglio: 'piu', blocca: 'locale', tolleranza: fisso(3), obiettivo: 70, fase: 3 },
  'copertura.css_usato_pct': { nome: 'Stile usato dalla home', unita: '%', meglio: 'piu', blocca: 'locale', tolleranza: fisso(3), obiettivo: 75, fase: 3 },

  /* —— riposo e DOM —— */
  'riposo.lavoro_ms_in_5s': { nome: 'Lavoro del processore a home ferma (5 s)', unita: 'ms', meglio: 'meno', blocca: 'locale', tolleranza: fisso(20), obiettivo: 5, fase: 1 },
  'riposo.ricalcoli_in_5s': { nome: 'Ricalcoli dello stile a home ferma (5 s)', unita: '', meglio: 'meno', blocca: 'locale', tolleranza: fisso(2), obiettivo: 0, fase: 1 },
  'dom.nodi_home': { nome: 'Nodi della home', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.05, abs: 100 }, obiettivo: 2000, fase: 3 },
  'dom.svg_home': { nome: 'Elementi SVG nella home (icone e disegni)', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(10), obiettivo: 500, fase: 3 },
  'dom.animazioni_infinite_fuori_vista': { nome: 'Animazioni infinite fuori vista', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: fisso(2), obiettivo: 0, fase: 1 },
  'dom.ascoltatori_home': { nome: 'Ascoltatori di eventi nella home', unita: '', meglio: 'meno', blocca: 'sempre', tolleranza: { rel: 0.05, abs: 50 }, obiettivo: 150, fase: 3 },
};
module.exports = M;
