import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grassTex, dirtTex, adTex, glowTex, signTex, skylineTex } from './textures.js';
import { paint, boxGeo, cylGeo, flatGeo, mergeMesh, wallPlane, range, pick } from './build.js';
import { WORLD } from './config.js';

const HP = Math.PI / 2;
const blockCenter = (bi) => -WORLD.half + WORLD.spacing / 2 + bi * WORLD.spacing;

function rBox(w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}
function addMesh(scene, geo, mat, cast = false, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  scene.add(m);
  return m;
}
function addBench(list, x, z, ry = 0, matlen = 2.2) {
  list.push(rBox(matlen, .12, .58, x, .62, z, ry));
  const bx = x + Math.sin(ry) * -.28, bz = z + Math.cos(ry) * -.28;
  list.push(rBox(matlen, .55, .1, bx, .92, bz, ry));
  for (const o of [-.75, .75]) {
    const lx = x + Math.cos(ry) * o, lz = z - Math.sin(ry) * o;
    list.push(rBox(.12, .5, .5, lx, .3, lz, ry));
  }
}
function addCurbRing(city, cx, cz, geoms) {
  const c = .18;
  geoms.push(boxGeo(100.6, .16, .5, cx, .08, cz - 50));
  geoms.push(boxGeo(100.6, .16, .5, cx, .08, cz + 50));
  geoms.push(boxGeo(.5, .16, 100.6, cx - 50, .08, cz));
  geoms.push(boxGeo(.5, .16, 100.6, cx + 50, .08, cz));
}

/* ================================================================ */
export function buildPlaces(city) {
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: .97, color: 0x8ca276 });
  grassMat.map = grassTex.clone(); grassMat.map.repeat.set(8, 8); grassMat.map.needsUpdate = true;
  const dirtMat = new THREE.MeshStandardMaterial({ map: dirtTex, roughness: .99 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d8e87, roughness: .85 });
  const darkConcrete = new THREE.MeshStandardMaterial({ color: 0x7c7f80, roughness: .9 });
  const plazaMat = new THREE.MeshStandardMaterial({ map: city.sidewalkMat.map, color: 0xcfc9ba, roughness: .8 });
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x0b2a37, roughness: .05, metalness: .6, transparent: true, opacity: .9, envMapIntensity: 1.4 });
  const curbGeoms = [];

  city.specialMeshes = city.specialMeshes || [];
  city.benches = [];

  /* ---------------- PARK 1 ---------------- */
  buildPark(city, blockCenter(1), blockCenter(2), grassMat, stoneMat, waterMat, curbGeoms, false);
  /* ---------------- PARK 2 ---------------- */
  buildPark(city, blockCenter(6), blockCenter(5), grassMat, stoneMat, waterMat, curbGeoms, true);
  /* ---------------- PLAZA ---------------- */
  buildPlaza(city, blockCenter(4), blockCenter(4), plazaMat, stoneMat, curbGeoms);
  /* ---------------- PARKING ---------------- */
  buildParking(city, blockCenter(5), blockCenter(3), curbGeoms);
  /* ---------------- CONSTRUCTION ---------------- */
  buildConstruction(city, blockCenter(2), blockCenter(5), dirtMat, curbGeoms);
  /* ---------------- OUTSKIRTS ---------------- */
  buildOutskirts(city);
  /* ---------------- COLLECTIBLES ---------------- */
  buildPickups(city);

  const curbs = mergeMesh(curbGeoms, city.curbMat, false, true);
  if (curbs) city.scene.add(curbs);
  const benches = mergeMesh(city.benches, city.benchMat, true, true);
  if (benches) city.scene.add(benches);
}

/* ================================================================ */
function buildPark(city, cx, cz, grassMat, stoneMat, waterMat, curbGeoms, small) {
  const s = city.scene;
  const rand = city.rand;
  addMesh(s, flatGeo(100, 100, cx, .141, cz, 22, 22), city.sidewalkMat, false, true);
  const grass = new THREE.Mesh(flatGeo(92, 92, cx, .155, cz, 1, 1), grassMat);
  grass.receiveShadow = true; s.add(grass);
  addCurbRing(city, cx, cz, curbGeoms);

  // paths
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xa9a79d, roughness: .92 });
  const p1 = flatGeo(92, 5.5, cx, .175, cz, 1, 1);
  const p2 = flatGeo(5.5, 92, cx, .176, cz, 1, 1);
  addMesh(s, mergeGeometries([p1, p2]), pathMat, false, true);
  const ring = new THREE.RingGeometry(8, 11.5, 32); ring.rotateX(-HP); ring.translate(cx, .178, cz);
  addMesh(s, ring, pathMat, false, true);

  // fountain
  const fountainY = .18;
  addMesh(s, new THREE.CylinderGeometry(6.4, 6.9, .85, 26, 1, false, 0, Math.PI * 2), stoneMat, true, true).position.set(cx, fountainY + .42, cz);
  const water = new THREE.Mesh(new THREE.CircleGeometry(5.7, 32), waterMat);
  water.rotation.x = -HP; water.position.set(cx, fountainY + .83, cz); s.add(water);
  addMesh(s, new THREE.CylinderGeometry(.6, .95, 3.1, 12), stoneMat, true, true).position.set(cx, fountainY + 1.5, cz);
  addMesh(s, new THREE.CylinderGeometry(2.2, 2.2, .3, 18), stoneMat, true, true).position.set(cx, fountainY + 3.05, cz);
  const jet = new THREE.Mesh(new THREE.ConeGeometry(.16, 3.2, 6), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: .35 }));
  jet.position.set(cx, fountainY + 4.6, cz); s.add(jet);
  city.fountainJet = jet;
  city.colliders.push({ minX: cx - 6.8, maxX: cx + 6.8, minZ: cz - 6.8, maxZ: cz + 6.8, h: 1 });

  // benches
  for (const [dx, dz, ry] of [[-15, -9, .6], [15, 9, .6], [-15, 9, -.6], [15, -9, -.6], [-20, 0, HP], [20, 0, -HP]]) {
    addBench(city.benches, cx + dx, cz + dz, ry);
  }

  // trees
  const count = small ? 20 : 34;
  for (let i = 0; i < count; i++) {
    let x, z, tries = 0;
    do {
      x = cx + range(rand, -42, 42); z = cz + range(rand, -42, 42); tries++;
    } while ((Math.abs(x - cx) < 7 || Math.abs(z - cz) < 7 || Math.hypot(x - cx, z - cz) < 13) && tries < 30);
    city.treeSpots.push({ x, z, s: range(rand, .85, 1.35), planter: false });
  }
  // flower beds / hedges
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2c4526, roughness: .95 });
  const hg = [];
  for (let i = 0; i < 10; i++) {
    const a = range(rand, 0, Math.PI * 2), r = range(rand, 20, 40);
    hg.push(new THREE.BoxGeometry(range(rand, 3, 8), range(rand, .6, 1.1), 1.6).translate(cx + Math.cos(a) * r, .5, cz + Math.sin(a) * r));
  }
  addMesh(s, mergeGeometries(hg), hedgeMat, true, true);

  // lamps
  for (const [dx, dz, nx, nz] of [[-10, 0, -1, 0], [10, 0, 1, 0], [0, -10, 0, -1], [0, 10, 0, 1], [-32, -32, -1, 0], [32, 32, 1, 0]]) {
    city.lampSpots.push({ x: cx + dx, z: cz + dz, nx, nz, warm: rand() > .2 });
  }
}

/* ================================================================ */
function buildPlaza(city, cx, cz, plazaMat, stoneMat, curbGeoms) {
  const s = city.scene;
  const rand = city.rand;
  addMesh(s, flatGeo(100, 100, cx, .141, cz, 10, 10), plazaMat, false, true);
  addCurbRing(city, cx, cz, curbGeoms);
  // inlay rings
  const neon = new THREE.MeshBasicMaterial({ color: 0xff5b21, toneMapped: false });
  for (const [r, w] of [[16, .22], [11.5, .14]]) {
    const ring = new THREE.RingGeometry(r, r + w, 48); ring.rotateX(-HP); ring.translate(cx, .16, cz);
    addMesh(s, ring, neon, false, false);
  }
  const disc = new THREE.CircleGeometry(7, 32); disc.rotateX(-HP); disc.translate(cx, .155, cz);
  addMesh(s, disc, new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: .5, metalness: .4 }), false, true);

  // sculpture: floating neon crystal
  addMesh(s, new THREE.CylinderGeometry(4.4, 5, 1.2, 8), stoneMat, true, true).position.set(cx, .75, cz);
  const scMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .9, toneMapped: false });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.8, 0), scMat);
  crystal.position.set(cx, 8.2, cz); crystal.scale.set(1, 1.9, 1); crystal.castShadow = false;
  s.add(crystal);
  const scRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, .18, 8, 40), new THREE.MeshBasicMaterial({ color: 0x59f5c6, toneMapped: false }));
  scRing.position.set(cx, 6.0, cz); scRing.rotation.x = HP * .62; s.add(scRing);
  const scGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a3d, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  scGlow.position.set(cx, 8.2, cz); scGlow.scale.set(20, 20, 1); s.add(scGlow);
  city.sculpture = { crystal, ring: scRing, glow: scGlow };
  city.colliders.push({ minX: cx - 5.2, maxX: cx + 5.2, minZ: cz - 5.2, maxZ: cz + 5.2, h: 2 });
  city.neonPools.push({ x: cx, z: cz, color: new THREE.Color('#ff8a3d').multiplyScalar(.34), sx: 44, sz: 44 });
  city.signGlowPts.push(cx, 8.2, cz);
  city.signGlowCols.push(1, .45, .16);

  // billboard
  const bx = cx - 34, bz = cz + 34;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(16, 8.2, .4), new THREE.MeshStandardMaterial({ color: 0x171a1f, metalness: .6, roughness: .5 }));
  frame.position.set(bx, 12, bz); frame.rotation.y = -.55; frame.castShadow = true; s.add(frame);
  const ad = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 7.4), new THREE.MeshBasicMaterial({ map: adTex(1), toneMapped: false }));
  ad.position.set(bx + Math.sin(-.55) * .26, 12, bz + Math.cos(-.55) * .26); ad.rotation.y = -.55; s.add(ad);
  for (const o of [-5.5, 5.5]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.5, 8, .5), new THREE.MeshStandardMaterial({ color: 0x24282c, metalness: .5, roughness: .6 }));
    leg.position.set(bx + Math.cos(-.55) * o, 4, bz - Math.sin(-.55) * o); leg.castShadow = true; s.add(leg);
  }
  city.signGlowPts.push(bx, 12, bz + 1);
  city.signGlowCols.push(.35, .4, .3);

  // benches / planters
  for (const [dx, dz, ry] of [[-22, 0, HP], [22, 0, -HP], [0, -22, 0], [0, 22, Math.PI], [-26, -26, .8], [26, 26, .8]]) {
    addBench(city.benches, cx + dx, cz + dz, ry);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = cx + Math.cos(a) * 28, z = cz + Math.sin(a) * 28;
    city.treeSpots.push({ x, z, s: range(rand, .9, 1.3), planter: true });
  }
  for (const [dx, dz, nx, nz] of [[-14, 0, -1, 0], [14, 0, 1, 0], [0, -14, 0, -1], [0, 14, 0, 1], [-34, 0, -1, 0], [34, 0, 1, 0]]) {
    city.lampSpots.push({ x: cx + dx, z: cz + dz, nx, nz, warm: rand() > .3 });
  }
}

/* ================================================================ */
function buildParking(city, cx, cz, curbGeoms) {
  const s = city.scene;
  const rand = city.rand;
  const asphalt = new THREE.MeshStandardMaterial({ map: city.asphaltV.clone(), roughness: .8, metalness: .08, color: 0xb0b4b8 });
  asphalt.map.repeat.set(10, 10); asphalt.map.needsUpdate = true;
  addMesh(s, flatGeo(100, 100, cx, .141, cz, 1, 1), asphalt, false, true);
  addCurbRing(city, cx, cz, curbGeoms);
  const white = new THREE.MeshStandardMaterial({ color: 0xcfd3d0, roughness: .7 });
  const lines = [];
  for (const side of [-1, 1]) {
    const rowZ = cz + side * 24;
    for (let i = -6; i <= 6; i++) {
      const x = cx + i * 6.2;
      lines.push(flatGeo(.14, 5.4, x, .152, rowZ));
      if (i < 6) {
        const px = x + 3.1, pz = rowZ + side * 1.2;
        if (rand() < .78) city.parkingSpots.push({ x: px, z: pz, rot: side < 0 ? 0 : Math.PI, color: rand() });
      }
    }
    lines.push(flatGeo(5.4, .14, cx + side * 40.3, .152, rowZ));
  }
  // fence
  const fence = [];
  const fenceMat = city.fenceMat;
  for (let i = -46; i <= 46; i += 4) {
    fence.push(boxGeo(.1, 1.4, .1, cx + i, .84, cz - 46));
    fence.push(boxGeo(.1, 1.4, .1, cx + i, .84, cz + 46));
    fence.push(boxGeo(.1, 1.4, .1, cx - 46, .84, cz + i));
  }
  fence.push(boxGeo(92, .08, .08, cx, 1.5, cz - 46));
  fence.push(boxGeo(92, .08, .08, cx, 1.5, cz + 46));
  fence.push(boxGeo(.08, .08, 92, cx - 46, 1.5, cz));
  addMesh(s, mergeGeometries(fence), fenceMat, false, false);
  addMesh(s, mergeGeometries(lines), white, false, true);
  for (const [dx, dz, nx, nz] of [[-30, 0, -1, 0], [30, 0, 1, 0], [0, -30, 0, -1], [0, 30, 0, 1]]) {
    city.lampSpots.push({ x: cx + dx, z: cz + dz, nx, nz, warm: false });
  }
  // pay kiosk
  const kiosk = new THREE.Group();
  const km = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: .6 }));
  km.position.set(cx - 34, 1.65, cz + 38); km.castShadow = true; kiosk.add(km);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.1), new THREE.MeshStandardMaterial({ color: 0x87b8c4, emissive: 0x3a6a75, emissiveIntensity: 1, roughness: .2 }));
  win.position.set(cx - 34, 1.9, cz + 40.01); kiosk.add(win);
  s.add(kiosk);
  city.colliders.push({ minX: cx - 36.5, maxX: cx - 31.5, minZ: cz + 36, maxZ: cz + 40, h: 3 });
  city.neonPools.push({ x: cx - 34, z: cz + 42, color: new THREE.Color('#59f5c6').multiplyScalar(.2), sx: 12, sz: 7 });
}

/* ================================================================ */
function buildConstruction(city, cx, cz, dirtMat, curbGeoms) {
  const s = city.scene;
  const rand = city.rand;
  addMesh(s, flatGeo(100, 100, cx, .141, cz, 8, 8), dirtMat, false, true);
  addCurbRing(city, cx, cz, curbGeoms);
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a9890, roughness: .9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: .7, metalness: .4 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd6a51f, roughness: .6, metalness: .3 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xeb5b1e, roughness: .7 });

  // chainlink fence around with a gap on the south
  const fence = [];
  for (let i = -46; i <= 46; i += 3.6) {
    if (i > 10 && i < 22) continue;
    fence.push(boxGeo(.08, 2.1, .08, cx + i, 1.2, cz - 46));
    fence.push(boxGeo(.08, 2.1, .08, cx + i, 1.2, cz + 46));
    fence.push(boxGeo(.08, 2.1, .08, cx - 46, 1.2, cz + i));
    fence.push(boxGeo(.08, 2.1, .08, cx + 46, 1.2, cz + i));
  }
  const meshMat = new THREE.MeshStandardMaterial({ color: 0x8a9297, transparent: true, opacity: .24, side: THREE.DoubleSide, roughness: .8, metalness: .5 });
  for (const z of [cz - 46, cz + 46]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(92, 2.0), meshMat);
    pl.position.set(cx, 1.2, z); s.add(pl);
  }
  for (const x of [cx - 46, cx + 46]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(92, 2.0), meshMat);
    pl.rotation.y = HP; pl.position.set(x, 1.2, cz); s.add(pl);
  }
  addMesh(s, mergeGeometries(fence), city.fenceMat, false, false);

  // unfinished building
  const bx = cx - 6, bz = cz + 2, bw = 24, bd = 20;
  const frame = [];
  for (let level = 0; level < 4; level++) {
    const y = 3.6 * level;
    if (level > 0) frame.push(boxGeo(bw, .35, bd, bx, y, bz));
    for (const ox of [-bw / 2 + .5, bw / 2 - .5]) {
      for (const oz of [-bd / 2 + .5, bd / 2 - .5]) {
        frame.push(boxGeo(.65, 3.6, .65, bx + ox, y + 1.8, bz + oz));
      }
    }
    for (let i = 1; i < 4; i++) {
      frame.push(boxGeo(.5, 3.6, .5, bx - bw / 2 + i * (bw / 4), y + 1.8, bz + bd / 2 - .5));
    }
  }
  addMesh(s, mergeGeometries(frame), concrete, true, true);
  city.colliders.push({ minX: bx - bw / 2, maxX: bx + bw / 2, minZ: bz - bd / 2, maxZ: bz + bd / 2, h: 15 });
  addMesh(s, new THREE.BoxGeometry(bw, .8, bd), concrete, true, true).position.set(bx, 15.4, bz);

  // crane
  const tx = cx + 30, tz = cz - 22;
  const crane = [];
  const towerH = 46;
  for (const ox of [-1.3, 1.3]) for (const oz of [-1.3, 1.3]) crane.push(boxGeo(.22, towerH, .22, tx + ox, towerH / 2, tz + oz));
  for (let y = 2; y < towerH; y += 2.4) {
    crane.push(boxGeo(2.9, .1, .1, tx, y, tz - 1.3));
    crane.push(boxGeo(2.9, .1, .1, tx, y, tz + 1.3));
    crane.push(boxGeo(.1, .1, 2.9, tx - 1.3, y, tz));
    crane.push(boxGeo(.1, .1, 2.9, tx + 1.3, y, tz));
  }
  crane.push(boxGeo(2.2, 2.2, 2.2, tx, towerH + 1.2, tz));
  crane.push(boxGeo(30, .7, .9, tx + 9, towerH + 3.2, tz));
  crane.push(boxGeo(11, .7, .9, tx - 6.4, towerH + 3.2, tz));
  crane.push(boxGeo(2.2, 2.2, 2.2, tx - 11, towerH + 3.2, tz));
  for (let i = 0; i < 10; i++) {
    const x = tx + 1.5 + i * 2.8;
    const b = boxGeo(.12, .12, 2.8); b.rotateX(.5); b.translate(x, towerH + 2.2, tz); crane.push(b);
  }
  crane.push(boxGeo(.08, 14, .08, tx + 23, towerH - 4, tz));
  crane.push(boxGeo(1.6, .9, 1.6, tx + 23, towerH - 11, tz));
  addMesh(s, mergeGeometries(crane), yellow, true, true);
  city.colliders.push({ minX: tx - 2, maxX: tx + 2, minZ: tz - 2, maxZ: tz + 2, h: towerH });
  city.signGlowPts.push(tx, towerH + 5, tz);
  city.signGlowCols.push(1, .1, .05);

  // containers
  const containerMats = [new THREE.MeshStandardMaterial({ color: 0x9a3b2a, roughness: .8 }), new THREE.MeshStandardMaterial({ color: 0x345d72, roughness: .8 })];
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(8, 2.7, 3), containerMats[i % 2]);
    c.position.set(cx + 30 + (i % 2) * 4, 1.55, cz + 26 + Math.floor(i / 2) * 4);
    c.castShadow = true; c.receiveShadow = true; s.add(c);
  }
  // barriers & cones
  const barriers = [], cones = [];
  for (let i = 0; i < 10; i++) {
    const x = cx - 20 + i * 4.2, z = cz - 34;
    barriers.push(boxGeo(3.8, .85, .25, x, .6, z));
  }
  for (let i = 0; i < 16; i++) {
    const x = cx + range(rand, -38, 38), z = cz + range(rand, -38, 38);
    cones.push(new THREE.ConeGeometry(.22, .75, 6).translate(x, .55, z));
  }
  addMesh(s, mergeGeometries(barriers), orange, true, true);
  addMesh(s, mergeGeometries(cones), orange, false, true);
  // construction sign
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.2), new THREE.MeshBasicMaterial({ map: signTex('CONSTRUCTION', '#ffb347', 'KEEP OUT'), toneMapped: false }));
  sign.position.set(cx + 18, 2.4, cz - 45.5);
  s.add(sign);
  city.signGlowPts.push(cx + 18, 2.4, cz - 44);
  city.signGlowCols.push(1, .6, .2);
}

/* ================================================================ */
function buildOutskirts(city) {
  const s = city.scene;
  const rand = city.rand;
  const railGeoms = [];
  const B = WORLD.half + 9;
  for (const side of [-1, 1]) {
    for (let t = -WORLD.half; t < WORLD.half; t += 9) {
      // z sides
      railGeoms.push(boxGeo(8.4, .18, .16, t + 4.2, .75, side * B));
      railGeoms.push(boxGeo(.16, .8, .16, t + 4.2, .4, side * B));
      // x sides
      railGeoms.push(boxGeo(.16, .18, 8.4, side * B, .75, t + 4.2));
      railGeoms.push(boxGeo(.16, .8, .16, side * B, .4, t + 4.2));
    }
  }
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5e6468, metalness: .7, roughness: .45 });
  addMesh(s, mergeGeometries(railGeoms), railMat, false, false);

  // distant skyline planes
  const skyMat = new THREE.MeshBasicMaterial({ map: skylineTex, transparent: true, depthWrite: false, fog: true, toneMapped: true, opacity: .92, color: 0x9aa6b2 });
  for (const [x, z, ry] of [[0, -830, 0], [0, 830, Math.PI], [830, 0, -HP], [-830, 0, HP]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1800, 280), skyMat);
    p.position.set(x, 95, z); p.rotation.y = ry;
    s.add(p);
  }

  // mountains
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x1a282b, roughness: 1, flatShading: true });
  const mg = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rand() * .18;
    const r = range(rand, 780, 1150);
    const h = range(rand, 120, 340), w = range(rand, 180, 420);
    const g = new THREE.ConeGeometry(w, h, 5 + Math.floor(rand() * 3), 1);
    g.rotateY(rand() * Math.PI);
    g.translate(Math.cos(a) * r, h / 2 - 25, Math.sin(a) * r);
    mg.push(g);
  }
  addMesh(s, mergeGeometries(mg), mountainMat, false, false);

  // roadside hoardings at the city limits
  for (let i = 0; i < 4; i++) {
    const ang = i * HP;
    const x = Math.cos(ang) * (WORLD.half + 5), z = Math.sin(ang) * (WORLD.half + 5);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), new THREE.MeshBasicMaterial({ map: adTex(i % 3), toneMapped: false, side: THREE.DoubleSide }));
    b.position.set(x, 8, z);
    b.rotation.y = -ang + HP;
    s.add(b);
  }
}



/* ================================================================ */
function buildPickups(city) {
  const positions = [
    [0, 74], [0, -152], [0, 320], [0, -345],
    [186, 0], [-208, 0], [318, 0], [-330, 0],
    [118, 118], [-118, -118], [236, -236], [-236, 236],
  ];
  const group = new THREE.Group();
  city.scene.add(group);
  const coreGeo = new THREE.OctahedronGeometry(.55, 0);
  const ringGeo = new THREE.TorusGeometry(1.0, .045, 6, 22);
  const beamGeo = new THREE.CylinderGeometry(.18, .55, 26, 8, 1, true);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffc24b, toneMapped: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8, toneMapped: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffc24b, transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });

  positions.forEach(([x, z], i) => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 2.0; root.add(core);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 2.0; ring.rotation.x = HP * .5; root.add(ring);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 13; root.add(beam);
    const glow = new THREE.Sprite(glowMat);
    glow.position.y = 2.0; glow.scale.set(6, 6, 1); root.add(glow);
    group.add(root);
    city.pickups.push({ root, core, ring, glow, x, z, collected: false, collectedT: 0, phase: i * 1.7, cash: 350 });
    city.signGlowPts.push(x, 2, z);
    city.signGlowCols.push(1, .65, .2);
  });
  city.pickupGroup = group;
  city.pickupGlowMat = glowMat;
  city.pickupBeamMat = beamMat;
}

/* ================================================================ */
export function updatePlaces(city, dt, elapsed) {
  for (const p of city.pickups) {
    if (p.collected) {
      p.collectedT += dt;
      const k = Math.min(1, p.collectedT / .45);
      p.root.scale.setScalar(Math.max(.001, 1 - k));
      p.root.position.y = k * 8;
      p.root.visible = k < 1;
      continue;
    }
    p.core.rotation.y += dt * 1.8;
    p.core.rotation.x += dt * .7;
    p.core.position.y = 2.0 + Math.sin(elapsed * 2.1 + p.phase) * .3;
    p.ring.rotation.z += dt * 1.2;
    p.ring.position.y = p.core.position.y;
    p.glow.position.y = p.core.position.y;
  }
  if (city.pickupBeamMat) city.pickupBeamMat.opacity = .07 + Math.sin(elapsed * 2.4) * .035;
  if (city.pickupGlowMat) city.pickupGlowMat.opacity = .45 + Math.sin(elapsed * 2.8) * .18;
  if (city.sculpture) {
    city.sculpture.crystal.rotation.y += dt * .55;
    city.sculpture.crystal.rotation.x = Math.sin(elapsed * .4) * .2;
    city.sculpture.crystal.position.y = 8.2 + Math.sin(elapsed * 1.1) * .35;
    city.sculpture.ring.rotation.z += dt * .3;
    city.sculpture.glow.material.opacity = .4 + Math.sin(elapsed * 1.7) * .12;
  }
  if (city.fountainJet) city.fountainJet.scale.y = .9 + Math.sin(elapsed * 8) * .08;
}
