#!/bin/sh
# Rebuild the WebAssembly runtime and update only the repository-root package.
# Unlike export-root.sh, this deliberately preserves the root site's custom start screen and UI.
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$root"

JOBS="$(printenv JOBS 2>/dev/null || echo 2)" "$root/tools/web/build.sh"

for file in sa_game.js sa_game_bg.wasm; do
  if [ ! -s "$root/web/pkg/$file" ]; then
    echo "update-root-wasm.sh: missing web/pkg/$file after the build" >&2
    exit 1
  fi
done

mkdir -p "$root/pkg"
cp "$root/web/pkg/sa_game.js" "$root/pkg/sa_game.js"
cp "$root/web/pkg/sa_game_bg.wasm" "$root/pkg/sa_game_bg.wasm"

# Tie every browser cache key to the exact WASM build, including wasm-bindgen's
# URL for the binary. This keeps an older 32 MiB module from masking the rebuild.
build_id=$(sha256sum "$root/pkg/sa_game_bg.wasm" | cut -c1-16)
python3 - "$root" "$build_id" <<'PY'
from pathlib import Path
import re
import sys

root = Path(sys.argv[1])
build_id = sys.argv[2]

def replace_once(path, pattern, replacement):
    file = root / path
    source = file.read_text()
    updated, count = re.subn(pattern, replacement, source, count=1)
    if count != 1:
        raise SystemExit(f"{path}: expected one cache-buster target, found {count}")
    file.write_text(updated)

replace_once(
    "pkg/sa_game.js",
    r"new URL\('sa_game_bg\.wasm(?:\?[^']*)?', import\.meta\.url\)",
    f"new URL('sa_game_bg.wasm?v={build_id}', import.meta.url)",
)
replace_once(
    "worker.js",
    r"import init, \* as sa from '\./pkg/sa_game\.js(?:\?[^']*)?';",
    f"import init, * as sa from './pkg/sa_game.js?v={build_id}';",
)
replace_once(
    "main.js",
    r"appAssetUrl\('worker\.js(?:\?[^']*)?'\)",
    f"appAssetUrl('worker.js?v={build_id}')",
)
replace_once(
    "main.js",
    r"appAssetUrl\('loader\.js(?:\?[^']*)?'\)",
    f"appAssetUrl('loader.js?v={build_id}')",
)
replace_once(
    "main.js",
    r"appAssetUrl\('audio-worklet\.js(?:\?[^']*)?'\)",
    f"appAssetUrl('audio-worklet.js?v={build_id}')",
)
replace_once(
    "index.html",
    r'src="main\.js(?:\?[^"]*)?"',
    f'src="main.js?v={build_id}"',
)
print(f"Root WASM package updated; cache key: {build_id}")
PY

echo "Review and commit: pkg/ worker.js main.js index.html"
