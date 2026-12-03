import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import { mercX, mercY } from "@/lib/geo";

type GL = WebGL2RenderingContext;

export function compile(gl: GL, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Program: ${gl.getProgramInfoLog(p)}`);
  return p;
}

/** MapLibre changes its projection code between globe, flat and the transition; keep one program per variant. */
export class Programs {
  private cache = new Map<string, { program: WebGLProgram; loc: Map<string, WebGLUniformLocation | null> }>();
  constructor(private gl: GL, private body: string, private fragment: string) {}

  use(args: CustomRenderMethodInput) {
    const { variantName, vertexShaderPrelude, define } = args.shaderData;
    let e = this.cache.get(variantName);
    if (!e) {
      const program = compile(this.gl, `#version 300 es\n${vertexShaderPrelude}\n${define}\n${this.body}`, `#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n${define}\n${this.fragment}`);
      this.cache.set(variantName, (e = { program, loc: new Map() }));
    }
    const { gl } = this;
    const { program, loc } = e;
    const u = (n: string) => {
      if (!loc.has(n)) loc.set(n, gl.getUniformLocation(program, n));
      return loc.get(n)!;
    };
    gl.useProgram(program);
    const d = args.defaultProjectionData;
    gl.uniformMatrix4fv(u("u_projection_matrix"), false, d.mainMatrix as Float32List);
    gl.uniformMatrix4fv(u("u_projection_fallback_matrix"), false, d.fallbackMatrix as Float32List);
    gl.uniform4f(u("u_projection_tile_mercator_coords"), ...d.tileMercatorCoords);
    gl.uniform4f(u("u_projection_clipping_plane"), ...d.clippingPlane);
    gl.uniform4f(u("u_projection_tile_origin"), ...d.tileOrigin);
    gl.uniform2f(u("u_projection_tile_origin_position"), ...d.tileOriginPosition);
    gl.uniform1f(u("u_projection_transition"), d.projectionTransition);
    return { program, u, globe: define.includes("GLOBE") && d.projectionTransition > 0 };
  }
  dispose() {
    this.cache.forEach((e) => this.gl.deleteProgram(e.program));
    this.cache.clear();
  }
}

/** World copies to draw: one on the globe, three when the flat map wraps. */
export const copies = (globe: boolean) => (globe ? [0] : [-1, 0, 1]);

/** A lon/lat mesh of the whole planet: position in Mercator, plus lon/lat for shading. */
export class WorldMesh {
  readonly count: number;
  private vao: WebGLVertexArrayObject;
  private buffers: WebGLBuffer[];
  constructor(private gl: GL) {
    const cols = 180, rows = 180;
    const v = new Float32Array((cols + 1) * (rows + 1) * 4);
    let k = 0;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const lon = -180 + (360 * i) / cols, lat = 90 - (180 * j) / rows;
      v[k++] = mercX(lon); v[k++] = mercY(lat); v[k++] = lon; v[k++] = lat;
    }
    const idx = new Uint16Array(cols * rows * 6);
    k = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + cols + 1;
      idx.set([a, b, a + 1, a + 1, b, b + 1], k);
      k += 6;
    }
    this.count = idx.length;
    this.vao = gl.createVertexArray()!;
    this.buffers = [gl.createBuffer()!, gl.createBuffer()!];
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
  draw() {
    this.gl.bindVertexArray(this.vao);
    this.gl.drawElements(this.gl.TRIANGLES, this.count, this.gl.UNSIGNED_SHORT, 0);
    this.gl.bindVertexArray(null);
  }
  dispose() {
    this.gl.deleteVertexArray(this.vao);
    this.buffers.forEach((b) => this.gl.deleteBuffer(b));
  }
}

export const MESH_VERTEX = `
layout(location = 0) in vec4 a_pos;
uniform float u_copy;
out vec2 v_lonlat;
out float v_merc;
void main() {
  v_lonlat = a_pos.zw;
  v_merc = a_pos.y;
  gl_Position = projectTile(vec2(a_pos.x + u_copy, a_pos.y));
}`;

/** The flat map ends at ±85.05°; the mesh does not. */
export const CLIP_FLAT = `
#ifndef GLOBE
  if (v_merc < 0.0 || v_merc > 1.0) discard;
#endif
`;

export function texture(gl: GL, filter: number, wrapS: number): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** MapLibre leaves pixel-store flags set from its own uploads. */
export function resetPixelStore(gl: GL) {
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}

export abstract class BaseLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  protected map!: MlMap;
  protected gl!: GL;
  constructor(readonly id: string) {}
  onAdd(map: MlMap, gl: GL) {
    this.map = map;
    this.gl = gl;
    this.init(gl);
  }
  protected abstract init(gl: GL): void;
  abstract render(gl: GL, args: CustomRenderMethodInput): void;
  abstract onRemove(): void;
  protected blend() {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(false);
  }
}
