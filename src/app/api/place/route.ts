import { readNumber, route } from "@/server/http";
import { describe } from "@/server/place";

export const GET = route(86400, async (req: Request) => {
  const q = new URL(req.url).searchParams;
  return describe(readNumber(q, "lat", -90, 90), readNumber(q, "lon", -180, 180));
});
