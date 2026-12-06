import * as THREE from 'three';
import { Sky } from './sky.js';
import { City } from './city-core.js';
import { Traffic } from './traffic.js';
import { Car } from './car.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { GameUI } from './ui.js';
import { CARS, WORLD, districtAt } from './config.js';
import { skidTex, glowTex } from './textures.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const SPAWN = { x: 0, z: 155, heading: Math.PI };
const STAGE = { x: 177, z: -59 };
const CAMERA_NAMES = ['CHASE', 'CLOSE', 'HOOD', 'INTERIOR'];
const TIME_PRESETS = [8.5, 13, 18.65, 22.5];

class Game {
  constructor() {
    this.ui = new GameUI(this);
    this.save = this.ui.save;
    this.audio = new AudioEngine();
    this.state = 'boot';
    this.clock = new THREE.Clock();
    this.animTime = 0;
    this.elapsed = 0;
    this.cameraMode = 0;
    this.titleAngle = 2.3;
    this.garageAngle = 2.2;
    this.garageRadius = 8.4;
    this.garageHeight = 2.35;
    this.garageHeading = 2.2;
    this.garageAutoRotate = true;
    this.lookBackTimer = 0;
    this.driftScore = 0;
    this.driftIdle = 0;
    this.objectiveTimer = 14;
    this.saveAccum = 0;
    this.fpsAccum = 0; this.fpsFrames = 0; this.fps = 60;
    this.quality = 'medium';
    this.pixelBudget = 1.25;
    this.camTarget = new THREE.Vector3(0, 1, 150);
    this.camShake = new THREE.Vector3();
    this._lastSkid = [new THREE.Vector3(1e9, 0, 1e9), new THREE.Vector3(1e9, 0, 1e9)];
    this._smokeClock = 0;
    this._prevState = 'title';
    this._prevTransform = null;
    this._rainMist = 0;
    this.cameraInterior = false;

    this.bindGlobal();

    this.boot().catch(err => {
      console.error(err);
      const l = document.querySelector('#loader-label');
      if (l) l.textContent = 'FAILED TO START — ' + (err && err.message ? err.message : 'UNKNOWN');
      const p = document.querySelector('#loader-pct');
      if (p) p.textContent = '!';
    });
  }

  /* ============================================================ */
  async boot() {
    const ui = this.ui;
    ui.setLoad(.05, 'STARTING ENGINE');
    await frame();

    this.initRenderer();
    ui.setLoad(.14, 'CALIBRATING CAMERA');
    await frame();

    this.sky = new Sky(this.scene, this.renderer, {
      time: this.save.time, weather: this.save.weather, quality: this.quality,
    });
    ui.setLoad(.28, 'RAISING THE SKYLINE');
    await frame();

    try { await document.fonts.ready; } catch (e) {}
    await frame();

    ui.setLoad(.34, 'PAVING THE STREETS');
    await frame();

    this.city = new City(this.scene);
    this.world = { city: this.city };
    ui.setLoad(.66, 'TUNING THE MACHINE');
    await frame();

    this.createCar();
    ui.setLoad(.8, 'WAKING THE CITY');
    await frame();

    this.traffic = new Traffic(this.scene, this.city, this.car, { count: this.isMobile() ? 26 : 32 });
    ui.setLoad(.9, 'POLISHING THE PAINT');
    await frame();

    this.setupStage();
    this.setupFX();
    this.setupInput();
    this.bindGarageDrag();

    this.setQuality(this.save.settings.quality);
    this.audio.setVolume(this.save.settings.volume / 100);
    this.audio.setMuted(!!this.save.settings.muted);
    ui.setMuteIcon(!!this.save.settings.muted);

    this.placeCameraTitle(true);
    ui.setLoad(1, 'READY TO RIDE');
    await wait(450);

    ui.hideLoader();
    this.goTitle(true);
    this.state = 'title';
    this.clock.start();
    this.loop();
  }

  initRenderer() {
    const canvas = document.querySelector('#scene');
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance',
      stencil: false, alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));

    this.scene = new THREE.Scene();
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, .25, 2800);
    this.camera.position.set(16, 12, 172);

    window.addEventListener('resize', () => this.onResize());
    this.onResize();
  }

  onResize() {
    if (!this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  isMobile() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer:coarse)').matches;
  }

  /* ============================================================ */
  createCar() {
    const def = CARS.find(c => c.id === this.save.current) || CARS[0];
    const custom = this.ui.customFor(def.id);
    const old = this.car;
    const car = new Car(this.scene, def, custom);
    car.onShift = () => this.audio.shift();
    car.resetAt(SPAWN.x, SPAWN.z, SPAWN.heading);
    this.car = car;
    if (old) old.dispose();
    if (this.traffic) this.traffic.player = car;
    this.def = def;
    if (this.state === 'garage') this.placeCarOnStage();
  }

  setCar(id) {
    const def = CARS.find(c => c.id === id);
    if (!def) return;
    const prev = this.car;
    const heading = prev ? prev.heading : SPAWN.heading;
    const pos = prev ? prev.position.clone() : new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
    // keep the car where it is on screen
    this.save.current = id;
    const oldPos = { x: pos.x, z: pos.z };
    const custom = this.ui.customFor(def.id);
    const car = new Car(this.scene, def, custom);
    car.onShift = () => this.audio.shift();
    car.resetAt(oldPos.x, oldPos.z, heading);
    car.velocity.set(0, 0, 0);
    this.car = car;
    this.def = def;
    if (this.traffic) this.traffic.player = car;
    if (prev) prev.dispose();
    if (this.state === 'garage') this.placeCarOnStage();
    else if (this.state === 'title') { car.resetAt(SPAWN.x, SPAWN.z, SPAWN.heading); }
  }

  onCustomChanged() {
    if (!this.car) return;
    const def = CARS.find(c => c.id === this.save.current) || this.def;
    this.car.setCustom(this.ui.customFor(def.id));
    this.car.model.setNeonStrength(.8);
    if (this.cameraInterior) this.car.model.setGlassHidden(true);
  }

  /* ============================================================ */
  setupStage() {
    const g = new THREE.Group();
    g.position.set(STAGE.x, 0, STAGE.z);
    g.visible = false;

    const discMat = new THREE.MeshStandardMaterial({ color: 0x14181d, metalness: .65, roughness: .3, envMapIntensity: 1.1 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 9, .18, 48), discMat);
    disc.position.y = .09; disc.receiveShadow = true;
    g.add(disc);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff5b21, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8.35, .04, 6, 72), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = .19;
    g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.2, .02, 6, 60), new THREE.MeshBasicMaterial({ color: 0x59f5c6, toneMapped: false }));
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = .2;
    g.add(ring2);

    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 17),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0x223044, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    pool.rotation.x = -Math.PI / 2; pool.position.y = .21;
    g.add(pool);

    this.stageLights = [];
    const mkSpot = (x, z, color, intensity) => {
      const sp = new THREE.SpotLight(color, 0, 34, .52, .55, 1.1);
      sp.position.set(x, 9, z);
      sp.target.position.set(0, .6, 0);
      g.add(sp); g.add(sp.target);
      sp.userData.on = intensity;
      this.stageLights.push(sp);
      return sp;
    };
    mkSpot(5.5, 5.5, 0xfff0d6, 260);
    mkSpot(-5.5, -5, 0xbfd6ff, 200);
    mkSpot(-5.5, 5.5, 0xff8a50, 170);

    const main = new THREE.PointLight(0xffd9b0, 0, 26, 2);
    main.position.set(0, 8, 0);
    main.userData.on = 55;
    g.add(main);
    this.stageLights.push(main);

    this.stageGroup = g;
    this.scene.add(g);
  }

  placeCarOnStage() {
    if (!this.car) return;
    this.car.resetAt(STAGE.x, STAGE.z, this.garageHeading);
    this.car.position.y = .19;
    this.car.velocity.set(0, 0, 0);
    this.car.yawRate = 0;
    this.car.body.rotation.set(0, 0, 0);
    this.car.model.setGlassHidden(false);
    this.car.model.setNeonStrength(.85);
    this.car.model.setHeadlights(true, 0);
  }

  /* ============================================================ */
  setupFX() {
    // skid marks
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: skidTex, transparent: true, opacity: .6, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, color: 0x000000,
    });
    this.skidMat = mat;
    this.skids = new THREE.InstancedMesh(geo, mat, 480);
    this.skids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skids.frustumCulled = false;
    this.skids.renderOrder = 2;
    const m = new THREE.Matrix4();
    m.makeScale(0, 0, 0);
    for (let i = 0; i < 480; i++) this.skids.setMatrixAt(i, m);
    this.skids.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skids);
    this.skidIdx = 0;
    this.skidDummy = new THREE.Object3D();

    // drift smoke
    this.smokes = [];
    for (let i = 0; i < 22; i++) {
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xd6dde2, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.NormalBlending, toneMapped: false,
      }));
      spr.visible = false;
      this.scene.add(spr);
      this.smokes.push({ spr, life: 0, max: 1, vy: 0, vx: 0, vz: 0 });
    }
    this.smokeIdx = 0;

    // dust/spray ground ring under car for off-road
    this.dust = this.smokes;
  }

  setupInput() {
    this.input = new Input({ onAction: (a) => this.onAction(a) });
  }

  bindGlobal() {
    window.addEventListener('keydown', (e) => {
      // keep page navigation keys from breaking the game
      if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
    }, { passive: false });
  }

  bindGarageDrag() {
    const cv = this.renderer.domElement;
    let drag = false, lastX = 0, lastY = 0;
    cv.addEventListener('pointerdown', (e) => {
      if (this.state !== 'garage') return;
      if (e.clientX > window.innerWidth * 0.58) return;
      drag = true; lastX = e.clientX; lastY = e.clientY;
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag || this.state !== 'garage') return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      this.garageAngle -= dx * .008;
      this.garageHeight = clamp(this.garageHeight - dy * .012, 1.1, 5.5);
    });
    const end = () => { drag = false; };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => {
      if (this.state !== 'garage') return;
      e.preventDefault();
      this.garageRadius = clamp(this.garageRadius + e.deltaY * .006, 5, 13);
    }, { passive: false });
  }

  /* ============================================================ */
  onAction(a) {
    switch (a) {
      case 'camera': this.toggleCamera(); break;
      case 'garage':
        if (this.state === 'garage') this.exitGarage();
        else if (this.state === 'driving') this.openGarage();
        else if (this.state === 'title') this.openGarage('title');
        break;
      case 'time': this.cycleTime(); break;
      case 'pause':
        if (this.state === 'paused') this.ui.closePause();
        else if (this.state === 'driving') this.ui.openPause();
        break;
      case 'reset': this.resetCar(); break;
      case 'mute': this.toggleMute(); break;
      case 'lookback': this.lookBackTimer = 1.6; break;
    }
  }

  /* ============================================================ */
  goTitle(fresh = false) {
    if (!this.sky) return;
    this.state = 'title';
    this.cameraMode = 0;
    this.driftScore = 0;
    this.titleAngle = this.car ? this.car.heading + 1.1 : 2.3;
    this.ui.showTitle();
    this.ui.refreshWallet();
    this.ui.dom.pause.classList.add('hidden');
    this.ui.dom.settings.classList.add('hidden');
    this.ui.dom.garage.classList.add('hidden');
    if (this.car) {
      this.car.resetAt(SPAWN.x, SPAWN.z, SPAWN.heading);
      this.car.model.setGlassHidden(false);
      this.car.model.setHeadlights(false, this.sky.rainAmount);
    }
    if (this.sky) this.sky.setWeather(this.save.weather, true);
    this.placeCameraTitle(true);
  }

  startGame() {
    if (!this.sky) return;
    this.audio.resume();
    this.audio.setMuted(!!this.save.settings.muted);
    this.audio.setVolume(this.save.settings.volume / 100);
    if (this.save.settings.muted) this.ui.setMuteIcon(true);
    this.ui.hideTitle();
    this.ui.showHUD();
    this.ui.refreshTouchVisibility();
    this.ui.dom.garage.classList.add('hidden');
    this.ui.dom.pause.classList.add('hidden');
    this.ui.dom.settings.classList.add('hidden');
    this.stageGroup.visible = false;
    this.stageLights.forEach(l => l.intensity = 0);
    this.car.resetAt(SPAWN.x, SPAWN.z, SPAWN.heading);
    this.car.model.setGlassHidden(false);
    this.car.model.setHeadlights(true, this.sky.rainAmount);
    this.cameraInterior = false;
    this.cameraMode = 0;
    this.state = 'driving';
    this.driftScore = 0;
    this.objectiveTimer = 14;
    this.camTarget.set(SPAWN.x, 1, SPAWN.z - 5);
    this.ui.toast('<b>APEX STREET</b> — THE CITY IS YOURS', 'good');
    this.ui.popup('GO', 'mint');
    this.audio.confirm();
  }

  openGarage(from) {
    if (this.state === 'garage' || !this.car) return;
    this.audio.resume();
    this.audio.setMuted(!!this.save.settings.muted);
    this._prevState = this.state;
    this._prevTransform = { x: this.car.position.x, z: this.car.position.z, heading: this.car.heading };
    this.state = 'garage';
    this.ui.buildGarage();
    this.ui.dom.garage.classList.remove('hidden');
    this.ui.dom.title.classList.add('hidden');
    this.ui.dom.pause.classList.add('hidden');
    this.ui.dom.hud.classList.add('hidden');
    this.ui.dom.touch.classList.add('hidden');
    this.garageHeading = this.car.heading;
    this.garageAngle = this.car.heading + .55;
    this.garageRadius = 8.2;
    this.garageHeight = 1.55;
    this.placeCarOnStage();
    this.stageGroup.visible = true;
    this.stageLights.forEach(l => l.intensity = l.userData.on || 0);
    this.ui.refreshWallet();
    this.audio.confirm();
  }

  exitGarage(drive = false) {
    if (this.state !== 'garage') return;
    this.ui.dom.garage.classList.add('hidden');
    this.stageGroup.visible = false;
    this.stageLights.forEach(l => l.intensity = 0);
    this.save.time = this.sky.time;
    this.ui.persist();
    this.car.model.setGlassHidden(false);
    this.cameraInterior = false;
    if (drive) {
      const prev = this._prevTransform;
      const wasDriving = this._prevState === 'driving';
      this.startGame();
      if (wasDriving && prev) {
        this.car.resetAt(prev.x, prev.z, prev.heading);
        this.camTarget.set(prev.x, 1, prev.z);
      }
      return;
    }
    if (this._prevState === 'driving' && this._prevTransform) {
      this.car.resetAt(this._prevTransform.x, this._prevTransform.z, this._prevTransform.heading);
      this.state = 'driving';
      this.ui.showHUD();
      this.car.model.setHeadlights(true, this.sky.rainAmount);
      this.camTarget.set(this.car.position.x, 1, this.car.position.z);
      this.ui.toast('BACK ON THE STREETS', 'good');
    } else {
      this.state = 'title';
      this.ui.showTitle();
      this.placeCameraTitle(true);
      if (this.car) this.car.resetAt(SPAWN.x, SPAWN.z, SPAWN.heading);
    }
  }

  resetCar() {
    if (this.state !== 'driving') return;
    let bestX = 0, bestZ = 0, bx = 1e9, bz = 1e9;
    for (const c of this.city.roadCoords) {
      const dx = Math.abs(c - this.car.position.x), dz = Math.abs(c - this.car.position.z);
      if (dx < bx) { bx = dx; bestX = c; }
      if (dz < bz) { bz = dz; bestZ = c; }
    }
    this.car.resetAt(bestX, bestZ, this.car.heading);
    this.driftScore = 0;
    this.ui.toast('VEHICLE RESET', 'good');
    this.audio.confirm();
  }

  pause() {
    if (this.state === 'driving') { this._resumeState = 'driving'; this.state = 'paused'; }
  }
  resume() {
    if (this.state === 'paused') { this.state = this._resumeState || 'driving'; }
  }

  /* ============================================================ */
  setTime(h) {
    this.save.time = h;
    if (this.sky) this.sky.setTime(h);
    this.ui.setSegment('#set-time', h);
    this.ui.persist();
  }

  cycleTime() {
    let idx = 0;
    for (let i = 0; i < TIME_PRESETS.length; i++) {
      if (this.sky.time >= TIME_PRESETS[i] - .15) idx = i;
    }
    const next = TIME_PRESETS[(idx + 1) % TIME_PRESETS.length];
    this.sky.setTime(next);
    this.save.time = next;
    this.ui.persist();
    this.ui.toast(`TIME SET · <b>${this.ui.fmtTime(next)}</b>`, 'good');
    this.audio.click();
  }

  setWeather(mode) {
    this.save.weather = mode;
    if (this.sky) this.sky.setWeather(mode, false);
    this.ui.setSegment('#set-weather', mode);
    this.ui.persist();
    this.ui.toast(`WEATHER · <b>${this.ui.weatherLong(mode)}</b>`, 'good');
    this.audio.click();
  }

  setQuality(q) {
    this.save.settings.quality = q;
    let actual = 'medium';
    if (q === 'low' || q === 'high') actual = q;
    else actual = this.isMobile() ? 'low' : 'medium';
    this.quality = actual;
    const pr = actual === 'low' ? 1 : actual === 'medium' ? 1.25 : Math.min(window.devicePixelRatio || 1, 1.75);
    this.pixelBudget = pr;
    if (this.renderer) this.renderer.setPixelRatio(pr);
    if (this.sky) this.sky.setQuality(actual);
    this.ui.setSegment('#set-quality', q);
    this.ui.persist();
    this.onResize();
  }

  setVolume(v) {
    this.audio.resume();
    this.audio.setVolume(v);
  }

  setShake(on) {
    this.save.settings.shake = !!on;
    this.ui.persist();
  }

  setTouchMode(mode) {
    this.save.settings.touch = mode;
    this.ui.persist();
    this.ui.refreshTouchVisibility();
  }

  toggleMute() {
    this.audio.resume();
    const m = !this.audio.muted;
    this.audio.setMuted(m);
    this.save.settings.muted = m;
    this.ui.setMuteIcon(m);
    this.ui.persist();
    if (!m) this.audio.click();
  }

  toggleCamera() {
    if (this.state !== 'driving') return;
    this.cameraMode = (this.cameraMode + 1) % 4;
    this.cameraInterior = this.cameraMode === 3;
    this.car.model.setGlassHidden(this.cameraInterior);
    this.ui.toast(`CAMERA · <b>${CAMERA_NAMES[this.cameraMode]}</b>`, 'good');
    this.audio.click();
  }

  toggleLookBack() {
    this.lookBackTimer = 1.5;
    this.audio.click();
  }

  /* ============================================================ */
  loop() {
    this._raf = requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), .05);
    this.elapsed += dt;
    this.animTime += dt;
    const shouldRun = this.state !== 'paused';

    if (shouldRun) {
      this.tick(dt);
    } else {
      // keep the render alive but frozen
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch (e) {
      console.error(e);
    }

    // simple adaptive resolution
    this.fpsAccum += dt; this.fpsFrames++;
    if (this.fpsAccum > 2.2) {
      this.fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0; this.fpsFrames = 0;
      if (this.fps < 42 && this.renderer.getPixelRatio() > .9) {
        const pr = Math.max(.9, this.renderer.getPixelRatio() - .12);
        this.renderer.setPixelRatio(pr); this.onResize();
      } else if (this.fps > 58 && this.renderer.getPixelRatio() < this.pixelBudget - .01) {
        this.renderer.setPixelRatio(Math.min(this.pixelBudget, this.renderer.getPixelRatio() + .06));
        this.onResize();
      }
    }
  }

  tick(dt) {
    const sky = this.sky;
    const car = this.car;

    // environment
    sky.update(dt, this.camera, this.state === 'garage' ? this.stageGroup.position : car.position, this.animTime);
    this.city.update(sky, dt, this.animTime);

    // thunder
    if (sky.consumeThunder()) {
      this.audio.thunder();
      this.ui.flash('#dfe9ff', .55);
      this.ui.shakeScreen();
    }

    if (this.state === 'garage') {
      this.garageTick(dt);
      this.ui.updateHUD(this.hudState(dt));
      return;
    }

    if (this.state === 'title') {
      this.titleTick(dt);
      this.traffic.update(dt, this.animTime, sky);
      const idle = { steer: 0, throttle: 0, brake: 0, handbrake: true };
      car.update(dt, idle, this.world, sky);
      car.velocity.set(0, 0, 0);
      this.ui.updateHUD(this.hudState(dt));
      return;
    }

    // driving
    const controls = this.input.update(dt);
    car.update(dt, controls, this.world, sky);
    this.traffic.update(dt, this.animTime, sky);
    this.handleTrafficEvents();
    this.handleCrashEvents();
    this.updateSkidAndSmoke(dt);
    this.updateDrift(dt);
    this.updatePickups(dt);
    this.updateCamera(dt);
    this.audio.update({
      rpm: car.rpm, throttle: car.throttleInput, speedKmh: car.speedKmh, gear: car.gear,
      drift: car.drift, rain: sky.rainAmount, night: sky.night,
    });

    if (this.lookBackTimer > 0) this.lookBackTimer -= dt;

    this.saveAccum += dt;
    if (this.saveAccum > 6) {
      this.saveAccum = 0;
      this.save.time = sky.time;
      this.save.cash = Math.round(this.save.cash);
      this.ui.persist();
    }

    if (this.objectiveTimer > 0) {
      this.objectiveTimer -= dt;
      if (this.objectiveTimer <= 0) {
        const o = document.querySelector('#objective');
        if (o && this.save.creds.length < this.city.pickups.length) o.classList.add('done');
      }
    }

    this.ui.updateHUD(this.hudState(dt));
  }

  hudState(dt) {
    const car = this.car, sky = this.sky;
    const traffic = [];
    if (this.traffic) {
      for (const c of this.traffic.cars) {
        if (c.axis === 'z') traffic.push([c.road, c.along]);
        else traffic.push([c.along, c.road]);
      }
    }
    return {
      x: car.position.x, z: car.position.z, heading: car.heading,
      speed: car.speedKmh, rpm: car.rpm,
      gear: car.reversing ? 'R' : car.gear,
      drift: car.drift,
      driftScore: this.driftScore,
      driftBank: Math.floor(this.driftScore * .9),
      district: districtAt(car.position.x, car.position.z),
      time: sky.time, weather: sky.weatherMode,
      cash: this.save.cash,
      cred: this.save.creds.length, credTotal: this.city.pickups.length,
      carName: this.def.name, drive: this.def.drive,
      roadCoords: this.city.roadCoords,
      pickups: this.city.pickups,
      traffic,
      onRoad: car.onRoad,
    };
  }

  /* ---------------- cameras ---------------- */
  placeCameraTitle(instant = false) {
    if (!this.car) return;
    const a = this.titleAngle;
    const r = 11.2, h = 3.5;
    const focus = this.car.position;
    const px = focus.x + Math.sin(a) * r;
    const pz = focus.z + Math.cos(a) * r;
    if (instant) {
      this.camera.position.set(px, h, pz);
      this.camTarget.set(focus.x, 1.05, focus.z);
    }
    this.camera.lookAt(focus.x, 1.05, focus.z);
    this.camera.fov = 54; this.camera.updateProjectionMatrix();
  }

  titleTick(dt) {
    this.titleAngle += dt * .075;
    const a = this.titleAngle;
    const focus = this.car.position;
    const r = 11.4 + Math.sin(this.animTime * .22) * 1.2;
    const h = 3.1 + Math.sin(this.animTime * .3) * .35;
    const px = focus.x + Math.sin(a) * r;
    const pz = focus.z + Math.cos(a) * r;
    const k = 1 - Math.exp(-dt * 2.2);
    this.camera.position.x = lerp(this.camera.position.x, px, k);
    this.camera.position.z = lerp(this.camera.position.z, pz, k);
    this.camera.position.y = lerp(this.camera.position.y, h, k);
    this.camTarget.x = lerp(this.camTarget.x, focus.x, k);
    this.camTarget.y = lerp(this.camTarget.y, 1.05, k);
    this.camTarget.z = lerp(this.camTarget.z, focus.z, k);
    this.camera.lookAt(this.camTarget);
    this.camera.fov = lerp(this.camera.fov, 54, .06);
    this.camera.updateProjectionMatrix();
  }

  garageTick(dt) {
    if (this.garageAutoRotate) this.garageAngle += dt * .12;
    const a = this.garageAngle;
    const r = this.garageRadius;
    const focus = this.stageGroup.position;
    const px = focus.x + Math.sin(a) * r;
    const pz = focus.z + Math.cos(a) * r;
    // shift the look target right so the car is framed left of the shop panel
    const fx = focus.x - px, fz = focus.z - pz;
    const fl = Math.hypot(fx, fz) || 1;
    const off = 3.15;
    const tx = focus.x + (-fz / fl) * off;
    const tz = focus.z + (fx / fl) * off;
    const k = 1 - Math.exp(-dt * 4.5);
    this.camera.position.x = lerp(this.camera.position.x, px, k);
    this.camera.position.z = lerp(this.camera.position.z, pz, k);
    this.camera.position.y = lerp(this.camera.position.y, this.garageHeight, k);
    this.camTarget.x = lerp(this.camTarget.x, tx, k);
    this.camTarget.y = lerp(this.camTarget.y, .85, k);
    this.camTarget.z = lerp(this.camTarget.z, tz, k);
    this.camera.lookAt(this.camTarget);
    this.camera.fov = lerp(this.camera.fov, 48, .08);
    this.camera.updateProjectionMatrix();

    // car idles on the stage
    const idle = { steer: 0, throttle: 0, brake: 0, handbrake: true };
    this.car.update(dt, idle, this.world, this.sky);
    this.car.position.y = .19;
    this.car.velocity.set(0, 0, 0);
    this.car.yawRate = 0;
    this.car.model.setNeonStrength(.85);
    this.audio.update({
      rpm: 1000, throttle: .04, speedKmh: 0, gear: 1, drift: 0,
      rain: this.sky.rainAmount, night: this.sky.night,
    });
  }

  updateCamera(dt) {
    const car = this.car;
    const speed = car.speedKmh;
    const speedN = clamp(speed / 260, 0, 1);
    const lookBack = this.input.state.lookBack || this.lookBackTimer > 0;
    const fwd = car.forward;
    let desired = new THREE.Vector3();
    let target = new THREE.Vector3();
    let stiffness = 7;
    let fov = 58 + speedN * 9 + car.drift * 3;

    if (this.cameraMode === 3) {
      const c = car.getCockpit();
      this.camera.position.lerp(c.pos, 1 - Math.exp(-dt * 26));
      this.camTarget.lerp(c.look, 1 - Math.exp(-dt * 22));
      this.camera.lookAt(this.camTarget);
      fov = 64;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.applyShake(dt, speedN);
      return;
    }
    if (this.cameraMode === 2) {
      const c = car.getHood();
      this.camera.position.lerp(c.pos, 1 - Math.exp(-dt * 20));
      this.camTarget.lerp(c.look, 1 - Math.exp(-dt * 18));
      this.camera.lookAt(this.camTarget);
      this.camera.fov = lerp(this.camera.fov, 62 + speedN * 6, .1);
      this.camera.updateProjectionMatrix();
      this.applyShake(dt, speedN);
      return;
    }

    const close = this.cameraMode === 1;
    const dist = (close ? 4.8 : 8.0) + speedN * (close ? 1.1 : 2.0);
    const height = (close ? 1.6 : 2.45) + speedN * .35;
    const dir = lookBack ? 1 : -1;
    desired.set(
      car.position.x + fwd.x * dist * dir,
      car.position.y + height,
      car.position.z + fwd.z * dist * dir
    );
    // keep the camera off the asphalt edge a touch
    stiffness = close ? 9 : 6.5;
    const k = 1 - Math.exp(-dt * stiffness);
    this.camera.position.x = lerp(this.camera.position.x, desired.x, k);
    this.camera.position.y = lerp(this.camera.position.y, desired.y, k);
    this.camera.position.z = lerp(this.camera.position.z, desired.z, k);

    const tdir = lookBack ? 1 : 1;
    target.set(
      car.position.x + fwd.x * (lookBack ? -4 : 5.5),
      car.position.y + (lookBack ? 1.1 : .95),
      car.position.z + fwd.z * (lookBack ? -4 : 5.5)
    );
    const kt = 1 - Math.exp(-dt * 10);
    this.camTarget.x = lerp(this.camTarget.x, target.x, kt);
    this.camTarget.y = lerp(this.camTarget.y, target.y, kt);
    this.camTarget.z = lerp(this.camTarget.z, target.z, kt);
    this.camera.lookAt(this.camTarget);

    this.camera.fov = lerp(this.camera.fov, fov, .08);
    this.camera.updateProjectionMatrix();
    this.applyShake(dt, speedN);
  }

  applyShake(dt, speedN) {
    if (!this.save.settings.shake) return;
    const car = this.car;
    const amp = (car.onRoad ? .015 : .06) + speedN * .02 + car.drift * .02;
    const t = this.animTime;
    this.camera.position.x += Math.sin(t * 31.7) * amp;
    this.camera.position.y += Math.sin(t * 27.3 + 1.7) * amp * .8;
    this.camera.position.z += Math.sin(t * 23.9 + 3.1) * amp;
    if (car.drift > .3 && speedN > .2) {
      this.camera.rotateZ(clamp(car.latAcc * .006, -.03, .03));
    }
  }

  /* ---------------- gameplay ---------------- */
  handleTrafficEvents() {
    if (!this.traffic.events.length) return;
    for (const ev of this.traffic.events) {
      if (ev.type === 'crash') {
        this.audio.crash(ev.speed * .5);
        this.ui.flash('#ff6a4a', .38);
        this.ui.shakeScreen();
        this.camTarget.x += (Math.random() - .5) * .6;
        this.ui.popup('IMPACT', 'small');
        if (this.driftScore > 120) {
          this.driftScore = 0;
          this.ui.toast('DRIFT CHAIN LOST', 'bad');
        }
      } else if (ev.type === 'nearmiss') {
        const reward = 120;
        this.save.cash += reward;
        this.ui.popup(`NEAR MISS +$${reward}`, 'mint small');
        this.audio.blip(980, .1, 'triangle', .05, 140);
      }
    }
  }

  handleCrashEvents() {
    const evs = this.car.crashEvents;
    if (!evs.length) return;
    for (const ev of evs) {
      if (ev.type === 'wall' || ev.type === 'bump') {
        this.audio.crash(ev.strength || 2);
        this.ui.flash('#ff3a2a', .32);
        this.ui.shakeScreen();
        this.camTarget.x += (Math.random() - .5) * .5;
        if (this.driftScore > 120) {
          this.driftScore = 0;
          this.ui.toast('DRIFT CHAIN LOST', 'bad');
        }
      }
    }
    evs.length = 0;
  }

  updateDrift(dt) {
    const car = this.car;
    const drifting = car.drift > .18 && car.speedKmh > 22 && car.onRoad;
    if (drifting) {
      this.driftScore += car.drift * (8 + car.speedKmh * .55) * dt;
      this.driftIdle = 0;
    } else {
      this.driftIdle += dt;
      if (this.driftScore > 50 && this.driftIdle > .55) this.bankDrift();
      else if (this.driftScore <= 50 && this.driftIdle > .2) this.driftScore = 0;
    }
  }

  bankDrift() {
    const bank = Math.max(10, Math.round(this.driftScore * .9 / 10) * 10);
    this.save.cash += bank;
    this.ui.session.cash += bank;
    this.ui.session.bestDrift = Math.max(this.ui.session.bestDrift, bank);
    this.save.bestDrift = Math.max(this.save.bestDrift, bank);
    this.ui.toast(`DRIFT BANKED <b>+$${Math.round(bank).toLocaleString('en-US')}</b>`, 'good');
    this.ui.popup(`+$${Math.round(bank).toLocaleString('en-US')}`, 'mint');
    this.audio.cashRegister();
    this.ui.persist();
    this.driftScore = 0;
    this.driftIdle = 0;
  }

  updatePickups(dt) {
    for (let i = 0; i < this.city.pickups.length; i++) {
      const p = this.city.pickups[i];
      if (p.collected) continue;
      const dx = this.car.position.x - p.x;
      const dz = this.car.position.z - p.z;
      if (dx * dx + dz * dz < 16) {
        const key = `${p.x},${p.z}`;
        if (this.save.creds.includes(key)) { p.collected = true; continue; }
        p.collected = true;
        p.collectedT = 0;
        this.save.creds.push(key);
        this.save.cash += p.cash;
        this.ui.session.cash += p.cash;
        this.audio.collect();
        this.ui.popup(`+$${p.cash}`, 'small');
        this.ui.toast(`<b>STREET CRED</b> ${this.save.creds.length}/${this.city.pickups.length}`, 'good');
        this.ui.persist();
        if (this.save.creds.length === this.city.pickups.length) {
          this.save.cash += 2000;
          this.ui.toast('<b>ALL CRED CHIPS FOUND</b> +$2,000', 'good');
          this.audio.cashRegister();
          this.ui.popup('CITY CLEARED', 'mint');
          this.ui.persist();
        }
      }
    }
    // update objective visibility
    if (this.city.pickups.every(p => p.collected)) {
      const o = document.querySelector('#objective');
      if (o) o.classList.add('done');
    }
  }

  updateSkidAndSmoke(dt) {
    const car = this.car;
    const drifting = car.drift > .22 && car.onRoad && car.speedKmh > 18;
    if (drifting) {
      for (let i = 0; i < 2; i++) {
        const w = car.rearWheelWorld(i);
        const last = this._lastSkid[i];
        if (w.distanceTo(last) > .42) {
          last.copy(w);
          this.skidDummy.position.set(w.x, .022, w.z);
          this.skidDummy.rotation.set(0, car.heading, 0);
          this.skidDummy.scale.set(.26, 1, 1.15);
          this.skidDummy.updateMatrix();
          this.skids.setMatrixAt(this.skidIdx, this.skidDummy.matrix);
          this.skids.instanceMatrix.needsUpdate = true;
          this.skidIdx = (this.skidIdx + 1) % 480;
        }
      }
      this._smokeClock -= dt;
      if (this._smokeClock <= 0) {
        this._smokeClock = .06;
        this.spawnSmoke(car);
      }
    }
    // rain spray behind wheels at speed
    if (this.sky.rainAmount > .3 && car.speedKmh > 60) {
      this._rainMist -= dt;
      if (this._rainMist <= 0) {
        this._rainMist = .09;
        this.spawnSmoke(car, true);
      }
    }

    for (const s of this.smokes) {
      if (s.life <= 0) continue;
      s.life -= dt;
      const k = s.life / s.max;
      s.spr.material.opacity = Math.max(0, k) * s.alpha;
      s.spr.position.x += s.vx * dt;
      s.spr.position.y += s.vy * dt;
      s.spr.position.z += s.vz * dt;
      const sc = s.startScale + (1 - k) * s.grow;
      s.spr.scale.set(sc, sc, 1);
      if (s.life <= 0) s.spr.visible = false;
    }
  }

  spawnSmoke(car, rainMist = false) {
    const s = this.smokes[this.smokeIdx];
    this.smokeIdx = (this.smokeIdx + 1) % this.smokes.length;
    const wheel = car.rearWheelWorld(Math.random() < .5 ? 0 : 1);
    s.spr.visible = true;
    s.spr.position.set(wheel.x + (Math.random() - .5) * .5, .35 + Math.random() * .2, wheel.z + (Math.random() - .5) * .5);
    s.life = s.max = rainMist ? .5 : .9 + Math.random() * .4;
    s.alpha = rainMist ? .18 : .3;
    s.startScale = rainMist ? .5 : .7;
    s.grow = rainMist ? 1.4 : 2.2;
    s.vy = .7 + Math.random() * .5;
    s.vx = (Math.random() - .5) * .4;
    s.vz = (Math.random() - .5) * .4;
    s.spr.material.color.setHex(rainMist ? 0xbcd6e6 : 0xd6dde2);
    s.spr.scale.set(s.startScale, s.startScale, 1);
    s.spr.material.opacity = s.alpha;
  }
}

const game = new Game();
window.__game = game;
window.__apex = game;
