"""FAA CIFP (ARINC 424) -> the RNAV (GPS), ILS and localizer approaches of the airports in one area, with their stations and the map around them.
Every leg is kept, including legs with no fix (CA) and holds. Left out: RNAV (RNP), VOR, NDB, TACAN and high-altitude approaches.
Usage: python3 -I tools/build_nav.py <FAACIFP18> <AIRPORT[,AIRPORT...]> <cycle> <effective> <expires> <out.json>
SPDX-License-Identifier: GPL-2.0-or-later"""
import json, math, re, sys
src, apts, cycle, eff, exp, out = sys.argv[1:7]
apts = apts.split(",")
L = [l.rstrip("\r\n") for l in open(src, encoding="latin1") if l.startswith("S")]

def co(s):
    if not re.match(r"^[NSEW]\d{8,9}$", s): return None
    n = len(s) - 6
    v = int(s[1:n]) + int(s[n:n+2]) / 60 + int(s[n+2:]) / 360000
    return round(-v if s[0] in "SW" else v, 7)

def deg(s, n):
    """Path-point position: hemisphere, degrees, minutes, seconds to four decimals."""
    v = int(s[1:n+1]) + int(s[n+1:n+3]) / 60 + int(s[n+3:]) / 36000000
    return round(-v if s[0] in "SW" else v, 8)

def ll(l, a=32):
    p = co(l[a:a+9]), co(l[a+9:a+19])
    return None if None in p else p

num = lambda s, d=1: int(s) / d if s.strip().isdigit() else None
pos, bases, runways, procs, near, fields, ways, fas, rings, routes, locs, declin = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
for l in L:
    if len(l) < 100: continue
    if l[4:6] == "EA" and ll(l):
        pos["EA", l[13:18].strip(), l[19:21]] = ll(l); near["FIX", l[13:18].strip(), ll(l)] = None
    elif l[4:6] == "D " and ll(l):
        pos["D ", l[13:17].strip(), l[19:21]] = ll(l); near["VOR", l[13:17].strip(), ll(l)] = dict(
            freq="%.2f" % (int(l[22:27]) / 100), magVar=(1 if l[74] == "E" else -1) * int(l[75:79]) / 10, cls=l[29],   # T, L or H
            **(dict(elev=int(l[79:84])) if l[79:84].strip() else {}))
        declin[l[13:17].strip(), l[19:21]] = (1 if l[74] == "E" else -1) * int(l[75:79]) / 10
    if l[4] == "P" and l[12] == "A" and ll(l): fields[l[6:10].strip()] = dict(name=l[93:123].strip(), lat=ll(l)[0], lon=ll(l)[1], elev=int(l[56:61]))
    if l[4] == "P" and l[12] == "G" and l[22:27].isdigit(): ways.setdefault(l[6:10].strip(), {})[l[13:18].strip()[2:]] = (int(l[22:27]), int(l[77:80] or 0), ll(l))
    if l[4:6] == "UC" and l[16] in "BCD":                                    # Class B, C and D boundaries, one ring per area
        rings.setdefault((l[16], l[9:14].strip(), l[19]), []).append(l)
    if l[4:6] == "ER": routes.setdefault(l[13:18].strip(), []).append(l)
    if l[4] == "P" and l[6:10] in apts and l[12] == "P" and l[26] == "1":      # path points: the exact LPV final approach
        # Threshold and flight path alignment points; course width each side at the threshold (m); crossing height (ft).
        fas[l[6:10] + "/" + l[19:24].strip()] = dict(ltp=[deg(l[37:48], 2), deg(l[48:60], 3)], gpa=int(l[66:70]) / 100, fpap=[deg(l[70:81], 2), deg(l[81:93], 3)],
                                     width=int(l[93:98]) / 100, tch=round(int(l[102:108]) / 10 * (3.28084 if l[108] == "M" else 1), 1))
    if l[4:6] in ("EA", "D ", "UC", "ER"): continue
    if l[4] == "P" and l[6:10] in apts:
        s, apt = l[12], l[6:10]
        if s == "A" and ll(l):
            v = l[51:56]
            bases[apt] = dict(id=apt, name=l[93:123].strip(), lat=ll(l)[0], lon=ll(l)[1], elev=int(l[56:61]),
                              magVar=(1 if v[0] == "E" else -1) * int(v[1:]) / 10)
        elif s == "I" and ll(l):                                              # localizer, and its glideslope if it has one
            g = (co(l[55:64]), co(l[64:74]))
            locs[l[13:17].strip()] = dict(airport=apt, freq=int(l[22:27]) / 100, runway=l[27:32].strip(), lat=ll(l)[0], lon=ll(l)[1], course=int(l[51:55]) / 10,
                magVar=(1 if l[90] == "E" else -1) * int(l[91:95]) / 10, width=int(l[83:87]) / 100,
                **({} if None in g else dict(gs=dict(lat=g[0], lon=g[1], angle=int(l[87:90]) / 100, tch=int(l[95:97]), elev=int(l[97:102])))))
        elif s in "CGN" and ll(l):
            pos["P" + s, l[13:18].strip(), apt] = ll(l)
            if s == "C": near["FIX", l[13:18].strip(), ll(l)] = None
            if s == "G":
                runways[apt + "/" + l[13:18].strip()] = dict(lat=ll(l)[0], lon=ll(l)[1], length=int(l[22:27]), course=num(l[27:31], 10),
                    elev=int(l[66:71]), displaced=int(l[71:75] or 0), tch=int(l[75:77]))
KINDS = dict(R="RNAV (GPS)", I="ILS", L="LOC")
def title(c):
    """R29R, I29RY, R05-Z: a runway, and a letter when there are several. RNV-B: circling only."""
    if not c[1:3].isdigit(): return KINDS[c[0]] + "-" + c[4]
    return KINDS[c[0]] + (" " + c[4] if c[4:5].isalpha() else "") + " RWY " + c[1:4].rstrip("- ")
service = {}                                                               # from the approach's second record: is LPV authorized
for l in L:
    if len(l) < 100 or l[4] != "P" or l[6:10] not in apts or l[12] != "F" or l[13] not in KINDS or l[38] not in "012": continue
    apt, code = l[6:10], l[13:19].strip(); key = apt + "/" + code
    if l[38] == "2":
        if l[40:69].split() and l[19] == "R": service[key] = "LPV" if "ALPV" in l[40:90] else "LNAV"
        continue
    p = procs.setdefault(key, dict(airport=apt, name=title(code), runway=None, transitions={}, legs=[]))
    fix, sec = l[29:34].strip(), l[36:38]
    g = dict(type=l[47:49])
    if fix:
        q = pos.get((sec, fix, apt if sec[0] == "P" else l[34:36]))
        if not q: sys.exit(f"no position for {fix}")
        g.update(fix=fix, lat=q[0], lon=q[1])
    if g["type"] == "FC": g["region"] = l[34:36]
    if num(l[70:74]) is not None: g["course"] = num(l[70:74], 10)          # magnetic
    if l[13] != "R" and l[78:80] == "PI" and l[19] == l[13]: p["localizer"] = l[50:54].strip()
    # A course along a VOR's radial is measured from that station's own north, which can be degrees off today's variation.
    if g["type"] == "CF" and l[78:80] == "D ": g["magVar"] = declin[l[50:54].strip(), l[54:56]]
    # The hold at the end of that radial, flown either way along it, is measured the same way.
    if g["type"] == "HM" and p["legs"] and p["legs"][-1].get("fix") == fix and "magVar" in p["legs"][-1] and abs((p["legs"][-1]["course"] - g["course"] + 90) % 180 - 90) < 1: g["magVar"] = p["legs"][-1]["magVar"]
    if l[74] == "T": g["minutes"] = num(l[75:78], 10)
    elif num(l[74:78]) is not None: g["distance"] = num(l[74:78], 10)
    if l[43] in "LR": g["turn"] = l[43]
    if num(l[84:89]) is not None: g["alt"] = int(l[84:89]); g["altKind"] = {"+": "above", "-": "below", "V": "above", "H": "above", "J": "above"}.get(l[82], "at")
    if l[82] == "V" and num(l[89:94]) is not None: g["pathAlt"] = int(l[89:94])   # glidepath altitude at a stepdown fix
    if l[102:106].strip().lstrip("-").isdigit(): g["gpa"] = abs(int(l[102:106])) / 100
    c = l[42]
    if l[19] == l[13]:
        g["role"] = {"I": "IF", "F": "FAF", "M": "MAP", "S": "STEP"}.get(c)
        if g["role"] is None: del g["role"]
        p["legs"].append(g)
    else: p["transitions"].setdefault(l[20:25].strip(), []).append(g)
flat = lambda q, b: 60 * math.hypot(q[0] - b["lat"], (q[1] - b["lon"]) * math.cos(math.radians(b["lat"])))
nm = lambda q: min(flat(q, b) for b in bases.values())
for key, p in procs.items():
    # FC is a course from a fix for so many miles, always followed here by the same course into the next fix. One straight leg, so keep it as one.
    for legs in [p["legs"], *p["transitions"].values()]:
        for i, g in enumerate(legs):
            if g["type"] != "FC": continue
            n = legs[i + 1]
            if n["type"] != "CF" or n["course"] != g["course"]: sys.exit(f"{key}: FC leg not followed by the same course")
            n["distance"] = round(n["distance"] + g["distance"], 1); n["magVar"] = declin[g["fix"], g.pop("region")]
            g["type"] = "IF"; g.pop("course"); g.pop("distance")
        for g in legs: g.pop("region", None)
    end = next(g for g in p["legs"] if g.get("role") == "MAP")
    # Circling only: no runway of its own. The nearest runway end stands in for its height.
    p["runway"] = apt_rw if (apt_rw := p["airport"] + "/" + end["fix"]) in runways else min((k for k in runways if k.startswith(p["airport"])), key=lambda k: flat((end["lat"], end["lon"]), runways[k]))
    if "RNAV" in p["name"]: p["service"] = "LPV" if service.get(key) == "LPV" else "LNAV+V" if end.get("gpa") and "RWY" in p["name"] else "LNAV"
points = [dict(id=i, type=t, lat=q[0], lon=q[1], **(f or {})) for (t, i, q), f in near.items() if nm(q) < (100 if t == "VOR" else 45)]
def pairs(r):
    out = {}
    for a, (n, w, q) in r.items():
        b = "%02d%s" % ((int(a[:2]) + 17) % 36 + 1, {"L": "R", "R": "L"}.get(a[2:], a[2:]))
        out["-".join(sorted([a, b]))] = dict(length=n, width=w, surface="", ends=[list(q), list(r[b][2])] if b in r else [])
    return [dict(id=k, **v) for k, v in sorted(out.items(), key=lambda x: -x[1]["length"])]
airports = [dict(id=k, **f, runways=pairs(ways[k])) for k, f in fields.items() if nm((f["lat"], f["lon"])) < 45 and k in ways]
# Airspace: straight lines, and arcs drawn as short lines about their center. ARINC 424: each record starts at its own point and
# its boundary code says how to reach the next one (G great circle, R clockwise arc, L counterclockwise arc, C circle; E returns to the start).
def ring(rs):
    pts = []
    for i, l in enumerate(rs):
        via, a, b = l[30], ll(l), ll(rs[(i + 1) % len(rs)])
        if via in "CRL":
            c, r = ll(l, 51), int(l[70:74]) / 10
            cs = math.cos(math.radians(c[0]))
            ang = lambda q: math.degrees(math.atan2((q[1] - c[1]) * cs, q[0] - c[0])) % 360
            put = lambda d: pts.append([round(c[0] + r / 60 * math.cos(math.radians(d)), 5), round(c[1] + r / 60 * math.sin(math.radians(d)) / cs, 5)])
            if via == "C":
                for d in range(0, 360, 5): put(d)
                continue
            s, sweep = ang(a), (ang(b) - ang(a)) % 360 if via == "R" else -((ang(a) - ang(b)) % 360)
            pts.append([round(v, 5) for v in a])
            for k in range(1, max(2, round(abs(sweep) / 5))): put(s + sweep * k / max(2, round(abs(sweep) / 5)))
        elif via in "GH": pts.append([round(v, 5) for v in a])
        else: sys.exit(f"airspace boundary {via} not handled")
    return pts
def foot(s): return 0 if s.strip() in ("GND", "SFC") else int(s)
airspaces = []
for (cls, name, area), rs in rings.items():
    rs = [l for l in rs if l[24] in "01"]
    r = ring(rs)
    if min(nm(q) for q in r) < 60: airspaces.append(dict(cls=cls, id=name, floor=foot(rs[0][81:86]), top=foot(rs[0][87:92]), rings=[r]))
# Airways: the parts within reach, broken where the record says the route is not continuous. V and T routes are low, J and Q high.
airways, seen = [], {(p["id"]): (p["lat"], p["lon"]) for p in points}
for a in airports: seen[a["id"]] = (a["lat"], a["lon"])
for rid, rs in sorted(routes.items()):
    run = []
    def flush():
        if len(run) > 1: airways.append(dict(id=rid, type="LO" if rid[0] in "VT" else "HI", points=[i for i, _, _ in run]))
        for i, t, q in run if len(run) > 1 else []:
            if seen.setdefault(i, q) != q: sys.exit(f"two different places named {i}")
            if not any(p["id"] == i for p in points): points.append(dict(id=i, type=t, lat=q[0], lon=q[1]))
        run.clear()
    if rid[0] not in "VTJQ": continue
    for l in sorted((l for l in rs if l[38] in "01"), key=lambda l: l[25:29]):
        fix, sec = l[29:34].strip(), l[36:38]
        q = pos.get((sec, fix, l[34:36]))
        if not q or nm(q) > 70: flush()
        else: run.append((fix, "VOR" if sec == "D " else "FIX", q))
        if l[40] == "E": flush()
    flush()
for r, f in fas.items(): runways[r]["fas"] = f
for p in points:                                                           # VORs added by an airway get their station details too
    if p["type"] == "VOR" and "freq" not in p: p.update(near.get(("VOR", p["id"], (p["lat"], p["lon"]))) or {})
json.dump(dict(source="FAA CIFP", cycle=cycle, effective=eff, expires=exp, bases=bases, runways=runways, localizers=locs, procedures=procs, points=points, airports=airports, airspaces=airspaces, airways=airways), open(out, "w"), separators=(',', ':'))
print(len(points), "points", len(airports), "airports", len(airways), "airway parts", len(airspaces), "airspace areas")
for k, p in procs.items(): print(k, p["name"], p["runway"], p.get("service", p.get("localizer")), list(p["transitions"]))
