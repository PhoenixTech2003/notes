"use client";

import { TextSelection } from "@tiptap/pm/state";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ToolButton } from "../../../../_components/editor-controls";
import {
  foldedHeadings,
  foldsHiding,
  headingFoldKey,
  outlineHeadings,
} from "./heading-fold";

/** The note's headings, nested by level; each one jumps to or folds its section. */
export function NoteOutline({
  editor,
  onClose,
  className,
}: {
  editor: Editor;
  onClose: () => void;
  className?: string;
}) {
  const headings = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const folded = foldedHeadings(ed.state);
      return outlineHeadings(ed.state.doc).map((heading) => ({
        ...heading,
        folded: folded.has(heading.pos),
        hasContent:
          heading.end > heading.pos + ed.state.doc.nodeAt(heading.pos)!.nodeSize,
      }));
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const topLevel = Math.min(...headings.map((heading) => heading.level));

  const goTo = (pos: number) => {
    const { state, view } = editor;
    const end = pos + state.doc.nodeAt(pos)!.nodeSize - 1;
    view.dispatch(
      state.tr
        .setMeta(headingFoldKey, { unfold: foldsHiding(state, pos) })
        .setSelection(TextSelection.create(state.doc, end)),
    );
    view.focus();
    // On narrow screens the outline covers the note, so get out of the way.
    if (!matchMedia("(min-width: 48rem)").matches) onClose();
    requestAnimationFrame(() =>
      (view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      }),
    );
  };

  return (
    <aside
      aria-label="Outline"
      className={cn("flex w-64 flex-col border-l bg-background", className)}
    >
      <div className="flex items-center justify-between border-b px-3 py-1.5">
        <h2 className="text-xs font-medium text-muted-foreground">Outline</h2>
        <ToolButton label="Close outline" onClick={onClose}>
          <XIcon />
        </ToolButton>
      </div>
      {headings.length === 0 ? (
        <p className="px-3 py-4 text-sm text-muted-foreground">
          Headings you add appear here.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto py-2">
          {headings.map((heading) => (
            <li
              key={heading.pos}
              className="flex items-center gap-0.5 pr-2"
              style={{ paddingLeft: `${(heading.level - topLevel) * 0.875 + 0.25}rem` }}
            >
              {heading.hasContent ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={heading.folded ? "Expand section" : "Collapse section"}
                  aria-expanded={!heading.folded}
                  onClick={() =>
                    editor.view.dispatch(
                      editor.state.tr.setMeta(headingFoldKey, { toggle: heading.pos }),
                    )
                  }
                >
                  <ChevronDownIcon
                    className={cn("transition-transform", heading.folded && "-rotate-90")}
                  />
                </Button>
              ) : (
                <span className="size-6 shrink-0" />
              )}
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "min-w-0 flex-1 justify-start truncate font-normal",
                  heading.level === topLevel && "font-medium",
                  !heading.text && "text-muted-foreground",
                )}
                onClick={() => goTo(heading.pos)}
              >
                <span className="truncate">{heading.text || "Untitled heading"}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
