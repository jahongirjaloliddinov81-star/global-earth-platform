import { Suspense } from "react";
import { Shell } from "@/ui/Shell";

/** The Earth lives in the layout, so moving between sections never rebuilds it. */
export default function EarthLayout({ children }: { children: React.ReactNode }) {
  return <Suspense><Shell>{children}</Shell></Suspense>;
}
