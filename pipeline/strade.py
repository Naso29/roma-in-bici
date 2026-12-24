#!/usr/bin/env python3
"""Una tantum: strade con un nome dentro il Comune di Roma, da Overture Maps (dati OpenStreetMap)
-> geo/strade.parquet (nome, geometria alleggerita in WKB, EPSG:32633).
Uso: python strade.py <segment.parquet di Overture per il riquadro di Roma>"""
import sys
from pathlib import Path
import geopandas as gpd, pandas as pd, pyarrow.parquet as pq, shapely

geo = Path(__file__).parent.parent / "geo"
t = pq.read_table(sys.argv[1]).to_pandas()
t = t[(t.subtype == "road") & t.name.notna() & ~t["class"].isin(["motorway", "service", "track", "bridleway", "cycleway"])]
g = gpd.GeoDataFrame({"name": t.name.values}, geometry=gpd.GeoSeries.from_wkb(t.geometry.values, crs=4326)).to_crs(32633)
roma = gpd.read_file(geo / "municipi.geojson").to_crs(32633).union_all().buffer(20)
g = g[g.intersects(roma)]
g["name"] = g.name.str.strip().str.replace(r"\s+", " ", regex=True)
u = g.dissolve("name").reset_index()
u["geometry"] = u.geometry.map(lambda x: shapely.line_merge(x) if x.geom_type == "MultiLineString" else x).simplify(4)
u["geometry"] = u.geometry.intersection(roma)
u = u[~u.geometry.is_empty & (u.length >= 25)]
pd.DataFrame({"nome": u.name.values, "wkb": u.geometry.to_wkb().values}).to_parquet(geo / "strade.parquet", index=False)
print(len(u), "strade", (geo / "strade.parquet").stat().st_size, "byte")
