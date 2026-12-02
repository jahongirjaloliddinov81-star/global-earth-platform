import { isField } from "@/lib/fields";
import { loadField } from "@/lib/gfs";
import { BadRequest, cacheFor, respond } from "@/lib/http";

/** One global GFS field as little-endian Int16, 360 x 181, row 0 at 90N, column 0 at 0E. See FIELDS for scaling. */
export async function GET(request: Request) {
  return respond(async () => {
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    if (!isField(id)) throw new BadRequest("Unknown field id");
    const grid = await loadField(params.get("run") ?? "", Number(params.get("hour") ?? NaN), id);
    return new Response(grid.buffer as ArrayBuffer, {
      // A published run never changes.
      headers: { ...cacheFor(86_400 * 2), "Content-Type": "application/octet-stream" },
    });
  });
}
