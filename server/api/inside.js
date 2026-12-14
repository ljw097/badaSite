/* 부원 화면 API: /api/inside/*
   views/partials/inside/script.html 의 api(...) 호출과 짝. 응답은 모두 JSON */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('../tools/db');
const { isMember } = require('../tools/auth');
const { hm, ms, todayKST, appIdFromCode, normTeam, setSetting, json, memberStats } = require('../tools/data');

const bad = (res, status, message) => res.status(status).json({ ok: false, message });
const str = (v, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const asArr = v => (Array.isArray(v) ? v : []);
const isUrl = v => /^https?:\/\/\S+\.\S+/.test(v);

router.use((req, res, next) => {
    if (!req.user) return bad(res, 401, '로그인이 필요해요.');
    if (!isMember(req.user)) return bad(res, 403, '부원만 쓸 수 있어요.');
    next();
});
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : bad(res, 403, '운영진만 할 수 있어요.'));

// async 핸들러의 오류를 500 JSON 으로
const h = fn => (req, res) => fn(req, res).catch(err => {
    console.error('[api/inside]', req.method, req.path, err);
    bad(res, 500, '서버 오류가 났어요. 잠시 후 다시 시도해 주세요.');
});

async function todayMeet() {
    const [rows] = await db.query(
        "SELECT id, date, time FROM events WHERE is_inside = 1 AND type = 'meet' AND date = ? ORDER BY time LIMIT 1",
        [todayKST()]
    );
    return rows[0] || null;
}

/* 출석 */

// 부원: 코드 입력
router.post('/attend', h(async (req, res) => {
    const code = str(req.body.code, 4);
    if (!/^\d{4}$/.test(code)) return bad(res, 400, '코드 4자리를 입력하세요.');
    const meet = await todayMeet();
    if (!meet) return bad(res, 400, '오늘은 정기 모임이 없어요.');

    const [codes] = await db.query(
        'SELECT id FROM attend_codes WHERE event_id = ? AND code = ? AND expires_at > NOW() LIMIT 1',
        [meet.id, code]
    );
    if (!codes.length) return bad(res, 400, '코드가 맞지 않거나 만료됐어요.');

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
    if (!meet) return bad(res, 400, '오늘 정기 모임 일정이 없어요. 일정을 먼저 등록하세요.');
    const code = String(crypto.randomInt(10000)).padStart(4, '0');
    await db.query('UPDATE attend_codes SET expires_at = NOW() WHERE event_id = ? AND expires_at > NOW()', [meet.id]);
    const [r] = await db.query(
        'INSERT INTO attend_codes (event_id, code, created_by, expires_at) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE)',
        [meet.id, code, req.user.id, minutes]
    );
    const [[c]] = await db.query('SELECT created_at, expires_at FROM attend_codes WHERE id = ?', [r.insertId]);
    res.json({ ok: true, code, start: ms(c.created_at), exp: ms(c.expires_at) });
}));

// 운영진: 출석 마감
router.delete('/attend/code', adminOnly, h(async (req, res) => {
    await db.query('UPDATE attend_codes SET expires_at = NOW() WHERE expires_at > NOW()');
    res.json({ ok: true });
}));

/* 공지 */

router.post('/notices', adminOnly, h(async (req, res) => {
    const title = str(req.body.title, 200), body = str(req.body.body, 10000);
    if (!title) return bad(res, 400, '제목을 입력하세요.');
    const [r] = await db.query('INSERT INTO notices (title, body, author, pin) VALUES (?, ?, ?, ?)', [title, body, req.user.name, req.body.pin ? 1 : 0]);
    res.json({ ok: true, id: r.insertId });
}));

/* 과제, 리뷰 */

router.post('/assignments/:id', h(async (req, res) => {
    const url = str(req.body.url, 500), memo = str(req.body.memo, 2000);
    if (!isUrl(url)) return bad(res, 400, '링크를 확인해 주세요.');
    const [a] = await db.query('SELECT id FROM assignments WHERE id = ?', [req.params.id]);
    if (!a.length) return bad(res, 404, '없는 과제예요.');
    await db.query(
        `INSERT INTO submissions (assignment_id, uid, url, memo) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE url = VALUES(url), memo = VALUES(memo), status = 'review', submitted_at = NOW()`,
        [req.params.id, req.user.id, url, memo]
    );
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

async function lockTeam(conn, id) {
    const [rows] = await conn.query('SELECT data FROM teams WHERE id = ? FOR UPDATE', [id]);
    return rows[0] ? normTeam(json(rows[0].data)) : null;
}
async function saveTeam(conn, id, team, uid, isNew) {
    const json = JSON.stringify({ ...team, id });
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
        if (err.status === 413) return bad(res, 413, '팀 문서가 너무 커요. 페이지를 나눠 주세요.');
        throw err;
    } finally {
        conn.release();
    }
}

router.put('/teams/:id', h(async (req, res) => {
    const id = req.params.id;
    if (!/^[\w-]{1,40}$/.test(id)) return bad(res, 400, '팀 id 가 올바르지 않아요.');
    const t = req.body || {};
    if (typeof t.name !== 'string' || !Array.isArray(t.members)) return bad(res, 400, '팀 데이터가 올바르지 않아요.');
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
            if (mine && (!ex.recruit.open || ex.members.length >= ex.cap)) return { status: 409, message: '모집이 끝난 팀이에요.' };
            next = {
                ...ex,
                requests: [
                    ...ex.requests.filter(r => r.name !== me),
                    ...(mine ? [{ name: me, msg: str(mine.msg, 500) || '같이 하고 싶어요!', at: todayKST() }] : []),
                ],
            };
        }
        await saveTeam(conn, id, next, req.user.id, false);
    });
}));

router.post('/teams/:id/requests', h(async (req, res) => {
    const me = req.user.name;
    await withTeam(req, res, async (conn, ex) => {
        if (!ex) return { status: 404, message: '없는 팀이에요.' };
        if (ex.members.includes(me)) return { status: 409, message: '이미 팀원이에요.' };
        if (!ex.recruit.open || ex.members.length >= ex.cap) return { status: 409, message: '모집이 끝난 팀이에요.' };
        ex.requests = [...ex.requests.filter(r => r.name !== me), { name: me, msg: str(req.body.msg, 500) || '같이 하고 싶어요!', at: todayKST() }];
        await saveTeam(conn, req.params.id, ex, req.user.id, false);
    });
}));

router.post('/teams/:id/invite', h(async (req, res) => {
    const name = str(req.body.name, 50);
    const [rows] = await db.query('SELECT data FROM teams WHERE id = ?', [req.params.id]);
    if (!rows.length) return bad(res, 404, '없는 팀이에요.');
    const t = normTeam(json(rows[0].data));
    if (t.leader !== req.user.name && req.user.role !== 'admin') return bad(res, 403, '팀장만 초대할 수 있어요.');
    if (!name) return bad(res, 400, '초대할 사람을 고르세요.');
    await db.query('INSERT INTO team_invites (team_id, name, invited_by) VALUES (?, ?, ?)', [req.params.id, name, req.user.id]);
    res.json({ ok: true });
}));

/* 팀 구해요 */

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
    if (!id) return bad(res, 400, '지원서 번호가 올바르지 않아요.');
    const b = req.body || {};
    const sets = [], vals = [];
    if (b.status !== undefined) {
        if (!STATUSES.includes(b.status)) return bad(res, 400, '상태 값이 올바르지 않아요.');
        sets.push('status = ?'); vals.push(b.status);
    }
    if (b.score !== undefined) {
        const s = b.score === null ? null : Number(b.score);
        if (s !== null && !(s >= 1 && s <= 5)) return bad(res, 400, '점수는 1~5 예요.');
        sets.push('score = ?'); vals.push(s);
    }
    if (b.memo !== undefined) { sets.push('memo = ?'); vals.push(str(b.memo, 5000)); }
    if (b.interviewAt !== undefined) {
        const at = b.interviewAt ? String(b.interviewAt) : null;
        if (at && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return bad(res, 400, '면접 시간 형식이 올바르지 않아요.');
        sets.push('interview_at = ?'); vals.push(at ? at.replace('T', ' ') + ':00' : null);
    }
    if (b.ivReq !== undefined) { sets.push('iv_request = ?'); vals.push(b.ivReq ? str(b.ivReq, 1000) : null); }
    if (typeof b.interviewPlace === 'string') await setSetting('interviewPlace', str(b.interviewPlace, 100));
    if (!sets.length) return res.json({ ok: true });

    const [r] = await db.query(`UPDATE applications SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
    if (!r.affectedRows) return bad(res, 404, '없는 지원서예요.');
    res.json({ ok: true });
}));

/* 운영진: 부원 관리
   부원 = users.role 이 member 또는 admin. 추가는 이미 가입한 계정(지원자, 학생)을 부원으로 올리는 방식,
   내보내기는 계정을 지우지 않고 학생으로 내림 (출석, 과제 기록은 남음) */

const TRACKS = ['Web', 'Algorithm', 'AI', 'Systems'];
const memberOut = async uid => (await memberStats()).find(m => m.uid === uid) || null;
const sameNameMember = async (name, uid) =>
    (await db.query("SELECT 1 FROM users WHERE name = ? AND uid <> ? AND role IN ('member','admin') LIMIT 1", [name, uid]))[0].length > 0;

// 공통 입력 검사: 기수, 트랙, 직책, 권한
function memberFields(b, sets, vals) {
    if (b.gen !== undefined) {
        const g = str(b.gen, 10);
        if (g && !/^\d{1,2}기$/.test(g)) return '기수는 "3기" 처럼 적어 주세요.';
        sets.push('gen = ?'); vals.push(g || null);
    }
    if (b.track !== undefined) {
        if (b.track && !TRACKS.includes(b.track)) return '트랙 값이 올바르지 않아요.';
        sets.push('track = ?'); vals.push(b.track || null);
    }
    if (b.position !== undefined) { sets.push('position = ?'); vals.push(str(b.position, 20) || null); }
    if (b.role !== undefined) {
        if (!['member', 'admin'].includes(b.role)) return '권한 값이 올바르지 않아요.';
        sets.push('role = ?'); vals.push(b.role);
    }
    return null;
}

router.post('/members', adminOnly, h(async (req, res) => {
    const b = req.body || {};
    const uid = str(b.uid, 32);
    const [[u]] = await db.query('SELECT uid, name, role FROM users WHERE uid = ?', [uid]);
    if (!u) return bad(res, 404, '그 학번으로 가입한 계정이 없어요. 먼저 사이트에서 가입하게 해 주세요.');
    if (['member', 'admin'].includes(u.role)) return bad(res, 409, '이미 부원이에요.');
    if (u.role === 'teacher') return bad(res, 400, '선생님 계정은 부원으로 올릴 수 없어요.');
    if (await sameNameMember(u.name, uid)) return bad(res, 409, `같은 이름의 부원(${u.name})이 이미 있어요. 팀 화면이 이름으로 구분해서, 이름을 바꿔야 해요.`);
    const sets = [], vals = [];
    const err = memberFields({ role: 'member', ...b }, sets, vals);
    if (err) return bad(res, 400, err);
    await db.query(`UPDATE users SET ${sets.join(', ')} WHERE uid = ?`, [...vals, uid]);
    // 지원서에서 올린 경우 합격 처리
    if (b.appId) { const id = appIdFromCode(b.appId); if (id) await db.query("UPDATE applications SET status = 'pass' WHERE id = ? AND uid = ?", [id, uid]); }
    res.json({ ok: true, member: await memberOut(uid) });
}));

router.patch('/members/:uid', adminOnly, h(async (req, res) => {
    const uid = req.params.uid, b = req.body || {};
    const [[u]] = await db.query("SELECT uid, role FROM users WHERE uid = ? AND role IN ('member','admin')", [uid]);
    if (!u) return bad(res, 404, '없는 부원이에요.');
    if (uid === req.user.id && b.role && b.role !== 'admin') return bad(res, 400, '자기 자신의 운영진 권한은 뺄 수 없어요.');
    const sets = [], vals = [];
    const err = memberFields(b, sets, vals);
    if (err) return bad(res, 400, err);
    if (sets.length) await db.query(`UPDATE users SET ${sets.join(', ')} WHERE uid = ?`, [...vals, uid]);
    res.json({ ok: true, member: await memberOut(uid) });
}));

router.delete('/members/:uid', adminOnly, h(async (req, res) => {
    const uid = req.params.uid;
    if (uid === req.user.id) return bad(res, 400, '자기 자신은 내보낼 수 없어요.');
    const [r] = await db.query(
        "UPDATE users SET role = 'student', position = NULL WHERE uid = ? AND role IN ('member','admin')", [uid]);
    if (!r.affectedRows) return bad(res, 404, '없는 부원이에요.');
    await db.query('DELETE FROM team_pool WHERE uid = ?', [uid]);
    res.json({ ok: true });
}));

module.exports = router;
