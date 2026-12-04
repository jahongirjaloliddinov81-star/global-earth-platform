"use client";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { languageVersion } from "@/i18n/text";
import type { SectionId } from "@/lib/sections";

const science = (name: "Atmosphere" | "Oceans" | "Geology" | "Hydrology" | "Cryosphere" | "Climate" | "Space" | "Disasters") => dynamic(() => import("./Science").then((m) => m[name]));
const tools = (name: "Satellite" | "TimeMachine" | "DataCenter" | "Settings") => dynamic(() => import("./Tools").then((m) => m[name]));

const PANELS: Record<SectionId, React.ComponentType> = {
  explore: dynamic(() => import("./Explore")), weather: dynamic(() => import("./Weather")),
  atmosphere: science("Atmosphere"), oceans: science("Oceans"), geology: science("Geology"), hydrology: science("Hydrology"),
  cryosphere: science("Cryosphere"), climate: science("Climate"), disasters: science("Disasters"), "space-weather": science("Space"),
  satellite: tools("Satellite"), "time-machine": tools("TimeMachine"), "data-center": tools("DataCenter"), settings: tools("Settings"),
};

export function Panel({ id }: { id: SectionId }) {
  useSyncExternalStore(languageVersion.subscribe, languageVersion.get, () => 0);
  const P = PANELS[id];
  return <P />;
}
