import { DATASETS, type DatasetId } from "@/lib/datasets";
import type { Dataset } from "@/lib/types";
import { route } from "@/server/http";
import { cacheSize, healthOf } from "@/server/upstream";

/** Operational counters only: no URLs, keys or log lines. */
export const GET = route(0, async (req: Request) => {
  void req.headers; // request-time only: counters must never be prerendered
  return {
    cacheEntries: cacheSize(),
    providers: (Object.keys(DATASETS) as DatasetId[]).map((id) => {
      const d: Dataset = DATASETS[id];
      return { id, health: healthOf(id), credential: d.envKey ? (process.env[d.envKey] ? "configured" : d.auth === "required-key" ? "missing" : "optional") : "none" };
    }),
  };
});
