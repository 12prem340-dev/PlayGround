import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HALF_PI = Math.PI / 2;
export const V3 = THREE.Vector3;

/* ---- colored geometry helper -------------------------------------- */
export function paint(g, color) {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const c = color.isColor ? color : new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export function boxGeo(w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

export function cylGeo(rt, rb, h, seg, x = 0, y = 0, z = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y, z);
  return g;
}

export function flatGeo(w, d, x = 0, y = 0, z = 0, uScale = 1, vScale = 1) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-HALF_PI);
  g.translate(x, y, z);
  if (uScale !== 1 || vScale !== 1) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
    uv.needsUpdate = true;
  }
  return g;
}

export function mergeMesh(list, mat, cast = false, receive = false) {
  if (!list.length) return null;
  const merged = mergeGeometries(list, false);
  list.length = 0;
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/* plane facing +Z at given transform; returns geometry */
export function wallPlane(w, h, x, y, z, ry, uScale = 1, vScale = 1, uOff = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uScale + uOff, uv.getY(i) * vScale);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

/* random helpers */
export function pick(rand, arr) { return arr[Math.floor(rand() * arr.length)]; }
export function range(rand, a, b) { return a + rand() * (b - a); }

/* add a point to a point-cloud array */
export function addPoint(arr, colorArr, x, y, z, color) {
  arr.push(x, y, z);
  colorArr.push(color.r, color.g, color.b);
}

/* simple 3D canvas texture usage for dashboards etc */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
