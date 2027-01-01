# Live Translate — doppiaggio e studio in pausa

Fork di [LagonGit/Live-Translate-Extention](https://github.com/LagonGit/Live-Translate-Extention). Traduce l’audio di una scheda Chrome, può ritardare l’immagine per accompagnare il doppiaggio e conserva una trascrizione consultabile anche dopo la chiusura del video.

## Installazione

1. In **Chrome 116 o successivo** apri `chrome://extensions`, abilita **Modalità sviluppatore** e scegli **Carica estensione non pacchettizzata**. Seleziona la cartella di questo repository, quella che contiene `manifest.json`.
2. Fissa l’icona alla barra. Con **clic destro → Opzioni**, scegli il servizio vocale, inserisci la relativa chiave e seleziona la lingua di destinazione (italiano per una nuova installazione). Puoi conservare entrambe le chiavi e cambiare servizio.
3. Per fare domande, seleziona anche il provider dell’assistente e inserisci la sua chiave separata. Salva le opzioni e clicca l’icona sulla scheda del video. Un altro clic chiude la sessione e restituisce l’audio al player. Le modifiche alle opzioni si applicano dalla sessione successiva.

| Servizio vocale | Come funziona | Chiave |
|---|---|---|
| Gemini Live | Flusso bidirezionale di parlato, trascrizione originale e tradotta; risposta vocale alle domande tramite Gemini TTS. | [Google AI Studio](https://aistudio.google.com/apikey) con accesso ai modelli Live/TTS. |
| OpenAI | Trascrive brevi segmenti con `gpt-4o-mini-transcribe`, traduce con `gpt-4o-mini` e legge con `gpt-4o-mini-tts`. | [OpenAI Platform](https://platform.openai.com/api-keys) con accesso alle tre API. |

Per l’assistente puoi abbinare **OpenAI** o **Gemini** a ciascuno dei due servizi vocali. È possibile indicare un modello di chat diverso nelle opzioni. Disponibilità, quote e costi dipendono dagli account API; non è necessario inserire chiavi nel codice.

## Allineare video e voce

In **Opzioni → Ritardo dell’immagine** scegli da 2 a 15 secondi, oppure disattiva il ritardo. Il player continua ad alimentare il traduttore; nella stessa pagina vedi i fotogrammi conservati nel buffer. La voce viene programmata a partire dal momento di acquisizione della frase, con lo stesso ritardo. All’avvio e dopo un salto nel video, la prima immagine resta ferma mentre il buffer si riempie. Se il servizio risponde oltre il ritardo scelto, la frase si sente appena disponibile: aumenta il ritardo se capita spesso. Con OpenAI prova **8–12 s**.

Questo sistema funziona anche con video HTML in diretta senza riavvolgimento: non scarica il filmato e non richiede una seconda riproduzione. L’anteprima usa fino a 12 fotogrammi al secondo e adatta la risoluzione per limitare la memoria. È un allineamento **per passaggio**, non labiale o parola per parola.

Il pannello indica il ritardo effettivo. Video protetti, Picture-in-Picture, fullscreen nativo del singolo elemento video e iframe non accessibili possono consentire soltanto il doppiaggio in diretta. Senza un player controllabile, **Pausa** ferma la traduzione; la sorgente live può continuare. L’audio della scheda include eventuali altre sorgenti che suonano contemporaneamente.

## Durante la visione

| Azione | Come usarla |
|---|---|
| **Pausa / Riprendi** | Usa il player, il pannello o il menu dell’icona. Il doppiaggio si ferma anche a metà frase. Riprendendo, si interrompono riascolto e lettura della risposta. Un salto nella timeline scarta il parlato in coda della vecchia posizione. |
| **Riascolta** | Il pulsante mette in pausa e riproduce gli ultimi **15 s di voce già ascoltata**; puoi scegliere 5 o 30 s. Non fa arretrare il video e non richiede una nuova chiamata API. |
| **Chiedi nel pannello** | Clic destro sull’icona → **Apri pannello e trascrizioni**. Scrivi una domanda, oppure scegli **Non ho capito** / **Approfondisci**. Leggi qui la risposta. |
| **Chiedi senza pannello** | Scegli **Non ho capito** o **Approfondisci** direttamente nel menu dell’icona. La risposta viene letta dal servizio vocale configurato. |
| **Ritrova un passaggio** | Nel pannello seleziona una sessione salvata: originale e traduzione hanno l’orario del video, o quello relativo alla sessione se il player è inaccessibile. Puoi esportare tutto in `.txt` o eliminare una sessione terminata. |

La prima domanda usa l’ultimo minuto **fino all’immagine in pausa**. Le domande successive nella stessa pausa ampliano la finestra a 2, 4, 8 e al massimo 15 minuti, con un limite sul testo inviato. Il contesto esclude le altre sessioni e i passaggi precedenti a un salto di posizione. I tempi sono stime dell’inizio di ogni passaggio; Gemini Live non restituisce timecode parola per parola.

## Dati e distribuzione

Le chiavi e l’archivio restano nel profilo Chrome. Solo i servizi scelti ricevono i dati necessari alla traduzione, alla domanda o alla sintesi. Gli spezzoni per il replay restano in memoria. Dettagli: [PRIVACY.md](PRIVACY.md).

Per eseguire i test locali (Node.js 22+): `node --test test/*.test.mjs`. Per creare lo ZIP: `./build.sh`. Licenza [MIT](LICENSE); progetto originale di Long Lagon.
