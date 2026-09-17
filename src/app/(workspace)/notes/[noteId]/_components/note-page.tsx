"use client";
import { useEffect } from "react";
import { useValue } from "@legendapp/state/react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isAutosaveEnabled, setAutosaveEnabled, useAutosave } from "@/hooks/use-autosave";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { ItemNotFound } from "../../../../_components/item-not-found";
import { NoteEditor } from "./note-editor";

export function NotePage({ noteId }: { noteId: string }) {
  const { store, updateNote, keepLocalNote } = useWorkspace();
  const autosave = useAutosave();
  const note = useValue(store.notes$[noteId]);
  const draft = useValue(store.drafts$[noteId]);
  const trail = useValue(() => note ? store.getTrail(note.folderId) : []);
  const error = useValue(store.errors$[noteId]);
  const conflicted = useValue(() => store.conflicts$[noteId].get() !== undefined);
  const pending = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get());
  const online = useValue(store.online$);
  const loaded = useValue(store.noteSync$.isLoaded);
  const title = draft?.title ?? note?.title ?? "";
  const content = draft?.content ?? note?.content ?? "";
  useEffect(() => {
    if (autosave && draft) {
      // A manual draft is based on the revision at which editing started.
      if (note && draft.revision !== note.revision) {
        store.errors$[noteId].set("This note changed while your draft was open. Your draft is kept on this device.");
        return;
      }
      void updateNote(noteId, { title: draft.title, content: draft.content }).then(() => store.drafts$[noteId].delete(), cause => store.errors$[noteId].set(String(cause)));
    }
  }, [autosave, draft, note, noteId, store, updateNote]);
  if (!note || note.deleted || !trail.length) return loaded ? <ItemNotFound kind="note" /> : <p className="p-6" role="status">{online ? "Downloading note…" : "This note is not available on this device yet."}</p>;
  function changed(changes: { title?: string; content?: string }) {
    if (isAutosaveEnabled()) {
      void updateNote(noteId, changes).catch(cause => store.errors$[noteId].set(String(cause)));
    } else {
      store.drafts$[noteId].set({ id: noteId, title, content, revision: draft?.revision ?? note.revision, ...changes });
    }
  }
  async function save() {
    if (!draft) { store.retry(); return; }
    if (draft.revision !== note.revision) {
      store.errors$[noteId].set("This note changed while your draft was open. Copy your draft before resolving the conflict.");
      return;
    }
    await updateNote(noteId, { title: draft.title, content: draft.content });
    store.drafts$[noteId].delete();
  }
  return <>
    <WorkspaceHeader trail={trail} current={title || "Untitled"}>
      <Label className="mr-3 gap-2 text-xs" htmlFor="note-autosave">Autosave<Switch id="note-autosave" size="sm" checked={autosave} onCheckedChange={setAutosaveEnabled} /></Label>
      <span role="status" className="text-xs text-muted-foreground">{error ? "Sync needs attention" : draft ? "Draft saved on this device" : !online ? "Saved on this device" : pending ? "Saved locally · syncing…" : "Synced"}</span>
      <Button variant="ghost" size="sm" onClick={() => void save().catch(cause => store.errors$[noteId].set(String(cause)))}>Save</Button>
    </WorkspaceHeader>
    {error && <div role="alert" className="flex items-center gap-3 px-6 py-2 text-sm text-destructive">
      <p>{error}</p>
      {conflicted && <Button variant="outline" size="sm" onClick={() => keepLocalNote(noteId)}>Keep my version</Button>}
    </div>}
    <NoteEditor remoteNoteId={note.remoteId} title={title} content={content} onTitleChange={title => changed({ title })} onContentChange={content => changed({ content })} />
  </>;
}
