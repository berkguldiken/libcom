"use client";

import { useEffect, useState } from "react";
import { useSession, signIn } from "next-auth/react";
import { createPortal } from "react-dom";
import { fetchSettings } from "@/lib/api";

export default function SessionManager() {
    const { data: session, status } = useSession();
    const [showWarning, setShowWarning] = useState(false);

    useEffect(() => {
        // 1. Check if NextAuth has reported a refresh error
        if ((session as any)?.error === "RefreshAccessTokenError") {
            console.log('SessionManager: NextAuth reported refresh error');
            setShowWarning(true);
        }

        // 2. Listen for custom auth:error events (dispatched by api.ts on 401)
        const handleAuthError = () => {
            if (status === "authenticated") {
                console.log('SessionManager: Received auth:error event');
                setShowWarning(true);
            }
        };

        window.addEventListener("auth:error", handleAuthError);

        // 3. Active Validtion: Check if backend recognizes us as authenticated
        // If frontend says "authenticated" but backend returns "anonymous" (id=0), session is broken.
        const validateSession = async () => {
            if (status !== "authenticated") return;

            try {
                console.log('SessionManager: Validating session with backend...');
                const settings = await fetchSettings();
                // ID 0 means anonymous/default settings
                if (settings.id === 0) {
                    console.warn('SessionManager: Backend returned anonymous settings (id=0). Session invalid.');
                    setShowWarning(true);
                } else {
                    console.log('SessionManager: Session valid (User ID: ' + settings.id + ')');
                }
            } catch (e) {
                // Network error or 401 (handled by auth:error)
            }
        };

        let pollInterval: NodeJS.Timeout;

        if (status === "authenticated") {
            // Immediate check
            validateSession();

            // Poll every 30 seconds
            pollInterval = setInterval(validateSession, 30000);
        }

        return () => {
            window.removeEventListener("auth:error", handleAuthError);
            if (pollInterval) clearInterval(pollInterval);
        };
    }, [session, status]);

    if (!showWarning) return null;

    if (typeof document === "undefined") return null;

    return createPortal(
        <div className="fixed top-0 left-0 right-0 z-[9999] bg-red-600 text-white p-4 shadow-lg animate-in slide-in-from-top-2">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                    </svg>
                    <div className="flex flex-col">
                        <p className="font-medium">Session Expired</p>
                        <p className="text-sm text-red-100">Please sign in again to continue.</p>
                    </div>
                </div>
                <button
                    onClick={() => signIn()}
                    className="whitespace-nowrap rounded-md bg-white px-4 py-2 text-sm font-semibold text-red-600 shadow-sm hover:bg-red-50 text-red-600"
                >
                    Sign In Again
                </button>
            </div>
        </div>,
        document.body
    );
}
