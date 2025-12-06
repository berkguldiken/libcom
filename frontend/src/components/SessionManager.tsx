"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession, signIn } from "next-auth/react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { fetchSettings } from "@/lib/api";

export default function SessionManager() {
    const { data: session, status } = useSession();
    const [showWarning, setShowWarning] = useState(false);
    const pathname = usePathname();

    // Validate session function wrapped in useCallback
    const validateSession = useCallback(async () => {
        // If warning is already shown, no need to check
        if (showWarning) return;

        // Only validate if we think we are authenticated
        if (status !== "authenticated") return;

        try {
            // console.log('SessionManager: Validating session with backend...', pathname);
            const settings = await fetchSettings();
            if (settings.id === 0) {
                console.warn('SessionManager: Backend returned anonymous settings (id=0). Session invalid.');
                setShowWarning(true);
            } else {
                // console.log('SessionManager: Session valid');
            }
        } catch (e) {
            // Network error or 401 (handled by auth:error)
        }
    }, [status, showWarning, pathname]); // Added pathname to deps so it's fresh? No, it's just callback.

    // Effect 1: Event Listeners & Polling
    useEffect(() => {
        if ((session as any)?.error === "RefreshAccessTokenError") {
            setShowWarning(true);
        }

        const handleAuthError = () => {
            if (status === "authenticated") {
                console.log('SessionManager: Received auth:error event');
                setShowWarning(true);
            }
        };

        window.addEventListener("auth:error", handleAuthError);

        let pollInterval: NodeJS.Timeout;
        if (status === "authenticated") {
            pollInterval = setInterval(validateSession, 10000); // Poll every 10s (more aggressive)
        }

        return () => {
            window.removeEventListener("auth:error", handleAuthError);
            if (pollInterval) clearInterval(pollInterval);
        };
    }, [session, status, validateSession]);

    // Effect 2: Validate on Navigation (Pathname change)
    useEffect(() => {
        validateSession();
    }, [pathname, validateSession]);

    if (!showWarning) return null;

    if (typeof document === "undefined") return null;

    return createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-md bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl p-8 flex flex-col items-center text-center gap-6 animate-in fade-in zoom-in duration-300">
                <div className="w-20 h-20 bg-red-900/30 rounded-full flex items-center justify-center border border-red-500/50">
                    <svg className="w-10 h-10 text-red-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                    </svg>
                </div>
                <div>
                    <h2 className="text-2xl font-bold text-white mb-2">Session Expired</h2>
                    <p className="text-zinc-400">Your session has timed out. Please sign in again to continue.</p>
                </div>

                <button
                    onClick={() => signIn()}
                    className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-6 rounded-lg transition-all transform hover:scale-[1.02] active:scale-[0.98] shadow-md"
                >
                    Sign In Again
                </button>
            </div>
        </div>,
        document.body
    );
}
