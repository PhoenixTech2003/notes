// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from "vitest";
import * as A from "@automerge/automerge";
import { Repo } from "@automerge/automerge-repo";
import { Editor, getSchema } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { pmNodeToSpans } from "@automerge/prosemirror";
import { editorExtensions } from "./editor-extensions";
import {
  automergeExtension,
  editorAdapter,
  initialDocument,
  type NoteDocument,
} from "./automerge-editor";
import { noteMatches } from "./automerge-sync";

const adapter = editorAdapter(getSchema(editorExtensions));
const SEED_HTML =
  "<h2>Plan</h2><p>Alpha <strong>bold</strong> and <a href=\"https://example.com\">link</a> text.</p>" +
  "<ul><li><p>One</p></li><li><p>Two <em>three</em></p></li></ul><p>Tail paragraph</p>" +
  "<table><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table><p>End</p>";

const editors: Editor[] = [];
afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  vi.restoreAllMocks();
});

function device(seed: Uint8Array) {
  const handle = new Repo({ network: [] }).import<NoteDocument>(seed);
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [...editorExtensions, automergeExtension(handle)],
  });
  editors.push(editor);
  return { handle, editor };
}

type Device = ReturnType<typeof device>;

/** A small deterministic PRNG so failures can be replayed by seed. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Automerge holds exactly the editor's document, and every node has a marker. */
function inSync({ handle, editor }: Device) {
  const doc = adapter.schema.nodeFromJSON(editor.state.doc.toJSON());
  expect(noteMatches(adapter, handle.doc()!, doc)).toBe(true);
  const implicit: string[] = [];
  doc.descendants((node) => {
    if (!node.isText && node.attrs.isAmgBlock === false) implicit.push(node.type.name);
  });
  expect(implicit).toEqual([]);
}

function merge(from: Device, into: Device) {
  into.handle.update((doc) => A.merge(doc, A.clone(from.handle.doc()!)));
}

function randomEdit(editor: Editor, next: () => number) {
  const { state, view } = editor;
  const size = state.doc.content.size;
  // Positions never split an emoji's surrogate pair, as a real cursor can't.
  const snap = (at: number) => {
    const $at = state.doc.resolve(at);
    const text = $at.parent.textBetween(0, $at.parent.content.size, undefined, "￼");
    const code = text.charCodeAt($at.parentOffset);
    return code >= 0xdc00 && code <= 0xdfff ? at + 1 : at;
  };
  const pos = () => snap(1 + Math.floor(next() * Math.max(1, size - 1)));
  const range = () => {
    const a = pos();
    const b = snap(Math.min(size - 1, a + Math.floor(next() * 12)));
    return [Math.min(a, b), Math.max(a, b)] as const;
  };
  const words = ["x", "hello ", "wörld", "😀", " ", "end."];
  const choice = Math.floor(next() * 11);
  try {
    if (choice <= 2) {
      const at = pos();
      if (!state.doc.resolve(at).parent.inlineContent) return;
      view.dispatch(state.tr.insertText(words[Math.floor(next() * words.length)], at));
    } else if (choice === 3) {
      const [from, to] = range();
      view.dispatch(state.tr.delete(from, to));
    } else if (choice === 4) {
      editor.chain().setTextSelection(pos()).splitBlock().run();
    } else if (choice === 5) {
      const [from, to] = range();
      editor.chain().setTextSelection({ from, to }).toggleBold().run();
    } else if (choice === 6) {
      const [from, to] = range();
      editor.chain().setTextSelection({ from, to }).toggleHeading({ level: 3 }).run();
    } else if (choice === 7) {
      editor.chain().setTextSelection(pos()).toggleBulletList().run();
    } else if (choice === 8) {
      const [from, to] = range();
      const slice = state.doc.slice(from, to);
      view.dispatch(
        state.tr
          .setSelection(TextSelection.near(state.doc.resolve(pos())))
          .replaceSelection(new Slice(slice.content, slice.openStart, slice.openEnd)),
      );
    } else if (choice === 9) {
      editor.chain().setTextSelection(pos()).joinBackward().run();
    } else {
      editor.commands.undo();
    }
  } catch (error) {
    // Some random positions are not valid for an edit; skip those.
    if (!(error instanceof RangeError) && (error as Error).name !== "TransformError") throw error;
  }
}

describe("automerge sync", () => {
  test("encoding top-level blocks one at a time matches encoding the note", () => {
    const { editor } = device(initialDocument(adapter, SEED_HTML));
    const doc = adapter.schema.nodeFromJSON(editor.state.doc.toJSON());
    const pieces = [];
    for (let i = 0; i < doc.childCount; i++) pieces.push(...pmNodeToSpans(adapter, doc.child(i)));
    expect(JSON.stringify(pieces)).toBe(JSON.stringify(pmNodeToSpans(adapter, doc)));
  });

  test("gives structure Automerge left implicit its own markers when the note opens", () => {
    // A list paragraph whose list and list item markers are gone, as a
    // concurrent delete can leave it.
    const doc = A.change(A.from<NoteDocument>({ body: "" }), (draft) => {
      A.splitBlock(draft, ["body"], 0, {
        type: new A.ImmutableString("paragraph"),
        parents: [new A.ImmutableString("bulletList"), new A.ImmutableString("listItem")],
        attrs: {},
        isEmbed: false,
      });
      A.splice(draft, ["body"], 1, 0, "Item");
    });
    const one = device(A.save(doc));
    expect(one.editor.getHTML()).toBe("<ul><li><p>Item</p></li></ul>");
    inSync(one);
  });

  test("a command that copies a marker-less node's attributes still writes a marker", () => {
    const one = device(initialDocument(adapter, "<p>First</p><p>Second</p>"));
    const { state, view } = one.editor;
    const copied = state.schema.nodes.heading.create(
      { level: 3, isAmgBlock: false },
      state.schema.text("Copied"),
    );
    view.dispatch(state.tr.insert(state.doc.child(0).nodeSize, copied));
    expect(one.editor.getHTML()).toBe("<p>First</p><h3>Copied</h3><p>Second</p>");
    inSync(one);
  });

  test("text restored by undo doesn't pick up a mark anchored to deleted text", () => {
    const one = device(initialDocument(adapter, '<p>and <a href="https://example.com">link</a> text</p>'));
    const { state, view } = one.editor;
    view.dispatch(state.tr.delete(4, 12));
    one.editor.commands.undo();
    inSync(one);
  });

  test("marks after an emoji land on the right characters", () => {
    const one = device(initialDocument(adapter, "<p>😀 <strong>bold</strong> plain</p>"));
    const end = one.editor.state.doc.content.size - 1;
    one.editor.view.dispatch(one.editor.state.tr.insertText("😀", end - 6));
    inSync(one);
  });

  test.each(Array.from({ length: 24 }, (_, i) => i + 1))(
    "two devices editing concurrently converge (seed %i)",
    (seed) => {
      const failures = vi.spyOn(console, "error");
      const next = random(seed);
      const bytes = initialDocument(adapter, SEED_HTML);
      const one = device(bytes);
      const two = device(bytes);
      for (let round = 0; round < 12; round++) {
        for (let i = 0; i < 6; i++) randomEdit(one.editor, next);
        for (let i = 0; i < 6; i++) randomEdit(two.editor, next);
        inSync(one);
        inSync(two);
        if (next() < 0.7) {
          merge(one, two);
          merge(two, one);
          inSync(one);
          inSync(two);
        }
      }
      merge(one, two);
      merge(two, one);
      // A merge can make the receiving device repair structure; pass that back too.
      merge(one, two);
      expect(one.editor.state.doc.toJSON()).toEqual(two.editor.state.doc.toJSON());
      // Reopening from saved history shows the same note.
      const reopened = device(A.save(one.handle.doc()!));
      expect(reopened.editor.state.doc.toJSON()).toEqual(one.editor.state.doc.toJSON());
      expect(failures).not.toHaveBeenCalled();
    },
  );
});
