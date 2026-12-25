import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from "next/font/google";
import { SettingsProvider } from "@/contexts/SettingsContext";
import AuthProvider from "@/components/AuthProvider";
import { ThemeBootstrap } from "@/theme/ThemeBootstrap";
import { ThemeProvider } from "@/theme/ThemeProvider";
import MotionProvider from "@/motion/MotionProvider";
import { LockdownProvider } from "@/contexts/LockdownContext";
import SessionManager from "@/components/SessionManager";
import "./globals.css";
import "../styles/themes.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#0b0d14",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Libcom — Your Library of Comics",
  description: "Your personal multi-source manga, manhwa, and manhua library",
  applicationName: "Libcom",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Libcom",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/logo_32.png", sizes: "32x32", type: "image/png" },
      { url: "/logo_192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/logo_192.png", sizes: "192x192", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <ThemeBootstrap />
      </head>
      <body suppressHydrationWarning className="bg-[#0b0d14] text-[#f7f4ec] antialiased">
        <ThemeProvider>
          <MotionProvider>
            <AuthProvider>
              <SettingsProvider>
                <LockdownProvider>
                  <SessionManager />
                  {children}
                </LockdownProvider>
              </SettingsProvider>
            </AuthProvider>
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
