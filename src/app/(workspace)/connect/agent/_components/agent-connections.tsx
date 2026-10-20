"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { CopyIcon, KeyRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { env } from "@/env/client";
import { errorMessage } from "@/lib/error-message";
import { api } from "../../../../../../convex/_generated/api";

const MCP_URL = `${env.NEXT_PUBLIC_CONVEX_SITE_URL}/mcp`;

function copy(text: string) {
  void navigator.clipboard.writeText(text).then(() => toast.add({ title: "Copied" }));
}

/**
 * How to connect an agent, the code box for agents that started from a pasted
 * URL, and the agents and API keys already connected.
 */
export function AgentConnections({ onRequest }: { onRequest: (requestId: string) => void }) {
  const connections = useQuery(api.mcp.listConnections);
  const revoke = useMutation(api.mcp.revokeConnection);
  const findRequest = useMutation(api.mcp.findAuthRequest);
  const createApiKey = useAction(api.mcp.createApiKey);
  const [code, setCode] = useState("");
  const [keyName, setKeyName] = useState("");
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const requestId = await findRequest({ userCode: code });
      if (requestId) onRequest(requestId);
      else setError("No agent is waiting with that code. Check it and try again.");
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  async function submitKey(event: FormEvent) {
    event.preventDefault();
    try {
      setApiKey((await createApiKey({ name: keyName.trim() || "API key" })).apiKey);
      setKeyName("");
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to create an API key", description: errorMessage(cause) });
    }
  }

  const command = apiKey && `claude mcp add --transport http notes ${MCP_URL} --header "Authorization: Bearer ${apiKey}"`;

  return (
    <div className="mt-4 flex flex-col gap-10 text-[15px] leading-relaxed">
      <section className="flex flex-col gap-3">
        <p>
          Add this URL as a connector in Claude, ChatGPT or Cursor. Agents can read your notes and brainstorming tasks, and
          send tasks to To-do if you allow it.
        </p>
        <div className="flex gap-2">
          <Input readOnly value={MCP_URL} className="font-mono" aria-label="MCP server URL" />
          <Button variant="outline" size="icon" onClick={() => copy(MCP_URL)}>
            <CopyIcon />
            <span className="sr-only">Copy URL</span>
          </Button>
        </div>
      </section>

      <form onSubmit={(event) => void submitCode(event)} className="flex flex-col gap-3">
        <Label htmlFor="agent-code">Has an agent given you a code?</Label>
        <div className="flex gap-2">
          <Input id="agent-code" value={code} onChange={(event) => setCode(event.target.value)} className="font-mono" autoComplete="off" />
          <Button type="submit" variant="outline" disabled={!code.trim()}>Continue</Button>
        </div>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="font-medium">Connected agents</h2>
        {connections === undefined ? null : connections.length === 0 ? (
          <p className="text-muted-foreground">No agents are connected.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {connections.map((connection) => (
              <li key={connection.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{connection.name}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {connection.kind === "apiKey" ? "API key" : "Agent"} · {connection.scopes.join(", ")}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => void revoke({ id: connection.id })}>
                  Disconnect
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={(event) => void submitKey(event)} className="flex flex-col gap-3">
        <Label htmlFor="api-key-name">API key for command-line agents</Label>
        <div className="flex gap-2">
          <Input id="api-key-name" value={keyName} onChange={(event) => setKeyName(event.target.value)} placeholder="e.g. Claude Code on my laptop" />
          <Button type="submit" variant="outline">
            <KeyRoundIcon data-icon="inline-start" />
            Create
          </Button>
        </div>
        {command && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">Copy it now; it won’t be shown again. For Claude Code:</p>
            <div className="flex gap-2">
              <Input readOnly value={command} className="font-mono" aria-label="Claude Code command" />
              <Button variant="outline" size="icon" onClick={() => copy(command)}>
                <CopyIcon />
                <span className="sr-only">Copy command</span>
              </Button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
