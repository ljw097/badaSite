/* 원래 views/partials/security/script.html 안에 있던 스크립트 */
/* /security 화면. 기록에 들어 있는 주소, UA, 리퍼러는 밖에서 들어온 값이라 모두 E() 로 */
document.title='접속 기록과 차단 · BADA';
const SAPI='/api/security';
const KIND={scan:'취약점 찾기',flood:'요청 폭주',csrf:'다른 사이트에서 보낸 요청',challenge:'브라우저 확인 실패',nochallenge:'확인 없이 보낸 요청','fp-hop':'IP 바꿔 가며 접속',
  'dup-signup':'같은 브라우저로 여러 번 가입','dup-apply':'같은 브라우저로 여러 번 지원','login-fail':'로그인 실패',block:'운영진 차단',unblock:'차단 풀기'};
const FLAG={scan:'찾기',blocked:'차단됨',nochallenge:'미확인',deny:'거절'};
const kname=k=>KIND[k]||k;
let hours=24, tab='sum', logQ={}, logLast=0, evKind='';
const sget=async(p,q)=>{ const u=new URL(SAPI+p,location.origin); Object.entries(q||{}).forEach(([k,v])=>{ if(v!==''&&v!=null) u.searchParams.set(k,v); });
  const r=await fetch(u,{credentials:'same-origin'}); const j=await r.json().catch(()=>({})); if(!r.ok){ toast(j.message||'불러오지 못했습니다'); throw new Error(r.status); } return j; };
const sapi=async(p,body,method)=>{ const r=await fetch(SAPI+p,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({})); if(!r.ok) throw Object.assign(new Error(j.message||r.status),{field:j.field}); return j; };
const num=n=>Number(n||0).toLocaleString('ko-KR');
const empty=(cols,m)=>`<tr class="empty-row"><td colspan="${cols}">${E(m)}</td></tr>`;
const ipLink=ip=>`<a href="#" class="f m" data-ip="${E(ip)}">${E(ip)}</a>`;
const fpLink=fp=>fp?`<a href="#" class="f m" data-fp="${E(fp)}" title="${E(fp)}">${E(fp.slice(0,10))}</a>`:'<span class="dim">-</span>';

function show(t){ tab=t; qsa('#secTab button').forEach(b=>b.classList.toggle('on',b.dataset.t===t)); qsa('.secp').forEach(s=>s.hidden=s.dataset.t!==t);
  $$('secHours').hidden=t!=='sum'; ({sum:drawSum,logs:()=>drawLogs(false),events:drawEvents,blocks:drawBlocks,fps:drawFps})[t](); }
qsa('#secTab button').forEach(b=>b.onclick=()=>show(b.dataset.t));
qsa('#secHours button').forEach(b=>b.onclick=()=>{ hours=+b.dataset.h; qsa('#secHours button').forEach(x=>x.classList.toggle('on',x===b)); drawSum(); });
document.addEventListener('click',e=>{ const a=e.target.closest('[data-ip],[data-fp],[data-go],[data-path]'); if(!a||!a.closest('.app')) return; e.preventDefault();
  if(a.dataset.go) return show(a.dataset.go);
  const f=$$('logForm'); f.reset(); if(a.dataset.ip) f.ip.value=a.dataset.ip; if(a.dataset.fp) f.fp.value=a.dataset.fp; if(a.dataset.path) f.path.value=a.dataset.path; logQ=Object.fromEntries(new FormData(f)); show('logs'); });

async function drawSum(){ const d=await sget('/summary',{hours}), t=d.total;
  $$('secStats').innerHTML=[[num(t.req),'요청'],[num(t.ips),'IP'],[num(t.fps),'브라우저'],[num(t.users),'로그인한 사람'],[num(t.flagged),'걸러낸 요청',t.flagged>0],[num(t.blocks),'지금 막힌 것',t.blocks>0]]
    .map(([v,l,w])=>`<div class="${w?'warn':''}"><b>${v}</b><span>${l}</span></div>`).join('');
  const n=Math.ceil(hours*60/d.bucket), by=new Map(d.series.map(s=>[s.b,s])), mx=Math.max(1,...d.series.map(s=>s.n));
  const lbl=i=>{ const x=new Date(Date.now()-(n-i)*d.bucket*60000); return hours>24?`${x.getMonth()+1}/${x.getDate()}`:`${pad(x.getHours())}:${pad(x.getMinutes())}`; };
  $$('secBars').innerHTML=Array.from({length:n},(_,i)=>{ const s=by.get(i)||{n:0,bad:0}; return `<i style="height:${s.n/mx*100}%" title="${lbl(i)} 요청 ${s.n}, 오류와 경고 ${s.bad}"><u style="height:${s.n?s.bad/s.n*100:0}%"></u></i>`; }).join('');
  $$('secBars').insertAdjacentHTML('afterend','');
  let x=$$('secBars').nextElementSibling; if(!x||!x.classList.contains('bars-x')){ x=document.createElement('div'); x.className='bars-x'; $$('secBars').after(x); }
  x.innerHTML=`<span>${lbl(0)}</span><span>${lbl(Math.floor(n/2))}</span><span>지금</span>`;
  $$('secIps').innerHTML='<tr><th>IP</th><th>요청</th><th>경고</th><th>오류</th><th>계정</th><th>마지막</th><th></th></tr>'+(d.topIps.length?d.topIps.map(r=>`<tr><td>${ipLink(r.ip)}</td><td class="m">${num(r.n)}</td>
    <td class="m">${r.flagged>0?`<span class="sc fl">${num(r.flagged)}</span>`:'0'}</td><td class="m">${num(r.errors)}</td><td class="m">${num(r.users)}</td><td class="m dim">${E(String(r.last).slice(5,16))}</td>
    <td class="act"><button type="button" data-blk-ip="${E(r.ip)}">막기</button></td></tr>`).join(''):empty(7,'이 기간에 들어온 요청이 없습니다'));
  $$('secPaths').innerHTML='<tr><th>주소</th><th>요청</th><th>오류</th></tr>'+(d.topPaths.length?d.topPaths.map(r=>`<tr><td class="p"><a href="#" class="f" data-path="${E(r.path)}">${E(r.path)}</a></td><td class="m">${num(r.n)}</td><td class="m">${num(r.errors)}</td></tr>`).join(''):empty(3,'기록 없음'));
  $$('secKinds').innerHTML=d.kinds.length?d.kinds.map(k=>`<a href="#" data-go="events">${E(kname(k.kind))}<b>${num(k.n)}</b></a>`).join(''):'<p class="note" style="margin:0">이 기간에는 경고가 없습니다.</p>';
  qsa('[data-blk-ip]').forEach(b=>b.onclick=()=>blockForm('ip',b.dataset.blkIp)); }

async function drawLogs(more){ const tb=$$('logTbl');
  const d=await sget('/logs',{...logQ,before:more?logLast:''});
  const head='<tr><th>시각</th><th>IP</th><th>요청</th><th>응답</th><th>ms</th><th>아이디</th><th>브라우저</th><th>경고</th></tr>';
  const rows=d.rows.map(r=>`<tr title="${E(r.ua||'')}${r.ref?`\n리퍼러: ${E(r.ref)}`:''}"><td class="m dim">${E(r.at.slice(5))}</td><td>${ipLink(r.ip)}</td>
    <td class="p"><span class="dim">${E(r.method)}</span> ${E(r.path)}</td><td><span class="sc s${String(r.status)[0]}">${r.status}</span></td><td class="m dim">${r.ms??''}</td>
    <td class="m">${r.uid?E(r.uid):'<span class="dim">-</span>'}</td><td>${fpLink(r.fp)}</td><td>${r.flag?`<span class="sc fl">${E(FLAG[r.flag]||r.flag)}</span>`:''}</td></tr>`).join('');
  if(more) tb.insertAdjacentHTML('beforeend',rows); else tb.innerHTML=head+(rows||empty(8,'조건에 맞는 기록이 없습니다'));
  if(d.rows.length) logLast=d.rows[d.rows.length-1].id; $$('logMore').hidden=!d.more; }
$$('logForm').onsubmit=e=>{ e.preventDefault(); logQ=Object.fromEntries(new FormData(e.target)); drawLogs(false); };
$$('logForm').onreset=()=>{ logQ={}; setTimeout(()=>drawLogs(false)); };
$$('logMore').onclick=()=>drawLogs(true);

async function drawEvents(){ const d=await sget('/events',{kind:evKind});
  const kinds=[...new Set([...(evKind?[evKind]:[]),...d.rows.map(r=>r.kind)])];
  $$('evKind').innerHTML=`<button class="${evKind?'':'on'}" data-k="">전체</button>`+kinds.map(k=>`<button class="${k===evKind?'on':''}" data-k="${E(k)}">${E(kname(k))}</button>`).join('');
  qsa('#evKind button').forEach(b=>b.onclick=()=>{ evKind=b.dataset.k; drawEvents(); });
  $$('evSum').textContent=d.rows.length?`최근 경고 ${d.rows.length}건`:'경고 없음';
  $$('evTbl').innerHTML='<tr><th>시각</th><th>종류</th><th>IP</th><th>브라우저</th><th>아이디</th><th>주소</th><th>내용</th><th></th></tr>'+(d.rows.length?d.rows.map(r=>`<tr><td class="m dim">${E(r.at)}</td><td>${E(kname(r.kind))}</td>
    <td>${ipLink(r.ip)}</td><td>${fpLink(r.fp)}</td><td class="m">${r.uid?E(r.uid):'<span class="dim">-</span>'}</td><td class="p">${E(r.path||'')}</td><td class="p">${E(r.detail||'')}</td>
    <td class="act"><button type="button" data-blk-ip="${E(r.ip)}">막기</button></td></tr>`).join(''):empty(8,'경고가 없습니다'));
  qsa('#evTbl [data-blk-ip]').forEach(b=>b.onclick=()=>blockForm('ip',b.dataset.blkIp)); }

async function drawBlocks(){ const d=await sget('/blocks'), act=d.rows.filter(r=>+r.active);
  $$('blSum').textContent=act.length?`지금 막힌 것 ${act.length}개`:'지금 막힌 IP, 브라우저가 없습니다';
  $$('blTbl').innerHTML='<tr><th>종류</th><th>대상</th><th>이유</th><th>언제까지</th><th>누가</th><th>걸린 때</th><th></th></tr>'+(d.rows.length?d.rows.map(r=>`<tr class="${+r.active?'':'off'}"><td>${r.kind==='ip'?'IP':'브라우저'}</td>
    <td>${r.kind==='ip'?ipLink(r.value):fpLink(r.value)}</td><td>${E(r.reason||'')}</td><td class="m">${+r.active?(r.until?E(r.until.slice(5)):'계속'):'풀림'}</td><td class="m">${r.by_uid?E(r.by_uid):'자동'}</td><td class="m dim">${E(r.at)}</td>
    <td class="act">${+r.active?`<button type="button" data-unb="${r.id}">풀기</button>`:''}</td></tr>`).join(''):empty(7,'차단 기록이 없습니다'));
  qsa('[data-unb]').forEach(b=>b.onclick=()=>{ const r=d.rows.find(x=>String(x.id)===b.dataset.unb);
    confirmModal({title:'차단을 푸시겠습니까?',meta:`${r.kind==='ip'?'IP':'브라우저'} ${r.value.slice(0,24)}`,body:'바로 다시 들어올 수 있습니다. 같은 행동을 하면 자동으로 다시 막힙니다.',ok:'풀기',
      onOk:async()=>{ try{ await sapi('/blocks/'+r.id,null,'DELETE'); }catch(e){ toast(e.message); throw e; } toast('차단을 풀었습니다'); drawBlocks(); }}); }); }
$$('blAdd').onclick=()=>blockForm('ip','');
function blockForm(kind,value){
  formModal({title:'접속 막기',meta:'막힌 곳에서는 모든 페이지가 403 으로 거절됩니다. 운영진 계정은 막혀도 들어올 수 있습니다',submit:'막기',
    fields:[{k:'kind',label:'종류',type:'select',value:kind,options:[['ip','IP'],['fp','브라우저 (fp)']],half:true,required:true},
      {k:'hours',label:'기간',type:'select',value:24,options:[[1,'1시간'],[6,'6시간'],[24,'하루'],[168,'일주일'],[720,'30일'],[0,'풀 때까지']],half:true,required:true},
      {k:'value',label:'대상',hint:'IP 또는 64자리 fp',value,mono:true,max:64,required:true},
      {k:'reason',label:'이유',hint:'기록에 남습니다',placeholder:'예) 로그인 무차별 대입',max:200}],
    onSubmit:async v=>{ try{ await sapi('/blocks',{...v,hours:+v.hours},'POST'); }catch(e){ e.field=e.field||'value'; throw e; } toast('막았습니다'); if(tab==='blocks') drawBlocks(); else if(tab==='sum') drawSum(); }}); }

async function drawFps(){ const d=await sget('/fps');
  $$('fpTbl').innerHTML='<tr><th>fp</th><th>계정</th><th>요청</th><th>마지막 IP</th><th>처음</th><th>마지막</th><th>화면, 시간대</th><th></th></tr>'+(d.rows.length?d.rows.map(r=>{ const i=typeof r.info==='string'?JSON.parse(r.info||'{}'):(r.info||{});
    return `<tr title="${E(r.ua||'')}"><td>${fpLink(r.fp)}</td><td class="uid-list">${r.uids.length?`${r.uids.length>1?`<span class="sc fl">${r.uids.length}</span> `:''}${r.uids.map(E).join(', ')}`:'<span class="dim">-</span>'}</td>
    <td class="m">${num(r.hits)}</td><td>${r.last_ip?ipLink(r.last_ip):''}</td><td class="m dim">${E(r.first)}</td><td class="m dim">${E(r.last)}</td><td class="dim">${E([i.scr,i.tz,i.lang].filter(Boolean).join(', '))}</td>
    <td class="act"><button type="button" data-blk-fp="${E(r.fp)}">막기</button></td></tr>`; }).join(''):empty(8,'아직 확인된 브라우저가 없습니다'));
  qsa('[data-blk-fp]').forEach(b=>b.onclick=()=>blockForm('fp',b.dataset.blkFp)); }

show('sum');
