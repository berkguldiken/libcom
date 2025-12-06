import type { Metadata } from "next";
import { SettingsProvider } from "@/contexts/SettingsContext";
import AuthProvider from "@/components/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Libcom",
  description: "Your personal manga library",
  icons: {
    icon: '/logo.png',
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
