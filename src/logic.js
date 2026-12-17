// Logica pura del gioco: piano di allenamento, colpi, conteggio ripetizioni.

export const EXERCISES = {
  squat:  { name: 'SQUAT', kind: 'reps', how: 'In piedi, piedi larghi come le spalle. Scendi e risali.' },
  pushup: { name: 'PIEGAMENTI', kind: 'reps', how: 'Posa i controller di lato. Vai a terra, anche con le ginocchia giù.' },
  situp:  { name: 'ADDOMINALI', kind: 'reps', how: 'Posa i controller. Sdraiati, ginocchia piegate. Sali col busto.' },
  plank:  { name: 'PLANK', kind: 'hold', how: 'Posa i controller. Avambracci a terra, corpo dritto, fermo.' },
};

export const LEVELS = {
  facile: { goal: { squat: 8, pushup: 5, situp: 6, plank: 20 } },
  medio:  { goal: { squat: 14, pushup: 10, situp: 12, plank: 30 } },
  duro:   { goal: { squat: 20, pushup: 16, situp: 18, plank: 40 } },
};
// base = pausa minima fra i colpi (s), burst = nelle raffiche, wall = spazio attorno alle schivate
export const SPEEDS = {
  normale: { base: 0.46, burst: 0.34, wall: 1.1, travel: 2.0, v: 4.5 },
  veloce:  { base: 0.34, burst: 0.23, wall: 0.95, travel: 1.6, v: 6.5 },
  razzo:   { base: 0.24, burst: 0.195, wall: 0.8, travel: 1.35, v: 8.5 },
};

export function buildPlan(blocks, exercises) {
  const plan = [{ type: 'box', label: 'RISCALDAMENTO', dur: 60, warm: true, n: 0 }];
  for (let i = 0; i < blocks; i++) {
    if (exercises.length) {
      const ex = exercises[i % exercises.length];
      plan.push({ type: 'prep', label: 'PREPARATI', dur: ex === 'squat' ? 10 : 20, ex, n: i });
      plan.push({ type: 'ex', label: EXERCISES[ex].name, dur: 45, ex, n: i });
      plan.push({ type: 'rest', label: 'RECUPERO', dur: 25, up: ex !== 'squat', n: i });
    }
    plan.push({ type: 'box', label: `ROUND ${i + 1}`, dur: 90, round: i + 1, n: i });
    if (i < blocks - 1) plan.push({ type: 'rest', label: 'RECUPERO', dur: 35, n: exercises.length ? i : i + 1 });
  }
  plan.push({ type: 'cool', label: 'DEFATICAMENTO', dur: 60, n: blocks - 1 });
  return plan;
}
export const planSeconds = (p) => p.reduce((s, x) => s + x.dur, 0);

// Eventi {t, kind:'hit'|'wall', hand, style, side}. Tutto cade sui mezzi battiti della canzone:
// dove la musica spinge arrivano raffiche e colpi difficili, dove respira si rallenta.
export function buildPattern(phase, sp, song, ch, offset = 0, rnd = Math.random) {
  const half = 30 / song.bpm, ev = [], end = phase.dur - 1.2, T = (b) => offset + b * half;
  const steps = (sec) => Math.max(1, Math.ceil(sec / half - 1e-6));
  const en = (b) => (phase.warm ? 0.2 : song.en[Math.floor(b / 2) % song.en.length]);
  const slow = phase.warm ? 1.5 : 1;
  let b = Math.ceil((sp.travel + 0.6 - offset) / half / 2) * 2, group = 0, hand = 'L';
  while (T(b) < end) {
    const e = en(b); group++;
    if (group % ch.wallEvery === 0) {
      b += Math.max(0, steps(sp.wall * slow) - 1);
      const k = e > 0.6 && rnd() < 0.5 ? 2 : 1; let s = rnd() < 0.5 ? 'dodgeL' : 'dodgeR';
      for (let i = 0; i < k && T(b) < end; i++) { ev.push({ t: T(b), kind: 'wall', side: !phase.warm && rnd() < ch.duck ? 'duck' : s }); s = s === 'dodgeL' ? 'dodgeR' : 'dodgeL'; b += steps(sp.wall * slow); }
      continue;
    }
    const fast = e > 0.65 && rnd() < ch.burst, n = fast ? 6 + Math.floor(rnd() * 3) : 2 + Math.floor(rnd() * 3) + (e > 0.65 ? 1 : 0);
    const gBase = steps(sp.base * slow * (e < 0.3 ? 1.5 : 1)), gQ = steps(sp.burst);
    hand = rnd() < 0.75 ? 'L' : 'R';
    for (let i = 0; i < n && T(b) < end; i++) {
      let style = 'jab'; if (!fast && !phase.warm && i > 0) { const r = rnd(); if (r < ch.hook * 0.6) style = 'hook'; else if (r < ch.hook * 0.6 + ch.upper * 0.5) style = 'upper'; }
      ev.push({ t: T(b), kind: 'hit', hand, style });
      const same = !fast && !phase.warm && rnd() < 0.15; if (!same) hand = hand === 'L' ? 'R' : 'L';
      const quick = fast || (e > 0.45 && i % 3 === 1);                // sincope: due colpi ravvicinati
      b += Math.max(quick && style === 'jab' ? gQ : gBase, same ? steps(0.42) : 0);
    }
    b += e > 0.65 ? 1 : 2; if (b % 2) b++;
  }
  return ev;
}

// Distanza minima punto-segmento (la mano si muove di molto tra due fotogrammi)
export function segDist(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const k = l2 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2)) : 0;
  return Math.hypot(ap[0] - k * ab[0], ap[1] - k * ab[1], ap[2] - k * ab[2]);
}

export const MIN_SPEED = 0.9;
export function punchOk(style, hand, v) {
  const sp = Math.hypot(...v);
  if (sp < MIN_SPEED) return false;
  if (style === 'upper') return v[1] > 0.45 * sp;
  if (style === 'hook') return (hand === 'L' ? v[0] : -v[0]) > 0.4 * sp;
  return true;
}

// Conta le ripetizioni dall'altezza della testa: giù di almeno amp e poi su di almeno amp.
export class RepCounter {
  constructor(ex, H) {
    const c = {
      squat:  { amp: 0.17 * H, bottomMax: 0.82 * H, topMax: 9 },
      pushup: { amp: 0.11, bottomMax: 0.50 * H, topMax: 0.66 * H },
      situp:  { amp: 0.24, bottomMax: 0.26 * H, topMax: 0.80 * H },
    }[ex];
    Object.assign(this, c);
    this.reps = 0; this.dir = 0; this.hi = -1; this.lo = 99; this.level = 0;
  }
  update(y) {
    let rep = false; this.down = false;
    if (this.hi < 0) { this.hi = this.lo = y; if (y <= this.bottomMax) this.dir = 1; }
    if (this.dir <= 0) {              // in alto, o in attesa della discesa
      if (y > this.hi) this.hi = y;
      if (this.hi - y >= this.amp && y <= this.bottomMax) { this.dir = 1; this.lo = y; this.down = true; }
      else if (this.hi > this.topMax && y <= this.topMax) this.hi = y; // si sta ancora mettendo in posizione
    } else {
      if (y < this.lo) this.lo = y;
      if (y - this.lo >= this.amp) {
        this.dir = 0; this.hi = y;
        if (y <= this.topMax) { this.reps++; rep = true; }
      }
    }
    this.level = this.dir > 0 ? Math.min(1, (y - this.lo) / this.amp) : 1 - Math.min(1, Math.max(0, (this.hi - y) / this.amp));
    return rep;
  }
}

export class HoldCounter {
  constructor(H) { this.H = H; this.time = 0; this.ref = null; this.ok = false; }
  update(y, dt) {
    if (this.ref === null) this.ref = y;
    this.ref += (y - this.ref) * Math.min(1, dt * 1.5);
    this.ok = y > 0.12 && y < 0.5 * this.H && Math.abs(y - this.ref) < 0.07;
    if (this.ok) this.time += dt;
  }
}
