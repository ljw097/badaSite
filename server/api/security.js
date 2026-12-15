/* /security: 접속 로그, 경고, 차단, 브라우저(fp) 관리. 운영진만 (나머지에게는 없는 페이지처럼 404) */
const express = require('express');
const net = require('net');
const router = express.Router();
const db = require('../tools/db');
const sec = require('../tools/security');

const notFound = (req, res) => (req.path.startsWith('/api/')
    ? res.status(404).json({ ok: false, message: '없는 주소입니다.' })
    : res.status(404).type('text').send('없는 페이지입니다.'));
const adminOnly = (req, res, next) => (req.user && req.user.role === 'admin' ? next() : notFound(req, res));
const h = fn => (req, res) => fn(req, res).catch(err => {
    console.error('[api/security]', sec.clean(req.path), err.message);
    res.status(500).json({ ok: false, message: '서버 오류가 났습니다.' });
});
const bad = (res, m) => res.status(400).json({ ok: false, message: m });
const q = v => (typeof v === 'string' ? v.trim().slice(0, 200) : '');
const like = v => `%${v.replace(/[\\%_]/g, c => '\\' + c)}%`;   // LIKE 특수문자는 글자 그대로
const HOURS = { 1: 1, 24: 24, 168: 168 };

router.get('/security', adminOnly, (req, res) => res.render('security', { user: req.user }));

const api = express.Router();
api.use(adminOnly);

api.get('/summary', h(async (req, res) => {
    const hours = HOURS[req.query.hours] || 24;
    const since = `NOW() - INTERVAL ${hours} HOUR`;   // hours 는 위 목록의 숫자만
    await sec.flush();
    const [[t]] = await db.query(`SELECT COUNT(*) AS req, COUNT(DISTINCT ip) AS ips, COUNT(DISTINCT fp) AS fps,
        SUM(status >= 400 AND status < 500) AS e4, SUM(status >= 500) AS e5, SUM(flag IS NOT NULL) AS flagged,
        COUNT(DISTINCT uid) AS users, ROUND(AVG(ms)) AS ms FROM access_log WHERE at > ${since}`);
    const [[ev]] = await db.query(`SELECT COUNT(*) AS n FROM sec_events WHERE at > ${since}`);
    const [[bl]] = await db.query('SELECT COUNT(*) AS n FROM sec_blocks WHERE until IS NULL OR until > NOW()');
    const bucket = hours <= 24 ? (hours === 1 ? 5 : 60) : 360;   // 막대 하나 = 분
    const [series] = await db.query(
        `SELECT FLOOR(TIMESTAMPDIFF(MINUTE, ${since}, at) / ?) AS b, COUNT(*) AS n, SUM(flag IS NOT NULL OR status >= 400) AS bad
         FROM access_log WHERE at > ${since} GROUP BY b ORDER BY b`, [bucket]);
    const [topIps] = await db.query(
        `SELECT ip, COUNT(*) AS n, SUM(flag IS NOT NULL) AS flagged, SUM(status >= 400) AS errors, COUNT(DISTINCT uid) AS users, MAX(at) AS last
         FROM access_log WHERE at > ${since} GROUP BY ip ORDER BY flagged DESC, n DESC LIMIT 12`);
    const [topPaths] = await db.query(
        `SELECT SUBSTRING_INDEX(path, '?', 1) AS path, COUNT(*) AS n, SUM(status >= 400) AS errors
         FROM access_log WHERE at > ${since} GROUP BY SUBSTRING_INDEX(path, '?', 1) ORDER BY n DESC LIMIT 10`);
    const [kinds] = await db.query(`SELECT kind, COUNT(*) AS n FROM sec_events WHERE at > ${since} GROUP BY kind ORDER BY n DESC`);
    res.json({
        ok: true, hours, bucket, total: { ...t, events: ev.n, blocks: bl.n },
        series: series.map(s => ({ b: Number(s.b), n: s.n, bad: Number(s.bad) })), topIps, topPaths, kinds,
    });
}));

api.get('/logs', h(async (req, res) => {
    await sec.flush();
    const where = [], vals = [];
    const ip = q(req.query.ip), uid = q(req.query.uid), fp = q(req.query.fp), path = q(req.query.path), flag = q(req.query.flag);
    if (ip) { where.push('ip = ?'); vals.push(ip); }
    if (uid) { where.push('uid = ?'); vals.push(uid); }
    if (fp) { if (!/^[0-9a-f]{4,64}$/.test(fp)) return bad(res, 'fp 는 16진수로 적어 주세요.'); where.push('fp LIKE ?'); vals.push(fp + '%'); }
    if (path) { where.push('path LIKE ?'); vals.push(like(path)); }
    if (flag === 'any') where.push('flag IS NOT NULL');
    else if (flag) { where.push('flag = ?'); vals.push(flag); }
    const st = String(req.query.status || '');
    if (/^[2-5]xx$/.test(st)) { where.push('status BETWEEN ? AND ?'); vals.push(+st[0] * 100, +st[0] * 100 + 99); }
    const before = Number(req.query.before);
    if (before > 0) { where.push('id < ?'); vals.push(before); }
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const [rows] = await db.query(
        `SELECT id, DATE_FORMAT(at, '%Y-%m-%d %H:%i:%s') AS at, ip, method, path, status, ms, uid, fp, ua, ref, flag
         FROM access_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`, [...vals, limit]);
    res.json({ ok: true, rows, more: rows.length === limit });
}));

api.get('/events', h(async (req, res) => {
    const kind = q(req.query.kind), vals = [];
    const [rows] = await db.query(
        `SELECT id, DATE_FORMAT(at, '%m-%d %H:%i') AS at, kind, ip, fp, uid, path, detail FROM sec_events
         ${kind ? 'WHERE kind = ?' : ''} ORDER BY id DESC LIMIT 80`, kind ? [kind] : vals);
    res.json({ ok: true, rows });
}));

api.get('/blocks', h(async (req, res) => {
    const [rows] = await db.query(
        `SELECT id, kind, value, reason, DATE_FORMAT(until, '%Y-%m-%d %H:%i') AS until, created_by AS by_uid,
                DATE_FORMAT(created_at, '%m-%d %H:%i') AS at, (until IS NULL OR until > NOW()) AS active
         FROM sec_blocks ORDER BY active DESC, id DESC LIMIT 100`);
    res.json({ ok: true, rows });
}));

api.post('/blocks', h(async (req, res) => {
    const b = req.body || {};
    const kind = b.kind === 'fp' ? 'fp' : b.kind === 'ip' ? 'ip' : null;
    const value = q(b.value);
    if (!kind) return bad(res, '차단할 종류를 고르세요.');
    if (kind === 'ip' && !net.isIP(value)) return res.status(400).json({ ok: false, field: 'value', message: 'IP 형식이 올바르지 않습니다. 예) 203.0.113.7' });
    if (kind === 'fp' && !/^[0-9a-f]{64}$/.test(value)) return res.status(400).json({ ok: false, field: 'value', message: '브라우저 fp 는 64자리 16진수입니다.' });
    if (kind === 'ip' && value === req.ip) return bad(res, '지금 내 IP 는 막을 수 없습니다.');
    if (kind === 'fp' && value === req.fp) return bad(res, '지금 내 브라우저는 막을 수 없습니다.');
    const hours = Number(b.hours);
    if (![0, 1, 6, 24, 168, 720].includes(hours)) return bad(res, '기간을 고르세요.');
    await sec.block(kind, value, q(b.reason) || '운영진이 직접 차단', hours ? hours * 60 : 0, req.user.id);
    sec.event(req, 'block', `${kind} ${value.slice(0, 20)} ${hours || '영구'}`);
    res.json({ ok: true });
}));

api.delete('/blocks/:id', h(async (req, res) => {
    const [r] = await db.query('UPDATE sec_blocks SET until = NOW() WHERE id = ? AND (until IS NULL OR until > NOW())', [Number(req.params.id)]);
    if (!r.affectedRows) return res.status(404).json({ ok: false, message: '이미 풀린 차단입니다.' });
    await sec.loadBlocks();
    sec.event(req, 'unblock', `#${Number(req.params.id)}`);
    res.json({ ok: true });
}));

api.get('/fps', h(async (req, res) => {
    const [rows] = await db.query(
        `SELECT fp, DATE_FORMAT(first_seen, '%m-%d %H:%i') AS first, DATE_FORMAT(last_seen, '%m-%d %H:%i') AS last, hits, last_ip, ua, info,
                COALESCE(JSON_LENGTH(uids), 0) AS n_uids, uids
         FROM fingerprints ORDER BY n_uids DESC, last_seen DESC LIMIT 60`);
    res.json({ ok: true, rows: rows.map(r => ({ ...r, uids: typeof r.uids === 'string' ? JSON.parse(r.uids) : r.uids || [] })) });
}));

router.use('/api/security', api);
module.exports = router;
