/* Raqueta Rank : cote de forme des joueurs de frontenis.
   - carte sur la fiche joueur Frontenis France (#joueur-<id>) et sur la fiche Club 30 (#club30-joueur-<id>)
   - onglet Raqueta Rank de la rubrique Stats (#raqueta)
   - page dédiée dans le Club 30 : #club30-raqueta (+ lien dans le menu du Club 30)
   Tant que RQR_PUBLIC est false : les visiteurs voient le logo et un aperçu flouté (aucune vraie valeur dans la page),
   l'admin voit les vraies cotes. Calcul identique à /v2/forme.html. */
(function (W) {
  "use strict";
  var F = W.M30FB; if (!F || W.RQR) return;
  var RQR_PUBLIC = false;
  var DEF = { base: 1000, k: 32, wOpen: 1, wOpenKO: 1.2, wNat: 1, inM: 7, dec: 5 }, MO = 30.44 * 864e5;
  var cfg = Object.assign({}, DEF), isAdm = false, players = [], tours = {}, nat = null, OUT = null;
  var RED = "#FF3047", BLU = "#2E6BFF", YEL = "#FFE45C";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fr(n) { return Math.round(n).toLocaleString("fr-FR"); }
  function sg(n) { var r = Math.round(n * 10) / 10; return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  /* ---------- grades (validés le 15 déc. 2026, seuils à affiner) ---------- */
  var GRADES = [
    { k: "recrue", n: "Recrue", g: 0, txt: "5 premières parties" },
    { k: "espoir", n: "Espoir", g: 1, txt: "moins de 975", max: 975 },
    { k: "confirme", n: "Confirmé", g: 2, txt: "975 à 1049", max: 1050 },
    { k: "elite", n: "Élite", g: 3, txt: "1050 à 1124", max: 1125 },
    { k: "legende", n: "Légende", g: 3, star: true, txt: "1125 et plus" }
  ];
  function grade(cote, j) { if (j < 5) return GRADES[0]; for (var i = 1; i < 4; i++) if (cote < GRADES[i].max) return GRADES[i]; return GRADES[4]; }
  var SHIELD = "M60 4 L112 24 V98 Q112 124 60 142 Q8 124 8 98 V24 Z";
  function insigne(n, star, o) {
    o = o || {}; var bg = o.bg || "#0A1424", line = o.line || "#FFFFFF", mid = o.mid || "#FFFFFF", sz = o.size || 48;
    var cols = n ? [RED, mid, BLU].slice(3 - n) : [], off = { 3: 0, 2: 17, 1: 34, 0: 0 }[n], g = "";
    cols.forEach(function (c, i) { var y = 50 + i * 17 + off; g += '<polyline points="32,' + (y + 16) + ' 60,' + y + ' 88,' + (y + 16) + '" fill="none" stroke="' + c + '" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>'; });
    if (star) g += '<polygon points="60,18 64.5,27 74,28 67,34 69,43 60,38 51,43 53,34 46,28 55.5,27" fill="' + YEL + '"/>';
    else if (n) g += '<circle cx="60" cy="' + (36 + off) + '" r="7" fill="' + YEL + '"/>';
    else g += '<circle cx="60" cy="70" r="11" fill="' + YEL + '"/>';
    return '<svg class="rqr-ins" width="' + sz + '" height="' + Math.round(sz * 1.2) + '" viewBox="0 0 120 146" aria-hidden="true"><path d="' + SHIELD + '" fill="' + bg + '" stroke="' + line + '" stroke-width="5" stroke-linejoin="round"/>' + g + "</svg>";
  }
  function logo(c, sz) {
    return '<span class="rqr-logo">' + insigne(3, false, { size: sz || 40, line: c === "dark" ? "#12233F" : "#FFFFFF", mid: c === "dark" ? "#12233F" : "#FFFFFF", bg: c === "dark" ? "#FFFFFF" : "#0A1424" }) +
      '<span class="rqr-wm"><b>RAQUETA</b><span><i></i>RANK</span></span></span>';
  }

  /* ---------- calcul (repris de l'appli : poules, tableaux ; puis Elo en double) ---------- */
  var num = function (v) { var n = Number(String(v == null ? "" : v).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
  var mkey = function (pi, a, b) { return "P" + pi + "__" + a + "__" + b; };
  function poolMatches(pi, ids) { var out = []; for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) out.push({ key: mkey(pi, ids[i], ids[j]), a: ids[i], b: ids[j] }); return out; }
  var validRes = function (r) { return !!r && r.a != null && r.b != null && r.a !== "" && r.b !== "" && num(r.a) !== num(r.b) && (!r.sets || r.done); };
  function standings(t, pi) {
    var ids = t.pools[pi].ids, m = t.m || {}, tm = t.teams || {}, rows = {};
    ids.forEach(function (id) { rows[id] = { id: id, j: 0, w: 0, l: 0, pf: 0, pa: 0 }; });
    poolMatches(pi, ids).forEach(function (x) { var r = m[x.key]; if (!validRes(r)) return; var a = num(r.a), b = num(r.b); rows[x.a].j++; rows[x.b].j++; rows[x.a].pf += a; rows[x.a].pa += b; rows[x.b].pf += b; rows[x.b].pa += a; if (a > b) { rows[x.a].w++; rows[x.b].l++; } else { rows[x.b].w++; rows[x.a].l++; } });
    var rate = function (r) { return r.j ? r.w / r.j : 0; }, ga = function (r) { return r.j ? (r.pf - r.pa) / r.j : 0; }, seed = function (r) { return (tm[r.id] && tm[r.id].seed) || 99; };
    return Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (x, y) { return (y.w - x.w) || (rate(y) - rate(x)) || (ga(y) - ga(x)) || (seed(x) - seed(y)); });
  }
  function natSets(r) { var a = 0, b = 0; for (var i = 1; i <= 3; i++) { var x = r && r["a" + i], y = r && r["b" + i]; var ok = x != null && y != null && x !== "" && y !== ""; if (a === 2 || b === 2 || !ok || num(x) === num(y)) continue; if (num(x) > num(y)) a++; else b++; } return { a: a, b: b, done: a === 2 || b === 2 }; }
  function seedOrder(P) { var o = [1]; while (o.length < P) { var n = o.length * 2; o = [].concat.apply([], o.map(function (s) { return [s, n + 1 - s]; })); } return o; }
  function winnerOf(m) { if (!m) return null; if (m.bye) return m.a || m.b; if (m.a && m.b && validRes(m.res)) return num(m.res.a) > num(m.res.b) ? m.a : m.b; return null; }
  function loserOf(m) { if (!m || m.bye) return null; if (m.a && m.b && validRes(m.res)) return num(m.res.a) > num(m.res.b) ? m.b : m.a; return null; }
  function koRes(t, prefix, raw) { if (!raw) return null; if (!(t && t.kosets && prefix === "M")) return raw; var s = natSets(raw); return { a: s.a, b: s.b, sets: raw, done: s.done }; }
  function bracketFrom(seeds, prefix, t) {
    var m = seeds.length; if (m < 2) return null; var res = t.m || {}, P = 2; while (P < m) P *= 2; var order = seedOrder(P), R = Math.log2(P), rounds = [];
    for (var r = 0; r < R; r++) { var ms = [], cnt = P / Math.pow(2, r + 1); for (var k = 0; k < cnt; k++) { var a = null, b = null, bye = false;
      if (r === 0) { var s1 = order[2 * k], s2 = order[2 * k + 1]; a = s1 <= m ? seeds[s1 - 1] : null; b = s2 <= m ? seeds[s2 - 1] : null; bye = !(a && b); } else { a = winnerOf(rounds[r - 1][2 * k]); b = winnerOf(rounds[r - 1][2 * k + 1]); }
      var key = prefix + "__" + r + "__" + k; ms.push({ key: key, a: a, b: b, bye: bye, res: koRes(t, prefix, res[key]) }); } rounds.push(ms); }
    var all = [].concat.apply([], rounds);
    if (R >= 2 && rounds[R - 2].every(function (x) { return !x.bye; })) { var k2 = prefix + "__P"; all.push({ key: k2, a: loserOf(rounds[R - 2][0]), b: loserOf(rounds[R - 2][1]), res: koRes(t, prefix, res[k2]) }); }
    return all;
  }
  function brackets(t) {
    var rows = []; t.pools.forEach(function (p, pi) { standings(t, pi).forEach(function (r, rank) { rows.push({ id: r.id, pi: pi, rank: rank, rate: r.j ? r.w / r.j : 0, ga: r.j ? (r.pf - r.pa) / r.j : 0, seed: (t.teams && t.teams[r.id] && t.teams[r.id].seed) || 99 }); }); });
    var cmp = function (a, b) { return (b.rate - a.rate) || (b.ga - a.ga) || (a.seed - b.seed); }, q = Math.max(1, t.qual || 2), main = [];
    for (var r = 0; r < q; r++) main = main.concat(rows.filter(function (x) { return x.rank === r; }).sort(cmp).map(function (x) { return x.id; }));
    var cons = rows.filter(function (x) { return x.rank >= q; }).sort(function (a, b) { return (a.rank - b.rank) || cmp(a, b); }).map(function (x) { return x.id; });
    if (t.pools.length === 2 && q === 2) { var S = [standings(t, 0).map(function (r) { return r.id; }), standings(t, 1).map(function (r) { return r.id; })];
      if (S[0].length >= 2 && S[1].length >= 2 && S[0].length <= 4 && S[1].length <= 4) { main = [S[0][0], S[1][0], S[0][1], S[1][1]]; var A = S[0], B = S[1];
        if (A[3] && B[3]) cons = [A[2], B[2], A[3], B[3]]; else if (B[3] && A[2]) cons = [B[2], A[2], B[3]]; else if (A[3] && B[2]) cons = [A[2], B[2], A[3]]; else cons = [A[2], B[2]].filter(Boolean); } }
    return (bracketFrom(main, "M", t) || []).concat(bracketFrom(cons, "C", t) || []);
  }
  var MOIS = { janvier: 0, "février": 1, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, "août": 7, aout: 7, septembre: 8, octobre: 9, novembre: 10, "décembre": 11, decembre: 11 };
  function dayMs(s, h) { var m = /(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/i.exec(s || ""); if (!m) return 0; var d = new Date(+m[3], MOIS[m[2].toLowerCase()] || 0, +m[1]); var hm = /(\d{1,2})[:h](\d{2})?/.exec(h || ""); if (hm) d.setHours(+hm[1], +(hm[2] || 0)); return d.getTime(); }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
  function games() {
    var byName = {}, out = []; players.forEach(function (p) { byName[norm((p.first || "") + " " + (p.last || ""))] = p.id; });
    var pid = function (n) { return byName[norm(n)] || ("nom:" + n); };
    Object.keys(tours).forEach(function (tid) { var t = tours[tid]; if (!t || !t.teams) return;
      t = Object.assign({}, t, { pools: (t.pools || []).filter(function (p) { return p && p.ids && p.ids.length; }) });
      var tm = function (id) { var x = t.teams[id]; return x ? [x.p1, x.p2] : null; }, ts = t.ts || {}, base = dayMs(t.date), ord = 0;
      var add = function (key, a, b, sa, sb) { var A = tm(a), B = tm(b); if (!A || !B) return; out.push({ comp: "open", ko: /^M__/.test(key), lab: (t.place || t.name || "Open"), t: (ts[key] && ts[key].s) || base + ord, A: A, B: B, win: sa > sb ? "A" : "B" }); };
      t.pools.forEach(function (p, pi) { poolMatches(pi, p.ids).forEach(function (x) { var r = (t.m || {})[x.key]; ord++; if (validRes(r)) add(x.key, x.a, x.b, num(r.a), num(r.b)); }); });
      if (t.pools.length) brackets(t).forEach(function (m) { ord++; if (!m.bye && m.a && m.b && validRes(m.res)) add(m.key, m.a, m.b, num(m.res.a), num(m.res.b)); });
    });
    var a = nat && nat.teams ? nat : null;
    if (a) { var res = a.res || {}, nts = a.ts || {}; (a.days || []).forEach(function (day, di) { if (!day) return; (day.ms || []).forEach(function (m, mi) { if (!m) return; var r = res[m.id]; if (!r || r.f) return; var s = natSets(r); if (!s.done) return; var ta = a.teams[m.a], tb = a.teams[m.b]; if (!ta || !tb) return;
      out.push({ comp: "nat", lab: "National A", t: (nts[m.id] && nts[m.id].s) || dayMs(day.date, m.h) || (di * 1e6 + mi), A: [(ta.pid1||pid(ta.p1)), (ta.pid2||pid(ta.p2))], B: [(tb.pid1||pid(tb.p1)), (tb.pid2||pid(tb.p2))], win: s.a > s.b ? "A" : "B" }); }); }); }
    return out.sort(function (x, y) { return x.t - y.t; });
  }
  function compute() {
    var R = {}, S = {}, H = {};
    var get = function (p) { if (!(p in R)) { R[p] = cfg.base; S[p] = { j: 0, v: 0, d: 0, last: 0, lt: 0, back: false, rj: 0 }; H[p] = []; } return R[p]; };
    /* inactivité (même règle que /v2/forme.html) : au-delà de cfg.inM mois sans partie, l'avance sur la cote de départ baisse de cfg.dec % par mois en plus, jusqu'à revenir à la cote de départ au plus */
    var idle = function (p, t) { var x = S[p]; if (!x.lt) return 0; var m = Math.floor((t - x.lt) / MO) - cfg.inM; return m > 0 ? m : 0; };
    var decay = function (p, m) { var gap = R[p] - cfg.base; if (m <= 0 || gap <= 0) return; R[p] = cfg.base + gap * Math.max(0, 1 - m * cfg.dec / 100); };
    games().forEach(function (g) {
      g.A.concat(g.B).forEach(function (p) { get(p); var m = idle(p, g.t); if (m > 0) { decay(p, m); S[p].back = true; S[p].rj = 0; } });
      var ma = (get(g.A[0]) + get(g.A[1])) / 2, mb = (get(g.B[0]) + get(g.B[1])) / 2, e = 1 / (1 + Math.pow(10, (mb - ma) / 400)), res = g.win === "A" ? 1 : 0;
      var d = cfg.k * (g.comp === "nat" ? cfg.wNat : (g.ko ? cfg.wOpenKO : cfg.wOpen)) * (res - e);
      g.A.forEach(function (p) { R[p] += d; S[p].j++; S[p][res ? "v" : "d"]++; S[p].last = d; S[p].lt = g.t; S[p].rj++; H[p].push({ c: R[p], d: d, w: !!res, opp: g.B, lab: g.lab, t: g.t, e: e }); });
      g.B.forEach(function (p) { R[p] -= d; S[p].j++; S[p][res ? "d" : "v"]++; S[p].last = -d; S[p].lt = g.t; S[p].rj++; H[p].push({ c: R[p], d: -d, w: !res, opp: g.A, lab: g.lab, t: g.t, e: 1 - e }); });
    });
    var now = Date.now(); Object.keys(R).forEach(function (p) { var mo = Math.floor((now - S[p].lt) / MO); if (S[p].lt && mo >= cfg.inM) S[p].inact = mo; decay(p, idle(p, now)); });
    var ids = Object.keys(R).filter(function (p) { return p.indexOf("nom:") !== 0; }).sort(function (a, b) { return R[b] - R[a]; });
    /* classés : 5 parties ou plus, actifs, et 5 parties rejouées après un retour d'inactivité */
    var rank = {}, n = 0; ids.forEach(function (p) { var x = S[p]; if (x.j >= 5 && !x.inact && (!x.back || x.rj >= 5)) rank[p] = ++n; });
    OUT = { R: R, S: S, H: H, ids: ids, rank: rank };
  }

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById("rqr-css")) return;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700;800&family=Saira+Stencil+One&family=JetBrains+Mono:wght@600;700&display=swap"; document.head.appendChild(l);
    var s = document.createElement("style"); s.id = "rqr-css";
    s.textContent = [
      ".rqr-pf2 .rqr-card{margin:0 0 22px;border:1px solid #263B5E}",
      ".rqr-blur .rqr-l5{display:none}",
      ".rqr-nx{background:#152844;border-radius:18px;padding:16px 18px;display:grid;gap:12px;border:1px solid #2C4268}",
      ".rqr-nxh b{display:block;font:700 16px Inter,system-ui,sans-serif;overflow-wrap:anywhere}.rqr-nxh small{display:block;color:#9FB2D0;font-size:13px;margin-top:3px}",
      ".rqr-nxp{display:grid;grid-template-columns:auto auto;justify-content:space-between;align-items:baseline;gap:6px}.rqr-nxp span{color:#9FB2D0;font-size:13px}.rqr-nxp b{font:700 22px 'JetBrains Mono',monospace}",
      ".rqr-nxp i{grid-column:1/-1;display:block;height:8px;border-radius:99px;background:#B3261E;overflow:hidden}.rqr-nxp em{display:block;height:100%;background:#2E6BFF}",
      ".rqr-nxs{display:grid;grid-template-columns:1fr 1fr;gap:10px}.rqr-nxs div{background:#0F1E36;border-radius:12px;padding:10px 12px}.rqr-nxs span{display:block;color:#9FB2D0;font-size:12px;text-transform:uppercase;letter-spacing:.1em}",
      ".rqr-nxs b{display:block;font:700 22px 'JetBrains Mono',monospace;margin-top:4px}.rqr-nxs small{color:#9FB2D0;font:600 13px 'JetBrains Mono',monospace}",
      ".rqr-card{--rq-bg:#0A1424;--rq-c2:#152844;--rq-mut:#9FB2D0;background:var(--rq-bg);color:#fff;border-radius:22px;padding:18px 20px;margin:18px 0;display:grid;gap:14px;position:relative;overflow:hidden;font-family:Inter,system-ui,sans-serif}",
      ".rqr-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}",
      ".rqr-logo{display:inline-flex;align-items:center;gap:12px;text-decoration:none;color:inherit}",
      ".rqr-wm{display:grid;gap:5px;line-height:1}.rqr-wm b{font:400 22px 'Saira Stencil One',sans-serif;letter-spacing:.08em}",
      ".rqr-wm span{display:flex;align-items:center;gap:8px;font:600 10px Unbounded,sans-serif;letter-spacing:.5em}.rqr-wm i{display:block;width:16px;height:3px;background:#FF3047}",
      ".rqr-tag{font:700 11px Inter,system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;padding:5px 10px;border-radius:999px;background:#FFE45C;color:#0A1424}",
      ".rqr-tag.adm{background:#2C4268;color:#fff}",
      ".rqr-body{display:grid;grid-template-columns:auto 1fr auto;gap:16px;align-items:center;background:var(--rq-c2);border-radius:16px;padding:14px 16px}",
      ".rqr-g b{display:block;font:700 18px Unbounded,sans-serif}.rqr-g small{display:block;color:var(--rq-mut);font-size:13px;margin-top:3px}",
      ".rqr-v{text-align:right}.rqr-v b{display:block;font:700 30px 'JetBrains Mono',monospace;line-height:1}.rqr-v small{display:block;font:600 13px 'JetBrains Mono',monospace;margin-top:5px}",
      ".rqr-up{color:#2FD27A}.rqr-dn{color:#FF6B7C}",
      ".rqr-blur .rqr-body,.rqr-blur .rqr-fake{filter:blur(7px);user-select:none;pointer-events:none}",
      ".rqr-k{display:block;font:700 11px Inter,system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#9FB2D0;margin-bottom:4px}",
      ".rqr-hero2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center;background:#152844;border-radius:18px;padding:16px 18px}",
      ".rqr-id{display:flex;align-items:center;gap:14px;min-width:0}.rqr-gn{display:block;font:700 26px Unbounded,sans-serif;line-height:1.05}.rqr-id small{display:block;color:#9FB2D0;font-size:13px;margin-top:6px}",
      ".rqr-big{text-align:right}.rqr-big b{display:block;font:700 52px 'JetBrains Mono',monospace;line-height:1;letter-spacing:-.03em}.rqr-big small{display:block;font:700 13px 'JetBrains Mono',monospace;margin-top:8px}",
      ".rqr-evo{background:#152844;border-radius:18px;padding:16px 18px 10px}",
      ".rqr-ch{display:block;width:100%;height:120px;margin:4px 0 8px}",
      ".rqr-l5{list-style:none;margin:0;padding:0;display:grid}",
      ".rqr-l5 li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 0;border-top:1px solid #263B5E}",
      ".rqr-l5 i{font-style:normal;font:800 13px Inter,system-ui,sans-serif;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;color:#fff}",
      ".rqr-l5 .v i{background:#1E8C4E}.rqr-l5 .d i{background:#B3261E}",
      ".rqr-l5 b{display:block;font:700 15px Inter,system-ui,sans-serif;overflow-wrap:anywhere}.rqr-l5 small{color:#9FB2D0;font-size:12px}",
      ".rqr-l5 em{font:700 16px 'JetBrains Mono',monospace;font-style:normal}",
      "@media(max-width:560px){.rqr-hero2{grid-template-columns:1fr}.rqr-big{text-align:left}.rqr-big b{font-size:44px}}",
      ".rqr-bw{position:relative}.rqr-soon{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:700 14px Unbounded,sans-serif;letter-spacing:.06em}",
      ".rqr-soon span{background:rgba(10,20,36,.82);padding:8px 14px;border-radius:999px}",
      ".rqr-more{color:#FFE45C;font-weight:700;font-size:14px;text-decoration:none}",
      "@media(max-width:520px){.rqr-body{grid-template-columns:auto 1fr}.rqr-v{grid-column:1/-1;text-align:left}}",
      /* page Club 30 */
      ".rqr-page{max-width:1040px;margin:0 auto;padding:22px 16px 40px;display:grid;gap:22px;font-family:Nunito,Inter,system-ui,sans-serif}",
      ".rqr-hero{background:#0A1424;color:#fff;border-radius:32px;padding:30px 26px;display:grid;gap:14px}",
      ".rqr-hero .rqr-wm b{font-size:34px}.rqr-hero .rqr-wm span{font-size:13px}",
      ".rqr-hero p{margin:0;color:#C9D3E3;font-size:16px;line-height:1.55;max-width:680px}",
      ".rqr-sec{background:#1A4238;color:#F3EADB;border-radius:28px;padding:22px}",
      ".rqr-sec h2{margin:0 0 6px;font:600 22px Fredoka,Nunito,sans-serif;text-transform:lowercase}",
      ".rqr-sec>p{margin:0 0 14px;color:#D9CDB8;line-height:1.5}",
      ".rqr-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}",
      ".rqr-steps div{background:#12302A;border-radius:20px;padding:14px 16px}.rqr-steps b{display:block;font:600 17px Fredoka,Nunito,sans-serif;color:#DCA748;margin-bottom:4px}.rqr-steps span{font-size:15px;line-height:1.45}",
      ".rqr-grades{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;background:#0A1424;border-radius:22px;padding:18px 10px}",
      ".rqr-grades div{display:grid;justify-items:center;gap:6px;text-align:center;color:#fff}.rqr-grades b{font:700 14px Unbounded,sans-serif}.rqr-grades small{font:600 11px 'JetBrains Mono',monospace;color:#9FB2D0}",
      "@media(max-width:560px){.rqr-grades{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:16px}}",
      ".rqr-tab{position:relative;background:#0A1424;border-radius:22px;padding:8px;overflow:hidden}",
      ".rqr-row{display:grid;grid-template-columns:34px 40px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 10px;border-radius:14px;color:#fff;text-decoration:none}",
      ".rqr-rech{padding:16px 10px 6px;font:700 12px Inter,system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#FFE45C}",
      ".rqr-row:nth-child(odd){background:#122039}.rqr-row .n{font:700 15px 'JetBrains Mono',monospace;color:#9FB2D0;text-align:right}",
      ".rqr-row .p b{display:block;font:700 15px Unbounded,sans-serif;overflow-wrap:anywhere}.rqr-row .p small{color:#9FB2D0;font-size:12px}",
      ".rqr-row .c{text-align:right;font:700 17px 'JetBrains Mono',monospace}.rqr-row .c small{display:block;font-size:12px}",
      ".rqr-tab.rqr-blur .rqr-rows{filter:blur(6px);user-select:none;pointer-events:none}",
      ".rqr-tab .rqr-soon{color:#fff}",
      "@media print{.rqr-card,.rqr-page{display:none!important}}"
    ].join("\n");
    document.head.appendChild(s);
  }
  var show = function () { return RQR_PUBLIC || isAdm; };

  /* ---------- carte sur une fiche joueur ---------- */
  /* prochaine partie d'un joueur : National A (journées à venir) ou poules d'Open déjà tirées */
  function nextGame(pid) {
    var byName = {}; players.forEach(function (p) { byName[norm((p.first || "") + " " + (p.last || ""))] = p.id; });
    var pidOf = function (n) { return byName[norm(n)] || ("nom:" + n); }, best = null, now = Date.now() - 6 * 3600e3;
    var cand = function (t, A, B, lab, when, w) { if (A.indexOf(pid) < 0 && B.indexOf(pid) < 0) return; if (t && t < now) return; if (!best || (t || 9e15) < (best.t || 9e15)) best = { t: t, mine: A.indexOf(pid) >= 0 ? A : B, opp: A.indexOf(pid) >= 0 ? B : A, lab: lab, when: when, w: w }; };
    var a = nat && nat.teams ? nat : null;
    if (a) { var res = a.res || {}; (a.days || []).forEach(function (day, di) { if (!day) return; (day.ms || []).forEach(function (m) { if (!m || !m.a || !m.b) return; var r = res[m.id]; if (r && (r.f || natSets(r).done)) return; var ta = a.teams[m.a], tb = a.teams[m.b]; if (!ta || !tb) return;
      cand(dayMs(day.date, m.h), [(ta.pid1||pidOf(ta.p1)), (ta.pid2||pidOf(ta.p2))], [(tb.pid1||pidOf(tb.p1)), (tb.pid2||pidOf(tb.p2))], "National A · " + (ta.name || "") + " – " + (tb.name || ""), (day.date || "") + (m.h ? " · " + m.h.replace(":", " h ") : ""), cfg.wNat); }); }); }
    Object.keys(tours).forEach(function (tid) { var t = tours[tid]; if (!t || !t.teams || !t.pools) return; var base = dayMs(t.date), ord = 0;
      t.pools.forEach(function (p, pi) { if (!p || !p.ids) return; poolMatches(pi, p.ids).forEach(function (x) { ord++; if (validRes((t.m || {})[x.key])) return; var A = t.teams[x.a], B = t.teams[x.b]; if (!A || !B) return;
        cand(base ? base + ord : 0, [A.p1, A.p2], [B.p1, B.p2], (t.name || "Open") + " · poule " + String.fromCharCode(65 + pi), t.date || "", cfg.wOpen); }); }); });
    return best;
  }
  function forecast(pid) {
    var g = nextGame(pid); if (!g) return "";
    var r = function (p) { return OUT.R[p] != null ? OUT.R[p] : cfg.base; }, ma = (r(g.mine[0]) + r(g.mine[1])) / 2, mb = (r(g.opp[0]) + r(g.opp[1])) / 2;
    var e = 1 / (1 + Math.pow(10, (mb - ma) / 400)), win = cfg.k * g.w * (1 - e), loss = -cfg.k * g.w * e, c = r(pid);
    var partner = g.mine[0] === pid ? g.mine[1] : g.mine[0];
    var oppTxt = g.opp.map(function (p) { return lastName(p) + " (" + fr(r(p)) + ")"; }).join(" / ");
    return '<div class="rqr-nx"><span class="rqr-k">Prochaine partie · prévision</span><div class="rqr-nxh"><b>Avec ' + esc(lastName(partner) + " (" + fr(r(partner)) + ")") + " contre " + esc(oppTxt) + '</b><small>' + esc(g.lab) + (g.when ? " · " + esc(g.when) : "") + '</small></div>' +
      '<div class="rqr-nxp"><span>Chances de victoire</span><b>' + Math.round(e * 100) + ' %</b><i><em style="width:' + Math.round(e * 100) + '%"></em></i></div>' +
      '<div class="rqr-nxs"><div><span>Si victoire</span><b class="rqr-up">▲ ' + sg(win).replace("+", "+") + "</b><small>→ " + fr(c + win) + '</small></div><div><span>Si défaite</span><b class="rqr-dn">▼ ' + sg(loss) + "</b><small>→ " + fr(c + loss) + "</small></div></div></div>";
  }
  function lastName(id) { if (id.indexOf("nom:") === 0) return id.slice(4).split(" ").pop(); var x = players.filter(function (q) { return q.id === id; })[0]; return x ? (x.last || x.name || "") : ""; }
  function chart(pts) {
    /* pts : cotes successives (départ puis après chaque partie) */
    var W = 320, Hh = 110, pad = 18, mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts); if (mx - mn < 20) { var m = (mx + mn) / 2; mn = m - 10; mx = m + 10; }
    var X = function (i) { return pad + i * (W - 2 * pad) / Math.max(1, pts.length - 1); }, Y = function (v) { return Hh - pad - (v - mn) * (Hh - 2 * pad) / (mx - mn); };
    var line = pts.map(function (v, i) { return X(i).toFixed(1) + "," + Y(v).toFixed(1); }).join(" ");
    var area = "M" + X(0) + "," + (Hh - 4) + " L" + line.split(" ").join(" L") + " L" + X(pts.length - 1) + "," + (Hh - 4) + " Z";
    var up = pts[pts.length - 1] >= pts[0], col = up ? "#2FD27A" : "#FF6B7C";
    /* points dessinés en traits de longueur nulle à bouts ronds : ils restent ronds et nets quelle que soit la largeur */
    var dot = function (x, y, w, c) { return '<line x1="' + x + '" y1="' + y + '" x2="' + x + '" y2="' + y + '" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" vector-effect="non-scaling-stroke"/>'; };
    var dots = pts.map(function (v, i) { var x = X(i).toFixed(1), y = Y(v).toFixed(1); return i === pts.length - 1 ? dot(x, y, 14, "#FFE45C") : dot(x, y, 11, col) + dot(x, y, 5, "#152844"); }).join("");
    return '<svg class="rqr-ch" viewBox="0 0 ' + W + " " + Hh + '" preserveAspectRatio="none" shape-rendering="geometricPrecision" aria-hidden="true"><path d="' + area + '" fill="' + col + '" fill-opacity=".12"/><polyline points="' + line + '" fill="none" stroke="' + col + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' + dots + "</svg>";
  }
  function rich(c, rank, s, g, last5, startC) {
    var pts = [startC].concat(last5.map(function (x) { return x.c; })), tot = pts[pts.length - 1] - pts[0];
    var chips = last5.slice().reverse().map(function (x) { return '<li class="' + (x.w ? "v" : "d") + '"><i>' + (x.w ? "V" : "D") + '</i><span><b>' + esc(x.opp.map(lastName).join(" / ")) + "</b><small>" + esc(x.lab) + " · chances " + Math.round(x.e * 100) + ' %</small></span><em class="' + (x.d >= 0 ? "rqr-up" : "rqr-dn") + '">' + sg(x.d) + "</em></li>"; }).join("");
    return '<div class="rqr-hero2"><div class="rqr-id">' + insigne(g.g, g.star, { size: 64, bg: "#0F1E36", line: "#3A4E73" }) + '<div><span class="rqr-k">Grade</span><b class="rqr-gn">' + esc(g.n) + '</b><small>' + (rank ? rank + (rank === 1 ? "er" : "e") + " du classement" : s.inact ? "En sommeil · " + s.inact + " mois sans partie" : s.back ? "De retour · reclassé après 5 parties (" + s.rj + "/5)" : "Pas encore classé (" + s.j + "/5 parties)") + " · " + s.j + " partie" + (s.j > 1 ? "s" : "") + ' · <span style="white-space:nowrap">' + s.v + " V – " + s.d + ' D</span></small></div></div>' +
      '<div class="rqr-big"><span class="rqr-k">Cote</span><b>' + fr(c) + '</b><small class="' + (tot >= 0 ? "rqr-up" : "rqr-dn") + '">' + (tot >= 0 ? "▲ " : "▼ ") + sg(tot) + " sur les " + last5.length + " dernières parties</small></div></div>" +
      '<div class="rqr-evo"><span class="rqr-k">Évolution sur les ' + last5.length + " dernières parties</span>" + chart(pts) + '<ul class="rqr-l5">' + chips + "</ul></div>";
  }
  function card(pid, link) {
    var real = show() && OUT && OUT.R[pid] != null, h;
    if (show() && OUT && OUT.R[pid] == null) {
      h = '<div class="rqr-body"><div>' + insigne(0, false, { size: 44, bg: "#0F1E36", line: "#3A4E73" }) + '</div><div class="rqr-g"><b>Pas encore classé</b><small>Aucune partie prise en compte</small></div><div></div></div>' + forecast(pid);
    } else if (real) {
      var c = OUT.R[pid], s = OUT.S[pid], g = grade(c, s.j), hist = OUT.H[pid] || [], l5 = hist.slice(-5), st0 = hist.length > l5.length ? hist[hist.length - l5.length - 1].c : cfg.base;
      h = rich(c, OUT.rank[pid], s, g, l5, st0) + forecast(pid);
      if (false) h = '<div class="rqr-body"><div>' + insigne(g.g, g.star, { size: 44, bg: "#0F1E36", line: "#3A4E73" }) + '</div><div class="rqr-g"><b>' + esc(g.n) + '</b><small>' + OUT.rank[pid] + (OUT.rank[pid] === 1 ? "er" : "e") + " du classement · " + s.j + " partie" + (s.j > 1 ? "s" : "") + " · " + s.v + " V – " + s.d + ' D</small></div><div class="rqr-v"><b>' + fr(c) + '</b><small class="' + (s.last >= 0 ? "rqr-up" : "rqr-dn") + '">' + (s.last >= 0 ? "▲ " : "▼ ") + sg(s.last) + "</small></div></div>";
    } else {
      /* aperçu flouté : valeurs fictives, rien de réel dans la page */
      h = '<div class="rqr-body" aria-hidden="true"><div>' + insigne(2, false, { size: 44, bg: "#0F1E36", line: "#3A4E73" }) + '</div><div class="rqr-g"><b>Confirmé</b><small>8e du classement · 12 parties</small></div><div class="rqr-v"><b>1 0··</b><small class="rqr-up">▲ +0,0</small></div></div><div class="rqr-soon"><span>Bientôt disponible</span></div>';
      var fk = [{ c: 1012, d: 12, w: true, opp: ["nom:Joueur A", "nom:Joueur B"], lab: "Open", e: .5 }, { c: 998, d: -14, w: false, opp: ["nom:Joueur C", "nom:Joueur D"], lab: "Open", e: .55 }, { c: 1014, d: 16, w: true, opp: ["nom:Joueur E", "nom:Joueur F"], lab: "National A", e: .45 }, { c: 1027, d: 13, w: true, opp: ["nom:Joueur G", "nom:Joueur H"], lab: "National A", e: .6 }, { c: 1041, d: 14, w: true, opp: ["nom:Joueur I", "nom:Joueur J"], lab: "Open", e: .52 }];
      h = '<div class="rqr-bw"><div class="rqr-fake" aria-hidden="true">' + rich(1041, 8, { j: 12, v: 8, d: 4 }, GRADES[2], fk, 1000) + '</div><div class="rqr-soon"><span>Bientôt disponible</span></div></div>';
    }
    return '<section class="rqr-card' + (show() ? "" : " rqr-blur") + '" aria-label="Raqueta Rank"><div class="rqr-top">' + logo("light", 40) + (isAdm && !RQR_PUBLIC ? '<span class="rqr-tag adm">Visible par l\'admin seulement</span>' : !show() ? '<span class="rqr-tag">Bientôt</span>' : "") + "</div>" + h + (link ? '<a class="rqr-more" href="#club30-raqueta">Comment marche le Raqueta Rank ?</a>' : "") + "</section>";
  }
  function put(host, after, html) {
    var old = host.querySelector(":scope > .rqr-card, :scope > .rqr-wrap");
    if (old && old._h === html) return;
    if (old) old.remove();
    var d = document.createElement("div"); d.className = "rqr-wrap"; d.innerHTML = html; d._h = html;
    if (after && after.parentNode === host) host.insertBefore(d, after.nextSibling); else host.appendChild(d);
  }
  function decoFF() {
    var m = /^#joueur-([A-Za-z0-9_-]+)$/.exec(location.hash || ""), body = document.getElementById("pfBody"); if (!m || !body || !body.firstElementChild) return;
    /* joueur inconnu, ou liste pas encore arrivée : pas de carte */
    if (!players.some(function (p) { return p.id === m[1]; })) { var w0 = body.querySelector(".rqr-wrap"); if (w0) w0.remove(); return; }
    var html = card(m[1], true), main = body.querySelector(".pf2-main");
    if (main) {
      /* fiche joueur actuelle (pf2) : la carte en tête du contenu, avant les attributs */
      var stray = body.querySelector(":scope > .rqr-wrap"); if (stray) stray.remove();
      var old = main.querySelector(":scope > .rqr-wrap");
      if (old && old._h === html && old === main.firstElementChild) return;
      if (old) old.remove();
      var d = document.createElement("div"); d.className = "rqr-wrap rqr-pf2"; d.innerHTML = html; d._h = html; main.insertBefore(d, main.firstChild); return;
    }
    put(body, body.querySelector(":scope > .mj-pf") || body.firstElementChild, card(m[1], true));
  }
  function decoC30() {
    var h = location.hash || "", m = /^#club30-joueur-(.+)$/.exec(h), main = document.querySelector("#v-c30 .c30-main");
    if (main) nav();
    if (/^#club30-raqueta$/.test(h)) { page(); return; }
    if (!m || !main) return; var id = decodeURIComponent(m[1]); if (/^pps-/.test(id)) return;
    var pf = main.querySelector(":scope > section.c30-pf"); if (!pf) return;
    var html = '<div class="c30-w">' + card(id, true) + "</div>";
    var old = main.querySelector(":scope > .rqr-wrap"); if (old && old._h === html) return; if (old) old.remove();
    var d = document.createElement("div"); d.className = "rqr-wrap"; d.innerHTML = html; d._h = html; pf.parentNode.insertBefore(d, pf.nextSibling);
  }
  /* lien « Raqueta Rank » dans le menu du Club 30 */
  function nav() {
    var n = document.querySelector("#v-c30 .c30-nav"); if (!n) return;
    var a = n.querySelector(".rqr-nav");
    if (!a) { a = document.createElement("a"); a.className = "rqr-nav"; a.href = "#club30-raqueta"; a.textContent = "Raqueta Rank"; n.appendChild(a); }
    var on = location.hash === "#club30-raqueta";
    Array.prototype.forEach.call(n.querySelectorAll("a"), function (x) { if (x === a) { if (on) x.setAttribute("aria-current", "page"); else x.removeAttribute("aria-current"); } else if (on) x.removeAttribute("aria-current"); });
  }
  /* ---------- page dédiée du Club 30 ---------- */
  function pageHtml() {
    var gr = GRADES.map(function (g) { return "<div>" + insigne(g.g, g.star, { size: 48, bg: "#16243A", line: "#3A4E73" }) + "<b>" + esc(g.n) + "</b><small>" + esc(g.txt) + "</small></div>"; }).join("");
    var rows;
    if (show() && OUT) {
      var rowOf = function (p) { var x = players.filter(function (q) { return q.id === p; })[0] || {}, c = OUT.R[p], s = OUT.S[p], g = grade(c, s.j);
        return '<a class="rqr-row" href="#club30-joueur-' + encodeURIComponent(p) + '"><span class="n">' + (OUT.rank[p] || (OUT.S[p].inact ? "z" : "R")) + "</span>" + insigne(g.g, g.star, { size: 30, bg: "#0F1E36", line: "#3A4E73" }) + '<span class="p"><b>' + esc(((x.first || "") + " " + (x.last || "")).trim() || p) + "</b><small>" + esc(g.n) + " · " + s.j + ' parties</small></span><span class="c">' + fr(c) + '<small class="' + (s.last >= 0 ? "rqr-up" : "rqr-dn") + '">' + (s.last >= 0 ? "▲ " : "▼ ") + sg(s.last) + "</small></span></a>"; };
      var ranked = OUT.ids.filter(function (p) { return OUT.rank[p]; }), rec = OUT.ids.filter(function (p) { return !OUT.rank[p] && !OUT.S[p].inact; }), ina = OUT.ids.filter(function (p) { return OUT.S[p].inact; });
      rows = ranked.map(rowOf).join("") + (rec.length ? '<div class="rqr-rech">Recrues · pas encore classées</div>' + rec.map(rowOf).join("") : "") + (ina.length ? '<div class="rqr-rech">En sommeil · plus de ' + cfg.inM + " mois sans partie</div>" + ina.map(rowOf).join("") : "");
    } else {
      var fake = ["Confirmé", "Élite", "Espoir", "Confirmé", "Élite", "Espoir"];
      rows = fake.map(function (g, i) { return '<div class="rqr-row"><span class="n">' + (i + 1) + "</span>" + insigne(i % 3 + 1, false, { size: 30, bg: "#0F1E36", line: "#3A4E73" }) + '<span class="p"><b>Joueur ' + (i + 1) + "</b><small>" + g + ' · 10 parties</small></span><span class="c">1 0··<small class="rqr-up">▲ +0,0</small></span></div>'; }).join("");
    }
    return '<div class="rqr-page"><div class="rqr-hero">' + logo("light", 64) +
      "<p>La cote de forme des joueurs de frontenis. Chaque partie la fait monter ou descendre : battre une équipe mieux cotée rapporte beaucoup, battre une équipe moins bien cotée rapporte peu.</p>" +
      (isAdm && !RQR_PUBLIC ? '<div><span class="rqr-tag adm">Classement visible par l\'admin seulement</span></div>' : "") + "</div>" +
      '<section class="rqr-sec"><h2>comment ça marche</h2><div class="rqr-steps">' +
      "<div><b>Une cote de départ</b><span>Chaque joueur commence à " + fr(cfg.base) + ".</span></div>" +
      "<div><b>La moyenne en double</b><span>Avant chaque partie, on fait la moyenne des deux joueurs de chaque équipe : ça donne les chances de victoire.</span></div>" +
      "<div><b>Les exploits rapportent</b><span>Victoire attendue : peu de points. Exploit contre plus fort : beaucoup. L'adversaire perd ce que l'on gagne.</span></div>" +
      "<div><b>Toutes les compétitions</b><span>Circuit Open et Championnat National A comptent.</span></div></div></section>" +
      '<section class="rqr-sec"><h2>les grades</h2><p>Chaque joueur porte un insigne selon sa cote. Les seuils pourront évoluer au fil des saisons.</p><div class="rqr-grades">' + gr + "</div></section>" +
      '<section class="rqr-sec"><h2>le classement</h2>' + (show() ? "" : "<p>Le classement sera dévoilé prochainement.</p>") + '<div class="rqr-tab' + (show() ? "" : " rqr-blur") + '"><div class="rqr-rows">' + rows + "</div>" + (show() ? "" : '<div class="rqr-soon"><span>Bientôt disponible</span></div>') + "</div></section></div>";
  }
  function page() {
    var main = document.querySelector("#v-c30 .c30-main"); if (!main) return;
    var html = pageHtml(); if (main._rq === html && main.querySelector(".rqr-page")) return;
    main._rq = html; main.innerHTML = html;
  }
  /* rubrique Stats de Frontenis France (#raqueta, admin seul pour l'instant) : même page, liens vers les fiches Frontenis */
  function decoStats() {
    var r = document.getElementById("ecRoot"); if (!r || r.dataset.k !== "raqueta" || !OUT) return;
    var html = pageHtml().replace(/#club30-joueur-/g, "#joueur-"); if (r._rq === html) return; r._rq = html; r.innerHTML = html;
  }
  function refresh() { try { compute(); } catch (e) { if (W.console) console.error(e); } decoFF(); decoC30(); decoStats(); }
  var tmr = 0; function soon() { clearTimeout(tmr); tmr = setTimeout(refresh, 120); }

  css();
  F.db.collection("players").onSnapshot(function (sn) { players = sn.docs.map(function (d) { var x = d.data() || {}; x.id = d.id; return x; }); soon(); });
  F.db.collection("tournaments").onSnapshot(function (sn) { var o = {}; sn.docs.forEach(function (d) { o[d.id] = d.data(); }); tours = o; soon(); });
  F.db.collection("nat").onSnapshot(function (sn) { var a = null; sn.docs.forEach(function (d) { if (d.id === "a") a = d.data(); }); nat = a; soon(); });
  F.isAdmin().then(function (ok) {
    isAdm = !!ok; if (!isAdm) { soon(); return; }
    F.readPath("priv/forme_cfg").then(function (v) { v = F.dec(v); if (v && typeof v === "object") cfg = Object.assign({}, DEF, v); soon(); }, function () { soon(); });
  });
  var pf = document.getElementById("pfBody");
  if (pf && W.MutationObserver) new MutationObserver(function (l) { for (var i = 0; i < l.length; i++) { var t = l[i].target; if (t.closest && t.closest(".rqr-wrap")) continue; return decoFF(); } }).observe(pf, { childList: true, subtree: true });
  /* le Club 30 se crée à la demande et redessine sa page : on observe le document pour le retrouver */
  if (W.MutationObserver) new MutationObserver(function () {
    var c = document.getElementById("v-c30"); if (!c || c._rqObs) return; c._rqObs = true;
    new MutationObserver(function () { decoC30(); }).observe(c, { childList: true, subtree: true });
    decoC30();
  }).observe(document.body, { childList: true });
  W.addEventListener("hashchange", function () { decoFF(); setTimeout(decoC30, 60); });
  W.RQR = { grade: grade, insigne: insigne, GRADES: GRADES, data: function () { return OUT; }, stats: decoStats };
})(window);
