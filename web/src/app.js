// Roma in bici: una proposta di bici pubbliche a stazioni, da esplorare sulla mappa.
// Impianto della pagina (mappa unica, riquadro d'ingresso, schede) copiato dal sito gemello "Roma con i mezzi".
import { html, render, useState, useEffect, useRef, useMemo } from "./h.js";
import { rif, avvia, ROM, FASI, fmt, pc, metri, norm, tipoZona } from "./dati.js";
import { Mappa } from "./mappa.js";
import { Porta, aperta } from "./porta.js";

const FIRMA = "Giovanni Forti - Una città delle persone", BUS = "https://romaconimezzi.it", CAMPAGNA = "https://giovanniforti.it";
// collegamento al sito di Giovanni Forti, in alto in ogni fascia
const ChiSono = () => html`<a class="chi" href=${CAMPAGNA} target="_blank" rel="noopener">Chi sono</a>`;
const quante = (n, uno = "stazione", tante = "stazioni") => (n === 1 ? "1 " + uno : fmt(n) + " " + tante);
// "l'80%", "l'11%", "il 57%"
const ilPc = (a, b) => { const p = pc(a, b); return (/^(8|11%)/.test(p) ? "l'" : "il ") + p; };
const NOMI_FASI = ["Fase 1", "Fasi 1 e 2", "Rete completa"];

// ---------- ricerca di zone e strade
const SENZA = /^(via|viale|vicolo|piazza|piazzale|largo|corso|lungotevere|circonvallazione|borgo|salita) (del |dei |degli |della |delle |dello |dell |di |de |d )?/;
const corta = (s) => Math.hypot((s.b[2] - s.b[0]) * 83, (s.b[3] - s.b[1]) * 111) < 1.2;   // meno di 1,2 km da un capo all'altro
function trova(t) {
  const parole = t.split(" "), tutte = (k) => parole.every((p) => k.includes(p));
  const zone = rif.quartieri.filter((q) => tutte(q.k)).sort((a, b) => (b.k.startsWith(t) - a.k.startsWith(t)) || (a.t === "z") - (b.t === "z") || a.n.localeCompare(b.n, "it")).slice(0, 5)
    .map((q) => ({ t: "q", id: q.id, n: q.n, sotto: `${tipoZona(q)}, Municipio ${ROM[q.m]}` }));
  const nucleo = t.replace(SENZA, ""), voto = (s) => { const c = s.k.replace(SENZA, ""); return c === nucleo ? 0 : c.startsWith(nucleo) ? 1 : 2; };
  const strade = (rif.strade || []).filter((s) => tutte(s.k)).sort((a, b) => voto(a) - voto(b) || a.n.length - b.n.length || a.n.localeCompare(b.n, "it")).slice(0, 8 - Math.min(zone.length, 4))
    .map((s) => ({ t: "via", id: s.n, n: s.n, sotto: corta(s) ? "Strada, zona " + (rif.q.get(s.q)?.n || "") : "Strada che attraversa più zone" }));
  return [...zone.slice(0, strade.length ? 4 : 8), ...strade].slice(0, 8);
}
function Cerca({ apri, id, auto, breve }) {
  const [q, setQ] = useState(""), [i, setI] = useState(0), [strade, setStrade] = useState(!!rif.strade), t = norm(q), ref = useRef();
  useEffect(() => { if (auto) ref.current?.focus(); rif.pronteStrade.then(() => setStrade(true)); }, []);
  const ris = useMemo(() => (t.length < 2 ? [] : trova(t)), [t, strade]);
  const vai = (r) => { if (r) { setQ(""); apri({ t: r.t, id: r.id }); } };
  return html`<div class="cerca"><input id=${id} ref=${ref} type="search" inputmode="search" autocomplete="off" placeholder=${breve ? "Cerca una zona o una strada" : "Scrivi una zona o una strada"} aria-label="Cerca una zona o una strada" value=${q}
      onInput=${(e) => { setQ(e.target.value); setI(0); }} onKeyDown=${(e) => { if (e.key === "Enter") vai(ris[i]); else if (e.key === "ArrowDown") { e.preventDefault(); setI(Math.min(i + 1, ris.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI(Math.max(i - 1, 0)); } }}/>
    ${t && html`<div class="lista" role="listbox">${ris.map((r, k) => html`<button key=${r.t + r.id} role="option" aria-selected=${k === i} class=${k === i ? "on" : ""} onClick=${() => vai(r)}><b>${r.n}</b><em>${r.sotto}</em></button>`)}
      ${!ris.length && html`<p>${t.length < 2 ? "Scrivi almeno due lettere." : strade ? "Nessuna zona o strada trovata." : "Carico le strade…"}</p>`}</div>`}</div>`;
}

// ---------- pezzi comuni delle schede
const Fase = ({ f }) => html`<span class="fase"><i style=${{ background: FASI[f].pieno, borderColor: f === 1 ? FASI[1].pieno : FASI[f].bordo }}></i>Fase ${f}</span>`;
/** In cima a ogni scheda: in verde il sito e la firma, in rosso di che cosa parla la scheda. */
const Testa = ({ titolo, sotto, chiudi }) => html`<header class="palina marca"><div><p class="nome">Roma in bici</p><p>${FIRMA}</p></div><${ChiSono}/></header><button class="chiudi" aria-label="Chiudi la scheda" onClick=${chiudi}>×</button>
  <div class="banda esito titolo"><h1>${titolo}</h1>${sotto && html`<span>${sotto}</span>`}</div>`;
const Altra = ({ apri }) => html`<div class="altra"><label for="cerca-scheda">Cerca un'altra zona o strada</label><${Cerca} apri=${apri} id="cerca-scheda" breve/></div>`;
const Stima = ({ children }) => html`<p class="nota">Stima basata su: ${children}</p>`;

/** Le stazioni di una zona o di una strada, in ordine di fase. */
function Elenco({ ids, apri }) {
  const ss = ids.map((i) => rif.st.get(i)).filter(Boolean).sort((a, b) => a.f - b.f || a.n.localeCompare(b.n, "it"));
  return html`<table class="fasce elenco"><thead><tr><th>Stazione</th><th>Fase</th><th>Residenti entro ${rif.raggio} m</th></tr></thead>
    <tbody>${ss.map((s) => html`<tr key=${s.i}><td><button class="via" onClick=${() => apri({ t: "st", id: s.i })}>${s.n}</button><small>${s.v}</small></td><td><${Fase} f=${s.f}/></td><td class="n">${fmt(s.r)}</td></tr>`)}</tbody></table>`;
}
/** Stazioni e residenti vicini, fase dopo fase. st e cop sono cumulati. */
function TabFasi({ st, cop, res, scelta = null, scegli = null }) {
  return html`<table class="fasce passi"><thead><tr><th>${scegli ? "Tocca una riga per vederla sulla mappa" : ""}</th><th>Stazioni</th><th>Residenti entro ${rif.raggio} m</th></tr></thead>
    <tbody>${NOMI_FASI.map((n, k) => html`<tr key=${k} class=${scelta === k ? "on" : ""} onClick=${scegli && (() => scegli(k))}><td>${scegli ? html`<button class="via fn" aria-pressed=${scelta === k}>${n}</button>` : html`<span class="fn">${n}</span>`}<span class="bin"><i style=${{ width: (res ? (100 * cop[k]) / res : 0) + "%" }}></i></span></td><td class="n">${fmt(st[k])}</td><td class="n">${fmt(cop[k])}<small>${pc(cop[k], res)}</small></td></tr>`)}</tbody></table>`;
}
const cumulo = (ids) => [1, 2, 3].map((k) => ids.filter((i) => rif.st.get(i)?.f <= k).length);

// ---------- schede
/**
 * Il posto visto dalla strada. Con una chiave di Google (Maps Embed API, messa da build.mjs in SITO.maps) la scheda
 * mostra Street View in un riquadro, caricato solo quando lo si chiede: prima del tocco a Google non arriva niente.
 * Senza chiave, e nell'anteprima che non può mostrare riquadri di altri siti, resta il link.
 */
const CHIAVE_MAPS = globalThis.SITO?.maps || "";
function Posto({ s }) {
  const [aperto, setAperto] = useState(false), fuori = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.y},${s.x}`;
  if (!CHIAVE_MAPS) return html`<p><a href=${fuori} target="_blank" rel="noopener">Guarda questo punto dalla strada</a> <span class="nota">(si apre Google Street View)</span></p>`;
  return html`<div class="posto">${aperto
    ? html`<iframe title=${"Street View vicino a " + s.n} src=${`https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(CHIAVE_MAPS)}&location=${s.y},${s.x}&radius=80&source=outdoor&language=it`} allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
    : html`<button class="bot grande chiaro" onClick=${() => setAperto(true)}>Guarda questo punto dalla strada</button>`}
    <p class="nota">${aperto ? "Immagine di Google Street View, dal punto fotografato più vicino. " : "Si carica un'immagine da Google Street View. "}<a href=${fuori} target="_blank" rel="noopener">Apri in Google Maps</a></p></div>`;
}
function Stazione({ id, apri, chiudi }) {
  const s = rif.st.get(id), q = rif.q.get(s.q);
  const motivi = ["Trasporto pubblico vicino", "Residenti", "Chi arriva per lavoro o studio", "Negozi, servizi e luoghi di ritrovo"];
  return html`<section class="scheda" aria-label=${"Stazione " + s.n}><${Testa} titolo=${/^Stazione /.test(s.n) ? s.n : "Stazione " + s.n} sotto=${`Proposta nella Fase ${s.f} del progetto`} chiudi=${chiudi}/>
    ${s.dv ? html`<p class="dove"><strong>Dove:</strong> ${s.dv}.</p><p class="nota stato">${s.pt === "c" ? `Punto da confermare sul posto${s.nt ? ": " + s.nt.charAt(0).toLowerCase() + s.nt.slice(1) : ""}.` : "Punto trovato sulle foto aeree del Comune del 2024-2025."}</p>`
      : s.pt && html`<p class="dove">La posizione è ancora indicativa: ${s.pi === "t" ? (s.t === "treno" ? "il punto esatto davanti alla stazione del treno è da cercare" : "il punto esatto è da cercare") : "entro 80 metri non è stato trovato un posto adatto"}.</p>`}
    <dl class="conti">${!s.dv && html`<dt>Strada</dt><dd>${s.v}</dd>`}<dt>Residenti entro ${rif.raggio} metri</dt><dd>${fmt(s.r)}</dd>
      ${s.sl != null && html`<dt>Stalli per le bici</dt><dd>${fmt(s.sl)}</dd>`}
      ${s.nd.map((n) => html`<dt>${n[0] === "M" ? "Metro" : "Treno"} ${n[1]}</dt><dd>${n[2] < 50 ? "a meno di 50 m" : "a " + metri(n[2])}</dd>`)}
      <dt>Ciclabile entro 200 metri${!s.ce && s.cn && html`<small>${s.cn[0]}. Fonte: Biciplan di Roma, gennaio 2025</small>`}</dt><dd>${s.ce ? "sì" : s.cn ? s.cn[1] : s.cp === 1 ? "in arrivo" : s.cp === 2 ? "nel piano del Comune" : "no"}</dd>
      <dt>Zona</dt><dd><button class="via" onClick=${() => apri({ t: "q", id: q.id })}>${q.n}</button><small>Municipio ${ROM[s.m]}</small></dd></dl>
    <${Stima}>censimento ISTAT 2021, distanze in linea d'aria${s.sl != null ? `; per gli stalli, ${rif.stalli_nota}` : ""}.${s.pt ? "" : " La posizione è indicativa."}<//>
    ${s.sl != null && s.pt === "i" && html`<p>Qui lo spazio non è stato misurato: il numero di stalli si rivede quando si trova il punto.</p>`}
    ${s.sl != null && s.pt !== "i" && html`<p>${s.sp ? `Lo spazio trovato: ${s.sp}${s.sv && s.sv !== s.v ? ", " + s.sv : ""}. ` : ""}${s.lim === "s" && s.sn > s.sl ? `Qui servirebbero ${s.sn} stalli: nello spazio misurato ne entrano ${s.sl}.` : s.lim === "s" && s.sl < 10 ? `Nello spazio misurato entrano ${s.sl} stalli.` : s.lim === "m" && s.mv ? "Il numero è il minimo per una stazione: che ci stiano tutti va verificato sul posto." : s.lim === "s" ? "Qui servirebbero più stalli: il numero è quanti ne entrano." : s.lim === "n" ? "Qui lo spazio non è stato misurato: il numero è il minimo." : s.lim === "m" ? "Il numero è il minimo per una stazione." : ""}</p>`}
    <${Posto} s=${s}/>
    <h2>Perché qui</h2><p>Quanto pesa ogni motivo nella scelta del punto in cui collocare questa stazione.</p>
    <table class="fasce motivi"><tbody>${motivi.map((n, k) => html`<tr key=${k}><td><span class="fn">${n}</span><span class="bin"><i style=${{ width: s.c[k] + "%" }}></i></span></td><td class="n">${s.c[k]}%</td></tr>`)}</tbody></table>
    <${Stima}>fermate e corse del trasporto pubblico, censimenti ISTAT, luoghi di attività di Overture Maps.<//>
    <h2>Autobus vicini</h2>
    ${s.bus.length ? html`<p>${s.bus.length === 1 ? "Una linea ferma" : s.bus.length + " linee fermano"} entro ${rif.raggio_bus} metri. Tocca un numero per vedere come va la linea su Roma con i mezzi.</p><div class="righe">${s.bus.map((l) => html`<a key=${l} class="targa" href=${`${BUS}/${encodeURIComponent(l)}`} target="_blank" rel="noopener">${l}</a>`)}</div>`
      : html`<p>Nessuna fermata dell'autobus entro ${rif.raggio_bus} metri.</p>`}
    <${Altra} apri=${apri}/></section>`;
}

function Zona({ id, apri, chiudi }) {
  const q = rif.q.get(id), n = q.st.length, vic = q.vic && rif.st.get(q.vic[0]);
  return html`<section class="scheda" aria-label=${q.n}><${Testa} titolo=${q.n} sotto=${`${tipoZona(q)} del Municipio ${ROM[q.m]}${n ? `: ${quante(n)} ${n === 1 ? "proposta" : "proposte"}` : ""}`} chiudi=${chiudi}/>
    ${!n && html`<p class="grande primo">La rete proposta non arriva ancora dentro ${q.n}.</p>${vic && html`<p>In linea d'aria la stazione più vicina sarebbe <button class="via" onClick=${() => apri({ t: "st", id: vic.i })}>${vic.n}</button>, in ${vic.v}, a ${metri(q.vic[1])} dal confine. Fase ${vic.f}.</p>`}`}
    ${n > 0 && q.res > 0 && html`<${TabFasi} st=${cumulo(q.st)} cop=${q.cop} res=${q.res}/><${Stima}>censimento ISTAT 2021, ${fmt(q.res)} residenti nella zona, distanza in linea d'aria.<//>`}
    ${n > 0 && html`<h2>Le stazioni</h2><${Elenco} ids=${q.st} apri=${apri}/><p class="nota">Contano anche le stazioni a meno di ${rif.bordo} metri dal confine.</p>`}
    <p><button class="testo" onClick=${() => apri({ t: "mun", id: q.m })}>Tutto il Municipio ${ROM[q.m]}</button></p>
    <${Altra} apri=${apri}/></section>`;
}

function Strada({ nome, apri, chiudi }) {
  const [ok, setOk] = useState(!!rif.strade); useEffect(() => { rif.pronteStrade.then(() => setOk(true)); }, []);
  if (!ok) return html`<section class="scheda"><${Testa} titolo=${nome} sotto="Strada" chiudi=${chiudi}/><p class="attesa">Carico le strade…</p></section>`;
  const s = rif.via.get(nome);
  if (!s) return html`<section class="scheda"><${Testa} titolo=${nome} sotto="Strada" chiudi=${chiudi}/><p class="grande">Questa strada non è in elenco.</p><${Altra} apri=${apri}/></section>`;
  const lungo = Array.isArray(s.st), ids = lungo ? s.st : [-s.st], vic = !lungo && rif.st.get(ids[0]), q = rif.q.get(s.q);
  return html`<section class="scheda" aria-label=${s.n}><${Testa} titolo=${s.n} sotto=${lungo ? `${quante(ids.length)} ${ids.length === 1 ? "proposta" : "proposte"} lungo la strada o a meno di ${rif.raggio_via} metri` : `A ${metri(s.d)} in linea d'aria dalla stazione proposta più vicina: ${vic.n}`} chiudi=${chiudi}/>
    ${lungo ? html`<${Elenco} ids=${ids} apri=${apri}/>`
      : html`<p class="grande">Lungo ${s.n} la proposta non prevede stazioni.</p><p>La più vicina sarebbe <button class="via" onClick=${() => apri({ t: "st", id: vic.i })}>${vic.n}</button>, in ${vic.v}: fase ${vic.f}.</p>`}
    ${!lungo && html`<${Stima}>distanza in linea d'aria tra la strada e la stazione, arrotondata.<//>`}
    ${q && corta(s) && html`<p><button class="testo" onClick=${() => apri({ t: "q", id: q.id })}>La zona: ${q.n}</button></p>`}
    <${Altra} apri=${apri}/></section>`;
}

function Municipio({ m, apri, chiudi }) {
  const d = rif.municipi[m], zone = rif.quartieri.filter((q) => q.m === m && (q.t !== "z" || q.st.length));
  return html`<section class="scheda" aria-label=${"Municipio " + ROM[m]}><${Testa} titolo=${"Municipio " + ROM[m]} sotto=${`${quante(d.st[2])} proposte, ${fmt(d.res)} residenti`} chiudi=${chiudi}/>
    <${TabFasi} st=${d.st} cop=${d.cop} res=${d.res}/><${Stima}>censimento ISTAT 2021, distanza in linea d'aria.<//>
    ${d.sl && html`<dl class="conti"><dt>Stalli a rete completa<small>due per ogni bici</small></dt><dd>${fmt(d.sl[2])}</dd></dl><${Stima}>${rif.stalli_nota}.<//>`}
    <h2>Zona per zona</h2>
    <table class="fasce elenco zone"><thead><tr><th>Quartiere, rione o parco</th><th>Stazioni</th></tr></thead><tbody>${zone.map((q) => html`<tr key=${q.id}><td><button class="via" onClick=${() => apri({ t: "q", id: q.id })}>${q.n}</button></td><td class="n">${q.st.length || "–"}</td></tr>`)}</tbody></table>
    <div class="altra"><label for="altro-mun">Un altro municipio</label><select id="altro-mun" value=${m} onChange=${(e) => apri({ t: "mun", id: +e.target.value })}>${ROM.slice(1).map((r, i) => html`<option value=${i + 1}>Municipio ${r}</option>`)}</select></div>
    <${Altra} apri=${apri}/></section>`;
}

// Bici pubbliche a stazioni nelle altre città. Numeri letti a dicembre 2026 sui siti indicati in fondo alla tabella.
const CITTA = [
  { n: "Parigi", st: 1507, bici: "20.500", anno: "51,60 €", come: "65 comuni. Prima mezz'ora gratis sulle bici normali; elettriche 2 € per 45 minuti." },
  { n: "Madrid", st: 686, bici: "8.420", anno: "10 € al mese", come: "Tutte elettriche, gestite dall'azienda comunale dei trasporti. Corse fino a 30 minuti comprese." },
  { n: "Barcellona", st: 557, bici: "8.000", anno: "50 €", come: "Prima mezz'ora gratis sulle bici normali, 0,40 € sulle elettriche." },
  { n: "Milano", st: 325, bici: "5.430", anno: "36 €", come: "Prima mezz'ora gratis sulle bici normali, 0,25 € sulle elettriche." },
];
// "27 milioni di €", "12,6 milioni di €", "900 mila €": mai "mln". Con solo = 1 resta il numero, per gli intervalli ("da 19 a 36 milioni di €").
const mil = (x, solo) => { const m = x / 1e6, n = m >= 20 ? String(Math.round(m)) : m >= 1 ? (Math.round(m * 10) / 10).toLocaleString("it-IT") : String(Math.round(x / 1e3));
  return n + (solo ? "" : m >= 1 ? " milioni di €" : " mila €"); };
function Proposta({ fasi, setFasi, apri, chiudi, metodo }) {
  const c = rif.citta, u = c.uso, k = c.costi, scelta = fasi.length - 1;
  return html`<section class="scheda" aria-label="La proposta"><${Testa} titolo="La proposta di Giovanni Forti" sotto=${`${quante(c.st[2])} dove prendere e lasciare una bici pubblica`} chiudi=${chiudi}/>
    <p class="grande">Giovanni Forti propone di riportare a Roma le bici pubbliche: le prendi in una stazione, le lasci in un'altra. Immagina di uscire di casa e trovarne una a pochi minuti a piedi, in qualunque municipio. Per questo le stazioni sono tante e vicine tra loro: a rete completa ${fmt(c.cop[2])} residenti ne avrebbero una entro ${rif.raggio} metri, ${ilPc(c.cop[2], c.res)} della città.</p>
    <h2>Perché serve</h2>
    <p class="grande">${CITTA[0].n} ha ${fmt(CITTA[0].st)} stazioni di bici pubbliche, ${CITTA.slice(1).map((x) => `${x.n} ${fmt(x.st)}`).join(", ")}. Roma oggi nessuna.</p>
    <p>Il servizio pubblico di Roma è stato sospeso nel 2013 e mai riattivato: aveva 29 stazioni e tra 150 e 200 bici. Da allora ci sono solo le bici a noleggio dei privati, che nel 2024 hanno fatto 2.359.206 corse. Nel 2025 il piano del Comune per la ciclabilità indica, come ipotesi, 408 stazioni con 4.300 bici elettriche.</p>
    ${c.sl && html`<h2>Quante bici</h2><dl class="conti"><dt>Bici${u && html`<small>da ${fmt(u.poco[1])} a ${fmt(u.molto[1])}, secondo quanto verranno usate</small>`}</dt><dd>${fmt(Math.round(c.sl[2] / 2))}</dd>
      <dt>Stalli<small>due per ogni bici</small></dt><dd>${fmt(c.sl[2])}</dd>
      ${u && html`<dt>Corse al giorno<small>${u.per_bici} per ogni bici</small></dt><dd>${fmt(u.corse)}</dd>`}</dl>
      <${Stima}>${rif.stalli_nota}.${u ? ` Con l'uso di ${u.poco[0]} basterebbero ${fmt(u.poco[1])} bici, con quello di ${u.molto[0]} ne servirebbero ${fmt(u.molto[1])}.` : ""}<//>`}
    <h2>Le tre fasi</h2>
    <${TabFasi} st=${c.st} cop=${c.cop} res=${c.res} scelta=${scelta} scegli=${(k) => setFasi([1, 2, 3].slice(0, k + 1))}/><${Stima}>censimento ISTAT 2021, distanza in linea d'aria.<//>
    <h2>Con metro, treni e bus</h2>
    <p>In bici arrivi alla fermata in pochi minuti, e dalla fermata a destinazione. Così metro, treni e autobus servono anche chi abita o lavora lontano dalle fermate: per questo le stazioni di bici stanno accanto.</p>
    <dl class="conti frasi"><dt>Metro</dt><dd><strong>${c.metro[2] === c.metro_tot ? `Tutte le ${c.metro_tot} fermate della metro` : `${c.metro[2]} fermate della metro su ${c.metro_tot}`}</strong> di Roma avrebbero una stazione di bici entro ${rif.raggio_nodo} metri${c.metro[0] === c.metro[2] ? ", già dalla prima fase" : `, ${c.metro[0]} già dalla prima fase`}.</dd>
      <dt>Treni</dt><dd><strong>${c.treno[2]} stazioni dei treni urbani su ${c.treno_tot}</strong>${c.treno[0] === c.treno[2] ? ", tutte dalla prima fase" : `, ${c.treno[0]} dalla prima fase`}.${c.treno_vicine === 1 ? ` Un'altra ne avrebbe una entro ${rif.raggio} metri.` : c.treno_vicine ? ` Altre ${c.treno_vicine} ne avrebbero una entro ${rif.raggio} metri.` : ""}</dd>
      <dt>Autobus</dt><dd><strong>${c.linee_bus} linee su ${c.linee_tot}</strong> hanno almeno una stazione di bici entro ${rif.raggio_bus} metri da una fermata.${c.linee_senza?.length ? ` Restano fuori ${elenco(c.linee_senza)}.` : ""}</dd></dl>
    <p><a href=${BUS} target="_blank" rel="noopener">Come vanno gli autobus: Roma con i mezzi</a></p>
    ${k ? html`<h2>Quanto costerebbe</h2>
      <dl class="conti"><dt>Il servizio, ogni anno<small>bici, stazioni, manutenzione e gestione; da ${mil(k.costo[0], 1)} a ${mil(k.costo[2])}</small></dt><dd>${mil(k.costo[1])}</dd>
      <dt>Pagato da chi usa le bici<small>metà, come a Parigi e Barcellona</small></dt><dd>${mil(k.utenti)}</dd>
      <dt>Pagato dagli sponsor<small>come a Madrid</small></dt><dd>${mil(k.sponsor)}</dd>
      <dt>A carico della città<small>${k.a_testa.toLocaleString("it-IT", { minimumFractionDigits: 2 })} € all'anno per residente; da ${mil(k.citta[0], 1)} a ${mil(k.citta[2])}</small></dt><dd>${mil(k.citta[1])}</dd></dl>
      <${Stima}>${k.nota}.<//>` : html`<p>Quanto costerebbe a Roma non è ancora stato calcolato.</p>`}
    <h2>Come funziona altrove</h2>
    <table class="fasce citta"><thead><tr><th>Città</th><th>Stazioni</th><th>Bici</th><th>Abbona\u00admento di un anno</th></tr></thead>
      <tbody>${CITTA.map((x) => html`<tr key=${x.n} class="dati"><td><b>${x.n}</b></td><td class="n">${fmt(x.st)}</td><td class="n">${x.bici}</td><td class="n">${x.anno.replace(/ €/g, "\u00a0€")}</td></tr><tr key=${x.n + "c"} class="come"><td colspan="4">${x.come}</td></tr>`)}</tbody></table>
    <p class="nota">Dati letti a dicembre 2026 da <a href="https://www.metropolegrandparis.fr" target="_blank" rel="noopener">Métropole du Grand Paris</a>, <a href="https://www.velib-metropole.fr/offers" target="_blank" rel="noopener">Vélib' Métropole</a>, <a href="https://www.bicimad.com" target="_blank" rel="noopener">BiciMAD</a>, <a href="https://www.bicing.barcelona" target="_blank" rel="noopener">Bicing</a>, <a href="https://bikemi.com" target="_blank" rel="noopener">BikeMi</a>. Roma: Roma Servizi per la Mobilità e Roma Capitale.</p>
    <p><button class="testo" onClick=${metodo}>Dati e metodo</button></p>
    <${Altra} apri=${apri}/></section>`;
}
// "07, 024 e C20"
const elenco = (v) => (v.length > 1 ? v.slice(0, -1).join(", ") + " e " + v[v.length - 1] : v[0] || "");

// Sito della campagna (indirizzo dato da Giovanni il 26/12/2026). Se resta vuoto il nome è senza collegamento.
const Autore = CAMPAGNA ? html`<a href=${CAMPAGNA} target="_blank" rel="noopener">Giovanni Forti</a>` : "Giovanni Forti";
function Metodo({ chiudi }) {
  return html`<div class="velo" onClick=${(e) => e.target === e.currentTarget && chiudi()}><div class="dialogo largo" role="dialog" aria-modal="true" aria-label="Dati e metodo"><button class="chiudi" aria-label="Chiudi" onClick=${chiudi}>×</button><h1>Dati e metodo</h1>
    <p>Roma in bici è una proposta di ${Autore}. Non è un piano di Roma Capitale e il servizio non esiste: serve a immaginare come potrebbe essere.</p>
    <h2>Le stazioni</h2><p>${fmt(rif.citta.st[2])} punti scelti dove ci sono più trasporto pubblico, residenti, persone che arrivano per lavoro o studio, negozi e servizi. Fuori dal raccordo, solo nei quartieri che si raggiungono in bici su strade abbastanza sicure.</p>
    ${rif.citta.punti ? html`<h2>Il punto esatto</h2><p>Per ogni stazione è stato cercato un posto preciso sulle foto aeree del Comune del 2024-2025 e sulle immagini dalla strada: ${fmt(rif.citta.punti[0])} punti trovati, ${fmt(rif.citta.punti[1])} da confermare sul posto, ${fmt(rif.citta.punti[2])} ancora indicativi. Sono proposte: il punto definitivo si decide con un sopralluogo.</p>` : html`<p>La posizione è indicativa: quella esatta si decide strada per strada.</p>`}
    <h2>Le tre fasi</h2><p>In ogni municipio la prima fase porta quattro stazioni su dieci. Entrano per prime quelle più vicine a metro, treni, ospedali, università e agli altri luoghi principali, poi una per ogni quartiere e rione. Le altre, come nelle fasi due e tre, si scelgono tra quelle che avvicinano più residenti.</p>
    <h2>I residenti vicini</h2><p>Stima basata su: censimento ISTAT 2021, residenti entro ${rif.raggio} metri in linea d'aria da una stazione. Numeri arrotondati.</p>
    <h2>Zone e strade</h2><p>Quartieri e rioni sono quelli della nuova mappa di Roma Capitale. A una strada appartengono le stazioni entro ${rif.raggio_via} metri.</p>
    <h2>Fonti</h2><p>Residenti: <a href="https://www.istat.it" target="_blank" rel="noopener">ISTAT</a>. Quartieri e foto aeree: <a href="https://www.comune.roma.it/web/it/i-quartieri-di-roma-tutti-i-mun.page" target="_blank" rel="noopener">Roma Capitale</a>. Ciclabili di oggi e del piano (Biciplan, gennaio 2025), fermate e linee: <a href="https://romamobilita.it" target="_blank" rel="noopener">Roma Servizi per la Mobilità</a>. Mappa e strade: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> tramite <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>.</p>
    <p class="firma">${FIRMA}. Sito gemello sugli autobus: <a href=${BUS} target="_blank" rel="noopener">Roma con i mezzi</a>.</p></div></div>`;
}

// ---------- indirizzi
// Sul sito vero (window.SITO, scritto da build.mjs) gli indirizzi sono percorsi: /municipio/15, /proposta.
// Nell'anteprima restano dopo il cancelletto: #/municipio/15.
const SITO = globalThis.SITO || null;
const leggi = () => { let p = location.hash.replace(/^#\/?/, ""), m;
  if (!p && SITO) p = location.pathname.replace(/^\/+|\/+$/g, "");
  if ((m = p.match(/^stazione\/(\d+)/)) && rif.st.has(+m[1])) return { t: "st", id: +m[1] };
  if ((m = p.match(/^zona\/(\d+)/)) && rif.q.has(+m[1])) return { t: "q", id: +m[1] };
  if ((m = p.match(/^strada\/(.+)/))) { try { return { t: "via", id: decodeURIComponent(m[1]) }; } catch { return null; } }
  if ((m = p.match(/^municipio\/(\d+)/)) && +m[1] >= 1 && +m[1] <= 15) return { t: "mun", id: +m[1] };
  if (/^proposta/.test(p)) return { t: "prop" };
  return null; };
const percorso = (r) => (!r ? "" : r.t === "st" ? "stazione/" + r.id : r.t === "q" ? "zona/" + r.id : r.t === "via" ? "strada/" + encodeURIComponent(r.id) : r.t === "mun" ? "municipio/" + r.id : "proposta");
const indirizzo = (r) => (SITO ? "/" : "#/") + percorso(r);
const unisci = (b, ...pt) => pt.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [...b]);

function App() {
  const [via, setVia] = useState(leggi), [intro, setIntro] = useState(() => !leggi()), [met, setMet] = useState(false), [fasi, setFasi] = useState([1, 2, 3]), [ferro, setFerro] = useState(true), [cicl, setCicl] = useState(true), [futuro, setFuturo] = useState(true), [, setStrade] = useState(!!rif.strade);
  const [largo, setLargo] = useState(() => matchMedia("(min-width:901px)").matches), [leg, setLeg] = useState(false);
  useEffect(() => { const q = matchMedia("(min-width:901px)"), f = () => setLargo(q.matches); q.addEventListener("change", f); rif.pronteStrade.then(() => setStrade(true)); return () => q.removeEventListener("change", f); }, []);
  useEffect(() => { const f = () => { const x = leggi(); setVia(x); if (x) setIntro(false); }; addEventListener("hashchange", f); addEventListener("popstate", f); return () => { removeEventListener("hashchange", f); removeEventListener("popstate", f); }; }, []);
  const vai = (r) => { setVia(r); setIntro(false); if (r && r.t !== "prop") setFasi([1, 2, 3]); try { history.pushState(null, "", indirizzo(r)); } catch {} const s = document.querySelector(".scheda"); s?.scrollTo?.(0, 0); if (!largo) scrollTo(0, 0); };
  // che cosa mostra la mappa per la scheda aperta
  let stazione = null, evid = [], zona = null, mun = null, strada = null, riq = null;
  if (via?.t === "st") stazione = via.id;
  else if (via?.t === "q") { const q = rif.q.get(via.id), v = !q.st.length && q.vic && rif.st.get(q.vic[0]); zona = q.id; evid = v ? [v.i] : q.st; riq = v ? unisci(q.b, [v.x, v.y]) : q.b; }
  else if (via?.t === "via") { const s = rif.via?.get(via.id); if (s) { strada = s.n; evid = Array.isArray(s.st) ? s.st : [-s.st]; riq = unisci(s.b, ...evid.map((i) => rif.st.get(i)).map((x) => [x.x, x.y])); } }
  else if (via?.t === "mun") { mun = via.id; riq = rif.munB[via.id]; }
  const chiudi = () => vai(null), c = rif.citta;
  const Municipi = html`<select aria-label="Scegli un municipio" value="" onChange=${(e) => e.target.value && vai({ t: "mun", id: +e.target.value })}><option value="">Scegli un municipio</option>${ROM.slice(1).map((r, i) => html`<option value=${i + 1}>Municipio ${r}</option>`)}</select>`;
  const cambia = (k) => setFasi((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k].sort()));
  return html`<div class=${"pagina" + (via ? " con-scheda" : "")}>
    <div class="mapbox"><${Mappa} fasi=${fasi} ferro=${ferro} cicl=${cicl} futuro=${futuro} stazione=${stazione} evid=${evid} zona=${zona} mun=${mun} via=${strada} riquadro=${riq} apri=${vai} vista=${(intro ? 0 : 1) + (largo ? 2 : 0) + (via ? 4 : 0)} margini=${via ? (largo ? { top: 40 } : { top: 46, bottom: 26, left: 16, right: 16 }) : largo ? { left: 300 } : { top: 170, bottom: 30 }}/>
      <div class="insegna"><div class="banda testa"><a href=${indirizzo(null)} onClick=${(e) => { e.preventDefault(); vai(null); }}>Roma in bici</a><${ChiSono}/><small>${FIRMA}</small></div>
        <div class="dentro"><${Cerca} apri=${vai} id="cerca-mappa" breve/>
        <div class="navi">${Municipi}<button class="bot pieno" onClick=${() => vai({ t: "prop" })}>La proposta in breve</button></div>
        ${!largo && !via && html`<button class="testo apri" aria-expanded=${leg} onClick=${() => setLeg(!leg)}>${leg ? "Chiudi la legenda" : "Legenda: cosa c'è sulla mappa"}</button>`}
        <div class=${"classi" + (largo || leg ? "" : " chiusa")}>
          ${[1, 2, 3].map((k) => html`<label key=${k}><input type="checkbox" checked=${fasi.includes(k)} onChange=${() => cambia(k)}/><i class="pallino" style=${{ background: FASI[k].pieno, borderColor: k === 1 ? FASI[1].pieno : FASI[k].bordo }}></i><span>Stazioni della fase ${k}<small>${fmt(k === 1 ? c.st[0] : c.st[k - 1] - c.st[k - 2])} stazioni proposte</small></span></label>`)}
          <label><input type="checkbox" checked=${ferro} onChange=${() => setFerro(!ferro)}/><i class="pallino" style="background:#111;border-color:#111"></i><span>Metro, treni e tram<small>metro A arancione, B blu, C verde; treni in grigio, tram in viola; pallino nero le fermate della metro, bianco le stazioni dei treni</small></span></label>
          <label><input type="checkbox" checked=${cicl} onChange=${() => setCicl(!cicl)}/><i class="riga-c"></i><span>Ciclabili di oggi</span></label>
          <label><input type="checkbox" checked=${futuro} onChange=${() => setFuturo(!futuro)}/><i class="riga-c futura"></i><span>Ciclabili nel piano del Comune<small>tratti lunghi: finanziate o in cantiere</small></span></label></div>
        <p class=${"nota avverte" + (largo || leg ? "" : " chiusa")}>Una proposta di ${Autore} per un nuovo servizio di bike sharing pubblico. <button class="testo" onClick=${() => setMet(true)}>Dati e metodo</button></p></div></div></div>
    ${via?.t === "st" && html`<${Stazione} key=${"s" + via.id} id=${via.id} apri=${vai} chiudi=${chiudi}/>`}
    ${via?.t === "q" && html`<${Zona} key=${"q" + via.id} id=${via.id} apri=${vai} chiudi=${chiudi}/>`}
    ${via?.t === "via" && html`<${Strada} key=${"v" + via.id} nome=${via.id} apri=${vai} chiudi=${chiudi}/>`}
    ${via?.t === "mun" && html`<${Municipio} key=${"m" + via.id} m=${via.id} apri=${vai} chiudi=${chiudi}/>`}
    ${via?.t === "prop" && html`<${Proposta} fasi=${fasi} setFasi=${setFasi} apri=${vai} chiudi=${chiudi} metodo=${() => setMet(true)}/>`}
    ${intro && html`<div class="velo"><div class="dialogo tema" role="dialog" aria-modal="true" aria-labelledby="t-intro"><div class="banda testa"><b>Roma in bici</b><${ChiSono}/><small>${FIRMA}</small></div>
      <h1 id="t-intro">Immagina una bici sotto casa</h1><p class="sotto">La proposta di Giovanni Forti per Roma: ${fmt(c.st[2])} stazioni di bici pubbliche, in tutti i municipi. Cerca dove sarebbe la tua.</p>
      <${Cerca} apri=${vai} id="cerca-intro" auto=${largo}/>
      <h2 class="voce">Scegli il tuo municipio</h2><div class="romani">${ROM.slice(1).map((r, i) => html`<button onClick=${() => vai({ t: "mun", id: i + 1 })} aria-label=${"Municipio " + r}>${r}</button>`)}</div>
      <h2 class="voce">Tutta la città</h2><div class="due"><button class="bot grande" onClick=${() => vai({ t: "prop" })}>La proposta in breve</button><button class="bot grande chiaro" onClick=${() => setIntro(false)}>Esplora la mappa</button></div>
      <p class="firma">Qui si vede come potrebbe essere il nuovo servizio.</p></div></div>`}
    ${met && html`<${Metodo} chiudi=${() => setMet(false)}/>`}</div>`;
}
const app = document.getElementById("app");
const entra = () => avvia().then(() => (app.textContent = "", render(html`<${App}/>`, app))).catch((e) => { console.error(e); app.textContent = "Non riesco a caricare i dati. Ricarica la pagina tra poco."; });
if (SITO?.impronta && !aperta(SITO)) { app.textContent = ""; render(html`<${Porta} sito=${SITO} entra=${() => { render(null, app); app.textContent = "Carico la mappa…"; entra(); }}/>`, app); } else entra();
