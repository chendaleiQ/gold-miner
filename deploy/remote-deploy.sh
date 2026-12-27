#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f deploy/.env.local ]]; then set -a; . deploy/.env.local; set +a; fi
SERVER_HOST="${SERVER_HOST:-tencent-shanghai}"
SERVER_USER="${SERVER_USER:-ubuntu}"
SSH_PORT="${SSH_PORT:-22}"
PUBLIC_URL="${DEPLOY_PUBLIC_URL:-${PUBLIC_URL:-https://codex-reset.opentunnel.asia/gold-miner/}}"
if [[ "$SERVER_USER" == root ]]; then
  SSH_KEY="${SSH_KEY:-$HOME/.ssh/sketchive_deploy_ed25519}"
  REMOTE_PREFIX=""
else
  SSH_KEY="${SSH_KEY:-$HOME/.ssh/tencent_shanghai_ed25519}"
  REMOTE_PREFIX="sudo -n "
fi
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15 -p "$SSH_PORT")
if [[ -n "${SSH_KNOWN_HOSTS_FILE:-}" ]]; then SSH+=(-o "UserKnownHostsFile=$SSH_KNOWN_HOSTS_FILE"); fi
SSH+=("$SERVER_USER@$SERVER_HOST")
remote() {
  "${SSH[@]}" "${REMOTE_PREFIX}$1"
}
public_body() {
  local result status
  result="$(curl -fsS --max-time 15 --retry 2 -w $'\n%{http_code}' "$1")" || return 1
  status="${result##*$'\n'}"
  if [[ "$status" != 200 ]]; then
    echo "Expected HTTP 200 from $1, got $status" >&2
    return 1
  fi
  printf '%s' "${result%$'\n'*}"
}
verify_public() {
  local base="${PUBLIC_URL%/}"
  public_body "$base/" | grep -F '<title>黄金矿工' >/dev/null
  public_body "$base/api/health" | node -e '
    const data = JSON.parse(require("fs").readFileSync(0, "utf8"))
    if (data.ok !== true || (data.db !== undefined && data.db !== "ok")) process.exit(1)'
  echo "Verified $base/ and $base/api/health"
}
ROOT=/root/gold-miner
ACTION="${1:-deploy}"
case "$ACTION" in
  status|logs|rollback)
    remote "bash -s -- $ACTION" <<'REMOTE'
script=/root/gold-miner/current/deploy/activate.sh
if [[ ! -f "$script" ]]; then
  echo '尚未部署黄金矿工，请先运行 npm run deploy。' >&2
  if [[ "$1" == rollback ]]; then exit 1; fi
  exit 0
fi
exec bash "$script" "$1"
REMOTE
    if [[ "$ACTION" == rollback ]]; then verify_public; fi
    exit 0;;
  deploy) ;;
  *) echo 'Usage: remote-deploy.sh [deploy|status|logs|rollback]' >&2; exit 2;;
esac
npm run typecheck
npm test
npm run build
STAGING="$(mktemp -d /tmp/gold-miner-package.XXXXXX)"
trap 'rm -rf "$STAGING"' EXIT
# Ship only build inputs. Never include local .env files, SQLite or node_modules.
COPYFILE_DISABLE=1 tar --format=ustar -czf "$STAGING/release.tar.gz" \
  --exclude='.DS_Store' --exclude='*.local' --exclude='*.sqlite*' --exclude='.env' --exclude='.env.*' \
  --exclude='*.tmp' --exclude='*.log' \
  Dockerfile .dockerignore docker-compose.yml deploy/activate.sh package.json package-lock.json \
  tsconfig.json vite.config.ts index.html src server
DIGEST="$(shasum -a 256 "$STAGING/release.tar.gz" | cut -c1-12)"
RELEASE="$(date -u +%Y%m%dT%H%M%SZ)-$DIGEST"
[[ "$RELEASE" =~ ^[0-9TZ]+-[0-9a-f]{12}$ ]] || exit 2
TARGET="$ROOT/releases/$RELEASE"
remote "mkdir -p $ROOT/releases"
remote "mkdir $TARGET"
remote "tar xzf - -C $TARGET" < "$STAGING/release.tar.gz"
remote "bash $TARGET/deploy/activate.sh deploy $RELEASE"
verify_public
echo "Deployed $RELEASE"
