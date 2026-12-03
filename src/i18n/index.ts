"use client";
import { useStore } from "@/lib/store";
import { DICTIONARIES, type Key } from "./dictionaries";

export { LANGUAGES, type Key } from "./dictionaries";

export function useT() {
  const d = DICTIONARIES[useStore((s) => s.prefs.lang)];
  return (k: Key) => d[k];
}
