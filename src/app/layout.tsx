import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { FinAntsProvider } from "@/context/FinAntsProvider";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FinAnts — Household Spending & Goals",
  description:
    "Private household finance app for Gino & Xinyan: connected bank accounts, clear monthly spending, and shared financial goals.",
  manifest: "./manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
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
    <html lang="en" className={`${jakarta.variable} dark`}>
      <body className="font-[family-name:var(--font-jakarta),system-ui,sans-serif] bg-[#0b1014] text-slate-100 antialiased">
        <FinAntsProvider>{children}</FinAntsProvider>
      </body>
    </html>
  );
}
