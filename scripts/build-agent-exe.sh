#!/usr/bin/env bash
# =====================================================================================
#  Membangun NexbillAgent.exe (Windows x64) dari public/downloads/nexbill-agent/android/index.js —
#  file yang SAMA dengan agent HP Android (Termux). Sejak v1.4 .exe dibuat sebagai Node Single
#  Executable Application (node:sea) dengan node.exe resmi dari paket npm `node-win-x64`, jadi bisa
#  dibangun dari Linux/macOS/Windows tanpa `pkg` dan tanpa unduhan dari GitHub.
#
#  Pakai:  bash scripts/build-agent-exe.sh [versi-node]     (bawaan: versi `node` yang sedang dipakai)
#  Hasil:  public/downloads/nexbill-agent/NexbillAgent-<versi-lengkap>.zip (mis. NexbillAgent-1.7.1.zip) berisi empat file:
#          NexbillAgent.exe, adb.exe, AdbWinApi.dll, AdbWinUsbApi.dll (adb diambil dari zip v1.2).
#  v1.8: bila VIDAA_CERT_DIR (bawaan: folder vidaa/ di samping AGENT_SRC) berisi client.pem + client.key,
#          sertifikat klien VIDAA DITANAM di NexbillAgent.exe (ikut update otomatis). Tanpa berkas itu
#          .exe tetap dibuat; TV VIDAA hanya tersambung ke firmware lama.
#  v1.10: bila CCTV_DIR (bawaan: folder cctv/ di samping AGENT_SRC) berisi go2rtc.exe (rilis resmi
#          github.com/AlexxIT/go2rtc, go2rtc_win64.zip, lisensi MIT), berkasnya ikut di dalam zip. Tanpa itu
#          zip tetap dibuat, tetapi agent tidak melaporkan kemampuan CCTV. Update otomatis hanya mengganti
#          NexbillAgent.exe — outlet yang memakai CCTV harus menyalin isi zip sekali.
#
#  Catatan:
#   - Versi node.exe HARUS sama dengan versi `node` yang membuat blob SEA. Skrip ini memakai versi
#     node yang sedang berjalan.
#   - .exe hasil injeksi tidak lagi bertanda tangan digital (sama seperti build pkg sebelumnya).
#   - Update otomatis agent butuh manifest bertanda tangan Ed25519 (tools/sign-release.js di proyek
#     agent, kunci privat TIDAK ada di repo ini). Tanpa itu, outlet memperbarui dengan mengunduh zip
#     baru dan menimpa file lama — config.json (token) tetap tersimpan.
# =====================================================================================
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# AGENT_SRC: sumber lain, mis. agent Windows lengkap (../nexbill-agent-dist/index.js, punya layar Hubungkan TV).
SRC="${AGENT_SRC:-$ROOT/public/downloads/nexbill-agent/android/index.js}"
# Path relatif (mis. ../nexbill-agent-dist/index.js) dijadikan absolut — skrip berpindah ke folder kerja di bawah.
SRC="$(cd "$(dirname "$SRC")" && pwd)/$(basename "$SRC")"
NODE_VERSION="${1:-$(node -p 'process.versions.node')}"
AGENT_VERSION="$(node -p "require('$SRC').AGENT_VERSION")"
# Nama berversi lengkap: tiap rilis mendapat URL baru, jadi browser/CDN tidak pernah menyajikan zip lama.
OUT_DIR="$ROOT/public/downloads/nexbill-agent"
OUT_NAME="NexbillAgent-${AGENT_VERSION}.zip"
OUT_ZIP="$OUT_DIR/$OUT_NAME"
ADB_ZIP="$ROOT/public/downloads/nexbill-agent/NexbillRelay-v1.2.zip"
VIDAA_CERT_DIR="${VIDAA_CERT_DIR:-$(dirname "$SRC")/vidaa}"
CCTV_DIR="${CCTV_DIR:-$(dirname "$SRC")/cctv}"
WORK="$(mktemp -d)"
trap 'echo "File kerja: $WORK"' EXIT

echo "== NexbillAgent $AGENT_VERSION, node.exe $NODE_VERSION =="
cd "$WORK"
VIDAA_DEFINE=()
if [ -f "$VIDAA_CERT_DIR/client.pem" ] && [ -f "$VIDAA_CERT_DIR/client.key" ]; then
  VIDAA_JSON="$(node -e 'const fs=require("fs"),[d]=process.argv.slice(1);process.stdout.write(JSON.stringify(Buffer.from(JSON.stringify({cert:fs.readFileSync(d+"/client.pem","utf8"),key:fs.readFileSync(d+"/client.key","utf8")})).toString("base64")))' "$VIDAA_CERT_DIR")"
  VIDAA_DEFINE=(--define:__NEXBILL_VIDAA_CERT__="$VIDAA_JSON")
  echo "   + sertifikat klien VIDAA dari $VIDAA_CERT_DIR (ditanam di .exe)"
else
  echo "   (tanpa sertifikat klien VIDAA — TV VIDAA firmware baru belum bisa tersambung)"
fi
"$ROOT/node_modules/.bin/esbuild" "$SRC" --bundle --platform=node --target=node22 --format=cjs \
  --external:bufferutil --external:utf-8-validate "${VIDAA_DEFINE[@]}" --outfile=bundle.cjs --log-level=warning
echo '{"main":"bundle.cjs","output":"sea-prep.blob","disableExperimentalSEAWarning":true,"useCodeCache":false,"useSnapshot":false}' > sea-config.json
node --experimental-sea-config sea-config.json
npm pack "node-win-x64@$NODE_VERSION" --silent >/dev/null
tar xzf "node-win-x64-$NODE_VERSION.tgz"
mkdir dist
cp package/bin/node.exe dist/NexbillAgent.exe
npx --yes postject@1.0.0-alpha.6 dist/NexbillAgent.exe NODE_SEA_BLOB sea-prep.blob \
  --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
(cd dist && unzip -oq "$ADB_ZIP" adb.exe AdbWinApi.dll AdbWinUsbApi.dll)
if [ -f "$CCTV_DIR/go2rtc.exe" ]; then
  cp "$CCTV_DIR/go2rtc.exe" dist/go2rtc.exe
  cat > dist/go2rtc-LICENSE.txt <<'LIC'
go2rtc — https://github.com/AlexxIT/go2rtc
MIT License. Copyright (c) 2022 Alexey Khit

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of
the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
IN THE SOFTWARE.
LIC
  echo "   + go2rtc.exe dari $CCTV_DIR (CCTV), sha256 $(sha256sum dist/go2rtc.exe | cut -d' ' -f1)"
else
  echo "   PERINGATAN: $CCTV_DIR/go2rtc.exe tidak ada — zip ini TIDAK bisa membuka CCTV"
fi
python3 - "$OUT_ZIP" "$WORK/dist" <<'PY'
import sys, zipfile, os
out, d = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in ["NexbillAgent.exe", "adb.exe", "AdbWinApi.dll", "AdbWinUsbApi.dll", "go2rtc.exe", "go2rtc-LICENSE.txt"]:
        if os.path.exists(os.path.join(d, f)) or not f.startswith("go2rtc"):
            z.write(os.path.join(d, f), f)
PY
# Zip versi lama TIDAK dihapus lagi (2026-12-14): semua versi tetap bisa diunduh di menu Downloads
# dashboard (public/downloads/manifest.json, lihat src/lib/downloads/catalog.ts).
# Dibaca tab Panduan (devices/setup-guide.tsx): tombol unduh selalu menunjuk versi terbaru.
node -e '
const fs=require("fs"),crypto=require("crypto");
const [zip,name,version,out]=process.argv.slice(1);
const buf=fs.readFileSync(zip);
fs.writeFileSync(out, JSON.stringify({version,url:"/downloads/nexbill-agent/"+name,size:buf.length,sha256:crypto.createHash("sha256").update(buf).digest("hex"),builtAt:new Date().toISOString()},null,2)+"\n");
' "$OUT_ZIP" "$OUT_NAME" "$AGENT_VERSION" "$OUT_DIR/latest-download.json"
(cd "$ROOT" && npx tsx scripts/downloads-manifest.ts)
echo "Selesai: $OUT_ZIP (latest-download.json + downloads/manifest.json diperbarui)"
