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
    } catch (err) {
        console.warn("getAccessExpiryMillis: failed to decode access token exp", err);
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
            console.log("🔍 JWT callback called - account present?", !!account, "user present?", !!user, "token has accessToken?", !!token.accessToken);

            if (account) {
                console.log("📋 Account provider:", account.provider);
                console.log("📋 Account has access_token?", !!account.access_token);
                console.log("📋 Account has id_token?", !!account.id_token);
            }

            // On initial sign in, account will be present
            if (account?.provider === "google" && !token.accessToken) {
                try {
                    console.log("🔐 Initial sign-in, exchanging Google token for backend JWT...");
                    // Use NEXT_SERVER_API_URL for server-side calls (Docker service name)
                    // Use NEXT_PUBLIC_API_URL as fallback for non-Docker environments
                    const apiUrl = process.env.NEXT_SERVER_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
                    console.log("🔗 Using API URL:", apiUrl);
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
                        console.log("✅ Backend response received");
                        console.log("📋 Response keys:", Object.keys(data));
                        console.log("📋 Full response:", JSON.stringify(data, null, 2));
                        console.log("🔑 access_token:", data.access_token);
                        console.log("🔑 access:", data.access);
                        console.log("🔑 refresh_token:", data.refresh_token);
                        console.log("🔑 refresh:", data.refresh);

                        const newAccessToken = (data.access_token || data.access) as string | undefined;
                        const newRefreshToken = (data.refresh_token || data.refresh) as string | undefined;

                        token.accessToken = newAccessToken;
                        token.refreshToken = newRefreshToken;

                        console.log("💾 Stored accessToken:", token.accessToken ? "YES" : "NO");
                        console.log("💾 Stored refreshToken:", token.refreshToken ? "YES" : "NO");

                        // Token expires in 60 minutes (3600 seconds)
                        token.accessTokenExpires = getAccessExpiryMillis(newAccessToken) || (Date.now() + 60 * 60 * 1000);
                        console.log("✅ Token stored, expires at:", new Date(token.accessTokenExpires as number).toISOString());
                    } else {
                        const errorText = await response.text();
                        console.error("❌ Backend login failed:", response.status, errorText);
                    }
                } catch (error) {
                    console.error("❌ Token exchange error:", error);
                }
            }

            // Check if token needs refresh (refresh 5 minutes before expiry)
            const shouldRefresh = token.accessTokenExpires && Date.now() > (token.accessTokenExpires as number) - 5 * 60 * 1000;

            if (shouldRefresh && token.refreshToken) {
                try {
                    console.log("🔄 Refreshing access token...");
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
                        console.log("✅ Token refreshed successfully");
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
                            console.log("🔁 Stored rotated refresh token");
                        }
                    } else {
                        console.error("❌ Token refresh failed:", response.status);
                        // Token refresh failed, user needs to re-login
                        token.error = "RefreshAccessTokenError";
                    }
                } catch (error) {
                    console.error("❌ Token refresh error:", error);
                    token.error = "RefreshAccessTokenError";
                }
            }

            console.log("🔍 Returning token with accessToken?", !!token.accessToken);
            return token;
        },
        async session({ session, token }) {
            console.log("📦 Building session - token has accessToken?", !!token.accessToken);
            (session as any).accessToken = token.accessToken;
            (session as any).accessTokenExpires = token.accessTokenExpires;
            (session as any).refreshToken = token.refreshToken; // Expose for frontend token refresh
            (session as any).error = token.error;
            return session;
        },
    },
});

export { handler as GET, handler as POST };
