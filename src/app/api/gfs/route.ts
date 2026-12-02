import { latestRun } from "@/lib/gfs";
import { cacheFor, respond } from "@/lib/http";

export async function GET(request: Request) {
  void request.url; // Marks the route as request-time: the answer changes with every model run.
  return respond(async () => Response.json(await latestRun(Date.now()), { headers: cacheFor(600) }));
}
