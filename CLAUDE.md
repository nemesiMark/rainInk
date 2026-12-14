# Rain Ink Tattoo (cartella e repository «rainInk», prima «inkubo»)

Sito statico (HTML, CSS, JavaScript) dello studio di Matteo Quattrini a Montelupone.
Dettagli completi in **LEGGIMI.txt**: leggilo prima di modifiche non banali.

- Online: https://nemesimark.github.io/rainInk/ (GitHub Pages, repo github.com/nemesiMark/rainInk, ramo `main`).
- Prova in locale: `python3 -m http.server 8000` → http://localhost:8000/
- Video: non sono nel repository, stanno nella release «video» (`gh release download video -D video`).

## Regole di lavoro
- Ogni modifica va annotata in fondo a LEGGIMI.txt, sezione VERSIONI: numero successivo, data (gg/mm/aaaa), descrizione semplice. Se cambiano `css/style.css` o `js/*.js`, aggiorna il `?v=` nelle pagine.
- Commit e push (passi del CLAUDE.md generale): dopo il `git pull` e prima di `git add`, `python3 scripts/genera_lavori.py` e poi `--check`. Dopo il push attendi GitHub Actions (`gh run list`) e controlla il sito online.

## Grafica 3D (Three.js r147 in `js/vendor/three.min.js`; modelli Blender in `scripts/blender/` → `modelli/*.bin`)
- «Lavori recenti»: ruota di lastre 3D (`lastra.py` → `lastra.bin`), disegnate da `js/lastre3d.js`, pose da `js/home.js` (`window.__ruota`). Senza WebGL resta la ruota in CSS.
- «Video» della home: giostra 3D (`js/giostra-video.js`, `lastra-video.bin` da `lastra.py -- video`), dati e tutto schermo da `js/home.js` (`window.__video`), lacca e neon da `js/lastre3d.js` (`window.__lastre`). Senza WebGL resta il nastro.
- Sfondo della home da «Lavori recenti» in giù: gocce d'inchiostro (tela fissa `#gocce`, `js/gocce.js`, `goccia.py` → `goccia.bin`; curve di livello di «Dove siamo» da `colline.py` → `colline.bin`). Le cinque figure e i passaggi in volo sono nello shader dentro il JS.
- Portfolio: «pioggia sul vetro» (`js/pioggia-vetro.js`, `goccia-vetro.py` → `goccia-vetro.bin`, tela `#galleria` in `body.con-galleria`). Le foto sono lastre laccate che si inclinano col mouse (CSS `.work` + `js/script.js`).
- Altre pagine (tela fissa `.sfondo3d` dentro `body.con-sfondo`): «Lo studio» ha l'inchiostro nell'acqua color avorio (`js/inchiostro.js`, fluido in WebGL 2; carica `js/lastre3d.js`); «Cura del tatuaggio» ha l'onda di cubetti grigi (`js/onda-pixel.js` + `cubetto.bin`).
- File non più usati, rimasti nel progetto e pubblicati online: `js/galleria.js`, `js/pelle.js`, la pagina di prova `prova-onda.html`. Da cancellare se Mark è d'accordo.

## Area riservata e contenuti
- Il cliente modifica foto, video e testi dall'area riservata (`area-riservata.html` + Worker Cloudflare in `worker/`), che salva i JSON in `data/` direttamente su GitHub: fai sempre `git pull` prima di lavorare.
- I testi con `data-testo`, le foto con `data-slot` e le gallerie si cambiano nei JSON di `data/` (`testi.json`, `immagini.json`, `lavori.json`, `ruota.json`, `video.json`, `studio-home.json`), **non nell'HTML**: `scripts/genera_lavori.py` riscrive le pagine a ogni pubblicazione.
- Ogni foto/video/testo è indipendente: modificare una sezione non deve mai toccare altre sezioni o pagine (unica eccezione: i sottomenu della navbar).
- Se cambia il Worker o ciò che la pagina gli chiede, pubblica il Worker prima del push del sito (regola di `sites/CLAUDE.md`).
- Area riservata: segue il modello **ar 1.0** della skill `area-ris` (regole comuni in `sites/CLAUDE.md`).
- Le schermate della guida stanno in `images/guida/`; i punti `data-punti` si ricalcolano con `riquadri.py` della skill area-ris.

## In sospeso
- Dati provvisori: P.IVA, orari, dominio, chiave Web3Forms sono ancora da chiedere al cliente (elenco in LEGGIMI, «DATI DA SOSTITUIRE»).
- Area riservata da portare ad **ar 1.1** (modello aggiornato il 06/12/2026, già in Olimp 3.63): tentativi sbagliati contati per indirizzo IP (oggi chiunque può bloccare l'area sbagliando apposta) e accesso di 3 ore rinnovato al posto di 30 giorni. Cambia anche il Worker.
