"use dom";

import * as A from "@automerge/automerge";
import { Repo } from "@automerge/automerge-repo";
import { Editor, getSchema } from "@tiptap/core";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DOMProps } from "expo/dom";
import {
  automergeExtension,
  editorAdapter,
  initialDocument,
  renderDocument,
  type NoteDocument,
} from "@/app/(workspace)/notes/[noteId]/_components/automerge-editor";
import { editorExtensions } from "@/app/(workspace)/notes/[noteId]/_components/editor-extensions";
import { fromBase64, toBase64 } from "~/lib/bytes";

export type SaveStatus = "saved" | "saving" | "error";

type Props = {
  /** The note's seed HTML: every device builds the same initial history from it. */
  seed: string;
  /** The server's latest change sequence; a move means there is something to pull. */
  head: number;
  title: string;
  /** The app's palette, so the sheet matches the screens around it. */
  colors: { dark: boolean; background: string; foreground: string; card: string; muted: string; mutedForeground: string; accent: string; margin: string; hairline: string; ring: string };
  pull: (after: number) => Promise<{ sequence: number; data: string }[]>;
  push: (changes: string[]) => Promise<number[]>;
  project: (sequence: number, html: string) => Promise<boolean>;
  onStatus: (status: SaveStatus, message: string) => Promise<void>;
  onTitle: (title: string) => Promise<void>;
  dom?: DOMProps;
};

/**
 * The web app's editor (same extensions, same Automerge binding) in a web
 * view. It keeps the note's history in memory and syncs it the way the web
 * app's `openNoteDocument` does: pull first, upload only what the server
 * lacks, then publish the derived HTML for previews and search.
 */
export default function NoteEditor(props: Props) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const scheduleRef = useRef<() => void>(() => {});
  const [editor, setEditor] = useState<Editor | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sequence = 0;
    let projected = 0;
    let created: Editor | null = null;
    const adapter = editorAdapter(getSchema(editorExtensions));
    const seed = initialDocument(adapter, latest.current.seed);
    const repo = new Repo({ network: [] });
    const handle = repo.import<NoteDocument>(seed);
    let remote = A.load<NoteDocument>(seed);

    const status = (value: SaveStatus, message = "") => void latest.current.onStatus(value, message).catch(() => {});

    async function pull() {
      let pulled = false;
      while (!stopped) {
        const rows = await latest.current.pull(sequence);
        if (!rows.length) break;
        remote = A.applyChanges(remote, rows.map((row) => fromBase64(row.data)))[0];
        sequence = rows[rows.length - 1].sequence;
        pulled = true;
      }
      if (pulled) handle.update((local) => A.merge(local, A.clone(remote)));
    }

    async function sync() {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      let failed = false;
      try {
        await pull();
        const changes = A.getChanges(remote, handle.doc()!);
        if (changes.length) status("saving");
        for (let start = 0; start < changes.length && !stopped; ) {
          const batch: Uint8Array[] = [];
          for (let bytes = 0; start < changes.length && batch.length < 500 && (!batch.length || bytes + changes[start].byteLength <= 1_000_000); start++) {
            bytes += changes[start].byteLength;
            batch.push(changes[start]);
          }
          const sequences = await latest.current.push(batch.map((change) => toBase64(change.buffer as ArrayBuffer)));
          remote = A.applyChanges(remote, batch)[0];
          // Only this batch landed since our last pull: nothing new to download.
          if (sequences.every((value, index) => value === sequence + 1 + index)) sequence += sequences.length;
          else again = true;
        }
        if (!again && sequence > projected) {
          if (await latest.current.project(sequence, renderDocument(adapter, remote))) projected = sequence;
          else again = true;
        }
        if (!again) status("saved");
      } catch (error) {
        failed = true;
        again = true;
        status("error", error instanceof Error ? error.message : String(error));
      } finally {
        running = false;
        if (again && !stopped) {
          again = false;
          clearTimeout(timer);
          timer = setTimeout(() => void sync(), failed ? 3000 : 400);
        }
      }
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void sync(), 400);
    }
    scheduleRef.current = schedule;

    // Show the current note, not its seed: pull everything before mounting.
    void pull()
      .catch(() => {})
      .then(() => {
        if (stopped || !element.current) return;
        created = new Editor({
          element: element.current,
          extensions: [...editorExtensions, automergeExtension(handle)],
          editorProps: { attributes: { class: "tiptap", spellcheck: "true" } },
        });
        created.on("transaction", () => setTick((tick) => tick + 1));
        handle.on("change", schedule);
        setEditor(created);
        void sync();
      });

    return () => {
      // Hand over anything typed in the last moments before leaving.
      void sync().finally(() => {
        stopped = true;
        clearTimeout(timer);
        handle.off("change", schedule);
        created?.destroy();
        void repo.shutdown();
      });
    };
  }, []);

  useEffect(() => {
    scheduleRef.current();
  }, [props.head]);

  const chain = () => editor!.chain().focus();
  const tools: { label: string; icon: LucideIcon; active?: string | [string, object]; run: () => void }[] = [
    { label: "Bold", icon: Bold, active: "bold", run: () => chain().toggleBold().run() },
    { label: "Italic", icon: Italic, active: "italic", run: () => chain().toggleItalic().run() },
    { label: "Strikethrough", icon: Strikethrough, active: "strike", run: () => chain().toggleStrike().run() },
    { label: "Heading", icon: Heading2, active: ["heading", { level: 2 }], run: () => chain().toggleHeading({ level: 2 }).run() },
    { label: "Subheading", icon: Heading3, active: ["heading", { level: 3 }], run: () => chain().toggleHeading({ level: 3 }).run() },
    { label: "Checklist", icon: ListTodo, active: "taskList", run: () => chain().toggleTaskList().run() },
    { label: "Bulleted list", icon: List, active: "bulletList", run: () => chain().toggleBulletList().run() },
    { label: "Numbered list", icon: ListOrdered, active: "orderedList", run: () => chain().toggleOrderedList().run() },
    { label: "Quote", icon: Quote, active: "blockquote", run: () => chain().toggleBlockquote().run() },
    { label: "Code", icon: Code, active: "codeBlock", run: () => chain().toggleCodeBlock().run() },
    { label: "Undo", icon: Undo2, run: () => chain().undo().run() },
    { label: "Redo", icon: Redo2, run: () => chain().redo().run() },
  ];
  const c = props.colors;
  const vars = `:root{--bg:${c.card};--fg:${c.foreground};--muted:${c.muted};--muted-fg:${c.mutedForeground};--accent:${c.accent};--margin:${c.margin};--hairline:${c.hairline};--ring:${c.ring};color-scheme:${c.dark ? "dark" : "light"}}`;

  return (
    <div>
      <style>{vars + styles}</style>
      <div className="sheet">
        <Title value={props.title} onCommit={(title) => void props.onTitle(title)} />
        <div ref={element} />
      </div>
      {editor && (
        <div className="toolbar" role="toolbar" aria-label="Formatting">
          {tools.map((tool) => {
            const active = tool.active ? (Array.isArray(tool.active) ? editor.isActive(...tool.active) : editor.isActive(tool.active)) : false;
            return (
              <button
                key={tool.label}
                type="button"
                aria-label={tool.label}
                aria-pressed={active}
                className={active ? "active" : ""}
                // Keep the selection: a tap would otherwise blur the editor first.
                onMouseDown={(event) => event.preventDefault()}
                onClick={tool.run}
              >
                <tool.icon size={19} strokeWidth={active ? 2.4 : 1.9} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** The note's title, written in the sheet like on the web; saved when typing pauses or the field is left. */
function Title({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  // Take a rename from elsewhere unless this field is being typed in.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.value !== value) el.value = value;
    fit();
  }, [value]);
  const commit = () => {
    clearTimeout(timer.current);
    onCommit(ref.current?.value.trim() ?? "");
  };
  return (
    <textarea
      ref={ref}
      className="title"
      rows={1}
      defaultValue={value}
      placeholder="Untitled"
      maxLength={200}
      aria-label="Title"
      onInput={() => {
        fit();
        clearTimeout(timer.current);
        timer.current = setTimeout(commit, 800);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          (event.currentTarget.parentElement?.querySelector(".tiptap") as HTMLElement | null)?.focus();
        }
      }}
    />
  );
}

const styles = `
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--fg); -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
  body { font: 17px/1.75 "Literata", Georgia, "Iowan Old Style", serif; }
  .sheet { position: relative; min-height: 100vh; box-sizing: border-box; padding: 28px 22px 140px 46px; }
  /* A faint margin rule, as on the web; title and body sit to its right. */
  .sheet::before { content: ""; position: absolute; top: 0; bottom: 0; left: 26px; width: 1px; background: var(--margin); }
  .title { display: block; width: 100%; box-sizing: border-box; resize: none; overflow: hidden; border: 0; outline: none; padding: 0; margin: 0 0 18px; background: transparent; color: var(--fg); font: 600 30px/1.2 "Literata", Georgia, serif; letter-spacing: -0.02em; }
  .title::placeholder { color: var(--muted-fg); opacity: .6; }
  .toolbar { position: fixed; left: 12px; right: 12px; bottom: 12px; z-index: 2; display: flex; gap: 2px; overflow-x: auto; padding: 6px; border: 1px solid var(--hairline); border-radius: 20px; background: var(--bg); box-shadow: 0 6px 16px rgba(23,18,15,.18); scrollbar-width: none; }
  .toolbar::-webkit-scrollbar { display: none; }
  .toolbar button { flex: none; display: grid; place-items: center; width: 42px; height: 42px; border: 0; border-radius: 12px; background: transparent; color: var(--muted-fg); padding: 0; }
  .toolbar button.active { background: var(--fg); color: var(--bg); }
  .tiptap { outline: none; min-height: 50vh; caret-color: var(--accent); }
  .tiptap > :first-child { margin-top: 0; }
  .tiptap p { margin: 0 0 .75em; }
  .tiptap h2 { font-size: 1.45em; line-height: 1.3; margin: 1.3em 0 .45em; letter-spacing: -0.01em; }
  .tiptap h3 { font-size: 1.2em; line-height: 1.35; margin: 1.2em 0 .4em; }
  .tiptap h4 { font-size: 1.05em; margin: 1em 0 .4em; }
  .tiptap ul, .tiptap ol { padding-left: 1.3em; margin: 0 0 .75em; }
  .tiptap li p { margin: 0; }
  .tiptap li::marker { color: var(--muted-fg); }
  .tiptap ul[data-type="taskList"] { list-style: none; padding-left: 0; }
  .tiptap ul[data-type="taskList"] li { display: flex; gap: .6em; align-items: flex-start; }
  .tiptap ul[data-type="taskList"] li > label { margin-top: .32em; }
  .tiptap ul[data-type="taskList"] input[type="checkbox"] { width: 1.05em; height: 1.05em; accent-color: var(--fg); }
  .tiptap ul[data-type="taskList"] li > div { flex: 1; }
  .tiptap ul[data-type="taskList"] li[data-checked="true"] > div { text-decoration: line-through; color: var(--muted-fg); }
  .tiptap blockquote { margin: 0 0 .75em; padding-left: 1em; border-left: 3px solid var(--margin); color: var(--muted-fg); }
  .tiptap a { color: var(--ring); }
  .tiptap hr { border: 0; border-top: 1px solid var(--hairline); margin: 1.6em 0; }
  .tiptap pre { background: var(--muted); border-radius: 12px; padding: .8em 1em; overflow-x: auto; font: 14px/1.55 ui-monospace, monospace; }
  .tiptap code { font-family: ui-monospace, monospace; font-size: .88em; background: var(--muted); border-radius: 4px; padding: .1em .3em; }
  .tiptap pre code { background: none; padding: 0; }
  .tiptap img { max-width: 100%; height: auto; border-radius: 8px; }
  .tiptap table { border-collapse: collapse; width: 100%; margin: 0 0 .75em; font-size: .92em; }
  .tiptap td, .tiptap th { border: 1px solid var(--hairline); padding: .35em .5em; vertical-align: top; }
  .tiptap mark { background: #f6e7a8; color: #1f2124; border-radius: 2px; }
  .tiptap [data-emoji] img, .tiptap img[data-emoji] { width: 1.2em; height: 1.2em; vertical-align: -0.2em; }
  .tiptap p.is-editor-empty:first-child::before { content: attr(data-placeholder); float: left; height: 0; pointer-events: none; color: var(--muted-fg); opacity: .6; }
`;
