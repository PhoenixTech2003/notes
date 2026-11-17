import { observable, observe } from "@legendapp/state";
import type { ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { Workspace } from "./workspace";

type Values = Record<string, string>;
/** A diagram key as this device holds it; `pending` until the server has it. "" is a cleared key. */
type Row = { id: string; noteId: string; key: string; value: string; pending: boolean };

// Writes can commit slightly out of timestamp order, so each pull overlaps the last.
const OVERLAP_MS = 10_000;
const BATCH_ROWS = 200;
const BATCH_CHARS = 1_000_000;

function request<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function openDatabase(userId: string) {
  const open = indexedDB.open(`notes-diagrams-${userId}`, 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore("rows", { keyPath: "id" });
    open.result.createObjectStore("cursors", { keyPath: "noteId" });
  };
  return request(open);
}

/**
 * A diagram's keys on this device, kept in IndexedDB and synced through
 * `diagramChanges` and `writeDiagramValues`. Each key is last-writer-wins:
 * a key edited here stands against pulled values until the server has it.
 */
export async function openDiagramDocument(client: ConvexReactClient, workspace: Workspace, noteId: string, options: { timeoutMs?: number } = {}) {
  const db = await openDatabase(workspace.userId);
  const range = IDBKeyRange.bound(`${noteId}\u0000`, `${noteId}\u0000￿`);
  const rows = new Map<string, Row>();
  for (const row of await request<Row[]>(db.transaction("rows").objectStore("rows").getAll(range))) rows.set(row.key, row);
  let since = (await request<{ since: number } | undefined>(db.transaction("cursors").objectStore("cursors").get(noteId)))?.since ?? 0;

  /** Moves on whenever pulled values change what the diagram shows. */
  const version$ = observable(0);
  const status$ = observable({ pending: [...rows.values()].some(row => row.pending), error: "" });
  let running = false;
  let again = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  let firstSync: (() => void) | undefined;
  const synced = new Promise<void>(resolve => { firstSync = resolve; });

  const store = (changed: Row[], cursor?: number) => {
    const transaction = db.transaction(["rows", "cursors"], "readwrite");
    for (const row of changed) transaction.objectStore("rows").put(row);
    if (cursor !== undefined) transaction.objectStore("cursors").put({ noteId, since: cursor });
    return new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  };
  async function timed<T>(promise: Promise<T>): Promise<T> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([promise, new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Waiting for connection; diagram changes are saved on this device.")), options.timeoutMs ?? 15000);
      })]);
    } finally { clearTimeout(timeout); }
  }
  const pendingRows = () => [...rows.values()].filter(row => row.pending);

  function schedule(delay = 400) {
    if (stopped) return;
    if (running) { again = true; return; }
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), delay);
  }
  async function sync() {
    if (stopped || running || !workspace.ready$.peek()) return;
    const note = workspace.notes$[noteId].peek();
    if (!note?.remoteId || note.deleted) return;
    const remoteId = note.remoteId as Id<"notes">;
    running = true;
    try {
      // Pull first; a key edited here keeps this device's value until it is sent.
      let cursor: string | null = null;
      let newest = since;
      const pulled: Row[] = [];
      do {
        const page: FunctionReturnType<typeof api.global.queries.diagramChanges> = await timed(client.query(api.global.queries.diagramChanges, {
          noteId: remoteId, since: Math.max(0, since - OVERLAP_MS), paginationOpts: { numItems: 200, cursor },
        }));
        if (stopped) return;
        for (const { key, value, updatedAt } of page.page) {
          newest = Math.max(newest, updatedAt);
          const local = rows.get(key);
          if (local?.pending || local?.value === value) continue;
          const row = { id: `${noteId}\u0000${key}`, noteId, key, value, pending: false };
          rows.set(key, row);
          pulled.push(row);
        }
        cursor = page.isDone ? null : page.continueCursor;
      } while (cursor);
      since = newest;
      await store(pulled, since);
      if (pulled.length) version$.set(count => count + 1);

      const sending = pendingRows();
      for (let start = 0; start < sending.length;) {
        const batch: Row[] = [];
        for (let chars = 0; start < sending.length && batch.length < BATCH_ROWS && (!batch.length || chars + sending[start].value.length <= BATCH_CHARS); start++) {
          chars += sending[start].value.length;
          batch.push(sending[start]);
        }
        await timed(client.mutation(api.note.mutations.writeDiagramValues, {
          noteId: remoteId, values: batch.map(({ key, value }) => ({ key, value })),
        }));
        if (stopped) return;
        // A key edited again while this batch was on its way stays pending.
        const sent = batch.filter(row => rows.get(row.key) === row).map(row => ({ ...row, pending: false }));
        for (const row of sent) rows.set(row.key, row);
        await store(sent);
      }
      status$.set({ pending: pendingRows().length > 0, error: "" });
      firstSync?.();
    } catch (error) {
      status$.error.set(error instanceof Error ? error.message : String(error));
      // Permission, deletion and size failures need attention; connectivity retries.
      if (!(error instanceof ConvexError)) again = true;
      else firstSync?.();
    } finally {
      running = false;
      if (again && !stopped) { again = false; schedule(status$.error.peek() ? 1500 : 400); }
    }
  }

  const stopObserving = observe(() => {
    const ready = workspace.ready$.get();
    const remoteId = workspace.notes$[noteId].remoteId.get();
    unsubscribe?.();
    unsubscribe = undefined;
    if (!ready || !remoteId) return;
    unsubscribe = client.watchQuery(api.note.queries.diagramHead, { noteId: remoteId as Id<"notes"> }).onUpdate(() => schedule(0));
    schedule(0);
  });
  const stopStatus = observe(() => workspace.editorPending$[noteId].set(status$.pending.get()));

  const session = {
    version$, status$,
    /**
     * Resolves once this device has the server's copy, or straight away when
     * it cannot get it: offline, or a note not synced yet. Opening a diagram
     * waits for this, so a first visit on a new device does not start empty.
     */
    ready() {
      const note = workspace.notes$[noteId].peek();
      if (!note?.remoteId || !workspace.online$.peek()) return Promise.resolve();
      return Promise.race([synced, new Promise<void>(resolve => setTimeout(resolve, options.timeoutMs ?? 15000))]);
    },
    /** The diagram's live keys over `base`, which holds keys left in the note from before diagrams had their own rows. */
    read(base: Values = {}): Values {
      const values: Values = { ...base };
      for (const { key, value } of rows.values()) {
        if (value) values[key] = value;
        else delete values[key];
      }
      return values;
    },
    /** Sets keys; "" clears one. */
    write(patch: Values) {
      const changed: Row[] = [];
      for (const [key, value] of Object.entries(patch)) {
        if (rows.get(key)?.value === value) continue;
        const row = { id: `${noteId}\u0000${key}`, noteId, key, value, pending: true };
        rows.set(key, row);
        changed.push(row);
      }
      if (!changed.length) return;
      status$.pending.set(true);
      void store(changed).then(() => schedule(), (cause: unknown) => status$.error.set(String(cause)));
    },
    close() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      unsubscribe?.();
      stopObserving();
      stopStatus();
      workspace.editorPending$[noteId].delete();
      db.close();
    },
  };
  workspace.cleanups.add(session.close);
  return session;
}
export type DiagramDocument = Awaited<ReturnType<typeof openDiagramDocument>>;
