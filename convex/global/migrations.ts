import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import { diagram, TEXT } from "../../src/lib/templates/diagram";
import { isDiagramKey, writeDiagram } from "./diagram_store";

/**
 * Moves diagrams saved in their note's template values into `diagramValues`
 * rows, a page of notes at a time. Safe to run again: each key is an upsert.
 * Run with `npx convex run global/migrations:migrateDiagrams`.
 */
export const migrateDiagrams = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { cursor = null }) => {
    const page = await ctx.db.query("notes").paginate({ numItems: 20, cursor });
    for (const note of page.page) {
      if (note.templateKey !== diagram.key || note.deleted) continue;
      const values = note.templateValues ?? {};
      const moving = Object.fromEntries(Object.entries(values).filter(([key]) => isDiagramKey(key)));
      if (!Object.keys(moving).length) continue;
      await writeDiagram(ctx, note, moving);
      // A newer `updatedAt` makes devices pull the note and drop their copy of the old keys.
      await ctx.db.patch("notes", note._id, { templateValues: values[TEXT] ? { [TEXT]: values[TEXT] } : {}, updatedAt: Date.now() });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.global.migrations.migrateDiagrams, { cursor: page.continueCursor });
    return null;
  },
});
