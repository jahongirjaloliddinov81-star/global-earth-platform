import { readNumber, route } from "@/server/http";
import { loadVolcanoes, loadVolcanoSummary } from "@/server/events";

export const GET = route(900, async (req: Request) => {
  const q = new URL(req.url).searchParams;
  return q.has("id") ? loadVolcanoSummary(readNumber(q, "id", 1, 999999)) : loadVolcanoes();
});
