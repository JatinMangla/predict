import type { Metadata, Viewport } from "next";
import { Mukta, Rozha_One } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";
import { SwRegister } from "@/components/SwRegister";

// Both families are drawn for Latin and Devanagari together, so English and
// Hindi share one voice. Self-hosted at build time: works offline, no CSP hole.
const body = Mukta({
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap",
  preload: false,
});
const title = Rozha_One({
  subsets: ["latin", "devanagari"],
  weight: "400",
  variable: "--font-title",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Kundli Predict",
  description:
    "Offline-first Vedic astrology: kundli, dashas, yogas, predictions, transits and numerology.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon.svg", apple: "/icons/icon.svg" },
  appleWebApp: { capable: true, title: "Kundli Predict", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a1719" },
    { media: "(prefers-color-scheme: light)", color: "#eef4f3" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Runs before first paint so neither the theme nor the language flashes.
const BOOT = `try{var d=document.documentElement,t=localStorage.getItem("theme");
d.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";
if(localStorage.getItem("lang")==="hi")d.lang="hi"}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${body.variable} ${title.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body className="min-h-screen">
        <I18nProvider>{children}</I18nProvider>
        <SwRegister />
      </body>
    </html>
  );
}
