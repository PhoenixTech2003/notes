"use dom";

import * as A from "@automerge/automerge";
import { Repo } from "@automerge/automerge-repo";
import { Editor, getSchema } from "@tiptap/core";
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
  dark: boolean;
  pull: (after: number) => Promise<{ sequence: number; data: string }[]>;
  push: (changes: string[]) => Promise<number[]>;
  project: (sequence: number, html: string) => Promise<boolean>;
  onStatus: (status: SaveStatus, message: string) => Promise<void>;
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
  const tools: { label: string; active: string | [string, object]; run: () => void }[] = [
    { label: "B", active: "bold", run: () => chain().toggleBold().run() },
    { label: "I", active: "italic", run: () => chain().toggleItalic().run() },
    { label: "S", active: "strike", run: () => chain().toggleStrike().run() },
    { label: "H2", active: ["heading", { level: 2 }], run: () => chain().toggleHeading({ level: 2 }).run() },
    { label: "H3", active: ["heading", { level: 3 }], run: () => chain().toggleHeading({ level: 3 }).run() },
    { label: "•", active: "bulletList", run: () => chain().toggleBulletList().run() },
    { label: "1.", active: "orderedList", run: () => chain().toggleOrderedList().run() },
    { label: "☐", active: "taskList", run: () => chain().toggleTaskList().run() },
    { label: "❝", active: "blockquote", run: () => chain().toggleBlockquote().run() },
    { label: "</>", active: "codeBlock", run: () => chain().toggleCodeBlock().run() },
  ];

  return (
    <div className={props.dark ? "dark" : ""}>
      <style>{styles}</style>
      {editor && (
        <div className="toolbar">
          {tools.map((tool) => {
            const active = Array.isArray(tool.active) ? editor.isActive(...tool.active) : editor.isActive(tool.active);
            return (
              <button
                key={tool.label}
                type="button"
                className={active ? "active" : ""}
                // Keep the selection: a tap would otherwise blur the editor first.
                onMouseDown={(event) => event.preventDefault()}
                onClick={tool.run}
              >
                {tool.label}
              </button>
            );
          })}
        </div>
      )}
      <div ref={element} className="sheet" />
    </div>
  );
}

const styles = `
  :root { color-scheme: light dark; }
  html, body { margin: 0; padding: 0; }
  body { font: 17px/1.6 Georgia, "Iowan Old Style", serif; background: #f4f4f2; color: #1f2124; -webkit-text-size-adjust: 100%; }
  body:has(.dark) { background: #1a1b1e; color: #ececea; }
  .toolbar { position: sticky; top: 0; z-index: 1; display: flex; gap: 4px; overflow-x: auto; padding: 8px 12px; border-bottom: 1px solid rgba(127,127,127,.2); background-color: #f4f4f2; }
  .dark .toolbar { background-color: #1a1b1e; }
  .toolbar button { flex: none; min-width: 38px; height: 34px; border: 0; border-radius: 8px; background: transparent; color: inherit; font: 600 15px system-ui, sans-serif; }
  .toolbar button.active { background: rgba(127,127,127,.22); }
  .sheet { padding: 12px 18px 50vh; }
  .tiptap { outline: none; min-height: 50vh; }
  .tiptap > :first-child { margin-top: 0; }
  .tiptap p { margin: 0 0 .7em; }
  .tiptap h2 { font-size: 1.45em; line-height: 1.25; margin: 1.2em 0 .4em; }
  .tiptap h3 { font-size: 1.2em; margin: 1.1em 0 .4em; }
  .tiptap h4 { font-size: 1.05em; margin: 1em 0 .4em; }
  .tiptap ul, .tiptap ol { padding-left: 1.4em; margin: 0 0 .7em; }
  .tiptap li p { margin: 0; }
  .tiptap li::marker { color: #c8453d; }
  .tiptap ul[data-type="taskList"] { list-style: none; padding-left: .2em; }
  .tiptap ul[data-type="taskList"] li { display: flex; gap: .5em; align-items: flex-start; }
  .tiptap ul[data-type="taskList"] li > label { margin-top: .3em; }
  .tiptap ul[data-type="taskList"] li > div { flex: 1; }
  .tiptap ul[data-type="taskList"] li[data-checked="true"] > div { text-decoration: line-through; opacity: .6; }
  .tiptap blockquote { margin: 0 0 .7em; padding-left: 1em; border-left: 3px solid #c8453d; opacity: .85; }
  .tiptap a { color: #c8453d; }
  .tiptap hr { border: 0; border-top: 1px solid rgba(127,127,127,.35); margin: 1.5em 0; }
  .tiptap pre { background: rgba(127,127,127,.14); border-radius: 8px; padding: .8em 1em; overflow-x: auto; font: 14px/1.5 ui-monospace, monospace; }
  .tiptap code { font-family: ui-monospace, monospace; font-size: .9em; }
  .tiptap img { max-width: 100%; height: auto; }
  .tiptap table { border-collapse: collapse; width: 100%; margin: 0 0 .7em; }
  .tiptap td, .tiptap th { border: 1px solid rgba(127,127,127,.35); padding: .3em .5em; vertical-align: top; }
  .tiptap mark { background: #f6e27a; color: #1f2124; }
  .tiptap img.emoji, .tiptap [data-emoji] img { width: 1.2em; height: 1.2em; vertical-align: -0.2em; }
  .tiptap p.is-editor-empty:first-child::before { content: attr(data-placeholder); float: left; height: 0; pointer-events: none; opacity: .45; }
`;
