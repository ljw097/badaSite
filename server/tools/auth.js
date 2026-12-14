const crypto = require('crypto');
const db = require('./db');

/* 비밀번호 해시: "scrypt$<salt hex>$<hash hex>" (외부 라이브러리 없이 node 내장 crypto 사용) */
function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(String(password), salt, 64);
    return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
    if (typeof stored !== 'string') return false;
    const [algo, saltHex, hashHex] = stored.split('$');
    if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
    return crypto.timingSafeEqual(expected, actual);
}

const MEMBER_ROLES = ['member', 'admin'];
const isMember = user => !!user && MEMBER_ROLES.includes(user.role);

/* 세션의 uid 로 사용자 정보를 읽어 화면(BADA_USER)에 넘길 모양으로 만든다.
   inside 화면은 role("member"|"admin"), outside 화면은 type("applicant"|"student"|"teacher") 을 씀 */
async function loadUser(uid) {
    if (!uid) return null;
    const [rows] = await db.query(
        'SELECT uid, name, role, gen, track, grade FROM users WHERE uid = ?',
        [uid]
    );
    const u = rows[0];
    if (!u) return null;
    return {
        id: u.uid,
        name: u.name,
        role: u.role,
        type: isMember(u) ? null : u.role,
        gen: u.gen,
        track: u.track,
        grade: u.grade,
    };
}

// 세션이 있으면 사용자 정보를 req.user 에 담는다. (계정이 지워졌으면 세션 정리)
async function attachUser(req, res, next) {
    try {
        req.user = await loadUser(req.session.user);
        if (req.session.user && !req.user) delete req.session.user;
        next();
    } catch (err) {
        next(err);
    }
}

module.exports = { hashPassword, verifyPassword, isMember, loadUser, attachUser };
