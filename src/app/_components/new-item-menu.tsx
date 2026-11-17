"use client";

import { useState } from "react";
import {
  FileTextIcon,
  FolderPlusIcon,
  LayoutTemplateIcon,
  PlusIcon,
  WorkflowIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCreateNote } from "@/hooks/use-create-note";
import { diagram } from "@/lib/templates/diagram";
import { CreateFolderDialog } from "./create-folder-dialog";
import { TemplatePickerDialog } from "./template-picker-dialog";

type Dialog = "folder" | "template" | null;

/**
 * "New" asks what to add to a folder: a note, a diagram, a folder, or a note
 * started from a template.
 */
export function NewItemMenu({ folderId }: { folderId: string }) {
  const createNote = useCreateNote();
  const [dialog, setDialog] = useState<Dialog>(null);
  const dialogProps = (kind: Exclude<Dialog, null>) => ({
    open: dialog === kind,
    onOpenChange: (open: boolean) => setDialog(open ? kind : null),
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>
          <PlusIcon data-icon="inline-start" />
          New
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-44">
          <DropdownMenuItem onClick={() => void createNote(folderId)}>
            <FileTextIcon />
            Note
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void createNote(folderId, { templateKey: diagram.key, title: "" })}>
            <WorkflowIcon />
            Diagram
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("folder")}>
            <FolderPlusIcon />
            Folder
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("template")}>
            <LayoutTemplateIcon />
            From template…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateFolderDialog parentId={folderId} {...dialogProps("folder")} />
      <TemplatePickerDialog folderId={folderId} {...dialogProps("template")} />
    </>
  );
}
