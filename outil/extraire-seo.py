"""Ouvre le site dans un navigateur sans écran et récupère les données publiques calculées par l'appli
(classements, résultats, fiches) pour fabriquer les pages lisibles par Google.

Usage : python3 outil/extraire-seo.py https://30mfrance.fr/ /tmp/seo.json [chemin-de-chrome]
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "https://30mfrance.fr/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/seo.json"
EXE = sys.argv[3] if len(sys.argv) > 3 else None


async def main():
    async with async_playwright() as p:
        opts = {"args": ["--no-sandbox"]}
        if EXE:
            opts["executable_path"] = EXE
        else:
            opts["channel"] = "chrome"
        b = await p.chromium.launch(**opts)
        pg = await (await b.new_context(viewport={"width": 1280, "height": 900}, locale="fr-FR", timezone_id="Europe/Paris")).new_page()
        await pg.goto(URL + "#saison", wait_until="domcontentloaded", timeout=60000)
        data = None
        for _ in range(60):
            await pg.wait_for_timeout(1000)
            data = await pg.evaluate("""()=>{try{const A=window.M30APP;if(!A||!A.ready())return null;const d=A.seo();
              return d.players.length&&d.stages.length?d:null}catch(e){return null}}""")
            if data:
                break
        if not data:
            raise SystemExit("Données du site introuvables")
        # laisser arriver le National A et les âges, puis relire
        await pg.wait_for_timeout(6000)
        data = await pg.evaluate("()=>window.M30APP.seo()")
        await b.close()
    if len(data["players"]) < 10:
        raise SystemExit("Trop peu de joueurs : extraction suspecte")
    json.dump(data, open(OUT, "w"), ensure_ascii=False)
    print("ok :", len(data["players"]), "joueurs,", len(data["stages"]), "étapes,", len(data["nat"]["teams"]), "équipes de National A")


asyncio.run(main())
