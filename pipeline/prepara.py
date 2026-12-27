#!/usr/bin/env python3
"""Dalla rete di stazioni proposta (ingresso/stazioni.csv) ai file che legge il sito (public/dati).

Si rilancia ogni volta che la rete cambia: python pipeline/prepara.py
- assegna stazioni e residenti ai nuovi quartieri del Comune (geo/quartieri.geojson);
- divide le stazioni in tre fasi: in ogni fase ogni municipio riceve un terzo delle sue stazioni,
  scelte una alla volta tra quelle che portano una stazione entro 300 metri a più residenti ancora scoperti;
  le stazioni a una fermata di metro o treno entrano tutte nella prima fase, in aggiunta;
- conta i residenti con una stazione entro 300 metri per città, municipio e quartiere (ISTAT 2021, punti a 50 m);
- cerca metro, treni e linee di bus vicino a ogni stazione;
- prepara l'indice delle strade per la ricerca."""
import json, math, re, sys, unicodedata
from datetime import date
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd, shapely
from pyproj import Transformer
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).parent))
from quartieri import nome as bel_nome

R = Path(__file__).parent.parent; ING = R / "ingresso"; GEO = R / "geo"; OUT = R / "public" / "dati"; OUT.mkdir(parents=True, exist_ok=True)
RAGGIO = 300.0        # una stazione "vicina": entro 300 metri in linea d'aria
RAGGIO_NODO = 200.0   # stazione "alla" fermata di metro o treno
RAGGIO_BUS = 150.0    # fermate di bus contate attorno a una stazione
RAGGIO_VIA = 150.0    # stazioni "lungo" una strada
BORDO = 100.0         # una stazione entro 100 metri dal confine conta anche per il quartiere accanto
T = Transformer.from_crs(4326, 32633, always_xy=True)
ROM = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"]
def scrivi(nome, obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":")); (OUT / nome).write_text(s, encoding="utf-8"); print(f"{nome}: {len(s) / 1024:.0f} KB")
def tondo(x, a): return int(round(float(x) / a) * a)

# ---------- ingressi
S = pd.read_csv(ING / "stazioni.csv", sep=";", decimal=",", encoding="utf-8-sig")
# nomi delle stazioni: accenti scritti con l'apostrofo e abbreviazioni dell'elenco fermate
def pulisci(t):
    t = re.sub(r"\bC\.Ne\b", "Circonvallazione", t); t = re.sub(r"\bCiv\. ", "Civico ", t); t = re.sub(r"\bMin\. ", "Ministero ", t)
    return re.sub(r"(?<![Dd])([aeiou])'(?= |/|$)", lambda m_: "àèìòù"["aeiou".index(m_.group(1))], t)
S["stazione"] = S.stazione.map(pulisci); S["via"] = S.via.map(pulisci)
n = len(S); SXY = np.c_[T.transform(S.longitudine.values, S.latitudine.values)]
z = np.load(GEO / "popolazione.npz"); PXY = np.c_[T.transform(z["lon"].astype(float), z["lat"].astype(float))]; pop = z["pop"].astype(float)
def per_indirizzo(nome):
    """Un nome come sta nell'indirizzo della sua pagina: "Ponte Milvio" diventa "ponte-milvio"."""
    return re.sub(r"[^a-z0-9]+", "-", "".join(c for c in unicodedata.normalize("NFD", nome.lower()) if unicodedata.category(c) != "Mn")).strip("-")
Q = gpd.read_file(GEO / "quartieri.geojson").to_crs(32633); nq = len(Q)
qt = shapely.STRtree(Q.geometry.values)
def quartiere_di(xy):
    """Indice del quartiere che contiene ogni punto; per i punti sulle strade di confine, il più vicino."""
    pts = shapely.points(xy); a, b = qt.query(pts, predicate="within"); out = np.full(len(xy), -1); out[a] = b
    for i in np.where(out < 0)[0]: out[i] = qt.nearest(pts[i])
    return out
pq = quartiere_di(PXY); sq = quartiere_di(SXY)
qmun = Q.mun.values.astype(int); pm = qmun[pq]; smun = qmun[sq]

# ---------- chi abita entro 300 metri da ogni stazione
tp = cKDTree(PXY); ts = cKDTree(SXY)
palla = [np.asarray(b, dtype=np.int64) for b in tp.query_ball_point(SXY, RAGGIO)]

# ---------- fermate di metro e stazioni dei treni (servono già per le fasi)
F = json.loads((ING / "ferro.json").read_text())
ALIAS = [(r" F\.S\.$", ""), (r"^S\.AGNESE", "SANT'AGNESE"), (r"^S\.M\. ", "SANTA MARIA "), (r"\bS\. ?", "SAN "), (r"^METRONIA$", "PORTA METRONIA"), (r"^COLOSSEO/FORI IMPERIALI$", "COLOSSEO")]
def nodi(lista, tipo):
    visti = {}
    for nome_, lon, lat in lista:
        u = nome_.upper()
        for da, a in ALIAS: u = re.sub(da, a, u)
        nm_ = re.sub(r"\((\w)", lambda m_: "(" + m_.group(1).upper(), bel_nome(u.strip()))   # stesso nome = stessa fermata (media dei punti): due fermate diverse vogliono nomi diversi, come La Giustiniana e La Giustiniana (Roma Nord)
        visti.setdefault(nm_, []).append((lon, lat))
    return [dict(t=tipo, n=k, x=float(np.mean([p[0] for p in v])), y=float(np.mean([p[1] for p in v]))) for k, v in sorted(visti.items())]
NODI = nodi(F["metro_st"], "M") + nodi(F["treno_st"], "T")
NXY = np.c_[T.transform([o["x"] for o in NODI], [o["y"] for o in NODI])]
dn = np.hypot(SXY[:, None, 0] - NXY[None, :, 0], SXY[:, None, 1] - NXY[None, :, 1])   # stazioni x nodi
ROMA = shapely.union_all(shapely.make_valid(gpd.read_file(GEO / "municipi.geojson").to_crs(32633).geometry.values)).buffer(50)
for o, dentro_ in zip(NODI, shapely.contains(ROMA, shapely.points(NXY))):
    if not dentro_: o["fuori"] = 1                               # fermata fuori dal comune (Pantano, capolinea della C): non entra nei conti
ACCANTO = dn <= RAGGIO_NODO                                      # stazione di bici accanto a una fermata: entro 200 m dal punto della fermata nei dati...
_treni = np.array([o["t"] == "T" for o in NODI])
for i in np.where(S.tipo.values == "treno")[0]:                 # ...oppure messa davanti all'ingresso di una stazione dei treni (tipo "treno", verificato dal lavoro sui punti esatti):
    ACCANTO[i, int(np.argmin(np.where(_treni, dn[i], np.inf)))] = True   # nelle stazioni grandi l'ingresso sta anche a più di 200 m dal punto dei dati (Ostia Antica, 214 m)
VICINA_A_NODO = ACCANTO[:, [j for j, o in enumerate(NODI) if not o.get("fuori")]].any(axis=1)   # stazione di bici entro 200 m da una fermata di metro o treno dentro Roma

# ---------- le tre fasi
CORSE_PER_BICI = 7    # ipotesi del lavoro sulla rete (mediana di sette città europee: 6,7)
QUOTA_1 = 0.4     # quota di stazioni di ogni municipio in prima fase
_obb = pd.read_csv(ING / "fase1_obbligatorie.csv", sep=";", encoding="utf-8-sig")
OBBLIGATORIA = S.ordine.isin(_obb.ordine).values                # stazioni che devono stare in prima fase: quelle dei poli principali
assert OBBLIGATORIA.sum() == len(_obb), "nell'elenco delle obbligatorie ci sono stazioni che la rete non ha più"
def fasi():
    """Prima fase: in ogni municipio quattro stazioni su dieci (QUOTA_1), così in tutta Roma restano sotto le 500 come ha chiesto Giovanni.
    Entrano per prime le stazioni obbligatorie (la più vicina a ogni fermata di metro e treno, ospedale, università e agli altri poli
    principali, e le 54 di primo livello del progetto del 2014: elenco in ingresso/fase1_obbligatorie.csv, scritto dal lavoro sulla rete),
    poi una stazione per ogni quartiere o rione che ne ha; il resto, come nelle altre due fasi, si sceglie una alla volta tra quelle
    che avvicinano più residenti ancora lontani. Dove le obbligatorie superano la quota del municipio, la prima fase è più grande."""
    nm = np.bincount(smun, minlength=16); fase = np.zeros(n, int); cop = np.zeros(len(pop), bool); preso = np.zeros(n, bool)
    guad = np.array([pop[b].sum() for b in palla])
    def prendi(i, k):
        preso[i] = True; fase[i] = k; cop[palla[i]] = True; guad[i] = -1
        for j in ts.query_ball_point(SXY[i], 2 * RAGGIO):
            if not preso[j]: guad[j] = pop[palla[j][~cop[palla[j]]]].sum()
    for i in np.where(OBBLIGATORIA)[0]: prendi(i, 1)
    for q in np.unique(sq):                                       # nessun quartiere o rione resta senza stazioni in prima fase
        ii = np.where(sq == q)[0]
        if Q.tipo.values[q] == "z" or preso[ii].any(): continue  # le zone senza residenti (parchi, aree di servizio) non contano
        prendi(int(ii[np.lexsort((S.ordine.values[ii], -guad[ii]))[0]]), 1)
    for k in (1, 2, 3):
        quota = np.floor(nm * (QUOTA_1 if k == 1 else k / 3) + 0.5).astype(int)
        while True:
            ok = ~preso & (np.bincount(smun[preso], minlength=16)[smun] < quota[smun])
            if not ok.any(): break
            prendi(int(np.argmax(np.where(ok, guad, -1))), k)
    return fase
fase = fasi()
coperto = np.zeros((3, len(pop)), bool)
for k in (1, 2, 3):
    for i in np.where(fase <= k)[0]: coperto[k - 1, palla[i]] = True
def somma(per, k, m): return np.bincount(per, weights=pop * coperto[k], minlength=m)

# ---------- metro, treni, bus: fasi e linee
for j, o in enumerate(NODI):
    vic = np.where(ACCANTO[:, j])[0]
    o["f"] = int(fase[vic].min()) if len(vic) else 0            # fase in cui arriva la prima stazione entro 200 m; 0 = mai
    o["s"] = int(S.ordine.values[vic[np.argmin(dn[vic, j])]]) if len(vic) else None
    o["x"], o["y"] = round(o["x"], 5), round(o["y"], 5)
    o["d"] = int(round(dn[:, j].min()))                          # metri dalla stazione di bici più vicina
ferm = json.loads((ING / "bus_fermate.json").read_text()); perc = json.loads((ING / "bus_percorsi.json").read_text())
fid = list(ferm); FXY = np.c_[T.transform([ferm[i][1] for i in fid], [ferm[i][2] for i in fid])]
linee_di = {}
for l, dd in perc.items():
    for ids in dd.values():
        for i in ids: linee_di.setdefault(i, set()).add(l)
tf = cKDTree(FXY)
def naturale(l): return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", l)]
bus = [sorted(set().union(*[linee_di.get(fid[j], set()) for j in tf.query_ball_point(SXY[i], RAGGIO_BUS)] or [set()]), key=naturale) for i in range(n)]

# ---------- stazioni
ll = lambda v: round(float(v), 5)
# ciclabili del Biciplan (Roma Servizi per la Mobilità, gennaio 2025): quelle di oggi, quelle finanziate o in cantiere ("breve"), quelle solo nel piano
C = json.loads((ING / "ciclabili.json").read_text())
def _linee(chiavi):
    ver = Transformer.from_crs(4326, 32633, always_xy=True); out = []
    for k_ in chiavi:
        for l in C[k_]:
            a = np.array(l); x_, y_ = ver.transform(a[:, 0], a[:, 1]); out.append(shapely.LineString(np.c_[x_, y_]))
    return shapely.STRtree(out)
RAGGIO_CICL = 200.0
_arr, _pia = _linee(["breve"]), _linee(["programmata", "pianificata"])
# 1 = una ciclabile finanziata o in cantiere entro 200 metri, 2 = una solo nel piano, 0 = nessuna
cic_prev = np.array([1 if len(_arr.query(g_, predicate="dwithin", distance=RAGGIO_CICL)) else 2 if len(_pia.query(g_, predicate="dwithin", distance=RAGGIO_CICL)) else 0 for g_ in shapely.points(SXY)])
# nome e stato della ciclabile prevista più vicina (ingresso/ciclabili_nomi.json: stesso strato, con il campo Nome e lo stato ATT_2025)
CN = json.loads((ING / "ciclabili_nomi.json").read_text(encoding="utf-8")) if (ING / "ciclabili_nomi.json").exists() else []
_ver = Transformer.from_crs(4326, 32633, always_xy=True)
def _geo(o): return shapely.MultiLineString([np.c_[_ver.transform(np.array(l)[:, 0], np.array(l)[:, 1])] for l in o["c"] if len(l) > 1])
_gn = [_geo(o) for o in CN]; _tn = shapely.STRtree(_gn) if CN else None
_VICINE = {"appaltata", "finanziata", "in realizzazione"}
def cicl_nome(g_, cp_):
    if not _tn or not cp_: return None
    cand = [(shapely.distance(g_, _gn[j]), j) for j in _tn.query(g_, predicate="dwithin", distance=RAGGIO_CICL) if (CN[j]["s"] in _VICINE) == (cp_ == 1) and CN[j]["n"]]
    if not cand: return None
    o = CN[min(cand)[1]]; return [o["n"], o["s"]]
_pts = shapely.points(SXY)
ST = []
for i, r in enumerate(S.itertuples()):
    vic = [(float(dn[i, j]), NODI[j]) for j in np.where(dn[i] <= RAGGIO)[0]]
    ST.append(dict(i=int(r.ordine), n=r.stazione, v=r.via, q=int(Q.id.values[sq[i]]), m=int(smun[i]), f=int(fase[i]), t=r.tipo, x=ll(r.longitudine), y=ll(r.latitudine),
        r=tondo(pop[palla[i]].sum(), 100), c=[int(r.quota_trasporto_pubblico), int(r.quota_residenti), int(r.quota_arrivi_2011), int(r.quota_luoghi)], ce=r.ciclabile_esistente_200m == "sì", cp=int(cic_prev[i]), cn=cicl_nome(_pts[i], int(cic_prev[i])),
        nd=[[o["t"], o["n"], tondo(d, 10)] for d, o in sorted(vic, key=lambda a: a[0])], bus=bus[i]))

# indirizzo della pagina di ogni stazione: il nome, senza "Stazione" davanti quando non crea doppioni ("Stazione Tiburtina" diventa "tiburtina")
_nomi = [per_indirizzo(o["n"]) for o in ST]; _corti = [re.sub(r"^stazione-(?=.)", "", s_) for s_ in _nomi]; _quanti = pd.Series(_corti).value_counts()
for o, lungo, corto in zip(ST, _nomi, _corti): o["s"] = corto if _quanti[corto] == 1 and not corto.isdigit() else lungo
assert len({o["s"] for o in ST}) == len(ST) and all(o["s"] and not o["s"].isdigit() for o in ST), "due stazioni con lo stesso indirizzo, o un indirizzo fatto di sole cifre"

# ---------- quartieri
USI = {"Agricoltura": "campagna", "Area verde": "parco", "Aree semi-naturali": "area naturale", "Cimitero": "cimitero", "Comprensorio Militare": "area militare", "Impianti": "zona industriale",
       "Istituto penitenziario": "carcere", "Luoghi di interesse": "luogo di cultura", "Servizi di pubblica": "servizi pubblici", "Trasporti": "trasporti e logistica", "Turismo": "sport e tempo libero"}
resq = np.bincount(pq, weights=pop, minlength=nq); copq = [somma(pq, k, nq) for k in range(3)]
spt = shapely.points(SXY); QU = []
cq = Q.geometry.representative_point().to_crs(4326); bq = Q.to_crs(4326).bounds.round(5).values
SLUG = [per_indirizzo(n_) for n_ in Q.nome.values]; assert len(set(SLUG)) == nq and all(SLUG), "due zone con lo stesso indirizzo"
for j, r in enumerate(Q.itertuples()):
    d = shapely.distance(r.geometry, spt); dentro = np.where(d <= BORDO)[0]; dentro = dentro[np.lexsort((S.stazione.values[dentro], fase[dentro]))]
    o = dict(id=int(r.id), n=r.nome, t=r.tipo, m=int(r.mun), res=tondo(resq[j], 100), cop=[tondo(copq[k][j], 100) for k in range(3)], st=[int(S.ordine.values[i]) for i in dentro], c=[ll(cq.iloc[j].x), ll(cq.iloc[j].y)], b=[float(v) for v in bq[j]])
    if isinstance(r.uso, str): o["uso"] = next((v for k, v in USI.items() if r.uso.startswith(k)), "zona non residenziale")
    if not len(dentro): k = int(np.argmin(d)); o["vic"] = [int(S.ordine.values[k]), tondo(d[k], 100)]
    # indirizzo della pagina e zone che toccano il confine (per i collegamenti tra le pagine)
    o["s"] = SLUG[j]; o["vz"] = [int(Q.id.values[k]) for k in sorted(set(qt.query(r.geometry, predicate="dwithin", distance=1).tolist()) - {j}, key=lambda k: Q.nome.values[k])]
    QU.append(o)

# ---------- municipi e città
resm = np.bincount(pm, weights=pop, minlength=16); copm = [somma(pm, k, 16) for k in range(3)]
MU = {m: dict(res=tondo(resm[m], 1000), cop=[tondo(copm[k][m], 1000) for k in range(3)], st=[int(((fase <= k) & (smun == m)).sum()) for k in (1, 2, 3)],
              quartieri=int(sum(1 for o in QU if o["m"] == m and o["t"] != "z")), serviti=[int(sum(1 for o in QU if o["m"] == m and o["t"] != "z" and any(fase[S.ordine.values == s][0] <= k for s in o["st"]))) for k in (1, 2, 3)]) for m in range(1, 16)}
CI = dict(res=tondo(pop.sum(), 1000), cop=[tondo((pop * coperto[k]).sum(), 1000) for k in range(3)], st=[int((fase <= k).sum()) for k in (1, 2, 3)],
          metro=[int(sum(1 for o in NODI if o["t"] == "M" and 0 < o["f"] <= k)) for k in (1, 2, 3)], metro_tot=sum(o["t"] == "M" and not o.get("fuori") for o in NODI),
          treno=[int(sum(1 for o in NODI if o["t"] == "T" and 0 < o["f"] <= k)) for k in (1, 2, 3)], treno_tot=sum(o["t"] == "T" and not o.get("fuori") for o in NODI),
          obbligatorie=int(OBBLIGATORIA.sum()),
          treno_vicine=sum(o["t"] == "T" and not o.get("fuori") and not o["f"] and o["d"] <= RAGGIO for o in NODI),   # senza stazione entro 200 m, ma con una entro 300
          con_bus=int(sum(1 for b in bus if b)), linee_bus=len(set().union(*map(set, bus))), linee_tot=len(perc), linee_senza=sorted(set(perc) - set().union(*map(set, bus)), key=naturale))
# ---------- stalli (facoltativi)
# ingresso/stalli.csv (ordine;stalli) e ingresso/stalli_nota.txt (su che cosa si basa la stima, una riga) arrivano dal lavoro sulla rete.
# I vecchi "stalli_indicativi" dell'elenco non si usano: erano potenziale^0,6 riportato agli 8.600 stalli annunciati dal Comune, senza guardare la strada.
STALLI = None
if (ING / "stalli.csv").exists():
    nota = (ING / "stalli_nota.txt").read_text(encoding="utf-8").strip() if (ING / "stalli_nota.txt").exists() else ""
    if not nota: sys.exit("ingresso/stalli.csv c'è ma manca ingresso/stalli_nota.txt: il sito deve dire su che cosa si basa la stima")
    sl = pd.read_csv(ING / "stalli.csv", sep=";", encoding="utf-8-sig").set_index("ordine").stalli
    manca = [o["i"] for o in ST if o["i"] not in sl.index]
    if manca: sys.exit(f"ingresso/stalli.csv: mancano {len(manca)} stazioni, per esempio {manca[:5]}")
    for o in ST: o["sl"] = int(sl[o["i"]])
    # dove starebbe la stazione e che cosa ne fissa la misura, se l'elenco lo dice: spazio trovato, via, limite (domanda, spazio, minimo)
    if {"spazio", "via_dello_spazio", "limite"} <= set(S.columns):
        dett = S.set_index("ordine"); testo = lambda v: " ".join(v.split()).rstrip(".") if isinstance(v, str) and v.strip() else None
        for o in ST:
            r_ = dett.loc[o["i"]]
            # punto: "esatto" o "da confermare" = cercato sulle foto aeree del Comune (colonna dove_esatto); "indicativo" = solo l'isolato, con la vecchia stima dello spazio
            pt = {"esatto": "e", "da confermare": "c"}.get(getattr(r_, "punto", None), "i") if "punto" in dett.columns else "i"
            if "punto" in dett.columns: o["pt"] = pt
            if pt != "i":
                o["dv"] = testo(re.sub(r"\s*\([^)]*Street View[^)]*\)", "", r_.dove_esatto)); o["lim"] = "s" if r_.limite == "spazio" else "m" if r_.limite == "minimo" else "d"
                if o["lim"] == "s": o["sn"] = int(r_.stalli_che_servono)
                if o["lim"] == "m" and r_.stalli_misurati < o["sl"]: o["mv"] = 1   # la fila misurata è più corta del minimo: non si sa se ci stanno tutti
                # gli appunti di lavoro sui punti non entrano nel repository (li toglie prendi_stazioni.py). Se l'elenco porta un "dubbio_in_breve" in italiano piano, il sito lo mostra
                if pt == "c" and "dubbio_in_breve" in dett.columns and testo(r_.dubbio_in_breve): o["nt"] = testo(r_.dubbio_in_breve)
                continue
            if "punto" in dett.columns: o["pi"] = "n" if r_.senza_posto == "sì" else "t"   # perché è ancora indicativo: nessun posto adatto entro 80 m, oppure davanti al treno e ancora da cercare
            misurato = "non misurato" not in str(r_.spazio)
            if misurato and isinstance(r_.spazio, str): o["sp"] = r_.spazio; o["sv"] = pulisci(r_.via_dello_spazio) if isinstance(r_.via_dello_spazio, str) else ""
            o["lim"] = "n" if not misurato else "s" if r_.limite == "spazio" else "m" if r_.limite == "minimo" else "d"
        if "punto" in dett.columns: CI["punti"] = [sum(o.get("pt") == k for o in ST) for k in "eci"]
    for m_, o in MU.items(): o["sl"] = [int(sum(x["sl"] for x in ST if x["m"] == int(m_) and x["f"] <= k)) for k in (1, 2, 3)]
    CI["sl"] = [int(sum(x["sl"] for x in ST if x["f"] <= k)) for k in (1, 2, 3)]; STALLI = nota
    # ingresso/confronto_citta.csv (dal lavoro sulla rete): quante bici servirebbero con il livello d'uso di ogni città che pubblica corse e residenti
    if (ING / "confronto_citta.csv").exists():
        cc = pd.read_csv(ING / "confronto_citta.csv", sep=";", decimal=",", encoding="utf-8-sig").dropna(subset=["corse_per_residente_giorno"])
        cc["bici_roma"] = CI["cop"][2] * cc.corse_per_residente_giorno / (cc.corse_giorno / cc.bici)
        cc = cc.sort_values("bici_roma"); corto = lambda n: n.split(",")[0]
        CI["uso"] = dict(citta=sorted(corto(n) for n in cc.citta), poco=[corto(cc.citta.iloc[0]), tondo(cc.bici_roma.iloc[0], 1000)], molto=[corto(cc.citta.iloc[-1]), tondo(cc.bici_roma.iloc[-1], 1000)],
                         corse=tondo(CI["sl"][2] / 2 * CORSE_PER_BICI, 1000), per_bici=CORSE_PER_BICI)
        print("uso:", CI["uso"])
    print("stalli:", CI["sl"], "|", nota)
# ---------- costi (facoltativi)
# ingresso/costi.xlsx arriva dal lavoro sui costi. Dal foglio "Ipotesi" si leggono costo per bici, quota pagata dagli utenti e sponsor
# (caso favorevole, centrale, sfavorevole) e si applicano alle bici di questa rete, come fa il foglio "Stima"; ingresso/costi_nota.txt dice su che cosa si basa.
if (ING / "costi.xlsx").exists() and CI.get("sl"):
    import openpyxl
    fo = openpyxl.load_workbook(ING / "costi.xlsx", data_only=True); ip = {}
    for r in fo["Ipotesi"].iter_rows(values_only=True):
        if isinstance(r[0], str): ip.setdefault(r[0].replace("’", "'"), [v for v in r[1:4] if isinstance(v, (int, float))])
    per_bici, quota, spons, resid = ip["Costo tutto compreso per bici, € l'anno"], ip["Quota pagata dagli utenti"], ip["Sponsor, € l'anno"], ip["Residenti di Roma"][0]
    bici_ = CI["sl"][2] / 2; costo = [bici_ * v for v in per_bici]; ut = [c_ * q_ for c_, q_ in zip(costo, quota)]; ci_ = [c_ - u_ - s_ for c_, u_, s_ in zip(costo, ut, spons)]
    CI["costi"] = dict(costo=[round(v) for v in costo], utenti=round(ut[1]), sponsor=round(spons[1]), citta=[round(v) for v in ci_], a_testa=round(ci_[1] / resid, 1), nota=(ING / "costi_nota.txt").read_text(encoding="utf-8").strip())
    print("costi:", CI["costi"])
scrivi("rete.json", dict(data=date.today().isoformat(), stalli_nota=STALLI, raggio=int(RAGGIO), raggio_nodo=int(RAGGIO_NODO), raggio_bus=int(RAGGIO_BUS), raggio_via=int(RAGGIO_VIA), bordo=int(BORDO), citta=CI, municipi=MU, stazioni=ST, nodi=NODI))
scrivi("quartieri.json", QU)

# ---------- confini per la mappa (alleggeriti insieme, così non si aprono buchi)
gq = Q.copy(); gq["geometry"] = shapely.coverage_simplify(shapely.make_valid(gq.geometry.values), 14); gq = gq.to_crs(4326)
scrivi("quartieri.geojson", {"type": "FeatureCollection", "features": [{"type": "Feature", "id": int(r.id), "properties": {"id": int(r.id), "n": r.nome, "t": r.tipo, "m": int(r.mun)}, "geometry": json.loads(shapely.to_geojson(shapely.set_precision(r.geometry, 1e-5)))} for r in gq.itertuples() if not r.geometry.is_empty]})
gm = gq.dissolve("mun").reset_index()
scrivi("municipi.geojson", {"type": "FeatureCollection", "features": [{"type": "Feature", "id": int(r.mun), "properties": {"id": int(r.mun), "n": "Municipio " + ROM[int(r.mun)]}, "geometry": json.loads(shapely.to_geojson(shapely.set_precision(r.geometry, 1e-5)))} for r in gm.itertuples()]})
scrivi("sfondo.json", dict(ciclabili=C["esistente"], in_arrivo=C["breve"], previste=C["programmata"] + C["pianificata"], metro=[dict(l=m_["l"][2:-1], c=m_["c"]) for m_ in F["metro"] if m_["l"].endswith("A")],
                           treni=F.get("treni", []), tram=F.get("tram", [])))   # linee di treni e tram: le aggiunge pipeline/linee_ferro.py

# ---------- strade: per ogni nome, le stazioni lungo la strada o la più vicina
# Overture ha anche sentieri, piste da mountain bike e nomi in inglese: restano solo i nomi che cominciano come una strada
TIPI = "via|viale|vialetto|vicolo|vicoletto|piazza|piazzale|piazzetta|largo|lungotevere|lungomare|lungolago|corso|circonvallazione|salita|borgo|borghetto|ponte|galleria|rampa|passeggiata|traversa|strada|stradone|clivo|scalinata|scalea|viadotto|cavalcavia|tangenziale|arco|rotonda|foro|porta|belvedere|passetto|campo|riva|ripa|scalo|traforo|corsia|lungotevere"
V = pd.read_parquet(GEO / "strade.parquet"); V = V[V.nome.str.match(rf"^({TIPI}) \S", case=False) & ~V.nome.str.contains("VARIANTE|pathway")].copy()
V["nome"] = V.nome.str[0].str.upper() + V.nome.str[1:]; V["lung"] = shapely.length(shapely.from_wkb(V.wkb.values))
V = V[~V.nome.str.isupper()].sort_values("lung", ascending=False).drop_duplicates("nome"); geom = shapely.from_wkb(V.wkb.values); righe = []
medio = shapely.line_interpolate_point(np.array([g if g.geom_type == "LineString" else max(g.geoms, key=lambda a: a.length) for g in geom]), 0.5, normalized=True)
mq = quartiere_di(shapely.get_coordinates(medio)); inv = Transformer.from_crs(32633, 4326, always_xy=True)
stt = shapely.STRtree(spt)
for j, g in enumerate(geom):
    vic = stt.query(g, predicate="dwithin", distance=RAGGIO_VIA)
    if len(vic): vic = vic[np.lexsort((S.stazione.values[vic], fase[vic]))]; rif = [int(S.ordine.values[i]) for i in vic]
    else: k = int(stt.nearest(g)); rif = -int(S.ordine.values[k])                      # nessuna lungo la strada: la più vicina, con il segno meno
    b = shapely.bounds(g); x0, y0 = inv.transform(b[0], b[1]); x1, y1 = inv.transform(b[2], b[3])
    # nome, quartiere del punto di mezzo, stazioni, distanza della più vicina, riquadro
    righe.append([V.nome.values[j], int(Q.id.values[mq[j]]), rif, tondo(shapely.distance(g, spt[stt.nearest(g)]), 50) if not len(vic) else 0, round(x0, 4), round(y0, 4), round(x1, 4), round(y1, 4)])
righe.sort(key=lambda r: r[0].lower())
scrivi("strade.json", righe)
(ING.parent / "uscita").mkdir(exist_ok=True)
pd.DataFrame(dict(ordine=S.ordine.values, stazione=S.stazione.values, municipio=[ROM[int(m_)] for m_ in smun], fase=fase)).to_csv(ING.parent / "uscita" / "fasi_per_municipio.csv", sep=";", index=False, encoding="utf-8-sig")

# ---------- riepilogo a schermo
print("fasi:", np.bincount(fase)[1:], "| residenti entro 300 m:", CI["cop"], "su", CI["res"], "|", [round(100 * c / CI["res"]) for c in CI["cop"]], "%")
print("metro", CI["metro"], "su", CI["metro_tot"], "| treni", CI["treno"], "su", CI["treno_tot"], "| stazioni con bus", CI["con_bus"], "linee", CI["linee_bus"], "su", CI["linee_tot"])
print(pd.DataFrame([dict(mun=ROM[m], res=o["res"], st=o["st"], cop=o["cop"], pct=[round(100 * c / o["res"]) for c in o["cop"]], q=o["quartieri"], serviti=o["serviti"]) for m, o in MU.items()]).to_string(index=False))
print("quartieri e rioni senza stazioni:", sum(1 for o in QU if o["t"] != "z" and not o["st"]), "su", sum(1 for o in QU if o["t"] != "z"), "| strade:", len(righe), "di cui con stazioni", sum(isinstance(r[2], list) for r in righe))
