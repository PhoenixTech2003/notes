import { observable, syncState, when, type Observable } from "@legendapp/state";
import type { ConvexReactClient } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReference, FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { syncedConvexPlugin, persistence } from "./config";
import { synced, type SyncedSetParams } from "@legendapp/state/sync";
import { ObservablePersistLocalStorage } from "@legendapp/state/persist-plugins/local-storage";

export type Folder = Omit<FunctionReturnType<typeof api.global.queries.syncFolders>["page"][number], "remoteId"> & { remoteId: string };
export type Note = Omit<FunctionReturnType<typeof api.global.queries.syncNotes>["page"][number], "remoteId"> & { remoteId: string };
export type WorkspaceItem = { kind: "folder"; folder: Folder } | { kind: "note"; note: Note };
export type User = { id: string; name: string; email: string; image?: string };

type Page<T> = { page: T[]; isDone: boolean; continueCursor: string };
type ChangesQuery<T> = FunctionReference<"query", "public", { since: number; paginationOpts: { numItems: number; cursor: string | null } }, Page<T>>;
// Sync writes can commit slightly out of timestamp order, so each pull
// overlaps the previous one. Re-applying an unchanged row is harmless.
const SYNC_OVERLAP_MS = 10_000;

/** Legend `changesSince: "last-sync"` list: pull every row changed since `lastSync`. */
function pullChanges<T extends { id: string; writeId: string }>(
  client: ConvexReactClient, query: ChangesQuery<T>, ready$: Observable<boolean>,
  onPulled: (rows: T[]) => void,
) {
  return async ({ lastSync }: { lastSync: number | undefined }) => {
    await when(ready$);
    const since = lastSync ? Math.max(0, lastSync - SYNC_OVERLAP_MS) : 0;
    const rows: T[] = [];
    let cursor: string | null = null;
    do {
      const page: Page<T> = await client.query(query, { since, paginationOpts: { numItems: 100, cursor } });
      rows.push(...page.page);
      cursor = page.isDone ? null : page.continueCursor;
    } while (cursor);
    onPulled(rows);
    return rows;
  };
}
/** Refresh whenever the server's newest change moves. */
function subscribeToHead(client: ConvexReactClient) {
  return ({ refresh }: { refresh: () => void }) =>
    client.watchQuery(api.global.queries.syncHead, {}).onUpdate(refresh);
}

export function createWorkspace(client: ConvexReactClient, userId: string) {
  const ready$ = observable(false);
  const online$ = observable(typeof navigator !== "undefined" && navigator.onLine);
  const errors$ = observable<Record<string, string>>({});
  // The newest revision the server acknowledged from this device. A note's own
  // `revision` can lag behind while Legend overlays unsent edits, so edits are
  // based on this instead; it is persisted to survive reloads while offline.
  const acknowledged$ = observable(synced({
    initial: {} as Record<string, number>,
    persist: { name: `notes-revisions-${userId}`, plugin: ObservablePersistLocalStorage },
  }));
  /** Server revisions of notes whose edits were rejected as conflicts. */
  const conflicts$ = observable<Record<string, number>>({});
  // The write ID the server last stored for each record. Legend drops changes
  // made while syncing is disabled (a closing tab, a signed-out moment) without
  // recording them as pending, so a record whose local write ID differs from
  // this one is unsynced no matter what Legend believes.
  const confirmed$ = observable(synced({
    initial: {} as Record<string, string>,
    persist: { name: `notes-confirmed-${userId}`, plugin: ObservablePersistLocalStorage },
  }));
  let reconcile: ReturnType<typeof setTimeout> | undefined;
  // Deferred: Legend is mid-sync while `list` resolves, and writing to another
  // synced observable inside that pass stalls its queue.
  const markConfirmed = (rows: { id: string; writeId: string }[]) => {
    queueMicrotask(() => {
      for (const row of rows) confirmed$[row.id].set(row.writeId);
      clearTimeout(reconcile);
      reconcile = setTimeout(resendUnsynced, 250);
    });
  };
  const writes = new Map<string, Promise<unknown>>();
  // Counted here because Legend's `isSetting` stays true after a set fails.
  const inFlight$ = observable(0);
  const serial = async <T>(id: string, run: () => Promise<T>) => {
    const previous = writes.get(id);
    const next = (previous ?? Promise.resolve()).catch(() => {}).then(run);
    writes.set(id, next);
    inFlight$.set(count => count + 1);
    try { return await next; } finally {
      inFlight$.set(count => count - 1);
      if (writes.get(id) === next) writes.delete(id);
    }
  };
  // Legend retries sets inside syncedCrud and never reaches `onError` while
  // retrying, so rejected writes must cancel their own retries.
  const rejectPermanently = (id: string, params: Pick<SyncedSetParams<unknown>, "cancelRetry">) => (error: unknown) => {
    if (error instanceof ConvexError) {
      params.cancelRetry = true;
      const data: unknown = error.data;
      if (typeof data === "string") errors$[id].set(data);
      else if (data && typeof data === "object" && "message" in data && typeof data.message === "string") {
        errors$[id].set(data.message);
        if ("revision" in data && typeof data.revision === "number") conflicts$[id].set(data.revision);
      }
    }
    throw error;
  };
  const folders$ = observable(syncedConvexPlugin<Folder>({
    initial: {}, as: "object",
    persist: { name: "folders", indexedDB: { prefixID: userId } },
    changesSince: "last-sync", fieldUpdatedAt: "updatedAt", fieldDeleted: "deleted",
    waitFor: ready$,
    list: pullChanges(client, api.global.queries.syncFolders, ready$, markConfirmed),
    subscribe: subscribeToHead(client),
    // Children wait for their parent's first write; a parent already removed
    // locally was deleted remotely, and the server resolves the child to a tombstone.
    // Legend awaits the returned selector with `when`; a plain boolean never waits.
    waitForSet: ({ value }: { value: Folder }) => () => ready$.get() && (!value.parentId || !folders$[value.parentId].get() || !!folders$[value.parentId].remoteId.get()),
    create: saveFolder,
    update: (record, params) => saveFolder(record as Folder, params),
  }));
  async function saveFolder(record: Folder, params: Pick<SyncedSetParams<Folder>, "cancelRetry">): Promise<Folder> {
    return serial(record.id, async () => {
      await when(ready$);
      const saved = await client.mutation(api.global.mutations.syncFolderWrite, { record });
      confirmed$[record.id].set(saved.writeId);
      errors$[record.id].delete();
      return saved;
    }).catch(rejectPermanently(record.id, params));
  }
  const notes$ = observable(syncedConvexPlugin<Note>({
    initial: {}, as: "object",
    persist: { name: "notes", indexedDB: { prefixID: userId } },
    changesSince: "last-sync", fieldUpdatedAt: "updatedAt", fieldDeleted: "deleted",
    waitFor: ready$,
    list: pullChanges(client, api.global.queries.syncNotes, ready$, markConfirmed),
    subscribe: subscribeToHead(client),
    waitForSet: ({ value }: { value: Note }) => () => ready$.get() && (!folders$[value.folderId].get() || !!folders$[value.folderId].remoteId.get()),
    create: saveNote,
    update: (record, params) => saveNote(record as Note, params),
  }));
  async function saveNote(record: Note, params: Pick<SyncedSetParams<Note>, "cancelRetry">): Promise<Note> {
    return serial(record.id, async () => {
      await when(ready$);
      const revision = Math.max(record.revision, acknowledged$[record.id].peek() ?? 0);
      const saved = await client.mutation(api.global.mutations.syncNoteWrite, { record: { ...record, revision } });
      acknowledged$[record.id].set(saved.revision);
      confirmed$[record.id].set(saved.writeId);
      conflicts$[record.id].delete();
      errors$[record.id].delete();
      return saved;
    }).catch(rejectPermanently(record.id, params));
  }
  const drafts$ = observable(synced<Record<string, { id: string; title: string; content: string; revision: number }>>({
    initial: {}, persist: { name: "noteContents", plugin: persistence, indexedDB: { prefixID: userId } },
  }));
  const draftSync$ = syncState(drafts$);
  const folderSync$ = syncState(folders$);
  const noteSync$ = syncState(notes$);
  /**
   * A record the server never stored, or one edited locally after the last pull
   * and still carrying an unconfirmed write ID, has changes the server lacks.
   * Records untouched since the last pull are skipped so a stale local copy can
   * never overwrite a newer edit from another device.
   */
  const needsSending = (record: Folder | Note, lastSync: number | undefined) =>
    !record.remoteId
    || (record.writeId !== confirmed$[record.id].peek() && record.updatedAt > (lastSync ?? 0));

  /**
   * Re-sends every record the server has not confirmed: offline creates, writes
   * lost mid-sync, and edits Legend dropped silently while syncing was disabled.
   * Runs after each pull, so the local copy is compared against fresh server
   * state; sync writes are idempotent, so re-sending an unchanged record is safe.
   */
  function resendUnsynced() {
    if (!ready$.peek()) return;
    const unsynced = (records: (Folder | Note)[], pending: Record<string, unknown> | undefined, lastSync: number | undefined) => {
      const pendingIds = new Set(Object.keys(pending ?? {}).map(path => path.split("/")[0]));
      return records.filter(record =>
        needsSending(record, lastSync)
        && !pendingIds.has(record.id) && !writes.has(record.id) && !errors$[record.id].peek(),
      ).map(record => record.id);
    };
    for (const id of unsynced(Object.values(folders$.peek()), folderSync$.getPendingChanges(), folderSync$.lastSync.peek()))
      folders$[id].writeId.set(crypto.randomUUID());
    for (const id of unsynced(Object.values(notes$.peek()), noteSync$.getPendingChanges(), noteSync$.lastSync.peek()))
      notes$[id].writeId.set(crypto.randomUUID());
  }
  /** True while any record still holds changes the server has not stored. */
  const unsynced$ = observable(() => {
    const confirmed = confirmed$.get();
    const waiting = (record: Folder | Note, lastSync: number | undefined) =>
      !record.remoteId || (record.writeId !== confirmed[record.id] && record.updatedAt > (lastSync ?? 0));
    return Object.values(folders$.get()).some(folder => waiting(folder, folderSync$.lastSync.get()))
      || Object.values(notes$.get()).some(note => waiting(note, noteSync$.lastSync.get()));
  });

  /**
   * Sends edits Legend never queued, before the first pull can overwrite them:
   * a change made while syncing was disabled is stored locally with no pending
   * record, so only the confirmed write IDs reveal it.
   */
  function recoverUnsyncedEdits() {
    const folderLastSync = folderSync$.lastSync.peek();
    const noteLastSync = noteSync$.lastSync.peek();
    for (const folder of Object.values(folders$.peek()))
      if (needsSending(folder, folderLastSync)) void saveFolder(folder, { cancelRetry: false }).catch(() => {});
    for (const note of Object.values(notes$.peek()))
      if (needsSending(note, noteLastSync)) void saveNote(note, { cancelRetry: false }).catch(() => {});
  }
  when(() => ready$.get() && folderSync$.isPersistLoaded.get() && noteSync$.isPersistLoaded.get(), recoverUnsyncedEdits);
  when(() => ready$.get() && folderSync$.isLoaded.get() && noteSync$.isLoaded.get(), resendUnsynced);
  function getTrail(id: string | null): Folder[] {
    const trail: Folder[] = [];
    const seen = new Set<string>();
    while (id) {
      const folder: Folder | undefined = folders$[id].get();
      if (!folder || folder.deleted || seen.has(id)) return [];
      trail.unshift(folder);
      seen.add(id);
      id = folder.parentId;
    }
    return trail;
  }
  function folder(id: string) {
    const value = folders$[id].peek();
    if (!value || !getTrail(id).length) throw new Error("Folder not found");
    return value;
  }
  function note(id: string) {
    const value = notes$[id].peek();
    if (!value || value.deleted || !getTrail(value.folderId).length) throw new Error("Note not found");
    return value;
  }
  function validateName(value: string) {
    const name = value.trim();
    if (!name || name.length > 200) throw new Error("Use a name between 1 and 200 characters");
    return name;
  }
  function patchFolder(id: string, changes: Partial<Folder>) {
    folders$[id].set({ ...folder(id), ...changes, updatedAt: Date.now(), writeId: crypto.randomUUID() });
  }
  function patchNote(id: string, changes: Partial<Note>) {
    const current = note(id);
    const content = changes.content ?? current.content;
    if ((changes.title ?? current.title).length > 200) throw new Error("Titles must be 200 characters or fewer");
    if (new TextEncoder().encode(content).length > 350000) throw new Error("This note is too large. Split it into smaller notes.");
    const excerpt = content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    notes$[id].set({ ...current, ...changes, excerpt, updatedAt: Date.now(), writeId: crypto.randomUUID() });
  }
  const actions = {
    async createFolder(name: string, parentId: string | null) {
      if (parentId) folder(parentId);
      if (getTrail(parentId).length >= 32) throw new Error("Folders can be nested up to 32 levels");
      const id = crypto.randomUUID();
      folders$[id].set({ id, remoteId: "", name: validateName(name), parentId, createdAt: Date.now(), updatedAt: Date.now(), deleted: false, writeId: crypto.randomUUID() });
      return id;
    },
    async renameFolder(id: string, name: string) { patchFolder(id, { name: validateName(name) }); },
    async moveFolder(id: string, parentId: string | null) {
      if (parentId) folder(parentId);
      const destination = getTrail(parentId);
      if (destination.some(f => f.id === id)) throw new Error("A folder cannot be moved into itself or its descendants");
      const sourceDepth = getTrail(id).length;
      const descendants = Object.values(folders$.peek()).map(f => getTrail(f.id)).filter(t => t.some(f => f.id === id));
      if (descendants.some(t => t.length - sourceDepth + destination.length + 1 > 32)) throw new Error("Folders can be nested up to 32 levels");
      patchFolder(id, { parentId });
    },
    async deleteFolder(id: string) { patchFolder(id, { deleted: true }); },
    async createNote(folderId: string) {
      folder(folderId);
      const id = crypto.randomUUID();
      notes$[id].set({ id, remoteId: "", folderId, title: "", content: "", excerpt: "", revision: 0, createdAt: Date.now(), updatedAt: Date.now(), deleted: false, writeId: crypto.randomUUID() });
      return id;
    },
    async updateNote(id: string, changes: { title?: string; content?: string }) { patchNote(id, changes); },
    async moveNote(id: string, folderId: string) { folder(folderId); patchNote(id, { folderId }); },
    async deleteNote(id: string) { patchNote(id, { deleted: true }); },
    /** Resolves a conflict by writing this device's version over the server's. */
    keepLocalNote(id: string) {
      const revision = conflicts$[id].peek();
      if (revision === undefined) return;
      acknowledged$[id].set(revision);
      conflicts$[id].delete();
      errors$[id].delete();
      notes$[id].writeId.set(crypto.randomUUID());
    },
  };
  return {
    userId, folders$, notes$, drafts$, draftSync$, ready$, online$, errors$, folderSync$, noteSync$, inFlight$, unsynced$, conflicts$, resendUnsynced, actions, getTrail,
    items(text = ""): WorkspaceItem[] {
      const query = text.trim().toLocaleLowerCase();
      return [
        ...Object.values(folders$.get()).filter(f => getTrail(f.id).length && (!query || f.name.toLocaleLowerCase().includes(query))).map(folder => ({ kind: "folder" as const, folder })),
        ...Object.values(notes$.get()).filter(n => !n.deleted && getTrail(n.folderId).length && (!query || `${n.title} ${n.content.replace(/<[^>]*>/g, " ")}`.toLocaleLowerCase().includes(query))).map(note => ({ kind: "note" as const, note })),
      ].sort((a, b) => (b.kind === "folder" ? b.folder.updatedAt : b.note.updatedAt) - (a.kind === "folder" ? a.folder.updatedAt : a.note.updatedAt));
    },
    retry() {
      // Rejected writes are not retried by Legend, so send them again.
      const failed = Object.keys(errors$.peek());
      errors$.set({});
      for (const id of failed) {
        if (notes$[id].peek()) notes$[id].writeId.set(crypto.randomUUID());
        else if (folders$[id].peek()) folders$[id].writeId.set(crypto.randomUUID());
      }
      resendUnsynced();
      void folderSync$.sync(); void noteSync$.sync();
    },
    dispose() {
      ready$.set(false);
      folderSync$.isSyncEnabled.set(false); noteSync$.isSyncEnabled.set(false);
    },
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
