import type { Metadata } from "next";
import { Roboto_Flex } from "next/font/google";
import Script from "next/script";
import { Toaster } from "sonner";
import "./globals.css";

const robotoFlex = Roboto_Flex({
  variable: "--font-roboto-flex",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Prolog | Internship Log & Digital Wellbeing",
  description:
    "Logbook magang otomatis berbasis metadata untuk mahasiswa, lengkap dengan sinyal kepadatan kerja dan export ke Google Docs serta Sheets.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("prolog-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${robotoFlex.variable} h-full antialiased`}
    >
      <head>
        <Script id="prolog-theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
      </head>
      <body className="min-h-full bg-background text-foreground flex flex-col">
        {children}
        <Toaster position="bottom-right" richColors={false} />
      </body>
    </html>
  );
}
