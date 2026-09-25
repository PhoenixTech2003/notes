import * as A from "@automerge/automerge";
import { Repo, interpretAsDocumentId, type BinaryDocumentId } from "@automerge/automerge-repo";
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-storage-indexeddb";
import { observable, observe } from "@legendapp/state";
import type { ConvexReactClient } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { isAutosaveEnabled } from "../hooks/use-autosave";
import type { Workspace } from "./workspace";

export type NoteDocument = { body: string };

export async function openNoteDocument(client: ConvexReactClient, workspace: Workspace, noteId: string, seed: Uint8Array, options: { timeoutMs?: number; render?: (doc: A.Doc<NoteDocument>) => string } = {}) {
  const storage = new IndexedDBStorageAdapter(`notes-editor-${workspace.userId}`);
  // Keep the default save debounce: with a rate of 0 every keystroke starts an
  // IndexedDB save, and each save that trips compaction re-serialises the whole
  // document plus history, which makes typing lag as a note grows. Durability
  // is preserved by the explicit repo.flush calls in persist(), close() and sync().
  const repo = new Repo({ storage, network: [] });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(noteId)));
  const documentId = interpretAsDocumentId(digest.slice(0, 16) as BinaryDocumentId);
  const saved = await repo.storageSubsystem!.loadDocData(documentId);
  const handle = repo.import<NoteDocument>(saved ?? seed, { docId: documentId });
  let remote = A.load<NoteDocument>(seed);
  let sequence = 0;
  let projectedSequence = 0;
  let running = false;
  let again = false;
  let stopped = false;
  let manualSave = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  const status$ = observable({ pending: false, saving: false, error: "" });
  const autosave$ = observable(isAutosaveEnabled());
  const stopAutosave = observe(() => autosave$.set(isAutosaveEnabled()));
  const stopStatus = observe(() => {
    workspace.editorPending$[noteId].set(status$.pending.get() || status$.saving.get());
    const error = status$.error.get();
    if (error) workspace.errors$[noteId].set(error);
  });
  async function request<T>(promise: Promise<T>): Promise<T> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([promise, new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Waiting for connection; editor changes are saved locally.")), options.timeoutMs ?? 15000);
      })]);
    } finally { clearTimeout(timeout); }
  }
  // The local doc always contains the remote history (pulls merge into it), so
  // matching heads mean nothing is left to sync. Comparing heads is O(1)-ish,
  // unlike A.getChanges, which re-encodes every unsynced change and made each
  // keystroke slower the longer a note (or an unsaved manual-save session) got.
  const hasPendingChanges = () => {
    const local = A.getHeads(handle.doc()!);
    const synced = A.getHeads(remote);
    return local.length !== synced.length || local.some(head => !synced.includes(head));
  };
  const changed = () => {
    status$.pending.set(hasPendingChanges());
    if (status$.pending.peek()) schedule();
  };
  handle.on("change", changed);
  const stopObserving = observe(() => {
    const ready = workspace.ready$.get();
    const remoteId = workspace.notes$[noteId].remoteId.get();
    autosave$.get();
    if (ready && remoteId) {
      unsubscribe?.();
      unsubscribe = client.watchQuery(api.note.queries.contentHead, { noteId: remoteId as Id<"notes"> }).onUpdate(() => schedule());
      schedule();
    }
  });
  function schedule() {
    if (stopped) return;
    if (running) { again = true; return; }
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), 400);
  }
  async function sync() {
    if (stopped || running || !workspace.ready$.peek()) return;
    const note = workspace.notes$[noteId].peek();
    if (!note?.remoteId || note.deleted) return;
    running = true;
    if (status$.pending.peek() && (autosave$.peek() || manualSave)) status$.saving.set(true);
    try {
      const remoteId = note.remoteId as Id<"notes">;
      // Always pull before sending; only operations absent from the server are uploaded.
      let pulled = false;
      while (true) {
        const rows = await request(client.query(api.note.queries.contentChanges, { noteId: remoteId, after: sequence }));
        if (stopped) return;
        if (!rows.length) break;
        status$.saving.set(true);
        remote = A.applyChanges(remote, rows.map(row => new Uint8Array(row.data)))[0];
        sequence = rows[rows.length - 1].sequence;
        pulled = true;
      }
      if (pulled) handle.update(local => A.merge(local, A.clone(remote)));
      await repo.flush([documentId]);
      if (autosave$.peek() || manualSave) {
        const changes = A.getChanges(remote, handle.doc()!);
        for (let start = 0; start < changes.length;) {
          const batch: Uint8Array[] = [];
          for (let bytes = 0; start < changes.length && batch.length < 500 && (!batch.length || bytes + changes[start].byteLength <= 1_000_000); start++) {
            bytes += changes[start].byteLength;
            batch.push(changes[start]);
          }
          const sequences = await request(client.mutation(api.note.mutations.appendContentChanges, {
            noteId: remoteId, changes: batch.map(change => new Uint8Array(change).buffer),
          }));
          if (stopped) return;
          remote = A.applyChanges(remote, batch)[0];
          // When the server stored exactly this batch right after our last pull,
          // there is nothing new to download; otherwise pull again to catch up.
          if (sequences.every((value, index) => value === sequence + 1 + index)) sequence += sequences.length;
          else again = true;
        }
        manualSave = false;
      }
      status$.pending.set(hasPendingChanges());
      if (!again && sequence > projectedSequence && options.render) {
        const updated = await request(client.mutation(api.note.mutations.projectContent, {
          noteId: remoteId, sequence, html: options.render(remote),
        }));
        if (!updated) again = true;
        else projectedSequence = sequence;
      }
      if (workspace.errors$[noteId].peek() === status$.error.peek()) workspace.errors$[noteId].delete();
      status$.error.set("");
    } catch (error) {
      status$.error.set(error instanceof Error ? error.message : String(error));
      // Convex permission/deletion/size failures require attention; connectivity retries.
      if (!(error instanceof ConvexError)) again = true;
    } finally {
      running = false;
      // Confirmation/projection are part of the same save, including the
      // scheduled gap between passes. Idle subscription checks stay quiet.
      if (!again || status$.error.peek() || !workspace.ready$.peek()) status$.saving.set(false);
      // Back off only after a failure; follow-up passes otherwise run promptly.
      if (again && !stopped) { again = false; clearTimeout(timer); timer = setTimeout(() => void sync(), status$.error.peek() ? 1500 : 400); }
    }
  }
  await repo.flush([documentId]);
  changed();
  const session = {
    handle, status$, autosave$,
    persist() { return repo.flush([documentId]); },
    save() { manualSave = true; schedule(); },
    async close() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      unsubscribe?.();
      stopObserving();
      stopAutosave();
      stopStatus();
      workspace.editorPending$[noteId].delete();
      handle.off("change", changed);
      await repo.flush([documentId]);
      await repo.shutdown();
    },
  };
  workspace.cleanups.add(() => { void session.close(); });
  return session;
}
export type NoteDocumentSession = Awaited<ReturnType<typeof openNoteDocument>>;
