// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Schema, type Node } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { history, undo } from "@tiptap/pm/history";
import { Dialect, LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import {
  checkDocument,
  createSpellCheckPlugin,
  harperChecker,
  ignoreKey,
  lintAt,
  spellCheckKey,
  type TextLint,
} from "./spell-check";

// The worker linter needs a browser; tests use Harper's in-process one.
const checker = harperChecker(
  new LocalLinter({ binary, dialect: Dialect.American }),
);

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

const findings = async (document: Node, ignored = new Set<string>()) =>
  (await checkDocument(document, checker, ignored))
    .find()
    .map((decoration) => ({
      text: document.textBetween(decoration.from, decoration.to),
      ...(decoration.spec.lint as TextLint),
    }));

describe("spelling and grammar check", () => {
  it("flags misspellings with real dictionary corrections", async () => {
    const found = await findings(
      doc(paragraph(schema.text("A spelling mistkae."))),
    );
    const spelling = found.filter((lint) => lint.kind === "spelling");
    expect(spelling.map((lint) => lint.text)).toEqual(["mistkae"]);
    expect(
      spelling[0].suggestions.map((suggestion) => suggestion.text),
    ).toContain("mistake");
  });

  it("flags grammar problems, not just spelling", async () => {
    const found = await findings(
      doc(paragraph(schema.text("This is a example."))),
    );
    const grammar = found.filter((lint) => lint.kind === "grammar");
    expect(grammar.map((lint) => lint.text)).toContain("a");
    expect(
      grammar
        .flatMap((lint) => lint.suggestions)
        .map((suggestion) => suggestion.text),
    ).toContain("an");
  });

  it("checks whole words across formatting and keeps UTF-16 positions", async () => {
    const document = doc(
      paragraph(
        schema.text("😀 mis"),
        schema.text("tkae", [schema.mark("bold")]),
        schema.text(" spelling"),
      ),
    );
    const [error] = (await findings(document)).filter(
      (lint) => lint.kind === "spelling",
    );
    expect(error.text).toBe("mistkae");
    const decoration = (await checkDocument(document, checker, new Set()))
      .find()
      .find((entry) => (entry.spec.lint as TextLint).kind === "spelling")!;
    expect(decoration.from).toBe(4);
    expect(
      await findings(
        doc(
          paragraph(
            schema.text("spell"),
            schema.text("ing", [schema.mark("bold")]),
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("skips code, links, URLs, emails and numeric identifiers", async () => {
    expect(
      await findings(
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

  it("supports curly apostrophes and ignores all occurrences", async () => {
    const found = await findings(
      doc(paragraph(schema.text("don’t mistkae Mistkae"))),
      new Set(["mistkae"]),
    );
    expect(found.filter((lint) => lint.kind === "spelling")).toEqual([]);
  });

  it("ignores a grammar finding by its message and text", async () => {
    const document = doc(paragraph(schema.text("This is a example.")));
    const [grammar] = (await findings(document)).filter(
      (lint) => lint.kind === "grammar",
    );
    const remaining = await findings(document, new Set([ignoreKey(grammar)]));
    expect(remaining.filter((lint) => lint.kind === "grammar")).toEqual([]);
  });

  it("maps errors after edits, refuses stale ranges, and clears when disabled", async () => {
    let state = EditorState.create({
      schema,
      doc: doc(paragraph(schema.text("mistkae"))),
      plugins: [createSpellCheckPlugin()],
    });
    state = state.apply(state.tr.setMeta(spellCheckKey, { checker }));
    state = state.apply(
      state.tr.setMeta(spellCheckKey, {
        decorations: await checkDocument(state.doc, checker, new Set()),
      }),
    );
    state = state.apply(state.tr.insertText("A ", 1));
    const match = lintAt(state, 4);
    expect(match?.from).toBe(3);
    expect(match?.to).toBe(10);
    expect(match?.lint.problemText).toBe("mistkae");
    state = state.apply(state.tr.insertText("x", 5));
    expect(lintAt(state, 4)).toBeNull();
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
