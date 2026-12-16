/* 로그인한 비부원 화면 API: /api/outside/*
   views/partials/outside/script.html 의 api(...) 호출과 짝. 응답은 모두 JSON */
const express = require('express');
const router = express.Router();
const db = require('../tools/db');
const { isMember } = require('../tools/auth');
const { todayKST, findApplication } = require('../tools/data');

const bad = (res, status, message) => res.status(status).json({ ok: false, message });
const str = (v, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

router.use((req, res, next) => {
    if (!req.user) return bad(res, 401, '로그인이 필요합니다.');
    if (isMember(req.user)) return bad(res, 403, '부원 화면을 이용해 주세요.');
    next();
});

const h = fn => (req, res) => fn(req, res).catch(err => {
    console.error('[api/outside]', req.method, req.path, err);
    bad(res, 500, '서버 오류가 났습니다. 잠시 후 다시 시도해 주세요.');
});

router.post('/events/:id/join', h(async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        // 정원 확인과 신청을 한 번에 (동시에 눌러도 정원을 넘지 않게 일정 행을 잠금)
        const [[e]] = await conn.query('SELECT id, date, cap, audience FROM events WHERE id = ? FOR UPDATE', [req.params.id]);
        const fail = async (s, m) => { await conn.rollback(); bad(res, s, m); };
        if (!e || !e.audience || !String(e.audience).split(',').includes(req.user.type)) return fail(404, '신청할 수 없는 행사입니다.');
        if (!e.cap) return fail(400, '신청 없이 참여하는 행사입니다.');
        if (String(e.date) < todayKST()) return fail(400, '이미 지난 행사입니다.');
        const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM event_joins WHERE event_id = ?', [e.id]);
        const [[mine]] = await conn.query('SELECT COUNT(*) AS c FROM event_joins WHERE event_id = ? AND uid = ?', [e.id, req.user.id]);
        if (!mine.c && n >= e.cap) return fail(409, '정원이 찼습니다.');
        await conn.query('INSERT IGNORE INTO event_joins (event_id, uid) VALUES (?, ?)', [e.id, req.user.id]);
        await conn.commit();
        res.json({ ok: true });
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}));

router.delete('/events/:id/join', h(async (req, res) => {
    await db.query('DELETE FROM event_joins WHERE event_id = ? AND uid = ?', [req.params.id, req.user.id]);
    res.json({ ok: true });
}));

/* 내 지원: 지원 취소 (결과가 나오기 전까지). 계정은 남음 */
router.delete('/application', h(async (req, res) => {
    if (req.user.type !== 'applicant') return bad(res, 403, '지원자만 쓸 수 있습니다.');
    const app = await findApplication(req.user);
    if (!app) return bad(res, 404, '지원서를 찾지 못했습니다.');
    if (['pass', 'fail'].includes(app.status)) return bad(res, 409, '결과가 나온 지원서는 취소할 수 없습니다.');
    await db.query('DELETE FROM applications WHERE id = ? AND uid = ?', [app.id, req.user.id]);
    res.json({ ok: true });
}));

/* 내 지원: 면접 시간 조정 요청 */

router.post('/application/interview-request', h(async (req, res) => {
    if (req.user.type !== 'applicant') return bad(res, 403, '지원자만 쓸 수 있습니다.');
    const reason = str(req.body.reason, 500), available = str(req.body.available, 200);
    if (!reason) return bad(res, 400, '사유를 적어 주세요.');
    const app = await findApplication(req.user);
    if (!app) return bad(res, 404, '지원서를 찾지 못했습니다.');
    if (app.status !== 'interview') return bad(res, 409, '면접 단계가 아닙니다.');
    await db.query('UPDATE applications SET iv_request = ? WHERE id = ?', [available ? `${reason} (가능한 시간: ${available})` : reason, app.id]);
    res.json({ ok: true });
}));

router.post('/qna', h(async (req, res) => {
    const q = str(req.body.q, 500);
    if (q.length < 5) return bad(res, 400, '질문을 5자 이상 적어 주세요.');
    const [r] = await db.query('INSERT INTO qna (uid, q, anonymous) VALUES (?, ?, ?)', [req.user.id, q, req.body.anonymous === false ? 0 : 1]);
    res.json({ ok: true, id: r.insertId });
}));

// 내 질문 지우기: 답이 달리기 전까지만
router.delete('/qna/:id', h(async (req, res) => {
    const [r] = await db.query('DELETE FROM qna WHERE id = ? AND uid = ? AND a IS NULL', [Number(req.params.id), req.user.id]);
    if (!r.affectedRows) return bad(res, 409, '답이 달린 질문은 지울 수 없습니다.');
    res.json({ ok: true });
}));

module.exports = router;
