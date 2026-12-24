#!/usr/bin/env python3
"""Una tantum: nuova mappa dei quartieri di Roma Capitale (geoportale, strato GABSIN:vst_nuove_localita)
-> geo/quartieri.geojson, con i confini alleggeriti senza aprire buchi tra un quartiere e l'altro.
Uso: python quartieri.py <file GeoJSON scaricato dal WFS in EPSG:4326>"""
import json, re, sys
from pathlib import Path
import geopandas as gpd, shapely

MIN = {"di", "del", "della", "dello", "dei", "degli", "delle", "da", "dal", "dalla", "a", "al", "alla", "alle", "e", "ed", "in", "la", "le", "il", "lo", "i", "gli", "con", "su", "sul", "sulla", "per"}
ROMANI = re.compile(r"^(?=[IVXL]+$)M{0,3}(XL|L?X{0,3})(IX|IV|V?I{0,3})$")
ACC = {"a": "à", "e": "è", "i": "ì", "o": "ò", "u": "ù"}
def nome(s):
    """MAIUSCOLO del Comune -> nome scritto normalmente (Tor di Quinto, Sant'Isidoro, Cinecittà, Tor de' Schiavi)."""
    out, inizio = [], True
    for p in re.split(r"(\s+|-|/)", s.strip()):
        if not p or p.isspace(): out.append(p); continue
        if p in "-/": out.append(p); inizio = True; continue
        q = p.lower()
        if ROMANI.match(p): q = p
        elif q == "de'": pass
        elif q.endswith("'") and q[-2] in ACC: q = (q[:-2] + ACC[q[-2]]).capitalize()   # Citta' -> Città
        elif "'" in q:   # dell'Olmo, Sant'Isidoro, d'Oro
            a, b = q.split("'", 1); q = (a if (a in ("dell", "all", "sull", "nell", "d", "l") and not inizio) else a.capitalize()) + "'" + b.capitalize()
        elif inizio or q not in MIN: q = q.capitalize()
        out.append(q); inizio = False
    return re.sub(r"\s+", " ", "".join(out))
TIPO = {"QUARTIERE": "q", "RIONE": "r", "ZONA FUNZIONALE": "z"}

if __name__ == "__main__":
    g = gpd.read_file(sys.argv[1]).to_crs(32633)
    g["geometry"] = shapely.make_valid(g.geometry.values)
    g = g[~g.geometry.is_empty & (g.area > 0)].dissolve("codice", aggfunc="first").reset_index()   # alcuni quartieri arrivano in più pezzi
    g["geometry"] = shapely.coverage_simplify(g.geometry.values, 6) if all(shapely.get_type_id(x) in (3, 6) for x in g.geometry.values) else g.geometry.simplify(6)
    g = g.to_crs(4326).sort_values(["municipio_num_arabo", "codice"]).reset_index(drop=True)
    fc = {"type": "FeatureCollection", "features": [{"type": "Feature", "id": i + 1, "properties": {"id": i + 1, "nome": nome(r.denominazione), "tipo": TIPO[r.tipo], "codice": r.codice, "mun": int(r.municipio_num_arabo), "uso": None if r.tipo != "ZONA FUNZIONALE" else r.classe_funzionalita},
           "geometry": json.loads(shapely.to_geojson(shapely.set_precision(r.geometry, 1e-5)))} for i, r in enumerate(g.itertuples())]}
    out = Path(__file__).parent.parent / "geo" / "quartieri.geojson"
    out.write_text(json.dumps(fc, separators=(",", ":"), ensure_ascii=False)); print(len(fc["features"]), out.stat().st_size)
