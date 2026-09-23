import { observable, syncState, when, type Observable } from "@legendapp/state";
import type { ConvexReactClient } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReference, FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { syncedConvexPlugin, persistence } from "./config";
import { ObservablePersistLocalStorage } from "@legendapp/state/persist-plugins/local-storage";
import { synced, type SyncedSetParams } from "@legendapp/state/sync";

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
function pullChanges<T extends { id: string; deleted: boolean }>(client: ConvexReactClient, query: ChangesQuery<T>, ready$: Observable<boolean>, current: () => Record<string, T>) {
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
    // A request started before a deletion can finish after its write was
    // acknowledged. Deletes are permanent, so stale rows must not revive them.
    const local = current();
    return rows.map(row => local[row.id]?.deleted && !row.deleted ? local[row.id] : row);
  };
}
/** Refresh whenever the server's newest change moves. */
function subscribeToHead(client: ConvexReactClient) {
  return ({ refresh }: { refresh: () => void }) =>
    client.watchQuery(api.global.queries.syncHead, {}).onUpdate(refresh);
}

/** Stable per-browser ID, so the server records which device wrote a record. */
function deviceId() {
  if (typeof localStorage === "undefined") return undefined;
  const existing = localStorage.getItem("notes-device");
  if (existing) return existing;
  const created = crypto.randomUUID();
  localStorage.setItem("notes-device", created);
  return created;
}

function hasPending(sync$: ReturnType<typeof syncState>) {
  return Object.keys(sync$.getPendingChanges() ?? {}).length > 0;
}

// A backgrounded phone or a dead socket can leave a write pending forever, with
// no error to retry from, so every write gives up and tries again later.
const WRITE_TIMEOUT_MS = 15_000;

/** Namespaces template answers inside a note's persisted field intents. */
const TEMPLATE_FIELD_PREFIX = "templateValue:";

export function createWorkspace(client: ConvexReactClient, userId: string, options: { writeTimeoutMs?: number } = {}) {
  const device = deviceId();
  const writeTimeout = options.writeTimeoutMs ?? WRITE_TIMEOUT_MS;
  const withTimeout = async <T>(pending: Promise<T>) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([pending, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("The server did not answer; this device will try again.")), writeTimeout);
      })]);
    } finally {
      clearTimeout(timer);
    }
  };
  const cleanups = new Set<() => void>();
  const editorPending$ = observable<Record<string, boolean>>({});
  const ready$ = observable(false);
  const online$ = observable(typeof navigator !== "undefined" && navigator.onLine);
  const errors$ = observable<Record<string, string>>({});
  // Field intents survive reloads independently of replica refreshes. Legend
  // may resend a full row; only these explicitly edited fields reach Convex.
  type Intent = { token: string; value: string | boolean | null };
  const intents$ = observable(synced({
    initial: {} as Record<string, Record<string, Intent>>,
    persist: { name: `notes-field-intents-${userId}`, plugin: ObservablePersistLocalStorage },
  }));
  function intend(id: string, fields: Record<string, string | boolean | null>) {
    const pending = { ...intents$[id].peek() };
    for (const [key, value] of Object.entries(fields)) pending[key] = { token: crypto.randomUUID(), value };
    intents$[id].set(pending);
  }
  /**
   * A write is identified by the exact set of intents it carries, so a delayed
   * retry deduplicates while a later edit does not. The tokens are folded
   * together rather than concatenated, because a long template form can hold
   * dozens of pending fields and `writeId` is an indexed server field.
   */
  function intent(id: string) {
    const fields = structuredClone(intents$[id].peek() ?? {});
    const keys = Object.keys(fields);
    const folded = new Uint8Array(16);
    for (const key of keys) {
      const hex = fields[key].token.replace(/-/g, "");
      for (let byte = 0; byte < folded.length; byte++)
        folded[byte] ^= parseInt(hex.slice(byte * 2, byte * 2 + 2), 16) || 0;
    }
    const digest = Array.from(folded, byte => byte.toString(16).padStart(2, "0")).join("");
    return { fields, writeId: `${id}:${keys.length}:${digest}` };
  }
  function acknowledge(id: string, fields: Record<string, Intent>) {
    for (const [key, field] of Object.entries(fields)) {
      if (intents$[id][key].peek()?.token === field.token) intents$[id][key].delete();
    }
  }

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

      }
    }
    throw error;
  };
  /**
   * Whether the server holds this folder, so records inside it can be written.
   * A folder missing locally was deleted remotely; the server resolves those to
   * tombstones. A returned remote ID proves the first write landed.
   */
  const storedRemotely = (id: string) => {
    const parent: Folder | undefined = folders$[id].get();
    return !parent || !!parent.remoteId;
  };
  // Keep tombstones in the replica so later pulls and reloads retain the
  // evidence needed to reject stale, undeleted rows.
  const folders$ = observable(syncedConvexPlugin<Folder>({
    initial: {}, as: "object",
    persist: { name: "folders", indexedDB: { prefixID: userId } },
    changesSince: "last-sync", fieldUpdatedAt: "updatedAt",
    waitFor: ready$,
    list: pullChanges(client, api.global.queries.syncFolders, ready$, (): Record<string, Folder> => folders$.peek()),
    subscribe: subscribeToHead(client),
    // Children wait for their parent's first write; a parent already removed
    // locally was deleted remotely, and the server resolves the child to a tombstone.
    // Legend awaits the returned selector with `when`; a plain boolean never waits.
    waitForSet: ({ value }: { value: Folder }) => () => ready$.get() && (!value.parentId || storedRemotely(value.parentId)),
    create: saveFolder,
    update: saveFolder,
  }));
  async function saveFolder(record: Partial<Folder> & Pick<Folder, "id">, params: Pick<SyncedSetParams<Folder>, "cancelRetry">): Promise<Folder> {
    return serial(record.id, async () => {
      await when(ready$);
      const { fields, writeId } = intent(record.id);
      const patch = { id: record.id, writeId,
        ...(fields.name ? { name: fields.name.value as string } : {}),
        ...(fields.parentId ? { parentId: fields.parentId.value as string | null } : {}),
        ...(fields.deleted ? { deleted: fields.deleted.value as boolean } : {}) };
      const saved = await withTimeout(client.mutation(api.global.mutations.syncFolderWrite, { record: patch, deviceId: device }));
      acknowledge(record.id, fields);
      errors$[record.id].delete();
      return { ...saved, writeId: record.writeId ?? saved.writeId };
    }).catch(rejectPermanently(record.id, params));
  }
  const notes$ = observable(syncedConvexPlugin<Note>({
    initial: {}, as: "object",
    persist: { name: "notes", indexedDB: { prefixID: userId } },
    changesSince: "last-sync", fieldUpdatedAt: "updatedAt",
    waitFor: ready$,
    list: pullChanges(client, api.global.queries.syncNotes, ready$, (): Record<string, Note> => notes$.peek()),
    subscribe: subscribeToHead(client),
    waitForSet: ({ value }: { value: Note }) => () => ready$.get() && storedRemotely(value.folderId),
    create: saveNote,
    update: saveNote,
  }));
  async function saveNote(record: Partial<Note> & Pick<Note, "id">, params: Pick<SyncedSetParams<Note>, "cancelRetry">): Promise<Note> {
    return serial(record.id, async () => {
      await when(ready$);
      const { fields, writeId } = intent(record.id);
      // Each edited template field is its own intent, so the server merges
      // per field and two devices filling different fields both keep theirs.
      const templateValues = Object.entries(fields)
        .filter(([key]) => key.startsWith(TEMPLATE_FIELD_PREFIX))
        .map(([key, field]) => [key.slice(TEMPLATE_FIELD_PREFIX.length), field.value as string] as const);
      const patch = { id: record.id, writeId,
        ...(fields.title ? { title: fields.title.value as string } : {}),
        ...(fields.folderId ? { folderId: fields.folderId.value as string } : {}),
        ...(fields.templateKey ? { templateKey: fields.templateKey.value as string | null } : {}),
        ...(templateValues.length ? { templateValues: Object.fromEntries(templateValues) } : {}),
        ...(fields.deleted ? { deleted: fields.deleted.value as boolean } : {}) };
      const saved = await withTimeout(client.mutation(api.global.mutations.syncNoteWrite, { record: patch, deviceId: device }));
      acknowledge(record.id, fields);
      errors$[record.id].delete();
      return { ...saved, writeId: record.writeId ?? saved.writeId };
    }).catch(rejectPermanently(record.id, params));
  }
  const drafts$ = observable(synced<Record<string, { id: string; title: string; content?: string; revision?: number }>>({
    initial: {}, persist: { name: "noteContents", plugin: persistence, indexedDB: { prefixID: userId } },
  }));
  const draftSync$ = syncState(drafts$);
  const folderSync$ = syncState(folders$);
  const noteSync$ = syncState(notes$);
  /** True while Legend still has changes that have not reached the server. */
  const unsynced$ = observable(() => {
    folders$.get();
    notes$.get();
    folderSync$.numPendingSets.get();
    noteSync$.numPendingSets.get();
    return hasPending(folderSync$) || hasPending(noteSync$);
  });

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
  function patchFolder(id: string, changes: Partial<Pick<Folder, "name" | "parentId" | "deleted">>) {
    folder(id);
    intend(id, changes);
    // One record change lets syncedCrud acknowledge all fields together.
    folders$[id].set({ ...folders$[id].peek(), ...changes, writeId: crypto.randomUUID() });
  }
  function patchNote(id: string, changes: Partial<Pick<Note, "title" | "folderId" | "deleted">>) {
    note(id);
    if (changes.title !== undefined && changes.title.length > 200) throw new Error("Titles must be 200 characters or fewer");
    intend(id, changes);
    notes$[id].set({ ...notes$[id].peek(), ...changes, writeId: crypto.randomUUID() });
  }
  /** Merges answers into a template note. An empty string clears a field. */
  function patchNoteTemplateValues(id: string, values: Record<string, string>) {
    const current = note(id);
    if (!current.templateKey) throw new Error("This note was not created from a template");
    intend(id, Object.fromEntries(Object.entries(values).map(([key, value]) => [`${TEMPLATE_FIELD_PREFIX}${key}`, value])));
    const merged = { ...current.templateValues, ...values };
    for (const key of Object.keys(values)) if (merged[key] === "") delete merged[key];
    notes$[id].set({ ...current, templateValues: merged, writeId: crypto.randomUUID() });
  }
  const actions = {
    async createFolder(name: string, parentId: string | null) {
      if (parentId) folder(parentId);
      if (getTrail(parentId).length >= 32) throw new Error("Folders can be nested up to 32 levels");
      const id = crypto.randomUUID();
      intend(id, { name: validateName(name), parentId });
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
    /** `templateKey` seeds a form note; a blank note leaves it unset. */
    async createNote(folderId: string, options: { templateKey?: string; title?: string } = {}) {
      folder(folderId);
      const id = crypto.randomUUID();
      const title = options.title ? validateName(options.title) : "";
      const templateKey = options.templateKey ?? null;
      intend(id, { title, folderId, ...(templateKey ? { templateKey } : {}) });
      notes$[id].set({ id, remoteId: "", folderId, title, content: "", searchText: "", excerpt: "", revision: 0, templateKey, templateValues: {}, createdAt: Date.now(), updatedAt: Date.now(), deleted: false, writeId: crypto.randomUUID() });
      return id;
    },
    async updateNote(id: string, changes: { title?: string }) { patchNote(id, changes); },
    async updateNoteTemplateValues(id: string, values: Record<string, string>) { patchNoteTemplateValues(id, values); },
    async moveNote(id: string, folderId: string) { folder(folderId); patchNote(id, { folderId }); },
    async deleteNote(id: string) { patchNote(id, { deleted: true }); },

  };
  return {
    cleanups, editorPending$, userId, folders$, notes$, drafts$, draftSync$, ready$, online$, errors$, folderSync$, noteSync$, inFlight$, unsynced$, actions, getTrail,
    items(text = ""): WorkspaceItem[] {
      const query = text.trim().toLocaleLowerCase();
      return [
        ...Object.values(folders$.get()).filter(f => getTrail(f.id).length && (!query || f.name.toLocaleLowerCase().includes(query))).map(folder => ({ kind: "folder" as const, folder })),
        ...Object.values(notes$.get()).filter(n => !n.deleted && getTrail(n.folderId).length && (!query || `${n.title} ${n.searchText} ${Object.entries(n.templateValues ?? {}).filter(([key, value]) => !key.includes(":") && !value.startsWith("data:")).map(([, value]) => value).join(" ")}`.toLocaleLowerCase().includes(query))).map(note => ({ kind: "note" as const, note })),
      ].sort((a, b) => (b.kind === "folder" ? b.folder.updatedAt : b.note.updatedAt) - (a.kind === "folder" ? a.folder.updatedAt : a.note.updatedAt));
    },
    /** Pulls anything outstanding: on reconnect, or on returning to the app. */
    syncNow() {
      if (!ready$.peek()) return;
      void folderSync$.sync(); void noteSync$.sync();
    },
    retry() {
      const failed = Object.keys(errors$.peek());
      errors$.set({});
      for (const id of failed) {
        if (notes$[id].peek()) notes$[id].set({ ...notes$[id].peek(), writeId: crypto.randomUUID() });
        else if (folders$[id].peek()) folders$[id].set({ ...folders$[id].peek(), writeId: crypto.randomUUID() });
      }
      void folderSync$.sync(); void noteSync$.sync();
    },
    dispose() {
      // Stop remote I/O, but leave Legend's sync engine enabled so a last
      // keystroke is still recorded as a pending change and retried on reload.
      ready$.set(false);
      for (const cleanup of cleanups) cleanup();
      cleanups.clear();
    },
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
