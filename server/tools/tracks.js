/* 트랙: tracks 테이블이 하나뿐인 출처. 트랙 페이지, 지원서, 부원 트랙, 진도가 모두 여기서 읽음
   id  지원서(applications.tracks)에 저장되는 값이라 만든 뒤에는 바뀌지 않음
   name 부원(users.track), 과제(assignments.track)에 쓰는 짧은 이름. 바꾸면 그쪽도 같이 바뀜 */
const db = require('./db');

async function loadTracks() {
    const [rows] = await db.query('SELECT * FROM tracks ORDER BY sort, title');
    return rows.map(t => ({
        id: t.id, name: t.name, title: t.title, sym: t.sym || '', summary: t.summary || '',
        descr: t.descr || '', stack: t.stack || '', weeks: t.weeks, now: t.cur_week, recruiting: !!t.recruiting,
    }));
}

// 지원서에 저장된 id -> 짧은 이름 (지운 트랙은 id 그대로)
async function trackNamer() {
    const map = Object.fromEntries((await loadTracks()).map(t => [t.id, t.name]));
    return id => map[id] || id;
}

module.exports = { loadTracks, trackNamer };
