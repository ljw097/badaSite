// 계정 만들기 (운영진용): node tools/create-user.js <uid> <password> <name> <role> [gen] [track] [grade]
// role: admin | member | applicant | student | teacher
// 지원자와 학생은 /signup 에서 직접 만들 수도 있음
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const db = require('./db');
const { hashPassword } = require('./auth');

const ROLES = ['admin', 'member', 'applicant', 'student', 'teacher'];

(async () => {
    const [uid, password, name, role = 'applicant', ...rest] = process.argv.slice(2);
    const [gen, track, grade] = rest.map(v => v || null);   // 빈 값은 NULL
    if (!uid || !password || !name) {
        console.log('사용법: node tools/create-user.js <uid> <password> <name> <role> [gen] [track] [grade]');
        process.exit(1);
    }
    if (!ROLES.includes(role)) throw new Error(`role 은 ${ROLES.join(', ')} 중 하나예요.`);

    // 팀 화면이 이름으로 사람을 구분해서, 부원끼리는 이름이 겹치면 안 됨
    if (['admin', 'member'].includes(role)) {
        const [dup] = await db.query("SELECT uid FROM users WHERE name = ? AND role IN ('admin','member')", [name]);
        if (dup.length) throw new Error(`같은 이름의 부원(${dup[0].uid})이 있어요. 이름 뒤에 구분할 말을 붙여 주세요.`);
    }

    await db.query(
        'INSERT INTO users (uid, password, name, role, gen, track, grade) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uid, hashPassword(password), name, role, gen, track, grade]
    );
    // 지원자: 학번(=아이디)이 같은, 주인 없는 지원서를 이 계정에 연결
    if (role === 'applicant') {
        const [r] = await db.query('UPDATE applications SET uid = ? WHERE uid IS NULL AND sid = ?', [uid, uid]);
        if (r.affectedRows) console.log(`지원서 ${r.affectedRows}개를 연결했어요.`);
    }
    console.log(`만들었어요: ${uid} (${role})`);
    await db.end();
})().catch(async err => { console.error(err.message); await db.end().catch(() => {}); process.exit(1); });
