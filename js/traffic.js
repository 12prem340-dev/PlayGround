import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowTex } from './textures.js';
import { paint, boxGeo, cylGeo } from './build.js';
import { rng } from './textures.js';
import { WORLD } from './config.js';

const HP = Math.PI / 2;

const TRAFFIC_COLORS = [
  '#b7bcc0', '#262a2f', '#7d8790', '#3d4c5a', '#6e2b2b', '#2f4a3d',
  '#c9c3b4', '#56606a', '#8b6f3f', '#343941', '#9aa4ad', '#4a3f52',
];

/* -------------------- geometry factory -------------------- */
function makeBody(type, seed = 0) {
  const L = type === 0 ? 4.35 : 3.9;
  const W = type === 0 ? 1.82 : 1.76;
  const geos = [];
  const white = new THREE.Color('#ffffff');
  const glass = new THREE.Color('#141d26');
  const tyre = new THREE.Color('#0b0c0e');
  const trim = new THREE.Color('#202328');
  const chrome = new THREE.Color('#8f979c');

  // main lower body
  geos.push(paint(boxGeo(W, .42, L, 0, .58, 0), white));
  // hood / boot wedges
  geos.push(paint(boxGeo(W * .96, .18, L * .3, 0, .86, L * .28), white));
  geos.push(paint(boxGeo(W * .94, .2, L * .2, 0, .84, -L * .34), white));
  // side sills
  geos.push(paint(boxGeo(W + .04, .16, L * .6, 0, .4, 0), trim));
  // cabin glass
  geos.push(paint(boxGeo(W * .8, .42, L * .4, 0, 1.08, -.1), glass));
  // pillars
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      geos.push(paint(boxGeo(.1, .5, .12, sx * W * .39, 1.08, -.1 + sz * L * .2), white));
    }
  }
  // roof
  geos.push(paint(boxGeo(W * .78, .08, L * .3, 0, 1.3, -.1), white));
  // bumpers
  geos.push(paint(boxGeo(W + .06, .2, .26, 0, .47, L / 2 - .04), trim));
  geos.push(paint(boxGeo(W + .06, .2, .26, 0, .47, -L / 2 + .04), trim));
  // grille
  geos.push(paint(boxGeo(W * .5, .14, .08, 0, .68, L / 2 + .02), trim));
  // wheels + hubs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.CylinderGeometry(.33, .33, .24, 10);
      wheel.rotateZ(HP);
      wheel.translate(sx * (W / 2 + .02), .35, sz * L * .3);
      geos.push(paint(wheel, tyre));
      const hub = new THREE.CylinderGeometry(.17, .17, .26, 8);
      hub.rotateZ(HP);
      hub.translate(sx * (W / 2 + .02), .35, sz * L * .3);
      geos.push(paint(hub, chrome));
    }
  }
  // mirrors
  for (const sx of [-1, 1]) {
    geos.push(paint(boxGeo(.18, .1, .22, sx * (W / 2 + .1), 1.02, .75), trim));
  }
  return { body: mergeGeometries(geos, false), L, W };
}

function makeLights(L, W, front) {
  const y = .68;
  const z = front ? L / 2 + .05 : -L / 2 - .05;
  const geos = [];
  for (const sx of [-1, 1]) {
    geos.push(boxGeo(.34, .13, .06, sx * W * .33, y, z));
  }
  return mergeGeometries(geos, false);
}

export class Traffic {
  constructor(scene, city, player, opts = {}) {
    this.scene = scene;
    this.city = city;
    this.player = player;
    this.rand = rng(777);
    this.events = [];
    this.cars = [];
    this.time = 0;
    this.nearCooldown = 0;

    this.bodies = [makeBody(0), makeBody(1)];
    this.bodyMats = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .45, metalness: .35, envMapIntensity: .8,
    });

    const count = opts.count || 34;
    const perType = [0, 0];
    const list = [];
    for (let i = 0; i < count; i++) {
      const type = this.rand() < .55 ? 0 : 1;
      const axis = this.rand() < .5 ? 'x' : 'z';
      const roads = city.roadCoords.slice(1, -1);
      const road = roads[Math.floor(this.rand() * roads.length)];
      const dir = this.rand() < .5 ? 1 : -1;
      let along = (this.rand() - .5) * WORLD.size * .9;
      // keep the spawn clear
      const x = axis === 'z' ? road : (axis === 'x' ? along : 0);
      const z = axis === 'z' ? along : road;
      if (Math.hypot(x, z - 155) < 38) along += 70;
      const car = {
        id: i, type, axis, road, dir, along,
        speed: 8 + this.rand() * 6, base: 8 + this.rand() * 6,
        color: new THREE.Color(TRAFFIC_COLORS[Math.floor(this.rand() * TRAFFIC_COLORS.length)]),
        stop: 0, near: 0, wobble: this.rand() * 10,
      };
      perType[type]++;
      list.push(car);
      this.cars.push(car);
    }
    this.cars.forEach((c, i) => {
      c.typeIdx = this.cars.slice(0, i).filter(o => o.type === c.type).length;
    });

    // instanced bodies by type
    this.bodyMeshes = [];
    for (let t = 0; t < 2; t++) {
      const n = perType[t];
      const im = new THREE.InstancedMesh(this.bodies[t].body, this.bodyMats, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.scene.add(im);
      this.bodyMeshes.push(im);
    }
    // set colours
    for (const c of this.cars) {
      const im = this.bodyMeshes[c.type];
      im.setColorAt(c.typeIdx, c.color);
    }
    for (const im of this.bodyMeshes) if (im.instanceColor) im.instanceColor.needsUpdate = true;

    // lights
    this.headMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6, toneMapped: false, transparent: true, opacity: 1 });
    this.tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a1e, toneMapped: false, transparent: true, opacity: .9 });
    this.headMeshes = [];
    this.tailMeshes = [];
    for (let t = 0; t < 2; t++) {
      const L = this.bodies[t].L, W = this.bodies[t].W;
      const n = perType[t];
      if (!n) continue;
      const hm = new THREE.InstancedMesh(makeLights(L, W, true), this.headMat, n);
      hm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); hm.frustumCulled = false;
      const tm = new THREE.InstancedMesh(makeLights(L, W, false), this.tailMat, n);
      tm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); tm.frustumCulled = false;
      this.scene.add(hm, tm);
      this.headMeshes.push(hm); this.tailMeshes.push(tm);
    }

    // headlight halos
    this.glowMat = new THREE.PointsMaterial({
      map: glowTex, size: 2.2, transparent: true, opacity: 0, color: 0xfff0cf,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.glowGeo = new THREE.BufferGeometry();
    this.glowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.cars.length * 2 * 3), 3));
    this.glowPts = new THREE.Points(this.glowGeo, this.glowMat);
    this.glowPts.frustumCulled = false;
    this.scene.add(this.glowPts);

    // parked cars
    this.buildParked();
    // pedestrians
    this.buildPedestrians();
  }

  buildParked() {
    const spots = this.city.parkingSpots;
    if (!spots.length) return;
    const byType = [[], []];
    for (const s of spots) byType[this.rand() < .6 ? 0 : 1].push(s);
    this.parked = [];
    for (let t = 0; t < 2; t++) {
      const list = byType[t];
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(this.bodies[t].body, this.bodyMats, list.length);
      im.castShadow = true; im.receiveShadow = true;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
      list.forEach((s, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
        p.set(s.x, .16, s.z);
        m.compose(p, q, sc); im.setMatrixAt(i, m);
        const col = new THREE.Color(TRAFFIC_COLORS[Math.floor(this.rand() * TRAFFIC_COLORS.length)]).multiplyScalar(.75);
        im.setColorAt(i, col);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.scene.add(im);
      this.parked.push(im);
    }
  }

  buildPedestrians() {
    const rand = rng(123);
    const bodyG = mergeGeometries([
      new THREE.CapsuleGeometry(.22, .62, 3, 6).translate(0, .86, 0),
      new THREE.SphereGeometry(.17, 7, 6).translate(0, 1.42, 0),
    ], false);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
    this.pedCount = 52;
    this.pedMesh = new THREE.InstancedMesh(bodyG, mat, this.pedCount);
    this.pedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pedMesh.frustumCulled = false;
    this.scene.add(this.pedMesh);
    this.peds = [];
    const blocks = this.city.blockCenters;
    for (let i = 0; i < this.pedCount; i++) {
      const bx = Math.floor(rand() * 8), bz = Math.floor(rand() * 8);
      const side = Math.floor(rand() * 4);
      const along = (rand() - .5) * 80;
      this.peds.push({
        cx: blocks[bx].x, cz: blocks[bz].x, side, along,
        dir: rand() < .5 ? 1 : -1, speed: .7 + rand() * .7,
        phase: rand() * 10,
        color: new THREE.Color().setHSL(rand(), .2 + rand() * .3, .2 + rand() * .35),
      });
      this.pedMesh.setColorAt(i, this.peds[i].color);
    }
    if (this.pedMesh.instanceColor) this.pedMesh.instanceColor.needsUpdate = true;

    // umbrellas
    const ug = mergeGeometries([
      new THREE.ConeGeometry(.58, .26, 8).translate(0, 2.05, 0),
      new THREE.CylinderGeometry(.014, .014, .75, 4).translate(0, 1.68, 0),
    ], false);
    this.umbMesh = new THREE.InstancedMesh(ug, new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: .7 }), this.pedCount);
    this.umbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.umbMesh.frustumCulled = false;
    this.scene.add(this.umbMesh);
    this.umbMat = this.umbMesh.material;

    this.pedM4 = new THREE.Matrix4();
    this.pedQ = new THREE.Quaternion();
    this.pedP = new THREE.Vector3();
    this.pedS = new THREE.Vector3(1, 1, 1);
  }

  pedPosition(p) {
    const off = 46.5;
    let x = p.cx, z = p.cz;
    if (p.side === 0) { z = p.cz - off; x = p.cx + p.along; }
    else if (p.side === 1) { x = p.cx + off; z = p.cz + p.along; }
    else if (p.side === 2) { z = p.cz + off; x = p.cx - p.along; }
    else { x = p.cx - off; z = p.cz - p.along; }
    return [x, z];
  }

  update(dt, elapsed, sky) {
    this.time += dt;
    this.events.length = 0;
    if (this.nearCooldown > 0) this.nearCooldown -= dt;
    const player = this.player;
    const pspeed = player ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
    const night = sky ? sky.night : 0;
    const rain = sky ? sky.rainAmount : 0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const glowArr = this.glowGeo.attributes.position.array;

    for (const c of this.cars) {
      let target = c.base * (rain > .6 ? .8 : 1);
      // player ahead
      if (player) {
        const dx = player.position.x - (c.axis === 'z' ? c.road + (c.dir === 1 ? -4.7 : 4.7) : c.along);
        const dz = player.position.z - (c.axis === 'z' ? c.along : c.road + (c.dir === 1 ? 4.7 : -4.7));
        if (c.axis === 'z') {
          const ahead = dz * c.dir;
          if (ahead > 0 && ahead < 12 && Math.abs(dx) < 3.4) target = Math.min(target, Math.max(0, (ahead - 4) * 2));
        } else {
          const ahead = dx * c.dir;
          if (ahead > 0 && ahead < 12 && Math.abs(dz) < 3.4) target = Math.min(target, Math.max(0, (ahead - 4) * 2));
        }
      }
      // traffic ahead
      for (const o of this.cars) {
        if (o === c) continue;
        if (o.axis !== c.axis || o.dir !== c.dir || Math.abs(o.road - c.road) > 2) continue;
        const d = (o.along - c.along) * c.dir;
        if (d > 0 && d < 12) { target = Math.min(target, Math.max(0, (d - 6) * 1.6)); break; }
      }
      if (c.stop > 0) { c.stop -= dt; target = 0; }
      c.speed += (target - c.speed) * Math.min(1, dt * 2.2);
      c.along += c.dir * c.speed * dt;
      const lim = WORLD.half + 2;
      if (c.along > lim) c.along = -lim + 2;
      if (c.along < -lim) c.along = lim - 2;

      let x, z, rot;
      if (c.axis === 'z') {
        x = c.road + (c.dir === 1 ? -4.7 : 4.7);
        z = c.along;
        rot = c.dir === 1 ? 0 : Math.PI;
      } else {
        x = c.along;
        z = c.road + (c.dir === 1 ? 4.7 : -4.7);
        rot = c.dir === 1 ? HP : -HP;
      }
      pos.set(x, .03, z);
      q.setFromAxisAngle(up, rot);
      m.compose(pos, q, one);
      this.bodyMeshes[c.type].setMatrixAt(c.typeIdx, m);
      if (this.headMeshes[c.type]) {
        this.headMeshes[c.type].setMatrixAt(c.typeIdx, m);
        this.tailMeshes[c.type].setMatrixAt(c.typeIdx, m);
      }
      // halos
      const fx = x + Math.sin(rot) * 2.2, fz = z + Math.cos(rot) * 2.2;
      glowArr[c.id * 6] = fx; glowArr[c.id * 6 + 1] = .8; glowArr[c.id * 6 + 2] = fz;
      glowArr[c.id * 6 + 3] = fx; glowArr[c.id * 6 + 4] = .8; glowArr[c.id * 6 + 5] = fz;

      // player interactions
      if (player) {
        const dx = player.position.x - x, dz = player.position.z - z;
        const dist = Math.hypot(dx, dz);
        c.near = Math.max(0, c.near - dt);
        if (dist < 3.0 && pspeed > 1.2) {
          const nx = dx / (dist || 1), nz = dz / (dist || 1);
          this.events.push({ type: 'crash', x, z, nx, nz, speed: pspeed, car: c });
          c.stop = .8;
          player.position.x += nx * .25;
          player.position.z += nz * .25;
        } else if (dist < 5.4 && pspeed > 11 && this.nearCooldown <= 0 && c.near <= 0) {
          c.near = 8;
          this.nearCooldown = 2.5;
          this.events.push({ type: 'nearmiss', x, z, speed: pspeed, car: c });
        }
      }
    }

    for (const im of this.bodyMeshes) im.instanceMatrix.needsUpdate = true;
    for (const hm of this.headMeshes) hm.instanceMatrix.needsUpdate = true;
    for (const tm of this.tailMeshes) tm.instanceMatrix.needsUpdate = true;
    this.glowGeo.attributes.position.needsUpdate = true;
    const lightsOn = Math.max(0, night, rain > .4 ? .55 : 0);
    this.glowMat.opacity = lightsOn * .8;
    this.headMat.opacity = .28 + lightsOn * .72;
    this.tailMat.opacity = .5 + lightsOn * .5;
    this.headMat.visible = true;
    this.glowPts.visible = lightsOn > .05;

    // pedestrians
    const pm = this.pedM4, qq = this.pedQ, pp = this.pedP;
    const pedVisible = this.pedCount;
    for (let i = 0; i < pedVisible; i++) {
      const p = this.peds[i];
      p.along += p.dir * p.speed * dt;
      if (p.along > 44) { p.along = 44; p.dir = -1; }
      if (p.along < -44) { p.along = -44; p.dir = 1; }
      const [x, z] = this.pedPosition(p);
      pp.set(x, .14 + Math.abs(Math.sin(elapsed * 5 + p.phase)) * .025, z);
      qq.setFromAxisAngle(up, p.dir > 0 ? 0 : Math.PI);
      pm.compose(pp, qq, this.pedS);
      this.pedMesh.setMatrixAt(i, pm);
      this.umbMesh.setMatrixAt(i, pm);
    }
    this.pedMesh.instanceMatrix.needsUpdate = true;
    this.umbMesh.instanceMatrix.needsUpdate = true;
    const pedVis = 1 - rain * .55;
    this.pedMesh.visible = true;
    this.umbMesh.visible = rain > .12;
    this.pedMesh.material.opacity = pedVis;
    this.umbMat.transparent = true;
    this.umbMat.opacity = Math.min(1, rain * 1.5);
  }

  nearestCarDistance(x, z) {
    let best = 1e9;
    for (const c of this.cars) {
      let cx, cz;
      if (c.axis === 'z') { cx = c.road; cz = c.along; }
      else { cx = c.along; cz = c.road; }
      const d = Math.hypot(cx - x, cz - z);
      if (d < best) best = d;
    }
    return best;
  }
}

export { TRAFFIC_COLORS };
