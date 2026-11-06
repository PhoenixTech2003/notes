"use client";

import { createSearchRegex } from "@tiptap/extension-find-and-replace";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaseSensitiveIcon,
  RegexIcon,
  ReplaceIcon,
  SearchIcon,
  WholeWordIcon,
  XIcon,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ToolButton } from "../../../../_components/editor-controls";

const REGEX_SYNTAX_URL = "https://github.com/google/re2/wiki/Syntax";

/** Brings the selected match into view inside the scrolling writing area. */
function revealCurrentResult(editor: Editor) {
  requestAnimationFrame(() => {
    editor.view.dom
      .querySelector(".find-and-replace-result-current")
      ?.scrollIntoView({ block: "center", inline: "nearest" });
  });
}

/**
 * Find and replace for one note, built on Tiptap's FindAndReplace extension.
 *
 * Enter and Shift+Enter move between matches from the find field, Enter in the
 * replace field replaces the current match, ArrowDown/ArrowUp and
 * Mod+Shift+F/Mod+Shift+D move between matches anywhere in the panel, and
 * Escape closes it.
 */
export function SearchAndReplacePanel({
  editor,
  open,
  onClose,
  searchInputRef,
  className,
}: {
  editor: Editor;
  open: boolean;
  onClose: () => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [replaceTerm, setReplaceTerm] = useState("");
  // Lets the open/close effect read the term without re-running per keystroke.
  const searchTermRef = useRef(searchTerm);

  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const storage = ed.storage.findAndReplace;
      return {
        caseSensitive: storage.caseSensitive,
        wholeWord: storage.wholeWord,
        useRegex: storage.useRegex,
        total: storage.results.length,
        currentIndex: storage.currentIndex,
        canReplace: ed.can().replace(),
        canReplaceAll: ed.can().replaceAll(),
      };
    },
  });

  // Matches are only highlighted while the panel is open. Closing suspends the
  // search but keeps both terms, so reopening picks up where it left off.
  useEffect(() => {
    if (open) editor.commands.setSearchTerm(searchTermRef.current);
    else editor.commands.clearSearch();
  }, [open, editor]);

  if (!open) return null;

  const canNavigate = state.total > 0;
  const invalidPattern =
    state.useRegex &&
    searchTerm !== "" &&
    createSearchRegex(searchTerm, {
      caseSensitive: state.caseSensitive,
      useRegex: true,
      wholeWord: false,
    }) === null;

  const countLabel = !searchTerm
    ? ""
    : state.total === 0
      ? "No results"
      : `${state.currentIndex === null ? 0 : state.currentIndex + 1} / ${state.total}`;

  const goToNext = () => {
    if (editor.commands.goToNextResult()) revealCurrentResult(editor);
  };

  const goToPrevious = () => {
    if (editor.commands.goToPreviousResult()) revealCurrentResult(editor);
  };

  const replaceCurrent = () => {
    if (editor.commands.replace()) revealCurrentResult(editor);
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (
      event.key === "ArrowDown" ||
      (mod && event.shiftKey && key === "f")
    ) {
      event.preventDefault();
      goToNext();
    } else if (
      event.key === "ArrowUp" ||
      (mod && event.shiftKey && key === "d")
    ) {
      event.preventDefault();
      goToPrevious();
    }
  };

  return (
    <div
      role="search"
      aria-label="Find and replace"
      onKeyDown={onPanelKeyDown}
      className={cn(
        "flex flex-col gap-1.5 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg",
        className,
      )}
    >
      <div className="flex items-center gap-1">
        <InputGroup className="min-w-0 flex-1">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchInputRef}
            autoFocus
            value={searchTerm}
            onChange={(event) => {
              const term = event.target.value;
              setSearchTerm(term);
              searchTermRef.current = term;
              editor.commands.setSearchTerm(term);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (event.shiftKey) goToPrevious();
              else goToNext();
            }}
            placeholder="Find"
            aria-label="Find"
            aria-invalid={invalidPattern || undefined}
            spellCheck={false}
            autoComplete="off"
          />
          <InputGroupAddon align="inline-end" className="gap-0.5">
            <OptionToggle
              label="Match case"
              pressed={state.caseSensitive}
              onClick={() =>
                editor.commands.setCaseSensitive(!state.caseSensitive)
              }
            >
              <CaseSensitiveIcon />
            </OptionToggle>
            <OptionToggle
              label={
                state.useRegex
                  ? "Whole word is off for regular expressions"
                  : "Match whole word"
              }
              pressed={state.wholeWord && !state.useRegex}
              disabled={state.useRegex}
              onClick={() => editor.commands.setWholeWord(!state.wholeWord)}
            >
              <WholeWordIcon />
            </OptionToggle>
            <OptionToggle
              label="Use regular expression"
              pressed={state.useRegex}
              onClick={() => editor.commands.setUseRegex(!state.useRegex)}
            >
              <RegexIcon />
            </OptionToggle>
          </InputGroupAddon>
        </InputGroup>

        <span
          aria-live="polite"
          className="w-16 shrink-0 text-center text-xs text-muted-foreground tabular-nums"
        >
          {countLabel}
        </span>
        <ToolButton
          label="Previous match"
          disabled={!canNavigate}
          onClick={goToPrevious}
        >
          <ArrowUpIcon />
        </ToolButton>
        <ToolButton
          label="Next match"
          disabled={!canNavigate}
          onClick={goToNext}
        >
          <ArrowDownIcon />
        </ToolButton>
        <ToolButton label="Close" onClick={onClose}>
          <XIcon />
        </ToolButton>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <InputGroup className="min-w-40 flex-1">
          <InputGroupAddon>
            <ReplaceIcon />
          </InputGroupAddon>
          <InputGroupInput
            value={replaceTerm}
            onChange={(event) => {
              setReplaceTerm(event.target.value);
              editor.commands.setReplaceTerm(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              replaceCurrent();
            }}
            placeholder="Replace with"
            aria-label="Replace with"
            spellCheck={false}
            autoComplete="off"
          />
        </InputGroup>
        <Button
          variant="outline"
          disabled={!state.canReplace}
          onClick={replaceCurrent}
        >
          Replace
        </Button>
        <Button
          variant="outline"
          disabled={!canNavigate || !state.canReplaceAll}
          onClick={() => editor.commands.replaceAll()}
        >
          Replace all
        </Button>
      </div>

      {state.useRegex && (
        <p className="px-1 text-xs text-muted-foreground">
          {invalidPattern
            ? "This pattern isn’t valid. "
            : "Patterns use RE2 syntax, without lookarounds or backreferences. "}
          <a
            href={REGEX_SYNTAX_URL}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            Syntax guide
          </a>
        </p>
      )}
    </div>
  );
}

function OptionToggle({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <InputGroupButton
            size="icon-xs"
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
            className="aria-pressed:bg-muted aria-pressed:text-foreground"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
