import { loadQuakes } from "@/lib/events";
import { cacheFor, respond } from "@/lib/http";

export async function GET(request: Request) {
  void request.url; // Request-time route.
  return respond(async () => Response.json(await loadQuakes(), { headers: cacheFor(60, 300) }));
}
