import { route } from "@/server/http";
import { loadSpace } from "@/server/science";

export const GET = route(60, () => loadSpace());
