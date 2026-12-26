"""Aggiunge a ingresso/ferro.json le linee dei tram e dei treni, per disegnarle sulla mappa come la metro.

Fonte: Roma Servizi per la Mobilità, servizi ArcGIS "linee_tram" (percorsi dei tram 2, 3, 5, 8, 14, 19), "FL" (ferrovie regionali FL1-FL8)
e "Ferrovie_concesse" (Metromare, Roma Nord, Termini-Centocelle). Per ogni linea si tiene un solo verso, tagliato a 3 km dal confine di Roma.
Uso: python pipeline/linee_ferro.py
"""
import json, re, urllib.parse, urllib.request
from pathlib import Path
import geopandas as gpd, shapely
from pyproj import Transformer

RAD = Path(__file__).resolve().parent.parent
BASE = "https://services2.arcgis.com/NZMqCJwY3kMjFOqf/arcgis/rest/services/"
NOMI = {"FC1": "Termini-Centocelle", "FC2": "Metromare", "FC3": "Roma Nord"}
def leggi(u):
    with urllib.request.urlopen(u, timeout=60) as r: return json.load(r)

roma = shapely.union_all(shapely.make_valid(gpd.read_file(RAD / "geo" / "municipi.geojson").to_crs(32633).geometry.values)).buffer(3000)
A = Transformer.from_crs(4326, 32633, always_xy=True); R = Transformer.from_crs(32633, 4326, always_xy=True)
linee = {"tram": {}, "treni": {}}
for servizio, gruppo in (("linee_tram", "tram"), ("FL", "treni"), ("Ferrovie_concesse", "treni")):
    for strato in leggi(BASE + servizio + "/FeatureServer?f=json")["layers"]:
        u = BASE + servizio + f"/FeatureServer/{strato['id']}"
        if leggi(u + "?f=json").get("geometryType") != "esriGeometryPolyline": continue
        for f in leggi(u + "/query?where=1%3D1&outFields=*&outSR=4326&f=geojson")["features"]:
            sigla = f["properties"]["SiglaLinea"].strip(); nome = NOMI.get(sigla, sigla)
            g = shapely.transform(shapely.geometry.shape(f["geometry"]), lambda xy: __import__("numpy").c_[A.transform(xy[:, 0], xy[:, 1])])
            linee[gruppo].setdefault(nome, []).append(g)
esito = {}
for gruppo, d in linee.items():
    esito[gruppo] = []
    for nome, gg in sorted(d.items(), key=lambda kv: [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", kv[0])]):
        # i due versi e le diramazioni si sovrappongono: si uniscono e si tiene ciò che non è già coperto entro 25 m
        tenuto = None
        for g in sorted(gg, key=lambda g: -g.length):
            pezzo = g if tenuto is None else g.difference(tenuto.buffer(25))
            tenuto = pezzo if tenuto is None else shapely.union(tenuto, pezzo)
        t = shapely.line_merge(tenuto.intersection(roma)).simplify(6)
        parti = [p for p in (t.geoms if hasattr(t, "geoms") else [t]) if p.length > 150]
        esito[gruppo].append(dict(l=nome, c=[[[round(x, 5), round(y, 5)] for x, y in zip(*R.transform(*p.coords.xy))] for p in parti]))
        print(gruppo, nome, len(parti), "tratti,", round(sum(p.length for p in parti) / 1000, 1), "km")
p = RAD / "ingresso" / "ferro.json"; F = json.loads(p.read_text()); F.update(esito); p.write_text(json.dumps(F, ensure_ascii=False, separators=(",", ":")))
