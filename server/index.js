const express = require('express');
const app = express();
const session = require('express-session');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });   // bada/.env

const PROD = process.env.NODE_ENV === 'production';
if (PROD && !process.env.SESSION_SECRET) throw new Error('SESSION_SECRET 을 .env 에 넣어 주세요.');

// nginx 뒤에서: 진짜 접속 IP(req.ip)와 https 여부를 nginx 가 넘긴 헤더로 판단
app.set('trust proxy', 'loopback');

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
      maxAge: 1000 * 60 * 60, // 1 hour
    },
  })
);

const { attachUser } = require('./tools/auth');
const indexRouters = require('./api/index');
const insideApi = require('./api/inside');
const outsideApi = require('./api/outside');
const authRouters = require('./api/auth');
const clubRouters = require('./api/club');

const port = process.env.PORT || 3000;


app.use(express.static(path.join(__dirname + '/static')));
app.use(express.json({ limit: '1mb' }));   // 팀 문서를 통째로 저장해서 넉넉하게
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', __dirname + '/views');

app.use(attachUser);

app.use('/api/inside', insideApi);
app.use('/api/outside', outsideApi);
app.use('/auth', authRouters);
app.use('/club', clubRouters);
app.use('/', indexRouters);

// HOST=127.0.0.1 이면 nginx 를 거쳐서만 접속됨
app.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log(`Server is running on port ${port}`);
});