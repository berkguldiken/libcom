import NextAuth from "next-auth";
import GoogleProvider from "next-auth/providers/google";

function getAccessExpiryMillis(accessToken?: string) {
    if (!accessToken) return undefined;
    try {
        const [, payload] = accessToken.split('.');
        const decoded = JSON.parse(Buffer.from(payload, 'base64').toString('utf-8'));
        if (decoded?.exp) {
            return decoded.exp * 1000;
        }
    } catch {
        console.warn("getAccessExpiryMillis: failed to decode access token expiry");
    }
    return undefined;
}

const handler = NextAuth({
    providers: [
        GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            authorization: {
                params: {
                    // Always show the account picker so you can switch users easily
                    prompt: "select_account",
                },
            },
        }),
    ],
    session: {
        strategy: "jwt",
    },
    callbacks: {
        async jwt({ token, user, account }) {
            // On initial sign in, account will be present
            if (account?.provider === "google" && !token.accessToken) {
                try {
                    // Use NEXT_SERVER_API_URL for server-side calls (Docker service name)
                    // Use NEXT_PUBLIC_API_URL as fallback for non-Docker environments
                    const apiUrl = process.env.NEXT_SERVER_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
                    const response = await fetch(`${apiUrl}/dj-rest-auth/google/`, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                        },
                        credentials: 'include',
                        body: JSON.stringify({
                            access_token: account.access_token,
                            id_token: account.id_token,
                        }),
                    });

                    if (response.ok) {
                        const data = await response.json();
                        const newAccessToken = (data.access_token || data.access) as string | undefined;
                        const newRefreshToken = (data.refresh_token || data.refresh) as string | undefined;

                        token.accessToken = newAccessToken;
                        token.refreshToken = newRefreshToken;

                        // Token expires in 60 minutes (3600 seconds)
                        token.accessTokenExpires = getAccessExpiryMillis(newAccessToken) || (Date.now() + 60 * 60 * 1000);
                    } else {
                        console.error("Backend login failed", response.status);
                    }
                } catch {
                    console.error("Backend token exchange failed");
                }
            }

            // Check if token needs refresh (refresh 5 minutes before expiry)
            const shouldRefresh = token.accessTokenExpires && Date.now() > (token.accessTokenExpires as number) - 5 * 60 * 1000;

            if (shouldRefresh && token.refreshToken) {
                try {
                    const apiUrl = process.env.NEXT_SERVER_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
                    const response = await fetch(`${apiUrl}/dj-rest-auth/token/refresh/`, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                        },
                        credentials: 'include',
                        body: JSON.stringify({
                            refresh: token.refreshToken,
                        }),
                    });

                    if (response.ok) {
                        const data = await response.json();
                        // Some backends return `access` while others return `access_token`.
                        // Support both to avoid dropping the refreshed access token and
                        // forcing the user to reauthenticate after expiration.
                        const refreshedAccessToken = (data.access || data.access_token) as string | undefined;
                        token.accessToken = refreshedAccessToken;
                        token.accessTokenExpires = getAccessExpiryMillis(refreshedAccessToken) || (Date.now() + 60 * 60 * 1000);

                        // Some backends rotate refresh tokens on every refresh.
                        // If a new refresh token is returned, persist it so the next
                        // refresh does not fail and unexpectedly sign the user out.
                        const rotatedRefresh = data.refresh_token || data.refresh;
                        if (rotatedRefresh) {
                            token.refreshToken = rotatedRefresh;
                        }
                    } else {
                        console.error("Token refresh failed", response.status);
                        // Token refresh failed, user needs to re-login
                        token.error = "RefreshAccessTokenError";
                    }
                } catch {
                    console.error("Token refresh request failed");
                    token.error = "RefreshAccessTokenError";
                }
            }

            return token;
        },
        async session({ session, token }) {
            const clientSession = session as typeof session & {
                accessToken?: string;
                accessTokenExpires?: number;
                refreshToken?: string;
                error?: string;
            };
            clientSession.accessToken = token.accessToken as string | undefined;
            clientSession.accessTokenExpires = token.accessTokenExpires as number | undefined;
            clientSession.refreshToken = token.refreshToken as string | undefined; // Existing client refresh flow
            clientSession.error = token.error as string | undefined;
            return clientSession;
        },
    },
});

export { handler as GET, handler as POST };
