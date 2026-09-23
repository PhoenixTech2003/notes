"use client";

import { useWorkspace } from "@/app/_components/workspace-provider";
import { toast } from "@/components/ui/toast";
import { useWorkspaceRouter } from "@/state/navigation";

/** Creates a note, blank or from a template, and opens it. */
export function useCreateNote() {
  const { createNote } = useWorkspace();
  const router = useWorkspaceRouter();

  return async (folderId: string, options?: { templateKey: string; title: string }) => {
    try {
      router.push(`/notes/${await createNote(folderId, options)}`);
      return true;
    } catch (cause) {
      toast.add({
        type: "error",
        title: "Unable to create note",
        description: cause instanceof Error ? cause.message : "Please retry.",
      });
      return false;
    }
  };
}
