"use client";

import { useState } from "react";
import { useQueryStates } from "nuqs";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { errorMessage } from "@/lib/error-message";
import { connectDesktopParsers } from "@/lib/search-params/connect-desktop";
import { signInHref } from "@/lib/search-params/sign-in";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { WorkspaceHeader } from "../../../../_components/workspace-header";

/**
 * The desktop app opens this page in the browser with the port it listens on;
 * the phone app opens it with `app=mobile`. Approving hands either a one-time
 * token (valid three minutes), over localhost or the `notes://` scheme, which
 * it exchanges for its own session.
 */
export function ConnectDesktopPage() {
  const { user } = useWorkspace();
  const [{ port, state, app }] = useQueryStates(connectDesktopParsers);
  const mobile = app === "mobile";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = (mobile || (port !== null && port >= 1024 && port <= 65535)) && !!state && /^[A-Za-z0-9_-]{16,128}$/.test(state);

  async function connect() {
    if (!valid) return;
    setPending(true);
    setError(null);
    try {
      // The app takes this browser's session, so it must still exist: a cached
      // cookie can outlive it (e.g. after the app signed out). Ask the server.
      const live = await authClient.getSession({ query: { disableCookieCache: true } });
      if (!live.data) {
        window.location.replace(signInHref("/sign-in", { next: window.location.pathname + window.location.search }));
        return;
      }
      const result = await authClient.oneTimeToken.generate();
      if (result.error || !result.data) throw new Error(result.error?.message ?? "Couldn’t create a sign-in code");
      const target = new URL(mobile ? "notes://auth" : `http://127.0.0.1:${port}/callback`);
      target.searchParams.set("token", result.data.token);
      target.searchParams.set("state", state);
      window.location.assign(target.toString());
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
    }
  }

  return (
    <>
      <WorkspaceHeader trail={[]} current={mobile ? "Phone app" : "Desktop app"} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-10 sm:px-8">
        <div className="note-sheet mx-auto flex max-w-xl flex-col items-start gap-5 text-[15px] leading-relaxed">
          {mobile ? <SmartphoneIcon className="size-8" /> : <MonitorIcon className="size-8" />}
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Connect the {mobile ? "phone" : "desktop"} app</h1>
          {valid ? (
            <>
              <p className="text-muted-foreground">
                Notes on this {mobile ? "phone" : "computer"} is asking to sign in as <span className="font-medium text-foreground">{user.email}</span>. Only continue if you just opened it from the {mobile ? "phone" : "desktop"} app.
              </p>
              <Button disabled={pending} onClick={() => void connect()}>
                {pending ? "Connecting…" : `Connect this ${mobile ? "phone" : "computer"}`}
              </Button>
            </>
          ) : (
            <p className="text-muted-foreground">Open the Notes desktop app and choose Sign in. It brings you back here to connect.</p>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      </div>
    </>
  );
}
