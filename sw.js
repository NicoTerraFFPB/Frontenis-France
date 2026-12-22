/* Ancien mode hors connexion (site d'avant le 11 décembre 2026) : ce fichier se retire tout seul
   des appareils qui l'avaient encore et vide l'ancienne copie locale. Le site actuel ne l'utilise pas. */
self.addEventListener("install",()=>{self.skipWaiting()});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(x=>caches.delete(x)))).then(()=>self.registration.unregister()))});
