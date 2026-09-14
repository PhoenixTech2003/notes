import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type NSpell from "nspell";

type SpellState = {
  enabled: boolean;
  status: "loading" | "ready" | "error";
  checker: NSpell | null;
  ignored: ReadonlySet<string>;
  decorations: DecorationSet;
};

type SpellAction =
  | { enabled: boolean }
  | { checker: NSpell }
  | { error: true }
  | { ignore: string }
  | { decorations: DecorationSet };

export const spellCheckKey = new PluginKey<SpellState>("spellCheck");

let checkerPromise: Promise<NSpell> | undefined;

function loadChecker() {
  checkerPromise ??= Promise.all([
    import("nspell"),
    fetch("/api/spelling-dictionary").then(async (response) => {
      if (!response.ok) throw new Error("Cannot load spelling dictionary");
      return (await response.json()) as { aff: string; dic: string };
    }),
  ])
    .then(([{ default: nspell }, dictionary]) => nspell(dictionary))
    .catch((error) => {
      checkerPromise = undefined;
      throw error;
    });
  return checkerPromise;
}

export const normalizeWord = (word: string) => word.replaceAll("’", "'");

/** Join text across marks without losing ProseMirror's UTF-16 positions. */
export function findMisspellings(
  doc: ProseMirrorNode,
  checker: Pick<NSpell, "correct">,
  ignored: ReadonlySet<string>,
) {
  const decorations: Decoration[] = [];
  const checked = new Map<string, boolean>();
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
    // Exclude URLs, email addresses and tokens containing digits.
    text = text.replace(
      /(?:https?:\/\/|www\.)\S+|\S+@\S+|[\p{L}\p{N}_]*\d[\p{L}\p{N}_]*/gu,
      (token) => " ".repeat(token.length),
    );
    for (const match of text.matchAll(
      /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu,
    )) {
      const word = match[0];
      const normalized = normalizeWord(word);
      if (ignored.has(normalized.toLowerCase())) continue;
      const correct = checked.get(normalized) ?? checker.correct(normalized);
      checked.set(normalized, correct);
      if (!correct) {
        const from = pos + 1 + match.index;
        decorations.push(
          Decoration.inline(
            from,
            from + word.length,
            {
              class: "spelling-error",
              "data-spelling-error": "true",
            },
            { word },
          ),
        );
      }
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

export function spellingAt(state: EditorState, pos = state.selection.from) {
  const spelling = spellCheckKey.getState(state);
  if (!spelling?.enabled || spelling.status !== "ready") return null;
  const match = spelling.decorations
    .find(pos, pos)
    .find(
      (decoration) =>
        decoration.from <= pos &&
        decoration.to >= pos &&
        state.doc.textBetween(decoration.from, decoration.to) ===
          decoration.spec.word,
    );
  return match
    ? { from: match.from, to: match.to, word: match.spec.word as string }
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
              normalizeWord(action.ignore).toLowerCase(),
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
          const current = spellCheckKey.getState(view.state)!;
          const decorations = findMisspellings(
            view.state.doc,
            current.checker!,
            current.ignored,
          );
          view.dispatch(view.state.tr.setMeta(spellCheckKey, { decorations }));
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
