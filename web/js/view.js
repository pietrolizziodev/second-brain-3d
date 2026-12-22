// The 3D view: owns the canvases, the camera and the clock, and decides when to
// draw. It knows nothing about panels or search; ui.js talks to it.
import { TAU, seeded } from './math.js';
import { KINDS, hopsFrom, other } from './graph.js';
import { rank, forceLayout } from './layout.js';
import { boxFor, buildScene, buildSky } from './builder.js';
import { Camera } from './camera.js';
import { Renderer } from './renderer.js';
import { Overlay } from './overlay.js';

const IDLE_AFTER = 15; // seconds without input before the scene comes to rest
const HOPS_PER_SECOND = 2.6;

/** Where a node is at time t. Must match the vertex shader, or discs drift off their halos. */
function place(n, t) {
  const s = n.slot;
  let [x, y, z] = s.p, c, d, v;
  if (s.pu > 0) { const k = 1 + s.pu * Math.sin(t * s.pf + s.ph * TAU); x *= k; y *= k; z *= k; }
  if (s.w) { c = Math.cos(s.w * t); d = Math.sin(s.w * t); v = x * c + z * d; z = -x * d + z * c; x = v; }
  if (s.tx) { c = Math.cos(s.tx); d = Math.sin(s.tx); v = y * c - z * d; z = y * d + z * c; y = v; }
  if (s.tz) { c = Math.cos(s.tz); d = Math.sin(s.tz); v = x * c - y * d; y = x * d + y * c; x = v; }
  n.world[0] = x + s.c[0]; n.world[1] = y + s.c[1]; n.world[2] = z + s.c[2];
}

export class View extends EventTarget {
  camera = new Camera();
  time = 0; motion = 0; paused = false; running = false; frames = 0;
  reserved = []; // screen areas taken by the interface, where no label should go
  selected = null; hovered = null; highlight = null; pulse = null;

  constructor(stage, graph, { capture = false } = {}) {
    super();
    this.stage = stage;
    this.capture = capture; // never rest, never lower the resolution: used to record the docs
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.touch = matchMedia('(pointer: coarse)');
    this.small = Math.min(screen.width, screen.height) < 700;
    this.maxRatio = 2;
    this.keys = new Set();
    this.pointers = new Map();
    const [gl, overlay] = stage.querySelectorAll('canvas');
    this.renderer = new Renderer(gl, () => this.wake());
    this.overlay = new Overlay(overlay);
    this.renderer.setSky(buildSky({ random: seeded(12345), density: this.density }));
    this.setGraph(graph);
    this.listen(overlay);
    this.resize();
  }

  /** Replaces the notes on show, keeping the scene. */
  setGraph(graph) {
    this.graph = graph;
    this.selected = this.hovered = this.highlight = this.pulse = null;
    rank(graph);
    forceLayout(graph);
    this.overlay.forget();
    if (this.scene) this.setScene(this.scene);
  }

  get density() { return this.small ? 0.5 : 1; }
  get portrait() { return this.camera.width < this.camera.height; }
  get webgl() { return !!this.renderer.gl; }

  setScene(scene) {
    this.scene = scene;
    this.hovered = null;
    this.built = this.portrait;
    this.renderer.setScene(buildScene(scene, this.graph, { random: seeded(12345), density: this.density, portrait: this.portrait }));
    // Sizes were drawn for about 90 nodes; past that they shrink, or discs would hide the scene.
    const fit = Math.max(0.35, Math.min(1, Math.sqrt(90 / this.graph.nodes.length)));
    this.graph.nodes.forEach((n) => {
      n.radius = n.slot.r || Math.min(n.slot.max || Infinity, (n.tier === 0 ? 1 : fit) * (KINDS[n.kind].size + Math.min(n.degree, 10) * 0.2) * scene.cam.ns);
      place(n, this.time);
    });
    this.camera.frame(scene, { sectors: this.graph.sectors, box: boxFor(this.portrait), arrive: true, instant: this.reduced.matches });
    this.wake();
  }

  select(node, { fly = false } = {}) {
    this.selected = node;
    this.pulse = node && !this.reduced.matches ? { hops: hopsFrom(node), from: performance.now() / 1000 } : null;
    if (this.pulse) this.pulse.last = Math.max(...this.pulse.hops.values());
    if (node && fly) this.camera.flyTo(node);
    this.wake();
  }

  center() { this.camera.frame(this.scene, { sectors: this.graph.sectors, box: boxFor(this.portrait) }); this.wake(); }
  zoom(k) { this.camera.zoom(k); this.wake(); }
  setPaused(paused) { this.paused = paused; this.wake(); }
  setHighlight(nodes) { this.highlight = nodes; this.wake(); }
  /** Pixels covered by panels, so the subject stays in the free area. */
  setInsets({ right = 0, bottom = 0 }) { this.camera.goalShift = [-right / 2, -bottom / 2]; this.wake(); }

  /** Restarts the loop after any input. */
  wake() {
    const now = performance.now() / 1000;
    this.idleAt = now + IDLE_AFTER;
    this.drawUntil = now + 0.3;
    if (this.running || !this.scene) return;
    this.running = true;
    this.last = now;
    requestAnimationFrame(this.frame);
    this.dispatchEvent(new Event('awake'));
  }

  frame = () => {
    const now = performance.now() / 1000, elapsed = now - this.last, dt = Math.min(0.05, elapsed);
    this.last = now;
    this.frames++;
    this.adapt(elapsed);
    const still = this.reduced.matches;
    const target = !this.paused && !still && (this.capture || now < this.idleAt) ? 1 : 0;
    this.motion += (target - this.motion) * Math.min(1, dt * 3);
    if (!target && this.motion < 0.01) this.motion = 0;
    this.time += dt * this.motion;

    const { nodes } = this.graph, cam = this.camera;
    if (this.keys.size) {
      const k = (a, b) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
      cam.fly([k('d', 'arrowright') - k('a', 'arrowleft'), k('e') - k('q'), k('w', 'arrowup') - k('s', 'arrowdown')], dt);
      this.drawUntil = now + 0.3;
    }
    for (const n of nodes) place(n, this.time);
    const moving = cam.update(dt, { drift: this.pointers.size ? 0 : dt * this.motion, instant: still });
    this.pulseAt = this.pulse ? (now - this.pulse.from) * HOPS_PER_SECOND : 0;
    if (this.pulse && this.pulseAt > this.pulse.last) this.pulse = null;
    this.paint();

    if (this.motion || moving || this.pulse || now < this.drawUntil) requestAnimationFrame(this.frame);
    else { this.running = false; this.dispatchEvent(new Event('rest')); }
  };

  /** Draws the current moment on both canvases. */
  paint({ titles = true, reserved = this.reserved } = {}) {
    const { nodes, edges } = this.graph;
    let active = this.highlight;
    if (!active && this.selected) active = new Set([this.selected, ...this.selected.edges.map((e) => other(e, this.selected))]);
    const common = { time: this.time, camera: this.camera, ratio: this.ratio, scene: this.scene, nodes, active };
    this.renderer.draw(common);
    this.overlay.draw({ ...common, edges, titles, reserved, selected: this.selected, hovered: this.hovered, pulse: this.pulse && this.pulse.hops, pulseAt: this.pulseAt, sparks: !this.reduced.matches, background: !this.renderer.ready });
  }

  /** The current moment as one canvas: sharp, centred and without the interface. */
  snapshot({ titles }) {
    const { ratio, camera, hovered } = this, { shift, width, height } = camera, canvas = document.createElement('canvas');
    this.setRatio(Math.max(2, ratio));
    camera.shift = [0, 0];
    this.hovered = null;
    this.paint({ titles, reserved: [[width - 130, height - 32, width, height]] });
    canvas.width = this.renderer.canvas.width;
    canvas.height = this.renderer.canvas.height;
    const c = canvas.getContext('2d');
    // Copied at once: a browser may clear a WebGL canvas as soon as this task ends.
    if (this.renderer.ready) c.drawImage(this.renderer.canvas, 0, 0);
    c.drawImage(this.overlay.canvas, 0, 0);
    c.scale(this.ratio, this.ratio);
    this.overlay.text(c, 'Second Brain 3D', width - 14, height - 14, { align: 'right', color: '#a9a7a1' });
    Object.assign(this, { hovered });
    camera.shift = shift;
    this.setRatio(ratio);
    this.paint();
    return canvas;
  }

  setRatio(ratio) {
    this.ratio = ratio;
    const { width, height } = this.camera;
    for (const c of [this.renderer.canvas, this.overlay.canvas]) { c.width = Math.round(width * ratio); c.height = Math.round(height * ratio); }
  }

  /** Steps the resolution down once if the machine cannot keep up. */
  adapt(elapsed) {
    if (this.capture || this.ratio <= 1 || elapsed > 0.5) return;
    this.slow = elapsed > 0.034 ? (this.slow || 0) + 1 : Math.max(0, (this.slow || 0) - 1);
    if (this.slow > 45) { this.slow = 0; this.maxRatio = this.ratio > 1.5 ? 1.5 : 1; this.resize(); }
  }

  resize() {
    const box = this.stage.getBoundingClientRect(), w = Math.max(1, box.width), h = Math.max(1, box.height);
    this.camera.width = w;
    this.camera.height = h;
    this.setRatio(Math.min(this.maxRatio, devicePixelRatio || 1));
    if (this.scene && this.scene.cam.flat && this.built !== this.portrait) this.setScene(this.scene); // the phone was turned
    this.dispatchEvent(new Event('resize'));
    this.wake();
  }

  listen(canvas) {
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.reduced.addEventListener('change', () => this.wake());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });

    const local = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const pick = (e) => this.overlay.pick(this.graph.nodes, ...local(e), e.pointerType === 'touch' ? 24 : 12);
    const pair = () => { const [a, b] = [...this.pointers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    let travelled = 0, panning = false, pinch = null;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (!this.pointers.size) travelled = 0;
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      panning = e.button === 2 || e.shiftKey;
      if (this.pointers.size === 2) pinch = pair();
      this.wake();
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) {
        this.hovered = e.pointerType === 'touch' ? null : pick(e);
        canvas.style.cursor = this.hovered ? 'pointer' : 'grab';
        return this.wake();
      }
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pointers.size === 2) {
        const now = pair();
        this.camera.zoom(now.d / (pinch.d || 1));
        if (!this.camera.inside) this.camera.pan(now.x - pinch.x, now.y - pinch.y);
        pinch = now;
        travelled = 99;
      } else {
        travelled += Math.abs(dx) + Math.abs(dy);
        if (panning) this.camera.pan(dx, dy); else this.camera.rotate(dx, dy);
      }
      this.wake();
    });
    const release = (e) => {
      if (!this.pointers.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && travelled < 7) this.dispatchEvent(new CustomEvent('pick', { detail: { node: pick(e), fly: false } }));
      this.wake();
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { this.hovered = null; this.wake(); });
    canvas.addEventListener('dblclick', (e) => { const node = pick(e); if (node) this.dispatchEvent(new CustomEvent('pick', { detail: { node, fly: true } })); });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.0013)); }, { passive: false });

    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, [role=listbox]')) return;
      const k = e.key.toLowerCase();
      if (!/^([wasdqe]|arrow(up|down|left|right))$/.test(k)) return;
      if (k.startsWith('arrow')) { if (e.target !== document.body) return; e.preventDefault(); }
      this.keys.add(k);
      this.wake();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
  }
}
