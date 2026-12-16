/* 원래 views/partials/signup/script.html 안에 있던 스크립트 */
/* 계정 만들기 */
const SU=CONFIG.signup, f=$$('suForm');
$$('suHelp').textContent=SU.help; $$('suTerms').textContent=SU.terms;

const v=id=>$$(id).value.trim();
const RULES={
  id:()=>!/^\d{5}$/.test(v('suId'))?'학번 5자리를 입력하세요.':'',
  name:()=>!v('suName')?'이름을 입력하세요.':'',
  email:()=>!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('suEmail'))?'이메일 형식을 확인해 주세요.':'',
  password:()=>$$('suPw').value.length<8?'비밀번호는 8자 이상이어야 합니다.':'',
  password2:()=>$$('suPw2').value!==$$('suPw').value?'비밀번호가 서로 다릅니다.':''
};
function mark(n,m){ const l=qs(`[data-f="${n}"]`); if(!l) return; l.classList.toggle('bad',!!m); qs('.msg',l).textContent=m||''; }
function check(){ let first=null; Object.entries(RULES).forEach(([n,fn])=>{ const m=fn(); mark(n,m); if(m&&!first) first=n; }); return first; }
f.addEventListener('input',e=>{ const l=e.target.closest('[data-f]'); if(l&&l.classList.contains('bad')) mark(l.dataset.f,RULES[l.dataset.f]()); });
$$('suId').addEventListener('input',e=>{ e.target.value=e.target.value.replace(/\D/g,'').slice(0,5); });
$$('pwT').onclick=()=>{ const p=$$('suPw'), s=p.type==='password'; p.type=s?'text':'password'; $$('pwT').textContent=s?'숨김':'보기'; p.focus(); };
function fail(m){ $$('suErr').textContent=m; const p=$$('panel'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); }

f.addEventListener('submit',async e=>{ e.preventDefault(); $$('suErr').textContent='';
  const bad=check(); if(bad){ fail('입력한 내용을 확인해 주세요.'); qs(`[data-f="${bad}"] input`).focus(); return; }
  if(!$$('suAgree').checked){ fail('개인정보 수집 및 이용에 동의해 주세요.'); return; }
  const btn=$$('suBtn'); btn.classList.add('loading'); btn.querySelector('.bt').textContent='만드는 중';
  try{ const r=await fetch(SU.action,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},credentials:'same-origin',
      body:JSON.stringify({type:qs('[name=type]:checked').value,id:v('suId'),name:v('suName'),email:v('suEmail'),password:$$('suPw').value,agree:true})});
    let res={}; try{ res=await r.json(); }catch(_){}
    if(!r.ok||res.ok===false){ if(res.field){ mark(res.field,res.message); qs(`[data-f="${res.field}"] input`)?.focus(); } throw new Error(res.message||'계정을 만들지 못했습니다.'); }
    FX.celebrate(btn,.9); toast('계정을 만들었습니다'); setTimeout(()=>location.href=res.redirect||CONFIG.routes.home,500);
  }catch(err){ btn.classList.remove('loading'); btn.querySelector('.bt').textContent='계정 만들기'; fail(err.message||'서버에 연결할 수 없습니다.'); } });
/* 지원서를 막 낸 사람: 학번, 이름, 이메일을 미리 채움 */
let pre=null; try{ pre=JSON.parse(sessionStorage.getItem('bada_signup_prefill')||'null'); sessionStorage.removeItem('bada_signup_prefill'); }catch(_){}
if(pre){ if(/^\d{5}$/.test(pre.id||'')) $$('suId').value=pre.id; if(pre.name) $$('suName').value=pre.name; if(pre.email) $$('suEmail').value=pre.email;
  const ap=qs('[name=type][value=applicant]'); if(ap) ap.checked=true; $$('suPw').focus(); }
else $$('suId').focus();
