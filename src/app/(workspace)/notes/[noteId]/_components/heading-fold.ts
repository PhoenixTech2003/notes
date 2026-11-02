import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export type OutlineHeading = {
  pos: number;
  level: number;
  text: string;
  /** Position just past the heading's section: the next heading at its level or higher. */
  end: number;
};

type FoldAction = { toggle: number } | { unfold: number[] } | { fold: number[] };

export const headingFoldKey = new PluginKey<ReadonlySet<number>>("headingFold");

/** The note's top-level headings with the range each one's section covers. */
export function outlineHeadings(doc: ProseMirrorNode): OutlineHeading[] {
  const headings: OutlineHeading[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== "heading") return;
    headings.push({
      pos,
      level: node.attrs.level as number,
      text: node.textContent,
      end: doc.content.size,
    });
  });
  headings.forEach((heading, index) => {
    const next = headings
      .slice(index + 1)
      .find((later) => later.level <= heading.level);
    if (next) heading.end = next.pos;
  });
  return headings;
}

export const foldedHeadings = (state: EditorState) =>
  headingFoldKey.getState(state) ?? new Set<number>();

/** Folded headings whose hidden content contains the position. */
export const foldsHiding = (state: EditorState, pos: number) =>
  foldedHeadings(state).size === 0
    ? []
    : outlineHeadings(state.doc)
    .filter((heading) => foldedHeadings(state).has(heading.pos))
    .filter((heading) => {
      const start = heading.pos + state.doc.nodeAt(heading.pos)!.nodeSize;
      return pos >= start && pos < heading.end;
    })
    .map((heading) => heading.pos);

/** Heading texts with repeat counts, so folds can be found again after a reload. */
const foldKeys = (doc: ProseMirrorNode, folded: ReadonlySet<number>) => {
  const seen = new Map<string, number>();
  return outlineHeadings(doc).flatMap((heading) => {
    const key = `${heading.level}:${heading.text}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return folded.has(heading.pos) ? [`${key}#${count}`] : [];
  });
};

const foldsFromKeys = (doc: ProseMirrorNode, keys: string[]) => {
  const seen = new Map<string, number>();
  return outlineHeadings(doc).flatMap((heading) => {
    const key = `${heading.level}:${heading.text}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return keys.includes(`${key}#${count}`) ? [heading.pos] : [];
  });
};

function readStoredFolds(storageKey: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(value) ? value.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

function chevron(folded: boolean, pos: number) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "heading-fold-toggle";
  button.contentEditable = "false";
  button.dataset.foldPos = String(pos);
  button.setAttribute("aria-label", folded ? "Expand section" : "Collapse section");
  button.setAttribute("aria-expanded", String(!folded));
  button.innerHTML =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  return button;
}

/**
 * Obsidian-style folding: a heading hides everything up to the next heading of
 * its level or higher. Folds are decorations only, so the synced document never
 * changes; they are remembered per note on this device.
 */
export function headingFold(storageKey: string) {
  return Extension.create({
    name: "headingFold",

    addProseMirrorPlugins() {
      return [
        new Plugin<ReadonlySet<number>>({
          key: headingFoldKey,
          state: {
            // The document is already loaded here, so stored folds resolve at once.
            init: (_config, state) =>
              new Set(foldsFromKeys(state.doc, readStoredFolds(storageKey))),
            apply(tr, value, _oldState, newState) {
              const action = tr.getMeta(headingFoldKey) as FoldAction | undefined;
              let folded = new Set(
                [...value]
                  .map((pos) => tr.mapping.mapResult(pos))
                  .filter((result) => !result.deleted)
                  .map((result) => result.pos)
                  .filter((pos) => newState.doc.nodeAt(pos)?.type.name === "heading"),
              );
              if (action && "toggle" in action) {
                if (folded.has(action.toggle)) folded.delete(action.toggle);
                else folded.add(action.toggle);
              } else if (action && "unfold" in action) {
                action.unfold.forEach((pos) => folded.delete(pos));
              } else if (action && "fold" in action) {
                folded = new Set(action.fold);
              }
              return folded;
            },
          },

          appendTransaction(_transactions, _oldState, newState) {
            // Hidden text can't be edited, so a cursor that lands in it opens the fold.
            const hiding = foldsHiding(newState, newState.selection.head);
            if (!hiding.length) return null;
            return newState.tr.setMeta(headingFoldKey, { unfold: hiding });
          },

          view: (view) => {
            let saved = JSON.stringify(foldKeys(view.state.doc, foldedHeadings(view.state)));
            return {
              update(view) {
                const keys = foldKeys(view.state.doc, foldedHeadings(view.state));
                if (JSON.stringify(keys) === saved) return;
                saved = JSON.stringify(keys);
                if (keys.length) localStorage.setItem(storageKey, saved);
                else localStorage.removeItem(storageKey);
              },
            };
          },

          props: {
            decorations(state) {
              const folded = foldedHeadings(state);
              const decorations: Decoration[] = [];
              for (const heading of outlineHeadings(state.doc)) {
                const isFolded = folded.has(heading.pos);
                const node = state.doc.nodeAt(heading.pos)!;
                decorations.push(
                  Decoration.widget(heading.pos + 1, () => chevron(isFolded, heading.pos), {
                    side: -1,
                    key: `fold-${heading.pos}-${isFolded}`,
                    ignoreSelection: true,
                  }),
                );
                if (!isFolded) continue;
                decorations.push(
                  Decoration.node(heading.pos, heading.pos + node.nodeSize, {
                    class: "is-folded",
                  }),
                );
                state.doc.forEach((child, pos) => {
                  if (pos > heading.pos && pos < heading.end) {
                    decorations.push(
                      Decoration.node(pos, pos + child.nodeSize, {
                        class: "is-fold-hidden",
                      }),
                    );
                  }
                });
              }
              return DecorationSet.create(state.doc, decorations);
            },

            handleDOMEvents: {
              mousedown(view, event) {
                const toggle = (event.target as HTMLElement).closest<HTMLElement>(
                  ".heading-fold-toggle",
                );
                if (!toggle) return false;
                event.preventDefault();
                view.dispatch(
                  view.state.tr.setMeta(headingFoldKey, {
                    toggle: Number(toggle.dataset.foldPos),
                  }),
                );
                return true;
              },
            },
          },
        }),
      ];
    },
  });
}
