"""Fabrique les calendriers auxquels on s'abonne (fichiers .ics), à partir du résumé extrait par outil/extraire-seo.py.

  calendrier/frontenis-france.ics   toutes les compétitions et les dates limites d'inscription
  calendrier/joueur-<id>.ics        les parties d'un joueur (heure, adversaire, lieu) et ses étapes

Usage : python3 outil/calendriers.py /tmp/seo.json <racine du dépôt>

Un horaire modifié garde le même identifiant (UID) : le téléphone de l'abonné corrige l'événement au lieu d'en ajouter un.
Les parties déjà jouées restent dans le calendrier. Un fichier n'est réécrit que si son contenu change.
"""
import datetime, hashlib, json, os, re, sys

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/seo.json"
ROOT = sys.argv[2] if len(sys.argv) > 2 else "."
D = json.load(open(SRC, encoding="utf-8"))
OUT = os.path.join(ROOT, "calendrier")
NOW = datetime.datetime.now(datetime.timezone.utc)
TODAY = NOW.date().isoformat()
TZ = """BEGIN:VTIMEZONE
TZID:Europe/Paris
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE""".split("\n")


def t(x):
    return re.sub(r"([\\;,])", r"\\\1", str(x or "")).replace("\n", "\\n")


def fold(l):
    b, out = l.encode(), []
    while len(b) > 74:
        n = 74
        while (b[n] & 0xC0) == 0x80:
            n -= 1
        out.append(b[:n].decode())
        b = b" " + b[n:]
    return "\r\n".join(out + [b.decode()])


def d8(iso, plus=0):
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=plus)).strftime("%Y%m%d")


def ev(uid, title, start, end=None, h="", loc="", desc="", url="https://30mfrance.fr/", alarm="-P1D"):
    m = re.match(r"^(\d{1,2}):(\d{2})", h or "")
    if m:
        st = datetime.datetime.fromisoformat(start) + datetime.timedelta(hours=int(m.group(1)), minutes=int(m.group(2)))
        dt = ["DTSTART;TZID=Europe/Paris:" + st.strftime("%Y%m%dT%H%M%S"), "DTEND;TZID=Europe/Paris:" + (st + datetime.timedelta(hours=1)).strftime("%Y%m%dT%H%M%S")]
        alarm = "-PT1H"
    else:
        dt = ["DTSTART;VALUE=DATE:" + d8(start), "DTEND;VALUE=DATE:" + d8(end or start, 1), "TRANSP:TRANSPARENT"]
    L = dt + ["SUMMARY:" + t(title)] + (["LOCATION:" + t(loc)] if loc else []) + ["DESCRIPTION:" + t(desc), "URL:" + url,
         "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + t(title), "TRIGGER:" + alarm, "END:VALARM"]
    return re.sub(r"[^A-Za-z0-9_-]+", "-", uid) + "@30mfrance.fr", L


def write(name, title, events):
    path = os.path.join(OUT, name + ".ics")
    old = {}
    if os.path.exists(path):
        txt = re.sub(r"\r?\n ", "", open(path, encoding="utf-8", newline="").read())
        for b in re.findall(r"BEGIN:VEVENT\r?\n(.*?)END:VEVENT", txt, re.S):
            L = [x for x in b.split("\n") if x.strip()]
            L = [x.rstrip("\r") for x in L]
            u = next((x[4:] for x in L if x.startswith("UID:")), "")
            old[u] = {"st": next((x[8:] for x in L if x.startswith("DTSTAMP:")), ""), "seq": int(next((x[9:] for x in L if x.startswith("SEQUENCE:")), "0")),
                      "b": [x for x in L if not re.match(r"UID:|DTSTAMP:|SEQUENCE:", x)]}
    new = dict(events)
    # parties passées : gardées (elles disparaissent de « prochaines parties » une fois jouées)
    for u, o in old.items():
        ds = next((re.search(r":(\d{8})", x).group(1) for x in o["b"] if x.startswith("DTSTART")), "")
        if u not in new and ds and ds <= TODAY.replace("-", ""):
            new[u] = o["b"]
    if not new:
        return False
    L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//30m FRANCE//Calendrier//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
         "X-WR-CALNAME:" + t(title), "X-WR-TIMEZONE:Europe/Paris", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"] + TZ
    for u in sorted(new, key=lambda u: (re.search(r":(\d{8}T?\d*)", next(x for x in new[u] if x.startswith("DTSTART"))).group(1), u)):
        o = old.get(u)
        same = o and o["b"] == new[u]
        L += ["BEGIN:VEVENT", "UID:" + u, "DTSTAMP:" + (o["st"] if same else NOW.strftime("%Y%m%dT%H%M%SZ")), "SEQUENCE:%d" % (o["seq"] if same else o["seq"] + 1 if o else 0)] + new[u] + ["END:VEVENT"]
    L.append("END:VCALENDAR")
    txt = "\r\n".join(fold(x) for x in L) + "\r\n"
    if not os.path.exists(path) or open(path, encoding="utf-8", newline="").read() != txt:
        os.makedirs(OUT, exist_ok=True)
        open(path, "w", encoding="utf-8", newline="").write(txt)
        global changed
        changed += 1
    return True


changed = 0
cles = []
E = D.get("events") or []
if not E:
    raise SystemExit("Pas de dates : calendriers laissés tels quels")
COL = {"open": "Circuit Open", "na": "National A", "nb": "National B", "fin": "Finales"}


def lien(e):
    m = re.search(r"Étape (\d)", e["n"])
    return "https://30mfrance.fr/#" + ("open-" + m.group(1) if e["k"] == "open" and m else "nat-b" if e["k"] == "nb" else "nat-a")


gen = []
for e in E:
    if not e["s"]:
        continue
    gen.append(ev("ff-" + e["n"], "Frontenis · " + e["n"] + (" · " + e["p"] if e["p"] else ""), e["s"], e["e"], loc=e["p"], desc="Horaires, résultats et direct : " + lien(e), url=lien(e)))
    if e["reg"]:
        gen.append(ev("ff-insc-" + e["n"], "Dernier jour d'inscription · " + e["n"], e["reg"], desc="Inscription depuis Mon espace : https://30mfrance.fr/#mon-espace", url="https://30mfrance.fr/#mon-espace"))
if write("frontenis-france", "Frontenis France", gen):
    cles.append("frontenis-france")
stages = {s["stage"]: s for s in D["stages"]}
for p in D["players"]:
    L, jours = [], set()
    for x in p["up"]:
        if not x.get("date") or not x.get("uid"):
            continue
        jours.add(x["comp"].split(" · ")[0])
        L.append(ev(x["uid"], "Frontenis contre " + x["opp"], x["date"], h=x["h"], loc=x.get("loc", ""), desc=x["comp"] + " · " + x["round"] + "\nHoraires et résultats : https://30mfrance.fr/#joueur-" + p["id"], url="https://30mfrance.fr/#joueur-" + p["id"]))
    for r in p.get("regs") or []:
        e = next((e for e in E if e["k"] == "open" and e["n"].endswith("Étape %s" % r["stage"])), None)
        # tant que les horaires ne sont pas connus : l'étape entière
        if e and e["s"] and "Étape %s" % r["stage"] not in jours and not e["done"]:
            L.append(ev("etape-%s-%s" % (r["stage"], p["id"]), "Frontenis · Circuit Open, étape %s · %s" % (r["stage"], e["p"]), e["s"], e["e"], loc=(stages.get(r["stage"]) or {}).get("addr") or e["p"], desc="Avec " + r["partner"] + ". Horaires dès le tirage : " + lien(e), url=lien(e)))
    if write("joueur-" + p["id"], "Frontenis · " + p["name"], L):
        cles.append("joueur-" + p["id"])
# liste lue par l'appli (bouton « S'abonner » affiché seulement si le fichier existe)
f = os.path.join(ROOT, "l", "etat.json")
et = json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {"p": [], "h": {}}
et["c"] = sorted(cles)
os.makedirs(os.path.dirname(f), exist_ok=True)
txt = json.dumps(et, ensure_ascii=False, sort_keys=True)
if not os.path.exists(f) or open(f, encoding="utf-8").read() != txt:
    open(f, "w", encoding="utf-8").write(txt)
print("calendriers :", len(cles), "· modifiés :", changed)
