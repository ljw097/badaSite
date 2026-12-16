/* 원래 views/partials/apply/script.html 안에 있던 스크립트 */
$$('doneArt').innerHTML=successHTML();
const STEPS=[{d:'01',t:'기본 정보'},{d:'02',t:'관심 트랙'},{d:'03',t:'자기소개'},{d:'04',t:'면접 가능 시간'},{d:'05',t:'확인하고 제출'}];
let step=0, maxStep=0;
/* 로그인한 지원자가 이미 낸 지원서: 접수 단계면 불러와 고치고, 검토가 시작됐으면 고칠 수 없다고 안내 */
const EX=(window.BADA_DATA||{}).existing||null, EDIT=!!(EX&&EX.editable), SUBMIT_LABEL=EDIT?'수정 저장':'지원서 보내기';
const KEY='bada_apply_draft';

/* 선택지 생성 */
$$('tracks').innerHTML=CONFIG.tracks.length?'':(window.BADA_DATA||{}).trackError?'<p class="empty" role="alert">트랙 목록을 불러오지 못했습니다. 쓰던 내용은 이 브라우저에 저장되어 있으니, 잠시 뒤 새로고침해 주세요.</p>':'<p class="empty">지금 지원을 받는 트랙이 없습니다. 모집 일정을 확인해 주세요.</p>';
if(CONFIG.tracks.length) $$('tracks').innerHTML=CONFIG.tracks.map(t=>`<label class="opt"><input type="checkbox" name="tracks" value="${E(t.id)}"><span class="tick"></span><span class="sym">${E(t.sym)}</span><b>${E(t.name)}</b><small>${E(t.desc)}</small></label>`).join('');
$$('levels').innerHTML=CONFIG.levels.map(l=>`<label class="opt"><input type="radio" name="level" value="${l.id}"><span class="lv">${l.lv}</span><b>${l.name}</b></label>`).join('');
$$('langs').innerHTML=CONFIG.langs.map(l=>`<label class="tag"><input type="checkbox" name="langs" value="${l}"><span>${l}</span></label>`).join('');
$$('termsText').textContent=CONFIG.terms;
const DOWK=['일','월','화','수','목','금','토'];
const ivSlots0=CONFIG.apply.slots||[];   /* 비우면 면접 시간 고르기 없이 '따로 안내' */
const ivSlots=ivSlots0.flatMap(s=>Array.isArray(s.day)?s.day.map(d=>({day:d,times:s.times})):[s]);   /* day: ["3/27","3/28"] 처럼 여러 날짜를 한 번에 */
$$('slots').innerHTML=!ivSlots.length?'<p class="empty">면접 시간은 서류 검토 후 따로 안내합니다.</p>':ivSlots.map(s=>`<div class="sday"><div class="sd">${s.day}</div><div class="row">${s.times.map(t=>`<label class="tag"><input type="checkbox" name="slots" value="${s.day} ${t}"><span>${t}</span></label>`).join('')}</div></div>`).join('');

const deadline=CONFIG.apply.deadline?new Date(CONFIG.apply.deadline):null;   /* null 이면 상시 모집 */
function tickDeadline(){ if(!deadline){ $$('deadline').innerHTML='<b>상시 모집</b>'; return true; } const ms=deadline-new Date(); const f=`${deadline.getMonth()+1}월 ${deadline.getDate()}일 ${String(deadline.getHours()).padStart(2,'0')}:${String(deadline.getMinutes()).padStart(2,'0')} 마감`;
  if(ms<=0){ $$('deadline').innerHTML=`<b>마감</b>${f}`; return false; }
  const d=Math.floor(ms/864e5), h=Math.floor(ms%864e5/36e5), m=Math.floor(ms%36e5/6e4);
  $$('deadline').innerHTML=`<b>${d>0?'D-'+d:`${h}시간 ${m}분`}</b>${f}`; return true; }
const openNow=tickDeadline(); setInterval(tickDeadline,30000);
if(!openNow){ $$('apForm').hidden=true; $$('closed').hidden=false; }

/* 단계 UI */
function renderSteps(){ $$('steps').innerHTML=STEPS.map((s,i)=>`<li class="${i<step||i<=maxStep&&i!==step?'done':''} ${i===step?'cur':''}"><button type="button" data-i="${i}" ${i===step?'aria-current="step"':''} ${i>maxStep?'tabindex="-1" aria-disabled="true"':''}><span class="d">${s.d}</span><span class="t">${s.t}</span></button></li>`).join(''); }
$$('steps').addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; const i=+b.dataset.i; if(i<=maxStep) go(i); });
function go(i,focus=true){ step=i; maxStep=Math.max(maxStep,i);
  document.querySelectorAll('.step').forEach(f=>f.hidden=+f.dataset.step!==i);
  $$('bar').style.setProperty('--v',(i/(STEPS.length-1)*100)+'%'); $$('stepNo').textContent=`${i+1} / ${STEPS.length}`;
  $$('back').style.visibility=i===0?'hidden':'visible';
  $$('nextBtn').querySelector('.bt').textContent=i===STEPS.length-1?SUBMIT_LABEL:'다음';
  if(i===STEPS.length-1) buildReview();
  renderSteps(); save();
  if(focus){ const h=document.querySelector(`.step[data-step="${i}"] h2,.step[data-step="${i}"] h1`); if(h){ h.setAttribute('tabindex','-1'); h.focus({preventScroll:true}); } const pr=$$('panel').getBoundingClientRect(); if(pr.top<70) window.scrollTo({top:scrollY+pr.top-90,behavior:'smooth'}); } relayout(); }
$$('back').onclick=()=>go(Math.max(0,step-1));

/* 입력 보조 */
$$('phone').addEventListener('input',e=>{ const d=e.target.value.replace(/\D/g,'').slice(0,11); e.target.value=d.length<4?d:d.length<8?`${d.slice(0,3)}-${d.slice(3)}`:`${d.slice(0,3)}-${d.slice(3,d.length-4)}-${d.slice(-4)}`; });
$$('sid').addEventListener('input',e=>{ e.target.value=e.target.value.replace(/\D/g,'').slice(0,5); });
document.querySelectorAll('.cnt').forEach(c=>{ const t=$(c.dataset.for); const up=()=>{ c.textContent=`${t.value.length} / ${t.maxLength}`; }; t.addEventListener('input',up); up._=up; c._up=up; });
$$('tracks').addEventListener('change',e=>{ const on=[...document.querySelectorAll('input[name=tracks]:checked')];
  if(on.length>CONFIG.apply.maxTracks){ e.target.checked=false; toast(`트랙은 최대 ${CONFIG.apply.maxTracks}개까지 고를 수 있습니다.`); } });

/* 검증 */
const MULTI=['tracks','langs','slots'];   // 여러 개 고르는 칸: 고를 항목이 없어도(예: 면접 시간 미정) 항상 배열
const val=n=>{ const els=document.querySelectorAll(`[name="${n}"]`); if(!els.length) return MULTI.includes(n)?[]:''; if(els[0].type==='checkbox'&&els.length>1||n==='tracks'||n==='langs'||n==='slots') return [...els].filter(e=>e.checked).map(e=>e.value); if(els[0].type==='radio') return ([...els].find(e=>e.checked)||{}).value||''; if(els[0].type==='checkbox') return els[0].checked; return els[0].value.trim(); };
const RULES={
  0:{name:v=>v.length<2?'이름을 입력하세요.':'', sid:v=>!/^\d{5}$/.test(v)?'학번 5자리를 입력하세요. (예: 20512)':'', phone:v=>!/^01[0-9]-\d{3,4}-\d{4}$/.test(v)?'연락처를 010-0000-0000 형식으로 입력하세요.':'', email:v=>!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?'이메일 형식을 확인하세요.':''},
  1:{tracks:v=>!v.length?'관심 트랙을 1개 이상 고르세요.':'', level:v=>!v?'지금 수준을 골라 주세요.':''},
  2:{motive:v=>v.length<100?`지원 동기를 100자 이상 써 주세요. (지금 ${v.length}자)`:'', link:v=>v&&!/^https?:\/\/\S+\.\S+/.test(v)?'https:// 로 시작하는 주소를 입력하세요.':''},
  3:{slots:v=>ivSlots.length&&!v.length?'가능한 시간을 1개 이상 고르세요.':''},
  4:{agree:v=>!v?'개인정보 수집 및 이용에 동의해야 제출할 수 있습니다.':''}};
function check(i){ let first=null;
  Object.entries(RULES[i]).forEach(([n,fn])=>{ const msg=fn(val(n)); const f=document.querySelector(`[data-f="${n}"]`); if(!f) return;
    f.classList.toggle('bad',!!msg); const m=f.querySelector('.msg'); m.textContent=msg; m.id='m_'+n; m.setAttribute('role',msg?'alert':'status');
    f.querySelectorAll('input,textarea,select').forEach(x=>{ x.setAttribute('aria-describedby',m.id); x.setAttribute('aria-invalid',msg?'true':'false'); }); if(msg&&!first) first=f; });
  if(first){ const el=first.querySelector('input,textarea'); el&&el.focus({preventScroll:false}); const p=$$('panel'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); return false; }
  return true; }
document.addEventListener('input',e=>{ const f=e.target.closest('[data-f]'); if(f&&f.classList.contains('bad')){ const n=f.dataset.f; const rule=Object.values(RULES).find(r=>r[n]); if(rule){ const m=rule[n](val(n)); f.querySelectorAll('input,textarea,select').forEach(x=>x.setAttribute('aria-invalid',m?'true':'false')); f.classList.toggle('bad',!!m); f.querySelector('.msg').textContent=m; } } scheduleSave(); });
document.addEventListener('change',()=>scheduleSave());

/* 임시저장 */
const FIELDS=['name','sid','phone','email','tracks','level','langs','motive','build','link','slots'];
let st=null; function scheduleSave(){ clearTimeout(st); st=setTimeout(save,500); }
const DRAFT_TTL=24*3600e3;   // 공용 컴퓨터를 생각해 임시저장은 하루만 보관
function save(){ if(EDIT) return; try{ const d={step,maxStep,at:Date.now()}; FIELDS.forEach(n=>d[n]=val(n)); localStorage.setItem(KEY,JSON.stringify(d));
  const t=new Date(); $$('saved').textContent=`임시저장됨 ${String(t.getHours()).padStart(2,'0')}:${String(t.getMinutes()).padStart(2,'0')}`; $$('clearDraft').hidden=false; }catch(e){} }
function restore(){ try{ const d=JSON.parse(localStorage.getItem(KEY)||'null'); if(!d) return false;
  if(!d.at||Date.now()-d.at>DRAFT_TTL){ localStorage.removeItem(KEY); return false; }
  $$('clearDraft').hidden=false;
  FIELDS.forEach(n=>{ const v=d[n]; const els=document.querySelectorAll(`[name="${n}"]`);
    els.forEach(el=>{ if(el.type==='checkbox'||el.type==='radio') el.checked=Array.isArray(v)?v.includes(el.value):v===el.value; else if(v!=null) el.value=v; }); });
  document.querySelectorAll('.cnt').forEach(c=>c._up&&c._up()); maxStep=d.maxStep||0; return d.step||0; }catch(e){ return false; } }

/* 확인 화면 */
function buildReview(){ const tr=val('tracks').map(id=>(CONFIG.tracks.find(t=>t.id===id)||{}).name).join(', ');
  const lv=(CONFIG.levels.find(l=>l.id===val('level'))||{}); const sec=(i,rows)=>`<div class="rv-sec"><h4><span class="d">${STEPS[i].d}</span>${STEPS[i].t}</h4><dl>${rows.filter(r=>r[1]).map(r=>`<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl><button type="button" data-edit="${i}">수정</button></div>`;
  $$('review').innerHTML=sec(0,[['이름',val('name')],['학번',val('sid')],['연락처',val('phone')],['이메일',val('email')]])+
    sec(1,[['트랙',tr],['지금 수준',lv.lv?`${lv.lv} ${lv.name}`:''],['언어와 도구',val('langs').join(', ')]])+
    sec(2,[['지원 동기',val('motive')],['만들고 싶은 것',val('build')],['링크',val('link')]])+
    sec(3,[['면접 가능',val('slots').join('\n')]]); }
$$('review').addEventListener('click',e=>{ const b=e.target.closest('[data-edit]'); if(b) go(+b.dataset.edit); });

/* 제출 */
$$('apForm').addEventListener('submit',async e=>{ e.preventDefault();
  if(!check(step)) return;
  if(step<STEPS.length-1){ go(step+1); return; }
  for(let i=0;i<STEPS.length-1;i++) if(!(()=>{ const ok=Object.entries(RULES[i]).every(([n,fn])=>!fn(val(n))); return ok; })()){ go(i); check(i); return; }
  const btn=$$('nextBtn'); btn.disabled=true; btn.classList.add('loading'); btn.querySelector('.bt').textContent='보내는 중'; $$('formErr').textContent='';
  const data={}; FIELDS.forEach(n=>data[n]=val(n)); data.agree=true; data.submittedAt=new Date().toISOString();
  try{ let res={};
    { const r=await fetch(CONFIG.apply.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},credentials:'same-origin',body:JSON.stringify(data)});
      try{ res=await r.json(); }catch(err){}
      if(!r.ok||res.ok===false) throw new Error(res.message||'제출하지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
    try{ localStorage.removeItem(KEY); }catch(err){}
    $$('apForm').hidden=true; $$('done').hidden=false;
    $$('doneText').textContent=res.updated?`${data.name}님, 지원서를 고쳤습니다. 운영진이 검토를 시작하기 전까지는 다시 고칠 수 있습니다.`:`${data.name}님, 지원해 주셔서 고맙습니다. 결과는 ${CONFIG.apply.resultDate} ${data.email}로 알려드리겠습니다.`;
    if(res.updated){ const h=qs('#done h1'); if(h) h.textContent='지원서를 고쳤습니다.'; }
    $$('doneId').textContent=res.id?`접수 번호 ${res.id}`:`접수 시각 ${new Date().toLocaleString('ko-KR')}`;
    /* 로그인 안 한 지원자: 가입해야 지원 현황을 볼 수 있음. 학번, 이메일을 가입 화면에 미리 채워 둠 (주소에 남기지 않게 sessionStorage) */
    if(!(window.BADA_DATA||{}).signedIn){ try{ sessionStorage.setItem('bada_signup_prefill',JSON.stringify({id:data.sid,name:data.name,email:data.email})); }catch(_){}
      $$('doneGo').href=CONFIG.routes.signup; $$('doneGo').textContent='계정 만들고 지원 현황 보기';
      $$('doneHint').textContent='지원서의 학번과 이메일로 가입하면 이 지원서가 계정에 자동으로 연결됩니다.'; $$('doneHint').hidden=false; }
    $$('saved').textContent=''; maxStep=STEPS.length; step=STEPS.length; renderSteps(); $$('bar').style.setProperty('--v','100%'); $$('stepNo').textContent='완료';
    const dn=$$('done'); dn.classList.remove('play'); void dn.offsetWidth; dn.classList.add('play'); playSuccess(dn); relayout();
    window.scrollTo({top:Math.max(0,scrollY+$$('panel').getBoundingClientRect().top-90),behavior:'smooth'});
  }catch(err){ $$('formErr').textContent=err.message||'서버에 연결할 수 없습니다.'; }
  btn.disabled=false; btn.classList.remove('loading'); btn.querySelector('.bt').textContent=SUBMIT_LABEL; });
/* Enter로 다음 (textarea 제외) */
$$('apForm').addEventListener('keydown',e=>{ if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.type!=='checkbox'){ e.preventDefault(); $$('nextBtn').click(); } });

/* 임시저장 지우기: 두 번 눌러야 지워짐 */
$$('clearDraft').addEventListener('click',e=>{ const b=e.currentTarget;
  if(!b.dataset.arm){ b.dataset.arm='1'; b.textContent='한 번 더 누르면 지워집니다'; setTimeout(()=>{ delete b.dataset.arm; b.textContent='임시저장 지우기'; },4000); return; }
  try{ localStorage.removeItem(KEY); }catch(err){} location.reload(); });
function fill(d){ FIELDS.forEach(n=>{ const v=d[n]; document.querySelectorAll(`[name="${n}"]`).forEach(el=>{ if(el.type==='checkbox'||el.type==='radio') el.checked=Array.isArray(v)?v.includes(el.value):v===el.value; else if(v!=null) el.value=v; }); });
  document.querySelectorAll('.cnt').forEach(c=>c._up&&c._up()); }
if(EX&&!EDIT){ $$('apForm').hidden=true; const c=$$('closed'); c.hidden=false;
  c.innerHTML=`<h1>이미 낸 지원서가 있습니다.</h1><p>운영진이 지원서를 검토하고 있어 지금은 고칠 수 없습니다. 바꿀 내용은 운영진에게 알려 주세요.</p><div class="acts2" style="justify-content:center;margin-top:22px"><a class="btn solid" href="/application">지원 현황 보기</a></div>`; }
else if(EDIT&&openNow){ fill(EX.fields); maxStep=STEPS.length-1; go(STEPS.length-1,false);
  const h=qs('.hello h1'), p=qs('.hello h1+p'); if(h) h.textContent='지원서 고치기'; if(p) p.textContent=`접수 번호 ${EX.id}. 운영진이 검토를 시작하기 전까지 고칠 수 있습니다.`; document.title='지원서 고치기 · BADA'; }
else if(openNow){ const r=restore(); go(r===false?0:Math.min(r,STEPS.length-1),false); if(r!==false) toast('작성하던 지원서를 불러왔습니다. 본인 것이 아니면 \'임시저장 지우기\'를 눌러 주세요.'); }
