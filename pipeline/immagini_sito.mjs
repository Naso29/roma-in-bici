// node pipeline/immagini_sito.mjs
// Disegna l'icona del sito (web/public/favicon.svg e favicon.ico) e l'immagine che accompagna i link condivisi
// (web/public/social.png, 1200 x 630): fascia rossa, verde dell'apertura, e i punti delle stazioni proposte che
// disegnano la città. Niente numeri nell'immagine, così non invecchia; va rifatta solo se la rete cambia molto.
// Serve Playwright (variabile PLAYWRIGHT_DA se non è in /opt/node-tools/). Il sito non la lancia da solo.
import { createRequire } from "node:module"; import { readFileSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path";
const qui = path.dirname(fileURLToPath(import.meta.url)), web = path.join(qui, "../web"), { chromium } = createRequire(process.env.PLAYWRIGHT_DA || "/opt/node-tools/")("playwright");
const rete = JSON.parse(readFileSync(path.join(qui, "../public/dati/rete.json"), "utf8"));
const b64 = (f) => readFileSync(path.join(web, "node_modules/@fontsource-variable", f)).toString("base64");

// icona: il segno di una stazione sulla mappa (pallino verde bordato) sul rosso del sito
const icona = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8a1538"/><circle cx="32" cy="32" r="17" fill="#6fcf5a" stroke="#fff" stroke-width="6"/></svg>`;
writeFileSync(path.join(web, "public/favicon.svg"), icona + "\n");

// i punti delle stazioni: prima la fase 3, sopra la 1
const L = 470, M = 26, k = Math.cos((41.9 * Math.PI) / 180), xs = rete.stazioni.map((s) => s.x * k), ys = rete.stazioni.map((s) => s.y);
const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sc = Math.min((L - 2 * M) / (x1 - x0), (L - 2 * M) / (y1 - y0));
const ox = (L - (x1 - x0) * sc) / 2, oy = (L - (y1 - y0) * sc) / 2, COL = { 1: ["#0f5c2e", "#0f5c2e"], 2: ["#6fcf5a", "#0f5c2e"], 3: ["#fff", "#0f5c2e"] };
const punti = [3, 2, 1].flatMap((f) => rete.stazioni.filter((s) => s.f === f).map((s) => `<circle cx="${(ox + (s.x * k - x0) * sc).toFixed(1)}" cy="${(L - oy - (s.y - y0) * sc).toFixed(1)}" r="${f === 1 ? 3.4 : 3}" fill="${COL[f][0]}" stroke="${COL[f][1]}" stroke-width="1"/>`)).join("");
const pagina = `<!DOCTYPE html><meta charset="utf-8"><style>
@font-face{font-family:S;src:url(data:font/woff2;base64,${b64("sofia-sans/files/sofia-sans-latin-wght-normal.woff2")});font-weight:1 1000}
@font-face{font-family:T;src:url(data:font/woff2;base64,${b64("sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2")});font-weight:1 1000}
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;background:#6fcf5a;color:#111;font:500 30px/1.25 S;position:relative;overflow:hidden}
.banda{position:absolute;left:0;top:0;width:560px;background:#8a1538;color:#fff;padding:26px 70px 26px 56px;clip-path:polygon(0 0,100% 0,calc(100% - 44px) 100%,0 100%)}
.banda b{display:block;font:750 64px/1 T}.banda small{display:block;font-size:25px;margin-top:8px}
h1{position:absolute;left:56px;top:238px;width:600px;font:750 112px/.98 T}
p{position:absolute;left:56px;top:500px;width:610px;font-size:30px;line-height:1.2;white-space:nowrap}
svg{position:absolute;right:50px;top:80px;width:${L}px;height:${L}px;background:#fff;border:3px solid #111}
</style><div class="banda"><b>Roma in bici</b><small>Giovanni Forti - Una città delle persone</small></div><h1>Immagina una bici sotto casa</h1><p>Una proposta di bike sharing pubblico per Roma</p>
<svg viewBox="0 0 ${L} ${L}">${punti}</svg>`;
const br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await pg.setContent(pagina); await pg.evaluate(() => document.fonts.ready); await pg.screenshot({ path: path.join(web, "public/social.png") });
// favicon.ico: un PNG da 48 pixel dentro il contenitore .ico (i browser di oggi lo leggono così)
await pg.setViewportSize({ width: 48, height: 48 }); await pg.setContent(`<style>*{margin:0}svg{display:block;width:48px;height:48px}</style>${icona}`);
const png = await pg.screenshot({ clip: { x: 0, y: 0, width: 48, height: 48 } }); await br.close();
const testa = Buffer.alloc(22); testa.writeUInt16LE(0, 0); testa.writeUInt16LE(1, 2); testa.writeUInt16LE(1, 4); testa[6] = 48; testa[7] = 48; testa.writeUInt16LE(1, 10); testa.writeUInt16LE(32, 12); testa.writeUInt32LE(png.length, 14); testa.writeUInt32LE(22, 18);
writeFileSync(path.join(web, "public/favicon.ico"), Buffer.concat([testa, png]));
console.log("scritti favicon.svg, favicon.ico, social.png in web/public");
