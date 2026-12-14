-- BADA 사이트 DB 스키마 (mysql 8)
-- 적용: mysql -u root -p $DB_NAME < tools/schema.sql
-- 날짜는 모두 한국 시간(KST) 기준으로 저장합니다.

/* 계정 */
CREATE TABLE IF NOT EXISTS users (
    uid        VARCHAR(32)  PRIMARY KEY,            -- 로그인 아이디 (학번 등)
    email      VARCHAR(255) UNIQUE,                 -- 이메일로도 로그인 가능
    password   VARCHAR(255) NOT NULL,               -- tools/auth.js hashPassword() 결과
    name       VARCHAR(50)  NOT NULL,               -- 팀 화면이 이름으로 사람을 구분해서, 부원끼리는 겹치지 않게 (create-user.js 가 확인)
    role       ENUM('admin','member','applicant','student','teacher') NOT NULL DEFAULT 'applicant',
    position   VARCHAR(20),                         -- 부원 목록에 보일 직책, 예: '트랙장' (비우면 admin=운영진, member=부원)
    gen        VARCHAR(10),                         -- 부원 기수, 예: '3기'
    track      VARCHAR(20),                         -- 부원 트랙: Web | Algorithm | AI | Systems
    grade      VARCHAR(30),                         -- 비부원 표시, 예: '1학년 3반', '정보 교사'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

/* 화면 설정값 (JSON). 운영진이 DB에서 바꿈
   tracks         {"Web":{"weeks":8,"now":5}, ...}
   formation      {"title":"겨울 해커톤 팀 편성","due":"2026-12-24","min":3,"max":4,"open":true,"desc":"..."}
   interviewPlace "정보실 2 앞"
   interviewNote  "5분 전에 와서 기다려 주세요."
   applySteps     {"review":"2026-03-20","interview":"2026-03-27","result":"2026-04-03"} */
CREATE TABLE IF NOT EXISTS settings (
    k VARCHAR(50) PRIMARY KEY,
    v JSON NOT NULL
);

/* 지원서 */
CREATE TABLE IF NOT EXISTS applications (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    uid          VARCHAR(32) NULL,                  -- 연결된 계정: 로그인한 채 냈거나, 학번과 이메일이 같은 계정으로 가입했거나, 운영진이 만든 계정
    name         VARCHAR(50)  NOT NULL,
    sid          VARCHAR(20)  NOT NULL,
    phone        VARCHAR(20)  NOT NULL,
    email        VARCHAR(255) NOT NULL,
    tracks       JSON NOT NULL,
    level        VARCHAR(5),
    langs        JSON,
    motive       TEXT,
    build        TEXT,
    link         VARCHAR(500),
    slots        JSON,
    status       ENUM('new','review','interview','pass','fail') NOT NULL DEFAULT 'new',
    score        TINYINT NULL,
    memo         TEXT,                              -- 운영진 심사 메모
    interview_at DATETIME NULL,
    iv_request   TEXT NULL,                         -- 지원자가 보낸 면접 시간 조정 요청
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE SET NULL
);

/* 일정한 일정을 여러 화면에 보일 수 있음
   is_public  로그인 전 /calendar
   is_inside  부원 캘린더, 대시보드 (type 'meet' 이 정기 모임 = 출석 대상)
   audience   비부원 '행사, 스터디' 목록에 보일 대상. 비우면 안 보임 */
CREATE TABLE IF NOT EXISTS events (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    date       DATE NOT NULL,
    time       TIME NULL,
    title      VARCHAR(100) NOT NULL,
    type       ENUM('info','due','interview','result','event','meet','study','contest') NOT NULL DEFAULT 'event',
    place      VARCHAR(100),
    `desc`     TEXT,
    is_public  TINYINT(1) NOT NULL DEFAULT 0,
    is_inside  TINYINT(1) NOT NULL DEFAULT 0,
    audience   SET('applicant','student','teacher') NULL,
    kind       VARCHAR(20),                         -- 비부원 화면 표시용, 예: '설명회', '오픈 스터디'
    cap        INT NOT NULL DEFAULT 0               -- 신청 정원. 0 이면 신청 없이 참여
);

CREATE TABLE IF NOT EXISTS event_joins (
    event_id  INT NOT NULL,
    uid       VARCHAR(32) NOT NULL,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (event_id, uid),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
);

/* 부원: 공지, 출석, 과제 */
CREATE TABLE IF NOT EXISTS notices (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    title      VARCHAR(200) NOT NULL,
    body       TEXT,
    author     VARCHAR(50) NOT NULL,               -- 표시 이름 (예: '운영진', 'Web 트랙장')
    pin        TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attend_codes (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    event_id   INT NOT NULL,
    code       CHAR(4) NOT NULL,
    created_by VARCHAR(32),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance (
    event_id   INT NOT NULL,                       -- type='meet' 인 일정
    uid        VARCHAR(32) NOT NULL,
    status     ENUM('ok','late','excused','absent') NOT NULL DEFAULT 'ok',   -- 기록이 없으면 결석
    checked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (event_id, uid),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assignments (
    id    VARCHAR(20) PRIMARY KEY,                 -- 예: 'w5'
    track VARCHAR(20) NOT NULL,
    week  INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    due   DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
    assignment_id VARCHAR(20) NOT NULL,
    uid           VARCHAR(32) NOT NULL,
    url           VARCHAR(500) NOT NULL,
    memo          TEXT,
    status        ENUM('review','done') NOT NULL DEFAULT 'review',   -- 리뷰어가 통과시키면 done
    feedback      TEXT,
    submitted_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (assignment_id, uid),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_requests (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    uid        VARCHAR(32) NOT NULL,
    url        VARCHAR(500) NOT NULL,
    reviewer   VARCHAR(100),
    memo       TEXT,
    done       TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
);

/* 부원: 팀팀 화면은 팀 하나(멤버, 카드, 일정, 문서, 지원 요청)를 통째로 주고받아서 JSON 한 덩어리로 저장 */
CREATE TABLE IF NOT EXISTS teams (
    id         VARCHAR(40) PRIMARY KEY,
    data       JSON NOT NULL,
    updated_by VARCHAR(32),
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS team_pool (                -- 팀 구해요
    uid    VARCHAR(32) PRIMARY KEY,
    skills VARCHAR(200) NOT NULL,
    note   VARCHAR(200),
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS team_invites (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    team_id    VARCHAR(40) NOT NULL,
    name       VARCHAR(50) NOT NULL,              -- 초대받은 사람 이름
    invited_by VARCHAR(32) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

/* 비부원: 프로젝트, Q&A, 활동 기록 */
CREATE TABLE IF NOT EXISTS projects (
    id      VARCHAR(40) PRIMARY KEY,
    name    VARCHAR(100) NOT NULL,
    `desc`  TEXT,
    stack   VARCHAR(200),
    team    VARCHAR(100),
    status  ENUM('live','build','arch') NOT NULL DEFAULT 'build',
    year    VARCHAR(20),
    url     VARCHAR(500),
    sort    INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS qna (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    uid         VARCHAR(32) NULL,
    q           TEXT NOT NULL,
    a           TEXT NULL,                          -- 운영진 답변. 답이 달리면 모두에게 보임
    anonymous   TINYINT(1) NOT NULL DEFAULT 1,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    answered_at DATETIME NULL,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS activity_log (            -- 선생님 활동 보고에 보일 기록
    id     INT AUTO_INCREMENT PRIMARY KEY,
    date   DATE NOT NULL,
    title  VARCHAR(200) NOT NULL,
    `desc` TEXT
);
