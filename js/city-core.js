import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  asphaltTex, sidewalkTex, roofTex, glowTex, poolTex, signTex, adTex,
  storefrontTex, getFacade, rng,
} from './textures.js';
import { WORLD } from './config.js';
import { paint, boxGeo, cylGeo, flatGeo, mergeMesh, wallPlane, pick, range } from './build.js';
import { buildPlaces, updatePlaces } from './places.js';

const HP = Math.PI / 2;

const SIGN_TEXTS = [
  ['RAMEN', '#ff5b21', 'OPEN LATE'], ['NIGHT FM', '#59f5c6', '101.9'], ['KOBRA', '#ff3e7a', 'MOTORS'],
  ['TURBO', '#3b8cff', 'FUEL'], ['SUSHI', '#ffc24b', '24H'], ['PARTS', '#c46bff', 'NO LIMIT'],
  ['MOTEL', '#ff4d3d', 'VACANCY'], ['ARCADE', '#5ee7ff', 'PLAY'], ['APEX', '#ff5b21', 'GARAGE'],
  ['NOODLE', '#ffa04d', 'HOT'], ['TATTOO', '#ff6bd6', 'INK'], ['CAFE', '#ffd36b', 'OPEN'],
  ['DINER', '#ff7a38', 'MIDNIGHT'], ['AUTO', '#7dffb0', 'SERVICE'],
];

const TINTS = ['#d8d4cc', '#c9d0d6', '#b8bcc0', '#d2c3ae', '#aeb7bf', '#cac5b8', '#bfc6ca', '#d3cdc2'];

export class City {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.rand = rng(2024);
    this.colliders = [];
    this.pickups = [];
    this.parkingSpots = [];
    this.blockTypes = this._blockTypes();
    this.roadCoords = [];
    for (let i = 0; i <= WORLD.grid; i++) this.roadCoords.push(-WORLD.half + i * WORLD.spacing);
    this.blockCenters = [];
    for (let i = 0; i < WORLD.grid; i++) {
      this.blockCenters.push({ x: -WORLD.half + WORLD.spacing / 2 + i * WORLD.spacing });
    }

    this.wallGeoms = [[], [], []];
    this.roofGeoms = [];
    this.wallTints = [[], [], []];
    this.storeGeoms = [[], []];
    this.curbGeoms = [];
    this.markWhite = [];
    this.markYellow = [];
    this.poleGeoms = [];
    this.lampGeoms = [];
    this.benchGeoms = [];
    this.fenceGeoms = [];
    this.neonGeoms = [];
    this.glassGeoms = [];
    this.propDarkGeoms = [];
    this.propLightGeoms = [];
    this.planterGeoms = [];
    this.lampSpots = [];
    this.signSpots = [];
    this.treeSpots = [];
    this.billboardSpots = [];
    this.beaconSpots = [];
    this.neonPools = [];
    this.signGlowPts = [];
    this.signGlowCols = [];
    this.lampPts = [];
    this.lampCols = [];
    this.extraMeshes = [];
    this.animBeacons = [];

    this._materials();
    this.buildBase();
    this.buildRoads();
    this.buildBlocks();
    buildPlaces(this);
    this.finalize();
  }

  /* ================================================================ */
  _blockTypes() {
    const t = {};
    t['1,2'] = 'park'; t['4,4'] = 'plaza'; t['5,3'] = 'parking';
    t['2,5'] = 'construction'; t['4,2'] = 'landmark'; t['6,5'] = 'park';
    return t;
  }

  _materials() {
    this.facades = [0, 1, 2].map(i => getFacade(i));
    this.wallMats = this.facades.map(f => new THREE.MeshStandardMaterial({
      map: f.tex, emissiveMap: f.emi, emissive: 0xffffff, emissiveIntensity: .08,
      vertexColors: true, roughness: .86, metalness: .06, envMapIntensity: .22,
    }));
    this.roofMat = new THREE.MeshStandardMaterial({ color: 0x464b50, roughness: .92, metalness: .12, map: roofTex });
    this.sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, color: 0xb0b4b6, roughness: .94, metalness: 0 });
    this.curbMat = new THREE.MeshStandardMaterial({ color: 0x9ba0a3, roughness: .9 });
    this.asphaltV = asphaltTex.clone();
    this.asphaltV.repeat.set(1.4, 92); this.asphaltV.needsUpdate = true;
    this.asphaltH = asphaltTex.clone();
    this.asphaltH.repeat.set(92, 1.4); this.asphaltH.needsUpdate = true;
    this.roadMatV = new THREE.MeshStandardMaterial({ map: this.asphaltV, roughness: .74, metalness: .1, envMapIntensity: .5, color: 0xb9bcc0 });
    this.roadMatH = new THREE.MeshStandardMaterial({ map: this.asphaltH, roughness: .74, metalness: .1, envMapIntensity: .5, color: 0xb9bcc0 });
    this.markWhiteMat = new THREE.MeshStandardMaterial({ color: 0xd8dcda, roughness: .6, emissive: 0x555555, emissiveIntensity: .02 });
    this.markYellowMat = new THREE.MeshStandardMaterial({ color: 0xd9a433, roughness: .6, emissive: 0x775511, emissiveIntensity: .02 });
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: .55, metalness: .6 });
    this.lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 1 });
    this.neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.storeTexs = [storefrontTex(4), storefrontTex(17)];
    this.storeMats = this.storeTexs.map(t => new THREE.MeshStandardMaterial({
      map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .22, roughness: .7, metalness: .05,
    }));
    this.glassMat = new THREE.MeshPhysicalMaterial({ color: 0x22313c, roughness: .12, metalness: .35, transparent: true, opacity: .38, envMapIntensity: 1.2, side: THREE.DoubleSide });
    this.planterMat = new THREE.MeshStandardMaterial({ color: 0x3c403f, roughness: .95 });
    this.fenceMat = new THREE.MeshStandardMaterial({ color: 0x7b7f81, roughness: .6, metalness: .4 });
    this.benchMat = new THREE.MeshStandardMaterial({ color: 0x44342a, roughness: .8 });
  }

  /* ================================================================ */
  buildBase() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      new THREE.MeshStandardMaterial({ color: 0x1a211d, roughness: 1 })
    );
    ground.rotation.x = -HP; ground.position.y = -.35;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;

    // concrete block slabs for ordinary blocks
    this.blockSlabGeoms = [];
    for (let bx = 0; bx < WORLD.grid; bx++) {
      for (let bz = 0; bz < WORLD.grid; bz++) {
        const type = this.blockTypes[`${bx},${bz}`];
        if (type) continue;
        const cx = this.blockCenters[bx].x, cz = this.blockCenters[bz].x;
        this.blockSlabGeoms.push(flatGeo(100, 100, cx, .14, cz, 20, 20));
        // curbs
        const c = .18;
        this.curbGeoms.push(boxGeo(100.6, .16, .5, cx, .08, cz - 50));
        this.curbGeoms.push(boxGeo(100.6, .16, .5, cx, .08, cz + 50));
        this.curbGeoms.push(boxGeo(.5, .16, 100.6, cx - 50, .08, cz));
        this.curbGeoms.push(boxGeo(.5, .16, 100.6, cx + 50, .08, cz));
      }
    }
    const slab = mergeMesh(this.blockSlabGeoms, this.sidewalkMat, false, true);
    if (slab) { this.scene.add(slab); this.slabMesh = slab; }
    const curb = mergeMesh(this.curbGeoms, this.curbMat, false, true);
    if (curb) this.scene.add(curb);
  }

  /* ================================================================ */
  buildRoads() {
    const L = WORLD.size + 28;
    const vGeos = [], hGeos = [];
    for (const x of this.roadCoords) vGeos.push(flatGeo(WORLD.road, L, x, .002, 0, 1, 1));
    for (const z of this.roadCoords) hGeos.push(flatGeo(L, WORLD.road, 0, .005, z, 1, 1));
    const vm = new THREE.Mesh(mergeGeometries(vGeos), this.roadMatV);
    vm.receiveShadow = true; vm.matrixAutoUpdate = false;
    const hm = new THREE.Mesh(mergeGeometries(hGeos), this.roadMatH);
    hm.receiveShadow = true; hm.matrixAutoUpdate = false;
    this.scene.add(vm, hm);
    this.roadMeshes = [vm, hm];

    /* markings */
    const isNearCross = (v, list) => {
      for (const c of list) if (Math.abs(v - c) < 12) return true;
      return false;
    };
    const span = WORLD.size / 2 - 2;
    const step = 9;
    for (const rx of this.roadCoords) {
      for (let z = -span; z < span; z += step) {
        if (isNearCross(z, this.roadCoords) || isNearCross(z + step, this.roadCoords)) continue;
        const zc = z + step / 2;
        // lane dashes left/right
        this.markWhite.push(flatGeo(.15, 3.4, rx - 4.5, .012, zc));
        this.markWhite.push(flatGeo(.15, 3.4, rx + 4.5, .012, zc));
        // edge lines
        this.markWhite.push(flatGeo(.13, 8.6, rx - 8.2, .012, zc));
        this.markWhite.push(flatGeo(.13, 8.6, rx + 8.2, .012, zc));
        // centre yellow
        for (const o of [-.28, .28]) this.markYellow.push(flatGeo(.12, 8.6, rx + o, .013, zc));
      }
    }
    for (const rz of this.roadCoords) {
      for (let x = -span; x < span; x += step) {
        if (isNearCross(x, this.roadCoords) || isNearCross(x + step, this.roadCoords)) continue;
        const xc = x + step / 2;
        this.markWhite.push(flatGeo(3.4, .15, xc, .012, rz - 4.5));
        this.markWhite.push(flatGeo(3.4, .15, xc, .012, rz + 4.5));
        this.markWhite.push(flatGeo(8.6, .13, xc, .012, rz - 8.2));
        this.markWhite.push(flatGeo(8.6, .13, xc, .012, rz + 8.2));
        for (const o of [-.28, .28]) this.markYellow.push(flatGeo(8.6, .12, xc, .013, rz + o));
      }
    }
    // crosswalks
    for (const rx of this.roadCoords) {
      for (const rz of this.roadCoords) {
        for (let s = -7.2; s <= 7.2; s += 1.55) {
          this.markWhite.push(flatGeo(.72, 3.4, rx + s, .014, rz - 11.3));
          this.markWhite.push(flatGeo(.72, 3.4, rx + s, .014, rz + 11.3));
          this.markWhite.push(flatGeo(3.4, .72, rx - 11.3, .014, rz + s));
          this.markWhite.push(flatGeo(3.4, .72, rx + 11.3, .014, rz + s));
        }
      }
    }
    const wm = new THREE.Mesh(mergeGeometries(this.markWhite), this.markWhiteMat);
    wm.receiveShadow = true; this.scene.add(wm);
    const ym = new THREE.Mesh(mergeGeometries(this.markYellow), this.markYellowMat);
    this.scene.add(ym);
  }

  /* ================================================================ */
  buildBlocks() {
    for (let bx = 0; bx < WORLD.grid; bx++) {
      for (let bz = 0; bz < WORLD.grid; bz++) {
        const type = this.blockTypes[`${bx},${bz}`] || 'city';
        const cx = this.blockCenters[bx].x;
        const cz = this.blockCenters[bz].x;
        if (type === 'park' || type === 'parking' || type === 'construction' || type === 'plaza') continue;
        if (type === 'landmark') { this.buildLandmark(cx, cz); this.addStreetTrees(cx, cz); continue; }
        this.buildCityBlock(cx, cz);
        this.addStreetTrees(cx, cz);
      }
    }
  }

  buildCityBlock(cx, cz) {
    const rand = this.rand;
    const dist = Math.hypot(cx, cz);
    const downtown = Math.max(0, 1 - dist / 390);
    const layouts = [[2, 2], [2, 2], [2, 1], [1, 2], [3, 2], [2, 3], [3, 3], [2, 2]];
    const [nx, nz] = pick(rand, layouts);
    const region = 88;
    const cw = region / nx, cd = region / nz;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        if (rand() < .1) continue;
        const cellX = cx - region / 2 + cw * (ix + .5);
        const cellZ = cz - region / 2 + cd * (iz + .5);
        const margin = 1.6 + rand() * 3.4;
        const w = cw - margin * 2, d = cd - margin * 2;
        if (w < 7 || d < 7) continue;
        let h = 9 + rand() * 16 + downtown * (22 + rand() * 80) * (.55 + rand() * .85);
        if (rand() < .05 + downtown * .13) h += 24 + rand() * 55;
        h = Math.min(h, 158);
        if (rand() < .07) h = 6 + rand() * 5;
        this.addBuilding(cx + (cellX - cx), cz + (cellZ - cz), w + (cellX - cx) * 0, d, h, { edgeBlock: { cx, cz } });
      }
    }
  }

  buildLandmark(cx, cz) {
    // plaza style slab around tower
    this.blockSlabGeoms2 = this.blockSlabGeoms2 || [];
    this.blockSlabGeoms2.push(flatGeo(100, 100, cx, .14, cz, 20, 20));
    const h = 202;
    this.addBuilding(cx, cz, 42, 42, h, { landmark: true, edgeBlock: { cx, cz } });
    // crown rings
    const rings = [[46, 4.2], [37, 3.0], [28, 2.2]];
    const col = new THREE.Color('#ff5b21');
    for (const [r, t] of rings) {
      const g = new THREE.TorusGeometry(r, .55, 8, 40);
      g.rotateX(HP); g.translate(cx, .14 + h + 4 + t * 2, cz);
      this.neonGeoms.push(paint(g, col));
    }
    const spire = cylGeo(.35, .9, 26, 6, cx, .14 + h + 20, cz);
    this.roofGeoms.push(spire);
    // big diagonal crown blade
    const blade = boxGeo(1.2, 18, 8, cx + 16, .14 + h + 12, cz);
    this.neonGeoms.push(paint(blade, new THREE.Color('#59f5c6')));
    this.beaconSpots.push({ x: cx, y: .14 + h + 34, z: cz, color: new THREE.Color('#ff5b21') });
    // rooftop sign
    const tex = signTex('APEX', '#ff5b21', 'TOWER 09');
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 8), mat);
    sign.position.set(cx, .14 + h + 10, cz + 21.3);
    this.scene.add(sign);
    this.extraMeshes.push(sign);
    this.signGlowPts.push(cx, .14 + h + 10, cz + 24);
    this.signGlowCols.push(1, .35, .12);
  }

  /* ================================================================ */
  addBuilding(cx, cz, w, d, h, opts = {}) {
    const rand = this.rand;
    const base = .14;
    const tint = new THREE.Color(pick(rand, TINTS)).multiplyScalar(range(rand, .82, 1.08));
    const variant = Math.floor(rand() * 3);
    const uOff = Math.floor(rand() * 4) / 4;
    const wallH = h;
    const faces = [
      { w, x: cx, z: cz + d / 2, ry: 0, nx: 0, nz: 1 },
      { w, x: cx, z: cz - d / 2, ry: Math.PI, nx: 0, nz: -1 },
      { w: d, x: cx + w / 2, z: cz, ry: HP, nx: 1, nz: 0 },
      { w: d, x: cx - w / 2, z: cz, ry: -HP, nx: -1, nz: 0 },
    ];
    for (const f of faces) {
      const g = wallPlane(f.w, wallH, f.x, base + wallH / 2, f.z, f.ry, f.w / 12.2, wallH / 13.6, uOff);
      paint(g, tint);
      this.wallGeoms[variant].push(g);
    }
    this.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h });

    /* roof */
    const roofY = base + h;
    this.roofGeoms.push(boxGeo(w + .5, .5, d + .5, cx, roofY + .15, cz));
    const parapetT = .35, parapetH = .8;
    this.roofGeoms.push(boxGeo(w + .6, parapetH, parapetT, cx, roofY + .7, cz + d / 2));
    this.roofGeoms.push(boxGeo(w + .6, parapetH, parapetT, cx, roofY + .7, cz - d / 2));
    this.roofGeoms.push(boxGeo(parapetT, parapetH, d + .6, cx + w / 2, roofY + .7, cz));
    this.roofGeoms.push(boxGeo(parapetT, parapetH, d + .6, cx - w / 2, roofY + .7, cz));
    if (h > 12 && rand() < .8) {
      const units = 1 + Math.floor(rand() * Math.min(4, Math.floor(w * d / 110)));
      for (let i = 0; i < units; i++) {
        const uw = range(rand, 1.5, 4), ud = range(rand, 1.5, 4), uh = range(rand, .6, 1.8);
        this.roofGeoms.push(boxGeo(uw, uh, ud, cx + range(rand, -w / 2 + 3, w / 2 - 3), roofY + .4 + uh / 2, cz + range(rand, -d / 2 + 3, d / 2 - 3)));
      }
    }
    if (h > 24 && rand() < .4) {
      const tx = cx + range(rand, -w / 3, w / 3), tz = cz + range(rand, -d / 3, d / 3);
      this.roofGeoms.push(cylGeo(.9, 1.0, 1.8, 8, tx, roofY + 1.2, tz));
      this.roofGeoms.push(cylGeo(.9, .9, .4, 8, tx, roofY + 2.25, tz));
    }
    if (h > 55) {
      const ax = cx + range(rand, -w / 3, w / 3), az = cz + range(rand, -d / 3, d / 3);
      const ah = range(rand, 5, 15);
      this.roofGeoms.push(cylGeo(.06, .16, ah, 5, ax, roofY + ah / 2, az));
      this.beaconSpots.push({ x: ax, y: roofY + ah, z: az, color: new THREE.Color('#ff3a2a') });
    }
    if (h > 46 && rand() < .38) {
      const c = new THREE.Color(pick(rand, ['#59f5c6', '#ff5b21', '#ffd36b', '#4d9bff', '#ff5ea8']));
      const t = .22;
      this.neonGeoms.push(paint(boxGeo(w + .3, t, t, cx, roofY + .3, cz + d / 2 + .15), c));
      this.neonGeoms.push(paint(boxGeo(w + .3, t, t, cx, roofY + .3, cz - d / 2 - .15), c));
      this.neonGeoms.push(paint(boxGeo(t, t, d + .3, cx + w / 2 + .15, roofY + .3, cz), c));
      this.neonGeoms.push(paint(boxGeo(t, t, d + .3, cx - w / 2 - .15, roofY + .3, cz), c));
    }

    /* street facing details */
    if (opts.edgeBlock) {
      const bcx = opts.edgeBlock.cx, bcz = opts.edgeBlock.cz;
      const blockEdge = 50;
      const nearX = Math.abs(Math.abs(cx - bcx) + w / 2 - blockEdge) < 6;
      const nearZ = Math.abs(Math.abs(cz - bcz) + d / 2 - blockEdge) < 6;
      for (const f of faces) {
        const distX = Math.abs(f.nx) > 0 ? Math.abs(Math.abs(cx - bcx) + w / 2 - blockEdge) : Math.abs(Math.abs(cz - bcz) + d / 2 - blockEdge);
        const edgeFace = Math.abs(f.nx) > 0 ? nearX : nearZ;
        if (!edgeFace) continue;
        if (!opts.landmark && rand() < .58) {
          const sg = wallPlane(f.w - .4, 4.1, f.x + f.nx * .08, base + 2.1, f.z + f.nz * .08, f.ry, (f.w - .4) / 25, 1, rand());
          this.storeGeoms[rand() < .5 ? 0 : 1].push(sg);
        }
        if (this.signSpots.length < 46 && rand() < .26 && h > 7) {
          this.signSpots.push({
            x: f.x + f.nx * .18, z: f.z + f.nz * .18, ry: f.ry, w: f.w, h,
            nx: f.nx, nz: f.nz,
            y: Math.min(h - 2.4, range(rand, 5.6, 15)),
          });
        }
      }
    }

    /* billboards */
    if (h > 65 && this.billboardSpots.length < 4 && rand() < .32) {
      this.billboardSpots.push({ x: cx, z: cz + d / 2 - 2, y: roofY + 4, ry: 0, w: Math.min(w * .8, 22) });
    }
  }

  addStreetTrees(cx, cz) {
    const rand = this.rand;
    const sides = [
      { x: cx, z: cz - 46.5, nx: 0, nz: -1 },
      { x: cx, z: cz + 46.5, nx: 0, nz: 1 },
      { x: cx - 46.5, z: cz, nx: -1, nz: 0 },
      { x: cx + 46.5, z: cz, nx: 1, nz: 0 },
    ];
    for (const s of sides) {
      if (rand() < .44) {
        const along = range(rand, -38, 38);
        this.treeSpots.push({
          x: s.x + s.nz * along, z: s.z + s.nx * along,
          s: range(rand, .8, 1.25), planter: true,
        });
      }
      if (rand() < .36) {
        const along = range(rand, -38, 38);
        const out = 47.5;
        this.lampSpots.push({
          x: cx + s.nx * out + s.nz * along,
          z: cz + s.nz * out + s.nx * along,
          nx: s.nx, nz: s.nz,
          warm: rand() < .72,
        });
      }
    }
  }

  /* ================================================================ */
  finalize() {
    /* walls */
    for (let i = 0; i < 3; i++) {
      const m = mergeMesh(this.wallGeoms[i], this.wallMats[i], true, true);
      if (m) this.scene.add(m);
    }
    const roof = mergeMesh(this.roofGeoms, this.roofMat, true, true);
    if (roof) this.scene.add(roof);
    const store0 = mergeMesh(this.storeGeoms[0], this.storeMats[0], false, true);
    const store1 = mergeMesh(this.storeGeoms[1], this.storeMats[1], false, true);
    if (store0) this.scene.add(store0);
    if (store1) this.scene.add(store1);
    if (this.blockSlabGeoms2) {
      const s2 = mergeMesh(this.blockSlabGeoms2, this.sidewalkMat, false, true);
      if (s2) this.scene.add(s2);
    }
    const neon = mergeMesh(this.neonGeoms, this.neonMat, false, false);
    if (neon) { this.neonMesh = neon; this.scene.add(neon); }

    this.buildLamps();
    this.buildTrees();
    this.buildNeonSigns();
    this.buildBillboards();
    this.buildArch();
    this.buildTrafficSignals();
    this.buildGlowSystems();
    this.buildBeacons();
    this.buildPuddles();
  }

  buildGlowSystems() {
    // lamp halos
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.lampPts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.lampCols, 3));
    this.lampGlowMat = new THREE.PointsMaterial({
      map: glowTex, size: 4.6, transparent: true, opacity: 1, vertexColors: true,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false,
    });
    this.lampGlow = new THREE.Points(g, this.lampGlowMat);
    this.scene.add(this.lampGlow);

    // neon halos
    if (this.signGlowPts.length) {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(this.signGlowPts, 3));
      sg.setAttribute('color', new THREE.Float32BufferAttribute(this.signGlowCols, 3));
      this.signGlowMat = new THREE.PointsMaterial({
        map: glowTex, size: 7.5, transparent: true, opacity: 1, vertexColors: true,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      this.signGlow = new THREE.Points(sg, this.signGlowMat);
      this.scene.add(this.signGlow);
    }

    // ground light pools
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-HP);
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const inst = new THREE.InstancedMesh(pg, this.poolMat, this.neonPools.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
    this.neonPools.forEach((p, i) => {
      pos.set(p.x, .175, p.z); sc.set(p.sx || 12, 1, p.sz || 9);
      m4.compose(pos, q, sc); inst.setMatrixAt(i, m4);
      inst.setColorAt(i, p.color);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.poolMesh = inst;
    this.scene.add(inst);
  }

  buildLamps() {
    const rand = this.rand;
    for (const l of this.lampSpots) {
      const px = l.x, pz = l.z;
      const dirX = l.nx, dirZ = l.nz;
      this.poleGeoms.push(cylGeo(.075, .11, 7.2, 7, px, 3.6 + .14, pz));
      // arm toward road
      const arm = boxGeo(.11, .11, 3.0);
      arm.rotateY(Math.atan2(dirX, dirZ));
      arm.translate(px + dirX * 1.3, 7.15, pz + dirZ * 1.3);
      this.poleGeoms.push(arm);
      const hx = px + dirX * 2.75, hz = pz + dirZ * 2.75;
      const warm = new THREE.Color(l.warm ? '#ffb465' : '#bcd6ff');
      const head = boxGeo(.6, .16, .34, hx, 7.08, hz);
      head.rotateY(0);
      this.lampGeoms.push(paint(head, warm));
      this.lampPts.push(hx, 7.0, hz);
      this.lampCols.push(warm.r, warm.g, warm.b);
      this.neonPools.push({ x: px + dirX * 6.4, z: pz + dirZ * 6.4, color: warm.clone().multiplyScalar(.8), sx: 12, sz: 9 });
      // small base
      this.poleGeoms.push(cylGeo(.22, .28, .35, 8, px, .31, pz));
      if (rand() < .5) this.treeSpots.push({ x: px + dirZ * 3.3, z: pz + dirX * 3.3, s: range(rand, .7, 1.1), planter: true });
    }
    const poles = mergeMesh(this.poleGeoms, this.poleMat, true, true);
    if (poles) this.scene.add(poles);
    const heads = mergeMesh(this.lampGeoms, this.lampMat, false, false);
    if (heads) { this.lampMesh = heads; this.scene.add(heads); }
  }

  buildTrees() {
    const trunkGeo = new THREE.CylinderGeometry(.15, .24, 3.4, 6);
    trunkGeo.translate(0, 1.7, 0);
    const crownGeo = mergeGeometries([
      new THREE.IcosahedronGeometry(1.6, 1).translate(0, 4.2, 0),
      new THREE.IcosahedronGeometry(1.15, 1).translate(.6, 5.1, .4),
      new THREE.IcosahedronGeometry(1.0, 1).translate(-.5, 4.9, -.4),
    ], false);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a382a, roughness: .95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, flatShading: true });
    const N = this.treeSpots.length;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
    const crowns = new THREE.InstancedMesh(crownGeo, leafMat, N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
    const col = new THREE.Color();
    const rand = rng(55);
    this.treeSpots.forEach((t, i) => {
      const s = t.s || 1;
      pos.set(t.x, .14, t.z); sc.set(s, s * range(rand, .9, 1.25), s);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
      m4.compose(pos, q, sc); trunks.setMatrixAt(i, m4); crowns.setMatrixAt(i, m4);
      col.setHSL(.27 + rand() * .05, .34 + rand() * .2, .16 + rand() * .1);
      crowns.setColorAt(i, col);
      if (t.planter) {
        this.planterGeoms.push(boxGeo(1.5 * s, .28, 1.5 * s, t.x, .3, t.z));
      }
    });
    trunks.castShadow = false; crowns.castShadow = true;
    trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    this.scene.add(trunks, crowns);
    const planters = mergeMesh(this.planterGeoms, this.planterMat, false, true);
    if (planters) this.scene.add(planters);
  }

  buildNeonSigns() {
    const rand = this.rand;
    let idx = 0;
    for (const s of this.signSpots) {
      if (idx >= 30) break;
      const data = SIGN_TEXTS[idx % SIGN_TEXTS.length];
      idx++;
      const tex = signTex(data[0], data[1], data[2]);
      const w = Math.min(8.2, Math.max(4.2, s.w * .46));
      const h = w * .31;
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(s.x, s.y, s.z);
      mesh.rotation.y = s.ry;
      this.scene.add(mesh);
      this.extraMeshes.push(mesh);
      const color = new THREE.Color(data[1]);
      const gx = s.x + s.nx * (w * .5 + 1.2), gz = s.z + s.nz * (w * .5 + 1.2);
      this.signGlowPts.push(gx, s.y, gz);
      this.signGlowCols.push(color.r, color.g, color.b);
      this.neonPools.push({ x: s.x + s.nx * 7, z: s.z + s.nz * 7, color: color.clone().multiplyScalar(.45), sx: 7, sz: 14 });
      this.signMats = this.signMats || [];
      this.signMats.push({ mat, phase: rand() * 10 });
    }
  }

  buildBillboards() {
    const rand = this.rand;
    this.billboardSpots.forEach((b, i) => {
      const tex = adTex(i % 3);
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.w * .5), mat);
      mesh.position.set(b.x, b.y, b.z);
      mesh.rotation.y = b.ry;
      this.scene.add(mesh);
      this.extraMeshes.push(mesh);
      // supports
      for (const off of [-b.w * .33, b.w * .33]) {
        this.roofGeoms.push(boxGeo(.25, b.y - (b.y - 4), .25, b.x + off, b.y - 2, b.z - .4));
      }
      this.neonPools.push({ x: b.x, z: b.z + 4, color: new THREE.Color('#ff8a3d').multiplyScalar(.22), sx: b.w * .9, sz: b.w * .55 });
      this.signGlowPts.push(b.x, b.y, b.z + .5);
      this.signGlowCols.push(.35, .22, .16);
    });
    const supports = mergeMesh(this.roofGeoms, this.roofMat, false, false);
    if (supports) this.scene.add(supports);
  }

  buildArch() {
    const z = -32;
    const metal = new THREE.MeshStandardMaterial({ color: 0x1a1d23, roughness: .5, metalness: .7 });
    const group = new THREE.Group();
    for (const x of [-11.5, 11.5]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 11, 1.1), metal);
      p.position.set(x, 5.5, z); p.castShadow = true;
      group.add(p);
      this.colliders.push({ minX: x - .6, maxX: x + .6, minZ: z - .6, maxZ: z + .6, h: 11 });
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(25.5, 1.2, 1.3), metal);
    beam.position.set(0, 10.4, z); group.add(beam);
    // neon trim
    const neonMat = new THREE.MeshBasicMaterial({ color: 0xff5b21, toneMapped: false });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(24, .12, .16), neonMat);
    trim.position.set(0, 9.7, z + .68); group.add(trim);
    this.scene.add(group);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(16, 4.4), new THREE.MeshBasicMaterial({ map: signTex('APEX STREET', '#ff5b21', 'NIGHT CITY'), toneMapped: false }));
    plate.position.set(0, 8.3, z + .78);
    this.scene.add(plate);
    this.signGlowPts.push(0, 8.2, z + 2, 0, 8.2, z + 2);
    this.signGlowCols.push(1, .35, .12, 1, .35, .12);
    this.arch = group;
    // colored ground light under arch
    this.neonPools.push({ x: 0, z: z + 5, color: new THREE.Color('#ff5b21').multiplyScalar(.35), sx: 22, sz: 16 });
  }

  buildTrafficSignals() {
    const intersections = [[0, -118], [0, 0], [0, 118], [0, 236], [-118, 0], [118, 0], [-236, 0], [236, 0]];
    const lensGeoms = [];
    const poleGeoms = this.poleGeoms;
    for (const [x, z] of intersections) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          if (Math.random() < .5) continue;
          const px = x + sx * 10.4, pz = z + sz * 10.4;
          poleGeoms.push(cylGeo(.09, .12, 5.2, 6, px, 2.74, pz));
          const box = boxGeo(.46, 1.25, .38, px, 5.3, pz);
          poleGeoms.push(box);
          const cols = ['#2a0a0a', '#2a1e08', '#0a2a12'];
          const active = (sx * sz > 0) ? 2 : 0;
          for (let l = 0; l < 3; l++) {
            const c = new THREE.Color(l === active ? (active === 2 ? '#46ff8a' : '#ff3a2a') : '#1a1d1e');
            const lg = new THREE.SphereGeometry(.11, 6, 5);
            lg.translate(px, 5.72 - l * .32, pz + sz * .22);
            lensGeoms.push(paint(lg, c));
          }
          this.lampPts.push(px, 5.3, pz);
          this.lampCols.push(.15, .3, .2);
        }
      }
    }
    const poles = mergeMesh(poleGeoms, this.poleMat, false, false);
    if (poles) this.scene.add(poles);
    const lenses = mergeMesh(lensGeoms, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false, false);
    if (lenses) this.scene.add(lenses);
  }

  buildBeacons() {
    if (!this.beaconSpots.length) return;
    const pos = [], col = [];
    for (const b of this.beaconSpots) { pos.push(b.x, b.y, b.z); col.push(1, .08, .04); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.beaconMat = new THREE.PointsMaterial({
      map: glowTex, size: 4.2, transparent: true, opacity: .8, vertexColors: true,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.beacons = new THREE.Points(g, this.beaconMat);
    this.scene.add(this.beacons);
  }

  buildPuddles() {
    const rand = rng(61);
    const count = 140;
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-HP);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x0a1019, roughness: .05, metalness: .9, transparent: true, opacity: 0,
      envMapIntensity: 1.4, depthWrite: false,
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
    let i = 0;
    while (i < count) {
      const x = (rand() - .5) * WORLD.size * .95;
      const z = (rand() - .5) * WORLD.size * .95;
      if (!this.isOnRoad(x, z)) continue;
      pos.set(x, .018, z);
      sc.set(range(rand, 2.5, 8), 1, range(rand, 1.4, 4.2));
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
      m4.compose(pos, q, sc); inst.setMatrixAt(i, m4);
      i++;
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.renderOrder = 1;
    this.puddleMat = mat; this.puddles = inst;
    this.scene.add(inst);
  }

  /* ================================================================ */
  isOnRoad(x, z) {
    for (const c of this.roadCoords) {
      if (Math.abs(x - c) < WORLD.road / 2 + .15) return true;
      if (Math.abs(z - c) < WORLD.road / 2 + .15) return true;
    }
    return false;
  }

  surfaceHeightAt(x, z) {
    if (Math.abs(x) > WORLD.half + 4 || Math.abs(z) > WORLD.half + 4) return 0;
    return this.isOnRoad(x, z) ? 0 : .14;
  }

  update(sky, dt, elapsed) {
    const night = sky.night;
    for (const m of this.wallMats) m.emissiveIntensity = .035 + night * 1.28;
    for (const m of this.storeMats) m.emissiveIntensity = .2 + night * 1.35;
    const rain = sky.rainAmount;
    for (const m of [this.roadMatV, this.roadMatH]) {
      m.roughness = .78 - rain * .46;
      m.metalness = .08 + rain * .24;
      m.envMapIntensity = .35 + rain * .65;
      m.color.setScalar(.68 + (1 - rain) * .05);
    }
    this.roadMatV.color.setRGB(.72, .73, .75);
    this.roadMatH.color.setRGB(.72, .73, .75);
    if (this.lampMat) this.lampMat.opacity = .18 + night * .82;
    if (this.lampGlowMat) this.lampGlowMat.opacity = .1 + night * .9;
    if (this.signGlowMat) this.signGlowMat.opacity = .3 + night * .7;
    if (this.poolMat) this.poolMat.opacity = .08 + night * .68 + rain * .12;
    if (this.beaconMat) this.beaconMat.opacity = .25 + Math.abs(Math.sin(elapsed * 2.2)) * .7;
    if (this.puddleMat) this.puddleMat.opacity = rain * .72;
    if (this.signMats) {
      for (const s of this.signMats) {
        const f = .86 + Math.sin(elapsed * 3.1 + s.phase) * .04 + (Math.sin(elapsed * 17 + s.phase * 4) > .96 ? -.4 : 0);
        s.mat.opacity = f;
      }
    }
    // arch lights pulse
    if (this.arch) this.arch.position.y = Math.sin(elapsed * .7) * .02;
    updatePlaces(this, dt, elapsed);
  }

  pickNearestPickup() { return null; }
}
