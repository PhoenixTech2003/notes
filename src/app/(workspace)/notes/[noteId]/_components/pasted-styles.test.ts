// @vitest-environment happy-dom
import { describe, expect, test } from "vitest";
import { getSchema } from "@tiptap/core";
import { DOMParser } from "@tiptap/pm/model";
import { pmNodeToSpans } from "@automerge/prosemirror";
import { editorAdapter } from "./automerge-editor";
import { cleanPastedHtml, editorExtensions } from "./editor-extensions";

const adapter = editorAdapter(getSchema(editorExtensions));

const pieces = (html: string) => {
  const element = document.createElement("div");
  element.innerHTML = html;
  return pmNodeToSpans(adapter, DOMParser.fromSchema(adapter.schema).parse(element)).length;
};

// The shape Google Docs and many sites put on the clipboard.
const run = (text: string, colour = "#1f1f1f") =>
  `<span style="font-size:11pt;font-family:Arial,sans-serif;color:${colour};background-color:transparent">${text}</span>`;
const pasted = Array.from(
  { length: 20 },
  (_, i) =>
    `<p>${run(`Sentence ${i} starts `)}${run("here ", "#444746")}${run("and keeps ")}<a href="https://example.com/${i}">${run("a link", "#1155cc")}</a>${run(" going ", "#5f6368")}<strong>${run("bold")}</strong>${run(" to the end.", "#444746")}</p>`,
).join("");

describe("cleanPastedHtml", () => {
  test("drops fixed colours and other span styles", () => {
    expect(cleanPastedHtml(`<p>${run("text")}</p>`)).toBe("<p><span>text</span></p>");
  });

  test("keeps the theme colours notes can set", () => {
    const html = '<p><span style="color: var(--text-blue); font-size: 2em">blue</span></p>';
    expect(cleanPastedHtml(html)).toBe('<p><span style="color: var(--text-blue)">blue</span></p>');
  });

  test("keeps paragraph styles such as alignment", () => {
    const html = '<p style="text-align: center">middle</p>';
    expect(cleanPastedHtml(html)).toBe(html);
  });

  test("leaves fewer pieces for the sync to walk", () => {
    const before = pieces(pasted);
    const after = pieces(cleanPastedHtml(pasted));
    expect(after).toBeLessThan(before);
  });
});
