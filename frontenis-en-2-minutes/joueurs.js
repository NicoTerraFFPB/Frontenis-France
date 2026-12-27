/* Les quatre joueurs et la pelote. Gestes et lumière précalculés ; repère du fronton (x droite, y haut, z vers le fond). */
import {INFO,BIN} from './joueurs-donnees.js';
import {pelote,T_BALLE} from './point.js';
import {FAUTES,faute} from './fautes.js';
const G9=9.81;
/* lumière moyenne d'une surface dégagée selon son orientation */
const LUMI=`
float amb(float y){float k=.5+.5*y;return .55+6.2*pow(k,1.7);}
vec3 teinte(float y){return mix(vec3(.80,.92,1.18),vec3(1.05,1.,.93),smoothstep(-.7,.5,y));}
uniform vec3 uL[24];
float eclat(vec3 p,vec3 n,vec3 V,float s){float a=0.;for(int i=0;i<24;i++){vec3 l=uL[i]-p;float d2=dot(l,l);l*=inversesqrt(d2);float k=max(dot(n,normalize(l+V)),0.);a+=pow(k,s)*max(dot(n,l),0.)*max(l.y,0.)/d2;}return a*(s+8.)*.45;}
`;
const COULEURS={b1:[[.02,.045,.17],[.78,.78,.78],[.80,.80,.80]],b2:[[.72,.72,.72],[.02,.045,.17],[.12,.12,.12]],r1:[[.55,.012,.018],[.045,.045,.05],[.80,.80,.80]],r2:[[.035,.035,.04],[.55,.012,.018],[.75,.75,.75]]};
const TEX={b1:['m301','m026'],b2:['m300','m300'],r1:['m301','m301'],r2:['m002','m002']};

export async function joueurs(T,{U,VAR,ani,suivi}){
  const bin=atob(BIN),oc=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)oc[i]=bin.charCodeAt(i);
  const lit=(K,[o,n])=>new K(oc.buffer,o,n),ch=new T.TextureLoader(),base=new URL('./tex/',import.meta.url).href;
  const tex=(f,o={})=>ch.loadAsync(base+f+'.webp').then(t=>{t.colorSpace=T.NoColorSpace;t.anisotropy=Math.min(8,ani);Object.assign(t,o);suivi();return t});
  const brut={generateMipmaps:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter,flipY:false,anisotropy:1},doux={generateMipmaps:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter,flipY:false,anisotropy:1};
  const ids=['b1','b2','r1','r2'],W=INFO.W;
  const cache={},une=(f,o)=>cache[f]||(cache[f]=tex(f,o));
  const tt=await Promise.all(ids.map(j=>Promise.all([une(j+'-corps'),une(TEX[j][0]+'-corps-n'),une(TEX[j][1]+'-tete'),une(TEX[j][1]+'-tete-n'),une('lum-'+j,brut),une('omb-'+j,doux),j==='b2'||j==='r2'?une(TEX[j][1]+'-meches'):null])));
  const groupe=new T.Group(),L=[];
  const VS=`
precision highp sampler2D;
uniform sampler2D tOs,tLum;uniform float uLig;uniform vec4 uK;/* clé a, clé b, mélange, lignes par clé */
attribute vec4 os,po;varying vec3 vP,vN;varying vec2 vU;varying float vL;
mat4 osm(float i){int x=int(i)*3;vec4 a=texelFetch(tOs,ivec2(x,0),0),b=texelFetch(tOs,ivec2(x+1,0),0),c=texelFetch(tOs,ivec2(x+2,0),0);return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}
void main(){mat4 m=osm(os.x)*po.x+osm(os.y)*po.y+osm(os.z)*po.z+osm(os.w)*po.w;vec4 p=m*vec4(position,1.);vP=p.xyz;vN=mat3(m)*normal;vU=uv;
  int c=gl_VertexID%${W},l=gl_VertexID/${W}*int(uLig);
  float e=mix(texelFetch(tLum,ivec2(c,l+int(uK.x)),0).r,texelFetch(tLum,ivec2(c,l+int(uK.y)),0).r,uK.z);vL=e;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
  const FS=VAR+LUMI+`
varying vec3 vP,vN;varying vec2 vU;varying float vL;uniform sampler2D tCoul,tNorm;uniform float uTete,uRel;
void main(){
  vec4 t=texture2D(tCoul,vU);
#ifdef MECHES
  if(t.a<.42)discard;
#endif
  vec3 c=pow(t.rgb,vec3(2.2)),n0=normalize(vN);if(!gl_FrontFacing)n0=-n0;vec3 n=n0;
#ifndef MECHES
  vec3 q0=dFdx(vP),q1=dFdy(vP);vec2 s0=dFdx(vU),s1=dFdy(vU);vec3 q1p=cross(q1,n0),q0p=cross(n0,q0);vec3 Ta=q1p*s0.x+q0p*s1.x,Bi=q1p*s0.y+q0p*s1.y;float im=inversesqrt(max(dot(Ta,Ta),dot(Bi,Bi))+1e-20);
  vec3 g=texture2D(tNorm,vU).xyz*2.-1.;g.xy*=uRel;n=normalize(Ta*im*g.x+Bi*im*g.y+n0*g.z);
#endif
  float E=vL*vL*${INFO.EM.toFixed(1)},r=clamp(amb(n.y)/amb(n0.y),.55,1.6);
  float peau=uTete>.5?1.:smoothstep(1.18,1.42,c.r/max(c.g,.001))*smoothstep(3.6,2.6,c.r/max(c.b,.001))*step(c.g,.6);
  vec3 lu=teinte(n0.y)*(E*r+.20);
  lu=mix(lu,lu*mix(vec3(1.22,.93,.84),vec3(1.),smoothstep(.2,2.8,E)),peau*.8);
  vec3 V=normalize(uCam-vP);float oc=clamp(E/amb(n0.y),0.,1.);
  float f=pow(1.-max(dot(V,n),0.),5.),br=mix(12.,34.,peau);
#ifdef MECHES
  br=16.;c*=.9;
#endif
  float K=1.;
#ifdef MECHES
  K=.35;
#endif
  float sp=eclat(vP,n,V,br)*mix(.05,.10,peau)*K;
  vec3 o=c*lu*mix(.36,.44,peau)+vec3(1.,.96,.9)*sp*oc*3.2+teinte(0.)*(.02+.45*f)*oc*mix(.16,.24,peau);
  rendre(o,vP);}`;
  const VSR=`uniform mat4 uM;attribute vec4 no;varying vec3 vP,vN;varying float vM;void main(){vec4 p=uM*vec4(position,1.);vP=p.xyz;vN=mat3(uM)*no.xyz;vM=no.w*127.;gl_Position=projectionMatrix*viewMatrix*p;}`;
  const FSR=VAR+LUMI+`varying vec3 vP,vN;varying float vM;uniform vec3 uC[3];uniform float uBr;
void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 V=normalize(uCam-vP);int m=int(vM+.5);vec3 c=m==0?uC[0]:m==1?uC[1]:uC[2];float f=pow(1.-max(dot(V,n),0.),5.);
 float E=amb(n.y)*.72;rendre(c*teinte(n.y)*E*.40+vec3(1.,.97,.92)*eclat(vP,n,V,60.)*(m==2?.02:uBr)*4.+amb(reflect(-V,n).y)*(.03+.5*f)*(m==2?.1:.35),vP);}`;
  const FSV=VAR+LUMI+`varying vec3 vP,vN;varying float vM;void main(){vec3 n=normalize(vN);vec3 V=normalize(uCam-vP);if(dot(n,V)<0.)n=-n;float f=pow(1.-max(dot(V,n),0.),4.);vec3 r=reflect(-V,n);float s=eclat(vP,n,V,90.)*5.;vec3 c=vec3(.75,.85,1.)*amb(r.y)*(.05+.7*f)+s;rendre(c+vec3(.10,.14,.18),vP);gl_FragColor.a=clamp(.16+f*.6+s*.4,0.,.9);if(uSortie<.5)gl_FragColor.a=.2;}`;
  /* cordage : grille calculée, fondue de loin */
  const VSC=`uniform mat4 uM;varying vec3 vP,vN;varying vec2 q;void main(){vec4 p=uM*vec4(position,1.);vP=p.xyz;q=position.xz-vec2(.435,0.);vN=mat3(uM)*vec3(0.,1.,0.);gl_Position=projectionMatrix*viewMatrix*p;}`;
  const FSC=VAR+LUMI+`varying vec3 vP,vN;varying vec2 q;void main(){if(length(q/vec2(.168,.122))>1.)discard;vec2 pa=vec2(.0146,.0128),g=q/pa,w=fwidth(g);vec2 a=abs(fract(g)-.5)*2.;vec2 l=smoothstep(.17+w*1.2,vec2(.10),1.-a);float fin=clamp(1.3-max(w.x,w.y)*1.3,0.,1.);float k=mix(.26,max(l.x,l.y)*.95,fin);
 vec3 n=normalize(vN);rendre(vec3(.78,.78,.70)*(1.6+amb(abs(n.y))*.35),vP);gl_FragColor.a=k;}`;
  const Um=o=>({...U,...o}),val=x=>({value:x});
  ids.forEach((j,ji)=>{
    const d=INFO.j[j],[corps,cn,tete,tn,lum,omb,me]=tt[ji],g=new T.BufferGeometry(),K=d.al.length;
    g.setAttribute('position',new T.BufferAttribute(lit(Float32Array,d.P),3));g.setAttribute('normal',new T.BufferAttribute(lit(Int8Array,d.N),4,true));g.setAttribute('uv',new T.BufferAttribute(lit(Uint16Array,d.U),2,true));
    g.setAttribute('os',new T.BufferAttribute(Float32Array.from(lit(Uint8Array,d.I)),4));g.setAttribute('po',new T.BufferAttribute(lit(Uint8Array,d.w),4,true));g.setIndex(new T.BufferAttribute(lit(Uint16Array,d.F),1));
    const osd=new Float32Array(K*12),tOs=new T.DataTexture(osd,K*3,1,T.RGBAFormat,T.FloatType);tOs.needsUpdate=true;
    const uK=val(new T.Vector4()),mats=[],nm=(co,no,te,df)=>new T.ShaderMaterial({vertexShader:VS.replace('attribute vec4 os','attribute vec4 os').replace('mat3(m)*normal','mat3(m)*normal.xyz'),fragmentShader:FS,uniforms:Um({tCoul:val(co),tNorm:val(no),tOs:val(tOs),tLum:val(lum),uLig:val(d.nl),uK,uTete:val(te),uRel:val(te?1.:1.25)}),defines:df,side:df.MECHES?T.DoubleSide:T.FrontSide});
    for(const [m,a,n] of d.g){g.addGroup(a,n,m)}
    mats[0]=nm(corps,cn,0,{});mats[1]=nm(tete,tn,1,{});if(me)mats[2]=nm(me,tn,0,{MECHES:1});
    const corpsM=new T.Mesh(g,mats);corpsM.frustumCulled=false;groupe.add(corpsM);
    const mr=val(new T.Matrix4()),ml=val(new T.Matrix4());
    const rigide=(q,m,mm)=>{const e=new T.BufferGeometry();e.setAttribute('position',new T.BufferAttribute(lit(Float32Array,q.P),3));e.setAttribute('no',new T.BufferAttribute(lit(Int8Array,q.N),4,true));e.setIndex(new T.BufferAttribute(lit(Uint16Array,q.F),1));for(const[a,b,c]of q.g)e.addGroup(b,c,Math.min(a,mm.length-1));const x=new T.Mesh(e,mm);x.frustumCulled=false;groupe.add(x);return x};
    const mq=new T.ShaderMaterial({vertexShader:VSR,fragmentShader:FSR,uniforms:Um({uM:mr,uC:val(COULEURS[j].map(c=>new T.Vector3(...c))),uBr:val(.10)}),side:T.DoubleSide});rigide(d.rq,mr,[mq]);
    const lc=j[0]==='b'?[.018,.018,.022]:[.62,.62,.62];
    const mm=new T.ShaderMaterial({vertexShader:VSR,fragmentShader:FSR,uniforms:Um({uM:ml,uC:val([lc,lc,lc].map(c=>new T.Vector3(...c))),uBr:val(.08)}),side:T.DoubleSide}),mv=new T.ShaderMaterial({vertexShader:VSR,fragmentShader:FSV,uniforms:Um({uM:ml}),transparent:true,depthWrite:false,side:T.DoubleSide});
    rigide(d.lu,ml,[mm,mv]);
    const pc=new T.PlaneGeometry(.336,.244);pc.rotateX(-Math.PI/2);pc.translate(.435,0,0);const co=new T.Mesh(pc,new T.ShaderMaterial({vertexShader:VSC,fragmentShader:FSC,uniforms:Um({uM:mr}),transparent:true,depthWrite:false,side:T.DoubleSide}));co.frustumCulled=false;co.renderOrder=2;groupe.add(co);
    const p0=d.p0.map(p=>new T.Vector3(...p)),dyn=d.al.map(n=>INFO.dyn.indexOf(n)),fx=d.al.map((n,k)=>d.fx[k]?new T.Quaternion(...d.fx[k]):null);
    L.push({d,osd,tOs,uK,p0,dyn,fx,mr,ml,q:lit(Int16Array,d.q),pel:lit(Float32Array,d.pel),R:p0.map(()=>new T.Quaternion()),P:p0.map(()=>new T.Vector3()),rm:new T.Matrix4().set(...d.rm.flat()),kT:d.al.indexOf('Head'),kH:d.al.indexOf('R Hand'),kB:0});
  });
  /* pelote et sa traînée */
  const bg=new T.SphereGeometry(.0275,28,20),uB=val(new T.Vector3()),uE=val(1),bm=new T.Mesh(bg,new T.ShaderMaterial({uniforms:Um({uB,uE}),vertexShader:`uniform vec3 uB;uniform float uE;varying vec3 vP,vN;void main(){vP=position*uE+uB;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`,
    fragmentShader:VAR+LUMI+`varying vec3 vP,vN;void main(){vec3 n=normalize(vN);vec3 V=normalize(uCam-vP);rendre(vec3(.86,.87,.85)*(teinte(n.y)*amb(n.y)*.42+.75)+eclat(vP,n,V,30.)*.25,vP);}`}));bm.frustumCulled=false;groupe.add(bm);
  const NT=90,tg=new T.BufferGeometry(),tp=new Float32Array(NT*6),ta=new Float32Array(NT*2),ti=[];for(let i=0;i<NT;i++){if(i<NT-1){const a=2*i;ti.push(a,a+1,a+2,a+1,a+3,a+2)}ta[2*i]=ta[2*i+1]=1-i/(NT-1)}
  tg.setAttribute('position',new T.BufferAttribute(tp,3));tg.setAttribute('a',new T.BufferAttribute(ta,1));tg.setIndex(ti);
  const uT=val(1),uF=val(0),uRg=val(0),tr=new T.Mesh(tg,new T.ShaderMaterial({uniforms:Um({uT,uF,uRg}),transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:`attribute float a;varying float k;varying vec3 vP;void main(){k=a;vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,fragmentShader:VAR+`varying float k;varying vec3 vP;uniform float uT,uF,uRg;void main(){rendre(mix(vec3(3.2,3.2,3.05),vec3(5.,5.,4.8),uRg),vP);gl_FragColor.a=mix(k*k,pow(k,.7),uF)*mix(.62,.72,uF)*uT*(uSortie<.5?.3:1.);}`}));tr.frustumCulled=false;tr.renderOrder=3;groupe.add(tr);
  const q1=new T.Quaternion(),q2=new T.Quaternion(),t1=new T.Vector3(),t2=new T.Vector3(),m1=new T.Matrix4(),un=new T.Vector3(1,1,1),t3=new T.Vector3();
  const balle=new T.Vector3();
  function pose(o,x){ // x : clé fractionnaire
    const a=Math.min(INFO.nk-1,Math.floor(x)),b=Math.min(INFO.nk-1,a+1),f=x-a,nd=INFO.dyn.length,{d,q,pel}=o;
    for(let k=0;k<d.al.length;k++){const pa=d.par[k],R=o.R[k],P=o.P[k];
      if(o.dyn[k]>=0){const ia=(a*nd+o.dyn[k])*4,ib=(b*nd+o.dyn[k])*4;R.set(q[ia]+(q[ib]-q[ia])*f,q[ia+1]+(q[ib+1]-q[ia+1])*f,q[ia+2]+(q[ib+2]-q[ia+2])*f,q[ia+3]+(q[ib+3]-q[ia+3])*f).normalize()}
      else R.copy(o.R[pa]).multiply(o.fx[k]);
      if(pa<0)P.set(pel[3*a]+(pel[3*b]-pel[3*a])*f,pel[3*a+1]+(pel[3*b+1]-pel[3*a+1])*f,pel[3*a+2]+(pel[3*b+2]-pel[3*a+2])*f);
      else P.copy(o.p0[k]).sub(o.p0[pa]).applyQuaternion(o.R[pa]).add(o.P[pa]);
      t1.copy(o.p0[k]).applyQuaternion(R);m1.makeRotationFromQuaternion(R);const e=m1.elements,s=o.osd,w=k*12;
      s[w]=e[0];s[w+1]=e[4];s[w+2]=e[8];s[w+3]=P.x-t1.x;s[w+4]=e[1];s[w+5]=e[5];s[w+6]=e[9];s[w+7]=P.y-t1.y;s[w+8]=e[2];s[w+9]=e[6];s[w+10]=e[10];s[w+11]=P.z-t1.z}
    o.tOs.needsUpdate=true;
    o.mr.value.compose(o.P[o.kH],o.R[o.kH],un).multiply(o.rm);
    t1.copy(o.p0[o.kT]).applyQuaternion(o.R[o.kT]);o.ml.value.compose(t2.copy(o.P[o.kT]).sub(t1),o.R[o.kT],un);
  }
  /* la pelote est dans la main gauche du serveur avant le lâcher */
  const kb=INFO.j.b1.al.indexOf('L Finger2');
  const ou=(t,v)=>{if(t<T_BALLE){v.copy(balle0)}else v.set(...pelote(t));return v};const balle0=new T.Vector3();
  const api={groupe,ombres:tt.map(t=>t[5]),grille:INFO.omb,balle,
    miroir(b){for(const m of [tr])m.visible=!b},
    os(j,n){const o=L[ids.indexOf(j)];return o.P[o.d.al.indexOf(n)]},
    raquette(j){return t3.set(.6,0,0).applyMatrix4(L[ids.indexOf(j)].mr.value)},
    poser(t,oeil,pix,trace){
      /* après le point, les joueurs restent en mouvement au lieu de se figer */
      const TF=INFO.T0+(INFO.nk-1)*INFO.DT,tj=t>TF?TF-.42*(1-Math.cos((t-TF)*2.6)):t,x=Math.min(INFO.nk-1,Math.max(0,(tj-INFO.T0)/INFO.DT)),y=x/2,a=Math.floor(y),nl=INFO.j.b1.nl;
      L.forEach((o,i)=>{pose(o,x);o.uK.value.set(Math.min(nl-1,a),Math.min(nl-1,a+1),y-a,0);const p=o.P[o.kB];U.uOmb.value[i].set(p.x,p.z)});
      U.uCle.value.set(Math.min(nl-1,a),Math.min(nl-1,a+1),y-a);
      const o=L[0],h=INFO.j.b1.al;t1.copy(o.P[h.indexOf('L Hand')]);t2.copy(o.P[kb]);balle0.copy(t2).lerp(t1,.25);
      /* paume : décalage perpendiculaire aux doigts, vers la droite */
      t3.copy(t2).sub(t1).normalize();const up=new T.Vector3(1,0,0);up.addScaledVector(t3,-up.dot(t3)).normalize();balle0.addScaledVector(up,.045);
      if(t>=T_BALLE&&t<T_BALLE+.06)balle.set(...pelote(t)).lerp(balle0,1-(t-T_BALLE)/.06);else ou(t,balle);
      const dist=balle.distanceTo(oeil),mini=2*pix*dist*trace*(3.1/ .0275)*.5;uB.value.copy(balle);const fa=faute(t);uE.value=t>12.88&&!fa?0:Math.max(1,mini)*(fa?1.7:1);U.uBal.value.copy(balle);
      /* traînée : 0,15 s de vol, tournée vers la caméra */
      /* pendant le but, la traînée s'allonge pour montrer frontis, mur à gauche, rebond */
      const e=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)},but=e(.55,1.05,t)*(1-e(1.5,1.8,t)),D=fa?t-fa.de:.15+.62*but,r=.0275*uE.value*(.9+.5*but);uF.value=fa?1:but;uRg.value=fa?1:0;let n=0;uT.value=t<T_BALLE+.03?0:fa?1:t>10.66?0:1;
      for(let i=0;i<NT;i++){const s=Math.max(fa?fa.de:T_BALLE+.001,t-D*i/(NT-1));t1.set(...pelote(s));t2.set(...pelote(s+.004)).sub(t1);t3.copy(oeil).sub(t1).cross(t2);const l=t3.length()||1;t3.multiplyScalar(r*(1-(.8-.45*but)*i/(NT-1))/l);tp[6*i]=t1.x+t3.x;tp[6*i+1]=t1.y+t3.y;tp[6*i+2]=t1.z+t3.z;tp[6*i+3]=t1.x-t3.x;tp[6*i+4]=t1.y-t3.y;tp[6*i+5]=t1.z-t3.z}
      tg.attributes.position.needsUpdate=true}
  };
  return api;
}
