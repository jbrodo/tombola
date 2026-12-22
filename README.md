# Tombola remota

Pagina statica (GitHub Pages) per giocare a tombola a distanza, gratis e senza account.

- **Organizzatore**: apre la pagina, preme "Crea partita", ottiene un codice e un link da mandare ai giocatori. Ha il tabellone 1-90, estrae con "Estrai" (oppure clicca i numeri se usa un sacchetto vero), può annullare l'ultimo numero.
- **Giocatori**: aprono il link, scrivono il nome e scelgono quante cartelle (1-6, poi possono aggiungerne fino a 12). I numeri estratti si segnano da soli.
- **Premi**: terno, quaterna, cinquina, tombola, più ambo e tombolino (seconda tombola) se l'organizzatore li attiva. Controllo automatico fatto dal browser dell'organizzatore; pari merito se più cartelle vincono con lo stesso numero. Una riga che ha già vinto un premio non vale per i premi di riga successivi (ambo, terno, quaterna, cinquina): solo la tombola conta tutta la cartella.
- **Smorfia napoletana**: per ogni numero estratto compare (e, con la voce attiva, viene letto) il suo significato.
- **Fammi uscire…**: ogni giocatore può chiedere un numero. Normalmente è solo un desiderio. Con la **modalità trucchi**, che l'organizzatore attiva e che tutti vedono, ogni richiesta dà a quel numero un biglietto in più nell'estrazione (al massimo 4 volte la probabilità normale): resta un'estrazione a sorte.
- **Suoni e pulsantiera**: campanella a ogni numero, fanfara per i premi, trombetta e applausi per la tombola, e una pulsantiera (applausi, trombetta, ba dum tss, che sfiga, boing, fischio, rullo) che fa sentire il suono a tutti. I suoni sono generati dal browser con Web Audio: nessun file audio esterno.

## Come funziona la sincronizzazione
Nessun server nostro: il browser dell'organizzatore è "il server". I giocatori si collegano direttamente a lui con WebRTC tramite [PeerJS](https://peerjs.com) (il server di contatto pubblico e gratuito serve solo a farli trovare). Le cartelle sono generate dall'organizzatore, quindi nessuno può barare. La partita è salvata nel browser dell'organizzatore: se ricarica la pagina, riprende da dove era e i giocatori si ricollegano da soli.

Limiti: l'organizzatore deve tenere la pagina aperta; in rari casi (reti aziendali molto chiuse) la connessione diretta WebRTC può non riuscire.

## Provare in locale
`python3 -m http.server` nella cartella, poi `http://localhost:8000/?local`: con `?local` organizzatore e giocatori comunicano tra schede dello stesso browser.

## Pubblicare
Mettere i file in un repository GitHub e attivare Settings → Pages → "Deploy from a branch" (main, cartella root).

## Licenze, privacy e sicurezza
- Codice del progetto: licenza **MIT** (`LICENSE`).
- **PeerJS** (MIT) e le librerie incluse in `peerjs.min.js` (peerjs-js-binarypack, eventemitter3, sdp: MIT; webrtc-adapter: BSD-3-Clause): testi in `licenses/`.
- Font **Nunito**, SIL Open Font License 1.1 (`fonts/OFL.txt`), ospitato nel sito (nessuna richiesta a Google Fonts).
- I suoni sono generati dal codice, senza file audio di terzi.
- Nessun cookie: solo memoria locale tecnica del browser, che si cancella da sola dopo 30 giorni senza uso. Informativa in `privacy.html`.
- Regola di sicurezza (Content-Security-Policy) nelle pagine: si caricano solo file del sito, e ci si collega solo al sito e al server PeerJS.
- Accessibilità: annunci per i lettori di schermo, tabellone usabile da tastiera, contrasti migliorati, animazioni ridotte se richiesto dal sistema.

Per provare con un PeerServer locale: `?server=127.0.0.1:8765/peer` (stessa origine della pagina, così la regola di sicurezza lo permette).


## Interfaccia e animazioni

Il tema usa una palette verde bosco, avorio e rubino, con tabellone ad alto contrasto, cartelle con avanzamento e uno spazio dedicato all'estrazione. Le animazioni di entrata, estrazione, marcatura e celebrazione dei premi sono realizzate con CSS e Web Animations API nativi, senza CDN, framework o ulteriori dipendenze. Con la preferenza di sistema per il movimento ridotto gli effetti non vengono riprodotti. La logica di gioco, il trasporto e la generazione delle cartelle restano invariati.
