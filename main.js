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
nvidiaSplash.src = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABcQERQRDhcUEhQaGBcbIjklIh8fIkYyNSk5UkhXVVFIUE5bZoNvW2F8Yk5QcptzfIeLkpSSWG2grJ+OqoOPko3/2wBDARgaGiIeIkMlJUONXlBejY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY3/wAARCABaAKADASIAAhEBAxEB/8QAGwAAAQUBAQAAAAAAAAAAAAAAAAECAwQGBQf/xAAyEAACAgECBQIDCAIDAQAAAAABAgADEQQSBSExQVETcSIyYQYUM1KBkaHBI0IVQ9Hw/8QAGAEBAQEBAQAAAAAAAAAAAAAAAAECAwT/xAAaEQEBAAMBAQAAAAAAAAAAAAAAAQIDESES/9oADAMBAAIRAxEAPwDTlR4ibR4j4QI9g8Q2DxJIQI/THiHpjxJIQI/THiGweJJEzAbsENg8SK7W6ej8W6tPdpVbjuhB5Xg+ykwL+weIu0eJzRx3RE/jAe6kSzVxHT3fh2I3s0CztHiG0RFtRujR8BuwQ2jxHQgN2DxDYI6EBuyG0eI6EBO8WJDMBYRIQFiQzOTxnibaYDT6cj13HM/kHmBPruK1aV/SQG689K0/ucy48R1ob1L1qAO01I23aewJ+s59Yar4wzBj/tnmZ09JRqteAwxWuNr245uPGO/vAp6jh9empWwMGY/MCOkmzoPQ+FX9Qr05nB8f3O3RwrS0/Eyeq/drOctqiKMKqgfQQM46aCwMQdiKmS2COefB7kSjptJXqrbGACqDhBnnk/X6DnNkyIwwyg+4lHU8H0eoywr9J+z1/CRAza6u/SbmovOqpVsYKnIHk+J1+H8YTUL8JyR1Ruo9pzOIaXWcK0tldYV6H/7VBDD3/wDZxa2dCLa2IZe47QPRKrUtXchz5HiPmb4ZxE21+qvKxOVieR5mgqtW6tXQ5BECSESEBYRIQCIYmYZgLDMTMWUR3WiqtnY4CLkzHLcdTqXusPOwlj9B4mk4yxHDNTj8pmQpsxXb5Cf2JB1+HUHiOuCnlWObY7DxNYqKiBUACgYAHaZ/7JYarUv33AfpiaGBx7+MNuvFa+mtLhGZxliT0wvYfUmTBn2ZvY+oOo3YP8cpPquH06mz1cmu3G0uuOY8EHkR7yBdFbSoRAGA6EHb/E47pbPFiK8tWwxYxyM4zzHvL3D2LaUEkk5PWVW0+s2la0rQHrg8z+st6Kp6NMEsxuyehzOWnC459W3wXqroVYAqeRB7zF8S0v8Ax+u+AZrbmAfHcTaXNyma+0eDVWe4aezjDl6a37lxBGBzWev1UzU8MtNeos05PL5lmQu/CpPfZ/Zmj0jn7/Qe5rGf2EitBmJmNzDM0HZhmNzDMAzCAEdiRDYuYuIYhVPXV+tRbUf915TDjNTujcuqkT0C5CyZX5hMvxjQlbfvlChhnLqRn+JAfZfWrptc1Nhwl4wD23DpNLrBqDYrU7tqKTgNjcTyA/uZvanFdGNhVLKyNrNy2k9vr/AEucP461YWjiAKt0W0jkw/+7wOu1V6V0mt2d1G1wzdc9/cST03XU0gFzWqMGJPU8sZ/mNTUK6hlYMD3Bj/AFRNfKIKU1AWjO9XDH1CzZBXJ/npFBvXTuuG3tYwBJztUnkf2kptA7yG3UKBzOI4IlstFKrcp3jILecd/wBZxOKVvq3IUH06gSzAZ5+Jb1Ova1jVpVLue47Rn+Ph1BLWf53AZg2RnxiLRwhSbra6x3womg4evrcSZl+VBgShuc2Ne4/zW/IoGMA953uF6T7tpwW+duZkirsMwhKhIQhAf3iiJkQBEinQiZhkQCVdTpi2XrHM9V8y1kQzAy1/Dyt/raMiu0HJrb5TI7daGPp8R0wDYwAw+H9D258yfpNNfpqrx8QwfI6yhfoLguFK3J+VxA4+mVDrzXo7bKqa0JZ1bdux3x9Zbv1Gu0iA2WI4LbeQ6GR2aGtGydNbUfNbcpFZUj4D33nHQMucSDoWLrmt2pbVs/Njpyz0lOpTdrWo1NrMw+QBsKx95G2XK7tRqX29MDGIq6ZnbKaeywnvY0Cw2vRbLU01RuY8m5fCfqf7lUs7bEc+tYudijmFz9e8vVcK1NoAtYVp+VRidLS6GjSr8CgnyYFXh3DSr+vqfisPP2nUhmGZpBmJDMTdAWEaWhmAuYZjICA/dF3RkID8wzGRYDswzGxIDzgjnGFEPVB+0IQAJWOiL+0cCB0AEbCA7MTMbCApaJmJFgGTEzFhASJmDdY2B//Z';

const hummingbirdIntro = document.createElement('img');
hummingbirdIntro.id = 'hummingbirdIntro';
hummingbirdIntro.alt = 'humming[bird]';
hummingbirdIntro.draggable = false;
hummingbirdIntro.hidden = true;
hummingbirdIntro.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABDQAAABYCAYAAAAKl6dIAAAQAElEQVR4AeydCdxtY73H90ZOOEhEOJlS5iHpogxJGlxXdUUkoUED+aiPNCflJkNJN6VCAxWiFJIhcxGVRNcxZyiEDIeDczj7fn/vefd71rvetYe197P2etbev/P5/86zhmf9n//zXWvv/az/ftZ+F6r539ASaDQax6MQduDQQnLHTGCECfDmUEeLBJA/SwZ0HXGuXoi2DKD1BhSymzEBEzCBaAjw3vlNFMIOiqZTDqRvAlwQozQe6ptXbA48CI3tjDgeEzABExgcgZ1pam4A/QoftsEQ2Jpmrgigr+LDZgImYAImYAImUKu1GQ/V8oyTPB4q4WpyQqME6G7SBEzABEzABEzABEzABEzABIaOgDtkAgMm4ITGgIG7ORMwARMwARMwARMwARMwARMQAcsETKA/Ak5o9MfPR5uACZiACZiACZiACZiACQyGgFsxARMwgUkEnNCYhMMrJmACJmACJmACJmACJjAsBNwPEzABExhuAk5oDPf5de9MwARMwARMwARMwAS6JeB6JmACJmAClSLghEalTpeDNQETMAETMAETMIF4CDgSEzABEzABEyiTgBMaZdJ32yZgAiZgAiZgAqNEwH01ARMwARMwARMISMAJjYAw7coETMAETMAETCAkAfsyARMwARMwARMwgdYEnNBozcZ7TMAETMAETKBaBBytCZiACZiACZiACYwQASc0Ruhku6smYAImYAKTCXjNBEzABEzABEzABEygugSc0KjuuXPkJmACJjBoAm7PBEzABEzABEzABEzABKIh4IRGNKfCgZiACQwfAffIBEzABEzABEzABEzABEzABEygKAILNRqNU1EIu6NTkDSyHgphD3TR1mYhGsLHhlltsX0N9Gl0NroDPYqeQ0XZMzh+CN2Afoz2RktmxVbAtmNoqxd7ioMeQNeg76L/Qs8rIL5Ml7R1NCrTmv3/I0GciP4bTcsMNmMjdfX6fB3l/6Ir0X3oSVSkPYHzf6LL0bFoG1TPCG9sE/sWQzsGU6OR19cOtL012hAtNhZUjv84ZgOUt82s+qvnaHYYqy4Bx7V70OocsyzqOrlO3eVQL22lj1kueSLwuThK1+llfdWk34iXV6a/+hzJq3dx3FvQlmiZbvpHvY1R3nay6r8y2R4+X4Sy6uXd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';

const loadingOverlay = document.createElement('div');
loadingOverlay.id = 'saLoading';
loadingOverlay.hidden = true;
loadingOverlay.innerHTML = `
  <div class="sa-load-panel">
    <div class="sa-load-title">First time loading may take a while</div>
    <div class="sa-load-subtitle">Preparing the game files needed to start.</div>
    <div class="sa-load-track"><div class="sa-load-fill"></div></div>
    <div class="sa-load-percent">0%</div>
    <div class="sa-load-note">Game data is cached on this device for faster future loads.</div>
  </div>`;
const loadingFill = loadingOverlay.querySelector('.sa-load-fill');
const loadingPercent = loadingOverlay.querySelector('.sa-load-percent');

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
  loadingOverlay.hidden = true;
  hummingbirdIntro.hidden = false;
  setTimeout(() => {
    hummingbirdIntro.hidden = true;
    brandIntroDone = true;
    syncNvidiaSplash();
  }, 4000);
}
function updateStartupProgress(message) {
  const match = String(message || '').match(/(\\d+)\\s*\\/\\s*(\\d+)\\s*blocks/i);
  if (!match) return;
  const total = Number(match[2]);
  const loaded = Number(match[1]);
  const pct = total ? Math.max(0, Math.min(100, Math.floor(100 * loaded / total))) : 100;
  loadingFill.style.width = pct + '%';
  loadingPercent.textContent = pct + '%';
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
  loadingOverlay.hidden = false;
  loadingFill.style.width = '0%';
  loadingPercent.textContent = '0%';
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
      if (m.preload) updateStartupProgress(m.preload);
      statusEl.textContent = m.preload ? `fetching the start-up files... ${m.preload}` : `loading... ${m.mib} MiB read`;
    } else if (m.type === 'status') {
      window.saGame.status = m;
      if ((m.phase && m.phase !== 'prefetch') || m.state === 2) beginBrandIntro();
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
