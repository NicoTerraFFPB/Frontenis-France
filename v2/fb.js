/* =====================================================================
   30m FRANCE · Pont entre l'appli et Firebase (Realtime Database)
   Remplace window.claude.use("db" | "user" | "downloads" | …) de Claude
   par Firebase, sans toucher au code de l'appli.

   Organisation de la base :
     pub/<collection>/<id>   lisible par tous (résultats, joueurs, National A…)
     priv/<collection>/<id>  lisible par l'admin seul (dates de naissance, À faire, …)
     live                    score en direct (table de marque de test)
   Écriture : compte admin seul (règles Firebase).
   ===================================================================== */
(function (W) {
  "use strict";
  var C = W.FB_CFG || {};
  var PRIV = { birth: 1, todo: 1, pps_prive: 1, gallery: 1, files3d: 1 };
  var SKEY = "m30-admin";
  var DB = String(C.dbUrl || "").replace(/\/+$/, "");
  /* pps_* : collections gardées pour l'admin (rien n'en est public) */
  function root(col) { return PRIV[col] || /^pps_/.test(String(col)) ? "priv" : "pub"; }
  function base(col) { return root(col) + "/" + escKey(col); }

  /* ---------- encodage (Firebase n'aime ni les tableaux vides, ni null, ni certaines clés) ---------- */
  function escKey(k) {
    k = String(k);
    if (k === "" || /^[0-9]+$/.test(k) || /[.$#\[\]\/%~\u0000-\u001f\u007f]/.test(k) || k.indexOf("__") === 0)
      return "~" + encodeURIComponent(k).replace(/\./g, "%2E").replace(/~/g, "%7E").replace(/\*/g, "%2A");
    return k;
  }
  function unescKey(k) { return k.charAt(0) === "~" ? decodeURIComponent(k.slice(1)) : k; }
  function enc(v) {
    if (v === null) return { __n: 1 };
    if (v === undefined) return undefined;
    if (typeof v === "number") return isFinite(v) ? v : { __n: 1 };
    if (typeof v !== "object") return v;
    if (Array.isArray(v)) {
      var a = { __a: v.length };
      for (var i = 0; i < v.length; i++) { var e = enc(v[i]); a["i" + i] = e === undefined ? { __n: 1 } : e; }
      return a;
    }
    var o = {}, n = 0;
    Object.keys(v).forEach(function (k) { var e = enc(v[k]); if (e !== undefined) { o[escKey(k)] = e; n++; } });
    if (!n) o.__o = 1;
    return o;
  }
  function dec(v) {
    if (v === null || typeof v !== "object") return v;
    if (v.__n) return null;
    if (v.__a !== undefined) {
      var a = new Array(Number(v.__a) || 0);
      for (var i = 0; i < a.length; i++) a[i] = ("i" + i) in v ? dec(v["i" + i]) : null;
      return a;
    }
    var o = {};
    Object.keys(v).forEach(function (k) { if (k.indexOf("__") !== 0) o[unescKey(k)] = dec(v[k]); });
    return o;
  }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function getAt(t, parts) { for (var i = 0; i < parts.length; i++) { if (!t || typeof t !== "object") return undefined; t = t[parts[i]]; } return t; }
  function setAt(t, parts, val) {
    if (!parts.length) return val;
    t = (t && typeof t === "object") ? t : {};
    var n = t;
    for (var i = 0; i < parts.length - 1; i++) { if (!n[parts[i]] || typeof n[parts[i]] !== "object") n[parts[i]] = {}; n = n[parts[i]]; }
    if (val === null || val === undefined) delete n[parts[parts.length - 1]]; else n[parts[parts.length - 1]] = val;
    return t;
  }
  function split(p) { return String(p || "").split("/").filter(Boolean); }
  /* différences entre deux arbres encodés → mise à jour multi-chemins */
  function diff(a, b, pre, out) {
    if (out.n > 400) return out;
    var ao = a && typeof a === "object", bo = b && typeof b === "object";
    if (!ao || !bo) { if (JSON.stringify(a) !== JSON.stringify(b)) { out.ops[pre] = b === undefined ? null : b; out.n++; } return out; }
    Object.keys(b).forEach(function (k) { diff(a[k], b[k], pre ? pre + "/" + k : k, out); });
    Object.keys(a).forEach(function (k) { if (!(k in b)) { out.ops[pre ? pre + "/" + k : k] = null; out.n++; } });
    return out;
  }

  /* ---------- session admin ---------- */
  var tok = null, exp = 0, refresh = null, uid = null, ready = null;
  try { var s0 = JSON.parse(localStorage.getItem(SKEY) || "{}"); refresh = s0.r || null; uid = s0.u || null; } catch (e) {}
  function save() { try { localStorage.setItem(SKEY, JSON.stringify({ r: refresh, u: uid })); } catch (e) {} }
  function setTok(id, sec, rt, u) { tok = id; exp = Date.now() + (Number(sec) - 120) * 1000; if (rt) refresh = rt; if (u) uid = u; save(); }
  function postJ(url, body, form) {
    return fetch(url, { method: "POST", headers: { "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" }, body: body })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status)); return j; }); });
  }
  function signIn(email, pw) {
    return postJ(C.authUrl + "?key=" + encodeURIComponent(C.apiKey), JSON.stringify({ email: email, password: pw, returnSecureToken: true }))
      .then(function (j) { setTok(j.idToken, j.expiresIn, j.refreshToken, j.localId); return j.localId; });
  }
  function renew() {
    if (!refresh) return Promise.reject(new Error("NO_SESSION"));
    return postJ(C.tokenUrl + "?key=" + encodeURIComponent(C.apiKey), "grant_type=refresh_token&refresh_token=" + encodeURIComponent(refresh), true)
      .then(function (j) { setTok(j.id_token, j.expires_in, j.refresh_token, j.user_id); return tok; });
  }
  function token() { return (!refresh && marqTok) ? marqTok(false) : (tok && Date.now() < exp) ? Promise.resolve(tok) : renew(); }
  /* ---------- accès « Table de marque » : un compte joueur autorisé (roles/<compte>) saisit les scores d'une compétition.
     Les règles Firebase refusent tout le reste ; ici on n'envoie que les champs permis. ---------- */
  var marq = null, marqTok = null, marqSig = "";
  function setMarq(r, f) {
    if (isAdmin) return;
    marq = r || null; marqTok = r ? f : null;
    var sig = JSON.stringify(marq); if (sig === marqSig) return; marqSig = sig;
    if (marq) loadJournal();
    try { W.dispatchEvent(new CustomEvent("m30-marq", { detail: clone(marq) })); } catch (e) {}
  }
  function marqDiff(col, id, a, b) {
    var out = { ops: {}, n: 0 }, sub = marq && marq.k === "nat" && col === "nat" && id === "a" ? "res" : marq && marq.k === "open" && col === "tournaments" && id === marq.tid ? "m" : null;
    if (!sub) return out;
    [sub, "ts", "ls", "tp"].forEach(function (f) {
      var o = (a && a[f]) || {}, n = (b && b[f]) || {}, ks = {};
      Object.keys(o).concat(Object.keys(n)).forEach(function (k) { if (k.indexOf("__") !== 0) ks[k] = 1; });
      Object.keys(ks).forEach(function (k) { if (sub === "res" && !(marq.ms || {})[unescKey(k)]) return; diff(o[k], n[k], f + "/" + k, out); });
    });
    return out;
  }
  function signOut() { tok = null; refresh = null; uid = null; try { localStorage.removeItem(SKEY); } catch (e) {} }
  function adminReady() {
    if (!ready) ready = refresh ? renew().then(function () { return uid === C.adminUid; }, function (e) {
      if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND|NO_SESSION/.test(String(e && e.message))) signOut();
      else if (refresh) admWait();
      return false;
    }) : Promise.resolve(false);
    return ready;
  }

  /* page ouverte sans réseau par l'admin : elle s'affiche en lecture, puis se recharge dès que la connexion admin repasse */
  var admOff = false;
  function admWait() {
    if (admOff) return; admOff = true;
    var go = function () { renew().then(function () { location.reload(); }, function () {}); };
    W.addEventListener("online", go); setInterval(go, 15000);
  }

  /* ---------- hors réseau : dernières données publiques gardées sur l'appareil (montrées en lecture seule, jamais à l'admin connecté) ---------- */
  var PKEY = "m30-pub", kept = null, keptT = 0, bar = null;
  function keep(tree) {
    if (!tree) return; clearTimeout(keptT);
    keptT = setTimeout(function () { try { var o = JSON.stringify({ at: Date.now(), d: tree }); if (o.length < 1500000) localStorage.setItem(PKEY, o); } catch (e) {} }, 4000);
  }
  function keptGet() { if (!kept) try { kept = JSON.parse(localStorage.getItem(PKEY) || "null"); } catch (e) {} return kept && kept.d ? kept : null; }
  function offBar() {
    var S = streams.pub, k = keptGet(), off = navigator.onLine === false, wait = S && !S.loaded && S.cache, on = !isAdmin && (wait || (off && S && S.loaded)) && !/^#(attente|jour-j[^/]*-salle)/.test(location.hash) && !document.documentElement.classList.contains("tm");
    if (!on) { if (bar) bar.hidden = true; return; }
    if (!bar) { bar = document.createElement("div"); bar.id = "m30off"; bar.setAttribute("role", "status"); bar.style.cssText = "position:fixed;left:16px;right:16px;width:fit-content;margin:0 auto;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:9500;box-sizing:border-box;padding:9px 16px;border-radius:18px;background:#FFD60A;color:#0B1628;font:600 14px/1.3 -apple-system,BlinkMacSystemFont,Barlow,system-ui,sans-serif;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.4);pointer-events:none"; document.body.appendChild(bar); }
    var at = wait ? k && k.at : S.seen, d = at ? new Date(at) : null;
    bar.textContent = (off ? "Hors réseau" : "Connexion difficile") + (d ? " · données du " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "") + (admOff ? " · admin en attente du réseau" : "");
    bar.hidden = false;
  }
  setInterval(offBar, 3000); W.addEventListener("online", function () { setTimeout(offBar, 1500); }); W.addEventListener("offline", offBar);

  /* ---------- REST ---------- */
  function url(path, t) { return DB + "/" + path + ".json" + (t ? "?auth=" + encodeURIComponent(t) : ""); }
  function kickPath(path) { var p = String(path).split("/"); var st = streams[p[0]]; if (st && st.kick && p[1]) setTimeout(function () { st.kick(p[1]); }, 50); }
  function rest(method, path, body) {
    return token().then(function (t) {
      /* POST + x-http-method-override + text/plain : requête « simple », sans pré-vérification CORS (bloquée sur certains PC) */
      return fetch(url(path, t) + "&x-http-method-override=" + method, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: body === undefined ? "" : JSON.stringify(body) });
    }).then(function (r) {
      if ((r.status === 401 || r.status === 403) && !refresh && marqTok) { marqTok(true).catch(function () {}); try { W.dispatchEvent(new Event("m30-marq-refus")); } catch (e) {} var x = new Error("Accès refusé"); x.code = marq && Date.now() <= marq.to ? "unavailable" : "revoked"; throw x; }
      if (r.status === 401 || r.status === 403) { tok = null; var e = new Error("Écriture refusée : connecte-toi en admin."); e.code = "permission-denied"; throw e; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      kickPath(path);
      return r.status === 204 ? null : r.json();
    });
  }
  function readPath(path) {
    /* délai max 15 s : une requête bloquée ne doit pas occuper une connexion du navigateur indéfiniment */
    var go = function (t) { var ac = W.AbortController ? new AbortController() : null, tm = setTimeout(function () { if (ac) ac.abort(); }, 15000); return fetch(url(path, t), { cache: "no-store", signal: ac ? ac.signal : undefined }).then(function (r) { clearTimeout(tm); return r; }, function (e) { clearTimeout(tm); var x = new Error("Pas de réponse de la base"); x.code = "unavailable"; throw x; }).then(function (r) { if (!r.ok) { var e = new Error("HTTP " + r.status); e.code = r.status === 401 ? "permission-denied" : "unavailable"; throw e; } return r.json(); }); };
    return isAdmin || (marqTok && /^marque\//.test(path)) ? token().then(go) : go(null).catch(function (e) {
      /* visiteur sans réseau : dernière version gardée */
      var k = /^pub\//.test(path) && e && e.code === "unavailable" ? keptGet() : null, v = k ? getAt(k.d, split(path).slice(1)) : undefined;
      if (v === undefined) throw e; return clone(v);
    });
  }

  /* ---------- flux en direct (un par racine : pub, pubi, priv) ---------- */
  var streams = {};
  /* Certains PC (antivirus qui analyse le trafic) retiennent le flux continu : rien n'arrive jamais.
     On le détecte (aucune réponse en 8 s) et on passe en lecture régulière, collection par collection.
     Le choix est mémorisé 12 h sur cet appareil. */
  var SSEKEY = "m30-sse-ko";
  function sseBad() { try { return Date.now() - (+localStorage.getItem(SSEKEY) || 0) < 30 * 24 * 3600e3; } catch (e) { return false; } }
  function markSseBad() { try { localStorage.setItem(SSEKEY, String(Date.now())); } catch (e) {} }
  function Stream(name) {
    var S = { name: name, tree: undefined, loaded: false, subs: [], es: null, dead: false, poll: 0, retry: 0, hidAt: 0, denied: false, fast: false, last: {}, size: {}, busy: {}, done: {} };
    var authed = function () { return isAdmin && name !== "pub"; };
    function notify(path) {
      var p = split(path);
      S.subs.forEach(function (s) {
        var a = s.parts, n = Math.min(a.length, p.length), hit = true;
        for (var i = 0; i < n; i++) if (a[i] !== p[i]) { hit = false; break; }
        if (hit) s.dirty = true;
      });
      clearTimeout(S.tm); S.tm = setTimeout(flush, 25);
    }
    /* pas de réponse : on montre les dernières données gardées, remplacées dès que la base répond */
    function useKept() { started.then(function (a) { if (a || S.loaded || S.cache) return; var k = keptGet(); if (!k) return; S.cache = k.d; S.subs.forEach(function (s) { s.emit(); }); offBar(); }); }
    if (name === "pub") setTimeout(useKept, navigator.onLine === false ? 50 : 4000);
    function flush() { if (name === "pub" && S.loaded) { S.seen = Date.now(); keep(S.tree); if (S.cache) { S.cache = null; setTimeout(offBar, 0); } } S.subs.forEach(function (s) { if (s.dirty || !s.sent) { s.dirty = false; s.sent = true; s.emit(); } }); }
    function open() {
      if (S.es || document.hidden || S.denied) return;
      if (sseBad()) { S.fast = true; startPoll(); return; }
      (authed() ? token() : Promise.resolve(null)).then(function (t) {
        if (S.es || document.hidden) return;
        var es; try { es = new EventSource(url(name, t)); } catch (e) { fail(); return; }
        S.es = es;
        var opened = false, got = false;
        clearTimeout(S.wd);
        S.wd = setTimeout(function () { if (S.es === es && !opened && !got) giveUp(); }, 8000);
        S.wd2 = setTimeout(function () { if (S.es === es && !got) giveUp(); }, 30000);
        function giveUp() { markSseBad(); close(); S.fast = true; startPoll(); }
        es.onopen = function () { opened = true; };
        es.addEventListener("put", function (ev) {
          got = true;
          var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
          S.tree = setAt(S.tree, split(m.path), clone(m.data)); S.loaded = true; S.retry = 0; stopPoll(); notify(m.path);
        });
        es.addEventListener("patch", function (ev) {
          got = true;
          var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
          var base = split(m.path);
          Object.keys(m.data || {}).forEach(function (k) { S.tree = setAt(S.tree, base.concat(split(k)), clone(m.data[k])); });
          S.loaded = true; notify(m.path);
        });
        es.addEventListener("keep-alive", function () { got = true; });
        es.addEventListener("auth_revoked", function () { close(); tok = null; setTimeout(open, 200); });
        es.addEventListener("cancel", function () { close(); S.denied = true; S.subs.forEach(function (s) { if (s.err) s.err(new Error("permission-denied")); }); });
        es.onerror = function () { if (S.es !== es) return; close(); fail(); };
      }, function () { fail(); });
    }
    function close() { clearTimeout(S.wd); clearTimeout(S.wd2); if (S.es) { try { S.es.close(); } catch (e) {} S.es = null; } }
    function fail() {
      /* refus (limite de connexions) ou coupure : lecture régulière en attendant, nouvel essai du direct */
      startPoll();
      if (S.fast) return;
      S.retry = Math.min(30000, (S.retry || 1500) * 2);
      clearTimeout(S.rt); S.rt = setTimeout(open, S.retry);
    }
    function cols() { var o = {}; S.subs.forEach(function (s) { o[s.parts[0]] = 1; }); return Object.keys(o); }
    function pollCol(k, force) {
      if (S.busy[k]) return;
      var big = (S.size[k] || 0) > 100000, period = S.fast ? (big ? 120000 : 4000) : (big ? 120000 : 15000);
      if (!force && Date.now() - (S.last[k] || 0) < period) return;
      S.busy[k] = 1; S.last[k] = Date.now();
      readPath(name + "/" + k).then(function (d) {
        S.busy[k] = 0; S.done[k] = 1;
        try { S.size[k] = d == null ? 0 : JSON.stringify(d).length; } catch (e) {}
        var cur = S.tree && typeof S.tree === "object" ? S.tree[k] : undefined;
        var same; try { same = JSON.stringify(cur) === JSON.stringify(d); } catch (e) { same = false; }
        var first = !S.loaded;
        S.tree = setAt(S.tree, [k], d == null ? undefined : d);
        if (cols().every(function (c) { return S.done[c]; })) S.loaded = true;
        if (!same || first) notify(k); else if (S.loaded) { clearTimeout(S.tm); S.tm = setTimeout(flush, 0); }
      }, function (e) {
        S.busy[k] = 0;
        if (e && e.code === "permission-denied") { S.denied = true; stopPoll(); S.subs.forEach(function (s) { if (s.err) s.err(e); }); }
      });
    }
    function pollOnce(force) { if (document.hidden && !force) return; cols().forEach(function (k) { pollCol(k, force); }); }
    function startPoll() { if (!S.poll) { pollOnce(true); S.poll = setInterval(pollOnce, 2000); } }
    function stopPoll() { if (S.poll) { clearInterval(S.poll); S.poll = 0; } }
    S.kick = function (k) { if (S.poll) pollCol(k, true); };
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { S.hidAt = Date.now(); clearTimeout(S.ht); S.ht = setTimeout(function () { if (document.hidden) { close(); stopPoll(); } }, 60000); }
      else { clearTimeout(S.ht); if (S.fast) { startPoll(); pollOnce(true); } else if (!S.es) open(); }
    });
    W.addEventListener("online", function () { if (S.fast) pollOnce(true); else if (!S.es) { S.retry = 0; open(); } });
    S.sub = function (col, emit, err) {
      var s = { parts: [escKey(col)], emit: function () { if (S.loaded && (!S.poll || S.done[s.parts[0]])) emit(getAt(S.tree, s.parts)); else { s.sent = false; if (S.cache) emit(getAt(S.cache, s.parts)); } }, err: err, dirty: true, sent: false };
      S.subs.push(s);
      if (S.cache && !S.loaded) setTimeout(function () { if (!S.loaded) s.emit(); }, 0);
      if (S.poll) pollCol(s.parts[0], true);
      if (S.loaded && !S.poll) { clearTimeout(S.tm); S.tm = setTimeout(flush, 0); } else open();
      return function () { S.subs = S.subs.filter(function (x) { return x !== s; }); };
    };
    S.peek = function (parts) { return S.loaded ? getAt(S.tree, parts) : undefined; };
    return S;
  }
  function stream(name) { return streams[name] || (streams[name] = Stream(name)); }

  /* ---------- objets façon Firestore pour l'appli ---------- */
  var agesPub = {};
  function snapOf(col, node) {
    var docs = [];
    if (node && typeof node === "object") Object.keys(node).forEach(function (k) {
      if (k.indexOf("__") === 0) return;
      var id = unescKey(k), d = dec(node[k]);
      if (col === "players" && d && d.age == null && agesPub[id] != null) d.age = agesPub[id];
      docs.push({ id: id, data: function () { return clone(d); } });
    });
    return { docs: docs, size: docs.length, empty: !docs.length, forEach: function (f) { docs.forEach(f); } };
  }
  function docRef(col, id) {
    var path = base(col) + "/" + escKey(id);
    return {
      id: id,
      get: function () { return readPath(path).then(function (v) { var d = dec(v); return { id: id, exists: v != null, data: function () { return clone(d); } }; }); },
      set: function (data) {
        var st = streams[root(col)], nv = enc(data), old = st && st.loaded ? st.peek([escKey(col), escKey(id)]) : undefined;
        if (!isAdmin && marq && !(col === "nat" && id === "test")) {
          if (!old || typeof old !== "object") { var nr = new Error("Données pas encore chargées"); nr.code = "unavailable"; return Promise.reject(nr); }
          var md = marqDiff(col, id, old, nv);
          return md.n ? rest("PATCH", path, md.ops).then(function () {}) : Promise.resolve();
        }
        if (old && typeof old === "object" && nv && typeof nv === "object") {
          var d = diff(old, nv, "", { ops: {}, n: 0 });
          if (!d.n) return Promise.resolve();
          if (d.n <= 400 && !("" in d.ops)) return rest("PATCH", path, d.ops).then(function () {});
        }
        return rest("PUT", path, nv).then(function () {});
      },
      update: function (obj) {
        var ops = {};
        Object.keys(obj || {}).forEach(function (k) { var e = enc(obj[k]); ops[escKey(k)] = e === undefined ? null : e; });
        return rest("PATCH", path, ops).then(function () {});
      },
      delete: function () { return rest("DELETE", path).then(function () {}); }
    };
  }
  var db = {
    collection: function (col) {
      return {
        get: function () { return root(col) === "priv" && !isAdmin ? Promise.resolve(snapOf(col, null)) : readPath(base(col)).then(function (v) { return snapOf(col, v); }); },
        onSnapshot: function (fn, err) {
          /* donnée réservée à l'admin : réponse vide, sans rien demander à la base */
          if (root(col) === "priv" && !isAdmin) { setTimeout(function () { try { fn(snapOf(col, null)); } catch (e) {} }, 0); return function () {}; }
          return stream(root(col)).sub(col, function (node) { try { fn(snapOf(col, node)); } catch (e) { if (W.console) console.error(e); } }, err);
        },
        doc: function (id) { return docRef(col, id); }
      };
    },
    doc: function (p) { var a = String(p).split("/"); return docRef(a[0], a.slice(1).join("/")); }
  };

  /* âges publics : calculés côté admin à partir des dates de naissance (qui restent privées) */
  function ageOf(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); if (!m) return null; var n = new Date(), a = n.getFullYear() - +m[1] - ((n.getMonth() + 1 < +m[2] || (n.getMonth() + 1 === +m[2] && n.getDate() < +m[3])) ? 1 : 0); return a >= 5 && a < 100 ? a : null; }
  /* âge affiché sur le site : adultes seulement (l'âge d'un mineur reste privé) */
  function agePublic(a) { return a != null && a >= 18 ? a : null; }
  function watchAges() {
    stream("pub").sub("ages", function (node) { agesPub = {}; if (node) Object.keys(node).forEach(function (k) { if (agePublic(node[k]) != null) agesPub[unescKey(k)] = node[k]; }); });
    if (!isAdmin) return;
    stream("priv").sub("birth", function (node) {
      var want = {};
      if (node) Object.keys(node).forEach(function (k) { var b = dec(node[k]); var a = agePublic(ageOf(b && b.d)); if (a != null) want[k] = a; });
      var cur = stream("pub").peek([escKey("ages")]) || {}, ops = {}, n = 0;
      Object.keys(want).forEach(function (k) { if (cur[k] !== want[k]) { ops[k] = want[k]; n++; } });
      Object.keys(cur).forEach(function (k) { if (!(k in want)) { ops[k] = null; n++; } });
      if (n) rest("PATCH", "pub/ages", ops).catch(function () {});
    });
  }

  /* ---------- window.claude ---------- */
  var isAdmin = false;
  var started = adminReady().then(function (ok) { isAdmin = !!ok; if (isAdmin) document.documentElement.classList.add("m30-admin"); if (!W.M30_NOSTREAM) watchAges(); return isAdmin; });
  var visitor = (function () { try { var v = localStorage.getItem("m30-v"); if (!v) { v = "v" + Math.random().toString(36).slice(2, 12); localStorage.setItem("m30-v", v); } return v; } catch (e) { return "visiteur"; } })();
  var api = {
    db: function () { return db; },
    user: function () { return { id: function () { return started.then(function (a) { return a ? C.adminUid : visitor; }); }, canEdit: function () { return started; }, name: function () { return started.then(function (a) { return a ? "Admin" : ""; }); } }; },
    downloads: function () {
      return { save: function (o) {
        var u = URL.createObjectURL(o.data), a = document.createElement("a");
        a.href = u; a.download = o.filename || "fichier"; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 5000); return Promise.resolve();
      } };
    }
  };
  W.claude = { use: function (name) { return started.then(function () { return api[name] ? api[name]() : null; }); } };
  W.M30FB = { enc: enc, dec: dec, escKey: escKey, unescKey: unescKey, base: base, rest: rest, token: token, signIn: signIn, signOut: signOut, isAdmin: function () { return started; }, readPath: readPath, ageOf: ageOf, agePublic: agePublic, db: db, cfg: C, setMarq: setMarq, marq: function () { return marq; } };
  /* espace joueurs : module à part, chargé après l'appli (sans effet sur elle s'il échoue) */
  (function () {
    var done = false;
    function go() { if (done || W.M30_NOSTREAM) return; done = true; try { var s = document.createElement("script"); s.src = "/v2/joueurs.js?v=18"; s.async = true; (document.body || document.head).appendChild(s); } catch (e) {} }
    /* sans attendre la fin du chargement des images : l'espace joueurs doit s'ouvrir tout de suite */
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(go, 300); }); else setTimeout(go, 300);
    W.addEventListener("hashchange", function () { if (/^#(mon-espace|admin-joueurs|marque|table-marque)$/.test(location.hash)) go(); });
  })();
  /* journal des points (analyse vidéo) : admin seul, sans effet sur l'appli s'il échoue */
  function loadJournal() {
    if (W.M30_NOSTREAM) return;
    try { var s = document.createElement("script"); s.src = "/v2/journal.js?v=3"; s.async = true; (document.body || document.head).appendChild(s); } catch (e) {}
  }
  started.then(function (a) {
    if (!a || W.M30_NOSTREAM) return;
    loadJournal();
  });
  /* inscriptions et paiements : chargé dans l'Admin seulement (et par joueurs.js quand une étape est ouverte au paiement) */
  started.then(function (a) {
    if (!a || W.M30_NOSTREAM) return; var fait = false;
    function pay() { if (fait || !/^#(admin|parametres)/.test(location.hash)) return; fait = true; try { var x = document.createElement("script"); x.src = "/v2/paiements.js?v=1"; x.async = true; (document.body || document.head).appendChild(x); } catch (e) {} }
    W.addEventListener("hashchange", pay); pay();
  });
  /* durée des échanges (page #echanges, fiches, duel) : toujours pour l'admin, à la demande pour un visiteur */
  started.then(function (a) {
    if (W.M30_NOSTREAM) return; var fait = false;
    function ech() { if (fait || !(a || /^#(echanges|joueur-|comparateur-|club30-joueur-)/.test(location.hash))) return; fait = true; try { var x = document.createElement("script"); x.src = "/v2/echanges.js?v=9"; x.async = true; (document.body || document.head).appendChild(x); } catch (e) {} }
    W.addEventListener("hashchange", ech); ech();
  });

  /* ---------- copie du site sur l'appareil, pour l'ouvrir sans réseau (sw.js) : page d'accueil du site seulement ---------- */
  if (!W.M30_NOSTREAM && location.pathname === "/" && "serviceWorker" in navigator && !W.obsstudio) W.addEventListener("load", function () {
    setTimeout(function () {
      navigator.serviceWorker.register("/sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function (r) {
        var u = performance.getEntriesByType("resource").map(function (x) { return x.name; }).filter(function (x) { return x.indexOf(location.origin + "/v2/") === 0 || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(x); });
        if (r.active) r.active.postMessage({ t: "garder", u: u });
      }).catch(function () {});
    }, 5000);
  });

  /* ---------- présence : combien de personnes sont sur le site en ce moment ----------
     Chaque visiteur signale sa présence toutes les 60 s (page visible) dans presence/<id> = {t, p}.
     L'admin voit le compte sur les pages Live et table de marque : l'offre gratuite de Firebase
     accepte 100 connexions simultanées, au-delà les nouveaux visiteurs ne reçoivent plus les données. */
  (function () {
    if (W.M30_NOSTREAM || !/^v[a-z0-9]{4,14}$/.test(visitor)) return;
    var LIVE = /^#(jour-j|essai-live|attente|essai-attente)/;
    function ping() {
      if (document.hidden) return;
      var body = { t: { ".sv": "timestamp" }, p: LIVE.test(location.hash) ? "live" : "site" };
      started.then(function (a) {
        if (a) return rest("PUT", "presence/" + visitor, body);
        return fetch(DB + "/presence/" + visitor + ".json?x-http-method-override=PUT", { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(body) });
      }).catch(function () {});
    }
    setTimeout(ping, 1500); setInterval(ping, 60000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) ping(); });
    W.addEventListener("hashchange", function () { setTimeout(ping, 300); });
    /* compteur pour l'admin */
    var SHOW = /^#(jour-j|table-marque|essai-live|essai-table|essai$)/, el = null, cleaned = false, last = 0;
    function chip() {
      if (!el) {
        el = document.createElement("div"); el.id = "m30pres"; el.setAttribute("role", "status");
        el.style.cssText = "position:fixed;right:max(10px,env(safe-area-inset-right,0px));bottom:max(10px,env(safe-area-inset-bottom,0px));z-index:2147483200;font:700 12px/1.2 system-ui,sans-serif;padding:6px 10px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.35);pointer-events:none;color:#fff";
        document.body.appendChild(el);
      }
      return el;
    }
    function count() {
      if (!SHOW.test(location.hash)) { if (el) el.hidden = true; return; }
      if (document.hidden || Date.now() - last < 15000) return; last = Date.now();
      readPath("presence").then(function (v) {
        var now = Date.now(), tot = 0, live = 0, old = {}, n = 0;
        Object.keys(v || {}).forEach(function (k) {
          var x = v[k] || {}, age = now - (+x.t || 0);
          if (age < 150000) { tot++; if (x.p === "live") live++; }
          else if (age > 864e5 && n < 400) { old[k] = null; n++; }
        });
        if (!cleaned && n) { cleaned = true; rest("PATCH", "presence", old).catch(function () {}); }
        var c = chip(), bg = tot >= 90 ? "#C8102E" : tot >= 70 ? "#E8A317" : "#1E7A4C";
        /* grand écran : au-dessus de la barre du bas du Live */
        c.style.bottom = /^#jour-j/.test(location.hash) && W.innerWidth > 1000 ? "76px" : "max(10px,env(safe-area-inset-bottom,0px))";
        c.hidden = false; c.style.background = bg; c.style.color = tot >= 70 && tot < 90 ? "#0B1628" : "#fff";
        c.textContent = "👁 " + tot + " en ligne · " + live + " sur le Live" + (tot >= 90 ? " · limite 100 !" : tot >= 70 ? " · proche de la limite" : "");
        c.title = "Visiteurs actifs depuis 2 min 30 (limite de l'offre gratuite Firebase : 100 connexions simultanées)";
      }, function () {});
    }
    started.then(function (a) {
      if (!a) return;
      setTimeout(count, 2500); setInterval(count, 5000);
      W.addEventListener("hashchange", function () { last = 0; count(); });
    });
  })();

  /* ---------- connexion admin : 30mfrance.fr/…/#connexion ---------- */
  function loginUI() {
    if (document.getElementById("m30-login")) return;
    var d = document.createElement("div"); d.id = "m30-login";
    d.innerHTML = '<style>#m30-login{position:fixed;inset:0;z-index:99999;background:rgba(7,15,28,.94);display:grid;place-items:center;padding:20px;font:500 16px Barlow,system-ui,sans-serif;color:#fff}#m30-login form{width:min(380px,100%);background:#0B1628;border:1px solid rgba(255,255,255,.12);border-radius:22px;padding:22px;display:flex;flex-direction:column;gap:12px}#m30-login h2{margin:0;font:700 30px "Barlow Condensed",sans-serif;text-transform:uppercase}#m30-login label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#B9C6DA}#m30-login input{height:48px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:#070F1C;color:#fff;padding:0 14px;font:600 16px Barlow,sans-serif}#m30-login button{height:50px;border:0;border-radius:14px;font:700 16px Barlow,sans-serif;cursor:pointer}#m30-login .go{background:#C8102E;color:#fff}#m30-login .no{background:transparent;color:#B9C6DA;border:1px solid rgba(255,255,255,.2)}#m30-login p{margin:0;font-size:13px;color:#8FA3C2}#m30-login .er{color:#FF8A96;min-height:1em}</style>' +
      '<form><h2>Connexion admin</h2><p>Compte Firebase de 30m FRANCE. Le mot de passe part directement chez Google.</p>' +
      '<label>E-mail<input type="email" name="e" autocomplete="username" required></label>' +
      '<label>Mot de passe<input type="password" name="p" autocomplete="current-password" required></label>' +
      '<button class="go" type="submit">Se connecter</button><button class="no" type="button">Annuler</button><p class="er" role="alert"></p></form>';
    document.body.appendChild(d);
    var f = d.querySelector("form"), er = d.querySelector(".er"), go = d.querySelector(".go");
    d.querySelector(".no").onclick = function () { location.hash = "30m"; d.remove(); };
    f.onsubmit = function (e) {
      e.preventDefault(); er.textContent = ""; go.disabled = true; go.textContent = "Connexion…";
      signIn(f.e.value.trim(), f.p.value).then(function (u) {
        if (u !== C.adminUid) { signOut(); throw new Error("NOT_ADMIN"); }
        location.hash = "admin"; location.reload();
      }).catch(function (x) {
        var m = String(x && x.message);
        er.textContent = /INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m) ? "E-mail ou mot de passe incorrect." : /NOT_ADMIN/.test(m) ? "Ce compte n'est pas administrateur." : /TOO_MANY/.test(m) ? "Trop d'essais : patiente quelques minutes." : "Connexion impossible (" + m + ").";
        go.disabled = false; go.textContent = "Se connecter";
      });
    };
  }
  function route() {
    var h = (location.hash || "").replace(/^#/, "");
    if (h === "connexion") { if (document.body) loginUI(); else document.addEventListener("DOMContentLoaded", loginUI); }
    if (h === "deconnexion") { signOut(); location.hash = "accueil"; location.reload(); }
  }
  W.addEventListener("hashchange", route); route();
})(window);
