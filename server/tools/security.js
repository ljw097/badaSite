/* 보안: 헤더(CSP), CSRF(출처 확인), 접속 로그, 차단 목록, 브라우저 확인(JS challenge), 핑거프린트
   흐름
   1. 모든 페이지가 common/head.html 의 확인 스크립트를 실행: 작은 작업 증명(SHA-256) + 브라우저 특징 해시(fp)
   2. 통과하면 서명된 쿠키 bada_c 를 받음. 글쓰기, 로그인 같은 바꾸는 요청은 이 쿠키가 있어야 함
   3. 모든 요청은 access_log 에, 이상한 행동은 sec_events 에. 기준을 넘으면 IP 나 fp 를 잠시 차단
   4. 운영진은 /security 화면에서 보고, 직접 차단하거나 풀 수 있음 */
const crypto = require('crypto');
const db = require('./db');

const SECRET = process.env.SESSION_SECRET || 'default_secret';
const POW_HEX = 3;                       // 작업 증명 난이도: 해시 앞 3자리가 0 (평균 4096번)
const PASS_HOURS = 12;                   // 확인 쿠키 유효 시간
const SKIP_LOG = /^\/(public\/|favicon|robots\.txt$|sitemap\.xml$)/;

const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const now = () => Date.now();

/* 로그에 넣는 값: 제어 문자(줄바꿈 등)를 지우고 길이를 자름. 로그를 꾸며 넣는 것(log stuffing) 방지 */
const clean = (v, max = 200) => String(v ?? '').replace(/[\x00-\x1f\x7f\u2028\u2029]/g, '?').slice(0, max);

function cookies(req) {
    const out = {};
    String(req.headers.cookie || '').split(';').forEach(p => {
        const i = p.indexOf('=');
        if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
    });
    return out;
}

/* 1. 보안 헤더 + CSP nonce. 페이지의 모든 <script> 는 nonce 가 있어야 실행됨 (끼워 넣은 스크립트, onerror 같은 것 차단) */
function headers(req, res, next) {
    const nonce = crypto.randomBytes(16).toString('base64');
    res.locals.nonce = nonce;
    res.setHeader('Content-Security-Policy', [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}'`,
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
        "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net data:",
        "img-src 'self' data: blob:",
        "media-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ].join('; '));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
}

/* 2. CSRF: 바꾸는 요청은 같은 사이트에서 온 것만 (Origin, Sec-Fetch-Site) */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
function sameOrigin(req, res, next) {
    if (SAFE.has(req.method)) return next();
    const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
    const self = `${req.protocol}://${req.headers.host}`;
    const bad = (origin && origin !== self) || (!origin && site && !['same-origin', 'none'].includes(site));
    if (!bad) return next();
    event(req, 'csrf', `origin=${origin || '-'} site=${site || '-'}`);
    return deny(req, res, 403, '다른 사이트에서 온 요청은 받지 않습니다.');
}

function deny(req, res, status, message, extra = {}) {
    res.locals.flag = res.locals.flag || extra.flag || 'deny';
    const wantsJson = req.path.startsWith('/api/') || (req.headers.accept || '').includes('application/json') || req.is('application/json');
    const { flag, ...pub } = extra;
    if (wantsJson) return res.status(status).json({ ok: false, message, ...pub });
    res.status(status).type('html').send(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BADA</title>
<body style="font-family:system-ui,sans-serif;background:#e9dfcb;color:#121d21;display:grid;place-items:center;min-height:100vh;margin:0">
<main style="max-width:420px;padding:24px"><h1 style="font-size:20px">${status === 403 ? '잠시 접근이 막혔습니다' : '요청을 처리하지 못했습니다'}</h1>
<p style="color:#2f3e43">${message.replace(/[<>&]/g, '')}</p><p style="color:#5d6a6c;font-size:13px">잘못 막힌 것 같으면 운영진에게 이 시각(${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })})을 알려 주세요.</p></main>`);
}

/* 3. 기록 */
let buf = [];
function accessLog(req, res, next) {
    if (SKIP_LOG.test(req.path)) return next();
    const t0 = now();
    res.on('finish', () => {
        buf.push([
            new Date(t0), clean(req.ip, 45), clean(req.method, 8), clean(req.originalUrl, 300), res.statusCode, now() - t0,
            req.user ? clean(req.user.id, 32) : null, req.fp || null, clean(req.headers['user-agent'], 200),
            clean(req.headers.referer, 200) || null, res.locals.flag || null,
        ]);
        if (buf.length >= 200) flush();
    });
    next();
}
async function flush() {
    if (!buf.length) return;
    const rows = buf; buf = [];
    try {
        await db.query('INSERT INTO access_log (at, ip, method, path, status, ms, uid, fp, ua, ref, flag) VALUES ?', [rows]);
    } catch (e) { console.error('[security] 접속 로그 저장 실패', e.code || e.message); }
}
setInterval(flush, 2000).unref();
// 오래된 기록 정리: 접속 로그 30일, 이벤트 90일
setInterval(() => {
    db.query('DELETE FROM access_log WHERE at < NOW() - INTERVAL 30 DAY').catch(() => {});
    db.query('DELETE FROM sec_events WHERE at < NOW() - INTERVAL 90 DAY').catch(() => {});
    db.query('DELETE FROM sec_blocks WHERE until IS NOT NULL AND until < NOW() - INTERVAL 7 DAY').catch(() => {});
}, 60 * 60 * 1000).unref();

function event(req, kind, detail = '') {
    db.query('INSERT INTO sec_events (kind, ip, fp, uid, path, detail) VALUES (?, ?, ?, ?, ?, ?)', [
        clean(kind, 20), clean(req.ip, 45), req.fp || null, req.user ? req.user.id : null, clean(req.originalUrl, 200), clean(detail, 300),
    ]).catch(() => {});
}

/* 4. 차단 목록 (메모리에 30초마다 다시 읽음) */
let blocks = new Map();
async function loadBlocks() {
    try {
        const [rows] = await db.query('SELECT kind, value, reason, until FROM sec_blocks WHERE until IS NULL OR until > NOW()');
        blocks = new Map(rows.map(r => [`${r.kind}:${r.value}`, r]));
    } catch (e) { /* 테이블이 아직 없으면 다음에 */ }
}
loadBlocks(); setInterval(loadBlocks, 30000).unref();

async function block(kind, value, reason, minutes, by = null) {
    if (!value) return;
    const key = `${kind}:${value}`;
    if (pendingBlock.has(key)) return;
    pendingBlock.add(key);
    try {
    if (!by && blocks.get(key)) return;   // 자동 차단은 이미 막혀 있으면 다시 넣지 않음
    await db.query(
        `INSERT INTO sec_blocks (kind, value, reason, until, created_by) VALUES (?, ?, ?, ${minutes ? 'NOW() + INTERVAL ? MINUTE' : 'NULL'}, ?)`,
        minutes ? [kind, value, clean(reason, 200), minutes, by] : [kind, value, clean(reason, 200), by]
    );
    await loadBlocks();
    } finally { pendingBlock.delete(key); }
}
const pendingBlock = new Set();
function blocked(req) {
    return blocks.get(`ip:${req.ip}`) || (req.fp && blocks.get(`fp:${req.fp}`)) || null;
}

/* 행동 카운터: 창(window) 안 횟수 */
const counters = new Map();
function hit(key, windowMs) {
    const t = now(), c = counters.get(key);
    if (!c || t - c.start > windowMs) { counters.set(key, { start: t, n: 1 }); return 1; }
    return ++c.n;
}
setInterval(() => { const t = now(); for (const [k, c] of counters) if (t - c.start > 3600000) counters.delete(k); }, 600000).unref();

const SCAN = /(\.env|\.git\/|wp-(admin|login|content)|phpmyadmin|\.php\b|\.aspx?\b|cgi-bin|\/etc\/passwd|\.\.\/|%2e%2e|\$\{jndi|<script)/i;

/* 요청마다: 확인 쿠키 읽기, 차단 확인, 스캔/폭주 감지 */
function guard(req, res, next) {
    const c = cookies(req).bada_c;
    if (c) {
        const [fp, exp, sig] = c.split('.');
        if (fp && exp && sig && Number(exp) > now() && sig === hmac(`${fp}.${exp}`)) req.fp = fp;
    }
    const admin = req.user && req.user.role === 'admin';
    const b = !admin && blocked(req);
    if (b) return deny(req, res, 403, '비정상적인 접속이 감지되어 잠시 접근을 막았습니다.', { flag: 'blocked' });

    if (SCAN.test(req.originalUrl)) {
        res.locals.flag = 'scan';
        event(req, 'scan', req.originalUrl);
        if (!admin && hit(`scan:${req.ip}`, 10 * 60000) >= 5 && !blocks.get(`ip:${req.ip}`)) block('ip', req.ip, '취약점 스캔으로 보이는 요청 반복', 24 * 60).catch(() => {});
    }
    if (!SKIP_LOG.test(req.path) && !admin && hit(`rate:${req.ip}`, 60000) === 300) {
        event(req, 'flood', '1분에 300번 넘게 요청');
        block('ip', req.ip, '요청 폭주', 10).catch(() => {});
    }
    next();
}

/* 5. 브라우저 확인 (작업 증명 + fp) */
const usedNonce = new Map();
setInterval(() => { const t = now(); for (const [k, v] of usedNonce) if (v < t) usedNonce.delete(k); }, 60000).unref();

function challengeGet(req, res) {
    const ts = now(), rnd = crypto.randomBytes(12).toString('hex');
    const nonce = `${rnd}.${ts}.${hmac(`${rnd}.${ts}.${req.ip}`)}`;
    res.set('Cache-Control', 'no-store').json({ nonce, zeros: POW_HEX });
}

async function challengePost(req, res) {
    const b = req.body || {};
    const nonce = String(b.nonce || ''), n = String(b.n ?? ''), fp = String(b.fp || '');
    const [rnd, ts, sig] = nonce.split('.');
    const fail = (why) => { event(req, 'challenge', why); return res.status(400).json({ ok: false, message: '브라우저 확인에 실패했습니다. 새로고침해 주세요.' }); };
    if (!rnd || !ts || !sig || sig !== hmac(`${rnd}.${ts}.${req.ip}`)) return fail('nonce 서명 불일치');
    if (now() - Number(ts) > 120000) return fail('nonce 만료');
    if (usedNonce.has(nonce)) return fail('nonce 재사용');
    if (!/^\d{1,9}$/.test(n)) return fail('작업 증명 형식');
    const h = crypto.createHash('sha256').update(`${nonce}:${n}`).digest('hex');
    if (!h.startsWith('0'.repeat(POW_HEX))) return fail('작업 증명 틀림');
    if (!/^[0-9a-f]{64}$/.test(fp)) return fail('fp 형식');
    usedNonce.set(nonce, now() + 130000);

    req.fp = fp;
    if (blocks.get(`fp:${fp}`) && !(req.user && req.user.role === 'admin')) return deny(req, res, 403, '비정상적인 접속이 감지되어 잠시 접근을 막았습니다.', { flag: 'blocked' });
    // 같은 fp 가 여러 IP 를 빠르게 옮겨 다니면 기록
    const sig2 = clean(b.ua || req.headers['user-agent'], 200);
    await db.query(
        `INSERT INTO fingerprints (fp, last_ip, ua, hits, info) VALUES (?, ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE hits = hits + 1, last_ip = VALUES(last_ip), ua = VALUES(ua), last_seen = NOW()`,
        [fp, clean(req.ip, 45), sig2, clean(JSON.stringify(b.info || {}), 500)]
    ).catch(() => {});
    if (hit(`fpip:${fp}:${req.ip}`, 3600000) === 1 && hit(`fpips:${fp}`, 3600000) === 6) event(req, 'fp-hop', '한 fp 가 1시간에 IP 6개 이상');

    const exp = now() + PASS_HOURS * 3600000;
    const opts = { sameSite: 'lax', secure: req.secure, maxAge: PASS_HOURS * 3600000, path: '/' };
    res.cookie('bada_c', `${fp}.${exp}.${hmac(`${fp}.${exp}`)}`, { ...opts, httpOnly: true });
    res.cookie('bada_cv', '1', opts);   // 화면 스크립트가 '이미 확인됨'을 알 수 있게 (값 없음)
    res.json({ ok: true });
}

/* 바꾸는 요청은 확인 쿠키 필수 */
function requireHuman(req, res, next) {
    if (SAFE.has(req.method) || req.path === '/api/challenge') return next();
    if (req.fp) return next();
    res.locals.flag = 'nochallenge';
    event(req, 'nochallenge', req.method);
    if (hit(`nc:${req.ip}`, 10 * 60000) === 20) block('ip', req.ip, '브라우저 확인 없이 반복 요청', 60).catch(() => {});
    return deny(req, res, 403, '브라우저 확인이 끝나지 않았습니다. 새로고침 후 다시 해 주세요.', { challenge: true, flag: 'nochallenge' });
}

/* 6. fp 기준 중복, 악용 제한: 가입, 지원서, 로그인 실패 */
async function limitByFp(req, kind, max, hours, message) {
    if (!req.fp) return null;
    const n = hit(`${kind}:${req.fp}`, hours * 3600000);
    if (n > max) { event(req, `dup-${kind}`, `${hours}시간에 ${n}번`); return message; }
    return null;
}
function loginFailed(req, id) {
    event(req, 'login-fail', `id=${clean(id, 40)}`);
    if (req.fp && hit(`lf:${req.fp}`, 3600000) === 20) block('fp', req.fp, '로그인 실패 반복 (여러 아이디 대입)', 6 * 60).catch(() => {});
    if (hit(`lfip:${req.ip}`, 3600000) === 40) block('ip', req.ip, '로그인 실패 반복', 6 * 60).catch(() => {});
}
async function linkFp(req, uid) {
    if (!req.fp || !uid) return;
    await db.query(
        `UPDATE fingerprints SET uids = JSON_ARRAY_APPEND(COALESCE(uids, JSON_ARRAY()), '$', ?)
         WHERE fp = ? AND NOT JSON_CONTAINS(COALESCE(uids, JSON_ARRAY()), JSON_QUOTE(?))`,
        [uid, req.fp, uid]
    ).catch(() => {});
}

module.exports = {
    clean, headers, sameOrigin, accessLog, guard, requireHuman, challengeGet, challengePost,
    event, block, loadBlocks, limitByFp, loginFailed, linkFp, flush,
};
