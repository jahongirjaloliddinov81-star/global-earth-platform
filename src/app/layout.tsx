import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext", "cyrillic"] });

export const metadata: Metadata = {
  title: { default: "ATMOSPHERE, a living digital planet", template: "%s | ATMOSPHERE" },
  description: "Explore the Earth with real weather, ocean, seismic, climate, satellite and space weather data, each with its source and age.",
};
export const viewport: Viewport = { themeColor: "#050914", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
