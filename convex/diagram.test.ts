/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import type { FunctionReturnType } from "convex/server";
import betterAuth from "@convex-dev/better-auth/test";
import { expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { readDiagram } from "./global/diagram_store";
import schema from "./schema";
const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest(schema, modules);
  betterAuth.register(t);
  async function user(email: string) {
    const now = Date.now();
    const record = await t.mutation(components.betterAuth.adapter.create, {
      input: { model: "user", data: { name: email, email, emailVerified: true, createdAt: now, updatedAt: now } },
    });
    const session = await t.mutation(components.betterAuth.adapter.create, {
      input: { model: "session", data: { userId: record._id, token: email, expiresAt: now + 86400000, createdAt: now, updatedAt: now } },
    });
    return t.withIdentity({ subject: record._id, sessionId: session._id });
  }
  const alice = await user("alice@test.invalid");
  const bob = await user("bob@test.invalid");
  const folder = await alice.mutation(api.global.mutations.syncFolderWrite, {
    record: { id: crypto.randomUUID(), name: "Work", parentId: null, writeId: crypto.randomUUID() },
  });
  const note = await alice.mutation(api.global.mutations.syncNoteWrite, {
    record: { id: crypto.randomUUID(), folderId: folder.id, title: "System", templateKey: "diagram", writeId: crypto.randomUUID() },
  });
  const noteId = note.remoteId as Id<"notes">;
  const pull = async (since = 0) => {
    const rows: { key: string; value: string; updatedAt: number }[] = [];
    let cursor: string | null = null;
    do {
      const page: FunctionReturnType<typeof api.global.queries.diagramChanges> = await alice.query(api.global.queries.diagramChanges, { noteId, since, paginationOpts: { numItems: 200, cursor } });
      rows.push(...page.page);
      cursor = page.isDone ? null : page.continueCursor;
    } while (cursor);
    return rows;
  };
  const element = (id: string) => JSON.stringify({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10 });
  return { t, alice, bob, note, noteId, pull, element };
}

test("a diagram holds far more than 1024 keys, and devices pull changes and deletions", async () => {
  vi.useFakeTimers();
  try {
    const { alice, noteId, pull, element } = await setup();
    vi.setSystemTime(1_000_000);
    for (let batch = 0; batch < 6; batch++)
      await alice.mutation(api.note.mutations.writeDiagramValues, {
        noteId, values: Array.from({ length: 200 }, (_, at) => ({ key: `el:${batch}-${at}`, value: element(`${batch}-${at}`) })),
      });
    expect(await pull()).toHaveLength(1200);
    expect(await alice.query(api.note.queries.diagramHead, { noteId })).toBe(1_000_000);

    vi.setSystemTime(2_000_000);
    await alice.mutation(api.note.mutations.writeDiagramValues, { noteId, values: [{ key: "el:0-0", value: "" }, { key: "el:new", value: element("new") }] });
    // A cleared key is pulled as "", so other devices remove it too.
    expect(await pull(2_000_000)).toEqual([
      { key: "el:0-0", value: "", updatedAt: 2_000_000 },
      { key: "el:new", value: element("new"), updatedAt: 2_000_000 },
    ]);
    expect(await alice.query(api.note.queries.diagramHead, { noteId })).toBe(2_000_000);
  } finally {
    vi.useRealTimers();
  }
}, 30_000);

test("only the owner reads or writes a diagram, and only diagram keys are accepted", async () => {
  const { alice, bob, noteId, element } = await setup();
  await expect(bob.mutation(api.note.mutations.writeDiagramValues, { noteId, values: [{ key: "el:x", value: element("x") }] })).rejects.toThrow();
  await expect(bob.query(api.global.queries.diagramChanges, { noteId, since: 0, paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow();
  await expect(alice.mutation(api.note.mutations.writeDiagramValues, { noteId, values: [{ key: "title", value: "x" }] })).rejects.toThrow(/not a diagram key/);
  await expect(alice.mutation(api.note.mutations.writeDiagramValues, {
    noteId, values: Array.from({ length: 201 }, (_, at) => ({ key: `el:${at}`, value: element(String(at)) })),
  })).rejects.toThrow();
});

test("diagram keys sent the old way, as note template values, land in the diagram's rows", async () => {
  const { t, alice, note, noteId, element } = await setup();
  const saved = await alice.mutation(api.global.mutations.syncNoteWrite, {
    record: { id: note.id, writeId: crypto.randomUUID(), templateValues: { "el:a": element("a"), text: "API" } },
  });
  expect(saved.templateValues).toEqual({ text: "API" });
  expect(await t.run(ctx => readDiagram(ctx, noteId))).toEqual({ "el:a": element("a") });
  await alice.mutation(api.global.mutations.syncNoteWrite, { record: { id: note.id, writeId: crypto.randomUUID(), templateValues: { "el:a": "" } } });
  expect(await t.run(ctx => readDiagram(ctx, noteId))).toEqual({});
});

test("the migration moves diagrams out of their notes and can run again", async () => {
  vi.useFakeTimers();
  try {
    const { t, noteId, element } = await setup();
    const legacy = { "el:a": element("a"), "file:f": JSON.stringify({ id: "f", mimeType: "image/png", created: 1, dataURL: "data:image/png;base64,AA" }), "mermaid:m": "flowchart LR", text: "A" };
    await t.run(ctx => ctx.db.patch("notes", noteId, { templateValues: legacy }));
    for (let run = 0; run < 2; run++) {
      await t.mutation(internal.global.migrations.migrateDiagrams, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect((await t.run(ctx => ctx.db.get("notes", noteId)))?.templateValues).toEqual({ text: "A" });
      expect(await t.run(ctx => readDiagram(ctx, noteId))).toEqual(Object.fromEntries(Object.entries(legacy).filter(([key]) => key !== "text")));
    }
  } finally {
    vi.useRealTimers();
  }
});

test("deleting a diagram removes its rows", async () => {
  vi.useFakeTimers();
  try {
    const { t, alice, note, noteId, element } = await setup();
    await alice.mutation(api.note.mutations.writeDiagramValues, {
      noteId, values: Array.from({ length: 150 }, (_, at) => ({ key: `el:${at}`, value: element(String(at)) })),
    });
    await alice.mutation(api.global.mutations.syncNoteWrite, { record: { id: note.id, writeId: crypto.randomUUID(), deleted: true } });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run(ctx => ctx.db.query("diagramValues").collect())).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
}, 30_000);

test("an agent can draw past the old 1000-element limit", async () => {
  const { t, note, noteId } = await setup();
  const ownerId = (await t.run(ctx => ctx.db.get("notes", noteId)))!.ownerId;
  for (let batch = 0; batch < 3; batch++)
    await t.mutation(internal.global.agent_diagram.draw, {
      ownerId, noteId: note.remoteId, elements: Array.from({ length: 400 }, (_, at) => ({ type: "ellipse" as const, x: at * 10, y: batch * 100 })),
    });
  expect(Object.keys(await t.run(ctx => readDiagram(ctx, noteId)))).toHaveLength(1200);
}, 30_000);
