'use client';

import { SessionProvider } from 'next-auth/react';
import { ReactNode } from 'react';

// Proactively refetch the session so NextAuth runs the JWT refresh callback even when the user is idle.
// Set to 2 minutes to ensure tokens are refreshed before 10 min expiry
const sessionOptions = {
    refetchInterval: 2 * 60, // 2 minutes in seconds
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
};

export default function AuthProvider({ children }: { children: ReactNode }) {
    return <SessionProvider {...sessionOptions}>{children}</SessionProvider>;
}
