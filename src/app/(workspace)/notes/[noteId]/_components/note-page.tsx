"use client";
import { useEffect, useState } from "react";
import { useConvex } from "convex/react";
import { getSchema } from "@tiptap/core";
import { XIcon } from "lucide-react";
import { useValue } from "@legendapp/state/react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isAutosaveEnabled, setAutosaveEnabled, useAutosave } from "@/hooks/use-autosave";
import dynamic from "next/dynamic";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { ItemNotFound } from "../../../../_components/item-not-found";
import { NoteEditorSkeleton } from "./note-skeleton";
import { TemplatePage } from "./template-page";
import { BrainstormPage } from "./brainstorm-page";
import { DiagramPage } from "./diagram-page";
import { useTemplate } from "@/hooks/use-uploaded-templates";
import { editorExtensions } from "./editor-extensions";
import type { NoteDocumentSession } from "@/state/note-document";
import type { Workspace } from "@/state/workspace";

// Automerge ships WASM that only runs in the browser, so the editor (and the
// modules loaded in OpenNote) must stay out of the server prerender bundle.
const NoteEditor = dynamic(
  () => import("./note-editor").then((mod) => mod.NoteEditor),
  { ssr: false, loading: () => <NoteEditorSkeleton /> },
);

const documents = new WeakMap<Workspace, Map<string, Promise<NoteDocumentSession>>>();

export function NotePage({ noteId }: { noteId: string }) {
  const { store } = useWorkspace();
  const note = useValue(store.notes$[noteId]);
  const loaded = useValue(store.noteSync$.isLoaded);
  const trail = useValue(() => note ? store.getTrail(note.folderId) : []);
  const online = useValue(store.online$);
  const { template, loading, missing } = useTemplate(note?.templateKey);
  if (!note || note.deleted || !trail.length) return loaded ? <ItemNotFound kind="note" /> : <p className="p-6" role="status">{online ? "Downloading note…" : "This note is not available on this device yet."}</p>;
  // A template note stores answers as fields, so it never opens the editor.
  if (loading) return <p className="p-6" role="status">{online ? "Loading form…" : "Uploaded forms open when you're online."}</p>;
  if (missing) return <p className="p-6" role="status">The uploaded template this form was made from has been deleted.</p>;
  if (template?.kind === "tasks") return <BrainstormPage key={noteId} noteId={noteId} />;
  if (template?.kind === "diagram") return <DiagramPage key={noteId} noteId={noteId} />;
  if (template) return <TemplatePage key={noteId} noteId={noteId} template={template} />;
  return <OpenNote key={noteId} noteId={noteId} />;
}

function OpenNote({ noteId }: { noteId: string }) {
  const { store } = useWorkspace();
  const client = useConvex();
  const [session, setSession] = useState<NoteDocumentSession>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let cache = documents.get(store);
    if (!cache) { cache = new Map(); documents.set(store, cache); }
    let pending = cache.get(noteId);
    if (!pending) {
      pending = Promise.all([import("@/state/note-document"), import("./automerge-editor")]).then(async ([{ openNoteDocument }, { editorAdapter, initialDocument, renderDocument, importDraft }]) => {
        const adapter = editorAdapter(getSchema(editorExtensions));
        const seed = initialDocument(adapter, store.notes$[noteId].peek().content);
        const session = await openNoteDocument(client, store, noteId, seed, { render: doc => renderDocument(adapter, doc) });
        session.autosave$.set(isAutosaveEnabled());
        const draft = store.drafts$[noteId].peek();
        if (draft?.content !== undefined) {
          // Keep the old draft until its editor history is durably on disk.
          importDraft(session.handle, adapter, draft.content);
          await session.persist();
          store.drafts$[noteId].set({ id: noteId, title: draft.title });
        }
        return session;
      });
      cache.set(noteId, pending);
      pending.catch(() => cache.delete(noteId));
    }
    pending.then(value => { if (active) setSession(value); }, cause => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [client, store, noteId]);
  if (error) return <p role="alert" className="p-6 text-destructive">{error}</p>;
  return session ? <LoadedNote noteId={noteId} session={session} /> : <NoteEditorSkeleton />;
}

function LoadedNote({ noteId, session }: { noteId: string; session: NoteDocumentSession }) {
  const { store, updateNote } = useWorkspace();
  const autosave = useAutosave();
  const note = useValue(store.notes$[noteId]);
  const draft = useValue(store.drafts$[noteId]);
  const trail = useValue(() => store.getTrail(note.folderId));
  const metadataError = useValue(store.errors$[noteId]);
  const editorStatus = useValue(session.status$);
  const error = metadataError || editorStatus.error;
  const [dismissed, setDismissed] = useState("");
  const shownError = error && dismissed !== error ? error : "";
  const pending = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get());
  const online = useValue(store.online$);
  const title = draft?.title ?? note.title;
  useEffect(() => {
    session.autosave$.set(autosave);
    if (autosave && draft) void updateNote(noteId, { title: draft.title }).then(() => store.drafts$[noteId].delete());
  }, [autosave, draft, noteId, store, updateNote, session]);
  function changed(title: string) {
    if (isAutosaveEnabled()) void updateNote(noteId, { title }).catch(cause => store.errors$[noteId].set(String(cause)));
    else store.drafts$[noteId].set({ id: noteId, title });
  }
  async function save() {
    if (draft) { await updateNote(noteId, { title: draft.title }); store.drafts$[noteId].delete(); }
    session.save();
    store.retry();
  }
  return <>
    <WorkspaceHeader trail={trail} current={title} onCurrentChange={changed}>
      <Label className="mr-3 gap-2 text-xs" htmlFor="note-autosave">Autosave<Switch id="note-autosave" size="sm" checked={autosave} onCheckedChange={setAutosaveEnabled} /></Label>
      <span role="status" className="text-xs text-muted-foreground">{error ? "Sync needs attention" : draft || (!autosave && editorStatus.pending) ? "Draft saved on this device" : !online ? "Saved on this device" : pending || editorStatus.pending || editorStatus.saving ? "Saved locally · syncing…" : "Synced"}</span>
      <Button variant="ghost" size="sm" onClick={() => void save().catch(cause => store.errors$[noteId].set(String(cause)))}>Save</Button>
    </WorkspaceHeader>
    {shownError && <div role="alert" className="flex items-center gap-3 px-6 py-2 text-sm text-destructive">
      <p>{shownError}</p>
      <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Dismiss message" onClick={() => setDismissed(error)}><XIcon /></Button>
    </div>}
    <NoteEditor remoteNoteId={note.remoteId} title={title} documentHandle={session.handle} />
  </>;
}
