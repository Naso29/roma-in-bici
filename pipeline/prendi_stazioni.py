"""Copia in ingresso/stazioni.csv l'elenco delle stazioni del lavoro sulla rete, senza gli appunti di lavoro.

Gli appunti sulla ricerca dei punti (colonne nota_sul_punto, data_street_view, file) non entrano nel repository:
servono solo a chi cerca i punti. Di loro resta la colonna senza_posto ("sì" dove entro 80 metri non è stato trovato un posto adatto).
Uso: python pipeline/prendi_stazioni.py [elenco di partenza]
"""
import re, sys
from pathlib import Path
import pandas as pd

RAD = Path(__file__).resolve().parent.parent
FUORI = ["nota_sul_punto", "data_street_view", "file"]

def senza_appunti(d):
    d = d.copy()
    if "nota_sul_punto" in d.columns and "punto" in d.columns:
        d["senza_posto"] = [("sì" if n.strip() else "no") if p == "indicativo" else "" for p, n in zip(d.punto, d.nota_sul_punto)]
    if "dove_esatto" in d.columns:
        d["dove_esatto"] = [re.sub(r"\s*\([^)]*Street View[^)]*\)", "", t) for t in d.dove_esatto]
    return d.drop(columns=[c for c in FUORI if c in d.columns])

if __name__ == "__main__":
    da = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/mnt/project-files/mappa-priorita/stazioni_rete_capillare.csv")
    d = senza_appunti(pd.read_csv(da, sep=";", encoding="utf-8-sig", dtype=str, keep_default_na=False))
    d.to_csv(RAD / "ingresso" / "stazioni.csv", sep=";", index=False, encoding="utf-8-sig", lineterminator="\r\n")
    print(len(d), "stazioni,", len(d.columns), "colonne; tolte:", ", ".join(FUORI))
