// Controllo dei testi nei riquadri. Passa le pagine di prove/rotte.json a ogni larghezza e segnala i testi che escono
// dal loro riquadro, vengono tagliati, coperti o si sovrappongono, comprese le caselle di ricerca e i menu.
//   python3 prove/rotte.py                                        (riscrive rotte.json con i nomi più lunghi dei dati di oggi)
//   node prove/giro.mjs http://localhost:8765/ 320,360,390,1280   (larghezze; "360x560" fissa anche l'altezza)
// Terzo argomento, anche più parole unite: barre (barre di scorrimento sempre visibili, come su Windows), grande (caratteri
// del 30% più grandi, come sui telefoni con il testo ingrandito), vero (sito costruito con "pages": salta la schermata
// con la password), guasto (rompe apposta tre riquadri: serve a vedere che il controllo li trova).
// Serve Playwright con Chromium; se non è tra i pacchetti del progetto, PLAYWRIGHT_DA dice dove cercarlo.
import { createRequire } from "node:module"; import { readFileSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(process.env.PLAYWRIGHT_DA || "/opt/node-tools/")("playwright");
const [,, base, larghezze, opz = ""] = process.argv; const barre = opz.includes("barre"), grande = opz.includes("grande");
const rotte = JSON.parse(readFileSync(new URL("./rotte.json", import.meta.url)));
const controlla = (primo) => {
  const esce = [], visto = new Set();
  const vis = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; } return true; };
  const nome = (el) => el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().replace(/\s+/g, ".") : "");
  const via = (el) => { const p = []; for (let e = el, k = 0; e && e !== document.body && k < 4; e = e.parentElement, k++) p.unshift(nome(e)); return p.join(" > "); };
  const segna = (tipo, el, testo, quanto) => { const k = tipo + "|" + via(el) + "|" + testo.slice(0, 40); if (visto.has(k)) return; visto.add(k); esce.push({ tipo, dove: via(el), testo: testo.trim().replace(/\s+/g, " ").slice(0, 70), quanto }); };
  const fuoriMappa = (el) => !el.closest(".maplibregl-map, svg, select, option");
  // 1. riquadri che tagliano o fanno scorrere di lato il loro contenuto
  if (primo) for (const el of document.querySelectorAll("body *")) {
    if (!fuoriMappa(el) || !vis(el)) continue; const s = getComputedStyle(el), r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const dx = el.scrollWidth - el.clientWidth, dy = el.scrollHeight - el.clientHeight;
    if (dx > 1 && s.overflowX !== "visible") segna(s.overflowX === "auto" || s.overflowX === "scroll" ? "scorre di lato" : "tagliato di lato", el, el.innerText || "", dx);
    if (dy > 1 && (s.overflowY === "hidden" || s.overflowY === "clip")) segna("tagliato in altezza", el, el.innerText || "", dy);
  }
  if (primo) { const tela = document.createElement("canvas").getContext("2d");
    for (const el of document.querySelectorAll("input[placeholder], select")) { if (!vis(el)) continue; const s = getComputedStyle(el); const testo = el.tagName === "SELECT" ? [...el.options].map((o) => o.textContent).sort((x, y) => y.length - x.length)[0] : el.placeholder;
      tela.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; const largo = tela.measureText(testo).width * (1 + (parseFloat(s.letterSpacing) || 0) / parseFloat(s.fontSize)), spazio = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (el.tagName === "SELECT" ? 22 : 0);
      if (largo > spazio + 1) segna("testo più largo della casella", el, testo, Math.round(largo - spazio));
      if (parseFloat(s.fontSize) * 1.15 > el.clientHeight) segna("testo più alto della casella", el, testo, Math.round(parseFloat(s.fontSize) * 1.15 - el.clientHeight)); } }
  // 2. ogni riga di testo deve stare dentro i riquadri che la contengono e dentro lo schermo
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), righe = [];
  for (let n; (n = tw.nextNode());) {
    if (!n.textContent.trim()) continue; const pa = n.parentElement; if (!pa || !fuoriMappa(pa) || !vis(pa)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const r of rg.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue; righe.push({ r, pa, t: n.textContent });
      let scorreX = false, scorreY = false;
      for (let a = pa; a && a !== document.documentElement; a = a.parentElement) {
        const s = getComputedStyle(a), b = a.getBoundingClientRect();
        const scatola = s.overflowX !== "visible" || s.overflowY !== "visible" || parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderBottomWidth) > 0 || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") || s.backgroundImage !== "none";
        if (scatola && s.display !== "inline") {
          const ox = Math.max(b.left - r.left, r.right - b.right), oy = Math.max(b.top - r.top, r.bottom - b.bottom);
          if (!scorreX && ox > 1.5) segna("esce di lato da " + nome(a), pa, n.textContent, Math.round(ox));
          if (!scorreY && oy > 1.5 && !/auto|scroll/.test(s.overflowY)) segna("esce in altezza da " + nome(a), pa, n.textContent, Math.round(oy));
        }
        if (/auto|scroll/.test(s.overflowX)) scorreX = true; if (/auto|scroll/.test(s.overflowY)) scorreY = true;
        if (s.position === "fixed") break;
      }
      if (!scorreX && (r.left < -1 || r.right > document.documentElement.clientWidth + 1)) segna("fuori dallo schermo", pa, n.textContent, Math.round(Math.max(-r.left, r.right - document.documentElement.clientWidth)));
    }
  }
  // 3. righe di testo che si sovrappongono tra loro
  if (primo) for (let i = 0; i < righe.length; i++) for (let j = i + 1; j < righe.length; j++) {
    const a = righe[i], b = righe[j]; if (a.pa === b.pa || a.pa.contains(b.pa) || b.pa.contains(a.pa)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 3 && h > 4) {
      // sovrapposizione vera solo se stanno nello stesso strato: una scheda sopra la mappa non conta
      const strato = (e) => e.closest(".lista, .dialogo, .scheda, .insegna, .velo") || document.body; if (strato(a.pa) !== strato(b.pa)) continue;
      const fisso = (e) => { for (; e && e.nodeType === 1; e = e.parentElement) if (/sticky|fixed/.test(getComputedStyle(e).position)) return e; return null; }; if (fisso(a.pa) !== fisso(b.pa)) continue;
      segna("sovrapposto a «" + b.t.trim().slice(0, 30) + "»", a.pa, a.t, Math.round(w) + "x" + Math.round(h));
    }
  }
  // 4. ogni riga che sta nello schermo deve vedersi davvero: non coperta da altro, non tagliata da un bordo obliquo
  const W = document.documentElement.clientWidth, H = innerHeight;
  for (const { r, pa, t } of righe) {
    if (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H) continue; if (getComputedStyle(pa).pointerEvents === "none") continue;
    let dentro = true; for (let a = pa; a && a !== document.documentElement; a = a.parentElement) { const s = getComputedStyle(a); if (s.overflowY !== "visible" || s.overflowX !== "visible") { const b = a.getBoundingClientRect(); if (r.top < b.top || r.bottom > b.bottom || r.left < b.left || r.right > b.right) { dentro = false; break; } } } if (!dentro) continue;
    const y = (r.top + r.bottom) / 2;
    for (const x of [r.left + 1.5, (r.left + r.right) / 2, r.right - 1.5]) { const e = document.elementFromPoint(x, y); if (!e || e === pa || pa.contains(e) || e.contains(pa)) continue; const sopra = e.closest(".lista, .velo"); if (sopra && !sopra.contains(pa)) continue; segna("coperto o tagliato da " + nome(e), pa, t, Math.round(x - r.left) + " di " + Math.round(r.width)); break; }
  }
  return esce;
};
const ingrandisci = () => { for (const el of document.querySelectorAll("[data-g]")) { el.style.fontSize = ""; delete el.dataset.g; } const v = []; for (const el of document.querySelectorAll("body *")) { if (el.dataset.g || el.closest(".maplibregl-map, svg")) continue; v.push([el, parseFloat(getComputedStyle(el).fontSize)]); } for (const [el, f] of v) { el.style.fontSize = (f * 1.3).toFixed(1) + "px"; el.dataset.g = 1; } };
const scorri = () => { const ok = (e) => e && e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.getBoundingClientRect().height > 0; const c = [".dialogo.largo", ".dialogo", ".velo", ".scheda", ".insegna"].map((s) => [...document.querySelectorAll(s)].pop()).find(ok) || document.scrollingElement; const prima = c.scrollTop; c.scrollTop += Math.round(Math.min(c.clientHeight, innerHeight) * 0.7); return c.scrollTop === prima; };
const inCima = () => { for (const e of [...document.querySelectorAll(".dialogo, .velo, .scheda, .insegna"), document.scrollingElement]) e.scrollTop = 0; };
const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const esito = [];
for (const wh of larghezze.split(",")) { const [w, alto] = wh.split("x").map(Number);
  const p = await b.newPage({ viewport: { width: w, height: alto || (w < 700 ? 740 : 820) } });
  if (opz.includes("vero")) await p.addInitScript((i) => { try { localStorage.setItem("rib-accesso", i); } catch {} }, JSON.parse(readFileSync(new URL("../web/accesso.json", import.meta.url), "utf8")).impronta);
  if (opz.includes("guasto")) await p.addInitScript(() => addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ".bot.grande{width:90px;height:30px;overflow:hidden;white-space:nowrap}.fasce{width:140%!important}.banda small{margin-right:-60px}"; document.head.append(s); }));
  if (barre) await p.addInitScript(() => addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "::-webkit-scrollbar{width:17px;height:17px;background:#eee}::-webkit-scrollbar-thumb{background:#999}"; document.head.append(s); }));
  await p.goto(base, { waitUntil: "networkidle" }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1500);
  const passo = async (stato) => { if (grande) { await p.evaluate(ingrandisci); await p.waitForTimeout(60); }
    for (let k = 0, primo = true; k < 16; k++, primo = false) { const e = await p.evaluate(controlla, primo); for (const x of e) esito.push({ w: wh, stato, ...x }); if (await p.evaluate(scorri)) break; await p.waitForTimeout(40); }
    await p.evaluate(inCima); };
  await passo("apertura");
  // ricerca nell'apertura: risultati lunghi e nessun risultato
  for (const q of ["via", "caduti", "circonvallazione", "zzzz"]) { const c = p.locator("#cerca-intro"); if (await c.count()) { await c.fill(q); await p.waitForTimeout(350); await passo("apertura, cerco " + q); await c.fill(""); } }
  await p.locator("button", { hasText: "Esplora la mappa" }).click(); await p.waitForTimeout(600); await passo("mappa");
  const leg = p.locator("button.apri"); if (await leg.count()) { await leg.click(); await p.waitForTimeout(300); await passo("mappa, legenda aperta"); }
  for (const q of ["via", "caduti", "zzzz"]) { const c = p.locator("#cerca-mappa"); if (await c.isVisible()) { await c.fill(q); await p.waitForTimeout(350); await passo("mappa, cerco " + q); await c.fill(""); } }
  await p.locator("button.testo", { hasText: "Dati e metodo" }).first().click(); await p.waitForTimeout(400); await passo("dati e metodo");
  await p.keyboard.press("Escape"); await p.waitForTimeout(200); const x = p.locator(".dialogo button", { hasText: /chiudi|×/i }); if (await x.count()) await x.first().click();
  for (const r of rotte.slice(1)) { await p.evaluate((h) => { location.hash = h; }, r); await p.waitForTimeout(350); await passo(decodeURIComponent(r)); }
  await p.close(); console.error("fatta la larghezza", wh);
}
await b.close();
writeFileSync(new URL(`./esito-${larghezze.replace(/,/g, "_")}${opz ? "-" + opz : ""}.json`, import.meta.url), JSON.stringify(esito, null, 1));
const gruppi = new Map(); for (const e of esito) { const k = e.tipo.replace(/«.*»/, "«…»") + " | " + e.dove; const g = gruppi.get(k) || { n: 0, w: new Set(), es: e }; g.n++; g.w.add(e.w); gruppi.set(k, g); }
for (const [k, g] of [...gruppi].sort((a, b) => b[1].n - a[1].n)) console.log(g.n, "x", k, "| larghezze", [...g.w].join(","), "| es.", g.es.stato, "«" + g.es.testo + "»", g.es.quanto);
console.log("totale segnalazioni", esito.length);
