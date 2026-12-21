#!/usr/bin/env bash
# Prepare an existing sparse checkout without passing SVN credentials to the build.
set -euo pipefail
export LC_ALL=C.UTF-8
payload="$(cd "$1" && pwd)"
cd "$2"
version="$3"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
test -d .svn
test -f "$payload/trunk/wptypia-ab-test-block.php"
test -f "$payload/assets/blueprints/blueprint.json"
diff -qr "$payload/trunk" "$payload/tags/$version"
svn update -q --non-interactive --set-depth infinity trunk assets
svn update -q --non-interactive --set-depth immediates tags
if [[ -e "tags/$version" ]]; then
    echo "::error::SVN tag $version already exists. Published tags are immutable."
    exit 1
fi

# WP.org uses a single .svn at the root. Never sync over the other version tags.
for tree in trunk assets; do
    rsync -a --delete --exclude=.svn "$payload/$tree/" "$tree/"
done
# Preserve spaces and non-ASCII names. Deleting a missing parent covers its children.
python3 - <<'PY'
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

status = ET.fromstring(subprocess.check_output(["svn", "status", "--xml", "trunk", "assets"]))
missing = {Path(e.get("path")) for e in status.iter("entry") if e.find("wc-status").get("item") == "missing"}
for path in sorted(missing):
    if missing.isdisjoint(path.parents):
        subprocess.run(["svn", "delete", "--force", "--", str(path) + "@"], check=True)
PY
svn add --quiet --force --no-ignore trunk assets
svn copy --quiet trunk "tags/$version"
diff -qr "$payload/tags/$version" "tags/$version"
svn status
