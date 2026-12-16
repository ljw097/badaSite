const express = require('express');
const app = express();
app.disable('x-powered-by');
const session = require('express-session');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const PROD = process.env.NODE_ENV === 'production';
if (PROD && !process.env.SESSION_SECRET) throw new Error('SESSION_SECRET 을 .env 에 넣어 주세요.');

// nginx 뒤에서: 진짜 접속 IP(req.ip)와 https 여부를 nginx 가 넘긴 헤더로 판단
app.set('trust proxy', 'loopback');

const sec = require('./tools/security');
app.use(sec.headers);
// 화면 스크립트: 주소에 내용 해시(?v=)가 붙으므로 1년 캐시 (tools/assets.js)
app.use('/js', express.static(path.join(__dirname, 'static/js'), { maxAge: '365d', immutable: true }));
app.use(express.static(path.join(__dirname + '/static')));   // 정적 파일은 세션, 로그 없이 바로

// 세션은 MariaDB(sessions 테이블, 자동 생성)에 저장: 서버를 재시작해도 로그인 유지
const MySQLStore = require('express-mysql-session')(session);
const sessionStore = new MySQLStore({ clearExpired: true, checkExpirationInterval: 15 * 60 * 1000 }, require('./tools/db'));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'default_secret',
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: 'auto',   // https 로 들어온 요청이면 secure 쿠키 (nginx 의 X-Forwarded-Proto 기준)
      maxAge: 1000 * 60 * 60,
    },
  })
);

const { attachUser } = require('./tools/auth');
const indexRouters = require('./api/index');
const insideApi = require('./api/inside');
const outsideApi = require('./api/outside');

const port = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));   // 팀 문서를 통째로 저장해서 넉넉하게
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
app.set('view engine', 'ejs');
app.locals.asset = require('./tools/assets').asset;   // 템플릿에서 asset('/js/x.js')
app.set('views', __dirname + '/views');

app.use(attachUser);
app.use(sec.accessLog);     // 모든 요청 기록
app.use(sec.guard);         // 확인 쿠키 읽기, 차단, 스캔 감지
app.use(sec.sameOrigin);    // CSRF
app.get('/api/challenge', sec.challengeGet);
app.post('/api/challenge', sec.challengePost);
app.use(sec.requireHuman);  // 바꾸는 요청은 브라우저 확인 필수
app.use('/', require('./api/seo'));   // robots.txt, sitemap.xml
app.use('/', require('./api/security'));

app.use('/api/inside', insideApi);
app.use('/api/outside', outsideApi);
app.use('/', indexRouters);

// 없는 주소, 서버 오류: 내부 정보(스택 등)를 보여 주지 않음. 사이트와 같은 모래색 화면에 돌아갈 길을 둠
const escHtml = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const errorPage = (title, msg, retry) => `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escHtml(title)} | BADA</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#e9dfcb;color:#121d21;font-family:'NanumSquareRound','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif;word-break:keep-all">
<main style="max-width:420px;padding:32px 24px"><p style="margin:0 0 10px;font-size:14px;color:#4f5b5d">BADA</p><h1 style="margin:0 0 12px;font-size:26px;line-height:1.35">${escHtml(title)}</h1><p style="margin:0 0 24px;font-size:16px;line-height:1.7;color:#2f3e43">${escHtml(msg)}</p>
<p style="margin:0;display:flex;gap:16px;font-size:16px">${retry ? '<a href="" style="color:#086a7b;font-weight:700;text-underline-offset:4px">다시 시도</a>' : ''}<a href="/" style="color:#086a7b;text-underline-offset:4px">처음으로</a></p></main></body></html>`;
app.use((req, res) => {
    res.locals.flag = res.locals.flag || null;
    if (req.path.startsWith('/api/')) return res.status(404).json({ ok: false, message: '없는 주소입니다.' });
    res.status(404).type('html').send(errorPage('없는 페이지입니다', '주소가 바뀌었거나 지워진 페이지입니다.'));
});
app.use((err, req, res, next) => {
    console.error('[error]', sec.clean(req.method), sec.clean(req.originalUrl), err && (err.stack || err.message));
    if (res.headersSent) return next(err);
    const status = err.status === 413 || err.type === 'entity.too.large' ? 413 : err.status === 400 || err.type === 'entity.parse.failed' ? 400 : 500;
    const message = status === 413 ? '보낸 내용이 너무 큽니다.' : status === 400 ? '요청 형식이 올바르지 않습니다.' : '서버 오류가 났습니다. 잠시 후 다시 시도해 주세요.';
    if (req.path.startsWith('/api/') || req.is('application/json')) return res.status(status).json({ ok: false, message });
    res.status(status).type('html').send(errorPage(status === 500 ? '서버에 문제가 생겼습니다' : '요청을 처리하지 못했습니다', message, status === 500));
});

// HOST=127.0.0.1 이면 nginx 를 거쳐서만 접속됨
app.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log(`Server is running on port ${port}`);
});