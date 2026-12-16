/* 원래 views/partials/inside/script.html 안에 있던 스크립트 */
/* INSIDE: 부원 화면 */
const ADMIN=USER.role==='admin';
const ROLE_LABEL={admin:'운영진',member:'부원'};
$$('uName').textContent=USER.name; $$('uRole').textContent=`${USER.track} ${ROLE_LABEL[USER.role]||'부원'}`;
$$('hgen').textContent=`${USER.gen} ${USER.track} 트랙`;
const hr=new Date().getHours();
$$('hello').textContent=`${hr<11?'좋은 아침입니다':hr<18?'안녕하세요':'좋은 저녁입니다'}, ${USER.name} 님`;
qsa('.admin-only').forEach(e=>e.hidden=!ADMIN);

/* 상태 (서버 데이터. 읽음 표시 등 개인 화면 상태만 이 브라우저에 저장) */
let notices=store.get('notices',DATA.notices);
let readSet=new Set(store.get('read',[]));
let asg=store.get('asg',DATA.assignments);
let teams=store.get('teams2',DATA.teams);
const isMine=t=>t.members.includes(USER.name);
const myTeams=()=>teams.filter(t=>isMine(t)||ADMIN);
/* 내 팀들의 일정까지 합친 전체 일정 */
const allEvents=()=>[...DATA.events,...teams.filter(isMine).flatMap(t=>t.events.map(e=>({...e,time:e.time||'',type:'team',title:`[${t.name}] ${e.title}`})))];
let apps=store.get('apps',DATA.applicants);
const todayISO=iso(today());
store.set('checkin_'+todayISO,DATA.todayCheckin||null); if(ADMIN) store.set('code',DATA.attendCode||null);
const TYPE={meet:'정기 모임',study:'스터디',due:'마감',contest:'대회',event:'행사',team:'팀'};
const ATT={ok:['출석','ok'],late:['지각','warn'],excused:['공결','info'],absent:['결석','bad']};

/* 출석 체크 */
function attRecord(){ const r=DATA.attendance.slice(); const c=store.get('checkin_'+todayISO,null); return {list:r,today:c}; }
function attRate(){ const {list,today:c}=attRecord(); const all=c?[...list,'ok']:list; const okN=all.filter(x=>x==='ok'||x==='excused').length+all.filter(x=>x==='late').length*.5; return all.length?Math.round(okN/all.length*100):null; }
function renderCheckin(el){
  const meet=DATA.events.find(e=>e.date===todayISO&&e.type==='meet'); const c=store.get('checkin_'+todayISO,null);
  if(!meet){ const nx=DATA.events.filter(e=>e.type==='meet'&&e.date>todayISO).sort((a,b)=>a.date.localeCompare(b.date))[0];
    el.innerHTML=`<div class="ci"><span class="lbl">출석</span><h2>오늘은 모임이 없습니다</h2><p class="s">${nx?`다음 정기 모임은 ${fmtD(nx.date)} ${nx.time}`:'예정된 모임이 없습니다'}</p></div>`; return; }
  if(c){ el.innerHTML=`<div class="ci"><span class="lbl">출석<span class="sep"></span>${E(meet.place)}</span><h2>${E(meet.title)}</h2><p class="s">${meet.time} 시작</p><p class="done"><i class="ic i-check"></i> ${c.time} 출석 완료${c.late?' (지각)':''}</p></div>`; return; }
  el.innerHTML=`<div class="ci"><span class="lbl">출석<span class="sep"></span>${E(meet.place)}</span><h2>${E(meet.title)}</h2><p class="s">오늘 ${meet.time} 시작. 화면에 띄운 4자리 코드를 입력하세요</p>
    <form><input class="in code-in" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="출석 코드" placeholder="0000"><button class="btn sm" type="submit">출석</button></form>
    <p class="prompt" role="status" aria-live="polite"></p></div>`;
  const f=qs('form',el), inp=qs('input',el), pr=qs('.prompt',el);
  inp.addEventListener('input',()=>{ inp.value=inp.value.replace(/\D/g,'').slice(0,4); pr.textContent=''; });
  f.onsubmit=async e=>{ e.preventDefault(); const v=inp.value; if(v.length!==4){ toast('코드 4자리를 입력하세요'); inp.focus(); return; }
    let sv=null; try{ sv=await api('/attend',{code:v}); }catch(e){ pr.textContent=e.srv?e.message:'출석하지 못했습니다. 다시 시도해 주세요'; inp.select(); return; }
    const n=new Date(), [hh,mm]=(meet.time||'0:0').split(':').map(Number), late=sv&&sv.time?sv.late:n.getHours()*60+n.getMinutes()>hh*60+mm+10;
    store.set('checkin_'+todayISO,{time:sv&&sv.time||`${pad(n.getHours())}:${pad(n.getMinutes())}`,late});
    const log=store.get('codelog',[]); log.unshift({name:USER.name,time:`${pad(n.getHours())}:${pad(n.getMinutes())}`}); store.set('codelog',log);
    toast('출석했습니다'); RENDER[viewNow()||'home']?.(); const dn=qs('.ci .done'); if(dn) FX.celebrate(dn,.9); };
}

/* 공통 조각 */
const evRow=e=>`<div class="ev ty-${e.type}"><div class="when"><b>${fmtD(e.date).split(' ')[0]}</b>${DAY[D(e.date).getDay()]} ${e.time||'종일'}</div><div><h3 class="h4">${E(e.title)}</h3><p class="meta">${E(e.place||TYPE[e.type])}</p></div><span class="tag" style="color:color-mix(in srgb,var(--c) 68%,#000)">${TYPE[e.type]}</span></div>`;
const sortedNotices=()=>notices.slice().sort((a,b)=>(b.pin?1:0)-(a.pin?1:0)||b.at.localeCompare(a.at));
const ntRow=n=>`<div class="nt ${readSet.has(n.id)?'':'unread'}" data-id="${n.id}"><h3 class="h4"><button type="button" class="nt-tg" aria-expanded="false">${n.pin?'<span class="pin">고정</span>':''}${E(n.title)}</button></h3><span class="meta">${fmtD(n.at)}, ${E(n.by)}</span><div class="body">${E(n.body)}${ADMIN&&n.id?`<div class="nt-acts"><button type="button" class="btn xs line" data-nedit="${n.id}">수정</button><button type="button" class="btn xs ghost danger" data-ndel="${n.id}">지우기</button></div>`:''}</div></div>`;
function bindNotices(root){ qsa('.nt',root).forEach(r=>{ const tg=qs('.nt-tg',r);
    const tog=()=>{ const id=+r.dataset.id; r.classList.toggle('open'); tg.setAttribute('aria-expanded',r.classList.contains('open')); if(!readSet.has(id)){ readSet.add(id); store.set('read',[...readSet]); r.classList.remove('unread'); } };
    r.onclick=e=>{ const b=e.target.closest('button'); if(b&&b!==tg) return; tog(); }; });
  qsa('[data-nedit]',root).forEach(b=>b.onclick=()=>noteModal(notices.find(n=>n.id===+b.dataset.nedit)));
  qsa('[data-ndel]',root).forEach(b=>b.onclick=()=>{ const n=notices.find(x=>x.id===+b.dataset.ndel);
    confirmModal({title:'이 공지를 지우시겠습니까?',meta:n.title,body:'부원 모두의 화면에서 바로 사라지고 되돌릴 수 없습니다.',ok:'지우기',danger:true,
      onOk:async()=>{ await api('/notices/'+n.id,null,'DELETE'); notices=notices.filter(x=>x!==n); RENDER[viewNow()]?.(); toast('공지를 지웠습니다'); }}); }); }
const ST_A={todo:['미제출','warn'],review:['피드백 대기','info'],done:['통과','ok'],late:['지각 제출','warn']};

const RENDER={
  home(){
    renderCheckin($$('checkin'));
    const up=allEvents().filter(e=>e.date>=todayISO).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,4);
    $$('homeEvents').innerHTML=up.map(evRow).join('')||'<p class="empty">예정된 일정이 없습니다</p>';
    $$('homeNotice').innerHTML=sortedNotices().slice(0,3).map(ntRow).join('')||'<p class="empty">아직 공지가 없습니다</p>'; bindNotices($$('homeNotice'));
    const due=asg.filter(a=>a.status==='todo').sort((a,b)=>a.due.localeCompare(b.due)).slice(0,3);
    $$('homeDue').innerHTML=due.map(a=>`<div class="due"><div><h3 class="h4">${E(a.title)}</h3><p class="meta">${a.track} ${a.week}주차</p></div><span class="tag ${dday(a.due)==='D-DAY'||/D-[12]$/.test(dday(a.due))?'bad':'warn'}">${dday(a.due)}</span></div>`).join('')||'<p class="empty">밀린 과제가 없습니다</p>';
    const {list,today:c}=attRecord(), all=c?[...list,'ok']:list;
    $$('homeAtt').innerHTML=all.length?`<div class="attbig"><span class="big">${attRate()}<small>%</small></span><span class="sub">최근 ${all.length}회</span></div><div class="dots">${all.map(x=>`<i class="${x}" title="${ATT[x][0]}"></i>`).join('')}</div>`:'<p class="empty">아직 출석 기록이 없습니다</p>';
    const t=DATA.tracks[USER.track];
    $$('homeTrack').innerHTML=!t?'<p class="empty">트랙 진도가 아직 없습니다</p>':`<div class="attbig"><span class="big">${t.now}<small>/ ${t.weeks}주</small></span><span class="sub">${USER.track} 트랙</span></div><div class="bar" style="margin-top:16px;--v:${t.now/t.weeks*100}%"><i></i></div><p class="sub" style="margin-top:10px">이번 주: ${E((asg.find(a=>a.track===USER.track&&a.week===t.now)||{title:'없음'}).title)}</p>`;
    const mine=teams.flatMap(tm=>tm.cards.filter(k=>k.who===USER.name&&k.col!=='done').map(k=>({...k,team:tm.name})));
    $$('homeTasks').innerHTML=mine.map(k=>`<div><h3 class="h4">${E(k.title)}</h3><p class="meta">${E(k.team)}, ${k.col==='doing'?'진행 중':'할 일'}</p></div>`).join('')||'<p class="empty">맡은 일이 없습니다</p>';
    const unread=notices.filter(n=>!readSet.has(n.id)).length, todo=asg.filter(a=>a.status==='todo').length;
    $$('hsub').textContent=`안 읽은 공지 ${unread}개, 남은 과제 ${todo}개`+((DATA.myInvites||[]).length?`, 받은 팀 초대 ${DATA.myInvites.length}개`:'');
  },
  notice(){ const f=qs('#nFilter .on').dataset.f; let l=sortedNotices(); if(f==='unread') l=l.filter(n=>!readSet.has(n.id)); if(f==='pin') l=l.filter(n=>n.pin);
    $$('noticeList').innerHTML=l.map(ntRow).join('')||'<p class="empty">해당하는 공지가 없습니다</p>'; bindNotices($$('noticeList')); },
  calendar(){ drawCal(); },
  attend(){ renderCheckin($$('checkin2')); const {list,today:c}=attRecord(), all=c?[...list,'ok']:list;
    $$('attSum').textContent=all.length?`출석률 ${attRate()}%, 결석 ${all.filter(x=>x==='absent').length}회`:'출석 기록 없음';
    $$('attGrid').innerHTML=all.map((x,i)=>`<div title="${ATT[x][0]}"><i class="${x}"></i>${i+1}회</div>`).join('')||'<p class="empty">아직 출석 기록이 없습니다</p>'; },
  study(){ drawTracks(); drawAsg(); },
  admin(){ drawAdmin(); }
};

/* 공지 쓰기 / 필터 */
qsa('#nFilter button').forEach(b=>b.onclick=()=>{ qsa('#nFilter button').forEach(x=>x.classList.toggle('on',x===b)); RENDER.notice(); });
/* 공지 쓰기: 줄 노트 한 장. Ctrl+Enter 로 바로 게시 */
const PIN_SVG='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.6 2.8l4.6 4.6-2 .6-2.9 2.9.3 3.4-1.5 1.5-3.3-3.3-4.2 4.2-.9-.9 4.2-4.2-3.3-3.3 1.5-1.5 3.4.3 2.9-2.9z"/></svg>';
const nowLocal=()=>{ const d=new Date(); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function noteModal(ex){
  openModal({title:ex?'공지 수정':'새 공지',cls:'m-note',meta:ex?`${fmtD(ex.at)}, ${ex.by}`:`${USER.name} 이름으로 부원 모두에게 올라갑니다`,
    body:`<div class="sheet"><input class="sheet-t" id="nT" placeholder="제목" maxlength="200" autocomplete="off" aria-label="제목">
      <textarea class="sheet-b" id="nB" rows="7" placeholder="무엇을, 언제까지, 어디서. 줄바꿈은 그대로 보입니다" aria-label="내용"></textarea>
      <div class="sheet-f"><button type="button" class="pin-tg" id="nPin" aria-pressed="false">${PIN_SVG}<span>맨 위에 고정</span></button><span class="sheet-n" id="nCnt"></span></div></div>`,
    actions:[{label:'취소',cls:'ghost'},{label:ex?'저장':'게시',cls:'solid',onClick:async b=>{ const t=qs('#nT',b).value.trim(), bd=qs('#nB',b).value.trim();
      if(!t){ qs('#nT',b).focus(); qs('.sheet',b).classList.remove('nudge'); void b.offsetWidth; qs('.sheet',b).classList.add('nudge'); toast('제목을 먼저 적어 주세요'); return false; }
      const pinOn=qs('#nPin',b).getAttribute('aria-pressed')==='true';
      if(ex){ try{ await api('/notices/'+ex.id,{title:t,body:bd,pin:pinOn},'PATCH'); }catch(_){ return false; }
        Object.assign(ex,{title:t,body:bd,pin:pinOn}); RENDER[viewNow()]?.(); toast('공지를 고쳤습니다'); return; }
      const n={title:t,body:bd,by:USER.name,at:nowLocal(),pin:pinOn};
      try{ const r=await api('/notices',n); n.id=r.id; }catch(_){ return false; }
      notices.unshift(n); readSet.add(n.id); store.set('read',[...readSet]); RENDER[viewNow()]?.(); toast(n.pin?'공지를 맨 위에 올렸습니다':'공지를 올렸습니다'); }}]});
  const b=qs('#modal .box'), bd=qs('#nB',b), cnt=qs('#nCnt',b), pin=qs('#nPin',b);
  if(ex){ qs('#nT',b).value=ex.title; bd.value=ex.body; pin.setAttribute('aria-pressed',ex.pin?'true':'false'); }
  const count=()=>{ const n=bd.value.trim().length; cnt.textContent=n?`${n.toLocaleString()}자`:''; }; bd.oninput=count; count();
  pin.onclick=()=>pin.setAttribute('aria-pressed',pin.getAttribute('aria-pressed')==='true'?'false':'true');
  qs('#nT',b).onkeydown=e=>{ if(e.key==='Enter'&&!e.isComposing){ e.preventDefault(); bd.focus(); } };
  b.onkeydown=e=>{ if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){ e.preventDefault(); qs('.foot2 .solid',b).click(); } };
}
$$('nWrite').onclick=()=>noteModal(null);

/* 캘린더 */
let calM=new Date(today().getFullYear(),today().getMonth(),1), calSel=null;
function drawCal(){
  $$('calTitle').textContent=`${calM.getFullYear()}년 ${calM.getMonth()+1}월`;
  const start=new Date(calM); start.setDate(1-calM.getDay()); const cells=[];
  DAY.forEach(d=>cells.push(`<div class="dh">${d}</div>`));
  for(let i=0;i<42;i++){ const d=new Date(start); d.setDate(start.getDate()+i); const k=iso(d); const evs=allEvents().filter(e=>e.date===k).sort((a,b)=>a.time.localeCompare(b.time));
    if(i>=35&&d.getMonth()!==calM.getMonth()) break;
    cells.push(`<button type="button" class="d ${d.getMonth()!==calM.getMonth()?'out':''} ${k===todayISO?'today':''} ${k===calSel?'sel':''}" data-d="${k}"><span class="n">${d.getDate()}</span>${evs.map(e=>`<span class="e ty-${e.type}">${E(e.title)}</span>`).join('')}</button>`); }
  $$('cal').innerHTML=cells.join('');
  qsa('#cal .d').forEach(b=>b.onclick=()=>{ calSel=calSel===b.dataset.d?null:b.dataset.d; drawCal(); });
  $$('calLegend').innerHTML=Object.entries(TYPE).map(([k,v])=>`<span class="ty ty-${k}"><i></i>${v}</span>`).join('');
  const ym=iso(calM).slice(0,7); const list=allEvents().filter(e=>calSel?e.date===calSel:e.date.startsWith(ym)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  $$('calDayT').textContent=calSel?fmtD(calSel):'이번 달 일정';
  $$('calList').innerHTML=list.map(e=>ADMIN&&e.id&&e.type!=='team'?evRow(e).replace(/<\/div>$/,`<span class="ev-acts"><button type="button" class="ev-del" data-edit="${e.id}" aria-label="${E(e.title)} 고치기" title="고치기"><i class="ic i-edit"></i></button><button type="button" class="ev-del" data-del="${e.id}" aria-label="${E(e.title)} 지우기" title="지우기"><i class="ic i-x"></i></button></span></div>`).replace('class="ev ','class="ev has-del '):evRow(e)).join('')||'<p class="empty">일정이 없습니다</p>';
  qsa('#calList [data-del]').forEach(x=>x.onclick=()=>delEvent(+x.dataset.del));
  qsa('#calList [data-edit]').forEach(x=>x.onclick=()=>addEvent(DATA.events.find(e=>e.id===+x.dataset.edit)));
}
$$('calPrev').onclick=()=>{ calM.setMonth(calM.getMonth()-1); calSel=null; drawCal(); relayout(); };
$$('calNext').onclick=()=>{ calM.setMonth(calM.getMonth()+1); calSel=null; drawCal(); relayout(); };
$$('calToday').onclick=()=>{ calM=new Date(today().getFullYear(),today().getMonth(),1); calSel=todayISO; drawCal(); relayout(); };
/* 일정 추가: 왼쪽은 달력 한 장(날짜, 종류 색이 바로 바뀜), 오른쪽은 입력 */
const EV_KINDS=[['meet','정기 모임'],['study','스터디'],['due','마감'],['contest','대회'],['event','행사']], EV_PUB=['due','event'];
const WDAY=['일요일','월요일','화요일','수요일','목요일','금요일','토요일'];
function addEvent(ex){ ex=ex&&ex.id?ex:null; const d0=ex?ex.date:calSel||(calM.getMonth()===today().getMonth()?todayISO:iso(calM));
  openModal({title:ex?'일정 고치기':'일정 추가',cls:'m-ev',meta:ex?'고친 내용은 부원 캘린더에 바로 보입니다':'부원 캘린더에 바로 보입니다',
    body:`<div class="evx"><div class="leaf ty-meet" id="eLeaf" aria-hidden="true"><span class="lf-m"></span><b class="lf-d"></b><span class="lf-w"></span><span class="lf-t"></span></div>
      <div class="evx-f"><input class="sheet-t" id="eT" placeholder="일정 이름" maxlength="100" autocomplete="off" aria-label="일정 이름">
        <div class="kinds" role="radiogroup" aria-label="종류">${EV_KINDS.map(([k,v],i)=>`<label class="kind ty-${k}"><input type="radio" name="eTy" value="${k}" ${i?'':'checked'}><span><i></i>${v}</span></label>`).join('')}</div>
        <div class="evx-row"><label class="f"><span>날짜</span><input class="in" type="date" id="eD" value="${d0}" required></label><label class="f"><span>시간 <small>비우면 종일</small></span><input class="in" type="time" id="eH" step="300"></label></div>
        <label class="f"><span>장소</span><input class="in" id="eP" maxlength="100" placeholder="예: 정보실 2"></label>
        <label class="cbx" id="ePubW"><input type="checkbox" id="ePub"><span class="box"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.8"/></svg></span><span>로그인 전 모집 일정에도 보이기</span></label>
        <p class="evx-h" id="eHint"></p></div></div>`,
    actions:[{label:'취소',cls:'ghost'},{label:ex?'저장':'추가',cls:'solid',onClick:async b=>{ const v=id=>qs(id,b).value.trim();
      const ev={title:v('#eT'),date:v('#eD'),time:v('#eH'),type:qs('[name=eTy]:checked',b).value,place:v('#eP'),pub:qs('#ePub',b).checked};
      if(!ev.title){ qs('#eT',b).focus(); toast('일정 이름을 적어 주세요'); return false; }
      if(!ev.date){ qs('#eD',b).focus(); toast('날짜를 골라 주세요'); return false; }
      try{ if(ex){ const r=await api('/events/'+ex.id,ev,'PATCH'); Object.assign(ex,r.event); } else { const r=await api('/events',ev); DATA.events.push(r.event); } }catch(_){ return false; }
      calM=new Date(D(ev.date).getFullYear(),D(ev.date).getMonth(),1); calSel=ev.date; drawCal(); relayout();
      toast(ex?'일정을 고쳤습니다':`${fmtD(ev.date)} ${ev.title} 일정을 넣었습니다`); }}]});
  const b=qs('#modal .box'), leaf=qs('#eLeaf',b), pubW=qs('#ePubW',b), pub=qs('#ePub',b);
  if(ex){ qs('#eT',b).value=ex.title; qs('#eH',b).value=ex.time||''; qs('#eP',b).value=ex.place||''; const r=qs(`[name=eTy][value="${ex.type}"]`,b); if(r) r.checked=true; pub.checked=!!ex.pub; }
  const sync=(pop)=>{ const ty=qs('[name=eTy]:checked',b).value, ds=qs('#eD',b).value, tm=qs('#eH',b).value;
    leaf.className='leaf ty-'+ty+(pop?' pop':'');
    if(ds){ const d=D(ds); qs('.lf-m',leaf).textContent=`${d.getMonth()+1}월`; qs('.lf-d',leaf).textContent=d.getDate(); qs('.lf-w',leaf).textContent=WDAY[d.getDay()]; }
    else { qs('.lf-m',leaf).textContent=''; qs('.lf-d',leaf).textContent='?'; qs('.lf-w',leaf).textContent='날짜를 고르세요'; }
    qs('.lf-t',leaf).textContent=tm?(+tm.slice(0,2)<12?'오전 ':'오후 ')+((+tm.slice(0,2)+11)%12+1)+':'+tm.slice(3):'종일';
    const canPub=EV_PUB.includes(ty); pubW.classList.toggle('off',!canPub); pub.disabled=!canPub; if(!canPub) pub.checked=false;
    const same=ds?allEvents().filter(e=>e.date===ds):[];
    qs('#eHint',b).innerHTML=!canPub?'정기 모임, 스터디, 대회는 부원에게만 보입니다':same.length?`이날 이미 <b>${E(same[0].title)}</b>${same.length>1?` 외 ${same.length-1}개`:''} 일정이 있습니다`:'';
  };
  qsa('[name=eTy]',b).forEach(r=>r.onchange=()=>sync(true)); qs('#eD',b).oninput=()=>sync(true); qs('#eH',b).oninput=()=>sync(false);
  leaf.addEventListener('animationend',()=>leaf.classList.remove('pop')); sync(false);
}
function delEvent(id){ const e=DATA.events.find(x=>x.id===id); if(!e) return;
  confirmModal({title:'이 일정을 지우시겠습니까?',meta:`${fmtD(e.date)} ${e.time||'종일'}, ${e.title}`,body:'부원 캘린더에서 바로 사라집니다. 출석 기록이 있는 정기 모임은 지울 수 없습니다.',ok:'지우기',danger:true,
    onOk:async()=>{ await api('/events/'+id,null,'DELETE'); DATA.events=DATA.events.filter(x=>x.id!==id); drawCal(); relayout(); toast('일정을 지웠습니다'); }}); }
$$('calAdd').onclick=()=>addEvent(null);
$$('calIcs').onclick=()=>{ const ym=iso(calM).slice(0,7); const ev=allEvents().filter(e=>e.date.startsWith(ym));
  const st=e=>e.date.replace(/-/g,'')+'T'+(e.time||'09:00').replace(':','')+'00';
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BADA//inside//KO',...ev.flatMap((e,i)=>['BEGIN:VEVENT',`UID:bada-${e.date}-${i}@bada`,`DTSTART;TZID=Asia/Seoul:${st(e)}`,`SUMMARY:${e.title}`,e.place?`LOCATION:${e.place}`:'','END:VEVENT'].filter(Boolean)),'END:VCALENDAR'].join('\r\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([ics],{type:'text/calendar'})); a.download=`bada-${ym}.ics`; a.click(); toast(`${ev.length}개 일정을 내려받았습니다`); };

/* 과제, 스터디 */
function drawTracks(){ $$('tprog').innerHTML=Object.entries(DATA.tracks).map(([k,t])=>`<div class="tk ${k===USER.track?'me':''}"><h3 class="h4">${k}<span>${t.now}/${t.weeks}주</span></h3><div class="wk">${Array.from({length:t.weeks},(_,i)=>`<i class="${i+1<t.now?'p':i+1===t.now?'c':''}" title="${i+1}주차"></i>`).join('')}</div></div>`).join('')||'<p class="empty">등록된 트랙 진도가 없습니다</p>'; }
const subsOf=id=>(DATA.submissions||[]).filter(x=>x.aid===id);
function drawAsg(){ const f=qs('#aFilter .on').dataset.f; const l=asg.filter(a=>f==='all'||a.track===USER.track).sort((a,b)=>b.due.localeCompare(a.due));
  $$('aTable').innerHTML=`<tr><th>트랙</th><th>주차</th><th>과제</th><th>마감</th><th>상태</th><th></th></tr>`+(l.map(a=>`<tr><td class="m">${E(a.track)}</td><td class="m">${a.week}주</td><td>${E(a.title)}</td><td class="m">${fmtD(a.due)}, ${dday(a.due)}</td><td><span class="tag ${ST_A[a.status][1]}">${ST_A[a.status][0]}</span></td>
    <td style="text-align:right;white-space:nowrap">${a.feedback?`<button class="btn xs ghost" data-fb="${a.id}">피드백</button>`:''}<button class="btn xs line" data-sub="${a.id}">${a.url?'다시 제출':'제출'}</button>${ADMIN?`<button class="btn xs ghost" data-subs="${a.id}">제출물 ${subsOf(a.id).length}${subsOf(a.id).some(x=>x.status==='review')?' <i class="ic i-dot"></i>':''}</button><button class="btn xs ghost" data-aed="${a.id}">편집</button>`:''}</td></tr>`).join('')||`<tr><td class="empty" colspan="6">${ADMIN?'등록된 과제가 없습니다. 위의 \'과제 추가\'로 만들어 보세요':'등록된 과제가 없습니다'}</td></tr>`);
  qsa('[data-sub]').forEach(b=>b.onclick=()=>submitAsg(b.dataset.sub));
  qsa('[data-subs]').forEach(b=>b.onclick=()=>viewSubs(asg.find(x=>x.id===b.dataset.subs)));
  qsa('[data-aed]').forEach(b=>b.onclick=()=>editAsg(asg.find(x=>x.id===b.dataset.aed)));
  drawReviews(); qsa('[data-fb]').forEach(b=>b.onclick=()=>{ const a=asg.find(x=>x.id===b.dataset.fb); openModal({title:a.title,meta:`${a.track} ${a.week}주차 리뷰어 피드백`,body:`<p>${E(a.feedback)}</p>`}); }); }
function submitAsg(id){ const a=asg.find(x=>x.id===id);
  formModal({title:a.title,meta:`${a.track} ${a.week}주차, 마감 ${fmtD(a.due)}, ${dday(a.due)}`,submit:a.url?'다시 제출':'제출',
    fields:[{k:'url',label:'GitHub 저장소나 PR 링크',type:'url',value:a.url||'',placeholder:'https://github.com/...',max:500,required:true,check:v=>/^https?:\/\/\S+\.\S+/.test(v)?null:'http 로 시작하는 링크를 넣어 주세요'},
      {k:'memo',label:'리뷰어에게 한마디',type:'textarea',placeholder:'막혔던 부분, 봐 주셨으면 하는 부분',max:2000}],
    onSubmit:async v=>{ await api('/assignments/'+encodeURIComponent(id),v); a.url=v.url; a.status='review'; drawAsg(); toast('제출했습니다. 리뷰어에게 알림이 갔습니다'); }}); }
/* 운영진: 과제 만들기, 고치기, 지우기 */
function editAsg(a){ const nu=!a; const T=(DATA.trackList||[]).map(t=>t.name);
  formModal({title:nu?'과제 추가':'과제 편집',meta:nu?'그 트랙 부원의 과제 표에 바로 보입니다':`${a.track} ${a.week}주차`,submit:nu?'추가':'저장',
    fields:[{k:'title',label:'과제',value:a?.title||'',max:200,required:true,placeholder:'예) Express 로 TODO API 만들기'},
      {k:'track',label:'트랙',type:'select',value:a?.track||USER.track||T[0]||'',options:T.map(t=>[t,t]),half:true,required:true},
      {k:'week',label:'주차',type:'number',value:a?.week??((DATA.tracks[a?.track||USER.track]||{}).now||1),half:true,required:true,check:v=>Number.isInteger(v)&&v>=1&&v<=52?null:'1~52 사이로 적어 주세요'},
      {k:'due',label:'마감일',type:'date',value:a?.due||iso(new Date(today().getTime()+7*864e5)),required:true,need:'마감일을 골라 주세요'}],
    danger:nu?null:{label:'과제 지우기',onClick:()=>delAsg(a)},
    onSubmit:async v=>{ if(nu){ const r=await api('/admin/assignments',v); asg.push({...r.assignment,status:'todo'}); }
      else { const r=await api('/admin/assignments/'+encodeURIComponent(a.id),v,'PATCH'); Object.assign(a,r.assignment); }
      drawAsg(); relayout(); toast(nu?'과제를 추가했습니다':'저장했습니다'); }}); }
function delAsg(a){ const n=subsOf(a.id).length;
  confirmModal({title:`'${a.title}' 과제를 지우시겠습니까?`,meta:`${a.track} ${a.week}주차`,body:n?`제출물 ${n}개와 리뷰 기록도 함께 지워지고 되돌릴 수 없습니다.`:'부원 과제 표에서 바로 사라집니다.',ok:'지우기',danger:true,
    onOk:async()=>{ await api('/admin/assignments/'+encodeURIComponent(a.id)+(n?'?force=1':''),null,'DELETE'); asg=asg.filter(x=>x!==a); DATA.submissions=(DATA.submissions||[]).filter(x=>x.aid!==a.id); drawAsg(); relayout(); toast('과제를 지웠습니다'); }}); }
/* 운영진: 제출물 보고 통과시키거나 피드백 */
function viewSubs(a){ const L=subsOf(a.id);
  openModal({title:a.title,meta:`${a.track} ${a.week}주차, 제출 ${L.length}명, 리뷰 대기 ${L.filter(x=>x.status==='review').length}명`,cls:'m-wide',
    body:L.length?`<div class="rows subl">${L.map((x,i)=>`<div class="subr"><div><h3 class="h4">${E(x.name)} <span class="tag ${x.status==='done'?'ok':'info'}">${x.status==='done'?'통과':'리뷰 대기'}</span></h3><p class="meta">${fmtDT(x.at)}${x.at.slice(0,10)>a.due?', 마감 뒤 제출':''}</p>${safeUrl(x.url)?`<a href="${E(x.url)}" target="_blank" rel="noopener noreferrer" class="lnk">${E(x.url)}</a>`:E(x.url)}${x.memo?`<p>${E(x.memo)}</p>`:''}${x.feedback?`<p class="fb">피드백: ${E(x.feedback)}</p>`:''}</div><button type="button" class="btn xs line" data-rv="${i}">리뷰</button></div>`).join('')}</div>`:'<p class="empty">아직 제출한 사람이 없습니다</p>'});
  qsa('#modal [data-rv]').forEach(b=>b.onclick=()=>{ const x=L[+b.dataset.rv]; setTimeout(()=>reviewSub(a,x),250); closeModal(); }); }
function reviewSub(a,x){ formModal({title:`${x.name}: ${a.title}`,meta:'피드백은 부원의 과제 표에 보입니다',submit:'저장',
  fields:[{k:'status',label:'상태',type:'select',value:x.status,options:[['review','리뷰 대기'],['done','통과']],required:true},
    {k:'feedback',label:'피드백',type:'textarea',rows:5,value:x.feedback,max:2000,placeholder:'잘한 점, 고칠 점'}],
  onSubmit:async v=>{ await api(`/admin/submissions/${encodeURIComponent(a.id)}/${encodeURIComponent(x.uid)}`,v,'PATCH'); Object.assign(x,v);
    if(x.uid===USER.id){ a.status=v.status==='done'?'done':a.status; a.feedback=v.feedback; } drawAsg(); toast(v.status==='done'?`${x.name} 님 과제를 통과시켰습니다`:'피드백을 저장했습니다'); }}); }
/* 운영진: 코드 리뷰 요청 목록 */
function drawReviews(){ const el=$$('revList'); if(!ADMIN) return; const L=DATA.reviewRequests||[], open=L.filter(r=>!r.done);
  $$('revSum').textContent=`코드 리뷰 요청 ${open.length}건 대기`;
  el.innerHTML=L.map(r=>`<div class="subr ${r.done?'done':''}"><div><h3 class="h4">${E(r.name)} <span class="meta">리뷰어 ${E(r.reviewer||'아무나')}, ${fmtDT(r.at)}</span></h3>${safeUrl(r.url)?`<a href="${E(r.url)}" target="_blank" rel="noopener noreferrer" class="lnk">${E(r.url)}</a>`:E(r.url)}${r.memo?`<p>${E(r.memo)}</p>`:''}</div><button type="button" class="btn xs ${r.done?'ghost':'line'}" data-rdone="${r.id}">${r.done?'다시 열기':'리뷰 끝'}</button></div>`).join('')||'<p class="empty">들어온 리뷰 요청이 없습니다</p>';
  qsa('[data-rdone]',el).forEach(b=>b.onclick=async()=>{ const r=L.find(x=>x.id===+b.dataset.rdone); b.disabled=true;
    try{ await api('/admin/reviews/'+r.id,{done:!r.done},'PATCH'); }catch(_){ b.disabled=false; return; } r.done=!r.done; drawReviews(); toast(r.done?'리뷰를 끝냈습니다':'다시 열었습니다'); }); }
$$('asgAdd').onclick=()=>editAsg(null);
qsa('#aFilter button').forEach(b=>b.onclick=()=>{ qsa('#aFilter button').forEach(x=>x.classList.toggle('on',x===b)); drawAsg(); relayout(); });
$$('reviewReq').onclick=()=>formModal({title:'코드 리뷰 요청',meta:'트랙장이나 선배에게 리뷰를 부탁합니다',submit:'요청 보내기',
  fields:[{k:'url',label:'링크',hint:'PR, 커밋, 파일',type:'url',placeholder:'https://github.com/...',max:500,required:true,check:v=>/^https?:\/\/\S+\.\S+/.test(v)?null:'http 로 시작하는 링크를 넣어 주세요'},
    {k:'reviewer',label:'리뷰어',type:'select',value:'아무나',options:[...DATA.members.filter(m=>m.role!=='부원'&&m.name!==USER.name).map(m=>[m.name,`${m.name} (${m.track||'트랙 없음'}, ${m.role})`]),['아무나','아무나']]},
    {k:'memo',label:'검토받고 싶은 부분',type:'textarea',max:2000}],
  onSubmit:async v=>{ await api('/reviews',v); toast('리뷰 요청을 보냈습니다. 운영진 과제 화면에 올라갑니다'); }});

/* 프로젝트 보드 */
let teamId=store.get('team',null);
const curTeam=()=>{ const l=myTeams(); return l.find(t=>t.id===teamId)||l.find(isMine)||l[0]||null; };
const COLS=[['todo','할 일'],['doing','진행 중'],['done','완료']];
/* 팀 저장: 서버가 받아 준 뒤에만 성공 문구를 띄우고, 실패하면 서버에 있는 팀으로 되돌림 (문서가 너무 큰 경우만 화면 내용을 지킴) */
async function saveTeams(tm,okMsg){ tm=tm||curTeam(); if(!tm) return false;
  try{ await api('/teams/'+encodeURIComponent(tm.id),tm,'PUT'); if(okMsg) toast(okMsg); return true; }
  catch(e){ if(e.status!==413) await revertTeam(tm,e); return false; } }
async function revertTeam(tm,e){ let fresh=null;
  try{ fresh=(await api('/teams/'+encodeURIComponent(tm.id))).team; }catch(x){ if(x.status!==404) return; }
  const i=teams.indexOf(tm); if(i<0) return;
  if(fresh) teams[i]=fresh; else teams.splice(i,1);
  toast(`${e&&e.srv?e.message+' ':''}화면을 서버에 저장된 내용으로 되돌렸습니다`,'err'); RENDER[viewNow()]?.(); relayout(); }
function drawBoard(){ const tm=curTeam(); if(!tm) return;
  $$('kanban').innerHTML=COLS.map(([k,l])=>{ const cs=tm.cards.filter(c=>c.col===k); return `<div class="col" data-col="${k}"><h3><span>${l}</span><span>${cs.length}</span></h3><div class="list">${cs.map(c=>`<div class="kc ${c.who===USER.name?'mine':''}" draggable="true" data-id="${c.id}">${E(c.title)}<div class="meta"><span>${E(c.who)}</span><span>#${c.id}</span></div></div>`).join('')}</div></div>`; }).join('');
  /* 포인터 드래그 (마우스, 터치 공통). 움직이지 않고 떼면 카드 메뉴 */
  qsa('.kc').forEach(el=>{ el.removeAttribute('draggable');
    el.addEventListener('pointerdown',e=>{ if(e.button!==0) return; const c=tm.cards.find(x=>x.id===+el.dataset.id); const sx=e.clientX, sy=e.clientY; let ghost=null, over=null;
      const move=ev=>{ if(!ghost&&Math.hypot(ev.clientX-sx,ev.clientY-sy)<7) return; ev.preventDefault();
        if(!ghost){ const r=el.getBoundingClientRect(); ghost=el.cloneNode(true); Object.assign(ghost.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',zIndex:70,pointerEvents:'none',boxShadow:'0 12px 30px -10px rgba(20,30,30,.4)',transform:'rotate(1.5deg)'}); ghost.dx=sx-r.left; ghost.dy=sy-r.top; document.body.appendChild(ghost); el.classList.add('drag'); }
        ghost.style.left=(ev.clientX-ghost.dx)+'px'; ghost.style.top=(ev.clientY-ghost.dy)+'px';
        const col=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.col'); if(col!==over){ over?.classList.remove('over'); over=col; over?.classList.add('over'); } };
      const up=()=>{ removeEventListener('pointermove',move); removeEventListener('pointerup',up); removeEventListener('pointercancel',up);
        if(!ghost){ openCard(tm,c); return; } ghost.remove(); el.classList.remove('drag'); over?.classList.remove('over');
        if(over&&over.dataset.col!==c.col){ c.col=over.dataset.col; drawBoard(); saveTeams(tm,c.col==='done'?'완료!':null); } };
      addEventListener('pointermove',move,{passive:false}); addEventListener('pointerup',up); addEventListener('pointercancel',up); }); }); }
function openCard(tm,c){ openModal({title:c.title,meta:`${tm.name} #${c.id}, 담당 ${c.who}`,body:'<p>상태를 바꾸거나 지울 수 있습니다.</p>',
  actions:[{label:'삭제',cls:'ghost danger',onClick:()=>{ tm.cards=tm.cards.filter(x=>x!==c); drawBoard(); saveTeams(tm,'카드를 지웠습니다'); }},...COLS.filter(([k])=>k!==c.col).map(([k,l])=>({label:{todo:'할 일로',doing:'진행 중으로',done:'완료로'}[k],cls:'line',onClick:()=>{ c.col=k; drawBoard(); saveTeams(tm); }}))]}); }
$$('addCard').onclick=()=>{ const tm=curTeam(); if(!tm) return;
  formModal({title:'할 일 추가',meta:tm.name,submit:'추가',
    fields:[{k:'title',label:'할 일',max:200,required:true,need:'할 일을 적어 주세요'},
      {k:'who',label:'담당',type:'select',value:USER.name,options:tm.members.map(n=>[n,n])}],
    onSubmit:async v=>{ tm.cards.push({id:Math.max(0,...tm.cards.map(c=>c.id))+1,col:'todo',title:v.title,who:v.who||USER.name}); drawBoard(); relayout(); await saveTeams(tm,'할 일을 추가했습니다'); }}); };

/* 운영진 */
const AS={new:['새 지원','info'],review:['검토 중','warn'],interview:['면접','info'],pass:['합격','ok'],fail:['불합격','mute']};
let admT='apps';
qsa('#admTab button').forEach(b=>b.onclick=()=>{ admT=b.dataset.t; qsa('#admTab button').forEach(x=>x.classList.toggle('on',x===b)); drawAdmin(); relayout(); });
qsa('#appFilter button').forEach(b=>b.onclick=()=>{ qsa('#appFilter button').forEach(x=>x.classList.toggle('on',x===b)); drawApps(); relayout(); });
function drawAdmin(){ qsa('.adm').forEach(a=>a.hidden=a.dataset.t!==admT); qsa('#admTab button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.t===admT));
  const nq=(DATA.qna||[]).filter(q=>!q.a).length; const qb=qs('#admTab [data-t=qna]'); if(qb) qb.textContent=nq?`Q&A (${nq})`:'Q&A';
  ({apps:drawApps,members:drawMembers,tracks:drawTrk,code:drawCode,qna:drawQna,activity:drawActivity})[admT]?.(); }
/* 운영진: Q&A. 답을 달면 지원자, 학생 화면에 보입니다 */
function drawQna(){ const L=DATA.qna||(DATA.qna=[]), wait=L.filter(q=>!q.a);
  $$('qnaSumA').textContent=`질문 ${L.length}개, 답변 대기 ${wait.length}개`;
  $$('qnaAdm').innerHTML=L.map(q=>`<div class="qar ${q.a?'':'wait'}" data-id="${q.id}"><div><h3 class="h4">${E(q.q)}</h3><p class="meta">${E(q.who)}${q.role?` (${{applicant:'지원자',student:'학생',teacher:'선생님'}[q.role]||''})`:''}, ${fmtDT(q.at)}</p>${q.a?`<p class="ans">${E(q.a)}</p>`:'<p class="meta">답변 대기</p>'}</div><span class="acts2"><button type="button" class="btn xs ${q.a?'line':'solid'}" data-qa>${q.a?'답변 고치기':'답변'}</button><button type="button" class="btn xs ghost danger" data-qx>지우기</button></span></div>`).join('')||'<p class="empty">들어온 질문이 없습니다</p>';
  qsa('#qnaAdm .qar').forEach(r=>{ const q=L.find(x=>x.id===+r.dataset.id);
    qs('[data-qa]',r).onclick=()=>formModal({title:'답변',meta:q.q.slice(0,80),submit:q.a?'저장':'답변 올리기',
      fields:[{k:'a',label:'답변',hint:q.a?'비우고 저장하면 답변을 내립니다':'질문한 사람과 다른 지원자, 학생 모두에게 보입니다',type:'textarea',rows:6,value:q.a,max:2000}],
      onSubmit:async v=>{ await api('/admin/qna/'+q.id,v,'PATCH'); q.a=v.a; drawAdmin(); toast(v.a?'답변을 올렸습니다':'답변을 내렸습니다'); }});
    qs('[data-qx]',r).onclick=()=>confirmModal({title:'이 질문을 지우시겠습니까?',meta:q.q.slice(0,80),body:'질문과 답변이 모두 사라지고 되돌릴 수 없습니다.',ok:'지우기',danger:true,
      onOk:async()=>{ await api('/admin/qna/'+q.id,null,'DELETE'); DATA.qna=L.filter(x=>x!==q); drawAdmin(); toast('질문을 지웠습니다'); }}); }); }
/* 운영진: 활동 기록. 선생님 '활동 보고' 화면에 그대로 보입니다 */
function drawActivity(){ const L=DATA.activity||(DATA.activity=[]);
  $$('actSum').textContent=`활동 기록 ${L.length}개`;
  $$('actTable').innerHTML=`<tr><th>날짜</th><th>활동</th><th>내용</th><th></th></tr>`+(L.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(a=>`<tr data-id="${a.id}"><td class="m">${fmtD(a.date)}</td><td>${E(a.title)}</td><td class="clip">${E(a.desc)||'<span class="meta">-</span>'}</td><td style="text-align:right"><button type="button" class="btn xs ghost" data-aed>편집</button></td></tr>`).join('')||'<tr><td class="empty" colspan="4">아직 기록이 없습니다. 대회, 행사, 발표처럼 선생님께 보여 드릴 활동을 남겨 두세요</td></tr>');
  qsa('#actTable tr[data-id]').forEach(tr=>qs('[data-aed]',tr).onclick=()=>editActivity(L.find(x=>x.id===+tr.dataset.id))); }
function editActivity(a){ const nu=!a;
  formModal({title:nu?'활동 기록 추가':'활동 기록 편집',meta:'선생님 활동 보고 화면과 CSV에 그대로 보입니다',submit:nu?'추가':'저장',
    fields:[{k:'date',label:'날짜',type:'date',value:a?.date||todayISO,half:true,required:true,need:'날짜를 골라 주세요'},
      {k:'title',label:'활동',value:a?.title||'',max:200,half:true,required:true,placeholder:'예) 교내 해커톤'},
      {k:'desc',label:'내용',type:'textarea',rows:4,value:a?.desc||'',max:2000,placeholder:'누가, 무엇을, 결과'}],
    danger:nu?null:{label:'기록 지우기',onClick:()=>confirmModal({title:'이 기록을 지우시겠습니까?',meta:`${fmtD(a.date)}, ${a.title}`,ok:'지우기',danger:true,
      onOk:async()=>{ await api('/admin/activity/'+a.id,null,'DELETE'); DATA.activity=DATA.activity.filter(x=>x!==a); drawActivity(); toast('기록을 지웠습니다'); }})},
    onSubmit:async v=>{ if(nu){ const r=await api('/admin/activity',v); DATA.activity.push(r.item); } else { const r=await api('/admin/activity/'+a.id,v,'PATCH'); Object.assign(a,r.item); }
      drawActivity(); relayout(); toast(nu?'기록을 남겼습니다':'저장했습니다'); }}); }
$$('actAdd').onclick=()=>editActivity(null);
/* 지원서 저장: prev(바꾸기 전 값)를 주면 실패할 때 그 값으로 되돌림 */
async function saveApps(a,prev,okMsg){ try{ await api('/applicants/'+a.id,{status:a.status,score:a.score,memo:a.memo,interviewAt:a.iv||null,ivReq:a.ivReq||null,interviewPlace:DATA.interviewPlace},'PATCH'); if(okMsg) toast(okMsg); return true; }
  catch(_){ if(prev){ Object.assign(a,prev); drawApps(); } return false; } }
const snap=a=>({status:a.status,score:a.score,memo:a.memo,iv:a.iv,ivReq:a.ivReq});
function drawApps(){ const f=qs('#appFilter .on').dataset.f; const l=apps.filter(a=>f==='all'||(f==='done'?['pass','fail'].includes(a.status):a.status===f));
  const cnt=k=>apps.filter(a=>a.status===k).length;
  const noIv=apps.filter(a=>a.status==='interview'&&!a.iv).length, rq=apps.filter(a=>a.status==='interview'&&a.ivReq).length;
  const unrel=apps.filter(a=>['pass','fail'].includes(a.status)&&!a.released);
  $$('appSum').innerHTML=`지원 ${apps.length}, 새 지원 ${cnt('new')}, 면접 ${cnt('interview')}${noIv?` <b style="color:var(--warn-ink);font-weight:500">(시간 미정 ${noIv})</b>`:''}${rq?`, <b style="color:var(--danger-ink);font-weight:500">조정 요청 ${rq}</b>`:''}, 합격 ${cnt('pass')}${unrel.length?`, <b style="color:var(--sea-ink);font-weight:500">발표 전 ${unrel.length}</b>`:''} &nbsp;<button type="button" id="ivAuto">면접 시간 일괄 배정</button>${unrel.length?` &nbsp;<button type="button" id="relRes">결과 발표</button>`:''}`;
  $$('ivAuto').onclick=autoIv; if(unrel.length) $$('relRes').onclick=releaseResults;
  $$('appTable').innerHTML=`<tr><th>번호</th><th>이름</th><th>학년</th><th>트랙</th><th>제출</th><th>점수</th><th>상태</th><th>면접</th><th></th></tr>`+(l.map(a=>`<tr data-id="${a.id}"><td class="m">${a.id}</td><td>${E(a.name)}</td><td class="m">${E(a.grade)}</td><td class="m">${a.track}</td><td class="m">${fmtD(a.at)}</td>
    <td><span class="score">${[1,2,3,4,5].map(n=>`<button type="button" class="${a.score>=n?'on':''}" data-s="${n}" aria-label="${E(a.name)} ${n}점" aria-pressed="${a.score===n}">${n}</button>`).join('')}</span></td>
    <td><select class="in" data-st aria-label="${E(a.name)} 상태">${Object.entries(AS).map(([k,v])=>`<option value="${k}" ${a.status===k?'selected':''}>${v[0]}</option>`).join('')}</select>${['pass','fail'].includes(a.status)&&!a.released?'<span class="meta" style="display:block;margin-top:3px">발표 전</span>':''}</td>
    <td>${a.status==='interview'?`<input class="in ivin" type="datetime-local" data-iv aria-label="${E(a.name)} 면접 시간" value="${a.iv||''}" step="300">${a.ivReq?`<button class="btn xs ghost ivreq" data-ivreq title="${E(a.ivReq)}">조정 요청 <i class="ic i-dot"></i></button>`:''}`:a.iv&&['pass','fail'].includes(a.status)?`<span class="m" style="font-family:var(--mono);font-size:12px;color:var(--ink3)">${fmtDT(a.iv)}</span>`:'<span class="meta">미정</span>'}</td>
    <td style="text-align:right;white-space:nowrap"><button class="btn xs line" data-view>지원서</button> <button class="btn xs ghost" data-memo>${a.memo?'메모 <i class="ic i-edit"></i>':'메모'}</button></td></tr>`).join('')||`<tr><td class="empty" colspan="9">${apps.length?'해당하는 지원서가 없습니다':'아직 들어온 지원서가 없습니다'}</td></tr>`);
  qsa('#appTable tr[data-id]').forEach(tr=>{ const a=apps.find(x=>x.id===tr.dataset.id);
    qsa('[data-s]',tr).forEach(b=>b.onclick=()=>{ const p=snap(a); a.score=+b.dataset.s; drawApps(); saveApps(a,p); });
    qs('[data-st]',tr).onchange=e=>{ const v=e.target.value, done=k=>['pass','fail'].includes(k);
      const apply=()=>{ const p=snap(a); a.status=v; drawApps(); saveApps(a,p,`${a.name}: ${AS[v][0]}`+(done(v)&&!a.released?' (결과 발표 전까지 지원자에게 보이지 않습니다)':'')); };
      if(a.released&&(done(v)||done(a.status))){ e.target.value=a.status;
        confirmModal({title:`${a.name} 님의 결과를 바꾸시겠습니까?`,meta:`${AS[a.status][0]} → ${AS[v][0]}`,body:'이미 결과가 발표된 지원자입니다. 바꾸면 지원자 화면에 바로 보입니다.',ok:'바꾸기',danger:true,onOk:async()=>{ apply(); }}); return; }
      apply(); };
    const ivIn=qs('[data-iv]',tr); if(ivIn) ivIn.onchange=()=>{ const p=snap(a); a.iv=ivIn.value||null; const dup=apps.find(x=>x!==a&&x.iv&&a.iv&&x.iv===a.iv);
      saveApps(a,p,dup?`저장했지만 ${dup.name} 님과 같은 시간입니다`:a.iv?`${a.name} 면접을 ${fmtDT(a.iv)}로 정했습니다 (지원자 화면에 바로 보입니다)`:'면접 시간을 비웠습니다'); };
    const rq=qs('[data-ivreq]',tr); if(rq) rq.onclick=()=>openModal({title:`${a.name}: 시간 조정 요청`,meta:a.iv?`지금 시간 ${fmtDT(a.iv)}`:'아직 시간 미정',body:`<p>${E(a.ivReq)}</p>`,
      actions:[{label:'닫기',cls:'ghost'},{label:'확인 처리',cls:'solid',onClick:async()=>{ const p=snap(a); a.ivReq=null; if(!(await saveApps(a,p,'요청을 확인 처리했습니다'))) return false; drawApps(); }}]});
    qs('[data-view]',tr).onclick=()=>viewApp(a);
    qs('[data-memo]',tr).onclick=()=>formModal({title:`${a.name} (${a.id})`,meta:`${a.grade}, ${a.track}, ${fmtD(a.at)} 제출`,
      fields:[{k:'memo',label:'심사 메모',hint:'운영진만 봅니다',type:'textarea',rows:5,value:a.memo,max:5000}],
      onSubmit:async v=>{ const p=snap(a); a.memo=v.memo; if(!(await saveApps(a,p,'메모를 저장했습니다'))) return false; drawApps(); }}); }); }
/* 지원서 전체 보기 (자기소개, 만든 것, 연락처) + 부원으로 등록 */
const isMem=r=>r==='member'||r==='admin';
const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:'';
function viewApp(a){ const row=(k,v)=>v?`<div class="kv"><span>${k}</span><div>${v}</div></div>`:'';
  const acc=a.account?(isMem(a.accountRole)?`<b>부원 계정</b> (${E(a.account)})`:`가입함 (${E(a.account)})`):'<span class="meta">아직 가입 안 함. 학번과 지원서 이메일로 가입하면 자동으로 연결됩니다</span>';
  const body=`<div class="kvs">${row('학번',E(a.sid))}${row('연락처',E(a.phone))}${row('이메일',E(a.email))}${row('계정',acc)}${row('트랙',E(a.tracks.join(', ')))}${row('수준',E(a.level))}${row('언어',E(a.langs.join(', ')))}${row('면접 가능',E(a.slots.join(', ')))}${row('링크',safeUrl(a.link)?`<a href="${E(a.link)}" target="_blank" rel="noopener noreferrer">${E(a.link)}</a>`:E(a.link))}</div>
    <h3 class="h4 apph">지원 동기</h3><p class="appt">${E(a.motive)||'<span class="meta">비어 있습니다</span>'}</p>
    <h3 class="h4 apph">만들어 본 것</h3><p class="appt">${E(a.build)||'<span class="meta">비어 있습니다</span>'}</p>`;
  const acts=[{label:'닫기',cls:'ghost'}];
  if(a.account&&!isMem(a.accountRole)) acts.push({label:'부원으로 등록',cls:'solid',onClick:()=>{ setTimeout(()=>addMember({uid:a.account,name:a.name,track:a.tracks[0]||'',appId:a.id}),250); }});
  acts.unshift({label:'지원서 삭제',cls:'ghost danger',onClick:()=>{ setTimeout(()=>delApp(a),250); }});
  acts.splice(1,0,{label:'정보 수정',cls:'line',onClick:()=>{ setTimeout(()=>editAppInfo(a),250); }});
  openModal({title:`${a.name} (${a.id})`,meta:`${a.grade}, ${fmtD(a.at)} 제출, ${AS[a.status][0]}`,body,actions:acts}); }
function releaseResults(){ const L=apps.filter(a=>['pass','fail'].includes(a.status)&&!a.released), n=k=>L.filter(a=>a.status===k).length;
  confirmModal({title:`결과 ${L.length}건을 발표하시겠습니까?`,meta:`합격 ${n('pass')}명, 불합격 ${n('fail')}명`,
    body:'발표하면 지원자 화면에 합격, 불합격이 바로 보이고 되돌릴 수 없습니다. 발표 전에 상태를 한 번 더 확인해 주세요.',ok:'발표하기',danger:true,
    onOk:async()=>{ await api('/applicants/release',{}); apps.filter(a=>['pass','fail'].includes(a.status)).forEach(a=>a.released=true); drawApps(); toast(`결과 ${L.length}건을 발표했습니다`); }}); }
function editAppInfo(a){ formModal({title:`${a.name} 기본 정보 수정`,meta:a.id,submit:'저장',
  fields:[{k:'name',label:'이름',value:a.name,required:true,max:20,half:true},{k:'sid',label:'학번',value:a.sid,required:true,max:5,half:true,check:v=>/^\d{5}$/.test(v)?'':'학번 5자리를 적어 주세요'},
    {k:'phone',label:'연락처',value:a.phone,required:true,half:true},{k:'email',label:'이메일',value:a.email,required:true,half:true}],
  onSubmit:async v=>{ await api('/applicants/'+a.id,{name:v.name,sid:v.sid,phone:v.phone,email:v.email},'PATCH'); Object.assign(a,{name:v.name,sid:v.sid,phone:v.phone,email:v.email,grade:/^\d{5}$/.test(v.sid)?`${v.sid[0]}학년 ${+v.sid.slice(1,3)}반`:a.grade}); drawApps(); toast('기본 정보를 고쳤습니다'); }}); }
function delApp(a){ confirmModal({title:`${a.name} 님의 지원서를 삭제하시겠습니까?`,meta:a.id,body:'지원 내용, 점수, 메모, 면접 시간이 모두 지워지고 되돌릴 수 없습니다. 가입한 계정은 그대로 남습니다.',ok:'삭제',danger:true,
  onOk:async()=>{ await api('/applicants/'+a.id,null,'DELETE'); apps=apps.filter(x=>x!==a); drawApps(); toast('지원서를 삭제했습니다'); }}); }
function autoIv(){ const tg=apps.filter(a=>a.status==='interview'&&!a.iv);
  if(!tg.length){ toast('시간이 비어 있는 면접 대상자가 없습니다'); return; }
  const d=new Date(); d.setDate(d.getDate()+3); const def=`${iso(d)}T16:40`;
  formModal({title:'면접 시간 일괄 배정',meta:`시간 미정 ${tg.length}명, 제출 순서대로 배정합니다. 배정 후에도 표에서 한 명씩 바꿀 수 있습니다`,submit:'배정',
    fields:[{k:'start',label:'첫 면접 시작',type:'datetime-local',value:def,required:true,need:'시작 시간을 골라 주세요'},
      {k:'gap',label:'한 사람당',hint:'분',type:'number',value:15,half:true,required:true,check:v=>v>=5&&v<=60?null:'5분에서 60분 사이로 적어 주세요'},
      {k:'place',label:'장소',value:DATA.interviewPlace||'',max:100,half:true}],
    onSubmit:async v=>{ let t=new Date(v.start); const taken=new Set(apps.filter(a=>a.iv).map(a=>a.iv));
      DATA.interviewPlace=v.place; const jobs=[];
      tg.sort((a,b)=>a.at.localeCompare(b.at)).forEach(a=>{ let k; do{ k=`${iso(t)}T${pad(t.getHours())}:${pad(t.getMinutes())}`; t=new Date(t.getTime()+v.gap*60000); }while(taken.has(k)); const p=snap(a); a.iv=k; taken.add(k); jobs.push(saveApps(a,p)); });
      drawApps(); const ok=(await Promise.all(jobs)).filter(Boolean).length;
      toast(ok===tg.length?`${tg.length}명 면접 시간을 배정했습니다`:`${ok}명은 배정했지만 ${tg.length-ok}명은 저장하지 못했습니다`,ok===tg.length?undefined:'err'); }}); }
function drawMembers(){ const m=DATA.members, ma=m.filter(x=>x.att!=null); $$('memSum').textContent=`부원 ${m.length}명`+(ma.length?`, 평균 출석 ${Math.round(ma.reduce((s,x)=>s+x.att,0)/ma.length)}%`:', 출석 기록 없음');
  $$('memTable').innerHTML=`<tr><th>이름</th><th>학번</th><th>기수</th><th>트랙</th><th>역할</th><th style="width:30%">출석률</th><th></th></tr>`+(m.map(x=>`<tr data-uid="${E(x.uid)}"><td>${E(x.name)}</td><td class="m">${E(x.uid)}</td><td class="m">${E(x.gen)}</td><td class="m">${E(x.track)}</td><td class="m">${E(x.role)}${x.level==='admin'&&x.position?' <span class="meta">(운영진)</span>':''}</td><td>${x.att==null?'<span class="meta">기록 없음</span>':`<div style="display:flex;gap:10px;align-items:center"><div class="bar" style="flex:1;--v:${x.att}%"><i ${x.att<75?'style="background:var(--coral)"':''}></i></div><span class="m" style="font-family:var(--mono);font-size:12px">${x.att}%</span></div>`}</td><td style="text-align:right"><button class="btn xs ghost" data-edit>관리</button></td></tr>`).join('')||'<tr><td class="empty" colspan="7">등록된 부원이 없습니다</td></tr>');
  qsa('#memTable tr[data-uid]').forEach(tr=>{ const x=m.find(y=>y.uid===tr.dataset.uid); qs('[data-edit]',tr).onclick=()=>editMember(x); }); }
/* 부원 추가, 수정, 내보내기 */
const TRK=()=>(DATA.trackList||[]).map(t=>t.name);
const trkSel=v=>`<select class="in" id="mT"><option value="">없음</option>${TRK().map(t=>`<option ${t===v?'selected':''}>${t}</option>`).join('')}</select>`;
const curGen=()=>{ const g=DATA.members.map(x=>parseInt(x.gen)).filter(n=>n>0); return g.length?Math.max(...g)+'기':''; };
function putMember(mem){ const i=DATA.members.findIndex(y=>y.uid===mem.uid); if(i<0) DATA.members.push(mem); else DATA.members[i]=mem; if(admT==='members') drawMembers(); }
function addMember(pre){ pre=pre||{};
  formModal({title:pre.name?`${pre.name} 부원 등록`:'부원 추가',meta:'이미 사이트에 가입한 계정(지원자, 학생)을 부원으로 올립니다',submit:'등록',
    fields:[{k:'uid',label:'학번',hint:'로그인 아이디',value:pre.uid||'',readonly:!!pre.uid,inputmode:'numeric',required:true,max:32},
      {k:'gen',label:'기수',value:pre.gen||curGen(),placeholder:'3기',half:true,max:10,check:v=>v&&!/^\d{1,2}기$/.test(v)?'"3기" 처럼 적어 주세요':null},
      {k:'track',label:'트랙',type:'select',value:pre.track||'',options:[['','없음'],...TRK().map(t=>[t,t])],half:true}],
    onSubmit:async v=>{ const r=await api('/members',{...v,appId:pre.appId}); putMember(r.member);
      const a=pre.appId&&apps.find(x=>x.id===pre.appId); if(a){ a.status='pass'; a.accountRole='member'; drawApps(); }
      toast(`${r.member.name}님을 부원으로 등록했습니다`); }}); }
function editMember(x){ const me=x.uid===(window.BADA_USER||{}).id;
  formModal({title:`${x.name} (${x.uid})`,meta:me?'내 계정이라 운영진 권한과 내보내기는 바꿀 수 없습니다':'',
    fields:[...(me?[]:[{k:'role',label:'권한',type:'select',value:x.level,options:[['member','부원'],['admin','운영진 (관리 화면 사용)']],required:true}]),
      {k:'position',label:'직책',hint:'비우면 권한 이름으로 보입니다',value:x.position||'',placeholder:'예: 부장, 트랙장',max:20},
      {k:'gen',label:'기수',value:x.gen,half:true,max:10,check:v=>v&&!/^\d{1,2}기$/.test(v)?'"3기" 처럼 적어 주세요':null},
      {k:'track',label:'트랙',type:'select',value:x.track,options:[['','없음'],...TRK().map(t=>[t,t])],half:true}],
    danger:me?null:{label:'동아리에서 내보내기',onClick:()=>kickMember(x)},
    onSubmit:async v=>{ const r=await api('/members/'+encodeURIComponent(x.uid),v,'PATCH'); putMember(r.member); toast('저장했습니다'); }}); }
function kickMember(x){ confirmModal({title:`${x.name}님을 내보내시겠습니까?`,meta:'계정은 남고 학생 계정으로 바뀝니다. 출석, 과제 기록은 지워지지 않습니다',
  body:'부원 화면에 더 이상 들어올 수 없게 됩니다. 다시 부원으로 올리려면 부원 추가에서 학번을 넣으면 됩니다.',ok:'내보내기',danger:true,
  onOk:async()=>{ await api('/members/'+encodeURIComponent(x.uid),null,'DELETE'); DATA.members=DATA.members.filter(y=>y.uid!==x.uid); drawMembers(); toast(`${x.name}님을 내보냈습니다`); }}); }
$$('memAdd').onclick=()=>addMember();

/* 트랙: 순서, 추가, 편집. 트랙 페이지와 지원서에 바로 반영 */
const trks=()=>DATA.trackList||(DATA.trackList=[]);
const wkTicks=(now,weeks)=>weeks?`<span class="wkt" aria-label="${weeks}주 중 ${now}주차">${Array.from({length:weeks},(_,i)=>`<i class="${i+1<now?'p':i+1===now?'c':''}"></i>`).join('')}</span>`:'<span class="meta">진도 없음</span>';
function syncTrackMap(){ DATA.tracks=Object.fromEntries(trks().filter(t=>t.weeks>0).map(t=>[t.name,{weeks:t.weeks,now:t.now,title:t.title}])); }
function drawTrk(){ const L=trks(), cnt=n=>DATA.members.filter(m=>m.track===n).length;
  $$('trkSum').textContent=L.length?`트랙 ${L.length}개, 지원 받는 중 ${L.filter(t=>t.recruiting).length}개`:'트랙 0개';
  $$('trkList').innerHTML=L.map((t,i)=>`<div class="trr${t.recruiting?'':' off'}" data-id="${E(t.id)}">
    <span class="trr-s">${E(t.sym)||'<span class="meta">-</span>'}</span>
    <div class="trr-m"><h3 class="h4">${E(t.title)} <code>${E(t.name)}</code>${t.recruiting?'':'<span class="trr-tag">모집 안 함</span>'}</h3><p>${E(t.summary)||'<span class="meta">한 줄 소개가 비어 있습니다</span>'}</p>
      <div class="trr-w">${wkTicks(t.now,t.weeks)}${t.weeks?`<span class="meta">${t.now}/${t.weeks}주</span>`:''}<span class="meta">부원 ${cnt(t.name)}명</span></div></div>
    <div class="trr-a"><button type="button" class="btn xs ghost" data-mv="-1" ${i?'':'disabled'} aria-label="위로"><i class="ic i-al"></i></button><button type="button" class="btn xs ghost" data-mv="1" ${i<L.length-1?'':'disabled'} aria-label="아래로"><i class="ic i-ar"></i></button><button type="button" class="btn xs line" data-ed>편집</button></div></div>`).join('')
    ||'<p class="empty">트랙이 없습니다. 트랙을 추가하면 트랙 페이지와 지원서에 바로 보입니다.</p>';
  qsa('#trkList .trr').forEach(r=>{ const t=L.find(x=>x.id===r.dataset.id);
    qs('[data-ed]',r).onclick=()=>editTrack(t);
    qsa('[data-mv]',r).forEach(b=>b.onclick=async()=>{ const i=L.indexOf(t), j=i+ +b.dataset.mv; if(j<0||j>=L.length) return;
      [L[i],L[j]]=[L[j],L[i]]; drawTrk(); try{ await api('/tracks/order',{ids:L.map(x=>x.id)},'PUT'); }catch(_){ [L[i],L[j]]=[L[j],L[i]]; drawTrk(); } }); }); }
function editTrack(t){ const isNew=!t; t=t||{name:'',title:'',sym:'',summary:'',descr:'',stack:'',weeks:0,now:0,recruiting:true};
  const pg={now:t.now,weeks:t.weeks};
  formModal({title:isNew?'트랙 추가':`${t.title} 편집`,cls:'m-trk',submit:isNew?'추가':'저장',meta:isNew?'저장하면 트랙 페이지와 지원서에 바로 보입니다':'바꾼 내용은 트랙 페이지와 지원서에 바로 반영됩니다',
    before:`<div class="trk tpv" aria-hidden="true"><span class="s" id="pvS"></span><span><h3 class="h4" id="pvT"></h3><p id="pvD"></p><small id="pvK"></small></span></div>`,
    fields:[{k:'sym',label:'기호',value:t.sym,placeholder:'</>',max:10,mono:true,half:true},
      {k:'title',label:'트랙 이름',value:t.title,placeholder:'Web & App',max:40,required:true,half:true},
      {k:'name',label:'짧은 이름',hint:'부원, 과제 표시',value:t.name,placeholder:'Web',max:20,required:true,half:true},
      {k:'stack',label:'쓰는 도구',value:t.stack,placeholder:'TypeScript, React',max:100,half:true},
      {k:'summary',label:'한 줄 소개',hint:'지원서에서 트랙 고를 때',value:t.summary,placeholder:'서비스를 만들고 배포까지',max:100},
      {k:'descr',label:'설명',hint:'트랙 페이지',type:'textarea',value:t.descr,placeholder:'무엇을 배우고, 한 학기 뒤에 무엇을 만들게 되는지',max:2000},
      {k:'recruiting',label:'지원서에서 고를 수 있게',hint:'지원 받기',type:'check',value:t.recruiting}],
    after:`<div class="tprog"><span class="tprog-l">진도</span>
      <div class="stp"><button type="button" data-st="now" data-d="-1" aria-label="지금 주차 줄이기">-</button><output id="tNow"></output><button type="button" data-st="now" data-d="1" aria-label="지금 주차 늘리기">+</button><span>주차</span></div><span class="meta">/</span>
      <div class="stp"><button type="button" data-st="weeks" data-d="-1" aria-label="전체 주차 줄이기">-</button><output id="tWk"></output><button type="button" data-st="weeks" data-d="1" aria-label="전체 주차 늘리기">+</button><span>주</span></div>
      <div class="tprog-v" id="tTicks"></div></div>`,
    danger:isNew?null:{label:'트랙 지우기',onClick:()=>delTrack(t)},
    onOpen:b=>{ const v=k=>qs('#ff_'+k,b).value.trim();
      const sync=()=>{ qs('#pvS',b).textContent=v('sym')||' '; qs('#pvT',b).textContent=v('title')||'트랙 이름'; qs('#pvD',b).textContent=v('descr')||v('summary')||'설명이 여기에 보입니다';
        qs('#pvK',b).textContent=v('stack'); qs('#tNow',b).value=pg.now; qs('#tWk',b).value=pg.weeks; qs('#tTicks',b).innerHTML=wkTicks(pg.now,pg.weeks); };
      qsa('input,textarea',b).forEach(x=>x.addEventListener('input',sync));
      qs('#ff_title',b).addEventListener('input',()=>{ const n=qs('#ff_name',b); if(isNew&&!n.dataset.touched) n.value=v('title').split(/[\s&]/)[0].slice(0,20); sync(); });
      qs('#ff_name',b).addEventListener('input',e=>e.target.dataset.touched=1);
      qsa('[data-st]',b).forEach(x=>x.onclick=()=>{ const d=+x.dataset.d;
        if(x.dataset.st==='weeks'){ pg.weeks=Math.max(0,Math.min(52,pg.weeks+d)); pg.now=Math.min(pg.now,pg.weeks); } else pg.now=Math.max(0,Math.min(pg.weeks,pg.now+d)); sync(); });
      sync(); },
    onSubmit:async v=>{ const r=await api(isNew?'/tracks':'/tracks/'+encodeURIComponent(t.id),{...v,now:pg.now,weeks:pg.weeks},isNew?'POST':'PATCH');
      if(isNew) trks().push(r.track); else { if(t.name!==r.track.name) DATA.members.forEach(m=>{ if(m.track===t.name) m.track=r.track.name; }); Object.assign(t,r.track); }
      syncTrackMap(); drawTrk(); toast(isNew?`${r.track.title} 트랙을 만들었습니다`:'저장했습니다'); }}); }
function delTrack(t){ const n=DATA.members.filter(m=>m.track===t.name).length;
  if(n) return confirmModal({title:`${t.title} 트랙은 지금 지울 수 없습니다`,meta:`이 트랙 부원이 ${n}명 있습니다`,body:'부원 탭에서 트랙을 먼저 옮기거나, 지우는 대신 \'지원 받기\'를 꺼 두세요.',ok:false});
  confirmModal({title:`${t.title} 트랙을 지우시겠습니까?`,meta:'트랙 페이지와 지원서에서 바로 사라집니다',body:'이미 들어온 지원서에는 트랙 이름이 그대로 남습니다.',ok:'지우기',danger:true,
    onOk:async()=>{ await api('/tracks/'+encodeURIComponent(t.id),null,'DELETE'); DATA.trackList=trks().filter(x=>x.id!==t.id); syncTrackMap(); drawTrk(); toast('트랙을 지웠습니다'); }}); }
$$('trkAdd').onclick=()=>editTrack(null);
$$('memCsv').onclick=()=>{ const q=v=>/[",\n]/.test(v=String(v??''))?'"'+v.replace(/"/g,'""')+'"':v;
  const rows=[['이름','학번','기수','트랙','역할','출석률'],...DATA.members.map(m=>[m.name,m.uid,m.gen,m.track,m.role,m.att??''])].map(r=>r.map(q));
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+rows.map(r=>r.join(',')).join('\n')],{type:'text/csv'})); a.download='bada-members.csv'; a.click(); };
let codeTimer=null;
function drawCode(){ const g=store.get('code',null), live=g&&g.exp>Date.now(), el=$$('codeGen');
  el.innerHTML=`<div class="ci"><span class="lbl">출석 코드</span><div class="codebig ${live?'':'off'}">${live?g.code:'----'}</div><p class="s">${live?`남은 시간 <b id="cLeft"></b>. 부원 화면에서 이 코드를 입력합니다`:'코드를 발급하면 10분 동안 출석을 받습니다'}</p><div class="cbar"><i id="cBar" style="--v:${live?'100%':'0%'}"></i></div>
    <div class="acts2">${live?'<button class="btn sm" id="cStop" type="button">마감</button><button class="btn sm" id="cNew" type="button" style="background:transparent;color:var(--dk-text);border:1px solid var(--dk-line)">새 코드</button>':'<button class="btn sm" id="cNew" type="button">코드 발급 (10분)</button>'}</div></div>`;
  qs('#cNew',el).onclick=async()=>{ const c={};
    try{ const r=await api('/attend/code',{minutes:10}); Object.assign(c,{code:r.code,exp:r.exp,start:r.start}); }catch(_){ return; } store.set('code',c); drawCode(); };
  if(live) qs('#cStop',el).onclick=async()=>{ try{ await api('/attend/code',null,'DELETE'); }catch(_){ return; } store.set('code',null); drawCode(); toast('출석을 마감했습니다'); };
  clearInterval(codeTimer); if(live){ const tick=()=>{ const g2=store.get('code',null); if(!g2||g2.exp<=Date.now()){ clearInterval(codeTimer); drawCode(); return; } const s=Math.ceil((g2.exp-Date.now())/1000);
      const L=$$('cLeft'); if(L) L.textContent=`${Math.floor(s/60)}:${pad(s%60)}`; const B=$$('cBar'); if(B) B.style.setProperty('--v',(g2.exp-Date.now())/600000*100+'%'); }; tick(); codeTimer=setInterval(tick,1000); }
  const log=store.get('codelog',DATA.codelog||[]);
  $$('codeCount').textContent=`${log.length} / ${DATA.members.length}명`;
  $$('codeLog').innerHTML=log.map(l=>`<div style="grid-template-columns:1fr auto"><h3 class="h4">${E(l.name)}</h3><span class="meta">${l.time}</span></div>`).join('')||'<p class="empty">오늘 출석한 사람이 없습니다</p>'; }

const views=['home','notice','calendar','attend','study','team','match'].concat(ADMIN?['admin']:[]);

/* 팀 공간, 팀 편성 */
const pool0=store.get('pool',DATA.pool);
let invites=DATA.myInvites||[], sentInv=DATA.sentInvites||[];      // 받은 초대, 내가 팀장인 팀이 보낸 초대
let pool=pool0, myReq=store.get('myreq',Object.fromEntries(DATA.teams.flatMap(t=>(t.requests||[]).filter(r=>r.name===USER.name).map(r=>[t.id,r.msg]))));            // myReq: 팀 id -> 보낸 지원 메시지
const F=DATA.formation||{title:'팀 편성',due:iso(today()),min:3,max:4,open:false,desc:''};
const nowStr=()=>{ const d=new Date(); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const memberInfo=n=>DATA.members.find(m=>m.name===n)||pool.find(m=>m.name===n)||{name:n,track:'',gen:''};
const isLeader=t=>t&&t.leader===USER.name;
let tmT=store.get('tmtab','docs');

/* 팀 공간 */
function drawTeam(){ const l=myTeams(), tm=curTeam();
  $$('tmWrap').hidden=!tm; $$('tmEmpty').hidden=!!tm;
  if(!tm){ $$('tmEmpty').innerHTML=`<div class="panel dark"><div class="ci"><span class="lbl">팀</span><h3>아직 속한 팀이 없습니다</h3><p class="s">팀을 만들거나, 모집 중인 팀에 지원해 보세요.</p><div class="acts2" style="margin-top:18px"><a class="btn sm" href="#match">팀 편성</a></div></div></div>`; return; }
  teamId=tm.id;
  $$('teamSel').innerHTML=l.map(t=>`<option value="${t.id}" ${t.id===tm.id?'selected':''}>${E(t.name)}${isMine(t)?'':' (열람)'}</option>`).join('');
  $$('tmTitle').textContent=tm.name; $$('tmDesc').textContent=`${tm.desc}, ${tm.members.length}명${isLeader(tm)?' (내가 팀장)':''}`;
  $$('tmKind').textContent=tm.kind==='hackathon'?'해커톤':'프로젝트';
  $$('repoLink').hidden=!tm.repo; if(tm.repo) $$('repoLink').href=tm.repo;
  $$('tmEdit').hidden=!(isLeader(tm)||ADMIN);
  const nreq=(tm.requests||[]).length; qs('#tmTab [data-t=people]').textContent=nreq&&isLeader(tm)?`멤버 (요청 ${nreq})`:'멤버';
  qsa('#tmTab button').forEach(b=>b.classList.toggle('on',b.dataset.t===tmT));
  qsa('.tm').forEach(x=>x.hidden=x.dataset.t!==tmT);
  ({docs:drawDocs,sched:drawSched,board:drawBoard,people:drawPeople})[tmT]();
}
/* 팀 설정, 해체: 팀장과 운영진 */
$$('tmEdit').onclick=()=>{ const tm=curTeam(); if(!tm) return;
  formModal({title:'팀 설정',meta:`${tm.name}, 멤버 ${tm.members.length}명`,submit:'저장',
    fields:[{k:'name',label:'팀 이름',value:tm.name,max:60,required:true,check:v=>teams.some(t=>t!==tm&&t.name===v)?'같은 이름의 팀이 있습니다':null},
      {k:'desc',label:'한 줄 소개',value:tm.desc,max:300},
      {k:'idea',label:'아이디어',hint:'팀 편성 화면에 보입니다',type:'textarea',rows:2,value:tm.recruit.idea||'',max:500},
      {k:'need',label:'구하는 역할',hint:'쉼표로 나눕니다',value:(tm.recruit.need||[]).join(', '),max:100,half:true},
      {k:'cap',label:'정원',type:'number',value:tm.cap,half:true,required:true,check:v=>Number.isInteger(v)&&v>=tm.members.length&&v<=20?null:`지금 멤버 수(${tm.members.length}명)에서 20명 사이로 적어 주세요`},
      {k:'repo',label:'GitHub 저장소',type:'url',value:tm.repo||'',placeholder:'https://github.com/...',max:300,check:v=>!v||/^https?:\/\/[^\s"'<>]+$/.test(v)?null:'http 로 시작하는 주소를 넣어 주세요'}],
    danger:{label:'팀 해체',onClick:()=>disbandTeam(tm)},
    onSubmit:async v=>{ Object.assign(tm,{name:v.name,desc:v.desc,cap:v.cap,repo:v.repo}); tm.recruit={...tm.recruit,idea:v.idea,need:v.need.split(/[,/]/).map(x=>x.trim()).filter(Boolean)};
      drawTeam(); await saveTeams(tm,'팀 설정을 저장했습니다'); }}); };
function disbandTeam(tm){ confirmModal({title:`'${tm.name}' 팀을 해체하시겠습니까?`,meta:`멤버 ${tm.members.length}명, 문서 ${tm.pages.length}개, 일정 ${tm.events.length}개`,
  body:'팀 문서, 보드, 일정이 모두 지워지고 되돌릴 수 없습니다. 남길 문서는 먼저 페이지 메뉴에서 Markdown으로 복사해 두세요.',ok:'해체하기',danger:true,
  onOk:async()=>{ await api('/teams/'+encodeURIComponent(tm.id),null,'DELETE'); teams=teams.filter(t=>t!==tm); sentInv=sentInv.filter(i=>i.team!==tm.id);
    teamId=null; store.set('team',null); RENDER[viewNow()]?.(); relayout(); toast(`'${tm.name}' 팀을 해체했습니다`); }}); }
async function cancelInvite(id){ try{ await api('/invites/'+id,null,'DELETE'); }catch(_){ return false; } sentInv=sentInv.filter(i=>i.id!==id); toast('초대를 취소했습니다'); return true; }
$$('teamSel').onchange=e=>{ teamId=e.target.value; store.set('team',teamId); drawTeam(); relayout(); };
qsa('#tmTab button').forEach(b=>b.onclick=()=>{ tmT=b.dataset.t; store.set('tmtab',tmT); drawTeam(); relayout(); });

/* 문서 (노션처럼) */
const BT={p:'텍스트',h1:'제목 1',h2:'제목 2',ul:'글머리 목록',ol:'번호 목록',todo:'할 일',quote:'인용',code:'코드',hr:'구분선'};
const BTI={p:'text',h1:'h1',h2:'h2',ul:'list',ol:'olist',todo:'box',quote:'quote',code:'code',hr:'hr'};
const ICONS=['doc','wave','note','compass','bulb','cal','turtle','gear','target','pin','flask','folder','scale','beam'];
const PIC=n=>`<i class="ic i-${ICONS.includes(n)?n:'doc'}"></i>`;   /* 아이콘은 모두 SVG (i-doc, i-wave 등은 app-style 의 .ic) */
let pageSel={}; try{ pageSel=store.get('pagesel',{}); }catch(e){}
const PT=()=>curTeam().pages;
const curPage=()=>{ const tm=curTeam(); return tm.pages.find(p=>p.id===pageSel[tm.id])||tm.pages[0]||null; };
let saveT=null;
function touch(pg){ pg.by=USER.name; pg.at=nowStr(); const st=$$('pgSaved'); if(st) st.textContent='저장 중';
  clearTimeout(saveT); const tm=curTeam(); saveT=setTimeout(async()=>{ const ok=await saveTeams(tm); const s2=$$('pgSaved'); if(s2) s2.textContent=ok?`방금 ${USER.name} 님이 저장함`:'저장하지 못했습니다'; },600); }
function drawTree(){ const tm=curTeam(), cur=curPage();
  const rec=(par,d)=>tm.pages.filter(p=>p.parent===par).map(p=>`<div class="tn ${cur&&p.id===cur.id?'on':''}" data-id="${p.id}" style="--d:${d}"><span class="pi">${PIC(p.icon)}</span><span class="tt">${E(p.title||'제목 없음')}</span><button type="button" class="sub" data-sub="${p.id}" title="하위 페이지"><i class="ic i-plus"></i></button></div>${rec(p.id,d+1)}`).join('');
  $$('tree').innerHTML=rec(null,0)||'<p class="empty">페이지가 없습니다</p>';
  qsa('#tree .tn').forEach(n=>n.onclick=e=>{ if(e.target.closest('[data-sub]')) return; pageSel[tm.id]=n.dataset.id; store.set('pagesel',pageSel); drawDocs(); });
  qsa('#tree [data-sub]').forEach(b=>b.onclick=()=>newPage(b.dataset.sub)); }
function newPage(parent){ const tm=curTeam(); const p={id:'p'+Date.now().toString(36),parent:parent||null,icon:'doc',title:'',by:USER.name,at:nowStr(),blocks:[{t:'p',x:''}]};
  tm.pages.push(p); pageSel[tm.id]=p.id; store.set('pagesel',pageSel); saveTeams(tm); drawDocs(); setTimeout(()=>$$('pgTitle')?.focus(),30); }
$$('pgAdd').onclick=()=>newPage(null);
function drawDocs(){ drawTree(); const pg=curPage(), box=$$('page');
  if(!pg){ box.innerHTML='<p class="empty">왼쪽에서 새 페이지를 만들어 보세요.</p>'; return; }
  const tm=curTeam(), path=[]; let q=pg; while(q){ path.unshift(q); q=tm.pages.find(x=>x.id===q.parent); }
  box.innerHTML=`<div class="crumb">${path.map(x=>`<a data-go="${x.id}">${PIC(x.icon)} ${E(x.title||'제목 없음')}</a>`).join('<span>/</span>')}<span class="sp"></span><span class="meta" id="pgSaved">${E(pg.by)}, ${fmtDT(pg.at)}</span><button type="button" class="pgm" id="pgMenu" aria-label="페이지 메뉴"><i class="ic i-more"></i></button></div>
    <button type="button" class="pic" id="pgIcon" title="아이콘 바꾸기">${PIC(pg.icon)}</button>
    <h2 class="ptitle" id="pgTitle" contenteditable="true" spellcheck="false" data-ph="제목 없음">${E(pg.title)}</h2>
    <div class="blocks" id="blocks"></div><div class="addb" id="addB">블록 추가 <span class="meta">'/'로 블록 종류 선택, '# ', '- ', '[] ', '> ', '\`\`\` ' 바로가기</span></div>
    <div class="slash" id="slash" hidden></div>`;
  qsa('[data-go]',box).forEach(a=>a.onclick=()=>{ pageSel[tm.id]=a.dataset.go; store.set('pagesel',pageSel); drawDocs(); });
  $$('pgIcon').onclick=()=>{ pg.icon=ICONS[(ICONS.indexOf(pg.icon)+1)%ICONS.length]; touch(pg); $$('pgIcon').innerHTML=PIC(pg.icon); drawTree(); };
  const tt=$$('pgTitle'); tt.oninput=()=>{ pg.title=tt.textContent; touch(pg); qs(`#tree .tn[data-id="${pg.id}"] .tt`).textContent=pg.title||'제목 없음'; };
  tt.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); focusBlock(0,0); } };
  $$('pgMenu').onclick=()=>{ const kids=n=>tm.pages.filter(x=>x.parent===n).flatMap(x=>[x.id,...kids(x.id)]); const del=[pg.id,...kids(pg.id)];
    openModal({title:pg.title||'제목 없음',meta:`${pg.blocks.length}개 블록, 하위 페이지 ${del.length-1}개`,body:'<p>Markdown 으로 복사하거나, 아래에 하위 페이지를 붙일 수 있습니다.</p>',
      actions:[{label:'Markdown 복사',cls:'line',onClick:()=>{ navigator.clipboard?.writeText(toMd(pg)).then(()=>toast('Markdown으로 복사했습니다'),()=>toast('복사하지 못했습니다','err')); }},{label:'하위 페이지 추가',cls:'line',onClick:()=>newPage(pg.id)},{label:'페이지 지우기',cls:'ghost danger',onClick:()=>{ setTimeout(()=>confirmModal({title:`'${pg.title||'제목 없음'}' 페이지를 지우시겠습니까?`,meta:del.length>1?`하위 페이지 ${del.length-1}개도 함께 지워집니다`:'',ok:'지우기',danger:true,onOk:()=>{ tm.pages=tm.pages.filter(x=>!del.includes(x.id)); delete pageSel[tm.id]; drawDocs(); saveTeams(tm,'페이지를 지웠습니다'); }}),250); }}]}); };
  $$('addB').onclick=e=>{ if(e.target.closest('.meta')) return; pg.blocks.push({t:'p',x:''}); touch(pg); drawBlocks(); focusBlock(pg.blocks.length-1,0); };
  drawBlocks(); }
function blkHTML(b,i,pg){ const ce=b.t==='code'?'plaintext-only':'true';
  if(b.t==='hr') return `<div class="blk t-hr" data-i="${i}"><hr><span class="tx" contenteditable="true" data-hr></span></div>`;
  const num=b.t==='ol'?(()=>{ let n=1; for(let k=i-1;k>=0&&pg.blocks[k].t==='ol';k--) n++; return n; })():0;
  return `<div class="blk t-${b.t} ${b.t==='todo'&&b.d?'done':''}" data-i="${i}">${b.t==='todo'?`<label class="ckw"><input type="checkbox" class="ck" ${b.d?'checked':''} aria-label="완료"></label>`:b.t==='ul'?'<span class="bu"><i class="ic i-dot" style="width:.7em"></i></span>':b.t==='ol'?`<span class="bu">${num}.</span>`:''}<div class="tx" contenteditable="${ce}" spellcheck="false" data-ph="${b.t==='p'?"'/' 를 눌러 블록 고르기":BT[b.t]}">${E(b.x)}</div></div>`; }
function drawBlocks(){ const pg=curPage(), bx=$$('blocks'); bx.innerHTML=pg.blocks.map((b,i)=>blkHTML(b,i,pg)).join('');
  qsa('.tx[contenteditable=plaintext-only]',bx).forEach(el=>{ if(el.contentEditable!=='plaintext-only') el.contentEditable='true'; }); }
/* 캐럿 도우미 */
function caretOf(el){ const s=getSelection(); if(!s.rangeCount||!el.contains(s.anchorNode)) return el.textContent.length; const r=s.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(s.anchorNode,s.anchorOffset); return r.toString().length; }
function setCaret(el,n){ el.focus(); const s=getSelection(), r=document.createRange(); let left=n; const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT); let t;
  while((t=w.nextNode())){ if(left<=t.length){ r.setStart(t,left); r.collapse(true); s.removeAllRanges(); s.addRange(r); return; } left-=t.length; }
  r.selectNodeContents(el); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
function focusBlock(i,pos){ const el=qs(`#blocks .blk[data-i="${i}"] .tx`); if(!el) return; setCaret(el,pos==null?el.textContent.length:pos); }
function setType(i,t){ const pg=curPage(); const b=pg.blocks[i]; b.t=t; if(t!=='todo') delete b.d; if(t==='hr'){ b.x=''; if(!pg.blocks[i+1]) pg.blocks.push({t:'p',x:''}); } touch(pg); drawBlocks(); if(t==='hr') focusBlock(i+1,0); else focusBlock(i,0); }
const SHORT=[[/^#\s$/,'h1'],[/^##\s$/,'h2'],[/^[-*]\s$/,'ul'],[/^1\.\s$/,'ol'],[/^\[\]\s$/,'todo'],[/^\[ \]\s$/,'todo'],[/^>\s$/,'quote'],[/^```$/,'code'],[/^---$/,'hr']];
let slashI=-1, slashSel=0;
function slashItems(f){ return Object.keys(BT).filter(k=>!f||BT[k].includes(f)||k.startsWith(f.toLowerCase())); }
function showSlash(i,el){ const f=el.textContent.slice(1), items=slashItems(f), m=$$('slash'); if(!items.length){ hideSlash(); return; }
  slashI=i; slashSel=Math.min(slashSel,items.length-1);
  m.innerHTML=items.map((k,n)=>`<button type="button" class="${n===slashSel?'on':''}" data-k="${k}"><b><i class="ic i-${BTI[k]}"></i></b>${BT[k]}</button>`).join('');
  const r=el.getBoundingClientRect(), pr=$$('page').getBoundingClientRect(); m.style.left=(r.left-pr.left)+'px'; m.style.top=(r.bottom-pr.top+6)+'px'; m.hidden=false;
  qsa('button',m).forEach(b=>b.onmousedown=e=>{ e.preventDefault(); pickSlash(b.dataset.k); }); }
function hideSlash(){ $$('slash')&&($$('slash').hidden=true); slashI=-1; slashSel=0; }
function pickSlash(k){ const pg=curPage(), i=slashI; hideSlash(); pg.blocks[i].x=''; setType(i,k); }
document.addEventListener('input',e=>{ const el=e.target; if(!el.closest||!el.closest('#blocks')||!el.classList.contains('tx')) return;
  const i=+el.closest('.blk').dataset.i, pg=curPage(), b=pg.blocks[i];
  if(el.dataset.hr!==undefined){ el.textContent=''; return; }
  b.x=el.textContent;
  if(b.t==='p'){ const sc=SHORT.find(([re])=>re.test(b.x)); if(sc){ b.x=''; setType(i,sc[1]); return; }
    if(b.x.startsWith('/')) showSlash(i,el); else hideSlash(); }
  touch(pg); });
document.addEventListener('keydown',e=>{ const el=e.target; if(!el.closest||!el.closest('#blocks')||!el.classList.contains('tx')) return;
  const i=+el.closest('.blk').dataset.i, pg=curPage(), b=pg.blocks[i];
  if(slashI===i&&!$$('slash').hidden){ const items=qsa('#slash button');
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); slashSel=(slashSel+(e.key==='ArrowDown'?1:-1)+items.length)%items.length; showSlash(i,el); return; }
    if(e.key==='Enter'){ e.preventDefault(); pickSlash(items[slashSel].dataset.k); return; }
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); hideSlash(); return; } }
  if(e.isComposing) return;
  const c=caretOf(el), len=el.textContent.length;
  if(e.key==='Enter'&&!e.shiftKey){
    if(b.t==='code'){ if(!el.textContent.endsWith('\n\n')||c<len) return; e.preventDefault(); b.x=b.x.replace(/\n+$/,''); pg.blocks.splice(i+1,0,{t:'p',x:''}); touch(pg); drawBlocks(); focusBlock(i+1,0); return; }
    e.preventDefault();
    if(['ul','ol','todo','quote'].includes(b.t)&&!b.x){ setType(i,'p'); return; }
    const after=b.x.slice(c); b.x=b.x.slice(0,c);
    const nt=['ul','ol','todo'].includes(b.t)?b.t:'p'; pg.blocks.splice(i+1,0,nt==='todo'?{t:nt,x:after,d:false}:{t:nt,x:after}); touch(pg); drawBlocks(); focusBlock(i+1,0); return; }
  if(e.key==='Backspace'&&c===0&&!getSelection().toString()){
    if(b.t!=='p'&&b.t!=='hr'){ e.preventDefault(); const x=b.x; b.t='p'; delete b.d; b.x=x; touch(pg); drawBlocks(); focusBlock(i,0); return; }
    if(i>0){ e.preventDefault(); const prev=pg.blocks[i-1];
      if(prev.t==='hr'){ pg.blocks.splice(i-1,1); touch(pg); drawBlocks(); focusBlock(i-1,0); return; }
      const pl=prev.x.length; prev.x+=b.x; pg.blocks.splice(i,1); touch(pg); drawBlocks(); focusBlock(i-1,pl); return; } }
  if(b.t==='hr'&&(e.key==='Backspace'||e.key==='Delete')){ e.preventDefault(); pg.blocks.splice(i,1); if(!pg.blocks.length) pg.blocks.push({t:'p',x:''}); touch(pg); drawBlocks(); focusBlock(Math.max(0,i-1)); return; }
  if(e.key==='ArrowUp'&&(c===0||b.t==='hr')&&i>0){ e.preventDefault(); focusBlock(i-1); }
  else if(e.key==='ArrowUp'&&c===0&&i===0){ e.preventDefault(); setCaret($$('pgTitle'),$$('pgTitle').textContent.length); }
  else if(e.key==='ArrowDown'&&(c===len||b.t==='hr')&&i<pg.blocks.length-1){ e.preventDefault(); focusBlock(i+1,0); }
},true);
document.addEventListener('change',e=>{ if(!e.target.classList?.contains('ck')) return; const i=+e.target.closest('.blk').dataset.i, pg=curPage(); pg.blocks[i].d=e.target.checked; e.target.closest('.blk').classList.toggle('done',e.target.checked); touch(pg); });
document.addEventListener('focusout',e=>{ if(e.target.closest&&e.target.closest('#blocks')) setTimeout(()=>{ if(!document.activeElement?.closest?.('#blocks')) hideSlash(); },120); });
function toMd(pg){ let n=0; return `# ${pg.title}\n\n`+pg.blocks.map(b=>{ if(b.t!=='ol') n=0; return b.t==='h1'?`# ${b.x}`:b.t==='h2'?`## ${b.x}`:b.t==='ul'?`- ${b.x}`:b.t==='ol'?`${++n}. ${b.x}`:b.t==='todo'?`- [${b.d?'x':' '}] ${b.x}`:b.t==='quote'?`> ${b.x}`:b.t==='code'?'```\n'+b.x+'\n```':b.t==='hr'?'---':b.x; }).join('\n\n'); }

/* 팀 일정 */
const TET={meet:['회의','info'],milestone:['마일스톤','ok'],due:['마감','bad'],etc:['기타','mute']};
function drawSched(){ const tm=curTeam(), ev=tm.events.slice().sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
  const up=ev.filter(e=>e.date>=todayISO), past=ev.filter(e=>e.date<todayISO);
  /* 타임라인: 지난 2주 ~ 마지막 일정 */
  const t0=D(iso(new Date(today().getTime()-14*864e5))), last=ev.length?D(ev[ev.length-1].date):today(), t1=new Date(Math.max(last.getTime(),today().getTime()+14*864e5)+3*864e5);
  const X=d=>((D(d)-t0)/(t1-t0)*100).toFixed(2)+'%';
  const ticks=[]; for(let d=new Date(t0);d<=t1;d.setDate(d.getDate()+7)) ticks.push(iso(d));
  $$('tl').innerHTML=`<div class="tlb"><i class="past" style="width:${X(iso(today()))}"></i>${ticks.map(d=>`<span class="tk" style="left:${X(d)}">${fmtD(d).split(' ')[0]}</span>`).join('')}<span class="now" style="left:${X(iso(today()))}">오늘</span>
    ${ev.filter(e=>e.date>=iso(t0)).map((e,k)=>`<button type="button" class="mk ty-${e.type} ${e.date<todayISO?'old':''}" style="left:${X(e.date)};--r:${k%3}" data-ev="${e.id}" title="${E(e.title)}"><i></i><span>${E(e.title)}</span></button>`).join('')}</div>`;
  $$('tsSum').textContent=`다가오는 일정 ${up.length}`;
  const row=e=>`<div class="ev tsr" data-ev="${e.id}"><div class="when"><b>${fmtD(e.date).split(' ')[0]}</b>${DAY[D(e.date).getDay()]} ${e.time||'종일'}</div><div><h3 class="h4">${E(e.title)}</h3><p class="meta">${E(e.place||'')}${e.place?', ':''}${dday(e.date)}</p></div><span class="tag ${TET[e.type][1]}">${TET[e.type][0]}</span></div>`;
  $$('tsList').innerHTML=(up.map(row).join('')||'<p class="empty">다가오는 팀 일정이 없습니다</p>')+(past.length?`<details class="pastd"><summary class="meta">지난 일정 ${past.length}개</summary><div class="rows">${past.reverse().map(row).join('')}</div></details>`:'');
  qsa('[data-ev]',$$('tl').parentNode.parentNode).forEach(x=>x.onclick=()=>editEv(tm,tm.events.find(e=>String(e.id)===x.dataset.ev))); }
function editEv(tm,e){ const nu=!e; e=e||{id:Date.now(),date:iso(new Date(today().getTime()+864e5)),time:'',title:'',type:'meet',place:''};
  formModal({title:nu?'팀 일정 추가':'팀 일정',meta:tm.name,submit:nu?'추가':'저장',
    fields:[{k:'title',label:'제목',value:e.title,max:100,required:true},
      {k:'date',label:'날짜',type:'date',value:e.date,half:true,required:true,need:'날짜를 골라 주세요'},
      {k:'time',label:'시간',hint:'비우면 종일',type:'time',value:e.time||'',half:true},
      {k:'type',label:'종류',type:'select',value:e.type,options:Object.entries(TET).map(([k,v])=>[k,v[0]]),half:true,required:true},
      {k:'place',label:'장소',value:e.place||'',max:100,half:true}],
    danger:nu?null:{label:'일정 지우기',onClick:()=>confirmModal({title:'이 팀 일정을 지우시겠습니까?',meta:`${fmtD(e.date)}, ${e.title}`,ok:'지우기',danger:true,onOk:()=>{ tm.events=tm.events.filter(x=>x!==e); drawSched(); saveTeams(tm,'일정을 지웠습니다'); }})},
    onSubmit:async v=>{ Object.assign(e,v); if(nu) tm.events.push(e); drawSched(); relayout(); await saveTeams(tm,nu?'팀 일정을 추가했습니다':'저장했습니다'); }}); }
$$('evAdd').onclick=()=>editEv(curTeam(),null);

/* 멤버, 지원 요청 */
function drawPeople(){ const tm=curTeam(), lead=isLeader(tm)||ADMIN;
  $$('ppSum').textContent=`멤버 ${tm.members.length}/${tm.cap}`;
  $$('ppList').innerHTML=tm.members.map(n=>{ const m=memberInfo(n); return `<div class="pp"><div><h3 class="h4">${E(n)}${n===tm.leader?' <span class="tag info">팀장</span>':''}${n===USER.name?' <span class="meta">(나)</span>':''}</h3><p class="meta">${E(m.gen||'')}, ${E(m.track||'')}</p></div>
    <span>${lead&&n!==tm.leader?`<button class="btn xs ghost" data-kick="${E(n)}">내보내기</button><button class="btn xs ghost" data-lead="${E(n)}">팀장 넘기기</button>`:''}${n===USER.name&&n!==tm.leader?'<button class="btn xs ghost" id="leaveT">팀 나가기</button>':''}</span></div>`; }).join('');
  const rq=tm.requests||[];
  $$('ppReq').innerHTML=!lead?`<p class="empty">지원 요청은 팀장이 확인합니다${rq.length?` (대기 ${rq.length})`:''}</p>`:rq.map((r,k)=>`<div><h3 class="h4">${E(r.name)} <span class="meta">${E(memberInfo(r.name).track||'')}</span></h3><p>${E(r.msg)}</p><span class="meta">${fmtD(r.at)}</span><div class="acts2" style="margin-top:6px"><button class="btn xs solid" data-ok="${k}">받기</button><button class="btn xs line" data-no="${k}">거절</button></div></div>`).join('')||'<p class="empty">새 지원 요청이 없습니다</p>';
  const sentHere=sentInv.filter(i=>i.team===tm.id);
  if(lead&&sentHere.length) $$('ppReq').insertAdjacentHTML('beforeend',`<h3 class="h4 subh">보낸 초대 ${sentHere.length}</h3>${sentHere.map(i=>`<div class="inv"><div><h3 class="h4">${E(i.name)}</h3><p class="meta">${fmtD(i.at)}, 수락을 기다리는 중</p></div><button type="button" class="btn xs ghost" data-uninv="${i.id}">초대 취소</button></div>`).join('')}`);
  qsa('[data-uninv]',$$('ppReq')).forEach(b=>b.onclick=async()=>{ b.disabled=true; if(await cancelInvite(+b.dataset.uninv)) drawTeam(); else b.disabled=false; });
  qsa('[data-ok]').forEach(b=>b.onclick=()=>{ const r=rq[+b.dataset.ok]; if(tm.members.length>=tm.cap){ toast('정원이 찼습니다'); return; } tm.members.push(r.name); rq.splice(+b.dataset.ok,1); if(tm.members.length>=tm.cap) tm.recruit.open=false; drawTeam(); saveTeams(tm,`${r.name} 님이 팀에 들어왔습니다`).then(ok=>{ if(ok) pool=pool.filter(p=>p.name!==r.name); }); });
  qsa('[data-no]').forEach(b=>b.onclick=()=>{ const r=rq[+b.dataset.no]; rq.splice(+b.dataset.no,1); drawTeam(); saveTeams(tm,`${r.name} 님의 요청을 거절했습니다`); });
  qsa('[data-kick]').forEach(b=>b.onclick=()=>confirmModal({title:`${b.dataset.kick} 님을 내보내시겠습니까?`,meta:tm.name,ok:'내보내기',danger:true,onOk:()=>{ tm.members=tm.members.filter(n=>n!==b.dataset.kick); drawTeam(); saveTeams(tm,`${b.dataset.kick} 님을 내보냈습니다`); }}));
  qsa('[data-lead]').forEach(b=>b.onclick=()=>confirmModal({title:`팀장을 ${b.dataset.lead} 님에게 넘기시겠습니까?`,meta:tm.name,body:'넘기면 팀 설정과 멤버 관리는 새 팀장이 합니다.',ok:'넘기기',onOk:()=>{ tm.leader=b.dataset.lead; drawTeam(); saveTeams(tm,`팀장을 ${tm.leader} 님에게 넘겼습니다`); }}));
  const lv=$$('leaveT'); if(lv) lv.onclick=()=>confirmModal({title:'팀을 나가시겠습니까?',meta:tm.name,body:'팀 문서와 일정은 팀에 그대로 남습니다.',ok:'나가기',danger:true,onOk:async()=>{ tm.members=tm.members.filter(n=>n!==USER.name); if(await saveTeams(tm,'팀에서 나왔습니다')){ teamId=null; drawTeam(); } }}); }

/* 팀 편성 */
function drawMatch(){ const hk=teams.filter(t=>t.recruit&&(t.recruit.open||isMine(t)));
  $$('fmTitle').textContent=F.title; $$('fmDesc').textContent=F.desc;
  const mineH=teams.filter(t=>t.kind==='hackathon'&&isMine(t)), inPool=pool.some(p=>p.name===USER.name), pend=Object.keys(myReq).filter(id=>{ const t=teams.find(x=>x.id===id); return t&&!isMine(t)&&(t.requests||[]).some(r=>r.name===USER.name); });
  $$('fmMe').innerHTML=`<div class="ci fm"><div><span class="lbl">내 상태<span class="sep"></span>마감 ${fmtD(F.due)}, ${dday(F.due)}</span><h3>${mineH.length?`'${E(mineH[0].name)}' 팀에 속해 있습니다`:pend.length?`${pend.length}개 팀에 지원하고 기다리는 중`:inPool?'팀 구함에 등록돼 있습니다':'아직 해커톤 팀이 없습니다'}</h3>
    <p class="s">팀당 ${F.min}~${F.max}명, 모집 중인 팀 ${teams.filter(t=>t.recruit&&t.recruit.open).length}개, 팀 구하는 사람 ${pool.length}명</p></div>
    <div class="acts2">${mineH.length?`<a class="btn sm" href="#team" data-goteam="${mineH[0].id}">팀 공간</a>`:''}${inPool?'<button class="btn sm" type="button" id="poolLeave" style="background:transparent;color:var(--dk-text);border:1px solid var(--dk-line)">등록 취소</button>':''}</div></div>`;
  const ga=qs('[data-goteam]',$$('fmMe')); if(ga) ga.onclick=()=>{ teamId=ga.dataset.goteam; store.set('team',teamId); };
  /* 받은 초대 */
  $$('fmInv').hidden=!invites.length;
  $$('fmInv').innerHTML=invites.length?`<div class="ph"><h2>받은 초대 ${invites.length}</h2></div><div class="rows">${invites.map(i=>`<div class="inv"><div><h3 class="h4">${E(i.teamName)}</h3><p class="meta">팀장 ${E(i.leader)}, ${fmtD(i.at)}에 초대</p></div><span class="acts2"><button type="button" class="btn xs solid" data-iacc="${i.id}">수락</button><button type="button" class="btn xs line" data-idec="${i.id}">거절</button></span></div>`).join('')}</div>`:'';
  qsa('[data-iacc]',$$('fmInv')).forEach(b=>b.onclick=async()=>{ const i=invites.find(x=>x.id===+b.dataset.iacc); b.disabled=true;
    try{ await api('/invites/'+i.id+'/accept',{}); const r=await api('/teams/'+encodeURIComponent(i.team)); const k=teams.findIndex(t=>t.id===i.team); if(k<0) teams.push(r.team); else teams[k]=r.team; }
    catch(e){ if(e.status===404){ invites=invites.filter(x=>x!==i); drawMatch(); } else b.disabled=false; return; }
    invites=invites.filter(x=>x.team!==i.team); DATA.myInvites=invites; pool=pool.filter(p=>p.name!==USER.name); teamId=i.team; store.set('team',teamId); drawMatch(); relayout(); toast(`'${i.teamName}' 팀에 들어갔습니다`); });
  qsa('[data-idec]',$$('fmInv')).forEach(b=>b.onclick=async()=>{ const i=invites.find(x=>x.id===+b.dataset.idec); b.disabled=true;
    try{ await api('/invites/'+i.id,null,'DELETE'); }catch(_){ b.disabled=false; return; } invites=invites.filter(x=>x!==i); DATA.myInvites=invites; drawMatch(); relayout(); toast('초대를 거절했습니다'); });
  const pl=$$('poolLeave'); if(pl) pl.onclick=async()=>{ pl.disabled=true; try{ await api('/pool',null,'DELETE'); }catch(_){ pl.disabled=false; return; } pool=pool.filter(p=>p.name!==USER.name); drawMatch(); toast('등록을 취소했습니다'); };
  $$('fmTeams').innerHTML=hk.map(t=>{ const full=t.members.length>=t.cap, mine=isMine(t), sent=(t.requests||[]).some(r=>r.name===USER.name);
    return `<div class="panel tcard2 ${mine?'mine':''}"><div class="tch"><div><span class="meta">${t.kind==='hackathon'?'해커톤':'프로젝트'}, 팀장 ${E(t.leader)}</span><h3>${E(t.name)}</h3></div><div class="seats">${Array.from({length:t.cap},(_,k)=>`<i class="${k<t.members.length?'f':''}"></i>`).join('')}<span class="meta">${t.members.length}/${t.cap}</span></div></div>
      <p>${E(t.recruit.idea||t.desc)}</p>
      <div class="tcf"><div class="need">${(t.recruit.need||[]).map(n=>`<span class="tag warn">${E(n)} 구함</span>`).join(' ')||'<span class="meta">필요한 역할 미정</span>'}<span class="meta">${t.members.map(E).join(', ')}</span></div>
      ${mine?`<span class="acts2">${isLeader(t)?`<button class="btn xs line" data-rec="${t.id}">${t.recruit.open?'모집 마감':'모집 열기'}</button>`:''}<a class="btn xs solid" href="#team" data-goteam="${t.id}">팀 공간</a></span>`:sent?`<button class="btn xs line" data-unreq="${t.id}">지원 취소</button>`:`<button class="btn xs solid" data-req="${t.id}" ${full||!t.recruit.open?'disabled':''}>${full?'정원 마감':t.recruit.open?'지원하기':'모집 마감'}</button>`}</div></div>`; }).join('')||'<div class="panel"><p class="empty">모집 중인 팀이 없습니다. 첫 팀을 만들어 보세요.</p></div>';
  qsa('[data-goteam]',$$('fmTeams')).forEach(a=>a.onclick=()=>{ teamId=a.dataset.goteam; store.set('team',teamId); });
  qsa('[data-rec]').forEach(b=>b.onclick=()=>{ const t=teams.find(x=>x.id===b.dataset.rec); t.recruit.open=!t.recruit.open; drawMatch(); saveTeams(t,t.recruit.open?'모집을 열었습니다':'모집을 마감했습니다'); });
  qsa('[data-req]').forEach(b=>b.onclick=()=>{ const t=teams.find(x=>x.id===b.dataset.req);
    formModal({title:`'${t.name}' 팀에 지원`,meta:`팀장 ${t.leader}, ${(t.recruit.need||[]).join(', ')||'역할 자유'}`,submit:'지원 보내기',
      fields:[{k:'msg',label:'팀장에게 한마디',type:'textarea',value:myReq[t.id]||'',placeholder:'할 수 있는 것, 해 보고 싶은 것',max:500}],
      onSubmit:async v=>{ const msg=v.msg||'같이 하고 싶습니다!'; await api('/teams/'+encodeURIComponent(t.id)+'/requests',{msg});
        t.requests=(t.requests||[]).filter(r=>r.name!==USER.name); t.requests.push({name:USER.name,msg,at:iso(today())}); myReq[t.id]=msg; store.set('myreq',myReq); drawMatch(); toast(`${t.leader} 님에게 지원을 보냈습니다`); }}); });
  qsa('[data-unreq]').forEach(b=>b.onclick=async()=>{ const t=teams.find(x=>x.id===b.dataset.unreq); t.requests=t.requests.filter(r=>r.name!==USER.name); delete myReq[t.id]; drawMatch(); await saveTeams(t,'지원을 취소했습니다'); });
  $$('poolSum').textContent=`팀 구함 ${pool.length}명`;
  const myT=teams.find(t=>isLeader(t)&&t.recruit&&t.recruit.open&&t.members.length<t.cap), sentTo=n=>myT&&sentInv.find(i=>i.team===myT.id&&i.name===n);
  $$('poolList').innerHTML=pool.map(p=>`<div><h3 class="h4">${E(p.name)} <span class="meta">${E(p.gen||'')}, ${E(p.track)}</span></h3><p class="code" style="font-size:12.5px">${E(p.skills)}</p>${p.note?`<p>${E(p.note)}</p>`:''}${myT&&p.name!==USER.name?(sentTo(p.name)?`<div class="acts2"><span class="meta">'${E(myT.name)}' 초대 보냄</span><button type="button" class="btn xs ghost" data-uninv="${sentTo(p.name).id}">취소</button></div>`:`<div><button type="button" class="btn xs line" data-inv="${E(p.name)}">'${E(myT.name)}'에 초대</button></div>`):''}</div>`).join('')||'<p class="empty">팀 구하는 사람이 없습니다</p>';
  qsa('[data-inv]',$$('poolList')).forEach(b=>b.onclick=async()=>{ const n=b.dataset.inv; b.disabled=true; let r;
    try{ r=await api('/teams/'+encodeURIComponent(myT.id)+'/invite',{name:n}); }catch(_){ b.disabled=false; return; }
    sentInv.push({id:r.id,team:myT.id,name:n,at:todayISO}); drawMatch(); toast(`${n} 님에게 '${myT.name}' 초대를 보냈습니다. 수락하면 팀에 들어옵니다`); });
  qsa('[data-uninv]',$$('poolList')).forEach(b=>b.onclick=async()=>{ b.disabled=true; if(await cancelInvite(+b.dataset.uninv)) drawMatch(); else b.disabled=false; });
  if(ADMIN) drawFmAdmin(); }
$$('poolJoin').onclick=()=>{ const me=pool.find(p=>p.name===USER.name);
  formModal({title:'팀 구함 등록',meta:`${F.title}. 팀장들이 보고 초대할 수 있습니다`,submit:me?'수정':'등록',
    fields:[{k:'skills',label:'할 수 있는 것',value:me?.skills||'',placeholder:'예) React, Figma',max:200,required:true,need:'할 수 있는 기술을 적어 주세요'},
      {k:'note',label:'한마디',value:me?.note||'',placeholder:'예) 프론트 맡고 싶습니다',max:200}],
    onSubmit:async v=>{ await api('/pool',v); pool=pool.filter(p=>p.name!==USER.name); pool.unshift({name:USER.name,gen:USER.gen,track:USER.track,...v}); drawMatch(); toast(me?'수정했습니다':'등록했습니다'); }}); };
$$('tmCreate').onclick=()=>formModal({title:'팀 만들기',meta:`${F.title}, ${F.min}~${F.max}명`,submit:'만들기',
  fields:[{k:'name',label:'팀 이름',max:20,required:true,check:v=>teams.some(t=>t.name===v)?'같은 이름의 팀이 있습니다':null},
    {k:'idea',label:'아이디어 한 줄',max:80},
    {k:'need',label:'구하는 역할',hint:'쉼표로 나눕니다',placeholder:'예) 백엔드, 디자인',max:100,half:true},
    {k:'cap',label:'정원',type:'select',value:F.max,options:Array.from({length:F.max-F.min+1},(_,k)=>[F.min+k,`${F.min+k}명`]),half:true,required:true}],
  onSubmit:async v=>{ const t={id:'t'+Date.now().toString(36),name:v.name,kind:'hackathon',desc:'해커톤 팀',repo:'',leader:USER.name,members:[USER.name],cap:+v.cap,
      recruit:{open:true,need:v.need.split(/[,/]/).map(x=>x.trim()).filter(Boolean),idea:v.idea},requests:[],cards:[],
      events:[],pages:[{id:'p1',parent:null,icon:'bulb',title:'아이디어',by:USER.name,at:nowStr(),blocks:[{t:'p',x:v.idea},{t:'h2',x:'할 일'},{t:'todo',x:'팀원 모으기',d:false}]}]};
    try{ await api('/teams/'+t.id,t,'PUT'); }catch(_){ return false; }
    teams.push(t); pool=pool.filter(p=>p.name!==USER.name); drawMatch(); toast(`'${v.name}' 팀을 만들었습니다. 팀 공간에서 문서를 써 보세요`); }});
/* 운영진: 남은 사람 자동 편성 제안 */
function drawFmAdmin(){ const open=teams.filter(t=>t.kind==='hackathon'&&t.members.length<t.cap), none=pool.length;
  $$('fmAdmin').innerHTML=`<div class="ph"><h2>자동 편성 (운영진)</h2><span class="meta">팀 없는 ${none}명, 빈자리 ${open.reduce((s,t)=>s+t.cap-t.members.length,0)}개</span></div>
    <p class="sub">팀을 못 구한 사람을 빈자리가 있는 팀에 나눠 넣는 안을 만듭니다. 팀이 '구함'으로 적은 역할과 트랙이 맞는 곳을 먼저 채우고, 인원이 적은 팀부터 채웁니다.</p>
    <div class="acts2" style="margin-top:14px"><button class="btn sm line" id="autoPlan" type="button" ${!none?'disabled':''}>편성안 만들기</button></div><div id="planBox" style="margin-top:14px"></div>`;
  $$('autoPlan').onclick=()=>{ const slots=teams.filter(t=>t.kind==='hackathon').map(t=>({t,n:t.members.length,add:[]}));
    const fit=(p,s)=>{ const need=(s.t.recruit.need||[]).join(' '); return (/AI/.test(need)&&p.track==='AI'?2:0)+(/백엔드|프론트|웹/.test(need)&&p.track==='Web'?2:0)+(/앱|모바일/.test(need)&&p.track==='App'?2:0)+(/게임|유니티/.test(need)&&p.track==='Game'?2:0)+(s.t.members.some(n=>memberInfo(n).track===p.track)?0:1); };
    const plan=[], left=[];
    pool.forEach(p=>{ const c=slots.filter(s=>s.n+s.add.length<s.t.cap).sort((a,b)=>fit(p,b)-fit(p,a)||(a.n+a.add.length)-(b.n+b.add.length))[0]; if(c){ c.add.push(p); plan.push([p,c.t]); } else left.push(p); });
    /* 남은 사람이 최소 인원 이상이면 새 팀 */
    const newTeams=[]; while(left.length>=F.min){ newTeams.push(left.splice(0,F.max)); }
    $$('planBox').innerHTML=`<table class="t"><tr><th>이름</th><th>트랙</th><th>배정 팀</th></tr>${plan.map(([p,t])=>`<tr><td>${E(p.name)}</td><td class="m">${E(p.track)}</td><td>${E(t.name)}</td></tr>`).join('')}${newTeams.map((g,k)=>g.map(p=>`<tr><td>${E(p.name)}</td><td class="m">${E(p.track)}</td><td>새 팀 ${k+1}</td></tr>`).join('')).join('')}${left.map(p=>`<tr><td>${E(p.name)}</td><td class="m">${E(p.track)}</td><td class="meta">자리 없음</td></tr>`).join('')}</table>
      <div class="acts2" style="margin-top:14px"><button class="btn sm solid" id="applyPlan" type="button">이대로 편성</button><span class="meta">적용하면 각 팀 멤버에 바로 들어갑니다</span></div>`;
    $$('applyPlan').onclick=()=>{ plan.forEach(([p,t])=>t.members.push(p.name)); newTeams.forEach((g,k)=>teams.push({id:'auto'+Date.now()+k,name:`새 팀 ${k+1}`,kind:'hackathon',desc:'해커톤 팀 (자동 편성)',repo:'',leader:g[0].name,members:g.map(p=>p.name),cap:F.max,recruit:{open:false,need:[],idea:''},requests:[],cards:[],events:[],pages:[{id:'p1',parent:null,icon:'bulb',title:'아이디어',by:USER.name,at:nowStr(),blocks:[{t:'p',x:''}]}]}));
      const moved=new Set([...plan.map(x=>x[0].name),...newTeams.flat().map(p=>p.name)]); pool=pool.filter(p=>!moved.has(p.name)); store.set('pool',pool);
      const touched=new Set([...plan.map(x=>x[1])]); teams.forEach(t=>{ if(t.members.length>=t.cap&&t.recruit) t.recruit.open=false; if(t.id.startsWith('auto')) touched.add(t); });
      drawMatch(); relayout(); Promise.all([...touched].map(t=>saveTeams(t))).then(r=>{ const bad=r.filter(x=>!x).length; toast(bad?`${touched.size-bad}개 팀은 저장했지만 ${bad}개 팀은 저장하지 못했습니다`:`${moved.size}명을 편성했습니다`,bad?'err':undefined); }); }; relayout(); }; }

RENDER.team=drawTeam; RENDER.match=drawMatch;
initRouter(views);
