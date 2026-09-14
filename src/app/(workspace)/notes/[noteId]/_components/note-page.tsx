"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useCallback } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  isAutosaveEnabled,
  setAutosaveEnabled,
  useAutosave,
} from "@/hooks/use-autosave";
import { updateNote } from "@/lib/workspace-actions";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { NoteEditor } from "./note-editor";

type Data = NonNullable<FunctionReturnType<typeof api.note.queries.get>>;
export function NotePage({ data }: { data: Data }) {
  const router = useRouter();
  const autosave = useAutosave();
  const inFlight = useRef<Promise<void> | null>(null);
  const [title, setTitle] = useState(data.note.title);
  const [editorContent, setEditorContent] = useState(data.content);
  const [status, setStatus] = useState("Saved");
  const [error, setError] = useState<string | null>(null);
  const draft = useRef({
    title: data.note.title,
    content: data.content,
    revision: data.note.revision,
    dirty: false,
    saving: false,
    failed: false,
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useCallback(
    (automatic = false): Promise<void> => {
      if (inFlight.current) return inFlight.current;
      const run = async () => {
        const state = draft.current;
        while (
          state.dirty &&
          !state.failed &&
          !timer.current &&
          (!automatic || isAutosaveEnabled())
        ) {
          const snapshot = { title: state.title, content: state.content };
          state.saving = true;
          state.dirty = false;
          setStatus("Saving…");
          setError(null);
          try {
            state.revision = await updateNote(data.note.id, {
              ...snapshot,
              expectedRevision: state.revision,
            });
            setStatus(state.dirty ? "Unsaved changes" : "Saved");
          } catch (cause) {
            state.dirty = true;
            state.failed = true;
            setStatus("Not saved");
            setError(
              cause instanceof Error
                ? cause.message
                : "Unable to save. Your edits are still here; retry when connected.",
            );
          } finally {
            state.saving = false;
          }
        }
      };
      const pending = run().finally(() => {
        inFlight.current = null;
      });
      inFlight.current = pending;
      return pending;
    },
    [data.note.id],
  );
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (autosave && draft.current.dirty) void save(true);
  }, [autosave, save]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (draft.current.dirty || draft.current.saving) event.preventDefault();
    };
    const navigate = (event: MouseEvent) => {
      const anchor =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.target === "_blank" ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !(draft.current.dirty || draft.current.saving)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (!isAutosaveEnabled()) {
        if (window.confirm("You have unsaved changes. Leave without saving?")) {
          if (anchor.origin === window.location.origin)
            router.push(anchor.pathname + anchor.search + anchor.hash);
          else window.location.assign(anchor.href);
        }
        return;
      }
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      void save(true).then(() => {
        if (draft.current.dirty || draft.current.saving) return;
        if (anchor.origin === window.location.origin)
          router.push(anchor.pathname + anchor.search + anchor.hash);
        else window.location.assign(anchor.href);
      });
    };
    document.addEventListener("click", navigate, true);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", navigate, true);
      void save(true);
    };
  }, [save, router]);
  useEffect(() => {
    const state = draft.current;
    // Returning to a preserved route can deliver newer server data. Local save
    // acknowledgements and dirty drafts must never reset the editor's selection.
    if (state.dirty || state.saving || data.note.revision <= state.revision)
      return;
    Object.assign(state, {
      title: data.note.title,
      content: data.content,
      revision: data.note.revision,
    });
    setTitle(data.note.title);
    setEditorContent(data.content);
  }, [data.note.revision, data.note.title, data.content]);
  function changed(changes: { title?: string; content?: string }) {
    Object.assign(draft.current, changes, { dirty: true });
    if (changes.title !== undefined) setTitle(changes.title);
    setStatus("Unsaved changes");
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!isAutosaveEnabled()) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!draft.current.failed) void save(true);
    }, 800);
  }
  return (
    <>
      <WorkspaceHeader trail={data.trail} current={title || "Untitled"}>
        <Label className="mr-3 gap-2 text-xs" htmlFor="note-autosave">
          Autosave
          <Switch
            id="note-autosave"
            size="sm"
            checked={autosave}
            onCheckedChange={setAutosaveEnabled}
          />
        </Label>
        <span
          role="status"
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          {status === "Saving…" && (
            <Spinner aria-hidden="true" className="size-3" />
          )}
          {status}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            draft.current.failed = false;
            if (timer.current) clearTimeout(timer.current);
            timer.current = null;
            void save();
          }}
        >
          Save
        </Button>
      </WorkspaceHeader>
      {error && (
        <p role="alert" className="px-6 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <NoteEditor
        noteId={data.note.id}
        title={title}
        content={editorContent}
        onTitleChange={(title) => changed({ title })}
        onContentChange={(content) => changed({ content })}
      />
    </>
  );
}
