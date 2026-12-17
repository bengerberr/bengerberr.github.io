// Retargeting of Mixamo clips (Soldier rig) onto the avatar rig, plus direction-authored procedural poses.
import * as THREE from 'three';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();

function bonesByName(root, strip) {
  const m = new Map(); root.traverse(o => { if (o.isBone) m.set(strip ? o.name.replace(strip, '') : o.name, o); }); return m;
}
function firstMappedChild(b, map) { for (const c of b.children) if (c.isBone && map.has(c.name)) return c; for (const c of b.children) if (c.isBone) return c; return null; }
function wq(o, out) { return o.getWorldQuaternion(out); }

// Returns { clips: {name: AnimationClip}, stats }
export function retargetAll(src, tgtRoot) {
  // src = { scene, animations }; tgtRoot = avatar scene
  const S = bonesByName(src.scene, 'mixamorig'), T = bonesByName(tgtRoot);
  const names = [...T.keys()].filter(n => S.has(n));
  const sMixer = new THREE.AnimationMixer(src.scene);
  const tpose = src.animations.find(c => c.name === 'TPose');
  sMixer.clipAction(tpose).play(); sMixer.setTime(0); src.scene.updateMatrixWorld(true);
  // facing: source faces -z, avatar faces +z
  const F = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const Finv = F.clone().invert();
  tgtRoot.updateMatrixWorld(true);
  // 1) align target rest to source T-pose (bone directions)
  const order = []; T.get('Hips').traverse(o => { if (o.isBone) order.push(o); });
  for (const tb of order) {
    const sb = S.get(tb.name); if (!sb) continue;
    const tc = firstMappedChild(tb, S); if (!tc) continue; const sc = S.get(tc.name); if (!sc) continue;
    if (/Hand.+|Eye|HeadTop|Toe_End/.test(tb.name)) continue;
    sb.getWorldPosition(_v1); sc.getWorldPosition(_v2); const dS = _v2.sub(_v1).normalize().applyQuaternion(F).clone();
    tb.getWorldPosition(_v1); tc.getWorldPosition(_v2); const dT = _v2.sub(_v1).normalize();
    if (dT.lengthSq() < 0.5) continue;
    const corr = _q1.setFromUnitVectors(dT, dS);
    wq(tb, _q2); _q2.premultiply(corr);
    wq(tb.parent, _q3); tb.quaternion.copy(_q3.invert().multiply(_q2));
    tb.updateMatrixWorld(true);
  }
  const restT = new Map(), restS = new Map();
  for (const n of names) { restT.set(n, wq(T.get(n), new THREE.Quaternion())); restS.set(n, wq(S.get(n), new THREE.Quaternion())); }
  const tRestLocal = new Map(); for (const n of names) tRestLocal.set(n, T.get(n).quaternion.clone());
  const sHips = S.get('Hips'), tHips = T.get('Hips');
  const sHip0 = sHips.getWorldPosition(new THREE.Vector3()), tHip0 = tHips.getWorldPosition(new THREE.Vector3());
  const tHipLocal0 = tHips.position.clone();
  const scale = tHip0.y / sHip0.y;
  const out = {}, stats = {};
  for (const clip of src.animations) {
    if (clip.name === 'TPose') continue;
    sMixer.stopAllAction(); const act = sMixer.clipAction(clip); act.play();
    const fps = 30, nF = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(nF), qv = new Map(), pv = new Float32Array(nF * 3);
    for (const n of names) qv.set(n, new Float32Array(nF * 4));
    let fMin = 1e9, fMax = -1e9;
    for (let f = 0; f < nF; f++) {
      const t = Math.min(clip.duration, f / fps); times[f] = t; sMixer.setTime(t); src.scene.updateMatrixWorld(true);
      // hips position
      const hp = sHips.getWorldPosition(_v1).sub(sHip0).applyQuaternion(F).multiplyScalar(scale);
      for (const tb of order) {
        const n = tb.name; if (!S.has(n)) continue;
        const sb = S.get(n);
        // D = Ws(t) * inv(Ws_rest), mapped by facing
        wq(sb, _q1).multiply(_q2.copy(restS.get(n)).invert());
        _q1.premultiply(F).multiply(Finv);
        const tw = _q1.multiply(restT.get(n)); // target world
        wq(tb.parent, _q3).invert(); tb.quaternion.copy(_q3.multiply(tw));
        tb.updateMatrixWorld(true);
        tb.quaternion.toArray(qv.get(n), f * 4);
      }
      // hips: keep vertical bob & small sway, cancel horizontal drift later
      const p = tHipLocal0.clone(); const par = tHips.parent; // assume parent has no rotation besides identity scale
      pv[f * 3] = p.x + hp.x * 0.5; pv[f * 3 + 1] = p.y + hp.y; pv[f * 3 + 2] = p.z;
      // foot travel stats
      const lf = T.get('LeftFoot').getWorldPosition(_v2); fMin = Math.min(fMin, lf.z); fMax = Math.max(fMax, lf.z);
    }
    // remove mean x drift
    let mx = 0; for (let f = 0; f < nF; f++) mx += pv[f * 3]; mx /= nF; for (let f = 0; f < nF; f++) pv[f * 3] += tHipLocal0.x - mx;
    const tracks = [];
    for (const n of names) tracks.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, qv.get(n)));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, pv));
    out[clip.name.toLowerCase()] = new THREE.AnimationClip(clip.name.toLowerCase(), clip.duration, tracks);
    stats[clip.name.toLowerCase()] = { duration: clip.duration, footRange: fMax - fMin };
  }
  // reset target to aligned rest
  for (const n of names) T.get(n).quaternion.copy(tRestLocal.get(n));
  sMixer.stopAllAction();
  return { clips: out, stats, restLocal: tRestLocal };
}

// ---- direction-authored poses ----
// A pose is { bone: [dx,dy,dz] } desired direction (character space: +z forward, +y up, +x = character's left)
// for the segment from bone to its first child. Applied on top of a base (rest-aligned) pose; produces local quats.
export function bakePose(avatar, restLocal, spec, extra = {}) {
  const T = bonesByName(avatar);
  // set rest
  for (const [n, q] of restLocal) T.get(n).quaternion.copy(q);
  const hips = T.get('Hips');
  if (extra.hipsPitch || extra.hipsYaw || extra.hipsRoll) hips.quaternion.premultiply(_q1.setFromEuler(new THREE.Euler(extra.hipsPitch || 0, extra.hipsYaw || 0, extra.hipsRoll || 0, 'YXZ')));
  avatar.updateMatrixWorld(true);
  const rootQ = avatar.getWorldQuaternion(new THREE.Quaternion());
  const order = []; hips.traverse(o => { if (o.isBone) order.push(o); });
  for (const b of order) {
    let dir = spec[b.name]; if (!dir) continue;
    const c = firstMappedChild(b, T); if (!c) continue;
    const want = _v1.set(dir[0], dir[1], dir[2]).normalize().applyQuaternion(rootQ);
    b.getWorldPosition(_v2); const cur = c.getWorldPosition(new THREE.Vector3()).sub(_v2).normalize();
    const corr = _q1.setFromUnitVectors(cur, want);
    wq(b, _q2).premultiply(corr); wq(b.parent, _q3).invert(); b.quaternion.copy(_q3.multiply(_q2));
    b.updateMatrixWorld(true);
  }
  const res = new Map(); for (const [n] of restLocal) res.set(n, T.get(n).quaternion.clone());
  for (const [n, q] of restLocal) T.get(n).quaternion.copy(q);
  return res;
}

// Pose library (character space: +z forward, +x left, +y up)
export const POSES = {
  jump: { LeftUpLeg: [0, -0.55, 0.85], LeftLeg: [0, -1, -0.15], RightUpLeg: [0, -1, -0.2], RightLeg: [0, -0.9, -0.5], LeftArm: [0.7, -0.2, -0.5], LeftForeArm: [0.5, 0.1, 0.4], RightArm: [-0.6, -0.1, 0.6], RightForeArm: [-0.3, 0.4, 0.6], Spine: [0, 1, 0.15] },
  fall: { LeftUpLeg: [0.15, -0.8, 0.45], LeftLeg: [0.05, -0.9, -0.35], RightUpLeg: [-0.15, -0.95, 0.1], RightLeg: [-0.05, -0.85, -0.5], LeftArm: [1, 0.45, 0.1], LeftForeArm: [0.7, 0.7, 0.1], RightArm: [-1, 0.45, 0.1], RightForeArm: [-0.7, 0.7, 0.1], Spine: [0, 1, -0.05] },
  glide: { LeftArm: [0.35, 0.95, 0.2], LeftForeArm: [0.1, 1, -0.1], RightArm: [-0.35, 0.95, 0.2], RightForeArm: [-0.1, 1, -0.1], LeftUpLeg: [0.05, -1, -0.25], LeftLeg: [0, -1, -0.35], RightUpLeg: [-0.05, -1, -0.15], RightLeg: [0, -1, -0.45], Spine: [0, 1, 0.05], Neck: [0, 1, 0.25] },
  climbA: { LeftArm: [0.35, 0.95, 0.25], LeftForeArm: [0.05, 1, 0.2], RightArm: [-0.8, 0.2, 0.5], RightForeArm: [-0.2, 0.9, 0.4], LeftUpLeg: [0.15, -0.7, 0.5], LeftLeg: [0.05, -1, -0.2], RightUpLeg: [-0.12, -1, 0.05], RightLeg: [-0.05, -1, -0.15], Spine: [0, 1, 0.1], Neck: [0, 1, -0.1] },
  climbB: { RightArm: [-0.35, 0.95, 0.25], RightForeArm: [-0.05, 1, 0.2], LeftArm: [0.8, 0.2, 0.5], LeftForeArm: [0.2, 0.9, 0.4], RightUpLeg: [-0.15, -0.7, 0.5], RightLeg: [-0.05, -1, -0.2], LeftUpLeg: [0.12, -1, 0.05], LeftLeg: [0.05, -1, -0.15], Spine: [0, 1, 0.1], Neck: [0, 1, -0.1] },
  hang: { LeftArm: [0.25, 1, 0.3], LeftForeArm: [0.05, 1, 0.25], RightArm: [-0.25, 1, 0.3], RightForeArm: [-0.05, 1, 0.25], LeftUpLeg: [0.1, -1, 0.2], LeftLeg: [0, -1, -0.1], RightUpLeg: [-0.1, -1, 0.1], RightLeg: [0, -1, -0.05] },
  mantle: { LeftArm: [0.4, -0.3, 0.85], LeftForeArm: [0.1, -1, 0.15], RightArm: [-0.4, -0.3, 0.85], RightForeArm: [-0.1, -1, 0.15], LeftUpLeg: [0.1, -0.1, 1], LeftLeg: [0, -1, 0.1], RightUpLeg: [-0.1, -0.85, 0.3], RightLeg: [0, -0.7, -0.7], Spine: [0, 0.8, 0.6], Neck: [0, 0.9, 0.4] },
  vault: { LeftArm: [0.5, -0.7, 0.5], LeftForeArm: [0.2, -1, 0], RightArm: [-0.9, 0.3, 0.3], RightForeArm: [-0.6, 0.6, 0.4], LeftUpLeg: [0.6, -0.1, 0.8], LeftLeg: [0.4, -0.6, 0.6], RightUpLeg: [0.5, -0.2, 0.8], RightLeg: [0.3, -0.5, 0.7], Spine: [-0.15, 1, 0.1] },
  land: { LeftUpLeg: [0.15, -0.35, 0.95], LeftLeg: [0.05, -1, -0.3], RightUpLeg: [-0.15, -0.35, 0.95], RightLeg: [-0.05, -1, -0.3], Spine: [0, 0.8, 0.6], Neck: [0, 0.8, 0.5], LeftArm: [0.6, -0.6, 0.4], RightArm: [-0.6, -0.6, 0.4] },
  swimA: { LeftArm: [0.1, 0.1, 1], LeftForeArm: [0.05, -0.2, 1], RightArm: [-0.4, -0.3, -0.8], RightForeArm: [-0.1, -0.2, -1], LeftUpLeg: [0.1, -0.2, -1], LeftLeg: [0.05, -0.1, -1], RightUpLeg: [-0.1, 0.1, -1], RightLeg: [-0.05, 0.05, -1], Neck: [0, 1, 0.6] },
  swimB: { RightArm: [-0.1, 0.1, 1], RightForeArm: [-0.05, -0.2, 1], LeftArm: [0.4, -0.3, -0.8], LeftForeArm: [0.1, -0.2, -1], LeftUpLeg: [0.1, 0.1, -1], LeftLeg: [0.05, 0.05, -1], RightUpLeg: [-0.1, -0.2, -1], RightLeg: [-0.05, -0.1, -1], Neck: [0, 1, 0.6] },
  kneel: { LeftUpLeg: [0.1, -0.1, 1], LeftLeg: [0.05, -1, 0], RightUpLeg: [-0.1, -1, 0.1], RightLeg: [0, -0.1, -1], Spine: [0, 1, 0.25], LeftArm: [0.4, -0.5, 0.75], LeftForeArm: [0.1, 0.2, 1], RightArm: [-0.4, -0.5, 0.75], RightForeArm: [-0.1, 0.2, 1] },
  wave: { RightArm: [-0.75, 0.6, 0.1], RightForeArm: [-0.2, 1, 0.1] },
};
