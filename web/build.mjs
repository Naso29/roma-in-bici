// node build.mjs [cartella] [pages]
// Senza "pages": pagina con percorsi relativi, per l'anteprima. Con "pages": sito vero su dominio proprio,
// con indirizzi diretti (/municipio/15, /proposta) e, se esiste accesso.json, schermata con password.
// Impianto copiato dal sito gemello "Roma con i mezzi" (Naso29/bus-roma).
import { build } from "esbuild"; import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const out = process.argv[2] || "../dist", pages = process.argv[3] === "pages"; mkdirSync(out, { recursive: true });
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/app.js", logLevel: "warning" });
await build({ entryPoints: ["node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/maplibre-worker.js", logLevel: "warning" });
const c = (a, b) => cpSync(a, out + "/" + b, { recursive: true });
c("src/stile.css", "stile.css"); c("node_modules/maplibre-gl/dist/maplibre-gl.css", "maplibre-gl.css"); c("node_modules/@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2", "sofia.woff2"); c("node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2", "sofia-stretta.woff2"); c("public/base.pmtiles", "base.pmtiles.bin");
c("../public/dati", "dati");
// il numero di stazioni nei testi della pagina viene dai dati
const rete = JSON.parse(readFileSync("../public/dati/rete.json", "utf8")), quante = rete.citta.st[2].toLocaleString("it-IT", { useGrouping: "always" });
const modello = readFileSync("index.html", "utf8").replaceAll("{STAZIONI}", quante); writeFileSync(out + "/index.html", modello);

if (pages) {
  const accesso = existsSync("accesso.json") ? JSON.parse(readFileSync("accesso.json", "utf8")) : null;
  // chiave di Google per mostrare Street View nelle schede (Maps Embed API): finisce nella pagina, quindi va limitata a questa API e al dominio del sito
  const maps = process.env.CHIAVE_MAPS || "";
  const sito = { base: "/", ...(maps ? { maps } : {}), ...(accesso ? { sale: accesso.sale, impronta: accesso.impronta } : {}) };
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const base = modello, NOME = "Roma in bici";
  // finché c'è la password il sito è un'anteprima: i motori di ricerca non devono mostrarlo
  const testa = `<base href="/">${accesso ? '<meta name="robots" content="noindex,nofollow">' : ""}<script>window.SITO=${JSON.stringify(sito)}</script>`;
  const pagina = (titolo) => base.replace(/<title>[^<]*<\/title>/, `<title>${esc(titolo)}</title><meta property="og:title" content="${esc(titolo)}">${testa}`);
  const scrivi = (percorso, titolo) => { mkdirSync(`${out}/${percorso}`, { recursive: true }); writeFileSync(`${out}/${percorso}/index.html`, pagina(titolo)); };
  const generale = base.match(/<title>([^<]*)<\/title>/)[1];
  // zone, strade e stazioni passano da 404.html, che carica la stessa pagina
  writeFileSync(out + "/index.html", pagina(generale)); writeFileSync(out + "/404.html", pagina(generale));
  const ROM = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
  scrivi("proposta", `La proposta: ${quante} stazioni in tre fasi | ${NOME}`);
  ROM.forEach((r, i) => scrivi(`municipio/${i + 1}`, `Municipio ${r}: le stazioni proposte | ${NOME}`));
  writeFileSync(out + "/.nojekyll", "");
}
