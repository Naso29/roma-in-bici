// Avvio della pagina viva: carica i dati, disegna la mappa e le schede (pagina.js) al posto del testo fisso scritto da build.mjs.
import { html, render } from "./h.js";
import { avvia } from "./dati.js";
import { Mappa } from "./mappa.js";
import { App } from "./pagina.js";
import { Porta, aperta } from "./porta.js";

const SITO = globalThis.SITO || null, app = document.getElementById("app");
// Se i dati non arrivano, il testo fisso della pagina resta dov'è e in cima compare un avviso.
function avviso() {
  const fisso = app.querySelector(".pagina"), p = document.createElement("p"); p.setAttribute("role", "alert");
  p.textContent = fisso ? "Non riesco a caricare la mappa. Ricarica la pagina tra poco: intanto qui sotto si legge il testo." : "Non riesco a caricare i dati. Ricarica la pagina tra poco.";
  if (fisso) { p.className = "avviso-dati"; fisso.querySelectorAll(".attesa-mappa").forEach((x) => x.classList.remove("attesa-mappa")); app.prepend(p); } else { app.textContent = ""; p.style.padding = "24px"; app.append(p); }
}
const entra = () => avvia().then(() => (app.textContent = "", render(html`<${App} Mappa=${Mappa}/>`, app))).catch((e) => { console.error(e); avviso(); });
if (SITO?.impronta && !aperta(SITO)) { app.textContent = ""; render(html`<${Porta} sito=${SITO} entra=${() => { render(null, app); app.textContent = "Carico la mappa…"; entra(); }}/>`, app); } else entra();
