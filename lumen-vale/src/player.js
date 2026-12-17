// Player: avatar, animation blending, movement physics, parkour (climb, vault, mantle), glide, swim, stamina.
import * as THREE from 'three';
import * as SU from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, normalAt, queryColliders, WATER_Y } from './world.js';
import { retargetAll, bakePose, POSES } from './anim.js';

const UP = new THREE.Vector3(0, 1, 0);
const RADIUS = 0.34, HEIGHT = 1.78, STEP = 0.45;
const tmpN = { x: 0, y: 0, z: 0 };
const _q = new THREE.Quaternion();

export class Player {
  constructor(scene, avatarGltf, soldierGltf) {
    this.scene = scene;
    const av = avatarGltf.scene;
    av.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        const n = o.name, m = o.material;
        if (n.includes('Outfit_Top')) { m.map = null; m.color.set('#2c6c93'); m.roughness = 0.8; }
        if (n.includes('Outfit_Bottom')) { m.map = null; m.color.set('#5a4836'); }
        if (n.includes('Footwear')) { m.map = null; m.color.set('#3a281c'); }
        if (n.includes('Headwear')) { m.color.set('#b8a890'); }
        m.envMapIntensity = 0.6; m.needsUpdate = true;
      }
    });
    const R = retargetAll(soldierGltf, av);
    this.R = R;
    this.root = new THREE.Group(); this.root.add(av); scene.add(this.root);
    this.avatar = av;
    this.bones = new Map(); av.traverse(o => { if (o.isBone) this.bones.set(o.name, o); });
    for (const [n, q] of R.restLocal) this.bones.get(n).quaternion.copy(q);
    this.mixer = new THREE.AnimationMixer(av);
    this.actions = {};
    for (const k of ['idle', 'walk', 'run']) { const a = this.mixer.clipAction(R.clips[k]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); this.actions[k] = a; }
    // poses
    this.poses = {};
    for (const [k, spec] of Object.entries(POSES)) {
      const p = bakePose(av, R.restLocal, spec);
      const keys = new Set(Object.keys(spec));
      // include hands/feet under specified bones so they follow
      for (const n of [...keys]) { const b = this.bones.get(n); b && b.children.forEach(c => c.isBone && !keys.has(c.name) && /Hand$|Foot$/.test(c.name) && keys.add(c.name)); }
      this.poses[k] = { q: p, keys: [...keys] };
    }
    this.poseW = {}; for (const k in this.poses) this.poseW[k] = 0;
    this.glider = makeGlider(); this.glider.visible = false; this.root.add(this.glider);

    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.visYaw = 0;
    this.state = 'ground'; this.grounded = true; this.stamina = 1; this.maxStamina = 1; this.exhausted = false; this.staminaShowT = 0;
    this.climbN = new THREE.Vector3(); this.climbPhase = 0; this.climbSurface = null;
    this.script = null; this.airT = 0; this.coyote = 0; this.jumpBuf = 0; this.lastSafe = new THREE.Vector3(); this.fallStartY = 0;
    this.speedH = 0; this.stepPhase = 0; this.landT = 0; this.surface = 'grass';
    this.lean = 0; this.events = [];
    this.frozen = false;
  }
  spawn(x, y, z, yaw = 0) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = this.visYaw = yaw; this.state = 'ground'; this.lastSafe.copy(this.pos); this.script = null; }
  emit(e) { this.events.push(e); }

  // ---------- ground / collision helpers ----------
  groundAt(x, z, yTop, out) {
    let g = heightAt(x, z), surf = 'terrain', col = null;
    const list = queryColliders(x, z, 1.5, this._ql || (this._ql = []));
    for (const c of list) {
      if (c.barrier) continue;
      const top = c.y + (c.type === 'box' ? c.hy : c.hh);
      if (top > yTop + STEP || top <= g) continue;
      if (inside2D(c, x, z, c.type === 'box' ? 0.05 : -0.05)) { g = top; surf = c.tree ? 'wood' : 'stone'; col = c; }
    }
    if (out) { out.surface = surf; out.col = col; }
    return g;
  }
  // push out of colliders horizontally; returns contact info
  collide(p, feetY) {
    let contact = null;
    const list = queryColliders(p.x, p.z, 2, this._ql2 || (this._ql2 = []));
    for (const c of list) {
      const bot = c.y - (c.type === 'box' ? c.hy : c.hh), top = c.y + (c.type === 'box' ? c.hy : c.hh);
      if (feetY + HEIGHT < bot || feetY + STEP > top) continue;
      if (c.type === 'cyl') {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + RADIUS;
        if (d < m && d > 1e-5) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; contact = { nx: dx / d, nz: dz / d, c, top }; }
      } else {
        const dx = p.x - c.x, dz = p.z - c.z;
        let lx = dx * c.cs - dz * c.sn, lz = dx * c.sn + dz * c.cs;
        const cx = Math.max(-c.hx, Math.min(c.hx, lx)), cz = Math.max(-c.hz, Math.min(c.hz, lz));
        let ox = lx - cx, oz = lz - cz, d = Math.hypot(ox, oz);
        if (d < RADIUS) {
          let nlx, nlz;
          if (d > 1e-5) { nlx = ox / d; nlz = oz / d; }
          else { // inside: push out via least penetration axis
            const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
            if (px < pz) { nlx = Math.sign(lx) || 1; nlz = 0; lx = nlx * c.hx; } else { nlz = Math.sign(lz) || 1; nlx = 0; lz = nlz * c.hz; }
            ox = 0; oz = 0; d = 0;
          }
          const push = RADIUS - d;
          lx = (d > 1e-5 ? cx + ox : lx) + nlx * (d > 1e-5 ? push : RADIUS); lz = (d > 1e-5 ? cz + oz : lz) + nlz * (d > 1e-5 ? push : RADIUS);
          // back to world
          p.x = c.x + lx * c.cs + lz * c.sn; p.z = c.z - lx * c.sn + lz * c.cs;
          const nx = nlx * c.cs + nlz * c.sn, nz = -nlx * c.sn + nlz * c.cs;
          contact = { nx, nz, c, top };
        }
      }
    }
    return contact;
  }

  // ---------- main update ----------
  update(dt, input, camYaw, game) {
    this.events.length = 0;
    if (this.frozen) { this.animate(dt, 0); return; }
    dt = Math.min(dt, 1 / 20);
    // input direction in world
    const ix = input.move.x, iy = input.move.y; const mag = Math.min(1, Math.hypot(ix, iy));
    const fwd = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw)), right = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
    const wish = new THREE.Vector3().addScaledVector(fwd, iy).addScaledVector(right, ix);
    if (wish.lengthSq() > 1e-4) wish.normalize();
    if (input.jumpPressed) this.jumpBuf = 0.15; else this.jumpBuf -= dt;

    if (this.script) this.runScript(dt);
    else if (this.state === 'climb') this.updateClimb(dt, input, wish, mag);
    else if (this.state === 'swim') this.updateSwim(dt, input, wish, mag);
    else this.updateMove(dt, input, wish, mag);

    // stamina regen
    const usingSt = this.state === 'climb' || this.state === 'glide' || (this.state === 'swim' && mag > 0.1) || (this.sprinting && this.speedH > 3);
    if (!usingSt && (this.state === 'ground' || this.state === 'swim')) {
      this.regenDelay = (this.regenDelay || 0) - dt;
      if (this.regenDelay <= 0) this.stamina = Math.min(this.maxStamina, this.stamina + dt * (this.exhausted ? 0.32 : 0.5));
      if (this.exhausted && this.stamina >= this.maxStamina * 0.999) this.exhausted = false;
    } else if (usingSt) this.regenDelay = 0.7;
    if (this.stamina <= 0 && !this.exhausted) { this.exhausted = true; this.stamina = 0; this.emit('exhausted'); }
    this.staminaShowT = this.stamina < this.maxStamina - 0.001 ? 1.2 : Math.max(0, this.staminaShowT - dt);

    this.animate(dt, mag);
  }

  drain(a) { this.stamina = Math.max(0, this.stamina - a); }

  updateMove(dt, input, wish, mag) {
    const onGround = this.state === 'ground';
    const gInfo = {};
    const g = this.groundAt(this.pos.x, this.pos.z, this.pos.y, gInfo);
    // speeds
    this.sprinting = input.sprint && !this.exhausted && mag > 0.5 && onGround;
    const target = mag < 0.06 ? 0 : (mag < 0.55 ? 1.6 * mag / 0.55 : this.sprinting ? 8.2 : 3.2 + (mag - 0.55) / 0.45 * 2.2);
    if (this.sprinting && this.speedH > 3) this.drain(dt * 0.2);
    // horizontal velocity
    const hv = new THREE.Vector3(this.vel.x, 0, this.vel.z);
    if (this.state === 'glide') {
      const gs = 7.5; const desired = wish.clone().multiplyScalar(gs * Math.max(mag, 0.35));
      if (mag < 0.1) desired.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(gs * 0.6);
      hv.lerp(desired, 1 - Math.exp(-dt * 1.6));
    } else if (onGround) {
      const desired = wish.clone().multiplyScalar(target);
      // slope: slow uphill, block very steep
      normalAt(this.pos.x, this.pos.z, tmpN);
      if (gInfo.surface === 'terrain' && desired.lengthSq() > 0) {
        const uphill = -(tmpN.x * desired.x + tmpN.z * desired.z) / desired.length();
        if (tmpN.y < 0.62 && uphill > 0.2) desired.multiplyScalar(0.15);
        else if (uphill > 0) desired.multiplyScalar(1 - uphill * 0.6);
      }
      const acc = desired.lengthSq() > hv.lengthSq() ? 9 : 12;
      hv.lerp(desired, 1 - Math.exp(-dt * acc));
    } else {
      // air control
      const desired = wish.clone().multiplyScalar(Math.max(hv.length(), 3.5) * mag);
      if (mag > 0.1) hv.lerp(desired, 1 - Math.exp(-dt * 1.8));
    }
    this.vel.x = hv.x; this.vel.z = hv.z;
    this.speedH = hv.length();
    // facing
    if (mag > 0.08 && this.state !== 'glide') this.yaw = turnTo(this.yaw, Math.atan2(wish.x, wish.z), dt * (onGround ? 11 : 4));
    else if (this.state === 'glide' && this.speedH > 0.5) this.yaw = turnTo(this.yaw, Math.atan2(hv.x, hv.z), dt * 3);

    // jump / glide
    if (onGround) this.coyote = 0.12; else this.coyote -= dt;
    if (this.jumpBuf > 0 && (onGround || this.coyote > 0) && this.state !== 'glide') {
      this.jumpBuf = 0; this.coyote = 0;
      this.vel.y = 7.1 + Math.min(this.speedH, 8) * 0.08; this.state = 'air'; this.airT = 0; this.fallStartY = this.pos.y; this.emit('jump');
    } else if (this.jumpBuf > 0 && this.state === 'air' && this.airT > 0.18 && this.stamina > 0 && !this.exhausted) {
      const ga = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
      if (this.pos.y - ga > 2.2) { this.jumpBuf = 0; this.state = 'glide'; this.emit('glideOpen'); }
    } else if (this.jumpBuf > 0 && this.state === 'glide') { this.jumpBuf = 0; this.state = 'air'; this.emit('glideClose'); }
    if (this.state === 'glide') { this.drain(dt * 0.045); if (this.stamina <= 0) { this.state = 'air'; this.emit('glideClose'); } }

    // gravity
    if (this.state === 'glide') this.vel.y = Math.max(this.vel.y - 18 * dt, -2.3), this.vel.y += (-2.3 - this.vel.y) * Math.min(1, dt * 4);
    else if (!onGround) this.vel.y -= 25 * dt;

    // integrate horizontal with collision
    const np = this.pos.clone(); np.x += this.vel.x * dt; np.z += this.vel.z * dt;
    const contact = this.collide(np, this.pos.y);
    // ledge/vault/mantle/climb checks when pushing into an obstacle
    if (contact && mag > 0.3 && !this.script) {
      const into = -(contact.nx * wish.x + contact.nz * wish.z);
      if (into > 0.55) {
        const rise = contact.top - this.pos.y;
        if (onGround && rise > 0.35 && rise < 1.25 && this.speedH > 2.6 && this.thinObstacle(contact)) return this.startVault(contact);
        if (rise > 0.35 && rise < 2.15 && (onGround || this.vel.y < 2)) return this.startMantle(contact, rise);
        if (contact.c.climb && this.stamina > 0 && !this.exhausted) return this.startClimb(contact.nx, 0, contact.nz, contact.c);
      }
    }
    // terrain steepness → climb
    if (mag > 0.3 && !contact) {
      const aheadX = np.x + wish.x * 0.45, aheadZ = np.z + wish.z * 0.45, ha = heightAt(aheadX, aheadZ);
      if (ha > this.pos.y + 0.9) {
        normalAt(aheadX, aheadZ, tmpN);
        if (tmpN.y < 0.6 && this.stamina > 0 && !this.exhausted && (this.state !== 'ground' || this.speedH < 0.9 || true)) {
          const into = -(tmpN.x * wish.x + tmpN.z * wish.z) / Math.hypot(tmpN.x, tmpN.z);
          if (into > 0.5) return this.startClimb(tmpN.x, tmpN.y, tmpN.z, null);
        }
      }
    }
    this.pos.x = np.x; this.pos.z = np.z;

    // vertical
    const gi2 = {};
    const gNew = this.groundAt(this.pos.x, this.pos.z, this.pos.y + (onGround ? STEP : 0), gi2);
    this.pos.y += this.vel.y * dt;
    if (this.state === 'ground') {
      // stick to ground when walking down slopes / small steps
      if (gNew > this.pos.y - 0.6 || this.vel.y < 0) {
        if (this.pos.y - gNew < 0.6) { this.pos.y = THREE.MathUtils.lerp(this.pos.y, gNew, Math.min(1, dt * 25)); if (Math.abs(this.pos.y - gNew) < 0.05) this.pos.y = gNew; this.vel.y = 0; }
        else { this.state = 'air'; this.airT = 0; this.fallStartY = this.pos.y; }
      }
      this.surface = gi2.surface === 'terrain' ? this.terrainSurface() : gi2.surface;
      // steep slide
      normalAt(this.pos.x, this.pos.z, tmpN);
      if (gi2.surface === 'terrain' && tmpN.y < 0.55) { this.vel.x += tmpN.x * 12 * dt; this.vel.z += tmpN.z * 12 * dt; }
      if (gi2.surface !== 'terrain' || tmpN.y > 0.8) if (this.pos.y > WATER_Y + 0.2) this.lastSafe.copy(this.pos);
    } else {
      this.airT += dt;
      if (this.pos.y <= gNew && this.vel.y <= 0) {
        const fall = this.fallStartY - gNew; const hard = fall > 9 && this.state !== 'glide';
        this.pos.y = gNew; this.vel.y = 0;
        if (this.state === 'glide') this.emit('glideClose');
        this.state = 'ground'; this.landT = hard ? 0.55 : Math.min(0.3, 0.08 + fall * 0.03);
        if (hard) { this.vel.x *= 0.2; this.vel.z *= 0.2; }
        this.emit(hard ? 'landHard' : 'land');
      }
      if (this.vel.y > 0) this.fallStartY = Math.max(this.fallStartY, this.pos.y); else this.fallStartY = Math.max(this.fallStartY, this.pos.y);
    }
    // water → swim
    const th = heightAt(this.pos.x, this.pos.z);
    if (th < WATER_Y - 1.25 && this.pos.y < WATER_Y - 1.1) { this.state = 'swim'; this.pos.y = WATER_Y - 1.25; this.vel.y = 0; this.emit('splash'); }
    if (this.pos.y < -40) this.respawn();
  }
  terrainSurface() {
    const m = this._maskFn ? this._maskFn(this.pos.x, this.pos.z) : null;
    if (!m) return 'grass';
    if (m.snow > 0.5) return 'snow'; if (m.rock > 0.5 || m.path > 0.5) return 'stone'; if (m.sand > 0.5) return 'stone'; return 'grass';
  }
  thinObstacle(contact) {
    // probe beyond obstacle for landing space
    const bx = this.pos.x - contact.nx * 1.9, bz = this.pos.z - contact.nz * 1.9;
    const g = this.groundAt(bx, bz, contact.top + 0.1);
    return g < contact.top - 0.3;
  }
  startVault(contact) {
    const from = this.pos.clone(), dir = new THREE.Vector3(-contact.nx, 0, -contact.nz);
    const to = from.clone().addScaledVector(dir, 2.4); to.y = this.groundAt(to.x, to.z, contact.top + 0.2);
    const peak = contact.top + 0.25, spd = Math.max(this.speedH, 4);
    this.yaw = Math.atan2(dir.x, dir.z);
    this.script = { kind: 'vault', t: 0, dur: 0.55, from, to, peak, after: () => { this.vel.set(dir.x * spd, 0, dir.z * spd); this.state = 'ground'; } };
    this.emit('vault');
  }
  startMantle(contact, rise) {
    const from = this.pos.clone(), dir = new THREE.Vector3(-contact.nx, 0, -contact.nz);
    const to = from.clone().addScaledVector(dir, 0.75); to.y = contact.top;
    const ok = this.groundAt(to.x, to.z, contact.top + 0.05) >= contact.top - 0.05; if (!ok) { to.copy(from); to.y = contact.top; }
    this.yaw = Math.atan2(dir.x, dir.z);
    this.script = { kind: 'mantle', t: 0, dur: 0.35 + rise * 0.22, from, to, after: () => { this.vel.set(0, 0, 0); this.state = 'ground'; } };
    this.emit('grab');
  }
  runScript(dt) {
    const s = this.script; s.t += dt; const k = Math.min(1, s.t / s.dur);
    if (s.kind === 'vault') {
      this.pos.lerpVectors(s.from, s.to, k); const arc = Math.sin(k * Math.PI);
      this.pos.y = THREE.MathUtils.lerp(s.from.y, s.to.y, k) + arc * (s.peak - Math.min(s.from.y, s.to.y));
    } else if (s.kind === 'mantle') {
      // rise first, then move forward
      const ky = Math.min(1, k / 0.65), kx = Math.max(0, (k - 0.45) / 0.55);
      this.pos.x = THREE.MathUtils.lerp(s.from.x, s.to.x, smoothstep(kx)); this.pos.z = THREE.MathUtils.lerp(s.from.z, s.to.z, smoothstep(kx));
      this.pos.y = THREE.MathUtils.lerp(s.from.y, s.to.y, smoothstep(ky));
    } else if (s.kind === 'climbJump') {
      this.pos.lerpVectors(s.from, s.to, smoothstep(k));
    }
    this.speedH = 0;
    if (k >= 1) { this.script = null; s.after && s.after(); }
  }
  // ---------- climbing ----------
  startClimb(nx, ny, nz, col) {
    const l = Math.hypot(nx, nz); this.climbN.set(nx / l, 0, nz / l);
    this.climbSurface = col; this.state = 'climb'; this.vel.set(0, 0, 0); this.climbPhase = 0;
    this.yaw = Math.atan2(-this.climbN.x, -this.climbN.z);
    this.emit('grab');
  }
  updateClimb(dt, input, wish, mag) {
    const ix = input.move.x, iy = input.move.y;
    const n = this.climbN, side = new THREE.Vector3(-n.z, 0, n.x); // right along wall... (character's right)
    const moving = Math.hypot(ix, iy) > 0.15;
    const speed = this.exhausted ? 0 : 1.25;
    this.drain(dt * (moving ? 0.085 : 0.025));
    if (this.stamina <= 0) { this.state = 'air'; this.vel.set(n.x * 1.2, 0, n.z * 1.2); this.airT = 0; this.fallStartY = this.pos.y; this.emit('letGo'); return; }
    // jump: leap upward, or kick off when pulling away
    if (this.jumpBuf > 0) {
      this.jumpBuf = 0;
      if (iy < -0.5) { this.state = 'air'; this.vel.set(n.x * 4, 5, n.z * 4); this.yaw += Math.PI; this.airT = 0; this.fallStartY = this.pos.y; this.emit('jump'); return; }
      if (this.stamina > 0.05) { this.drain(0.16); const to = this.pos.clone(); to.y += 1.7; to.addScaledVector(side, -ix * 1.0);
        this.script = { kind: 'climbJump', t: 0, dur: 0.38, from: this.pos.clone(), to, after: () => {} }; this.emit('climbLeap'); return; }
    }
    const mv = new THREE.Vector3().addScaledVector(side, -ix * speed * dt).add(new THREE.Vector3(0, iy * speed * dt, 0));
    if (moving) this.climbPhase += dt * 3.4;
    const np = this.pos.clone().add(mv);
    if (this.climbSurface) {
      const c = this.climbSurface, top = c.y + (c.type === 'box' ? c.hy : c.hh), bot = c.y - (c.type === 'box' ? c.hy : c.hh);
      // stay attached: push against the collider
      np.addScaledVector(n, -0.1);
      const contact = this.collide(np, np.y);
      if (contact) { n.set(contact.nx, 0, contact.nz).normalize(); this.yaw = Math.atan2(-n.x, -n.z); }
      else { // walked off the side
        this.state = 'air'; this.airT = 0; this.vel.set(0, 0, 0); this.fallStartY = this.pos.y; return; }
      // reached top
      if (np.y + 1.35 > top) { this.pos.copy(np); return this.startMantle({ nx: n.x, nz: n.z, top }, top - np.y); }
      const g = heightAt(np.x, np.z); if (np.y <= g + 0.02 && iy < 0) { np.y = g; this.state = 'ground'; }
      this.pos.copy(np);
    } else {
      // terrain: re-project to surface
      let px = np.x - n.x * 0.42, pz = np.z - n.z * 0.42;
      normalAt(px, pz, tmpN);
      if (tmpN.y > 0.72) { // reached a walkable lip
        const lip = { nx: n.x, nz: n.z, top: heightAt(px - n.x * 0.5, pz - n.z * 0.5) };
        this.pos.copy(np); return this.startMantle(lip, Math.max(0.3, lip.top - np.y));
      }
      const hn = Math.hypot(tmpN.x, tmpN.z); n.set(tmpN.x / hn, 0, tmpN.z / hn);
      this.yaw = turnTo(this.yaw, Math.atan2(-n.x, -n.z), dt * 8);
      // find the height where surface is: keep feet near terrain at this x/z
      const h = heightAt(np.x, np.z);
      np.y = Math.max(np.y, h - 1.2);
      if (np.y < h - 0.9) { np.x += n.x * 0.05; np.z += n.z * 0.05; }
      if (np.y > h + 0.4) { np.x -= n.x * 0.08; np.z -= n.z * 0.08; }
      const gg = heightAt(np.x, np.z);
      if (np.y <= gg + 0.01 && iy < 0) { normalAt(np.x, np.z, tmpN); if (tmpN.y > 0.6) { np.y = gg; this.state = 'ground'; } }
      this.pos.copy(np);
    }
  }
  // ---------- swimming ----------
  updateSwim(dt, input, wish, mag) {
    const spd = this.exhausted ? 0.6 : 1.9 * mag;
    if (mag > 0.1) this.drain(dt * 0.045);
    this.vel.x += (wish.x * spd - this.vel.x) * Math.min(1, dt * 3); this.vel.z += (wish.z * spd - this.vel.z) * Math.min(1, dt * 3);
    if (mag > 0.1) this.yaw = turnTo(this.yaw, Math.atan2(wish.x, wish.z), dt * 5);
    const np = this.pos.clone(); np.x += this.vel.x * dt; np.z += this.vel.z * dt; this.collide(np, np.y);
    this.pos.x = np.x; this.pos.z = np.z; this.speedH = Math.hypot(this.vel.x, this.vel.z);
    this.pos.y = WATER_Y - 1.25 + Math.sin(performance.now() / 600) * 0.04;
    this.climbPhase += dt * (1 + this.speedH * 1.4);
    const th = heightAt(this.pos.x, this.pos.z);
    if (th > WATER_Y - 1.2) { this.state = 'ground'; this.pos.y = Math.max(th, this.pos.y); }
    if (this.stamina <= 0) { this.emit('drown'); this.respawn(); }
    // climb out onto colliders/terrain lips
    if (mag > 0.4 && this.jumpBuf > 0) { this.jumpBuf = 0; this.vel.y = 4; this.state = 'air'; this.pos.y = WATER_Y - 0.6; this.airT = 0; this.fallStartY = this.pos.y; }
  }
  respawn() { this.pos.copy(this.lastSafe); this.pos.y += 0.5; this.vel.set(0, 0, 0); this.state = 'air'; this.stamina = this.maxStamina; this.exhausted = false; this.script = null; this.emit('respawn'); }

  // ---------- animation ----------
  animate(dt, mag) {
    const st = this.state, sp = this.speedH;
    const grounded = st === 'ground' && !this.script;
    // locomotion weights
    let wI = 1, wW = 0, wR = 0;
    if (grounded) {
      if (sp < 1.5) { wW = smoothstep(sp / 1.5); wI = 1 - wW; }
      else if (sp < 4) { wR = smoothstep((sp - 1.5) / 2.5); wW = 1 - wR; wI = 0; }
      else { wR = 1; wI = 0; }
    }
    const loco = this.locoW = THREE.MathUtils.lerp(this.locoW ?? 1, grounded ? 1 : 0, 1 - Math.exp(-dt * 12));
    this.actions.idle.setEffectiveWeight(wI * loco + (1 - loco) * 0.001);
    this.actions.walk.setEffectiveWeight(wW * loco); this.actions.run.setEffectiveWeight(wR * loco);
    // sync walk/run phase & speed (foot planting)
    const ws = Math.max(0.6, sp / 1.45), rs = Math.max(0.7, sp / 4.3);
    const cyc = wR > wW ? rs / 0.7 : ws / 1.0333;
    this.actions.walk.timeScale = cyc * 1.0333; this.actions.run.timeScale = cyc * 0.7;
    if (wR > 0.01 && wW > 0.01) this.actions.walk.time = this.actions.run.time / 0.7 * 1.0333;
    this.mixer.update(this.frozen ? dt : dt);
    // footsteps from phase
    if (grounded && sp > 0.4) {
      const ph = (wR > wW ? this.actions.run.time / 0.7 : this.actions.walk.time / 1.0333) % 1;
      const step = ph < 0.5 ? 0 : 1; if (step !== this.lastStep) { this.lastStep = step; this.emit('step'); }
    }
    // procedural pose targets
    const tw = {};
    const climbK = (Math.sin(this.climbPhase) * 0.5 + 0.5);
    if (this.script) tw[this.script.kind === 'vault' ? 'vault' : this.script.kind === 'climbJump' ? 'hang' : 'mantle'] = 1;
    else if (st === 'climb') { tw.climbA = climbK; tw.climbB = 1 - climbK; }
    else if (st === 'glide') tw.glide = 1;
    else if (st === 'swim') { const k = Math.sin(this.climbPhase * 1.6) * 0.5 + 0.5; tw.swimA = k; tw.swimB = 1 - k; }
    else if (st === 'air') { if (this.vel.y > 1) tw.jump = 1; else tw.fall = smoothstep(Math.min(1, this.airT * 1.5)); if (this.vel.y <= 1) tw.jump = 1 - (tw.fall || 0); }
    if (this.landT > 0 && grounded) { tw.land = Math.min(1, this.landT * 4); this.landT -= dt; }
    if (this.kneelT > 0) { tw.kneel = Math.min(1, this.kneelT); }
    for (const k in this.poseW) {
      const target = tw[k] || 0, rate = (st === 'climb' || st === 'swim') ? 30 : 14;
      this.poseW[k] += (target - this.poseW[k]) * (1 - Math.exp(-dt * rate));
      const w = this.poseW[k]; if (w < 0.003) continue;
      const P = this.poses[k];
      for (const n of P.keys) { const b = this.bones.get(n), q = P.q.get(n); if (b && q) b.quaternion.slerp(q, w); }
    }
    // root transform: position, facing, lean
    this.visYaw = turnTo(this.visYaw, this.yaw, dt * 14);
    const targetLean = grounded ? THREE.MathUtils.clamp((this.yaw - (this._prevYaw ?? this.yaw)) / Math.max(dt, 1e-3) * -0.02 * Math.min(1, sp / 5), -0.25, 0.25) : 0;
    this._prevYaw = this.yaw; this.lean += (targetLean - this.lean) * Math.min(1, dt * 6);
    const pitch = st === 'swim' ? 1.25 : st === 'glide' ? 0.25 : (grounded ? Math.min(sp / 8.2, 1) * 0.12 : 0);
    this.pitch = THREE.MathUtils.lerp(this.pitch || 0, pitch, 1 - Math.exp(-dt * 8));
    this.root.position.copy(this.pos);
    if (st === 'swim') this.root.position.y += 0.75;
    if (this.landT > 0 && grounded) this.root.position.y -= Math.min(0.25, this.landT * 0.6);
    this.root.rotation.set(0, 0, 0); this.root.rotateY(this.visYaw); this.root.rotateX(this.pitch); this.root.rotateZ(this.lean);
    // glider
    this.glider.visible = st === 'glide';
    if (this.glider.visible) this.glider.rotation.z = Math.sin(performance.now() / 300) * 0.04;
  }
}

function smoothstep(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
function turnTo(a, b, k) { let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return a + d * Math.min(1, k); }
function inside2D(c, x, z, pad) {
  if (c.type === 'cyl') return Math.hypot(x - c.x, z - c.z) < c.r + pad;
  const dx = x - c.x, dz = z - c.z, lx = dx * c.cs - dz * c.sn, lz = dx * c.sn + dz * c.cs;
  return Math.abs(lx) < c.hx + pad && Math.abs(lz) < c.hz + pad;
}

function makeGlider() {
  const g = new THREE.Group();
  // fabric wing: curved quad strip
  const shape = new THREE.BufferGeometry(); const pos = [], col = [], idx = [];
  const W = 1.5, segs = 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, x = (t - 0.5) * 2 * W, y = -Math.abs(x) * 0.18 + 0.05, fz = 0.45 - Math.abs(x) * 0.08;
    pos.push(x, y, fz, x, y - 0.03, -0.55 + Math.abs(x) * 0.1);
    const c = (i % 2) ? [0.82, 0.25, 0.18] : [0.93, 0.82, 0.6]; col.push(...c, ...c);
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shape.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); shape.setIndex(idx); shape.computeVertexNormals();
  const wing = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
  wing.position.y = 2.55; wing.castShadow = true; g.add(wing);
  const barM = new THREE.MeshStandardMaterial({ color: '#5b3d24', roughness: 0.7 });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 6), barM); bar.rotation.z = Math.PI / 2; bar.position.set(0, 2.05, 0.12); g.add(bar);
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4), barM); st.position.set(s * 0.55, 2.3, 0.1); st.rotation.z = s * 0.35; g.add(st); }
  return g;
}
