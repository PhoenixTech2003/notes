"use client";

import "@excalidraw/excalidraw/index.css";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Excalidraw, MainMenu } from "@excalidraw/excalidraw";
import { useValue } from "@legendapp/state/react";
import { WorkflowIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/error-message";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { createDiagramSync } from "./diagram-sync";

// The page's theme is the `dark` class the theme script keeps on <html>.
function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** An Excalidraw canvas whose elements are the note's template values. */
export function DiagramCanvas({ noteId }: { noteId: string }) {
  const { store, updateNoteTemplateValues } = useWorkspace();
  const values = useValue(() => store.notes$[noteId].templateValues.get() ?? {});
  const dark = useSyncExternalStore(subscribeToTheme, () => document.documentElement.classList.contains("dark"), () => false);
  const [problem, setProblem] = useState("");
  const [sync] = useState(() =>
    createDiagramSync({
      read: () => store.notes$[noteId].templateValues.peek() ?? {},
      write: (patch) =>
        void updateNoteTemplateValues(noteId, patch).catch((cause) => store.errors$[noteId].set(errorMessage(cause, "Unable to save this change."))),
      report: setProblem,
    }),
  );
  useEffect(() => sync.receive(values), [sync, values]);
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
        onChange={sync.changed}
        theme={dark ? "dark" : "light"}
        aiEnabled={false}
        UIOptions={{ canvasActions: { toggleTheme: false, changeViewBackgroundColor: false, saveToActiveFile: false } }}
        renderTopRightUI={() => (
          <Button variant="outline" size="sm" onClick={sync.openMermaid}>
            <WorkflowIcon data-icon="inline-start" />
            Mermaid
          </Button>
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
