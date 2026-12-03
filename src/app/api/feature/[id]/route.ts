import { route } from "@/server/http";
import { shapeOf } from "@/server/place";

export const GET = route(86400, async (_req: Request, ctx: RouteContext<"/api/feature/[id]">) => shapeOf((await ctx.params).id));
