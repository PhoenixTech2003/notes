// @vitest-environment node
import "fake-indexeddb/auto";
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import type { ConvexReactClient } from "convex/react";
import { observe, when } from "@legendapp/state";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { components } from "../../convex/_generated/api";
import * as A from "@automerge/automerge";
import { openNoteDocument, type NoteDocumentSession } from "./note-document";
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
  const control = { hangWrites: false, loseAcknowledgement: false };
  const clients = new Map<Workspace, ConvexReactClient>();
  function device(name: string, options?: { writeTimeoutMs?: number }): Workspace {
    const backend = t.withIdentity(identity);
    const client = {
      query: (fn: Parameters<typeof backend.query>[0], args: Parameters<typeof backend.query>[1]) => backend.query(fn, args),
      mutation: async (fn: Parameters<typeof backend.mutation>[0], args: Parameters<typeof backend.mutation>[1]) => {
        if (control.hangWrites) return new Promise(() => {});
        const result = await backend.mutation(fn, args);
        for (const notify of [...serverChanged]) notify();
        if (control.loseAcknowledgement) return new Promise(() => {});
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
    clients.set(store, client);
    return store;
  }
  return { t, device, control, clients };
}

const loaded = (store: Workspace) =>
  when(() => store.folderSync$.isLoaded.get() && store.noteSync$.isLoaded.get());


const sessions: NoteDocumentSession[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map(session => session.close())); });
const seed = A.save(A.change(A.init<{ body: string }>({ actor: "00000000000000000000000000000000" }), { time: 0 }, d => { d.body = "Hello world"; }));
async function editor(env: Awaited<ReturnType<typeof setup>>, store: Workspace, noteId: string) {
  const session = await openNoteDocument(env.clients.get(store)!, store, noteId, seed, { timeoutMs: 200, render: doc => `<p>${doc.body}</p>` });
  sessions.push(session);
  return session;
}
async function pair() {
  const env = await setup();
  const first = env.device("first");
  await loaded(first);
  const folderId = await first.actions.createFolder("Folder", null);
  const noteId = await first.actions.createNote(folderId);
  await vi.waitFor(() => expect(first.notes$[noteId].remoteId.get()).toBeTruthy());
  const second = env.device("second");
  await loaded(second);
  const a = await editor(env, first, noteId);
  const b = await editor(env, second, noteId);
  return { env, first, second, a, b, noteId };
}
describe("Automerge note sync", () => {
  test("shows one continuous sync cycle and stays settled after an edit", async () => {
    const { a } = await pair();
    await new Promise(resolve => setTimeout(resolve, 2500));
    const states: boolean[] = [];
    const stop = observe(() => {
      const busy = a.status$.pending.get() || a.status$.saving.get();
      if (states.at(-1) !== busy) states.push(busy);
    });
    try {
      a.handle.change(d => A.splice(d, ["body"], 0, 0, "Edited "));
      await new Promise(resolve => setTimeout(resolve, 5000));
      expect(states).toEqual([false, true, false]);
    } finally { stop(); }
  }, 15000);

  test("merges edits made independently offline", async () => {
    const { first, second, a, b } = await pair();
    first.ready$.set(false); second.ready$.set(false);
    a.handle.change(d => A.splice(d, ["body"], 0, 0, "A "));
    b.handle.change(d => A.splice(d, ["body"], 11, 0, " B"));
    await new Promise(resolve => setTimeout(resolve, 500));
    first.ready$.set(true); second.ready$.set(true);
    await vi.waitFor(() => {
      expect(a.handle.doc()!.body).toBe("A Hello world B");
      expect(b.handle.doc()!.body).toBe("A Hello world B");
      expect(a.status$.pending.get()).toBe(false);
      expect(b.status$.pending.get()).toBe(false);
    }, { timeout: 10000 });
  }, 15000);

  test("recovers after a committed write loses its acknowledgement", async () => {
    const { env, a, b } = await pair();
    env.control.loseAcknowledgement = true;
    a.handle.change(d => A.splice(d, ["body"], 0, 0, "First "));
    await vi.waitFor(() => expect(b.handle.doc()!.body).toBe("First Hello world"), { timeout: 5000 });
    a.handle.change(d => A.splice(d, ["body"], d.body.length, 0, " later"));
    env.control.loseAcknowledgement = false;
    await vi.waitFor(() => {
      expect(b.handle.doc()!.body).toBe("First Hello world later");
      expect(a.status$.pending.get()).toBe(false);
      expect(a.status$.error.get()).toBe("");
    }, { timeout: 10000 });
  }, 15000);

  test("persists offline edits through reopening", async () => {
    const { env, first, a, b, noteId } = await pair();
    first.ready$.set(false);
    a.handle.change(d => A.splice(d, ["body"], 0, 0, "Offline "));
    await a.close();
    const reopened = await editor(env, first, noteId);
    expect(reopened.handle.doc()!.body).toBe("Offline Hello world");
    first.ready$.set(true);
    await vi.waitFor(() => expect(b.handle.doc()!.body).toBe("Offline Hello world"), { timeout: 10000 });
  }, 15000);

  test("manual save keeps edits local until Save", async () => {
    const { a, b } = await pair();
    a.autosave$.set(false);
    a.handle.change(d => A.splice(d, ["body"], 0, 0, "Draft "));
    await new Promise(resolve => setTimeout(resolve, 1200));
    expect(b.handle.doc()!.body).toBe("Hello world");
    a.save();
    await vi.waitFor(() => expect(b.handle.doc()!.body).toBe("Draft Hello world"), { timeout: 10000 });
  }, 15000);
});
