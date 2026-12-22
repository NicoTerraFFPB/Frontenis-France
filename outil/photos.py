"""Sort les photos de la base et les range en fichiers dans /photos/ (site plus rapide, base plus légère).

La base en direct est envoyée en entier à chaque visiteur : une photo y pèse autant que tous les résultats.
Quand une photo est ajoutée depuis le site, elle arrive dans la base ; chaque nuit, ce script :
  1. python3 outil/photos.py fichiers  -> écrit photos/<empreinte>.jpg et retire les fichiers devenus inutiles
     (la GitHub Action enregistre ensuite le dossier dans le dépôt)
  2. python3 outil/photos.py base      -> attend que chaque fichier soit en ligne, puis remplace la photo de la base
     par son adresse « /photos/<empreinte>.jpg », seulement si la photo n'a pas changé entre-temps
La clé du compte de service est lue dans le secret GitHub FIREBASE_SA (jamais dans le dépôt).
"""
import base64, hashlib, json, os, re, sys, time
import requests

DB = os.environ.get("BASE_URL", "https://m-france-default-rtdb.europe-west1.firebasedatabase.app")
SITE = os.environ.get("SITE_URL", "https://30mfrance.fr")
DOS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "photos")
IMG = re.compile(r"^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$")
URL = re.compile(r"^/photos/([\w-]+\.(?:jpg|png|webp))$")
EXT = {"jpeg": "jpg", "png": "png", "webp": "webp"}


def lire():
    d = requests.get(DB + "/pub.json", timeout=120).json()
    if not isinstance(d, dict) or not d.get("players"):
        sys.exit("Base vide ou illisible : rien n'est fait.")
    return d


def parcours(n, ch=()):
    if isinstance(n, dict):
        for k, v in n.items():
            yield from parcours(v, ch + (k,))
    elif isinstance(n, str):
        yield ch, n


def fichier(m):
    b = base64.b64decode(m[2])
    return hashlib.sha256(b).hexdigest()[:20] + "." + EXT[m[1]], b


def fichiers():
    os.makedirs(DOS, exist_ok=True)
    garder, n = set(), 0
    for ch, v in parcours(lire()):
        m, u = IMG.match(v), URL.match(v)
        if u:
            garder.add(u[1])
        if m:
            nom, b = fichier(m)
            garder.add(nom)
            if not os.path.exists(os.path.join(DOS, nom)):
                open(os.path.join(DOS, nom), "wb").write(b)
                n += 1
    r = 0
    for f in os.listdir(DOS):
        if f not in garder:
            os.remove(os.path.join(DOS, f)); r += 1
    print("%d photo(s) ajoutée(s), %d retirée(s), %d en tout" % (n, r, len(garder)))


def jeton():
    if os.environ.get("BASE_URL"):
        return "essai"
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    sa = os.environ.get("FIREBASE_SA", "").strip()
    if not sa:
        sys.exit("Secret FIREBASE_SA absent.")
    c = service_account.Credentials.from_service_account_info(json.loads(sa), scopes=[
        "https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
    c.refresh(Request())
    return c.token


def en_ligne(nom, b, fin):
    while True:
        try:
            r = requests.get(SITE + "/photos/" + nom, timeout=30)
            if r.status_code == 200 and r.content == b:
                return True
        except requests.RequestException:
            pass
        if time.time() > fin:
            return False
        time.sleep(15)


def base():
    lot = [(ch, v, IMG.match(v)) for ch, v in parcours(lire()) if IMG.match(v)]
    if not lot:
        print("Aucune photo à remplacer."); return
    P, fin, ok, ko = {"access_token": jeton()}, time.time() + float(os.environ.get("ATTENTE", "900")), 0, 0
    for ch, v, m in lot:
        nom, b = fichier(m)
        u = DB + "/pub/" + "/".join(requests.utils.quote(k, safe="") for k in ch) + ".json"
        if not en_ligne(nom, b, fin):
            print("%s : fichier pas encore en ligne, photo laissée dans la base" % "/".join(ch)); ko += 1; continue
        if requests.get(u, timeout=60).json() != v:
            print("%s : photo changée entre-temps, laissée telle quelle" % "/".join(ch)); continue
        r = requests.put(u, params=P, data=json.dumps("/photos/" + nom), timeout=60)
        if r.status_code == 200:
            ok += 1
        else:
            print("%s : refusé (%s)" % ("/".join(ch), r.status_code)); ko += 1
    print("%d photo(s) remplacée(s) par leur adresse, %d à revoir au prochain passage" % (ok, ko))
    sys.exit(1 if ko else 0)


{"fichiers": fichiers, "base": base}[sys.argv[1]]()
