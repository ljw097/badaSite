/* 화면에 넘길 데이터(BADA_DATA)를 DB에서 만들어 주는 곳.
   모양은 views/partials/{inside,outside}/config.html 의 데모 DATA 와 같게 맞춘다. */
const db = require('./db');
const { loadTracks, trackNamer } = require('./tracks');

// DB 문자열 'YYYY-MM-DD HH:MM:SS' -> 화면용 'YYYY-MM-DDTHH:MM'
const dt = s => (s ? String(s).slice(0, 16).replace(' ', 'T') : null);
const day = s => (s ? String(s).slice(0, 10) : null);
const hm = s => (s ? String(s).slice(0, 5) : '');
const ms = s => new Date(String(s).replace(' ', 'T') + '+09:00').getTime();

const kstNow = () => new Date(Date.now() + 9 * 3600 * 1000);
const todayKST = () => kstNow().toISOString().slice(0, 10);

// 학년도는 3월에 시작
function schoolYearStart() {
    const n = kstNow();
    const y = n.getUTCMonth() + 1 >= 3 ? n.getUTCFullYear() : n.getUTCFullYear() - 1;
    return `${y}-03-01`;
}


// 지원서 번호: BADA-2026-0012 <-> 12
const appCode = row => `BADA-${String(row.created_at || new Date().getFullYear()).slice(0, 4)}-${String(row.id).padStart(4, '0')}`;
const appIdFromCode = code => {
    const m = /(\d+)$/.exec(String(code));
    return m ? Number(m[1]) : null;
};

// 학번 10312 -> '1학년 3반'
const sidToGrade = sid => (/^\d{5}$/.test(sid) ? `${sid[0]}학년 ${Number(sid.slice(1, 3))}반` : sid);

async function getSetting(k, def = null) {
    const [rows] = await db.query('SELECT v FROM settings WHERE k = ?', [k]);
    return rows.length ? json(rows[0].v) : def;
}
async function setSetting(k, v) {
    await db.query('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, JSON.stringify(v)]);
}

// JSON 칸: MySQL 은 객체로, MariaDB 는 문자열로 돌려줘서 둘 다 받음
const json = v => {
    if (typeof v !== 'string' || !/^\s*[[{]/.test(v)) return v;   // 이미 풀린 값(문자열 설정 포함)은 그대로
    try { return JSON.parse(v); } catch (e) { return v; }
};
const asArr = v => { v = json(v); return Array.isArray(v) ? v : []; };
// 팀 JSON 이 빠진 칸 없이 오도록
const normTeam = t => ({
    ...t,
    members: asArr(t.members), requests: asArr(t.requests), cards: asArr(t.cards),
    events: asArr(t.events), pages: asArr(t.pages),
    recruit: t.recruit || { open: false, need: [], idea: '' },
});

async function loadTeams() {
    const [rows] = await db.query('SELECT data FROM teams ORDER BY updated_at');
    return rows.map(r => normTeam(json(r.data)));
}

/* 출석률: 이번 학년도에 지난 정기 모임(meet) 기준. 출석, 공결 1, 지각 0.5, 기록 없음 = 결석 */
async function memberStats() {
    const from = schoolYearStart(), today = todayKST();
    const [[{ meets }]] = await db.query(
        "SELECT COUNT(*) AS meets FROM events WHERE is_inside = 1 AND type = 'meet' AND date >= ? AND date < ?",
        [from, today]
    );
    const [rows] = await db.query(
        `SELECT u.uid, u.name, u.gen, u.track, u.role, u.position,
                COALESCE(SUM(a.status IN ('ok','excused')), 0) AS ok,
                COALESCE(SUM(a.status = 'late'), 0) AS late
         FROM users u
         LEFT JOIN attendance a ON a.uid = u.uid
              AND a.event_id IN (SELECT id FROM events WHERE is_inside = 1 AND type = 'meet' AND date >= ? AND date < ?)
         WHERE u.role IN ('member','admin')
         GROUP BY u.uid ORDER BY u.gen, u.name`,
        [from, today]
    );
    return rows.map(r => ({
        uid: r.uid, name: r.name, gen: r.gen || '', track: r.track || '',
        role: r.position || (r.role === 'admin' ? '운영진' : '부원'),
        level: r.role, position: r.position || '',                     // 관리용: 'admin' | 'member', 직책
        att: meets ? Math.round(((Number(r.ok) + Number(r.late) * 0.5) / meets) * 100) : null,   // 모임이 없으면 null(-)
    }));
}

/* 부원 화면 (inside) */

async function insideData(user) {
    const today = todayKST();
    const admin = user.role === 'admin';

    const [noticeRows] = await db.query(
        'SELECT id, title, body, author, pin, created_at FROM notices ORDER BY created_at DESC LIMIT 200'
    );
    const notices = noticeRows.map(n => ({ id: n.id, title: n.title, body: n.body || '', by: n.author, at: dt(n.created_at), pin: !!n.pin }));

    const [eventRows] = await db.query(
        'SELECT id, date, time, title, type, place, is_public FROM events WHERE is_inside = 1 AND date >= ? - INTERVAL 180 DAY ORDER BY date, time',
        [today]
    );
    const events = eventRows.map(e => ({ id: e.id, date: day(e.date), time: hm(e.time), title: e.title, type: e.type, place: e.place || '', pub: !!e.is_public }));

    // 내 출석 기록 (지난 모임, 오래된 것부터)
    const [attRows] = await db.query(
        `SELECT a.status FROM events e LEFT JOIN attendance a ON a.event_id = e.id AND a.uid = ?
         WHERE e.is_inside = 1 AND e.type = 'meet' AND e.date >= ? AND e.date < ? ORDER BY e.date`,
        [user.id, schoolYearStart(), today]
    );
    const attendance = attRows.map(r => r.status || 'absent');

    const [todayRows] = await db.query(
        `SELECT a.status, a.checked_at FROM attendance a JOIN events e ON e.id = a.event_id
         WHERE a.uid = ? AND e.type = 'meet' AND e.date = ? LIMIT 1`,
        [user.id, today]
    );
    const todayCheckin = todayRows[0] ? { time: hm(String(todayRows[0].checked_at).slice(11)), late: todayRows[0].status === 'late' } : null;

    const [asgRows] = await db.query(
        `SELECT a.id, a.track, a.week, a.title, a.due, s.url, s.status AS sst, s.feedback, s.submitted_at
         FROM assignments a LEFT JOIN submissions s ON s.assignment_id = a.id AND s.uid = ?
         ORDER BY a.due DESC`,
        [user.id]
    );
    const assignments = asgRows.map(a => {
        const due = day(a.due);
        let status = 'todo';
        if (a.sst === 'done') status = 'done';
        else if (a.sst === 'review') status = day(a.submitted_at) > due ? 'late' : 'review';
        return { id: a.id, track: a.track, week: a.week, title: a.title, due, status, url: a.url || undefined, feedback: a.feedback || undefined };
    });

    const teams = await loadTeams();
    const inHackathon = new Set(teams.filter(t => t.kind === 'hackathon').flatMap(t => t.members));
    const [poolRows] = await db.query(
        'SELECT u.name, u.gen, u.track, p.skills, p.note FROM team_pool p JOIN users u ON u.uid = p.uid'
    );
    const pool = poolRows.filter(p => !inHackathon.has(p.name)).map(p => ({ ...p, gen: p.gen || '', track: p.track || '', note: p.note || '' }));

    // 초대: 내가 받은 것, 내가 팀장인(운영진은 모든) 팀이 보낸 것. 해체된 팀의 초대는 빼고
    const teamById = Object.fromEntries(teams.map(t => [t.id, t]));
    const [invRows] = await db.query('SELECT id, team_id, name, created_at FROM team_invites ORDER BY created_at');
    const invites = invRows.filter(i => teamById[i.team_id]).map(i => ({ id: i.id, team: i.team_id, name: i.name, at: day(i.created_at) }));
    const myInvites = invites.filter(i => i.name === user.name && !teamById[i.team].members.includes(user.name))
        .map(i => ({ ...i, teamName: teamById[i.team].name, leader: teamById[i.team].leader }));
    const sentInvites = invites.filter(i => admin || teamById[i.team].leader === user.name);

    const trackList = await loadTracks(), tn = await trackNamer();
    const stats = await memberStats();
    // 학번(uid), 출석률, 권한은 운영진에게만
    const members = stats.map(({ uid, level, position, ...m }) => (admin ? { uid, level, position, ...m } : { ...m, att: null }));

    const data = {
        notices, events, attendance, todayCheckin, assignments, teams, pool, members, myInvites, sentInvites,
        tracks: Object.fromEntries(trackList.filter(t => t.weeks > 0).map(t => [t.name, { weeks: t.weeks, now: t.now, title: t.title }])),
        trackList,
        formation: await getSetting('formation', null),
        interviewPlace: await getSetting('interviewPlace', ''),
        applicants: [],
    };

    if (admin) {
        const [apps] = await db.query('SELECT a.*, u.role AS account_role FROM applications a LEFT JOIN users u ON u.uid = a.uid ORDER BY a.created_at DESC');
        const released = new Set(asArr(await getSetting('resultsReleased', [])));
        data.applicants = apps.map(a => ({
            released: released.has(a.id),
            id: appCode(a), name: a.name, grade: sidToGrade(a.sid),
            track: asArr(a.tracks).map(tn).join(', '),
            at: day(a.created_at), status: a.status, score: a.score, memo: a.memo || '',
            iv: dt(a.interview_at), ivReq: a.iv_request || null,
            sid: a.sid, phone: a.phone, email: a.email,
            tracks: asArr(a.tracks).map(tn), level: a.level || '', langs: asArr(a.langs),
            motive: a.motive || '', build: a.build || '', link: a.link || '', slots: asArr(a.slots),
            account: a.uid || null, accountRole: a.account_role || null,
        }));

        const [codes] = await db.query(
            'SELECT code, created_at, expires_at FROM attend_codes WHERE expires_at > NOW() ORDER BY id DESC LIMIT 1'
        );
        data.attendCode = codes[0] ? { code: codes[0].code, start: ms(codes[0].created_at), exp: ms(codes[0].expires_at) } : null;

        const [log] = await db.query(
            `SELECT u.name, a.checked_at FROM attendance a JOIN users u ON u.uid = a.uid JOIN events e ON e.id = a.event_id
             WHERE e.type = 'meet' AND e.date = ? ORDER BY a.checked_at DESC`,
            [today]
        );
        data.codelog = log.map(l => ({ name: l.name, time: hm(String(l.checked_at).slice(11)) }));

        // 제출물 리뷰, 코드 리뷰 요청, Q&A, 활동 기록
        const [subs] = await db.query(
            `SELECT s.assignment_id, s.uid, u.name, s.url, s.memo, s.status, s.feedback, s.submitted_at
             FROM submissions s JOIN users u ON u.uid = s.uid ORDER BY s.submitted_at DESC`
        );
        data.submissions = subs.map(s => ({ aid: s.assignment_id, uid: s.uid, name: s.name, url: s.url, memo: s.memo || '', status: s.status, feedback: s.feedback || '', at: dt(s.submitted_at) }));
        const [revs] = await db.query(
            `SELECT r.id, u.name, r.url, r.reviewer, r.memo, r.done, r.created_at FROM review_requests r JOIN users u ON u.uid = r.uid
             ORDER BY r.done, r.created_at DESC LIMIT 100`
        );
        data.reviewRequests = revs.map(r => ({ id: r.id, name: r.name, url: r.url, reviewer: r.reviewer || '', memo: r.memo || '', done: !!r.done, at: dt(r.created_at) }));
        const [qs] = await db.query(
            `SELECT q.id, q.q, q.a, q.anonymous, q.created_at, q.answered_at, u.name, u.role
             FROM qna q LEFT JOIN users u ON u.uid = q.uid ORDER BY q.a IS NOT NULL, q.created_at DESC LIMIT 300`
        );
        data.qna = qs.map(q => ({ id: q.id, q: q.q, a: q.a || '', at: dt(q.created_at), answeredAt: dt(q.answered_at), who: q.anonymous ? '익명' : (q.name || '탈퇴한 계정'), role: q.role || '' }));
        const [acts] = await db.query('SELECT id, date, title, `desc` FROM activity_log ORDER BY date DESC, id DESC LIMIT 300');
        data.activity = acts.map(a => ({ id: a.id, date: day(a.date), title: a.title, desc: a.desc || '' }));
    }
    return data;
}

/* 비부원 화면 (outside) */

/* 지원서 검사: 지원서 화면(apply.js)의 RULES 와 같은 조건. 틀리면 { field, message } */
const APP_EDITABLE = ['new'];   // 지원자가 직접 고칠 수 있는 상태 (운영진이 검토를 시작하기 전)
function checkApplication(a, { partial = false } = {}) {
    const has = k => !partial || a[k] !== undefined;
    if (has('name') && !/^[가-힣A-Za-z][가-힣A-Za-z .'-]{0,19}$/.test(a.name || '')) return { field: 'name', message: '이름은 한글 또는 영문 20자 이내로 적어 주세요.' };
    if (has('sid') && !/^\d{5}$/.test(a.sid || '')) return { field: 'sid', message: '학번 5자리를 적어 주세요. (예: 20512)' };
    if (has('phone') && !/^01[016789]-?\d{3,4}-?\d{4}$/.test(a.phone || '')) return { field: 'phone', message: '연락처를 010-0000-0000 형식으로 적어 주세요.' };
    if (has('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email || '')) return { field: 'email', message: '이메일 형식이 올바르지 않습니다.' };
    if (partial) return null;
    if (!a.tracks.length || a.tracks.length > 2) return { field: 'tracks', message: '트랙을 1~2개 골라 주세요.' };
    if (!['0', '1', '2', '3'].includes(a.level)) return { field: 'level', message: '지금 수준을 골라 주세요.' };
    if (a.motive.length < 100 || a.motive.length > 600) return { field: 'motive', message: '지원 동기는 100~600자로 적어 주세요.' };
    if (a.build.length > 300) return { field: 'build', message: '만들어 보고 싶은 것은 300자 이내로 적어 주세요.' };
    if (a.link && !/^https?:\/\/\S+\.\S+$/.test(a.link)) return { field: 'link', message: 'https:// 로 시작하는 주소를 적어 주세요.' };
    if (a.langs.length > 20 || a.slots.length > 60) return { field: 'langs', message: '고른 항목이 너무 많습니다.' };
    return null;
}

async function findApplication(user) {
    const [rows] = await db.query(
        'SELECT * FROM applications WHERE uid = ? ORDER BY created_at DESC LIMIT 1',
        [user.id]
    );
    return rows[0] || null;
}

async function applicationView(user) {
    const a = await findApplication(user);
    const plan = (await getSetting('applySteps', {})) || {};
    const plus = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const submitted = a ? day(a.created_at) : todayKST();
    const steps = {
        submitted,
        review: plan.review || plus(submitted, 1),
        interview: plan.interview || plus(submitted, 7),
        result: plan.result || plus(submitted, 14),
    };
    if (!a) return null;   // 화면에서 '아직 접수된 지원서가 없습니다'

    const stage = { new: 'submitted', review: 'review', interview: 'interview', pass: 'result', fail: 'result' }[a.status];
    // 합격/불합격은 운영진이 '결과 발표'를 누른 지원서만 지원자에게 보임 (settings.resultsReleased: 지원서 id 목록)
    const released = asArr(await getSetting('resultsReleased', [])).includes(a.id);
    return {
        id: appCode(a),
        track: asArr(a.tracks).map(await trackNamer()).join(', '),
        submittedAt: dt(a.created_at),
        stage, steps,
        interview: a.interview_at ? {
            at: dt(a.interview_at),
            place: await getSetting('interviewPlace', ''),
            note: await getSetting('interviewNote', ''),
        } : null,
        interviewRequest: a.iv_request ? { reason: a.iv_request } : null,
        result: released && ['pass', 'fail'].includes(a.status) ? a.status : null,
    };
}

async function reportData() {
    const from = schoolYearStart(), today = todayKST();
    const stats = await memberStats();
    const tracks = Object.fromEntries((await loadTracks()).map(t => [t.name, t]));

    const [[{ projects }]] = await db.query("SELECT COUNT(*) AS projects FROM projects WHERE status <> 'arch'");

    // 월별 정기 모임 수, 출석률, 과제 제출률
    const [meetRows] = await db.query(
        `SELECT DATE_FORMAT(e.date, '%Y-%m') AS ym, COUNT(DISTINCT e.id) AS meets,
                COALESCE(SUM(a.status IN ('ok','excused')), 0) + COALESCE(SUM(a.status = 'late'), 0) * 0.5 AS score
         FROM events e LEFT JOIN attendance a ON a.event_id = e.id
         WHERE e.is_inside = 1 AND e.type = 'meet' AND e.date >= ? AND e.date < ?
         GROUP BY ym`,
        [from, today]
    );
    const [asgRows] = await db.query(
        `SELECT DATE_FORMAT(a.due, '%Y-%m') AS ym, a.track, COUNT(DISTINCT a.id) AS n, COUNT(s.uid) AS subs
         FROM assignments a LEFT JOIN submissions s ON s.assignment_id = a.id
         WHERE a.due >= ? AND a.due < ? GROUP BY ym, a.track`,
        [from, today]
    );
    const perTrack = {};
    stats.forEach(m => { perTrack[m.track] = (perTrack[m.track] || 0) + 1; });
    const nMembers = stats.length || 1;

    const months = [];
    for (let d = new Date(from + 'T00:00:00Z'); d.toISOString().slice(0, 7) <= today.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) {
        months.push(d.toISOString().slice(0, 7));
    }
    const monthly = months.map(ym => {
        const m = meetRows.find(r => r.ym === ym);
        const a = asgRows.filter(r => r.ym === ym);
        const expected = a.reduce((s, r) => s + Number(r.n) * (perTrack[r.track] || 0), 0);
        const subs = a.reduce((s, r) => s + Number(r.subs), 0);
        return {
            m: `${Number(ym.slice(5))}월`,
            meets: m ? Number(m.meets) : 0,
            att: m ? Math.round((Number(m.score) / (Number(m.meets) * nMembers)) * 100) : 0,
            asg: expected ? Math.min(100, Math.round((subs / expected) * 100)) : 0,
        };
    }).filter(x => x.meets || x.asg);

    const allAsg = asgRows.reduce((s, r) => s + Number(r.n) * (perTrack[r.track] || 0), 0);
    const allSubs = asgRows.reduce((s, r) => s + Number(r.subs), 0);

    const [log] = await db.query('SELECT date, title, `desc` FROM activity_log ORDER BY date DESC LIMIT 30');

    return {
        members: stats.length,
        avgAtt: (a => (a.length ? Math.round(a.reduce((s, m) => s + m.att, 0) / a.length) : 0))(stats.filter(m => m.att != null)),
        submitRate: allAsg ? Math.min(100, Math.round((allSubs / allAsg) * 100)) : 0,
        projects: Number(projects),
        monthly: monthly.length ? monthly : [{ m: `${Number(today.slice(5, 7))}월`, meets: 0, att: 0, asg: 0 }],
        tracks: Object.entries(tracks).map(([name, t]) => ({ name, n: perTrack[name] || 0, week: `${t.now}/${t.weeks}` })),
        log: log.map(l => ({ date: day(l.date), title: l.title, desc: l.desc || '' })),
    };
}

async function outsideData(user) {
    const today = todayKST();

    const [evRows] = await db.query(
        `SELECT e.id, e.date, e.time, e.title, e.kind, e.place, e.cap, e.desc, e.audience,
                (SELECT COUNT(*) FROM event_joins j WHERE j.event_id = e.id) AS joined,
                EXISTS(SELECT 1 FROM event_joins j WHERE j.event_id = e.id AND j.uid = ?) AS mine
         FROM events e
         WHERE e.audience IS NOT NULL AND FIND_IN_SET(?, e.audience) AND e.date >= ? - INTERVAL 30 DAY
         ORDER BY e.date, e.time`,
        [user.id, user.type, today]
    );
    const events = evRows.map(e => ({
        id: String(e.id), title: e.title, kind: e.kind || '행사', date: day(e.date), time: hm(e.time),
        place: e.place || '', cap: e.cap, joined: Number(e.joined), mine: !!e.mine,
        for: String(e.audience).split(','), desc: e.desc || '',
    }));

    const [projects] = await db.query('SELECT id, name, `desc`, stack, team, status, year, url FROM projects ORDER BY sort, name');

    const [qRows] = await db.query(
        'SELECT id, q, a, created_at FROM qna WHERE a IS NOT NULL AND (uid IS NULL OR uid <> ?) ORDER BY answered_at DESC LIMIT 100',
        [user.id]
    );
    const [myRows] = await db.query('SELECT id, q, a, anonymous, created_at FROM qna WHERE uid = ? ORDER BY created_at DESC', [user.id]);

    const data = {
        events,
        projects: projects.map(p => ({ ...p, desc: p.desc || '', stack: p.stack || '', team: p.team || '', year: p.year || '', url: p.url || '' })),
        qna: qRows.map(q => ({ id: q.id, q: q.q, a: q.a, at: day(q.created_at) })),
        myq: myRows.map(q => ({ id: q.id, q: q.q, a: q.a, at: day(q.created_at), anon: !!q.anonymous })),
        application: null,
        report: null,
    };
    if (user.type === 'applicant') data.application = await applicationView(user);
    if (user.type === 'teacher') data.report = await reportData();
    return data;
}

module.exports = {
    dt, day, hm, ms, todayKST, appCode, appIdFromCode, sidToGrade,
    json, getSetting, setSetting, normTeam, findApplication, checkApplication, APP_EDITABLE, insideData, outsideData, memberStats,
};
