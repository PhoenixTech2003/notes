"use client";

import "@excalidraw/excalidraw/index.css";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Excalidraw, MainMenu } from "@excalidraw/excalidraw";
import { useValue } from "@legendapp/state/react";
import { useAction, useConvex } from "convex/react";
import { DownloadIcon, WorkflowIcon } from "lucide-react";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/error-message";
import { imageDataUrl, MAX_UPLOAD_BYTES, UPLOADABLE_IMAGES } from "@/lib/diagram-files";
import { pageHtml, TEXT } from "@/lib/templates/diagram";
import { downloadFile } from "@/lib/utils";
import { openDiagramDocument, type DiagramDocument } from "@/state/diagram-document";
import type { Workspace } from "@/state/workspace";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { createDiagramSync } from "./diagram-sync";

// The page's theme is the `dark` class the theme script keeps on <html>.
function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

// Kept open while the workspace is, so edits still sync after the page is left.
const documents = new WeakMap<Workspace, Map<string, Promise<DiagramDocument>>>();

/** An Excalidraw canvas whose elements are the diagram's synced keys. */
export function DiagramCanvas({ noteId }: { noteId: string }) {
  const { store } = useWorkspace();
  const client = useConvex();
  const [diagram, setDiagram] = useState<DiagramDocument>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let cache = documents.get(store);
    if (!cache) { cache = new Map(); documents.set(store, cache); }
    let pending = cache.get(noteId);
    if (!pending) {
      pending = openDiagramDocument(client, store, noteId).then(async (opened) => { await opened.ready(); return opened; });
      cache.set(noteId, pending);
      pending.catch(() => cache.delete(noteId));
    }
    pending.then((value) => { if (active) setDiagram(value); }, (cause) => { if (active) setError(errorMessage(cause, "Unable to open this diagram.")); });
    return () => { active = false; };
  }, [client, store, noteId]);
  if (error) return <p role="alert" className="p-6 text-sm text-destructive">{error}</p>;
  if (!diagram) return <p role="status" className="p-6 text-sm text-muted-foreground">Opening the canvas…</p>;
  return <LoadedCanvas noteId={noteId} diagram={diagram} />;
}

function LoadedCanvas({ noteId, diagram }: { noteId: string; diagram: DiagramDocument }) {
  const { store, updateNoteTemplateValues } = useWorkspace();
  const uploadImage = useAction(api.note.actions.uploadImage);
  // The note keeps the diagram's words, and keys saved there before diagrams had their own rows.
  const noteValues = useValue(() => store.notes$[noteId].templateValues.get() ?? {});
  const version = useValue(diagram.version$);
  const dark = useSyncExternalStore(subscribeToTheme, () => document.documentElement.classList.contains("dark"), () => false);
  const [problem, setProblem] = useState("");
  // The page of the one selected html element, which the toolbar can download.
  const [page, setPage] = useState<string>();
  const [sync] = useState(() =>
    createDiagramSync({
      read: () => diagram.read(store.notes$[noteId].templateValues.peek() ?? {}),
      write: ({ [TEXT]: text, ...patch }) => {
        diagram.write(patch);
        if (text !== undefined)
          void updateNoteTemplateValues(noteId, { [TEXT]: text }).catch((cause) => store.errors$[noteId].set(errorMessage(cause, "Unable to save this change.")));
      },
      report: setProblem,
      async upload(file) {
        const remoteId = store.notes$[noteId].remoteId.peek();
        if (!remoteId || !navigator.onLine || !UPLOADABLE_IMAGES.includes(file.mimeType)) return null;
        const bytes = await (await fetch(file.dataURL)).arrayBuffer();
        if (bytes.byteLength > MAX_UPLOAD_BYTES) return null;
        return uploadImage({ noteId: remoteId as Id<"notes">, bytes, contentType: file.mimeType });
      },
      download: imageDataUrl,
    }),
  );
  useEffect(() => sync.receive(diagram.read(noteValues)), [sync, diagram, noteValues, version]);
  // Save what the delay is still holding when the page is left. A layout
  // effect cleans up before Excalidraw unmounts and empties its scene; a
  // plain effect would run after, and save the empty scene over the diagram.
  useLayoutEffect(() => {
    sync.open();
    window.addEventListener("pagehide", sync.save);
    return () => {
      window.removeEventListener("pagehide", sync.save);
      sync.close();
    };
  }, [sync]);

  return (
    <div className="flex h-full flex-col">
      {problem && (
        <p role="alert" className="border-b px-6 py-2 text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="min-h-0 flex-1">
      <Excalidraw
        excalidrawAPI={sync.attach}
        initialData={sync.initialData}
        onChange={(elements, appState) => {
          sync.changed(elements);
          const [id, ...others] = Object.keys(appState.selectedElementIds);
          const selected = id && !others.length ? elements.find((element) => element.id === id) : undefined;
          setPage(selected && pageHtml(selected));
        }}
        theme={dark ? "dark" : "light"}
        aiEnabled={false}
        UIOptions={{ canvasActions: { toggleTheme: false, changeViewBackgroundColor: false, saveToActiveFile: false } }}
        renderTopRightUI={() => (
          <div className="flex gap-2">
            {page !== undefined && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadFile(page, `${store.notes$[noteId].title.peek() || "Page"}.html`, "text/html")}
              >
                <DownloadIcon data-icon="inline-start" />
                HTML
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={sync.openMermaid}>
              <WorkflowIcon data-icon="inline-start" />
              Mermaid
            </Button>
          </div>
        )}
      >
        <MainMenu>
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
        </MainMenu>
      </Excalidraw>
      </div>
    </div>
  );
}
