# Contratti di prova per «Analisi di un contratto ricevuto» (nomi e dati inventati), in PDF con testo vero:
#   contratto-ricevuto-rischioso.pdf  locazione abitativa 4+4 con clausole nulle o contestabili
#   contratto-ricevuto-corretto.pdf   la stessa locazione scritta secondo la legge
#   condizioni-servizio.pdf           condizioni generali di un abbonamento con clausole vessatorie, senza doppia firma
# e per «Dati del contratto» (tutti i dati fondamentali):
#   contratto-servizi.pdf             contratto di servizi tra due società: parti, durata, rinnovo, prezzi, penali, foro…
#   contratto-lavoro.pdf              lettera di assunzione: CCNL, livello, mansione, retribuzione, prova, orario
#   contratto-appalto.pdf             appalto con il prezzo in una tabella, acconto, SAL, ritenuta, penale
#   contratto-agenzia.pdf             agenzia: provvigione in percentuale, zona in esclusiva, non concorrenza
#   accordo-riservatezza.pdf          accordo di riservatezza (NDA): durata degli obblighi, penale
#   preliminare-compravendita.pdf     preliminare: prezzo, caparra confirmatoria, catasto, termine per il rogito
#   condizioni-vendita.pdf            condizioni generali senza preambolo: parti nelle definizioni, spese in tabella
import os
OUT = os.path.join(os.path.dirname(__file__), 'fixtures')

RISCHIOSO = """CONTRATTO DI LOCAZIONE AD USO ABITATIVO
ai sensi dell'art. 2, comma 1, della legge 9 dicembre 1998, n. 431
Tra il Sig. Mario Esempio, nato a Roma il 01/02/1960, di seguito locatore, e la Sig.ra Laura Prova, di seguito conduttore, si conviene e si stipula quanto segue.
Art. 1 - Oggetto
Il locatore concede in locazione al conduttore l'appartamento sito in Bologna, Via delle Prove 3, piano secondo, composto da tre vani e servizi, da destinare esclusivamente ad abitazione del conduttore.
Art. 2 - Durata
La locazione avra la durata di 3 (tre) anni, dal 01/05/2025 al 30/04/2028. Il locatore potra recedere dal contratto in qualsiasi momento con preavviso di tre mesi.
Art. 3 - Recesso del conduttore
Il conduttore rinuncia alla facolta di recesso anticipato per tutta la durata del contratto.
Art. 4 - Canone
Il canone annuo e convenuto in euro 9.600,00 da pagarsi in rate mensili anticipate di euro 800,00 entro il giorno 5 di ogni mese, in contanti presso il domicilio del locatore. Il locatore opta per la cedolare secca. Il canone sara aggiornato ogni anno nella misura del 100% della variazione ISTAT dei prezzi al consumo.
Art. 5 - Ritardi
In caso di ritardo nel pagamento il conduttore paghera una penale di euro 50,00 per ogni giorno di ritardo, oltre agli interessi di mora al tasso del 12% annuo. Il contratto si intendera risolto di diritto in caso di mancato pagamento anche di una sola rata del canone.
Art. 6 - Deposito cauzionale
A garanzia delle obbligazioni assunte il conduttore versa al locatore un deposito cauzionale di euro 3.200,00, pari a quattro mensilita del canone, infruttifero di interessi.
Art. 7 - Spese
Sono a carico del conduttore tutte le spese condominiali e la manutenzione straordinaria dell'immobile. L'imposta di registro e interamente a carico del conduttore.
Art. 8 - Uso
E fatto divieto al conduttore di ospitare persone non appartenenti al nucleo familiare. Il locatore non risponde in alcun caso dei danni derivanti da guasti degli impianti.
Art. 9 - Foro competente
Per qualsiasi controversia e competente in via esclusiva il foro di Milano.
Letto, confermato e sottoscritto. Bologna, 15/04/2025
"""

CORRETTO = """CONTRATTO DI LOCAZIONE AD USO ABITATIVO
ai sensi dell'art. 2, comma 1, della legge 9 dicembre 1998, n. 431
Tra il Sig. Mario Esempio, di seguito locatore, e la Sig.ra Laura Prova, di seguito conduttore, si conviene e si stipula quanto segue.
Art. 1 - Oggetto
Il locatore concede in locazione al conduttore l'appartamento sito in Bologna, Via delle Prove 3, piano secondo, da destinare ad abitazione del conduttore.
Art. 2 - Durata
Il contratto e stipulato per la durata di quattro anni, dal 01/05/2025 al 30/04/2029. Alla prima scadenza il contratto e rinnovato di diritto per un periodo di quattro anni, fatta salva la facolta di disdetta del locatore per i motivi di cui all'art. 3 della legge n. 431/1998, da comunicare con lettera raccomandata almeno sei mesi prima della scadenza.
Art. 3 - Recesso del conduttore
Il conduttore ha facolta di recedere dal contratto qualora ricorrano gravi motivi, previo avviso da recapitarsi al locatore con lettera raccomandata almeno sei mesi prima (art. 3, comma 6, legge n. 431/1998).
Art. 4 - Canone
Il canone mensile e convenuto in euro 800,00, da pagarsi entro il giorno 5 di ogni mese con bonifico bancario sul conto intestato al locatore. Il canone e aggiornato ogni anno, su richiesta del locatore, nella misura del 75% della variazione ISTAT.
Art. 5 - Deposito cauzionale
A garanzia delle obbligazioni assunte il conduttore versa al locatore la somma di euro 1.600,00, pari a due mensilita del canone, produttiva di interessi legali da corrispondere al conduttore al termine di ogni anno di locazione (art. 11 legge n. 392/1978).
Art. 6 - Oneri accessori
Sono a carico del conduttore gli oneri accessori di cui all'art. 9 della legge n. 392/1978. Le spese di bollo sono a carico del conduttore; l'imposta di registro e a carico del locatore e del conduttore in parti uguali.
Art. 7 - Attestato di prestazione energetica
Il conduttore dichiara di aver ricevuto le informazioni e la documentazione, comprensiva dell'attestato di prestazione energetica (APE), in ordine alla attestazione della prestazione energetica dell'immobile.
Art. 8 - Foro competente
Per ogni controversia e competente il foro di Bologna, dove si trova l'immobile.
Letto, confermato e sottoscritto. Bologna, 15/04/2025
"""

SERVIZIO = """CONDIZIONI GENERALI DEL SERVIZIO DI ABBONAMENTO FIBRAVELOCE
1. Oggetto
Le presenti condizioni generali regolano la fornitura del servizio di connessione internet da parte di Fibraveloce S.p.A. (di seguito il fornitore) al cliente consumatore.
2. Durata e rinnovo
Il contratto ha durata di 24 mesi e si rinnova tacitamente per uguale periodo se il cliente non invia disdetta con preavviso di 6 (sei) mesi prima della scadenza.
3. Corrispettivi
Il canone mensile e di euro 29,90. Il fornitore si riserva il diritto di modificare unilateralmente in qualsiasi momento le condizioni economiche del servizio.
4. Recesso
Solo il fornitore potra recedere dal contratto in qualsiasi momento senza preavviso. In caso di recesso anticipato del cliente e dovuta una penale di euro 250,00.
5. Responsabilita
Il fornitore non sara responsabile in alcun caso di interruzioni o malfunzionamenti del servizio, qualunque ne sia la causa.
6. Reclami
Eventuali contestazioni sulle fatture devono essere inviate entro e non oltre 8 giorni dal ricevimento, a pena di decadenza.
7. Controversie
Ogni controversia sara devoluta a un collegio arbitrale. Per quanto non devoluto agli arbitri e competente in via esclusiva il foro di Milano.
"""

SERVIZI = """CONTRATTO DI SERVIZI DI ASSISTENZA E MANUTENZIONE INFORMATICA
Contratto n. 2026/045 - CIG Z1A2B3C4D5
Tra
Alfa Sistemi S.r.l., con sede legale in Torino, corso Vittorio Emanuele II n. 12, codice fiscale e partita IVA 01234567897, iscritta al Registro delle Imprese di Torino al n. REA TO-123456, PEC alfasistemi@pec.it, in persona del legale rappresentante pro tempore Dott. Carlo Bianchi, di seguito il «Fornitore»,
e
Beta Logistica S.p.A., con sede legale in Novara, via Roma n. 45, partita IVA 09876543217, PEC amministrazione@pec.betalogistica.it, in persona dell'amministratore delegato Ing. Paola Verdi, di seguito il «Cliente»,
di seguito congiuntamente le «Parti».
Premesso che il Cliente intende affidare a un operatore qualificato l'assistenza dei propri sistemi informatici, le Parti convengono e stipulano quanto segue.
Art. 1 - Oggetto
Il Fornitore si impegna a prestare al Cliente i servizi di assistenza tecnica, manutenzione ordinaria e straordinaria e monitoraggio dei server e delle postazioni di lavoro indicati nell'Allegato A, presso la sede del Cliente in Novara, via Roma n. 45.
Art. 2 - Durata
Il presente contratto ha la durata di due anni, dal 1° gennaio 2027 al 31 dicembre 2028. Alla scadenza il contratto si rinnova tacitamente di anno in anno, salvo disdetta da comunicare a mezzo PEC almeno 90 giorni prima della scadenza.
Art. 3 - Recesso
Il Cliente potrà recedere dal contratto in qualsiasi momento, con preavviso di almeno 60 (sessanta) giorni da comunicare a mezzo PEC, corrispondendo al Fornitore i corrispettivi maturati fino alla data di efficacia del recesso.
Art. 4 - Corrispettivo
Per i servizi oggetto del contratto il Cliente corrisponderà al Fornitore un canone annuo di euro 24.000,00 (ventiquattromila/00) oltre IVA, fatturato in rate trimestrali anticipate di euro 6.000,00. Gli interventi non compresi nel canone saranno remunerati a una tariffa oraria di euro 65,00 oltre IVA.
Art. 5 - Fatturazione e pagamenti
Le fatture elettroniche saranno inviate al codice destinatario M5UXCR1. I pagamenti avverranno mediante bonifico bancario entro 30 giorni data fattura fine mese sul conto corrente intestato al Fornitore, IBAN IT60X0542811101000000123456. In caso di ritardato pagamento decorreranno gli interessi di mora ai sensi del D.Lgs. 9 ottobre 2002, n. 231.
Art. 6 - Revisione dei prezzi
Dal secondo anno il canone sarà aggiornato annualmente nella misura del 100% della variazione dell'indice ISTAT dei prezzi al consumo per le famiglie di operai e impiegati (FOI).
Art. 7 - Livelli di servizio e penali
Il Fornitore interverrà entro 4 ore lavorative dalla segnalazione. Per ogni ora di ritardo rispetto al tempo di intervento il Cliente potrà applicare una penale di euro 150,00, nel limite massimo del 10% del canone annuo.
Art. 8 - Garanzia e responsabilità
Il Fornitore garantisce i lavori eseguiti per 12 mesi dalla data di ciascun intervento. La responsabilità complessiva del Fornitore non potrà in nessun caso superare l'importo del canone annuo. Il Fornitore dichiara di aver stipulato una polizza di responsabilità civile con un massimale di euro 1.000.000,00.
Art. 9 - Riservatezza
Le Parti si impegnano a mantenere riservate tutte le informazioni ricevute in esecuzione del contratto, per tutta la durata del rapporto e per 3 (tre) anni dalla sua cessazione.
Art. 10 - Divieto di storno
Per tutta la durata del contratto e per i 12 mesi successivi alla sua cessazione, il Cliente si impegna a non assumere i dipendenti del Fornitore impiegati nei servizi.
Art. 11 - Cessione del contratto e subappalto
È vietata la cessione del contratto a terzi senza il previo consenso scritto dell'altra Parte. Il Fornitore non potrà subappaltare i servizi senza l'autorizzazione scritta del Cliente.
Art. 12 - Trattamento dei dati personali
Ai sensi dell'art. 28 del Regolamento (UE) 2016/679, il Cliente nomina il Fornitore responsabile del trattamento dei dati personali necessari all'esecuzione dei servizi.
Art. 13 - Clausola risolutiva espressa
Ai sensi dell'art. 1456 c.c. il contratto si risolverà di diritto in caso di violazione degli obblighi di cui agli artt. 9 e 11, mediante comunicazione a mezzo PEC.
Art. 14 - Forza maggiore
Nessuna delle Parti sarà responsabile per ritardi o inadempimenti dovuti a cause di forza maggiore.
Art. 15 - Comunicazioni
Tutte le comunicazioni relative al contratto dovranno essere inviate per iscritto agli indirizzi PEC indicati in epigrafe. Ogni modifica al contratto dovrà essere approvata per iscritto da entrambe le Parti.
Art. 16 - Legge applicabile e foro competente
Il contratto è regolato dalla legge italiana. Per ogni controversia, previo tentativo di mediazione, sarà competente in via esclusiva il Foro di Torino.
Art. 17 - Spese e registrazione
Il presente contratto è soggetto a registrazione solo in caso d'uso, a cura e spese della Parte che vi avrà interesse. L'imposta di bollo è a carico del Cliente.
Art. 18 - Allegati
Formano parte integrante del contratto l'Allegato A - Elenco delle apparecchiature e l'Allegato B - Livelli di servizio.
Torino, 15 dicembre 2026
Il Fornitore Alfa Sistemi S.r.l. Il Cliente Beta Logistica S.p.A.
Ai sensi e per gli effetti degli artt. 1341 e 1342 c.c. il Cliente approva specificamente le clausole di cui agli artt. 3 (Recesso), 7 (Penali), 8 (Limitazione di responsabilità) e 16 (Foro competente).
"""

LAVORO = """CONTRATTO DI LAVORO SUBORDINATO A TEMPO INDETERMINATO
Tra Gamma Studio S.r.l., con sede in Bologna, via Indipendenza n. 8, partita IVA 02468135799, in persona del legale rappresentante Sig. Luca Neri, di seguito «Datore di lavoro», e la Sig.ra Sara Gialli, nata a Modena il 12/03/1995, codice fiscale GLLSRA95C52F257Z, residente in Bologna, via Mazzini n. 3, di seguito «Lavoratrice», si conviene quanto segue.
1. Assunzione e mansioni
La Lavoratrice è assunta a tempo indeterminato a decorrere dal 01/02/2027, con la qualifica di impiegata e la mansione di addetta alla contabilità, inquadrata nel 3° livello del CCNL Commercio Terziario Distribuzione e Servizi.
2. Periodo di prova
L'assunzione è subordinata al superamento di un periodo di prova di 60 giorni di effettivo lavoro.
3. Orario di lavoro
L'orario di lavoro è a tempo pieno, pari a 40 ore settimanali, distribuite dal lunedì al venerdì.
4. Sede di lavoro
La prestazione sarà svolta presso la sede di Bologna, via Indipendenza n. 8.
5. Retribuzione
Alla Lavoratrice spetta una retribuzione lorda mensile di euro 1.950,00 per 14 mensilità, oltre al trattamento di fine rapporto previsto dalla legge.
6. Ferie e preavviso
Le ferie, i permessi e i termini di preavviso in caso di dimissioni o licenziamento sono regolati dal CCNL applicato.
7. Rinvio
Per quanto non previsto si rinvia al CCNL applicato e alle norme di legge.
Bologna, 20/01/2027
"""


APPALTO = """CONTRATTO DI APPALTO PER LAVORI DI RISTRUTTURAZIONE
Tra il Sig. Paolo Ferri, nato a Parma il 05/06/1970, codice fiscale FRRPLA70H05G337H, residente in Parma, via Garibaldi n. 20, di seguito il «Committente», e Edil Rossi S.r.l., con sede legale in Reggio Emilia, via Emilia n. 100, partita IVA 03456789019, in persona del legale rappresentante Sig. Giorgio Rossi, di seguito l'«Appaltatore», si conviene e si stipula quanto segue.
Art. 1 - Oggetto
Il Committente affida all'Appaltatore, che accetta, i lavori di ristrutturazione dell'appartamento sito in Parma, via Garibaldi n. 20, secondo il computo metrico allegato.
Art. 2 - Prezzo
Il prezzo dei lavori è fissato a corpo come indicato nella tabella seguente, oltre IVA al 10%:
| Voce | Importo |
| Demolizioni e rimozioni | euro 4.500,00 |
| Impianto elettrico | euro 7.800,00 |
| Impianto idraulico | euro 6.200,00 |
| Pavimenti e rivestimenti | euro 9.500,00 |
| Totale lavori | euro 28.000,00 |
Art. 3 - Pagamenti
Il prezzo sarà pagato con bonifico bancario: un acconto di euro 5.000,00 alla firma e il resto a stati di avanzamento lavori, entro 15 giorni dalla presentazione di ciascuno. Su ogni pagamento sarà operata una ritenuta di garanzia del 5%, svincolata al collaudo.
Art. 4 - Tempi di esecuzione
I lavori avranno inizio il 01/03/2027 e dovranno essere ultimati entro 120 giorni dalla consegna del cantiere.
Art. 5 - Penali
Per ogni giorno di ritardo nell'ultimazione dei lavori l'Appaltatore pagherà una penale di euro 100,00, fino a un massimo del 10% del prezzo.
Art. 6 - Garanzie
L'Appaltatore garantisce le opere per 2 anni dalla consegna ai sensi dell'art. 1667 c.c. e dichiara di essere in regola con il DURC.
Art. 7 - Foro competente
Per ogni controversia è competente il Foro di Parma.
Parma, 10/02/2027
Il Committente Paolo Ferri L'Appaltatore Edil Rossi S.r.l.
"""

AGENZIA = """CONTRATTO DI AGENZIA SENZA RAPPRESENTANZA
Tra Omega Arredi S.p.A., con sede in Udine, viale Venezia n. 7, codice fiscale e partita IVA 04567890126, in persona dell'amministratore delegato Dott.ssa Anna Conti, di seguito la «Preponente», e il Sig. Marco Sala, nato a Verona il 14/09/1982, codice fiscale SLAMRC82P14L781M, partita IVA 05678901231, di seguito l'«Agente», si conviene quanto segue.
Art. 1 - Incarico e zona
La Preponente conferisce all'Agente l'incarico di promuovere la vendita dei propri mobili nella zona delle province di Verona e Vicenza, in esclusiva.
Art. 2 - Durata e recesso
Il contratto è a tempo indeterminato con decorrenza dal 01/04/2027. Ciascuna parte potrà recedere con il preavviso previsto dall'art. 1750 c.c., da comunicare con raccomandata A/R.
Art. 3 - Provvigioni
All'Agente spetta una provvigione del 8% sul valore netto degli affari conclusi e regolarmente pagati, liquidata trimestralmente entro il mese successivo alla fine di ogni trimestre.
Art. 4 - Non concorrenza
Per i 2 anni successivi alla cessazione del contratto l'Agente non potrà svolgere attività in concorrenza con la Preponente nella stessa zona.
Art. 5 - Foro competente
Per ogni controversia è competente in via esclusiva il Foro di Udine.
Udine, 15/03/2027
"""

NDA = """ACCORDO DI RISERVATEZZA
Tra Sigma Ricerca S.r.l., con sede in Pisa, via Santa Maria n. 3, partita IVA 06789012348, di seguito la «Parte Divulgante», e Tau Engineering S.r.l., con sede in Livorno, via Grande n. 50, partita IVA 07890123453, di seguito la «Parte Ricevente», si conviene quanto segue.
Art. 1 - Oggetto
La Parte Ricevente si impegna a mantenere riservate le informazioni tecniche e commerciali relative al progetto «Turbina 2030» comunicate dalla Parte Divulgante.
Art. 2 - Durata
Gli obblighi di riservatezza hanno la durata di 5 anni dalla data di sottoscrizione del presente accordo.
Art. 3 - Penale
In caso di violazione degli obblighi di riservatezza la Parte Ricevente pagherà una penale di euro 50.000,00, salvo il risarcimento del maggior danno.
Art. 4 - Legge e foro
L'accordo è regolato dalla legge italiana. Per ogni controversia è competente il Foro di Pisa.
Pisa, 05/05/2027
"""

PRELIMINARE = """CONTRATTO PRELIMINARE DI COMPRAVENDITA IMMOBILIARE
Tra la Sig.ra Elena Marchi, nata a Ancona il 22/11/1965, codice fiscale MRCLNE65S62A271A, di seguito la «Promittente venditrice», e il Sig. Davide Greco, nato a Pesaro il 03/07/1988, codice fiscale GRCDVD88L03G479E, di seguito il «Promissario acquirente», si conviene quanto segue.
Art. 1 - Oggetto
La Promittente venditrice promette di vendere al Promissario acquirente, che promette di acquistare, l'appartamento sito in Ancona, via Marconi n. 15, piano terzo, censito al Catasto Fabbricati del Comune di Ancona al foglio 45, particella 210, subalterno 8, categoria A/2.
Art. 2 - Prezzo e caparra
Il prezzo è convenuto in euro 250.000,00. Alla firma del presente contratto il Promissario acquirente versa a titolo di caparra confirmatoria la somma di euro 25.000,00; il saldo sarà pagato alla stipula dell'atto definitivo.
Art. 3 - Atto definitivo
L'atto definitivo di compravendita sarà stipulato entro il 30/09/2027 davanti al notaio scelto dal Promissario acquirente.
Art. 4 - Consegna
L'immobile sarà consegnato libero da persone e cose alla data del rogito.
Art. 5 - Foro competente
Per ogni controversia è competente il Foro di Ancona.
Ancona, 12/06/2027
"""

CONDIZIONI_VENDITA = """CONDIZIONI GENERALI DI VENDITA
Art. 1 - Definizioni
«Venditore»: Delta Shop S.r.l., con sede in Firenze, via dei Neri n. 9, partita IVA 08901234560, PEC deltashop@pec.it.
«Cliente»: il consumatore che acquista i prodotti sul sito www.deltashop.it.
Art. 2 - Prezzi e spese di consegna
I prezzi dei prodotti sono indicati sul sito e comprendono l'IVA. Le spese di consegna sono le seguenti:
| Consegna | Costo |
| Standard (3-5 giorni) | euro 6,90 |
| Espresso (24 ore) | euro 12,90 |
| Ritiro in negozio | gratuito |
Art. 3 - Pagamento
Il pagamento avviene con carta di credito o PayPal al momento dell'ordine.
Art. 4 - Diritto di recesso
Il Cliente può recedere dal contratto entro 14 giorni dalla consegna dei prodotti, senza indicarne il motivo.
Art. 5 - Garanzia
I prodotti sono coperti dalla garanzia legale di conformità di 24 mesi.
Art. 6 - Foro competente
Per ogni controversia è competente il foro del luogo di residenza del Cliente.
"""


def pdf(text, path):
    def esc(s): return s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
    pages, cur, y = [], [], 790
    for par in text.strip().split('\n'):
        if par.startswith('|'):
            celle = [c.strip() for c in par.strip('|').split('|')]
            if y < 60: pages.append(cur); cur, y = [], 790
            for c, x in zip(celle, (70, 330)):
                cur.append(f'BT /F1 10.5 Tf {x} {y} Td ({esc(c)}) Tj ET')
            y -= 16
            continue
        bold = par.isupper() or par.startswith('Art.') or (par[:2].strip().rstrip('.').isdigit() and len(par) < 40)
        size = 13 if par.isupper() else 10.5
        words, line = par.split(' '), ''
        lines = []
        for w in words:
            t = (line + ' ' + w).strip()
            if len(t) * size * 0.5 > 480: lines.append(line); line = w
            else: line = t
        lines.append(line)
        if bold: y -= 6
        for l in lines:
            if y < 60: pages.append(cur); cur, y = [], 790
            cur.append(f'BT /{"F2" if bold else "F1"} {size} Tf 56 {y} Td ({esc(l)}) Tj ET'); y -= size + 4
        y -= 4
    pages.append(cur)
    objs = {1: '<< /Type /Catalog /Pages 2 0 R >>', 3: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', 4: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'}
    kids = []
    for i, p in enumerate(pages):
        c = '\n'.join(p).encode('latin-1'); n_page, n_c = 10 + 2 * i, 11 + 2 * i
        objs[n_c] = f'<< /Length {len(c)} >>\nstream\n'.encode('latin-1') + c + b'\nendstream'
        objs[n_page] = f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {n_c} 0 R >>'
        kids.append(f'{n_page} 0 R')
    objs[2] = f'<< /Type /Pages /Kids [{" ".join(kids)}] /Count {len(kids)} >>'
    objs[5] = "<< /Producer (Microsoft Word) /CreationDate (D:20250415100000+02'00') >>"
    out, off = bytearray(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'), {}
    nmax = max(objs)
    for n in range(1, nmax + 1):
        if n not in objs: objs[n] = '<< >>'
        off[n] = len(out); v = objs[n]
        out += f'{n} 0 obj\n'.encode() + (v if isinstance(v, bytes) else v.encode('latin-1')) + b'\nendobj\n'
    x = len(out)
    out += f'xref\n0 {nmax + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{off[n]:010d} 00000 n \n'.encode() for n in range(1, nmax + 1))
    out += f'trailer\n<< /Size {nmax + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode()
    open(path, 'wb').write(out)


if __name__ == '__main__':
    pdf(RISCHIOSO, os.path.join(OUT, 'contratto-ricevuto-rischioso.pdf'))
    pdf(CORRETTO, os.path.join(OUT, 'contratto-ricevuto-corretto.pdf'))
    pdf(SERVIZIO, os.path.join(OUT, 'condizioni-servizio.pdf'))
    pdf(SERVIZI, os.path.join(OUT, 'contratto-servizi.pdf'))
    pdf(LAVORO, os.path.join(OUT, 'contratto-lavoro.pdf'))
    pdf(APPALTO, os.path.join(OUT, 'contratto-appalto.pdf'))
    pdf(AGENZIA, os.path.join(OUT, 'contratto-agenzia.pdf'))
    pdf(NDA, os.path.join(OUT, 'accordo-riservatezza.pdf'))
    pdf(PRELIMINARE, os.path.join(OUT, 'preliminare-compravendita.pdf'))
    pdf(CONDIZIONI_VENDITA, os.path.join(OUT, 'condizioni-vendita.pdf'))
    print('10 contratti di prova')
