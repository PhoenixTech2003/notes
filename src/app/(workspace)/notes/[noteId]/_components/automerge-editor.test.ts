// @vitest-environment node
import { describe, expect, test } from "vitest";
import * as A from "@automerge/automerge";
import { getSchema } from "@tiptap/core";
import { pmNodeToSpans, pmDocFromSpans } from "@automerge/prosemirror";
import { editorExtensions } from "./editor-extensions";
import { editorAdapter } from "./automerge-editor";

const adapter = editorAdapter(getSchema(editorExtensions));
const text = (value: string) => ({ type: "text", text: value });
const p = (value: string) => ({ type: "paragraph", content: [text(value)] });
const examples = [
  p("Hello"),
  { type: "heading", attrs: { level: 3, textAlign: "center" }, content: [text("Heading")] },
  { type: "paragraph", content: [{ ...text("Bold"), marks: [{ type: "bold" }, { type: "textStyle", attrs: { color: "red" } }] }] },
  { type: "bulletList", content: [{ type: "listItem", content: [p("First")] }, { type: "listItem", content: [p("Second")] }] },
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("Done")] }] },
  { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [p("A")] }, { type: "tableHeader", content: [p("B")] }] }, { type: "tableRow", content: [{ type: "tableCell", attrs: { colwidth: [180] }, content: [p("C")] }, { type: "tableCell", content: [p("D")] }] }] },
  { type: "image", attrs: { src: "/api/images/id", width: 300, height: 200 } },
  { type: "youtube", attrs: { src: "https://www.youtube.com/watch?v=abc", width: 640, height: 360 } },
  { type: "paragraph", content: [{ type: "emoji", attrs: { emoji: "😀", label: "smile" } }, { type: "hardBreak" }, text("After")] },
  { type: "horizontalRule" },
  { type: "pageBreak" },
  { type: "codeBlock", attrs: { language: "typescript" }, content: [text("const x = 1")] },
];
function clean(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, (key, v) => ["isAmgBlock", "unknownAttrs", "unknownBlock"].includes(key) ? undefined : v));
}
describe("Automerge editor schema", () => {
  test.each(examples)("round-trips $type", example => {
    const pm = adapter.schema.nodeFromJSON({ type: "doc", content: [example] });
    const doc = A.change(A.from({ body: "" }), d => A.updateSpans(d, ["body"], pmNodeToSpans(adapter, pm)));
    const result = pmDocFromSpans(adapter, A.spans(doc, ["body"]));
    result.check();
    expect(clean(result.toJSON())).toEqual(clean(pm.toJSON()));
  });
});
