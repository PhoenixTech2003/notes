"use client";

import { useState } from "react";
import { useValue } from "@legendapp/state/react";
import { ArrowLeftIcon, ChevronRightIcon, FolderIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  useWorkspace,
  type Folder,
  type WorkspaceItem,
} from "./workspace-provider";

export function MoveItemDialog({
  item,
  open,
  onOpenChange,
}: {
  item: WorkspaceItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { moveFolder, moveNote, store } = useWorkspace();
  const [path, setPath] = useState<Folder[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const destination = path.at(-1);
  const parentId = destination?.id ?? null;
  const folders = useValue(() => Object.values(store.folders$.get()).filter(folder =>
    !folder.deleted && folder.parentId === parentId &&
    (item.kind !== "folder" || !store.getTrail(folder.id).some(f => f.id === item.folder.id))
  ));
  const currentParent =
    item.kind === "folder" ? item.folder.parentId : item.note.folderId;
  const name =
    item.kind === "folder" ? item.folder.name : item.note.title || "Untitled";
  const canMove =
    currentParent !== parentId && (item.kind === "folder" || parentId !== null);

  async function handleMove() {
    if (pending || !canMove) return;
    setPending(true);
    setError(null);
    try {
      if (item.kind === "folder") await moveFolder(item.folder.id, parentId);
      else if (parentId) await moveNote(item.note.id, parentId);
      onOpenChange(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to move. Please retry.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) onOpenChange(value);
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>Move {item.kind}</DialogTitle>
          <DialogDescription className="break-words">
            Choose a destination for “{name}”.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 items-center gap-2">
          {destination && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Go to parent folder"
              disabled={pending}
              onClick={() => {
                setPath(path.slice(0, -1));
                setError(null);
              }}
            >
              <ArrowLeftIcon />
            </Button>
          )}
          <p
            className="min-w-0 break-words text-sm font-medium"
            aria-live="polite"
          >
            {["All folders", ...path.map((folder) => folder.name)].join(" / ")}
          </p>
        </div>
        <div
          className="max-h-64 min-h-24 overflow-y-auto rounded-lg border p-1"
          aria-label="Destination folders"
        >
          {folders.map((folder) => (
            <Button
              key={folder.id}
              variant="ghost"
              className="w-full justify-start"
              disabled={pending}
              onClick={() => {
                setPath([...path, folder]);
                setError(null);
              }}
            >
              <FolderIcon />
              <span className="truncate">{folder.name}</span>
              <ChevronRightIcon className="ml-auto" />
            </Button>
          ))}
          {!folders.length && (
            <p className="p-3 text-sm text-muted-foreground">
              No folders to browse here.
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {currentParent === parentId
            ? "This is the current location."
            : item.kind === "note" && !parentId
              ? "Open a folder to move this note into it."
              : `Destination: ${destination?.name ?? "All folders"}`}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={pending || !canMove}
            onClick={() => void handleMove()}
          >
            {pending && <Spinner />} {pending ? "Moving…" : "Move here"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
