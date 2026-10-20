"use client";

import { useQueryStates } from "nuqs";
import { connectAgentParsers } from "@/lib/search-params/connect-agent";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { AgentConnections } from "./agent-connections";
import { AgentRequest } from "./agent-request";

/**
 * Where AI agents send the user to approve them (`?request=`), and otherwise
 * where they connect and disconnect agents. See `convex/mcp.ts`.
 */
export function ConnectAgentPage() {
  const [{ request }, setParams] = useQueryStates(connectAgentParsers);

  return (
    <>
      <WorkspaceHeader trail={[]} current="AI agents" />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-10 sm:px-8">
        <div className="note-sheet mx-auto max-w-xl">
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            {request ? "Connect an AI agent" : "AI agents"}
          </h1>
          {request ? (
            <AgentRequest key={request} requestId={request} />
          ) : (
            <AgentConnections onRequest={(requestId) => void setParams({ request: requestId }, { history: "push" })} />
          )}
        </div>
      </div>
    </>
  );
}
