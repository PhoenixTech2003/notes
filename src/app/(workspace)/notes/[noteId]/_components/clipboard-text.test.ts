// @vitest-environment happy-dom
import { describe, expect, test } from "vitest";
import { getSchema } from "@tiptap/core";
import { DOMParser } from "@tiptap/pm/model";
import { editorExtensions } from "./editor-extensions";
import { fragmentToPlainText } from "./clipboard-text";

const schema = getSchema(editorExtensions);
const text = (html: string) => {
  const element = document.createElement("div");
  element.innerHTML = html;
  return fragmentToPlainText(DOMParser.fromSchema(schema).parse(element).content);
};

describe("copied plain text", () => {
  test("puts list items on consecutive lines", () => {
    expect(
      text("<p>Shopping</p><ul><li><p>Milk</p></li><li><p>Eggs</p><ul><li><p>Brown</p></li></ul></li></ul><p>Done</p>"),
    ).toBe("Shopping\n\n- Milk\n- Eggs\n  - Brown\n\nDone");
  });

  test("numbers ordered lists and marks tasks", () => {
    expect(text('<ol start="3"><li><p>A</p></li><li><p>B</p></li></ol>')).toBe("3. A\n4. B");
    expect(
      text('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Done</p></li><li data-type="taskItem" data-checked="false"><p>Todo</p></li></ul>'),
    ).toBe("☑ Done\n☐ Todo");
  });

  test("keeps line breaks, quotes and tables readable", () => {
    expect(text("<p>One<br>Two</p><blockquote><p>Quote</p></blockquote>")).toBe("One\nTwo\n\n> Quote");
    expect(text("<table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>")).toBe("A | B\n1 | 2");
  });
});
