"use client";

import { useState } from "react";
import { CornerUpRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Another brainstorming note a task can move to. */
export type MoveTarget = { noteId: string; title: string; trail: string };

/** Picks the brainstorming note a task moves to. */
export function BrainstormMove({ targets, onMove }: { targets: MoveTarget[]; onMove: (noteId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" className="text-muted-foreground">
            <CornerUpRightIcon data-icon="inline-start" />
            Move to…
          </Button>
        }
      />
      <PopoverContent align="start" className="w-72 p-0">
        <Command>
          <CommandInput placeholder="Find a brainstorming note" />
          <CommandList>
            <CommandEmpty>No other brainstorming notes.</CommandEmpty>
            {targets.map((target) => (
              <CommandItem
                key={target.noteId}
                value={`${target.trail} ${target.title} ${target.noteId}`}
                onSelect={() => {
                  setOpen(false);
                  onMove(target.noteId);
                }}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{target.title || "Untitled"}</span>
                  <span className="truncate text-xs text-muted-foreground">{target.trail}</span>
                </span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
