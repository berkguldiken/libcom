"use client";

import { useEffect, useState } from "react";
import { useSession, signIn } from "next-auth/react";
import { createPortal } from "react-dom";

export default function SessionManager() {
    const { data: session, status } = useSession();
    const [showWarning, setShowWarning] = useState(false);

    useEffect(() => {
        // Check if NextAuth has reported a refresh error
        if ((session as any)?.error === "RefreshAccessTokenError") {
            setShowWarning(true);
        }

        // Listen for custom auth:error events (dispatched by api.ts on 401)
        const handleAuthError = () => {
            // Only show if we thought we were authenticated
            if (status === "authenticated") {
                setShowWarning(true);
            }
        };

        window.addEventListener("auth:error", handleAuthError);

        return () => {
            window.removeEventListener("auth:error", handleAuthError);
        };
    }, [session, status]);

    if (!showWarning) return null;

    // Use portal to ensure it stays on top of everything
    // We need to check if document is available (client-side)
    if (typeof document === "undefined") return null;

    return createPortal(
        <div className="fixed top-0 left-0 right-0 z-[9999] bg-red-600 text-white p-4 shadow-lg animate-in slide-in-from-top-2">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                        className="w-6 h-6"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
                        />
                    </svg>
                    <p className="font-medium">
                        Your session has expired. Please sign in again to continue using all features.
                    </p>
                </div>
                <button
                    onClick={() => signIn()}
                    className="whitespace-nowrap rounded-md bg-white px-4 py-2 text-sm font-semibold text-red-600 shadow-sm hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                    Sign In Again
                </button>
            </div>
        </div>,
        document.body
    );
}
