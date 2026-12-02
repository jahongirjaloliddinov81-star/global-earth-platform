import { cacheFor, respond } from "@/lib/http";
import { loadSpaceWeather } from "@/lib/space";

export async function GET(request: Request) {
  void request.url; // Request-time route.
  return respond(async () =>
    Response.json({ ...(await loadSpaceWeather()), retrievedAt: new Date().toISOString() }, { headers: cacheFor(120) }),
  );
}
