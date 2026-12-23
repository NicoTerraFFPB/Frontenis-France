"""Fabrique les pages partagées sur WhatsApp, Instagram, etc. : une image propre à chaque joueur, étape et journée.

  l/<clé>/index.html   petite page : aperçu pour les messageries, puis ouverture directe de l'appli
  l/img/<clé>.jpg      image 1200 × 630
  l/etat.json          liste lue par l'appli (outil/calendriers.py y ajoute les calendriers)

Usage : python3 outil/apercus.py /tmp/seo.json <racine du dépôt> [chemin-de-chrome]
Une image n'est refaite que si ce qu'elle montre a changé. Rien sur la paleta ici.
"""
import asyncio, base64, hashlib, html, json, os, re, sys
from playwright.async_api import async_playwright

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/seo.json"
ROOT = sys.argv[2] if len(sys.argv) > 2 else "."
EXE = sys.argv[3] if len(sys.argv) > 3 else None
D = json.load(open(SRC, encoding="utf-8"))
L = os.path.join(ROOT, "l")
STYLE = 1  # à augmenter pour refaire toutes les images après un changement de mise en page
e = lambda x: html.escape(str(x if x is not None else ""), quote=True)
ordi = lambda n: "1er" if n == 1 else "%se" % n


def b64(p):
    f = os.path.join(ROOT, p.lstrip("/"))
    if not os.path.exists(f):
        return ""
    m = "image/svg+xml" if f.endswith(".svg") else "image/png" if f.endswith(".png") else "image/jpeg"
    return "data:%s;base64,%s" % (m, base64.b64encode(open(f, "rb").read()).decode())


CSS = """*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;background:#060B16;color:#fff;font:500 30px/1.3 Barlow,system-ui,sans-serif;position:relative}
.h1,.h2{position:absolute;border-radius:50%;width:1100px;height:1100px}.h1{left:-460px;top:-560px;background:radial-gradient(circle,var(--a),transparent 64%)}.h2{right:-460px;bottom:-560px;background:radial-gradient(circle,var(--b),transparent 64%)}
.w{position:absolute;inset:0;padding:54px 64px 50px;display:flex;flex-direction:column}
.t{font:italic 800 104px/.9 'Barlow Condensed','Arial Narrow',sans-serif;text-transform:uppercase}.t.l{font-size:84px}
.k{font:600 31px/1.2 Barlow,sans-serif;color:rgba(255,255,255,.78)}
.c{display:flex;gap:14px;flex-wrap:wrap}.c span{padding:11px 22px;border-radius:30px;background:rgba(255,255,255,.13);font-weight:600;font-size:28px}
.f{margin-top:auto;display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:28px}.f b{font:italic 800 40px/1 'Barlow Condensed',sans-serif}.f em{font-style:normal;color:#FF5A5F}
.tri{width:110px;height:8px;border-radius:4px;background:linear-gradient(90deg,#0A6CFF 33%,#fff 33% 66%,#EF4135 66%)}
.ph{position:absolute;right:64px;top:64px;width:400px;height:400px;border-radius:50%;padding:13px;background:conic-gradient(#EF4135 0 33%,#0A6CFF 33% 66%,#fff 66%)}.ph i{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#14264A center/cover;font:italic 800 150px/1 'Barlow Condensed',sans-serif}
.r{display:grid;gap:9px;margin-top:24px}.r div{display:flex;align-items:center;gap:18px;padding:10px 22px;border-radius:18px;background:rgba(255,255,255,.1);font-size:29px;font-weight:600}.r u{text-decoration:none;font-weight:500;color:rgba(255,255,255,.66)}.r s{text-decoration:none;margin-left:auto;font-variant-numeric:tabular-nums;font-weight:700}.r em{font-style:normal;width:74px;color:#FFD60A;font-weight:700;flex:none}
.rr{grid-template-columns:1fr 1fr}.go{align-self:flex-start;margin-top:26px;padding:15px 30px;border-radius:40px;background:#fff;color:#0B1628;font-weight:700;font-size:32px}"""
AMB = {"": ("rgba(0,85,164,.9)", "rgba(200,16,46,.75)"), "o": ("rgba(200,16,46,.9)", "rgba(120,12,44,.85)"), "a": ("rgba(0,92,190,.95)", "rgba(24,72,190,.7)")}


def doc(amb, body, extra=""):
    a, b = AMB[amb]
    return ('<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@500;600;700&family=Barlow+Condensed:ital,wght@1,800&display=block">'
            '<style>%s</style><body style="--a:%s;--b:%s"><div class="h1"></div><div class="h2"></div><div class="w">%s<div class="f"><b>30<em>m</em> FRANCE</b><div class="tri"></div><span>30mfrance.fr</span></div></div>%s</body></html>' % (CSS, a, b, body, extra))


P = []  # (clé, adresse dans l'appli, titre, description, html)
nat = D["nat"]
natn = {}
for tm in nat["teams"]:
    for k in ("pid1", "pid2"):
        if tm.get(k):
            natn[tm[k]] = tm["name"]
OPEN = b64("logo/circuit-open-dark-mark.svg")
for p in D["players"]:
    if not (p["lines"] or p["stages"] or p["up"] or p.get("regs") or p["id"] in natn):
        continue
    st = p.get("st") or {}
    parts = p["name"].split()
    last = " ".join(x for x in parts if x.isupper() and len(x) > 1) or parts[-1]
    first = p["name"].replace(last, "").strip()
    chips = [x for x in [("%s du Circuit Open" % ordi(p["rank"])) if p.get("rank") else "", ("%s points" % p["total"]) if p.get("total") else "",
             ("%d victoire%s sur %d" % (st["w"], "s" if st["w"] > 1 else "", st["j"])) if st.get("j") else ""] if x]
    club = p.get("club") or natn.get(p["id"], "")
    ph = b64(p["photo"]) if p.get("photo") else ""
    ini = (first[:1] + last[:1]).upper()
    lg = " l" if max(len(x) for x in last.split()) > 11 or len(last) > 16 else ""
    b = '<p class="k">Joueur de frontenis</p><div style="width:660px;margin-top:22px"><p class="t" style="font-size:58px;color:rgba(255,255,255,.72)">%s</p><h1 class="t%s">%s</h1>%s</div><div class="c" style="width:640px;margin-top:26px">%s</div>' % (
        e(first), lg, e(last), ('<p class="k" style="margin-top:16px">%s</p>' % e(club)) if club else "", "".join("<span>%s</span>" % e(c) for c in chips))
    P.append(("joueur-" + p["id"], "joueur-" + p["id"], p["name"] + " · Frontenis", " · ".join([club] * bool(club) + chips) or "Fiche, résultats et prochaines parties",
              doc("", b, '<div class="ph"><i style="%s">%s</i></div>' % (("background-image:url(%s)" % ph) if ph else "", "" if ph else e(ini)))))
for s in D["stages"]:
    lieu = s["place"] or s["name"]
    b = '<img src="%s" style="height:96px;align-self:flex-start" alt=""><p class="t" style="font-size:52px;color:rgba(255,255,255,.75);margin-top:26px">Étape %s</p><h1 class="t%s">%s</h1><p class="k" style="font-size:38px;margin-top:14px">%s</p>' % (OPEN, e(s["stage"]), " l" if len(lieu) > 16 else "", e(lieu), e(s["date"]))
    if s["done"]:
        w = next((x for x in s["teams"] if x.get("place") == 1), None)
        d = "Vainqueurs : %s et %s" % (w["n1"], w["n2"]) if w else "Résultats complets"
        b += '<p class="go">%s</p>' % e(d)
    elif s.get("insc"):
        d = "Inscriptions ouvertes" + (" jusqu'au " + s["insc"] if s["insc"] != "ouvertes" else "") + " · %s équipes sur %s" % (s["n"], s["max"])
        b += '<p class="go">%s</p>' % e(d)
    else:
        d = "Horaires, résultats et direct"
    P.append(("open-%s" % s["stage"], "open-%s" % s["stage"], "Circuit Open · Étape %s · %s" % (s["stage"], lieu), "%s. %s" % (s["date"], d), doc("o", b)))
G = D.get("general") or []
P.append(("open", "open", "Circuit Open de frontenis 2026/2027", "Étapes, résultats et classement général", doc("o", '<img src="%s" style="height:150px;align-self:flex-start" alt=""><p class="k" style="margin-top:22px">%s</p><div class="r">%s</div>' % (
    OPEN, "Classement général" if G else "Saison 2026/2027", "".join('<div><em>%d</em>%s<s>%s pts</s></div>' % (i + 1, e(g["name"]), g["pts"]) for i, g in enumerate(G[:3]))))))
if nat["teams"]:
    S = [r for r in nat["standings"] if r["j"]]
    P.append(("nat-a", "nat-a", "National A de frontenis · Classement", ("En tête : %s, %s pts" % (S[0]["short"], S[0]["pts"])) if S else "Championnat de France 2026/2027",
              doc("a", '<p class="k">Championnat de France 2026/2027</p><h1 class="t" style="margin-top:10px">National A</h1><div class="r">%s</div>' % "".join('<div><em>%d</em>%s<s>%s pts</s></div>' % (i + 1, e(r["short"]), r["pts"]) for i, r in enumerate(S[:4])))))
    for i, d in enumerate(nat["days"]):
        if not d["ms"]:
            continue
        lieu = d["place"] if d["place"] != "Lieu à définir" else ""
        rows, fin = [], 0
        for m in d["ms"]:
            if m["st"] in ("fin", "forfait"):
                fin += 1
                x = (m["sa"], m["sb"]) if m["w"] == "a" else (m["sb"], m["sa"])
                rows.append('<div>%s <u>bat</u> %s</div>' % (e(x[0]), e(x[1])))
            else:
                h = re.match(r"^(\d{1,2}):(\d{2})", m["h"] or "")
                rows.append('<div><em>%s</em>%s <u>–</u> %s</div>' % ("%dh%s" % (int(h.group(1)), "" if h.group(2) == "00" else h.group(2)) if h else "–", e(m["sa"]), e(m["sb"])))
        P.append(("nat-a-j%d" % (i + 1), "nat-a-j%d" % (i + 1), "National A · %s%s" % (d["label"], " · " + lieu if lieu else ""), "%s. %s" % (d["date"], "Tous les résultats" if fin == len(d["ms"]) else "%d parties : horaires et direct" % len(d["ms"])),
                  doc("a", '<p class="k">National A%s</p><h1 class="t l" style="margin-top:8px">%s</h1><p class="k" style="margin-top:8px">%s</p><div class="r rr">%s</div>' % (" · " + e(lieu) if lieu else "", e(d["label"]), e(d["date"]), "".join(rows[:8])))))
EV = [x for x in D.get("events") or [] if not x["done"]][:4]
if EV:
    MS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]
    fd = lambda x: "%d %s" % (int(x["s"][8:]), MS[int(x["s"][5:7]) - 1])
    P.append(("calendrier", "calendrier", "Calendrier du frontenis 2026/2027", "Circuit Open, National A et National B : toutes les dates",
              doc("", '<p class="k">Saison 2026/2027</p><h1 class="t" style="margin-top:10px">Calendrier</h1><div class="r">%s</div>' % "".join('<div><em style="width:130px">%s</em>%s<s>%s</s></div>' % (e(fd(x)), e(x["n"]), e(x["p"])) for x in EV))))

f = os.path.join(L, "etat.json")
et = json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {}
H = et.get("h") or {}


async def main():
    n = 0
    async with async_playwright() as p:
        o = {"args": ["--no-sandbox"]}
        o.update({"executable_path": EXE} if EXE else {"channel": "chrome"})
        b = await p.chromium.launch(**o)
        pg = await b.new_page(viewport={"width": 1200, "height": 630})
        os.makedirs(os.path.join(L, "img"), exist_ok=True)
        for k, to, ti, de, h in P:
            sig = hashlib.sha1((str(STYLE) + h).encode()).hexdigest()[:10]
            img = os.path.join(L, "img", k + ".jpg")
            if H.get(k) != sig or not os.path.exists(img):
                await pg.set_content(h, wait_until="load")
                await pg.evaluate("document.fonts.ready.then(()=>1)")
                await pg.screenshot(path=img, type="jpeg", quality=84)
                H[k] = sig
                n += 1
            u = "https://30mfrance.fr/l/%s/" % k
            page = ('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s · 30m FRANCE</title><meta name="description" content="%s"><meta name="robots" content="noindex">'
                    '<meta property="og:type" content="website"><meta property="og:site_name" content="30m FRANCE"><meta property="og:title" content="%s"><meta property="og:description" content="%s"><meta property="og:url" content="%s">'
                    '<meta property="og:image" content="https://30mfrance.fr/l/img/%s.jpg?v=%s"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#060B16">'
                    '<style>body{margin:0;background:#060B16;color:#fff;font:500 17px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}a{color:#fff}</style><script>location.replace("/#%s")</script></head><body><a href="/#%s">Ouvrir %s</a></body></html>\n') % (
                        e(ti), e(de), e(ti), e(de), u, k, H[k], to, to, e(ti))
            q = os.path.join(L, k, "index.html")
            if not os.path.exists(q) or open(q, encoding="utf-8").read() != page:
                os.makedirs(os.path.dirname(q), exist_ok=True)
                open(q, "w", encoding="utf-8").write(page)
        await b.close()
    et["p"] = sorted(x[0] for x in P)
    et["h"] = {k: H[k] for k in et["p"]}
    et.setdefault("c", [])
    open(f, "w", encoding="utf-8").write(json.dumps(et, ensure_ascii=False, sort_keys=True))
    print("aperçus :", len(P), "· images refaites :", n)


asyncio.run(main())
