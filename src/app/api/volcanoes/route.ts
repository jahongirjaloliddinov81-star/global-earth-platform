import { route } from "@/server/http";
import { loadVolcanoes } from "@/server/events";

export const GET = route(900, () => loadVolcanoes());
