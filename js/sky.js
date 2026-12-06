import * as THREE from 'three';
import { glowTex, starTex, rng } from './textures.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const SKY_KEYS = [
  { t: 0.0,  zen: '#04060d', hor: '#0b1220', grd: '#05070a', sun: '#9db5e0' },
  { t: 4.6,  zen: '#0b1528', hor: '#1c2740', grd: '#05070a', sun: '#9db5e0' },
  { t: 6.1,  zen: '#2c3f63', hor: '#e29363', grd: '#0b0c11', sun: '#ffc79a' },
  { t: 7.4,  zen: '#3c6ca3', hor: '#d9c6b2', grd: '#191b1f', sun: '#fff0d6' },
  { t: 12.0, zen: '#2b6bb2', hor: '#b6d4e6', grd: '#1d2126', sun: '#fff8ea' },
  { t: 16.4, zen: '#3e70ad', hor: '#d9d5c8', grd: '#1a1c1f', sun: '#fff0cf' },
  { t: 17.8, zen: '#3b5f93', hor: '#ffb474', grd: '#14151a', sun: '#ffd0a0' },
  { t: 18.6, zen: '#2b335a', hor: '#ff6f43', grd: '#0e1016', sun: '#ff8a50' },
  { t: 19.4, zen: '#161b36', hor: '#7e3e50', grd: '#090b11', sun: '#c9716e' },
  { t: 20.4, zen: '#080d1c', hor: '#1b2238', grd: '#05070b', sun: '#7386b8' },
  { t: 22.5, zen: '#04060d', hor: '#0c1422', grd: '#04060a', sun: '#8ea8d8' },
  { t: 24.0, zen: '#04060d', hor: '#0b1220', grd: '#05070a', sun: '#9db5e0' },
];

function sampleKeys(t) {
  let a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (t >= SKY_KEYS[i].t && t <= SKY_KEYS[i + 1].t) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
  }
  const f = smooth(0, 1, (t - a.t) / Math.max(.001, b.t - a.t));
  return {
    zen: new THREE.Color(a.zen).lerp(new THREE.Color(b.zen), f),
    hor: new THREE.Color(a.hor).lerp(new THREE.Color(b.hor), f),
    grd: new THREE.Color(a.grd).lerp(new THREE.Color(b.grd), f),
    sun: new THREE.Color(a.sun).lerp(new THREE.Color(b.sun), f),
  };
}

const skyVert = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const skyFrag = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith, uHorizon, uGround, uSunColor;
uniform vec3 uSunDir, uMoonDir;
uniform float uNight, uTime, uCloud, uFlash, uWarm;

float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  float a = hash21(i), b = hash21(i+vec2(1.,0.)), c = hash21(i+vec2(0.,1.)), d = hash21(i+vec2(1.,1.));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, amp = 0.55;
  for(int i=0;i<4;i++){ v += noise(p)*amp; p = p*2.03 + 7.13; amp *= .5; }
  return v;
}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, .52));
  if(d.y < 0.0) col = mix(uHorizon, uGround, clamp(-d.y*2.5, 0.0, 1.0));

  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 700.0)*3.4 + pow(sd, 36.0)*.28 + pow(sd, 8.0)*.06) * (1.0 - uNight*.82);

  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(.72,.82,1.0) * (smoothstep(.99955,.99985,md)*1.7 + pow(md, 160.0)*.09) * uNight;
  if(md > .9995) col = mix(col, vec3(.92,.95,1.), smoothstep(.9995,.99975,md)*uNight*.8);

  if(d.y > -0.02){
    vec2 p = d.xz / (d.y + .16) * 1.35;
    p += vec2(uTime*.006, uTime*.0025);
    float n = fbm(p * 1.15);
    n = smoothstep(.44, .82, n);
    float band = smoothstep(-.02, .18, d.y) * (1.0 - smoothstep(.55, .95, d.y));
    float cover = n * uCloud * (0.45 + band*.55);
    vec3 cloudCol = mix(vec3(.06,.07,.10), uSunColor, uWarm*.65);
    cloudCol = mix(cloudCol, vec3(.55,.6,.7), .18);
    col = mix(col, cloudCol, cover*.8);
  }

  col += uFlash * vec3(.55,.66,.95) * (0.5 + h);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene, renderer, opts = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = opts.time ?? 18.7;
    this.weatherMode = opts.weather ?? 'rain';
    this.rainTarget = this._weatherAmount(this.weatherMode);
    this.rainAmount = this.rainTarget;
    this.quality = opts.quality || 'high';
    this.night = 0;
    this.dusk = 0;
    this.sunElev = 0;
    this.flash = 0;
    this.thunderPending = false;
    this.lightningTimer = 5 + Math.random() * 8;
    this.envTimer = 0;
    this.elapsed = 0;
    this.rand = rng(155);

    scene.fog = new THREE.FogExp2(0x101724, .0018);

    /* ---------- sky dome ---------- */
    this.skyGroup = new THREE.Group();
    scene.add(this.skyGroup);

    this.uniforms = {
      uZenith: { value: new THREE.Color('#2b335a') },
      uHorizon: { value: new THREE.Color('#ff6f43') },
      uGround: { value: new THREE.Color('#0e1016') },
      uSunColor: { value: new THREE.Color('#ff8a50') },
      uSunDir: { value: new THREE.Vector3(0, -0.2, -1) },
      uMoonDir: { value: new THREE.Vector3(0, 0.2, 1) },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uCloud: { value: .3 },
      uFlash: { value: 0 },
      uWarm: { value: .5 },
    };
    const skyGeo = new THREE.SphereGeometry(1500, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.renderOrder = -100;
    this.skyMesh.frustumCulled = false;
    this.skyGroup.add(this.skyMesh);

    /* ---------- stars ---------- */
    const starN = 900;
    const sp = new Float32Array(starN * 3);
    const sc = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const a = this.rand() * Math.PI * 2;
      const y = Math.pow(this.rand(), .55) * .96 + .02;
      const r = Math.sqrt(1 - y * y);
      sp[i * 3] = Math.cos(a) * r * 1200;
      sp[i * 3 + 1] = y * 1200;
      sp[i * 3 + 2] = Math.sin(a) * r * 1200;
      const c = .6 + this.rand() * .4;
      sc[i * 3] = c * .85; sc[i * 3 + 1] = c * .9; sc[i * 3 + 2] = c;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.starMat = new THREE.PointsMaterial({
      map: starTex, size: 2.6, sizeAttenuation: false, transparent: true,
      opacity: 0, vertexColors: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.renderOrder = -99;
    this.skyGroup.add(this.stars);

    /* ---------- sun / moon glow sprites ---------- */
    const sunMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffcf9a, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    this.sunSprite = new THREE.Sprite(sunMat);
    this.sunSprite.scale.set(230, 230, 1);
    this.sunSprite.renderOrder = -98;
    this.skyGroup.add(this.sunSprite);

    const moonMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xcfe0ff, transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    this.moonSprite = new THREE.Sprite(moonMat);
    this.moonSprite.scale.set(100, 100, 1);
    this.skyGroup.add(this.moonSprite);

    /* ---------- lights ---------- */
    this.hemi = new THREE.HemisphereLight(0x8ba6c9, 0x14161a, .8);
    scene.add(this.hemi);
    this.dir = new THREE.DirectionalLight(0xffd7a4, 1.6);
    this.dir.castShadow = true;
    this.dir.shadow.mapSize.set(2048, 2048);
    this.dir.shadow.camera.near = 2;
    this.dir.shadow.camera.far = 420;
    this.dir.shadow.camera.left = -80;
    this.dir.shadow.camera.right = 80;
    this.dir.shadow.camera.top = 80;
    this.dir.shadow.camera.bottom = -80;
    this.dir.shadow.bias = -0.0006;
    this.dir.shadow.normalBias = .035;
    scene.add(this.dir);
    scene.add(this.dir.target);
    this.ambient = new THREE.AmbientLight(0x5a6d8a, .22);
    scene.add(this.ambient);

    /* ---------- rain ---------- */
    this.maxDrops = 2000;
    this.dropData = [];
    this.rainGroup = new THREE.Group();
    scene.add(this.rainGroup);
    const rp = new Float32Array(this.maxDrops * 6);
    const rr = rng(88);
    for (let i = 0; i < this.maxDrops; i++) {
      this.dropData.push({
        x: (rr() - .5) * 64,
        y: rr() * 34,
        z: (rr() - .5) * 64,
        v: 34 + rr() * 26,
        l: .5 + rr() * .8,
      });
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xa9c4d8, transparent: true, opacity: 0, depthWrite: false, fog: false,
    });
    this.rain = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 8;
    this.rainGroup.add(this.rain);
    this.setQuality(this.quality);

    /* init */
    this.applyTime();
    this.updateEnv(true);
  }

  _weatherAmount(mode) { return mode === 'storm' ? 1 : mode === 'rain' ? .58 : 0; }

  setQuality(q) {
    this.quality = q;
    const high = q === 'high', low = q === 'low';
    this.rainCount = low ? 420 : q === 'medium' ? 1000 : 2000;
    this.rainGeo.setDrawRange(0, this.rainCount * 2);
    this.dir.castShadow = !low;
    this.dir.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
    this.starMat.size = low ? 2 : 2.6;
    if (this.dir.shadow.map) { this.dir.shadow.map.dispose(); this.dir.shadow.map = null; }
    if (this.sunSprite) this.sunSprite.visible = !low;
  }

  setTime(hours) {
    this.time = ((hours % 24) + 24) % 24;
    this.applyTime();
    this.updateEnv(true);
  }

  setWeather(mode, instant = false) {
    this.weatherMode = mode;
    this.rainTarget = this._weatherAmount(mode);
    if (instant) this.rainAmount = this.rainTarget;
    this.lightningTimer = 2 + Math.random() * 6;
    this.updateEnv(true);
  }

  get isNight() { return this.night > .55; }

  applyTime() {
    const angle = (this.time - 6) / 12 * Math.PI;
    this.sunElev = Math.sin(angle);
    const sunDir = new THREE.Vector3(Math.cos(angle) * .82, this.sunElev, .38).normalize();
    this.sunDir = sunDir;
    this.moonDir = sunDir.clone().multiplyScalar(-1);

    const c = sampleKeys(this.time);
    this.colors = c;
    this.night = clamp(1 - smooth(-.08, .26, this.sunElev), 0, 1);
    this.dusk = clamp(1 - Math.abs(this.sunElev + .02) / .34, 0, 1) * (this.time > 12 ? 1 : .5);
    this.day = 1 - this.night;

    this.uniforms.uZenith.value.copy(c.zen);
    this.uniforms.uHorizon.value.copy(c.hor);
    this.uniforms.uGround.value.copy(c.grd);
    this.uniforms.uSunColor.value.copy(c.sun);
    this.uniforms.uSunDir.value.copy(sunDir);
    this.uniforms.uMoonDir.value.copy(this.moonDir);
    this.uniforms.uNight.value = this.night;
    this.uniforms.uWarm.value = clamp(this.dusk + .15, 0, 1);

    this.sunSprite.position.copy(sunDir).multiplyScalar(1150);
    this.moonSprite.position.copy(this.moonDir).multiplyScalar(1100);
    this.sunSprite.material.color.copy(c.sun);
    this.sunSprite.material.opacity = clamp(this.sunElev * 2.4, 0, .95);
    this.sunSprite.visible = this.sunElev > -.1 && this.quality !== 'low';
    this.moonSprite.material.opacity = this.night * .65;
    this.starMat.opacity = Math.pow(this.night, 1.2) * .8;

    /* lighting */
    const night = this.night;
    const isMoon = this.sunElev < 0;
    const dirVector = isMoon ? this.moonDir : sunDir;
    this.dir.color.copy(isMoon ? new THREE.Color('#8fa9dd') : c.sun);
    this.dir.intensity = isMoon ? (.18 + night * .36) : clamp(this.sunElev, 0, 1) * 2.3 + .15;
    this.hemi.color.copy(isMoon ? new THREE.Color('#40527a') : c.zen).lerp(new THREE.Color('#ffffff'), .12);
    this.hemi.groundColor.set(isMoon ? 0x101218 : 0x242118);
    this.hemi.intensity = isMoon ? .48 : .35 + clamp(this.sunElev, 0, 1) * .9;
    this.ambient.intensity = .1 + night * .16;
    this.ambient.color.copy(isMoon ? new THREE.Color('#6679a5') : new THREE.Color('#8ea5c0'));

    /* fog */
    const fogCol = c.hor.clone().lerp(c.zen, .55);
    if (this.rainAmount > .02) fogCol.lerp(new THREE.Color('#141b26'), this.rainAmount * .45);
    this.scene.fog.color.copy(fogCol);
    this.scene.fog.density = .00165 + this.rainAmount * .0019 + night * .00055;

    this.renderer.toneMappingExposure = 1.02 + night * .2 + this.rainAmount * .05;
  }

  updateEnv(force = false) {
    if (!force && this.envTimer < 16) return;
    this.envTimer = 0;
    const c = this.colors || sampleKeys(this.time);
    const w = 512, h = 256;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, h * .62);
    g.addColorStop(0, '#' + c.zen.getHexString());
    g.addColorStop(.7, '#' + c.hor.getHexString());
    g.addColorStop(1, '#' + c.hor.getHexString());
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * .62);
    ctx.fillStyle = '#' + c.grd.getHexString(); ctx.fillRect(0, h * .62, w, h * .38);
    /* sun blob */
    const a = Math.atan2(this.sunDir.z, this.sunDir.x);
    const sx = ((a / (Math.PI * 2)) + .5) * w;
    const sy = (1 - (this.sunElev * .5 + .5)) * h * .62;
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 70);
    const sc = '#' + c.sun.getHexString();
    sg.addColorStop(0, sc); sg.addColorStop(.25, sc + 'aa'); sg.addColorStop(1, sc + '00');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h * .62);
    /* horizon city glow */
    if (this.night > .2) {
      const hg = ctx.createLinearGradient(0, h * .45, 0, h * .64);
      hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(1, `rgba(120,90,80,${this.night * .4})`);
      ctx.fillStyle = hg; ctx.fillRect(0, h * .45, w, h * .2);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const old = this.envTex;
    this.envTex = tex;
    this.scene.environment = tex;
    if (old) old.dispose();
    this.renderer.toneMappingExposure = 1.02 + this.night * .2;
  }

  consumeThunder() {
    if (this.thunderPending) { this.thunderPending = false; return true; }
    return false;
  }

  update(dt, camera, focus, elapsed) {
    this.elapsed += dt;
    this.time = (this.time + dt * .021) % 24;
    this.envTimer += dt;
    this.applyTime();
    this.updateEnv(false);

    this.skyGroup.position.set(camera.position.x, 0, camera.position.z);
    this.uniforms.uTime.value = this.elapsed;
    this.uniforms.uCloud.value = .18 + this.rainAmount * .78;
    this.uniforms.uFlash.value = this.flash * .7;

    /* weather blend */
    this.rainAmount += (this.rainTarget - this.rainAmount) * Math.min(1, dt * .45);
    this.rainMat.opacity = this.rainAmount * .38;
    this.rain.visible = this.rainAmount > .015;
    this.rainGroup.position.set(camera.position.x, 0, camera.position.z);

    if (this.rain.visible) {
      const count = this.rainCount;
      const pos = this.rainGeo.attributes.position.array;
      const wind = this.rainAmount * .12;
      for (let i = 0; i < count; i++) {
        const d = this.dropData[i];
        d.y -= d.v * dt;
        d.x += wind * d.v * dt;
        d.z += wind * .4 * d.v * dt;
        if (d.y < 0) {
          d.y = 28 + this.rand() * 12;
          d.x = (this.rand() - .5) * 64;
          d.z = (this.rand() - .5) * 64;
        }
        if (d.x > 34) d.x -= 68; if (d.x < -34) d.x += 68;
        if (d.z > 34) d.z -= 68; if (d.z < -34) d.z += 68;
        const i6 = i * 6;
        pos[i6] = d.x; pos[i6 + 1] = d.y; pos[i6 + 2] = d.z;
        pos[i6 + 3] = d.x - wind * d.l * 2.4; pos[i6 + 4] = d.y + d.l; pos[i6 + 5] = d.z - wind * d.l;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    /* lightning */
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4.5);
    if (this.rainAmount > .7) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 6 + Math.random() * 12;
        this.flash = .55 + Math.random() * .45;
        this.thunderPending = true;
        this.ambient.intensity = 1.4;
      }
    }
    if (this.ambient.intensity > .05 && this.flash <= 0 && this.ambient.intensity > (this.night > .5 ? .3 : 1.2)) {
      this.ambient.intensity = .1 + this.night * .16;
    }

    /* shadow rig follows focus */
    if (focus) {
      const dv = this.sunElev < 0 ? this.moonDir : this.sunDir;
      this.dir.position.set(focus.x + dv.x * 180, Math.max(6, dv.y * 180 + 20), focus.z + dv.z * 180);
      this.dir.target.position.set(focus.x, 0, focus.z);
      this.dir.target.updateMatrixWorld();
    }
  }

  /* convenience for world materials */
  get lampOn() { return this.night; }
}
