"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { fetchSettings } from "@/lib/api";

export default function SessionManager() {
    const { data: session, status } = useSession();

    useEffect(() => {
        // 1. Check if NextAuth has reported a refresh error
        if ((session as any)?.error === "RefreshAccessTokenError") {
            console.log('SessionManager: NextAuth reported refresh error');
        }

        // 2. Listen for custom auth:error events (dispatched by api.ts on 401)
        const handleAuthError = () => {
            if (status === "authenticated") {
                console.log('SessionManager: Received auth:error event');
            }
        };

        window.addEventListener("auth:error", handleAuthError);

        // 3. Active Validation: Check if backend recognizes us as authenticated
        const validateSession = async () => {
            if (status !== "authenticated") return;

            try {
                console.log('SessionManager: Validating session with backend...');
                const settings = await fetchSettings();
                if (settings.id === 0) {
                    console.warn('SessionManager: Backend returned anonymous settings (id=0). Session invalid.');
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

    return null;
}
