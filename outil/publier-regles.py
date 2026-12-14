"""Publie outil/regles-firebase.json comme règles de la Realtime Database (projet m-france).

Lancé par la GitHub Action « Règles Firebase » à chaque modification du fichier.
La clé du compte de service est lue dans le secret GitHub FIREBASE_SA (jamais dans le dépôt).
"""
import json, os, sys
import requests
from google.oauth2 import service_account
from google.auth.transport.requests import Request

DB = "https://m-france-default-rtdb.europe-west1.firebasedatabase.app"
SA = os.environ.get("FIREBASE_SA", "").strip()
if not SA:
    sys.exit("Secret FIREBASE_SA absent : ajoute la clé du compte de service dans GitHub › Settings › Secrets and variables › Actions.")
rules_txt = open(os.path.join(os.path.dirname(__file__), "regles-firebase.json"), encoding="utf-8").read()
rules = json.loads(rules_txt)
assert "rules" in rules and ".read" in rules["rules"], "fichier de règles inattendu"
creds = service_account.Credentials.from_service_account_info(json.loads(SA), scopes=[
    "https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
creds.refresh(Request())
r = requests.put(DB + "/.settings/rules.json", params={"access_token": creds.token}, data=rules_txt.encode("utf-8"), timeout=60)
if r.status_code != 200:
    sys.exit("Publication refusée (%s) : %s" % (r.status_code, r.text[:500]))
g = requests.get(DB + "/.settings/rules.json", params={"access_token": creds.token}, timeout=60)
print("Règles publiées." if g.status_code == 200 else "Publiées, mais relecture impossible (%s)." % g.status_code)
