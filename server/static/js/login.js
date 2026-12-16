/* 원래 views/partials/login/script.html 안에 있던 스크립트 */
/* 로그인 */
const L=CONFIG.login;
const f=$$('lgForm'); f.action=L.action; $$('lgIdLabel').textContent=L.idLabel; $$('lgId').placeholder=L.idPlaceholder; $$('lgHelp').textContent=L.help;
if(L.signup){ $$('lgSignup').href=L.signup; $$('lgSignup').hidden=false; }
const ERR={1:'아이디 또는 비밀번호가 맞지 않습니다.',locked:'로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',expired:'로그인이 만료되었습니다. 다시 로그인해 주세요.'};
const qe=Q.get('error'); if(qe) $$('lgErr').textContent=ERR[qe]||ERR[1];
try{ const last=localStorage.getItem('bada_login_id'); if(last){ $$('lgId').value=last; $$('lgRem').checked=true; } }catch(e){}
(qe||$$('lgId').value?$$('lgPw'):$$('lgId')).focus();
$$('pwT').onclick=()=>{ const p=$$('lgPw'), s=p.type==='password'; p.type=s?'text':'password'; $$('pwT').textContent=s?'숨김':'보기'; p.focus(); };
function fail(m){ $$('lgErr').textContent=m; const p=$$('panel'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); }
f.addEventListener('submit',async e=>{ const id=$$('lgId').value.trim(), pw=$$('lgPw').value;
  if(!id){ e.preventDefault(); fail(L.idLabel+'를 입력하세요.'); $$('lgId').focus(); return; }
  if(!pw){ e.preventDefault(); fail('비밀번호를 입력하세요.'); $$('lgPw').focus(); return; }
  try{ if($$('lgRem').checked) localStorage.setItem('bada_login_id',id); else localStorage.removeItem('bada_login_id'); }catch(_){}
  const btn=$$('lgBtn'); btn.classList.add('loading'); btn.querySelector('.bt').textContent='접속 중'; $$('lgErr').textContent='';
  if(!L.ajax) return;   /* 일반 폼 전송: 서버가 처리하고 리다이렉트 */
  e.preventDefault();
  try{ const r=await fetch(L.action,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},credentials:'same-origin',body:JSON.stringify({id,password:pw,remember:$$('lgRem').checked})});
    let res={}; try{ res=await r.json(); }catch(_){}
    if(!r.ok||res.ok===false) throw new Error(res.message||ERR[1]);
    FX.celebrate(btn,.8); setTimeout(()=>location.href=res.redirect||CONFIG.routes.home,350);
  }catch(err){ btn.classList.remove('loading'); btn.querySelector('.bt').textContent='로그인'; fail(err.message||'서버에 연결할 수 없습니다.'); } });
