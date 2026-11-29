// The page (WEB-1): picks the game folder, starts the worker that runs the game, forwards keyboard and mouse input.
// URL query: ?inworld=0 (play the intro), ?backend=gl|webgpu, ?auto=1 (scripted Enter / SA_GAME_WALK, for unattended runs), any SA_* name
// (SA_GAME_STUB, SA_GAME_WALK, SA_GAME_SCRIPT_SKIP, ...) is passed to the game as a development variable.
// SA:MP is a mod: ?mods=samp[&proxy=ws://127.0.0.1:7781] (build with FEATURES=mods; docs/samp/README.md).
// ?mods=NAME,...: load these WebAssembly mods from the server's mods/ (build with FEATURES=mods).
// ?cache_mb=N: the game worker's in-memory block cache (default 256 MiB); the persistent cache (web/loader.js) is
// separate. ?io_stacks=1 logs the wasm stack of each read that waited in the world. ?download=1 starts the background download of the whole folder into the persistent cache.
// ?audiotap=1 keeps a copy of the audio output for evidence runs (window.saGame.audioTap(), tools/web/headless.mjs --audio).
// &stub=ADDR=RET/N,... replaces the default exploration stubs (the play package's, DEFAULT_STUBS); &stub=none drops them.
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
nvidiaSplash.src = 'data:image/jpeg;base64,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';
const nvidiaSplashStyle = document.createElement('style');
nvidiaSplashStyle.textContent = `
  #stage { position: relative; }
  #nvidiaSplash {
    position: absolute; inset: 0; z-index: 1;
    display: block; width: 100%; height: 100%;
    object-fit: cover; pointer-events: none; user-select: none;
  }
  #nvidiaSplash[hidden] { display: none; }
  #nvidiaSplash.active { animation: saNvidiaSplashFade 3s ease-in-out infinite; }
  @keyframes saNvidiaSplashFade {
    0%, 100% { opacity: 0; }
    16%, 72% { opacity: 1; }
  }
`;
document.head.append(nvidiaSplashStyle);
$('stage').append(nvidiaSplash);

let nvidiaSplashActive = false;
let nvidiaAdvanceTimer = null;
function advanceNvidiaSplash() {
  nvidiaAdvanceTimer = null;
  if (!nvidiaSplashActive || !worker) return;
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
  nvidiaSplash.hidden = !active;
  nvidiaSplash.classList.toggle('active', active);
  if (nvidiaAdvanceTimer !== null) {
    clearTimeout(nvidiaAdvanceTimer);
    nvidiaAdvanceTimer = null;
  }
  if (active) nvidiaAdvanceTimer = setTimeout(advanceNvidiaSplash, 2600);
}
const params = new URLSearchParams(location.search);
let worker = null;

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
    await audio.ctx.audioWorklet.addModule('audio-worklet.js');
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

function resumeAudio() {
  if (audio.ctx && audio.ctx.state !== 'running') audio.ctx.resume().then(audioStatus, () => {});
}
window.addEventListener('pointerdown', resumeAudio, true);
window.addEventListener('keydown', resumeAudio, true);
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
  loader = new Worker('loader.js');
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
  const loaderPort = files.some((f) => f.url) ? startLoader(files) : null;
  worker = new Worker('worker.js', { type: 'module' });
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
      statusEl.textContent = m.preload ? `fetching the start-up files... ${m.preload}` : `loading... ${m.mib} MiB read`;
    } else if (m.type === 'status') {
      window.saGame.status = m;
      setNvidiaSplash(m.state);
      if (m.client && (m.client[0] !== client[0] || m.client[1] !== client[1])) {
        client = m.client;
        document.documentElement.style.setProperty('--aspect', String(client[0] / client[1]));
      }
      const st = STATES[m.state] ?? m.state;
      statusEl.textContent = m.error ? `error: ${m.error}` : m.done ? m.done :
        `${m.phase ?? ''} gGameState ${st}, ${m.iterations} iterations${m.blocked ? ` (${m.blocked} blocked)` : ''}, ${m.presents} in-game frames, ${m.mib} MiB read` +
        (m.io?.waits ? `, ${m.io.waits} reads waited for the network (${m.io.waitMs} ms)` : '');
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
  const audioOut = await initAudio();
  const off = canvas.transferControlToOffscreen();
  const transfer = loaderPort ? [off, loaderPort] : [off];
  worker.postMessage({ type: 'start', canvas: off, files, loaderPort, ioSab, ioStacks: params.get('io_stacks') === '1', cacheMb: Number(params.get('cache_mb') || 0), env, audio: audioOut, audioTap: params.get('audiotap') === '1', startInWorld: $('inworld').checked, backend: params.get('backend') ?? '', display: displaySize() }, transfer);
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
function bundledFiles(index) {
  const encode = (p) => p.split('/').map(encodeURIComponent).join('/');
  return gameFiles(index.map((f) => ({
    path: f.path, size: f.size, mtime: f.mtime, revision: f.sha256 ?? '',
    url: 'game/' + encode(f.path),
    ...(Array.isArray(f.parts) ? { parts: f.parts.map((p) => ({ ...p, url: 'game/' + encode(p.path) })) } : {}),
  })));
}
async function loadBundledGame() {
  // Root static imports put the manifest in game/game-index.json. The local
  // development server (--game DIR) generates it at /game-index.json instead.
  let response = null;
  let manifestPath = '';
  for (const path of ['game/game-index.json', '/game-index.json']) {
    try {
      const r = await fetch(path, { cache: 'no-store' });
      if (r.ok) {
        response = r;
        manifestPath = path;
        break;
      }
    } catch (e) {
      log(`could not check ${path}: ${e}`);
    }
  }
  if (!response) return false;
  const index = await response.json();
  if (!Array.isArray(index) || !index.length) throw new Error(`${manifestPath} is empty or invalid`);
  const list = bundledFiles(index);
  if (!list.some((f) => f.path.toLowerCase() === 'models/gta3.img')) {
    throw new Error(`the game files listed by ${manifestPath} do not contain models/gta3.img`);
  }
  $('picklabel').hidden = true;
  statusEl.textContent = `bundled game found (${list.length} files); loading...`;
  await start(list);
  return true;
}
loadBundledGame().then((found) => {
  if (!found) statusEl.textContent = 'no bundled game found (choose a GTA San Andreas folder)';
}).catch((e) => {
  log(`bundled game could not be loaded: ${e}`, 'error');
  statusEl.textContent = 'bundled game failed to load (choose a folder or check the log)';
});

// ---------------------------------------------------------------- input ---
// keyboard: physical key codes (layout-independent, as DirectInput / the scan codes see them)
const PASS = new Set(['F5', 'F11', 'F12']);
function onKey(down) {
  return (e) => {
    if (!worker || PASS.has(e.code)) return;
    e.preventDefault();
    worker.postMessage({ type: 'key', code: e.code, down, repeat: e.repeat, text: down && e.key.length === 1 ? e.key : '' });
  };
}
window.addEventListener('keydown', onKey(true));
window.addEventListener('keyup', onKey(false));
window.addEventListener('blur', () => worker?.postMessage({ type: 'blur' }));

// the game's client size (its video mode; the worker's status reports it): the canvas keeps its aspect
let client = [800, 600];
// the display the game's mods see (e.g. the resolution mod): the space the canvas can take on the page in device
// pixels: the viewport in full window / fullscreen, else the canvas's 800 x 600 CSS box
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

// full window (?full=1) and fullscreen: CSS scales the canvas to the page, at the game's aspect (letterboxed)
let inMenu = true;
// the page released the pointer lock itself (the SA:MP UI shows its cursor), not the user's Esc
let selfRelease = false;
function setFull(on) {
  document.body.classList.toggle('full', on);
  displayChanged();
  $('unfull').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Exit full window';
  canvas.focus();
}
$('fullwin').onclick = () => setFull(true);
$('unfull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : setFull(false));
$('fullscreen').onclick = () => $('stage').requestFullscreen?.().then(() => setFull(false)).catch((e) => log(`fullscreen: ${e}`, 'error'));
document.addEventListener('fullscreenchange', () => {
  // in fullscreen Chromium lets the page keep Esc (Keyboard Lock API): it then reaches the game like any key
  if (document.fullscreenElement) navigator.keyboard?.lock?.(['Escape']).catch(() => {});
  else navigator.keyboard?.unlock?.();
  $('unfull').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Exit full window';
  displayChanged();
  canvas.focus();
});
if (params.get('full') === '1') setFull(true);

// the pointer position in the game's client pixels (the canvas is scaled by CSS)
function gamePos(e) {
  const r = canvas.getBoundingClientRect();
  return [Math.round((e.clientX - r.left) * client[0] / r.width), Math.round((e.clientY - r.top) * client[1] / r.height)];
}

// menus (gGameState other than IDLE): no pointer lock; the absolute position goes to the game as WM_MOUSEMOVE (the
// menu draws its own cursor there, the OS cursor is hidden over the picture) and clicks are menu clicks.
canvas.addEventListener('mousemove', (e) => {
  if (worker && inMenu && document.pointerLockElement !== canvas) {
    const [x, y] = gamePos(e);
    worker.postMessage({ type: 'mousepos', x, y });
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
    worker.postMessage({ type: 'mouse', dx: e.movementX, dy: e.movementY });
    window.saGame.mouseX = (window.saGame.mouseX ?? 0) + e.movementX;
  }
});
window.addEventListener('mouseup', (e) => worker?.postMessage({ type: 'button', button: e.button, down: false }));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  worker?.postMessage({ type: 'wheel', lines: -Math.sign(e.deltaY) });
}, { passive: false });
