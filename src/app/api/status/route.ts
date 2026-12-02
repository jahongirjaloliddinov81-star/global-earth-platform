import { cacheFor, respond } from "@/lib/http";
import { SOURCES } from "@/lib/sources";

/** Sends one small real request to every provider and reports what came back. */
export async function GET(request: Request) {
  void request.url; // Request-time route.
  return respond(async () => {
    const checks = await Promise.all(
      Object.values(SOURCES).map(async ({ id, probe }) => {
        const started = performance.now();
        let status = 0;
        try {
          const res = await fetch(probe, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
          status = res.status;
          await res.body?.cancel();
        } catch {
          // No answer: status stays 0.
        }
        return { id, ok: status >= 200 && status < 300, status, ms: Math.round(performance.now() - started) };
      }),
    );
    return Response.json({ checkedAt: new Date().toISOString(), checks }, { headers: cacheFor(120) });
  });
}
