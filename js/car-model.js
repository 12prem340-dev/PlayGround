import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint, boxGeo, cylGeo } from './build.js';
import { beamTex, glowTex } from './textures.js';

const HP = Math.PI / 2;
const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function strut(a, b, r, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, 6);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}

function taperBox(wb, db, wt, dt, y0, y1, zb, zt) {
  const b0 = [
    [-wb / 2, y0, zb - db / 2], [wb / 2, y0, zb - db / 2],
    [wb / 2, y0, zb + db / 2], [-wb / 2, y0, zb + db / 2],
  ];
  const t0 = [
    [-wt / 2, y1, zt - dt / 2], [wt / 2, y1, zt - dt / 2],
    [wt / 2, y1, zt + dt / 2], [-wt / 2, y1, zt + dt / 2],
  ];
  const verts = [], idx = [];
  const push = (v) => { verts.push(...v); };
  b0.forEach(push); t0.forEach(push);
  const quad = (a, b, c, d) => { idx.push(a, b, c, a, c, d); };
  quad(0, 1, 2, 3);        // bottom
  quad(7, 6, 5, 4);        // top
  quad(4, 5, 1, 0);        // back (-z)
  quad(6, 7, 3, 2);        // front (+z)
  quad(7, 4, 0, 3);        // left
  quad(5, 6, 2, 1);        // right
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* a flat 4-point panel (glass, etc.) — points are [x,y,z] arrays */
function quadMesh(a, b, c, d, mat) {
  const g = new THREE.BufferGeometry();
  const verts = [...a, ...b, ...c, ...a, ...c, ...d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function buildRimGeometry(style, R) {
  const geos = [];
  // open barrel so the rim face reads through the tyre
  const barrel = new THREE.CylinderGeometry(R * .7, R * .72, .26, 20, 1, true);
  barrel.rotateZ(HP);
  geos.push(barrel);
  for (const x of [-.13, .13]) {
    const lip = new THREE.TorusGeometry(R * .64, .026, 5, 26);
    lip.rotateY(HP); lip.translate(x, 0, 0);
    geos.push(lip);
  }
  const spokeGeo = (angle, width, xoff) => {
    const g = new THREE.BoxGeometry(.05, R * .66, width);
    g.translate(xoff, R * .33, 0);
    g.rotateX(angle);
    return g;
  };
  if (style === 'split') {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      for (const s of [-1, 1]) {
        const g = spokeGeo(a + s * .12, .042, .1); geos.push(g);
        const g2 = spokeGeo(a + s * .12, .042, -.1); geos.push(g2);
      }
    }
  } else if (style === 'aero') {
    const disc = new THREE.CylinderGeometry(R * .64, R * .64, .06, 22);
    disc.rotateZ(HP); disc.translate(.09, 0, 0); geos.push(disc);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      geos.push(spokeGeo(a, .105, .11));
    }
    const ring = new THREE.TorusGeometry(R * .58, .018, 4, 26);
    ring.rotateY(HP); ring.translate(.1, 0, 0); geos.push(ring);
  } else {
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      geos.push(spokeGeo(a, .032, .1));
      geos.push(spokeGeo(a, .032, -.1));
    }
  }
  const hub = new THREE.CylinderGeometry(.12, .14, .26, 10);
  hub.rotateZ(HP);
  geos.push(hub);
  return mergeGeometries(geos, false);
}

function clusterCanvas() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  return c;
}

export class CarModel {
  constructor(def, custom) {
    this.def = def;
    this.custom = custom;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.anchors = {};
    this.rimGeos = {};
    this.neonOn = false;

    const p = custom.paintData;
    this.paintMat = new THREE.MeshPhysicalMaterial({
      color: p.hex, metalness: p.metal, roughness: p.rough,
      clearcoat: 1, clearcoatRoughness: .09, envMapIntensity: 1.2,
    });
    this.trimMat = new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: .55, roughness: .4 });
    this.carbonMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: .35, roughness: .55 });
    this.chromeMat = new THREE.MeshStandardMaterial({ color: 0xa9b1b6, metalness: 1, roughness: .22 });
    this.rubberMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: .88 });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a1015, metalness: .4, roughness: .05, transparent: true,
      opacity: .42, envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false,
    });
    this.headMat = new THREE.MeshBasicMaterial({ color: 0xfff3d2, toneMapped: false });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x2a0402, emissive: 0xff2018, emissiveIntensity: 3.4, roughness: .4, toneMapped: false });
    this.indicatorMat = new THREE.MeshBasicMaterial({ color: 0xff9a22, toneMapped: false });
    this.interiorMat = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: .78, metalness: .1 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0xff5b21, emissive: 0xff5b21, emissiveIntensity: .4, roughness: .5 });
    this.rimMat = new THREE.MeshStandardMaterial({ color: custom.rimData.hex, metalness: custom.rimData.metal, roughness: custom.rimData.rough, envMapIntensity: 1.3 });
    this.caliperMat = new THREE.MeshStandardMaterial({ color: custom.caliperData.hex, metalness: .5, roughness: .35 });
    this.discMat = new THREE.MeshStandardMaterial({ color: 0x3a3d40, metalness: .9, roughness: .35 });

    this._buildBody();
    this._buildCabin();
    this._buildDetails();
    this._buildWheels();
    this._buildInterior();
    this._buildLights();
    this._buildSpoiler(custom.spoiler || 'duck');
    this._buildNeon();
    this._buildCluster();

    this.setTint(custom.tint ?? .58);
    this.setNeon(custom.neonHex || '#ff5b21', !!custom.neonOn);

    this.root.traverse(o => { if (o.isMesh && !o.userData.noShadow) { o.castShadow = true; o.receiveShadow = true; } });
    // glass shouldn't cast hard shadows
    this.glassParts.forEach(g => { g.castShadow = false; });
  }

  /* -------------------------------------------------------------- */
  _buildBody() {
    const s = this.def.shape;
    const L = s.len, W = s.wid;
    const R = s.wheelR * 1.06;
    this.visualWheelR = R;
    const WB = s.wheelbase;
    const paintMat = this.paintMat;
    const rearZ = -L / 2, frontZ = L / 2;
    const bottom = .27;
    const beltY = .80 + s.height * .012;
    const roofY = s.height + .005;
    this.beltY = beltY;
    this.roofY = roofY;

    // side silhouette: long low hood, raised haunch, arches cut to the axle
    const archR = R + .015;
    const dy = R - bottom;
    const dx = Math.sqrt(Math.max(.001, archR * archR - dy * dy));
    const aa = Math.acos(dx / archR);
    const shape = new THREE.Shape();
    shape.moveTo(rearZ, bottom);
    shape.lineTo(-WB / 2 - dx, bottom);
    shape.absarc(-WB / 2, R, archR, Math.PI + aa, -aa, true);
    shape.lineTo(WB / 2 - dx, bottom);
    shape.absarc(WB / 2, R, archR, Math.PI + aa, -aa, true);
    shape.lineTo(frontZ, bottom);
    shape.lineTo(frontZ, .45);
    shape.lineTo(frontZ - .05, .55);
    shape.lineTo(frontZ - .12, .62);
    shape.lineTo(frontZ - L * .19, .70);
    shape.lineTo(frontZ - L * .31, .765);
    shape.lineTo(L * .17, beltY - .012);
    shape.lineTo(L * .07, beltY + .012);
    shape.lineTo(-L * .12, beltY + .015);
    shape.lineTo(-L * .30, beltY - .008);
    shape.lineTo(-L * .40, beltY - .028);
    shape.lineTo(rearZ + .05, beltY - .098);
    shape.lineTo(rearZ, beltY - .15);
    shape.lineTo(rearZ, .58);
    shape.lineTo(rearZ, .45);
    shape.lineTo(rearZ, bottom);
    shape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(shape, {
      depth: W - .18, bevelEnabled: true, bevelThickness: .055, bevelSize: .045,
      bevelSegments: 3, steps: 1, curveSegments: 24,
    });
    hullGeo.rotateY(-HP);
    hullGeo.translate((W - .18) / 2 + .01, 0, 0);
    // tumblehome + tapered nose/tail so the hull isn't a slab
    const hullPos = hullGeo.attributes.position;
    for (let i = 0; i < hullPos.count; i++) {
      const x = hullPos.getX(i), y = hullPos.getY(i), z = hullPos.getZ(i);
      const t = clamp01((y - bottom) / (beltY - bottom));
      const shoulder = 1 - .085 * t * t;
      const tuck = 1 - .05 * Math.pow(1 - t, 2);
      const end = clamp01((Math.abs(z) - L * .28) / (L * .22));
      const nose = 1 - .075 * end * end;
      // muscular haunches over both axles
      const fBulge = Math.exp(-Math.pow((z - WB / 2) / (L * .14), 2));
      const rBulge = Math.exp(-Math.pow((z + WB / 2) / (L * .14), 2));
      const bulge = 1 + .05 * (fBulge + rBulge);
      hullPos.setX(i, x * shoulder * tuck * nose * bulge);
    }
    hullGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeo, paintMat);
    this.body.add(hull);

    // underbody
    const under = new THREE.Mesh(boxGeo(W * .84, .12, L * .94, 0, .23, 0), this.trimMat);
    under.userData.noShadow = true; this.body.add(under);

    // side skirts, character line, intakes, door handles
    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(boxGeo(.09, .1, L * .5, sx * (W / 2 - .01), .29, -.02), this.trimMat);
      this.body.add(skirt);
      const crease = new THREE.Mesh(boxGeo(.012, .035, L * .52, sx * (W / 2 - .015), .60, .02), this.trimMat);
      crease.userData.noShadow = true; this.body.add(crease);
      // fender gill behind the front wheel
      for (let k = 0; k < 3; k++) {
        const slat = new THREE.Mesh(boxGeo(.018, .12, .032, sx * (W / 2 - .008), .56, .9 - k * .065), this.trimMat);
        slat.rotation.y = sx * .05;
        this.body.add(slat);
      }
      const handle = new THREE.Mesh(boxGeo(.028, .03, .2, sx * (W / 2 - .005), .72, .1), this.chromeMat);
      this.body.add(handle);
    }

    // arch lips follow the cut
    for (const sx of [-1, 1]) {
      for (const az of [-WB / 2, WB / 2]) {
        const g = new THREE.TorusGeometry(archR + .012, .026, 5, 22, Math.PI);
        g.rotateY(HP);
        const m = new THREE.Mesh(g, this.trimMat);
        m.position.set(sx * (W / 2 - .012), R, az);
        this.body.add(m);
      }
    }

    // hood power dome + vents
    const dome = new THREE.Mesh(new RoundedBoxGeometry(.56, .045, L * .25, 3, .022), paintMat);
    dome.position.set(0, .802, L * .225);
    dome.rotation.x = -.05;
    this.body.add(dome);
    for (const sx of [-1, 1]) {
      const vent = new THREE.Mesh(boxGeo(.24, .016, .4, sx * .42, .782, L * .24), this.trimMat);
      vent.rotation.x = -.05; this.body.add(vent);
    }

    // nose + splitter + grille
    const splitter = new THREE.Mesh(boxGeo(W * .98, .055, .3, 0, .265, L / 2 - .06), this.carbonMat);
    this.body.add(splitter);
    const grille = new THREE.Mesh(boxGeo(W * .4, .13, .05, 0, .5, L / 2 + .005), this.trimMat);
    this.body.add(grille);
    for (let i = 0; i < 3; i++) {
      this.body.add(new THREE.Mesh(boxGeo(W * .35, .01, .02, 0, .455 + i * .03, L / 2 + .035), this.chromeMat));
    }
    const badge = new THREE.Mesh(boxGeo(.11, .05, .03, 0, .575, L / 2 + .04), this.chromeMat);
    this.body.add(badge);
    // lower intake + side vents
    this.body.add(new THREE.Mesh(boxGeo(W * .5, .1, .04, 0, .385, L / 2 + .005), this.carbonMat));
    for (let i = 0; i < 5; i++) {
      this.body.add(new THREE.Mesh(boxGeo(.018, .085, .02, -W * .2 + i * W * .1, .385, L / 2 + .032), this.trimMat));
    }
    for (const sx of [-1, 1]) {
      this.body.add(new THREE.Mesh(boxGeo(.16, .1, .03, sx * W * .38, .37, L / 2 + .01), this.trimMat));
    }
    // cowl vent under the windshield
    this.body.add(new THREE.Mesh(boxGeo(W * .64, .018, .08, 0, beltY + .014, L * .178), this.trimMat));

    // rear diffuser + exhausts
    const diff = new THREE.Mesh(boxGeo(W * .86, .14, .22, 0, .27, -L / 2 + .07), this.carbonMat);
    this.body.add(diff);
    this.exhausts = [];
    for (const sx of [-1, 1]) {
      for (const off of [-.06, .06]) {
        const ex = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .22, 10), this.chromeMat);
        ex.rotation.x = HP;
        ex.position.set(sx * .43 + off, .315, -L / 2 - .02);
        this.body.add(ex);
        this.exhausts.push(new THREE.Vector3(sx * .43 + off, .32, -L / 2 - .1));
      }
    }

    // mirrors (on the beltline just ahead of the A pillar)
    this.glassParts = this.glassParts || [];
    for (const sx of [-1, 1]) {
      const stalk = strut(
        new THREE.Vector3(sx * (W / 2 - .06), beltY + .02, L * .155),
        new THREE.Vector3(sx * (W / 2 + .06), beltY + .09, L * .17), .02, this.trimMat
      );
      this.body.add(stalk);
      const pod = new THREE.Mesh(new RoundedBoxGeometry(.15, .08, .24, 2, .028), this.paintMat);
      pod.position.set(sx * (W / 2 + .1), beltY + .105, L * .17);
      this.body.add(pod);
      const glass = new THREE.Mesh(boxGeo(.11, .045, .025, sx * (W / 2 + .1), beltY + .115, L * .17 - .105), this.glassMat);
      glass.userData.noShadow = true; glass.castShadow = false;
      this.body.add(glass);
      this.glassParts.push(glass);
    }

    this.deckY = beltY - .085;
    this.bodyLength = L; this.bodyWidth = W;
  }

  _buildCabin() {
    const s = this.def.shape;
    const W = s.wid, L = s.len;
    const belt = this.beltY, roofY = this.roofY;
    const cabBot = W * .445;
    const cabTop = W * .395;
    const cowlZ = L * .165;
    const wsTopZ = L * .05;
    const roofRearZ = -L * .145;
    const rearGlassZ = -L * .43;
    const rearGlassY = belt - .05;
    const bZ = -L * .075;
    this.cabin = { cabBot, cabTop, cowlZ, wsTopZ, roofRearZ, rearGlassZ, bZ };

    // dark cabin floor (hides the painted deck under the glass)
    const floor = new THREE.Mesh(
      boxGeo(cabBot * 2, .02, cowlZ - rearGlassZ, 0, belt + .006, (cowlZ + rearGlassZ) / 2),
      this.interiorMat
    );
    floor.userData.noShadow = true;
    this.body.add(floor);

    // painted roof
    const roof = new THREE.Mesh(
      new RoundedBoxGeometry(cabTop * 2 + .04, .05, (wsTopZ - roofRearZ) + .06, 3, .026),
      this.paintMat
    );
    roof.position.set(0, roofY, (wsTopZ + roofRearZ) / 2);
    this.body.add(roof);

    // windshield
    const ws = quadMesh(
      [-cabBot, belt + .015, cowlZ], [cabBot, belt + .015, cowlZ],
      [cabTop, roofY - .028, wsTopZ], [-cabTop, roofY - .028, wsTopZ],
      this.glassMat
    );
    ws.userData.noShadow = true;
    this.body.add(ws); this.glassParts.push(ws);

    // long fastback rear glass, nearly the full width of the tail
    const rw = quadMesh(
      [-cabTop * .97, roofY - .028, roofRearZ], [cabTop * .97, roofY - .028, roofRearZ],
      [cabBot * .97, rearGlassY, rearGlassZ], [-cabBot * .97, rearGlassY, rearGlassZ],
      this.glassMat
    );
    rw.userData.noShadow = true;
    this.body.add(rw); this.glassParts.push(rw);

    // side glass: front door + rear quarter, built as planar panels
    for (const sx of [-1, 1]) {
      const front = quadMesh(
        [sx * cabBot, belt + .015, cowlZ - .01],
        [sx * cabBot, belt + .015, bZ],
        [sx * cabTop, roofY - .028, bZ],
        [sx * cabTop, roofY - .028, wsTopZ - .01],
        this.glassMat
      );
      front.userData.noShadow = true;
      this.body.add(front); this.glassParts.push(front);

      const quarter = quadMesh(
        [sx * cabBot, belt + .015, bZ],
        [sx * cabBot * .97, rearGlassY + .012, rearGlassZ + .05],
        [sx * cabTop * .97, roofY - .028, roofRearZ],
        [sx * cabTop, roofY - .028, bZ],
        this.glassMat
      );
      quarter.userData.noShadow = true;
      this.body.add(quarter); this.glassParts.push(quarter);
    }

    // A / B / C pillars + belt trim
    for (const sx of [-1, 1]) {
      this.body.add(strut(
        new THREE.Vector3(sx * (cabBot - .02), belt + .008, cowlZ),
        new THREE.Vector3(sx * cabTop, roofY - .012, wsTopZ + .005), .034, this.paintMat
      ));
      this.body.add(strut(
        new THREE.Vector3(sx * cabBot, belt + .008, bZ),
        new THREE.Vector3(sx * cabTop, roofY - .016, bZ), .026, this.trimMat
      ));
      // thick sail panel that frames the fastback glass
      this.body.add(strut(
        new THREE.Vector3(sx * (cabBot * .97), rearGlassY + .012, rearGlassZ + .05),
        new THREE.Vector3(sx * (cabTop * .97), roofY - .016, roofRearZ + .01), .058, this.paintMat
      ));
      const beltTrim = new THREE.Mesh(
        boxGeo(.018, .014, cowlZ - rearGlassZ, sx * (cabBot + .002), belt + .012, (cowlZ + rearGlassZ) / 2),
        this.chromeMat
      );
      beltTrim.userData.noShadow = true;
      this.body.add(beltTrim);
    }

    // windshield header
    this.body.add(new THREE.Mesh(boxGeo(cabTop * 1.9, .022, .04, 0, roofY - .004, wsTopZ), this.trimMat));
  }

  _buildDetails() {
    const s = this.def.shape;
    const L = s.len, W = s.wid;
    const belt = this.beltY;
    // hood shut lines
    for (const sx of [-1, 1]) {
      const line = new THREE.Mesh(boxGeo(.012, .005, L * .26, sx * W * .3, .788, L * .22), this.trimMat);
      line.rotation.x = -.055;
      this.body.add(line);
    }
    // rear deck shut line / lip
    this.body.add(new THREE.Mesh(boxGeo(W * .8, .018, .05, 0, this.deckY + .012, -L / 2 + .09), this.trimMat));
  }

  /* -------------------------------------------------------------- */
  _buildWheels() {
    const s = this.def.shape;
    const R = this.visualWheelR || s.wheelR, W = s.wid;
    this.wheels = [];
    this.visualTrack = s.track + .17;
    const halfTrack = this.visualTrack / 2;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      const sx = (i % 2 === 0) ? -1 : 1;
      const az = front ? s.wheelbase / 2 : -s.wheelbase / 2;
      const pivot = new THREE.Group();
      pivot.position.set(sx * halfTrack, R, az);
      const spin = new THREE.Group();
      pivot.add(spin);
      // tyre: tread + sidewall rings so the rim stays visible
      const tyreGeo = new THREE.CylinderGeometry(R, R, .3, 24, 1, true);
      tyreGeo.rotateZ(HP);
      const tyre = new THREE.Mesh(tyreGeo, this.rubberMat);
      spin.add(tyre);
      for (const sx2 of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.RingGeometry(R * .665, R, 24), this.rubberMat);
        wall.rotation.y = sx2 * HP;
        wall.position.x = sx2 * .15;
        spin.add(wall);
      }
      // rim (shared geoms by style)
      if (!this.rimGeos[this.custom.rimStyle]) this.rimGeos[this.custom.rimStyle] = buildRimGeometry(this.custom.rimStyle, R);
      const rim = new THREE.Mesh(this.rimGeos[this.custom.rimStyle], this.rimMat);
      spin.add(rim);
      // brake disc
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * .5, R * .5, .03, 18), this.discMat);
      disc.geometry.rotateZ(HP);
      spin.add(disc);
      // caliper
      const caliper = new THREE.Mesh(new RoundedBoxGeometry(.1, .2, .16, 2, .02), this.caliperMat);
      caliper.position.set(sx * .02, R * .35, -.05);
      pivot.add(caliper);
      this.root.add(pivot);
      this.wheels.push({ pivot, spin, front, rim });
    }
  }

  setRimStyle(style) {
    if (!this.rimGeos[style]) this.rimGeos[style] = buildRimGeometry(style, this.visualWheelR || this.def.shape.wheelR);
    for (const w of this.wheels) {
      if (w.rim) w.rim.geometry = this.rimGeos[style];
    }
  }

  /* -------------------------------------------------------------- */
  _buildInterior() {
    const s = this.def.shape;
    const W = s.wid, L = s.len;
    const interior = new THREE.Group();
    this.body.add(interior);
    this.interior = interior;
    const floorY = .70;
    // floor / console tunnel
    interior.add(new THREE.Mesh(boxGeo(W * .72, .06, L * .5, 0, floorY - .04, -.05), this.interiorMat));
    interior.add(new THREE.Mesh(boxGeo(.26, .22, L * .38, 0, floorY + .06, -.12), this.interiorMat));
    // dashboard
    const dash = new THREE.Mesh(new RoundedBoxGeometry(W * .76, .2, .42, 2, .04), this.interiorMat);
    dash.position.set(0, .85, L * .1);
    interior.add(dash);
    const dashTop = new THREE.Mesh(new RoundedBoxGeometry(W * .76, .07, .34, 2, .02), this.interiorMat);
    dashTop.position.set(0, .94, L * .09);
    interior.add(dashTop);
    // door cards
    for (const sx of [-1, 1]) {
      interior.add(new THREE.Mesh(boxGeo(.06, .38, L * .34, sx * W * .38, .78, -.08), this.interiorMat));
      interior.add(new THREE.Mesh(boxGeo(.16, .05, .34, sx * W * .35, .70, -.12), this.trimMat));
      const strip = new THREE.Mesh(boxGeo(.02, .012, L * .2, sx * W * .41, .76, -.1), new THREE.MeshBasicMaterial({ color: 0xff7a3a, toneMapped: false }));
      strip.userData.noShadow = true; interior.add(strip);
    }
    // seats
    this.seats = [];
    for (const sx of [-1, 1]) {
      const seat = new THREE.Group();
      const base = new THREE.Mesh(new RoundedBoxGeometry(.5, .16, .56, 2, .05), this.interiorMat);
      base.position.set(0, .70, 0); seat.add(base);
      const back = new THREE.Mesh(new RoundedBoxGeometry(.5, .54, .16, 2, .06), this.interiorMat);
      back.position.set(0, .93, -.3); back.rotation.x = -.17; seat.add(back);
      const bolsterL = new THREE.Mesh(new RoundedBoxGeometry(.1, .4, .16, 2, .03), this.interiorMat);
      bolsterL.position.set(-.25, .92, -.28); bolsterL.rotation.x = -.17; seat.add(bolsterL);
      const bolsterR = bolsterL.clone(); bolsterR.position.x = .25; seat.add(bolsterR);
      const head = new THREE.Mesh(new RoundedBoxGeometry(.3, .14, .13, 2, .05), this.interiorMat);
      head.position.set(0, 1.14, -.36); seat.add(head);
      // stitching
      const stitch = new THREE.Mesh(boxGeo(.02, .4, .015, -.17, .92, -.21), this.accentMat);
      stitch.rotation.x = -.17; stitch.userData.noShadow = true; seat.add(stitch);
      const stitch2 = stitch.clone(); stitch2.position.x = .17; seat.add(stitch2);
      seat.position.set(sx * .37, 0, -.2);
      interior.add(seat);
      this.seats.push(seat);
    }
    // parcel shelf behind the seats
    interior.add(new THREE.Mesh(boxGeo(W * .6, .045, .5, 0, .865, -1.55), this.interiorMat));

    // steering wheel
    const tilt = new THREE.Group();
    tilt.position.set(-.36, .92, L * .075);
    tilt.rotation.x = -.28;
    this.wheelSpin = new THREE.Group();
    tilt.add(this.wheelSpin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.165, .026, 8, 24), this.interiorMat);
    this.wheelSpin.add(rim);
    for (const a of [0, Math.PI * .66, Math.PI * 1.34]) {
      const sp = new THREE.Mesh(boxGeo(.03, .3, .035, 0, 0, 0), this.interiorMat);
      sp.position.set(Math.cos(a) * .08, Math.sin(a) * .08, 0);
      sp.rotation.z = a; this.wheelSpin.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .04, 12), this.trimMat);
    hub.rotation.x = HP; this.wheelSpin.add(hub);
    const badge = new THREE.Mesh(new THREE.CircleGeometry(.03, 12), this.accentMat);
    badge.position.z = .025; this.wheelSpin.add(badge);
    interior.add(tilt);
    this.steerWheel = tilt;

    // shifter
    const shifter = new THREE.Mesh(new THREE.CylinderGeometry(.025, .03, .18, 8), this.chromeMat);
    shifter.position.set(.06, .84, -.02); shifter.rotation.z = -.2; interior.add(shifter);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 8), this.interiorMat);
    knob.position.set(.06, .93, -.02); interior.add(knob);

    // rearview mirror
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(.28, .08, .04, 2, .02), this.trimMat);
    mirror.position.set(0, 1.14, L * .05); interior.add(mirror);
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(.24, .06), new THREE.MeshStandardMaterial({ color: 0x223044, metalness: .8, roughness: .1 }));
    mirrorGlass.position.set(0, 1.14, L * .05 - .025); mirrorGlass.rotation.y = Math.PI; interior.add(mirrorGlass);

    // roof liner
    interior.add(new THREE.Mesh(boxGeo(W * .62, .03, L * .24, 0, this.roofY - .035, -.07), this.interiorMat));

    // ambient strip
    const amb = new THREE.Mesh(new THREE.PlaneGeometry(W * .55, .02), new THREE.MeshBasicMaterial({ color: 0xff5b21, toneMapped: false, transparent: true, opacity: .55 }));
    amb.rotation.x = HP; amb.position.set(0, .84, L * .21);
    interior.add(amb);
    this.ambientStrip = amb;
  }

  /* -------------------------------------------------------------- */
  _buildLights() {
    const s = this.def.shape;
    const L = s.len, W = s.wid;
    this.headlights = [];
    this.taillights = [];
    for (const sx of [-1, 1]) {
      // angular headlight strip
      const h = new THREE.Mesh(new THREE.BoxGeometry(.42, .07, .035), this.headMat);
      h.position.set(sx * (W * .32), .565, L / 2 + .015);
      h.rotation.z = sx * .09;
      this.body.add(h);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(.09, .15, .03), this.headMat);
      drl.position.set(sx * (W * .32 - .17), .52, L / 2 + .02);
      drl.rotation.z = sx * .09;
      this.body.add(drl);
      this.headlights.push(h, drl);
      // indicators
      const ind = new THREE.Mesh(new THREE.BoxGeometry(.17, .032, .02), this.indicatorMat);
      ind.position.set(sx * (W * .32 + .08), .495, L / 2 + .025);
      this.body.add(ind);
      // taillight cluster
      const t = new THREE.Mesh(new THREE.BoxGeometry(.34, .055, .03), this.tailMat);
      t.position.set(sx * (W * .31), .63, -L / 2 - .035);
      this.body.add(t);
      this.taillights.push(t);
      const vert = new THREE.Mesh(new THREE.BoxGeometry(.055, .15, .03), this.tailMat);
      vert.position.set(sx * (W * .42), .585, -L / 2 - .035);
      this.body.add(vert);
      this.taillights.push(vert);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * .78, .028, .022), this.tailMat);
    bar.position.set(0, .63, -L / 2 - .038);
    this.body.add(bar);
    this.taillights.push(bar);

    // underbody headlight glow sprites
    this.headGlows = [];
    this.headSpots = [];
    this.beamPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.5, 22),
      new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    this.beamPlane.rotation.x = -HP;
    this.beamPlane.position.set(0, .04, L / 2 + 9);
    this.beamPlane.rotation.z = 0;
    this.body.add(this.beamPlane);

    for (const sx of [-1, 1]) {
      const spot = new THREE.SpotLight(0xfff0d0, 0, 65, .52, .55, 1.3);
      spot.position.set(sx * .62, .58, L / 2 - .08);
      spot.target.position.set(sx * .7, .2, L / 2 + 20);
      this.body.add(spot);
      this.body.add(spot.target);
      this.headSpots.push(spot);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xfff0cc, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      }));
      spr.position.set(sx * .5, .57, L / 2 + .02);
      spr.scale.set(1.5, .7, 1);
      this.body.add(spr);
      this.headGlows.push(spr);
    }
  }

  _buildSpoiler(type) {
    if (this.spoiler) { this.body.remove(this.spoiler); this.spoiler = null; }
    const s = this.def.shape;
    const W = s.wid, L = s.len;
    const g = new THREE.Group();
    if (type === 'duck') {
      const lip = new THREE.Mesh(new RoundedBoxGeometry(W * .86, .05, .24, 2, .018), this.paintMat);
      lip.position.set(0, this.deckY + .022, -L / 2 + .17);
      lip.rotation.x = -.15;
      g.add(lip);
    } else if (type === 'gt') {
      for (const sx of [-1, 1]) {
        const up = new THREE.Mesh(boxGeo(.06, .2, .34, sx * W * .31, this.deckY + .1, -L / 2 + .2), this.carbonMat);
        g.add(up);
      }
      const wing = new THREE.Mesh(new THREE.BoxGeometry(W * .96, .055, .38), this.carbonMat);
      wing.position.set(0, this.deckY + .22, -L / 2 + .22);
      wing.rotation.x = -.08;
      g.add(wing);
      for (const sx of [-1, 1]) {
        const plate = new THREE.Mesh(boxGeo(.02, .14, .38, sx * W * .48, this.deckY + .22, -L / 2 + .22), this.carbonMat);
        g.add(plate);
      }
    }
    g.userData.spoilerType = type;
    this.body.add(g);
    this.spoiler = g;
    this.spoilerType = type;
  }

  _buildNeon() {
    const s = this.def.shape;
    const g = new THREE.Mesh(
      new THREE.PlaneGeometry(s.len * 1.05, s.wid * 1.5),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff5b21, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    g.rotation.x = -HP;
    g.rotation.z = 0;
    g.position.y = .02;
    this.root.add(g);
    this.neonPlane = g;
    this.neonLight = new THREE.PointLight(0xff5b21, 0, 7, 2);
    this.neonLight.position.set(0, .25, 0);
    this.root.add(this.neonLight);
  }

  _buildCluster() {
    const L = this.def.shape.len;
    this.clusterCanvas = clusterCanvas();
    this.clusterCtx = this.clusterCanvas.getContext('2d');
    this.clusterTex = new THREE.CanvasTexture(this.clusterCanvas);
    this.clusterTex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: this.clusterTex, toneMapped: false });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(.34, .17), mat);
    screen.position.set(-.36, .99, L * .085);
    screen.rotation.set(-.18, Math.PI + .06, 0);
    this.interior.add(screen);
    this.clusterScreen = screen;

    // central infotainment
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#06080c'; ctx.fillRect(0, 0, 512, 256);
    const gr = ctx.createLinearGradient(0, 0, 512, 256);
    gr.addColorStop(0, 'rgba(255,91,33,.18)'); gr.addColorStop(1, 'rgba(89,245,198,.08)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#ff5b21'; ctx.font = '400 74px Bebas, sans-serif'; ctx.fillText('APEX', 30, 100);
    ctx.fillStyle = '#e8f0f4'; ctx.font = '700 22px Rajdhani, sans-serif'; ctx.fillText('STREET // SYSTEM', 32, 138);
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.font = '600 18px Rajdhani, sans-serif';
    ctx.fillText('NIGHT CITY · SECTOR 09', 32, 180);
    ctx.fillStyle = '#59f5c6'; ctx.fillRect(32, 200, 160, 3);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(.42, .21), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    cs.position.set(.15, .95, L * .085); cs.rotation.set(-.18, Math.PI + .06, 0);
    this.interior.add(cs);
    this.centerScreen = cs;
  }

  updateCluster(speed, rpm, gear, throttle) {
    const ctx = this.clusterCtx;
    if (!ctx) return;
    ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, 512, 256);
    // rpm arc
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(256, 150, 98, Math.PI, Math.PI * 2); ctx.stroke();
    const t = Math.max(0, Math.min(1, rpm / 9000));
    const grad = ctx.createLinearGradient(158, 0, 354, 0);
    grad.addColorStop(0, '#59f5c6'); grad.addColorStop(.7, '#ffc24b'); grad.addColorStop(1, '#ff4b2b');
    ctx.strokeStyle = grad; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(256, 150, 98, Math.PI, Math.PI + t * Math.PI); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '400 96px Bebas, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(speed)).padStart(3, ' '), 236, 176);
    ctx.fillStyle = '#8e9aa4'; ctx.font = '700 22px Rajdhani, sans-serif';
    ctx.fillText('KM/H', 236, 205);
    ctx.fillStyle = '#ff5b21'; ctx.font = '400 66px Bebas, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(gear, 62, 168);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.font = '600 16px Rajdhani, sans-serif'; ctx.fillText('GEAR', 64, 194);
    ctx.textAlign = 'right'; ctx.fillStyle = '#59f5c6';
    ctx.fillText(String(Math.round(rpm)).padStart(4, '0'), 452, 194);
    ctx.fillStyle = 'rgba(89,245,198,.25)'; ctx.fillRect(32, 224, 448 * Math.min(1, throttle), 3);
    this.clusterTex.needsUpdate = true;
  }

  setPaint(hex, metal, rough) {
    this.paintMat.color.set(hex);
    this.paintMat.metalness = metal;
    this.paintMat.roughness = rough;
  }
  setRim(hex, metal, rough) {
    this.rimMat.color.set(hex); this.rimMat.metalness = metal; this.rimMat.roughness = rough;
  }
  setCaliper(hex) { this.caliperMat.color.set(hex); }
  setTint(v) {
    this.glassMat.opacity = .28 + v * .62;
    this.glassMat.color.setHex(v > .6 ? 0x04070a : 0x0a1015);
  }
  setNeon(hex, on) {
    this.neonOn = on;
    this.neonPlane.material.color.set(hex);
    this.neonLight.color.set(hex);
    this.neonHex = hex;
  }
  setSpoiler(type) { this._buildSpoiler(type); }
  setNeonStrength(night) {
    const on = this.neonOn && this.neonHex !== '#000000';
    this.neonPlane.material.opacity = on ? (.1 + night * .75) : 0;
    this.neonLight.intensity = on ? (.2 + night * 1.4) : 0;
  }
  setHeadlights(on, rain = 0) {
    this.headlights.forEach(h => h.material.color.set(on ? 0xfff3d6 : 0x565d63));
    this.headMat.color.set(on ? 0xfff3d6 : 0x565d63);
    const k = on ? 1 : .22;
    this.headSpots.forEach(s => s.intensity = (on ? 88 : 0) + rain * 6);
    this.headGlows.forEach(g => g.material.opacity = on ? .85 : 0);
    this.beamPlane.material.opacity = on ? .26 : 0;
  }
  setBrake(on) {
    this.tailMat.emissiveIntensity = on ? 5 : 1.8;
    this.beamPlane.visible = true;
  }
  setGlassHidden(hidden) {
    for (const g of this.glassParts) g.visible = !hidden;
  }
  setSteer(angle) {
    if (this.wheelSpin) this.wheelSpin.rotation.z = -angle * 2.2;
  }
  spinWheels(amount) {
    for (const w of this.wheels) w.spin.rotation.x += amount;
  }
  steerWheels(angle) {
    for (const w of this.wheels) if (w.front) w.pivot.rotation.y = angle;
  }
}

export { buildRimGeometry, taperBox, strut };
