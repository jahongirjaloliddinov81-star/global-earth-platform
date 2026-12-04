import { route } from "@/server/http";
import { nominatim } from "@/server/nominatim";
import { search } from "@/server/place";

export const GET = route(300, async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "en";
  if (q.get("deep")) return { data: await nominatim(q.get("q") ?? "", ["uz", "ru"].includes(lang) ? lang : "en", q.get("box")) };
  return { data: await search(q.get("q") ?? "", ["uz", "ru"].includes(lang) ? lang : "en") };
});
