import { cacheFor, respond } from "@/lib/http";
import { loadAurora } from "@/lib/space";

export async function GET(request: Request) {
  void request.url; // Request-time route.
  return respond(async () => {
    const { grid, observed, valid } = await loadAurora();
    return new Response(grid.buffer as ArrayBuffer, {
      headers: {
        ...cacheFor(300),
        "Content-Type": "application/octet-stream",
        "X-Observed": observed,
        "X-Valid": valid,
      },
    });
  });
}
