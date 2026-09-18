import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Lint, Linter } from "harper.js";

export type LintSuggestion = {
  kind: "replace" | "remove" | "insertAfter";
  text: string;
};

/** One spelling or grammar problem as plain data, detached from wasm objects. */
export type TextLint = {
  /** UTF-16 offsets into the checked block text. */
  start: number;
  end: number;
  problemText: string;
  kind: "spelling" | "grammar";
  message: string;
  suggestions: LintSuggestion[];
};

export type LintChecker = {
  lint: (text: string) => Promise<TextLint[]>;
};

type SpellState = {
  enabled: boolean;
  status: "loading" | "ready" | "error";
  checker: LintChecker | null;
  ignored: ReadonlySet<string>;
  decorations: DecorationSet;
};

type SpellAction =
  | { enabled: boolean }
  | { checker: LintChecker }
  | { error: true }
  | { ignore: TextLint }
  | { decorations: DecorationSet };

export const spellCheckKey = new PluginKey<SpellState>("spellCheck");

export const normalizeWord = (word: string) => word.replaceAll("’", "'");

/**
 * The key an "ignore" choice is remembered under: misspelt words are ignored
 * everywhere by their text, grammar findings by their message and text.
 */
export const ignoreKey = (lint: Pick<TextLint, "kind" | "problemText" | "message">) => {
  const text = normalizeWord(lint.problemText).toLowerCase();
  return lint.kind === "spelling" ? text : `${lint.message}|${text}`;
};

const SUGGESTION_KINDS = ["replace", "remove", "insertAfter"] as const;

/** Wraps a harper.js linter, copying each result into plain, GC-safe data. */
export function harperChecker(linter: Pick<Linter, "lint">): LintChecker {
  return {
    lint: async (text) => {
      const lints = await linter.lint(text, { language: "plaintext" });
      return lints.map((lint: Lint): TextLint => {
        const span = lint.span();
        return {
          start: span.start,
          end: span.end,
          problemText: lint.get_problem_text(),
          kind: lint.lint_kind() === "Spelling" ? "spelling" : "grammar",
          message: lint.message(),
          suggestions: lint.suggestions().map((suggestion) => ({
            kind: SUGGESTION_KINDS[suggestion.kind()] ?? "replace",
            text: suggestion.get_replacement_text(),
          })),
        };
      });
    },
  };
}

let checkerPromise: Promise<LintChecker> | undefined;

function loadChecker() {
  // The wasm binary is inlined so bundlers cannot mangle its URL; it only
  // loads here, lazily, on the client.
  checkerPromise ??= Promise.all([
    import("harper.js"),
    import("harper.js/binaryInlined"),
  ])
    .then(async ([harper, { binaryInlined }]) => {
      const linter = new harper.WorkerLinter({
        binary: binaryInlined,
        dialect: harper.Dialect.American,
      });
      await linter.setup();
      return harperChecker(linter);
    })
    .catch((error: unknown) => {
      checkerPromise = undefined;
      throw error;
    });
  return checkerPromise;
}

/**
 * The checkable text of each textblock, joined across marks without losing
 * ProseMirror's UTF-16 positions. Content the checker must not see (code,
 * links, URLs, email addresses and tokens containing digits) is masked with
 * spaces so every offset still lines up with the document.
 */
export function checkableBlocks(doc: ProseMirrorNode) {
  const blocks: { pos: number; text: string }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return;

    let text = "";
    node.forEach((child) => {
      const excluded = child.marks.some(
        (mark) => mark.type.name === "code" || mark.type.name === "link",
      );
      text +=
        child.isText && !excluded ? child.text : " ".repeat(child.nodeSize);
    });
    text = text.replace(
      /(?:https?:\/\/|www\.)\S+|\S+@\S+|[\p{L}\p{N}_]*\d[\p{L}\p{N}_]*/gu,
      (token) => " ".repeat(token.length),
    );
    if (text.trim()) blocks.push({ pos, text });
    return false;
  });
  return blocks;
}

/** Turns per-block lint results into editor decorations. */
export function buildDecorations(
  doc: ProseMirrorNode,
  blocks: { pos: number; lints: TextLint[] }[],
  ignored: ReadonlySet<string>,
) {
  const decorations: Decoration[] = [];
  for (const block of blocks) {
    for (const lint of block.lints) {
      if (ignored.has(ignoreKey(lint))) continue;
      const from = block.pos + 1 + lint.start;
      const to = block.pos + 1 + lint.end;
      // Skip findings that overlap masked content: what the checker saw
      // there is not what the document really says.
      if (doc.textBetween(from, to, " ", " ") !== lint.problemText) continue;
      decorations.push(
        Decoration.inline(
          from,
          to,
          {
            class:
              lint.kind === "spelling" ? "spelling-error" : "grammar-error",
            "data-lint": lint.kind,
          },
          { lint },
        ),
      );
    }
  }
  return DecorationSet.create(doc, decorations);
}

/** Checks the whole document and returns its decorations. */
export async function checkDocument(
  doc: ProseMirrorNode,
  checker: LintChecker,
  ignored: ReadonlySet<string>,
) {
  const blocks = checkableBlocks(doc);
  const checked = await Promise.all(
    blocks.map(async (block) => ({
      pos: block.pos,
      lints: await checker.lint(block.text),
    })),
  );
  return buildDecorations(doc, checked, ignored);
}

/** The spelling or grammar finding at a position, unless edits made it stale. */
export function lintAt(state: EditorState, pos = state.selection.from) {
  const spelling = spellCheckKey.getState(state);
  if (!spelling?.enabled || spelling.status !== "ready") return null;
  const match = spelling.decorations
    .find(pos, pos)
    .find(
      (decoration) =>
        decoration.from <= pos &&
        decoration.to >= pos &&
        state.doc.textBetween(decoration.from, decoration.to, " ", " ") ===
          (decoration.spec.lint as TextLint).problemText,
    );
  return match
    ? { from: match.from, to: match.to, lint: match.spec.lint as TextLint }
    : null;
}

export function createSpellCheckPlugin() {
  return new Plugin<SpellState>({
    key: spellCheckKey,
    state: {
      init: () => ({
        enabled: true,
        status: "loading",
        checker: null,
        ignored: new Set(),
        decorations: DecorationSet.empty,
      }),
      apply(tr, previous) {
        const action = tr.getMeta(spellCheckKey) as SpellAction | undefined;
        const next = {
          ...previous,
          decorations: previous.decorations.map(tr.mapping, tr.doc),
        };
        if (action) {
          if ("enabled" in action) next.enabled = action.enabled;
          if ("checker" in action) {
            next.checker = action.checker;
            next.status = "ready";
          }
          if ("error" in action) next.status = "error";
          if ("ignore" in action)
            next.ignored = new Set([
              ...previous.ignored,
              ignoreKey(action.ignore),
            ]);
          if ("decorations" in action) next.decorations = action.decorations;
        }
        if (!next.enabled) next.decorations = DecorationSet.empty;
        return next;
      },
    },
    props: {
      decorations: (state) => spellCheckKey.getState(state)!.decorations,
    },
    view(view) {
      let destroyed = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = async () => {
        const current = spellCheckKey.getState(view.state)!;
        if (!current.enabled || !current.checker) return;
        const doc = view.state.doc;
        try {
          const decorations = await checkDocument(
            doc,
            current.checker,
            current.ignored,
          );
          // Edits during the check schedule another run, so stale results
          // can simply be dropped.
          if (destroyed || view.state.doc !== doc) return;
          view.dispatch(view.state.tr.setMeta(spellCheckKey, { decorations }));
        } catch {
          // Keep the previous decorations; the next edit tries again.
        }
      };
      const schedule = () => {
        clearTimeout(timer);
        const spelling = spellCheckKey.getState(view.state)!;
        if (!spelling.enabled || !spelling.checker) return;
        timer = setTimeout(() => {
          if (destroyed) return;
          if (view.composing) {
            schedule();
            return;
          }
          void check();
        }, 250);
      };
      void loadChecker()
        .then((checker) => {
          if (!destroyed)
            view.dispatch(view.state.tr.setMeta(spellCheckKey, { checker }));
        })
        .catch(() => {
          if (!destroyed)
            view.dispatch(
              view.state.tr.setMeta(spellCheckKey, { error: true }),
            );
        });
      return {
        update(view, previousState) {
          const previous = spellCheckKey.getState(previousState)!;
          const current = spellCheckKey.getState(view.state)!;
          if (
            previousState.doc !== view.state.doc ||
            previous.enabled !== current.enabled ||
            previous.checker !== current.checker ||
            previous.ignored !== current.ignored
          )
            schedule();
        },
        destroy() {
          destroyed = true;
          clearTimeout(timer);
        },
      };
    },
  });
}

export const SpellCheck = Extension.create({
  name: "spellCheck",
  addProseMirrorPlugins: () => [createSpellCheckPlugin()],
});
