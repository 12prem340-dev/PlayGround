import * as THREE from 'three';
import { CarModel } from './car-model.js';
import { WORLD } from './config.js';
import { glowTex } from './textures.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Car {
  constructor(scene, def, custom) {
    this.scene = scene;
    this.def = def;
    this.custom = custom;
    this.model = new CarModel(def, custom);
    scene.add(this.model.root);
    this.root = this.model.root;
    this.body = this.model.body;

    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.steerInput = 0;
    this.throttleInput = 0;
    this.brakeInput = 0;
    this.handbrake = false;

    const p = def.phys, s = def.shape;
    this.mass = p.mass;
    this.power = p.power * 1000;
    this.grip = p.grip;
    this.gripRear = p.gripRear;
    this.maxSteer = p.steer;
    this.topSpeed = p.top;
    this.wheelbase = s.wheelbase;
    this.wheelR = s.wheelR;
    this.a = this.wheelbase * .47;
    this.b = this.wheelbase * .53;
    this.cgH = .42;
    this.izz = this.mass * 1.55;
    this.dragK = .42;
    this.rollRes = 210;
    this.gears = [3.52, 2.28, 1.62, 1.23, .99, .82];
    this.final = 3.4;
    this.gear = 1;
    this.rpm = 1000;
    this.shiftTimer = 0;
    this.shiftFlash = 0;
    this.slipF = 0;
    this.slipR = 0;
    this.drift = 0;
    this.latAcc = 0;
    this.longAcc = 0;
    this.onRoad = true;
    this.groundY = 0;
    this.crashEvents = [];
    this.crashCooldown = 0;
    this.clusterTimer = 0;
    this.elapsed = 0;
    this.lastSpeed = 0;
    this.braking = false;
    this.reversing = false;
    this._tmpF = new THREE.Vector3();
    this._tmpR = new THREE.Vector3();
    this.engineLoad = 0;
    this.distance = 0;
  }

  get position() { return this.root.position; }
  get speed() { return this.velocity.length(); }
  get speedKmh() { return this.velocity.length() * 3.6; }
  get forward() {
    return this._tmpF.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }
  get right() {
    return this._tmpR.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
  }

  resetAt(x, z, heading = 0) {
    this.root.position.set(x, 0, z);
    this.heading = heading;
    this.root.rotation.y = heading;
    this.velocity.set(0, 0, 0);
    this.yawRate = 0;
    this.steerAngle = 0;
    this.gear = 1;
    this.rpm = 1000;
    this.shiftTimer = 0;
    this.drift = 0;
    this.slipF = this.slipR = 0;
    this.body.rotation.set(0, 0, 0);
    this.model.wheels.forEach(w => w.spin.rotation.x = 0);
    this.crashEvents.length = 0;
  }

  setCustom(custom) {
    this.custom = custom;
    this.model.setPaint(custom.paintData.hex, custom.paintData.metal, custom.paintData.rough);
    this.model.setRim(custom.rimData.hex, custom.rimData.metal, custom.rimData.rough);
    this.model.setCaliper(custom.caliperData.hex);
    this.model.setTint(custom.tint);
    this.model.setSpoiler(custom.spoiler);
    this.model.setRimStyle(custom.rimStyle);
    this.model.setNeon(custom.neonHex, custom.neonOn);
  }

  bump(nx, nz, strength = 4) {
    this.velocity.x += nx * strength;
    this.velocity.z += nz * strength;
    this.velocity.multiplyScalar(.86);
    this.yawRate += (Math.random() - .5) * 1.4;
    this.crashEvents.push({ type: 'bump', strength });
  }

  update(dt, controls, world, sky) {
    this.elapsed += dt;
    dt = Math.min(dt, .05);
    if (this.crashCooldown > 0) this.crashCooldown -= dt;

    const steerTarget = clamp(controls.steer ?? 0, -1, 1);
    const gasTarget = clamp(controls.throttle ?? 0, 0, 1);
    const brakeTarget = clamp(controls.brake ?? 0, 0, 1);
    this.steerInput = lerp(this.steerInput, steerTarget, Math.min(1, dt * 11));
    this.throttleInput = lerp(this.throttleInput, gasTarget, Math.min(1, dt * 9));
    this.brakeInput = lerp(this.brakeInput, brakeTarget, Math.min(1, dt * 12));
    this.handbrake = !!controls.handbrake;

    /* fixed-step physics */
    let remaining = dt;
    let steps = 0;
    while (remaining > 0 && steps < 8) {
      const h = Math.min(remaining, 1 / 120);
      this.step(h, world);
      remaining -= h;
      steps++;
    }

    /* collision resolution */
    this.resolve(world);

    /* ground surface */
    const ground = world.city ? world.city.surfaceHeightAt(this.position.x, this.position.z) : 0;
    this.groundY = ground;
    const speed = this.speed;
    const rumble = this.onRoad ? Math.min(.018, speed * .0007) : Math.min(.06, .02 + speed * .003);
    const bob = Math.sin(this.elapsed * (7 + speed * .22)) * rumble;
    this.position.y = lerp(this.position.y, ground + .02, Math.min(1, dt * 14));

    /* body attitude */
    const targetRoll = clamp(this.latAcc * .011, -.075, .075);
    const targetPitch = clamp(-this.longAcc * .0065, -.055, .055);
    this.body.rotation.z = lerp(this.body.rotation.z, targetRoll, Math.min(1, dt * 6));
    this.body.rotation.x = lerp(this.body.rotation.x, targetPitch, Math.min(1, dt * 5));
    this.body.position.y = lerp(this.body.position.y, bob, Math.min(1, dt * 10));

    /* wheels */
    this.root.rotation.y = this.heading;
    const wheelSpin = this.velocity.dot(this.forward) / this.wheelR * dt;
    this.model.spinWheels(wheelSpin);
    this.model.steerWheels(this.steerAngle);
    const bounce = Math.sin(this.elapsed * 9 + speed) * Math.min(.012, speed * .0004);
    for (const w of this.model.wheels) {
      w.pivot.position.y = this.wheelR + bounce * (w.front ? 1 : -.6);
    }

    /* lights + cockpit */
    const night = sky ? sky.night : 0;
    const rain = sky ? sky.rainAmount : 0;
    const lightsOn = night > .18 || rain > .35;
    this.model.setHeadlights(lightsOn, rain);
    this.model.setBrake(this.brakeInput > .1 || this.handbrake);
    this.model.setNeonStrength(night);
    this.model.setSteer(this.steerAngle);

    this.clusterTimer -= dt;
    if (this.clusterTimer <= 0) {
      this.clusterTimer = .1;
      this.model.updateCluster(this.speedKmh, this.rpm, this.gear, this.throttleInput);
    }

    // afterburner flames on upshift
    this.shiftFlash = Math.max(0, this.shiftFlash - dt * 6);
    for (const f of [this.model.flame, this.model.flame2]) {
      if (!f) continue;
      f.visible = this.shiftFlash > 0;
      f.material.opacity = this.shiftFlash * .85;
      f.scale.setScalar(.5 + (1 - this.shiftFlash) * 1.1);
    }
  }

  /* ---------------- core physics step ---------------- */
  step(dt, world) {
    const fwd = this.forward.clone();
    const right = this.right.clone();
    const vLong = this.velocity.dot(fwd);
    const vLat = this.velocity.dot(right);
    const speed = Math.abs(vLong);

    this.onRoad = world.city ? world.city.isOnRoad(this.position.x, this.position.z) : true;
    const surf = this.onRoad ? 1 : .78;
    const isAWD = this.def.drive === 'AWD';

    /* steering */
    const maxSteer = this.maxSteer / (1 + Math.abs(vLong) * .052);
    const steerTarget = this.steerInput * maxSteer;
    const steerRate = 4.2 - Math.min(2.2, Math.abs(vLong) * .03);
    this.steerAngle += clamp(steerTarget - this.steerAngle, -steerRate * dt, steerRate * dt);

    /* gearbox / rpm */
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    const gearTop = this.def.phys.gearTop;
    const wheelRPM = Math.abs(vLong) / (2 * Math.PI * this.wheelR) * 60;
    const targetRPM = clamp(wheelRPM * this.gears[this.gear - 1] * this.final, 900, gearTop);
    const idleBlip = this.throttleInput > .1 && speed < 2 ? this.throttleInput * 1700 : 0;
    this.rpm = lerp(this.rpm, Math.max(900, targetRPM + idleBlip), Math.min(1, dt * 8));
    if (this.shiftTimer <= 0) {
      if (this.gear < 6 && this.rpm > gearTop * .94 && this.throttleInput > .15 && speed > 4) {
        this.gear++; this.shiftTimer = .14; this.shiftFlash = 1;
        this.emitShiftFlame();
      } else if (this.gear > 1 && speed > 3) {
        const downRPM = wheelRPM * this.gears[this.gear - 2] * this.final;
        if (downRPM < 2600 && this.rpm < 3000) { this.gear--; this.shiftTimer = .1; }
      }
    }
    if (speed < 1.5 && this.throttleInput < .05) this.rpm = lerp(this.rpm, 950, Math.min(1, dt * 2));
    this.engineLoad = this.throttleInput;

    /* engine / brakes */
    let drive = 0;
    let brakeF = 0;
    this.braking = false;
    this.reversing = false;
    const topLimit = 1 - smooth(this.topSpeed - 7, this.topSpeed, Math.abs(vLong));
    const gearFactor = .75 + .25 * Math.min(1, this.rpm / (gearTop * .6));
    if (this.throttleInput > .02) {
      if (vLong < -.5) {
        brakeF += this.throttleInput * 16000;
        this.braking = true;
      } else {
        if (this.shiftTimer <= 0) {
          drive = this.power / Math.max(7, Math.abs(vLong)) * topLimit * this.throttleInput * gearFactor;
        }
      }
    }
    if (this.brakeInput > .02) {
      if (vLong > .6) {
        brakeF += this.brakeInput * 22000;
        this.braking = true;
      } else if (vLong > -.1) {
        // reverse
        this.reversing = true;
        if (this.shiftTimer <= 0) drive -= Math.min(15000, this.power / 12) * this.brakeInput * clamp(1 - Math.abs(vLong) / 11, 0, 1);
      } else {
        brakeF += this.brakeInput * 12000;
        this.braking = true;
      }
    }
    // handbrake + engine braking + rolling resistance
    if (this.handbrake) {
      brakeF += 9000;
      this.braking = true;
    }
    if (this.throttleInput < .05 && this.brakeInput < .05 && Math.abs(vLong) > .4) {
      brakeF += 260 + Math.abs(vLong) * 22;
    }
    // offroad penalty
    if (!this.onRoad) brakeF += 700;

    // traction limit
    const load = this.mass * 9.81;
    const driveGrip = this.grip * (isAWD ? 1.08 : .6) * load * surf;
    drive = clamp(drive, -driveGrip * .55, driveGrip);

    // drag
    const drag = this.dragK * vLong * Math.abs(vLong) + Math.sign(vLong) * (this.rollRes + (!this.onRoad ? 900 : 0));
    const longForce = drive - Math.sign(vLong) * brakeF - drag;
    this.longAcc = lerp(this.longAcc, longForce / this.mass, Math.min(1, dt * 6));

    /* axle loads */
    const wb = this.wheelbase;
    const loadF = Math.max(1800, this.mass * 9.81 * this.b / wb - this.mass * this.longAcc * this.cgH / wb);
    const loadR = Math.max(1800, this.mass * 9.81 * this.a / wb + this.mass * this.longAcc * this.cgH / wb);

    /* tyre slip */
    const speedFactor = clamp(Math.abs(vLong) / 2.2, 0, 1);
    const denom = Math.max(Math.abs(vLong), 1.2);
    this.slipF = Math.atan2(vLat + this.yawRate * this.a, denom) - this.steerAngle;
    this.slipR = Math.atan2(vLat - this.yawRate * this.b, denom);
    const muF = this.grip * surf;
    let muR = this.gripRear * surf;
    if (this.handbrake) muR *= .45;
    if (!this.onRoad) muR *= .9;
    const Fyf = -Math.tanh(this.slipF * 7.5) * muF * loadF * speedFactor;
    const Fyr = -Math.tanh(this.slipR * 7.0) * muR * loadR * speedFactor;

    const latForce = (Fyf * Math.cos(this.steerAngle) + Fyr);
    this.latAcc = lerp(this.latAcc, latForce / this.mass, Math.min(1, dt * 8));

    /* yaw */
    const yawTorque = this.a * Fyf * Math.cos(this.steerAngle) - this.b * Fyr;
    this.yawRate += yawTorque / this.izz * dt;
    // stability: bleed excess yaw at low speeds, clamp everything
    this.yawRate *= 1 - Math.min(.8, (.3 + Math.abs(vLong) * .018) * dt);
    this.yawRate = clamp(this.yawRate, -2.9, 2.9);
    this.heading += this.yawRate * dt;

    /* integrate velocity */
    this.velocity.addScaledVector(fwd, longForce / this.mass * dt);
    this.velocity.addScaledVector(right, latForce / this.mass * dt);
    // mild lateral scrub so the car eventually hooks up
    const lateralScrub = this.handbrake ? .15 : .55;
    this.velocity.addScaledVector(right, -vLat * lateralScrub * dt);

    /* stop creep */
    if (Math.abs(vLong) < .12 && Math.abs(drive) < 200 && Math.abs(vLat) < .2) {
      this.velocity.x *= .85; this.velocity.z *= .85;
    }

    /* drift amount for fx */
    const driftSpeed = Math.abs(vLat);
    const driftTarget = clamp((driftSpeed - 1.4) / 5.5, 0, 1) + (this.handbrake ? .22 : 0);
    this.drift = lerp(this.drift, clamp(driftTarget, 0, 1), Math.min(1, dt * 7));

    /* movement */
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    /* world bounds */
    const bound = WORLD.half + 6;
    if (this.position.x > bound) { this.position.x = bound; this.velocity.x *= -.28; this.hitWall(); }
    if (this.position.x < -bound) { this.position.x = -bound; this.velocity.x *= -.28; this.hitWall(); }
    if (this.position.z > bound) { this.position.z = bound; this.velocity.z *= -.28; this.hitWall(); }
    if (this.position.z < -bound) { this.position.z = -bound; this.velocity.z *= -.28; this.hitWall(); }
  }

  hitWall() {
    if (this.crashCooldown <= 0) {
      this.crashEvents.push({ type: 'wall', strength: Math.min(8, Math.max(1.5, this.speed * .25)) });
      this.crashCooldown = .35;
    }
  }

  resolve(world) {
    if (!world.city) return;
    const r = 1.05;
    const x = this.position.x, z = this.position.z;
    for (const c of world.city.colliders) {
      if (x < c.minX - r || x > c.maxX + r || z < c.minZ - r || z > c.maxZ + r) continue;
      if (this.position.y > (c.h || 20) + .5) continue;
      const nx = clamp(x, c.minX, c.maxX);
      const nz = clamp(z, c.minZ, c.maxZ);
      let dx = x - nx, dz = z - nz;
      let d = Math.hypot(dx, dz);
      if (d < .0001) {
        // inside: push out via nearest face
        const left = x - c.minX, right = c.maxX - x, back = z - c.minZ, front = c.maxZ - z;
        const m = Math.min(left, right, back, front);
        dx = 0; dz = 0;
        if (m === left) dx = -1; else if (m === right) dx = 1;
        else if (m === back) dz = -1; else dz = 1;
        d = 1;
      }
      if (d < r) {
        const nX = dx / d, nZ = dz / d;
        const push = r - d;
        this.position.x += nX * push;
        this.position.z += nZ * push;
        const vn = this.velocity.x * nX + this.velocity.z * nZ;
        if (vn < 0) {
          this.velocity.x -= nX * vn * 1.3;
          this.velocity.z -= nZ * vn * 1.3;
        }
        this.velocity.multiplyScalar(.8);
        if (this.crashCooldown <= 0) {
          const impact = Math.min(12, Math.abs(vn) + 1);
          this.crashEvents.push({ type: 'wall', strength: impact, x, z, nx: nX, nz: nZ });
          this.crashCooldown = .3;
          this.yawRate += (Math.random() - .5) * .6;
        }
      }
    }
  }

  emitShiftFlame() {
    if (!this.model.flame) {
      const mat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const s = new THREE.Sprite(mat);
      s.position.copy(this.model.exhausts[0]);
      s.scale.set(.9, .9, 1);
      s.visible = false;
      // sprite lives in body space pinned to the exhaust
      this.body.add(s);
      this.model.flame = s;
      const s2 = s.clone(); s2.material = mat;
      s2.position.copy(this.model.exhausts[1]);
      this.body.add(s2);
      this.model.flame2 = s2;
    }
    this.shiftFlash = 1;
    if (this.model.flame) { this.model.flame.visible = true; }
    if (this.model.flame2) { this.model.flame2.visible = true; }
    if (this.onShift) this.onShift();
  }

  getCockpit() {
    const pos = new THREE.Vector3(-.36, 1.16, -.15);
    const look = new THREE.Vector3(-.3, 1.02, 12);
    const yaw = this.heading;
    const rot = new THREE.Matrix4().makeRotationY(yaw);
    return {
      pos: pos.applyMatrix4(rot).add(this.position),
      look: look.applyMatrix4(rot).add(this.position),
    };
  }

  getHood() {
    const pos = new THREE.Vector3(0, 1.04, .62);
    const look = new THREE.Vector3(0, .82, 24);
    const rot = new THREE.Matrix4().makeRotationY(this.heading);
    return {
      pos: pos.applyMatrix4(rot).add(this.position),
      look: look.applyMatrix4(rot).add(this.position),
    };
  }

  rearWheelWorld(i) {
    const s = this.def.shape;
    const track = this.model.visualTrack || s.track;
    const x = (i === 0 ? -1 : 1) * track / 2;
    const z = -s.wheelbase / 2;
    const rot = new THREE.Matrix4().makeRotationY(this.heading);
    return new THREE.Vector3(x, this.position.y + .02, z).applyMatrix4(rot).add(this.position);
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse(o => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material?.dispose?.();
      }
    });
  }
}
