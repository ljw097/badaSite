/* 검색 엔진용: /robots.txt, /sitemap.xml
   공개 페이지만 싣고, 부원 화면, API, /security 는 막음.
   주소는 .env 의 SITE_URL (없으면 요청이 들어온 주소) */
const express = require('express');
const router = express.Router();
const db = require('../tools/db');

const PAGES = [
    // [주소, 바뀌는 빈도, 중요도]
    ['/', 'weekly', '1.0'],
    ['/about', 'monthly', '0.8'],
    ['/tracks', 'monthly', '0.8'],
    ['/projects', 'weekly', '0.7'],
    ['/year', 'monthly', '0.6'],
    ['/join', 'monthly', '0.8'],
    ['/calendar', 'weekly', '0.7'],
    ['/apply', 'monthly', '0.9'],
    ['/signup', 'yearly', '0.3'],
    ['/login', 'yearly', '0.2'],
];
const STARTED = new Date().toISOString().slice(0, 10);   // 배포한 날 = 정적 페이지가 마지막으로 바뀐 날

const base = req => (process.env.SITE_URL || `${req.protocol}://${req.headers.host}`).replace(/\/$/, '');
const xml = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

router.get('/robots.txt', (req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=86400').send([
        'User-agent: *',
        ...PAGES.map(([p]) => `Allow: ${p}`),
        'Disallow: /api/',
        'Disallow: /security',
        ...['/notice', '/attend', '/study', '/team', '/match', '/admin', '/application', '/events', '/qna', '/report', '/logout'].map(p => `Disallow: ${p}`),
        '',
        `Sitemap: ${base(req)}/sitemap.xml`,
        '',
    ].join('\n'));
});

router.get('/sitemap.xml', async (req, res) => {
    // 공개 일정 페이지는 지난 일정 중 가장 최근 날을 lastmod 로
    const last = {};
    try {
        const [[c]] = await db.query("SELECT DATE_FORMAT(MAX(date), '%Y-%m-%d') AS d FROM events WHERE is_public = 1 AND date <= CURDATE()");
        if (c && c.d) last['/calendar'] = c.d > STARTED ? c.d : STARTED;
    } catch (e) { /* 무시 */ }
    const b = base(req);
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        PAGES.map(([p, f, pr]) => `  <url><loc>${xml(b + p)}</loc><lastmod>${last[p] || STARTED}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n') +
        '\n</urlset>\n'
    );
});

module.exports = router;
