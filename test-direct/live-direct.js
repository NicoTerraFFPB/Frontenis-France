/* =====================================================================
   30m FRANCE · Score en direct (Firebase Realtime Database)
   Module public, lecture seule. Aucune librairie à charger.

   Protection 1 – Solution de secours : si la connexion en direct est
     refusée (limite des 100 connexions de l'offre gratuite) ou coupée,
     la page lit le score toutes les 10 s (lecture ponctuelle, qui ne
     garde pas de place ouverte), puis, en dernier recours, la copie
     publiée sur GitHub. Elle retente le direct toutes les 30 s.
   Protection 2 – Libérer les places : quand la page passe en
     arrière-plan plus de 20 s (veille, autre onglet), la connexion se
     ferme ; elle se rouvre dès que le visiteur revient.

   Utilisation :
     LiveDirect.start({
       dbUrl: "https://30m-france-default-rtdb.europe-west1.firebasedatabase.app",
       path: "live",                         // emplacement des scores dans la base
       fallbackUrl: "live.json",             // copie publiée sur GitHub
       onData: (data, info) => { ... },      // redessine la page avec les données
       onStatus: (s) => { ... }              // facultatif : remplace le badge par défaut
     });
   ===================================================================== */
(function (global) {
  "use strict";

  var T = {
    firstData: 8000,     // délai max pour recevoir le premier score en direct
    poll: 10000,         // lecture ponctuelle en mode secours
    retryLive: 30000,    // nouvel essai du direct en mode secours
    hiddenGrace: 20000,  // arrière-plan toléré avant de fermer la connexion
    staleTick: 30000     // rafraîchit le libellé « il y a X min »
  };

  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  /* Applique un évènement « put » / « patch » de Firebase sur l'état local */
  function setAt(root, path, val) {
    var parts = path.split("/").filter(Boolean);
    if (!parts.length) return val;
    root = (root && typeof root === "object") ? root : {};
    var node = root;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!node[parts[i]] || typeof node[parts[i]] !== "object") node[parts[i]] = {};
      node = node[parts[i]];
    }
    var last = parts[parts.length - 1];
    if (val === null) delete node[last]; else node[last] = val;
    return root;
  }

  function start(opt) {
    if (!opt || !opt.dbUrl || !opt.onData) throw new Error("LiveDirect : dbUrl et onData sont obligatoires");
    Object.keys(opt.timings || {}).forEach(function (k) { T[k] = opt.timings[k]; });

    var base = opt.dbUrl.replace(/\/+$/, "") + "/" + String(opt.path || "live").replace(/^\/+|\/+$/g, "");
    var restUrl = base + ".json";
    var state = null, es = null, mode = "idle", lastAt = 0, lastSrc = "";
    var tFirst = 0, tPoll = 0, tRetry = 0, tHidden = 0, tStale = 0, stopped = false;
    var badge = opt.onStatus ? null : makeBadge();

    function status(m) {
      mode = m;
      var s = { mode: m, lastUpdate: lastAt, source: lastSrc };
      if (opt.onStatus) { try { opt.onStatus(s); } catch (e) {} }
      else paintBadge(s);
    }
    function deliver(data, src) {
      state = data; lastAt = Date.now(); lastSrc = src;
      try { opt.onData(clone(data), { source: src, at: lastAt }); } catch (e) { if (global.console) console.error(e); }
      if (mode !== "live" && src === "direct") status("live"); else if (!opt.onStatus) paintBadge({ mode: mode, lastUpdate: lastAt, source: src });
    }
    function clearAll() {
      clearTimeout(tFirst); clearInterval(tPoll); clearTimeout(tRetry);
      tFirst = tPoll = tRetry = 0;
    }

    /* ---------- direct (flux continu) ---------- */
    function closeStream() { if (es) { try { es.close(); } catch (e) {} es = null; } }
    function openLive() {
      if (stopped || document.hidden) return;
      closeStream(); clearTimeout(tFirst);
      if (!("EventSource" in global)) { goFallback(); return; }
      if (mode !== "fallback") status("connecting");
      var gotData = false;
      try { es = new EventSource(restUrl); } catch (e) { goFallback(); return; }
      es.addEventListener("put", function (ev) {
        var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        gotData = true; clearTimeout(tFirst);
        if (mode === "fallback") leaveFallback();
        deliver(setAt(clone(state), m.path || "/", m.data), "direct");
      });
      es.addEventListener("patch", function (ev) {
        var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        var s = clone(state) || {}, p = (m.path || "/").replace(/\/+$/, "");
        Object.keys(m.data || {}).forEach(function (k) { s = setAt(s, p + "/" + k, m.data[k]); });
        gotData = true; deliver(s, "direct");
      });
      ["cancel", "auth_revoked"].forEach(function (n) { es.addEventListener(n, function () { closeStream(); goFallback(); }); });
      es.onerror = function () {
        /* Connexion refusée (limite atteinte) ou coupée : on bascule en secours
           sans attendre la reconnexion automatique du navigateur. */
        closeStream(); goFallback();
      };
      tFirst = setTimeout(function () { if (!gotData) { closeStream(); goFallback(); } }, T.firstData);
    }

    /* ---------- secours ---------- */
    function goFallback() {
      if (stopped) return;
      clearTimeout(tFirst);
      if (mode !== "fallback") {
        status("fallback");
        pollOnce();
        clearInterval(tPoll); tPoll = setInterval(pollOnce, T.poll);
      }
      clearTimeout(tRetry); tRetry = setTimeout(openLive, T.retryLive);
    }
    function leaveFallback() { clearInterval(tPoll); clearTimeout(tRetry); tPoll = tRetry = 0; }
    function fetchJson(url) {
      return fetch(url + (url.indexOf("?") < 0 ? "?" : "&") + "_=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    }
    function pollOnce() {
      if (document.hidden || stopped) return;
      fetchJson(restUrl).then(function (d) { deliver(d, "lecture"); })
        .catch(function () {
          if (!opt.fallbackUrl) return;
          fetchJson(opt.fallbackUrl).then(function (d) {
            /* La copie GitHub peut contenir { majLe: "...", data: {...} } */
            var at = d && d.majLe ? Date.parse(d.majLe) : 0;
            deliver(d && d.data !== undefined ? d.data : d, "copie");
            if (at) { lastAt = at; if (!opt.onStatus) paintBadge({ mode: mode, lastUpdate: lastAt, source: "copie" }); }
          }).catch(function () {});
        });
    }

    /* ---------- arrière-plan ---------- */
    function onVis() {
      if (document.hidden) {
        clearTimeout(tHidden);
        tHidden = setTimeout(function () { clearAll(); closeStream(); status("paused"); }, T.hiddenGrace);
      } else {
        clearTimeout(tHidden);
        if (mode === "paused" || (!es && mode !== "fallback")) { mode = "idle"; openLive(); }
      }
    }
    document.addEventListener("visibilitychange", onVis);
    global.addEventListener("pagehide", function () { closeStream(); });
    global.addEventListener("online", function () { if (mode !== "live") openLive(); });

    /* ---------- badge par défaut ---------- */
    function makeBadge() {
      var css = document.createElement("style");
      css.textContent = ".ld-badge{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:9999;display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:rgba(11,22,40,.88);color:#fff;font:600 12px/1.2 system-ui,sans-serif;letter-spacing:.04em;box-shadow:0 6px 20px rgba(0,0,0,.3);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);transition:opacity .3s}.ld-badge i{width:8px;height:8px;border-radius:50%;background:#9FB2D0;flex:none}.ld-badge.ld-live i{background:#2ECC71;box-shadow:0 0 0 0 rgba(46,204,113,.6);animation:ldp 1.8s infinite}.ld-badge.ld-fb i{background:#FFB020}@keyframes ldp{70%{box-shadow:0 0 0 8px rgba(46,204,113,0)}100%{box-shadow:0 0 0 0 rgba(46,204,113,0)}}@media (prefers-reduced-motion:reduce){.ld-badge.ld-live i{animation:none}}@media print{.ld-badge{display:none}}";
      document.head.appendChild(css);
      var b = document.createElement("div");
      b.className = "ld-badge"; b.setAttribute("role", "status"); b.setAttribute("aria-live", "polite");
      b.innerHTML = "<i></i><span>Connexion…</span>";
      (document.body || document.documentElement).appendChild(b);
      tStale = setInterval(function () { paintBadge({ mode: mode, lastUpdate: lastAt, source: lastSrc }); }, T.staleTick);
      return b;
    }
    function ago(t) {
      if (!t) return "";
      var m = Math.round((Date.now() - t) / 60000);
      return m < 1 ? "à l'instant" : "il y a " + m + " min";
    }
    function paintBadge(s) {
      if (!badge) return;
      var txt, cls = "";
      if (s.mode === "live") { txt = "Score en direct"; cls = "ld-live"; }
      else if (s.mode === "fallback") {
        cls = "ld-fb";
        txt = s.source === "copie" ? "Mis à jour " + ago(s.lastUpdate) : "Actualisé toutes les " + Math.round(T.poll / 1000) + " s";
      }
      else if (s.mode === "paused") txt = "En pause";
      else txt = "Connexion…";
      badge.className = "ld-badge " + cls;
      badge.lastChild.textContent = txt;
    }

    openLive();
    var api = {
      stop: function () { stopped = true; clearAll(); closeStream(); clearInterval(tStale); document.removeEventListener("visibilitychange", onVis); if (badge) badge.remove(); },
      get mode() { return mode; },
      get data() { return clone(state); }
    };
    return api;
  }

  global.LiveDirect = { start: start, _setAt: setAt };
})(window);
