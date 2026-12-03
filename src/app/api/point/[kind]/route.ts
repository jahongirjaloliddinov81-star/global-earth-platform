import { route } from "@/server/http";
import { loadMetno, loadPoint } from "@/server/point";

export const GET = route(600, async (req: Request, ctx: RouteContext<"/api/point/[kind]">) => {
  const { kind } = await ctx.params;
  const q = new URL(req.url).searchParams;
  return kind === "metno" ? loadMetno(q) : loadPoint(kind, q);
});
