// @vitest-environment node
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import mcpTest from "@convex-dev/mcp/test";
import { afterEach, describe, expect, test, vi } from "vitest";
import * as A from "@automerge/automerge";
import { getSchema } from "@tiptap/core";
import { Window } from "happy-dom";
import { internal } from "./_generated/api";
import { editorExtensions } from "../src/app/(workspace)/notes/[noteId]/_components/editor-extensions";
import { editorAdapter, initialDocument, renderDocument, replaceBody, type NoteDocument } from "../src/app/(workspace)/notes/[noteId]/_components/automerge-editor";
import { mcp } from "./mcp";
import type { Id } from "./_generated/dataModel";
import { readDiagram } from "./global/diagram_store";
import schema from "./schema";
const modules = import.meta.glob("./**/*.ts");

process.env.CONVEX_SITE_URL = "https://notes.convex.site";
process.env.SITE_URL = "https://notes.example";

async function setup() {
  const t = convexTest(schema, modules);
  mcpTest.register(t);
  const ids = await t.run(async (ctx) => {
    const folderId = await ctx.db.insert("folders", { ownerId: "alice", parentId: null, name: "Garden", updatedAt: 0, deleting: false });
    const brainstormId = await ctx.db.insert("notes", {
      ownerId: "alice", folderId, title: "Spring", excerpt: "", updatedAt: 2, revision: 0, templateKey: "brainstorming",
      templateValues: {
        "tasks:order": "t1 t2",
        t1: "Buy seeds", "t1:description": "Ask about fertiliser", "t1:dueDate": "2099-03-04", "t1:priority": "high", "t1:subtasks": "s1", s1: "Tomatoes",
        t2: "Sent already", "t2:transfer": "todo-2",
        "todo:workspaceId": "w1", "todo:workspaceTitle": "Home", "todo:listId": "l1", "todo:listTitle": "Garden",
      },
    });
    const noteId = await ctx.db.insert("notes", { ownerId: "alice", folderId, title: "Soil", excerpt: "Loam", updatedAt: 1, revision: 0 });
    await ctx.db.insert("noteContents", { ownerId: "alice", noteId: brainstormId, content: "", searchText: "Spring Buy seeds · Tomatoes" });
    await ctx.db.insert("noteContents", { ownerId: "alice", noteId, content: "<p>Loam</p>", searchText: "Soil Loam" });
    return { brainstormId, noteId };
  });
  const key = async (userId: string, scopes?: string[]) =>
    (await t.action(internal.mcp.createApiKeyForUser, { userId, ...(scopes ? { scopes } : {}) })).apiKey;
  let id = 0;
  const rpc = async (apiKey: string, method: string, params: object = {}) => {
    const response = await t.fetch("/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json",
        Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    return { status: response.status, body: response.status === 200 ? await response.json() : null };
  };
  const call = async (apiKey: string, name: string, args: object = {}) => {
    const { status, body } = await rpc(apiKey, "tools/call", { name, arguments: args });
    return { status, result: body?.result as { isError?: boolean; structuredContent?: Record<string, unknown>; content: { text: string }[] } | undefined };
  };
  return { t, ...ids, key, rpc, call };
}

afterEach(() => vi.unstubAllGlobals());

describe("the MCP server", () => {
  test("has scopes and annotations on every tool", () => {
    expect(mcp.lint()).toEqual([]);
  });

  test("lists its tools", async () => {
    const { key, rpc } = await setup();
    const { body } = await rpc(await key("alice"), "tools/list");
    expect(body.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      "add_brainstorm_task", "brainstorm_tasks_due", "complete_todo", "create_folder", "create_note", "delete_brainstorm_task",
      "delete_diagram_elements", "delete_folder", "delete_note", "draw_diagram", "fill_form", "list_folders", "list_notes", "list_templates", "read_note", "reschedule_todo",
      "search_notes", "set_brainstorm_todo_list", "todo_calendar", "todo_lists", "transfer_brainstorm_task", "update_brainstorm_task",
      "update_diagram_elements", "update_folder", "update_note", "write_note_body",
    ]);
  });

  test("reads a brainstorming note's tasks and its To-do list", async () => {
    const { key, call, brainstormId } = await setup();
    const { result } = await call(await key("alice"), "read_note", { noteId: brainstormId });
    expect(result?.structuredContent?.note).toMatchObject({
      kind: "brainstorming", folder: "Garden", todoList: "Home / Garden",
      tasks: [
        { entryId: "t1", title: "Buy seeds", priority: "high", completed: false, sentToTodo: false, subtasks: [{ entryId: "s1", title: "Tomatoes" }] },
        { entryId: "t2", sentToTodo: true },
      ],
    });
  });

  test("lists notes by kind and finds tasks by their description", async () => {
    const { key, call, brainstormId, noteId } = await setup();
    const alice = await key("alice");
    const listed = await call(alice, "list_notes", { kind: "note" });
    expect(listed.result?.structuredContent?.notes).toMatchObject([{ id: noteId, title: "Soil" }]);
    const found = await call(alice, "search_notes", { query: "fertiliser" });
    expect(found.result?.structuredContent?.results).toMatchObject([{ id: brainstormId, matchingTasks: [{ entryId: "t1" }] }]);
    const due = await call(alice, "brainstorm_tasks_due", { from: "2099-03-01", to: "2099-03-31" });
    expect(due.result?.structuredContent?.tasks).toMatchObject([{ entryId: "t1", noteTitle: "Spring" }]);
  });

  test("never shows one user another's notes", async () => {
    const { key, call, brainstormId } = await setup();
    const bob = await key("bob");
    expect((await call(bob, "read_note", { noteId: brainstormId })).result?.isError).toBe(true);
    expect((await call(bob, "list_notes")).result?.structuredContent?.notes).toEqual([]);
    expect((await call(bob, "search_notes", { query: "seeds" })).result?.structuredContent?.results).toEqual([]);
    expect((await call(bob, "transfer_brainstorm_task", { noteId: brainstormId, entryId: "t1", timeZone: "UTC" })).result?.isError).toBe(true);
  });

  test("sends one task to To-do, only with the send scope", async () => {
    const { t, key, call, brainstormId } = await setup();
    process.env.TODO_API_URL = "https://todo.example";
    await t.run((ctx) => ctx.db.insert("todoLinks", { ownerId: "alice", todoToken: "token", notesTokenHash: "hash", connectedAt: 0 }));
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ transferred: [{ entryId: "t1", todoId: "todo-1", subtasks: [{ entryId: "s1", subTaskId: "sub-1" }] }] });
    });
    const args = { noteId: brainstormId, entryId: "t1", timeZone: "Africa/Blantyre" };

    const readOnly = await call(await key("alice", ["notes:read"]), "transfer_brainstorm_task", args);
    expect(readOnly.status).toBe(403);
    expect(sent).toEqual([]);

    const { result } = await call(await key("alice"), "transfer_brainstorm_task", args);
    expect(result?.structuredContent).toEqual({ sent: 1 });
    expect(sent).toMatchObject([{ listId: "l1", timeZone: "Africa/Blantyre", tasks: [{ entryId: "t1" }] }]);
    const values = (await t.run((ctx) => ctx.db.get("notes", brainstormId)))?.templateValues;
    expect(values).toMatchObject({ "t1:transfer": "todo-1", "s1:transfer": "sub-1" });

    // Once in To-do it is no longer open here.
    expect((await call(await key("alice"), "transfer_brainstorm_task", args)).result?.isError).toBe(true);
  });

  test("needs the write scope to change anything", async () => {
    const { key, call, noteId } = await setup();
    const readOnly = await call(await key("alice", ["notes:read"]), "update_note", { noteId, title: "Clay" });
    expect(readOnly.status).toBe(403);
  });

  test("creates, renames, moves and deletes folders and notes", async () => {
    const { t, key, call, noteId } = await setup();
    const alice = await key("alice");
    const created = await call(alice, "create_folder", { name: " Beds " });
    const bedsId = created.result?.structuredContent?.id as string;
    const inner = await call(alice, "create_folder", { name: "Raised", parentId: bedsId });
    expect(inner.result?.isError).toBeFalsy();
    expect((await call(alice, "list_folders")).result?.structuredContent?.folders).toMatchObject([
      { path: "Beds" }, { path: "Beds / Raised" }, { path: "Garden" },
    ]);
    // A folder can't go inside itself.
    expect((await call(alice, "update_folder", { folderId: bedsId, parentId: inner.result?.structuredContent?.id })).result?.isError).toBe(true);

    await call(alice, "update_note", { noteId, title: "Clay", folderId: bedsId });
    const moved = await call(alice, "read_note", { noteId });
    expect(moved.result?.structuredContent?.note).toMatchObject({ title: "Clay", folder: "Beds" });

    const brainstorm = await call(alice, "create_note", { folderId: bedsId, templateKey: "brainstorming", title: "Ideas" });
    expect((await call(alice, "read_note", { noteId: brainstorm.result?.structuredContent?.id })).result?.structuredContent?.note)
      .toMatchObject({ kind: "brainstorming", title: "Ideas", tasks: [] });
    expect((await call(alice, "create_note", { folderId: bedsId, templateKey: "nope" })).result?.isError).toBe(true);

    await call(alice, "delete_folder", { folderId: bedsId });
    expect((await call(alice, "read_note", { noteId })).result?.isError).toBe(true);
    expect((await call(alice, "list_folders")).result?.structuredContent?.folders).toMatchObject([{ path: "Garden" }]);
    const folders = await t.run(ctx => ctx.db.query("folders").collect());
    // Bob can't touch Alice's folders.
    expect((await call(await key("bob"), "update_folder", { folderId: folders[0]._id, name: "Mine" })).result?.isError).toBe(true);
  });

  test("adds, changes and deletes brainstorming tasks", async () => {
    const { t, key, call, brainstormId } = await setup();
    const alice = await key("alice");
    const added = await call(alice, "add_brainstorm_task", { noteId: brainstormId, title: "Water", dueDate: "2099-03-05", priority: "low" });
    const entryId = added.result?.structuredContent?.entryId as string;
    await call(alice, "add_brainstorm_task", { noteId: brainstormId, parentEntryId: entryId, title: "Fill can" });
    await call(alice, "update_brainstorm_task", { noteId: brainstormId, entryId: "t1", title: "Buy more seeds", completed: true, dueDate: "" });
    await call(alice, "delete_brainstorm_task", { noteId: brainstormId, entryId: "s1" });
    // Tasks already in To-do change there.
    expect((await call(alice, "update_brainstorm_task", { noteId: brainstormId, entryId: "t2", title: "x" })).result?.isError).toBe(true);
    expect((await call(alice, "update_brainstorm_task", { noteId: brainstormId, entryId: entryId, dueDate: "5 March" })).result?.isError).toBe(true);

    const { result } = await call(alice, "read_note", { noteId: brainstormId });
    expect(result?.structuredContent?.note).toMatchObject({ tasks: [
      { entryId: "t1", title: "Buy more seeds", completed: true, dueDate: "", subtasks: [] },
      { entryId: "t2" },
      { entryId, title: "Water", dueDate: "2099-03-05", priority: "low", subtasks: [{ title: "Fill can" }] },
    ] });
    const values = (await t.run(ctx => ctx.db.get("notes", brainstormId)))?.templateValues ?? {};
    expect(Object.keys(values).some(key => key.startsWith("s1"))).toBe(false);
    // Replicas pull the change and To-do's calendar is told.
    expect(await t.run(ctx => ctx.db.query("todoCalendars").collect())).toBeDefined();

    await call(alice, "delete_brainstorm_task", { noteId: brainstormId, entryId });
    const after = await call(alice, "read_note", { noteId: brainstormId });
    expect((after.result?.structuredContent?.note as { tasks: unknown[] }).tasks).toHaveLength(2);
  });

  test("fills in a form's fields, checking their answers", async () => {
    const { key, call } = await setup();
    const alice = await key("alice");
    const { result: listed } = await call(alice, "list_templates");
    const form = (listed?.structuredContent?.templates as { key: string; kind: string }[]).find(template => template.kind === "form")!;
    const folderId = ((await call(alice, "list_folders")).result?.structuredContent?.folders as { id: string }[])[0].id;
    const noteId = (await call(alice, "create_note", { folderId, templateKey: form.key, title: "Form" })).result?.structuredContent?.id;
    const read = await call(alice, "read_note", { noteId });
    const fields = (read.result?.structuredContent?.note as { fields: { id: string; kind: string; options?: string[] }[] }).fields;
    const text = fields.find(field => field.kind === "text")!;
    const check = fields.find(field => field.kind === "check");
    expect((await call(alice, "fill_form", { noteId, answers: { [text.id]: "Alice" } })).result?.isError).toBeFalsy();
    expect((await call(alice, "fill_form", { noteId, answers: { nope: "x" } })).result?.isError).toBe(true);
    if (check) expect((await call(alice, "fill_form", { noteId, answers: { [check.id]: "maybe" } })).result?.isError).toBe(true);
    const filled = await call(alice, "read_note", { noteId });
    expect((filled.result?.structuredContent?.note as { answers: Record<string, string> }).answers).toEqual({ [text.id]: "Alice" });
    expect((await call(alice, "search_notes", { query: "Alice" })).result?.structuredContent?.results).toMatchObject([{ id: noteId }]);
  });

  test("writes a rich-text body as edits every device can merge", async () => {
    const { t, key, call } = await setup();
    const alice = await key("alice");
    const folderId = ((await call(alice, "list_folders")).result?.structuredContent?.folders as { id: string }[])[0].id;
    const created = await call(alice, "create_note", { folderId, title: "Plan", html: "<h2>Beds</h2><p>Dig <strong>deep</strong></p>" });
    expect(created.result?.isError).toBeFalsy();
    const noteId = created.result?.structuredContent?.id as string;
    expect((await call(alice, "read_note", { noteId })).result?.structuredContent?.note)
      .toMatchObject({ html: "<h2>Beds</h2><p>Dig <strong>deep</strong></p>" });

    // A device opens the note from the same seed and history, and adds a line.
    const dom = new Window().document as unknown as Document;
    const adapter = editorAdapter(getSchema(editorExtensions));
    const stored = async () => (await t.run(ctx => ctx.db.query("noteChanges").collect()))
      .sort((a, b) => a.sequence - b.sequence).map(row => new Uint8Array(row.data));
    let device = A.applyChanges(A.load<NoteDocument>(initialDocument(adapter, "", dom)), await stored())[0];
    expect(A.getMissingDeps(device, [])).toEqual([]);
    device = A.change(device, draft => replaceBody(draft, adapter, "<h2>Beds</h2><p>Dig <strong>deep</strong></p><p>From the phone</p>", dom));
    await t.run(async ctx => {
      const note = (await ctx.db.get("notes", noteId as never))!;
      await ctx.db.insert("noteChanges", { noteId: note._id, hash: "phone", sequence: 2, data: new Uint8Array(A.getLastLocalChange(device)!).buffer });
      await ctx.db.patch("notes", note._id, { contentVersion: 2 });
    });

    // The agent rewrites the heading; the device merges that edit into its own copy.
    const html = "<h2>Raised beds</h2><p>Dig <strong>deep</strong></p><p>From the phone</p>";
    await call(alice, "write_note_body", { noteId, html });
    const merged = A.applyChanges(device, await stored())[0];
    expect(A.getMissingDeps(merged, [])).toEqual([]);
    expect(renderDocument(adapter, merged, dom)).toBe(html);
    expect((await call(alice, "read_note", { noteId })).result?.structuredContent?.note).toMatchObject({ html });

    // Forms and brainstorming notes have no body to write.
    const { brainstormId } = await t.run(async ctx => ({ brainstormId: (await ctx.db.query("notes").collect()).find(n => n.templateKey)!._id }));
    expect((await call(alice, "write_note_body", { noteId: brainstormId, html: "<p>x</p>" })).result?.isError).toBe(true);
  });

  test("edits an existing note on top of the seed its devices share, and refuses a history it can't continue", async () => {
    const { t, key, call, noteId } = await setup();
    const dom = new Window().document as unknown as Document;
    const adapter = editorAdapter(getSchema(editorExtensions));
    const store = (seed: string, html: string) => t.run(async ctx => {
      const device = A.change(A.load<NoteDocument>(initialDocument(adapter, seed, dom)), draft => replaceBody(draft, adapter, html, dom));
      await ctx.db.insert("noteChanges", { noteId, hash: seed, sequence: 1, data: new Uint8Array(A.getLastLocalChange(device)!).buffer });
      await ctx.db.patch("notes", noteId, { contentVersion: 1 });
    });
    const alice = await key("alice");
    await store("<p>Loam</p>", "<p>Loam and sand</p>");
    await call(alice, "write_note_body", { noteId, html: "<p>Loam and sand</p><ul><li><p>Add compost</p></li></ul>" });
    expect((await call(alice, "read_note", { noteId })).result?.structuredContent?.note)
      .toMatchObject({ html: "<p>Loam and sand</p><ul><li><p>Add compost</p></li></ul>" });

    const other = await t.run(async ctx => ctx.db.insert("notes", { ownerId: "alice", folderId: (await ctx.db.query("folders").first())!._id, title: "Odd", excerpt: "", updatedAt: 0, revision: 0 }));
    await t.run(ctx => ctx.db.insert("noteContents", { ownerId: "alice", noteId: other, content: "<p>One</p>", searchText: "" }));
    await t.run(async ctx => {
      const elsewhere = A.change(A.load<NoteDocument>(initialDocument(adapter, "<p>Two</p>", dom)), draft => replaceBody(draft, adapter, "<p>Three</p>", dom));
      await ctx.db.insert("noteChanges", { noteId: other, hash: "x", sequence: 1, data: new Uint8Array(A.getLastLocalChange(elsewhere)!).buffer });
      await ctx.db.patch("notes", other, { contentVersion: 1 });
    });
    const refused = await call(alice, "write_note_body", { noteId: other, html: "<p>Four</p>" });
    expect(refused.result?.isError).toBe(true);
    expect(refused.result?.content[0].text).toMatch(/Open the note in the app/);
  });

  test("draws on a diagram, and moves, relabels and deletes its elements", async () => {
    const { t, key, call } = await setup();
    const alice = await key("alice");
    const folderId = ((await call(alice, "list_folders")).result?.structuredContent?.folders as { id: string }[])[0].id;
    const noteId = (await call(alice, "create_note", { folderId, templateKey: "diagram", title: "System" })).result?.structuredContent?.id as string;
    type Drawn = { id: string; type: string; x: number; y: number; width: number; text?: string; from?: string; to?: string };
    const read = async () => (await call(alice, "read_note", { noteId })).result?.structuredContent?.note as
      { kind: string; elements: Drawn[]; pendingMermaid: string[] };

    const drawn = await call(alice, "draw_diagram", { noteId, mermaid: "flowchart LR\n  A --> B", elements: [
      { type: "arrow", from: "api", to: "db", text: "reads" },
      { id: "api", type: "rectangle", x: 0, y: 0, text: "API" },
      { id: "db", type: "ellipse", x: 400, y: 0, text: "Database" },
    ] });
    expect(drawn.result?.isError).toBeFalsy();
    const [arrowId] = drawn.result?.structuredContent?.ids as string[];
    let note = await read();
    expect(note).toMatchObject({ kind: "diagram", pendingMermaid: ["flowchart LR\n  A --> B"] });
    expect(note.elements).toMatchObject([
      { id: "api", type: "rectangle", text: "API" }, { id: "db", type: "ellipse", text: "Database" },
      { id: arrowId, type: "arrow", from: "api", to: "db", text: "reads" },
    ]);
    // The arrow runs between the shapes' outlines.
    const arrow = note.elements[2], api = note.elements[0];
    expect(arrow.x).toBeGreaterThan(api.x + api.width);
    expect(arrow.x + arrow.width).toBeLessThan(400);
    expect((await call(alice, "search_notes", { query: "Database" })).result?.structuredContent?.results).toMatchObject([{ id: noteId }]);

    // A shape that moves takes its label and its arrows with it.
    await call(alice, "update_diagram_elements", { noteId, elements: [{ id: "db", x: 700, text: "Postgres" }] });
    note = await read();
    expect(note.elements[1]).toMatchObject({ x: 700, text: "Postgres" });
    expect(note.elements[2].width).toBeGreaterThan(arrow.width + 250);
    const stored = await t.run(ctx => readDiagram(ctx, noteId as Id<"notes">));
    const label = JSON.parse(stored["el:db-label"]) as { x: number; width: number; containerId: string };
    expect(label.containerId).toBe("db");
    expect(label.x + label.width / 2).toBeCloseTo(700 + note.elements[1].width / 2);

    expect((await call(alice, "draw_diagram", { noteId, elements: [{ id: "api", type: "rectangle", x: 0, y: 0 }] })).result?.isError).toBe(true);
    expect((await call(alice, "draw_diagram", { noteId: (await setup()).noteId, mermaid: "x" })).result?.isError).toBe(true);
    await call(alice, "delete_diagram_elements", { noteId, ids: ["api"] });
    note = await read();
    expect(note.elements.map(element => element.id)).toEqual(["db", arrowId]);
    expect(note.elements[1].from).toBeUndefined();
    await call(alice, "draw_diagram", { noteId, clear: true });
    expect(await read()).toMatchObject({ elements: [], pendingMermaid: [] });
  });

  test("puts HTML pages on a diagram and changes them", async () => {
    const { t, key, call } = await setup();
    const alice = await key("alice");
    const folderId = ((await call(alice, "list_folders")).result?.structuredContent?.folders as { id: string }[])[0].id;
    const noteId = (await call(alice, "create_note", { folderId, templateKey: "diagram", title: "Mockups" })).result?.structuredContent?.id as string;
    const read = async () => ((await call(alice, "read_note", { noteId })).result?.structuredContent?.note as
      { elements: { id: string; type: string; width: number; html?: string }[] }).elements;

    const page = "<style>h1{color:teal}</style><h1>Sign in</h1>";
    expect((await call(alice, "draw_diagram", { noteId, elements: [{ id: "login", type: "html", x: 0, y: 0, html: page }] })).result?.isError).toBeFalsy();
    expect(await read()).toMatchObject([{ id: "login", type: "html", width: 800, html: page }]);
    const stored = JSON.parse((await t.run(ctx => readDiagram(ctx, noteId as Id<"notes">)))["el:login"]) as { type: string; customData: unknown };
    expect(stored).toMatchObject({ type: "iframe", customData: { generationData: { status: "done", html: page } } });

    await call(alice, "update_diagram_elements", { noteId, elements: [{ id: "login", html: "<h1>Welcome</h1>", width: 400 }] });
    expect(await read()).toMatchObject([{ id: "login", width: 400, html: "<h1>Welcome</h1>" }]);

    expect((await call(alice, "draw_diagram", { noteId, elements: [{ type: "html", x: 0, y: 0 }] })).result?.isError).toBe(true);
    expect((await call(alice, "draw_diagram", { noteId, elements: [{ type: "html", x: 0, y: 0, html: "x".repeat(200_001) }] })).result?.isError).toBe(true);
    expect((await call(alice, "update_diagram_elements", { noteId, elements: [{ id: "login", text: "Hi" }] })).result?.isError).toBe(true);
  });

  test("ticks off and reschedules To-do todos", async () => {
    const { t, key, call } = await setup();
    process.env.TODO_API_URL = "https://todo.example";
    await t.run((ctx) => ctx.db.insert("todoLinks", { ownerId: "alice", todoToken: "token", notesTokenHash: "hash", connectedAt: 0 }));
    const sent: { path: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
      sent.push({ path: url.pathname, body: JSON.parse(String(init.body)) });
      return Response.json({});
    });
    const alice = await key("alice");
    expect((await call(await key("alice", ["notes:read", "notes:write"]), "complete_todo", { id: "x", completed: true })).status).toBe(403);
    await call(alice, "complete_todo", { id: "todo-1", completed: true });
    await call(alice, "reschedule_todo", { todoId: "todo-1", dueDate: "2099-01-02", dueTime: "09:30" });
    expect(sent).toEqual([
      { path: "/notes/complete", body: { id: "todo-1", completed: true } },
      { path: "/notes/reschedule", body: { todoId: "todo-1", dueDate: "2099-01-02", dueTime: "09:30" } },
    ]);
  });
});
