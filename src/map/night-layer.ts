import type { CustomRenderMethodInput } from "maplibre-gl";
import { subsolarPoint } from "@/lib/geo";
import { BaseLayer, CLIP_FLAT, copies, MESH_VERTEX, Programs, resetPixelStore, texture, WorldMesh } from "./gl";

const FRAGMENT = `
in vec2 v_lonlat;
in float v_merc;
uniform vec2 u_sun;      // sub-solar lon, lat in degrees
uniform sampler2D u_lights;
uniform float u_ready;
uniform float u_dark;
out vec4 color;

void main() {
  ${CLIP_FLAT}
  vec2 p = radians(v_lonlat);
  vec2 s = radians(u_sun);
  float sinEl = sin(p.y) * sin(s.y) + cos(p.y) * cos(s.y) * cos(p.x - s.x);
  // Full night at -18° (astronomical twilight), full day a little above the horizon.
  float night = 1.0 - smoothstep(sin(radians(-18.0)), sin(radians(3.0)), sinEl);
  if (night < 0.002) discard;
  // A thin warm band where the Sun is on the horizon.
  float dusk = exp(-pow((sinEl + 0.02) / 0.055, 2.0)) * 0.16;
  vec3 l = texture(u_lights, vec2(v_lonlat.x / 360.0 + 0.5, 0.5 - v_lonlat.y / 180.0)).rgb;
  // Black Marble shows a faint blue surface under the lights; keep only what is brighter than it.
  float lamp = smoothstep(0.16, 0.75, max(l.r, l.g)) * night * night * u_ready;
  float a = night * u_dark;
  vec3 rgb = vec3(0.006, 0.014, 0.04) * a + vec3(0.95, 0.42, 0.18) * dusk * 0.35 * u_dark + vec3(1.0, 0.8, 0.52) * lamp * 0.95;
  color = vec4(rgb, a);
}`;

/** Real Sun position for the displayed time, with NASA's city lights showing through on the night side. */
export class NightLayer extends BaseLayer {
  /** Epoch ms of the displayed moment. */
  time = Date.now();
  visible = true;
  dark = 0.84;
  private programs!: Programs;
  private mesh!: WorldMesh;
  private lights!: WebGLTexture;
  private ready = false;
  private removed = false;

  protected init(gl: WebGL2RenderingContext) {
    this.programs = new Programs(gl, MESH_VERTEX, FRAGMENT);
    this.mesh = new WorldMesh(gl);
    this.lights = texture(gl, gl.LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  private asked = false;
  private load(gl: WebGL2RenderingContext) {
    this.asked = true;
    const img = new Image();
    img.onload = () => {
      if (this.removed || gl.isContextLost()) return;
      const size = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      if (img.width > size) return; // shading still works without the lights
      resetPixelStore(gl);
      gl.bindTexture(gl.TEXTURE_2D, this.lights);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.ready = true;
      this.map.triggerRepaint();
    };
    img.src = "/textures/night-lights.webp";
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const z = this.map.getZoom();
    if (!this.visible || z > 9) return;
    if (!this.asked) this.load(gl);
    const { u, globe } = this.programs.use(args);
    this.blend();
    const sun = subsolarPoint(new Date(this.time));
    gl.uniform2f(u("u_sun"), sun.lon, sun.lat);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.lights);
    gl.uniform1i(u("u_lights"), 0);
    gl.uniform1f(u("u_ready"), this.ready ? 1 : 0);
    // Fade out while zooming in so night never hides the map someone is reading.
    gl.uniform1f(u("u_dark"), this.dark * Math.min(1, Math.max(0, (9 - z) / 4)));
    for (const c of copies(globe)) {
      gl.uniform1f(u("u_copy"), c);
      this.mesh.draw();
    }
  }

  onRemove() {
    this.removed = true;
    this.programs.dispose();
    this.mesh.dispose();
    this.gl.deleteTexture(this.lights);
  }
}
