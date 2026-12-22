/* =====================================================================
   30m FRANCE · Inscriptions et paiements (Frontenis France + Paleta Pro Series)
   Outil CACHÉ tant que l'interrupteur général est éteint : aucun joueur ne charge ce fichier.
   L'outil ne touche jamais à l'argent : il affiche un lien de paiement (HelloAsso ou autre)
   et l'organisation note ce qui est réglé.
   Données :
     priv/pay/g            réglages communs {on, who, refund}                      admin seul
     priv/pay/c/<k>        réglages d'une étape {on, price (centimes), per, until, link, who}
     priv/pay/p/<k>/<pid>  règlements {st: ok|remb, amt, how, cash, at, rat ; par équipe : eq, mate | sec}    lisible par ce joueur
     priv/pay/e/<k>/<pid>  règlements d'essai (outil éteint), jamais mélangés aux vrais
     priv/pay/d/<k>/<pid>  « J'ai payé » du joueur {at, mate}
     pub/pay/<k>           ce que les joueurs voient : écrit seulement si tout est allumé
   <k> = "ff_<étape>" ou "pps_<étape>"
   ===================================================================== */
(function (W) {
  "use strict";
  if (W.M30PAY) return;
  var F = W.M30FB; if (!F) return;
  var WHO = ["Nicolas", "Théo"];      /* les deux responsables, pour les espèces */
  var PPS_PUB = false;                /* à passer à true le jour où Paleta Pro Series ouvre au public */
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var MO = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  function eur(c) { c = Math.round(c || 0); return (c % 100 ? (c / 100).toFixed(2).replace(".", ",") : String(c / 100)) + " €"; }
  function dIso(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? (+m[3] === 1 ? "1er" : +m[3]) + " " + MO[+m[2] - 1] : ""; }
  function dMs(t) { var d = new Date(t); return (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MO[d.getMonth()]; }
  function perTx(c) { return c.per === "equipe" ? "par équipe" : "par joueur"; }
  function late(c) { return !!c.until && new Date(c.until + "T23:59:59") < new Date(); }
  var OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>';

  /* ---------- carte du joueur : la même dans Mon espace et dans l'aperçu ---------- */
  function price(c) { return '<p class="pyc-l"><b>' + eur(c.price) + "</b> " + perTx(c) + ". Tu règles quand ton inscription est validée" + (c.until ? ", avant le " + dIso(c.until) : "") + ".</p>"; }
  function card(o) {
    /* o : {name, date, mate, cfg, st: du|verif|ok|remb, rec, sim, who: joueur qui a déclaré} */
    var c = o.cfg, r = o.rec || {}, eq = c.per === "equipe", h = '<div class="pyc s-' + o.st + '">';
    var top = function (t) { return '<span class="pyc-k">' + t + "</span><h2>" + esc(o.name) + "</h2><p>" + esc(o.date || "") + (o.mate ? "<br>avec " + esc(o.mate) : "") + "</p>"; };
    var info = '<p class="pyc-s">' + (c.who ? "Encaissé par " + esc(c.who) + ". " : "") + (c.refund ? esc(c.refund) : "") + "</p>";
    if (o.st === "du") h += top("Inscription à régler") + '<div class="pyc-p"><b>' + eur(c.price) + "</b><span>" + (eq ? "pour l'équipe : un seul de vous deux paie" : "pour toi, ton partenaire règle sa part") + (c.until ? "<br>" + (late(c) ? "La date limite est passée (" + dIso(c.until) + ")" : "avant le " + dIso(c.until)) : "") + "</span></div>" +
      (o.sim ? '<button type="button" class="pyc-b" data-pya="pay">Payer ' + eur(c.price) + "</button>" : '<a class="pyc-b" href="' + esc(c.link) + '" target="_blank" rel="noopener">Payer ' + eur(c.price) + "</a>") +
      '<button type="button" class="pyc-b2" data-pya="decl">J\'ai payé</button>' + info;
    else if (o.st === "verif") h += top("Paiement en vérification") + "<p>" + (o.other ? "Ton partenaire a indiqué avoir payé " : "Tu as indiqué avoir payé ") + eur(c.price) + ". L'organisation vérifie, puis ton inscription passe en « réglée ».</p>" + (o.other ? "" : '<button type="button" class="pyc-b2" data-pya="undo">Finalement, je n\'ai pas payé</button>');
    else if (o.st === "remb") h += top("Inscription remboursée") + "<p>Remboursement noté" + (r.rat ? " le " + dMs(r.rat) : "") + ".</p>";
    else h += '<div class="pyc-ok"><i>' + OK + "</i><div><b>Inscription réglée</b><span>" + esc(o.name) + " · " + (r.eq ? "payé pour l'équipe" : eur(r.amt == null ? c.price : r.amt) + (r.how === "cash" ? " en espèces" : "")) + (r.at ? ", le " + dMs(r.at) : "") + "</span></div></div>";
    return h + "</div>";
  }
  function stOf(rec, decl) { return rec ? (rec.st === "remb" ? "remb" : "ok") : decl ? "verif" : "du"; }

  /* ---------- données de l'admin ---------- */
  var tours = [], entries = [], players = {}, pj = {}, pe = {}, pins = [], subs = false;
  var P = null, err = "", at = 0, X = null, open = "", arm = "", note = "", sim = { k: "", n: 0 }, busy = false, D = {};
  var PE = [["e1", "PPS 1"], ["e2", "PPS 2"], ["e3", "PPS 3"], ["e4", "PPS 4"], ["e5", "PPS 5"], ["master", "PPS Master"]];
  function docs(col, f) { try { F.db.collection(col).onSnapshot(function (s) { f(s.docs.map(function (d) { var x = d.data() || {}; x.id = d.id; return x; })); redraw(); }, function () {}); } catch (e) {} }
  function sub() {
    if (subs) return; subs = true;
    var by = function (l) { var o = {}; l.forEach(function (x) { o[x.id] = x; }); return o; };
    docs("tournaments", function (l) { tours = l.sort(function (a, b) { return (a.stage || 0) - (b.stage || 0); }); });
    docs("entries", function (l) { entries = l; }); docs("players", function (l) { players = by(l); });
    docs("pps_joueurs", function (l) { pj = by(l); }); docs("pps_etapes", function (l) { pe = by(l); }); docs("pps_inscrits", function (l) { pins = l; });
  }
  function load() { at = Date.now(); return F.rest("GET", "priv/pay").then(function (d) { P = d || {}; err = ""; ["g", "c", "p", "e", "d"].forEach(function (k) { P[k] = P[k] || {}; }); redraw(true); }, function (e) { at = 0; err = e && e.code === "permission-denied" ? "Accès refusé : reconnecte-toi en admin." : "Pas de réseau pour l'instant."; redraw(true); }); }
  function redraw(side) { if (!X) return; if (side) X.side(); if (/^#parametres-paiements/.test(location.hash)) X.draw(); }
  function lastDay(txt) { var m = /(\d{1,2})\s+([a-zéû]+)\s+(\d{4})\s*$/i.exec(String(txt || "").trim()), k = m ? MO.indexOf(m[2].toLowerCase()) : -1; return k < 0 ? null : new Date(+m[3], k, +m[1], 23, 59, 59); }
  function comps() {
    var out = [];
    tours.forEach(function (t) { var k = "ff_" + F.escKey(t.id), e = lastDay(t.date); if (e && Date.now() > +e + 21 * 864e5 && !(P.c[k] || P.p[k])) return; out.push({ k: k, o: "ff", id: t.id, name: t.name || "Étape " + (t.stage || ""), date: t.date || "", t: t }); });
    PE.forEach(function (x) { var i = pe[x[0]] || {}; out.push({ k: "pps_" + x[0], o: "pps", id: x[0], name: x[1] + (i.ville ? " · " + i.ville.charAt(0) + i.ville.slice(1).toLowerCase() : ""), date: i.dates || "" }); });
    return out;
  }
  function comp(k) { return comps().filter(function (c) { return c.k === k; })[0]; }
  function nm(o, id, court) { if (o === "pps") { var j = pj[id] || {}; return ((j.prenom || "") + " " + cap(j.nom)).trim() || "Joueur"; } var p = players[id] || {}; return court ? p.first || p.name || "Joueur" : ((p.first || "") + " " + (p.last || "")).trim() || p.name || "Joueur"; }
  function cap(s) { return String(s || "").toLowerCase().replace(/(^|[\s'-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function conf(k) { return P.c[k] || {}; }
  function who(k) { return conf(k).who || P.g.who || ""; }
  function miss(k) { var c = conf(k), m = []; if (!(c.price > 0)) m.push("le prix"); if (!/^https:\/\/\S+\.\S+/.test(c.link || "")) m.push("le lien de paiement"); if (!who(k)) m.push("qui encaisse"); return m; }
  function pubOk(k) { return k.indexOf("pps_") || PPS_PUB; }
  function live(k) { return !!(P.g.on && conf(k).on && !miss(k).length && pubOk(k)); }
  function real(k) { return live(k) || (P.p[k] && Object.keys(P.p[k]).length > 0); }
  function node(k) { return real(k) ? "p" : "e"; }
  /* lignes à suivre : une par joueur ou une par équipe */
  function rows(cp) {
    var k = cp.k, c = conf(k), eq = c.per === "equipe" && cp.o === "ff", R = P[node(k)][k] || {}, dd = P.d[k] || {}, T = [], seen = {}, out = [];
    if (cp.o === "pps") pins.forEach(function (i) { if (i.etape === cp.id && i.joueur) T.push([i.joueur]); });
    else {
      var tm = cp.t.teams || {}; Object.keys(tm).forEach(function (x) { if (tm[x] && tm[x].p1) T.push([tm[x].p1, tm[x].p2]); });
      if (!T.length) entries.forEach(function (e) { var r = e.regs && e.regs[cp.id]; if (r) T.push([r.p1, r.p2]); });
    }
    function add(ids, mate, inT) {
      var e = ids.map(F.escKey), rec = null, dec = null; e.forEach(function (x) { if (R[x] && (!rec || !R[x].sec)) rec = R[x]; if (dd[x] && !dec) dec = dd[x]; seen[x] = 1; });
      out.push({ ids: ids, key: e[0], rec: rec, dec: dec, st: stOf(rec, dec), inT: inT, n: ids.map(function (i) { return nm(cp.o, i); }).join(" et "), mate: mate ? nm(cp.o, mate) : "" });
    }
    T.forEach(function (t) { t = t.filter(Boolean); if (eq) add(t, "", true); else t.forEach(function (p, i) { add([p], t[1 - i], true); }); });
    Object.keys(R).concat(Object.keys(dd)).forEach(function (x) { if (seen[x] || (R[x] && R[x].sec)) return; add([F.unescKey(x)].concat(R[x] && R[x].mate ? [R[x].mate] : []), "", false); });
    return out.sort(function (a, b) { return a.n.localeCompare(b.n, "fr"); });
  }
  function sums(L, c) { var s = { got: 0, due: 0, ok: 0, n: 0, ver: 0, cash: {} }; L.forEach(function (r) { if (r.inT) s.n++; if (r.st === "ok") { if (r.inT) s.ok++; s.got += r.rec.amt || 0; if (r.rec.how === "cash") s.cash[r.rec.cash] = (s.cash[r.rec.cash] || 0) + (r.rec.amt || 0); } else if ((r.st === "du" || r.st === "verif") && r.inT) s.due += c.price || 0; if (r.st === "verif") s.ver++; }); return s; }
  function pub() {
    var o = {}; if (!P.g.on) return null;
    Object.keys(P.c).forEach(function (k) { if (!live(k)) return; var c = P.c[k]; o[k] = { price: c.price, per: c.per || "joueur", link: c.link, who: who(k), until: c.until || null, refund: P.g.refund || null }; });
    return Object.keys(o).length ? o : null;
  }
  /* réglages et partie publique partent ensemble, en une seule écriture */
  function save(ops, then) {
    if (busy) { X.toast("Un instant, enregistrement en cours…"); return; } var old = JSON.stringify(P); busy = true;
    Object.keys(ops).forEach(function (p) { var a = p.split("/"), o = P; a.slice(0, -1).forEach(function (x) { o = o[x] = o[x] || {}; }); if (ops[p] === null) delete o[a[a.length - 1]]; else o[a[a.length - 1]] = ops[p]; });
    var up = {}, cf = false; Object.keys(ops).forEach(function (p) { up["priv/pay/" + p] = ops[p]; if (/^[gc]\b/.test(p)) cf = true; });
    if (cf) up["pub/pay"] = pub();
    redraw(true);
    F.rest("PATCH", "", up).then(function () { busy = false; if (then) then(); redraw(true); }, function (e) { busy = false; P = JSON.parse(old); X.toast(e && e.code === "permission-denied" ? "Refusé : reconnecte-toi en admin." : "Pas enregistré : vérifie ta connexion."); redraw(true); });
  }

  /* ---------- écrans de l'admin ---------- */
  function sw(k, on, t, s, dis) { return '<div class="ad-row"><span class="ad-tx"><b>' + t + "</b><small>" + s + '</small></span><button type="button" class="ad-sw" role="switch" aria-checked="' + !!on + '" aria-label="' + t + '" data-py="' + k + '"' + (dis ? " disabled" : "") + "><i></i></button></div>"; }
  function stat(k) { var c = conf(k); return live(k) ? ["Ouverte", "on"] : !c.price && !c.link ? ["À préparer", ""] : miss(k).length ? ["À compléter", "w"] : c.on ? ["Prête", "r"] : ["Éteinte", ""]; }
  function field(f, l, v, at, h) { return "<label>" + l + '<input data-live data-pyf="' + f + '" value="' + esc(v) + '" ' + at + ">" + (h ? "<small>" + h + "</small>" : "") + "</label>"; }
  function home() {
    var C = comps(), g = P.g, grp = function (o) {
      return C.filter(function (c) { return c.o === o; }).map(function (cp) {
        var c = conf(cp.k), s = stat(cp.k), su = c.price ? sums(rows(cp), c) : null;
        return '<a class="ad-row" href="#parametres-paiements-' + esc(cp.k) + '"><span class="ad-tx"><b>' + esc(cp.name) + "</b><small>" + esc(cp.date || "Dates à venir") + (c.price ? "<br>" + eur(c.price) + " " + perTx(c) + (su.n ? " · " + su.ok + (c.per === "equipe" ? (su.ok > 1 ? " réglées sur " : " réglée sur ") : su.ok > 1 ? " réglés sur " : " réglé sur ") + su.n + (real(cp.k) ? "" : " (essai)") : "") : "") + "</small></span>" + (su && su.ver && real(cp.k) ? '<span class="ad-bdg">' + su.ver + "</span>" : "") + '<span class="py-s ' + s[1] + '">' + s[0] + "</span>" + X.ch + "</a>"; }).join("");
    };
    return X.sec("", sw("gen", g.on, "Paiement des inscriptions", g.on ? "Allumé : les étapes marquées « Ouverte » sont visibles des joueurs" : "Éteint : les joueurs et les visiteurs ne voient rien"), "Un seul interrupteur pour tout couper ou tout allumer. Frontenis France et Paleta Pro Series fonctionnent de la même façon.") +
      X.sec("", '<a class="ad-row" href="#parametres-paiements-apercu"><span class="ad-tx"><b>Voir comme un joueur</b><small>Le parcours complet, avec un faux paiement</small></span>' + X.ch + "</a>") +
      X.sec("Frontenis France", grp("ff") || '<p class="ad-none" style="margin:16px">Aucune étape à venir.</p>') +
      X.sec("Paleta Pro Series", grp("pps"), PPS_PUB ? "" : "Tu peux tout préparer, mais rien ne sera visible tant que Paleta Pro Series est cachée.") +
      '<section class="ad-sec"><h3>Réglages communs</h3><div class="ad-list"><div class="acc-b py-f" data-pyform="g"><div class="settings">' + field("who", "Qui encaisse", dv("g", "who", g.who), 'maxlength="80" placeholder="Nom de l\'association ou du club"') +
      '<label>Conditions de remboursement<textarea data-live data-pyf="refund" rows="3" maxlength="300" placeholder="Ex. : remboursé jusqu\'à 7 jours avant l\'étape.">' + esc(dv("g", "refund", g.refund)) + '</textarea></label></div><div class="row"><button type="button" class="btn" data-py="saveg">Enregistrer</button></div></div></div><p class="ad-ft">Affichés aux joueurs au moment de payer, pour toutes les étapes. L\'argent doit arriver sur le compte d\'une structure (association ou club), jamais sur un compte personnel.</p></section>';
  }
  function dv(f, k, v) { return D[f] && D[f][k] != null ? D[f][k] : v == null ? "" : v; }
  function msgOne(cp, r) { var c = conf(cp.k); return "Salut " + r.ids.map(function (i) { return cp.o === "pps" ? (pj[i] || {}).prenom || "" : nm(cp.o, i, true); }).join(" et ") + " ! " + (r.ids.length > 1 ? "Votre" : "Ton") + " inscription à " + cp.name + (cp.date ? " (" + cp.date + ")" : "") + " est validée. Il reste " + eur(c.price) + " à régler" + (c.until ? " avant le " + dIso(c.until) : "") + " : " + (c.link || "[lien de paiement]") + "\nEnsuite, touche « J'ai payé » dans ton espace : https://30mfrance.fr/#mon-espace"; }
  function msgAll(cp) { var c = conf(cp.k); return cp.name + (cp.date ? " (" + cp.date + ")" : "") + " : pensez à régler votre inscription" + (c.until ? " avant le " + dIso(c.until) : "") + ", " + eur(c.price) + " " + perTx(c) + " : " + (c.link || "[lien de paiement]") + "\nVous pouvez voir où vous en êtes dans votre espace : https://30mfrance.fr/#mon-espace"; }
  function wa(id, txt, rl, lab) { return rl ? '<a class="btn alt sm" href="https://wa.me/?text=' + encodeURIComponent(txt) + '" target="_blank" rel="noopener">' + lab + "</a>" : '<button type="button" class="btn alt sm" data-py="note" data-v="' + esc(id) + '">' + lab + "</button>"; }
  function noteBox(id, txt) { return note === id ? '<p class="py-n"><b>Le message (essai, rien n\'est envoyé)</b>' + esc(txt).replace(/\n/g, "<br>") + "</p>" : ""; }
  function how(r) { var x = r.rec; return eur(x.amt) + (x.how === "cash" ? " en espèces, reçus par " + esc(x.cash) : " en ligne") + ", noté le " + dMs(x.at); }
  function line(cp, r) {
    var op = open === r.key, rl = real(cp.k), s = r.st === "ok" ? how(r) : r.st === "remb" ? how(r) + "<br>Remboursé le " + dMs(r.rec.rat) : r.st === "verif" ? "Dit avoir payé le " + dMs(r.dec.at) : r.mate ? "avec " + esc(r.mate) : "", b = "", v = ' data-v="' + esc(r.key) + '"';
    if (op) {
      if (r.st === "du" || r.st === "verif") b = '<button type="button" class="btn sm" data-py="ligne"' + v + ">Payé en ligne</button>" + WHO.map(function (w, i) { return '<button type="button" class="btn alt sm" data-py="cash' + i + '"' + v + ">Espèces, " + w + "</button>"; }).join("") + (r.st === "verif" ? '<button type="button" class="btn warn sm" data-py="nodecl"' + v + ">Pas reçu</button>" : wa(r.key, msgOne(cp, r), rl, "Relancer"));
      else if (r.st === "ok") b = '<button type="button" class="btn alt sm" data-py="remb"' + v + ">" + (arm === "remb" + r.key ? "Confirmer le remboursement" : "Remboursé") + '</button><button type="button" class="btn warn sm" data-py="annul"' + v + ">" + (arm === "annul" + r.key ? "Confirmer l'annulation" : "Annuler (erreur)") + "</button>";
      else b = '<button type="button" class="btn warn sm" data-py="rembno"' + v + ">Annuler le remboursement</button>";
      b = '<div class="py-a">' + b + (r.st === "ok" ? "<small>« Remboursé » le note ici, sans envoyer d'argent : fais d'abord le remboursement dans ton outil de paiement ou en espèces.</small>" : "") + noteBox(r.key, msgOne(cp, r)) + "</div>";
    }
    return '<div class="py-r' + (op ? " op" : "") + '"><button type="button" class="ad-row" data-py="open" aria-expanded="' + op + '"' + v + '><i class="py-d ' + r.st + '"></i><span class="ad-tx"><b>' + esc(r.n) + "</b>" + (s ? "<small>" + s + "</small>" : "") + "</span>" + X.ch + "</button>" + b + "</div>";
  }
  function stage(cp) {
    var k = cp.k, c = conf(k), L = rows(cp), s = sums(L, c), m = miss(k), rl = real(k), h = "", grp = function (t, f, foot) { var l = L.filter(f); return l.length ? X.sec(t + " (" + l.length + ")", l.map(function (r) { return line(cp, r); }).join(""), foot) : ""; };
    var has = P[node(k)][k] && Object.keys(P[node(k)][k]).length, per = cp.o === "pps" ? "joueur" : dv(k, "per", c.per || "joueur");
    var form = '<section class="ad-sec"><h3>Réglages de l\'étape</h3><div class="ad-list"><div class="acc-b py-f" data-pyform="' + esc(k) + '"><div class="settings">' +
      field("price", "Prix (en €)", dv(k, "price", c.price ? eur(c.price).replace(" €", "") : ""), 'inputmode="decimal" maxlength="7" placeholder="25"') +
      (cp.o === "pps" ? "" : '<label>Le prix est<select data-live data-pyf="per"' + (has ? " disabled" : "") + '><option value="joueur">par joueur</option><option value="equipe"' + (per === "equipe" ? " selected" : "") + ">par équipe</option></select>" + (has ? "<small>Bloqué : des règlements sont déjà notés.</small>" : "") + "</label>") +
      field("until", "À régler avant le", dv(k, "until", c.until), 'type="date"') + field("who", "Qui encaisse, si différent", dv(k, "who", c.who), 'maxlength="80" placeholder="' + esc(P.g.who || "Réglage commun pas encore rempli") + '"') +
      '<div class="py-w">' + field("link", "Lien de paiement", dv(k, "link", c.link), 'type="url" inputmode="url" maxlength="400" placeholder="https://…"', "La page de paiement de cette étape : HelloAsso ou un autre outil.") + '</div></div><div class="row"><button type="button" class="btn" data-py="save">Enregistrer</button></div></div></div></section>';
    var act = X.sec("", sw("stage", c.on, "Étape payante", m.length ? "Il manque : " + m.join(", ") : live(k) ? "Ouverte : les joueurs peuvent payer" : !pubOk(k) ? "Restera cachée tant que Paleta Pro Series l'est" : c.on ? "Prête : s'ouvrira avec l'interrupteur général" : "Éteinte : inscription sans paiement", m.length && !c.on));
    if (!c.price) return act + form;
    h = act + (m.length ? form : "");
    if (!rl) h += '<p class="py-e"><b>Essai.</b> L\'étape n\'est pas ouverte : ce que tu notes ici sert à t\'entraîner et ne sera pas mélangé aux vrais règlements.</p>';
    h += '<div class="py-t"><div><span>Reçu</span><b>' + eur(s.got) + "</b></div><div><span>Reste à recevoir</span><b>" + eur(s.due) + "</b></div><div><span>" + (c.per === "equipe" ? "Équipes réglées" : "Joueurs réglés") + "</span><b>" + s.ok + " <small>sur " + s.n + "</small></b></div></div>";
    var cs = Object.keys(s.cash); if (cs.length) h += '<p class="ad-ft py-c">Dont espèces : ' + cs.map(function (x) { return esc(x) + " " + eur(s.cash[x]); }).join(", ") + ".</p>";
    if (!L.length) h += '<p class="ad-none">Aucun inscrit pour l\'instant. ' + (cp.o === "pps" ? "Ajoute-les dans Paleta Pro Series, Étapes." : "Les équipes apparaissent ici dès que leur inscription est validée.") + "</p>";
    h += grp("À vérifier", function (r) { return r.st === "verif"; }, "Regarde dans ton outil de paiement si l'argent est arrivé, puis valide.") + grp("À régler", function (r) { return r.st === "du"; });
    if (L.some(function (r) { return r.st === "du"; })) h += '<div class="py-g">' + wa("*", msgAll(cp), rl, "Message pour le groupe WhatsApp") + noteBox("*", msgAll(cp)) + "</div>";
    h += grp("Réglé", function (r) { return r.st === "ok" && r.inT; }) + grp("Réglé, mais plus inscrit", function (r) { return r.st === "ok" && !r.inT; }, "Un remboursement est peut-être à faire.") + grp("Remboursé", function (r) { return r.st === "remb"; });
    return h + (m.length ? "" : form) + (!rl && has ? X.sec("", '<button type="button" class="ad-row ad-lk ad-red" data-py="wipe">Effacer les essais de cette étape</button>') : "");
  }
  var SIM = ["Inscriptions ouvertes", "Demande envoyée", "Validée, à régler", "Page de paiement", "En vérification", "Réglée", "Remboursée"];
  function preview() {
    var C = comps(), cp = C.filter(function (c) { return c.k === sim.k; })[0] || C.filter(function (c) { return conf(c.k).price; })[0] || C[0]; if (!cp) return '<p class="ad-none">Aucune étape à venir.</p>';
    var c0 = conf(cp.k), c = { price: c0.price || 2500, per: c0.per || "joueur", until: c0.until || "", link: "#", who: who(cp.k) || "[qui encaisse]", refund: P.g.refund || "[conditions de remboursement]" }, n = sim.n, o = { name: cp.name, date: cp.date, mate: cp.o === "pps" ? "" : "ton partenaire", cfg: c, sim: 1, rec: { at: Date.now(), rat: Date.now(), amt: c.price } }, b;
    if (n === 0) b = '<div class="pyc s-cta"><span class="pyc-k">Inscriptions ouvertes</span><h2>' + esc(cp.name) + "</h2><p>" + esc(cp.date) + "</p>" + price(c) + '<button type="button" class="pyc-b" data-pya="next">' + (cp.o === "pps" ? "M'inscrire" : "Inscrire mon équipe") + "</button></div>";
    else if (n === 1) b = '<div class="pyc s-verif"><span class="pyc-k">Demande envoyée</span><h2>' + esc(cp.name) + "</h2><p>L'organisation valide ton inscription. Tu n'as encore rien à payer.</p></div>";
    else if (n === 3) b = '<div class="pyc s-fake"><span class="pyc-k">Exemple de page de paiement</span><h2>' + eur(c.price) + "</h2><p>Ici s'ouvrira la page de l'outil choisi (HelloAsso ou autre). Le joueur y paie par carte, sans que 30m FRANCE voie sa carte.</p>" + '<button type="button" class="pyc-b" data-pya="decl">Faire comme si c\'était payé</button></div>';
    else { o.st = n === 2 ? "du" : n === 4 ? "verif" : n === 5 ? "ok" : "remb"; b = card(o); }
    return '<div class="py-pv"><div class="py-pl"><section class="ad-sec"><h3>Étape montrée</h3><div class="ad-list"><div class="acc-b py-f"><label><span class="py-h">Étape</span><select data-pysim>' + C.map(function (x) { return '<option value="' + esc(x.k) + '"' + (x.k === cp.k ? " selected" : "") + ">" + (x.o === "ff" ? "Frontenis · " : "Paleta · ") + esc(x.name) + "</option>"; }).join("") + '</select></label></div></div>' + (c0.price ? "" : '<p class="ad-ft">Prix d\'exemple : 25 €. Le prix de cette étape n\'est pas encore choisi.</p>') + '</section><section class="ad-sec"><h3>Moment du parcours</h3><div class="ad-list">' + SIM.map(function (t, i) { return '<button type="button" class="ad-row' + (i === n ? " py-on" : "") + '" data-py="sim" data-v="' + i + '"' + (i === n ? ' aria-current="step"' : "") + '><span class="py-i">' + (i + 1) + '</span><span class="ad-tx"><b>' + t + "</b></span></button>"; }).join("") + '</div></section></div><div class="py-ph" aria-label="Aperçu du téléphone du joueur"><p>Mon espace</p>' + b + "</div></div>";
  }
  function html(pk, ctx) {
    X = ctx; css(); sub();
    if (!P || Date.now() - at > 60000) { if (!at || Date.now() - at > 60000) load(); }
    if (!P) return '<p class="ad-none">' + (err ? esc(err) + ' <button type="button" class="btn alt sm" data-py="retry">Réessayer</button>' : "Chargement…") + "</p>";
    if (!pk) return home();
    if (pk === "apercu") return preview();
    var cp = comp(pk); return cp ? stage(cp) : '<p class="ad-none">' + (tours.length ? "Cette étape n'existe plus." : "Chargement…") + "</p>";
  }
  function title(pk) { if (pk === "apercu") return "Voir comme un joueur"; var c = P && pk && comp(pk); return c ? c.name : ""; }
  function todo() { if (!P) return 0; var n = 0; comps().forEach(function (c) { if (real(c.k)) rows(c).forEach(function (r) { if (r.st === "verif") n++; }); }); return n; }

  /* ---------- actions ---------- */
  function pk() { return location.hash.replace(/^#parametres-paiements-?/, ""); }
  function cents(v) { v = String(v || "").replace(/[\s€]/g, "").replace(",", "."); return /^\d{1,3}(\.\d{1,2})?$/.test(v) ? Math.round(parseFloat(v) * 100) : 0; }
  function names(ks) { return ks.map(function (k) { var c = comp(k); return (c ? c.name : k) + ", " + eur(conf(k).price) + " " + perTx(conf(k)); }).join("\n"); }
  function pay(k, r, x) { /* par équipe : une ligne par joueur, le montant sur la première */
    var ops = {}, n = node(k); r.ids.forEach(function (i, j) { ops[n + "/" + k + "/" + F.escKey(i)] = x ? Object.assign({}, x, j ? { amt: 0, eq: true, sec: true } : r.ids[1] ? { eq: true, mate: r.ids[1] } : {}) : null; });
    return ops;
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("#setBody [data-py],#setBody [data-pya]"); if (!b || !X) return;
    var a = b.dataset.py, v = b.dataset.v, k = pk(), cp, r, x;
    if (b.dataset.pya) { sim.n = { next: 1, pay: 3, decl: 4, undo: 2 }[b.dataset.pya] || 0; X.draw(); return; }
    if (a === "retry") { at = 0; err = ""; X.draw(); return; }
    if (!P) return;
    if (a === "sim") { sim.n = +v; X.draw(); return; }
    if (a === "gen") {
      var on = !P.g.on, op = Object.keys(P.c).filter(function (q) { return conf(q).on && !miss(q).length && pubOk(q); });
      if (on && !confirm(op.length ? "Ouvrir le paiement aux joueurs pour :\n" + names(op) + " ?" : "Allumer l'outil ? Aucune étape n'est prête : les joueurs ne verront encore rien.")) return;
      if (!on && Object.keys(P.c).some(live) && !confirm("Tout couper ? Les joueurs ne verront plus rien à payer. Les règlements déjà notés sont gardés.")) return;
      save({ "g/on": on }); return;
    }
    if (a === "saveg") { x = D.g || {}; var ng = { on: !!P.g.on, who: (x.who != null ? x.who : P.g.who || "").trim(), refund: (x.refund != null ? x.refund : P.g.refund || "").trim() };
      if (!ng.who && Object.keys(P.c).some(function (q) { return live(q) && !conf(q).who; })) { X.toast("Des étapes sont ouvertes : indique qui encaisse."); return; }
      save({ g: ng }, function () { delete D.g; X.toast("Enregistré."); }); return; }
    cp = comp(k); if (!cp) return;
    if (a === "save") {
      x = D[k] || {}; var c = conf(k), g = function (f) { return String(x[f] != null ? x[f] : f === "price" ? (c.price ? c.price / 100 : "") : c[f] || "").trim(); }, pr = cents(g("price")), lk = g("link");
      if (!pr) { X.toast("Indique un prix, par exemple 25 ou 12,50."); return; }
      if (lk && !/^https:\/\/\S+\.\S+$/.test(lk)) { X.toast("Le lien doit commencer par https://"); return; }
      if (live(k) && (!lk || !(g("who") || P.g.who))) { X.toast("L'étape est ouverte : le lien et « qui encaisse » sont obligatoires."); return; }
      var o = { on: !!c.on, price: pr, per: cp.o === "pps" ? "joueur" : g("per") || "joueur", until: g("until") || null, link: lk || null, who: g("who") || null };
      var up = {}; up["c/" + k] = o; save(up, function () { delete D[k]; X.toast("Enregistré."); }); return;
    }
    if (a === "stage") {
      var s = !conf(k).on; if (s && P.g.on && pubOk(k) && !confirm("Ouvrir le paiement aux joueurs pour :\n" + names([k]) + " ?")) return;
      if (!s && live(k) && !confirm("Fermer le paiement de cette étape ? Les règlements déjà notés sont gardés.")) return;
      x = {}; x["c/" + k + "/on"] = s; save(x); return;
    }
    if (a === "wipe") { if (confirm("Effacer tous les essais de cette étape ?")) { x = {}; x["e/" + k] = null; save(x); } return; }
    if (a === "note") { note = note === v ? "" : v; X.draw(); return; }
    if (a === "open") { open = open === v ? "" : v; note = ""; arm = ""; X.draw(); return; }
    r = rows(cp).filter(function (q) { return q.key === v; })[0]; if (!r) return;
    if ((a === "remb" || a === "annul") && arm !== a + v) { arm = a + v; X.draw(); return; }
    arm = ""; var now = Date.now();
    if (a === "ligne") x = pay(k, r, { st: "ok", amt: conf(k).price, how: "ligne", at: now });
    else if (/^cash\d$/.test(a)) x = pay(k, r, { st: "ok", amt: conf(k).price, how: "cash", cash: WHO[+a.slice(4)], at: now });
    else if (a === "annul") x = pay(k, r, null);
    else if (a === "remb" || a === "rembno") { x = {}; r.ids.forEach(function (i) { var q = node(k) + "/" + k + "/" + F.escKey(i); x[q + "/st"] = a === "remb" ? "remb" : "ok"; x[q + "/rat"] = a === "remb" ? now : null; }); }
    else if (a === "nodecl") { x = {}; r.ids.forEach(function (i) { x["d/" + k + "/" + F.escKey(i)] = null; }); }
    if (x) { open = ""; note = ""; save(x); }
  });
  document.addEventListener("input", function (e) { var t = e.target, f = t.closest && t.closest("[data-pyform]"); if (!f || !t.dataset.pyf) return; var k = f.dataset.pyform; (D[k] = D[k] || {})[t.dataset.pyf] = t.value; });
  document.addEventListener("change", function (e) { if (e.target.matches && e.target.matches("[data-pysim]")) { sim.k = e.target.value; e.target.blur(); X.draw(); } });
  W.addEventListener("hashchange", function () { open = ""; arm = ""; note = ""; if (/^#parametres-paiements/.test(location.hash)) { if (P && Date.now() - at > 5000) load(); } else D = {}; });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && P && /^#parametres-paiements/.test(location.hash)) load(); });

  function css() {
    if (document.getElementById("pay-css")) return; var s = document.createElement("style"); s.id = "pay-css"; s.textContent = [
      /* carte du joueur */
      ".pyc{display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:22px;background:#152844;color:#fff;font:400 16px/1.45 Barlow,system-ui,sans-serif;text-align:left}",
      ".pyc.s-du{background:#FFEB7A;color:#0B1628}.pyc.s-cta{background:#0055A4}.pyc.s-fake{background:#fff;color:#0B1628}",
      ".pyc h2{margin:0!important;padding:0!important;border:0!important;font:italic 800 30px/1 'Barlow Condensed',Barlow,system-ui,sans-serif!important;text-transform:uppercase;letter-spacing:0!important;color:inherit!important}.pyc h2::after{content:none!important}",
      ".pyc p{margin:0!important;color:inherit!important;font-size:16px;line-height:1.45}.pyc-k{font-weight:700;font-size:15px}.pyc .pyc-s{font-size:14px}",
      ".pyc-p{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.pyc .pyc-p b{color:inherit!important;flex:none;font:italic 800 46px/1 'Barlow Condensed',Barlow,system-ui,sans-serif;font-variant-numeric:tabular-nums}.pyc-p span{flex:1 1 170px;font-size:15px;line-height:1.35}",
      ".pyc-b,.pyc-b2{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;padding:0 18px;border:0;border-radius:14px;font:700 17px/1.2 Barlow,system-ui,sans-serif;cursor:pointer;text-decoration:none!important;box-sizing:border-box;transition:transform .15s cubic-bezier(.23,1,.32,1)}.pyc-b:active,.pyc-b2:active{transform:scale(.97)}",
      ".pyc .pyc-b{background:#C8102E;color:#fff!important}.pyc.s-cta .pyc-b{background:#fff;color:#0B1628!important}.pyc-b2{background:rgba(255,255,255,.12);color:#fff}.pyc.s-du .pyc-b2{background:rgba(11,22,40,.1);color:#0B1628}",
      ".pyc-ok{display:flex;align-items:center;gap:14px}.pyc-ok i{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:#1E8E4E}.pyc-ok svg{width:26px;height:26px;fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.pyc-ok b{display:block;font-size:18px}.pyc .pyc-ok span{font-size:15px;color:#C9D5E8}",
      "#mj .pyc-l{margin:0;color:inherit;font-size:16px;line-height:1.4}#mj .pyc-l b{font-size:20px}",
      /* admin */
      "html.ffx #v-set .py-f{padding:16px}@media (min-width:700px){html.ffx #v-set .py-f .settings{grid-template-columns:1fr 1fr}.py-w{grid-column:1/-1}}.py-f .row{margin-top:16px}html.ffx #v-set .py-f label small{font-weight:400;font-size:13.5px;line-height:1.4}",
      ".py-s{flex:none;font-size:15px;color:var(--ad-mut)}.py-s.on{color:#5DD68A;font-weight:600}.py-s.w{color:#FFB340}.py-s.r{color:#7FBEFF}",
      ".ad-sw:disabled{opacity:.4;cursor:default}",
      ".py-e{margin:0 0 22px;padding:14px 16px;border-radius:14px;background:rgba(255,179,64,.14);color:#FFD9A0;font-size:15px;line-height:1.45}",
      ".py-t{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 30px}.py-t div{display:flex;flex-direction:column;justify-content:space-between;gap:8px;padding:15px 16px;border-radius:18px;background:var(--ad-c)}.py-t span{font-size:14px;line-height:1.25;color:var(--ad-mut)}.py-t b{font-weight:700;font-size:25px;line-height:1.1;font-variant-numeric:tabular-nums;white-space:nowrap}.py-t small{font-weight:400;font-size:14px;color:var(--ad-mut)}html.ffx #v-set p.py-c{margin:-18px 16px 28px}",
      ".py-r{position:relative}.py-r+.py-r::before{content:'';position:absolute;z-index:1;top:0;right:0;left:38px;height:1px;background:var(--ad-sep)}.py-r .ad-ch{transition:transform .2s cubic-bezier(.23,1,.32,1)}.py-r.op .ad-ch{transform:rotate(90deg)}",
      ".py-d{flex:none;width:10px;height:10px;border-radius:50%;background:#8A93A6}.py-d.ok{background:#30D158}.py-d.verif{background:#FFB340}.py-d.du{background:none;box-shadow:inset 0 0 0 2px #8A93A6}",
      ".py-a{display:flex;flex-wrap:wrap;gap:8px;padding:6px 16px 16px 38px}.py-a small{flex:1 0 100%;font-size:13.5px;line-height:1.4;color:var(--ad-mut)}html.ffx #v-set .py-a .btn{min-height:44px}",
      ".py-n{flex:1 0 100%;margin:6px 0 0;padding:14px;border-radius:12px;background:rgba(48,177,91,.16);color:#E3F6EA;font-size:15px;line-height:1.45;overflow-wrap:anywhere}.py-n b{display:block;margin-bottom:6px;font-weight:600}.py-g{margin:-14px 0 30px}",
      ".py-pv{display:grid;gap:26px}.py-h{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.py-i{flex:none;width:24px;text-align:center;color:var(--ad-mut);font-variant-numeric:tabular-nums}html.ffx #v-set .py-on{background:rgba(90,169,255,.18)}.py-on .py-i{color:#fff;font-weight:600}",
      ".py-ph{box-sizing:border-box;align-self:start;width:100%;max-width:390px;min-height:430px;margin:0 auto;padding:22px 16px;border-radius:34px;background:#0B1628;box-shadow:0 0 0 1px rgba(255,255,255,.16)}.py-ph>p{margin:0 4px 16px;font-weight:600;font-size:17px;color:#fff}",
      "@media (min-width:900px){html.ffx #v-set #adBar a.py-bk{display:inline-flex}}",
      "@media (min-width:1100px){.py-pv{grid-template-columns:minmax(0,1fr) 390px;gap:34px}}",
      "@media (max-width:899px){.py-ph{order:-1}.py-t{gap:8px}.py-t div{padding:13px 12px}.py-t b{font-size:21px}.py-t span{font-size:13px}}",
      "@media (prefers-reduced-motion:reduce){.pyc-b,.pyc-b2,.py-r .ad-ch{transition:none}}"
    ].join("\n"); document.head.appendChild(s);
  }
  W.M30PAY = { card: card, price: price, stOf: stOf, css: css, html: html, title: title, todo: todo, prep: function (ctx) { X = ctx; if (!P && !at) { sub(); load(); } } };
  try { W.dispatchEvent(new Event("m30-pay")); } catch (e) {}
})(window);
