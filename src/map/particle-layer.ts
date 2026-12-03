import type { CustomRenderMethodInput } from "maplibre-gl";
import { mercX, mercY, wrapLon } from "@/lib/geo";
import type { DecodedGrid } from "@/lib/grid";
import { BaseLayer, copies, Programs } from "./gl";

const VERTEX = `
layout(location = 0) in vec4 a_from;  // mercator x, y, relative speed, life id
layout(location = 1) in vec4 a_to;
uniform vec2 u_viewport;
uniform float u_width;
uniform float u_copy;
out float v_speed;
out float v_side;
void main() {
  // Respawned particles and antimeridian crossings must not draw a streak across the map.
  if (a_from.w != a_to.w || abs(a_from.x - a_to.x) > 0.25) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 a = projectTile(vec2(a_from.x + u_copy, a_from.y));
  vec4 b = projectTile(vec2(a_to.x + u_copy, a_to.y));
  vec2 d = (b.xy / b.w - a.xy / a.w) * u_viewport;
  float len = length(d);
  vec2 n = len > 1e-4 ? vec2(-d.y, d.x) / len : vec2(0.0);
  float end = float(gl_VertexID >> 1);
  v_side = float(gl_VertexID & 1) * 2.0 - 1.0;
  v_speed = mix(a_from.z, a_to.z, end);
  vec4 p = end < 0.5 ? a : b;
  p.xy += n * v_side * u_width / u_viewport * p.w;
  gl_Position = p;
}`;

const FRAGMENT = `
in float v_speed;
in float v_side;
uniform float u_alpha;
uniform vec3 u_color;
out vec4 color;
void main() {
  float a = u_alpha * (0.3 + 0.7 * clamp(v_speed, 0.0, 1.0)) * (1.0 - 0.6 * v_side * v_side);
  color = vec4(u_color * a, a);
}`;

const MAX = 9000;
const MAX_TRAIL = 32;
const STEP_MS = 1000 / 30;

/**
 * Tracers carried by the real eastward/northward components of a gridded vector field.
 * Positions are geographic, so trails stay attached to the planet while it turns and work in every projection.
 * The CPU moves particles; each step uploads one small buffer and the GPU draws the trail from a ring of past steps.
 */
export class ParticleLayer extends BaseLayer {
  count = 4500;
  speed = 1;
  trail = 14;
  color: [number, number, number] = [0.93, 0.97, 1];
  private grid: DecodedGrid | null = null;
  private reference = 20;
  private still = false;
  private programs!: Programs;
  private ring: WebGLBuffer[] = [];
  private vaos: WebGLVertexArrayObject[] = [];
  private head = 0;
  private filled = 0;
  private last = 0;
  private lon = new Float64Array(MAX);
  private lat = new Float64Array(MAX);
  private age = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private out = new Float32Array(MAX * 4);

  protected init(gl: WebGL2RenderingContext) {
    this.programs = new Programs(gl, VERTEX, FRAGMENT);
    this.ring = Array.from({ length: MAX_TRAIL }, () => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, MAX * 16, gl.DYNAMIC_DRAW);
      return b;
    });
    this.vaos = this.ring.map((from, i) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      [from, this.ring[(i + 1) % MAX_TRAIL]].forEach((b, loc) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(loc, 1);
      });
      return vao;
    });
    gl.bindVertexArray(null);
  }

  /** `reference` is the speed (m/s) drawn at full brightness. `still` draws static streamlines for reduced motion. */
  set(grid: DecodedGrid | null, reference = 20, still = false) {
    this.grid = grid && grid.data.length === 2 ? grid : null;
    this.reference = reference;
    this.still = still;
    this.filled = 0;
    this.last = 0;
    for (let i = 0; i < MAX; i++) this.age[i] = 1e9; // respawn everything on the next step
    this.map?.triggerRepaint();
  }

  /** Call when settings that change the picture are edited while motion is off. */
  refresh() {
    this.filled = 0;
    this.map?.triggerRepaint();
  }

  /** Bilinear sample into `uv`; false where the dataset has no value. Allocation-free version of sampleGrid. */
  private uv: [number, number] = [0, 0];
  private sample(lat: number, lon: number): boolean {
    const g = this.grid!;
    const { nx, ny, lon0, lat0, dLon, dLat } = g.header;
    const x = ((((lon - lon0) / dLon) % nx) + nx) % nx;
    const row = (lat - lat0) / dLat;
    if (row < -1 || row > ny) return false;
    const y = Math.max(0, Math.min(ny - 1, row));
    const i = Math.floor(x) % nx, j = Math.min(ny - 2, Math.floor(y)), i1 = (i + 1) % nx;
    const fx = x - Math.floor(x), fy = y - j;
    const a = j * nx + i, b = j * nx + i1, c = a + nx, d = b + nx;
    const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
    const [U, V] = g.data;
    this.uv[0] = U[a] * wa + U[b] * wb + U[c] * wc + U[d] * wd;
    this.uv[1] = V[a] * wa + V[b] * wb + V[c] * wc + V[d] * wd;
    return this.uv[0] === this.uv[0] && this.uv[1] === this.uv[1]; // NaN check
  }

  private step() {
    const { gl, map } = this;
    const zoom = map.getZoom();
    const center = map.getCenter();
    const globe = map.getProjection()?.type === "globe" && zoom < 4;
    const b = map.getBounds();
    const s0 = Math.sin((Math.max(-89, b.getSouth()) * Math.PI) / 180), s1 = Math.sin((Math.min(89, b.getNorth()) * Math.PI) / 180);
    const west = b.getWest(), span = Math.min(360, b.getEast() - west);
    const sc = Math.sin((center.lat * Math.PI) / 180), cc = Math.cos((center.lat * Math.PI) / 180);
    // Pick a time step so a reference-speed particle covers about the same screen distance at every zoom.
    const degPerStep = (0.9 * this.speed) / 2 ** zoom;
    const k = degPerStep / this.reference;
    const n = Math.min(MAX, this.count);

    for (let i = 0; i < n; i++) {
      let alive = false;
      if (this.age[i]++ < 55 + (i % 45) && this.sample(this.lat[i], this.lon[i])) {
        const cos = Math.max(0.05, Math.cos((this.lat[i] * Math.PI) / 180));
        this.lon[i] = wrapLon(this.lon[i] + (this.uv[0] * k) / cos);
        this.lat[i] += this.uv[1] * k;
        alive = Math.abs(this.lat[i]) < 89.5;
      }
      if (!alive) {
        // Uniform over the visible surface; on the globe, over the hemisphere facing the camera.
        for (let t = 0; t < 12; t++) {
          const sinLat = globe ? Math.random() * 2 - 1 : s0 + Math.random() * (s1 - s0);
          const lon = globe ? Math.random() * 360 - 180 : wrapLon(west + Math.random() * span);
          const facing = sc * sinLat + cc * Math.sqrt(1 - sinLat * sinLat) * Math.cos(((lon - center.lng) * Math.PI) / 180);
          if (globe && facing < 0.12) continue;
          this.lat[i] = (Math.asin(sinLat) * 180) / Math.PI;
          this.lon[i] = lon;
          if (this.sample(this.lat[i], lon)) break;
        }
        this.age[i] = this.age[i] > 1e8 ? Math.random() * 50 : 0;
        this.life[i] = (this.life[i] + 1) % 1024;
      }
      const ok = this.sample(this.lat[i], this.lon[i]);
      const o = i * 4;
      this.out[o] = mercX(this.lon[i]);
      this.out[o + 1] = mercY(this.lat[i]);
      this.out[o + 2] = ok ? Math.hypot(this.uv[0], this.uv[1]) / this.reference : 0;
      this.out[o + 3] = ok ? this.life[i] : -1 - i; // never equal to a previous id, so nothing is drawn
    }
    this.head = (this.head + 1) % MAX_TRAIL;
    this.filled = Math.min(MAX_TRAIL, this.filled + 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ring[this.head]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.out, 0, n * 4);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.grid || this.map.getZoom() > 9) return;
    const trail = Math.max(3, Math.min(MAX_TRAIL - 1, this.still ? MAX_TRAIL - 1 : this.trail));
    const now = performance.now();
    if (this.still) {
      while (this.filled <= trail) this.step();
    } else {
      if (!this.last || now - this.last > 400) this.last = now - STEP_MS;
      // Catch up at most three steps, so a slow frame does not snowball.
      for (let s = 0; s < 3 && now - this.last >= STEP_MS; s++, this.last += STEP_MS) this.step();
      this.map.triggerRepaint();
    }
    const { u, globe } = this.programs.use(args);
    this.blend();
    const c = gl.canvas as HTMLCanvasElement;
    gl.uniform2f(u("u_viewport"), c.width, c.height);
    gl.uniform1f(u("u_width"), 1.5 * Math.min(2, window.devicePixelRatio || 1));
    gl.uniform3f(u("u_color"), ...this.color);
    const n = Math.min(MAX, this.count);
    const segments = Math.min(this.filled - 1, trail);
    for (const copy of copies(globe)) {
      gl.uniform1f(u("u_copy"), copy);
      for (let s = 0; s < segments; s++) {
        gl.uniform1f(u("u_alpha"), 0.85 * (1 - s / segments) ** 1.4);
        gl.bindVertexArray(this.vaos[(this.head - 1 - s + MAX_TRAIL * 2) % MAX_TRAIL]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      }
    }
    gl.bindVertexArray(null);
  }

  onRemove() {
    this.programs.dispose();
    this.vaos.forEach((v) => this.gl.deleteVertexArray(v));
    this.ring.forEach((b) => this.gl.deleteBuffer(b));
  }
}
