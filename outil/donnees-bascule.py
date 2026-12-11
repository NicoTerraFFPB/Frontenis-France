# Fabrique le fichier d'import Firebase (30m-france-donnees.json) au moment de la bascule.
# usage : python3 donnees-bascule.py <dossier sauvegarde/> <dossier extra/> <sortie.json>
#   sauvegarde/ : copie du dépôt (une collection par dossier, un fichier <id>.json par document)
#   extra/      : collections lues dans l'appli Claude et absentes de la sauvegarde
#                 (birth, todo, pps_*, club_*), un fichier <collection>.json = {id: données}
# Le fichier produit contient des dates de naissance : ne jamais le mettre dans le dépôt.
import json, os, sys, time
SAV, EXTRA, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
cols = {}
for c in sorted(os.listdir(SAV)):
    p = os.path.join(SAV, c)
    if not os.path.isdir(p): continue
    cols[c] = {}
    for f in sorted(os.listdir(p)):
        if f.endswith(".json"):
            cols[c][f[:-5]] = json.load(open(os.path.join(p, f), encoding="utf-8"))
if os.path.isdir(EXTRA):
    for f in sorted(os.listdir(EXTRA)):
        if f.endswith(".json"):
            cols[f[:-5]] = json.load(open(os.path.join(EXTRA, f), encoding="utf-8"))
out = {"source": "appli Claude (bascule)", "exportedAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "collections": cols}
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False)
print({k: len(v) for k, v in cols.items()})
