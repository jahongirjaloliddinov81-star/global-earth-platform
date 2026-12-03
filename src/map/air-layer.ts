import type { CustomRenderMethodInput } from "maplibre-gl";
import { subsolarPoint } from "@/lib/geo";
import { BaseLayer, compile, WorldMesh } from "./gl";

const SHELL = 1.16;

const VERTEX = `#version 300 es
layout(location = 0) in vec4 a_pos;
uniform mat4 u_matrix;
out vec3 v_p;
void main() {
  vec2 r = radians(a_pos.zw);
  v_p = ${SHELL} * vec3(sin(r.x) * cos(r.y), sin(r.y), cos(r.x) * cos(r.y));
  gl_Position = u_matrix * vec4(v_p, 1.0);
  gl_Position.z = 0.0;
}`;

// How thick the air looks depends on how close the line of sight passes to the planet's centre.
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 v_p;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform float u_lit;
uniform float u_alpha;
out vec4 color;
void main() {
  if (dot(v_p, u_eye - v_p) < 0.0) discard;         // far side of the shell
  vec3 d = normalize(v_p - u_eye);
  float t = -dot(u_eye, d);
  float b = length(u_eye + d * t);                  // closest approach, in planet radii
  bool hits = b < 1.0;
  vec3 p = hits ? u_eye + d * (t - sqrt(1.0 - b * b)) : normalize(u_eye + d * t);
  float sun = mix(1.0, smoothstep(-0.28, 0.35, dot(normalize(p), u_sun)), u_lit);
  float air = hits ? pow(b, 14.0) * 0.5 + 0.03 : 0.62 * exp(-(b - 1.0) / 0.017) + 0.1 * exp(-(b - 1.0) / 0.05);
  float a = air * sun * u_alpha;
  // Long paths near the terminator lose their blue.
  vec3 c = mix(vec3(0.85, 0.5, 0.36), vec3(0.36, 0.64, 1.0), smoothstep(0.1, 0.55, sun));
  color = vec4(c * a, a * 0.55);
}`;

function invert(m: ArrayLike<number>): number[] | null {
  const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], ...[0, 1, 2, 3].map((c) => +(c === r))]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-14) return null;
    [a[c], a[p]] = [a[p], a[c]];
    const k = a[c][c];
    a[c] = a[c].map((v) => v / k);
    for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; a[r] = a[r].map((v, i) => v - f * a[c][i]); }
  }
  return [0, 1, 2, 3].flatMap((c) => [0, 1, 2, 3].map((r) => a[r][4 + c]));
}

/** The glow around the globe. MapLibre's own sky ignores map padding, so it drifts off the planet when panels are open. */
export class AirLayer extends BaseLayer {
  time = Date.now();
  sunlit = true;
  private program!: WebGLProgram;
  private mesh!: WorldMesh;

  protected init(gl: WebGL2RenderingContext) {
    this.program = compile(gl, VERTEX, FRAGMENT);
    this.mesh = new WorldMesh(gl);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const d = args.defaultProjectionData;
    const zoom = this.map.getZoom();
    const alpha = Math.min(1, Math.max(0, (6.5 - zoom) / 3));
    if (d.projectionTransition < 0.99 || !alpha || !args.shaderData.define.includes("GLOBE")) return;
    const inv = invert(d.mainMatrix as ArrayLike<number>);
    if (!inv || Math.abs(inv[11]) < 1e-14) return;
    // The eye is the one point that projects to x = y = w = 0.
    const eye = [inv[8] / inv[11], inv[9] / inv[11], inv[10] / inv[11]];
    const s = subsolarPoint(new Date(this.time));
    const [lat, lon] = [(s.lat * Math.PI) / 180, (s.lon * Math.PI) / 180];
    gl.useProgram(this.program);
    this.blend();
    gl.disable(gl.DEPTH_TEST);
    const u = (n: string) => gl.getUniformLocation(this.program, n);
    gl.uniformMatrix4fv(u("u_matrix"), false, d.mainMatrix as Float32List);
    gl.uniform3f(u("u_eye"), eye[0], eye[1], eye[2]);
    gl.uniform3f(u("u_sun"), Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat));
    gl.uniform1f(u("u_lit"), this.sunlit ? 1 : 0);
    gl.uniform1f(u("u_alpha"), alpha);
    this.mesh.draw();
    gl.enable(gl.DEPTH_TEST);
  }

  onRemove() {
    this.gl.deleteProgram(this.program);
    this.mesh.dispose();
  }
}
