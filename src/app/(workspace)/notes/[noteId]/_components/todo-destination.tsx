"use client";

import { useAction } from "convex/react";
import { useState } from "react";
import { ChevronsUpDownIcon, ListTodoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { errorMessage } from "@/lib/error-message";
import type { TodoListLink } from "@/lib/templates/brainstorming";
import { api } from "../../../../../../convex/_generated/api";

type Workspaces = typeof api.note.actions.todoLists._returnType;

/**
 * Where this note's tasks land in To-do: one list in one workspace. The
 * lists load when the picker opens, so a new list made in To-do shows up.
 */
export function TodoDestination({
  link,
  onChange,
}: {
  link: TodoListLink | null;
  onChange: (link: TodoListLink) => void;
}) {
  const loadLists = useAction(api.note.actions.todoLists);
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspaces | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setError(null);
    loadLists()
      .then(setWorkspaces)
      .catch((cause: unknown) => setError(errorMessage(cause, "To-do could not be reached.")));
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="max-w-56 justify-start">
            <ListTodoIcon data-icon="inline-start" />
            <span className="truncate">{link ? `${link.workspaceTitle} › ${link.listTitle}` : "Choose a To-do list"}</span>
            <ChevronsUpDownIcon data-icon="inline-end" className="text-muted-foreground" />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 p-0">
        {error ? (
          <p role="alert" className="p-3 text-sm text-destructive">{error}</p>
        ) : !workspaces ? (
          <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
            <Spinner /> Loading your lists
          </div>
        ) : (
          <Command>
            <CommandInput placeholder="Find a list" />
            <CommandList>
              <CommandEmpty>No lists yet. Create one in To-do first.</CommandEmpty>
              {workspaces.map((workspace) => (
                <CommandGroup key={workspace.id} heading={workspace.title}>
                  {workspace.lists.map((list) => (
                    <CommandItem
                      key={list.id}
                      value={`${workspace.title} ${list.title} ${list.id}`}
                      data-checked={list.id === link?.listId}
                      onSelect={() => {
                        onChange({ workspaceId: workspace.id, workspaceTitle: workspace.title, listId: list.id, listTitle: list.title });
                        setOpen(false);
                      }}
                    >
                      {list.title}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}
