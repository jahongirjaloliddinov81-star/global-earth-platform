import { route } from "@/server/http";
import { loadSeaIce } from "@/server/science";

export const GET = route(21600, async (_req: Request, ctx: RouteContext<"/api/seaice/[pole]">) => loadSeaIce((await ctx.params).pole));
