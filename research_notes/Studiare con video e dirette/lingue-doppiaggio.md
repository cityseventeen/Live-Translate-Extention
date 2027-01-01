# Doppiaggio e studio su player web

## Un solo prodotto doppia una diretta e permette di interrogarla?

### In breve

**DubTab è il concorrente più vicino.** Su Chrome può già doppiare in italiano una diretta senza sottotitoli e trasformare la sessione in materiale di studio interrogabile. Il dettaglio decisivo è **quando**: la guida dell’estensione colloca le domande nella cronologia della sessione conclusa. Il prodotto documenta anche domande accanto al player durante la visione, ma per i **file locali nell’app desktop**. [Dirette](https://dubtab.com/it/live-stream-translator) · [Guida a Chiedi all’IA](https://dubtab.com/it/help/ai-summaries) · [Guida ai file locali](https://dubtab.com/help/local-files) · [Chrome Web Store](https://chromewebstore.google.com/detail/real-time-video-translato/eckchpcahbgbkngandbmcdpdokeoojbf?hl=en)

### Riscontri documentati

- **Voce e copertura.** Ascolta l’audio della scheda e vi sovrappone la traduzione parlata; può anche nascondere i sottotitoli. Funziona sia su lezioni registrate sia su dirette come Twitch e Kick: «Works on streams without captions». La pagina del prodotto include l’italiano fra le lingue del doppiaggio. [Guida alle dirette](https://dubtab.com/live-stream-translator) · [Guida Chrome](https://dubtab.com/it/help/get-started-extension) · [Lingue e piani](https://dubtab.com/it)
- **Pausa, domanda, replay.** Pausa congela traduzione e addebito; mettere in pausa solo il video non equivale a mettere in pausa DubTab. Durante una diretta si possono rileggere le righe precedenti. Per la chat la guida dice: «Trasforma una sessione finita in qualcosa che si può scorrere, e poi falle domande». Se il salvataggio della voce è attivo all’avvio, dopo lo stop si può riascoltare il doppiaggio e scegliere la frase dalla trascrizione sincronizzata. Viene conservata la voce tradotta, non l’audio originale. [Pausa e stop](https://dubtab.com/it/help/get-started-extension) · [Chat](https://dubtab.com/it/help/ai-summaries) · [Replay](https://dubtab.com/it/help/save-dubbed-audio) · [Timeline sincronizzata](https://dubtab.com/it/changelog#v1.4.0)
- **Che cosa si salva.** Trascrizioni bilingui con tempi, ricerca, raccolte e **frasi preferite**. La mappa mentale collega ciascun ramo temporizzato al testo, al doppiaggio salvato e, quando disponibile, al punto del video originale. Si può esportare la mappa o copiarne la struttura in Markdown. È più di un vocabolario. [Frasi preferite e raccolte](https://dubtab.com/it/changelog#v1.3.0) · [Mappa e rimandi al video](https://dubtab.com/it/changelog#v1.4.0)
- **L’eccezione desktop conta.** Per un file locale il pannello IA è accanto al player: «Puoi anche iniziare una domanda da qualsiasi riga della trascrizione». Le risposte rimandano a momenti cliccabili; il contesto comprende la parte del file già preparata, anche se il lettore non l’ha ancora mostrata tutta. [Changelog desktop](https://dubtab.com/it/changelog#desktop-v1.0.7) · [Guida al funzionamento](https://dubtab.com/help/local-files)

### Interpretazione

Per chi preferisce **seguire adesso, interrogare e ripassare dopo**, DubTab può già sostituire buona parte del progetto. Per una lezione scaricata copre anche le domande durante la visione. Non trasferirei quest’ultima capacità all’estensione Chrome su una diretta: le guide distinguono esplicitamente i due percorsi. [Chat nella cronologia](https://dubtab.com/it/help/ai-summaries) · [Chat nel lettore locale](https://dubtab.com/help/local-files)

### Da verificare

Non ho trovato nelle guide Chrome un comando per contrassegnare **un secondo qualsiasi**, anche senza parlato, con una nota libera, né per riascoltare al volo gli ultimi secondi mantenendo aperta la medesima sessione live. Le funzioni documentate più vicine sono il preferito su una frase e il replay dalla cronologia. [Preferiti](https://dubtab.com/it/changelog#v1.3.0) · [Replay](https://dubtab.com/it/help/save-dubbed-audio)

## Quale alternativa spiega un passaggio in pausa o salva un momento scelto dall’utente?

### In breve

**VivaDub** è il confronto utile per il lessico: una parola incontrata in diretta diventa una spiegazione contestuale. **asbplayer** è il confronto utile per gli appunti: si può scegliere un intervallo e conservarne suono, immagine e provenienza. Sono due gesti di studio diversi. [VivaDub: modalità lingua](https://vivadub.com/it/help#learn) · [asbplayer: creazione delle schede](https://docs.asbplayer.dev/docs/guides/mining-in-depth/)

### Riscontri documentati

- **VivaDub — [Chrome Web Store](https://chromewebstore.google.com/detail/video-translator-ai-dubbi/iihnkcjcafmknjmiiefodhdmkkhfakok?hl=en).** Traduce la voce della scheda anche senza sottotitoli preesistenti (corsi, siti universitari, stream). Non è la semplice lettura della parola su cui si clicca: il doppiaggio dell’intero flusso è distinto dal comando «Ascolta» del dizionario. Nel testo sovrapposto al video, cliccare una parola mette in pausa e mostra traduzione nella frase, forma base e spiegazione. La parola si salva in un vocabolario esportabile in CSV per Anki/Quizlet. A sessione conclusa sono documentati il riassunto con punti temporizzati e l’esportazione dell’intera trascrizione; gli «appunti» della pagina corsi sono descritti proprio come quel download. Prova: 10 minuti una tantum dopo accesso Google. [Corsi](https://vivadub.com/it/online-courses-translation) · [Dirette](https://vivadub.com/it/translate-live-streams) · [Guida: parola e riassunto](https://vivadub.com/it/help)
- **asbplayer — [Chrome Web Store](https://chromewebstore.google.com/detail/asbplayer-language-learni/hkledmpjpaehamkiehglnbelcpdflcab?hl=en), [repository AGPL-3.0](https://github.com/asbplayer/asbplayer).** Rileva o carica sottotitoli su molti player; può mettere in pausa o ripetere ciascuna battuta. Il flusso di ripasso crea schede multimediali Anki, usando Anki e AnkiConnect. Con **traccia sottotitoli vuota** e registrazione audio abilitata, il primo comando avvia la registrazione, il secondo la termina aprendo la scheda. L’intervallo è regolabile e ci sono campi modificabili, immagine e clip audio: si può catturare più di una parola o frase preesistente. Il suono documentato è «Audio recorded from video source», non una nuova voce tradotta. [Playback](https://docs.asbplayer.dev/docs/intro/) · [Registrazione manuale e intervallo](https://docs.asbplayer.dev/docs/guides/mining-in-depth/) · [Campi](https://docs.asbplayer.dev/docs/reference/settings/#card-fields) · [Configurazione Anki](https://docs.asbplayer.dev/docs/getting-started/mining-subtitles/)

### Interpretazione

Adotterei VivaDub al posto del fork se la domanda ricorrente fosse «cosa vuol dire **questa parola** qui?». Per «**perché** il docente è arrivato a questa conclusione?» nella stessa pausa, il fork documenta una domanda libera; per «**conservami questi otto secondi con la slide**», asbplayer offre il modello più concreto. [VivaDub](https://vivadub.com/it/help#learn) · [Fork: durante la visione](https://github.com/cityseventeen/Live-Translate-Extention/blob/56e34732e627af731d104683cc8216574b04dd22/README.md#durante-la-visione) · [asbplayer](https://docs.asbplayer.dev/docs/guides/mining-in-depth/)

### Da verificare

Per VivaDub le guide lette non attestano una chat libera sul passaggio, un replay immediato della voce tradotta o note a tempi arbitrari. Per asbplayer non attestano doppiaggio dall’audio della scheda, domande generative sul discorso né ripetizione di un intervallo su una diretta senza riavvolgimento. La documentazione parla di *streaming video* anche per player di contenuti registrati. [VivaDub](https://vivadub.com/it/help) · [asbplayer](https://docs.asbplayer.dev/docs/intro/)

## Si recuperano le fonti citate dal relatore? Conviene lasciare il fork?

### In breve

**Terrei il fork per lo studio in pausa su Chrome.** DubTab è già un’alternativa per il ripasso dopo la lezione; asbplayer mostra come trasformare un momento in una scheda. Per nessuno dei tre ho verificato un flusso che, sentendo citare un articolo o vedendo un DOI su una slide, ne recuperi e salvi autonomamente la fonte esterna con il minuto della citazione. [DubTab: origine delle risposte](https://dubtab.com/it/help/ai-summaries) · [VivaDub: cronologia](https://vivadub.com/it/help#history) · [asbplayer: dati della scheda](https://docs.asbplayer.dev/docs/reference/settings/#card-fields)

### Riscontri documentati

- **Citazione interna, URL del video, fonte esterna sono tre cose diverse.** DubTab risponde «Soltanto dalla sessione su cui stai facendo la domanda» e cita righe verificabili; conserva titolo e indirizzo della scheda. In asbplayer `Source` è nome del video/file di sottotitoli e timestamp; `URL` è «Current URL if card was mined from streaming video». I campi sono modificabili: un riferimento esterno si può inserire a mano. VivaDub documenta trascrizione, riassunto e vocabolario; la lettura di una pagina esterna è un’azione avviata a parte e non viene salvata nella cronologia. [DubTab IA](https://dubtab.com/it/help/ai-summaries) · [DubTab privacy](https://dubtab.com/it/privacy) · [asbplayer: campi](https://docs.asbplayer.dev/docs/reference/settings/#card-fields) e [modifica](https://docs.asbplayer.dev/docs/guides/mining-in-depth/#text-fields) · [VivaDub](https://vivadub.com/it/help)
- **Cosa si scambia.** Il fork MIT usa chiavi proprie e consente di scegliere separatamente Gemini/OpenAI per voce e assistente. Riascolta gli ultimi 5/15/30 secondi di *voce già udita* senza far arretrare il video o rifare una chiamata; la prima domanda usa l’ultimo minuto fino all’immagine in pausa, poi si può allargare il contesto fino a 15 minuti. Le trascrizioni restano nel profilo Chrome. Con DubTab si guadagnano invece ripasso del doppiaggio salvato, mappe e risposte con rimando alla riga, dentro un servizio con account, ore e crediti IA. La prova documentata è di **15 minuti e 3 crediti una tantum**. [README del fork](https://github.com/cityseventeen/Live-Translate-Extention/blob/56e34732e627af731d104683cc8216574b04dd22/README.md) · [Guida Chrome DubTab](https://dubtab.com/it/help/get-started-extension) · [Mappe e replay](https://dubtab.com/it/changelog#v1.4.0)

### Interpretazione

L’ipotesi «esiste già» è **confermata** per *doppiaggio live multisito + studio successivo con domande e citazioni interne*. Per *fermare ora una lezione arbitraria, interrogare soltanto ciò che si è già visto e conservare un passaggio con la fonte menzionata*, non emerge un sostituto completo. Il confronto utile per l’utilizzatore è tra ciò che serve **durante** la lezione e ciò che basta fare **dopo**. [DubTab](https://dubtab.com/it/help/ai-summaries) · [Fork](https://github.com/cityseventeen/Live-Translate-Extention/blob/56e34732e627af731d104683cc8216574b04dd22/README.md#durante-la-visione)

### Da verificare

Verifica documentale al **1° gennaio 2027**: pagine pubbliche, guide, note di versione e schede Chrome lette senza installazioni o accessi. Non ho misurato qualità del doppiaggio italiano, latenza o compatibilità con un player specifico. Una discrepanza concreta: lo [store di DubTab](https://chromewebstore.google.com/detail/real-time-video-translato/eckchpcahbgbkngandbmcdpdokeoojbf?hl=en) dice «all history is stored locally», mentre il [changelog dell’estensione](https://dubtab.com/it/changelog#v1.3.0) e la [guida alle trascrizioni](https://dubtab.com/it/help/export-transcripts) descrivono la cronologia cloud condivisa fra dispositivi. Non la considererei equivalente all’archivio locale del fork.
