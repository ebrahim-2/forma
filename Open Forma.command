#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
if [[ -z "${FORMA_PORT:-}" && -z "${FORMA_HOME:-}" ]]; then
  for bundle in "../Forma Desktop/Forma.app" "../Forma.app"; do
    if [[ -d "$bundle" ]]; then exec open "$bundle"; fi
  done
fi
port="${FORMA_PORT:-4318}"
url="http://127.0.0.1:$port/"
is_ready() {
  curl --noproxy '*' --connect-timeout 1 --max-time 2 -fsS "$url" 2>/dev/null | grep -q 'name="forma"'
}
show_site() {
  print "Forma is ready at $url"
  if [[ -z "${FORMA_NO_OPEN:-}" ]]; then open "$url"; fi
}
if is_ready; then show_site; exit 0; fi
if [[ ! -e node_modules/tsx/dist/loader.mjs ]]; then
  print 'Install dependencies once with npm ci in this folder, then reopen Forma.'
  exit 1
fi
export PATH="$HOME/.local/share/fnm/aliases/default/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then print 'Forma needs Node 24.13 or newer.'; exit 1; fi
./skills/forma/scripts/forma serve --port "$port" &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM HUP
for i in {1..100}; do
  if is_ready; then show_site; wait "$pid"; exit 0; fi
  if ! kill -0 "$pid" 2>/dev/null; then wait "$pid"; exit 1; fi
  sleep 0.2
done
print "The site did not start. Check port $port and the messages above."
exit 1
