// Terrain mesh (chunked, 3 LODs with skirts), GPU height/density texture, terrain material.
import * as THREE from 'three';
import { W, RES, CELL, HALF, SIZE, regionAt, REGIONS, heightAt } from './world.js';
import { makeNoise } from './noise.js';

const nC = makeNoise(5), nD = makeNoise(9);
const s2l = v => Math.pow(v, 2.2);
function col(r, g, b) { return [s2l(r), s2l(g), s2l(b)]; }
const C = {
  grassA: col(0.40, 0.58, 0.20), grassB: col(0.56, 0.64, 0.26), grassDark: col(0.25, 0.44, 0.16),
  forest: col(0.24, 0.42, 0.17), dry: col(0.66, 0.62, 0.34), path: col(0.52, 0.43, 0.30),
  rock: col(0.47, 0.45, 0.42), rockDark: col(0.33, 0.32, 0.31), ember1: col(0.71, 0.42, 0.26), ember2: col(0.82, 0.58, 0.38),
  sand: col(0.80, 0.74, 0.57), snow: col(0.93, 0.95, 0.99), wet: col(0.34, 0.31, 0.24),
};
const mix3 = (a, b, t, o) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };

// Colour for one heightmap sample (i,j)
const tmp = [0, 0, 0], tmp2 = [0, 0, 0];
export function colorAtSample(i, j, out) {
  const k = j * RES + i, x = i * CELL - HALF, z = j * CELL - HALF, h = W.h[k];
  const M = W.mask, rock = M[k * 4] / 255, snow = M[k * 4 + 1] / 255, sand = M[k * 4 + 2] / 255, path = M[k * 4 + 3] / 255;
  const reg = regionAt(x, z);
  const v = nC(x / 55, z / 55) * 0.5 + 0.5, v2 = nD(x / 9, z / 9) * 0.5 + 0.5;
  mix3(C.grassA, C.grassB, v * 0.8 + v2 * 0.2, out);
  if (reg === 1) mix3(out, C.forest, 0.55, out);
  if (reg === 3) mix3(out, C.dry, 0.55, out);
  if (reg === 4) mix3(out, C.grassDark, 0.3, out);
  mix3(out, C.grassDark, Math.max(0, nD(x / 23, z / 23)) * 0.5, out);
  // rock
  if (reg === 3) { const band = 0.5 + 0.5 * Math.sin(h * 0.55 + nC(x / 30, z / 30) * 2); mix3(C.ember1, C.ember2, band, tmp); }
  else mix3(C.rockDark, C.rock, v2 * 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(h * 0.9)), tmp);
  mix3(out, tmp, rock, out);
  mix3(out, C.path, path * (1 - rock), out);
  mix3(out, C.sand, sand, out);
  if (h < -0.3) mix3(out, C.wet, Math.min(1, -h / 3), out);
  mix3(out, C.snow, snow, out);
  return out;
}

export function buildTerrain(scene) {
  // Precompute colours & normals for all samples
  const N = RES * RES, colors = new Float32Array(N * 3), normals = new Float32Array(N * 3);
  const c = [0, 0, 0];
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const k = j * RES + i; colorAtSample(i, j, c); colors.set(c, k * 3);
    const il = Math.max(0, i - 1), ir = Math.min(RES - 1, i + 1), jd = Math.max(0, j - 1), ju = Math.min(RES - 1, j + 1);
    const nx = (W.h[j * RES + il] - W.h[j * RES + ir]) / ((ir - il) * CELL), nz = (W.h[jd * RES + i] - W.h[ju * RES + i]) / ((ju - jd) * CELL);
    const l = Math.hypot(nx, 1, nz); normals[k * 3] = nx / l; normals[k * 3 + 1] = 1 / l; normals[k * 3 + 2] = nz / l;
  }
  const mat = makeTerrainMaterial();
  const group = new THREE.Group(); group.name = 'terrain';
  const CH = 64, NCH = (RES - 1) / CH; // 8x8 chunks
  for (let cj = 0; cj < NCH; cj++) for (let ci = 0; ci < NCH; ci++) {
    // skip chunks entirely deep under the sea
    let maxH = -1e9; for (let j = cj * CH; j <= (cj + 1) * CH; j += 4) for (let i = ci * CH; i <= (ci + 1) * CH; i += 4) maxH = Math.max(maxH, W.h[j * RES + i]);
    const lod = new THREE.LOD();
    for (const [step, dist] of [[1, 0], [2, 190], [4, 380]]) {
      const geo = chunkGeometry(ci * CH, cj * CH, CH, step, colors, normals);
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.matrixAutoUpdate = false;
      lod.addLevel(m, dist);
    }
    const cx = (ci + 0.5) * CH * CELL - HALF, cz = (cj + 0.5) * CH * CELL - HALF;
    lod.position.set(cx, 0, cz); lod.updateMatrix(); lod.matrixAutoUpdate = false;
    for (const l of lod.levels) { l.object.position.set(0, 0, 0); l.object.updateMatrix(); }
    lod.userData.maxH = maxH;
    group.add(lod);
  }
  scene.add(group);
  return { group, material: mat };
}

function chunkGeometry(i0, j0, CH, step, colors, normals) {
  const n = CH / step + 1, cx = (i0 + CH / 2) * CELL - HALF, cz = (j0 + CH / 2) * CELL - HALF;
  const vcount = n * n + 4 * n; // + skirt
  const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), colA = new Float32Array(vcount * 3);
  let v = 0;
  const put = (i, j, drop) => {
    const k = j * RES + i;
    pos[v * 3] = i * CELL - HALF - cx; pos[v * 3 + 1] = W.h[k] - drop; pos[v * 3 + 2] = j * CELL - HALF - cz;
    nor.set(normals.subarray(k * 3, k * 3 + 3), v * 3); colA.set(colors.subarray(k * 3, k * 3 + 3), v * 3); return v++;
  };
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) put(i0 + a * step, j0 + b * step, 0);
  const index = [];
  for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) {
    const p = b * n + a, q = p + 1, r = p + n, s = r + 1;
    // alternate diagonal for nicer shading
    if ((a + b) & 1) index.push(p, r, q, q, r, s); else index.push(p, r, s, p, s, q);
  }
  // skirts (4 edges) dropped 6m to hide LOD cracks
  const edges = [
    [...Array(n)].map((_, a) => [a, 0]), [...Array(n)].map((_, a) => [n - 1, a]),
    [...Array(n)].map((_, a) => [n - 1 - a, n - 1]), [...Array(n)].map((_, a) => [0, n - 1 - a]),
  ];
  for (const e of edges) {
    const base = v;
    for (const [a, b] of e) put(i0 + a * step, j0 + b * step, 6 * step);
    for (let t = 0; t < n - 1; t++) {
      const top0 = e[t][1] * n + e[t][0], top1 = e[t + 1][1] * n + e[t + 1][0];
      index.push(top0, base + t, top1, top1, base + t, base + t + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  g.setIndex(index);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

let detailTex = null;
export function makeTerrainMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const uniforms = { uDetail: { value: detailTex } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); mat.userData.shader = sh;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNor;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;\nvWNor = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWNor; uniform sampler2D uDetail;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // triplanar detail: grass/soil texture luminance at two scales, plus rock striation on steep faces
  vec3 an = abs(vWNor); an /= (an.x+an.y+an.z);
  float d1 = texture2D(uDetail, vWPos.xz*0.11).g;
  float d2 = texture2D(uDetail, vWPos.xz*0.023+0.37).g;
  float dx = texture2D(uDetail, vWPos.zy*vec2(0.09,0.05)).g;
  float dz = texture2D(uDetail, vWPos.xy*vec2(0.09,0.05)).g;
  float flatD = d1*0.6 + d2*0.4;
  float steepD = dx*an.x + dz*an.z;
  float det = mix(flatD, steepD + flatD*an.y, smoothstep(0.85,0.6,vWNor.y));
  diffuseColor.rgb *= 0.62 + 0.85*det;
}`);
  };
  mat.customProgramCacheKey = () => 'terrain-v1';
  return mat;
}
export function setDetailTexture(tex) { detailTex = tex; }

// GPU data texture: R=height, G=grass density, B=region tint index/5, A=unused
export function buildHeightTexture() {
  const N = RES * RES, data = new Uint16Array(N * 4);
  const toH = THREE.DataUtils.toHalfFloat;
  for (let k = 0; k < N; k++) {
    const h = W.h[k], M = W.mask;
    const rock = M[k * 4] / 255, snow = M[k * 4 + 1] / 255, sand = M[k * 4 + 2] / 255, path = M[k * 4 + 3] / 255;
    let dens = (1 - rock) * (1 - snow) * (1 - sand) * (1 - path * 0.85) * (h > 0.6 ? 1 : 0);
    data[k * 4] = toH(h); data[k * 4 + 1] = toH(dens); data[k * 4 + 2] = toH(0); data[k * 4 + 3] = toH(1);
  }
  const tex = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}
// colour texture (downsampled) for grass base tint & map
export function buildColorTexture() {
  const R = 257, data = new Uint8Array(R * R * 4), c = [0, 0, 0];
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    colorAtSample(i * 2, j * 2, c); const k = (j * R + i) * 4;
    data[k] = Math.pow(c[0], 1 / 2.2) * 255; data[k + 1] = Math.pow(c[1], 1 / 2.2) * 255; data[k + 2] = Math.pow(c[2], 1 / 2.2) * 255; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, R, R, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, data, R };
}
