import { FIELDS, MAX_HOUR, STEP_HOURS, type FieldId } from "./fields.ts";
import { decodeGrib2 } from "./grib2.ts";
import { BadRequest, upstream, UpstreamError } from "./http.ts";

const BUCKET = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";
const RUN_MS = 6 * 3600_000;

/** A run is written as YYYYMMDDHH in UTC, for example 2026120206. */
export const runId = (time: number) => new Date(time).toISOString().replace(/\D/g, "").slice(0, 10);

export function runTime(run: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})(00|06|12|18)$/.exec(run);
  const time = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4]) : NaN;
  if (!m || runId(time) !== run) throw new BadRequest("run must look like 2026120206");
  return time;
}

const fileUrl = (run: string, hour: number) =>
  `${BUCKET}/gfs.${run.slice(0, 8)}/${run.slice(8)}/atmos/gfs.t${run.slice(8)}z.pgrb2.1p00.f${String(hour).padStart(3, "0")}`;

/** Newest run whose last forecast hour we offer is already published, so every step exists. */
export async function latestRun(now: number): Promise<{ run: string; publishedAt: string | null }> {
  const newest = Math.floor(now / RUN_MS) * RUN_MS;
  for (let back = 0; back < 6; back++) {
    const run = runId(newest - back * RUN_MS);
    try {
      const res = await upstream(`${fileUrl(run, MAX_HOUR)}.idx`, { method: "HEAD" }, 8000);
      const modified = res.headers.get("last-modified");
      return { run, publishedAt: modified ? new Date(modified).toISOString() : null };
    } catch (error) {
      // 404 (or 403 without list permission) means the run is not there yet: try the one before it.
      if (!(error instanceof UpstreamError) || (error.status !== 404 && error.status !== 403)) throw error;
    }
  }
  throw new UpstreamError(404, "noaa-gfs-bdp-pds.s3.amazonaws.com");
}

/** Finds the byte range of one field in a GFS .idx listing. */
export function byteRange(index: string, grib: string, hour: number): [number, number | null] {
  const lines = index.trim().split("\n");
  const step = hour === 0 ? "anl" : `${hour} hour fcst`;
  const at = lines.findIndex((line) => {
    const parts = line.split(":");
    return `${parts[3]}:${parts[4]}` === grib && parts[5] === step;
  });
  if (at < 0) throw new Error(`GFS index has no ${grib} at hour ${hour}`);
  const start = Number(lines[at].split(":")[1]);
  return [start, at + 1 < lines.length ? Number(lines[at + 1].split(":")[1]) - 1 : null];
}

export async function loadField(run: string, hour: number, id: FieldId): Promise<Int16Array> {
  runTime(run);
  if (!Number.isInteger(hour) || hour < 0 || hour > MAX_HOUR || hour % STEP_HOURS !== 0) {
    throw new BadRequest(`hour must be a multiple of ${STEP_HOURS} from 0 to ${MAX_HOUR}`);
  }
  const spec = FIELDS[id];
  const url = fileUrl(run, hour);
  const index = await (await upstream(`${url}.idx`)).text();
  const [start, end] = byteRange(index, spec.grib, hour);
  const res = await upstream(url, { headers: { Range: `bytes=${start}-${end ?? ""}` } }, 20_000);
  if (res.status !== 206) throw new Error("GFS server ignored the byte range");
  const field = decodeGrib2(new Uint8Array(await res.arrayBuffer()));
  if (field.nx !== 360 || field.ny !== 181 || field.lat0 !== 90 || field.lon0 !== 0) {
    throw new Error("GFS grid layout has changed");
  }
  return Int16Array.from(field.values, (v) => {
    const packed = Math.round((v * spec.scale + spec.offset) * spec.pack);
    return Math.max(-32768, Math.min(32767, packed));
  });
}
