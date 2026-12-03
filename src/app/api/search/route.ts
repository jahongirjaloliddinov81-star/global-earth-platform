import { route } from "@/server/http";
import { search } from "@/server/place";

export const GET = route(300, async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "en";
  return { data: await search(q.get("q") ?? "", ["en", "ru"].includes(lang) ? lang : "en") };
});
