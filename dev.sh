#!/usr/bin/env bash
# CampusDash 本机一键启动 / 停止 / 状态查看（macOS + Colima）。
#
#   ./dev.sh start     启动 Colima → MySQL/Redis/RocketMQ → API → worker → 前端
#   ./dev.sh stop      按相反顺序全部停止（含 Colima 虚拟机，释放内存）
#   ./dev.sh status    查看各服务状态
#   ./dev.sh logs api  跟踪日志（api | worker | web）
#
# 凭据从 ~/.config/campus-dash/local.env 读取（不在仓库内）；首次运行自动生成随机值。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/campus-dash-backend"
FRONTEND="$ROOT/campus-dash-frontend"
DOCKER_DIR="$BACKEND/docker"
ENV_FILE="${CAMPUS_DASH_ENV:-$HOME/.config/campus-dash/local.env}"
STATE_DIR="${CAMPUS_DASH_STATE:-$HOME/.local/state/campus-dash}"
LOG_DIR="$STATE_DIR/logs"
JAVA_HOME_21="${JAVA_HOME_21:-/opt/homebrew/opt/openjdk@21}"
API_JAR="$BACKEND/dash-bootstrap/target/dash-bootstrap-1.0.0-SNAPSHOT.jar"
WORKER_JAR="$BACKEND/dash-worker/target/dash-worker-1.0.0-SNAPSHOT.jar"

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m ✓\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m !\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m ✗\033[0m %s\n' "$*" >&2; exit 1; }

load_env() {
  if [[ ! -f "$ENV_FILE" ]]; then
    info "首次运行：生成本地凭据 $ENV_FILE"
    mkdir -p "$(dirname "$ENV_FILE")" && chmod 700 "$(dirname "$ENV_FILE")"
    (umask 077
     { echo "export SPRING_DATASOURCE_PASSWORD=$(openssl rand -hex 16)"
       echo "export DASH_JWT_SECRET=$(openssl rand -hex 32)"; } > "$ENV_FILE")
  fi
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  mkdir -p "$LOG_DIR"
}

pid_alive() { [[ -f "$STATE_DIR/$1.pid" ]] && kill -0 "$(cat "$STATE_DIR/$1.pid")" 2>/dev/null; }
port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
colima_running() { colima status >/dev/null 2>&1; }

# 在后台启动一个进程并记录 PID；$1=名字 $2=日志里表示就绪的正则 $3...=命令
spawn() {
  local name="$1" ready="$2"; shift 2
  local log="$LOG_DIR/$name.log"
  if pid_alive "$name"; then ok "$name 已在运行（pid $(cat "$STATE_DIR/$name.pid")）"; return; fi
  : > "$log"
  nohup "$@" >"$log" 2>&1 &
  echo $! > "$STATE_DIR/$name.pid"
  for _ in $(seq 1 60); do
    if grep -qE "$ready" "$log"; then ok "$name 已启动（pid $(cat "$STATE_DIR/$name.pid")，日志 $log）"; return; fi
    if ! pid_alive "$name"; then tail -20 "$log" >&2; die "$name 启动失败，完整日志：$log"; fi
    sleep 2
  done
  die "$name 120 秒内未就绪，查看日志：$log"
}

wait_healthy() {
  info "等待中间件健康检查通过……"
  for _ in $(seq 1 40); do
    local states
    states=$(cd "$DOCKER_DIR" && docker compose ps --format '{{.Health}}')
    if [[ -n "$states" ]] && ! grep -qv '^healthy$' <<<"$states"; then ok "MySQL / Redis / RocketMQ 均已 healthy"; return; fi
    sleep 5
  done
  (cd "$DOCKER_DIR" && docker compose ps)
  die "中间件 200 秒内未全部 healthy"
}

build_if_needed() {
  if [[ -f "$API_JAR" && -f "$WORKER_JAR" ]]; then return; fi
  info "未找到后端 jar，开始构建（跳过测试）……"
  (cd "$BACKEND" && JAVA_HOME="$JAVA_HOME_21" mvn -B -q install -DskipTests) || die "后端构建失败"
  ok "后端构建完成"
}

cmd_start() {
  load_env
  command -v colima >/dev/null || die "缺少 colima：brew install colima docker docker-compose"
  [[ -x "$JAVA_HOME_21/bin/java" ]] || die "缺少 JDK 21：brew install openjdk@21"

  if colima_running; then ok "Colima 已在运行"
  else info "启动 Colima……"; colima start --cpu 4 --memory 6 --disk 40 >/dev/null 2>&1; ok "Colima 已启动"; fi

  info "启动中间件容器……"
  (cd "$DOCKER_DIR" && docker compose up -d >/dev/null 2>&1)
  wait_healthy
  info "初始化 RocketMQ topic / 消费组（幂等）……"
  (cd "$BACKEND" && ./docker/init-mq.sh >"$LOG_DIR/init-mq.log" 2>&1) || die "RocketMQ 初始化失败，见 $LOG_DIR/init-mq.log"
  ok "RocketMQ 初始化完成"

  build_if_needed
  for p in 8080 5173; do
    if port_busy "$p" && ! { [[ $p == 8080 ]] && pid_alive api; } && ! { [[ $p == 5173 ]] && pid_alive web; }; then
      die "端口 $p 已被其他进程占用：$(lsof -nP -iTCP:$p -sTCP:LISTEN | tail -1)"
    fi
  done

  info "启动后端 API / worker / 前端……"
  spawn api    'Started CampusDashApplication' "$JAVA_HOME_21/bin/java" -jar "$API_JAR" --spring.profiles.active=local
  spawn worker 'Started WorkerApplication'     "$JAVA_HOME_21/bin/java" -jar "$WORKER_JAR"
  [[ -d "$FRONTEND/node_modules" ]] || (cd "$FRONTEND" && npm ci --registry=https://registry.npmjs.org/ --replace-registry-host=always --no-audit --no-fund)
  spawn web    'ready in' npm --prefix "$FRONTEND" run dev

  echo
  ok "全部启动完成 → http://localhost:5173"
  echo "   演示身份：商家 1001 / 达人 2001、2002 / 审核员 9001"
  echo "   停止：./dev.sh stop    状态：./dev.sh status    日志：./dev.sh logs api|worker|web"
}

stop_proc() {
  local name="$1" pattern="$2"
  if pid_alive "$name"; then
    local pid; pid=$(cat "$STATE_DIR/$name.pid")
    pkill -TERM -P "$pid" 2>/dev/null || true   # npm 会派生子进程（vite），一并结束
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && kill -KILL "$pid" 2>/dev/null || true
    ok "$name 已停止"
  elif pgrep -f "$pattern" >/dev/null; then
    pkill -TERM -f "$pattern" || true; ok "$name 已停止（非本脚本启动的进程）"
  else
    ok "$name 未在运行"
  fi
  rm -f "$STATE_DIR/$name.pid"
}

cmd_stop() {
  load_env
  info "停止前端 / worker / API……"
  stop_proc web    'campus-dash-frontend.*vite|vite --host 0.0.0.0 --port 5173'
  stop_proc worker 'dash-worker-1.0.0-SNAPSHOT.jar'
  stop_proc api    'dash-bootstrap-1.0.0-SNAPSHOT.jar'
  if colima_running; then
    info "停止中间件容器……"
    (cd "$DOCKER_DIR" && docker compose stop >/dev/null 2>&1) && ok "容器已停止（数据保留）"
    if [[ "${1:-}" != "--keep-colima" ]]; then
      info "停止 Colima 虚拟机……"; colima stop >/dev/null 2>&1; ok "Colima 已停止"
    fi
  else
    ok "Colima 未在运行"
  fi
}

cmd_status() {
  load_env
  if colima_running; then
    ok "Colima 运行中"
    (cd "$DOCKER_DIR" && docker compose ps --format 'table {{.Name}}\t{{.Status}}')
  else
    warn "Colima 未运行（中间件不可用）"
  fi
  for name in api worker web; do
    if pid_alive "$name"; then ok "$name 运行中（pid $(cat "$STATE_DIR/$name.pid")）"; else warn "$name 未运行"; fi
  done
  port_busy 5173 && echo "   前端：http://localhost:5173"
}

cmd_logs() {
  local name="${1:-api}"
  [[ -f "$LOG_DIR/$name.log" ]] || die "没有 $name 的日志（可选：api | worker | web）"
  tail -f "$LOG_DIR/$name.log"
}

case "${1:-}" in
  start)  cmd_start ;;
  stop)   shift; cmd_stop "$@" ;;
  restart) cmd_stop --keep-colima; cmd_start ;;
  status) cmd_status ;;
  logs)   shift; cmd_logs "$@" ;;
  *) echo "用法：./dev.sh start | stop [--keep-colima] | restart | status | logs [api|worker|web]"; exit 1 ;;
esac
