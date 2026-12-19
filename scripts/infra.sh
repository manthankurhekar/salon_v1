#!/usr/bin/env bash
# Starts/stops SalonOS's OWN local MongoDB (replica set rs0, port 27118) and Redis (port 6390).
# It never touches any other MongoDB/Redis already running on this machine.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/.data"
MONGO_PORT="${MONGO_PORT:-27118}"
REDIS_PORT="${REDIS_PORT:-6390}"
mkdir -p "$DATA/mongo" "$DATA/redis"

mongo_running() { pgrep -f "mongod.*--port $MONGO_PORT" >/dev/null 2>&1; }
redis_running() { redis-cli -p "$REDIS_PORT" ping >/dev/null 2>&1; }

case "${1:-}" in
  up)
    if mongo_running; then echo "mongod already running on $MONGO_PORT"; else
      mongod --replSet rs0 --port "$MONGO_PORT" --bind_ip 127.0.0.1 --dbpath "$DATA/mongo" \
        --logpath "$DATA/mongo.log" --fork >/dev/null
      echo "mongod started on $MONGO_PORT"
    fi
    (cd "$ROOT/apps/api" && pnpm exec tsx scripts/rs-init.ts)
    if redis_running; then echo "redis already running on $REDIS_PORT"; else
      redis-server --port "$REDIS_PORT" --bind 127.0.0.1 --dir "$DATA/redis" --daemonize yes \
        --appendonly yes --maxmemory-policy noeviction --logfile "$DATA/redis.log"
      echo "redis started on $REDIS_PORT"
    fi
    ;;
  down)
    if mongo_running; then pkill -f "mongod.*--port $MONGO_PORT" && echo "mongod stopped"; fi
    if redis_running; then redis-cli -p "$REDIS_PORT" shutdown nosave >/dev/null 2>&1 || true; echo "redis stopped"; fi
    ;;
  status)
    mongo_running && echo "mongod: up ($MONGO_PORT)" || echo "mongod: down"
    redis_running && echo "redis: up ($REDIS_PORT)" || echo "redis: down"
    ;;
  *) echo "usage: infra.sh up|down|status"; exit 1;;
esac
