# Rain Ink Tattoo (cartella e repository «rainInk», prima «inkubo»)

Sito statico (HTML, CSS, JavaScript) dello studio di Matteo Quattrini a Montelupone.
Dettagli completi in **LEGGIMI.txt**: leggilo prima di modifiche non banali.

- Online: https://nemesimark.github.io/rainInk/ (GitHub Pages, repo github.com/nemesiMark/rainInk, ramo `main`).
- Prova in locale: `python3 -m http.server 8000` → http://localhost:8000/
- Video: non sono nel repository, stanno nella release «video» (`gh release download video -D video`).

## Regole di lavoro
- Rispondi sempre in italiano; anche LEGGIMI, commenti e messaggi di commit in italiano.
- Ogni modifica va annotata in fondo a LEGGIMI.txt, sezione VERSIONI: numero successivo, data (gg/mm/aaaa), descrizione semplice. Se cambiano `css/style.css` o `js/*.js`, aggiorna il `?v=` nelle pagine.
- Niente commit/push di tua iniziativa: Mark prova prima in locale. Commit e push solo su richiesta o con «g».
- «g» = commit e push: `git pull --rebase --autostash`, poi `python3 scripts/genera_lavori.py` e `python3 scripts/genera_lavori.py --check`, `git add -A`, commit in italiano, `git push`; poi attendi GitHub Actions (`gh run list`) e controlla il sito online.

## Ruota dei lavori in 3D
- Le foto di «Lavori recenti» sono lastre 3D: modello Blender `scripts/blender/lastra.py` → `modelli/lastra.bin`, disegnate da `js/lastre3d.js` con Three.js r147 (`js/vendor/three.min.js`); le pose le dà `js/home.js` (`window.__ruota`). Senza WebGL resta la ruota in CSS.
- I «Video» della home sono una giostra 3D (`js/giostra-video.js`, modello `modelli/lastra-video.bin` da `lastra.py -- video`), con dati e tutto schermo da `js/home.js` (`window.__video`) e lacca/neon in comune da `js/lastre3d.js` (`window.__lastre`). Senza WebGL resta il nastro.
- Lo sfondo del portfolio (dalla 6.61) è la «pioggia sul vetro»: luci di strada sfocate dietro un vetro con gocce che scivolano (`js/pioggia-vetro.js`; goccia di Blender `scripts/blender/goccia-vetro.py` → `modelli/goccia-vetro.bin`; tela `#galleria` in `body.con-galleria`); la «galleria buia» di prima (`js/galleria.js`) resta ma non è usata; le foto sono lastre laccate che si inclinano col mouse (CSS `.work` + `js/script.js`). L'onda di cubetti di prima (`js/onda-pixel.js`, `modelli/cubetto.bin`) dalla 6.45 è lo sfondo di «Cura del tatuaggio» (e resta nella pagina di prova `prova-onda.html`).
- Lo sfondo della home da «Lavori recenti» in giù (dalla 6.39) è a gocce d'inchiostro 3D: tela fissa `#gocce`, `js/gocce.js`. La goccia viene da `scripts/blender/goccia.py` → `modelli/goccia.bin`, le curve di livello di «Dove siamo» da `scripts/blender/colline.py` → `modelli/colline.bin` (rilievo vero, «Terrain Tiles»). Le cinque figure (pioggia, anelli, infinito, colline, logo) e i passaggi in volo sono nello shader dentro il JS; le sezioni della home non hanno più fondi propri.
- Sfondi 3D delle altre pagine (dalla 6.40): «Lo studio» ha l'inchiostro nell'acqua, color avorio dalla 6.65 (`js/inchiostro.js`, simulazione di fluido in WebGL 2 + `modelli/goccia.bin`); «Cura del tatuaggio» ha (dalla 6.45) l'onda di cubetti grigi che fu del portfolio (`js/onda-pixel.js` + `modelli/cubetto.bin`, con `js/vendor/three.min.js`); la pelle che guarisce di prima (`js/pelle.js`) resta nel progetto ma non è più usata. Tela fissa `.sfondo3d` dentro `body.con-sfondo`; «Lo studio» carica `js/lastre3d.js` per Three.js e lo studio di luci.

## Area riservata e contenuti
- Il cliente modifica foto, video e testi dall'area riservata (`area-riservata.html` + Worker Cloudflare in `worker/`), che salva i JSON in `data/` direttamente su GitHub: fai sempre `git pull` prima di lavorare.
- I testi con `data-testo`, le foto con `data-slot` e le gallerie si cambiano nei JSON di `data/` (`testi.json`, `immagini.json`, `lavori.json`, `ruota.json`, `video.json`, `studio-home.json`), **non nell'HTML**: `scripts/genera_lavori.py` riscrive le pagine a ogni pubblicazione.
- Ogni foto/video/testo è indipendente: modificare una sezione non deve mai toccare altre sezioni o pagine (unica eccezione: i sottomenu della navbar).
- Se cambia ciò che la pagina chiede al Worker, pubblica il Worker (`cd worker && wrangler deploy`) prima del push del sito.
- Area riservata: segue il modello **ar 1.0** della skill `area-ris` (`~/.claude/skills/area-ris/modello`, siti in `SITI.md`). Ogni correzione o miglioria all'area va prima nel modello, poi qui; verifica con `bash ~/.claude/skills/area-ris/strumenti/verifica.sh .` e, se cambia il Worker, `npx wrangler deploy` da `worker/` prima del push.
- Le schermate della guida stanno in `images/guida/`; i punti `data-punti` si ricalcolano con `riquadri.py` della skill area-ris.

## Dati provvisori
P.IVA, orari, dominio, chiave Web3Forms sono ancora da chiedere al cliente (elenco in LEGGIMI, «DATI DA SOSTITUIRE»).
