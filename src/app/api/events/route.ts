import { route } from "@/server/http";
import { loadEvents } from "@/server/events";

export const GET = route(60, () => loadEvents());
