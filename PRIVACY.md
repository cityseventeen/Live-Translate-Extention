# Privacy — Live Translate (fork cityseventeen)

Aggiornamento: 1 gennaio 2027.

Il fork non usa server intermedi, telemetria o codice remoto. La cattura parte con un clic esplicito sull’icona e riguarda una scheda alla volta.

| Dato | Dove va e quanto resta |
|---|---|
| Chiavi API e preferenze | `chrome.storage.local`, nel profilo Chrome e accessibile ai contesti fidati dell’estensione. La chiave di ogni servizio viene inviata soltanto all’endpoint del rispettivo provider. Le chiavi non sono sincronizzate da questa estensione. |
| Audio della scheda | Durante la traduzione va direttamente a Google Gemini Live oppure alle API OpenAI di trascrizione, secondo l’opzione scelta. Con OpenAI anche il testo passa alle API di traduzione e sintesi di OpenAI. |
| Immagine ritardata | I fotogrammi del player accessibile sono messi in un buffer locale nella pagina. Non vengono salvati nell’archivio né inviati ai servizi. |
| Audio tradotto | Riprodotto dal browser. Un breve storico in memoria consente il replay; viene liberato alla chiusura della sessione. |
| Trascrizione | Titolo della scheda, data, servizio, lingua, testo originale e tradotto e riferimenti temporali vengono conservati nell’IndexedDB locale dell’estensione. Restano disponibili anche dopo lo stop e il riavvio del browser. |
| Domande e risposte | Solo su richiesta: la domanda, un estratto temporale della trascrizione e parte della conversazione della pausa sono inviati al provider dell’assistente. Con il menu vocale il testo della risposta viene anche inviato al provider della voce. La conversazione della pausa non viene archiviata. |

**Gestione dei dati.** Dal pannello puoi esportare o eliminare una trascrizione terminata. Per rimuovere le chiavi svuota i campi nelle opzioni e salva. Disinstallando l’estensione elimini i suoi dati locali; gli eventuali `.txt` esportati rimangono nella destinazione scelta.

**Permessi.** `activeTab`, `tabCapture` e `scripting` permettono di acquisire la scheda selezionata e collegarvi sottotitoli e controlli del player. `offscreen` serve all’elaborazione audio, `storage` alle impostazioni, `sidePanel` e `contextMenus` ai comandi di studio. Gli unici host API autorizzati sono `generativelanguage.googleapis.com` e `api.openai.com`.

Il trattamento da parte dei fornitori è regolato dai loro termini: [termini API Gemini](https://ai.google.dev/gemini-api/terms) e [dati delle API OpenAI](https://platform.openai.com/docs/guides/your-data).
