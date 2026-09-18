"use client";

import type { ChainedCommands } from "@tiptap/core";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BaselineIcon,
  BoldIcon,
  ClipboardPasteIcon,
  ClipboardTypeIcon,
  CodeIcon,
  CopyIcon,
  ExternalLinkIcon,
  HighlighterIcon,
  ItalicIcon,
  Link2Icon,
  PencilIcon,
  PilcrowIcon,
  RemoveFormattingIcon,
  ScissorsIcon,
  SquareCodeIcon,
  StrikethroughIcon,
  SubscriptIcon,
  SuperscriptIcon,
  TableIcon,
  TextSearchIcon,
  TextSelectIcon,
  Trash2Icon,
  TypeIcon,
  UnderlineIcon,
  UnlinkIcon,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useModifierKey } from "@/hooks/use-modifier-key";
import {
  CODE_LANGUAGES,
  TABLE_ACTION_GROUPS,
  TEXT_COLOURS,
} from "./editor-extensions";

import {
  lintAt,
  spellCheckKey,
  type LintSuggestion,
  type TextLint,
} from "./spell-check";

type Command = (chain: ChainedCommands) => ChainedCommands;

// Shortcut keys follow the modifier; these are Tiptap's default bindings.
const MARKS = [
  { name: "bold", label: "Bold", icon: BoldIcon, keys: ["B"] },
  { name: "italic", label: "Italic", icon: ItalicIcon, keys: ["I"] },
  { name: "underline", label: "Underline", icon: UnderlineIcon, keys: ["U"] },
  {
    name: "strike",
    label: "Strikethrough",
    icon: StrikethroughIcon,
    keys: ["Shift", "S"],
  },
  {
    name: "highlight",
    label: "Highlight",
    icon: HighlighterIcon,
    keys: ["Shift", "H"],
  },
  { name: "code", label: "Inline code", icon: CodeIcon, keys: ["E"] },
  {
    name: "superscript",
    label: "Superscript",
    icon: SuperscriptIcon,
    keys: ["."],
  },
  { name: "subscript", label: "Subscript", icon: SubscriptIcon, keys: [","] },
] as const;

type MarkName = (typeof MARKS)[number]["name"];

const TOGGLE_MARK: Record<MarkName, Command> = {
  bold: (chain) => chain.toggleBold(),
  italic: (chain) => chain.toggleItalic(),
  underline: (chain) => chain.toggleUnderline(),
  strike: (chain) => chain.toggleStrike(),
  highlight: (chain) => chain.toggleHighlight(),
  code: (chain) => chain.toggleCode(),
  superscript: (chain) => chain.toggleSuperscript(),
  subscript: (chain) => chain.toggleSubscript(),
};

const BLOCK_STYLES = [
  { level: 0, label: "Body text" },
  { level: 2, label: "Heading" },
  { level: 3, label: "Subheading" },
  { level: 4, label: "Small heading" },
] as const;

type BlockLevel = (typeof BLOCK_STYLES)[number]["level"];

const setBlock = (chain: ChainedCommands, level: BlockLevel) =>
  level === 0 ? chain.setParagraph() : chain.setHeading({ level });

const ALIGNMENTS = [
  { value: "left", label: "Left", icon: AlignLeftIcon, key: "L" },
  { value: "center", label: "Centre", icon: AlignCenterIcon, key: "E" },
  { value: "right", label: "Right", icon: AlignRightIcon, key: "R" },
  { value: "justify", label: "Justify", icon: AlignJustifyIcon, key: "J" },
] as const;

type Alignment = (typeof ALIGNMENTS)[number]["value"];

const MAC_KEYS: Record<string, string> = { Shift: "⇧", Alt: "⌥" };

type EditorContextMenuProps = {
  editor: Editor;
  onEditLink: () => void;
  onFindAndReplace: () => void;
  onNotice: (notice: { text: string } | null) => void;
};

export function EditorContextMenu({
  children,
  ...props
}: EditorContextMenuProps & { children: ReactNode }) {
  const { editor } = props;

  return (
    <ContextMenu>
      <ContextMenuTrigger
        className="select-text"
        onContextMenu={(event) => {
          // Right-clicking outside the selection moves the cursor there first.
          const at = editor.view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });
          const { from, to } = editor.state.selection;
          if (
            at &&
            (lintAt(editor.state, at.pos) || at.pos < from || at.pos > to)
          ) {
            editor.commands.setTextSelection(at.pos);
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-60">
        <EditorMenuItems {...props} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

function EditorMenuItems({
  editor,
  onEditLink,
  onFindAndReplace,
  onNotice,
}: EditorContextMenuProps) {
  const modifierKey = useModifierKey();
  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      lint: lintAt(ed.state),
      hasSelection: !ed.state.selection.empty,
      link: ed.isActive("link")
        ? ((ed.getAttributes("link").href as string | undefined) ?? "")
        : null,
      canSetLink: ed.can().setLink({ href: "https://example.com" }),
      canFormat: ed.can().toggleBold(),
      marks: MARKS.map((mark) => ed.isActive(mark.name)),
      colour: (ed.getAttributes("textStyle").color as string | undefined) ?? "",
      block:
        BLOCK_STYLES.find((style) =>
          style.level === 0
            ? ed.isActive("paragraph")
            : ed.isActive("heading", { level: style.level }),
        )?.level ?? null,
      canSetBlock: BLOCK_STYLES.map((style) =>
        setBlock(ed.can().chain(), style.level).run(),
      ),
      align:
        ALIGNMENTS.find((alignment) =>
          ed.isActive({ textAlign: alignment.value }),
        )?.value ?? "left",
      canAlign: ed.can().setTextAlign("left"),
      table: ed.isActive("table")
        ? TABLE_ACTION_GROUPS.map((group) =>
            group.map((action) => action.command(ed.can().chain()).run()),
          )
        : null,
      language: ed.isActive("codeBlock")
        ? ((ed.getAttributes("codeBlock").language as string | undefined) ??
          "plaintext")
        : null,
    }),
  });
  const { table, language, link } = state;
  const finding = state.lint;
  const suggestions = finding?.lint.suggestions.slice(0, 5) ?? [];

  const applySuggestion = (suggestion: LintSuggestion, expected: TextLint) => {
    // Read the current range so intervening edits cannot replace stale text.
    const current = lintAt(editor.state);
    if (current?.lint.problemText !== expected.problemText) return;
    const tr = editor.state.tr;
    if (suggestion.kind === "remove") tr.delete(current.from, current.to);
    else if (suggestion.kind === "insertAfter")
      tr.insertText(suggestion.text, current.to, current.to);
    else tr.insertText(suggestion.text, current.from, current.to);
    editor.view.dispatch(tr);
    editor.commands.focus();
  };

  const shortcut = (...keys: string[]) =>
    modifierKey === "⌘"
      ? `⌘${keys.map((key) => MAC_KEYS[key] ?? key).join("")}`
      : ["Ctrl", ...keys].join("+");

  const run = (command: Command) => command(editor.chain().focus()).run();

  const withClipboard = (task: () => Promise<void>, fallbackKeys?: string) => {
    onNotice(null);
    task().catch(() =>
      onNotice({
        text: `Your browser blocked clipboard access from the menu.${fallbackKeys ? ` Use ${fallbackKeys} instead.` : ""}`,
      }),
    );
  };

  return (
    <>
      {finding && (
        <ContextMenuGroup>
          <ContextMenuLabel className="max-w-64 text-xs font-normal whitespace-normal text-muted-foreground">
            {finding.lint.message}
          </ContextMenuLabel>
          {suggestions.length ? (
            suggestions.map((suggestion) => (
              <ContextMenuItem
                key={`${suggestion.kind}:${suggestion.text}`}
                onClick={() => applySuggestion(suggestion, finding.lint)}
              >
                {suggestion.kind === "remove"
                  ? "Remove"
                  : suggestion.kind === "insertAfter"
                    ? `Insert “${suggestion.text}”`
                    : suggestion.text}
              </ContextMenuItem>
            ))
          ) : (
            <ContextMenuItem disabled>No suggestions</ContextMenuItem>
          )}
          <ContextMenuItem
            onClick={() => {
              editor.view.dispatch(
                editor.state.tr.setMeta(spellCheckKey, {
                  ignore: finding.lint,
                }),
              );
            }}
          >
            {finding.lint.kind === "spelling" ? "Ignore all" : "Ignore"}
          </ContextMenuItem>
          <ContextMenuSeparator />
        </ContextMenuGroup>
      )}
      <ContextMenuItem
        disabled={!state.hasSelection}
        onClick={() =>
          withClipboard(() => copySelection(editor, true), shortcut("X"))
        }
      >
        <ScissorsIcon />
        Cut
        <ContextMenuShortcut>{shortcut("X")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabled={!state.hasSelection}
        onClick={() =>
          withClipboard(() => copySelection(editor, false), shortcut("C"))
        }
      >
        <CopyIcon />
        Copy
        <ContextMenuShortcut>{shortcut("C")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        onClick={() =>
          withClipboard(() => pasteClipboard(editor, false), shortcut("V"))
        }
      >
        <ClipboardPasteIcon />
        Paste
        <ContextMenuShortcut>{shortcut("V")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        onClick={() =>
          withClipboard(
            () => pasteClipboard(editor, true),
            shortcut("Shift", "V"),
          )
        }
      >
        <ClipboardTypeIcon />
        Paste without formatting
        <ContextMenuShortcut>{shortcut("Shift", "V")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabled={!state.hasSelection}
        onClick={() => run((chain) => chain.deleteSelection())}
      >
        <Trash2Icon />
        Delete
      </ContextMenuItem>

      <ContextMenuSeparator />

      {link === null ? (
        <ContextMenuItem
          disabled={!state.hasSelection || !state.canSetLink}
          onClick={onEditLink}
        >
          <Link2Icon />
          Insert link
          <ContextMenuShortcut>{shortcut("K")}</ContextMenuShortcut>
        </ContextMenuItem>
      ) : (
        <>
          <ContextMenuItem
            disabled={!link}
            onClick={() => window.open(link, "_blank", "noopener,noreferrer")}
          >
            <ExternalLinkIcon />
            Open link
          </ContextMenuItem>
          <ContextMenuItem
            disabled={!link}
            onClick={() =>
              withClipboard(() => navigator.clipboard.writeText(link))
            }
          >
            <CopyIcon />
            Copy link address
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              run((chain) => chain.extendMarkRange("link"));
              onEditLink();
            }}
          >
            <PencilIcon />
            Edit link
            <ContextMenuShortcut>{shortcut("K")}</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() =>
              run((chain) => chain.extendMarkRange("link").unsetLink())
            }
          >
            <UnlinkIcon />
            Remove link
          </ContextMenuItem>
        </>
      )}

      <ContextMenuSeparator />

      {table && (
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <TableIcon />
            Table
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {TABLE_ACTION_GROUPS.map((group, groupIndex) => (
              <Fragment key={group[0].label}>
                {groupIndex > 0 && <ContextMenuSeparator />}
                {group.map((action, actionIndex) => (
                  <ContextMenuItem
                    key={action.label}
                    disabled={!table[groupIndex][actionIndex]}
                    onClick={() => run(action.command)}
                  >
                    {action.label}
                  </ContextMenuItem>
                ))}
              </Fragment>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
      )}

      {language && (
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <SquareCodeIcon />
            Code block
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuRadioGroup
              value={language}
              onValueChange={(value: string) =>
                run((chain) =>
                  chain.updateAttributes("codeBlock", { language: value }),
                )
              }
            >
              {CODE_LANGUAGES.map((lang) => (
                <ContextMenuRadioItem
                  key={lang.value}
                  value={lang.value}
                  closeOnClick
                >
                  {lang.label}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() => run((chain) => chain.toggleCodeBlock())}
            >
              Back to text
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
      )}

      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <TypeIcon />
          Format
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-56">
          {MARKS.map((mark, index) => (
            <ContextMenuCheckboxItem
              key={mark.name}
              checked={state.marks[index]}
              disabled={!state.canFormat}
              closeOnClick
              onCheckedChange={() => run(TOGGLE_MARK[mark.name])}
            >
              <mark.icon />
              {mark.label}
              <ContextMenuShortcut>
                {shortcut(...mark.keys)}
              </ContextMenuShortcut>
            </ContextMenuCheckboxItem>
          ))}
          <ContextMenuSeparator />
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <BaselineIcon />
              Text colour
            </ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuRadioGroup
                value={state.colour}
                onValueChange={(value: string) =>
                  run((chain) =>
                    value ? chain.setColor(value) : chain.unsetColor(),
                  )
                }
              >
                {TEXT_COLOURS.map((colour) => (
                  <ContextMenuRadioItem
                    key={colour.label}
                    value={colour.value}
                    disabled={!state.canFormat}
                    closeOnClick
                  >
                    <span
                      className="size-3.5 shrink-0 rounded-full ring-1 ring-foreground/15"
                      style={{
                        backgroundColor: colour.value || "var(--foreground)",
                      }}
                    />
                    {colour.label}
                  </ContextMenuRadioItem>
                ))}
              </ContextMenuRadioGroup>
            </ContextMenuSubContent>
          </ContextMenuSub>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <PilcrowIcon />
          Paragraph style
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-52">
          <ContextMenuRadioGroup
            value={state.block}
            onValueChange={(level: BlockLevel) =>
              run((chain) => setBlock(chain, level))
            }
          >
            {BLOCK_STYLES.map((style, index) => (
              <ContextMenuRadioItem
                key={style.level}
                value={style.level}
                disabled={!state.canSetBlock[index]}
                closeOnClick
              >
                {style.label}
                <ContextMenuShortcut>
                  {shortcut("Alt", String(style.level))}
                </ContextMenuShortcut>
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <AlignLeftIcon />
          Align
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-52">
          <ContextMenuRadioGroup
            value={state.align}
            onValueChange={(value: Alignment) =>
              run((chain) => chain.setTextAlign(value))
            }
          >
            {ALIGNMENTS.map((alignment) => (
              <ContextMenuRadioItem
                key={alignment.value}
                value={alignment.value}
                disabled={!state.canAlign}
                closeOnClick
              >
                <alignment.icon />
                {alignment.label}
                <ContextMenuShortcut>
                  {shortcut("Shift", alignment.key)}
                </ContextMenuShortcut>
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuItem
        onClick={() => run((chain) => chain.unsetAllMarks().clearNodes())}
      >
        <RemoveFormattingIcon />
        Clear formatting
      </ContextMenuItem>

      <ContextMenuSeparator />

      <ContextMenuItem onClick={onFindAndReplace}>
        <TextSearchIcon />
        Find and replace
        <ContextMenuShortcut>{shortcut("F")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem onClick={() => run((chain) => chain.selectAll())}>
        <TextSelectIcon />
        Select all
        <ContextMenuShortcut>{shortcut("A")}</ContextMenuShortcut>
      </ContextMenuItem>
    </>
  );
}

/** Copies the selection the way the editor's own copy does, formatting included. */
async function copySelection(editor: Editor, cut: boolean) {
  const { dom, text } = editor.view.serializeForClipboard(
    editor.state.selection.content(),
  );
  await navigator.clipboard.write([
    new ClipboardItem({
      "text/html": new Blob([dom.innerHTML], { type: "text/html" }),
      "text/plain": new Blob([text], { type: "text/plain" }),
    }),
  ]);
  if (cut) editor.chain().focus().deleteSelection().run();
  else editor.commands.focus();
}

/** Runs the clipboard through the editor's paste handling, pictures included. */
async function pasteClipboard(editor: Editor, plainText: boolean) {
  const data = new DataTransfer();
  for (const item of await navigator.clipboard.read()) {
    for (const type of item.types) {
      const blob = await item.getType(type);
      if (type.startsWith("image/")) {
        data.items.add(new File([blob], "Pasted picture", { type }));
      } else {
        data.setData(type, await blob.text());
      }
    }
  }

  editor.commands.focus();
  const event = new ClipboardEvent("paste", { clipboardData: data });
  const html = data.getData("text/html");
  if (html && !plainText) editor.view.pasteHTML(html, event);
  else editor.view.pasteText(data.getData("text/plain"), event);
}
