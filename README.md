# Roma in bici

Una proposta di bici pubbliche a stazioni per Roma: oltre 1.200 stazioni in tre fasi, da esplorare su una mappa.
È una proposta di Giovanni Forti, non un piano del Comune. Sito gemello di [Roma con i mezzi](https://romaconimezzi.it) (`Naso29/bus-roma`), da cui vengono la mappa di base, la ricerca, le schede e l'impianto della pagina.

Il sito è online su romainbici.it in anteprima, chiuso da una schermata con la password (`web/accesso.json` contiene solo il sale e l'impronta, mai la password). Finché quel file esiste i motori di ricerca sono invitati a non mostrarlo. Per aprirlo a tutti: togliere `web/accesso.json` e mettere a `si` la variabile `PUBBLICA` del repository. Lo decide Giovanni.

## Rifare tutto quando cambia la rete

1. `python pipeline/prendi_stazioni.py [elenco]`: copia il nuovo elenco (`stazioni_rete_capillare.csv`) in `ingresso/stazioni.csv` senza gli appunti di lavoro sui punti, che non entrano nel repository. Non copiarlo a mano.
2. `pip install -r pipeline/requirements.txt` e poi `python pipeline/prepara.py`: riscrive `public/dati/`.
3. `cd web && npm ci && node build.mjs ../dist`: la pagina pronta è in `dist/`.

`prepara.py` scrive anche `uscita/fasi_per_municipio.csv`, con la fase di ogni stazione.

`prepara.py` ricalcola le tre fasi, i residenti entro 300 metri, metro, treni e bus vicini, le zone e le strade.

## Street View nelle schede

Con la variabile `CHIAVE_MAPS` del repository (una chiave di Google per la Maps Embed API) ogni scheda di stazione mostra Street View in un riquadro, caricato solo quando il visitatore lo chiede. Senza chiave resta il link a Google Maps. La chiave si vede nella pagina: va limitata alla Maps Embed API e al dominio del sito.

## Cartelle

- `ingresso/`: stazioni proposte, ciclabili di oggi, metro e treni, fermate e linee dei bus.
- `geo/`: residenti ISTAT 2021 su punti a 50 metri, quartieri di Roma Capitale, municipi, strade con nome.
- `pipeline/`: `prepara.py` (da rilanciare), `quartieri.py` e `strade.py` (usati una volta per preparare `geo/`).
- `public/dati/`: i dati che la pagina legge.
- `web/`: la pagina (Preact, MapLibre, PMTiles, esbuild). `src/pagina.js` ha schede, indirizzi e titoli; `src/app.js` la avvia nel browser; `build.mjs` costruisce il sito.
- `prove/`: controlli da lanciare a mano (testi nei riquadri, motori di ricerca).

## Regole dei numeri

- Le fasi: in ogni municipio la prima porta quattro stazioni su dieci (in tutto meno di 500). Entrano per prime le obbligatorie di `ingresso/fase1_obbligatorie.csv` (la stazione più vicina a ogni fermata di metro e treno, ospedale, università e agli altri poli di `ingresso/poli_principali.csv`, più le 54 di primo livello del progetto del 2014; elenco scritto dal lavoro sulla rete) e una per ogni quartiere o rione; le altre, come nelle fasi due e tre, si scelgono una alla volta tra quelle che avvicinano più residenti ancora lontani.
- Residenti vicini: entro 300 metri in linea d'aria da una stazione. È una stima.
- Niente classifiche tra municipi.
- Stalli: compaiono solo se ci sono `ingresso/stalli.csv` (`ordine;stalli`) e `ingresso/stalli_nota.txt` (una riga: su che cosa si basa la stima). I vecchi `stalli_indicativi` dell'elenco non si usano.

## Fonti

ISTAT (censimento 2021), Roma Capitale (quartieri), Roma Servizi per la Mobilità (ciclabili, fermate, linee), OpenStreetMap tramite Overture Maps (mappa e strade).

## Farsi trovare dai motori di ricerca

Un solo interruttore: il file `web/accesso.json`.

- Finché c'è, il sito è chiuso: password, `noindex` su ogni pagina, nessun testo scritto nei file, niente `robots.txt` e niente `sitemap.xml`.
- Quando viene tolto, `web/build.mjs` scrive dentro ogni pagina il testo della sua scheda (lo leggono anche i motori e gli assistenti che non eseguono JavaScript), lascia `noindex` solo su stazioni e zone senza stazioni, e genera `robots.txt` e `sitemap.xml` (home, proposta, metodo, 15 municipi, zone con almeno una stazione).

Il testo fisso non è una copia: `build.mjs` disegna le stesse schede della pagina viva (`web/src/pagina.js`) con gli stessi dati, quindi titoli, sintesi e cifre coincidono per costruzione. Ogni scheda ha un indirizzo suo con la barra finale: `/proposta/`, `/metodo/`, `/municipio/15/`, `/zona/ponte-milvio/`, `/stazione/termini/`. I nomi negli indirizzi li scrive `prepara.py` (campo `s` di zone e stazioni): se una stazione cambia nome cambia anche il suo indirizzo. Le strade e i vecchi indirizzi con il numero (`/zona/12`, `/stazione/12`) passano da `404.html`, e la pagina li corregge.

Per provare il sito aperto senza aprirlo: `cd web && node build.mjs /tmp/sito pages aperto`, servirlo in locale e lanciare `node prove/controlli_seo.mjs http://127.0.0.1:8766`. Controlla che ogni pagina della mappa del sito risponda, abbia indirizzo canonico, titolo e sintesi suoi, e che il testo senza JavaScript sia lo stesso della pagina viva.

L'elenco delle stazioni da scaricare (`dati/stazioni.csv`, scritto da `build.mjs`) ha licenza CC BY 4.0, scelta da Giovanni: autore Giovanni Forti, fonte romainbici.it. Per questo non contiene i nomi delle strade, che vengono da OpenStreetMap e hanno un'altra licenza (ODbL): non aggiungerli al file. Icona e immagine per i link condivisi si ridisegnano con `node pipeline/immagini_sito.mjs`.

## Controllare che i testi stiano nei riquadri
Dopo ogni modifica all'aspetto o ai testi: `python3 prove/rotte.py`, poi `node prove/giro.mjs http://localhost:8765/ 320,360,390,430,768,901,1024,1280,1920` sul sito costruito e servito in locale. Il controllo passa una settantina di pagine a ogni larghezza e segnala i testi che escono, vengono tagliati o si sovrappongono. Con `grande` come terzo argomento prova i caratteri ingranditi dei telefoni, con `barre` le barre di scorrimento sempre visibili di Windows. Le istruzioni complete sono in cima a `prove/giro.mjs`.
