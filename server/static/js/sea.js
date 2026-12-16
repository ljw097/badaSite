/* 바다 엔진 (셰이더, 파도, 동물, 버튼 효과). 화면 내용과 config 뒤에 둘 것 */
/* 원래 views/partials/common/sea-script.html 안에 있던 스크립트 */
const APP=!!document.querySelector('main.app');
/* 앱 화면: 해안선을 본문 오른쪽 끝 바로 뒤에 둬서 넓은 화면에서도 오른쪽이 비지 않게 */
function appBase(){ const m=document.querySelector('.app'), r=m?m.getBoundingClientRect().right:cw*.8; return Math.min(cw*(cw<700?.95:.885),r+(cw<700?14:110)); }
const $=id=>document.getElementById(id);
const Q=new URLSearchParams(location.search), DEBUG=Q.has('debug');
/* 움직임 줄이기 설정: 해변은 한 장면으로 멈춰 그리고, 동물과 물결은 움직이지 않음 */
const RMOTION=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* 해변 셰이더좌표: x = 화면 가로(화면 높이 단위), y = 페이지 위에서부터의 거리(화면 높이 단위)
   s = x - 해안선  (s>0 바다, s<0 모래) */
const VS=`#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`;

const SIM=`#version 300 es
precision highp float;
uniform sampler2D uPrev; uniform vec2 uTex; uniform vec4 uDrop; uniform float uAsp, uShift;
out vec4 o;
void main(){
  vec2 uv=gl_FragCoord.xy*uTex;
  vec2 su=uv-vec2(0.,uShift);
  vec4 s=texture(uPrev,su);
  if(su.y<0.||su.y>1.) s=vec4(0.);
  if(uDrop.w!=0.){ vec2 d=(uv-uDrop.xy)*vec2(uAsp,1.); float l=length(d)/uDrop.z; if(l<1.) s.r+=uDrop.w*(.5+.5*cos(l*3.14159265)); o=vec4(clamp(s.r,-.4,.4),clamp(s.g,-.4,.4),0.,0.); return; }
  float avg=(texture(uPrev,su+vec2(uTex.x,0.)).r+texture(uPrev,su-vec2(uTex.x,0.)).r+texture(uPrev,su+vec2(0.,uTex.y)).r+texture(uPrev,su-vec2(0.,uTex.y)).r)*.25;
  s.g+=(avg-s.r)*2.; s.g*=.992; s.r+=s.g; s.r*=.998;
  if(isnan(s.r)||isnan(s.g)) s=vec4(0.);
  o=vec4(clamp(s.r,-.4,.4),clamp(s.g,-.4,.4),0.,0.);
}`;

const FS=`#version 300 es
precision highp float;
out vec4 fragColor;
uniform sampler2D uSim,uTrail,uTitle;
uniform vec2 uRes,uST; uniform vec4 uER[8],uEA[8]; uniform int uECount; uniform vec2 uTrailWorld;
uniform float uTime,uAsp,uScroll,uSimOn,uFade,uBase,uAmp,uCalm,uRun;

float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec2 worley(vec2 p,float t){ vec2 i=floor(p),f=fract(p); float d1=8.,d2=8.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=vec2(hash(i+g),hash(i+g+19.7));
    o=.5+.42*sin(t+6.2831*o); float d=length(g+o-f); if(d<d1){d2=d1;d1=d;} else if(d<d2) d2=d; }
  return vec2(d1,d2); }
float foamTex(vec2 p,float t){ vec2 a=worley(p*30.,t*.5), b=worley(p*72.+7.,t*.8);
  return clamp(smoothstep(.12,.42,a.x)*.65+smoothstep(.08,.32,b.x)*.45,0.,1.); }
float wwPat(vec2 p,float t){                                                          /* 부서진 물 덩어리: 뭉치, 구멍, 거품 알갱이 */
  vec2 q=p+vec2(fbm(p*7.+vec2(t*.13,0.)),fbm(p*7.+vec2(4.3,-t*.11)))*.06;
  vec2 W=worley(q*vec2(46.,34.),t*.7);
  float f=fbm(q*16.+vec2(0.,t*.05))*.7+noise(q*70.)*.18+(1.-smoothstep(.0,.6,W.x))*.12;
  return f; }
float foamMix(float c,float tx){ c=clamp(c,0.,1.); return c*mix(mix(.5,1.,tx),1.,c*c); }

/* 해안선 */
float h1(float n){ return fract(sin(n)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
float shore(float y){ float t=uTime; return uBase+uAmp*(.04*sin(y*1.1+.6)+.05*(n1(y*1.7+3.)-.5)+.022*(n1(y*4.6+11.)-.5)+.007*(n1(y*12.+5.)-.5)+.016*sin(t*.045)+.008*sin(t*.11+y*.8)+.006*sin(y*2.1-t*.07)); }   /* 밀물, 썰물 */

/* 모래 높이: 바람 물결무늬 + 새긴 제목 + 드래그 자국 */
/* 모래에 새긴 글자들 (제목 + 섹션 사이 코드): 하나의 아틀라스 텍스처 */
/* 새긴 제목은 하나뿐이라 반복 없이 한 번만 읽음 (x=홈 깊이, y=젖은 정도) */
vec2 titleHW(vec2 w){ if(uECount<1) return vec2(0.);
  vec4 R=uER[0]; vec2 q=(w-R.xy)/R.zw; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return vec2(0.);
  vec4 A=uEA[0]; vec2 tq=mix(A.xy,A.zw,q);
  vec2 t1=textureLod(uTitle,tq,1.).rg; float a=t1.x, a3=textureLod(uTitle,tq,3.2).r;
  float dep=a*a*(3.-2.*a);
  return vec2(-dep*.7-a3*.06+max(a3-a,0.)*.12, t1.y); }
float titleH(vec2 w){ return titleHW(w).x; }
float trailH(vec2 w){
  vec2 q=vec2(w.x/uTrailWorld.x,w.y/uTrailWorld.y);
  if(q.y<0.||q.y>1.) return 0.;
  vec2 e=vec2(.0045)/uTrailWorld;
  float a=texture(uTrail,q).r;
  float b=(texture(uTrail,q+vec2(e.x,0.)).r+texture(uTrail,q-vec2(e.x,0.)).r+texture(uTrail,q+vec2(0.,e.y)).r+texture(uTrail,q-vec2(0.,e.y)).r
          +texture(uTrail,q+e).r+texture(uTrail,q-e).r+texture(uTrail,q+vec2(e.x,-e.y)).r+texture(uTrail,q+vec2(-e.x,e.y)).r)*.125;
  return -(a*.55+b*.45)*.85+b*.3;
}
float sandH(vec2 w,float s){
  vec2 r=w*vec2(1.,1.); float warp=fbm(w*2.2)*1.6;
  float rip=sin(r.x*40.+r.y*15.+warp*5.)*.5+.5; rip=pow(rip,2.2)*.75+ (sin(r.x*95.+r.y*31.+warp*9.)*.5+.5)*.12;
  float dry=1.-smoothstep(-.14,-.08,s);
  float calm=mix(.22,1.,smoothstep(uCalm-.04,uCalm+.12,w.x));
  float h=(rip*dry*.9+fbm(w*14.)*.25+noise(w*160.)*.08)*calm;
  h+=(titleH(w)+trailH(w))*(1.-smoothstep(-.12,-.07,s))*2.4;
  return h;
}
vec3 sandAlb(vec2 w){
  vec3 a=mix(vec3(.93,.87,.76),vec3(.89,.82,.69),fbm(w*4.));
  a=mix(a,vec3(.96,.92,.84),smoothstep(.55,.8,fbm(w*1.3+5.))*.5);
  float calm=smoothstep(uCalm-.04,uCalm+.12,w.x);
  a*=1.-(.04+.04*noise(w*240.))*mix(.35,1.,calm);
  a+=vec3(.06,.05,.04)*step(.985,hash(floor(w*900.)))*calm;
  a=mix(a,vec3(.955,.925,.86),(1.-calm)*.45);
  return a;
}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  float t=uTime;
  vec2 w=vec2(uv.x*uAsp,uScroll+(1.-uv.y));     /* 월드 좌표 */
  float s=w.x-shore(w.y);
  float sbx=(shore(w.y+.01)-shore(w.y-.01))/.02;
  vec2 sg=vec2(1.,-sbx);

  /* 파도: 먼바다 너울 -> 부서지는 선 -> 흰 거품 띠 -> 처리오름/되밀림 (3개의 파도가 겹쳐 흐름) */
  const float WT=10.;
  float edge=0., rH=0., rD=0., cov=0., lace=0., glow=0., front=0., sheet=0., gloss=0., lipA=0., swE=0., bV=0., bW=0., bD=0., bX=0., bS=0., bA=0.;
  float sbr=.13+.05*noise(vec2(w.y*1.3,3.1))+.02*sin(w.y*4.+1.);          /* 파도가 부서지는 선 (구간마다 다름) */
  for(int k=0;k<3;k++){
    float fk=float(k);
    float tt=t/WT+fk/3.+.22*sin(t*.071+fk*1.7)+.12*sin(t*.023+fk*4.1)+.05*sin(w.y*1.5+fk*2.3+t*.05)+.04*(noise(vec2(w.y*2.2,fk*5.+t*.01))-.5)+.07*(noise(vec2(w.y*.45+fk*7.,t*.003+fk))-.5);   /* 간격이 들쭉날쭉 */
    float ph=fract(tt), wn=floor(tt), ws=fract(wn*.618)*37.+fk*5.;   /* 파도 하나가 사는 동안 모양이 고정 (중간에 뒤집히지 않게) */
    float hv=noise(vec2(ws*.31,w.y*.7));                           /* 파도마다 다르되 이어지게 (계단 없음) */
    float sz=.45+1.1*pow(hv,1.4);                                          /* 파도마다 크기가 다름 (가끔 큰 너울) */
    float R=(.045+.11*pow(hv,1.3)+.025*(noise(vec2(w.y*3.+ws,ph*.3))-.5))*uRun;   /* 이번 파도가 올라올 높이 */
    if(ph<.55){
      float nf=.62*pow(1.-ph/.55,1.25);
      nf+=((noise(vec2(w.y*3.1+ws,ph*.25))-.5)*.05+(noise(vec2(w.y*9.+ws,ph*.4))-.5)*.01)*smoothstep(.62,.5,nf);   /* 마루가 사인처럼 매끈하지 않게 */
      float x=s-nf, sbk=sbr+(noise(vec2(w.y*2.4+ws,ph*.2))-.5)*.07;                                                /* 이 파도가 부서지는 선 */
      float bm=.55+.45*smoothstep(.25,.6,noise(vec2(w.y*1.6+ws*1.3,ph*.3)));                                             /* 어떤 구간은 덜 부서짐 */
      float shoal=smoothstep(.62,sbk,nf), brk=smoothstep(sbk,sbk-.035,nf)*bm;
      float wd=x<0.?.012+.03*(1.-shoal):.035+.035*(1.-shoal);
      float seg=.3+1.2*noise(vec2(w.y*1.1+ws,ph*.3))*(.6+.4*noise(vec2(w.y*4.3+ws,ph*.4)));
      float amp=(.003+.013*shoal)*(1.-.55*brk)*sz*seg*smoothstep(0.,.1,ph), r=exp(-x*x/(wd*wd));
      rH+=amp*r; rD+=amp*r*(-2.*x/(wd*wd)); glow+=r*shoal*(1.-brk);
      front+=exp(-pow((x+.014)/.01,2.))*shoal*(1.-brk);
      float ag=clamp((sbk-nf)/max(sbk,.05),0.,1.);
      float xl=x+.004*(noise(vec2(w.y*18.+ws,ph*.8))-.5)+.002*(noise(vec2(w.y*60.+ws,ph*1.2))-.5);         /* 물마루 앞선이 울퉁불퉁 */
      float lip=exp(-pow(xl/(.003+.006*noise(vec2(w.y*20.+ws,ph*.8))),2.))*brk*(1.-.5*ag)*(.5+.8*noise(vec2(w.y*34.+ws,ph*1.2)));
      float spill=pow(shoal,3.)*(1.-brk)*exp(-pow((x+.006)/.009,2.))*smoothstep(.42,.75,noise(vec2(w.y*13.+ws,ph*.8)))*(.6+.6*noise(vec2(w.y*40.+ws,ph*1.5)));   /* 부서지기 직전 마루에 흰 물보라가 군데군데 */
      lipA+=(lip+spill*.9)*min(1.,.55+.6*sz);
      float bwd=(.05+.13*ag)*(.7+.6*noise(vec2(w.y*2.2+ws,ph*.4)))*min(1.3,.6+.6*sz);   /* 흰 물 덩어리 폭: 구간, 파도마다 다름 */
      float dd=max(xl,0.)/bwd, msk=brk*smoothstep(-.002,.002,xl)*smoothstep(.56,.4,ph), v=msk*(1.-min(dd,1.)), q4=v*v*v*v+1e-6;
      bV=max(bV,v); bW+=q4; bD+=q4*min(dd,1.); bX+=q4*xl; bS+=q4*fk*7.31; bA+=q4*ag;   /* 겹치는 파도는 부드럽게 섞음 */
      float trail=brk*smoothstep(-.004,.004,x)*exp(-max(x,0.)/(.035+.12*ag))*(1.-.45*ag);
      cov+=brk*exp(-pow((x+.01)/.012,2.))*.18*(1.-ag)*min(1.,.55+.6*sz);
      lace+=trail*min(1.2,.5+.7*sz);
    } else {
      float r=(ph-.55)/.45, ru=-R*sin(pow(r,.6)*3.14159), up=1.-smoothstep(.3,.5,r);
      ru*=1.+.8*(noise(vec2(w.y*7.+ws,ph*.5))-.5)*smoothstep(0.,.25,r)+.25*(noise(vec2(w.y*22.+ws,ph*.9))-.5);   /* 물 끝이 손가락처럼 불규칙 */
      edge=min(edge,ru);
      lace+=exp(-max(s,0.)/.12)*smoothstep(-.004,.004,s)*(1.-r)*.5;      /* 남은 거품 띠가 흩어짐 */
      float xs=s-ru, inS=smoothstep(0.,.003,xs);
      swE+=inS*smoothstep((.004+.016*up)*(.4+1.2*noise(vec2(w.y*16.+ws,ph*.7))),0.,xs)*(1.15-r*.6);   /* 하얀 가장자리도 굵기 제각각 */
      float ins=inS*smoothstep(.04,0.,s);
      sheet=max(sheet,ins); lace+=ins*(1.-r)*(.25+.45*up);
      float bw=smoothstep(.45,.6,r);                                        /* 물이 빠지며 모래에 남는 거품 */
      lace+=bw*smoothstep(ru,ru-.003,s)*smoothstep(-R-.004,-R+.006,s)*(1.-r)*1.2;
      gloss=max(gloss,smoothstep(ru+.002,ru-.004,s)*smoothstep(-R-.006,-R+.004,s)*(1.-.7*r));
    }
  }
  float ftx=0., foam=0.;
  if(s>-.24){                                                                            /* 거품은 물가 근처에서만 계산 (가볍게) */
    float wv=.06+.12*noise(w*2.3+vec2(0.,t*.02));
    vec2 wq=w+vec2(fbm(w*6.+vec2(t*.04,0.)),fbm(w*6.+vec2(3.7,t*.03)))*wv;              /* 거품 무늬를 비틀어 규칙성 제거 */
    vec2 W1=worley(wq*vec2(34.,26.)*(.8+.4*noise(w*1.7))+vec2(t*.05,t*.012),t*.3), W2=worley(wq*vec2(80.,64.)+7.,t*.55);
    float brkup=smoothstep(.38,.72,fbm(wq*11.+vec2(-t*.06,t*.02)));                      /* 거품이 군데군데만 이어지게 */
    float lacePat=clamp(((1.-smoothstep(.0,.16,W1.y-W1.x))*(.45+.55*noise(wq*90.))*.85+(1.-smoothstep(0.,.12,W2.y-W2.x))*.25)*brkup+smoothstep(.62,.85,fbm(wq*22.))*.35,0.,1.);
    bD/=bW; bX/=bW; bS/=bW; bA/=bW;
    float pw=wwPat(vec2(s*1.1+t*.035,w.y),t);                                  /* 무늬는 바다 위에 고정, 천천히 해안 쪽으로 흐름 */                                        /* 파도와 함께 밀려오는 흰 물 */
    float th=mix(-.15,.7,bD)+.06*bA;
    float ww=smoothstep(0.,.15,bV)*smoothstep(th,th+.32,pw)*(.6+.4*smoothstep(.25,.75,pw))*(.75+.25*(1.-bD));
    float ps=wwPat(vec2(s*.9,w.y*1.1)+vec2(t*.015,3.3),t*.6);                            /* 물 끝 거품도 알갱이로 */
    cov+=ww*1.05+lipA*mix(.25,.8,smoothstep(.3,.6,pw))+swE*smoothstep(.22,.55,ps)*1.1;
    ftx=foamTex(w,t); foam=foamMix(cov,ftx); float lc=clamp(lace,0.,1.4);
    foam=max(foam,clamp(lacePat*smoothstep(.05,.6,lc)*1.05+smoothstep(.85,1.4,lc)*.45*brkup,0.,1.)*(.85+.15*smoothstep(.5,.95,noise(w*420.))));
  }
  float wm=smoothstep(-.0015,.0015,s-edge);

  /* 모래 */
  float e=.0016;
  float h0=sandH(w,s), hx=sandH(w+vec2(e,0.),s), hy=sandH(w+vec2(0.,e),s);
  vec3 sn=normalize(vec3(-(hx-h0)/e*.004,(hy-h0)/e*.004,1.));
  vec3 L=normalize(vec3(-.55,.5,.67));
  float dif=clamp(dot(sn,L),0.,1.);
  vec3 alb=sandAlb(w);
  vec2 tHW=titleHW(w); float th=tHW.x+trailH(w);
  alb*=1.-.2*smoothstep(0.,-.45,th);
  float tw=tHW.y;                                                                    /* 글씨 주변 젖은 모래 */
  alb=mix(alb,alb*vec3(.9,.88,.84),tw*.6);
  float wet=smoothstep(-.2*uRun,-.13*uRun,s), damp=smoothstep(-.17*uRun,0.,s);
  alb=mix(alb,alb*vec3(.76,.72,.66),wet*(.6+.4*damp));
  vec3 sand=alb*(.45+.68*dif);
  vec3 rr=reflect(vec3(0.,0.,-1.),sn);
  sand+=vec3(.9,.95,1.)*wet*damp*(.05+.25*pow(max(dot(rr,L),0.),40.));
  { float pool=smoothstep(.22,.45,-th)*tw;                                                    /* 홈에 고인 맑은 물 (하늘빛 반사) */
    sand=mix(sand,sand*vec3(.93,.97,1.)+vec3(.03,.05,.07),pool*.5);
    sand+=vec3(.95,.98,1.)*(tw*.04+pool*.3)*pow(max(dot(rr,L),0.),30.); }
  sand=mix(sand,sand*vec3(.86,.85,.82),gloss*.5); sand+=vec3(.85,.93,1.)*gloss*(.07+.35*pow(max(dot(rr,L),0.),28.));   /* 막 물이 빠진 반짝이는 모래 */

  /* 물 */
  float hh=0.,lap=0.; vec2 g=vec2(0.);
  if(uSimOn>.5){
    vec2 ee=uST*1.25;
    float tl=texture(uSim,uv+vec2(-ee.x,ee.y)).r, tc=texture(uSim,uv+vec2(0.,ee.y)).r, tr=texture(uSim,uv+ee).r;
    float ml=texture(uSim,uv-vec2(ee.x,0.)).r, c0=texture(uSim,uv).r, mr=texture(uSim,uv+vec2(ee.x,0.)).r;
    float bl=texture(uSim,uv-ee).r, bc=texture(uSim,uv-vec2(0.,ee.y)).r, br=texture(uSim,uv+vec2(ee.x,-ee.y)).r;
    hh=c0; lap=(tl+tc+tr+ml+mr+bl+bc+br)*.125-c0;
    g=vec2(((tr+2.*mr+br)-(tl+2.*ml+bl))/(8.*ee.x*uAsp),-((tl+2.*tc+tr)-(bl+2.*bc+br))/(8.*ee.y))*.5;
  }
  float a0=.0018*sin(w.x*8.+w.y*3.-t)+.0015*sin(w.y*10.-w.x*2.+t*.8)+.0011*(noise(w*7.+vec2(t*.2,-t*.15))-.5);
  float ax=.0018*sin((w.x+.002)*8.+w.y*3.-t)+.0015*sin(w.y*10.-(w.x+.002)*2.+t*.8)+.0011*(noise((w+vec2(.002,0.))*7.+vec2(t*.2,-t*.15))-.5);
  float ay=.0018*sin(w.x*8.+(w.y+.002)*3.-t)+.0015*sin((w.y+.002)*10.-w.x*2.+t*.8)+.0011*(noise((w+vec2(0.,.002))*7.+vec2(t*.2,-t*.15))-.5);
  g+=vec2(ax-a0,ay-a0)/.002*smoothstep(0.,.06,s)+sg*rD;
  { vec2 mp=w*vec2(95.,70.)+vec2(t*.5,-t*.25); float m0=noise(mp), mx=noise(mp+vec2(.19,0.)), my=noise(mp+vec2(0.,.14));   /* 잔물결 */
    float gust=.3+1.4*smoothstep(.35,.8,noise(w*vec2(1.1,.8)+vec2(t*.05,-t*.03))*.7+noise(w*3.3-vec2(t*.09,0.))*.3);   /* 돌풍이 지나간 자리만 반짝 */
    g+=vec2(mx-m0,my-m0)*.16*smoothstep(0.,.05,s)*(.6+.4*smoothstep(.05,.4,s))*gust; }
  if(s>.02){ float ph2=(s*.85+w.y*.52)*36.-t*1.25, a2=.006*smoothstep(.06,.4,s)*(.35+.65*noise(w*1.7+vec2(t*.02,0.)));   /* 엇갈려 오는 잔너울 */
    g+=vec2(.85,.52)*cos(ph2)*a2*36.*.9; float ph3=(s*.95-w.y*.3)*58.-t*1.9; g+=vec2(.95,-.3)*cos(ph3)*.0022*58.*smoothstep(.03,.25,s)*noise(w*3.1-t*.04); }
  g*=wm;
  vec3 n=normalize(vec3(-g.x,g.y,1.));
  float d=s>0.?clamp(s*1.5,0.,1.15)+.04:.006*sheet;
  d+=rH*2.;
  vec3 water=vec3(0.);
  if(wm>.001){                                                                            /* 물이 보이는 곳만 계산 (가볍게) */
  vec2 bw=w-vec2(n.x,-n.y)*(d+.01)*.05;
  vec3 bed=sandAlb(bw)*vec3(.82,.79,.72);
  float cz=0.; {                                                                          /* 물밑 빛무늬: 두 겹이 엇갈리고, 비틀리고, 군데군데만 강하게 (반복 무늬 X) */
    vec2 cw=bw+vec2(noise(bw*7.+vec2(t*.15,0.)),noise(bw*7.+vec2(4.1,t*.12)))*.07+vec2(noise(bw*19.+t*.3),noise(bw*19.+vec2(2.,-t*.25)))*.018;
    vec2 A=worley(cw*vec2(24.,20.)+vec2(t*.04,-t*.03),t*.9), Bc=worley(cw.yx*vec2(15.,18.)+vec2(-t*.05,t*.02)+3.7,t*.65);
    float la=1.-smoothstep(0.,.09,A.y-A.x), lb=1.-smoothstep(0.,.12,Bc.y-Bc.x);
    cz=(la*lb*2.4+(la+lb)*.2)*smoothstep(.2,.65,noise(bw*2.2+vec2(t*.02,-t*.015))*.7+noise(bw*5.3-t*.04)*.3); }   /* 겹치는 곳만 밝게, 군데군데만 */
  bed*=clamp(.95+.5*cz*smoothstep(0.,.025,s)*(1.-smoothstep(.02,.13,s))-lap*14.,.6,1.6);   /* 물결 빛무늬는 얕은 곳에서만 */
  water=bed*exp(-d*vec3(2.1,.42,.30));
  float pat=fbm(w*vec2(1.4,1.1)+vec2(t*.008,-t*.005)), pat2=fbm(w*vec2(5.,2.)+vec2(-t*.03,t*.02));   /* 모래톱, 해초, 바람결 얼룩 */
  water=mix(water,mix(vec3(.04,.62,.68),vec3(.02,.33,.52),smoothstep(.25,.9,d+(pat-.5)*.5)),(1.-exp(-d*1.6))*.62);
  water*=1.+(pat-.5)*.3*smoothstep(.05,.3,s)+(pat2-.5)*.1*smoothstep(.02,.2,s);
  float weed=smoothstep(.6,.78,fbm(w*vec2(2.6,2.1)+vec2(5.3,1.7)))*smoothstep(.1,.22,s)*(1.-smoothstep(.55,.9,s));   /* 물속 해초, 바위 그늘 */
  water=mix(water,water*vec3(.55,.68,.62),weed*.7);
  float bar=smoothstep(.55,.75,fbm(w*vec2(.9,2.4)+vec2(-2.,t*.004)))*smoothstep(.15,.3,s);                          /* 얕은 모래톱 */
  water=mix(water,water*vec3(1.18,1.14,1.02)+vec3(.04,.05,.03),bar*.45);
  water*=1.1;
  water+=vec3(.05,.22,.18)*glow*smoothstep(0.,.05,s);
  water*=1.-.2*clamp(front,0.,1.)*smoothstep(0.,.04,s);
  vec3 r=reflect(vec3(0.,0.,-1.),n);
  float F=.02+.98*pow(1.-n.z,5.);
  water=mix(water,vec3(.88,.96,1.),clamp(F*6.,0.,.33));
  water+=vec3(1.,.98,.92)*(pow(max(dot(r,L),0.),240.)*1.1+pow(max(dot(r,L),0.),1400.)*3.);
  water+=vec3(1.)*smoothstep(.015,.04,hh)*.3;
  }

  vec3 col=mix(sand,water,wm);
  col*=1.-.1*smoothstep(.006,0.,abs(s-edge-.004));
  col*=1.-.06*smoothstep(0.,.5,cov)*(1.-foam)*wm;
  vec2 fg=vec2(dFdx(foam),-dFdy(foam))*uRes.y*.0045; fg/=max(1.,length(fg));                                   /* 거품 덩어리 입체감 (뭉친 곳 밝고 골은 푸르스름) */
  float flit=clamp(.5+dot(fg,vec2(-.6,.8))*.5,0.,1.);
  vec3 fcol=mix(vec3(.78,.88,.90),vec3(1.,1.,.985),smoothstep(.2,.95,foam*(.55+.45*ftx)));
  fcol*=.9+.16*flit; fcol=mix(fcol,vec3(.70,.84,.88),.12*(1.-flit)*smoothstep(.4,.9,foam));                       /* 얇은 거품은 물빛이 비침 */
  col=mix(col,fcol,foam*mix(.75,1.,smoothstep(.3,.9,cov)));
  vec2 cq=w*vec2(.5,.42)+vec2(t*.016,t*.009); float cloud=smoothstep(.42,.78,noise(cq*1.3)*.65+noise(cq*3.1)*.35);                                      /* 구름 그림자 */
  col=mix(col,col*vec3(.74,.8,.9),cloud*.6);
  if(any(isnan(col))||any(isinf(col))) col=sand;
  col=clamp(col,0.,1.);
  col+=(hash(gl_FragCoord.xy+fract(t))-.5)/255.;
  fragColor=vec4(mix(vec3(.91,.87,.79),col,uFade),1.);
}`;

/* WebGL */
const cv=$('beach');
const gl=cv.getContext('webgl2',{antialias:false,alpha:true,depth:false,stencil:false,premultipliedAlpha:false,preserveDrawingBuffer:DEBUG,powerPreference:'high-performance'});
let ok=!!gl, P,Pq, U={}, V={}, simOn=false, sim=null, lostN=0;
function prog(fs){ const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  const p=gl.createProgram(); gl.attachShader(p,mk(gl.VERTEX_SHADER,VS)); gl.attachShader(p,mk(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }
function initGL(){ try{ if(!gl) throw new Error('no webgl2');
  P=prog(FS); Pq=prog(SIM);
  ['uSim','uTrail','uTitle','uRes','uST','uER','uEA','uECount','uTrailWorld','uTime','uAsp','uScroll','uSimOn','uFade','uBase','uAmp','uCalm','uRun'].forEach(n=>U[n]=gl.getUniformLocation(P,n));
  ['uPrev','uTex','uDrop','uAsp','uShift'].forEach(n=>V[n]=gl.getUniformLocation(Pq,n));
  gl.bindVertexArray(gl.createVertexArray());
  simOn=!!gl.getExtension('EXT_color_buffer_float'); ok=true;
}catch(e){ console.warn('[BADA]',e.message); ok=false; document.documentElement.classList.add('no-gl'); } }
initGL();
/* 그래픽 컨텍스트가 끊기면(메모리 부족, 앱 전환 등) 페이지를 다시 불러오지 않고 그 자리에서 복구.
   두 번째로 끊기면 해상도를 낮추고, 세 번째면 모래색 정적 배경만 남김 */
cv.addEventListener('webglcontextlost',e=>{ e.preventDefault(); ok=false; lostN++; });
cv.addEventListener('webglcontextrestored',()=>{
  if(lostN>=3){ document.documentElement.classList.add('no-gl'); return; }
  if(lostN>=2){ scale=Math.min(scale,.5); try{ sessionStorage.setItem('bada_lq','1'); }catch(_){} }
  initGL(); if(!ok) return; sim=null; titleTex=null; trailTex=null;   /* 모래 자국(2D 캔버스)은 그대로 두고 GPU 쪽만 새로 */
  resize(); if(!APP) drawTitle(); });

function tex(min){ gl.activeTexture(gl.TEXTURE5); const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,min||gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE); return t; }
function makeSim(w,h){ const mk=()=>{ const t=tex(); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);
    const f=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,f); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); return {t,f}; };
  const s={w,h,a:mk(),b:mk()}; if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) simOn=false; gl.bindFramebuffer(gl.FRAMEBUFFER,null); return s; }
let shift=0;
function simPass(d){ gl.useProgram(Pq); gl.bindFramebuffer(gl.FRAMEBUFFER,sim.b.f); gl.viewport(0,0,sim.w,sim.h);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,sim.a.t); gl.uniform1i(V.uPrev,0);
  gl.uniform2f(V.uTex,1/sim.w,1/sim.h); gl.uniform1f(V.uAsp,sim.w/sim.h); gl.uniform1f(V.uShift,shift); shift=0;
  gl.uniform4fv(V.uDrop,d||[0,0,0,0]); gl.drawArrays(gl.TRIANGLES,0,3); const x=sim.a; sim.a=sim.b; sim.b=x; }

let W=2,H=2,cw=1,ch=1,scale=1, base=.64, amp=1;
/* 그래픽이 약한 기기: 처음부터 해상도를 낮춰서 시작. 한 번 그래픽이 끊겼던 기기는 더 낮춰서 */
let LQ=false; try{ LQ=sessionStorage.getItem('bada_lq')==='1'; }catch(e){}
if(LQ) scale=.5; else if((navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4) scale=.75;
/* 렌더 해상도: 화면 픽셀 x scale, 단 전체 픽셀 수는 상한 안에서 (전체 화면 셰이더라 픽셀 수가 곧 부하) */
const COARSE=matchMedia('(pointer:coarse)').matches, MAXPX=COARSE?9e5:2.2e6;
function setRes(){ let d=Math.min(devicePixelRatio||1,2)*scale; const px=cw*ch*d*d; if(px>MAXPX) d*=Math.sqrt(MAXPX/px);
  const w=Math.max(2,Math.round(cw*d)), h=Math.max(2,Math.round(ch*d)); if(w===W&&h===H) return; W=w; H=h; cv.width=W; cv.height=H; }
function resize(){ cw=document.documentElement.clientWidth||innerWidth; ch=innerHeight; setRes(); cv.style.height=ch+'px';
  base=APP?appBase()/ch:(cw/ch)*(cw<700?.84:.66); amp=APP?(cw<700?.22:.55):(cw<700?.5:1);
  if(ok&&simOn){ const sh=Math.round(Math.min(420,Math.max(220,ch/2))), sw=Math.round(sh*cw/ch); if(!sim||sim.w!==sw||sim.h!==sh) sim=makeSim(sw,sh); }
  layoutTitle(); buildTrail(); calcCalm(); turtlesLayout(); }

/* 모래에 새길 글자들: #titleSlot + .engrave[data-code] */
let titleTex=null, engR=new Float32Array(32), engA=new Float32Array(32), engN=0, slots=[];
const ROWH=[300,120];
/* 파도에 반쯤 지워진 글씨: 군데군데 씻겨 나가고, 물결 방향으로 번지고, 주변은 젖어 있음
   R 채널 = 홈 깊이, G 채널 = 젖은 정도 */
function washTitle(x,x0,y0,w,h){ const im=x.getImageData(x0,y0,w,h), d=im.data, N=w*h, r=new Float32Array(N);
  for(let i=0;i<N;i++) r[i]=d[i*4]/255;
  const mk=G=>{ const gw=Math.ceil(w/G)+2, gh=Math.ceil(h/G)+2, g=new Float32Array(gw*gh); for(let i=0;i<g.length;i++) g[i]=Math.random();
    return (px,py)=>{ const fx=px/G, fy=py/G, ix=fx|0, iy=fy|0, tx=fx-ix, ty=fy-iy, sx=tx*tx*(3-2*tx), sy=ty*ty*(3-2*ty);
      const a=g[iy*gw+ix], b=g[iy*gw+ix+1], c=g[(iy+1)*gw+ix], e=g[(iy+1)*gw+ix+1]; return a+(b-a)*sx+(c-a)*sy+(a-b-c+e)*sx*sy; }; };
  const big=mk(70), mid=mk(22), fine=mk(6);
  /* 1) 물결이 쓸고 간 방향(가로)으로 살짝 번짐 */
  const sm=new Float32Array(N);
  for(let py=0;py<h;py++){ let a=0, b=0; for(let px=0;px<w;px++){ const k=py*w+px; a=Math.max(r[k],a*.6); sm[k]=a; }
    for(let px=w-1;px>=0;px--){ const k=py*w+px; b=Math.max(r[k],b*.65); sm[k]=Math.max(sm[k]*.2,b*.2,r[k]); } }
  /* 2) 젖은 영역 = 넓게 흐린 글씨 (가로, 세로 상자 흐림) */
  const wet=new Float32Array(N), tmp=new Float32Array(N), RW=7;
  for(let py=0;py<h;py++){ let acc=0; for(let px=-RW;px<w;px++){ if(px+RW<w) acc+=sm[py*w+px+RW]; if(px-RW-1>=0) acc-=sm[py*w+px-RW-1]; if(px>=0) tmp[py*w+px]=acc/(2*RW+1); } }
  for(let px=0;px<w;px++){ let acc=0; for(let py=-RW;py<h;py++){ if(py+RW<h) acc+=tmp[(py+RW)*w+px]; if(py-RW-1>=0) acc-=tmp[(py-RW-1)*w+px]; if(py>=0) wet[py*w+px]=acc/(2*RW+1); } }
  /* 3) 파도에 씻겨 군데군데 얕아지거나 끊김 + 가장자리 부슬부슬 */
  for(let py=0;py<h;py++) for(let px=0;px<w;px++){ const k=py*w+px, B=big(px,py), M=mid(px,py), F=fine(px,py);
    const keep=Math.min(1,Math.max(.62,.75+(B-.4)*.9));                                         /* 살짝만 옅어진 곳이 있음 */
    let v=sm[k]*keep; const edge=1-Math.abs(v*2-1); v=Math.max(0,Math.min(1,v+(F-.5)*.22*edge));
    const wt=Math.min(1,wet[k]*.9+v*.35);
    d[k*4]=v*255; d[k*4+1]=wt*255; d[k*4+2]=0; }
  x.putImageData(im,x0,y0); }
function drawTitle(){ if(!ok) return;
  slots=[...document.querySelectorAll('.engrave')].slice(0,8);
  if(!slots.length){ engN=0; if(!titleTex){ titleTex=tex(gl.LINEAR); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D,titleTex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)); } return; }
  const c=document.createElement('canvas'); c.width=2048; const rows=slots.map((el,i)=>i===0?ROWH[0]:ROWH[1]);
  c.height=rows.reduce((a,b)=>a+b+24,0); const x=c.getContext('2d');
  x.fillStyle='#000'; x.fillRect(0,0,c.width,c.height); x.fillStyle='#fff'; x.textBaseline='middle';
  let y=0; const uvs=[];
  slots.forEach((el,i)=>{ const txt=i===0?'BADA':el.dataset.code, fs=i===0?250:84;
    x.font=`600 ${fs}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    let tw, rh=rows[i];
    if(i===0){ x.font=`400 ${fs*1.08}px "Jua", "NanumSquareRound", sans-serif`; try{ x.letterSpacing="8px"; }catch(e){} x.filter="blur(2px)";
      tw=Math.min(2000,x.measureText(txt).width)+40; x.fillText(txt,20,y+rh/2,2000); x.filter="none"; try{ x.letterSpacing="0px"; }catch(e){}
      washTitle(x,0,y,Math.ceil(tw),rh); }
    else { tw=Math.min(2000,x.measureText(txt).width)+20; for(let k=0;k<3;k++){ x.globalAlpha=k?.35:1; x.fillText(txt,10+(Math.random()-.5)*4,y+rh/2+(Math.random()-.5)*4,2000); } x.globalAlpha=1; }
    uvs.push([0,y/c.height,tw/c.width,(y+rh)/c.height,tw/rh]);
    if(i>0){ el.dataset.asp=(tw/rh).toFixed(4); el.style.width=(el.offsetHeight*tw/rh)+'px'; } else el.style.aspectRatio=(tw/rh).toFixed(3);
    y+=rh+24; });
  x.filter=`blur(${3}px)`; x.drawImage(c,0,0); x.filter='none';
  if(!titleTex) titleTex=tex(gl.LINEAR_MIPMAP_LINEAR);
  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D,titleTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c); gl.generateMipmap(gl.TEXTURE_2D);
  engN=slots.length; uvs.forEach((u,i)=>engA.set(u.slice(0,4),i*4)); layoutTitle(); }
function layoutTitle(){ slots.forEach((el,i)=>{ if(el.dataset.asp) el.style.width=(el.offsetHeight*el.dataset.asp)+'px'; const r=el.getBoundingClientRect(); engR.set([r.left/ch,(r.top+scrollY)/ch,r.width/ch,r.height/ch],i*4); }); }

/* 모래 드래그 자국 (페이지 전체 좌표) */
let trail=null, trailCtx=null, trailTex=null, trailDirty=false, trailFull=true, trailWorld=[1,1], dirtyR=null;
function markDirty(x0,y0,x1,y1){ const k=trail.width/trailWorld[0], p=6; const r=[Math.floor(Math.min(x0,x1)*k-p),Math.floor(Math.min(y0,y1)*k-p),Math.ceil(Math.max(x0,x1)*k+p),Math.ceil(Math.max(y0,y1)*k+p)];
  dirtyR=dirtyR?[Math.min(dirtyR[0],r[0]),Math.min(dirtyR[1],r[1]),Math.max(dirtyR[2],r[2]),Math.max(dirtyR[3],r[3])]:r; trailDirty=true; }
function buildTrail(){ if(!ok) return; const pageH=APP?4:document.documentElement.scrollHeight/ch, aspW=cw/ch;
  const pxPerUnit=Math.min(380,4096/pageH); const tw=Math.round(aspW*pxPerUnit), th=Math.round(pageH*pxPerUnit);
  const old=trail; trail=document.createElement('canvas'); trail.width=tw; trail.height=th; trailCtx=trail.getContext('2d',{willReadFrequently:true});
  trailCtx.fillStyle='#000'; trailCtx.fillRect(0,0,tw,th); if(old) trailCtx.drawImage(old,0,0,tw,th);
  trailWorld=[aspW,pageH]; if(!trailTex) trailTex=tex(gl.LINEAR); trailDirty=true; trailFull=true; }
function stroke(ax,ay,bx,by){ const k=trail.width/trailWorld[0]; trailCtx.strokeStyle='#fff'; trailCtx.lineCap='round'; trailCtx.lineWidth=Math.max(3,.011*k);
  trailCtx.globalAlpha=.9; trailCtx.beginPath(); trailCtx.moveTo(ax*k,ay*k); trailCtx.lineTo(bx*k,by*k); trailCtx.stroke(); trailCtx.globalAlpha=1; markDirty(ax,ay,bx,by); }

if(ok&&!APP){ drawTitle(); if(document.fonts) Promise.all([document.fonts.load('400 120px "Jua"'),document.fonts.ready]).catch(()=>{}).then(()=>{ drawTitle(); layoutTitle(); }); }

/* 입력 */
const drops=[]; let last=null, drawing=false, lastW=null;
let tideT=0; const h1=n=>{ const v=Math.sin(n)*43758.5453; return v-Math.floor(v); }, n1=x=>{ const i=Math.floor(x); let f=x-i; f=f*f*(3-2*f); return h1(i)+(h1(i+1)-h1(i))*f; };
const shoreAt=y=>base+amp*(.04*Math.sin(y*1.1+.6)+.05*(n1(y*1.7+3)-.5)+.022*(n1(y*4.6+11)-.5)+.007*(n1(y*12+5)-.5)+.016*Math.sin(tideT*.045)+.008*Math.sin(tideT*.11+y*.8)+.006*Math.sin(y*2.1-tideT*.07));
const toWorld=e=>[e.clientX/ch,scrollY/ch+e.clientY/ch];
addEventListener('pointerdown',e=>{ if(e.button!==0||e.target.closest('a,button,input,summary,details,table,h2,h3,h4,p,.no,.turtle,.panel,.modal,textarea,select,label,.top .hello')) return;
  const wpos=toWorld(e); if(wpos[0]<shoreAt(wpos[1])-.03&&e.pointerType==='mouse'){ drawing=true; lastW=wpos; e.preventDefault(); }
  else drops.push([e.clientX/cw,1-e.clientY/ch,.04,.045]); });
addEventListener('pointerup',()=>{ drawing=false; lastW=null; });
addEventListener('pointermove',e=>{ const now=performance.now(), u=e.clientX/cw, v=1-e.clientY/ch, wpos=toWorld(e);
  if(drawing&&ok){ if(wpos[0]<shoreAt(wpos[1])-.02) stroke(lastW[0],lastW[1],wpos[0],wpos[1]); lastW=wpos; }
  if(wpos[0]>shoreAt(wpos[1])-.01){
    if(last){ const dx=(u-last.u)*cw/ch, dy=v-last.v, d=Math.hypot(dx,dy);
      if(d>.006){ const spd=Math.min(1,d/(Math.max(8,now-last.t)/1000)/1.6), n=Math.min(12,Math.ceil(d/.007));
        for(let i=1;i<=n;i++){ const k=i/n; drops.push([last.u+(u-last.u)*k,last.v+(v-last.v)*k,.018+.016*spd,.006+.01*spd]); } last={u,v,t:now}; } }
    else last={u,v,t:now};
  } else last=null; },{passive:true});
document.addEventListener('pointerleave',()=>{ last=null; drawing=false; });

/* HUD */
let calmX=.5;
function calcCalm(){ if(APP){ const m=document.querySelector('.app'); calmX=m?(m.getBoundingClientRect().right/ch+.03):3; return; } const r=$('about')?.firstElementChild?.getBoundingClientRect(); calmX=r?(r.right/ch):.5; }
const hud=$('hud'); let hudT=0, fps=60, frames=0, fpsT=performance.now();
if(hud) hud.hidden=!DEBUG;   /* 개발용 표시는 ?debug 일 때만 */
function hudTick(now){ if(!DEBUG) return; frames++; if(now-fpsT>500){ fps=frames*1000/(now-fpsT); frames=0; fpsT=now; }
  if(now-hudT>250){ hudT=now; hud.innerHTML=`<b>WAVE SOLVER</b> ${simOn&&sim?sim.w+'×'+sim.h:'off'}, 2 step/frame<br>${fps.toFixed(0)} fps, render ${W}×${H}`; } }

/* 바다거북 turtles: 해변 곳곳에서 Python turtle 프로그램을 실행 */
const rnd=(a,b)=>a+Math.random()*(b-a), pick=a=>a[Math.floor(Math.random()*a.length)], ri=(a,b)=>Math.floor(rnd(a,b+1));
/* 명령 빌더: fd/bk/lt/rt/pu/pd/go/save/restore/spd/w(선 굵기): line = 강조할 코드 줄 */
function B(){ const c=[]; const o={c,
  fd:(d,l)=>c.push({op:'fd',v:d,l}), bk:(d,l)=>c.push({op:'bk',v:d,l}), lt:(a,l)=>c.push({op:'lt',v:a,l}), rt:(a,l)=>c.push({op:'rt',v:a,l}),
  pu:l=>c.push({op:'pu',l}), pd:l=>c.push({op:'pd',l}), go:(x,y,l)=>c.push({op:'go',x,y,l}), seth:(a,l)=>c.push({op:'seth',v:a,l}),
  save:()=>c.push({op:'save'}), restore:()=>c.push({op:'restore'}), spd:(v,l)=>c.push({op:'spd',v,l}), w:(v)=>c.push({op:'w',v})}; return o; }
function lsys(ax,rules,n){ let s=ax; for(let i=0;i<n;i++){ let t=''; for(const ch of s) t+=rules[ch]??ch; s=t; } return s; }
const PROG={
  star(){ const N=pick([5,7,9,11]), k=Math.floor(N/2), A=+(360*k/N).toFixed(1), b=B();
    for(let i=0;i<N;i++){ b.fd(1,2); b.rt(A,3); }
    return {name:'star.py',code:['import turtle as t',`for i in range(${N}):`,'    t.forward(L)',`    t.right(${A})`],b}; },
  spiral(){ const A=pick([89,91,119,121,59,61,144.5]), n=ri(38,64), b=B();
    for(let i=1;i<=n;i++){ b.fd(i,2); b.lt(A,3); }
    return {name:'spiral.py',code:[`for i in range(1, ${n+1}):`,'    t.forward(i * k)',`    t.left(${A})`],b,fixLine:0}; },
  spirograph(){ const A=pick([170,165,158,175,162]), n=ri(36,60), b=B();
    for(let i=0;i<n;i++){ b.fd(1,1); b.rt(A,2); }
    return {name:'spirograph.py',code:[`for i in range(${n}):`,'    t.forward(L)',`    t.right(${A})`],b}; },
  koch(){ const n=ri(2,3), b=B(); const k=(d,l)=>{ if(!d){ b.fd(1,3); return; } k(d-1); b.lt(60,4); k(d-1); b.rt(120,4); k(d-1); b.lt(60,4); k(d-1); };
    for(let i=0;i<3;i++){ k(n); b.rt(120,6); }
    return {name:'koch.py',code:['def koch(n, L):','    if n == 0:','        t.forward(L); return','    koch(n-1, L/3); t.left(60) ...',`for _ in range(3):`,`    koch(${n}, L)`,'    t.right(120)'],b}; },
  sierpinski(){ const n=ri(3,4), b=B();
    const tri=(d)=>{ if(!d){ for(let i=0;i<3;i++){ b.fd(1,3); b.lt(120,3); } return; }
      tri(d-1); b.pu(); b.fd(Math.pow(2,d-1),4); b.pd(); tri(d-1); b.pu(); b.bk(Math.pow(2,d-1),4); b.lt(60,4); b.fd(Math.pow(2,d-1),4); b.rt(60,4); b.pd(); tri(d-1); b.pu(); b.lt(60,4); b.bk(Math.pow(2,d-1),4); b.rt(60,4); b.pd(); };
    tri(n);
    return {name:'sierpinski.py',code:['def tri(n, L):','    if n == 0:','        for _ in range(3): t.forward(L); t.left(120)','    tri(n-1, L/2); move(...)','    tri(n-1, L/2); move(...); tri(n-1, L/2)',`tri(${n}, L)`],b}; },
  dragon(){ const n=ri(9,11), s=lsys('FX',{X:'X+YF+',Y:'-FX-Y'},n), b=B();
    for(const ch of s){ if(ch==='F') b.fd(1,3); else if(ch==='+') b.rt(90,4); else if(ch==='-') b.lt(90,4); }
    return {name:'dragon.py',code:[`s = lsystem('FX', {'X':'X+YF+','Y':'-FX-Y'}, ${n})`,'for c in s:',"    if c == 'F': t.forward(L)","    elif c == '+': t.right(90)","    elif c == '-': t.left(90)"],b,fast:true}; },
  hilbert(){ const n=ri(3,4), s=lsys('A',{A:'+BF-AFA-FB+',B:'-AF+BFB+FA-'},n), b=B();
    for(const ch of s){ if(ch==='F') b.fd(1,2); else if(ch==='+') b.lt(90,3); else if(ch==='-') b.rt(90,3); }
    return {name:'hilbert.py',code:[`s = lsystem('A', {'A':'+BF-AFA-FB+', 'B':'-AF+BFB+FA-'}, ${n})`,'for c in s:',"    if c == 'F': t.forward(L)","    else: t.left(90) if c == '+' else t.right(90)"],b,fast:n>3}; },
  plant(){ const n=ri(4,5), A=ri(20,28), s=lsys('X',{X:'F+[[X]-X]-F[-FX]+X',F:'FF'},n), b=B(); b.seth(-90-ri(0,10));
    for(const ch of s){ if(ch==='F') b.fd(1,2); else if(ch==='+') b.rt(A,3); else if(ch==='-') b.lt(A,3); else if(ch==='[') b.save(); else if(ch===']') b.restore(); }
    return {name:'plant.py',code:[`s = lsystem('X', {'X':'F+[[X]-X]-F[-FX]+X', 'F':'FF'}, ${n})`,'for c in s:',"    if c == 'F': t.forward(L)",`    elif c in '+-': t.right(±${A})`,"    elif c == '[': stack.append(t.pos())","    elif c == ']': t.goto(stack.pop())"],b,fast:true}; },
  tree(){ const n=ri(5,6), A=ri(20,32), r=rnd(.62,.72), b=B(); b.seth(-90);
    const tr=(d,l)=>{ if(!d) return; b.fd(l,2); b.lt(A,3); tr(d-1,l*r); b.rt(A*2,3); tr(d-1,l*r); b.lt(A,3); b.bk(l,4); }; tr(n,1);
    return {name:'tree.py',code:['def tree(n, L):','    if n == 0: return',`    t.forward(L); t.left(${A})`,`    tree(n-1, L*${r.toFixed(2)}); t.right(${A*2}); tree(n-1, L*${r.toFixed(2)})`,`    t.left(${A}); t.backward(L)`],b}; },
  maze(rect){ const asp=rect[2]/rect[3], R=ri(5,7), C=Math.max(5,Math.round(R*asp)), b=B();
    const v=Array.from({length:R},()=>Array(C).fill(false)), wall={};
    const key=(a,c,d,e)=>a<d||(a===d&&c<e)?`${a},${c}|${d},${e}`:`${d},${e}|${a},${c}`;
    const st=[[0,0]]; v[0][0]=true; const open=new Set();
    while(st.length){ const [r,c]=st[st.length-1]; const nb=[[r-1,c],[r+1,c],[r,c-1],[r,c+1]].filter(([y,x])=>y>=0&&y<R&&x>=0&&x<C&&!v[y][x]);
      if(!nb.length){ st.pop(); continue; } const [y,x]=pick(nb); open.add(key(r,c,y,x)); v[y][x]=true; st.push([y,x]); }
    b.spd(9,1); b.w(.75);
    const seg=(x0,y0,x1,y1)=>{ b.pu(); b.go(x0,y0,1); b.pd(); b.go(x1,y1,1); };
    seg(0,0,C,0); seg(0,R,C,R); seg(0,1,0,R); seg(C,0,C,R-1);
    for(let r=0;r<R;r++) for(let c=0;c<C;c++){ if(c<C-1&&!open.has(key(r,c,r,c+1))) seg(c+1,r,c+1,r+1); if(r<R-1&&!open.has(key(r,c,r+1,c))) seg(c,r+1,c+1,r+1); }
    const prev={}, q=[[0,0]], seen=new Set(['0,0']);
    while(q.length){ const [r,c]=q.shift(); if(r===R-1&&c===C-1) break;
      for(const [y,x] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) if(y>=0&&y<R&&x>=0&&x<C&&!seen.has(y+','+x)&&open.has(key(r,c,y,x))){ seen.add(y+','+x); prev[y+','+x]=[r,c]; q.push([y,x]); } }
    let path=[[R-1,C-1]]; while(path[0][0]||path[0][1]) path.unshift(prev[path[0][0]+','+path[0][1]]);
    b.spd(1,3); b.w(1.6); b.pu(); b.go(-.5,.5,3); b.pd();
    path.forEach(([r,c])=>b.go(c+.5,r+.5,4)); b.go(C+.5,R-.5,4);
    return {name:'maze.py',code:[`maze = generate(${C}, ${R})        # DFS 백트래킹`,'t.speed(0); draw(maze)','path = bfs(maze, (0, 0), goal)  # 너비 우선 탐색','for cell in path:','    t.goto(cell)'],b,abs:true}; },
  wave(rect){ const asp=rect[2]/rect[3], k=ri(2,4), b=B(), X=10*asp, n=Math.round(60*asp);
    const f=x=>Math.sin(x)+Math.sin(k*x)/k*1.2;
    b.spd(4,1); b.pu(); b.go(0,0,1); b.pd(); b.go(X,0,1); b.pu(); b.go(0,-2.2,1); b.pd(); b.go(0,2.2,1); b.spd(1,3);
    b.pu(); b.go(0,-f(0),3); b.pd(); for(let i=1;i<=n;i++){ const x=i/n*X; b.go(x,-f(x),4); }
    return {name:'tide.py',code:['import math','t.speed(0); draw_axes()',`f = lambda x: math.sin(x) + math.sin(${k}*x)/${k}`,'for x in frange(0, X, dx):','    t.goto(x, f(x))'],b,abs:true}; },
  text(){ const w=pick(TEXTS), b=B(); let cx=0;
    for(const ch of w){ const g=GLY[ch]; if(g){ for(const st of g){ b.pu(3); b.go(cx+st[0][0],st[0][1],3); b.pd(3); for(const q of st.slice(1)) b.go(cx+q[0],q[1],4); } } cx+=ch===' '?4:6; }
    return {name:'write.py',code:['from sandfont import glyphs',`for ch in "${w}":`,'    for stroke in glyphs[ch]:','        t.penup(); t.goto(stroke[0]); t.pendown()','        for p in stroke[1:]: t.goto(p)'],b,abs:true}; },
  walk(){ const n=ri(140,220), b=B(); for(let i=0;i<n;i++){ b.seth(Math.random()*360,2); b.fd(1,3); }
    return {name:'random_walk.py',code:['import random',`for _ in range(${n}):`,'    t.setheading(random.random() * 360)','    t.forward(L)'],b,fast:true}; }
};
/* 명령을 실제 좌표로: 드라이런으로 경계 상자를 구해 그리기 영역에 맞춤 */
function fit(prog,rect){ const cmds=prog.b.c; let x=0,y=0,h=0,pen=true,stack=[]; let mnx=1e9,mny=1e9,mxx=-1e9,mxy=-1e9;
  const ext=(px,py)=>{ mnx=Math.min(mnx,px); mny=Math.min(mny,py); mxx=Math.max(mxx,px); mxy=Math.max(mxy,py); };
  ext(0,0);
  for(const c of cmds){ if(c.op==='fd'||c.op==='bk'){ const d=c.op==='fd'?c.v:-c.v, a=h*Math.PI/180; x+=Math.cos(a)*d; y+=Math.sin(a)*d; if(pen) ext(x,y); }
    else if(c.op==='lt') h-=c.v; else if(c.op==='rt') h+=c.v; else if(c.op==='seth') h=c.v; else if(c.op==='pu') pen=false; else if(c.op==='pd'){ pen=true; ext(x,y); }
    else if(c.op==='go'){ x=c.x; y=c.y; if(pen) ext(x,y); } else if(c.op==='save') stack.push([x,y,h]); else if(c.op==='restore'){ [x,y,h]=stack.pop(); } }
  const m=.08, bw=Math.max(mxx-mnx,1e-6), bh=Math.max(mxy-mny,1e-6);
  const sc=Math.min(rect[2]*(1-2*m)/bw, rect[3]*(1-2*m)/bh);
  const ox=rect[0]+(rect[2]-bw*sc)/2-mnx*sc, oy=rect[1]+(rect[3]-bh*sc)/2-mny*sc;
  return {sc,ox,oy}; }

/* 모래에 쓰는 획 글꼴 (4×6 격자) */
const _O=[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]], _P=[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]];
const GLY={A:[[[0,6],[0,2],[2,0],[4,2],[4,6]],[[0,3.6],[4,3.6]]],B:[[[0,3],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3],[0,6],[3,6],[4,5],[4,4],[3,3]]],C:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5]]],
 D:[[[0,0],[0,6],[2.5,6],[4,4.5],[4,1.5],[2.5,0],[0,0]]],E:[[[4,0],[0,0],[0,6],[4,6]],[[0,3],[3,3]]],G:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,3.5],[2.5,3.5]]],H:[[[0,0],[0,6]],[[4,0],[4,6]],[[0,3],[4,3]]],
 I:[[[1,0],[3,0]],[[2,0],[2,6]],[[1,6],[3,6]]],K:[[[0,0],[0,6]],[[4,0],[0,3.6]],[[1.3,2.7],[4,6]]],L:[[[0,0],[0,6],[4,6]]],M:[[[0,6],[0,0],[2,3],[4,0],[4,6]]],N:[[[0,6],[0,0],[4,6],[4,0]]],O:[_O],P:[_P],
 R:[_P,[[2,3],[4,6]]],S:[[[4,1],[3,0],[1,0],[0,1],[0,2],[1,3],[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]],T:[[[0,0],[4,0]],[[2,0],[2,6]]],U:[[[0,0],[0,5],[1,6],[3,6],[4,5],[4,0]]],W:[[[0,0],[1,6],[2,3],[3,6],[4,0]]],Y:[[[0,0],[2,3],[4,0]],[[2,3],[2,6]]],
 0:[_O,[[3.6,.6],[.4,5.4]]],2:[[[0,1],[1,0],[3,0],[4,1],[4,2],[0,6],[4,6]]],4:[[[3,6],[3,0],[0,4],[4,4]]],6:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3],[1,3],[0,4]]]};
const TEXTS=['BADA','BADA','BADA','BADA','BADA','HELLO BADA','GIT PUSH','CODE','2026','RUN'];
const STAGE_POOLS={app:['star','spiral','spirograph','koch','sierpinski','hilbert','dragon','plant','tree','maze','wave'],hero:['star','spiral','spirograph','koch','sierpinski'],s1:['maze'],s2:['plant','tree'],s3:['hilbert','dragon'],s4:['wave','walk','spirograph']};
const turtles=[]; let turtleN=0;
/* 동물 종류: 거북이(Python turtle), 펭귄(셸), 게(Rust): 실제 마스코트가 아니라 해변 동물로 직접 그린 것 */
const SP={turtle:{tpl:'turtleTpl',rot:90,shy:'except KeyboardInterrupt:  # 깜짝!'},penguin:{tpl:'penguinTpl',rot:90,shy:'^C   # 깜짝!'},crab:{tpl:'crabTpl',rot:0,shy:'panic!("깜짝!");'}};
function makeTurtle(pool,rectFn,sp='turtle',roam=false){ const el=$(SP[sp].tpl).content.firstElementChild.cloneNode(true); el.classList.add('sp-'+sp); document.body.appendChild(el);
  const card=document.createElement('div'); card.className='tcard'; card.setAttribute('aria-hidden','true'); document.body.appendChild(card);
  const T0={pool,rectFn,el,card,sp,roam,id:++turtleN,q:[],cur:null,x:0,y:0,h:-90,pen:true,stack:[],speed:1,width:1,wait:rnd(.3,1.2),erase:0,step:0,total:0,lineEls:[],rect:[0,0,.1,.1],draw:[0,0,.1,.1],placed:false,cx:null,cy:null};
  turtles.push(T0); return T0; }
function turtlesLayout(){ if(!ok) return;
  if(!turtles.length){
    if($('titleSlot')) makeTurtle('hero',()=>{ const hero=$('top').getBoundingClientRect(), y0=(hero.top+scrollY)/ch;
      if(cw>=700){ const t=$('titleSlot').getBoundingClientRect(); const x0=t.right/ch+.05, x1=shoreAt(y0+.5)-.1; return [x0,y0+.1,Math.max(.3,x1-x0),.72]; }
      const b=document.querySelector('.hero .acts').getBoundingClientRect(); const top=(b.bottom+scrollY)/ch+.03; return [.03,top,cw/ch*.8,Math.max(.16,(hero.bottom+scrollY)/ch-top-.08)]; });
    document.querySelectorAll('.stage').forEach(st=>makeTurtle(st.dataset.pool,()=>{ if(!st.offsetParent) return null; const r=st.getBoundingClientRect(), y0=(r.top+scrollY)/ch;
      const x1=Math.min(...[0,.25,.5,.75,1].map(k=>shoreAt(y0+r.height/ch*k)))-(cw>=700?.08:.035); return [r.left/ch,y0,Math.max(.2,x1-r.left/ch),r.height/ch]; }));
    /* 본문 밖 모래 띠와 물가를 돌아다니는 동물들 */
    const yOf=id=>($(id).getBoundingClientRect().top+scrollY)/ch;   /* 페이지에 있는 섹션 기준으로만 (섹션별 페이지 대응) */
    let homes=[['penguin','about',.4],['crab','tracks',.3],['crab','join',.2],['penguin','year',.3],['crab','projects',.3]].filter(h=>$(h[1])).map(([sp,id,o])=>[sp,()=>yOf(id)+o]);
    if(homes.length===1){ const f=homes[0][1]; homes.push(['penguin',()=>f()+1.1]); }
    if(!homes.length) homes=[['crab',()=>.62],['penguin',()=>1.5]];
    homes.forEach(([sp,hy])=>{ const R0=makeTurtle('roam',()=>{ const y=hy(); return [Math.max(calmX+.01,.02),y-.65,.4,1.3]; },sp,true); R0.homeY=hy; });
  }
  turtles.forEach(T=>{ const nr=T.rectFn(); if(nr&&T.prog&&!T.off&&Math.abs(nr[0]-T.rect[0])+Math.abs(nr[1]-T.rect[1])+Math.abs(nr[2]-T.rect[2])+Math.abs(nr[3]-T.rect[3])<.003) return; if(T.prog&&T.draw&&trail) clearArea(T.draw); T.rect=nr; T.off=!T.rect; T.el.style.display=T.off?'none':''; T.card.style.display=T.off?'none':''; if(T.off){ T.rect=[0,-9,.1,.1]; } T.draw=T.rect.slice(); T.q=[]; T.cur=null; T.prog=null; T.travel=null; T.erase=0; T.wait=rnd(.2,1); T.act=null; T.card.classList.remove('on');
    /* 처음부터 모래 위에 쉬고 있는 상태로 배치 */
    T.x=T.draw[0]+T.draw[2]*rnd(.15,.35); T.y=T.draw[1]+T.draw[3]*rnd(.35,.65); T.h=rnd(-120,-60); T.cx=null;
    if(T.roam){ T.draw=[0,-9,.01,.01]; const y=T.homeY()+rnd(-.3,.3); T.x=stripX(y)+rnd(-.01,.01); T.y=y; T.wait=rnd(.5,3); }
    place(T); });
}
const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function stageRects(){ return turtles.filter(o=>!o.roam&&!o.off).map(o=>o.rect); }
function inStage(x,y,m=0){ return stageRects().find(R=>x>R[0]-m&&x<R[0]+R[2]+m&&y>R[1]-m&&y<R[1]+R[3]+m)||null; }
function stripX(y){ const a=calmX+.05, b=shoreAt(y)-.02; return a<b?(a+b)/2:shoreAt(y)-.008; }
/* 두 지점 사이를 본문을 가로지르지 않게: 무대 안이면 바로, 아니면 모래 띠를 따라 돌아감 */
function pathTo(x0,y0,x1,y1){ const s0=inStage(x0,y0,.01), s1=inStage(x1,y1,.01); if(s0&&s0===s1) return [[x1,y1]];
  const out=[]; if(Math.abs(y1-y0)>.03){ out.push([stripX(y0),y0]); out.push([stripX(y1),y1]); } out.push([x1,y1]); return out; }
function followPath(T,dt,spd){ while(T.path&&T.path.length){ const p=T.path[0]; if(walkTo(T,p[0],p[1],dt,spd)) T.path.shift(); else return false; } return true; }
function clearArea(d){ if(!trail) return; const k=trail.width/trailWorld[0], p=.016; trailCtx.fillStyle='#000'; trailCtx.fillRect((d[0]-p)*k,(d[1]-p)*k,(d[2]+2*p)*k,(d[3]+2*p)*k); markDirty(d[0]-p,d[1]-p,d[0]+d[2]+p,d[1]+d[3]+p); }
function cardFor(T,name,code,st){ T.card.classList.toggle('mini',cw<700); T.card.innerHTML=`<div class="th"><span>${name}</span><span class="st">${st}</span></div><pre></pre>`;
  T.preEl=T.card.querySelector('pre'); T.stEl=T.card.querySelector('.st'); T.lastLine=-1; }
/* 다음에 할 일: 그림, 글씨, 바다 수영, 휴식 */
const CODE={
  stroll:{turtle:['stroll.py',['import random','for _ in range(N):','    t.goto(random_spot())   # 발자국이 남습니다','    t.look_around()']],
          penguin:['waddle.sh',['#!/bin/bash','for spot in $(shuf -n N beach.txt); do','  waddle --to "$spot"','  look --around; done']],
          crab:['main.rs',['fn main() {','    for spot in beach.spots().take(N) {','        crab.scuttle_sideways(spot);','        crab.look_around(); } }']]},
  swim:{turtle:['swim.py',['while not t.in_sea():','    t.forward(step)','t.swim(seconds=8)   # 물결이 생깁니다','t.goto(home)']],
        penguin:['slide.sh',['#!/bin/bash','sudo slide --belly --into sea','swim --fast --for 8s','waddle home']]},
  rest:{turtle:['rest.py',['import time','time.sleep(4)   # zzz','t.stretch()']],
        penguin:['uptime.sh',['$ uptime','  up 42 days, load average: 0.01','$ preen --feathers']],
        crab:['wave.rs',['loop {','    crab.wave_claws();','    thread::sleep(Duration::from_secs(1)); }']]},
  dig:{crab:['dig.rs',['let spot = beach.random_spot();','let hole = crab.dig(&spot, Depth(3))?;','crab.hide_in(&hole);   // 잠깐 숨기','crab.peek_out();']]}};
function nextActivity(T){ if(T.sp!=='turtle'||T.roam) return nextRoam(T);
  const r=Math.random(), seaD=shoreAt(T.y)-T.x;
  if(r<.26&&T.lastAct!=='stroll') return startStroll(T);
  if(r<.44&&seaD<1.2&&seaD>.04&&T.lastAct!=='swim') return startSwim(T);
  if(r<.52&&T.lastAct!=='rest') return startRest(T);
  if(r<.68&&T.lastAct!=='text') return startProg(T,'text');
  startProg(T); }
/* 산책: 지금 보이는 해변 곳곳(본문 옆 모래 띠, 다른 거북이 구역, 물가)을 돌아다님 */
function freeSpot(T){ for(let k=0;k<6;k++){ const q=freeSpot0(T); if(!turtles.some(o=>o!==T&&!o.off&&Math.hypot(o.x-q[0],o.y-q[1])<.11)) return q; } return freeSpot0(T); }   /* 다른 동물 근처는 피해서 */
function freeSpot0(T){ const sy=scrollY/ch, c=T.roam?T.homeY():T.rect[1]+T.rect[3]/2;
  let y0=Math.max(c-.65,sy+.12), y1=Math.min(c+.65,sy+.9); if(y1-y0<.05){ y0=c-.5; y1=c+.5; }
  const y=rnd(y0,y1), r=Math.random();
  if(r<.5){ const a=calmX+.045, b=shoreAt(y)-.014; return b-a>.015?[rnd(a,b),y]:[shoreAt(y)-.008,y]; }
  if(r<.82){ const vis=stageRects().filter(R=>R[1]<y1&&R[1]+R[3]>y0); if(vis.length){ const R0=pick(vis); return [rnd(R0[0]+.04,R0[0]+R0[2]-.04),rnd(Math.max(R0[1]+.06,y0),Math.min(R0[1]+R0[3]-.06,y1)||R0[1]+R0[3]/2)]; } }
  return [shoreAt(y)-rnd(.004,.02),y]; }
function nextRoam(T){ const r=Math.random(), seaD=shoreAt(T.y)-T.x;
  if(T.sp==='penguin'){ if(r<.35&&T.lastAct!=='swim'&&seaD<1) return startSwim(T); if(r<.55&&T.lastAct!=='rest') return startRest(T); return startStroll(T); }
  if(r<.3&&T.lastAct!=='dig') return startDig(T); if(r<.45&&T.lastAct!=='rest') return startRest(T); return startStroll(T); }
function startStroll(T){ T.lastAct='stroll'; const n=ri(3,6), pts=[]; for(let i=0;i<n;i++) pts.push(freeSpot(T));
  const [nm,cd]=CODE.stroll[T.sp]; const code=cd.map(l=>l.replace('N',n));
  T.prog={kind:'stroll',name:nm,code,pts,i:0,tm:0,look:0}; T.path=pathTo(T.x,T.y,pts[0][0],pts[0][1]);
  cardFor(T,nm,code,'walking'); showLine(T,2); }
function startDig(T){ T.lastAct='dig'; const sp=freeSpot(T); const [nm,code]=CODE.dig.crab;
  T.prog={kind:'dig',name:nm,code,tm:0,phase:0,spot:sp}; T.path=pathTo(T.x,T.y,sp[0],sp[1]); cardFor(T,nm,code,'running'); showLine(T,0); }
function hole(x,y,r){ if(!trail) return; const k=trail.width/trailWorld[0]; const g=trailCtx.createRadialGradient(x*k,y*k,0,x*k,y*k,r*k);
  g.addColorStop(0,'rgba(255,255,255,.95)'); g.addColorStop(.7,'rgba(255,255,255,.6)'); g.addColorStop(1,'rgba(255,255,255,0)');
  trailCtx.fillStyle=g; trailCtx.beginPath(); trailCtx.arc(x*k,y*k,r*k,0,6.283); trailCtx.fill(); markDirty(x-r,y-r,x+r,y+r); }
function startSwim(T){ T.lastAct='swim'; const sy0=scrollY/ch, y=Math.min(Math.max(T.y+rnd(-.3,.3),sy0+.15),sy0+.85); const [snm,scd]=CODE.swim[T.sp]||CODE.swim.turtle;
  const home=T.roam?freeSpot(T):[T.x,T.y];
  T.prog={kind:'swim',name:snm,code:scd,sea:[shoreAt(y)+.06,y],home,phase:0,tm:0,dir:Math.random()<.5?-1:1}; T.path=pathTo(T.x,T.y,shoreAt(y)-.01,y);
  cardFor(T,snm,scd,'running'); showLine(T,T.sp==='penguin'?1:0); }
function startRest(T){ T.lastAct='rest'; const [nm,code]=CODE.rest[T.sp]; T.prog={kind:'rest',name:nm,code,tm:0}; cardFor(T,nm,code,T.sp==='turtle'?'sleeping':'running'); showLine(T,1); }
function startProg(T,force){ T.lastAct=force||'draw'; const name=force||pick(STAGE_POOLS[T.pool]||STAGE_POOLS.hero); const prog=PROG[name](T.draw); clearArea(T.draw);
  const f=fit(prog,T.draw); T.f=f; T.prog=prog; T.q=prog.b.c.slice(); T.total=T.q.length; T.step=0;
  T.travel=[f.ox,f.oy]; T.path=pathTo(T.x,T.y,f.ox,f.oy); T.stack=[]; T.speed=prog.fast?3:1; T.width=1; T.pen=true;
  cardFor(T,prog.name,prog.code,'start'); showLine(T,0); }
/* 카드에는 현재 줄과 앞뒤 한 줄만 */
function showLine(T,l){ if(!T.preEl||!T.prog||!T.prog.code) return; const c=T.prog.code, a=Math.max(0,Math.min(l-1,c.length-3)), out=[];
  for(let i=a;i<Math.min(c.length,a+3);i++) out.push(`<span class="${i===l?'on':''}">${esc(c[i])}</span>`);
  T.preEl.innerHTML=out.join(''); T.lastLine=l; }
function tline(T,a,b,c,d){ const k=trail.width/trailWorld[0]; const g=trailCtx, D=T.draw, p=.012; g.save(); g.beginPath(); g.rect((D[0]-p)*k,(D[1]-p)*k,(D[2]+2*p)*k,(D[3]+2*p)*k); g.clip();
  g.strokeStyle='#fff'; g.lineCap='round'; g.lineJoin='round'; g.lineWidth=Math.max(2,.0055*k*T.width);
  g.beginPath(); g.moveTo(a*k,b*k); g.lineTo(c*k,d*k); g.stroke(); g.restore(); markDirty(a,b,c,d); }
/* 펜을 든 채 기어갈 때 남는 발자국 (시간이 지나면 사라짐) */
const marks=[];
/* 발자국은 부드러운 붓으로: 가운데가 깊고 가장자리로 갈수록 얕게 */
function dent(x,y,r,a){ const k=trail.width/trailWorld[0], g=trailCtx.createRadialGradient(x*k,y*k,0,x*k,y*k,Math.max(1,r*k));
  g.addColorStop(0,`rgba(255,255,255,${a})`); g.addColorStop(1,'rgba(255,255,255,0)'); trailCtx.fillStyle=g; trailCtx.beginPath(); trailCtx.arc(x*k,y*k,Math.max(1,r*k),0,6.283); trailCtx.fill(); }
function softLine(pts,w,a){ const k=trail.width/trailWorld[0], c=trailCtx; c.lineCap='round'; c.lineJoin='round'; c.strokeStyle='#fff';
  [[w*2.2,a*.35],[w,a]].forEach(([lw,al])=>{ c.globalAlpha=al; c.lineWidth=Math.max(1,lw*k); c.beginPath(); pts.forEach((p,n)=>n?c.lineTo(p[0]*k,p[1]*k):c.moveTo(p[0]*k,p[1]*k)); c.stroke(); }); c.globalAlpha=1; }
function track(T,dist){ if(!trail) return; if(shoreAt(T.y)-T.x<.012){ T.lastTrk=null; return; }
  const rr=(a,b)=>a+Math.random()*(b-a), a=T.h*Math.PI/180, fx=Math.cos(a), fy=Math.sin(a), nx=-fy, ny=fx;
  if(T.sp==='turtle'){ const L=T.lastTrk;                                     /* 등껍질이 끌린 고랑: 굵기, 깊이가 들쭉날쭉 */
    if(L&&Math.hypot(T.x-L[0],T.y-L[1])<.03&&Math.random()>.04){ softLine([L,[T.x,T.y]],.0055+.0035*Math.random(),.1+.1*Math.random()); markDirty(Math.min(L[0],T.x)-.02,Math.min(L[1],T.y)-.02,Math.max(L[0],T.x)+.02,Math.max(L[1],T.y)+.02); }
    T.lastTrk=[T.x,T.y]; }
  T.trk=(T.trk||0)+dist; if(!T.nextStep) T.nextStep=.015;
  if(T.trk<T.nextStep) return; T.trk=0;
  const base=T.sp==='crab'?.011:T.sp==='penguin'?.0125:.019; T.nextStep=base*rr(.7,1.35);          /* 보폭이 매번 다름 */
  if(Math.random()<.05) return;                                                                      /* 가끔 자국이 안 남음 */
  const now=performance.now(), dep=rr(.65,1.15), sc=rr(.8,1.2);
  if(T.sp==='turtle'){                                                          /* 양쪽 앞발 초승달: 좌우 따로 흔들림 */
    for(const sd of [-1,1]){ if(Math.random()<.08) continue; const j=rr(-.003,.003), q=rr(-.25,.25), qa=Math.cos(q), qb=Math.sin(q), gx=fx*qa-fy*qb*sd, gy=fy*qa+fx*qb*sd;
      const cx=T.x+nx*sd*(.0145+j)-fx*rr(0,.004), cy=T.y+ny*sd*(.0145+j)-fy*rr(0,.004), w=.004*sc;
      softLine([[cx+gx*w+nx*sd*.002,cy+gy*w+ny*sd*.002],[cx-nx*sd*.0012,cy-ny*sd*.0012],[cx-gx*w*1.3+nx*sd*.003,cy-gy*w*1.3+ny*sd*.003]],.0024*sc,.3*dep);
      dent(cx,cy,.006*sc,.12*dep); if(Math.random()<.3) dent(cx-gx*.008,cy-gy*.008,.004,.1*dep); marks.push({x:cx,y:cy,t:now}); } }
  else if(T.sp==='penguin'){ const sd=(T.side=-(T.side||1));                    /* 발자국: 각도, 깊이, 간격이 제각각, 가끔 미끄러짐 */
    const hx=T.x+nx*sd*rr(.0042,.0068), hy=T.y+ny*sd*rr(.0042,.0068), tw=rr(-.35,.35)+sd*.12, ca=Math.cos(tw), sa=Math.sin(tw), ux=fx*ca-fy*sa, uy=fy*ca+fx*sa;
    dent(hx,hy,.0035*sc,.28*dep);
    for(const ang of [-.5+rr(-.1,.1),rr(-.08,.08),.5+rr(-.1,.1)]){ const c2=Math.cos(ang), s2=Math.sin(ang), dx=ux*c2-uy*s2, dy=uy*c2+ux*s2, L2=.0065*sc*rr(.85,1.15);
      softLine([[hx+dx*.0015,hy+dy*.0015],[hx+dx*L2,hy+dy*L2]],.0016*sc,.36*dep); }
    if(Math.random()<.08) softLine([[hx,hy],[hx-ux*.012,hy-uy*.012]],.003,.12);
    marks.push({x:hx,y:hy,t:now}); }
  else { for(const sd of [-1,1]){ const n=1+Math.floor(Math.random()*4);       /* 게: 다리 자국 수, 위치가 매번 다름 */
      for(let i=0;i<n;i++){ const o=rr(-.007,.007), x=T.x+fx*sd*rr(.010,.018)+nx*o, y=T.y+fy*sd*rr(.010,.018)+ny*o; dent(x,y,rr(.0018,.0034),rr(.2,.4)); }
      if(Math.random()<.15){ const x=T.x+fx*sd*.014, y=T.y+fy*sd*.014; softLine([[x,y],[x+nx*.006,y+ny*.006]],.0012,.2); } }
    marks.push({x:T.x,y:T.y,t:now}); }
  markDirty(T.x-.03,T.y-.03,T.x+.03,T.y+.03); }
/* 오래된 발자국은 바람에 쓸리듯 천천히 흐려짐 */
function fadeMarks(){ const now=performance.now(), k=trail.width/trailWorld[0];
  for(const m of marks){ const age=now-m.t; if(age<16000) break;
    if(turtles.some(T=>T.prog&&!T.prog.kind&&m.x>T.draw[0]-.02&&m.x<T.draw[0]+T.draw[2]+.02&&m.y>T.draw[1]-.02&&m.y<T.draw[1]+T.draw[3]+.02)){ m.done=true; continue; }
    if(!m.lf||now-m.lf>450){ m.lf=now; trailCtx.fillStyle=age>26000?'#000':'rgba(0,0,0,.13)'; trailCtx.fillRect((m.x-.022)*k,(m.y-.022)*k,.044*k,.044*k); markDirty(m.x-.023,m.y-.023,m.x+.023,m.y+.023); if(age>26000) m.done=true; } }
  while(marks.length&&marks[0].done) marks.shift();
  while(holes.length&&now-holes[0][2]>40000){ const [x,y]=holes.shift(); trailCtx.fillStyle='#000'; trailCtx.fillRect((x-.02)*k,(y-.02)*k,.04*k,.04*k); markDirty(x-.021,y-.021,x+.021,y+.021); } }
const holes=[];
/* 커서가 다가오면 등껍질에 숨기 */
let ptr=null; addEventListener('pointermove',e=>{ ptr=[e.clientX,e.clientY+scrollY]; },{passive:true}); document.addEventListener('pointerleave',()=>{ ptr=null; });
addEventListener('pointerdown',e=>{ const el=e.target.closest&&e.target.closest('.turtle'); if(!el) return; const T=turtles.find(x=>x.el===el); if(T){ T.shyT=T.sp==='crab'?3.2:2.2; drops.push([(T.x*ch)/cw,1-(T.y*ch-scrollY)/ch,.03,.02]); } });
function walkTo(T,tx,ty,dt,spd){ const dx=tx-T.x, dy=ty-T.y, dist=Math.hypot(dx,dy); if(dist<.004) return true;
  const tn=performance.now()/1000+T.id*7.3, wob=dist>.03?(Math.sin(tn*1.3)*.6+Math.sin(tn*.47+1)*.4)*(T.sp==='crab'?6:14):0;   /* 곧게만 가지 않고 살짝 구불구불 */
  spd*=.8+.25*Math.sin(tn*.9)+.15*Math.sin(tn*2.3);
  const want=wob+Math.atan2(dy,dx)*180/Math.PI+(T.sp==='crab'?(T.crabSide=T.crabSide||(Math.random()<.5?90:-90)):0);   /* 게는 옆으로 걸음 */ let dh=((want-T.h+540)%360)-180; T.h+=Math.sign(dh)*Math.min(Math.abs(dh),300*dt);
  if(Math.abs(dh)<30||T.sp==='crab'){ const st=Math.min(dist,spd*dt); T.x+=dx/dist*st; T.y+=dy/dist*st; track(T,st); } T.el.classList.add('walk'); return false; }
function activityStep(T,dt){ const A=T.prog; A.tm+=dt;
  const SPD=T.sp==='penguin'?.1:T.sp==='crab'?.09:.12;
  if(A.kind==='stroll'){ if(A.look>0){ A.look-=dt; T.el.classList.remove('walk'); if(T.sp!=='crab') T.h+=Math.sin(A.tm*3)*60*dt; T.el.classList.toggle('wave',T.sp==='crab'); if(T.lastLine!==3) showLine(T,3); return; }
    T.el.classList.remove('wave'); if(T.lastLine!==2) showLine(T,2);
    if(followPath(T,dt,SPD)){ A.i++; A.look=rnd(.6,1.8); if(A.i>=A.pts.length){ T.el.classList.remove('walk','wave'); T.prog=null; T.wait=T.roam?rnd(1,3):.4; } else { T.crabSide=null; T.path=pathTo(T.x,T.y,A.pts[A.i][0],A.pts[A.i][1]); } } return; }
  if(A.kind==='dig'){ if(A.phase===0){ if(followPath(T,dt,SPD)){ A.phase=1; A.tm=0; T.el.classList.remove('walk'); T.el.classList.add('dig'); showLine(T,1); } return; }
    if(A.phase===1){ if((A.dg=(A.dg||0)+dt)>.25){ A.dg=0; hole(T.x,T.y,.004+.008*Math.min(1,A.tm/2)); } if(A.tm>2.2){ A.phase=2; A.tm=0; holes.push([T.x,T.y,performance.now()]); T.el.classList.remove('dig'); T.el.classList.add('hide'); showLine(T,2); } return; }
    if(A.phase===2){ if(A.tm>3.5){ A.phase=3; A.tm=0; T.el.classList.remove('hide'); showLine(T,3); } return; }
    if(A.tm>1){ T.prog=null; T.wait=rnd(1,2.5); } return; }
  if(A.kind==='rest'&&T.sp!=='turtle'){ T.el.classList.remove('walk'); T.el.classList.toggle(T.sp==='crab'?'wave':'preen',A.tm<3.5); if(A.tm>3.5&&T.lastLine!==2) showLine(T,2); if(A.tm>4.5){ T.el.classList.remove('wave','preen'); T.prog=null; T.wait=rnd(1,2.5); } return; }
  if(A.kind==='rest'){ T.el.classList.remove('walk'); T.el.classList.toggle('shell',A.tm<4); if(A.tm>4&&T.lastLine!==2) showLine(T,2); if(A.tm>5){ T.el.classList.remove('shell'); T.prog=null; T.wait=.6; } return; }
  /* swim */
  const inSea=T.x>shoreAt(T.y)+.004; T.el.classList.toggle('swim',inSea);
  if(inSea&&simOn&&(A.dr=(A.dr||0)+dt)>.14){ A.dr=0; drops.push([(T.x*ch)/cw,1-(T.y*ch-scrollY)/ch,.022,.012]); }
  const pg=T.sp==='penguin'; T.el.classList.toggle('slide',pg&&A.phase===0&&!inSea&&!(T.path&&T.path.length>1));
  if(A.phase===0){ if(T.path&&T.path.length){ followPath(T,dt,pg?.12:.08); if(!T.path.length) T.path=null; return; }
    if(walkTo(T,A.sea[0],A.sea[1],dt,inSea?(pg?.2:.1):(pg?.17:.07))){ A.phase=1; A.tm=0; showLine(T,2); A.ty=T.y; } else if(T.lastLine!==1&&A.tm>.6) showLine(T,1); }
  else if(A.phase===1){ const sy=scrollY/ch, tx=Math.min(shoreAt(T.y)+.08+.07*Math.sin(A.tm*.45),cw/ch-.04);   /* 물가를 따라 길게 헤엄 */
    const ty=Math.min(Math.max(A.ty+A.dir*A.tm*.045+Math.sin(A.tm*.7)*.03,sy+.1),sy+.9);
    walkTo(T,tx,ty,dt,pg?.2:.11); if(A.tm>8.5){ A.phase=2; showLine(T,3); T.path=pathTo(T.x,T.y,A.home[0],A.home[1]); } }
  else if(followPath(T,dt,inSea?(pg?.18:.1):.08)){ T.el.classList.remove('walk','swim','slide'); T.prog=null; T.wait=.8; } }
function place(T){ T.el.style.transform=`translate(${T.x*ch}px,${T.y*ch}px) rotate(${T.h+SP[T.sp].rot}deg)`; }
function placeCard(T,dt){ const w=T.card.offsetWidth, h=T.card.offsetHeight, px=T.x*ch, py=T.y*ch, gap=36;
  const limR=Math.min(cw-8,(shoreAt(T.y)-.015)*ch), minX=T.pool==='hero'&&cw>=700?T.draw[0]*ch-20:8;
  let tx,ty;
  if(px+gap+w<=limR){ tx=px+gap; ty=py-h/2; }            /* 거북이 오른쪽 */
  else { tx=Math.min(Math.max(px-w/2,minX),limR-w);         /* 자리가 없으면 위/아래 */
    const mid=T.draw[1]+T.draw[3]*.5; ty=T.y<mid?py+gap:py-gap-h; }
  const SR=inStage(T.x,T.y,.02)||T.rect;
  ty=Math.max(SR[1]*ch-10,Math.min(ty,(SR[1]+SR[3])*ch-h+10));   /* 본문으로 넘치지 않게 무대 안에서만 */
  tx=Math.max(SR[0]*ch,tx);
  T.card.classList.toggle('mini',cw<700||!!(T.prog&&(T.prog.kind==='stroll'||T.prog.kind==='swim')));
  if(T.cx==null){ T.cx=tx; T.cy=ty; } const k=1-Math.exp(-dt*6); T.cx+=(tx-T.cx)*k; T.cy+=(ty-T.cy)*k;
  T.card.style.transform=`translate(${T.cx}px,${T.cy}px)`; }
function turtlesStep(dt){ if(!trail) return; fadeMarks(); const sy=scrollY/ch, vy0=sy-1, vy1=sy+2;
  for(const T of turtles){
    T.el.classList.toggle('on',introDone);
    const near=introDone&&((T.rect[1]+T.rect[3]>vy0&&T.rect[1]<vy1)||(T.y>vy0&&T.y<vy1));
    T.want=introDone&&!!T.prog&&T.erase<=0&&!!inStage(T.x,T.y,.02);
    if(!near){ T.el.classList.remove('walk'); continue; }
    if(ptr&&!T.el.classList.contains('swim')&&Math.hypot(T.x*ch-ptr[0],T.y*ch-ptr[1])<70) T.shyT=Math.max(T.shyT||0,1.1);
    if(T.shyT>0){ T.shyT-=dt; T.el.classList.add('shell'); T.el.classList.remove('walk');
      if(T.prog&&T.preEl&&!T.shyShown){ T.shyShown=true; T.preEl.innerHTML=`<span class="on">${esc(SP[T.sp].shy)}</span>`; T.stEl.textContent='paused'; }
      place(T); if(T.prog) placeCard(T,dt); continue; }
    if(T.shyShown){ T.shyShown=false; T.el.classList.toggle('shell',!!(T.prog&&T.prog.kind==='rest'&&T.sp==='turtle')); if(T.prog){ const l=T.lastLine; T.lastLine=-1; showLine(T,Math.max(0,l)); T.stEl.textContent=T.prog.kind==='rest'?'sleeping':'running'; } }
    if(T.erase>0){ T.erase-=dt; const k=trail.width/trailWorld[0], d=T.draw, p=.012;
      trailCtx.fillStyle='rgba(0,0,0,.08)'; trailCtx.fillRect((d[0]-p)*k,(d[1]-p)*k,(d[2]+2*p)*k,(d[3]+2*p)*k); markDirty(d[0]-p,d[1]-p,d[0]+d[2]+p,d[1]+d[3]+p);
      if(T.erase<=0){ trailCtx.fillStyle='#000'; trailCtx.fillRect((d[0]-p)*k,(d[1]-p)*k,(d[2]+2*p)*k,(d[3]+2*p)*k); T.prog=null; T.wait=.5; } }
    else if(!T.prog){ T.wait-=dt; if(T.wait<=0) nextActivity(T); }
    else if(T.prog.kind){ activityStep(T,dt); }
    else if(T.travel&&T.path&&T.path.length>1){ followPath(T,dt,.2); if(T.path.length===1){} }
    else if(T.travel){ /* 펜을 들고 시작점까지 걸어감 -> 방향 맞춤 */
      const dx=T.travel[0]-T.x, dy=T.travel[1]-T.y, dist=Math.hypot(dx,dy), lin=.22, step=Math.min(dist,lin*dt);
      if(dist>1e-4){ const want=Math.atan2(dy,dx)*180/Math.PI; let dh=((want-T.h+540)%360)-180; T.h+=Math.sign(dh)*Math.min(Math.abs(dh),400*dt);
        if(Math.abs(dh)<25){ T.x+=dx/dist*step; T.y+=dy/dist*step; track(T,step); } T.el.classList.add('walk'); }
      else { let dh=((0-T.h+540)%360)-180; T.h+=Math.sign(dh)*Math.min(Math.abs(dh),400*dt); if(Math.abs(dh)<.5){ T.h=0; T.travel=null; T.stEl.textContent='running'; } }
    }
    else {
      let budget=dt; const sc=T.f.sc;
      while(budget>0){
        if(!T.cur){ T.cur=T.q.shift(); T.step++; if(!T.cur){ T.stEl.textContent='done'; T.erase=0; T.el.classList.remove('walk'); T.doneHold=(T.doneHold??0); T.prog.hold=2.2; break; }
          T.cur.done=0; if(T.cur.l!=null&&T.cur.l!==T.lastLine) showLine(T,T.cur.l); }
        const c=T.cur, lin=.2*T.speed, ang=320*T.speed;
        if(c.op==='fd'||c.op==='bk'){ const tot=c.v*sc, step=Math.min(tot-c.done,lin*budget), dir=c.op==='fd'?1:-1, a=T.h*Math.PI/180;
          const nx=T.x+Math.cos(a)*step*dir, ny=T.y+Math.sin(a)*step*dir; if(T.pen) tline(T,T.x,T.y,nx,ny); T.x=nx; T.y=ny; c.done+=step; budget-=step/lin; T.el.classList.add('walk'); if(c.done<tot-1e-7) break; }
        else if(c.op==='go'){ const tx=T.f.ox+c.x*sc, ty=T.f.oy+c.y*sc, dx=tx-T.x, dy=ty-T.y, dist=Math.hypot(dx,dy);
          if(dist>1e-6) T.h=Math.atan2(dy,dx)*180/Math.PI;
          const step=Math.min(dist,lin*budget); const nx=dist>0?T.x+dx/dist*step:tx, ny=dist>0?T.y+dy/dist*step:ty; if(T.pen) tline(T,T.x,T.y,nx,ny); T.x=nx; T.y=ny; budget-=step/lin; if(step<dist-1e-7) break; }
        else if(c.op==='lt'||c.op==='rt'){ const step=Math.min(c.v-c.done,ang*budget); T.h+=(c.op==='lt'?-1:1)*step; c.done+=step; budget-=step/ang; if(c.done<c.v-1e-6) break; }
        else if(c.op==='seth'){ T.h=c.v; }
        else if(c.op==='pu') T.pen=false; else if(c.op==='pd') T.pen=true;
        else if(c.op==='spd') T.speed=c.v; else if(c.op==='w') T.width=c.v;
        else if(c.op==='save') T.stack.push([T.x,T.y,T.h]); else if(c.op==='restore'){ [T.x,T.y,T.h]=T.stack.pop(); }
        T.cur=null;
      }
      if(T.prog&&T.prog.hold!=null){ T.prog.hold-=dt; if(T.prog.hold<=0){ T.erase=2.4; } }
    }
    place(T); if(T.prog) placeCard(T,dt);
  }
  /* 동물끼리 겹치면 살짝 밀어냄 (그림 그리는 거북이는 그대로) */
  const busy=T=>T.prog&&!T.prog.kind&&!T.travel, live=turtles.filter(T=>!T.off&&T.y>vy0&&T.y<vy1);
  for(let i=0;i<live.length;i++) for(let j=i+1;j<live.length;j++){ const a=live[i], b=live[j], dx=b.x-a.x, dy=b.y-a.y, d=Math.hypot(dx,dy)||1e-4, D=.068;
    if(d>=D) continue; const ma=busy(a)?0:1, mb=busy(b)?0:1; if(!ma&&!mb) continue; const push=(D-d)*Math.min(1,dt*6)/(ma+mb), ux=dx/d, uy=dy/d;
    if(ma){ a.x-=ux*push; a.y-=uy*push; place(a); } if(mb){ b.x+=ux*push; b.y+=uy*push; place(b); } }
  /* 코드 카드가 겹치면 덜 중요한 쪽을 숨김: 그림 그리는 주인 > 무대 주인 > 지나가는 동물 */
  const prio=T=>!T.roam&&busy(T)?3:!T.roam?2:1, shown=[];
  turtles.forEach(T=>T.vis=false);
  for(const T of live.slice().sort((a,b)=>prio(b)-prio(a))){ if(!T.want||T.cx==null) continue;
    const r=[T.cx,T.cy,T.card.offsetWidth,T.card.offsetHeight];
    const hitCard=shown.some(o=>o[0]<r[0]+r[2]+10&&r[0]<o[0]+o[2]+10&&o[1]<r[1]+r[3]+10&&r[1]<o[1]+o[3]+10);
    const hitAnimal=live.some(o=>o!==T&&o.x*ch>r[0]-18&&o.x*ch<r[0]+r[2]+18&&o.y*ch>r[1]-18&&o.y*ch<r[1]+r[3]+18&&prio(o)>=prio(T));
    if(!(hitCard||hitAnimal)){ shown.push(r); T.vis=true; } }
  turtles.forEach(T=>{ if(T.card.classList.contains('on')!==T.vis) T.card.classList.toggle('on',T.vis); });   /* 한 번만 바꿔서 깜빡임 없이 */
}

/* 물고기: 물속(물가 오른쪽)에서 떼 지어 헤엄침. 위에서 본 그림자 모양이라 깊을수록 진하고, 물가 가까이 오면 흐려짐.
   마우스가 다가오거나 물을 건드리면 흩어졌다가 다시 모임. 좌표는 화면 기준(px) */
const FISH=(()=>{ if(!ok) return null;
  const RMf=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const c=document.createElement('canvas'); c.id='fish'; c.setAttribute('aria-hidden','true');
  Object.assign(c.style,{position:'fixed',left:'0',top:'0',width:'100vw',height:'100vh',pointerEvents:'none',zIndex:'0'});
  $('beach').after(c); const g=c.getContext('2d'); let dpr=1, list=[], ptr=null, scare=[];
  function size(){ dpr=Math.min(devicePixelRatio||1,2); c.width=innerWidth*dpr; c.height=innerHeight*dpr; } size(); addEventListener('resize',size);
  const R=(a,b)=>a+Math.random()*(b-a);
  const shoreX=y=>shoreAt(scrollY/ch+y/ch)*ch;                       /* 화면 y 에서 물가 x(px) */
  function water(y){ const a=shoreX(y)+60, b=cw-10; return b-a>50?[a,b]:null; }
  function spawn(){ list=[]; const span=water(innerHeight*.5); if(!span) return;
    const room=(span[1]-span[0])*innerHeight, n=Math.max(4,Math.min(RMf?6:18,Math.round(room/26000)));
    const schools=Math.max(1,Math.round(n/7));
    for(let s=0;s<schools;s++){ const cy=R(.2,.8)*innerHeight, w=water(cy)||span, cx=R(w[0],w[1]), k=s===0&&n>9?2:0;
      for(let i=0;i<Math.ceil(n/schools);i++){ const big=i<k; const a=R(0,6.28);
        list.push({x:cx+R(-30,30),y:cy+R(-30,30),vx:Math.cos(a)*20,vy:Math.sin(a)*20,len:big?R(22,28):R(11,16),sc:s,big,ph:R(0,6.28),hue:big?0:R(-.15,.15),boost:0}); } } }
  addEventListener('pointermove',e=>{ ptr={x:e.clientX,y:e.clientY,t:performance.now()}; },{passive:true});
  addEventListener('pointerdown',e=>{ if(e.clientX>shoreX(e.clientY)) scare.push({x:e.clientX,y:e.clientY,t:0}); },{passive:true});
  let lastScroll=scrollY;
  function step(dt){ if(!list.length){ if(water(innerHeight*.5)) spawn(); else { g.clearRect(0,0,c.width,c.height); return; } }
    const dy=scrollY-lastScroll; lastScroll=scrollY;
    const now=performance.now(), P=ptr&&now-ptr.t<1500?ptr:null; scare=scare.filter(q=>(q.t+=dt)<.6);
    for(const f of list){
      f.y-=dy*.15;                                                    /* 스크롤하면 살짝 따라 밀림 (물 깊이감) */
      let ax=0, ay=0, nb=0, cxs=0, cys=0, vxs=0, vys=0;
      for(const o of list){ if(o===f) continue; const dx=o.x-f.x, dy2=o.y-f.y, d=Math.hypot(dx,dy2);
        if(d<f.len*1.6+o.len*.6){ ax-=dx/(d+.1)*60; ay-=dy2/(d+.1)*60; }   /* 부딪히지 않게 */
        if(o.sc===f.sc&&d<120){ nb++; cxs+=o.x; cys+=o.y; vxs+=o.vx; vys+=o.vy; } }
      if(nb){ ax+=(cxs/nb-f.x)*.35+(vxs/nb-f.vx)*.8; ay+=(cys/nb-f.y)*.35+(vys/nb-f.vy)*.8; }
      f.ph+=dt*(1.5+f.boost*3); ax+=Math.cos(f.ph*.37+f.sc)*14; ay+=Math.sin(f.ph*.29+f.len)*14;   /* 느긋하게 방향을 바꿈 */
      const w=water(f.y)||[cw-60,cw];
      if(f.x<w[0]+30) ax+=(w[0]+30-f.x)*3.2; if(f.x>w[1]-20) ax-=(f.x-w[1]+20)*3.2;            /* 얕은 물, 화면 끝 피하기 */
      if(f.y<20) ay+=(20-f.y)*2.5; if(f.y>innerHeight-20) ay-=(f.y-innerHeight+20)*2.5;
      const flee=(x,y,r,k)=>{ const dx=f.x-x, dy3=f.y-y, d=Math.hypot(dx,dy3); if(d<r){ const s2=(1-d/r)*k; ax+=dx/(d+.1)*s2; ay+=dy3/(d+.1)*s2; f.boost=Math.min(1,f.boost+s2/900); } };
      if(P) flee(P.x,P.y,f.big?90:120,1400);
      for(const q of scare) flee(q.x,q.y,170,2600);
      f.boost=Math.max(0,f.boost-dt*.7);
      f.vx+=ax*dt; f.vy+=ay*dt;
      const sp=Math.hypot(f.vx,f.vy), max=(f.big?34:44)*(1+f.boost*2.6), min=f.big?10:14;
      if(sp>max){ f.vx*=max/sp; f.vy*=max/sp; } else if(sp<min){ f.vx*=min/(sp+.01); f.vy*=min/(sp+.01); }
      f.x+=f.vx*dt; f.y+=f.vy*dt;
      if(f.y<-80||f.y>innerHeight+80){ f.y=f.y<0?innerHeight+40:-40; const ww=water(f.y); if(ww) f.x=R(ww[0],ww[1]); }
      if(f.boost>.55&&simOn&&Math.random()<dt*6) drops.push([f.x/cw,1-f.y/ch,.012,.006]);   /* 놀라서 튀면 잔물결 */
    }
    g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,innerWidth,innerHeight);
    for(const f of list){ const depth=Math.min(1,Math.max(0,(f.x-shoreX(f.y)-45)/110)); if(depth<=0) continue;
      const a=Math.atan2(f.vy,f.vx), L=f.len, sw=Math.sin(f.ph*(6+f.boost*8))*(.28+f.boost*.2);
      g.save(); g.translate(f.x,f.y); g.rotate(a); g.globalAlpha=depth*(f.big?.42:.36)*fade;
      g.fillStyle=f.big?'#123c44':`hsl(${190+f.hue*40},45%,${16+f.hue*10}%)`;
      g.beginPath(); g.moveTo(L*.55,0);                                                /* 몸: 머리 쪽이 둥글고 꼬리로 가늘어짐 */
      g.bezierCurveTo(L*.45,-L*.2,-L*.05,-L*.22,-L*.38,Math.sin(sw)*L*.08-L*.04);
      g.lineTo(-L*.38,Math.sin(sw)*L*.08+L*.04);
      g.bezierCurveTo(-L*.05,L*.22,L*.45,L*.2,L*.55,0); g.fill();
      g.translate(-L*.36,Math.sin(sw)*L*.08); g.rotate(sw*.9);                           /* 꼬리 */
      g.beginPath(); g.moveTo(0,0); g.lineTo(-L*.3,-L*.17); g.quadraticCurveTo(-L*.22,0,-L*.3,L*.17); g.closePath(); g.fill();
      if(f.big){ g.globalAlpha*=.8; g.rotate(-sw*.9); g.translate(L*.5,0); g.beginPath(); g.ellipse(0,-L*.17,L*.12,L*.04,-.5,0,6.28); g.ellipse(0,L*.17,L*.12,L*.04,.5,0,6.28); g.fill(); }  /* 가슴지느러미 */
      g.restore(); }
    g.globalAlpha=1; }
  addEventListener('resize',()=>{ list=[]; });
  return {step};
})();

/* 루프 */
let T=0, lastT=performance.now(), fade=0, visible=true, introDone=APP, prevScroll=scrollY, ftAvg=16;
document.addEventListener('visibilitychange',()=>{ visible=!document.hidden; lastT=performance.now(); });
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min((now-lastT)/1000,DEBUG?.4:.05); lastT=now; if(!visible||!ok) return;
  const dm=RMOTION?0:dt;   /* 움직임 줄이기: 시간을 멈춘 한 장면 */
  T+=dm; tideT=T; if(introDone) fade=RMOTION?1:Math.min(1,fade+dt*.8);
  adapt(now);
  if(simOn&&sim&&!RMOTION){ shift+=(scrollY-prevScroll)/ch; prevScroll=scrollY; drops.splice(0,Math.max(0,drops.length-8)); while(drops.length) simPass(drops.shift());   /* 한 프레임에 물방울 최대 8개 */ simPass(); simPass(); } else { drops.length=0; prevScroll=scrollY; }
  turtlesStep(dm); if(FISH) FISH.step(dm);
  if(trailDirty){ gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,trailTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    if(trailFull||!dirtyR){ gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,trail); trailFull=false; }
    else { const x0=Math.max(0,dirtyR[0]), y0=Math.max(0,dirtyR[1]), x1=Math.min(trail.width,dirtyR[2]), y1=Math.min(trail.height,dirtyR[3]);
      if(x1>x0&&y1>y0) gl.texSubImage2D(gl.TEXTURE_2D,0,x0,y0,gl.RGBA,gl.UNSIGNED_BYTE,trailCtx.getImageData(x0,y0,x1-x0,y1-y0)); }
    dirtyR=null; trailDirty=false; }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,W,H); gl.useProgram(P);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,simOn&&sim?sim.a.t:null);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,trailTex);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,titleTex);
  gl.uniform1i(U.uSim,0); gl.uniform1i(U.uTrail,1); gl.uniform1i(U.uTitle,2);
  gl.uniform2f(U.uRes,W,H); gl.uniform2f(U.uST,simOn&&sim?1/sim.w:0,simOn&&sim?1/sim.h:0);
  gl.uniform4fv(U.uER,engR); gl.uniform4fv(U.uEA,engA); gl.uniform1i(U.uECount,engN); gl.uniform2fv(U.uTrailWorld,trailWorld);
  gl.uniform1f(U.uTime,T); gl.uniform1f(U.uAsp,cw/ch); gl.uniform1f(U.uScroll,scrollY/ch); gl.uniform1f(U.uSimOn,simOn&&sim?1:0);
  gl.uniform1f(U.uFade,DEBUG?1:fade); gl.uniform1f(U.uBase,base); gl.uniform1f(U.uAmp,amp); gl.uniform1f(U.uCalm,calmX); gl.uniform1f(U.uRun,(typeof APP!=='undefined'&&APP)?.8:Math.min(1,Math.max(.35,(base-.115*amp-calmX-.012)/.17)));   /* 글 아래까지는 안 올라오게 */
  hudTick(now);
  gl.drawArrays(gl.TRIANGLES,0,3);
}
/* 느린 기기면 해상도를 낮춤. 그리기 전에 바꿔서 빈 화면이 보이지 않게 하고, 시뮬레이션과 텍스처는 그대로 둠.
   '느림'은 화면 주사율 기준: 30Hz 로 묶인 기기(저전력 모드 등)를 느리다고 오해하지 않게 */
let ftMin=1e9, ftMinT=0, adaptT=0;
function adapt(now){ const ft=now-(adapt.p||now); adapt.p=now; if(!ft||ft>250) return;
  ftAvg+=(ft-ftAvg)*.05;
  if(ft<ftMin||now-ftMinT>3000){ ftMin=ft; ftMinT=now; }          /* 최근 3초 안의 가장 짧은 프레임 = 주사율 */
  const refresh=Math.min(40,Math.max(6,ftMin));
  if(DEBUG||T<3||now-adaptT<2000||scale<=.5) return;
  if(ftAvg>refresh*1.45){ scale=Math.max(.5,scale*Math.min(.9,Math.max(.6,Math.sqrt(refresh*1.15/ftAvg)))); setRes(); adaptT=now; ftAvg=refresh; }
}
let rzW=0,rzH=0;
function onResize(){ const touch=matchMedia('(pointer:coarse)').matches;
  if(touch&&innerWidth===rzW&&Math.abs(innerHeight-rzH)<rzH*.2) return;   /* 모바일 주소창 접힘은 무시 */
  rzW=innerWidth; rzH=innerHeight; resize(); }
if(ok){ rzW=innerWidth; rzH=innerHeight; resize(); addEventListener('resize',onResize); requestAnimationFrame(loop); }

/* FX: 버튼 알갱이, 축하 효과
   FX.gather(el)  누르는 동안 모래 알갱이가 버튼으로 모여듦
   FX.burst(x,y)  작은 터짐, FX.fanfare(x,y) 큰 축하 (모래, 물거품, 반짝이) */
const FX=(()=>{ const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const c=document.createElement('canvas'); c.id='fx'; c.setAttribute('aria-hidden','true');
  Object.assign(c.style,{position:'fixed',inset:'0',width:'100vw',height:'100vh',pointerEvents:'none',zIndex:'95'}); document.body.appendChild(c);
  const g=c.getContext('2d'); let P=[], run=false, dpr=1, last=0;
  const SAND=['#e9d8b4','#d9c294','#c8ad7a','#f4ead3','#b8996a'], SEA=['#0b7f93','#2fb8b3','#8fe3dc'], FOAM=['#ffffff','#eef8f6'];
  function size(){ dpr=Math.min(devicePixelRatio||1,2); c.width=innerWidth*dpr; c.height=innerHeight*dpr; } size(); addEventListener('resize',size);
  const R=(a,b)=>a+Math.random()*(b-a), pk=a=>a[Math.floor(Math.random()*a.length)];
  function add(p){ if(RM) return; P.push(p); if(!run){ run=true; last=performance.now(); requestAnimationFrame(tick); } }
  function tick(now){ const dt=Math.min(.05,(now-last)/1000); last=now; g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,innerWidth,innerHeight);
    P=P.filter(p=>{ p.t+=dt; if(p.t>p.life) return false; const k=p.t/p.life;
      if(p.kind==='conv'){ const e=1-Math.pow(1-Math.min(1,p.t/p.life),3); const x=p.x0+(p.tx-p.x0)*e, y=p.y0+(p.ty-p.y0)*e; g.globalAlpha=Math.min(1,p.t*6)*(1-.3*e); g.fillStyle=p.col; g.fillRect(x-p.s/2,y-p.s/2,p.s,p.s); return true; }
      p.vx*=1-p.drag*dt; p.vy=p.vy*(1-p.drag*dt)+p.gr*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.rot+=p.vr*dt;
      g.globalAlpha=(1-k*k)*(p.a||1);
      if(p.kind==='bubble'){ g.strokeStyle=p.col; g.lineWidth=1.2; g.beginPath(); g.arc(p.x,p.y,p.s*(1+k*.4),0,6.283); g.stroke(); g.globalAlpha*=.35; g.fillStyle='#fff'; g.beginPath(); g.arc(p.x-p.s*.3,p.y-p.s*.3,p.s*.25,0,6.283); g.fill(); }
      else if(p.kind==='ring'){ g.strokeStyle=p.col; g.lineWidth=2*(1-k); g.beginPath(); g.arc(p.x,p.y,p.s+k*p.grow,0,6.283); g.stroke(); }
      else if(p.kind==='spark'){ g.strokeStyle=p.col; g.lineWidth=1.6; g.beginPath(); g.moveTo(p.x,p.y); g.lineTo(p.x-p.vx*.035,p.y-p.vy*.035); g.stroke(); }
      else { g.save(); g.translate(p.x,p.y); g.rotate(p.rot); g.fillStyle=p.col; if(p.round){ g.beginPath(); g.arc(0,0,p.s/2,0,6.283); g.fill(); } else g.fillRect(-p.s/2,-p.s*.35,p.s,p.s*.7); g.restore(); }
      return true; });
    g.globalAlpha=1; if(P.length) requestAnimationFrame(tick); else run=false; }
  function grain(x,y,sp,ang,col,big){ const a=ang??R(0,6.283), v=R(.3,1)*sp; add({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-R(60,160),gr:R(700,1000),drag:1.6,t:0,life:R(.6,1.1),s:R(2,big?5.5:3.6),rot:R(0,6),vr:R(-8,8),col,round:Math.random()<.4}); }
  function burst(x,y,n=14,sp=260){ for(let i=0;i<n;i++) grain(x,y,sp,null,pk(SAND));
    for(let i=0;i<4;i++){ const a=R(0,6.283), v=R(200,380); add({kind:'spark',x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,gr:0,drag:5,t:0,life:.35,s:1,rot:0,vr:0,col:pk(SEA)}); } }
  function fanfare(x,y,scale=1){ const n=Math.round(70*scale);
    for(let i=0;i<n;i++){ const a=R(-Math.PI*.95,-Math.PI*.05); grain(x,y,R(300,620)*scale,a,pk(Math.random()<.65?SAND:Math.random()<.5?SEA:FOAM),true); }
    for(let i=0;i<14*scale;i++) add({kind:'bubble',x:x+R(-30,30),y:y+R(-10,10),vx:R(-60,60),vy:R(-160,-60),gr:-40,drag:1.2,t:0,life:R(1,1.8),s:R(3,8),rot:0,vr:0,col:pk(SEA)});
    for(let i=0;i<12;i++){ const a=R(0,6.283), v=R(320,560)*scale; add({kind:'spark',x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,gr:120,drag:3.5,t:0,life:.6,s:1,rot:0,vr:0,col:pk(['#f2c27a','#8fe3dc','#fff'])}); }
    [0,140,280].forEach(d=>setTimeout(()=>add({kind:'ring',x,y,vx:0,vy:0,gr:0,drag:0,t:0,life:.9,s:6,grow:90*scale,rot:0,vr:0,col:'rgba(11,127,147,.55)'}),d)); }
  function gather(el){ const r=el.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
    for(let i=0;i<16;i++){ const a=R(0,6.283), d=R(.6,1)*Math.max(r.width,r.height)*.75+30; add({kind:'conv',x0:cx+Math.cos(a)*d,y0:cy+Math.sin(a)*d,tx:cx+R(-r.width/2.4,r.width/2.4),ty:cy+R(-r.height/3,r.height/3),t:0,life:R(.35,.6),s:R(2,3.4),col:pk(SAND)}); } }
  /* 모든 버튼: 누르면 알갱이가 맺히고, 떼면 터짐 */
  const SEL='.btn,.nav-r .ap,.seg button,.ph button,#pgAdd,.score button';
  /* 매일 쓰는 화면(부원, 지원 현황, 관리)에서는 끔. 축하 효과(출석, 지원 완료)는 그대로 */
  if(!APP) addEventListener('pointerdown',e=>{ const b=e.target.closest&&e.target.closest(SEL); if(b&&!b.disabled) gather(b); },{passive:true});
  if(!APP) addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest(SEL); if(!b||b.disabled) return; const big=b.classList.contains('solid')||b.classList.contains('ap');
    burst(e.clientX||b.getBoundingClientRect().left+b.offsetWidth/2,e.clientY||b.getBoundingClientRect().top+b.offsetHeight/2,big?18:9,big?300:200); },{passive:true});
  const at=el=>{ const r=el.getBoundingClientRect(); return [r.left+r.width/2,r.top+r.height/2]; };
  return {burst,fanfare,gather,at,celebrate:(el,s)=>{ const [x,y]=at(el); fanfare(x,y,s||1); }};
})();

if(CONFIG.logo&&$('logoImg')){ const im=$('logoImg'); im.onload=()=>{ im.hidden=false; const ph=$('logoPh'); if(ph) ph.hidden=true; }; im.src=CONFIG.logo; }

function relayout(){ if(!ok) return; calcCalm(); turtlesLayout(); }
