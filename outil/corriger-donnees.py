"""Applique outil/correction-donnees.json à la base (projet m-france).

Lancé par la GitHub Action « Correction de données ». Chaque correction écrit `valeur` à `chemin`,
seulement si rien n'y est encore enregistré (une correction n'écrase jamais une saisie faite depuis le site).
La clé du compte de service est lue dans le secret GitHub FIREBASE_SA (jamais dans le dépôt).
"""
import json, os, sys
import requests
from google.oauth2 import service_account
from google.auth.transport.requests import Request

DB = "https://m-france-default-rtdb.europe-west1.firebasedatabase.app"
SA = os.environ.get("FIREBASE_SA", "").strip()
if not SA:
    sys.exit("Secret FIREBASE_SA absent.")
cfg = json.load(open(os.path.join(os.path.dirname(__file__), "correction-donnees.json"), encoding="utf-8"))
creds = service_account.Credentials.from_service_account_info(json.loads(SA), scopes=[
    "https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
creds.refresh(Request())
P = {"access_token": creds.token}
ko = 0
for c in cfg.get("corrections", []):
    ch = c["chemin"].strip("/")
    assert ch.startswith("pub/"), "chemin hors de pub/ refusé : " + ch
    cur = requests.get(DB + "/" + ch + ".json", params=P, timeout=60)
    if cur.status_code != 200:
        print("%s : lecture impossible (%s)" % (c["id"], cur.status_code)); ko += 1; continue
    if cur.json() is not None:
        print("%s : déjà en place, rien à faire" % c["id"]); continue
    r = requests.put(DB + "/" + ch + ".json", params=P, data=json.dumps(c["valeur"], ensure_ascii=False).encode("utf-8"), timeout=60)
    if r.status_code == 200:
        print("%s : écrit à %s" % (c["id"], ch))
    else:
        print("%s : refusé (%s) %s" % (c["id"], r.status_code, r.text[:300])); ko += 1
sys.exit(1 if ko else 0)
