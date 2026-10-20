/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import mcpTest from "@convex-dev/mcp/test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "./_generated/api";
import { mcp } from "./mcp";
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
      "brainstorm_tasks_due", "list_folders", "list_notes", "read_note", "search_notes", "todo_calendar", "transfer_brainstorm_task",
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
});
