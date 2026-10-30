"use client";

import { useState } from "react";
import { useQueryStates } from "nuqs";
import { MonitorIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { errorMessage } from "@/lib/error-message";
import { connectDesktopParsers } from "@/lib/search-params/connect-desktop";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { WorkspaceHeader } from "../../../../_components/workspace-header";

/**
 * The desktop app opens this page in the browser with the port it listens on.
 * Approving hands it a one-time token (valid three minutes) over localhost,
 * which it exchanges for its own session.
 */
export function ConnectDesktopPage() {
  const { user } = useWorkspace();
  const [{ port, state }] = useQueryStates(connectDesktopParsers);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = port !== null && port >= 1024 && port <= 65535 && !!state && /^[A-Za-z0-9_-]{16,128}$/.test(state);

  async function connect() {
    if (!valid) return;
    setPending(true);
    setError(null);
    try {
      const result = await authClient.oneTimeToken.generate();
      if (result.error || !result.data) throw new Error(result.error?.message ?? "Couldn’t create a sign-in code");
      const target = new URL(`http://127.0.0.1:${port}/callback`);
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
      <WorkspaceHeader trail={[]} current="Desktop app" />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-10 sm:px-8">
        <div className="note-sheet mx-auto flex max-w-xl flex-col items-start gap-5 text-[15px] leading-relaxed">
          <MonitorIcon className="size-8" />
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Connect the desktop app</h1>
          {valid ? (
            <>
              <p className="text-muted-foreground">
                Notes on this computer is asking to sign in as <span className="font-medium text-foreground">{user.email}</span>. Only continue if you just opened it from the desktop app.
              </p>
              <Button disabled={pending} onClick={() => void connect()}>
                {pending ? "Connecting…" : "Connect this computer"}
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
