import type { Metadata, Viewport } from "next";
import { SettingsProvider } from "@/contexts/SettingsContext";
import AuthProvider from "@/components/AuthProvider";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: '#4da8ff',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: "Libcom",
  description: "Your personal manga library",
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
      { url: '/logo_32.png', sizes: '32x32', type: 'image/png' },
      { url: '/logo_192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [
      { url: '/logo_192.png', sizes: '192x192', type: 'image/png' },
    ],
  },
};

import { LockdownProvider } from "@/contexts/LockdownContext";
import SessionManager from "@/components/SessionManager";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AuthProvider>
          <SettingsProvider>
            <LockdownProvider>
              <SessionManager />
              {children}
            </LockdownProvider>
          </SettingsProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
