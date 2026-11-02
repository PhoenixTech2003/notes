import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import * as auth from "./auth";
import { forgetNoteDocuments } from "./note-documents";
import { env } from "./env";
import { forgetWorkspace } from "./workspace";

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
  // Bumped to make Convex ask for a token again, e.g. once the phone is back online.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void auth.loadSession().then((session) => setStatus(session ? "signedIn" : "signedOut"));
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setAttempt((value) => value + 1);
    });
    return () => subscription.remove();
  }, []);

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      const token = await auth.convexToken(forceRefreshToken);
      if (token) return token;
      // No stored session: it ended elsewhere. Otherwise the phone is offline;
      // it keeps working from its own copy and asks again shortly.
      if (!(await auth.loadSession())) setStatus("signedOut");
      else setTimeout(() => setAttempt((value) => value + 1), 5000);
      return null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new attempt is a new function, so Convex asks again
    [attempt],
  );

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
        await forgetWorkspace();
        forgetNoteDocuments();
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
