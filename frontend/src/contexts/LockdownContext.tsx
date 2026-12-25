"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';
import LockdownScreen from '@/components/LockdownScreen';

interface LockdownContextType {
    isLocked: boolean;
    unlock: (password: string) => Promise<boolean>;
    lockdownToken: string | null;
}

const LockdownContext = createContext<LockdownContextType | undefined>(undefined);

// Export token getter for use in api.ts
export function getLockdownToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('lockdown_token');
}

export function LockdownProvider({ children }: { children: React.ReactNode }) {
    const [isLocked, setIsLocked] = useState(true);
    const [isLoading, setIsLoading] = useState(true);
    const [lockdownToken, setLockdownToken] = useState<string | null>(null);

    useEffect(() => {
        const checkSession = async () => {
            // The design preview is local mock data and does not access protected APIs.
            if (window.location.pathname === '/mockup/home') {
                setIsLocked(false);
                setIsLoading(false);
                return;
            }

            // Check if we have a stored token
            const storedToken = localStorage.getItem('lockdown_token');

            if (storedToken) {
                try {
                    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
                    // Verify the token is still valid by making a test request
                    const res = await fetch(`${apiUrl}/settings`, {
                        headers: {
                            'X-Lockdown-Token': storedToken
                        }
                    });

                    if (res.ok) {
                        // Token is valid
                        setLockdownToken(storedToken);
                        setIsLocked(false);
                    } else if (res.status === 403) {
                        // Token is invalid or expired
                        localStorage.removeItem('lockdown_token');
                        setIsLocked(true);
                    }
                } catch (error) {
                    // Network error - trust the stored token
                    setLockdownToken(storedToken);
                    setIsLocked(false);
                }
            }

            setIsLoading(false);
        };

        checkSession();
    }, []);

    const unlock = async (password: string) => {
        try {
            const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
            const res = await fetch(`${apiUrl}/lockdown/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password }),
            });

            const data = await res.json();

            if (data.success && data.token) {
                // Store the token in localStorage
                localStorage.setItem('lockdown_token', data.token);
                setLockdownToken(data.token);
                setIsLocked(false);
                return true;
            }
            return false;
        } catch (error) {
            console.error('Lockdown verification failed:', error);
            return false;
        }
    };

    if (isLoading) {
        return null; // Or a loading spinner
    }

    if (isLocked) {
        return <LockdownScreen onUnlock={unlock} />;
    }

    return (
        <LockdownContext.Provider value={{ isLocked, unlock, lockdownToken }}>
            {children}
        </LockdownContext.Provider>
    );
}

export function useLockdown() {
    const context = useContext(LockdownContext);
    if (context === undefined) {
        throw new Error('useLockdown must be used within a LockdownProvider');
    }
    return context;
}

