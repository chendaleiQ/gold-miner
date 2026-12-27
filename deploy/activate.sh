#!/usr/bin/env bash
set -euo pipefail
ROOT=/root/gold-miner
ACTION="${1:-}"
if [[ "$ACTION" =~ ^(status|logs|rollback)$ && ! -d "$ROOT/current" ]]; then
  echo '尚未部署黄金矿工，请先运行 npm run deploy。' >&2
  if [[ "$ACTION" == rollback ]]; then exit 1; fi
  exit 0
fi
mkdir -p "$ROOT"/{releases,data,backups}
cd "$ROOT"
exec 9>deploy.lock
flock -n 9 || { echo 'Another deployment is running' >&2; exit 1; }
CURRENT="$(readlink current || true)"
case "$ACTION" in
  status) echo "current=$CURRENT"; docker ps -a --filter 'name=^/gold-miner$'; exit;;
  logs) docker logs --tail=100 gold-miner; exit;;
  deploy) RELEASE="${2:-}";;
  rollback) RELEASE="$(basename "$(readlink previous || true)")";;
  *) echo 'Usage: activate.sh deploy RELEASE | rollback | status | logs' >&2; exit 2;;
esac
valid_release() {
  [[ "$1" =~ ^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}$ && -f "releases/$1/docker-compose.yml" ]]
}
valid_release "$RELEASE" || { echo 'No valid target release' >&2; exit 1; }
if [[ -n "$CURRENT" ]]; then
  valid_release "${CURRENT##*/}" || { echo 'Invalid current release' >&2; exit 1; }
fi

# SQLite's online backup API includes committed WAL pages while the old server is live.
if [[ -f data/gold-miner.sqlite ]]; then
  python3 - <<'PY'
import datetime, os, pathlib, sqlite3
os.umask(0o077)
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
target = pathlib.Path('backups') / ('gold-miner-' + stamp + '.sqlite')
tmp = target.with_suffix('.tmp')
try:
    with sqlite3.connect('file:data/gold-miner.sqlite?mode=ro', uri=True) as src, sqlite3.connect(tmp) as dst:
        src.backup(dst)
        if dst.execute('PRAGMA integrity_check').fetchone() != ('ok',):
            raise RuntimeError('Invalid SQLite backup')
    dst.close()
    tmp.replace(target)
finally:
    tmp.unlink(missing_ok=True)
for old in sorted(target.parent.glob('gold-miner-*.sqlite'), reverse=True)[10:]:
    old.unlink()
PY
fi
# The non-root node user in the runtime image has uid/gid 1000.
chown 1000:1000 data
for file in data/gold-miner.sqlite*; do
  if [[ -f "$file" ]]; then chown 1000:1000 "$file"; fi
done

compose() {
  local id="$1"
  shift
  RELEASE_ID="$id" docker compose -p gold-miner -f "$ROOT/releases/$id/docker-compose.yml" "$@"
}
healthy() {
  local deadline=$((SECONDS + 30))
  while (( SECONDS < deadline )); do
    if [[ "$(curl -s --max-time 1 -o /dev/null -w '%{http_code}' http://127.0.0.1:8094/api/health)" == 200 ]]; then return 0; fi
    sleep 1
  done
  return 1
}
start_existing() {
  if docker image inspect "gold-miner:$1" >/dev/null 2>&1; then
    compose "$1" up -d --no-build --pull never
  else
    compose "$1" up -d --build
  fi
}
activate() {
  if [[ "$ACTION" == rollback ]]; then
    start_existing "$RELEASE"
  else
    compose "$RELEASE" up -d --build
  fi
}
if ! activate || ! healthy; then
  echo "Activation failed for $RELEASE" >&2
  if [[ -n "$CURRENT" ]]; then
    # current is still the previous release. Its tagged image needs no rebuild.
    start_existing "${CURRENT##*/}"
    healthy || { echo 'Rollback health check failed' >&2; exit 1; }
    echo "Restored $CURRENT" >&2
  else
    compose "$RELEASE" down
  fi
  exit 1
fi
point_to() {
  ln -sfn "$1" "$2.new"
  mv -Tf "$2.new" "$2"
}
if [[ -n "$CURRENT" && "$CURRENT" != "$ROOT/releases/$RELEASE" ]]; then
  point_to "$CURRENT" previous
fi
point_to "$ROOT/releases/$RELEASE" current
echo "Active $RELEASE"
# Always keep both rollback targets, even after a manual rollback.
previous="$(readlink previous || true)"
kept=1
if [[ -n "$previous" ]]; then kept=2; fi
while read -r id; do
  valid_release "$id" || continue
  if [[ "$id" == "$RELEASE" || "$id" == "${previous##*/}" ]]; then continue; fi
  if (( kept < 5 )); then
    kept=$((kept + 1))
  else
    rm -rf -- "releases/$id"
    docker image rm "gold-miner:$id" >/dev/null 2>&1 || true
  fi
done < <(find releases -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r)
