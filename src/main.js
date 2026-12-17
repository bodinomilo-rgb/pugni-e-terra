import * as THREE from 'three';
import { Stage } from './stage.js';
import { Effects } from './fx.js';
import { analyze, BUILTIN, PHONE, character, wave } from './music.js';
import { EXERCISES, LEVELS, SPEEDS, buildPlan, planSeconds, buildPattern, segDist, punchOk, RepCounter, HoldCounter } from './logic.js';

const COL = { L: 0x2f6bff, R: 0xff5a1f, wall: 0xffd21f, ink: '#12141a', paper: '#f4f1ea' };
const CSS = { L: '#5c8bff', R: '#ff7a47', Y: '#ffd21f' };
const $ = (s) => document.querySelector(s);

// ---------- Impostazioni ----------
const opt = { blocks: 2, level: 'facile', speed: 'veloce', ex: ['squat', 'pushup', 'situp', 'plank'], view: 'mix', songs: ['g-martello', 'g-cemento', 'g-scossa'] };
try { Object.assign(opt, JSON.parse(localStorage.getItem('pugni.opt2') || '{}')); } catch {}
const saveOpt = () => { try { localStorage.setItem('pugni.opt2', JSON.stringify(opt)); } catch {} };
let history = [];
try { history = JSON.parse(localStorage.getItem('pugni.storia') || '[]'); } catch {}
const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

// ---------- Scena ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
$('#stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(80, 1, 0.05, 60);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 4, 3); scene.add(sun);
const world = new THREE.Group(); scene.add(world);          // centrato sul giocatore dopo la calibrazione
const room = new THREE.Group(); scene.add(room);            // ambiente solo per la modalità VR/anteprima
room.add(new THREE.GridHelper(24, 24, 0x59617a, 0x2c3142));
const bg = new THREE.Color(0x141720);

const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 48), new THREE.MeshBasicMaterial({ color: 0xffffff }));
ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; world.add(ring);
const stage = new Stage(scene);

function makePanel(w, h, pw, ph) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
  m.renderOrder = 10;
  return { m, c, g: c.getContext('2d'), tex, w, h };
}
const hud = makePanel(1024, 512, 2.6, 1.3); world.add(hud.m);
const face = makePanel(768, 512, 0.48, 0.32); scene.add(face.m);

function font(g, px, weight = 800) { g.font = `${weight} ${px}px "Arial Black", "Roboto", Arial, sans-serif`; }
function wrap(g, text, x, y, maxW, lh) {
  let line = '';
  for (const w of text.split(' ')) {
    if (line && g.measureText(line + ' ' + w).width > maxW) { g.fillText(line, x, y); y += lh; line = w; } else line = line ? line + ' ' + w : w;
  }
  g.fillText(line, x, y); return y;
}
function card(p) {
  const { g, w, h } = p; g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(18,20,26,.88)';
  g.beginPath(); g.roundRect(0, 0, w, h, 36); g.fill(); g.fillStyle = COL_PAPER; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
}
const COL_PAPER = COL.paper;

// ---------- Guanti ----------
const hands = {};
for (const s of ['L', 'R']) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: COL[s] });
  const fist = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 14), mat); fist.scale.set(0.9, 0.95, 1.15);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.06, 20), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
  cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.085; g.add(fist, cuff); scene.add(g);
  hands[s] = { mesh: g, pos: new THREE.Vector3(), prev: null, trail: [], vel: [0, 0, 0], on: false, input: null };
}
const grips = [0, 1].map((i) => {
  const g = renderer.xr.getControllerGrip(i);
  g.addEventListener('connected', (e) => { g.userData.side = e.data.handedness === 'left' ? 'L' : e.data.handedness === 'right' ? 'R' : null; g.userData.input = e.data; });
  g.addEventListener('disconnected', () => { g.userData.side = null; g.userData.input = null; });
  scene.add(g); return g;
});

// ---------- Bersagli e ostacoli ----------
const targetGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.07, 32); targetGeo.rotateX(Math.PI / 2);
const rimGeo = new THREE.TorusGeometry(0.105, 0.014, 10, 36);
const targetMat = { L: new THREE.MeshLambertMaterial({ color: COL.L }), R: new THREE.MeshLambertMaterial({ color: COL.R }) };
const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
const arrowShape = new THREE.Shape([[-0.045, -0.04], [0.045, -0.04], [0, 0.05]].map((p) => new THREE.Vector2(...p)));
const arrowGeo = new THREE.ShapeGeometry(arrowShape); const dotGeo = new THREE.CircleGeometry(0.035, 24);
function makeTarget(e) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(targetGeo, targetMat[e.hand]), new THREE.Mesh(rimGeo, white));
  const mark = new THREE.Mesh(e.style === 'jab' ? dotGeo : arrowGeo, white); mark.position.z = 0.037;
  if (e.style === 'hook') mark.rotation.z = e.hand === 'L' ? -Math.PI / 2 : Math.PI / 2;
  g.add(mark); return g;
}
function wallTex(sym) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = CSS.Y; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#12141a'; g.lineWidth = 20;
  for (let i = -256; i < 512; i += 64) { g.beginPath(); g.moveTo(i, 266); g.lineTo(i + 276, -10); g.stroke(); }
  g.fillStyle = '#12141a'; g.beginPath(); g.arc(128, 128, 84, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.translate(128, 128); g.rotate({ L: -Math.PI / 2, R: Math.PI / 2, D: Math.PI }[sym]);
  g.beginPath(); g.moveTo(0, -56); g.lineTo(50, 34); g.lineTo(-50, 34); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const wallMat = {}; for (const [k, s] of [['dodgeL', 'L'], ['dodgeR', 'R'], ['duck', 'D']]) wallMat[k] = new THREE.MeshBasicMaterial({ map: wallTex(s), transparent: true, opacity: 0.8, side: THREE.DoubleSide });
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const WALL_D = 0.2;
function wallBox(side, H) {
  if (side === 'duck') { const y0 = H * 0.82 + 0.1; return { x0: -0.6, x1: 0.6, y0, y1: y0 + 0.5 }; }
  const b = { x0: -0.08, x1: 0.72, y0: H * 0.62, y1: H + 0.2 };
  return side === 'dodgeL' ? b : { ...b, x0: -0.72, x1: 0.08 };
}
const bits = Array.from({ length: 160 }, () => { const m = new THREE.Mesh(boxGeo, targetMat.L); m.visible = false; m.scale.setScalar(0.03); scene.add(m); return { m, v: new THREE.Vector3(), life: 0 }; });
let bitI = 0;
const bitMat = {}; const matOf = (c) => bitMat[c] || (bitMat[c] = new THREE.MeshLambertMaterial({ color: c }));
function burst(pos, col, v, n = 12, spread = 1) {
  for (let i = 0; i < n; i++) {
    const b = bits[bitI++ % bits.length]; b.m.material = i % 4 ? matOf(col) : white; b.m.visible = true; b.m.position.copy(pos); b.life = 0.7 * Math.sqrt(spread);
    b.v.set((Math.random() - 0.5) * 3 * spread + v[0] * 0.4, (Math.random() * 2.5 - (spread > 1 ? 1 : 0)) * spread + v[1] * 0.3, (Math.random() - 0.5) * 2 * spread + v[2] * 0.5);
  }
}
const fx = new Effects(scene, burst);

// ---------- Suono (tutto generato, nessun file) ----------
let ac = null, master, musicBus, duck, ana, bins;
function audioOn() {
  if (!ac) { try { ac = new AudioContext(); } catch { return; }
    master = ac.createGain(); master.gain.value = 0.7; const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
    musicBus = ac.createGain(); duck = ac.createBiquadFilter(); duck.type = 'lowpass'; duck.frequency.value = 20000; ana = ac.createAnalyser(); ana.fftSize = 512; ana.smoothingTimeConstant = 0.6; bins = new Uint8Array(ana.frequencyBinCount); musicBus.connect(duck); duck.connect(ana); ana.connect(master);
    const n = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; audioOn.noise = n; }
  ac.resume();
}
function tone(f0, f1, dur, vol, type = 'sine', at = 0, bus = master) {
  if (!ac) return; const t = ac.currentTime + Math.max(0, at), o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, freq, at = 0, bus = master) {
  if (!ac) return; const t = ac.currentTime + Math.max(0, at), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = audioOn.noise; f.type = freq > 3000 ? 'highpass' : 'lowpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur);
}
const sfx = {
  hit: (p) => { noise(0.09, 0.5 + p * 0.3, 1400); tone(190, 60, 0.12, 0.7); }, weak: () => tone(160, 120, 0.08, 0.2, 'square'),
  crash: () => { tone(120, 45, 0.3, 0.7, 'sawtooth'); }, rep: () => { tone(520, 520, 0.09, 0.4, 'triangle'); tone(780, 780, 0.16, 0.4, 'triangle', 0.08); },
  goal: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, 0.4, 'triangle', i * 0.09)), tick: () => tone(880, 880, 0.07, 0.3, 'square'),
  gong: () => { tone(330, 325, 1, 0.45, 'triangle'); tone(497, 490, 0.8, 0.25, 'triangle'); }, 
};
const BASS = [[55, 55, 65.4, 49], [46.2, 46.2, 55, 41.2], [43.7, 51.9, 38.9, 58.3]];
// Tre brani generati: stili e ritmi diversi, con la stessa energia usata per i colpi
function genBeat(song, i, at, e) {
  const b = 60 / song.bpm, st = song.style, M = musicBus, f = BASS[st][Math.floor(i / 8) % 4], loud = e > 0.5, peak = e > 0.8;
  if (st === 0) { tone(130, 42, 0.16, 0.9, 'sine', at, M); if (loud) noise(0.04, 0.25, 7000, at + b / 2, M); if (i % 2 && loud) noise(0.12, 0.3, 2500, at, M); for (const k of peak ? [0.25, 0.5, 0.75] : [0.5]) tone(f * (k === 0.75 ? 2 : 1), f, 0.13, 0.28, 'sawtooth', at + k * b, M); }
  if (st === 1) { if (i % 4 === 0 || (i % 4 === 2 && loud)) { tone(110, 36, 0.3, 1, 'sine', at, M); tone(110, 36, 0.2, 0.7, 'sine', at + b * 0.75, M); } if (i % 2) noise(0.2, 0.5, 1800, at, M); for (const k of peak ? [0, 0.25, 0.5, 0.75] : [0, 0.5]) noise(0.03, 0.15, 8000, at + k * b, M); tone(f, f * 0.99, b * 0.8, 0.35, 'triangle', at, M); if (i % 8 === 6) tone(f * 4, f * 6, 0.25, 0.12, 'square', at, M); }
  if (st === 2) { if (i % 4 === 0) tone(150, 40, 0.14, 1, 'sine', at, M); if (i % 4 === 2) tone(150, 40, 0.14, 0.9, 'sine', at + b / 2, M); if (i % 2) noise(0.14, 0.45, 2600, at, M); for (const k of [0, 0.5]) noise(0.03, 0.18, 8000, at + k * b, M); if (loud) for (const k of [0, 0.5]) tone(f, f * 1.02, b * 0.42, 0.3, 'sawtooth', at + k * b, M); if (peak) tone(f * 8 * [1, 1.2, 1.5, 1.2][i % 4], f * 8, 0.09, 0.1, 'square', at + b * 0.25, M); }
  if (peak && i % 16 === 0) noise(0.28, 0.4, 5000, at, M);
}

// ---------- Canzoni ----------
let files = [];                                    // {id, name, kind:'file', blob, bpm, win, beats, en}
const bufs = new Map(); let src = null;
const DB = () => new Promise((ok, no) => { const r = indexedDB.open('pugni', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const dbDo = async (mode, f) => { const d = await DB(); return new Promise((ok, no) => { const t = d.transaction('songs', mode), q = f(t.objectStore('songs')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
for (const g of BUILTIN) { g.en = Array.from({ length: 256 }, (_, k) => wave(k)); }
const allSongs = () => [...BUILTIN, ...files, PHONE];
const picked = () => { const p = allSongs().filter((x) => opt.songs.includes(x.id)); return p.length ? p : [BUILTIN[0]]; };
async function addFiles(list) {
  audioOn(); let bad = [], ok = 0, kept = true;
  for (const f of list) {
    note(`Analizzo “${f.name}”…`); await new Promise((r) => setTimeout(r, 30));
    try { const b = await ac.decodeAudioData(await f.arrayBuffer()); if (b.duration < 30 || b.duration > 900) throw 0; const x = new Float32Array(b.length), C = b.numberOfChannels; for (let c = 0; c < C; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) x[i] += d[i] / C; }
      const a = analyze(x, b.sampleRate), s = { id: 'f-' + f.name + '-' + f.size, name: f.name.replace(/\.[^.]+$/, ''), kind: 'file', blob: f, ...a };
      files = files.filter((q) => q.id !== s.id).concat(s); if (!ok) opt.songs = opt.songs.filter((i) => i.startsWith('f-')); opt.songs = [...new Set([...opt.songs, s.id])]; ok++; try { await dbDo('readwrite', (t) => t.put(s)); } catch { kept = false; } } catch { bad.push(f.name); }
    drawSongs();
  }
  saveOpt(); note([ok ? (ok === 1 ? '1 canzone pronta.' : ok + ' canzoni pronte.') : '', ok && !kept ? 'Valgono solo finché la pagina resta aperta: non c’è spazio per salvarle.' : '', bad.length ? `Non riesco a usare: ${bad.join(', ')}. Servono file audio da 30 secondi a 15 minuti, non protetti.` : ''].filter(Boolean).join(' '));
}
async function load(song) {
  if (!song || song.kind !== 'file' || bufs.has(song.id)) return; bufs.set(song.id, null);
  try { const b = await ac.decodeAudioData(await song.blob.arrayBuffer()); if (G) bufs.set(song.id, b); else bufs.delete(song.id); } catch { bufs.delete(song.id); song.broken = true; }
}
function stopSrc() { if (src) { try { src.n.stop(); } catch {} src = null; } }
// Suona la finestra scelta della canzone, in ciclo, dal secondo t
function playSrc(song, t = 0) {
  stopSrc(); const b = bufs.get(song.id); if (!b || !ac) return false; const n = ac.createBufferSource(), L = song.beats * 60 / song.bpm; n.buffer = b; n.loop = true; n.loopStart = song.win; n.loopEnd = Math.min(b.duration, song.win + L);
  n.connect(musicBus); const at = ac.currentTime + 0.06; n.start(at, song.win + (t % L)); src = { n, at: at - t, id: song.id }; return true;
}
function volume(v, cut) { if (!ac) return; const t = ac.currentTime; musicBus.gain.setTargetAtTime(v, t, 0.25); duck.frequency.setTargetAtTime(cut, t, 0.2); }

function buzz(side, amp, ms) { try { hands[side].input?.gamepad?.hapticActuators?.[0]?.pulse(amp, ms); } catch {} }

// ---------- Stato ----------
const lev = () => LEVELS[opt.level], spd = () => SPEEDS[opt.speed];
let G = null, mode = 'off', sessionKind = null, resumeIn = 0;
const head = { p: new THREE.Vector3(0, 1.7, 0), q: new THREE.Quaternion(), l: new THREE.Vector3(), ok: false };
function newGame() {
  clearObjects();
  G = { st: 'calib', H: 1.7, hold: 0, ref: null, plan: buildPlan(opt.blocks, opt.ex), i: -1, t: 0, total: 0, score: 0, combo: 0, best: 0, hits: 0, miss: 0, dodged: 0, bumped: 0,
    reps: {}, holdS: 0, mult: 1, paused: false, auto: false, msg: '', msgT: 0, top: 0, live: [], ev: [], beat: 0, tick: 9, songs: picked(), song: null, ch: null, off: 0, taps: [], pulse: 0 };
  fx.stop(); bufs.clear(); setSong(0);
}
function clearObjects() { if (G) for (const o of G.live) world.remove(o.m); if (G) G.live = []; }
const phase = () => G.plan[G.i];
const songAt = (n) => G.songs[n % G.songs.length];
function setSong(n) { const s = songAt(n); load(s); load(songAt(n + 1)); for (const k of bufs.keys()) if (k !== s.id && k !== songAt(n + 1).id) bufs.delete(k); if (G.song === s) return; G.song = s; G.ch = character(s); stage.song(G.ch); stopSrc(); }
// Musica esterna: il tempo lo batte il giocatore con il grilletto
function tapBeat(now = performance.now() / 1000) {
  if (!G || G.song.kind !== 'tap' || !(G.st === 'tap' || (G.st === 'play' && phase().type === 'rest'))) return;
  if (G.taps.length && now - G.taps.at(-1) > 1.5) G.taps = []; G.taps.push(now); sfx.tick(); G.pulse = 1;
  if (G.taps.length < 8) return; const t = G.taps.slice(-8), n = t.length, mx = (n - 1) / 2, my = t.reduce((a, b) => a + b) / n; let c = 0, d = 0; t.forEach((y, x) => { c += (x - mx) * (y - my); d += (x - mx) ** 2; }); const b = c / d;
  let bpm = 60 / b; while (bpm > 185) bpm /= 2; while (bpm < 70) bpm *= 2; G.song.bpm = Math.round(bpm * 10) / 10; G.tapT = my - mx * b; G.taps = [];
  G.ch = character({ ...G.song, name: 'tel' + Math.round(G.song.bpm) }); stage.song(G.ch); say(`Tempo: ${Math.round(G.song.bpm)} battiti al minuto`, 3); if (G.st === 'tap') { G.st = 'play'; enter(0); }
}
function say(s, t = 1) { G.msg = s; G.msgT = t; }
function enter(i) {
  clearObjects();
  if (i >= G.plan.length) { G.st = 'done'; sfx.goal(); finish(); return; }
  G.i = i; G.t = 0; G.beat = 0; G.tick = 4; const p = phase(); sfx.gong();
  setSong(p.n); const s = G.song, bl = 60 / s.bpm; G.off = 0; s.en = s.en || Array.from({ length: 256 }, (_, k) => wave(k));
  if (s.kind === 'tap' && G.tapT) { const now = performance.now() / 1000; G.off = (((G.tapT - now) % bl) + bl) % bl; }
  G.ev = p.type === 'box' ? buildPattern(p, spd(), s, G.ch, G.off) : []; if (p.type === 'box') stopSrc();
  volume(...(p.type === 'box' ? [p.warm ? 0.6 : 0.8, 20000] : p.type === 'ex' ? [0.45, 2500] : [0.3, 900]));
  fx.stop(); if (p.type === 'ex') fx.start(p.ex, head.p, head.q, lev().goal[p.ex]);
  if (p.type === 'ex') { G.ctr = EXERCISES[p.ex].kind === 'reps' ? new RepCounter(p.ex, G.H) : new HoldCounter(G.H); G.goalHit = false; G.mult = 1; }
  if (p.warm) G.mult = 1;
}
function finish() {
  if (G.saved || sessionKind === 'sim') return; G.saved = true;
  if (G.total < 60) return;
  history.unshift({ d: new Date().toISOString(), s: Math.round(G.total), score: G.score, hits: G.hits, reps: { ...G.reps }, hold: Math.round(G.holdS) }); history = history.slice(0, 60);
  try { localStorage.setItem('pugni.storia', JSON.stringify(history)); } catch {}
  drawHistory();
}
const reach = () => G.H * 0.29;
// Veloce da lontano, frena vicino: si vede arrivare in fretta ma resta colpibile
const zHit = (z0, d) => (d < -0.12 ? z0 - 0.3 + (d + 0.12) * spd().v : z0 + d * 2.5);
const WALL_V = 4.2;

function spawn(e) {
  let o;
  if (e.kind === 'hit') {
    const m = makeTarget(e); const sx = e.hand === 'L' ? -1 : 1;
    const y = G.H * (e.style === 'upper' ? 0.76 : e.style === 'hook' ? 0.9 : 0.87);
    m.position.set(sx * (e.style === 'hook' ? 0.2 : 0.14), y, -50); if (e.style === 'upper') m.rotation.x = 0.5; o = { e, m, z0: -reach() };
  } else {
    const b = wallBox(e.side, G.H); const m = new THREE.Mesh(boxGeo, wallMat[e.side]);
    m.scale.set(b.x1 - b.x0, b.y1 - b.y0, WALL_D); m.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, -50); m.renderOrder = 2; o = { e, m, b, z0: 0 };
  }
  world.add(o.m); G.live.push(o);
}

const tmp = new THREE.Vector3(); let sync = true;
function stepBox(dt) {
  while (G.ev.length && G.ev[0].t - G.t <= (G.ev[0].kind === 'wall' ? 2.2 : spd().travel)) spawn(G.ev.shift());
  for (const o of G.live) {
    const d0 = G.t - o.e.t, z = o.e.kind === 'hit' ? zHit(o.z0, d0) : d0 * WALL_V; o.m.position.z = z;
    if (o.e.kind === 'hit') {
      const h = hands[o.e.hand], p = o.m.position;
      if (h.on && h.prev && z > o.z0 - 0.45) {
        const d = segDist([p.x, p.y, p.z], h.prev, h.l);
        if (d < 0.17) {
          if (punchOk(o.e.style, o.e.hand, h.vel)) {
            const sp = Math.hypot(...h.vel), pw = Math.min(1, sp / 5); o.dead = true; G.hits++; G.combo++; G.best = Math.max(G.best, G.combo); G.top = Math.max(G.top, sp);
            G.score += Math.round((100 + pw * 50) * (1 + Math.min(G.combo, 40) / 40) * G.mult); burst(world.localToWorld(tmp.copy(p)), COL[o.e.hand], h.vel, 14); sfx.hit(pw); buzz(o.e.hand, 0.5 + pw / 2, 60);
          } else if (!o.weak) { o.weak = true; sfx.weak(); say(o.e.style === 'upper' ? 'Dal basso in alto!' : o.e.style === 'hook' ? 'Colpo laterale!' : 'Più veloce!'); }
        }
      }
      if (!o.dead && z > -0.12) { o.dead = true; G.miss++; G.combo = 0; }
    } else {
      const hz = head.l.z;
      if (!o.hit && Math.abs(z - hz) < WALL_D / 2 + 0.06) {
        const x = head.l.x, y = head.l.y, b = o.b, r = 0.1;
        if (x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r) { o.hit = true; G.bumped++; G.combo = 0; sfx.crash(); buzz('L', 1, 180); buzz('R', 1, 180); say(o.e.side === 'duck' ? 'Più giù!' : 'Spostati di più!'); }
      }
      if (z > hz + 0.4) { o.dead = true; if (!o.hit) { G.dodged++; G.combo++; G.best = Math.max(G.best, G.combo); G.score += 150 * G.mult; } }
    }
    if (o.dead) world.remove(o.m);
  }
  G.live = G.live.filter((o) => !o.dead);
  if (Math.hypot(head.l.x, head.l.z) > 0.6 && G.msgT <= 0) say('Torna sul cerchio');
}
function stepEx(dt) {
  const p = phase(), goal = lev().goal[p.ex], c = G.ctr; let v;
  if (c instanceof HoldCounter) { const was = Math.floor(c.time); c.update(head.p.y, dt); v = c.time; if (Math.floor(v) > was) { const f = 300 + 18 * Math.min(40, v); tone(f, f * 1.5, 0.12, 0.35, 'triangle'); fx.second(true); } if (c.ok) G.holdS += dt; }
  else { const r = c.update(head.p.y); if (c.down) { fx.down(); if (p.ex === 'pushup') { sfx.crash(); noise(0.25, 0.6, 900); } } if (r) { fx.rep(); if (p.ex === 'squat') tone(160, 900, 0.35, 0.4, 'triangle'); if (p.ex === 'situp') noise(0.16, 0.7, 4000); G.reps[p.ex] = (G.reps[p.ex] || 0) + 1; G.score += 300; if (c.reps !== goal) sfx.rep(); } v = c.reps; }
  G.mult = 1 + Math.floor(Math.min(1, v / goal) * 4) / 2;
  if (v >= goal && !G.goalHit) { G.goalHit = true; sfx.goal(); for (let i = 0; i < 3; i++) burst(tmp.set(0, 0, -1).applyQuaternion(head.q).multiplyScalar(1.5).add(head.p), [0xffd21f, 0x2f6bff, 0xff5a1f][i], [0, 1, 0], 20, 2); }
}
function update(dt) {
  if (!G) return;
  G.msgT -= dt;
  if (G.st === 'calib') {
    const y = head.p.y; if (G.ref === null || Math.abs(y - G.ref) > 0.04 || y < 1 || !head.ok) { G.ref = y; G.hold = 0; } else G.hold += dt;
    if (G.hold > 2.5) { G.H = G.ref; const e = new THREE.Euler().setFromQuaternion(head.q, 'YXZ'); world.position.set(head.p.x, 0, head.p.z); world.rotation.y = e.y; world.updateMatrixWorld(true); hud.m.position.set(0, G.H + 1.45, -4.6); world.visible = true; if (G.song.kind === 'tap') G.st = 'tap'; else { G.st = 'play'; enter(0); } }
    return;
  }
  if (G.st !== 'play') return;
  if (G.paused) { stopSrc(); return; }
  if (resumeIn > 0) { const a = Math.ceil(resumeIn); resumeIn -= dt; if (Math.ceil(resumeIn) !== a) sfx.tick(); return; }
  const p = phase(), so = G.song;
  if (so.kind === 'file' && !src && !so.broken) { if (!playSrc(so, G.t) && p.type === 'box' && G.t < 0.01) { G.wait = true; return; } } G.wait = false;
  G.t += dt; G.total += dt;
  if (src && sync) { const a = ac.currentTime - src.at - (ac.outputLatency || 0); if (a > 0 && Math.abs(a - G.t) > 0.025 && Math.abs(a - G.t) < 3) G.t += (a - G.t) * (Math.abs(a - G.t) > 0.2 ? 1 : 0.15); }
  const bl = 60 / so.bpm, bi = Math.floor((G.t - G.off) / bl); if (bi !== G.bi) { G.bi = bi; G.pulse = 1; } G.en = p.type === 'box' && !p.warm ? so.en[((bi % so.en.length) + so.en.length) % so.en.length] : 0.3;
  if (so.kind === 'gen' || so.broken) while (G.beat * bl < G.t + 0.12) { genBeat(so.kind === 'gen' ? so : BUILTIN[0], G.beat, G.beat * bl - G.t, p.type === 'box' ? (p.warm ? 0.6 : so.en[G.beat % so.en.length]) : 0.35); G.beat++; }
  if (p.type === 'box') stepBox(dt); if (p.type === 'ex') stepEx(dt);
  const left = p.dur - G.t; if (left < G.tick - 1 + 0.001 && G.tick > 1) { G.tick--; sfx.tick(); }
  if (left <= 0) enter(G.i + 1);
}

// ---------- Pannelli ----------
let drawT = 0;
function draw() {
  if (!G) return;
  const p = G.st === 'play' ? phase() : null;
  const floor = p && (p.type === 'ex' || (p.type === 'prep')), ms = s => s.kind === 'tap' ? `${Math.round(s.bpm)} battiti al minuto` : `♪ ${s.name.length > 26 ? s.name.slice(0, 25) + '…' : s.name}`;
  const big = G.wait || G.st === 'tap' || G.st === 'calib' || G.st === 'done' || G.paused || resumeIn > 0 || floor;
  face.m.visible = !!big; hud.m.visible = G.st === 'play' && !big; world.visible = G.st === 'play'; 
  if (big) { card(face); const { g, w, h } = face; const C = w / 2;
    if (G.st === 'calib') { font(g, 46); g.fillText('STAI DRITTO E FERMO', C, 120); font(g, 34, 500); wrap(g, 'Guarda avanti, verso lo spazio libero. Sto misurando la tua altezza.', C, 190, 640, 46); bar(g, 94, 360, 580, 40, G.hold / 2.5, CSS.Y); }
    else if (G.st === 'tap') { font(g, 46); g.fillText('BATTI IL TEMPO', C, 110); font(g, 34, 500); wrap(g, 'Fai partire la musica. Poi premi il grilletto a tempo, 8 colpi di fila.', C, 175, 640, 46); for (let i = 0; i < 8; i++) { g.fillStyle = i < G.taps.length ? CSS.Y : 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(174 + i * 60, 360, 22, 0, 7); g.fill(); } }
    else if (G.wait) { font(g, 46); g.fillText('CARICO LA CANZONE', C, 250); }
    else if (G.st === 'done') { font(g, 60); g.fillText('FINITO!', C, 90); font(g, 88); g.fillStyle = CSS.Y; g.fillText(G.score.toLocaleString('it-IT'), C, 190); g.fillStyle = COL_PAPER; font(g, 34, 500);
      g.fillText(`${mmss(G.total)} · ${G.hits} pugni · ${G.dodged} schivate`, C, 260); wrap(g, repText(G.reps, G.holdS) || 'Nessun esercizio a terra', C, 315, 680, 42); font(g, 32, 700); g.fillText('A o X: esci', C, 470); }
    else if (G.paused) { font(g, 76); g.fillText('PAUSA', C, 170); font(g, 38, 600); g.fillText('A o X: riprendi', C, 280); g.fillText('B o Y: chiudi e salva', C, 345); }
    else if (resumeIn > 0) { font(g, 220); g.fillText(String(Math.ceil(resumeIn)), C, 340); }
    else if (p.type === 'prep') { font(g, 34, 600); g.fillStyle = CSS.Y; g.fillText('TRA ' + Math.ceil(p.dur - G.t) + ' SECONDI', C, 75); g.fillStyle = COL_PAPER; font(g, 72); g.fillText(EXERCISES[p.ex].name, C, 170); font(g, 38, 500); wrap(g, EXERCISES[p.ex].how, C, 245, 660, 50); }
    else { const goal = lev().goal[p.ex], hold = G.ctr instanceof HoldCounter, v = hold ? Math.floor(G.ctr.time) : G.ctr.reps;
      font(g, 38, 700); g.fillText(EXERCISES[p.ex].name, C - 40, 65); font(g, 210); g.fillStyle = G.goalHit ? CSS.Y : COL_PAPER; g.fillText(String(v), C - 40, 275);
      g.fillStyle = COL_PAPER; font(g, 36, 600); g.fillText(hold ? (G.ctr.ok ? `secondi su ${goal}` : 'Giù e fermo') : `obiettivo ${goal}`, C - 40, 335);
      bar(g, 60, 375, 580, 26, v / goal, CSS.Y); g.fillStyle = COL_PAPER; font(g, 32, 600); g.fillText(`Prossimo round ×${String(G.mult).replace('.', ',')}   ·   ${mmss(p.dur - G.t + 0.99)}`, C - 40, 462);
      if (!hold) { g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.roundRect(686, 50, 34, 412, 17); g.fill(); g.fillStyle = G.ctr.dir > 0 ? CSS.Y : CSS.L; g.beginPath(); g.arc(703, 445 - 378 * G.ctr.level, 28, 0, 7); g.fill(); } }
    face.tex.needsUpdate = true; }
  if (hud.m.visible) { card(hud); const { g, w } = hud; const left = p.dur - G.t;
    font(g, 44, 700); g.textAlign = 'left'; g.fillText(p.label, 50, 80); g.textAlign = 'right'; g.fillText(mmss(left + 0.99), w - 50, 80); g.textAlign = 'center';
    if (p.type === 'box') { font(g, 130); g.fillText(G.score.toLocaleString('it-IT'), w / 2, 278); font(g, 38, 600); g.fillStyle = CSS.Y; g.fillText(ms(G.song), w / 2, 138); font(g, 46, 700);
      g.fillStyle = G.msgT > 0 ? CSS.Y : COL_PAPER; g.fillText(G.msgT > 0 ? G.msg : `Serie ${G.combo}${G.mult > 1 ? `   ·   ×${String(G.mult).replace('.', ',')}` : ''}`, w / 2, 375); }
    else if (p.type === 'rest') { font(g, 120); g.fillText(String(Math.ceil(left)), w / 2, 230); font(g, 42, 500); wrap(g, G.msgT > 0 ? G.msg : p.up ? 'Alzati con calma, riprendi i controller e torna sul cerchio.' : G.song.kind === 'tap' ? 'Hai cambiato canzone? Ribatti il tempo con il grilletto, 8 colpi.' : 'Respira. Se ti serve, B o Y aggiunge 20 secondi.', w / 2, 310, 880, 54); }
    else { const s = G.t % 10, inn = s < 4; font(g, 100); g.fillText(inn ? 'INSPIRA' : 'ESPIRA', w / 2, 240); bar(g, 212, 290, 600, 34, inn ? s / 4 : 1 - (s - 4) / 6, CSS.L); font(g, 40, 500); g.fillStyle = COL_PAPER; g.fillText('Cammina piano sul posto, sciogli le spalle', w / 2, 400); }
    bar(g, 50, 455, w - 100, 16, G.t / p.dur, 'rgba(255,255,255,.7)'); hud.tex.needsUpdate = true; }
}
function bar(g, x, y, w, h, k, col) { g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill(); k = Math.max(0, Math.min(1, k)); if (k > 0) { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, Math.max(h, w * k), h, h / 2); g.fill(); } }
function repText(r, hold) { const a = Object.entries(r).map(([k, v]) => `${v} ${{ squat: 'squat', pushup: 'piegamenti', situp: 'addominali' }[k]}`); if (hold >= 1) a.push(`plank ${Math.round(hold)} s`); return a.join(' · '); }

// ---------- Ciclo ----------
const fwd = new THREE.Vector3();
function placeFace(dt) { const ex = G && G.st === 'play' && !G.paused && phase().type === 'ex', low = ex && phase().ex !== 'squat', dist = low ? Math.max(0.34, Math.min(0.75, head.p.y * 0.95)) : 0.85; face.m.scale.setScalar(ex ? 0.62 * dist / 0.85 : 1); fwd.set(0, ex ? dist * 0.42 : -0.06, -dist).applyQuaternion(head.q).add(head.p); const k = face.m.userData.set ? Math.min(1, dt * 9) : 1; face.m.position.lerp(fwd, k); face.m.quaternion.slerp(head.q, k); face.m.userData.set = true; }
let last = 0; const btn = { a: false, b: false };
function readXR(frame) {
  const ref = renderer.xr.getReferenceSpace(), vp = ref && frame.getViewerPose(ref); head.ok = !!vp;
  if (vp) { const t = vp.transform; head.p.copy(t.position); head.q.copy(t.orientation); }
  for (const s of ['L', 'R']) { hands[s].on = false; hands[s].input = null; }
  for (const g of grips) { const s = g.userData.side; if (s && g.visible) { const h = hands[s]; h.on = true; h.input = g.userData.input; h.pos.copy(g.position); h.mesh.quaternion.copy(g.quaternion); } }
  let a = false, b = false; for (const i of renderer.xr.getSession().inputSources) { if (i.gamepad?.buttons[4]?.pressed) a = true; if (i.gamepad?.buttons[5]?.pressed) b = true; }
  if (a && !btn.a) press('a'); if (b && !btn.b) press('b'); btn.a = a; btn.b = b;
}
function press(k) {
  if (!G) return; if (G.st === 'done') return k === 'a' && leave(); if (G.st !== 'play') return;
  if (G.paused) { if (k === 'a') { G.paused = false; resumeIn = 3; } else leave(); return; }
  if (k === 'a') G.paused = true; else if (phase().type === 'rest') G.t = Math.max(0, G.t - 20);
}
function leave() { if (G) finish(); const s = renderer.xr.getSession(); if (s) s.end(); else stop(); }
function tickHands(dt) {
  for (const s of ['L', 'R']) { const h = hands[s]; h.mesh.visible = h.on && !!G && G.st === 'play' && phase().type !== 'ex'; h.mesh.position.copy(h.pos);
    if (!h.on) { h.prev = null; h.l = null; h.trail.length = 0; continue; }
    h.prev = h.l; h.l = world.worldToLocal(tmp.copy(h.pos)).toArray(); h.trail.push([dt, h.l]); if (h.trail.length > 5) h.trail.shift();
    const f = h.trail[0], T = h.trail.slice(1).reduce((q, x) => q + x[0], 0); h.vel = T > 0 ? h.l.map((v, i) => (v - f[1][i]) / T) : [0, 0, 0]; }
  head.l.copy(head.p); world.worldToLocal(head.l);
}
function frame(now, xrFrame) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; tick(dt, xrFrame);
}
function tick(dt, xrFrame) {
  if (mode === 'xr' && xrFrame) readXR(xrFrame); else if (mode === 'sim') simulate(dt);
  if (mode !== 'off') { tickHands(dt); update(dt); for (const b of bits) if (b.life > 0) { b.life -= dt; b.v.y -= 6 * dt; b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += dt * 8; b.m.visible = b.life > 0; } placeFace(dt); ambience(dt); drawT += dt; if (drawT > 0.05) { drawT = 0; draw(); } }
  if (mode === 'sim') { camera.position.copy(head.p); camera.quaternion.copy(head.q); }
  if (mode !== 'off') renderer.render(scene, camera);
}

const center = new THREE.Vector3();
function ambience(dt) {
  if (!G) return; G.pulse = Math.max(0, G.pulse - dt * 3.2); const p = G.st === 'play' ? phase() : null, box = p?.type === 'box', view = sessionKind === 'sim' ? 'vr' : sessionKind === 'immersive-vr' ? 'vr' : opt.view;
  const ctr = p?.type === 'ex' ? G.ctr : null; fx.update(G.paused ? 0 : dt, { head: head.p, q: head.q, level: ctr?.level ?? 1, time: ctr?.time ?? 0, ok: !!ctr?.ok, t: G.t });
  let al = view === 'vr' ? 1 : view === 'ar' || G.paused || !p ? 0 : box ? 0.8 : p.ex === 'squat' ? 0.45 : 0.2; if (view === 'mix' && G.st === 'play' && p.type !== 'ex' && Math.hypot(head.l.x, head.l.z) > 0.55) al = 0;   // se ti allontani rivedi la stanza
  let b = null; if (ana && G.song.kind !== 'tap' && !G.paused && sync) { ana.getByteFrequencyData(bins); b = bins; }
  center.set(world.position.x, 1.5, world.position.z); stage.update(dt, { beat: G.pulse * G.pulse, en: G.st === 'play' ? G.en ?? 0.3 : 0.2, alpha: al, floor: view === 'vr' ? 1 : 0.25, center, yaw: world.rotation.y, bins: b });
  ring.scale.setScalar(1 + 0.06 * G.pulse); for (const k of ['L', 'R']) hands[k].mesh.children[1].material.color.setHex(G.mult > 1 ? 0xffd21f : 0xf4f1ea);
}

// Anteprima: un giocatore automatico, utile per vedere il gioco senza visore
function simulate(dt) {
  head.ok = true; if (G.st === 'tap') { G.tapW = (G.tapW || 0) - dt; if (G.tapW <= 0) { G.tapW = 0.5; G.tapN = (G.tapN || 0) + 0.5; tapBeat(G.tapN); if (G.st === 'play') G.tapT = performance.now() / 1000; } } const H = 1.8; let x = 0, y = H, pitch = 0; const goal = { L: [-0.2, H * 0.84, -0.4], R: [0.2, H * 0.84, -0.4] };
  if (G.st === 'play' && !G.paused) { const p = phase();
    if (p.type === 'box') for (const o of G.live) { const left = o.e.t - G.t;
      if (o.e.kind === 'wall') { if (left < 0.7 && left > -0.25) { if (o.e.side === 'duck') y = H * 0.74; else x = o.e.side === 'dodgeL' ? -0.34 : 0.34; } }
      else if (left < 0.09) { const q = o.m.position; goal[o.e.hand] = [q.x + (o.e.style === 'hook' ? (o.e.hand === 'L' ? 0.16 : -0.16) : 0), q.y + (o.e.style === 'upper' ? 0.2 : 0), q.z - 0.08]; }
      else if (left < 0.26 && o.e.style !== 'jab') { const q = goal[o.e.hand]; if (o.e.style === 'hook') q[0] *= 3; else q[1] -= 0.35; } }
    if (p.type === 'ex') { const k = (1 + Math.cos(G.t * 2.4)) / 2; if (p.ex === 'squat') y = H * (0.68 + 0.32 * k); if (p.ex === 'pushup') { y = 0.3 + 0.4 * k; pitch = -1.3; } if (p.ex === 'situp') { y = 0.2 + 0.6 * k; pitch = 1.2 - 1.2 * k; } if (p.ex === 'plank') { y = 0.42; pitch = -1.3; } }
    if (p.ex === 'squat') pitch = -0.05; if (p.type === 'box') pitch = 0.05; if (p.type === 'rest' || p.type === 'cool') pitch = 0.12; }
  const e = new THREE.Euler().setFromQuaternion(head.q, 'YXZ'), k = Math.min(1, dt * 9);
  head.p.set(head.p.x + (x - head.p.x) * k, head.p.y + (y - head.p.y) * k, 0); head.q.setFromEuler(new THREE.Euler(e.x + (pitch - e.x) * k, 0, 0, 'YXZ'));
  for (const s of ['L', 'R']) { const h = hands[s]; h.on = true; tmp.fromArray(goal[s]); h.pos.lerp(tmp, Math.min(1, dt * 30)); h.mesh.quaternion.identity(); }
}

// ---------- Avvio ----------
function begin(kind) { sessionKind = kind; newGame(); resumeIn = 0; G.auto = false; face.m.userData.set = false; world.position.set(0, 0, 0); world.rotation.y = 0; document.body.classList.add('playing'); }
async function start() {
  audioOn(); const kind = opt.view !== 'vr' && supports.ar ? 'immersive-ar' : supports.vr ? 'immersive-vr' : 'immersive-ar';
  let s; try { s = await navigator.xr.requestSession(kind, { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] }); } catch (e) { note('Il visore non ha aperto la sessione (' + e.name + '). Riprova e accetta la richiesta di permesso.'); return; }
  const ar = kind === 'immersive-ar'; scene.background = ar ? null : bg; room.visible = !ar;
  begin(kind); s.addEventListener('select', () => tapBeat()); mode = 'xr'; s.addEventListener('end', stop);
  s.addEventListener('visibilitychange', () => { if (!G || G.st !== 'play') return; if (s.visibilityState !== 'visible') { if (!G.paused) { G.paused = true; G.auto = true; } } else if (G.auto) { G.auto = false; G.paused = false; resumeIn = 3; } });
  await renderer.xr.setSession(s);
}
function stop() { if (G) finish(); clearObjects(); G = null; stopSrc(); bufs.clear(); fx.stop(); mode = 'off'; document.body.classList.remove('playing'); if (ac) ac.suspend(); }
function preview() { audioOn(); scene.background = bg; room.visible = true; head.p.set(0, 1.8, 0); head.q.identity(); begin('sim'); mode = 'sim'; resize(); }
$('#next').onclick = () => { if (G?.st === 'calib' || G?.st === 'tap') return; if (G?.st === 'play') enter(G.i + 1); };
function resize() { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'sim') stop(); });
$('#close').onclick = stop;

const supports = { ar: false, vr: false };
function note(t) { $('#note').textContent = t; }
function refresh() {
  document.querySelectorAll('[data-k]').forEach((b) => { const k = b.dataset.k, v = b.dataset.v; b.setAttribute('aria-pressed', String(k === 'ex' ? opt.ex.includes(v) : String(opt[k]) === v)); });
  $('#mins').textContent = Math.round(planSeconds(buildPlan(opt.blocks, opt.ex)) / 60) + ' minuti'; 
  const g = LEVELS[opt.level].goal; document.querySelectorAll('[data-goal]').forEach((e) => { e.textContent = g[e.dataset.goal] + (e.dataset.goal === 'plank' ? ' secondi' : ' ripetizioni'); });
}
document.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => { const k = b.dataset.k, v = b.dataset.v;
  if (k === 'ex') { const all = ['squat', 'pushup', 'situp', 'plank']; opt.ex = all.filter((x) => (x === v) !== opt.ex.includes(x)); } else opt[k] = k === 'blocks' ? +v : v; saveOpt(); refresh(); });
function drawSongs() {
  const box = $('#songs'); box.replaceChildren();
  for (const x of allSongs()) { const w = document.createElement('span'), b = document.createElement('button'), sm = document.createElement('small'); b.textContent = x.name; sm.textContent = x.kind === 'tap' ? 'Spotify o altro, batti tu il tempo' : Math.round(x.bpm) + ' battiti al minuto'; b.append(sm); b.setAttribute('aria-pressed', String(opt.songs.includes(x.id)));
    b.onclick = () => { if (x.kind === 'tap') opt.songs = ['tel']; else { let l = opt.songs.filter((i) => i !== 'tel'); l = l.includes(x.id) ? l.filter((i) => i !== x.id) : [...l, x.id]; opt.songs = l.length ? l : [x.id]; } saveOpt(); drawSongs(); }; w.append(b);
    if (x.kind === 'file') { const d = document.createElement('button'); d.className = 'del'; d.textContent = 'Togli'; d.setAttribute('aria-label', 'Togli ' + x.name); d.onclick = async () => { files = files.filter((q) => q !== x); opt.songs = opt.songs.filter((i) => i !== x.id); if (!opt.songs.length) opt.songs = BUILTIN.map((g) => g.id); saveOpt(); drawSongs(); try { await dbDo('readwrite', (t) => t.delete(x.id)); } catch {} }; w.append(d); }
    box.append(w); }
}
$('#pick').onclick = () => $('#file').click(); $('#file').onchange = (e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) addFiles(l); };
dbDo('readonly', (t) => t.getAll()).then((l) => { files = l; drawSongs(); }).catch(() => {});
function drawHistory() { const ul = $('#hist'); ul.replaceChildren(); $('#histbox').hidden = !history.length;
  for (const h of history.slice(0, 8)) { const li = document.createElement('li'), a = document.createElement('b'), b = document.createElement('span'); a.textContent = new Date(h.d).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }); b.textContent = [mmss(h.s), h.hits + ' pugni', repText(h.reps, h.hold)].filter(Boolean).join(' · '); li.append(a, b); ul.append(li); } }
$('#go').onclick = start; $('#demo').onclick = preview; refresh(); drawSongs(); drawHistory(); resize(); renderer.setAnimationLoop(frame);
(async () => { if (navigator.xr) for (const k of ['ar', 'vr']) try { supports[k] = await navigator.xr.isSessionSupported('immersive-' + k); } catch {}
  const ok = supports.ar || supports.vr; $('#go').disabled = !ok;
  note(ok ? '' : !isSecureContext ? 'La pagina va aperta da un indirizzo https.' : 'Per giocare apri questa pagina dal browser del Quest. Qui puoi vedere l’anteprima.'); })();
window.__t = { tick, get G() { return G; }, head, renderer, stopLoop: () => renderer.setAnimationLoop(null), opt, preview, newGame, refresh, jump: (i) => enter(i), addFiles, set sync(v) { sync = v; }, get files() { return files; }, get src() { return src; }, get ac() { return ac; }, tapBeat };
