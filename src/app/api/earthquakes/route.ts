import { route } from "@/server/http";
import { loadEarthquakes } from "@/server/events";

export const GET = route(60, (req: Request) => loadEarthquakes(new URL(req.url).searchParams));
