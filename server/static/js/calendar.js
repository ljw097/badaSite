/* 원래 views/partials/calendar/script.html 안에 있던 스크립트 */
/* 공개 일정 */
const TYPE={info:'설명회',event:'행사',due:'마감',interview:'면접',result:'발표'};
const todayISO=iso(today());
let calM=new Date(today().getFullYear(),today().getMonth(),1), calSel=null;
const evRow=e=>`<div class="ev ty-${e.type}"><div class="when"><b>${fmtD(e.date).split(' ')[0]}</b>${DAY[D(e.date).getDay()]} ${e.time||'종일'}</div><div><h4>${E(e.title)}</h4><p class="meta">${E(e.place||'')}${e.desc?(e.place?', ':'')+E(e.desc):''}</p></div><span class="tag">${TYPE[e.type]||''}</span></div>`;
function drawCal(){
  $$('calTitle').textContent=`${calM.getFullYear()}년 ${calM.getMonth()+1}월`;
  const start=new Date(calM); start.setDate(1-calM.getDay()); const cells=DAY.map(d=>`<div class="dh">${d}</div>`);
  for(let i=0;i<42;i++){ const d=new Date(start); d.setDate(start.getDate()+i); const k=iso(d); if(i>=35&&d.getMonth()!==calM.getMonth()) break;
    const evs=CAL.filter(e=>e.date===k).sort((a,b)=>(a.time||'').localeCompare(b.time||''));
    cells.push(`<button type="button" class="d ${d.getMonth()!==calM.getMonth()?'out':''} ${k===todayISO?'today':''} ${k===calSel?'sel':''}" data-d="${k}"><span class="n">${d.getDate()}</span>${evs.map(e=>`<span class="e ty-${e.type}">${E(e.title)}</span>`).join('')}</button>`); }
  $$('cal').innerHTML=cells.join('');
  qsa('#cal .d').forEach(b=>b.onclick=()=>{ calSel=calSel===b.dataset.d?null:b.dataset.d; drawCal(); });
  $$('calLegend').innerHTML=Object.entries(TYPE).map(([k,v])=>`<span class="ty ty-${k}"><i></i>${v}</span>`).join('');
  const ym=iso(calM).slice(0,7), list=CAL.filter(e=>calSel?e.date===calSel:e.date.startsWith(ym)).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
  $$('calDayT').textContent=calSel?fmtD(calSel):'이번 달 일정';
  $$('calList').innerHTML=list.map(evRow).join('')||'<p class="empty">일정이 없습니다</p>';
  if(typeof relayout==='function') relayout(); }
$$('calPrev').onclick=()=>{ calM.setMonth(calM.getMonth()-1); calSel=null; drawCal(); };
$$('calNext').onclick=()=>{ calM.setMonth(calM.getMonth()+1); calSel=null; drawCal(); };
$$('calToday').onclick=()=>{ calM=new Date(today().getFullYear(),today().getMonth(),1); calSel=todayISO; drawCal(); };
$$('calIcs').onclick=()=>{ const ym=iso(calM).slice(0,7), ev=CAL.filter(e=>e.date.startsWith(ym));
  const st=e=>e.date.replace(/-/g,'')+'T'+(e.time||'09:00').replace(':','')+'00';
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BADA//calendar//KO',...ev.flatMap((e,i)=>['BEGIN:VEVENT',`UID:bada-pub-${e.date}-${i}@bada`,`DTSTART;TZID=Asia/Seoul:${st(e)}`,`SUMMARY:${e.title}`,e.place?`LOCATION:${e.place}`:'','END:VEVENT'].filter(Boolean)),'END:VCALENDAR'].join('\r\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([ics],{type:'text/calendar'})); a.download=`bada-${ym}.ics`; a.click(); toast(`${ev.length}개 일정을 내려받았습니다`); };
const nx=CAL.filter(e=>e.date>=todayISO).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')))[0];
if(nx){ $$('nextT').textContent=`${nx.title} (${dday(nx.date)})`; $$('nextS').textContent=`${fmtD(nx.date)} ${nx.time||''}${nx.place?', '+nx.place:''}`; }
else { $$('nextT').textContent='예정된 일정이 없습니다'; }
drawCal();
