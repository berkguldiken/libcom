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
        const validateSession = async () => {
            if (status !== "authenticated") return;

            try {
                console.log('SessionManager: Validating session with backend...');
                const settings = await fetchSettings();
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
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-md bg-white rounded-xl shadow-2xl p-8 flex flex-col items-center text-center gap-6 animate-in fade-in zoom-in duration-300">
                <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center">
                    <svg className="w-10 h-10 text-red-600" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                    </svg>
                </div>
                <div>
                    <h2 className="text-2xl font-bold text-gray-900 mb-2">Session Expired</h2>
                    <p className="text-gray-600">Your session has timed out. Please sign in again to continue.</p>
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
