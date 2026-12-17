import { analyze, BUILTIN, character, wave, rng } from './src/music.js';
import assert from 'node:assert';
import { buildPlan, planSeconds, buildPattern, SPEEDS, RepCounter, HoldCounter, segDist, punchOk } from './src/logic.js';
const H = 1.82;
function run(ex, samples) { const c = new RepCounter(ex, H); for (const y of samples) c.update(y + (Math.random() - .5) * 0.01); return c.reps; }
const osc = (lo, hi, n, start) => { const a = []; for (let i = 0; i <= 60; i++) a.push(start + (hi - start) * i / 60); for (let i = 0; i < n * 100; i++) a.push((hi + lo) / 2 + (hi - lo) / 2 * Math.cos(i / 100 * 2 * Math.PI)); a.push(hi); return a; };
const R = {};
for (const h of [1.5, 1.65, 1.82]) {}
R.pushupFromStanding = run('pushup', osc(0.3, 0.72, 10, 1.82));
R.kneePushup = run('pushup', osc(0.3, 0.6, 10, 1.82));
R.situp = run('situp', osc(0.2, 0.8, 10, 1.82));
R.squat = run('squat', osc(1.2, 1.82, 10, 1.82));
R.squatShallow = run('squat', osc(1.65, 1.82, 10, 1.82));
R.squatAsPushup = run('pushup', osc(1.2, 1.82, 10, 1.82));
R.still = run('pushup', Array(500).fill(0.7));
console.log(R);
assert.deepEqual([R.pushupFromStanding, R.kneePushup, R.situp, R.squat, R.squatShallow, R.squatAsPushup, R.still], [10, 10, 10, 10, 0, 0, 0]);
const hc = new HoldCounter(H); for (let i = 0; i < 1000; i++) hc.update(0.4, 0.01); assert(Math.abs(hc.time - 10) < .1);
for (const [k, sp] of Object.entries(SPEEDS)) for (const s of [...BUILTIN, { id: 'x', name: 'lenta', bpm: 78 }, { id: 'y', name: 'rapida', bpm: 176 }]) {
  s.en = s.en || Array.from({ length: 200 }, (_, i) => wave(i)); let N = 0, mn = 9, wl = 0;
  for (let n = 0; n < 150; n++) for (const p of [{ dur: 60, warm: true }, { dur: 90, round: 2 }]) {
    const e = buildPattern(p, sp, s, character(s), 0.1, rng(n)); assert(e[0].t >= sp.travel); assert(e.at(-1).t < p.dur);
    for (let i = 1; i < e.length; i++) { const d = e[i].t - e[i - 1].t; assert(d >= sp.burst - 1e-6); if (e[i].kind != 'hit' || e[i - 1].kind != 'hit') assert(d >= sp.wall - 1e-6, `${k} ${s.name} ${d}`); if (e[i].hand && e[i].hand === e[i - 1].hand) assert(d >= .33, 'stessa mano ' + d); mn = Math.min(mn, d); }
    if (p.round) { N += e.filter((q) => q.kind == 'hit').length; wl += e.filter((q) => q.kind == 'wall').length; }
  }
  console.log(k, s.name, s.bpm, 'pugni/round', Math.round(N / 150), 'schivate', Math.round(wl / 150), 'min', mn.toFixed(2));
}
// analisi del tempo su brani sintetici con rumore, armonia e parte forte
for (const bpm of [84.3, 96, 112.5, 128, 140, 174]) {
  const sr = 22050, D = 170, x = new Float32Array(sr * D), b = 60 / bpm, off = 0.37; 
  for (let i = 0; i < x.length; i++) { const t = i / sr; const L = t > 60 && t < 150 ? 1 : .4; const q = ((t - off) % b + b) % b, kk = Math.floor((t - off) / b); const h = ((t - off) % (b / 2) + b / 2) % (b / 2);
    x[i] = L * (.6 * Math.exp(-q * 18) * Math.sin(2 * Math.PI * 60 * q) + (kk % 2 ? .25 * Math.exp(-q * 25) * (Math.random() * 2 - 1) : 0) + .08 * Math.exp(-h * 60) * (Math.random() * 2 - 1) + .12 * Math.sin(2 * Math.PI * 220 * t)) + .01 * (Math.random() - .5); }
  const t0 = Date.now(), r = analyze(x, sr), er = (((r.win - off) / b) % 1 + 1) % 1; const ph = Math.min(er, 1 - er) * b; console.log(bpm, '->', r.bpm, 'fase ms', Math.round(ph * 1000), 'finestra', r.win.toFixed(1), Date.now() - t0 + 'ms');
  const ratio = r.bpm / bpm; assert([.5, 1, 2].some((m) => Math.abs(ratio / m - 1) < .003)); assert(ph < .04); assert(r.win > 50 && r.win < 65);
}
assert(segDist([0, 0, 0], [0, 0, 1], [0, 0, -1]) === 0);
assert(punchOk('jab', 'L', [0, 0, -2]) && !punchOk('upper', 'L', [0, 0, -2]) && punchOk('hook', 'R', [-2, 0, -1]));
for (const b of [2, 4, 6]) console.log(b, planSeconds(buildPlan(b, ['squat'])) / 60, planSeconds(buildPlan(b, ['squat','pushup','situp','plank'])) / 60);
console.log('OK');
