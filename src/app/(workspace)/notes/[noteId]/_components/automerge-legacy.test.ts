// @vitest-environment happy-dom
import { afterEach, expect, test } from "vitest";
import * as A from "@automerge/automerge";
import { Repo } from "@automerge/automerge-repo";
import { Editor, getSchema } from "@tiptap/core";
import { editorExtensions } from "./editor-extensions";
import { automergeExtension, editorAdapter, initialDocument, renderDocument, importDraft, type NoteDocument } from "./automerge-editor";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach(editor => editor.destroy()));
const adapter = editorAdapter(getSchema(editorExtensions));
const legacyHtml = '<h2>Existing note</h2><p style="text-align: center">Hello <strong>world</strong></p><ul><li><p>First</p></li><li><p>Second</p></li></ul><table><tbody><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>C</p></td><td><p>D</p></td></tr></tbody></table><p><a href="https://example.com">Link</a></p><img src="/api/images/existing-image" width="300">';

test("existing HTML seeds the same history and opens in the real Tiptap editor", async () => {
  const seed = initialDocument(adapter, legacyHtml);
  expect(A.getHeads(A.load(seed))).toEqual(A.getHeads(A.load(initialDocument(adapter, legacyHtml))));
  const repo = new Repo({ network: [] });
  const handle = repo.import<NoteDocument>(seed);
  const editor = new Editor({ element: document.createElement("div"), extensions: [...editorExtensions, automergeExtension(handle)] });
  editors.push(editor);
  expect(editor.getText()).toContain("Hello world");
  expect(editor.getHTML()).toContain("existing-image");
  expect(editor.view.dom.querySelectorAll("tr")).toHaveLength(2);
  editor.commands.insertContentAt(1, "Added ");
  expect(renderDocument(adapter, handle.doc()!)).toContain("Added ");
  editor.commands.undo();
  expect(renderDocument(adapter, handle.doc()!)).not.toContain("Added ");
  await repo.shutdown();
});

test("remote edits update the editor without resetting the existing document", async () => {
  const repo = new Repo({ network: [] });
  const handle = repo.import<NoteDocument>(initialDocument(adapter, '<p>Original</p>'));
  const editor = new Editor({ element: document.createElement("div"), extensions: [...editorExtensions, automergeExtension(handle)] });
  editors.push(editor);
  let remote = A.clone(handle.doc()!);
  remote = A.change(remote, d => A.splice(d, ["body"], d.body.length, 0, " remote"));
  handle.update(local => A.merge(local, remote));
  expect(editor.getText()).toBe("Original remote");
  editor.commands.insertContentAt(1, "Local ");
  expect(editor.getText()).toBe("Local Original remote");
  await repo.shutdown();
});


test("a saved HTML draft imports as edits on the existing history", async () => {
  const repo = new Repo({ network: [] });
  const seed = initialDocument(adapter, '<p>Original</p>');
  const handle = repo.import<NoteDocument>(seed);
  const before = A.clone(handle.doc()!);
  importDraft(handle, adapter, '<p>Original with unsaved work</p><img src="/api/images/draft-image">');
  expect(A.getChanges(before, handle.doc()!).length).toBeGreaterThan(0);
  expect(renderDocument(adapter, handle.doc()!)).toContain("unsaved work");
  expect(renderDocument(adapter, handle.doc()!)).toContain("draft-image");
  await repo.shutdown();
});

test.each([
  '<p>Before</p><img src="/api/images/photo"><p>After</p>',
  '<p>Before</p><hr><p>After</p>',
  '<ul><li><p>One</p><ol><li><p>Nested</p></li></ol></li><li><p>Two</p></li></ul><img src="/api/images/photo">',
  '<p>Before</p><div data-youtube-video><iframe src="https://www.youtube.com/embed/abc"></iframe></div><p>After</p>',
])("opens legacy block elements between other blocks", async html => {
  const repo = new Repo({ network: [] });
  const handle = repo.import<NoteDocument>(initialDocument(adapter, html));
  const editor = new Editor({ extensions: [...editorExtensions, automergeExtension(handle)] });
  const original = new Editor({ extensions: editorExtensions, content: html });
  editors.push(editor, original);
  expect(editor.getText()).toBe(original.getText());
  expect(editor.getHTML()).toBe(original.getHTML());
  await repo.shutdown();
});


test.each([
  ["# ", "h2"],
  ["## ", "h2"],
  ["- ", "ul"],
  ["1. ", "ol"],
  ["> ", "blockquote"],
  ["``` ", "pre"],
  ["**bold**", "strong"],
  ["*italic*", "em"],
  ["`code`", "code"],
])("typed markdown %s formats the Automerge document", async (text, tag) => {
  const repo = new Repo({ network: [] });
  try {
    const handle = repo.import<NoteDocument>(initialDocument(adapter, "<p></p>"));
    const editor = new Editor({ extensions: [...editorExtensions, automergeExtension(handle)] });
    editors.push(editor);
    for (const char of text) {
      const { from, to } = editor.state.selection;
      const handled = editor.view.someProp("handleTextInput", handler => handler(editor.view, from, to, char, () => editor.state.tr.insertText(char, from, to)));
      if (!handled) editor.view.dispatch(editor.state.tr.insertText(char, from, to));
    }
    expect(editor.view.dom.querySelector(tag)).not.toBeNull();
    expect(renderDocument(adapter, handle.doc()!)).toContain(`<${tag}`);
  } finally { await repo.shutdown(); }
});
