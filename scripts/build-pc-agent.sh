#!/usr/bin/env bash
# =====================================================================================
#  Membangun paket NEXBILL PC Agent (Windows x64) dari ../nexbill-pc-agent:
#    nexbill-pc-core.exe  — inti Node (index.js) sebagai Node Single Executable (sama seperti NexbillAgent)
#    ui/*.cs              — layar kunci + supervisor; DIKOMPILASI DI PC oleh csc.exe bawaan Windows saat
#                           "Pasang NEXBILL PC Agent.cmd" dijalankan (tidak butuh .NET SDK di mana pun)
#    install.ps1, uninstall.ps1, "Pasang NEXBILL PC Agent.cmd", "Copot NEXBILL PC Agent.cmd", BACA-SAYA.txt
#
#  Pakai:  bash scripts/build-pc-agent.sh            → ../nexbill-pc-agent/dist/NexbillPcAgent-<versi>.zip (UJI)
#          bash scripts/build-pc-agent.sh --publish  → public/downloads/nexbill-pc-agent/ + menu Downloads
#  --publish hanya setelah lulus uji di PC Windows sungguhan (PC-AGENT-DESIGN.md §11, tugas #10).
# =====================================================================================
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$(cd "${PC_AGENT_DIR:-$ROOT/../nexbill-pc-agent}" && pwd)"
PUBLISH="${1:-}"
NODE_VERSION="$(node -p 'process.versions.node')"
VERSION="$(node -p "require('$SRC_DIR/index.js').PC_AGENT_VERSION")"
NAME="NexbillPcAgent-${VERSION}.zip"
if [ "$PUBLISH" = "--publish" ]; then OUT_DIR="$ROOT/public/downloads/nexbill-pc-agent"; else OUT_DIR="$SRC_DIR/dist"; fi
mkdir -p "$OUT_DIR"
WORK="$(mktemp -d)"
trap 'echo "File kerja: $WORK"' EXIT

echo "== NEXBILL PC Agent $VERSION, node.exe $NODE_VERSION =="
node "$SRC_DIR/tools/selftest.js" > "$WORK/selftest.log" || { cat "$WORK/selftest.log"; echo "Uji mandiri GAGAL — paket tidak dibuat."; exit 1; }
tail -1 "$WORK/selftest.log"
cd "$WORK"
"$ROOT/node_modules/.bin/esbuild" "$SRC_DIR/index.js" --bundle --platform=node --target=node22 --format=cjs --outfile=bundle.cjs --log-level=warning
echo '{"main":"bundle.cjs","output":"sea-prep.blob","disableExperimentalSEAWarning":true,"useCodeCache":false,"useSnapshot":false}' > sea-config.json
node --experimental-sea-config sea-config.json
npm pack "node-win-x64@$NODE_VERSION" --silent >/dev/null
tar xzf "node-win-x64-$NODE_VERSION.tgz"
mkdir -p pkg/ui
cp package/bin/node.exe pkg/nexbill-pc-core.exe
npx --yes postject@1.0.0-alpha.6 pkg/nexbill-pc-core.exe NODE_SEA_BLOB sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
cp "$SRC_DIR"/ui/*.cs pkg/ui/
cp "$SRC_DIR/install.ps1" "$SRC_DIR/uninstall.ps1" "$SRC_DIR/Pasang NEXBILL PC Agent.cmd" "$SRC_DIR/Copot NEXBILL PC Agent.cmd" "$SRC_DIR/BACA-SAYA.txt" pkg/
python3 - "$OUT_DIR/$NAME" "$WORK/pkg" <<'PY'
import sys, zipfile, os
out, d = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for base, _, files in os.walk(d):
        for f in sorted(files):
            p = os.path.join(base, f)
            z.write(p, os.path.relpath(p, d))
PY
if [ "$PUBLISH" = "--publish" ]; then
  node -e '
const fs=require("fs"),crypto=require("crypto");
const [zip,name,version,out]=process.argv.slice(1);
const buf=fs.readFileSync(zip);
fs.writeFileSync(out, JSON.stringify({version,url:"/downloads/nexbill-pc-agent/"+name,size:buf.length,sha256:crypto.createHash("sha256").update(buf).digest("hex"),builtAt:new Date().toISOString()},null,2)+"\n");
' "$OUT_DIR/$NAME" "$NAME" "$VERSION" "$OUT_DIR/latest-download.json"
  (cd "$ROOT" && npx tsx scripts/downloads-manifest.ts)
fi
echo "Selesai: $OUT_DIR/$NAME"
