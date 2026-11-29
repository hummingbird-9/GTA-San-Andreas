// The page (WEB-1): picks the game folder, starts the worker that runs the game, forwards keyboard and mouse input.
// URL query: ?inworld=0 (play the intro), ?backend=gl|webgpu, ?auto=1 (scripted Enter / SA_GAME_WALK, for unattended runs), any SA_* name
// (SA_GAME_STUB, SA_GAME_WALK, SA_GAME_SCRIPT_SKIP, ...) is passed to the game as a development variable.
// SA:MP is a mod: ?mods=samp[&proxy=ws://127.0.0.1:7781] (build with FEATURES=mods; docs/samp/README.md).
// ?mods=NAME,...: load these WebAssembly mods from the server's mods/ (build with FEATURES=mods).
// ?cache_mb=N: override the game worker's in-memory block cache (auto 32–128 MiB by device memory); the persistent cache (web/loader.js) is
// separate. ?io_stacks=1 logs the wasm stack of each read that waited in the world. ?download=1 starts the background download of the whole folder into the persistent cache.
// ?audiotap=1 keeps a copy of the audio output for evidence runs (window.saGame.audioTap(), tools/web/headless.mjs --audio).
// &stub=ADDR=RET/N,... replaces the default exploration stubs (the play package's, DEFAULT_STUBS); &stub=none drops them.
// Resolve page assets from this module's directory, not the document URL. This also works
// when the site is opened without a trailing slash.
const APP_BASE_URL = new URL('.', import.meta.url);
const appAssetUrl = (path) => new URL(path, APP_BASE_URL).href;

// The prebundled GTA files live in this repository and are exposed by the account's CDN Worker.
// This avoids relying on the static-site host publishing the large game/ directory itself.
const GAME_ASSET_BASE = new URL('https://cdn.humming6ird-9.workers.dev/GTA-San-Andreas/');
function gameAssetUrl(path) {
  return new URL(path.split('/').map(encodeURIComponent).join('/'), GAME_ASSET_BASE).href;
}

const $ = (id) => document.getElementById(id);
const canvas = $('screen');
const logEl = $('log');
const statusEl = $('status');

// The original WinMain state 2 (PLAYING_LOGO) waits for a user input event.
// Render the NVIDIA splash locally, and emulate the canvas click so startup can continue.
const nvidiaSplash = document.createElement('img');
nvidiaSplash.id = 'nvidiaSplash';
nvidiaSplash.alt = '';
nvidiaSplash.draggable = false;
nvidiaSplash.hidden = true;
async function loadNvidiaSplash() {
  try {
    const response = await fetch(appAssetUrl('nvidia-splash.b64?v=20261129-fullres'));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const encoded = (await response.text()).trim();
    if (encoded.length !== 37144 || !encoded.startsWith('UklGRshsAABXRUJQVlA4ILxs')) {
      throw new Error(`incomplete image data (${encoded.length} characters)`);
    }
    nvidiaSplash.src = `data:image/webp;base64,${encoded}`;
  } catch (error) {
    console.warn('Could not load full-resolution NVIDIA splash:', error);
  }
}
loadNvidiaSplash();

const hummingbirdIntro = document.createElement('img');
hummingbirdIntro.id = 'hummingbirdIntro';
hummingbirdIntro.alt = 'humming[bird]';
hummingbirdIntro.draggable = false;
hummingbirdIntro.hidden = true;
hummingbirdIntro.src = appAssetUrl('hummingbird-intro.png?v=20261129');

const loadingOverlay = document.createElement('div');
loadingOverlay.id = 'saLoading';
loadingOverlay.hidden = true;
loadingOverlay.innerHTML = `
  <div class="sa-load-panel" role="status" aria-live="polite">
    <div class="sa-load-title">Preparing Grand Theft Auto: San Andreas</div>
    <div class="sa-load-subtitle">Loading the game files needed to start.</div>
    <div class="sa-load-track"><div class="sa-load-fill"></div></div>
    <div class="sa-load-percent">0%</div>
    <div class="sa-load-detail"></div>
    <div class="sa-load-note">Downloaded assets are cached on this device for faster future loads.</div>
  </div>`;
const loadingFill = loadingOverlay.querySelector('.sa-load-fill');
const loadingTrack = loadingOverlay.querySelector('.sa-load-track');
const loadingTitle = loadingOverlay.querySelector('.sa-load-title');
const loadingSubtitle = loadingOverlay.querySelector('.sa-load-subtitle');
const loadingPercent = loadingOverlay.querySelector('.sa-load-percent');
const loadingDetail = loadingOverlay.querySelector('.sa-load-detail');

const introStyle = document.createElement('style');
introStyle.textContent = `
  #saLoading, #hummingbirdIntro { position: absolute; inset: 0; }
  #saLoading { z-index: 3; display: grid; place-items: center; background: #050505; color: #f5f5f5; }
  #saLoading[hidden], #hummingbirdIntro[hidden] { display: none !important; }
  #saLoading .sa-load-panel { width: min(78%, 460px); text-align: center; }
  #saLoading .sa-load-title { font: 600 clamp(16px, 2vw, 22px)/1.3 system-ui, sans-serif; letter-spacing: .02em; }
  #saLoading .sa-load-subtitle { margin-top: 10px; color: #b4b4b4; font: 13px/1.5 system-ui, sans-serif; }
  #saLoading .sa-load-track { height: 7px; margin-top: 22px; overflow: hidden; border-radius: 8px; background: #242424; }
  #saLoading .sa-load-fill { width: 0%; height: 100%; border-radius: inherit; background: #eee; transition: width .18s ease-out; }
  #saLoading .sa-load-percent { margin-top: 9px; color: #eee; font: 13px/1.4 ui-monospace, monospace; }
  #saLoading .sa-load-note { margin-top: 8px; color: #777; font: 11px/1.4 system-ui, sans-serif; }
  #saLoading .sa-load-detail { min-height: 18px; margin-top: 7px; color: #929292; font: 11px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; }
  #saLoading .sa-load-track.is-indeterminate .sa-load-fill { width: 34% !important; animation: saLoadIndeterminate 1.35s ease-in-out infinite; will-change: transform; }
  @keyframes saLoadIndeterminate { from { transform: translateX(-125%); } to { transform: translateX(325%); } }
  #hummingbirdIntro { z-index: 2; left: 50%; top: 50%; right: auto; bottom: auto; transform: translate(-50%, -50%); width: min(90%, 1076px); height: auto; max-height: 35%; object-fit: contain; pointer-events: none; user-select: none; }
`;
document.head.append(introStyle);

const nvidiaSplashStyle = document.createElement('style');
nvidiaSplashStyle.textContent = `
  #stage { position: relative; }
  #nvidiaSplash {
    position: absolute; inset: 0; z-index: 1;
    display: block; width: 100%; height: 100%;
    object-fit: contain; background: #f4f4f4; pointer-events: none; user-select: none;
  }
  #nvidiaSplash[hidden] { display: none; }
  #nvidiaSplash.active { animation: saNvidiaSplashFade 3s ease-in-out infinite; }
  @keyframes saNvidiaSplashFade {
    0%, 100% { opacity: 0; }
    16%, 72% { opacity: 1; }
  }
`;
document.head.append(nvidiaSplashStyle);
$('stage').append(nvidiaSplash, hummingbirdIntro, loadingOverlay);

let nvidiaSplashActive = false;
let nvidiaAdvanceTimer = null;
let brandIntroStarted = false;
let brandIntroDone = false;
function syncNvidiaSplash() {
  const show = nvidiaSplashActive && brandIntroDone;
  nvidiaSplash.hidden = !show;
  nvidiaSplash.classList.toggle('active', show);
  if (!show && nvidiaAdvanceTimer !== null) {
    clearTimeout(nvidiaAdvanceTimer);
    nvidiaAdvanceTimer = null;
  } else if (show && nvidiaAdvanceTimer === null) {
    nvidiaAdvanceTimer = setTimeout(advanceNvidiaSplash, 2600);
  }
}
function beginBrandIntro() {
  if (brandIntroStarted) return;
  brandIntroStarted = true;
  if (loadingOverlay.dataset.mode !== 'assets') loadingOverlay.hidden = true;
  hummingbirdIntro.hidden = false;
  setTimeout(() => {
    hummingbirdIntro.hidden = true;
    brandIntroDone = true;
    syncNvidiaSplash();
  }, 4000);
}
function updateStartupProgress(message) {
  const match = String(message || '').match(/(\d+)\s*\/\s*(\d+)\s*blocks/i);
  if (!match) return;
  const total = Number(match[2]);
  const loaded = Number(match[1]);
  const pct = total ? Math.max(0, Math.min(100, Math.floor(100 * loaded / total))) : 100;
  loadingTrack.classList.remove('is-indeterminate');
  loadingFill.style.width = pct + '%';
  loadingPercent.textContent = pct + '%';
}
function showAssetLoading(asset, mibRead) {
  loadingOverlay.dataset.mode = 'assets';
  loadingOverlay.hidden = false;
  loadingTitle.textContent = 'Loading game assets';
  loadingSubtitle.textContent = 'Preparing the world. Large files can take a little while on the first load.';
  loadingTrack.classList.add('is-indeterminate');
  loadingFill.style.width = '34%';
  loadingPercent.textContent = 'Fetching…';
  const path = String(asset || '').replaceAll('\\\\', '/').split('/').filter(Boolean).slice(-2).join('/');
  loadingDetail.textContent = path
    ? `Loading ${path}${Number.isFinite(mibRead) ? ` · ${mibRead} MiB read` : ''}`
    : 'Loading game data…';
}
function hideAssetLoading() {
  if (loadingOverlay.dataset.mode !== 'assets') return;
  loadingOverlay.hidden = true;
  loadingOverlay.dataset.mode = '';
  loadingTrack.classList.remove('is-indeterminate');
}
function advanceNvidiaSplash() {
  nvidiaAdvanceTimer = null;
  if (!nvidiaSplashActive || !brandIntroDone || !worker) return;
  // Match a real click on the canvas while the menu owns the pointer.
  worker.postMessage({ type: 'mousepos', x: Math.round(client[0] / 2), y: Math.round(client[1] / 2) });
  worker.postMessage({ type: 'button', button: 0, down: true });
  setTimeout(() => worker?.postMessage({ type: 'button', button: 0, down: false }), 120);
  // Retry only while the game remains in PLAYING_LOGO; stop as soon as it advances.
  nvidiaAdvanceTimer = setTimeout(advanceNvidiaSplash, 900);
}
function setNvidiaSplash(state) {
  const active = state === 2; // PLAYING_LOGO
  if (active === nvidiaSplashActive) return;
  nvidiaSplashActive = active;
  syncNvidiaSplash();
}
const params = new URLSearchParams(location.search);
const deviceMemoryGb = Number(navigator.deviceMemory) || 4;
const defaultCacheMb = deviceMemoryGb <= 2 ? 32 : deviceMemoryGb <= 4 ? 48 : 128;
const requestedCacheMb = params.has('cache_mb') ? Number(params.get('cache_mb')) : defaultCacheMb;
const gameCacheMb = Number.isFinite(requestedCacheMb)
  ? Math.max(16, Math.min(256, requestedCacheMb))
  : defaultCacheMb;
let worker = null;
let bundledGameFiles = null;

// the exploration defaults of the native play package (target/play/play.sh): unported mission-script opcodes are
// skipped, and these functions return a constant (ADDRESS=RETURN/stack dwords popped; a leading ! replaces a port:
// 0x5efca0 turns off ped attractors, whose task tree is still being ported).
const DEFAULT_STUBS = '0x421a50=0/0,!0x5efca0=0/4';

if (params.get('inworld') === '0') $('inworld').checked = false;

function log(text, level = 'log') {
  const line = document.createElement('div');
  if (level === 'error') line.className = 'err';
  line.textContent = text;
  logEl.appendChild(line);
  while (logEl.childNodes.length > 400) logEl.removeChild(logEl.firstChild);
  logEl.scrollTop = logEl.scrollHeight;
}

const STATES = ['INITIAL', 'LOGO', 'PLAYING_LOGO', 'TITLE', 'PLAYING_INTRO', 'FRONTEND_LOADING', 'FRONTEND_LOADED',
  'FRONTEND_IDLE', 'LOADING_STARTED', 'IDLE', 'EXIT'];
window.saGame = { status: {}, logs: [], logBase: 0, snapshots: [], snapshot: () => worker?.postMessage({ type: 'snapshot' }),
  // evidence runs (tools/web/headless.mjs --teleport): the player to (x, y, z)
  teleport: (x, y, z, heading) => worker?.postMessage({ type: 'teleport', x, y, z, heading }) };

// ---------------------------------------------------------------- audio (WEB-AUDIO) ---
// The game's DirectSound mix plays through an AudioWorklet (web/audio-worklet.js). With cross-origin isolation (the
// dev server sends COOP/COEP) the worker writes a SharedArrayBuffer ring the worklet reads, and the game's play
// cursors follow the AudioContext's consumption; otherwise the worker posts chunks here and they go to the worklet's
// port. Browsers start an AudioContext only after a user gesture: the first click (the pointer-lock click) or key
// resumes it.
const RING_FRAMES = 32768; // power of two (the indices wrap at 2^32)
const audio = { ctx: null, gain: null, node: null, sab: null, mode: 'off', tapWaiters: [] };
let volume = Number(localStorage.getItem('saGameVolume') ?? '80');
let muted = localStorage.getItem('saGameMuted') === '1';

function applyVolume() {
  if (audio.gain) audio.gain.gain.value = muted ? 0 : (volume / 100) ** 2;
  $('mute').textContent = muted ? 'unmute' : 'mute';
  $('vol').value = String(volume);
}

function audioStatus() {
  const st = audio.ctx ? audio.ctx.state : 'off';
  const running = st === 'running';
  if (audio.sab) Atomics.store(new Int32Array(audio.sab, 0, 8), 2, running ? 1 : 0);
  else worker?.postMessage({ type: 'audioState', running });
  const shown = st === 'running' ? 'running' : st === 'off' ? 'off' : 'suspended (click the picture)';
  const d = audioDelay();
  $('audio').textContent = `audio: ${shown}${audio.ctx ? ` (${audio.mode}${running && d ? `, delay ${d.totalMs} ms` : ''})` : ''}`;
  $('audio').className = running ? 'on' : 'off';
  window.saGame.audio = { state: st, mode: audio.mode, ...d };
}

// end-to-end delay of a sound the game starts now: the frames queued in the ring (mixed, not yet played) plus the
// context's own latency (baseLatency: the worklet quantum / graph; outputLatency: the device)
function audioDelay() {
  if (!audio.ctx || !audio.sab) return null;
  const h = new Int32Array(audio.sab, 0, 8);
  const ringMs = (((Atomics.load(h, 0) - Atomics.load(h, 1)) | 0) / 44.1);
  const baseMs = (audio.ctx.baseLatency ?? 0) * 1000;
  const outMs = (audio.ctx.outputLatency ?? 0) * 1000;
  return { ringMs: Math.round(ringMs), targetMs: Math.round(Atomics.load(h, 4) / 44.1), baseMs: Math.round(baseMs),
    outputMs: Math.round(outMs), totalMs: Math.round(ringMs + baseMs + outMs), underruns: Atomics.load(h, 3) };
}
setInterval(() => { if (audio.ctx) audioStatus(); }, 1000);

// called at start: the context starts suspended unless the browser allows autoplay
async function initAudio() {
  try {
    audio.ctx = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' });
  } catch (e) {
    log(`audio: no AudioContext (${e})`, 'error');
    return null;
  }
  audio.ctx.onstatechange = audioStatus;
  try {
    await audio.ctx.audioWorklet.addModule(appAssetUrl('audio-worklet.js?v=9e5953924d462e9c'));
  } catch (e) {
    log(`audio: the worklet did not load (${e})`, 'error');
    audio.ctx = null;
    return null;
  }
  let opts = {};
  if (self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') {
    audio.sab = new SharedArrayBuffer(32 + RING_FRAMES * 4);
    opts = { sab: audio.sab };
    audio.mode = 'shared ring';
  } else {
    audio.mode = 'postMessage';
  }
  audio.node = new AudioWorkletNode(audio.ctx, 'sa-game-audio', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: opts });
  audio.gain = audio.ctx.createGain();
  audio.node.connect(audio.gain).connect(audio.ctx.destination);
  applyVolume();
  audioStatus();
  return audio.sab ? { sab: audio.sab } : { port: true };
}

let audioInitPending = false;
let pendingAudioConfig = null;
async function activateAudio(event) {
  // Only a real browser gesture unlocks Web Audio. Ignore synthetic clicks and
  // automatic startup input so the browser does not reject resume() calls.
  if (!event?.isTrusted) return;
  if (audio.ctx) {
    if (audio.ctx.state !== 'running') audio.ctx.resume().then(audioStatus, () => {});
    return;
  }
  if (audioInitPending) return;
  audioInitPending = true;
  try {
    const audioConfig = await initAudio();
    if (!audioConfig) return;
    if (worker) worker.postMessage({ type: 'audioInit', audio: audioConfig });
    else pendingAudioConfig = audioConfig;
  } finally {
    audioInitPending = false;
  }
}
window.addEventListener('pointerdown', activateAudio, true);
window.addEventListener('keydown', activateAudio, true);
$('mute').onclick = () => {
  muted = !muted;
  localStorage.setItem('saGameMuted', muted ? '1' : '0');
  applyVolume();
};
$('vol').oninput = () => {
  volume = Number($('vol').value);
  localStorage.setItem('saGameVolume', String(volume));
  applyVolume();
};
applyVolume();

// ---------------------------------------------------------------- the loader (RENDER-2 R2a) ---
// A served folder is fetched by web/loader.js (asynchronous ranged requests, the browser's persistent cache); the
// game's worker talks to it over a MessageChannel. Its cache status goes to the bar.
let loader = null;
function mib(n) {
  return n >= 10 * 1048576 ? `${Math.round(n / 1048576)} MiB` : `${(n / 1048576).toFixed(1)} MiB`;
}
// With cross-origin isolation (a secure context: localhost or https, and the COOP/COEP headers serve.py sends) the
// game's synchronous reads ask the loader through shared memory (SYNC_MAX bytes at a time) and wait with Atomics, so
// they are served from the persistent cache too; without it they fall back to a synchronous request.
const SYNC_MAX = 4 << 20;
let ioSab = null;
function startLoader(files) {
  loader = new Worker(appAssetUrl('loader.js?v=9e5953924d462e9c'));
  ioSab = self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined' ? new SharedArrayBuffer(16 + SYNC_MAX) : null;
  const ch = new MessageChannel();
  loader.onmessage = (ev) => {
    const m = ev.data;
    if (m.type !== 'cache') return;
    window.saGame.cache = m;
    const pct = m.total ? ((100 * m.cached) / m.total).toFixed(1) : '0';
    $('cache').hidden = false;
    $('cachestatus').textContent = `cache (${m.store}): ${mib(m.cached)} of ${mib(m.total)} (${pct}%) on this device, ` +
      `${mib(m.net)} downloaded this session${m.flight ? `, ${m.flight} requests in flight` : ''}` +
      `${m.storeError ? `; not kept: ${m.storeError}` : ''}`;
    $('download').textContent = m.downloadAll ? 'Stop downloading' : m.cached >= m.total ? 'All files cached' : 'Download everything (offline cache)';
    $('download').disabled = !m.downloadAll && m.cached >= m.total;
    downloading = m.downloadAll;
  };
  loader.onerror = (e) => log(`loader error: ${e.message}`, 'error');
  loader.postMessage({ type: 'init', files: files.map(({ path, size, mtime, revision, url, parts }) => ({ path, size, mtime, revision, url, parts })), port: ch.port1, sab: ioSab }, [ch.port1]);
  if (params.get('download') === '1') loader.postMessage({ type: 'downloadAll', on: true });
  return ch.port2;
}
let downloading = false;
$('download').onclick = () => loader?.postMessage({ type: 'downloadAll', on: !downloading });

async function start(files) {
  if (worker) return;

  // The game canvas occupies the entire viewport from the moment Start is pressed.
  // Request true browser fullscreen from this click when enabled; full-window CSS remains the fallback.
  setFull(true);
  if ($('fullscreen-on-start').checked && !document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch((e) => log(`Browser fullscreen unavailable; using full window: ${e}`));
  }

  $('start-screen').hidden = true;
  document.body.classList.remove('start-screen-active');
  document.body.classList.add('game-started');
  loadingOverlay.dataset.mode = 'startup';
  loadingOverlay.hidden = false;
  loadingTitle.textContent = 'Preparing Grand Theft Auto: San Andreas';
  loadingSubtitle.textContent = 'Loading the game files needed to start.';
  loadingTrack.classList.remove('is-indeterminate');
  loadingFill.style.width = '0%';
  loadingPercent.textContent = '0%';
  loadingDetail.textContent = '';
  const loaderPort = files.some((f) => f.url) ? startLoader(files) : null;
  worker = new Worker(appAssetUrl('worker.js?v=9e5953924d462e9c-controls1'), { type: 'module' });
  // evidence runs (?audiotap=1): the PCM produced since the last call, as base64 little-endian 16-bit stereo
  window.saGame.audioTap = () => new Promise((res) => {
    audio.tapWaiters.push(res);
    worker.postMessage({ type: 'audioTap' });
  });
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'pcm') {
      audio.node?.port.postMessage(m.pcm, [m.pcm.buffer]);
    } else if (m.type === 'audioTap') {
      const bytes = new Uint8Array(m.pcm.buffer);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      audio.tapWaiters.shift()?.({ pcm: btoa(bin), underruns: m.underruns, state: m.state, ctx: audio.ctx?.state ?? 'off' });
    } else if (m.type === 'logs') {
      for (const l of m.lines) {
        log(l.text, l.level);
        window.saGame.logs.push(l.text);
      }
      const extra = window.saGame.logs.length - 4000;
      if (extra > 0) {
        window.saGame.logs.splice(0, extra);
        window.saGame.logBase += extra;
      }
    } else if (m.type === 'panic') {
      log(m.message, 'error');
      window.saGame.logs.push(m.message);
      window.saGame.panic = m.message;
      statusEl.textContent = m.message.split('\n')[0];
      statusEl.className = 'err';
    } else if (m.type === 'snapshot') {
      const bytes = new Uint8Array(m.png);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const b64 = btoa(bin);
      window.saGame.snapshots.push({ state: m.state, iterations: m.iterations, png: b64 });
    } else if (m.type === 'progress') {
      window.saGame.progress = m;
      if (m.preload) updateStartupProgress(m.preload);
      if (m.pending && m.initialLoad) showAssetLoading(m.asset, m.mib);
      statusEl.textContent = m.preload ? `fetching the start-up files... ${m.preload}` :
        m.pending ? `loading ${m.asset || 'game assets'}… ${m.mib} MiB read` : `loading... ${m.mib} MiB read`;
    } else if (m.type === 'status') {
      window.saGame.status = m;
      if (m.state === 7 || m.state === 9) hideAssetLoading();
      if ((m.phase && m.phase !== 'prefetch') || m.state === 2) beginBrandIntro();
      setNvidiaSplash(m.state);
      if (m.client && (m.client[0] !== client[0] || m.client[1] !== client[1])) {
        client = m.client;
        document.documentElement.style.setProperty('--aspect', String(client[0] / client[1]));
      }
      const st = STATES[m.state] ?? m.state;
      const memory = m.memory;
      const memoryText = memory
        ? ` · WASM ${memory.wasmMiB ?? '—'} MiB · game heap ${memory.gameHeapMiB ?? '—'} MiB · caches ${(memory.blockCacheMiB + memory.physicalCacheMiB).toFixed(1)} MiB`
        : '';
      statusEl.textContent = m.error ? `error: ${m.error}` : m.done ? m.done :
        `${m.phase ?? ''} gGameState ${st}, ${m.iterations} iterations${m.blocked ? ` (${m.blocked} blocked)` : ''}, ${m.presents} in-game frames, ${m.mib} MiB read` +
        (m.io?.waits ? `, ${m.io.waits} reads waited for the network (${m.io.waitMs} ms)` : '') + memoryText;
      statusEl.className = m.error ? 'err' : '';
      $('ministatus').textContent = m.error ? `error: ${m.error}` : m.blocked ? `${m.blocked} blocked` : '';
      // the SA:MP UI's cursor (dialogs, scoreboard, class-selection panel) takes the pointer like the menus
      const wasMenu = inMenu;
      inMenu = m.inMenu ?? (m.state !== 9 || !!m.uiCursor || !!m.menuActive);
      // back in game from a menu or the SA:MP UI (Resume / Esc / Enter / a click: a recent user gesture, which the
      // browser needs for the pointer lock): capture the pointer again, so the game has it at once
      if (wasMenu && !inMenu && m.state === 9 && document.pointerLockElement !== canvas && document.hasFocus()) {
        canvas.requestPointerLock?.()?.catch?.(() => {});
      }
      if ((m.uiCursor || m.menuActive) && document.pointerLockElement === canvas) { selfRelease = true; document.exitPointerLock?.(); }
      canvas.classList.toggle('menu', inMenu && document.pointerLockElement !== canvas);
      $('blocked').textContent = m.blocked ? `blocked iterations: ${m.blocked}, last: ${m.lastBlocked} (not ported yet)` : '';
    }
  };
  worker.onerror = (e) => log(`worker error: ${e.message}`, 'error');
  const env = {};
  env.SA_GAME_SCRIPT_SKIP = '1';
  const stub = params.get('stub');
  if (stub !== 'none') env.SA_GAME_STUB = stub ?? DEFAULT_STUBS;
  for (const [k, v] of params) if (k.startsWith('SA_')) env[k] = v;
  if (params.get('auto') === '1') env.SA_WEB_AUTO_INPUT = '1';
  // ?mods=a,b: the WebAssembly mods mods/a/, mods/b/ of the server (tools/web/serve.sh --mods DIR; build with
  // FEATURES=mods; docs/mods/getting-started.md)
  if (params.get('mods')) env.SA_MODS = params.get('mods');
  // the UDP proxy the mods' sockets go through (?proxy=ws://..., sa-udp-proxy; default ws://127.0.0.1:7781)
  if (params.get('mods') && params.get('proxy')) env.SA_MODS_PROXY = params.get('proxy');
  const off = canvas.transferControlToOffscreen();
  const transfer = loaderPort ? [off, loaderPort] : [off];
  worker.postMessage({ type: 'start', canvas: off, files, loaderPort, ioSab, ioStacks: params.get('io_stacks') === '1', cacheMb: gameCacheMb, env, audio: null, audioTap: params.get('audiotap') === '1', startInWorld: $('inworld').checked, backend: params.get('backend') ?? '', display: displaySize() }, transfer);
  if (pendingAudioConfig) {
    worker.postMessage({ type: 'audioInit', audio: pendingAudioConfig });
    pendingAudioConfig = null;
  }
  canvas.focus();
}

// the game's files: the engine carries the exe's data itself, so gta_sa.exe is neither read nor copied
function gameFiles(list) {
  return list.filter((f) => f.path.toLowerCase() !== 'gta_sa.exe');
}

// a folder picked in the page: paths relative to the chosen folder
$('pick').addEventListener('change', (e) => {
  const list = gameFiles([...e.target.files].map((f) => ({
    path: f.webkitRelativePath.split('/').slice(1).join('/'),
    size: f.size,
    file: f,
  })));
  if (!list.some((f) => f.path.toLowerCase() === 'models/gta3.img')) {
    log('that folder has no models/gta3.img (choose the GTA San Andreas folder itself)', 'error');
    return;
  }
  start(list);
});

// Bundled game data is stored under game/. Split physical files are exposed to the engine as one
// logical file with its original path and size; every piece remains an ordinary static file.
function bundledFiles(index, useCdn = false) {
  const encode = (p) => p.split('/').map(encodeURIComponent).join('/');
  const fileUrl = (path) => useCdn ? gameAssetUrl('game/' + path) : 'game/' + encode(path);
  return gameFiles(index.map((f) => ({
    path: f.path, size: f.size, mtime: f.mtime, revision: f.sha256 ?? '',
    url: fileUrl(f.path),
    ...(Array.isArray(f.parts) ? { parts: f.parts.map((p) => ({ ...p, url: fileUrl(p.path) })) } : {}),
  })));
}
async function loadBundledGame() {
  // Prefer a site-local bundle for local development, then its generated dev manifest,
  // and finally the dedicated CDN that serves the committed repository game/ directory.
  const localDevelopment = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
  const candidates = localDevelopment ? [
    { label: 'site bundle', url: appAssetUrl('game/game-index.json'), cdn: false },
    { label: 'development manifest', url: new URL('/game-index.json', APP_BASE_URL.origin).href, cdn: false },
    { label: 'bundled asset CDN', url: gameAssetUrl('game/game-index.json'), cdn: true },
  ] : [
    { label: 'bundled asset CDN', url: gameAssetUrl('game/game-index.json'), cdn: true },
    { label: 'site bundle', url: appAssetUrl('game/game-index.json'), cdn: false },
  ];
  let response = null;
  let manifestLabel = '';
  let useCdn = false;
  const failures = [];
  for (const candidate of candidates) {
    try {
      const r = await fetch(candidate.url, { cache: 'no-store' });
      if (r.ok) {
        response = r;
        manifestLabel = candidate.label;
        useCdn = candidate.cdn;
        break;
      }
      failures.push(`${candidate.label}: HTTP ${r.status}`);
    } catch (e) {
      failures.push(`${candidate.label}: ${e}`);
    }
  }
  if (!response) {
    log(`bundled game manifest unavailable: ${failures.join('; ')}`, 'error');
    return false;
  }
  const index = await response.json();
  if (!Array.isArray(index) || !index.length) throw new Error(`${manifestLabel} is empty or invalid`);
  const list = bundledFiles(index, useCdn);
  if (!list.some((f) => f.path.toLowerCase() === 'models/gta3.img')) {
    throw new Error(`${manifestLabel} does not contain models/gta3.img`);
  }
  bundledGameFiles = list;
  $('start-status').textContent = `Game data ready · ${list.length} files available`;
  $('start-game').disabled = false;
  $('start-game').textContent = 'Start Game';
  if (params.get('autostart') === '1') await start(list);
  return true;
}
$('start-game').addEventListener('click', () => {
  if (bundledGameFiles && !worker) start(bundledGameFiles);
});
loadBundledGame().then((found) => {
  if (!found) {
    $('start-status').textContent = 'Bundled game data could not be reached. Check the game CDN or choose your GTA San Andreas folder.';
    $('start-game').disabled = true;
    $('start-game').textContent = 'Choose Game Folder';
  }
}).catch((e) => {
  log(`bundled game could not be loaded: ${e}`, 'error');
  $('start-status').textContent = 'Game data could not be checked. Choose a local game folder or inspect the log.';
  $('start-game').disabled = true;
  $('start-game').textContent = 'Choose Game Folder';
});

// ---------------------------------------------------------------- input ---
// keyboard: physical key codes (layout-independent, as DirectInput / the scan codes see them)
const PASS = new Set(['F5', 'F11', 'F12']);
// The requested browser layout is Space = jump and Shift = sprint. Translate physical keys
// to the engine's existing bindings, keeping key-down/up paired and both Shift keys supported.
const keyAliases = new Map([
  ['Space', 'ShiftLeft'],
  ['ShiftLeft', 'Space'],
  ['ShiftRight', 'Space'],
]);
const physicalKeysDown = new Map();
const gameKeyCounts = new Map();
function onKey(down) {
  return (e) => {
    if (!worker || PASS.has(e.code)) return;
    e.preventDefault();
    if (down) {
      let gameCode = physicalKeysDown.get(e.code);
      if (!gameCode) {
        gameCode = keyAliases.get(e.code) || e.code;
        physicalKeysDown.set(e.code, gameCode);
        const count = gameKeyCounts.get(gameCode) || 0;
        gameKeyCounts.set(gameCode, count + 1);
        if (count === 0) {
          worker.postMessage({ type: 'key', code: gameCode, down: true, repeat: false, text: e.key.length === 1 ? e.key : '' });
        } else if (e.repeat) {
          worker.postMessage({ type: 'key', code: gameCode, down: true, repeat: true, text: '' });
        }
      } else if (e.repeat) {
        worker.postMessage({ type: 'key', code: gameCode, down: true, repeat: true, text: '' });
      }
      return;
    }
    const gameCode = physicalKeysDown.get(e.code);
    if (!gameCode) return;
    physicalKeysDown.delete(e.code);
    const count = gameKeyCounts.get(gameCode) || 0;
    if (count <= 1) {
      gameKeyCounts.delete(gameCode);
      worker.postMessage({ type: 'key', code: gameCode, down: false, repeat: false, text: '' });
    } else {
      gameKeyCounts.set(gameCode, count - 1);
    }
  };
}
window.addEventListener('keydown', onKey(true));
window.addEventListener('keyup', onKey(false));
window.addEventListener('blur', () => {
  physicalKeysDown.clear();
  gameKeyCounts.clear();
  worker?.postMessage({ type: 'blur' });
});

// the game's client size (its video mode; the worker's status reports it): the canvas keeps its aspect
let client = [800, 600];
// the display the game's mods see (e.g. the resolution mod): the viewport in device pixels.
 // The game enters full-window mode on Start, even when browser fullscreen is unavailable.
function displaySize() {
  const full = document.body.classList.contains('full') || !!document.fullscreenElement;
  const [w, h] = full ? [window.innerWidth, window.innerHeight] : [800, 600];
  const dpr = window.devicePixelRatio || 1;
  return [Math.round(w * dpr), Math.round(h * dpr)];
}
let displayTimer = null;
function displayChanged() {
  clearTimeout(displayTimer);
  displayTimer = setTimeout(() => {
    const [w, h] = displaySize();
    worker?.postMessage({ type: 'display', w, h });
  }, 250);
}
window.addEventListener('resize', displayChanged);

// The game fills the viewport by default; the corner button can restore the normal page layout.
let inMenu = true;
// the page released the pointer lock itself (the SA:MP UI shows its cursor), not the user's Esc
let selfRelease = false;
function setFull(on) {
  document.body.classList.toggle('full', on);
  displayChanged();
  $('unfull').textContent = document.fullscreenElement ? 'Exit fullscreen' : on ? 'Exit full window' : 'Full window';
  canvas.focus();
}
$('unfull').onclick = () => {
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().then(() => setFull(false)).catch((e) => {
      log(`Leaving browser fullscreen: ${e}`, 'error');
      setFull(false);
    });
  } else {
    setFull(!document.body.classList.contains('full'));
  }
};
document.addEventListener('fullscreenchange', () => {
  // in fullscreen Chromium lets the page keep Esc (Keyboard Lock API): it then reaches the game like any key
  if (document.fullscreenElement) navigator.keyboard?.lock?.(['Escape']).catch(() => {});
  else navigator.keyboard?.unlock?.();
  $('unfull').textContent = document.fullscreenElement ? 'Exit fullscreen' : document.body.classList.contains('full') ? 'Exit full window' : 'Full window';
  displayChanged();
  canvas.focus();
});
if (params.get('full') === '1') setFull(true);

// the pointer position in the game's client pixels (the canvas is scaled by CSS)
function gamePos(e) {
  const r = canvas.getBoundingClientRect();
  return [Math.round((e.clientX - r.left) * client[0] / r.width), Math.round((e.clientY - r.top) * client[1] / r.height)];
}

// Coalesce high-frequency mouse events before crossing the page/worker boundary.
let mouseFlushScheduled = false;
let pendingMenuMouse = null;
let pendingMouseDx = 0;
let pendingMouseDy = 0;
function scheduleMouseFlush() {
  if (mouseFlushScheduled) return;
  mouseFlushScheduled = true;
  requestAnimationFrame(() => {
    mouseFlushScheduled = false;
    if (!worker) {
      pendingMenuMouse = null;
      pendingMouseDx = pendingMouseDy = 0;
      return;
    }
    if (document.pointerLockElement === canvas) {
      const dx = pendingMouseDx;
      const dy = pendingMouseDy;
      pendingMouseDx = pendingMouseDy = 0;
      if (dx || dy) worker.postMessage({ type: 'mouse', dx, dy });
    } else if (inMenu && pendingMenuMouse) {
      const [x, y] = pendingMenuMouse;
      pendingMenuMouse = null;
      worker.postMessage({ type: 'mousepos', x, y });
    } else {
      pendingMenuMouse = null;
      pendingMouseDx = pendingMouseDy = 0;
    }
  });
}
canvas.addEventListener('mousemove', (e) => {
  if (worker && inMenu && document.pointerLockElement !== canvas) {
    pendingMenuMouse = gamePos(e);
    scheduleMouseFlush();
  }
});

// mouse: in the world a click locks the pointer (DirectInput exclusive mode: relative motion). That click is not a game button
// press (natively sa-game captures the pointer itself, no click reaches the game for it): otherwise capturing the mouse
// in the world would also punch. Buttons reach the game only while the pointer is locked.
canvas.addEventListener('mousedown', (e) => {
  if (!worker) return;
  if (document.pointerLockElement !== canvas) {
    if (inMenu) {
      const [x, y] = gamePos(e);
      pendingMenuMouse = null;
      worker.postMessage({ type: 'mousepos', x, y });
      worker.postMessage({ type: 'button', button: e.button, down: true });
      return;
    }
    canvas.requestPointerLock?.();
    return;
  }
  worker.postMessage({ type: 'button', button: e.button, down: true });
});
// the capture indicator (pointer lock comes and goes with clicks, Esc and focus changes)
// Esc while the pointer is locked never reaches the page: the browser uses it to release the lock. When the lock goes
// away in game (not released by the page, the page still focused), that was the user's Esc: pass it to the game, which
// opens the pause menu as the original does on Esc.
let lockWasOn = false;
document.addEventListener('pointerlockchange', () => {
  const on = document.pointerLockElement === canvas;
  pendingMenuMouse = null;
  pendingMouseDx = pendingMouseDy = 0;
  if (lockWasOn && !on && !selfRelease && !inMenu && worker && document.hasFocus()) {
    worker.postMessage({ type: 'key', code: 'Escape', down: true, repeat: false, text: '' });
    setTimeout(() => worker?.postMessage({ type: 'key', code: 'Escape', down: false, repeat: false, text: '' }), 80);
  }
  lockWasOn = on;
  selfRelease = false;
  $('mouse').textContent = `mouse captured: ${on ? 'yes' : 'no'}`;
  $('mouse').className = on ? 'on' : 'off';
  window.saGame.mouseCaptured = on;
});
document.addEventListener('pointerlockerror', () => {
  $('mouse').textContent = 'mouse captured: no (the browser refused the pointer lock; click the picture again)';
});
document.addEventListener('mousemove', (e) => {
  if (worker && document.pointerLockElement === canvas) {
    pendingMouseDx += e.movementX;
    pendingMouseDy += e.movementY;
    window.saGame.mouseX = (window.saGame.mouseX ?? 0) + e.movementX;
    scheduleMouseFlush();
  }
});
window.addEventListener('mouseup', (e) => worker?.postMessage({ type: 'button', button: e.button, down: false }));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  worker?.postMessage({ type: 'wheel', lines: -Math.sign(e.deltaY) });
}, { passive: false });
