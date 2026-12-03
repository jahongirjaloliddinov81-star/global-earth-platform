import { route } from "@/server/http";
import { loadIndicator } from "@/server/science";

export const GET = route(21600, async (_req: Request, ctx: RouteContext<"/api/indicator/[id]">) => loadIndicator((await ctx.params).id));
