"use client";
import { useTransition } from "react";
import { SearchIcon } from "lucide-react";
import { debounce, useQueryStates } from "nuqs";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { workspaceParsers } from "@/lib/search-params/workspace";
import { WorkspaceHeader } from "../../../_components/workspace-header";
import { FolderContents } from "../../../_components/folder-contents";
import { useWorkspace } from "../../../_components/workspace-provider";
import { useValue } from "@legendapp/state/react";
export function SearchPage() {
  const { store } = useWorkspace();
  const [pending, startTransition] = useTransition();
  const [{ q }, setParams] = useQueryStates(workspaceParsers, {
    shallow: true,
    startTransition,
    limitUrlUpdates: debounce(300),
  });
  const items = useValue(() => q.trim() ? store.items(q) : []);
  return (
    <>
      <WorkspaceHeader trail={[]} current="Search" />
      <div className="mx-auto w-full max-w-3xl overflow-y-auto p-6">
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search folders and notes"
            placeholder="Search folders and notes"
            maxLength={200}
            value={q}
            onChange={(e) =>
              void setParams({
                q: e.target.value,
                foldersCursor: null,
                notesCursor: null,
              })
            }
          />
          {pending && (
            <InputGroupAddon align="inline-end">
              <Spinner />
            </InputGroupAddon>
          )}
        </InputGroup>
        <div
          aria-busy={pending}
          className={`mt-6 transition-opacity ${pending ? "opacity-60" : ""}`}
        >
          <div className="space-y-6">
            {(["folder", "note"] as const).map((kind) => {
              const group = items.filter((item) => item.kind === kind);
              if (!group.length) return null;
              return (
                <section key={kind} aria-labelledby={`search-${kind}-heading`}>
                  <h2
                    id={`search-${kind}-heading`}
                    className="mb-2 text-sm font-medium text-muted-foreground"
                  >
                    {kind === "folder" ? "Folders" : "Notes"}
                  </h2>
                  <FolderContents items={group} context="folder" />
                </section>
              );
            })}
          </div>
          {!items.length && (
            <p className="text-sm text-muted-foreground">
              {q
                ? "No matching folders or notes."
                : "Enter a name or words from a note."}
            </p>
          )}
          {items.length >= 20 && (
            <p className="text-sm text-muted-foreground">
              Showing the top matches. Refine your search for more specific
              results.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
