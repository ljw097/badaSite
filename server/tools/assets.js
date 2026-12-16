/* 정적 스크립트 주소에 내용 해시를 붙임: asset('/js/inside.js') -> '/js/inside.js?v=1a2b3c4d'
   파일이 바뀌면 주소가 바뀌므로 브라우저가 /js/ 를 오래(1년) 캐시해도 항상 새 파일을 받음.
   서버가 시작할 때 한 번 계산하고, 파일 수정 시각이 바뀌면 다시 계산 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', 'static');
const cache = new Map();   // 주소 -> { mtime, url }

function asset(url) {
    const file = path.join(ROOT, url);
    if (!file.startsWith(ROOT)) return url;
    try {
        const { mtimeMs } = fs.statSync(file);
        const hit = cache.get(url);
        if (hit && hit.mtime === mtimeMs) return hit.url;
        const v = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
        const out = `${url}?v=${v}`;
        cache.set(url, { mtime: mtimeMs, url: out });
        return out;
    } catch {
        return url;
    }
}

module.exports = { asset };
