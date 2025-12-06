"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';
import LockdownScreen from '@/components/LockdownScreen';

interface LockdownContextType {
    isLocked: boolean;
    unlock: (password: string) => Promise<boolean>;
}

const LockdownContext = createContext<LockdownContextType | undefined>(undefined);

export function LockdownProvider({ children }: { children: React.ReactNode }) {
    const [isLocked, setIsLocked] = useState(true);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const checkSession = async () => {
            try {
                const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
                // Use /api/settings as a probe. It requires the lockdown cookie.
                const res = await fetch(`${apiUrl}/settings`, {
                    credentials: 'include' // Send cookies
                });

                if (res.status === 403) {
                    // Access denied by lockdown middleware
                    setIsLocked(true);
                    localStorage.removeItem('site_unlocked');
                } else if (res.ok) {
                    // Access granted
                    setIsLocked(false);
                    localStorage.setItem('site_unlocked', 'true');
                } else {
                    // Other error (e.g. 500), fallback to localStorage
                    const unlocked = localStorage.getItem('site_unlocked');
                    if (unlocked === 'true') {
                        setIsLocked(false);
                    }
                }
            } catch (error) {
                // Network error, fallback to localStorage
                const unlocked = localStorage.getItem('site_unlocked');
                if (unlocked === 'true') {
                    setIsLocked(false);
                }
            } finally {
                setIsLoading(false);
            }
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
                credentials: 'include', // Important for cookies
            });

            const data = await res.json();

            if (data.success) {
                setIsLocked(false);
                localStorage.setItem('site_unlocked', 'true');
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
        <LockdownContext.Provider value={{ isLocked, unlock }}>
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
