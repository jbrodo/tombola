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

## Licenze e privacy
- Font **Nunito**, SIL Open Font License 1.1 (`fonts/OFL.txt`): libero anche per uso commerciale, ospitato nel sito (nessuna richiesta a Google Fonts).
- **PeerJS**: licenza MIT. I suoni sono generati dal codice, senza file audio di terzi.
- Nessun cookie: solo memoria locale tecnica del browser. Informativa completa in `privacy.html`.
