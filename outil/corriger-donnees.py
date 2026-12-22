"""Applique outil/correction-donnees.json à la base (projet m-france).

Lancé par la GitHub Action « Correction de données ». Chaque correction est l'une de celles-ci :
  - "valeur"                 : écrite à "chemin" seulement si rien n'y est encore enregistré
  - "ancien" + "valeur"      : remplace la valeur seulement si c'est exactement "ancien"
  - "remplace": [[a, b], …]  : remplace un bout de texte dans le texte déjà enregistré à "chemin"
  - "deplace": true          : déplace pub/pps_* vers priv/pps_* (réservé à l'admin)
  - "ages_mineurs": true     : retire les âges publics inférieurs à 18 ans
Une saisie faite depuis le site n'est donc jamais écrasée, et relancer l'action ne change rien de plus.
La clé du compte de service est lue dans le secret GitHub FIREBASE_SA (jamais dans le dépôt).
"""
import json, os, sys
import requests

DB = os.environ.get("BASE_URL", "https://m-france-default-rtdb.europe-west1.firebasedatabase.app")
if os.environ.get("BASE_URL"):
    P = {"access_token": "essai"}
else:
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    SA = os.environ.get("FIREBASE_SA", "").strip()
    if not SA:
        sys.exit("Secret FIREBASE_SA absent.")
    creds = service_account.Credentials.from_service_account_info(json.loads(SA), scopes=[
        "https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
    creds.refresh(Request())
    P = {"access_token": creds.token}


def lire(ch):
    r = requests.get(DB + "/" + ch + ".json", params=P, timeout=60)
    if r.status_code != 200:
        raise RuntimeError("lecture impossible (%s)" % r.status_code)
    return r.json()


def ecrire(ch, v):
    r = requests.put(DB + "/" + ch + ".json", params=P, data=json.dumps(v, ensure_ascii=False).encode("utf-8"), timeout=60)
    if r.status_code != 200:
        raise RuntimeError("écriture refusée (%s) %s" % (r.status_code, r.text[:200]))


def effacer(ch):
    r = requests.delete(DB + "/" + ch + ".json", params=P, timeout=60)
    if r.status_code != 200:
        raise RuntimeError("effacement refusé (%s)" % r.status_code)


def appliquer(c):
    if c.get("deplace"):
        n = 0
        for col in [k for k in lire("pub") if k.startswith("pps_")]:
            v, deja = lire("pub/" + col), lire("priv/" + col)
            neuf = dict(v); neuf.update(deja or {})
            ecrire("priv/" + col, neuf)
            if lire("priv/" + col) != neuf:
                raise RuntimeError("copie de %s incomplète : rien n'est effacé" % col)
            effacer("pub/" + col); n += 1
        return "%d collection(s) déplacée(s)" % n
    if c.get("ages_mineurs"):
        l = [k for k, v in (lire("pub/ages") or {}).items() if isinstance(v, (int, float)) and v < 18]
        for k in l:
            effacer("pub/ages/" + k)
        return "%d âge(s) retiré(s)" % len(l)
    ch = c["chemin"].strip("/")
    assert ch.startswith("pub/"), "chemin hors de pub/ refusé : " + ch
    cur = lire(ch)
    if "remplace" in c:
        neuf = cur or ""
        for a, b in c["remplace"]:
            neuf = neuf.replace(a, b)
        if neuf == (cur or ""):
            return "déjà en place, rien à faire"
        ecrire(ch, neuf); return "texte corrigé"
    if "ancien" in c:
        if cur != c["ancien"]:
            return "déjà en place ou modifié depuis, rien à faire"
        ecrire(ch, c["valeur"]); return "remplacé"
    if cur is not None:
        return "déjà en place, rien à faire"
    ecrire(ch, c["valeur"]); return "écrit"


cfg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "correction-donnees.json"), encoding="utf-8"))
ko = 0
for c in cfg.get("corrections", []):
    try:
        print("%s : %s" % (c["id"], appliquer(c)))
    except Exception as e:
        print("%s : ÉCHEC, %s" % (c["id"], e)); ko += 1
sys.exit(1 if ko else 0)
