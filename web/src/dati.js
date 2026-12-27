// Dati della proposta, preparati da pipeline/prepara.py. Tutto quello che la pagina mostra viene da qui.
export const rif = {};
export const json = (f) => fetch(new URL("dati/" + f, document.baseURI).href).then((r) => { if (!r.ok) throw new Error(f + ": " + r.status); return r.json(); });
export const ROM = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
// le tre fasi: un solo verde, dal pieno al vuoto
export const FASI = [null, { nome: "Fase 1", pieno: "#0f5c2e", bordo: "#ffffff" }, { nome: "Fase 2", pieno: "#6fcf5a", bordo: "#0f5c2e" }, { nome: "Fase 3", pieno: "#ffffff", bordo: "#0f5c2e" }];
export const fmt = (n) => n.toLocaleString("it-IT", { useGrouping: "always" });
export const pc = (a, b) => (b ? Math.round((100 * a) / b) + "%" : "–");
export const metri = (d) => (d >= 1000 ? fmt(Math.round(d / 100) / 10) + " km" : fmt(d) + " m");
export const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’.]/g, " ").replace(/\s+/g, " ").trim();
export const tipoZona = (q) => (q.t === "q" ? "Quartiere" : q.t === "r" ? "Rione" : q.uso ? q.uso[0].toUpperCase() + q.uso.slice(1) : "Zona");

/** Mette i dati al loro posto. La usano la pagina viva e build.mjs, che scrive le stesse schede nei file del sito. */
export function metti(rete, quartieri) {
  Object.assign(rif, rete); rif.st = new Map(rete.stazioni.map((s) => [s.i, s])); rif.q = new Map(quartieri.map((q) => [q.id, q]));
  // dal nome nell'indirizzo ("ponte-milvio") alla zona e alla stazione
  rif.zonaDi = new Map(quartieri.map((q) => [q.s, q.id])); rif.stazioneDi = new Map(rete.stazioni.map((s) => [s.s, s.i]));
  rif.quartieri = quartieri.map((q) => ({ ...q, k: norm(q.n) })).sort((a, b) => a.n.localeCompare(b.n, "it"));
  // riquadro di ogni municipio: l'unione dei suoi quartieri
  rif.munB = {}; for (const q of quartieri) { const b = rif.munB[q.m] || (rif.munB[q.m] = [180, 90, -180, -90]); b[0] = Math.min(b[0], q.b[0]); b[1] = Math.min(b[1], q.b[1]); b[2] = Math.max(b[2], q.b[2]); b[3] = Math.max(b[3], q.b[3]); }
  rif.strade = null; rif.pronteStrade = new Promise(() => {});
}
export async function avvia() {
  const [rete, quartieri] = await Promise.all([json("rete.json"), json("quartieri.json")]); metti(rete, quartieri);
  // le strade sono tante: arrivano dopo, senza fermare la pagina
  rif.pronteStrade = json("strade.json").then((v) => { rif.strade = v.map((r) => ({ n: r[0], q: r[1], st: r[2], d: r[3], b: r.slice(4), k: norm(r[0]) })); rif.via = new Map(rif.strade.map((s) => [s.n, s])); }).catch((e) => { console.error(e); rif.strade = []; rif.via = new Map(); });
}
