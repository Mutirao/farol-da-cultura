#!/usr/bin/env python3
"""Auditoria de um feed GTFS (só stdlib). Uso: auditar_gtfs.py feed.zip [saida.json]
Mede: estrutura, validade do calendário, integridade referencial, qualidade de coordenadas,
perfil operacional por data (primeira/última saída) e cobertura ao redor de polos culturais."""
import sys, zipfile, csv, io, json, math, statistics, collections, datetime as dt

HOJE = dt.date.today()
z = zipfile.ZipFile(sys.argv[1])
nomes = {n.rsplit("/", 1)[-1]: n for n in z.namelist() if not n.endswith("/")}

def ler(fn):
    if fn not in nomes:
        return iter(())
    return csv.DictReader(io.TextIOWrapper(z.open(nomes[fn]), encoding="utf-8-sig", newline=""))

def hhmm(s):
    return None if s is None else f"{int(s)//3600:02d}:{int(s)%3600//60:02d}"

def segs(t):
    t = (t or "").strip()
    if not t:
        return None
    try:
        h, m, s = t.split(":")
        return int(h) * 3600 + int(m) * 60 + int(s)
    except ValueError:
        return -1

def data(s):
    return dt.datetime.strptime(s, "%Y%m%d").date()

def hav(la1, lo1, la2, lo2):
    p = math.pi / 180
    a = math.sin((la2 - la1) * p / 2) ** 2 + math.cos(la1 * p) * math.cos(la2 * p) * math.sin((lo2 - lo1) * p / 2) ** 2
    return 12742000 * math.asin(math.sqrt(a))

R = {"medido_em": str(HOJE), "arquivo": sys.argv[1]}
R["arquivos_bytes"] = {n: z.getinfo(nomes[n]).file_size for n in sorted(nomes)}
R["colunas"] = {}
for n in sorted(nomes):
    if n.endswith(".txt"):
        R["colunas"][n] = next(csv.reader(io.TextIOWrapper(z.open(nomes[n]), encoding="utf-8-sig", newline="")), [])

R["feed_info"] = list(ler("feed_info.txt"))[:1]
R["agencias"] = [(a.get("agency_id"), a.get("agency_name")) for a in ler("agency.txt")]
routes = {r["route_id"]: r for r in ler("routes.txt")}
R["rotas"] = {"total": len(routes), "tipos": collections.Counter(r.get("route_type") for r in routes.values()),
              "nomes_curtos_unicos": len({r.get("route_short_name") for r in routes.values()}),
              "exemplos": [(r.get("route_short_name"), (r.get("route_long_name") or "")[:48]) for r in list(routes.values())[:5]]}

# --- calendário
cal = {}
for r in ler("calendar.txt"):
    cal[r["service_id"]] = (data(r["start_date"]), data(r["end_date"]),
                            [r[k] == "1" for k in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")])
cd = collections.defaultdict(dict)
for r in ler("calendar_dates.txt"):
    cd[data(r["date"])][r["service_id"]] = r["exception_type"]
_c = {}
def ativos(d):
    if d in _c:
        return _c[d]
    s = {sid for sid, (a, b, w) in cal.items() if a <= d <= b and w[d.weekday()]}
    for sid, t in cd.get(d, {}).items():
        (s.add if t == "1" else s.discard)(sid)
    _c[d] = s
    return s
varre = [HOJE + dt.timedelta(i) for i in range(-900, 600)]
com = [d for d in varre if ativos(d)]
fut = [d for d in com if d >= HOJE]
R["calendario"] = {"servicos_em_calendar": len(cal), "calendar_start_min": min((v[0] for v in cal.values()), default=None),
                   "calendar_end_max": max((v[1] for v in cal.values()), default=None),
                   "calendar_dates_linhas": sum(len(v) for v in cd.values()),
                   "calendar_dates_min": min(cd, default=None), "calendar_dates_max": max(cd, default=None),
                   "primeiro_dia_com_servico": com[0] if com else None, "ultimo_dia_com_servico": com[-1] if com else None,
                   "dias_ate_vencer(negativo=vencido)": (com[-1] - HOJE).days if com else None,
                   "dias_sem_servico_dentro_da_validade": sum(1 for d in varre if com and com[0] <= d <= com[-1] and not ativos(d))}

# --- viagens / shapes / paradas
trips = {t["trip_id"]: (t["route_id"], t["service_id"], t.get("direction_id", ""), t.get("shape_id", "")) for t in ler("trips.txt")}
shape_ids, shape_pts = set(), 0
for s in ler("shapes.txt"):
    shape_ids.add(s["shape_id"]); shape_pts += 1
stops_rows = list(ler("stops.txt"))
stops = {s["stop_id"]: s for s in stops_rows}
lat_lon, invalidas, zero, fora = {}, 0, 0, 0
for sid, s in stops.items():
    try:
        la, lo = float(s["stop_lat"]), float(s["stop_lon"])
    except (ValueError, KeyError):
        invalidas += 1; continue
    lat_lon[sid] = (la, lo)
    if la == 0 and lo == 0: zero += 1
    elif not (-4.05 <= la <= -3.55 and -38.85 <= lo <= -38.25): fora += 1
las = [v[0] for v in lat_lon.values()]; los = [v[1] for v in lat_lon.values()]
R["paradas"] = {"linhas": len(stops_rows), "ids_unicos": len(stops), "coord_invalidas": invalidas, "coord_zero": zero,
                "fora_da_RMF": fora, "bbox": [min(las), max(las), min(los), max(los)] if las else None,
                "com_stop_code": sum(1 for s in stops.values() if (s.get("stop_code") or "").strip()),
                "tipos": collections.Counter(s.get("location_type", "") or "0" for s in stops.values()),
                "nomes_com_encoding_quebrado": sum(1 for s in stops.values() if "Ã" in (s.get("stop_name") or "") or "\ufffd" in (s.get("stop_name") or ""))}

# --- polos culturais (coordenadas APROXIMADAS, raio de 400 m; a parada mais próxima valida o ponto)
VENUES = {"Centro Dragão do Mar": (-3.7219, -38.5195), "Theatro José de Alencar": (-3.7285, -38.5258),
          "Praça do Ferreira": (-3.7273, -38.5267), "Arena Castelão": (-3.8069, -38.5229),
          "Beira-Mar / Mucuripe": (-3.7250, -38.4980)}
s2v, near = collections.defaultdict(list), {}
for v, (la, lo) in VENUES.items():
    c = sorted((hav(la, lo, *ll), sid) for sid, ll in lat_lon.items())
    near[v] = c[:1]
    for dm, sid in c:
        if dm > 400: break
        s2v[sid].append(v)

# --- stop_times (streaming)
agg, hits, usados = {}, collections.defaultdict(list), set()
n_st = orf_trip = orf_stop = ruins = faltando = 0
for r in ler("stop_times.txt"):
    n_st += 1
    tid, sid = r["trip_id"], r["stop_id"]
    usados.add(sid)
    if tid not in trips: orf_trip += 1
    if sid not in stops: orf_stop += 1
    try: seq = int(r["stop_sequence"])
    except (ValueError, KeyError): seq = -1
    arr, dep = segs(r.get("arrival_time")), segs(r.get("departure_time"))
    if arr == -1 or dep == -1:
        ruins += 1; continue
    if arr is None and dep is None: faltando += 1
    t = dep if dep is not None else arr
    a = arr if arr is not None else dep
    g = agg.get(tid)
    if g is None: agg[tid] = [seq, t, seq, a, 1, 0, a]
    else:
        if seq < g[0]: g[0], g[1] = seq, t
        if seq > g[2]: g[2], g[3] = seq, a
        g[4] += 1
        if a is not None and g[6] is not None and a < g[6]: g[5] += 1
        if a is not None: g[6] = a
    if sid in s2v and t is not None:
        for v in s2v[sid]: hits[v].append((tid, t))
R["stop_times"] = {"linhas": n_st, "trip_inexistente": orf_trip, "stop_inexistente": orf_stop, "horario_malformado": ruins,
                   "sem_horario_algum": faltando, "viagens_sem_stop_times": sum(1 for t in trips if t not in agg),
                   "viagens_com_menos_de_2_paradas": sum(1 for g in agg.values() if g[4] < 2),
                   "viagens_com_horario_retrocedendo": sum(1 for g in agg.values() if g[5]),
                   "paradas_nunca_usadas": len(stops) - len(usados & set(stops))}
R["viagens"] = {"total": len(trips), "sem_shape_no_arquivo": sum(1 for v in trips.values() if v[3] and v[3] not in shape_ids),
                "sem_shape_id": sum(1 for v in trips.values() if not v[3]), "shapes": len(shape_ids), "pontos_de_shape": shape_pts,
                "service_id_fora_do_calendario": sum(1 for v in trips.values() if v[1] not in cal and not any(v[1] in d for d in cd.values())),
                "rotas_sem_viagem": len(set(routes) - {v[0] for v in trips.values()}),
                "direcoes": collections.Counter(v[2] or "-" for v in trips.values())}
R["frequencies_linhas"] = sum(1 for _ in ler("frequencies.txt"))
R["tarifas"] = [dict(list(r.items())[:6]) for r in list(ler("fare_attributes.txt"))[:8]]
R["fare_rules_linhas"] = sum(1 for _ in ler("fare_rules.txt"))

# --- perfil operacional por data
EXPIRADO = not fut
def prox(wd):
    # feed vencido: usa os últimos dias válidos (mede a forma da grade, não a atualidade)
    d = com[-1] if EXPIRADO and com else HOJE + dt.timedelta(1)
    while d.weekday() != wd: d += dt.timedelta(-1 if EXPIRADO else 1)
    return d
OP = {"terça": prox(1), "sábado": prox(5), "domingo": prox(6)}
R["referencia_operacional"] = "feed VENCIDO: últimos dias válidos" if EXPIRADO else "próximos dias a partir de hoje"
R["servicos_calendar"] = {k: [str(v[0]), str(v[1]), "".join("1" if x else "0" for x in v[2])] for k, v in cal.items()}
R["calendar_dates"] = {str(d): v for d, v in sorted(cd.items())}
CHAVE = dict(OP); CHAVE.update({"31/12": dt.date(2026, 12, 31), "01/01": dt.date(2027, 1, 1)})
for i, n in enumerate(["sáb", "dom", "seg", "ter", "qua"]): CHAVE[f"carnaval27-{n}"] = dt.date(2027, 2, 6 + i)
def perfil(d):
    act = ativos(d); por = collections.defaultdict(list); n = 0
    for tid, (rid, sid, _, _) in trips.items():
        g = agg.get(tid)
        if sid in act and g and g[1] is not None: por[rid].append(g[1]); n += 1
    ult = [max(v) for v in por.values()]; pri = [min(v) for v in por.values()]
    return {"servicos": len(act), "viagens": n, "linhas_operando": len(por),
            "ultima_saida_mediana": hhmm(statistics.median(ult)) if ult else None,
            "linhas_com_saida_apos_22h": sum(u >= 79200 for u in ult), "linhas_com_saida_apos_meia_noite": sum(u >= 86400 for u in ult),
            "primeira_saida_mediana": hhmm(statistics.median(pri)) if pri else None,
            "ultima_saida_global": hhmm(max(ult)) if ult else None}
R["cobertura_por_data"] = {f"{k} {d}": ({"servicos": len(ativos(d))} if not ativos(d) else perfil(d)) for k, d in CHAVE.items()}
R["perfil_operacional"] = {f"{k} {d}": perfil(d) for k, d in OP.items()}

def nome(rid):
    r = routes.get(rid, {}); return r.get("route_short_name") or rid
R["polos"] = {}
for v in VENUES:
    h = hits[v]
    res = {"parada_mais_proxima": (stops[near[v][0][1]].get("stop_name"), round(near[v][0][0])) if near[v] else None,
           "linhas_no_raio": len({trips[t][0] for t, _ in h if t in trips})}
    for k, d in OP.items():
        act = ativos(d); por = {}
        for t, s in h:
            if t in trips and trips[t][1] in act:
                r = trips[t][0]; por[r] = max(por.get(r, -1), s)
        top = sorted(por.items(), key=lambda x: -x[1])[:3]
        res[k] = {"linhas": len(por), "ultima_saida_no_raio": hhmm(max(por.values())) if por else None,
                  "linhas_apos_22h": sum(s >= 79200 for s in por.values()), "mais_tarde": [(nome(r), hhmm(s)) for r, s in top]}
    R["polos"][v] = res
print(json.dumps(R, ensure_ascii=False, indent=1, default=str))
if len(sys.argv) > 2: json.dump(R, open(sys.argv[2], "w"), ensure_ascii=False, indent=1, default=str)
