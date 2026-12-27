// node prove/controlli_seo.mjs <indirizzo del sito di prova> [quante pagine confrontare, 60]
// I controlli del piano per i motori di ricerca, sul sito APERTO costruito in locale:
//   cd web && node build.mjs /tmp/sito pages aperto     (poi un server che risponda 404 con 404.html agli indirizzi che non esistono)
// 1. ogni pagina della mappa del sito risponde 200, ha l'indirizzo canonico uguale al proprio, un titolo e una sintesi solo suoi, niente "noindex";
// 2. i dati per i motori (JSON-LD) si leggono e non hanno segnaposto tra parentesi quadre;
// 3. stazioni e zone senza stazioni rispondono 200 con "noindex"; un indirizzo inventato risponde 404;
// 4. senza JavaScript il testo della scheda c'è, con un solo titolo e link veri; con JavaScript è lo stesso testo, non raddoppiato, e la mappa si disegna.
import { createRequire } from "node:module";
const base = (process.argv[2] || "http://127.0.0.1:8766").replace(/\/$/, ""), QUANTE = +(process.argv[3] || 60), DOMINIO = "https://romainbici.it";
const { chromium } = createRequire(process.env.PLAYWRIGHT_DA || "/opt/node-tools/")("playwright");
const guai = [], guaio = (...a) => { guai.push(a.join(" ")); console.log("NO:", ...a); };
const prendi = async (u) => { const r = await fetch(u, { redirect: "manual" }); return { stato: r.status, testo: await r.text() }; };
const tag = (t, re) => (t.match(re) || [])[1];

const mappa = await prendi(base + "/sitemap.xml"); if (mappa.stato !== 200) guaio("sitemap.xml", mappa.stato);
const urls = [...mappa.testo.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]); console.log("pagine nella mappa del sito:", urls.length);
const robots = await prendi(base + "/robots.txt"); if (robots.stato !== 200 || !robots.testo.includes(`Sitemap: ${DOMINIO}/sitemap.xml`) || /Disallow: *\S/.test(robots.testo)) guaio("robots.txt", robots.stato);
const titoli = new Map(), sintesi = new Map();
for (const u of urls) {
  const p = u.replace(DOMINIO, ""), r = await prendi(base + p);
  if (r.stato !== 200) { guaio(p, "risponde", r.stato); continue; }
  const can = tag(r.testo, /<link rel="canonical" href="([^"]+)"/), t = tag(r.testo, /<title>([^<]*)<\/title>/), d = tag(r.testo, /<meta name="description" content="([^"]*)"/), rb = tag(r.testo, /<meta name="robots" content="([^"]*)"/) || "";
  if (can !== u) guaio(p, "canonico", can); if (!u.endsWith("/")) guaio(p, "senza barra finale");
  if (/noindex/.test(rb)) guaio(p, "ha noindex"); if (!/max-snippet:-1/.test(rb)) guaio(p, "robots:", rb);
  if (!t || titoli.has(t)) guaio(p, "titolo mancante o doppio:", t, titoli.get(t) || ""); titoli.set(t, p);
  if (!d || sintesi.has(d)) guaio(p, "sintesi mancante o doppia:", sintesi.get(d) || ""); sintesi.set(d, p);
  for (const k of ["og:type", "og:locale", "og:site_name", "og:title", "og:description", "og:url", "og:image"]) if (!r.testo.includes(`<meta property="${k}" content="`)) guaio(p, "manca", k);
  if (tag(r.testo, /<meta property="og:url" content="([^"]+)"/) !== u) guaio(p, "og:url diverso");
  if (/claude:search/.test(r.testo)) guaio(p, "ha ancora claude:search");
  if ((r.testo.match(/<h1[ >]/g) || []).length !== 1) guaio(p, "titoli h1:", (r.testo.match(/<h1[ >]/g) || []).length);
  for (const m of r.testo.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { guaio(p, "JSON-LD non valido"); } if (/\[[^\]"]*\]/.test(m[1].replace(/"@graph":\[/, ""))) guaio(p, "JSON-LD con segnaposto"); }
}
const casa = await prendi(base + "/"), met = await prendi(base + "/metodo/");
if (!/"@type":"WebSite"/.test(casa.testo) || !/"@type":"Person"/.test(casa.testo)) guaio("home senza WebSite e Person"); if (!/"@type":"Dataset"/.test(met.testo)) guaio("metodo senza Dataset");
for (const f of ["/favicon.ico", "/social.png", "/dati/stazioni.csv"]) { const r = await fetch(base + f); if (r.status !== 200) guaio(f, r.status); }
// pagine che esistono ma non si propongono ai motori: le stazioni e le zone senza stazioni
const vuota = `/zona/${(await (await fetch(base + "/dati/quartieri.json")).json()).find((q) => !q.st.length).s}/`;
const stazioni = (await (await fetch(base + "/dati/rete.json")).json()).stazioni, st1 = `/stazione/${stazioni[0].s}/`, st2 = `/stazione/${stazioni.at(-1).s}/`;
for (const p of [st1, st2, vuota]) { const r = await prendi(base + p); if (r.stato !== 200 || !/<meta name="robots" content="noindex"/.test(r.testo)) guaio(p, "doveva rispondere 200 con noindex:", r.stato); }
for (const p of ["/questa-pagina-non-esiste/", "/zona/nessuna/", "/zona/1", "/stazione/1/"]) { const r = await prendi(base + p); if (r.stato !== 404) guaio(p, "doveva rispondere 404:", r.stato); }

// testo fisso e pagina viva a confronto
const br = await chromium.launch(), senza = await br.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } }), con = await br.newContext({ viewport: { width: 1280, height: 800 } });
const p1 = await senza.newPage(), p2 = await con.newPage(); p2.on("pageerror", (e) => guaio("errore nella pagina:", e.message));
const passo = Math.max(1, Math.floor(urls.length / QUANTE)), scelte = [...new Set([...urls.slice(0, 18), ...urls.filter((_, i) => i % passo === 0), DOMINIO + st1, DOMINIO + st2, DOMINIO + vuota])];
const pulito = (t) => (t || "").replace(/\s+/g, " ").trim(), parte = (pg, sel) => pg.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
let uguali = 0;
for (const u of scelte) {
  const p = u.replace(DOMINIO, ""), sel = p === "/" ? ".dialogo.tema" : p === "/metodo/" ? ".dialogo.largo" : ".scheda";
  await p1.goto(base + p); const fisso = pulito(await parte(p1, sel)), link = await p1.evaluate(() => document.querySelectorAll("a[href^='/']").length);
  await p2.goto(base + p); await p2.waitForSelector(".maplibregl-canvas", { timeout: 20000 }).catch(() => guaio(p, "la mappa non si disegna"));
  const vivo = pulito(await parte(p2, sel)), n = await p2.evaluate((s) => [document.querySelectorAll(".pagina").length, document.querySelectorAll("h1").length, document.querySelectorAll(s).length], sel);
  if (!fisso || fisso.length < 150) guaio(p, "senza JavaScript il testo manca"); if (!link) guaio(p, "senza JavaScript non ci sono link interni");
  // senza JavaScript la home ha un paragrafo in più (dentro noscript): la parte comune deve coincidere
  if (!(p === "/" ? fisso.startsWith(vivo) : fisso === vivo)) { guaio(p, "testo fisso diverso dalla pagina viva"); const i = [...fisso].findIndex((c, k) => c !== vivo[k]); console.log("   fisso:", fisso.slice(Math.max(0, i - 60), i + 80), "\n   vivo: ", vivo.slice(Math.max(0, i - 60), i + 80)); } else uguali++;
  if (n[0] !== 1 || n[1] !== 1 || n[2] !== 1) guaio(p, "con JavaScript il contenuto è doppio o manca:", n.join("/"));
  const t = await p2.title(), atteso = (await prendi(base + p)).testo.match(/<title>([^<]*)<\/title>/)[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"'); if (t !== atteso) guaio(p, "titolo della linguetta diverso:", t);
}
await br.close();
console.log(`pagine confrontate con e senza JavaScript: ${scelte.length}, uguali ${uguali}`);
console.log(guai.length ? `\n${guai.length} cose da sistemare` : "\ntutto a posto"); process.exit(guai.length ? 1 : 0);
