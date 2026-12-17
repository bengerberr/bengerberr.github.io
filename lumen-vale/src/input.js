// Touch (virtual stick + look drag + buttons) and keyboard/mouse input.
export class Input {
  constructor(el, ui) {
    this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 };
    this.sprint = false; this.jump = false; this.jumpPressed = false; this.actionPressed = false; this.zoom = 0;
    this.keys = new Set(); this.enabled = true;
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; this.lookPtr = { id: null, x: 0, y: 0 };
    this.ui = ui; this.touchUsed = false;
    const knob = ui.stickKnob, base = ui.stickBase;
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType !== 'mouse') this.touchUsed = true;
      const w = innerWidth;
      if (e.pointerType !== 'mouse' && e.clientX < w * 0.42 && this.stick.id === null) {
        this.stick.id = e.pointerId; this.stick.ox = e.clientX; this.stick.oy = e.clientY; this.stick.x = this.stick.y = 0;
        base.style.transform = `translate(${e.clientX - 60}px,${e.clientY - 60}px)`; base.classList.add('on'); knob.style.transform = 'translate(0,0)';
      } else if (this.lookPtr.id === null) { this.lookPtr.id = e.pointerId; this.lookPtr.x = e.clientX; this.lookPtr.y = e.clientY; }
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick.id) {
        let dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy; const d = Math.hypot(dx, dy), R = 55;
        if (d > R) { // drag the origin along for comfort
          this.stick.ox += dx / d * (d - R); this.stick.oy += dy / d * (d - R); dx = dx / d * R; dy = dy / d * R;
          base.style.transform = `translate(${this.stick.ox - 60}px,${this.stick.oy - 60}px)`;
        }
        this.stick.x = dx / R; this.stick.y = -dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (e.pointerId === this.lookPtr.id) {
        this.look.x += (e.clientX - this.lookPtr.x); this.look.y += (e.clientY - this.lookPtr.y);
        this.lookPtr.x = e.clientX; this.lookPtr.y = e.clientY;
      }
    });
    const up = (e) => {
      if (e.pointerId === this.stick.id) { this.stick.id = null; this.stick.x = this.stick.y = 0; base.classList.remove('on'); }
      if (e.pointerId === this.lookPtr.id) this.lookPtr.id = null;
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); }, { passive: true });
    // buttons
    const hold = (btn, on, off) => {
      btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); btn.classList.add('down'); on(); });
      const rel = (e) => { btn.classList.remove('down'); off && off(); };
      btn.addEventListener('pointerup', rel); btn.addEventListener('pointercancel', rel); btn.addEventListener('pointerleave', rel);
    };
    hold(ui.btnJump, () => { this.jump = true; this.jumpPressed = true; }, () => { this.jump = false; });
    hold(ui.btnSprint, () => { this.sprintTouch = true; }, () => { this.sprintTouch = false; });
    hold(ui.btnAct, () => { this.actionPressed = true; });
    addEventListener('keydown', (e) => {
      if (!this.enabled) return; if (e.repeat) return; this.keys.add(e.code);
      if (e.code === 'Space') { this.jumpPressed = true; e.preventDefault(); }
      if (e.code === 'KeyE' || e.code === 'Enter') this.actionPressed = true;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  poll() {
    const k = this.keys; let x = this.stick.x, y = this.stick.y;
    if (k.size) {
      const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      const ky = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; if (!k.has('ShiftLeft') && !k.has('ShiftRight') && k.has('AltLeft')) { x *= 0.4; y *= 0.4; } }
    }
    this.move.x = x; this.move.y = y;
    this.sprint = !!this.sprintTouch || k.has('ShiftLeft') || k.has('ShiftRight');
    if (k.has('KeyQ')) this.look.x -= 6; if (k.has('KeyR')) this.look.x += 6;
  }
  endFrame() { this.jumpPressed = false; this.actionPressed = false; this.look.x = 0; this.look.y = 0; this.zoom = 0; }
  reset() { this.stick.id = null; this.stick.x = this.stick.y = 0; this.lookPtr.id = null; this.keys.clear(); this.ui.stickBase.classList.remove('on'); this.sprintTouch = false; }
}

export class OrbitCam {
  constructor(camera) {
    this.cam = camera; this.yaw = Math.PI; this.pitch = 0.18; this.dist = 5.2; this.targetDist = 5.2;
    this.target = null; this.idleT = 0; this.focus = null;
  }
  update(dt, input, player, heightAt) {
    const sens = 0.0055;
    if (input.look.x || input.look.y) this.idleT = 0; else this.idleT += dt;
    this.yaw -= input.look.x * sens; this.pitch += input.look.y * sens * 0.8;
    this.pitch = Math.max(-0.75, Math.min(1.15, this.pitch));
    this.targetDist = Math.max(2.6, Math.min(11, this.targetDist + input.zoom * 0.6));
    // gentle auto-follow when running and not steering the camera
    if (this.idleT > 1.4 && player.speedH > 2 && player.state !== 'climb') {
      const behind = player.yaw + Math.PI; let d = ((behind - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(d) < 2.4) this.yaw += d * Math.min(1, dt * 0.8);
    }
    const desiredDist = player.state === 'glide' ? this.targetDist * 1.35 : player.state === 'climb' ? this.targetDist * 1.15 : this.targetDist;
    this.dist += (desiredDist - this.dist) * Math.min(1, dt * 3);
    const tgt = this.target || (this.target = player.pos.clone());
    const want = player.root.position.clone(); want.y += player.state === 'swim' ? 1.2 : 1.55;
    tgt.lerp(want, 1 - Math.exp(-dt * 10));
    if (this.focus) { // cinematic focus (wardstone etc.)
      tgt.lerp(this.focus, Math.min(1, dt * 1.5));
    }
    const cp = Math.cos(this.pitch);
    const off = { x: Math.sin(this.yaw) * cp * this.dist, y: Math.sin(this.pitch) * this.dist, z: Math.cos(this.yaw) * cp * this.dist };
    let cx = tgt.x + off.x, cy = tgt.y + off.y, cz = tgt.z + off.z;
    // terrain collision: march along the ray and pull in
    let k = 1;
    for (let i = 1; i <= 8; i++) { const t = i / 8, h = heightAt(tgt.x + off.x * t, tgt.z + off.z * t); if (tgt.y + off.y * t < h + 0.45) { k = Math.max(0.2, t - 0.15); break; } }
    this.k = (this.k ?? 1) + (k - (this.k ?? 1)) * Math.min(1, dt * (k < (this.k ?? 1) ? 20 : 3));
    cx = tgt.x + off.x * this.k; cy = tgt.y + off.y * this.k; cz = tgt.z + off.z * this.k;
    cy = Math.max(cy, heightAt(cx, cz) + 0.4, 0.4);
    this.cam.position.set(cx, cy, cz);
    this.cam.lookAt(tgt.x, tgt.y, tgt.z);
  }
  get forwardYaw() { return this.yaw + Math.PI; }
}
