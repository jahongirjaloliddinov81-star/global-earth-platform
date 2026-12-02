import { loadEonet, loadGdacs } from "@/lib/events";
import { BadRequest, cacheFor, respond } from "@/lib/http";

/** One provider per request, so a slow or failing one never holds back the other. */
export async function GET(request: Request) {
  return respond(async () => {
    const source = new URL(request.url).searchParams.get("source");
    if (source !== "gdacs" && source !== "eonet") throw new BadRequest("source must be gdacs or eonet");
    const events = await (source === "gdacs" ? loadGdacs() : loadEonet());
    return Response.json({ events, retrievedAt: new Date().toISOString() }, { headers: cacheFor(600, 86_400) });
  });
}
