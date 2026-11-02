// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import * as A from "@automerge/automerge";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { history, undo, redo } from "@tiptap/pm/history";
import { splitBlock } from "@tiptap/pm/commands";
import { splitListItem } from "@tiptap/pm/schema-list";
import { pmDocFromSpans, pmNodeToSpans } from "@automerge/prosemirror";
import { Slice, type Node } from "@tiptap/pm/model";
import { editorExtensions } from "./editor-extensions";
import { editorAdapter } from "./automerge-editor";
import { automergeSyncPlugin } from "./automerge-sync";

function editor(content: Record<string, unknown>[]) {
  const adapter = editorAdapter(getSchema(editorExtensions));
  const pm = adapter.schema.nodeFromJSON({ type: "doc", content });
  let doc = A.change(A.from({ body: "" }), (draft) => {
    A.updateSpans(draft, ["body"], pmNodeToSpans(adapter, pm));
  });
  const seed = A.clone(doc);
  const handle = {
    doc: () => doc,
    change: (callback: (draft: { body: string }) => void) => {
      doc = A.change(doc, callback);
    },
    onChange: () => () => {},
  };
  let state = EditorState.create({
    schema: adapter.schema,
    doc: pmDocFromSpans(adapter, A.spans(doc, ["body"])),
    plugins: [history(), automergeSyncPlugin(adapter, handle)],
  });
  const fullDiff = vi.spyOn(adapter, "updateSpansConfig");
  return {
    get state() {
      return state;
    },
    fullDiff,
    dispatch(tr: typeof state.tr) {
      state = state.applyTransaction(tr).state;
    },
    verify() {
      const remote = A.applyChanges(A.clone(seed), A.getChanges(seed, doc))[0];
      for (const saved of [
        doc,
        remote,
        A.load<{ body: string }>(A.save(doc)),
      ]) {
        const rendered = pmDocFromSpans(adapter, A.spans(saved, ["body"]));
        rendered.check();
        expect(rendered.toJSON()).toEqual(state.doc.toJSON());
      }
    },
  };
}
const text = (value: string) => ({ type: "text", text: value });
const paragraph = (value: string) => ({
  type: "paragraph",
  content: [text(value)],
});

function textPosition(doc: Node, value: string) {
  let result = -1;
  doc.descendants((node, pos) => {
    if (node.isText && node.text === value) result = pos;
  });
  if (result === -1) throw new Error(`Missing text: ${value}`);
  return result;
}

describe("Automerge deletions", () => {
  test("repeated backspace in a large note avoids whole-document diffs", () => {
    const instance = editor(
      Array.from({ length: 500 }, (_, i) =>
        paragraph(`Paragraph ${i}: ${"Long note text. ".repeat(10)}`),
      ),
    );
    for (let i = 0; i < 20; i++) {
      const end = instance.state.doc.content.size - 1;
      instance.dispatch(instance.state.tr.delete(end - 1, end));
    }
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("deletes across marks and UTF-16 emoji, then undoes and redoes", () => {
    const instance = editor([
      {
        type: "paragraph",
        content: [
          text("start"),
          { ...text("😀bold"), marks: [{ type: "bold" }] },
          text("end"),
        ],
      },
    ]);
    instance.dispatch(instance.state.tr.delete(4, 10));
    expect(instance.state.doc.textContent).toBe("staldend");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
    expect(undo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
    expect(instance.state.doc.textContent).toBe("start😀boldend");
    instance.verify();
    expect(redo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
    instance.verify();
  });

  test.each(["paragraph", "codeBlock"])(
    "deleting all text keeps the %s",
    (type) => {
      const instance = editor([{ type, content: [text("abc")] }]);
      instance.dispatch(instance.state.tr.delete(1, 4));
      expect(instance.state.doc.firstChild?.type.name).toBe(type);
      expect(instance.state.doc.textContent).toBe("");
      expect(instance.fullDiff).not.toHaveBeenCalled();
      instance.verify();
    },
  );

  test.each([
    {
      type: "bulletList",
      content: [{ type: "listItem", content: [paragraph("nested")] }],
    },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [{ type: "tableCell", content: [paragraph("nested")] }],
        },
      ],
    },
  ])("deletes text inside $type without a full diff", (block) => {
    const instance = editor([block]);
    const start = textPosition(instance.state.doc, "nested");
    instance.dispatch(instance.state.tr.delete(start + 2, start + 4));
    expect(instance.state.doc.textContent).toBe("need");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("maps successive deletion and insertion steps against the updated document", () => {
    const instance = editor([paragraph("😀abcdef")]);
    instance.dispatch(
      instance.state.tr.delete(3, 5).delete(3, 4).insertText("XY", 3),
    );
    expect(instance.state.doc.textContent).toBe("😀XYdef");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("deleting a selection across paragraphs preserves the remaining text", () => {
    const instance = editor([paragraph("first"), paragraph("second")]);
    instance.dispatch(instance.state.tr.delete(3, 11));
    expect(instance.state.doc.textContent).toBe("fiond");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("joining paragraphs retains structural conversion", () => {
    const instance = editor([paragraph("first"), paragraph("second")]);
    instance.dispatch(instance.state.tr.delete(6, 8));
    expect(instance.state.doc.childCount).toBe(1);
    expect(instance.state.doc.textContent).toBe("firstsecond");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("deleting an inline atom retains structural conversion", () => {
    const instance = editor([
      {
        type: "paragraph",
        content: [
          text("a"),
          { type: "emoji", attrs: { emoji: "😀", label: "smile" } },
          text("b"),
        ],
      },
    ]);
    instance.dispatch(instance.state.tr.delete(2, 3));
    expect(instance.state.doc.textContent).toBe("ab");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });
});

describe("Automerge block splits", () => {
  function enter(
    instance: ReturnType<typeof editor>,
    pos: number,
    command = splitBlock,
  ) {
    instance.dispatch(
      instance.state.tr.setSelection(TextSelection.create(instance.state.doc, pos)),
    );
    expect(command(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
  }

  test("repeated Enter in a large note avoids whole-document diffs", () => {
    const instance = editor(
      Array.from({ length: 500 }, (_, i) =>
        paragraph(`Paragraph ${i}: ${"Long note text. ".repeat(10)}`),
      ),
    );
    const middle = textPosition(instance.state.doc, `Paragraph 250: ${"Long note text. ".repeat(10)}`);
    for (let i = 0; i < 50; i++) enter(instance, middle + 5 + i * 2);
    enter(instance, instance.state.doc.content.size - 1);
    expect(instance.state.doc.childCount).toBe(551);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("keeps cached spans correct across splits, marks, joins and undo/redo", () => {
    const instance = editor([paragraph("😀alpha"), paragraph("omega")]);
    for (let i = 0; i < 8; i++) {
      instance.dispatch(instance.state.tr.insertText("x", 3));
      instance.dispatch(instance.state.tr.addMark(3, 5, instance.state.schema.marks.bold.create()));
      enter(instance, 4);
      instance.verify();
      instance.dispatch(instance.state.tr.delete(4, 6));
      instance.dispatch(instance.state.tr.removeMark(3, 5, instance.state.schema.marks.bold));
      instance.verify();
      expect(undo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
      instance.verify();
      expect(redo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
      instance.verify();
    }
  });

  test.each([
    { name: "start", offset: 0 },
    { name: "middle", offset: 3 },
    { name: "end", offset: 6 },
  ])("splits a marked paragraph at its $name", ({ offset }) => {
    const instance = editor([
      paragraph("before"),
      {
        type: "paragraph",
        attrs: { textAlign: "center" },
        content: [text("ab"), { ...text("cd"), marks: [{ type: "bold" }] }, text("ef")],
      },
      paragraph("after"),
    ]);
    enter(instance, textPosition(instance.state.doc, "ab") + offset);
    expect(instance.state.doc.childCount).toBe(4);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
    expect(undo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
    expect(instance.state.doc.childCount).toBe(3);
    instance.verify();
  });

  // At offset 0 ProseMirror inserts a paragraph above instead of splitting.
  test.each([{ offset: 0 }, { offset: 3 }, { offset: 7 }])("splits a heading at offset $offset", ({ offset }) => {
    const instance = editor([
      { type: "heading", attrs: { level: 2 }, content: [text("Heading")] },
      paragraph("after"),
    ]);
    enter(instance, 1 + offset);
    expect(instance.state.doc.childCount).toBe(3);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("splits text after an inline emoji", () => {
    const instance = editor([
      {
        type: "paragraph",
        content: [text("a"), { type: "emoji", attrs: { emoji: "😀", label: "smile" } }, text("bc")],
      },
      paragraph("after"),
    ]);
    enter(instance, 4);
    expect(instance.state.doc.childCount).toBe(3);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test.each(["listItem", "taskItem"] as const)("splits a %s", (item) => {
    const list = item === "listItem" ? "bulletList" : "taskList";
    const instance = editor([
      paragraph("before"),
      { type: list, content: [{ type: item, content: [paragraph("first")] }, { type: item, content: [paragraph("second")] }] },
      paragraph("after"),
    ]);
    const type = instance.state.schema.nodes[item];
    enter(instance, textPosition(instance.state.doc, "first") + 2, splitListItem(type));
    expect(instance.state.doc.child(1).childCount).toBe(3);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("splits a paragraph inside a table cell", () => {
    const instance = editor([
      { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [paragraph("cell")] }, { type: "tableCell", content: [paragraph("next")] }] }] },
      paragraph("after"),
    ]);
    enter(instance, textPosition(instance.state.doc, "cell") + 2);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  // amToPm cannot render the intermediate state (a new list item before its
  // paragraph); this used to throw out of appendTransaction and crash the tab.
  test("splits a list item that contains a nested list", () => {
    const instance = editor([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              paragraph("two"),
              { type: "bulletList", content: [{ type: "listItem", content: [paragraph("nested")] }] },
            ],
          },
        ],
      },
    ]);
    const listItem = instance.state.schema.nodes.listItem;
    enter(instance, textPosition(instance.state.doc, "two") + 3, splitListItem(listItem));
    expect(instance.state.doc.firstChild?.childCount).toBe(2);
    instance.verify();
    instance.dispatch(instance.state.tr.insertText("x", textPosition(instance.state.doc, "nested")));
    instance.verify();
  });

  // Block leaves take one ProseMirror position; counting them as two shifted
  // every later edit by one character per image or rule.
  test.each(["image", "horizontalRule"])("edits text after a block %s", (leaf) => {
    const instance = editor([
      paragraph("x"),
      { type: leaf, ...(leaf === "image" && { attrs: { src: "/api/images/id" } }) },
      paragraph("tail"),
    ]);
    const tail = textPosition(instance.state.doc, "tail");
    instance.dispatch(instance.state.tr.insertText("Z", tail + 2));
    instance.dispatch(instance.state.tr.delete(tail + 3, tail + 4));
    enter(instance, tail + 1);
    expect(instance.state.doc.textContent).toBe("xtaZl");
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });

  test("splits a paragraph inside a blockquote", () => {
    const instance = editor([
      { type: "blockquote", content: [paragraph("quoted")] },
    ]);
    enter(instance, textPosition(instance.state.doc, "quoted") + 3);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });
});

describe("Automerge pastes", () => {
  const styled = (i: number) => ({
    type: "paragraph",
    attrs: { textAlign: "center" },
    content: ["The", "quick", "brown", "fox", "jumps"].map((word, j) => ({
      ...text(`${word} `),
      marks:
        j % 2
          ? [{ type: "textStyle", attrs: { color: `rgb(${j}, 0, 0)` } }]
          : [{ type: "link", attrs: { href: `https://example.com/${i}/${j}` } }, { type: "bold" }],
    })),
  });

  function paste(
    instance: ReturnType<typeof editor>,
    content: Record<string, unknown>[],
    from: number,
    to = from,
  ) {
    const pasted = instance.state.schema.nodeFromJSON({ type: "doc", content });
    instance.dispatch(
      instance.state.tr
        .setSelection(TextSelection.create(instance.state.doc, from, to))
        .replaceSelection(Slice.maxOpen(pasted.content)),
    );
  }

  test("pastes formatted paragraphs between bold text without leaking marks", () => {
    const instance = editor([
      {
        type: "paragraph",
        content: [{ ...text("bold"), marks: [{ type: "bold" }] }, text("plain")],
      },
    ]);
    paste(instance, [styled(0), paragraph("unmarked"), styled(1)], 5);
    expect(instance.state.doc.childCount).toBe(3);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
    expect(undo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
    expect(instance.state.doc.textContent).toBe("boldplain");
    instance.verify();
    expect(redo(instance.state, (tr) => instance.dispatch(tr))).toBe(true);
    instance.verify();
  });

  test("pastes over a selection that spans paragraphs", () => {
    const instance = editor([paragraph("first"), paragraph("second"), paragraph("third")]);
    paste(instance, [styled(0), styled(1)], 3, textPosition(instance.state.doc, "third") + 2);
    expect(instance.state.doc.textContent).toMatch(/^fi.*ird$/);
    instance.verify();
  });

  test("pastes paragraphs into a list item and a table cell", () => {
    const instance = editor([
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [paragraph("item")] }],
      },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [{ type: "tableCell", content: [paragraph("cell")] }],
          },
        ],
      },
    ]);
    paste(instance, [styled(0), paragraph("middle")], textPosition(instance.state.doc, "item") + 2);
    instance.verify();
    paste(instance, [paragraph("one"), styled(1)], textPosition(instance.state.doc, "cell") + 2);
    instance.verify();
  });

  test("pastes a large formatted selection into a large note", () => {
    const instance = editor(
      Array.from({ length: 300 }, (_, i) => paragraph(`Paragraph ${i}`)),
    );
    const content = Array.from({ length: 300 }, (_, i) => styled(i));
    paste(instance, content, textPosition(instance.state.doc, "Paragraph 150") + 4);
    expect(instance.state.doc.childCount).toBe(599);
    expect(instance.fullDiff).not.toHaveBeenCalled();
    instance.verify();
  });
});
