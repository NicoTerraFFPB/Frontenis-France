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
        auth.onAuthStateChanged(function (u) { me = u; uData = null; if (u) loadUser().then(function () { if (first) { first = false; ok(auth); } draw(); }); else { if (first) { first = false; ok(auth); } draw(); } });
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
  function loadUser() { return call("GET", "users/" + me.uid).then(function (d) { uData = d || {}; }, function () { uData = {}; }); }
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
    "@media print{#mj,.mj-door,.mj-fl{display:none}}"
  ].join("");
  document.head.appendChild(css);

  /* ---------- routeur ---------- */
  var box = null, cur = null, step = "login", msg = { er: "", ms: "" };
  function route() {
    var h = (location.hash || "").replace(/^#/, "");
    var want = h === "mon-espace" ? "me" : h === "admin-joueurs" ? "adm" : null;
    if (!want) { close(); return; }
    cur = want; open();
    if (want === "me") { draw(); getAuth().then(draw, function () { msg.er = "Impossible de charger la connexion. Vérifie ta connexion internet."; draw(); }); }
    else admin();
  }
  function open() { if (!box) { box = document.createElement("div"); box.id = "mj"; document.body.appendChild(box); } document.documentElement.style.overflow = "hidden"; }
  function close() { if (box) { box.remove(); box = null; } cur = null; document.documentElement.style.overflow = ""; }
  function shell(inner) {
    return '<div class="w"><div class="top"><span class="lg"><b>30</b><i>m</i> FRANCE</span><button class="x" data-a="quit">Fermer</button></div>' + inner + "</div>";
  }

  /* ---------- écrans joueur ---------- */
  function draw() {
    if (!box || cur !== "me") return;
    var h;
    if (!auth) h = '<p>Chargement…</p>';
    else if (!me) h = step === "signup" ? vSignup() : step === "reset" ? vReset() : vLogin();
    else if (!uData) h = '<p>Chargement de ton compte…</p>';
    else if (uData.pid) h = vProfile();
    else if (uData.req) h = vWaiting();
    else h = vClaim();
    box.innerHTML = shell(h + '<p class="er" role="alert">' + esc(msg.er) + '</p><p class="ms" role="status">' + esc(msg.ms) + "</p>");
    bind();
  }
  function head(k, t, p) { return '<div style="display:flex;flex-direction:column;gap:8px"><span class="k">' + k + "</span><h1>" + t + "</h1>" + (p ? "<p>" + p + "</p>" : "") + "</div>"; }
  var G = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';
  function vLogin() {
    return head("Espace joueurs", "Connexion", "Ton espace pour compléter ta fiche, suivre tes stats et ton palmarès.") +
      '<div class="card"><button class="b g" data-a="google">' + G + 'Continuer avec Google</button><div class="sep">ou</div>' +
      '<form data-f="login" style="display:flex;flex-direction:column;gap:12px"><label>E-mail<input name="e" type="email" autocomplete="email" required></label>' +
      '<label>Mot de passe<input name="p" type="password" autocomplete="current-password" required></label><button class="b r" type="submit">Se connecter</button></form>' +
      '<div class="row"><button class="b o" data-a="toSignup">Créer mon compte</button><button class="b o" data-a="toReset">Mot de passe oublié</button></div></div>' +
      '<p style="font-size:13px">Pas besoin de compte pour suivre les résultats et le Live.</p>';
  }
  function consent() { return '<label class="chk"><input type="checkbox" name="c" required><span>J\'accepte que mon nom, ma photo (une fois validée), mon âge, ma main forte, mon club et ma présentation apparaissent sur 30mfrance.fr. Ma date de naissance et mon e-mail restent privés. <a href="/donnees-personnelles/" target="_blank" rel="noopener">En savoir plus</a></span></label>'; }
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
  var birthCache = null;
  function vProfile() {
    var p = pById(uData.pid) || {}, hand = p.hand || "", pend = uData.photo_att;
    if (birthCache === null) { birthCache = ""; call("GET", "priv/birth/" + F.escKey(uData.pid)).then(function (b) { birthCache = (b && b.d) || ""; var i = $("#mj input[name=b]"); if (i && !i.value) i.value = birthCache; }, function () {}); }
    return '<div class="card big" style="flex-direction:row;align-items:center">' + av(p) + '<div style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="k">Ma fiche</span><h1 style="font-size:30px">' + esc(pName(p) || "Joueur") + '</h1><a href="#joueur-' + esc(uData.pid) + '">Voir ma fiche publique</a></div></div>' +
      '<div class="card"><b>Ma photo</b>' + (pend ? '<div class="row" style="align-items:center"><img class="ph" src="' + esc(pend) + '" alt="Photo en attente"><span class="tag">En attente de validation</span></div>' : "") +
      '<label class="b o" style="flex-direction:row;cursor:pointer">Choisir une photo<input type="file" accept="image/*" data-photo hidden></label><p style="font-size:13px">Une photo de face, bien éclairée. Elle apparaît après validation par l\'organisation.</p></div>' +
      '<form class="card" data-f="prof"><b>Mes infos</b><span style="font-size:13px;font-weight:600;color:#B9C6DA">Main forte</span><div class="seg"><button type="button" data-hand="D" class="' + (hand === "D" ? "on" : "") + '">Droitier</button><button type="button" data-hand="G" class="' + (hand === "G" ? "on" : "") + '">Gaucher</button></div>' +
      '<label>Club<input name="club" maxlength="60" value="' + esc(p.club || "") + '"></label>' +
      '<label>Présentation (300 caractères max.)<textarea name="bio" maxlength="300">' + esc(p.bio || "") + "</textarea></label>" +
      '<label>Date de naissance (privée : seul ton âge s\'affiche)<input name="b" type="date" value="' + esc(birthCache || "") + '"></label>' +
      '<button class="b r" type="submit">Enregistrer</button></form>' + vInsc() +
      '<button class="b o" data-a="out">Se déconnecter</button>' + delBtn();
  }
  function vInsc() {
    var pid = uData.pid, ins = uData.insc || {}, list = upcoming();
    var h = '<div class="card"><b>M\'inscrire à une compétition</b><p style="font-size:13px">Circuit Open : choisis ton partenaire, l\'organisation valide ton inscription.</p>';
    if (!list.length) return h + "<p>Aucune étape à venir pour le moment.</p></div>";
    list.forEach(function (t) {
      var mate = teamWith(t, pid), rq = ins[t.id], st = regState(t), open = st === "open";
      h += '<div class="li"><b>' + esc(tLabel(t)) + "</b>";
      if (mate) h += '<span class="tag" style="background:rgba(46,204,113,.15);color:#6BE39B">Inscrit avec ' + esc(pName(pById(mate)) || "ton partenaire") + "</span>";
      else if (rq && rq.status === "attente") h += '<span class="tag">Demande envoyée avec ' + esc(pName(pById(rq.partner)) || "?") + " · en attente</span>" + '<button class="b o" data-cancel="' + esc(t.id) + '">Annuler ma demande</button>';
      else if (!open) h += "<p>" + (st === "soon" ? "Inscriptions bientôt ouvertes (après l'étape précédente)." : "Inscriptions fermées.") + "</p>";
      else {
        if (rq && rq.status === "refuse") h += '<p class="er">Ta demande précédente n\'a pas été acceptée. Contacte l\'organisation si besoin.</p>';
        var taken = {}; regOf(t).forEach(function (r) { taken[r.p1] = 1; taken[r.p2] = 1; });
        var opts = players.filter(function (p) { return p.id !== pid && !taken[p.id]; }).sort(function (a, b) { return norm(a.last).localeCompare(norm(b.last)); })
          .map(function (p) { return '<option value="' + esc(p.id) + '">' + esc((p.last || "").toUpperCase() + " " + (p.first || "")) + "</option>"; }).join("");
        h += '<label>Mon partenaire<select data-mate="' + esc(t.id) + '"><option value="">— choisir —</option>' + opts + "</select></label>" +
          '<p style="font-size:13px">Ton partenaire n\'est pas dans la liste ? Écris à l\'organisation.</p>' +
          '<button class="b r" data-ask="' + esc(t.id) + '">Demander l\'inscription</button>';
      }
      h += "</div>";
    });
    return h + "</div>";
  }
  function delBtn() { return '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px"><a href="/donnees-personnelles/" target="_blank" rel="noopener">Données personnelles</a><a href="#" data-a="del" style="color:#FF8A96">Supprimer mon compte</a></div>'; }
  function av(p) { var ini = ((p.first || "").charAt(0) + (p.last || "").charAt(0)).toUpperCase() || "?"; return '<span class="av">' + (p.photo ? '<img src="' + esc(p.photo) + '" alt="">' : esc(ini)) + "</span>"; }

  /* la page d'attente vérifie toute seule toutes les 10 s si l'admin a validé */
  setInterval(function () {
    if (cur !== "me" || !me || !uData || document.hidden) return;
    if (uData.pid) { var w = uData.insc || {}, pend = Object.keys(w).some(function (k) { return w[k] && w[k].status === "attente"; }); if (!pend) return; var before = JSON.stringify(w); loadUser().then(function () { if (JSON.stringify(uData.insc || {}) !== before) draw(); }); return; }
    if (!uData.req) return;
    loadUser().then(function () { if (uData && (uData.pid || uData.status === "refuse")) { say(); draw(); } });
  }, 10000);

  /* ---------- actions joueur ---------- */
  var handSel = null;
  function say(er, ms) { msg.er = er || ""; msg.ms = ms || ""; var a = $("#mj .er"), b = $("#mj .ms"); if (a) a.textContent = msg.er; if (b) b.textContent = msg.ms; }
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
      busy(b, true); call("PUT", "users/" + me.uid + "/insc/" + F.escKey(tid), { partner: mate, at: Date.now(), status: "attente" }).then(loadUser).then(function () { draw(); say("", "Demande envoyée. Tu verras ici quand elle sera validée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    box.querySelectorAll("[data-cancel]").forEach(function (b) { b.onclick = function (e) {
      e.preventDefault(); busy(b, true); call("DELETE", "users/" + me.uid + "/insc/" + F.escKey(b.dataset.cancel)).then(loadUser).then(function () { draw(); say("", "Demande annulée."); }, function (er) { busy(b, false); say(errMsg(er)); });
    }; });
    var ph = $("#mj [data-photo]"); if (ph) ph.onchange = function () { if (ph.files[0]) photo(ph.files[0]); };
  }
  function act(a, btn) {
    say();
    if (a === "quit") { location.hash = cur === "adm" ? "parametres" : "accueil"; return; }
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
        ops.push(call(b ? "PUT" : "DELETE", "priv/birth/" + pid, b ? { d: b } : undefined).then(function () { birthCache = b; return call(age != null ? "PUT" : "DELETE", "pub/ages/" + pid, age != null ? age : undefined); }));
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
    box.innerHTML = shell(head("Réservé à l'admin", "Espace joueurs", "Chargement des comptes joueurs…")); bind();
    F.isAdmin().then(function (ok) {
      if (!ok) { box.innerHTML = shell(head("Réservé à l'admin", "Espace joueurs", 'Connecte-toi d\'abord : <a href="#connexion">connexion admin</a>.')); bind(); return; }
      aLoad(); clearInterval(aTimer); aTimer = setInterval(function () { if (cur === "adm" && !document.hidden) aLoad(); }, 20000);
    });
  }
  function aLoad() {
    var slow = setTimeout(function () { if (cur === "adm" && !users) { users = {}; aDraw("la base ne répond pas (lecture des comptes). Recharge la page."); users = null; } }, 15000);
    F.readPath("users").then(function (d) { clearTimeout(slow); users = d || {}; aDraw(); }, function (e) { clearTimeout(slow); users = {}; aDraw(e.message); });
  }
  function aDraw(err) {
    if (!box || cur !== "adm") return;
    try { aDraw2(err); } catch (e) { box.innerHTML = shell(head("Réservé à l'admin", "Espace joueurs", "") + '<div class="card"><p class="er">Erreur d\'affichage : ' + esc(e && e.message) + "</p></div>"); bind(); }
  }
  function aDraw2(err) {
    var ids = Object.keys(users || {}), req = [], ph = [], ok = [];
    ids.forEach(function (k) { var u = users[k]; u._id = k; if (u.pid) { ok.push(u); if (u.photo_att) ph.push(u); } else if (u.req && u.status !== "refuse") req.push(u); });
    var opts = function (sel) { return '<option value="">— choisir une fiche —</option>' + players.slice().sort(function (a, b) { return norm(a.last).localeCompare(norm(b.last)); }).map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === sel ? " selected" : "") + ">" + esc((p.last || "").toUpperCase() + " " + (p.first || "")) + "</option>"; }).join(""); };
    var h = head("Réservé à l'admin", "Espace joueurs", "Aperçu caché : aucun lien n'y mène pour les visiteurs. Adresse joueurs : <b>30mfrance.fr/#mon-espace</b>.") +
      (err ? '<div class="card" style="border-color:#FF8A96"><p class="er">Ça n\'a pas marché : ' + esc(err) + "</p></div>" : "") +
      (aMsg && Date.now() - aMsgAt < 10000 ? '<div class="card" style="border-color:#2ECC71"><p class="ms">' + esc(aMsg) + "</p></div>" : "") +
      '<div class="card"><b>Bouton « Mon espace » (porte de vestiaire)</b><p>' + (siteOpen ? "Visible pour tout le monde." : "Caché : seul toi le vois (avec un point jaune).") + '</p><button class="b ' + (siteOpen ? "o" : "ok") + '" data-open="' + (siteOpen ? "0" : "1") + '">' + (siteOpen ? "Le cacher de nouveau" : "Le rendre visible pour tout le monde") + "</button></div>" +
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
      go(F.rest("PUT", "pub/entries/" + F.escKey(id), F.enc({ regs: regs, by: "espace-joueurs" })).then(function () { return F.rest("PATCH", "users/" + r.uid + "/insc/" + r.tk, { status: "ok" }); }),
        "Inscription validée : " + pName(pById(r.pid)) + " et " + pName(pById(r.mate)) + " sont inscrits.", b);
    }; });
    box.querySelectorAll("[data-ino]").forEach(function (b) { b.onclick = function () { var r = IL[+b.dataset.ino]; go(F.rest("PATCH", "users/" + r.uid + "/insc/" + r.tk, { status: "refuse" }), "Demande d'inscription refusée.", b); }; });
    var ob = box.querySelector("[data-open]");
    if (ob) ob.onclick = function () { var v = ob.dataset.open === "1"; if (v && !confirm("Rendre le bouton « Mon espace » visible pour tous les visiteurs ?")) return; go(F.rest("PATCH", "pub/siteconf/site", { espace: v }), v ? "Le bouton « Mon espace » est visible pour tout le monde." : "Le bouton « Mon espace » est de nouveau caché.", ob); };
    box.querySelectorAll("[data-link]").forEach(function (b) { b.onclick = function () { var id = b.dataset.link, v = box.querySelector('[data-sel="' + id + '"]').value; if (!v) { alertMsg("Choisis d'abord la fiche à relier dans la liste."); return; } go(F.rest("PATCH", "users/" + id, { pid: v, status: "ok", req: null }), "Validé : le compte est relié à la fiche de " + (pName(pById(v)) || v) + ". Le joueur voit sa fiche dans les 10 secondes.", b); }; });
    box.querySelectorAll("[data-ref]").forEach(function (b) { b.onclick = function () { go(F.rest("PATCH", "users/" + b.dataset.ref, { status: "refuse" }), "Demande refusée.", b); }; });
    box.querySelectorAll("[data-new]").forEach(function (b) { b.onclick = function () {
      var u = users[b.dataset.new], r = u.req || {}, pid = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      go(F.rest("PUT", "pub/players/" + pid, F.enc({ first: r.first || "", last: (r.last || "").toUpperCase() })).then(function () { return F.rest("PATCH", "users/" + b.dataset.new, { pid: pid, status: "ok", req: null }); }), "Fiche créée et compte validé.", b);
    }; });
    box.querySelectorAll("[data-phok]").forEach(function (b) { b.onclick = function () { var u = users[b.dataset.phok]; go(F.rest("PATCH", "pub/players/" + F.escKey(u.pid), { photo: u.photo_att, photo_j: 1 }).then(function () { return F.rest("PATCH", "users/" + b.dataset.phok, { photo_att: null, photo_at: null }); }), "Photo validée : elle est en ligne.", b); }; });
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
    door30(show); doorSheet(show);
  }
  /* accueil 30m FRANCE : bouton « Mon espace » en haut à droite */
  function door30(show) {
    var w = document.querySelector("#v-30m .m30-top .m30-w"); if (!w) return;
    var el = w.querySelector(".mj-d30");
    if (!show) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("a"); el.className = "mj-d30"; el.href = "#mon-espace"; el.innerHTML = DOOR + "<span>Mon espace</span><i class=\"mj-dot\" aria-hidden=\"true\"></i>"; w.appendChild(el); }
    el.classList.toggle("mj-prev", !siteOpen);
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
    var add = function () { var dd = document.querySelector("#gnAdm .gn-dd"); if (dd && !dd.querySelector('[data-ad="mj"]')) { var a = document.createElement("a"); a.href = "#admin-joueurs"; a.dataset.ad = "mj"; a.textContent = "Espace joueurs (aperçu)"; dd.appendChild(a); } };
    add(); setInterval(add, 1500);
  });

  W.addEventListener("hashchange", function () { route(); decorateProfile(); });
  route(); decorateProfile();
})(window);
