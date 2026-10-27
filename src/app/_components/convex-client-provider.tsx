"use client";

import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";
import { env } from "@/env/client";
import { authClient } from "@/lib/auth-client";
import { waitOutOffline } from "@/lib/wait-out-offline";

const convex = new ConvexReactClient(env.NEXT_PUBLIC_CONVEX_URL);
const convexAuthClient = waitOutOffline(authClient);

export function ConvexClientProvider({
    children,
    initialToken,
}: {
    children: ReactNode;
    initialToken?: string | null;
}) {
    return (
        <ConvexBetterAuthProvider client={convex} authClient={convexAuthClient} initialToken={initialToken}>
            {children}
        </ConvexBetterAuthProvider>
    );
}
