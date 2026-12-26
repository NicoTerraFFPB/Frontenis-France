/* Fronton mur à gauche réaliste : 30 m x 10 m x 10 m, lumière précalculée, sol à reflets. Unités : mètres.
   x : du mur gauche (0) vers la droite, y : hauteur, z : du frontis (0) vers le mur de fond (30). */
import * as T from './three.module.min.js';
import {Q,LAMPES,LUM} from './fronton-lumiere.js';

const COMMUN=`
uniform float uSortie,uExpo;uniform vec3 uCam;
vec3 aces(vec3 x){x*=uExpo;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float hach(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void rendre(vec3 c,vec3 p){
  float d=distance(p,uCam);c=mix(c,vec3(.20,.24,.27),1.-exp(-d*.0045));
  if(uSortie<.5){gl_FragColor=vec4(min(c,vec3(30.)),clamp(p.y/12.,0.,1.));return;}
  c=aces(c);c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
  gl_FragColor=vec4(c+(hach(gl_FragCoord.xy)-.5)*.022,1.);}
`;
const VS=`attribute vec3 lum;attribute vec2 m;varying vec3 vP,vN,vE;varying vec2 vM,vU;
void main(){vP=position;vN=normal;vE=lum;vM=m;vU=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const VAR=`varying vec3 vP,vN,vE;varying vec2 vM,vU;`;

/* murs peints */
const MUR=VAR+COMMUN+`
uniform sampler2D tUsure,tPeint,tGrain;uniform vec3 uCoul,uL[${LAMPES.length}];
void main(){
  vec3 g=texture2D(tGrain,vM/1.6).rgb,g2=texture2D(tGrain,vM/.42+.37).rgb;
  float u=texture2D(tUsure,vU).r*2.;
  vec2 b=(g.gb-.5)*1.1+(g2.gb-.5)*.7;
  vec3 col=uCoul*u*u;
  vec4 p=texture2D(tPeint,vU);
  float prise=p.a*smoothstep(.40,.62,u*.5+(g.r-.5)*.35+.13);
  col=mix(col,pow(p.rgb,vec3(2.2))*.66*mix(1.,u,.85),prise*.97);
  col*=(.55+.45*g.r*2.)*(.7+.3*g2.r*2.);
  float gl=.5;
#ifdef FRONTIS
  if(vP.y<.6){ /* tôle basse */
    float j=min(abs(fract(vP.x/2.)-.5)*2.,1.);float s=smoothstep(.0,.006,abs(fract(vP.x/2.+.5)-.5)*2.);
    vec3 t=vec3(.075,.085,.09)*(.6+.4*u);t=mix(vec3(.75,.50,.035)*u,t,1.-smoothstep(.525,.53,vP.y));
    float r=length(vec2((fract(vP.x/.5)-.5)*.5,vP.y-.48));t*=mix(.45,1.,smoothstep(.010,.014,r));
    col=t*mix(.4,1.,s);b*=.3;gl=1.6;}
  col*=1.-.55*smoothstep(.02,.0,abs(vP.y-.605));
#endif
  vec3 T1=abs(vN.x)>.5?vec3(0.,0.,-1.):vec3(1.,0.,0.);
  vec3 n=normalize(vN+T1*b.x+vec3(0.,1.,0.)*b.y);
  vec3 dif=col*vE*max(0.,1.+dot(n-vN,normalize(vec3(.35,1.,.5)))*.85);
  vec3 V=normalize(uCam-vP);float sp=0.;vec3 ns=normalize(vN+(n-vN)*.45);
  for(int i=0;i<${LAMPES.length};i++){vec3 l=uL[i]-vP;float d2=dot(l,l);l*=inversesqrt(d2);
    float k=max(dot(ns,normalize(l+V)),0.);k*=k;k*=k;k*=k;k*=k;k*=k;sp+=k*max(dot(vN,l),0.)*max(l.y,0.)*14./d2;}
  float f=pow(1.-max(dot(V,vN),0.),4.);
  dif+=vec3(1.,.96,.88)*sp*gl*(.35+f*1.6)*u*.32+vE*f*.055;
  rendre(dif*.95,vP);}
`;
/* sol verni : reflet de la scène, plus flou quand l'objet est haut */
const SOL=VAR+COMMUN+`
uniform sampler2D tUsure,tGrain,tBrill,tMiroir;uniform vec3 uSol;uniform vec2 uTaille;
float bande(float x,float c,float l){float w=fwidth(x)*.75;return smoothstep(l+w,l-w,abs(x-c));}
void main(){
  vec3 g=texture2D(tGrain,vP.xz/1.3).rgb;float u=texture2D(tUsure,vU).r*2.,br=texture2D(tBrill,vU).r;
  vec3 c=uSol*u*u*(.6+.4*g.r*2.);
  float l=0.;for(int i=1;i<9;i++)l=max(l,bande(vP.z,float(i)*3.5,.028));l*=step(vP.x,10.05);
  float r=max(bande(vP.z,10.5,.05),bande(vP.z,17.5,.05))*step(vP.x,10.05);
  float ext=bande(vP.x,10.,.05);
  c=mix(c,vec3(.62,.46,.05)*u,l*.75*smoothstep(.36,.5,u*.5+(g.r-.5)*.3+.06));
  c=mix(c,vec3(.50,.05,.045)*u,r*.9);c=mix(c,vec3(.72,.70,.64)*u,ext*.92);
  c=mix(c,c*vec3(.62,.66,.74),smoothstep(10.05,10.06,vP.x)*.6);
  vec3 V=uCam-vP;float d=length(V);V/=d;
  vec2 s=gl_FragCoord.xy/uTaille,n=(g.gb-.5);
  s+=n*vec2(.006,.016)/(1.+d*.05);
  float ru=mix(.55,1.35,1.-br)*mix(1.25,.95,clamp(u-.3,0.,1.));
  float h=textureLod(tMiroir,s,3.).a*12.;
  float lod=clamp(.2+log2(1.+h*.55*ru),0.,4.),e=exp2(lod)*1.15/uTaille.y*.9;
  vec3 m=vec3(0.);
  m+=textureLod(tMiroir,s,lod).rgb*.30;
  m+=textureLod(tMiroir,s+vec2(0.,e),lod).rgb*.21;m+=textureLod(tMiroir,s-vec2(0.,e),lod).rgb*.21;
  m+=textureLod(tMiroir,s+vec2(0.,e*2.4),lod+.4).rgb*.14;m+=textureLod(tMiroir,s-vec2(0.,e*2.4),lod+.4).rgb*.14;
  float F=.10+.90*pow(1.-max(V.y,0.),3.6);F*=mix(.72,1.15,br)*clamp(u*.95,.45,1.1);
  
  rendre(c*vE*.95+m*F,vP);}
`;
/* structure, gradins, tôles */
const DIV=VAR+COMMUN+`
uniform sampler2D tGrain;uniform vec3 uC;uniform float uType,uGl;
void main(){vec3 g=texture2D(tGrain,vM/1.9).rgb;vec3 c=uC*(.75+.5*g.r);
  if(uType==1.){float x=abs(vN.x)>.5?vP.z:vP.x;c*=.72+.28*smoothstep(-.75,.4,sin(x*31.4));if(abs(vN.y)>.5)c*=1.;}
  if(uType==2.){float x=fract(vP.z/.52);c*=mix(.12,1.,smoothstep(.05,.08,x)*smoothstep(.95,.92,x));float k=floor(vP.z/.52);c*=.85+.3*hach(vec2(k,floor(vP.x)));}
  vec3 V=normalize(uCam-vP);float f=pow(1.-abs(dot(V,vN)),4.);
  rendre(c*vE*.95+vE*f*uGl,vP);}
`;
const EMI=VAR+COMMUN+`uniform float uType;
void main(){vec3 c;if(uType<.5)c=vec3(17.,16.2,14.6);
 else{vec2 q=vM;float k=smoothstep(.04,.05,abs(fract(q.x/1.3)-.0))*smoothstep(.04,.05,abs(q.y-1.2));k*=step(.05,fract(q.x/1.3));c=mix(vec3(.02),mix(vec3(1.5,2.0,2.9),vec3(.75,1.25,2.6),q.y/2.4),k);}
 rendre(c,vP);}`;
const FILET=VAR+COMMUN+`
void main(){vec2 q=vP.zy/.11,w=fwidth(q);vec2 a=abs(fract(q)-.5);vec2 t=smoothstep(.5-.07-w,vec2(.5)-.02,a);
 float fin=clamp(1.-max(w.x,w.y)*1.4,0.,1.);float k=mix(.13,max(t.x,t.y)*.75,fin);
 rendre(vec3(.10,.11,.12),vP);gl_FragColor.a=k;}`;

export async function creer(canvas,opt={}){
  const R=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:!!opt.garder});
  R.outputColorSpace=T.LinearSRGBColorSpace;R.autoClear=true;R.setClearColor(0x0a0f14,1);
  const ani=Math.min(16,R.capabilities.getMaxAnisotropy());
  const ch=new T.TextureLoader(),base=new URL('./tex/',import.meta.url).href;
  const tex=(f,rep)=>ch.loadAsync(base+f+'.webp').then(t=>{t.anisotropy=ani;t.colorSpace=T.NoColorSpace;if(rep)t.wrapS=t.wrapT=T.RepeatWrapping;return t});
  const [frontis,gauche,sol,brill,grain,lettres,lignes]=await Promise.all([tex('frontis'),tex('gauche'),tex('sol'),tex('brillance'),tex('grain',1),tex('lettres'),tex('lignes')]);
  const bin=atob(LUM),by=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)by[i]=bin.charCodeAt(i);
  const lum=new Uint16Array(by.buffer);
  const miroir=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,depthBuffer:true});
  const U={uSortie:{value:1},uExpo:{value:opt.expo||.74},uCam:{value:new T.Vector3()},uCoul:{value:new T.Vector3()},uSol:{value:new T.Vector3()},uTaille:{value:new T.Vector2()},
    uL:{value:LAMPES.map(l=>new T.Vector3(...l))},tGrain:{value:grain}};
  const mat=(fs,u={},d={},o={})=>new T.ShaderMaterial({vertexShader:VS,fragmentShader:fs,uniforms:{...U,...u},defines:d,side:T.DoubleSide,...o});
  const v=(x)=>({value:x}),div=(c,t=0,g=.03)=>mat(DIV,{uC:v(new T.Vector3(...c)),uType:v(t),uGl:v(g)});
  const M={
    frontis:mat(MUR,{tUsure:v(frontis),tPeint:v(lettres)},{FRONTIS:1}),
    left:mat(MUR,{tUsure:v(gauche),tPeint:v(lignes)}),
    floor:mat(SOL,{tUsure:v(sol),tBrill:v(brill),tMiroir:v(miroir.texture)}),
    clad:div([.17,.19,.205],1),roof:div([.26,.28,.31],1),dark:div([.1,.1,.1]),side:div([.020,.024,.028]),
    chapa:div([.13,.14,.145],0,.10),conc:div([.13,.135,.14]),rail:div([.03,.05,.12],0,.05),seat:div([.025,.05,.16],2,.05),
    steel:div([.30,.32,.35],0,.05),lampbody:div([.4,.4,.4]),lamp:mat(EMI,{uType:v(0)}),win:mat(EMI,{uType:v(1)})};
  /* un maillage par matière */
  const G={};let o=0;const lg=a=>Math.hypot(...a);
  for(const q of Q){const W=q.nu+1,H=q.nv+1,g=G[q.m]||(G[q.m]={p:[],n:[],l:[],m:[],u:[],i:[]}),b=g.p.length/3,A=q.u,B=q.v;
    const n=[A[1]*B[2]-A[2]*B[1],A[2]*B[0]-A[0]*B[2],A[0]*B[1]-A[1]*B[0]],L=lg(n)||1,la=lg(A),lb=lg(B);
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){const s=i/q.nu,t=j/q.nv;
      for(let k=0;k<3;k++){g.p.push(q.o[k]+s*A[k]+t*B[k]);g.n.push(n[k]/L);const e=lum[o++]/65535;g.l.push(e*e*64)}
      g.m.push(s*la,t*lb);g.u.push(s,t);
      if(i<q.nu&&j<q.nv){const a=b+j*W+i;g.i.push(a,a+1,a+W,a+1,a+W+1,a+W)}}}
  const S=new T.Scene();let maSol;
  for(const k in G){const g=G[k],B=new T.BufferGeometry();
    for(const [n,a,s] of [['position',g.p,3],['normal',g.n,3],['lum',g.l,3],['m',g.m,2],['uv',g.u,2]])B.setAttribute(n,new T.Float32BufferAttribute(a,s));
    B.setIndex(g.i);const me=new T.Mesh(B,M[k]);me.frustumCulled=false;me.matrixAutoUpdate=false;S.add(me);if(k==='floor')maSol=me}
  /* filet de droite */
  const fg=new T.PlaneGeometry(30,7.8);fg.rotateY(-Math.PI/2);fg.translate(14.6,5.05,15);
  for(const [n,s] of [['lum',3],['m',2]])fg.setAttribute(n,new T.Float32BufferAttribute(new Float32Array(fg.attributes.position.count*s),s));
  const filet=new T.Mesh(fg,mat(FILET,{},{},{transparent:true,depthWrite:false}));filet.frustumCulled=false;S.add(filet);
  /* halo des lampes */
  const pg=new T.BufferGeometry();pg.setAttribute('position',new T.Float32BufferAttribute(LAMPES.flatMap(l=>[l[0],l[1]-.05,l[2]]),3));
  const halo=new T.Points(pg,new T.ShaderMaterial({uniforms:{uH:v(1),...U},transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float uH;varying float a;void main(){vec4 p=projectionMatrix*viewMatrix*vec4(position,1.);gl_Position=p;gl_PointSize=min(uH*3.2/p.w,420.);a=smoothstep(1.,5.,p.w);}`,
    fragmentShader:`varying float a;uniform float uSortie;void main(){float r=length(gl_PointCoord-.5)*2.;float k=pow(max(0.,1.-r),2.6)*.55*a*uSortie;gl_FragColor=vec4(vec3(1.,.95,.86)*k,0.);}`}));
  halo.frustumCulled=false;halo.renderOrder=9;S.add(halo);

  const C=new T.PerspectiveCamera(),MI=new T.PerspectiveCamera(),SY=new T.Matrix4().makeScale(1,-1,1);
  for(const c of [C,MI])c.matrixAutoUpdate=c.matrixWorldAutoUpdate=false;
  let w=0,h=0;
  const api={
    taille(W,H,dpr){w=W;h=H;R.setPixelRatio(dpr);R.setSize(W,H,false);const a=Math.round(W*dpr/2),b=Math.round(H*dpr/2);miroir.setSize(a,b);U.uTaille.value.set(W*dpr,H*dpr);halo.material.uniforms.uH.value=H*dpr},
    couleur(m,s){U.uCoul.value.set(...m);U.uSol.value.set(...s)},
    /* vue : position, champ vertical en degrés, décalage optique (garde les verticales droites) */
    rendre({x,y,z,fov,dx=0,dy=0}){
      const t=Math.tan(fov*Math.PI/360),n=.08,f=60,a=w/h,P=C.projectionMatrix;
      P.set(1/(t*a),0,-dx,0, 0,1/t,-dy,0, 0,0,-(f+n)/(f-n),-2*f*n/(f-n), 0,0,-1,0);C.projectionMatrixInverse.copy(P).invert();
      C.matrixWorld.makeTranslation(x,y,z);C.matrixWorldInverse.makeTranslation(-x,-y,-z);
      MI.projectionMatrix.copy(P);MI.projectionMatrixInverse.copy(C.projectionMatrixInverse);
      MI.matrixWorldInverse.multiplyMatrices(C.matrixWorldInverse,SY);MI.matrixWorld.copy(MI.matrixWorldInverse).invert();
      U.uSortie.value=0;U.uCam.value.set(x,-y,z);maSol.visible=filet.visible=false;R.setRenderTarget(miroir);R.clear();R.render(S,MI);
      U.uSortie.value=1;U.uCam.value.set(x,y,z);maSol.visible=filet.visible=true;R.setRenderTarget(null);R.render(S,C)}
  };
  return api;
}
