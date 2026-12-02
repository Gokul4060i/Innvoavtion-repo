#!/usr/bin/env bash
# Restore a backup made by backup.sh.
#
#   MONGODB_URI="mongodb+srv://admin-user:...@cluster/brightnest_restore" ./scripts/restore.sh backups/brightnest-<stamp> [--drop]
#
# Restore into a NEW database first (e.g. brightnest_restore), check it, then point the app at it
# or restore again into the live database during a maintenance window. --drop replaces existing
# collections in the target; without it, existing documents are kept and duplicates are skipped.
set -euo pipefail

DIR="${1:?Usage: restore.sh <backup-folder> [--drop]}"
DROP="${2:-}"
: "${MONGODB_URI:?Set MONGODB_URI for the target database}"
[ -f "$DIR/db.archive.gz" ] || { echo "No db.archive.gz in $DIR"; exit 1; }

echo "→ Verifying checksums"
( cd "$DIR" && sha256sum -c SHA256SUMS )

TARGET_DB="$(node -e 'const u=new URL(process.argv[1].replace(/^mongodb(\+srv)?:/,"http:"));console.log(u.pathname.slice(1)||"test")' "$MONGODB_URI")"
SOURCE_DB="${SOURCE_DB:-brightnest}"
echo "→ Restoring database '$SOURCE_DB' from the backup into '$TARGET_DB' ${DROP:+(dropping existing collections)}"
read -r -p "Type the target database name to continue: " CONFIRM
[ "$CONFIRM" = "$TARGET_DB" ] || { echo "Aborted."; exit 1; }

CFG="$(mktemp)"
trap 'rm -f "$CFG"' EXIT
chmod 600 "$CFG"
# mongorestore treats a database in the URI as a filter on the archive, so connect without one and
# rename namespaces explicitly instead.
SERVER_URI="$(node -e 'const s=process.argv[1];const m=s.match(/^(mongodb(?:\+srv)?:\/\/[^/]+)\/?[^?]*(\?.*)?$/);console.log(m[1]+"/"+(m[2]||""))' "$MONGODB_URI")"
printf 'uri: %s\n' "$SERVER_URI" > "$CFG"
mongorestore --config="$CFG" --archive="$DIR/db.archive.gz" --gzip --nsInclude="$SOURCE_DB.*" --nsFrom="$SOURCE_DB.*" --nsTo="$TARGET_DB.*" ${DROP:+--drop}

if [ -f "$DIR/uploads.tar.gz" ]; then
  UPLOAD_DIR="${UPLOAD_DIR:-uploads}"
  echo "→ Restoring local uploads into $UPLOAD_DIR"
  mkdir -p "$UPLOAD_DIR" && tar -xzf "$DIR/uploads.tar.gz" -C "$UPLOAD_DIR"
fi
echo "✓ Restore complete. Start the API against '$TARGET_DB' and run the smoke test before switching traffic."
