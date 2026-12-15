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
    track      VARCHAR(20),                         -- 부원 트랙: tracks.name
    grade      VARCHAR(30),                         -- 비부원 표시, 예: '1학년 3반', '정보 교사'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

/* 화면 설정값 (JSON). 운영진이 DB에서 바꿈
   formation      {"title":"겨울 해커톤 팀 편성","due":"2026-12-24","min":3,"max":4,"open":true,"desc":"..."}
   interviewPlace "정보실 2 앞"
   interviewNote  "5분 전에 와서 기다려 주세요."
   applySteps     {"review":"2026-03-20","interview":"2026-03-27","result":"2026-04-03"}
   applySlots     [{"day":["3/27","3/28"],"times":["16:00","17:00"]}]  지원서의 면접 가능 시간. 없으면 '서류 검토 후 따로 안내' */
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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY (team_id, name)                    -- 같은 사람을 두 번 초대하지 않게 (기존 DB 는 api/inside.js 가 확인)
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

/* 트랙. 운영진 화면에서 추가, 수정, 순서 변경 (tools/tracks.js) */
CREATE TABLE IF NOT EXISTS tracks (
    id         VARCHAR(20)  PRIMARY KEY,               -- 지원서에 저장되는 값. 만든 뒤 고정
    name       VARCHAR(20)  NOT NULL UNIQUE,           -- 부원, 과제에 쓰는 짧은 이름
    title      VARCHAR(40)  NOT NULL,                  -- 트랙 페이지, 지원서에 보이는 이름
    sym        VARCHAR(10)  NOT NULL DEFAULT '',
    summary    VARCHAR(100) NOT NULL DEFAULT '',       -- 지원서의 한 줄 소개
    descr      TEXT,                                   -- 트랙 페이지 설명
    stack      VARCHAR(100) NOT NULL DEFAULT '',
    weeks      TINYINT UNSIGNED NOT NULL DEFAULT 0,    -- 이번 과정 전체 주차 (0 이면 진도 표시 없음)
    cur_week   TINYINT UNSIGNED NOT NULL DEFAULT 0,
    recruiting TINYINT(1)   NOT NULL DEFAULT 1,        -- 지원서에서 고를 수 있는지
    sort       INT          NOT NULL DEFAULT 0
);

-- 기본 트랙은 처음 한 번만 (운영진이 지운 트랙이 배포 때 되살아나지 않게 settings 에 표시)
INSERT INTO tracks (id, name, title, sym, summary, descr, stack, sort)
SELECT * FROM (
    SELECT 'ai' AS id, 'AI' AS name, 'AI' AS title, '∇f' AS sym, '데이터를 다루고 모델을 직접 학습' AS summary,
           '파이썬과 데이터 분석부터 머신러닝, 딥러닝 모델 학습과 서비스 연결까지. 결과는 직접 써 볼 수 있는 데모로 만듭니다.' AS descr, 'Python, NumPy, Pandas, PyTorch' AS stack, 1 AS sort
    UNION ALL SELECT 'web', 'Web', 'Web', '</>', '웹 서비스를 만들고 배포까지',
           'HTML, CSS, JavaScript부터 서버와 데이터베이스, 배포까지. 한 학기에 실제로 쓰이는 웹 서비스 하나를 완성합니다.', 'JavaScript, React, Node.js', 2
    UNION ALL SELECT 'app', 'App', 'App', '▯', '스마트폰 앱을 만들고 출시까지',
           '화면 설계와 상태 관리, 서버 연동을 거쳐 휴대폰에서 돌아가는 앱을 만듭니다. 스토어 배포까지 경험합니다.', 'Flutter, Kotlin, Swift', 3
    UNION ALL SELECT 'game', 'Game', 'Game', '▶', '게임 엔진으로 게임 만들기',
           '게임 엔진의 기본부터 물리, 애니메이션, 레벨 디자인까지. 다른 사람이 끝까지 플레이할 수 있는 게임 하나를 완성합니다.', 'Unity, C#', 4
) d WHERE NOT EXISTS (SELECT 1 FROM settings WHERE k = 'tracks_seeded');
INSERT IGNORE INTO settings (k, v) VALUES ('tracks_seeded', 'true');

/* 보안 (tools/security.js, /security 화면) */
CREATE TABLE IF NOT EXISTS access_log (              -- 모든 요청. 30일 보관
    id     BIGINT AUTO_INCREMENT PRIMARY KEY,
    at     DATETIME(3) NOT NULL,
    ip     VARCHAR(45) NOT NULL,
    method VARCHAR(8)  NOT NULL,
    path   VARCHAR(300) NOT NULL,
    status SMALLINT NOT NULL,
    ms     INT NOT NULL,
    uid    VARCHAR(32) NULL,
    fp     CHAR(64) NULL,
    ua     VARCHAR(200),
    ref    VARCHAR(200),
    flag   VARCHAR(20) NULL,                         -- scan, blocked, nochallenge, csrf ...
    INDEX (at), INDEX (ip, at), INDEX (uid, at), INDEX (fp, at), INDEX (flag, at)
);

CREATE TABLE IF NOT EXISTS sec_events (              -- 경고: 스캔, 로그인 실패, 중복 가입 ... 90일 보관
    id     BIGINT AUTO_INCREMENT PRIMARY KEY,
    at     DATETIME DEFAULT CURRENT_TIMESTAMP,
    kind   VARCHAR(20) NOT NULL,
    ip     VARCHAR(45),
    fp     CHAR(64),
    uid    VARCHAR(32),
    path   VARCHAR(200),
    detail VARCHAR(300),
    INDEX (at), INDEX (kind, at)
);

CREATE TABLE IF NOT EXISTS sec_blocks (              -- 차단 목록. until 이 NULL 이면 직접 풀 때까지
    id         INT AUTO_INCREMENT PRIMARY KEY,
    kind       ENUM('ip','fp') NOT NULL,
    value      VARCHAR(64) NOT NULL,
    reason     VARCHAR(200),
    until      DATETIME NULL,
    created_by VARCHAR(32) NULL,                     -- NULL 이면 자동 차단
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX (kind, value)
);

CREATE TABLE IF NOT EXISTS fingerprints (            -- 브라우저 확인을 통과한 브라우저 (특징 해시만, 원본은 저장 안 함)
    fp         CHAR(64) PRIMARY KEY,
    first_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen  DATETIME DEFAULT CURRENT_TIMESTAMP,
    hits       INT NOT NULL DEFAULT 0,
    last_ip    VARCHAR(45),
    ua         VARCHAR(200),
    info       VARCHAR(500),                         -- 화면 크기, 시간대, 언어 같은 요약
    uids       JSON NULL                             -- 이 브라우저로 로그인, 가입한 계정들
);
