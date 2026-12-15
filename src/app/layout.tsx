import type { Metadata, Viewport } from "next";
import "./globals.css";
import { FinAntsProvider } from "@/context/FinAntsProvider";

export const metadata: Metadata = {
  title: "FinAnts — Household Spending & Goals",
  description:
    "Private household finance app for Gino & Xinyan: connected bank accounts, clear monthly spending, and shared financial goals.",
  manifest: "./manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black",
    title: "FinAnts",
  },
  icons: {
    icon: [
      { url: "./icon.svg", type: "image/svg+xml" },
      { url: "./icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "./apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1014",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','Segoe_UI',Roboto,sans-serif] bg-[#0b1014] text-slate-100 antialiased">
        <FinAntsProvider>{children}</FinAntsProvider>
      </body>
    </html>
  );
}
