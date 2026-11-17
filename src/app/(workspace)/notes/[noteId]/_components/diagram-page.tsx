"use client";

import dynamic from "next/dynamic";
import { useValue } from "@legendapp/state/react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/error-message";
import { hostExcalidrawFonts } from "@/lib/excalidraw-assets";
import { ItemActionsMenu } from "../../../../_components/item-actions-menu";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { useWorkspace } from "../../../../_components/workspace-provider";

hostExcalidrawFonts();

// Excalidraw draws on a canvas and measures text, so it only runs in the browser.
const DiagramCanvas = dynamic(() => import("./diagram-canvas").then((mod) => mod.DiagramCanvas), {
  ssr: false,
  loading: () => <p role="status" className="p-6 text-sm text-muted-foreground">Opening the canvas…</p>,
});

/**
 * A diagram note: an Excalidraw canvas for technical diagrams, drawn by hand,
 * from Mermaid code, or by an AI agent through the MCP diagram tools. Its
 * elements sync as their own rows, through `@/state/diagram-document`.
 */
export function DiagramPage({ noteId }: { noteId: string }) {
  const { store, updateNote } = useWorkspace();
  const note = useValue(store.notes$[noteId]);
  const trail = useValue(() => store.getTrail(note.folderId));
  const error = useValue(store.errors$[noteId]);
  const syncing = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get() || !!store.editorPending$[noteId].get());
  const online = useValue(store.online$);

  return (
    <>
      <WorkspaceHeader
        trail={trail}
        current={note.title}
        onCurrentChange={(title) => void updateNote(noteId, { title }).catch((cause) => store.errors$[noteId].set(errorMessage(cause)))}
      >
        <span role="status" className="mr-1 text-xs text-muted-foreground">
          {error ? "Sync needs attention" : !online ? "Saved on this device" : syncing ? "Saved locally · syncing…" : "Synced"}
        </span>
        <ItemActionsMenu item={{ kind: "note", note }} align="end" trigger={<Button variant="ghost" size="icon-sm" />} />
      </WorkspaceHeader>
      {error && (
        <p role="alert" className="border-b px-6 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <DiagramCanvas noteId={noteId} />
      </div>
    </>
  );
}
