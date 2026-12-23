"""Fabrique les pages lisibles par Google (une par joueur, une par étape du Circuit Open, une pour le National A)
à partir du résumé extrait par outil/extraire-seo.py, puis réécrit sitemap.xml.

Usage : python3 outil/pages-seo.py /tmp/seo.json <racine du dépôt>

Les pages de l'appli sont des adresses en « # » que Google n'indexe pas : ces pages fixes lui donnent
quelque chose à lire et renvoient vers la fiche en direct du site.
Rien sur la paleta ici, et aucune date de naissance (seulement l'âge, déjà public sur le site).
"""
import html, json, os, re, shutil, sys, unicodedata, datetime

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/seo.json"
ROOT = sys.argv[2] if len(sys.argv) > 2 else "."
SITE = "https://30mfrance.fr"
SAISON = "2026/2027"
D = json.load(open(SRC, encoding="utf-8"))
TODAY = datetime.date.today().isoformat()
changed = set()
written = set()
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]


def e(x):
    return html.escape(str(x if x is not None else ""), quote=True)


def slug(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "joueur"


def iso_fr(s):
    """« 21 et 22 novembre 2026 » ou « sam. 19 décembre 2026 » -> 2026-11-21"""
    m = re.search(r"(\d{1,2})(?:er)?\b.*?(" + "|".join(MOIS) + r")\s+(\d{4})", str(s or "").lower())
    if not m:
        return ""
    return "%s-%02d-%02d" % (m.group(3), MOIS.index(m.group(2)) + 1, int(m.group(1)))


def date_fr(isod):
    try:
        y, mo, d = map(int, isod.split("-"))
        j = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"][datetime.date(y, mo, d).weekday()]
        return "%s %d%s %s" % (j, d, "er" if d == 1 else "", MOIS[mo - 1])
    except Exception:
        return isod


def heure(h):
    m = re.match(r"^(\d{1,2}):(\d{2})", str(h or ""))
    if not m:
        return str(h or "")
    return "%dh%s" % (int(m.group(1)), "" if m.group(2) == "00" else m.group(2))


def place_txt(n):
    return "" if n is None else ("1er" if n == 1 else "%de" % n)


def nom_tri(name):
    parts = str(name).split()
    nom = " ".join(p for p in parts if p.isupper() and len(p) > 1) or parts[-1]
    return slug(nom + " " + name)


CSS = """
:root{--bg:#0B1628;--card:#152844;--card2:#1B3358;--red:#C8102E;--coral:#FF8A96;--yel:#FFEB7A;--mut:#9FB2D0;--line:rgba(255,255,255,.1)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:#fff;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:#fff}a:hover{color:var(--yel)}
.w{max-width:960px;margin:0 auto;padding:0 18px}
header{border-bottom:1px solid var(--line);background:rgba(11,22,40,.96);position:sticky;top:0;z-index:5}
header .w{display:flex;align-items:center;gap:14px;min-height:60px;flex-wrap:wrap}
.lg{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:900;letter-spacing:.02em}
.lg img{width:34px;height:34px;border-radius:9px}
nav{display:flex;gap:16px;flex-wrap:wrap;margin-left:auto;font-weight:700;font-size:14px}
nav a{text-decoration:none;color:var(--mut)}nav a.on,nav a:hover{color:#fff}
.k{display:block;color:var(--coral);font-weight:800;font-size:12px;letter-spacing:.14em;text-transform:uppercase}
h1{font-size:clamp(30px,6vw,52px);line-height:1.02;margin:10px 0 8px;font-weight:900;text-transform:uppercase;letter-spacing:-.01em}
h2{font-size:22px;margin:0 0 14px;font-weight:900;text-transform:uppercase}
.hero{padding:34px 0 18px}
.sub{color:var(--mut);margin:0;font-size:17px}
.bio{margin:14px 0 0;max-width:60ch;color:#DCE5F3}
section{margin:22px 0;padding:20px;border-radius:18px;background:var(--card);border:1px solid var(--line)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.tile{padding:14px;border-radius:14px;background:var(--card2)}
.tile b{display:block;font-size:30px;line-height:1;color:var(--yel);font-weight:900}
.tile span{color:var(--mut);font-size:13px;font-weight:600}
ul.l{list-style:none;margin:0;padding:0}
ul.l li{display:flex;gap:12px;align-items:flex-start;padding:11px 0;border-top:1px solid var(--line)}
ul.l li:first-child{border-top:0}
.vd{flex:none;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;font-weight:900;font-size:13px;background:#2A3F63}
.vd.v{background:#1E7A4C}.vd.d{background:#5A2230}
.tx{flex:1;min-width:0}.tx b{display:block}.tx small{display:block;color:var(--mut);font-size:13px}
.sc{flex:none;font-weight:800;color:var(--yel);text-align:right;font-variant-numeric:tabular-nums}
.rv{display:inline-block;margin-top:4px;color:var(--coral);font-weight:700;font-size:13px;text-decoration:none}
.when{flex:none;min-width:72px}.when b{display:block;color:var(--yel);font-size:20px;line-height:1}.when small{color:var(--mut);font-size:12px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:10px 8px;text-align:left;border-top:1px solid var(--line)}th{color:var(--mut);font-size:12px;text-transform:uppercase;letter-spacing:.08em;border-top:0}
td.n,th.n{text-align:right}td.pt{color:var(--yel);font-weight:900}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.card{display:block;padding:14px;border-radius:14px;background:var(--card2);text-decoration:none}
.card b{display:block;font-size:17px}.card small{color:var(--mut)}
.cta{display:inline-block;margin:6px 0 0;padding:13px 20px;border-radius:999px;background:var(--red);color:#fff;font-weight:800;text-decoration:none}
.cta:hover{color:#fff;filter:brightness(1.1)}
.pod{font-weight:900;color:var(--yel)}
footer{margin:40px 0 0;padding:26px 0 40px;border-top:1px solid var(--line);color:var(--mut);font-size:14px}
footer a{color:var(--mut)}
@media (max-width:560px){section{padding:16px}nav{margin-left:0;width:100%;padding-bottom:10px}}
"""


# image d'aperçu propre à chaque page (outil/apercus.py), sinon l'image générale
try:
    APER = json.load(open(os.path.join(ROOT, "l", "etat.json"), encoding="utf-8")).get("h") or {}
except Exception:
    APER = {}


def page(path, title, desc, body, active="", ld=None, img=""):
    url = SITE + path
    h = ['<!doctype html><html lang="fr"><head><meta charset="utf-8">',
         '<meta name="viewport" content="width=device-width,initial-scale=1">',
         "<title>%s</title>" % e(title),
         '<meta name="description" content="%s">' % e(desc),
         '<link rel="canonical" href="%s">' % e(url),
         '<meta property="og:type" content="website"><meta property="og:site_name" content="30m FRANCE">',
         '<meta property="og:title" content="%s"><meta property="og:description" content="%s">' % (e(title), e(desc)),
         '<meta property="og:url" content="%s"><meta property="og:image" content="%s">' % (e(url), SITE + ("/l/img/%s.jpg?v=%s" % (img, APER[img]) if img in APER else "/og.png")),
         '<meta name="theme-color" content="#0B1628"><link rel="icon" href="/favicon-32.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">',
         "<style>%s</style>" % CSS]
    if ld:
        h.append('<script type="application/ld+json">%s</script>' % json.dumps(ld, ensure_ascii=False).replace("</", "<\\/"))
    nav = [("/joueurs/", "Joueurs", "j"), ("/circuit-open/", "Circuit Open", "o"), ("/national-a/", "National A", "n"), ("/", "Résultats en direct", "")]
    h.append('</head><body><header><div class="w"><a class="lg" href="/"><img src="/icon-192.png" alt="" width="34" height="34">30m FRANCE</a><nav aria-label="Rubriques">')
    h.append("".join('<a href="%s"%s>%s</a>' % (u, ' class="on" aria-current="page"' if k and k == active else "", t) for u, t, k in nav))
    h.append('</nav></div></header><main class="w">')
    h.append(body)
    h.append('</main><footer><div class="w">Frontenis France · résultats, classements et direct du haut niveau français de frontenis (mur à gauche de 30 m), saison %s. '
             '<a href="/">Ouvrir le site</a> · <a href="/donnees-personnelles/">Données personnelles</a></div></footer></body></html>\n' % SAISON)
    out = os.path.join(ROOT, path.strip("/"), "index.html")
    txt = "".join(h)
    written.add(path)
    old = open(out, encoding="utf-8").read() if os.path.exists(out) else None
    if old != txt:
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(txt)
        changed.add(path)


# ---------- joueurs ----------
players = D["players"]
by_name = {p["name"]: p for p in players}
nat_names = set()
nat_ids = set()
for t in D["nat"]["teams"]:
    nat_names.update([t["p1"], t["p2"]])
    nat_ids.update([x for x in (t.get("pid1"), t.get("pid2")) if x])
act = [p for p in players if p["lines"] or p["stages"] or p["up"] or (p.get("nat") or {}).get("team") or p["name"] in nat_names or p["id"] in nat_ids]
slugs, seen = {}, {}
for p in sorted(act, key=lambda p: p["id"]):
    s = slug(p["name"])
    if s in seen:
        s = s + "-" + slug(p["id"])[-4:]
    seen[s] = 1
    slugs[p["id"]] = s


def plink(pid=None, name=None):
    p = None
    if pid is not None:
        p = next((x for x in act if x["id"] == pid), None)
    if p is None and name:
        p = by_name.get(name)
    if p and p["id"] in slugs:
        return '<a href="/joueurs/%s/">%s</a>' % (slugs[p["id"]], e(p["name"]))
    return e(name or (p or {}).get("name", ""))


for p in act:
    s = slugs[p["id"]]
    st = p.get("st") or {}
    nat = p.get("nat") or {}
    hand = {"D": "Droitier", "G": "Gaucher"}.get(p.get("hand"), "")
    sub = " · ".join(x for x in [p.get("club"), hand, ("%d ans" % p["age"]) if p.get("age") else ""] if x)
    b = ['<div class="hero"><span class="k">Joueur de frontenis · saison %s</span><h1>%s</h1>' % (SAISON, e(p["name"]))]
    if sub:
        b.append('<p class="sub">%s</p>' % e(sub))
    if p.get("bio"):
        b.append('<p class="bio">%s</p>' % e(p["bio"]))
    b.append('<p><a class="cta" href="/#joueur-%s">Voir sa fiche en direct</a></p></div>' % e(p["id"]))
    tiles = []
    if st.get("j"):
        tiles += [(st["j"], "parties jouées"), (st["w"], "victoires"), ("%d %%" % st["pct"] if st.get("pct") is not None else "–", "de victoires")]
    if p.get("total"):
        tiles.append((p["total"], "points au Circuit Open"))
    if p.get("rank"):
        tiles.append((place_txt(p["rank"]), "au classement général"))
    if tiles:
        b.append('<section><h2>Saison %s</h2><div class="tiles">%s</div></section>' % (SAISON, "".join('<div class="tile"><b>%s</b><span>%s</span></div>' % (e(v), e(l)) for v, l in tiles)))
    if nat.get("team"):
        b.append('<section><h2>Championnat de France National A</h2><p style="margin:0">Équipe : <b>%s</b>%s · <a href="/national-a/">classement et calendrier</a></p></section>'
                 % (e(nat["team"]), (" · %s du classement" % place_txt(nat["rank"])) if nat.get("rank") else ""))
    if p["stages"]:
        b.append('<section><h2>Circuit Open</h2><ul class="l">%s</ul></section>' % "".join(
            '<li><span class="vd">%s</span><div class="tx"><b><a href="/circuit-open/etape-%s/">%s</a></b><small>Avec %s</small></div><span class="sc">%s</span></li>'
            % (e(x["stage"]), e(x["stage"]), e(x["comp"]), plink(name=x["partner"]), e(("%s · %s pts" % (place_txt(x["place"]), x["pts"])) if x.get("place") else "en cours"))
            for x in p["stages"]))
    if p["up"]:
        b.append('<section><h2>Prochaines parties</h2><ul class="l">%s</ul></section>' % "".join(
            '<li><div class="when"><b>%s</b><small>%s</small></div><div class="tx"><b>Contre %s</b><small>%s · %s</small></div></li>'
            % (e(heure(x["h"]) or "–"), e(date_fr(x["date"]) if x["date"] else "à venir"), e(x["opp"]), e(x["comp"]), e(x["round"])) for x in p["up"]))
    if p["lines"]:
        b.append('<section><h2>Toutes ses parties</h2><ul class="l">%s</ul></section>' % "".join(
            '<li><span class="vd %s">%s</span><div class="tx"><b>Contre %s</b><small>%s · %s · avec %s</small>%s</div><span class="sc">%s</span></li>'
            % ("v" if x["win"] else "d", "V" if x["win"] else "D", e(x["opp"]), e(x["comp"]), e(x["round"]), e(x["partner"]),
               ('<a class="rv" href="%s" rel="noopener" target="_blank">▶ Revoir la partie</a>' % e(x["rv"])) if x.get("rv") else "", e(x["score"]))
            for x in reversed(p["lines"])))
    parts = []
    if st.get("j"):
        parts.append("%d parties, %d victoires" % (st["j"], st["w"]))
    if p.get("total"):
        parts.append("%d points au Circuit Open" % p["total"])
    if nat.get("team"):
        parts.append("National A avec %s" % nat["team"])
    desc = "%s, joueur de frontenis%s. Saison %s : %s. Résultats, prochaines parties et direct." % (
        p["name"], (" (" + p["club"] + ")") if p.get("club") else "", SAISON, ", ".join(parts) or "résultats et calendrier")
    ld = {"@context": "https://schema.org", "@type": "Person", "name": p["name"], "url": SITE + "/joueurs/%s/" % s, "knowsAbout": "Frontenis"}
    if p.get("club"):
        ld["memberOf"] = {"@type": "SportsOrganization", "name": p["club"]}
    page("/joueurs/%s/" % s, "%s · Frontenis · 30m FRANCE" % p["name"], desc, "".join(b), "j", ld, "joueur-" + p["id"])

lst = sorted(act, key=lambda p: nom_tri(p["name"]))
page("/joueurs/", "Joueurs de frontenis · saison %s · 30m FRANCE" % SAISON,
     "Les %d joueurs du haut niveau français de frontenis : Circuit Open et Championnat de France National A, saison %s. Résultats et fiches." % (len(lst), SAISON),
     '<div class="hero"><span class="k">Saison %s</span><h1>Les joueurs</h1><p class="sub">%d joueurs du Circuit Open et du National A.</p></div><section><div class="grid">%s</div></section>'
     % (SAISON, len(lst), "".join('<a class="card" href="/joueurs/%s/"><b>%s</b><small>%s</small></a>' % (
         slugs[p["id"]], e(p["name"]), e(" · ".join(x for x in [p.get("club"), ("%d pts" % p["total"]) if p.get("total") else ""] if x))) for p in lst)),
     "j")

# ---------- Circuit Open ----------
stages = D["stages"]
cards = []
for t in stages:
    n = t["stage"]
    lieu = t.get("place") or t.get("name") or ""
    d_iso = iso_fr(t.get("date"))
    teams = t["teams"]
    b = ['<div class="hero"><span class="k">Circuit Open de frontenis · saison %s</span><h1>Étape %s · %s</h1><p class="sub">%s</p>'
         % (SAISON, e(n), e(lieu), e(" · ".join(x for x in [t.get("date"), t.get("name")] if x)))]
    b.append('<p><a class="cta" href="/#open-%s">Résultats en direct</a></p></div>' % e(n))
    if t["done"]:
        rk = sorted([x for x in teams if x.get("place")], key=lambda x: x["place"])
        b.append('<section><h2>Classement final</h2><table><thead><tr><th>Place</th><th>Équipe</th></tr></thead><tbody>%s</tbody></table></section>' % "".join(
            '<tr><td class="%s">%s</td><td>%s / %s</td></tr>' % ("pod" if x["place"] <= 3 else "", e(place_txt(x["place"])), plink(x["p1"], x["n1"]), plink(x["p2"], x["n2"])) for x in rk))
        pod = ", ".join("%s : %s et %s" % (place_txt(x["place"]), x["n1"], x["n2"]) for x in rk[:3])
        desc = "Étape %s du Circuit Open de frontenis à %s (%s). Podium : %s. Classement final et résultats." % (n, lieu, t.get("date", ""), pod)
        summ = "Vainqueurs : %s et %s" % (rk[0]["n1"], rk[0]["n2"]) if rk else "Terminée"
    elif teams:
        b.append('<section><h2>Équipes inscrites (%d)</h2><ul class="l">%s</ul></section>' % (len(teams), "".join(
            '<li><div class="tx"><b>%s / %s</b></div></li>' % (plink(x["p1"], x["n1"]), plink(x["p2"], x["n2"])) for x in teams)))
        desc = "Étape %s du Circuit Open de frontenis à %s (%s) : %d équipes, horaires et résultats en direct." % (n, lieu, t.get("date", ""), len(teams))
        summ = "%d équipes" % len(teams)
    else:
        b.append('<section><p style="margin:0">Les équipes et les horaires seront publiés ici. Inscriptions depuis « Mon espace » sur <a href="/#mon-espace">30mfrance.fr</a>.</p></section>')
        desc = "Étape %s du Circuit Open de frontenis à %s (%s) : inscriptions, horaires et résultats en direct." % (n, lieu, t.get("date", ""))
        summ = "À venir"
    ld = {"@context": "https://schema.org", "@type": "SportsEvent", "name": "Circuit Open de frontenis · étape %s · %s" % (n, lieu), "sport": "Frontenis",
          "url": SITE + "/circuit-open/etape-%s/" % n, "eventStatus": "https://schema.org/EventScheduled",
          "location": {"@type": "Place", "name": lieu, "address": {"@type": "PostalAddress", "addressLocality": lieu, "addressCountry": "FR"}},
          "organizer": {"@type": "Organization", "name": "Frontenis France", "url": SITE + "/"}}
    if d_iso:
        ld["startDate"] = d_iso
    page("/circuit-open/etape-%s/" % n, "Circuit Open · étape %s · %s · frontenis · 30m FRANCE" % (n, lieu), desc, "".join(b), "o", ld, "open-%s" % n)
    cards.append('<a class="card" href="/circuit-open/etape-%s/"><b>Étape %s · %s</b><small>%s · %s</small></a>' % (n, e(n), e(lieu), e(t.get("date", "")), e(summ)))
page("/circuit-open/", "Circuit Open de frontenis · saison %s · 30m FRANCE" % SAISON,
     "Le Circuit Open de frontenis %s : %d étapes, classement général, résultats et direct." % (SAISON, len(stages)),
     '<div class="hero"><span class="k">Saison %s</span><h1>Circuit Open</h1><p class="sub">Les étapes du circuit, leurs résultats et le classement.</p><p><a class="cta" href="/#open-classement">Classement général en direct</a></p></div><section><div class="grid">%s</div></section>'
     % (SAISON, "".join(cards)), "o", None, "open")

# ---------- National A ----------
N = D["nat"]
if N["teams"]:
    b = ['<div class="hero"><span class="k">Championnat de France · saison %s</span><h1>National A</h1><p class="sub">%d équipes, phase aller-retour puis phase finale.</p><p><a class="cta" href="/#nat-a">Suivre en direct</a></p></div>' % (SAISON, len(N["teams"]))]
    if any(r["j"] for r in N["standings"]):
        b.append('<section><h2>Classement</h2><table><thead><tr><th>#</th><th>Équipe</th><th class="n">J</th><th class="n">V</th><th class="n">D</th><th class="n">Pts</th></tr></thead><tbody>%s</tbody></table></section>' % "".join(
            '<tr><td>%d</td><td>%s</td><td class="n">%s</td><td class="n">%s</td><td class="n">%s</td><td class="n pt">%s</td></tr>' % (i + 1, e(r["name"]), r["j"], r["w"], r["l"], r["pts"]) for i, r in enumerate(N["standings"])))
    b.append('<section><h2>Les équipes</h2><ul class="l">%s</ul></section>' % "".join(
        '<li><div class="tx"><b>%s</b><small>%s · %s</small></div></li>' % (e(t["name"]), plink(t.get("pid1"), t["p1"]), plink(t.get("pid2"), t["p2"])) for t in N["teams"]))
    for d in N["days"]:
        if not d["ms"]:
            continue
        rows = []
        for m in d["ms"]:
            if m["st"] in ("fin", "forfait"):
                res = ("victoire de %s" % (m["a"] if m["w"] == "a" else m["b"])) + ((" · " + m["sets"]) if m["sets"] else "") + (" (forfait)" if m["f"] else "")
            else:
                res = ""
            rows.append('<li><div class="when"><b>%s</b></div><div class="tx"><b>%s contre %s</b>%s%s</div></li>' % (
                e(heure(m["h"]) or "–"), e(m["a"]), e(m["b"]), ("<small>%s</small>" % e(res)) if res else "",
                ('<a class="rv" href="%s" rel="noopener" target="_blank">▶ Revoir la partie</a>' % e(m["rv"])) if m.get("rv") else ""))
        b.append('<section><h2>%s</h2><p class="sub" style="margin:-6px 0 8px">%s</p><ul class="l">%s</ul></section>' % (
            e(d["label"]), e(" · ".join(x for x in [d["date"], d["place"]] if x and x != "Lieu à définir")), "".join(rows)))
    first = next((d for d in N["days"] if d["ms"]), None)
    ld = {"@context": "https://schema.org", "@type": "SportsEvent", "name": "Championnat de France National A de frontenis %s" % SAISON, "sport": "Frontenis",
          "url": SITE + "/national-a/", "organizer": {"@type": "Organization", "name": "Frontenis France", "url": SITE + "/"},
          "competitor": [{"@type": "SportsTeam", "name": t["name"]} for t in N["teams"]]}
    if first and iso_fr(first["date"]):
        ld["startDate"] = iso_fr(first["date"])
        ld["location"] = {"@type": "Place", "name": first["place"], "address": first.get("addr") or first["place"]}
    page("/national-a/", "Championnat de France National A de frontenis %s · 30m FRANCE" % SAISON,
         "Championnat de France National A de frontenis %s : %d équipes, classement, calendrier des journées et résultats en direct." % (SAISON, len(N["teams"])),
         "".join(b), "n", ld, "nat-a")

# ---------- nettoyage des anciennes pages ----------
for top in ("joueurs", "circuit-open"):
    base = os.path.join(ROOT, top)
    if os.path.isdir(base):
        for x in os.listdir(base):
            if os.path.isdir(os.path.join(base, x)) and "/%s/%s/" % (top, x) not in written:
                shutil.rmtree(os.path.join(base, x))
                changed.add("supprimé")

# ---------- plan du site ----------
sm = os.path.join(ROOT, "sitemap.xml")
old = {}
if os.path.exists(sm):
    for loc, lm in re.findall(r"<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>", open(sm, encoding="utf-8").read()):
        old[loc] = lm
urls = [("/", "daily", "1.0"), ("/joueurs/", "weekly", "0.8"), ("/circuit-open/", "weekly", "0.8"), ("/national-a/", "daily", "0.8")]
urls += [("/circuit-open/etape-%s/" % t["stage"], "weekly", "0.7") for t in stages]
urls += [("/joueurs/%s/" % slugs[p["id"]], "weekly", "0.6") for p in lst]
urls += [("/donnees-personnelles/", "yearly", "0.2")]
xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for u, f, pr in urls:
    loc = SITE + u
    lm = TODAY if (u in changed or loc not in old) else old[loc]
    if u == "/":
        lm = old.get(loc, TODAY)
    xml.append("  <url><loc>%s</loc><lastmod>%s</lastmod><changefreq>%s</changefreq><priority>%s</priority></url>" % (loc, lm, f, pr))
xml.append("</urlset>")
open(sm, "w", encoding="utf-8").write("\n".join(xml) + "\n")
print("pages :", len(written), "· modifiées :", len(changed - {"supprimé"}))
