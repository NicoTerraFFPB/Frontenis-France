/* =====================================================================
   30m FRANCE · Espace joueurs (aperçu caché : aucune entrée visible
   pour les visiteurs ; adresses #mon-espace et, pour l'admin, #admin-joueurs)
   Connexion : e-mail + mot de passe ou Google (Firebase Authentication).
   Données :
     users/<uid>            compte du joueur (lisible par lui seul et l'admin)
       email, name, created, consent, req {type, pid | first, last, at},
       pid (fiche reliée, posé par l'admin), status, photo_att, photo_at
     pub/players/<pid>      hand, club, bio : modifiables par le joueur relié
     pub/ages/<pid>         âge (calculé depuis la date de naissance)
     priv/birth/<pid>       date de naissance (joueur relié + admin)
   ===================================================================== */
(function (W) {
  "use strict";
  if (W.__mj) return; W.__mj = 1;
  var F = W.M30FB; if (!F) return;
  var C = F.cfg, DB = String(C.dbUrl).replace(/\/+$/, "");
  var SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  var FIRE = { apiKey: C.apiKey, authDomain: "m-france.firebaseapp.com", projectId: "m-france", databaseURL: C.dbUrl, appId: "1:270826417308:web:b8ca27614b36cc8722d159" };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  /* ---------- joueurs publics (lecture) ---------- */
  var players = [], playersReady = false, pWait = [];
  F.db.collection("players").onSnapshot(function (s) {
    players = s.docs.map(function (d) { var x = d.data() || {}; x.id = d.id; return x; });
    playersReady = true; pWait.splice(0).forEach(function (f) { f(); });
    if (cur === "me") draw(); else if (cur === "adm" && users) aDraw(); decorateProfile();
  });
  var tours = [], entries = [];
  F.db.collection("tournaments").onSnapshot(function (sn) { tours = sn.docs.map(function (d) { var x = d.data() || {}; x.id = d.id; return x; }).sort(function (a, b) { return (a.stage || 0) - (b.stage || 0); }); if (cur === "me" && uData && uData.pid) draw(); else if (cur === "adm" && users) aDraw(); });
  F.db.collection("entries").onSnapshot(function (sn) { entries = sn.docs.map(function (d) { var x = d.data() || {}; x.id = d.id; return x; }); if (cur === "me" && uData && uData.pid) draw(); else if (cur === "adm" && users) aDraw(); });
  function regOf(t) { var out = []; entries.forEach(function (e) { var r = e.regs && e.regs[t.id]; if (r) out.push({ id: e.id, p1: r.p1, p2: r.p2 }); }); return out; }
  function teamWith(t, pid) { var r = regOf(t); for (var i = 0; i < r.length; i++) { if (r[i].p1 === pid) return r[i].p2; if (r[i].p2 === pid) return r[i].p1; } if (t.teams) for (var k in t.teams) { var x = t.teams[k]; if (x && x.p1 === pid) return x.p2; if (x && x.p2 === pid) return x.p1; } return null; }
  /* même règle que la page de l'étape : les dates d'inscription du calendrier priment sur le réglage « ouvert / fermé » */
  var REG = { 2: { fs: 1, to: [2027, 0, 9] }, 3: { fs: 2, to: [2027, 1, 20] } };
  var MOIS = ["janvier", "février", "fevrier", "mars", "avril", "mai", "juin", "juillet", "août", "aout", "septembre", "octobre", "novembre", "décembre", "decembre"], MN = [0, 1, 1, 2, 3, 4, 5, 6, 7, 7, 8, 9, 10, 11, 11];
  function lastDay(txt) { var m = /(\d{1,2})\s+([a-zéû]+)\s+(\d{4})\s*$/i.exec(String(txt || "").trim()); if (!m) return null; var k = MOIS.indexOf(m[2].toLowerCase()); return k < 0 ? null : new Date(+m[3], MN[k], +m[1], 23, 59, 59); }
  function regState(t) {
    var r = REG[t.stage];
    if (r) {
      var now = new Date(), end = new Date(r.to[0], r.to[1], r.to[2], 23, 59, 59), from = null;
      if (r.fs) { var p = tours.filter(function (x) { return x.stage === r.fs; })[0]; from = p ? lastDay(p.date) : null; }
      if (now > end) return "closed";
      if (from && now <= from) return "soon";
      return "open";
    }
    return t.regOpen !== false ? "open" : "closed";
  }
  function upcoming() { return tours.filter(function (t) { return !t.pools; }); }
  function tLabel(t) { return (t.name || ("Étape " + (t.stage || ""))) + (t.date ? " · " + t.date : ""); }
  function pById(id) { for (var i = 0; i < players.length; i++) if (players[i].id === id) return players[i]; return null; }
  function pName(p) { return p ? ((p.first || "") + " " + (p.last || "")).trim() || p.name || "" : ""; }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

  /* ---------- Firebase Authentication (chargé à la demande) ---------- */
  var auth = null, authP = null, me = null, uData = null;
  function loadScript(u) { return new Promise(function (ok, ko) { var s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  function getAuth() {
    if (authP) return authP;
    authP = loadScript(SDK + "firebase-app-compat.js").then(function () { return loadScript(SDK + "firebase-auth-compat.js"); }).then(function () {
      var app = (W.firebase.apps && W.firebase.apps.length) ? W.firebase.app() : W.firebase.initializeApp(FIRE);
      auth = app.auth(); auth.languageCode = "fr";
      return new Promise(function (ok) {
        var first = true;
        auth.onAuthStateChanged(function (u) {
          me = u; uData = null; ext = { bourse: {}, recv: {}, sentSt: {}, at: 0 }; birthCache = null; tab = "acc";
          try { if (u) localStorage.setItem("m30-joueur", "1"); else localStorage.removeItem("m30-joueur"); } catch (e) {}
          if (u) loadUser().then(loadRole).then(function () { if (first) { first = false; ok(auth); } draw(); if (uData && uData.pid) loadExtra().then(function () { if (cur === "me") draw(); }); });
          else { pubMe(); role = null; if (F.setMarq) F.setMarq(null); W.dispatchEvent(new CustomEvent("m30-marq", { detail: null })); if (first) { first = false; ok(auth); } draw(); badge(); }
        });
      });
    });
    return authP;
  }
  function tok() { return me ? me.getIdToken() : Promise.reject(new Error("Non connecté")); }
  function call(method, path, body) {
    return tok().then(function (t) {
      var u = DB + "/" + path + ".json?auth=" + encodeURIComponent(t);
      if (method === "GET") return fetch(u, { cache: "no-store" });
      return fetch(u + "&x-http-method-override=" + method, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: body === undefined ? "" : JSON.stringify(body) });
    }).then(function (r) { if (!r.ok) throw new Error(r.status === 401 ? "Accès refusé" : "Erreur " + r.status); return r.status === 204 ? null : r.json(); });
  }
  /* accès « Table de marque » donné par l'admin (roles/<compte>) : relu toutes les minutes, pour qu'un retrait soit pris en compte */
  var role = null;
  function loadRole() {
    if (!me || !F.setMarq) return Promise.resolve();
    var u = me;
    return F.isAdmin().then(function (ok) {
      if (ok) return;
      return call("GET", "roles/" + u.uid).then(function (r) {
        if (me !== u) return;
        role = r && r.to >= Date.now() ? r : null; if (role) role.uid = u.uid;
        F.setMarq(role, function (force) { return me ? me.getIdToken(!!force) : Promise.reject(new Error("Non connecté")); });
        if (!role) W.dispatchEvent(new CustomEvent("m30-marq", { detail: null }));
        door();
      }, function () {});
    });
  }
  var refT = 0;
  W.addEventListener("m30-marq-refus", function () { if (Date.now() - refT > 5000) { refT = Date.now(); loadRole(); } });
  setInterval(function () { if (me && !document.hidden) { var had = !!role; loadRole().then(function () { if (had !== !!role && cur === "me") draw(); }); } }, 60000);
  function mqCard() {
    if (!role) return "";
    var soon = Date.now() < role.from, d = new Date(role.from);
    return '<a class="mj-season" href="#marque" style="background:#C8102E"><span class="k" style="color:#fff">Table de marque</span><h2 style="margin:6px 0 0">' + esc(role.lab || "") + '</h2><span style="color:#fff">' + (soon ? "Ton accès s'ouvre le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + "." : "Tu peux saisir les scores.") + '</span><span class="mj-more" style="color:#fff">Ouvrir ' + IC.arrow + "</span></a>";
  }
  function loadUser() { return call("GET", "users/" + me.uid).then(function (d) { uData = d || {}; pubMe(); }, function () { uData = {}; }); }
  /* accueil Frontenis : fiche du joueur connecté et état de ses demandes d'inscription (rien d'autre ne sort d'ici) */
  function pubMe() {
    var o = null, s;
    if (me && uData && uData.pid) { o = { pid: uData.pid, insc: {} }; Object.keys(uData.insc || {}).forEach(function (k) { if (uData.insc[k]) o.insc[F.unescKey(k)] = uData.insc[k].status || ""; }); }
    s = JSON.stringify(o); if (s === JSON.stringify(W.M30ME === undefined ? 0 : W.M30ME)) return;
    W.M30ME = o; try { if (o) localStorage.setItem("m30-me", s); else localStorage.removeItem("m30-me"); } catch (e) {}
    W.dispatchEvent(new Event("m30-me"));
  }
  function errMsg(e) {
    var c = (e && (e.code || e.message)) || "";
    if (/invalid-login|wrong-password|user-not-found|invalid-credential/.test(c)) return "E-mail ou mot de passe incorrect.";
    if (/email-already-in-use/.test(c)) return "Un compte existe déjà avec cet e-mail : connecte-toi.";
    if (/weak-password/.test(c)) return "Mot de passe trop court (6 caractères minimum).";
    if (/invalid-email/.test(c)) return "Adresse e-mail invalide.";
    if (/popup-closed|cancelled-popup/.test(c)) return "Connexion Google annulée.";
    if (/unauthorized-domain/.test(c)) return "Connexion Google pas encore activée pour ce site.";
    if (/operation-not-allowed/.test(c)) return "Ce mode de connexion n'est pas encore activé.";
    if (/too-many-requests/.test(c)) return "Trop d'essais : patiente quelques minutes.";
    if (/network/.test(c)) return "Pas de connexion internet.";
    return "Ça n'a pas marché (" + c + ").";
  }

  /* ---------- styles ---------- */
  var css = document.createElement("style");
  css.textContent = [
    "#mj{position:fixed;inset:0;z-index:9000;overflow:auto;background:#070F1C;color:#fff;font:500 16px Barlow,system-ui,sans-serif;-webkit-overflow-scrolling:touch}",
    "#mj *{box-sizing:border-box}#mj b{color:#fff}#mj a{color:#FFEB7A}",
    "#mj .w{max-width:560px;margin:0 auto;padding:calc(18px + env(safe-area-inset-top,0px)) 18px calc(40px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:16px}",
    "#mj .top{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px}",
    "#mj .lg{font:700 20px 'Barlow Condensed',sans-serif}#mj .lg b{font-size:22px}#mj .lg i{font-style:normal;color:#FF6F7F}",
    "#mj .x{min-width:44px;height:44px;border-radius:12px;border:0;background:rgba(255,255,255,.08);color:#fff;font:600 14px Barlow,sans-serif;padding:0 14px;cursor:pointer}",
    "#mj h1{color:#fff;margin:0;font:700 36px/0.95 'Barlow Condensed',sans-serif;text-transform:uppercase}",
    "#mj .k{font:600 13px 'Barlow Condensed',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#FF8A96}",
    "#mj p{margin:0;color:#B9C6DA;line-height:1.45;font-size:15px}",
    "#mj .card{background:#0B1628;border:1px solid rgba(255,255,255,.1);border-radius:20px;padding:18px;display:flex;flex-direction:column;gap:12px}",
    "#mj label{text-transform:none;letter-spacing:0;display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#B9C6DA}",
    "#mj input,#mj textarea,#mj select{border-radius:12px;border:1px solid rgba(255,255,255,.2);background:#070F1C;color:#fff;padding:12px 14px;font:600 16px Barlow,sans-serif;width:100%}",
    "#mj textarea{min-height:90px;resize:vertical;line-height:1.4}",
    "#mj .b{height:52px;border:0;border-radius:14px;font:700 16px Barlow,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;text-decoration:none}",
    "#mj .b:disabled{opacity:.45}#mj .r{background:#C8102E;color:#fff}#mj .g{background:#fff;color:#0B1628}#mj .o{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.25)}#mj .ok{background:#2ECC71;color:#06210F}",
    "#mj .row{display:flex;gap:10px;flex-wrap:wrap}#mj .row>*{flex:1 1 140px}",
    "#mj .sep{display:flex;align-items:center;gap:10px;font-size:12px;color:#8FA3C2}#mj .sep::before,#mj .sep::after{content:'';flex:1;height:1px;background:rgba(255,255,255,.15)}",
    "#mj .er{color:#FF8A96;font-size:14px;min-height:1em}#mj .ms{color:#6BE39B;font-size:14px;min-height:1em}",
    "#mj .pl{display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;background:rgba(255,255,255,.05);border:2px solid transparent;color:#fff;font:inherit;text-align:left;cursor:pointer;width:100%}",
    "#mj .pl.on{border-color:#FFEB7A;background:rgba(255,235,122,.08)}",
    "#mj .av{width:52px;height:52px;flex:none;border-radius:50%;background:#0055A4;display:grid;place-items:center;font:700 20px 'Barlow Condensed',sans-serif;overflow:hidden}#mj .av img{width:100%;height:100%;object-fit:cover}",
    "#mj .big .av{width:88px;height:88px;font-size:32px}",
    "#mj .seg{display:grid;grid-template-columns:1fr 1fr;gap:8px}#mj .seg button{height:48px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff;font:700 15px Barlow,sans-serif;cursor:pointer}#mj .seg button.on{background:#FFEB7A;color:#0B1628;border-color:#FFEB7A}",
    "#mj .tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:5px 10px;border-radius:999px;background:rgba(255,176,32,.15);color:#FFD27A}",
    "#mj .chk{flex-direction:row;align-items:flex-start;gap:10px;font-weight:500;font-size:14px;color:#DCE4F0}#mj .chk input{width:22px;height:22px;flex:none;margin:0}",
    "#mj .li{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}",
    "#mj .ph{width:120px;height:120px;border-radius:14px;object-fit:cover}",
    ".mj-pf{margin:18px 0;padding:14px 16px;border-radius:16px;background:rgba(0,85,164,.12);border:1px solid rgba(0,85,164,.3);display:flex;flex-direction:column;gap:6px}",
    ".mj-pf b{font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.75}.mj-pf p{margin:0;line-height:1.45}",
    ".mj-door{position:relative;text-decoration:none;width:auto!important;min-width:42px;padding:0 8px;grid-auto-flow:column;gap:7px;align-items:center}",
    ".mj-door .mj-dl{display:none;font:700 14px Barlow,system-ui,sans-serif;white-space:nowrap}",
    "@media (min-width:1100px){.mj-door .mj-dl{display:inline}}",
    ".mj-door .mj-dot{display:none;position:absolute;top:7px;right:6px;width:8px;height:8px;border-radius:50%;background:#FFEB7A;box-shadow:0 0 0 2px #0B1628}",
    ".mj-door.mj-prev .mj-dot{display:block}",
    ".mj-door:hover{background:rgba(255,255,255,.08)}",
    "@media (max-width:899px){#gnav .mj-door{display:none!important}}",
    ".mj-d30{position:relative;margin-left:auto;display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 14px 0 11px;border-radius:999px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:#fff!important;text-decoration:none;font:700 14px Barlow,system-ui,sans-serif;white-space:nowrap;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}",
    ".mj-d30:hover{background:rgba(255,255,255,.16)}.mj-d30 svg{width:20px;height:20px}",
    ".mj-d30 .mj-dot{display:none;position:absolute;top:-2px;right:-2px;width:10px;height:10px;border-radius:50%;background:#FFEB7A;box-shadow:0 0 0 2px #0B1628}.mj-d30.mj-prev .mj-dot{display:block}",
    "#v-30m .m30-top .m30-w{display:flex;align-items:center;gap:10px}",
    "@media (max-width:560px){#v-30m .m30-w:has(.m30-priv) .mj-d30{padding:0 10px}#v-30m .m30-w:has(.m30-priv) .mj-d30 span{display:none}}",
    "#gnav .gn-in>.gn-bl{min-width:0;overflow:hidden}#gnav .gn-in>.gn-bl .gn-brand{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".mj-fl{display:block;margin-top:8px;font-size:12px;opacity:.8}.mj-fl a{color:inherit;text-decoration:underline;text-underline-offset:2px}",
    "#mj .w.mj-in{padding-bottom:calc(96px + env(safe-area-inset-bottom,0px))}",
    "#mj h1,#mj h2,#mj h3{color:inherit!important;border:0!important;background:none!important;padding:0!important;box-shadow:none!important;-webkit-text-fill-color:currentColor}#mj h1::before,#mj h1::after,#mj h2::before,#mj h2::after{content:none!important;display:none!important}",
    "#mj .w.mj-in>.er:not(:empty),#mj .w.mj-in>.ms:not(:empty){position:fixed;left:16px;right:16px;bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:3;max-width:528px;margin:0 auto;padding:12px 16px;border-radius:14px;background:#13284A;box-shadow:0 10px 30px rgba(0,0,0,.45);font-weight:600}",
    "#mj .w.mj-in>.ms:not(:empty){background:#0F3A24;color:#B8F5CF}#mj .w.mj-in>.er:not(:empty){background:#4A1220;color:#FFC2CA}",
    "#mj .k{display:block}#mj .mj-sec{margin:6px 0 -4px}",
    ".mj-n{position:absolute;top:2px;right:0;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#FF4A5E;color:#fff;font:800 11px/18px Barlow,system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #0B1628}",
    ".mj-d30 .mj-n{top:-6px;right:-6px}.mj-dsh{position:relative}.mj-dsh .mj-n{position:static;margin-left:8px;display:inline-block}",
    ".mj-door .mj-n~.mj-dot,.mj-d30 .mj-n~.mj-dot{display:none!important}",
    "#mj .av.sm{width:46px;height:46px;font-size:18px}",
    "#mj .mj-hd{display:flex;align-items:center;gap:12px}#mj .mj-hi{flex:1;display:flex;flex-direction:column;line-height:1.15}#mj .mj-hi span{font-size:13px;color:#8FA3C2}#mj .mj-hi b{font:700 24px 'Barlow Condensed','Arial Narrow',sans-serif;text-transform:uppercase;letter-spacing:.02em}",
    "#mj .mj-bell{position:relative;width:46px;height:46px;border-radius:14px;border:0;background:rgba(255,255,255,.08);color:#fff;display:grid;place-items:center;cursor:pointer}#mj .mj-bell.on{background:#FFEB7A;color:#0B1628}",
    "#mj .mj-bell i{position:absolute;top:6px;right:6px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#FF4A5E;color:#fff;font:800 11px/17px Barlow,sans-serif;font-style:normal;box-shadow:0 0 0 2px #070F1C}",
    "#mj .mj-tb{position:fixed;left:0;right:0;bottom:0;z-index:2;display:grid;grid-template-columns:repeat(3,1fr);padding:8px 8px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(11,22,40,.96);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-top:1px solid rgba(255,255,255,.1)}",
    "#mj .mj-tb button{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 0;border:0;background:none;color:#8FA3C2;font:600 12px Barlow,sans-serif;cursor:pointer;border-radius:12px}#mj .mj-tb button.on{color:#FFEB7A}#mj .mj-tb svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
    "#mj .mj-tb button i{position:absolute;top:0;left:calc(50% + 6px);min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#FF4A5E;color:#fff;font:800 11px/17px Barlow,sans-serif;font-style:normal}",
    "@media (min-width:640px){#mj .mj-tb{left:50%;right:auto;width:560px;transform:translateX(-50%);border:1px solid rgba(255,255,255,.1);border-bottom:0;border-radius:18px 18px 0 0}}",
    "#mj .mj-season{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:14px;padding:20px;border-radius:22px;background:linear-gradient(140deg,#13284A,#0B1628 60%);border:1px solid rgba(255,255,255,.1);color:#fff;text-decoration:none}",
    "#mj .mj-wm{position:absolute;right:-8px;top:-34px;font:700 170px/1 'Barlow Condensed','Arial Narrow',sans-serif;color:rgba(255,255,255,.04);pointer-events:none}",
    "#mj .mj-g2{display:grid;grid-template-columns:1fr 1fr;gap:14px 12px}#mj .mj-g2>div{display:flex;flex-direction:column;gap:2px}#mj .mj-g2 b{font:700 40px/1 'Barlow Condensed','Arial Narrow',sans-serif}#mj .mj-g2 b.y{color:#FFEB7A}#mj .mj-g2 b sup{font-size:18px}#mj .mj-g2 b small{font-size:20px;color:#8FA3C2}#mj .mj-g2 span{font-size:13px;color:#B9C6DA}",
    "#mj .mj-line{display:flex;align-items:center;gap:8px;font-size:14px;color:#DCE4F0}#mj .mj-more{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:700;color:#FFEB7A}",
    "#mj .mj-cta{display:flex;flex-direction:column;gap:8px;padding:20px;border-radius:22px;background:linear-gradient(150deg,#D4153A,#A00D25);box-shadow:0 16px 36px rgba(200,16,46,.35)}",
    "#mj .mj-cta-h{display:flex;justify-content:space-between;align-items:center}#mj .mj-live{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}#mj .mj-live::before{content:'';width:8px;height:8px;border-radius:50%;background:#fff;animation:mjp 1.6s infinite}",
    "@keyframes mjp{50%{opacity:.25}}@media (prefers-reduced-motion:reduce){#mj .mj-live::before{animation:none}}",
    "#mj .mj-pill{font:700 18px 'Barlow Condensed',sans-serif;background:rgba(0,0,0,.22);padding:3px 11px;border-radius:999px}",
    "#mj .mj-cta h2{margin:2px 0 0;font:700 34px/.95 'Barlow Condensed','Arial Narrow',sans-serif;text-transform:uppercase}#mj .mj-cta>span{font-size:15px}#mj .mj-cta .mj-sub{font-size:13px;opacity:.85}",
    "#mj .mj-ins{display:flex;flex-direction:column;gap:8px;margin-top:6px}#mj .mj-ins select{background:rgba(0,0,0,.25);border-color:rgba(255,255,255,.35)}#mj .mj-ins .b.g{justify-content:space-between;padding:0 18px}",
    "#mj .mj-link{border:0;background:none;color:#fff;font:700 14px Barlow,sans-serif;display:flex;align-items:center;gap:6px;padding:6px 0;cursor:pointer;text-align:left}",
    "#mj .mj-next{display:flex;flex-direction:column;gap:10px;padding:18px 20px;border-radius:22px;background:#0B1628;border:1px solid rgba(255,235,122,.25)}#mj .mj-cd{display:flex;align-items:center;gap:16px}#mj .mj-cd>b{font:700 44px/1 'Barlow Condensed',sans-serif;color:#FFEB7A;white-space:nowrap}#mj .mj-cd div{display:flex;flex-direction:column}#mj .mj-cd div span{font-size:13px;color:#B9C6DA}",
    "#mj .mj-list{display:flex;flex-direction:column;gap:8px}#mj .mj-it,#mj .mj-sk{display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:rgba(255,255,255,.05)}",
    "#mj .mj-dt{width:50px;flex:none;text-align:center;display:flex;flex-direction:column}#mj .mj-dt b{font:700 24px/1 'Barlow Condensed',sans-serif}#mj .mj-dt span{font-size:12px;color:#8FA3C2}",
    "#mj .mj-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}#mj .mj-tx>b{font-size:15px}#mj .mj-tx>span,#mj .mj-tx small{font-size:13px;color:#B9C6DA}",
    "#mj .mj-st{flex:none;font-size:12px;font-weight:800;padding:5px 10px;border-radius:999px}#mj .mj-st.ok{background:rgba(46,204,113,.15);color:#6BE39B}#mj .mj-st.wait{background:rgba(255,176,32,.15);color:#FFD27A}#mj .mj-st.no{background:rgba(255,74,94,.15);color:#FF8A96}",
    "#mj .mj-gm .mj-dt{width:66px}#mj .mj-gm .mj-dt b{font-size:22px;color:#FFEB7A}#mj .mj-gm .mj-dt span{margin-top:4px}#mj .mj-tx small{font-size:12px;color:#8FA3C2}#mj .mj-calall{gap:10px}",
    "#mj .mj-cal{position:relative;flex:none}#mj .mj-cal summary{list-style:none;width:40px;height:40px;border-radius:12px;background:rgba(255,235,122,.12);color:#FFEB7A;display:grid;place-items:center;cursor:pointer}#mj .mj-cal summary::-webkit-details-marker{display:none}",
    "#mj .mj-cal>div{position:absolute;right:0;top:46px;z-index:4;min-width:210px;display:flex;flex-direction:column;padding:6px;border-radius:14px;background:#13284A;border:1px solid rgba(255,255,255,.15);box-shadow:0 14px 30px rgba(0,0,0,.45)}",
    "#mj .mj-cal>div a,#mj .mj-cal>div button{display:block;text-align:left;padding:11px 12px;border-radius:10px;border:0;background:none;color:#fff;font:600 14px Barlow,sans-serif;text-decoration:none;cursor:pointer}#mj .mj-cal>div a:hover,#mj .mj-cal>div button:hover{background:rgba(255,255,255,.08)}",
    "#mj .mj-x{width:32px;height:32px;flex:none;border:0;border-radius:10px;background:rgba(255,255,255,.08);color:#fff;font-size:18px;cursor:pointer}",
    "#mj .mj-prof{display:flex;align-items:center;gap:14px;text-align:left;padding:16px;border-radius:18px;border:1px dashed rgba(255,235,122,.4);background:rgba(255,235,122,.06);color:#fff;cursor:pointer;font:inherit}#mj .mj-prof div{flex:1;display:flex;flex-direction:column;gap:4px}#mj .mj-prof span{font-size:13px;color:#B9C6DA}",
    "#mj .mj-prof i{width:46px;height:46px;flex:none;border-radius:50%;background:conic-gradient(#FFEB7A var(--p),rgba(255,255,255,.12) 0);-webkit-mask:radial-gradient(circle 16px,transparent 98%,#000 100%);mask:radial-gradient(circle 16px,transparent 98%,#000 100%)}",
    "#mj .mj-hero2{display:flex;flex-direction:column;gap:6px}#mj .mj-hero2 h1{font-size:34px}",
    "#mj .mj-invite{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:22px 18px;border-radius:24px;background:#0B1628;border:1px solid rgba(255,235,122,.45);box-shadow:0 0 0 6px rgba(255,235,122,.06)}",
    "#mj .mj-invite h2{margin:0;font:700 30px/1 'Barlow Condensed',sans-serif;text-transform:uppercase}#mj .mj-invite p{margin:0}#mj .mj-invite .row{width:100%}",
    "#mj .mj-duo{display:flex}#mj .mj-duo .av{width:58px;height:58px;border:4px solid #0B1628;font-size:22px}#mj .mj-duo .av+.av{margin-left:-14px;background:#C8102E}",
    "#mj .mj-note{font-style:italic;color:#DCE4F0!important}",
    "#mj .mj-chips{display:flex;gap:8px;overflow-x:auto}#mj .mj-chips button{flex:none;height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:none;color:#fff;font:700 14px Barlow,sans-serif;cursor:pointer}#mj .mj-chips button.on{background:#fff;color:#0B1628}",
    "#mj .mj-et{display:flex;flex-direction:column;padding:2px 2px 0}#mj .mj-et b{font:700 24px 'Barlow Condensed',sans-serif;text-transform:uppercase}#mj .mj-et span{font-size:13px;color:#B9C6DA}",
    "#mj .mj-me.on{border-color:rgba(46,204,113,.45);background:rgba(46,204,113,.06)}#mj .mj-sw{display:flex;align-items:center;gap:12px}#mj .mj-sw div{flex:1;display:flex;flex-direction:column;gap:2px}#mj .mj-sw span{font-size:13px;color:#B9C6DA}",
    "#mj .mj-tg{width:56px;height:32px;flex:none;border-radius:16px;border:0;background:rgba(255,255,255,.2);position:relative;cursor:pointer;transition:background .2s}#mj .mj-tg i{position:absolute;top:3px;left:3px;width:26px;height:26px;border-radius:50%;background:#fff;transition:transform .2s cubic-bezier(.23,1,.32,1)}#mj .mj-tg.on{background:#2ECC71}#mj .mj-tg.on i{transform:translateX(24px)}",
    "#mj .mj-wa{display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:18px;background:rgba(37,211,102,.1);border:1px solid rgba(37,211,102,.35)}#mj .mj-wa p{margin:0;color:#DCE4F0}#mj .b.wa{background:#25D366;color:#06210F}",
    "#mj .mj-chs{display:flex;flex-wrap:wrap;gap:5px}#mj .mj-chs em{font-style:normal;font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.08);color:#DCE4F0}",
    "#mj .mj-sm{flex:none;height:38px;padding:0 14px;border-radius:12px;border:0;background:#FFEB7A;color:#0B1628;font:800 14px Barlow,sans-serif;cursor:pointer}#mj .mj-sm.off{background:rgba(255,255,255,.1);color:#fff;font-weight:700}",
    "#mj .mj-nt{display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:rgba(255,255,255,.04);border:0;color:#fff;text-align:left;font:inherit;cursor:pointer}#mj .mj-nt.new{background:rgba(255,235,122,.08);box-shadow:inset 3px 0 0 #FFEB7A}",
    "#mj .mj-ni{width:40px;height:40px;flex:none;border-radius:12px;display:grid;place-items:center;font-size:18px;background:rgba(255,255,255,.08)}#mj .mj-ni.ok{color:#6BE39B}#mj .mj-ni.no{color:#FF8A96}",
    /* 23 déc. : même style que le reste du site (halos, verre, titres sport). L'écran admin garde le sien. */
    "#mj.mj-v{background:radial-gradient(90vmax 80vmax at -10% -10%,rgba(0,85,164,.75),transparent 62%),radial-gradient(80vmax 80vmax at 110% 110%,rgba(200,16,46,.6),transparent 62%),#060B16;background-attachment:fixed;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Barlow,system-ui,sans-serif}",
    "#mj.mj-v h1{font:italic 800 46px/.92 'Barlow Condensed','Arial Narrow',sans-serif}#mj.mj-v h2{font-style:italic;font-weight:800}#mj.mj-v .mj-hero2 h1{font-size:40px}",
    "#mj.mj-v .k{font:600 14px/1.2 inherit;font-family:inherit;letter-spacing:0;text-transform:none;color:rgba(235,240,250,.68)}#mj.mj-v p{color:rgba(235,240,250,.72)}",
    "#mj.mj-v :is(.card,.mj-season,.mj-next,.mj-it,.mj-sk,.mj-nt,.mj-invite){background:rgba(255,255,255,.07);border:0;box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14),inset 0 1px 0 rgba(255,255,255,.08)}#mj.mj-v .card{border-radius:22px}",
    "#mj.mj-v .mj-nt.new{box-shadow:inset 3px 0 0 #FFD60A,inset 0 0 0 .5px rgba(255,255,255,.14)}#mj.mj-v .mj-duo .av{border-color:#1A2440}",
    "#mj.mj-v :is(.b,.x,.mj-sm){border-radius:26px;font-family:inherit;font-weight:600}#mj.mj-v .b.o{border:0;background:rgba(255,255,255,.12)}#mj.mj-v .x{border-radius:22px;background:rgba(255,255,255,.12)}#mj.mj-v .row .b{padding:0 12px;line-height:1.15;font-size:15px}",
    "#mj.mj-v :is(input,textarea,select){background:rgba(0,0,0,.28);border-color:rgba(255,255,255,.2);border-radius:14px;font-family:inherit}#mj.mj-v label{font-size:14px;color:rgba(235,240,250,.8)}#mj.mj-v select option{background:#13203A;color:#fff}",
    "#mj.mj-v .mj-hi b{font:italic 800 27px/1 'Barlow Condensed','Arial Narrow',sans-serif}#mj.mj-v .mj-g2 b,#mj.mj-v .mj-cd>b,#mj.mj-v .mj-dt b{font-family:ui-rounded,'SF Pro Rounded',-apple-system,BlinkMacSystemFont,Barlow,sans-serif}#mj.mj-v .mj-g2 b{font-size:34px}#mj.mj-v .mj-dt b{font-size:20px}#mj.mj-v .mj-cd>b{font-size:36px}",
    "#mj.mj-v .mj-tb{left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:7px;border:0;border-radius:30px;background:rgba(20,28,50,.86);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.18),0 10px 30px rgba(0,0,0,.4)}#mj.mj-v .mj-tb button{border-radius:24px;font-family:inherit}#mj.mj-v .mj-tb button.on{background:rgba(255,255,255,.12)}",
    "@media (min-width:640px){#mj.mj-v .mj-tb{left:50%;right:auto;width:524px}}",
    "#mj .mj-op{display:flex;align-items:center;gap:12px;padding:14px 18px;border-radius:22px;background:linear-gradient(135deg,#E11D3F,#B00C28)}#mj .mj-op i{flex:none;width:9px;height:9px;border-radius:50%;background:#fff}#mj .mj-op b{display:block;font:italic 800 24px/1 'Barlow Condensed','Arial Narrow',sans-serif;text-transform:uppercase}#mj .mj-op small{display:block;margin-top:3px;font-size:14px;font-weight:600}",
    "#mj .csub{margin:0;--fx-mut:rgba(235,240,250,.68);--fx-sep:rgba(255,255,255,.1);--fx-glass:rgba(255,255,255,.07);--fx-edge:rgba(255,255,255,.14)}",
    "@media print{#mj,.mj-door,.mj-fl{display:none}}"
  ].join("");
  document.head.appendChild(css);

  /* ---------- routeur ---------- */
  var box = null, cur = null, step = "login", msg = { er: "", ms: "" };
  function route() {
    var h = (location.hash || "").replace(/^#/, "");
    var want = h === "mon-espace" ? "me" : h === "admin-joueurs" ? "adm" : null;
    if (!want) { close(); return; }
    cur = want; open(); box.classList.toggle("mj-v", want === "me");
    if (want === "me") { draw(); getAuth().then(draw, function () { msg.er = "Impossible de charger la connexion. Vérifie ta connexion internet."; draw(); }); }
    else admin();
  }
  function open() { if (!box) { box = document.createElement("div"); box.id = "mj"; document.body.appendChild(box); } document.documentElement.style.overflow = "hidden"; }
  function close() { if (box) { box.remove(); box = null; } cur = null; document.documentElement.style.overflow = ""; }
  function shell(inner) {
    return '<div class="w"><div class="top"><span class="lg"><b>30</b><i>m</i> FRANCE</span><button class="x" data-a="quit">' + (cur === "adm" ? "‹ Admin" : "Fermer") + "</button></div>" + inner + "</div>";
  }

  /* ---------- écrans joueur ---------- */
  function draw() {
    if (!box || cur !== "me") return;
    var h;
    if (!auth) h = '<p>Chargement…</p>';
    else if (!me) h = step === "signup" ? vSignup() : step === "reset" ? vReset() : vLogin();
    else if (!uData) h = '<p>Chargement de ton compte…</p>';
    else if (uData.pid) h = vProfile();
    else h = mqCard() + (uData.req ? vWaiting() : vClaim());
    box.innerHTML = shell(h + '<p class="er" role="alert">' + esc(msg.er) + '</p><p class="ms" role="status">' + esc(msg.ms) + "</p>");
    var wv = box.querySelector(".w"); if (wv && me && uData && uData.pid) wv.classList.add("mj-in");
    bind();
  }
  function head(k, t, p) { return '<div style="display:flex;flex-direction:column;gap:8px"><span class="k">' + k + "</span><h1>" + t + "</h1>" + (p ? "<p>" + p + "</p>" : "") + "</div>"; }
  var G = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';
  function vLogin() {
    var ot = openTours()[0], or = ot && REG[ot.stage], oe = or ? new Date(or.to[0], or.to[1], or.to[2]) : null;
    return head("Espace joueurs", "Connexion", ot ? "Connecte-toi pour inscrire ton équipe, suivre tes stats et ton palmarès." : "Ton espace pour compléter ta fiche, suivre tes stats et ton palmarès.") +
      (ot ? '<div class="mj-op"><i></i><span><b>Étape ' + esc(ot.stage || "") + (ot.place ? " · " + esc(ot.place) : "") + "</b><small>Inscriptions ouvertes" + (oe ? " jusqu'au " + oe.getDate() + " " + MOIS2[oe.getMonth()] : "") + "</small></span></div>" : "") +
      '<div class="card"><button class="b g" data-a="google">' + G + 'Continuer avec Google</button><div class="sep">ou</div>' +
      '<form data-f="login" style="display:flex;flex-direction:column;gap:12px"><label>E-mail<input name="e" type="email" autocomplete="email" required></label>' +
      '<label>Mot de passe<input name="p" type="password" autocomplete="current-password" required></label><button class="b r" type="submit">Se connecter</button></form>' +
      '<div class="row"><button class="b o" data-a="toSignup">Créer mon compte</button><button class="b o" data-a="toReset">Mot de passe oublié</button></div></div>' +
      '<p style="font-size:13px">Pas besoin de compte pour suivre les résultats et le Live.</p>';
  }
  function consent() { return '<label class="chk"><input type="checkbox" name="c" required><span>J\'accepte que mon nom, ma photo (une fois validée), mon âge (si je suis majeur), ma main forte, mon club et ma présentation apparaissent sur 30mfrance.fr. Ma date de naissance et mon e-mail restent privés. <a href="/donnees-personnelles/" target="_blank" rel="noopener">En savoir plus</a></span></label>'; }
  function vSignup() {
    return head("Espace joueurs", "Créer mon compte") +
      '<div class="card"><button class="b g" data-a="google">' + G + 'Créer avec Google</button><div class="sep">ou</div>' +
      '<form data-f="signup" style="display:flex;flex-direction:column;gap:12px"><label>Prénom et nom<input name="n" autocomplete="name" required></label>' +
      '<label>E-mail<input name="e" type="email" autocomplete="email" required></label><label>Mot de passe (6 caractères minimum)<input name="p" type="password" autocomplete="new-password" minlength="6" required></label>' +
      consent() + '<button class="b r" type="submit">Créer mon compte</button></form><button class="b o" data-a="toLogin">J\'ai déjà un compte</button></div>';
  }
  function vReset() {
    return head("Espace joueurs", "Mot de passe oublié", "Tu vas recevoir un e-mail pour en choisir un nouveau.") +
      '<div class="card"><form data-f="reset" style="display:flex;flex-direction:column;gap:12px"><label>E-mail<input name="e" type="email" autocomplete="email" required></label><button class="b r" type="submit">Recevoir l\'e-mail</button></form><button class="b o" data-a="toLogin">Retour</button></div>';
  }
  var pick = null, qy = "";
  function vClaim() {
    var list = !playersReady ? "<p>Chargement des joueurs…</p>" : players.filter(function (p) { var n = norm(pName(p) + " " + (p.name || "")); return norm(qy).split(/[\s-]+/).filter(Boolean).every(function (w) { return n.indexOf(w) >= 0; }); })
      .sort(function (a, b) { return norm(a.last).localeCompare(norm(b.last)); }).slice(0, 12).map(function (p) {
        return '<button class="pl' + (pick === p.id ? " on" : "") + '" data-pick="' + esc(p.id) + '">' + av(p) + '<span style="flex:1"><b>' + esc((p.last || "").toUpperCase() + " " + (p.first || "")) + "</b></span></button>";
      }).join("") || (players.length ? "<p>Aucun joueur ne correspond.</p>" : "<p>Aucune fiche joueur dans la base pour l'instant.</p>");
    var needConsent = !(uData && uData.consent);
    return head("Première connexion", "Qui es-tu ?", "Retrouve ta fiche joueur : tu gardes tes points, tes stats et ton palmarès.") +
      '<div class="card"><label>Rechercher ton nom<input data-q type="search" value="' + esc(qy) + '" placeholder="Ex. : Terranova"></label><div style="display:flex;flex-direction:column;gap:8px">' + list + "</div>" +
      (needConsent ? '<form data-f="cons">' + consent() + "</form>" : "") +
      '<button class="b r" data-a="claim"' + (pick ? "" : " disabled") + ">C'est moi, envoyer la demande</button></div>" +
      '<div class="card"><b>Je n\'ai pas encore de fiche</b><form data-f="new" style="display:flex;flex-direction:column;gap:12px"><div class="row"><label>Prénom<input name="f" required></label><label>Nom<input name="l" required></label></div><button class="b o" type="submit">Demander la création de ma fiche</button></form></div>' +
      '<button class="b o" data-a="out">Se déconnecter</button>' + delBtn();
  }
  function vWaiting() {
    var r = uData.req || {}, p = r.pid ? pById(r.pid) : null;
    return head("Espace joueurs", "Demande envoyée", "L'organisation vérifie que c'est bien toi, puis ouvre ta fiche. Reviens un peu plus tard.") +
      '<div class="card"><span class="tag">En attente de validation</span><p>' + (p ? "Fiche demandée : <b>" + esc(pName(p)) + "</b>" : "Nouvelle fiche : <b>" + esc((r.first || "") + " " + (r.last || "")) + "</b>") + "</p>" +
      (uData.status === "refuse" ? '<p class="er">Ta demande n\'a pas été acceptée. Contacte l\'organisation ou refais une demande.</p>' : "") +
      '<button class="b r" data-a="refresh">Actualiser</button><button class="b o" data-a="cancelReq">Modifier ma demande</button></div><button class="b o" data-a="out">Se déconnecter</button>' + delBtn();
  }
  var birthCache = null, tab = "acc", ext = { bourse: {}, recv: {}, sentSt: {}, at: 0 }, lastInvite = null;
  /* ---------- données en plus pour le joueur relié : bourse, invitations ---------- */
  function openTours() { return upcoming().filter(function (t) { return regState(t) === "open"; }); }
  function loadExtra() {
    if (!me || !uData || !uData.pid) return Promise.resolve();
    var pid = uData.pid, tids = upcoming().map(function (t) { return t.id; }), sent = uData.sent || {};
    var jobs = [call("GET", "bourse").then(function (d) { ext.bourse = d || {}; }, function () {})];
    var recv = {}, sst = {};
    jobs.push(loadPay(pid));
    tids.forEach(function (tid) {
      var k = F.escKey(tid);
      jobs.push(call("GET", "invit/" + k + "/" + F.escKey(pid)).then(function (d) { if (d) recv[tid] = d; }, function () {}));
      Object.keys(sent[k] || {}).forEach(function (to) {
        jobs.push(call("GET", "invit/" + k + "/" + to + "/" + F.escKey(pid)).then(function (d) { (sst[tid] = sst[tid] || {})[F.unescKey(to)] = d || { status: "annulee" }; }, function () {}));
      });
    });
    return Promise.all(jobs).then(function () {
      ext.recv = recv; ext.sentSt = sst; ext.at = Date.now();
      /* invitation que j'ai envoyée et qui a été acceptée : je sors de la bourse de cette étape */
      Object.keys(sst).forEach(function (tid) { Object.keys(sst[tid]).forEach(function (to) { if (sst[tid][to].status === "ok" && ext.bourse[F.escKey(tid)] && ext.bourse[F.escKey(tid)][F.escKey(pid)]) { call("DELETE", "bourse/" + F.escKey(tid) + "/" + F.escKey(pid)).catch(function () {}); delete ext.bourse[F.escKey(tid)][F.escKey(pid)]; } }); });
      badge();
    });
  }
  /* ---------- paiement des inscriptions : rien tant qu'aucune étape n'est ouverte (pub/pay vide) ---------- */
  function payKey(t) { return "ff_" + F.escKey(t.id); }
  function loadPay(pid) {
    return call("GET", "pub/pay").then(function (d) {
      if (!d) { ext.pay = null; return; }
      var o = { c: d, r: {}, d: {}, m: {} }, me_ = F.escKey(pid), js = [];
      if (!W.M30PAY) js.push(new Promise(function (ok) { var s = document.createElement("script"); s.src = "/v2/paiements.js?v=1"; s.onload = s.onerror = ok; document.head.appendChild(s); }));
      tours.forEach(function (t) {
        var k = payKey(t), mate = d[k] && teamWith(t, pid); if (!mate) return;
        js.push(call("GET", "priv/pay/p/" + k + "/" + me_).then(function (x) { if (x) o.r[k] = x; }, function () {}));
        js.push(call("GET", "priv/pay/d/" + k + "/" + me_).then(function (x) { if (x) o.d[k] = x; }, function () {}));
        if (d[k].per === "equipe") js.push(call("GET", "priv/pay/d/" + k + "/" + F.escKey(mate)).then(function (x) { if (x) o.m[k] = x; }, function () {}));
      });
      return Promise.all(js).then(function () { ext.pay = o; });
    }, function () {});
  }
  function payCard(t, mate) {
    var k = payKey(t), P = ext.pay, c = P && P.c[k]; if (!c || !W.M30PAY || !mate) return "";
    W.M30PAY.css(); var o = P.m[k] && !P.d[k];
    return '<div data-payk="' + esc(k) + '" data-paym="' + esc(mate) + '">' + W.M30PAY.card({ name: t.name || "Circuit Open", date: t.date, mate: pName(pById(mate)), cfg: c, rec: P.r[k], other: o, st: W.M30PAY.stOf(P.r[k], P.d[k] || P.m[k]) }) + "</div>";
  }
  function payLine(t) { var c = ext.pay && ext.pay.c[payKey(t)]; if (!c || !W.M30PAY) return ""; W.M30PAY.css(); return W.M30PAY.price(c); }
  function pendingInv() {
    var out = [];
    Object.keys(ext.recv).forEach(function (tid) { var r = ext.recv[tid]; Object.keys(r || {}).forEach(function (f) { if (r[f] && r[f].status === "attente") out.push({ tid: tid, from: F.unescKey(f), at: r[f].at || 0, note: r[f].note || "" }); }); });
    return out;
  }
  function notifs() {
    if (!uData || !uData.pid) return [];
    var out = [], tn = function (tid) { var t = tours.filter(function (x) { return x.id === tid; })[0]; return t ? (t.name || "l'étape") : "l'étape"; };
    pendingInv().forEach(function (v) { out.push({ at: v.at, ic: "inv", t: "<b>" + esc(pName(pById(v.from)) || "Un joueur") + "</b> veut jouer avec toi à " + esc(tn(v.tid)), go: "bourse", hot: 1 }); });
    var ins = uData.insc || {};
    Object.keys(ins).forEach(function (k) { var r = ins[k]; if (!r || !r.maj) return; var tid = F.unescKey(k);
      if (r.status === "ok") out.push({ at: r.maj, ic: "ok", t: "Ton inscription à " + esc(tn(tid)) + " avec <b>" + esc(pName(pById(r.partner)) || "ton partenaire") + "</b> est validée", go: "acc" });
      if (r.status === "refuse") out.push({ at: r.maj, ic: "no", t: "Ta demande d'inscription à " + esc(tn(tid)) + " n'a pas été acceptée", go: "acc" }); });
    if (ext.pay) tours.forEach(function (t) { var r = ext.pay.r[payKey(t)]; if (!r) return; if (r.st === "remb" ? r.rat : r.at) out.push({ at: r.st === "remb" ? r.rat : r.at, ic: "ok", t: "Ton inscription à " + esc(t.name || "l'étape") + (r.st === "remb" ? " est remboursée" : " est réglée"), go: "acc" }); });
    Object.keys(ext.sentSt).forEach(function (tid) { Object.keys(ext.sentSt[tid]).forEach(function (to) { var r = ext.sentSt[tid][to]; if (!r || !r.maj) return;
      if (r.status === "ok") out.push({ at: r.maj, ic: "ok", t: "<b>" + esc(pName(pById(to))) + "</b> a accepté ton invitation pour " + esc(tn(tid)), go: "acc" });
      if (r.status === "non") out.push({ at: r.maj, ic: "no", t: "<b>" + esc(pName(pById(to))) + "</b> ne peut pas jouer avec toi à " + esc(tn(tid)), go: "bourse" }); }); });
    if (uData.photo_ok) out.push({ at: uData.photo_ok, ic: "ph", t: "Ta photo est en ligne sur ta fiche", go: "fiche" });
    if (uData.linked_at) out.push({ at: uData.linked_at, ic: "hi", t: "Bienvenue ! Ta fiche joueur est reliée à ton compte", go: "acc" });
    return out.sort(function (a, b) { return b.at - a.at; });
  }
  function unread() { var vu = (uData && uData.vu) || 0; return notifs().filter(function (n) { return n.hot || n.at > vu; }).length; }
  function badge() {
    var n = me && uData && uData.pid ? unread() : 0;
    document.querySelectorAll(".mj-door,.mj-d30,.mj-dsh").forEach(function (el) {
      var b = el.querySelector(".mj-n");
      if (!n) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("b"); b.className = "mj-n"; el.appendChild(b); }
      b.textContent = n > 9 ? "9+" : String(n);
    });
  }
  /* ---------- petits outils d'affichage ---------- */
  var MOIS2 = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  function firstDay(txt) { var m = /(\d{1,2})(?:er)?\s+(?:(?:et|&|-|au)\s+\d{1,2}\s+)?([a-zéû]+)\s+(\d{4})/i.exec(String(txt || "")); if (!m) return null; var k = MOIS.indexOf(m[2].toLowerCase()); return k < 0 ? null : new Date(+m[3], MN[k], +m[1]); }
  function jMinus(d) { if (!d) return ""; var t = new Date(); t.setHours(0, 0, 0, 0); var n = Math.round((d - t) / 864e5); return n > 1 ? "J-" + n : n === 1 ? "Demain" : n === 0 ? "Aujourd'hui" : ""; }
  function ord(n) { return n == null ? "–" : n + (n === 1 ? "<sup>er</sup>" : "<sup>e</sup>"); }
  function initials(p) { return (((p && p.first) || "").charAt(0) + ((p && p.last) || "").charAt(0)).toUpperCase() || "?"; }
  function avS(p, cls) { return '<span class="av ' + (cls || "") + '">' + (p && p.photo ? '<img src="' + esc(p.photo) + '" alt="">' : esc(initials(p))) + "</span>"; }
  var IC = {
    bell: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5.5 9.5V20h13V9.5"/></svg>',
    hand: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.2"/><circle cx="16.5" cy="9" r="2.6"/><path d="M2.5 20c.6-3.6 2.8-5.6 5.5-5.6s4.9 2 5.5 5.6"/><path d="M14 14.6c.8-.5 1.6-.7 2.5-.7 2.4 0 4.2 1.8 4.8 5"/></svg>',
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
    trophy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFEB7A" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6"/></svg>',
    arrow: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    cal: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M12 14v4M10 16h4"/></svg>',
    wa: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>'
  };
  var CAL = [];
  function calOf(x) {
    if (!x || !x.dobj || !x.h) return null; var m = /^(\d{1,2}):(\d{2})/.exec(x.h); if (!m) return null;
    var d = new Date(x.dobj), st = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +m[1], +m[2]), en = new Date(+st + 36e5);
    return { st: st, en: en, title: "Frontenis · partie contre " + x.opp, desc: x.comp + " · " + x.round + " · Horaires et résultats : https://30mfrance.fr/", loc: x.loc || "" };
  }
  function p2(n) { return String(n).padStart(2, "0"); }
  function icsD(d) { return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + "T" + p2(d.getHours()) + p2(d.getMinutes()) + "00"; }
  function gcal(ev) { return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(ev.title) + "&dates=" + icsD(ev.st) + "/" + icsD(ev.en) + "&ctz=Europe/Paris&details=" + encodeURIComponent(ev.desc) + "&location=" + encodeURIComponent(ev.loc); }
  function ics(evs) {
    var e2 = function (t) { return String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }, now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//30m FRANCE//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-TIMEZONE:Europe/Paris"];
    evs.forEach(function (ev, i) { L.push("BEGIN:VEVENT", "UID:30m-" + icsD(ev.st) + "-" + i + "@30mfrance.fr", "DTSTAMP:" + now, "DTSTART;TZID=Europe/Paris:" + icsD(ev.st), "DTEND;TZID=Europe/Paris:" + icsD(ev.en), "SUMMARY:" + e2(ev.title)); if (ev.loc) L.push("LOCATION:" + e2(ev.loc)); L.push("DESCRIPTION:" + e2(ev.desc), "URL:https://30mfrance.fr/", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e2(ev.title), "TRIGGER:-PT1H", "END:VALARM", "END:VEVENT"); });
    L.push("END:VCALENDAR"); return L.join("\r\n");
  }
  function dlIcs(evs, name) { try { var u = URL.createObjectURL(new Blob([ics(evs)], { type: "text/calendar;charset=utf-8" })), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); say("", "Fichier calendrier téléchargé : ouvre-le pour ajouter " + (evs.length > 1 ? "tes parties." : "la partie.")); } catch (e) { say("Impossible de créer le fichier calendrier."); } }
  function wa(text) { return "https://wa.me/?text=" + encodeURIComponent(text + " https://30mfrance.fr/#mon-espace"); }

  /* ---------- Mon espace : en-tête + onglets ---------- */
  function vProfile() {
    var p = pById(uData.pid) || {}, n = unread(), inv = pendingInv().length;
    if (birthCache === null) { birthCache = ""; call("GET", "priv/birth/" + F.escKey(uData.pid)).then(function (b) { birthCache = (b && b.d) || ""; var i = $("#mj input[name=b]"); if (i && !i.value) i.value = birthCache; if (cur === "me" && tab === "acc") draw(); }, function () {}); }
    if (!ext.at && !ext.loading) { ext.loading = 1; loadExtra().then(function () { ext.loading = 0; if (cur === "me") draw(); }); }
    var body = tab === "bourse" ? vBourse() : tab === "fiche" ? vFiche() : tab === "notif" ? vNotif() : vHome();
    return '<div class="mj-hd">' + avS(p, "sm") + '<div class="mj-hi"><span>Salut</span><b>' + esc(p.first || pName(p) || "") + '</b></div>' +
      '<button class="mj-bell' + (tab === "notif" ? " on" : "") + '" data-tab="notif" aria-label="Notifications">' + IC.bell + (n ? '<i>' + (n > 9 ? "9+" : n) + "</i>" : "") + "</button></div>" +
      body +
      '<nav class="mj-tb" aria-label="Mon espace">' +
      '<button data-tab="acc" class="' + (tab === "acc" ? "on" : "") + '">' + IC.home + "Accueil</button>" +
      '<button data-tab="bourse" class="' + (tab === "bourse" ? "on" : "") + '">' + IC.hand + "Partenaires" + (inv ? "<i>" + inv + "</i>" : "") + "</button>" +
      '<button data-tab="fiche" class="' + (tab === "fiche" ? "on" : "") + '">' + IC.user + "Ma fiche</button></nav>";
  }
  function myStats() { try { var A = W.M30APP; return A && A.ready() ? A.playerData(uData.pid) : null; } catch (e) { return null; } }
  function myGames() { try { var A = W.M30APP; return A && A.ready() ? (A.upcoming(uData.pid) || []) : []; } catch (e) { return []; } }
  function vHome() {
    var pid = uData.pid, p = pById(pid) || {}, d = myStats(), ins = uData.insc || {}, h = mqCard();
    /* ma saison */
    var st = d && d.st || {}, best = d && d.best;
    h += '<a class="mj-season" href="#joueur-' + esc(pid) + '"><span class="mj-wm" aria-hidden="true">30</span><span class="k">Ma saison 26/27</span>' +
      '<div class="mj-g2"><div><b class="y">' + (d ? (d.total || 0) : "–") + '</b><span>points Circuit Open</span></div><div><b>' + (d ? ord(d.rank) : "–") + '</b><span>au classement général</span></div>' +
      '<div><b>' + (d ? (st.w || 0) + '<small>/' + (st.j || 0) + "</small>" : "–") + '</b><span>victoires' + (st.pct != null ? " · " + st.pct + " %" : "") + '</span></div><div><b>' + (best ? ord(best.place) : "–") + '</b><span>' + (best ? "meilleur résultat" : "pas encore de résultat") + "</span></div></div>" +
      (d && d.nat ? '<div class="mj-line">' + IC.trophy + "National A · " + esc(d.nat.team) + (d.nat.rank ? " · " + d.nat.rank + (d.nat.rank === 1 ? "er" : "e") : "") + "</div>" : "") +
      '<span class="mj-more">Toutes mes stats ' + IC.arrow + "</span></a>";
    /* inscriptions à régler (seulement si l'organisation a ouvert le paiement) */
    if (ext.pay) tours.forEach(function (t) { var r = ext.pay.r[payKey(t)], e = lastDay(t.date); if (r && e && Date.now() > +e + 2 * 864e5) return; h += payCard(t, teamWith(t, pid)); });
    /* inscriptions ouvertes */
    openTours().forEach(function (t) {
      var mate = teamWith(t, pid), rq = ins[F.escKey(t.id)] || ins[t.id], r = REG[t.stage], end = r ? new Date(r.to[0], r.to[1], r.to[2]) : null;
      if (mate || (rq && rq.status === "attente")) return;
      h += '<div class="mj-cta"><div class="mj-cta-h"><span class="mj-live">Inscriptions ouvertes</span>' + (end ? '<span class="mj-pill">' + jMinus(end) + "</span>" : "") + "</div>" +
        "<h2>" + esc(t.name || "Circuit Open") + "</h2><span>" + esc(t.date || "") + (t.place ? " · " + esc(t.place) : "") + "</span>" + (end ? '<span class="mj-sub">Clôture le ' + end.getDate() + " " + MOIS2[end.getMonth()] + "</span>" : "") +
        payLine(t) + '<div class="mj-ins">' + mateSelect(t) + '<button class="b g" data-ask="' + esc(t.id) + '">Inscrire mon équipe ' + IC.arrow + "</button></div>" +
        '<button class="mj-link" data-tab="bourse">Pas de partenaire ? Va dans la bourse aux partenaires ' + IC.arrow + "</button></div>";
    });
    /* prochaines compétitions */
    var items = [];
    upcoming().forEach(function (t) {
      var mate = teamWith(t, pid), rq = ins[F.escKey(t.id)] || ins[t.id];
      if (mate) items.push({ d: firstDay(t.date), t: t.name, s: t.date + (t.place ? " · " + t.place : ""), tag: "Inscrit", cls: "ok", sub: "avec " + pName(pById(mate)) });
      else if (rq && rq.status === "attente") items.push({ d: firstDay(t.date), t: t.name, s: t.date, tag: "En attente", cls: "wait", sub: "avec " + pName(pById(rq.partner)), cancel: t.id });
      else if (rq && rq.status === "refuse") items.push({ d: firstDay(t.date), t: t.name, s: t.date, tag: "Refusée", cls: "no", sub: "contacte l'organisation" });
    });
    if (d && d.nat && natDays.length) natDays.forEach(function (x) { var dd = firstDay(x.date); if (dd && dd >= new Date(Date.now() - 864e5)) items.push({ d: dd, t: "National A · " + (x.place || ""), s: x.date, tag: "Équipe", cls: "ok", sub: d.nat.team }); });
    items = items.filter(function (x) { return !x.d || x.d >= new Date(Date.now() - 2 * 864e5); }).sort(function (a, b) { return (a.d || 9e15) - (b.d || 9e15); });
    if (items.length) {
      var nx = items[0];
      h += '<div class="mj-next"><span class="k">Ma prochaine compétition</span><div class="mj-cd"><b>' + (jMinus(nx.d) || "Bientôt") + "</b><div><b>" + esc(nx.t) + "</b><span>" + esc(nx.s) + "</span></div></div></div>";
      h += '<span class="k mj-sec">Mes compétitions</span><div class="mj-list">' + items.map(function (x) {
        return '<div class="mj-it"><div class="mj-dt"><b>' + (x.d ? x.d.getDate() : "?") + "</b><span>" + (x.d ? MOIS2[x.d.getMonth()] : "") + '</span></div><div class="mj-tx"><b>' + esc(x.t) + "</b><span>" + esc(x.sub || x.s) + '</span></div><span class="mj-st ' + x.cls + '">' + x.tag + "</span>" +
          (x.cancel ? '<button class="mj-x" data-cancel="' + esc(x.cancel) + '" aria-label="Annuler la demande">×</button>' : "") + "</div>";
      }).join("") + "</div>";
    }
    /* toutes mes parties à venir (Circuit Open et National A), avec ajout au calendrier */
    var g = myGames(), withH = g.filter(function (x) { return calOf(x); });
    if (g.length) {
      CAL = g;
      h += '<span class="k mj-sec">Mes prochaines parties (' + g.length + ")</span>";
      var cs = W.M30CAL ? W.M30CAL("joueur-" + pid, "S'abonner à mes parties", "Si un horaire change, ton agenda se met à jour") : "";
      if (cs) h += cs; else if (withH.length > 1) h += '<button class="b o mj-calall" data-calall="1">' + IC.cal + "Ajouter mes " + withH.length + " parties à mon calendrier</button>";
      h += '<div class="mj-list">' + g.map(function (x, i) {
        var ev = calOf(x);
        return '<div class="mj-it mj-gm"><div class="mj-dt"><b>' + esc(x.h ? x.h.replace(/^0(?=\d)/, "").replace(":", "h").replace(/h00$/, "h") : "–") + "</b><span>" + esc((x.day && x.dt ? x.day.slice(0, 3) + ". " : "") + (x.dt || x.day || "")) + '</span></div><div class="mj-tx"><b>Contre ' + esc(x.opp) + "</b><span>" + esc(x.comp + " · " + x.round) + "</span></div>" +
          (ev ? '<details class="mj-cal"><summary aria-label="Ajouter à mon calendrier">' + IC.cal + '</summary><div><a href="' + esc(gcal(ev)) + '" target="_blank" rel="noopener">Google Agenda</a><button data-cal1="' + i + '">Apple, Outlook… (.ics)</button></div></details>' : "") + "</div>";
      }).join("") + "</div>";
    }
    /* profil à compléter */
    var have = [!!p.photo || !!uData.photo_att, !!p.club, !!p.hand, !!p.bio, !!birthCache], pc = Math.round(100 * have.filter(Boolean).length / have.length);
    if (pc < 100) h += '<button class="mj-prof" data-tab="fiche"><div><b>Profil complété à ' + pc + ' %</b><span>' + (have[0] ? "" : "Ajoute ta photo, ") + "ton club, ta main forte et un mot de présentation : c'est ce que les autres joueurs voient.</span></div><i style=\"--p:" + pc + '%"></i></button>';
    return h;
  }
  var natDays = [];
  F.db.collection("nat").onSnapshot(function (sn) { var a = null; sn.docs.forEach(function (d) { if (d.id === "a") a = d.data(); }); natDays = (a && a.days) || []; });
  function mateSelect(t, excl) {
    var pid = uData.pid, taken = {}; regOf(t).forEach(function (r) { taken[r.p1] = 1; taken[r.p2] = 1; });
    var opts = players.filter(function (p) { return p.id !== pid && !taken[p.id] && p.id !== excl; }).sort(function (a, b) { return norm(a.last).localeCompare(norm(b.last)); })
      .map(function (p) { return '<option value="' + esc(p.id) + '">' + esc((p.last || "").toUpperCase() + " " + (p.first || "")) + "</option>"; }).join("");
    return '<select data-mate="' + esc(t.id) + '" aria-label="Mon partenaire"><option value="">Choisir mon partenaire</option>' + opts + "</select>";
  }

  /* ---------- bourse aux partenaires ---------- */
  var bTid = null;
  function vBourse() {
    var pid = uData.pid, list = openTours(), h = '<div class="mj-hero2"><span class="k">Bourse aux partenaires</span><h1>Trouve ton binôme</h1><p>Signale que tu cherches un partenaire, ou invite un joueur. Quand il accepte, la demande d\'inscription part à l\'organisation.</p></div>';
    var inv = pendingInv();
    if (inv.length) h += inv.map(function (v) {
      var f = pById(v.from) || {}, t = tours.filter(function (x) { return x.id === v.tid; })[0] || {};
      return '<div class="mj-invite"><span class="mj-duo">' + avS(f) + avS(pById(pid)) + '</span><h2>On joue ensemble&nbsp;?</h2><p><b>' + esc(pName(f)) + "</b> t'invite pour " + esc(t.name || "l'étape") + (t.date ? " · " + esc(t.date) : "") + "</p>" + (v.note ? '<p class="mj-note">« ' + esc(v.note) + " »</p>" : "") +
        '<div class="row"><button class="b ok" data-acc="' + esc(v.tid) + "|" + esc(v.from) + '">Accepter</button><button class="b o" data-ref="' + esc(v.tid) + "|" + esc(v.from) + '">Refuser</button></div></div>';
    }).join("");
    if (!list.length) return h + '<div class="card"><p>Aucune inscription ouverte pour le moment. La bourse rouvrira avec les prochaines inscriptions.</p></div>';
    if (!bTid || !list.some(function (t) { return t.id === bTid; })) bTid = list[0].id;
    var t = list.filter(function (x) { return x.id === bTid; })[0], tk = F.escKey(t.id), mate = teamWith(t, pid), ins = uData.insc || {}, rq = ins[tk] || ins[t.id];
    if (list.length > 1) h += '<div class="mj-chips">' + list.map(function (x) { return '<button data-bt="' + esc(x.id) + '" class="' + (x.id === bTid ? "on" : "") + '">' + esc(x.name || x.id) + "</button>"; }).join("") + "</div>";
    h += '<div class="mj-et"><b>' + esc(t.name || "") + "</b><span>" + esc(t.date || "") + (t.place ? " · " + esc(t.place) : "") + "</span></div>";
    if (mate) return h + '<div class="card"><span class="tag" style="background:rgba(46,204,113,.15);color:#6BE39B">Tu es inscrit avec ' + esc(pName(pById(mate))) + "</span><p>Bonne étape !</p></div>";
    if (rq && rq.status === "attente") return h + '<div class="card"><span class="tag">Demande d\'inscription envoyée avec ' + esc(pName(pById(rq.partner))) + "</span><p>L'organisation valide bientôt ton équipe.</p></div>";
    var B = ext.bourse[tk] || {}, mine = B[F.escKey(pid)], sent = (ext.sentSt[t.id] || {}), taken = {};
    regOf(t).forEach(function (r) { taken[r.p1] = 1; taken[r.p2] = 1; });
    h += '<div class="card mj-me' + (mine ? " on" : "") + '"><div class="mj-sw"><div><b>Je cherche un partenaire</b><span>' + (mine ? "Tu es visible des autres joueurs." : "Les autres joueurs connectés te verront dans la liste.") + "</span></div>" +
      '<button class="mj-tg' + (mine ? " on" : "") + '" data-seek="' + (mine ? "0" : "1") + '" role="switch" aria-checked="' + (mine ? "true" : "false") + '" aria-label="Je cherche un partenaire"><i></i></button></div>' +
      '<label>Un petit mot (facultatif)<input data-seeknote maxlength="140" value="' + esc((mine && mine.note) || "") + '" placeholder="Ex. : gaucher, dispo pour les deux jours"></label>' + (mine ? '<button class="b o" data-seek="2">Mettre à jour mon mot</button>' : "") + "</div>";
    if (lastInvite && lastInvite.tid === t.id) h += '<div class="mj-wa"><p>Invitation envoyée à <b>' + esc(pName(pById(lastInvite.to))) + '</b>. Préviens-le :</p><a class="b wa" target="_blank" rel="noopener" href="' + esc(wa("Salut " + ((pById(lastInvite.to) || {}).first || "") + ", je t'ai invité à jouer " + (t.name || "l'étape") + " avec moi. Réponds-moi dans Mon espace :")) + '">' + IC.wa + "Prévenir sur WhatsApp</a></div>";
    var seekers = Object.keys(B).map(F.unescKey).filter(function (x) { return x !== pid && !taken[x]; });
    h += '<span class="k mj-sec">Ils cherchent un partenaire (' + seekers.length + ")</span>";
    h += seekers.length ? '<div class="mj-list">' + seekers.map(function (x) {
      var q = pById(x) || {}, e = B[F.escKey(x)] || {}, s = sent[x];
      var chips = [q.club, q.hand === "G" ? "Gaucher" : q.hand === "D" ? "Droitier" : "", q.age ? q.age + " ans" : ""].filter(Boolean).map(function (c) { return "<em>" + esc(c) + "</em>"; }).join("");
      return '<div class="mj-sk">' + avS(q) + '<div class="mj-tx"><b>' + esc(pName(q) || "Joueur") + "</b>" + (chips ? '<span class="mj-chs">' + chips + "</span>" : "") + (e.note ? '<span class="mj-note">« ' + esc(e.note) + " »</span>" : "") + "</div>" +
        (s && s.status === "attente" ? '<button class="mj-sm off" data-unsend="' + esc(t.id) + "|" + esc(x) + '">Invité · annuler</button>' : s && s.status === "non" ? '<span class="mj-st no">Refusé</span>' : '<button class="mj-sm" data-inv="' + esc(t.id) + "|" + esc(x) + '">Inviter</button>') + "</div>";
    }).join("") + "</div>" : '<div class="card"><p>Personne pour l\'instant. Active « Je cherche un partenaire » pour apparaître ici.</p></div>';
    var others = Object.keys(sent).filter(function (x) { return seekers.indexOf(x) < 0 && sent[x] && sent[x].status === "attente"; });
    if (others.length) h += '<span class="k mj-sec">Mes invitations envoyées</span><div class="mj-list">' + others.map(function (x) { return '<div class="mj-sk">' + avS(pById(x)) + '<div class="mj-tx"><b>' + esc(pName(pById(x))) + '</b><span>En attente de sa réponse</span></div><button class="mj-sm off" data-unsend="' + esc(t.id) + "|" + esc(x) + '">Annuler</button></div>'; }).join("") + "</div>";
    h += '<div class="card"><b>Inviter un autre joueur</b>' + mateSelect(t) + '<button class="b r" data-invsel="' + esc(t.id) + '">Envoyer l\'invitation</button></div>';
    return h;
  }

  /* ---------- notifications ---------- */
  function vNotif() {
    var L = notifs(), vu = (uData && uData.vu) || 0;
    if (!ext.vuSet) { ext.vuSet = 1; ext.vuPrev = vu; call("PUT", "users/" + me.uid + "/vu", Date.now()).then(function () { uData.vu = Date.now(); badge(); }, function () {}); }
    var ICN = { inv: "🤝", ok: "✓", no: "✕", ph: "📷", hi: "👋" };
    return '<div class="mj-hero2"><span class="k">Notifications</span><h1>Quoi de neuf ?</h1></div>' + (L.length ? '<div class="mj-list">' + L.map(function (n) {
      return '<button class="mj-nt' + (n.hot || n.at > (ext.vuPrev || 0) ? " new" : "") + '" data-tab="' + n.go + '"><span class="mj-ni ' + n.ic + '">' + ICN[n.ic] + '</span><span class="mj-tx"><span>' + n.t + "</span><small>" + ago(n.at) + "</small></span></button>";
    }).join("") + "</div>" : '<div class="card"><p>Rien de nouveau pour le moment.</p></div>');
  }
  function ago(t) { var s = (Date.now() - t) / 1000; if (s < 3600) return "il y a " + Math.max(1, Math.round(s / 60)) + " min"; if (s < 86400) return "il y a " + Math.round(s / 3600) + " h"; var d = new Date(t); return "le " + d.getDate() + " " + MOIS2[d.getMonth()]; }

  /* ---------- ma fiche ---------- */
  function vFiche() {
    var p = pById(uData.pid) || {}, hand = p.hand || "", pend = uData.photo_att;
    return '<div class="card big" style="flex-direction:row;align-items:center">' + av(p) + '<div style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="k">Ma fiche</span><h1 style="font-size:30px">' + esc(pName(p) || "Joueur") + '</h1><a href="#joueur-' + esc(uData.pid) + '">Voir ma fiche publique</a></div></div>' +
      '<div class="card"><b>Ma photo</b>' + (pend ? '<div class="row" style="align-items:center"><img class="ph" src="' + esc(pend) + '" alt="Photo en attente"><span class="tag">En attente de validation</span></div>' : "") +
      '<label class="b o" style="flex-direction:row;cursor:pointer">Choisir une photo<input type="file" accept="image/*" data-photo hidden></label><p style="font-size:13px">Une photo de face, bien éclairée. Elle apparaît après validation par l\'organisation.</p></div>' +
      '<form class="card" data-f="prof"><b>Mes infos</b><span style="font-size:13px;font-weight:600;color:#B9C6DA">Main forte</span><div class="seg"><button type="button" data-hand="D" class="' + (hand === "D" ? "on" : "") + '">Droitier</button><button type="button" data-hand="G" class="' + (hand === "G" ? "on" : "") + '">Gaucher</button></div>' +
      '<label>Club<input name="club" maxlength="60" value="' + esc(p.club || "") + '"></label>' +
      '<label>Présentation (300 caractères max.)<textarea name="bio" maxlength="300">' + esc(p.bio || "") + "</textarea></label>" +
      '<label>Date de naissance (privée : seul ton âge s\'affiche, si tu es majeur)<input name="b" type="date" value="' + esc(birthCache || "") + '"></label>' +
      '<button class="b r" type="submit">Enregistrer</button></form>' +
      '<button class="b o" data-a="out">Se déconnecter</button>' + delBtn();
  }
  function delBtn() { return '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px"><a href="/donnees-personnelles/" target="_blank" rel="noopener">Données personnelles</a><a href="#" data-a="del" style="color:#FF8A96">Supprimer mon compte</a></div>'; }
  function av(p) { var ini = ((p.first || "").charAt(0) + (p.last || "").charAt(0)).toUpperCase() || "?"; return '<span class="av">' + (p.photo ? '<img src="' + esc(p.photo) + '" alt="">' : esc(ini)) + "</span>"; }

  /* la page d'attente vérifie toute seule toutes les 10 s si l'admin a validé */
  setInterval(function () {
    if (cur !== "me" || !me || !uData || document.hidden) return;
    if (uData.pid) { var before = JSON.stringify([uData, ext.recv, ext.sentSt, ext.bourse, ext.pay]); loadUser().then(loadExtra).then(function () { if (JSON.stringify([uData, ext.recv, ext.sentSt, ext.bourse, ext.pay]) !== before && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && box && box.contains(document.activeElement))) draw(); }); return; }
    if (!uData.req) return;
    loadUser().then(function () { if (uData && (uData.pid || uData.status === "refuse")) { say(); draw(); } });
  }, 15000);
  /* hors de Mon espace : pastille sur la porte toutes les minutes */
  setInterval(function () { if (cur !== "me" && me && uData && uData.pid && !document.hidden) loadUser().then(loadExtra); }, 60000);
  try { if (localStorage.getItem("m30-joueur")) setTimeout(function () { getAuth(); }, /^#(marque|table-marque)$/.test(location.hash) ? 0 : 1500); } catch (e) {}

  /* ---------- actions joueur ---------- */
  var handSel = null;
  var sayT = 0;
  function say(er, ms) {
    msg.er = er || ""; msg.ms = ms || ""; var a = $("#mj .er"), b = $("#mj .ms"); if (a) a.textContent = msg.er; if (b) b.textContent = msg.ms;
    clearTimeout(sayT); if (msg.er || msg.ms) sayT = setTimeout(function () { if (me && uData && uData.pid) say(); }, msg.er ? 7000 : 4000);
  }
  function busy(btn, on, txt) { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.disabled = true; btn.textContent = txt || "Un instant…"; } else { btn.disabled = false; if (btn.dataset.t) btn.textContent = btn.dataset.t; } }
  function ensureUser(extra) {
    var o = { email: me.email || "", name: me.displayName || (uData && uData.name) || "", created: (uData && uData.created) || Date.now() };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    return call("PATCH", "users/" + me.uid, o).then(loadUser);
  }
  function bind() {
    if (!box) return;
    box.querySelectorAll("[data-a]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); act(b.dataset.a, b); }; });
    box.querySelectorAll("form[data-f]").forEach(function (f) { f.onsubmit = function (e) { e.preventDefault(); submit(f.dataset.f, f); }; });
    box.querySelectorAll("[data-pick]").forEach(function (b) { b.onclick = function () { pick = b.dataset.pick; draw(); }; });
    var q = $("#mj [data-q]"); if (q) q.oninput = function () { qy = q.value; var pos = q.selectionStart; draw(); var n = $("#mj [data-q]"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } };
    box.querySelectorAll("[data-hand]").forEach(function (b) { b.onclick = function () { handSel = b.dataset.hand; box.querySelectorAll("[data-hand]").forEach(function (x) { x.classList.toggle("on", x === b); }); }; });
    box.querySelectorAll("[data-ask]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); var tid = b.dataset.ask, sel = box.querySelector('[data-mate="' + tid + '"]'), mate = sel && sel.value;
      if (!mate) { say("Choisis d'abord ton partenaire."); return; }
      busy(b, true); call("PUT", "users/" + me.uid + "/insc/" + F.escKey(tid), { partner: mate, at: Date.now(), status: "attente" }).then(loadUser).then(function () { draw(); say("", "Demande envoyée. Tu seras prévenu ici quand elle sera validée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    box.querySelectorAll("[data-payk] [data-pya]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); var w = b.closest("[data-payk]"), p = "priv/pay/d/" + w.dataset.payk + "/" + F.escKey(uData.pid), y = b.dataset.pya === "decl"; busy(b, true);
      (y ? call("PUT", p, { at: Date.now(), mate: w.dataset.paym }) : call("DELETE", p)).then(loadExtra).then(function () { draw(); say("", y ? "C'est noté. L'organisation vérifie ton paiement." : "C'est noté."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    box.querySelectorAll("[data-cancel]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); busy(b, true); call("DELETE", "users/" + me.uid + "/insc/" + F.escKey(b.dataset.cancel)).then(loadUser).then(function () { draw(); say("", "Demande annulée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    box.querySelectorAll("[data-tab]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); if (b.dataset.tab !== "notif") ext.vuSet = 0; tab = b.dataset.tab; lastInvite = tab === "bourse" ? lastInvite : null; say(); draw(); var w = box.querySelector(".w"); box.scrollTop = 0; if (tab === "bourse" || tab === "notif") loadExtra().then(function () { if (cur === "me") draw(); }); }; });
    box.querySelectorAll("[data-bt]").forEach(function (b) { b.onclick = function () { bTid = b.dataset.bt; lastInvite = null; draw(); }; });
    box.querySelectorAll("[data-seek]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); var v = b.dataset.seek, path = "bourse/" + F.escKey(bTid) + "/" + F.escKey(uData.pid), inp = box.querySelector("[data-seeknote]"), note = inp ? inp.value.trim().slice(0, 140) : "";
      busy(b, true);
      (v === "0" ? call("DELETE", path) : call("PUT", path, { note: note, at: Date.now() })).then(function () { return loadExtra(); }).then(function () { draw(); say("", v === "0" ? "Tu n'apparais plus dans la bourse." : v === "2" ? "Ton mot est à jour." : "C'est noté : les autres joueurs te voient maintenant."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    function invite(tid, to, b) {
      var k = F.escKey(tid), me_ = F.escKey(uData.pid), inp = box.querySelector("[data-seeknote]");
      busy(b, true);
      call("PUT", "invit/" + k + "/" + F.escKey(to) + "/" + me_, { at: Date.now(), status: "attente", note: inp ? inp.value.trim().slice(0, 140) : "" })
        .then(function () { return call("PUT", "users/" + me.uid + "/sent/" + k + "/" + F.escKey(to), Date.now()); })
        .then(loadUser).then(loadExtra).then(function () { lastInvite = { tid: tid, to: to }; draw(); say("", "Invitation envoyée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }
    box.querySelectorAll("[data-inv]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); var x = b.dataset.inv.split("|"); invite(x[0], x[1], b); }; });
    box.querySelectorAll("[data-invsel]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); var tid = b.dataset.invsel, sel = box.querySelector('[data-mate="' + tid + '"]'); if (!sel || !sel.value) { say("Choisis d'abord le joueur à inviter."); return; } invite(tid, sel.value, b); }; });
    box.querySelectorAll("[data-unsend]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); var x = b.dataset.unsend.split("|"), k = F.escKey(x[0]); busy(b, true);
      call("DELETE", "invit/" + k + "/" + F.escKey(x[1]) + "/" + F.escKey(uData.pid)).then(function () { return call("DELETE", "users/" + me.uid + "/sent/" + k + "/" + F.escKey(x[1])); }).then(loadUser).then(loadExtra).then(function () { lastInvite = null; draw(); say("", "Invitation annulée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    box.querySelectorAll("[data-acc],[data-ref]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); var yes = !!b.dataset.acc, x = (b.dataset.acc || b.dataset.ref).split("|"), k = F.escKey(x[0]), from = x[1], now = Date.now(); busy(b, true);
      var p = call("PATCH", "invit/" + k + "/" + F.escKey(uData.pid) + "/" + F.escKey(from), { status: yes ? "ok" : "non", maj: now });
      if (yes) p = p.then(function () { return call("PUT", "users/" + me.uid + "/insc/" + k, { partner: from, at: now, status: "attente", via: "bourse" }); })
        .then(function () { return call("DELETE", "bourse/" + k + "/" + F.escKey(uData.pid)).catch(function () {}); });
      p.then(loadUser).then(loadExtra).then(function () { tab = yes ? "acc" : "bourse"; draw(); say("", yes ? "C'est parti ! Votre demande d'inscription est envoyée à l'organisation." : "Invitation refusée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    box.querySelectorAll("[data-cal1]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); var x = CAL[+b.dataset.cal1], ev = calOf(x); if (ev) dlIcs([ev], "frontenis-" + icsD(ev.st).slice(0, 8) + ".ics"); var d = b.closest("details"); if (d) d.removeAttribute("open"); }; });
    box.querySelectorAll("[data-calall]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); var evs = CAL.map(calOf).filter(Boolean); if (evs.length) dlIcs(evs, "mes-parties-30m-france.ics"); }; });
    var ph = $("#mj [data-photo]"); if (ph) ph.onchange = function () { if (ph.files[0]) photo(ph.files[0]); };
  }
  function act(a, btn) {
    say();
    if (a === "quit") { location.hash = cur === "adm" ? "admin" : "accueil"; return; }
    if (a === "toSignup") { step = "signup"; draw(); return; }
    if (a === "toReset") { step = "reset"; draw(); return; }
    if (a === "toLogin") { step = "login"; draw(); return; }
    if (a === "out") { auth.signOut(); step = "login"; return; }
    if (a === "google") {
      busy(btn, true, "Connexion…");
      var pr = new W.firebase.auth.GoogleAuthProvider();
      auth.signInWithPopup(pr).catch(function (e) {
        if (/popup-blocked|operation-not-supported/.test(e.code || "")) return auth.signInWithRedirect(pr);
        busy(btn, false); say(errMsg(e));
      });
      return;
    }
    if (a === "claim") {
      var cb = $("#mj form[data-f=cons] input[name=c]");
      if (cb && !cb.checked) { say("Coche la case d'accord pour continuer."); return; }
      busy(btn, true);
      ensureUser(Object.assign(cb ? { consent: Date.now() } : {}, { req: { type: "fiche", pid: pick, at: Date.now() }, status: "attente" })).then(draw, function (e) { busy(btn, false); say(errMsg(e)); });
      return;
    }
    if (a === "del") {
      if (!confirm("Supprimer ton compte ? Ton e-mail, ton club et ta présentation seront effacés. Tes résultats restent dans l'historique des compétitions.")) return;
      var pid = uData && uData.pid, ops = [];
      if (pid) { ops.push(call("DELETE", "pub/players/" + F.escKey(pid) + "/club").catch(function () {})); ops.push(call("DELETE", "pub/players/" + F.escKey(pid) + "/bio").catch(function () {})); }
      Promise.all(ops).then(function () { return call("DELETE", "users/" + me.uid); }).then(function () { return me.delete(); }).then(function () {
        uData = null; step = "login"; draw(); say("", "Ton compte a été supprimé.");
      }, function (e) {
        if (/requires-recent-login/.test((e && e.code) || "")) { auth.signOut(); step = "login"; draw(); say("Pour finir la suppression, reconnecte-toi puis clique de nouveau sur « Supprimer mon compte »."); }
        else say(errMsg(e));
      });
      return;
    }
    if (a === "refresh") { busy(btn, true); loadUser().then(function () { draw(); if (uData && !uData.pid) say("", "Toujours en attente de validation."); }); return; }
    if (a === "cancelReq") { busy(btn, true); call("PATCH", "users/" + me.uid, { req: null, status: null }).then(loadUser).then(draw, function (e) { busy(btn, false); say(errMsg(e)); }); }
  }
  function submit(f, form) {
    say(); var btn = form.querySelector("[type=submit]");
    if (f === "login") { busy(btn, true, "Connexion…"); auth.signInWithEmailAndPassword(form.e.value.trim(), form.p.value).catch(function (e) { busy(btn, false); say(errMsg(e)); }); return; }
    if (f === "reset") { busy(btn, true); auth.sendPasswordResetEmail(form.e.value.trim()).then(function () { busy(btn, false); say("", "E-mail envoyé : regarde ta boîte de réception (et les indésirables)."); }, function (e) { busy(btn, false); say(errMsg(e)); }); return; }
    if (f === "signup") {
      busy(btn, true, "Création…"); var n = form.n.value.trim();
      auth.createUserWithEmailAndPassword(form.e.value.trim(), form.p.value).then(function (c) {
        return c.user.updateProfile({ displayName: n }).then(function () { me = c.user; return ensureUser({ name: n, consent: Date.now() }); });
      }).then(draw, function (e) { busy(btn, false); say(errMsg(e)); });
      return;
    }
    if (f === "new") {
      var cb = $("#mj form[data-f=cons] input[name=c]");
      if (cb && !cb.checked) { say("Coche la case d'accord pour continuer."); return; }
      busy(btn, true);
      ensureUser(Object.assign(cb ? { consent: Date.now() } : {}, { req: { type: "nouveau", first: form.f.value.trim(), last: form.l.value.trim().toUpperCase(), at: Date.now() }, status: "attente" })).then(draw, function (e) { busy(btn, false); say(errMsg(e)); });
      return;
    }
    if (f === "prof") {
      busy(btn, true, "Enregistrement…");
      var pid = F.escKey(uData.pid), p = pById(uData.pid) || {}, ops = [];
      var club = form.club.value.trim(), bio = form.bio.value.trim().slice(0, 300), b = form.b.value;
      if (handSel && handSel !== p.hand) ops.push(call("PUT", "pub/players/" + pid + "/hand", handSel));
      if (club !== (p.club || "")) ops.push(call(club ? "PUT" : "DELETE", "pub/players/" + pid + "/club", club || undefined));
      if (bio !== (p.bio || "")) ops.push(call(bio ? "PUT" : "DELETE", "pub/players/" + pid + "/bio", bio || undefined));
      if (b !== (birthCache || "")) {
        var age = F.ageOf(b);
        if (b && age == null) { busy(btn, false); say("Date de naissance invalide."); return; }
        ops.push(call(b ? "PUT" : "DELETE", "priv/birth/" + pid, b ? { d: b } : undefined).then(function () { birthCache = b; var pa = F.agePublic ? F.agePublic(age) : age >= 18 ? age : null; return call(pa != null ? "PUT" : "DELETE", "pub/ages/" + pid, pa != null ? pa : undefined); }));
      }
      if (!ops.length) { busy(btn, false); say("", "Rien à modifier."); return; }
      Promise.all(ops).then(function () { busy(btn, false); say("", "Enregistré."); }, function (e) { busy(btn, false); say(errMsg(e)); });
    }
  }
  function photo(file) {
    say("", "Préparation de la photo…");
    var img = new Image(), u = URL.createObjectURL(file);
    img.onload = function () {
      var s = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      var d = c.toDataURL("image/jpeg", 0.82);
      call("PATCH", "users/" + me.uid, { photo_att: d, photo_at: Date.now() }).then(loadUser).then(function () { draw(); say("", "Photo envoyée : elle apparaîtra après validation."); }, function (e) { say(errMsg(e)); });
    };
    img.onerror = function () { say("Image illisible. Essaie une photo JPEG ou PNG."); };
    img.src = u;
  }

  /* ---------- espace admin : #admin-joueurs ---------- */
  var users = null, aTimer = 0, aMsg = "", aMsgAt = 0;
  function admin() {
    box.innerHTML = shell(head("Réservé à l'admin", "Comptes et demandes", "Chargement des comptes joueurs…")); bind();
    F.isAdmin().then(function (ok) {
      if (!ok) { box.innerHTML = shell(head("Réservé à l'admin", "Comptes et demandes", 'Connecte-toi d\'abord : <a href="#connexion">connexion admin</a>.')); bind(); return; }
      aLoad(); clearInterval(aTimer); aTimer = setInterval(function () { if (cur === "adm" && !document.hidden) aLoad(); }, 20000);
    });
  }
  function aLoad() {
    var slow = setTimeout(function () { if (cur === "adm" && !users) { users = {}; aDraw("la base ne répond pas (lecture des comptes). Recharge la page."); users = null; } }, 15000);
    F.readPath("users").then(function (d) { clearTimeout(slow); users = d || {}; aDraw(); }, function (e) { clearTimeout(slow); users = {}; aDraw(e.message); });
  }
  function aDraw(err) {
    if (!box || cur !== "adm") return;
    try { aDraw2(err); } catch (e) { box.innerHTML = shell(head("Réservé à l'admin", "Comptes et demandes", "") + '<div class="card"><p class="er">Erreur d\'affichage : ' + esc(e && e.message) + "</p></div>"); bind(); }
  }
  function aDraw2(err) {
    var ids = Object.keys(users || {}), req = [], ph = [], ok = [];
    ids.forEach(function (k) { var u = users[k]; u._id = k; if (u.pid) { ok.push(u); if (u.photo_att) ph.push(u); } else if (u.req && u.status !== "refuse") req.push(u); });
    var opts = function (sel) { return '<option value="">— choisir une fiche —</option>' + players.slice().sort(function (a, b) { return norm(a.last).localeCompare(norm(b.last)); }).map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === sel ? " selected" : "") + ">" + esc((p.last || "").toUpperCase() + " " + (p.first || "")) + "</option>"; }).join(""); };
    var h = head("Réservé à l'admin", "Comptes et demandes", "Valide ici les comptes, les inscriptions et les photos. Adresse à donner aux joueurs : <b>30mfrance.fr/#mon-espace</b>.") +
      (err ? '<div class="card" style="border-color:#FF8A96"><p class="er">Ça n\'a pas marché : ' + esc(err) + "</p></div>" : "") +
      (aMsg && Date.now() - aMsgAt < 10000 ? '<div class="card" style="border-color:#2ECC71"><p class="ms">' + esc(aMsg) + "</p></div>" : "") +
      '<div class="card"><b>Demandes à valider (' + req.length + ")</b>" + (req.length ? req.map(function (u) {
        var r = u.req || {}, nv = r.type === "nouveau";
        return '<div class="li"><div><b>' + esc(u.name || u.email) + '</b><p style="font-size:13px">' + esc(u.email || "") + "</p></div><p>" + (nv ? "Demande une nouvelle fiche : <b>" + esc((r.first || "") + " " + (r.last || "")) + "</b>" : "Dit être : <b>" + esc(pName(pById(r.pid)) || r.pid) + "</b>") + "</p>" +
          (nv ? '<button class="b ok" data-new="' + esc(u._id) + '">Créer la fiche et valider</button><span style="font-size:13px;color:#8FA3C2">ou relier à une fiche existante :</span>' : "") +
          '<select data-sel="' + esc(u._id) + '">' + opts(nv ? "" : r.pid) + '</select><div class="row"><button class="b ok" data-link="' + esc(u._id) + '">Valider</button><button class="b o" data-ref="' + esc(u._id) + '">Refuser</button></div></div>';
      }).join("") : "<p>Aucune demande en attente.</p>") + "</div>" +
      vAdmInsc() +
      '<div class="card"><b>Photos à valider (' + ph.length + ")</b>" + (ph.length ? ph.map(function (u) {
        return '<div class="li"><div class="row" style="align-items:center"><img class="ph" src="' + esc(u.photo_att) + '" alt=""><div><b>' + esc(pName(pById(u.pid)) || u.name) + '</b></div></div><div class="row"><button class="b ok" data-phok="' + esc(u._id) + '">Valider la photo</button><button class="b o" data-phno="' + esc(u._id) + '">Refuser</button></div></div>';
      }).join("") : "<p>Aucune photo en attente.</p>") + "</div>" +
      '<div class="card"><b>Comptes reliés (' + ok.length + ")</b>" + (ok.length ? ok.map(function (u) {
        return '<div class="li" style="flex-direction:row;align-items:center"><span style="flex:1"><b>' + esc(pName(pById(u.pid)) || u.pid) + '</b><br><span style="font-size:13px;color:#8FA3C2">' + esc(u.email || "") + '</span></span><button class="x" data-unl="' + esc(u._id) + '">Délier</button></div>';
      }).join("") : "<p>Aucun compte relié pour l'instant.</p>") + '</div><button class="b o" data-a="reload">Actualiser</button>';
    box.innerHTML = shell(h); bind();
    var go = function (p, ok, btn) { if (btn) { btn.disabled = true; btn.textContent = "Un instant…"; } return p.then(function () { aMsg = ok || "C'est fait."; aMsgAt = Date.now(); aLoad(); }, function (e) { aDraw(e.message); }); };
    box.querySelector("[data-a=reload]").onclick = aLoad;
    var IL = admInscList();
    box.querySelectorAll("[data-iok]").forEach(function (b) { b.onclick = function () {
      var r = IL[+b.dataset.iok], t = tours.filter(function (x) { return x.id === r.tid; })[0];
      if (!t) { alertMsg("Étape introuvable."); return; }
      if (t.pools) { alertMsg("Les poules de cette étape sont déjà tirées : ajoute l'équipe à la main si besoin."); return; }
      var a = teamWith(t, r.pid), c = teamWith(t, r.mate);
      if (a || c) { alertMsg((a ? pName(pById(r.pid)) : pName(pById(r.mate))) + " est déjà inscrit sur cette étape."); return; }
      var id = "j" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), regs = {}; regs[r.tid] = { p1: r.pid, p2: r.mate, createdAt: Date.now() };
      go(F.rest("PUT", "pub/entries/" + F.escKey(id), F.enc({ regs: regs, by: "espace-joueurs" })).then(function () { return F.rest("PATCH", "users/" + r.uid + "/insc/" + r.tk, { status: "ok", maj: Date.now() }); }),
        "Inscription validée : " + pName(pById(r.pid)) + " et " + pName(pById(r.mate)) + " sont inscrits.", b);
    }; });
    box.querySelectorAll("[data-ino]").forEach(function (b) { b.onclick = function () { var r = IL[+b.dataset.ino]; go(F.rest("PATCH", "users/" + r.uid + "/insc/" + r.tk, { status: "refuse", maj: Date.now() }), "Demande d'inscription refusée.", b); }; });
    box.querySelectorAll("[data-link]").forEach(function (b) { b.onclick = function () { var id = b.dataset.link, v = box.querySelector('[data-sel="' + id + '"]').value; if (!v) { alertMsg("Choisis d'abord la fiche à relier dans la liste."); return; } go(F.rest("PATCH", "users/" + id, { pid: v, status: "ok", req: null, linked_at: Date.now() }), "Validé : le compte est relié à la fiche de " + (pName(pById(v)) || v) + ". Le joueur voit sa fiche dans les 10 secondes.", b); }; });
    box.querySelectorAll("[data-ref]").forEach(function (b) { b.onclick = function () { go(F.rest("PATCH", "users/" + b.dataset.ref, { status: "refuse" }), "Demande refusée.", b); }; });
    box.querySelectorAll("[data-new]").forEach(function (b) { b.onclick = function () {
      var u = users[b.dataset.new], r = u.req || {}, pid = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      go(F.rest("PUT", "pub/players/" + pid, F.enc({ first: r.first || "", last: (r.last || "").toUpperCase() })).then(function () { return F.rest("PATCH", "users/" + b.dataset.new, { pid: pid, status: "ok", req: null, linked_at: Date.now() }); }), "Fiche créée et compte validé.", b);
    }; });
    box.querySelectorAll("[data-phok]").forEach(function (b) { b.onclick = function () { var u = users[b.dataset.phok]; go(F.rest("PATCH", "pub/players/" + F.escKey(u.pid), { photo: u.photo_att, photo_j: 1 }).then(function () { return F.rest("PATCH", "users/" + b.dataset.phok, { photo_att: null, photo_at: null, photo_ok: Date.now() }); }), "Photo validée : elle est en ligne.", b); }; });
    box.querySelectorAll("[data-phno]").forEach(function (b) { b.onclick = function () { go(F.rest("PATCH", "users/" + b.dataset.phno, { photo_att: null, photo_at: null }), "Photo refusée.", b); }; });
    box.querySelectorAll("[data-unl]").forEach(function (b) { b.onclick = function () { if (confirm("Délier ce compte de sa fiche ?")) go(F.rest("PATCH", "users/" + b.dataset.unl, { pid: null, status: null }), "Compte délié.", b); }; });
  }
  function admInscList() {
    var out = [];
    Object.keys(users || {}).forEach(function (k) { var u = users[k]; if (!u || !u.pid || !u.insc) return;
      Object.keys(u.insc).forEach(function (tk) { var r = u.insc[tk]; if (r && r.status === "attente") out.push({ uid: k, tk: tk, tid: F.unescKey(tk), pid: u.pid, mate: r.partner, at: r.at || 0 }); }); });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function vAdmInsc() {
    var L = admInscList();
    return '<div class="card"><b>Demandes d\'inscription (' + L.length + ")</b>" + (L.length ? L.map(function (r, i) {
      var t = tours.filter(function (x) { return x.id === r.tid; })[0];
      var n = t ? regOf(t).length : 0;
      return '<div class="li"><b>' + esc((pName(pById(r.pid)) || r.pid) + " + " + (pName(pById(r.mate)) || r.mate)) + "</b><p>" + esc(t ? tLabel(t) : r.tid) + (t ? " · " + n + " équipe(s) déjà inscrite(s) sur " + (t.maxTeams || 12) : "") + "</p>" +
        '<div class="row"><button class="b ok" data-iok="' + i + '">Valider l\'inscription</button><button class="b o" data-ino="' + i + '">Refuser</button></div></div>';
    }).join("") : "<p>Aucune demande en attente. Tu peux toujours inscrire une équipe toi-même : page de l\'étape › Organisation › Ajouter une équipe.</p>") + "</div>";
  }
  function alertMsg(t) { var p = document.createElement("div"); p.className = "card"; p.style.borderColor = "#FF8A96"; p.innerHTML = '<p class="er">' + esc(t) + "</p>"; var w = box.querySelector(".w"); w.insertBefore(p, w.children[1]); box.scrollTop = 0; setTimeout(function () { p.remove(); }, 5000); }

  /* ---------- fiche publique : club et présentation ---------- */
  function decorateProfile() {
    var m = /^#joueur-([A-Za-z0-9_-]+)$/.exec(location.hash || ""), body = document.getElementById("pfBody");
    if (!m || !body) return;
    var p = pById(m[1]), old = body.querySelector(".mj-pf");
    var html = p && (p.club || p.bio) ? (p.club ? "<b>Club</b><p>" + esc(p.club) + "</p>" : "") + (p.bio ? "<b>Présentation</b><p>" + esc(p.bio) + "</p>" : "") : "";
    if (!html) { if (old) old.remove(); return; }
    if (old && old.innerHTML === html) return;
    if (old) old.remove();
    var d = document.createElement("div"); d.className = "mj-pf"; d.innerHTML = html; var ref = body.firstElementChild; if (ref && ref.nextSibling) body.insertBefore(d, ref.nextSibling); else body.appendChild(d);
  }
  var pfBody = document.getElementById("pfBody");
  if (pfBody && W.MutationObserver) new MutationObserver(function () { decorateProfile(); }).observe(pfBody, { childList: true });

  /* ---------- bouton « Mon espace » : porte de vestiaire dans le bandeau ---------- */
  var siteOpen = false, amAdmin = false;
  F.db.collection("siteconf").onSnapshot(function (sn) {
    var o = false; sn.docs.forEach(function (d) { if (d.id === "site") o = !!(d.data() || {}).espace; });
    siteOpen = o; door(); if (cur === "adm" && users) aDraw();
  });
  F.isAdmin().then(function (ok) { amAdmin = !!ok; door(); });
  var DOOR = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 21.5h19"/><path d="M5.5 21.5V3.6c0-.6.5-1.1 1.1-1.1h10.8c.6 0 1.1.5 1.1 1.1v17.9"/><path d="M8.5 5.4h7M8.5 7.6h7"/><rect x="9" y="10.4" width="6" height="4.2" rx=".8"/><path d="M15.4 16.4v2.4" stroke-width="2.2"/></svg>';
  function door() {
    var tools = document.querySelector("#gnav .gn-tools"); if (!tools) return;
    var el = tools.querySelector(".mj-door"), show = siteOpen || amAdmin;
    if (!show) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("a"); el.className = "gn-ic mj-door"; el.href = "#mon-espace";
      el.setAttribute("aria-label", "Mon espace joueur"); el.title = "Mon espace joueur";
      el.innerHTML = DOOR + '<span class="mj-dl">Mon espace</span><i class="mj-dot" aria-hidden="true"></i>';
      tools.insertBefore(el, tools.firstChild);
    }
    el.classList.toggle("mj-prev", !siteOpen);
    door30(show); doorSheet(show); badge(); doorMarq();
  }
  /* accueil 30m FRANCE : bouton « Mon espace » en haut à droite */
  function door30(show) {
    var w = document.querySelector("#v-30m .m30-top .m30-w"); if (!w) return;
    var el = w.querySelector(".mj-d30");
    if (!show) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("a"); el.className = "mj-d30"; el.href = "#mon-espace"; el.innerHTML = DOOR + "<span>Mon espace</span><i class=\"mj-dot\" aria-hidden=\"true\"></i>"; w.appendChild(el); }
    el.classList.toggle("mj-prev", !siteOpen);
  }
  /* accueil 30m FRANCE : bouton « Scores » pour la personne qui tient la table de marque */
  function doorMarq() {
    var w = document.querySelector("#v-30m .m30-top .m30-w"); if (!w) return;
    var el = w.querySelector(".mj-mq");
    if (!role || amAdmin) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("a"); el.className = "m30-adm mj-mq"; el.href = "#marque"; el.textContent = "Scores"; w.insertBefore(el, w.querySelector(".mj-d30")); }
  }
  /* téléphone : entrée « Mon espace » dans le menu « Plus » de la barre du bas */
  function doorSheet(show) {
    var sh = document.getElementById("tbSheet"); if (!sh) return;
    var plus = sh.querySelector('a[href="#joueurs"]'), el = sh.querySelector(".mj-dsh");
    if (!show || !plus) { if (el && !show) el.remove(); return; }
    if (!el) { el = document.createElement("a"); el.className = "tb-l mj-dsh"; el.href = "#mon-espace"; el.textContent = "Mon espace joueur"; plus.parentNode.insertBefore(el, plus); }
  }
  (function () { var sh = document.getElementById("tbSheet"); if (sh && W.MutationObserver) new MutationObserver(function () { doorSheet(siteOpen || amAdmin); }).observe(sh, { childList: true, subtree: true });
    if (W.MutationObserver) new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) { var n = ms[i].addedNodes[j]; if (n.id === "v-30m" || (n.querySelector && n.querySelector(".m30-top"))) { door30(siteOpen || amAdmin); return; } } }).observe(document.body, { childList: true, subtree: true }); })();
  setInterval(door, 2000);
  function foot() {
    var f = document.querySelector("footer.foot .wrap"); if (!f || f.querySelector(".mj-fl")) return;
    var d = document.createElement("span"); d.className = "mj-fl";
    d.innerHTML = '<a href="/donnees-personnelles/">Données personnelles</a><span aria-hidden="true"> · </span><a href="#connexion">Espace admin</a>';
    f.appendChild(d);
  }
  foot(); setInterval(foot, 3000);

  /* ---------- menu admin : entrée « Espace joueurs (aperçu) » ---------- */
  F.isAdmin().then(function (ok) {
    if (!ok) return;
    var add = function () { var dd = document.querySelector("#gnAdm .gn-dd"); if (dd && !dd.querySelector('[data-ad="mj"]')) { var a = document.createElement("a"); a.href = "#admin-joueurs"; a.dataset.ad = "mj"; a.textContent = "Espace joueurs (comptes et validations)"; dd.appendChild(a); } if (dd && !dd.querySelector('[data-ad="fo"]')) { var f = document.createElement("a"); f.href = "/v2/forme.html"; f.dataset.ad = "fo"; f.textContent = "Raqueta Rank (calculs)"; dd.appendChild(f); } };
    add(); setInterval(add, 1500);
  });

  W.addEventListener("hashchange", function () { route(); decorateProfile(); });
  route(); decorateProfile();

  /* Raqueta Rank (cote de forme) : module à part, sans effet sur le reste s'il échoue */
  try { var rq = document.createElement("script"); rq.src = "/v2/raqueta.js?v=12"; rq.async = true; (document.body || document.head).appendChild(rq); } catch (e) {}
})(window);
