"use client";
import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandItem,
  CommandList,
  CommandGroup,
} from "@/components/ui/command";
import { FileTextIcon, FolderIcon } from "lucide-react";
import { searchPalette } from "@/lib/palette-actions";
import type { WorkspaceItem } from "./workspace-provider";
import { serializeWorkspaceParams } from "@/lib/search-params/workspace";
const OpenSearchContext = createContext<(() => void) | null>(null);
export function useOpenSearch() {
  const open = use(OpenSearchContext);
  if (!open) throw new Error("SearchProvider is missing");
  return open;
}
export function SearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return (
    <OpenSearchContext value={() => setOpen(true)}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search folders and note text."
      >
        {open && <PaletteResults onClose={() => setOpen(false)} />}
      </CommandDialog>
    </OpenSearchContext>
  );
}

function PaletteResults({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{
    query: string;
    items: WorkspaceItem[];
    error?: string;
  } | null>(null);
  const query = text.trim();
  const router = useRouter();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void searchPalette(query).then(
        (items) => {
          if (active) setResult({ query, items });
        },
        () => {
          if (active)
            setResult({
              query,
              items: [],
              error: "Search could not load. Try again.",
            });
        },
      );
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);
  const current = result?.query === query ? result : null;
  function navigate(href: string) {
    onClose();
    router.push(href);
  }
  return (
    <Command shouldFilter={false}>
      <CommandInput
        value={text}
        onValueChange={setText}
        maxLength={200}
        placeholder="Search folders and notes"
      />
      <CommandList aria-busy={!current}>
        {!current && (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Searching…
          </p>
        )}
        {current?.error && (
          <p role="alert" className="p-4 text-sm text-destructive">
            {current.error}
          </p>
        )}
        {current && !current.error && !current.items.length && (
          <p className="p-4 text-sm text-muted-foreground">
            {query
              ? "No matching folders or notes."
              : "No folders or notes yet."}
          </p>
        )}
        {(["folder", "note"] as const).map((kind) => {
          const items =
            current?.items.filter((item) => item.kind === kind) ?? [];
          if (!items.length) return null;
          return (
            <CommandGroup
              key={kind}
              heading={kind === "folder" ? "Folders" : "Lists"}
            >
              {items.map((item) => {
                const isFolder = item.kind === "folder";
                const id = isFolder ? item.folder.id : item.note.id;
                const title = isFolder
                  ? item.folder.name
                  : item.note.title || "Untitled";
                const Icon = isFolder ? FolderIcon : FileTextIcon;
                return (
                  <CommandItem
                    key={`${item.kind}:${id}`}
                    value={`${item.kind}:${id}`}
                    onSelect={() =>
                      navigate(`/${isFolder ? "folders" : "notes"}/${id}`)
                    }
                  >
                    <Icon />
                    <div className="min-w-0">
                      <span className="block truncate">{title}</span>
                      {item.kind === "note" && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.note.excerpt}
                        </span>
                      )}
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          );
        })}
        {query && (
          <CommandItem
            value="view-search-page"
            onSelect={() =>
              navigate(serializeWorkspaceParams("/search", { q: query }))
            }
          >
            Open search page
          </CommandItem>
        )}
      </CommandList>
    </Command>
  );
}
