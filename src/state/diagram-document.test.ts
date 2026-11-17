// @vitest-environment node
import "fake-indexeddb/auto";
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import type { ConvexReactClient } from "convex/react";
import { when } from "@legendapp/state";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { components } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { openDiagramDocument, type DiagramDocument } from "./diagram-document";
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

const opened: DiagramDocument[] = [];
afterEach(() => { for (const diagram of opened.splice(0)) diagram.close(); });

let run = 0;
async function setup() {
  const id = ++run;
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
  const backend = t.withIdentity({ subject: user._id, sessionId: session._id });
  const control = { offline: false };
  const client = {
    query: (fn: Parameters<typeof backend.query>[0], args: Parameters<typeof backend.query>[1]) =>
      control.offline ? new Promise(() => {}) : backend.query(fn, args),
    mutation: async (fn: Parameters<typeof backend.mutation>[0], args: Parameters<typeof backend.mutation>[1]) => {
      if (control.offline) return new Promise(() => {});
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
  const device = async (name: string) => {
    const store = createWorkspace(client, `${name}-diagram-run${id}`);
    store.ready$.set(true);
    store.online$.set(true);
    store.folders$.get();
    store.notes$.get();
    await when(() => store.folderSync$.isLoaded.get() && store.noteSync$.isLoaded.get());
    return store;
  };
  const open = async (store: Workspace, noteId: string) => {
    const diagram = await openDiagramDocument(client, store, noteId, { timeoutMs: 300 });
    opened.push(diagram);
    await diagram.ready();
    return diagram;
  };
  return { device, open, control };
}

const element = (id: string, text = id) => JSON.stringify({ id, type: "text", text });

test("two devices share a diagram of more than 1024 elements, deletions included", async () => {
  const { device, open } = await setup();
  const first = await device("first");
  const folderId = await first.actions.createFolder("Folder", null);
  const noteId = await first.actions.createNote(folderId, { templateKey: "diagram" });
  await vi.waitFor(() => expect(first.notes$[noteId].remoteId.get()).toBeTruthy());

  const a = await open(first, noteId);
  a.write(Object.fromEntries(Array.from({ length: 1100 }, (_, at) => [`el:${at}`, element(String(at))])));
  await vi.waitFor(() => expect(a.status$.pending.get()).toBe(false), { timeout: 10_000 });

  const second = await device("second");
  await vi.waitFor(() => expect(second.notes$[noteId].remoteId.get()).toBeTruthy());
  const b = await open(second, noteId);
  expect(Object.keys(b.read())).toHaveLength(1100);

  b.write({ "el:0": "", "el:1": element("1", "edited") });
  await vi.waitFor(() => {
    const values = a.read();
    expect(values["el:0"]).toBeUndefined();
    expect(values["el:1"]).toBe(element("1", "edited"));
  }, { timeout: 10_000 });
}, 30_000);

test("edits made offline survive reopening and win over what the server had", async () => {
  const { device, open, control } = await setup();
  const first = await device("first");
  const folderId = await first.actions.createFolder("Folder", null);
  const noteId = await first.actions.createNote(folderId, { templateKey: "diagram" });
  await vi.waitFor(() => expect(first.notes$[noteId].remoteId.get()).toBeTruthy());
  const a = await open(first, noteId);
  a.write({ "el:box": element("box", "server") });
  await vi.waitFor(() => expect(a.status$.pending.get()).toBe(false), { timeout: 10_000 });

  control.offline = true;
  a.write({ "el:box": element("box", "offline") });
  await new Promise(resolve => setTimeout(resolve, 50));
  a.close();

  // Reopened from this device's storage, the unsent edit is still there and still pending.
  control.offline = false;
  const again = await open(first, noteId);
  expect(again.read()["el:box"]).toBe(element("box", "offline"));
  await vi.waitFor(() => expect(again.status$.pending.get()).toBe(false), { timeout: 10_000 });

  const second = await device("second");
  await vi.waitFor(() => expect(second.notes$[noteId].remoteId.get()).toBeTruthy());
  expect((await open(second, noteId)).read()["el:box"]).toBe(element("box", "offline"));
}, 30_000);
