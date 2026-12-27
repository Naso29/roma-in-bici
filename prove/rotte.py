"""Sceglie le pagine da controllare con prove/giro.mjs: tutte quelle fisse e, per stazioni, zone e strade,
i casi più difficili dei dati di oggi (nomi più lunghi, parole più lunghe, più linee di autobus, punti indicativi)."""
import json, urllib.parse
from pathlib import Path
QUI = Path(__file__).parent; DATI = QUI.parent / "public" / "dati"
S = json.loads((DATI / "rete.json").read_text())["stazioni"]; Q = json.loads((DATI / "quartieri.json").read_text()); V = json.loads((DATI / "strade.json").read_text())
primi = lambda xs, k, n: sorted(xs, key=k, reverse=True)[:n]
parola = lambda t: max(len(w) for w in t.split())
st = {x["i"] for k, n in [(lambda x: len(x["n"]), 4), (lambda x: len(x["v"] or ""), 4), (lambda x: len(x.get("dv") or ""), 3), (lambda x: len(x["bus"]), 3), (lambda x: len(x["nd"]), 2),
                           (lambda x: len((x.get("cn") or [""])[0]), 3), (lambda x: parola(x["n"]), 3)] for x in primi(S, k, n)}
st |= {x["i"] for x in S if x.get("pt") == "i"} | {S[0]["i"]}
SQ = {x["i"]: x for x in S}; linee = lambda z: len({l for i in z["st"] for l in SQ[i]["bus"]}); ferro = lambda z: len({n[1] for i in z["st"] for n in SQ[i]["nd"]})
zone = {z["s"] for k, n in [(lambda z: len(z["n"]), 4), (lambda z: len(z["st"]), 2), (lambda z: parola(z["n"]), 2), (linee, 2), (ferro, 2), (lambda z: len(z["vz"]), 2)] for z in primi(Q, k, n)} | {z["s"] for z in [z for z in Q if "vic" in z][:2]}
vie = [v[0] for v in primi(V, lambda v: len(v[0]), 4) + primi([v for v in V if isinstance(v[2], list)], lambda v: len(v[2]), 2) + [v for v in V if not isinstance(v[2], list)][:2] + primi(V, lambda v: parola(v[0]), 2)]
rotte = ["", "#/proposta/", "#/metodo/"] + [f"#/municipio/{i}/" for i in range(1, 16)] + [f"#/stazione/{SQ[i]['s']}/" for i in sorted(st)] + [f"#/zona/{i}/" for i in sorted(zone)] + ["#/strada/" + urllib.parse.quote(v) + "/" for v in vie]
(QUI / "rotte.json").write_text(json.dumps(rotte, ensure_ascii=False)); print(len(rotte), "pagine")
