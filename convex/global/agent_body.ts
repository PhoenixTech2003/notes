"use node";
import * as A from "@automerge/automerge";
import { getSchema } from "@tiptap/core";
import { Window } from "happy-dom";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, type ActionCtx } from "../_generated/server";
import { editorExtensions } from "../../src/app/(workspace)/notes/[noteId]/_components/editor-extensions";
import {
  editorAdapter, initialDocument, renderDocument, replaceBody, type NoteDocument,
} from "../../src/app/(workspace)/notes/[noteId]/_components/automerge-editor";

/**
 * Edits a rich-text note's body for an AI agent the way the editor does: it
 * rebuilds the note's Automerge history from the same seed every device
 * uses, applies the new HTML as edits, and appends them, so edits made on
 * devices meanwhile merge instead of being overwritten.
 */

async function history(ctx: ActionCtx, ownerId: string, noteId: string) {
  const changes: Uint8Array[] = [];
  while (true) {
    const page = await ctx.runQuery(internal.global.agent_tools.bodyHistory, { ownerId, noteId, after: changes.length });
    changes.push(...page.changes.map(data => new Uint8Array(data)));
    if (!page.changes.length || changes.length >= page.version) return { ...page, changes };
  }
}

function editor() {
  // happy-dom's Document implements what ProseMirror's parser and serializer use.
  const dom = new Window().document as unknown as Document;
  return { dom, adapter: editorAdapter(getSchema(editorExtensions)) };
}

function load({ dom, adapter }: ReturnType<typeof editor>, seed: string, changes: Uint8Array[]) {
  const [doc] = A.applyChanges(A.load<NoteDocument>(initialDocument(adapter, seed, dom)), changes);
  // Edits made on a different seed would never apply on devices.
  if (A.getMissingDeps(doc, []).length)
    throw new ConvexError("This note's history can't be edited here yet. Open the note in the app once, then try again.");
  return doc;
}

export const writeBody = internalAction({
  args: { ownerId: v.string(), noteId: v.string(), html: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, html }) => {
    if (/<img[^>]+src=["']data:/i.test(html)) throw new ConvexError("Images can't be embedded as data");
    const setup = editor();
    const before = await history(ctx, ownerId, noteId);
    const edited = A.change(load(setup, before.seed, before.changes), draft => replaceBody(draft, setup.adapter, html, setup.dom));
    const change = A.getLastLocalChange(edited);
    if (!change) return null;
    let pending = await ctx.runMutation(internal.global.agent_edits.appendBody, {
      ownerId, noteId: before.id, changes: [new Uint8Array(change).buffer], version: before.version,
      html: renderDocument(setup.adapter, edited, setup.dom),
    });
    // A device saved in between: publish the merged body instead.
    for (let attempt = 0; pending !== null && attempt < 3; attempt++) {
      const latest = await history(ctx, ownerId, noteId);
      const published = await ctx.runMutation(internal.global.agent_edits.projectBody, {
        ownerId, noteId: latest.id, sequence: latest.version, html: renderDocument(setup.adapter, load(setup, latest.seed, latest.changes), setup.dom),
      });
      pending = published ? null : latest.version;
    }
    return null;
  },
});
