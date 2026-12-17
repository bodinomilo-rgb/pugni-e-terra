import * as THREE from 'three';
// Sfondo che segue la musica: cupola colorata + barre da equalizzatore. Pulsa sul posto, non scorre: scorrere darebbe nausea.
export class Stage {
  constructor(scene) {
    this.u = { uA: { value: new THREE.Color(0x7a1fd1) }, uB: { value: new THREE.Color(0xd11f8a) }, uC: { value: new THREE.Color(0x2a0a4a) }, uBeat: { value: 0 }, uEn: { value: 0 }, uT: { value: 0 }, uLook: { value: 0 }, uAl: { value: 0 }, uFloor: { value: 1 }, uYaw: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(30, 48, 32), new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 uA,uB,uC; uniform float uBeat,uEn,uT,uLook,uAl,uFloor;
      float band(float x,float w){ float f=abs(fract(x)-.5)*2.; return smoothstep(1.-w-.06,1.-w+.06,f); }
      void main(){ vec3 n=normalize(d); float az=atan(n.x,-n.z), el=asin(clamp(n.y,-1.,1.)); float an=acos(clamp(-n.z,-1.,1.)); float ro=atan(n.y,n.x); float p=0.;
        float w=.18+.35*uEn+.18*uBeat;
        if(uLook<.5) p=band(an*2.6-uT*.12,w);
        else if(uLook<1.5) p=band(ro*12./6.28318+uT*.02,w);
        else if(uLook<2.5){ vec2 g=vec2(az*24./6.28318,el*4.2+uT*.03); g.x+=.5*mod(floor(g.y),2.); vec2 q=fract(g)-.5; float r=.12+.22*uEn+.12*uBeat; p=1.-smoothstep(r-.05,r+.05,length(q)); }
        else p=band(el*2.4+.28*sin(az*4.+uT*.5)+.1*uBeat,w);
        float calm=smoothstep(.12,.75,an);                       // davanti resta scuro: li' arrivano i bersagli
        vec3 c=mix(uC*.5,mix(uA,uB,clamp(.5+.5*sin(az+uT*.15)+.25*uBeat,0.,1.)),p*calm*(.35+.45*uEn+.2*uBeat));
        float fl=smoothstep(-.12,.02,n.y); float al=uAl*mix(uFloor,1.,fl); c*=mix(.35,1.,fl);
        gl_FragColor=vec4(c,al); 
        #include <colorspace_fragment>
      }` }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    this.N = 44; this.mat = new THREE.MeshBasicMaterial({ transparent: true }); this.bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 1, 0.34), this.mat, this.N); this.bars.frustumCulled = false; scene.add(this.bars);
    this.h = new Float32Array(this.N); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.alpha = 0; this.env = 0; this.colSong = null;
  }
  song(ch) { this.u.uA.value.setHex(ch.pal[0]); this.u.uB.value.setHex(ch.pal[1]); this.u.uC.value.setHex(ch.pal[2]); this.u.uLook.value = ch.look; const c = new THREE.Color(); for (let i = 0; i < this.N; i++) this.bars.setColorAt(i, c.copy(this.u.uA.value).lerp(this.u.uB.value, 0.5 - 0.5 * Math.cos(i / this.N * Math.PI * 4))); this.bars.instanceColor.needsUpdate = true; }
  // beat: 0..1 decadimento dopo ogni battito; en: energia; bins: spettro o null
  update(dt, { beat, en, alpha, floor, center, yaw, bins }) {
    const u = this.u, k = Math.min(1, dt * 2.5); this.alpha += (alpha - this.alpha) * k; this.env += (en - this.env) * Math.min(1, dt * 3);
    u.uT.value += dt; u.uBeat.value = beat; u.uEn.value = this.env; u.uAl.value = this.alpha; u.uFloor.value = floor; this.dome.visible = this.alpha > 0.01; this.bars.visible = this.alpha > 0.03;
    this.dome.position.copy(center); this.dome.rotation.y = yaw; this.mat.opacity = Math.min(1, this.alpha * 1.1);
    for (let i = 0; i < this.N; i++) { const s = i < this.N / 2 ? i : this.N - 1 - i; const v = bins ? bins[2 + Math.floor(Math.pow(s / (this.N / 2), 1.5) * 70)] / 255 : (0.25 + 0.75 * Math.abs(Math.sin(s * 1.7 + Math.floor(u.uT.value * 2)))) * (0.3 + 0.7 * beat);
      this.h[i] += (v - this.h[i]) * Math.min(1, dt * (v > this.h[i] ? 25 : 6)); const a = (i + 0.5) / this.N * Math.PI * 2 + yaw, H = 0.15 + this.h[i] * (0.8 + 1.9 * this.env) * (0.35 + 0.65 * Math.min(1, Math.abs(Math.PI - ((i + 0.5) / this.N * Math.PI * 2)) < 0.45 ? 0.2 : 1));
      this.q.setFromAxisAngle(Y, a); this.m.compose(V.set(center.x + Math.sin(a) * 7, H / 2, center.z + Math.cos(a) * 7), this.q, S.set(1, H, 1)); this.bars.setMatrixAt(i, this.m); }
    this.bars.instanceMatrix.needsUpdate = true;
  }
}
const Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3();
