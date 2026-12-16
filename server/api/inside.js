/* 부원 화면 API: /api/inside/*
   views/partials/inside/script.html 의 api(...) 호출과 짝. 응답은 모두 JSON */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('../tools/db');
const { isMember } = require('../tools/auth');
const { hm, ms, todayKST, appIdFromCode, normTeam, getSetting, setSetting, json, memberStats, checkApplication } = require('../tools/data');
const { loadTracks } = require('../tools/tracks');

const bad = (res, status, message, field) => res.status(status).json({ ok: false, message, ...(field ? { field } : {}) });
const str = (v, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const asArr = v => (Array.isArray(v) ? v : []);
const isUrl = v => /^https?:\/\/\S+\.\S+/.test(v);

router.use((req, res, next) => {
    if (!req.user) return bad(res, 401, '로그인이 필요합니다.');
    if (!isMember(req.user)) return bad(res, 403, '부원만 쓸 수 있습니다.');
    next();
});
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : bad(res, 403, '운영진만 할 수 있습니다.'));

// async 핸들러의 오류를 500 JSON 으로
const h = fn => (req, res) => fn(req, res).catch(err => {
    console.error('[api/inside]', req.method, req.path, err);
    bad(res, 500, '서버 오류가 났습니다. 잠시 후 다시 시도해 주세요.');
});

async function todayMeet() {
    const [rows] = await db.query(
        "SELECT id, date, time FROM events WHERE is_inside = 1 AND type = 'meet' AND date = ? ORDER BY time LIMIT 1",
        [todayKST()]
    );
    return rows[0] || null;
}

router.post('/attend', h(async (req, res) => {
    const code = str(req.body.code, 4);
    if (!/^\d{4}$/.test(code)) return bad(res, 400, '코드 4자리를 입력하세요.');
    const meet = await todayMeet();
    if (!meet) return bad(res, 400, '오늘은 정기 모임이 없습니다.');

    const [codes] = await db.query(
        'SELECT id FROM attend_codes WHERE event_id = ? AND code = ? AND expires_at > NOW() LIMIT 1',
        [meet.id, code]
    );
    if (!codes.length) return bad(res, 400, '코드가 맞지 않거나 만료되었습니다.');

    // 시작 10분 뒤부터 지각
    const start = meet.time ? ms(`${meet.date} ${meet.time}`) : null;
    const late = start != null && Date.now() > start + 10 * 60 * 1000;
    await db.query('INSERT IGNORE INTO attendance (event_id, uid, status) VALUES (?, ?, ?)', [meet.id, req.user.id, late ? 'late' : 'ok']);

    const [[row]] = await db.query('SELECT status, checked_at FROM attendance WHERE event_id = ? AND uid = ?', [meet.id, req.user.id]);
    res.json({ ok: true, late: row.status === 'late', time: hm(String(row.checked_at).slice(11)) });
}));

// 운영진: 코드 발급 (같은 모임의 이전 코드는 만료)
router.post('/attend/code', adminOnly, h(async (req, res) => {
    const minutes = Math.min(60, Math.max(1, Number(req.body.minutes) || 10));
    const meet = await todayMeet();
    if (!meet) return bad(res, 400, '오늘 정기 모임 일정이 없습니다. 일정을 먼저 등록하세요.');
    const code = String(crypto.randomInt(10000)).padStart(4, '0');
    await db.query('UPDATE attend_codes SET expires_at = NOW() WHERE event_id = ? AND expires_at > NOW()', [meet.id]);
    const [r] = await db.query(
        'INSERT INTO attend_codes (event_id, code, created_by, expires_at) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE)',
        [meet.id, code, req.user.id, minutes]
    );
    const [[c]] = await db.query('SELECT created_at, expires_at FROM attend_codes WHERE id = ?', [r.insertId]);
    res.json({ ok: true, code, start: ms(c.created_at), exp: ms(c.expires_at) });
}));

router.delete('/attend/code', adminOnly, h(async (req, res) => {
    await db.query('UPDATE attend_codes SET expires_at = NOW() WHERE expires_at > NOW()');
    res.json({ ok: true });
}));

router.post('/notices', adminOnly, h(async (req, res) => {
    const title = str(req.body.title, 200), body = str(req.body.body, 10000);
    if (!title) return bad(res, 400, '제목을 입력하세요.');
    const [r] = await db.query('INSERT INTO notices (title, body, author, pin) VALUES (?, ?, ?, ?)', [title, body, req.user.name, req.body.pin ? 1 : 0]);
    res.json({ ok: true, id: r.insertId });
}));

router.patch('/notices/:id', adminOnly, h(async (req, res) => {
    const title = str(req.body.title, 200), body = str(req.body.body, 10000);
    if (!title) return bad(res, 400, '제목을 입력하세요.');
    const [r] = await db.query('UPDATE notices SET title = ?, body = ?, pin = ? WHERE id = ?', [title, body, req.body.pin ? 1 : 0, Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 공지입니다.');
    res.json({ ok: true });
}));

router.delete('/notices/:id', adminOnly, h(async (req, res) => {
    const [r] = await db.query('DELETE FROM notices WHERE id = ?', [Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 공지입니다.');
    res.json({ ok: true });
}));

// 부원 일정. 모집 일정 페이지(로그인 전)에도 보일 수 있는 건 그쪽에도 있는 종류(마감, 행사)만
const EV_TYPES = ['meet', 'study', 'due', 'contest', 'event'], EV_PUBLIC = ['due', 'event'];

function eventFields(b) {
    const title = str(b.title, 100), place = str(b.place, 100);
    const date = String(b.date || ''), time = b.time ? String(b.time) : null;
    if (!title) return { err: '일정 이름을 적어 주세요.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return { err: '날짜를 골라 주세요.' };
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { err: '시간 형식이 올바르지 않습니다.' };
    if (!EV_TYPES.includes(b.type)) return { err: '일정 종류를 골라 주세요.' };
    return { ev: { title, place, date, time, type: b.type, pub: !!b.pub && EV_PUBLIC.includes(b.type) } };
}

router.post('/events', adminOnly, h(async (req, res) => {
    const { err, ev } = eventFields(req.body || {});
    if (err) return bad(res, 400, err);
    const [r] = await db.query(
        'INSERT INTO events (date, time, title, type, place, is_inside, is_public) VALUES (?, ?, ?, ?, ?, 1, ?)',
        [ev.date, ev.time, ev.title, ev.type, ev.place || null, ev.pub ? 1 : 0]
    );
    res.json({ ok: true, event: { id: r.insertId, ...ev, time: ev.time || '' } });
}));

router.patch('/events/:id', adminOnly, h(async (req, res) => {
    const id = Number(req.params.id);
    const { err, ev } = eventFields(req.body || {});
    if (err) return bad(res, 400, err);
    const [[old]] = await db.query('SELECT type FROM events WHERE id = ? AND is_inside = 1', [id]);
    if (!old) return bad(res, 404, '없는 일정입니다.');
    if (old.type === 'meet' && ev.type !== 'meet') {
        const [[att]] = await db.query('SELECT COUNT(*) AS n FROM attendance WHERE event_id = ?', [id]);
        if (att.n) return bad(res, 409, `출석 기록이 ${att.n}건 있는 모임이라 종류를 바꿀 수 없습니다.`);
    }
    await db.query('UPDATE events SET date = ?, time = ?, title = ?, type = ?, place = ?, is_public = ? WHERE id = ?',
        [ev.date, ev.time, ev.title, ev.type, ev.place || null, ev.pub ? 1 : 0, id]);
    res.json({ ok: true, event: { id, ...ev, time: ev.time || '' } });
}));

router.delete('/events/:id', adminOnly, h(async (req, res) => {
    const id = Number(req.params.id);
    const [[att]] = await db.query('SELECT COUNT(*) AS n FROM attendance WHERE event_id = ?', [id]);
    if (att.n) return bad(res, 409, `출석 기록이 ${att.n}건 있는 모임이라 지울 수 없습니다.`);
    const [r] = await db.query('DELETE FROM events WHERE id = ? AND is_inside = 1', [id]);
    if (!r.affectedRows) return bad(res, 404, '없는 일정입니다.');
    res.json({ ok: true });
}));

router.post('/assignments/:id', h(async (req, res) => {
    const url = str(req.body.url, 500), memo = str(req.body.memo, 2000);
    if (!isUrl(url)) return bad(res, 400, '링크를 확인해 주세요.');
    const [a] = await db.query('SELECT id FROM assignments WHERE id = ?', [req.params.id]);
    if (!a.length) return bad(res, 404, '없는 과제입니다.');
    await db.query(
        `INSERT INTO submissions (assignment_id, uid, url, memo) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE url = VALUES(url), memo = VALUES(memo), status = 'review', submitted_at = NOW()`,
        [req.params.id, req.user.id, url, memo]
    );
    res.json({ ok: true });
}));

/* 운영진: 과제 만들기, 고치기, 지우기, 제출물 리뷰 */
async function assignmentFields(b) {
    const title = str(b.title, 200), track = str(b.track, 20), week = Number(b.week), due = String(b.due || '');
    if (!title) return { err: '과제 이름을 적어 주세요.', field: 'title' };
    if (!(await trackNames()).includes(track)) return { err: '트랙을 골라 주세요.', field: 'track' };
    if (!Number.isInteger(week) || week < 1 || week > 52) return { err: '주차는 1~52 사이로 적어 주세요.', field: 'week' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || isNaN(Date.parse(due))) return { err: '마감일을 골라 주세요.', field: 'due' };
    return { a: { title, track, week, due } };
}

router.post('/admin/assignments', adminOnly, h(async (req, res) => {
    const { err, field, a } = await assignmentFields(req.body || {});
    if (err) return bad(res, 400, err, field);
    const id = 'a' + Date.now().toString(36);
    await db.query('INSERT INTO assignments (id, track, week, title, due) VALUES (?, ?, ?, ?, ?)', [id, a.track, a.week, a.title, a.due]);
    res.json({ ok: true, assignment: { id, ...a } });
}));

router.patch('/admin/assignments/:id', adminOnly, h(async (req, res) => {
    const { err, field, a } = await assignmentFields(req.body || {});
    if (err) return bad(res, 400, err, field);
    const [r] = await db.query('UPDATE assignments SET track = ?, week = ?, title = ?, due = ? WHERE id = ?', [a.track, a.week, a.title, a.due, req.params.id]);
    if (!r.affectedRows) return bad(res, 404, '없는 과제입니다.');
    res.json({ ok: true, assignment: { id: req.params.id, ...a } });
}));

router.delete('/admin/assignments/:id', adminOnly, h(async (req, res) => {
    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM submissions WHERE assignment_id = ?', [req.params.id]);
    if (n && !req.query.force) return bad(res, 409, `제출물이 ${n}개 있습니다. 지우면 제출 기록도 함께 사라집니다.`);
    const [r] = await db.query('DELETE FROM assignments WHERE id = ?', [req.params.id]);
    if (!r.affectedRows) return bad(res, 404, '없는 과제입니다.');
    res.json({ ok: true });
}));

router.patch('/admin/submissions/:aid/:uid', adminOnly, h(async (req, res) => {
    const status = req.body.status;
    if (!['review', 'done'].includes(status)) return bad(res, 400, '상태 값이 올바르지 않습니다.');
    const [r] = await db.query('UPDATE submissions SET status = ?, feedback = ? WHERE assignment_id = ? AND uid = ?',
        [status, str(req.body.feedback, 2000) || null, req.params.aid, req.params.uid]);
    if (!r.affectedRows) return bad(res, 404, '없는 제출물입니다.');
    res.json({ ok: true });
}));

router.patch('/admin/reviews/:id', adminOnly, h(async (req, res) => {
    const [r] = await db.query('UPDATE review_requests SET done = ? WHERE id = ?', [req.body.done ? 1 : 0, Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 요청입니다.');
    res.json({ ok: true });
}));

/* 운영진: Q&A 답변 (비부원 화면의 질문) */
router.patch('/admin/qna/:id', adminOnly, h(async (req, res) => {
    const a = str(req.body.a, 2000);
    // 답을 처음 달 때만 answered_at 을 찍음 (고칠 때는 순서 유지), 답을 지우면 비움
    const [r] = await db.query('UPDATE qna SET a = ?, answered_at = IF(? IS NULL, NULL, COALESCE(answered_at, NOW())) WHERE id = ?', [a || null, a || null, Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 질문입니다.');
    res.json({ ok: true });
}));

router.delete('/admin/qna/:id', adminOnly, h(async (req, res) => {
    const [r] = await db.query('DELETE FROM qna WHERE id = ?', [Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 질문입니다.');
    res.json({ ok: true });
}));

/* 운영진: 활동 기록 (선생님 활동 보고 화면) */
function activityFields(b) {
    const title = str(b.title, 200), date = String(b.date || '');
    if (!title) return { err: '활동 이름을 적어 주세요.', field: 'title' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return { err: '날짜를 골라 주세요.', field: 'date' };
    return { a: { date, title, desc: str(b.desc, 2000) } };
}

router.post('/admin/activity', adminOnly, h(async (req, res) => {
    const { err, field, a } = activityFields(req.body || {});
    if (err) return bad(res, 400, err, field);
    const [r] = await db.query('INSERT INTO activity_log (date, title, `desc`) VALUES (?, ?, ?)', [a.date, a.title, a.desc || null]);
    res.json({ ok: true, item: { id: r.insertId, ...a } });
}));

router.patch('/admin/activity/:id', adminOnly, h(async (req, res) => {
    const { err, field, a } = activityFields(req.body || {});
    if (err) return bad(res, 400, err, field);
    const [r] = await db.query('UPDATE activity_log SET date = ?, title = ?, `desc` = ? WHERE id = ?', [a.date, a.title, a.desc || null, Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 기록입니다.');
    res.json({ ok: true, item: { id: Number(req.params.id), ...a } });
}));

router.delete('/admin/activity/:id', adminOnly, h(async (req, res) => {
    const [r] = await db.query('DELETE FROM activity_log WHERE id = ?', [Number(req.params.id)]);
    if (!r.affectedRows) return bad(res, 404, '없는 기록입니다.');
    res.json({ ok: true });
}));

router.post('/reviews', h(async (req, res) => {
    const url = str(req.body.url, 500);
    if (!isUrl(url)) return bad(res, 400, '링크를 확인해 주세요.');
    await db.query('INSERT INTO review_requests (uid, url, reviewer, memo) VALUES (?, ?, ?, ?)',
        [req.user.id, url, str(req.body.reviewer, 100), str(req.body.memo, 2000)]);
    res.json({ ok: true });
}));

/* 팀화면은 팀 하나를 통째로 PUT 한다. 누가 무엇을 바꿀 수 있는지는 서버가 정함
   - 팀장, 운영진: 전부
   - 팀원: 문서, 카드, 일정 등. 멤버 구성은 '나가기'만
   - 팀 밖의 사람: 자기 지원 요청만 넣거나 빼기 */
const MAX_TEAM_JSON = 900 * 1024;

/* 팀 문서 정리: 모르는 칸은 버리고, 글자는 길이 제한, 화면의 class/data 속성에 들어가는 값(블록 종류, 카드 칸, id, 아이콘)은 허용 목록만 */
const BLOCK_T = ['p', 'h1', 'h2', 'ul', 'ol', 'todo', 'code', 'quote', 'hr'];
const CARD_COL = ['todo', 'doing', 'done'];
const TEAM_EV = ['meet', 'milestone', 'due', 'etc'];
const ICONS = ['doc', 'note', 'list', 'code', 'bulb', 'target', 'flask', 'folder', 'compass', 'box', 'gear', 'cal', 'wave', 'turtle', 'pin', 'play', 'scale', 'beam', 'text', 'quote'];
const sid = (v, d) => (/^[\w-]{1,40}$/.test(String(v ?? '')) ? String(v) : d);
const txt = (v, max) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
const day10 = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const safeLink = v => (/^https?:\/\/[^\s"'<>]+$/i.test(String(v || '')) ? String(v).slice(0, 300) : '');
function cleanTeam(t) {
    const names = a => asArr(a).map(n => txt(n, 50)).filter(Boolean).slice(0, 30);
    return {
        id: sid(t.id, undefined), name: txt(t.name, 60), kind: ['project', 'hackathon'].includes(t.kind) ? t.kind : 'project', desc: txt(t.desc, 300), repo: safeLink(t.repo),
        leader: txt(t.leader, 50), members: names(t.members), cap: Math.min(20, Math.max(1, Number(t.cap) || 4)),
        recruit: { open: !!(t.recruit && t.recruit.open), need: asArr(t.recruit && t.recruit.need).map(x => txt(x, 30)).slice(0, 10), idea: txt(t.recruit && t.recruit.idea, 500) },
        requests: asArr(t.requests).filter(r => r && typeof r === 'object').slice(0, 50).map(r => ({ name: txt(r.name, 50), msg: txt(r.msg, 500), at: day10(r.at) })),
        cards: asArr(t.cards).filter(c => c && typeof c === 'object').slice(0, 300).map(c => ({
            id: Number.isFinite(+c.id) ? +c.id : 0, col: CARD_COL.includes(c.col) ? c.col : 'todo', title: txt(c.title, 200), who: txt(c.who, 50),
            due: day10(c.due) || undefined, memo: c.memo !== undefined ? txt(c.memo, 2000) : undefined,
        })),
        events: asArr(t.events).filter(e => e && typeof e === 'object').slice(0, 200).map(e => ({
            id: Number.isFinite(+e.id) ? +e.id : 0, date: day10(e.date), time: /^\d{2}:\d{2}$/.test(String(e.time || '')) ? e.time : '',
            title: txt(e.title, 100), type: TEAM_EV.includes(e.type) ? e.type : 'etc', place: txt(e.place, 100),
        })),
        pages: asArr(t.pages).filter(p => p && typeof p === 'object').slice(0, 200).map(p => ({
            id: sid(p.id, 'p0'), parent: p.parent ? sid(p.parent, null) : null, icon: ICONS.includes(p.icon) ? p.icon : 'doc',
            title: txt(p.title, 200), by: txt(p.by, 50), at: txt(p.at, 20),
            blocks: asArr(p.blocks).filter(b => b && typeof b === 'object').slice(0, 2000).map(b => {
                const o = { t: BLOCK_T.includes(b.t) ? b.t : 'p', x: txt(b.x, 20000) };
                if (o.t === 'todo') o.d = !!b.d;
                return o;
            }),
        })),
    };
}

async function lockTeam(conn, id) {
    const [rows] = await conn.query('SELECT data FROM teams WHERE id = ? FOR UPDATE', [id]);
    return rows[0] ? normTeam(json(rows[0].data)) : null;
}
async function saveTeam(conn, id, team, uid, isNew) {
    const json = JSON.stringify({ ...cleanTeam(team), id });
    if (json.length > MAX_TEAM_JSON) throw Object.assign(new Error('too big'), { status: 413 });
    if (isNew) await conn.query('INSERT INTO teams (id, data, updated_by) VALUES (?, ?, ?)', [id, json, uid]);
    else await conn.query('UPDATE teams SET data = ?, updated_by = ? WHERE id = ?', [json, uid, id]);
}
// 팀 하나를 잠그고 고치는 트랜잭션. fn 이 {status,message} 를 돌려주면 실패
async function withTeam(req, res, fn) {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const result = await fn(conn, await lockTeam(conn, req.params.id));
        if (result && result.status) { await conn.rollback(); return bad(res, result.status, result.message); }
        await conn.commit();
        res.json({ ok: true });
    } catch (err) {
        await conn.rollback();
        if (err.status === 413) return bad(res, 413, '팀 문서가 너무 큽니다. 페이지를 나눠 주세요.');
        throw err;
    } finally {
        conn.release();
    }
}

router.put('/teams/:id', h(async (req, res) => {
    const id = req.params.id;
    if (!/^[\w-]{1,40}$/.test(id)) return bad(res, 400, '팀 id 가 올바르지 않습니다.');
    const t = req.body || {};
    if (typeof t.name !== 'string' || !Array.isArray(t.members)) return bad(res, 400, '팀 데이터가 올바르지 않습니다.');
    const me = req.user.name, admin = req.user.role === 'admin';

    await withTeam(req, res, async (conn, ex) => {
        if (!ex) {
            // 새 팀: 운영진(자동 편성)이 아니면 만든 사람이 팀장이자 유일한 멤버
            const team = normTeam(admin ? t : { ...t, leader: me, members: [me], requests: [] });
            await saveTeam(conn, id, team, req.user.id, true);
            return;
        }
        const inTeam = ex.members.includes(me);
        let next;
        if (admin || ex.leader === me) {
            next = normTeam(t);
        } else if (inTeam) {
            const leaving = !t.members.includes(me);
            next = normTeam({
                ...t,
                leader: ex.leader, cap: ex.cap, kind: ex.kind, recruit: ex.recruit, requests: ex.requests,
                members: leaving ? ex.members.filter(n => n !== me) : ex.members,
            });
        } else {
            const mine = asArr(t.requests).find(r => r && r.name === me);
            if (mine && (!ex.recruit.open || ex.members.length >= ex.cap)) return { status: 409, message: '모집이 끝난 팀입니다.' };
            next = {
                ...ex,
                requests: [
                    ...ex.requests.filter(r => r.name !== me),
                    ...(mine ? [{ name: me, msg: str(mine.msg, 500) || '같이 하고 싶습니다!', at: todayKST() }] : []),
                ],
            };
        }
        await saveTeam(conn, id, next, req.user.id, false);
    });
}));

router.post('/teams/:id/requests', h(async (req, res) => {
    const me = req.user.name;
    await withTeam(req, res, async (conn, ex) => {
        if (!ex) return { status: 404, message: '없는 팀입니다.' };
        if (ex.members.includes(me)) return { status: 409, message: '이미 팀원입니다.' };
        if (!ex.recruit.open || ex.members.length >= ex.cap) return { status: 409, message: '모집이 끝난 팀입니다.' };
        ex.requests = [...ex.requests.filter(r => r.name !== me), { name: me, msg: str(req.body.msg, 500) || '같이 하고 싶습니다!', at: todayKST() }];
        await saveTeam(conn, req.params.id, ex, req.user.id, false);
    });
}));

// 팀 하나를 서버에 있는 그대로 (저장이 실패했을 때 화면을 되돌리는 용도)
router.get('/teams/:id', h(async (req, res) => {
    const [rows] = await db.query('SELECT data FROM teams WHERE id = ?', [req.params.id]);
    if (!rows.length) return bad(res, 404, '없는 팀입니다.');
    res.json({ ok: true, team: normTeam(json(rows[0].data)) });
}));

// 팀 해체: 팀장, 운영진만. 팀 문서와 일정도 함께 사라짐
router.delete('/teams/:id', h(async (req, res) => {
    const [rows] = await db.query('SELECT data FROM teams WHERE id = ?', [req.params.id]);
    if (!rows.length) return bad(res, 404, '없는 팀입니다.');
    const t = normTeam(json(rows[0].data));
    if (t.leader !== req.user.name && req.user.role !== 'admin') return bad(res, 403, '팀장만 팀을 해체할 수 있습니다.');
    await db.query('DELETE FROM teams WHERE id = ?', [req.params.id]);
    await db.query('DELETE FROM team_invites WHERE team_id = ?', [req.params.id]);
    res.json({ ok: true });
}));

/* 초대: 팀장이 '팀 구함'에 있는 사람을 부르고, 받은 사람이 수락하거나 거절 */
router.post('/teams/:id/invite', h(async (req, res) => {
    const name = str(req.body.name, 50);
    if (!name) return bad(res, 400, '초대할 사람을 고르세요.');
    const [rows] = await db.query('SELECT data FROM teams WHERE id = ?', [req.params.id]);
    if (!rows.length) return bad(res, 404, '없는 팀입니다.');
    const t = normTeam(json(rows[0].data));
    if (t.leader !== req.user.name && req.user.role !== 'admin') return bad(res, 403, '팀장만 초대할 수 있습니다.');
    if (t.members.includes(name)) return bad(res, 409, '이미 팀원입니다.');
    if (t.members.length >= t.cap) return bad(res, 409, '정원이 찼습니다.');
    const [[u]] = await db.query("SELECT 1 AS ok FROM users WHERE name = ? AND role IN ('member','admin') LIMIT 1", [name]);
    if (!u) return bad(res, 404, '그 이름의 부원이 없습니다.');
    const [dup] = await db.query('SELECT id FROM team_invites WHERE team_id = ? AND name = ?', [req.params.id, name]);
    if (dup.length) return res.json({ ok: true, id: dup[0].id });
    const [r] = await db.query('INSERT INTO team_invites (team_id, name, invited_by) VALUES (?, ?, ?)', [req.params.id, name, req.user.id]);
    res.json({ ok: true, id: r.insertId });
}));

// 초대 취소(팀장, 운영진) 또는 거절(받은 사람)
router.delete('/invites/:id', h(async (req, res) => {
    const [[inv]] = await db.query('SELECT team_id, name FROM team_invites WHERE id = ?', [Number(req.params.id)]);
    if (!inv) return bad(res, 404, '없는 초대입니다.');
    if (inv.name !== req.user.name && req.user.role !== 'admin') {
        const [rows] = await db.query('SELECT data FROM teams WHERE id = ?', [inv.team_id]);
        const t = rows.length ? normTeam(json(rows[0].data)) : null;
        if (!t || t.leader !== req.user.name) return bad(res, 403, '이 초대를 지울 수 없습니다.');
    }
    await db.query('DELETE FROM team_invites WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
}));

// 초대 수락: 팀을 잠그고 정원 확인 후 멤버로
router.post('/invites/:id/accept', h(async (req, res) => {
    const [[inv]] = await db.query('SELECT id, team_id, name FROM team_invites WHERE id = ?', [Number(req.params.id)]);
    if (!inv || inv.name !== req.user.name) return bad(res, 404, '없는 초대입니다.');
    const [exists] = await db.query('SELECT 1 FROM teams WHERE id = ?', [inv.team_id]);
    if (!exists.length) { await db.query('DELETE FROM team_invites WHERE team_id = ?', [inv.team_id]); return bad(res, 404, '팀이 해체되었습니다.'); }
    req.params.id = inv.team_id;
    await withTeam(req, res, async (conn, t) => {
        if (!t) return { status: 404, message: '팀이 해체되었습니다.' };
        if (!t.members.includes(req.user.name)) {
            if (t.members.length >= t.cap) return { status: 409, message: '그 사이 정원이 찼습니다.' };
            t.members.push(req.user.name);
            t.requests = t.requests.filter(r => r.name !== req.user.name);
            if (t.members.length >= t.cap) t.recruit.open = false;
            await saveTeam(conn, inv.team_id, t, req.user.id, false);
        }
        await conn.query('DELETE FROM team_invites WHERE name = ? AND team_id = ?', [req.user.name, inv.team_id]);
        await conn.query('DELETE FROM team_pool WHERE uid = ?', [req.user.id]);
    });
}));

router.post('/pool', h(async (req, res) => {
    const skills = str(req.body.skills, 200);
    if (!skills) return bad(res, 400, '기술을 적어 주세요.');
    await db.query(
        'INSERT INTO team_pool (uid, skills, note) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE skills = VALUES(skills), note = VALUES(note)',
        [req.user.id, skills, str(req.body.note, 200)]
    );
    res.json({ ok: true });
}));

router.delete('/pool', h(async (req, res) => {
    await db.query('DELETE FROM team_pool WHERE uid = ?', [req.user.id]);
    res.json({ ok: true });
}));

/* 운영진: 지원서 심사 */

const STATUSES = ['new', 'review', 'interview', 'pass', 'fail'];

router.patch('/applicants/:id', adminOnly, h(async (req, res) => {
    const id = appIdFromCode(req.params.id);
    if (!id) return bad(res, 400, '지원서 번호가 올바르지 않습니다.');
    const b = req.body || {};
    const sets = [], vals = [];
    if (b.status !== undefined) {
        if (!STATUSES.includes(b.status)) return bad(res, 400, '상태 값이 올바르지 않습니다.');
        sets.push('status = ?'); vals.push(b.status);
    }
    if (b.score !== undefined) {
        const s = b.score === null ? null : Number(b.score);
        if (s !== null && !(s >= 1 && s <= 5)) return bad(res, 400, '점수는 1~5 사이로 주세요.');
        sets.push('score = ?'); vals.push(s);
    }
    if (b.memo !== undefined) { sets.push('memo = ?'); vals.push(str(b.memo, 5000)); }
    // 기본 정보(이름, 학번, 연락처, 이메일) 오타 고치기
    const info = {}; for (const k of ['name', 'sid', 'phone', 'email']) if (b[k] !== undefined) info[k] = str(b[k], 100);
    if (Object.keys(info).length) {
        const badInfo = checkApplication(info, { partial: true });
        if (badInfo) return bad(res, 400, badInfo.message, badInfo.field);
        for (const [k, v] of Object.entries(info)) { sets.push(`${k} = ?`); vals.push(v); }
    }
    if (b.interviewAt !== undefined) {
        const at = b.interviewAt ? String(b.interviewAt) : null;
        if (at && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return bad(res, 400, '면접 시간 형식이 올바르지 않습니다.');
        sets.push('interview_at = ?'); vals.push(at ? at.replace('T', ' ') + ':00' : null);
    }
    if (b.ivReq !== undefined) { sets.push('iv_request = ?'); vals.push(b.ivReq ? str(b.ivReq, 1000) : null); }
    if (typeof b.interviewPlace === 'string') await setSetting('interviewPlace', str(b.interviewPlace, 100));
    if (!sets.length) return res.json({ ok: true });

    const [r] = await db.query(`UPDATE applications SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
    if (!r.affectedRows) return bad(res, 404, '없는 지원서입니다.');
    res.json({ ok: true });
}));

// 결과 발표: 지금 합격/불합격인 지원서를 모두 지원자 화면에 공개
router.post('/applicants/release', adminOnly, h(async (req, res) => {
    const [rows] = await db.query("SELECT id FROM applications WHERE status IN ('pass', 'fail')");
    const prev = asArr(await getSetting('resultsReleased', []));
    const ids = [...new Set([...prev, ...rows.map(r => r.id)])];
    await setSetting('resultsReleased', ids);
    res.json({ ok: true, released: rows.length - rows.filter(r => prev.includes(r.id)).length });
}));

// 지원서 삭제. 연결된 계정은 남음
router.delete('/applicants/:id', adminOnly, h(async (req, res) => {
    const id = appIdFromCode(req.params.id);
    if (!id) return bad(res, 400, '지원서 번호가 올바르지 않습니다.');
    const [r] = await db.query('DELETE FROM applications WHERE id = ?', [id]);
    if (!r.affectedRows) return bad(res, 404, '없는 지원서입니다.');
    res.json({ ok: true });
}));

/* 운영진: 부원 관리
   부원 = users.role 이 member 또는 admin. 추가는 이미 가입한 계정(지원자, 학생)을 부원으로 올리는 방식,
   내보내기는 계정을 지우지 않고 학생으로 내림 (출석, 과제 기록은 남음) */

const trackNames = async () => (await loadTracks()).map(t => t.name);
const memberOut = async uid => (await memberStats()).find(m => m.uid === uid) || null;
const sameNameMember = async (name, uid) =>
    (await db.query("SELECT 1 FROM users WHERE name = ? AND uid <> ? AND role IN ('member','admin') LIMIT 1", [name, uid]))[0].length > 0;

// 공통 입력 검사: 기수, 트랙, 직책, 권한
function memberFields(b, sets, vals, names) {
    if (b.gen !== undefined) {
        const g = str(b.gen, 10);
        if (g && !/^\d{1,2}기$/.test(g)) return '기수는 "3기" 처럼 적어 주세요.';
        sets.push('gen = ?'); vals.push(g || null);
    }
    if (b.track !== undefined) {
        if (b.track && !names.includes(b.track)) return '없는 트랙입니다.';
        sets.push('track = ?'); vals.push(b.track || null);
    }
    if (b.position !== undefined) { sets.push('position = ?'); vals.push(str(b.position, 20) || null); }
    if (b.role !== undefined) {
        if (!['member', 'admin'].includes(b.role)) return '권한 값이 올바르지 않습니다.';
        sets.push('role = ?'); vals.push(b.role);
    }
    return null;
}

router.post('/members', adminOnly, h(async (req, res) => {
    const b = req.body || {};
    const uid = str(b.uid, 32);
    const [[u]] = await db.query('SELECT uid, name, role FROM users WHERE uid = ?', [uid]);
    if (!u) return bad(res, 404, '그 학번으로 가입한 계정이 없습니다. 먼저 사이트에서 가입하도록 안내해 주세요.', 'uid');
    if (['member', 'admin'].includes(u.role)) return bad(res, 409, '이미 부원입니다.', 'uid');
    if (u.role === 'teacher') return bad(res, 400, '선생님 계정은 부원으로 올릴 수 없습니다.');
    if (await sameNameMember(u.name, uid)) return bad(res, 409, `같은 이름의 부원(${u.name})이 이미 있습니다. 팀 화면은 이름으로 부원을 구분하므로 이름이 겹치면 등록할 수 없습니다.`);
    const sets = [], vals = [];
    const err = memberFields({ role: 'member', ...b }, sets, vals, await trackNames());
    if (err) return bad(res, 400, err);
    await db.query(`UPDATE users SET ${sets.join(', ')} WHERE uid = ?`, [...vals, uid]);
    // 지원서에서 올린 경우 합격 처리
    if (b.appId) { const id = appIdFromCode(b.appId); if (id) await db.query("UPDATE applications SET status = 'pass' WHERE id = ? AND uid = ?", [id, uid]); }
    res.json({ ok: true, member: await memberOut(uid) });
}));

router.patch('/members/:uid', adminOnly, h(async (req, res) => {
    const uid = req.params.uid, b = req.body || {};
    const [[u]] = await db.query("SELECT uid, role FROM users WHERE uid = ? AND role IN ('member','admin')", [uid]);
    if (!u) return bad(res, 404, '없는 부원입니다.');
    if (uid === req.user.id && b.role && b.role !== 'admin') return bad(res, 400, '자기 자신의 운영진 권한은 뺄 수 없습니다.');
    const sets = [], vals = [];
    const err = memberFields(b, sets, vals, await trackNames());
    if (err) return bad(res, 400, err);
    if (sets.length) await db.query(`UPDATE users SET ${sets.join(', ')} WHERE uid = ?`, [...vals, uid]);
    res.json({ ok: true, member: await memberOut(uid) });
}));

router.delete('/members/:uid', adminOnly, h(async (req, res) => {
    const uid = req.params.uid;
    if (uid === req.user.id) return bad(res, 400, '자기 자신은 내보낼 수 없습니다.');
    const [r] = await db.query(
        "UPDATE users SET role = 'student', position = NULL WHERE uid = ? AND role IN ('member','admin')", [uid]);
    if (!r.affectedRows) return bad(res, 404, '없는 부원입니다.');
    await db.query('DELETE FROM team_pool WHERE uid = ?', [uid]);
    res.json({ ok: true });
}));

/* 운영진: 트랙 관리 (tools/tracks.js) */

// 입력 검사. 고칠 때는 보낸 칸만
function trackFields(b, partial) {
    const out = {}, has = k => !partial || b[k] !== undefined;
    if (has('name')) {
        const n = str(b.name, 20);
        if (!/^[A-Za-z0-9가-힣][A-Za-z0-9가-힣 +#.&-]{0,19}$/.test(n)) return { err: '짧은 이름은 20자 안의 글자, 숫자로 적어 주세요. 예: Web' };
        out.name = n;
    }
    if (has('title')) { out.title = str(b.title, 40); if (!out.title) return { err: '표시 이름을 적어 주세요.' }; }
    if (has('sym')) out.sym = str(b.sym, 10);
    if (has('summary')) out.summary = str(b.summary, 100);
    if (has('descr')) out.descr = str(b.descr, 2000);
    if (has('stack')) out.stack = str(b.stack, 100);
    if (has('weeks') || has('now')) {
        const w = Number(b.weeks ?? 0), n = Number(b.now ?? 0);
        if (!Number.isInteger(w) || w < 0 || w > 52) return { err: '전체 주차는 0~52 사이로 적어 주세요.' };
        if (!Number.isInteger(n) || n < 0 || n > w) return { err: '지금 주차는 전체 주차를 넘을 수 없습니다.' };
        out.weeks = w; out.cur_week = n;
    }
    if (b.recruiting !== undefined) out.recruiting = b.recruiting ? 1 : 0;
    else if (!partial) out.recruiting = 1;   // 새 트랙은 기본으로 지원 받기
    return { out };
}
const trackOut = async id => (await loadTracks()).find(t => t.id === id) || null;

router.post('/tracks', adminOnly, h(async (req, res) => {
    const { err, out } = trackFields(req.body || {}, false);
    if (err) return bad(res, 400, err);
    // id: 짧은 이름을 영문 소문자로. 한글뿐이거나 겹치면 t2, t3 ...
    const [rows] = await db.query('SELECT id, name FROM tracks');
    if (rows.some(r => r.name.toLowerCase() === out.name.toLowerCase())) return bad(res, 409, '같은 이름의 트랙이 이미 있습니다.', 'name');
    let id = out.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 't';
    const ids = new Set(rows.map(r => r.id));
    for (let i = 2; ids.has(id); i++) id = id.replace(/\d*$/, '') + i;
    const [[{ s }]] = await db.query('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM tracks');
    const cols = { id, sort: s, ...out };
    await db.query(`INSERT INTO tracks (${Object.keys(cols).join(', ')}) VALUES (${Object.keys(cols).map(() => '?').join(', ')})`, Object.values(cols));
    res.json({ ok: true, track: await trackOut(id) });
}));

// 순서: 화면에 보이는 순서대로 id 목록
router.put('/tracks/order', adminOnly, h(async (req, res) => {
    const ids = asArr(req.body && req.body.ids).map(String);
    for (let i = 0; i < ids.length; i++) await db.query('UPDATE tracks SET sort = ? WHERE id = ?', [i + 1, ids[i]]);
    res.json({ ok: true });
}));

router.patch('/tracks/:id', adminOnly, h(async (req, res) => {
    const { err, out } = trackFields(req.body || {}, true);
    if (err) return bad(res, 400, err);
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const [[t]] = await conn.query('SELECT id, name FROM tracks WHERE id = ? FOR UPDATE', [req.params.id]);
        if (!t) { await conn.rollback(); return bad(res, 404, '없는 트랙입니다.'); }
        if (out.name && out.name !== t.name) {
            const [dup] = await conn.query('SELECT 1 FROM tracks WHERE LOWER(name) = LOWER(?) AND id <> ?', [out.name, t.id]);
            if (dup.length) { await conn.rollback(); return bad(res, 409, '같은 이름의 트랙이 이미 있습니다.', 'name'); }
            // 이름을 바꾸면 그 트랙 부원과 과제도 새 이름으로
            await conn.query('UPDATE users SET track = ? WHERE track = ?', [out.name, t.name]);
            await conn.query('UPDATE assignments SET track = ? WHERE track = ?', [out.name, t.name]);
        }
        if (Object.keys(out).length) {
            await conn.query(`UPDATE tracks SET ${Object.keys(out).map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...Object.values(out), t.id]);
        }
        await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    res.json({ ok: true, track: await trackOut(req.params.id) });
}));

router.delete('/tracks/:id', adminOnly, h(async (req, res) => {
    const [[t]] = await db.query('SELECT name FROM tracks WHERE id = ?', [req.params.id]);
    if (!t) return bad(res, 404, '없는 트랙입니다.');
    const [[{ m }]] = await db.query("SELECT COUNT(*) AS m FROM users WHERE track = ? AND role IN ('member','admin')", [t.name]);
    const [[{ a }]] = await db.query('SELECT COUNT(*) AS a FROM assignments WHERE track = ?', [t.name]);
    if (m || a) return bad(res, 409, `이 트랙에 ${[m && `부원 ${m}명`, a && `과제 ${a}개`].filter(Boolean).join(', ')}이 있습니다. 먼저 옮기거나 '지원 받기'를 꺼 두세요.`);
    await db.query('DELETE FROM tracks WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
}));

module.exports = router;
