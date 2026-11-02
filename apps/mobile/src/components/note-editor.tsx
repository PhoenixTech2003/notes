"use dom";

import * as A from "@automerge/automerge";
import { Repo } from "@automerge/automerge-repo";
import { Editor, getSchema } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { useDOMImperativeHandle, type DOMImperativeFactory, type DOMProps } from "expo/dom";
import type { JSONValue } from "expo/build/dom/dom.types";
import type { Ref } from "react";
import {
  automergeExtension,
  editorAdapter,
  initialDocument,
  renderDocument,
  type NoteDocument,
} from "@/app/(workspace)/notes/[noteId]/_components/automerge-editor";
import { editorExtensions } from "@/app/(workspace)/notes/[noteId]/_components/editor-extensions";
import { fromBase64, toBase64 } from "~/lib/bytes";
import { COMMANDS, type Command } from "~/lib/editor-commands";

/** `local`: kept on this phone, waiting for a connection to sync. */
export type SaveStatus = "saved" | "saving" | "error" | "local";

export interface EditorRef extends DOMImperativeFactory {
  run: (...args: JSONValue[]) => void;
}

type Props = {
  /** The note's seed HTML: every device builds the same initial history from it. */
  seed: string;
  /** The server's latest change sequence; a move means there is something to pull. */
  head: number;
  /** This phone's saved copy of the note's history (base64), if it has one. */
  saved: string | null;
  /** Online, and the note exists on the server. */
  canSync: boolean;
  persist: (data: string) => Promise<void>;
  title: string;
  /** The app's palette, so the sheet matches the screens around it. */
  colors: { dark: boolean; background: string; foreground: string; card: string; muted: string; mutedForeground: string; accent: string; margin: string; hairline: string; ring: string };
  pull: (after: number) => Promise<{ sequence: number; data: string }[]>;
  push: (changes: string[]) => Promise<number[]>;
  project: (sequence: number, html: string) => Promise<boolean>;
  onStatus: (status: SaveStatus, message: string) => Promise<void>;
  onTitle: (title: string) => Promise<void>;
  /** The commands active at the cursor, whenever they change. */
  onActive: (commands: Command[]) => Promise<void>;
  ref?: Ref<EditorRef>;
  dom?: DOMProps;
};

/**
 * The web app's editor (same extensions, same Automerge binding) in a web
 * view. The note's history is saved on the phone, so it opens and takes edits
 * offline, and syncs the way the web app's `openNoteDocument` does: pull
 * first, upload only what the server lacks, then publish the derived HTML for
 * previews and search.
 */
export default function NoteEditor({ ref, ...props }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const scheduleRef = useRef<() => void>(() => {});
  const [editor, setEditor] = useState<Editor | null>(null);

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
    const saved = latest.current.saved;
    const handle = repo.import<NoteDocument>(saved ? fromBase64(saved) : seed);
    // The server's history is rebuilt from the seed on every open; the local
    // copy holds it too, so only changes the server lacks are uploaded.
    let remote = A.load<NoteDocument>(seed);
    let persistTimer: ReturnType<typeof setTimeout> | undefined;
    const persist = () => {
      clearTimeout(persistTimer);
      const doc = handle.doc();
      if (doc) void latest.current.persist(toBase64(A.save(doc).buffer as ArrayBuffer)).catch(() => {});
    };
    const persistSoon = () => {
      clearTimeout(persistTimer);
      persistTimer = setTimeout(persist, 800);
    };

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
      if (pulled) {
        handle.update((local) => A.merge(local, A.clone(remote)));
        persistSoon();
      }
    }

    async function sync() {
      if (stopped) return;
      if (!latest.current.canSync) {
        status(A.getChanges(remote, handle.doc()!).length ? "local" : "saved");
        return;
      }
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

    function changed() {
      persistSoon();
      schedule();
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void sync(), 400);
    }
    scheduleRef.current = schedule;

    // Show the current note, not its seed: when online, pull before mounting,
    // but never wait long; offline it opens from this phone's copy.
    const ready = latest.current.canSync ? Promise.race([pull(), new Promise((done) => setTimeout(done, 3000))]) : Promise.resolve();
    void ready
      .catch(() => {})
      .then(() => {
        if (stopped || !element.current) return;
        created = new Editor({
          element: element.current,
          extensions: [...editorExtensions, automergeExtension(handle)],
          editorProps: { attributes: { class: "tiptap", spellcheck: "true" } },
        });
        let reported = "";
        created.on("transaction", ({ editor }) => {
          const active = COMMANDS.filter((command) => isActive(editor, command));
          if (active.join() === reported) return;
          reported = active.join();
          void latest.current.onActive(active).catch(() => {});
        });
        handle.on("change", changed);
        setEditor(created);
        void sync();
      });

    return () => {
      // Hand over anything typed in the last moments before leaving.
      persist();
      void sync().finally(() => {
        stopped = true;
        clearTimeout(timer);
        handle.off("change", changed);
        created?.destroy();
        void repo.shutdown();
      });
    };
  }, []);

  useEffect(() => {
    scheduleRef.current();
  }, [props.head, props.canSync]);

  useDOMImperativeHandle(
    ref as Ref<EditorRef>,
    () => ({
      run(command: JSONValue) {
        if (editor && COMMANDS.includes(command as Command)) run(editor, command as Command);
      },
    }),
    [editor],
  );

  const c = props.colors;
  const vars = `:root{--bg:${c.card};--fg:${c.foreground};--muted:${c.muted};--muted-fg:${c.mutedForeground};--accent:${c.accent};--margin:${c.margin};--hairline:${c.hairline};--ring:${c.ring};color-scheme:${c.dark ? "dark" : "light"}}`;

  return (
    <div>
      <style>{vars + styles}</style>
      <div className="sheet">
        <Title value={props.title} onCommit={(title) => void props.onTitle(title)} />
        <div ref={element} />
      </div>
    </div>
  );
}

function isActive(editor: Editor, command: Command) {
  if (command === "undo" || command === "redo") return false;
  if (command === "heading2") return editor.isActive("heading", { level: 2 });
  if (command === "heading3") return editor.isActive("heading", { level: 3 });
  return editor.isActive(command);
}

function run(editor: Editor, command: Command) {
  const chain = editor.chain().focus();
  ({
    bold: () => chain.toggleBold(),
    italic: () => chain.toggleItalic(),
    strike: () => chain.toggleStrike(),
    heading2: () => chain.toggleHeading({ level: 2 }),
    heading3: () => chain.toggleHeading({ level: 3 }),
    taskList: () => chain.toggleTaskList(),
    bulletList: () => chain.toggleBulletList(),
    orderedList: () => chain.toggleOrderedList(),
    blockquote: () => chain.toggleBlockquote(),
    codeBlock: () => chain.toggleCodeBlock(),
    undo: () => chain.undo(),
    redo: () => chain.redo(),
  })[command]().run();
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
  .sheet { position: relative; min-height: 100vh; box-sizing: border-box; padding: 28px 22px 48px 46px; }
  /* A faint margin rule, as on the web; title and body sit to its right. */
  .sheet::before { content: ""; position: absolute; top: 0; bottom: 0; left: 26px; width: 1px; background: var(--margin); }
  .title { display: block; width: 100%; box-sizing: border-box; resize: none; overflow: hidden; border: 0; outline: none; padding: 0; margin: 0 0 18px; background: transparent; color: var(--fg); font: 600 30px/1.2 "Literata", Georgia, serif; letter-spacing: -0.02em; }
  .title::placeholder { color: var(--muted-fg); opacity: .6; }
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
