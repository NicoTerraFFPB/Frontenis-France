/* =====================================================================
   30m FRANCE · Durée des échanges
   Page #echanges (rubrique Stats), bloc des fiches joueurs, du Club 30 et du mode duel.
   Visiteur : lit pub/ech, une copie avec les seuls points comptés, écrite par la session de l'admin (publier()) :
     pub/ech/<AAAA-MM-JJ>   = { lab, comp, tid, jour, t0 : 1er point (ms), n:{ <partie> : points filmés }, p:{ <partie> : "manche.n°.secondes depuis t0.durée.a|b,…" } }
   Admin : données complètes, onglets « À contrôler » et « Caler les vidéos », import.
   Données privées, jamais dans le dépôt public :
     priv/ech/<AAAA-MM-JJ>  = { lab, comp:"nat"|"natb"|"open", tid : étape et jour : "Samedi"|"Dimanche" (Open), pts:{ <clip> : {
         m : id de la partie, s : manche, k : n° du point, t : début (ms), d : durée (s), fn : nom du fichier s'il diffère, v : 1 si déjà vérifié au découpage,
         w : "a"|"b" (équipe qui marque, "" si inconnue : étape sans table de marque), f : ""|"e" (début estimé)|"r" (balle remise),
         g : plus long silence entre deux impacts (s), ga : où (s), mg : marge au début du clip (s) } } }
     priv/echctl/<clip>     = { v : "ok" | "debut" | "non", x : secondes à retirer au début }
   Import : bouton « Importer un découpage » (fichier 30m-echanges-v1).
   Règle : un point avec f, ou un silence de plus de ARRET s, ne compte qu'après contrôle.
   ===================================================================== */
(function (W) {
  "use strict";
  var F = W.M30FB; if (!F || W.ECH) return;
  var ARRET = 5, LONG = 60;
  var ADM = false, DAYS = null, CTL = {}, nat = null, tours = {}, players = {}, comp = "", err = "", files = {}, V = "bilan", M = "", J = "", cur = "", curF = "", filt = "todo", day = "";
  var COMPS = [["", "Toutes"], ["open", "Circuit Open"], ["nat", "National A"], ["natb", "National B"]];
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function dur(s) { s = Math.round(s); return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + ("0" + s % 60).slice(-2); }
  function avg(l) { return l.length ? l.reduce(function (a, x) { return a + x.d; }, 0) / l.length : 0; }
  function best(l) { return l.reduce(function (a, x) { return !a || x.d > a.d ? x : a; }, null); }
  function pc(a, b) { return b ? Math.round(100 * a / b) + " %" : "–"; }
  function nv(s, n) { return n + " " + s + (n > 1 ? "s" : ""); }
  function hms(ms) { var p = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(ms)).split(":"); return p[0] * 3600 + p[1] * 60 + +p[2]; }
  function sec(s) { var p = String(s || "").trim().split(":").map(Number); if (!p.length || p.some(isNaN)) return NaN; return p.reduce(function (a, x) { return a * 60 + x; }, 0); }
  function clock(s) { s = Math.max(0, Math.round(s)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (x) { return ("0" + x).slice(-2); }).join(":"); }

  /* ---------- équipes et vidéos (base publique) ---------- */
  function arr(x) { return Array.isArray(x) ? x : []; }
  /* id d'une partie dans la page : celui du National A, ou « étape:clé » pour le Circuit Open (les clés se répètent d'une étape à l'autre) */
  function isO(id) { return id.indexOf(":") > 0; }
  function matchOf(id) { var o = null; arr(nat && nat.days).forEach(function (d, i) { arr(d && d.ms).forEach(function (m) { if (m && m.id === id) o = { m: m, di: i }; }); }); return o; }
  function low(n) { return String(n || "").toLowerCase().replace(/(^|[\s'-])(\S)/g, function (a, b, c) { return b + c.toUpperCase(); }); }
  function pn(id) { var p = players[id] || {}; return ((p.first || "") + " " + (p.last || "")).trim() || p.name || "?"; }
  /* « NOM Prénom » : listes rangées par nom de famille */
  function nf(id) { var p = players[id] || {}; return p.last ? (p.last + " " + (p.first || "")).trim() : pn(id); }
  function teamO(id, k) {
    var i = id.indexOf(":"), t = tours[id.slice(0, i)] || {}, key = id.slice(i + 1), a = /^P\d+__(.+)__(.+)$/.exec(key), e = a && t.teams && t.teams[a[k === "a" ? 1 : 2]];
    if (!e) return { id: "", s: "?", n: "?", p: ["", ""], pid: [] };
    var q = [e.p1, e.p2]; return { id: "o:" + q.slice().sort().join("+"), s: q.map(function (x) { return low((players[x] || {}).last || pn(x)); }).join(" / "), n: "", p: q.map(pn), pid: q };
  }
  function short(n) { var last = /(\d+)\s*$/.exec(n || ""), c = /Tarbais/i.test(n) ? "Tarbes" : /Briviste/i.test(n) ? "Brive" : /Biarritz/i.test(n) ? "Biarritz" : String(n || "?").replace(/\s*\d+\s*$/, "");
    if (!last) return c;
    var same = Object.keys(nat.teams || {}).filter(function (k) { return String(nat.teams[k].name || "").replace(/\s*\d+\s*$/, "") === String(n).replace(/\s*\d+\s*$/, ""); }).length;
    return same > 1 ? c + " " + last[1] : c; }
  function pidOf(t, i) { if (t["pid" + i]) return t["pid" + i]; var n = String(t["p" + i] || "").toLowerCase(); return Object.keys(players).filter(function (x) { return pn(x).toLowerCase() === n; })[0] || ""; }
  function team(id, k) { if (isO(id)) return teamO(id, k); var o = matchOf(id), t = o && nat.teams[o.m[k]]; return t ? { id: o.m[k], s: short(t.name), n: t.name, p: [t.p1, t.p2], pid: [pidOf(t, 1), pidOf(t, 2)] } : { id: "", s: "?", n: "?", p: ["", ""], pid: [] }; }
  /* vidéo du jour qui contient ce moment : la dernière lancée avant lui */
  function vids(di) { var v = nat && nat.vd && nat.vd["d" + di]; if (!v) return []; return arr(v.pv).map(function (x, i) { return { u: x.u, s: x.s, p: "pv/" + i }; }).concat([{ u: v.u, s: v.s, p: "" }]).filter(function (x) { return x.u && x.s; }).sort(function (a, b) { return sec(a.s) - sec(b.s); }); }
  function vidOf(x) {
    var h = hms(x.t), r = null, D = DAYS[x.day] || {}, o, v;
    if (x.comp === "open") { v = ((tours[D.tid] || {}).vd || {})[D.jour]; return v && v.u && v.s ? { v: v, key: D.tid + D.jour, path: "pub/tournaments/" + D.tid + "/vd/" + D.jour + "/s", t: h - sec(v.s) } : null; }
    o = matchOf(x.m); if (!o) return null; vids(o.di).forEach(function (q) { if (sec(q.s) <= h) r = q; });
    return r ? { v: r, key: "n" + o.di + r.p, path: "pub/nat/a/vd/d" + o.di + "/" + (r.p ? "pv/i" + r.p.slice(3) + "/s" : "s"), set: function (hv) { var w = nat.vd["d" + o.di]; if (r.p) w.pv[+r.p.slice(3)].s = hv; else w.s = hv; }, t: h - sec(r.s) } : null;
  }
  /* 2e vidéo du 19 déc. : heure de lancement connue comme fausse ; pas de lien pour les visiteurs tant qu'elle n'est pas recalée */
  function faux(v) { return /mcq6op3Gcmk/.test(v.u) && v.s === "14:24:07"; }
  function yt(x, lab, cls) { var r = vidOf(x); if (!r || (!ADM && faux(r.v))) return ""; var id = (/(?:live\/|v=|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(r.v.u) || [])[1]; if (!id) return ""; return '<a class="ech-yt' + (cls || "") + '" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=' + id + "&t=" + Math.max(0, r.t - 4) + 's">▶ ' + esc(lab || "Revoir l'échange") + "</a>"; }

  /* ---------- points, contrôle ---------- */
  function flags(p) { var a = []; if (p.f === "e") a.push("début estimé"); if (p.f === "r") a.push("balle remise"); if (p.g > ARRET) a.push(p.ga - p.g < 2 ? "départ trop tôt ? (rien pendant " + Math.round(p.g) + " s)" : "arrêt possible vers " + dur(Math.max(0, p.ga - p.g))); return a; }
  function pts(all) {
    var out = [];
    Object.keys(DAYS || {}).sort().forEach(function (d) { var D = DAYS[d], C = D.comp || "nat"; if (all !== "vid" && aside(d) && (all || comp !== "open")) return; if (!all && ((comp && C !== comp) || (day && (C === "open" ? D.tid : d) !== day))) return; var P = D.pts || {}; Object.keys(P).forEach(function (c) {
      var p = P[c], k = CTL[c], x = { c: c, day: d, comp: C, fn: p.fn || c, ver: !!p.v, m: C === "open" ? D.tid + ":" + p.m : p.m, s: p.s, k: p.k, t: p.t, d: p.d, d0: p.d, w: p.w || "", mg: p.mg == null ? 3 : p.mg, why: flags(p), ctl: k ? k.v : "" };
      if (k && k.v === "debut") { x.d = Math.max(1, p.d - (+k.x || 0)); x.t = p.t + (+k.x || 0) * 1000; }
      x.ok = k ? k.v !== "non" : !x.why.length;
      out.push(x); }); });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  /* étape sans table de marque : montrée sous Open, mais hors TCC, fiches joueurs et contrôle tant que l'admin ne la compte pas (priv/ech/<jour>/on) */
  function aside(d) { var D = DAYS[d] || {}, P = D.pts || {}; return D.comp === "open" && !D.on && !Object.keys(P).some(function (c) { return P[c].w; }); }
  /* pourquoi un point n'est pas compté, en clair */
  function motif(x) {
    var o = [], p = DAYS[x.day].pts[x.c];
    if (p.f === "e") o.push(x.mg === 0 ? "Début coupé : la vidéo démarre alors que le point est déjà commencé. Sa durée réelle est inconnue." : "Début estimé : le bruit ne s'est pas arrêté après le point d'avant, donc le service n'a pas été repéré. Le départ a été placé 6 secondes après le point précédent ; le vrai service est sans doute un peu plus tard.");
    if (p.f === "r") o.push("Balle remise : la table de marque l'a signalée avant ou pendant ce point. Le clip contient peut-être deux échanges, et seul le dernier compte.");
    if (p.g > ARRET) o.push(p.ga - p.g < 2 ? "Départ trop tôt : on n'entend aucune frappe pendant les " + Math.round(p.g) + " premières secondes." : "Arrêt possible : on n'entend aucune frappe pendant " + Math.round(p.g) + " s, à partir de " + dur(Math.max(0, p.ga - p.g)) + ".");
    return o;
  }
  /* copie publique : points comptés seulement, sans alertes ni contrôles */
  function pubSet() {
    var o = {}; good(true).forEach(function (x) { var D = DAYS[x.day], e = o[x.day], m = D.comp === "open" ? x.m.slice(x.m.indexOf(":") + 1) : x.m;
      if (!e) { e = o[x.day] = { lab: D.lab || x.day, comp: x.comp, t0: x.t, n: {}, p: {} }; if (D.tid) e.tid = D.tid; if (D.jour) e.jour = D.jour; Object.keys(D.pts).forEach(function (c) { var q = D.pts[c].m; e.n[q] = (e.n[q] || 0) + 1; }); }
      e.p[m] = (e.p[m] ? e.p[m] + "," : "") + [x.s, x.k, Math.round((x.t - e.t0) / 1000), x.d, x.w].join("."); }); return o;
  }
  function pubLire(o) { var D = {}; Object.keys(o || {}).forEach(function (d) { var e = o[d], P = {}; Object.keys(e.p || {}).forEach(function (m) { String(e.p[m]).split(",").forEach(function (q) { var a = q.split("."); P[m + "_" + a[1]] = { m: m, s: +a[0], k: +a[1], t: e.t0 + a[2] * 1000, d: +a[3], w: a[4] || "", f: "", g: 0 }; }); }); D[d] = { lab: e.lab, comp: e.comp, tid: e.tid, jour: e.jour, on: true, n: e.n || {}, pts: P }; }); return D; }
  function tri(v) { return v && typeof v === "object" ? "{" + Object.keys(v).sort().map(function (k) { return k + ":" + tri(v[k]); }).join() + "}" : String(v); }
  var pt = 0;
  function publier() { if (!ADM) return; clearTimeout(pt); pt = setTimeout(function () { if (!DAYS || !Object.keys(DAYS).length) return; var o = pubSet();
    F.readPath("pub/ech").then(function (v) { if (tri(F.dec(v) || {}) !== tri(o)) return F.rest("PUT", "pub/ech", F.enc(o)); }).catch(function (e) { if (W.console) console.error(e); toast("Stats des visiteurs pas mises à jour : " + e.message); }); }, 1200); }
  /* points filmés (visiteur : compte publié) */
  function filmes(l) { if (ADM) return pts().filter(function (x) { return !l || x.m === l; }).length; var n = 0; Object.keys(DAYS).forEach(function (d) { var D = DAYS[d]; if ((comp && D.comp !== comp) || (day && (D.comp === "open" ? D.tid : d) !== day)) return; Object.keys(D.n).forEach(function (m) { if (!l || l === (D.comp === "open" ? D.tid + ":" + m : m)) n += D.n[m]; }); }); return n; }
  function good(all) { return pts(all).filter(function (x) { return x.ok; }); }
  /* points non comptés, pas encore contrôlés ; k : "todo" = plus d'1 min, "court" = moins, rien = tous */
  function todo(k) { return pts(true).filter(function (x) { return (!k || (k === "court") === (x.d0 < LONG)) && x.why.length && !x.ctl && !x.ver; }).sort(function (a, b) { return b.d0 - a.d0; }); }
  var CAT = [["Moins de 10 s", 0, 10], ["10 à 30 s", 10, 30], ["30 s à 1 min", 30, 60], ["Plus d'1 min", 60, 1e9]];
  function inC(l, c) { return l.filter(function (x) { return x.d >= c[1] && x.d < c[2]; }); }
  function tile(b, s) { return '<div class="ech-c"><b>' + b + "</b><span>" + s + "</span></div>"; }
  function badge(x) { return ADM && x.d >= LONG && (x.ctl || x.ver) ? '<span class="ech-b ok">Contrôlé</span>' : ""; }
  function won(l) { return l.filter(function (x) { return x.w; }); }
  function tcc(x) { return comp ? "" : (x.comp === "open" ? "Open · " : x.comp === "natb" ? "National B · " : "National A · "); }
  function ptx(x) { return x.w ? ", point " + team(x.m, x.w).s : ""; }
  function mids(l) { var o = []; l.forEach(function (x) { if (o.indexOf(x.m) < 0) o.push(x.m); }); return o; }
  function note(l) { var n = filmes(l), g = good().filter(function (x) { return !l || x.m === l; }).length; return '<p class="ech-n">Calculé sur ' + g + " échanges sur les " + n + " filmés." + (n > g ? " " + (n - g) + (ADM ? " écartés : début estimé, balle remise ou arrêt possible." : " écartés, car leur début n'est pas assez net sur la vidéo.") : "") + "</p>"; }

  /* ---------- vues ---------- */
  function vBilan() {
    var l = good(); if (!l.length) return vide();
    var top = l.slice().sort(function (a, b) { return b.d - a.d; }).slice(0, 5), T = {}, NC = { open: "Circuit Open", nat: "National A", natb: "National B" }, parC = !comp && l.some(function (x) { return x.comp !== l[0].comp; });
    /* toutes compétitions confondues : par compétition ; sinon par équipe */
    l.forEach(function (x) { if (parC) (T[NC[x.comp]] = T[NC[x.comp]] || []).push(x); else ["a", "b"].forEach(function (k) { var t = team(x.m, k).s; (T[t] = T[t] || []).push(x); }); });
    var R = Object.keys(T).map(function (n) { return [n, avg(T[n])]; }).sort(function (a, b) { return b[1] - a[1]; });
    return '<div class="ech-g">' + tile(dur(avg(l)), "durée moyenne") + tile(pc(inC(l, CAT[0]).length, l.length), "des points en moins de 10 s") + tile(pc(inC(l, CAT[3]).length, l.length), "des points après 1 min") + "</div>" +
      '<div class="ech-c"><h3>Les 5 échanges les plus longs</h3>' + top.map(function (x, i) { return '<div class="ech-t"><span class="n">' + (i + 1) + "</span><div><b>" + dur(x.d) + "</b> " + badge(x) + "<small>" + esc(tcc(x) + team(x.m, "a").s + " – " + team(x.m, "b").s + ptx(x)) + "</small></div>" + yt(x, "Revoir") + "</div>"; }).join("") + "</div>" +
      '<div class="ech-c ech-wide"><h3>Durée moyenne par ' + (parC ? "compétition" : "équipe") + "</h3>" + R.map(function (r) { return '<div class="ech-r"><span>' + esc(r[0]) + '</span><div class="ech-bar"><i style="width:' + 100 * r[1] / R[0][1] + '%;background:#4C8DFF"></i></div><b>' + dur(r[1]) + "</b></div>"; }).join("") + "</div>" + note();
  }
  function film(l, id) {
    var W0 = 900, h = 230, gap = 26, ns = {}, s = 0, x = 44, o = ""; l.forEach(function (q) { ns[q.s] = 1; });
    var bw = (W0 - 44 - gap * (Object.keys(ns).length - 1)) / l.length, top = Math.max.apply(null, [60].concat(l.map(function (q) { return q.d; }))), Y = function (v) { return h - 20 - v / top * (h - 45); }, b = best(l.filter(function (q) { return q.ok; }));
    for (var v = 0; v <= top; v += 60) o += '<line x1="44" x2="' + W0 + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="rgba(255,255,255,.16)"/><text x="38" y="' + (Y(v) + 4) + '" text-anchor="end" fill="#A9B8D0" font-size="13">' + (v ? v / 60 + " min" : "0") + "</text>";
    l.forEach(function (q) {
      if (q.s !== s) { if (s) x += gap; s = q.s; o += '<text x="' + x + '" y="' + (h - 3) + '" fill="#A9B8D0" font-size="13">Manche ' + s + "</text>"; }
      o += '<rect x="' + (x + 1) + '" y="' + Y(q.d) + '" width="' + Math.max(1, bw - 2) + '" height="' + (Y(0) - Y(q.d)) + '" rx="2" fill="' + (q.w === "a" ? "#4C8DFF" : q.w ? "#FF5A66" : "#B9C6DA") + '" opacity="' + (q.ok ? 1 : .35) + '"><title>' + esc(dur(q.d) + ptx(q) + (q.ok ? "" : " (non compté)")) + "</title></rect>";
      if (q === b) o += '<text x="' + Math.min(W0 - 34, Math.max(76, x + bw / 2)) + '" y="' + (Y(q.d) - 7) + '" text-anchor="middle" fill="#FFEB7A" font-weight="700" font-size="15">' + dur(q.d) + "</text>";
      x += bw;
    });
    return '<div class="ech-film" tabindex="0" aria-label="Durée de chaque échange, dans l\'ordre de la partie"><svg viewBox="0 0 ' + W0 + " " + h + '" role="img" aria-label="Durée de chaque échange">' + o + "</svg></div>";
  }
  function vPartie() {
    var all = pts(), ids = mids(all); if (!ids.length) return vide(); if (ids.indexOf(M) < 0) { var b0 = best(good()); M = b0 ? b0.m : ids[0]; }
    var l = all.filter(function (x) { return x.m === M; }), g = l.filter(function (x) { return x.ok; }), b = best(g), A = team(M, "a"), B = team(M, "b"), O = isO(M), r = (O ? ((tours[M.split(":")[0]] || {}).m || {})[M.slice(M.indexOf(":") + 1)] : (nat.res || {})[M]) || {}, W1 = won(g), n1 = inC(g, CAT[3]).length;
    var sets = [1, 2, 3].filter(function (i) { return r["a" + i] != null && r["a" + i] !== ""; }).map(function (i) { return esc(r["a" + i] + "-" + r["b" + i]); }).join("<br>") || (r.a != null ? esc(r.a + "-" + r.b) : "");
    return '<select data-ech-m aria-label="Partie">' + ids.map(function (i) { return '<option value="' + esc(i) + '"' + (i === M ? " selected" : "") + ">" + esc((comp ? "" : isO(i) ? "Open · " : "National A · ") + team(i, "a").s + " – " + team(i, "b").s) + "</option>"; }).join("") + "</select>" +
      '<div class="ech-c ech-sc"><div><b><i class="ech-k a"></i>' + esc(A.s) + "</b><small>" + A.p.map(esc).join("<br>") + '</small></div><div class="ech-sets">' + sets + '</div><div><b><i class="ech-k b"></i>' + esc(B.s) + "</b><small>" + B.p.map(esc).join("<br>") + "</small></div></div>" +
      '<div class="ech-g">' + tile(dur(avg(g)), "durée moyenne") + tile(b ? dur(b.d) : "–", "échange le plus long") + tile(n1, "échange" + (n1 > 1 ? "s" : "") + " de plus d'1 min") + "</div>" +
      '<div class="ech-c"><h3>Le film de la partie</h3>' + film(l, M) + (!W1.length ? '<div class="ech-lg"><span>Pas de table de marque à cette étape : on ne sait pas qui a gagné chaque point.' + (ADM ? " Pâle : non compté" : "") + "</span></div>" : '<div class="ech-lg"><span><i class="ech-k a"></i>Point ' + esc(A.s) + '</span><span><i class="ech-k b"></i>Point ' + esc(B.s) + "</span>" + (ADM ? "<span>Pâle : non compté</span>" : "") + "</div>") + (b ? yt(b, "Revoir l'échange de " + dur(b.d)) : "") + "</div>" +
      (W1.length ? '<div class="ech-c"><h3>Qui gagne selon la durée</h3>' + CAT.map(function (c) { var z = inC(W1, c), a = z.filter(function (x) { return x.w === "a"; }).length, d = z.length - a; return '<div class="ech-r"><span>' + c[0] + '</span><div class="ech-bar">' + (a ? '<i style="flex:' + a + ';background:#4C8DFF"></i>' : "") + (d ? '<i style="flex:' + d + ';background:#FF5A66"></i>' : "") + "</div><b>" + a + " – " + d + "</b></div>"; }).join("") + "</div>" : repart(g)) + note(M);
  }
  function repart(g) { return '<div class="ech-c"><h3>Répartition des échanges</h3>' + CAT.map(function (c) { var n = inC(g, c).length; return '<div class="ech-r"><span>' + c[0] + '</span><div class="ech-bar"><i style="width:' + (g.length ? 100 * n / g.length : 0) + '%;background:#4C8DFF"></i></div><b>' + n + "</b></div>"; }).join("") + "</div>"; }
  function vide() { return '<div class="ech-c"><p class="ech-n" style="margin:0">' + (comp === "natb" ? "Pas encore de chiffres pour le National B." : comp === "open" ? day ? "Pas encore de chiffres pour cette étape." : "Pas encore de chiffres pour le Circuit Open." : "Aucun échange.") + "</p></div>"; }
  /* tous les échanges d'un joueur, quelle que soit la paire ; g : gagné, null si inconnu */
  function deJ(pid, src) { var l = []; src.forEach(function (x) { ["a", "b"].forEach(function (k) { var t = team(x.m, k); if (pid && t.pid.indexOf(pid) >= 0) l.push({ d: x.d, x: x, m: x.m, comp: x.comp, w: x.w, g: x.w ? x.w === k : null, t: t, mate: t.p[1 - t.pid.indexOf(pid)], adv: team(x.m, k === "a" ? "b" : "a").s }); }); }); return l; }
  function gg(z) { return z.filter(function (x) { return x.g; }).length; }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }
  function vJoueur() {
    var g = good(), N = {}; mids(pts()).forEach(function (id) { ["a", "b"].forEach(function (k) { team(id, k).pid.forEach(function (q) { if (q) N[q] = pn(q); }); }); });
    var ids = Object.keys(N).sort(function (a, b) { return nf(a).localeCompare(nf(b), "fr"); }); if (!ids.length) return vide(); if (!N[J]) J = ids[0];
    var l = deJ(J, g), k = won(l), b = best(l), df = avg(l) - avg(g), P = players[J] || {}, sh = inC(k, CAT[0]), lo = inC(k, CAT[3]), nat1 = l.length > k.length && k.length;
    return '<select data-ech-j aria-label="Joueur">' + ids.map(function (n) { return '<option value="' + esc(n) + '"' + (n === J ? " selected" : "") + ">" + esc(nf(n)) + "</option>"; }).join("") + "</select>" +
      '<div class="ech-pl">' + (P.photo ? '<img alt="" src="' + esc(P.photo) + '">' : '<span class="i">' + esc(N[J].charAt(0)) + "</span>") + '<div><b class="ech-nm">' + esc(N[J]) + "</b><small>avec " + esc(uniq(l.map(function (x) { return x.mate; })).join(", ")) + "</small></div></div>" +
      '<div class="ech-g">' + tile(l.length ? dur(avg(l)) : "–", "par échange, " + (Math.abs(df) < 1 ? "comme la moyenne" : Math.abs(Math.round(df)) + " s de " + (df > 0 ? "plus" : "moins") + " que la moyenne")) + (k.length ? tile(pc(gg(sh), sh.length), "de points gagnés en moins de 10 s") + tile(pc(gg(lo), lo.length), "de points gagnés après 1 min") : tile(inC(l, CAT[0]).length, "échanges de moins de 10 s") + tile(inC(l, CAT[3]).length, "échanges de plus d'1 min")) + "</div>" +
      (k.length ? '<div class="ech-c"><h3>Points gagnés selon la durée</h3>' + barsJ(k) + (nat1 ? '<p class="ech-n" style="margin:10px 0 0">National A seulement : à l\'étape 1 de l\'Open, on ne sait pas qui a gagné chaque point.</p>' : "") + "</div>" : repart(l)) +
      (b ? '<div class="ech-c"><h3>Son plus long échange</h3><b class="ech-big">' + dur(b.d) + "</b> " + badge(b.x) + "<small>" + esc(tcc(b.x)) + (b.g == null ? "" : b.g ? "gagné " : "perdu ") + "contre " + esc(b.adv) + "</small>" + yt(b.x) + "</div>" : "") + '<p class="ech-n">Stats de la paire, sur ' + nv("échange", l.length) + ".</p>";
  }
  function barsJ(k) { return CAT.map(function (c) { var z = inC(k, c); return '<div class="ech-r"><span>' + c[0] + '</span><div class="ech-bar"><i style="width:' + (z.length ? 100 * gg(z) / z.length : 0) + '%;background:#36C275"></i></div><b>' + gg(z) + " sur " + z.length + "</b></div>"; }).join(""); }
  function vCtl() {
    var T = todo("todo"), S = todo("court"), D = pts(true).filter(function (x) { return x.ctl || (x.ver && x.d0 >= LONG); }).sort(function (a, b) { return b.d0 - a.d0; }), L = filt === "todo" ? T : filt === "court" ? S : D, R = [["e", "début estimé"], ["r", "balle remise"], ["g", "arrêt ou départ trop tôt"]].map(function (r) { var n = L.filter(function (x) { var p = DAYS[x.day].pts[x.c]; return r[0] === "g" ? p.g > ARRET && !p.f : p.f === r[0]; }).length; return n ? n + " " + r[1] : ""; }).filter(Boolean).join(", "), nf = Object.keys(files).length;
    var c = L.filter(function (x) { return x.c === cur; })[0] || L[0]; cur = c ? c.c : ""; curF = c ? c.fn : "";
    var h = '<div class="ech-c"><h3>Points non comptés</h3><p class="ech-n">Ils ont une alerte : ils n\'entrent dans les stats que si tu les valides. Tous les autres comptent déjà.' + (filt !== "done" && R ? " Ici : " + R + "." : "") + '</p>' +
      '<div class="ech-row"><button type="button" class="ech-btn" data-ech-f="todo" aria-pressed="' + (filt === "todo") + '">Plus d\'1 min · ' + T.length + '</button><button type="button" class="ech-btn" data-ech-f="court" aria-pressed="' + (filt === "court") + '">Moins d\'1 min · ' + S.length + '</button><button type="button" class="ech-btn" data-ech-f="done" aria-pressed="' + (filt === "done") + '">Contrôlés · ' + D.length + "</button>" +
      '<label class="ech-btn">' + (nf ? nv("clip", nf) + " ouvert" + (nf > 1 ? "s" : "") : "Ouvrir le dossier des clips") + '<input type="file" data-ech-dir webkitdirectory multiple accept="video/mp4"></label></div></div>';
    if (!c) return h + '<p class="ech-n">' + (filt !== "done" ? "Plus aucune alerte à contrôler." : "Rien de contrôlé pour l'instant.") + "</p>";
    var f = files[c.fn + ".mp4"], A = team(c.m, "a").s, B = team(c.m, "b").s;
    h += '<div class="ech-ctl"><div class="ech-c"><b class="ech-big">' + dur(c.d0) + "</b><small>" + esc((c.comp === "open" ? "Open · " : "National A · ") + A + " – " + B + (c.comp === "open" ? "" : ", manche " + c.s) + ", point " + c.k + " de la partie" + (c.w ? ", gagné par " + team(c.m, c.w).s : "")) + "</small>" +
      (c.why.length ? motif(c).map(function (m) { var i = m.indexOf(" :"); return '<p class="ech-w ech-mo"><b>' + esc(m.slice(0, i)) + "</b>" + esc(m.slice(i)) + "</p>"; }).join("") : '<p class="ech-n">' + (c.ver ? "Déjà vérifié par toi au découpage." : "Aucun arrêt détecté au son.") + "</p>") +
      (f ? '<div data-ech-vid></div>' : '<div class="ech-nov">' + (nf ? "Clip " + esc(c.fn) + ".mp4 absent du dossier." : "Ouvre le dossier « clips » de ton PC pour voir la vidéo ici.") + "</div>") + yt(c, "Voir sur YouTube") +
      (c.ctl ? '<p class="ech-n">' + (c.ctl === "ok" ? "Validé : un seul échange." : c.ctl === "debut" ? "Début corrigé : " + dur(c.d) + " au lieu de " + dur(c.d0) + "." : "Écarté des stats.") + '</p><button type="button" class="ech-btn" data-ech-v="">Annuler ce contrôle</button>' :
        '<div class="ech-row"><button type="button" class="ech-btn go" data-ech-v="ok">OK, un seul échange</button>' + (f && c.fn === c.c ? '<button type="button" class="ech-btn" data-ech-v="debut">Le vrai début est ici</button>' : "") + '<button type="button" class="ech-btn" data-ech-v="non">Écarter ce point</button></div>' + (f && c.fn === c.c ? '<p class="ech-n">Si le jeu s\'arrête puis reprend, mets la vidéo sur pause au dernier service, puis « Le vrai début est ici ».</p>' : "")) + "</div>" +
      '<div class="ech-c ech-list">' + L.map(function (x) { return '<button type="button" data-ech-c="' + esc(x.c) + '"' + (x === c ? ' aria-current="true"' : "") + "><b>" + dur(x.d) + "</b><span>" + esc(team(x.m, "a").s + " – " + team(x.m, "b").s) + (x.why.length && !x.ctl ? "<em>" + esc(x.why[0]) + "</em>" : "") + "</span></button>"; }).join("") + "</div></div>";
    return h;
  }
  /* recalage d'une vidéo : l'heure de lancement publique (nat/a/vd) est corrigée, les replays et chapitres du site suivent */
  function vCale() {
    var seen = {}, h = ""; pts("vid").forEach(function (x) { var r = vidOf(x); if (!r) return; var k = r.key; if (!seen[k]) seen[k] = { r: r, l: [] }; seen[k].l.push(x); });
    Object.keys(seen).forEach(function (k) { var o = seen[k], x = best(o.l.filter(function (q) { return q.ok && (q.ctl === "ok" || q.d >= 40) && q.s === 1; })) || o.l[0], r = vidOf(x), T = [team(x.m, "a").s, team(x.m, "b").s];
      var sc = [0, 0]; o.l.forEach(function (q) { if (q.m === x.m && q.s === x.s && q.k < x.k) sc[q.w === "a" ? 0 : 1]++; });
      h += '<div class="ech-c"><h3>' + esc((DAYS[x.day].lab || x.day) + " · " + T[0] + " – " + T[1]) + '</h3><p class="ech-n">Vidéo lancée à ' + esc(r.v.s) + ". Repère : l'échange de " + dur(x.d) + (x.w ? ", manche " + x.s + ", quand le score filmé est " + sc.join("-") : ", " + x.k + "e échange de la partie") + ". Il devrait commencer à <b>" + clock(r.t) + "</b> sur YouTube.</p>" + yt(x, "Vérifier sur YouTube") +
        '<div class="ech-row"><label class="ech-lb">Il commence en fait à<input type="text" inputmode="numeric" placeholder="' + clock(r.t) + '" data-ech-ct="' + esc(x.c) + '"></label><button type="button" class="ech-btn" data-ech-cale="' + esc(x.c) + '">Recaler la vidéo</button></div></div>'; });
    return '<p class="ech-n">Si « Revoir » n\'ouvre pas le bon moment, donne ici l\'heure YouTube où l\'échange commence. Tous les liens de cette vidéo sont corrigés d\'un coup, les replays et les chapitres du site aussi.</p>' + h;
  }

  /* ---------- fiche joueur (#joueur-<id>), onglet Stats : mêmes chiffres, toutes journées ---------- */
  function fiche(pid, c30) {
    if (!DAYS || !nat) return ""; var g = good(true), l = deJ(pid, g); if (!l.length) return "";
    var k = won(l), df = avg(l) - avg(g), b = best(l), sh = inC(k, CAT[0]), lo = inC(k, CAT[3]), n = mids(l).length, o = l.filter(function (x) { return x.comp === "open"; }), a = l.filter(function (x) { return x.comp === "nat"; });
    var tl = function (v, t, m) { return '<div class="bl-tile"><b>' + v + "</b><span>" + t + "</span><small>" + m + "</small></div>"; }, both = o.length && a.length;
    return (c30 ? '<h3 class="c30-st">Durée des échanges</h3>' : '<div class="a2-sh"><div><span class="a2-k">' + (both ? "Toutes compétitions" : o.length ? "Circuit Open" : "National A") + '</span><h2 class="a2-h2 s">Durée des échanges</h2></div></div>') + '<div class="bl-g">' +
      tl(dur(avg(l)), "Durée moyenne", both ? "Open " + dur(avg(o)) + " · National A " + dur(avg(a)) : Math.abs(df) < 1 ? "comme la moyenne" : Math.abs(Math.round(df)) + " s de " + (df > 0 ? "plus" : "moins") + " que la moyenne") +
      (k.length ? tl(pc(gg(sh), sh.length), "Points gagnés en moins de 10 s", gg(sh) + " sur " + sh.length) + tl(pc(gg(lo), lo.length), "Points gagnés après 1 min", gg(lo) + " sur " + lo.length) : tl(inC(l, CAT[0]).length, "Échanges de moins de 10 s", "sur " + l.length) + tl(inC(l, CAT[3]).length, "Échanges de plus d'1 min", "sur " + l.length)) + "</div>" +
      '<div class="ech-c ech-fc">' + (k.length ? '<b class="ech-fh">Points gagnés selon la durée' + (both ? " (National A)" : "") + "</b>" + barsJ(k) : "") +
      '<div class="ech-r ech-fl"><span>Plus long échange</span><div><b>' + dur(b.d) + "</b> " + badge(b.x) + " " + (b.g == null ? "" : b.g ? "gagné " : "perdu ") + "contre " + esc(b.adv) + "</div>" + yt(b.x, "Revoir") + "</div></div>" +
      '<p class="' + (c30 ? "ffx-c30n" : "note") + '" style="margin-top:10px">Sur ' + nv("échange", l.length) + " de " + nv("partie", n) + " (stats de la paire). <a href=\"#echanges\" data-ech-go=\"" + esc(pid) + '">Voir la page Échanges</a></p>';
  }
  /* fiche du Club 30 : même bloc, à la fin de l'onglet Stats */
  function decoC30() {
    var m = /^#club30-joueur-(.+)$/.exec(location.hash || ""), p = m && document.querySelector('#v-c30 .ffx-c30p[data-t="stats"]'); if (!p || /^pps-/.test(m[1])) return;
    if (!asked) { asked = true; load(); return; }
    var id = decodeURIComponent(m[1]), h = ""; try { h = fiche(id, true); } catch (e) { if (W.console) console.error(e); }
    var o = p.querySelector(":scope > .ech-pf"); if (o && o._h === h) return; if (!h) { if (o) o.remove(); return; }
    if (!o) { o = document.createElement("div"); o.className = "ech-pf"; p.appendChild(o); } o._h = h; o.innerHTML = h;
  }
  function decoPf() {
    var m = /^#joueur-([A-Za-z0-9_-]+)$/.exec(location.hash || ""), main = document.querySelector("#pfBody .pf2-main"); if (!m || !main) return;
    if (!asked) { asked = true; load(); return; }
    var h = ""; try { h = fiche(m[1]); } catch (e) { if (W.console) console.error(e); }
    var o = main.querySelector(":scope > .ech-pf"); if (o && o._h === h) return; if (!h) { if (o) o.remove(); return; }
    if (!o) { o = document.createElement("section"); o.className = "a2-sec pf2-sec ech-pf"; o.dataset.ffxt = "stats"; var bl = main.querySelector(":scope > section > .bl-g"), ref = bl ? bl.parentNode : main.querySelector(":scope > .pf2-grid"); if (ref) main.insertBefore(o, ref.nextSibling); else main.appendChild(o); }
    o._h = h; o.innerHTML = h;
  }

  /* ---------- mode duel (#comparateur-<a>-<b>) : lignes d'échanges sous les stats, le meilleur en jaune ---------- */
  function duel(a, b) {
    if (!DAYS || !nat) return ""; var g = good(true), A = deJ(a, g), B = deJ(b, g); if (!A.length && !B.length) return "";
    var ka = won(A), kb = won(B), rows = [["Durée moyenne", A.length ? dur(avg(A)) : "–", B.length ? dur(avg(B)) : "–", A.length ? avg(A) : null, B.length ? avg(B) : null, false]];
    CAT.forEach(function (c, i) { var x = inC(ka, c), y = inC(kb, c), px = x.length ? 100 * gg(x) / x.length : null, py = y.length ? 100 * gg(y) / y.length : null; if (px == null && py == null) return;
      rows.push([["Gagnés, moins de 10 s", "Gagnés, 10 à 30 s", "Gagnés, 30 s à 1 min", "Gagnés, plus d'1 min"][i], pc(gg(x), x.length), pc(gg(y), y.length), px == null ? null : Math.round(px), py == null ? null : Math.round(py), true]); });
    var la = best(ka.filter(function (x) { return x.g; })), lb = best(kb.filter(function (x) { return x.g; })), mn = function (o) { return o ? Math.floor(o.d / 60) + ":" + ("0" + o.d % 60).slice(-2) : "–"; };
    if (la || lb) rows.push(["Plus long échange gagné", mn(la), mn(lb), la && la.d, lb && lb.d, true]);
    var bar = function (x, y) { return x == null || y == null || !(x > 0 || y > 0) ? 0 : Math.round(100 * x / Math.max(x, y)); };
    var same = A.length && B.length && A.length === B.length && A.every(function (x, i) { return x.x.c === B[i].x.c && x.g === B[i].g; });
    return '<span class="pl2-k">Durée des échanges</span>' + rows.map(function (r) { var bt = r[5] && r[3] != null && r[4] != null && r[3] !== r[4]; return '<div class="pl2-vr"><b class="v l' + (bt && r[3] > r[4] ? " best" : "") + '">' + r[1] + '</b><i class="l"><em style="width:' + bar(r[3], r[4]) + '%"></em></i><span>' + r[0] + '</span><i class="r"><em style="width:' + bar(r[4], r[3]) + '%"></em></i><b class="v r' + (bt && r[4] > r[3] ? " best" : "") + '">' + r[2] + "</b></div>"; }).join("") +
      '<p class="ech-n">' + (same ? "Ils jouent ensemble : ce sont les mêmes échanges." : "Part des points gagnés par leur paire selon la durée de l'échange.") + "</p>";
  }
  function decoDuel() {
    var m = /^#comparateur-([A-Za-z0-9_]+)-([A-Za-z0-9_]+)$/.exec(location.hash || ""), t = document.querySelector("#v-pl .pl2-vs > .pl2-vst:not(.ech-du)"); if (!m || !t) return;
    if (!asked) { asked = true; load(); return; }
    var h = ""; try { h = duel(m[1], m[2]); } catch (e) { if (W.console) console.error(e); }
    var o = t.parentNode.querySelector(":scope > .ech-du"); if (o && o._h === h) return; if (!h) { if (o) o.remove(); return; }
    if (!o) { o = document.createElement("div"); o.className = "pl2-vst ech-du"; t.parentNode.insertBefore(o, t.nextSibling); } o._h = h; o.innerHTML = h;
  }

  /* ---------- page ---------- */
  /* TCC, ou une compétition (logos fournis par l'appli dans M30L), puis l'étape ou la journée */
  function filtre(ds) {
    var L = W.M30L || {}, sub = [];
    if (comp === "open") sub = Object.keys(tours).map(function (k) { return [k, tours[k]]; }).filter(function (x) { return x[1] && x[1].stage; }).sort(function (a, b) { return a[1].stage - b[1].stage; }).map(function (x) { return [x[0], "Étape " + x[1].stage + (x[1].place ? " · " + x[1].place.split(" ")[0] : "")]; });
    else if (comp) sub = ds.filter(function (d) { return (DAYS[d].comp || "nat") === comp; }).map(function (d) { return [d, DAYS[d].lab || d]; });
    return '<div class="ech-cp" role="group" aria-label="Compétition">' + COMPS.map(function (c) { return '<button type="button" data-ech-cp="' + c[0] + '" aria-pressed="' + (c[0] === comp) + '" aria-label="' + (c[0] ? c[1] : "Toutes compétitions confondues") + '" title="' + (c[0] ? c[1] : "Toutes compétitions confondues") + '">' + (c[0] && L[c[0]] ? '<img alt="" src="' + L[c[0]] + '">' : "<b>" + c[1] + "</b>") + "</button>"; }).join("") + "</div>" +
      (sub.length ? '<div class="ech-row ech-days">' + [["", comp === "open" ? "Toutes les étapes" : "Toutes les journées"]].concat(sub).map(function (d) { return '<button type="button" class="ech-btn" data-ech-d="' + d[0] + '" aria-pressed="' + (d[0] === day) + '">' + esc(d[1]) + "</button>"; }).join("") + "</div>" : "") + cote();
  }
  function cote() {
    if (comp !== "open") return ""; return Object.keys(DAYS).filter(function (d) { var D = DAYS[d]; return D.comp === "open" && (!day || D.tid === day) && (aside(d) || D.on); }).map(function (d) { var D = DAYS[d], off = aside(d);
      return '<div class="ech-c ech-cote"><p class="ech-n">' + esc(D.lab) + " : " + (off ? "mise de côté. Elle ne compte ni dans « Toutes » ni dans les fiches joueurs (découpage sans table de marque, un peu moins sûr)." : "comptée dans « Toutes » et dans les fiches joueurs.") + '</p><button type="button" class="ech-btn" data-ech-on="' + d + '">' + (off ? "Compter cette étape" : "Mettre de côté") + "</button></div>"; }).join("");
  }
  function html() {
    if (err) return '<div class="ech-c"><h3>Données illisibles</h3><p class="ech-n">' + esc(err) + '</p><button type="button" class="ech-btn" data-ech-re>Réessayer</button></div>';
    if (!DAYS || !nat) return '<p class="ech-n">Chargement…</p>';
    var ds = Object.keys(DAYS).sort(), n = todo().length;
    var imp = '<label class="ech-btn">Importer un découpage<input type="file" data-ech-imp accept=".json,application/json"></label>';
    if (!ds.length && !ADM) return '<div class="ech-c"><p class="ech-n" style="margin:0">Les premiers chiffres arrivent bientôt.</p></div>';
    if (!ds.length) return '<div class="ech-c"><h3>Aucun découpage importé</h3><p class="ech-n">Importe le fichier « echanges » préparé après le découpage des vidéos.</p>' + imp + "</div>";
    var tabs = [["bilan", "Bilan"], ["partie", "Par partie"], ["joueur", "Par joueur"], ["ctl", "À contrôler" + (n ? " · " + n : "")], ["cale", "Caler les vidéos"]].slice(0, ADM ? 5 : 3);
    return '<div class="ech-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-ech-t="' + t[0] + '" aria-selected="' + (t[0] === V) + '">' + t[1] + "</button>"; }).join("") + "</div>" +
      (/^(bilan|partie|joueur)$/.test(V) ? filtre(ds) : "") +
      { bilan: vBilan, partie: vPartie, joueur: vJoueur, ctl: vCtl, cale: vCale }[V]() + (ADM ? '<div class="ech-foot"><span class="ech-adm">Les visiteurs voient Bilan, Par partie et Par joueur. « À contrôler », « Caler les vidéos » et l\'import sont pour toi seul.</span>' + imp + "</div>" : "");
  }
  var asked = false, lastH = "", url = "", vid = null;
  function draw(force) {
    decoPf(); decoC30(); decoDuel();
    var r = document.getElementById("ecRoot"); if (!r || r.dataset.k !== "echanges") return;
    if (!force && r.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
    var h; try { h = html(); } catch (e) { h = '<p class="ech-n">Affichage impossible : ' + esc(e.message) + "</p>"; if (W.console) console.error(e); }
    if (h === lastH && r._ech) return; lastH = h; r._ech = true;
    var tb = r.querySelector(".ech-tabs"), sl = tb ? tb.scrollLeft : 0, ls = r.querySelector(".ech-list"), st = ls ? ls.scrollTop : 0;
    r.innerHTML = h;
    tb = r.querySelector(".ech-tabs"); if (tb) tb.scrollLeft = sl; ls = r.querySelector(".ech-list"); if (ls) ls.scrollTop = st;
    /* le lecteur est gardé entre deux affichages : la lecture n'est pas coupée quand une donnée arrive */
    var host = r.querySelector("[data-ech-vid]"), f = files[curF + ".mp4"];
    if (host && f) { if (!vid || vid._c !== cur) { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); vid = document.createElement("video"); vid._c = cur; vid.controls = true; vid.playsInline = true; vid.src = url; vid.currentTime = 0; } host.appendChild(vid); }
    else if (vid) { vid.pause(); }
  }
  function toast(t) { var d = document.createElement("div"); d.className = "ech-toast"; d.setAttribute("role", "status"); d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3500); }
  function load() { err = ""; return F.isAdmin().then(function (a) { ADM = !!a; return ADM ? loadA() : visit(); }); }
  var vu = false;
  function visit() { if (vu) return; vu = true; F.db.collection("ech").onSnapshot(function (sn) { var o = {}; sn.docs.forEach(function (d) { o[d.id] = d.data(); }); DAYS = pubLire(o); draw(true); }, function (e) { err = e.message || "Pas de réponse de la base"; draw(true); }); }
  function loadA() { return Promise.all([F.readPath("priv/ech"), F.readPath("priv/echctl")]).then(function (r) { var o = F.dec(r[0]) || {}; DAYS = o; CTL = F.dec(r[1]) || {}; draw(true); publier(); }, function (e) { err = e.message || "Pas de réponse de la base"; draw(true); }); }
  function save(c, v) { var old = CTL[c]; if (v) CTL[c] = v; else delete CTL[c]; draw(true);
    return F.rest(v ? "PUT" : "DELETE", "priv/echctl/" + c, v || undefined).then(publier).catch(function (e) { if (old) CTL[c] = old; else delete CTL[c]; draw(true); toast("Pas enregistré : " + e.message); }); }

  document.addEventListener("click", function (e) {
    var go = e.target.closest && e.target.closest("[data-ech-go]"); if (go) { V = "joueur"; comp = day = ""; J = go.dataset.echGo; return; }
    var b = e.target.closest && e.target.closest("#ecRoot button"); if (!b) return; var d = b.dataset, L;
    if (d.echT) { V = d.echT; draw(true); } else if (d.echD != null) { day = d.echD; draw(true); } else if (d.echOn) {
      var on = !DAYS[d.echOn].on; DAYS[d.echOn].on = on; draw(true);
      F.rest("PUT", "priv/ech/" + d.echOn + "/on", on).then(publier).catch(function (e3) { DAYS[d.echOn].on = !on; draw(true); toast("Pas enregistré : " + e3.message); });
    } else if (d.echCp != null) { comp = d.echCp; day = ""; draw(true); } else if (d.echF) { filt = d.echF; cur = ""; draw(true); } else if (d.echC) { cur = d.echC; draw(true); } else if (d.echRe != null) { lastH = ""; load(); }
    else if (d.echV != null) {
      L = pts(true).filter(function (x) { return x.c === cur; })[0]; if (!L) return;
      var v = d.echV ? { v: d.echV, at: Date.now() } : null;
      if (d.echV === "debut") { var x = Math.round((vid ? vid.currentTime : 0) - L.mg); if (x < 1 || x >= L.d0) { toast("Mets d'abord la vidéo sur pause au vrai début de l'échange."); return; } v.x = x; }
      var T = filt !== "done" ? todo(filt) : [], i = T.map(function (x) { return x.c; }).indexOf(cur), nx = T[i + 1] || T[i - 1], c = cur; if (filt !== "done") cur = nx ? nx.c : ""; save(c, v);
    } else if (d.echCale) {
      var x2 = pts("vid").filter(function (q) { return q.c === d.echCale; })[0], r = x2 && vidOf(x2), inp = document.querySelector('[data-ech-ct="' + d.echCale + '"]'), s = sec(inp && inp.value);
      if (!r || !inp.value || isNaN(s)) { toast("Écris l'heure sous la forme 2:11:05."); return; }
      var ns = hms(x2.t) - s; if (ns < 0 || Math.abs(ns - sec(r.v.s)) > 1800) { toast("Plus de 30 minutes d'écart : vérifie l'heure."); return; }
      var hv = clock(ns), fix = r.set || function (h) { r.v.s = h; }; b.disabled = true;
      F.rest("PUT", r.path, hv).then(function () { fix(hv); inp.blur(); toast("Vidéo recalée : lancement à " + hv); draw(true); }, function (e2) { b.disabled = false; toast("Pas enregistré : " + e2.message); });
    }
  });
  document.addEventListener("change", function (e) {
    var t = e.target; if (!t || !t.closest || !t.closest("#ecRoot")) return; var d = t.dataset;
    if (d.echM != null) { M = t.value; t.blur(); draw(true); } else if (d.echJ != null) { J = t.value; t.blur(); draw(true); }
    else if (d.echDir != null) { files = {}; Array.prototype.forEach.call(t.files || [], function (f) { if (/\.mp4$/i.test(f.name)) files[f.name] = f; }); vid = null; draw(true); }
    else if (d.echImp != null && t.files && t.files[0]) {
      t.files[0].text().then(function (x) { var o = JSON.parse(x); if (o.format !== "30m-echanges-v1" || !o.jours) throw new Error("ce n'est pas un fichier d'échanges");
        var up = {}, n = 0; Object.keys(o.jours).forEach(function (k) { if (!/^\d{4}-\d\d-\d\d$/.test(k)) throw new Error("date illisible"); up["ech/" + k] = F.enc(o.jours[k]); n += Object.keys(o.jours[k].pts || {}).length; });
        Object.keys(o.ctl || {}).forEach(function (k) { if (!CTL[k]) up["echctl/" + k] = o.ctl[k]; });
        return F.rest("PATCH", "priv", up).then(function () { toast(n + " échanges importés."); return load(); }); }).catch(function (er) { toast("Import impossible : " + er.message); });
      t.value = "";
    }
  });
  var st = document.createElement("style"); st.textContent = "#ecRoot{color:#fff;font-size:15px;line-height:1.45;padding-bottom:48px}#ecRoot small{display:block;color:#A9B8D0;font-size:13px}.ech-tabs{display:flex;gap:6px;overflow-x:auto;margin:0 0 14px;padding:3px}.ech-tabs button,.ech-btn{font:600 14px/1.2 inherit;font-family:inherit;color:#fff;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:99px;padding:11px 16px;min-height:44px;white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;position:relative}.ech-tabs button[aria-selected=true],.ech-btn[aria-pressed=true]{background:#fff;color:#0A1424}#ecRoot label{text-transform:none!important;letter-spacing:0!important;font-weight:600;margin:0}.ech-row+.ech-n{margin-top:12px}.ech-btn.go{background:#1F8F50;border-color:#1F8F50}.ech-btn input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;font-size:0}#ecRoot :focus-visible{outline:2px solid #FFEB7A;outline-offset:2px}.ech-btn:focus-within{outline:2px solid #FFEB7A;outline-offset:2px}" +
    "#ecRoot select,.ech-lb input{width:100%;font:600 16px/1.2 inherit;font-family:inherit;color:#fff;background:#1A2A44;border:1px solid #30476D;border-radius:12px;padding:12px 14px;min-height:46px;margin:0 0 14px;box-sizing:border-box}.ech-c{background:rgba(120,150,200,.13);border-radius:18px;padding:18px;margin:0 0 14px}#ecRoot h3{font-size:19px;font-weight:800;font-style:italic;text-transform:uppercase;line-height:1.1;margin:0 0 12px;color:#fff;letter-spacing:0}.ech-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 14px}.ech-g .ech-c{margin:0;padding:14px}.ech-g b{display:block;font-size:clamp(21px,4vw,32px);line-height:1.1;font-variant-numeric:tabular-nums}.ech-g span{color:#A9B8D0;font-size:13px;line-height:1.35;display:block;margin-top:4px}" +
    ".ech-n{color:#A9B8D0;font-size:14px;margin:0 0 12px;max-width:70ch}.ech-w{color:#FFEB7A;font-size:14px;font-weight:600;margin:8px 0}.ech-row{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:12px 0 0}.ech-days{margin:0 0 14px}.ech-r{display:grid;grid-template-columns:104px 1fr auto;gap:12px;align-items:center;padding:9px 0;border-top:1px solid rgba(255,255,255,.1);font-size:14px}h3+.ech-r,h3+.ech-t{border:0}.ech-bar{height:14px;border-radius:4px;background:rgba(0,0,0,.3);overflow:hidden;display:flex;gap:2px}.ech-bar i{display:block;height:100%}.ech-r b{font-variant-numeric:tabular-nums}.ech-t{display:grid;grid-template-columns:22px 1fr auto;gap:12px;align-items:center;padding:10px 0;border-top:1px solid rgba(255,255,255,.1)}.ech-t .n{color:#A9B8D0;font-weight:700}a.ech-yt{display:inline-flex;align-items:center;min-height:44px;color:#FFEB7A!important;font-weight:600;text-decoration:none}a.ech-yt:hover{text-decoration:underline}" +
    ".ech-b{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:#4A3A08;color:#FFEB7A;vertical-align:2px}.ech-b.ok{background:#0F4A2A;color:#8FF0B8}.ech-sc{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center}.ech-sc>:last-child{text-align:right}.ech-sc b{font-size:19px}.ech-sets{font-size:21px;font-weight:800;text-align:center;font-variant-numeric:tabular-nums}.ech-k{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}.ech-k.a{background:#4C8DFF}.ech-k.b{background:#FF5A66}.ech-lg{display:flex;gap:6px 16px;flex-wrap:wrap;margin:10px 0 0;color:#A9B8D0;font-size:13px}.ech-film{overflow-x:auto}.ech-film svg{display:block;width:100%;min-width:680px;height:auto}.ech-pl{display:flex;gap:16px;align-items:center;margin:0 0 16px}.ech-pl img,.ech-pl .i{width:76px;height:76px;border-radius:50%;object-fit:cover;background:#26405F;display:grid;place-items:center;font-size:28px;font-weight:800;flex:none}.ech-nm,.ech-big{font-size:25px;font-weight:800;line-height:1.15}" +
    ".ech-ctl{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:14px;align-items:start}.ech-ctl video{display:block;width:100%;aspect-ratio:16/9;background:#000;border-radius:12px;margin:10px 0 4px}.ech-nov{display:grid;place-items:center;text-align:center;min-height:130px;border:1px dashed rgba(255,255,255,.3);border-radius:12px;padding:16px;margin:10px 0 4px;color:#C9D4E6}.ech-list{max-height:640px;overflow-y:auto;padding:8px}.ech-list button{display:grid;grid-template-columns:86px 1fr;gap:8px;width:100%;text-align:left;background:none;border:0;border-radius:10px;color:#fff;font:14px/1.35 inherit;font-family:inherit;padding:10px;min-height:44px;cursor:pointer}.ech-list button[aria-current]{background:rgba(255,255,255,.16)}.ech-list em{display:block;color:#FFEB7A;font-style:normal;font-size:12px}.ech-lb{font-size:14px;color:#C9D4E6}.ech-lb input{margin:6px 0 0;width:170px;display:block}.ech-foot{display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-top:20px}.ech-adm{font-size:13px;color:#A9B8D0}.ech-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#fff;color:#0A1424;font:600 15px/1.35 system-ui,sans-serif;padding:12px 18px;border-radius:14px;z-index:9999;max-width:88vw}" +
    "#ecRoot .rqr-page{display:flex;flex-direction:column;gap:14px;padding:0;max-width:none}#ecRoot .rqr-hero{display:none}#ecRoot .rqr-sec{background:rgba(120,150,200,.13)!important;border-radius:18px;margin:0!important;padding:18px}#ecRoot .rqr-sec:last-child{order:-1}#ecRoot .rqr-sec h2{font-size:22px!important;margin:0 0 12px}#ecRoot .rqr-steps>div{background:rgba(0,0,0,.22)!important}#ecRoot .rqr-steps b{color:#fff!important}" +
    ".ech-mo{color:#E9EEF7;font-weight:400;max-width:70ch}.ech-mo b{color:#FFEB7A}.ech-du{margin-top:22px;padding-top:18px;border-top:1px solid rgba(255,255,255,.12)}.ech-du>.pl2-k{display:block;margin:0 0 10px}.ech-du .ech-n{margin:12px 0 0}.ech-cote{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap}.ech-cote .ech-n{margin:0;flex:1 1 260px}.ech-cp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 12px}.ech-cp button{display:grid;place-items:center;height:62px;padding:8px 12px;border-radius:16px;background:rgba(255,255,255,.06);border:2px solid transparent;color:#fff;font-family:inherit;cursor:pointer}.ech-cp button[aria-pressed=true]{background:rgba(255,255,255,.14);border-color:#fff}.ech-cp b{font-size:22px;font-weight:900;font-style:italic}.ech-cp img{display:block;max-width:100%;height:36px;object-fit:contain}.ech-days .ech-btn{white-space:nowrap}.ech-wide .ech-r{grid-template-columns:minmax(104px,190px) 1fr auto}@media(max-width:560px){.ech-cp{gap:6px}.ech-cp button{padding:6px;height:54px}.ech-cp img{height:26px}.ech-cp b{font-size:18px}.ech-wide .ech-r{grid-template-columns:130px 1fr auto}.ech-days{flex-wrap:nowrap;overflow-x:auto;padding:2px}.ech-days .ech-btn{flex:none}}.ech-fc{margin:12px 0 0;color:#fff}.ech-fh{display:block;margin:0 0 8px}.ech-fc .ech-fh+.ech-r{border:0}.ech-fl>div{color:#C9D4E6}.ech-fl b{color:#fff}@media(max-width:560px){.ech-fc .ech-fl{grid-template-columns:1fr auto}.ech-fc .ech-fl>span{grid-column:1/-1}}" +
    "@media(max-width:800px){.ech-ctl{grid-template-columns:1fr}.ech-list{max-height:320px}}@media(max-width:560px){.ech-g{gap:8px}.ech-g .ech-c{padding:12px}.ech-g span{font-size:12px}.ech-c{padding:15px}.ech-r{grid-template-columns:92px 1fr auto;gap:9px}.ech-t{grid-template-columns:18px 1fr auto}}";
  document.head.appendChild(st);
  F.db.collection("players").onSnapshot(function (sn) { var o = {}; sn.docs.forEach(function (d) { o[d.id] = d.data() || {}; }); players = o; draw(); });
  F.db.collection("tournaments").onSnapshot(function (sn) { var o = {}; sn.docs.forEach(function (d) { o[d.id] = JSON.parse(JSON.stringify(d.data())); }); tours = o; draw(); });
  F.db.collection("nat").onSnapshot(function (sn) { sn.docs.forEach(function (d) { if (d.id === "a") nat = JSON.parse(JSON.stringify(d.data())); }); draw(); });
  W.ECH = { draw: function () { if (!asked) { asked = true; load(); } draw(); } };
  if (document.getElementById("ecRoot")) W.ECH.draw();
  /* admin : la copie des visiteurs est vérifiée à chaque visite, même sans ouvrir la page */
  F.isAdmin().then(function (a) { if (a) setTimeout(function () { if (!asked) { asked = true; load(); } }, 5000); });
  /* la fiche est redessinée à chaque nouvelle donnée : on remet le bloc */
  var pf = document.getElementById("pfBody");
  if (pf && W.MutationObserver) new MutationObserver(function (l) { if (l.some(function (x) { return !(x.target.closest && x.target.closest(".ech-pf")); })) decoPf(); }).observe(pf, { childList: true, subtree: true });
  W.addEventListener("hashchange", function () { setTimeout(function () { decoPf(); decoC30(); decoDuel(); }, 60); });
  var vp = document.getElementById("v-pl");
  if (vp && W.MutationObserver) new MutationObserver(function (l) { if (l.some(function (x) { return !(x.target.closest && x.target.closest(".ech-du")); })) decoDuel(); }).observe(vp, { childList: true, subtree: true });
  decoDuel();
  /* le Club 30 crée sa vue à la demande et la redessine */
  var ct = 0;
  function obsC30() { var c = document.getElementById("v-c30"); if (!c || c._ecObs) return; c._ecObs = true; new MutationObserver(function () { clearTimeout(ct); ct = setTimeout(decoC30, 30); }).observe(c, { childList: true, subtree: true }); decoC30(); }
  if (W.MutationObserver) { new MutationObserver(obsC30).observe(document.body, { childList: true }); obsC30(); }
  decoPf();
})(window);
