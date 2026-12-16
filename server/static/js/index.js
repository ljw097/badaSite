/* 원래 views/partials/index/script.html 안에 있던 스크립트 */
if(CONFIG.logo&&$('logoImg')){ const im=$('logoImg'); im.onload=()=>{ im.hidden=false; const ph=$('logoPh'); if(ph) ph.hidden=true; }; im.src=CONFIG.logo; }
/* 인트로 */
const intro=$('intro'), vid=$('introVideo');
function endIntro(){ if(introDone) return; introDone=true; document.body.classList.remove('locked'); if(!intro) return; intro.classList.add('gone'); try{vid.pause();}catch(e){}
  try{sessionStorage.setItem('bada_intro','1');}catch(e){} setTimeout(()=>intro.remove(),1100);
  setTimeout(()=>{ layoutTitle(); buildTrail(); },60); }
(function(){ let seen=false; try{ seen=CONFIG.introOncePerSession&&sessionStorage.getItem('bada_intro')==='1'; }catch(e){}
  if(!intro){ endIntro(); return; }   /* 인트로는 첫 화면(/)에만 */
  /* 움직임 줄이기, 데이터 절약 모드에서는 영상 없이 바로 */
  const lite=matchMedia('(prefers-reduced-motion: reduce)').matches||(navigator.connection&&navigator.connection.saveData);
  if(!CONFIG.introVideo||seen||lite||Q.has('nointro')||DEBUG){ intro.style.transition='none'; endIntro(); return; }
  vid.src=(CONFIG.introVideoSmall&&Math.max(innerWidth,innerHeight)<=900)?CONFIG.introVideoSmall:CONFIG.introVideo; vid.addEventListener('ended',endIntro); vid.addEventListener('error',endIntro);
  vid.addEventListener('timeupdate',()=>{ if(vid.duration) $('introProg').style.width=(vid.currentTime/vid.duration*100)+'%'; });
  const p=vid.play(); if(p&&p.catch) p.catch(()=>{}); setTimeout(()=>{ if(!introDone&&vid.readyState<2) endIntro(); },10000);   /* 10초 안에 못 불러오면 건너뜀 */
  intro.addEventListener('click',endIntro); $('skipIntro').focus({preventScroll:true});
  addEventListener('keydown',e=>{ if(!introDone&&[' ','Enter','Escape'].includes(e.key)){ e.preventDefault(); endIntro(); } });
  $('snd').addEventListener('click',e=>{ e.stopPropagation(); vid.muted=!vid.muted; e.currentTarget.textContent=vid.muted?'소리 끔':'소리 켬'; }); })();

const ST={live:['운영 중','live'],build:['개발 중',''],arch:['보관','']};
if($('plist')){ const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const PJ=(window.BADA_DATA&&window.BADA_DATA.projects)||[];   /* 서버(DB projects 테이블)에서 */
  $('plist').innerHTML=PJ.map(p=>`<div class="pj"><h4>${esc(p.name)}</h4><span class="st ${(ST[p.status]||ST.build)[1]}">${(ST[p.status]||ST.build)[0]}</span><p>${esc(p.desc)}</p><small>${esc(p.stack)}</small></div>`).join('')||'<p class="pj-empty">아직 소개할 프로젝트가 없습니다.</p>'; }
/* 연락처: 실제 주소가 들어간 것만 보여 줌 ('#', example.com 같은 자리 표시는 숨김) */
if($('lGit')){ const real=u=>u&&u!=='#'&&!/example\.(com|org)/.test(u); let any=false;
  [['lGit',CONFIG.github],['lInsta',CONFIG.instagram],['lMail',CONFIG.email]].forEach(([id,u])=>{ if(real(u)){ $(id).href=u; $(id).hidden=false; any=true; } });
  $('lNone').hidden=any; $('yr').textContent=new Date().getFullYear(); }
document.querySelectorAll('[data-r]').forEach(a=>{ if(CONFIG.routes[a.dataset.r]) a.href=CONFIG.routes[a.dataset.r]; });
const io=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } }),{threshold:.12});
document.querySelectorAll('.rv').forEach(el=>io.observe(el));
/* 메뉴: 메뉴마다 페이지(/about 등)가 따로 있음. 섹션이 모두 들어 있는 한 장짜리 페이지면 #id 로 스크롤 */
const links=[...document.querySelectorAll('.menu a')], NAVP=CONFIG.paths||{}, viewOf=h=>{ const e=Object.entries(NAVP).find(([,p])=>p===h); return e?e[0]:null; };
const many=document.querySelectorAll('main section.sec[id]').length>1;
links.forEach(a=>{ const v=viewOf(a.getAttribute('href')); if(many&&v&&$(v)) a.setAttribute('href','#'+v); else a.classList.toggle('on',a.getAttribute('href')===location.pathname); });
if(many){ const so=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting) links.forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+e.target.id)); }),{rootMargin:'-45% 0px -50% 0px'});
  document.querySelectorAll('main section[id]').forEach(x=>so.observe(x)); }
$('burger').onclick=()=>{ const o=$('menu').classList.toggle('open'); $('burger').setAttribute('aria-expanded',o); }; links.forEach(a=>a.addEventListener('click',()=>{ $('menu').classList.remove('open'); $('burger').setAttribute('aria-expanded','false'); }));
addEventListener('load',()=>{ if(ok){ layoutTitle(); buildTrail(); calcCalm(); turtlesLayout(); } });
window.BADA={setT:v=>{T=v;}};
