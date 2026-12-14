import type { Metadata } from "next";
import {
  Geist,
  Geist_Mono,
  IBM_Plex_Sans,
  IBM_Plex_Sans_Condensed,
  Inter,
  Rubik,
} from "next/font/google";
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

const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-ibm-plex-sans",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
});

const ibmPlexSansCondensed = IBM_Plex_Sans_Condensed({
  variable: "--font-ibm-plex-sans-condensed",
  weight: ["500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
});

const rubik = Rubik({
  variable: "--font-rubik",
  weight: ["700", "800"],
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Prolog | Log Aktivitas & Ritme Kerja",
  description:
    "Ruang kerja pencatatan aktivitas otomatis berbasis metadata dengan deteksi kepadatan kerja dan export Excel (.xlsx) yang dapat disesuaikan.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("prolog-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${inter.variable} ${geistSans.variable} ${geistMono.variable} ${ibmPlexSans.variable} ${ibmPlexSansCondensed.variable} ${rubik.variable} h-full antialiased`}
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
