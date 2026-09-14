// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Schema, type Node } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { history, undo } from "@tiptap/pm/history";
import dictionary from "dictionary-en";
import nspell from "nspell";
import {
  createSpellCheckPlugin,
  findMisspellings,
  spellCheckKey,
  spellingAt,
} from "./spell-check";

const decoder = new TextDecoder();
const checker = nspell({
  aff: decoder.decode(dictionary.aff),
  dic: decoder.decode(dictionary.dic),
});
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    codeBlock: { group: "block", content: "text*", code: true },
    text: { group: "inline" },
    image: { group: "inline", inline: true },
  },
  marks: { bold: {}, code: { code: true }, link: {} },
});
const paragraph = (...children: Node[]) =>
  schema.node("paragraph", null, children);
const doc = (...children: Node[]) => schema.node("doc", null, children);
const words = (document: Node, ignored = new Set<string>()) =>
  findMisspellings(document, checker, ignored)
    .find()
    .map(({ from, to }) => document.textBetween(from, to));

describe("custom spell check", () => {
  it("checks English and offers real dictionary corrections", () => {
    expect(words(doc(paragraph(schema.text("A spelling mistkae."))))).toEqual([
      "mistkae",
    ]);
    expect(checker.suggest("mistkae")).toContain("mistake");
  });

  it("checks whole words across formatting and keeps UTF-16 positions", () => {
    const document = doc(
      paragraph(
        schema.text("😀 mis"),
        schema.text("tkae", [schema.mark("bold")]),
        schema.text(" spelling"),
      ),
    );
    const [error] = findMisspellings(document, checker, new Set()).find();
    expect(error.from).toBe(4);
    expect(document.textBetween(error.from, error.to)).toBe("mistkae");
    expect(
      words(
        doc(
          paragraph(
            schema.text("spell"),
            schema.text("ing", [schema.mark("bold")]),
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("skips code, links, URLs, emails and numeric identifiers", () => {
    expect(
      words(
        doc(
          schema.node("codeBlock", null, schema.text("mistkae")),
          paragraph(
            schema.text("mistkae", [schema.mark("code")]),
            schema.text(" "),
            schema.text("mistkae", [schema.mark("link")]),
            schema.text(" https://mistkae.test x@mistkae.test abc123"),
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("supports curly apostrophes and ignores all occurrences", () => {
    expect(
      words(
        doc(paragraph(schema.text("don’t mistkae Mistkae"))),
        new Set(["mistkae"]),
      ),
    ).toEqual([]);
  });

  it("maps errors after edits, refuses stale ranges, and clears when disabled", () => {
    let state = EditorState.create({
      schema,
      doc: doc(paragraph(schema.text("mistkae"))),
      plugins: [createSpellCheckPlugin()],
    });
    state = state.apply(state.tr.setMeta(spellCheckKey, { checker }));
    state = state.apply(
      state.tr.setMeta(spellCheckKey, {
        decorations: findMisspellings(state.doc, checker, new Set()),
      }),
    );
    state = state.apply(state.tr.insertText("A ", 1));
    expect(spellingAt(state, 4)).toEqual({ from: 3, to: 10, word: "mistkae" });
    state = state.apply(state.tr.insertText("x", 5));
    expect(spellingAt(state, 4)).toBeNull();
    state = state.apply(state.tr.setMeta(spellCheckKey, { enabled: false }));
    expect(spellCheckKey.getState(state)?.decorations.find()).toEqual([]);
  });

  it("replaces a word preserving its marks and supports undo", () => {
    let state = EditorState.create({
      schema,
      doc: doc(paragraph(schema.text("mistkae", [schema.mark("bold")]))),
      plugins: [history(), createSpellCheckPlugin()],
    });
    state = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, 3)),
    );
    state = state.apply(state.tr.insertText("mistake", 1, 8));
    expect(state.doc.textContent).toBe("mistake");
    expect(state.doc.firstChild?.firstChild?.marks[0].type.name).toBe("bold");
    undo(state, (tr) => {
      state = state.apply(tr);
    });
    expect(state.doc.textContent).toBe("mistkae");
  });
});
