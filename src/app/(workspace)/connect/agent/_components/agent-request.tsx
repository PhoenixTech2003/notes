"use client";

import { useAction, useQuery } from "convex/react";
import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { errorMessage } from "@/lib/error-message";
import { api } from "../../../../../../convex/_generated/api";

/** Where an app sends the user back to, shown as its host (or scheme, for desktop apps). */
function destination(redirectUri: string) {
  try {
    const url = new URL(redirectUri);
    return url.host || url.protocol.replace(/:$/, "");
  } catch {
    return redirectUri;
  }
}

/** Lets the signed-in user approve or deny an AI agent's request to use their notes. */
export function AgentRequest({ requestId }: { requestId: string }) {
  const request = useQuery(api.mcp.getAuthRequest, { requestId });
  const authorize = useAction(api.mcp.authorize);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [decided, setDecided] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (request === undefined) return <Spinner className="mt-6" />;
  if (request === null)
    return <p className="mt-4 text-muted-foreground">This request has expired. Start again from your agent.</p>;

  const approved = decided ?? (request.status === "pending" ? null : request.status === "approved");
  if (approved !== null)
    return (
      <p role="status" className="mt-4 text-muted-foreground">
        {approved ? "Connected. You can go back to your agent." : "You turned this agent away. You can close this page."}
      </p>
    );

  async function decide(approve: boolean) {
    setPending(true);
    setError(null);
    try {
      const { redirectUrl } = await authorize({ requestId, approve, ...(request?.userCode ? { userCode: request.userCode } : {}) });
      if (redirectUrl) window.location.assign(redirectUrl);
      else {
        setDecided(approve);
        setPending(false);
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
    }
  }

  const device = request.kind === "device";
  return (
    <div className="mt-4 flex flex-col items-start gap-6">
      <p className="text-[15px] leading-relaxed">
        <span className="font-medium">{request.clientName ?? "An AI agent"}</span>{" "}
        <span className="text-muted-foreground">(the name it gives itself, unverified)</span> wants to use your notes as you.
        {request.redirectUri && <> It will send you back to <span className="font-medium">{destination(request.redirectUri)}</span>.</>}
      </p>
      <ul className="flex flex-col gap-3 text-[15px] leading-relaxed">
        {request.scopes.map((scope) => (
          <li key={scope.name} className="flex gap-3">
            <CheckIcon className="mt-1 size-4 shrink-0" />
            {scope.description}
          </li>
        ))}
      </ul>
      {device && (
        <div className="flex flex-col gap-3">
          <p className="font-mono text-2xl tracking-[0.2em]">{request.userCode}</p>
          <Label className="font-normal">
            <Checkbox checked={confirmed} onCheckedChange={setConfirmed} />
            This is the code my agent is showing
          </Label>
        </div>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex gap-3">
        <Button disabled={pending || (device && !confirmed)} onClick={() => void decide(true)}>
          {pending && <Spinner data-icon="inline-start" />}
          Allow
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => void decide(false)}>
          Deny
        </Button>
      </div>
    </div>
  );
}
