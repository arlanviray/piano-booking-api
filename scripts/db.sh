#!/usr/bin/env bash
# Runs a private PostgreSQL server for development in .pgdata/, on port 5433, so it
# doesn't touch any other PostgreSQL on this machine. Local only: no password.
#
# Usage: scripts/db.sh start | stop
set -euo pipefail
cd "$(dirname "$0")/.."

data=.pgdata
port=5433

case "${1:-}" in
  start)
    if [ ! -d "$data" ]; then
      initdb --auth=trust --username=postgres --encoding=UTF8 "$data" > /dev/null
    fi
    pg_ctl --pgdata="$data" --log="$data/server.log" --options="-p $port -k /tmp" --wait start > /dev/null
    for db in piano_booking piano_booking_test; do
      psql -h localhost -p "$port" -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$db'" | grep -q 1 \
        || createdb -h localhost -p "$port" -U postgres "$db"
    done
    echo "PostgreSQL running on port $port"
    ;;
  stop)
    pg_ctl --pgdata="$data" --wait stop > /dev/null
    echo "PostgreSQL stopped"
    ;;
  *)
    echo "Usage: scripts/db.sh start | stop" >&2
    exit 1
    ;;
esac
