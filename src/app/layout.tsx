import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { preconnect, preload } from "react-dom";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { FIRST_FILES } from "@/map/engine";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext", "cyrillic"], preload: false }); // on slow lines the app code must come before the font

export const metadata: Metadata = {
  title: { default: "ATMOSPHERE, a living digital planet", template: "%s | ATMOSPHERE" },
  description: "Explore the Earth with real weather, ocean, seismic, climate, satellite and space weather data, each with its source and age.",
};
export const viewport: Viewport = { themeColor: "#050914", colorScheme: "dark" };

/** The map talks to these hosts first; opening the connections early saves a round trip each on slow lines. */
const HOSTS = ["https://gibs.earthdata.nasa.gov", "https://tiles.openfreemap.org", "https://ibasemaps-api.arcgis.com"];

export default function RootLayout({ children }: LayoutProps<"/">) {
  for (const f of FIRST_FILES) preload(f, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "high" });
  for (const h of HOSTS) preconnect(h, { crossOrigin: "anonymous" });
  return (
    <html lang="en" className={`${geist.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
