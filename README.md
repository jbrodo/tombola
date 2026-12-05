# Tombola remota

Pagina statica (GitHub Pages) per giocare a tombola a distanza, gratis e senza account.

- **Organizzatore**: apre la pagina, preme "Crea partita", ottiene un codice e un link da mandare ai giocatori. Ha il tabellone 1-90, estrae con "Estrai" (oppure clicca i numeri se usa un sacchetto vero), può annullare l'ultimo numero.
- **Giocatori**: aprono il link, scrivono il nome e scelgono quante cartelle (1-6, poi possono aggiungerne fino a 12). I numeri estratti si segnano da soli.
- **Premi**: terno, quaterna, cinquina, tombola. Controllo automatico fatto dal browser dell'organizzatore; pari merito se più cartelle vincono con lo stesso numero.

## Come funziona la sincronizzazione
Nessun server nostro: il browser dell'organizzatore è "il server". I giocatori si collegano direttamente a lui con WebRTC tramite [PeerJS](https://peerjs.com) (il server di contatto pubblico e gratuito serve solo a farli trovare). Le cartelle sono generate dall'organizzatore, quindi nessuno può barare. La partita è salvata nel browser dell'organizzatore: se ricarica la pagina, riprende da dove era e i giocatori si ricollegano da soli.

Limiti: l'organizzatore deve tenere la pagina aperta; in rari casi (reti aziendali molto chiuse) la connessione diretta WebRTC può non riuscire.

## Provare in locale
`python3 -m http.server` nella cartella, poi `http://localhost:8000/?local`: con `?local` organizzatore e giocatori comunicano tra schede dello stesso browser.

## Pubblicare
Mettere i file in un repository GitHub e attivare Settings → Pages → "Deploy from a branch" (main, cartella root).
