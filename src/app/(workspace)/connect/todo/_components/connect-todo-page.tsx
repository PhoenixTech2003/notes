"use client";

import { useAction, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useQueryStates } from "nuqs";
import { CheckIcon, LinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useConnectTodo } from "@/hooks/use-connect-todo";
import { errorMessage } from "@/lib/error-message";
import { connectTodoParsers } from "@/lib/search-params/connect-todo";
import { WorkspaceLink as Link } from "@/state/navigation";
import { api } from "../../../../../../convex/_generated/api";
import { WorkspaceHeader } from "../../../../_components/workspace-header";

/**
 * Where To-do sends the browser after the user approves the connection.
 * Without a code it shows whether the two apps are connected.
 */
export function ConnectTodoPage() {
  const [{ code, state }, setParams] = useQueryStates(connectTodoParsers);
  const finish = useAction(api["connect-todo"].actions.finishTodoConnect);
  const connection = useQuery(api.global.queries.todoConnection);
  const { connect, connecting } = useConnectTodo();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!code || !state || started.current) return;
    started.current = true;
    finish({ code, state })
      .then(() => setParams({ code: null, state: null }))
      .catch((cause: unknown) => setError(errorMessage(cause)));
  }, [code, state, finish, setParams]);

  const working = !!code && !error;

  return (
    <>
      <WorkspaceHeader trail={[]} current="To-do" />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-10 sm:px-8">
        <div className="note-sheet mx-auto max-w-xl">
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            {working ? "Connecting To-do" : connection ? "Connected to To-do" : "Connect To-do"}
          </h1>

          {working ? (
            <p role="status" className="mt-4 flex items-center gap-2 text-muted-foreground">
              <Spinner /> Finishing the connection…
            </p>
          ) : error ? (
            <div className="mt-4 flex flex-col items-start gap-4">
              <p role="alert" className="text-destructive">{error}</p>
              <Button disabled={connecting} onClick={() => void connect()}>
                <LinkIcon data-icon="inline-start" />
                Connect again
              </Button>
            </div>
          ) : connection === undefined ? null : (
            <div className="mt-4 flex flex-col items-start gap-6">
              <ul className="flex flex-col gap-3 text-[15px] leading-relaxed">
                {[
                  "Each brainstorming note picks a To-do list and sends its tasks there.",
                  "When you finish a task in To-do, it ticks off in its note.",
                  "Every evening, To-do drafts tomorrow’s 3-3-3 plan from your notes and todos for you to accept, change or discard.",
                ].map((line) => (
                  <li key={line} className="flex gap-3">
                    <CheckIcon className={connection ? "mt-1 size-4 shrink-0 text-foreground" : "mt-1 size-4 shrink-0 text-muted-foreground/50"} />
                    {line}
                  </li>
                ))}
              </ul>
              {connection ? (
                <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
                  Back to your notes
                </Button>
              ) : (
                <Button disabled={connecting} onClick={() => void connect()}>
                  <LinkIcon data-icon="inline-start" />
                  {connecting ? "Opening To-do…" : "Connect To-do"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
