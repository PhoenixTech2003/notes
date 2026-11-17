import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { ELEMENT, FILE, MAX_VALUE_CHARS, MERMAID, MERMAID_ERROR, TEXT } from "../../src/lib/templates/diagram";

/**
 * A diagram's keys live in `diagramValues`, one row per key, except `text`,
 * which stays in the note's template values for search and excerpts.
 */
export const diagramRow = v.object({ key: v.string(), value: v.string(), updatedAt: v.number() });
export const diagramEntry = v.object({ key: v.string(), value: v.string() });
export const MAX_BATCH = 200;

const PREFIXES = [ELEMENT, FILE, MERMAID, MERMAID_ERROR];
export const isDiagramKey = (key: string) => PREFIXES.some(prefix => key.startsWith(prefix));

/** The diagram's live keys, without `text`. */
export async function readDiagram(ctx: QueryCtx, noteId: Id<"notes">) {
  const values: Record<string, string> = {};
  for await (const row of ctx.db.query("diagramValues").withIndex("by_noteId_and_key", q => q.eq("noteId", noteId)))
    if (row.value) values[row.key] = row.value;
  return values;
}

/** Merges `patch` into the diagram's rows; "" clears a key but keeps its row as a tombstone. `text` is the caller's to write. */
export async function writeDiagram(ctx: MutationCtx, note: Doc<"notes">, patch: Record<string, string>) {
  const updatedAt = Date.now();
  for (const [key, value] of Object.entries(patch)) {
    if (key === TEXT) continue;
    if (!isDiagramKey(key) || key.length > 200) throw new ConvexError(`"${key}" is not a diagram key`);
    if (value.length > MAX_VALUE_CHARS) throw new ConvexError("An element or image in this diagram is too large. Use a smaller image.");
    const row = await ctx.db.query("diagramValues")
      .withIndex("by_noteId_and_key", q => q.eq("noteId", note._id).eq("key", key)).unique();
    if (row) {
      if (row.value !== value) await ctx.db.patch("diagramValues", row._id, { value, updatedAt });
    } else if (value) {
      await ctx.db.insert("diagramValues", { ownerId: note.ownerId, noteId: note._id, key, value, updatedAt });
    }
  }
}
