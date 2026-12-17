import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import Script from "next/script";
import type { ReactNode } from "react";
import { StudioToaster } from "@/components/studio-toaster";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Prolog | Log Aktivitas & Ritme Kerja",
  description:
    "Ruang kerja pencatatan aktivitas otomatis berbasis metadata dengan deteksi kepadatan kerja dan export Excel (.xlsx) yang dapat disesuaikan.",
  verification: {
    google: "Es2Mf0S7mB166UPa3R-Ebj9i60iC7BQHuqHnTjXbrgU",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{document.documentElement.dataset.theme="dark";localStorage.setItem("prolog-theme","dark");}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <Script id="prolog-theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
      </head>
      <body className="min-h-full bg-background text-foreground flex flex-col">
        {children}
        <StudioToaster />
      </body>
    </html>
  );
}
