# <img src="icons/icon48.png" alt="" width="36" height="36"> A margine — studia video e dirette

Studia un video o un webinar **nella lingua originale o con il doppiaggio**. Puoi mettere in pausa, riascoltare e chiedere una spiegazione in entrambe le modalità. Premi **Alt+Shift+M** per segnare il punto senza fermare il video.

## Installazione

1. In **Chrome 140 o successivo** apri `chrome://extensions`, abilita **Modalità sviluppatore** e scegli **Carica estensione non pacchettizzata**. Seleziona la cartella di questo repository, quella che contiene `manifest.json`.
2. Fissa l’icona del taccuino alla barra. Il clic avvia **Studio in lingua originale**, salvo che tu abbia salvato **Doppiaggio** come modalità d’avvio. Avere una chiave configurata non seleziona il doppiaggio. Un altro clic termina la sessione. La modalità appare nel pannello anche in pausa; **Ascolta l’originale** permette di cambiare sulla stessa scheda.
3. In **Opzioni → Chiavi API**, scegli il servizio, dai un nome alla chiave e premi **Salva chiave**. Puoi conservarne più di una dello stesso servizio. Più sotto scegli la chiave e il modello per ogni attività, poi premi **Salva opzioni**. Le scelte valgono anche per la sessione in corso, in riproduzione o in pausa. Aggiornare una chiave già assegnata basta a sostituirla; eliminarla non attiva un’altra chiave al suo posto. Le chiavi e i modelli delle versioni precedenti vengono conservati.

## Se il video è già in italiano

Su una diretta scegli **Studia in lingua originale** all’inizio dell’ascolto. Per impostazione predefinita senti l’audio della scheda senza ritardare l’immagine. Il riascolto copre gli ultimi **15 secondi** (5, 15 o 30 nelle opzioni). Con una chiave assistente, una finestra locale più lunga consente di analizzare su richiesta anche i passaggi precedenti.

- **Pausa / Riprendi** controlla il player quando accessibile. In una riunione senza player controllabile ferma l’ascolto locale; la riunione continua.
- **Riascolta** riavvolge il video quando il tratto è ancora disponibile e si ferma al punto da cui sei partito. Su una diretta senza riavvolgimento mette in pausa l’ascolto e riproduce **il suono originale già conservato**, anche più volte. All’inizio della sessione avrai solo i secondi ascoltati fin lì. Alla ripresa, una sorgente senza DVR può essere già più avanti.
- **Chiedi** mette in pausa. Il servizio di trascrizione riceve il breve estratto audio; l’assistente riceve il testo e risponde nella lingua impostata. Le domande successive nella stessa pausa riusano quel testo. Per la risposta scritta non serve il doppiaggio. Dal menu dell’icona puoi anche farti leggere la risposta: in originale Gemini e OpenAI usano la propria voce; con un assistente OpenRouter o fal.ai serve una chiave per il servizio vocale scelto.
- Per i **soli appunti**, o per pausa e riascolto su un player già riavvolgibile, puoi usare direttamente il menu dell’icona senza avviare la cattura. Una diretta senza DVR non consente di recuperare l’audio precedente all’avvio dello studio.

## Se vuoi il doppiaggio

| Servizio vocale | Come funziona | Chiave |
|---|---|---|
| Gemini Live | Flusso bidirezionale di parlato, trascrizione originale e tradotta; risposta vocale alle domande tramite Gemini TTS. | [Google AI Studio](https://aistudio.google.com/apikey) con accesso ai modelli Live/TTS. |
| OpenAI | Trascrive brevi segmenti con il servizio scelto, traduce con `gpt-4o-mini` e legge con il modello vocale selezionato. | [OpenAI Platform](https://platform.openai.com/api-keys); la trascrizione può avere una chiave distinta. |

Nel pannello puoi attivare **Preferisci la trascrizione della pagina per il doppiaggio**, anche durante la visione. Con sottotitoli del player o una trascrizione con tempi, la voce segue il punto del video: il testo italiano va direttamente alla sintesi vocale se la lingua è riconosciuta; il testo straniero viene prima tradotto. La lingua di destinazione è l’italiano salvo una tua scelta diversa nelle Opzioni. Su YouTube l’estensione può aprire **Mostra trascrizione**. Se il testo non è accessibile, usa l’audio; se arriva più tardi, passa al testo. Spegnendo la preferenza forzi sempre il doppiaggio dall’audio, senza riavviare la sessione.

Per **risposte e analisi** puoi usare OpenAI, Gemini, **OpenRouter** o **fal.ai**. In **Opzioni → Modello di testo**, premi **Mostra tutti** e cerca anche solo una parte dell’ID. Scegli con un clic o con ↑/↓ e Invio, oppure scrivi l’ID a mano.

Per **trascrivere**, *Automatico* segue l’assistente in originale e il servizio vocale nel doppiaggio OpenAI. Puoi invece scegliere chiave e modello di OpenAI, Gemini, OpenRouter (catalogo speech-to-text) o fal.ai. Gemini Live fornisce già la propria trascrizione durante il doppiaggio.

Il catalogo OpenAI comprende anche modelli che non supportano la chat. Per Gemini, i modelli che non supportano `generateContent` sono indicati nella lista. Disponibilità, quote e costi dipendono dal tuo account.

### Scegliere un endpoint fal.ai

Nelle **Opzioni** scegli **fal.ai** per l’attività interessata e incolla il link nel campo **Endpoint fal.ai**. Puoi usare una pagina del modello (anche la scheda `/api`), il link `fal.run` o `queue.fal.run`, oppure l’ID. Per esempio:

| Attività | Cosa incollare | Come viene usato |
|---|---|---|
| Risposte e analisi | `https://fal.ai/models/nvidia/nemotron-3-5-super/text/api` | L’endpoint riceve direttamente la domanda e il contesto; non serve un modello interno. |
| Risposte tramite router | `openrouter/router` | Compare **Modello interno dell’endpoint**: puoi scegliere, ad esempio, `anthropic/claude-opus-5.5`. La configurazione della versione 2.5 resta valida. |
| Trascrizione | `https://fal.run/fal-ai/elevenlabs/speech-to-text` | L’endpoint riceve l’audio del passaggio e restituisce la trascrizione. La scelta è indipendente dall’endpoint delle risposte. |
| Suggerimenti Jev | `https://fal.ai/models/openrouter/router/decisions` | Seleziona `typesafe/jev-1.13` come **Modello Jev**. Il router Decisions riceve il testo e restituisce la scelta della fonte. |

L’estensione riconosce i campi di ingresso e di uscita dallo schema pubblico di fal.ai, senza inviare la chiave né fare un’inferenza di prova. Se l’endpoint richiede altri dati, per esempio un’immagine, o non espone uno schema compatibile, lo segnala prima del salvataggio. Con **Salva opzioni** l’endpoint riconosciuto si applica alla sessione in corso, anche in pausa.

## Collegare il passaggio a uno studio precedente

In **Opzioni → Suggerimenti di studio · Jev**, attiva la funzione e scegli il **Servizio per i suggerimenti**. Per usare **fal.ai**:

1. In **Chiavi API**, salva una [chiave fal.ai](https://fal.ai/dashboard/keys) con il servizio **fal.ai**, oppure usa un profilo fal.ai già salvato.
2. Nei suggerimenti scegli **fal.ai** e quella chiave. In **Endpoint fal.ai per i suggerimenti** incolla `https://fal.ai/models/openrouter/router/decisions`.
3. In **Modello Jev** seleziona o scrivi `typesafe/jev-1.13`, scegli le fonti e premi **Salva opzioni**.

Puoi anche scegliere **OpenRouter** per usare direttamente la sua API Decisions con una [chiave OpenRouter](https://openrouter.ai/settings/keys), oppure **Jev · TypeSafe** con una [chiave TypeSafe](https://console.typesafe.ai/keys). La chiave, il modello e l’endpoint dei suggerimenti sono indipendenti da quelli di trascrizione e risposte.

Spunta **Fonti da confrontare → Tutte le fonti** per cercare in tutto l’archivio di studio, compreso ciò che salverai in futuro: domande e risposte, esempi e riflessioni, taccuini con i loro estratti, trascrizioni originali e tradotte, argomenti, strumenti e fonti con citazioni, documenti `.txt`/`.md` importati. La ricerca avviene nel browser: a Jev arrivano il passaggio e al massimo tre estratti pertinenti, non l’intero archivio.

Se togli la spunta ritrovi la selezione manuale precedente. Puoi anche scegliere soltanto le trascrizioni, le risposte o le analisi di una specifica sessione. In selezione manuale i nuovi documenti (fino a 150 KB ciascuno) vanno spuntati singolarmente. **Salva opzioni** applica la scelta alla sessione in corso. In originale serve una chiave per trascrivere; nel doppiaggio si usa il testo già disponibile.

Per esempio, se avevi chiesto *«Come organizzo i riferimenti con Zotero?»*, il pannello può riproporti la domanda quando il relatore finisce di mostrarlo. La ricerca locale sceglie fino a tre brevi estratti con termini in comune; Jev verifica se il collegamento è abbastanza specifico. Se non lo è, non appare nulla. Il suggerimento non mette in pausa:

- **Provo a rispondere** salva la tua riflessione con la domanda, la fonte e il tempo visibile; la ritrovi anche in **Esporta tutto**.
- **Fammi un esempio** mette in pausa su tua richiesta e chiede un esempio all’assistente configurato.
- **Ora è chiaro** archivia come risolta una domanda riproposta. **Non ora** salta il suggerimento per questa sessione, senza registrare alcun giudizio sulla comprensione.

## Il taccuino

- **Segna qui** dal menu dell’icona, dal pannello o con **Alt+Shift+M** (personalizzabile in `chrome://extensions/shortcuts`). Se apri il pannello su una nuova scheda e Chrome non ha ancora concesso accesso al player, usa il menu o la scorciatoia sul video.
- **Clic destro sull’icona → Apri taccuino e trascrizioni** apre la barra laterale solo nella scheda corrente. Puoi tenerla aperta in più schede scegliendo il comando in ciascuna. Quando torni a una scheda, la ritrovi come l’avevi lasciata; se in quella scheda visiti un’altra pagina, il pannello si chiude.
- Per ogni segno puoi scrivere una nota e scegliere *Da rivedere*, *Da approfondire* o *Da ricordare*. Con il doppiaggio si salva il tempo dell’immagine **visibile**, insieme all’ultimo estratto già trascritto nei 30 secondi precedenti, se disponibile.
- **Torna al punto** usa il player originale se il tempo è ancora raggiungibile. Per un video YouTube registrato puoi riaprirlo al minuto segnato anche a scheda chiusa, mantenendo la playlist se presente. Le dirette senza riavvolgimento conservano l’appunto; non viene salvata una registrazione. Con solo audio e nessun player accessibile serve una sessione di studio attiva: il tempo è etichettato **Sessione**.
- **Esporta appunti HTML** raccoglie gli appunti del video in ordine di tempo, con testo, estratti e link YouTube disponibili. L’archivio delle trascrizioni resta separato: eliminare una trascrizione non cancella gli appunti che hai scelto di conservare.

## Ritrovare ed esportare lo studio

In **Domande sul passaggio**, ogni domanda con la sua risposta viene salvata automaticamente al minuto del video (o della sessione). **Riprendi**, accanto a **Chiedi**, fa ripartire l’ascolto. Le risposte restano nel selettore della sezione anche dopo la ripresa, la chiusura della scheda o il riavvio del browser. Una nuova pausa usa il contesto del nuovo passaggio.

In cima al pannello, **Esporta tutto** scarica un unico HTML leggibile offline: tutte le domande e risposte, gli argomenti, le fonti e gli strumenti con le loro citazioni, le trascrizioni salvate (originale e traduzione) e gli appunti, anche quelli presi senza avviare una sessione. L’esportazione comprende l’intero archivio, indipendentemente dai filtri e dalle sessioni selezionate. I risultati lunghi scorrono all’interno di ciascuna sezione.

## Riepilogo del video

Sotto **Taccuino** attiva **Compila automaticamente sintesi, argomenti, strumenti e fonti**. Se la pagina espone la trascrizione, l’assistente prepara il riepilogo anche a video fermo, includendo i passaggi successivi. In sua assenza la sintesi cresce con il parlato ascoltato, in blocchi di circa 15 secondi: in originale occorre la trascrizione audio; in doppiaggio si riusa il testo già ottenuto. Il riepilogo e la preferenza di doppiaggio sono indipendenti, inizialmente spenti e ricordati per le sessioni successive.

Ritrovi la sintesi, gli argomenti e le liste distinte di strumenti e fonti anche dopo lo stop e in **Esporta tutto**. Per ogni nome il pannello mostra la citazione originale e l’intervallo del passaggio. I nomi ripetuti compaiono una sola volta per lista. La trascrizione automatica può sbagliare un nome proprio.

- **Analizza fino a qui**: un clic, anche durante la riproduzione. Analizza il parlato non ancora esaminato nella finestra degli ultimi **5 minuti**, fino all’immagine visibile. Non invia di nuovo il passaggio se premi due volte nello stesso punto. In originale usa l’audio conservato in memoria; nel doppiaggio riusa il testo originale già trascritto.
- **Analizza automaticamente questa sessione**: spento a ogni nuova sessione. Quando lo attivi esamina il nuovo parlato a blocchi di circa **15 s**, con una sola analisi in corso. Puoi spegnerlo dal pannello. In originale un blocco parlato può comportare una chiamata per trascrivere e una per estrarre i riferimenti; nel doppiaggio serve solo la seconda.
- **Ritardo aggiuntivo per l’analisi**: nel pannello o nelle Opzioni scegli **0** (predefinito), **5**, **10** o **15 s**. Sui player compatibili ritarda **audio e video insieme**. Nel doppiaggio puoi regolare anche il ritardo della voce: il pannello mostra il totale effettivo. Le modifiche valgono subito e per le prossime sessioni, senza attivare l’analisi automatica. Aumentando il ritardo l’immagine attende che il buffer si riempia; diminuendolo si passa al punto più recente. Se il player non supporta il ritardo, il pannello lo segnala.

L’analisi automatica può elaborare il parlato prima che tu lo veda: se la risposta è pronta, l’argomento si vede durante il passaggio nel pannello e sul video, dove l’estensione può mostrare le indicazioni. I riferimenti appaiono e vengono salvati quando raggiungi la fine del rispettivo estratto, oppure dopo se la risposta arriva tardi. Un salto nel video scarta i risultati ancora in attesa; una nuova navigazione completa spegne l’analisi automatica. Ritrovi i risultati salvati dopo lo stop o il riavvio; **Elimina questi risultati** cancella l’archivio della sessione selezionata.

## Allineare video e voce

In **Opzioni → Ritardo per il solo doppiaggio** scegli da 2 a 15 secondi, oppure disattiva il ritardo. Il player continua ad alimentare il traduttore; nella stessa pagina vedi i fotogrammi conservati nel buffer. La voce viene programmata a partire dal momento di acquisizione della frase, con lo stesso ritardo. All’avvio e dopo un salto nel video, la prima immagine resta ferma mentre il buffer si riempie. Se il servizio risponde oltre il ritardo scelto, la frase si sente appena disponibile: aumenta il ritardo se capita spesso. Con OpenAI, un tratto riconosciuto come già nella lingua scelta viene riprodotto con l’audio originale quando non richiedi una rilettura sintetica.

Questo sistema funziona anche con video HTML in diretta senza riavvolgimento: non scarica il filmato e non richiede una seconda riproduzione. L’anteprima usa fino a 12 fotogrammi al secondo e adatta la risoluzione per limitare la memoria. È un allineamento **per passaggio**, non labiale o parola per parola.

Il pannello indica il ritardo effettivo. Video protetti, Picture-in-Picture, fullscreen nativo del singolo elemento video e iframe non accessibili possono consentire soltanto il doppiaggio in diretta. Senza un player controllabile, **Pausa** ferma la traduzione; la sorgente live può continuare. L’audio della scheda include eventuali altre sorgenti che suonano contemporaneamente.

## Durante il doppiaggio

| Azione | Come usarla |
|---|---|
| **Pausa / Riprendi** | Usa il player, il pannello o il menu dell’icona. Il doppiaggio si ferma anche a metà frase. Riprendendo, si interrompono riascolto e lettura della risposta. Un salto nella timeline scarta il parlato in coda della vecchia posizione. |
| **Riascolta** | Il pulsante mette in pausa e riproduce gli ultimi **15 s di voce già ascoltata**; puoi scegliere 5 o 30 s. Non fa arretrare il video e non richiede una nuova chiamata API. |
| **Chiedi nel pannello** | Clic destro sull’icona → **Apri taccuino e trascrizioni**. Scrivi una domanda, oppure scegli **Non ho capito** / **Approfondisci**. Leggi qui la risposta. |
| **Chiedi senza pannello** | Dal menu dell’icona apri **Doppiaggio e domande vocali** e scegli **Non ho capito** o **Approfondisci**. La risposta viene letta dal servizio vocale configurato. |
| **Ritrova un passaggio** | Nel pannello seleziona una sessione salvata: originale e traduzione hanno l’orario del video, o quello relativo alla sessione se il player è inaccessibile. Puoi esportare quella trascrizione in `.txt` o eliminarla dopo la fine della sessione. |

La prima domanda usa l’ultimo minuto **fino all’immagine in pausa**. Le domande successive nella stessa pausa ampliano la finestra a 2, 4, 8 e al massimo 15 minuti, con un limite sul testo inviato. Il contesto esclude le altre sessioni e i passaggi precedenti a un salto di posizione. I tempi sono stime dell’inizio di ogni passaggio; Gemini Live non restituisce timecode parola per parola.

## Dati e distribuzione

Le chiavi e l’archivio restano nel profilo Chrome. Solo i servizi scelti ricevono i dati necessari alla traduzione, alle domande, alla sintesi o all’analisi che hai attivato. Gli spezzoni per il replay restano in memoria. Dettagli: [PRIVACY.md](PRIVACY.md).

Per eseguire i test locali (Node.js 22+): `node --test test/*.test.mjs`. `./build.sh` crea `dist/a-margine-v2.8.0.zip`. Se aggiorni il codice di un’installazione non pacchettizzata, ricarica **la stessa cartella** da `chrome://extensions` per mantenere impostazioni e archivio.

### Origine del codice

Il doppiaggio deriva da [Live Translate di Long Lagon](https://github.com/LagonGit/Live-Translate-Extention), [licenza MIT](LICENSE). Per il taccuino abbiamo adattato la lettura dei metadati YouTube, i link temporali e l’export HTML da [YT Lecture Notes di Akshit Goel](https://github.com/aclox/YouTube-Notes/tree/ce8132404193292cae5c522e12120762605b0e49), [licenza MIT inclusa](LICENSE-YouTube-Notes.txt). È un progetto distinto dal tutor *Study Notes for YouTube*. Abbiamo tenuto il nostro pannello e archivio: in questo modo la stessa nota funziona con un video doppiato o un webinar, senza importare Quill, un secondo gestore di playlist o permessi permanenti su YouTube.
