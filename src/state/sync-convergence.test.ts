// @vitest-environment node
// Two devices with realistic network latency: queries and mutations take time,
// so pulls and writes interleave the way they do between real browsers. These
// tests guard against duplicated records (extra server rows, or the same
// logical record under two keys on a device) and against devices that never
// settle after a re-send.
import "fake-indexeddb/auto";
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import type { ConvexReactClient } from "convex/react";
import { observe, when } from "@legendapp/state";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { components } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { createWorkspace, type Workspace } from "./workspace";

const modules = import.meta.glob("../../convex/**/*.ts");

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
    },
  });
});

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let runCounter = 0;

async function setup(latencyMs = 30) {
  const runId = ++runCounter;
  const control = { hangWrites: false, holdReads: false, releaseReads: [] as (() => void)[] };
  const serverChanged = new Set<() => void>();
  const t = convexTest(schema, modules);
  betterAuth.register(t);
  const now = Date.now();
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: "a", email: "a@test.invalid", emailVerified: true, createdAt: now, updatedAt: now } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: "a", expiresAt: now + 86400000, createdAt: now, updatedAt: now } },
  });
  const identity = { subject: user._id, sessionId: session._id };

  function device(name: string, options?: { writeTimeoutMs?: number }): Workspace {
    const backend = t.withIdentity(identity);
    const client = {
      query: async (fn: Parameters<typeof backend.query>[0], args: Parameters<typeof backend.query>[1]) => {
        await sleep(latencyMs);
        const result = await backend.query(fn, args);
        if (control.holdReads) await new Promise<void>(resolve => control.releaseReads.push(resolve));
        await sleep(latencyMs);
        return result;
      },
      mutation: async (fn: Parameters<typeof backend.mutation>[0], args: Parameters<typeof backend.mutation>[1]) => {
        if (control.hangWrites) return new Promise(() => {});
        await sleep(latencyMs);
        const result = await backend.mutation(fn, args);
        for (const notify of [...serverChanged]) notify();
        await sleep(latencyMs);
        return result;
      },
      watchQuery: () => ({
        onUpdate: (callback: () => void) => {
          serverChanged.add(callback);
          return () => serverChanged.delete(callback);
        },
      }),
    } as unknown as ConvexReactClient;
    const store = createWorkspace(client, `${name}-run${runId}`, options);
    store.ready$.set(true);
    store.online$.set(true);
    store.folders$.get();
    store.notes$.get();
    store.drafts$.get();
    return store;
  }
  return { t, device, control };
}

const loaded = (store: Workspace) =>
  when(() => store.folderSync$.isLoaded.get() && store.noteSync$.isLoaded.get());

async function serverCounts(t: Awaited<ReturnType<typeof setup>>["t"]) {
  return t.run(async ctx => {
    const folders = await ctx.db.query("folders").collect();
    const notes = await ctx.db.query("notes").collect();
    return { folders, notes };
  });
}

describe("two devices online at the same time", () => {
  test("workspace status settles after create, rename, move and delete", async () => {
    const { device } = await setup();
    const store = device("status");
    await loaded(store);
    let pending = false;
    const stop = observe(() => { pending = store.inFlight$.get() > 0 || store.unsynced$.get(); });
    try {
      const folderId = await store.actions.createFolder("Folder", null);
      const noteId = await store.actions.createNote(folderId);
      await vi.waitFor(() => expect(store.notes$[noteId].remoteId.get()).toBeTruthy());
      await vi.waitFor(() => expect(pending).toBe(false), { timeout: 5000 });
      const destination = await store.actions.createFolder("Destination", null);
      await vi.waitFor(() => expect(store.folders$[destination].remoteId.get()).toBeTruthy());
      await vi.waitFor(() => expect(pending).toBe(false));
      for (const edit of [
        () => store.actions.renameFolder(folderId, "Renamed"),
        () => store.actions.updateNote(noteId, { title: "Renamed note" }),
        () => store.actions.moveNote(noteId, destination),
        () => store.actions.moveFolder(folderId, destination),
        () => store.actions.deleteNote(noteId),
        () => store.actions.deleteFolder(folderId),
      ]) {
        await edit();
        await vi.waitFor(() => expect(pending).toBe(true));
        await vi.waitFor(() => expect(pending).toBe(false), { timeout: 5000 });
      }
    } finally { stop(); store.dispose(); }
  }, 20000);

  test("a remote deletion wins over an offline metadata edit without retry", async () => {
    const { device, t } = await setup();
    const first = device("delete-first");
    const second = device("delete-second");
    await loaded(first);
    await loaded(second);
    const folderId = await first.actions.createFolder("Folder", null);
    const noteId = await first.actions.createNote(folderId);
    await vi.waitFor(() => expect(second.notes$[noteId].remoteId.get()).toBeTruthy());
    second.ready$.set(false);
    await second.actions.updateNote(noteId, { title: "Offline rename" });
    await sleep(600);
    await first.actions.deleteNote(noteId);
    await vi.waitFor(async () => expect((await serverCounts(t)).notes[0].deleted).toBe(true));
    await vi.waitFor(() => expect(first.unsynced$.get()).toBe(false));
    second.ready$.set(true);
    second.syncNow();
    try {
      await vi.waitFor(() => expect(second.unsynced$.get()).toBe(false), { timeout: 5000 });
      await vi.waitFor(() => expect(second.items().some(item => item.kind === "note" && item.note.id === noteId)).toBe(false), { timeout: 5000 });
      expect(second.errors$.get()).toEqual({});
    } finally { first.dispose(); second.dispose(); }
  }, 15000);

  test("a stale pull cannot resurrect an acknowledged deletion", async () => {
    const { device, control } = await setup();
    const store = device("stale-deletion");
    await loaded(store);
    const folderId = await store.actions.createFolder("Folder", null);
    const noteId = await store.actions.createNote(folderId);
    await vi.waitFor(() => expect(store.notes$[noteId].remoteId.get()).toBeTruthy());
    await vi.waitFor(() => expect(store.unsynced$.get()).toBe(false));
    await sleep(200);
    control.holdReads = true;
    store.syncNow();
    await vi.waitFor(() => expect(control.releaseReads.length).toBe(2));
    await store.actions.deleteNote(noteId);
    await vi.waitFor(() => expect(store.unsynced$.get()).toBe(true));
    await vi.waitFor(() => expect(store.unsynced$.get()).toBe(false), { timeout: 5000 });
    const visible: boolean[] = [];
    const stop = observe(() => { visible.push(store.items().some(item => item.kind === "note" && item.note.id === noteId)); });
    try {
      control.holdReads = false;
      control.releaseReads.splice(0).forEach(release => release());
      await sleep(500);
      expect(visible).not.toContain(true);
    } finally { stop(); store.dispose(); }
  }, 15000);

  test("deleted notes stay hidden through acknowledgement and overlapping pulls", async () => {
    const { device } = await setup(150);
    const store = device("deletion");
    await loaded(store);
    const folderId = await store.actions.createFolder("Folder", null);
    const noteId = await store.actions.createNote(folderId);
    await vi.waitFor(() => expect(store.notes$[noteId].remoteId.get()).toBeTruthy(), { timeout: 5000 });
    await vi.waitFor(() => expect(store.unsynced$.get()).toBe(false));
    const visible: boolean[] = [];
    await store.actions.deleteNote(noteId);
    const stop = observe(() => { visible.push(store.items().some(item => item.kind === "note" && item.note.id === noteId)); });
    try {
      store.syncNow();
      await vi.waitFor(() => expect(store.unsynced$.get()).toBe(true));
      await vi.waitFor(() => expect(store.unsynced$.get()).toBe(false), { timeout: 5000 });
      await sleep(1000);
      expect(visible).not.toContain(true);
      store.dispose();
      const reopened = device("deletion");
      await loaded(reopened);
      expect(reopened.items().some(item => item.kind === "note" && item.note.id === noteId)).toBe(false);
      expect(reopened.notes$[noteId].deleted.get()).toBe(true);
      reopened.dispose();
    } finally { stop(); store.dispose(); }
  }, 15000);

  test("creations on one device do not duplicate on the server or the other device", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    const second = device("device-2");
    await loaded(first);
    await loaded(second);

    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "Note" });

    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("Note"), { timeout: 10000 });
    await sleep(1500);

    const { folders, notes } = await serverCounts(t);
    expect(folders.length).toBe(1);
    expect(notes.length).toBe(1);
    expect(Object.keys(second.folders$.peek())).toEqual([folderId]);
    expect(Object.keys(second.notes$.peek())).toEqual([noteId]);
    expect(Object.keys(first.folders$.peek())).toEqual([folderId]);
    expect(Object.keys(first.notes$.peek())).toEqual([noteId]);
  });

  test("interleaved edits from both devices do not duplicate records", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    const second = device("device-2");
    await loaded(first);
    await loaded(second);

    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await vi.waitFor(() => expect(second.notes$[noteId].get()).toBeTruthy(), { timeout: 10000 });

    await second.actions.updateNote(noteId, { title: "From B" });
    const otherFolder = await second.actions.createFolder("From B", null);
    const otherNote = await second.actions.createNote(otherFolder);
    await first.actions.renameFolder(folderId, "Renamed on A");

    await vi.waitFor(async () => {
      const { folders, notes } = await serverCounts(t);
      expect(folders.length).toBe(2);
      expect(notes.length).toBe(2);
    }, { timeout: 10000 });
    await vi.waitFor(() => expect(first.notes$[otherNote].get()).toBeTruthy(), { timeout: 10000 });
    await sleep(2000);

    const { folders, notes } = await serverCounts(t);
    expect(folders.length).toBe(2);
    expect(notes.length).toBe(2);
    expect(Object.keys(first.folders$.peek()).sort()).toEqual([folderId, otherFolder].sort());
    expect(Object.keys(first.notes$.peek()).sort()).toEqual([noteId, otherNote].sort());
    expect(Object.keys(second.folders$.peek()).sort()).toEqual([folderId, otherFolder].sort());
    expect(Object.keys(second.notes$.peek()).sort()).toEqual([noteId, otherNote].sort());
  });

  test("a re-sent edit settles instead of resending after every pull", async () => {
    const { t, device, control } = await setup();
    const first = device("device-1");
    const second = device("device-2", { writeTimeoutMs: 300 });
    await loaded(first);
    await loaded(second);

    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "From device 1" });
    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("From device 1"), { timeout: 10000 });

    // Typed while the tab was closing: remote I/O is gated, Legend still queues the change.
    second.dispose();
    await second.actions.updateNote(noteId, { title: "Typed offline" });
    await sleep(800);

    // On reload the first write times out; Legend retries until the socket answers.
    control.hangWrites = true;
    const reloaded = device("device-2", { writeTimeoutMs: 300 });
    await loaded(reloaded);
    await sleep(800);
    control.hangWrites = false;

    // An unrelated edit on device 1 triggers a pull, and with it the re-send.
    await first.actions.renameFolder(folderId, "Renamed");
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("Typed offline");
    }, { timeout: 10000 });

    // The write is confirmed, so the device stops owing the server anything.
    await vi.waitFor(() => expect(reloaded.unsynced$.get()).toBe(false), { timeout: 10000 });
    await sleep(1500);
    expect(reloaded.unsynced$.get()).toBe(false);
  }, 30000);

  test("offline creations sync once when both devices come back", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    const second = device("device-2");
    await loaded(first);
    await loaded(second);

    first.ready$.set(false);
    first.online$.set(false);
    const folderId = await first.actions.createFolder("Offline folder", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "Offline note" });
    await sleep(800);
    first.ready$.set(true);
    first.online$.set(true);
    first.syncNow();

    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("Offline note"), { timeout: 10000 });
    await sleep(2000);

    const { folders, notes } = await serverCounts(t);
    expect(folders.length).toBe(1);
    expect(notes.length).toBe(1);
    expect(Object.keys(second.folders$.peek())).toEqual([folderId]);
    expect(Object.keys(second.notes$.peek())).toEqual([noteId]);
  });
});
