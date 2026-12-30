#!/usr/bin/env bash
# Run only a disposable, loopback-bound database. Never connect to the user's normal instance.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
mode=${1:-demo}
case "$mode" in demo|test) ;; *) echo "用法: $0 [demo|test]" >&2; exit 2 ;; esac
tools="$PWD/.yixing-tools"
maven_args=(-B -ntp)
if [[ -d "$tools" ]]; then
  export JAVA_HOME="$tools/java"
  export PATH="$JAVA_HOME/bin:$tools/node/bin:$tools/maven/bin:$tools/mysql/bin:$PATH"
  export PYTHONPATH="$tools/py"
  export npm_config_cache="$tools/npm"
  maven_args+=(-o "-Dmaven.repo.local=$tools/m2")
fi
for cmd in java mvn mysqld python3 openssl node npm; do
  command -v "$cmd" >/dev/null || { echo "缺少 $cmd" >&2; exit 1; }
done
python3 -c 'import pymysql, jwt'
[[ -d frontend/node_modules ]] || (cd frontend && npm ci)
(cd backend/participation && mvn "${maven_args[@]}" verify)
if [[ "$mode" == test ]]; then
  (cd frontend && npm run lint && npm test && VITE_AUTH_MODE=api npm run build)
fi
run=$(mktemp -d /tmp/yixing-c.XXXXXXXX)
pids=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${pids[@]}"; do kill -TERM "$pid" 2>/dev/null || true; done
  for pid in "${pids[@]}"; do wait "$pid" 2>/dev/null || true; done
  python3 -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$run"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
export DB_HOST=127.0.0.1 DB_USER=yxc DB_NAME=yixing_c_test
read -r DB_PORT API_PORT < <(python3 - <<'PY'
import socket
sockets = [socket.socket(), socket.socket()]
for sock in sockets:
    sock.bind(("127.0.0.1", 0))
print(*(sock.getsockname()[1] for sock in sockets))
PY
)
export DB_PORT API_PORT
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
JWT_SECRET_BASE64=$(printf %s "$JWT_SECRET" | openssl base64 -A)
DEMO_PASSWORD=$(openssl rand -hex 8)
export DB_PASSWORD JWT_SECRET JWT_SECRET_BASE64 DEMO_PASSWORD
cat >"$run/init.sql" <<SQL
ALTER USER 'root'@'localhost' IDENTIFIED BY '$(openssl rand -hex 32)';
CREATE DATABASE yixing_c_test;
CREATE USER 'yxc'@'127.0.0.1' IDENTIFIED BY '$DB_PASSWORD';
GRANT SELECT,INSERT,UPDATE,CREATE,ALTER,REFERENCES,INDEX ON yixing_c_test.* TO 'yxc'@'127.0.0.1';
SQL
mysql_args=(--no-defaults --datadir="$run/data" --log-error="$run/mysql.log")
if [[ -d "$tools/mysql" ]]; then mysql_args+=(--basedir="$tools/mysql"); fi
mysqld "${mysql_args[@]}" --initialize-insecure || { tail "$run/mysql.log"; exit 1; }
mysqld "${mysql_args[@]}" --socket="$run/db.sock" --pid-file="$run/db.pid" --skip-name-resolve \
  --bind-address=127.0.0.1 --port="$DB_PORT" --mysqlx=OFF --init-file="$run/init.sql" &
dbpid=$!
pids+=("$dbpid")
for i in {1..100}; do
  if grep -q 'ready for connections' "$run/mysql.log"; then break; fi
  kill -0 "$dbpid" 2>/dev/null || { tail "$run/mysql.log"; exit 1; }
  sleep .2
done
[[ "$(cat "$run/db.pid")" == "$dbpid" ]] || exit 1
python3 - <<'PY'
import os
from pathlib import Path
import pymysql
from pymysql.constants import CLIENT

with pymysql.connect(host="127.0.0.1", port=int(os.environ["DB_PORT"]), user="yxc",
                     database="yixing_c_test", password=os.environ["DB_PASSWORD"],
                     ssl={"check_hostname": False}, client_flag=CLIENT.MULTI_STATEMENTS) as db:
    with db.cursor() as cur:
        for file in ("01_schema.sql", "02_demo.sql", "03_verify.sql"):
            cur.execute((Path("database") / file).read_text(encoding="utf8"))
            while True:
                for row in cur.fetchall():
                    print(row)
                if not cur.nextset():
                    break
PY
spring_args=("--server.port=$API_PORT")
if [[ "$mode" == demo ]]; then spring_args+=(--spring.profiles.active=participation-demo); fi
java -jar backend/participation/target/participation-0.1.0.jar "${spring_args[@]}" >"$run/app.log" 2>&1 &
app=$!
pids+=("$app")
for i in {1..150}; do
  if grep -q 'Started ParticipationApplication' "$run/app.log"; then break; fi
  kill -0 "$app" 2>/dev/null || { tail "$run/app.log"; exit 1; }
  sleep .2
done
grep -q 'Started ParticipationApplication' "$run/app.log" || { tail "$run/app.log"; exit 1; }
if [[ "$mode" == test ]]; then
  python3 backend/participation/tests/system_test.py
else
  echo "志愿者 vol_a / vol_b / vol_c，青协 org_a，读书社 org_b"
  echo "仅本次有效的演示口令 $DEMO_PASSWORD"
  echo "按 Ctrl+C 退出，自动清除本次演示库。"
  unset DB_PASSWORD JWT_SECRET JWT_SECRET_BASE64 DEMO_PASSWORD
  (cd frontend && VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:$API_PORT \
    exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 15173 --strictPort) &
  web=$!
  pids+=("$web")
  wait "$web"
fi
