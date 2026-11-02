// @vitest-environment node
import { describe, expect, test } from "vitest";
import { getSchema } from "@tiptap/core";
import { editorExtensions } from "./editor-extensions";
import { outlineHeadings } from "./heading-fold";

const schema = getSchema(editorExtensions);
const h = (level: number, text: string) => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }],
});
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("outlineHeadings", () => {
  test("a section runs to the next heading at its level or higher", () => {
    const doc = schema.nodeFromJSON({
      type: "doc",
      content: [p("Intro"), h(2, "A"), p("a"), h(3, "A.1"), p("a1"), h(4, "A.1.a"), h(2, "B"), p("b")],
    });
    const headings = outlineHeadings(doc);
    const at = (text: string) => headings.find((heading) => heading.text === text)!;

    expect(headings.map((heading) => heading.text)).toEqual(["A", "A.1", "A.1.a", "B"]);
    expect(at("A").end).toBe(at("B").pos);
    expect(at("A.1").end).toBe(at("B").pos);
    expect(at("A.1.a").end).toBe(at("B").pos);
    expect(at("B").end).toBe(doc.content.size);
  });

  test("a heading is not ended by a deeper one", () => {
    const doc = schema.nodeFromJSON({
      type: "doc",
      content: [h(3, "Small"), p("x"), h(4, "Smaller"), h(3, "Next")],
    });
    const [small, smaller, next] = outlineHeadings(doc);
    expect(small.end).toBe(next.pos);
    expect(smaller.end).toBe(next.pos);
  });
});
