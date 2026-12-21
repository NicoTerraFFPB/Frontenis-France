/* =====================================================================
   30m FRANCE · Journal des points (pour l'analyse vidéo)
   Chargé par fb.js, actif pour l'admin connecté et pour une personne qui a l'accès « Table de marque »
   (ses appuis portent by = son compte, bn = son nom).
   N'intervient pas dans l'appli : il écoute les boutons de la table de
   marque (+1 / −1, Valider la manche, Début) et enregistre chaque appui
   avec l'heure exacte dans Firebase :
       priv/journal/<AAAA-MM-JJ>/<id auto> = {
         t   : heure en ms (horloge du téléphone de la table de marque),
         c   : "nat" (National A) | "open" (Circuit Open),
         m   : identifiant de la partie, tid : identifiant de l'étape (Open),
         e   : "pt" (point) | "set" (manche validée) | "debut" | "debut-annule"
               | "tiempo-debut" | "tiempo-fin" (fin : reprise | point | auto, dur en ms)
               | "tiempo-annule" | "remis" (point à remettre) | "remis-annule",
         sd  : "a" | "b" (équipe concernée), d : +1 / −1,
         a,b : score de la manche après l'appui,
         na,nb : noms des équipes affichés
       }
   Hors réseau (salle mal couverte), les appuis restent sur le téléphone
   et partent dès que la connexion revient.
   ===================================================================== */
(function (W) {
  "use strict";
  var F = W.M30FB, QKEY = "m30-journal-q";
  if (!F || W.M30_JOURNAL) return;
  W.M30_JOURNAL = true;

  function day(t) { var d = new Date(t); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function loadQ() { try { var q = JSON.parse(localStorage.getItem(QKEY) || "[]"); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function saveQ(q) { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch (e) {} }

  var busy = false, retry = 0;
  function flush() {
    if (busy) return;
    var q = loadQ();
    if (!q.length) return;
    busy = true;
    var x = q[0];
    /* l'identifiant est créé sur le téléphone : un renvoi après coupure écrase la même entrée au lieu de la dupliquer */
    F.rest("PUT", "priv/journal/" + day(x.t) + "/" + x.k, x).then(function () {
      var r = loadQ().filter(function (y) { return y.k !== x.k; });
      saveQ(r); busy = false; retry = 0;
      if (r.length) flush();
    }, function (e) {
      busy = false;
      /* accès retiré ou terminé : cet appui ne passera jamais, il ne doit pas bloquer les suivants */
      if (e && e.code === "revoked") { saveQ(loadQ().filter(function (y) { return y.k !== x.k; })); return; }
      clearTimeout(retry); retry = setTimeout(flush, 15000);
    });
  }
  function push(o) {
    o.t = Date.now();
    var mq = who();
    /* entraînement : rien dans le journal */
    if (!adm && (!mq || /^#essai/.test(location.hash))) return;
    if (mq) { o.by = mq.uid; o.bn = mq.n || ""; }
    o.k = o.t.toString(36) + Math.random().toString(36).slice(2, 7);
    var q = loadQ(); q.push(o); saveQ(q); flush();
  }

  var adm = false;
  function who() { return adm ? null : F.marq && F.marq(); }
  function num(el) { var n = parseInt(el && el.textContent, 10); return isFinite(n) ? n : 0; }
  function scoreBox(btn) {
    var box = btn.closest(".lp"), rows = box ? box.querySelectorAll(".lp-r") : [];
    if (rows.length < 2) return null;
    return {
      a: num(rows[0].querySelector(".lp-s")), b: num(rows[1].querySelector(".lp-s")),
      na: (rows[0].querySelector(".lp-n") || {}).textContent || "", nb: (rows[1].querySelector(".lp-n") || {}).textContent || ""
    };
  }

  function onClick(ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-nlp],[data-lp],[data-nlpend],[data-lpend],[data-nts],[data-ntsreset],[data-ts],[data-tsreset]");
    if (!b) return;
    var ds = b.dataset, nat = ds.nlp != null || ds.nlpend != null || ds.nts != null || ds.ntsreset != null;
    var o = { c: nat ? "nat" : "open" };
    if (ds.tid) o.tid = ds.tid;
    if (ds.nlp != null || ds.lp != null) {
      var s = scoreBox(b); if (!s) return;
      var sd = ds.sd === "b" ? "b" : "a", d = Number(ds.d) > 0 ? 1 : -1, nv = Math.max(0, Math.min(40, s[sd] + d));
      if (nv === s[sd]) return;
      s[sd] = nv;
      o.e = "pt"; o.m = ds.nlp != null ? ds.nlp : ds.lp; o.sd = sd; o.d = d;
      o.a = s.a; o.b = s.b; o.na = s.na; o.nb = s.nb;
    } else if (ds.nlpend != null || ds.lpend != null) {
      var e = scoreBox(b);
      o.e = "set"; o.m = ds.nlpend != null ? ds.nlpend : ds.lpend;
      if (e) { o.a = e.a; o.b = e.b; o.na = e.na; o.nb = e.nb; }
    } else if (ds.nts != null || ds.ts != null) {
      o.e = "debut"; o.m = ds.nts != null ? ds.nts : ds.ts;
    } else {
      o.e = "debut-annule"; o.m = ds.ntsreset != null ? ds.ntsreset : ds.tsreset;
    }
    push(o);
  }

  F.isAdmin().then(function (ok) {
    adm = !!ok;
    if (!ok && !who()) { W.M30_JOURNAL = false; return; }
    /* l'appli envoie elle-même les tiempos et les points remis (fin automatique du minuteur comprise) */
    W.M30J = { push: push };
    /* phase de capture : on lit le score affiché avant que l'appli ne redessine */
    document.addEventListener("click", onClick, true);
    W.addEventListener("online", flush);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) flush(); });
    flush();
  });
})(window);
