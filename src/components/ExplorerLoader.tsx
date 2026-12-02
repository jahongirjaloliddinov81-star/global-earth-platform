"use client";

import dynamic from "next/dynamic";

/** The app reads the address bar, saved settings and WebGL, so it starts in the browser. */
const Explorer = dynamic(() => import("./Explorer"), {
  ssr: false,
  loading: () => (
    <main className="grid h-dvh place-content-center gap-2 text-center">
      <h1 className="text-2xl font-semibold tracking-[0.18em]">ATMOSPHERE</h1>
      <p className="text-muted">Loading the Earth</p>
    </main>
  ),
});

export default function ExplorerLoader() {
  return <Explorer />;
}
