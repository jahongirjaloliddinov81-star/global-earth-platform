// Thins the points of neighbouring polygons without opening gaps: a border shared by two countries is cut into the same
// stretch from both sides, thinned once and used twice. Used by build-geo.mjs; run alone to thin files that already exist.
import fs from "node:fs";

/** Douglas-Peucker on an open line. `tol` is in degrees of latitude. */
function thin(line, tol) {
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = line[a], [bx, by] = line[b];
    const k = Math.max(0.2, Math.cos((ay * Math.PI) / 180)); // a degree of longitude shrinks towards the poles
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = (line[i][0] - ax) * k, py = line[i][1] - ay, dx = (bx - ax) * k, dy = by - ay;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

export function simplifyPolygons(features, tol) {
  const key = (p) => p.join(",");
  const polys = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);
  // A point where the set of neighbours is not exactly two is a corner between borders and must stay.
  const near = new Map();
  for (const f of features) for (const p of polys(f.geometry)) for (const r of p) for (let i = 0; i < r.length - 1; i++) {
    const k = key(r[i]);
    if (!near.has(k)) near.set(k, new Set());
    near.get(k).add(key(r[(i + 1) % (r.length - 1)])).add(key(r[(i - 1 + r.length - 1) % (r.length - 1)]));
  }
  const done = new Map();
  const arc = (line) => {
    const a = key(line[0]), b = key(line.at(-1));
    const flip = a > b || (a === b && key(line[1]) > key(line.at(-2)));
    const l = flip ? line.toReversed() : line;
    const id = `${key(l[0])}|${key(l[1])}|${key(l.at(-1))}|${l.length}`;
    if (!done.has(id)) done.set(id, thin(l, tol));
    return flip ? done.get(id).toReversed() : done.get(id);
  };
  const ring = (r) => {
    const open = r.slice(0, -1), n = open.length;
    const corners = open.flatMap((p, i) => (near.get(key(p)).size !== 2 ? [i] : []));
    // An island has no corners: start at its westernmost point, so both its owner and a lake around it start alike, and split it in two.
    if (corners.length < 2) {
      const s = corners[0] ?? open.reduce((m, p, i) => (key(p) < key(open[m]) ? i : m), 0);
      corners.splice(0, corners.length, s, (s + (n >> 1)) % n);
      corners.sort((x, y) => x - y);
    }
    const out = [];
    corners.forEach((c, i) => {
      const end = corners[(i + 1) % corners.length], len = ((end - c + n) % n) || n;
      out.push(...arc(Array.from({ length: len + 1 }, (_, j) => open[(c + j) % n])).slice(0, -1));
    });
    out.push(out[0]);
    return out.length >= 4 ? out : null;
  };
  return features.map((f) => {
    const next = polys(f.geometry).map((p) => p.map(ring)).filter((p) => p[0]).map((p) => p.filter(Boolean));
    if (!next.length) return f; // a country too small to thin keeps its shape
    return { ...f, geometry: next.length > 1 ? { type: "MultiPolygon", coordinates: next } : { type: "Polygon", coordinates: next[0] } };
  });
}

if (process.argv[1]?.endsWith("simplify.mjs")) {
  const [file, tol] = [process.argv[2], Number(process.argv[3])];
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  j.features = simplifyPolygons(j.features, tol);
  fs.writeFileSync(process.argv[4] ?? file, JSON.stringify(j));
}
