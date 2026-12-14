const express = require('express');
const router = express.Router();
const db = require('../tools/db');
const { verifyPassword, hashPassword, isMember } = require('../tools/auth');
const { insideData, outsideData, appCode, sidToGrade } = require('../tools/data');

/* 공통 */
// req.user 는 server/index.js 의 attachUser 가 채움

const wantsJson = req => req.is('application/json') || (req.get('Accept') || '').includes('application/json');

// 부원(member/admin) 전용
const requireMember = (req, res, next) => {
    if (!req.user) return res.redirect('/login?error=expired');
    if (!isMember(req.user)) return res.redirect('/');
    next();
};

// 로그인한 비부원(applicant/student/teacher) 전용. types 를 주면 그 type 만
const requireOutside = (...types) => (req, res, next) => {
    if (!req.user) return res.redirect('/login?error=expired');
    if (isMember(req.user)) return res.redirect('/');
    if (types.length && !types.includes(req.user.type)) return res.redirect('/');
    next();
};

// 로그인한 사람용 화면 렌더. 부원 화면이면 insideData, 비부원 화면이면 outsideData 를 BADA_DATA 로 넘김
const page = view => async (req, res, next) => {
    try {
        const load = isMember(req.user) ? insideData : outsideData;
        res.render(view, { user: req.user, data: await load(req.user) });
    } catch (err) {
        next(err);
    }
};

// 로그인 전 / 부원 / 비부원 에 따라 다른 뷰를 고르는 주소 (/, /projects, /calendar)
const byState = ({ guest, inside, outside }) => (req, res) => {
    if (!req.user) return guest(req, res);
    if (isMember(req.user)) return inside ? inside(req, res) : res.redirect('/');
    return outside ? outside(req, res) : res.redirect('/');
};

/* 로그인 전에도 보이는 페이지 */

router.get('/', byState({
    guest: (req, res) => res.render('index'),
    inside: page('index_inside'),
    outside: page('index_outside'),
}));

router.get('/about', (req, res) => res.render('about'));
router.get('/tracks', (req, res) => res.render('tracks'));
router.get('/year', (req, res) => res.render('year'));
router.get('/join', (req, res) => res.render('join'));

router.get('/projects', byState({
    guest: async (req, res) => {
        let projects = [];
        try {
            [projects] = await db.query("SELECT name, `desc`, stack, status FROM projects WHERE status <> 'arch' ORDER BY sort, name");
        } catch (err) {
            console.error('[projects]', err.message);
        }
        res.render('projects', { data: { projects } });
    },
    inside: (req, res) => res.redirect('/team'),
    outside: page('outside_projects'),
}));

router.get('/calendar', byState({
    guest: async (req, res) => {
        try {
            const [rows] = await db.query(
                `SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, IFNULL(TIME_FORMAT(time, '%H:%i'), '') AS time,
                        title, type, IFNULL(place, '') AS place, IFNULL(\`desc\`, '') AS \`desc\`
                 FROM events WHERE is_public = 1 ORDER BY date, time`
            );
            res.render('calendar', { data: { calendar: rows } });
        } catch (err) {
            // DB 오류면 빈 일정으로 ('일정이 없어요')
            console.error('[calendar]', err.message);
            res.render('calendar', { data: { calendar: [] } });
        }
    },
    inside: page('inside_calendar'),
    outside: (req, res) => res.redirect('/events'),
}));

// 다른 화면에서 쓰는 별칭 (CONFIG.routes.inside / outside)
router.get(['/inside', '/outside'], (req, res) => res.redirect('/'));

/* 지원서 */

router.get('/apply', (req, res) => res.render('apply'));

router.post('/apply', async (req, res) => {
    const b = req.body || {};
    const str = v => (typeof v === 'string' ? v.trim() : '');
    const arr = v => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : []);

    const app = {
        name: str(b.name), sid: str(b.sid), phone: str(b.phone), email: str(b.email),
        tracks: arr(b.tracks), level: str(b.level), langs: arr(b.langs),
        motive: str(b.motive), build: str(b.build), link: str(b.link), slots: arr(b.slots),
    };

    if (!app.name || !app.sid || !app.phone || !app.email) {
        return res.status(400).json({ ok: false, message: '이름, 학번, 연락처, 이메일을 모두 적어 주세요.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(app.email)) {
        return res.status(400).json({ ok: false, message: '이메일 형식이 올바르지 않아요.' });
    }
    if (!app.tracks.length || app.tracks.length > 2) {
        return res.status(400).json({ ok: false, message: '트랙을 1~2개 골라 주세요.' });
    }
    if (!b.agree) {
        return res.status(400).json({ ok: false, message: '개인정보 수집 및 이용에 동의해 주세요.' });
    }

    try {
        const [result] = await db.query(
            `INSERT INTO applications (uid, name, sid, phone, email, tracks, level, langs, motive, build, link, slots)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user ? req.user.id : null,
                app.name, app.sid, app.phone, app.email,
                JSON.stringify(app.tracks), app.level, JSON.stringify(app.langs),
                app.motive, app.build, app.link, JSON.stringify(app.slots),
            ]
        );
        res.json({ ok: true, id: appCode({ id: result.insertId }) });
    } catch (err) {
        console.error('[apply]', err);
        res.status(500).json({ ok: false, message: '제출하지 못했어요. 잠시 후 다시 시도해 주세요.' });
    }
});

/* 로그인 / 로그아웃 */

router.get('/login', (req, res) => {
    if (req.user) return res.redirect('/');
    res.render('login');
});

// 아이디, IP 별 로그인 실패 횟수 (메모리). 10분 안에 5번 틀리면 잠금
const FAIL_LIMIT = 5, FAIL_WINDOW = 10 * 60 * 1000;
const fails = new Map();
const failKey = (req, id) => `${req.ip}|${id}`;
const isLocked = key => {
    const f = fails.get(key);
    if (!f) return false;
    if (Date.now() - f.first > FAIL_WINDOW) { fails.delete(key); return false; }
    return f.count >= FAIL_LIMIT;
};
const addFail = key => {
    const f = fails.get(key);
    if (!f || Date.now() - f.first > FAIL_WINDOW) fails.set(key, { count: 1, first: Date.now() });
    else f.count++;
};

router.post('/login', async (req, res, next) => {
    const json = wantsJson(req);
    const fail = (code, message, status = 401) =>
        json ? res.status(status).json({ ok: false, message }) : res.redirect(`/login?error=${code}`);

    const id = typeof req.body.id === 'string' ? req.body.id.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const remember = req.body.remember === true || req.body.remember === '1';
    if (!id || !password) return fail(1, '아이디와 비밀번호를 입력하세요.', 400);

    const key = failKey(req, id);
    if (isLocked(key)) return fail('locked', '로그인 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.', 429);

    try {
        const [rows] = await db.query(
            'SELECT uid, password FROM users WHERE uid = ? OR email = ? LIMIT 1',
            [id, id]
        );
        const row = rows[0];
        if (!row || !verifyPassword(password, row.password)) {
            addFail(key);
            return fail(1, '아이디 또는 비밀번호가 맞지 않아요.');
        }
        fails.delete(key);

        // 세션 고정 공격 방지: 로그인할 때 세션 id 새로 발급
        req.session.regenerate(err => {
            if (err) return next(err);
            req.session.user = row.uid;
            if (remember) req.session.cookie.maxAge = 1000 * 60 * 60 * 24 * 30; // 30일
            req.session.save(err2 => {
                if (err2) return next(err2);
                json ? res.json({ ok: true, redirect: '/' }) : res.redirect('/');
            });
        });
    } catch (err) {
        next(err);
    }
});

/* 계정 만들기 (지원자, 학생만. 선생님과 부원은 운영진이 tools/create-user.js 로) */

router.get('/signup', (req, res) => {
    if (req.user) return res.redirect('/');
    res.render('signup');
});

// IP 별 가입 횟수 (메모리). 1시간에 10번까지
const signups = new Map();
const SIGNUP_LIMIT = 10, SIGNUP_WINDOW = 60 * 60 * 1000;

router.post('/signup', async (req, res, next) => {
    const b = req.body || {};
    const field = (name, message, status = 400) => res.status(status).json({ ok: false, field: name, message });
    const str = v => (typeof v === 'string' ? v.trim() : '');

    const type = ['applicant', 'student'].includes(b.type) ? b.type : null;
    const id = str(b.id), name = str(b.name), email = str(b.email).toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';

    if (req.user) return res.status(409).json({ ok: false, message: '이미 로그인했어요.' });
    if (!type) return res.status(400).json({ ok: false, message: '지원자 또는 교내 학생을 골라 주세요.' });
    if (!/^\d{5}$/.test(id)) return field('id', '학번 5자리를 입력하세요.');
    if (!name || name.length > 20) return field('name', '이름을 확인해 주세요.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return field('email', '이메일 형식을 확인해 주세요.');
    if (password.length < 8 || password.length > 200) return field('password', '비밀번호는 8자 이상이어야 해요.');
    if (!b.agree) return res.status(400).json({ ok: false, message: '개인정보 수집 및 이용에 동의해 주세요.' });

    const now = Date.now(), s = signups.get(req.ip);
    if (s && now - s.first < SIGNUP_WINDOW && s.count >= SIGNUP_LIMIT) {
        return res.status(429).json({ ok: false, message: '잠시 후 다시 시도해 주세요.' });
    }

    try {
        const [dup] = await db.query('SELECT uid, email FROM users WHERE uid = ? OR email = ?', [id, email]);
        if (dup.some(u => u.uid === id)) return field('id', '이미 이 학번으로 만든 계정이 있어요. 비밀번호를 잊었다면 운영진에게 문의하세요.', 409);
        if (dup.length) return field('email', '이미 쓰고 있는 이메일이에요.', 409);

        await db.query(
            'INSERT INTO users (uid, email, password, name, role, grade) VALUES (?, ?, ?, ?, ?, ?)',
            [id, email, hashPassword(password), name, type, sidToGrade(id)]
        );
        // 지원서 연결: 학번과 이메일이 둘 다 맞는, 아직 주인 없는 지원서만 (남의 학번으로 가입해 지원 현황을 보는 것 막기)
        await db.query('UPDATE applications SET uid = ? WHERE uid IS NULL AND sid = ? AND LOWER(email) = ?', [id, id, email]);

        if (!s || now - s.first >= SIGNUP_WINDOW) signups.set(req.ip, { count: 1, first: now });
        else s.count++;

        req.session.regenerate(err => {
            if (err) return next(err);
            req.session.user = id;
            req.session.save(err2 => (err2 ? next(err2) : res.json({ ok: true, redirect: '/' })));
        });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return field('id', '이미 있는 계정이에요.', 409);
        next(err);
    }
});

router.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('connect.sid');
        res.redirect('/');
    });
});

/* 부원 (inside) */

router.get('/notice', requireMember, page('inside_notice'));
router.get('/attend', requireMember, page('inside_attend'));
router.get('/study', requireMember, page('inside_study'));
router.get('/team', requireMember, page('inside_team'));
router.get('/match', requireMember, page('inside_match'));
router.get('/admin', requireMember, (req, res, next) =>
    req.user.role === 'admin' ? page('inside_admin')(req, res, next) : res.redirect('/')
);

/* 로그인한 비부원 (outside) */

router.get('/application', requireOutside('applicant'), page('outside_apply'));
router.get('/events', requireOutside('applicant', 'student'), page('outside_events'));
router.get('/qna', requireOutside('applicant', 'student'), page('outside_qna'));
router.get('/report', requireOutside('teacher'), page('outside_report'));

module.exports = router;
