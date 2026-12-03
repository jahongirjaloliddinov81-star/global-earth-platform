import type { CustomRenderMethodInput } from "maplibre-gl";
import { paletteColor, type Palette } from "@/lib/fields";
import type { DecodedGrid } from "@/lib/grid";
import { BaseLayer, CLIP_FLAT, copies, MESH_VERTEX, Programs, resetPixelStore, texture, WorldMesh } from "./gl";

const FRAGMENT = `
in vec2 v_lonlat;
in float v_merc;
uniform sampler2D u_data;
uniform sampler2D u_ramp;
uniform vec4 u_grid;   // lon0, lat0, dLon, dLat
uniform vec2 u_size;
uniform vec2 u_domain;
uniform float u_opacity;
out vec4 color;

void main() {
  ${CLIP_FLAT}
  vec2 p = (v_lonlat - u_grid.xy) / u_grid.zw;
  p.x = mod(p.x, u_size.x);
  if (p.y < -1.0 || p.y > u_size.y) discard;
  p.y = clamp(p.y, 0.0, u_size.y - 1.0);
  vec2 base = floor(p);
  vec2 f = p - base;
  // Bilinear over the cells that hold data, so missing values never bleed into real ones.
  float sum = 0.0, weight = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 c = ivec2(int(mod(base.x + float(i), u_size.x)), min(int(base.y) + j, int(u_size.y) - 1));
    float v = texelFetch(u_data, c, 0).r;
    float w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
    if (v > -1.0e8) { sum += v * w; weight += w; }
  }
  if (weight < 0.5) discard;
  float t = clamp((sum / weight - u_domain.x) / (u_domain.y - u_domain.x), 0.0, 1.0);
  vec4 c = texture(u_ramp, vec2((t * 1023.0 + 0.5) / 1024.0, 0.5));
  color = vec4(c.rgb * c.a, c.a) * u_opacity;
}`;

/** Draws one gridded variable, coloured from its palette on the GPU. */
export class FieldLayer extends BaseLayer {
  opacity = 0.8;
  private programs!: Programs;
  private mesh!: WorldMesh;
  private data!: WebGLTexture;
  private ramp!: WebGLTexture;
  private grid: DecodedGrid | null = null;
  private palette: Palette | null = null;
  private dirty = false;

  protected init(gl: WebGL2RenderingContext) {
    this.programs = new Programs(gl, MESH_VERTEX, FRAGMENT);
    this.mesh = new WorldMesh(gl);
    this.data = texture(gl, gl.NEAREST, gl.CLAMP_TO_EDGE);
    this.ramp = texture(gl, gl.LINEAR, gl.CLAMP_TO_EDGE);
    this.dirty = this.grid !== null;
  }

  set(grid: DecodedGrid | null, palette: Palette | null) {
    this.grid = grid;
    this.palette = palette;
    this.dirty = true;
    this.map?.triggerRepaint();
  }

  private upload(gl: WebGL2RenderingContext, g: DecodedGrid, p: Palette) {
    const [u, v] = g.data;
    const n = u.length;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = v ? Math.hypot(u[i], v[i]) : u[i];
      out[i] = Number.isNaN(x) ? -1e9 : x;
    }
    resetPixelStore(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.data);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, g.header.nx, g.header.ny, 0, gl.RED, gl.FLOAT, out);
    const lo = p[0][0], hi = p[p.length - 1][0];
    const ramp = new Uint8Array(1024 * 4);
    for (let i = 0; i < 1024; i++) ramp.set(paletteColor(p, lo + ((hi - lo) * i) / 1023).map(Math.round), i * 4);
    gl.bindTexture(gl.TEXTURE_2D, this.ramp);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1024, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, ramp);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.grid || !this.palette || this.map.getZoom() > 10) return;
    if (this.dirty) {
      this.upload(gl, this.grid, this.palette);
      this.dirty = false;
    }
    const h = this.grid.header;
    const { u, globe } = this.programs.use(args);
    this.blend();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.data);
    gl.uniform1i(u("u_data"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.ramp);
    gl.uniform1i(u("u_ramp"), 1);
    gl.uniform4f(u("u_grid"), h.lon0, h.lat0, h.dLon, h.dLat);
    gl.uniform2f(u("u_size"), h.nx, h.ny);
    gl.uniform2f(u("u_domain"), this.palette[0][0], this.palette[this.palette.length - 1][0]);
    // One model cell fills the screen past zoom 8; fade instead of pretending to have detail.
    gl.uniform1f(u("u_opacity"), this.opacity * Math.min(1, Math.max(0, 10 - this.map.getZoom()) / 2));
    for (const c of copies(globe)) {
      gl.uniform1f(u("u_copy"), c);
      this.mesh.draw();
    }
  }

  onRemove() {
    this.programs.dispose();
    this.mesh.dispose();
    this.gl.deleteTexture(this.data);
    this.gl.deleteTexture(this.ramp);
  }
}
