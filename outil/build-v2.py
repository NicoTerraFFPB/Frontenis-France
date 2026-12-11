# Construit la version « site » de l'appli, branchée sur Firebase.
# usage : python3 build-v2.py <page_source.html> <sortie/index.html> [--prod]
#   sans --prod : version de test (non indexée par Google)
import re, sys, os, time
SRC, OUT = sys.argv[1], sys.argv[2]
PROD = "--prod" in sys.argv
VER = int(time.time())
_ex = os.path.join(os.path.dirname(os.path.abspath(__file__)), "head-extra.html")
EXTRA = open(_ex, encoding="utf-8").read() if os.path.exists(_ex) else ""
SITE = "https://30mfrance.fr/"
DESC = "Frontenis et paleta gomme creuse : résultats, classements, Live et palmarès du haut niveau français sur mur à gauche de 30 m."
CFG = ('window.FB_CFG={apiKey:"AIzaSyDRuA3QNFNAgqmspizUsgmJRsKZba9kXN4",'
       'dbUrl:"https://m-france-default-rtdb.europe-west1.firebasedatabase.app",'
       'authUrl:"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",'
       'tokenUrl:"https://securetoken.googleapis.com/v1/token",'
       'adminUid:"el9mE60H7Gb7DYj9IW13HP0FGUq2"};')
head = ('<!doctype html><html lang="fr"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<title>30m FRANCE · Frontenis France</title>'
        '<meta name="description" content="%s">' % DESC +
        ('' if PROD else '<meta name="robots" content="noindex,nofollow">') +
        '<meta property="og:type" content="website"><meta property="og:site_name" content="30m FRANCE"><meta property="og:locale" content="fr_FR">'
        '<meta property="og:title" content="30m FRANCE"><meta property="og:description" content="%s">' % DESC +
        '<meta property="og:url" content="%s"><meta property="og:image" content="%sog.png">' % (SITE, SITE) +
        '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="%sog.png">' % SITE +
        '<meta name="theme-color" content="#0B1628"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">'
        '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="30m FRANCE">'
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">'
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">' +
        (EXTRA if PROD else '') +
        '<script>' + CFG + '</script><script src="/v2/fb.js?v=%d"></script>' % VER +
        '<style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style>'
        '</head><body>\n')
src = open(SRC, encoding="utf-8").read()
i = src.find("<body>")
body = src[i + 6:] if i >= 0 else src
body = re.sub(r"</body>\s*</html>\s*$", "", body.rstrip())
# fichiers du site : chemins absolus (la page vit dans /v2/)
body = re.sub(r'(["\'])medailles/', r'\1/medailles/', body)
body = re.sub(r'(["\'])documents/', r'\1/documents/', body)
body = body.replace('"https://nicoterraffpb.github.io/Frontenis-France/"', '"https://30mfrance.fr/"')
body = body.replace("https://nicoterraffpb.github.io/Frontenis-France/", "https://30mfrance.fr/")
body = body.replace('const ES_URL="https://claude.ai/artifact/LE4HTNqmDcFey1LVWgsv3f"', "const ES_URL=location.origin+location.pathname")
# le module joueurs lit les statistiques calculées par l'appli (classement, victoires, prochaines parties)
HOOK = "\nstart();\n})();"
if body.count(HOOK) == 1:
    body = body.replace(HOOK, "\ntry{window.M30APP={playerData:playerData,upcoming:upcoming,ready:ready};}catch(e){}" + HOOK)
else:
    print("ATTENTION : point d'accroche M30APP introuvable")
n = body.count('id="snap"')
open(OUT, "w", encoding="utf-8").write(head + body + "\n</body></html>\n")
print("ok", len(head + body), "octets ; bloc snap :", n)
