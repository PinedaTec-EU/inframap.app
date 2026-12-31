#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/local-access.sh
export PORTAL_DRAFT_HOST=127.0.0.1
export PORTAL_DRAFT_PORT="${PORTAL_DRAFT_PORT:-4174}"
export PORTAL_ORIGIN="http://127.0.0.1:$PORTAL_DRAFT_PORT"
export PORTAL_STATIC_ROOT="$PWD/dist/client"
export PORTAL_DRAFT_FILE="${PORTAL_DRAFT_FILE:-$HOME/.local/share/inframap.app/drafts.json}"
if [[ "${1:-}" == --demo ]]; then
  demo="$(mktemp -d)"
  trap 'rm -rf -- "$demo"' EXIT
  export PORTAL_INVENTORY_FILE="$demo/demo.json" PORTAL_DRAFT_FILE="$demo/drafts.json" PORTAL_DATABASE="$demo/demo.sqlite"
  node scripts/demo-inventory.mjs > "$PORTAL_INVENTORY_FILE"
fi
mkdir -p "$(dirname "$PORTAL_DRAFT_FILE")"
npm run build
echo "Infra Map: $PORTAL_ORIGIN"
node server/drafts.mjs
