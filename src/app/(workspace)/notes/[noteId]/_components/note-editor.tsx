"use client";
"use no memo";

import { useAction } from "convex/react";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { createContext, use } from "react";
import { Extension } from "@tiptap/core";
import { automergeExtension } from "./automerge-editor";
import type { DocHandle } from "@automerge/automerge-repo";
import type { NoteDocument } from "@/state/note-document";
import FileHandler from "@tiptap/extension-file-handler";
import { Markdown } from "@tiptap/markdown";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import { BubbleMenu, FloatingMenu } from "@tiptap/react/menus";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BaselineIcon,
  BoldIcon,
  CodeIcon,
  DownloadIcon,
  FileDownIcon,
  FileTextIcon,
  Heading2Icon,
  HighlighterIcon,
  ImageIcon,
  ItalicIcon,
  Link2Icon,
  ListIcon,
  ListOrderedIcon,
  ListTreeIcon,
  ListTodoIcon,
  MinusIcon,
  QuoteIcon,
  Redo2Icon,
  RemoveFormattingIcon,
  SlidersHorizontalIcon,
  SmilePlusIcon,
  SpellCheckIcon,
  SquareCodeIcon,
  SquarePlayIcon,
  StrikethroughIcon,
  SubscriptIcon,
  SuperscriptIcon,
  TableIcon,
  TextSearchIcon,
  UnderlineIcon,
  Undo2Icon,
  UnlinkIcon,
  XIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { downloadFile, downloadPdf, pluralize } from "@/lib/utils";
import { SpellCheck, spellCheckKey } from "./spell-check";
import { EditorContextMenu } from "./editor-context-menu";
import { ToolButton, ToolDivider } from "../../../../_components/editor-controls";
import {
  CODE_LANGUAGES,
  TABLE_ACTION_GROUPS,
  TEXT_COLOURS,
  editorExtensions,
} from "./editor-extensions";
import type { EmojiChoice } from "./emoji-picker";
import {
  ImageUploadPlaceholder,
  readImageSize,
  showUploadPlaceholder,
  takeUploadPlaceholder,
} from "./image-upload-placeholder";
import { headingFold } from "./heading-fold";
import { NoteEditorSkeleton } from "./note-skeleton";
import { NoteOutline } from "./note-outline";
import { SearchAndReplacePanel } from "./search-and-replace-panel";

// The emoji list is large, so it only loads once the picker is opened.
const EmojiPicker = dynamic(
  () => import("./emoji-picker").then((mod) => mod.EmojiPicker),
  { ssr: false },
);

/** Uploads pictures in place of the range, showing skeletons until they land. */
const ImageUploadContext = createContext<
  | ((files: File[], at: { from: number; to: number }, alt?: string) => void)
  | null
>(null);

const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

/** Whether the outline sidebar is shown, remembered on this device. */
const OUTLINE_KEY = "note-outline";

type Rail = "colour" | "link" | "image" | "video" | "emoji" | null;

/** A message under the toolbar: pending ones show progress, the rest problems. */
type Notice = { text: string; pending?: boolean } | null;

type NoteEditorProps = {
  /** Convex ID of the note; empty until the note has synced. */
  remoteNoteId: string;
  title: string;
  documentHandle: DocHandle<NoteDocument>;
  onTitleChange: (title: string) => void;
};

export function NoteEditor({
  remoteNoteId,
  title,
  documentHandle,
  onTitleChange,
}: NoteEditorProps) {
  const uploadImage = useAction(api.note.actions.uploadImage);
  const storeImage = async (file: File) => {
    if (!IMAGE_TYPES.includes(file.type))
      throw new Error("Use a JPEG, PNG, WebP, GIF or AVIF picture");
    if (file.size > 5 * 1024 * 1024)
      throw new Error("Choose a picture smaller than 5 MB");
    // Images live in Convex storage, so they need a synced note and a connection.
    if (!remoteNoteId || !navigator.onLine)
      throw new Error("Pictures can be added once this note has synced");
    const attachmentId = await uploadImage({
      noteId: remoteNoteId as Id<"notes">,
      bytes: await file.arrayBuffer(),
      contentType: file.type,
    });
    return `/api/images/${attachmentId}`;
  };
  const [rail, setRail] = useState<Rail>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const addImages = (
    activeEditor: Editor,
    files: File[],
    at: { from: number; to: number },
    alt?: string,
  ) =>
    void insertImageFiles(activeEditor, files, setNotice, at, storeImage, alt);
  const editor = useEditor(
    {
      extensions: [
        ...editorExtensions,
        automergeExtension(documentHandle),
        headingFold(`note-folds:${documentHandle.documentId}`),
        SpellCheck,
        ImageUploadPlaceholder,
        Markdown,
        FileHandler.configure({
          allowedMimeTypes: IMAGE_TYPES,
          consumePasteEvent: true,
          onPaste: (activeEditor, files) => {
            const { from, to } = activeEditor.state.selection;
            addImages(activeEditor, files, { from, to });
          },
          onDrop: (activeEditor, files, pos) => {
            addImages(activeEditor, files, { from: pos, to: pos });
          },
        }),
        Extension.create({
          name: "noteShortcuts",
          addKeyboardShortcuts: () => ({
            "Mod-k": ({ editor: activeEditor }) => {
              if (activeEditor.state.selection.empty) return false;

              setRail("link");
              return true;
            },
            // A space typed straight after a link ends the link.
            Space: ({ editor: activeEditor }) => {
              const { $from, empty } = activeEditor.state.selection;
              if (!empty) return false;

              const linkBefore = $from.nodeBefore?.marks.find(
                (mark) => mark.type.name === "link",
              );
              if (!linkBefore) return false;

              const linkContinues = $from.nodeAfter?.marks.some((mark) =>
                mark.eq(linkBefore),
              );
              if (linkContinues) return false;

              return activeEditor
                .chain()
                .unsetMark("link")
                .insertContent(" ")
                .run();
            },
          }),
        }),
      ],
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: {
          class: "tiptap",
          "aria-label": "Note body",
          "aria-multiline": "true",
          spellcheck: "false",
        },
      },
    },
    [],
  );

  if (!editor) {
    return <NoteEditorSkeleton />;
  }

  return (
    <ImageUploadContext
      value={(files, at, alt) => addImages(editor, files, at, alt)}
    >
      <EditorSurface
        editor={editor}
        rail={rail}
        setRail={setRail}
        notice={notice}
        setNotice={setNotice}
        title={title}
        onTitleChange={onTitleChange}
      />
    </ImageUploadContext>
  );
}

function EditorSurface({
  editor,
  rail,
  setRail,
  notice,
  setNotice,
  title,
  onTitleChange,
}: {
  editor: Editor;
  rail: Rail;
  setRail: (rail: Rail) => void;
  notice: Notice;
  setNotice: (notice: Notice) => void;
  title: string;
  onTitleChange: (title: string) => void;
}) {
  const addImages = use(ImageUploadContext)!;
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(
    () => localStorage.getItem(OUTLINE_KEY) === "open",
  );
  const [draggingFiles, setDraggingFiles] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  // Grow the title to fit its text so it never scrolls, including when the sheet resizes.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [title]);

  const openSearch = () => {
    setSearchOpen(true);
    // The panel may only mount on this render, so focus on the next frame.
    requestAnimationFrame(() => searchInputRef.current?.select());
  };

  const toggleOutline = (open: boolean) => {
    setOutlineOpen(open);
    localStorage.setItem(OUTLINE_KEY, open ? "open" : "closed");
  };

  const closeSearch = () => {
    setSearchOpen(false);
    editor.commands.focus();
  };

  // Mod+F opens find and replace instead of the browser's find bar.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.select());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      spelling: {
        enabled: spellCheckKey.getState(ed.state)!.enabled,
        status: spellCheckKey.getState(ed.state)!.status,
      },
      bold: ed.isActive("bold"),
      italic: ed.isActive("italic"),
      underline: ed.isActive("underline"),
      strike: ed.isActive("strike"),
      code: ed.isActive("code"),
      highlight: ed.isActive("highlight"),
      subscript: ed.isActive("subscript"),
      superscript: ed.isActive("superscript"),
      link: ed.isActive("link"),
      bulletList: ed.isActive("bulletList"),
      orderedList: ed.isActive("orderedList"),
      taskList: ed.isActive("taskList"),
      blockquote: ed.isActive("blockquote"),
      codeBlock: ed.isActive("codeBlock"),
      table: ed.isActive("table"),
      block: ed.isActive("heading", { level: 2 })
        ? "h2"
        : ed.isActive("heading", { level: 3 })
          ? "h3"
          : ed.isActive("heading", { level: 4 })
            ? "h4"
            : "p",
      align: (["center", "right", "justify"] as const).find((a) =>
        ed.isActive({ textAlign: a }),
      ),
      colour: (ed.getAttributes("textStyle").color as string | undefined) ?? "",
      language:
        (ed.getAttributes("codeBlock").language as string | undefined) ??
        "plaintext",
      hasTextSelection: !ed.state.selection.empty,
      canInlineMarks: ed.can().chain().focus().toggleBold().run(),
      canSetLink: ed
        .can()
        .chain()
        .focus()
        .setLink({ href: "https://example.com" })
        .run(),
      canSetParagraph: ed.can().chain().focus().setParagraph().run(),
      canSetH2: ed.can().chain().focus().setHeading({ level: 2 }).run(),
      canSetH3: ed.can().chain().focus().setHeading({ level: 3 }).run(),
      canSetH4: ed.can().chain().focus().setHeading({ level: 4 }).run(),
      canBulletList: ed.can().chain().focus().toggleBulletList().run(),
      canOrderedList: ed.can().chain().focus().toggleOrderedList().run(),
      canTaskList: ed.can().chain().focus().toggleTaskList().run(),
      canBlockquote: ed.can().chain().focus().toggleBlockquote().run(),
      canCodeBlock: ed.can().chain().focus().toggleCodeBlock().run(),
      canAlign: ed.can().chain().focus().setTextAlign("left").run(),
      canInsertMedia: ed
        .can()
        .chain()
        .focus()
        .setImage({ src: "https://example.com/image.jpg" })
        .run(),
      canInsertTable: ed
        .can()
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
      canInsertRule: ed.can().chain().focus().setHorizontalRule().run(),
      canInsertEmoji: ed
        .can()
        .chain()
        .focus()
        .insertContent({
          type: "emoji",
          attrs: { emoji: "😀", label: "grinning face" },
        })
        .run(),
      canUndo: ed.can().undo(),
      canRedo: ed.can().redo(),
      words: ed.storage.characterCount.words(),
      characters: ed.storage.characterCount.characters(),
    }),
  });

  const openRail = (next: Rail) => {
    setNotice(null);
    setMoreToolsOpen(false);
    setRail(rail === next ? null : next);
  };

  const setBlock = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "p") chain.setParagraph().run();
    else chain.setHeading({ level: Number(value.slice(1)) as 2 | 3 | 4 }).run();
  };

  const insertTable = () =>
    editor
      .chain()
      .focus()
      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
      .run();

  const readTime = Math.max(1, Math.ceil(state.words / 200));

  const exportPdf = async () => {
    setNotice({ text: "Creating PDF…", pending: true });
    try {
      // pdf-lib is large, so it loads only when a note is exported.
      const { renderNotePdf } = await import("@/lib/note-pdf");
      downloadPdf(await renderNotePdf(title, editor.getJSON()), title || "Untitled");
      setNotice(null);
    } catch {
      setNotice({ text: "Could not create the PDF. Please retry." });
    }
  };

  const exportMarkdown = () => {
    const body = editor.getMarkdown();
    const markdown = title ? `# ${title}\n\n${body}` : body;
    downloadFile(markdown, `${title || "Untitled"}.md`, "text/markdown");
  };

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col">
      <div className="relative z-20 shrink-0 border-b bg-background">
        <div
          className="flex items-center gap-0.5 overflow-x-auto px-2 py-1.5"
          role="toolbar"
          aria-label="Formatting"
        >
          <NativeSelect
            size="sm"
            value={state.block}
            onChange={(event) => setBlock(event.target.value)}
            aria-label="Text style"
            className="mr-1 shrink-0"
          >
            <NativeSelectOption
              value="p"
              disabled={state.block !== "p" && !state.canSetParagraph}
            >
              Body text
            </NativeSelectOption>
            <NativeSelectOption
              value="h2"
              disabled={state.block !== "h2" && !state.canSetH2}
            >
              Heading
            </NativeSelectOption>
            <NativeSelectOption
              value="h3"
              disabled={state.block !== "h3" && !state.canSetH3}
            >
              Subheading
            </NativeSelectOption>
            <NativeSelectOption
              value="h4"
              disabled={state.block !== "h4" && !state.canSetH4}
            >
              Small heading
            </NativeSelectOption>
          </NativeSelect>

          <ToolDivider />

          <ToolButton
            label="Bold"
            active={state.bold}
            disabled={!state.canInlineMarks}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <BoldIcon />
          </ToolButton>
          <ToolButton
            label="Italic"
            active={state.italic}
            disabled={!state.canInlineMarks}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <ItalicIcon />
          </ToolButton>
          <ToolButton
            label="Link"
            active={state.link || rail === "link"}
            disabled={
              !state.hasTextSelection || (!state.canSetLink && !state.link)
            }
            onClick={() => openRail("link")}
          >
            <Link2Icon />
          </ToolButton>

          <ToolDivider />

          <ToolButton
            label="Bulleted list"
            active={state.bulletList}
            disabled={!state.canBulletList}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <ListIcon />
          </ToolButton>
          <ToolButton
            label="Numbered list"
            active={state.orderedList}
            disabled={!state.canOrderedList}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrderedIcon />
          </ToolButton>
          <ToolButton
            label="Checklist"
            active={state.taskList}
            disabled={!state.canTaskList}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
          >
            <ListTodoIcon />
          </ToolButton>
          <ToolButton
            label="Quote"
            active={state.blockquote}
            disabled={!state.canBlockquote}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <QuoteIcon />
          </ToolButton>

          <ToolDivider />

          <ToolButton
            label="Picture"
            active={rail === "image"}
            disabled={!state.canInsertMedia}
            onClick={() => openRail("image")}
          >
            <ImageIcon />
          </ToolButton>
          <ToolButton
            label="Video"
            active={rail === "video"}
            disabled={!state.canInsertMedia}
            onClick={() => openRail("video")}
          >
            <SquarePlayIcon />
          </ToolButton>
          <ToolButton
            label="Emoji"
            active={rail === "emoji"}
            disabled={!state.canInsertEmoji}
            onClick={() => openRail("emoji")}
          >
            <SmilePlusIcon />
          </ToolButton>
          <ToolButton
            label={state.table ? "Table tools open" : "Insert table"}
            active={state.table}
            disabled={!state.table && !state.canInsertTable}
            onClick={() => {
              if (!state.table) insertTable();
            }}
          >
            <TableIcon />
          </ToolButton>

          <ToolDivider />

          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <ToolButton
              label="Spelling and grammar"
              active={state.spelling.enabled}
              onClick={() =>
                editor.view.dispatch(
                  editor.state.tr.setMeta(spellCheckKey, {
                    enabled: !state.spelling.enabled,
                  }),
                )
              }
            >
              <SpellCheckIcon />
            </ToolButton>
            <ToolButton
              label="Outline"
              active={outlineOpen}
              onClick={() => toggleOutline(!outlineOpen)}
            >
              <ListTreeIcon />
            </ToolButton>
            <ToolButton
              label="Find and replace"
              active={searchOpen}
              onClick={() => (searchOpen ? closeSearch() : openSearch())}
            >
              <TextSearchIcon />
            </ToolButton>
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={notice?.pending}
                          aria-label="Download"
                        />
                      }
                    />
                  }
                >
                  <DownloadIcon />
                </TooltipTrigger>
                <TooltipContent>Download</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-auto min-w-40">
                <DropdownMenuItem onClick={() => void exportPdf()}>
                  <FileDownIcon />
                  PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportMarkdown}>
                  <FileTextIcon />
                  Markdown
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ToolButton
              label="More formatting"
              active={moreToolsOpen}
              onClick={() => {
                setRail(null);
                setMoreToolsOpen((open) => !open);
              }}
            >
              <SlidersHorizontalIcon />
            </ToolButton>
            <ToolButton
              label="Undo"
              disabled={!state.canUndo}
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo2Icon />
            </ToolButton>
            <ToolButton
              label="Redo"
              disabled={!state.canRedo}
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo2Icon />
            </ToolButton>
          </div>
        </div>

        {moreToolsOpen && (
          <div
            className="flex items-center gap-0.5 overflow-x-auto border-t bg-muted/40 px-2 py-1.5"
            role="toolbar"
            aria-label="More formatting"
          >
            <ToolButton
              label="Underline"
              active={state.underline}
              disabled={!state.canInlineMarks}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon />
            </ToolButton>
            <ToolButton
              label="Strikethrough"
              active={state.strike}
              disabled={!state.canInlineMarks}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <StrikethroughIcon />
            </ToolButton>
            <ToolButton
              label="Inline code"
              active={state.code}
              disabled={!state.canInlineMarks}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <CodeIcon />
            </ToolButton>
            <ToolButton
              label="Highlight"
              active={state.highlight}
              disabled={!state.canInlineMarks}
              onClick={() => editor.chain().focus().toggleHighlight().run()}
            >
              <HighlighterIcon />
            </ToolButton>
            <ToolButton
              label="Superscript"
              active={state.superscript}
              disabled={!state.canInlineMarks}
              onClick={() => editor.chain().focus().toggleSuperscript().run()}
            >
              <SuperscriptIcon />
            </ToolButton>
            <ToolButton
              label="Subscript"
              active={state.subscript}
              disabled={!state.canInlineMarks}
              onClick={() => editor.chain().focus().toggleSubscript().run()}
            >
              <SubscriptIcon />
            </ToolButton>
            <ToolButton
              label="Text colour"
              active={rail === "colour" || Boolean(state.colour)}
              disabled={!state.canInlineMarks}
              onClick={() => openRail("colour")}
            >
              <BaselineIcon />
            </ToolButton>
            <ToolButton
              label="Clear formatting"
              onClick={() =>
                editor.chain().focus().unsetAllMarks().clearNodes().run()
              }
            >
              <RemoveFormattingIcon />
            </ToolButton>

            <ToolDivider />

            <ToolButton
              label="Align left"
              active={!state.align}
              disabled={!state.canAlign}
              onClick={() => editor.chain().focus().setTextAlign("left").run()}
            >
              <AlignLeftIcon />
            </ToolButton>
            <ToolButton
              label="Align centre"
              active={state.align === "center"}
              disabled={!state.canAlign}
              onClick={() =>
                editor.chain().focus().setTextAlign("center").run()
              }
            >
              <AlignCenterIcon />
            </ToolButton>
            <ToolButton
              label="Align right"
              active={state.align === "right"}
              disabled={!state.canAlign}
              onClick={() => editor.chain().focus().setTextAlign("right").run()}
            >
              <AlignRightIcon />
            </ToolButton>
            <ToolButton
              label="Justify"
              active={state.align === "justify"}
              disabled={!state.canAlign}
              onClick={() =>
                editor.chain().focus().setTextAlign("justify").run()
              }
            >
              <AlignJustifyIcon />
            </ToolButton>

            <ToolDivider />

            <ToolButton
              label="Code block"
              active={state.codeBlock}
              disabled={!state.canCodeBlock}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            >
              <SquareCodeIcon />
            </ToolButton>
            <ToolButton
              label="Divider"
              disabled={!state.canInsertRule}
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
            >
              <MinusIcon />
            </ToolButton>
          </div>
        )}

        {rail === "colour" && (
          <ColourRail
            editor={editor}
            current={state.colour}
            onClose={() => setRail(null)}
          />
        )}
        {rail === "link" && (
          <LinkRail editor={editor} onClose={() => setRail(null)} />
        )}
        {rail === "image" && (
          <ImageRail editor={editor} onClose={() => setRail(null)} />
        )}
        {rail === "video" && (
          <VideoRail editor={editor} onClose={() => setRail(null)} />
        )}
        {rail === "emoji" && (
          <EmojiPicker
            onSelect={(emoji) => {
              insertEmoji(editor, emoji);
              setRail(null);
            }}
            onClose={() => setRail(null)}
          />
        )}
        {!rail && state.table && <TableRail editor={editor} />}
        {!rail && state.codeBlock && (
          <CodeRail editor={editor} language={state.language} />
        )}

        {notice && (
          <div
            className={`flex items-center gap-2 border-t bg-muted/40 px-3 py-2 text-sm ${notice.pending ? "text-muted-foreground" : "text-destructive"}`}
            role="status"
          >
            {notice.pending && <Spinner aria-hidden="true" />}
            <p>{notice.text}</p>
            {/* A pending notice clears itself once the work finishes. */}
            {!notice.pending && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                onClick={() => setNotice(null)}
                aria-label="Dismiss message"
              >
                <XIcon />
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <SearchAndReplacePanel
            editor={editor}
            open={searchOpen}
            onClose={closeSearch}
            searchInputRef={searchInputRef}
            className="absolute top-2 right-2 left-2 z-20 sm:top-4 sm:right-6 sm:left-auto sm:w-[30rem]"
          />
          {draggingFiles && (
            <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/5 sm:inset-4">
              <span className="rounded-md bg-background px-3 py-1.5 text-sm font-medium shadow-sm">
                Drop pictures to add them
              </span>
            </div>
          )}
          {/* The editor handles drops on the text; this catches the rest of the sheet. */}
          <div
            className="min-h-0 flex-1 overflow-y-auto px-2 py-3 sm:px-6 sm:py-6"
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              setDraggingFiles(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                setDraggingFiles(false);
              }
            }}
            // Capture runs before the editor, which stops drops it handles.
            onDropCapture={() => setDraggingFiles(false)}
            onDrop={(event) => {
              if (!event.dataTransfer.files.length) return;
              // Stops the browser opening the file in place of the app.
              event.preventDefault();
              const end = editor.state.doc.content.size;
              addImages(Array.from(event.dataTransfer.files), {
                from: end,
                to: end,
              });
            }}
          >
            <div className="note-sheet">
              <Textarea
                ref={titleRef}
                value={title}
                maxLength={200}
                onChange={(event) => onTitleChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    editor.commands.focus("start");
                  }
                }}
                placeholder="Untitled"
                aria-label="Note title"
                spellCheck={false}
                rows={1}
                className="min-h-0 resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 font-serif text-3xl leading-tight font-semibold tracking-tight shadow-none placeholder:text-muted-foreground/60 focus-visible:ring-0 md:text-4xl dark:bg-transparent"
              />
              <EditorContextMenu
                editor={editor}
                onEditLink={() => {
                  if (rail !== "link") openRail("link");
                }}
                onFindAndReplace={openSearch}
                onNotice={setNotice}
              >
                <EditorContent editor={editor} />
              </EditorContextMenu>
            </div>
          </div>
        </div>
        {outlineOpen && (
          <NoteOutline
            editor={editor}
            onClose={() => toggleOutline(false)}
            className="absolute inset-y-0 right-0 z-30 shadow-lg md:static md:shadow-none"
          />
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground tabular-nums">
        {state.spelling.enabled && (
          <span className="mr-auto" role="status">
            {state.spelling.status === "loading"
              ? "Loading spelling and grammar check…"
              : state.spelling.status === "error"
                ? "Spelling and grammar check unavailable. Reload to retry."
                : "English (US) spelling & grammar · Right-click underlined text"}
          </span>
        )}
        <span>{pluralize(state.words, "word")}</span>
        <span>{pluralize(state.characters, "character")}</span>
        <span>{readTime} min read</span>
      </footer>

      <BubbleMenu
        editor={editor}
        shouldShow={({ editor: ed, from, to }) =>
          rail === null &&
          !searchOpen &&
          from !== to &&
          !ed.isActive("codeBlock") &&
          !ed.isActive("image")
        }
        options={{ placement: "top", offset: 8 }}
        className="z-10 flex items-center gap-0.5 rounded-lg border bg-popover p-1 shadow-md"
      >
        <ToolButton
          label="Bold"
          active={state.bold}
          disabled={!state.canInlineMarks}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <BoldIcon />
        </ToolButton>
        <ToolButton
          label="Italic"
          active={state.italic}
          disabled={!state.canInlineMarks}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <ItalicIcon />
        </ToolButton>
        <ToolButton
          label="Highlight"
          active={state.highlight}
          disabled={!state.canInlineMarks}
          onClick={() => editor.chain().focus().toggleHighlight().run()}
        >
          <HighlighterIcon />
        </ToolButton>
        <ToolButton
          label="Link"
          active={state.link}
          disabled={
            !state.hasTextSelection || (!state.canSetLink && !state.link)
          }
          onClick={() => openRail("link")}
        >
          <Link2Icon />
        </ToolButton>
        {state.link && (
          <ToolButton
            label="Remove link"
            onClick={() => editor.chain().focus().unsetLink().run()}
          >
            <UnlinkIcon />
          </ToolButton>
        )}
      </BubbleMenu>

      <FloatingMenu
        editor={editor}
        shouldShow={({ editor: ed, state: menuState }) => {
          const { $from, empty } = menuState.selection;
          return (
            rail === null &&
            !searchOpen &&
            empty &&
            $from.parent.type.name === "paragraph" &&
            $from.parent.content.size === 0 &&
            !ed.isActive("table") &&
            !ed.isActive("codeBlock")
          );
        }}
        options={{ placement: "left-start", offset: 10 }}
        className="z-10 flex items-center gap-0.5 rounded-lg border bg-popover p-1 shadow-md"
      >
        <ToolButton
          label="Heading"
          disabled={!state.canSetH2}
          onClick={() => editor.chain().focus().setHeading({ level: 2 }).run()}
        >
          <Heading2Icon />
        </ToolButton>
        <ToolButton
          label="Bulleted list"
          disabled={!state.canBulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <ListIcon />
        </ToolButton>
        <ToolButton
          label="Checklist"
          disabled={!state.canTaskList}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <ListTodoIcon />
        </ToolButton>
        <ToolButton
          label="Quote"
          disabled={!state.canBlockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <QuoteIcon />
        </ToolButton>
        <ToolButton
          label="Table"
          disabled={!state.canInsertTable}
          onClick={insertTable}
        >
          <TableIcon />
        </ToolButton>
        <ToolButton
          label="Picture"
          disabled={!state.canInsertMedia}
          onClick={() => openRail("image")}
        >
          <ImageIcon />
        </ToolButton>
      </FloatingMenu>
    </div>
  );
}

function insertEmoji(editor: Editor, choice: EmojiChoice) {
  editor
    .chain()
    .focus()
    .insertContent({
      type: "emoji",
      attrs: { emoji: choice.emoji, label: choice.label },
    })
    .run();
}

/* --- Rails: one row under the toolbar for whatever is being done now --- */

function Rail({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-3 py-2">
      <span className="shrink-0 text-xs font-medium text-muted-foreground">
        {label}
      </span>
      {children}
      {onClose && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          onClick={onClose}
          aria-label="Close"
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

const railInput = "h-7 min-w-40 flex-1 bg-background";

function ColourRail({
  editor,
  current,
  onClose,
}: {
  editor: Editor;
  current: string;
  onClose: () => void;
}) {
  return (
    <Rail label="Colour" onClose={onClose}>
      {TEXT_COLOURS.map((colour) => (
        <Button
          key={colour.label}
          variant="ghost"
          size="icon-sm"
          aria-label={colour.label}
          aria-pressed={current === colour.value}
          className="aria-pressed:bg-muted"
          onClick={() => {
            const chain = editor.chain().focus();
            if (colour.value) chain.setColor(colour.value).run();
            else chain.unsetColor().run();
            onClose();
          }}
        >
          <span
            className="size-4 rounded-full ring-1 ring-foreground/15"
            style={{ backgroundColor: colour.value || "var(--foreground)" }}
          />
        </Button>
      ))}
    </Rail>
  );
}

function LinkRail({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const [selection] = useState(() => {
    const { from, to } = editor.state.selection;
    return { from, to };
  });
  const [href, setHref] = useState<string>(
    () => (editor.getAttributes("link").href as string | undefined) ?? "",
  );

  const apply = () => {
    const url = href.trim();
    editor.chain().focus().setTextSelection(selection).run();

    if (selection.from !== selection.to) {
      if (url)
        editor
          .chain()
          .focus()
          .extendMarkRange("link")
          .setLink({ href: url })
          .run();
      else editor.chain().focus().unsetLink().run();
    }
    onClose();
  };

  return (
    <Rail label="Link" onClose={onClose}>
      <Input
        autoFocus
        value={href}
        onChange={(event) => setHref(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
          if (event.key === "Escape") onClose();
        }}
        placeholder="https://"
        aria-label="Link address"
        className={railInput}
      />
      <Button size="sm" onClick={apply}>
        Apply
      </Button>
      {editor.isActive("link") && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            editor
              .chain()
              .focus()
              .setTextSelection(selection)
              .unsetLink()
              .run();
            onClose();
          }}
        >
          Remove
        </Button>
      )}
    </Rail>
  );
}

function ImageRail({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const addImages = use(ImageUploadContext)!;
  const [src, setSrc] = useState("");
  const [alt, setAlt] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const insert = (url: string) => {
    if (!url.trim()) return;
    editor
      .chain()
      .focus()
      .setImage({ src: url.trim(), alt: alt.trim() || undefined })
      .run();
    onClose();
  };

  return (
    <Rail label="Picture" onClose={onClose}>
      <Input
        autoFocus
        value={src}
        onChange={(event) => setSrc(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            insert(src);
          }
          if (event.key === "Escape") onClose();
        }}
        placeholder="Paste a link to a picture"
        aria-label="Picture address"
        className={railInput}
      />
      <Input
        value={alt}
        onChange={(event) => setAlt(event.target.value)}
        placeholder="Describe it for screen readers"
        aria-label="Picture description"
        className={`${railInput} sm:max-w-64`}
      />
      <Button size="sm" onClick={() => insert(src)}>
        Insert
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => fileInput.current?.click()}
      >
        Choose file
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const { from, to } = editor.state.selection;
          addImages([file], { from, to }, alt.trim());
          onClose();
        }}
      />
    </Rail>
  );
}

function VideoRail({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const [src, setSrc] = useState("");

  const insert = () => {
    if (!src.trim()) return;
    editor.chain().focus().setYoutubeVideo({ src: src.trim() }).run();
    onClose();
  };

  return (
    <Rail label="Video" onClose={onClose}>
      <Input
        autoFocus
        value={src}
        onChange={(event) => setSrc(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            insert();
          }
          if (event.key === "Escape") onClose();
        }}
        placeholder="https://www.youtube.com/watch?v=…"
        aria-label="YouTube address"
        className={railInput}
      />
      <Button size="sm" onClick={insert}>
        Insert
      </Button>
    </Rail>
  );
}

function TableRail({ editor }: { editor: Editor }) {
  return (
    <Rail label="Table">
      {TABLE_ACTION_GROUPS.map((group, index) => (
        <Fragment key={group[0].label}>
          {index > 0 && <ToolDivider />}
          {group.map((action) => (
            <Button
              key={action.label}
              size="sm"
              variant="ghost"
              disabled={!action.command(editor.can().chain().focus()).run()}
              onClick={() => action.command(editor.chain().focus()).run()}
            >
              {action.label}
            </Button>
          ))}
        </Fragment>
      ))}
    </Rail>
  );
}

function CodeRail({ editor, language }: { editor: Editor; language: string }) {
  return (
    <Rail label="Code">
      <NativeSelect
        size="sm"
        value={language}
        onChange={(event) =>
          editor
            .chain()
            .focus()
            .updateAttributes("codeBlock", { language: event.target.value })
            .run()
        }
        aria-label="Code language"
      >
        {CODE_LANGUAGES.map((lang) => (
          <NativeSelectOption key={lang.value} value={lang.value}>
            {lang.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        Back to text
      </Button>
    </Rail>
  );
}

/* --- Pictures dropped, pasted or chosen ---------------------------------- */

/** Shows skeletons while a batch uploads, then inserts it in file order. */
async function insertImageFiles(
  editor: Editor,
  files: File[],
  onNotice: (notice: Notice) => void,
  at: { from: number; to: number },
  storeImage: (file: File) => Promise<string>,
  alt = "",
) {
  const images = files.filter((file) => file.type.startsWith("image/"));
  if (images.length === 0) return;

  onNotice({
    text: images.length === 1 ? "Adding picture…" : "Adding pictures…",
    pending: true,
  });
  const id = crypto.randomUUID();
  showUploadPlaceholder(
    editor,
    id,
    at,
    await Promise.all(images.map(readImageSize)),
  );
  const stored = await Promise.allSettled(images.map(storeImage));
  // The note may have been closed while the pictures uploaded.
  if (editor.isDestroyed) return;
  const pos = takeUploadPlaceholder(editor, id);
  const inserted = stored.flatMap((result) =>
    result.status === "fulfilled"
      ? [{ type: "image", attrs: { src: result.value, alt } }]
      : [],
  );

  if (inserted.length > 0 && pos !== null) {
    editor.chain().focus().insertContentAt(pos, inserted).run();
  }

  const failed = stored.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  onNotice(
    failed.length === 1
      ? { text: errorText(failed[0].reason) }
      : failed.length > 1
        ? {
            text: `${pluralize(failed.length, "picture")} could not be added. Pictures must be 5 MB or smaller.`,
          }
        : null,
  );
}

function errorText(cause: unknown) {
  return cause instanceof Error
    ? cause.message
    : "That file could not be added.";
}
