import type { Metadata, Viewport } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import ScrollToTop from "@/app/components/ScrollToTop";
import "./globals.css";

export const metadata: Metadata = {
  title: "Baseline",
  description: "Mobile-first co-parenting communication app scaffold",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <ScrollToTop />
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
