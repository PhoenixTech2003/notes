"use client";

import { useAction, useQuery } from "convex/react";
import { useState } from "react";
import { useQueryStates } from "nuqs";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/error-message";
import { connectMoneyParsers } from "@/lib/search-params/connect-money";
import { WorkspaceLink as Link } from "@/state/navigation";
import { api } from "../../../../../../convex/_generated/api";
import { WorkspaceHeader } from "../../../../_components/workspace-header";

const ALLOWS = [
  "Add notes to a Money folder, such as a review of each month's spending.",
  "Nothing else: Money can't read or change your other notes.",
];

/** Where Money sends the user to approve connecting the two apps. */
export function ConnectMoneyPage() {
  const [{ state }] = useQueryStates(connectMoneyParsers);
  const approve = useAction(api.connect_money.actions.approveMoneyConnect);
  const disconnect = useAction(api.connect_money.actions.disconnectMoney);
  const connection = useQuery(api.global.money_link.connection);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    if (!state) return;
    setApproving(true);
    setError(null);
    try {
      window.location.assign(await approve({ state }));
    } catch (cause) {
      setApproving(false);
      setError(errorMessage(cause));
    }
  }

  return (
    <>
      <WorkspaceHeader trail={[]} current="Money" />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-10 sm:px-8">
        <div className="note-sheet mx-auto max-w-xl">
          <h1 className="font-serif text-3xl font-semibold tracking-tight">{connection && !state ? "Connected to Money" : "Connect Money"}</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            {state
              ? connection
                ? "Money is already connected. Connecting again replaces that connection."
                : "Money is asking to work with your notes."
              : connection
                ? "Money can add notes to its folder."
                : "Start from the Money app: open Settings there and choose Connect Notes."}
          </p>
          {state ? (
            <div className="mt-6 flex flex-col items-start gap-6">
              <ul className="flex flex-col gap-3 text-[15px] leading-relaxed">
                {ALLOWS.map((line) => (
                  <li key={line} className="flex gap-3">
                    <CheckIcon className="mt-1 size-4 shrink-0" />
                    {line}
                  </li>
                ))}
              </ul>
              {error && <p role="alert" className="text-destructive">{error}</p>}
              <div className="flex gap-3">
                <Button disabled={approving} onClick={() => void connect()}>
                  {approving ? "Connecting…" : "Connect Money"}
                </Button>
                <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
                  Not now
                </Button>
              </div>
            </div>
          ) : connection ? (
            <Button variant="outline" className="mt-6" onClick={() => void disconnect()}>
              Disconnect Money
            </Button>
          ) : null}
        </div>
      </div>
    </>
  );
}
