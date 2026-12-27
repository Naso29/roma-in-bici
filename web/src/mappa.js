// Mappa di base e disegno della rete. Il fondo stradale e il modo di leggerlo vengono dal sito gemello "Roma con i mezzi".
import { html, useRef, useEffect, useState } from "./h.js";
import * as ml from "maplibre-gl";
import { PMTiles, Protocol } from "pmtiles";
import { rif, json, FASI } from "./dati.js";

ml.setWorkerUrl(new URL("maplibre-worker.js", document.baseURI).href);
// Legge l'archivio della mappa a pezzi se il server lo permette, altrimenti lo scarica intero.
const URLB = "base.pmtiles.bin"; let intero;
const fonte = { getKey: () => "base", async getBytes(o, l, signal) {
  if (!intero) { const r = await fetch(URLB, { headers: { Range: `bytes=${o}-${o + l - 1}` }, signal }); if (r.status === 206) return { data: await r.arrayBuffer() }; intero = Promise.resolve(r.arrayBuffer()); }
  return { data: (await intero).slice(o, o + l) };
} };
const prot = new Protocol(); prot.add(new PMTiles(fonte)); ml.addProtocol("pmtiles", prot.tile);
const COL_TRENI = "#3d4a52", COL_TRAM = "#7a3fa0";
const F = ["Sofia Sans"], larg = (a, b, c) => ["interpolate", ["exponential", 1.6], ["zoom"], 9, a, 13, b, 17, c];
const VIE = ["match", ["get", "c"], ["motorway", "trunk"], 3, ["primary"], 2.2, ["secondary"], 1.6, ["tertiary"], 1.1, 0.6];
const lv = (k) => ["interpolate", ["exponential", 1.6], ["zoom"], 9, ["*", 0.35 * k, VIE], 13, ["*", 1.1 * k, VIE], 17, ["*", 6 * k, VIE]];
// fondo stradale chiaro: strade bianche con bordo grigio su fondo grigio chiarissimo
const stile = () => ({ version: 8, sources: { base: { type: "vector", url: "pmtiles://base", attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>' } }, layers: [
  { id: "fondo", type: "background", paint: { "background-color": "#f1f1ef" } },
  { id: "verde", type: "fill", source: "base", "source-layer": "verde", paint: { "fill-color": "#e7ebe3" } },
  { id: "acqua", type: "fill", source: "base", "source-layer": "acqua", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#d3dde1" } },
  { id: "strade-b", type: "line", source: "base", "source-layer": "strade", minzoom: 11, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#d9d9d6", "line-width": lv(1.5) } },
  { id: "strade", type: "line", source: "base", "source-layer": "strade", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": lv(1) } },
  { id: "ferrovia", type: "line", source: "base", "source-layer": "ferrovia", paint: { "line-color": "#b9bdbd", "line-width": larg(0.5, 1, 2), "line-dasharray": [4, 2] } },
  { id: "vie", type: "symbol", source: "base", "source-layer": "strade", minzoom: 14, layout: { "symbol-placement": "line", "text-field": ["get", "n"], "text-font": F, "text-size": 11 }, paint: { "text-color": "#7b8387", "text-halo-color": "#ffffff", "text-halo-width": 1.2 } },
  { id: "luoghi", type: "symbol", source: "base", "source-layer": "luoghi", minzoom: 11.5, layout: { "text-field": ["get", "n"], "text-font": F, "text-size": 12 }, paint: { "text-color": "#59666c", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } },
] });
const vuota = { type: "FeatureCollection", features: [] }, fc = (features) => ({ type: "FeatureCollection", features });
const punto = (s, p = {}) => ({ type: "Feature", properties: { i: s.i, n: s.n, f: s.f, ...p }, geometry: { type: "Point", coordinates: [s.x, s.y] } });
const ROMA = [[12.235, 41.655], [12.855, 42.14]], CENTRO = [[12.33, 41.78], [12.68, 42.02]];   // dentro e attorno al raccordo
const perFase = (k) => ["match", ["get", "f"], 1, FASI[1][k], 2, FASI[2][k], FASI[3][k]];
const raggio = (piu = 0) => ["interpolate", ["exponential", 1.5], ["zoom"], 9, 1.7 + piu * 0.4, 12, 3.4 + piu * 0.7, 14, 6 + piu, 16.5, 10 + piu];
/** Cerchio di r metri attorno a un punto, per mostrare fin dove arriva una stazione. */
function cerchio(x, y, r) { const c = []; for (let k = 0; k <= 64; k++) { const a = (k / 64) * 2 * Math.PI; c.push([x + (r * Math.cos(a)) / (111320 * Math.cos((y * Math.PI) / 180)), y + (r * Math.sin(a)) / 110574]); } return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [c] } }; }

/**
 * La rete proposta. fasi: fasi accese; ferro, cicl, futuro: strati di sfondo (metro e treni, ciclabili di oggi, ciclabili del piano del Comune); stazione: quella aperta; evid: stazioni da mettere in risalto;
 * zona, mun: contorni da disegnare; via: nome della strada da segnare; riquadro: dove guardare; apri: cosa fare al clic.
 * guasto: cosa fare se il browser non sa disegnare la mappa (il messaggio lo mostra la pagina, dopo il contenuto).
 */
export function Mappa({ fasi, ferro, cicl, futuro, stazione = null, evid = [], zona = null, mun = null, via = null, riquadro = null, apri, guasto, margini, vista = 0 }) {
  const div = useRef(), st = useRef({}), [pronta, setP] = useState(false);
  st.current.apri = apri; st.current.margini = margini;
  useEffect(() => {
    let m; try { m = new ml.Map({ container: div.current, style: stile(), bounds: ROMA, fitBoundsOptions: { padding: 10 }, minZoom: 8.5, maxZoom: 17.5, maxBounds: [[11.7, 41.35], [13.4, 42.45]], attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, locale: { "NavigationControl.ZoomIn": "Ingrandisci", "NavigationControl.ZoomOut": "Riduci" } }); }
    catch (e) { guasto?.("Il browser non riesce a disegnare la mappa (WebGL non disponibile). Le schede si leggono lo stesso."); return; }
    st.current.m = m; m.touchZoomRotate.disableRotation();
    m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-left");
    const pop = new ml.Popup({ closeButton: false, closeOnClick: false, className: "popm", maxWidth: "260px", offset: 10 });
    m.on("load", async () => {
      const [sf, gq, gm] = await Promise.all([json("sfondo.json"), json("quartieri.geojson"), json("municipi.geojson")]);
      const linee = (l) => fc(l.map((c) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c } })));
      m.addSource("q", { type: "geojson", data: gq }); m.addSource("mun", { type: "geojson", data: gm });
      m.addSource("cicl", { type: "geojson", data: linee(sf.ciclabili) }); m.addSource("cicl-a", { type: "geojson", data: linee(sf.in_arrivo) }); m.addSource("cicl-p", { type: "geojson", data: linee(sf.previste) }); const conNome = (v) => fc((v || []).flatMap((x) => (typeof x.c[0][0] === "number" ? [x.c] : x.c).map((c) => ({ type: "Feature", properties: { l: x.l }, geometry: { type: "LineString", coordinates: c } }))));
      m.addSource("metro", { type: "geojson", data: conNome(sf.metro) }); m.addSource("treni", { type: "geojson", data: conNome(sf.treni) }); m.addSource("tram", { type: "geojson", data: conNome(sf.tram) });
      m.addSource("nodi", { type: "geojson", data: fc(rif.nodi.map((o) => ({ type: "Feature", properties: { t: o.t, n: o.n }, geometry: { type: "Point", coordinates: [o.x, o.y] } }))) });
      m.addSource("st", { type: "geojson", data: fc(rif.stazioni.map((s) => punto(s))) });
      for (const k of ["evid", "sel", "area"]) m.addSource(k, { type: "geojson", data: vuota });
      const tondo = { "line-join": "round", "line-cap": "round" };
      m.addLayer({ id: "q-area", type: "fill", source: "q", paint: { "fill-color": "#000", "fill-opacity": 0 } }, "strade-b");
      m.addLayer({ id: "via-b", type: "line", source: "base", "source-layer": "strade", filter: ["==", ["get", "n"], ""], layout: tondo, paint: { "line-color": "#6fcf5a", "line-width": larg(5, 9, 18) } }, "vie");
      m.addLayer({ id: "via", type: "line", source: "base", "source-layer": "strade", filter: ["==", ["get", "n"], ""], layout: tondo, paint: { "line-color": "#111111", "line-width": larg(1.6, 3, 6) } }, "vie");
      m.addLayer({ id: "cicl-p", type: "line", source: "cicl-p", layout: { "line-join": "round" }, paint: { "line-color": "#2463a6", "line-opacity": 0.8, "line-width": larg(0.6, 1.7, 3.2), "line-dasharray": [1.2, 1.6] } }, "vie");
      m.addLayer({ id: "cicl-a", type: "line", source: "cicl-a", layout: { "line-join": "round" }, paint: { "line-color": "#2463a6", "line-width": larg(0.7, 1.9, 3.5), "line-dasharray": [4, 1.5] } }, "vie");
      m.addLayer({ id: "cicl", type: "line", source: "cicl", layout: tondo, paint: { "line-color": "#2463a6", "line-width": larg(0.5, 1.5, 3.5) } }, "vie");
      // le linee della metro con i loro colori: A arancione, B e B1 blu, C verde
      const coloreMetro = ["match", ["get", "l"], "A", "#e8770c", "C", "#16924a", "#0b78d0"];
      // treni (grigio scuro con tratti bianchi, come sulle carte) e tram (viola), sotto la metro
      m.addLayer({ id: "treni-b", type: "line", source: "treni", layout: tondo, paint: { "line-color": "#ffffff", "line-width": larg(2.6, 4.6, 8) } }, "vie");
      m.addLayer({ id: "treni", type: "line", source: "treni", paint: { "line-color": COL_TRENI, "line-width": larg(1.5, 2.8, 5) } }, "vie");
      m.addLayer({ id: "treni-t", type: "line", source: "treni", paint: { "line-color": "#ffffff", "line-width": larg(0.5, 1, 2), "line-dasharray": [3, 3] } }, "vie");
      m.addLayer({ id: "tram-b", type: "line", source: "tram", layout: tondo, paint: { "line-color": "#ffffff", "line-width": larg(2, 3.8, 6.5) } }, "vie");
      m.addLayer({ id: "tram", type: "line", source: "tram", layout: tondo, paint: { "line-color": COL_TRAM, "line-width": larg(1, 2, 3.6) } }, "vie");
      m.addLayer({ id: "metro-b", type: "line", source: "metro", layout: tondo, paint: { "line-color": "#ffffff", "line-width": larg(3, 5.5, 9) } }, "vie");
      m.addLayer({ id: "metro", type: "line", source: "metro", layout: tondo, paint: { "line-color": coloreMetro, "line-width": larg(1.8, 3.4, 6) } }, "vie");
      m.addLayer({ id: "q-bordi", type: "line", source: "q", minzoom: 12.5, paint: { "line-color": "#8b979d", "line-width": 0.8, "line-dasharray": [3, 2] } }, "vie");
      m.addLayer({ id: "mun-bordi", type: "line", source: "mun", paint: { "line-color": "#8b979d", "line-width": larg(0.8, 1.2, 1.6) } }, "vie");
      m.addLayer({ id: "q-sel", type: "line", source: "q", filter: ["==", ["get", "id"], -1], paint: { "line-color": "#111111", "line-width": 2.5 } });
      m.addLayer({ id: "mun-sel", type: "line", source: "mun", filter: ["==", ["get", "id"], -1], paint: { "line-color": "#111111", "line-width": 2.5 } });
      m.addLayer({ id: "area", type: "fill", source: "area", paint: { "fill-color": "#6fcf5a", "fill-opacity": 0.22 } });
      m.addLayer({ id: "area-b", type: "line", source: "area", paint: { "line-color": "#0f5c2e", "line-width": 1.5, "line-dasharray": [3, 2] } });
      m.addLayer({ id: "nodi", type: "circle", source: "nodi", minzoom: 10.5, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10.5, 2, 14, 5, 16.5, 7], "circle-color": ["match", ["get", "t"], "M", "#111111", "#ffffff"], "circle-stroke-color": ["match", ["get", "t"], "M", "#ffffff", "#111111"], "circle-stroke-width": 1.5 } });
      m.addLayer({ id: "evid", type: "circle", source: "evid", paint: { "circle-radius": raggio(4), "circle-color": "#111111" } });
      m.addLayer({ id: "st", type: "circle", source: "st", layout: { "circle-sort-key": ["-", 4, ["get", "f"]] }, paint: { "circle-radius": raggio(), "circle-color": perFase("pieno"), "circle-stroke-color": perFase("bordo"), "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.4, 12, 1, 15, 2] } });
      m.addLayer({ id: "sel", type: "circle", source: "sel", paint: { "circle-radius": raggio(6), "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#8a1538", "circle-stroke-width": 3.5 } });
      m.addLayer({ id: "treni-n", type: "symbol", source: "treni", minzoom: 10.5, layout: { "symbol-placement": "line", "symbol-spacing": 300, "text-field": ["case", ["==", ["slice", ["get", "l"], 0, 2], "FL"], ["concat", "Treno ", ["get", "l"]], ["get", "l"]], "text-font": F, "text-size": 12, "text-letter-spacing": 0.03 }, paint: { "text-color": COL_TRENI, "text-halo-color": "#ffffff", "text-halo-width": 2 } });
      m.addLayer({ id: "tram-n", type: "symbol", source: "tram", minzoom: 12, layout: { "symbol-placement": "line", "symbol-spacing": 280, "text-field": ["concat", "Tram ", ["get", "l"]], "text-font": F, "text-size": 12, "text-letter-spacing": 0.03 }, paint: { "text-color": COL_TRAM, "text-halo-color": "#ffffff", "text-halo-width": 2 } });
      m.addLayer({ id: "metro-n", type: "symbol", source: "metro", minzoom: 10.5, layout: { "symbol-placement": "line", "symbol-spacing": 260, "text-field": ["concat", "Metro ", ["get", "l"]], "text-font": F, "text-size": 12, "text-letter-spacing": 0.03 }, paint: { "text-color": coloreMetro, "text-halo-color": "#ffffff", "text-halo-width": 2 } });
      m.addLayer({ id: "nodi-n", type: "symbol", source: "nodi", minzoom: 13.2, layout: { "text-field": ["concat", ["match", ["get", "t"], "M", "Metro ", "Treno "], ["get", "n"]], "text-font": F, "text-size": 11, "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#111111", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } });
      m.addLayer({ id: "st-n", type: "symbol", source: "st", minzoom: 14.6, layout: { "text-field": ["get", "n"], "text-font": F, "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#0f5c2e", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } });
      const sotto = (e, strato, r = 7) => m.getLayer(strato) ? m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: [strato] }) : [];
      const vicina = (e) => { const f = sotto(e, "st"); if (!f.length) return null; const d = (x) => { const p = m.project(x.geometry.coordinates); return (p.x - e.point.x) ** 2 + (p.y - e.point.y) ** 2; }; return f.sort((a, b) => d(a) - d(b))[0]; };
      m.on("mousemove", (e) => { const f = vicina(e), n = !f && sotto(e, "nodi", 5)[0]; m.getCanvas().style.cursor = f ? "pointer" : ""; if (!f && !n) return pop.remove();
        const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = f ? f.properties.n : n.properties.n; s.textContent = f ? `Stazione proposta, fase ${f.properties.f}` : n.properties.t === "M" ? "Fermata della metro" : "Stazione dei treni"; d.append(b, s);
        pop.setLngLat((f || n).geometry.coordinates).setDOMContent(d).addTo(m); });
      m.on("mouseout", () => pop.remove());
      m.on("click", (e) => { pop.remove(); const f = vicina(e); if (f) return st.current.apri({ t: "st", id: f.properties.i }); const q = m.queryRenderedFeatures(e.point, { layers: ["q-area"] })[0]; if (q) st.current.apri({ t: "q", id: q.properties.id }); });
      setP(true);
    });
    m.on("error", (e) => console.warn("mappa:", e.error?.message));
    const o = new ResizeObserver(() => m.resize()); o.observe(div.current);
    return () => { o.disconnect(); m.remove(); };
  }, []);
  // strati accesi
  useEffect(() => { if (!pronta) return; const m = st.current.m, v = (id, on) => m.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    const f = ["in", ["get", "f"], ["literal", fasi]]; m.setFilter("st", f); m.setFilter("st-n", f);
    v("metro", ferro); v("metro-b", ferro); v("metro-n", ferro); for (const k of ["treni", "treni-b", "treni-t", "treni-n", "tram", "tram-b", "tram-n"]) v(k, ferro); v("nodi", ferro); v("nodi-n", ferro); v("cicl", cicl); v("cicl-a", futuro); v("cicl-p", futuro); }, [pronta, fasi.join(), ferro, cicl, futuro]);
  // che cosa è in risalto
  useEffect(() => { if (!pronta) return; const m = st.current.m, s = stazione && rif.st.get(stazione);
    m.getSource("sel").setData(s ? fc([punto(s)]) : vuota); m.getSource("area").setData(s ? fc([cerchio(s.x, s.y, rif.raggio)]) : vuota);
    m.getSource("evid").setData(fc(evid.map((i) => rif.st.get(i)).filter(Boolean).map((x) => punto(x))));
    m.setFilter("q-sel", ["==", ["get", "id"], zona ?? -1]); m.setFilter("mun-sel", ["==", ["get", "id"], mun ?? -1]);
    m.setFilter("via", ["==", ["get", "n"], via || ""]); m.setFilter("via-b", ["==", ["get", "n"], via || ""]);
  }, [pronta, stazione, evid.join(), zona, mun, via]);
  // dove guardare: la stazione aperta, il riquadro indicato, altrimenti Roma
  useEffect(() => { if (!pronta) return; const m = st.current.m, mg = st.current.margini || {}, s = stazione && rif.st.get(stazione); m.resize();
    const pad = { top: 40, bottom: 40, left: 30, right: 30, ...mg };
    if (s) m.easeTo({ center: [s.x, s.y], zoom: Math.max(m.getZoom(), 15.3), padding: pad, duration: 600 });
    else if (riquadro) m.fitBounds([[riquadro[0], riquadro[1]], [riquadro[2], riquadro[3]]], { padding: pad, duration: 600, maxZoom: 15.5 });
    else m.fitBounds(CENTRO, { padding: { top: 30, bottom: 30, left: 20, right: 20, ...mg }, duration: 0 });
  }, [pronta, vista, stazione, JSON.stringify(riquadro)]);
  return html`<div class="mappa" ref=${div}></div>`;
}
