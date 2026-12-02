import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext", "cyrillic"] });

export const metadata: Metadata = {
  title: "ATMOSPHERE, a living digital planet",
  description:
    "Explore weather, wind, oceans, earthquakes, satellite pictures and space weather on one interactive Earth, with the source and time of every value.",
};

export const viewport: Viewport = { themeColor: "#050914" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} antialiased`}>
      <body className="font-sans text-base">{children}</body>
    </html>
  );
}
