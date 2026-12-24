import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";
import PWAProvider from "@/components/pwa/PWAProvider";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#16243f",
};

export const metadata: Metadata = {
  title: "Prodexa | Manufacturing ERP Suite",
  description: "Intelligent manufacturing execution and operational resource planning",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Prodexa",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 font-sans">
        <PWAProvider>{children}</PWAProvider>
      </body>
    </html>
  );
}
