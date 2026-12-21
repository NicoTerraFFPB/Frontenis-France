"""Sauvegarde chiffrée de toute la base Firebase (partie privée comprise).

Lancé chaque nuit par la GitHub Action « Sauvegarde privée chiffrée ».
- Lit toute la base avec le compte de service (secret GitHub FIREBASE_SA) : pub, priv (journal des points,
  dates de naissance…), users (comptes et inscriptions), bourse, invit… Le compteur de visiteurs (presence) est laissé de côté.
- Compresse (gzip) puis chiffre en AES-256-GCM avec une clé tirée du mot de passe SAUVEGARDE_MDP
  (secret GitHub, connu de Nicolas seul) par PBKDF2-SHA256, 600 000 tours.
- Écrit sauvegarde-firebase/prive.enc.json, puis le relit et le déchiffre pour vérifier.
Le déchiffrement se fait sur 30mfrance.fr/v2/sauvegarde.html, dans le navigateur, sans rien envoyer.
Le mot de passe et la clé du compte de service ne doivent jamais apparaître dans le dépôt ni dans les journaux.
"""
import base64, datetime, gzip, hashlib, json, os, sys
import requests
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes

DB = "https://m-france-default-rtdb.europe-west1.firebasedatabase.app"
SORTIE = os.path.join(os.path.dirname(__file__), "..", "sauvegarde-firebase", "prive.enc.json")
ITER = 600000
LAISSES = ["presence"]

def cle(mdp, sel):
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=sel, iterations=ITER).derive(mdp.encode("utf-8"))

def chiffrer(donnees, mdp):
    brut = gzip.compress(json.dumps(donnees, ensure_ascii=False, sort_keys=True).encode("utf-8"), mtime=0)
    sel, iv = os.urandom(16), os.urandom(12)
    chiffre = AESGCM(cle(mdp, sel)).encrypt(iv, brut, b"30m-sauvegarde-v1")
    b64 = lambda b: base64.b64encode(b).decode("ascii")
    return {"format": "30m-sauvegarde-v1", "date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
            "kdf": "PBKDF2-SHA256", "iter": ITER, "chiffre": "AES-256-GCM", "aad": "30m-sauvegarde-v1",
            "sel": b64(sel), "iv": b64(iv), "donnees": b64(chiffre)}

def dechiffrer(f, mdp):
    d = lambda s: base64.b64decode(s)
    brut = AESGCM(cle(mdp, d(f["sel"]))).decrypt(d(f["iv"]), d(f["donnees"]), f["aad"].encode("ascii"))
    return json.loads(gzip.decompress(brut).decode("utf-8"))

def lire_base():
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    sa = os.environ.get("FIREBASE_SA", "").strip()
    if not sa:
        sys.exit("Secret FIREBASE_SA absent.")
    creds = service_account.Credentials.from_service_account_info(json.loads(sa), scopes=[
        "https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
    creds.refresh(Request())
    r = requests.get(DB + "/.json", params={"access_token": creds.token}, timeout=180)
    r.raise_for_status()
    base = r.json()
    if not isinstance(base, dict) or not isinstance(base.get("pub"), dict) or not base["pub"].get("players"):
        sys.exit("Base vide ou illisible : sauvegarde annulée (l'ancienne est gardée).")
    for k in LAISSES:
        base.pop(k, None)
    return base

def main():
    mdp = os.environ.get("SAUVEGARDE_MDP", "")
    if len(mdp) < 12:
        sys.exit("Secret SAUVEGARDE_MDP absent ou trop court (12 caractères minimum) : à créer dans GitHub › Settings › Secrets and variables › Actions.")
    base = lire_base()
    f = chiffrer(base, mdp)
    # vérification : on relit ce qu'on vient de chiffrer
    if hashlib.sha256(json.dumps(dechiffrer(f, mdp), sort_keys=True).encode()).digest() != hashlib.sha256(json.dumps(base, sort_keys=True).encode()).digest():
        sys.exit("Vérification du déchiffrement ratée : sauvegarde non écrite.")
    os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
    with open(SORTIE, "w", encoding="utf-8") as o:
        json.dump(f, o, ensure_ascii=False, indent=1)
    parties = ", ".join(sorted(base.keys()))
    journal = len(((base.get("priv") or {}).get("journal") or {}))
    print(f"Sauvegarde chiffrée écrite et vérifiée ({len(f['donnees']) // 1024} Ko). Parties : {parties}. Jours de journal : {journal}.")

if __name__ == "__main__":
    main()
