#!/usr/bin/env bash
# Logical backup of the Brightnest database (and local uploads, if any) into one timestamped folder.
#
#   MONGODB_URI="mongodb+srv://backup-user:...@cluster/brightnest" ./scripts/backup.sh [output-dir]
#
# Needs MongoDB Database Tools (mongodump) — https://www.mongodb.com/try/download/database-tools
# Use a database user with the read-only "backup" or "readAnyDatabase" role, not the app's user.
# This complements Atlas cloud backups; keep copies somewhere other than Atlas (another cloud or offline).
set -euo pipefail

: "${MONGODB_URI:?Set MONGODB_URI (a read-only backup user is recommended)}"
OUT_ROOT="${1:-./backups}"
STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
OUT="$OUT_ROOT/brightnest-$STAMP"
mkdir -p "$OUT"

echo "→ Dumping database to $OUT/db.archive.gz"
# --uri is passed via a config file so the password never appears in the process list.
CFG="$(mktemp)"
trap 'rm -f "$CFG"' EXIT
chmod 600 "$CFG"
printf 'uri: %s\n' "$MONGODB_URI" > "$CFG"
mongodump --config="$CFG" --archive="$OUT/db.archive.gz" --gzip
# GridFS uploads (STORAGE_DRIVER=gridfs) are inside the dump. Local-disk uploads are copied separately:
UPLOAD_DIR="${UPLOAD_DIR:-uploads}"
if [ -d "$UPLOAD_DIR" ] && [ -n "$(ls -A "$UPLOAD_DIR" 2>/dev/null)" ]; then
  echo "→ Archiving local uploads from $UPLOAD_DIR"
  tar -czf "$OUT/uploads.tar.gz" -C "$UPLOAD_DIR" .
fi

( cd "$OUT" && sha256sum ./* > SHA256SUMS )
echo "✓ Backup complete: $OUT"
ls -lh "$OUT"
