import { route } from "@/server/http";
import { loadFires } from "@/server/events";

export const GET = route(900, () => loadFires());
