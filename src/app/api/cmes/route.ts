import { route } from "@/server/http";
import { loadCmes } from "@/server/science";

export const GET = route(3600, () => loadCmes());
