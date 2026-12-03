import { FIELD } from "@/lib/fields";
import { HttpError, route } from "@/server/http";
import { loadField } from "@/server/grids";

export const maxDuration = 120;

export const GET = route(900, async (req: Request, ctx: RouteContext<"/api/field/[id]">) => {
  const { id } = await ctx.params;
  const field = Object.hasOwn(FIELD, id) ? FIELD[id] : undefined;
  if (!field) throw new HttpError(404, "Unknown layer");
  const params = new URL(req.url).searchParams;
  const raw = params.get("time");
  const time = raw ? Date.parse(raw) : Date.now();
  if (!Number.isFinite(time)) throw new HttpError(400, "time must be an ISO date and time");
  const { body, source } = await loadField(field, time, params.get("detail") === "low");
  return new Response(new Uint8Array(body), {
    headers: {
      // Next drops a hand-set content-encoding, so this is served as a gzip file and unpacked by the client.
      "content-type": "application/gzip",
      // A stale or minutes-fresh product must not be pinned in a shared cache.
      ...(source.stale ? { "cache-control": "no-store" } : field.dataset === "aurora" ? { "cache-control": "public, max-age=60, s-maxage=120" }
        // A cold request can take 20 s at the provider. Within these limits an older copy is served at once, with its own
        // time on it, while a new one is fetched: one model step for forecasts, two days for daily ocean data.
        : { "cache-control": `public, max-age=60, s-maxage=900, stale-while-revalidate=${field.dataset === "gfs" || field.dataset === "waves" ? 3 * 3600 : 48 * 3600}` }),
    },
  });
});
