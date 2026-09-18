// @vitest-environment node
import "fake-indexeddb/auto";
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import type { ConvexReactClient } from "convex/react";
import { when } from "@legendapp/state";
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

// Persisted state (fake IndexedDB) is module-wide, so each test gets its own
// namespace; otherwise a test would load records persisted by an earlier one.
let runCounter = 0;

async function setup() {
  const runId = ++runCounter;
  /** Every device re-pulls when any device writes, like the syncHead subscription. */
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

  // One signed-in user on several devices: the same identity, separate local stores.
  const control = { hangWrites: false };
  function device(name: string, options?: { writeTimeoutMs?: number }): Workspace {
    const backend = t.withIdentity(identity);
    const client = {
      query: (fn: Parameters<typeof backend.query>[0], args: Parameters<typeof backend.query>[1]) => backend.query(fn, args),
      mutation: async (fn: Parameters<typeof backend.mutation>[0], args: Parameters<typeof backend.mutation>[1]) => {
        if (control.hangWrites) return new Promise(() => {});
        const result = await backend.mutation(fn, args);
        for (const notify of [...serverChanged]) notify();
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

describe("multi-device sync", () => {
  test("a second device's edits reach the server and the first device", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    await loaded(first);
    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "From device 1", content: "<p>one</p>" });
    await vi.waitFor(
      async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1),
      { timeout: 5000 },
    );

    const second = device("device-2");
    await loaded(second);
    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("From device 1"), { timeout: 5000 });

    await second.actions.updateNote(noteId, { title: "From device 2", content: "<p>two</p>" });
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("From device 2");
    }, { timeout: 5000 });
    await vi.waitFor(() => expect(first.notes$[noteId].title.get()).toBe("From device 2"), { timeout: 5000 });
  });

  test("a second device still syncs edits after a reload", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    await loaded(first);
    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "From device 1", content: "<p>one</p>" });
    await vi.waitFor(async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1), { timeout: 5000 });

    const second = device("device-2");
    await loaded(second);
    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("From device 1"), { timeout: 5000 });
    second.dispose();

    // Same device, new session: local data and sync metadata come from storage.
    const reloaded = device("device-2");
    await loaded(reloaded);
    await reloaded.actions.updateNote(noteId, { title: "After reload", content: "<p>two</p>" });
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("After reload");
    }, { timeout: 5000 });
  });

  test("a second device syncs edits made while offline", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    await loaded(first);
    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "From device 1", content: "<p>one</p>" });
    await vi.waitFor(async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1), { timeout: 5000 });

    const second = device("device-2");
    await loaded(second);
    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("From device 1"), { timeout: 5000 });

    second.ready$.set(false);
    second.online$.set(false);
    await second.actions.updateNote(noteId, { title: "Written offline", content: "<p>offline</p>" });
    await new Promise(resolve => setTimeout(resolve, 800));
    second.ready$.set(true);
    second.online$.set(true);
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("Written offline");
    }, { timeout: 5000 });
  });

  test("an edit made while the store is shutting down is not lost", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    await loaded(first);
    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "From device 1", content: "<p>one</p>" });
    await vi.waitFor(async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1), { timeout: 5000 });

    const second = device("device-2");
    await loaded(second);
    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("From device 1"), { timeout: 5000 });

    // The tab is closed or backgrounded while the edit is still debounced.
    second.dispose();
    await second.actions.updateNote(noteId, { title: "Typed while closing", content: "<p>closing</p>" });
    await new Promise(resolve => setTimeout(resolve, 800));

    const reopened = device("device-2");
    await loaded(reopened);
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("Typed while closing");
    }, { timeout: 5000 });
  });

  test("a folder and note created while syncing was disabled still reach device 1", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    await loaded(first);
    const shared = await first.actions.createFolder("Shared", null);
    await first.actions.createNote(shared);
    await vi.waitFor(async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1), { timeout: 5000 });

    const second = device("device-2");
    await loaded(second);

    // Created while the store was shutting down: Legend still records it as pending.
    second.dispose();
    const folderId = await second.actions.createFolder("Made on device 2", null);
    const noteId = await second.actions.createNote(folderId);
    await second.actions.updateNote(noteId, { title: "Created on device 2", content: "<p>hi</p>" });
    await new Promise(resolve => setTimeout(resolve, 800));

    const reopened = device("device-2");
    await loaded(reopened);
    await vi.waitFor(async () => {
      const notes = await t.run(ctx => ctx.db.query("notes").collect());
      expect(notes.map(note => note.title).sort()).toEqual(["", "Created on device 2"]);
    }, { timeout: 5000 });
    await vi.waitFor(() => expect(first.notes$[noteId].title.get()).toBe("Created on device 2"), { timeout: 5000 });
  });

  test("a write that never completes is retried instead of hanging forever", async () => {
    const { t, device, control } = await setup();
    const first = device("device-1");
    await loaded(first);
    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await vi.waitFor(async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1), { timeout: 5000 });

    const second = device("device-2", { writeTimeoutMs: 300 });
    await loaded(second);
    await vi.waitFor(() => expect(second.notes$[noteId].get()).toBeTruthy(), { timeout: 5000 });

    // The phone is backgrounded: the request is sent but never answered.
    control.hangWrites = true;
    await second.actions.updateNote(noteId, { title: "Typed on the phone", content: "<p>phone</p>" });
    await new Promise(resolve => setTimeout(resolve, 1500));
    expect((await t.run(ctx => ctx.db.query("notes").collect()))[0].title).toBe("");

    // Back in the foreground with a working connection.
    control.hangWrites = false;
    second.syncNow();
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("Typed on the phone");
    }, { timeout: 5000 });
  });

  test("a refresh does not overwrite a local edit that has not synced yet", async () => {
    const { t, device, control } = await setup();
    const first = device("device-1");
    await loaded(first);
    const folderId = await first.actions.createFolder("Shared", null);
    const noteId = await first.actions.createNote(folderId);
    await first.actions.updateNote(noteId, { title: "From device 1", content: "<p>one</p>" });
    await vi.waitFor(async () => expect((await t.run(ctx => ctx.db.query("notes").collect())).length).toBe(1), { timeout: 5000 });

    const second = device("device-2", { writeTimeoutMs: 300 });
    await loaded(second);
    await vi.waitFor(() => expect(second.notes$[noteId].title.get()).toBe("From device 1"), { timeout: 5000 });

    // Typed as the phone suspends the tab: remote I/O is gated, the edit stays
    // pending locally, and the connection is down when the app comes back.
    second.dispose();
    control.hangWrites = true;
    await second.actions.updateNote(noteId, { title: "Typed on the phone", content: "<p>phone</p>" });
    await new Promise(resolve => setTimeout(resolve, 800));

    const refreshed = device("device-2", { writeTimeoutMs: 300 });
    await loaded(refreshed);
    await new Promise(resolve => setTimeout(resolve, 800));
    expect(refreshed.notes$[noteId].title.get()).toBe("Typed on the phone");

    control.hangWrites = false;
    refreshed.syncNow();
    await vi.waitFor(async () => {
      const [note] = await t.run(ctx => ctx.db.query("notes").collect());
      expect(note.title).toBe("Typed on the phone");
    }, { timeout: 5000 });
  });

  test("a second device can create folders and notes of its own", async () => {
    const { t, device } = await setup();
    const first = device("device-1");
    await loaded(first);
    const second = device("device-2");
    await loaded(second);

    const folderId = await second.actions.createFolder("From device 2", null);
    const noteId = await second.actions.createNote(folderId);
    await second.actions.updateNote(noteId, { title: "Second device note", content: "<p>hi</p>" });

    await vi.waitFor(async () => {
      const notes = await t.run(ctx => ctx.db.query("notes").collect());
      expect(notes.map(note => note.title)).toEqual(["Second device note"]);
    }, { timeout: 5000 });
    await vi.waitFor(() => expect(first.notes$[noteId].title.get()).toBe("Second device note"), { timeout: 5000 });
  });
});
