// @vitest-environment happy-dom
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { internal } from "../../../convex/_generated/api";
import schema from "../../../convex/schema";
import { readDiagram } from "../../../convex/global/diagram_store";
import { readElements } from "./diagram";

const modules = import.meta.glob("../../../convex/**/*.ts");

test("what an agent draws is a scene Excalidraw accepts as it is", async () => {
  // happy-dom has no canvas; Excalidraw only asks it to measure text here.
  HTMLCanvasElement.prototype.getContext = (() => ({ filter: "", font: "", measureText: (text: string) => ({ width: text.length * 11 }) })) as never;
  const { restoreElements } = await import("@excalidraw/excalidraw");

  const t = convexTest(schema, modules);
  const noteId = await t.run(async (ctx) => {
    const folderId = await ctx.db.insert("folders", { ownerId: "alice", parentId: null, name: "Work", updatedAt: 0, deleting: false });
    const id = await ctx.db.insert("notes", { ownerId: "alice", folderId, title: "System", excerpt: "", updatedAt: 0, revision: 0, templateKey: "diagram" });
    await ctx.db.insert("noteContents", { ownerId: "alice", noteId: id, content: "", searchText: "" });
    return id;
  });
  const draw = (elements: object[]) => t.mutation(internal.global.agent_diagram.draw, { ownerId: "alice", noteId, elements: elements as never });
  await draw([
    { id: "api", type: "rectangle", x: 0, y: 0, text: "API" },
    { id: "db", type: "diamond", x: 400, y: 200, text: "Database" },
    { id: "calls", type: "arrow", from: "api", to: "db", text: "reads" },
    { type: "text", x: 0, y: 300, text: "Notes\non the side" },
  ]);
  // A second call draws above the first, wherever the first one's indices ended.
  await draw(Array.from({ length: 70 }, (_, at) => ({ type: "ellipse", x: at * 200, y: 600 })));

  const values = await t.run((ctx) => readDiagram(ctx, noteId));
  const stored = readElements(values);
  const restored = restoreElements(stored as never, null, { repairBindings: true, refreshDimensions: true });
  expect(restored).toHaveLength(77);
  // Nothing was dropped, reordered or re-indexed, and the bindings were kept.
  expect(restored.map(({ id, index }) => [id, index])).toEqual(stored.map(({ id, index }) => [id, index]));
  expect(new Set(stored.map(({ index }) => index)).size).toBe(77);
  expect(restored.find(({ id }) => id === "calls")).toMatchObject({ startBinding: { elementId: "api" }, endBinding: { elementId: "db" } });
  expect(restored.find(({ id }) => id === "api")?.boundElements).toEqual([{ type: "text", id: "api-label" }, { type: "arrow", id: "calls" }]);
  expect(restored.find(({ id }) => id === "calls-label")).toMatchObject({ containerId: "calls", text: "reads" });
  // Loading Excalidraw takes a few seconds.
}, 30_000);
