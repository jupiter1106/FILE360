/**
 * file360 · Segnalazioni e idee → foglio Google (come un modulo compilato).
 *
 * Come si attiva (una volta sola, 5 minuti; istruzioni complete in docs/progetti/SEGNALAZIONI.md):
 *  1. Crea un foglio Google vuoto (per esempio «Segnalazioni file360»).
 *  2. Menu Estensioni → Apps Script. Cancella il codice di esempio e incolla tutto questo file. Salva.
 *  3. In Apps Script: Impostazioni del progetto (ingranaggio) → Proprietà dello script → Aggiungi proprietà:
 *       SEGRETO = una parola lunga a caso (la stessa che metterai su Vercel in FILE360_SEGNALAZIONI_SEGRETO).
 *  4. Esegui → scegli la funzione «prova» → Esegui: Google chiede le autorizzazioni (foglio e Drive). Concedi.
 *  5. Esegui il deployment → Nuovo deployment → tipo «App web»: Esegui come «Me», Chi può accedere «Chiunque».
 *     Copia l'indirizzo che finisce con /exec.
 *  6. Su Vercel (progetto file360 → Settings → Environment Variables):
 *       FILE360_SEGNALAZIONI_FOGLIO  = l'indirizzo /exec
 *       FILE360_SEGNALAZIONI_SEGRETO = la stessa parola del punto 3
 *     poi un nuovo deploy. Da quel momento ogni segnalazione dal sito diventa una riga di questo foglio.
 *
 * Il segreto impedisce a chiunque altro di scrivere nel foglio: lo conosce solo il server di file360.
 * Gli allegati finiscono nella cartella «Segnalazioni file360» del tuo Drive (privata), una sottocartella per
 * segnalazione, con il collegamento nella riga.
 */
const FOGLIO = 'Segnalazioni';
const CARTELLA = 'Segnalazioni file360';
const COLONNE = ['Data', 'Codice', 'Tipo', 'Testo', 'Contatto', 'Allegati', 'Cartella degli allegati', 'Pagina', 'Strumento', 'Versione', 'Browser', 'Schermo', 'Lingua', 'Stato', 'Dettagli'];
const TIPI = { problema: 'Un problema', idea: 'Un\'idea', miglioria: 'Una miglioria', altro: 'Altro', risultato: 'Un risultato venuto male' };

function doPost(e) {
  let r;
  try { r = JSON.parse(e.postData.contents); } catch (err) { return risposta({ errore: 'richiesta non leggibile' }); }
  const segreto = PropertiesService.getScriptProperties().getProperty('SEGRETO');
  if (!segreto || r.segreto !== segreto) return risposta({ errore: 'non autorizzato' });
  try {
    if (r.azione === 'parte') return risposta(salvaPezzo(r));
    if (r.azione === 'chiudi') return risposta(chiudi(r));
    if (r.azione === 'prova') return risposta({ ok: true });
    return risposta({ errore: 'azione sconosciuta' });
  } catch (err) { return risposta({ errore: String(err && err.message || err).slice(0, 200) }); }
}

// un pezzo di un allegato (i file grandi arrivano in più pezzi): resta in una cartella di passaggio fino alla chiusura
function salvaPezzo(r) {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(r.id) || !(r.n >= 0 && r.n < 8)) return { errore: 'pezzo non valido' };
  const dir = sottocartella(cartellaPrincipale(), '_in arrivo');
  const nome = r.id + '-' + r.n;
  const vecchi = dir.getFilesByName(nome); while (vecchi.hasNext()) vecchi.next().setTrashed(true);
  dir.createFile(Utilities.newBlob(Utilities.base64Decode(r.dati), 'application/octet-stream', nome));
  return { ok: true };
}

// la segnalazione completa: gli allegati ricomposti in una cartella, poi una riga nel foglio
function chiudi(r) {
  const s = r.scheda || {}, quando = new Date(s.t || Date.now());
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    let cartella = null; const link = [];
    if ((s.files || []).length) {
      const passaggio = sottocartella(cartellaPrincipale(), '_in arrivo');
      cartella = cartellaPrincipale().createFolder(Utilities.formatDate(quando, 'Europe/Rome', 'yyyy-MM-dd HH.mm') + ' · ' + r.codice);
      for (const f of s.files) {
        let byte = [];
        for (const n of f.parti) {
          const it = passaggio.getFilesByName(r.id + '-' + n); if (!it.hasNext()) throw new Error('manca un pezzo dell\'allegato ' + f.nome);
          const p = it.next(); byte = byte.concat(p.getBlob().getBytes()); p.setTrashed(true);
        }
        const file = cartella.createFile(Utilities.newBlob(byte, f.tipo || 'application/octet-stream', f.nome));
        link.push(f.nome + ': ' + file.getUrl());
      }
    }
    const t = s.tecnico || {};
    // tutto il resto dei dati tecnici (file di partenza e prodotto, nota del risultato, finestra, memoria…), una riga per voce
    const NOTI = ['pagina', 'strumento', 'versione', 'browser', 'schermo', 'lingua'];
    const dettagli = Object.keys(t).filter(k => NOTI.indexOf(String(k).toLowerCase()) < 0 && t[k] !== '' && t[k] != null).map(k => k + ': ' + t[k]).join('\n');
    foglio().appendRow([quando, r.codice, TIPI[s.tipo] || s.tipo || '', s.testo || '', s.contatto || '', link.join('\n'), cartella ? cartella.getUrl() : '',
      t.pagina || t['Pagina'] || '', t.strumento || t['Strumento'] || '', t.versione || t['Versione'] || '', t.browser || t['Browser'] || '', t.schermo || t['Schermo'] || '', t.lingua || t['Lingua'] || '', 'Da leggere', dettagli]);
    return { ok: true, codice: r.codice };
  } finally { lock.releaseLock(); }
}

function foglio() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(FOGLIO);
  if (!sh) { sh = ss.insertSheet(FOGLIO, 0); }
  if (sh.getLastRow() === 0) {
    sh.appendRow(COLONNE); sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLONNE.length).setFontWeight('bold').setBackground('#efeaff');
    sh.setColumnWidth(4, 420); sh.getRange('D:D').setWrap(true); sh.getRange('A:A').setNumberFormat('dd/mm/yyyy hh:mm');
    const stato = SpreadsheetApp.newDataValidation().requireValueInList(['Da leggere', 'Letta', 'In lavorazione', 'Risolta', 'Scartata'], true).build();
    sh.getRange('N2:N').setDataValidation(stato);
  }
  // fogli creati con una versione precedente: la colonna «Dettagli» si aggiunge in fondo
  if (sh.getLastColumn() < COLONNE.length) { sh.getRange(1, 1, 1, COLONNE.length).setValues([COLONNE]).setFontWeight('bold').setBackground('#efeaff'); sh.setColumnWidth(COLONNE.length, 360); sh.getRange(1, COLONNE.length, sh.getMaxRows(), 1).setWrap(true); }
  return sh;
}
function cartellaPrincipale() { const it = DriveApp.getFoldersByName(CARTELLA); return it.hasNext() ? it.next() : DriveApp.createFolder(CARTELLA); }
function sottocartella(dir, nome) { const it = dir.getFoldersByName(nome); return it.hasNext() ? it.next() : dir.createFolder(nome); }
function risposta(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// da eseguire una volta dall'editor: chiede le autorizzazioni e prepara il foglio e la cartella
function prova() { foglio(); cartellaPrincipale(); Logger.log('Pronto: foglio «' + FOGLIO + '» e cartella «' + CARTELLA + '»'); }
