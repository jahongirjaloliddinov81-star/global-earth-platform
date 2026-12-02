import type { Map as MapLibreMap } from "maplibre-gl";
import { advect, windAt } from "@/lib/wind";
import type { Grid } from "./grids";

export interface ParticleSettings {
  /** Particles per 10,000 screen pixels. */
  density: number;
  /** 1 = normal. */
  speed: number;
  /** Share of the trail kept on each frame, 0.8 to 0.98. */
  trail: number;
}

export const DEFAULT_PARTICLES: ParticleSettings = { density: 28, speed: 1, trail: 0.94 };

/** Model seconds moved per frame at zoom 0. Halves with each zoom level so screen speed stays the same. */
const SECONDS_PER_FRAME = 7200;
const MAX_AGE = 90;
const MAX_PARTICLES = 6000;

/** Opacity steps by wind speed in m/s, so faster air is brighter. */
const BANDS = [
  { from: 0, style: "rgb(235 245 255 / 0.28)" },
  { from: 4, style: "rgb(235 245 255 / 0.5)" },
  { from: 9, style: "rgb(240 248 255 / 0.72)" },
  { from: 18, style: "rgb(255 255 255 / 0.95)" },
];

interface Particle {
  lat: number;
  lon: number;
  x: number;
  y: number;
  age: number;
}

/** Moves particles through the model's own U and V wind on a canvas above the map, on the globe or the flat map. */
export class WindParticles {
  private readonly map: MapLibreMap;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private wind: [Grid, Grid] | null = null;
  private settings = DEFAULT_PARTICLES;
  private particles: Particle[] = [];
  private frame = 0;
  private moving = false;
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(map: MapLibreMap, canvas: HTMLCanvasElement) {
    this.map = map;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    map.on("movestart", this.pause);
    map.on("moveend", this.restart);
    map.on("resize", this.restart);
    map.on("projectiontransition", this.restart);
  }

  setWind(wind: [Grid, Grid] | null) {
    const wasRunning = this.wind !== null;
    this.wind = wind;
    // A new time step keeps the particles flowing; switching on or off starts clean.
    if (!wind || !wasRunning || this.still.matches) this.restart();
  }

  setSettings(settings: ParticleSettings) {
    this.settings = settings;
    this.restart();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.map.off("movestart", this.pause);
    this.map.off("moveend", this.restart);
    this.map.off("resize", this.restart);
    this.map.off("projectiontransition", this.restart);
  }

  private pause = () => {
    this.moving = true;
    cancelAnimationFrame(this.frame);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  };

  private restart = () => {
    cancelAnimationFrame(this.frame);
    this.moving = false;
    const ratio = Math.min(devicePixelRatio, 2);
    const { clientWidth: width, clientHeight: height } = this.map.getContainer();
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    this.ctx.scale(ratio, ratio);
    this.ctx.lineWidth = 1.1;
    this.ctx.lineCap = "round";
    if (!this.wind) return;
    const count = Math.min(MAX_PARTICLES, Math.round((width * height * this.settings.density) / 10_000));
    this.particles = Array.from({ length: count }, () => this.spawn({ lat: 0, lon: 0, x: 0, y: 0, age: 0 }));
    if (this.still.matches) {
      // Reduced motion: draw finished streaks once instead of an animation.
      for (let i = 0; i < 24; i++) this.step(1);
    } else {
      this.frame = requestAnimationFrame(this.tick);
    }
  };

  private tick = () => {
    if (this.moving || !this.wind) return;
    this.step(this.settings.trail);
    this.frame = requestAnimationFrame(this.tick);
  };

  /** Puts a particle at a random visible point, or marks it dead if the point is off the globe. */
  private spawn(p: Particle): Particle {
    const { clientWidth, clientHeight } = this.map.getContainer();
    p.x = Math.random() * clientWidth;
    p.y = Math.random() * clientHeight;
    const at = this.map.unproject([p.x, p.y]).wrap();
    const back = this.map.project(at);
    p.lat = at.lat;
    p.lon = at.lng;
    // Off the globe, unproject returns the horizon, which projects back somewhere else.
    p.age = Math.hypot(back.x - p.x, back.y - p.y) > 2 ? -1 : Math.floor(Math.random() * MAX_AGE);
    return p;
  }

  private step(keep: number) {
    const { ctx, map } = this;
    const [u, v] = this.wind!;
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    if (keep < 1) {
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = `rgb(0 0 0 / ${keep})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "source-over";
    }
    const paths = BANDS.map(() => new Path2D());
    const seconds = (SECONDS_PER_FRAME * this.settings.speed) / 2 ** map.getZoom();
    // A step this long is a jump round the horizon or the date line, not wind.
    const maxJump = 40;
    for (const p of this.particles) {
      if (p.age < 0 || p.age > MAX_AGE) {
        this.spawn(p);
        continue;
      }
      const [du, dv] = windAt(u, v, p.lat, p.lon);
      const next = advect(p.lat, p.lon, du, dv, seconds);
      const to = map.project([next.lon, next.lat]);
      // On a flat map the same place can be drawn in a neighbouring copy of the world.
      const worldWidth = 512 * 2 ** map.getZoom();
      const x = to.x + Math.round((p.x - to.x) / worldWidth) * worldWidth;
      const jump = Math.hypot(x - p.x, to.y - p.y);
      if (Math.abs(next.lat) > 88 || jump > maxJump || x < 0 || to.y < 0 || x > width || to.y > height) {
        p.age = -1;
        continue;
      }
      const speed = Math.hypot(du, dv);
      const path = paths[BANDS.findLastIndex((b) => speed >= b.from)];
      path.moveTo(p.x, p.y);
      path.lineTo(x, to.y);
      p.lat = next.lat;
      p.lon = next.lon;
      p.x = x;
      p.y = to.y;
      p.age++;
    }
    BANDS.forEach(({ style }, i) => {
      ctx.strokeStyle = style;
      ctx.stroke(paths[i]);
    });
  }
}
