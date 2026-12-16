/* 원래 views/partials/outside/script.html 안에 있던 스크립트 */
/* OUTSIDE: 외부 사용자 화면 */
const TYPE_LABEL={applicant:'지원자',student:'학생',teacher:'선생님, 협력자'};
const TY=USER.type;
$$('uName').textContent=USER.name; $$('uRole').textContent=TYPE_LABEL[TY];
$$('hgen').textContent=`${USER.grade||''} ${TYPE_LABEL[TY]}`;
$$('hello').textContent=TY==='teacher'?`${USER.name} 선생님, 안녕하세요`:`안녕하세요, ${USER.name} 님`;

const HASAPP=!!DATA.application, app=Object.assign({},DATA.application);   /* 지원서가 없으면 HASAPP=false */
let joined=new Set(store.get('joined',DATA.events.filter(e=>e.mine).map(e=>e.id)));
let myQ=store.get('myq',DATA.myq||[]);
const todayISO=iso(today());
const STAGES=[['submitted','지원서 제출'],['review','서류 검토'],['interview','면접'],['result','결과 발표']];
const stIdx=()=>STAGES.findIndex(s=>s[0]===app.stage);
const evFor=()=>DATA.events.filter(e=>e.for.includes(TY));
const evJoined=e=>joined.has(e.id);

/* 공통 조각 */
function evCard(e,small){ const j=evJoined(e);
  const full=e.cap&&e.joined>=e.cap&&!j, open=e.cap>0;
  return `<div class="panel evc ${small?'':'c6'} ${j?'joined':''}" data-id="${e.id}"><span class="k">${E(e.kind)}<span class="sep"></span>${dday(e.date)}</span><h3>${E(e.title)}</h3>${small?'':`<p>${E(e.desc)}</p>`}
    <div class="info"><span>${fmtD(e.date)} ${e.time}</span><span>${E(e.place)}</span></div>
    <div class="foot3">${open?`<div class="bar" style="--v:${Math.min(100,e.joined/e.cap*100)}%"><i></i></div><span class="meta">${e.joined}/${e.cap}</span>`:'<span class="meta">신청 없이 참여</span>'}
    ${open?(j?`<button class="btn sm line" data-cancel="${e.id}">신청 취소</button>`:`<button class="btn sm solid" data-join="${e.id}" ${full?'disabled':''}>${full?'마감':'신청'}</button>`):''}</div></div>`; }
function bindEv(root){ qsa('[data-join]',root).forEach(b=>b.onclick=async()=>{ const e=DATA.events.find(x=>x.id===b.dataset.join);
    if(CONFIG.api){ try{ await api('/events/'+e.id+'/join',{}); }catch(_){ return; } }
    joined.add(e.id); e.joined++; store.set('joined',[...joined]); toast(`'${e.title}' 신청했습니다`); RENDER[curView()](); const cd=qs(`.evc[data-id="${e.id}"]`); if(cd) FX.celebrate(cd,.8); });
  qsa('[data-cancel]',root).forEach(b=>b.onclick=()=>{ const e=DATA.events.find(x=>x.id===b.dataset.cancel);
    openModal({title:'신청을 취소하시겠습니까?',meta:`${e.title}, ${fmtD(e.date)}`,body:'<p>자리가 다른 사람에게 넘어갑니다.</p>',actions:[{label:'아니요',cls:'ghost'},{label:'취소하기',cls:'solid',onClick:async()=>{
      if(CONFIG.api){ try{ await api('/events/'+e.id+'/join',null,'DELETE'); }catch(_){ return false; } }
      joined.delete(e.id); e.joined--; store.set('joined',[...joined]); toast('신청을 취소했습니다'); RENDER[curView()](); }}]}); }); }
const curView=()=>viewNow()||VIEWS[0];
const qaRow=q=>`<div class="qa"><h3 class="h4">${E(q.q)}</h3>${q.a?`<p>${E(q.a)}</p>`:'<p class="wait">답변을 기다리는 중입니다</p>'}<span class="meta">${fmtD(q.at)}${q.mine?`, 내 질문${q.anon===false?'':' (익명)'}`:''}</span>${q.mine&&!q.a?` <button type="button" class="btn xs ghost" data-qdel="${q.id}">지우기</button>`:''}</div>`;
/* 내 질문 지우기 (답이 달리기 전까지만) */
document.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('[data-qdel]'); if(!b) return; const q=myQ.find(x=>String(x.id)===b.dataset.qdel); if(!q) return;
  confirmModal({title:'이 질문을 지우시겠습니까?',meta:q.q.slice(0,60),ok:'지우기',danger:true,onOk:async()=>{ await api('/qna/'+q.id,null,'DELETE'); myQ=myQ.filter(x=>x!==q); RENDER[curView()](); toast('질문을 지웠습니다'); }}); });
const allQ=()=>[...myQ.map(q=>({...q,mine:true})),...DATA.qna].sort((a,b)=>b.at.localeCompare(a.at));

function stageBox(){ const i=stIdx();
  if(!HASAPP) return `<div class="sb"><span class="lbl">지원서</span><h2 class="sbh">아직 접수된 지원서가 없습니다</h2><p>지원서를 내면 여기서 진행 상황을 볼 수 있습니다.</p><div class="acts2" style="margin-top:18px"><a class="btn sm" href="${CONFIG.routes.apply}">지원서 쓰기</a></div></div>`;
  if(app.stage==='result'||app.result){ const pass=app.result==='pass';
    return `<div class="sb"><span class="lbl">결과</span>${app.result?`<div class="res" style="${pass?'':'color:#c9d6d3'}">${pass?'합격':'불합격'}</div><p>${pass?'BADA 합격을 축하합니다. 부원 계정이 열렸습니다.':'이번에는 함께하지 못하게 되었습니다. 오픈 스터디와 행사는 계속 열려 있습니다.'}</p>${pass?`<div class="acts2" style="margin-top:18px"><a class="btn sm" href="${CONFIG.routes.inside}">inside로 가기</a></div>`:''}`:`<h2 class="sbh">결과를 정리하고 있습니다</h2><p>${fmtD(app.steps.result)}에 이 화면과 문자로 알려 드립니다.</p>`}</div>`; }
  if(app.stage==='interview'){ const iv=app.interview;
    if(!iv||!iv.at) return `<div class="sb"><span class="lbl">면접</span><h2 class="sbh">서류를 통과했습니다</h2><p>운영진이 면접 시간을 정하고 있습니다. 정해지면 이 화면과 문자로 알려 드립니다.</p></div>`;
    const req=store.get('ivreq',app.interviewRequest||null);
    return `<div class="sb"><span class="lbl">면접<span class="sep"></span>${dday(iv.at.slice(0,10))}</span><h2 class="sbh">${fmtDT(iv.at)}</h2><p>${E(iv.place||'')}${iv.note?'. '+E(iv.note):''}</p>
      <div class="acts2" style="margin-top:18px">${req?`<span class="meta" style="color:var(--sea-lt)">시간 조정 요청을 보냈습니다. 운영진이 확인 후 연락드립니다</span>`:`<button class="btn sm" id="ivReq" type="button" style="background:transparent;color:var(--dk-text);border:1px solid var(--dk-line)">시간 조정 요청</button>`}</div></div>`; }
  if(app.stage==='review') return `<div class="sb"><span class="lbl">서류 검토</span><h2 class="sbh">운영진이 지원서를 읽고 있습니다</h2><p>${fmtD(app.steps.interview)} 전까지 면접 안내를 드립니다.</p></div>`;
  return `<div class="sb"><span class="lbl">접수</span><h2 class="sbh">지원서가 접수되었습니다</h2><p>마감 전까지는 언제든 수정할 수 있습니다.</p></div>`; }
function bindStage(root){ const b=qs('#ivReq',root); if(!b) return;
  b.onclick=()=>openModal({title:'면접 시간 조정 요청',meta:`지금 정해진 시간 ${fmtDT(app.interview.at)}`,body:`<label class="f"><span>사유</span><textarea class="in" id="ivR" rows="3" placeholder="예) 그 시간에 방과후 수업이 있습니다"></textarea></label><label class="f"><span>가능한 시간 (선택)</span><input class="in" id="ivT" placeholder="예) 수요일 이후 아무 때나"></label><p>시간은 운영진이 정합니다. 요청을 보내면 확인 후 다시 알려 드립니다.</p>`,
    actions:[{label:'취소',cls:'ghost'},{label:'요청 보내기',cls:'solid',onClick:async m=>{ const r=qs('#ivR',m).value.trim(); if(!r){ toast('사유를 적어 주세요'); return false; }
      if(CONFIG.api){ try{ await api('/application/interview-request',{reason:r,available:qs('#ivT',m).value}); }catch(_){ return false; } }
      store.set('ivreq',{reason:r,at:Date.now()}); toast('운영진에게 요청을 보냈습니다'); RENDER[curView()](); }}]}); }
const RENDER={
  home(){ const g=$$('homeGrid'); let h='';
    if(TY==='applicant'&&!HASAPP){ $$('hsub').textContent='지원서 미접수'; h+=`<div class="panel dark c12" id="hStage">${stageBox()}</div>`; }
    if(TY==='applicant'&&HASAPP){ const i=stIdx();
      $$('hsub').textContent=`지원 단계 ${i+1}/4, ${STAGES[i][1]}`;
      h+=`<div class="panel dark c7" id="hStage">${stageBox()}</div>`;
      h+=`<div class="panel c5"><div class="ph"><h2>진행 단계</h2><a href="#apply">자세히</a></div><div class="rows">${STAGES.map((s,k)=>`<div style="grid-template-columns:1fr auto"><h3 class="h4" style="${k>i?'color:var(--ink3)':''}">${s[1]}</h3><span class="tag ${k<i?'ok':k===i?'info':'mute'}">${k<i?'완료':k===i?'진행 중':fmtD(app.steps[s[0]])}</span></div>`).join('')}</div></div>`; }
    if(TY==='teacher'){ const r=DATA.report; $$('hsub').textContent=`이번 달 정기 모임 ${r.monthly.at(-1).meets}회, 평균 출석 ${r.avgAtt}%`;
      h+=[['부원',r.members,'명'],['평균 출석',r.avgAtt,'%'],['과제 제출',r.submitRate,'%'],['진행 프로젝트',r.projects,'개']].map(([l,v,u])=>`<div class="panel c3 stat"><div class="ph"><h2>${l}</h2></div><span class="big">${v}<small>${u}</small></span></div>`).join('');
      h+=`<div class="panel c7"><div class="ph"><h2>최근</h2><a href="#report">보고서</a></div><div class="rows">${r.log.slice(0,3).map(l=>`<div><h3 class="h4">${E(l.title)}</h3><p>${E(l.desc)}</p><span class="meta">${fmtD(l.date)}</span></div>`).join('')||'<p class="empty">기록된 활동이 없습니다</p>'}</div></div>`; }
    if(TY==='student'){ const n=evFor().filter(e=>e.date>=todayISO&&e.cap).length; $$('hsub').textContent=`신청할 수 있는 행사 ${n}개, 신청한 것 ${[...joined].length}개`; }
    if(TY!=='teacher'){ const up=evFor().filter(e=>e.date>=todayISO).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,TY==='student'?2:1);
      h+=up.map(e=>evCard(e,true).replace('class="panel evc ','class="panel evc c'+(TY==='student'?'6':'5')+' ')).join('');
      h+=`<div class="panel c${TY==='student'?'7':'7'}"><div class="ph"><h2>Q&amp;A</h2><a href="#qna">질문하기</a></div><div class="rows">${allQ().slice(0,2).map(qaRow).join('')||'<p class="empty">아직 질문이 없습니다</p>'}</div></div>`; }
    h+=`<div class="panel c${TY==='applicant'?'12':'5'}"><div class="ph"><h2>프로젝트</h2><a href="#projects">전체</a></div><div class="rows">${DATA.projects.filter(p=>p.status!=='arch').slice(0,3).map(p=>`<div style="grid-template-columns:1fr auto"><h3 class="h4">${E(p.name)}</h3><span class="tag ${p.status==='live'?'ok':'warn'}">${p.status==='live'?'운영 중':'개발 중'}</span><p class="meta" style="grid-column:1/-1">${E(p.stack)}</p></div>`).join('')||'<p class="empty">진행 중인 프로젝트가 없습니다</p>'}</div></div>`;
    g.innerHTML=h; bindEv(g); const hs=$$('hStage'); if(hs) bindStage(hs); },
  apply(){ if(!HASAPP){ $$('appId').textContent='지원서 없음'; $$('steps').innerHTML=''; $$('stageBox').innerHTML=stageBox(); $$('appSummary').innerHTML='<p class="empty">접수된 지원서가 없습니다</p>'; $$('editApp').style.display='none'; return; }
    const i=stIdx(); $$('appId').textContent=`지원번호 ${app.id}`;
    const sd=k=>k==='interview'&&app.interview&&app.interview.at?app.interview.at:app.steps[k];
    $$('steps').innerHTML=STAGES.map((s,k)=>`<div class="s ${k<i?'done':k===i?'now':''}"><b>${s[1]}</b><span>${fmtD(sd(s[0]))}</span></div>`).join('');
    $$('stageBox').innerHTML=stageBox(); bindStage($$('stageBox'));
    $$('appSummary').innerHTML=[['이름',USER.name],['학년',USER.grade],['희망 트랙',app.track],['제출',fmtDT(app.submittedAt)],['상태',STAGES[i][1]]].map(([k,v])=>`<div class="sum"><span>${k}</span><h3 class="h4">${E(v)}</h3></div>`).join('');
    $$('editApp').style.display=i<=0?'':'none';
    /* 결과가 나오기 전까지는 지원 취소 */
    if(app.stage!=='result'&&!document.getElementById('appWithdraw')){ const b=document.createElement('button'); b.type='button'; b.id='appWithdraw'; b.className='btn xs ghost danger'; b.textContent='지원 취소'; b.style.marginTop='14px';
      $$('appSummary').after(b); b.onclick=()=>confirmModal({title:'지원을 취소하시겠습니까?',meta:`지원번호 ${app.id}`,body:'지원서와 면접 일정이 지워지고 되돌릴 수 없습니다. 계정은 그대로 남아 다시 지원할 수 있습니다.',ok:'지원 취소',danger:true,
        onOk:async()=>{ await api('/application',null,'DELETE'); toast('지원을 취소했습니다'); setTimeout(()=>location.href='/',900); }}); } },
  events(){ const f=qs('#evFilter .on').dataset.f; const l=evFor().filter(e=>f==='all'||evJoined(e)).sort((a,b)=>a.date.localeCompare(b.date));
    $$('evGrid').innerHTML=l.map(e=>evCard(e)).join('')||`<div class="panel c12"><p class="empty">${f==='all'?'열린 행사가 없습니다':'신청한 행사가 없습니다'}</p></div>`; bindEv($$('evGrid')); },
  projects(){ const ST={live:['운영 중','ok'],build:['개발 중','warn'],arch:['보관','mute']};
    $$('projList').innerHTML=DATA.projects.map(p=>`<div class="pj2"><h3 class="h4">${E(p.name)}</h3><span class="tag ${ST[p.status][1]}">${ST[p.status][0]}</span><p>${E(p.desc)}</p><span class="meta">${E(p.stack)}, ${E(p.team)}, ${E(p.year)}</span>${p.url&&p.url!=='#'?`<a class="more" href="${E(/^https?:\/\//i.test(p.url||'')?p.url:'#')}" target="_blank" rel="noopener">사이트 열기</a>`:''}</div>`).join('')||'<p class="empty">아직 등록된 프로젝트가 없습니다</p>'; },
  qna(){ const f=qs('#qFilter .on').dataset.f; const l=allQ().filter(q=>f==='all'||q.mine);
    $$('qnaSum').textContent=`질문 ${allQ().length}개`;
    $$('qnaList').innerHTML=l.map(qaRow).join('')||`<p class="empty">${f==='all'?'아직 질문이 없습니다':'아직 올린 질문이 없습니다'}</p>`; },
  report(){ const r=DATA.report, m=r.monthly; $$('repTitle').textContent=`${new Date().getFullYear()}학년도 활동 보고`;
    $$('repGrid').innerHTML=[['부원',r.members,'명'],['평균 출석',r.avgAtt,'%'],['과제 제출',r.submitRate,'%'],['진행 프로젝트',r.projects,'개']].map(([l,v,u])=>`<div class="panel c3 stat"><div class="ph"><h2>${l}</h2></div><span class="big">${v}<small>${u}</small></span></div>`).join('')+
      `<div class="panel c7"><div class="ph"><span>월별<span class="sep"></span>출석률, 과제 제출률</span></div><div class="mchart" style="--n:${m.length}">${m.map(x=>`<div class="c"><i style="--v:${x.att}%" data-v="${x.att}"></i><i class="b" style="--v:${x.asg}%" data-v="${x.asg}"></i><span>${x.m}</span></div>`).join('')}</div><div class="legend"><span><i></i>출석률</span><span><i class="b"></i>과제 제출률</span></div></div>`+
      `<div class="panel c5"><div class="ph"><h2>트랙</h2></div><table class="t"><tr><th>트랙</th><th>인원</th><th>진도</th></tr>${r.tracks.map(t=>`<tr><td>${E(t.name)}</td><td class="m">${t.n}명</td><td class="m">${t.week}주</td></tr>`).join('')||'<tr><td class="empty" colspan="3">트랙 정보가 없습니다</td></tr>'}</table></div>`+
      `<div class="panel c12"><div class="ph"><h2>활동 기록</h2></div><table class="t"><tr><th>날짜</th><th>활동</th><th>내용</th></tr>${r.log.map(l=>`<tr><td class="m">${fmtD(l.date)}</td><td>${E(l.title)}</td><td style="color:var(--ink2)">${E(l.desc)}</td></tr>`).join('')||'<tr><td class="empty" colspan="3">기록된 활동이 없습니다</td></tr>'}</table></div>`; }
};
qsa('#evFilter button').forEach(b=>b.onclick=()=>{ qsa('#evFilter button').forEach(x=>x.classList.toggle('on',x===b)); RENDER.events(); relayout(); });
qsa('#qFilter button').forEach(b=>b.onclick=()=>{ qsa('#qFilter button').forEach(x=>x.classList.toggle('on',x===b)); RENDER.qna(); relayout(); });
$$('projList').addEventListener('click',e=>{ const r=e.target.closest('.pj2'); if(r&&!e.target.closest('a')) r.classList.toggle('open'); });
/* 질문 입력: 자동 높이, 돌아가는 예시 문구, 글자 수 링 */
const ASK_EX=['코딩 처음인데 따라갈 수 있습니까?','트랙은 언제 정합니까?','면접은 어떤 분위기입니까?','노트북이 꼭 있어야 합니까?','한 주에 몇 번 모입니까?'];
let askEx=0;
function askSync(){ const t=$$('askQ'), n=t.value.length; t.style.height='auto'; t.style.height=Math.min(240,Math.max(84,t.scrollHeight))+'px';
  $$('askBox').classList.toggle('filled',n>0); $$('askCnt').textContent=`${n} / 500`; $$('askBox').classList.toggle('warn',n>450);
  $$('askRing').style.strokeDashoffset=(50.27*(1-n/500)).toFixed(2); $$('askBtn').disabled=t.value.trim().length<5; }
function askRotate(){ const ph=$$('askPh'); if(!ph) return; ph.classList.add('out'); setTimeout(()=>{ ph.textContent=ASK_EX[askEx=(askEx+1)%ASK_EX.length]; ph.classList.remove('out'); },280); }
$$('askPh').textContent=ASK_EX[0]; setInterval(()=>{ if(!$$('askQ').value&&curView()==='qna') askRotate(); },3200);
$$('askQ').addEventListener('input',askSync);
$$('askQ').addEventListener('keydown',e=>{ if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){ e.preventDefault(); $$('askForm').requestSubmit(); } });
$$('askForm').onsubmit=async e=>{ e.preventDefault(); const q=$$('askQ').value.trim(); if(q.length<5){ $$('askBox').classList.remove('shake'); void $$('askBox').offsetWidth; $$('askBox').classList.add('shake'); return; }
  let r; try{ r=await api('/qna',{q,anonymous:$$('askAnon').checked}); }catch(_){ return; }
  myQ.unshift({id:r.id,q,a:null,at:iso(new Date()),anon:$$('askAnon').checked});
  $$('askQ').value=''; askSync(); toast('질문을 올렸습니다. 운영진이 답을 달면 이 목록에 보입니다'); RENDER.qna();
  const first=qs('#qnaList .qa'); if(first){ first.classList.add('new'); FX.celebrate(first,.5); } relayout(); };
askSync();
$$('repCsv').onclick=()=>{ const r=DATA.report; const rows=[['월','정기 모임','출석률','과제 제출률'],...r.monthly.map(m=>[m.m,m.meets,m.att,m.asg]),[],['날짜','활동','내용'],...r.log.map(l=>[l.date,l.title,l.desc])];
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+rows.map(x=>x.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n')],{type:'text/csv'})); a.download='bada-report.csv'; a.click(); };
$$('repPrint').onclick=()=>print();

const VIEW_BY={applicant:['home','apply','events','projects','qna'],student:['home','events','projects','qna'],teacher:['home','report','projects']};
initRouter(VIEW_BY[TY]||VIEW_BY.student);
