# Construit la version « site » de l'appli, branchée sur Firebase.
# usage : python3 build-v2.py <page_source.html> <sortie/index.html> [--prod]
#   sans --prod : version de test (non indexée par Google)
import re, sys, os, time
SRC, OUT = sys.argv[1], sys.argv[2]
PROD = "--prod" in sys.argv
VER = int(time.time())
_ex = os.path.join(os.path.dirname(os.path.abspath(__file__)), "head-extra.html")
EXTRA = open(_ex, encoding="utf-8").read() if os.path.exists(_ex) else ""
SITE = "https://30mfrance.fr/"
DESC = "Frontenis : résultats, classements, Live et palmarès du haut niveau français sur mur à gauche de 30 m."
CFG = ('window.FB_CFG={apiKey:"AIzaSyDRuA3QNFNAgqmspizUsgmJRsKZba9kXN4",'
       'dbUrl:"https://m-france-default-rtdb.europe-west1.firebasedatabase.app",'
       'authUrl:"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",'
       'tokenUrl:"https://securetoken.googleapis.com/v1/token",'
       'adminUid:"el9mE60H7Gb7DYj9IW13HP0FGUq2"};')
head = ('<!doctype html><html lang="fr"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<title>30m FRANCE · Frontenis France</title>'
        '<meta name="description" content="%s">' % DESC +
        ('' if PROD else '<meta name="robots" content="noindex,nofollow">') +
        '<meta property="og:type" content="website"><meta property="og:site_name" content="30m FRANCE"><meta property="og:locale" content="fr_FR">'
        '<meta property="og:title" content="30m FRANCE"><meta property="og:description" content="%s">' % DESC +
        '<meta property="og:url" content="%s"><meta property="og:image" content="%sog.png">' % (SITE, SITE) +
        '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="%sog.png">' % SITE +
        '<meta name="theme-color" content="#0B1628"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">'
        '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="30m FRANCE">'
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">'
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">' +
        (EXTRA if PROD else '') +
        '<script>' + CFG + '</script><script src="/v2/fb.js?v=%d"></script>' % VER +
        '<style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style>'
        '</head><body>\n')
src = open(SRC, encoding="utf-8").read()
i = src.find("<body>")
body = src[i + 6:] if i >= 0 else src
body = re.sub(r"</body>\s*</html>\s*$", "", body.rstrip())
# fichiers du site : chemins absolus (la page vit dans /v2/)
body = re.sub(r'(["\'])medailles/', r'\1/medailles/', body)
body = re.sub(r'(["\'])documents/', r'\1/documents/', body)
body = re.sub(r'(["\'])fronton/', r'\1/fronton/', body)
body = body.replace('"https://nicoterraffpb.github.io/Frontenis-France/"', '"https://30mfrance.fr/"')
body = body.replace("https://nicoterraffpb.github.io/Frontenis-France/", "https://30mfrance.fr/")
body = body.replace('const ES_URL="https://claude.ai/artifact/LE4HTNqmDcFey1LVWgsv3f"', "const ES_URL=location.origin+location.pathname")

# données publiques résumées pour les pages indexables par Google (outil/extraire-seo.py puis outil/pages-seo.py)
SEO_JS = r"""function(){
  var pb=pById(),iso=function(d){return d?d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"):""};
  var P=players.filter(function(p){return p&&p.name}).map(function(p){var d=playerData(p.id)||{};var up=[];try{up=upcoming(p.id)}catch(e){}
    return {id:p.id,name:p.name,club:p.club||"",hand:p.hand||"",age:p.age!=null?p.age:null,bio:p.bio||"",
      lines:(d.lines||[]).map(function(l){return {comp:l.comp,round:l.round,partner:l.partner,opp:l.opp,win:!!l.win,score:l.score,rv:l.rv||""}}),
      stages:(d.stages||[]).map(function(s){return {stage:s.stage,comp:s.comp,place:s.place,pts:s.pts,partner:s.partner}}),
      st:d.st||null,total:d.total||0,rank:d.rank||null,nat:d.nat||null,
      up:up.map(function(x){return {comp:x.comp,round:x.round,opp:x.opp,h:x.h||"",date:iso(x.dobj),loc:x.loc||"",uid:x.uid||""}}),
      photo:/^\/photos\//.test(p.photo||"")?p.photo:"",
      regs:tournaments.filter(function(t){return t&&t.stage}).map(function(t){var L=t.pools&&t.teams?Object.keys(t.teams).map(function(k){return t.teams[k]}):liveTeams(t),m=L.find(function(q){return q.p1===p.id||q.p2===p.id});return m?{stage:t.stage,partner:pname(pb,m.p1===p.id?m.p2:m.p1)}:null}).filter(Boolean)}});
  var T=tournaments.filter(function(t){return t&&t.stage}).slice().sort(function(a,b){return (a.stage||0)-(b.stage||0)}).map(function(t){
    var pl=null;try{pl=tournamentPlaces(t)}catch(e){}
    var teams=Object.keys(t.teams||{}).map(function(id){var x=t.teams[id];return {p1:x.p1,p2:x.p2,n1:pname(pb,x.p1),n2:pname(pb,x.p2),place:pl?pl[id]:null}});
    var ins=null;try{ins=stInsc(t)}catch(e){}
    return {id:t.id,stage:t.stage,name:t.name||"",place:t.place||"",addr:t.addr||"",date:t.date||"",done:!!pl,teams:teams,n:teamCount(t),max:t.maxTeams||12,insc:ins?ins.to||"ouvertes":""}});
  var ns=[];try{ns=natStandings(natA)}catch(e){}
  var N={teams:Object.keys(natA.teams||{}).map(function(id){var x=natA.teams[id];return {id:id,name:x.name||"",p1:x.p1||"",p2:x.p2||"",pid1:x.pid1||null,pid2:x.pid2||null}}),
    standings:ns.map(function(r){return {name:natName(r.id),short:natShort(r.id),j:r.j,pts:r.pts,w:r.w,l:r.l}}),
    days:(natA.days||[]).map(function(d,di){return {label:d.pool===false?"Phase finale":"Journée "+(window.NJ?window.NJ(di):di+1),date:d.date||"",place:d.place||"",addr:d.addr||"",
      ms:(d.ms||[]).map(function(m){var r=(natA.res||{})[m.id]||{},s=natSets(r),w=natWinner(m,r);return {h:m.h||"",a:natName(m.a),b:natName(m.b),sa:natShort(m.a),sb:natShort(m.b),st:natStatus(r),w:w===m.a?"a":w===m.b?"b":"",sets:setsTxt(r),f:!!r.f,rv:natReplay(m,di)||""}})}})};
  var E=sfEvents().map(function(e){return {k:e.k,n:e.n,p:e.p&&e.p!=="Lieu à définir"?e.p:"",s:iso(e.s),e:iso(e.e),done:!!e.done,reg:e.reg&&e.reg.to?iso(e.reg.to):""}});
  var G=[];try{G=generalRanking(players,playerBoard(tournaments)).filter(function(r){return r.b.total>0}).slice(0,5).map(function(r){return {name:r.p.name,pts:r.b.total}})}catch(e){}
  return {players:P,stages:T,nat:N,events:E,general:G,at:Date.now()};
}"""
# le module joueurs lit les statistiques calculées par l'appli (classement, victoires, prochaines parties)
HOOK = "\nstart();\n})();"
if body.count(HOOK) == 1:
    body = body.replace(HOOK, "\ntry{window.M30APP={playerData:playerData,upcoming:upcoming,ready:ready,seo:" + SEO_JS + "};}catch(e){}" + HOOK)
else:
    print("ATTENTION : point d'accroche M30APP introuvable")
n = body.count('id="snap"')
open(OUT, "w", encoding="utf-8").write(head + body + "\n</body></html>\n")
print("ok", len(head + body), "octets ; bloc snap :", n)
