/* 패널형 화면 공통: 토스트, 모달, 화면 라우터, 저장소. sea-script 뒤에 둘 것 */
/* 원래 views/partials/common/app-core.html 안에 있던 스크립트 */
/* APP 공통 */
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const qs=(s,r=document)=>r.querySelector(s), qsa=(s,r=document)=>[...r.querySelectorAll(s)];
/* 페이지마다 화면 조각이 달라서, 없는 요소를 찾으면 null 대신 빈 요소를 돌려줌 (오류로 멈추지 않게) */
const $$=id=>document.getElementById(id)||document.createElement('textarea');
const DAY=['일','월','화','수','목','금','토'];
const pad=n=>String(n).padStart(2,'0');
const D=s=>s instanceof Date?s:new Date(String(s).length<=10?s+'T00:00:00':s);
const fmtD=s=>{ const d=D(s); return `${d.getMonth()+1}.${pad(d.getDate())} (${DAY[d.getDay()]})`; };
const fmtDT=s=>{ const d=D(s); return `${fmtD(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const today=()=>{ const d=new Date(); d.setHours(0,0,0,0); return d; };
const dday=s=>{ const n=Math.round((D(String(s).slice(0,10))-today())/864e5); return n===0?'D-DAY':n>0?'D-'+n:'D+'+(-n); };
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
/* toast(문구, 'err'): 실패는 색을 바꾸고 더 오래 보여 줌 */
function toast(m,kind){ const t=$$('toast'), err=kind==='err'; t.textContent=m; t.classList.toggle('err',err); t.setAttribute('role',err?'alert':'status'); t.classList.add('on'); clearTimeout(toast.t); toast.t=setTimeout(()=>t.classList.remove('on'),err?6500:2600); }
const ERR_MSG={401:'로그인이 만료되었습니다. 다시 로그인해 주세요.',403:'이 작업을 할 권한이 없습니다.',404:'이미 지워졌거나 없는 항목입니다.',413:'내용이 너무 큽니다. 나눠서 저장해 주세요.',429:'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'};
const errMsg=e=>e.srv?e.message:ERR_MSG[e.status]||(e.status>=500?'서버에 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.':'서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
/* 모달: openModal({title, meta, body(html), actions:[{label, cls, onClick(box) -> false면 안 닫힘}]}) */
let modalOpener=null;
function openModal(o){ const m=$$('modal'), b=qs('.box',m); b.className='box'+(o.cls?' '+o.cls:'');
  if(!m.classList.contains('on')) modalOpener=document.activeElement;
  b.innerHTML=`<h3 id="modalT">${E(o.title)}</h3>${o.meta?`<span class="meta">${E(o.meta)}</span>`:''}<div class="body">${o.body||''}</div><div class="foot2"></div>`;
  const f=qs('.foot2',b); (o.actions||[{label:'닫기',cls:'line'}]).forEach(a=>{ const x=document.createElement('button'); x.type='button'; x.className='btn sm '+(a.cls||'line'); x.textContent=a.label;
    x.onclick=async()=>{ if(x.disabled) return; x.disabled=true; let r; try{ r=a.onClick&&(await a.onClick(b)); }finally{ x.disabled=false; } if(r===false) return; closeModal(); }; f.appendChild(x); });
  clearTimeout(closeModal.t); requestAnimationFrame(()=>m.classList.add('on')); setTimeout(()=>{ const i=qs('input:not([readonly]),textarea,select',b)||(qs('.foot2 .solid.danger',b)?[...qsa('.foot2 button',b)].find(x=>!x.classList.contains('danger')):null)||qs('.foot2 button:last-child',b); if(i) i.focus(); },120); }
/* 닫으면 모달을 연 버튼으로 포커스를 돌려줌 */
function closeModal(){ const m=$$('modal'); if(!m.classList.contains('on')) return; m.classList.remove('on');
  const o=modalOpener; modalOpener=null; if(o&&o.isConnected&&o.focus) o.focus({preventScroll:true}); }
$$('modal').addEventListener('click',e=>{ if(e.target.id==='modal') closeModal(); });
addEventListener('keydown',e=>{ const m=$$('modal'); if(!m.classList.contains('on')) return;
  if(e.key==='Escape'){ closeModal(); return; }
  /* Tab 은 모달 안에서만 돎 */
  if(e.key==='Tab'){ const f=qsa('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[contenteditable=true],[tabindex]:not([tabindex="-1"])',m).filter(x=>x.offsetParent!==null); if(!f.length) return;
    const a=f[0], z=f[f.length-1]; if(e.shiftKey&&document.activeElement===a){ e.preventDefault(); z.focus(); } else if(!e.shiftKey&&document.activeElement===z){ e.preventDefault(); a.focus(); } } });

/* 추가, 수정 양식은 모두 formModal 로 (모양, 필수 표시, 오류 위치를 통일)
   formModal({title, meta, submit:'저장', fields:[{k, label, type:'text'|'number'|'select'|'textarea'|'check', value, hint, placeholder,
     required, half, max, mono, readonly, options:[[값,이름]], check:(v,all)=>오류문구}], before, after(html), danger:{label,onClick}, onOpen(box), onSubmit:async(값들)=>false면 안 닫힘})
   서버가 {field, message} 로 답하면 그 칸 아래에 오류가 뜸 */
const CK_SVG='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.8"/></svg>';
function formModal(o){ const F=o.fields||[];
  const field=f=>{ const id='ff_'+f.k, v=f.value??'', ph=f.placeholder?` placeholder="${E(f.placeholder)}"`:'', mx=f.max?` maxlength="${f.max}"`:'';
    if(f.type==='check') return `<label class="cbx ff ffc" data-k="${f.k}"><input type="checkbox" id="${id}" ${v?'checked':''}><span class="box">${CK_SVG}</span><span>${E(f.label)}${f.hint?` <small>${E(f.hint)}</small>`:''}</span></label>`;
    const ctl=f.type==='select'?`<select class="in" id="${id}">${f.options.map(([val,l])=>`<option value="${E(val)}" ${String(val)===String(v)?'selected':''}>${E(l)}</option>`).join('')}</select>`
      :f.type==='textarea'?`<textarea class="in" id="${id}" rows="${f.rows||3}"${mx}${ph}>${E(v)}</textarea>`
      :`<input class="in${f.mono?' mono':''}" id="${id}" type="${f.type||'text'}" value="${E(v)}"${mx}${ph}${f.readonly?' readonly':''}${f.inputmode?` inputmode="${f.inputmode}"`:''} autocomplete="off">`;
    return `<label class="f ff${f.half?' half':''}" data-k="${f.k}"><span class="ffl">${E(f.label)}${f.required?'':'<em>선택</em>'}${f.hint?`<small>${E(f.hint)}</small>`:''}</span>${ctl}<b class="ff-err" aria-live="polite"></b></label>`; };
  openModal({title:o.title,meta:o.meta,cls:('m-form '+(o.cls||'')).trim(),body:`${o.before||''}<div class="ffs">${F.map(field).join('')}</div>${o.after||''}`,
    actions:[...(o.danger?[{label:o.danger.label,cls:'ghost danger',onClick:()=>{ setTimeout(o.danger.onClick,250); }}]:[]),{label:'취소',cls:'ghost'},
      {label:o.submit||'저장',cls:'solid',onClick:async b=>{ qsa('.ff.bad',b).forEach(x=>{ x.classList.remove('bad'); const i=qs('[aria-invalid]',x); if(i) i.setAttribute('aria-invalid','false'); });
        const val={}; for(const f of F){ const el=qs('#ff_'+f.k,b); val[f.k]=f.type==='check'?el.checked:f.type==='number'?(el.value===''?null:+el.value):el.value.trim(); }
        for(const f of F){ const m=f.required&&(val[f.k]===''||val[f.k]==null)?(f.need||`${f.label} 칸을 채워 주세요`):f.check?f.check(val[f.k],val):null; if(m){ ffErr(b,f.k,m); return false; } }
        try{ return await o.onSubmit(val,b); }catch(e){ if(e.field) ffErr(b,e.field,e.message); else if(!e.srv&&!(e instanceof TypeError)&&e.message) toast(e.message); return false; } }}]});
  const b=qs('#modal .box'); if(o.onOpen) o.onOpen(b); return b; }
function ffErr(b,k,m){ const l=qs(`.ff[data-k="${k}"]`,b); if(!l){ toast(m); return; } l.classList.add('bad'); const e=qs('.ff-err',l); if(e){ e.textContent=m; e.id='fe_'+k; } const i=qs('input,select,textarea',l); if(i){ i.setAttribute('aria-invalid','true'); if(e) i.setAttribute('aria-describedby',e.id); i.focus(); } }
/* 지우기, 내보내기 같은 되돌리기 어려운 일 확인 */
function confirmModal(o){ openModal({title:o.title,meta:o.meta,body:o.body?`<p>${E(o.body)}</p>`:'',
  actions:o.ok===false?[{label:'닫기',cls:'ghost'}]:[{label:'취소',cls:'ghost'},{label:o.ok||'확인',cls:'solid'+(o.danger?' danger':''),onClick:async()=>{ try{ return await o.onOk(); }catch(_){ return false; } }}]}); }
/* 저장소: 이 브라우저(localStorage)에는 화면 상태(읽음, 선택한 탭 등)만. 서버 데이터 항목은 저장값을 무시 */
const LIVE=true, SERVER_KEYS=['notices','asg','teams2','apps','pool','joined','myq','myreq','ivreq','codelog'];
const store={ k:'bada_'+PAGE+'_', get(n,d){ if(LIVE&&SERVER_KEYS.includes(n)) return d; try{ const v=localStorage.getItem(this.k+n); return v?JSON.parse(v):d; }catch(e){ return d; } },
  set(n,v){ try{ localStorage.setItem(this.k+n,JSON.stringify(v)); }catch(e){} } };
async function api(path,body,method){
  try{ const r=await fetch(CONFIG.api+path,{method:method||(body?'POST':'GET'),headers:{'Content-Type':'application/json'},credentials:'same-origin',body:body?JSON.stringify(body):undefined});
    if(!r.ok){ const j=await r.json().catch(()=>({})); throw Object.assign(new Error(j.message||r.status),{srv:!!j.message,field:j.field,status:r.status}); } return await r.json().catch(()=>({})); }
  catch(e){ if(!e.field) toast(errMsg(e),'err'); throw e; } }
/* 화면 라우터
   서버가 화면마다 다른 페이지(/notice, /calendar 등)를 렌더하면 페이지에 section.view 가 하나만 있고, 그 화면을 보여 줌.
   한 페이지에 여러 화면이 다 들어 있으면 예전처럼 #해시로 전환. 주소는 CONFIG.paths 에서 바꿈 */
let VIEWS=[], CUR=null;
const PATHS=CONFIG.paths||{}, SINGLE=qsa('.view').length===1;
const viewNow=()=>CUR;
const viewOfHref=h=>{ if(!h) return null; if(h[0]==='#') return h.slice(1); const e=Object.entries(PATHS).find(([,p])=>p===h); return e?e[0]:null; };
function route(){ let v;
  if(SINGLE){ v=qs('.view').dataset.view; if(!VIEWS.includes(v)){ location.replace(PATHS[VIEWS[0]]||'/'); return; } }
  else { const want=location.hash.slice(1)||VIEWS[0]; v=VIEWS.includes(want)?want:VIEWS[0]; }
  CUR=v; qsa('.view').forEach(s=>s.classList.toggle('on',s.dataset.view===v));
  qsa('.menu a').forEach(a=>a.classList.toggle('on',viewOfHref(a.getAttribute('href'))===v));
  { const cur=qs('.menu a.on'); if(cur) document.title=cur.textContent.trim()+' · BADA'; }
  $$('menu').classList.remove('open'); $$('burger').setAttribute('aria-expanded','false'); if(RENDER[v]) RENDER[v]();
  requestAnimationFrame(()=>requestAnimationFrame(()=>{ if(typeof relayout==='function') relayout(); })); }
function initRouter(views){ VIEWS=views;
  qsa('.menu a').forEach(a=>{ const v=viewOfHref(a.getAttribute('href')); a.hidden=!views.includes(v); if(!SINGLE&&v) a.setAttribute('href','#'+v); });
  if(!SINGLE) addEventListener('hashchange',()=>{ route(); scrollTo({top:0}); }); route(); }
/* 본문의 #notice 같은 링크: 그 화면이 이 페이지에 없으면 해당 주소로 이동 */
document.addEventListener('click',e=>{ const a=e.target.closest&&e.target.closest('a[href^="#"]'); if(!a||!SINGLE) return;
  const v=a.getAttribute('href').slice(1); if(PATHS[v]&&v!==CUR){ e.preventDefault(); location.href=PATHS[v]; } });
$$('burger').onclick=()=>{ const o=$$('menu').classList.toggle('open'); $$('burger').setAttribute('aria-expanded',o); };
document.querySelectorAll('[data-r]').forEach(a=>{ if(CONFIG.routes[a.dataset.r]) a.href=CONFIG.routes[a.dataset.r]; });
const _now=new Date(); $$('hdate').textContent=`${_now.getFullYear()}.${pad(_now.getMonth()+1)}.${pad(_now.getDate())} (${DAY[_now.getDay()]})`;

/* 성공 애니메이션 (체크 + 물결 + 축하 알갱이) */
function successHTML(){ return `<div class="sx" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="wave" cx="60" cy="60" r="52"/><circle class="wave b" cx="60" cy="60" r="52"/><circle class="wave c" cx="60" cy="60" r="52"/><circle class="fill" cx="60" cy="60" r="52"/><circle class="ring" cx="60" cy="60" r="52"/><path class="ck" d="M37 62 L53 77 L84 45"/></svg></div>`; }
function playSuccess(root){ const sx=qs('.sx',root); qsa('.up',root).forEach((e,i)=>e.style.animationDelay=(1.25+i*.12)+'s'); if(sx) setTimeout(()=>FX.celebrate(sx,1.2),1150); }
