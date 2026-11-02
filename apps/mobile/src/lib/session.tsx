import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import * as auth from "./auth";
import { env } from "./env";

type Status = "loading" | "signedOut" | "signedIn";
type Session = {
  status: Status;
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
  fetchAccessToken: (args: { forceRefreshToken: boolean }) => Promise<string | null>;
};

const SessionContext = createContext<Session | null>(null);
const client = new ConvexReactClient(env.convexUrl, { unsavedChangesWarning: false });

export function useSession() {
  return use(SessionContext)!;
}

function useConvexAuth() {
  const { status, fetchAccessToken } = useSession();
  return useMemo(
    () => ({ isLoading: status === "loading", isAuthenticated: status === "signedIn", fetchAccessToken }),
    [status, fetchAccessToken],
  );
}

/** The stored session (kept in the keychain) and Convex, authenticated with it. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    void auth.loadSession().then((session) => setStatus(session ? "signedIn" : "signedOut"));
  }, []);

  const fetchAccessToken = useCallback(async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
    const token = await auth.convexToken(forceRefreshToken);
    // No token and no stored session: the session ended elsewhere.
    if (!token && !(await auth.loadSession())) setStatus("signedOut");
    return token;
  }, []);

  const session = useMemo<Session>(
    () => ({
      status,
      fetchAccessToken,
      async signIn() {
        const result = await auth.signIn();
        if (!result.ok) return result.error;
        setStatus("signedIn");
        return null;
      },
      async signOut() {
        await auth.signOut();
        client.clearAuth();
        setStatus("signedOut");
      },
    }),
    [status, fetchAccessToken],
  );

  return (
    <SessionContext value={session}>
      <ConvexProviderWithAuth client={client} useAuth={useConvexAuth}>
        {children}
      </ConvexProviderWithAuth>
    </SessionContext>
  );
}
