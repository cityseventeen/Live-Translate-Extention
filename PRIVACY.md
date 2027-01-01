# Privacy — A margine

Aggiornamento: 1 gennaio 2027.

L’estensione non usa server intermedi, telemetria o codice remoto. Il comando **Segna qui** non avvia la cattura audio. La cattura parte soltanto avviando una sessione dall’icona o dal suo menu e riguarda una scheda alla volta.

| Dato | Dove va e quanto resta |
|---|---|
| Chiavi API e preferenze | `chrome.storage.local`, nel profilo Chrome e accessibile ai contesti fidati dell’estensione. La chiave di ogni servizio viene inviata soltanto all’endpoint del rispettivo provider. Le chiavi non sono sincronizzate da questa estensione. |
| Ricerca del modello nelle opzioni | Aprendo i suggerimenti, il browser richiede il catalogo al servizio selezionato con la chiave dell’assistente. Le lettere che digiti per filtrarlo restano nel browser; l’elenco resta in memoria nella pagina delle opzioni. |
| Audio della scheda | Durante la traduzione va direttamente a Google Gemini Live oppure alle API OpenAI di trascrizione, secondo l’opzione scelta. Con OpenAI anche il testo passa alle API di traduzione e sintesi di OpenAI. |
| Studio in lingua originale | Il riascolto è locale (5, 15 o 30 secondi). Con una chiave assistente, il buffer in memoria può conservare fino a 5 minuti per l’analisi su richiesta, più l’eventuale ritardo di presentazione. Non viene scritto su disco; salti nella timeline e cambi di sorgente lo azzerano. La chiusura della sessione lo libera. |
| Immagine ritardata | I fotogrammi del player accessibile sono messi in un buffer locale nella pagina. Non vengono salvati nell’archivio né inviati ai servizi. |
| Audio tradotto | Riprodotto dal browser. Un breve storico in memoria consente il replay; viene liberato alla chiusura della sessione. |
| Trascrizione | Titolo della scheda, data, servizio, lingua, testo originale e tradotto e riferimenti temporali vengono conservati nell’IndexedDB locale dell’estensione. Restano disponibili anche dopo lo stop e il riavvio del browser. |
| Appunti | Solo quando segni un passaggio: titolo, data, tempo, riferimenti al player e alla scheda, eventuali ID video/playlist YouTube, estratto disponibile, testo ed etichetta restano nell’IndexedDB locale. Gli appunti non vengono inviati all’assistente o a un server. L’estensione non archivia gli URL di accesso ai webinar. |
| Domande e risposte | Solo su richiesta: in originale il breve estratto audio viene trascritto da Gemini o OpenAI con la chiave dell’assistente; durante il doppiaggio si usa la trascrizione già disponibile. Il provider dell’assistente riceve domanda, testo del passaggio e parte della conversazione della stessa pausa. Con il menu vocale la risposta viene anche sintetizzata. Ogni domanda con risposta viene conservata nell’IndexedDB locale con titolo e data della sessione, modalità, punto in pausa e durata del contesto. La registrazione e la trascrizione temporanea usata per una domanda in originale non vengono archiviate. |
| Argomenti, strumenti e fonti citate | L’invio per questa funzione avviene con **Analizza fino a qui** oppure, finché abilitato per la sessione, con **Analizza automaticamente**. In originale il provider dell’assistente riceve il blocco audio per trascriverlo e il testo per l’analisi; nel doppiaggio riceve solo il testo già trascritto. Titolo e data della sessione, intervallo temporale, argomento, nomi e citazioni vengono conservati nell’IndexedDB locale; non viene archiviato l’audio. Il ritardo facoltativo non autorizza alcun invio. |

**Gestione dei dati.** **Esporta tutto** scarica un HTML di tutte le sessioni con appunti, domande, risposte, argomenti, citazioni e trascrizioni salvate. Il file viene generato localmente e non contiene chiavi o audio. Puoi anche esportare o eliminare una trascrizione terminata e, separatamente, modificare, esportare o eliminare gli appunti. **Elimina questi risultati** e **Elimina queste domande** agiscono solo sull’archivio selezionato nella rispettiva sezione. Appunti, citazioni e risposte restano anche se cancelli la trascrizione. Per rimuovere le chiavi svuota i campi nelle opzioni e salva. Disinstallando l’estensione elimini i suoi dati locali; gli eventuali `.txt` e `.html` esportati rimangono nella destinazione scelta.

**Permessi.** `activeTab`, `tabCapture` e `scripting` permettono di acquisire la scheda selezionata e collegarvi sottotitoli e controlli del player. `offscreen` serve all’elaborazione audio, `storage` alle impostazioni, `sidePanel` e `contextMenus` ai comandi di studio. Gli unici host API autorizzati sono `generativelanguage.googleapis.com` e `api.openai.com`.

Il trattamento da parte dei fornitori è regolato dai loro termini: [termini API Gemini](https://ai.google.dev/gemini-api/terms) e [dati delle API OpenAI](https://platform.openai.com/docs/guides/your-data).
