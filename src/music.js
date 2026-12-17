// Analisi di una canzone: tempo, posizione dei battiti, parte più energica, energia battito per battito.
export const ROUND = 92;
export function analyze(x, sr) {
  const hop = 512, n = Math.floor(x.length / hop), fps = sr / hop, dur = x.length / sr;
  const full = new Float32Array(n), low = new Float32Array(n), hi = new Float32Array(n);
  const a = 1 - Math.exp(-2 * Math.PI * 150 / sr); let lp = 0, pv = 0;
  for (let f = 0, i = 0; f < n; f++) { let s = 0, l = 0, h = 0; for (let k = 0; k < hop; k++, i++) { const v = x[i]; lp += a * (v - lp); s += v * v; l += lp * lp; const d = v - pv; h += d * d; pv = v; } full[f] = Math.sqrt(s / hop); low[f] = Math.log(1e-4 + Math.sqrt(l / hop)); hi[f] = Math.log(1e-4 + Math.sqrt(h / hop)); }
  const on = new Float32Array(n); for (let f = 1; f < n; f++) on[f] = Math.min(2, Math.max(0, low[f] - low[f - 1])) + 0.6 * Math.min(2, Math.max(0, hi[f] - hi[f - 1]));
  // finestra più energica
  const W = Math.min(n, Math.floor(ROUND * fps)); let sum = 0, best = -1, w0 = 0;
  for (let f = 0; f < n; f++) { sum += full[f]; if (f >= W) sum -= full[f - W]; if (f >= W - 1 && (f - W + 1) % Math.round(fps) === 0 && sum > best * 1.005) { best = sum; w0 = f - W + 1; } }
  const at = (p) => { const i = Math.round(p); return i < 1 || i >= n - 1 ? 0 : Math.max(on[i], 0.7 * on[i - 1], 0.7 * on[i + 1]); };
  const comb = (bpm, ph) => { const P = fps * 60 / bpm; let s = 0, h = 0, c = 0; for (let p = w0 + ph * P; p < w0 + W; p += P) { s += at(p); h += at(p + P / 2); c++; } return (s - 0.35 * h) / Math.max(1, c); };
  const scan = (b0, b1, step, phs) => { let r = { s: -9, bpm: 120, ph: 0 }; for (let b = b0; b <= b1; b += step) { const pr = Math.exp(-0.5 * (Math.log2(b / 120) / 0.55) ** 2); for (let k = 0; k < phs; k++) { const s = comb(b, k / phs) * pr; if (s > r.s) r = { s, bpm: b, ph: k / phs }; } } return r; };
  let r = scan(75, 180, 0.25, 16);
  // evita di scambiare il tempo con i suoi 2/3 o 3/2
  const raw = (b) => { let m = -9; for (let d = -0.5; d <= 0.5; d += 0.1) for (let k = 0; k < 24; k++) m = Math.max(m, comb(b + d, k / 24)); return m; };
  { const b0 = r.bpm, s0 = raw(b0); let top = s0 * 1.12; for (const m of [1.5, 2 / 3]) if (b0 * m >= 75 && b0 * m <= 180) { const v = raw(b0 * m); if (v > top) { top = v; r.bpm = b0 * m; } } }
  r = scan(r.bpm - 0.6, r.bpm + 0.6, 0.02, 40);
  const beat = 60 / r.bpm, win = w0 / fps + r.ph * beat, nb = Math.max(8, Math.floor((Math.min(dur, (w0 + W) / fps) - win) / beat) & ~3);
  const e = []; for (let k = 0; k < nb; k++) { const c0 = Math.max(0, Math.floor((win + (k - 2) * beat) * fps)), c1 = Math.min(n, Math.ceil((win + (k + 3) * beat) * fps)); let s = 0; for (let f = c0; f < c1; f++) s += full[f]; e.push(s / Math.max(1, c1 - c0)); }
  const so = [...e].sort((p, q) => p - q), lo = so[Math.floor(nb * 0.08)], top = so[Math.floor(nb * 0.92)];
  const flat = (top - lo) / (top + 1e-6) < 0.12;
  return { bpm: Math.round(r.bpm * 100) / 100, win, beats: nb, dur, en: e.map((v, k) => flat ? wave(k) : Math.max(0, Math.min(1, (v - lo) / (top - lo)))).map((v) => Math.round(v * 100) / 100) };
}
// Andamento standard quando la canzone non ha (o non può dare) variazioni: sale, esplode, respira
export const wave = (k) => [0.35, 0.6, 0.6, 1][Math.floor(k / 8) % 4];
export const BUILTIN = [
  { id: 'g-martello', name: 'Martello', kind: 'gen', bpm: 126, style: 0 },
  { id: 'g-cemento', name: 'Cemento', kind: 'gen', bpm: 96, style: 1 },
  { id: 'g-scossa', name: 'Scossa', kind: 'gen', bpm: 148, style: 2 },
];
export const PHONE = { id: 'tel', name: 'Musica dal telefono', kind: 'tap', bpm: 120 };
export function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Carattere fisso per ogni canzone: colpi preferiti, sfondo e colori
export function character(song) {
  const r = rng(hash(song.id + song.name)), g = song.kind === 'gen' ? song.style : null;
  const PAL = [[0x7a1fd1, 0xd11f8a, 0x2a0a4a], [0x0f8f6a, 0xb9d11f, 0x06302c], [0xb3122e, 0xd17a1f, 0x3a0612], [0x1f6ed1, 0x1fd1c4, 0x081c44], [0x8f2fd1, 0x2fd17a, 0x1a0c3c], [0xd1b01f, 0xd13a1f, 0x33200a]];
  return { hook: 0.15 + r() * 0.55, upper: 0.1 + r() * 0.5, burst: 0.2 + r() * 0.5, duck: 0.2 + r() * 0.5, wallEvery: r() < 0.5 ? 3 : 4, pal: PAL[g ?? Math.floor(r() * PAL.length)], look: g ?? Math.floor(r() * 4), seed: Math.floor(r() * 1e9) };
}
