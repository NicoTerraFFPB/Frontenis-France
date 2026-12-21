/* =====================================================================
   30m FRANCE · Durée des échanges (admin seul pour l'instant)
   Chargé par fb.js quand l'admin est connecté. Page #echanges (rubrique Stats).
   Données privées, jamais dans le dépôt public :
     priv/ech/<AAAA-MM-JJ>  = { lab, comp:"nat", pts:{ <clip> : {
         m : id de la partie, s : manche, k : n° du point, t : début (ms), d : durée (s),
         w : "a"|"b" (équipe qui marque), f : ""|"e" (début estimé)|"r" (balle remise),
         g : plus long silence entre deux impacts (s), ga : où (s), mg : marge au début du clip (s) } } }
     priv/echctl/<clip>     = { v : "ok" | "debut" | "non", x : secondes à retirer au début }
   Import : bouton « Importer un découpage » (fichier 30m-echanges-v1).
   Règle : un point avec f, ou un silence de plus de ARRET s, ne compte qu'après contrôle.
   ===================================================================== */
(function (W) {
  "use strict";
  var F = W.M30FB; if (!F || W.ECH) return;
  var ARRET = 5, LONG = 60;
  var DAYS = null, CTL = {}, nat = null, players = {}, err = "", files = {}, V = "bilan", M = "", J = "", cur = "", filt = "todo", day = "";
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
  function matchOf(id) { var o = null; arr(nat && nat.days).forEach(function (d, i) { arr(d && d.ms).forEach(function (m) { if (m && m.id === id) o = { m: m, di: i }; }); }); return o; }
  function short(n) { var last = /(\d+)\s*$/.exec(n || ""), c = /Tarbais/i.test(n) ? "Tarbes" : /Briviste/i.test(n) ? "Brive" : /Biarritz/i.test(n) ? "Biarritz" : String(n || "?").replace(/\s*\d+\s*$/, "");
    if (!last) return c;
    var same = Object.keys(nat.teams || {}).filter(function (k) { return String(nat.teams[k].name || "").replace(/\s*\d+\s*$/, "") === String(n).replace(/\s*\d+\s*$/, ""); }).length;
    return same > 1 ? c + " " + last[1] : c; }
  function team(id, k) { var o = matchOf(id), t = o && nat.teams[o.m[k]]; return t ? { id: o.m[k], s: short(t.name), n: t.name, p: [t.p1, t.p2], pid: [t.pid1, t.pid2] } : { id: "", s: "?", n: "?", p: ["", ""], pid: [] }; }
  /* vidéo du jour qui contient ce moment : la dernière lancée avant lui */
  function vids(di) { var v = nat && nat.vd && nat.vd["d" + di]; if (!v) return []; return arr(v.pv).map(function (x, i) { return { u: x.u, s: x.s, p: "pv/" + i }; }).concat([{ u: v.u, s: v.s, p: "" }]).filter(function (x) { return x.u && x.s; }).sort(function (a, b) { return sec(a.s) - sec(b.s); }); }
  function vidOf(x) { var o = matchOf(x.m); if (!o) return null; var h = hms(x.t), r = null; vids(o.di).forEach(function (v) { if (sec(v.s) <= h) r = v; }); return r ? { v: r, di: o.di, t: h - sec(r.s) } : null; }
  function yt(x, lab, cls) { var r = vidOf(x); if (!r) return ""; var id = (/(?:live\/|v=|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(r.v.u) || [])[1]; if (!id) return ""; return '<a class="ech-yt' + (cls || "") + '" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=' + id + "&t=" + Math.max(0, r.t - 4) + 's">▶ ' + esc(lab || "Revoir l'échange") + "</a>"; }

  /* ---------- points, contrôle ---------- */
  function flags(p) { var a = []; if (p.f === "e") a.push("début estimé"); if (p.f === "r") a.push("balle remise"); if (p.g > ARRET) a.push(p.ga - p.g < 2 ? "départ trop tôt ? (rien pendant " + Math.round(p.g) + " s)" : "arrêt possible vers " + dur(Math.max(0, p.ga - p.g))); return a; }
  function pts(all) {
    var out = [];
    Object.keys(DAYS || {}).sort().forEach(function (d) { if (day && d !== day && !all) return; var P = DAYS[d].pts || {}; Object.keys(P).forEach(function (c) {
      var p = P[c], k = CTL[c], x = { c: c, day: d, m: p.m, s: p.s, k: p.k, t: p.t, d: p.d, d0: p.d, w: p.w, mg: p.mg == null ? 3 : p.mg, why: flags(p), ctl: k ? k.v : "" };
      if (k && k.v === "debut") { x.d = Math.max(1, p.d - (+k.x || 0)); x.t = p.t + (+k.x || 0) * 1000; }
      x.ok = k ? k.v !== "non" : !x.why.length;
      out.push(x); }); });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  function good() { return pts().filter(function (x) { return x.ok; }); }
  function todo() { return pts(true).filter(function (x) { return x.d0 >= LONG && !x.ctl; }).sort(function (a, b) { return b.d0 - a.d0; }); }
  var CAT = [["Moins de 10 s", 0, 10], ["10 à 30 s", 10, 30], ["30 s à 1 min", 30, 60], ["Plus d'1 min", 60, 1e9]];
  function inC(l, c) { return l.filter(function (x) { return x.d >= c[1] && x.d < c[2]; }); }
  function tile(b, s) { return '<div class="ech-c"><b>' + b + "</b><span>" + s + "</span></div>"; }
  function badge(x) { return x.d >= LONG ? x.ctl ? '<span class="ech-b ok">Contrôlé</span>' : '<span class="ech-b">À contrôler</span>' : ""; }
  function mids(l) { var o = []; l.forEach(function (x) { if (o.indexOf(x.m) < 0) o.push(x.m); }); return o; }
  function note(l) { var n = pts().filter(function (x) { return !l || x.m === l; }), g = n.filter(function (x) { return x.ok; }).length; return '<p class="ech-n">Calculé sur ' + g + " échanges sur les " + n.length + " filmés." + (n.length > g ? " " + (n.length - g) + " écartés : début estimé, balle remise ou arrêt possible." : "") + "</p>"; }

  /* ---------- vues ---------- */
  function vBilan() {
    var l = good(); if (!l.length) return '<p class="ech-n">Aucun échange.</p>';
    var top = l.slice().sort(function (a, b) { return b.d - a.d; }).slice(0, 5), T = {};
    l.forEach(function (x) { ["a", "b"].forEach(function (k) { var t = team(x.m, k).s; (T[t] = T[t] || []).push(x); }); });
    var R = Object.keys(T).map(function (n) { return [n, avg(T[n])]; }).sort(function (a, b) { return b[1] - a[1]; });
    return '<div class="ech-g">' + tile(dur(avg(l)), "durée moyenne") + tile(pc(inC(l, CAT[0]).length, l.length), "des points en moins de 10 s") + tile(pc(inC(l, CAT[3]).length, l.length), "des points après 1 min") + "</div>" +
      '<div class="ech-c"><h3>Les 5 échanges les plus longs</h3>' + top.map(function (x, i) { return '<div class="ech-t"><span class="n">' + (i + 1) + "</span><div><b>" + dur(x.d) + "</b> " + badge(x) + "<small>" + esc(team(x.m, "a").s + " – " + team(x.m, "b").s + ", point " + team(x.m, x.w).s) + "</small></div>" + yt(x, "Revoir") + "</div>"; }).join("") + "</div>" +
      '<div class="ech-c"><h3>Durée moyenne par équipe</h3>' + R.map(function (r) { return '<div class="ech-r"><span>' + esc(r[0]) + '</span><div class="ech-bar"><i style="width:' + 100 * r[1] / R[0][1] + '%;background:#4C8DFF"></i></div><b>' + dur(r[1]) + "</b></div>"; }).join("") + "</div>" + note();
  }
  function film(l, id) {
    var W0 = 900, h = 230, gap = 26, ns = {}, s = 0, x = 44, o = ""; l.forEach(function (q) { ns[q.s] = 1; });
    var bw = (W0 - 44 - gap * (Object.keys(ns).length - 1)) / l.length, top = Math.max.apply(null, [60].concat(l.map(function (q) { return q.d; }))), Y = function (v) { return h - 20 - v / top * (h - 45); }, b = best(l.filter(function (q) { return q.ok; }));
    for (var v = 0; v <= top; v += 60) o += '<line x1="44" x2="' + W0 + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="rgba(255,255,255,.16)"/><text x="38" y="' + (Y(v) + 4) + '" text-anchor="end" fill="#A9B8D0" font-size="13">' + (v ? v / 60 + " min" : "0") + "</text>";
    l.forEach(function (q) {
      if (q.s !== s) { if (s) x += gap; s = q.s; o += '<text x="' + x + '" y="' + (h - 3) + '" fill="#A9B8D0" font-size="13">Manche ' + s + "</text>"; }
      o += '<rect x="' + (x + 1) + '" y="' + Y(q.d) + '" width="' + Math.max(1, bw - 2) + '" height="' + (Y(0) - Y(q.d)) + '" rx="2" fill="' + (q.w === "a" ? "#4C8DFF" : "#FF5A66") + '" opacity="' + (q.ok ? 1 : .35) + '"><title>' + esc(dur(q.d) + ", point " + team(id, q.w).s + (q.ok ? "" : " (non compté)")) + "</title></rect>";
      if (q === b) o += '<text x="' + Math.min(W0 - 34, Math.max(76, x + bw / 2)) + '" y="' + (Y(q.d) - 7) + '" text-anchor="middle" fill="#FFEB7A" font-weight="700" font-size="15">' + dur(q.d) + "</text>";
      x += bw;
    });
    return '<div class="ech-film" tabindex="0" aria-label="Durée de chaque échange, dans l\'ordre de la partie"><svg viewBox="0 0 ' + W0 + " " + h + '" role="img" aria-label="Durée de chaque échange">' + o + "</svg></div>";
  }
  function vPartie() {
    var all = pts(), ids = mids(all); if (!ids.length) return ""; if (ids.indexOf(M) < 0) { var b0 = best(good()); M = b0 ? b0.m : ids[0]; }
    var l = all.filter(function (x) { return x.m === M; }), g = l.filter(function (x) { return x.ok; }), b = best(g), A = team(M, "a"), B = team(M, "b"), r = (nat.res || {})[M] || {}, n1 = inC(g, CAT[3]).length;
    var sets = [1, 2, 3].filter(function (i) { return r["a" + i] != null && r["a" + i] !== ""; }).map(function (i) { return esc(r["a" + i] + "-" + r["b" + i]); }).join("<br>");
    return '<select data-ech-m aria-label="Partie">' + ids.map(function (i) { return '<option value="' + esc(i) + '"' + (i === M ? " selected" : "") + ">" + esc(team(i, "a").s + " – " + team(i, "b").s) + "</option>"; }).join("") + "</select>" +
      '<div class="ech-c ech-sc"><div><b><i class="ech-k a"></i>' + esc(A.s) + "</b><small>" + A.p.map(esc).join("<br>") + '</small></div><div class="ech-sets">' + sets + '</div><div><b><i class="ech-k b"></i>' + esc(B.s) + "</b><small>" + B.p.map(esc).join("<br>") + "</small></div></div>" +
      '<div class="ech-g">' + tile(dur(avg(g)), "durée moyenne") + tile(b ? dur(b.d) : "–", "échange le plus long") + tile(n1, "échange" + (n1 > 1 ? "s" : "") + " de plus d'1 min") + "</div>" +
      '<div class="ech-c"><h3>Le film de la partie</h3>' + film(l, M) + '<div class="ech-lg"><span><i class="ech-k a"></i>Point ' + esc(A.s) + '</span><span><i class="ech-k b"></i>Point ' + esc(B.s) + "</span><span>Pâle : non compté</span></div>" + (b ? yt(b, "Revoir l'échange de " + dur(b.d)) : "") + "</div>" +
      '<div class="ech-c"><h3>Qui gagne selon la durée</h3>' + CAT.map(function (c) { var z = inC(g, c), a = z.filter(function (x) { return x.w === "a"; }).length, d = z.length - a; return '<div class="ech-r"><span>' + c[0] + '</span><div class="ech-bar">' + (a ? '<i style="flex:' + a + ';background:#4C8DFF"></i>' : "") + (d ? '<i style="flex:' + d + ';background:#FF5A66"></i>' : "") + "</div><b>" + a + " – " + d + "</b></div>"; }).join("") + "</div>" + note(M);
  }
  function vJoueur() {
    var g = good(), N = {}; mids(pts()).forEach(function (id) { ["a", "b"].forEach(function (k) { var t = team(id, k); t.p.forEach(function (n, i) { if (n) N[n] = { t: t, mate: t.p[1 - i], pid: t.pid[i] }; }); }); });
    var names = Object.keys(N).sort(function (a, b) { return a.localeCompare(b, "fr"); }); if (!names.length) return ""; if (!N[J]) J = names[0];
    var o = N[J], l = []; g.forEach(function (x) { ["a", "b"].forEach(function (k) { if (team(x.m, k).id === o.t.id) l.push({ d: x.d, x: x, g: x.w === k, adv: team(x.m, k === "a" ? "b" : "a").s }); }); });
    var b = best(l), df = avg(l) - avg(g), P = players[o.pid] || {}, sh = inC(l, CAT[0]), lo = inC(l, CAT[3]), w = function (z) { return z.filter(function (x) { return x.g; }).length; };
    return '<select data-ech-j aria-label="Joueur">' + names.map(function (n) { return "<option" + (n === J ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + "</select>" +
      '<div class="ech-pl">' + (P.photo ? '<img alt="" src="' + esc(P.photo) + '">' : '<span class="i">' + esc(J.charAt(0)) + "</span>") + '<div><b class="ech-nm">' + esc(J) + "</b><small>" + esc(o.t.s + ", avec " + o.mate) + "</small></div></div>" +
      '<div class="ech-g">' + tile(dur(avg(l)), "par échange, " + (Math.abs(df) < 1 ? "comme la moyenne" : Math.abs(Math.round(df)) + " s de " + (df > 0 ? "plus" : "moins") + " que la moyenne")) + tile(pc(w(sh), sh.length), "de points gagnés en moins de 10 s") + tile(pc(w(lo), lo.length), "de points gagnés après 1 min") + "</div>" +
      '<div class="ech-c"><h3>Points gagnés selon la durée</h3>' + CAT.map(function (c) { var z = inC(l, c); return '<div class="ech-r"><span>' + c[0] + '</span><div class="ech-bar"><i style="width:' + (z.length ? 100 * w(z) / z.length : 0) + '%;background:#36C275"></i></div><b>' + w(z) + " sur " + z.length + "</b></div>"; }).join("") + "</div>" +
      (b ? '<div class="ech-c"><h3>Son plus long échange</h3><b class="ech-big">' + dur(b.d) + "</b> " + badge(b.x) + "<small>" + (b.g ? "gagné" : "perdu") + " contre " + esc(b.adv) + "</small>" + yt(b.x) + "</div>" : "") + '<p class="ech-n">Stats de la paire, sur ' + nv("échange", l.length) + ".</p>";
  }
  function vCtl() {
    var T = todo(), D = pts(true).filter(function (x) { return x.d0 >= LONG && x.ctl; }).sort(function (a, b) { return b.d0 - a.d0; }), L = filt === "todo" ? T : D, nf = Object.keys(files).length;
    var c = L.filter(function (x) { return x.c === cur; })[0] || L[0]; cur = c ? c.c : "";
    var h = '<div class="ech-c"><h3>Échanges de plus d\'1 min</h3><p class="ech-n">Lis chaque clip et dis si c\'est bien un seul échange. Les stats se mettent à jour tout de suite.</p>' +
      '<div class="ech-row"><button type="button" class="ech-btn" data-ech-f="todo" aria-pressed="' + (filt === "todo") + '">À contrôler · ' + T.length + '</button><button type="button" class="ech-btn" data-ech-f="done" aria-pressed="' + (filt === "done") + '">Contrôlés · ' + D.length + "</button>" +
      '<label class="ech-btn">' + (nf ? nv("clip", nf) + " ouvert" + (nf > 1 ? "s" : "") : "Ouvrir le dossier des clips") + '<input type="file" data-ech-dir webkitdirectory multiple accept="video/mp4"></label></div></div>';
    if (!c) return h + '<p class="ech-n">' + (filt === "todo" ? "Tout est contrôlé." : "Rien de contrôlé pour l'instant.") + "</p>";
    var f = files[c.c + ".mp4"], A = team(c.m, "a").s, B = team(c.m, "b").s;
    h += '<div class="ech-ctl"><div class="ech-c"><b class="ech-big">' + dur(c.d0) + "</b><small>" + esc(A + " – " + B + ", manche " + c.s + ", point " + c.k + " de la partie, gagné par " + team(c.m, c.w).s) + "</small>" +
      (c.why.length ? '<p class="ech-w">Signalé : ' + esc(c.why.join(", ")) + "</p>" : '<p class="ech-n">Aucun arrêt détecté au son.</p>') +
      (f ? '<div data-ech-vid></div>' : '<div class="ech-nov">' + (nf ? "Clip " + esc(c.c) + ".mp4 absent du dossier." : "Ouvre le dossier « clips » de ton PC pour voir la vidéo ici.") + "</div>") + yt(c, "Voir sur YouTube") +
      (c.ctl ? '<p class="ech-n">' + (c.ctl === "ok" ? "Validé : un seul échange." : c.ctl === "debut" ? "Début corrigé : " + dur(c.d) + " au lieu de " + dur(c.d0) + "." : "Écarté des stats.") + '</p><button type="button" class="ech-btn" data-ech-v="">Annuler ce contrôle</button>' :
        '<div class="ech-row"><button type="button" class="ech-btn go" data-ech-v="ok">OK, un seul échange</button>' + (f ? '<button type="button" class="ech-btn" data-ech-v="debut">Le vrai début est ici</button>' : "") + '<button type="button" class="ech-btn" data-ech-v="non">Écarter ce point</button></div>' + (f ? '<p class="ech-n">Si le jeu s\'arrête puis reprend, mets la vidéo sur pause au dernier service, puis « Le vrai début est ici ».</p>' : "")) + "</div>" +
      '<div class="ech-c ech-list">' + L.map(function (x) { return '<button type="button" data-ech-c="' + esc(x.c) + '"' + (x === c ? ' aria-current="true"' : "") + "><b>" + dur(x.d) + "</b><span>" + esc(team(x.m, "a").s + " – " + team(x.m, "b").s) + (x.why.length && !x.ctl ? "<em>" + esc(x.why[0]) + "</em>" : "") + "</span></button>"; }).join("") + "</div></div>";
    return h;
  }
  /* recalage d'une vidéo : l'heure de lancement publique (nat/a/vd) est corrigée, les replays et chapitres du site suivent */
  function vCale() {
    var seen = {}, h = ""; pts(true).forEach(function (x) { var r = vidOf(x); if (!r) return; var k = r.di + "|" + r.v.p; if (!seen[k]) seen[k] = { r: r, l: [] }; seen[k].l.push(x); });
    Object.keys(seen).forEach(function (k) { var o = seen[k], x = best(o.l.filter(function (q) { return q.ok && (q.ctl === "ok" || q.d >= 40); })) || o.l[0], r = vidOf(x), T = [team(x.m, "a").s, team(x.m, "b").s];
      var sc = [0, 0]; o.l.forEach(function (q) { if (q.m === x.m && q.s === x.s && q.k < x.k) sc[q.w === "a" ? 0 : 1]++; });
      h += '<div class="ech-c"><h3>' + esc((DAYS[x.day].lab || x.day) + " · " + T[0] + " – " + T[1]) + '</h3><p class="ech-n">Vidéo lancée à ' + esc(r.v.s) + ". Repère : l'échange de " + dur(x.d) + ", manche " + x.s + ", quand le score filmé est " + sc.join("-") + ". Il devrait commencer à <b>" + clock(r.t) + "</b> sur YouTube.</p>" + yt(x, "Vérifier sur YouTube") +
        '<div class="ech-row"><label class="ech-lb">Il commence en fait à<input type="text" inputmode="numeric" placeholder="' + clock(r.t) + '" data-ech-ct="' + esc(x.c) + '"></label><button type="button" class="ech-btn" data-ech-cale="' + esc(x.c) + '">Recaler la vidéo</button></div></div>'; });
    return '<p class="ech-n">Si « Revoir » n\'ouvre pas le bon moment, donne ici l\'heure YouTube où l\'échange commence. Tous les liens de cette vidéo sont corrigés d\'un coup, les replays et les chapitres du site aussi.</p>' + h;
  }

  /* ---------- page ---------- */
  function html() {
    if (err) return '<div class="ech-c"><h3>Données illisibles</h3><p class="ech-n">' + esc(err) + '</p><button type="button" class="ech-btn" data-ech-re>Réessayer</button></div>';
    if (!DAYS || !nat) return '<p class="ech-n">Chargement…</p>';
    var ds = Object.keys(DAYS).sort(), n = todo().length;
    var imp = '<label class="ech-btn">Importer un découpage<input type="file" data-ech-imp accept=".json,application/json"></label>';
    if (!ds.length) return '<div class="ech-c"><h3>Aucun découpage importé</h3><p class="ech-n">Importe le fichier « echanges » préparé après le découpage des vidéos.</p>' + imp + "</div>";
    var tabs = [["bilan", "Bilan"], ["partie", "Par partie"], ["joueur", "Par joueur"], ["ctl", "À contrôler" + (n ? " · " + n : "")], ["cale", "Caler les vidéos"]];
    return '<div class="ech-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-ech-t="' + t[0] + '" aria-selected="' + (t[0] === V) + '">' + t[1] + "</button>"; }).join("") + "</div>" +
      (ds.length > 1 && /^(bilan|partie|joueur)$/.test(V) ? '<div class="ech-row ech-days">' + [["", "Tout"]].concat(ds.map(function (d) { return [d, DAYS[d].lab || d]; })).map(function (d) { return '<button type="button" class="ech-btn" data-ech-d="' + d[0] + '" aria-pressed="' + (d[0] === day) + '">' + esc(d[1]) + "</button>"; }).join("") + "</div>" : "") +
      { bilan: vBilan, partie: vPartie, joueur: vJoueur, ctl: vCtl, cale: vCale }[V]() + '<div class="ech-foot"><span class="ech-adm">Visible par l\'admin seulement</span>' + imp + "</div>";
  }
  var lastH = "", url = "", vid = null;
  function draw(force) {
    var r = document.getElementById("ecRoot"); if (!r || r.dataset.k !== "echanges") return;
    if (!force && r.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
    var h; try { h = html(); } catch (e) { h = '<p class="ech-n">Affichage impossible : ' + esc(e.message) + "</p>"; if (W.console) console.error(e); }
    if (h === lastH && r._ech) return; lastH = h; r._ech = true;
    var tb = r.querySelector(".ech-tabs"), sl = tb ? tb.scrollLeft : 0, ls = r.querySelector(".ech-list"), st = ls ? ls.scrollTop : 0;
    r.innerHTML = h;
    tb = r.querySelector(".ech-tabs"); if (tb) tb.scrollLeft = sl; ls = r.querySelector(".ech-list"); if (ls) ls.scrollTop = st;
    /* le lecteur est gardé entre deux affichages : la lecture n'est pas coupée quand une donnée arrive */
    var host = r.querySelector("[data-ech-vid]"), f = files[cur + ".mp4"];
    if (host && f) { if (!vid || vid._c !== cur) { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); vid = document.createElement("video"); vid._c = cur; vid.controls = true; vid.playsInline = true; vid.src = url; vid.currentTime = 0; } host.appendChild(vid); }
    else if (vid) { vid.pause(); }
  }
  function toast(t) { var d = document.createElement("div"); d.className = "ech-toast"; d.setAttribute("role", "status"); d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3500); }
  function load() { err = ""; return Promise.all([F.readPath("priv/ech"), F.readPath("priv/echctl")]).then(function (r) { var o = F.dec(r[0]) || {}; DAYS = o; CTL = F.dec(r[1]) || {}; draw(true); }, function (e) { err = e.message || "Pas de réponse de la base"; draw(true); }); }
  function save(c, v) { var old = CTL[c]; if (v) CTL[c] = v; else delete CTL[c]; draw(true);
    return F.rest(v ? "PUT" : "DELETE", "priv/echctl/" + c, v || undefined).catch(function (e) { if (old) CTL[c] = old; else delete CTL[c]; draw(true); toast("Pas enregistré : " + e.message); }); }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("#ecRoot button"); if (!b) return; var d = b.dataset, L;
    if (d.echT) { V = d.echT; draw(true); } else if (d.echD != null) { day = d.echD; draw(true); } else if (d.echF) { filt = d.echF; cur = ""; draw(true); } else if (d.echC) { cur = d.echC; draw(true); } else if (d.echRe != null) { lastH = ""; load(); }
    else if (d.echV != null) {
      L = pts(true).filter(function (x) { return x.c === cur; })[0]; if (!L) return;
      var v = d.echV ? { v: d.echV, at: Date.now() } : null;
      if (d.echV === "debut") { var x = Math.round((vid ? vid.currentTime : 0) - L.mg); if (x < 1 || x >= L.d0) { toast("Mets d'abord la vidéo sur pause au vrai début de l'échange."); return; } v.x = x; }
      var T = filt === "todo" ? todo() : [], i = T.map(function (x) { return x.c; }).indexOf(cur), nx = T[i + 1] || T[i - 1], c = cur; if (filt === "todo") cur = nx ? nx.c : ""; save(c, v);
    } else if (d.echCale) {
      var x2 = pts(true).filter(function (q) { return q.c === d.echCale; })[0], r = x2 && vidOf(x2), inp = document.querySelector('[data-ech-ct="' + d.echCale + '"]'), s = sec(inp && inp.value);
      if (!r || !inp.value || isNaN(s)) { toast("Écris l'heure sous la forme 2:11:05."); return; }
      var ns = hms(x2.t) - s; if (ns < 0 || Math.abs(ns - sec(r.v.s)) > 1800) { toast("Plus de 30 minutes d'écart : vérifie l'heure."); return; }
      var hv = clock(ns), p = r.v.p ? "pv/i" + r.v.p.slice(3) + "/s" : "s"; b.disabled = true;
      F.rest("PUT", "pub/nat/a/vd/d" + r.di + "/" + p, hv).then(function () { if (r.v.p) nat.vd["d" + r.di].pv[+r.v.p.slice(3)].s = hv; else nat.vd["d" + r.di].s = hv; inp.blur(); toast("Vidéo recalée : lancement à " + hv); draw(true); }, function (e2) { b.disabled = false; toast("Pas enregistré : " + e2.message); });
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
    "@media(max-width:800px){.ech-ctl{grid-template-columns:1fr}.ech-list{max-height:320px}}@media(max-width:560px){.ech-g{gap:8px}.ech-g .ech-c{padding:12px}.ech-g span{font-size:12px}.ech-c{padding:15px}.ech-r{grid-template-columns:92px 1fr auto;gap:9px}.ech-t{grid-template-columns:18px 1fr auto}}";
  document.head.appendChild(st);
  F.db.collection("players").onSnapshot(function (sn) { var o = {}; sn.docs.forEach(function (d) { o[d.id] = d.data() || {}; }); players = o; draw(); });
  F.db.collection("nat").onSnapshot(function (sn) { sn.docs.forEach(function (d) { if (d.id === "a") nat = JSON.parse(JSON.stringify(d.data())); }); draw(); });
  var asked = false;
  W.ECH = { draw: function () { if (!asked) { asked = true; load(); } draw(); } };
  if (document.getElementById("ecRoot")) W.ECH.draw();
})(window);
