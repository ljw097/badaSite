#!/usr/bin/env bash
# oci 서버에 배포: ./deploy.sh
# 지금 폴더의 코드를 oci:~/bada 로 올리고, 패키지 설치 후 PM2 의 bada 를 재시작합니다.
# 서버의 .env 와 ecosystem.config.js 는 건드리지 않아요.
set -euo pipefail
cd "$(dirname "$0")"

HOST=${HOST:-oci}

rsync -az --delete \
  --exclude node_modules --exclude .git --exclude .env --exclude .claude \
  --exclude '*.log' --exclude ecosystem.config.js \
  ./ "$HOST:bada/"

ssh "$HOST" 'export NVM_DIR=$HOME/.nvm; . "$NVM_DIR/nvm.sh" >/dev/null
  set -e; cd ~/bada
  npm ci --omit=dev --no-audit --no-fund | tail -1
  # 스키마는 CREATE TABLE IF NOT EXISTS 라 다시 넣어도 기존 데이터는 그대로
  env $(grep -E "^DB_(USER|PASSWORD|NAME)=" .env | xargs) sh -c "mariadb -u\$DB_USER -p\$DB_PASSWORD -h127.0.0.1 \$DB_NAME < server/tools/schema.sql"
  pm2 restart bada >/dev/null && sleep 2 && pm2 ls | grep " bada "
  curl -s -o /dev/null -w "로컬 응답: %{http_code}\n" http://127.0.0.1:3000/'
