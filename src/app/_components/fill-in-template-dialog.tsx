"use client";

import { useState } from "react";
import { useValue } from "@legendapp/state/react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useCreateNote } from "@/hooks/use-create-note";
import type { Template } from "@/lib/templates";
import { useWorkspace } from "./workspace-provider";

/** Asks which folder a filled-in form goes in, then creates the note there and opens it. */
export function FillInTemplateDialog({
  template,
  open,
  onOpenChange,
}: {
  template: Pick<Template, "key" | "name" | "title">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { store } = useWorkspace();
  const createNote = useCreateNote();
  const folders = useValue(() =>
    Object.values(store.folders$.get())
      .filter((folder) => !folder.deleted)
      .map((folder) => ({ value: folder.id, label: store.getTrail(folder.id).map((part) => part.name).join(" / ") }))
      .filter((folder) => folder.label)
      .sort((a, b) => a.label.localeCompare(b.label)),
  );
  const [folderId, setFolderId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function create() {
    if (!folderId) return;
    setPending(true);
    const created = await createNote(folderId, { templateKey: template.key, title: template.title(new Date()) });
    setPending(false);
    if (created) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !pending && onOpenChange(value)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Fill in {template.name}</DialogTitle>
          <DialogDescription>A new note opens with the form, ready to fill in.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="fill-in-folder">Folder</FieldLabel>
          <Select items={folders} value={folderId} onValueChange={(value: string | null) => setFolderId(value)}>
            <SelectTrigger id="fill-in-folder" className="w-full">
              <SelectValue placeholder="Choose a folder" />
            </SelectTrigger>
            <SelectContent>
              {folders.map((folder) => (
                <SelectItem key={folder.value} value={folder.value}>{folder.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!folders.length && <FieldDescription>Create a folder first; notes live inside folders.</FieldDescription>}
        </Field>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!folderId || pending} onClick={() => void create()}>
            {pending && <Spinner data-icon="inline-start" />}
            Create note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
