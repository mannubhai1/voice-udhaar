#!/usr/bin/env bash
# Verifies `docker compose up --build` serves Voice Udhaar at http://localhost:3000.
set -euo pipefail
cd "$(dirname "$0")/.."

URL="${URL:-http://localhost:3000}"
TIMEOUT="${TIMEOUT:-60}"

cleanup() {
  docker compose down || true
}
trap cleanup EXIT

docker compose up --build -d

echo "Waiting up to ${TIMEOUT}s for ${URL} ..."
html=""
deadline=$((SECONDS + TIMEOUT))
until html="$(curl -fsS "$URL" 2>/dev/null)"; do
  if (( SECONDS >= deadline )); then
    echo "FAIL: ${URL} did not answer within ${TIMEOUT}s" >&2
    docker compose logs || true
    exit 1
  fi
  sleep 1
done

fail=0
check() { # description, grep-args...
  local desc="$1"; shift
  if ! grep -q "$@" <<<"$html"; then echo "FAIL: $desc" >&2; fail=1; fi
}
check_absent() {
  local desc="$1"; shift
  if grep -q "$@" <<<"$html"; then echo "FAIL: $desc" >&2; fail=1; fi
}

check "missing <title>Voice Udhaar</title>" -F '<title>Voice Udhaar</title>'
check "missing root element" -E 'id="root"'
check_absent "default nginx page served" -F 'Welcome to nginx'
check_absent "default Vite page served" -E 'Vite \+ |vite\.svg'

if (( fail )); then exit 1; fi
echo "OK: Voice Udhaar is served at ${URL}"
