/* 30m FRANCE · site lisible sans réseau (23 déc. 2026)
   Règle : toujours demander la dernière version au réseau d'abord ; la copie de l'appareil ne sert que s'il ne répond pas.
   Ne touche jamais à la base Firebase, à l'admin (/v2/*.html) ni aux pages pour Google.
   Pour tout arrêter : remplacer ce fichier par l'ancienne version (commit 3d0ea62), qui se retire des appareils toute seule. */
const C = "m30-site-1", P = "m30-photos-1", ATTENTE = 8000;
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.add("/")).catch(() => {})); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== P).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("message", e => {
  const d = e.data || {}; if (d.t !== "garder" || !Array.isArray(d.u)) return;
  e.waitUntil(caches.open(C).then(async c => {
    for (const u of d.u.slice(0, 60)) { try { if (!(await c.match(u))) { const r = await fetch(u, { mode: u.startsWith(self.location.origin) ? "same-origin" : "cors" }); if (r.ok) await c.put(u, r); } } catch (x) {} }
    /* anciennes versions des modules : une seule par fichier */
    const ks = await c.keys(), vu = new Set(d.u.map(u => u.split("?")[0]));
    for (const k of ks) if (k.url.includes("/v2/") && vu.has(k.url.split("?")[0]) && !d.u.includes(k.url)) await c.delete(k);
  }));
});
const copie = (c, k, r) => { if (r && r.ok && !r.redirected) { const x = r.clone(); caches.open(c).then(q => q.put(k, x)).catch(() => {}); } return r; };
self.addEventListener("fetch", e => {
  const q = e.request; if (q.method !== "GET") return;
  const u = new URL(q.url), moi = u.origin === self.location.origin;
  if (q.mode === "navigate") {
    if (!moi || (u.pathname !== "/" && u.pathname !== "/index.html")) return;
    e.respondWith(new Promise((ok, ko) => {
      let fini = false; const secours = async x => { if (fini) return; const r = await caches.match("/", { cacheName: C }); if (fini) return; if (r) { fini = true; ok(r); } else if (x) { fini = true; ko(x); } };
      const t = setTimeout(() => secours(), ATTENTE);
      fetch(q).then(r => { clearTimeout(t); copie(C, "/", r); if (!fini) { fini = true; ok(r); } }, x => { clearTimeout(t); secours(x); });
    }));
    return;
  }
  /* photos : le nom du fichier change avec son contenu, la copie est donc toujours bonne */
  if (moi && u.pathname.startsWith("/photos/")) { e.respondWith(caches.match(q, { cacheName: P }).then(r => r || fetch(q).then(x => copie(P, q, x)))); return; }
  if (/^https:\/\/fonts\.gstatic\.com$/.test(u.origin)) { e.respondWith(caches.match(q.url, { cacheName: C }).then(r => r || fetch(q))); return; }
  if (u.origin === "https://fonts.googleapis.com" || (moi && (/^\/v2\/[a-z-]+\.js$/.test(u.pathname) || u.pathname === "/l/etat.json" || /^\/(logo|medailles|fronton)\//.test(u.pathname) || /^\/[a-z0-9-]+\.(png|svg|webmanifest)$/.test(u.pathname))))
    e.respondWith(fetch(q).then(r => moi ? copie(C, q, r) : r).catch(async x => (await caches.match(q.url, { cacheName: C })) || Promise.reject(x)));
});
