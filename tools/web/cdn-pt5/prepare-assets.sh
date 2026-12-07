#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
OUT="$SCRIPT_DIR/assets"
DEST="$OUT/GTA-San-Andreas"

if [[ ! -f "$ROOT/game/game-index.json" || ! -f "$ROOT/pkg/sa_game_bg.wasm" ]]; then
  echo "Run this from a complete hummingbird-9/GTA-San-Andreas checkout." >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$DEST"

ROOT_FILES=(
  audio-worklet.js
  cover.webp
  hummingbird-intro.png
  index.html
  loader.js
  main.js
  mods.js
  nvidia-splash.b64
  worker.js
)

for file in "${ROOT_FILES[@]}"; do
  [[ -f "$ROOT/$file" ]] || { echo "Missing required root asset: $file" >&2; exit 1; }
  cp -al "$ROOT/$file" "$DEST/$file" 2>/dev/null || cp -a "$ROOT/$file" "$DEST/$file"
done

for directory in game img mods pkg; do
  [[ -d "$ROOT/$directory" ]] || { echo "Missing required asset directory: $directory" >&2; exit 1; }
  cp -al "$ROOT/$directory" "$DEST/$directory" 2>/dev/null || cp -a "$ROOT/$directory" "$DEST/$directory"
done

python3 - "$OUT" "$DEST" <<'PY'
import json
import shutil
import sys
from pathlib import Path

out = Path(sys.argv[1])
dest = Path(sys.argv[2])
wasm = dest / "pkg" / "sa_game_bg.wasm"
if not wasm.is_file():
    raise SystemExit("Missing pkg/sa_game_bg.wasm")

wasm_size = wasm.stat().st_size
chunk_size = 16 * 1024 * 1024
if wasm_size <= 25 * 1024 * 1024:
    raise SystemExit("Expected the current WASM file to exceed 25 MiB; refusing an unexpected layout")

part00 = wasm.with_name(wasm.name + ".part00")
part01 = wasm.with_name(wasm.name + ".part01")
with wasm.open("rb") as source:
    with part00.open("wb") as first:
        shutil.copyfileobj(source, first, chunk_size)
    with part01.open("wb") as second:
        shutil.copyfileobj(source, second)

if part00.stat().st_size != chunk_size or part00.stat().st_size + part01.stat().st_size != wasm_size:
    raise SystemExit("WASM split verification failed")
wasm.unlink()

files = []
for path in sorted(dest.rglob("*")):
    if not path.is_file():
        continue
    relative = path.relative_to(dest).as_posix()
    if relative.endswith(".wasm.part00") or relative.endswith(".wasm.part01"):
        continue
    files.append({"path": relative, "size": path.stat().st_size})

# The game expects the original, logical WASM path in the CDN file list.
files.append({"path": "pkg/sa_game_bg.wasm", "size": wasm_size})
files.sort(key=lambda item: item["path"])

if not any(item["path"] == "game/game-index.json" for item in files):
    raise SystemExit("The local game-index.json was not staged")
if not any(item["path"] == "pkg/sa_game.js" for item in files):
    raise SystemExit("The WASM JavaScript glue file was not staged")

oversized = [
    (path.relative_to(out).as_posix(), path.stat().st_size)
    for path in out.rglob("*")
    if path.is_file() and path.stat().st_size > 25 * 1024 * 1024
]
if oversized:
    raise SystemExit("Static asset exceeds Cloudflare's 25 MiB per-file limit: " + repr(oversized[:10]))

meta = out / "__meta"
meta.mkdir(parents=True, exist_ok=True)
(meta / "gta-san-andreas-file-list.json").write_text(
    json.dumps({"files": files}, separators=(",", ":")),
    encoding="utf-8",
)

total = sum(item["size"] for item in files)
asset_count = sum(1 for path in out.rglob("*") if path.is_file())
print(f"Prepared {len(files)} game file-list entries.")
print(f"Prepared {asset_count} local static assets, {total / (1024**3):.3f} GiB logical game data.")
print(f"WASM split: {part00.stat().st_size:,} + {part01.stat().st_size:,} = {wasm_size:,} bytes.")
print("All individual staged assets are within Cloudflare's 25 MiB limit.")
PY

cat > "$OUT/_headers" <<'HEADERS'
/*
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: GET, HEAD, OPTIONS
  Access-Control-Allow-Headers: Range, Content-Type, If-Range
  Access-Control-Expose-Headers: Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified
  Cross-Origin-Resource-Policy: cross-origin
HEADERS

echo
echo "Part 5 assets are staged locally at:"
echo "  $OUT"
echo
echo "Deploy from:"
echo "  cd \"$SCRIPT_DIR\""
echo "  npx wrangler@latest deploy"
