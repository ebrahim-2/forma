#!/bin/zsh
# Installs or verifies just this source tree's Forma skill. Does not touch project data.
set -euo pipefail
cd "${0:A:h}"
source_dir="$PWD/skills/forma"
link="$HOME/.codex/skills/forma"
export PATH="$HOME/.local/share/fnm/aliases/default/bin:/opt/homebrew/bin:/usr/local/bin:/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS:/Applications/ChatGPT.app/Contents/Resources:$PATH"
if [[ "${1:-}" == "--disconnect" ]]; then
  if [[ -L "$link" && "${link:A}" == "${source_dir:A}" ]]; then
    unlink "$link"
    print 'Disconnected this copy of Forma. Local designs and history were kept.'
    exit 0
  fi
  print 'This copy is not linked. No files changed.'
  exit 1
fi
if [[ ( -e "$link" || -L "$link" ) && "${link:A}" != "${source_dir:A}" ]]; then
  print 'Another Forma skill is installed. Disconnect it from the original source folder before switching.'
  exit 1
fi
if ! command -v node >/dev/null || ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>24||(major===24&&minor>=13)?0:1)'; then
  print 'Install Node.js 24.13 or newer from nodejs.org, then reopen Connect Forma.'
  exit 1
fi
if ! git --version >/dev/null; then
  print 'Finish installing the Apple command line tools for Git, then reopen Connect Forma.'
  exit 1
fi
if [[ ! -f node_modules/tsx/dist/loader.mjs ]]; then
  if ! command -v npm >/dev/null; then print 'Install Node.js with npm, then reopen Connect Forma.'; exit 1; fi
  npm ci --no-fund --no-audit
fi
if [[ -z "${FORMA_CHROMIUM:-}" && ! -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]]; then
  ./node_modules/.bin/playwright install chromium
fi
# Check a real sandbox render in a disposable library before registering the skill.
node --import tsx scripts/connect-check.ts
mkdir -p "${link:h}"
if [[ ! -e "$link" ]]; then ln -s "$source_dir" "$link"; fi
print 'Forma is connected. Keep this source folder in place. Open a fresh Codex chat and use $forma.'
if ! command -v codex >/dev/null || ! codex login status >/dev/null 2>&1; then
  print 'For direct requests, install the Codex CLI and sign in with codex login.'
fi
