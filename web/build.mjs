// node build.mjs [cartella] [pages] [aperto]
// Senza "pages": pagina con percorsi relativi, per l'anteprima. Con "pages": sito vero su dominio proprio,
// con una pagina per ogni indirizzo (/proposta/, /municipio/15/, /zona/ponte-milvio/, /stazione/termini/, /metodo/).
//
// UN SOLO INTERRUTTORE decide se il sito è chiuso o aperto: il file accesso.json.
// - Se c'è: schermata con la password, "noindex" su tutte le pagine, nessun testo fisso nei file,
//   niente robots.txt e niente sitemap.xml. I motori di ricerca non devono mostrare niente.
// - Se non c'è: niente password, testo di ogni scheda scritto dentro il file della pagina (lo leggono anche
//   i motori di ricerca e gli assistenti che non eseguono JavaScript), "noindex" solo sulle pagine troppo
//   simili tra loro (stazioni, zone senza stazioni), robots.txt e sitemap.xml.
// "aperto" come terzo argomento costruisce il sito aperto anche se accesso.json c'è: serve per provarlo in locale.
// Togliere accesso.json è una decisione di Giovanni, non di chi lancia questo file.
//
// Impianto copiato dal sito gemello "Roma con i mezzi" (Naso29/bus-roma).
import { build } from "esbuild"; import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const out = process.argv[2] || "../dist", pages = process.argv[3] === "pages"; mkdirSync(out, { recursive: true });
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/app.js", logLevel: "warning" });
await build({ entryPoints: ["node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/maplibre-worker.js", logLevel: "warning" });
const c = (a, b) => cpSync(a, out + "/" + b, { recursive: true });
c("src/stile.css", "stile.css"); c("node_modules/maplibre-gl/dist/maplibre-gl.css", "maplibre-gl.css"); c("node_modules/@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2", "sofia.woff2"); c("node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2", "sofia-stretta.woff2"); c("public/base.pmtiles", "base.pmtiles.bin");
// icona del sito e immagine per i link condivisi (le disegna pipeline/immagini_sito.mjs)
c("public/favicon.ico", "favicon.ico"); c("public/favicon.svg", "favicon.svg"); c("public/social.png", "social.png");
c("../public/dati", "dati");

// Titoli, sintesi e schede vengono dagli stessi dati e dalle stesse funzioni della pagina viva (src/pagina.js):
// così il numero di stazioni e tutte le altre cifre scritte nei file coincidono con quelle che si vedono.
const accesso = pages && existsSync("accesso.json") ? JSON.parse(readFileSync("accesso.json", "utf8")) : null;
const aperto = pages && (!accesso || process.argv[4] === "aperto");
const maps = process.env.CHIAVE_MAPS || "";   // chiave di Google per Street View nelle schede (Maps Embed API): finisce nella pagina, quindi va limitata a questa API e al dominio del sito
const sito = pages ? { base: "/", ...(maps ? { maps } : {}), ...(accesso && !aperto ? { sale: accesso.sale, impronta: accesso.impronta } : {}) } : null;
if (pages) globalThis.SITO = { base: "/" };   // pagina.js lo legge per scrivere gli indirizzi come percorsi
const { metti } = await import("./src/dati.js"), { App, NOME, titolo, sintesi, percorso } = await import("./src/pagina.js"), { html } = await import("./src/h.js"), { renderToString } = await import("preact-render-to-string");
const rete = JSON.parse(readFileSync("../public/dati/rete.json", "utf8")), quartieri = JSON.parse(readFileSync("../public/dati/quartieri.json", "utf8")); metti(rete, quartieri);
const ROM = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Elenco delle stazioni da scaricare (collegato da "Dati e metodo"), con licenza CC BY 4.0.
// La strada più vicina a ogni stazione non c'è: quei nomi vengono da OpenStreetMap, che ha un'altra licenza (ODbL, con obbligo
// di ridistribuire alle stesse condizioni). Senza quella colonna il file contiene solo scelte della proposta, nomi di luoghi
// e conteggi ricavati dal censimento ISTAT (CC BY 4.0), e può avere la licenza più semplice.
const zona = new Map(quartieri.map((q) => [q.id, q.n])), cella = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
const PUNTO = { e: "trovato sulle foto aeree", c: "da confermare sul posto", i: "indicativo" };
writeFileSync(out + "/dati/stazioni.csv", "\ufeff" + [["numero", "nome", "zona", "municipio", "fase", "longitudine", "latitudine", `residenti_entro_${rete.raggio}_m`, "stalli", "punto"],
  ...rete.stazioni.map((s) => [s.i, s.n, zona.get(s.q), ROM[s.m], s.f, s.x, s.y, s.r, s.sl ?? "", PUNTO[s.pt] || "indicativo"])].map((r) => r.map(cella).join(",")).join("\r\n") + "\r\n");

const modello = readFileSync("index.html", "utf8");
const componi = ({ t, d, testa, corpo }) => modello.replace("{TITOLO}", esc(t)).replace("{SINTESI}", esc(d)).replace("{TESTA}", testa).replace("{CORPO}", corpo);
const ATTESA = '<p style="padding:24px">Roma in bici. Carico la mappa…</p>';

if (!pages) {
  // anteprima privata: una pagina sola, con la descrizione che serve alla ricerca tra gli artifact
  const cerca = `Mappa interattiva di una proposta di bike sharing pubblico a stazioni per Roma: ${rete.citta.st[2].toLocaleString("it-IT", { useGrouping: "always" })} stazioni in tre fasi. Si cerca una zona o una strada, si sceglie un municipio o si esplora la mappa; ogni stazione, quartiere e municipio ha la sua scheda con fase, residenti entro 300 metri, metro, treni e bus vicini. Proposta di Giovanni Forti, non un piano del Comune.`;
  writeFileSync(out + "/index.html", componi({ t: titolo(null), d: sintesi(null), testa: `<meta name="claude:search" content="${esc(cerca)}">`, corpo: ATTESA }));
} else {
  const DOMINIO = "https://romainbici.it", PERSONA = "https://giovanniforti.it/chi-sono.html";
  // Licenza con cui si può riusare l'elenco delle stazioni (dati/stazioni.csv). Giovanni, 27/12/2026: "Una licenza aperta in cui
  // si cita fonte e autore va bene". CC BY 4.0 vale per quel file, che per questo non contiene i nomi delle strade (vedi sotto).
  const LICENZA_DATI = "https://creativecommons.org/licenses/by/4.0/";
  const Segnaposto = () => html`<div class="mappa attesa-mappa"></div>`;   // la scritta "Carico la mappa…" la mette il foglio di stile: non è testo della pagina
  const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
  const persona = { "@type": "Person", "@id": PERSONA + "#persona", name: "Giovanni Forti", jobTitle: "Consigliere del Municipio XV di Roma", url: PERSONA };
  const LD = {
    "": ld({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite", name: NOME, url: DOMINIO + "/", inLanguage: "it", author: { "@id": persona["@id"] } }, persona] }),
    "metodo/": ld({ "@context": "https://schema.org", "@type": "Dataset", name: "Stazioni della proposta di bike sharing pubblico per Roma",
      description: `Posizione, fase di realizzazione e residenti entro ${rete.raggio} metri delle stazioni di bici pubbliche proposte da Giovanni Forti per Roma.`,
      url: DOMINIO + "/metodo/", inLanguage: "it", spatialCoverage: "Roma, Italia", dateModified: rete.data, ...(LICENZA_DATI ? { license: LICENZA_DATI } : {}),
      creator: { "@type": "Person", "@id": persona["@id"], name: "Giovanni Forti" }, distribution: { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: DOMINIO + "/dati/stazioni.csv" } }),
  };
  const mappaSito = [];
  /** Scrive la pagina di una scheda. indicizza: va proposta ai motori di ricerca (solo a sito aperto). */
  function scrivi(r, indicizza) {
    const p = percorso(r), url = `${DOMINIO}/${p}`, t = titolo(r), d = sintesi(r), breve = t.replace(` | ${NOME}`, "");
    const robots = !aperto ? "noindex,nofollow" : indicizza ? "max-snippet:-1, max-image-preview:large" : "noindex";
    const testa = `<base href="/"><meta name="robots" content="${robots}"><link rel="canonical" href="${url}">`
      + `<meta property="og:type" content="website"><meta property="og:locale" content="it_IT"><meta property="og:site_name" content="${NOME}"><meta property="og:title" content="${esc(breve)}"><meta property="og:description" content="${esc(d)}"><meta property="og:url" content="${url}">`
      + `<meta property="og:image" content="${DOMINIO}/social.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Roma in bici: immagina una bici sotto casa. Sullo sfondo i punti delle stazioni proposte disegnano la città."><meta name="twitter:card" content="summary_large_image">`
      + `<script>window.SITO=${JSON.stringify(sito).replace(/</g, "\\u003c")}</script>${LD[p] || ""}`;
    // a sito chiuso il testo resta fuori dal file: comparirebbe per un attimo prima della schermata con la password
    const corpo = aperto ? renderToString(html`<${App} Mappa=${Segnaposto} parte=${r} statico/>`) : ATTESA;
    mkdirSync(out + "/" + p, { recursive: true }); writeFileSync(`${out}/${p}index.html`, componi({ t, d, testa, corpo }));
    if (aperto && indicizza) mappaSito.push(url);
  }
  scrivi(null, true); scrivi({ t: "prop" }, true); scrivi({ t: "met" }, true);
  for (let m = 1; m <= 15; m++) scrivi({ t: "mun", id: m }, true);
  // le zone con almeno una stazione hanno un contenuto loro; le altre e le singole stazioni si somigliano troppo: esistono, per essere condivise, ma non si propongono ai motori
  for (const q of quartieri) scrivi({ t: "q", id: q.id }, q.st.length > 0);
  for (const s of rete.stazioni) scrivi({ t: "st", id: s.i }, false);
  // Strade, vecchi indirizzi con il numero (/zona/12, /stazione/12) e indirizzi sbagliati passano da 404.html, che carica la stessa pagina:
  // il server risponde 404, la pagina apre la scheda se la trova.
  writeFileSync(out + "/404.html", componi({ t: NOME, d: sintesi(null), testa: `<base href="/"><meta name="robots" content="${aperto ? "noindex" : "noindex,nofollow"}"><script>window.SITO=${JSON.stringify(sito).replace(/</g, "\\u003c")}</script>`,
    corpo: ATTESA + (aperto ? '<noscript><p style="padding:0 24px">Questa pagina non c\'è. <a href="/">Vai alla mappa di Roma in bici</a></p></noscript>' : "") }));
  if (aperto) {
    writeFileSync(out + "/robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${DOMINIO}/sitemap.xml\n`);
    // lastmod è la data dei dati (rete.json): cambia solo quando cambia la rete, non a ogni pubblicazione
    writeFileSync(out + "/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${mappaSito.map((u) => `<url><loc>${u}</loc><lastmod>${rete.data}</lastmod></url>`).join("\n")}\n</urlset>\n`);
  }
  writeFileSync(out + "/.nojekyll", "");
  console.log(`sito ${aperto ? "APERTO" : "chiuso dalla password"}: ${1 + 2 + 15 + quartieri.length + rete.stazioni.length} pagine${aperto ? `, ${mappaSito.length} nella mappa del sito` : ""}`);
}
