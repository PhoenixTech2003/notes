"use client";

import { useAction } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { toast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/error-message";

/** Sends the browser to the To-do app to approve connecting this account. */
export function useConnectTodo() {
  const start = useAction(api.global.actions.startTodoConnect);
  const [connecting, setConnecting] = useState(false);

  async function connect() {
    setConnecting(true);
    try {
      window.location.assign(await start());
    } catch (cause) {
      setConnecting(false);
      toast.add({
        type: "error",
        title: "Unable to connect To-do",
        description: errorMessage(cause),
      });
    }
  }

  return { connect, connecting };
}
