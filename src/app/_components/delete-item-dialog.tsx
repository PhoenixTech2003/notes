"use client";

import { useWorkspaceRouter as useRouter } from "@/state/navigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useState } from "react";
import { useWorkspace, type WorkspaceItem } from "./workspace-provider";

export function DeleteItemDialog({
  item,
  open,
  onOpenChange,
}: {
  item: WorkspaceItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { deleteFolder, deleteNote } = useWorkspace();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const noun = item.kind;
  const name =
    item.kind === "folder" ? item.folder.name : item.note.title || "Untitled";

  const consequence =
    item.kind === "folder"
      ? `“${name}” and everything in it will be deleted.`
      : `“${name}” will be deleted.`;
  async function handleDelete() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      if (item.kind === "folder") await deleteFolder(item.folder.id);
      else await deleteNote(item.note.id);
      const parentId =
        item.kind === "folder" ? item.folder.parentId : item.note.folderId;
      router.replace(parentId ? `/folders/${parentId}` : "/");
      onOpenChange(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to delete. Please retry.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {noun}?</AlertDialogTitle>
          <AlertDialogDescription>
            {consequence} This can’t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            variant="destructive"
            onClick={(event) => {
              event.preventDefault();
              void handleDelete();
            }}
          >
            {pending && <Spinner data-icon="inline-start" />}
            Delete {noun}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
