// An orbit camera with eased motion. Three scene types: seen from outside (orbit
// and fly), from inside a sphere (look around and change the field of view), or
// flat and from the front (move and zoom).
import { TAU, PI, clamp, normalize } from './math.js';

export class Camera {
  yaw = 0.6; pitch = -0.3; distance = 3000; goalDistance = 2400;
  target = [0, 0, 0]; goal = [0, 0, 0]; fov = 1;
  shift = [0, 0]; goalShift = [0, 0]; // moves the centre of the picture, in pixels, clear of open panels
  following = null; look = null;
  width = 1; height = 1;

  /** Frames a scene. `arrive` starts further out and glides in. */
  frame(scene, { sectors, box, arrive, instant }) {
    const c = scene.cam;
    this.inside = !!c.inside;
    this.flat = !!c.flat;
    if (this.flat) return this.fit(box, arrive);
    this.home = c.d * (sectors > 4 && c.wide ? c.wide : 1) * (this.width < this.height && !c.inside ? 1.3 : 1);
    this.following = this.look = null;
    this.goal = [0, 0, 0];
    this.goalDistance = this.home;
    this.fov = c.fz || 1;
    this.pitch = c.pit;
    if (arrive) { this.yaw = c.yaw; this.target = [0, 0, 0]; this.distance = c.inside || instant ? this.home : this.home * 1.7; }
  }

  /** Frames a flat scene in the part of the page that the interface leaves free. */
  fit([w, h], arrive) {
    const small = this.width <= 760 || this.height <= 600, [left, right, top, bottom] = small ? [14, 14, 118, 104] : [170, 40, 84, 104];
    this.fov = 1;
    this.yaw = this.pitch = 0;
    this.following = this.look = null;
    const scale = Math.max(0.05, Math.min((this.width - left - right) / w, (this.height - top - bottom) / h));
    this.home = this.goalDistance = (Math.min(this.width, this.height) * 1.15) / scale;
    this.goal = [(right - left) / 2 / scale, (top - bottom) / 2 / scale, 0];
    if (arrive) { this.target = this.goal.slice(); this.distance = this.home; }
  }

  flyTo(node) {
    if (this.inside) {
      const d = normalize(node.world);
      let yaw = Math.atan2(-d[0], d[2]);
      while (yaw - this.yaw > PI) yaw -= TAU;
      while (yaw - this.yaw < -PI) yaw += TAU;
      this.look = [yaw, Math.asin(clamp(d[1], -1, 1))];
      return;
    }
    this.following = node;
    this.goalDistance = Math.min(this.goalDistance, this.home * 0.42);
  }

  rotate(dx, dy) {
    if (this.flat) return this.pan(dx, dy);
    const k = this.inside ? -0.0028 / this.fov : 0.005;
    this.look = null;
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, -1.5, 1.5);
  }

  pan(dx, dy) {
    if (this.inside) return this.rotate(dx, dy);
    this.following = null;
    const k = Math.max(this.distance, 100) / this.focal, right = [this.cy, 0, this.sy], up = [this.sy * this.sp, this.cp, -this.cy * this.sp];
    for (let i = 0; i < 3; i++) this.goal[i] += -right[i] * dx * k + up[i] * dy * k;
  }

  zoom(k) {
    if (this.inside) { this.fov = clamp(this.fov * k, 0.45, 5); return; }
    if (k > 1 && this.goalDistance <= 45 && !this.flat) { // already there: keep going forward
      this.following = null;
      const f = this.forward();
      for (let i = 0; i < 3; i++) this.goal[i] += f[i] * 45;
    }
    this.goalDistance = clamp(this.goalDistance / k, 40, 9000);
  }

  /** Moves with the keyboard: `v` is right, up, forward in -1..1. */
  fly(v, dt) {
    if (this.inside) return;
    this.following = null;
    const s = Math.max(this.distance, 140) * dt * 0.9, f = this.flat ? [0, 1, 0] : this.forward(), right = [this.cy, 0, this.sy];
    for (let i = 0; i < 3; i++) this.goal[i] += (right[i] * v[0] + (i === 1 ? v[1] : 0) + f[i] * v[2]) * s;
  }

  forward() { return [-this.sy * this.cp, this.sp, this.cy * this.cp]; }

  /** Advances the easing by dt seconds; returns true while still moving. */
  update(dt, { drift = 0, instant = false } = {}) {
    if (this.following) this.goal = this.following.world.slice();
    // 0.08 and 0.1 per frame at 60 fps, made independent of the frame rate
    const slow = instant ? 1 : 1 - Math.pow(0.92, dt * 60), fast = instant ? 1 : 1 - Math.pow(0.9, dt * 60);
    this.distance += (this.goalDistance - this.distance) * slow;
    let moving = Math.abs(this.goalDistance - this.distance) > this.distance * 0.002;
    for (let i = 0; i < 3; i++) {
      this.target[i] += (this.goal[i] - this.target[i]) * fast;
      moving ||= Math.abs(this.goal[i] - this.target[i]) > this.distance * 0.001;
    }
    for (let i = 0; i < 2; i++) {
      this.shift[i] += (this.goalShift[i] - this.shift[i]) * fast;
      moving ||= Math.abs(this.goalShift[i] - this.shift[i]) > 0.5;
    }
    if (this.look) {
      this.yaw += (this.look[0] - this.yaw) * slow;
      this.pitch += (this.look[1] - this.pitch) * slow;
      if (Math.hypot(this.look[0] - this.yaw, this.look[1] - this.pitch) < 0.002) this.look = null; else moving = true;
    } else if (!this.following && !this.flat) this.yaw += drift * 0.025;
    this.cy = Math.cos(this.yaw); this.sy = Math.sin(this.yaw);
    this.cp = Math.cos(this.pitch); this.sp = Math.sin(this.pitch);
    this.focal = Math.min(this.width, this.height) * 1.15 * this.fov;
    return moving;
  }

  /** World to screen: [x, y, scale], or null behind the viewer. Same maths as the vertex shader. */
  project(p) {
    const x = p[0] - this.target[0], y = p[1] - this.target[1], z = p[2] - this.target[2];
    const x1 = x * this.cy + z * this.sy, z1 = -x * this.sy + z * this.cy;
    const y1 = y * this.cp - z1 * this.sp, z2 = y * this.sp + z1 * this.cp + this.distance;
    if (z2 < 12) return null;
    const s = this.focal / z2;
    return [this.width / 2 + this.shift[0] + x1 * s, this.height / 2 + this.shift[1] - y1 * s, s];
  }
}
