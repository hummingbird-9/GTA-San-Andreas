# CDN Part 5 — self-contained San Andreas assets

This deployment is designed to make Part 5 own its San Andreas files as Cloudflare Worker Static Assets.

The deployed Worker has only its own `ASSETS` binding. It does not use the old `gta-san-andreas-assets` service binding, GitHub, GitHub Pages, R2, or another CDN part at runtime.

## Deploy

From a complete checkout of `hummingbird-9/GTA-San-Andreas`:

```bash
bash tools/web/cdn-pt5/prepare-assets.sh
cd tools/web/cdn-pt5
npx wrangler@latest login
npx wrangler@latest deploy
```

The preparation script uses hard links where possible so staging does not duplicate the several-gigabyte game directory on the same filesystem. It splits the 32 MiB WASM file into two local static assets because Cloudflare has a 25 MiB per-file limit. The Worker assembles those two local pieces when the game requests the original `sa_game_bg.wasm` URL.

The deployment uploads the staged files from `assets/` directly to `cdn-pt5`. The Wrangler config intentionally has no service bindings.

## Verify after deployment

```bash
curl -I https://cdn-pt5.humming6ird-9.workers.dev/GTA-San-Andreas/
curl -I https://cdn-pt5.humming6ird-9.workers.dev/GTA-San-Andreas/game/game-index.json
curl -I https://cdn-pt5.humming6ird-9.workers.dev/GTA-San-Andreas/pkg/sa_game_bg.wasm
curl -s https://cdn-pt5.humming6ird-9.workers.dev/.cdn/file-list/GTA-San-Andreas | head -c 200
```

Only after those checks succeed should the old `gta-san-andreas-assets` Worker and its unused service binding be removed.

## Current live-state note

The currently deployed Part 5 Worker has not yet been replaced with this local-assets version. Until the deployment below finishes and the verification commands pass, its existing service binding remains in place so the live San Andreas URL does not break. The legacy `cdn` Worker no longer has its own `GTA_ASSETS` service binding; it redirects the old GTA path to Part 5.

The Wrangler config sends only the file-list route and the oversized WASM assembly route through the Worker. Ordinary game files are served directly from Part 5's own static asset bundle.
