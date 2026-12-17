import * as THREE from 'three';
// Ogni esercizio fa succedere una cosa diversa nel mondo.
const COL = [0xffd21f, 0x2f6bff, 0xff5a1f, 0x1fd1a0, 0xe04fd0];
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, ...o });
function crackTex() { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#12141a'; g.lineWidth = 6; g.lineJoin = 'bevel';
  for (let i = 0; i < 9; i++) { let a = i / 9 * 6.28 + (i % 2) * 0.2, x = 128, y = 128; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { a += (k % 2 ? 0.5 : -0.5) * (i % 3 ? 1 : -1); x += Math.cos(a) * 34; y += Math.sin(a) * 34; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function paperTex() { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); for (const [r, f] of [[128, '#fff'], [112, '#12141a'], [100, '#fff'], [64, '#12141a'], [52, '#fff'], [20, '#12141a']]) { g.fillStyle = f; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export class Effects {
  constructor(scene, burst) {
    this.burst = burst; this.g = new THREE.Group(); scene.add(this.g); this.ex = null; this.rings = []; this.balls = []; this.f = new THREE.Vector3(0, 0, -1); this.anchor = new THREE.Vector3(); this.depth = 0; this.v = new THREE.Vector3();
    const ringG = new THREE.RingGeometry(0.92, 1, 48); ringG.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(ringG, basic(0xffffff, { transparent: true, depthWrite: false })); m.visible = false; scene.add(m); this.rings.push({ m, life: 0 }); }
    // SQUAT: catapulta
    const sq = this.squat = new THREE.Group(); this.plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 40), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
    this.coils = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 8, 32), new THREE.MeshLambertMaterial({ color: 0xffd21f })); m.rotation.x = Math.PI / 2; sq.add(m); return m; });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 18), new THREE.MeshLambertMaterial({ color: COL[0] })); sq.add(this.plate, this.ball); this.g.add(sq);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(this.ball.geometry, new THREE.MeshLambertMaterial({ color: COL[i] })); m.visible = false; scene.add(m); this.balls.push({ m, life: 0, v: 0 }); }
    // PIEGAMENTI: sfondi il pavimento
    const pu = this.pushup = new THREE.Group(); const tube = new THREE.CylinderGeometry(0.27, 0.27, 1, 40, 1, true); tube.translate(0, -0.5, 0);
    this.layers = Array.from({ length: 40 }, (_, i) => { const m = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: COL[i % COL.length], side: THREE.BackSide })); m.scale.y = 0.09; m.position.y = -0.09 * i; pu.add(m); return m; });
    const disc = new THREE.CircleGeometry(0.27, 40); disc.rotateX(-Math.PI / 2); this.cap = new THREE.Mesh(disc, basic(COL[0], { map: crackTex() })); pu.add(this.cap);
    const aim = new THREE.RingGeometry(0.94, 1, 48); aim.rotateX(-Math.PI / 2); this.aim = new THREE.Mesh(aim, basic(0xffffff)); pu.add(this.aim); this.g.add(pu);
    // ADDOMINALI: sfondi un bersaglio di carta salendo
    this.situp = new THREE.Group(); this.paper = new THREE.Mesh(new THREE.CircleGeometry(0.36, 40), basic(COL[0], { map: paperTex() })); const fr = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 10, 48), new THREE.MeshLambertMaterial({ color: 0xf4f1ea })); this.situp.add(this.paper, fr); this.g.add(this.situp);
    // PLANK: accendi il nucleo, un settore al secondo
    const pl = this.plank = new THREE.Group(); this.core = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), basic(0xffd21f)); pl.add(this.core); this.segs = []; this.g.add(pl); this.stop();
  }
  stop() { this.ex = null; for (const k of ['squat', 'pushup', 'situp', 'plank']) this[k].visible = false; }
  start(ex, head, q, goal) {
    this.stop(); this.ex = ex; this.n = 0; this.depth = 0; this.pop = 0; this[ex].visible = true; this.anchor.copy(head); this.dir(q, 1);
    if (ex === 'plank') { for (const s of this.segs) { this.plank.remove(s); s.geometry.dispose(); } const w = Math.PI * 2 / goal; this.segs = Array.from({ length: goal }, (_, i) => { const geo = new THREE.RingGeometry(0.13, 0.22, 6, 1, i * w + w * 0.12, w * 0.76); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, basic(0x3a3f50)); this.plank.add(m); return m; }); }
    if (ex === 'pushup') this.layers.forEach((l) => { l.visible = false; });
  }
  // direzione dei piedi/dello sguardo in orizzontale, anche da sdraiati
  dir(q, k) { const up = this.v.set(0, 1, 0).applyQuaternion(q).clone(), f = this.v.set(0, 0, -1).applyQuaternion(q).clone(); const x = f.x - up.x * Math.max(0, f.y), z = f.z - up.z * Math.max(0, f.y), l = Math.hypot(x, z); if (l > 0.2) { this.f.lerp(this.v.set(x / l, 0, z / l), k); this.f.normalize(); } }
  wave(x, y, z, r, col) { const o = this.rings.find((r) => r.life <= 0) || this.rings[0]; o.life = 1; o.r = r; o.m.position.set(x, y, z); o.m.material.color.setHex(col); }
  down() { if (this.ex !== 'pushup') return; const p = this.anchor, i = this.n++, c = COL[i % COL.length]; if (i < this.layers.length) this.layers[i].visible = true; this.burst(this.v.set(p.x, -0.09 * i + 0.02, p.z), c, [0, 1.2, 0], 18); this.wave(p.x, 0.015, p.z, 1.4, c); }
  rep() {
    const p = this.anchor, c = COL[this.n % COL.length];
    if (this.ex === 'squat') { const b = this.balls[this.n % 4]; b.m.material.color.setHex(c); b.m.position.copy(this.ballPos()); b.v = 8.5; b.life = 1; b.c = c; b.m.visible = true; this.n++; this.pop = 0.25; this.wave(b.m.position.x, 0.02, b.m.position.z, 1.6, c); }
    if (this.ex === 'situp') { this.burst(this.situp.position, c, [this.f.x * 2.5, 0.5, this.f.z * 2.5], 26); this.n++; this.pop = 0.35; }
  }
  second(ok) { if (this.ex === 'plank' && ok) this.wave(this.anchor.x, 0.015, this.anchor.z, 0.9, 0xffd21f); }
  ballPos() { const p = this.anchor; return new THREE.Vector3(p.x + this.f.x * 2.6, this.plateY + 0.24, p.z + this.f.z * 2.6); }
  update(dt, { head, q, level, time, ok, t }) {
    for (const r of this.rings) if (r.life > 0) { r.life -= dt * 1.5; r.m.visible = r.life > 0; r.m.scale.setScalar(0.25 + (1 - r.life) * r.r); r.m.material.opacity = Math.max(0, r.life); }
    for (const b of this.balls) if (b.life > 0) { b.m.position.y += b.v * dt; b.v -= 10 * dt; if (b.v < 1.5) { b.life = 0; b.m.visible = false; for (let i = 0; i < 2; i++) this.burst(b.m.position, i ? 0xffffff : b.c, [0, 0, 0], 22, 2); } }
    if (!this.ex) return; this.pop = Math.max(0, this.pop - dt);
    if (this.ex === 'squat') { const p = this.anchor; this.plateY = 0.22 + 0.65 * Math.max(0, Math.min(1, level)); this.squat.position.set(p.x + this.f.x * 2.6, 0, p.z + this.f.z * 2.6); this.plate.position.y = this.plateY; this.coils.forEach((c, i) => { c.position.y = (i + 0.5) / 6 * this.plateY; }); this.ball.position.y = this.plateY + 0.24; this.ball.visible = !this.pop; this.ball.material.color.setHex(COL[this.n % COL.length]); }
    if (this.ex === 'pushup') { const k = this.n ? 0.5 : 4; this.anchor.lerp(this.v.set(head.x, head.y, head.z), Math.min(1, dt * k)); this.pushup.position.set(this.anchor.x, 0.012, this.anchor.z); this.depth += (this.n * 0.09 - this.depth) * Math.min(1, dt * 14); this.cap.position.y = -Math.min(this.depth, 3.6); this.cap.material.color.setHex(COL[this.n % COL.length]); this.aim.scale.setScalar(0.28 + 0.3 * Math.max(0, level)); this.aim.material.color.setHex(level < 0.15 ? 0xffd21f : 0xffffff); }
    if (this.ex === 'situp') { if (head.y < 0.6) this.dir(q, Math.min(1, dt * 2)); this.anchor.lerp(head, Math.min(1, dt * (this.n ? 0.4 : 3))); this.situp.position.set(this.anchor.x + this.f.x * 1.15, 0.85, this.anchor.z + this.f.z * 1.15); this.situp.rotation.y = Math.atan2(-this.f.x, -this.f.z); this.paper.visible = !this.pop; this.paper.material.color.setHex(COL[this.n % COL.length]); this.situp.scale.setScalar(0.8 + 0.2 * Math.max(0, Math.min(1, level))); }
    if (this.ex === 'plank') { this.anchor.lerp(head, Math.min(1, dt * 2)); this.plank.position.set(this.anchor.x, 0.012, this.anchor.z); const on = Math.floor(time); this.segs.forEach((s, i) => s.material.color.setHex(i < on ? COL[Math.floor(i / 5) % COL.length] : 0x3a3f50)); const p = ok ? 1 + 0.25 * Math.sin(t * 6) : 0.5; this.core.scale.set(p, p * 0.4, p); this.core.material.color.setHex(ok ? 0xffd21f : 0x7a7f90); }
  }
}
