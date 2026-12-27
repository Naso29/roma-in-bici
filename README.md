# Roma in bici

Una proposta di bici pubbliche a stazioni per Roma: oltre 1.200 stazioni in tre fasi, da esplorare su una mappa.
È una proposta di Giovanni Forti, non un piano del Comune. Sito gemello di [Roma con i mezzi](https://romaconimezzi.it) (`Naso29/bus-roma`), da cui vengono la mappa di base, la ricerca, le schede e l'impianto della pagina.

Il sito è online su romainbici.it in anteprima, chiuso da una schermata con la password (`web/accesso.json` contiene solo il sale e l'impronta, mai la password). Finché quel file esiste i motori di ricerca sono invitati a non mostrarlo. Per aprirlo a tutti: togliere `web/accesso.json` e mettere a `si` la variabile `PUBBLICA` del repository.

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
- `web/`: la pagina (Preact, MapLibre, PMTiles, esbuild).

## Regole dei numeri

- Le fasi: in ogni municipio la prima porta quattro stazioni su dieci (in tutto meno di 500). Entrano per prime le obbligatorie di `ingresso/fase1_obbligatorie.csv` (la stazione più vicina a ogni fermata di metro e treno, ospedale, università e agli altri poli di `ingresso/poli_principali.csv`, più le 54 di primo livello del progetto del 2014; elenco scritto dal lavoro sulla rete) e una per ogni quartiere o rione; le altre, come nelle fasi due e tre, si scelgono una alla volta tra quelle che avvicinano più residenti ancora lontani.
- Residenti vicini: entro 300 metri in linea d'aria da una stazione. È una stima.
- Niente classifiche tra municipi.
- Stalli: compaiono solo se ci sono `ingresso/stalli.csv` (`ordine;stalli`) e `ingresso/stalli_nota.txt` (una riga: su che cosa si basa la stima). I vecchi `stalli_indicativi` dell'elenco non si usano.

## Fonti

ISTAT (censimento 2021), Roma Capitale (quartieri), Roma Servizi per la Mobilità (ciclabili, fermate, linee), OpenStreetMap tramite Overture Maps (mappa e strade).

## Controllare che i testi stiano nei riquadri
Dopo ogni modifica all'aspetto o ai testi: `python3 prove/rotte.py`, poi `node prove/giro.mjs http://localhost:8765/ 320,360,390,430,768,901,1024,1280,1920` sul sito costruito e servito in locale. Il controllo passa una settantina di pagine a ogni larghezza e segnala i testi che escono, vengono tagliati o si sovrappongono. Con `grande` come terzo argomento prova i caratteri ingranditi dei telefoni, con `barre` le barre di scorrimento sempre visibili di Windows. Le istruzioni complete sono in cima a `prove/giro.mjs`.
