#!/usr/bin/env bash
set -euo pipefail

port="${SCRAPPY_UI_PORT:-5173}"
base="http://127.0.0.1:${port}"
server_log="$(mktemp)"

npm run dev -- --host 127.0.0.1 --port "$port" --strictPort >"$server_log" 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true; rm -f "$server_log"' EXIT

for _ in $(seq 1 40); do
  if curl -fsS "$base/" >/dev/null 2>&1; then
    SCRAPPY_UI_BASE_URL="$base" node tests/ui-smoke.mjs
    exit $?
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then
    cat "$server_log" >&2
    exit 1
  fi
  sleep 0.25
done

cat "$server_log" >&2
echo "Vite did not become ready at $base" >&2
exit 1
