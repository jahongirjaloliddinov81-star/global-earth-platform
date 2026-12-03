// Calls every API route on a running server and prints status, size, freshness label and a sample.
// Usage: npm run smoke [-- http://localhost:3210]
const base = process.argv[2] ?? "http://localhost:3210";
const at = "lat=41.31&lon=69.28";
const sea = "lat=30&lon=-40";
const checks = [
  ["/api/place?" + at], ["/api/place?" + sea], ["/api/place?lat=52.8&lon=107.2"], ["/api/place?lat=-82&lon=40"],
  ["/api/search?q=tashkent"], ["/api/search?q=nile"], ["/api/search?q=etna"], ["/api/search?q=41.3,69.2"],
  ["/api/point/forecast?" + at], ["/api/point/ensemble?" + at], ["/api/point/models?" + at], ["/api/point/metno?" + at],
  ["/api/point/airquality?" + at], ["/api/point/marine?" + sea], ["/api/point/flood?lat=59.91&lon=10.75"],
  ["/api/point/archive?start=1995-01-01&end=2024-12-31&" + at], ["/api/point/projection?" + at],
  ["/api/earthquakes"], ["/api/earthquakes?start=2011-03-11&end=2011-03-12&min=6"], ["/api/earthquakes?min=6&radius=500&" + at],
  ["/api/events"], ["/api/volcanoes"], ["/api/volcanoes?id=211060"], ["/api/volcanoes?id=5", 404], ["/api/space"], ["/api/cmes"],
  ["/api/indicator/co2"], ["/api/indicator/ch4"], ["/api/indicator/gistemp"], ["/api/indicator/sealevel"], ["/api/indicator/solarcycle"],
  ["/api/seaice/north"], ["/api/seaice/south"], ["/api/field/wind"], ["/api/status"],
  // Rejections: bad input must never reach a provider.
  ["/api/point/forecast?lat=999&lon=0", 400], ["/api/point/nope?" + at, 404], ["/api/point/constructor?" + at, 404], ["/api/field/nope", 404],
  ["/api/field/wind?time=1999-01-01T00:00:00Z", 404], ["/api/field/wind?time=abc", 400], ["/api/point/archive?start=2020-13-45&end=2021-01-01&" + at, 400],
  ["/api/fires"],
];
let bad = 0;
for (const [p, want = 200] of checks) {
  const t = Date.now();
  // A dropped local connection says nothing about the server, so try again before reporting it.
  let r, buf;
  for (let i = 0; !buf; i++) {
    try { r = await fetch(base + p); buf = Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (i === 5) { console.log(`FAIL no connection: ${p}`); break; } await new Promise((f) => setTimeout(f, 3000 * (i + 1))); }
  }
  if (!buf) { bad++; continue; }
  const ok = r.status === want;
  if (!ok) bad++;
  let note = "";
  if (r.headers.get("content-type")?.includes("json")) {
    const j = JSON.parse(buf.toString());
    const s = j.source ?? j.sources;
    note = [s && JSON.stringify([s].flat().map((x) => [x.dataset, x.status, x.observedAt, x.note])), JSON.stringify(j.data ?? j).slice(0, 260)].filter(Boolean).join("\n     ");
  }
  console.log(`${ok ? "ok  " : "FAIL"} ${r.status} ${String(Date.now() - t).padStart(5)}ms ${String(buf.length).padStart(8)}B ${p}\n     ${note}`);
}
console.log(bad ? `${bad} failed` : `all ${checks.length} ok`);
process.exitCode = bad ? 1 : 0;
